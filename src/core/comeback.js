/* ============================================================
   core/comeback.js: THE PAGE DIED. BACK TO WHERE HE WAS.

   A phone has two ways of ending a game nobody asked to end:

     CONTEXT  the graphics process gives up. The page is alive and
              says so (systems/glcontext.js): it saves and leaves
              through leave().
     KILLED   the phone ends the whole page for its memory. No event,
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

   THE BLACK BOX. What was going on is written down every two
   seconds: memory, frame, place, car, what the graphics card holds.
   The box of a page that died is kept, the last six of them, on
   this machine only. Nothing is sent anywhere.
     CBZ.blackBox()       them, newest first
     ?blackbox=1          them, on the screen (a phone has no console)
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  if (CBZ.comeback) return;
  const LIVE = "cbz.live", NOTE = "cbz.resume", DEATHS = "cbz.deaths", SAFE = "cbz.safeboot", BOX = "cbz.box", KEPT = "cbz.boxes";
  const AGAIN = 180000, STALE = 1800000;          // deaths this close together count as one trouble; a page put away longer ago than that is an old one
  const read = function (S, k) { try { const v = S().getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  const write = function (S, k, v) { try { if (v == null) S().removeItem(k); else S().setItem(k, JSON.stringify(v)); } catch (e) {} };
  const tab = function () { return sessionStorage; }, disk = function () { return localStorage; };
  const me = CBZ.comeback = { mode: null, why: "", deaths: 0, leave: leave, over: over };

  // ---- what became of the page before this one
  const note = read(tab, NOTE), live = read(tab, LIVE), t = Date.now();
  write(tab, NOTE, null); write(tab, LIVE, null);
  const last = note || (live && t - live.t < STALE ? { mode: live.mode, why: "killed", t: live.t } : null);
  if (last) {
    const D = read(tab, DEATHS), n = D && t - D.t < AGAIN ? D.n + 1 : 1;
    write(tab, DEATHS, { t: t, n: n });
    try { if (n > 1) sessionStorage.setItem(SAFE, "1"); else sessionStorage.removeItem(SAFE); } catch (e) {}
    me.deaths = n; me.why = last.why;
    if (n < 3) me.mode = last.mode || null;
    const box = read(tab, BOX);
    if (box) { box.why = last.why; box.back = n < 3; write(disk, KEPT, [box].concat(read(disk, KEPT) || []).slice(0, 6)); }
  } else try { sessionStorage.removeItem(SAFE); } catch (e) {}      // (he came by himself: whatever it was is over)
  write(tab, BOX, null);

  // ---- the line that says a game is on
  const mode = function () {
    const g = CBZ.game; if (!g) return null;
    if (g.state === "playing" || g.state === "paused") return g.mode;
    return CBZ.bootMeter && CBZ.bootMeter.active() && !me.mode ? g.mode : null;            // (PLAY is pressed and it is being built)
  };
  let on = false, gone = false, beats = 0;
  setInterval(function () {
    if (gone) return;
    const m = mode();
    if (m) { on = true; write(tab, LIVE, { t: Date.now(), mode: m }); if (++beats % 2 === 0) write(tab, BOX, look()); }
    else if (on) { on = false; write(tab, LIVE, null); }
  }, 1000);
  addEventListener("pagehide", function () { gone = true; if (on) write(tab, LIVE, null); on = false; });
  addEventListener("pageshow", function () { gone = false; });

  // the page is alive and cannot go on: it opens itself again
  let leaving = false;
  function leave(why) {
    if (leaving) return; leaving = gone = true;
    write(tab, LIVE, null); write(tab, BOX, look());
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
      if (g.mode !== want && CBZ.setMode) { try { CBZ.setMode(want); } catch (e) {} }
      play.click();
    }, 100);
  }

  // ---- the black box
  const born = Date.now(); let frames = 0, slow = 0, t0 = 0;
  (function count(t) { frames++; if (t0 && t - t0 > slow) slow = t - t0; t0 = t; requestAnimationFrame(count); })(0);
  const said = [];                                 // what happened, in a word: CBZ.comeback.say("crash 71 km/h")
  me.say = function (s) { said.push([Math.round((Date.now() - born) / 1000), String(s).slice(0, 60)]); if (said.length > 12) said.shift(); };
  const r = function (v) { return typeof v === "number" && isFinite(v) ? Math.round(v) : null; };
  function look() {
    const g = CBZ.game || {}, P = CBZ.player || {}, M = CBZ.memory || {}, R = CBZ.renderer && CBZ.renderer.info, v = P._vehicle, H = performance.memory;
    const b = {
      at: new Date().toISOString(), up: r((Date.now() - born) / 1000), game: (CBZ.FRONTIER ? "frontier/" : "") + g.mode + (g.cityOrigin ? "/" + g.cityOrigin : ""), state: g.state,
      mb: r(M.mb), arrays: r(M.arrays), card: r(M.card), things: r(M.things), tight: M.tight, heap: H ? r(H.usedJSHeapSize / 1048576) : undefined,
      frames: frames, worst: r(slow), pos: P.pos ? [r(P.pos.x), r(P.pos.y), r(P.pos.z)] : null, hidden: document.hidden || undefined,
      car: P.driving && v ? [String(v.name || v.kind || "car"), r(Math.abs(v.speed || 0) * 3.6)] : undefined,
      gl: R ? [R.programs ? R.programs.length : 0, R.memory.geometries, R.memory.textures] : null, screen: [innerWidth, innerHeight, CBZ.renderer && CBZ.renderer.getPixelRatio ? CBZ.renderer.getPixelRatio() : 0], safe: CBZ.safeBoot || undefined, said: said.slice(),
    };
    slow = 0; return b;
  }
  CBZ.blackBox = function () { return read(disk, KEPT) || []; };
  if (/[?&]blackbox=1/.test(location.search)) addEventListener("DOMContentLoaded", function () {
    const p = document.createElement("pre"), L = CBZ.blackBox();
    p.style.cssText = "position:fixed;inset:0;z-index:99999;margin:0;padding:max(16px,env(safe-area-inset-top)) 16px 16px;overflow:auto;background:#0b0f16;color:#dfe7f2;font:12px/1.45 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-word;user-select:text;-webkit-user-select:text";
    p.textContent = L.length ? L.map(function (b, i) { return "#" + (i + 1) + "  " + b.why.toUpperCase() + "\n" + Object.keys(b).filter(function (k) { return k !== "why" && b[k] != null; }).map(function (k) { return "  " + k + ": " + JSON.stringify(b[k]); }).join("\n"); }).join("\n\n") : "No page has died on this machine.";
    document.body.appendChild(p);
  });
})();
