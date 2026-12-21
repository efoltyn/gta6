/* EVERY DISASTER FROM THE STREET (tools/visual-compare.mjs / ba).

   disaster-storyboard.mjs photographs one long match from the air, each
   disaster on top of the wreckage of the last. This one answers the other
   question: what does each disaster look like to the person standing in it?

   - A FRESH ISLAND per disaster: CBZ.modes.survival.reset() and the sky clock
     set to the same hour, so a wildfire is never photographed on last round's
     snow.
   - Two cameras a disaster. POV: 1.75 m off the ground, on land, with a clear
     line to the hazard, picked by a deterministic ring search. WIDE: the
     same hazard from the air with the town in frame.
   - The same simulated second of the same phase on both builds (rAF frozen,
     CBZ.stepSim the only clock).

   ba --preset disaster-real --before-ref origin/main
   ba --preset disaster-real --subjects tornado-pov --only after --no-pdf   */

// [id, name, hour(0..1 sky phase; null = noon), beats]
// beat: [key, phase, seconds, camera, what to look at]
const ARC = [
  ["tornado", "Tornado", 0.2, [
    ["sky", "warn", 6, "sky", "The parent storm over the town before anything touches down."],
    ["pov", "active", 9, "pov", "From the street: the funnel, its skirt of dirt, what is in the air."],
    ["wide", "active", 12, "wide", "The whole storm: wall cloud, column, debris cloud, the town under it."],
  ]],
  ["volcano", "Volcano", 0.2, [
    ["onset", "active", 3, "pov", "The first seconds of the eruption from the town."],
    ["wide", "active", 12, "wide", "Column, umbrella, bombs, the mountain's flanks."],
    ["pov", "active", 16, "pov", "Under it: ash fall, darkness, glow."],
    ["lava", "active", 26, "lava", "The flow front close up."],
  ]],
  ["wildfire", "Wildfire", 0.2, [
    ["pov", "active", 10, "pov", "Standing near the front."],
    ["wide", "active", 16, "wide", "The fire line and its smoke."],
    ["after", "end", 3, "wide", "The burn scar."],
  ]],
  ["flood", "Tsunami", 0.2, [
    ["shore", "active", 3, "coast", "The wave standing up offshore, from the shore."],
    ["wave", "active", 6.5, "wave", "The bore coming ashore."],
    ["street", "active", 13, "roof", "The town going under, from a roof."],
    ["wide", "active", 18, "wide", "The bore crossing the town."],
  ]],
  ["quake", "Earthquake", 0.2, [
    ["street", "active", 6, "pov", "The street during the main shock."],
    ["wide", "active", 12, "wide", "The town: collapses and their dust."],
    ["after", "end", 2, "pov", "Rubble."],
  ]],
  ["storm", "Lightning storm", 0.3, [
    ["sky", "active", 4, "sky", "The storm sky over the town."],
    ["strike", "active", 8, "strike", "A strike, caught on its return stroke."],
    ["street", "active", 10, "street", "Rain on the street."],
  ]],
  ["hurricane", "Hurricane", 0.2, [
    ["street", "active", 12, "street", "Standing in the wind."],
    ["coast", "active", 14, "coast", "Surge and surf at the waterfront."],
    ["roof", "active", 16, "eaves", "The town under it, from a roof."],
  ]],
  ["blizzard", "Blizzard", 0.2, [
    ["street", "active", 8, "street", "The street in the blow."],
    ["roof", "active", 10, "eaves", "The town, from a roof."],
    ["after", "end", 3, "street", "What it leaves."],
  ]],
  ["flashflood", "Flash flood", 0.2, [
    ["front", "active", 12, "pov", "The front arriving."],
    ["wide", "active", 16, "wide", "The flooded low ground."],
    ["street", "active", 20, "pov", "The water at its height."],
  ]],
  ["meteor", "Meteor shower", 0.3, [
    ["sky", "active", 5, "sky", "Bolides over the town."],
    ["impact", "active", 12, "impact", "The last impact."],
    ["crater", "end", 2, "impact", "The crater it leaves."],
  ]],
  ["sinkhole", "Sinkholes", 0.2, [
    ["cracks", "active", 1.2, "hole", "The ground going."],
    ["open", "active", 12, "hole", "The open hole from its edge."],
    ["wide", "active", 13, "wide", "The hole in the town."],
  ]],
];

