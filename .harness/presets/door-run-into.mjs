/* DOORS OPEN WHEN YOU RUN INTO THEM — Gang City.
   The player sprints at a shut door (a shop's street door, a house's front
   door, a door inside a building), from outside and from inside, and the sim
   runs. Measured: did the door open, did it shut on him while he was at it,
   did he get through. */

const subjects = [
  { id: "shop-in", label: "Shop door, running in", kind: "street", dir: 1 },
  { id: "shop-out", label: "Shop door, running out", kind: "street", dir: -1 },
  { id: "house-in", label: "House front door, running in", kind: "house", dir: 1 },
  { id: "house-out", label: "House front door, running out", kind: "house", dir: -1 },
  { id: "room-a", label: "Door inside a building, one side", kind: "unit", dir: 1 },
  { id: "room-b", label: "Door inside a building, other side", kind: "unit", dir: -1 },
  { id: "room-edge", label: "Door inside a building, a little off-centre", kind: "unit", dir: 1, lat: 0.1 },
  { id: "house-edge", label: "House front door, off-centre", kind: "house", dir: 1, lat: -0.25 },
].map((s) => ({ ...s, focus: "Sprint straight at the shut door for 3 s, then stand 2.5 s. It should swing away from him, let him through, and stay open." })).concat([
  { id: "bank-glass", label: "Bank: sprint and jump at the teller glass", kind: "bank", focus: "Up onto the teller counter and through the glass over it. BEFORE: the glass was a picture (or, in a branch, missing). AFTER: solid until it is broken." },
  { id: "casino-cage", label: "Casino: sprint and jump at the cashier cage", kind: "cage", focus: "Up onto the cage counter and through the bars. BEFORE: bars and glass with no collider. AFTER: the cage is solid." },
  { id: "casino-cage-end", label: "Casino: into the cage from the side", kind: "cageEnd", focus: "Go round the counter and charge the cashier's side, where the gate is. BEFORE: open floor. AFTER: bars from the counter to the wall and a locked gate (a key or a boot opens it)." },
  { id: "vault-money", label: "The money on a strongroom's shelves", kind: "vault", focus: "Standing inside a bank strongroom, looking at the shelves and the cash cart. BEFORE: green blocks with lines. AFTER: strapped stacks of printed notes." },
]);

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };

  let S = window.__drunSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    try { if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide(); } catch (_) {}
    if (CBZ.dayPhase) CBZ.dayPhase(0.3);
    step(45);
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__drunSeq = { overlay, home: { x: CBZ.player.pos.x, z: CBZ.player.pos.z } };
  }

  const P = CBZ.player;
  const keys = CBZ.keys;
  const subject = input.subject;
  const facts = {}, metrics = {};
  function put(x, z, yaw) {
    P.pos.x = x; P.pos.z = z;
    if (CBZ.walkGroundAt) { const g = CBZ.walkGroundAt(x, z, P.pos.y + 1); if (isFinite(g)) P.pos.y = g; }
    if (P.vel) { P.vel.x = 0; P.vel.z = 0; }
    P._velX = 0; P._velZ = 0;
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(P);
    if (CBZ.cam) CBZ.cam.yaw = yaw;
  }
  const yawFacing = (fx, fz) => Math.atan2(-fx, -fz);
  function lotsOf() {
    const A = CBZ.city && CBZ.city.arena;
    return A ? [].concat(A.shopLots || [], A.lots || []) : [];
  }
  /* sprint (and jump, every half second) at a counter's guard: start (sx,sz),
     heading (hx,hz); "behind" = past the guard line by `past` metres */
  async function counterRun() {
    let sx, sz, fx, fz, cx, cz, past, where;
    if (subject.kind === "bank") {
      let best = null, bd = Infinity;
      for (const lot of lotsOf()) {
        const WP = lot && lot._bankPlan;
        if (!WP || !WP.wins || !WP.wins.length) continue;
        const d = Math.hypot(lot.cx - P.pos.x, lot.cz - P.pos.z);
        if (d < bd) { bd = d; best = lot; }
      }
      if (!best) return { ok: false, err: "no planned bank" };
      const WP = best._bankPlan, u = WP.wins[0].u;
      const c = WP.W(WP.cD, u), s0 = WP.W(WP.cD - 1.3, u);
      cx = c.x; cz = c.z; fx = WP.inx; fz = WP.inz; sx = s0.x; sz = s0.z; past = 0.7;
      where = "bank @" + Math.round(best.cx) + "," + Math.round(best.cz) + (best._bankPlan.full ? " (flagship plan)" : " (branch)");
      put(cx, cz, 0); step(30);
    } else {
      const findCage = () => {
        let b = null, bd = Infinity;
        for (const lot of lotsOf()) {
          if (!lot || !lot._cageSpot || !lot._casinoLay || !lot._casinoLay.cage) continue;
          const d = Math.hypot(lot.cx - P.pos.x, lot.cz - P.pos.z);
          if (d < bd) { bd = d; b = lot; }
        }
        return b;
      };
      let best = findCage();
      if (!best) {
        // walk up to the nearest casino nobody else owns and let it lay its floor out
        let tgt = null, td = Infinity;
        for (const l of lotsOf()) if (l && l.kind === "casino" && !l._gamePkg && l.building) {
          const d = Math.hypot(l.cx - P.pos.x, l.cz - P.pos.z);
          if (d < td) { td = d; tgt = l; }
        }
        if (tgt) {
          put(tgt.cx, tgt.cz, 0);
          for (let k = 0; k < 40 && !findCage(); k++) { step(6); await wait(150); }
          best = findCage();
        }
      }
      if (!best) {
        const cs = lotsOf().filter((l) => l && l.kind === "casino").map((l) => Math.round(l.cx) + "," + Math.round(l.cz) + ":" + (l._casinoLay ? "lay" : "-") + (l._cageSpot ? "cage" : "-") + (l._gamePkg ? "pkg" : "") + (l._casinoLay && l._casinoLay.cage ? "C" : ""));
        return { ok: false, err: "no casino cage; casinos=" + cs.slice(0, 8).join(" ") + " n=" + cs.length };
      }
      const C = best._casinoLay.cage.C, K = CBZ.storeFixtureKit;
      const yaw = K.yawOf(C.tx, C.tz), nx = Math.sin(yaw), nz = Math.cos(yaw), ax = Math.cos(yaw), az = -Math.sin(yaw);
      const Lc = Math.max(C.w, C.d), Dd = Math.min(C.w, C.d);
      const back = best._casinoLay.cage.back || 1.6;
      if (subject.kind === "cage") { cx = C.x; cz = C.z; fx = -nx; fz = -nz; past = Dd / 2 + 0.45; sx = cx + nx * (Dd / 2 + 1.2); sz = cz + nz * (Dd / 2 + 1.2); }
      else {
        // charge the cage's side (where its gate is) from outside, sideways in
        const gs = best._casinoLay.cage.gate ? best._casinoLay.cage.gate.side : 1;
        const dz = Dd / 2 + back / 2;
        cx = C.x + ax * gs * (Lc / 2) - nx * dz; cz = C.z + az * gs * (Lc / 2) - nz * dz;
        fx = -ax * gs; fz = -az * gs; past = 0.3;
        sx = cx + ax * gs * 1.6; sz = cz + az * gs * 1.6;
      }
      where = "casino @" + Math.round(best.cx) + "," + Math.round(best.cz) + " cage back " + ((best._casinoLay.cage.back || 0).toFixed(1)) + " m";
      put(cx + nx * 3, cz + nz * 3, 0); step(40);
    }
    const y0 = P.pos.y;
    put(sx, sz, yawFacing(fx, fz));
    step(6);
    put(sx, sz, yawFacing(fx, fz));
    const across = () => (P.pos.x - cx) * fx + (P.pos.z - cz) * fz;
    let best = across();
    const glassN = (CBZ.queryCollidersNear(cx, cz, 2.5) || []).filter((c) => c.isGlass || c.grille).map((c) => (c.isGlass ? "g" : "b") + (c.y0 || 0).toFixed(1) + "-" + (c.y1 || 0).toFixed(1)).join(",");
    const trav = new Set(), tr = [];
    keys["w"] = true; keys["shift"] = true;
    for (let f = 0; f < 120; f++) {
      if (CBZ.cam) CBZ.cam.yaw = yawFacing(fx, fz);
      keys[" "] = (f % 15) < 2;
      CBZ.stepSim(1 / 30);
      const T = P._traversal;
      if (T) trav.add((T.kind || T.plan && T.plan.kind || "?") + (T.gapStyle || (T.plan && T.plan.gapStyle) || ""));
      if (f % 6 === 0) tr.push(across().toFixed(2) + "@" + (P.pos.y - y0).toFixed(2));
      best = Math.max(best, across());
    }
    facts.guards = glassN || "none";
    facts.moves = Array.from(trav).join(",") || "none";
    facts.trace = tr.join(" ");
    console.log("[door-run] " + subject.id + " " + JSON.stringify(facts));
    keys["w"] = false; keys["shift"] = false; keys[" "] = false;
    step(4);
    const behind = best > past;
    facts.where = where;
    facts.gotBehind = behind ? "YES (into the staff side)" : "no";
    facts.furthest = best.toFixed(2) + " m (guard line at " + past.toFixed(2) + ")";
    metrics.gotBehind = behind ? 1 : 0;
    if (CBZ.cam) CBZ.cam.yaw = yawFacing(fx, fz);
    CBZ.camera.updateMatrixWorld(true);
    CBZ.stepSim(1 / 60);
    CBZ.renderer.render(CBZ.scene, CBZ.camera);
    return finish();
  }
  const hx = S.home.x, hz = S.home.z;

  if (subject.kind === "bank" || subject.kind === "cage" || subject.kind === "cageEnd") return counterRun();
  if (subject.kind === "vault") {
    let v = null, bd = Infinity;
    for (const lot of lotsOf()) {
      const V = lot && lot._vaultRoom;
      if (!V || V.rx == null) continue;
      const d = Math.hypot(V.x - P.pos.x, V.z - P.pos.z);
      if (d < bd) { bd = d; v = V; }
    }
    if (!v) return { ok: false, err: "no strongroom" };
    put(v.x, v.z, 0); step(30);
    const ix = v.inx || 0, iz = v.inz || 0;
    put(v.x + ix * 1.0, v.z + iz * 1.0, yawFacing(ix, iz));
    if (v.y != null) P.pos.y = v.y;
    step(20);
    if (CBZ.cam) { CBZ.cam.yaw = yawFacing(ix, iz); if (CBZ.cam.pitch != null) CBZ.cam.pitch = -0.12; }
    facts.where = "strongroom " + Math.round(v.x) + "," + Math.round(v.z) + " bricks " + (v.bricks || 0);
    metrics.bricks = v.bricks || 0;
    CBZ.camera.updateMatrixWorld(true);
    CBZ.stepSim(1 / 60);
    CBZ.renderer.render(CBZ.scene, CBZ.camera);
    return finish();
  }
  // the door: where it is, its inward normal, how to read open/t
  let D = null;
  if (subject.kind === "street" || subject.kind === "house") {
    const doors = (CBZ.cityDoorsGet && CBZ.cityDoorsGet()) || [];
    let bd = Infinity;
    for (const dr of doors) {
      if (dr.demolished || dr.doorY || !dr.pivot || dr.pivot2) continue;
      if (subject.kind === "house" ? !dr.home : dr.home) continue;
      if (dr._playerLock && dr._playerLock(dr)) continue;
      const d = Math.hypot(dr.wx - hx, dr.wz - hz);
      if (d < bd) { bd = d; D = { x: dr.wx, z: dr.wz, nx: dr.inx, nz: dr.inz, open: () => !!dr.open, t: () => dr.t, rec: dr }; }
    }
  } else {
    const U = CBZ.cityUnitDoors ? CBZ.cityUnitDoors.all() : [];
    let bd = Infinity;
    if (S.unitDoor) D = S.unitDoor;
    else for (const d of U) {
      if (!d.col || d.free !== true || d.floorY > 1.5 || !(d.w >= 0.85) || d.pair) continue;
      const dd = Math.hypot(d.x - hx, d.z - hz);
      if (dd < bd) { bd = dd; D = d; }
    }
    if (D) {
      S.unitDoor = D;
      if (D.open) { CBZ.cityUnitDoors.setOpen(D, false); step(40); }
      const d = D, c = d.col;
      const thinX = (c.maxX - c.minX) < (c.maxZ - c.minZ);
      D = { x: d.x, z: d.z, nx: thinX ? 1 : 0, nz: thinX ? 0 : 1, open: () => !!d.open, t: () => d.t || 0, rec: d, y: d.floorY };
    }
  }
  if (!D) return { ok: false, err: "no " + subject.kind + " door" };
  const dir = subject.dir;
  // start 4 m off the door on the chosen side, facing through it
  const lat = subject.lat || 0;
  const sx = D.x - D.nx * dir * 4 - D.nz * lat, sz = D.z - D.nz * dir * 4 + D.nx * lat;
  put(sx, sz, yawFacing(D.nx * dir, D.nz * dir));
  if (D.y != null) P.pos.y = D.y;
  step(20);
  put(sx, sz, yawFacing(D.nx * dir, D.nz * dir));
  if (D.y != null) P.pos.y = D.y;
  const across = () => ((P.pos.x - D.x) * D.nx + (P.pos.z - D.z) * D.nz) * dir;   // -4 at start, + once through
  let wasOpen = D.open(), opens = 0, shutsNear = 0, maxT = 0, best = across();
  const trace = [];
  keys["w"] = true; keys["shift"] = true;
  for (let f = 0; f < 90; f++) {
    if (CBZ.cam) CBZ.cam.yaw = yawFacing(D.nx * dir, D.nz * dir);
    CBZ.stepSim(1 / 30);
    const o = D.open(), a = across(), near = Math.hypot(P.pos.x - D.x, P.pos.z - D.z) < 2.2;
    if (o && !wasOpen) opens++;
    if (!o && wasOpen && near) shutsNear++;
    wasOpen = o;
    maxT = Math.max(maxT, D.t());
    best = Math.max(best, a);
    if (f % 6 === 0) trace.push(a.toFixed(1) + "/" + (o ? "O" : "s") + D.t().toFixed(2));
  }
  keys["w"] = false; keys["shift"] = false;
  step(75);   // 2.5 s standing past it: does it shut by itself?
  const openAtEnd = D.open();
  const through = best > 1.0;
  facts.door = subject.kind + " @" + D.x.toFixed(0) + "," + D.z.toFixed(0);
  facts.opened = opens;
  facts.shutOnHim = shutsNear;
  facts.maxSwing = maxT.toFixed(2);
  facts.furthest = best.toFixed(2) + " m past";
  facts.trace = trace.join(" ");
  // what is touching him where he ended (a stall inside is not the door)
  facts.touching = (CBZ.queryCollidersNear(P.pos.x, P.pos.z, 0.9) || []).filter((c) => {
    if (c.y0 != null && (P.pos.y + 1.8 <= c.y0 || P.pos.y + 0.05 >= c.y1)) return false;
    const cx = Math.max(c.minX, Math.min(P.pos.x, c.maxX)), cz = Math.max(c.minZ, Math.min(P.pos.z, c.maxZ));
    return Math.hypot(cx - P.pos.x, cz - P.pos.z) < 0.5;
  }).map((c) => (c.doorLeaf ? "LEAF" : c.noStep ? "object" : "box") + " " + (c.maxX - c.minX).toFixed(2) + "x" + (c.maxZ - c.minZ).toFixed(2) + " y" + ((c.y0 != null ? c.y0 : 0) - P.pos.y).toFixed(2) + ".." + ((c.y1 != null ? c.y1 : 9) - P.pos.y).toFixed(2) + (c.ref && c.ref.name ? " " + c.ref.name.slice(0, 24) : "")).join(" | ") || "nothing";
  console.log("[door-run] " + subject.id + " " + JSON.stringify(facts));
  metrics.opened = opens > 0 ? 1 : 0;
  metrics.shutOnPlayer = shutsNear;
  metrics.gotThrough = through ? 1 : 0;
  metrics.furthest = +best.toFixed(2);
  metrics.openAtEnd = openAtEnd ? 1 : 0;
  facts.stillOpen = openAtEnd ? "yes" : "no (shut by itself)";

  // look back at the door from where he ended
  if (CBZ.cam) CBZ.cam.yaw = yawFacing(-D.nx * dir, -D.nz * dir);
  CBZ.camera.updateMatrixWorld(true);
  CBZ.stepSim(1 / 60);
  CBZ.renderer.render(CBZ.scene, CBZ.camera);

  return finish();
  function finish() {
  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:28px;color:#d6e4ee;font-size:12px;font-weight:550;max-width:660px;line-height:1.45;background:rgba(10,16,24,.55);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).filter(([k]) => k !== "trace").map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right;background:rgba(10,16,24,.72);padding:8px 12px;border-radius:7px;max-width:440px;line-height:1.4";
  return { ok: true, metrics, facts };
  }
}

export default {
  id: "door-run-into",
  title: "Gang City: doors open when you run into them",
  description: "The player sprints at a shut shop door, house door and interior door, from both sides. The door should open, stay open while he is at it, and let him through.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    opened: { label: "Door opened", better: "higher" },
    shutOnPlayer: { label: "Times it shut while he was at it", better: "lower" },
    gotThrough: { label: "Got through", better: "higher" },
    furthest: { label: "Furthest past the door (m)", better: "higher" },
    bricks: { label: "Money bricks on the strongroom shelves", better: "higher" },
    gotBehind: { label: "Got through to the staff side", better: "lower" },
    openAtEnd: { label: "Door still open 2.5 s after (no auto-close)", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
