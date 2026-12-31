/* ============================================================
   core/samespot.js: THE PAGE DIED. BACK TO WHERE HE WAS.

   A phone has two ways of ending a game nobody asked to end:

     CONTEXT  the graphics process gives up. The page is alive and
              puts its picture back in place (systems/glcontext.js);
              a manual restart uses leave() if restoration stalls.
     KILLED   the previous page vanished without a clean exit. No event,
              no last word; the browser opens the page again by itself
              and there stood the MAIN MENU, as if he had quit.

   So while a game is on, a line in sessionStorage says so, written
   every second and taken away when the page is left in the ordinary
   way (pagehide). A page that finds the line of the one before it
   knows that it died, and goes back into the game by itself, at the
   place of the last save (city/worldstate.js, five seconds old at
   most), under the loading screen from its first paint: the menu is
   never seen. index.html puts the screen up, right after this file.

   NOT FOR EVER. The second death within three minutes comes back in
   the SAFE BOOT (core/renderer.js: no multisampling, one pixel per
   point); the third stays at the menu, or a phone that cannot do it
   would go round in circles.

   What was going on when it died is core/playlog.js's to say.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  if (CBZ.sameSpot) return;
  const LIVE = "cbz.live", NOTE = "cbz.resume", DEATHS = "cbz.deaths", SAFE = "cbz.safeboot";
  const AGAIN = 180000, STALE = 1800000;          // deaths this close together count as one trouble; a page put away longer ago than that is an old one
  const read = function (S, k) { try { const v = S().getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const write = function (S, k, v) { try { if (v == null) S().removeItem(k); else S().setItem(k, JSON.stringify(v)); } catch (e) {} };
  const tab = function () { return sessionStorage; };
  const me = CBZ.sameSpot = { mode: null, why: "", at: 0, deaths: 0, leave: leave, over: over };

  // ---- what became of the page before this one
  const note = read(tab, NOTE), live = read(tab, LIVE), t = Date.now();
  write(tab, NOTE, null); write(tab, LIVE, null);
  const last = note || (live && t - live.t < STALE ? { mode: live.mode, why: "killed", t: live.t } : null);
  if (last) {
    const D = read(tab, DEATHS), n = D && t - D.t < AGAIN ? D.n + 1 : 1;
    write(tab, DEATHS, { t: t, n: n });
    try { if (n > 1) sessionStorage.setItem(SAFE, "1"); else sessionStorage.removeItem(SAFE); } catch (e) {}
    me.deaths = n; me.why = last.why; me.at = last.t;
    CBZ.playLog?.log("recovery", n, note ? 1 : 0, +(n < 3), t-last.t);
    if (n < 3) me.mode = last.mode || null;
  } else try { sessionStorage.removeItem(SAFE); } catch (e) {}      // (he came by himself: whatever it was is over)

  // ---- the line that says a game is on
  const mode = function () {
    const g = CBZ.game; if (!g) return null;
    if (g.state === "playing" || g.state === "paused") return g.mode;
    return CBZ.bootMeter && CBZ.bootMeter.active() && !me.mode ? g.mode : null;            // (PLAY is pressed and it is being built)
  };
  let on = false, gone = false;
  setInterval(function () {
    if (gone) return;
    const m = mode();
    if (m) { on = true; write(tab, LIVE, { t: Date.now(), mode: m }); }
    else if (on) { on = false; write(tab, LIVE, null); }
  }, 1000);
  addEventListener("pagehide", function () { gone = true; if (on) write(tab, LIVE, null); on = false; });
  addEventListener("pageshow", function () { gone = false; });

  // Explicit restart from the graphics recovery button.
  let leaving = false;
  function leave(why) {
    if (leaving) return; leaving = gone = true;
    write(tab, LIVE, null);
    write(tab, NOTE, { mode: (CBZ.game && CBZ.game.mode) || "", why: why, t: Date.now() });
    setTimeout(function () { try { location.reload(); } catch (e) {} }, 400);
  }

  // ---- back into the game, as soon as the page can: PLAY is pressed for him
  function over() { me.mode = null; }
  if (me.mode) {
    const poll = setInterval(function () {
      const g = CBZ.game, play = document.getElementById("playBtn");
      if (!me.mode || (g && g.state !== "title") || /pres-game|boot-sharksim/.test(document.documentElement.className)) { clearInterval(poll); over(); return; }      // (those two pages go in by themselves)
      if (!CBZ.bootComplete || !g || !play) return;
      clearInterval(poll);
      const want = me.mode; over();
      if (CBZ.playLog) CBZ.playLog.log("back", me.deaths, me.why === "killed" ? 1 : 0);
      if (g.mode !== want && CBZ.setMode) { try { CBZ.setMode(want); } catch (e) {} }
      const alone = function () { setTimeout(function () { if (g.state === "title") play.click(); }, 600); };
      if (!(want === "city" && CBZ.net && CBZ.net.back && CBZ.net.back(me.at, alone))) play.click();
    }, 100);
  }
})();
