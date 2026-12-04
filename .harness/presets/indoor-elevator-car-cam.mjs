/* GANG CITY: INDOOR ELEVATOR, ROOFTOP & FIRST-FLOOR CAR CAMERA CONTAINMENT
   Before/after storyboard photographing the REAL third-person camera (never
   manually posed — only CBZ.player / CBZ.cityEnterVehicle / CBZ.cam.yaw/pitch
   are driven and systems/camera.js solves every frame) across:
     1. Rooftop Elevator (doors open, arriving at the roof of the Spire)
     2. Rooftop Elevator (doors closed, inside cab at roof landing)
     3. Ground Lobby Elevator (doors open, standing inside lobby cab)
     4. Downtown Tower Rooftop Elevator (second tower, angled view inside cab)
     5. Car on 1st Floor of a Dealership Showroom (3.0 m ceiling)
     6. Car on 1st Floor of the Spire Mega-Tower Parking Deck (3.0 m ceiling)
     7. Control: Outdoor Street Car Chase (unchanged 9.5 m back / 10.0 m up) */

const subjects = [
  {
    id: "tower2-rooftop-elevator",
    label: "Rooftop Elevator — Doors Open (Downtown Tower)",
    kind: "elevator",
    tower: "other",
    stop: "roof",
    doorsOpen: true,
    yawOff: -0.35,
    focus: "Arriving at a downtown tower rooftop inside the elevator cab facing out the open doors onto the roof. BEFORE: missing cab/penthouse back-wall & ceiling colliders + minCam=1.6m throw the camera 3.36 m outside the rooftop penthouse into open air. AFTER: camera stays strictly inside the cab looking out onto the rooftop.",
  },
  {
    id: "rooftop-elevator-closed",
    label: "Rooftop Elevator — Doors Closed (Mid-Ride)",
    kind: "elevator",
    tower: "other",
    stop: "roof",
    doorsOpen: false,
    yawOff: 0.42,
    focus: "Riding inside the sealed elevator cab with the steel doors shut, turned toward the floor button panel and closed leaves. BEFORE: camera escapes through the uncollided rooftop cab wall/ceiling outside the elevator. AFTER: camera stays strictly inside the lit sealed cab.",
  },
  {
    id: "lobby-elevator-open",
    label: "Ground Lobby Elevator — Doors Open",
    kind: "elevator",
    tower: "spire",
    stop: "ground",
    doorsOpen: true,
    yawOff: 0,
    focus: "Standing inside the Spire ground-floor lobby elevator facing out into the lobby. BEFORE: carved shaft leaves no cab ceiling (roomCeil=6 m, encK=0) and minCam=1.6 m shoves the camera outside the building exterior wall. AFTER: camera stays cleanly inside the cab looking out at the lobby and parked cars.",
  },
  {
    id: "rooftop-elevator-open",
    label: "Spire Rooftop Elevator — Doors Open",
    kind: "elevator",
    tower: "spire",
    stop: "roof",
    doorsOpen: true,
    yawOff: 0,
    focus: "Inside the Spire Mega-Tower rooftop elevator cab. BEFORE: camera hangs 3.33 m outside the rear of the rooftop penthouse in open sky 52 storeys up. AFTER: camera stays 100% inside the cab looking out the open doorway.",
  },
  {
    id: "showroom-car-1st-floor",
    label: "Car on 1st Floor — Dealership Showroom",
    kind: "car",
    where: "carlot",
    focus: "Seated in a real drivable car on the first floor of a car dealership (3.0 m ceiling). BEFORE: driving chase camera blindly sits 9.5 m back and 10.0 m up — on the roof of the building, car invisible. AFTER: indoor garage chase drops smoothly under the 3.0 m ceiling and inside showroom walls/glass.",
  },
  {
    id: "megatower-deck-car-1st-floor",
    label: "Car on 1st Floor — Spire Parking Deck",
    kind: "car",
    where: "deck",
    focus: "Seated in a parked car on the Spire Mega-Tower ground-floor deck under the 3.0 m slab. BEFORE: chase camera goes 10 m up through multiple floors into an upper-storey wall. AFTER: camera stays cleanly under the ground-floor ceiling and inside the deck walls framing the whole car.",
  },
  {
    id: "outdoor-street-car-control",
    label: "Control — Outdoor Street Car Chase",
    kind: "car",
    where: "street",
    focus: "Control shot driving on an open downtown street. Both builds must keep the exact classic outdoor GTA chase framing (~9.5 m back, ~10.0 m high) with zero unintended pull-in.",
  },
];

