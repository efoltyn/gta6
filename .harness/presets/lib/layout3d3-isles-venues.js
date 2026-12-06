/* VENUES CHECK, in the running game (a preset subject's view body, mode
   "archipelago"; the layout3d isles stage's H helpers). Works on base3 too.
     1. THE USED CAR LOT: stands in front of a car on sale (the lot's own
        spots), looks at it, and records what its card offers (the dealer's
        verbs: dealer-test-drive, dealer-buy).
     2. THE FIRE CALL: lets the station stand its engine (nobody near, nobody
        looking), then calls it out the way city/traffic.js does
        (CBZ.cityDispatchEmergencyAt -> spawnEmergency -> the parked unit rolls
        out), steps the sim until the engine is out on the street, and frames
        it from across the street.
   Writes window.__venues and draws the result in a box at the top right.
   Put it LAST among the isles pages: it moves the player and sends the engine
   off on a call (all emergency units are reset 1.5 s after it returns; the
   station stands a new engine in its bay when nobody is looking). */
return (async function () {
  const out = { side: side, fire: {}, lot: {} };
  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  const step = async function (n) { for (let i = 0; i < n; i++) { CBZ.stepSim(1 / 30); if (i % 30 === 29) await wait(0); } };
  const r2 = function (v) { return Math.round(v * 100) / 100; };
  const I = H.I;

  // ---- 1. THE USED CAR LOT: a car on sale, and what its card offers -------
  try {
    const D = CBZ.islandDealers, U = D ? D.lots().find(function (L) { return L.use === "usedcars"; }) : null;
    let car = null;
    if (U) for (const s of U.spots) {
      const c = (CBZ.cityCars || []).find(function (q) { return q._islandSpot === s && !q._playerOwned && !q.player; });
      if (c) { car = c; break; }
    }
    if (car) {
      const h = car.heading || 0, px = car.pos.x + Math.sin(h) * 3.4, pz = car.pos.z + Math.cos(h) * 3.4;
      const face = function () { if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(car.pos.x - px), -(car.pos.z - pz)); };
      CBZ.player.pos.set(px, car.pos.y + 0.2, pz);
      face(); await step(40); face(); await step(8);
      const cand = CBZ.interactions.currentCand();
      const verbs = cand ? CBZ.interactions.wheelOf(cand).map(function (o) { return (o.opt && o.opt.id) || ""; }) : [];
      out.lot = { model: car._islandSpot.model || null, price: D.price(car._islandSpot), spots: U.spots.length,
        target: cand ? cand.kind : null, rows: CBZ.interactions.rowsFor().map(function (r) { return r.id; }), verbs: verbs,
        testOffered: verbs.indexOf("dealer-test-drive") >= 0, buyOffered: verbs.indexOf("dealer-buy") >= 0 };
    } else out.lot = { err: "no car on sale found" };
  } catch (err) { out.lot = { err: String((err && err.message) || err) }; }

  // ---- 2. THE FIRE CALL ------------------------------------------------------
  const b = H.use("firestation");
  const F = H.frame(b);
  // a world point in the station's frame: lat along its front, depth in from its front face
  const toF = function (x, z) { const dx = x - b.ox, dz = z - b.oz; return { lat: dx * F.tx + dz * F.tz, depth: dx * F.nx + dz * F.nz + F.halfIn }; };
  const EM = CBZ.islandEmergency;
  const fireRec = function () { return EM ? EM.list().find(function (q) { return q.kind === "fire"; }) || null : null; };
  const parkedUnit = function () { return (CBZ.cityEmergencyParked ? CBZ.cityEmergencyParked() : []).find(function (q) { return q.kind === "firetruck"; }) || null; };
  out.fire.hasEngineBay = !!b.station;
  try {
    // the station stands its engine when nobody is near or looking: go away and let it
    if (!(fireRec() || {}).parked) {
      const far = Math.hypot(b.ox - I.cx, b.oz - I.cz) > 95 ? { x: I.cx, z: I.cz } : F.at(-150, 0, b.gy);
      CBZ.player.pos.set(far.x, b.gy + 2, far.z);
      for (let k = 0; k < 12 && !(fireRec() || {}).parked; k++) await step(30);
    }
    const u0 = parkedUnit();
    out.fire.parked = !!u0;
    if (u0) { const p = toF(u0.pos.x, u0.pos.z); out.fire.parkedAt = { lat: r2(p.lat), depth: r2(p.depth) }; }
    // the call: across town (the police station's door, else the middle of the island)
    let tx = I.cx, tz = I.cz;
    const pol = H.use("police");
    if (pol && CBZ.islandVenue) { const d = CBZ.islandVenue.lotFor(pol).building.door; tx = d.x - d.nx * 6; tz = d.z - d.nz * 6; }
    const e = CBZ.cityDispatchEmergencyAt ? CBZ.cityDispatchEmergencyAt("firetruck", tx, tz, { y: b.gy }) : null;
    out.fire.dispatched = !!e;
    out.fire.thatEngine = !!(e && u0 && e === u0);
    const track = [];
    let onStreet = false;
    if (e) for (let i = 0; i < 40; i++) {
      await step(4);
      const p = toF(e.pos.x, e.pos.z);
      track.push([r2(p.lat), r2(p.depth)]);
      // the cab well out over the apron, its body still in the door: the picture
      if (p.depth < -2.0) { onStreet = true; break; }
    }
    out.fire.track = track;
    out.fire.outOnTheStreet = onStreet;
    if (b.station && track.length) {
      const ax = (b.station.bays[0].x0 + b.station.bays[0].x1) / 2;
      out.fire.bayAxis = r2(ax);
      // through its own door: on the bay's axis until it is past the door line
      out.fire.throughItsDoor = track.some(function (p) { return p[1] < 0; }) &&
        track.filter(function (p) { return p[1] > -0.5; }).every(function (p) { return Math.abs(p[0] - ax) < 1.2; });
    }
    out.fire.engine = e ? { x: r2(e.pos.x), z: r2(e.pos.z), state: e.state, v: r2(e.v || 0) } : null;
  } catch (err) { out.fire.err = String((err && err.message) || err); }

  // ---- the result, in the page and in a box on the picture -----------------
  window.__venues = out;
  let box = document.getElementById("__venuesBox");
  if (!box) { box = document.createElement("pre"); box.id = "__venuesBox"; document.body.appendChild(box); }
  box.style.cssText = "position:fixed;top:14px;right:14px;z-index:2147483647;margin:0;padding:8px 10px;max-width:440px;white-space:pre-wrap;" +
    "font:11px/1.4 Menlo,Consolas,monospace;color:#e8f0f4;background:rgba(8,12,18,.8);border-radius:8px;pointer-events:none;visibility:visible";
  const yn = function (v) { return v ? "yes" : "NO"; };
  const L = out.lot, R = out.fire;
  box.textContent = [
    "VENUES CHECK (" + side + ")",
    "fire station: " + (R.hasEngineBay ? "engine bay" : "no engine bay"),
    "  engine standing ready: " + yn(R.parked) + (R.parkedAt ? "  (lat " + R.parkedAt.lat + ", " + R.parkedAt.depth + " m in)" : ""),
    "  call taken by that engine: " + yn(R.thatEngine),
    R.hasEngineBay ? "  out through its own door: " + yn(R.throughItsDoor) : "  (no door to come out of)",
    "  out on the street: " + yn(R.outOnTheStreet) + (R.err ? "  ERR " + R.err : ""),
    "used car lot: " + (L.err ? "ERR " + L.err : (L.model || "a car") + " for $" + L.price + ", " + L.spots + " cars"),
    "  offered: " + (L.verbs && L.verbs.length ? L.verbs.join(", ") : "nothing"),
    "  test drive offered: " + yn(L.testOffered) + "   buy offered: " + yn(L.buyOffered),
  ].join("\n");
  // (the units go home after the shot: the station stands its engine again unseen)
  setTimeout(function () { try { if (CBZ.cityEmergencyReset) CBZ.cityEmergencyReset(); } catch (err) {} }, 1500);

  // ---- the camera: from across the street, at an angle, on the engine coming out
  const ep = R.engine && Math.hypot(R.engine.x - b.ox, R.engine.z - b.oz) < 30 ? toF(R.engine.x, R.engine.z) : { lat: b.station ? b.station.midLat : 0, depth: 0 };
  const cam = F.at(ep.depth - 14, ep.lat + 7.5, b.gy + 3.6), look = F.at(ep.depth + 0.5, ep.lat, b.gy + 1.7);
  return { pos: [cam.x, cam.y, cam.z], look: [look.x, look.y, look.z], fov: 58, stand: [cam.x, b.gy + 0.3, cam.z], steps: 0 };
})();
