/* ============================================================
   systems/title_library.js: THE MAIN MENU, every game of the site on one
   screen. The markup is index.html's #title, the look css/title_hub.css.

   IT RUNS RIGHT AFTER THE MARKUP, before any other game script, so the menu
   answers from its first paint and not some 700 scripts later. What is pressed
   while they are still arriving is kept: a tile is chosen at once, an option
   is pressed again when its owner is there, PLAY puts that game's loading
   screen up (core/loadscreen.js) and starts it the moment it can.

   A TILE CHOOSES, PLAY PLAYS. The first touch of a tile puts that game on the
   screen (its picture, its name, who is in it); touching it again, Enter, or
   PLAY starts it. A game of this page is g.mode, by state.js's
   presentModeSwitch; a game with a page of its own (data-href) is only
   `picked` here and PLAY goes there.
     data-game   which game it is: what the counters, the pictures and
                 "cbz.hub.last" call it
     data-mode   which mode of this page it is, if it is one
   Frontier and Gang City are one mode of two different pages, so on each the
   other one is a link: touching it opens its menu, PLAY opens it running
   (?play=1).

   REMEMBERS. The game you last played is written to "cbz.hub.last" at PLAY;
   it comes first in the library and is chosen when you open the site (the
   script after <body> and config.js read it too). The order is set here once,
   before the first paint, and never changes while anybody looks at it.

   KEYS AND PADS. Arrows and the d-pad or stick go to whatever lies in that
   direction, and arriving at a tile chooses it. Enter or A presses; Enter with
   nothing in focus and START are PLAY. The pad is read here, not by
   systems/gamepad.js, because the engine's loop stands still behind the menu.

   Single-game pages carry one hidden tile (tools/build-web-release.mjs,
   tools/build-disaster-page.mjs): everything here still works, there is just
   nothing to choose from.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const title = document.getElementById("title"), rail = document.getElementById("modeSelect"), play = document.getElementById("playBtn");
  if (!title || !rail || !play || CBZ.menu) return;
  const LS = /[?&]cfg_(BOOT_METER|CITY_BOOT_SCREEN)=0/.test(location.search) ? null : CBZ.loadScreen;
  const root = document.documentElement, body = document.body, KEY = "cbz.hub.last";
  const q = new URLSearchParams(location.search);
  const office = q.has("president");                       // this page as the President's office: it starts itself (city/president_game.js)
  const many = !rail.hidden && !office;                    // the site's menu, not one game's own page
  const load = function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const save = function (id) { try { localStorage.setItem(KEY, id); } catch (e) {} };
  const tiles = Array.from(rail.querySelectorAll(".mode-btn"));
  const id = function (t) { return t.dataset.game || t.dataset.mode; };
  const tileOf = function (key, v) { return tiles.find(function (t) { return t.dataset[key] === v; }); };
  const open = function () { return !office && !title.classList.contains("hidden"); };
  let cur = null, picked = null;                           // the tile on the screen; and the same when it is another page's game
  let keen = false, since = 0;                             // he wants this page's city (it is his last game, or he chose it); when he last chose

  // ================================================================ choosing
  // a mode's classes on <body>, those with two first: the first whose classes are all there is the mode
  const MODE = { sharksim: ["mode-survival", "mode-sharksim"], archipelago: ["mode-survival", "mode-archipelago"], survival: ["mode-survival"], city: ["mode-city"], gungame: ["mode-gungame"], escape: [] };
  // before config.js there is only what the script after <body> put on it
  function pageMode() {
    return CBZ.game ? CBZ.game.mode : Object.keys(MODE).find(function (m) { return MODE[m].every(function (c) { return body.classList.contains(c); }); });
  }
  function toMode(m) {
    if (CBZ.presentModeSwitch) { if (!CBZ.presentModeSwitch(m)) return false; }
    else { CBZ.MENU_PICK = m; if (CBZ.game) CBZ.game.mode = m; }        // state.js is still on its way: it reads the mode when it comes
    Object.values(MODE).forEach(function (L) { L.forEach(function (c) { body.classList.toggle(c, MODE[m].indexOf(c) >= 0); }); });
    return true;
  }
  function choose(t) {
    if (!t || t === cur || leaving) return;
    if (t.dataset.href) picked = t;
    else {
      const was = picked; picked = null;
      if (pageMode() !== t.dataset.mode && !toMode(t.dataset.mode)) { picked = was; return; }
    }
    keen = t.dataset.mode === "city"; since = performance.now();
    latch(false);
    dress(t);
  }

  // ---- the picture, the name, the numbers of the chosen one ------------
  const ghost = document.createElement("div"); ghost.className = "hub-ghost"; ghost.setAttribute("aria-hidden", "true");
  const line = document.createElement("div"); line.className = "hub-counts";
  const launch = document.createElement("div"); launch.className = "hub-launch-hero"; launch.innerHTML = '<div class="logo"></div>';
  title.insertBefore(ghost, title.firstChild);
  let gone = 0;
  const card = title.querySelector(".card-box"), hero = title.querySelector(".hub-hero");
  hero.insertBefore(launch, hero.firstChild);

  // whose loading screen: the chosen game's, or Gang City's in its other clothes
  function scene() { const g = title.dataset.game; return g === "city" && (CBZ.STICK_LOOK || CBZ.stickLook || q.get("stick") === "1") ? "stick" : g; }

  function dress(t) {
    const old = cur && many ? title.dataset.game : "";
    cur = t;
    title.dataset.game = many ? id(t) : id(t) === "city" && body.classList.contains("frontier-boot") ? "frontier" : id(t);
    title.classList.toggle("hub-launch", !!picked);
    if (picked) {
      const w = (t.dataset.logo || t.textContent).split("|"), L = launch.firstChild;
      L.textContent = w[0];
      if (w[1]) { const z = document.createElement("span"); z.className = "z"; z.textContent = w[1]; L.appendChild(z); }
    }
    tiles.forEach(function (b) {
      const on = b === t;
      b.classList.toggle("active", on);
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
    if (LS && open()) LS.warm(scene());                     // (what PLAY will show is drawn while he reads)
    // the picture that was there goes out over the new one
    if (old && old !== title.dataset.game && open()) {
      ghost.dataset.game = old; ghost.classList.add("on");
      void ghost.offsetWidth; ghost.classList.remove("on");
      clearTimeout(gone); gone = setTimeout(function () { delete ghost.dataset.game; }, 500);
    }
    if (!many) return;
    // the numbers stand under the name that shows
    const logo = Array.from(hero.querySelectorAll(".logo")).find(function (l) { return l.getClientRects().length; });
    if (logo && logo.nextSibling !== line) logo.after(line);
    paint();
  }

  // ================================================================ numbers
  // never rounded up: 12,480 is 12.4K
  function short(n) {
    if (n < 1e4) return n.toLocaleString("en-US");
    const m = n >= 1e6 ? 1e6 : 1e3, v = Math.floor(n / m * 10) / 10;
    return (v >= 100 ? Math.floor(v) : v) + (m === 1e6 ? "M" : "K");
  }
  const ICON = {
    plays: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 1v8l7-4z"/></svg>',
    views: '<svg viewBox="0 0 14 10" aria-hidden="true"><path fill-rule="evenodd" d="M7 1C4 1 1.5 3 .5 5 1.5 7 4 9 7 9s5.5-2 6.5-4C12.5 3 10 1 7 1zm0 6.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>',
  };
  const word = function (n, one, more) { return n.toLocaleString("en-US") + " " + (n === 1 ? one : more); };
  function paint() {
    if (!many) return;
    const C = CBZ.playCounts;
    tiles.forEach(function (t) {
      const c = C ? C.read(id(t)) : {}, key = [c.now, c.plays, c.views].join();
      if (t._counts !== key) {
        t._counts = key;
        const name = t.querySelector("span").textContent;
        let live = t.querySelector(".mode-live"), tot = t.querySelector(".mode-counts");
        if (!live) { live = document.createElement("i"); live.className = "mode-live"; t.appendChild(live); tot = document.createElement("small"); tot.className = "mode-counts"; t.appendChild(tot); }
        live.hidden = !c.now; live.textContent = c.now ? short(c.now) : "";
        tot.hidden = !c.plays && !c.views;
        tot.innerHTML = (c.plays ? "<b>" + ICON.plays + short(c.plays) + "</b>" : "") + (c.views ? "<b>" + ICON.views + short(c.views) + "</b>" : "");
        t.setAttribute("aria-label", [name, c.now ? c.now.toLocaleString("en-US") + " playing now" : "", c.plays ? word(c.plays, "play", "plays") : "", c.views ? word(c.views, "view", "views") : ""].filter(Boolean).join(", "));
      }
      if (t === cur && line._for !== id(t) + key) {
        line._for = id(t) + key;
        line.innerHTML = (c.now ? '<b class="live">' + short(c.now) + " playing</b>" : "") + (c.plays ? "<b>" + short(c.plays) + (c.plays === 1 ? " play" : " plays") + "</b>" : "") + (c.views ? "<b>" + short(c.views) + (c.views === 1 ? " view" : " views") + "</b>" : "");
      }
    });
  }

  // ================================================================ playing
  const said = "Loading\u2026"; let label = "Play";
  let waiting = 0, leaving = 0, jump = 0;                  // timers: for the scripts, for another page
  let early = document.readyState === "loading" ? new Map() : null;     // what was pressed while the page is still coming, see below
  function busy(on) {
    if (on === (play.getAttribute("aria-busy") === "true")) return;
    if (on) { label = play.textContent; play.textContent = said; play.setAttribute("aria-busy", "true"); }
    else { if (play.textContent === said) play.textContent = label; play.removeAttribute("aria-busy"); }
  }
  // PLAY before the scripts are in: its loading screen is up from here, and state.js goes on with it when it can
  function latch(on, cut) {
    if (waiting) { clearInterval(waiting); waiting = 0; }
    if (!on) { busy(false); return; }
    if (many) save(id(cur));
    if (LS) { if (!LS.up()) LS.load(scene(), { cut: cut, slot: scene() + ".page", steps: [["page", 4000], ["rest", 8000]] }).step("page"); } else busy(true);
    waiting = setInterval(function () { if (ready()) { latch(false); press(); } }, 60);
  }
  function ready() { return CBZ.bootComplete && !early; }
  function go(t, start) {
    if (start) save(id(t));
    const to = t.dataset.href + (start && t.dataset.flavor ? "&play=1" : "");
    if (start && LS) { LS.go(scene(), to); return; }
    busy(true); clearTimeout(leaving); clearTimeout(jump);
    leaving = setTimeout(stay, 9000);                      // (no line: the button comes back)
    jump = setTimeout(function () { location.href = to; }, 30);   // (its picture is on the screen before the page goes)
  }
  function stay() { clearTimeout(leaving); leaving = 0; busy(false); }
  function press() { play.click(); }
  // on #title, before state.js's own listeners on the button (it binds click and pointerup)
  const onPlay = function (e) {
    if (!e.target.closest || !e.target.closest("#playBtn")) return;
    if (!picked && ready()) {
      if (CBZ.game.state !== "title") return;
      if (many) save(id(cur));
      return;
    }
    e.stopPropagation(); e.preventDefault();
    if (e.type !== "click") return;
    if (picked) go(picked, true); else if (!waiting) latch(true);
  };
  title.addEventListener("click", onPlay, true);
  title.addEventListener("pointerup", onPlay, true);
  addEventListener("pageshow", function (e) { if (e.persisted) { stay(); latch(false); sync(); } });

  // a picture that did not come is no broken-picture mark: the tile stands with its name
  rail.querySelectorAll(".mode-art").forEach(function (i) {
    if (i.complete && !i.naturalWidth) i.remove(); else i.addEventListener("error", function () { i.remove(); });
  });

  if (many) rail.addEventListener("click", function (e) {
    const t = e.target.closest ? e.target.closest(".mode-btn") : null;
    if (!t) return;
    // (a script's click only ever chooses: some sixty tools press the lit tile and start the run themselves)
    if (t === cur) { if (e.isTrusted) press(); return; }
    // another game's options are another height: the tile stays under the finger
    const y = t.getBoundingClientRect().top;
    choose(t);
    card.scrollTop += t.getBoundingClientRect().top - y;
    if (t.dataset.flavor && picked === t) go(t, false);
  });

  /* AN OPTION PRESSED BEFORE ITS OWNER IS THERE (a career, a map, graphics)
     lights up now and is pressed again when the page is complete. */
  if (early) {
    const hold = function (e) {
      const b = e.target.closest ? e.target.closest("button") : null;
      if (!b || b === play || rail.contains(b)) return;
      e.stopPropagation();
      if (e.type !== "click") return;
      const alone = b.classList.contains("new-life-btn"), group = b.parentNode;
      early.set(alone ? title : group, b);
      if (!alone) group.querySelectorAll("button").forEach(function (o) { o.classList.toggle("active", o === b); });
    };
    title.addEventListener("click", hold, true); title.addEventListener("pointerup", hold, true);
    document.addEventListener("DOMContentLoaded", function () {
      title.removeEventListener("click", hold, true); title.removeEventListener("pointerup", hold, true);
      const all = early; early = null; since = performance.now();
      all.forEach(function (b) { if (b.isConnected) b.click(); });
    }, { once: true });
  }

  // ================================================================ keys, pad
  const shows = function (n) { return !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== "none"; };
  // something lies over the menu: it has the keys
  const covered = function () { return CBZ.settingsOpen || document.querySelector("dialog[open]") || shows(document.getElementById("netJoin")) || shows(document.getElementById("bootload")); };
  function move(dx, dy) {
    const from = title.contains(document.activeElement) && document.activeElement !== title ? document.activeElement : cur && shows(cur) ? cur : play;
    const A = from.getBoundingClientRect(), ax = A.left + A.width / 2, ay = A.top + A.height / 2;
    let best = null, bs = Infinity;
    title.querySelectorAll("button, summary, a[href]").forEach(function (n) {
      if (n === from || n.disabled || !shows(n)) return;
      const B = n.getBoundingClientRect(), bx = B.left + B.width / 2, by = B.top + B.height / 2;
      // how far ahead its near edge is, and how far to the side it lies
      const ahead = dx ? (bx - ax) * dx : (by - ay) * dy, edge = dx > 0 ? B.left - A.right : dx < 0 ? A.left - B.right : dy > 0 ? B.top - A.bottom : A.top - B.bottom;
      if (ahead < 2 || edge < -6) return;
      const side = dx ? Math.max(0, B.top - A.bottom + 4, A.top - B.bottom + 4) : Math.max(0, B.left - A.right + 4, A.left - B.right + 4);
      const off = dx ? Math.abs(by - ay) : Math.abs(bx - ax);
      const s = Math.max(0, edge) + side * 3 + off * 0.35;
      if (s < bs) { bs = s; best = n; }
    });
    if (!best) return;
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (many && rail.contains(best)) choose(best);
  }
  const ARROW = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  document.addEventListener("keydown", function (e) {
    if (!open() || e.altKey || e.ctrlKey || e.metaKey || covered()) return;
    const a = document.activeElement, on = a && a !== body && a !== root;
    if (on && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    if (ARROW[e.key]) { e.preventDefault(); move(ARROW[e.key][0], ARROW[e.key][1]); return; }
    if (e.key === "Enter" && !e.repeat && !(on && /^(BUTTON|SUMMARY|A)$/.test(a.tagName))) { e.preventDefault(); press(); }
  });

  let pads = false; const was = {}; let next = 0;
  function padTurn() {
    let P = null;
    try { P = Array.from(navigator.getGamepads()).find(function (p) { return p && p.connected; }); } catch (e) {}
    CBZ.menu.pad = !!P;
    if (!P) { pads = false; return; }
    requestAnimationFrame(padTurn);
    const hit = function (i) { const d = !!(P.buttons[i] && P.buttons[i].pressed), n = d && !was[i]; was[i] = d; return n; };
    const start = hit(9), a = hit(0);
    const x = P.axes[0] || 0, y = P.axes[1] || 0, held = function (i) { return P.buttons[i] && P.buttons[i].pressed; };
    const dx = held(15) || x > 0.55 ? 1 : held(14) || x < -0.55 ? -1 : 0, dy = dx ? 0 : held(13) || y > 0.55 ? 1 : held(12) || y < -0.55 ? -1 : 0;
    const dir = dx + "," + dy, now = performance.now(), turned = was.dir !== dir; was.dir = dir;
    if (!was.ready) { was.ready = true; return; }          // (the press that woke it up)
    if (!open() || document.hidden || covered()) return;
    if (start || a || dx || dy) title.classList.add("pad-on");
    if ((dx || dy) && (turned || now > next)) { next = now + (turned ? 380 : 130); move(dx, dy); }
    if (start) press();
    else if (a) {
      const n = document.activeElement;
      if (n && title.contains(n) && n !== cur && n !== title) n.click(); else press();
    }
  }
  function padOn() { if (!pads) { pads = true; padTurn(); } }
  addEventListener("gamepadconnected", padOn);
  title.addEventListener("pointerdown", function () { title.classList.remove("pad-on"); });

  // ================================================================ for the others
  // state.js: the title is up; or (set) somebody has set a mode after the boot, and that is the game now
  function sync(set) {
    if (picked && set && CBZ.bootComplete) picked = null;
    if (!picked) { const t = tileOf("mode", pageMode()); if (t && t !== cur) dress(t); }
    paint();
  }
  CBZ.menu = {
    many: many, open: open, sync: sync, paint: paint, pad: false,
    away: function () { return !!picked; },                // the chosen one is another page's
    game: function () { return title.dataset.game; },
    order: function () { return [title.dataset.game].concat(tiles.map(id).filter(function (g) { return g !== title.dataset.game; })); },
    /* Shall state.js build the city behind the menu? It cannot be left half
       done, so whoever then plays something else waits for the rest of it:
       only for one who wants it, or who has stood there for a while. */
    sure: function () { return !picked && (keen || !many || performance.now() - since > 6000); },
  };

  // ================================================================ the first paint
  if (many) {
    // Gang City's page or Frontier's: the other one is a link
    const gang = tileOf("game", "city"), front = tileOf("game", "frontier");
    const there = body.classList.contains("frontier-boot") ? gang : front, here = there === gang ? front : gang;
    if (gang && front) {
      here.dataset.mode = "city"; delete here.dataset.href; there.dataset.mode = "other-city"; there.dataset.flavor = "1";
      there.dataset.href = there === front ? "index.html?frontier=1" : "index.html?mode=city";
    }
    const last = load(), t = tileOf("game", last);
    if (t) rail.insertBefore(t, rail.firstChild);
    tiles.length = 0; tiles.push.apply(tiles, rail.querySelectorAll(".mode-btn"));
    const now = q.get("play") === "1";
    if (now) { q.delete("play"); try { history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); } catch (e) {} }
    if (t && t.dataset.href && !t.dataset.flavor && !q.get("mode") && here === gang) picked = t;
    keen = !picked && pageMode() === "city" && (t === here || q.get("mode") === "city" || here === front);
    dress(picked || tileOf("mode", pageMode()) || here);
    if (now) latch(true, true);
  } else dress(tiles[0] || rail);
})();
