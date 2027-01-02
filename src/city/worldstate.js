/* ============================================================
   city/worldstate.js - persistent city truth + event bus.

   The city is the hub, so world consequences live here instead of inside
   one-off minigame screens. Activities and existing systems emit compact
   events; this ledger records the durable results and mirrors the live
   cash/bank/inventory fields back into CBZ.game.

   Also round-trips CBZ.cityIdentities (city/identity.js's permanent-death
   registry) through this SAME CBZ_CITY_WORLD_V2 localStorage record, so a
   singleplayer reload respects a killed racer/gang boss/VIP/tycoon exactly
   like the MP host path (net/netpersist.js) already does — commit() mirrors
   the live registry out, applyToGame() rebuilds it on load.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const STORE_KEY = (CBZ.FRONTIER ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2");
  const LOG_MAX = 24;
  let saveT = 0;
  const lastEmit = {};

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function copy(obj) { return JSON.parse(JSON.stringify(obj || {})); }
  function now() { return Date.now ? Date.now() : 0; }

  function blankRecord() { return { starts: 0, wins: 0, losses: 0, profit: 0 }; }
  function blankRaceRecord() {
    return { starts: 0, wins: 0, losses: 0, podiums: 0, bestPlace: 0, titles: 0, profit: 0 };
  }

  function fresh() {
    const factions = {
      police: 0, transit: 0, casino: 0, political: 0, military: 0,
      extremists: -20, security: 0, public: 0,
    };
    for (const gang of (CBZ.CITY && CBZ.CITY.gangs) || []) factions[gang.id] = 0;
    return {
      version: 2,
      originPlayed: false,
      cash: ((CBZ.CITY && CBZ.CITY.econ && CBZ.CITY.econ.startCash) || 30),
      bank: 0,
      debt: 0,
      respect: 0,
      inventory: {},
      weapon: null,               // legacy single city-name save
      weapons: [],                // shared engine weapon ids
      cityGunMods: {},            // weapon id → fitted slot ids
      cityGunParts: [],           // loose copies in the parts box
      currentWeapon: null,
      meleeWeapon: null,
      // ---- financial obligations + equipped-slot bookkeeping that must survive
      //      a localStorage reload AND an MP rejoin. bank.js (g.cityLoans) and
      //      pawnshop.js (g.cityPawnTickets) ALSO stamp/hydrate these through the
      //      same collector via their own save-wrap shims; seeding + round-tripping
      //      them HERE too makes worldstate.js self-sufficient (defense in depth):
      //      the borrowed cash already rides g.cash and the pawned item already
      //      left g.cityInv, so dropping the debt/ticket on reload = free money /
      //      an annihilated owned asset. cityOutfit = economy.js's SLOT→worn map,
      //      cityFenceRep = the resale-loyalty bonus; neither was persisted before.
      cityLoans: [],
      cityPawnTickets: [],
      cityOutfit: {},
      cityFenceRep: 0,
      // ---- per-character state that used to BLEED across the three-
      //      protagonist vault (origins.js) because it lived only on
      //      CBZ.game and was never carried by this ledger: wardrobe
      //      (g.cityFit/g.cityWornOutfit — actually persisted by outfits.js's
      //      own commit/collect wrap + hydrateFitFromLedger(), the
      //      established "stamp before commit" pattern in this file — see
      //      outfits.js), the property ladder (home/rent/garage/penthouse/
      //      heli/hangar — persisted here, RESTORED by realestate.js's
      //      cityRealEstateReset() because mode.js's reset() calls that
      //      AFTER cityWorldBeginRun and unconditionally wipes these fields
      //      for "a fresh run" — restoring in applyToGame() alone would just
      //      get clobbered a few lines later in mode.js), and gang state
      //      (playerGang/cityMembership/playerGangId — restored by a lazy
      //      wrap around CBZ.cityPlayerGangReset(), since that call — via
      //      cityCareersReset() — runs even later in the same reset() and
      //      also nulls everything unconditionally).
      cityHome: null,            // {tier,id,name,doorX,doorZ} — see realestate.js cityHomeSerialize/Restore
      cityGarage: [],
      cityOwnsPenthouse: false,
      cityOwnsHeli: false,
      cityOwnsHangar: false,
      cityOwnsJet: false,
      playerGang: null,           // safe subset only: {id,name,color,founded,order} — never live ped refs
      cityMembership: null,       // {gangId,rank,standing,bodies,contrib,loyalty,how} — plain data, safe whole
      playerGangId: null,
      // Authored campaign checkpoint. Plain data only: the director rebuilds
      // live targets/sets from this on observation rather than persisting THREE
      // objects or actor references.
      campaign: null,
      assets: { properties: [], businesses: [], vehicles: [], weapons: [] },
      injuries: 0,
      criminalRecord: { wantedPeak: 0, heatPeak: 0, arrests: 0, escapes: 0, charges: [] },
      jailHistory: { busts: 0, escapes: 0, visits: 0 },
      reputation: { driver: 0, fighter: 0, paintball: 0, hitman: 0, political: 0, gang: 0 },
      records: {
        races: { legal: blankRaceRecord(), apex: blankRaceRecord(), street: blankRaceRecord(), drag: blankRaceRecord(), horse: blankRaceRecord(), greyhound: blankRaceRecord() },
        fights: { boxing: blankRecord(), mma: blankRecord(), street: blankRecord() },
        betting: { wins: 0, losses: 0, profit: 0, staked: 0 },
        casino: { wins: 0, losses: 0, profit: 0, vip: 0 },
        hitman: { contracts: 0, completed: 0, failed: 0, highValue: 0, heat: 0 },
      },
      transport: { pass: false, rides: 0, fares: 0, delays: 0, access: 0 },
      world: { panic: 0, damage: 0, fires: 0, floods: 0, emergency: 0, destroyed: 0 },
      economy: { confidence: 100, laundering: 0, repairDebt: 0, taxes: 0, insurance: 0 },
      politics: { support: 0, corruption: 0, scandal: 0, emergencyPowers: 0, official: "Mayor Rosa Vale" },
      factions,
      activityLog: [],
      // permanent-identity registry mirror (CBZ.cityIdentities) — killed
      // racers/gang bosses/VIPs/tycoons must stay dead across a singleplayer
      // reload too, not just the MP host path (netpersist.js). null until the
      // registry has minted at least one identity; commit()/applyToGame()
      // round-trip it the same way netpersist.js's worldBlob/applyWorld do.
      identities: null,
      // city/cashstore.js's slice: {owned, escrow, bags:[{a,dyed}], homes,
      // crewDebt, crewPaid, banked, deposits}. null until the first deposit.
      cashStore: null,
      // THE ISLES' slice (world/isles_save.js): the island you are on and where,
      // the clock, your cars, flats, rentals, the army, the shark's book. Plain
      // data keyed by island id + lot id; the wallet rides the fields above.
      isles: null,
      lastSaved: now(),
    };
  }

  // S5 (BUILD-PLAN.md Stage S): sqlite-wasm single-player parity. src/net/
  // sqlitedb.js is loaded AFTER this file and inits itself lazily/async
  // (feature-detected, never blocking boot) — CBZ.sqlitedb only ever
  // exists as a fully-formed object once its own script has parsed, and
  // its backend only comes up some time after that, so every touch below
  // is a runtime check, never a parse-time dependency. Until it's ready,
  // load()/save() are BYTE-IDENTICAL to before this wave — that's the
  // "bulletproof fallback" requirement: no wasm, no Worker, or a file://
  // page all resolve to CBZ.sqlitedb being absent/inert and this file
  // behaving exactly as it always has.
  function load() {
    // THE NEWER OF THE TWO. sqlite is the primary once it is up, but a
    // session in which it never came up wrote only the mirror, and a mirror
    // over the quota stopped being written at all: whichever copy was saved
    // last is the character.
    let cached = null, mirror = null;
    try {
      if (CBZ.sqlitedb && CBZ.sqlitedb.isAvailable && CBZ.sqlitedb.isAvailable()) {
        const c = CBZ.sqlitedb.cachedWorld();
        if (c && c.version === 2) cached = c;
      }
    } catch (e) { cached = null; }
    try {
      const raw = window.localStorage ? localStorage.getItem(STORE_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && parsed.version === 2) mirror = parsed;
    } catch (e) { mirror = null; }
    if (cached && mirror) return (+mirror.lastSaved || 0) > (+cached.lastSaved || 0) ? mirror : cached;
    return cached || mirror;
  }

  // THE LEDGER WITHOUT THE PART THAT CANNOT BE WRITTEN: every top-level
  // field that stringifies on its own is kept, the one that does not is left
  // out (and named, once). Cutting only the loop was not enough: a live body
  // hangs the whole scene graph off it, and that is no save either.
  let cutSaid = false;
  function jsonCut(w) {
    const keep = {}, bad = [];
    for (const k in w) {
      try { JSON.stringify(w[k]); keep[k] = w[k]; } catch (e) { bad.push(k); }
    }
    let out = null;
    try { out = JSON.stringify(keep); } catch (e) { out = null; }
    if (!cutSaid) { cutSaid = true; console.error("[worldstate] the ledger held something that cannot be saved; left out: " + bad.join(", ")); }
    return out;
  }
  const HOT_SAVE_EVENTS = { explosion: 1, assassination: 1, crime: 1, "crime-reported": 1, crash: 1, "bullet-impact": 1, war: 1, disaster: 1 };
  let saveDirty = false;
  let lastSaveAt = -1e9;
  function saveNowMs() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }

  function save(w) {
    if (!w) return false;
    // PERMADEATH (city/death.js): once the run is declared over and the slot
    // wiped, nothing may write it back — the 5s autosave would otherwise
    // resurrect the erased world between the GAME OVER card and the reload.
    if (g._cityGameOver || g._citySaveBlocked || newerWorld) return false;
    // An unresolved read can already report isAvailable() while sqlite is
    // still fetching its blobs. Do not advance even the mirror timestamp:
    // a newer stamp would win on reload and hide the real character.
    if (readingStore) {
      if (runBegun && w === g.cityWorld) pendingSave = w;
      return false;
    }
    w.lastSaved = now();
    CBZ.playLog?.saveStage?.(7);
    let json = null;
    try { json = JSON.stringify(w); }
    catch (e) {
      // ONE BAD FIELD MUST NOT END EVERY SAVE. A live object on the ledger
      // (a loop back to itself, a BigInt) made JSON.stringify throw, and
      // this returned with lastSaved already stamped: the live copy looked
      // saved every five seconds while neither sqlite nor the mirror was
      // written again, and a reload came back from the last good save (bail,
      // an open charge and the cash on it, gone). That field is left out, and named.
      json = jsonCut(w);
      if (json == null) return;
    }
    // sqlite becomes the size-uncapped primary the moment its backend is
    // ready (fire-and-forget — saveWorld() never throws); localStorage
    // keeps riding as a safety mirror UNLESS the blob has grown past what
    // it can hold, which is exactly the scenario sqlite exists to fix —
    // a write that would throw QuotaExceededError is logged once (not on
    // every 5s autosave tick) and skipped instead of crashing the save path.
    const sqlite = CBZ.sqlitedb;
    CBZ.playLog?.saveStage?.(8, json.length);
    const usingSqlite = !!(sqlite && sqlite.saveWorld && sqlite.saveWorld(w, json));
    if (!usingSqlite && sqlite && typeof sqlite.ready === "function" && !storePromise) {
      // Schedule outside the synchronous save. A single switch may write
      // both slots in this turn and must not be interrupted by its own warmup.
      scheduleStoreWarm(0);
    }
    let saved = usingSqlite;
    CBZ.playLog?.saveStage?.(9);
    try {
      if (window.localStorage) { localStorage.setItem(STORE_KEY, json); saved = true; }
    } catch (e) {
      if (usingSqlite && sqlite.warnMirrorSkipOnce) sqlite.warnMirrorSkipOnce(e);
      else if (sqlite?.wake) { sqlite.wake(); saved = !!sqlite.saveWorld(w, json); }      // (put away after it was read: it starts again and takes this one)
    }
    if (!saved) return false;
    saveDirty = false;
    lastSaveAt = saveNowMs();
    return true;
  }

  /* THE SAVE STORE COMES UP BEFORE THE RUN DOES. sqlite (src/net/sqlitedb.js)
     is the primary store once its async init finishes, and the localStorage
     copy is only a mirror, one that STOPS being written the moment the save
     outgrows the quota (Safari: ~5 MB, so an iPad hits it first). Before
     this, a Play pressed while sqlite was still coming up (a fresh page on an
     iPad: the OPFS worker and the wasm take seconds) loaded that stale mirror,
     and anything that touched the ledger on the title screen pinned it for
     the whole session: a President resumed into an old world that never
     seated him, and the autosave then wrote that old world over the real one.
     Now: the human start waits for the store (CBZ.cityWorldStoreReady, used by
     systems/state.js), and a ledger read from the mirror before the store
     settled is dropped when it does, as long as no run has started on it. */
  let fromMirror = false, runBegun = false, storeSettled = false;
  let readingStore = false, pendingSave = null, newerWorld = null, original = null;
  CBZ.cityWorldCanSwitch = function () {
    return !readingStore && !newerWorld && !g._cityGameOver && !g._citySaveBlocked;
  };
  // Only the next reset may replace the player's ledger mid-session. The
  // title can preview it immediately without mixing two characters' stats.
  CBZ.cityWorldPreview = function () { return newerWorld || ensure(); };
  function ensure() {
    if (!g.cityWorld || g.cityWorld.version !== 2) {
      // origins.js reads the title's character BEFORE sqlitedb.js has even
      // parsed. That is a provisional read too, until the primary settles.
      fromMirror = !storeSettled;
      const w = load();
      if (fromMirror) original = w && { stamp: +w.lastSaved || 0, origin: w.origin };
      g.cityWorld = w || fresh();
    }
    return g.cityWorld;
  }
  CBZ.cityWorldEnsure = ensure;
  /* HAND THE ACTIVE SLOT TO ANOTHER LEDGER (city/origins.js's character
     switch). It used to write the localStorage key by hand and set
     g.cityWorld = null for a never-played character, and the next ensure()
     then asked load(), which prefers sqlite's cached copy: the OUTGOING
     character. Picking a new story with sqlite up resumed the old life. The
     slot now changes hands in both stores at once; null mints a fresh one. */
  CBZ.cityWorldSet = function (w) {
    const next = (w && w.version === 2) ? w : fresh();
    if (!save(next)) return null;
    fromMirror = false;
    g.cityWorld = next;
    return next;
  };
  let storePromise = null;
  let storeWarmTimer = null;
  function scheduleStoreWarm(delay = 4000) {
    if (storePromise || storeWarmTimer) return;
    storeWarmTimer = setTimeout(function () {
      storeWarmTimer = null;
      try { CBZ.cityWorldStoreReady(); } catch (e) {}
    }, delay);
  }
  CBZ.cityWorldStoreReady = function (timeoutMs) {
    if (storeWarmTimer) { clearTimeout(storeWarmTimer); storeWarmTimer = null; }
    if (!storePromise) {
      const S = CBZ.sqlitedb;
      readingStore = typeof S?.ready === "function";
      const init = readingStore ? Promise.resolve().then(function () { return S.ready(); }).catch(function () { return null; }) : Promise.resolve(null);
      storePromise = init.then(function () {
        storeSettled = true;
        readingStore = false;
        const pending = pendingSave;
        pendingSave = null;
        if (g._cityGameOver || g._citySaveBlocked) return true;
        const primary = fromMirror && S?.isAvailable?.() && S.cachedWorld?.();
        if (primary?.version === 2) {
          if (!runBegun) g.cityWorld = null; // ensure() now chooses the latest copy
          else if (!original || (+primary.lastSaved || 0) > original.stamp ||
              ((+primary.lastSaved || 0) === original.stamp && primary.origin !== original.origin)) {
            // The bounded start wait expired and the player is already
            // moving. Never put that provisional run over a newer save.
            newerWorld = primary;
            saveDirty = false;
            CBZ.city?.note?.("Newer save found. Return to the menu to continue it.", 7);
          }
        }
        fromMirror = false;
        original = null;
        if (pending && pending === g.cityWorld && !newerWorld) save(pending);
        return true;
      });
    }
    // Title observers don't hold up Play and should see even a late result.
    if (timeoutMs === 0) return storePromise;
    const t = timeoutMs > 0 ? timeoutMs : 6000;
    return Promise.race([storePromise, new Promise(function (res) { setTimeout(function () { res(false); }, t); })]);
  };
  // Do NOT kick off SQLite WASM Worker at script parse time (saves 15-30 MB
  // before Play is tapped); initialize lazily on Play / first save / 4s after
  // entering gameplay.

  /* THE WALLET: what a character carries from one place to the next (cash,
     bank, debts, what is in his pockets, his guns). Gang City's full commit
     and The Isles' own (CBZ.cityWorldIsles below) both write it through
     here, so it is one character whichever world he is standing in. */
  // A wallet always replaces the previous loadout, including an old save
  // with no attachments. The later FPS clock reset must not strip this
  // character's parts or the origin grants that followed the wallet.
  let restoredMods = null;
  CBZ.cityGunModsRestored = function () {
    return !!(restoredMods && restoredMods === g.cityGunMods && CBZ.economyMode?.(g.mode));
  };
  function restoreParts(w) {
    CBZ.cityGunShopEndTrials?.();
    const fitted = {};
    for (const weapon of CBZ.FPS_WEAPONS || []) {
      const id = weapon.id, rec = w.cityGunMods?.[id];
      if (!rec) continue;
      for (const slot of CBZ.gunModsBench?.slots || []) {
        const part = rec[slot];
        if (typeof part === "string" && CBZ.gunModsSpec(part)?.slot === slot && CBZ.gunModsFits(part, id)) {
          (fitted[id] ||= {})[slot] = part;
        }
      }
    }
    restoredMods = g.cityGunMods = fitted;
    // Duplicates are separate physical purchases. Never merge this list
    // into the previous character's box, even on a repeated net adoption.
    g.cityGunParts = Array.isArray(w.cityGunParts)
      ? w.cityGunParts.filter(p => typeof p === "string" && CBZ.gunModsSpec?.(p)) : [];
    CBZ.gunModsDressAll?.();
    CBZ.fpsResyncAmmo?.();
  }
  function walletOut(w) {
    w.cash = g.cash || 0;
    const stake = CBZ.streetStakes?.escrow(w);
    if (stake) w.streetEscrow = stake; else delete w.streetEscrow;
    w.bank = g.cityBank || 0;
    w.debt = g.cityDebt || w.debt || 0;
    w.respect = g.respect || 0;
    w.inventory = copy(g.cityInv || {});
    // financial obligations + worn-slot bookkeeping (bank.js/pawnshop.js also
    // stamp the first two via their own collector wraps — same runtime arrays,
    // so this write is idempotent and keeps worldstate.js self-contained).
    w.cityLoans = copy(g.cityLoans || []);
    w.cityPawnTickets = copy(g.cityPawnTickets || []);
    w.cityOutfit = copy(g.cityOutfit || {});
    w.cityFenceRep = g.cityFenceRep || 0;
    const stowed = g._copStow;
    w.weapons = (stowed && stowed.inv ? stowed.inv : (CBZ.weaponInventory || [])).slice();
    w.currentWeapon = (stowed && stowed.cur) || CBZ.currentWeaponId || null;
    w.meleeWeapon = g.cityMeleeWeapon || g.cityMeleeStowed || null;   // a bat put away on the bar is still yours
    w.weapon = (CBZ.cityCurrentWeaponName && CBZ.cityCurrentWeaponName()) || w.meleeWeapon || null;
    w.cityGunMods = copy(g.cityGunMods);
    w.cityGunParts = Array.isArray(g.cityGunParts) ? g.cityGunParts.slice() : [];
    CBZ.cityGunShopExcludeTrials?.(w);
    w.wornArmor = CBZ.cityArmorSave?.() || null;
    CBZ.animalCare?.save(w);
  }
  function walletIn(w) {
    restoreParts(w);
    const restoreWeapon = w.weapon || null;
    CBZ.streetStakes?.resume(w);
    g.cash = w.cash || 0;
    g.cityBank = w.bank || 0;
    g.cityDebt = w.debt || 0;
    g.respect = w.respect || 0;
    g.cityInv = copy(w.inventory || {});
    // restore loans/tickets/worn-outfit/fence-rep on reload (cityWorldBeginRun)
    // AND MP rejoin (cityWorldAdopt) — both funnel through here. bank.js /
    // pawnshop.js ALSO rehydrate g.cityLoans / g.cityPawnTickets off a g.cityWorld
    // reference change, but doing it here removes the dependency on those modules
    // being loaded + their once-per-ledger guard firing (same restored data, so
    // the later sibling hydrate is a harmless idempotent re-copy).
    g.cityLoans = copy(w.cityLoans || []);
    g.cityPawnTickets = copy(w.cityPawnTickets || []);
    g.cityOutfit = copy(w.cityOutfit || {});
    g.cityFenceRep = w.cityFenceRep || 0;
    g.cityMeleeWeapon = w.meleeWeapon || null; g.cityMeleeStowed = null;
    const weapons = Array.isArray(w.weapons) ? w.weapons : [];
    if (weapons.length && CBZ.unlockWeapon) {
      for (let i = 0; i < weapons.length; i++) CBZ.unlockWeapon(weapons[i], { select: false });
      if (w.currentWeapon && CBZ.setCurrentWeapon) CBZ.setCurrentWeapon(w.currentWeapon);
    } else if (restoreWeapon && CBZ.cityGiveWeapon) {
      CBZ.cityGiveWeapon(restoreWeapon);     // migrate legacy single-name saves
    }
    CBZ.cityArmorLoad?.(w.wornArmor);
    CBZ.animalCare?.load(w);
  }

  function commit() {
    const trace = CBZ.playLog?.beginSave?.();
    if (!trace) return commitWorld();
    let saved = false;
    try {
      return commitWorld(ok => { saved = ok; });
    } finally { CBZ.playLog.endSave(saved); }
  }
  /* WHAT A SYSTEM REMEMBERS, in one line instead of two wraps and a hydrate of its own.
       const mine = CBZ.cityKeep("gate", save);      save() -> plain data
       each tick: const v = mine(); if (v !== undefined) load(v);      once for every world that is opened (null: it knows nothing)
     Nothing is written for a world its owner has not read yet: the first autosave of a Continue wiped what was about to be restored. */
  const KEEP = new Map();
  CBZ.cityKeep = function (key, out) {
    const k = { out: out, seen: null }; KEEP.set(key, k);
    return function () { const w = g.cityWorld; if (!w || w === k.seen) return undefined; k.seen = w; return w[key] == null ? null : copy(w[key]); };
  };
  /* THE CLOCK. Every promise, election, rent and cooldown in this save is a time on it, and a page that had been reloaded began again
     at twenty past ten on day nought: all of them were years away, or long gone. A room has the host's (src/net). */
  CBZ.cityClockIn = function () {
    const c = ensure().clock; if (!c || CBZ.net?.noSim?.()) return;
    CBZ.dayCount?.(c.day); CBZ.dayPhase?.(c.phase); CBZ.paceTime?.(c.pace);
  };
  /* WHAT THINGS WERE WORTH YESTERDAY: the dealers' prices after you flooded a corner, the house market, the car of the week, and the
     lines on every chart. Plain numbers that lived on `game` and nowhere else. */
  const BOOKS = ["cityPropMkt", "cityDrugMkt", "cityDrugDist", "cityDrugNoise", "cityDrugTip", "cityCarBiz", "cityKeyLabels", "cityLook", "cityOutfitRespected"], LINES = ["cityEconState", "cityMarket", "approvalWorld"];
  const books = CBZ.cityKeep("books", function () {
    const o = { v: 1, hist: {} }; for (const k of BOOKS) if (g[k] != null) o[k] = g[k];
    for (const k of LINES) if (due && due[k]) o.hist[k] = due[k]; else if (g[k] && g[k].hist) o.hist[k] = g[k].hist;
    return JSON.parse(JSON.stringify(o, function (k, v) { return typeof v === "number" ? +v.toFixed(4) : v; }));
  });
  let due = null;                                       // (each of them is drawn up by its own file, some a while after the first frame)
  if (CBZ.onUpdate) CBZ.onUpdate(0.4, function () {
    if (g.mode !== "city" || g.state !== "playing") return; const v = books();
    if (v !== undefined) { due = null; if (v && v.v === 1) { due = v.hist; for (const k of BOOKS) if (v[k] != null) g[k] = v[k]; } }
    if (due) for (const k in due) if (g[k] && g[k].hist) { const H = g[k].hist; for (const i in due[k]) H[i] = due[k][i]; delete due[k]; }
  });
  function commitWorld(record) {
    const w = ensure();
    if (CBZ.paceTime && CBZ.dayPhase && g.mode === "city") w.clock = { day: CBZ.dayCount(), phase: +CBZ.dayPhase().toFixed(5), pace: +CBZ.paceTime().toFixed(5) };
    KEEP.forEach(function (k, key) { if (k.seen === w) try { w[key] = k.out(); } catch (e) { console.error("[save] " + key, e); } });
    // Autosave and multiplayer collection call this inner function directly.
    // A wrapper on the public commit alone missed both paths.
    CBZ.cityContinueCapture?.(w);
    walletOut(w);
    CBZ.citySaveYachtGuests?.();
    // dialogue.js CONTACTS — people you met in person who may text/call later.
    // Records are plain JSON-safe data by that file's contract (live ped refs
    // stay in its module map, never in g.cityContacts).
    w.cityContacts = copy(g.cityContacts || []);
    // ---- property ladder (LEDGER GAP fix — see fresh()'s comment). cityHome
    // holds a LIVE lot reference (buildings/meshes) that must never be
    // JSON.stringify'd directly — realestate.js's cityHomeSerialize() gives us
    // back a small plain descriptor {tier,id,name,doorX,doorZ} instead.
    w.cityHome = (CBZ.cityHomeSerialize && CBZ.cityHomeSerialize()) || null;
    w.cityGarage = Array.isArray(g.cityGarage) ? g.cityGarage.slice() : [];
    w.cityOwnsPenthouse = !!g.cityOwnsPenthouse;
    w.cityOwnsHeli = !!g.cityOwnsHeli;
    w.cityOwnsHangar = !!g.cityOwnsHangar;
    w.cityOwnsJet = !!g.cityOwnsJet;
    // wire the dead assets.vehicles field to the real garage list (defect: it
    // used to sit empty forever — nothing wrote to it).
    w.assets = w.assets || { properties: [], businesses: [], vehicles: [], weapons: [] };
    w.assets.vehicles = w.cityGarage.slice();
    /* PHYSICAL CASH AT THE PLACES YOU OWN (city/cashstore.js): the duffels on
       the Freeport racks and in house floor safes. This one MUST ride the
       ledger or the whole point of the feature dies on reload — the bags are
       real objects with real value and the shelf they sit on is the only
       record of them. cashstore.js stamps this itself on every deposit; doing
       it here as well is what puts it in the 5 s autosave and in the
       multiplayer collector's blob (cityWorldCollect calls this function). */
    if (CBZ.cashStore && CBZ.cashStore.snapshot) {
      try { w.cashStore = CBZ.cashStore.snapshot(); } catch (e) {}
    }
    // ---- gang state. g.playerGang carries LIVE ped refs (members/boss/turf)
    // that are NOT JSON-safe (circular THREE refs would throw inside copy()
    // and abort the whole save) — snapshot only the safe identity subset.
    // g.cityMembership (patched into an NPC gang) is already plain data.
    w.playerGang = g.playerGang
      ? { id: g.playerGang.id, name: g.playerGang.name, color: g.playerGang.color, suit: g.playerGang.suit,
          founded: !!g.playerGang.founded, order: g.playerGang.order || "follow", law: g.playerGang.law || undefined }          // (law: the sheriffs he pays, playergang.js)
      : null;
    w.cityMembership = g.cityMembership ? copy(g.cityMembership) : null;
    w.playerGangId = g.playerGangId || null;
    // The organizations ledger holds country, rank and missions. w.factions
    // is the city's political reputation table, separate from this character.
    if (CBZ.factions?.serialize) w.organizations = CBZ.factions.serialize();
    if (CBZ.cityCampaignSnapshot) {
      try { w.campaign = copy(CBZ.cityCampaignSnapshot()); } catch (e) {}
    }
    w.criminalRecord.wantedPeak = Math.max(w.criminalRecord.wantedPeak || 0, g.wanted || 0);
    w.criminalRecord.heatPeak = Math.max(w.criminalRecord.heatPeak || 0, g.heat || 0);
    if (CBZ.cityIdentities && CBZ.cityIdentities.serialize) try { w.identities = CBZ.cityIdentities.serialize(); } catch (e) {}
    const ok = save(w);
    if (record) record(ok);
    return w;
  }
  CBZ.cityWorldCommit = commit;
  CBZ.cityWorldMarkDirty = function () {
    if ((saveNowMs() - lastSaveAt) >= 1500) {
      if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();
      else commit();
    } else {
      saveDirty = true;
    }
  };

  function beginLedger() {
    runBegun = true;
    scheduleStoreWarm();
    if (newerWorld) { g.cityWorld = newerWorld; newerWorld = null; }
    return ensure();
  }
  function applyToGame() {
    const w = beginLedger();
    walletIn(w);
    g.cityContacts = copy(w.cityContacts || []);
    // ---- property ladder + gang identity (LEDGER GAP fix). Restoring these
    // here covers the MP-adopt path and any future caller of applyToGame()
    // directly; the NORMAL single-player run path additionally relies on
    // realestate.js's cityRealEstateReset() and the cityPlayerGangReset()
    // wrap below re-reading g.cityWorld — mode.js's reset() calls those
    // AFTER cityWorldBeginRun (this function) and unconditionally zeroes
    // these same fields for "a fresh run", so setting them here ALONE would
    // get silently clobbered a few lines later. Both restore paths read the
    // SAME w object, so they always agree.
    g.cityGarage = Array.isArray(w.cityGarage) ? w.cityGarage.slice() : [];
    g.cityOwnsPenthouse = !!w.cityOwnsPenthouse;
    g.cityOwnsHeli = !!w.cityOwnsHeli;
    g.cityOwnsHangar = !!w.cityOwnsHangar;
    g.cityOwnsJet = !!w.cityOwnsJet;
    if (w.cityHome && CBZ.cityHomeRestore) { try { CBZ.cityHomeRestore(w.cityHome); } catch (e) {} }
    g.playerGang = w.playerGang ? copy(w.playerGang) : null;
    g.cityMembership = w.cityMembership ? copy(w.cityMembership) : null;
    g.playerGangId = w.playerGangId || null;
    if (CBZ.factions?.apply) {
      CBZ.factions.reset();
      if (w.organizations) CBZ.factions.apply(w.organizations);
    }
    if (w.campaign && CBZ.cityCampaignRestore) {
      try { CBZ.cityCampaignRestore(copy(w.campaign)); } catch (e) {}
    } else if (w.campaign) {
      // campaign.js loads later in the classic-script graph; hold the plain
      // checkpoint where it can adopt it once its APIs mount.
      g.cityCampaignPending = copy(w.campaign);
    }
    // wardrobe (cityFit/cityWornOutfit) + a body/portrait redress: outfits.js
    // owns this state's shape (composite items, painted specials, drip) —
    // delegate the actual restore + redraw to it so there's one source of
    // truth. Synchronous (not "next tick") so a freshly-loaded corner
    // portrait never flashes the default white-tee before catching up.
    if (CBZ.cityWardrobeHydrate) { try { CBZ.cityWardrobeHydrate(); } catch (e) {} }
    g.cityTransport = w.transport;
    g.cityPolitics = w.politics;
    g.cityFactions = w.factions;
    if (w.identities && CBZ.cityIdentities && CBZ.cityIdentities.apply) try { CBZ.cityIdentities.apply(w.identities); } catch (e) {}
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return w;
  }
  CBZ.cityWorldBeginRun = applyToGame;

  /* THE ISLES ON THE SAME LEDGER. The archipelago is the same character in
     another place, so it saves to this one slot (sqlite + the localStorage
     mirror, the permadeath block, New Life's wipe) and never a second store.
     It does NOT run commit(): the wraps on commit stamp Gang City's live
     systems (the home lot, walls, regimes...), which are not standing on the
     islands, and would write their absence over the city's save. The Isles
     write the wallet and their own slice, nothing else. */
  CBZ.cityWorldIsles = {
    read: function () { const w = ensure(); return w.isles ? copy(w.isles) : null; },
    begin: function () {
      const w = beginLedger();
      walletIn(w);
      if (CBZ.cityWardrobeHydrate) { try { CBZ.cityWardrobeHydrate(); } catch (e) {} }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return w.isles ? copy(w.isles) : null;
    },
    commit: function (slice) {
      if (g._cityGameOver || g._citySaveBlocked) return false;
      const w = ensure();
      walletOut(w);
      if (CBZ.cityWardrobeStamp) { try { CBZ.cityWardrobeStamp(); } catch (e) {} }
      w.isles = slice || null;
      save(w);
      return true;
    },
  };

  CBZ.cityWorldReset = function () {
    g.cityWorld = fresh();
    applyToGame();
    commit();
  };

  // ---- shared collectors: the multiplayer persistence client (src/net/
  //      netpersist.js) composes/applies the SAME ledger truth the local
  //      save uses — one collector, two destinations (localStorage / server).
  CBZ.cityWorldCollect = function () { return commit(); };
  CBZ.cityWorldAdopt = function (w) {
    if (!w || w.version !== 2) return false;
    g.cityWorld = w;
    applyToGame();
    save(w);
    return true;
  };

  function addLog(w, type, label) {
    w.activityLog.unshift({ type, label, t: now() });
    if (w.activityLog.length > LOG_MAX) w.activityLog.length = LOG_MAX;
  }

  function addRecord(rec, win, profit) {
    rec.starts++;
    if (win) rec.wins++; else rec.losses++;
    rec.profit += profit || 0;
  }

  function addFaction(w, key, n) {
    if (!key || !n) return;
    if (w.factions[key] == null) w.factions[key] = 0;
    w.factions[key] = clamp(w.factions[key] + n, -100, 100);
  }

  function cashDelta(n) {
    if (!n) return;
    if (g.mode === "city" && CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n);
    else g.cash = Math.max(0, (g.cash || 0) + n);
  }

  function applyCommon(w, type, data, opts) {
    data = data || {}; opts = opts || {};
    if (data.cash) cashDelta(data.cash);
    if (data.bank) { g.cityBank = Math.max(0, (g.cityBank || 0) + data.bank); w.bank = g.cityBank; }
    if (data.debt) { w.debt = Math.max(0, (w.debt || 0) + data.debt); g.cityDebt = w.debt; }
    if (data.respect && CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(data.respect);
    if (data.panic) w.world.panic = clamp((w.world.panic || 0) + data.panic, 0, 100);
    if (data.damage) w.world.damage = Math.max(0, (w.world.damage || 0) + data.damage);
    if (data.fire) w.world.fires = Math.max(0, (w.world.fires || 0) + data.fire);
    if (data.flood) w.world.floods = Math.max(0, (w.world.floods || 0) + data.flood);
    if (data.emergency) w.world.emergency = clamp((w.world.emergency || 0) + data.emergency, 0, 100);
    if (data.confidence) w.economy.confidence = clamp((w.economy.confidence || 100) + data.confidence, 0, 100);
    if (data.repairDebt) w.economy.repairDebt = Math.max(0, (w.economy.repairDebt || 0) + data.repairDebt);
    if (data.political) w.reputation.political = clamp((w.reputation.political || 0) + data.political, -100, 100);
    if (data.hitman) w.reputation.hitman = clamp((w.reputation.hitman || 0) + data.hitman, -100, 100);
    if (data.driver) w.reputation.driver = clamp((w.reputation.driver || 0) + data.driver, -100, 100);
    if (data.fighter) w.reputation.fighter = clamp((w.reputation.fighter || 0) + data.fighter, -100, 100);
    if (data.faction) addFaction(w, data.faction, data.factionDelta || 0);
    if (data.factions) for (const k in data.factions) addFaction(w, k, data.factions[k]);
    if (data.crimeHeat && !opts.noWanted && g.mode === "city" && CBZ.cityCrime) {
      CBZ.cityCrime(data.crimeHeat, { instant: !!data.instant, x: data.x, z: data.z, type: data.crimeType || type });
    }
  }

  // WHO ELSE HEARS IT. The ledger is the city's one event bus; anything that
  // reports on the world (city/newsroom.js's news channel) subscribes here
  // instead of wrapping cityEvent. Listeners never throw into a caller.
  const eventSubs = [];
  CBZ.onCityEvent = function (fn) {
    if (typeof fn !== "function") return function () {};
    eventSubs.push(fn);
    return function () { const i = eventSubs.indexOf(fn); if (i >= 0) eventSubs.splice(i, 1); };
  };

  CBZ.cityEvent = function (type, data, opts) {
    const w = ensure();
    data = data || {}; opts = opts || {};
    const t = CBZ.now || 0;
    if (opts.throttle && lastEmit[type] && t - lastEmit[type] < opts.throttle) return w;
    lastEmit[type] = t;

    applyCommon(w, type, data, opts);

    if (type === "race-finish") {
      const kind = data.race || "street";
      const rec = w.records.races[kind] || (w.records.races[kind] = blankRaceRecord());
      addRecord(rec, !!data.win, data.profit || 0);
      // Old saves acquire these fields lazily. Place is durable career truth;
      // the live HUD/result table remains the presentation owner.
      if (data.podium || (!data.dnf && data.place > 0 && data.place <= 3)) rec.podiums = (rec.podiums || 0) + 1;
      if (!data.dnf && data.place > 0) rec.bestPlace = !rec.bestPlace ? data.place : Math.min(rec.bestPlace, data.place);
      if (data.illegal) w.criminalRecord.charges.unshift("illegal racing");
      addLog(w, type, (data.win ? "Won " : "Lost ") + kind + " race");
    } else if (type === "race-title") {
      const kind = data.race || "legal";
      const rec = w.records.races[kind] || (w.records.races[kind] = blankRaceRecord());
      rec.titles = (rec.titles || 0) + 1;
      rec.profit = (rec.profit || 0) + (data.profit || 0);
      addLog(w, type, "Won " + (data.title || kind + " title"));
    } else if (type === "fight-result") {
      const kind = data.fight || "boxing";
      addRecord(w.records.fights[kind] || (w.records.fights[kind] = blankRecord()), !!data.win, data.profit || 0);
      addLog(w, type, (data.win ? "Won " : "Lost ") + kind + " fight");
    } else if (type === "bet") {
      w.records.betting.staked += data.stake || 0;
      w.records.betting.profit += data.profit || 0;
      if ((data.profit || 0) >= 0) w.records.betting.wins++; else w.records.betting.losses++;
      addLog(w, type, (data.profit || 0) >= 0 ? "Bet won" : "Bet lost");
    } else if (type === "casino") {
      w.records.casino.profit += data.profit || 0;
      if ((data.profit || 0) >= 0) w.records.casino.wins++; else w.records.casino.losses++;
      w.records.casino.vip = Math.max(w.records.casino.vip || 0, Math.floor(Math.abs(w.records.casino.profit) / 1000));
      addLog(w, type, (data.profit || 0) >= 0 ? "Casino win" : "Casino loss");
    } else if (type === "transport") {
      w.transport.rides++; w.transport.fares += data.fare || 0; w.transport.access = Math.min(100, (w.transport.access || 0) + 3);
      if (data.pass) w.transport.pass = true;
      addLog(w, type, data.label || "Used public transport");
    } else if (type === "transport-delay") {
      w.transport.delays = Math.max(0, (w.transport.delays || 0) + (data.delay || 1));
      addLog(w, type, "Transit delay");
    } else if (type === "hitman-contract") {
      w.records.hitman.contracts++;
      if (data.highValue) w.records.hitman.highValue++;
      addLog(w, type, data.label || "Contract accepted");
    } else if (type === "hitman-complete" || type === "assassination") {
      w.records.hitman.completed++;
      w.records.hitman.heat += data.heat || 0;
      if (type === "assassination") {
        w.politics.scandal = clamp((w.politics.scandal || 0) + 18, 0, 100);
        w.politics.emergencyPowers = clamp((w.politics.emergencyPowers || 0) + 10, 0, 100);
      }
      addLog(w, type, data.label || "Contract completed");
    } else if (type === "politics") {
      w.politics.support = clamp((w.politics.support || 0) + (data.support || 0), -100, 100);
      w.politics.corruption = clamp((w.politics.corruption || 0) + (data.corruption || 0), 0, 100);
      w.politics.scandal = clamp((w.politics.scandal || 0) + (data.scandal || 0), 0, 100);
      addLog(w, type, data.label || "Political move");
    } else if (type === "counterterror" || type === "terror-threat") {
      addFaction(w, "extremists", type === "counterterror" ? -8 : 8);
      addFaction(w, "police", type === "counterterror" ? 5 : -3);
      w.politics.emergencyPowers = clamp((w.politics.emergencyPowers || 0) + (type === "terror-threat" ? 8 : 2), 0, 100);
      addLog(w, type, type === "counterterror" ? "Counterterror response" : "Extremist threat");
    } else if (type === "war" || type === "explosion" || type === "disaster") {
      w.world.emergency = clamp((w.world.emergency || 0) + 12, 0, 100);
      w.economy.confidence = clamp((w.economy.confidence || 100) - 5, 0, 100);
      addLog(w, type, data.label || "City emergency");
    } else if (type === "crime") {
      if (data.crime) w.criminalRecord.charges.unshift(data.crime);
      if (w.criminalRecord.charges.length > 20) w.criminalRecord.charges.length = 20;
    } else if (type === "crime-reported") {
      w.criminalRecord.wantedPeak = Math.max(w.criminalRecord.wantedPeak || 0, data.wantedPeak || g.wanted || 0);
      w.criminalRecord.heatPeak = Math.max(w.criminalRecord.heatPeak || 0, g.heat || data.severity || 0);
    } else if (type === "arrest") {
      w.criminalRecord.arrests++;
      w.jailHistory.busts++;
      addFaction(w, "police", data.peaceful ? 1 : -3);
      addLog(w, type, "Arrested and sent to jail");
    } else if (type === "jail-escape") {
      w.jailHistory.escapes++;
      // additive lifetime escape tally on the rap sheet (an older v2 ledger may
      // predate this field — guard the NaN). Mirrors jailHistory.escapes; lives on
      // criminalRecord so the record reads as a single "escaped N times" stat.
      w.criminalRecord.escapes = (w.criminalRecord.escapes || 0) + 1;
      addFaction(w, "police", -5);
      addLog(w, type, "Escaped jail");
    } else if (type === "crash" || type === "bullet-impact") {
      if (data.damage) w.economy.repairDebt = Math.max(0, (w.economy.repairDebt || 0) + Math.round(data.damage * 8));
    }

    w.cash = g.cash || w.cash || 0;
    w.bank = g.cityBank || w.bank || 0;
    w.debt = g.cityDebt || w.debt || 0;
    w.respect = g.respect || w.respect || 0;
    if (!opts.silent && CBZ.city && CBZ.city.note && data.message) CBZ.city.note(data.message, 2.2);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (HOT_SAVE_EVENTS[type] && (saveNowMs() - lastSaveAt) < 1500) {
      saveDirty = true;
    } else {
      save(w);
    }
    for (let i = 0; i < eventSubs.length; i++) { try { eventSubs[i](type, data, opts); } catch (e) {} }
    return w;
  };

  CBZ.cityWorldSummary = function () {
    const w = ensure();
    // Only surface ACTIONABLE state on the always-on HUD — debt you owe. The raw
    // panic/emergency/transit/scandal meters were HUD clutter (panic lingers maxed
    // for minutes); they live in the world/politics screens, not the corner readout.
    if ((w.debt || 0) > 0) return "debt $" + Math.round(w.debt);
    return "";
  };

  // ---- gang-state re-hydrate wrap (LEDGER GAP fix, cont'd) ----------------
  // playergang.js's CBZ.cityPlayerGangReset() unconditionally nulls
  // g.playerGang/g.cityMembership/g.playerGangId every run (called from
  // careers.js's cityCareersReset(), which mode.js's reset() runs LAST of
  // all the per-run resets — after cityWorldBeginRun already re-pointed
  // g.cityWorld at the right character). We don't own playergang.js, so we
  // wrap its exported reset function the same way origins.js already wraps
  // ours (the established pattern here): let the real reset run first (it
  // nulls everything), then restore this character's own safe-subset state
  // off the CURRENT g.cityWorld. Installed lazily/idempotently from a tick
  // because playergang.js may load before OR after this file.
  let _gangResetWrapped = false;
  function ensureGangResetWrap() {
    if (_gangResetWrapped) return;
    const prev = CBZ.cityPlayerGangReset;
    if (typeof prev !== "function") return;   // playergang.js not loaded yet — retry next tick
    _gangResetWrapped = true;
    CBZ.cityPlayerGangReset = function () {
      const r = prev.apply(this, arguments);
      try {
        const w = ensure();
        if (w.playerGang) g.playerGang = copy(w.playerGang);
        if (w.cityMembership) g.cityMembership = copy(w.cityMembership);
        if (w.playerGangId) g.playerGangId = w.playerGangId;
      } catch (e) {}
      return r;
    };
  }

  CBZ.onUpdate(32.4, function (dt) {
    if (g.mode !== "city" || g._citySaveBlocked) return;
    ensureGangResetWrap();
    const w = ensure();
    w.world.panic = Math.max(0, (w.world.panic || 0) - dt * 0.18);
    w.world.emergency = Math.max(0, (w.world.emergency || 0) - dt * 0.05);
    w.transport.delays = Math.max(0, (w.transport.delays || 0) - dt * 0.03);
    w.economy.confidence = clamp((w.economy.confidence || 100) + dt * 0.02, 0, 100);
    saveT += dt;
    if (saveT > 5 || (saveDirty && saveT >= 1.5 && (saveNowMs() - lastSaveAt) >= 1500)) { saveT = 0; saveDirty = false; commit(); }
  });
  // A walk need not have raised any event since the last autosave. Commit
  // the live character (including the wardrobe and other module snapshots)
  // synchronously while the browser will still accept a localStorage write.
  CBZ.cityContinueSave = function () {
    if (!runBegun || newerWorld || g.mode !== "city" || (g.state !== "playing" && g.state !== "paused") ||
        !g.cityWorld?.originPlayed || g._cityGameOver || g._citySaveBlocked ||
        !CBZ.player || CBZ.player.dead || CBZ.player.hp <= 0 || g.busted) return false;
    CBZ.cityWorldCommit();
    return true;
  };
  if (typeof window !== "undefined" && window.addEventListener) {
    let hiddenSaved = false;
    function flush() {
      if (g._cityGameOver || g._citySaveBlocked) return;
      if (!hiddenSaved && CBZ.cityContinueSave()) hiddenSaved = true;
      else if (saveDirty && g.cityWorld) save(g.cityWorld);
    }
    // Either order is possible. Avoid a second full snapshot on the same
    // suspension, including a return through the back-forward cache.
    window.addEventListener("pagehide", flush);
    window.addEventListener("pageshow", function () { hiddenSaved = false; });
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) flush(); else hiddenSaved = false;
      });
    }
  }
})();
