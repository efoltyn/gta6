/* core/phoneprompts.js — the two things a phone has to be told.

   1. TURN YOUR PHONE SIDEWAYS — ONLY FOR THE GAMES THAT NEED IT. Most of
      them don't: Gang Life, the prison, Disaster, Gun Game and The Isles share
      a touch layer laid out for an upright phone (systems/touch.js,
      fpsmode.js's portrait rules), and Warlord and President have their own
      portrait layouts. Each was played upright on an emulated iPhone before
      this list was written. The ones that do need it break upright:
        Shark Sim     the shark is a long, sideways animal; upright its head
                      is off the screen and you can't see where you swim
        Bomb Survivor the flight controls stack over the view
        Bullring      a race seen through a letterbox: no corner ahead
        Dead Water    the dive HUD panels run into each other
        NPC War       the battle shrinks to a strip of dots under the buttons
      A hub mode opts in through SIDEWAYS below; a games/*.html page opts in
      with data-sideways on this script's tag.
      On such a game, held upright while it runs, a full-screen card asks for
      the turn: the game's own wordmark, a phone outline holding the game's key
      art sideways that rotates itself upright, and the fix for the one reason
      a turn does nothing (rotation lock; the iOS and Android wording differ).
      The game is paused under it, so turning the phone never costs a life.
      The hub TITLE is exempt (it has a real portrait layout, css/title_hub.css),
      so the menu reads upright and the card arrives with PLAY.
      On Android the card also offers PLAY FULL SCREEN, which goes full screen
      and locks landscape, so even a locked phone just plays.

   2. SWIPE UP (iPhone browser, landscape, not installed). Safari's bars eat a
      third of a landscape phone. A swipe hides them, but only if the page can
      scroll and this one can't (html/body are overflow:hidden, touch-action
      none, so the game owns every gesture). While the card is up the page is
      made scrollable (html.pp-scroll); the swipe scrolls it, Safari collapses
      its bars, innerHeight grows, and the card takes itself down and gives the
      gestures back. For good: Share, then Add to Home Screen. The pages carry
      the apple-mobile-web-app tags, so the home-screen icon opens with no
      browser chrome at all, and this card never shows there. NOT NOW
      dismisses it for good on that phone. It asks once on arrival; if the bars
      come back later it never interrupts play, it waits for the pause card or
      the title.

   Neither card ever shows on a desktop or a tablet, and the swipe card never
   shows in the App Store shells (Capacitor) or a home-screen launch.

   One <script> per page, straight after core/nozoom.js in <head>; no
   dependencies. It finds its stylesheet (css/phone_prompts.css) and the key
   art relative to its own URL, so games/*.html use the same tag with ../.
   A page outside the hub names its art and wordmark on the tag, and says
   whether it needs to be played sideways:
     <script src="../src/core/phoneprompts.js" data-art="../assets/keyart/x.jpg" data-name="Bomb Survivor" data-sideways> */
