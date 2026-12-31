/* WebGL can lose the drawing context without losing the JS world. Keep the
   canvas and the session. Three rebuilds its renderer first, then the owners
   below recreate their own GPU-only caches. If restoration stalls, keep listening while offering a
   manual restart from the most recent checkpoint. */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.GL_CONTEXT_GUARD == null) CBZ.CONFIG.GL_CONTEXT_GUARD = true;
  if (CBZ.CONFIG.GL_CONTEXT_GUARD === false) return;
  /* PAUSE_ON_HIDDEN is separate because it is a GAME DESIGN call, not a
     correctness one: a tools page that steps the sim with the tab in the
     background must not have its match paused underneath it. Tools set it
     false; the app leaves it on. */
  if (CBZ.CONFIG.PAUSE_ON_HIDDEN == null) CBZ.CONFIG.PAUSE_ON_HIDDEN = true;

  const A = { lost: 0, restored: 0, hiddenPauses: 0, audioResumes: 0,
    failed: 0, lastMs: 0, lastDrawMs: 0, phase: "ready" };
  const GONE = 20;
  let contextLost = false, lostAt = 0, bound = null, generation = 0;
  // Distinguish an interrupted recovery from an ordinary navigation on next boot.
  const key = "cbz.graphics";
  let previous = null;
  try { previous = JSON.parse(sessionStorage.getItem(key)); } catch (_) {}
  function record(phase) {
    A.phase = phase;
    CBZ.playLog?.log("graphics",phase,A.failed);
    try { sessionStorage.setItem(key, JSON.stringify({ phase, at: Date.now(),
      mode: CBZ.game?.mode, lost: A.lost, restored: A.restored, ms: A.lastDrawMs })); } catch (_) {}
  }
  /* ---- the notice ---------------------------------------------------------
     Deliberately NOT a flashToast or a HUD panel: those live in the DOM the
     rest of the HUD lives in, and this has to be readable when the renderer
     has nothing to draw. One fixed element, its own text, no dependencies. */
  let notice = null;
  function say(msg) {
    if (!msg) { if (notice) notice.style.display = "none"; return; }
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "glNotice";
      notice.style.cssText = "position:fixed; inset:auto 0 0 0; z-index:9999; margin:0 auto 22vh;" +
        "max-width:22em; padding:14px 18px; border-radius:12px; text-align:center;" +
        "background:rgba(9,14,24,.92); color:#e6ecf5; font:600 15px/1.35 Fredoka,system-ui,sans-serif;" +
        "box-shadow:0 10px 30px rgba(0,0,0,.5); pointer-events:none;";
      document.body.appendChild(notice);
    }
    notice.style.pointerEvents = "none";
    notice.textContent = msg;
    notice.style.display = "block";
  }

  /* ---- pausing ------------------------------------------------------------
     Through CBZ.setState, so the pause SCREEN, the pointer-lock release and
     every listener that already watches game state all behave exactly as they
     do when the player presses Escape. Nothing here invents a second kind of
     paused. */
  function pauseForInterruption() {
    const g = CBZ.game;
    if (!g || g.state !== "playing" || CBZ.pauseUp) return false;

    if (CBZ.setState) CBZ.setState("paused"); else g.state = "paused";
    return true;
  }

  /* ---- the canvas ---------------------------------------------------------
     Bound lazily: this file loads before core/renderer.js has made one on some
     pages, and a slice page may never make one at all. */
  function canvas() {
    const r = CBZ.renderer;
    return (r && r.domElement) || document.querySelector("#game canvas") || null;
  }

  function onLost(e) {
    e.preventDefault();
    if (contextLost) return;
    contextLost = CBZ.graphicsSuspended = true;
    const id = ++generation;
    lostAt = performance.now();
    A.lost++;
    A.lastDrawMs = 0;
    record("lost");
    // A brief interruption should feel like a stalled frame, not a menu change.
    setTimeout(() => {
      if (generation === id && CBZ.graphicsSuspended && document.body) say("Restoring graphics…");
    }, 600);
    let waited = 0;
    const watch = setInterval(() => {
      if (generation !== id || !contextLost) { clearInterval(watch); return; }
      if (document.hidden || ++waited < GONE) return;
      clearInterval(watch);
      record("waiting");
      say("Still restoring graphics… ");
      if (!CBZ.sameSpot?.leave) return;
      const retry = document.createElement("button");
      retry.textContent = "Restart from save";
      retry.type = "button";
      retry.style.cssText = "font:inherit;padding:10px 14px;border:0;border-radius:12px;margin:6px";
      retry.onclick = () => {
        if (generation !== id || !contextLost || retry.disabled) return;
        retry.disabled = true;
        CBZ.playLog?.log("contextRetry");
        try { if (CBZ.game?.mode === "city") CBZ.cityWorldCommit?.(); } catch (_) {}
        CBZ.sameSpot.leave("context");
      };
      notice.style.pointerEvents = "auto";
      notice.appendChild(retry);
    }, 1000);
  }

  function onRestored() {
    if (!contextLost) return;
    contextLost = false;
    say("");
    A.restored++;
    const id = generation;
    queueMicrotask(() => {
      if (id !== generation || contextLost) return;
      record("rebuilding");
      for (const hook of ["resetWarmPrograms", "resetBatchReadbacks", "resetCardBuffers", "resetTextureShelf", "resetDrawPackets", "restorePedPages"]) {
        try { CBZ[hook]?.(); }
        catch (err) { A.failed++; console.error("[graphics recovery]", hook, err); }
      }
      if (id !== generation || contextLost) return;
      const R = CBZ.renderer;
      if (R?.shadowMap) R.shadowMap.needsUpdate = true;
      A.lastMs = performance.now() - lostAt;
      CBZ.graphicsSuspended = false;
      CBZ.graphicsFirstFrame = function () {
        if (id !== generation || contextLost || R?.getContext?.()?.isContextLost?.()) return;
        // That first draw waited for every visible shader. Keep those programs
        // eligible on frame two even as background compilation resumes.
        for (const p of R?.info?.programs || []) {
          if (p.cbzDrawn) p.cbzLinked = p.cbzDone = true;
        }
        CBZ.graphicsFirstFrame = null;
        A.lastDrawMs = performance.now() - lostAt;
        record("drawing");
        say("");
      };
    });
  }

  function bind() {
    const c = canvas();
    if (!c || c === bound || !c.addEventListener) return;
    bound = c;
    c.addEventListener("webglcontextlost", onLost, false);
    c.addEventListener("webglcontextrestored", onRestored, false);
  }
  if (typeof document !== "undefined" && document.querySelector) bind();
  if (CBZ.onAlways) CBZ.onAlways(28.06, function () { if (!bound) bind(); });
  // Real losses are restored by the browser. WEBGL_lose_context.restoreContext()
  // is only legal for a loss simulated with that same extension.

  /* ---- the foreground ----------------------------------------------------- */
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        if (CBZ.CONFIG.PAUSE_ON_HIDDEN !== false && pauseForInterruption()) A.hiddenPauses++;
        return;
      }
      /* iOS suspends the WebAudio graph with the app. systems/audio.js resumes
         on the next sound it plays, which is a frame too late and only if a
         sound happens — so resume it here, on the way back in. */
      const ctx = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null;
      if (ctx && ctx.state === "suspended" && ctx.resume) {
        A.audioResumes++;
        try { ctx.resume(); } catch (e) {}
      }
    });
  }

  CBZ.glContextAudit = function () {
    return {
      bound: !!bound, lost: contextLost,
      lostCount: A.lost, restoredCount: A.restored, forcedRestores: 0,
      phase: A.phase, previous, failed: A.failed, restoreMs: A.lastMs, firstFrameMs: A.lastDrawMs,
      hiddenPauses: A.hiddenPauses, audioResumes: A.audioResumes,
      pauseOnHidden: CBZ.CONFIG.PAUSE_ON_HIDDEN !== false,
    };
  };
})();
