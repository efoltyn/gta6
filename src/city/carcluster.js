/* ============================================================
   city/carcluster.js — THE INSTRUMENT CLUSTER.

   The speed, and the tank when it matters (city/fuel.js).

   WHY THIS IS NOT A HUD DOCTRINE VIOLATION
   ----------------------------------------
   CLAUDE.md is strict: the killfeed is the ONLY sanctioned popup, and rich
   information belongs in the phone rather than on floating cards. That rule
   is about POPUPS — transient cards that appear, say something, and leave.
   This is an instrument cluster: it exists only while you are driving, it
   never announces anything, and it is a sibling of the money and wanted
   readouts that already live permanently on screen. The cockpit wave settled
   the same question the same way for aircraft: instruments that belong to the
   vehicle are not notifications. It is gated to cars — aircraft already have
   real diegetic glass in city/cockpit*.js, and this must never fight it.

   WHERE THE NUMBERS COME FROM — no invention, no fictions
   -------------------------------------------------------
   • SPEED: vehicles.js:68 states the sim's own conversion in a comment —
     1 unit ≈ 2.4 mph, sedan top ≈ 35u ≈ 80 mph. That is the codebase's
     authority on its own scale, so it is used verbatim rather than guessed.
   • FUEL: CBZ.vehicleFuel(car), the one read city/fuel.js publishes.
   • NO SPEED LIMIT. Owner, 2026-12-25: "speed limit showing on the screen when
     driving instead of just speed limit signs on the road, I hate non necessary
     hud". The limit stands on a post beside the road (world/street_furniture.js in
     the streets, city/highways.js limitSigns on the highways), where it is read by
     looking at the road. The tank is drawn only when it is low, or for the first
     seconds behind the wheel, as one glances at it on getting in.
   • Anything the game does not simulate is NOT drawn. The cockpit wave had to
     tear a fuel needle off the prop panel because it sat on F forever with no
     fuel model behind it; that is the trap, and CLAUDE.md bans it by name.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  CBZ.CONFIG = CBZ.CONFIG || {};

  if (CBZ.CONFIG.CAR_CLUSTER == null) CBZ.CONFIG.CAR_CLUSTER = true;
  // "mph" or "kmh". The sim's native scale is documented in mph, so that is
  // the default; kmh is a straight conversion, not a second calibration.
  if (CBZ.CONFIG.CAR_CLUSTER_UNIT == null) CBZ.CONFIG.CAR_CLUSTER_UNIT = "mph";

  const MPH_PER_UNIT = 2.4;          // vehicles.js:68 — the repo's own figure
  const on = () => CBZ.CONFIG.CAR_CLUSTER !== false;

  /* ---- THE PANEL -------------------------------------------------------- */
  let el = null, elSpeed = null, elUnit = null, gotIn = 0, wasCar = null;
  let elFuelFill = null, elFuelWrap = null, elFuelRow = null, elFuelTag = null, elGear = null;
  let lastFP = "";

  function build() {
    if (el) return el;
    const css = document.createElement("style");
    css.textContent = [
      "#cCluster{position:fixed;right:14px;bottom:92px;z-index:44;display:none;",
      "font-family:ui-monospace,Menlo,monospace;color:#e8edf5;pointer-events:none;",
      "text-align:right;text-shadow:0 1px 3px rgba(0,0,0,.75)}",
      "#cCluster .row{display:flex;align-items:flex-end;justify-content:flex-end;gap:10px}",
      "#cSpeed{font-size:44px;font-weight:700;line-height:.92;letter-spacing:-1px;",
      "font-variant-numeric:tabular-nums}",
      "#cSpeedU{font-size:12px;opacity:.62;letter-spacing:1px;padding-bottom:6px}",
      "#cGear{font-size:13px;opacity:.7;padding-bottom:7px;min-width:16px}",
      "#cFuelRow{margin-top:7px;display:flex;justify-content:flex-end;align-items:center;gap:6px;font-size:10.5px;letter-spacing:.08em;opacity:.82}",
      "#cCluster.lowfuel #cFuelRow{color:#ffb347;opacity:1;font-weight:700;animation:cFuelPulse .9s ease-in-out infinite}",
      "#cCluster.dry #cFuelRow{color:#ff5454;opacity:1;font-weight:800;animation:cFuelPulse .55s ease-in-out infinite}",
      "@keyframes cFuelPulse{0%,100%{opacity:1}50%{opacity:.45}}",
      "#cFuel{margin-top:4px;width:136px;height:7px;border-radius:4px;margin-left:auto;",
      "background:rgba(255,255,255,.16);overflow:hidden}",
      "#cFuelF{height:100%;width:100%;background:#68c08a;transition:width .25s linear}",
      "#cCluster.lowfuel #cFuelF{background:#e0913c}",
      "#cCluster.dry #cFuelF{background:#cf2b2b}",
      // TOUCH: systems/touch_vehicle.js already owns a real racing dial in
      // this corner, so the cluster gives up the speed readout rather than
      // stack a second speedometer beside the first — and keeps the two
      // thing that dial does NOT show, the fuel.
      "#cCluster.handoff{bottom:auto;top:96px}",
      "#cCluster.handoff #cSpeed,#cCluster.handoff #cSpeedU,#cCluster.handoff #cGear{display:none}",
    ].join("");
    document.head.appendChild(css);

    el = document.createElement("div");
    el.id = "cCluster";
    el.innerHTML =
      '<div class="row">' +
        '<span id="cGear"></span>' +
        '<span id="cSpeed">0</span>' +
        '<span id="cSpeedU">MPH</span>' +
      "</div>" +
      '<div id="cFuelRow"><span id="cFuelTag">FUEL</span></div>' +
      '<div id="cFuel"><div id="cFuelF"></div></div>';
    document.body.appendChild(el);
    elSpeed = el.querySelector("#cSpeed");
    elUnit = el.querySelector("#cSpeedU");
    elFuelFill = el.querySelector("#cFuelF");
    elFuelWrap = el.querySelector("#cFuel");
    elFuelRow = el.querySelector("#cFuelRow");
    elFuelTag = el.querySelector("#cFuelTag");
    elGear = el.querySelector("#cGear");
    return el;
  }

  /* Only cars. Aircraft have real diegetic instruments (city/cockpit*.js) and
     a second readout fighting them would be worse than none. A boat has this
     one too, in knots. */
  function clusterCar() {
    const P = CBZ.player;
    if (!P || !P.driving || P.dead) return null;
    const car = P._vehicle;
    if (!car) return null;
    if (CBZ.cityPaxNpcRide && CBZ.cityPaxNpcRide(car)) return null;     // the tank is the business of whoever drives
    if (P._aircraft || car.isAircraft) return null;
    return car;
  }

  CBZ.onAlways(CBZ.PRIO && CBZ.PRIO.LATE ? CBZ.PRIO.LATE - 2 : 88, function () {
    if (!on()) { if (el) el.style.display = "none"; return; }
    const g = CBZ.game;
    if (!g || g.mode !== "city") { if (el) el.style.display = "none"; return; }
    const car = clusterCar();
    if (!car) { if (el) el.style.display = "none"; return; }
    build();
    el.style.display = "block";

    /* ADOPTED: vehicles.js owns the one conversion now (CBZ.speedRead) — see
       its long note. This file's private `MPH_PER_UNIT = 2.4` was one of three
       different answers in the repo and overstated every speed by 7.3%; the `:`
       arm is the original body verbatim for a harness without vehicles.js.
       CAR_CLUSTER_UNIT still wins where it is set explicitly, so nobody's saved
       preference changes meaning. */
    if (CBZ.CONFIG.CAR_CLUSTER_UNIT != null) CBZ.CONFIG.CAR_SPEED_UNIT = CBZ.CONFIG.CAR_CLUSTER_UNIT;
    const kmh = CBZ.CONFIG.CAR_CLUSTER_UNIT === "kmh";
    const read = CBZ.speedRead ? CBZ.speedRead(car.v) : null;
    const mph = read ? read.mph : Math.abs(car.v || 0) * MPH_PER_UNIT;
    const boat = !!(car._playerCarFeel && car._playerCarFeel.marine), unit = boat ? "KN" : read ? read.unit : (kmh ? "KM/H" : "MPH");
    const shown = boat ? Math.round(Math.abs(car.v || 0) / 0.514444) : read ? read.n : Math.max(0, Math.round(kmh ? mph * 1.609 : mph));

    const nowS = performance.now() / 1000;
    if (car !== wasCar) { wasCar = car; gotIn = nowS; }
    const tank = CBZ.vehicleFuel ? CBZ.vehicleFuel(car) : null, f = tank && (tank.low || tank.empty || nowS - gotIn < 5) ? tank : null;
    const gear = car._gear != null ? car._gear : null;
    const gearTxt = (car.v || 0) < -0.4 ? "R" : (gear ? String(gear) : "");

    // Hand the speedometer over to the touch dial when that layer is live.
    const handoff = !!(CBZ.touchVehicleActive && CBZ.touchVehicleActive());

    // Repaint only when something visible changed — the killfeed's fingerprint
    // trick. A per-frame innerHTML write on a driving HUD is pure jank.
    // the UNIT joins the fingerprint: switching mph↔kmh at runtime changes the
    // label and can leave the number identical, and a repaint gate that cannot
    // see the label would keep drawing the old one.
    let fuelLabel = "";
    if (f) {
      const pct = Math.round(f.frac * 100);
      let near = null;
      if ((f.low || f.empty) && CBZ.nearestFuelStation && car.pos) {
        near = boat ? null : CBZ.nearestFuelStation(car.pos.x, car.pos.z);
        if (boat && CBZ.nearestBoatFuel) { const q = CBZ.nearestBoatFuel(car, car.pos.x, car.pos.z, 9000); if (q) near = { dist: Math.hypot(q.x - car.pos.x, q.z - car.pos.z) }; }
      }
      const dTxt = near ? ((boat ? " · FUEL DOCK " : " · GAS ") + Math.round(near.dist / 10) * 10 + "m") : "";
      fuelLabel = f.empty ? ("OUT OF GAS" + dTxt) : f.low ? ("LOW FUEL " + pct + "%" + dTxt) : ("FUEL " + pct + "%");
    }

    const fp = shown + "|" +
               (f ? Math.round(f.frac * 60) : -1) + "|" + fuelLabel + "|" + gearTxt + "|" + (handoff ? 1 : 0) +
               "|" + unit;
    if (fp === lastFP) return;
    lastFP = fp;

    elSpeed.textContent = String(shown);
    elUnit.textContent = unit;
    elGear.textContent = gearTxt;
    el.classList.toggle("handoff", handoff);

    if (f) {
      elFuelWrap.style.display = "block";
      if (elFuelRow) elFuelRow.style.display = "flex";
      if (elFuelTag) elFuelTag.textContent = fuelLabel;
      elFuelFill.style.width = (f.frac * 100).toFixed(1) + "%";
      el.classList.toggle("lowfuel", !!f.low && !f.empty);
      el.classList.toggle("dry", !!f.empty);
    } else {
      elFuelWrap.style.display = "none";
      if (elFuelRow) elFuelRow.style.display = "none";
    }
  });

  /* ---- ONE SPEED ON SCREEN --------------------------------------------------
     OWNER: "DRIVING A CAR THERES 2 SPEEDS SHOWN IN BOTTOM RIGHT FOR THE PLAYER."

     He is right, and it is worse than a duplicate: hud.js has carried its own
     `↠ NN` speed readout since long before this file existed, anchored at
     right / bottom:74px — eighteen pixels under this cluster's bottom:92px, in
     the same corner, drawing at the same time. They also DISAGREED about the
     unit (hud.js multiplies the sim unit by 3, this file by the 2.4 that
     vehicles.js:68 documents), so the two numbers were never even the same
     number. And because both elements are literally id="cSpeed", this file's
     `#cSpeed{font-size:44px}` rule was styling hud.js's span too.

     This is the ONE answer to "is a speed already on screen", so hud.js's
     readout can STAND DOWN rather than be deleted — which keeps the revert
     honest: turn CAR_CLUSTER off, or drop this file, and hud.js's speedometer
     comes back by itself with nothing else told. It reports true for the touch
     handoff as well: when systems/touch_vehicle.js's racing dial is live this
     cluster hides its own digits, but the speed IS on screen, and hud.js must
     stay down. Degrade-safe on the caller's side by feature detection. */
  CBZ.carClusterSpeedOwned = function () {
    if (!on()) return false;
    const g = CBZ.game;
    if (!g || g.mode !== "city") return false;
    return !!clusterCar();
  };

  CBZ.clusterAudit = function () {
    return {
      // how many speed readouts claim the driving corner right now. The whole
      // point of this wave: it may be 1 or 0, never 2.
      speedReadouts: (CBZ.carClusterSpeedOwned() ? 1 : 0) + (CBZ.hudSpeedShown && CBZ.hudSpeedShown() ? 1 : 0),
    };
  };
})();
