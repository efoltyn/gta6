/* layout3d-race-stage.mjs — the Bullring's own stage for the layout + fake-3D
   sweep. The shared stage (layout3d-stage.mjs) boots Gang City; this one boots
   games/race.html, which comes up in seconds, and keeps the same overlay
   (BEFORE/AFTER, LAYOUT / FAKE 3D, label, focus line) so the books match.

   The old race page does not expose its scene, so the stage catches it off the
   renderer's next draw (works on both builds). A subject's `view` is the body
   of a function (CBZ, THREE, H, side) => { pos:[x,y,z], look:[x,y,z], fov? }.

   HELPERS (H), all in the circuit's own frame (s along the track from the
   start/finish line, u across it: + toward the stands, - into the infield):
     H.at(s, u, y)     -> world [x, y, z]
     H.core, H.PIT     the race core and its pit-road numbers (both builds)
     H.wallU           the pit wall's centre line
     H.uF, H.uB        the garage block's front (pit road side) and back
     H.boxS(i)         the middle of pit box i (0..11) along s
     H.orbit(p, dist, yawDeg, pitchDeg, fov)  look at world point p from a distance */

async function stage(input) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  let S = window.__l3d;
  if (!S) {
    const booted = await until(() => window.__raceReady && window.__race && window.CBZ && CBZ.renderer, 240000, 300);
    if (!booted) return { ok: false, err: "race page never booted" };
    const R = CBZ.renderer, o = R.render;
    S = window.__l3d = { realRender: o, scene: null };
    R.render = function (s, c) { if (s && s.isScene && !S.scene) S.scene = s; return o.apply(this, arguments); };
    await until(() => S.scene, 30000, 100);
    if (!S.scene) return { ok: false, err: "never caught the scene" };
    await wait(2500);                                            // the crowd and boards settle
    window.requestAnimationFrame = function () { return 0; };    // hold the page's own loop
    await wait(300);
    const overlay = document.createElement("div");
    overlay.id = "__l3dOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    document.body.appendChild(overlay);
    S.overlay = overlay;
  }
  const THREE = window.THREE, R = CBZ.renderer, canvas = R.domElement;
  for (const el of Array.from(document.body.children)) {
    if (el === canvas || (el.contains && el.contains(canvas)) || el.id === "__l3dOverlay") continue;
    el.style.visibility = "hidden";
  }
  const W = canvas.width || 1180, Hh = canvas.height || 700, ASPECT = W / Hh;
  const core = window.__race.core, PIT = core.PIT, F = {};
  const uF = PIT.u - PIT.w / 2 - 0.6;
  const H = {
    core, PIT, wallU: PIT.wallU, uF, uB: uF - 9,
    boxS: (i) => PIT.boxS(i),
    at: (s, u, y) => { core.toWorld(s, u, 0, F); return [F.x, y == null ? 0 : y, F.z]; },
    orbit: (p, dist, yawDeg, pitchDeg, fov) => {
      const ya = (yawDeg || 0) * Math.PI / 180, pi = (pitchDeg == null ? 20 : pitchDeg) * Math.PI / 180;
      return { pos: [p[0] + Math.sin(ya) * Math.cos(pi) * dist, p[1] + Math.sin(pi) * dist, p[2] + Math.cos(ya) * Math.cos(pi) * dist], look: p, fov: fov || 55 };
    },
  };
  const subject = input.subject, before = input.side === "before";
  let view = null, err = null;
  try {
    view = await (new Function("CBZ", "THREE", "H", "side", subject.view))(CBZ, THREE, H, input.side);
    if (!view || !view.pos || !view.look) err = "view returned nothing to look at";
  } catch (e) { err = "view threw: " + (e && e.message || e); }
  if (!err) {
    const cam = new THREE.PerspectiveCamera(view.fov || 55, ASPECT, view.near || 0.1, 3000);
    cam.position.set(view.pos[0], view.pos[1], view.pos[2]);
    cam.lookAt(view.look[0], view.look[1], view.look[2]); cam.updateMatrixWorld(true);
    R.render = S.realRender;
    R.setRenderTarget(null);
    S.realRender.call(R, S.scene, cam);
    S.realRender.call(R, S.scene, cam);
    R.render = function () {};
  }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  S.overlay.innerHTML =
    `<div style="position:absolute;top:18px;left:18px;max-width:640px;padding:12px 16px 13px;border-radius:12px;background:rgba(10,14,20,.74);text-shadow:none">`
    + `<span style="display:inline-block;padding:5px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? "BEFORE" : "AFTER"}</span>`
    + `<span style="display:inline-block;margin-left:8px;padding:5px 10px;border-radius:6px;background:rgba(255,255,255,.14);font-size:12px;font-weight:800;letter-spacing:.1em">${subject.kind === "layout" ? "LAYOUT" : "FAKE 3D"}</span>`
    + `<div style="margin-top:9px;font-size:22px;font-weight:800;line-height:1.2">${esc(subject.label)}</div>`
    + `<div style="margin-top:6px;color:#dbe5ec;font-size:13.5px;line-height:1.45">${esc(subject.focus)}</div>`
    + (err ? `<div style="margin-top:8px;color:#ffb4a8;font-size:14px">${esc(err)}</div>` : "")
    + `</div>`;
  return { ok: !err, err };
}

export { stage };

export function layout3dRacePreset(o) {
  return {
    id: o.id,
    title: "Gang City layout + fake-3D sweep: " + o.title,
    description: o.description || "",
    page: "games/race.html",
    beforeLabel: "BEFORE",
    afterLabel: "AFTER",
    viewport: { width: 1180, height: 700 },
    readyExpression: "window.THREE && window.CBZ && window.__raceReady && window.__race",
    urlParams: Object.assign({ q: "high", seed: 90210 }, o.urlParams || {}),
    stageTimeoutMs: 600000,
    subjects: o.subjects,
    stage,
  };
}
