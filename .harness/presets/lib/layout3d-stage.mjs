/* layout3d-stage.mjs — the one stage() every "layout + fake 3D" preset shoots with.

   A lane preset is only its list of pages:

     import { layout3dPreset } from "./lib/layout3d-stage.mjs";
     export default layout3dPreset({
       id: "layout3d-banks", title: "Banks", description: "one line",
       subjects: [
         { id: "bank-plan", kind: "layout", label: "Downtown bank: ground floor from above",
           focus: "BEFORE: the vault door faces the street windows. AFTER: the vault is behind the teller line.",
           view: `const l = H.lot((l, b) => l.kind === "bank" || (b.shop && b.shop.kind === "bank")); return H.plan(l.building, 0);` },
       ],
     });

   ONE SUBJECT = ONE PAGE = ONE FINDING, seen from one camera.
     id     short-kebab-case, unique
     label  what the reader is looking at, in plain words
     focus  "BEFORE: what was wrong. AFTER: what it is now." Plain English, short.
     kind   "layout" | "fake3d" | "play" (a page that shows a check played in the game)
     view   the BODY of a function (CBZ, THREE, H, side) => view. It runs in the
            page on BOTH builds, so it must find its place from things both
            builds have (a lot kind, a building name, a fixed coordinate), never
            from something only the new code makes. Return
              { pos:[x,y,z], look:[x,y,z], fov?, up?:[x,y,z], clipY?, stand?:[x,y,z],
                steps?, settleMs?, again?, showPlayer?, near? }
            or one of the ready-made views below. Return null / throw to mark
            the page failed (the reason is printed on it).
              clipY  slice the world off above this height (a cut-away)
              stand  where the player is put first, so the streamer builds the place
              again  work the view out a second time after the sim has stepped there

   HELPERS (H):
     H.lots(pred)            lots that have a building and pass pred(lot, building), nearest downtown first
     H.lot(pred)             the first of those (or null)
     H.byName(/regex/)       first lot whose building name matches
     H.frame(b)              door frame of building b: { nx,nz (INTO the building), tx,tz (along the front),
                             halfIn, halfTan, D, FH, gy, floorY(i), at(depth, lat, y) -> THREE.Vector3 }
                             depth 0 = the front wall's outside face, depth grows inward; lat 0 = middle of the front.
     H.plan(b, floor, o)     top-down cut-away of one storey (ceiling and everything above sliced off);
                             the front door is at the bottom of the picture.
                             o: { cut (m above the floor, 2.3), pad (1.12), tilt (0..1, 0 = straight down) }
     H.eye(b, d0, l0, d1, l1, o)  standing in b at (depth d0, lat l0) looking at (d1, l1).
                             o: { floor (0), eye (1.65), aim (1.2), fov (72) }
     H.street(b, dist, lat, o)    from outside, `dist` m in front of the front wall.
                             o: { eye (2.0), aim (2.6), fov (55), aimLat }
     H.orbit(p, dist, yawDeg, pitchDeg, o)  look at world point p=[x,y,z] from a distance. o: { fov, clipY, stand }
     H.top(x, z, h, o)       the map from the air, straight down over (x, z) from h metres; north (-z) is up.
                             Above 500 m the haze is lifted for the shot (fog: false). o overrides any view field.
     H.air(x, z, h, tx, tz, o)  from the air at an angle: camera over (x, z) at h metres, looking at (tx, tz).
   View fields added for map shots: fog (false lifts the haze), far (camera far plane, default 3000).
   metrics: a play check a view ran in the page (any JSON); the report keeps
            it per side in metadata.json (captures[].before/after.metrics).
     H.local(obj, x, y, z)   object-local metres -> world [x,y,z]   (obj = H.obj("name"))
     H.obj(name)             CBZ.scene.getObjectByName(name)
     H.V(x,y,z)              THREE.Vector3

   Try a view fast (the Mac's real GPU, one side):
     node tools/look.mjs --preset .harness/presets/<name>.mjs --out <dir> [--subjects a,b] [--root <other tree>]
   The report (both sides):
     ba --preset <name> --before http://127.0.0.1:<port>/ --keep-going --no-open --cdp-timeout 900000
   where <port> serves a checkout of the code before the change.
   HARNESS TRAP: run from a git worktree, ba names the repo after the worktree's
   FOLDER, so the report lands in ~/harness/out/<folder>/ instead of
   ~/harness/out/gta6/. Pass --out ~/harness/out/gta6/<name>-<stamp> there. */

