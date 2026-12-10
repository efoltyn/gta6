/* BANK: OUT OF THE VAULT WITH A BAG, AND A JUMP ON THE TELLER COUNTER.
   The owner's two runs: (1) the strongroom open, a duffel picked up off its
   floor, then walked out the way a robber walks out (strongroom door, staff
   door, lobby, street door) with every door on the way opened, steering at
   each doorway in turn; (2) up on the teller counter, jump, and watch where
   the head and the camera go against the storey above. */
const subjects = [
  { id: "bag-out", label: "Carry a vault bag out of the bank, through every door", kind: "bagOut" },
  { id: "walk-out", label: "Same walk out, no bag (control)", kind: "walkOut" },
  { id: "bag-out-shut", label: "Carry a vault bag out, every door left shut (walk into them)", kind: "bagOut", shut: true },
  { id: "walk-out-shut", label: "Same, doors shut, no bag (control)", kind: "walkOut", shut: true },
  { id: "counter-jump", label: "Stand on the teller counter and jump", kind: "jump" },
];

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

  let S = window.__bagSeq;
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
    S = window.__bagSeq = { overlay, home: { x: CBZ.player.pos.x, z: CBZ.player.pos.z } };
  }

  const P = CBZ.player, keys = CBZ.keys, subject = input.subject;
  const facts = {}, metrics = {};
  const yawFacing = (fx, fz) => Math.atan2(-fx, -fz);
  function put(x, z, yaw, y) {
    P.pos.x = x; P.pos.z = z;
    if (y != null) P.pos.y = y;
    else if (CBZ.walkGroundAt) { const g = CBZ.walkGroundAt(x, z, P.pos.y + 1); if (isFinite(g)) P.pos.y = g; }
    P.vy = 0; if (P.vel) { P.vel.x = 0; P.vel.z = 0; }
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(P);
    if (CBZ.cam && yaw != null) CBZ.cam.yaw = yaw;
  }
  const lotsOf = () => { const A = CBZ.city && CBZ.city.arena; return A ? [].concat(A.shopLots || [], A.lots || []) : []; };
  // the nearest bank with a strongroom and a plan
  let lot = null, bd = Infinity;
  for (const l of lotsOf()) {
    if (!l || !l._vaultRoom || !l._bankPlan || l._vaultRoom.rx == null && !l._vaultRoom.route) continue;
    const d = Math.hypot(l.cx - S.home.x, l.cz - S.home.z);
    if (d < bd) { bd = d; lot = l; }
  }
  if (!lot) return { ok: false, err: "no bank with a strongroom" };
  const v = lot._vaultRoom, WP = lot._bankPlan;
  put(v.x, v.z, 0); step(30);
  // the ceiling over a point, read straight off the walk surfaces (the same
  // way on both builds): the lowest slab underside a standing body is under
  function ceilOver(x, z, floor) {
    let best = Infinity;
    for (const p of CBZ.platforms || []) {
      if (p.ramp || p.surf || x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
      const bot = p.top - 0.24;
      if (bot >= floor + 1.55 && bot < best) best = bot;
    }
    return best;
  }

  if (subject.kind === "jump") {
    const u = WP.wins && WP.wins.length ? WP.wins[0].u : 0;
    // the counter top: the highest surface just in front of the glass
    let sx = 0, sz = 0, top = -Infinity;
    for (const dd of [0.5, 0.4, 0.3, 0.2, 0.6]) {
      const p = WP.W(WP.cD - dd, u);
      const g = CBZ.walkGroundAt ? CBZ.walkGroundAt(p.x, p.z, (v.y || 0) + 2.5) : 0;
      if (g > top + 0.01) { top = g; sx = p.x; sz = p.z; }
    }
    const floor = v.y || 0;
    put(sx, sz, yawFacing(-WP.inx, -WP.inz), top);
    step(10);
    const stand = P.pos.y;
    const ceil = ceilOver(P.pos.x, P.pos.z, floor);
    let headOver = -9, camOver = -9, peak = stand; const duck = [];
    for (let f = 0; f < 150; f++) {
      keys[" "] = (f % 30) < 2;
      CBZ.stepSim(1 / 30);
      CBZ.camera.updateMatrixWorld(true);
      peak = Math.max(peak, P.pos.y);
      // the DRAWN body: the top of the player's rig as rendered
      const ch = CBZ.playerChar; let crown = P.pos.y + 1.82;
      if (ch && ch.group) { ch.group.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(ch.group); if (!bb.isEmpty()) crown = bb.max.y; }
      if (f % 10 === 0) duck.push((crown - stand).toFixed(2) + (P.crouch ? "c" : "") + (P.prone ? "p" : ""));
      headOver = Math.max(headOver, crown - ceil);
      camOver = Math.max(camOver, CBZ.camera.position.y - ceil);
    }
    keys[" "] = false;
    facts.where = "bank @" + Math.round(lot.cx) + "," + Math.round(lot.cz);
    facts.stand = "on the counter " + (stand - floor).toFixed(2) + " m up; ceiling " + (ceil - floor).toFixed(2) + " m; peak feet " + (peak - floor).toFixed(2) + " m";
    facts.head = "crown vs ceiling at best: " + (headOver >= 0 ? "+" : "") + headOver.toFixed(2) + " m";
    facts.body = "drawn crown above the counter (c = ducked): " + duck.join(" ");
    facts.camera = "camera vs ceiling at best: " + (camOver >= 0 ? "+" : "") + camOver.toFixed(2) + " m";
    metrics.headThrough = +Math.max(0, headOver).toFixed(2);
    metrics.camThrough = +Math.max(0, camOver + 0.05).toFixed(2);
    // the shot: the apex, camera where it ended up
    put(sx, sz, yawFacing(-WP.inx, -WP.inz), top); step(4);
    keys[" "] = true; CBZ.stepSim(1 / 30); keys[" "] = false; step(4);
    if (CBZ.cam && CBZ.cam.pitch != null) CBZ.cam.pitch = -0.35;
    step(20);
    facts.player = "player at " + P.pos.x.toFixed(2) + "," + (P.pos.y - floor).toFixed(2) + "," + P.pos.z.toFixed(2) + " crouch " + !!P.crouch + " · camera " + CBZ.camera.position.x.toFixed(2) + "," + (CBZ.camera.position.y - floor).toFixed(2) + "," + CBZ.camera.position.z.toFixed(2) + " · rig visible " + !!(CBZ.playerChar && CBZ.playerChar.group && CBZ.playerChar.group.visible) + " · fp " + !!(CBZ.isFirstPerson && CBZ.isFirstPerson());
  } else {
    // open the strongroom (its collider is its shut) and every door in the building
    v.open = true; v.opening = 1;
    for (const c of [v.col]) { const i = c ? CBZ.colliders.indexOf(c) : -1; if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    const near = (x, z, r) => Math.hypot(x - lot.cx, z - lot.cz) < r;
    const R = Math.max(lot.w || 20, lot.d || 20);
    if (CBZ.cityUnitDoors) for (const d of CBZ.cityUnitDoors.all()) if (near(d.x, d.z, R) && Math.abs((d.floorY || 0) - (v.y || 0)) < 1) { d.locked = false; CBZ.cityUnitDoors.setOpen(d, !subject.shut); }
    let street = null, sd = Infinity;
    for (const dr of (CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : [])) {
      if (!dr.pivot && !dr.col) continue;
      const d = Math.hypot(dr.wx - lot.cx, dr.wz - lot.cz);
      if (d < sd) { sd = d; street = dr; }
    }
    if (street) { street.locked = false; if (subject.shut) { street.open = false; street.stay = false; street.hold = 0; } else { street.open = true; street.stay = true; street.hold = 99; } }
    step(30);
    // the way out: the bank's own route from the street to the strongroom, reversed
    const way = [];
    const out = street ? { x: street.wx - street.inx * 2.2, z: street.wz - street.inz * 2.2 } : null;
    const inn = street ? { x: street.wx + street.inx * 1.2, z: street.wz + street.inz * 1.2 } : null;
    let r = [];
    try { r = v.route ? v.route(inn ? inn.x : lot.cx, inn ? inn.z : lot.cz) : []; } catch (e) {}
    way.push(...r.slice().reverse());
    if (inn) way.push(inn, { x: street.wx, z: street.wz }, out);
    // start in the strongroom with the bag
    const ix = v.inx || 0, iz = v.inz || 0;
    put(v.x + ix * 1.1, v.z + iz * 1.1, yawFacing(-ix, -iz), v.y || 0);
    step(10);
    let bagOn = false;
    if (subject.kind === "bagOut" && CBZ.cashBags) {
      const b = CBZ.cashBags.spawn(P.pos.x - ix * 0.5, P.pos.y, P.pos.z - iz * 0.5, 250000);
      if (b) { CBZ.cashBags.pickup(b); step(40); bagOn = !!CBZ.cashBags.carried(); }
    }
    const startP = { x: P.pos.x, z: P.pos.z };
    const passed = new Map();
    const doorsAll = [];
    if (CBZ.cityUnitDoors) for (const d of CBZ.cityUnitDoors.all()) if (near(d.x, d.z, R + 10)) doorsAll.push({ n: "unit:" + (d.label || d.id || "?"), x: d.x, z: d.z, y: d.floorY || 0, st: () => (d.open ? "O" : "c") + (d.t != null ? d.t.toFixed(2) : "") + (d.locked ? "L" : "") });
    if (street) doorsAll.push({ n: "street", x: street.wx, z: street.wz, y: 0, st: () => (street.open ? "O" : "c") + (street.t != null ? street.t.toFixed(2) : "") });
    if (v.col || v.x != null) doorsAll.push({ n: "vault", x: v.plx != null ? (lot.building.ox ?? lot.cx) + v.plx : v.x, z: v.plz != null ? (lot.building.oz ?? lot.cz) + v.plz : v.z, y: v.y || 0, st: () => v.open ? "O" : "c" });
    let k = 0, f = 0, stuck = 0, lastD = Infinity, stuckAt = null, maxBagIn = 0;
    const t0 = f;
    keys["w"] = true;
    const bagIn = () => {
      const bg = CBZ.cashBags && CBZ.cashBags.carried && CBZ.cashBags.carried();
      if (!bg || !bg.mesh) return 0;
      const bb = new THREE.Box3().setFromObject(bg.mesh), c = new THREE.Vector3(); bb.getCenter(c);
      const pr = new THREE.Vector3(c.x, P.pos.y, c.z);
      CBZ.collideSlide(pr, 0.1, Math.max(bb.min.y, P.pos.y + 0.42), bb.max.y);
      return Math.hypot(pr.x - c.x, pr.z - c.z);
    };
    for (f = 0; f < 900 && k < way.length; f++) {
      const w = way[k], dx = w.x - P.pos.x, dz = w.z - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.45) { k++; lastD = Infinity; stuck = 0; continue; }
      if (CBZ.cam) CBZ.cam.yaw = yawFacing(dx / d, dz / d);
      CBZ.stepSim(1 / 30);
      maxBagIn = Math.max(maxBagIn, bagIn());
      for (const dd of doorsAll) { const e = Math.hypot(dd.x - P.pos.x, dd.z - P.pos.z); if (e < 0.9 && Math.abs(dd.y - P.pos.y) < 1.5 && !passed.has(dd.n)) passed.set(dd.n, dd.st() + "@" + (f / 30).toFixed(1) + "s"); }
      if (d < lastD - 0.02) { lastD = d; stuck = 0; } else if (++stuck > 75) {
        stuckAt = { k, d: d.toFixed(2), x: P.pos.x, z: P.pos.z };
        break;
      }
    }
    keys["w"] = false;
    step(3);
    const touching = (CBZ.queryCollidersNear(P.pos.x, P.pos.z, 1.2) || []).filter((c) => {
      if (c.y0 != null && (P.pos.y + 1.8 <= c.y0 || P.pos.y + 0.42 >= c.y1)) return false;
      const cx = Math.max(c.minX, Math.min(P.pos.x, c.maxX)), cz = Math.max(c.minZ, Math.min(P.pos.z, c.maxZ));
      return Math.hypot(cx - P.pos.x, cz - P.pos.z) < 0.75;
    }).map((c) => (c.doorLeaf ? "LEAF" : c.isGlass ? "glass" : c.noStep ? "object" : "box") + " " + (c.maxX - c.minX).toFixed(2) + "x" + (c.maxZ - c.minZ).toFixed(2)).join(" | ");
    const out1 = k >= way.length;
    facts.where = "bank @" + Math.round(lot.cx) + "," + Math.round(lot.cz) + " · " + way.length + " waypoints";
    facts.bag = subject.kind === "bagOut" ? (bagOn ? "carrying $250,000" : "BAG NOT PICKED UP") + (CBZ.cashBags.carried() ? " · still carried" : " · dropped on the way") : "no bag";
    facts.result = out1 ? "OUT on the street in " + (f / 30).toFixed(1) + " s" : "STUCK before waypoint " + (stuckAt ? stuckAt.k : k) + "/" + way.length + " (" + (stuckAt ? stuckAt.d : "?") + " m short)";
    facts.touching = touching || "nothing";
    facts.doors = Array.from(passed.entries()).map(([a, b]) => a + " " + b).join(" · ") || "NO DOOR PASSED";
    facts.path = "from " + startP.x.toFixed(1) + "," + startP.z.toFixed(1) + " (y " + (v.y || 0).toFixed(1) + ") to " + P.pos.x.toFixed(1) + "," + P.pos.z.toFixed(1) + " · way " + way.map((w) => w.x.toFixed(1) + "," + w.z.toFixed(1)).join(" ") + " · bagmesh " + (CBZ.cashBags && CBZ.cashBags.carried() && CBZ.cashBags.carried().mesh ? "yes" : "no");
    facts.bagInWall = "deepest the bag went into a wall: " + (maxBagIn * 100).toFixed(0) + " cm";
    metrics.gotOut = out1 ? 1 : 0;
    metrics.waypoints = k;
    metrics.seconds = +(f / 30).toFixed(1);
    if (subject.kind === "bagOut") metrics.bagInWall = Math.round(maxBagIn * 100);
  }
  CBZ.camera.updateMatrixWorld(true);
  CBZ.stepSim(1 / 60);
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:20px;font-weight:800;max-width:640px";
  q("facts").textContent = Object.entries(facts).map(([a, b]) => `${a}: ${b}`).join("\n");
  q("facts").style.cssText = "position:absolute;right:18px;top:110px;white-space:pre-wrap;font:12px ui-monospace,Menlo,monospace;color:#9fe8c3;background:rgba(10,16,24,.78);padding:8px 12px;border-radius:7px;max-width:520px;line-height:1.45";
  return { ok: true, metrics, facts };
}

export default {
  id: "bank-bag-ceiling",
  title: "Gang City bank: a vault bag out through the doors, a jump on the counter",
  description: "Carry a strongroom duffel out of the bank through every door; jump on the teller counter under the storey above.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    gotOut: { label: "Got out to the street", better: "higher" },
    waypoints: { label: "Doorways/waypoints passed", better: "higher" },
    seconds: { label: "Seconds to get out", better: "lower" },
    bagInWall: { label: "Bag inside a wall, deepest (cm)", better: "lower" },
    headThrough: { label: "Head through the ceiling (m)", better: "lower" },
    camThrough: { label: "Camera through the ceiling (m)", better: "lower" },
  },
  subjects,
  stage: stageAll,
};
