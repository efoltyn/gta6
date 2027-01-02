/* ============================================================
   core/loadscreen.js: THE LOADING SCREEN, one for every game.

   What is seen between PLAY and the first moment of a game: a
   small picture of that game, its name, a line and a number.
   Nothing else. No tips, no made-up steps.

   HOW IT STAYS ALIVE. A world build takes the page's thread for
   seconds, and nothing the page itself draws moves meanwhile. So
   the picture and the number are drawn by a thread of their own
   (workers/loadscene.js), which goes on while the page is inside a
   builder and still hears postMessage from it. A thread is no help
   while the graphics process itself is stuck, in the shaders of
   the scene behind the menu for one. So nothing waits for it: the
   first picture is made while the menu is read (warm) and is part
   of the card from its first paint; it drifts, the line fills and
   a light runs along it as transform animations, which the
   compositor moves by itself. The thread's picture begins with
   that very frame and lies over it. No worker at all: the page
   draws the picture whenever it has a turn.

   THE LINE IS HONEST. A load is a list of steps, each as long as
   it took on this machine the last time (localStorage, one table
   per game). A step that begins puts the line where the truth is;
   in between it goes as fast as the step is expected to, and when
   the step takes longer it slows down and never stands still at
   99. What the picture shows is the same number: the cell door is
   as far open as the load is done, the boat as near the port.

   WHAT IT COSTS. The picture is at most 0.9 million pixels (0.55
   on a phone), so 3.6 MB a buffer (2.2): one while the menu is
   read, up to four while the card is up. When it goes, the thread
   is ended and the canvases are dropped: nothing is left in play.
   No files with pictures.

   USE. On any page, first thing in <body>:
     <script src="../src/core/loadscreen.js" data-game="warlord"
             data-steps="files 5000, world 3000, frames 4000"></script>
   puts it up before the first paint, at its first step. Then
     CBZ.loadScreen.load(game, { steps: [["files", 900], ["world", 2500]] })
                                 up (or on with it, if it is up); the
                                 milliseconds are the first guess, a third
                                 value says that part of it is done
     CBZ.loadScreen.step(name)   this step begins
     CBZ.loadScreen.progress(f)  0..1 of the step (or of the load, if
                                 it has no steps)
     CBZ.loadScreen.painted(fn)  fn, once the card is on the screen: a
                                 build that takes the thread begins in it
     CBZ.loadScreen.done(cb)     the first frame is there: fill, fade;
                                 or .ready(cb): when frames are cheap
     CBZ.loadScreen.go(game, url) that game is on another page: the screen
                                 now, and the page opens with the same one
     CBZ.loadScreen.warm(game)   a menu is read, and PLAY would be this
                                 game: data-next="npcwar" on the tag says it
     CBZ.loadScreen.fail(o)      it did not work: { text, retry, back }
   index.html's games come through systems/bootprogress.js, which
   knows their steps.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  if (CBZ.loadScreen) return;

  // ======================================================================
  //  THE GAMES, by the menu's ids (index.html data-game): name (the second
  //  word wears the color), color (the menu's, css/title_hub.css), and the
  //  ground under the picture until its first frame is there
  // ======================================================================
  const GAMES = {
    escape:       { name: ["Prison", "Escape"],     accent: "#ff8a1f", ground: "#0c1118" },
    survival:     { name: ["Disaster", "Survival"], accent: "#ff5b3a", ground: "#0b1418" },
    gungame:      { name: ["Gun", "Game"],          accent: "#c6f23a", ground: "#10150c" },
    sharksim:     { name: ["Shark", "Sim"],         accent: "#3fc7ff", ground: "#06283f" },
    archipelago:  { name: ["The", "Isles"],         accent: "#4fd8c0", ground: "#27405a" },
    city:         { name: ["Gang", "City"],         accent: "#ffc62e", ground: "#141a30" },
    frontier:     { name: ["Front", "ier"],         accent: "#ffba77", ground: "#1b3140", joined: true },
    stick:        { name: ["Stick", "City"],        accent: "#d8452e", ground: "#ece7da", paper: true },
    npcwar:       { name: ["NPC", "War"],           accent: "#ff6a3d", ground: "#1c1512" },
    warlord:      { name: ["Desert", "Warlord"],    accent: "#ffa24a", ground: "#2a1a0e" },
    bombsurvivor: { name: ["Bomb", "Survivor"],     accent: "#ff7a45", ground: "#0b111c" },
    race:         { name: ["Bull", "ring"],         accent: "#ff3b30", ground: "#090b11", joined: true },
    president:    { name: ["Presi", "dent"],        accent: "#d9b75c", ground: "#0e1626", joined: true },
    deadwater:    { name: ["Dead", "Water"],        accent: "#f0a028", ground: "#04121c" },
  };
  const nameOf = function (G) { return G.name.join(G.joined ? "" : " "); };

  const me = document.currentScript, SRC = (me && me.src) || "src/core/loadscreen.js";
  const ROOT = SRC.replace(/src\/core\/loadscreen\.js.*$/, "");
  const SCENES = ROOT + "src/workers/loadscene.js?v=real1227";
  const FONT = ROOT + "assets/fonts/oswald-latin-var.woff2";
  const PHONE = Math.min(screen.width || 9999, screen.height || 9999) < 600;
  const now = function () { return performance.now(); };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const calm = function () { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  // ======================================================================
  //  THE CARD
  // ======================================================================
  const FADE_IN = 240, FADE_OUT = 460, CITY_OUT = 185;
  const CSS = `
@font-face{font-family:Oswald;font-style:normal;font-weight:400 700;font-display:swap;src:url('${FONT}') format('woff2')}
#bootload{position:fixed;inset:0;z-index:9000;display:none;overflow:hidden;contain:strict;background:var(--ls-ground);color:#fff;
  font:500 16px/1.4 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;user-select:none;-webkit-user-select:none;touch-action:none;cursor:default}
#bootload .ls-pic{position:absolute;inset:0;transform-origin:62% 40%;animation:lsDrift 28s ease-in-out infinite alternate}
#bootload.action picture,#bootload.action img,#bootload.action .ls-shot{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#bootload.action .ls-low{padding-top:16vh;background:linear-gradient(0deg,rgba(4,7,13,.94),rgba(4,7,13,.55) 45%,transparent)}
#bootload.action .ls-run{right:0}
#bootload canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#bootload .ls-low{--side:clamp(20px,4.4vw,64px);position:absolute;left:0;right:0;bottom:0;
  padding:0 max(var(--side),env(safe-area-inset-right)) max(clamp(22px,5.4vh,56px),calc(env(safe-area-inset-bottom) + 14px)) max(var(--side),env(safe-area-inset-left))}
#bootload .ls-name{display:inline-block;margin:0 0 clamp(6px,1.6vh,14px);font:700 clamp(40px,min(7.4vw,12vh),104px)/.94 Oswald,'Arial Narrow',Arial,sans-serif;
  letter-spacing:.01em;text-transform:uppercase;color:#fff;text-shadow:0 8px 34px rgba(0,0,0,.5);transform-origin:0 0;will-change:transform}
#bootload .ls-name b{font-weight:700;color:var(--ls-accent)}
#bootload .ls-line{position:relative;width:min(560px,100%);height:28px}
#bootload .ls-run{position:absolute;left:0;right:54px;top:12px;height:4px;border-radius:2px;overflow:hidden}
#bootload .ls-run b{display:block;height:100%;background:var(--ls-accent);transform-origin:0 0;transform:scaleX(0)}
#bootload .ls-way{background:rgba(255,255,255,.2)}
#bootload.paper .ls-way{background:rgba(26,28,34,.2)}
#bootload .ls-run i{display:block;width:26%;height:100%;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.5),rgba(255,255,255,0));animation:lsRun 2.1s linear infinite}
#bootload .ls-say{display:none}
#bootload.failed .ls-line{display:none}
#bootload.failed .ls-say{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;padding-top:4px}
#bootload .ls-say p{flex:1 1 240px;max-width:26em;margin:0 8px 0 0;font-size:17px}
#bootload .ls-say button{min-height:46px;padding:0 24px;border-radius:12px;border:1px solid rgba(255,255,255,.28);background:rgba(8,12,18,.6);color:#fff;
  font:600 15px/1 Oswald,'Arial Narrow',Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer}
#bootload .ls-say button:first-of-type{background:var(--ls-accent);color:#14100a;border-color:transparent}
#bootload.paper,#bootload.paper .ls-name{color:#1a1c22;text-shadow:none}
#bootload.in{animation:lsIn ${FADE_IN}ms ease-out both}
#bootload.out{animation:lsOut ${FADE_OUT}ms ease-in both;pointer-events:none}
@keyframes lsIn{from{opacity:0}to{opacity:1}}
@keyframes lsOut{from{opacity:1}to{opacity:0}}
@keyframes lsDrift{from{transform:scale(1.015)}to{transform:scale(1.07)}}
@keyframes lsRun{from{transform:translateX(-110%)}to{transform:translateX(420%)}}
@keyframes lsGlide{from{transform:var(--ls-from)}to{transform:none}}
@media (orientation:portrait){
  #bootload .ls-low{padding-bottom:max(9vh,calc(env(safe-area-inset-bottom) + 24px))}
  #bootload .ls-name{font-size:clamp(40px,14.5vw,92px)}
}
@media (prefers-reduced-motion:reduce){
  #bootload .ls-pic,#bootload .ls-name{animation:none!important}
  #bootload .ls-run i{display:none}
  #bootload.in,#bootload.out{animation-duration:.01s}
}`;

  let card = null, el = null;               // the element, and the parts of it that are filled in
  let id = "", up = false, failed = false;  // whose card it is, and is it on the screen
  let leaving = 0, solid = 0;               // the timer of its going; when it has faded in

  function make(tag, cls, into) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (into) into.appendChild(n);
    return n;
  }
  function build() {
    if (card) return;
    make("style", "", document.head || document.documentElement).textContent = CSS;
    card = make("div");
    card.id = "bootload";
    const low = make("div", "ls-low", card);
    el = { name: make("div", "ls-name", low), line: make("div", "ls-line", low), say: make("div", "ls-say", low), fill: null, view: null, pic: null, bar: null, poster: null };
    el.name.setAttribute("aria-hidden", "true");
    el.say.setAttribute("role", "alert");
    el.fill = make("b", "", make("div", "ls-run ls-way", el.line));                  // (under the thread's own line)
    make("i", "", make("div", "ls-run", el.line));                                   // (over it)
    (document.body || document.documentElement).appendChild(card);
    addEventListener("pageshow", function (e) { if (e.persisted) hide(); });          // (back to a page that was left through it)
  }
  // the picture's size, and how many pixels it may have
  function room() {
    const w = innerWidth || 800, h = innerHeight || 600;
    return { w: w, h: h, s: Math.min(window.devicePixelRatio || 1, Math.sqrt((PHONE ? 0.55e6 : 0.9e6) / (w * h))) };
  }
  // and the line's
  function measure() {
    const line = el.line.getBoundingClientRect();
    return Object.assign(room(), { lw: Math.max(120, line.width || 300), lh: line.height || 28, ls: Math.min(window.devicePixelRatio || 1, 2) });
  }
  // the window has another shape now
  let turning = 0;
  addEventListener("resize", function () { clearTimeout(turning); turning = setTimeout(turned, 60); });
  function turned() {
    if (!up) { if (wish) warm(wish.split(",")[0]); return; }
    if (el.poster) { el.poster.remove(); el.poster = null; }
    tell("size", measure());
  }
  // a canvas is given away for good: every card gets two new ones
  function canvases() {
    unpaint();
    el.view = make("div", "ls-pic");
    el.pic = make("canvas", "", el.view);
    el.bar = make("canvas");
    card.insertBefore(el.view, card.firstChild);
    el.line.insertBefore(el.bar, el.line.lastChild);
  }
  function unpaint() { clearTimeout(advance); if (el.view) { for (const c of el.view.querySelectorAll(".ls-shot")) c.width = c.height = 0; el.view.remove(); el.bar?.remove(); } el.view = el.pic = el.bar = el.poster = null; }

  // the menu's own name of this game, if it is on the page: the card's comes from where that one stands
  let from = null;
  function find(G) {
    const flat = function (s) { return String(s || "").replace(/\s+/g, "").toLowerCase(); };
    from = null;
    for (const n of document.querySelectorAll("#title .logo, #menu h1, #card h1, #gate h1")) {
      const b = n.getBoundingClientRect(), s = parseFloat(getComputedStyle(n).fontSize);
      if (b.width && b.height && s && flat(n.textContent) === flat(nameOf(G))) { from = { left: b.left, top: b.top, height: b.height, size: s }; return; }
    }
  }
  function glide() {
    el.name.style.animation = "";
    if (!from) return;
    const to = el.name.getBoundingClientRect(), k = from.size / (parseFloat(getComputedStyle(el.name).fontSize) || from.size);
    if (from.height > from.size * 1.7 || k < 0.4 || k > 2.5) return;                  // (set in two lines there: it would not fit itself)
    el.name.style.setProperty("--ls-from", "translate3d(" + (from.left - to.left).toFixed(1) + "px," + (from.top - to.top).toFixed(1) + "px,0) scale(" + k.toFixed(3) + ")");
    el.name.style.animation = "lsGlide .62s cubic-bezier(.22,.8,.24,1) both";
  }

  // ======================================================================
  //  WHO DRAWS IT: a thread (made while the menu is read, so that it is
  //  there when PLAY takes this one), or this page where there is none
  // ======================================================================
  let spare = null, hand = null, local = null, by = "off", tape = null, drawn = false;
  const THREADS = !!window.Worker && !!HTMLCanvasElement.prototype.transferControlToOffscreen;

  function hire() {
    if (!THREADS) return null;
    let w = null;
    try { w = new Worker(SCENES); } catch (e) { return null; }
    w.onmessage = function (e) {
      if (e.data.t === "up") w.up = true;
      else if (e.data.t === "poster") keep(e.data);
      else if (e.data.t === "drawn") drawn = drawn || hand === w;
      else if (e.data.t === "tape") tape = { tape: e.data.tape, workerNow: e.data.now, pageNow: now() };
    };
    w.onerror = function (e) {
      e.preventDefault();
      console.warn("[loading screen] its thread stopped, the page draws: " + (e.message || "no such file") + " " + (e.lineno || ""));
      w.terminate();
      if (spare === w) spare = null;
      if (hand === w) { hand = null; canvases(); draw(); }
    };
    return w;
  }
  /* THE FIRST PICTURE, MADE AHEAD. While a menu is read its thread stands ready, and has drawn the picture the
     card begins with: { id, w, h, clock, pic }. `clock` is the moment of the scene it shows; the thread goes on
     from that one, so the moving picture comes out of this one without a jump. */
  let poster = null, wish = "", clock = 0;
  const moment = function () { return calm() ? 3.4 : (Date.now() % 36e5) / 1000; };
  function warm(game) {
    if (sets[game]) { prepare(game); return; }
    if (up) return;
    if (!THREADS) { fetchScenes(); return; }
    if (!spare) { spare = hire(); wish = ""; }
    const r = room(), G = GAMES[game], w = G ? [game, r.w, r.h].join() : "";
    if (!spare || !G || w === wish) return;
    wish = w;
    spare.postMessage(Object.assign({ t: "poster", id: game, paper: !!G.paper, clock: moment() }, r));
  }
  function forget() { if (poster) poster.pic.close(); poster = null; wish = ""; }
  function keep(d) {
    if (up ? d.id !== id || drawn || el.poster : [d.id, d.w, d.h].join() !== wish) { d.pic.close(); return; }       // (another one was chosen since)
    if (poster) poster.pic.close();
    poster = d;
    if (up) hang();
  }
  // onto the card, under the canvas the thread draws on. True: it hangs there
  function hang() {
    const d = poster, r = room();
    if (!d || d.id !== id || Math.abs((d.w * r.h) / (d.h * r.w) - 1) > 0.05) { forget(); return false; }        // (a phone's address bar comes and goes)
    const c = document.createElement("canvas"), ctx = c.getContext("bitmaprenderer");
    if (!ctx) { forget(); return false; }
    c.width = d.pic.width;
    c.height = d.pic.height;
    ctx.transferFromImageBitmap(d.pic);
    el.view.insertBefore(c, el.pic);
    el.poster = c;
    clock = d.clock;
    poster = null;
    wish = "";
    return true;
  }

  function look(G) {
    return Object.assign({ id: id, clock: clock, accent: G.accent, paper: !!G.paper, ground: G.ground, still: calm(), font: FONT }, measure());
  }
  // These are offline takes. The game requests one cut for the current
  // orientation. It never starts another 3D scene or loads the icon gallery.
  const sets = {
    city: ["night-run","last-word","vault","freefall","lockdown","departure","redline","nightmares","the-detail","offshore","tender"],
    frontier: ["broken-arrow","dust-run","offshore","the-detail","fox-two","beachhead","departure","red-line","intercept","sea-hawks","tender","freefall"]
  };
  const roles = {
    pilot: ["fox-two","broken-arrow","sea-hawks"], racer: ["night-run","redline"],
    exec: ["departure","tender","night-run"], president: ["the-detail"],
    hustler: ["vault","night-run","redline"], captain: ["offshore","intercept","departure"],
    debtor: ["lockdown","last-word"], contract: ["freefall","last-word"],
    barfly: ["nightmares","last-word"], wick: ["last-word","nightmares","freefall"]
  };
  // Gallery links use an allowlist so the URL never selects an arbitrary file.
  const retake = id => /^(dust-run|red-line|fox-two|offshore|departure|intercept|tender|beachhead)$/.test(id) ? "location2" : "location1";
  const icon = new URLSearchParams(window.location?.search).get("icon");
  if (icon && ["broken-arrow","last-word","offshore","night-run","dust-run","lockdown","departure","nightmares","sea-hawks"].includes(icon)) {
    for (const link of document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]')) {
      link.dataset.chosen = "yes";
      link.href = ROOT + "assets/action/" + icon + ".png?v=" + retake(icon);
    }
  }
  const cover = {}, selection = {};
  const url = (name, shape) => ROOT + "assets/action/" + name + "-" + shape + ".webp?v=" + retake(name);
  function choose(pool, previous) {
    const n = Math.floor(Math.random() * pool.length);
    return pool[n] === previous ? pool[(n + 1) % pool.length] : pool[n];
  }
  function setCover(game, name) {
    cover[game] = name;
    const style = document.documentElement.style;
    for (const shape of ["w","p"]) style.setProperty("--art-" + game + "-" + shape, 'url("' + url(name,shape) + '")');
  }
  function prepare(game) {
    if (cover[game]) return;
    const key = "cbz.art." + game;
    let last;
    try { last = localStorage.getItem(key); } catch (_) {}
    // Use the signature scene for each game's first launch.
    setCover(game, last ? choose(sets[game], last) : sets[game][0]);
    try { localStorage.setItem(key, cover[game]); } catch (_) {}
  }
  document.addEventListener("click", function (event) {
    const btn = event.target.closest?.("#title button[data-origin], #originPlaneSelect button, #originBoatSelect button");
    if (!btn || btn.disabled) return;
    const game = btn.closest("#title").dataset.game;
    if (!sets[game]) return;
    const role = selection[game] = btn.dataset.origin || (btn.closest("#originPlaneSelect") ? "pilot" : "captain");
    let scene;
    if (role === "pilot") {
      const plane = CBZ.cityOriginPlane?.() || "";
      scene = /^(B-2|B-52)/i.test(plane) ? "broken-arrow" : /^(AH-|UH-)/i.test(plane) ? "sea-hawks" : "fox-two";
    } else if (role === "captain") {
      const boat = CBZ.cityOriginBoatKey?.() || "";
      scene = boat === "landing" ? "beachhead" : /^yacht/.test(boat) ? "departure" :
        /^(patrol|cutter)$/.test(boat) ? "intercept" : "offshore";
    }
    setCover(game, scene || choose(roles[role] || sets[game], cover[game]));
  });

  let advance = 0;
  function still() {
    unpaint();
    by = "still";
    drawn = true;
    prepare(id);
    card.classList.add("action");
    const view = el.view = make("div", "ls-pic");
    card.insertBefore(view, card.firstChild);
    // Reuse the already visible cover immediately. A slow build may see
    // another shot. Never gate play, boot progress, or Continue on a decode.
    const pool = roles[selection[id]] || sets[id];
    let current = cover[id];
    /* ONE PICTURE IN MEMORY, NOT EVERY ONE THAT WAS SHOWN. A picture taken off the page stays decoded in the browser for a
       minute, five and a half megabytes each: at the end of a phone's load, when it holds the most, six of them were still
       there. From the second on they are drawn from a bitmap that is let go of as they leave; the first is a plain one. */
    let first = true;
    const off = function (n) { n.remove(); if (n.width) n.width = n.height = 0; };
    function over(n) {
      if (el.view !== view || view.lastChild === n) return false;
      const old = view.firstChild;
      view.appendChild(n);
      if (old && !calm() && n.animate) n.animate([{opacity:0},{opacity:1}], {duration:460}).onfinish = () => off(old);
      else if (old) off(old);
      if (!calm()) advance = setTimeout(next, 6200);
      return true;
    }
    function show(name) {
      if (!first && window.createImageBitmap && window.fetch) {
        fetch(url(name, matchMedia("(orientation: portrait)").matches ? "p" : "w")).then((r) => r.blob()).then((b) => createImageBitmap(b)).then(function (m) {
          const c = make("canvas"), x = c.getContext("bitmaprenderer"); c.className = "ls-shot"; c.width = m.width; c.height = m.height;
          if (!x) { m.close(); plain(name); return; }
          x.transferFromImageBitmap(m); if (!over(c)) c.width = c.height = 0;
        }).catch(function () { plain(name); });
        return;
      }
      first = false; plain(name);
    }
    function plain(name) {
      const pic = make("picture"), src = make("source", "", pic);
      src.media = "(orientation: portrait)";
      src.srcset = url(name,"p");
      const img = make("img", "", pic);
      img.alt = ""; img.decoding = "async";
      img.onload = function () { over(pic); };
      img.onerror = function () {
        if (el.view !== view || view.firstChild) return;
        img.onerror = null;
        src.remove();
        img.src = ROOT + (id === "city" ? "assets/keyart/city.jpg" : "assets/portal/frontier.jpg") + "?v=location1";
      };
      img.src = url(name,"w");
    }
    function next() {
      if (el.view !== view || !up || failed || leaving) return;
      if (document.hidden) { advance = setTimeout(next, 6200); return; }
      current = choose(pool.length > 1 ? pool : sets[id], current);
      show(current);
    }
    show(current);
  }
  function paint(G) {
    if (sets[id]) { if (spare) { spare.terminate(); spare = null; forget(); } still(); return; }
    canvases();
    drawn = false;
    clock = moment();
    const there = hang(), w = spare || hire();
    spare = null;
    if (!w) { draw(); return; }
    try {
      const pic = el.pic.transferControlToOffscreen(), line = el.bar.transferControlToOffscreen();
      w.postMessage(Object.assign({ t: "init", pic: pic, line: line, soft: there || w.up ? 0 : 280 }, look(G)), [pic, line]);
      hand = w;
      by = "worker";
    } catch (e) { w.terminate(); canvases(); draw(); }
  }
  let scenes = 0;                                   // (the pictures as a script: 1 asked for, 2 there)
  function fetchScenes() {
    if (scenes) return;
    scenes = 1;
    const s = make("script");
    s.src = SCENES;
    s.onload = function () { scenes = 2; if (up && !sets[id] && !hand && !local) draw(); };
    (document.head || document.documentElement).appendChild(s);
  }
  function draw() {
    if (scenes < 2) { fetchScenes(); return; }
    by = "page";
    local = CBZ.loadShow.Show();
    local.init(Object.assign({ pic: el.pic, line: el.bar, face: true }, look(GAMES[id])));
    local.seg(seg);
  }
  function tell(t, d) {
    if (hand) hand.postMessage(Object.assign({}, d, { t: t }));
    else if (local) local[t](d);
  }
  function askTape() {
    if (hand) hand.postMessage({ t: "tape" });
    else if (local) tape = { tape: local.tape(), workerNow: now(), pageNow: now() };
  }
  // (its last word is its tape: what it showed, and when. tools/boot-meter-check.mjs reads it)
  function drop() {
    askTape();
    const w = hand;
    if (w) setTimeout(function () { w.terminate(); }, 250);
    if (local) local.stop();
    hand = local = null;
    unpaint();
  }

  // ======================================================================
  //  HOW LONG THINGS TOOK HERE: { slot: { step: ms, ..., $: [their order] } }
  //  A slot is a game and what of it is loaded ("city", "city.page").
  // ======================================================================
  const KEY = "cbz.load.v2";
  let times = null;
  function learned(slot) {
    if (!times) try { times = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { times = {}; }
    return times[slot] || (times[slot] = {});
  }
  function learn(slot, took, order) {
    const T = learned(slot);
    if (order) T.$ = order;
    for (const k in took) T[k] = Math.round(T[k] > 0 ? T[k] * 0.4 + took[k] * 0.6 : took[k]);
    try { localStorage.setItem(KEY, JSON.stringify(times)); } catch (e) {}
  }

  // ======================================================================
  //  THE PLAN: what has to be done, each step as long as it is expected to
  //  take, and the stretch of the line that belongs to it
  // ======================================================================
  let slot = "", plan = [], total = 1, at = -1;     // plan: [{ k, w, part }]; at: the step it is in
  let base = 0, low = 0, inside = 0, began = 0;     // where this plan's line begins; where it has been; how far in the step; since when
  let seg = { f0: 0, f1: 0, d: 0, since: 0 };           // what the line does now (workers/loadscene.js along)
  let took = {}, ran = [], log = [];
  let before = null;                                // the card's first plan, when a second one went on with it: { slot, took, t }

  // the line at a moment. The same curve as workers/loadscene.js along(): it has to be, both speak of one line
  function along(s, t) {
    const w = s.f1 - s.f0, u = (t - s.since) / (s.d || 1);
    if (!(s.d > 0)) return s.f1;
    if (s.end) return s.f0 + w * (u >= 1 ? 1 : u * (2 - u));
    return s.f0 + w * (u <= 0 ? 0 : u < 1 ? 0.8 * u : 1 - 0.2 * Math.pow(0.1 + 0.9 * u, -0.7));
  }
  const here = function () { return Math.max(low, along(seg, now())); };
  const guess = function (k, ms) { const T = learned(slot)[k]; return T > 0 ? T : ms > 0 ? ms : 400; };
  const upTo = function (n) { let s = 0; for (let i = 0; i < n; i++) s += plan[i].w; return s; };
  const placeOf = function (k, a) { for (let i = a; i < plan.length; i++) if (plan[i].k === k) return i; return -1; };

  function go(f0, f1, ms, end) {
    low = Math.max(low, f0);
    seg = { f0: low, f1: Math.max(low, f1), d: ms, end: !!end, since: now() };
    tell("seg", seg);
    pull();
    card.setAttribute("aria-valuenow", String(Math.round((end ? 1 : low) * 100)));
  }
  /* The same line once more, as an animation of the compositor's. The thread's lies over it and is as far or a
     little further on; where the thread can show nothing, this one goes on. */
  const MARKS = [0, 1, 1.5, 2, 3, 5, 8, 13, 20], LAST = [0, 0.25, 0.5, 0.75, 1];
  let pulled = null;
  function pull() {
    const marks = seg.end ? LAST : MARKS, n = marks[marks.length - 1], was = pulled;
    const to = function (u) { return "scaleX(" + along(seg, seg.since + u * seg.d).toFixed(4) + ")"; };
    el.fill.style.transform = to(0);
    pulled = seg.d > 0 && el.fill.animate ? el.fill.animate(marks.map(function (u) { return { offset: u / n, transform: to(u) }; }), { duration: n * seg.d, fill: "forwards" }) : null;
    if (was) was.cancel();
  }
  const stretch = function (f0, f1, ms) { go(base + (1 - base) * f0, base + (1 - base) * f1, ms); };
  function close() { if (at >= 0) took[plan[at].k] = (took[plan[at].k] || 0) + now() - began; }

  function setPlan(steps, skip) {
    plan = (steps || []).map(function (s) { return { k: s[0], w: guess(s[0], s[1]) * (s[2] ? 0.5 : 1), part: !!s[2] }; });
    // (a step nobody announced but that was there the last time: after the one it came after)
    const was = learned(slot).$ || [];
    was.forEach(function (k, i) {
      if (placeOf(k, 0) >= 0 || (skip && skip.indexOf(k) >= 0)) return;
      plan.splice(i ? placeOf(was[i - 1], 0) + 1 : 0, 0, { k: k, w: guess(k) });
    });
    total = upTo(plan.length) || 1;
    at = -1;
    inside = 0;
    began = now();
    took = {};
    ran = [];
    log = [];
  }

  function load(game, o) {
    o = o || {};
    if (!GAMES[game]) game = "city";
    const G = GAMES[game];
    build();
    holdBack();
    if (leaving) hide();
    if (up && !failed && id === game) {
      // it is up for this game already (the page itself, or a press that came early): the line goes on from where it is
      if (!before) { close(); before = { slot: slot, took: took, t: now() }; }
      base = low = here();
      slot = o.slot || game;
      setPlan(o.steps, o.skip);
      if (!plan.length) stretch(0, 0, 0);
      return LS;
    }
    if (up) hide();
    before = null;
    id = game;
    slot = o.slot || game;
    base = low = 0;
    seg = { f0: 0, f1: 0, d: 0, since: now() };
    pull();
    setPlan(o.steps, o.skip);
    find(G);
    el.name.textContent = G.name[0] + (G.joined ? "" : " ");
    make("b", "", el.name).textContent = G.name[1];
    el.say.textContent = "";
    card.style.animationDuration = "";
    card.className = G.paper ? "paper" : "";
    card.style.setProperty("--ls-ground", G.ground);
    card.style.setProperty("--ls-accent", G.accent);
    card.setAttribute("role", "progressbar");
    card.setAttribute("aria-valuemin", "0");
    card.setAttribute("aria-valuemax", "100");
    card.setAttribute("aria-label", "Loading " + nameOf(G));
    card.style.display = "block";
    up = true;
    glide();
    if (!o.cut) { card.classList.add("in"); solid = now() + FADE_IN + 10; }
    paint(G);
    watch();
    if (!plan.length) stretch(0, 0.9, 6000);
    return LS;
  }

  function step(k) {
    if (!up || failed || leaving || !k || (at >= 0 && plan[at].k === k)) return;
    CBZ.playLog?.log("load",k);
    close();
    if (ran.indexOf(k) < 0) ran.push(k);
    let i = placeOf(k, at + 1);
    if (i < 0) {                                    // (nobody said it would come: it takes its share of what is left)
      i = at + 1;
      plan.splice(i, 0, { k: k, w: guess(k) });
      total = upTo(plan.length);
    } else {                                        // (and those in between did not come: they count for less the next time)
      const T = learned(slot);
      for (let j = at + 1; j < i; j++) if (T[plan[j].k] > 0 && !plan[j].part) T[plan[j].k] *= 0.4;
    }
    at = i;
    inside = 0;
    began = now();
    stretch(upTo(i) / total, upTo(i + 1) / total, plan[i].w);
    log.push({ key: k, at: +(seg.f0 * 100).toFixed(2), to: +(seg.f1 * 100).toFixed(2), predict: Math.round(plan[i].w), t: Math.round(began) });
  }

  function progress(f) {
    f = clamp(+f || 0, 0, 1);
    if (!up || failed || leaving || f < inside) return;
    inside = f;
    if (at < 0) { stretch(f, f + (1 - f) * 0.5, 1500); return; }
    const w = plan[at].w, a = upTo(at);
    stretch((a + w * f) / total, (a + w) / total, Math.max(120, w * (1 - f)));
  }

  // the first moment of the game stands behind the card: the line fills, and the card fades off it
  function done(cb) {
    CBZ.playLog?.log("load","done");
    if (!up || leaving) { if (cb) cb(); return; }
    if (failed) { failed = false; card.classList.remove("failed"); }                 // (it came after all)
    close();
    learn(slot, took, ran);
    if (before) learn(before.slot, Object.assign(before.took, { rest: now() - before.t }));
    before = null;
    at = -1;
    const city = id === "city" || id === "frontier";
    const f = here(), ms = city ? 55 : Math.round(110 + (1 - f) * 420);
    go(f, 1, ms, true);
    leaving = setTimeout(function () {
      card.classList.remove("in");
      card.classList.add("out");
      if (city) card.style.animationDuration = CITY_OUT + "ms";
      leaving = setTimeout(hide, (city ? CITY_OUT : FADE_OUT) + 10);
      if (cb) cb();
    }, ms);
  }
  function hide() {
    clearTimeout(leaving);
    leaving = 0;
    if (!up) return;
    up = failed = false;
    CBZ.playLog?.title();
    card.style.display = "none";
    card.className = "";
    drop();
  }

  /* A page that does not come. The card is up while its scripts are still arriving; one of them threw, and in a
     quarter of a minute that this thread was free nothing has moved: then that is said. Not once the game goes
     through steps of its own (`before`): it is there, and it says for itself when it cannot. */
  let threw = false, watching = 0;
  const oops = function () { threw = true; };
  addEventListener("error", oops);
  addEventListener("unhandledrejection", oops);
  function watch() {
    if (watching || document.readyState === "complete") return;
    let seen = null, quiet = 0;
    watching = setInterval(function () {
      if (!up || failed || before) { clearInterval(watching); return; }
      quiet = seg === seen ? quiet + 1 : 0;
      seen = seg;
      if (threw && quiet > 15 && document.readyState === "complete") fail();
    }, 1000);
  }

  // it did not work: said plainly, with a way on
  function fail(o) {
    CBZ.playLog?.log("loadFail");
    o = o || {};
    if (!up || leaving) load(o.game || id || "city", { cut: true });
    failed = true;
    card.classList.add("failed");
    card.setAttribute("role", "dialog");
    el.say.textContent = "";
    make("p", "", el.say).textContent = o.text || nameOf(GAMES[id]) + " did not load.";
    const button = function (text, act) { const b = make("button", "", el.say); b.type = "button"; b.textContent = text; b.onclick = act; return b; };
    const again = button("Try again", o.retry || function () { CBZ.playLog?.log("retry"); location.reload(); });
    button("Main menu", o.back || function () { CBZ.playLog?.log("exit"); location.replace(ROOT + "index.html"); });
    try { again.focus({ preventScroll: true }); } catch (e) {}
  }

  /* fn, once the card is on the screen: from here on the page's thread may be gone for as long as it likes. The
     thread's first pictures have to have come through this one (a browser takes in a new canvas only when the page
     has a turn; the ones after it go straight to the screen), so they are waited for, and two turns more: about two
     tenths of a second, while the card is still fading in. A load that is over in a second does not wait for them,
     and a second is all they get: the card's own first picture is up by then, and theirs comes in later. */
  function shown(fn) {
    const t0 = now();
    let turns = 0, seen = 0;
    requestAnimationFrame(function wait() {
      const t = now() - t0;
      turns++;
      if (!seen && (!hand || drawn || total <= 1500)) seen = turns;
      if (seen ? turns < seen + 2 : turns < 2 || t < 1000) requestAnimationFrame(wait); else fn();
    });
  }
  // the same; and if fn throws, that is said
  function painted(fn) { shown(function () { try { fn(); } catch (e) { fail(); throw e; } }); }

  /* For a page with a loop of its own: its first frames, behind the card till three in a row are quick, or till
     they are all alike (a slow machine has no quick ones); twelve seconds at most. Then done. */
  function ready(cb) {
    step("frames");
    const t0 = now(), D = [];
    let last = t0;
    requestAnimationFrame(function frame() {
      const t = now(), n = D.push(t - last), worst = Math.max.apply(null, D.slice(-3));
      last = t;
      const quick = n > 3 && worst < 60, even = n > 5 && worst < Math.min.apply(null, D) * 1.5;
      if (quick || even || t - t0 > 12000) done(cb); else requestAnimationFrame(frame);
    });
  }

  /* FROM ONE PAGE TO ANOTHER. Safari keeps the page one leaves by a link whole, for the Back button (its back-forward cache): a
     game and everything in it, 600 MB and more, beside the next game in the same process, which the phone ends at 2,048 MB (the
     second game of an evening began at 1,819 MB and came to 1,963; measured 2 Jan 2027). A page that is replaced is let go. So that
     Back still leads where one came from, the new address is an entry of its own first; stepping back out of it comes here as
     `popstate`, and the address one is at then is loaded. (To the menu: location.replace, it hears no popstate.) */
  const cameAs = location.pathname + location.search;
  let held = false;
  CBZ.goPage = function (url) {
    try { history[held ? "replaceState" : "pushState"](null, "", url); } catch (e) { location.replace(url); return; }
    if (location.hash) location.reload(); else location.replace(url);      // (the same address with a # would only scroll)
  };
  // (and Back by the browser's own button or a swipe would keep the game just the same: from the first load on there is one entry
  // more at this address, so that Back is heard here first, and leads to the menu the same way)
  const mine = performance.timeOrigin;
  function holdBack() {
    if (held) return;
    try { const again = history.state && history.state.game; history[again ? "replaceState" : "pushState"]({ game: mine }, "", location.href); held = true; } catch (e) {}      // (loaded anew: the entry is there already)
  }
  addEventListener("popstate", function (e) {
    if (held && e.state && e.state.game === mine) return;
    if (!held && location.pathname + location.search !== cameAs) { location.reload(); return; }
    CBZ.playLog?.log("exit"); location.replace(ROOT + "index.html");
  });

  // (and a plain link to another page of ours, the title's way home for one)
  addEventListener("click", function (e) {
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.pathname === location.pathname && a.search === location.search) return;
    e.preventDefault(); location.replace(a.href);
  });

  const LS = CBZ.loadScreen = {
    GAMES: GAMES, load: load, step: step, progress: progress, shown: shown, painted: painted, ready: ready, done: done, fail: fail, hide: hide,
    // (no line: said after twenty seconds, and "Main menu" is the page that is still here)
    go: function (game, url) {
      load(game, { steps: [["open", 6e5]] }); step("open");
      const open = function () { CBZ.goPage(url); };
      setTimeout(function () { if (up && id === game && !failed) fail({ retry: open, back: hide }); }, 20000);
      open();
    },
    warm: warm,
    up: function () { return up; },
    active: function () { return up && !leaving; },                    // (not yet on its way out)
    coming: function () { return up && now() < solid; },               // (it is fading in: what is under it is still seen)
    at: here,
    // what tools read
    mode: function () { return by; },                                  // "still", "worker" or "page"
    log: function () { return log.slice(); },
    measured: function () { return Object.assign({}, took); },
    weights: function (s) { return Object.assign({}, learned(s || slot)); },
    askTape: askTape, tape: function () { return tape; },
  };

  // a page that is one game: its tag says which, and the card is there before the first paint.
  // Any other page has a menu, and what PLAY will want is made while it is read (index.html asks for it itself)
  const said = function (k) { return (me && me.getAttribute && me.getAttribute(k)) || ""; }, first = said("data-game"), next = said("data-next");
  if (next) addEventListener("load", function () { setTimeout(function () { warm(next); }, 300); });
  if (!first) return;
  const steps = (said("data-steps") || "page 3000, frames 1500").split(",").map(function (q) { q = q.trim().split(/\s+/); return [q[0], +q[1]]; });
  load(first, { cut: true, slot: first + ".page", steps: steps });
  step(steps[0][0]);
})();