async function stage(input) {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, err: "no CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  let S = window.__l3d;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return false;
    }, 300000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    // desktop shots force the top quality; a phone run (look.mjs --phone) keeps
    // the phone's own quality, which is what the owner sees and half the memory
    if (!(input.frame && input.frame.mobile)) { try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {} }
    // The world finishes building on the live loop. Settled = for 2 s the
    // streamer built nothing new and the colliders moved by under 1% (cars and
    // people keep nudging them). Not "nothing queued": the streamer always
    // keeps ~250 far-off jobs queued that never drain, so that test never
    // passed and every boot sat out the full 45 s (measured 2026-12-06: the
    // world is steady ~18 s after play starts). 10 s at least, 30 s at most;
    // each view then streams its own area with its steps/settleMs.
    {
      const t0 = Date.now(); let lastB = -1, lastC = -1, calm = 0;
      while (Date.now() - t0 < 30000) {
        await wait(500);
        const st = CBZ.streamStats || {}, b = st.built || 0, c = CBZ.colliders ? CBZ.colliders.length : 0;
        calm = (b === lastB && Math.abs(c - lastC) <= c * 0.01) ? calm + 1 : 0; lastB = b; lastC = c;
        if (calm >= 4 && Date.now() - t0 > 10000) break;
      }
    }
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
  // put the real draw call back (the previous page held the canvas)
  if (!S.realRender) S.realRender = CBZ.renderer.render;
  CBZ.renderer.render = S.realRender;
  const canvas = CBZ.renderer.domElement;
  for (const el of Array.from(document.body.children)) {
    if (el === canvas || (el.contains && el.contains(canvas)) || el.id === "__l3dOverlay") continue;
    el.style.visibility = "hidden";
  }
  const A = CBZ.city.arena;
  const W = canvas.width || 1180, Hh = canvas.height || 700, ASPECT = W / Hh;
  const arr = (v) => (v && v.isVector3 ? [v.x, v.y, v.z] : v);

  // ---------------------------------------------------------------- helpers
  const H = {
    V: (x, y, z) => new THREE.Vector3(x, y, z),
    obj: (name) => CBZ.scene.getObjectByName(name),
    local: (o, x, y, z) => { o.updateMatrixWorld(true); const v = o.localToWorld(new THREE.Vector3(x, y, z)); return [v.x, v.y, v.z]; },
    lots: (pred) => {
      const seen = new Set(), out = [];
      for (const l of (A.lots || []).concat(A.shopLots || [])) {
        if (!l || !l.building || seen.has(l)) continue; seen.add(l);
        let ok = false; try { ok = !pred || pred(l, l.building); } catch (_) {}
        if (ok) out.push(l);
      }
      // nearest downtown first: the same answer on both builds
      out.sort((a, b) => Math.hypot(a.cx, a.cz + 700) - Math.hypot(b.cx, b.cz + 700));
      return out;
    },
    lot: (pred) => H.lots(pred)[0] || null,
    byName: (re) => H.lot((l, b) => re.test(String(b.name || ""))),
    frame: (b) => {
      const ld = b.localDoor || null, wd = b.door || null;
      let nx = 0, nz = -1;
      if (ld && (ld.nx || ld.nz)) { nx = ld.nx || 0; nz = ld.nz || 0; }
      else if (wd && (wd.nx || wd.nz)) { nx = wd.nx || 0; nz = wd.nz || 0; }
      if (Math.abs(nx) >= Math.abs(nz)) { nx = Math.sign(nx) || 1; nz = 0; } else { nz = Math.sign(nz) || 1; nx = 0; }
      const tx = -nz, tz = nx;
      const halfIn = (Math.abs(nx) > 0.5 ? b.w : b.d) / 2, halfTan = (Math.abs(nx) > 0.5 ? b.d : b.w) / 2;
      const FH = b.FH || 3.2, gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
      const floorY = (i) => gy + (b.floorTops && b.floorTops[i] != null ? b.floorTops[i] : (i ? i * FH : 0.14));
      const at = (depth, lat, y) => new THREE.Vector3(
        b.ox - nx * halfIn + nx * depth + tx * (lat || 0), y == null ? floorY(0) : y,
        b.oz - nz * halfIn + nz * depth + tz * (lat || 0));
      return { nx, nz, tx, tz, halfIn, halfTan, FH, gy, floorY, at, D: 2 * halfIn };
    },
    plan: (b, floor, o) => {
      o = o || {}; floor = floor || 0;
      const F = H.frame(b), fy = F.floorY(floor), cut = o.cut == null ? 2.3 : o.cut, pad = o.pad || 1.12;
      const fov = 50, t = Math.tan((fov / 2) * Math.PI / 180);
      // door at the bottom of the picture: screen-up = into the building, screen-right = along the front
      const h = Math.max(F.halfIn / t, F.halfTan / (t * ASPECT)) * pad;
      const c = F.at(F.halfIn, 0, fy), tilt = o.tilt || 0;
      const pos = [c.x - F.nx * h * tilt, fy + h, c.z - F.nz * h * tilt];
      return { pos, look: [c.x, fy, c.z], fov, up: [F.nx, 0, F.nz], clipY: fy + cut, stand: [c.x, fy + 0.1, c.z] };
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
    // from the air, straight down: north (-z) at the top of the picture
    top: (x, z, h, o) => Object.assign({ pos: [x, h, z + 0.5], look: [x, 0, z], up: [0, 0, -1], fov: 55,
      stand: [x, 1, z], steps: 90, settleMs: 3500, fog: h > 500 ? false : undefined, far: Math.max(3000, h * 4) }, o || {}),
    // from the air at an angle: stand over (x, z) at height h, look at (tx, tz)
    air: (x, z, h, tx, tz, o) => Object.assign({ pos: [x, h, z], look: [tx, 0, tz], fov: 55,
      stand: [tx, 1, tz], steps: 90, settleMs: 3500, far: Math.max(3000, h * 6) }, o || {}),
    orbit: (p, dist, yawDeg, pitchDeg, o) => {
      o = o || {};
      const ya = (yawDeg || 0) * Math.PI / 180, pi = (pitchDeg == null ? 20 : pitchDeg) * Math.PI / 180;
      const pos = [p[0] + Math.sin(ya) * Math.cos(pi) * dist, p[1] + Math.sin(pi) * dist, p[2] + Math.cos(ya) * Math.cos(pi) * dist];
      return { pos, look: p, fov: o.fov || 55, clipY: o.clipY, stand: o.stand || [p[0], p[1], p[2]] };
    },
  };

  // ---------------------------------------------------------------- the view
  const subject = input.subject, before = input.side === "before";
  let view = null, err = null;
  try {
    view = await (new Function("CBZ", "THREE", "H", "side", subject.view))(CBZ, THREE, H, input.side);
    if (!view || !view.pos || !view.look) err = "view returned nothing to look at";
  } catch (e) { err = "view threw: " + (e && e.message || e); }

  // PLAN ONLY (tools/tour.mjs): where this view stands, nothing moved or drawn.
  // The tour asks every picture page this first, then visits them in an order
  // that loads each place once.
  if (input.planOnly) {
    if (err) return { ok: false, err };
    const look = arr(view.look), st = arr(view.stand) || [look[0], Math.max(0.2, look[1] - 1.2), look[2]];
    return { ok: true, plan: { stand: st, pos: arr(view.pos) } };
  }

  if (!err) {
    const pos = arr(view.pos), look = arr(view.look), st = arr(view.stand) || [look[0], Math.max(0.2, look[1] - 1.2), look[2]];
    // stand the player there so the streamer builds what is being photographed
    CBZ.player.pos.set(st[0], st[1], st[2]);
    let steps = view.steps == null ? 14 : view.steps, settle = view.settleMs || 0;
    // FAST (tools/tour.mjs): a view within ~160 m of the last one stands in a
    // world already built round it, so it needs a few steps, not hundreds,
    // and no fixed wait; a far one keeps its steps, and its fixed wait becomes
    // "until nothing new is built" (at most what it asked for).
    const near = input.fast && S.lastStand && Math.hypot(st[0] - S.lastStand[0], st[2] - S.lastStand[2]) < (input.nearM || 160);
    if (near) steps = Math.min(steps, 6);
    for (let i = 0; i < steps; i++) CBZ.stepSim(1 / 30);
    if (input.fast) {
      const cap = near ? Math.min(settle, 600) : settle;
      const t0 = Date.now(); let lastB = -1, calm = 0;
      while (Date.now() - t0 < cap) {
        const b = (CBZ.streamStats || {}).built || 0;
        calm = b === lastB ? calm + 1 : 0; lastB = b;
        if (calm >= 3) break;
        await wait(120);
      }
    } else if (settle) await wait(settle);
    S.lastStand = st;
    // a view that depends on what the sim just built can ask to be worked out again
    if (view.again) {
      const first = view;
      try { view = await (new Function("CBZ", "THREE", "H", "side", subject.view))(CBZ, THREE, H, input.side) || view; } catch (_) {}
      if (first.metrics && !view.metrics) view.metrics = first.metrics;
    }
    // the body is CBZ.playerChar (CBZ.player is only the numbers).
    // HARNESS TRAP: body.visible = false did not hide him (he stood in the
    // foreground of every indoor page of the first book): something on the way
    // to the draw call shows him again. So he is lifted out of the scene for
    // our frame and put back after it.
    const body = CBZ.playerChar && CBZ.playerChar.group;
    const bodyParent = body && !view.showPlayer ? body.parent : null;
    if (bodyParent) bodyParent.remove(body);
    const p2 = arr(view.pos), l2 = arr(view.look);
    const cam = new THREE.PerspectiveCamera(view.fov || 60, ASPECT, view.near || 0.12, view.far || 3000);
    if (view.up) cam.up.set(view.up[0], view.up[1], view.up[2]);
    cam.position.set(p2[0], p2[1], p2[2]); cam.lookAt(l2[0], l2[1], l2[2]); cam.updateMatrixWorld(true);
    if (typeof CBZ.skySync === "function") { try { CBZ.skySync(); } catch (_) {} }
    // HARNESS TRAP: with requestAnimationFrame stubbed out the game still draws
    // from a timer loop with ITS own camera, and that frame is what gets
    // photographed. Draw ours last, then hold the canvas until the next page
    // puts the real render back.
    const R = CBZ.renderer;
    const clip = view.clipY != null ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), view.clipY)] : [];
    R.clippingPlanes = clip;
    R.setRenderTarget(null);
    // fog: false lifts the haze for a high map shot (from 900 m the world is white)
    const fog0 = CBZ.scene.fog;
    if (view.fog === false) CBZ.scene.fog = null;
    S.realRender.call(R, CBZ.scene, cam);
    if (clip.length || view.fog === false) { S.realRender.call(R, CBZ.scene, cam); }   // first frame after a clip or fog change compiles; second is whole
    CBZ.scene.fog = fog0;
    R.clippingPlanes = [];
    R.render = function () {};
    if (bodyParent) bodyParent.add(body);
  }

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  S.overlay.innerHTML =
    `<div style="position:absolute;top:18px;left:18px;max-width:640px;padding:12px 16px 13px;border-radius:12px;background:rgba(10,14,20,.74);text-shadow:none">`
    + `<span style="display:inline-block;padding:5px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? "BEFORE" : "AFTER"}</span>`
    + `<span style="display:inline-block;margin-left:8px;padding:5px 10px;border-radius:6px;background:rgba(255,255,255,.14);font-size:12px;font-weight:800;letter-spacing:.1em">${subject.kind === "layout" ? "LAYOUT" : subject.kind === "play" ? "PLAY CHECK" : "FAKE 3D"}</span>`
    + `<div style="margin-top:9px;font-size:22px;font-weight:800;line-height:1.2">${esc(subject.label)}</div>`
    + `<div style="margin-top:6px;color:#dbe5ec;font-size:13.5px;line-height:1.45">${esc(subject.focus)}</div>`
    + (err ? `<div style="margin-top:8px;color:#ffb4a8;font-size:14px">${esc(err)}</div>` : "")
    // a play page's view runs its check in the live game and says what it
    // measured (view.note): the page shows it, on each build
    + (!err && view && view.note ? `<div style="margin-top:7px;color:#ffe7a3;font-size:12.5px;line-height:1.4;white-space:pre-line">${esc(view.note)}</div>` : "")
    + `</div>`;
  // no metrics: what is drawn depends on what has streamed in, so a triangle
  // count here would report noise as a result. What a view measured on
  // purpose comes back to the runner, which keeps it in the report's
  // metadata.json captures: view.data and view.note (a play check's numbers)
  // and view.metrics.
  return { ok: !err, err, note: (!err && view && view.note) || null, data: (!err && view && view.data) || null,
    metrics: (view && view.metrics) || undefined };
}

export { stage };

export function layout3dPreset(o) {
  return {
    id: o.id,
    title: "Gang City layout + fake-3D sweep: " + o.title,
    description: o.description || "",
    beforeLabel: "BEFORE",
    afterLabel: "AFTER",
    viewport: { width: 1180, height: 700 },
    readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
    urlParams: Object.assign({ seed: 90210 }, o.urlParams || {}),
    stageTimeoutMs: 900000,
    subjects: o.subjects,
    stage,
  };
}
