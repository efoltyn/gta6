/* layout3d-isles-stage.mjs — the island modes' own stage for the layout +
   fake-3D sweep. The shared stage (layout3d-stage.mjs) boots Gang City; this
   one boots index.html straight into an island mode (?mode=survival for
   Disaster Island, ?mode=archipelago for The Isles) and keeps the same
   overlay (BEFORE/AFTER, LAYOUT / FAKE 3D, label, focus line) so the books
   match.

   A subject may say which island it is on:
     mode: "survival"     Disaster Island (the disaster game's island)
     mode: "archipelago"  The Isles (the spawn island, Port Royal)
   The page boots into the preset's first subject's mode; a subject in the
   other mode switches the game over (CBZ.setMode + CBZ.startRun) and waits
   for that island to stand. Put each mode's subjects together.

   In survival the disaster director is held idle for every shot (its start()
   puts the town back up and sets the calm clock again), so no page catches
   a quake halfway through.

   HELPERS (H), on the island in force (CBZ.island):
     H.I, H.A                 the island record and its arena
     H.blds(pred)             its buildings that pass pred(b), nearest the island's centre first
     H.bld(pred)              the first of those
     H.use(u)                 the first building whose use is u (The Isles only: lot uses)
     H.site(kind)             a venue site (motel, carlot ...) from CBZ.island.sites
     H.frame(b)               door frame of b: { nx,nz (into the building), tx,tz (along the front),
                              halfIn, halfTan, FH, gy, floorY(i), at(depth, lat, y) -> Vector3 }
     H.plan(b, floor, o)      top-down cut-away of one storey; door at the bottom of the picture
     H.eye(b, d0, l0, d1, l1, o)  standing inside at (depth, lat) looking at (depth, lat)
     H.street(b, dist, lat, o)    from outside, dist m in front of the door
     H.orbit(p, dist, yawDeg, pitchDeg, o)
     H.top(x, z, h, o) / H.air(x, z, h, tx, tz, o)   the map from the air (as the shared stage)
     H.V(x,y,z), H.obj(name), H.local(obj, x, y, z) */

