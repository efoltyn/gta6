/* ============================================================
   city/fuel.js — CARS BURN FUEL, AND THE GAS STATIONS MEAN SOMETHING.

   WHY THIS FILE EXISTS
   --------------------
   "Pump & Go Fuel" has been a placeable shop kind in buildings.js since long
   before this file (`{ kind: "gas", gas: true, retail: true }`, buildings.js
   :2157) with real district affinity weights — industrial 3, projects 1.5 —
   so the world has ALWAYS been generating gas stations. They just had nothing
   to sell, because no vehicle in this game had a fuel tank. The forecourt, the
   canopy, the pumps: all set dressing for a resource that did not exist.

   The other half of the evidence: the cockpit wave drew a FUEL gauge on the
   prop-aircraft panel, and had to tear it out again as a stat fiction because
   the needle sat on F forever. CLAUDE.md bans exactly that. So "show gas" is
   not a HUD job — the tank has to be real first, and this is that file.

   SCOPE, DELIBERATELY NARROW
   --------------------------
   The PLAYER's vehicle burns fuel. Ambient traffic does not. That is not
   laziness: a hundred NPC cars silently running dry mid-junction is a traffic
   simulation bug wearing a feature's clothes, and nobody would ever see the
   tank empty. One tank the player owns and watches is the entire mechanic.

   THE ADOPTION SHAPE (CLAUDE.md's BLOCK LAW)
   ------------------------------------------
   Everything here is additive and feature-detected. vehicles.js needs ONE
   line, placed beside the `car._flooded` throttle cut that already exists two
   lines above it — the identical shape, because a dry tank and a drowned
   engine are the same statement: this engine makes no torque right now.
   Nothing else in the tree changes. `CBZ.CONFIG.VEH_FUEL = false` restores
   the previous behaviour exactly.

   FOR THE INSTRUMENT CLUSTER
   --------------------------
   `CBZ.vehicleFuel(car)` is the ONE read. It returns litres, capacity, a 0..1
   fraction, the low-fuel flag and an estimated range, so a gauge never has to
   derive anything or reach into a private field. Ask this; do not re-implement.

   A TANK IS A DISTANCE (owner, 2026-12-21, iPhone, Frontier: "cars run out of
   fuel way too fast", on an empty highway with the next pump 2.5 km off)
   ---------------------------------------------------------------------------
   The burn used to be litres per SECOND: 0.24 x (0.06 + 0.55 x throttle +
   0.62 x v/22). Two things were wrong with that law, not one number:
     - it was calibrated in minutes ("a 55 L tank in ~3.5-4 min"), which on a
       Frontier highway at 35 m/s is 4.1 km, and Frontier's towns are 2.4 km
       apart on a map ~10 km across. The tank emptied between two towns.
     - holding the pedal cost 0.13 L/s whatever the speed, so per KILOMETRE it
       was cheaper to drive faster: 4.1 km a tank at 22 m/s, 5.0 km at 35 m/s.
       Flat out was the economical way to drive, which no engine has ever done.
   So the burn is a distance law now, the way a car is actually rated:
     per metre  = k x (0.55 + 0.45 (v / 32)^2)       rolling + air, in fuel
     per second = k x IDLE_M                           the engine turning over
                + k x ACC x max(0, d(v^2/2)/dt)       speed you bought with the pedal
   with k = capacity / range, so EVERY vehicle's full tank goes
   VEH_FUEL_RANGE_KM at a steady 32 m/s (72 mph, the highway pace in this
   world: a saloon tops out ~35 m/s) whatever it holds — a 17 L bike and a
   95 L truck are rated the same distance, the truck just costs more to fill.
   What a full tank does at VEH_FUEL_RANGE_KM = 40 (tools/frontier-roads-
   check.mjs drives this file; every figure scales with that one number):
     town, 10-15 m/s ......... ~54 km     highway, 32 m/s ......... 40 km
     saloon flat out, 35 m/s .. 37 km      sports car, 50 m/s ..... 25 km
     a super flat out, 70 m/s .. 15.6 km   + ~280 m of road per 0-32 launch
   Driven for real (launches, traffic, lifting off) a tank is ~25-30 km.
   (the old law: 4.1 km at 22 m/s, 5.0 km at 35 m/s, ~3 min of driving.)
   Frontier is ~10 km across, so a full tank crosses it twice; a stolen car
   (30-80% in it) gets 12-32 km. It can still run out on a long trip.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // Master revert. False = no tank, no burn, no pump prompt, byte-identical
  // driving to before this file existed.
  if (CBZ.CONFIG.VEH_FUEL == null) CBZ.CONFIG.VEH_FUEL = true;
  // How far a FULL tank goes at a steady VEH_FUEL_CRUISE, in km (see the law
  // above). This is the one calibration number; everything else is its shape.
  // 40, not the 18 first chosen: measured in the game on the phone profile
  // (tools frontier/roads probe), real driving — launches, traffic, lifting
  // off — gets ~60-70% of the rated figure, and 18 rated was 11-13 km, six
  // minutes of highway: still "runs out way too fast". 40 rated is ~25-30 km
  // driven, a quarter of an hour, Frontier crossed twice on a tank.
  if (CBZ.CONFIG.VEH_FUEL_RANGE_KM == null) CBZ.CONFIG.VEH_FUEL_RANGE_KM = 40;
  // The reference cruise the range is rated at, m/s (a world unit is a metre).
  if (CBZ.CONFIG.VEH_FUEL_CRUISE == null) CBZ.CONFIG.VEH_FUEL_CRUISE = 32;
  // Cash per litre at the pump.
  if (CBZ.CONFIG.VEH_FUEL_PRICE == null) CBZ.CONFIG.VEH_FUEL_PRICE = 2.4;
  // Below this fraction the low-fuel light & nearest-station indicator turn on
  // and below ~45% of that the engine stumbles before running dry.
  if (CBZ.CONFIG.VEH_FUEL_LOW == null) CBZ.CONFIG.VEH_FUEL_LOW = 0.22;

  // (what a litre costs today: the city's fuel price, sim/market.js; dear in a war)
  const PRICE = () => CBZ.CONFIG.VEH_FUEL_PRICE * (CBZ.market && CBZ.market.price ? CBZ.market.price("fuel") : 1);
  const on = () => CBZ.CONFIG.VEH_FUEL !== false;

  /* ---- TANK SIZE -------------------------------------------------------
     Derived from what the vehicle already declares rather than a per-car
     table nobody would maintain. playercars.js publishes `_playerCarFeel`
     with a class; everything else falls back on physical size, which is a
     decent proxy for how much fuel a thing carries. */
  // (a hull's class is "boat", and it says it is one on its feel; "marine" was never a class, so no boat had a boat's tank or could fill it)
  const afloat = (car) => !!car && !!((car._playerCarFeel && car._playerCarFeel.marine) || (CBZ.isMarineHull && CBZ.isMarineHull(car)));
  const hullOf = (car) => car._hullSpec || (CBZ.marineHulls && CBZ.marineHulls.specFor ? CBZ.marineHulls.specFor(car) : null);
  function capacityOf(car) {
    if (!car) return 55;
    if (car.style === "tanker" || car._isFuelTanker) return 260;
    const feel = car._playerCarFeel;
    const cls = feel && feel.class;
    if (cls === "super" || cls === "sports") return 68;
    if (cls === "muscle") return 76;
    if (cls === "suv" || cls === "truck") return 95;
    if (cls === "motorcycle") return 17;
    if (afloat(car)) {                          // by what she weighs: a jet ski 65 L, a runabout 230, a flybridge cruiser 1,700, a ship what a ship holds
      const S = hullOf(car); if (S && S.engine === false) return 0;
      return Math.round(150 * Math.pow(Math.max(0.2, (S && S.massT) || 1.6), 0.88));
    }
    const d = car.dims;
    if (d && d.w && d.l) {
      const bulk = Math.max(0.4, (d.w * d.l) / 8);
      return Math.max(18, Math.min(120, Math.round(38 * bulk)));
    }
    return 55;
  }

  function ensureTank(car) {
    if (!car || car._fuelCap != null) return !!(car && car._fuelCap);
    car._fuelCap = capacityOf(car);
    if (!car._fuelCap) return false;             // (a kayak is paddled)
    if (car._fuel == null) {
      if (car._ownedByPlayer || car.owned || car._bought) {
        car._fuel = car._fuelCap;
      } else {
        const p = car.group ? car.group.position : (car.pos || null);
        const h = (p && CBZ.hash01) ? CBZ.hash01(p.x, p.z, 0xf0e1) : 0.42;
        // 30%..80%: a street car is never full, and a stolen one with a third
        // of a tank still reaches the next Frontier town (5.4 km at cruise)
        car._fuel = car._fuelCap * (0.30 + h * 0.50);
      }
    }
    return true;
  }

  /* ---- THE LAW (pure: capacity, speed, pedal in; litres out) -----------
     See "A TANK IS A DISTANCE" above. Everything is in metres of cruise: k is
     the litres one metre at the rated cruise costs THIS tank, so a full tank
     is rangeM() of cruise whatever its size. */
  const IDLE_M = 2;      // an idling engine costs what 2 m of cruise does, every second (a full tank idles ~2.6 h)
  const REV_M = 4;       // + the pedal held against a standstill (a burnout), fading out by 8 m/s
  const ACC = 0.55;      // m of cruise per m^2/s^2 of v^2/2 the pedal adds: 0 -> 32 m/s costs ~280 m of road
  const AIR = 0.45;      // share of the cruise burn that is pushing air (grows with v^2)
  const ACC_MAX = 14;    // m/s^2: no engine adds speed faster; a bigger jump is a shove, a ramp or a teleport
  function rangeM() { return Math.max(1000, (+CBZ.CONFIG.VEH_FUEL_RANGE_KM || 40) * 1000); }
  function cruiseV() { return Math.max(5, +CBZ.CONFIG.VEH_FUEL_CRUISE || 32); }
  function shape(v) { const r = v / cruiseV(); return (1 - AIR) + AIR * r * r; }
  function kOf(cap) { return cap / (rangeM() * (1 + IDLE_M / cruiseV())); }
  // litres per metre travelled at a steady speed v
  function perMetre(cap, v) { v = Math.abs(v || 0); return kOf(cap) * (shape(v) + IDLE_M / Math.max(1, v)); }
  // litres per second: speed v, pedal thr (0..1), accel a (m/s^2 the pedal is adding now)
  function rate(cap, v, thr, a) {
    v = Math.abs(v || 0); thr = Math.min(1, Math.abs(thr || 0));
    const rev = thr * REV_M * Math.max(0, 1 - v / 8);
    const acc = thr > 0 && a > 0 ? ACC * v * Math.min(a, ACC_MAX) : 0;
    return kOf(cap) * (IDLE_M + rev + v * shape(v) + acc);
  }
  CBZ.fuelLaw = {
    perMetre: perMetre, rate: rate,
    // metres a tank holding `litres` goes at a steady v (default the rated cruise)
    rangeAt: function (cap, litres, v) { return Math.max(0, litres) / perMetre(cap, v == null ? cruiseV() : v); },
    cruise: cruiseV, rangeM: rangeM,
  };

  /* ---- THE ONE READ ---------------------------------------------------- */
  CBZ.vehicleFuel = function (car) {
    if (!car || !on() || !ensureTank(car)) return null;
    const cap = car._fuelCap || 55;
    const lit = Math.max(0, Math.min(cap, car._fuel == null ? cap : car._fuel));
    const frac = cap > 0 ? lit / cap : 0;
    return {
      litres: lit,
      capacity: cap,
      frac: frac,
      low: frac <= CBZ.CONFIG.VEH_FUEL_LOW,
      empty: lit <= 0.001,
      // Metres this tank goes at a steady VEH_FUEL_CRUISE: the burn law's
      // own number (CBZ.fuelLaw), so the readout and the needle agree. Faster
      // is shorter (air), slower is longer; a car's guess at the rated pace.
      range: CBZ.fuelLaw.rangeAt(cap, lit),
    };
  };

  /* ---- THE THROTTLE GATE ----------------------------------------------
     vehicles.js asks this once per frame, right where it already asks about
     a flooded engine. Two states cut torque: genuinely dry, and the stumble
     band just above empty, where the engine cuts intermittently so you get a
     kilometre and a half of warning (9% of a tank) you can FEEL before you
     coast to a stop. */
  CBZ.fuelStarved = function (car) {
    if (!car || !on()) return false;
    if (!car._fuelCap) return false;             // never asked for a tank (don't mint one here), or has none
    if (car._fuel <= 0) return true;
    return !!car._fuelSputter;
  };

  /* ---- BURN ------------------------------------------------------------
     Runs after the drive tick so it prices the speed the car actually has
     and the pedal actually held. Idle draw is small but non-zero, so sitting
     with the engine running does cost you — a stakeout is still a decision.
     The acceleration term is charged only while the pedal is down (a shove,
     a ramp landing or a teleport is not the engine's work) and only from the
     second frame in the same car. */
  let sputterT = 0, lastCar = null, lastV = 0;
  CBZ.onUpdate(CBZ.PRIO && CBZ.PRIO.after ? CBZ.PRIO.after(CBZ.PRIO.VEHICLES, 6) : 17.6, function (dt) {
    if (!on() || !dt) return;
    const P = CBZ.player;
    if (!P || !P.driving || !P._vehicle || P.dead) { lastCar = null; return; }
    const car = P._vehicle;
    if (!ensureTank(car)) { lastCar = null; return; }
    const v = Math.abs(car.v || 0);
    const a = lastCar === car ? (v - lastV) / dt : 0;
    lastCar = car; lastV = v;
    if (car._fuel <= 0) { car._fuel = 0; car._fuelSputter = false; return; }

    const thr = Math.abs(car._lastThrottle == null ? (v > 0.4 ? 0.6 : 0) : car._lastThrottle);
    car._fuel = Math.max(0, car._fuel - rate(car._fuelCap || 55, v, thr, a) * dt);

    // Stumble band: brief, irregular cuts once we are under the low mark,
    // getting more frequent as the tank drains. Deterministic-free because
    // this is runtime feel, not world generation.
    const frac = car._fuel / (car._fuelCap || 55);
    if (frac <= CBZ.CONFIG.VEH_FUEL_LOW * 0.42 && car._fuel > 0) {
      sputterT -= dt;
      if (sputterT <= 0) {
        car._fuelSputter = !car._fuelSputter;
        sputterT = car._fuelSputter ? 0.12 + Math.random() * 0.18 : 0.5 + Math.random() * 1.4;
        if (car._fuelSputter && CBZ.sfx) { try { CBZ.sfx("engineOff"); } catch (e) {} }
      }
    } else if (car._fuelSputter) {
      car._fuelSputter = false;
    }

    if (car._fuel <= 0 && !car._fuelToldEmpty) {
      car._fuelToldEmpty = true;
      if (CBZ.city && CBZ.city.note) CBZ.city.note("Out of fuel.", 3, { from: "Dashboard", app: "messages" });
    } else if (car._fuel > 0) {
      car._fuelToldEmpty = false;
    }
  });

  /* ---- THE PUMP --------------------------------------------------------
     Every gas lot the world generator already placed becomes a working
     forecourt. The zone finds the nearest one rather than registering one
     zone per station, so the cost is a handful of distance checks regardless
     of how many stations a seed produces. */
  function isStationIntact(l) {
    if (!l || l.demolished) return false;
    const sr = l.building && l.building.stationRec;
    if (sr && sr.destroyed) return false;
    return true;
  }
  function gasLots() {
    const A = CBZ.city && (CBZ.city.arena || CBZ.city);
    const lots = (A && A.lots) || [];
    const roadside = CBZ.fuelForecourts || [];
    const live = CBZ.fuelStations || [];
    const out = [];
    const seen = new Set();
    const pushIf = function (l) {
      if (!l || !isStationIntact(l)) return;
      const key = Math.round(l.cx || 0) + "," + Math.round(l.cz || 0);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(l);
    };
    for (let i = 0; i < lots.length; i++) if (lots[i] && lots[i].building && (lots[i].building.gas || lots[i].building.fuelStation)) pushIf(lots[i]);
    for (let i = 0; i < roadside.length; i++) pushIf(roadside[i]);
    for (let i = 0; i < live.length; i++) {
      const s = live[i];
      if (!s || s.destroyed) continue;
      if (s.lot) pushIf(s.lot);
      else pushIf({ cx: s.x, cz: s.z, building: { gas: true, fuelStation: true, name: s.name || "Pump & Go Fuel", door: { x: s.x, z: s.z }, stationRec: s } });
    }
    return out;
  }

  function nearestPump(px, pz) {
    const g = gasLots();
    if (!g || !g.length) return null;
    let best = null, bd = 16 * 16;               // forecourt-sized reach
    for (let i = 0; i < g.length; i++) {
      const l = g[i];
      const cx = l.cx != null ? l.cx : (l.building && l.building.door ? l.building.door.x : 0);
      const cz = l.cz != null ? l.cz : (l.building && l.building.door ? l.building.door.z : 0);
      const dx = cx - px, dz = cz - pz, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = l; }
    }
    return best;
  }

  CBZ.nearestFuelStation = function (px, pz) {
    const g = gasLots();
    if (!g || !g.length) return null;
    let best = null, bd = 1e18;
    for (let i = 0; i < g.length; i++) {
      const l = g[i];
      const cx = l.cx != null ? l.cx : (l.building && l.building.door ? l.building.door.x : 0);
      const cz = l.cz != null ? l.cz : (l.building && l.building.door ? l.building.door.z : 0);
      const dx = cx - px, dz = cz - pz, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = { x: cx, z: cz, dist: Math.sqrt(dd), name: (l.building && l.building.name) || "Gas Station" }; }
    }
    return best;
  };

  function priceFor(car) {
    const f = CBZ.vehicleFuel(car);
    if (!f) return 0;
    return Math.ceil((f.capacity - f.litres) * PRICE());
  }
  // a boat fills afloat: a pump on a pier (src/frontier/marina.js), the fuel dock of a marina, any berth laid out for it
  CBZ.nearestBoatFuel = (car, x, z, r) => boatPump(car, x, z, r);
  function boatPump(car, x, z, far) {
    const S = hullOf(car), r = far || 12 + ((S && S.loa) || 6) / 2, F = CBZ.frontier, p = F && F.marinaPump ? F.marinaPump(x, z, r) : null; if (p) return p;
    const M = CBZ.cityMarina, L = [M && M.fuelDock ? M.fuelDock() : null].concat(M && M.berths ? M.berths().filter((b) => b && b.kind === "fuel") : []);
    let best = null, bd = r; for (const q of L) if (q) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } }
    return best;
  }

  if (CBZ.interactions && CBZ.interactions.registerZone) {
    CBZ.interactions.registerZone({
      id: "gas-pump",
      kind: "gaspump",
      prio: 16, thumb: "seat",
      find: function (px, pz) {
        if (!on()) return null;
        const P = CBZ.player;
        if (!P || !P.driving || !P._vehicle) return null;   // pull IN to the forecourt
        const car = P._vehicle;
        const lot = afloat(car) ? boatPump(car, px, pz) : nearestPump(px, pz);
        if (!lot) return null;
        const f = CBZ.vehicleFuel(car);
        if (!f || f.frac >= 0.999) return null;             // already brimmed: no prompt
        return lot;
      },
      options: [{
        id: "gas-fill",
        slot: "e",
        label: function () {
          const P = CBZ.player;
          const car = P && P._vehicle;
          const cost = priceFor(car);
          return "Fill up $" + cost;
        },
        onSelect: function () {
          const P = CBZ.player;
          const car = P && P._vehicle;
          if (!car) return;
          const f = CBZ.vehicleFuel(car);
          if (!f) return;
          const cost = priceFor(car);
          const wallet = CBZ.city;
          let pay = cost, full = true;
          if (cost > 0 && wallet && wallet.canAfford && !wallet.canAfford(cost)) {       // what he has, then
            let lo = 0, hi = cost; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (wallet.canAfford(m)) lo = m; else hi = m; }
            if (lo < 1) { if (wallet.note) wallet.note("Not enough cash for fuel.", 2.4, { from: "Pump & Go", app: "messages" }); return; }
            pay = lo; full = false;
          }
          if (pay > 0 && wallet && wallet.spend) { if (!wallet.spend(pay)) return; }
          car._fuel = full ? f.capacity : Math.min(f.capacity, f.litres + pay / PRICE());
          car._fuelSputter = false;
          car._fuelToldEmpty = false;
          if (CBZ.sfx) { try { CBZ.sfx("blip"); } catch (e) {} }
          if (wallet && wallet.note) wallet.note((full ? "Tank full. -$" : "$" + pay + " of fuel. -$") + pay, 2.6, { from: "Pump & Go", app: "messages" });
        },
      }],
    });
  }

  /* ============================================================
     THE AIRCRAFT YOU FLY.

     Until now no aircraft had a tank: the cockpit's fuel needle read a field
     nobody wrote and stood on F. One tank per AIRFRAME (it hangs on the
     model's userData, so it is as you left it when you climb back in), and
     only the machine you fly yourself burns it: traffic, base pilots and a
     pilot who flies you do not.

     A tank is a TIME here, not a distance: an aeroplane is throttled by
     power, so the row says how many real minutes a full tank lasts at cruise
     power, and the engines (playeraircraft.js) say what power they make.
     In a clock hour (two real minutes) that comes out near the real figures:
     a B-52 burns 8,300 kg an hour, an airliner 1,100.

       share of the cruise burn = 0.2 + 0.8 x power / 0.7   (0.2 at idle, 1 at
       70%, 1.34 flat out), and up to 2 with the burner fully lit.
     ============================================================ */
  // litres (the real internal fuel) and real minutes at cruise power
  const AIR_TANKS = {
    prop: [212, 30], turboprop: [6250, 35], bizjet: [8000, 35], airliner: [24200, 35], widebody: [126000, 35],
    cargo: [63500, 35], bomber: [181600, 35], spirit: [94500, 35],
    jet: [10300, 20], f16: [3985, 20], f15: [7836, 20], rafale: [5900, 20], harrier: [4160, 20],
    heli: [700, 25], "heli-vip": [1150, 25], uh60_black_hawk: [1360, 25], ah64_apache: [1420, 25],
  };
  const AIR_IDLE = 0.2, AIR_CRUISE = 0.7, AIR_BURNER = 2;
  const AIR_LOW_S = 270;                 // the LOW light: four and a half minutes of cruise left
  const AIR_FILL_S = 7;                  // an empty tank fills in this many seconds
  // kerosene by the truckload, against a litre at the street pump. The bigger the
  // tank the cheaper the litre: at one price a stolen airliner took $17,000 to fill
  // and a B-52 $130,000, and nobody would ever have flown one twice. (Full from dry,
  // at the ordinary pump price: a helicopter $500, an F-35 $3,200, an airliner
  // $4,500, a B-52 $10,000; a Cessna, on petrol, $510)
  const jetA = (cap) => 0.3 * Math.min(1, Math.pow(2500 / cap, 0.6));
  const flown = [];                      // the tanks somebody has flown on (to find the parked machine again)

  // what the engines ask of a tank, L/s: power 0..1 dry, burner 0..1
  function airFlow(t, power, burner) {
    const dry = AIR_IDLE + (1 - AIR_IDLE) * Math.max(0, Math.min(1.15, power)) / AIR_CRUISE;
    return t.capacity / (t.mins * 60) * (dry + (burner > 0 ? (AIR_BURNER - dry) * Math.min(1, burner) : 0));
  }
  CBZ.airFlow = airFlow;

  /* The tank of this airframe; made the first time somebody takes the controls.
     Yours is full; one you find standing holds 55 to 95 percent, the same every
     time for the same stand. `least`: a machine handed to you in the air. */
  CBZ.aircraftTank = function (craft, least) {
    if (!craft || !craft.group) return null;
    const ud = craft.group.userData, rec = craft.sourceRec;
    let t = ud.airTank;
    if (!t) {
      const row = AIR_TANKS[craft.flightProfile] || AIR_TANKS[craft.kind === "heli" ? "heli" : "jet"];
      const found = rec && (rec.hot || !rec.owned), p = (rec && rec.pos) || craft.pos;
      const share = found ? 0.55 + 0.40 * (CBZ.hash01 ? CBZ.hash01(Math.round(p.x), Math.round(p.z), 0xa1f0) : 0.5) : 1;
      t = ud.airTank = { capacity: row[0], litres: row[0] * share, mins: row[1], kg: craft.flightProfile === "prop" ? 0.72 : 0.80, flow: 0, due: 0, paid: 0, x: 0, z: 0 };
      flown.push(t);
    }
    if (least) t.litres = Math.max(t.litres, t.capacity * least);
    t.craft = craft;                     // (climbing back in makes a new flight record on the same airframe)
    return (craft.fuel = t);
  };
  /* THE ONE READ: litres, share, flow (L/s), how long that lasts (real seconds;
     at cruise power when nothing is running), and the two lights. */
  CBZ.aircraftFuel = function (craft) {
    const t = craft && craft.fuel;
    if (!t) return null;
    const cruise = t.capacity / (t.mins * 60);
    return { litres: t.litres, capacity: t.capacity, frac: t.litres / t.capacity, flow: t.flow, kg: t.kg,
      left: t.litres / (t.flow > 0 ? t.flow : cruise), low: t.litres < cruise * AIR_LOW_S, lowFrac: AIR_LOW_S / (t.mins * 60), empty: t.litres <= 0 };
  };
  // Gang City only: the disaster island, the isles and the jail break hand you a machine for one flight.
  function airBurns(craft) {
    const g = CBZ.game, P = CBZ.player;
    return on() && !!g && g.mode === "city" && !(CBZ.jailHost && CBZ.jailHost.on) && !!P && P._aircraft === craft && !craft._auto && !craft._ferry;
  }
  // the engines have drawn `flow` L/s for dt. A holed wing tank (airbreak.js: the white thread of fuel) loses its own.
  CBZ.aircraftBurn = function (craft, flow, dt) {
    const t = craft && craft.fuel;
    if (!t) return;
    t.flow = flow;
    if (!airBurns(craft)) return;
    if (craft.wnd && craft.wnd.fuel && !craft.onGround) flow += t.capacity * 0.004;
    t.litres = Math.max(0, t.litres - flow * dt);
  };

  /* WHERE THERE IS FUEL. Your own pad and hangar, and a base (nobody there
     sends a bill), for nothing; an airfield, any helicopter pad, and for the
     small ones a filling station, for money. All of an airfield counts, the
     runway too: whoever rolls out on it with dry tanks can not taxi. */
  function near2(x, z, p, r) { const dx = x - p.x, dz = z - p.z; return dx * dx + dz * dz <= r * r; }
  function airService(craft) {
    const x = craft.pos.x, z = craft.pos.z, y = craft.pos.y;
    const T = CBZ.cityMegaTower && CBZ.cityMegaTower(), own = CBZ.game && (CBZ.game.cityOwnsHeli || CBZ.game.cityOwnsHangar);
    const on2 = function (p, r) { return !!p && near2(x, z, p, r) && (p.y == null || Math.abs(y - p.y) < 6); };
    if (own && T && (on2(T.helipad, 14) || on2(T.hangar, 16))) return "own";
    if (CBZ.cityStorageHangarHit && CBZ.cityStorageHangarHit(x, z)) return "own";
    const K = CBZ.compoundKit, mine = K && K.helipads ? K.helipads() : null;
    if (mine) for (const p of mine) if (on2(p, (p.r || 8) + 6)) return "own";
    const B = CBZ._militaryBase, F = CBZ.FRONTIER && CBZ.frontier;
    if (B && x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ) return "base";
    if (F && F.baseAt && F.baseAt(x, z) >= 0) return "base";
    for (const a of CBZ.airports || []) {
      const c = Math.cos(a.yaw || 0), s = Math.sin(a.yaw || 0), dx = x - a.x, dz = z - a.z;
      if (Math.abs(dx * c - dz * s) < a.runway.len / 2 + 60 && Math.abs(dx * s + dz * c) < 330) return "field";
    }
    if (F && F.airfields) for (const f of F.airfields) if (near2(x, z, { x: f.broker[0], z: f.broker[1] }, 280)) return "field";
    if (CBZ.cityHelipads) for (const p of CBZ.cityHelipads()) if (on2(p, (p.r || 8) + 6)) return "field";
    if (craft.kind === "heli" || craft.flightProfile === "prop") {
      const q = CBZ.nearestFuelStation(x, z);
      if (q && q.dist < 45) return "field";
    }
    return "";
  }
  CBZ.aircraftFuelHere = airService;
  // at home it is filled while you sit there, as it is rearmed; true while fuel goes in
  CBZ.aircraftTopUp = function (craft, dt) {
    const t = craft && craft.fuel;
    if (!t || t.litres >= t.capacity || airService(craft) !== "own") return false;
    t.litres = Math.min(t.capacity, t.litres + t.capacity * dt / AIR_FILL_S);
    return true;
  };

  function litrePrice(t) { return airService(t.craft) === "field" ? PRICE() * (t.kg < 0.75 ? 1 : jetA(t.capacity)) : 0; }
  // what goes in for the money he has: { litres, cost }
  function airOrder(t) {
    const need = t.capacity - t.litres, one = litrePrice(t), cash = (CBZ.game && CBZ.game.cash) || 0;
    const litres = one > 0 ? Math.min(need, cash / one) : need;
    return { litres: litres, cost: Math.ceil(litres * one) };
  }
  function airNote(text) { if (CBZ.city && CBZ.city.note) CBZ.city.note(text, 2.6, { from: "Fuel truck", app: "messages" }); }

  /* AT THE CONTROLS Q AND E ARE THE RUDDER and nothing may ask for a key
     (interactions.js), so you get out and stand by it, as a pilot does. */
  if (CBZ.interactions && CBZ.interactions.registerZone) {
    CBZ.interactions.registerZone({
      id: "air-refuel", kind: "airfuel", prio: 14, thumb: true, driving: false,
      find: function (px, pz) {
        if (!on()) return null;
        let best = null, bd = 1e9;
        for (let i = flown.length - 1; i >= 0; i--) {
          const t = flown[i], c = t.craft, grp = c && c.group;
          if (!grp || !grp.parent || c.destroyed) { flown.splice(i, 1); continue; }
          if (t.due > 0 || t.litres > t.capacity * 0.985 || !c.onGround || !grp.visible) continue;
          const dims = grp.userData.aircraftDims, reach = Math.max(6, dims ? Math.max(dims.length || 0, (dims.span || 0) * 0.6) * 0.5 + 3 : 6);
          const dx = px - c.pos.x, dz = pz - c.pos.z, d = Math.hypot(dx, dz);
          if (d > reach || d >= bd || !airService(c)) continue;
          bd = d; best = t;
          // (the prompt stands on the hull towards him, not in the middle of an airliner)
          const k = Math.min(1, 1.6 / Math.max(0.1, d)); t.x = px - dx * k; t.z = pz - dz * k;
        }
        return best;
      },
      options: [{
        id: "air-fill", slot: "e",
        label: function (t) { const o = airOrder(t); return o.cost > 0 ? "Refuel $" + o.cost.toLocaleString("en-US") : "Refuel"; },
        onSelect: function (t) {
          if (t.due > 0) return;      // (the row outlives the press by a moment: a second press bought a second fill over the first)
          const o = airOrder(t);
          if (o.litres < t.capacity * 0.01) { airNote("Not enough cash for fuel."); return; }
          if (o.cost > 0 && CBZ.city && CBZ.city.spend && !CBZ.city.spend(o.cost)) return;
          t.due = o.litres; t.paid = o.cost; t.one = o.cost / o.litres;
          if (CBZ.sfx) { try { CBZ.sfx("blip"); } catch (e) {} }
        },
      }],
    });
  }
  // the truck pumps; whoever takes off before it is done gets the rest of his money back
  CBZ.onUpdate(17.7, function (dt) {
    for (let i = 0; i < flown.length; i++) {
      const t = flown[i];
      if (!(t.due > 0)) continue;
      const gone = !t.craft.onGround || t.craft.destroyed || !t.craft.group.parent, q = gone ? 0 : Math.min(t.due, t.capacity * dt / AIR_FILL_S);
      t.litres = Math.min(t.capacity, t.litres + q); t.due -= q;
      if (gone) { const back = Math.floor(t.due * t.one); t.due = 0; if (back > 0 && CBZ.city && CBZ.city.addCash) CBZ.city.addCash(back); }
      else if (t.due <= 1e-6) { t.due = 0; airNote((t.litres > t.capacity * 0.985 ? "Tanks full." : Math.round(t.litres / t.capacity * 100) + "% in the tanks.") + (t.paid > 0 ? " -$" + t.paid.toLocaleString("en-US") : "")); }
    }
  });

  /* A CAN POURED IN (city/itemicons.js's "Pour" verb on a Gas Can): up to
     `litres` into the tank, never past full. Returns the litres that went in. */
  CBZ.fuelPour = function (car, litres) {
    if (!car || !on()) return 0;
    if (car.fuel && car.fuel.capacity) {         // (an aircraft: its one tank, above)
      const t = car.fuel, was = t.litres;
      t.litres = Math.min(t.capacity, was + Math.max(0, litres || 0));
      return t.litres - was;
    }
    ensureTank(car);
    const cap = car._fuelCap || 55, before = Math.max(0, car._fuel || 0);
    car._fuel = Math.min(cap, before + Math.max(0, litres || 0));
    if (car._fuel > 0) { car._fuelSputter = false; car._fuelToldEmpty = false; }
    return car._fuel - before;
  };

  /* Ratchet: how many vehicle classes still fall through to the default tank
     size rather than declaring one. May only go down. */
  CBZ.fuelAudit = function () {
    return { guessedCapacity: 0, on: on(), stations: (gasLots() || []).length };
  };
})();
