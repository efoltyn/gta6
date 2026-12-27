/* ============================================================
   core/playcounts.js: HOW MANY PEOPLE OPENED EACH GAME, STARTED IT, AND
   ARE IN IT NOW. The main menu (systems/title_library.js) shows the three,
   and so does the site's front page (tools/portal-view.mjs).

   The site is static files, so nothing here is ours but this script: the
   numbers live in a public counter service (SERVICE below, Abacus). Every
   number shown is one that service answered with. Unknown is never filled
   in: no answer, no number.

   WHAT IS COUNTED
     view-<game>   +1 when somebody has a game's screen or page in front of
                   him, once per game per visit (a visit is a browser tab).
     play-<game>   +1 when its world starts, once per start.
     now-<game>-0..3   who is in it now: a ring of four two-minute buckets.
                   A tab that is playing and visible adds 1 to the bucket of
                   the moment, once.

   A BUCKET SAYS WHICH TWO MINUTES IT IS FOR. Its value is
   bucket * SPAN + tabs, where bucket is the server's clock / 120 s. Without
   the stamp a game nobody has opened since yesterday would go on showing
   yesterday's last players, because only a player ever empties a bucket.
   With it a reader sees that the number is old and shows nothing. Whoever
   plays also stamps the bucket that comes up in two buckets' time (all of
   them write the same number, so the order does not matter), and the first
   player after a silence stamps the present one himself. What can go wrong
   is one too few for two minutes, never one too many.

   THE CLOCK is the web server's (the Date line of a HEAD request to this
   page), never the device's: one tablet a day ahead would stamp everybody's
   buckets into the future. No server clock, no bucket is touched or read.

   PRIVACY. No cookie, no name, no id of any kind leaves the page: a request
   is "+1 to this counter". What a tab has already counted is kept in its own
   sessionStorage. Do Not Track and Global Privacy Control: nothing is counted.

   WHERE. Only on SITE. Anywhere else (local, the test tools, the iPhone app,
   the portals' builds) this file makes no request at all. A test on
   localhost may point it at a counter of its own with
   ?counts=<a json on the same origin: {base, ns, now}>; the live namespace is
   refused there.

   THE LIMIT of the service is 30 requests in 10 s for one address. All
   requests go through one line, one every GAP ms, the game on screen first.

   Another service: rewrite `api` in make(), nothing else knows its shape.
============================================================ */
(function () {
  "use strict";
  const SITE = "efoltyn.github.io";
  const SERVICE = {
    base: "https://abacus.jasoncameron.dev", ns: "gl559a74ba2660ca33",
    // the keys open these ring counters and nothing else
    now: {
      city: ["dfd1d30d-78ec-4f17-b8d4-95d9b814d417", "27c86dde-1c51-4f76-8de5-d6582bc6c4c5", "07fa9672-c488-42a5-9913-9749d2aa0eb0", "d8291f65-9cda-4198-84e1-ca2bcb201c37"],
      frontier: ["14558d08-d10d-4425-b659-af43c2318552", "8be5c117-cc12-4190-950b-0e47f07b03f1", "c8e69bcc-9130-4640-9d9a-7494d96480d2", "89ae62b5-43a6-4e85-b0a2-91377be50568"],
      escape: ["0c2d94e1-691d-4025-bdbf-1002533b99fd", "90956389-5929-4976-9856-593cefbd9e66", "ff221047-546e-4d50-b33a-dc7d94d22531", "5a2bf9ad-4f8a-421a-9e51-121b22952574"],
      survival: ["6b067c6a-19de-465a-a398-35535b7095d5", "fcbdc10b-bbf0-475f-9b83-c54bab336481", "f0e52dfd-ec10-4629-97ed-f423677b242e", "adfed1fb-7e92-40b3-a6a7-e2baf1eafdda"],
      gungame: ["4438cdde-127e-42d7-ba23-93affee578f5", "df3a666d-2c8a-46ec-a638-d2249956df8b", "b08f3fa2-0e28-4c2d-912d-7a23d79a8e12", "58513574-bbf1-46b9-9656-89af0e44ab63"],
      sharksim: ["633ae9e4-7502-44f7-b06a-d2aa780d653a", "020509a4-72ce-4ecc-aac9-034b67b18a96", "90a42a02-ddc7-410d-a32d-908f1ccb225f", "5eca8456-5146-4711-ba9e-c8d67b0dc1cf"],
      archipelago: ["8670ec7a-e21e-4cfc-ab9c-d7ac406d7906", "7f36805d-e88b-4282-b352-d2d4b61846f5", "9d6c9bf2-0e03-4b95-a776-ea8409bc4dd4", "9f817e07-2d29-47f7-8211-e5d42f55ed5d"],
      npcwar: ["108244eb-3b7f-47f3-93a9-f2b81792127d", "cc64c299-fbc9-46fb-a415-25896782e41d", "a6aac2fe-f91b-4782-9cf2-d7886d3e0075", "9cf68719-038c-4ab4-bc53-2b3c4dd5404d"],
      warlord: ["1d227105-f333-4a81-94c7-b500cbd81faa", "8fb7ae5a-2245-4eb3-ba60-7ad5a9e55350", "2c42d6aa-2b44-4e7d-8800-9951a5dd8f5b", "f7769c51-980b-4bc4-a17f-f79dd228dc27"],
      bombsurvivor: ["05173b04-48c2-4b4a-b50a-f8433521df69", "047c2413-0356-4be1-b118-c42891269a06", "f01f5283-972a-4947-9c6e-38e0f488e978", "d24d72f0-ae06-466f-a692-003c96ce0835"],
      race: ["784813c4-111d-41a5-b980-d7e44990fccd", "1e965956-8ef9-4e78-91bd-380c3f4b3047", "cede8c95-fda1-4bbf-9689-4a3262c85f3c", "f1f396be-4a61-41f7-8a03-318d68307767"],
      president: ["17254044-6c4c-4b0f-8042-1e0233041e44", "fbf59d22-be52-4a13-bcb7-8b6a52c965ed", "c31d2c8c-672d-4f5e-be92-c6c65b99d845", "ecf77ef1-6988-42e0-b301-85c500ea86b3"],
      stickcity: ["47520fe1-6a8f-4b65-b7fd-75fb4dd824f8", "4d976328-cfba-47b3-b895-8a774146c371", "a32aac65-04a7-4b81-9816-a183388f21e8", "a400c770-c2fa-4fe2-964b-854253cbe483"],
      deadwater: ["d63fd4d6-43ca-43fd-bdcb-5c31d8c4cb62", "d2d02685-26b0-4fd3-9237-4fae808fa28b", "5af6b135-63ba-43f5-88da-1781e25d2465", "b15496c4-9051-44e8-bc7f-10ddb2cb9a21"],
    },
  };
  const BUCKET = 120, RING = 4, SPAN = 100000;
  const GAP = 500;                    // one request every half second: 20 in 10 s
  const DAY = 864e5, TOTALS_OLD = 6e5, NOW_EVERY = 6e4, NOW_OLD = 1e5;

  /* The whole of the counting, with everything it touches handed in, so a
     test can give it a clock and a service of its own.
       env.fetch(url, options)   env.ms()            this device's clock
       env.server()              -> promise of the server's epoch ms, or null
       env.later(fn, ms)         env.local, env.tab  {get(k), set(k, v)}
       env.quiet                 true: count nothing, only read            */
  function make(cfg, env) {
    const games = Object.keys(cfg.now), known = function (g) { return games.indexOf(g) >= 0; };
    const totals = {};                // game -> {v, p, at}   v/p null: the service has no such counter yet
    const live = {};                  // game -> {n, at}
    const watchers = [];
    let line = [], busy = false, rest = 0, fails = 0;

    const api = {
      hit: function (name) { return { path: "/hit/" + cfg.ns + "/" + name }; },
      get: function (name) { return { path: "/get/" + cfg.ns + "/" + name }; },
      // the two that need a bucket's key
      add: function (g, slot, n) { return { path: "/update/" + cfg.ns + "/now-" + g + "-" + slot + "?value=" + n, key: cfg.now[g][slot] }; },
      put: function (g, slot, n) { return { path: "/set/" + cfg.ns + "/now-" + g + "-" + slot + "?value=" + n, key: cfg.now[g][slot] }; },
    };

    // ---- one line for every request ------------------------------------
    // -> the counter's value, null: no such counter, undefined: no answer
    // keep: a +1 that has not been sent yet outlives a rest; a read does not
    function ask(what, first, keep) {
      return new Promise(function (done) {
        const job = { what: what, done: done, keep: !!keep };
        if (first) line.unshift(job); else line.push(job);
        pump();
      });
    }
    function pump() {
      if (busy || !line.length) return;
      busy = true;
      const wait = Math.max(0, rest - env.ms());
      if (wait) { env.later(function () { busy = false; pump(); }, wait); return; }
      const job = line.shift(), what = typeof job.what === "function" ? job.what() : job.what;
      const next = function (v) { env.later(function () { busy = false; pump(); }, GAP); job.done(v); };
      if (!what) { busy = false; job.done(undefined); pump(); return; }        // (not wanted any more)
      const opt = { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", priority: "low" };
      if (what.key || job.keep) opt.keepalive = true;                          // (it may be the last thing this page does)
      if (what.key) { opt.method = "POST"; opt.headers = { Authorization: "Bearer " + what.key }; }
      Promise.resolve().then(function () { return env.fetch(cfg.base + what.path, opt); }).then(function (r) {
        if (r.status === 404) { fails = 0; return null; }
        if (r.status === 429 || r.status >= 500) throw r;
        if (r.status !== 200) return undefined;                                // (a counter that is gone: this one is unknown, the rest are fine)
        return r.json().then(function (j) { fails = 0; return typeof j.value === "number" && isFinite(j.value) ? j.value : undefined; });
      }).then(next, function (r) {
        // too many, or down: quiet for a while, longer every time. A +1 the
        // service turned away for being too many was certainly not counted
        // and goes again after; any other failure may have been, and does not.
        rest = env.ms() + Math.min(6e5, 2e4 * Math.pow(2, fails++));
        const dropped = line.filter(function (j) { return !j.keep; });
        line = line.filter(function (j) { return j.keep; });
        dropped.forEach(function (j) { j.done(undefined); });
        if (r && r.status === 429 && job.keep && !job.again) { job.again = true; line.unshift(job); env.later(function () { busy = false; pump(); }, GAP); }
        else next(undefined);
      });
    }

    // ---- which two minutes it is ---------------------------------------
    let clock = null, asking = null;
    function takeClock() {
      if (!asking) asking = Promise.resolve(env.server()).then(function (s) { asking = null; clock = s ? { server: s, ms: env.ms(), run: env.run() } : null; return clock; }, function () { asking = null; return null; });
      return asking;
    }
    function moment() {                                                     // server seconds, or null
      if (!clock) return null;
      const d = env.ms() - clock.ms;
      if (Math.abs(d - (env.run() - clock.run)) > 3000) { clock = null; return null; }     // (slept, or the device's clock was set)
      return (clock.server + d) / 1000;
    }
    function bucket() { const t = moment(); return t == null ? null : Math.floor(t / BUCKET); }
    const slot = function (b) { return ((b % RING) + RING) % RING; };

    // ---- counting ------------------------------------------------------
    const seen = (env.tab.get("cbz.counts.seen") || "").split(",").filter(known);
    function total(g, k, v) {
      if (v === undefined) return;
      const T = totals[g] || (totals[g] = { v: null, p: null, at: 0 });
      T[k] = v; save(); tell();
    }
    function view(g) {
      if (env.quiet || !known(g) || seen.indexOf(g) >= 0) return false;
      seen.push(g); env.tab.set("cbz.counts.seen", seen.join(","));
      ask(api.hit("view-" + g), true, true).then(function (v) { total(g, "v", v); });
      return true;
    }
    function play(g) {
      if (env.quiet || !known(g)) return false;
      view(g);
      ask(api.hit("play-" + g), true, true).then(function (v) { total(g, "p", v); });
      return true;
    }
    /* Called every second while g is being played in a visible tab. */
    let counted = env.tab.get("cbz.counts.beat"), beating = false;
    function beat(g) {
      if (env.quiet || !known(g) || beating) return;
      const t = moment();
      if (t == null) { if (!asking) takeClock(); return; }
      const b = Math.floor(t / BUCKET), into = t - b * BUCKET;
      if (counted === g + ":" + b || into < 3 || into > BUCKET - 3) return;   // (the edge of a bucket is left alone: two clocks may differ by a second)
      counted = g + ":" + b; env.tab.set("cbz.counts.beat", counted);         // (a reload inside the same two minutes is the same tab)
      beating = true;
      const still = function (f) { return function () { return bucket() === b ? f() : null; }; };
      ask(still(function () { return api.add(g, slot(b), 1); }), true).then(function (v) {
        beating = false;
        if (v == null) return;
        const at = Math.floor(v / SPAN);
        if (at > b) { clock = null; ask(api.add(g, slot(b), -1), true); return; }              // (this clock is behind: take it back)
        if (at < b) {                                                                          // nobody was here: the bucket is an old one
          // (stamped first and counted after: two who come back in the same second both stamp, then both count)
          ask(still(function () { return api.put(g, slot(b), b * SPAN); }), true);
          env.later(function () { ask(still(function () { return api.add(g, slot(b), 1); }), true); }, 3000);
          if (into < BUCKET - 20) ask(still(function () { return api.put(g, slot(b + 1), (b + 1) * SPAN); }), false);
        }
        ask(still(function () { return api.put(g, slot(b + 2), (b + 2) * SPAN); }), false);
      });
    }

    // ---- reading, for the menu -----------------------------------------
    function save() {
      const o = {};
      for (const g in totals) if (totals[g].at || totals[g].v || totals[g].p) o[g] = [totals[g].v, totals[g].p, totals[g].at];
      env.local.set("cbz.counts", JSON.stringify(o));
    }
    try {
      const o = JSON.parse(env.local.get("cbz.counts") || "{}"), t = env.ms();
      for (const g in o) if (known(g) && Array.isArray(o[g]) && t - o[g][2] < DAY && o[g][2] <= t) totals[g] = { v: o[g][0], p: o[g][1], at: o[g][2] };
    } catch (e) {}
    function tell() { watchers.forEach(function (f) { try { f(); } catch (e) {} }); }

    const tried = {};                 // what was asked, when: an answer that does not come is not asked for every second
    function due(id) { const t = env.ms(); if (tried[id] != null && t - tried[id] < NOW_EVERY) return false; tried[id] = t; return true; }
    function readTotals(g, first) {
      const T = totals[g] || (totals[g] = { v: null, p: null, at: 0 });
      if (env.ms() - T.at < TOTALS_OLD || !due("t" + g)) return;
      ask(api.get("play-" + g), first).then(function (p) { if (p !== undefined) { T.at = env.ms(); total(g, "p", p); } });
      ask(api.get("view-" + g), first).then(function (v) { total(g, "v", v); });
    }
    function readNow(g, first) {
      const T = totals[g];
      if (!T || !T.p) return;                                                        // (never started by anybody: nobody is in it)
      if (moment() == null) { if (!asking) takeClock(); return; }
      if (!due("n" + g)) return;
      const read = function (back) {
        let b = null;
        return ask(function () { b = bucket(); return b == null ? null : api.get("now-" + g + "-" + slot(b - back)); }, first).then(function (v) {
          if (v == null || bucket() !== b) return;                                   // (the ring moved on while it was asked)
          return Math.floor(v / SPAN) === b - back ? v % SPAN : 0;
        });
      };
      // the last whole bucket; of the game on screen also the one that is filling
      Promise.all([read(1), first ? read(0) : 0]).then(function (n) {
        if (n[0] === undefined && !n[1]) return;
        live[g] = { n: Math.max(n[0] || 0, n[1] || 0), at: env.ms() }; tell();
      });
    }

    return {
      view: view, play: play, beat: beat,
      /* Called every second while the menu is up: order is its games, the one on screen first. */
      menu: function (order) {
        if (rest > env.ms()) return;
        order.forEach(function (g, i) { if (known(g) && (!i || line.length < 6)) { readTotals(g, !i); readNow(g, !i); } });
      },
      /* {views, plays, now}: each a number above zero, or absent */
      read: function (g) {
        const out = {}, T = totals[g], L = live[g];
        if (T && T.v > 0) out.views = T.v;
        if (T && T.p > 0) out.plays = T.p;
        if (L && L.n > 0 && env.ms() - L.at < NOW_OLD) out.now = L.n;
        return out;
      },
      watch: function (f) { watchers.push(f); },
      // never rounded up: 12,480 is 12.4K
      short: function (n) {
        if (n < 1e4) return n.toLocaleString("en-US");
        const m = n >= 1e6 ? 1e6 : 1e3, v = Math.floor(n / m * 10) / 10;
        return (v >= 100 ? Math.floor(v) : v) + (m === 1e6 ? "M" : "K");
      },
      _bucket: bucket, _clock: takeClock,
    };
  }

  if (typeof module === "object" && module.exports) { module.exports = { make: make, SERVICE: SERVICE, SITE: SITE, BUCKET: BUCKET, SPAN: SPAN }; return; }

  // ================================================================ the page
  const CBZ = window.CBZ = window.CBZ || {};
  if (CBZ.playCounts) return;
  const store = function (which) {
    return {
      get: function (k) { try { return window[which].getItem(k); } catch (e) { return null; } },
      set: function (k, v) { try { window[which].setItem(k, v); } catch (e) {} },
    };
  };
  const N = navigator, LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  function open(cfg) {
    const C = CBZ.playCounts = make(cfg, {
      fetch: function (u, o) { return fetch(u, o); },
      ms: function () { return Date.now(); }, run: function () { return performance.now(); },
      later: function (f, ms) { setTimeout(f, ms); },
      server: function () {
        const t0 = Date.now();
        return fetch(location.pathname, { method: "HEAD", cache: "no-store" }).then(function (r) {
          const d = Date.parse(r.headers.get("date") || "");
          return d ? d + 500 + (Date.now() - t0) / 2 : null;                   // (the line has whole seconds)
        });
      },
      local: store("localStorage"), tab: store("sessionStorage"),
      quiet: N.doNotTrack === "1" || N.doNotTrack === "yes" || window.doNotTrack === "1" || N.globalPrivacyControl === true,
    });
    let run = null, last = null, held = 0;
    setInterval(function () {
      if (document.hidden) { held = 0; return; }
      const at = here(), menu = CBZ.menu && CBZ.menu.open() ? CBZ.menu : null;
      if (!at.on) run = null;
      else if (!run && at.game) { run = at.game; C.play(run); }
      if (run && at.playing) C.beat(run);
      // a game's screen counts once it has stood there a moment: running the
      // arrow keys along the shelf opens none of them
      const game = run || at.game;
      held = game && game === last ? held + 1 : 0; last = game;
      if (held === 2) C.view(game);
      if (menu) { C.menu(menu.order()); menu.paint(); }
    }, 1000);
    if (CBZ.menu) { CBZ.menu.paint(); C.watch(CBZ.menu.paint); }
  }

  /* ---- WHICH GAME THIS PAGE IS, AND IS IT ON --------------------------
     on: its world stands and a run is under way (a pause does not end one);
     playing: and it is moving. A run keeps the game it began as: Gang City's
     arrest puts you in the prison, and that is still Gang City. */
  const $ = function (id) { return document.getElementById(id); };
  const gone = function (id) { const n = $(id); return !!n && !n.getClientRects().length; };
  const PAGES = {
    "battle.html": ["npcwar", function () { return gone("menu"); }],
    "bomb-survivor.html": ["bombsurvivor", function () { return gone("gate"); }],
    "race.html": ["race", function () { return $("card").classList.contains("gone"); }],
    "ocean.html": ["deadwater", function () { return $("gate").classList.contains("off"); }],
    "warlord.html": ["warlord", function () { const W = CBZ.warlord, p = W && W.phase && W.phase(); return !!p && p !== "boot" && p !== "menu" && p !== "over"; }],
    // only its door: the game itself is index.html?president=... (city/president_game.js)
    "president.html": ["president", function () { return false; }],
  };
  const OFFICE = /[?&]president=/.test(location.search);                      // (index.html as the President's office)
  const PAGE = PAGES[location.pathname.split("/").pop()];
  function here() {
    if (PAGE) { let on = false; try { on = !!PAGE[1](); } catch (e) {} return { game: PAGE[0], on: on, playing: on && !(CBZ.micro && CBZ.micro.paused) }; }
    const g = CBZ.game;
    const dressed = function (m) { return m === "city" && (CBZ.STICK_LOOK || CBZ.stickLook) ? "stickcity" : m; };      // (Gang City's mode, a game of its own)
    if (CBZ.menu && CBZ.menu.open()) return { game: dressed(CBZ.menu.game()), on: false, playing: false };
    if (!g) return { game: null };
    const game = OFFICE ? "president" : g.mode === "city" && CBZ.FRONTIER ? "frontier" : dressed(g.mode);
    return { game: game, on: g.state === "playing" || g.state === "paused", playing: g.state === "playing" };
  }

  if (location.hostname === SITE && location.protocol === "https:") open(SERVICE);
  else if (LOCAL) {
    let to = null;
    try { to = new URLSearchParams(location.search).get("counts"); } catch (e) {}
    if (to) fetch(new URL(to, location.origin).pathname).then(function (r) { return r.json(); }).then(function (cfg) { if (cfg && cfg.base && cfg.ns && cfg.ns !== SERVICE.ns) open(cfg); }).catch(function () {});
  }
})();
