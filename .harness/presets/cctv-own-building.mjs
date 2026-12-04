/* SECURITY ROOMS WATCH THEIR OWN BUILDING; CAMERAS WHERE REAL ONES GO
   Before/after for Gang City's CCTV (src/city/cctv.js).

   BEFORE: every security-room monitor showed a random city street camera
   (shop fronts, lamp posts, a pole on the airport apron), and the cameras
   pointed straight out from wherever they were bolted.
   AFTER: a building with a control room, a security desk or a guarded trade
   has its own cameras (front entrance from the corner, the entrance from
   inside, the hall from a back corner, the teller line and vault door in a
   bank, the control room itself, the rear and the side), and its monitors
   show those. Street cameras sit at junctions looking into them; the airport
   cameras are on the terminal watching the stands and the kerb.

   Run: ba --preset cctv-own-building --before http://127.0.0.1:<port>/
   where <port> serves a checkout of the previous cctv.js. */

const subjects = [
  { id: "bank-room", shot: "bank-room", label: "Meridian Trust — floor 1 security room",
    focus: "The monitor wall upstairs in the bank. BEFORE: six city street cameras. AFTER: six of the bank's own cameras." },
  { id: "bank-feeds", shot: "bank-feeds", label: "Meridian Trust — the six monitors, full size",
    focus: "Exactly what each of the six wall monitors is showing, rendered large with the camera's name." },
  { id: "tower-room", shot: "tower-room", label: "The Apex Penthouse tower — security room",
    focus: "The tower's control room. BEFORE: random city cameras. AFTER: its own entrance, lobby, rear, side and this room." },
  { id: "bank-front", shot: "bank-front", label: "Meridian Trust — front of the building",
    focus: "Where the outside cameras are. AFTER: on the facade near the corner, panned along the wall at the doors." },
  { id: "bank-hall", shot: "bank-hall", label: "Meridian Trust — banking hall",
    focus: "Inside the front doors. AFTER: a ceiling dome over the entrance and a corner camera across the hall." },
  { id: "street-cam", shot: "street-cam", label: "Street camera",
    focus: "BEFORE: a random lamp post, aimed at the middle of the city. AFTER: the lamp at a junction corner, aimed into the junction." },
  { id: "airport-cam", shot: "airport-cam", label: "Airport camera",
    focus: "BEFORE: a pole standing on the apron. AFTER: on the terminal facade, watching a jet-bridge stand." },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  let S = window.__ownSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return false;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    await wait(45000);                                    // the world finishes building on the live loop
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.42);
    for (let i = 0; i < 20; i++) CBZ.stepSim(1 / 30);
    const overlay = document.createElement("div");
    overlay.id = "__ownOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    document.body.appendChild(overlay);
    S = window.__ownSeq = { overlay };
  }
  // put the real draw call back (the previous stage held the canvas)
  if (!S.realRender) S.realRender = CBZ.renderer.render;
  CBZ.renderer.render = S.realRender;
  const canvas = CBZ.renderer.domElement;
  for (const el of Array.from(document.body.children)) {
    if (el === canvas || (el.contains && el.contains(canvas)) || el.id === "__ownOverlay") continue;
    el.style.visibility = "hidden";
  }
  if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;
  const A = CBZ.city.arena;
  const before = input.side === "before";
  const shot = input.subject.shot;
  const lots = A.lots || [];
  const shopLots = A.shopLots || lots;
  const W = canvas.width || 1180, H = canvas.height || 700;
  const near = (list) => { list.sort((a, b) => Math.hypot(a.cx, a.cz + 700) - Math.hypot(b.cx, b.cz + 700)); return list[0] || null; };
  const bankLot = near(shopLots.filter((l) => l && l.building && (l.kind === "bank" || (l.building.shop && l.building.shop.kind === "bank"))));
  const towerLot = near(lots.filter((l) => l && l.building && l.kind === "office" && (l.building.storeys || 0) >= 4 && l.building.localDoor));
  const frame = (b) => {
    const ld = b.localDoor || { x: 0, z: (b.d || 14) / 2, nx: 0, nz: -1 };
    const inx = ld.nx || 0, inz = ld.nz != null ? ld.nz : -1;
    return { ld, inx, inz, tx: -inz, tz: inx, halfIn: (Math.abs(inx) > 0.5 ? b.w : b.d) / 2, halfTan: (Math.abs(inx) > 0.5 ? b.d : b.w) / 2 };
  };
  const look = (cx, cy, cz, tx, ty, tz, fov) => {
    const cam = new THREE.PerspectiveCamera(fov || 55, W / H, 0.15, 2400);
    cam.position.set(cx, cy, cz); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(true);
    return cam;
  };
  const settleAt = (x, y, z) => {
    CBZ.player.pos.set(x, y, z);
    for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 30);
    if (CBZ.player.group) CBZ.player.group.visible = false;   // the sim shows the body again
  };
  // the cameras a security room in building b is showing, by side
  const wallCams = (b) => {
    if (CBZ.cctvSiteCams) {
      const c = CBZ.cctvSiteCams(b);
      if (c.length) return c.slice(0, 6);
    }
    const L = CBZ.cctvCameras || [], N = L.length, out = [];
    const stride = N >= 6 ? Math.max(1, Math.floor(N / 6)) : 1;
    for (let ch = 0; ch < 6 && N; ch++) out.push(L[(ch * stride) % N]);
    return out;
  };
  let cam = null, labels = [], err = null;
  // Stand in front of the building's upstairs monitor wall, found from the
  // monitors the room registered (both builds register the same ones).
  const roomShot = (cx0, cz0, reach, hw, hd) => {
    // this building's monitors only (a neighbour's desk terminals are close by)
    const all = (CBZ.cctvScreens || []).filter((s) => s.y > 3 && (hw
      ? (Math.abs(s.x - cx0) < hw && Math.abs(s.z - cz0) < hd)
      : Math.hypot(s.x - cx0, s.z - cz0) < reach));
    if (!all.length) { err = "no monitors found"; return; }
    const byFloor = new Map();
    for (const s of all) { const k = Math.round(s.y / 2.5); byFloor.set(k, (byFloor.get(k) || []).concat([s])); }
    let wall = null;
    const bigN = (g) => g.filter((s) => s.w >= 0.6).length;
    for (const g of byFloor.values()) if (!wall || bigN(g) > bigN(wall) || (bigN(g) === bigN(wall) && g.length > wall.length)) wall = g;
    // the six big ones are the wall; the console screens are smaller
    const big = wall.filter((s) => s.w >= 0.6);
    const W6 = big.length >= 4 ? big : wall;
    const c = W6.reduce((a, s) => ({ x: a.x + s.x / W6.length, y: a.y + s.y / W6.length, z: a.z + s.z / W6.length }), { x: 0, y: 0, z: 0 });
    const nx = W6[0].nx, nz = W6[0].nz;
    const px = c.x + nx * 4.4 - nz * 0.9, pz = c.z + nz * 4.4 + nx * 0.9;
    settleAt(px, c.y - 1.6, pz);
    cam = look(px, c.y + 0.35, pz, c.x, c.y - 0.05, c.z, 60);
    if (CBZ.cctvRenderNow) CBZ.cctvRenderNow({ pos: { x: px, y: c.y + 0.35, z: pz } });
  };
  if (shot === "bank-room") {
    if (!bankLot) err = "no bank";
    else {
      const b = bankLot.building;
      roomShot(b.ox != null ? b.ox : bankLot.cx, b.oz != null ? b.oz : bankLot.cz, 0,
        (b.w || bankLot.w || 20) / 2 + 0.5, (b.d || bankLot.d || 20) / 2 + 0.5);
    }
  }
  else if (shot === "tower-room") {
    const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const ml = mt && mt.lot;
    if (ml) roomShot(ml.cx, ml.cz, 30); else if (towerLot) roomShot(towerLot.cx, towerLot.cz, 26); else err = "no tower";
  }
  else if (shot === "bank-front" || shot === "bank-hall") {
    if (!bankLot) err = "no bank";
    else {
      const b = bankLot.building, F = frame(b);
      const dx = b.ox + F.ld.x, dz = b.oz + F.ld.z;
      if (shot === "bank-front") {
        const cx = dx - F.inx * 13 + F.tx * 3, cz = dz - F.inz * 13 + F.tz * 3;
        settleAt(cx, 0.2, cz);
        cam = look(cx, 2.0, cz, dx, 3.0, dz, 62);
      } else {
        const cx = dx + F.inx * 1.2 + F.tx * 1.0, cz = dz + F.inz * 1.2 + F.tz * 1.0;
        settleAt(cx, 0.2, cz);
        cam = look(cx, 1.7, cz, dx + F.inx * 8, 2.6, dz + F.inz * 8, 74);
      }
    }
  } else if (shot === "street-cam" || shot === "airport-cam") {
    const kind = shot === "street-cam" ? "street" : "terminal";
    const k = (CBZ.cctvCameras || []).find((c) => c && c.kind === kind);
    if (!k) err = "no " + kind + " camera";
    else {
      const p = k.pos;
      const fx = Math.sin(k.aimYaw), fz = Math.cos(k.aimYaw);
      // stand out in front of the camera, a little to one side, and look up
      // at it: the head and what it is pointed at are both in frame
      const out = kind === "street" ? 7 : 9, side = kind === "street" ? 3 : 4;
      const cx = p.x + fx * out + fz * side, cz = p.z + fz * out - fx * side;
      const gy = (CBZ.cityGroundHeightAt && CBZ.cityGroundHeightAt(cx, cz)) || 0;
      settleAt(cx, gy + 0.2, cz);
      cam = look(cx, gy + 1.8, cz, p.x, p.y - 0.4, p.z, 52);
      labels.push(k.name || kind);
    }
  } else if (shot === "bank-feeds") {
    if (!bankLot) err = "no bank";
    else {
      const b = bankLot.building;
      const list = wallCams(b);
      const r = CBZ.renderer;
      r.setScissorTest(true);
      r.setClearColor(0x000000, 1);
      r.clear();
      const tw = Math.floor(W / 3), th = Math.floor(H / 2);
      for (let i = 0; i < 6; i++) {
        const k = list[i];
        const col = i % 3, row = Math.floor(i / 3);
        const vx = col * tw, vy = H - (row + 1) * th;
        r.setViewport(vx + 2, vy + 2, tw - 4, th - 4);
        r.setScissor(vx + 2, vy + 2, tw - 4, th - 4);
        if (!k || !k.pos) continue;
        const p = k.pos, cp = Math.cos(k.aimPitch || 0), sp = Math.sin(k.aimPitch || 0);
        settleAt(p.x, Math.max(0.2, p.y - 2.6), p.z);
        const c = new THREE.PerspectiveCamera(k.fov || 64, (tw - 4) / (th - 4), 0.15, 600);
        c.position.set(p.x, p.y, p.z);
        c.lookAt(p.x + Math.sin(k.aimYaw || 0) * cp, p.y + sp, p.z + Math.cos(k.aimYaw || 0) * cp);
        c.updateMatrixWorld(true);
        const root = CBZ.scene.getObjectByName("cctv-cams"); if (root) root.visible = false;
        r.render(CBZ.scene, c);
        if (root) root.visible = true;
        labels.push({ i, text: (k.name || k.kind || "camera") });
      }
      r.setScissorTest(false);
      r.setViewport(0, 0, W, H);
      r.render = function () {};          // hold the grid (see the trap below)
    }
  }
  // HARNESS TRAP: with requestAnimationFrame stubbed out, the game still draws
  // from a timer loop with ITS own camera (inside the bank on floor 1 it moved
  // the camera 4 m and redrew before the screenshot), and that frame is what
  // gets photographed. Draw ours last, then hold the canvas until the next
  // stage puts the real render back.
  if (cam) {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, cam);
    CBZ.renderer.render = function () {};
  }

  const o = S.overlay;
  const tiles = shot === "bank-feeds" ? labels.map((l) => {
    const col = l.i % 3, row = Math.floor(l.i / 3);
    return `<div style="position:absolute;left:${col * 33.333 + 0.6}%;top:${row * 50 + 1}%;font:600 12px ui-monospace,Menlo,monospace;background:rgba(0,0,0,.55);padding:3px 6px;border-radius:4px">${l.text}</div>`;
  }).join("") : (labels.length ? `<div style="position:absolute;right:24px;bottom:22px;font:600 13px ui-monospace,Menlo,monospace;background:rgba(0,0,0,.55);padding:4px 8px;border-radius:5px">${labels[0]}</div>` : "");
  o.innerHTML = tiles + `<div style="position:absolute;top:${shot === "bank-feeds" ? "auto" : "22px"};bottom:${shot === "bank-feeds" ? "18px" : "auto"};left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? "BEFORE" : "AFTER"}</div>`
    + (shot === "bank-feeds" ? "" : `<div style="position:absolute;top:60px;left:26px;font-size:24px;font-weight:800;max-width:720px">${input.subject.label}</div><div style="position:absolute;top:94px;left:28px;color:#c0cfda;font-size:12.5px;max-width:680px;line-height:1.45">${input.subject.focus}</div>`)
    + (err ? `<div style="position:absolute;top:140px;left:28px;color:#ffb4a8">${err}</div>` : "");
  const info = (CBZ.cctvInfo && CBZ.cctvInfo()) || {};
  return { ok: !err, err, metrics: { cameras: Number(info.cameras || 0), sites: Number(info.sites || 0) } };
}

export default {
  id: "cctv-own-building",
  title: "Gang City: security rooms watch their own building",
  description: "Each building with a control room, security desk or guarded trade gets its own cameras (entrance outside and in, hall, teller line, vault, the control room, rear, side) and its monitors show them; street cameras at junctions; airport cameras on the terminal.",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    cameras: { label: "Cameras in the city", better: "higher" },
    sites: { label: "Buildings with their own cameras", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
