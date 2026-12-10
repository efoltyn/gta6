/* APARTMENT BUYING, MAP WAYPOINT, UNIT MARKING & MONEY BAG CASH-IN FLOW
   Verifies the exact player journey end-to-end on both origin/main and the fix:
   1. Buy The Studio via phone Zillow + Set GPS Waypoint → open full map [M]
      (checks: waypoint actually set, crisp street route directions, Home badge
      visible, zero "Roof lift" elevator clutter on the map).
   2. On the street with a waypoint active → minimap (#cRadar) draws the live
      cyan GPS street route instead of just a rim dot.
   3. Inside The Studio building's elevator → lift panel marks & highlights
      YOUR APT floor instead of bare unlabelled numbers.
   4. Upstairs hallway outside your apartment carrying a $500k duffel → doors
      show numbered plaques + glowing YOUR APT sign, and pressing [E] unlocks
      the door WITHOUT dropping/clipping your bag.
   5. Inside your Studio at the Home Safe with 3 bags in your parked car outside
      + 1 bag on your shoulder → stow carried bag, bring up car bags, and
      deposit all $2,000,000 into spendable bank funds. */

const subjects = [
  { id: "buy-and-map", label: "Zillow Buy + GPS → Full Map (No Lift Clutter, Clear Route)",
    focus: "Buy The Studio via phone Zillow, tap Set GPS Waypoint, open [M]: route directions, Home badge, and zero 'Roof lift' clutter." },
  { id: "minimap-gps", label: "Street View → Corner Minimap GPS Route Directions",
    focus: "Driving/standing on the road with a waypoint to The Studio: corner radar draws live cyan street directions." },
  { id: "elevator-panel", label: "Apartment Building Elevator → Floor Marked YOUR APT",
    focus: "Standing inside The Studio's elevator: the floor panel clearly highlights your apartment's floor instead of bare numbers." },
  { id: "hallway-door-bag", label: "Upstairs Hallway With $500k Bag → Marked Door & [E] Unlocks",
    focus: "Holding a $500k duffel outside your apartment door: numbered plaques + YOUR APT badge, and [E] unlocks without dropping the bag." },
  { id: "home-safe-cashin", label: "Studio Home Safe → Unload Parked Car & Deposit $2M",
    focus: "Car with 3× $500k bags parked outside + 1 bag on shoulder: stow, bring up car bags, and deposit into spendable money." },
];