async function stage(input) {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, err: "no CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const subject = input.subject, before = input.side === "before";
  const want = subject.mode || (new URLSearchParams(location.search).get("mode")) || "survival";
  const standing = (m) => CBZ.game.state === "playing" && CBZ.game.mode === m && (m === "archipelago"
    ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island)
    : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));
  const enter = async (m) => {
    // the realRender is held between pages: give the loop its draw back while it builds
    if (S && S.realRender) CBZ.renderer.render = S.realRender;
    const ok = await until(() => {
      if (standing(m)) return true;
      if (CBZ.game.mode !== m) { CBZ.setMode(m); }
      if (CBZ.game.state !== "playing" && CBZ.startRun) CBZ.startRun();
      else if (CBZ.game.state === "playing" && CBZ.game.mode === m) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); }
      return standing(m);
    }, 300000, 400);
    if (!ok) return false;
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    // the island's venues fit out and its people come out on the live loop
    // then as long as the island is still growing (its colliders and its
    // scene), 4 s at least, 40 s at most
    const t0 = Date.now(); let last = -1, calm = 0;
    while (Date.now() - t0 < 40000) {
      for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);
      await wait(400);
      let n = CBZ.colliders ? CBZ.colliders.length : 0; CBZ.scene.traverse(() => n++);
      calm = n === last ? calm + 1 : 0; last = n;
      if (calm >= 5 && Date.now() - t0 > 4000) break;
    }
    return true;
  };
  let S = window.__l3d;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && CBZ.bootComplete, 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    if (!(await enter(want))) return { ok: false, err: "never reached " + want + " playing" };
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.42);
    for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
    const overlay = document.createElement("div");
    overlay.id = "__l3dOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    document.body.appendChild(overlay);
    S = window.__l3d = { overlay };
  }
  if (!S.realRender) S.realRender = CBZ.renderer.render;
  if (!standing(want)) {
    S.overlay.innerHTML = "";
    if (!(await enter(want))) return { ok: false, err: "never reached " + want + " playing" };
    if (CBZ.dayPhase) CBZ.dayPhase(0.42);
  }
  // no disaster halfway through a shot: the director starts its calm again
  if (want === "survival" && CBZ.disasters && CBZ.disasters.start) {
    try { if (CBZ.disasters.state() !== "idle" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {}
  }
  CBZ.renderer.render = S.realRender;
  const canvas = CBZ.renderer.domElement;
  // everything but the picture and the caption (the lift's button panel
  // lives beside the canvas, inside its own container)
  for (let host = document.body; host && host !== canvas;) {
    let next = null;
    for (const el of Array.from(host.children)) {
      if (el.id === "__l3dOverlay") continue;
      if (el === canvas || (el.contains && el.contains(canvas))) { next = el; continue; }
      el.style.visibility = "hidden";
    }
    host = next;
  }
  const I = CBZ.island, A = I && I.arena;
  const W = canvas.width || 1180, Hh = canvas.height || 700, ASPECT = W / Hh;
  const arr = (v) => (v && v.isVector3 ? [v.x, v.y, v.z] : v);
  const FH0 = (CBZ.islandBuilding && CBZ.islandBuilding.C && CBZ.islandBuilding.C.FH) || 3.4;

  // ---------------------------------------------------------------- helpers
  const H = {
    I, A,
    V: (x, y, z) => new THREE.Vector3(x, y, z),
    obj: (name) => CBZ.scene.getObjectByName(name),
    local: (o, x, y, z) => { o.updateMatrixWorld(true); const v = o.localToWorld(new THREE.Vector3(x, y, z)); return [v.x, v.y, v.z]; },
    blds: (pred) => {
      const out = [];
      for (const b of (I && I.buildings) || []) { let ok = false; try { ok = !pred || pred(b); } catch (_) {} if (ok) out.push(b); }
      out.sort((a, b) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(b.ox - I.cx, b.oz - I.cz) || a.ox - b.ox || a.oz - b.oz);
      return out;
    },
    bld: (pred) => H.blds(pred)[0] || null,
    use: (u) => H.bld((b) => b.use === u),
    site: (kind) => ((I && I.sites) || []).find((s) => s && (s.kind === kind || s.use === kind)) || null,
    frame: (b) => {
      const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw));
      const lw = b.lw || b.w, ld = b.ld || b.d;
      const nx = si, nz = co, tx = co, tz = -si;          // local +z (into the building), local +x (along the front)
      const halfIn = ld / 2, halfTan = lw / 2, gy = b.gy || 0;
      const f = b.interior && b.interior.fyOf;
      const floorY = (i) => gy + (!f ? (i ? i * FH0 : (b.floorTop != null ? b.floorTop - gy : 0.08)) : (i ? i * (f[1] || FH0) + (f[2] || 0) : f[0]));
      const at = (depth, lat, y) => new THREE.Vector3(
        b.ox + (lat || 0) * tx + (-halfIn + depth) * nx, y == null ? floorY(0) : y,
        b.oz + (lat || 0) * tz + (-halfIn + depth) * nz);
      return { nx, nz, tx, tz, halfIn, halfTan, FH: FH0, gy, floorY, at, D: 2 * halfIn };
    },
    plan: (b, floor, o) => {
      o = o || {}; floor = floor || 0;
      const F = H.frame(b), fy = F.floorY(floor), cut = o.cut == null ? 2.3 : o.cut, pad = o.pad || 1.12;
      const fov = 50, t = Math.tan((fov / 2) * Math.PI / 180);
      const h = Math.max(F.halfIn / t, F.halfTan / (t * ASPECT)) * pad;
      const c = F.at(F.halfIn, 0, fy), tilt = o.tilt || 0;
      const pos = [c.x - F.nx * h * tilt, fy + h, c.z - F.nz * h * tilt];
      const sp = F.at(1.2, 0, fy);    // (not the middle: a tower's lift is there)
      return { pos, look: [c.x, fy, c.z], fov, up: [F.nx, 0, F.nz], clipY: fy + cut, stand: [sp.x, fy + 0.1, sp.z] };
    },
    eye: (b, d0, l0, d1, l1, o) => {
      o = o || {};
      const F = H.frame(b), fy = F.floorY(o.floor || 0);
      const p = F.at(d0, l0, fy + (o.eye || 1.65)), q = F.at(d1, l1, fy + (o.aim == null ? 1.2 : o.aim));
      return { pos: arr(p), look: arr(q), fov: o.fov || 72, stand: [p.x, fy + 0.1, p.z] };
    },
    street: (b, dist, lat, o) => {
      o = o || {};
      const F = H.frame(b), p = F.at(-(dist || 14), lat || 0, F.gy + (o.eye || 2.0)), q = F.at(0, o.aimLat || 0, F.gy + (o.aim == null ? 2.6 : o.aim));
      return { pos: arr(p), look: arr(q), fov: o.fov || 55, stand: [p.x, F.gy + 0.2, p.z] };
    },
    top: (x, z, h, o) => Object.assign({ pos: [x, h, z + 0.5], look: [x, 0, z], up: [0, 0, -1], fov: 55,
      stand: [x, 1, z], steps: 30, settleMs: 800, fog: h > 300 ? false : undefined, far: Math.max(3000, h * 4) }, o || {}),
    air: (x, z, h, tx, tz, o) => Object.assign({ pos: [x, h, z], look: [tx, 0, tz], fov: 55,
      stand: [tx, 1, tz], steps: 30, settleMs: 800, fog: h > 300 ? false : undefined, far: Math.max(3000, h * 6) }, o || {}),
    orbit: (p, dist, yawDeg, pitchDeg, o) => {
      o = o || {};
      const ya = (yawDeg || 0) * Math.PI / 180, pi = (pitchDeg == null ? 20 : pitchDeg) * Math.PI / 180;
      const pos = [p[0] + Math.sin(ya) * Math.cos(pi) * dist, p[1] + Math.sin(pi) * dist, p[2] + Math.cos(ya) * Math.cos(pi) * dist];
      return { pos, look: p, fov: o.fov || 55, clipY: o.clipY, stand: o.stand || [p[0], p[1], p[2]], fog: o.fog, far: o.far };
    },
  };

  // ---------------------------------------------------------------- the view
  let view = null, err = null, drawErr = null;
  if (!I) err = "no island in force";
  else {
    try {
      view = await (new Function("CBZ", "THREE", "H", "side", subject.view))(CBZ, THREE, H, input.side);
      if (!view || !view.pos || !view.look) err = "view returned nothing to look at";
    } catch (e) { err = "view threw: " + (e && e.message || e); }
  }

  if (!err) {
    const st = arr(view.stand) || [view.look[0], Math.max(0.2, view.look[1] - 1.2), view.look[2]];
    CBZ.player.pos.set(st[0], st[1], st[2]);
    const steps = view.steps == null ? 14 : view.steps;
    for (let i = 0; i < steps; i++) CBZ.stepSim(1 / 30);
    if (view.settleMs) await wait(view.settleMs);
    if (view.again) {
      try { view = await (new Function("CBZ", "THREE", "H", "side", subject.view))(CBZ, THREE, H, input.side) || view; } catch (_) {}
    }
    const body = CBZ.playerChar && CBZ.playerChar.group;
    const bodyParent = body && !view.showPlayer ? body.parent : null;
    if (bodyParent) bodyParent.remove(body);
    const p2 = arr(view.pos), l2 = arr(view.look);
    const cam = new THREE.PerspectiveCamera(view.fov || 60, ASPECT, view.near || 0.12, view.far || 3000);
    if (view.up) cam.up.set(view.up[0], view.up[1], view.up[2]);
    cam.position.set(p2[0], p2[1], p2[2]); cam.lookAt(l2[0], l2[1], l2[2]); cam.updateMatrixWorld(true);
    if (typeof CBZ.skySync === "function") { try { CBZ.skySync(); } catch (_) {} }
    const R = CBZ.renderer;
    const clip = view.clipY != null ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), view.clipY)] : [];
    R.clippingPlanes = clip;
    R.setRenderTarget(null);
    const fog0 = CBZ.scene.fog;
    if (view.fog === false) CBZ.scene.fog = null;
    // (a build whose draw throws is shown as what it is: a blank frame and
    // the game's own error under the caption, never the previous page's
    // picture left on the canvas)
    try {
      S.realRender.call(R, CBZ.scene, cam);
      if (clip.length || view.fog === false) { S.realRender.call(R, CBZ.scene, cam); }
    } catch (e) {
      drawErr = "the game could not draw this: " + String(e && e.message || e).split("\n")[0];
      try { const gl = R.getContext(); gl.clearColor(0.06, 0.07, 0.09, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); } catch (_) {}
    }
    CBZ.scene.fog = fog0;
    R.clippingPlanes = [];
    R.render = function () {};
    if (bodyParent) bodyParent.add(body);
  }

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  S.overlay.innerHTML =
    `<div style="position:absolute;top:18px;left:18px;max-width:640px;padding:12px 16px 13px;border-radius:12px;background:rgba(10,14,20,.74);text-shadow:none">`
    + `<span style="display:inline-block;padding:5px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? "BEFORE" : "AFTER"}</span>`
    + `<span style="display:inline-block;margin-left:8px;padding:5px 10px;border-radius:6px;background:rgba(255,255,255,.14);font-size:12px;font-weight:800;letter-spacing:.1em">${subject.kind === "layout" ? "LAYOUT" : subject.kind === "play" ? "PLAYED" : "FAKE 3D"}</span>`
    + `<div style="margin-top:9px;font-size:22px;font-weight:800;line-height:1.2">${esc(subject.label)}</div>`
    + `<div style="margin-top:6px;color:#dbe5ec;font-size:13.5px;line-height:1.45">${esc(subject.focus)}</div>`
    + ((err || drawErr) ? `<div style="margin-top:8px;color:#ffb4a8;font-size:14px">${esc(err || drawErr)}</div>` : "")
    + `</div>`;
  // (a draw that throws is the build's own failure, shown on the page: the
  // shot itself is a good one)
  return { ok: !err, err, drawErr };
}

export { stage };

export function layout3dIslesPreset(o) {
  const first = (o.subjects && o.subjects[0] && o.subjects[0].mode) || "survival";
  return {
    id: o.id,
    title: "Gang City layout + fake-3D sweep: " + o.title,
    description: o.description || "",
    page: "index.html",
    beforeLabel: "BEFORE",
    afterLabel: "AFTER",
    viewport: { width: 1180, height: 700 },
    readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG && CBZ.bootComplete",
    urlParams: Object.assign({ seed: 90210, mode: first, cfg_BOOT_METER: 0 }, o.urlParams || {}),
    stageTimeoutMs: 900000,
    subjects: o.subjects,
    stage,
  };
}
