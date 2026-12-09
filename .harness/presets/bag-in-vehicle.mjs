/* MONEY BAGS INTO VEHICLES — owner 2026-12-09: "i can grab a bag from a bank of
   money but i cant do anything with that money or put it into an open truck".

   Every plate PLAYS the real verbs on the live card: a $500k duffel is picked
   up by hand, the player walks to the vehicle, and the key the card shows is
   pressed as a KeyboardEvent (interactions.js's own listener fires the row).
   The same script runs on both sides; whatever the build cannot do simply
   does not happen, and the facts line says what the card offered. */

const subjects = [
  { id: "pickup-bed", label: "Duffels into a pickup's open bed",
    focus: "Three $500k duffels carried one at a time to the tailgate of a Bison Rampart; [E] (what the card offers there) each time." },
  { id: "car-boot", label: "Duffels into a sedan's boot",
    focus: "A Bison Vista: [E] lifts the lid, [E] again puts the bag in. Three bags." },
  { id: "drive-off", label: "Get in with the bag and drive 25 m",
    focus: "Carrying a duffel, get in the pickup, drive 25 m, get out. Where is the money?" },
  { id: "skim", label: "Take a stack to spend",
    focus: "A duffel on your shoulder: the Q wheel's Take $20,000 pockets a stack of it." },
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
  const rowsTxt = () => rows().map((r) => "[" + String(r.key).toUpperCase() + "] " + r.label).join("  ");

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
    if (CBZ.dayPhase) CBZ.dayPhase(0.3);
    step(40);
    const P = CBZ.player;
    const overlay = document.createElement("div");
    overlay.id = "__bagOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div><div data-card></div>";
    document.body.appendChild(overlay);
    S = window.__bagSeq = { overlay, home: { x: P.pos.x, y: P.pos.y || 0, z: P.pos.z }, cars: [] };
  }
  const P = CBZ.player;
  // ---- reset between plates ----
  if (P.driving && CBZ.cityExitVehicle) { try { CBZ.cityExitVehicle(); } catch (_) {} step(10); }
  if (CBZ.cashBags && CBZ.cashBags.clear) CBZ.cashBags.clear();
  for (const c of S.cars) { try { if (CBZ.cityScrapCar) CBZ.cityScrapCar(c); } catch (_) {} if (c.group && c.group.parent) c.group.parent.remove(c.group); }
  S.cars.length = 0;
  CBZ.game.cityHolstered = true; CBZ.game.cityMeleeWeapon = null;
  const H = S.home;
  // HARNESS TRAP: the city spawn is ~150 m up a tower, so a plate must stand
  // the player on the CAR's ground (S.gy), never on the spawn height.
  const place = (x, z, yaw) => {
    P.pos.set(x, S.gy != null ? S.gy : H.y, z);
    if (P.group) P.group.position.copy(P.pos);
    if (CBZ.cam && yaw != null) CBZ.cam.yaw = yaw;
    if (P.vel) P.vel.set(0, 0, 0);
  };
  const faceTo = (x, z) => Math.atan2(-(x - P.pos.x), -(z - P.pos.z));   // cam forward = (-sin yaw, -cos yaw)
  const carry = async () => {
    const b = CBZ.cashBags.spawn(P.pos.x + 0.6, P.pos.y, P.pos.z, 500000, { src: "preset", srcName: "the vault" });
    if (!b) return null;
    CBZ.cashBags.pickup(b);
    step(60);
    return b;
  };
  S.gy = null;
  const facts = [];
  const subject = input.subject;
  const before = input.side === "before";
  // a street near spawn running along z (the spawned vehicle points +z, its
  // tail at -z, and the drive plate rolls it 25 m up that street)
  if (!S.road) {
    S.road = { x: H.x + 6, z: H.z + 2 };
    if (CBZ.roadSegmentAt) {
      search: for (let r = 12; r <= 160; r += 6) {
        for (let a = 0; a < 24; a++) {
          const x = H.x + Math.cos(a / 24 * 6.2832) * r, z = H.z + Math.sin(a / 24 * 6.2832) * r;
          let seg = null; try { seg = CBZ.roadSegmentAt(x, z, 1.5); } catch (_) {}
          if (seg && seg.vertical) { S.road = { x: x, z: z }; break search; }
        }
      }
    }
  }
  const cx = S.road.x, cz = S.road.z;
  let car = null;
  let cam = null;

  try {
    if (subject.id === "pickup-bed" || subject.id === "car-boot") {
      const model = subject.id === "pickup-bed" ? "Bison Rampart" : "Bison Vista";
      car = CBZ.citySpawnOwnedCar(cx, cz, model);
      S.cars.push(car);
      step(10);
      S.gy = car.pos.y || 0;
      const n = 3;
      const st = CBZ.carTrunk && CBZ.carTrunk.standAt ? CBZ.carTrunk.standAt(car) : { x: cx, z: cz - 3.6, faceX: cx, faceZ: cz };
      let cardSeen = "";
      for (let i = 0; i < n; i++) {
        place(st.x - 1.2, st.z - 0.6, null);
        await carry();
        place(st.x, st.z, null);
        if (CBZ.cam) CBZ.cam.yaw = faceTo(st.faceX, st.faceZ);
        step(8);
        cardSeen = cardSeen || rowsTxt();
        if (i === 0) {
          const CB = CBZ.cashBags;
          let probe = "";
          try {
            const ls = CB.loadSpotNear ? CB.loadSpotNear(P.pos.x, P.pos.z, P.pos.y) : "noapi";
            const C = CB.cargoOf ? CB.cargoOf(car) : null;
            const sa = CBZ.carTrunk && CBZ.carTrunk.standAt ? CBZ.carTrunk.standAt(car) : null;
            probe = "probe: spot " + (ls && ls.car ? (ls.car === car ? "this car/" + ls.where : "other car") : String(ls)) +
              " · inList " + (CBZ.cityCars.indexOf(car) >= 0) + " · dy " + ((car.pos.y || 0) - P.pos.y).toFixed(2) +
              " · v " + (car.v || 0).toFixed(2) + "/" + Math.hypot(car.vx || 0, car.vz || 0).toFixed(2) +
              " · player " + !!car.player + " dead " + !!car.dead + " cine " + !!car._cineLocked +
              " · cargo " + (C ? ((C.trunk ? C.trunk.kind + ":" + C.trunk.slots.length : "notrunk") + "/cab:" + C.cab.slots.length) : "null") +
              " · stand d " + (sa ? Math.hypot(sa.x - P.pos.x, sa.z - P.pos.z).toFixed(2) : "none") +
              " · center d " + Math.hypot(car.pos.x - P.pos.x, car.pos.z - P.pos.z).toFixed(2) +
              " · carried " + !!CB.carried() + " · lidShut " + (CB.lidShut ? CB.lidShut(car) : "?");
          } catch (e) { probe = "probe ERR " + (e && e.message); }
          facts.push(probe);
        }
        key("e"); step(24);
        const after1 = rowsTxt();
        if (CBZ.cashBags.carried()) { key("e"); step(24); }   // first press lifted a lid
        if (i === 0) facts.push("card at the tail: " + (cardSeen || "none"), after1 && after1 !== cardSeen ? "then: " + after1 : "");
        if (CBZ.cashBags.carried()) { facts.push("bag " + (i + 1) + " still on the shoulder"); break; }
      }
      const inV = CBZ.cashBags.inVehicle ? CBZ.cashBags.inVehicle(car).length : 0;
      facts.push("bags in the " + (subject.id === "pickup-bed" ? "bed" : "boot") + ": " + inV,
        "carried: " + (CBZ.cashBags.carried() ? "yes" : "no"));
      // step the player out of frame-line and look down into the box over the tail
      place(st.x - 2.2, st.z - 1.6, null);
      step(4);
      const f = (CBZ.carTrunk && CBZ.carTrunk.frame) ? CBZ.carTrunk.frame(car) : ((car.group.userData && car.group.userData.carVisual) || car.group);
      f.updateWorldMatrix(true, false);
      const T = CBZ.carTrunk.of(car);
      const tgt = new THREE.Vector3(0, (T ? T.floorY : 0.8) + 0.1, T ? T.zc : -1.4).applyMatrix4(f.matrixWorld);
      const eye = new THREE.Vector3(-1.6, (T ? T.floorY : 0.8) + 2.1, (T ? T.zc : -1.4) - 3.4).applyMatrix4(f.matrixWorld);
      cam = { eye, tgt, fov: 46 };
    } else if (subject.id === "drive-off") {
      car = CBZ.citySpawnOwnedCar(cx, cz, "Bison Rampart");
      S.cars.push(car);
      step(10);
      S.gy = car.pos.y || 0;
      place(cx - 2.2, cz, null);
      const b = await carry();
      const was = { x: P.pos.x, z: P.pos.z };
      CBZ.cityEnterVehicle(car);
      step(60);
      facts.push("driving: " + !!P.driving, "after getting in, carried: " + (CBZ.cashBags.carried() ? "yes" : "no"));
      // drive 25 m up the road
      car.pos.z += 25; car.group.position.copy(car.pos);
      step(20);
      if (CBZ.cityExitVehicle) CBZ.cityExitVehicle();
      step(30);
      const L = CBZ.cashBags.list();
      const bb = L[0];
      const where = !bb ? "gone" : bb.car ? "in the pickup (" + (CBZ.cashBags.placeName ? CBZ.cashBags.placeName(bb) : "?") + ")" :
        Math.hypot(bb.x - was.x, bb.z - was.z) < 4 ? "on the road where you got in" : "on the ground";
      facts.push("the money now: " + where);
      // walk round to the passenger door: what does the card offer?
      const hh = car.group.rotation.y;
      place(car.pos.x + Math.cos(hh) * 1.45, car.pos.z - Math.sin(hh) * 1.45, null);
      if (CBZ.cam) CBZ.cam.yaw = faceTo(car.pos.x, car.pos.z);
      step(30);
      facts.push("card at the door: " + (rowsTxt() || "none"));
      const near = CBZ.cashBags.inVehicleNearest ? CBZ.cashBags.inVehicleNearest(P.pos.x, P.pos.z, 2.6, P.pos.y) : null;
      const au = CBZ.interactAudit ? CBZ.interactAudit() : {};
      facts.push("probe: bag in reach " + !!near + " · card kind " + au.kind + " · candidates " + au.candidates +
        " · car.player " + !!car.player + " · state " + CBZ.game.state + " · doorArc " + !!P._doorArc);
      if (near && rowsTxt()) { key("e"); step(40); facts.push("after [E]: carried " + (CBZ.cashBags.carried() ? "yes" : "no")); }
      place(car.pos.x + 3.5, car.pos.z - 4, null);
      step(4);
      // wide: the spot you got in at, and the pickup up the road
      cam = { eye: new THREE.Vector3(cx - 11, S.gy + 9, cz - 7), tgt: new THREE.Vector3(cx, S.gy + 0.4, cz + 11), fov: 52 };
    } else if (subject.id === "skim") {
      place(cx - 2, cz, null);
      const b = await carry();
      step(8);
      const card = rowsTxt();
      const c0 = CBZ.game.cash | 0, a0 = b ? b.amount : 0;
      const I = CBZ.interactions, cand = I && I.currentCand ? I.currentCand() : null;
      const wheel = cand && I.wheelOf ? I.wheelOf(cand) : [];
      const sk = wheel.find((w) => /^Take /.test(String(w.label || "")));
      if (sk && I.fireOn) I.fireOn(cand, sk.opt);
      step(6);
      facts.push("Q wheel: " + (wheel.map((w) => w.label).join(" | ") || "none"));
      facts.push("card: " + (card || "none"), "wallet " + c0.toLocaleString() + " → " + (CBZ.game.cash | 0).toLocaleString(),
        "bag " + a0.toLocaleString() + " → " + (b ? b.amount : 0).toLocaleString());
      const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
      cam = { eye: new THREE.Vector3(P.pos.x - Math.sin(yaw) * -3.2 + 1.4, H.y + 2.2, P.pos.z - Math.cos(yaw) * -3.2),
              tgt: new THREE.Vector3(P.pos.x, H.y + 1.2, P.pos.z), fov: 50 };
    }
  } catch (e) {
    facts.push("ERR " + (e && e.message));
  }
  if (!cam) cam = { eye: new THREE.Vector3(cx - 8, H.y + 6, cz - 8), tgt: new THREE.Vector3(cx, H.y + 0.5, cz), fov: 50 };

  // render from the plate camera
  for (const child of Array.from(document.body.children)) {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    if (child === canvas || (canvas && child.contains && child.contains(canvas)) || child.id === "__bagOverlay") continue;
    child.style.visibility = "hidden";
  }
  const aspect = (CBZ.renderer.domElement.width || 1180) / Math.max(1, CBZ.renderer.domElement.height || 700);
  const camera = new THREE.PerspectiveCamera(cam.fov, aspect, 0.1, 2400);
  camera.position.copy(cam.eye); camera.lookAt(cam.tgt); camera.updateMatrixWorld();
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  CBZ.renderer.render(CBZ.scene, camera);

  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:20px;left:24px;padding:7px 11px;border-radius:7px;background:${before ? "#3b6ea5" : "#d95b1e"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:56px;left:24px;font-size:22px;font-weight:800;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:88px;left:26px;color:#d0dde7;font-size:12px;max-width:650px;line-height:1.42";
  const ff = facts.filter(Boolean);
  q("facts").innerHTML = ff.map((s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")).join("<br>");
  q("facts").style.cssText = "position:absolute;left:24px;bottom:22px;font:13px ui-monospace,SFMono-Regular,Menlo,monospace;color:#ffe09e;max-width:1100px;line-height:1.5;background:rgba(0,0,0,.45);padding:8px 10px;border-radius:6px";
  return { ok: true, facts: ff };
}

export default {
  id: "bag-in-vehicle",
  title: "Gang City: money bags into vehicles (bed, boot, cab) + take a stack",
  description: "Plays the real card verbs with a $500k duffel: load a pickup bed, a sedan boot, get in with it and drive, and pocket a stack.",
  defaultBefore: "local",
  beforeLabel: "GITHUB MAIN",
  afterLabel: "FIX",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage,
};