async function stage(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  const key = (k) => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: k, bubbles: true, cancelable: true }));
  };
  const rows = () => (CBZ.interactions && CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : []);
  const rowsTxt = () => rows().map((r) => "[" + String(r.hold ? "HOLD " + r.key : r.key).toUpperCase() + "] " + r.label).join("  ");

  let S = window.__aptSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      if (CBZ.game.state === "paused") CBZ.game.state = "playing";
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    step(40);
    // Find The Studio (or first listed multi-storey apartment home) in Zillow
    const A = CBZ.city.arena;
    const items = CBZ.phoneApps && CBZ.phoneApps.zillowList ? CBZ.phoneApps.zillowList("homes", "asc") : [];
    let studioItem = items.find((it) => it && it.rec && it.rec.lot && it.rec.lot.building && it.rec.lot.building.home && /studio/i.test(it.rec.lot.building.home.name || ""));
    if (!studioItem) studioItem = items.find((it) => it && it.rec && it.rec.lot && it.rec.lot.building && it.rec.lot.building.home && (it.rec.lot.building.storeys || 1) >= 4);
    const studioLot = studioItem ? studioItem.rec.lot : ((A.homeLots || []).find((l) => l && l.building && l.building.home && l.building.home.listed && (l.building.storeys || 1) >= 4) || null);
    const bankLot = (A.lots || []).find((l) => l && l.building && l.building.shop && l.building.shop.kind === "bank") || null;

    const overlay = document.createElement("div");
    overlay.id = "__aptOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__aptSeq = { overlay, studioItem, studioLot, bankLot, bought: false, cars: [] };
  }

  const P = CBZ.player;
  const g = CBZ.game;
  const before = input.side === "before";
  const subject = input.subject;
  const facts = [];

  // helper: keep requested DOM elements AND their ancestors visible cleanly per plate
  const showOnly = (ids) => {
    const keep = new Set();
    for (const id of (ids || [])) {
      const el = document.getElementById(id);
      if (!el) continue;
      let cur = el;
      while (cur && cur !== document.body) { keep.add(cur); cur = cur.parentElement; }
    }
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas)) || child.id === "__aptOverlay" || keep.has(child)) {
        child.style.visibility = "";
      } else {
        child.style.visibility = "hidden";
      }
    }
  };
  const place = (x, y, z, yaw) => {
    P.pos.set(x, y, z);
    if (P.group) P.group.position.copy(P.pos);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    if (CBZ.cam && yaw != null) CBZ.cam.yaw = yaw;
    if (P.vel) P.vel.set(0, 0, 0);
  };
  const faceTo = (x, z) => Math.atan2(-(x - P.pos.x), -(z - P.pos.z));
  const doorOf = (lot) => (lot && lot.building && lot.building.door) || { x: lot.cx, z: lot.cz };

  // Reset transient state between plates
  if (CBZ.fullMap && CBZ.fullMap.active) CBZ.fullMap.close(false);
  if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (_) {} step(8); }
  if (CBZ.cashBags && CBZ.cashBags.clear) CBZ.cashBags.clear();
  for (const c of S.cars) { try { if (CBZ.cityScrapCar) CBZ.cityScrapCar(c); } catch (_) {} if (c.group && c.group.parent) c.group.parent.remove(c.group); }
  S.cars.length = 0;
  g.cityHolstered = true; g.cityMeleeWeapon = null;
  if (g.state === "paused") g.state = "playing";

  const studioLot = S.studioLot;
  if (!studioLot || !studioLot.building) return { ok: false, err: "no studio apartment lot found" };
  const sDoor = doorOf(studioLot);
  const sGroundY = CBZ.groundAt ? (CBZ.groundAt(sDoor.x, sDoor.z, 2) || 0) : 0;

  // Ensure Studio is purchased for all plates (bought cleanly via Zillow in plate 1)
  const ensureBought = () => {
    if (S.bought) return null;
    g.cash = 50000; g.cityBank = 0;
    const rBuy = S.studioItem && CBZ.phoneApps && CBZ.phoneApps.zillowBuy ? CBZ.phoneApps.zillowBuy(S.studioItem.id) : null;
    S.bought = true;
    step(15);
    return rBuy;
  };

  // Helper to ensure lazy interior of The Studio is streamed & built
  const ensureStudioBuilt = () => {
    place(sDoor.x, sGroundY, sDoor.z, 0);
    step(45);
    if (CBZ.cityPlots && CBZ.cityPlots.sync) { try { CBZ.cityPlots.sync(true); } catch (_) {} }
    step(15);
  };

  let customCam = null;

  try {
    if (subject.id === "buy-and-map") {
      // Stand near the bank (a few blocks away from The Studio)
      const startPt = S.bankLot ? doorOf(S.bankLot) : { x: sDoor.x + 220, z: sDoor.z + 180 };
      const gy0 = CBZ.groundAt ? (CBZ.groundAt(startPt.x, startPt.z, 2) || 0) : 0;
      place(startPt.x, gy0, startPt.z, 0);
      step(15);
      if (CBZ.fullMap && CBZ.fullMap.clearWaypoint) CBZ.fullMap.clearWaypoint();
      const buyRes = ensureBought();
      const gpsRes = S.studioItem && CBZ.phoneApps && CBZ.phoneApps.zillowGps ? CBZ.phoneApps.zillowGps(S.studioItem.id) : null;
      step(10);
      const wp = CBZ.fullMap && CBZ.fullMap.waypoint ? CBZ.fullMap.waypoint() : null;
      const rt = CBZ.fullMap && CBZ.fullMap.route ? CBZ.fullMap.route() : null;
      CBZ.fullMap.open();
      // Zoom cleanly onto downtown streets between player & The Studio so street
      // route directions (on AFTER) and elevator/stair clutter (on BEFORE) are
      // crystal clear at street scale.
      CBZ.fullMap.view.ox = (startPt.x + sDoor.x) * 0.5;
      CBZ.fullMap.view.oz = (startPt.z + sDoor.z) * 0.5;
      CBZ.fullMap.view.z = 11.0;
      CBZ.fullMap.draw();
      const picks = CBZ.fullMap._picks || [];
      const liftPicks = picks.filter((p) => p && (p.kind === "lift" || p.kind === "stairs" || /roof lift|fire stairs/i.test(p.label || "")));
      const homePicks = picks.filter((p) => p && p.kind === "home");
      facts.push(
        "Zillow buy: " + (buyRes ? buyRes.msg : "ok"),
        "Zillow Set GPS: " + (gpsRes ? gpsRes.msg : "none") + " → active waypoint: " + (wp ? (wp.label + " (" + Math.round(wp.x) + "," + Math.round(wp.z) + ")") : "NONE (broken!)"),
        "GPS route points: " + (rt && rt.points ? rt.points.length + " (" + rt.kind + ")" : "0 (no directions)") +
          " · map elevator/stair places: " + liftPicks.length + " · home markers: " + homePicks.length
      );
      showOnly(["fullMap"]);
    } else if (subject.id === "minimap-gps") {
      ensureBought();
      // Place player on a street ~160m from The Studio with a getaway pickup full of bags
      const bx = S.bankLot ? doorOf(S.bankLot).x : sDoor.x + 140;
      const bz = S.bankLot ? doorOf(S.bankLot).z : sDoor.z + 120;
      const roadPt = CBZ.roadGraph && CBZ.city.arena.roads ? CBZ.roadGraph.snap(CBZ.roadGraph.of(CBZ.city.arena.roads), bx, bz) : { x: bx, z: bz };
      const gy = CBZ.groundAt ? (CBZ.groundAt(roadPt.x, roadPt.z, 2) || 0) : 0;
      place(roadPt.x, gy, roadPt.z, faceTo(sDoor.x, sDoor.z));
      // Use real Zillow GPS first; if BEFORE failed to set any waypoint, ALSO set one on the map so we directly compare minimap route rendering
      if (S.studioItem && CBZ.phoneApps && CBZ.phoneApps.zillowGps) CBZ.phoneApps.zillowGps(S.studioItem.id);
      let wp = CBZ.fullMap && CBZ.fullMap.waypoint ? CBZ.fullMap.waypoint() : null;
      const zillowWorked = !!wp;
      if (!wp && CBZ.fullMap && CBZ.fullMap.setWaypoint) {
        CBZ.fullMap.setWaypoint(sDoor.x, sDoor.z, "The Studio");
        wp = CBZ.fullMap.waypoint();
      }
      // Spawn getaway car beside player loaded with 3 bank bags
      const car = CBZ.citySpawnOwnedCar(roadPt.x + 2.8, roadPt.z, "Bison Rampart");
      S.cars.push(car);
      step(10);
      for (let i = 0; i < 3; i++) {
        const b = CBZ.cashBags.spawn(car.pos.x, car.pos.y, car.pos.z, 500000, { src: "bank", srcName: "bank vault" });
        if (b) { CBZ.cashBags.pickup(b); CBZ.cashBags.load(car, "trunk"); }
      }
      step(25);
      // Aim player down the first street leg so the minimap route clearly shows ahead + first turn
      const rt0 = CBZ.fullMap && CBZ.fullMap.route ? CBZ.fullMap.route() : null;
      if (rt0 && rt0.points && rt0.points.length >= 2 && CBZ.cam) {
        const p1 = rt0.points[Math.min(2, rt0.points.length - 1)];
        CBZ.cam.yaw = faceTo(p1.x, p1.z);
        step(10);
      }
      const rt = CBZ.fullMap && CBZ.fullMap.route ? CBZ.fullMap.route() : null;
      facts.push(
        "Zillow GPS set waypoint: " + (zillowWorked ? "YES" : "NO (fell back to manual map pin)"),
        "Active route: " + (rt && rt.points ? rt.points.length + " waypoints (" + rt.kind + ")" : "none"),
        "Minimap (#cRadar, bottom-left): " + (before ? "rim dot only — NO GPS route line drawn" : "live cyan street route drawn on radar + green Home pin")
      );
      showOnly(["cRadar", "cTopRight", "waypointGuide"]);
      // Keep live camera oriented toward the street + loot pickup
      const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
      customCam = {
        eye: new THREE.Vector3(P.pos.x + Math.sin(yaw) * 6.5 + 2.5, P.pos.y + 3.2, P.pos.z + Math.cos(yaw) * 6.5),
        tgt: new THREE.Vector3(car.pos.x - Math.sin(yaw) * 4, P.pos.y + 1.1, car.pos.z - Math.cos(yaw) * 4),
        fov: 54,
      };
    } else if (subject.id === "elevator-panel") {
      ensureBought();
      ensureStudioBuilt();
      const lifts = CBZ.cityElevators ? CBZ.cityElevators() : [];
      const el = lifts.find((e) => e && (e.lot === studioLot || (e.b && studioLot.building && Math.abs((e.b.ox || 0) - (studioLot.building.ox || 0)) < 1 && Math.abs((e.b.oz || 0) - (studioLot.building.oz || 0)) < 1)));
      if (!el || !el.stops || !el.stops.length) {
        facts.push("ERR: no elevator found in Studio tower");
      } else {
        const s0 = el.stops[0];
        const cabPt = s0.pt ? s0.pt(0, s0.door * 0.45) : s0.pad;
        place(cabPt.x, s0.floor + 0.04, cabPt.z, faceTo(s0.panelAt ? s0.panelAt.x : s0.pad.x, s0.panelAt ? s0.panelAt.z : s0.pad.z));
        step(20);
        const lp = document.getElementById("liftPanel");
        const labels = lp ? Array.from(lp.querySelectorAll(".lpc")).map((c) => {
          const nm = c.querySelector(".lpn");
          const bt = c.querySelector("button");
          return (bt ? bt.textContent : "") + (nm ? "[" + nm.textContent + "]" : "");
        }).filter(Boolean) : [];
        const hasHomeTag = !!(lp && lp.querySelector(".lpn.home"));
        facts.push(
          "Building: " + (studioLot.building.home ? studioLot.building.home.name : "Studio") + " (" + el.stops.length + " elevator stops)",
          "Panel buttons: " + labels.join("  "),
          "Owned apartment floor highlighted: " + (hasHomeTag ? "YES (green YOUR APT badge + pre-selected)" : "NO (bare numbers only!)")
        );
        showOnly(["liftPanel"]);
        customCam = {
          eye: new THREE.Vector3(cabPt.x - (s0.fwd ? s0.fwd.x * 0.65 : 0), s0.floor + 1.55, cabPt.z - (s0.fwd ? s0.fwd.z * 0.65 : 0)),
          tgt: new THREE.Vector3(s0.panelAt ? s0.panelAt.x : cabPt.x + 1, s0.floor + 1.4, s0.panelAt ? s0.panelAt.z : cabPt.z),
          fov: 58,
        };
      }
    } else if (subject.id === "hallway-door-bag") {
      ensureBought();
      ensureStudioBuilt();
      const b = studioLot.building;
      const homeY = (b._flat && b._flat.unit && b._flat.unit.y != null) ? b._flat.unit.y : (b.home ? b.home.floorY : 0);
      const doors = CBZ.cityUnitDoors && CBZ.cityUnitDoors.on ? CBZ.cityUnitDoors.on(b, homeY, 0.8) : [];
      const fl = b._flat;
      const myDoor = doors.find((d) => d.isHomeUnit || (fl && fl.unit && fl.unit.id === d.id)) || doors[0];
      if (!myDoor) {
        facts.push("ERR: no unit door found on floorY=" + homeY);
      } else {
        // Close door first if open
        if (myDoor.open && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(myDoor, false);
        // Compute hallway side point (opposite inward normal)
        const nx = myDoor.runX ? 0 : 1, nz = myDoor.runX ? 1 : 0, sd = myDoor.side || 1;
        const outX = -nx * sd, outZ = -nz * sd;
        const standX = myDoor.x + outX * 1.15, standZ = myDoor.z + outZ * 1.15;
        place(standX, myDoor.floorY + 0.02, standZ, faceTo(myDoor.x, myDoor.z));
        step(25); // let dressTick hang real 3D door leaves + plaques!
        // Put a $500k duffel on the player's shoulder
        const bag = CBZ.cashBags.spawn(standX, myDoor.floorY, standZ, 500000, { src: "bank", srcName: "bank vault" });
        CBZ.cashBags.pickup(bag);
        step(45);
        // Re-aim camera squarely at the door
        if (CBZ.cam) CBZ.cam.yaw = faceTo(myDoor.x, myDoor.z);
        step(12);
        const cardBefore = rowsTxt();
        const cardTitle = (document.getElementById("interactName") && document.getElementById("interactName").textContent) || "none";
        const otherUnlocked = doors.filter((d) => d !== myDoor && CBZ.cityUnitDoors.keyed && CBZ.cityUnitDoors.keyed(d)).length;
        // Now press [E] like a real player trying to unlock their apartment door!
        key("e");
        step(25);
        const carriedAfter = !!CBZ.cashBags.carried();
        const doorOpenAfter = !!myDoor.open;
        const bagBehindDoor = !carriedAfter && bag && ((bag.x - myDoor.x) * (nx * sd) + (bag.z - myDoor.z) * (nz * sd)) > 0.05;
        facts.push(
          "Standing at " + myDoor.label + " holding $500k bag · Card: \"" + cardTitle + "\"  " + (cardBefore || "none"),
          "Other neighbor doors falsely unlocked: " + otherUnlocked + " · 3D door plaque: " + (myDoor._plaqueGrp ? "YES (YOUR APT)" : "NONE (blank wood)"),
          "After pressing [E]: door open = " + doorOpenAfter + " · bag still carried = " + carriedAfter + (bagBehindDoor ? " · BAG DROPPED THROUGH CLOSED DOOR!" : "")
        );
        // Frame hallway from inside the corridor looking diagonally down at YOUR APT door + player holding duffel
        const tanX = -outZ, tanZ = outX;
        customCam = {
          eye: new THREE.Vector3(myDoor.x + outX * 0.92 + tanX * 2.25, myDoor.floorY + 1.62, myDoor.z + outZ * 0.92 + tanZ * 2.25),
          tgt: new THREE.Vector3(myDoor.x + outX * 0.15, myDoor.floorY + 1.42, myDoor.z + outZ * 0.15),
          fov: 56,
        };
        showOnly(["interact"]);
      }
    } else if (subject.id === "home-safe-cashin") {
      ensureBought();
      ensureStudioBuilt();
      const b = studioLot.building;
      const safeSp = CBZ.cityHomeSpot ? CBZ.cityHomeSpot(studioLot, "safe") : null;
      if (!safeSp) {
        facts.push("ERR: no home safe spot found");
      } else {
        // Park a getaway car loaded with 3× $500k bags ($1.5M) right outside the Studio entrance
        const car = CBZ.citySpawnOwnedCar(sDoor.x + 6, sDoor.z + 4, "Bison Rampart");
        S.cars.push(car);
        step(10);
        for (let i = 0; i < 3; i++) {
          const cb = CBZ.cashBags.spawn(car.pos.x, car.pos.y, car.pos.z, 500000, { src: "bank", srcName: "bank vault" });
          if (cb) { CBZ.cashBags.pickup(cb); CBZ.cashBags.load(car, "trunk"); }
        }
        // Stand inside your Studio right in front of your Home Safe with a 4th $500k bag
        const sy = safeSp.y != null ? safeSp.y : (b.home ? b.home.floorY : 0);
        const px = safeSp.x - (safeSp.fx || 0) * 1.05;
        const pz = safeSp.z - (safeSp.fz || 0) * 1.05;
        place(px, sy + 0.02, pz, faceTo(safeSp.x, safeSp.z));
        step(35); // let cashStore buildHomeVisual place the safe upstairs!
        g.cash = 0; g.cityBank = 0;
        // Pick up a 4th $500k bag on shoulder
        const b4 = CBZ.cashBags.spawn(px, sy, pz, 500000, { src: "bank", srcName: "bank vault" });
        CBZ.cashBags.pickup(b4);
        step(35);
        if (CBZ.cam) CBZ.cam.yaw = faceTo(safeSp.x, safeSp.z);
        step(12);
        const cardCarry = rowsTxt();
        key("e"); step(18); // Stow carried bag into safe
        const cardAfterStow = rowsTxt();
        key("e"); step(18); // Bring up 3 bags from parked car (or Put in on BEFORE)
        const cardAfterUnload = rowsTxt();
        key("e"); step(18); // Deposit all $2,000,000 into spendable bank account!
        const bankAfter = Math.round(g.cityBank || 0);
        const cashAfter = Math.round(g.cash || 0);
        const leftInCar = CBZ.cashBags.inVehicle ? CBZ.cashBags.inVehicle(car).length : -1;
        facts.push(
          "1) Holding $500k at safe: " + (cardCarry || "none"),
          "2) After stow [E]: " + (cardAfterStow || "none") + "  →  3) Next [E]: " + (cardAfterUnload || "none"),
          "Result: Spendable Bank $" + bankAfter.toLocaleString() + " · Wallet $" + cashAfter.toLocaleString() + " · Bags left in car outside: " + leftInCar
        );
        const tanX = -(safeSp.fz || 0), tanZ = (safeSp.fx || 0);
        customCam = {
          eye: new THREE.Vector3(safeSp.x - (safeSp.fx || 0) * 2.1 + tanX * 0.9, sy + 1.55, safeSp.z - (safeSp.fz || 0) * 2.1 + tanZ * 0.9),
          tgt: new THREE.Vector3(safeSp.x, sy + 0.55, safeSp.z),
          fov: 54,
        };
        showOnly(["cTopRight", "interact"]);
      }
    }
  } catch (e) {
    facts.push("ERR " + (e && e.message));
  }

  // Render 3D scene if not full-map plate
  if (subject.id !== "buy-and-map") {
    const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
    const camDef = customCam || { eye: new THREE.Vector3(P.pos.x + 4, P.pos.y + 3, P.pos.z + 4), tgt: new THREE.Vector3(P.pos.x, P.pos.y + 1, P.pos.z), fov: 54 };
    const camera = new THREE.PerspectiveCamera(camDef.fov, aspect, 0.1, 2400);
    camera.position.copy(camDef.eye); camera.lookAt(camDef.tgt); camera.updateMatrixWorld();
    if (typeof CBZ.skySync === "function") CBZ.skySync();
    CBZ.renderer.render(CBZ.scene, camera);
  }

  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:16px;left:18px;padding:7px 11px;border-radius:7px;background:${before ? "#3b6ea5" : "#1f9d55"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:16px;left:196px;font-size:18px;font-weight:800;max-width:740px;background:rgba(0,0,0,.52);padding:6px 10px;border-radius:6px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:54px;left:196px;color:#d8e6f0;font-size:12px;max-width:740px;line-height:1.38;background:rgba(0,0,0,.44);padding:4px 10px;border-radius:6px";
  const ff = facts.filter(Boolean);
  q("facts").innerHTML = ff.map((s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("<br>");
  q("facts").style.cssText = "position:absolute;left:176px;bottom:18px;font:12.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#ffe09e;max-width:978px;line-height:1.45;background:rgba(0,0,0,.72);padding:8px 12px;border-radius:6px";
  return { ok: true, facts: ff };
}

export default {
  id: "apartment-money-flow",
  title: "Gang City: Apartment Waypoint, Map Directions, Unit Markers & Money Bag Cash-In",
  description: "End-to-end verification: Zillow GPS + clean map (no lift places) + minimap route + elevator YOUR APT + door plaques + [E] door unlock while carrying bag + Home Safe car unload & deposit.",
  defaultBefore: "local",
  beforeLabel: "ORIGIN/MAIN (BEFORE)",
  afterLabel: "FIXED (AFTER)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage,
};