(function () {
  "use strict";
  if (window.__phonePrompts) return;
  window.__phonePrompts = true;

  // tools/build-ios.mjs stands a bare { src } in for currentScript, so the
  // tag's attributes are read through attr(), never off `me` directly
  const me = document.currentScript;
  const src = (me && me.src) || "";
  const attr = (k) => (me && me.getAttribute ? me.getAttribute(k) : null);
  // the page root: in front of src/core/ normally; inside the iOS build's
  // bundle.js (tools/build-ios.mjs concatenates every script) it is that
  // file's own folder, which is the app's www/ root
  const at = src.match(/^(.*?)src\/core\/phoneprompts\.js/);
  const ROOT = at ? at[1] : src.replace(/[^/?#]*([?#].*)?$/, "");
  const VER = (src.match(/\?[^#]*/) || [""])[0];
  const ua = navigator.userAgent || "";
  const mm = (q) => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };

  // ---- who is looking ----
  const IOS = /iPhone|iPod/.test(ua);
  const ANDROID = /Android/.test(ua);
  const touch = mm("(any-pointer: coarse)") || (navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window;
  const short = Math.min(screen.width || 0, screen.height || 0);
  const PHONE = touch && short > 0 && short < 600;   // an iPad's short side is 744+
  if (!PHONE) return;

  const NATIVE = !!window.Capacitor || location.protocol === "capacitor:";
  const INSTALLED = navigator.standalone === true || mm("(display-mode: standalone)") ||
    mm("(display-mode: fullscreen)") || mm("(display-mode: minimal-ui)");
  const OTHER_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|Snapchat|Line\/|GSA\//.test(ua);
  const SWIPE_OK = IOS && !NATIVE && !INSTALLED;
  const A2HS = SWIPE_OK && !OTHER_BROWSER;            // Share > Add to Home Screen is Safari's
  const FULLSCREEN = !IOS && !NATIVE && !!(document.documentElement.requestFullscreen &&
    screen.orientation && screen.orientation.lock);

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };

  // ---- stylesheet, beside the script ----
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = ROOT + "css/phone_prompts.css" + VER;
  (document.head || document.documentElement).appendChild(css);

  // ---- the selected game (hub pages) ----
  const ART = {
    escape: "assets/keyart/escape.jpg", city: "assets/keyart/city.jpg",
    survival: "assets/keyart/survival.jpg", archipelago: "assets/keyart/archipelago.jpg",
    gungame: "assets/keyart/gungame.jpg", sharksim: "assets/keyart/sharksim.jpg",
  };
  const ICON = { escape: "escape", city: "ganglife", survival: "disaster", gungame: "gungame", sharksim: "sharksim" };
  // the hub modes that can't be played upright (see the header)
  const SIDEWAYS = { sharksim: true };
  const HUB = attr("data-art") === null;
  const sideways = () => (HUB ? !!SIDEWAYS[mode()] : attr("data-sideways") !== null);
  function mode() {
    const g = window.CBZ && window.CBZ.game;
    if (g && g.mode) return g.mode;
    const c = document.body.classList;
    return c.contains("mode-sharksim") ? "sharksim" : c.contains("mode-archipelago") ? "archipelago" :
      c.contains("mode-city") ? "city" : c.contains("mode-gungame") ? "gungame" :
      c.contains("mode-survival") ? "survival" : "escape";
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  function wordmark() {
    // the hub's own wordmark for the selected game ("GANG <span class=z>LIFE</span>")
    const t = document.getElementById("title");
    if (t) {
      const blocks = t.querySelectorAll(".hub-hero > div");
      for (let i = 0; i < blocks.length; i++) {
        const logo = blocks[i].querySelector(".logo");
        if (logo && getComputedStyle(blocks[i]).display !== "none") return logo.innerHTML;
      }
    }
    const name = (attr("data-name") || document.title || "").split(/\s*[:|·–—]\s*/)[0].trim();
    const w = name.split(/\s+/);
    if (w.length < 2) return esc(name);
    const last = w.pop();
    return esc(w.join(" ")) + ' <span class="z">' + esc(last) + "</span>";
  }

  // ---- the cards ----
  const SHARE = '<svg class="pp-share" viewBox="0 0 20 24" aria-hidden="true"><path d="M10 1.5v13M5.6 5.6 10 1.2l4.4 4.4M6.5 9.5H3.5v12.8h13V9.5h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const browserBar = OTHER_BROWSER ? "the browser bar" : "Safari\u2019s bar";
  const lockHint = ANDROID
    ? "Nothing happened? Swipe down from the top of the screen and turn on <b>Auto-rotate</b>."
    : "Nothing happened? Swipe down from the top right corner and tap the <b>lock</b> to turn it off.";

  let rotate = null, swipe = null, artEl = null, markEl = null, iconLink = null;
  function build() {
    rotate = document.createElement("div");
    rotate.id = "ppRotate";
    rotate.className = "pp";
    rotate.hidden = true;
    rotate.setAttribute("role", "alertdialog");
    rotate.setAttribute("aria-label", "Turn your phone sideways");
    rotate.innerHTML =
      '<div class="pp-mark"></div>' +
      '<div class="pp-stage" aria-hidden="true">' +
        '<div class="pp-phone"><div class="pp-art"></div><i class="pp-island"></i></div>' +
        '<svg class="pp-arrow" viewBox="0 0 80 80"><path d="M10 14C38 8 62 22 66 54" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/><path d="M52 46l14 14 12-17" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      "</div>" +
      '<h2 class="pp-h">Turn your phone<br>sideways</h2>' +
      '<hr class="pp-rule">' +
      '<p class="pp-hint">' + lockHint + "</p>" +
      (FULLSCREEN ? '<button type="button" class="pp-btn pp-go">Play full screen</button>' : "");
    markEl = rotate.querySelector(".pp-mark");
    artEl = rotate.querySelector(".pp-art");
    const go = rotate.querySelector(".pp-go");
    if (go) go.addEventListener("click", function () {
      const el = document.documentElement;
      Promise.resolve(el.requestFullscreen({ navigationUI: "hide" }))
        .then(function () { return screen.orientation.lock("landscape"); })
        .catch(function () {});
    });

    swipe = document.createElement("div");
    swipe.id = "ppSwipe";
    swipe.className = "pp";
    swipe.hidden = true;
    swipe.setAttribute("role", "dialog");
    swipe.setAttribute("aria-label", "Swipe up to play full screen");
    swipe.innerHTML =
      '<svg class="pp-chev" viewBox="0 0 64 34" aria-hidden="true"><path d="M6 28 32 6l26 22" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="square"/></svg>' +
      '<h2 class="pp-h">Swipe up</h2>' +
      '<p class="pp-sub">to hide ' + browserBar + " and play full screen</p>" +
      (A2HS ? '<p class="pp-a2hs">Or for good: ' + SHARE + " Share, then <b>Add to Home Screen</b></p>" : "") +
      '<button type="button" class="pp-btn pp-later">Not now</button>';
    swipe.querySelector(".pp-later").addEventListener("click", function () {
      store.set("pp.notnow", "1");
      update();
    });

    // the game listens for touches on window; a touch on a card is the card's
    for (const card of [rotate, swipe]) {
      for (const ev of ["touchstart", "touchmove", "touchend"]) {
        card.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true });
      }
      document.body.appendChild(card);
    }
    iconLink = document.querySelector('link[rel="apple-touch-icon"]');
  }

  // ---- when ----
  let shownH = 0;          // innerHeight when the swipe card went up (bars showing)
  let swiped = false;
  let asked = false;       // the swipe card has been up once this page life
  let lastMode = "";
  function playing() {
    const b = document.body;
    if (b.classList.contains("state-playing")) return true;
    const g = window.CBZ && window.CBZ.game;
    return !!(g && g.state === "playing");
  }
  function titleUp() {
    // not parsed yet counts as up: the hub opens on its title
    const t = document.getElementById("title");
    return !t || !t.classList.contains("hidden");
  }
  function show(card, on) {
    if (card.hidden === !on) return false;
    card.hidden = !on;
    return true;
  }

  function update() {
    if (!rotate) return;
    const portrait = window.innerHeight > window.innerWidth;

    if (HUB) {
      const m = mode();
      if (m !== lastMode) {
        lastMode = m;
        if (iconLink && !iconLink.dataset.chosen) {
          const key = m === "city" && document.body.classList.contains("frontier-boot") ? "frontier" : ICON[m] || "ganglife";
          iconLink.href = ROOT + "assets/app/icon-" + key + ".png" + (m === "city" ? "?v=action1" : "");
        }
        if (!rotate.hidden) dress();
      }
    }

    // 1. sideways
    const wantRotate = portrait && sideways() && !(HUB && titleUp());
    if (show(rotate, wantRotate) && wantRotate) {
      dress();
      if (window.CBZ && window.CBZ.pauseGame) { try { window.CBZ.pauseGame(); } catch (e) {} }
    }

    // 2. swipe up
    let wantSwipe = false;
    if (SWIPE_OK && !portrait && store.get("pp.notnow") !== "1") {
      const h = window.innerHeight;
      if (!swipe.hidden && h > shownH + 20) swiped = true;            // the swipe worked
      if (swiped && h <= shownH) swiped = false;                       // the bars came back
      const bars = short - h > 40;
      // the first ask may land on a running game (games/*.html play from
      // their first frame); a repeat waits for the pause card or the title
      wantSwipe = !swiped && (bars || !swipe.hidden) && (!asked || !playing() || !swipe.hidden);
    }
    if (show(swipe, wantSwipe)) {
      if (wantSwipe) { shownH = window.innerHeight; asked = true; }
      document.documentElement.classList.toggle("pp-scroll", wantSwipe);
      if (!wantSwipe) window.scrollTo(0, 0);
    }
  }

  function dress() {
    markEl.innerHTML = wordmark();
    const art = HUB ? ROOT + (mode() === "city" && document.body.classList.contains("frontier-boot") ? "assets/portal/frontier.jpg" : ART[mode()] || ART.city) : attr("data-art");
    const url = art ? 'url("' + art + '")' : "";
    if (artEl.dataset.url !== url) { artEl.dataset.url = url; artEl.style.backgroundImage = url; }
  }

  function start() {
    build();
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", function () { setTimeout(update, 60); setTimeout(update, 400); });
    if (window.visualViewport) window.visualViewport.addEventListener("resize", update);
    // state changes (title -> playing -> paused) have no event of their own;
    // a 400 ms look is a handful of property reads and catches every one
    setInterval(function () { if (document.visibilityState === "visible") update(); }, 400);
  }

  // in <head>: wait for <body> without waiting for the 700 scripts below it
  if (document.body) start();
  else {
    const t = setInterval(function () { if (document.body) { clearInterval(t); start(); } }, 30);
  }
})();