const subjects = [];
for (const [dis, name, hour, beats] of ARC) {
  for (const [key, phase, at, cam, focus] of beats) {
    subjects.push({ id: `${dis === "flood" ? "tsunami" : dis}-${key}`, label: `${name}: ${key}`, focus, act: { dis, hour, phase, at, cam } });
  }
}

async function stage(input) {
  const CBZ = window.CBZ, T = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, ms, step) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(step || 250); } return false; };
  let S = window.__dreal;
  if (!S) {
    if (!(await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="survival"]'), 300000))) return { ok: false, err: "never booted" };
    document.querySelector('[data-mode="survival"]').click();
    if (!(await until(() => { if (CBZ.game.state === "playing") return true; document.getElementById("playBtn").click(); return CBZ.game.state === "playing"; }, 180000, 300))) return { ok: false, err: "never played" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(700);
    const o = document.createElement("div");
    o.id = "__drealOverlay";
    o.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,sans-serif";
    document.body.appendChild(o);
    const canvas = CBZ.renderer.domElement;
    for (const c of Array.from(document.body.children)) if (c !== canvas && c !== o && !(c.contains && c.contains(canvas))) c.style.visibility = "hidden";
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
    S = window.__dreal = { o, dis: null, t: 0, m: {} };
  }
  const D = CBZ.disasters, act = input.subject.act;
  const cur = () => (D.currentId ? D.currentId() : null);
  let ticks = 0, total = 0, worst = 0;
  const tick = () => {
    CBZ.hitstop = 0; CBZ.slowmo = 0;
    const P = CBZ.player; if (P) { P.hp = 100; P.dead = false; }
    if (S.pin && P && P.pos) { P.pos.x = S.pin.x; P.pos.z = S.pin.z; }   // the weather, the rain and the bots' level of detail follow the player
    const t0 = performance.now(); CBZ.stepSim(1 / 60); const ms = performance.now() - t0;
    ticks++; total += ms; if (ms > worst) worst = ms;
    // draw as it goes: textures nobody has drawn for a while are let go (core/texfree.js), and a sky that steps for 20 s unseen comes back black
    if (ticks % 20 === 0) CBZ.renderer.render(CBZ.scene, CBZ.camera);
    S.t += 1 / 60;
    const st = D.state(), id = cur();
    if (id === S.dis && st === "warn" && S.m.warn == null) S.m.warn = S.t;
    if (id === S.dis && st === "active" && S.m.active == null) S.m.active = S.t;
    if (S.m.active != null && S.m.end == null && !(id === S.dis && st === "active")) S.m.end = S.t;
  };
  const while_ = (f, cap) => { let n = cap * 60; while (n-- > 0 && f()) tick(); };
  const target = () => (act.phase === "warn" ? S.m.warn : act.phase === "active" ? S.m.active : S.m.end);

  const past = S.dis === act.dis && target() != null && S.t > target() + act.at + 0.05;
  if (S.dis !== act.dis || past) {
    S.pin = null;
    if (act.dis === "flood" || act.dis === "flashflood") { const v = CBZ.island && CBZ.island.volcano; if (v) S.pin = { x: v.x, z: v.z }; }
    CBZ.modes.survival.reset(CBZ.game);
    if (CBZ.dayPhase && act.hour != null) CBZ.dayPhase(act.hour);
    S.dis = act.dis; S.m = {};
    for (let i = 0; i < 30; i++) tick();
    if (!D.force(act.dis)) return { ok: false, err: "force " + act.dis };
    while_(() => S.m.warn == null, 40);
  }

  const arena = CBZ.surv.arena, I = CBZ.island || null;
  const C = (I && I.center) || arena.center, R = (I && (I.R || I.radius)) || arena.radius;
  const B = (I && I.buildings) || arena.fragile || [];
  const gy = (x, z) => { try { return arena.groundHeightAt(x, z); } catch (_) { return 0; } };
  // whatever water stands there now: the sea with its surge, or the flash flood's own field
  const wy = (x, z) => {
    let y = -1e3;
    try { if (CBZ.survSeaHeightAt) y = Math.max(y, CBZ.survSeaHeightAt(x, z)); } catch (_) {}
    try { const F = CBZ.flashflood; if (F && F.live && F.depthAt(x, z) > 0.05) y = Math.max(y, F.levelAt(x, z)); } catch (_) {}
    return y;
  };
  const top = (x, z) => Math.max(gy(x, z), wy(x, z));
  const bx = (b) => (b.ox != null ? b.ox : b.x), bz = (b) => (b.oz != null ? b.oz : b.z);
  const town = (() => { let x = 0, z = 0, n = 0; for (const b of B) { x += bx(b); z += bz(b); n++; } return n ? { x: x / n, z: z / n } : { x: C.x, z: C.z }; })();
  const volcano = (I && I.volcano) || (arena.hills && arena.hills[0]);
  const hz = () => { try { return (D.hazards && D.hazards()) || []; } catch (_) { return []; } };
  const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; };
  const inB = (x, z, y, pad) => B.some((b) => !b.fallen && Math.abs(x - bx(b)) < (b.w || 8) / 2 + pad && Math.abs(z - bz(b)) < (b.d || 8) / 2 + pad && y < (b.gy || 0) + (b.h || 10) + 1);
  const clear = (a, b, stop) => { for (let i = 1; i < 40; i++) { const u = i / 40; if (u > stop) break; const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, z = a.z + (b.z - a.z) * u; if (y < gy(x, z) + 0.2 || inB(x, z, y, 0.3)) return false; } return true; };
  const wave = () => { let e = null; try { e = CBZ.waterEventGet && CBZ.waterEventGet(); } catch (_) {} const l = hz().find((h) => h.line); const d = e && e.dx != null ? unit(e.dx, e.dz) : l ? unit(l.dx, l.dz) : null; return d && { d, line: l, e }; };
  const mean = (p) => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, z: p.reduce((s, q) => s + q.z, 0) / p.length });
  const TR = (I && I.trees) || arena.flammable || [];
  const nearTree = (x, z, r) => TR.some((t) => t && t.x != null && Math.abs(t.x - x) < r && Math.abs(t.z - z) < r);
  // what the camera is about: {x, z, y (height to look at), d (how far a person would stand)}
  const subjectOf = () => {
    const h = hz(), cir = h.filter((q) => !q.line);
    if (act.dis === "tornado") { const f = CBZ.tornado && CBZ.tornado.active && CBZ.tornado.active()[0]; const q = f || cir[0]; return q ? { x: q.x, z: q.z, y: 34, d: 120, H: 110 } : null; }
    if (act.dis === "volcano") return { x: volcano.x, z: volcano.z, y: (volcano.peak || 60) * 0.8, d: 165, H: 90 };
    if (act.dis === "wildfire") { const p = cir.length ? cir : (arena.flammable || []).filter((t) => t && (t.burning || t.burnt)); return p.length ? { ...mean(p.slice(0, 40)), y: 4, d: 30, H: 45 } : null; }
    if (act.dis === "flood") { const w = wave(); if (!w) return null; const s = w.line ? { x: w.line.x, z: w.line.z } : { x: C.x - w.d.x * R, z: C.z - w.d.z * R }; return { ...s, y: 5, d: 45, H: 55, dir: w.d }; }
    if (act.dis === "quake") { let b0 = null, v = 0; for (const b of B) { const s = (b.fallen ? 2 : 0) + (b._dmg || b.dmg || 0); if (s > v) { v = s; b0 = b; } } return b0 ? { x: bx(b0), z: bz(b0), y: 5, d: 40, H: 45 } : { ...town, y: 6, d: 45, H: 45 }; }
    if (act.dis === "meteor") { let a = null; try { a = CBZ.meteorAudit && CBZ.meteorAudit(); } catch (_) {} const i = a && (a.lastImpact || (a.craters && a.craters[a.craters.length - 1])); return i && i.x != null ? { x: i.x, z: i.z, y: 3, d: 32, H: 50 } : cir[0] ? { x: cir[0].x, z: cir[0].z, y: 10, d: 45, H: 50 } : null; }
    if (act.dis === "sinkhole") { const p = (CBZ.survHoles || []).filter((q) => q && q.x != null).concat(cir); return p[0] ? { x: p[0].x, z: p[0].z, y: act.at > 5 ? -7 : -1, d: (p[0].r || 6) + (act.at > 5 ? 2.5 : 7), H: 34 } : null; }
    if (act.dis === "flashflood") {
      // the wet ground nearest the town
      const F = CBZ.flashflood; let b = null;
      if (F && F.live) for (let i = 0; i < 900; i++) { const a = i * 2.399963, q = Math.sqrt(i / 900) * R * 0.85, x = C.x + Math.cos(a) * q, z = C.z + Math.sin(a) * q, d = F.depthAt(x, z); if (!(d > 0.25) || gy(x, z) < 0.6) continue; const s = Math.min(d, 1.5) * 20 - Math.hypot(x - town.x, z - town.z) * 0.25; if (!b || s > b.s) b = { x, z, s }; }
      return b ? { x: b.x, z: b.z, y: 1.2, d: 26, H: 40 } : null;
    }
    if (act.dis === "storm" && cir[0]) return { x: cir[0].x, z: cir[0].z, y: 22, d: 60, H: 50 };
    return { ...town, y: 5, d: 60, H: 60 };
  };
  // a roof over the eye (a canopy, an awning) or something right in front of it: ask the scene
  const ray = new T.Raycaster(), solid = [];
  const blocked = (e, l) => {
    if (!solid.length) CBZ.scene.traverse((o) => { if (o.isMesh && o.visible && !o.isSkinnedMesh && !(o.userData && (o.userData.transient || o.userData.noCoat || o.userData.floodField)) && !/weather|flood|snow|tornado|smoke|plume/i.test(o.name) && o.renderOrder > -100 && o.geometry && o.geometry.attributes.position && !(o.material && o.material.transparent)) solid.push(o); });
    const o = new T.Vector3(e.x, e.y, e.z), d = new T.Vector3(l.x - e.x, l.y - e.y, l.z - e.z).normalize();
    const hit = (dir, far) => { ray.set(o, dir); ray.near = 0.05; ray.far = far; try { return ray.intersectObjects(solid, false).length > 0; } catch (_) { return false; } };
    return hit(new T.Vector3(0, 1, 0), 25) || hit(d, act.dis === "volcano" ? 40 : 9);
  };
  // a person standing `d` from q with a clear line to it
  const stand = (q, d, eyeH, stop) => {
    let best = null;
    for (const mul of [1, 1.25, 0.8, 1.6, 2.1]) {
      for (let i = 0; i < 32; i++) {
        const a = (i * 13 % 32) / 32 * Math.PI * 2, x = q.x + Math.cos(a) * d * mul, z = q.z + Math.sin(a) * d * mul, g = gy(x, z);
        // the fuel station by the mountain road goes up when the lava's fires reach it: not from inside that fireball
        if (act.dis === "volcano" && act.cam === "pov" && Math.hypot(x - (volcano.x + 63), z - (volcano.z + 145)) < 70) continue;
        if (g < 0.8 || Math.hypot(x - C.x, z - C.z) > R * 0.97 || inB(x, z, g + 1, 1.5) || nearTree(x, z, 3.5)) continue;
        const e = { x, y: top(x, z) + eyeH, z }, l = { x: q.x, y: gy(q.x, q.z) + q.y, z: q.z };
        const tn = -Math.hypot(x - town.x, z - town.z) * 0.02;                       // rather from the town side
        const s = (clear(e, l, stop || 0.8) ? 10 : 0) + tn;
        if ((!best || s > best.s) && !blocked(e, l)) best = { s, e, l };
      }
      if (best && best.s > 5) break;
    }
    return best;
  };
  // the longest street view near the town: a road-ish open line at eye height
  const street = () => {
    if (S.street) return S.street;
    let best = null;
    for (let i = 0; i < 260; i++) {
      const a = i * 2.399963, r = Math.sqrt(i / 260) * R * 0.6, x = town.x + Math.cos(a) * r, z = town.z + Math.sin(a) * r, g = gy(x, z);
      if (g < 0.8 || inB(x, z, g + 1, 2) || nearTree(x, z, 7)) continue;
      for (let k = 0; k < 8; k++) {
        const t = k / 8 * Math.PI * 2, dx = Math.cos(t), dz = Math.sin(t);
        let run = 0; while (run < 110 && gy(x + dx * run, z + dz * run) > 0.6 && !inB(x + dx * run, z + dz * run, g + 2, 1)) run += 4;
        let side = 0; for (const o of [20, 35, 50]) for (const w of [-1, 1]) for (const u of [8, 12, 16]) if (inB(x + dx * o - dz * w * u, z + dz * o + dx * w * u, g + 2, 0)) { side++; break; }
        const s = Math.min(run, 90) * 0.05 + side * 1.6;
        if (!best || s > best.s) best = { s, e: { x, y: g + 1.75, z }, l: { x: x + dx * 40, y: gy(x + dx * 40, z + dz * 40) + 4.5, z: z + dz * 40 } };
      }
    }
    return (S.street = best);
  };
  // the longest view from a roof edge near the middle of town
  const eaves = () => {
    let best = null;
    for (const b of B) {
      if (b.fallen || b.h < 11 || b.h > 24 || Math.hypot(bx(b) - town.x, bz(b) - town.z) > 95) continue;
      for (let k = 0; k < 16; k++) {
        const t = k / 16 * Math.PI * 2, dx = Math.cos(t), dz = Math.sin(t), h = (b.w || 8) / 2, d = (b.d || 8) / 2, o = Math.min(h / Math.max(Math.abs(dx), 1e-3), d / Math.max(Math.abs(dz), 1e-3)) + 0.4;
        const e = { x: bx(b) + dx * o, y: (b.gy || 0) + b.h + 2.4, z: bz(b) + dz * o };
        let run = 4; while (run < 130 && !inB(e.x + dx * run, e.z + dz * run, e.y - run * 0.12, 0.5)) run += 4;
        let near = 0; for (const u of [25, 45, 65]) for (const w of [-14, 14]) if (inB(e.x + dx * u - dz * w, e.z + dz * u + dx * w, (b.gy || 0) + 4, 1)) near++;
        const s = Math.min(run, 90) * 0.06 + near * 1.4;
        if (!best || s > best.s) best = { s, e, l: { x: e.x + dx * 60, y: e.y - 11, z: e.z + dz * 60 } };
      }
    }
    return best;
  };
  if (act.cam === "eaves") { const v = eaves(); if (v) S.pin = { x: v.e.x, z: v.e.z }; }
  if ((act.cam === "street" || act.cam === "sky") && !S.pin) { const s = street(); S.pin = { x: s.e.x, z: s.e.z }; }
  while_(() => target() == null, 60);
  // stand the player near the action a second before, so the rain, the dust and the crowd are drawn round this camera
  while_(() => S.t < target() + act.at - 1.2, 200);
  let cam = null, what = "";
  const aim = () => {
    const q = subjectOf();
    if (act.cam === "eaves") { cam = eaves() || street(); what = "roof"; return; }
    if (act.cam === "street") { cam = street(); what = "street"; return; }
    if (act.cam === "sky") { const s = street(); cam = { e: s.e, l: { x: s.l.x, y: s.e.y + 26, z: s.l.z } }; what = "sky"; return; }
    if (!q) { cam = street(); what = "NO SUBJECT: street"; return; }
    what = `(${q.x.toFixed(0)}, ${q.z.toFixed(0)})`;
    if (act.cam === "wide") {
      const d = act.dis === "quake" || act.dis === "blizzard" || act.dis === "hurricane" ? unit(town.x - C.x + 0.3, town.z - C.z + 0.2) : unit(q.x - town.x + 0.01, q.z - town.z);
      const k = act.dis === "volcano" ? 3.1 : act.dis === "tornado" ? 2.0 : 1.5, dd = act.dis === "volcano" ? unit(town.x - q.x, town.z - q.z) : d;
      const x = q.x + dd.x * q.H * k, z = q.z + dd.z * q.H * k;
      cam = { e: { x, y: Math.max(gy(x, z), 0) + q.H * (act.dis === "volcano" ? 0.75 : 0.85), z }, l: { x: q.x, y: gy(q.x, q.z) + (act.dis === "tornado" ? q.H * 0.45 : act.dis === "volcano" ? q.H * 0.9 : 2), z: q.z } };
      let n = 0; while (n++ < 14 && !clear(cam.e, cam.l, 0.8)) cam.e.y += 6;
      return;
    }
    if (act.cam === "coast" || act.cam === "wave") {
      const w = wave(), sd = w ? { x: -w.d.x, z: -w.d.z } : unit(town.x - C.x, town.z - C.z);
      let r = R * 1.3; while (r > R * 0.3 && gy(C.x + sd.x * r, C.z + sd.z * r) < (act.cam === "coast" ? 0.9 : 1.6)) r -= 2;
      const s0 = { x: C.x + sd.x * (r - (act.cam === "coast" ? 2 : 6)), z: C.z + sd.z * (r - (act.cam === "coast" ? 2 : 6)) };
      if (act.cam === "wave") {
        const e = { x: s0.x - sd.x * 70 - sd.z * 60, z: s0.z - sd.z * 70 + sd.x * 60 }; e.y = Math.max(34, top(e.x, e.z) + 14);
        cam = { e, l: { x: s0.x + sd.x * 20, y: 4, z: s0.z + sd.z * 20 } }; what = "over the beach"; return;
      }
      // slide along the shore off any palm or rock
      let e = null; for (const k of [0, 8, -8, 16, -16, 26, -26]) { const x = s0.x - sd.z * k, z = s0.z + sd.x * k; if (nearTree(x, z, 5) || inB(x, z, gy(x, z) + 1, 2)) continue; e = { x, z }; break; }
      e = e || s0; e.y = top(e.x, e.z) + 2.6;
      cam = { e, l: { x: e.x + sd.x * 60, y: e.y - 3, z: e.z + sd.z * 60 } }; what = "beach"; return;
    }
    if (act.cam === "roof") {
      const w = wave(), d = w ? w.d : { x: 1, z: 0 };
      const front = (b) => (bx(b) - C.x) * d.x + (bz(b) - C.z) * d.z;               // how far down the wave's path it stands
      const L = B.filter((b) => !b.fallen && b.h > 11 && b.h < 26).sort((a, b) => front(a) - front(b)), b = L[Math.min(3, L.length - 1)];
      if (b) { const e = { x: bx(b) - d.x * ((b.w || 8) / 2 - 0.4), z: bz(b) - d.z * ((b.d || 8) / 2 - 0.4), y: (b.gy || 0) + b.h + 4 }; cam = { e, l: { x: e.x - d.x * 90, y: 4, z: e.z - d.z * 90 } }; what = "roof"; return; }
    }
    if (act.cam === "lava") {
      // the river itself: its middle, from off its front, a storey up
      let t = null, m = null; try { const A = CBZ.volcanoAudit(); let k = 0; A.lavaTips.forEach((p, n) => { if (Math.hypot(p.x - town.x, p.z - town.z) < Math.hypot(A.lavaTips[k].x - town.x, A.lavaTips[k].z - town.z)) k = n; }); t = A.lavaTips[k]; m = A.lavaMids[k]; } catch (_) {}
      if (t && m) {
        const o = unit(t.x - volcano.x, t.z - volcano.z);
        for (const [f, w] of [[42, 14], [42, -14], [56, 24], [56, -24], [70, 0]]) {
          const e = { x: t.x + o.x * f - o.z * w, z: t.z + o.z * f + o.x * w }; e.y = top(e.x, e.z) + 5;
          const l = { x: m.x, y: gy(m.x, m.z) * 0.7 + 2, z: m.z };
          if (inB(e.x, e.z, e.y, 1) || nearTree(e.x, e.z, 6) || blocked(e, l)) continue;
          cam = { e, l }; what = "the river"; return;
        }
      }
      cam = stand(q, q.d * 0.6, 1.75, 0.6) || street(); what = "no flow"; return;
    }
    cam = stand(q, q.d, act.cam === "hole" ? (act.at > 5 ? 4.2 : 2.6) : 1.75, act.cam === "hole" ? 0.4 : 0.8);
    if (!cam) { cam = street(); what += " no stand"; }
  };
  aim();
  const drowns = act.dis === "flood" || act.dis === "flashflood";                  // the player swims in it otherwise, and the game shows the world from under water
  if (drowns && volcano) S.pin = { x: volcano.x, z: volcano.z };
  else if (cam && act.cam !== "wide") S.pin = { x: cam.e.x, z: cam.e.z };
  const c = CBZ.camera;
  const place = () => {
    c.aspect = input.width / input.height; c.fov = act.cam === "wide" ? 50 : 66; c.near = 0.2; c.far = 20000;
    c.position.set(cam.e.x, Math.max(cam.e.y, wy(cam.e.x, cam.e.z) + 1.4), cam.e.z); c.lookAt(cam.l.x, cam.l.y, cam.l.z); c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  };
  // the weather is drawn round the camera: put it there before the last second runs
  while_(() => { place(); return S.t < target() + act.at; }, 6);
  if (act.cam === "strike") {
    // face where the next one is marked to land, then run on until the sky is lit
    const flash = () => (CBZ.weather && CBZ.weather.flash) || 0;
    let n = 0, h = null; while (n++ < 900 && !h && D.state() === "active") { place(); tick(); h = hz().find((q) => !q.line); }
    if (h) { const v = stand({ x: h.x, z: h.z, y: 24 }, 75, 1.75, 0.7); if (v) { cam = v; S.pin = { x: v.e.x, z: v.e.z }; } what = `(${h.x.toFixed(0)}, ${h.z.toFixed(0)})`; }
    n = 0; while (n++ < 900 && !(flash() > 0.55) && D.state() === "active") { place(); tick(); }
    what += ` flash ${flash().toFixed(2)}`;
  } else if (act.cam === "pov" || act.cam === "wide" || act.cam === "impact" || act.cam === "lava") aim();
  // the player's own body never stands in his own picture
  const body = CBZ.playerChar && CBZ.playerChar.group, bv = body && body.visible; if (body) body.visible = false;
  place();
  if (CBZ.skySync) CBZ.skySync();
  CBZ.renderer.info.reset && CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, c);
  const ri = CBZ.renderer.info.render || {};
  const gl = CBZ.renderer.getContext && CBZ.renderer.getContext();
  if (gl && gl.finish) gl.finish();
  const before = input.side === "before";
  S.o.innerHTML = `<div style="position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? input.beforeLabel : input.afterLabel}</div>` +
    `<div style="position:absolute;bottom:40px;left:26px;font-size:22px;font-weight:800">${input.subject.label}</div><div style="position:absolute;bottom:20px;left:27px;font-size:12px;color:#c0cfda">${act.phase} +${act.at} s · ${act.cam} · ${what}</div>`;
  window.__drealBody = [body, bv];
  window.__cbzVisualCompare = { render() { if (body) body.visible = false; place(); try { CBZ.renderer.render(CBZ.scene, c); } catch (_) {} } };
  return { ok: true, note: `${D.current()} ${D.state()} ${what}`, metrics: { tickAvgMs: ticks ? +(total / ticks).toFixed(2) : 0, tickMaxMs: +worst.toFixed(1), drawCalls: +(ri.calls || 0), triangles: +(ri.triangles || 0) } };
}

export default {
  id: "disaster-real",
  title: "Natural disasters, from the street",
  description: "Each of the eleven disasters on a fresh island at the same hour, photographed at the same simulated second on both builds: from a person's eye height with a clear line to the hazard, and from the air with the town in frame.",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  metricsNote: "Tick costs are the main-thread cost of advancing the same simulated seconds on the same machine.",
  metrics: { tickAvgMs: { label: "Sim tick avg", unit: "ms", better: "lower" }, tickMaxMs: { label: "Sim tick worst", unit: "ms", better: "lower" }, drawCalls: { label: "Draw calls", better: "lower" }, triangles: { label: "Triangles", better: "lower" } },
  subjects,
  stage,
};
