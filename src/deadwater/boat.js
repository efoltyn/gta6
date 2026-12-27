/* ============================================================
   src/deadwater/boat.js: the boat, her gear, and the mate who works her.

   The hull, the helm and the way she sits in a sea are the shared ones
   (world/water_hulls.js, water_helm.js, water_stability.js). Here: ground
   tackle that holds or drags, a shot line with a bar to hang on, a stern
   frame and winch with a wire a diver takes down by hand, a sounder that
   only knows what is under her, a hull that leaks where it was hit, and a
   mate who does things because of what he can see.

   Frame of the boat: +z bow, +x port, y up from the waterline.
============================================================ */
DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, { clamp, c01, lerp, sm, ez, wrap } = DW, V3 = THREE.Vector3, scene = CBZ.scene;
  const KEY = "diveboat", spec = CBZ.marineHulls.spec(KEY), plan = CBZ.marineHulls.get(KEY).deck;
  const group = CBZ.marineHulls.build(KEY); group.name = "dw-boat"; group.rotation.order = "YXZ"; scene.add(group); group.updateMatrixWorld(true);
  const rec = { pos: new V3(), group, heading: 0, v: 0, vx: 0, vz: 0, _hullSpec: spec, player: false };
  const B = DW.boat = { rec, group, plan, hull: 1, water: 0, leak: 0, sunk: false, cargo: [], small: [], under: false, throttle: 0, steer: 0, ahead: 0 };
  const inv = new THREE.Matrix4(), _a = new V3(), _d = new V3(), _cu = { x: 0, y: 0, z: 0 };
  B.W = (x, y, z, out) => (out || new V3()).set(x, y, z).applyMatrix4(group.matrixWorld);
  B.L = (p, out) => (out || new V3()).copy(p).applyMatrix4(inv);
  B.dist = (p) => Math.hypot(p.x - rec.pos.x, p.z - rec.pos.z);
  B.floorAt = function (x, z, y, pad) { let t = -9; pad = pad || 0; for (const d of plan.decks) if (Math.abs(x - d.x) <= d.w / 2 + pad && Math.abs(z - d.z) <= d.d / 2 + pad && d.top <= y + 0.5 && d.top > t) t = d.top; return t; };
  B.blockWalk = function (p, r) { for (const w of plan.walls) { if (p.y + 1.6 < w.y0 || p.y + 0.25 > w.y1) continue; const dx = p.x - w.x, dz = p.z - w.z, ex = w.w / 2 + r, ez_ = w.d / 2 + r; if (Math.abs(dx) < ex && Math.abs(dz) < ez_) { if (ex - Math.abs(dx) < ez_ - Math.abs(dz)) p.x = w.x + Math.sign(dx || 1) * ex; else p.z = w.z + Math.sign(dz || 1) * ez_; } } };

  // ---- what we bolted on: the stern frame, the winch, the plotter, a bilge pump ----
  const SHEAVE = [0, 3.42, -7.05], WIN = [1.18, 0.585, -5.42], m0 = new DW.Mold(), Y = 0xb89a3a, GR = 0x5c6466;
  for (const s of [-1, 1]) { m0.pipe([[s * 1.5, 0.55, -5.72], [s * 1.28, 2.3, -6.25], [s * 0.95, 3.62, -7.05]], 0.065, Y, 8); m0.pipe([[s * 1.52, 1.05, -4.95], [s * 1.28, 2.3, -6.25]], 0.04, Y, 7); m0.box(0.22, 0.03, 0.22, s * 1.5, 0.6, -5.72, GR); }
  m0.cyl([-1.0, 3.62, -7.05], [1.0, 3.62, -7.05], 0.075, 0.075, 9, Y); m0.box(0.16, 0.2, 0.05, 0, 3.52, -7.05, GR); m0.cyl([-0.035, 3.42, -7.05], [0.035, 3.42, -7.05], 0.13, 0.13, 14, 0x3f4648);
  m0.box(0.62, 0.08, 0.5, WIN[0], 0.63, WIN[2], GR); for (const s of [-1, 1]) { m0.box(0.05, 0.44, 0.36, WIN[0] + s * 0.24, 0.86, WIN[2], 0x3f6a6e); m0.cyl([WIN[0] + s * 0.20 - 0.015, 0.92, WIN[2]], [WIN[0] + s * 0.20 + 0.015, 0.92, WIN[2]], 0.21, 0.21, 14, GR); } m0.box(0.2, 0.22, 0.24, WIN[0] - 0.36, 0.9, WIN[2], 0x3f6a6e);
  m0.pipe([[WIN[0] - 0.40, 1.0, WIN[2] + 0.02], [WIN[0] - 0.42, 1.28, WIN[2] + 0.05]], 0.016, 0xc7c2b0, 6); m0.lump(WIN[0] - 0.42, 1.3, WIN[2] + 0.05, 0.035, 0.035, 0.035, 0x8e2f24, 1, 1);
  m0.box(0.12, 0.5, 0.14, 1.42, 0.84, 0.95, 0x3f6a6e); m0.pipe([[1.42, 1.02, 0.95], [1.2, 1.18, 0.95]], 0.018, 0xc7c2b0, 6);                      // the bilge pump
  m0.pipe([[-1.75, 1.12, 0.32], [-1.75, 1.62, 0.32], [-1.75, 1.62, 0.92], [-1.75, 1.12, 0.92]], 0.022, 0xc7c2b0, 6);                              // a rail either side of the roll-in
  m0.box(0.56, 0.38, 0.05, 0.22, 2.26, 3.66, 0x23292c, -0.25, 0, 0); m0.cyl([0.22, 1.98, 3.72], [0.22, 2.12, 3.70], 0.03, 0.03, 6, 0x23292c);
  const fit = m0.mesh(DW.mat.plain); group.add(fit); B.fit = fit;
  { const p = new DW.Mold(); p.cyl([-0.18, 0, 0], [0.18, 0, 0], 0.115, 0.115, 14, 0x6d6656); for (let i = 0; i < 8; i++) p.cyl([-0.16 + i * 0.042, 0, 0], [-0.13 + i * 0.042, 0, 0], 0.135, 0.135, 12, 0x807a68); p.box(0.02, 0.12, 0.03, 0.17, 0.1, 0, 0xb0452f); B.drum = p.mesh(DW.mat.plain); B.drum.position.set(WIN[0], 0.92, WIN[2]); group.add(B.drum); }
  const lever = new THREE.Group(); lever.position.set(WIN[0] - 0.42, 1.28, WIN[2] + 0.05); group.add(lever);

  // ---- the plotter and sounder: one screen, chart on the left, what is under her on the right
  const PW = 320, PH = 200, cv = document.createElement("canvas"); cv.width = PW; cv.height = PH; const cx = cv.getContext("2d"); B.plot = cv;
  const ptex = new THREE.CanvasTexture(cv), scr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.34), new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false })); scr.position.set(0.22, 2.262, 3.632); scr.rotation.set(0.25, Math.PI, 0, "YXZ"); group.add(scr);
  const chart = document.createElement("canvas"), CR = 900; chart.width = chart.height = 120; { const g = chart.getContext("2d"), im = g.createImageData(120, 120); for (let j = 0; j < 120; j++) for (let i = 0; i < 120; i++) { const y = DW.bedY((1 - i / 60) * CR, (1 - j / 60) * CR), k = y > 0 ? [112, 104, 66] : y > -10 ? [52, 104, 112] : y > -25 ? [34, 80, 98] : y > -45 ? [22, 58, 80] : y > -70 ? [14, 38, 60] : [5, 12, 26], q = (j * 120 + i) * 4; im.data[q] = k[0]; im.data[q + 1] = k[1]; im.data[q + 2] = k[2]; im.data[q + 3] = 255; } g.putImageData(im, 0, 0); }
  const trace = document.createElement("canvas"); trace.width = 110; trace.height = PH - 26; const tg = trace.getContext("2d"); tg.fillStyle = "#04141c"; tg.fillRect(0, 0, 110, PH);
  let plotT = 0, echo = 0; B.sound = { bed: 0, top: 0, wreck: false, big: 0 };
  function plotStep(dt) {
    plotT -= dt; if (plotT > 0) return; plotT = 0.16;
    const p = rec.pos, bed = -DW.bedY(p.x, p.z), hit = DW.ray(p.x, -0.6, p.z, 0, -1, 0, bed), top = hit < bed - 1.2 ? hit + 0.6 : bed, S = B.sound; S.bed = bed; S.top = top; S.wreck = top < bed - 1.3;
    const full = bed < 28 ? 30 : bed < 55 ? 60 : 150, H = trace.height, Yd = (d) => clamp(d / full, 0, 1) * H; tg.drawImage(trace, -1, 0); tg.fillStyle = "#04141c"; tg.fillRect(109, 0, 1, H);
    const j = (Math.random() - 0.5) * 1.5; if (S.wreck) { tg.fillStyle = "#d8842e"; tg.fillRect(109, Yd(top) + j, 1, Math.max(2, Yd(bed) - Yd(top))); } tg.fillStyle = "#c9b96a"; tg.fillRect(109, Yd(bed) + j, 1, 3); tg.fillStyle = "#4b5b3a"; tg.fillRect(109, Yd(bed) + 3 + j, 1, H);
    S.big = 0; if (DW.life) for (const a of DW.life.all) { const d = -a.p.y, r = Math.hypot(a.p.x - p.x, a.p.z - p.z); if (r > 5 + d * 0.32 + a.len * 0.4) continue; const q = a.len > 14 ? 1 : 0; if (q) S.big = Math.max(S.big, 1 - r / (12 + d * 0.32 + a.len)); tg.fillStyle = q ? "#f0573a" : a.len > 2.4 ? "#e3b14a" : "#5fae8f"; tg.fillRect(109, Yd(d) - (q ? 5 : 1), 1, q ? 11 : 3); }
    echo += 0.16; if (B.helmed && echo > (S.big > 0 ? 0.5 : 2.2)) { echo = 0; DW.snd.ping(0.5 + S.big); }
    // the chart, bow up, marks where they are known to lie
    const M = 210, R = PH / 2, k = R / M; cx.save(); cx.fillStyle = "#050c14"; cx.fillRect(0, 0, PW, PH); cx.beginPath(); cx.rect(0, 0, 204, PH); cx.clip(); cx.translate(102, PH * 0.62); cx.rotate(rec.heading); cx.scale(k, k);
    cx.imageSmoothingEnabled = false; cx.drawImage(chart, p.x - CR, p.z - CR, CR * 2, CR * 2);
    cx.lineWidth = 1 / k; cx.strokeStyle = "rgba(190,215,220,.22)"; for (const r of [50, 100, 200]) { cx.beginPath(); cx.arc(0, 0, r, 0, 6.3); cx.stroke(); }
    if (B.anchor.on) { cx.strokeStyle = "#d8d8c8"; cx.lineWidth = 1.4 / k; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(p.x - B.anchor.x, p.z - B.anchor.z); cx.stroke(); } if (B.shot.on) { cx.fillStyle = "#ff8b3a"; cx.beginPath(); cx.arc(p.x - B.shot.x, p.z - B.shot.z, 3 / k, 0, 7); cx.fill(); }
    cx.restore(); cx.save(); cx.beginPath(); cx.rect(0, 0, 204, PH); cx.clip(); cx.font = "600 11px ui-sans-serif, system-ui, sans-serif"; cx.textAlign = "center";
    const mark = (x, z, name, hex) => { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), b = Math.atan2(dx, dz) - rec.heading; let sx = 102 - Math.sin(b) * d * k, sy = PH * 0.62 - Math.cos(b) * d * k; const out = sx < 14 || sx > 190 || sy < 16 || sy > PH - 14; if (out) { const ux = -Math.sin(b), uy = -Math.cos(b), t = Math.min(ux > 0 ? 86 / ux : ux < 0 ? -86 / ux : 1e9, uy > 0 ? (PH * 0.38 - 16) / uy : uy < 0 ? -(PH * 0.62 - 18) / uy : 1e9); sx = 102 + ux * t; sy = PH * 0.62 + uy * t; } cx.strokeStyle = cx.fillStyle = hex; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(sx - 4, sy - 4); cx.lineTo(sx + 4, sy + 4); cx.moveTo(sx + 4, sy - 4); cx.lineTo(sx - 4, sy + 4); cx.stroke(); cx.fillText(name + (out ? " " + (d < 995 ? Math.round(d / 10) * 10 : "1 km") : ""), clamp(sx, 34, 170), sy - 8); };
    for (const s of DW.SITES) if (DW.game && DW.game.known[s.key]) mark(s.x, s.z, DW.game.known[s.key], DW.game.current === s.key ? "#ffcf6a" : "#c7a35a"); mark(DW.dockAt ? DW.dockAt.x : 0, DW.dockAt ? DW.dockAt.z : 30, "Dock", "#9fd0c4");
    cx.fillStyle = "#f3f1e6"; cx.beginPath(); cx.moveTo(102, PH * 0.62 - 9); cx.lineTo(107, PH * 0.62 + 6); cx.lineTo(97, PH * 0.62 + 6); cx.fill(); cx.restore();
    cx.drawImage(trace, 207, 24); cx.fillStyle = "#eaf4ee"; cx.textAlign = "left"; cx.font = "700 17px ui-sans-serif, system-ui, sans-serif"; cx.fillText(top.toFixed(top < 10 ? 1 : 0) + " m", 212, 18); ptex.needsUpdate = true;
  }

  // ---- lines ------------------------------------------------------------------------
  const rode = new DW.Rope(26, 0.022, 0xb9b39c, { sides: 5 }), down = new DW.Rope(24, 0.018, 0xd9c35a, { sides: 5 }), wire = new DW.Rope(22, 0.012, 0x7d8386, { sides: 4 });
  const bow = new V3(), sheave = new V3(); let swing = 0;
  B.anchor = { on: false, x: 0, y: 0, z: 0, scope: 0, bite: 0, drag: 0, load: 0 };
  B.shot = { on: false, x: 0, y: 0, z: 0, top: 0, hang: 5 };
  const anchorMesh = DW.toy((m) => { m.cyl([0, 0, 0], [0, 1.0, 0], 0.035, 0.03, 7, 0x8d9192); m.pipe([[-0.42, 0.24, 0], [-0.24, 0.02, 0], [0.24, 0.02, 0], [0.42, 0.24, 0]], 0.035, 0x8d9192, 7); for (const s of [-1, 1]) m.box(0.16, 0.03, 0.2, s * 0.44, 0.26, 0, 0x8d9192, 0, 0, s * 0.7); }); anchorMesh.visible = false; scene.add(anchorMesh);
  const buoy = DW.toy((m) => { const g = [[0, 0.02], [0.24, 0.12], [0.34, 0.34], [0.26, 0.56], [0.08, 0.66]]; for (let i = 0; i + 1 < g.length; i++) m.cyl([0, g[i][1], 0], [0, g[i + 1][1], 0], Math.max(0.03, g[i][0]), g[i + 1][0], 14, 0xe5672b, false); m.cyl([0, 0.64, 0], [0, 0.78, 0], 0.045, 0.045, 8, 0xe9e4d4); m.cyl([0, -0.5, 0], [0, 0.05, 0], 0.02, 0.02, 6, 0xb9b39c); }); buoy.visible = false; buoy.castShadow = false; scene.add(buoy);
  const bar = DW.toy((m) => { m.cyl([-0.75, 0, 0], [0.75, 0, 0], 0.028, 0.028, 8, 0xc9c9c0); m.pipe([[-0.7, 0, 0], [0, 0.62, 0], [0.7, 0, 0]], 0.009, 0xd9c35a, 5); m.cyl([0.42, -0.78, 0.0], [0.42, -0.16, 0.0], 0.085, 0.085, 12, 0xd9b22e); m.cyl([0.42, -0.16, 0], [0.42, -0.08, 0], 0.085, 0.035, 12, 0xd9b22e, false); m.cyl([0.42, -0.08, 0], [0.42, 0.0, 0], 0.02, 0.02, 6, 0xb9bcbc); m.pipe([[0.42, -0.06, 0], [0.55, -0.1, 0.1], [0.6, -0.35, 0.12], [0.52, -0.5, 0.12]], 0.012, 0x25282a, 5); m.lump(0.52, -0.52, 0.12, 0.04, 0.035, 0.035, 0x25282a, 2, 1); }); bar.visible = false; scene.add(bar);
  const sinker = DW.toy((m) => { m.cyl([0, 0, 0], [0, 0.26, 0], 0.17, 0.14, 10, 0x7f7d74); m.pipe([[-0.05, 0.26, 0], [0, 0.34, 0], [0.05, 0.26, 0]], 0.014, 0x8d9192, 5); }); sinker.visible = false; scene.add(sinker);
  B.bar = bar;
  B.dropAnchor = function () { const A = B.anchor; if (A.on) return; A.on = true; B.W(0, 0.9, 5.6, bow); A.x = bow.x; A.z = bow.z; A.y = bow.y; A.fall = true; A.v = 0; A.drag = 0; A.bite = 0; A.scope = Math.max(12, -DW.bedY(A.x, A.z) * 1.15 + 5); A.want = Math.max(20, Math.min(170, -DW.bedY(A.x, A.z) * 2.6 + 12)); anchorMesh.visible = true; rode.show(true); DW.snd.splash(bow, 0.6); DW.snd.clank(bow, 0.9, "air"); };
  B.weigh = function () { const A = B.anchor; if (!A.on || A.up) return; A.up = true; };
  B.dropShot = function () { const S = B.shot; if (S.on) return; B.W(-1.9, 0.6, -3, _a); S.on = true; S.x = _a.x; S.z = _a.z; S.w = _a.y; const bed = DW.bedY(S.x, S.z), h = DW.ray(S.x, -0.5, S.z, 0, -1, 0, -bed - 0.4); S.y = Math.max(bed, -0.5 - h) + 0.02; S.fall = 0.4; for (const o of [buoy, sinker, bar]) o.visible = true; down.show(true); DW.snd.splash(_a, 0.7); };
  B.liftShot = function () { const S = B.shot; if (!S.on) return; S.on = false; for (const o of [buoy, sinker, bar]) o.visible = false; down.show(false); };
  // a point on the shot line at height y
  B.linePoint = function (y, out) { const S = B.shot; if (!S.on) return null; const t = c01((-0.4 - y) / Math.max(0.1, -0.4 - S.y)); DW.current(S.x, y * 0.5, S.z, _cu); const s = 4 * t * (1 - t) * Math.min(5, -S.y * 0.35); return (out || new V3()).set(S.x + _cu.x * s * 3, y, S.z + _cu.z * s * 3); };

  function tackle(dt) {
    const A = B.anchor, W = DW.sky; B.W(0, 1.0, 5.75, bow); let fx = 0, fz = 0; A.load = 0;
    // the wind on her side, and on her bow when she lies to it
    const aw = 0.0021 * W.wind * W.wind, bside = Math.abs(Math.sin(Math.atan2(W.windX, W.windZ) - rec.heading)), wf = aw * (0.45 + 0.55 * bside); rec._impVx = (rec._impVx || 0) + W.windX * wf * dt; rec._impVz = (rec._impVz || 0) + W.windZ * wf * dt;
    if (A.on) {
      const bed = DW.bedY(A.x, A.z);
      if (A.fall) { A.v = Math.min(3.4, A.v + 6 * dt); A.y -= A.v * dt; if (A.y <= bed + 0.05) { A.y = bed + 0.05; A.fall = false; DW.silt(A.x, A.y, A.z, 1.2); DW.snd.thud(A, 0.5); } }
      else if (A.up) { A.scope = Math.max(0, A.scope - 2.6 * dt); if (Math.random() < dt * 3) DW.snd.clank(bow, 0.16, "air"); }
      else if (A.scope < A.want) A.scope = Math.min(A.want, A.scope + 1.6 * dt * (0.25 + W.wind * 0.12));      // she falls back and the rode runs out after her
      const dx = A.x - bow.x, dz = A.z - bow.z, h = Math.max(0.5, bow.y - A.y), d = Math.hypot(dx, dz), S = A.scope, flat = Math.sqrt(Math.max(0, S * S - h * h));
      if (!A.fall && (d > flat * 0.82 || A.up)) {
        const over = Math.max(0, d - flat * 0.82), pull = Math.min(3.2, 0.10 * over + 0.02 * over * over); const strain = pull + 0.0022 * W.wind * W.wind * (0.4 + 0.6 * bside); A.load = strain; const ux = dx / (d || 1), uz = dz / (d || 1);
        // sand holds with the rode lying along it; rock gives nothing until a fluke finds a crack
        const scope = S / h, soft = 0.62 + 0.38 * DW.noise(A.x / 17, A.z / 17, 31), hold = 1.15 * clamp((scope - 1) / 2.6, 0.06, 1) * soft * (0.35 + 0.65 * A.bite);
        if (strain > hold && !A.up) { const slip = Math.min(1.4, (strain - hold) * 2.2); A.x -= ux * slip * dt; A.z -= uz * slip * dt; A.y = DW.bedY(A.x, A.z) + 0.05; A.bite = Math.max(0, A.bite - dt * 0.25); A.drag = Math.min(1, A.drag + dt * 0.5); if (Math.random() < dt * 5) { DW.puff(A.x, A.y + 0.2, A.z, { size: 0.5, grow: 0.4, life: 5, alpha: 0.35, vy: 0.2 }); DW.snd.groan(bow, 0.12); } fx = ux * hold; fz = uz * hold; }
        else { A.bite = Math.min(1, A.bite + dt * 0.12 * (pull > 0.02 ? 1 : 0.2)); A.drag = Math.max(0, A.drag - dt * 0.12); fx = ux * pull; fz = uz * pull; }
        if (A.up) { fx = ux * 0.35; fz = uz * 0.35; }
        rec._impVx += fx * dt; rec._impVz += fz * dt; const rx = bow.x - rec.pos.x, rz = bow.z - rec.pos.z; rec._impYaw = (rec._impYaw || 0) + clamp((rz * fx - rx * fz) / 12, -0.5, 0.5) * dt;
        const rel = ((rec.vx || 0) * ux + (rec.vz || 0) * uz); if (rel < 0) { rec._impVx -= ux * rel * 0.8 * dt; rec._impVz -= uz * rel * 0.8 * dt; }
        // the tide carries the hull bodily, and what stops that is the rode, not the hull's own drag
        if (!A.up && over > 0) { const k = Math.min(1.3, 0.28 * over) * (A.drag > 0.1 ? 0.35 : 1) * dt; rec.pos.x += ux * k; rec.pos.z += uz * k; }
        // and swings her head up to it, sheering a little from side to side in a breeze
        if (!B.helmed && !A.up) { swing += dt; rec.heading += clamp(wrap(Math.atan2(ux, uz) + 0.2 * c01(W.wind / 16) * Math.sin(swing * 0.23) - rec.heading), -0.6, 0.6) * (0.05 + 0.10 * c01(strain)) * dt; }
      } else A.drag = Math.max(0, A.drag - dt * 0.12);
      if (A.up && A.scope < h * 1.02) { A.y += 2.2 * dt; A.x += (bow.x - A.x) * ez(1.2, dt); A.z += (bow.z - A.z) * ez(1.2, dt); if (A.y > bow.y - 0.7) { A.on = A.up = false; anchorMesh.visible = false; rode.show(false); DW.snd.clank(bow, 0.8, "air"); } }
      anchorMesh.position.set(A.x, A.y, A.z); anchorMesh.rotation.set(A.fall || A.up && A.scope < h ? 0 : 1.2, Math.atan2(bow.x - A.x, bow.z - A.z), 0, "YXZ");
      const lie = c01((S - Math.hypot(d, h)) / 12), bd = (x, z) => DW.bedY(x, z) + 0.04; rode.set((t, o) => { const e = 1 - t, k = lie > 0.02 ? c01((t - lie * 0.55) / (1 - lie * 0.55)) : t; o.x = lerp(A.x, bow.x, t); o.z = lerp(A.z, bow.z, t); o.y = Math.max(bd(o.x, o.z), lerp(A.y + 0.4 * e, bow.y, Math.pow(k, 1 + 1.4 * lie))); }); rode.draw();
    }
    const S = B.shot; if (S.on) {
      const y = DW.surfY(S.x, S.z); if (S.fall != null) { S.w -= 3.2 * dt; if (S.w <= S.y) { S.w = S.y; S.fall = null; DW.silt(S.x, S.y, S.z, 0.9); DW.snd.clank(S, 0.4); } } sinker.position.set(S.x, S.w, S.z); buoy.position.set(S.x, y - 0.22, S.z); buoy.rotation.set((DW.surfY(S.x, S.z + 0.5) - DW.surfY(S.x, S.z - 0.5)) * 0.6, 0, (DW.surfY(S.x - 0.5, S.z) - DW.surfY(S.x + 0.5, S.z)) * 0.6); S.top = y;
      const hy = Math.max(S.y + 1.2, -S.hang); B.linePoint(hy, bar.position); if (S.w > hy) bar.position.y = S.w; bar.rotation.y = 0.4;
      down.set((t, o) => { const yy = lerp(S.w, y - 0.2, t); if (S.fall != null) { o.x = S.x; o.z = S.z; o.y = yy; } else { B.linePoint(yy, _d); o.x = _d.x; o.y = yy; o.z = _d.z; } }); down.draw();
    }
  }

  /* ---- THE WINCH: a wire over the stern frame. Its hook is lowered, taken in the
     hand and dragged to what it is to lift; the wire only ever pulls. ---------- */
  const N = B.winch = { state: "in", len: 1.0, hook: new V3(), v: new V3(), item: null, want: 0, max: 420, held: false, strain: 0, speed: 0, crew: false, path: [], snag: 0 };
  const hookMesh = DW.toy((m) => { m.lump(0, 0.17, 0, 0.09, 0.12, 0.09, 0xd0a22c, 3, 1); m.pipe([[0, 0.06, 0], [0, -0.05, 0], [0.06, -0.14, 0], [0.13, -0.10, 0], [0.13, -0.02, 0]], 0.022, 0x9aa0a0, 7); m.cyl([0, 0.26, 0], [0, 0.34, 0], 0.02, 0.02, 6, 0x9aa0a0); }); scene.add(hookMesh); B.hookMesh = hookMesh;
  const steel = DW.snd; let whir = null, lastStrain = 0, seeT = 0; const seen = new V3(), reachW = [];
  /* THE WIRE GOES ROUND CORNERS. Taken into a ship it is led by the way you
     swam in with it, and what it hauls comes out by that way. */
  const lead = () => (N.path.length ? N.path[N.path.length - 1] : sheave), run = () => { let l = 0, q = sheave; for (const c of N.path) { l += q.distanceTo(c); q = c; } return l; };
  function leadStep(tip, dt, laying) { const a = lead(), P = N.path; if (P.length && tip.distanceTo(a) < 0.55 && !laying) { P.pop(); return; } seeT -= dt; if (seeT > 0) return; seeT = 0.09; if (!DW.sees(a, tip)) { if (laying && P.length < 20 && seen.lengthSq() > 0 && seen.distanceToSquared(a) > 0.09 && DW.sees(a, seen)) P.push(seen.clone()); } else { seen.copy(tip); if (P.length) { const b = P.length > 1 ? P[P.length - 2] : sheave; if (DW.sees(b, tip)) P.pop(); } } }
  B.lower = function (depth) { if (N.state === "in" || N.state === "up") { N.state = "down"; N.want = Math.min(130, depth); } };
  B.heave = function () { if (N.state === "in" || N.state === "up") return; N.state = "up"; N.held = false; };
  const itemTop = (it, out) => out.set(it.p.x, it.p.y + it.low * 0.9 + (it.bag ? 0.25 : 0), it.p.z);
  function winchStep(dt) {
    B.W(SHEAVE[0], SHEAVE[1] - 0.12, SHEAVE[2], sheave); N.speed = 0; const it = N.item, H = N.hook, me = DW.me;
    if (N.state === "in") { N.len = 1.0; N.path.length = 0; seen.set(0, 0, 0); }
    const hands = N.crew;                                             // the drum turns only with somebody on the lever
    if (N.state === "down" && hands && !N.held) { if (N.len < N.want && N.len - H.distanceTo(sheave) < 4) { N.speed = 1.5; N.len += 1.5 * dt; } else N.state = "on"; }
    if (N.held && me) { leadStep(me.p, dt, true); const d = H.distanceTo(lead()) + run() + 1.5; if (d > N.len) { N.speed = 1.2; N.len += Math.min(3.2 * dt, d - N.len); } }
    if (N.state === "up" && hands) { const w = it ? DW.netWeight(it) : 8, over = w / N.max; N.speed = it ? -Math.max(0.12, 0.95 * (1 - 0.6 * over)) : -2.2; if (it && over > 1 && !it.lifted) { N.speed = 0; N.stall = (N.stall || 0) + dt; } else { N.stall = 0; N.len = Math.max(0.55, N.len + N.speed * dt); } }
    // the hook itself, or what hangs on it
    if (it) { itemTop(it, _a); leadStep(_a, dt, false); const T = lead(), d = Math.max(0.05, _a.distanceTo(T)); let over = d + run() - N.len; N.strain = 0; if (it.lifted && over > -0.06) N.strain = Math.min(1.2, DW.netWeight(it) / N.max); if (over > 0.8) { N.len += over - 0.8; over = 0.8; N.snag += dt; if (N.snag > 0.5) { N.strain = 1.3; if (DW.jobs) DW.jobs.rumble(_a, 0.5 * dt); } } else N.snag = 0; if (over > 0) { N.strain = Math.max(N.strain, Math.min(1.6, DW.netWeight(it) / N.max * c01(over * 6))); const ux = (T.x - _a.x) / d, uy = (T.y - _a.y) / d, uz = (T.z - _a.z) / d, vn = it.v.x * ux + it.v.y * uy + it.v.z * uz; if (DW.netWeight(it) < N.max * 1.05 || it.lifted) { it.wake = true; const st = Math.min(over * 0.8, 1.6 * dt); it.p.x += ux * st; it.p.y += uy * st; it.p.z += uz * st; if (vn < 0) { it.v.x -= ux * vn; it.v.y -= uy * vn; it.v.z -= uz * vn; } const pull = Math.min(1.2, -N.speed); if (pull > 0 && vn < pull) { it.v.x += ux * (pull - Math.max(0, vn)) * 0.5; it.v.y += uy * (pull - Math.max(0, vn)) * 0.5; it.v.z += uz * (pull - Math.max(0, vn)) * 0.5; } } } H.copy(_a); H.y += 0.18; if (N.strain > 0.3) CBZ.hullHeelImpulse && CBZ.hullHeelImpulse(rec, N.strain * dt * 6, { x: 0, z: -1, from: "winch", dur: dt }); if (it.state === "lost" || it.state === "gone") { N.item = null; N.state = N.state === "up" ? "up" : "on"; } }
    else if (N.held && me) { me.handPoint(H); }
    else {
      const wet = H.y < DW.surfY(H.x, H.z), dr = Math.exp(-(wet ? 2.2 : 0.5) * dt); N.v.y -= (wet ? 7.6 : 9.8) * dt; N.v.multiplyScalar(dr); if (wet) { DW.current(H.x, H.y, H.z, _cu); H.x += _cu.x * dt * 0.7; H.z += _cu.z * dt * 0.7; } H.addScaledVector(N.v, dt);
      const f = DW.bedY(H.x, H.z) + 0.16; if (H.y < f) { H.y = f; N.v.set(0, 0, 0); } if (DW.push(H, 0.12)) N.v.multiplyScalar(0.5);
      const dx = H.x - sheave.x, dy = H.y - sheave.y, dz = H.z - sheave.z, d = Math.hypot(dx, dy, dz); if (d > N.len) { const k = N.len / d; H.set(sheave.x + dx * k, sheave.y + dy * k, sheave.z + dz * k); const vn = (N.v.x * dx + N.v.y * dy + N.v.z * dz) / (d * d); if (vn > 0) { N.v.x -= dx * vn; N.v.y -= dy * vn; N.v.z -= dz * vn; } }
      if (N.state === "up") { if (N.path.length) { leadStep(H, dt, false); N.lost = (N.lost || 0) + dt; if (N.lost > 6) { N.path.length = 0; N.lost = 0; } } } if (N.state === "up" && N.len < 1.05) { N.state = "in"; if (!N.quiet) DW.snd.clank(sheave, 0.4, "air"); }
    }
    // aboard: hung under the frame, swung in over the gate, set down
    if (it && N.state === "up" && N.len < 1.4 && it.p.y > DW.surfY(it.p.x, it.p.z) - 0.5) B.land(it);
    B.drum.rotation.x += N.speed * dt / 0.12; lever.rotation.x += ((N.speed > 0 ? 0.5 : N.speed < 0 ? -0.5 : 0) - lever.rotation.x) * ez(8, dt);
    if (steel.on) { if (!whir) whir = steel.held({ bus: "air", f: 420, q: 3 }); if (whir) whir.set(300 + 180 * Math.abs(N.speed) - 90 * N.strain, N.speed ? 0.05 + 0.06 * N.strain : 0); } if (N.strain > 0.75 && lastStrain <= 0.75) steel.groan(sheave, 0.5); lastStrain = N.strain;
    hookMesh.position.copy(H); hookMesh.visible = true; const tight = it && N.strain > 0.02, all = run() + H.distanceTo(lead()), slack = Math.max(0, N.len - all); wire.show(true); reachW.length = 0; { let q = sheave, l = 0; for (const c of N.path) { const d = q.distanceTo(c); reachW.push(q, c, l, d); l += d; q = c; } reachW.push(q, H, l, q.distanceTo(H)); } let i = 0;
    wire.set((t, o) => { const u = t * all; while (i + 4 < reachW.length && u > reachW[i + 2] + reachW[i + 3]) i += 4; const A = reachW[i], D = reachW[i + 1], d = reachW[i + 3] || 1e-3, f = c01((u - reachW[i + 2]) / d), g9 = 4 * f * (1 - f) * Math.min(4, Math.sqrt(slack * d) * 0.35), end = i + 4 >= reachW.length ? 0.32 * f : 0; o.x = lerp(A.x, D.x, f); o.z = lerp(A.z, D.z, f); o.y = lerp(A.y, D.y, f) + end - (tight ? 0 : g9); if (!tight && f > 0 && f < 1) o.y = Math.max(o.y, DW.bedY(o.x, o.z) + 0.03); }); wire.draw();
    if (tight && !it.lifted) { hookMesh.rotation.z = Math.sin(performance.now() * 0.05) * 0.03; }
  }
  const SLOTS = [[-0.52, -4.35], [-0.52, -3.1], [-0.52, -1.85], [-0.52, -0.6], [0.55, -3.7], [0.55, -2.2]];
  // an empty place on the boards, or on top of the lowest stack
  const stackY = (k) => { let h = 0; for (const c of B.cargo) if (!c.small && c.slot === k) h += c.low * 2; return h; };
  B.land = function (it, still) { let i = 0; for (let k = 1; k < SLOTS.length; k++) if (stackY(k) < stackY(i) - 0.01) i = k; it.up = stackY(i); it.small = false; N.item = null; N.state = "in"; N.quiet = true; it.hook = false; it.state = "deck"; it.slot = i; B.cargo.push(it); it.swing = 0; it.from = B.L(it.p, new V3()); scene.remove(it.mesh); group.add(it.mesh); if (!still) DW.snd.splash(it.p, 0.4); for (let k = still ? 14 : 0; k < 14; k++) DW.puff(it.p.x + (Math.random() - 0.5), it.p.y - 0.3, it.p.z + (Math.random() - 0.5), { air: true, size: 0.1, life: 0.6, alpha: 0.4, gravity: 9, hex: 0xcfe2e6, vy: -0.5 }); if (DW.onAboard) DW.onAboard(it); };
  // a small thing handed over the side
  B.stow = function (it) { it.state = "deck"; it.small = true; B.cargo.push(it); it.swing = 0; const n = B.cargo.filter((c) => c.small).length - 1; it.at = [n % 2 ? 0.86 : -0.9, -0.3 - (n % 7) * 0.62]; scene.remove(it.mesh); it.from = B.L(it.p, new V3()); group.add(it.mesh); if (DW.onAboard) DW.onAboard(it); };
  function cargoStep(dt) {
    for (const it of B.cargo) {
      const s = it.small ? it.at : SLOTS[it.slot], y = 0.6 + it.low + (it.small ? 0 : it.up); if (it.swing < 1) { const was = it.swing; it.swing = Math.min(1, it.swing + dt / (it.small ? 1.5 : 3.4)); const k = sm(it.small ? 0.22 : 0, it.small ? 0.8 : 0.62, it.swing), d = sm(0.55, 1, it.swing), hi = Math.max(it.from.y, it.small ? 1.35 : 1.5), up = sm(0, it.small ? 0.35 : 0.2, it.swing), sway = Math.sin(it.swing * 14) * 0.10 * (1 - it.swing); it.mesh.position.set(lerp(it.from.x, s[0], k) + sway, lerp(lerp(it.from.y, hi, up), y, d) + (it.small ? 0 : 0.5 * Math.sin(k * 3.14)), lerp(it.from.z, s[1], k)); it.mesh.rotation.set(0, lerp(it.mesh.rotation.y, it.small ? s[1] * 2 : 0.2, 0.05), sway * 0.6); if (was < 1 && it.swing >= 1) { B.W(s[0], y, s[1], _a); DW.snd.thud(_a, Math.min(1, 0.25 + it.kg / 400), "air"); if (it.kg > 60 && CBZ.hullHeelImpulse) CBZ.hullHeelImpulse(rec, it.kg * 0.02, { x: s[0], z: 0, from: "cargo", dur: 0.3 }); } }
      B.W(it.mesh.position.x, it.mesh.position.y, it.mesh.position.z, it.p);
    }
  }

  // ---- what a hit does to her -----------------------------------------------------
  B.hit = function (k, from) {
    if (B.sunk) return; B.hull = Math.max(0, B.hull - k); if (B.hull < 0.75) B.leak = Math.max(B.leak, (0.75 - B.hull) * 0.022 + k * 0.012);
    DW.snd.thud(rec.pos, 1, "air"); DW.snd.thud(rec.pos, 1); DW.snd.groan(rec.pos, 0.6); if (CBZ.hullHeelImpulse) { B.L(from || rec.pos, _a); CBZ.hullHeelImpulse(rec, 26 * k + 5, { x: -Math.sign(_a.x || 1), z: 0, from: "ram", dur: 0.35 }); }
    if (CBZ.micro.shake) CBZ.micro.shake(0.25 + k); B.jolt = 1; if (DW.mate) DW.mate.jolt(k);
  };
  B.pump = function (dt) { B.water = Math.max(0, B.water - 0.055 * dt); B.pumping = 0.3; };
  function hullStep(dt) {
    B.water = c01(B.water + B.leak * dt + 0.0016 * Math.max(0, DW.sky.squall - 0.5) * dt); if (B.water >= 1 && !B.sunk) { B.sunk = true; if (CBZ.hullSwampAdd) CBZ.hullSwampAdd(rec, 1e4); if (DW.game) DW.game.over("sunk"); }
    B.pumping = Math.max(0, (B.pumping || 0) - dt); if (B.pumping > 0) { B.W(1.9, 0.6, 0.95, _a); if (Math.random() < dt * 30) DW.puff(_a.x, _a.y, _a.z, { air: true, size: 0.08, life: 0.7, alpha: 0.4, gravity: 9, hex: 0xb9c9c9, vx: Math.cos(rec.heading) * 1.4, vz: -Math.sin(rec.heading) * 1.4 }); }
  }

  // ---- under way --------------------------------------------------------------------
  const K = { w: false, a: false, s: false, d: false, control: false }; let duty = 0, eng = null, wash = 0;
  B.place = function (x, z, h) { rec.pos.set(x, 0, z); rec.heading = h; rec.v = rec.vx = rec.vz = rec._yawRate = rec._steerInput = 0; group.position.set(x, 0, z); group.rotation.set(0, h, 0, "YXZ"); group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert(); };
  B.step = function (dt) {
    const thr = B.helmed || B.mateHelm ? B.throttle : 0; duty += Math.abs(thr); const on = duty >= 1; if (on) duty -= 1; if (Math.abs(thr) < 0.04) duty = 0;
    K.w = on && thr > 0; K.s = on && thr < 0; K.a = B.steer < -0.12; K.d = B.steer > 0.12; const was = CBZ.keys; CBZ.keys = K; B.ahead += (Math.abs(thr) - B.ahead) * ez(2, dt);
    tackle(dt); if (B.moor) { rec._impVx = rec._impVz = rec._impYaw = 0; rec.v = rec.vx = rec.vz = rec._yawRate = 0; const M = B.moor; const dx = M.x - rec.pos.x, dz = M.z - rec.pos.z, d = Math.hypot(dx, dz), k = d > 1e-3 ? Math.min(1, Math.min(1.5, 0.2 + 0.7 * d) * dt / d) : 0; rec.pos.x += dx * k; rec.pos.z += dz * k; rec.heading += clamp(wrap(M.h - rec.heading), -0.7, 0.7) * ez(0.9, dt); }
    CBZ.marineHelm(rec, dt); CBZ.keys = was; if (!B.moor && DW.dock) DW.dock.fend(dt); const st = CBZ.hullSeakeep(rec, dt); if (st) { group.position.set(rec.pos.x, st.Y - 0.45 * B.water, rec.pos.z); group.rotation.set(-st.th, rec.heading, st.phi, "YXZ"); }
    group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
    // aground: she takes it on the keel
    const dep = -DW.bedY(rec.pos.x, rec.pos.z); if (dep < 0.95 && Math.abs(rec.v) > 1.2 && !B.moor) { if (!(B.ground > 0)) { B.hit(0.06 + 0.02 * Math.abs(rec.v)); B.ground = 2; } rec.v *= 0.9; rec.vx *= 0.9; rec.vz *= 0.9; } B.ground = Math.max(0, (B.ground || 0) - dt);
    hullStep(dt); winchStep(dt); cargoStep(dt); plotStep(dt);
    // what the hull does to the water it goes through
    const sp = Math.abs(rec.v); wash -= dt * (0.4 + sp); if (B.ahead > 0.1 && wash < 0) { wash = 0.5; B.W((Math.random() - 0.5) * 1.6, 0.05, -7.2, _a); DW.puff(_a.x, DW.surfY(_a.x, _a.z) + 0.05, _a.z, { air: true, size: 0.4 + sp * 0.05, grow: 0.9, life: 1.8, alpha: 0.28, hex: 0xdfeceb, drag: 1 }); DW.bubbles(_a.x, -0.7, _a.z, 3, 0.01, 0.8); }
    if (DW.snd.on) { if (!eng) eng = [DW.snd.held({ bus: "air", f: 95, q: 1.6, type: "lowpass" }), DW.snd.held({ bus: "wet", f: 140, q: 2.2 })]; const e = CBZ.camera.position, v = DW.snd.near(Math.hypot(e.x - rec.pos.x, e.y, e.z - rec.pos.z), 170); if (eng[0]) { const idle = B.engine !== false && (B.helmed || B.mateHelm || B.ahead > 0.03) ? 1 : 0.0; eng[0].set(75 + 130 * B.ahead, v * idle * (0.16 + 0.28 * B.ahead)); eng[1].set(110 + 160 * B.ahead, v * idle * (0.10 + 0.4 * B.ahead)); } }
  };
  B.reset = function () { B.hull = 1; B.water = B.leak = 0; B.sunk = false; for (const it of B.cargo) group.remove(it.mesh); B.cargo.length = 0; B.liftShot(); B.anchor.on = B.anchor.up = B.anchor.fall = false; anchorMesh.visible = false; rode.show(false); N.item = null; N.state = "in"; N.len = 1; N.held = false; N.path.length = 0; N.quiet = false; rec._stab = null; B.moor = null; B.throttle = B.steer = 0; };
  // lie to an anchor already set, as if she had been here an hour
  B.lieTo = function (x, z) { const W = DW.sky, d = -DW.bedY(x, z), s = Math.max(20, d * 2.6 + 12), r = Math.sqrt(s * s - d * d) * 0.84 + 5; B.place(x, z, Math.atan2(-W.windX, -W.windZ)); const A = B.anchor; A.on = true; A.fall = A.up = false; A.x = x - W.windX * r; A.z = z - W.windZ * r; A.y = DW.bedY(A.x, A.z) + 0.05; A.scope = A.want = s; A.bite = 1; A.drag = 0; anchorMesh.visible = true; rode.show(true); };
});
