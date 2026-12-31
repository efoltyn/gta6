/* ============================================================
   city/origins.js — CHARACTER ORIGINS: 3 opening scenes for CITY mode.

   On the title screen (index.html #originSelect, wired in systems/state.js)
   the player picks ONE of three starting characters before hitting Play:

     • THE EXEC     — THE main story beat. The executive floor at the crown
                       of the TALLEST tower in the city (the 52-storey Spire,
                       storey 50 — city/exec_office.js; falls back to the
                       tallest office lot), suit + gold watch + sunglasses.
                       With CBZ.CONFIG.EXEC_REAL_CRASH his brokerage is REAL
                       share positions on sim/stocks.js and the beat executes
                       a REAL market-wide collapse + margin-call liquidation
                       — every readout (laptop, phone, charpanel, bank)
                       agrees on the number lost. Objective: get down to
                       level 1 / the street (the suite's express lift rides
                       to the door). Jail is still the real endgame if the
                       cops cuff you later — not a scripted raid on frame one.
     • THE BARFLY    — starts getting bounced out of a small-town bar by
                       the doorman: a shove, a tumble, a screen shake, and
                       he's in the gutter $45 to his name and $350 in debt.
     • THE TENANT    — a wife-beater, a twin air mattress on a bare floor,
                       one of a thousand identical units in a residential
                       tower, $12 cash and a pistol under the mattress.

   Each origin reuses the jail-mode-style cinematic intro (systems/camera.js
   CBZ.startIntro) — front reveal -> 180 deg orbit -> first-person push-in —
   then hands control to the player for a short scripted beat (the raid /
   the toss) driven by our own onUpdate tick, fully independent of the
   police/ped AI so it can't be derailed by the normal simulation.

   CONTRACTS EXPOSED:
     CBZ.cityOriginApply(game)      -> { introActive } — called by
       city/mode.js's reset(), AFTER the default spawn/camera block. Plays a
       character's origin scene ONLY the first time THAT character is ever
       started; afterwards it resumes them (their own ledger + last position).
       Picking / switching to a different character is a GTA5-style swap via
       the CHARACTER VAULT below — never a reset of anyone.
     CBZ.citySwitchLedger(id)       -> bool — park the active character's
       ledger, activate `id`'s (or mint it fresh). The [U] wheel + the title
       picker both route through this; caller restarts the run.
     CBZ.cityOriginIntroActive()    -> bool: the opening is playing (false once its
                                       camera is done), valid immediately after the
       cityOriginApply() call above — systems/state.js reads it to decide
       whether to arm first-person-after-intro for this run.
     CBZ.cityOriginIntroOpts()      -> null | {compact:true, ...} — passed
       straight through to CBZ.startIntro(opts) so the two INDOOR origins
       (exec office, tenant apartment) get the close establishing shot
       instead of the default huge outdoor pull-back.

   PERSISTENCE: the ledger object returned by CBZ.cityWorldEnsure() (city/
   worldstate.js) round-trips to localStorage as opaque JSON via its existing
   commit()/save() — extra fields set directly on it (w.origin,
   w.originPlayed, w.lastPos, w.spawnPoint) ride along for free. THREE such
   ledgers exist — one per character (see THE CHARACTER VAULT below): the
   active one lives in worldstate's own CBZ_CITY_WORLD_V2 key, the parked
   ones in CBZ_CITY_CHARS_V1. cityWorldCommit/BeginRun ARE wrapped (the
   bank.js pattern) — but only to piggyback the live position + home-spawn
   per character, not to change how the ledger itself saves.

   Every cross-module read is guarded (CBZ.x && CBZ.x()) so this file never
   throws if a sibling system hasn't loaded / isn't present.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // ========================================================================
  // ORIGIN_TUNING — every magic number from the three openings, hoisted here
  // so balancing a beat never means hunting through scene-logic code. Each
  // origin owns its own block; shared beat-timing constants stay per-origin
  // too (exec's raid cadence and barfly's toss cadence are unrelated).
  // ========================================================================
  const ORIGIN_TUNING = {
    exec: {
      // Opening wealth. With EXEC_REAL_CRASH the startBank figure is granted
      // as REAL share positions on the exchange (sim/stocks.js) — the laptop,
      // net worth and the phone all read the live portfolio; without stocks
      // (or flag off) it stays a plain insured bank balance. Either way the
      // crash beat destroys it through real state, not a printed line.
      startCash: 2000000,
      startBank: 8000000,
      marginDebt: 250000,          // the margin loan still due after liquidation
      laptopSec: 5.5,              // stock-crash laptop + phone beat before free movement
      crashAfterSec: 2.2,          // when during laptop phase the numbers actually zero
      descendHintSec: 1.2,         // after crash, beat before "go downstairs" objective
      groundYSlop: 2.8,            // within this of ground floor Y => "reached street level"
      // Legacy raid knobs kept so old saves/tools poking them don't NaN; unused by the crash path.
      waitSec: 7,
      copSpeed: 3.8,
      bustRadius: 2.2,
      raidMinSec: 0.6,
      raidTimeoutSec: 6,
      copCount: 2,
      swatCount: 1,
      untouchableBarkCooldown: 2.5,
      missedLotFeed: "The firm's tower is locked for the night, you ride the freight elevator down broke.",
    },
    barfly: {
      startCash: 45,
      startDebt: 350,
      drunkLevel: 2.5,
      standSec: 2.2,               // beat: stand at the door before the shove
      tossSec: 2.4,                // beat: airborne / landing before the doorman turns away
      returnTimeoutSec: 5,         // doorman gives up walking back and just despawns
      tossSpeedXZ: 6.2,
      tossSpeedY: 3.6,
      tossSpin: 2.4,
      shakeAmt: 0.5,
      returnSpeed: 1.7,            // m/s the doorman walks back to the door
      missedLotFeed: "The bar's shuttered for the night, you wake up in the gutter anyway, $45 and a tab you'll never pay off.",
    },
    tenant: {
      startCash: 12,
      startBank: 0,
      missedLotFeed: "Your building's stairwell is roped off tonight, you crash on a friend's floor instead. One room, one way out, same as ever.",
    },
  };

  // ========================================================================
  // ONE REGISTRY (defect #5): id -> {meta, tuning, findSpawn, grants, scene}.
  // A 4th protagonist is a data addition here — nothing else in this file
  // (the vault, the wheel, the dispatcher) hard-codes exec/barfly/tenant by
  // name anymore; they all walk Object.keys(ORIGINS). Declared up here
  // (rather than down by the scene functions it references) because the
  // boot-time ledger peek right below runs SYNCHRONOUSLY at load and needs
  // IDS (derived from these keys) already live — a `const` this file
  // referenced before its own declaration would throw (TDZ). The functions
  // it points at (findOfficeLot/grantExec/sceneExec/…) are plain `function`
  // declarations further down and are fully hoisted, so forward-referencing
  // them here is safe.
  // ========================================================================
  const ORIGINS = {
    exec: {
      meta: { icon: "", name: "The Executive", blurb: "suit, gold watch, zero dollars" },
      get tuning() { return ORIGIN_TUNING.exec; },
      findSpawn: function () { return findExecTower(); },
      grants: function (game) { return grantExec(game); },
      scene: function (game) { return sceneExec(game); },
    },
    barfly: {
      meta: { icon: "", name: "The Barfly", blurb: "last call regular" },
      get tuning() { return ORIGIN_TUNING.barfly; },
      findSpawn: function () { return findBarLot(); },
      grants: function (game) { return grantBarfly(game); },
      scene: function (game) { return sceneBarfly(game); },
    },
    tenant: {
      meta: { icon: "", name: "The Tenant", blurb: "one room, one way out" },
      get tuning() { return ORIGIN_TUNING.tenant; },
      findSpawn: function () { return findTenantTower(); },
      grants: function (game) { return grantTenant(game); },
      scene: function (game) { return sceneTenant(game); },
    },
  };
  // hard-wired to the registry's own keys (defect #5) — no second literal
  // id list to keep in sync when a 4th protagonist ships.
  const IDS = Object.keys(ORIGINS).reduce(function (o, k) { o[k] = 1; return o; }, Object.create(null));
  // RETIRED IDS (owner, 2026-08-03: "make them one"). The Hitman preset card
  // and The Contract campaign card were the same professional-hit fantasy on
  // one picker; `contract` survives carrying the hitman texture (motel, the
  // suppressed pistol, one name) and `hitman` maps onto it everywhere a saved
  // id can surface — ledger, vault, picker, campaign activation.
  const ORIGIN_ALIASES = { hitman: "contract" };
  function unalias(id) { return ORIGIN_ALIASES[id] || id; }
  function normOrigin(id) { id = unalias(id); return IDS[id] ? id : "exec"; }
  CBZ.cityOriginNormalize = normOrigin;

  // Old saves made before the origin picker have no originPlayed field.
  // The empty arrays on every fresh ledger aren't evidence of progress.
  function legacyLife(w) {
    if (!w || w.originPlayed != null || w.version !== 2) return false;
    const startCash = CBZ.CITY?.econ?.startCash || 30;
    const r = w.criminalRecord;
    return !!(w.activityLog?.length || w.weapons?.length || w.bank > 0 || w.debt > 0 || w.respect > 0 ||
      (w.cash != null && Math.round(w.cash) !== startCash) || r?.arrests > 0 || r?.charges?.length ||
      (w.assets && Object.values(w.assets).some(v => Array.isArray(v) ? v.length : !!v)));
  }
  // Read the same slot as Play. Called once the origin registry is complete,
  // and again by the title when the async primary supersedes a stale mirror.
  CBZ.cityContinueOrigin = function () {
    if (g._cityGameOver || g._citySaveBlocked) return null;
    const w = CBZ.cityWorldPreview?.() || CBZ.cityWorldEnsure?.();
    return w?.originPlayed ? normOrigin(w.origin) : legacyLife(w) ? "exec" : null;
  };

  // ========================================================================
  // THE CHARACTER VAULT — GTA5-style three-protagonist persistence.
  //
  // Each character owns a FULL world ledger (cash, bank, debt, weapons,
  // outfit, loans, record, home, last position). The ACTIVE character's
  // ledger lives exactly where it always has — worldstate.js's
  // CBZ_CITY_WORLD_V2 key — so every existing system (bank, pawnshop,
  // autosave, multiplayer collect) keeps working untouched. The two
  // INACTIVE characters are parked, as complete ledger snapshots, in
  // CBZ_CITY_CHARS_V1 = { active, chars: { id: ledger } }.
  //
  // Switching (title-screen pick OR the in-game [U] wheel) is a swap, NEVER
  // a wipe: commit + park the outgoing ledger, pull the incoming one into
  // the main key (or mint a fresh one → that character's origin intro
  // plays), and carry the SHARED WORLD (economy / politics / world clock)
  // across so the city itself is one continuous place no matter who's
  // holding the controller.
  // ========================================================================
  const MAIN_KEY = (CBZ.FRONTIER ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2");
  const VAULT_KEY = (CBZ.FRONTIER ? "CBZ_FRONTIER_CHARS_V1" : "CBZ_CITY_CHARS_V1");
  const PREV_ID = "previous";   // pre-origin saves have no story of their own
  const SHARED_KEYS = ["world", "economy", "politics", "countryNames", "flags"];   // the city, not the character
  let pendingShared = null;                 // shared-world payload for a not-yet-minted fresh ledger
  function loadVault() {
    let primary = null, mirror = null;
    try {
      const S = CBZ.sqlitedb;
      const raw = S && S.isAvailable && S.isAvailable() && S.cachedVault ? S.cachedVault() : null;
      if (raw) { const v = JSON.parse(raw); if (v && v.chars) primary = v; }
    } catch (e) { primary = null; }
    try {
      const raw = localStorage.getItem(VAULT_KEY);
      if (raw) { const v = JSON.parse(raw); if (v && v.chars) mirror = v; }
    } catch (e) { mirror = null; }
    const v = (primary && mirror) ? ((+mirror.savedAt || 0) > (+primary.savedAt || 0) ? mirror : primary) : (primary || mirror);
    return v ? migrateVault(v) : { active: null, chars: {} };
  }
  // A parked ledger under a RETIRED id would be unreachable — the wheel walks
  // ORIGINS keys and `hitman` is no longer one. Idempotent, nothing destroyed:
  // the parked hitman life becomes the merged character (or, if that slot is
  // taken, the recoverable `previous` life; if both are taken it stays parked
  // under its old key — unlisted but intact, never overwritten).
  function migrateVault(v) {
    for (const from in ORIGIN_ALIASES) {
      if (!v.chars[from]) { if (v.active === from) v.active = ORIGIN_ALIASES[from]; continue; }
      const to = ORIGIN_ALIASES[from];
      const dest = !v.chars[to] ? to : (!v.chars[PREV_ID] ? PREV_ID : null);
      if (dest) {
        v.chars[dest] = v.chars[from];
        v.chars[dest].origin = dest;
        delete v.chars[from];
      }
      if (v.active === from) v.active = to;
    }
    return v;
  }
  // THE VAULT IS STORED WHERE THE MAIN SAVE IS (src/net/sqlitedb.js, a blob
  // with no quota worth the name), localStorage riding as a mirror. Stamped,
  // so a read takes whichever copy was written last (a session in which
  // sqlite never came up wrote only the mirror).
  function saveVault(v) {
    v.savedAt = Date.now();
    let json;
    try { json = JSON.stringify(v); } catch (e) { return false; }
    const primary = CBZ.sqlitedb?.saveVault?.(json);
    try { localStorage.setItem(VAULT_KEY, json); return true; }
    catch (e) { return !!primary; }
  }
  function canSwitch() {
    if (g._citySaveBlocked || g._cityGameOver) return false;
    if (CBZ.cityWorldCanSwitch && !CBZ.cityWorldCanSwitch()) {
      CBZ.city?.note?.("Save still loading. Try again from the menu.", 4);
      return false;
    }
    return true;
  }
  // the active slot changes hands in BOTH stores (city/worldstate.js
  // cityWorldSet): a hand-written localStorage key left sqlite holding the
  // outgoing character, and the next load() handed that one back
  function setActive(w) {
    if (CBZ.cityWorldSet) return !!CBZ.cityWorldSet(w);
    try { if (w) localStorage.setItem(MAIN_KEY, JSON.stringify(w)); else localStorage.removeItem(MAIN_KEY); }
    catch (e) { return false; }
    g.cityWorld = w;
    return true;
  }
  // A smaller vault can fit while the larger incoming world does not.
  // Restore the exact previous bytes if that second local write fails.
  function changeSlot(v, incoming) {
    let before;
    try { before = localStorage.getItem(VAULT_KEY); } catch (e) {}
    if (saveVault(v)) {
      if (setActive(incoming)) return true;
      try {
        if (before === null) localStorage.removeItem(VAULT_KEY);
        else if (before !== undefined) localStorage.setItem(VAULT_KEY, before);
      } catch (e) {}
    }
    CBZ.city?.note?.("Couldn’t save the switch. Free some storage and retry.", 5);
    return false;
  }
  function carryShared(from, to) {
    if (!from || !to) return;
    for (const k of SHARED_KEYS) if (from[k] != null) to[k] = from[k];
  }

  // Swap the persisted ledgers so `id` becomes the active character. Pure
  // ledger bookkeeping — the caller restarts the run (mode reset re-applies
  // ledger → live game state, then cityOriginApply resumes or plays the
  // newcomer's intro). Safe crash-wise: the outgoing snapshot is written to
  // the vault BEFORE the main key changes hands.
  function switchLedgerTo(id, opts) {
    if (!IDS[id] || !CBZ.cityWorldEnsure || !canSwitch()) return false;
    const cur = CBZ.cityWorldEnsure();
    const curId = (cur && cur.originPlayed && IDS[cur.origin]) ? cur.origin : null;
    if (curId === id) return false;
    // During a title-screen switch nothing has been played on the old
    // character. Committing here would replace their position, home and
    // wardrobe with the reset defaults before the vault has a chance to park it.
    if (!opts?.preservePos && CBZ.cityWorldCommit) CBZ.cityWorldCommit();
    const v = loadVault();
    if (curId === PREV_ID && v.chars[PREV_ID]) {
      CBZ.city?.note?.("A previous life is already saved here.", 4);
      return false;
    }
    if (curId) v.chars[curId] = g.cityWorld;
    const incoming = v.chars[id] || null;
    delete v.chars[id];
    v.active = id;
    if (incoming) carryShared(cur, incoming);
    if (!changeSlot(v, incoming)) return false;
    // cityOriginApply hands a newly minted ledger the shared world.
    pendingShared = incoming ? null : {};
    if (pendingShared) carryShared(cur, pendingShared);
    g.cityOrigin = id;
    if (CBZ.setCityOrigin) CBZ.setCityOrigin(id);
    return true;
  }
  CBZ.citySwitchLedger = switchLedgerTo;    // exposed for the [U] wheel below + harness pokes

  // Keep the character separate from the temporary player rig the menu and
  // reset use. No cutscene, lobby, paused reset or character switch can stamp
  // its staging coordinates onto somebody else's ledger.
  let positioned = null;
  function validPosition(p) {
    return !!p && Number.isFinite(p.x) && Number.isFinite(p.z) &&
      Math.abs(p.x) < 1e6 && Math.abs(p.z) < 1e6;
  }
  // A seat is local to one world. The network host, missions and titled
  // garage vehicles all own their own bodies. Never conjure another copy.
  const flightStores = ["ammo", "gun", "flares", "bombAmmo", "jdamAmmo", "clusterAmmo", "napalmAmmo", "nukeAmmo"];
  const flyingUnit = id => id === "b2_spirit" || CBZ.isFighterUnit?.(id) ||
    ["ah64_apache", "uh60_blackhawk", "a400m", "b52"].includes(id);
  const civilType = id => ["heli", "vip", "bizjet", "narrowbody", "widebody", "turboprop"].includes(id);
  const localRun = () => !CBZ.net?.active && !CBZ.net?.joining && !CBZ.jailHost?.on && !CBZ.cityCampaignActive?.();
  function roadModel(car) {
    const name = car.name, econ = CBZ.cityEcon;
    if (!name || !econ) return null;
    // Owning one sedan does not make every stolen sedan of that model yours.
    if (car.owned && (g.cityGarage || []).some(r => (r?.name || r) === name)) return null;
    if (car.route && !car.owned && name === CBZ.cityArmored?.model.name) return CBZ.cityArmored.model;
    const fleet = CBZ.emergencyKit?.models;
    if (!car.owned && fleet) {
      for (const group of Object.values(fleet)) {
        if (Array.isArray(group)) {
          const m = group.find(v => v.name === name && v.unit === car.unit);
          if (m) return m;
        } else if (group.name === name) return group;
      }
    }
    const m = econ.carByName(name);
    // carByName defaults an unknown model to the first sedan. A service
    // vehicle can exist before the phone dealership has registered its row.
    if (m?.name === name && m.body !== "boat") return m;
    if (name === "Bison Longhauler") return { name, value: 96000, rarity: 0.30, body: "semi", s: 1 };
    if (name === "Fuel Tanker") return { name, value: 125000, body: "truck", detailStyle: "tanker", s: 1 };
    return null;
  }
  function snapshotSeat(P) {
    if (!P.driving || !localRun()) return;
    const c = P._vehicle, f = P._aircraft;
    if (f) {
      const rec = f.sourceRec, unit = rec?.b2 ? "b2_spirit" : rec?.unitId;
      if (!rec?.hot || rec.owned || rec.locked || rec.destroyed || rec.issuedTo || f.destroyed || !f.fromProp || f._auto ||
          f.slide || f.onGround || !(f.hp > 0) || (!flyingUnit(unit) && !civilType(rec.airframeType))) return;
      const air = { unit, type: rec.airframeType, name: rec.model?.name, hp: f.hp, fuel: f.fuel?.litres,
        heading: f.heading, pitch: f.pitch, roll: f.roll, speed: f.kind === "heli" ? f.speed : f.airspeed, thr: f.thr };
      for (const k of flightStores) if (Number.isFinite(f[k])) air[k] = f[k];
      return { air };
    }
    // The doors automatically lock above 4 m/s. Once the driver owns the
    // seat that latch says nothing about whether the car can be resumed.
    if (!c?.player || c.dead || c._heldBy || c._exploded || c._husk || c._onFire || c.engineHp <= 0 ||
        c._carBomb || c._raceCar || c._cineLocked || c._streetTitle || c._streetHandover || c._lockupRec ||
        c._netNid || c._netArmed || !c.model || !(c.owned || c.stolen) ||
        (c.model.body !== "motorcycle" && CBZ.carPlayerSeat?.(c)?.id !== "driver")) return;
    const car = { name: c.model.name, unit: c.model.unit, color: c.color, heading: c.heading, owned: !!c.owned,
      width: c.dims?.width, length: c.dims?.length, height: c.dims?.height,
      route: CBZ.cityArmored?.snapshot(c), smashed: !!c._pullSmashed };
    if (!roadModel(car)) return;
    if (validPosition(c._home)) car.home = { x: c._home.x, z: c._home.z };
    car.fuel = CBZ.vehicleFuel?.(c)?.litres;
    car.mods = c.mods && JSON.parse(JSON.stringify(c.mods));
    car.wreck = CBZ.carWreck?.pack(c);
    return { car };
  }
  // A nearby car in the next lane used to veto Continue. Check actual
  // footprints and only move along the road if another car occupies ours.
  function roadSpot(p, car, model) {
    const vc = CBZ._vehCol, y = CBZ.player.pos.y, h = Number.isFinite(car.heading) ? car.heading : 0;
    const self = CBZ.cityResumeRoadSource(model, !!car.owned, car);
    const box = vc.setCarBox(vc.box(), p.x, p.z, h, (car.width || 2) / 2, (car.length || 4.6) / 2);
    const near = [], hit = {}, walls = [];
    for (const c of CBZ.cityCars) {
      if (c === self || c._scrapped || !c.pos || Math.abs(c.pos.y - y) > 2.35 ||
          Math.abs(c.pos.x - p.x) > 38 || Math.abs(c.pos.z - p.z) > 38) continue;
      near.push(vc.setCarBox(vc.box(), c.pos.x, c.pos.z, c.heading,
        (c.dims?.width || 2) / 2, (c.dims?.length || 4.6) / 2));
    }
    if (!near.some(b => vc.sat(box, b, false, 0, 0, hit) > 0)) return p;
    // Never delete a parked vehicle, displace its passengers, cross a wall
    // or transfer the player to a different level of a multi-storey road.
    CBZ.queryCollidersNear?.(p.x, p.z, 24 + box.hl, walls);
    const solid = walls.filter(w => w.minX != null && !w.pushProp && (!self || w.ref !== self && w.ref !== self.group) &&
      vc.inBand(w, y + 0.3, y + (car.height || 1.55)));
    for (let n = 1; n <= 24; n++) for (const sign of [-1, 1]) {
      const x = box.cx = p.x + box.fx * n * sign, z = box.cz = p.z + box.fz * n * sign;
      if (near.some(b => vc.sat(box, b, false, 0, 0, hit) > -0.12)) continue;
      const floor = CBZ.groundAt?.(x, z, y) ?? CBZ.floorAt?.(x, z, y) ?? y;
      if (Math.abs(floor - y) > 1.2 || vc.overlapsAny(box, solid, solid.length, 0) ||
          vc.sweep(box, p.x, p.z, x, z, solid, solid.length) >= 0) continue;
      return { x, z, y: floor };
    }
    return null;
  }
  function restoreSeat(p) {
    if (!p.seat || !localRun()) return false;
    const { car, air } = p.seat;
    const model = car && roadModel(car);
    if (model && CBZ.cityEnterVehicle) {
      const spot = roadSpot(p, car, model);
      if (!spot) return false;
      const c = CBZ.cityRestoreRoadCar(spot.x, spot.z, model, !!car.owned, car);
      if (!c) return false;
      c.pos.y = spot === p ? CBZ.player.pos.y : spot.y;
      c.group.rotation.y = c.heading = Number.isFinite(car.heading) ? car.heading : 0;
      c._pullSmashed = !!car.smashed;
      CBZ.cityMaterializeCar?.(c);
      CBZ.cityRestoreCarMods?.(c, car);
      if (car.wreck) CBZ.carWreck?.put(c, car.wreck);
      const cap = CBZ.vehicleFuel?.(c)?.capacity;
      if (cap && Number.isFinite(car.fuel)) c._fuel = Math.max(0, Math.min(cap, car.fuel));
      // Resume stationary. Loading time must never drive into traffic.
      if (CBZ.cityEnterVehicle(c, { instant: true })) {
        CBZ.player.pos.copy(c.pos);
        if (car.route) CBZ.cityArmored.restore(c, car.route);
        return true;
      }
      CBZ.cityScrapCar?.(c);
      return false;
    }
    if (!air || !CBZ.cityAirborneStart || !Number.isFinite(air.heading) || !Number.isFinite(air.speed) ||
        !(air.hp > 0) || !(p.y > CBZ.floorAt(p.x, p.z) + 2)) return false;
    const unit = flyingUnit(air.unit) ? air.unit : null, civil = civilType(air.type) ? air.type : null;
    if (!unit && !civil) return false;
    // Reuse the airframe from its home stand if it exists. A stolen plane
    // stays hot and is impounded on exit. Never hijack another active flight.
    if (unit === "b2_spirit") CBZ.strategicEnsureB2?.();
    const fleet = (CBZ.cityMilitaryVehicles || []).filter(r => r.model?.name === air.name &&
      (unit ? (r.b2 ? "b2_spirit" : r.unitId) === unit : r.airframeType === civil));
    let rec = fleet.find(r => r.hot && !r.owned && !r.issuedTo && !r.locked && !r.taken && !r.destroyed && !r._ferry);
    if (!fleet.length && (civil || (unit !== "b2_spirit" && CBZ.milModels?.has(unit)))) {
      rec = CBZ.citySpawnMilitaryUnit?.(unit || civil, p.x, p.z, air.heading, {hot:true, name:air.name, civilAirframe:civil});
    }
    if (!rec) return false;
    const f = CBZ.cityAirborneStart(rec,{here:true, x:p.x, z:p.z, alt:p.y, speed:air.speed,
      pitch:air.pitch, heading:air.heading});
    if (!f) return false;
    f.hp = Math.min(f.hp,air.hp);
    if (Number.isFinite(air.roll)) f.roll = air.roll;
    if (Number.isFinite(air.thr)) f.thr = air.thr;
    if (f.fuel && Number.isFinite(air.fuel)) f.fuel.litres = Math.max(0,Math.min(f.fuel.capacity,air.fuel));
    for (const k of flightStores) if (Number.isFinite(air[k]) && Number.isFinite(f[k])) f[k] = Math.max(0,Math.min(f[k],air[k]));
    return true;
  }
  let loadingUnit = null;
  CBZ.cityContinuePoint = function (game) {
    const w = CBZ.cityWorldPreview?.() || game.cityWorld || CBZ.cityWorldEnsure?.();
    if (!w?.originPlayed || !validPosition(w.lastPos) || game.escapedConvict) return null;
    const picked = normOrigin(game.cityOrigin);
    if ((game.cityOriginPicked && normOrigin(w.origin) !== picked) ||
        (picked === "pilot" && (game.cityOriginPicked || game.cityOriginPlanePicked))) return null;
    const unit = w.lastPos.seat?.air?.unit;
    if (unit && unit !== loadingUnit && flyingUnit(unit) && localRun() && CBZ.milModels?.load && !CBZ.milModels.has(unit)) {
      loadingUnit = unit;
      CBZ.milModels.load([unit]).catch(() => { loadingUnit = null; });
    }
    return w.lastPos;
  };
  // the same life goes on in another ledger (a guest's, net/netnation.js): his place is kept in that one
  CBZ.cityContinueOn = function (was, w) { if (positioned === was) positioned = w; };
  CBZ.cityContinueCapture = function (w) {
    const P = CBZ.player;
    if (w !== positioned || !w?.originPlayed || g.mode !== "city" || g._citySaveBlocked || g._cityGameOver ||
        !P || !validPosition(P.pos) || !Number.isFinite(P.pos.y)) return;
    if (w.lastPos && g.state !== "playing" && g.state !== "paused") return;
    if (P.dead || g.busted || P.hp <= 0) {
      if (w.lastPos) delete w.lastPos.seat;
      return;
    }
    w.lastPos = {
      x: P.pos.x, y: P.pos.y, z: P.pos.z,
      yaw: CBZ.cam?.yaw, pitch: CBZ.cam?.pitch, facing: CBZ.playerChar?.group?.rotation?.y,
      hp: P.hp, heat: g.heat, wanted: g.wanted,
    };
    // A damaged vehicle mod should never prevent saving the person.
    if (P.driving) {
      try {
        w.lastPos.seat = snapshotSeat(P);
        const at = P._vehicle?.pos;
        if (w.lastPos.seat?.car && validPosition(at) && Number.isFinite(at.y)) {
          w.lastPos.x = at.x; w.lastPos.y = at.y; w.lastPos.z = at.z;
        }
      } catch (e) { console.warn("[continue] vehicle", e); }
    }
    w.spawnPoint = g.citySpawnPoint ? { x: g.citySpawnPoint.x, z: g.citySpawnPoint.z } : null;
  };
  function restorePos(w) {
    const p = w.lastPos, P = CBZ.player;
    if (!validPosition(p) || !P?.pos || g.escapedConvict) return null;
    const y = Number.isFinite(p.y) && Math.abs(p.y) < 1e5 ? p.y : (CBZ.floorAt?.(p.x, p.z) || 0);
    P.pos.set(p.x, y, p.z);
    P.vy = 0;
    if (localRun() || /:back$/.test(CBZ.net?.url || "")) {                 // (back in his room after the page was killed: as hurt as he was)
      if (Number.isFinite(p.hp) && p.hp > 0) P.hp = Math.min(p.hp, P.maxHp || 200);
      if (Number.isFinite(p.heat) && p.heat > 0) {
        g.heat = p.heat;
        g.wanted = Math.max(0,Math.min(5,p.wanted | 0));
      }
    }
    const body = CBZ.playerChar?.group;
    if (body) {
      body.position.copy(P.pos);
      if (Number.isFinite(p.facing)) body.rotation.y = p.facing;
    }
    if (CBZ.cam && Number.isFinite(p.yaw)) {
      CBZ.cam.yaw = p.yaw;
      if (Number.isFinite(p.pitch)) CBZ.cam.pitch = p.pitch;
    }
    return p;
  }
  // First locate the streamer at the saved floor. Only AFTER its first tick
  // are the platforms and walls there to check. Resolve real overlaps using
  // the walking controller and find the support *beneath these feet*, so a
  // normal indoor save stays in its room even across a cold page load.
  CBZ.cityContinueSettle = function (result) {
    if (!result?.resume) return;
    const P = CBZ.player, pos = P.pos;
    const floor = () => CBZ.groundAt ? CBZ.groundAt(pos.x, pos.z, pos.y) : CBZ.floorAt?.(pos.x, pos.z, pos.y);
    const y = floor();
    if (result.resume.seat?.air) {
      try { if (restoreSeat(result.resume)) return; } catch (e) { console.warn("[continue] flight", e); }
    }
    if (Number.isFinite(y) && (pos.y < y || pos.y - y > 0.46)) pos.y = y;
    if (result.resume.seat?.car) {
      try { if (restoreSeat(result.resume)) return; } catch (e) { console.warn("[continue] car", e); }
    }
    if (CBZ.collide?.(pos, P.radius || 0.38, pos.y + 0.42, pos.y + 1.7)) {
      const movedY = floor();
      if (Number.isFinite(movedY)) pos.y = movedY;
    }
    CBZ.playerChar?.group?.position.copy(pos);
    CBZ.bodyTeleported?.(P);
  };

  (function wrapLedger() {
    // beginRun: each character gets THEIR home respawn back (citySpawnPoint
    // was never persisted before — died with the session; now it's per-char).
    const prevBegin = CBZ.cityWorldBeginRun;
    if (prevBegin) CBZ.cityWorldBeginRun = function () {
      positioned = null;
      const w = prevBegin.apply(this, arguments);
      try { g.citySpawnPoint = (w && w.spawnPoint) ? { x: w.spawnPoint.x, z: w.spawnPoint.z } : null; } catch (e) {}
      stripTestKit(w);
      return w;
    };
  })();

  /* THE TEST KIT, RETIRED ONCE PER SAVE. mode.js used to grant every sandbox
     run an RPG (selected) + carbine + sidearm, and the ledger saved whatever
     you were holding, so every old save carries that kit and restores it on
     top of the character's real arsenal: the RPG keeps coming back. The first
     time a ledger is loaded under this build, the kit's two heavy pieces are
     taken back (the sidearm stays: a pistol is a fair thing to own). Stamped
     on the ledger so a rocket launcher bought or looted LATER is never
     touched again. */
  function stripTestKit(w) {
    if (!w || w.testKitStripped) return;
    w.testKitStripped = true;
    if (CBZ.cityCampaignActive && CBZ.cityCampaignActive()) return;
    const has = CBZ.hasWeapon || function () { return false; };
    if (!has("bazooka") || !CBZ.lockWeapon) return;
    CBZ.lockWeapon("bazooka");
    if (has("carbine")) CBZ.lockWeapon("carbine");
    if (Array.isArray(w.weapons)) w.weapons = w.weapons.filter(function (id) { return id !== "bazooka" && id !== "carbine"; });
    if (w.currentWeapon === "bazooka" || w.currentWeapon === "carbine") w.currentWeapon = CBZ.currentWeaponId || null;
  }

  // ---- active scripted-scene state (one at a time) --------------------------
  let scene = null;
  // THE OPENING IS PLAYING. Raised by cityOriginApply for a run that begins
  // with one (state.js reads it in the same breath, to start the camera), and
  // put down by the tick below when that camera is done. It used to stay up
  // for the whole life of anybody who began with an opening: "is the opening
  // on?" was answered yes for the President's entire term, and everything that
  // may only happen behind that curtain (guards appearing: city/protection.js;
  // a fall that is not counted as one: core/sight.js) happened in front of him.
  let introActiveFlag = false, introOverT = 0;
  let pendingTP = false;    // one-shot: disarm fpsmode's FP-after-intro on the first frame of the run
  let introOptsCache = null;

  // A SCENE'S PEOPLE LEAVE ONLY UNSEEN. The doorman back at the bar door, the
  // raid cops in the penthouse: when their beat ends they stay where they are
  // until the player cannot see them (systems/leave.js's rule), then go.
  // `hard`: the world is being reset or left, nobody is there to see.
  const RETIRING = [];
  let HARD = false;
  function clearScene(hard) {
    HARD = !!hard;
    try { if (scene && scene.cleanup) { try { scene.cleanup(); } catch (e) {} } } finally { HARD = false; }
    scene = null;
    if (hard) { for (let i = 0; i < RETIRING.length; i++) despawnActor(RETIRING[i]); RETIRING.length = 0; }
  }
  function retireActor(a) {
    if (!a || !a.group) return;
    if (HARD || !CBZ.leave || !CBZ.leave.unseen || !a.group.parent) { despawnActor(a); return; }
    if (RETIRING.indexOf(a) < 0) RETIRING.push(a);
  }
  function tickRetiring() {
    for (let i = RETIRING.length - 1; i >= 0; i--) {
      const a = RETIRING[i];
      if (!a || !a.group || !a.group.parent || CBZ.leave.unseen(a.group.position)) { despawnActor(a); RETIRING.splice(i, 1); }
    }
  }

  function arena() { return CBZ.city && CBZ.city.arena; }

  // dispose a one-off scripted actor's rig (mirrors police.js clearCityCops'
  // disposal loop) — used for both the raid cops and the bouncer once their
  // scene beat is done, since neither is ever added to the normal AI arrays.
  function despawnActor(a) {
    if (!a || !a.group) return;
    if (a.group.parent) a.group.parent.remove(a.group);
    a.group.traverse(function (o) {
      if (o.isSprite) return;
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      if (o.material) {
        const m = o.material;
        if (Array.isArray(m)) m.forEach(function (x) { if (x && !x._shared && x.dispose) try { x.dispose(); } catch (e) {} });
        else if (m && !m._shared && m.dispose) try { m.dispose(); } catch (e) {}
      }
    });
  }

  // spawn a cop via the shared police rig, lift it to an arbitrary floor Y,
  // then IMMEDIATELY pull it out of CBZ.cityCops — the live police AI
  // (city/police.js onUpdate 35/40) would otherwise instantly re-target /
  // re-ground it (cops normally live at y=0 and hunt off g.wanted, which is
  // 0 during this scene). We drive position/animation ourselves every frame
  // and dispose the rig by hand when the scene ends.
  function scriptedCop(x, z, y, swat) {
    if (!CBZ.citySpawnCop) return null;
    const c = CBZ.citySpawnCop(x, z, !!swat);
    if (!c) return null;
    c.pos.y = y || 0;
    const cops = CBZ.cityCops;
    const idx = cops ? cops.indexOf(c) : -1;
    if (idx >= 0) cops.splice(idx, 1);
    c.hp = 999999; c.dead = false; c._scripted = true;
    return c;
  }
  // a scripted officer walks through CBZ.moves like everybody else: velocity,
  // braking arrival, bounded turn, and the legs animate what the body did
  const _scrMo = { speed: 0, stop: 0.3, accel: 3.6, lod: 1 };
  function stepScriptedTo(c, floorY, tx, tz, spd, dt) {
    const dx = tx - c.pos.x, dz = tz - c.pos.z, gd = Math.hypot(dx, dz) || 1e-4;
    const m = CBZ.moves.motor(c);
    _scrMo.speed = spd; _scrMo.accel = spd > 3 ? 5.5 : 3.6;
    CBZ.moves.step(m, c.pos, c.group.rotation.y, tx, tz, _scrMo, dt);
    c.group.rotation.y = m.yaw;
    c.pos.y = floorY;
    // don't run THROUGH desks/walls on the way — and pass the actor's real
    // standing band, else collide() treats every collider on every OTHER
    // floor of the tower as blocking too (its height gate needs feetY/headY).
    if (CBZ.collide) CBZ.collide(c.pos, 0.45, floorY + 0.1, floorY + 1.9);
    c.pos.y = floorY;                            // re-seat on the slab after any nudge
    if (CBZ.animChar) CBZ.animChar(c.char, m.gs, dt);
    return gd;
  }

  // Every origin defines its own armament — mode.js's default CITY test
  // loadout (bazooka/carbine/sidearm, granted earlier in the same reset())
  // would make "starts with (only) a pistol" meaningless, so each opening
  // strips back to bare hands first and grants exactly what its story says.
  function stripLoadout() {
    if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
    if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
  }

  // Find an OPEN standing spot on a furnished floor: honors the building's
  // own clearFloorPoint gate (door swing / stairwell run / lift shafts — the
  // same gate the furnisher itself places around) AND the real solid
  // colliders (desks, beds, partition walls) in the floor's standing band,
  // so neither the player nor a scripted cop ever spawns inside furniture.
  // Falls back to the preferred point if the spiral finds nothing.
  function clearSpot(b, floorY, wx, wz, maxR) {
    const bx = (b && b.ox != null) ? b.ox : 0, bz = (b && b.oz != null) ? b.oz : 0;
    const cols = (b && b.colliders) || [];
    function open(x, z) {
      if (b && typeof b.clearFloorPoint === "function" && !b.clearFloorPoint(x - bx, z - bz, 0.6)) return false;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (c.y1 != null && (c.y1 < floorY + 0.2 || c.y0 > floorY + 1.9)) continue;   // outside the standing band
        if (x > c.minX - 0.35 && x < c.maxX + 0.35 && z > c.minZ - 0.35 && z < c.maxZ + 0.35) return false;
      }
      return true;
    }
    if (open(wx, wz)) return { x: wx, z: wz };
    for (let r = 0.8; r <= (maxR || 6.5); r += 0.8)
      for (let a = 0; a < 6.28; a += 0.524) {
        const x = wx + Math.cos(a) * r, z = wz + Math.sin(a) * r;
        if (open(x, z)) return { x: x, z: z };
      }
    return { x: wx, z: wz };
  }

  // ---- lot finders ------------------------------------------------------
  function findOfficeLot() {
    const A = arena(); if (!A || !A.lots) return null;
    let best = null, bestS = -1;
    for (const lot of A.lots) {
      if (!lot || lot.kind !== "office" || !lot.building) continue;
      const st = lot.building.storeys || 0;
      if (st > bestS) { bestS = st; best = lot; }
    }
    return best;
  }
  // THE EXEC'S TOWER: the flagship 52-storey mega-tower — the ACTUAL tallest
  // building the city generates — when its executive floor was built
  // (CBZ.CONFIG.EXEC_TOP_OFFICE → buildings.js makeMegaTower → exec_office.js
  // stamps building.execOffice). A 12-storey office lot only ever "read" tall;
  // the Spire is 3.5× that. Falls back to the old tallest-office pick when the
  // flag is off / the flagship didn't build (headless minimal city).
  function findExecTower() {
    const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const lot = mt && mt.lot;
    if (lot && lot.building && lot.building.execOffice && lot.building.execOffice.floorY != null) return lot;
    return findOfficeLot();
  }
  // Derived from the LIVE town registry (city/citytemplates.js's
  // CBZ.CITY_TEMPLATES — the one place every themed town, present and
  // future, is defined) instead of a literal snapshot that goes stale the
  // moment a new town ships (harvestmarket/pinecrest shipped after the
  // original literal here and were silently never preferred). Falls back to
  // the last-known-good literal only if the registry hasn't loaded yet.
  function townIds() {
    if (CBZ.CITY_TEMPLATES) {
      const out = {};
      for (const k in CBZ.CITY_TEMPLATES) out[k] = 1;
      return out;
    }
    return { goldspire: 1, capeharbor: 1, neonreef: 1, foundry: 1, harvestmarket: 1, pinecrest: 1 };
  }
  function findBarLot() {
    const TOWN_IDS = townIds();
    const A = arena(); if (!A || !A.lots) return null;
    let town = null, any = null;
    for (const lot of A.lots) {
      if (!lot || lot.kind !== "bar" || !lot.building || !lot.building.door) continue;
      if (!any) any = lot;
      if (lot.district && TOWN_IDS[lot.district]) { town = lot; break; }
    }
    return town || any;
  }
  // THE TENANT'S BUILDING. This used to take the TALLEST home tower, which is
  // always the Spire, the flagship with a penthouse on top; its units[0] is
  // storey 0, which on the Spire is the drive-in HANGAR deck. So "one room,
  // one mattress" woke up among the parked supercars of the richest building
  // in the city. A man with $12 lives in an ordinary tower: never the
  // flagship, the cheapest address tier first, the tallest of those.
  function findTenantTower() {
    const A = arena(); if (!A) return null;
    const pool = A.homeLots || A.lots;
    if (!pool) return null;
    let best = null, bestK = -1e9;
    for (const lot of pool) {
      if (!lot || lot.kind !== "tower" || !lot.building || !lot.building.home) continue;
      const h = lot.building.home;
      if (h.flagship) continue;
      const st = lot.building.storeys || 0;
      if (st < 3) continue;
      const k = -((h.tier | 0) * 1000) + st;              // poorest tier first, then tallest
      if (k > bestK) { bestK = k; best = lot; }
    }
    if (best) return best;
    for (const lot of pool) if (lot && lot.kind === "tower" && lot.building && lot.building.home) return lot;
    return null;
  }
  // WHICH FLOOR: an ordinary flat a couple of storeys up (never the ground
  // plate, which in a tower is the lobby or a garage), cheapest units first.
  function tenantFloorY(lot) {
    const units = (CBZ.cityFloorUnits && lot) ? (CBZ.cityFloorUnits(lot) || []) : [];
    const b = lot && lot.building;
    const ground = (b && b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const ups = units.filter(function (u) { return u && u.floorY != null && u.floorY > ground + 2.0; });
    ups.sort(function (a, c) { return ((a.tier | 0) - (c.tier | 0)) || (a.floorY - c.floorY); });
    if (ups.length) return ups[Math.min(1, ups.length - 1)].floorY;
    return units.length ? units[0].floorY : ground;
  }

  // THE WALL THE MATTRESS GOES AGAINST. Nobody sleeps on a mattress floating
  // in the middle of a room: it is pushed along a wall. Nearest solid that is
  // a WALL (spans waist height, runs 2.2 m or more), with the side it faces.
  function wallBeside(b, floorY, x, z, maxD) {
    const cols = (b && b.colliders) || [];
    let best = null;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (c.y1 == null || c.y1 < floorY + 1.2 || c.y0 > floorY + 0.4) continue;
      const sx = c.maxX - c.minX, sz = c.maxZ - c.minZ;
      if (Math.max(sx, sz) < 2.2 || Math.min(sx, sz) > 0.8) continue;
      const qx = Math.max(c.minX, Math.min(c.maxX, x)), qz = Math.max(c.minZ, Math.min(c.maxZ, z));
      const d = Math.hypot(x - qx, z - qz);
      if (d <= 0.05 || d > maxD) continue;
      if (!best || d < best.d) best = { d: d, c: c };
    }
    if (!best) return null;
    const c = best.c, alongX = (c.maxX - c.minX) >= (c.maxZ - c.minZ);
    if (alongX) {
      const s = z > (c.minZ + c.maxZ) / 2 ? 1 : -1;
      return { nx: 0, nz: s, face: s > 0 ? c.maxZ : c.minZ, lo: c.minX, hi: c.maxX, alongX: true, c: c };
    }
    const s = x > (c.minX + c.maxX) / 2 ? 1 : -1;
    return { nx: s, nz: 0, face: s > 0 ? c.maxX : c.minX, lo: c.minZ, hi: c.maxZ, alongX: false, c: c };
  }

  // does the squat's whole footprint (frame: long axis local x, wall at -z)
  // land on open floor? Sampled on a grid over the mattress + crate + duffel
  // + the blanket spill, against the building's gate and its real solids.
  function squatFits(b, floorY, cx, cz, yaw) {
    const cols = (b && b.colliders) || [];
    const bx = (b && b.ox != null) ? b.ox : 0, bz = (b && b.oz != null) ? b.oz : 0;
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (let lx = -1.4; lx <= 1.75; lx += 0.35) for (let lz = -0.42; lz <= 1.05; lz += 0.35) {
      // local (lx, lz) -> world: +z maps to (sin yaw, cos yaw), +x to (cos yaw, -sin yaw)
      const x = cx + lx * cs + lz * sn, z = cz - lx * sn + lz * cs;
      if (b && typeof b.clearFloorPoint === "function" && !b.clearFloorPoint(x - bx, z - bz, 0.05)) return false;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (c.y1 != null && (c.y1 < floorY + 0.05 || c.y0 > floorY + 1.0)) continue;
        if (x > c.minX - 0.04 && x < c.maxX + 0.04 && z > c.minZ - 0.04 && z < c.maxZ + 0.04) return false;
      }
    }
    return true;
  }

  // THE SQUAT: a real twin air mattress (vinyl body, flocked top, a valve),
  // a pillow, a fleece blanket kicked half onto the floor, an upturned milk
  // crate for a nightstand with the phone charging off the wall, a clothes
  // pile, a duffel with everything he owns, last night's pizza box and cans.
  // Built with the exec suite's mesh kit (CBZ.cityMeshKit): real shapes,
  // one merged mesh per material. Frame: long axis local x (head at -x), the
  // wall at local -z, the open floor at +z. Re-staging removes the old one.
  let squat = null;
  function clearSquat() {
    if (!squat) return;
    if (squat.parent) squat.parent.remove(squat);
    squat.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    squat = null;
  }
  function blanketGeo(THREE, hs) {
    const BW = 1.45, BD = 1.75, nx = 26, nz = 30;
    const g = new THREE.PlaneGeometry(BW, BD, nx, nz);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const TOP = 0.236, HX = 0.9, HZ = 0.46;
    for (let i = 0; i < p.count; i++) {
      const wx = p.getX(i) + 0.32, wz = p.getZ(i) + 0.3;
      let wr = 0.022 * Math.sin(wx * 9.0 + wz * 3.1) + 0.016 * Math.sin(wz * 13.0 - wx * 5.3) + 0.01 * Math.sin(wx * 23 + wz * 17);
      const lump = 0.07 * Math.exp(-((wx - 0.35) * (wx - 0.35) * 6 + (wz + 0.05) * (wz + 0.05) * 9));
      const over = Math.max(0, Math.abs(wx) - HX, Math.abs(wz) - HZ);
      let y;
      if (over <= 0) y = TOP + Math.max(-0.01, wr) + lump;
      else {
        y = TOP + wr * 0.5 - over * 2.8;
        if (y < 0.012) y = 0.012 + Math.max(0, wr * 0.6) + 0.03 * hs(i, 3) * Math.max(0, 1 - over * 2);
      }
      p.setXYZ(i, wx, y, wz);
    }
    g.computeVertexNormals();
    return g;
  }
  function buildSquat(root, x, y, z, rotY) {
    const THREE = window.THREE;
    clearSquat();
    if (!THREE || !root || !CBZ.cityMeshKit) return null;
    const K = CBZ.cityMeshKit(y), M = K.M, hs = CBZ.cityMeshKit.hash;
    K.at(x, z, rotY || 0);
    // the mattress: grey-blue vinyl body, navy flocked top in long I-beam
    // channels, the valve on the foot end
    K.rbox(M.satin, 0, 0.1, 0, 1.88, 0.2, 0.97, 0.085, 0x56647a);
    K.rbox(M.paint, 0, 0.2, 0, 1.76, 0.02, 0.86, 0.009, 0x26314a);
    for (let i = 0; i < 7; i++) {
      K.cyl(M.paint, 0, 0.19, -0.37 + i * 0.1233, 0.036, 0.036, 1.66, 12, 0x2b3752, 0, 0, Math.PI / 2);
    }
    K.cyl(M.satin, 0.94, 0.14, 0.3, 0.022, 0.022, 0.03, 12, 0x2a2e33, 0, 0, Math.PI / 2);
    // pillow at the head, a little crooked, a lived-in off-white
    K.rbox(M.paint, -0.63, 0.285, -0.08, 0.54, 0.12, 0.38, 0.055, 0xd8d0c0, 0.04, 0.12, 0.05);
    // the fleece blanket, kicked off the open side onto the floor
    K.geo(M.leaf, blanketGeo(THREE, hs), 0, 0, 0, 0x6b5a4b);
    // an upturned milk crate at the head end, against the wall
    K.at(x, z, rotY || 0);
    const cx = -1.25, cz = -0.26, CW = 0.33, CH = 0.28, CB = 0x2b4f8c;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(M.satin, cx + sx * (CW / 2 - 0.012), CH / 2, cz + sz * (CW / 2 - 0.012), 0.024, CH, 0.024, CB);
    for (const yy of [0.012, 0.1, 0.18, CH - 0.012]) {
      K.box(M.satin, cx, yy, cz + CW / 2 - 0.01, CW, 0.018, 0.02, CB);
      K.box(M.satin, cx, yy, cz - CW / 2 + 0.01, CW, 0.018, 0.02, CB);
      K.box(M.satin, cx + CW / 2 - 0.01, yy, cz, 0.02, 0.018, CW, CB);
      K.box(M.satin, cx - CW / 2 + 0.01, yy, cz, 0.02, 0.018, CW, CB);
    }
    for (let i = -2; i <= 2; i++) {
      K.box(M.satin, cx + i * 0.06, CH - 0.01, cz, 0.012, 0.02, CW - 0.02, CB);
      K.box(M.satin, cx, CH - 0.01, cz + i * 0.06, CW - 0.02, 0.02, 0.012, CB);
    }
    // on it: the phone charging, a water bottle, a lighter
    K.rbox(M.satin, cx + 0.05, CH + 0.006, cz + 0.06, 0.075, 0.009, 0.155, 0.006, 0x111214, 0, 0.5, 0);
    K.box(M.emit, cx + 0.05, CH + 0.0112, cz + 0.06, 0.062, 0.001, 0.13, 0x10161c, 0, 0.5, 0);
    K.tube(M.paint, [cx + 0.02, CH + 0.005, cz - 0.01], [cx - 0.08, CH + 0.004, cz - 0.12], 0.003, 0xe8e8e8, 5);
    K.tube(M.paint, [cx - 0.08, CH + 0.004, cz - 0.12], [cx - 0.1, 0.3, -0.505], 0.003, 0xe8e8e8, 5);
    K.box(M.paint, cx - 0.1, 0.3, -0.508, 0.072, 0.115, 0.008, 0xefeee8);
    K.box(M.paint, cx - 0.1, 0.285, -0.49, 0.03, 0.04, 0.03, 0xf4f4f2);
    K.cyl(M.satin, cx - 0.08, CH + 0.11, cz + 0.08, 0.033, 0.033, 0.22, 14, 0x9fc3d6);
    K.cyl(M.paint, cx - 0.08, CH + 0.23, cz + 0.08, 0.016, 0.016, 0.02, 10, 0xf2f2f2);
    K.box(M.satin, cx + 0.1, CH + 0.009, cz - 0.08, 0.025, 0.012, 0.075, 0xc0392b, 0, 0.9, 0);
    // a duffel at the foot, against the wall: everything he owns
    K.cyl(M.satin, 1.28, 0.15, -0.3, 0.15, 0.15, 0.42, 16, 0x1c1e22, 0, 0, Math.PI / 2);
    K.sphere(M.satin, 1.07, 0.15, -0.3, 0.15, 0x1c1e22, 0.35, 1, 1);
    K.sphere(M.satin, 1.49, 0.15, -0.3, 0.15, 0x1c1e22, 0.35, 1, 1);
    K.box(M.satin, 1.28, 0.297, -0.3, 0.44, 0.006, 0.02, 0x0c0d0f);
    K.tube(M.satin, [1.12, 0.26, -0.36], [1.28, 0.36, -0.36], 0.01, 0x2a2d31, 6);
    K.tube(M.satin, [1.28, 0.36, -0.36], [1.44, 0.26, -0.36], 0.01, 0x2a2d31, 6);
    // yesterday's clothes on the floor by the foot, open side
    K.sphere(M.paint, 1.45, 0.05, 0.62, 0.2, 0x55585e, 1.3, 0.35, 1.0);
    K.sphere(M.paint, 1.6, 0.035, 0.38, 0.18, 0x2c3a52, 1.6, 0.25, 0.7);
    K.sphere(M.paint, 1.3, 0.03, 0.85, 0.14, 0xd8d8d2, 1.2, 0.25, 1.0);
    // last night: a pizza box and the cans
    K.at(x, z, rotY || 0);
    K.rbox(M.paint, -0.75, 0.021, 0.88, 0.38, 0.042, 0.38, 0.004, 0xb99a6c, 0, 0.35, 0);
    K.box(M.paint, -0.75, 0.0425, 0.88, 0.2, 0.001, 0.14, 0x8a2f24, 0, 0.35, 0);
    K.cyl(M.chrome, -1.1, 0.033, 0.5, 0.033, 0.033, 0.122, 14, 0xb9bec4, 0, 0.6, Math.PI / 2);
    K.cyl(M.satin, -1.1, 0.033, 0.5, 0.0335, 0.0335, 0.05, 14, 0x9b1f25, 0, 0.6, Math.PI / 2);
    K.cyl(M.chrome, -1.3, 0.061, 0.62, 0.033, 0.033, 0.122, 14, 0xb9bec4);
    K.cyl(M.satin, -1.3, 0.07, 0.62, 0.0335, 0.0335, 0.05, 14, 0x9b1f25);
    const grp = new THREE.Group();
    grp.name = "tenant-squat";
    K.flush(grp, "tenant-squat");
    root.add(grp);
    squat = grp;
    return grp;
  }

  // Generic safe fallback spawn used whenever an origin's SCENE can't be
  // staged (its lot came back null on procedural bad luck — defect #3): the
  // character's GRANTS (cash/bank/debt/outfit/weapon/drunk-level) already
  // landed unconditionally before this runs, so the player is never worse
  // off — they just wake up on the street instead of inside a staged beat.
  function genericSafeSpawn() {
    const A = arena();
    const P = CBZ.player;
    const sx = (A && A.spawn) ? A.spawn.x : 0, sz = (A && A.spawn) ? A.spawn.z : 0;
    const gy = CBZ.floorAt ? CBZ.floorAt(sx, sz) : 0;
    if (P && P.pos) { P.pos.set(sx, gy, sz); P.vy = 0; P.grounded = true; }
    if (CBZ.playerChar) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, 0, 0); }
    if (CBZ.cam) { CBZ.cam.yaw = Math.PI; CBZ.cam.pitch = 0.28; }
    if (CBZ.cityFaceOpen) CBZ.cityFaceOpen(P);
    scene = null;
  }

  // ---------------------------------------------------------------
  // EXEC — top of the tallest tower, suit/watch/shades, REAL MARKET
  // CRASH, descend to L1
  // ---------------------------------------------------------------
  // THE REAL PORTFOLIO (EXEC_REAL_CRASH): spread `total` dollars across every
  // listed ticker as GRANTED share positions (stocks.grant — the ipo() idiom:
  // real qty + cost basis, no cash moved, no herd impact). Deterministic sym
  // order. Returns the dollar value actually placed (0 → no exchange, caller
  // falls back to a bank balance so the start is never silently poorer).
  function grantExecPortfolio(total) {
    const S = CBZ.stocks;
    if (!S || !S.list || !S.grant) return 0;
    let rows = [];
    try { rows = S.list().filter(function (st) { return st && isFinite(st.price) && st.price > 0; }); } catch (e) { return 0; }
    if (!rows.length) return 0;
    rows.sort(function (a, b) { return a.sym < b.sym ? -1 : a.sym > b.sym ? 1 : 0; });
    const per = total / rows.length;
    let placed = 0;
    for (const st of rows) {
      const sh = Math.max(1, Math.round(per / st.price));
      try { placed += S.grant(st.sym, sh) || 0; } catch (e) {}
    }
    return Math.round(placed);
  }
  // What the laptop's "Brokerage" cell shows: the LIVE portfolio value plus
  // any swept bank balance — the same numbers netWorth()/charpanel read.
  function execBrokerage() {
    let v = g.cityBank || 0;
    if (CBZ.stocks && CBZ.stocks.portfolioValue) { try { v += CBZ.stocks.portfolioValue(); } catch (e) {} }
    return Math.round(v);
  }
  // GRANTS (defect #3): cash/portfolio/outfit/weapon-strip + ice apply
  // unconditionally, whether or not a real office lot can be found.
  function grantExec(game) {
    const T = ORIGIN_TUNING.exec;
    stripLoadout();                                 // a pen, not an RPG
    game.cash = T.startCash;
    if (CBZ.CONFIG && CBZ.CONFIG.EXEC_REAL_CRASH) {
      // the brokerage is REAL share positions on the exchange; whatever the
      // exchange couldn't place (thin/absent roster) stays a real bank balance
      // so his opening net worth is the same 10M either way.
      const placed = grantExecPortfolio(T.startBank);
      game.cityBank = Math.max(0, T.startBank - placed);
    } else {
      game.cityBank = T.startBank;
    }
    if (CBZ.cityWearOutfit && !CBZ.cityWearOutfit("exec_suit", { silent: true })) CBZ.cityWearOutfit("suit", { silent: true });
    // Gold watch + designer shades — owned + worn so bling + drip read live.
    try {
      const e = CBZ.cityEcon;
      if (e && e.add) {
        e.add("Gold Watch", 1);
        e.add("Designer Shades", 1);
      }
      if (CBZ.cityGrantItem) CBZ.cityGrantItem("watch_gold");
      if (CBZ.cityEquip) CBZ.cityEquip("Designer Shades");
      if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();
    } catch (err) {}
  }

  /* HIS LAPTOP IS ON HIS DESK. It used to be an HTML card faded over the
     middle of the screen (traffic-light dots, "MARGIN TERMINAL", a joke line
     at the bottom): a popup, the fourth wall. Now the screen is a canvas on
     the real laptop exec_office.js builds on the walnut desk
     (b.execOffice.laptop is its pose), the opening camera looks down at it,
     and the numbers die on it in the room. It stays on the desk afterwards,
     still showing the wreck, for anyone who walks back up to it. */
  const LAP_W = 512, LAP_H = 320;
  let lap = null;           // { canvas, ctx, tex, mesh, pose }
  function laptopMount(pose) {
    if (lap && lap.pose === pose) return lap;
    laptopUnmount();
    const THREE = window.THREE;
    if (!pose || !THREE || typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = LAP_W; canvas.height = LAP_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!root) return null;
    canvas._cbzRead = "board";
    const tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xdadada, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(pose.w, pose.h), mat);
    mesh.position.set(pose.x, pose.y, pose.z);
    mesh.rotation.set(pose.tilt || 0, pose.yaw || 0, 0, "YXZ");
    mesh.name = "exec-laptop-screen";
    mesh.userData.keep = true;
    root.add(mesh);
    lap = { canvas: canvas, ctx: ctx, tex: tex, mesh: mesh, pose: pose };
    return lap;
  }
  function laptopUnmount() {
    if (!lap) return;
    if (lap.mesh.parent) lap.mesh.parent.remove(lap.mesh);
    lap.mesh.geometry.dispose(); lap.mesh.material.dispose(); lap.tex.dispose();
    lap = null;
  }
  // the brokerage window as it looks on his screen; crashed = the margin call
  function paintLaptop(cash, bank, crashed) {
    if (!lap) return;
    const x = lap.ctx, W = LAP_W;
    const fmt = function (n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); };
    const GRN = "#57c878", RED = "#ff5b5b", AMB = "#ffd451", DIM = "#7d8796";
    x.fillStyle = "#0d1118"; x.fillRect(0, 0, W, LAP_H);
    // window chrome: title bar with the firm's terminal name
    x.fillStyle = "#070a0e"; x.fillRect(0, 0, W, 30);
    x.fillStyle = "#1c2330"; x.fillRect(0, 30, W, 1);
    x.fillStyle = "#8a93a3"; x.font = "bold 13px Arial"; x.fillText("Sterling Margin Terminal", 14, 20);
    x.fillStyle = DIM; x.font = "12px Arial"; x.fillText("Portfolio, live", W - 116, 20);
    // the headline number
    x.fillStyle = DIM; x.font = "bold 12px Arial"; x.fillText("NET POSITION", 18, 58);
    x.fillStyle = crashed ? RED : GRN; x.font = "bold 44px Arial";
    x.fillText(fmt((cash | 0) + (bank | 0)), 16, 104);
    x.fillStyle = crashed ? RED : AMB; x.font = "bold 15px Arial";
    x.fillText(crashed ? "-100.00%   LIQUIDATED" : "-0.4%   pre-market", 18, 128);
    // two cells
    const cell = function (cx, label, val) {
      x.fillStyle = "#0a0d12"; x.fillRect(cx, 146, 230, 56);
      x.strokeStyle = "#232a36"; x.lineWidth = 1; x.strokeRect(cx + 0.5, 146.5, 229, 55);
      x.fillStyle = DIM; x.font = "12px Arial"; x.fillText(label, cx + 12, 166);
      x.fillStyle = "#e8edf4"; x.font = "bold 18px Arial"; x.fillText(val, cx + 12, 191);
    };
    cell(18, "Cash", fmt(cash));
    cell(264, "Brokerage", fmt(bank));
    // the day's line: a gentle wobble, or the cliff
    x.strokeStyle = crashed ? RED : GRN; x.lineWidth = 2; x.beginPath();
    for (let i = 0; i <= 60; i++) {
      const px = 18 + i * (476 / 60);
      let py = 250 + Math.sin(i * 0.7) * 4 + Math.sin(i * 0.23) * 6;
      if (crashed && i > 44) py = Math.min(276, 250 + (i - 44) * (i - 44) * 0.2);
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.stroke();
    if (crashed) {
      x.fillStyle = "rgba(255,91,91,0.12)"; x.fillRect(18, 282, 476, 28);
      x.strokeStyle = "rgba(255,91,91,0.5)"; x.strokeRect(18.5, 282.5, 475, 27);
      x.fillStyle = "#ff9e9e"; x.font = "bold 13px Arial";
      x.fillText("MARGIN CALL. Positions liquidated. Accounts frozen.", 30, 301);
    }
    lap.tex.needsUpdate = true;
  }

  function fireExecCrash() {
    const T = ORIGIN_TUNING.exec;
    const fmt$ = function (n) { return "$" + Math.round(Math.max(0, n || 0)).toLocaleString(); };
    let lost = 0;
    if (CBZ.CONFIG && CBZ.CONFIG.EXEC_REAL_CRASH) {
      // THE CRASH IS REAL, end to end:
      //  1) the MARKET collapses — stocks.crashAll() marks every listing down
      //     ~97% in one print (every chart, ticker, adboard and phone STOCKS
      //     row shows the same cliff, and stays red);
      //  2) the MARGIN CALL — the broker force-liquidates every position at
      //     the crashed prints through the real sell API (proceeds land in
      //     cash via the canonical faucet);
      //  3) the SEIZURE — proceeds, walking-around cash and the account sweep
      //     all go against the margin loan; it STILL doesn't cover it. Balance
      //     zero, residual loan due. Every readout (laptop, charpanel
      //     netWorth, phone bank app) reads the same zeros because they all
      //     read the same state this actually changed.
      const S = CBZ.stocks;
      const cash0 = g.cash || 0, bank0 = g.cityBank || 0;
      let port0 = 0;
      if (S && S.portfolioValue) { try { port0 = S.portfolioValue(); } catch (e) {} }
      if (S && S.crashAll) { try { S.crashAll(0.97); } catch (e) {} }
      if (S && S.sellAll && g.cityPortfolio) {
        try { for (const sym of Object.keys(g.cityPortfolio)) S.sellAll(sym); } catch (e) {}
      }
      lost = Math.round(cash0 + bank0 + port0);
      g.cash = 0;
      g.cityBank = 0;
      g.cityDebt = Math.max(g.cityDebt || 0, T.marginDebt || 250000);
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    } else {
      // legacy scripted zero-out (EXEC_REAL_CRASH off)
      lost = (g.cash || 0) + (g.cityBank || 0);
      g.cash = 0;
      g.cityBank = 0;
      if (g.cityDebt == null || g.cityDebt < 250000) g.cityDebt = 250000;  // margin loan still due
    }
    paintLaptop(0, 0, true);
    if (CBZ.cityWorldCommit) try { CBZ.cityWorldCommit(); } catch (e) {}
    if (CBZ.cityPhoneNotify) {
      try {
        CBZ.cityPhoneNotify({
          app: "bank",
          from: "Apex Brokerage",
          text: "MARGIN CALL, positions liquidated at the low. " + fmt$(lost) +
            " gone. Outstanding margin balance " + fmt$((T.marginDebt || 250000)) + " due immediately.",
        });
      } catch (e) {}
    }
    // no "-$10,000,000" banner: the screen in front of him and the buzz of
    // the phone in his pocket are the news
    if (CBZ.sfx) try { CBZ.sfx("empty"); } catch (e) {}
  }

  // SCENE: the executive floor at the crown of the tallest tower (storey 50
  // of the Spire, ~160m — exec_office.js's suite; tallest-office fallback),
  // laptop crash, then free-roam descent to street level (the suite's express
  // lift rides straight to the door; the walk-in tower lift serves the roof).
  function sceneExec(game) {
    const lot = findExecTower();
    if (!lot || !lot.building) return null;
    const b = lot.building;
    const FH = b.FH || 4.6;
    const storeys = b.storeys || 1;
    const eo = b.execOffice && b.execOffice.floorY != null ? b.execOffice : null;
    const floorY = eo ? eo.floorY
      : (b.floorTops && b.floorTops[storeys - 1] != null) ? b.floorTops[storeys - 1] : (storeys - 1) * FH;
    const groundY = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0;
    const w = b.w || (lot.w || 24);
    const bx = (b.ox != null) ? b.ox : lot.cx, bz = (b.oz != null) ? b.oz : lot.cz;
    // In the suite he stands behind HIS desk facing the office door; the
    // generic fallback keeps the old stairwell-facing placement.
    const entry = (eo && eo.face) ? { x: eo.face.x, z: eo.face.z }
      : clearSpot(b, floorY, bx - w / 2 + (b.stairW || 3.2) + 1.4, bz);
    const spot = (eo && eo.spawn) ? clearSpot(b, floorY, eo.spawn.x, eo.spawn.z, 2.5)
      : clearSpot(b, floorY, bx + w / 2 - 2.4, bz);

    const P = CBZ.player;
    P.pos.set(spot.x, floorY, spot.z); P.vy = 0; P.grounded = true;
    // he opens looking DOWN AT HIS LAPTOP (the desk's real one), not at the
    // door: the first thing the player reads is his screen
    const lapPose = eo && eo.laptop ? eo.laptop : null;
    const look = lapPose || entry;
    const facing = Math.atan2(look.x - spot.x, look.z - spot.z);
    if (CBZ.playerChar) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, facing, 0); }
    if (CBZ.cam) { CBZ.cam.yaw = facing + Math.PI; CBZ.cam.pitch = lapPose ? 0.5 : 0.32; }

    // (the tower's door was his place to wake up after a death, under the word HOME: the firm is gone
    //  and he does not live there. He wakes where anybody without a home does: city/death.js)

    // (no narrator card: the suite, the suit and the laptop say who he is)

    const T = ORIGIN_TUNING.exec;
    laptopMount(lapPose);
    paintLaptop(g.cash != null ? g.cash : T.startCash, execBrokerage() || T.startBank, false);

    scene = {
      kind: "exec", t: 0, phase: "laptop", crashed: false, hinted: false,
      floorY: floorY, groundY: groundY, lot: lot, entry: entry,
      cops: [], barkT: -99,
      // Wall-clock anchor: headless SwiftShader crawls sim-dt ~60×, so the
      // laptop/phone beat must not depend on accumulated game dt alone.
      wall0: (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(),
      cleanup: function () {
        // the laptop stays on the desk, still showing whatever it showed last
        for (const c of this.cops) retireActor(c);
        this.cops.length = 0;
      },
    };
    return { compact: true };
  }

  function execWallSec(s) {
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    return Math.max(0, (now - (s.wall0 || now)) / 1000);
  }

  function tickExec(dt) {
    const s = scene;
    const T = ORIGIN_TUNING.exec;
    s.t += dt;
    const P = CBZ.player;
    // Prefer wall-clock for the staged laptop beat; sim dt still drives descend.
    const wt = execWallSec(s);

    if (s.phase === "laptop") {
      // The laptop shows the REAL balances (live cash + live portfolio value —
      // the same numbers charpanel/netWorth read) with a cosmetic pre-market
      // flutter, then the real crash fires.
      if (!s.crashed && wt >= T.crashAfterSec) {
        s.crashed = true;
        fireExecCrash();
      } else if (!s.crashed) {
        const flut = 1 + Math.sin(wt * 9.1) * 0.004;   // deterministic display flutter only
        paintLaptop(Math.round(g.cash || 0), Math.round(execBrokerage() * flut), false);
      }
      if (wt >= T.laptopSec) {
        // no "GROUND FLOOR" banner, no pin on the door: he is broke on the
        // fiftieth floor and the lift is across the room
        s.phase = "descend"; s.t = 0;
        s.wall0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      }
      return;
    }

    if (s.phase === "descend") {
      // Free movement — player can already use elevators/stairs. End the
      // scripted beat once they're near ground floor of this tower OR far
      // enough from the top plate that they clearly left the penthouse.
      if (!P || !P.pos) return;
      const nearGround = P.pos.y <= (s.groundY + T.groundYSlop);
      const leftTop = P.pos.y < (s.floorY - 3.5);
      if (nearGround || leftTop) {
        s.phase = "street"; s.t = 0;
        // (A 35% coin-flip 1-star "margin inquiry" used to fire here: the
        // reward for finishing the opening objective was a random police
        // chase you did nothing to cause. Heat is earned by what you do.)
        clearScene();
      }
    }
  }

  // ---------------------------------------------------------------
  // BARFLY — thrown out of a small-town bar, broke and in debt
  // ---------------------------------------------------------------
  // GRANTS (defect #3): apply unconditionally — a broke drunk is broke and
  // in debt whether or not a bar lot can be found for the toss scene.
  function grantBarfly(game) {
    const T = ORIGIN_TUNING.barfly;
    stripLoadout();                                // he drank the gun money
    game.cash = T.startCash; game.cityDebt = T.startDebt;   // cityOriginApply commits right after
    if (CBZ.cityDrink) { try { CBZ.cityDrink(T.drunkLevel); } catch (e) {} }
  }
  // THE BAR'S FRONT DOOR, dressed like one: a pair of wall lanterns on the
  // door casing lit amber, a rubber door mat, a steel ash urn with the night's
  // butts round its foot, and a neon beer mug on a black backer in the window
  // (no invented words: the building's own sign already names the place).
  // props.js already stands a patio set / A-frame on bar frontages, so this
  // stays inside the door's own 2 m and never on the kerb. (fx, fz) is the
  // threshold on the facade, (ox, oz) points OUT. Built once per bar lot with
  // the mesh kit; a rebuilt city is a new lot, so it is rebuilt with it.
  function dressBarFront(A, lot, fx, fz, ox, oz) {
    const THREE = window.THREE;
    if (!THREE || !A || !A.root || !CBZ.cityMeshKit || !lot || !lot.building) return;
    if (lot.building._barFront && lot.building._barFront.parent) return;
    const gy = CBZ.floorAt ? CBZ.floorAt(fx + ox * 0.6, fz + oz * 0.6) : 0;
    const K = CBZ.cityMeshKit(gy), M = K.M;
    const yaw = Math.atan2(ox, oz);           // frame: +z = out to the street, +x along the facade
    K.at(fx, fz, yaw);
    // door mat: black rubber with raised ribs
    K.rbox(M.satin, 0, 0.008, 0.55, 1.05, 0.016, 0.62, 0.006, 0x151617);
    for (let i = -6; i <= 6; i++) K.box(M.satin, i * 0.075, 0.017, 0.55, 0.02, 0.004, 0.54, 0x0b0c0d);
    // two lanterns on the casing: backplate, arm, a boxy black frame with
    // amber glass on all four sides, a cap
    for (const s of [-1, 1]) {
      const lx = s * 0.87, ly = 2.0;
      K.rbox(M.satin, lx, ly, 0.1, 0.1, 0.2, 0.02, 0.006, 0x16171a);
      K.box(M.satin, lx, ly + 0.02, 0.17, 0.03, 0.03, 0.14, 0x16171a);
      for (const cx of [-1, 1]) for (const cz of [-1, 1]) K.box(M.satin, lx + cx * 0.07, ly - 0.02, 0.26 + cz * 0.07, 0.016, 0.26, 0.016, 0x16171a);
      K.box(M.emit, lx, ly - 0.02, 0.26, 0.13, 0.22, 0.13, 0xffb24a);
      K.cyl(M.satin, lx, ly + 0.14, 0.26, 0.02, 0.11, 0.06, 4, 0x16171a, 0, Math.PI / 4);
      K.box(M.satin, lx, ly - 0.155, 0.26, 0.17, 0.03, 0.17, 0x16171a);
    }
    // the ash urn by the door, and the butts nobody swept
    K.at(fx, fz, yaw);
    K.cyl(M.steel, -1.2, 0.31, 0.4, 0.15, 0.16, 0.62, 20, 0xd2d4d6);
    K.sphere(M.steel, -1.2, 0.62, 0.4, 0.15, 0xd2d4d6, 1, 0.35, 1);
    K.cyl(M.paint, -1.2, 0.66, 0.4, 0.09, 0.09, 0.01, 16, 0xcfc5b0);
    const hs = CBZ.cityMeshKit.hash;
    for (let i = 0; i < 7; i++) {
      const a = hs(i, 9) * 6.28, r = 0.22 + hs(i, 10) * 0.35;
      K.cyl(M.paint, -1.2 + Math.cos(a) * r, 0.006, 0.4 + Math.sin(a) * r, 0.0045, 0.0045, 0.03, 6, i & 1 ? 0xefe9dc : 0xc98f4d, 0, a, Math.PI / 2);
    }
    // the neon: a beer mug on a black backer, hung on the window beside the door
    const nx0 = 1.95, ny0 = 1.62, nz0 = 0.06;
    K.rbox(M.satin, nx0, ny0, nz0, 0.66, 0.56, 0.02, 0.01, 0x0d0e10);
    const T = function (a, b, c) { K.tube(M.emit, [nx0 + a[0], ny0 + a[1], nz0 + 0.025], [nx0 + b[0], ny0 + b[1], nz0 + 0.025], 0.009, c || 0xffb03a, 6); };
    T([-0.14, -0.2], [0.1, -0.2]); T([-0.14, -0.2], [-0.16, 0.14]); T([0.1, -0.2], [0.12, 0.14]);
    T([0.12, 0.02], [0.2, 0.02]); T([0.2, 0.02], [0.2, 0.1]); T([0.2, 0.1], [0.12, 0.1]);
    const foam = [[-0.18, 0.14], [-0.12, 0.2], [-0.06, 0.16], [0.0, 0.21], [0.06, 0.16], [0.12, 0.2], [0.15, 0.14]];
    for (let i = 0; i < foam.length - 1; i++) T(foam[i], foam[i + 1], 0xfff3d6);
    T([-0.08, -0.14], [-0.08, 0.06], 0xffd27a); T([0.04, -0.14], [0.04, 0.06], 0xffd27a);
    const grp = new THREE.Group();
    grp.name = "bar-front";
    K.flush(grp, "bar-front");
    A.root.add(grp);
    lot.building._barFront = grp;
  }
  // SCENE (may fail — no bar lot AND no arena spawn to fall back to, which
  // only happens if the arena itself never built): the door + bouncer toss.
  function sceneBarfly(game) {
    const A = arena();
    const lot = findBarLot();
    // THROWN OUT MEANS OUT. building.door is buildings.js's doorPt: 1.6 m
    // INSIDE the facade, carrying doorInfo's INWARD normal (the club block in
    // buildings.js says so and negates it). This scene read it as an outward
    // door on the street, so the player spawned ~3 m inside the bar and the
    // bouncer "threw him out" deeper into the room. Now: (doorX, doorZ) is the
    // threshold on the facade, (nx, nz) points OUT to the sidewalk, the
    // bouncer fills the doorway and the player lands on the pavement.
    let doorX, doorZ, nx = 0, nz = 1;
    if (lot && lot.building && lot.building.door) {
      const door = lot.building.door;
      nx = -(door.nx || 0); nz = -(door.nz || 0);
      if (!nx && !nz) nz = 1;
      doorX = door.x + nx * 1.6; doorZ = door.z + nz * 1.6;     // back out to the facade line
      dressBarFront(A, lot, doorX, doorZ, nx, nz);
    } else if (A && A.spawn) {
      doorX = A.spawn.x; doorZ = A.spawn.z - 2; nx = 0; nz = 1;
    } else return null;
    const px = doorX + nx * 1.3, pz = doorZ + nz * 1.3;
    const gy = CBZ.floorAt ? CBZ.floorAt(px, pz) : 0;

    const P = CBZ.player;
    P.pos.set(px, gy, pz); P.vy = 0; P.grounded = true;
    const facing = Math.atan2(doorX - px, doorZ - pz);
    if (CBZ.playerChar) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, facing, 0); }
    if (CBZ.cam) { CBZ.cam.yaw = facing + Math.PI; CBZ.cam.pitch = 0.3; }

    let bouncer = null;
    if (CBZ.cityMakePed && CBZ.cityPeds && A && A.root) {
      bouncer = CBZ.cityMakePed(doorX + nx * 0.35, doorZ + nz * 0.35, Math.random, {
        name: "Bouncer", kind: "civilian", wealth: 0.6, archetype: "merchant",
        job: "doorman", aggr: 0.7, hp: 220, armed: false,
      });
      if (bouncer) {
        bouncer.controlled = true; bouncer._scripted = true;
        bouncer.pos.y = gy;
        bouncer.group.rotation.y = Math.atan2(px - doorX, pz - doorZ);
        bouncer.state = "idle"; bouncer.speed = 0;
        A.root.add(bouncer.group);
        CBZ.cityPeds.push(bouncer);
      }
    }

    if (lot && CBZ.cityFirst) CBZ.cityFirst.bar(lot);      // (his three hundred and fifty are this bar's: he pays the man behind it)
    scene = {
      kind: "barfly", t: 0, phase: "stand", bouncer, nx, nz,
      doorX, doorZ, gy,
      cleanup: function () {
        if (this.bouncer) {
          const peds = CBZ.cityPeds;
          const idx = peds ? peds.indexOf(this.bouncer) : -1;
          if (idx >= 0) peds.splice(idx, 1);
          retireActor(this.bouncer);
        }
      },
    };
    return { compact: false };
  }

  function tickBarfly(dt) {
    const s = scene;
    const T = ORIGIN_TUNING.barfly;
    s.t += dt;
    // keep the scripted doorman breathing while he stands there — controlled
    // peds are skipped by the civilian brain (peds.js), so nobody else
    // animates him; a statue at the door reads as a bug, not a bouncer.
    if (s.bouncer && s.bouncer.char && CBZ.animChar && (s.phase === "stand" || s.phase === "toss")) {
      CBZ.animChar(s.bouncer.char, 0, dt);
    }
    if (s.phase === "stand") {
      if (s.t < T.standSec) return;
      s.phase = "toss"; s.t = 0;   // toss clock restarts — he watches you land before turning away
      // The real "picked up and THROWN" contract (systems/physics.js's
      // ph.air branch — the same channel grapple.js's fling uses): ballistic
      // vx/vz/vy plus a tumble spin; physics carries him through the air,
      // lands him in a knockdown (ph.down) flat on his back, and he gets
      // back up. (The old kx/kz knockback only integrates for a player who
      // is ALREADY knocked down — a standing player ignores it completely,
      // so it never visibly threw anyone.)
      // THE DEMAND LADDER'S LAST RUNG, the bouncer kind's ACT (CBZ.brain.demand,
      // city/ladder.js): his hands in your collar (CBZ.verbs grab, held a beat,
      // thrown out the door). No verbs on the page: the ballistic toss below.
      const P = CBZ.player;
      const V = CBZ.verbs, PA = CBZ.city && CBZ.city.playerActor;
      let S0 = null;
      if (s.bouncer && PA && V && V.start) { try { S0 = V.start("grab", s.bouncer, PA, { holdFor: 0.5, then: "throw", dir: { x: s.nx, z: s.nz } }); } catch (e) { S0 = null; } }
      if (!S0) {
        const ph = P._phys = P._phys || {};
        ph.air = true; ph.down = 0;
        ph.vx = s.nx * T.tossSpeedXZ; ph.vz = s.nz * T.tossSpeedXZ;
        ph.vy = T.tossSpeedY; ph.spin = T.tossSpin;
      }
      if (CBZ.shake) CBZ.shake(T.shakeAmt);
      if (s.bouncer && CBZ.speech) CBZ.speech.say(s.bouncer, "And stay out!", { secs: 2.6, force: true });
      if (!S0 && s.bouncer && s.bouncer.group) s.bouncer.group.rotation.y = Math.atan2(-s.nx, -s.nz);
      return;
    }
    if (s.phase === "toss") {
      // let the landing play out, then the doorman turns and walks back
      // inside — he only despawns once he's in the doorway (or the beat
      // times out), never blinking out of existence in front of the player.
      if (s.t >= T.tossSec) {
        s.phase = "return"; s.rt = 0;
        if (s.bouncer && CBZ.speech && (g.cityDebt || 0) > 0) CBZ.speech.say(s.bouncer, "Three-fifty on the slate. Bring it, or stay gone.", { secs: 3.4, force: true });
      }
      return;
    }
    if (s.phase === "return") {
      s.rt = (s.rt || 0) + dt;
      const bn = s.bouncer;
      if (!bn || !bn.group) { s.phase = "done"; clearScene(); return; }
      const gd = stepScriptedTo(bn, s.gy || 0, s.doorX - s.nx * 1.2, s.doorZ - s.nz * 1.2, T.returnSpeed, dt);
      if (gd < 0.5 || s.rt > T.returnTimeoutSec) { s.phase = "done"; clearScene(); }
    }
  }

  // ---------------------------------------------------------------
  // TENANT — a wife-beater, a twin air mattress, $12 and a pistol
  // ---------------------------------------------------------------
  // GRANTS (defect #3): cash/outfit/pistol apply unconditionally, whether or
  // not a real tower unit can be found for the mattress dressing.
  function grantTenant(game) {
    const T = ORIGIN_TUNING.tenant;
    game.cash = T.startCash; game.cityBank = T.startBank;    // cityOriginApply commits right after
    const cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null;
    const outfitId = (cat && cat.wifebeater) ? "wifebeater" : "street";
    if (CBZ.cityWearOutfit) CBZ.cityWearOutfit(outfitId, { silent: true });
    // $12 buys ONE gun's worth of story — strip the test loadout, grant the
    // pistol, THEN seed the viewmodel/mags (the exact reset→unlock→fpsReset
    // order mode.js itself uses, so the pistol arrives with clean base mags).
    if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    else if (CBZ.unlockWeapon) CBZ.unlockWeapon("sidearm", { select: true });
    if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
  }
  // PICK THE TENANT'S OWN APARTMENT UNIT ON `floorY`:
  // Finds a real residential flat from the floor's fit-out plan, claims it as
  // the player's own unit (no conflicting NPC tenant/sofa; green YOUR APT
  // plaque), grants the key to its front door so the player is NEVER trapped
  // inside someone else's locked apartment, and computes clean interior squat
  // + standing coordinates with generous sightline and unobstructed doorway.
  function pickTenantUnit(b, floorY) {
    if (!b || !CBZ.fitoutSiteOf) return null;
    const fs = CBZ.fitoutSiteOf(b);
    if (!fs || !fs.floors) return null;
    const FH = b.FH || 3.2;
    const k = Math.max(0, Math.round(floorY / FH));
    const fl = fs.floors[k];
    const units = (fl && fl.info && fl.info.units) || [];
    if (!units.length) return null;
    // Prefer a roomy onebed/studio unit (not the listed penthouse home)
    const cands = units.filter(function (u) { return u && !u.home && u.id && u.plan && u.plan.F; });
    if (!cands.length) return null;
    cands.sort(function (a, c) {
      const sa = (a.plan.kind === "onebed" ? 100 : a.plan.kind === "studio" ? 50 : 10) + (a.plan.W * a.plan.D);
      const sc = (c.plan.kind === "onebed" ? 100 : c.plan.kind === "studio" ? 50 : 10) + (c.plan.W * c.plan.D);
      return sc - sa;
    });
    const U = cands[0];
    // Clear any prior tenant claim on this floor and claim U for the player
    for (let i = 0; i < units.length; i++) if (units[i]) units[i].playerTenant = false;
    U.playerTenant = true;
    // Grant the key + mark the matching unit door so [E] and walking into it
    // both open smoothly (and it displays the green YOUR APT plaque).
    const udoors = CBZ.cityUnitDoorsOn ? CBZ.cityUnitDoorsOn(b, floorY, 1.0) : [];
    let doorRec = null;
    for (let i = 0; i < udoors.length; i++) {
      if (udoors[i] && udoors[i].id === U.id) { doorRec = udoors[i]; break; }
    }
    if (doorRec) doorRec.playerTenant = true;
    if (CBZ.cityKeys && CBZ.cityKeys.grant) {
      try { CBZ.cityKeys.grant(U.id, (U.label || "Apartment") + " Key"); } catch (e) {}
    }
    // If this floor's lazy fitout was already built, rebuild it so the Tenant's
    // flat drops the rival NPC's sofa/resident cleanly.
    if (fl.built && CBZ.fitoutRebuild) { try { CBZ.fitoutRebuild(b, k); } catch (e) {} }

    const bx = b.ox || 0, bz = b.oz || 0;
    const plan = U.plan, F = plan.F;
    const L = plan.living || { d0: 1.5, d1: Math.max(3.5, plan.D - 1.5) };
    const tMid = (plan.tLo + plan.tHi) / 2;
    const livD = Math.max(L.d0 + 1.1, Math.min(L.d1 - 1.1, (L.d0 + L.d1) / 2));
    // Place the air mattress cleanly against the bath-side party wall (edgeB)
    // facing into the open living room, clear of bathroom/kitchen/bedroom wall.
    const sB = plan.sB || 1;
    const wallT = plan.edgeB - sB * 0.56;               // mattress half-width 0.485 + breathing room
    const mp = F.P(livD, wallT);
    const mx = bx + mp.x, mz = bz + mp.z;
    const myaw = F.yaw(0, -sB);                         // +z of squat faces into the open living room
    // Stand the player ~1.8 m into the open room from the mattress (towards
    // opposite wall & doorway) so both player & third-person camera sit in open
    // air with a clear view of the squat, living space, and exit doorway!
    const standT = wallT - sB * Math.min(2.1, Math.max(1.5, plan.W * 0.36));
    const standD = Math.max(L.d0 + 0.65, livD - 0.35);
    const sp0 = F.P(standD, standT);
    const sp = clearSpot(b, floorY, bx + sp0.x, bz + sp0.z, 2.2);
    return { unit: U, door: doorRec, px: sp.x, pz: sp.z, mx: mx, mz: mz, myaw: myaw };
  }

  // SCENE (may fail — no tower unit AND no arena spawn, i.e. the arena never
  // built): places the player + the air-mattress dressing.
  function sceneTenant(game) {
    const A = arena();
    const lot = findTenantTower();
    let px, pz, mx, mz, myaw = null, floorY;
    if (lot && lot.building) {
      const b = lot.building;
      floorY = tenantFloorY(lot);
      const bx = (b.ox != null) ? b.ox : lot.cx, bz = (b.oz != null) ? b.oz : lot.cz;
      const picked = pickTenantUnit(b, floorY);
      if (picked) {
        px = picked.px; pz = picked.pz;
        mx = picked.mx; mz = picked.mz; myaw = picked.myaw;
      } else {
        // Fallback when the floor has no resPlan unit list (compact flatBody)
        const sp = clearSpot(b, floorY, bx + 1.2, bz + 0.8);
        px = sp.x; pz = sp.z;
        const wl = wallBeside(b, floorY, px, pz, 5.0);
        if (wl) {
          const HALF = 0.485 + 0.03;
          const t0 = wl.alongX ? px : pz;
          const yaw = Math.atan2(wl.nx, wl.nz);
          const cands = [t0, t0 + 1.2, t0 - 1.2, t0 + 2.4, t0 - 2.4];
          for (const tc of cands) {
            const t = Math.max(wl.lo + 1.6, Math.min(wl.hi - 1.8, tc));
            const cx = wl.alongX ? t : wl.face + wl.nx * HALF;
            const cz = wl.alongX ? wl.face + wl.nz * HALF : t;
            if (squatFits(b, floorY, cx, cz, yaw)) { mx = cx; mz = cz; myaw = yaw; break; }
          }
        }
        if (myaw == null) {
          const ms = clearSpot(b, floorY, px - 1.7, pz - 0.4);
          mx = ms.x; mz = ms.z;
          if (Math.hypot(mx - px, mz - pz) < 0.9) { mx = px - 1.7; mz = pz - 0.4; }
        } else {
          const s = clearSpot(b, floorY, mx + Math.sin(myaw) * 1.45 + Math.cos(myaw) * 0.35, mz + Math.cos(myaw) * 1.45 - Math.sin(myaw) * 0.35, 2.0);
          px = s.x; pz = s.z;
        }
      }
    } else if (A && A.spawn) {
      px = A.spawn.x; pz = A.spawn.z; floorY = 0.14;
      mx = px - 1.6; mz = pz - 0.3;
    } else return null;

    const P = CBZ.player;
    P.pos.set(px, floorY, pz); P.vy = 0; P.grounded = true;
    const facing = Math.atan2(mx - px, mz - pz);
    if (CBZ.playerChar) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, facing, 0); }
    if (CBZ.cam) { CBZ.cam.yaw = facing + Math.PI; CBZ.cam.pitch = 0.34; }

    const yaw = myaw != null ? myaw : facing + Math.PI;
    if (A && A.root) buildSquat(A.root, mx, floorY, mz, yaw);
    // and he can sleep on it: a bed of his own, for as long as the room is his (city/propuse.js; his nights: city/homedoor.js)
    if (CBZ.propRegisterBed && lot) {
      const bed = CBZ.propRegisterBed(mx, floorY, mz, -Math.cos(yaw), Math.sin(yaw), 1.88, floorY + 0.21, "bed", lot) ||
        (CBZ.propBeds || []).filter(function (b) { return b && Math.hypot(b.x - mx, b.z - mz) < 0.15 && Math.abs(b.y - floorY) < 0.5; })[0];       // (the same story begun again: it is there already)
      if (bed) { bed.homeBed = true; bed.isMine = function () { return !!(CBZ.cityHomeDoor && CBZ.cityHomeDoor.unit(lot)); }; }
    }

    scene = null;   // static dressing only — no ongoing scripted beat
    return { compact: true };
  }

  /* ==================================================================
     THE ORIGIN GENERATOR — a story is a COMPOSITION, not a script.

     OWNER DIRECTION: "the stories should be changed to random — which we
     have 3 right now that could be made into presets but could be
     generatable as random."

     That is exactly the right shape, and it is the BLOCK LAW applied to
     narrative: the three hand-written openings above are each ~120 lines of
     bespoke scene code, so a fourth cost a fourth ~120 lines and a random one
     was impossible. Underneath, though, they only ever differ along SIX AXES:

       WHO    you are            -> outfit, title, the level you start at
       WHERE  you wake up        -> a place the world ALREADY BUILT
       PURSE  what you have      -> cash / bank / debt
       ARMS   what you carry     -> the loadout, or nothing
       HEAT   who wants you dead -> nobody / a shark / a crew / everyone
       VERB   the opening beat   -> get down / get out / get paid / stay alive

     So the axes are the data and the presets are frozen rolls of them. THE
     EXECUTIVE is {exec, tower_top, rich_broke, none, none, descend}. A random
     origin is the same generator with the dice unpinned. Adding a seventh
     story is a row, not a file.

     THE BINDING RULE is contracts.js's, and it is binding here too: THE
     GENERATOR PICKS THE VERB, THE WORLD SUPPLIES THE SPECIFICS. A `where`
     never builds a room — it FINDS one the city generated. A `heat` never
     spawns an enemy — it makes somebody the simulation was already running
     hostile. If the world cannot supply the specifics, the axis degrades to
     a street corner and says so in the feed, exactly as the three hand-
     written scenes already do through missedLotFeed.

     DETERMINISM: this is NOT a world-build path — it grants money and places
     a body, it does not generate terrain — so the roll may use Math.random.
     It is rolled ONCE and PERSISTED onto the character's ledger (w.originRoll),
     so reloading that character replays the same person rather than rerolling
     them into somebody else.
     ================================================================== */

  // A site resolver is the ground-origin equivalent of a lot finder: it asks a
  // world capability for a spawn, never types another venue coordinate.
  // The President wakes in the Executive Mansion's motor court — the complex
  // govcomplex.js placed on its own land (CBZ.govComplexes). Never null: a
  // world without the complex degrades to the arena spawn so the swear-in
  // verb still runs (the SEAT is this story, not the address).
  function mansionSpawn() {
    const L = CBZ.govComplexes;
    if (Array.isArray(L)) {
      for (let i = 0; i < L.length; i++) {
        const s = L[i];
        if (!s || s.id !== "execmansion" || !s.rect) continue;
        const x = s.cx, z = s.cz + 10;                       // the motor court
        const dx = s.cx - x, dz = (s.cz - 17) - z;           // face the front door
        return { x: x, z: z, y: CBZ.floorAt ? CBZ.floorAt(x, z) : 0.14, heading: Math.atan2(dx, dz) };
      }
    }
    const A = arena();
    const sp = (A && A.spawn) || { x: 0, z: 0 };
    return { x: sp.x, z: sp.z, y: CBZ.floorAt ? CBZ.floorAt(sp.x, sp.z) : 0.14, heading: 0 };
  }
  // the speedway's front gate (island_speedway.js publishes it)
  /* THE RACER STARTS IN HIS CAR ON THE GRID (No. 17, the third row): he is
     stood at its door and city/speedway_race.js seats him the moment the
     field exists; the lights come on. No grid published (a trimmed page):
     the gate. */
  function speedwaySpawn() {
    const sw = CBZ.speedway, gp = sw && sw.gridPose ? sw.gridPose(5) : null;
    if (gp) {
      // and IN it: the field is built a frame or two later (when the bowl is),
      // and speedway_race.js seats him the moment it exists
      if (CBZ.speedwayRace && CBZ.speedwayRace.seatOnGrid) CBZ.speedwayRace.seatOnGrid();
      return { x: gp.x, z: gp.z, y: gp.y, heading: gp.heading, look: gp.look };
    }
    const g0 = CBZ.speedwayGate ? CBZ.speedwayGate() : null;
    if (!g0) return null;
    return { x: g0.x, z: g0.z, y: CBZ.floorAt ? CBZ.floorAt(g0.x, g0.z) : 0.14, heading: g0.heading };
  }

  /* THE HUSTLER'S CORNER. A.spawn is the apron of Halloran Field
     (island_airport.js writes it): "a corner and a mouth on you" began among
     parked airliners behind the airport's fence. It is the pavement before the
     pawn shop now; the apron only where a page has no such street. */
  function cornerLot() {
    const A = arena();
    for (const kind of ["pawn", "food", "bar"]) for (const lot of (A && A.lots) || []) if (lot && lot.kind === kind && lot.building && !lot.demolished) return lot;
    return null;
  }
  function cornerSpawn() {
    const A = arena(), lot = cornerLot(), E = CBZ.cityErrand;
    if (lot) {
      const w = E && E.wayIn ? E.wayIn(lot) : null;
      if (w && w.out) return { x: w.out.x, z: w.out.z, y: CBZ.floorAt ? CBZ.floorAt(w.out.x, w.out.z) : 0.14, heading: Math.atan2(-w.nx, -w.nz) || 1e-6 };
    }
    const s = (A && A.spawn) || { x: 0, z: 0 };
    return { x: s.x, z: s.z, y: CBZ.floorAt ? CBZ.floorAt(s.x, s.z) : 0.14, heading: 0 };
  }

  const AXES = {
    // ---- WHO: the costume, the title, and where you sit in the world -----
    who: {
      exec:    { name: "The Executive", outfit: "exec_suit",  title: "Executive",     blurb: "suit, gold watch, zero dollars" },
      barfly:  { name: "The Barfly",    outfit: "street",     title: "Regular",       blurb: "last call, every call" },
      tenant:  { name: "The Tenant",    outfit: "wifebeater", title: "Tenant",        blurb: "one room, one way out" },
      hitman:  { name: "The Hitman",    outfit: "suit",       title: "Contractor",    blurb: "somebody paid for a name" },
      pilot:   { name: "The Pilot",     outfit: "pilot",      title: "Pilot",         blurb: "already airborne, already committed" },
      hustler: { name: "The Hustler",   outfit: "street",     title: "Hustler",       blurb: "a corner and a mouth on you" },
      debtor:  { name: "The Debtor",    outfit: "street",     title: "Mark",          blurb: "you are three weeks late" },
      wick:    { name: "The Marked",    outfit: "suit",       title: "Open Contract", blurb: "every single person wants the money" },
      racer:   { name: "The Racer",     outfit: "coveralls",  title: "Rookie",        blurb: "a loaner, a back-row start, one way up" },
      president: { name: "The President", outfit: "president_suit", title: "President",     blurb: "sworn in this morning; the country is yours" },
      captain: { name: "The Captain",   outfit: "coveralls",  title: "Skipper",       blurb: "your own hull, a crew, and open water" },
    },

    // ---- WHERE: a lot the CITY BUILT. Never a room this file authors. ----
    // Each returns {lot|null, kind} and the placer below reads `kind` to
    // decide the beat. The finders are the ones the three original openings
    // already used, so a new story reuses proven lot searches instead of
    // inventing a seventh way to ask "where is a tall building".
    where: {
      tower_top:  { find: findExecTower,   feed: "The firm's tower is locked for the night, you ride the freight elevator down broke." },
      barfront:   { find: findBarLot,      feed: "The bar's shuttered, you wake up in the gutter anyway." },
      unit:       { find: findTenantTower, feed: "Your building's stairwell is roped off, you crash on a friend's floor instead." },
      airborne:   { find: null,            feed: "The field is fogged in. You start on the apron with the keys in your hand." },
      corner:     { resolve: cornerSpawn, near: cornerLot, feed: "" },   // the street IS the place — never fails
      motel:      { find: findMotelLot,    feed: "No room at the motel. You slept in the stairwell." },
      // The racer opens on the Bullring's grid in his own car: the race is
      // run in the world (city/speedway_race.js); out of it, you are on foot.
      speedway:   { resolve: speedwaySpawn, feed: "The speedway is dark tonight. You wait at the gate." },
      // never fails (internal degrade to the arena spawn — the seat is the story)
      mansion:    { resolve: mansionSpawn,  feed: "The White House is dark. The motorcade never came." },
    },

    // ---- PURSE: cash / bank / debt. The three numbers a start is made of.
    purse: {
      rich_broke: { cash: 2000000, bank: 8000000, debt: 250000 },   // the exec: it is all about to be gone
      broke:      { cash: 45,      bank: 0,       debt: 350 },
      nothing:    { cash: 12,      bank: 0,       debt: 0 },
      pro:        { cash: 4500,    bank: 22000,   debt: 0 },        // the hitman: paid, quiet, liquid
      wages:      { cash: 900,     bank: 3200,    debt: 0 },        // the pilot: a salary, not a fortune
      street:     { cash: 60,      bank: 0,       debt: 0 },
      underwater: { cash: 0,       bank: 0,       debt: 48000 },    // the debtor
      warchest:   { cash: 15000,   bank: 0,       debt: 0 },        // the marked man
      rookie:     { cash: 350,     bank: 0,       debt: 0 },        // enough for entry, not a career
    },

    // ---- ARMS: what is on you when the camera hands over control. --------
    // Names must be REAL catalog entries (city/economy.js's `guns` list). A
    // "Silenced Pistol" is not one and never was — a suppressor is an
    // ATTACHMENT in this game (city/gunmods.js), so `quiet` grants an ordinary
    // pistol and FITS the muzzle device, which is both the truthful model and
    // the one that actually makes the hitman quiet (fpsmode.js reads
    // CBZ.gunModsSuppressed every shot).
    arms: {
      none:     { guns: [] },
      pistol:   { guns: ["Pistol"] },
      // the fitted-mod store is keyed by the FPS weapon id (gunmods.js
      // store()[id]; combat.js GUN_MAP maps "Pistol" -> "sidearm"). The old
      // `pistol` key wrote a record gunModsSuppressed("sidearm") never read,
      // so the quiet start's suppressor never actually fit.
      quiet:    { guns: ["Pistol"], mods: { sidearm: { muzzle: "suppressor" } } },
      sidearms: { guns: ["Pistol", "SMG"] },
      full:     { guns: ["Pistol", "SMG", "Shotgun"] },
    },

    // ---- HEAT: who wants you dead. Binds to actors ALREADY IN THE WORLD. -
    heat: {
      // (who they are and what they do: city/firstpeople.js. The debtor's man is a collector, he comes for the debt itself)
      none:     { hunters: 0, bounty: 0 },
      shark:    { hunters: 0, bounty: 0 },
      crew:     { hunters: 3, bounty: 25000 },
      everyone: { hunters: 12, bounty: 250000, open: true },      // the John Wick rule
    },

    // ---- VERB: the opening objective, through core/mission.js. -----------
    // No new objective UI: CLAUDE.md's mission block already owns the HUD
    // line, the waypoint, the beacon, the phone card and the payout.
    // `onboard: true` verbs start NOTHING: "get to the street" and "make your
    // first $500" are what a broke man in a strange city does anyway, and no
    // line on the screen tells him to. They used to start a
    // core/mission.js job of their own: `descend` pointed at A.spawn (the
    // AIRPORT apron, not the street) and `earn`/`settle`/`landit` were
    // goal:"custom" with no completion test, so they could never finish, sat
    // on the HUD forever and made CBZ.mission.busy() refuse every other job.
    // The other two now carry a real `done`.
    verb: {
      descend: { id: "origin_descend", title: "Get to the street", onboard: true },
      // (three minutes on no clock anybody saw, and then five thousand dollars from nobody: it is over when he calls it off)
      survive: { id: "origin_survive", title: "Stay alive",        onboard: true },
      contract:{ id: "origin_hit",     title: "Fulfil the contract", goal: "kill",  reward: 25000 },
      landit:  {
        id: "origin_land", title: "Put it on the ground", goal: "custom", reward: 1500,
        // done once you have flown and stand beside her on the ground. (He was paid
        // for having put her down when he had jumped and she was in the harbour.)
        done: function (m) {
          const P = CBZ.player, c = P && P._aircraft;
          if (c) { m.data.flew = true; m.data.c = c; m.data.down = !!c.onGround && Math.abs(c.airspeed != null ? c.airspeed : c.speed || 0) < 12; return false; }
          if (!m.data.flew) return false;
          const q = m.data.c;
          if (m.data.down && q && !q.destroyed && !q.dead) { afterFlight(true); return true; }
          afterFlight(false);
          if (m.retire) m.retire("she did not come down whole");
          return false;
        },
        // the launch never happened (no airframe built): retire quietly
        // rather than leave an un-finishable job holding the HUD slot
        onTick: function (m) { if (!m.data.flew && m.t > PENDING_AIR_SEC + 3 && m.retire) m.retire("grounded"); },
      },
      earn:    { id: "origin_earn",    title: "Make your first $500", onboard: true },
      // (nothing in the game could lower the debt, so this never ended, and while it
      // stood core/mission.js busy() refused the man every job in the city. A
      // collector asks for it now and is paid in his hand: city/firstpeople.js)
      settle:  { id: "origin_settle", title: "Pay what you owe", onboard: true },
      // the President: the verb IS taking office. presidencyBegin() runs the
      // swear-in through candidacy.js's own write path (the same bookkeeping
      // a won election performs) and arms the walk-to-the-Situation-Room
      // mission through core/mission.js. city/presidency.js owns the rest.
      govern: {
        id: "origin_govern", title: "Govern", goal: "custom", reward: 0,
        start: function () { return CBZ.presidencyBegin && CBZ.presidencyBegin(); },
      },
      // the Captain: the verb IS putting to sea. captainStart() defers until
      // the fleet exists (the pilot's own pendingAir pattern) and then hands
      // the player the helm of a real working trawler through the one enter
      // path. city/captain.js owns the rest — crew, orders, voyages.
      voyage: {
        id: "origin_voyage", title: "Take her to sea", goal: "custom", reward: 0,
        start: function () { return CBZ.captainStart && CBZ.captainStart(); },
      },
      none:    null,
    },
  };

  // A motel/cheap-room lot: the hitman's and the debtor's address. Falls back
  // through the shapes the generator actually produces, so a city that built
  // no motel still supplies a room rather than dropping the whole story.
  function findMotelLot() {
    const A = arena(); if (!A || !A.lots) return null;
    // (a map with a motel in every town: the one in the town this life begins in, src/frontier/nation.js)
    const own = CBZ.frontier && CBZ.frontier.motelOf ? CBZ.frontier.motelOf(g.cityOrigin) : null; if (own) return own;
    let motel = null, home = null;
    for (const lot of A.lots) {
      if (!lot || !lot.building) continue;
      const k = lot.kind;
      if (k === "motel") { motel = lot; break; }
      if (!home && (k === "home" || k === "house" || k === "tower")) home = lot;
    }
    return motel || home;
  }
  // the ONE motel finder — city/hitman.js (the room annex) and city/campaign.js
  // (the merged opening) resolve the same address this file's presets use.
  CBZ.cityFindMotelLot = findMotelLot;

  /* ---- THE PRESETS ------------------------------------------------------
     Frozen rolls. Read one row and you know the whole story — which is the
     point: the three originals were 120 lines each and you could not. */
  const PRESETS = {
    exec:    { who: "exec",    where: "tower_top", purse: "rich_broke", arms: "none",     heat: "none",     verb: "descend" },
    barfly:  { who: "barfly",  where: "barfront",  purse: "broke",      arms: "none",     heat: "none",     verb: "none" },
    tenant:  { who: "tenant",  where: "unit",      purse: "nothing",    arms: "pistol",   heat: "none",     verb: "none" },
    hitman:  { who: "hitman",  where: "motel",     purse: "pro",        arms: "quiet",    heat: "none",     verb: "contract" },
    pilot:   { who: "pilot",   where: "airborne",  purse: "wages",      arms: "pistol",   heat: "none",     verb: "landit" },
    hustler: { who: "hustler", where: "corner",    purse: "street",     arms: "none",     heat: "none",     verb: "earn" },
    debtor:  { who: "debtor",  where: "motel",     purse: "underwater", arms: "none",     heat: "shark",    verb: "settle" },
    wick:    { who: "wick",    where: "unit",      purse: "warchest",   arms: "full",     heat: "everyone", verb: "survive" },
    racer:   { who: "racer",   where: "speedway",  purse: "rookie",     arms: "none",     heat: "none",     verb: "earn" },
    president: { who: "president", where: "mansion", purse: "wages",    arms: "none",     heat: "none",     verb: "govern" },
    captain: { who: "captain", where: "corner",    purse: "wages",      arms: "none",     heat: "none",     verb: "voyage" },
  };

  /* ---- THE ROLL ---------------------------------------------------------
     A random origin is not a random NOISE — an unconstrained roll produces
     nonsense like a penniless executive with an open contract in a cockpit.
     The axes are drawn, then three coherence rules run, which is the whole
     difference between "generated" and "generated and worth playing":
       1. WHERE follows WHO where the who implies an address (a pilot is in a
          cockpit, an executive is in a tower) — otherwise it is free.
       2. HEAT buys ARMS. Nobody is hunted by twelve people and unarmed.
       3. The VERB must be answerable from the PURSE — you are not asked to
          settle a debt you do not have. */
  function pick(obj, rnd) { const k = Object.keys(obj); return k[(rnd() * k.length) | 0]; }
  function rollOrigin(rnd) {
    rnd = rnd || Math.random;
    const comp = {
      who: pick(AXES.who, rnd), where: pick(AXES.where, rnd), purse: pick(AXES.purse, rnd),
      arms: pick(AXES.arms, rnd), heat: pick(AXES.heat, rnd), verb: pick(AXES.verb, rnd),
      generated: true,
    };
    // 1. an address the person would actually have
    if (comp.who === "pilot") comp.where = "airborne";
    else if (comp.who === "exec") comp.where = "tower_top";
    else if (comp.who === "racer") comp.where = "speedway";
    else if (comp.who === "president") comp.where = "mansion";   // a head of state has an address
    else if (comp.where === "airborne") comp.where = "corner";   // only a pilot starts in the air
    else if (comp.where === "mansion") comp.where = "corner";    // only the President wakes in the Mansion
    // 2. hunted people are armed
    const h = AXES.heat[comp.heat];
    if (h.hunters >= 3 && comp.arms === "none") comp.arms = h.hunters >= 12 ? "full" : "sidearms";
    // 3. the objective must be answerable
    const p = AXES.purse[comp.purse];
    if (comp.verb === "settle" && !(p.debt > 0)) comp.verb = "earn";
    if (comp.verb === "descend" && comp.where !== "tower_top") comp.verb = "earn";
    if (comp.verb === "landit" && comp.where !== "airborne") comp.verb = "earn";
    if (comp.verb === "contract" && comp.arms === "none") comp.arms = "quiet";
    if (comp.verb === "govern") { comp.who = "president"; comp.where = "mansion"; }   // only a President governs
    if (comp.who === "captain" || comp.verb === "voyage") { comp.who = "captain"; comp.verb = "voyage"; }   // a captain sails, and only a captain has a boat waiting
    return comp;
  }
  CBZ.cityOriginRoll = rollOrigin;             // exposed for the title screen's re-roll
  CBZ.cityOriginAxes = function () { return AXES; };

  // A one-line human description of a rolled composition, for the picker card.
  CBZ.cityOriginDescribe = function (comp) {
    if (!comp) return "";
    const w = AXES.who[comp.who] || {}, p = AXES.purse[comp.purse] || {}, h = AXES.heat[comp.heat] || {};
    const money = p.debt > 0 && !p.cash ? "$" + p.debt.toLocaleString() + " in the hole"
      : "$" + (p.cash || 0).toLocaleString();
    const chased = h.open ? "everyone wants you" : h.hunters >= 3 ? "a crew wants you"
      : h.hunters ? "somebody wants paying" : "nobody knows you";
    return money + " · " + chased;
  };

  /* ---- THE PLANE PICKER -------------------------------------------------
     The PILOT origin opens in the air, and the owner asked for "EVERY PLANE
     IN GAME AS OPTIONS". This does not maintain a list — a hand-kept list is
     exactly the thing that goes stale the day somebody adds an airframe. It
     reads the LIVE registry militaryvehicles.js already keeps
     (CBZ.cityMilitaryVehicles: the airport's airliners and private jets, the
     base's fighters, the heavy bomber, the helicopters, and strategic.js's
     B-2), and every future aircraft appears in the picker the moment it
     registers, with no edit here. */
  CBZ.cityOriginPlanes = function () {
    const out = [];
    const seen = {};
    const recs = CBZ.cityMilitaryVehicles || [];
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (!r || (r.kind !== "plane" && r.kind !== "heli")) continue;
      const name = (r.model && r.model.name) || (r.kind === "heli" ? "Helicopter" : "Aircraft");
      if (seen[name]) continue;
      seen[name] = 1;
      out.push({ id: name, name: name, kind: r.kind, rec: r });
    }
    return out;
  };
  // The title screen stores a NAME, not a record — records do not exist until
  // the world is built, and the pick is made before that.
  // Start just the chosen pilot's airframe while the menu is still up.
  // Its normal synchronous build can take over at any point in preparation.
  let planePick = 0;
  CBZ.setCityOriginPlane = function (name) {
    g.cityOriginPlane = name || null;
    const pick = ++planePick, M = CBZ.milModels;
    if (g.cityOrigin !== "pilot" || !M || !M.prepare || !M.load) return;
    const spec = airBuildSpec(name), id = spec && spec.unitId;
    if (!CBZ.isFighterUnit?.(id) && id !== "b2_spirit") return;
    function current() { return pick === planePick && g.cityOrigin === "pilot"; }
    M.load([id]).then(function () {
      if (!current() || !M.has(id)) return;
      const steps = M.prepare(id, {});
      function slice() {
        if (!current()) return;
        const until = performance.now() + 2;
        try {
          do { if (steps.next().done) return; } while (performance.now() < until);
          setTimeout(slice, 0);
        } catch (e) { console.warn("[pilot] prepare", id, e); }
      }
      slice();
    }).catch(function (e) { console.warn("[pilot] load", id, e); });
  };
  CBZ.cityOriginPlane = function () { return g.cityOriginPlane || null; };

  /* ---- THE BOAT PICKER ---------------------------------------------------
     OWNER (2026-08-12): "captain like pilot should let me select any boat in
     start menu." Same law as the aircraft list above, and it does not keep a
     list either — a hand-typed fleet goes stale the day somebody registers a
     twelfth hull.

     ONE DIFFERENCE, AND IT IS AN IMPROVEMENT. The aircraft list has to ship
     FALLBACK_PLANES because militaryvehicles.js only registers once a world
     exists, and the pick happens before that. world/water_hulls.js's registry
     is filled at PARSE time — the four authored hulls plus every row
     city/yachts.js queues ahead of it — so at the title screen this answers
     with the REAL fleet, names, lengths and all. No fallback, nothing to drift.

     Sorted by length, because a picker of boats is a picker of sizes. */
  CBZ.cityOriginBoats = function () {
    const R = CBZ.marineHulls;
    if (!R || !R.list) return [];
    const out = [];
    try {
      for (const rec of R.list()) {
        const h = rec && (rec.hull || rec.spec);
        if (!h || !isFinite(h.loa)) continue;
        const name = rec.label || rec.model || rec.key;
        out.push({ id: rec.key, name: name, loa: +h.loa,
          label: name + " · " + Math.round(h.loa) + " m" });
      }
    } catch (e) { return out; }
    out.sort(function (a, b) { return a.loa - b.loa; });
    return out;
  };
  // A KEY, not a name — unlike the aircraft case the registry is live when the
  // pick is made, so there is nothing to resolve later and nothing to mis-case.
  CBZ.setCityOriginBoat = function (key) { g.cityOriginBoat = key || null; };
  CBZ.cityOriginBoat = function () { return g.cityOriginBoat || null; };
  /* THE PICK, RESOLVED — never null and never a key that is not registered.
     The pick if it still resolves, else the working trawler this story has
     always described, else anything that floats, because a build with
     YACHT_FLEET off has no trawler and must still put the man to sea. This is
     what the title screen LIGHTS UP; city/captain.js layers one more rule on
     top of it (a captain who owns a boat and never touched the picker keeps
     her — see flag() there), which is why that file reads the raw field too. */
  CBZ.cityOriginBoatKey = function () {
    const rows = CBZ.cityOriginBoats();
    if (!rows.length) return g.cityOriginBoat || "trawler";
    const want = g.cityOriginBoat;
    for (let i = 0; i < rows.length; i++) if (rows[i].id === want) return want;
    for (let i = 0; i < rows.length; i++) if (rows[i].id === "trawler") return "trawler";
    return rows[0].id;
  };

  /* ---- APPLYING A COMPOSITION -------------------------------------------
     One function replaces the six grant* functions a six-story registry would
     otherwise need. */
  function applyGrants(comp, game) {
    const W = AXES.who[comp.who] || AXES.who.tenant;
    const P = AXES.purse[comp.purse] || AXES.purse.nothing;
    game.cash = P.cash; game.cityBank = P.bank;
    if (P.debt) game.cityDebt = Math.max(game.cityDebt || 0, P.debt);

    const cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null;
    const outfitId = (cat && cat[W.outfit]) ? W.outfit : "street";
    if (CBZ.cityWearOutfit) CBZ.cityWearOutfit(outfitId, { silent: true });

    // Loadout: the exact reset -> unlock -> fpsReset order mode.js itself
    // uses, so weapons arrive with clean base mags.
    const A = AXES.arms[comp.arms] || AXES.arms.none;
    const guns = A.guns || [];
    if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
    for (let i = 0; i < guns.length; i++) {
      if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(guns[i]);
      else if (CBZ.unlockWeapon) CBZ.unlockWeapon("sidearm", { select: i === 0 });
    }
    // Fitted attachments ride the SAME store the mod bench writes
    // (g.cityGunMods[weaponId] = {scope, mag, muzzle, under}), so a story that
    // starts you with a suppressed pistol and one you assembled at the bench
    // are the same state — no second "story weapons" ledger.
    if (A.mods) {
      g.cityGunMods = g.cityGunMods || {};
      for (const wid in A.mods) {
        const cur = g.cityGunMods[wid] || { scope: null, mag: null, muzzle: null, under: null };
        const want = A.mods[wid];
        for (const slot in want) cur[slot] = want[slot];
        g.cityGunMods[wid] = cur;
      }
      if (CBZ.gunModsDressAll) { try { CBZ.gunModsDressAll(); } catch (e) {} }
    }
    if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();

    // HEAT is a real price on your head, on the existing wanted.js channel —
    // no second bounty ledger (CLAUDE.md bans the parallel-bookkeeping trap).
    const H = AXES.heat[comp.heat] || AXES.heat.none;
    if (H.bounty) game.cityBounty = Math.max(game.cityBounty || 0, H.bounty);
    game._originHunters = H.hunters || 0;
    game._originOpenContract = !!H.open;
  }

  /* HEAT, made real. It used to walk over the people in the street and write
     `huntPlayer` on some of them, a field only the radar reads: red dots with a
     pistol in the hand who went on shopping. Whoever wants you is
     city/firstpeople.js's, and it is saved with the life. */
  function armHeat(game) { if (CBZ.cityFirst && game._originHunters) CBZ.cityFirst.hunt(game._originHunters, game._originOpenContract); }

  /* THE AIRBORNE LAUNCH, retried until an airframe exists.

     `pendingAir` is armed by the PILOT placement below and drained by the
     origins tick. It gives up after PENDING_AIR_SEC and leaves the player on
     the ground with a feed line rather than hanging forever on a world that
     built no aircraft at all (a minimal/headless city).

     WHERE THE FLIGHT BEGINS. Gang City lifts the airframe straight up off the
     stand it was parked on and points it at downtown. A map may declare its
     own air start instead, CBZ.CITY.airStart = {x, z, heading} (Frontier's is
     in src/frontier/world.js), and then every pick begins there.

     A MAP WITH NO STAND FOR IT. Gang City parks every airframe the picker
     names: Halloran's airliners and business jets, Fort Brandt's fleet, the
     B-2 on its pad. A map with its own air start parks only what it raised
     (Frontier: Fort Brandt and the B-2 pad, no airport). An airframe with no
     stand on the map is built at the air start by the one spawner the hangars
     and deliveries use (militaryvehicles.js CBZ.citySpawnMilitaryUnit), which
     registers it like any parked machine, and it flies from that record. */
  const PENDING_AIR_SEC = 6;
  const PENDING_FLEET_SEC = 18;      // fetching & building the chosen base/fleet airframe
  let pendingAir = null;

  function airStart() {
    const s = CBZ.CITY && CBZ.CITY.airStart;
    return s && Number.isFinite(s.x) && Number.isFinite(s.z) ? s : null;
  }
  function normAirName(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }
  function isMilitaryAirPick(name) {
    return /b-?2|spirit|f-?(?:35|15|16)|harrier|rafale|b-?52|ah-?64|uh-?60|a400|apache|black\s*hawk/i.test(String(name || ""));
  }
  // does this map park the chosen airframe where a loader will bring it from?
  function mapParksAirPick(name) {
    if (!airStart()) return true;
    return isMilitaryAirPick(name) && !!CBZ._militaryBase;
  }
  // What the catalog builds for a picker name. The military names are the
  // unit manifest's ("AH-64 Apache" is ah64_apache; strategic.js's "B-2
  // SPIRIT" is b2_spirit), matched against the unit ids city/unitmodels.js
  // builds. The civil ones are city/airframes.js types.
  function airBuildSpec(name) {
    if (isMilitaryAirPick(name)) {
      const M = CBZ.milModels, ids = ["b2_spirit"], n = normAirName(name);
      if (/^(av8b)?harrier(ii)?$/.test(n)) return { unitId: "harrier" };
      if (/^f16(fightingfalcon)?$/.test(n)) return { unitId: "f16" };
      if (/^f15(eagle)?$/.test(n)) return { unitId: "f15" };
      if (n === "rafale") return { unitId: "rafale" };
      if (/^f35a?(lightningii|lightning2)?$/.test(n)) return { unitId: "f35" };
      if (/^b2a?(spirit)?$/.test(n)) return { unitId: "b2_spirit" };
      if (M && M.unitOf) Object.keys(M).forEach(function (k) { const id = M.unitOf(k); if (id) ids.push(id); });
      for (let i = 0; i < ids.length; i++) if (normAirName(ids[i]) === n) return { unitId: ids[i] };
      return null;
    }
    const s = String(name || "").toLowerCase();
    const type = /widebody/.test(s) ? "widebody" : /airliner/.test(s) ? "narrowbody"
      : /private|business/.test(s) ? "bizjet" : /turboprop/.test(s) ? "turboprop"
      : /executive|vip/.test(s) ? "vip" : /heli/.test(s) ? "heli" : null;
    return type ? { civilAirframe: type } : null;
  }
  function buildAirPick(name, at) {
    const spec = airBuildSpec(name);
    if (!spec || !at || !CBZ.citySpawnMilitaryUnit) return null;
    try {
      // a unit whose file is not on the page yet registers when it lands
      return CBZ.citySpawnMilitaryUnit(spec.unitId || spec.civilAirframe, at.x, at.z, at.heading || 0,
        { hot: true, name: name, civilAirframe: spec.civilAirframe || null });
    } catch (e) { return null; }
  }
  function findAvailableAirRec(wantLc) {
    const recs = CBZ.cityMilitaryVehicles || [];
    const wantNorm = wantLc ? normAirName(wantLc) : "";
    let exactRec = null, fuzzyRec = null, anyPlane = null, anyAir = null;
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      if (!r || (r.kind !== "plane" && r.kind !== "heli") || !r.pos || r.destroyed || r.taken) continue;
      const name = (r.model && r.model.name) || (r.kind === "heli" ? "Helicopter" : "Aircraft");
      const lc = String(name).toLowerCase();
      if (!anyAir) anyAir = r;
      if (r.kind === "plane" && !anyPlane) anyPlane = r;
      if (wantLc) {
        if (lc === wantLc) { exactRec = r; break; }
        const n = normAirName(lc);
        if (!fuzzyRec && wantNorm && (n === wantNorm || n.startsWith(wantNorm) || wantNorm.startsWith(n) || n.indexOf(wantNorm) >= 0)) {
          fuzzyRec = r;
        }
      }
    }
    return { exact: exactRec || fuzzyRec, fallback: anyPlane || anyAir };
  }
  function ensureAirPickLoaded(want) {
    if (!want) return;
    const isMil = isMilitaryAirPick(want);
    if (!pendingAir.ensuredStream && CBZ.streamEnsurePoint) {
      pendingAir.ensuredStream = true;
      const SL = CBZ.SLICES || {};
      if (isMil && SL["fort-brandt"]) {
        try { CBZ.streamEnsurePoint(SL["fort-brandt"].x, SL["fort-brandt"].z, 650); } catch (e) {}
      } else if (!isMil) {
        try { CBZ.streamEnsurePoint(0, -120, 650); } catch (e) {}
      }
    }
    if (isMil) {
      // airOnly: the air response's own request, made from wherever the
      // player stands. A plain ensure() parks nothing while the player is
      // over 2.4 km from the wire (FORT_FLEET_FAR_WAITS), and the downtown
      // spawn the pilot waits on (Gang City's or Juniper) is 3.2 km away, so
      // the chosen jet never stood and the start fell back after 18 s. The
      // aircraft park first; the ground hulls keep waiting.
      if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure({ airOnly: true }); } catch (e) {} }
      if (/b-?2|spirit/i.test(want)) {
        if (CBZ.milModels && CBZ.milModels.load && !(CBZ.milModels.has && CBZ.milModels.has("b2_spirit"))) {
          try { CBZ.milModels.load(["b2_spirit"]); } catch (e) {}
        }
        if (CBZ.strategicEnsureB2) { try { CBZ.strategicEnsureB2(); } catch (e) {} }
      }
    }
  }

  function tryAirborne() {
    if (!pendingAir || !CBZ.cityAirborneStart) return false;
    const comp = pendingAir.comp;
    const want = CBZ.cityOriginPlane && CBZ.cityOriginPlane();
    const wantLc = want ? String(want).toLowerCase() : null;
    const start = airStart();
    const parked = !want || mapParksAirPick(want);
    if (want && parked) ensureAirPickLoaded(want);

    let found = findAvailableAirRec(wantLc);
    // no stand for it on this map: build it where the flight begins, once (a
    // civil airframe stands at once, a unit when its file lands)
    if (!found.exact && !parked && !pendingAir.built) {
      pendingAir.built = true;
      buildAirPick(want, start);
      found = findAvailableAirRec(wantLc);
    }
    let rec = found.exact;
    // NEVER immediately substitute a random plane (e.g. Airport Airliner) when
    // the player explicitly chose a jet in the main menu! Wait up to
    // PENDING_FLEET_SEC for Fort Brandt's fleet, the B-2 async unit loader, or
    // the airport's Private Jet to finish registering before falling back.
    if (!rec && wantLc) {
      const timedOut = pendingAir.t >= PENDING_FLEET_SEC;
      if (!timedOut) return false;
      rec = found.fallback;
    } else if (!rec) {
      rec = found.fallback;
    }
    if (!rec || !rec.pos || rec.destroyed || rec.taken) return false;
    // Heading: aim at the city, so the opening shot is the skyline coming at
    // you rather than empty ocean. The arena's own spawn IS the city centre.
    // A declared air start carries its own place and heading.
    let hdg = start ? (start.heading || 0) : 0;
    if (!start) {
      const A = arena();
      const tx = (A && A.spawn) ? A.spawn.x : 0, tz = (A && A.spawn) ? A.spawn.z : 0;
      hdg = Math.atan2(tx - rec.pos.x, tz - rec.pos.z);
    }
    const craft = CBZ.cityAirborneStart(rec, {
      // b2code.html opens at 1,750 m doing 232 m/s. We keep the altitude — it
      // is what makes the opening read — and pull the speed back to something
      // a player can actually think inside of on frame one.
      alt: rec.kind === "heli" ? 420 : 1750,
      speed: rec.kind === "heli" ? 22 : 150,
      heading: hdg,
      x: start ? start.x : null,
      z: start ? start.z : null,
    });
    if (!craft) return false;
    pendingAir = null;
    // the tower has seen him: whose sky it is, and that there is a runway (Frontier has neither)
    if (!start) onAirT = 4.5;
    try { startVerb(comp); } catch (e) {}
    return true;
  }

  let onAirT = 0;
  /* WHAT A PILOT DOES NEXT. There is a whole trade for him at Halloran (games/
     airport.js: runs to fly, a jet to pay off until it is his), and he stood on
     the grass beside his aircraft and nobody had ever named the woman who has it. */
  function afterFlight(whole) {
    const P = CBZ.player; if (airStart() || !P || P.dead) return;
    setTimeout(function () {
      if (g.mode !== "city" || g.state !== "playing" || !CBZ.speech || !CBZ.speech.phone || (CBZ.player && CBZ.player.dead)) return;
      CBZ.speech.phone(whole ? "Good landing. Marla at the charter desk has work for a pilot." : "We saw the parachute. Marla at the charter desk still needs a pilot.", { secs: 5 });
      let m = null; for (const p of CBZ.cityPeds || []) if (p && !p.dead && p.name === "Marla" && p.pos) { m = p; break; }
      const F = CBZ.fullMap; if (m && F && F.setWaypoint) { try { F.setWaypoint(m.pos.x, m.pos.z, "Charter desk"); } catch (e) {} }
    }, 3500);
  }
  function tickAirborne(dt) {
    if (onAirT > 0 && !(CBZ.camIntroActive && CBZ.camIntroActive()) && (onAirT -= dt) <= 0 && CBZ.speech && CBZ.speech.phone && CBZ.player && CBZ.player._aircraft) {
      const heli = CBZ.player._aircraft.kind === "heli";
      CBZ.speech.phone(heli ? "Halloran tower. We have you. Put her down where you like." : "Halloran tower. We have you. The runway's yours.", { secs: 4 });
    }
    if (!pendingAir) return;
    pendingAir.t += dt;
    if (tryAirborne()) return;
    const want = CBZ.cityOriginPlane && CBZ.cityOriginPlane();
    const limit = want ? (PENDING_FLEET_SEC + 1) : PENDING_AIR_SEC;
    if (pendingAir.t > limit) {
      pendingAir = null;
    }
  }

  /* WHERE, made real. Returns the intro opts the camera wants, or null so the
     caller falls back to the street exactly as the originals do. */
  function placeComposition(comp, game) {
    // (no block of flats where he begins there: a room at the motel)
    if (CBZ.frontier && comp.where === "unit") comp = Object.assign({}, comp, { where: "motel" });
    const WH = AXES.where[comp.where] || AXES.where.corner;

    // AIRBORNE — the owner's headline: "you literally start the game in air in
    // a B2 bomber." Delegated to playeraircraft.js's CBZ.cityAirborneStart so
    // the heading/velocity convention stays in the file that owns it.
    if (comp.where === "airborne") {
      // THE REGISTRY IS NOT UP YET. Aircraft become flyable when
      // militaryvehicles.js adopts the parked props, and island_airport.js /
      // island_military.js / strategic.js all do that from a DEFERRED
      // onUpdate(55.1) pass that has not run when a mode reset applies the
      // origin. Asking for the plane list here always returned an empty array,
      // so the pilot silently fell through to a street corner.
      //
      // So we do not race it. Stand the player somewhere safe now, arm a
      // pending launch, and the tick below fires the moment an airframe
      // exists — which is the very next frame, before the player has control.
      genericSafeSpawn();
      pendingAir = { comp: comp, t: 0 };
      if (!tryAirborne()) return { compact: false, aerial: true, pending: true };
      return { compact: false, aerial: true };
    }


    // GROUND — find the lot this story wants and stand the player in it.
    const site = WH.resolve ? WH.resolve() : null;
    const lot = WH.find ? WH.find() : null;
    if (WH.resolve && !site) return null;
    if (WH.find && !lot) return null;                 // caller prints WH.feed
    const A = arena(); const P = CBZ.player;
    let px, pz, floorY = 0.14, heading = 0;
    if (site) {
      px = site.x; pz = site.z;
      floorY = site.y != null ? site.y : (CBZ.floorAt ? CBZ.floorAt(px, pz) : 0.14);
      heading = site.heading || 0;
    } else if (lot && lot.building) {
      const b = lot.building;
      const bx = (b.ox != null) ? b.ox : lot.cx, bz = (b.oz != null) ? b.oz : lot.cz;
      // Inside a building we must land on a REAL floor: tower_top rides the
      // executive floor if the flagship built one, otherwise the ground plate.
      if (comp.where === "tower_top" && b.execOffice && b.execOffice.floorY != null) floorY = b.execOffice.floorY;
      else if (comp.where === "unit" && CBZ.cityFloorUnits) floorY = tenantFloorY(lot);
      const picked = comp.where === "unit" ? pickTenantUnit(b, floorY) : null;
      if (picked) {
        px = picked.px; pz = picked.pz;
        heading = Math.atan2(picked.mx - px, picked.mz - pz);
      } else {
        // a motel is rooms round a court: he stands outside one of its doors, not in the middle of the parked cars
        const MO = b.motelOf, r = MO && MO.rooms ? MO.rooms.filter(function (q) { return q && !q.let && q !== MO.hit && q.walk; })[0] : null;
        const sp = r ? r.walk : clearSpot(b, floorY, bx + 1.2, bz + 0.8);
        px = sp.x; pz = sp.z;
        if (r) { floorY = CBZ.floorAt ? CBZ.floorAt(px, pz) : floorY; if (r.nx != null) heading = Math.atan2(r.nx, r.nz) || 1e-6; }
      }
    } else if (A && A.spawn) {
      px = A.spawn.x; pz = A.spawn.z;
      floorY = CBZ.floorAt ? CBZ.floorAt(px, pz) : 0;
    } else return null;

    P.pos.set(px, floorY, pz); P.vy = 0; P.grounded = true;
    // A site that names its own heading (the mansion's front door, the
    // speedway gate) keeps it; everywhere else looks down the open street.
    // (The old `cam.yaw = heading` also dropped the +PI every other placement
    // uses, so the camera sat in FRONT of the body looking back at it.)
    if (CBZ.playerChar) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, heading, 0); }
    if (CBZ.cam) { CBZ.cam.yaw = (site && site.look != null ? site.look : heading) + Math.PI; CBZ.cam.pitch = site && site.look != null ? 0.17 : 0.3; }
    if (!heading && CBZ.cityFaceOpen) CBZ.cityFaceOpen(P);
    scene = null;
    return { compact: comp.where !== "corner" };
  }

  /* VERB, made real — through core/mission.js, which CLAUDE.md is explicit
     about: ONE tracked, paid objective primitive that already owns completion
     detection, the HUD distance line, the map waypoint, the world beacon, the
     phone card and the payout. We build none of those. And per contracts.js's
     rule, a `kill` objective BINDS to a ped the world already had — it never
     spawns a mark. */
  function startVerb(comp) {
    const V = AXES.verb[comp.verb];
    if (!V || V.onboard) return;            // no objective: the situation is the objective
    if (typeof V.start === "function") { try { return V.start(comp); } catch (e) { return null; } }
    if (!CBZ.mission || !CBZ.mission.start) return;
    const A = arena();
    const opts = { id: V.id, title: V.title, goal: V.goal, reward: V.reward || 0 };
    if (V.done) opts.done = V.done;
    if (V.onTick) opts.onTick = V.onTick;
    if (V.goal === "reach") {
      // the street: the lot's own door at ground level
      const s = (A && A.spawn) || { x: 0, z: 0 };
      opts.at = { x: s.x, z: s.z };
    } else if (V.goal === "survive") {
      opts.seconds = V.seconds || 180;
    } else if (V.goal === "kill") {
      const peds = CBZ.cityPeds || [];
      let mark = null;
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        if (!p || p.dead || p.vendor || p.isFamily || p._campaignTarget) continue;
        mark = p; break;
      }
      if (!mark) return;                     // the world could not supply one — no fake contract
      opts.actor = mark;
      opts.title = "Contract: " + (mark.name || "the mark");
    }
    try { CBZ.mission.start(opts); } catch (e) {}
  }

  // The ONE entry a composed origin runs through. Grants land unconditionally
  // (defect #3 above — the character's story must survive a failed lot roll),
  // the placement is best-effort, and the verb only arms once we are somewhere.
  function runComposition(comp, game) {
    applyGrants(comp, game);
    armHeat(game);
    let opts = null;
    try { opts = placeComposition(comp, game); } catch (e) { try { console.error("[origin] place failed", e); } catch (e2) {} }
    if (opts) { try { startVerb(comp); } catch (e) {} }
    return opts;
  }

  // Register every preset into the SAME registry the three originals live in,
  // so the vault, the [U] wheel and the dispatcher — all of which already walk
  // Object.keys(ORIGINS) — pick them up with no further edit. The three
  // originals keep their hand-written scenes (they are better than a generated
  // one and the owner likes them); the new stories run the generator.
  (function registerComposed() {
    // `hitman` is deliberately NOT here: that preset merged into the campaign
    // character (ORIGINS.contract below carries its composition; the alias at
    // the top maps saved ids). PRESETS.hitman stays as DATA — the merged row
    // and the random roll both still read it.
    const NEW = ["pilot", "hustler", "debtor", "wick", "racer", "president", "captain"];
    for (let i = 0; i < NEW.length; i++) {
      const id = NEW[i], comp = PRESETS[id], W = AXES.who[comp.who];
      ORIGINS[id] = {
        meta: { icon: "", name: W.name, blurb: W.blurb },
        composition: comp,
        get tuning() { return { missedLotFeed: (AXES.where[comp.where] || {}).feed || "" }; },
        findSpawn: function () { const A0 = AXES.where[CBZ.frontier && comp.where === "unit" ? "motel" : comp.where] || {}, f = A0.find || (id === "captain" ? null : A0.near); return f ? f() : null; },
        grants: function (game) { applyGrants(comp, game); armHeat(game); },
        scene: function (game) {
          let o = null;
          try { o = placeComposition(comp, game); } catch (e) { o = null; }
          if (o) { try { startVerb(comp); } catch (e) {} }
          return o;
        },
      };
      IDS[id] = 1;
    }
    // RANDOM: not a preset — a fresh roll every time it is selected, persisted
    // onto the character's ledger so the person you rolled stays that person.
    ORIGINS.random = {
      meta: { icon: "", name: "Roll The Dice", blurb: "a life this city has not run before" },
      get tuning() { return { missedLotFeed: "However it was meant to start, it starts on the street." }; },
      findSpawn: function () { return null; },
      grants: function (game) {
        const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
        let comp = (w && w.originRoll) || null;
        if (!comp) { comp = rollOrigin(); if (w) w.originRoll = comp; }
        game._originComp = comp;
        applyGrants(comp, game); armHeat(game);
      },
      scene: function (game) {
        const comp = game._originComp || rollOrigin();
        let o = null;
        try { o = placeComposition(comp, game); } catch (e) { o = null; }
        if (o) { try { startVerb(comp); } catch (e) {} }
        return o;
      },
    };
    IDS.random = 1;

    // THE HITMAN (id `contract`) — the ONE professional-hit character. The
    // owner's 2026-08-03 merge: the old preset card ("a motel, a silencer,
    // one name") and the authored campaign card ("a roof, a prison, a
    // Director") were the same fantasy twice, so the preset's TEXTURE is now
    // this row's GRANTS (pro purse, suit, genuinely suppressed pistol) and
    // the campaign supplies the beats — its new opening IS the motel and the
    // one name (city/campaign.js PHASE.MOTEL). A real registry character, so
    // the vault, the [U] wheel, the ledger stamp and the title picker treat
    // it like any other life. With CITY_HITMAN_CAMPAIGN off the row degrades
    // to exactly the old hitman preset opening — nothing orphaned.
    const HITCOMP = PRESETS.hitman;
    ORIGINS.contract = {
      meta: { icon: "", name: "The Hitman", blurb: "a motel, a silencer, one name" },
      get tuning() { return { missedLotFeed: (AXES.where[HITCOMP.where] || {}).feed || "" }; },
      findSpawn: function () { const f = (AXES.where[HITCOMP.where] || {}).find; return f ? f() : null; },
      grants: function (game) { applyGrants(HITCOMP, game); armHeat(game); },
      scene: function (game) {
        // Campaign on (only if someone re-enables CITY_HITMAN_CAMPAIGN): the
        // director stages its own opening from its reset wrap.
        if (CBZ.cityCampaignEnabled && CBZ.cityCampaignEnabled()) { genericSafeSpawn(); return { compact: true }; }
        // THE ROOM (2026-09-27, the in-world wave): the Hitman wakes in his
        // motel room (city/hitman_room.js). The Bureau arc (city/agency.js)
        // rings the burner on the bed; nothing is started from here.
        let room = null;
        try { room = CBZ.hmRoom && CBZ.hmRoom.ensure ? CBZ.hmRoom.ensure() : (CBZ.hitmanRoom ? CBZ.hitmanRoom() : null); } catch (e) { room = null; }
        const P = CBZ.player;
        if (room && room.spawn && P && P.pos) {
          const sx = room.spawn.x, sz = room.spawn.z;
          const gy = room.floorY != null ? room.floorY : (CBZ.floorAt ? CBZ.floorAt(sx, sz) : 0);
          P.pos.set(sx, gy, sz); P.vy = 0; P.grounded = true; P.speed = 0; P.driving = false;
          if (CBZ.playerChar) { CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.set(0, (room.spawn.heading || 0) + Math.PI, 0); }
          if (CBZ.cam) { CBZ.cam.yaw = room.spawn.heading || 0; CBZ.cam.pitch = 0.12; }
          scene = null;
          return { compact: true };
        }
        let o = null;
        try { o = placeComposition(HITCOMP, game); } catch (e) { o = null; }
        return o;
      },
    };
    IDS.contract = 1;

    // YOUR PREVIOUS LIFE — the pre-origin save parked on a character switch.
    // A real, switchable character with a full ledger; it simply has no
    // opening scene, because it predates the idea of one. Registering it here
    // is what puts it in the [U] wheel (which walks these keys) so the life is
    // recoverable. It gets NO title-screen button — those are authored in
    // index.html — so it can only ever be reached deliberately, and its
    // grants/scene are never reached at all: its ledger carries
    // originPlayed:true, so cityOriginApply returns at the resume branch.
    ORIGINS[PREV_ID] = {
      meta: { icon: "", name: "Your Previous Life", blurb: "the character you were playing before the stories" },
      get tuning() { return { missedLotFeed: "" }; },
      findSpawn: function () { return null; },
      grants: function () {},
      scene: function () { genericSafeSpawn(); return { compact: false }; },
    };
    IDS[PREV_ID] = 1;
  })();

  // Frontier uses the shared ledger ids, including exec for the Settler.
  // Its world scripts load later, so use the boot flag here. Prune the
  // actual registry before the picker, vault, pause menu or U key consult it.
  if (CBZ.FRONTIER) {
    const stories = {
      exec: ["The Settler", "Step off the coach in Juniper with $40."],
      pilot: ["The Pilot", "Choose an aircraft and fly toward Juniper."],
      president: ["The President", "Govern the Republic from the White House."],
      hustler: ["The Courier", "Deliver parcels for cash in Juniper."],
      debtor: ["The Debtor", "Pay off a loan in Cape Harbor."],
      wick: ["The Hunted", "Survive a bounty on your head in Lantern Key."],
    };
    for (const id of Object.keys(ORIGINS)) {
      if (id === PREV_ID) continue; // a real parked save, never a new story
      if (!stories[id]) { delete ORIGINS[id]; delete IDS[id]; continue; }
      const [name, blurb] = stories[id];
      Object.assign(ORIGINS[id].meta, { name, blurb });
      Object.assign(AXES.who[id], { name, blurb, title: name.slice(4) });
    }
    if (!IDS[g.cityOrigin]) g.cityOrigin = "exec";
  }
  // The whole registry must exist before restoring a preset (including
  // President, Pilot and the former hitman). A real click during load wins.
  if (!g.cityOriginPicked && !g.cityOriginPlanePicked) {
    const saved = CBZ.cityContinueOrigin();
    if (saved) {
      g.cityOrigin = saved;
      CBZ.setCityOrigin?.(saved);
    }
  }

  // ---------------------------------------------------------------
  // dispatch + public contract
  // ---------------------------------------------------------------
  // (defect #3) GRANTS always apply first — cash/bank/debt/outfit/weapon are
  // the character's story and must land no matter what the procedural city
  // rolled this run. The SCENE (the scripted beat: raid / toss / dressing)
  // is best-effort: if its lot came back null, we fall back to a generic
  // safe street spawn and cover the fiction with a feed line instead of
  // silently skipping the whole origin (the old landmine — it used to stamp
  // originPlayed=true and grant NOTHING when the lot roll failed).
  function applyOrigin(id, game) {
    const o = ORIGINS[normOrigin(id)];
    try { o.grants(game); } catch (e) { try { console.error("[city origin] grants failed:", id, e); } catch (e2) {} }
    let opts = null;
    try { opts = o.scene(game); } catch (e) { try { console.error("[city origin] scene failed:", id, e); } catch (e2) {} opts = null; }
    if (!opts) {
      genericSafeSpawn();
      opts = { compact: true };
    }
    return opts;
  }

  /* WHICH BRANCH DID THIS RUN TAKE? cityOriginApply has five exits and four
     of them are silent, so "my story did not play" has four indistinguishable
     causes: resumed a stamped ledger, silently adopted a legacy save, switched
     characters, or actually played. Every exit records itself here — one push
     per mode reset — and CBZ.cityOriginWhy() hands the list to a probe. This
     is what turned "the racer origin does not open on the grid" from a guess
     into a one-line answer. */
  const applyLog = [];
  CBZ.cityOriginWhy = function () { return applyLog.slice(-6); };

  // The public entry wraps the branch logic below so EVERY exit (resume,
  // adopt, switch, play) also arms the one-shot third-person handoff for a
  // cinematic intro.
  CBZ.cityOriginApply = function (game) {
    positioned = null;
    const r = applyOriginCore(game);
    positioned = game.cityWorld;
    lastBranch = applyLog.length ? applyLog[applyLog.length - 1].branch : "";
    pendingTP = !!(r && r.introActive);
    return r;
  };
  let lastBranch = "";
  /* WHERE A NEW LIFE WILL BEGIN, asked before it does: the menu has the streets round it
     built meanwhile (city/mode.js `early`). It reads the map and touches nothing. */
  CBZ.cityOriginWhere = function (id) {
    id = normOrigin(id);
    if (id === "president") { const m = mansionSpawn(); return m ? { x: m.x, y: 0, z: m.z } : null; }
    if (CBZ.frontier && id !== "pilot" && !(CBZ.frontier.lives && CBZ.frontier.lives[id] != null)) { const s = CBZ.frontier.stop || (arena() || {}).spawn; return s ? { x: s.x, y: 0, z: s.z } : null; }
    const o = ORIGINS[id], lot = o && o.findSpawn ? o.findSpawn() : null, b = lot && lot.building;
    if (!b || !Number.isFinite(lot.cx) || !Number.isFinite(lot.cz)) return null;
    const y = id === "exec" && b.execOffice ? +b.execOffice.floorY : id === "tenant" ? +tenantFloorY(lot) : 0;
    return { x: lot.cx, y: y > 0 ? y : 0, z: lot.cz };
  };
  /* THE TENANT'S FLAT, for whoever has to do with it after he has moved in (city/landlady.js: the rent, the lock): { lot, unit, y }.
     Claimed for him again when the block has been laid out anew. null: it does not stand yet. */
  CBZ.cityTenantFlat = function () {
    const lot = findTenantTower(), b = lot && lot.building; if (!b || !CBZ.fitoutSiteOf) return null;
    const y = tenantFloorY(lot), fs = CBZ.fitoutSiteOf(b), fl = fs && fs.floors && fs.floors[Math.max(0, Math.round(y / (b.FH || 3.2)))], L = (fl && fl.info && fl.info.units) || [];
    let U = L.filter(function (u) { return u && u.playerTenant; })[0]; if (!U) { const p = pickTenantUnit(b, y); U = p && p.unit; }
    return U ? { lot: lot, unit: U, y: y } : null;
  };
  // whose people, debts and crates lie about in Frontier, before anybody is posted (src/frontier/lives.js)
  function asLife(id) { const F = CBZ.frontier; if (F && F.asLife) { try { F.asLife(id); } catch (e) { console.error("[origin] life", e); } } }
  function applyOriginCore(game) {
    introActiveFlag = false; introOverT = 0; introOptsCache = null;
    clearScene(true);
    try {
      if (!CBZ.cityWorldEnsure) return { introActive: false };
      let w = CBZ.cityWorldEnsure();
      const selected = normOrigin(w.originPlayed && !game.cityOriginPicked && !game.cityOriginPlanePicked
        ? w.origin : game.cityOrigin);
      // Did the player physically click a story card this session? One-shot:
      // read it and clear it, so it can never leak into a later reset.
      const picked = !!game.cityOriginPicked;
      const planePicked = !!game.cityOriginPlanePicked;
      game.cityOriginPicked = false;
      game.cityOriginPlanePicked = false;

      /* ---- DEFECT 1: THE UNADDRESSABLE LEDGER ---------------------------
         A save stamped `originPlayed:true` whose `origin` is not one of the
         registered ids (an id from an older build, or never written at all)
         used to be locked: the switch below needs a truthy
         `w.origin` to compare, so it never fires; and the resume branch
         after it returns `{introActive:false}` unconditionally. Every pick
         lands in resume, forever, whatever you click. That is exactly the
         owner's "I always have the same one life regardless of story."
         Claiming it for the default character makes it addressable again, so
         the ordinary switch below can move off it. A RETIRED id is not an
         unknown one: a saved `hitman` life IS the merged `contract` character
         (the alias), never a fallback to the exec. */
      // (in-memory only: the next natural autosave persists it, and the alias
      // re-applies on every boot — committing HERE would let the ledger wrap
      // stamp the mid-reset default spawn over the character's saved lastPos.)
      if (w.originPlayed && ORIGIN_ALIASES[w.origin]) w.origin = ORIGIN_ALIASES[w.origin];
      if (w.originPlayed && !IDS[w.origin]) w.origin = "exec";

      /* ---- DEFECT 2: THE ADOPTION THAT ATE YOUR CHOICE ------------------
         A pre-origin save (progress, but no originPlayed stamp) used to be
         adopted AS whatever was selected, stamped played, and returned with
         no scene. So the first time you chose the Pilot, your existing
         character was silently re-labelled "The Pilot" and marked as having
         already played — and from then on picking the Pilot resumed that
         same life. You could never reach the story, and nothing said so.

         That silent adoption is still right when the player did NOT choose:
         somebody who just presses Play must not have their save wiped. But a
         REAL CLICK is a request to start that story, and it is now honoured —
         the old life is parked in the vault under `previous` (recoverable
         from the [U] wheel; nothing is destroyed) and the chosen character is
         minted fresh so their opening actually runs. */
      if (legacyLife(w)) {
        // Reuse the normal swap below. This also restores an already parked
        // target and clears the legacy inventory before new story grants.
        // If the vault is full, resume this character under its own id so a
        // retry cannot overwrite an existing exec or launch the picked pilot.
        w.origin = picked || loadVault().chars[selected] ? PREV_ID : selected;
        w.originPlayed = true;
        if (!picked) {
          if (w.origin !== selected) { game.cityOrigin = w.origin; CBZ.setCityOrigin?.(w.origin); }
          asLife(w.origin);
          const resume = restorePos(w);
          positioned = w;
          if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
          applyLog.push({ branch: "adopt-legacy", selected: selected, picked: picked });
          return { introActive: false, resume };
        }
      }

      // deliver a parked shared-world payload into a freshly minted ledger —
      // and re-point the live g reference (worldstate's applyToGame may have
      // already handed g.cityPolitics the blank pre-carry object).
      function consumeShared(tw) {
        if (!pendingShared || !tw || tw.originPlayed) return;
        carryShared(pendingShared, tw); pendingShared = null;
        if (tw.politics != null) g.cityPolitics = tw.politics;
      }
      consumeShared(w);   // in-game wheel switch to a NEW character: ledger was minted by this run's beginRun

      // Picking a DIFFERENT character than the active one is a GTA5-style
      // SWITCH, never a wipe: the active character's ledger is parked in the
      // vault and the target's is pulled in (or freshly minted — in which
      // case their one-time origin scene plays below). The shared world
      // (economy/politics/clock) rides across in both directions.
      if (w.originPlayed && w.origin && w.origin !== selected && switchLedgerTo(selected, { preservePos: true })) {
        w = CBZ.cityWorldEnsure();
        consumeShared(w);   // title-screen switch to a NEW character: ledger minted just now
        // the run's earlier beginRun applied the OUTGOING ledger — clear the
        // shared weapon inventory before re-applying, or the newcomer would
        // inherit the other character's arsenal on top of their own
        // (worldstate's restore only ADDS). Same reset→fpsReset→restore
        // sequence mode.js itself runs.
        if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
        if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
        if (CBZ.cityWorldBeginRun) CBZ.cityWorldBeginRun(game);   // the incoming character's stats go live
      }

      CBZ.countrySetup?.start(w.originPlayed && w.origin ? w.origin : selected);
      asLife(w.originPlayed && w.origin ? w.origin : selected);
      if (w.originPlayed) {
        if (w.origin && game.cityOrigin !== w.origin) {
          game.cityOrigin = w.origin;                       // adopt the character on record
          if (CBZ.setCityOrigin) CBZ.setCityOrigin(w.origin);
        }
        // If the player explicitly picked Pilot + an aircraft in the main menu,
        // honour that pick and launch them airborne in the chosen jet instead
        // of stranding them on the ground at their last saved street corner.
        if (w.origin === "pilot" && selected === "pilot" && (picked || planePicked) && PRESETS.pilot) {
          genericSafeSpawn();
          pendingAir = { comp: PRESETS.pilot, t: 0 };
          tryAirborne();
          introActiveFlag = true;
          introOptsCache = null;
          applyLog.push({ branch: "pilot-relaunch", selected: selected, plane: CBZ.cityOriginPlane && CBZ.cityOriginPlane() });
          return { introActive: true };
        }
        const resume = restorePos(w);
        applyLog.push({ branch: "resume", selected: selected, on: w.origin, picked: picked });
        return { introActive: false, resume };
      }

      applyLog.push({ branch: "play", selected: selected, picked: picked });
      // FRONTIER'S OWN START: a new life in Juniper, for every story except
      // the Pilot, whose opening needs only sky and an airframe and so plays
      // exactly as it does in Gang City (src/frontier/life.js offers the two).
      // The President too: the house, the gate and the people in it are Gang City's own, the country is Frontier's
      // (src/frontier/nation.js), and he wakes in it as ever.
      // (and the ones who begin in a town of their own: F.lives)
      const theirs = CBZ.frontier && CBZ.frontier.lives && CBZ.frontier.lives[selected] != null;
      if (CBZ.frontier && selected !== "pilot" && selected !== "president" && !theirs) {
        // (he comes by coach, with forty dollars: src/frontier/first_hour.js)
        const s = CBZ.frontier.arrive ? CBZ.frontier.arrive(game) : CBZ.city.arena.spawn;
        if (!CBZ.frontier.arrive) CBZ.player.pos.set(s.x,0.19,s.z);
        CBZ.player.vy=0; CBZ.player.grounded=true;
        w.origin=selected; w.originPlayed=true;
        if (!CBZ.frontier.arrive) game.cash=Math.max(game.cash||0,1500);
        game.citySpawnPoint={x:s.x,z:s.z};
        positioned = w;
        CBZ.cityWorldCommit();
        return {introActive:false};
      }
      const opts = applyOrigin(selected, game);
      if (opts) {
        w.origin = selected;
        w.originPlayed = true;
        positioned = w;
        if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
        introActiveFlag = true;
        introOptsCache = opts.compact ? opts : null;
      }
    } catch (e) { try { console.error("[city origin] apply:", e); } catch (e2) {} }
    return { introActive: introActiveFlag };
  }
  CBZ.cityOriginIntroActive = function () { return !!introActiveFlag; };
  // Every origin cinematic ends on the shoulder camera, never pushed into the
  // eyes (camera.js honours keepThirdPerson). state.js still arms fpsmode's
  // one-shot "FP after intro" for any city intro; the origins tick disarms it
  // on the first frame of the run (pendingTP), so the handoff lands in third
  // person, same as every other city start.
  CBZ.cityOriginIntroOpts = function () { return Object.assign({}, introOptsCache || {}, { keepThirdPerson: true }); };
  // A configured world spawn may intentionally replace the one-time visual
  // origin staging after its grants/ledger stamps have landed. Keep that
  // cancellation explicit instead of having mode.js reach into private state.
  CBZ.cityOriginCancelIntro = function () {
    clearScene(true); introActiveFlag = false; introOptsCache = null;
  };

  // ========================================================================
  // [U] — THE CHARACTER WHEEL (GTA5-style in-game switching).
  // Opens a small modal listing all three characters: the active one, any
  // parked ones (with their own cash, straight off their vaulted ledger),
  // and never-played ones (switching to those plays their origin intro).
  // Blocked while wanted / driving / dead / mid-menu — same spirit as GTA
  // refusing the wheel during a chase. The switch itself: fade to black,
  // swap ledgers, restart the city run (mode reset resumes the newcomer
  // where they were), fade back in.
  // ========================================================================
  // (defect #5) meta now lives on the ORIGINS registry above — the vault's
  // key list below is derived from it too, so a 4th protagonist just needs
  // a new ORIGINS entry, never a second literal id list here.
  let wheelEl = null, fadeEl = null;

  function moneyFmt(n) { return "$" + Math.round(n || 0).toLocaleString(); }

  function ensureWheel() {
    if (wheelEl) return;
    wheelEl = document.createElement("div");
    wheelEl.id = "originWheel";
    wheelEl.style.cssText =
      "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;display:none;" +
      // max-height + scroll: the roster went from three lives to nine, and a
      // fixed-height modal centred on the viewport simply ran off the top and
      // bottom of a laptop screen once it did.
      "min-width:340px;max-height:78vh;overflow-y:auto;background:rgba(12,14,18,.94);border:1px solid #2c3340;border-radius:14px;" +
      "padding:14px 16px;color:#e8edf4;font:600 14px/1.35 system-ui,sans-serif;box-shadow:0 18px 60px rgba(0,0,0,.55);";
    document.body.appendChild(wheelEl);
    fadeEl = document.createElement("div");
    fadeEl.id = "originSwitchFade";
    fadeEl.style.cssText = "position:fixed;inset:0;z-index:70;background:#000;opacity:0;pointer-events:none;transition:opacity .45s ease;";
    document.body.appendChild(fadeEl);
    wheelEl.addEventListener("click", function (e) {
      if (e.target && e.target.closest && e.target.closest("[data-shut]")) { closeWheel(); return; }
      const btn = e.target && e.target.closest ? e.target.closest("[data-char]") : null;
      if (btn) doSwitch(btn.getAttribute("data-char"));
    });
  }

  function activeCharId() {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
    return (w && w.originPlayed && IDS[w.origin]) ? w.origin : null;
  }

  function renderWheel() {
    const v = loadVault();
    const act = activeCharId();
    let rows = "";
    for (const id of Object.keys(ORIGINS)) {
      // The parked pre-origin life is only a character if one was ever parked.
      // Offering "Your Previous Life — New" to somebody who
      // has no previous life would be a row that lies.
      if (id === PREV_ID && !v.chars[id] && act !== id) continue;
      const m = ORIGINS[id].meta;
      let status, dim = "";
      if (id === act) { status = "<span style='color:#7ed957'>YOU · " + moneyFmt(g.cash) + "</span>"; dim = "opacity:.55;pointer-events:none;"; }
      else if (v.chars[id]) status = "<span style='color:#ffd451'>" + moneyFmt(v.chars[id].cash) + "</span>";
      else status = "<span style='color:#7fd0ff'>New</span>";
      rows +=
        "<button data-char='" + id + "' style='" + dim + "display:flex;align-items:center;gap:10px;width:100%;margin:5px 0;" +
        "min-height:46px;padding:9px 11px;border:1px solid #333c4b;border-radius:10px;background:#171b22;color:inherit;" +
        "font:inherit;text-align:left;cursor:pointer;'>" +
        (m.icon ? "<span style='font-size:20px'>" + m.icon + "</span>" : "") +
        "<span style='flex:1'><b>" + m.name + "</b></span>" +
        "<span style='font-size:12px'>" + status + "</span></button>";
    }
    wheelEl.innerHTML =
      "<div style='display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px'>" +
      "<b style='letter-spacing:.6px'>SWITCH CHARACTER</b>" +
      (CBZ.touchMode ? "<button type='button' data-shut='1' style='min-height:44px;padding:0 16px;margin:-6px -6px 0 0;border:1px solid #333c4b;border-radius:22px;background:#171b22;color:inherit;font:inherit;cursor:pointer'>Close</button></div>"
        : "<span style='color:#8a93a3;font-size:12px'>[U] close</span></div>") + rows;
  }

  /* A PHONE HAS NO [U]. The way to another of your lives is on the pause card,
     and only for whoever has one waiting: with a single life the card is what
     it was. (systems/state.js asks when the card comes up.) */
  CBZ.cityLivesOnPause = function () {
    const menu = document.getElementById("pauseMenuBtn"); if (!menu || !menu.parentNode) return;
    let b = document.getElementById("pauseLivesBtn"), other = false;
    if (CBZ.touchMode && g.mode === "city" && !(CBZ.cityCampaignActive && CBZ.cityCampaignActive())) { const v = loadVault(), act = activeCharId(); for (const id in v.chars) if (v.chars[id] && id !== act && IDS[id]) other = true; }
    if (!b) {
      if (!other) return;
      b = document.createElement("button"); b.type = "button"; b.id = "pauseLivesBtn"; b.className = "btn"; b.textContent = "Another life";
      b.addEventListener("click", function (e) { e.preventDefault(); if (CBZ.resumeGame && CBZ.resumeGame()) openWheel(); });
      menu.parentNode.insertBefore(b, menu);
    }
    b.style.display = other ? "" : "none";
  };
  // THE STORIES ON THE TITLE ARE THE SAVE SLOTS: a tap switches lives and never
  // wipes one, and nothing on a card said which of them had been lived. Its
  // money stands under its name (systems/state.js asks when the title shows).
  CBZ.cityOriginMarks = function () {
    const cash = {}, v = loadVault();
    for (const id in v.chars) if (v.chars[id]) cash[id] = v.chars[id].cash;
    let w = g.cityWorld || null;
    if (!w) { try { w = JSON.parse(localStorage.getItem(MAIN_KEY) || "null"); } catch (e) { w = null; } }
    if (w && w.originPlayed) cash[normOrigin(w.origin)] = w.cash;
    document.querySelectorAll("#originSelect .origin-btn").forEach(function (b) {
      const id = b.dataset.origin; if (id === "random") return;      // (its line says what was rolled)
      let s = b.querySelector("span");
      if (!s) { if (cash[id] == null) return; s = b.appendChild(document.createElement("span")); }
      s.textContent = cash[id] == null ? "" : moneyFmt(cash[id]);
    });
  };

  function wheelOpen() { return wheelEl && wheelEl.style.display === "block"; }
  function openWheel() {
    if (CBZ.cityCampaignActive && CBZ.cityCampaignActive()) return;
    if (g.mode !== "city" || g.state !== "playing" || CBZ.cityMenuOpen) return;
    const P = CBZ.player;
    if (!P || P.dead || g.busted) return;
    if (P.driving) { if (CBZ.city) CBZ.city.note("Park it first, no switching from the driver's seat.", 1.8); return; }
    if ((g.wanted | 0) > 0) { if (CBZ.city) CBZ.city.note("Can't switch while the heat's on.", 1.8); return; }
    // a live origin beat can't be walked out on — switching mid-crash would
    // let the exec keep the paper millions forever.
    if (scene) { if (CBZ.city) CBZ.city.note("Not now, see it through.", 1.8); return; }
    if (CBZ.cityDrunk && CBZ.cityDrunk.blackout) return;   // nobody switches while unconscious
    ensureWheel(); renderWheel();
    wheelEl.style.display = "block";
    CBZ.cityMenuOpen = true;
    if (document.exitPointerLock) try { document.exitPointerLock(); } catch (e) {}
  }
  function closeWheel() {
    if (!wheelEl) return;
    wheelEl.style.display = "none";
    CBZ.cityMenuOpen = false;
    if (CBZ.requestLock && g.state === "playing") CBZ.requestLock();
  }

  function doSwitch(id) {
    if (!IDS[id] || id === activeCharId()) { closeWheel(); return; }
    closeWheel();
    ensureWheel();
    fadeEl.style.opacity = "1";                      // fade down…
    setTimeout(function () {
      try {
        if (!switchLedgerTo(id)) { fadeEl.style.opacity = "0"; return; }
        // drunkenness is a body, not a save-file: the incoming character
        // wakes up sober even if the outgoing one was mid-bender.
        if (CBZ.cityDrunk) CBZ.cityDrunk.level = 0;
        if (CBZ.startRun) CBZ.startRun();            // mode reset resumes / plays the intro
      } catch (e) { try { console.error("[city origin] switch:", e); } catch (e2) {} }
      setTimeout(function () { fadeEl.style.opacity = "0"; }, 350);   // …and back up on the other life
    }, 470);
  }

  // KEY OWNERSHIP: this is a BUBBLE-phase listener, registered after
  // captives.js's CAPTURE-phase one. captives.js only preventDefault +
  // stopPropagation's the keydown when it has custody state to show (or its
  // own panel is already open) — any other press of U reaches here
  // untouched. openWheel() additionally stands down while the captives HUD
  // or wealth's business panel (via CBZ.cityMenuOpen) is open. No listener
  // here ever needs to check "is this key already handled" — the capture-
  // phase stopPropagation from captives.js (when it fires) prevents this
  // handler from running at all for that keydown.
  document.addEventListener("keydown", function (e) {
    if (e.repeat) return;
    const k = (e.key || "").toLowerCase();
    if (k !== "u") return;
    if (g.mode !== "city") return;
    if (CBZ.cityCampaignActive && CBZ.cityCampaignActive()) return;
    if (wheelOpen()) { e.preventDefault(); closeWheel(); return; }
    if (g.state !== "playing" || CBZ.cityMenuOpen) return;
    e.preventDefault(); openWheel();
  });
  document.addEventListener("keydown", function (e) {
    if (wheelOpen() && (e.key === "Escape")) { e.preventDefault(); closeWheel(); }
  });

  /* THE FIRST TEN MINUTES used to be an onboarding chain: a HUD next-step
     line ("Make your first $500 ... mug them (I)"), a map pin on a MARK, the
     GUN STORE and the MOTEL, a cash bonus per step, and after it an idle nag
     that pinned a "SCORE" and said "press H to case it". All of it was the
     game narrating itself over the world, and all of it is gone. What a new
     character knows is what the opening scene puts in front of him: the
     room, the street outside, the people on it. */

  // ---- per-frame scripted-scene tick (priority 37: after the wanted decay
  //      tick @33 and scenedirector @36.2, before police maintain/move @35/40
  //      — irrelevant here since our raid cops are deliberately spliced OUT
  //      of CBZ.cityCops so the live police AI never touches them). ----
  CBZ.onUpdate(37, function (dt) {
    if (g.mode === "city" && g.state === "playing") {
      if (pendingTP) { pendingTP = false; if (CBZ.disarmFPSAfterIntro) { try { CBZ.disarmFPSAfterIntro(); } catch (e) {} } }
      if (introActiveFlag) {
        introOverT = CBZ.camIntroActive && CBZ.camIntroActive() ? 0 : introOverT + dt;
        if (introOverT > 0.25) { introActiveFlag = false; introOverT = 0; }
      }
      tickAirborne(dt);
    }
    if (RETIRING.length) { if (g.mode !== "city") clearScene(true); else tickRetiring(); }
    if (!scene) return;
    if (g.mode !== "city") { clearScene(true); return; }
    if (g.state !== "playing") return;
    if (scene.kind === "exec") tickExec(dt);
    else if (scene.kind === "barfly") tickBarfly(dt);
  });

  /* ---- THE ORIGIN RATCHET ------------------------------------------------
     `bespoke` counts stories still carrying a hand-written scene function
     instead of running through the composition generator. It started at 3
     (exec / barfly / tenant, which are genuinely better hand-written and are
     allowed to stay) and may only ever go DOWN — the point of the number is
     that the SEVENTH story must not add a fourth. */
  CBZ.cityOriginAudit = function () {
    let bespoke = 0, composed = 0, resumeOnly = 0;
    for (const k in ORIGINS) {
      if (k === "random") continue;
      // `previous` is a PARKED CHARACTER, not a story: it has no opening at
      // all (its ledger always carries originPlayed:true, so cityOriginApply
      // returns at the resume branch and its scene is unreachable). Counting
      // it as a hand-written scene made this ratchet read 4 and fail the gate
      // for adding a way to get an old save BACK — which is the opposite of
      // what the number is for. It measures openings that resisted the
      // generator; a character with no opening cannot be one of those.
      if (k === PREV_ID) { resumeOnly++; continue; }
      // `contract` is a DELEGATION, not an opening: with the campaign on its
      // scene is a safe-spawn stub and city/campaign.js stages the real
      // prologue; with it off the row runs the GENERATOR (the merged hitman
      // composition) — either way no hand-written scene resisted the
      // generator, so it never counts toward `bespoke` (same reasoning as the
      // parked previous-life character above).
      if (k === "contract") { resumeOnly++; continue; }
      if (ORIGINS[k].composition) composed++; else bespoke++;
    }
    return {
      stories: Object.keys(ORIGINS).length,
      resumeOnly: resumeOnly,
      composed: composed, bespoke: bespoke,
      axes: Object.keys(AXES).length,
      planes: CBZ.cityOriginPlanes ? CBZ.cityOriginPlanes().length : 0,
    };
  };
})();