async function stageIndoorCam(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__indoorCamOverlay") continue;
      child.style.visibility = "hidden";
    }
  };
  const tick = (n) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (CBZ.player) {
        CBZ.player.hp = Math.max(CBZ.player.hp || 100, 95);
        CBZ.player.dead = false;
      }
      CBZ.stepSim(1 / 60);
    }
  };
  const syncSky = () => {
    if (typeof CBZ.skySync === "function") CBZ.skySync();
    if (typeof CBZ.sightPublish === "function") CBZ.sightPublish();
  };

  let S = window.__indoorCamSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    if (CBZ.weather) { CBZ.weather.rain = 0; CBZ.weather.fog = 0; CBZ.weather.clouds = 0.2; }
    await wait(300);
    // Burn off the 3.55s arrival intro so the real third-person camera owns the lens
    tick(320);
    if (CBZ.setFPS) try { CBZ.setFPS(false); } catch (_) {}
    if (CBZ.cityCam) CBZ.cityCam.fp = false;
    if (CBZ.carFpSetView) try { CBZ.carFpSetView(false); } catch (_) {}
    if (CBZ.citySpawnIndoorCars) try { CBZ.citySpawnIndoorCars(); } catch (_) {}
    tick(40);

    // Discover real elevators & real 1st-floor indoor cars deterministically
    const elevs = (CBZ.cityElevators && CBZ.cityElevators()) || [];
    const mega = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const megaB = mega && mega.lot && mega.lot.building;
    const spireEl = elevs.find((e) => e && e.b && (e.b === megaB || e.b.hangar)) || elevs[0] || null;
    // Pick a second distinct elevator tower (preferring a compact or mid-tall tower)
    const otherEl = elevs.find((e) => e && e !== spireEl && e.stops && e.stops.length >= 2) || spireEl;

    // Ensure indoor cars are spawned and find a 1st-floor dealership showroom car + Spire deck car
    const A = CBZ.city && CBZ.city.arena;
    const lots = (A && A.lots) || [];
    const findLotOf = (x, z) => {
      for (const l of lots) {
        const b = l && l.building;
        if (!b) continue;
        if (Math.abs(x - b.ox) <= b.w / 2 + 0.5 && Math.abs(z - b.oz) <= b.d / 2 + 0.5) return l;
      }
      return null;
    };
    const cars = CBZ.cityCars || [];
    let carlotCar = null, carlotLot = null;
    let deckCar = null, deckLot = null;
    for (const c of cars) {
      if (!c || c.dead || !c._indoorCar) continue;
      if ((c._indoorFloorY != null ? c._indoorFloorY : c.pos.y) > 1.2) continue;
      if (!carlotCar && c._indoorKind === "carlot") {
        const l = findLotOf(c.pos.x, c.pos.z);
        if (l && l.building) { carlotCar = c; carlotLot = l; }
      }
      if (!deckCar && c._indoorKind === "deck") {
        const l = findLotOf(c.pos.x, c.pos.z);
        if (l && l.building) { deckCar = c; deckLot = l; }
      }
    }
    // If dealership showroom cars were lazy-queued, visit the first carlot lot to wake & spawn them
    if (!carlotCar) {
      const cl = lots.find((l) => l && l.kind === "carlot" && l.building);
      if (cl) {
        CBZ.player.pos.set(cl.cx, 0.2, cl.cz);
        if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
        tick(20);
        if (CBZ.citySpawnIndoorCars) try { CBZ.citySpawnIndoorCars(); } catch (_) {}
        tick(10);
        for (const c of CBZ.cityCars || []) {
          if (!c || c.dead || !c._indoorCar || c._indoorKind !== "carlot") continue;
          if ((c._indoorFloorY != null ? c._indoorFloorY : c.pos.y) > 1.2) continue;
          const l = findLotOf(c.pos.x, c.pos.z);
          if (l && l.building) { carlotCar = c; carlotLot = l; break; }
        }
      }
    }
    // Spawn a dedicated outdoor control car on a wide open downtown street
    let streetCar = null;
    if (CBZ.cityAddParkedCar) {
      const candidates = [[10, -700], [0, -700], [20, -680], [0, 0]];
      for (const [sx, sz] of candidates) {
        const y = A && A.groundHeightAt ? (A.groundHeightAt(sx, sz) || 0) : 0;
        const c = CBZ.cityAddParkedCar(sx, sz, 0, { force: true });
        if (c) { streetCar = c; c.pos.set(sx, y, sz); c._noParkReclaim = true; break; }
      }
    }

    const overlay = document.createElement("div");
    overlay.id = "__indoorCamOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__indoorCamSeq = { overlay, spireEl, otherEl, carlotCar, carlotLot, deckCar, deckLot, streetCar };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const sub = input.subject;
  const P = CBZ.player;
  const cam = CBZ.camera;
  cam.aspect = input.width / input.height;
  cam.updateProjectionMatrix();

  // Always start cleanly out of any previous car and in third-person
  if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (_) {} }
  if (P.driving) { P.driving = false; P._vehicle = null; }
  if (CBZ.carFpSetView) try { CBZ.carFpSetView(false); } catch (_) {}
  if (CBZ.setFPS) try { CBZ.setFPS(false); } catch (_) {}
  if (CBZ.cityCam) CBZ.cityCam.fp = false;
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = true;
  if (CBZ.cityClearStars) try { CBZ.cityClearStars(); } catch (_) {}
  tick(4);

  const restPitch = (CBZ.CITY_TP && CBZ.CITY_TP.PITCH != null) ? CBZ.CITY_TP.PITCH : 0.10;
  let floorY = 0;
  let pivX = 0, pivY = 1.6, pivZ = 0;
  let camOutsideM = 0;
  let extraFacts = {};

  if (sub.kind === "elevator") {
    const el = sub.tower === "spire" ? S.spireEl : S.otherEl;
    if (!el || !el.stops || !el.stops.length) return { ok: false, err: "no elevator found" };
    const stIdx = sub.stop === "roof" ? el.stops.length - 1 : 0;
    const st = el.stops[stIdx];
    // Set door state explicitly and keep LiftCore in the matching state (mid-ride
    // when closed so LiftCore's anti-entombment rescue doesn't reopen the leaves)
    const r = st.rig;
    const applyDoorState = () => {
      if (el.m) {
        if (sub.doorsOpen) {
          el.m.st = "open"; el.m.at = stIdx; el.m.dest = -1; el.m.t = 0;
        } else {
          el.m.st = "ride"; el.m.at = stIdx; el.m.dest = stIdx === 0 ? el.stops.length - 1 : 0;
          el.m.moved = false; el.m.t = 0.25;
        }
      }
      if (r) {
        r.target = sub.doorsOpen ? 1 : 0;
        r.open = sub.doorsOpen ? 1 : 0;
        r.autoClose = null;
        const tv = r.trav || 0.62;
        for (const L of r.leaves || []) {
          L.m.position.x = L.baseX + L.sx * tv * r.open;
          L.m.position.z = L.baseZ + L.sz * tv * r.open;
        }
        if (r.col) {
          r.solid = !sub.doorsOpen;
          if (sub.doorsOpen) { r.col.y0 = 1e9; r.col.y1 = 1e9 + 1; }
          else { r.col.y0 = r.cy0; r.col.y1 = r.cy1; }
        }
      }
    };
    applyDoorState();
    // Place the player right in the center of the elevator cab facing out the doors
    const center = st.pt(0, st.door * 0.50);
    floorY = st.floor;
    P.pos.set(center.x, st.floor + 0.04, center.z);
    P.vy = 0; P.grounded = true; P.crouch = false; P.prone = false;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    const outYaw = Math.atan2(-st.fwd.x, -st.fwd.z) + (sub.yawOff || 0);
    CBZ.cam.yaw = outYaw;
    CBZ.cam.pitch = restPitch;
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    // Settle real camera for 120 frames (2 s) while keeping the player stationary in cab
    for (let i = 0; i < 120; i++) {
      P.pos.set(center.x, st.floor + 0.04, center.z);
      P.vy = 0; P.grounded = true;
      CBZ.cam.yaw = outYaw;
      CBZ.cam.pitch = restPitch;
      applyDoorState();
      tick(1);
    }
    pivX = P.pos.x; pivY = P.pos.y + 1.55; pivZ = P.pos.z;

    // Measure exact escape outside the cab interior box in cab-local coords!
    // Cab interior: dep in [0.0, st.door + (open ? 0.45 : 0.05)], |lat| <= st.half + 0.16, y in [st.base, st.base + 2.48]
    const cl = st.loc(cam.position.x, cam.position.z);
    const maxLat = (st.half || 0.9) + 0.16;
    const maxDep = st.door + (sub.doorsOpen ? 0.45 : 0.05);
    const outBack = Math.max(0, 0.0 - cl.dep);
    const outFront = Math.max(0, cl.dep - maxDep);
    const outSide = Math.max(0, Math.abs(cl.lat) - maxLat);
    const outTop = Math.max(0, cam.position.y - (st.base + 2.48));
    const outBot = Math.max(0, st.base - cam.position.y);
    camOutsideM = Math.hypot(outBack + outFront, outSide, outTop + outBot);
    extraFacts = {
      cabDep: cl.dep.toFixed(2) + "m",
      cabLat: cl.lat.toFixed(2) + "m",
      outM: camOutsideM.toFixed(2) + "m",
    };
  } else if (sub.kind === "car") {
    let car = null, bld = null;
    if (sub.where === "carlot") { car = S.carlotCar; bld = S.carlotLot && S.carlotLot.building; }
    else if (sub.where === "deck") { car = S.deckCar; bld = S.deckLot && S.deckLot.building; }
    else { car = S.streetCar; bld = null; }
    if (!car) return { ok: false, err: "no car found for " + sub.where };
    if (CBZ.cityMaterializeCar) try { CBZ.cityMaterializeCar(car); } catch (_) {}
    // Teleport player next to car so streaming/waking settles, then board via real API
    P.pos.set(car.pos.x, car.pos.y, car.pos.z);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    tick(10);
    if (CBZ.cityEnterVehicle) CBZ.cityEnterVehicle(car, { instant: true });
    if (CBZ.carFpSetView) try { CBZ.carFpSetView(false); } catch (_) {}
    if (CBZ.cityClearStars) try { CBZ.cityClearStars(); } catch (_) {}
    const carYaw = (car.heading || 0) + Math.PI;
    CBZ.cam.yaw = carYaw;
    CBZ.cam.pitch = 0.1;
    // Settle real driving chase camera for 120 frames (2 s) with car parked still
    const sx = car.pos.x, sy = car.pos.y, sz = car.pos.z, sh = car.heading || 0;
    for (let i = 0; i < 120; i++) {
      car.v = 0; car.vx = 0; car.vz = 0;
      car.pos.set(sx, sy, sz);
      car.heading = sh;
      P.pos.set(sx, sy, sz);
      CBZ.cam.yaw = carYaw;
      tick(1);
    }
    floorY = sy;
    pivX = sx; pivY = sy + 1.42; pivZ = sz;
    if (bld) {
      // 1st-floor building interior bounds: [ox - w/2, ox + w/2] x [oz - d/2, oz + d/2] x [0, FH=3.2]
      const outX = Math.max(0, Math.abs(cam.position.x - bld.ox) - bld.w / 2);
      const outZ = Math.max(0, Math.abs(cam.position.z - bld.oz) - bld.d / 2);
      const ceilTop = (bld.FH || 3.2);
      const outY = Math.max(0, cam.position.y - ceilTop);
      camOutsideM = Math.hypot(outX, outZ, outY);
      extraFacts = {
        camY: cam.position.y.toFixed(2) + "m",
        ceil: ceilTop.toFixed(1) + "m",
        outM: camOutsideM.toFixed(2) + "m",
      };
    } else {
      camOutsideM = 0;
      extraFacts = {
        camY: cam.position.y.toFixed(2) + "m",
        back: Math.hypot(cam.position.x - sx, cam.position.z - sz).toFixed(1) + "m",
      };
    }
  }

  // Independent line-of-sight check: does a ray from player/car pivot to the
  // rendered camera hit ANY solid LOS wall/slab between them?
  let wallBlocked = 0;
  {
    const dir = new T.Vector3(cam.position.x - pivX, cam.position.y - pivY, cam.position.z - pivZ);
    const dist = dir.length();
    if (dist > 0.15 && CBZ.losBlockers && CBZ.losBlockers.length) {
      dir.divideScalar(dist);
      const rc = new T.Raycaster(new T.Vector3(pivX, pivY, pivZ), dir, 0.05, dist - 0.05);
      const h = CBZ.losRaycast ? CBZ.losRaycast(rc, CBZ.losBlockers) : rc.intersectObjects(CBZ.losBlockers, false);
      if (h && h.length > 0) wallBlocked = 1;
    }
  }
  const camDistM = Math.hypot(cam.position.x - pivX, cam.position.y - pivY, cam.position.z - pivZ);
  const camHeightOverFloorM = cam.position.y - floorY;

  cam.updateMatrixWorld(true);
  syncSky();
  hideHud();
  CBZ.renderer.render(CBZ.scene, cam);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:20px;left:24px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:56px;left:24px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:740px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:88px;left:26px;color:#d6e4ee;font-size:12px;font-weight:550;max-width:740px;line-height:1.4";
  const badgeColor = camOutsideM > 0.05 || wallBlocked ? "#ff9b9b" : "#9fe8c3";
  q("facts").textContent = Object.entries(Object.assign({
    wallBlocked: wallBlocked ? "YES" : "no",
    hFloor: camHeightOverFloorM.toFixed(2) + "m",
    dist: camDistM.toFixed(2) + "m",
  }, extraFacts)).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = `position:absolute;right:24px;top:22px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:${badgeColor};text-align:right;background:rgba(0,0,0,.45);padding:5px 9px;border-radius:6px`;

  return {
    ok: true,
    cam: [+cam.position.x.toFixed(2), +cam.position.y.toFixed(2), +cam.position.z.toFixed(2)],
    metrics: {
      camOutsideM: +camOutsideM.toFixed(2),
      camWallBlocked: wallBlocked,
      camHeightOverFloorM: +camHeightOverFloorM.toFixed(2),
      camDistM: +camDistM.toFixed(2),
    },
  };
}

export default {
  id: "indoor-elevator-car-cam",
  title: "Gang City: Elevator, Rooftop & 1st-Floor Car Camera Containment",
  description: "Seals elevator cab back walls/ceilings and rooftop penthouses, fixes near-wall sweep skipping and minCam wall-push, and adds indoor ceiling + wall containment to the vehicle chase camera while preserving outdoor street driving.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · FIXED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    camOutsideM: { label: "Camera Escape Outside (m)", better: "lower" },
    camWallBlocked: { label: "Wall Between Cam & Player", better: "lower" },
    camHeightOverFloorM: { label: "Cam Height Over Floor (m)", better: "neutral" },
    camDistM: { label: "Cam Distance (m)", better: "neutral" },
  },
  subjects,
  stage: stageIndoorCam,
};
