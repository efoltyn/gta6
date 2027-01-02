/* ============================================================
   systems/fpsmode.js - FIRST-PERSON MODE.

   The armory now unlocks a compact shooter loadout instead of one
   flat debug pistol: a sidearm, pump shotgun, and carbine with distinct
   magazines, reserve ammo, recoil, spread, fire cadence, tracers,
   impact puffs, shell ejection, reload behavior, and viewmodel motion.

   BULLETS MARK THE WORLD BY CALIBER (owner's rule: a gun that exists
   must AFFECT buildings and cars). Every impact is threaded with the
   firing weapon's round weight: 7.62/12g visibly chew concrete (bigger
   bursts, dust, the odd knocked-off chunk, deeper thuds), punch car
   panels (real engine damage + crumple + a panel shudder + paint chips
   in the car's own coat) and blow out glass at ANY range — while a 9mm
   stays light and only breaks panes up close. Persistent pooled pock
   decals (gunfx.js CBZ.bulletHole) keep the evidence on walls AND on
   the cars you sprayed — the aftermath of a firefight is half its drama.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  if (CBZ.weaponPhysics && CBZ.weaponPhysics.adopt) CBZ.weaponPhysics.adopt("fps-death");

  const SENS = (CBZ.TUNE && CBZ.TUNE.sens) || 0.0024;
  const MELEE = 1.9;
  const BODY_R = 0.60;

  // ---- DETERMINISM (owner rule): every roll in this file — shot spread,
  // recoil jitter, casing tumble, the death-drop toss — goes through this
  // seeded LCG instead of Math.random(). Combat outcome (where a bullet
  // actually lands) used to be the one place in fpsmode.js that broke the
  // project's seeded-RNG contract; fixed here for all of it, cosmetic rolls
  // included (a death-drop toss isn't decision-critical, but a stray
  // Math.random() left in a file this central is exactly the kind of thing
  // that quietly reintroduces non-determinism later).
  let _s = 77345;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  const WEAPONS = (CBZ.FPS_WEAPONS && CBZ.FPS_WEAPONS.length) ? CBZ.FPS_WEAPONS : [{
    key: "sidearm", label: "9MM SIDEARM", short: "9MM",
    mag: 15, reserve: 75, reload: 1.15, interval: 0.16, range: 78,
    damage: 38, headMult: 2.65, dropStart: 42, minDamage: 0.58,
    spread: 0.010, bodyRadius: 0.48, headRadius: 0.28,
    recoil: 0.23, maxRecoil: 0.62, climb: 0.026, sideKick: 0.018,
    shake: 0.28, heat: 45, knock: 1.35, flash: 0.38,
    sfx: "shoot_pistol", tracer: 0.018, auto: false,
  }];

  const fps = CBZ.fps = {
    active: false,
    fp: 0.0,
    weapon: 0,
    ammo: WEAPONS[0].mag,
    mag: WEAPONS[0].mag,
    reserve: WEAPONS[0].reserve,
    reloading: 0,
    rounds: WEAPONS.map((w) => w.mag),
    reserves: WEAPONS.map((w) => w.reserve),
    rocketAmmoType: "standard",
  };

  // One transition record is shared with holsterprops.js. Gameplay changes
  // weapon state immediately; the record lets the first-person view dip the
  // old gun briefly and lets the third-person body carry that same gun all the
  // way to its physical back/hip mount instead of teleporting it there.
  let weaponTransitionSeq = 0;
  let fpSwapT = 0, fpSwapDur = 0.34, fpSwapFrom = null, fpSwapTo = null, fpSwapP = 1;
  const FP_RISE = 0.18;   // s: the gun rising into the frame as the eye arrives
  let fpRiseT = 0;
  function markWeaponTransition(from, to, reason) {
    if (from === to) return;
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    const rec = CBZ.weaponTransition = {
      seq: ++weaponTransitionSeq,
      from: from || null,
      to: to || null,
      reason: reason || "switch",
      mode: CBZ.game && CBZ.game.mode,
      at: now,
    };
    fpSwapT = fpSwapDur;
    fpSwapFrom = rec.from;
    fpSwapTo = rec.to;
    fpSwapP = 0;
    try {
      document.dispatchEvent(new CustomEvent("cbz-weapon-transition", { detail: rec }));
    } catch (_) {}
  }
  CBZ.weaponTransitionState = function () { return CBZ.weaponTransition || null; };
  CBZ.fpsHolsterVisualState = function () {
    return {
      active: fpSwapT > 0 && !!fpSwapFrom && !fpSwapTo,
      from: fpSwapFrom,
      to: fpSwapTo,
      progress: fpSwapP,
    };
  };

  // ---- reusable math temporaries ----
  const eye = new THREE.Vector3();
  // The view, aim query and close-wall probe must start at the same eye.
  function eyeHeight(p) {
    return CBZ.playerEyeHeight ? CBZ.playerEyeHeight() : p.prone ? 0.55 : p.crouch ? 1.18 : 1.65;
  }
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  const aimUp = new THREE.Vector3();
  // hoisted hit/preview scratch to avoid per-frame reticle allocations
  const _ahAimRes = { actor: null, crowdRow: null, occupant: false, dist: 0, head: false, point: new THREE.Vector3() };
  const _shotCam = {
    res: { actor: null, crowdRow: null, occupant: false, seat: null, car: null, carInside: false, normal: null, wall: false, wallHit: null, lightAir: null, civilAircraft: null, aircraft: false, corpse: null, part: null, dist: 0, head: false, point: new THREE.Vector3(), carGlass: null },
    ah: { actor: null, crowdRow: null, occupant: false, dist: 0, head: false, point: new THREE.Vector3() },
    cp: { corpse: null, dist: 0, head: false, part: null, point: new THREE.Vector3() },
    point: new THREE.Vector3(),
    carGlass: [],
  };
  const _shotMuz = {
    res: { actor: null, crowdRow: null, occupant: false, seat: null, car: null, carInside: false, normal: null, wall: false, wallHit: null, lightAir: null, civilAircraft: null, aircraft: false, corpse: null, part: null, dist: 0, head: false, point: new THREE.Vector3(), carGlass: null },
    ah: { actor: null, crowdRow: null, occupant: false, dist: 0, head: false, point: new THREE.Vector3() },
    cp: { corpse: null, dist: 0, head: false, part: null, point: new THREE.Vector3() },
    point: new THREE.Vector3(),
    carGlass: [],
  };
  let _aimCacheStamp = -1, _aimCacheWeapon = -1, _aimCacheRange = -1, _aimCacheArmed = false, _aimCacheMode = "", _aimCacheShoulder = false, _aimCacheYaw = NaN, _aimCachePitch = NaN, _aimCacheHit = null;
  let _aimCacheCx = NaN, _aimCacheCy = NaN, _aimCacheCz = NaN, _aimCacheFx = 0, _aimCacheFy = 0, _aimCacheFz = 0, _aimCacheReuses = 0, _aimCacheLastStamp = -1;
  const shotDir = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const tmpMuzzle = new THREE.Vector3();
  const hitPoint = new THREE.Vector3();
  const preKickAim = new THREE.Vector3();
  const sightPoint = new THREE.Vector3();
  const _shotOriginVec = new THREE.Vector3();
  const _shotFwdVec = new THREE.Vector3();
  const reticleOrigin = new THREE.Vector3();
  const reticleDir = new THREE.Vector3();
  const reticlePoint = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const ray = new THREE.Raycaster();
  const wallQ = new THREE.Quaternion();   // rocket impacts: raycast face normal → world

  function weaponIdOf(i) { return WEAPONS[i] && (WEAPONS[i].id || WEAPONS[i].key); }
  // effective magazine size for weapon slot i — a bought Extended/Drum mag
  // (city/gunmods.js) bumps the base capacity. One helper so syncAmmo, reload,
  // finishReloadStep and resetWeapons all agree on the true mag size.
  function magOf(i) {
    const w = WEAPONS[i]; if (!w) return 0;
    return (CBZ.gunModsMag) ? CBZ.gunModsMag(weaponIdOf(i), w.mag) : w.mag;
  }
  function weaponIndex(id) {
    for (let i = 0; i < WEAPONS.length; i++) if (weaponIdOf(i) === id || WEAPONS[i].key === id) return i;
    return -1;
  }
  function hasWeaponIndex(i) {
    const id = weaponIdOf(i);
    if (!id || (WEAPONS[i].cityOnly && CBZ.game.mode !== "city")) return false;
    if (CBZ.hasWeapon && CBZ.hasWeapon(id)) return true;
    return !!(!WEAPONS[i].cityOnly && CBZ.econ && CBZ.econ.hasItem("Gun") && (!CBZ.weaponInventory || CBZ.weaponInventory.length === 0));
  }
  function availableIndices() {
    const out = [];
    for (let i = 0; i < WEAPONS.length; i++) if (hasWeaponIndex(i)) out.push(i);
    return out;
  }
  function normalizeWeapon() {
    if (CBZ.currentWeaponId) {
      const idx = weaponIndex(CBZ.currentWeaponId);
      if (idx >= 0 && hasWeaponIndex(idx)) fps.weapon = idx;
    }
    if (hasWeaponIndex(fps.weapon)) return;
    const av = availableIndices();
    if (av.length) {
      fps.weapon = av[0];
      CBZ.currentWeaponId = weaponIdOf(fps.weapon);
    }
  }
  function weapon() { normalizeWeapon(); return WEAPONS[fps.weapon] || WEAPONS[0]; }
  const DEFAULT_ROCKET_SPEC = Object.freeze({ id: "guided", label: "GUIDED", homing: true, lockRange: 280, lockConeDeg: 22, turnRate: 2.8, speed: 92 });
  function rocketAmmoSpec(w, id) {
    const modes = w && w.ammoTypes;
    if (!modes || !modes.length) return w && w.explosive ? DEFAULT_ROCKET_SPEC : null;
    id = id || fps.rocketAmmoType;
    for (let i = 0; i < modes.length; i++) if (modes[i].id === id) return modes[i];
    return modes[0];
  }
  function setRocketAmmoType(id) {
    const w = weapon(), spec = rocketAmmoSpec(w, id);
    if (!w.explosive || !spec) return false;
    fps.rocketAmmoType = spec.id;
    if (typeof document !== "undefined" && typeof CustomEvent !== "undefined") {
      document.dispatchEvent(new CustomEvent("cbz-rocket-ammo", { detail: { id: spec.id, label: spec.label || spec.id } }));
    }
    setAmmoHud();
    return true;
  }
  function cycleRocketAmmoType() {
    const w = weapon(), modes = w.ammoTypes;
    if (!w.explosive || !modes || modes.length < 2) return false;
    let idx = 0;
    for (let i = 0; i < modes.length; i++) if (modes[i].id === fps.rocketAmmoType) { idx = i; break; }
    return setRocketAmmoType(modes[(idx + 1) % modes.length].id);
  }
  CBZ.fpsRocketAmmoType = function () { return fps.rocketAmmoType; };
  CBZ.fpsSetRocketAmmoType = setRocketAmmoType;
  CBZ.fpsCycleRocketAmmoType = cycleRocketAmmoType;
  // HOLSTER / FISTS. City keeps its de-escalation flag; Prison Escape gets the
  // same gate because key 1 is a permanent empty-hands slot. Ownership and the
  // selected gun remain intact while armed() returns false, so drawing it again
  // is a reversible physical action rather than deleting/re-adding inventory.
  /* NO GUNPLAY: the island games (survival, the shark sim) give the pointer
     to the grapple and the mount. The archipelago is an island world where
     money is real (CBZ.economyMode): a gun bought there is a gun you shoot. */
  // Gang City and the islands: the street's people, its police and its law
  function econWorld() { return !!(CBZ.economyMode && CBZ.economyMode()); }
  function noGunplay(m) {
    m = m || (CBZ.game && CBZ.game.mode);
    if (!(CBZ.islandModeOn && CBZ.islandModeOn(m))) return false;
    return !(CBZ.economyMode && CBZ.economyMode(m));
  }
  // money is real (CBZ.economyMode: Gang City and the islands): one holster
  function econHands(m) { m = m || CBZ.game.mode; return CBZ.economyMode ? CBZ.economyMode(m) : m === "city"; }
  function holstered() {
    if (econHands()) return !!CBZ.game.cityHolstered;
    if (CBZ.game.mode === "escape") return !!CBZ.game.prisonHolstered;
    return false;
  }
  CBZ.playerHolster = function (on) {
    const mode = CBZ.game.mode;
    if (!econHands(mode) && mode !== "escape") return false;
    const old = armed() ? CBZ.currentWeaponId : null;
    const key = mode === "escape" ? "prisonHolstered" : "cityHolstered";
    CBZ.game[key] = (on === undefined) ? !CBZ.game[key] : !!on;
    const next = armed() ? CBZ.currentWeaponId : null;
    if (old !== next) markWeaponTransition(old, next, next ? "draw" : "holster");
    setAmmoHud();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  };
  CBZ.cityHolster = function (on) {
    if (!econHands()) return false;
    return CBZ.playerHolster(on);
  };
  /* CUFFED: THE HANDS ARE BEHIND YOUR BACK (CBZ.arrest.playerCuffed, the
     one question). Nothing is in them, so nothing is drawn: armed() reads
     false (no fire, no swap, no aim, no carried gun on the body in third
     person), and the whole first-person viewmodel goes (no fists, no arms,
     no gun, no reticle). Ownership and the selected gun are untouched, so
     taking the cuffs off hands everything straight back. */
  function cuffedHands() {
    const C = CBZ.cuffedPlayer;
    if (C && C.on) return C.on();
    const pc = CBZ.playerChar;
    return !!(pc && pc.cuffed);
  }
  function armed() {
    if (holstered()) return false;
    if (cuffedHands()) return false;   // holstered = read as unarmed (fists show; city also de-escalates)
    return availableIndices().length > 0 && !(econHands() && CBZ.game.cityMeleeWeapon);
  }
  CBZ.fpsArmed = armed;   // systems/helditems.js: a drawn gun puts the held charge/frag away
  // ---- YOU ARE THE ANIMAL: NO HANDS ------------------------------------
  // Owner, on shark sim: "our first person is still a person mounted on shark,
  // which is a cool angle but human ARMS occasionally show lol." They did:
  // first person with nothing equipped draws the FIST viewmodel (see
  // `fists.visible = !armed()` in the per-frame pass), and nothing in this file
  // knew the player was a passenger on a bull shark rather than a man standing
  // on a street — so a pair of swaying human forearms drifted into the eye of
  // the shark, worst on the auto-bite punch-in and for a frame after every
  // evolution re-mounts the ride.
  //
  // AQUATIC mounts only, and deliberately so. Riding a shark/dolphin, the ride
  // owns the trigger outright (city/wildlife_tame.js cityMountedAnimalAttack
  // returns true and fireControl hands the whole input over), the mouth is the
  // weapon, and the camera sits on the animal's back looking down its nose:
  // there is nothing a hand could be doing. A LAND pet is the opposite case —
  // that trigger call returns false, you really can fire a gun from the saddle,
  // and hiding the gun you are shooting would be a new bug. So: on a fish, no
  // viewmodel; on a horse, unchanged.
  //
  // WHY THE FLAG IS SAFE TO READ HERE: the ride republishes `_aquaticMount`
  // every frame from its own tick at onAlways 49.8 — i.e. immediately BEFORE
  // this file's onAlways 52 — and shark_sim's evolution dismounts and re-mounts
  // inside a single synchronous call, so there is no frame in which this reads
  // stale-false and lets the hands through.
  function aquaticRide() {
    const p = CBZ.player;
    return !!(p && p._aquaticMount);
  }
  /* THE WINDOW IS A FIRING POSITION (city/view.js CAR_FP_LEAN). This file
     bows out of every car — shoot(), the viewmodel, the mouse — because the
     car owns the camera. When the seated first-person eye is out of the
     window with a firearm in hand, that one seat behaves like first person:
     the viewmodel shows in the game camera (it is a camera child, so the
     car's own eye carries it), the trigger works, and the aim is the lens.
     carGunEligible() is the wider gate for the mouse: seated in car FP with
     a gun, so that HOLDING aim is what puts you out of the window. */
  function carGun() {
    return !!(CBZ.carLeanActive && CBZ.carLeanActive() && armed() && CBZ.player && CBZ.player.driving);
  }
  function carGunEligible() {
    return !!(CBZ.carFpActive && CBZ.carFpActive() && armed() && CBZ.player && CBZ.player.driving && !CBZ.player._aircraft);
  }
  CBZ.fpsCarGun = carGun;
  /* A TORCH HAS NO GUNSIGHT (owner: "the flashlight should not have a
     crosshair anymore"). A lit flashlight with no gun drawn is what is in
     your hand, and its beam already shows where it points. With a gun drawn
     the torch rides the off hand or the rail and the reticle is the gun's. */
  function torchInHand() {
    const F = CBZ.playerFlashlight;
    return !!(F && F.on && F.on() && !armed());
  }
  function shoulderActive() {
    const p = CBZ.player;
    // The shoulder owner is strictly an alive, on-foot third-person state.
    // Previously it stayed true in cars/aircraft and after death, leaving the
    // crosshair/context-menu capture and aim pose active while another controller
    // owned the player. Downstream one-off guards hid some symptoms, not the state.
    return !fps.active && !!p && !p.dead && !p.driving && armed() && CBZ.game.state === "playing";
  }
  // ---- TP PRESENT SIGNAL (owner: "TP camera moves too much / arms always up") --
  // The twitchy armed camera tier and the raised aim pose used to key off merely
  // OWNING an un-holstered gun (shoulderActive), and the default city loadout
  // hands you one at spawn — so the player lived permanently in the aim stance.
  // "Presenting" is the actual intent signal: scoping (RMB/ADS), holding the
  // trigger, or a short post-shot linger while the recoil settles. Merely-armed
  // now reads as the relaxed carry (camera AND pose).
  if (CBZ.CONFIG.CITY_TP_ADS_CAMERA == null) CBZ.CONFIG.CITY_TP_ADS_CAMERA = true;
  if (CBZ.CONFIG.CITY_TP_LOWREADY == null) CBZ.CONFIG.CITY_TP_LOWREADY = true;
  const PRESENT_LINGER = 0.9;   // s after the last shot before the gun lowers
  function presenting() {
    if (!shoulderActive()) return false;
    return aimHeld || triggerHeld || sinceShot < PRESENT_LINGER;
  }
  // Camera-side hook (systems/camera.js): gates the tight armed tier — yaw
  // snap, tight position/look damps, pitch-follow, close collision floor —
  // on presenting instead of merely-armed. Framing (DIST/SIDE/FOV/HEIGHT) is
  // already flat for merely-armed by design and is not touched by this. With
  // CITY_TP_ADS_CAMERA=false it reverts to the old merely-armed gate exactly.
  CBZ.tpPresenting = function () {
    if (CBZ.CONFIG.CITY_TP_ADS_CAMERA === false) return shoulderActive();
    return presenting();
  };
  function maxHpOf(a) { return (a.kind === "guard" || a.kind === "warden") ? 140 : 100; }

  // ---- CALIBER: how hard each round MARKS the world -----------------------
  // One scalar per weapon threaded into every surface impact: burst size,
  // debris, decal diameter, thud depth, car damage, glass reach. WHY: buying
  // the AK has to SHOW — the street it shot up must read differently from a
  // street a 9mm shot up, or the price tag bought nothing visible.
  const CAL = {
    sniper: 1.9, ak47: 1.6, shotgun: 1.5, lmg: 1.35, deagle: 1.3,
    carbine: 1.2, revolver: 1.15, smg: 0.85, sidearm: 0.8, uzi: 0.7, taser: 0.25,
  };
  function caliber(w) { return CAL[w.key] != null ? CAL[w.key] : (w.damage >= 30 ? 1.2 : 0.8); }
  // rifle-class rounds keep their authority at range (full-distance glass
  // breaks, deep marks); pocket calibers shed energy fast.
  function heavyRound(w) { return caliber(w) >= 1.0; }
  const GLASS_PISTOL_REACH = 28;   // a 9mm/SMG slug only breaks a pane this close

  // per-weapon impact THUD (reused opts object — no per-shot allocation; far
  // must be re-cleared because audio.js sets it on the object for far hits)
  const thudSfxOpts = { pitch: 1, volume: 1, dist: null, far: false };
  function surfaceThud(name, cal, dist) {
    if (!CBZ.sfx) return;
    thudSfxOpts.pitch = Math.max(0.6, 1.18 - cal * 0.3) * (0.95 + rng() * 0.1);  // heavier round = deeper smack
    thudSfxOpts.volume = 0.35 + cal * 0.4;
    thudSfxOpts.dist = dist;
    thudSfxOpts.far = false;
    CBZ.sfx(name, thudSfxOpts);
  }

  function syncAmmo() {
    fps.ammo = fps.rounds[fps.weapon];
    fps.mag = magOf(fps.weapon);
    fps.reserve = fps.reserves[fps.weapon];
  }

  function resetWeapons() {
    if (econHands()) CBZ.game.cityHolstered = false;   // a fresh run / respawn is never holstered (PROG also zeroes it)
    if (CBZ.game.mode === "escape") CBZ.game.prisonHolstered = false;
    fps.weapon = CBZ.currentWeaponId ? Math.max(0, weaponIndex(CBZ.currentWeaponId)) : 0;
    normalizeWeapon();
    fps.rounds = WEAPONS.map((w, i) => magOf(i));
    fps.reserves = WEAPONS.map((w) => w.reserve);
    fps.reloading = 0;
    fps.rocketAmmoType = "standard";
    shotCD = 0;
    dryCD = 0;
    triggerHeld = false;
    recoil = 0; recoilSide = 0; bloom = 0; recoilHold = 0;
    recoilPitch = 0; recoilYaw = 0; shotsInBurst = 0; sinceShot = 99;
    fpsHipFov = 0;
    fpSwapT = 0; fpSwapP = 1; fpSwapFrom = fpSwapTo = null;
    hitMarkerT = 0;
    if (hitMarker && hitMarker.wrap) hitMarker.wrap.style.display = "none";
    syncAmmo();
    setAmmoHud();
  }

  function forward(out) {
    const y = CBZ.cam.yaw, p = fps.fp, cp = Math.cos(p);
    out.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp);
    return out;
  }

  // (in the cabin of an aeroplane that climbs or turns, up is the cabin's: city/island_airport.js)
  function inCabin(v, about) { return CBZ.cabinTilt ? CBZ.cabinTilt(v, about) : v; }

  function buildBasis(dir) {
    right.crossVectors(dir, UP);
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
    else right.normalize();
    aimUp.crossVectors(right, dir).normalize();
  }

  function spreadDir(base, cone, out) {
    buildBasis(base);
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * cone;
    out.copy(base)
      .addScaledVector(right, Math.cos(a) * r)
      .addScaledVector(aimUp, Math.sin(a) * r)
      .normalize();
    return out;
  }

  // ---- viewmodel ----
  const vm = new THREE.Group();
  vm.visible = false;
  CBZ.camera.add(vm);

  const gun = new THREE.Group();
  // index === weapon slot; a slot's two models exist once it is drawn (or the
  // idle builder below got to it): a hole until then (forEach skips holes)
  // WHAT A WRIST CAN DO (wristOf, far below, explains the decomposition). It
  // lives here because fitOffHand reads it while the gun models are BUILT, at
  // load: declared after that loop it was a use-before-define that killed this
  // whole file on startup (no first person at all).
  const WRIST_LIM = { ext: 60 * Math.PI / 180, flex: 60 * Math.PI / 180, uln: 38 * Math.PI / 180, rad: 20 * Math.PI / 180 };
  /* THE HANDS ARE THE BODY'S SIZE. Every gun hand was closed at one life-size
     hand whatever body held it, so a woman's first-person hands were a man's.
     handKNow() is the player body's own hand against that standard hand
     (fphands bodyHandK: 1 for the average man, about 0.87 for the average
     woman). A hand mesh scaled by it carries userData.handK, so the arm that
     grows out of it still takes the gun's own units per metre
     (worldScaleInVm). Declared here: fitOffHand reads it while the models are
     built, at load. */
  function handKNow() {
    const H = CBZ.fpHands;
    return H && H.bodyHandK ? H.bodyHandK() : 1;
  }
  const weaponModels = new Array(WEAPONS.length);
  const carriedGun = new THREE.Group();
  const carriedModels = new Array(WEAPONS.length);
  // skin and sleeves in first person show their authored colour, like the
  // body's own (the look curve, world/materials.js)
  const lookMat = CBZ.lookMat || function (m) { return m; };
  const mat = {
    dark: new THREE.MeshLambertMaterial({ color: 0x161a20 }),
    black: new THREE.MeshLambertMaterial({ color: 0x080a0c }),
    bore: new THREE.MeshLambertMaterial({ color: 0x010203 }),
    steel: new THREE.MeshLambertMaterial({ color: 0x48515c }),
    worn: new THREE.MeshLambertMaterial({ color: 0x747f8c }),
    tan: new THREE.MeshLambertMaterial({ color: 0x8b6a42 }),
    polymer: new THREE.MeshLambertMaterial({ color: 0x232a24 }),
    brass: new THREE.MeshLambertMaterial({ color: 0xd6a33b, emissive: 0x2b1600, emissiveIntensity: 0.2 }),
    redShell: new THREE.MeshLambertMaterial({ color: 0x9d2523, emissive: 0x210000, emissiveIntensity: 0.12 }),
    skin: lookMat(new THREE.MeshLambertMaterial({ color: 0xe8c4b4, transparent: true })),   // hands with no body behind them (fphands.js wearBody)
  };

  function box(parent, sx, sy, sz, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m);
    return m;
  }

  function cyl(parent, r, len, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m);
    return m;
  }

  const appearanceCtx = { THREE, box, cyl, mat };
  function fallbackAppearance() {
    const g = new THREE.Group();
    box(g, 0.14, 0.10, 0.48, mat.steel, 0, 0.03, -0.28);
    box(g, 0.12, 0.22, 0.12, mat.dark, 0, -0.15, -0.04, -0.25);
    g.userData.muzzle = new THREE.Vector3(0, 0.05, -0.58);
    return g;
  }

  // (bare: without your hand on it, for a body that has its own)
  const bareCtx = { THREE, box, cyl, mat: Object.create(mat, { skin: { value: null } }) };
  function buildWeaponModel(w, bare) {
    const builder = CBZ.weaponAppearance && CBZ.weaponAppearance[w.appearanceFactory || w.key];
    return builder ? builder(bare ? bareCtx : appearanceCtx) : fallbackAppearance();
  }

  /* THE OFF HAND, IN FIRST PERSON — GRASPED onto the part it really holds.
     Each gun names that part in userData.grips.hold (weapons/appearances/*):
       guard  a handguard / pump / fore-end: a prism along the bore. The palm
              cups UNDER it, the fingers close up the far side until they
              touch, the thumb runs forward along the near side, the hand
              yawed so the wrist sits back and left (where the forearm comes
              from). On a pump gun the hand is a child of the pump and racks it.
       vgrip  a vertical foregrip (RPG, grenade launcher): wrapped like a
              pistol grip, back of the hand to the left.
       (none, on a two-hand pistol) the modern thumbs-forward hold: the palm
              fills the left panel, the fingers close round the FIRING fingers
              (the grip plus their thickness), the thumb points forward along
              the frame under the firing thumb.
     The old version closed a fixed-size table pose round a guessed centre,
     so on the M4 the off hand gripped air in front of the handguard and on
     the pistols it floated below the fist. The arm is solved per frame
     (poseFpArms). A melee weapon gets its fist here too. */
  const FPH = CBZ.fpHands || null;
  const _ofA = new THREE.Vector3(), _ofB = new THREE.Vector3(), _ofC = new THREE.Vector3();
  const FORE_REAL = 0.265;                  // forearm, wrist to elbow, real metres (ARM_BODY[1])
  /* THE FIRING FOREARM GOES ROUND THE GUN, NOT THROUGH IT. Its natural line
     was the straight wrist, and on a rifle's raked pistol grip that points
     straight back down the gun's centre plane: on the M4 the forearm ran
     right under — and 2.4 cm into — the stock, on the shotgun 4 cm into it,
     the RPG's tube and the LMG's butt the same. A real firing forearm leaves
     the grip back, down and OUT to its own side (the elbow is out beside the
     body, the stock in the shoulder pocket). So once per gun, at build, the
     natural line is the nearest direction to the straight wrist whose whole
     forearm (a third of the way up, to the elbow, at its real girth) clears
     every drawn part of the gun — measured against the parts' boxes in
     model space — preferring out to the side over down. */
  function gunPartBoxes(model) {
    const out = [], M = new THREE.Matrix4();
    const skip = (o) => { for (let p = o; p && p !== model; p = p.parent) if (/^fp_hand/.test(p.name)) return true; return false; };
    model.traverse((o) => {
      if (!o.isMesh || !o.geometry || skip(o)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      M.identity();
      for (let p = o; p && p !== model; p = p.parent) { p.updateMatrix(); M.premultiply(p.matrix); }
      out.push(o.geometry.boundingBox.clone().applyMatrix4(M));
    });
    return out;
  }
  // a man's forearm, wrist (u 0) to elbow (1): how thick, metres
  const foreR = (u) => 0.0336 + 0.0124 * Math.sin(Math.min(1, u / 0.72) * Math.PI / 2) - Math.max(0, u - 0.72) * 0.02;
  function clearFiringFore(model, fire) {
    const boxes = gunPartBoxes(model);
    // the wrist and the hand's frame in model space, and the hand's model units per metre
    const W = new THREE.Vector3(), hq = new THREE.Quaternion();
    let kM = 1;
    for (let p = fire; p && p !== model; p = p.parent) { p.updateMatrix(); W.applyMatrix4(p.matrix); hq.premultiply(p.quaternion); kM *= p.scale.x; }
    kM /= fire.userData.handK || 1;                 // the forearm is the arm's size, not the hand's
    const L = (FPH.bodyArmLens ? FPH.bodyArmLens(1)[1] : FORE_REAL) * kM, margin = 0.004 * kM;
    const base = new THREE.Vector3(0, 0, 1).applyQuaternion(hq);
    const side = new THREE.Vector3(1, 0, 0), down = new THREE.Vector3(0, -1, 0);
    const d = new THREE.Vector3(), p = new THREE.Vector3();
    const clearance = (dir) => {
      let worst = Infinity;
      for (let u = 0.3; u <= 1.0001; u += 0.1) {
        const r = foreR(u) * kM;
        p.copy(W).addScaledVector(dir, L * u);
        for (let i = 0; i < boxes.length; i++) worst = Math.min(worst, boxes[i].distanceToPoint(p) - r);
      }
      return worst;
    };
    if (clearance(base) >= margin) return;          // a pistol: the straight wrist is already clear
    let best = null, bestCost = Infinity, most = null, mostC = -Infinity;
    for (let tx = 0; tx <= 1.2001; tx += 0.05) {
      for (let ty = -0.3; ty <= 1.0001; ty += 0.05) {
        d.copy(base).addScaledVector(side, tx).addScaledVector(down, ty).normalize();
        if (d.angleTo(base) > 0.9) continue;        // a wrist bends only so far off its line
        const cost = tx + 2 * Math.abs(ty);
        if (cost >= bestCost) continue;
        const c = clearance(d);
        if (c >= margin) { bestCost = cost; best = d.clone(); }
        else if (c > mostC) { mostC = c; most = d.clone(); }
      }
    }
    const dir = best || most;
    if (dir) fire.userData.foreLocal = dir.applyQuaternion(hq.invert());
  }
  function fitOffHand(model, w) {
    if (!FPH || !mat.skin) return;
    // (a refit for another body: the off hands of the last fit go first)
    for (const key of ["fpSupport", "fpReloadHand"]) {
      const old = model.userData[key];
      if (old && old.parent) old.parent.remove(old);
      model.userData[key] = null;
    }
    const hk = handKNow();
    model.userData.fpHandK = hk;
    model.userData.fpHip = null;
    let fire = null;
    model.traverse((o) => { if (!fire && o.userData && o.userData.fpGripHand) fire = o; });
    if (!fire && w && w.melee) {
      // a shank / blade: a hammer fist round the wrap, thumb toward the point,
      // knuckles up and to the left, forearm leaving to the lower right
      fire = FPH.attachGrip(model, {
        side: 1, pose: "grip", scale: 1.6,
        center: _ofC.set(0, 0.004, 0.06),
        axis: _ofA.set(0, 0.1, -1), dorsal: _ofB.set(-0.84, -0.5, 0.1),
      }, mat.skin);
      fire.userData.fpGripHand = true;
      fire.userData.foreLocal = new THREE.Vector3(0, 0, 1);
    }
    model.userData.fpFire = fire;
    // the firing hand, closed on the finished gun: this body's hand on a gun at its own scale (its anchors' k)
    const grip = fire && fire.parent && fire.parent.userData.fireGrip;
    if (grip) {
      let ps = 1;
      for (let p = fire.parent; p && p !== model; p = p.parent) ps *= p.scale.x || 1;
      FPH.closeHand(fire, FPH.fireGraspSpec(grip, (model.userData.unitsPerMetre || 2) / ps * hk, FPH.solidsOf(model, fire.parent)));
      fire.userData.handK = hk;
      fire.userData.foreLocal = new THREE.Vector3(0, 0, 1);              // a straight wrist
      clearFiringFore(model, fire);
    }
    // the firing hand's hold, for a bolt it leaves to work (fpReloadHands)
    if (fire) { fire.userData.basePos = fire.position.clone(); fire.userData.baseQ = fire.quaternion.clone(); fire.userData.pose0 = fire.userData.pose; }
    const solids = FPH.solidsOf(model, model);
    const gr = model.userData.grips, hold = gr && gr.hold;
    const fg = fire && fire.userData.grasp;
    if (!gr || !gr.support || !fg || hold === null) {
      model.userData.fpSupport = null;
      // a one-handed gun still reloads with the other hand (the taser's cartridge)
      if (gr && fg && gr.mag && !(w && w.melee)) model.userData.fpReloadHand = reloadOnlyHand(model, fg, fire);
      return;
    }
    // the off hand is the same size as the firing hand, in MODEL units; the
    // grip itself is fphands' recipe (supportGraspSpec), the one a body uses
    // in third person too
    const k = fg.k * (fire.parent && fire.parent !== model ? fire.parent.scale.x : 1);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const spec = FPH.supportGraspSpec(hold, k, fg);
    if (!spec) { model.userData.fpSupport = null; return; }
    // the forearm's own line, wrist -> elbow: down, back, out to the left (armSolve keeps near it)
    const foreDir = spec.kind === "guard" ? V(-0.55, -0.62, 0.56) : spec.kind === "vgrip" ? V(-0.45, -0.55, 0.70) : V(-0.55, -0.38, 0.74);
    // the support thumb rests on whatever of the gun it meets: a handguard's
    // on the receiver or barrel nut beside it, a pistol cup's forward along
    // the frame under the firing thumb
    spec.solids = solids;
    // on a pump gun the hand rides the pump (it racks with it)
    const holder = (model.userData.pump && model.userData.pump.parent === model) ? model.userData.pump : model;
    const hand = FPH.graspHand(null, spec, mat.skin);
    hand.userData.handK = hk;
    if (holder !== model) hand.position.sub(holder.position);
    holder.add(hand);
    // the forearm's natural line, in the hand's own frame (so it rides every rack, dip and kick)
    hand.userData.foreLocal = foreDir.normalize().applyQuaternion(hand.quaternion.clone().invert());
    // the thumbs-forward support wrist is cammed forward and locked: it gives 40 degrees ulnar
    if (spec.kind === "cup") hand.userData.wristLim = Object.assign({}, WRIST_LIM, { uln: 40 * Math.PI / 180 });
    hand.userData.pose0 = hand.userData.pose;
    hand.userData.baseQ = hand.quaternion.clone();
    hand.userData.basePos = hand.position.clone();
    model.userData.fpSupport = hand;
  }
  /* A one-handed gun's off hand exists only for its reload: hidden, parked at
     the pouch, the same size as the firing hand, palm toward the gun's left
     flank (poseFpArms shows it while fps.reloading runs). */
  function reloadOnlyHand(model, fg, fire) {
    const k = fg.k * (fire.parent && fire.parent !== model ? fire.parent.scale.x : 1);
    const h = FPH.makeHand(-1, "relaxed", mat.skin);
    h.scale.setScalar(k);
    h.userData.handK = fire.userData.handK || 1;
    h.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    h.visible = false;
    model.add(h);
    h.userData.reloadOnly = true;
    h.userData.basePos = h.position.clone();
    h.userData.baseQ = h.quaternion.clone();
    h.userData.pose0 = "relaxed";
    h.userData.foreLocal = new THREE.Vector3(0, 0, 1);
    return h;
  }

  /* EVERY GUN IS BUILT WHEN IT IS FIRST NEEDED, NOT AT PARSE. All fourteen
     slots used to be built twice (viewmodel + carried) while index.html
     parsed: ~0.8 s of script evaluation before the title, on every page,
     for guns most runs never draw. A slot is built the moment it becomes
     the current weapon (fps.weapon's setter below), and the rest are built
     one per idle slice once a run is playing (with their shaders queued), so
     the first draw of any gun is still free. Same models, same order of
     construction per gun. */
  function ensureWeaponModel(i) {
    if (!(i >= 0 && i < WEAPONS.length) || weaponModels[i]) return weaponModels[i] || null;
    const w = WEAPONS[i];
    const viewModel = buildWeaponModel(w);
    if (!viewModel.userData.muzzle) viewModel.userData.muzzle = new THREE.Vector3(0, 0.05, -0.58);  // every gun MUST have a barrel tip (else tracers fall back to the head)
    viewModel.visible = i === curSlot;
    viewModel.scale.setScalar(1.28);
    fitOffHand(viewModel, w);
    vmDrawFlags(viewModel);
    weaponModels[i] = viewModel;
    gun.add(viewModel);

    const carried = buildWeaponModel(w, true);
    if (!carried.userData.muzzle) carried.userData.muzzle = new THREE.Vector3(0, 0.05, -0.58);
    carried.visible = i === curSlot;
    // REAL-DIMENSION SIZING (weapons/weapon-scale.js): same law as every
    // other world display of a gun — real researched length × class READ.
    // The legacy 1.45 (screenshot-tuned so the gun didn't vanish into the
    // blocky hand) stays as the module-absent fallback.
    carried.scale.setScalar((CBZ.weaponHeldScale && CBZ.weaponHeldScale(w.id)) || 1.45);
    carriedModels[i] = carried;
    carriedGun.add(carried);
    // city gun mods (city/gunmods.js) dress what exists when the city starts;
    // a gun built after that is dressed as it is born
    if (CBZ.game && (CBZ.economyMode ? CBZ.economyMode(CBZ.game.mode) : CBZ.game.mode === "city") && CBZ.gunModsDress) { try { CBZ.gunModsDress(i); } catch (e) { console.error("[gunmods dress]", e); } }
    if (CBZ.sights && CBZ.sights.prepare) { try { CBZ.sights.prepare(viewModel, w); } catch (e) { console.error("[sights prepare]", e); } }
    return viewModel;
  }
  // how every part of a viewmodel draws (the gun and the hands on it)
  function vmDrawFlags(viewModel) {
    viewModel.traverse((obj) => {
      // Group order precedes mesh order in Three. All held meshes must
      // sort between the camera's close-lens sentinels (998 and 1e7).
      obj.frustumCulled = false;
      if (obj.name === "_scopeLens" || obj.name === "_scopeShade" || obj.name === "_dotGlass") return;
      obj.renderOrder = obj.isGroup ? 0 : 1000;
      if (obj.material) {
        // REAL depth WITHIN the gun (USER-FILMED: with depthTest off, the
        // gun's parts drew over each other in arbitrary order — the pistol
        // read as detached, half-transparent pieces up close, while the same
        // model looked perfect in an NPC's hand). The gun still never clips
        // into walls: a sentinel mesh below clears the depth buffer right
        // before the viewmodel draws, so it always paints over the world.
        obj.material.depthTest = true;
        obj.material.depthWrite = true;
        // transparent:true moves the gun into the TRANSPARENT render queue
        // (renderOrder still wins the sort there). The depth-clear sentinel
        // must fire AFTER the world's glass — when it lived in the opaque
        // queue, every transparent pane in the city depth-tested against a
        // wiped buffer and bled through solid buildings (user-filmed).
        obj.material.transparent = true;
      }
    });
  }
  // the body changed since this gun's hands were closed: close them again at its size
  function refitHands(model) {
    const i = weaponModels.indexOf(model);
    fitOffHand(model, i >= 0 ? WEAPONS[i] : null);
    vmDrawFlags(model);
  }
  CBZ.fpsRefitHands = refitHands;
  let curSlot = fps.weapon | 0;
  Object.defineProperty(fps, "weapon", {
    enumerable: true, configurable: true,
    get: function () { return curSlot; },
    set: function (v) { curSlot = v; if (!weaponModels[v]) ensureWeaponModel(v); },
  });
  ensureWeaponModel(0);                      // the default slot (and holsterprops' carried-gun parent)
  ensureWeaponModel(curSlot);
  /* THE GUNS YOU HAVE, IN IDLE TIME (config.js CBZ.afterBoot): one slot per
     idle slice once a run is playing, each slot's programs queued
     (core/fxwarm.js), so the first draw of a gun you can draw is free. Only
     the guns you HAVE: every slot of the arsenal (two models each, the
     viewmodel's two grasp hands) was built at the start of every run, ~10 MB
     on the phone for guns the player did not own. A gun you pick up later is
     built in the next idle slice after you have it (the 1 s sweep below), and
     one equipped before that is built by the slot setter, as before. */
  function prebuildOwned() {
    for (let i = 0; i < WEAPONS.length; i++) {
      if (weaponModels[i] || !hasWeaponIndex(i)) continue;
      ensureWeaponModel(i);
      if (CBZ.shaderQueue) { CBZ.shaderQueue(gun); CBZ.shaderQueue(carriedGun); }
      return true;                                  // one per slice
    }
    return false;
  }
  if (CBZ.afterBoot) CBZ.afterBoot(function () {
    let t = 0, busy = false;
    const idle = typeof requestIdleCallback === "function" ? function (f) { requestIdleCallback(f, { timeout: 2000 }); } : function (f) { setTimeout(f, 0); };
    CBZ.onAlways(97.5, function (dt) {
      if ((t += dt) < 1 || busy) return;
      t = 0; busy = true;
      idle(function () { busy = false; try { prebuildOwned(); } catch (e) { console.error("[fps prebuild]", e); } });
    });
    prebuildOwned();
  });
  // (the first gun he draws: core/fxwarm.js draws one of each kind of its parts behind the loading card)
  (CBZ.drawBehindCard || (CBZ.drawBehindCard = [])).push(function () {
    if (FPH) [handR, handL].forEach(FPH.wearBody);
    // (his own sleeves with it: an arm has nothing on it until it is posed once)
    if (FPH) [armR, armL].forEach(function (a, i) { FPH.poseArm(a, new THREE.Vector3(0, 0, -0.4), new THREE.Vector3(i ? -0.1 : 0.1, -0.1, -0.2), new THREE.Vector3(i ? -0.2 : 0.2, -0.2, 0), new THREE.Quaternion(), HAND_K); });
    weaponModels.forEach(function (m, i) { if (m && hasWeaponIndex(i) && CBZ.sights && CBZ.sights.fpReady) CBZ.sights.fpReady(m, WEAPONS[i]); });
    const L = [vm, carriedGun], S = CBZ.warmStandIn;
    // (and of the kinds that guns he has not got yet are made of)
    if (CBZ.sights && CBZ.sights.fpKinds) L.push.apply(L, CBZ.sights.fpKinds());
    if (S) for (const side of [0, 2]) for (const M of [THREE.MeshPhongMaterial, THREE.MeshLambertMaterial]) { const o = S(new M({ color: 0x888888, side: side, transparent: true }), "nu"); o.renderOrder = 1000; L.push(o); }
    return L;
  });
  carriedGun.position.set(0.02, 0.02, 0.03);
  // Local orientation so the barrel lies along the socket -Y (down the forearm):
  // rotation.x ≈ -π/2 (no Math.PI on Y). Paired with animChar's -1.571 arm
  // baseline (character.js) this points the muzzle HORIZONTAL-FORWARD at the
  // crosshair instead of double-rotating it skyward.
  carriedGun.rotation.set(-1.571, 0, 0);
  carriedGun.visible = false;
  // world barrel-lock scratch (no per-frame allocation)
  const _blGunPos = new THREE.Vector3(), _blDir = new THREE.Vector3(), _blTarget = new THREE.Vector3();
  const _blZero = new THREE.Vector3(0, 0, 0), _blUp = new THREE.Vector3(0, 1, 0);
  const _blMat = new THREE.Matrix4();
  const _blWorldQ = new THREE.Quaternion(), _blParentQ = new THREE.Quaternion();
  function attachCarriedGun() {
    const ch = CBZ.playerChar;
    const socket = ch && ch.sockets && (ch.sockets.thirdPersonWeapon || ch.sockets.weapon);
    if (socket && carriedGun.parent !== socket) socket.add(carriedGun);
    else if (!socket && ch && ch.body && carriedGun.parent !== ch.body) ch.body.add(carriedGun);
  }
  attachCarriedGun();

  // the flash at the active barrel tip: burning gas, systems/gunfx.js's own picture of it (CBZ.gunFlashTex, set as it fires)
  // A taser has a tight blue-white cartridge snap, not burning propellant.
  // Keep a separate map so tinting the shared orange firearm texture cannot
  // turn its yellow/red pixels into a muddy pseudo-electric flash.
  const taserFlashTex = (function () {
    const c = document.createElement("canvas"); c.width = c.height = 48;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(24, 24, 1, 24, 24, 23);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.28, "rgba(165,235,255,.96)");
    g.addColorStop(0.66, "rgba(50,155,255,.46)");
    g.addColorStop(1, "rgba(20,70,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 48, 48);
    return new THREE.CanvasTexture(c);
  })();
  const muzzle = new THREE.Sprite(new THREE.SpriteMaterial({
    map: taserFlashTex, transparent: true, depthTest: false, blending: THREE.AdditiveBlending,
  }));
  muzzle.visible = false;
  gun.add(muzzle);

  /* UNARMED FIRST PERSON — TWO HANDS THAT FIGHT, ON TWO REAL ARMS.
     A relaxed right hand when nothing is happening; both fists up in a guard
     the moment a man squares up to you, you swing, or you take one; each
     punch kind has its own arc, timed to the SAME envelope the third-person
     rig uses so the fist is at full reach on the frame combat.js bills the
     hit; a landed hit jolts the fist back; a hit taken tucks the guard.

     WHY THE ARMS USED TO CROSS. Each fist was a Group whose forearm box was a
     RIGID CHILD of the fist, so the forearm could only ever point where the
     fist's hand-typed Euler pointed it — and the guard table yawed both fists
     INWARD (ry -0.50 right, +0.55 left). Both 0.28 m forearm tails therefore
     converged on the midline (x +0.03 and -0.04) and the two 0.16 m boxes
     overlapped into an X at the bottom of the frame. The hook was worse: it
     ended the right fist at x -0.12, inside the left guard at -0.16, so the
     right forearm went straight through the left one.

     Now the tables say only WHERE THE WRIST IS (vm space), how the fist is
     rolled about the forearm and how the wrist bends. The arm is SOLVED:
     systems/fphands.js two-bone IK from a fixed shoulder to that wrist with
     the elbow pole DOWN and OUT on its own side. A fist may cross the
     midline (a hook ends in front of the chin); an elbow never does, so the
     forearms cannot pass through each other. tools/fp-hands-check.mjs
     asserts it for every pose. */
  const fists = new THREE.Group();
  // roll: positive turns the thumb up (either hand); bend: + = back of the hand up
  const HAND_REST = { x: 0.26, y: -0.26, z: 0.04, roll: 0.95, bend: -0.20 };
  const LEFT_DOWN = { x: -0.30, y: -0.60, z: 0.10, roll: 0.95, bend: -0.20 };
  // vm sits 0.66 m out; a guard wrist at +0.20 is 0.46 m from the eye — INSIDE
  // an opponent's face (0.55-0.70 m at fist range), or his head hides your hands
  // vm space: the root sits 0.30 m under the eye, so chin height is y ≈ +0.15
  const GUARD_R = { x: 0.17, y: 0.10, z: 0.20, roll: 1.15, bend: 0.10 };
  const GUARD_L = { x: -0.19, y: 0.09, z: 0.15, roll: 1.15, bend: 0.10 };
  const HAND_K = 1.9;                 // FP hand size (the viewmodel world is ~2x real)
  const handR = FPH ? FPH.makeHand(1, "relaxed", mat.skin) : new THREE.Group();
  const handL = FPH ? FPH.makeHand(-1, "fist", mat.skin) : new THREE.Group();
  handR.scale.setScalar(HAND_K); handL.scale.setScalar(HAND_K);
  handL.visible = false;
  fists.add(handR, handL);
  // the two arms: shared by the fists AND the gun (one pair of arms, whatever you hold)
  const fpArms = new THREE.Group();
  fpArms.name = "fp_arms";
  const armR = FPH ? FPH.makeArm(mat.skin, 1) : new THREE.Group();
  const armL = FPH ? FPH.makeArm(mat.skin, -1) : new THREE.Group();
  armR.userData.order = armL.userData.order = 1000;
  fpArms.add(armR, armL);
  vm.add(gun, fists, fpArms);
  [handR, handL].forEach((h) => { h.renderOrder = 1000; h.frustumCulled = false; });
  // the gun's own hands (firing + support) ride the same flags via the gun traverse
  // DEPTH-CLEAR SENTINEL: a degenerate, invisible triangle that renders just
  // before the viewmodel (renderOrder 999 < 1000, opaque queue) and wipes the
  // depth buffer — the world is already drawn, so the gun then depth-tests
  // only against ITSELF: correct part-on-part occlusion, zero wall clipping.
  (function () {
    const dcGeo = new THREE.BufferGeometry();
    dcGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const dcMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, transparent: true });
    const dc = new THREE.Mesh(dcGeo, dcMat);
    dc.frustumCulled = false;
    dc.renderOrder = 999;
    dc.onBeforeRender = function (renderer) { renderer.clearDepth(); };
    vm.add(dc);
  })();
  vm.position.set(0.36, -0.34, -0.72);

  let recoil = 0, recoilSide = 0, vmPunch = 0, bobPhase = 0, muzzleT = 0, muzzleMax = 0.04, pumpT = 0;
  // seconds since a BOLT gun's shot: its bolt is worked by the firing hand
  // (published as CBZ.fpsBoltCycle 0..1; systems/gunhands.js CBZ.gunReload)
  let boltT = -1;
  const BOLT_DELAY = 0.12, BOLT_DUR = 0.85;
  let punchT = 0;
  // BLOOM: an extra spread term (radians) that GROWS while moving + auto-firing
  // and TIGHTENS back toward the weapon's base cone when you stand still. This
  // is the "fire discipline" reward — tap or hold still for laser shots, run-
  // and-gun and the cone opens up. recoilHold delays recoil recovery slightly
  // for a snappier kick-then-settle (instead of an instant rubber-band).
  let bloom = 0, recoilHold = 0;
  // View-return debt. A shot kicks the actual first/third-person aim, then a
  // damped spring returns most (not all) of that impulse. There is no hidden
  // bullet-only recoil channel: what moves on screen is what moves the shot.
  let recoilPitch = 0, recoilYaw = 0;
  // systems/sights.js's per-frame inputs (one reused record, no allocation)
  const adsOpts = { aim: false, dt: 0, recoil: 0, recoilSide: 0, punch: 0, reload: false, swap: false, bobX: 0, bobY: 0 };
  let shotsInBurst = 0;                    // pattern position; reset by a fire gap
  let sinceShot = 99;                      // s since last shot — drives the burst reset
  // deterministic L/R yaw weave (signed fractions of basePitch): straight up for
  // the first few, then a learnable side-to-side sway. Scaled per weapon by
  // w.yawWeave. This is the PATTERN (skill expression), not random bloom.
  const YAW_PATTERN = [0, 0.10, 0.20, 0.15, -0.10, -0.25, -0.15, 0.20, 0.35, 0.30, 0.10, -0.20, -0.30, -0.10, 0.25];
  // ramp curve: first ~3 shots controllable (1.0), then climb to rampMax over
  // shots 3..12, clamped thereafter — sustained auto fire kicks harder.
  function rampCurve(n, rampMax) {
    if (n < 3) return 1.0;
    if (n >= 12) return rampMax;
    return 1.0 + (rampMax - 1.0) * ((n - 3) / 9);
  }
  // ADS multiplier: holding RMB (CBZ.isADS) softens recoil ~0.55x. Applies in
  // ALL modes (strict feel improvement); RMB is already wired (aimHeld).
  function adsRecoilMul() { return aimHeld ? 0.55 : 1; }

  /* ============================================================ STANCE
     THE BODY IS PART OF THE WEAPON, and until now the gun did not know it was
     attached to one. systems/physics.js has owned a real three-state stance
     machine for months — press C/Ctrl to crouch, press again mid-sprint to
     slide, double-press to go prone — and it publishes `player.crouch` /
     `player.prone` on the record this file reads every frame. The ONLY thing
     in this file that ever asked was bipodActive(), for one weapon. So going
     prone with a rifle changed your silhouette, your eye height and your
     walking speed and did not change a single round's flight.

     Three scalars, read by every accuracy path below, and one shared reader so
     lockon.js's optic sway and the warlord's AI ask the same question:

       SWAY_STANCE   the body's own hold wobble, in RADIANS. These are real
                     marksmanship figures, not feel numbers: an unsupported
                     standing hold on a service rifle wanders about 4 mrad
                     (~13.7 MOA, roughly a 1.2 m circle at 300 m), kneeling
                     /crouched about 2, and prone or bipod-supported about 1.
                     Through a magnified optic that wobble LOOKS mag times
                     bigger, which is the whole reason a 10x scope is hard to
                     hold — so nothing multiplies it by mag a second time.
       STANCE_SPREAD the cone multiplier. A braced body puts rounds closer
                     together; that is the same physical fact as the sway.
       STANCE_RECOIL how much of the kick the body eats. Prone is the deepest
                     brace there is short of a bipod (which still outranks it).

     Movement speed and eye height are NOT set here: physics.js already owns
     both in the city, and warlord/gunplay.js owns both on the desert page.
     One stance, two bodies, no third copy of what crouching means. */
  const SWAY_STANCE = { stand: 0.0040, crouch: 0.0022, prone: 0.0010 };
  const STANCE_SPREAD = { stand: 1.0, crouch: 0.72, prone: 0.52 };
  const STANCE_RECOIL = { stand: 1.0, crouch: 0.80, prone: 0.58 };
  function stanceOf() {
    const p = CBZ.player;
    if (!p) return "stand";
    if (p.prone) return "prone";
    if (p.crouch) return "crouch";
    return "stand";
  }
  // PUBLIC, because three other files need the same answer and none of them
  // should re-derive it off two booleans: lockon.js scales optic sway by it,
  // warlord/gunplay.js drives it, and a probe prints it.
  CBZ.playerStance = stanceOf;
  // the body's hold wobble right now, in radians — stance x the sight picture
  // the equipped weapon presents (a pistol at arm's length is worse than the
  // same body behind a shouldered carbine). A deployed bipod is the floor.
  CBZ.playerSwayRad = function (w) {
    w = w || (armed() ? weapon() : null);
    let base = SWAY_STANCE[stanceOf()] || SWAY_STANCE.stand;
    if (bipodActive(w)) base = Math.min(base, SWAY_STANCE.prone) * 0.6;
    const o = (w && CBZ.gunModsScopeOf && CBZ.gunModsScopeOf(w.id)) || (CBZ.weaponOptic ? CBZ.weaponOptic(w) : null);
    return base * ((o && o.swayMul) || 1);
  };
  // The M249's authored legs are a real support, not decoration.  Crouch,
  // shoulder the gun, and stop on a solid surface to load the receiver into the
  // bipod: recoil, yaw and cone tighten hard.  Moving/airborne/swimming breaks
  // the support immediately; no hidden toggle or fourth-wall prompt.
  //
  // TWO CORRECTIONS (2026-08-03, owner: "guns like the light machine gun that
  // have a bipod"):
  // (a) THE TEST IS THE HARDWARE, NOT THE NAME. `w.key === "lmg"` meant the
  //     day a second belt-fed gun or a bipod'd sniper ships, this branch — and
  //     every consumer of it (recoil, cone, reticle, and now the third-person
  //     rest pose) — silently excludes it. weapon-data.js declares `bipod:true`
  //     and appearances/lmg.js draws the legs; both read the same fact.
  // (b) PRONE IS THE BIPOD'S OWN STANCE. A crouched shooter has to WORK for
  //     the brace (shoulder it, hold still); a prone one has already put the
  //     legs on the deck — the gun is physically resting on them, which is
  //     exactly what entities/character.js now draws. Requiring ADS on top of
  //     that would mean the body shows a deployed gun the ballistics refuse to
  //     believe in. Flag WEAPON_BIPOD_PRONE reverts just that half.
  if (CBZ.CONFIG.WEAPON_BIPOD_PRONE == null) CBZ.CONFIG.WEAPON_BIPOD_PRONE = true;
  function hasBipod(w) { return !!(w && (w.bipod || w.key === "lmg")); }
  function bipodActive(w) {
    const p = CBZ.player;
    if (!hasBipod(w) || !p || p.grounded === false || p._swim) return false;
    if (Math.abs(p.speed || 0) >= 0.8) return false;
    if (p.prone) return CBZ.CONFIG.WEAPON_BIPOD_PRONE !== false;
    return !!(aimHeld && p.crouch);
  }
  CBZ.fpsWeaponHasBipod = function (w) { return hasBipod(w || weapon()); };
  CBZ.fpsBipodActive = function () { return bipodActive(weapon()); };
  /* THE LEGS SAY WHAT THE BALLISTICS SAY. The M249's bipod is modelled (see
     weapons/appearances/lmg.js userData.bipod) and was never unfolded: prone
     or braced, the recoil/cone/sway above tightened on a gun whose legs were
     still folded under the barrel. Every frame, each bipod'd viewmodel (and
     the legacy carried copy survival shows) is driven off bipodActive() —
     the one notion of "deployed" — and animates there. holsterprops.js does
     the same for the third-person drawn gun. Runs before the viewmodel pass
     (onAlways 52) so the legs a frame shows match that frame's brace. */
  CBZ.onAlways(51.5, function (dt) {
    const on = armed() && bipodActive(weapon());
    // …and the body's rest solve (entities/character.js gunGroundRest) reads
    // the same bit, refreshed here even when the aim branch below early-outs
    // (holstered, driving), so a stale "deployed" never pulls a gun down.
    if (CBZ.playerChar) CBZ.playerChar.aimBipod = on;
    for (let i = 0; i < WEAPONS.length; i++) {
      const want = on && i === fps.weapon;
      const a = weaponModels[i] && weaponModels[i].userData.bipod;
      const b = carriedModels[i] && carriedModels[i].userData.bipod;
      if (a && a.drive) a.drive(want, dt);
      if (b && b.drive) b.drive(want, dt);
    }
  });
  function kickView(pitchKick, yawKick) {
    if (fps.active) fps.fp = Math.max(-1.3, Math.min(1.3, fps.fp + pitchKick));
    // systems/camera.js owns the third-person envelope (CBZ.camPitchRange); a
    // copy here would cap recoil climb below where the view can actually go.
    else if (CBZ.cam) { const r = CBZ.camPitchRange ? CBZ.camPitchRange() : [-1.0, 0.9]; CBZ.cam.pitch = Math.max(r[0], Math.min(r[1], CBZ.cam.pitch - pitchKick)); }
    if (CBZ.cam) CBZ.cam.yaw += yawKick;
    // Return about 72%; the remaining displacement is player-controllable
    // muzzle climb instead of a rubber-band that erases every burst.
    recoilPitch = Math.min(0.10, recoilPitch + pitchKick * 0.72);
    recoilYaw = Math.max(-0.065, Math.min(0.065, recoilYaw + yawKick * 0.72));
  }
  // FPS ADS zoom: fpsmode owns the FPS camera (runs after systems/camera.js), so
  // the slight zoom-on-RMB lives here. We track the HIP fov (whatever camera.js
  // set this frame, captured only while NOT aiming so it never ratchets) and ease
  // toward the equipped optic's own ADS field of view when RMB is held.
  let fpsHipFov = 0;          // last-known hip fov (refreshed every non-ADS frame)
  /* ADS_FOV_DROP IS GONE, and it is worth naming what it was: ONE constant,
     25 degrees, applied to every weapon in the game. A .50 Desert Eagle, an
     MP5 and an M249 all "aimed" by narrowing the lens by exactly the same
     amount, and the bolt sniper was special-cased somewhere else entirely
     (systems/lockon.js). The ADS lens is now derived from the SIGHT THAT IS
     ON THE GUN — CBZ.weaponAdsFov, one tangent-law owner in weapon-data.js —
     so irons lean in 12 degrees, a red dot 17, and the M24's 10x M3A takes the
     lens to 8.8 degrees because that is what ten power actually is. */
  const PUNCH_DUR = 0.26;
  let shotCD = 0, dryCD = 0, punchCD = 0, triggerHeld = false, reloadWeapon = 0;
  // reusable per-shot sfx options (no per-shot allocation at auto-fire rates):
  // heavy guns (AK) re-pitch a shared sample DOWN for a deeper bark — same
  // audio file, different character, zero new assets.
  const shotSfxOpts = { pitch: 1, volume: 1 };

  // ---- the fight state of the two hands ----
  let guardK = 0;            // 0 relaxed … 1 both fists up
  let guardHold = 0;         // seconds the guard stays up after the last reason for it
  let threatPoll = 0;
  let swing = null;          // { t, dur, kind, side, silent }
  let impactT = 0;           // a landed hit: the fist jolts back
  let flinchT = 0;           // a hit taken: the guard tucks
  let fpRoll = 0, fpRollV = 0;
  let weave = 0;

  /* ---- THE LENS RIDES THE HEAD (owner: "falling onto back first person
     doesn't do that either, nail headbutt animation and fall over and all
     first person, making it realer"). The first-person eye was a fixed point
     1.65 m over your feet that nothing your body did could move: knocked flat
     you kept looking level at the room from standing height, a headbutt was a
     fist jab, a punch in the face was a roll. The body is still animated in
     first person (physics.js runs animChar on the hidden rig), so the lens
     now goes where the HEAD goes when the body owns it:
       · DOWN (ch.fall: knocked down, tripped, KO'd): position AND orientation
         come off the head bone. You go over backwards and see the ceiling or
         the sky, face down you see the floor at your cheek, and the get-up
         brings you back up through the knee to standing, where the mouse
         takes over again. The look is pinned while you are down.
       · THE MOUNT (ground and pound): the eye kneels with the body and leans
         over him, every blow driving it down into him; the view is drawn onto
         his face.
       · A HEADBUTT: the head cocks back and snaps forward through him.
       · TAKEN ON THE CHIN (hitReact "snap"): the head's own snap turns the view.
     Blended in and out on damped weights, so nothing cuts. */
  const _hp = new THREE.Vector3(), _hf = new THREE.Vector3(), _hu = new THREE.Vector3(), _ht = new THREE.Vector3();
  const _hq = new THREE.Quaternion(), _cq = new THREE.Quaternion();
  const _flipY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  let headWp = 0, headWr = 0, wasDown = false, rideInit = false;
  const _rp = new THREE.Vector3(), _rq = new THREE.Quaternion();
  const ss01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function headRide(dt) {
    const ch = CBZ.playerChar, cam = CBZ.camera;
    if (!ch || !ch.head || !ch.group || !cam || CBZ.player.driving) { headWp = headWr = 0; return; }
    // down = the keyed fall (prison, the melee knockdown) OR the body layer's
    // (city: physics.js tips the rig onto its back while _phys.down runs, and
    // spins it while you are thrown)
    const f = ch.fall, ph = CBZ.player._phys;
    const down = !!(f && f.on) || !!(ph && (ph.down > 0 || ph.air));
    const mk = ch._mountK || 0;
    // weights: where the head owns the lens
    let tp = 0, tr = 0;
    if (down) { tp = 1; tr = 1; }
    else if (mk > 0.01) tp = mk;
    const kp = 1 - Math.exp(-dt * (tp > headWp ? 16 : 7)), kr = 1 - Math.exp(-dt * (tr > headWr ? 16 : 5));
    headWp += (tp - headWp) * kp; headWr += (tr - headWr) * kr;
    if (headWp < 0.002) headWp = 0;
    if (headWr < 0.002) headWr = 0;
    // back on your feet: the mouse takes over from where the head left the view
    if (wasDown && !down) {
      _hf.set(0, 0, -1).applyQuaternion(cam.quaternion);
      CBZ.cam.yaw = Math.atan2(-_hf.x, -_hf.z);
      fps.fp = Math.max(-1.2, Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, _hf.y)))));
    }
    wasDown = down;
    if (headWp > 0 || headWr > 0) {
      ch.head.updateWorldMatrix(true, false);
      ch.head.getWorldPosition(_hp); ch.head.getWorldQuaternion(_hq);
      _hf.set(0, 0, 1).applyQuaternion(_hq); _hu.set(0, 1, 0).applyQuaternion(_hq);
      _hp.addScaledVector(_hf, 0.09).addScaledVector(_hu, 0.04);     // the eyes, not the middle of the skull
      _cq.copy(_hq).multiply(_flipY);
      /* A STEADY EYE ON THE FLOOR. The head bone carries the taser lock's
         buzz (meleeposes.js: ~15 Hz on the neck) and every ground blow's jolt;
         a lens bolted to it strobed. The ride is low-passed (~0.08 s): the
         fall, the roll and the get-up still carry the view, the buzz does not. */
      // (the mount keeps the hard ride: its blows are meant to land in the lens)
      if (!rideInit || !down) { _rp.copy(_hp); _rq.copy(_cq); rideInit = true; }
      else {
        const k = 1 - Math.exp(-dt * 12);
        _rp.lerp(_hp, k); _rq.slerp(_cq, k);
      }
      cam.position.lerp(_rp, headWp);
      if (headWr > 0) cam.quaternion.slerp(_rq, headWr);
    } else rideInit = false;
    // the mount draws the view onto his face (gently: the mouse still looks)
    if (mk > 0.3 && !down && CBZ.player._gnpOn) {
      const t = CBZ.player._gnpOn, tch = t.char || t.ch;
      if (tch && tch.head) {
        tch.head.getWorldPosition(_ht);
        const dx = _ht.x - cam.position.x, dy = _ht.y - cam.position.y, dz = _ht.z - cam.position.z;
        const want = Math.atan2(dy, Math.hypot(dx, dz));
        fps.fp += (want - fps.fp) * Math.min(1, dt * 3 * mk);
      }
    }
    // the headbutt: cock the head back, then drive it through him
    const pk = ch.punchKind;
    if (ch.punchT > 0 && pk === "headbutt" && !down) {
      const dur = ch.punchDur || 0.46, pr = Math.max(0, Math.min(1, 1 - ch.punchT / dur));
      const MP = CBZ.meleePoses, d = MP && MP.drive ? MP.drive(pr) : Math.sin(pr * Math.PI);
      const cock = ss01(0, 0.25, pr) * (1 - d);
      _hf.set(0, 0, -1).applyQuaternion(cam.quaternion); _hf.y = 0; _hf.normalize();
      cam.position.addScaledVector(_hf, -0.10 * cock + 0.24 * d);
      cam.position.y += 0.03 * cock - 0.09 * d;
      cam.rotateX(0.22 * cock - 0.34 * d);
    }
    // a blow to the face: the head's own snap (meleeposes' additive neck offsets)
    if (!down && (ch._rNx || ch._rNy || ch._rNz)) {
      cam.rotateY(ch._rNy * 0.8);
      cam.rotateX(-ch._rNx * 0.7);
      cam.rotateZ(ch._rNz * 0.8);
    }
  }

  function triggerFistPunch(silent) {
    // the kind and the arm come off the body the way the third-person rig
    // reads them: systems/combat.js writes punchKind/punchArm/punchDur right
    // before it asks for the swing. Anything else (grapple, a press) is a jab.
    const ch = CBZ.playerChar;
    const fromBody = ch && ch.punchT > 0 && ch.punchKind != null;
    const kind = fromBody ? (ch.punchKind || "jab") : "jab";
    const side = fromBody ? (ch.punchArm === "l" ? -1 : 1) : 1;
    const dur = fromBody && ch.punchDur > 0 ? ch.punchDur : PUNCH_DUR;
    const chain = !!(fromBody && swing && punchT > 0);
    if (chain) for (let i = 0; i < 2; i++) {
      copyPose(fistT[i], fistFrom[i]);
      fistFrom[i].hook = fistT[i].hook;
    }
    swing = { t: dur, dur, kind, side, silent: !!silent, chain };
    punchT = dur;
    vmPunch = 0.5;                    // small viewmodel kick
    guardHold = Math.max(guardHold, 2.5);
    // One restrained cloth movement per real swing. Callers that reuse the
    // hand animation for pressing/placing objects can request a silent pose.
    if (!silent && CBZ.sfx) CBZ.sfx("whoosh");
  }
  // disaster grapple-punch (grapple.js) triggers the same hand swing
  CBZ.fpsPunchAnim = triggerFistPunch;
  // systems/combat.js: the fist arrived — hold it there, then jolt it back
  CBZ.fpsPunchLanded = function (kind, heavy) {
    impactT = heavy ? 0.16 : 0.12;
    vmPunch = Math.max(vmPunch, heavy ? 0.9 : 0.6);
    fpRollV += (swing ? -swing.side : -1) * (heavy ? 0.9 : 0.5);
  };
  // systems/combat.js playerHitReact: you took one — the guard tightens
  CBZ.fpsHitTaken = function () {
    flinchT = 0.24;
    guardHold = Math.max(guardHold, 2.5);
    fpRollV += (Math.random() < 0.5 ? -1 : 1) * 0.7;
  };
  CBZ.fpsGuardK = function () { return guardK; };

  function wantGuard() {
    if (guardHold > 0) return true;
    if ((CBZ.meleeFocusT || 0) > 0 || (CBZ.player.hitT || 0) > 0) return true;
    return false;
  }
  function pollThreat(dt) {
    threatPoll -= dt;
    if (threatPoll > 0) return;
    threatPoll = 0.25;
    if (CBZ.game.mode !== "escape" || !CBZ.npcs) return;
    const P = CBZ.player.pos;
    for (let i = 0; i < CBZ.npcs.length; i++) {
      const n = CBZ.npcs[i];
      if (!(n.huntPlayer > 0) || n.dead || n.ko > 0 || !n.group) continue;
      const dx = n.group.position.x - P.x, dz = n.group.position.z - P.z;
      if (dx * dx + dz * dz < 36) { guardHold = Math.max(guardHold, 1.2); return; }
    }
  }
  function lerpPose(out, a, b, k) {
    out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k;
    out.roll = a.roll + (b.roll - a.roll) * k; out.bend = a.bend + (b.bend - a.bend) * k;
    return out;
  }
  /* where a given punch kind puts the striking WRIST at full reach (vm space).
     Full reach puts the wrist ~0.70 m from the eye. The hook finishes in
     front of the chin (x -0.02), not across the far guard: it travels on a
     wide arc and its elbow comes up and out (see HOOK_POLE).
     (2026-11-23: re-measured on the body's own arm, 1.08 vm units from a
     shoulder at (0.38, -0.51, 0.21) off the eye. The jab stopped at 95% of
     the arm, its elbow still bent 35 degrees, so it goes 5 cm further; the
     hook and the uppercut were thrown almost straight (elbows at 136 and
     146 degrees), so they come in to about 120.) */
  function reachPose(kind, side, out) {
    const s = side;
    if (kind === "hook") { out.x = -s * 0.02; out.y = 0.15; out.z = 0.10; out.roll = 0.30; out.bend = 0.0; }
    else if (kind === "upper") { out.x = s * 0.07; out.y = 0.27; out.z = 0.13; out.roll = 2.55; out.bend = 0.15; }
    else if (kind === "stab") { out.x = 0.10; out.y = -0.02; out.z = -0.06; out.roll = 1.25; out.bend = 0.0; }   // the body, not the chin
    else if (kind === "cross") { out.x = s * 0.05; out.y = 0.17; out.z = -0.10; out.roll = 0.10; out.bend = 0.05; }
    else if (kind === "gnp") { out.x = s * 0.05; out.y = -0.22; out.z = -0.12; out.roll = 0.30; out.bend = 0.05; }       // down into his face
    else if (kind === "hammer") { out.x = s * 0.03; out.y = -0.24; out.z = -0.06; out.roll = 1.9; out.bend = 0.10; }     // pinky side first
    else if (kind === "gnpElbow") { out.x = -s * 0.04; out.y = 0.02; out.z = 0.16; out.roll = 1.6; out.bend = -0.25; }   // folded: the elbow is what arrives
    else { out.x = s * 0.07; out.y = 0.16; out.z = -0.09; out.roll = 0.20; out.bend = 0.05; }   // jab / default: the fist corkscrews palm-down
    return out;
  }
  // where the wind-up chambers it
  function windPose(kind, side, base, out) {
    const s = side;
    copyPose(base, out);
    if (kind === "hook") { out.x = base.x + s * 0.18; out.y = base.y + 0.01; out.z = base.z + 0.08; out.roll = base.roll - 0.5; }
    else if (kind === "upper") { out.x = base.x + s * 0.02; out.y = base.y - 0.18; out.z = base.z + 0.10; out.roll = base.roll + 0.6; }
    else if (kind === "stab") { out.x = 0.30; out.y = -0.44; out.z = 0.14; out.roll = 1.2; out.bend = -0.1; }
    else if (kind === "gnp") { out.x = s * 0.22; out.y = 0.20; out.z = 0.22; out.roll = 0.9; }                   // cocked by the ear
    else if (kind === "hammer") { out.x = s * 0.12; out.y = 0.40; out.z = 0.24; out.roll = 1.6; }                // overhead
    else if (kind === "gnpElbow") { out.x = s * 0.20; out.y = 0.30; out.z = 0.20; out.roll = 1.4; out.bend = -0.2; }
    else { out.x = base.x + s * 0.03; out.y = base.y - 0.02; out.z = base.z + 0.07; }
    return out;
  }
  const _reach = {}, _wind = {}, _base = {};
  function copyPose(a, out) { out.x = a.x; out.y = a.y; out.z = a.z; out.roll = a.roll; out.bend = a.bend; return out; }
  function rollAmt(kind) {
    return kind === "hook" ? 0.048 : kind === "cross" ? 0.032 : kind === "upper" ? 0.022 : kind === "stab" ? 0.014 : 0.012;
  }
  // this frame's wrist targets for the two fists (vm space), read by poseFpArms
  const fistT = [
    { x: 0, y: 0, z: 0, roll: 0, bend: 0, vis: true, curl: "relaxed", hook: 0 },
    { x: 0, y: 0, z: 0, roll: 0, bend: 0, vis: false, curl: "fist", hook: 0 },
  ];

  const fistFrom = [{}, {}];
  function animFists(dt) {
    if (punchT > 0) punchT = Math.max(0, punchT - dt);
    if (impactT > 0) impactT = Math.max(0, impactT - dt);
    if (flinchT > 0) flinchT = Math.max(0, flinchT - dt);
    if (guardHold > 0) guardHold = Math.max(0, guardHold - dt);
    pollThreat(dt);
    const up = wantGuard();
    guardK += ((up ? 1 : 0) - guardK) * Math.min(1, dt * (up ? 14 : 5));
    if (guardK < 1e-3) guardK = 0;
    weave += dt * 2.6;

    // the two resting poses: relaxed vs guard, blended by guardK
    const wv = Math.sin(weave), wv2 = Math.sin(weave * 2 + 1.3);
    const gR = copyPose(GUARD_R, _base);
    gR.y += wv2 * 0.012 * guardK; gR.x += wv * 0.008 * guardK;
    // the striking hand rides its own arc; the other holds the guard
    let strikeSide = 0, prog = 0, wind = 0, drive = 0, recover = 0;
    if (swing && punchT > 0) {
      swing.t = punchT;
      prog = 1 - punchT / swing.dur;
      // the chamber is reached, not jumped to (it was 1 on the swing's first
      // frame: the fist popped a hand's width back before it went anywhere)
      const wu = Math.min(1, prog / 0.12), wd = Math.min(1, Math.max(0, (prog - 0.12) / 0.2));
      wind = wu * wu * (3 - 2 * wu) * (1 - wd * wd * (3 - 2 * wd));
      // the body's own curve (entities/meleeposes.js): out accelerating, back quick, then settling
      const MPd = CBZ.meleePoses && CBZ.meleePoses.drive;
      drive = MPd ? MPd(prog) : Math.sin(Math.min(1, Math.max(0, (prog - 0.16) / 0.54)) * Math.PI);
      recover = Math.max(0, (prog - 0.62) / 0.38);
      strikeSide = swing.side;
    } else if (swing) swing = null;

    const flinch = flinchT > 0 ? Math.sin(Math.min(1, flinchT / 0.24) * Math.PI) : 0;
    const jolt = impactT > 0 ? impactT / 0.14 : 0;
    // A HEADBUTT IS NOT A FIST: both hands go out and take his collar, and
    // haul him onto the forehead as it comes through (the lens does the head)
    let butt = false;
    if (swing && punchT > 0 && swing.kind === "headbutt") {
      butt = true;
      const grab = Math.min(1, prog / 0.28);
      for (let i = 0; i < 2; i++) {
        const T = fistT[i], s = i === 0 ? 1 : -1, guard = i === 0 ? gR : GUARD_L;
        lerpPose(T, guard, guard, 0);
        T.x += (s * 0.14 - T.x) * grab; T.y += (-0.02 - T.y) * grab; T.z += (-0.14 - T.z) * grab;
        T.z += 0.16 * drive; T.y -= 0.03 * drive;                 // the pull
        T.roll += (0.35 - T.roll) * grab; T.bend = 0.1;
        T.vis = true; T.curl = "fist"; T.hook = 0;
      }
    }

    for (let i = 0; i < 2 && !butt; i++) {
      const T = fistT[i], s = i === 0 ? 1 : -1;
      const guard = i === 0 ? gR : GUARD_L;
      const rest = i === 0 ? HAND_REST : LEFT_DOWN;
      T.hook = 0;
      if (strikeSide === s) {
        // base = the guard (a man who is swinging has his hands up)
        const base = guard;
        windPose(swing.kind, s, base, _wind);
        reachPose(swing.kind, s, _reach);
        // wind out of the base, drive from the wound-up chamber to full reach, settle home
        lerpPose(T, base, _wind, wind);
        const wx = T.x, wy = T.y, wz = T.z, wr = T.roll, wb = T.bend;
        T.x = wx + (_reach.x - wx) * drive; T.y = wy + (_reach.y - wy) * drive; T.z = wz + (_reach.z - wz) * drive;
        T.roll = wr + (_reach.roll - wr) * drive; T.bend = wb + (_reach.bend - wb) * drive;
        if (swing.kind === "hook") {
          // a hook travels on an arc, not a line: it swings wide before it comes in,
          // and the elbow rises and goes OUT (never across)
          T.x += s * 0.16 * Math.sin(drive * Math.PI);
          T.hook = Math.max(drive, wind * 0.4);
        }
        // the landed hit: the fist stops short and kicks back at the wrist
        if (jolt > 0) { T.z += 0.07 * jolt; T.y += 0.02 * jolt; T.bend += 0.25 * jolt; }
        // a door, a wall, a window in front of the lens: the knuckles go to its face and no further (systems/verbs_strike.js meetWall)
        const W = CBZ.verbs && CBZ.verbs.wallOf ? CBZ.verbs.wallOf(CBZ.player) : null, cam = CBZ.camera;
        if (W && cam) {
          const e = cam.matrixWorld.elements, den = e[8] * W.nx + e[9] * W.ny + e[10] * W.nz, far = ((cam.position.x - W.x) * W.nx + (cam.position.y - W.y) * W.ny + (cam.position.z - W.z) * W.nz) / Math.max(0.3, den);
          const face = 0.60 - (far - 0.125 - (W.arm || 0));
          // (and it goes all the way there, when that is a hand further than the blow reaches of itself)
          if (_reach.z < 0 && face < _reach.z && face > _reach.z - 0.24) T.z += (face - _reach.z) * drive;
          T.z = Math.max(T.z, face);
        }
        // recovery eases toward the guard blend rather than snapping
        const home = 1 - guardK;
        T.x += (rest.x - guard.x) * home * recover; T.y += (rest.y - guard.y) * home * recover; T.z += (rest.z - guard.z) * home * recover;
        T.vis = true;
        T.curl = "fist";
      } else {
        // the guard hand (or the relaxed hand): rest → guard by guardK
        lerpPose(T, rest, guard, guardK);
        // an off-hand during a stab reaches to grab the collar
        if (swing && punchT > 0 && swing.kind === "stab" && s === -1) {
          const k = Math.min(1, drive + wind * 0.3);
          T.x += (-0.12 - T.x) * k; T.y += (0.12 - T.y) * k; T.z += (0.02 - T.z) * k;
          T.roll += 0.4 * k;
        }
        // a cross / hook turns the torso: the guard hand pulls in and back a
        // touch — toward its OWN side of the chin, never across it
        if (strikeSide !== 0 && (swing.kind === "cross" || swing.kind === "hook")) {
          T.x += s * 0.01 * drive; T.z += 0.05 * drive; T.y += 0.02 * drive;
        }
        // the flinch: tuck, rise, pull in
        if (flinch > 0) { T.y += 0.06 * flinch; T.x -= s * 0.03 * flinch; T.z += 0.05 * flinch; T.bend += 0.25 * flinch; }
        T.vis = i === 0 || guardK > 0.02;
        T.curl = guardK > 0.35 || (swing && punchT > 0) ? "fist" : "relaxed";
      }
    }

    const kk = kickK(); if (kk > 0) for (let i = 0; i < 2; i++) { const T = fistT[i], s = i === 0 ? 1 : -1; T.x += s * 0.11 * kk; T.y -= 0.09 * kk; T.z += 0.05 * kk; }
    // A quick follow-up starts at both wrists' actual positions and
    // finishes the blend during windup, before the next contact.
    if (swing?.chain && prog < 0.24) {
      const u = prog / 0.24, k = u * u * (3 - 2 * u);
      for (let i = 0; i < 2; i++) {
        const T = fistT[i], old = fistFrom[i];
        lerpPose(T, old, T, k);
        T.hook = old.hook + (T.hook - old.hook) * k;
      }
    }
    // the lens rolls with the torso: a spring toward the swing's own roll
    const rollTarget = (strikeSide !== 0 ? -strikeSide * rollAmt(swing.kind) * drive : 0);
    fpRollV += (rollTarget - fpRoll) * 140 * dt;
    fpRollV *= Math.max(0, 1 - 16 * dt);
    fpRoll += fpRollV * dt;
    if (Math.abs(fpRoll) < 1e-5 && Math.abs(fpRollV) < 1e-4) { fpRoll = 0; fpRollV = 0; }
  }

  /* ---- HANDS ON THE LEDGE, DOWN THE LENS -----------------------------------
     A vault or a mantle plants the BODY's palms on the obstacle (entities/
     character.js traversePlants: a real point on its top, the exact arm IK).
     In first person the same contact has to be what you see: the bare hands
     go to that point instead of holding their guard in the air while the
     view climbs over a wall. Same rule the pickup uses to put a hand on a
     thing (systems/verbs_pickup.js fpPickup): the grip point rides the ray to
     the real point, as far as the arm reaches, so the palm sits over the
     contact on screen; the palm lies flat on the top, fingers along the move,
     and it carries exactly the body plant's weight (it arrives and lets go
     with it). Unarmed only: a drawn gun keeps both hands. */
  const _fpC = new THREE.Vector3(), _fpS = new THREE.Vector3(), _fpG = new THREE.Vector3(), _fpO = new THREE.Vector3();
  const _fpX = new THREE.Vector3(), _fpY = new THREE.Vector3(0, 1, 0), _fpZ = new THREE.Vector3();
  const _fpM = new THREE.Matrix4(), _fpQ = new THREE.Quaternion(), _fpCQ = new THREE.Quaternion(), _fpVI = new THREE.Matrix4();
  const _fpVQ = new THREE.Quaternion();
  /* EVERY HAND ON THE WORLD, NOT JUST THE VAULT'S. The same mechanism takes
     CBZ.verbs.touchPlants() too (systems/verbs_pickup.js CBZ.verbs.touch: a
     palm on a door, a finger on a lift button, a hand round a car handle,
     palms on a crate or a wall): each carries its point, arm, weight, the
     hand's frame (bk = where the back of the hand faces, fg = where the
     fingers point) and its pose, whose own contact point (fpHands.contactOf)
     is what lands on the point. */
  const _fpPC = new THREE.Vector3();
  let _fpList = [];
  function fpPlants() {
    fistT[0].plantW = 0; fistT[1].plantW = 0;
    // a vault's plants, or (systems/climb.js) the rungs your hands are on;
    // failing both, the touches (a vault or a climb owns the hands)
    const rig = CBZ.playerChar, tp0 = rig && rig.traversePose;
    const tp = (tp0 && tp0._plants) ? tp0 : (CBZ.climb && CBZ.climb.fpSource ? CBZ.climb.fpSource() : null);
    const trav = tp && tp._plants;
    const touch = CBZ.verbs && CBZ.verbs.touchPlants ? CBZ.verbs.touchPlants() : null;
    if ((!trav || !trav.length) && (!touch || !touch.length)) return false;
    if (!CBZ.camera || !FPH || !FPH.PLANT_CONTACT) return false;
    _fpList.length = 0;
    if (trav && trav.length) for (let k = 0; k < trav.length; k++) _fpList.push(trav[k]);
    else for (let k = 0; k < touch.length; k++) _fpList.push(touch[k]);
    const plants = _fpList;
    const cam = CBZ.camera;
    cam.updateMatrixWorld(true);
    vm.updateMatrix();
    _fpVI.copy(vm.matrix).invert();
    cam.getWorldQuaternion(_fpCQ).invert();
    _fpVQ.copy(vm.quaternion).invert();
    let any = false;
    for (let k = 0; k < plants.length; k++) {
      const pl = plants[k], w = Math.min(1, pl.w || 0);
      if (!(w > 0.01)) continue;
      const i = pl.arm === "l" ? 1 : 0, T = fistT[i], side = i ? -1 : 1;
      // along the ray to the real point, as far as this arm reaches
      _fpC.copy(pl.p); cam.worldToLocal(_fpC);
      const D = _fpC.length() || 1;
      _fpC.multiplyScalar(1 / D);
      if (_fpC.z > -0.25) { _fpC.z = -0.25; _fpC.normalize(); }
      const sh = SHOULDER_CAM[i];
      _fpS.set(sh[0], sh[1], sh[2]);
      const us = _fpC.dot(_fpS), disc = us * us - _fpS.lengthSq() + 1;
      const dR = Math.max(0.5, Math.min(D, Math.min(1.0, disc > 0 ? us + Math.sqrt(disc) : 0.8)));
      _fpG.copy(_fpC).multiplyScalar(dR).applyMatrix4(_fpVI);              // the palm's point, vm space
      // the hand's frame: +Y the back of the hand, fingers (-Z); a vault's
      // palm is flat on the top with the fingers along the move; world -> camera -> vm
      if (pl.bk && pl.fg) {
        _fpY.copy(pl.bk); _fpZ.copy(pl.fg).negate();
        const shut = FPH.POSES[pl.pose], turn = CBZ.charArmTo && CBZ.charArmTo.barTurn;
        if (shut && shut.wrap && turn) {                                      // (round a bar to where the wrist is easy, as the body's)
          _fpO.set(sh[0], sh[1], sh[2]); cam.localToWorld(_fpO); _fpX.copy(pl.p).sub(_fpO); _fpX.y += 0.3 * _fpX.length();
          const d = turn(Math.atan2(_fpX.dot(_fpY), -_fpX.dot(_fpZ))), c = Math.cos(d), n = Math.sin(d);
          _fpX.copy(_fpY); _fpY.multiplyScalar(c).addScaledVector(_fpZ, -n); _fpZ.multiplyScalar(c).addScaledVector(_fpX, n);
        }
      }
      else { _fpY.set(0, 1, 0); _fpZ.set(-(tp ? tp.dirX : 0), 0, -(tp ? tp.dirZ : 1)); }
      _fpZ.addScaledVector(_fpY, -_fpZ.dot(_fpY)).normalize();
      _fpX.crossVectors(_fpY, _fpZ);
      _fpM.makeBasis(_fpX, _fpY, _fpZ);
      _fpQ.setFromRotationMatrix(_fpM).premultiply(_fpCQ).premultiply(_fpVQ);
      T.plantQ = (T.plantQ || new THREE.Quaternion()).copy(_fpQ);
      // the wrist that puts the pose's contact point there
      const pose = pl.pose || "plant";
      if (FPH.contactOf) FPH.contactOf(pose, _fpPC); else _fpPC.fromArray(FPH.PLANT_CONTACT);
      _fpO.set(_fpPC.x * side, _fpPC.y, _fpPC.z).multiplyScalar(handR.scale.x).applyQuaternion(_fpQ);
      _fpG.sub(_fpO);
      T.x += (_fpG.x - T.x) * w; T.y += (_fpG.y - T.y) * w; T.z += (_fpG.z - T.z) * w;
      T.vis = true;
      T.hook = 0;
      if (w > 0.3) T.curl = pl.pose || (tp && tp.curl) || "plant";
      T.plantW = w;
      any = true;
    }
    return any;
  }

  /* ---- THE ARMS, SOLVED EVERY FRAME ---------------------------------------
     Shoulders are fixed in CAMERA space (a body, not the swaying viewmodel)
     and carried into vm space through vm's own transform, so bob and recoil
     move the hands against the shoulders the way a real body does. The elbow
     pole is always down and OUT on the arm's own side. */
  const SHOULDER_CAM = [[0.30, -0.45, 0.12], [-0.30, -0.45, 0.12]];
  // upper, fore (vm metres at HAND_K) when there is no body to ask (fphands.js bodyArmLens)
  const ARM_FIST = [0.30 * 1.9, 0.265 * 1.9];
  /* ARMED, THE BODY IS THE GUN'S SCALE: the viewmodel is a ~2.56x world (the
     guns are built ~2x real and vm scales them 1.28), so shoulders and bones
     are the body's own in real metres times the hand's vm scale. These are a
     real man's, for when there is no body. */
  const SHOULDER_BODY = [[0.17, -0.24, 0.06], [-0.17, -0.24, 0.06]];
  const ARM_BODY = [0.30, 0.265];
  const _vmInv = new THREE.Matrix4();
  const _aS = new THREE.Vector3(), _aW = new THREE.Vector3(), _aE = new THREE.Vector3(), _aAlong = new THREE.Vector3();
  const _aQ = new THREE.Quaternion();
  const _sArr = [0, 0, 0], _wArr = [0, 0, 0];
  /* THE SHOULDERS ARE THE BODY'S (fphands bodyShoulder): the player rig's
     own shoulder joints measured from its own eyes (a man's ~20 cm out, 27
     cm under and 9 cm behind the eye; a woman's and a child's their own), at
     the hand's scale — the same scale the arm drawn from them is at. The
     constants (SHOULDER_CAM / SHOULDER_BODY) are only the floor with no
     body. Read per frame (cached per rig in fphands), so a new body brings
     its own. */
  function shoulderVm(i, out) {
    const b = FPH && FPH.bodyShoulder ? FPH.bodyShoulder(i === 0 ? 1 : -1) : null;
    if (b) return out.set(b[0] * HAND_K, b[1] * HAND_K, b[2] * HAND_K).applyMatrix4(_vmInv);
    const s = SHOULDER_CAM[i];
    return out.set(s[0], s[1], s[2]).applyMatrix4(_vmInv);
  }
  function elbowFor(i, W, S, pole, lens, out) {
    _sArr[0] = S.x; _sArr[1] = S.y; _sArr[2] = S.z;
    _wArr[0] = W.x; _wArr[1] = W.y; _wArr[2] = W.z;
    const e = FPH.math.solveElbow(_sArr, _wArr, pole, lens[0], lens[1]);
    return out.set(e[0], e[1], e[2]);
  }
  function defaultPole(side, hook, out) {
    // down and out; a hook lifts the elbow up and out to the side
    out[0] = side * (0.45 + 0.55 * hook); out[1] = -1 + 1.15 * hook; out[2] = 0.15 + 0.1 * hook;
    return out;
  }
  // position + orientation of a descendant of vm, in vm space
  function inVm(obj, localPoint, outP, outQ) {
    outP.copy(localPoint || _zeroV);
    if (outQ) outQ.identity();
    let o = obj;
    while (o && o !== vm) {
      o.updateMatrix();
      outP.applyMatrix4(o.matrix);
      if (outQ) outQ.premultiply(o.quaternion);
      o = o.parent;
    }
    return o === vm;
  }
  const _zeroV = new THREE.Vector3();
  // (vm units per real METRE: a hand's own body-size factor is left out)
  function worldScaleInVm(obj) {
    let k = 1 / ((obj && obj.userData && obj.userData.handK) || 1), o = obj;
    while (o && o !== vm) { k *= o.scale.x; o = o.parent; }
    return k;
  }
  /* ---- THE RELOAD, FIRST PERSON -------------------------------------------
     The same table, parts and anchors as the body's (systems/gunhands.js
     CBZ.gunReload): the viewmodel's own magazine drops out of the well, the
     fresh one rides the off hand up from the pouch and seats, the handle or
     slide comes back under it; the bolt gun's FIRING hand leaves the grip to
     work the bolt (between shots too, CBZ.fpsBoltCycle). Anchors are in the
     gun's model space; the pouch is on the body, below the lens (camera
     space at the hand's own scale, like the shoulders). Each hand is moved so
     the middle of its palm is on the anchor — placed from its hold every
     frame, never accumulated. */
  const FP_POUCH = { l: [-0.17, -0.60, -0.04], r: [0.17, -0.58, -0.02], rocket: [-0.30, -0.30, 0.10] };
  const HAND_PALM = [0, -0.026, -0.052];          // the palm's middle, hand frame (right-hand canonical)
  const _fh = new THREE.Matrix4(), _fhi = new THREE.Matrix4(), _fmv = new THREE.Matrix4();
  const _fa = new THREE.Vector3(), _fb = new THREE.Vector3(), _ft = new THREE.Vector3(), _fg = new THREE.Vector3(), _fq = new THREE.Vector3(), _fc = new THREE.Vector3();
  function chainTo(obj, root, out) {
    out.identity();
    for (let o = obj; o && o !== root; o = o.parent) { o.updateMatrix(); out.premultiply(o.matrix); }
    return out;
  }
  // where a hand takes hold in a pose (a closed hand: the middle of its fist), in the gun's model space
  function palmAt(hand, pose, out) {
    if (pose === "card" || /^(hold|grip)/.test(pose)) FPH.contactOf(pose, out); else out.fromArray(HAND_PALM);
    out.x *= hand.userData.side;
    return out;
  }
  function fpPalm(model, hand, out, at) {
    hand.updateMatrix();
    if (at) out.copy(at); else out.set(hand.userData.side * HAND_PALM[0], HAND_PALM[1], HAND_PALM[2]);
    return out.applyMatrix4(hand.matrix).applyMatrix4(chainTo(hand.parent, model, _fh));
  }
  // the pouch, below the lens, in the gun's model space
  function fpPouch(model, hand, key, out) {
    const P = FP_POUCH[key] || FP_POUCH.l, k = worldScaleInVm(hand);
    out.set(P[0] * k, P[1] * k, P[2] * k).applyMatrix4(_vmInv);            // camera -> vm
    return out.applyMatrix4(_fmv.copy(chainTo(model, vm, _fh)).invert());  // vm -> model
  }
  // put this hand on the path at p (rows from the one table): what it closes on, how it lies there, the fingers
  const _lqa = new THREE.Quaternion(), _lqb = new THREE.Quaternion(), _lqp = new THREE.Quaternion(), _fra = new THREE.Vector3(), _frb = new THREE.Vector3();
  function fpWalk(model, hand, rows, p, side, pouchKey, handgun) {
    const RLk = CBZ.gunReload, s = RLk.seg(rows, p), sd = side < 0 ? "l" : "r", home = hand.userData.pose0;
    fpPalm(model, hand, _fg);                        // at home (the caller homed it)
    _lqp.setFromRotationMatrix(_fmv.extractRotation(chainTo(hand.parent, model, _fh)));
    const at = (key, out) => (key === "support" || key === "grip")
      ? (hand.userData.reloadOnly ? fpPouch(model, hand, pouchKey, out) : out.copy(_fg))
      : key === "pouch" ? fpPouch(model, hand, pouchKey, out)
        : (RLk.point(model, key, out) || out.copy(_fg));
    at(s.a, _fa); at(s.b, _fb);
    _ft.lerpVectors(_fa, _fb, s.u);
    // bow the path out to the hand's own side and down, clear of the gun
    if (s.arc > 0) { _ft.x += side * s.arc * 0.7; _ft.y -= s.arc; }
    // (at the pouch it already lies as it will at the part it is bringing the thing to, or still as at the one it left)
    const nx = s.dwell && s.a === "pouch" && rows[s.i + 1] ? rows[s.i + 1][3] : null;
    const La = RLk.lie(sd, nx || (s.a === "pouch" ? s.b : s.a), handgun), Lb = RLk.lie(sd, nx || (s.b === "pouch" ? s.a : s.b), handgun);
    if (La) _lqa.copy(La.q); else _lqa.copy(_lqp).multiply(hand.quaternion);
    if (Lb) _lqb.copy(Lb.q); else _lqb.copy(_lqp).multiply(hand.quaternion);
    const pa = La ? La.pose : home, pb = Lb ? Lb.pose : home, rec = RLk.recipe(model), full = rec && p > rec.grab && p < rec.seat;
    const pose = s.dwell || full ? (s.u < 0.5 ? pa : pb) : s.u < 0.12 ? pa : s.u > 0.88 ? pb : "relaxed";
    palmAt(hand, La ? pa : "", _fra); palmAt(hand, Lb ? pb : "", _frb);
    hand.userData.palm = _fra.lerp(_frb, s.u);
    hand.quaternion.copy(_lqa).slerp(_lqb, s.u).premultiply(_lqp.invert());
    // move the wrist by what the palm must move, in the hand's parent space
    fpPalm(model, hand, _fq, hand.userData.palm);
    _fhi.copy(chainTo(hand.parent, model, _fh)).invert();
    _ft.applyMatrix4(_fhi); _fq.applyMatrix4(_fhi);
    hand.position.add(_ft).sub(_fq);
    FPH.setPose(hand, pose);
    return s;
  }
  /* THE TRIGGER FINGER lies straight along the frame until he shoots, goes in as he
     does, stays for the next round and comes out again. */
  let trigK = 0;
  function triggerFinger(fire, dt) {
    const G = fire && fire.userData.grasp;
    if (!G || !G.shot) return;
    const on = !(fps.reloading > 0) && (sinceShot < 0.6 || (triggerHeld && fps.rounds[fps.weapon] > 0));
    trigK = clampTo(trigK + (on ? dt / 0.06 : -dt / 0.2), on && sinceShot < 0.1 ? 0.67 : 0, 1);
    const P = FPH.trigPoses(G), u = fire.userData;
    u.pose0 = P[Math.round(trigK * (P.length - 1))];
    // (made ahead, one every few frames: a near hand is some 8 ms, and the first shot would ask for three of them)
    if (u.trigFor !== G || u.trigKind !== u.kind) { u.trigFor = G; u.trigKind = u.kind; u.trigN = -12; }
    if (!on && !trigK && u.trigN < P.length * 4 && ++u.trigN > 0 && u.trigN % 4 === 0) FPH.handGeometry(u.side, P[u.trigN / 4 - 1], u.kind);
  }
  // every frame from the hold: the hands are placed, not accumulated
  function homeHands(fire, sup) {
    for (let i = 0; i < 2; i++) {
      const h = i ? sup : fire, u = h && h.userData;
      if (!u || !u.basePos) continue;
      h.position.copy(u.basePos); if (u.baseQ) h.quaternion.copy(u.baseQ);
      FPH.setPose(h, u.pose0);
    }
  }
  /* A RELOAD IS WORKED IN SIGHT: the part being worked comes up before the eye, the
     gun turned to the off hand (CBZ.gunReload fp rows), and goes back the same way.
     It gives under the magazine going home and under the handle being drawn. */
  let workK = 0;
  const smoothstep01 = (u) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };
  function isHandgun() { const w = WEAPONS[fps.weapon]; return !!(CBZ.holds && w && CBZ.holds.classOf(w) !== "long"); }
  const _wkE = new THREE.Euler(), _wkQ = new THREE.Quaternion(), _wkP = new THREE.Vector3(), _wkA = new THREE.Vector3();
  function applyWork(model, fire, dt) {
    const RLk = CBZ.gunReload, rp = CBZ.gunReloadPose ? CBZ.gunReloadPose() : null, p = rp && rp.active ? rp.p : rdyP, want = p >= 0 && p < 0.9 ? 1 : 0;
    workK += (want - workK) * (1 - Math.exp(-11 * (dt || 0)));
    if (Math.abs(want - workK) < 1e-3) workK = want;
    const handgun = isHandgun(), W = workK > 0 && RLk && fire && model.userData.grips ? RLk.fpWork(model, handgun) : null;
    if (!W) return;
    const k = worldScaleInVm(fire), c = W.rec.charge, push = Math.exp(-Math.pow((p - W.rec.seat) / 0.022, 2)), pull = p >= 0 && c && p > c[0] && p < c[1] ? Math.sin(Math.PI * (p - c[0]) / (c[1] - c[0])) : 0;
    _wkQ.setFromEuler(_wkE.set(W.turn[0] + 0.05 * push - 0.04 * pull, W.turn[1], W.turn[2], "YXZ"));
    _wkP.copy(W.p).applyMatrix4(chainTo(model, vm, _fh)).applyQuaternion(_wkQ);
    const out = c && W.rec.fpCharge && p > W.rec.seat ? smoothstep01((p - W.rec.seat) / 0.05) * W.rec.fpCharge * (handgun ? 0.4 : 1) : 0;
    _wkA.set(W.at[0], W.at[1] - (shieldArm() ? 0.13 : 0) + 0.014 * push - 0.15 * out, W.at[2] + 0.02 * pull - out).multiplyScalar(k).sub(_wkP);
    vm.position.lerp(_wkA, workK); vm.quaternion.slerp(_wkQ, workK);
    vm.updateMatrix(); _vmInv.copy(vm.matrix).invert();
  }
  /* A GUN COMES TO HAND AND IS MADE READY (Gun Game: a new rung, a new life, the
     start): up from the hip, turned in, and the last part of this gun's own
     reload with nothing changed in it: the slide or the handle run, the bolt
     worked, the pump, the cylinder or the feed cover shut. A shot ends it.
     Its weight (hold.heavy, 0 a pistol .. 1 the belt-fed) is in all of it: a
     pistol is up in a blink, a machine gun is heaved from lower down, goes past
     level, sinks back into the hands, and its action sounds as big as it is. */
  const RDY_FROM = { mag: 0.80, belt: 0.86, cylinder: 0.82 }, RDY_AT = 0.16;
  let rdyT = -1, rdyP = -1, rdyFrom = 0, rdyRack = false, rdyHv = 0, rdyDur = 0.74;
  CBZ.fpsReady = function () {
    if (!armed()) return false;
    const m = weaponModels[fps.weapon], st = CBZ.gunReload && m ? CBZ.gunReload.styleOf(m) : "mag";
    rdyT = 0; rdyP = -1; rdyFrom = RDY_FROM[st] || 0; rdyRack = false; fpSwapT = 0; fpSwapP = 1;
    const w = WEAPONS[fps.weapon]; rdyHv = Math.max(0, Math.min(1, w && w.hold && w.hold.heavy || 0)); rdyDur = 0.66 + 0.72 * rdyHv;
    if (CBZ.sfx) CBZ.sfx("cloth", { volume: 0.6 + 0.4 * rdyHv, pitch: 1.1 - 0.3 * rdyHv });
    return true;
  };
  CBZ.fpsReadyAt = function () { return rdyT; };
  function readyTick(dt, w) {
    if (rdyT < 0) return;
    rdyT += dt;
    if (rdyT > rdyDur || fps.reloading > 0 || !w || !armed()) { rdyT = -1; rdyP = -1; return; }
    const u = (rdyT - RDY_AT) / (rdyDur - RDY_AT);
    rdyP = rdyFrom && u >= 0 ? rdyFrom + (1 - rdyFrom) * Math.min(1, u) : -1;
    if (!rdyRack && u >= 0.34) {
      rdyRack = true;
      if (w.pump) pumpT = 1; else if (w.fireMode === "bolt") boltT = BOLT_DELAY;
      if (CBZ.sfx) CBZ.sfx("rack", { volume: 0.6 + 0.35 * rdyHv, pitch: 1.12 - 0.34 * rdyHv });
    }
  }
  function fpReloadHands(model, fire, sup) {
    const RLk = CBZ.gunReload;
    if (!RLk || !model || !model.userData.grips) return -1;
    const rp = CBZ.gunReloadPose ? CBZ.gunReloadPose() : null;
    const p = rp && rp.active ? rp.p : rdyP;
    const cyc = p < 0 && CBZ.fpsBoltCycle != null ? CBZ.fpsBoltCycle : -1;
    const rec = RLk.recipe(model), cycle = cyc >= 0 ? RLk.cycle(model) : null;
    if (!(p >= 0) && !cycle) { if (model.userData._reloadRig) RLk.pose(model, -1); return -1; }
    const style = RLk.styleOf(model);
    RLk.pose(model, p, { cycle: cyc, drop: "fall" });          // the parts first: hands go where they ARE
    const handgun = isHandgun();
    if (p >= 0 && rec.l && sup) fpWalk(model, sup, rec.l, p, -1, style === "rocket" ? "rocket" : "l", handgun);
    const rrows = p >= 0 ? rec.r : cycle && cycle.r;
    if (rrows && fire && fire.userData.basePos) fpWalk(model, fire, rrows, p >= 0 ? p : cyc, 1, "r", handgun);
    if (p >= 0) {
      const carrier = rec.carry === "r" ? fire : sup;
      if (carrier) RLk.pose(model, p, { cycle: cyc, drop: "fall", hand: fpPalm(model, carrier, _fc, carrier.userData.palm) });
    }
    return p;
  }
  const _poleArr = [0, 0, 0];

  let handS = null;                 // the left hand on a shield's bar (CBZ.riotShield.fp)
  let _handCh, _handK = 1;          // the body the hands were last sized for, and its hand size
  // one bare hand and its arm, from its wrist target (fistT)
  function poseFist(i) {
    const T = fistT[i], hand = i === 0 ? handR : handL, arm = i === 0 ? armR : armL, side = i === 0 ? 1 : -1;
    hand.visible = T.vis; arm.visible = T.vis;
    if (!T.vis) return;
    FPH.setPose(hand, T.curl);
    FPH.wearBody(hand);
    _aW.set(T.x, T.y, T.z);
    shoulderVm(i, _aS);
    elbowFor(i, _aW, _aS, defaultPole(side, T.hook, _poleArr), FPH.bodyArmLens ? FPH.bodyArmLens(HAND_K, undefined, side) : ARM_FIST, _aE);
    _aAlong.subVectors(_aW, _aE);
    FPH.orientAlong(side, _aAlong, T.roll, T.bend, hand.quaternion);
    if (T.plantW > 0 && T.plantQ) hand.quaternion.slerp(T.plantQ, T.plantW);   // flat on the ledge (fpPlants)
    else if (T.handW > 0 && T.handQ) hand.quaternion.slerp(T.handQ, T.handW);   // a held thing's own frame (city/phone.js)
    hand.position.copy(_aW);
    FPH.poseArm(arm, _aW, _aE, _aS, hand.quaternion, HAND_K);
  }
  function poseFpArms(dt, beside) {
    if (!FPH) return;
    if (ddT >= 0) {
      // the death drop: the gun tumbles out of the grip — the off hand lets go
      fpArms.visible = false;
      const dm = weaponModels[fps.weapon];
      if (dm && dm.userData.fpSupport) dm.userData.fpSupport.visible = false;
      return;
    }
    const showFists = fists.visible && vm.visible;
    const model = gun.visible && vm.visible ? weaponModels[fps.weapon] : null;
    if (!handS && FPH && CBZ.riotShield && CBZ.riotShield.of(CBZ.playerChar)) { handS = FPH.makeHand(-1, "grip", mat.skin); handS.scale.copy(handL.scale); handS.renderOrder = 1000; handS.frustumCulled = false; vm.add(handS); }
    const shd = !!handS && !!CBZ.riotShield.fp && (handS.scale.setScalar(HAND_K * handKNow()), CBZ.riotShield.fp(vm.visible ? vm : null, handS, armL, dt || 0, HAND_K));
    fpArms.visible = !!(showFists || model || shd);
    if (!fpArms.visible) return;
    // the hands are this body's size: the fists at once, a gun's solved hands
    // re-closed the first time it is drawn after the body changed
    if (CBZ.playerChar !== _handCh) {
      _handCh = CBZ.playerChar; _handK = handKNow();
      handR.scale.setScalar(HAND_K * _handK); handL.scale.setScalar(HAND_K * _handK);
    }
    if (model && model.userData.fpHandK != null && model.userData.fpHandK !== _handK) refitHands(model);
    vm.updateMatrix();
    _vmInv.copy(vm.matrix).invert();
    armDt = dt || 0;
    if (showFists) {
      standTo(null, null, false, 0);
      for (let i = 0; i < 2; i++) { if (i && shd) { handL.visible = false; continue; } poseFist(i); }
      return;
    }
    // ARMED: the firing arm grows out of the gun's own hand; the off arm out
    // of the support hand (or hangs out of frame on a one-handed weapon)
    const fire = model && model.userData.fpFire;
    // a one-handed gun's reload hand comes only for its reload
    const rh = model && model.userData.fpReloadHand;
    if (rh) rh.visible = false;
    if (shd && model && model.userData.fpSupport) model.userData.fpSupport.visible = false;
    const sup = !shd && model && (model.userData.fpSupport ||
      (rh && (rdyP >= 0 || CBZ.gunReloadPose && CBZ.gunReloadPose().active) ? rh : null));
    /* HOW MANY HANDS (systems/actorweapons.js CBZ.holds): a handgun is two
       hands only down the sights, one at the hip; the off hand comes up onto
       the gun with the sight blend and drops back out of the frame below
       it. A reload always brings it (it works the magazine). */
    const k2 = fpSupportK(sup, dt, beside);
    const w0 = WEAPONS[fps.weapon];
    // the hip carry where the body's arms hold this gun (fitHip), blended out down the sights
    const twoHip = !!(model && model.userData.fpSupport && CBZ.holds && w0 && CBZ.holds.hands(w0, { view: "fp", aimed: false }) >= 2);
    const adsK = CBZ.fpsAdsK ? CBZ.fpsAdsK() : 0;
    triggerFinger(fire, armDt);
    homeHands(fire, sup);
    applyHip(model, fire, twoHip ? model.userData.fpSupport : null, adsK);
    applyWork(model, fire, dt);
    if (shd) CBZ.riotShield.fp(vm, handS, armL, 0, HAND_K);      // (the gun has just been moved to where it is held or worked: the shield stays where it was)
    fpReloadHands(model, fire, sup);
    standTo(fire, twoHip || k2 > 0.02 ? sup : null, twoHip, adsK);
    armR.visible = !!fire;
    if (fire) gunArm(0, fire, armR);
    armL.visible = shd || (!!sup && k2 > 0.02);
    if (sup) sup.visible = k2 > 0.02;
    if (sup && k2 > 0.02) {
      // (the reload has already walked it through the gun's anchors: fpReloadHands)
      if (k2 < 1) sup.position.addScaledVector(FP_SUP_DROP, (1 - k2) * (1 - k2) / worldScaleInVm(sup.parent));
      gunArm(1, sup, armL);
    }
    if (beside && !shd) { fists.visible = true; handR.visible = false; if (sup) sup.visible = false; poseFist(1); }
  }
  // his left arm is a riot shield's (entities/shieldarm.js)
  const shieldArm = () => !!(CBZ.riotShield && CBZ.riotShield.held && CBZ.riotShield.held(CBZ.playerChar));
  // the off hand's share of a one-hand-at-the-hip gun (eased: it travels)
  let fpSupEase = 1;
  const FP_SUP_DROP = new THREE.Vector3(-0.12, -0.64, 0.34);   // viewmodel units: down, back and out of the frame
  function fpSupportK(sup, dt, busy) {
    let want = busy ? 0 : 1;
    const w = WEAPONS[fps.weapon];
    if (sup && w && CBZ.holds && !busy && !(fps.reloading > 0 || rdyP >= 0)) {
      const hip = CBZ.holds.hands(w, { view: "fp", aimed: false }), aimed = CBZ.holds.hands(w, { view: "fp", aimed: true });
      want = hip >= 2 ? 1 : (aimed >= 2 ? (CBZ.fpsAdsK ? CBZ.fpsAdsK() : 0) : 0);
    }
    fpSupEase += (want - fpSupEase) * Math.min(1, (dt || 0.016) * 14);
    if (Math.abs(want - fpSupEase) < 1e-3) fpSupEase = want;
    return fpSupEase;
  }
  /* HOW HE STANDS TO THE GUN (camera space, hand metres). A long gun is held
     side on: the support shoulder comes round the spine as far as that arm
     needs it to, and the firing one goes back with the stock; down the sights
     the head has come over the stock and forward, so both shoulders lie further
     left and back of the eye. Down a handgun's sights the shoulders come up
     beside the jaw and roll in, and forward, until the arms are nearly straight. */
  const HEAD_OVER = [0.10, -0.03, 0.08], BLADE = [0.25, 0.80], REACH_LONG = 0.90, REACH_SIGHTS = 0.985, ROLL_IN = 0.32, ROLL_UP = 0.055;
  const _stand = [new THREE.Vector3(), new THREE.Vector3()], _sw = new THREE.Vector3(), _boneK = [0.30, 0.265];
  const clampTo = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  function bonesOf(i) { return FPH.bodyArmLens ? FPH.bodyArmLens(1, undefined, i === 0 ? 1 : -1, _boneK) : ARM_BODY; }
  function standTo(fire, sup, long, ads) {
    for (let i = 0; i < 2; i++) _stand[i].fromArray((FPH.bodyShoulder && FPH.bodyShoulder(i === 0 ? 1 : -1)) || SHOULDER_BODY[i]);
    if (!fire) return;
    const R = _stand[0], L = _stand[1], k = worldScaleInVm(fire);
    if (long) {
      const b = bonesOf(1), r = REACH_LONG * (b[0] + b[1]), c = (R.x - L.x) / 2, x = -HEAD_OVER[0] * ads, y = R.y + HEAD_OVER[1] * ads, z = R.z + HEAD_OVER[2] * ads;
      inVm(sup, null, _sw); _sw.applyMatrix4(vm.matrix).multiplyScalar(1 / k);
      const px = _sw.x - x, py = _sw.y - y, pz = _sw.z - z, q = (r * r - px * px - py * py - pz * pz - c * c) / (2 * c);
      const a = clampTo(Math.atan2(pz, px) + Math.acos(clampTo(q / (Math.hypot(px, pz) || 1), -1, 1)), BLADE[0], BLADE[1]);
      R.set(x + c * Math.cos(a), y, z + c * Math.sin(a)); L.set(x - c * Math.cos(a), y, z - c * Math.sin(a));
    } else if (ads > 0) for (let i = 0; i < (sup ? 2 : 1); i++) {
      const S = _stand[i], b = bonesOf(i), r = REACH_SIGHTS * (b[0] + b[1]);
      S.x *= 1 - ROLL_IN * ads; S.y += ROLL_UP * ads;
      inVm(i ? sup : fire, null, _sw); _sw.applyMatrix4(vm.matrix).multiplyScalar(1 / k);
      const dx = _sw.x - S.x, dy = _sw.y - S.y;
      S.z += clampTo(_sw.z + Math.sqrt(Math.max(0, r * r - dx * dx - dy * dy)) - S.z, -0.10, i ? 0.08 : 0.18) * ads;
    }
  }
  /* AN ARM TO A HAND ON A GUN, solved in camera space: the elbows that join the
     shoulder to the wrist with the body's own bones lie on one circle; the best
     of them hangs down and a little out on its own side, under its wrist and its
     shoulder, out of the lens, where the wrist bends least and nearest to the
     way the hold wants its forearm (`foreLocal`). It eases from frame to frame
     (dt), so it never jumps. Out of reach the arm is straight and the hand still
     on the gun. Leaves wrist _aW, hand _aQ, elbow _aE, shoulder _aS (vm space). */
  const REACH_MAX = 0.97, LEAN = 0.16, ELBOW_OWN = [0.10, 0.06], ELBOW_UNDER = 0.08, ELBOW_DOWN = 0.16, LENS_LOW = 0.80;
  const _aF = new THREE.Vector3(), _cW = new THREE.Vector3(), _cE = new THREE.Vector3(), _cQ = new THREE.Quaternion();
  const _swU = new THREE.Vector3(), _swA = new THREE.Vector3(), _swB = new THREE.Vector3(), _swC = new THREE.Vector3(), _swD = new THREE.Vector3();
  const elbowTh = [0, 0], elbowOf = [null, null];
  let _aReach = 0, _aSeen = 0, _swR = 0, _swSide = 1, _swLim = null, _swI = 0;
  function elbowAt(th) { return _cE.copy(_swC).addScaledVector(_swA, _swR * Math.cos(th)).addScaledVector(_swB, _swR * Math.sin(th)); }
  function elbowCost(th) {
    elbowAt(th);
    let c = wristOf(_swSide, _cW, _cE, _cQ, null, _swLim).viol * 4;
    _swD.subVectors(_cE, _cW).normalize();
    c += 0.4 * (1 - _swD.dot(_aF)) + 0.12 * (1 - Math.cos(th));
    const seen = _cE.z < -0.02 ? Math.max(0, _cE.y - _cE.z * LENS_LOW) : 0;           // (over the bottom edge of the frame)
    _aSeen = seen;
    const low = 20 * clampTo(-_cE.z / 0.10, 0.1, 1);                                  // (behind the eye it is only a shoulder's height that holds it)
    return c + low * (Math.max(0, _cE.y - _cW.y + ELBOW_UNDER) + Math.max(0, _cE.y + ELBOW_DOWN)) + 20 * (Math.max(0, _cE.y - _aS.y - 0.06) + seen)
      + 30 * Math.max(0, ELBOW_OWN[_swI] - _swSide * _cE.x);
  }
  function armSolve(i, hand, dt) {
    const k = worldScaleInVm(hand), b = bonesOf(i), L1 = b[0], L2 = b[1], fl = hand.userData.foreLocal;
    inVm(hand, null, _aW, _aQ);
    _cW.copy(_aW).applyMatrix4(vm.matrix).multiplyScalar(1 / k);
    _cQ.multiplyQuaternions(vm.quaternion, _aQ);
    _aS.copy(_stand[i]);
    _swU.subVectors(_cW, _aS);
    // (past his reach he leans after it: the shoulder goes along, the bones keep their length)
    const D0 = _swU.length() || 1e-6, lean = clampTo(D0 - 0.99 * (L1 + L2), 0, LEAN), D = D0 - lean;
    _swU.multiplyScalar(1 / D0); _aS.addScaledVector(_swU, lean);
    const d = clampTo(D, Math.abs(L1 - L2) + 1e-3, L1 + L2), a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    _swSide = i === 0 ? 1 : -1; _swI = i; _swLim = hand.userData.wristLim || null;
    _aF.set(0, 0, 1); if (fl) _aF.copy(fl).normalize(); _aF.applyQuaternion(_cQ);
    _swR = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    _swC.copy(_aS).addScaledVector(_swU, D > L1 + L2 ? D - L2 : a);
    _swA.set(0.35 * _swSide, -1, 0.3); _swA.addScaledVector(_swU, -_swA.dot(_swU)).normalize();
    _swB.crossVectors(_swU, _swA);
    let th = 0;
    if (_swR > 1e-3) {
      let c = Infinity;
      for (let n = -7; n <= 8; n++) { const e = elbowCost(n * Math.PI / 8); if (e < c) { c = e; th = n * Math.PI / 8; } }
      for (let s = Math.PI / 16; s > 0.02; s /= 2) for (let g = -1; g < 2; g += 2) { const e = elbowCost(th + g * s); if (e < c) { c = e; th += g * s; } }
      if (dt) {
        if (elbowOf[i] === hand) { let q = th - elbowTh[i]; q -= 2 * Math.PI * Math.round(q / (2 * Math.PI)); th = elbowTh[i] + q * (1 - Math.exp(-12 * dt)); }
        elbowOf[i] = hand; elbowTh[i] = th;
      }
    }
    elbowCost(th);
    _aReach = D0 / (L1 + L2);
    _aE.copy(_cE).multiplyScalar(k).applyMatrix4(_vmInv);
    _aS.multiplyScalar(k).applyMatrix4(_vmInv);
    return k;
  }
  let armDt = 0;
  function gunArm(i, hand, arm) {
    const k = armSolve(i, hand, armDt);
    FPH.wearBody(hand);
    FPH.poseArm(arm, _aW, _aE, _aS, _aQ, k);
  }
  /* WHAT A WRIST CAN DO. The hand's angle off its forearm, decomposed the
     way a wrist moves: extension (back of the hand toward the forearm) and
     flexion, radial (thumb side) and ulnar deviation — measured in the
     forearm's own frame (its axis elbow -> wrist, its dorsal and thumb sides
     the hand's, squared to the axis). Limits are a real wrist's comfortable
     range. Returns the excess past them (radians, summed). */
  // (WRIST_LIM itself is declared up top, before the gun models are built: the
  // support hand reads it at build time)
  const _wa = { ext: 0, dev: 0, viol: 0 };
  const _wF = new THREE.Vector3(), _wD = new THREE.Vector3(), _wY = new THREE.Vector3(), _wX = new THREE.Vector3();
  function wristOf(side, W, E, Q, out, lim) {
    out = out || _wa;
    const L = lim || WRIST_LIM;
    _wF.subVectors(W, E).normalize();                                   // the forearm, toward the hand
    _wD.set(0, 0, -1).applyQuaternion(Q);                               // wrist -> knuckles
    _wY.set(0, 1, 0).applyQuaternion(Q); _wY.addScaledVector(_wF, -_wY.dot(_wF)).normalize();   // dorsal
    _wX.set(side < 0 ? 1 : -1, 0, 0).applyQuaternion(Q);                 // the thumb side
    _wX.addScaledVector(_wF, -_wX.dot(_wF)).addScaledVector(_wY, -_wX.dot(_wY)).normalize();
    const along = _wD.dot(_wF);
    out.ext = Math.atan2(_wD.dot(_wY), along);                          // + extension, - flexion
    out.dev = Math.atan2(_wD.dot(_wX), along);                          // + radial, - ulnar
    out.viol = Math.max(0, out.ext - L.ext) + Math.max(0, -out.ext - L.flex) +
      Math.max(0, out.dev - L.rad) + Math.max(0, -out.dev - L.uln);
    return out;
  }
  /* THE GUN AT THE HIP: WHERE THE ARMS HOLD IT AND THE EYE SEES IT. Looked for
     once per gun and body, from the places men carry one: both wrists inside
     their range, both arms in reach and their elbows out of the lens, the hands
     in the frame, the end of a stock out of it, the barrel down-range and under
     the middle of the view. Applied at the hip and blended out down the sights
     (the sight picture is systems/sights.js's own). */
  const HIP_POS = [0.36, -0.34, -0.72], HIP_PITCH = -0.10;
  const HIP_TAN = Math.tan(75 * Math.PI / 360), HIP_WIDE = 1.6;     // the hip lens, a usual screen's shape
  // where the firing wrist starts from (real metres at the gun's scale: x right, y up, z back toward the eye), then the gun's pitch and yaw
  const HIP_FROM = { handgun: [[0.12, -0.17, -0.30, 0, 0.06], [0.09, -0.16, -0.34, 0, 0.10]], long: [[0.12, -0.21, -0.20, 0, 0.08], [0.09, -0.18, -0.28, 0, 0.12], [0.14, -0.24, -0.12, 0.04, 0.10]] };
  const HIP_STEP = [0.04, 0.04, 0.05, 0.05, 0.05];
  const _hpP = new THREE.Vector3(), _hpQ = new THREE.Quaternion(), _hpA = new THREE.Vector3(), _hpB = new THREE.Vector3(), _hpM = new THREE.Vector3();
  const beyond = (v, lo, hi) => v < lo ? lo - v : v > hi ? v - hi : 0;
  // a point of the gun or a hand in the hip lens: x across, y down (1 = the frame's edge), z how far ahead (real metres)
  function inHipLens(obj, local, k, out) {
    inVm(obj, local, out); out.applyMatrix4(vm.matrix);
    const z = Math.max(0.01 * k, -out.z);
    return out.set(out.x / (z * HIP_TAN * HIP_WIDE), -out.y / (z * HIP_TAN), -out.z / k);
  }
  function hipScore(model, fire, sup) {
    const k = worldScaleInVm(fire), A = model.userData.anchors || {}, long = !!sup;
    let cost = 0;
    standTo(fire, sup, long, 0);
    for (let i = 0; i < (sup ? 2 : 1); i++) {
      const h = i ? sup : fire;
      armSolve(i, h, 0);
      cost += wristOf(i ? -1 : 1, _aW, _aE, _aQ, null, h.userData.wristLim).viol * 4 + Math.max(0, _aReach - REACH_MAX) * 60 + 6 * _aSeen;
      _hpM.set(h.userData.side * -0.012, 0.004, -0.092);                       // the knuckles
      const s = inHipLens(h, _hpM, k, _hpA);
      cost += (i ? 3 : long ? 0.8 : 3) * beyond(s.y, 0.2, i ? 0.62 : 0.70) + (i ? 2 * beyond(s.x, -0.6, 0.62) : 4 * beyond(s.x, 0.17, 0.40)) + (long ? 6 * beyond(s.z, 0.10, 0.70) : 8 * beyond(s.z, 0.30, 0.40));
    }
    // the end of a stock at the shoulder stays out of the frame
    if (long && A.stock) {
      const s = inHipLens(model, A.stock.pos, k, _hpA);
      if (s.z > 0.02) cost += 4 * Math.max(0, Math.min(1.08 - Math.abs(s.x), 1.08 - s.y));
    }
    // the barrel: its mouth under the middle of the view, its line toward what is aimed at
    const m = inHipLens(model, model.userData.muzzle, k, _hpA);
    cost += 3 * beyond(m.y, 0.16, 0.55) + 3 * beyond(m.x, 0.03, 0.45);
    if (A.sight) cost += 3 * Math.max(0, 0.30 - inHipLens(model, A.sight.rear, k, _hpA).y);
    inVm(model, model.userData.muzzle, _hpA); _hpA.applyMatrix4(vm.matrix);
    inVm(model, _hpM.copy(model.userData.muzzle).setZ(model.userData.muzzle.z + 0.5), _hpB); _hpB.applyMatrix4(vm.matrix);
    _hpB.subVectors(_hpA, _hpB).normalize();
    _hpM.set(0, 0, -9 * k).sub(_hpA).normalize();
    return cost + 2.2 * Math.max(0, _hpB.angleTo(_hpM) - 0.05);
  }
  function fitHip(model, fire, sup) {
    const ud = model.userData;
    const sig = FPH.bodyShoulder ? String(FPH.bodyShoulder(1)) : "-";
    if (ud.fpHip && ud.fpHip.sig === sig) return ud.fpHip;
    _hpP.copy(vm.position); _hpQ.copy(vm.quaternion);
    const km = worldScaleInVm(fire), x = [0, 0, 0, 0, 0], g = new THREE.Vector3();
    // (the wrist, with the gun turned so: what the gun is moved by comes out of where the wrist is wanted)
    const place = function () {
      vm.position.set(0, 0, 0); vm.rotation.set(HIP_PITCH + x[3], x[4], 0); vm.updateMatrix();
      inVm(fire, null, g); g.applyMatrix4(vm.matrix);
      vm.position.set(x[0] * km - g.x, x[1] * km - g.y, x[2] * km - g.z);
      vm.updateMatrix(); _vmInv.copy(vm.matrix).invert();
      return hipScore(model, fire, sup);
    };
    let best = null;
    for (const from of HIP_FROM[sup ? "long" : "handgun"]) {
      for (let a = 0; a < 5; a++) x[a] = from[a];
      let c = place();
      for (let h = 0; h < 4; h++) for (let n = 0, on = true; on && n < 6; n++) {
        on = false;
        for (let a = 0; a < 5; a++) for (let s = -1; s < 2; s += 2) {
          const was = x[a];
          x[a] += s * HIP_STEP[a] / (1 << h);
          const e = place();
          if (e < c - 1e-5) { c = e; on = true; } else x[a] = was;
        }
      }
      if (!best || c < best.c) { place(); best = { c: c, p: vm.position.clone(), pitch: x[3], yaw: x[4], x: x.slice() }; }
    }
    vm.position.copy(_hpP); vm.quaternion.copy(_hpQ);
    vm.updateMatrix(); _vmInv.copy(vm.matrix).invert();
    ud.fpHip = { sig: sig, cost: best.c, wrist: best.x, off: best.p.sub(_hpA.fromArray(HIP_POS)), pitch: best.pitch, yaw: best.yaw };
    return ud.fpHip;
  }
  const _hipQ = new THREE.Quaternion(), _hipX = new THREE.Vector3(1, 0, 0), _hipY = new THREE.Vector3(0, 1, 0);
  function applyHip(model, fire, sup, adsK) {
    if (!(adsK < 1) || !fire) return;
    const H = fitHip(model, fire, sup), w = 1 - adsK;
    vm.position.addScaledVector(H.off, w);
    if (H.pitch) vm.quaternion.multiply(_hipQ.setFromAxisAngle(_hipX, H.pitch * w));
    if (H.yaw) vm.quaternion.multiply(_hipQ.setFromAxisAngle(_hipY, H.yaw * w));
    vm.updateMatrix(); _vmInv.copy(vm.matrix).invert();
  }
  // THE TORCH HAND (systems/playerflashlight.js CBZ.fpTorchHold): called right
  // after poseFpArms with this view of the viewmodel, so a lit torch can take
  // an off hand (or the empty right hand) and re-solve its arm the same way.
  const FP_TORCH_VIEW = {
    vm, fists, handR, handL, armR, armL, HAND_K, gunArm, inVm, worldScaleInVm,
    model: () => (gun.visible && vm.visible ? weaponModels[fps.weapon] || null : null),
    dying: () => ddT >= 0,
  };
  let aimHeld = false;     // third-person ADS (right mouse): raise the gun to aim
  let switchCD = 0;        // debounce weapon switching so mashing Q can't spam/stall
  let qWasDown = false;    // edge-detect Q in the frame loop (not per keydown event)

  /* ---- THE ROUND YOU FIRED, SEEN (systems/gunfx.js) ----
     This file used to keep its own 22 cylinders and draw every shot as one,
     muzzle to impact, in the frame the trigger broke. Every gun in the game
     now uses a common trace style. A hitscan round (e.g. buckshot) is
     handed to CBZ.tracer as a flown round (its own speed, its own look); a
     rifle round already flies here (updateBullets) and draws each frame's
     segment through CBZ.roundStreak. Tracer or ball is the weapon's belt
     (weapons/ballistics.js GUN: one in N; a rifle's last rounds), counted on
     your own trigger. */
  let _pRoundN = 0;
  function nextIsTracer(w) {
    const G = CBZ.ballistics && CBZ.ballistics.GUN ? CBZ.ballistics.GUN[w.key] : null;
    _pRoundN++;
    if (G && G.tracer > 0) return _pRoundN % G.tracer === 0;
    if (G && G.tracerLast > 0) return (fps.rounds[fps.weapon] || 0) < G.tracerLast;
    return false;
  }
  function tracerColorOf(w) {
    const B = CBZ.ballistics, G = B && B.GUN ? B.GUN[w.key] : null, c = G && G.cart && B.CART ? B.CART[G.cart] : null;
    return c && c.tracer ? c.tracer : 0xff5a2a;
  }
  function boreOf(w) {
    const B = CBZ.ballistics, G = B && B.GUN ? B.GUN[w.key] : null, c = G && G.cart && B.CART ? B.CART[G.cart] : null;
    return c ? c.mm : 9;
  }
  function fireTracer(from, to, w, tracer) {
    if (!CBZ.tracer) return;
    // land: false — landRound already marked where this round stopped; the
    // tracer landing it a second time put two holes and two dust bursts in
    // every street shot.
    CBZ.tracer(from, to, { byPlayer: true, shooter: CBZ.player, weapon: w.key, v: w.v0 || undefined,
      muzzle: false, brass: false, tracer: !!tracer, land: false });
  }

  // ---- REAL ROCKET FLIGHT (b) -------------------------------------------------
  // The RPG used to be "a hitscan-to-impact rocket" (resolve impact instantly,
  // draw a tracer, detonate the same frame) — every other heavy-ordnance game
  // gives a rocket actual hang time you can see and react to. The impact POINT
  // (and the wall it lands on) is still resolved up-front at the moment of
  // firing, exactly like before (so it always lands precisely under the
  // reticle — the existing "no recoil bias, ever" contract is unchanged) and
  // handed to launchRocket() as the flight's fixed endpoint; only WHEN the
  // detonation actually fires moved, from instant to a real flight-time delay.
  // shoot()'s explosive branch builds a `detonate` closure that runs the
  // EXACT same FX call sequence the old instant branch ran and passes it in
  // as onArrive — see (b) there for the full original-vs-new diff explanation.
  // ---- THE ROUND IN FLIGHT IS A PG-7V -----------------------------------------
  // (was: a cylinder, a cone and four box fins, one flat sprite smoke puff per
  // frame that died in 0.7 s, and two flame sprites drawn THROUGH walls with
  // depthTest off). Now, the same profile as the round seated in the launcher
  // (weapons/appearances/bazooka.js CBZ.rpgRound): the 85 mm bulb, the ogive
  // nose, the slim sustainer tail, and four fins that SPRING OPEN in the first
  // 0.1 s. It leaves the tube on its booster (a kick of flame and a cloud at
  // the muzzle, the BACKBLAST out of the venturi behind the shooter), coasts,
  // and ~10 m out the sustainer lights: a flickering white-orange motor flare
  // and a dense smoke trail laid down BY DISTANCE (a fast rocket leaves no
  // gaps) that billows, drifts downwind and hangs for seconds. The body spins
  // and corkscrews slightly the way a spin-stabilised RPG does.
  // weapons/munitions.js's two pooled GPU point clouds carry every particle.
  // The round's shape, the smoke and the fire all come from ONE shared
  // system (weapons/munitions.js): the PG-7V and the 40 mm shell are its
  // cached geometries, every puff/flare rides its two pooled point clouds
  // (one draw call each, shared with every missile in the game).
  const MU = CBZ.munitions;
  const fxr = MU.rand;                        // cosmetic stream, never the gameplay rng
  const ROUND_LEN = MU.spec("pg7").L;         // fuze tip → nozzle, real 0.90 m
  const SHELL_LEN = MU.spec("g40").L;
  // a fin: a thin blade hinged at its root (local origin), length up +Y, chord +X.
  // PG-7V: four folding fins on the sustainer nozzle, ~105 mm long.
  const FIN_L = 0.105, FIN_C = 0.032;
  const finGeo = new THREE.BoxGeometry(FIN_C, FIN_L, 0.0035);
  finGeo.translate(FIN_C / 2, FIN_L / 2, 0);
  finGeo._shared = true;
  const finMat = new THREE.MeshLambertMaterial({ color: 0x2c3024 });
  const FIN_HINGE_Y = -0.86, FIN_HINGE_R = 0.0195, FIN_OPEN = 1.5708;
  const SUSTAIN_M = 500;                      // PG-7V sustainer burns out ~500 m downrange
  const rockets = [];
  // Pool of 6: the old pool of 3 round-robined onto ACTIVE slots — fire 4
  // rockets at long range (5 carried; a 450u shot flies ~4s) and the first
  // one's detonate closure was silently overwritten, so it never exploded.
  // 6 covers the grenade launcher's full drum in the air at once, and
  // launchRocket below now FLUSHES a still-active slot (detonating it where
  // it is) instead of eating it.
  for (let i = 0; i < 6; i++) {
    const root = new THREE.Group();         // flies the path; +Y is the travel direction
    const spin = new THREE.Group();         // rolls + corkscrews inside it
    root.add(spin);
    // munition geometry is nose +Z, centred: tip it onto +Y, nose at y=0
    const body = MU.build("pg7");
    body.rotation.x = -Math.PI / 2; body.position.y = -ROUND_LEN / 2;
    spin.add(body);
    const shell = MU.build("g40");
    shell.rotation.x = -Math.PI / 2; shell.position.y = -SHELL_LEN / 2;
    shell.visible = false;
    spin.add(shell);
    const fins = [];
    for (let f = 0; f < 4; f++) {
      const a = f * Math.PI * 0.5;
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(a) * FIN_HINGE_R, FIN_HINGE_Y, Math.sin(a) * FIN_HINGE_R);
      pivot.rotation.set(0, -a, 0);        // local +X points radially out
      pivot.add(new THREE.Mesh(finGeo, finMat));
      spin.add(pivot);
      fins.push(pivot);
    }
    root.visible = false;
    CBZ.scene.add(root);
    rockets.push({
      mesh: root, spin: spin, body: body, shell: shell, fins: fins, slot: i,
      flare: MU.claimFlares(2),                    // core + halo, rewritten per frame
      active: false, t: 0, dur: 0.3, plain: false,
      ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0,   // origin + impact point (straight-line endpoints)
      sagY: 0,                                     // peak mid-flight gravity sag (world units, visual only)
      detonate: null,                               // bound closure: () => runs the exact old detonation block
      homing: false, seek: null, speed: 0, turnRate: 0, life: 0, maxLife: 0, targetRadius: 2,
      velocity: new THREE.Vector3(), impactPoint: null, onImpact: null,
      age: 0, flown: 0, lit: false, spinA: 0,
      dir: new THREE.Vector3(0, 0, -1), lastEmit: new THREE.Vector3(),
    });
  }
  const smokePuff = MU.smoke, firePuff = MU.fire;

  // ---- launch: booster kick, muzzle cloud, backblast ------------------------
  const _bbDir = new THREE.Vector3(), _bbSide = new THREE.Vector3(), _bbUp = new THREE.Vector3(), _bbP = new THREE.Vector3();
  const _bbBack = new THREE.Vector3();
  function coneDir(axis, spread, out) {
    // a random direction within `spread` (radians-ish) of axis
    _bbSide.set(axis.z, 0, -axis.x);
    if (_bbSide.lengthSq() < 1e-6) _bbSide.set(1, 0, 0);
    _bbSide.normalize();
    _bbUp.crossVectors(_bbSide, axis).normalize();
    const a = fxr() * 6.283, r = Math.sqrt(fxr()) * spread;
    return out.copy(axis).addScaledVector(_bbSide, Math.cos(a) * r).addScaledVector(_bbUp, Math.sin(a) * r).normalize();
  }
  function launchFx(muzzle, dir, tail) {
    // BOOSTER KICK at the muzzle: a hard white-orange flash and a grey cloud
    // blown forward and out (the booster burns out inside the first metres)
    firePuff(muzzle.x + dir.x * 0.3, muzzle.y + dir.y * 0.3, muzzle.z + dir.z * 0.3, dir.x * 4, dir.y * 4, dir.z * 4, 0.9, 1.6, 0.07, 1, 1, 0.92, 0.7, { drag: 6, rise: 0, wind: 0, fadeIn: 0 });
    for (let i = 0; i < 4; i++) {
      coneDir(dir, 0.35, _bbDir);
      const v = 10 + fxr() * 12;
      firePuff(muzzle.x, muzzle.y, muzzle.z, _bbDir.x * v, _bbDir.y * v, _bbDir.z * v, 0.35, 0.9, 0.06 + fxr() * 0.05, 0.9, 1, 0.55 + fxr() * 0.2, 0.18, { drag: 9, rise: 0, wind: 0, fadeIn: 0 });
    }
    for (let i = 0; i < 9; i++) {
      coneDir(dir, 0.9, _bbDir);
      const v = 2 + fxr() * 5, sh = 0.62 + fxr() * 0.12;
      smokePuff(muzzle.x, muzzle.y, muzzle.z, _bbDir.x * v, _bbDir.y * v + 0.3, _bbDir.z * v, 0.35, 1.8 + fxr() * 1.2, 2.2 + fxr() * 1.6, 0.5, sh, sh, sh * 0.97, { drag: 2.4 });
    }
    // BACKBLAST: a cone of flame and a wall of dust out of the venturi, 2-4 m
    // behind the shooter. If a wall is right behind him it slaps back off it.
    if (!tail) return;
    const back = _bbBack.copy(dir).negate();
    const wall = wallDistance(tail, back, 3.2);
    const reach = wall && wall.distance < 3.2 ? Math.max(0.25, wall.distance - 0.15) : 3.4;
    for (let i = 0; i < 14; i++) {
      coneDir(back, 0.32, _bbDir);
      const d = fxr() * Math.min(reach, 2.4), v = 6 + fxr() * 14;
      firePuff(tail.x + _bbDir.x * d, tail.y + _bbDir.y * d, tail.z + _bbDir.z * d,
        _bbDir.x * v, _bbDir.y * v, _bbDir.z * v, 0.35 + d * 0.25, 1.1 + d * 0.5, 0.09 + fxr() * 0.12, 0.95,
        1, 0.45 + fxr() * 0.35, 0.12, { drag: 10, rise: 0.5, wind: 0, fadeIn: 0 });
    }
    for (let i = 0; i < 20; i++) {
      coneDir(back, 0.5, _bbDir);
      const d = fxr() * reach, v = 2 + fxr() * 7;
      // dust kicked off the ground reads warmer than the propellant smoke
      const dust = fxr() < 0.5, g0 = dust ? 0.56 + fxr() * 0.08 : 0.66 + fxr() * 0.1;
      smokePuff(tail.x + _bbDir.x * d, tail.y + _bbDir.y * d - (dust ? 0.4 : 0), tail.z + _bbDir.z * d,
        _bbDir.x * v, _bbDir.y * v + (dust ? 0.2 : 0.6), _bbDir.z * v, 0.5, 2.2 + fxr() * 1.8, 2.6 + fxr() * 2.2, dust ? 0.42 : 0.5,
        g0 * (dust ? 1.06 : 1), g0 * (dust ? 0.98 : 1), g0 * (dust ? 0.86 : 0.98), { drag: 2.2 });
    }
    if (wall && wall.distance < 2.2) {
      // the billow back off the wall: flame and dust spread along the face and
      // roll back toward (and around) the shooter
      const hp = wall.point || _bbP.copy(tail).addScaledVector(back, wall.distance);
      for (let i = 0; i < 12; i++) {
        coneDir(dir, 1.1, _bbDir);
        const v = 3 + fxr() * 5;
        smokePuff(hp.x, hp.y, hp.z, _bbDir.x * v, _bbDir.y * v + 0.4, _bbDir.z * v, 0.6, 2.4 + fxr() * 1.4, 2.2 + fxr() * 1.8, 0.52, 0.62, 0.6, 0.55, { drag: 2.6 });
      }
      for (let i = 0; i < 6; i++) {
        coneDir(dir, 1.2, _bbDir);
        const v = 4 + fxr() * 6;
        firePuff(hp.x, hp.y, hp.z, _bbDir.x * v, _bbDir.y * v, _bbDir.z * v, 0.5, 1.4, 0.1 + fxr() * 0.08, 0.8, 1, 0.5, 0.15, { drag: 9, rise: 0, wind: 0, fadeIn: 0 });
      }
    }
  }

  // ---- per-frame dressing of a flying round -----------------------------------
  const IGNITE_AT = 11;                       // m: the sustainer lights clear of the shooter (PG-7V: ~11 m)
  const _trTail = new THREE.Vector3(), _trSeg = new THREE.Vector3(), _trP = new THREE.Vector3();
  function burning(r) { return r.lit && r.flown < SUSTAIN_M; }
  function dressRocket(r, dt, stepLen) {
    r.age += dt;
    r.flown += stepLen;
    if (r.plain) return;
    // fins spring open in the first 0.1 s
    const fk = Math.min(1, r.age / 0.1), fo = 1 - (1 - fk) * (1 - fk);
    for (let f = 0; f < r.fins.length; f++) r.fins[f].rotation.z = -FIN_OPEN * fo;
    // spin + a slight corkscrew (the round is spin-stabilised, not a dart)
    r.spinA += dt * 6.283 * 4.5;
    r.spin.rotation.y = r.spinA;
    const wob = Math.min(1, r.flown / 12) * 0.035;
    r.spin.position.set(Math.cos(r.spinA * 0.5) * wob, 0, Math.sin(r.spinA * 0.5) * wob);
    // the tail, in world
    _trTail.copy(r.spin.position).setY(-ROUND_LEN);
    r.mesh.localToWorld(_trTail);
    if (!r.lit && r.flown >= IGNITE_AT) {
      r.lit = true;
      // ignition: a bright pop and a small knot of smoke where it caught
      firePuff(_trTail.x, _trTail.y, _trTail.z, 0, 0, 0, 0.5, 1.3, 0.08, 1, 1, 0.9, 0.6, { drag: 0, rise: 0, wind: 0, fadeIn: 0 });
      for (let i = 0; i < 4; i++) smokePuff(_trTail.x, _trTail.y, _trTail.z, (fxr() - 0.5) * 2, (fxr() - 0.5) * 2, (fxr() - 0.5) * 2, 0.3, 1.6, 2.5 + fxr() * 1.5, 0.5, 0.74, 0.73, 0.7);
    }
    // burnt out: the round coasts clean, no more trail
    if (r.lit && !burning(r)) { r.lastEmit.copy(_trTail); return; }
    // the trail, laid by distance from the last puff to the tail now
    _trSeg.copy(_trTail).sub(r.lastEmit);
    const segLen = _trSeg.length();
    const spacing = r.lit ? Math.min(2.2, 0.6 + r.flown * 0.008) : 1.4;   // dense by the shooter, thinner far out (the pool is capped)
    if (segLen >= spacing) {
      const n = Math.min(40, Math.floor(segLen / spacing));
      _trSeg.multiplyScalar(1 / segLen);
      for (let k = 1; k <= n; k++) {
        _trP.copy(r.lastEmit).addScaledVector(_trSeg, k * spacing);
        const j = (fxr() - 0.5) * 0.25;
        if (r.lit) {
          const sh = 0.70 + fxr() * 0.12;
          smokePuff(_trP.x + j, _trP.y + j * 0.5, _trP.z - j,
            -r.dir.x * 1.2 + (fxr() - 0.5) * 0.6, -r.dir.y * 1.2 + (fxr() - 0.5) * 0.5, -r.dir.z * 1.2 + (fxr() - 0.5) * 0.6,
            0.28, 1.7 + fxr() * 1.5, 3 + fxr() * 3, 0.55, sh, sh, sh * 0.97, { drag: 1.2, rise: 0.25 });
        } else {
          // the coast before ignition: a thin grey wisp off the spent booster
          smokePuff(_trP.x + j, _trP.y, _trP.z - j, 0, 0, 0, 0.18, 0.7, 1.2 + fxr() * 0.8, 0.3, 0.7, 0.7, 0.68, { drag: 1, rise: 0.15 });
        }
      }
      r.lastEmit.copy(_trP);
    }
  }
  // the motor flare: the round's two reserved additive slots, rewritten per frame
  function flareRocket(r) {
    if (!(r.active && !r.plain && burning(r))) { MU.flareOff(r.flare, 2); return; }
    _trTail.copy(r.spin.position).setY(-ROUND_LEN - 0.06);
    r.mesh.localToWorld(_trTail);
    MU.motorFlare(r.flare, _trTail.x, _trTail.y, _trTail.z, r.dir.x, r.dir.y, r.dir.z, 1.25);
  }

  // ---- the round on the launcher: gone when fired, back when reloaded ----------
  // Derived every frame from the ammo itself (rounds in the tube, and how far
  // the reload has run), so it cannot desync from the count. The fresh round
  // in the off hand, pushed into the muzzle, is the reload rig's carried part
  // (systems/gunhands.js CBZ.gunReload, style "rocket"): it seats at the same
  // p this shows the tube's round again.
  function rocketReloadP(i) {
    if (!(fps.reloading > 0) || reloadWeapon !== i) return -1;
    const w = WEAPONS[i];
    return Math.max(0, Math.min(1, 1 - fps.reloading / Math.max(0.05, w.reload || fps.reloading)));
  }
  function syncWarheads() {
    const rec = CBZ.gunReload && CBZ.gunReload.RECIPES.rocket;
    const SEAT = rec ? rec.seat : 0.84;
    for (let i = 0; i < weaponModels.length; i++) {
      const vmM = weaponModels[i], tpM = carriedModels[i];
      const wh = vmM && vmM.userData.warhead;
      if (!wh) continue;
      const seated = (fps.rounds[i] || 0) > 0 || rocketReloadP(i) >= SEAT;
      wh.visible = seated;
      if (tpM && tpM.userData.warhead) tpM.userData.warhead.visible = seated;
    }
  }

  // The venturi in WORLD space, for the backblast. Third person: the drawn
  // launcher's own venturi socket. First person the viewmodel is a
  // camera-space prop, so the real tube's end is reckoned from the round's
  // world muzzle back along the bore by the loaded length (~1.35 m).
  const _tailW = new THREE.Vector3();
  function rocketTailWorld(muzzle, dir) {
    const m = shoulderActive() ? carriedModels[fps.weapon] : null;
    if (m && m.userData.venturi && m.visible !== false) {
      m.updateWorldMatrix(true, false);
      return m.localToWorld(_tailW.copy(m.userData.venturi)).clone();
    }
    return _tailW.copy(muzzle).addScaledVector(dir, -1.45).clone();
  }

  // the old API name the frame loop calls: the launcher's round + the motor
  // flares (the clouds themselves are stepped by munitions.js at 52.3)
  function updateRocketSmoke(dt) {
    syncWarheads();
    for (let i = 0; i < rockets.length; i++) flareRocket(rockets[i]);
  }
  CBZ.rpgFxStats = function () { const s = MU.stats(); return { smoke: s.smoke, smokeCap: s.smokeCap, fire: s.fire, fireCap: s.fireCap }; };
  let rocketIdx = 0;
  // launch a projectile from `from`→`to` over `dur` seconds, sagging under
  // `sag` world-units of (visual) gravity at the midpoint, then call `onArrive`.
  function acquireHomingTarget(from, dir, spec) {
    const range = (spec && spec.lockRange) || 240;
    const cone = Math.cos((((spec && spec.lockConeDeg) || 18) * Math.PI) / 180);
    let best = null, bestScore = Infinity;
    if (CBZ.game.mode === "city" && CBZ.cityAircraftAcquireTarget) {
      const a = CBZ.cityAircraftAcquireTarget(from.x, from.y, from.z, dir.x, dir.y, dir.z, range, cone);
      if (a) { best = a; bestScore = (1 - a.dot) * 8 + a.distance / range * 0.08; }
    }
    // Passenger aircraft use the same live records that boarding and flight
    // consume. Include them in lock-on instead of inventing a target proxy.
    if (CBZ.game.mode === "city" && CBZ.cityCivilAircraftAcquireTarget) {
      const a = CBZ.cityCivilAircraftAcquireTarget(from.x, from.y, from.z, dir.x, dir.y, dir.z, range, cone);
      if (a) {
        let covered = false;
        const p = a.seek && a.seek();
        if (p) {
          _rocketWant.set(p.x - from.x, p.y - from.y, p.z - from.z);
          const d = _rocketWant.length();
          if (d > 1e-5) {
            _rocketWant.multiplyScalar(1 / d);
            const cover = wallDistance(from, _rocketWant, d);
            covered = !!(cover && cover.distance < d - 1.2);
          }
        }
        const score = (1 - a.dot) * 8 + a.distance / range * 0.08;
        if (!covered && score < bestScore) { best = a; bestScore = score; }
      }
    }
    const cars = CBZ.game.mode === "city" && CBZ.cityCars;
    if (cars) for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.dead || c.player || !c.pos || !c.group || (c.group.visible === false && !c._proxy)) continue;   // proxied = drawn instanced
      const dims = c.dims || {};
      const cy = (c.pos.y || 0) + (dims.height || 1.8) * 0.5;
      const dx = c.pos.x - from.x, dy = cy - from.y, dz = c.pos.z - from.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 5 || d > range) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
      if (dot < cone) continue;
      // Do not lock a car through a building; acquisition only runs once per
      // trigger pull, so this single raycast per plausible candidate is cheap.
      _rocketWant.set(dx / d, dy / d, dz / d);
      const cover = wallDistance(from, _rocketWant, d);
      if (cover && cover.distance < d - 1.2) continue;
      const score = (1 - dot) * 8 + d / range * 0.08;
      if (score >= bestScore) continue;
      const target = c;
      bestScore = score;
      best = {
        kind: "car", dot, distance: d,
        radius: Math.max(1.4, Math.min(3.0, (dims.length || 4.6) * 0.45)),
        seek: function () {
          if (!target || target.dead || !target.pos || !target.group || target.group.visible === false) return null;
          const td = target.dims || {};
          return { x: target.pos.x, y: (target.pos.y || 0) + (td.height || 1.8) * 0.5, z: target.pos.z };
        },
      };
    }
    return best;
  }

  // (the same round flies on every machine of a room: net/netseen.js. What it does where it lands comes from him who fired it)
  CBZ.rocketFly = function (from, to, dur, sag, opts) { launchRocket(new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(to.x, to.y, to.z), dur, sag, null, Object.assign({ net: true }, opts)); };
  function launchRocket(from, to, dur, sag, onArrive, opts) {
    opts = opts || {};
    if (!opts.net && CBZ.rocketSaid) CBZ.rocketSaid(from, to, dur, sag, opts);
    // prefer a FREE slot; only steal an active one when all six are flying
    let r = null;
    for (let i = 0; i < rockets.length; i++) {
      const c = rockets[(rocketIdx + i) % rockets.length];
      if (!c.active) { r = c; rocketIdx = (rocketIdx + i + 1) % rockets.length; break; }
    }
    if (!r) {
      r = rockets[rocketIdx];
      rocketIdx = (rocketIdx + 1) % rockets.length;
      // never silently drop a live round's detonate — blow it where it is
      if (r.active) finishRocket(r, r.mesh.position, null);
    }
    r.active = true; r.t = 0; r.dur = Math.max(0.02, dur);
    r.ox = from.x; r.oy = from.y; r.oz = from.z;
    r.dx = to.x; r.dy = to.y; r.dz = to.z;
    r.sagY = sag;
    r.detonate = onArrive;
    r.homing = !!(opts.homing && opts.seek);
    r.seek = r.homing ? opts.seek : null;
    r.speed = opts.speed || 0;
    r.turnRate = opts.turnRate || 2.4;
    r.life = 0;
    r.maxLife = opts.maxLife || Math.max(3.2, r.dur + 2.0);
    r.targetRadius = opts.targetRadius || 2;
    r.impactPoint = opts.impactPoint || null;
    r.onImpact = typeof opts.onImpact === "function" ? opts.onImpact : null;
    // plain flight (grenade launcher): a launched 40 mm shell, not a burning
    // rocket — the short blunt shell instead of the PG-7V, no motor, no trail.
    const plain = !!opts.plain;
    r.plain = plain;
    r.body.visible = !plain;
    r.shell.visible = plain;
    for (let i = 0; i < r.fins.length; i++) { r.fins[i].visible = !plain; r.fins[i].rotation.z = 0; }   // folded in the tube
    r.age = 0; r.flown = 0; r.lit = false; r.spinA = 0;
    r.spin.position.set(0, 0, 0); r.spin.rotation.set(0, 0, 0);
    r.velocity.set(to.x - from.x, to.y - from.y, to.z - from.z);
    if (r.velocity.lengthSq() < 1e-6) r.velocity.set(0, 0, -1);
    r.dir.copy(r.velocity).normalize();
    r.velocity.normalize().multiplyScalar(r.speed || (from.distanceTo(to) / r.dur));
    r.mesh.position.copy(from);
    r.mesh.quaternion.setFromUnitVectors(UP, r.dir);
    r.mesh.visible = true;
    // the trail starts at the tail as it leaves the tube
    r.lastEmit.copy(from).addScaledVector(r.dir, -ROUND_LEN);
    if (!plain) launchFx(from, r.dir, opts.tail || null);
    return r;
  }
  // quadratic sag added to a straight-line lerp (peaks at the midpoint, zero
  // at both ends) — reads as gravity without a full ballistic re-solve, and
  // the rocket still ARRIVES exactly at the pre-resolved impact point.
  const _rocketPos = new THREE.Vector3(), _rocketPrev = new THREE.Vector3();
  const _rocketDir = new THREE.Vector3(), _rocketWant = new THREE.Vector3();
  function finishRocket(r, point, wallHit) {
    if (point && r.impactPoint && r.impactPoint.copy) r.impactPoint.copy(point);
    if (r.onImpact) { try { r.onImpact(point || r.mesh.position, wallHit || null); } catch (e) {} }
    r.active = false; r.mesh.visible = false;
    const fn = r.detonate;
    r.detonate = null; r.seek = null; r.onImpact = null; r.impactPoint = null; r.homing = false;
    if (fn) fn();
  }
  // THE ROUND LEAVES ON THE PRESS (owner 2026-10-13: "when I shoot an RPG
  // there is a delay"). There used to be a SOFT LAUNCH here: the ballistic
  // path remapped its progress through pow(k, 1.55), so for the first third
  // of every flight the round sat in the tube mouth and only then raced to
  // the target, and the guided path flew at half authority for 0.22 s and
  // then paid it back with a sustainer burst. Same arrival time on paper, a
  // round that hung at the muzzle on screen: the delay. A PG-7V is kicked out
  // by its booster at ~115 m/s; it is moving the frame you fire. Both paths
  // now fly at full speed from the first frame. The 1.2x pace stays (it is
  // how fast the round crosses the yard, not a launch effect).
  const PACE_SPEED_MUL = 1.2;
  // ARMING: the fuze is not live for the first metres. In flight, nothing
  // within ARM_M of the muzzle (the shooter's own body, the man at your
  // elbow, the floor under the tube) sets the round off; a WALL is a wall at
  // any range (a point-blank shot into one still goes off there, honestly).
  const ARM_M = 2.5;
  function updateRockets(dt) {
    for (let i = 0; i < rockets.length; i++) {
      const r = rockets[i];
      if (!r.active) continue;
      _rocketPrev.copy(r.mesh.position);
      if (r.homing) {
        r.t += dt; r.life += dt;
        const target = r.seek ? r.seek() : null;
        if (target) {
          _rocketDir.copy(r.velocity).normalize();
          _rocketWant.set(target.x - r.mesh.position.x, target.y - r.mesh.position.y, target.z - r.mesh.position.z);
          if (_rocketWant.lengthSq() > 1e-6) {
            _rocketWant.normalize();
            const dot = Math.max(-1, Math.min(1, _rocketDir.dot(_rocketWant)));
            const angle = Math.acos(dot), maxTurn = r.turnRate * dt;
            if (angle <= maxTurn || angle < 1e-4) _rocketDir.copy(_rocketWant);
            else _rocketDir.lerp(_rocketWant, maxTurn / angle).normalize();
            r.velocity.copy(_rocketDir).multiplyScalar(r.speed);
          }
        }
        r.mesh.position.addScaledVector(r.velocity, dt);
        _rocketPos.copy(r.mesh.position);
        _rocketDir.copy(_rocketPos).sub(_rocketPrev);
        const stepLen = _rocketDir.length();
        let wallHit = null, impact = null;
        if (stepLen > 1e-5) {
          _rocketDir.multiplyScalar(1 / stepLen);
          wallHit = wallDistance(_rocketPrev, _rocketDir, stepLen + 0.12);
          if (wallHit && wallHit.distance <= stepLen + 0.1) impact = wallHit.point;
        }
        // neither the ground nor the target's proximity fuze can fire the
        // round before it is armed (walls above still can: honest point-blank)
        const fuzeLive = r.flown + stepLen >= ARM_M;
        const gy = CBZ.floorAt ? (+CBZ.floorAt(_rocketPos.x, _rocketPos.z, _rocketPrev.y) || 0) : 0;
        if (!impact && fuzeLive && _rocketPos.y <= gy + 0.1) {
          _rocketPos.y = gy + 0.1; impact = _rocketPos; wallHit = null;
        }
        if (!impact && fuzeLive && target) {
          const dx = target.x - _rocketPos.x, dy = target.y - _rocketPos.y, dz = target.z - _rocketPos.z;
          if (dx * dx + dy * dy + dz * dz <= Math.pow(r.targetRadius + Math.min(2, stepLen), 2)) impact = _rocketPos;
        }
        if (!impact && r.life >= r.maxLife) impact = _rocketPos;
        if (stepLen > 1e-6) { r.dir.copy(_rocketDir); r.mesh.quaternion.setFromUnitVectors(UP, _rocketDir); }
        dressRocket(r, dt, stepLen);   // fins, spin, ignition, the trail up to here
        if (impact) finishRocket(r, impact, wallHit);
        continue;
      }
      r.t += dt;
      const kLin = Math.min(1, r.t / r.dur);
      const k = kLin;
      const sag = r.sagY * 4 * k * (1 - k);
      _rocketPos.set(
        r.ox + (r.dx - r.ox) * k,
        r.oy + (r.dy - r.oy) * k - sag,
        r.oz + (r.dz - r.oz) * k
      );
      r.mesh.position.copy(_rocketPos);
      // orient along the instantaneous travel direction so the body+exhaust
      // glow visibly pitches through the arc instead of staying level.
      tmp.copy(_rocketPos).sub(_rocketPrev);
      const stepB = tmp.length();
      if (stepB > 1e-3) { tmp.multiplyScalar(1 / stepB); r.dir.copy(tmp); r.mesh.quaternion.setFromUnitVectors(UP, tmp); }
      dressRocket(r, dt, stepB);
      if (k >= 1) {
        finishRocket(r, _rocketPos, null);
      }
    }
  }

  // ---- LATENCY LEDGER (ratchet) ---------------------------------------------
  // The owner's "the explosion takes too long after i shoot" as a NUMBER
  // instead of a feeling. Per weapon, in ms, for a shot at `dist` (default
  // 30m ≈ the 100ft plane shot he filmed):
  //   pressToSpawnMs   — physical press → projectile/ray exists. Fire is
  //                      event-driven (mousedown → shoot() same JS turn, no
  //                      first-shot gate), so this is only the half-frame
  //                      mean wait for the same-frame render.
  //   spawnToImpactMs  — flight time: dist / (speed x PACE_SPEED_MUL), the
  //                      round flies flat-out from the muzzle. Homing-capable
  //                      weapons report the GUIDED path (the felt case — a
  //                      locked plane shot); hitscan reports 0; the sniper
  //                      reports its deliberate travel-feel defer.
  //   impactToVisibleMs— detonate/hit → first visible frame. cityExplosion
  //                      runs synchronously inside the arrival frame, and
  //                      with crashfx's FX_BLAST_FIRSTFRAME fix its flash is
  //                      ~93% bright on that same frame (half-frame render
  //                      alignment). Flag off restores the measured legacy
  //                      defect — the flash spawned at opacity 0 and
  //                      updatePuffs (onAlways 9.5) had already run before
  //                      the rocket updater (52), so the birth frame drew
  //                      NOTHING: one extra full frame, reported honestly.
  //   physicsMs        — dist/speed, the part that is real ballistics (KEEP).
  //   overheadMs       — spawnToImpactMs − physicsMs, the artificial part
  //                      (DELETE). With the soft launch gone it is zero for
  //                      the rocket. It may only ever go DOWN.
  CBZ.weaponLatencyAudit = function (dist) {
    dist = dist || 30;
    const F = 1000 / 60, out = {};
    for (let i = 0; i < WEAPONS.length; i++) {
      const w = WEAPONS[i];
      let flight = 0, physics = 0;
      if (w.explosive) {
        const spec = (w.ammoTypes && w.ammoTypes[0]) || rocketAmmoSpec(w) || {};
        const v = ((spec.homing && spec.speed) || w.projSpeed || 0) * PACE_SPEED_MUL;
        physics = v > 0 ? (dist / v) * 1000 : 0;
        flight = physics;   // full speed from the muzzle: arrival is dist/speed
      } else if (ballisticRound(w)) {
        // a FLOWN bullet: time of flight is the integral of its own decaying
        // velocity, so physics and flight are the same number by construction
        // and the overhead row is zero. Nothing artificial is left in it.
        flight = physics = bulletFlightTime(w, dist) * 1000;
      }
      const visMs = F / 2 + (CBZ.CONFIG.FX_BLAST_FIRSTFRAME === false && w.explosive ? F : 0);
      out[w.id] = {
        pressToSpawnMs: Math.round(F / 2),
        spawnToImpactMs: Math.round(flight),
        impactToVisibleMs: Math.round(visMs),
        physicsMs: Math.round(physics),
        overheadMs: Math.round(Math.max(0, flight - physics)),
        totalMs: Math.round(F / 2 + flight + visMs),
      };
    }
    // vehicle ordnance (F-22 / gunship / tank / car pods — city/aircraft.js's
    // one shared pool): constant-velocity flight, speed read LIVE off
    // cityMissileTuning so AIR_MISSILE_PACE_V2 moves this row. The 0.35s
    // seeker-arm delay is steering-only (the round is already flying) and
    // therefore adds no flight time.
    const mt = CBZ.cityMissileTuning;
    if (mt && mt.speed > 0) {
      const vm = (dist / mt.speed) * 1000;
      out["vehicle-missile"] = {
        pressToSpawnMs: Math.round(F / 2),
        spawnToImpactMs: Math.round(vm),
        impactToVisibleMs: Math.round(F / 2),
        physicsMs: Math.round(vm),
        overheadMs: 0,
        totalMs: Math.round(F + vm),
      };
    }
    return out;
  };


  /* What a round actually hit: the struck mesh, its material (the face's own
     slot of a multi-material mesh), and its colour AT the hit (the face's
     vertex colour times the material colour, since merged city facades are
     white materials painted per vertex). Feeds CBZ.bulletImpact so the chips
     are made of the wall. */
  const _surfC = new THREE.Color();
  function surfaceAt(wh) {
    const out = { material: null, object: null, color: undefined };
    const o = wh && wh.object;
    if (!o || !o.material) return out;
    let m = o.material;
    if (Array.isArray(m)) m = m[(wh.face && wh.face.materialIndex) || 0] || m[0];
    out.material = m; out.object = o;
    if (m && m.color) {
      _surfC.copy(m.color);
      const ca = o.geometry && o.geometry.attributes && o.geometry.attributes.color;
      // (a phone drops the colours of the ground once they are on the GPU,
      // core/citystream.js: then the material's kind says what flies off it)
      if (m.vertexColors && ca && !ca._cbzGO && !ca.array) return out;
      if (m.vertexColors && ca && wh.face) {
        const f = wh.face;
        _surfC.r *= (ca.getX(f.a) + ca.getX(f.b) + ca.getX(f.c)) / 3;
        _surfC.g *= (ca.getY(f.a) + ca.getY(f.b) + ca.getY(f.c)) / 3;
        _surfC.b *= (ca.getZ(f.a) + ca.getZ(f.b) + ca.getZ(f.c)) / 3;
      }
      if (o.isInstancedMesh && o.instanceColor && wh.instanceId != null) {
        const ic = o.instanceColor;
        _surfC.r *= ic.getX(wh.instanceId); _surfC.g *= ic.getY(wh.instanceId); _surfC.b *= ic.getZ(wh.instanceId);
      }
      // a textured face's colour is in its texture, not its (white) tint:
      // leave it to debris.js to colour the chips by material kind
      if (!(m.map && !(m.vertexColors && ca))) out.color = _surfC.getHex();
    }
    return out;
  }

  const _casP = { x: 0, y: 0, z: 0 }, _casR = { x: 0, y: 0, z: 0 }, _casF = { x: 0, z: 0 };
  function ejectCasing(w) {
    aimForward(fwd); buildBasis(fwd);
    // the case leaves the port (systems/gunfx.js CBZ.ejectBrass: one instanced
    // pool for every gun in the game, sized to the cartridge; it lands, skips
    // and STAYS, so a firefight leaves its carpet of brass)
    if (CBZ.ejectBrass) {
      const mp = muzzleWorld(tmp2).addScaledVector(right, 0.12).addScaledVector(aimUp, -0.12).addScaledVector(fwd, -0.12);
      let gy = (CBZ.player && CBZ.player.pos ? CBZ.player.pos.y : mp.y - 1.4);
      if (CBZ.floorAt) { try { const f = +CBZ.floorAt(mp.x, mp.z, mp.y); if (isFinite(f) && f < mp.y) gy = f; } catch (e) { /* keep */ } }
      _casP.x = mp.x; _casP.y = mp.y; _casP.z = mp.z;
      _casR.x = right.x; _casR.y = 0; _casR.z = right.z;
      _casF.x = fwd.x; _casF.z = fwd.z;
      CBZ.ejectBrass(_casP, _casR, { mm: boreOf(w), shell: w.key === "shotgun" || !!w.pellets, groundY: gy, fwd: _casF });
    }
    if (CBZ.sfx && w.key !== "carbine") CBZ.sfx("casing", { delay: .34 + rng() * .16, pan: .29 });
  }

  // ---- DEATH DROP: the gun leaves your hands when you die -------------------
  // WHY: dying with the viewmodel welded to the lens (and the carried gun still
  // posed in the corpse's grip) reads fake — a body lets go. On death the
  // first-person gun pitches forward, drops and yaws out of frame (~0.5s,
  // TRANSFORM-ONLY on the `gun` group: the depth-clear sentinel + transparent
  // material setup are untouched), and a cosmetic world mesh of the same
  // weapon tumbles from the body and lies beside it. Purely visual: inventory
  // and ammo survive the respawn and NPCs can't loot it (it's not a cityDrop).
  let ddT = -1;                        // >=0 while the viewmodel tumble plays
  const DD_DUR = 0.5;
  let dropMesh = null, dropBody = null, dropVx = 0, dropVy = 0, dropVz = 0,
    dropSx = 0, dropSy = 0, dropSz = 0, dropLife = 0, dropLanded = false;
  function clearWorldDrop() {
    if (!dropMesh) return;
    if (dropBody && CBZ.weaponPhysics && CBZ.weaponPhysics.release) CBZ.weaponPhysics.release(dropBody);
    if (dropMesh.parent) dropMesh.parent.remove(dropMesh);
    dropMesh.traverse((o) => {
      if (o.geometry && o.geometry.dispose && !o.geometry._shared) o.geometry.dispose();
    });   // actorweapons geometries + materials are shared — never dispose them
    dropMesh = null; dropBody = null;
  }
  // the gun in the hand let go of, alive: it leaves the right hand, forward and out, and lies where it falls
  CBZ.fpsTossGun = function () {
    if (!armed() || !CBZ.player || !CBZ.player.pos) return false;
    spawnWorldDrop(weapon());
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx, p = CBZ.player.pos;
    dropMesh.position.set(p.x + fx * 0.42 + rx * 0.24, p.y + 1.22, p.z + fz * 0.42 + rz * 0.24);
    dropMesh.rotation.set(0, Math.atan2(-fx, -fz), 0.4);
    dropVx = fx * 0.7 + rx * 1.1; dropVz = fz * 0.7 + rz * 1.1; dropVy = 0.5;
    if (CBZ.weaponPhysics && CBZ.weaponPhysics.drop) {
      dropBody = CBZ.weaponPhysics.drop(dropMesh, { source: "gungame-climb", sound: "shell", vx: dropVx, vy: dropVy, vz: dropVz, wx: 2.4, wy: 1.2, wz: -3.2 });
    }
    return true;
  };
  function spawnWorldDrop(w) {
    clearWorldDrop();
    if (!CBZ.scene || !CBZ.player || !CBZ.player.pos) return;
    const p = CBZ.player.pos;
    dropMesh = buildWeaponModel(w);
    dropMesh.scale.setScalar(1.05);
    const a = rng() * 6.28;
    dropMesh.position.set(p.x + Math.cos(a) * 0.3, p.y + 1.35, p.z + Math.sin(a) * 0.3);   // out of the dying grip, hand-high
    dropMesh.rotation.set(rng() * 6.28, rng() * 6.28, 0);
    CBZ.scene.add(dropMesh);
    dropVx = Math.cos(a) * (1.2 + rng() * 1.2);
    dropVz = Math.sin(a) * (1.2 + rng() * 1.2);
    dropVy = 2.0 + rng() * 1.2;
    dropSx = (rng() - 0.5) * 14; dropSy = (rng() - 0.5) * 10; dropSz = (rng() - 0.5) * 14;
    dropLife = 30; dropLanded = false;
    if (CBZ.weaponPhysics && CBZ.weaponPhysics.drop) {
      dropBody = CBZ.weaponPhysics.drop(dropMesh, {
        source: "fps-death", sound: "shell",
        vx: dropVx, vy: dropVy, vz: dropVz,
        wx: dropSx, wy: dropSy, wz: dropSz,
      });
    }
  }
  // called by city/death.js the frame you die; returns true when the
  // first-person tumble plays (death.js holds the orbit cam a beat for it)
  CBZ.fpsDeathDrop = function () {
    if (!armed()) return false;
    // City Inventory V2 creates the REAL lootable gun(s) at this same death
    // choke point. Do not add a second cosmetic duplicate beside them. Other
    // modes retain this view-owned world prop, now on the shared weapon body.
    const realCityDrop = CBZ.game && CBZ.game.mode === "city" &&
      (!CBZ.CONFIG || CBZ.CONFIG.INVENTORY_V2 !== false) &&
      typeof CBZ.cityDropItem === "function";
    if (!realCityDrop) spawnWorldDrop(weapon());
    carriedGun.visible = false;        // third person: nothing left in the grip
    if (!fps.active) return false;
    ddT = 0;                           // first person: the viewmodel tumbles away
    return true;
  };
  // respawn / mode reset: cancel the tumble, restore the gun group, clear the prop
  CBZ.fpsDeathDropReset = function () {
    if (ddT >= 0) { ddT = -1; gun.position.set(0, 0, 0); gun.rotation.set(0, 0, 0); vm.visible = fps.active && !cuffedHands(); }
    clearWorldDrop();
  };

  // The model socket is the source of truth. Previous camera-space component
  // clamps could silently relocate a perfectly valid socket, so the flash stayed
  // on the barrel while the bullet began beside it. Keep only a catastrophic-rig
  // fallback; every healthy shot leaves the exact rendered front tip.
  const _muzM = new THREE.Matrix4();
  function clampMuzzleBelowEye(out) {
    const cam = CBZ.camera; if (!cam) return out;
    if (cam.updateWorldMatrix) cam.updateWorldMatrix(true, false);
    const e = _muzM.extractRotation(cam.matrixWorld).elements;
    const rx = e[0], ry = e[1], rz = e[2], ux = e[4], uy = e[5], uz = e[6], fx = -e[8], fy = -e[9], fz = -e[10];
    const dx = out.x - cam.position.x, dy = out.y - cam.position.y, dz = out.z - cam.position.z;
    const f = dx * fx + dy * fy + dz * fz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (Number.isFinite(d2) && d2 > 0.02 && d2 < 36 && f > 0.08) return out;
    return out.set(cam.position.x, cam.position.y, cam.position.z)
      .addScaledVector({ x: rx, y: ry, z: rz }, 0.18)
      .addScaledVector({ x: ux, y: uy, z: uz }, -0.34)
      .addScaledVector({ x: fx, y: fy, z: fz }, 0.5);
  }

  // THIRD-PERSON (shoulder cam) clamp: the camera-space box above is wrong out
  // here — the lens hangs 5–16m BEHIND the player (camera.js zoom clamp), so
  // "0.45–3.2m in front of the lens, just under its eye-line" is a point in
  // mid-air behind the character that projects EXACTLY onto his head on screen.
  // That's the filmed bug: every clamped round poured from the skull. From the
  // shoulder the truth anchor is the GUN HAND — bound the origin to a sphere of
  // THIS gun's barrel length (+slack) around the carried-gun root. A healthy
  // pose sits exactly at barrel length, so this is a pure safety net (no-op
  // every normal frame) that catches degenerate rigs/unparented guns instead of
  // ever relocating the stream. Rounds pour from the muzzle, tap or mag-dump.
  const _handPos = new THREE.Vector3();
  function clampMuzzleToHand(out, model) {
    carriedGun.getWorldPosition(_handPos);   // r128: refreshes parent matrices itself
    const sc = (model.scale && model.scale.x) || 1;
    const r = model.userData.muzzle.length() * sc * 2.5 + 1.0;
    const d = out.distanceTo(_handPos);
    if (!Number.isFinite(d) || d > r) {
      aimForward(fwd);
      out.copy(_handPos).addScaledVector(fwd, Math.min(2.2, model.userData.muzzle.length() * sc));
    }
    return out;
  }

  function muzzleWorld(out) {
    if (shoulderActive()) {
      const model = carriedModels[fps.weapon];
      if (model && model.userData.muzzle) {
        attachCarriedGun();
        // A shot can happen between render frames. Force every parent transform
        // current before converting the barrel socket, otherwise stale hand/rig
        // matrices make tracers appear to leave the player's chest.
        if (model.updateWorldMatrix) model.updateWorldMatrix(true, false);
        else {
          if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.updateMatrixWorld(true);
          model.updateMatrixWorld(true);
        }
        // hand-anchored clamp (NOT the camera box — see clampMuzzleToHand)
        return clampMuzzleToHand(model.localToWorld(out.copy(model.userData.muzzle)), model);
      }
    }
    if (fps.active) {
      const model = weaponModels[fps.weapon];
      if (model && model.userData.muzzle) {
        // The viewmodel is parented camera -> vm -> gun -> model. Updating only
        // the leaf can leave vm/gun stale on the input event, which visually
        // launches the tracer from the camera/face instead of the barrel.
        if (model.updateWorldMatrix) model.updateWorldMatrix(true, false);
        else {
          if (CBZ.camera) CBZ.camera.updateMatrixWorld(true);
          model.updateMatrixWorld(true);
        }
        return clampMuzzleBelowEye(model.localToWorld(out.copy(model.userData.muzzle)));
      }
    }
    // last-resort fallback: drop it to GUN height/forward (down + out from the
    // eye) so a tracer never visibly streaks out of the player's head. From the
    // shoulder cam the lens is metres BEHIND the player (a tracer from there
    // would streak THROUGH the body), so anchor at the gun-side chest instead.
    aimForward(fwd); buildBasis(fwd);
    if (shoulderActive() && CBZ.player && CBZ.player.pos) {
      const pp = CBZ.player.pos;
      return out.set(pp.x, pp.y + 1.45, pp.z)
        .addScaledVector(right, 0.24)
        .addScaledVector(fwd, 0.5);
    }
    return out.copy(CBZ.camera.position)
      .addScaledVector(right, 0.18)
      .addScaledVector(aimUp, -0.34)
      .addScaledVector(fwd, 0.5);
  }

  function setMuzzleSpriteFromModel(sprite, model) {
    if (!model || !model.userData.muzzle) return false;
    if (model.updateWorldMatrix) model.updateWorldMatrix(true, false);
    else {
      if (CBZ.camera) CBZ.camera.updateMatrixWorld(true);
      model.updateMatrixWorld(true);
    }
    if (gun.updateWorldMatrix) gun.updateWorldMatrix(true, false);
    else gun.updateMatrixWorld(true);
    model.localToWorld(tmpMuzzle.copy(model.userData.muzzle));
    gun.worldToLocal(tmpMuzzle);
    sprite.position.copy(tmpMuzzle);
    return true;
  }

  const _barrelDir = new THREE.Vector3();
  const _barrelHit = {}, _barrelGlass = { inside: true, filter: c => !!(c.pane && !c.pane.shattered) };
  // Glass is deliberately absent from the opaque sight ray. A drawn
  // barrel can poke through it at arm's length, so clamp the launch to
  // the shooter's side. The live round alone cracks or breaks the pane.
  function stopBarrelAtGlass(rear, out) {
    if (!CBZ.rayColliders || CBZ.game.mode !== "city") return;
    _barrelDir.copy(out).sub(rear);
    const length = _barrelDir.length();
    if (length < .02 || length >= 3) return;
    _barrelDir.multiplyScalar(1/length);
    if (CBZ.rayColliders(rear.x, rear.y, rear.z, _barrelDir.x, _barrelDir.y, _barrelDir.z, length,
        _barrelHit, _barrelGlass)) out.copy(rear).addScaledVector(_barrelDir, Math.max(0, _barrelHit.t - .04));
  }
  function launchOrigin(w, out, firing, preview) {
    muzzleWorld(out);
    // A wall closer than the barrel must still stop a shot. Trace
    // from the hand (shoulder view) or eye, then pull the physical
    // launch back onto the shooter's side of the obstruction.
    if (!w.explosive && !CBZ.player.driving && !CBZ.player.inCar) {
      const rear = shoulderActive() && carriedModels[fps.weapon] ? _handPos : CBZ.camera.position;
      _barrelDir.copy(out).sub(rear);
      const barrel = _barrelDir.length();
      if (barrel > 0.02 && barrel < 3) {
        _barrelDir.multiplyScalar(1 / barrel);
        const obstacle = wallDistance(rear, _barrelDir, barrel);
        const prop = (firing || preview) && CBZ.surfaceHit && CBZ.surfaceHit(rear.x, rear.y, rear.z,
          _barrelDir.x, _barrelDir.y, _barrelDir.z, obstacle ? obstacle.distance : barrel, !!preview);
        if (prop || obstacle) out.copy(rear).addScaledVector(_barrelDir, Math.max(0, (prop || obstacle).distance - 0.04));
        if (firing || preview) stopBarrelAtGlass(rear, out);
      }
    }
    return out;
  }
  function aimForward(out) {
    if (fps.active && aimHeld && CBZ.camera) return CBZ.camera.getWorldDirection(out).normalize();
    // out of a car window the camera IS the aim (the car's own attitude is
    // composed into it by city/view.js); cam.yaw/fps.fp know nothing of that
    if (carGun() && CBZ.camera) return out.set(0, 0, -1).applyQuaternion(CBZ.camera.quaternion).normalize();
    if (shoulderActive()) {
      // PINNED THIRD-PERSON FRAME (systems/camera.js, CAM_TP_FIXED_ANGLE): the
      // lens is held at the rig's resting angle on purpose, so it is no longer
      // the aim — reading it here would nail every round, the acquire cone and
      // the reticle to that one angle and the gun could not be raised at all.
      // Take the aim off the input the player is actually moving. Sign: in
      // third person a POSITIVE cam.pitch is the camera above looking DOWN
      // (the orbit is `oy = sin(pitch)·dist`), which is the opposite of the
      // first-person fps.fp convention `forward()` uses two lines down — hence
      // the -sin here and the +sin there. Degrades to the lens when the flag is
      // off, when the frame is free (aiming down sights), or in any build where
      // camera.js predates the hook.
      if (CBZ.camAimDecoupled && CBZ.camAimDecoupled() && CBZ.cam) {
        const y = CBZ.cam.yaw || 0, p = CBZ.cam.pitch || 0, cp = Math.cos(p);
        return out.set(-Math.sin(y) * cp, -Math.sin(p), -Math.cos(y) * cp).normalize();
      }
      return CBZ.camera.getWorldDirection(out).normalize();
    }
    return inCabin(forward(out));
  }

  // Recoil now moves the visible view, so a bullet never receives an invisible
  // second aim offset. The reticle, lens and round always agree.
  function aimWithRecoil(out) {
    return aimForward(out);
  }

  // ---- HUD ----
  /* THE RETICLE NODE IS RESOLVED FRESH, NOT CACHED FOR THE PAGE'S LIFETIME.

     OWNER (2026-09-01): "warlord during a battle should have a crosshair ...
     failing at the req lol."

     These were `const el = document.getElementById(...)` evaluated ONCE, at
     module load, which is true exactly as long as nobody ever replaces the
     element. warlord/gunplay.js does: it builds #wgpHud (containing its own
     #crosshair and #ammo) on mount and REMOVES the whole wrapper on unmount,
     so every battle after the first hands the page a brand-new node while
     this file goes on styling the detached one. display:"block" lands on an
     orphan, `_crossShown` is updated to say it worked, and the player gets no
     reticle for the rest of the session. #ammo and #hitMarker (inserted
     relative to #crosshair) go the same way.

     A detached node still answers every property you ask it, which is why this
     failed silently for the whole battle rather than throwing once. `isConnected`
     is the cheap question that catches it: one property read per frame in the
     common case, and a re-query only after somebody swapped the DOM out. */
  let _crossEl = null, _ammoEl = null;
  function crossEl() {
    if (!_crossEl || !_crossEl.isConnected) _crossEl = document.getElementById("crosshair");
    return _crossEl;
  }
  /* WHERE THE RETICLE STANDS AND HOW WIDE IT IS, written only here. It has a layer of its own (css/hud.css) and is moved by
     its transform: moved by left/top it was painted anew into the page's layer at every step, and an iPhone left the last one
     standing beside it, so there were two. */
  let _crossAt = "", _crossSize = "", _crossOf = null;
  function placeCross(el, px, xPct, yPct) {
    if (el !== _crossOf) { _crossOf = el; _crossAt = _crossSize = ""; }
    const size = Math.round(px) + "px";
    if (size !== _crossSize) { el.style.width = el.style.height = size; _crossSize = size; }
    const at = xPct === 50 && yPct === 50 ? "translate3d(0px,0px,0) translate(-50%,-50%)"
      : "translate3d(" + ((xPct - 50) * window.innerWidth / 100).toFixed(1) + "px," + ((yPct - 50) * window.innerHeight / 100).toFixed(1) + "px,0) translate(-50%,-50%)";
    if (at !== _crossAt) { el.style.transform = at; _crossAt = at; }
  }
  function ammoHudEl() {
    if (!_ammoEl || !_ammoEl.isConnected) _ammoEl = document.getElementById("ammo");
    return _ammoEl;
  }
  const stripEl = document.getElementById("weaponStrip");
  // One reticle element serves both camera modes. Keep the cached visibility
  // beside the element so setActive() can invalidate/update it when V toggles
  // between first person and the third-person shoulder owner.
  let _crossShown = null;
  let _crossArmor = null;
  let _crossHot = null, _crossBlocked = null, _crossDry = null, _crossLocked = null;
  let _retFrame = 0, _retLastYaw = 1e9, _retLastPitch = 1e9, _retLastX = 1e9, _retLastY = 1e9, _retLastZ = 1e9;
  let _retLastW = -1, _retLastArmed = null, _retLastAim = null, _retLastShow = null;
  let _retLastAimHit = false, _retLastMuzDmg = false, _retLastBlocked = false, _retLastTarget = "";
  let _retLastProt = false;
  /* WHETHER THE RETICLE SHOWS — the one answer, asked by the per-frame pass
     and by the eye toggle (setActive). Not on a parachute's risers, not on an
     animal, not in cuffs, not down the sights (the sight on the gun IS the
     reticle then), and not with a torch in an empty hand. */
  function armorGun() {
    return !!(CBZ.cityArmorCrosshair && CBZ.cityArmorCrosshair() && CBZ.player && !CBZ.player.dead);
  }
  function crosshairWanted() {
    const chute = !!((CBZ.cityChuteState && CBZ.cityChuteState()) ||
      (CBZ.playerChar && CBZ.playerChar.skydiving));
    const aiming = fps.active || shoulderActive() || carGun() || armorGun();
    const sighted = fps.active && !!(CBZ.fpsAdsK && CBZ.fpsAdsK() > 0.6);
    return aiming && !chute && !aquaticRide() && !cuffedHands() && !sighted && !torchInHand() &&
      CBZ.game.state === "playing";
  }
  const reticleState = { blocked: false, target: "", x: 50, y: 50, conePx: 16 };
  CBZ.fpsReticleState = function () {
    return { blocked: reticleState.blocked, target: reticleState.target, x: reticleState.x, y: reticleState.y, conePx: reticleState.conePx };
  };

  function reticleHitIdentity(hit) {
    if (!hit) return null;
    return hit.actor || (hit.seat && hit.seat.seat) || hit.corpse || hit.car || hit.civilAircraft || (hit.aircraft ? "response-aircraft" : null) ||
      (hit.wallHit && hit.wallHit.object) || null;
  }
  function reticleHitKind(hit) {
    if (!hit) return "";
    if (hit.actor || hit.seat) return "person";
    if (hit.corpse) return "body";
    if (hit.car) return "vehicle";
    if (hit.civilAircraft) return "aircraft";
    if (hit.aircraft) return "aircraft";
    if (hit.wall) return "surface";
    return "";
  }
  function reticleDamageable(hit) {
    return !!(hit && (hit.actor || hit.seat || hit.corpse || hit.car || hit.civilAircraft || hit.aircraft));
  }

  // ---- HIT MARKER ----------------------------------------------------------
  // Built entirely in JS (no index.html/CSS edits): four angled ticks that
  // splay out around the crosshair on a connecting shot (GTA/CoD feel). A plain
  // hit is a white flash; a KILL turns the marker red and spins it slightly
  // into an X (the GTA "you got 'em" tell); a headshot adds a sharper snap.
  const hitMarker = (function () {
    const wrap = document.createElement("div");
    wrap.id = "hitMarker";
    wrap.style.cssText =
      "position:absolute;left:50%;top:50%;width:34px;height:34px;" +
      "transform:translate(-50%,-50%);pointer-events:none;display:none;" +
      "opacity:0;z-index:30;will-change:transform,opacity;";
    // four ticks, each a short bar pointing diagonally out from centre
    const ticks = [];
    const angles = [45, 135, 225, 315];
    for (let i = 0; i < 4; i++) {
      const t = document.createElement("div");
      t.style.cssText =
        "position:absolute;left:50%;top:50%;width:2.2px;height:9px;" +
        "background:#fff;border-radius:1px;box-shadow:0 0 3px rgba(0,0,0,.85);" +
        "transform-origin:50% 50%;";
      wrap.appendChild(t);
      ticks.push(t);
    }
    function placeTicks(spread) {
      for (let i = 0; i < 4; i++) {
        const a = angles[i] * Math.PI / 180;
        const dx = Math.cos(a) * spread, dy = Math.sin(a) * spread;
        ticks[i].style.transform =
          "translate(-50%,-50%) translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) rotate(" + (angles[i]) + "deg)";
      }
    }
    const cross = crossEl();
    if (cross && cross.parentNode) cross.parentNode.insertBefore(wrap, cross.nextSibling);
    else document.body.appendChild(wrap);
    return { wrap, ticks, placeTicks };
  })();
  let hitMarkerT = 0, hitMarkerDur = 0.001, hitMarkerKill = false;

  function flashHitMarker(kill, head) {
    // the marker splays round the reticle; with a torch in hand there is none
    if (torchInHand()) return;
    const col = kill ? "#ff3b30" : (head ? "#fff0b0" : "#ffffff");
    for (let i = 0; i < hitMarker.ticks.length; i++) {
      hitMarker.ticks[i].style.background = col;
      hitMarker.ticks[i].style.height = (kill ? 11 : head ? 10 : 8.5).toFixed(1) + "px";
    }
    hitMarkerKill = !!kill;
    hitMarkerDur = kill ? 0.42 : 0.18;
    hitMarkerT = hitMarkerDur;
    const cross = crossEl();
    if (cross) {
      hitMarker.wrap.style.left = reticleState.x + "%";
      hitMarker.wrap.style.top = reticleState.y + "%";
    }
    hitMarker.wrap.style.display = "block";
    hitMarker.wrap.style.opacity = "1";
  }
  CBZ.fpsHitMarker = flashHitMarker;

  /* ============================================================
     THE AMMO GAUGE — the one ammo readout every game draws (the prison, the
     city, gun game, survival, the battles). Owner: "the ammo counter is in a
     bad spot and looks boring." It was a line of text ("12 / 60", a reload
     arrow on top) floating at right:22 bottom:210, mid-air over the world,
     and the city drew a SECOND one of its own under its slot bar (#cAmmo,
     city/hud.js, now deleted).

     WHAT IT IS (no words, ever):
       · the magazine as a big numeral, what you carry as a small one beside
         it, behind a hairline;
       · a row of rounds under them that empties as you fire (one pip per
         round up to PIP_MAX; a belt or a drum is one bar that drains);
       · LOW (the last quarter): amber, and the numeral breathes; DRY: red;
       · RELOAD: the pips fill back in on the reload animation's own clock,
         from the moment the fresh magazine is in the hand to the moment it
         seats (CBZ.gunReload's recipe grab -> seat; a shell gun fills one
         pip per shell), and the numeral counts up with them;
       · the held gun's own render, as a quiet white silhouette (the same
         cached picture the hotbar draws, so it costs nothing).
     WHERE: bottom-right on a desktop (the shooter's corner; the hotbar is
     bottom-centre, the radar left); raised over the campaign phone and over
     the car cluster when you shoot from a car. On touch the thumbs own both
     bottom corners, so it sits centred just above the hotbar, and on a
     portrait phone in the right column under the radar (top:200, the slot
     systems/runstats.js reserves for it). Shown only while a gun is in the
     hands. The CSS lives here, so every page that mounts fpsmode (index,
     disaster, the warlord battles) gets the same gauge.
     ============================================================ */
  const PIP_MAX = 40;
  const AG_CSS =
    "#ammo.ag{position:fixed;left:auto;top:auto;right:calc(24px + env(safe-area-inset-right,0px));" +
      "bottom:calc(22px + env(safe-area-inset-bottom,0px));transform:none;flex-direction:column;align-items:flex-end;gap:5px;" +
      "pointer-events:none;z-index:14;white-space:normal;letter-spacing:0;line-height:1;text-align:right;font-family:inherit;" +
      "font-size:16px;font-weight:700;color:#eef2f6;text-shadow:0 1px 3px rgba(0,0,0,.75);transition:opacity .3s;" +
      "--ag-ink:#eef2f6;--ag-dim:rgba(238,242,246,.55);--ag-off:rgba(238,242,246,.17);--ag-hot:#eef2f6}" +
    "#ammo.ag .agRow{display:flex;align-items:flex-end;gap:10px}" +
    "#ammo.ag .agGun{display:block;height:22px;width:auto;max-width:76px;object-fit:contain;margin-bottom:6px;" +
      "filter:brightness(0) invert(1) drop-shadow(0 1px 2px rgba(0,0,0,.6));opacity:.4}" +
    "#ammo.ag .agGun[hidden]{display:none}" +
    "#ammo.ag .agLock{font-size:15px;color:var(--ag-dim);margin-bottom:8px}" +
    "#ammo.ag .agLock[hidden]{display:none}" +
    "#ammo.ag .agMag{font-size:40px;font-weight:700;color:var(--ag-hot);font-variant-numeric:tabular-nums;text-align:right}" +
    "#ammo.ag .agRes{font-size:17px;font-weight:600;color:var(--ag-dim);font-variant-numeric:tabular-nums;" +
      "padding:0 0 5px 10px;border-left:1.5px solid rgba(238,242,246,.26)}" +
    "#ammo.ag .agPips{display:flex;justify-content:flex-end;gap:2px;height:9px}" +
    "#ammo.ag .agPip{flex:1 1 0;min-width:2px;max-width:9px;border-radius:1.5px;background:var(--ag-off)}" +
    "#ammo.ag .agPip.on{background:var(--ag-hot);box-shadow:0 0 2px rgba(0,0,0,.55)}" +
    "#ammo.ag .agPip.nx{background:linear-gradient(to top,var(--ag-fill) 0 calc(var(--f,0) * 100%),var(--ag-off) 0)}" +
    "#ammo.ag .agBar{position:relative;height:7px;border-radius:3.5px;background:var(--ag-off);overflow:hidden}" +
    "#ammo.ag .agFill{position:absolute;left:0;top:0;bottom:0;width:100%;transform-origin:100% 50%;background:var(--ag-hot)}" +
    // the last quarter: amber, and the numeral breathes
    "#ammo.ag.low{--ag-hot:#ffb547}" +
    "#ammo.ag.dry{--ag-hot:#ff5d52}" +
    "#ammo.ag.dry .agRes{color:rgba(255,93,82,.75)}" +
    "#ammo.ag.low .agMag,#ammo.ag.dry .agMag{animation:agBreath 1.1s ease-in-out infinite}" +
    "@keyframes agBreath{0%,100%{opacity:1}50%{opacity:.5}}" +
    // reloading: the rounds coming in are a cooler white
    "#ammo.ag.rl{--ag-hot:#eef2f6;--ag-fill:#bfe2ff}" +
    "#ammo.ag.rl .agMag{opacity:.82;animation:none}" +
    "#ammo.ag.rl .agPip.in{background:var(--ag-fill)}" +
    "@media (prefers-reduced-motion:reduce){#ammo.ag .agMag{animation:none!important}}" +
    // over the campaign phone (bottom-right, 45px) and the car cluster
    "body.campaign-active:not(.touch) #ammo.ag{bottom:calc(78px + env(safe-area-inset-bottom,0px))}" +
    "#ammo.ag.car{bottom:calc(214px + env(safe-area-inset-bottom,0px))}" +
    // a narrow desktop window: a long hotbar can reach the corner, so stand on it
    "@media (max-width:1000px){body:not(.touch) #ammo.ag{bottom:calc(86px + env(safe-area-inset-bottom,0px))}}" +
    // TOUCH: both bottom corners are thumbs. Centred, just above the hotbar.
    "body.touch #ammo.ag{right:auto;left:50%;transform:translateX(-50%);align-items:center;gap:4px;" +
      "bottom:calc(84px + env(safe-area-inset-bottom,0px))}" +
    "body.touch #ammo.ag .agGun{display:none}" +
    "body.touch #ammo.ag .agMag{font-size:28px}" +
    "body.touch #ammo.ag .agRes{font-size:14px;padding-bottom:3px}" +
    "body.touch #ammo.ag .agPips{height:7px}" +
    "body.touch #ammo.ag.car{bottom:auto;top:calc(200px + env(safe-area-inset-top,0px))}" +
    // a portrait phone: the joystick ring reaches the middle; the right column is clear
    "@media (orientation:portrait) and (max-width:560px){body.touch #ammo.ag{left:auto;transform:none;align-items:flex-end;" +
      "right:calc(18px + env(safe-area-inset-right,0px));bottom:auto;top:calc(200px + env(safe-area-inset-top,0px))}}";

  function agEnsureStyle() {
    if (document.getElementById("ammoGaugeStyle")) return;
    const s = document.createElement("style");
    s.id = "ammoGaugeStyle";
    s.textContent = AG_CSS;
    (document.head || document.body).appendChild(s);
  }
  function agMake(tag, cls, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  // build the gauge into #ammo once (an element warlord/gunplay swapped in gets its own)
  function agOf(el) {
    if (el._ag) return el._ag;
    agEnsureStyle();
    el.textContent = "";
    el.classList.add("ag");
    const row = agMake("div", "agRow", el);
    const gun = agMake("img", "agGun", row);
    gun.alt = ""; gun.hidden = true;
    const lock = agMake("span", "agLock", row);
    lock.textContent = "◎"; lock.hidden = true;
    const mag = agMake("span", "agMag", row);
    const res = agMake("span", "agRes", row);
    const pips = agMake("div", "agPips", el);
    el._ag = { gun, lock, mag, res, pips, gunId: null, cap: -1, bar: null, fill: null, pipEls: [],
      magTxt: "", resTxt: "", cls: "", lit: -1, inTo: -1, nxF: -1, fillK: -1 };
    return el._ag;
  }
  function agSetCap(G, cap) {
    if (G.cap === cap) return;
    G.cap = cap;
    G.pips.textContent = ""; G.pipEls.length = 0; G.bar = G.fill = null;
    G.lit = -1; G.inTo = -1; G.nxF = -1; G.fillK = -1;
    if (cap > PIP_MAX) {
      G.pips.style.width = "";
      G.bar = agMake("div", "agBar", G.pips);
      G.bar.style.width = "150px";
      G.fill = agMake("div", "agFill", G.bar);
    } else if (cap > 0) {
      // one pip per round, the row as wide as the magazine is deep: a shotgun's
      // six are fat shells, a rifle's thirty are thin cartridges
      const each = cap <= 8 ? 11 : cap <= 20 ? 7.5 : 4.4;
      G.pips.style.width = Math.min(160, Math.round(cap * each)) + "px";
      for (let i = 0; i < cap; i++) G.pipEls.push(agMake("i", "agPip", G.pips));
    }
    G.mag.style.minWidth = String(cap).length + "ch";
  }
  // where the reload is in its own animation: 0 until the fresh magazine is in
  // the hand, 1 once it seats (CBZ.gunReload recipe; a shell, one shell)
  function agReloadFill(i) {
    if (!(fps.reloading > 0) || reloadWeapon !== i) return -1;
    const w = WEAPONS[i];
    const p = Math.max(0, Math.min(1, 1 - fps.reloading / Math.max(0.05, w.reload || fps.reloading)));
    const R = CBZ.gunReload && CBZ.gunReload.recipe ? CBZ.gunReload.recipe(weaponModels[i]) : null;
    const g0 = R && R.grab != null ? R.grab : 0.4, g1 = R && R.seat != null ? R.seat : 0.82;
    const u = Math.max(0, Math.min(1, (p - g0) / Math.max(0.05, g1 - g0)));
    return u * u * (3 - 2 * u);
  }
  function agRender(el, w) {
    const G = agOf(el);
    const i = fps.weapon, cap = Math.max(0, fps.mag | 0), ammo = Math.max(0, fps.ammo | 0), reserve = Math.max(0, fps.reserve | 0);
    agSetCap(G, cap);
    // the held gun's silhouette: the hotbar's own cached render
    const gid = weaponIdOf(i) || "";
    // (asked again until the photograph lands: city/itemicons.js shoots in idle time)
    if (G.gunId !== gid || (G.gun.hidden && G.iconV !== (CBZ.itemIconVersion | 0))) {
      G.gunId = gid; G.iconV = CBZ.itemIconVersion | 0;
      let src = "";
      try { src = (CBZ.itemIconGun && CBZ.itemIconGun(gid)) || ""; } catch (e) { src = ""; }
      if (src) G.gun.src = src;
      G.gun.hidden = !src;
    }
    const rocketSpec = w.explosive ? rocketAmmoSpec(w) : null;
    G.lock.hidden = !(rocketSpec && rocketSpec.homing);
    // reload: rounds coming in on the animation's clock
    const f = agReloadFill(i);
    const rl = f >= 0;
    const give = rl ? Math.max(0, Math.min(w.shellReload ? 1 : cap - ammo, reserve)) : 0;
    const inF = rl ? give * f : 0;
    const shownN = ammo + Math.floor(inF + 1e-6);
    const magTxt = String(shownN), resTxt = String(reserve - (shownN - ammo));
    if (G.magTxt !== magTxt) { G.magTxt = magTxt; G.mag.textContent = magTxt; }
    if (G.resTxt !== resTxt) { G.resTxt = resTxt; G.res.textContent = resTxt; }
    const lowN = cap > 2 ? Math.max(1, Math.ceil(cap * 0.25)) : 0;
    const cls = rl ? "rl" : ammo === 0 ? "dry" : ammo <= lowN ? "low" : "";
    if (G.cls !== cls) {
      if (G.cls) el.classList.remove(G.cls);
      if (cls) el.classList.add(cls);
      G.cls = cls;
    }
    if (G.fill) {
      const k = cap > 0 ? Math.min(1, (ammo + inF) / cap) : 0;
      const kk = Math.round(k * 400) / 400;
      if (G.fillK !== kk) { G.fillK = kk; G.fill.style.transform = "scaleX(" + kk + ")"; }
    } else if (G.pipEls.length) {
      // pips drain from the left: the row's right end is the round on top
      const P = G.pipEls, n = P.length;
      const lit = Math.min(n, shownN), inTo = rl ? lit : -1;
      const nx = rl && lit < n && lit < ammo + give ? Math.round((inF - Math.floor(inF + 1e-6)) * 20) / 20 : -1;
      if (G.lit !== lit || G.inTo !== inTo || G.nxF !== nx) {
        for (let p = 0; p < n; p++) {
          const slot = n - 1 - p;              // p-th round from the right
          const on = p < lit;
          const e = P[slot];
          const want = "agPip" + (on ? " on" : "") + (on && rl && p >= ammo ? " in" : "") + (p === lit && nx > 0 ? " nx" : "");
          if (e.className !== want) e.className = want;
          if (p === lit && nx > 0) e.style.setProperty("--f", String(nx));
        }
        G.lit = lit; G.inTo = inTo; G.nxF = nx;
      }
    }
  }
  function setAmmoHud() {
    const ammoEl = ammoHudEl();
    if (!ammoEl) return;
    syncAmmo();
    // A MELEE WEAPON HAS NO MAGAZINE: the shank never gets an ammo gauge.
    // Shown whenever a gun is the thing in your hands: aiming or not, first
    // person or third, in every game; never behind the wheel unless the gun is
    // out of the window, never dead, never with the city HUD hidden.
    const wAmmo = weapon();
    const P = CBZ.player;
    const inCar = !!(P && P.driving);
    const hudHidden = CBZ.game.mode === "city" && CBZ.cityCharPanel && CBZ.cityCharPanel.hudHidden && CBZ.cityCharPanel.hudHidden();
    if ((fps.active || shoulderActive() || CBZ.game.mode === "city" || carGun()) && armed() && !(wAmmo && wAmmo.melee) &&
        !(P && P.dead) && (!inCar || carGun()) && !hudHidden) {
      agRender(ammoEl, wAmmo);
      const car = inCar;
      if (ammoEl._agCar !== car) { ammoEl._agCar = car; ammoEl.classList.toggle("car", car); }
      if (ammoEl.style.display !== "flex") ammoEl.style.display = "flex";
    } else if (ammoEl.style.display !== "none") ammoEl.style.display = "none";
    setWeaponStrip();
  }

  // THE WEAPON STRIP IS GONE (2026-09-28). The guns you carry are drawn by
  // exactly one bar: systems/inventory.js's #hotbar, in every game, the city
  // included. This used to be a third
  // renderer (a text row, later a docked chip row) that other files spent
  // years hiding and re-parenting. The element stays in the page, empty.
  function setWeaponStrip() {
    if (stripEl && stripEl.style.display !== "none") { stripEl.innerHTML = ""; stripEl.style.display = "none"; }
  }

  // ---- raycast helpers ----
  function wallDistance(origin, dir, maxRange) {
    ray.set(origin, dir);
    ray.far = maxRange;
    const hits = CBZ.losRaycast ? CBZ.losRaycast(ray, CBZ.losBlockers) : ray.intersectObjects(CBZ.losBlockers, false);
    // A real opening has no wall mesh. A hit here belongs to the actual
    // frame, cover or masonry, even immediately behind a broken pane.
    let hit = hits.length ? hits[0] : null;
    /* THE STREET ENDS AT THE SHORE. The plane that stops rounds at the asphalt (city/props.js) runs on over
       the sea, half a metre above it, and nobody who swam could be hit. Over water it is air; a round goes
       a metre and a bit into the water and is spent there. */
    const street = CBZ._cityGroundRayPlane;
    if (street && dir.y < 0 && CBZ.game.mode === "city" && CBZ.cityWaterAt && CBZ.citySeaHeightAt && origin.y + dir.y * maxRange < street.position.y) {
      const t0 = Math.max(0, (street.position.y - origin.y) / dir.y), x = origin.x + dir.x * t0, z = origin.z + dir.z * t0;
      if (CBZ.cityWaterAt(x, z)) {
        if (hit && hit.object === street) hit = hits[1] || null;
        const end = Math.max(0, (CBZ.citySeaHeightAt(x, z) - origin.y) / dir.y) + 1.2;
        if (end < maxRange && !(hit && hit.distance < end)) hit = { distance: end, point: origin.clone().addScaledVector(dir, end), object: street, face: null };
      }
    }
    return hit;
  }

  // Long-lived wall wounds belong only to static architecture. A raycast can
  // also hit a parked/moving aircraft or other dynamic prop; stamping that
  // world-space point left a dark disc hanging in empty air after the object
  // moved — the filmed RPG "painting thin air" bug.
  function canLeaveBlastScar(hit) {
    let o = hit && hit.object;
    while (o) {
      const u = o.userData || {};
      if (u.aircraftDims || u.hijackable || u.craft || u.milKind || u.dynamic || u.transient) return false;
      o = o.parent;
    }
    return !!hit;
  }

  // Persistent wall pocks normally live in world space. A moving LOS blocker
  // (the Prison Escape keycard door / armory gate) is different: leaving its
  // pocks in the scene makes them hang across the empty doorway after the leaf
  // slides up. Mount only those marks on the mover that the ray actually hit;
  // gunfx.js converts the world hit into this parent's local frame.
  // World normal of the face a raycast struck (instanced meshes included),
  // turned to face the shooter. null when the hit carries no face.
  const _fnN = new THREE.Vector3(), _fnM3 = new THREE.Matrix3(), _fnM4 = new THREE.Matrix4(), _fnI = new THREE.Matrix4();
  const _fnOut = { x: 0, y: 0, z: 0 };
  function faceNormalOf(wh, shotDir) {
    const o = wh && wh.object;
    if (!o || !wh.face || !wh.face.normal || !o.matrixWorld) return null;
    _fnM4.copy(o.matrixWorld);
    if (o.isInstancedMesh && wh.instanceId != null) { o.getMatrixAt(wh.instanceId, _fnI); _fnM4.multiply(_fnI); }
    _fnM3.getNormalMatrix(_fnM4);
    _fnN.copy(wh.face.normal).applyMatrix3(_fnM3);
    if (_fnN.lengthSq() < 1e-8) return null;
    _fnN.normalize();
    if (shotDir && _fnN.x * shotDir.x + _fnN.y * shotDir.y + _fnN.z * shotDir.z > 0) _fnN.negate();
    _fnOut.x = _fnN.x; _fnOut.y = _fnN.y; _fnOut.z = _fnN.z;
    return _fnOut;
  }
  function wallWoundParent(hit) {
    let o = hit && hit.object;
    while (o && o !== CBZ.scene) {
      if (o.userData && o.userData.mover) return o;
      o = o.parent;
    }
    return null;
  }

  // ---- ray vs the CAR fleet (cars were invisible to bullets before this) ----
  // WHY: cars are the street furniture of every firefight — they must take the
  // round (panel hole, paint chips, engine damage) AND act as real cover so a
  // ped crouched behind a sedan is actually safe. Cheap sphere broad-phase per
  // car, then a slab test in the car's yaw-local frame; tracks WHICH face the
  // bullet entered so the decal/debris hug the actual panel.
  // `tFrom` (optional): only entries past this distance count — a round that
  // left one car by its far window looks for the next car from there.
  const NOBODYS = [], _carQ = new THREE.Quaternion(), _carV = new THREE.Vector3();
  function findCarHit(origin, dir, maxT, tFrom) {
    if (CBZ.game.mode !== "city" || !CBZ.cityCars) return null;
    const cars = CBZ.cityCars, peers = CBZ.netCars ? CBZ.netCars() : NOBODYS;      // (the other players', and the host's as a guest sees them: net/netcars.js)
    let best = null, bestT = maxT, bnx = 0, bny = 0, bnz = 0;
    for (let i = 0; i < cars.length + peers.length; i++) {
      const c = i < cars.length ? cars[i] : peers[i - cars.length];
      if (!c || c.dead || !c.group || (c.player && CBZ.player.driving)) continue;
      const dims = c.dims;
      const hy = dims ? dims.height * 0.5 : 0.95;
      const cx = c.pos.x, cy = (c.pos.y || 0) + hy, cz = c.pos.z;
      // broad phase: closest approach of the ray to the car centre
      const ox = cx - origin.x, oy = cy - origin.y, oz = cz - origin.z;
      const tc = ox * dir.x + oy * dir.y + oz * dir.z;
      const rad = (dims ? dims.length : 4.6) * 0.6 + 0.6;
      if (tc < -rad || tc - rad > bestT) continue;
      const px = ox - dir.x * tc, py = oy - dir.y * tc, pz = oz - dir.z * tc;
      if (px * px + py * py + pz * pz > rad * rad) continue;
      // narrow phase: slab test in the car's local frame (yaw = heading)
      const h = c.heading || 0, ch = Math.cos(h), sh = Math.sin(h);
      let lox = ch * -ox - sh * -oz, loy = -oy, loz = sh * -ox + ch * -oz;  // origin rel. centre, un-yawed
      let ldx = ch * dir.x - sh * dir.z, ldy = dir.y, ldz = sh * dir.x + ch * dir.z;
      // (on a hill the box lies as the car does: a level one had the wheels at its lower end hanging out under it, and rounds went by them)
      const Q = c.group.quaternion, leans = Math.abs(Q.x) + Math.abs(Q.z) > 0.02;
      if (leans) {
        _carQ.copy(Q).invert();
        _carV.set(origin.x - cx, origin.y - (c.pos.y || 0), origin.z - cz).applyQuaternion(_carQ); lox = _carV.x; loy = _carV.y - hy; loz = _carV.z;
        _carV.copy(dir).applyQuaternion(_carQ); ldx = _carV.x; ldy = _carV.y; ldz = _carV.z;
      }
      const hx = (dims ? dims.width : 2.2) * 0.5 + 0.05;
      const hz = (dims ? dims.length : 4.6) * 0.5 + 0.05;
      // Only a traversal through a previous window supplies a restart
      // distance. Starting every flight segment 5 cm late let a bullet
      // cross a panel near a seam and then count as already inside.
      let tmin = tFrom > 0 ? tFrom : 0, tmax = bestT, axis = -1, sign = 1;
      let miss = false;
      // x slab
      if (Math.abs(ldx) < 1e-8) { if (Math.abs(lox) > hx) continue; }
      else {
        let t0 = (-hx - lox) / ldx, t1 = (hx - lox) / ldx;
        if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
        if (t0 > tmin || (t0 === 0 && tmin === 0 && axis < 0)) { tmin = t0; axis = 0; sign = ldx > 0 ? -1 : 1; }
        if (t1 < tmax) tmax = t1;
        if (tmin > tmax) continue;
      }
      // y slab (box sits feet-to-roof: centre cy, half height hy)
      if (Math.abs(ldy) < 1e-8) { if (Math.abs(loy) > hy) miss = true; }
      else {
        let t0 = (-hy - loy) / ldy, t1 = (hy - loy) / ldy;
        if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
        if (t0 > tmin || (t0 === 0 && tmin === 0 && axis < 0)) { tmin = t0; axis = 1; sign = ldy > 0 ? -1 : 1; }
        if (t1 < tmax) tmax = t1;
        if (tmin > tmax) miss = true;
      }
      if (miss) continue;
      // z slab
      if (Math.abs(ldz) < 1e-8) { if (Math.abs(loz) > hz) continue; }
      else {
        let t0 = (-hz - loz) / ldz, t1 = (hz - loz) / ldz;
        if (t0 > t1) { const s = t0; t0 = t1; t1 = s; }
        if (t0 > tmin || (t0 === 0 && tmin === 0 && axis < 0)) { tmin = t0; axis = 2; sign = ldz > 0 ? -1 : 1; }
        if (t1 < tmax) tmax = t1;
        if (tmin > tmax) continue;
      }
      if (axis < 0 || tmin >= bestT) continue;   // started inside / not nearest
      // entry-face normal, yawed back to world
      const lnx = axis === 0 ? sign : 0, lny = axis === 1 ? sign : 0, lnz = axis === 2 ? sign : 0;
      best = c; bestT = tmin;
      if (leans) { _carV.set(lnx, lny, lnz).applyQuaternion(Q); bnx = _carV.x; bny = _carV.y; bnz = _carV.z; }
      else { bnx = ch * lnx + sh * lnz; bny = lny; bnz = -sh * lnx + ch * lnz; }
    }
    return best ? { car: best, dist: bestT, normal: { x: bnx, y: bny, z: bnz } } : null;
  }

  // ---- PANEL SHUDDER: a shot car's hull jolts for a beat -------------------
  // Tiny decaying rotation.x wobble on the deformable body mesh (crumpleCar
  // owns rotation.z/position — rotation.x is exclusively ours, restored to 0
  // when done so the wreck pose is untouched). Bounded to 6 live shudders.
  const shudders = [];
  function carShudder(car, cal) {
    const ud = car.group && car.group.userData;
    if (!ud || !ud.body) return;
    for (let i = 0; i < shudders.length; i++) {
      if (shudders[i].car === car) { shudders[i].t = 0; shudders[i].amp = Math.max(shudders[i].amp, 0.015 + cal * 0.02); return; }
    }
    if (shudders.length >= 6) {
      const old = shudders.shift();
      const oud = old.car.group && old.car.group.userData;
      if (oud && oud.body) oud.body.rotation.x = 0;
    }
    shudders.push({ car, t: 0, dur: 0.18, amp: 0.015 + cal * 0.02 });
  }

  // Hitboxes tuned to the ACTUAL character model (feet at y≈0): the head
  // cube sits ~y2.15, the torso ~y1.4, the legs ~y0.65. The head sphere is
  // checked FIRST and wins outright — if the ray passes through it the shot
  // is a headshot regardless of the body behind it, so aiming at the head
  // connects cleanly instead of the body "stealing" the hit.
  const HEAD_Y = 1.50, TORSO_Y = 1.00, LEG_Y = 0.46;

  // distance at which a ray ENTERS a sphere (or -1 if it misses)
  function sphereEntry(origin, dir, cx, cy, cz, r, maxT) {
    tmp.set(cx, cy, cz).sub(origin);
    const t = tmp.dot(dir);
    if (t > maxT + r) return -1;
    const perpSq = tmp.lengthSq() - t * t;
    if (perpSq > r * r) return -1;
    // Clip the sphere's interval to this forward sweep. A negative entry
    // can mean the whole body is behind the shot. Only an interval that
    // spans zero contains the muzzle (or the start of a later segment).
    const half = Math.sqrt(Math.max(0, r * r - perpSq));
    if (t + half < 0) return -1;
    const entry = Math.max(0, t - half);
    if (entry > maxT) return -1;
    return entry;
  }

  // ---- VEHICLE/AIRCRAFT OCCUPANTS as aim candidates ------------------------
  // OWNER: "if there's a person in a helicopter, autoscoping should scope for
  // the person in that helicopter, just like it works for a person in front of
  // me." The acquire stack (hit spheres, hot crosshair, CBZ.aimedActor
  // consumers) only scanned ON-FOOT lists, so people seated inside vehicles /
  // aircraft were invisible to it even when you could SEE them through the
  // real glass. Two halves, one flag:
  //   • findActorHit: a hidden-body actor seated in a LIVE car (hijackers and
  //     scripted riders use the `a.inCar = <car record>` convention) presents
  //     seated head/torso spheres at the cabin — the PERSON acquires, and car
  //     glass never blocks the snap (car meshes are not LOS blockers).
  //   • aimedActor: the police gunship/jets + civil planes join via their
  //     published ray tests, so aiming at a visible pilot acquires a live
  //     person-grade target.
  // DAMAGE IS UNCHANGED — exactly what a direct manual shot does today:
  // resolveShot already ray-tests the same craft (hull/canopy hit →
  // cityAircraftDamage / cityDamageCivilAircraft) and findCarHit clamps
  // cabin-bound rounds at the panel (the car takes the hit). No new damage
  // systems; the acquire just stops being blind to people inside vehicles.
  if (CBZ.CONFIG.AIM_VEHICLE_OCCUPANTS == null) CBZ.CONFIG.AIM_VEHICLE_OCCUPANTS = true;
  const OCC_HEAD_Y = 1.12, OCC_TORSO_Y = 0.78;   // seated heights above the cabin floor
  const occPoint = new THREE.Vector3();
  // one cached pseudo-record for aircraft crew: enough shape (kind/pos) for
  // generic consumers, deliberately WITHOUT char/vendor/relPlayer fields so
  // aim_dossier's person filter skips it instead of pinning UI to a proxy.
  const occPilot = { kind: "pilot", occupant: true, name: "Pilot", pos: new THREE.Vector3() };

  // Shots use only the weapon's hit volumes. Contact weapons keep their
  // wider swing, but never extend it onto a protected actor. Check the live
  // actor again for the HUD because pooled records can change identity.
  if (CBZ.CONFIG.AIM_CHILD_NO_ASSIST == null) CBZ.CONFIG.AIM_CHILD_NO_ASSIST = true;
  let aimChildSkips = 0;                       // telemetry: assists denied (childSafeStats' sibling)
  function childUnaided(a) {
    if (CBZ.CONFIG.AIM_CHILD_NO_ASSIST === false) return false;
    return !!(CBZ.isProtectedActor && CBZ.isProtectedActor(a));
  }
  CBZ.aimAssistAudit = function () {
    return { on: CBZ.CONFIG.AIM_CHILD_NO_ASSIST !== false, childSafe: !!CBZ.isProtectedActor, denied: aimChildSkips };
  };

  // hoisted scan context for findActorHit (avoids allocating a closure every call)
  let _ahOrigin = null, _ahDir = null, _ahMaxT = 0, _ahFlight = null;
  let _ahHrRaw = 0, _ahBrRaw = 0, _ahHrA = 0, _ahBrA = 0, _ahStrip = Infinity, _ahResolve = false;
  let _ahBestActor = null, _ahBestDist = 0, _ahBestHead = false, _ahBestOcc = false;
  // Remote players use the same poses for sight, cover and impact. Transform
  // the ray into each joint's frame. Its parameter stays in world metres,
  // including on scaled characters and during a sweep between two poses.
  const peerRay = new THREE.Vector3(), peerDir = new THREE.Vector3();
  const peerInv = new THREE.Matrix4(), partO = new THREE.Vector3(), partD = new THREE.Vector3();
  const peerShift = new THREE.Vector3();
  let peerHit, peerZone, peerBest;
  function bodyOval(node, y, xr, yr, zr, zone) {
    if (!node || node.visible === false || !(xr > 0 && yr > 0 && zr > 0)) return;
    node.updateWorldMatrix(true, false);
    peerInv.copy(node.matrixWorld).invert();
    partO.copy(peerRay).applyMatrix4(peerInv);
    const m = peerInv.elements, d = peerDir;
    partD.set(m[0]*d.x + m[4]*d.y + m[8]*d.z, m[1]*d.x + m[5]*d.y + m[9]*d.z, m[2]*d.x + m[6]*d.y + m[10]*d.z);
    partO.x /= xr; partO.y = (partO.y-y)/yr; partO.z /= zr;
    partD.x /= xr; partD.y /= yr; partD.z /= zr;
    const a = partD.lengthSq(), b = partO.dot(partD), c = partO.lengthSq()-1;
    if (!(a > 0) || (b >= 0 && c > 0)) return;
    const disc = b*b-a*c;
    if (disc < 0) return;
    const t = Math.max(0, (-b-Math.sqrt(disc))/a);
    if (t < peerBest) { peerBest = t; peerZone = zone; }
  }
  const peerParts = ["la","ra","ll","rl"], peerLimbs = ["armL","armR","legL","legR"];
  function peerBody(a, origin, dir, flight) {
    const ch = a.char, p = ch?.profile, parts = ch?.parts;
    if (!p || !ch.head || !parts?.ll || !parts.la || !ch.low || !(p.torsoH>0)) return false;
    peerBest = _ahBestDist; peerZone = null;
    peerRay.copy(origin); peerDir.copy(dir);
    // A wall behind a moving target limits the search distance, never
    // its velocity. Use the entire time step even at the gun's range cap.
    const shift = flight && flight.stepFraction > 0 && (flight.early ? a._strideAhead : a._strideDelta);
    if (shift) {
      peerRay.addScaledVector(shift, flight.remaining);
      peerDir.addScaledVector(shift, -flight.stepFraction/flight.span);
    }
    // The neck already scales the canonical 0.60 head along each axis.
    bodyOval(ch.head, 0, .302, .312, .311, "head");
    // Shoulder pivots are under the animated spine, leg pivots are not.
    const spine = parts.la.parent;
    const top = (parts.la.position.y + parts.ra.position.y)*.5, hip = top - p.torsoH*.84;
    const depth = p.torsoD*.54, width = p.torsoW*.54, trunk = top-hip;
    bodyOval(spine, hip+trunk*.72, width, trunk*.49, depth, "chest");
    bodyOval(spine, hip+trunk*.20, width*.91, trunk*.43, depth*.93, "abdomen");
    // Bridge the collar and the chin even as the head turns.
    bodyOval(ch.head, -.38, .20, .22, .21, "neck");
    for (let i=0; i<4; i++) {
      const k=peerParts[i], arm=i<2, upper=arm?p.armUp:p.legUp, lower=arm?p.armLo:p.legLo;
      const radius=(arm?p.armW:p.legW)*.53;
      bodyOval(parts[k], -upper*.48, radius, upper*.56+radius*.30, radius, peerLimbs[i]);
      bodyOval(ch.low[k], -lower*.49, radius*.91, lower*.55+radius*.32, radius, peerLimbs[i]);
    }
    if (peerZone) {
      _ahBestActor = peerHit = a; _ahBestDist = peerBest; _ahBestOcc = false; _ahBestHead = peerZone === "head";
      peerShift.set(0,0,0);
      if (shift) peerShift.copy(shift).multiplyScalar(flight.remaining - flight.stepFraction*peerBest/flight.span);
    }
    return true;
  }
  let peerShape = false, peerBestZone;
  function _scanActors(list) {
    if (!list) return;
    const origin = _ahOrigin, dir = _ahDir, maxT = _ahMaxT;
    const hrRaw = _ahHrRaw, brRaw = _ahBrRaw, hrA = _ahHrA, brA = _ahBrA, strip = _ahStrip;
    const swing = hrA > hrRaw;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a || a.dead || a.escaped || !a.group) continue;
      if (!a._npcAttached) {
        if (a.group.visible === false) {
          if (!a.inCar) continue;
        } else {
          const p = a.group.position;
          const pad = a.animal ? 12.0 : 2.5;
          const rx = p.x - origin.x, ry = (p.y || 0) + 1.0 - origin.y, rz = p.z - origin.z;
          const maxReach = _ahBestDist + pad;
          if (rx * rx + rz * rz > maxReach * maxReach) continue;
          if (rx * dir.x + ry * dir.y + rz * dir.z < -pad) continue;
          if (!a.animal && Math.abs(rx * dir.z - rz * dir.x) > strip) continue;
        }
      }
      // A LIVING MAN ON THE FLOOR (knocked out, shot down, tased) is a body
      // lying there, not a standing silhouette: the round is tested against
      // the rig itself, the same way a corpse is (lyingBodyEntry below)
      // (a body held in a seat is sitting, whatever a stale fall/KO flag says)
      if (!a._npcAttached && lyingLiving(a)) {
        if (a.group.visible === false) continue;
        const ld0 = lyingBodyEntry(origin, dir, a, _ahBestDist, !!_ahResolve);
        if (ld0 >= 0 && ld0 < _ahBestDist) { _ahBestActor = a; _ahBestDist = ld0; _ahBestHead = _corpseHead; _ahBestOcc = false; }
        continue;
      }
      let hr = hrA, br = brA;
      // a body ATTACHED in a seat is tested at its real seated head (the
      // branch below) whether or not the renderer culled it this frame; the
      // hidden-body car stack (fixed sedan heights) is for riders with no rig.
      if (a.group.visible === false && !a._npcAttached) {
        // SEATED OCCUPANT (hidden body, live vehicle): only LIVE riders whose
        // record links the actual car object. (AIM_VEHICLE_OCCUPANTS)
        if (CBZ.CONFIG.AIM_VEHICLE_OCCUPANTS === false) continue;
        const car = a.inCar;
        if (!car || typeof car !== "object" || !car.pos || car.dead) continue;
        if (car.bulletproof) continue;               // armoured glass: the panel takes it (city/los.js)
        // an invisible ped is USUALLY just culled, so the protection question
        // is asked only after the occupant checks prove there is a target here
        if (swing && childUnaided(a)) { aimChildSkips++; hr = hrRaw; br = brRaw; }
        const cy = car.pos.y || 0;
        // refresh the rider's dead-while-driving pos so anything reading it
        // (overhead tags, map dots) points at the car, not the sidewalk spot
        // where they got in (eject rewrites it from car.pos anyway).
        if (a.pos && a.pos.set) a.pos.set(car.pos.x, cy, car.pos.z);
        const ohd = sphereEntry(origin, dir, car.pos.x, cy + (car.headY || OCC_HEAD_Y), car.pos.z, hr, maxT);
        if (ohd >= 0 && ohd < _ahBestDist) { _ahBestActor = a; _ahBestDist = ohd; _ahBestHead = true; _ahBestOcc = true; continue; }
        const otd = sphereEntry(origin, dir, car.pos.x, cy + (car.headY ? car.headY - 0.34 : OCC_TORSO_Y), car.pos.z, br, maxT);
        if (otd >= 0 && otd < _ahBestDist) { _ahBestActor = a; _ahBestDist = otd; _ahBestHead = false; _ahBestOcc = true; }
        continue;
      }
      // SEATED-IN-PARENT actor (aircraft cabin/cockpit — npclife attach):
      // group.position is PLANE-LOCAL, so the standing sphere stack below
      // would test empty air near the parent's local origin — these people
      // were simply absent from the bullet's world (owner: "you can't shoot
      // them"). Use the world-pos mirror npclife syncs every tick plus the
      // LIVE head world point, and hang a seated-height body stack off that
      // head so the spheres self-adapt to whichever seat pose variant posed
      // the rig. (CHAR_SEATED_HITTABLE)
      if (a._npcAttached) {
        if (CBZ.CONFIG.CHAR_SEATED_HITTABLE === false) continue;
        if (a.inCar && a.inCar.bulletproof && !a.inCar.dead) continue;   // armoured glass (city/los.js)
        const ap = a.pos;
        if (!ap) continue;
        if (swing && childUnaided(a)) { aimChildSkips++; hr = hrRaw; br = brRaw; }
        let hx = ap.x, hy = ap.y + 0.95, hz = ap.z;   // fallback: seated head guess
        const hm = a.char && a.char.head;
        if (hm && hm.getWorldPosition) { hm.getWorldPosition(occPoint); hx = occPoint.x; hy = occPoint.y; hz = occPoint.z; }
        const shd = sphereEntry(origin, dir, hx, hy, hz, hr, maxT);
        if (shd >= 0 && shd < _ahBestDist) { _ahBestActor = a; _ahBestDist = shd; _ahBestHead = true; _ahBestOcc = false; continue; }
        const oy = Math.max(0.4, hy - ap.y);          // head height above the seat anchor
        const std = sphereEntry(origin, dir, (hx + ap.x) / 2, ap.y + oy * 0.5, (hz + ap.z) / 2, br, maxT);
        const sld = sphereEntry(origin, dir, ap.x, ap.y + oy * 0.18, ap.z, br * 0.82, maxT);
        const sbd = Math.min(std < 0 ? Infinity : std, sld < 0 ? Infinity : sld);
        if (sbd < _ahBestDist) { _ahBestActor = a; _ahBestDist = sbd; _ahBestHead = false; _ahBestOcc = false; }
        continue;
      }
      // AN ANIMAL IS ITS MESH (city/animal_body.js): not the human sphere
      // stack, which put a rabbit's "body" a metre above it. A round lands on
      // the drawn, posed body. The reticle asks the measured box.
      if (a.animal && CBZ.animalBody) {
        const ah = CBZ.animalBody.ray(a, origin, dir, _ahBestDist, !!_ahResolve, _ahResolve ? 0 : (brA - brRaw));
        if (ah !== undefined) {
          if (ah && ah.t < _ahBestDist) { _ahBestActor = a; _ahBestDist = ah.t; _ahBestHead = ah.head; _ahBestOcc = false; }
          continue;
        }
      }
      if (peerShape && a.netKind === "player" && peerBody(a, origin, dir, _ahFlight)) {
        if (peerHit === a) peerBestZone = peerZone;
        continue;
      }
      const gp = a.group.position, gy = gp.y || 0;
      // (a._hitY: a gun-game opponent says where his head really is, leaning,
      // on his hip or in a roll; the chest is most of the way up to it)
      const off = a._hitY > 0, HY = off ? a._hitY : HEAD_Y, TY = off ? a._hitY * 0.64 : TORSO_Y;
      const HX = off ? gp.x + a._hitX : gp.x, HZ = off ? gp.z + a._hitZ : gp.z, TX = off ? gp.x + a._hitX * 0.6 : gp.x, TZ = off ? gp.z + a._hitZ * 0.6 : gp.z;
      // (or on a knee, bent down, leaning out, flat: entities/soldier.js. His head is where it is
      // drawn, and there is nothing in the air above it)
      let tx = TX, tz = TZ, hY = gy + HY, tY = gy + TY, lY = gy + LEG_Y, hX = HX, hZ = HZ;
      if (!off && a.char && a.char.head && CBZ.soldier && CBZ.soldier.folded(a.char)) {
        const he = a.char.head.matrixWorld.elements, up = Math.max(0.2, he[13] - gy);
        hX = he[12]; hY = he[13]; hZ = he[14]; tx = (hX + tx) / 2; tz = (hZ + tz) / 2; tY = gy + up * 0.56; lY = gy + Math.min(LEG_Y, up * 0.28);
      }
      let hd = sphereEntry(origin, dir, hX, hY, hZ, hrA, maxT);
      let td = sphereEntry(origin, dir, tx, tY, tz, brA, maxT);
      let ld = sphereEntry(origin, dir, gp.x, lY, gp.z, brA * 0.82, maxT);
      if (!((hd >= 0 && hd < _ahBestDist) || (td >= 0 && td < _ahBestDist) || (ld >= 0 && ld < _ahBestDist))) continue;
      if (swing && childUnaided(a)) {
        aimChildSkips++;
        // protected: re-test at the bare silhouette — only a literal hit counts
        hd = sphereEntry(origin, dir, hX, hY, hZ, hrRaw, maxT);
        td = sphereEntry(origin, dir, tx, tY, tz, brRaw, maxT);
        ld = sphereEntry(origin, dir, gp.x, lY, gp.z, brRaw * 0.82, maxT);
      }
      // HEAD first — small high sphere, takes priority
      if (hd >= 0 && hd < _ahBestDist) { _ahBestActor = a; _ahBestDist = hd; _ahBestHead = true; _ahBestOcc = false; continue; }
      // BODY — torso + legs spheres
      const bd = Math.min(td < 0 ? Infinity : td, ld < 0 ? Infinity : ld);
      if (bd < _ahBestDist) { _ahBestActor = a; _ahBestDist = bd; _ahBestHead = false; _ahBestOcc = false; }
    }
  }
  // `resolve` = this trace is a round landing (not the reticle asking): a
  // crowd member it strikes becomes a real body on this call (crowdstore
  // realize) and the round lands on that rig like on anyone
  function findActorHit(origin, dir, maxT, w, resolve, outRes, flight) {
    const hrRaw = (w.headRadius || 0.33), brRaw = (w.bodyRadius || BODY_R);
    // Switching views must not turn a near miss into a hit. Only an actual
    // melee swing has lateral reach beyond the weapon's ray.
    const shoulderSwing = w.melee && shoulderActive();
    const eyeSwing = w.melee && fps.active;
    const hrA = hrRaw + (shoulderSwing ? 0.22 : eyeSwing ? 0.13 : 0);
    const brA = brRaw + (shoulderSwing ? 0.40 : eyeSwing ? 0.16 : 0);
    // All on-foot hit spheres share the same horizontal centre. The downed
    // test also starts with a 2.4 m sphere at that centre. Reject obvious
    // misses using distance to the ray's ground projection before inspecting
    // the pose. Occupants and animals have separate world-space hit tests.
    const horizontal = dir.x * dir.x + dir.z * dir.z;
    _ahOrigin = origin; _ahDir = dir; _ahMaxT = maxT; _ahFlight = flight;
    _ahHrRaw = hrRaw; _ahBrRaw = brRaw; _ahHrA = hrA; _ahBrA = brA;
    _ahStrip = horizontal + dir.y * dir.y <= 1.000000000001
      ? Math.sqrt(horizontal) * (Math.max(2.4, hrA, brA) + 0.001) : Infinity;
    _ahResolve = !!resolve;
    peerHit = null; peerShape = !w.melee && !!CBZ.net?.active;
    _ahBestActor = null; _ahBestDist = maxT; _ahBestHead = false; _ahBestOcc = false;
    if (CBZ.game.mode === "city") { _scanActors(CBZ.cityPeds); _scanActors(CBZ.cityCops); if (CBZ.cityMedics) _scanActors(CBZ.cityMedics); if (CBZ.cityWildlife) _scanActors(CBZ.cityWildlife); if (CBZ.cityArmy) _scanActors(CBZ.cityArmy); }   // same gun, city targets (wildlife are huntable too)
    // THE ISLANDS (CBZ.economyMode): the street is Gang City's people and
    // police (city/peds.js, city/police.js run on the island in force), the
    // sea's animals, and the few island bodies still survival's (a boat's crew)
    else if (econWorld()) { _scanActors(CBZ.cityPeds); _scanActors(CBZ.cityCops); if (CBZ.cityMedics) _scanActors(CBZ.cityMedics); if (CBZ.cityWildlife) _scanActors(CBZ.cityWildlife); _scanActors(CBZ.bots); }
    else { _scanActors(CBZ.guards); _scanActors(CBZ.npcs); if (islandShots()) _scanActors(CBZ.bots); }   // the island games' people
    // multiplayer: remote player avatars + host-synced puppet NPCs are real targets
    if (CBZ.net && CBZ.net.active && CBZ.net.targetList) _scanActors(CBZ.net.targetList(true));
    // THE CROWDS (entities/crowdstore.js): every rally, march and grandstand
    // is rows of the one store; a round is tested against every body's
    // capsule through its spatial hash and competes on distance like anyone
    let crowdRow = -1;
    if (CBZ.crowds && CBZ.crowds.ray) {
      const cr = CBZ.crowds.ray(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, _ahBestDist);
      if (cr && cr.dist < _ahBestDist) {
        const real = resolve && CBZ.crowds.realize ? CBZ.crowds.realize(cr.row, "shot") : null;
        if (real) { _ahBestActor = real; crowdRow = -1; _ahBestDist = cr.dist; _ahBestHead = cr.head; _ahBestOcc = false; }
        else { _ahBestActor = null; crowdRow = cr.row; _ahBestDist = cr.dist; _ahBestHead = cr.head; _ahBestOcc = false; }
      }
    }
    if (!_ahBestActor && crowdRow < 0) return null;
    if (outRes) {
      outRes.actor = _ahBestActor; outRes.crowdRow = crowdRow >= 0 ? crowdRow : null;
      outRes.occupant = _ahBestOcc; outRes.dist = _ahBestDist; outRes.head = _ahBestHead;
      outRes.point.copy(origin).addScaledVector(dir, _ahBestDist);
      return outRes;
    }
    const result = { actor: _ahBestActor, crowdRow: crowdRow >= 0 ? crowdRow : null, occupant: _ahBestOcc, dist: _ahBestDist, head: _ahBestHead, point: origin.clone().addScaledVector(dir, _ahBestDist) };
    if (peerHit && peerHit === _ahBestActor) {
      result.vitalZone = peerBestZone;
      result.peerZone = peerLimbs.includes(peerBestZone) ? "limb" : "torso";
      if (peerShift.lengthSq() > 0) result.bodyPoint = result.point.clone().add(peerShift);
    }
    return result;
  }

  // ---- ray vs the DOWNED (every game) ----------------------------------------
  // OWNER: you must be able to keep shooting a corpse — more holes, it reacts.
  // findActorHit deliberately skips dead actors (so a live target isn't blocked
  // by a body in front of it); this is its dead-only twin. A corpse lies PRONE,
  // so the standing head/torso/leg spheres don't fit — instead we test a couple
  // of low, fat spheres around the body's settled root (group.position tracks the
  // ragdoll). Returns the nearest dead actor + whether the hit landed up near the
  // head end (for the decap read). The other games test the lying rig itself.
  const CORPSE_R = 0.62;        // prone body is a low fat sausage
  // a living man lying on the floor: knocked out / down (a.ko, the prison and
  // city brains), in the keyed fall (meleeposes), in his collapse (bodyfall),
  // or sunbathing / sleeping on a towel, bed, or lounger (propuse / moves_posture)
  function lyingLiving(a) {
    if (!a || a.dead) return false;
    if (a.ko > 0) return true;
    if (a._propLie || (a.char && a.char.lying)) return true;
    const f = a.char && a.char.fall;
    if (f && f.on && f.phase !== "getup") return true;
    return !!(a._bf && a._bf.on);
  }
  /* EVERY OTHER GAME: the body lies where its collapse put it
     (systems/bodyfall.js), and the rig knows where its head and hips are, so
     the round is tested against the body itself: five spheres from the head
     through the hips and on down the legs. Returns the entry distance, and
     sets _corpseHead when the nearest sphere was the head. */
  const _cH = new THREE.Vector3(), _cP = new THREE.Vector3();
  let _corpseHead = false;
  function lyingBodyEntry(origin, dir, a, maxT, forceWorld) {
    const ch = a.char;
    if (!ch || !ch.head || !ch.parts || !ch.parts.ll || !ch.parts.rl) return -1;
    const gp = a._npcAttached && a.pos ? a.pos : a.group.position;
    // cheap reject: a prop-lying rig has its root at its FEET so the head sits ~1.8 m away
    if (sphereEntry(origin, dir, gp.x, (gp.y || 0) + 0.4, gp.z, 2.4, maxT) < 0) return -1;
    if (forceWorld !== false) a.group.updateMatrixWorld(true);
    ch.head.getWorldPosition(_cH);
    ch.parts.ll.getWorldPosition(_cP);
    const hx = _cP.x, hy = _cP.y, hz = _cP.z;
    ch.parts.rl.getWorldPosition(_cP);
    _cP.set((hx + _cP.x) / 2, (hy + _cP.y) / 2, (hz + _cP.z) / 2);   // the pelvis
    let bd = -1;
    _corpseHead = false;
    // 0 = head, 1 = chest/shoulders (kept clear of the skull so headshots don't
    // get swallowed by an oversized chest sphere), 2 = pelvis, 3 = thighs, 4 = shins
    const TS = [0.0, 0.58, 1.0, 1.48, 1.95];
    const RS = [0.21, 0.23, 0.26, 0.22, 0.20];
    for (let i = 0; i < 5; i++) {
      const t = TS[i];
      const x = _cH.x + (_cP.x - _cH.x) * t, y = _cH.y + (_cP.y - _cH.y) * t, z = _cH.z + (_cP.z - _cH.z) * t;
      const d = sphereEntry(origin, dir, x, y, z, RS[i], maxT);
      if (d >= 0 && (bd < 0 || d < bd)) { bd = d; _corpseHead = i === 0; }
    }
    return bd;
  }
  // Mesh-accurate corpse raycast: tests the corpse's ACTUAL posed rig meshes
  // (head, torso, pelvis, arms, legs, hands, shoes) in EVERY mode — city,
  // prison, survival, warlord — so aiming at a lying corpse's head, chest,
  // arms or legs lands the bullet hole EXACTLY where the crosshair aimed!
  const _corpseRay = new THREE.Raycaster(), _corpseHits = [];
  _corpseRay.layers.enableAll();
  const _bpS = new THREE.Sphere(), _bpR = new THREE.Ray(), _bpM = new THREE.Matrix4(), _bpV = new THREE.Vector3(), _bpAt = new THREE.Vector3(), POSED = new WeakMap();
  // the corners of a panel: as they lie, or with the face he makes put in (kept until he makes another one); null: ask the library
  function cornersOf(m) {
    const g = m.geometry, a = g.attributes.position, W = m.morphTargetInfluences, T = g.morphAttributes && g.morphAttributes.position;
    if (!a || a.isInterleavedBufferAttribute || a.normalized || a.itemSize !== 3 || m.isSkinnedMesh || Array.isArray(m.material) || m.raycast !== THREE.Mesh.prototype.raycast) return null;
    const A = a.array; if (!A || !T || !W || !W.some((w) => w !== 0)) return A || null;
    const had = POSED.get(m), n = T.length; if (had && had.A === A && had.ver === a.version && had.n === n && had.W.every((w, i) => w === W[i])) return had.P;
    const P = new Float64Array(a.count * 3), rel = g.morphTargetsRelative, on = [];
    for (let k = 0; k < n; k++) if (W[k] !== 0) { const q = T[k]; const whole = !q.normalized ? 0 : q.array instanceof Int16Array ? 32767 : q.array instanceof Int8Array ? 127 : -1; if (q.isInterleavedBufferAttribute || !q.array || whole < 0) return null; on.push(W[k], q.array, whole); }
    for (let i = 0; i < P.length; i++) {
      const v = A[i]; let add = 0;
      for (let k = 0; k < on.length; k += 3) { let d = on[k + 1][i]; if (on[k + 2]) d = Math.max(d / on[k + 2], -1); add += (rel ? d : d - v) * on[k]; }
      P[i] = v + add;
    }
    POSED.set(m, { A: A, ver: a.version, n: n, W: W.slice(), P: P });
    return P;
  }
  /* ONE PANEL OF A BODY UNDER THE LINE. -> how far to the nearest place on it (and _bpAt), or -1. The library's own sums in their
     own order (Mesh.raycast, Ray.intersectTriangle), on the rows of numbers as they lie. It asked every row anew for every corner
     and made an object of every hit: 2 ms a body, and a picture of a fight draws three such lines past everybody who lies there. */
  function panelRay(m, origin, dir, near, far) {
    const g = m.geometry, P = cornersOf(m);
    if (!P) {
      _corpseRay.ray.origin.copy(origin); _corpseRay.ray.direction.copy(dir); _corpseRay.near = near; _corpseRay.far = far; _corpseHits.length = 0;
      _corpseRay.intersectObject(m, false, _corpseHits);
      const h = _corpseHits[0]; _corpseHits.length = 0; if (!h) return -1;
      _bpAt.copy(h.point); return h.distance;
    }
    if (!g.boundingSphere) g.computeBoundingSphere();
    _bpS.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
    _bpR.origin.copy(origin); _bpR.direction.copy(dir); _bpR.recast(near);
    if (!_bpS.containsPoint(_bpR.origin) && (_bpR.intersectSphere(_bpS, _bpV) === null || _bpR.origin.distanceToSquared(_bpV) > (far - near) * (far - near))) return -1;
    _bpR.origin.copy(origin); _bpR.direction.copy(dir); _bpR.applyMatrix4(_bpM.copy(m.matrixWorld).invert());
    if (g.boundingBox && !_bpR.intersectsBox(g.boundingBox)) return -1;
    // the axis it runs along most, and the other two
    const o = _bpR.origin, d = _bpR.direction, D = [d.x, d.y, d.z], O = [o.x, o.y, o.z], ax = Math.abs(d.x), ay = Math.abs(d.y), az = Math.abs(d.z);
    const c = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2, turn = c === 1 ? [2, 0] : c === 0 ? [1, 2] : [0, 1], a = D[c] >= 0 ? turn[0] : turn[1], b = D[c] >= 0 ? turn[1] : turn[0], T = D[c];
    if (T === 0) return -1;
    const G = D[a] / T, Q = D[b] / T, k = 1 / T, Oa = O[a], Ob = O[b], Oc = O[c];
    const side = m.material.side, cull = side !== THREE.DoubleSide, back = side === THREE.BackSide, I = g.index ? g.index.array : null, R = g.drawRange;
    const end = Math.min(I ? g.index.count : g.attributes.position.count, R.start + R.count);
    let best = Infinity, dist = -1;
    for (let t = Math.max(0, R.start); t < end; t += 3) {
      const i1 = (I ? I[t + 1] : t + 1) * 3; let i0 = (I ? I[t] : t) * 3, i2 = (I ? I[t + 2] : t + 2) * 3; if (back) { const q = i0; i0 = i2; i2 = q; }
      const F = P[i0 + c] - Oc, B = P[i1 + c] - Oc, C = P[i2 + c] - Oc;
      const x0 = P[i0 + a] - Oa - G * F, y0 = P[i0 + b] - Ob - Q * F, x1 = P[i1 + a] - Oa - G * B, y1 = P[i1 + b] - Ob - Q * B, x2 = P[i2 + a] - Oa - G * C, y2 = P[i2 + b] - Ob - Q * C;
      const u = x2 * y1 - y2 * x1, v = x0 * y2 - y0 * x2, w = x1 * y0 - y1 * x0;
      if (cull ? u < 0 || v < 0 || w < 0 : (u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
      const H = u + v + w; if (H === 0) continue;
      const s = k * (u * F + v * B + w * C); if (H > 0 ? s < 0 : s > 0) continue;
      const at = s / H; if (!(at < best)) continue;
      const l = origin.distanceTo(_bpV.copy(o).addScaledVector(d, at).applyMatrix4(m.matrixWorld)); if (l < near || l > far) continue;
      best = at; dist = l; _bpAt.copy(_bpV);
    }
    return dist;
  }
  const _corpsePartSlots = ["head", "torso", "pelvis", "arms", "armsLower", "legs", "legsLower", "hands", "shoes"];
  let _corpsePart = null;
  let _corpsePoint = null;
  function corpseMeshEntry(origin, dir, a, maxT) {
    const ch = a.char;
    const g = a.group;
    if (!g || g.visible === false || !g.parent) return -1;
    const gp = a._npcAttached && a.pos ? a.pos : g.position;      // (in a seat his group stands in the car's own metres)
    let cx = gp.x, cy = (gp.y || 0) + 0.35, cz = gp.z;
    const rpts = CBZ.ragdollPoints ? CBZ.ragdollPoints(a) : null;
    if (rpts && rpts.length >= 15) {
      cx = (rpts[9] + rpts[12]) * 0.5;
      cy = (rpts[10] + rpts[13]) * 0.5;
      cz = (rpts[11] + rpts[14]) * 0.5;
    }
    // Cheap broadphase reject (a 2 m tall corpse lying flat fits well inside r = 2.4 m)
    if (sphereEntry(origin, dir, cx, cy, cz, 2.4, maxT) < 0) return -1;
    const S = ch && ch.skinSlots;
    if (!S) {
      _corpsePart = null;
      _corpsePoint = null;
      return lyingBodyEntry(origin, dir, a, maxT);
    }
    g.updateMatrixWorld(true);
    let best = Infinity, on = null, at = null;
    for (let s = 0; s < _corpsePartSlots.length; s++) {
      const name = _corpsePartSlots[s];
      if (name === "head" && a._decapped) continue;
      const list = S[name];
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        const m = list[j];
        if (!m || !m.isMesh || !m.geometry) continue;
        let vis = true;
        for (let q = m; q && q !== g; q = q.parent) { if (q.visible === false) { vis = false; break; } }
        if (!vis) continue;
        // Intersect ONLY this rig part's own geometry, never the wound decals it carries
        const d = panelRay(m, origin, dir, 0.01, Math.min(maxT, best));
        if (d >= 0 && d < best) { best = d; on = m; at = (at || new THREE.Vector3()).copy(_bpAt); }
      }
    }
    if (!on) {
      // Fallback for Blender/skinned people or missing skinSlot panels
      if (ch._people) {
        _corpsePart = null; _corpsePoint = null;
        return lyingBodyEntry(origin, dir, a, maxT);
      }
      return -1;
    }
    _corpsePart = on;
    _corpsePoint = at;
    _corpseHead = !!(S.head && S.head.indexOf(on) >= 0);
    return best;
  }
  const _cpSeen = new Set();
  let _cpOrigin = null, _cpDir = null, _cpBest = null, _cpBestDist = 0, _cpBestHead = false, _cpBestPart = null, _cpBestPoint = null;
  function _scanBody(list) {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a || !a.dead || a.escaped || a.culled || !a.group || a.group.visible === false || _cpSeen.has(a)) continue;
      _cpSeen.add(a);
      const d = corpseMeshEntry(_cpOrigin, _cpDir, a, _cpBestDist);
      if (d >= 0 && d < _cpBestDist) {
        _cpBest = a; _cpBestDist = d; _cpBestHead = _corpseHead;
        _cpBestPart = _corpsePart; _cpBestPoint = _corpsePoint;
      }
    }
  }
  function findCorpseHit(origin, dir, maxT, outRes) {
    _cpOrigin = origin; _cpDir = dir;
    _cpBest = null; _cpBestDist = maxT; _cpBestHead = false; _cpBestPart = null; _cpBestPoint = null;
    _cpSeen.clear();
    if (econWorld()) {
      _scanBody(CBZ.cityPeds); _scanBody(CBZ.cityCops); _scanBody(CBZ.cityMedics);
      if (CBZ.corpses) _scanBody(CBZ.corpses.list);
    } else {
      _scanBody(CBZ.guards); _scanBody(CBZ.npcs);
      if (CBZ.corpses) _scanBody(CBZ.corpses.list);
      _scanBody(CBZ.corpseTargets);
    }
    _cpSeen.clear();
    if (!_cpBest) return null;
    if (outRes) {
      outRes.corpse = _cpBest; outRes.dist = _cpBestDist; outRes.head = _cpBestHead; outRes.part = _cpBestPart;
      if (_cpBestPoint) outRes.point.copy(_cpBestPoint);
      else outRes.point.copy(origin).addScaledVector(dir, _cpBestDist);
      return outRes;
    }
    return {
      corpse: _cpBest, dist: _cpBestDist, head: _cpBestHead, part: _cpBestPart,
      point: _cpBestPoint || origin.clone().addScaledVector(dir, _cpBestDist),
    };
  }

  // who sits behind the door it came through: painted, real, or dead there already
  function throughDoor(door, w, o, d, done) {
    const c = door.car, mine = (a) => !!a && (a.inCar === c || a._occCar === c || a._riding === c);
    const s = CBZ.carSeatRay ? CBZ.carSeatRay(c, o.x, o.y, o.z, d.x, d.y, d.z, door.tIn, door.tOut) : null;
    let hit = findActorHit(o, d, door.tOut, w, false); if (hit && !mine(hit.actor)) hit = null;
    if (s && (!hit || s.t < hit.dist)) hit = { actor: null, seat: { car: c, seat: s.seat, dist: s.t, head: s.head }, occupant: true, dist: s.t, head: s.head, point: o.clone().addScaledVector(d, s.t) };
    if (!hit) { hit = findCorpseHit(o, d, door.tOut, null); if (hit && !mine(hit.corpse)) hit = null; }
    if (!hit) return null;
    hit.thru = 0.8; hit.door = door;      // (two sheets of a millimetre take little off a rifle's round: at a wall's 0.45 six of them in the chest let him drive on)
    return done(hit);
  }
  /* `reach` (optional) is how far THIS trace looks, in metres. It exists
     because a flown bullet resolves one frame-length SEGMENT at a time — the
     weapon's whole `range` is the wrong question for a 15 m step — and it
     defaults to w.range, so every hitscan caller is byte-identical. */
  function resolveShot(w, dir, rayOrigin, reach, resolve, outSlot, flight) {
    const doResolve = resolve !== false;
    eye.copy(rayOrigin || CBZ.camera.position);
    const far = reach > 0 ? reach : w.range;
    const wall = wallDistance(eye, dir, far);
    let maxT = wall ? Math.max(0.1, wall.distance - 0.04) : far;
    // CARS are hard cover AND targets: the nearest car along the ray clamps the
    // search so a ped ducked behind a sedan is safe — the panel eats the round.
    // EXCEPT THE GLASS (vehicles.js carGlassRay): a round that meets a car
    // through its side/end windows goes on into the cabin and finds whoever is
    // sitting there — a real rig through findActorHit below, a seat still
    // drawn as one cheap body through carSeatRay — and, if it misses them, out
    // the far glass to the next thing, or into the seats/floor/roof where it
    // stops. Under the beltline and through the roof the panel still eats it.
    let carHit = findCarHit(eye, dir, maxT);
    let carGlass = null, seatHit = null, panelCar = null, door = null;
    if (outSlot) outSlot.carGlass.length = 0;
    for (let k = 0; carHit && k < 3; k++) {
      const bare = CBZ.carOpenRay ? CBZ.carOpenRay(carHit.car, eye, dir, carHit.dist, maxT) : undefined;      // (a motorcycle, a boat: its metal, not the box round it)
      if (bare === null) { carHit = findCarHit(eye, dir, maxT, carHit.dist + 0.01); continue; }
      if (bare !== undefined) { carHit.dist = bare; maxT = Math.max(0.02, bare - 0.01); break; }
      const gp = CBZ.carGlassRay ? CBZ.carGlassRay(carHit.car, eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, carHit.dist) : null;
      // A DOOR IS THIN SHEET: a full-bore round goes on through it, spent (the rule of
      // every thin wall, PENETRATION below); a pistol's, a pellet, stays in it
      if (!gp && !outSlot && doResolve && !w.pellets && !w.nonlethal && !w.melee && caliber(w) >= PEN_MIN_CAL && CBZ.carDoorRay) {
        const q = CBZ.carDoorRay(carHit.car, eye.x, eye.y, eye.z, dir.x, dir.y, dir.z);
        // (a flown round asks a step at a time: who sits behind the sheet is asked now, past the end of the step)
        if (q) door = { car: carHit.car, dist: carHit.dist, normal: carHit.normal, tIn: Math.max(q.tIn, carHit.dist), tOut: wall ? Math.min(q.tOut, maxT) : q.tOut };
      }
      if (!gp || gp.tIn >= maxT) { maxT = Math.max(0.1, carHit.dist - 0.04); panelCar = carHit.car; break; }
      if (!carGlass) carGlass = outSlot ? outSlot.carGlass : [];
      carGlass.push({
        car: carHit.car, dist: gp.tIn,
        paneIn: gp.paneIn || null, paneOut: gp.paneOut || null,
        nIn: gp.nIn || null, nOut: gp.nOut || null,
        brokenIn: !!gp.brokenIn, brokenOut: !!gp.brokenOut,
      });
      const inEnd = Math.min(gp.tOut, maxT);
      if (!seatHit && CBZ.carSeatRay) {
        const s = CBZ.carSeatRay(carHit.car, eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, gp.tIn, wall || outSlot ? inEnd : gp.tOut);      // (to the far side of the cabin: the next step of a flown round begins inside it, and asks nobody)
        if (s) seatHit = { car: carHit.car, seat: s.seat, dist: s.t, head: s.head };
      }
      if (!gp.through) {
        // into the seats / floor / roof lining: the car keeps this round
        if (gp.tOut < maxT) { maxT = Math.max(0.1, gp.tOut); carHit = { car: carHit.car, dist: gp.tOut, normal: { x: -dir.x, y: -dir.y, z: -dir.z }, inside: true }; }
        else carHit = null;
        break;
      }
      if (inEnd >= maxT) { carHit = null; break; }
      (carGlass[carGlass.length - 1]).out = gp.tOut;
      carHit = findCarHit(eye, dir, maxT, gp.tOut + 0.05);
      if (!carHit) break;
    }
    const done = function (r) { if (r && carGlass) r.carGlass = carGlass; return r; };
    let hit = findActorHit(eye, dir, maxT, w, doResolve, outSlot ? outSlot.ah : null, flight);
    // a seated body's spheres can bulge a few cm past the door skin: someone
    // sitting in the car whose panel stopped this round is behind that panel
    if (hit && hit.actor && panelCar && (hit.actor.inCar === panelCar || hit.actor._riding === panelCar)) hit = null;
    if (!hit && !seatHit && door) { const h = throughDoor(door, w, eye, dir, done); if (h) return h; }
    if (seatHit && (seatHit.dist < maxT || !wall && !outSlot) && (!hit || seatHit.dist < hit.dist)) {
      if (outSlot) {
        const R = outSlot.res;
        R.actor = null; R.crowdRow = null; R.seat = seatHit; R.occupant = true; R.car = null; R.carInside = false; R.normal = null;
        R.wall = false; R.wallHit = null; R.lightAir = null; R.civilAircraft = null; R.aircraft = false; R.corpse = null; R.part = null;
        R.dist = seatHit.dist; R.head = seatHit.head; R.point.copy(eye).addScaledVector(dir, seatHit.dist); R.carGlass = null;
        hit = R;
      } else {
        hit = { actor: null, seat: seatHit, occupant: true, dist: seatHit.dist, head: seatHit.head, point: eye.clone().addScaledVector(dir, seatHit.dist) };
      }
    }
    // the police gunship overhead is a valid target — ray-test it (no damage here;
    // the shoot loop / rocket splash applies it) and take it if it's the nearest.
    const policeAir = (CBZ.game.mode === "city" && CBZ.cityAircraftRayTest) ? CBZ.cityAircraftRayTest(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, maxT) : null;
    const civilAir = (CBZ.game.mode === "city" && CBZ.cityCivilAircraftRayTest) ? CBZ.cityCivilAircraftRayTest(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, maxT) : null;
    // Air-1 (police.js) and the ambient GA fleet (airtraffic.js) had splash seams
    // but no bullet ray-test, so PLAIN GUNFIRE passed straight through them (owner:
    // "they also can't be shot"). Ray-test both; each returns a hull hit carrying a
    // per-bullet damage callback into its own module's hp pool. Nearest of the two
    // takes the light-air slot, then competes on distance with gunship/civil/ped.
    const polLightAir = (CBZ.game.mode === "city" && CBZ.cityPoliceAirRayTest) ? CBZ.cityPoliceAirRayTest(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, maxT) : null;
    const trafLightAir = (CBZ.game.mode === "city" && CBZ.cityAirTrafficRayTest) ? CBZ.cityAirTrafficRayTest(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, maxT) : null;
    let lightAir = polLightAir;
    if (trafLightAir && (!lightAir || trafLightAir.dist < lightAir.dist)) lightAir = trafLightAir;
    const peerAir = CBZ.net?.active && CBZ.netAirRay ? CBZ.netAirRay(eye, dir, maxT) : null;      // (another player's: net/netair.js)
    if (peerAir && (!lightAir || peerAir.dist < lightAir.dist)) lightAir = peerAir;
    let air = policeAir;
    let civil = false, light = false;
    if (civilAir && (!air || civilAir.dist < air.dist)) { air = civilAir; civil = true; }
    if (lightAir && (!air || lightAir.dist < air.dist)) { air = lightAir; civil = false; light = true; }
    if (hit && (!air || hit.dist <= air.dist)) return done(hit);
    if (air) {
      if (outSlot) {
        const R = outSlot.res;
        R.actor = null; R.crowdRow = null; R.seat = null; R.occupant = false; R.car = null; R.carInside = false; R.normal = null;
        R.wall = false; R.wallHit = null; R.corpse = null; R.part = null; R.head = false; R.carGlass = null;
        R.lightAir = light ? air : null;
        R.civilAircraft = (!light && civil) ? air.rec : null;
        R.aircraft = !light && !civil;
        R.dist = air.dist; R.point.set(air.x, air.y, air.z);
        return done(R);
      }
      const point = new THREE.Vector3(air.x, air.y, air.z);
      if (light) return done({ actor: null, lightAir: air, dist: air.dist, point });
      return done(civil
        ? { actor: null, civilAircraft: air.rec, dist: air.dist, point }
        : { actor: null, aircraft: true, dist: air.dist, point });
    }
    // a DOWNED body in the path (city-only): only when NO live actor was hit, so a
    // corpse never shadows a living target. Competes on distance with car/wall —
    // shoot it for more holes + a jerk; wins only if it's nearer than those.
    const corpse = findCorpseHit(eye, dir, maxT, outSlot ? outSlot.cp : null);
    if (corpse && (!carHit || corpse.dist <= carHit.dist)) return done(corpse);
    if (carHit) {
      if (outSlot) {
        const R = outSlot.res;
        R.actor = null; R.crowdRow = null; R.seat = null; R.occupant = false;
        R.car = carHit.car; R.carInside = !!carHit.inside; R.normal = carHit.normal;
        R.wall = false; R.wallHit = null; R.lightAir = null; R.civilAircraft = null; R.aircraft = false;
        R.corpse = null; R.part = null; R.head = false; R.carGlass = null;
        R.dist = carHit.dist; R.point.copy(eye).addScaledVector(dir, carHit.dist);
        return done(R);
      }
      return done({ actor: null, car: carHit.car, carInside: !!carHit.inside, normal: carHit.normal, dist: carHit.dist, point: eye.clone().addScaledVector(dir, carHit.dist) });
    }
    if (outSlot) {
      const R = outSlot.res;
      R.actor = null; R.crowdRow = null; R.seat = null; R.occupant = false;
      R.car = null; R.carInside = false; R.normal = null;
      R.lightAir = null; R.civilAircraft = null; R.aircraft = false;
      R.corpse = null; R.part = null; R.head = false; R.carGlass = null;
      R.wall = !!wall; R.wallHit = wall || null; R.dist = wall ? wall.distance : far;
      if (wall) R.point.copy(wall.point);
      else R.point.copy(eye).addScaledVector(dir, far);
      return done(R);
    }
    return done({
      actor: null,
      wall: !!wall,
      wallHit: wall || null,   // raw raycast hit (face/object) — rockets stamp the struck face
      dist: wall ? wall.distance : far,
      point: wall ? wall.point.clone() : eye.clone().addScaledVector(dir, far),
    });
  }


  // ---- BULLET PENETRATION + RICOCHET (d) -------------------------------------
  // Every raycast used to stop dead at the first solid hit. Two small, RARE,
  // clearly-telegraphed additions (own request: flavor/danger, not a core
  // mechanic — neither fires often and both are capped to a single extra
  // event per shot, so a firefight doesn't turn into a pinball table):
  //   PENETRATION — a "thin" wall (read the SAME way los.js derives real wall
  //   thickness: BoxGeometry.parameters along the struck face's axis) lets a
  //   sufficiently powerful round carry through to whatever's standing right
  //   behind it, at reduced exit damage. Pellet guns (shotgun) never
  //   penetrate (a shot charge dumps its energy into the first thing it
  //   hits — also keeps a 9-pellet blast from rolling 9 penetration checks).
  //   RICOCHET — a hit on a THICK/hard wall at a shallow GRAZING angle (the
  //   shot direction nearly parallel to the surface, not punching square into
  //   it) has a small chance to kick a deflected tracer off along the
  //   reflection vector, with a much smaller chance of clipping a nearby
  //   actor for token stray damage. Visual-first: the deflected beam is what
  //   sells it ("that round just skipped off the wall"), the stray hit is a
  //   rare bonus, never the point.
  const PEN_THIN_MAX = 0.22;      // at/under this real thickness, a wall is "thin" (PWT≈0.16 partitions qualify; WT=0.4 exterior walls don't)
  const PEN_MIN_CAL = 0.9;        // rounds lighter than this (uzi/sidearm/taser) don't reliably punch even thin cover
  const PEN_DMG_MUL = 0.45;       // reduced exit damage on whatever's struck behind the cover
  const RICOCHET_GRAZE = 0.16;    // |shotDir·wallNormal| below this = a shallow enough graze to maybe deflect
  const RICOCHET_CHANCE = 0.16;   // telegraphed-rare: most grazing hits do NOT ricochet
  const RICOCHET_STRAY_CHANCE = 0.12;  // of the ricochets that DO fire, how often a nearby actor catches token stray damage
  const RICOCHET_STRAY_DMG = 6;        // flavor-tier, never a real threat on its own

  // Real thickness of the struck axis-aligned wall box, along the face's
  // horizontal normal — identical technique to los.js's boxThicknessAlong
  // (separate IIFE closures can't share the helper, so this is the fpsmode
  // copy; both read the same BoxGeometry.parameters convention). Returns
  // Infinity (never "thin") for non-box geometry — can't penetrate what we
  // can't measure.
  function wallThickness(wallHit) {
    const obj = wallHit && wallHit.object, n = wallHit && wallHit.face && wallHit.face.normal;
    const geo = obj && obj.geometry, p = geo && geo.parameters;
    if (!p || p.width == null || p.depth == null) return Infinity;
    const nx = n ? n.x : 0, nz = n ? n.z : 0;
    return Math.abs(nx) >= Math.abs(nz) ? p.width : p.depth;
  }

  // Attempts penetration first; if it doesn't apply, attempts a ricochet.
  // Mutually exclusive per shot (a round either punches through OR skips off,
  // never both) — called once from the hit.wall branch in shoot()'s pellet
  // loop, AFTER the normal wall pock/spark/hole have already been stamped.
  // `wnx,wnz` is the wall-facing normal the caller already computed (a
  // SYNTHETIC reflected-shot-direction approximation used for the spark
  // cone's cosmetics — NOT the wall's true face normal). The grazing-angle
  // test below needs the REAL face normal instead (the synthetic one is, by
  // construction, always anti-parallel-ish to shotDir and would make every
  // shot read as a square hit) — read straight off wallHit.face, the same
  // axis-aligned-object-space-equals-world-space assumption this file
  // already relies on elsewhere (wallDistance/cityShotHole). Fires RARELY
  // (thin-wall gate / grazing-angle-plus-dice-roll gate below), so this
  // deliberately allocates plain Vector3s instead of fighting over the
  // file's hot-path scratch pool — clarity over micro-reuse for a cold path.
  const ggRoundApi = { actor: findActorHit, hit: gunHit, tracer: fireTracer, gore: goreOpts, acc: null };
  function tryPenetrateOrRicochet(w, hit, shotDir, cal, wnx, wnz, acc) {
    // Gun Game: the wall and the cartridge decide, for every shooter (modes/gungame_rounds.js)
    if (CBZ.game.mode === "gungame" && CBZ.ggRounds) { ggRoundApi.acc = acc || null; CBZ.ggRounds.wall(w, hit, shotDir, cal, ggRoundApi); return; }
    if (w.pellets) return;                       // shotgun: no penetration/ricochet rolls
    const wallHit = hit.wallHit;
    if (!wallHit) return;
    if (wallHit.object && wallHit.object.userData && wallHit.object.userData.bulletproof) return;   // armoured glass stops it cold
    const faceN = wallHit.face && wallHit.face.normal;
    const fnx = faceN ? faceN.x : wnx, fnz = faceN ? faceN.z : wnz;
    const graze = Math.abs(shotDir.x * fnx + shotDir.z * fnz);   // ~0 = parallel to the TRUE wall face, ~1 = square hit
    const thickness = wallThickness(wallHit);

    // PENETRATION — thin cover + a round heavy enough to carry through.
    if (thickness <= PEN_THIN_MAX && cal >= PEN_MIN_CAL && hit.dist < w.range - 0.5) {
      const exitPt = hit.point.clone().addScaledVector(shotDir, thickness + 0.06);
      const remaining = Math.max(0.5, w.range - hit.dist - thickness);
      const beyondActor = findActorHit(exitPt, shotDir, Math.min(remaining, 24), w, true);
      if (beyondActor && beyondActor.actor) {
        // a SECOND, lighter gunHit on whatever was standing behind the cover —
        // same damage pipeline (falloff, headshot, city/prison routing), just
        // pre-multiplied down for the energy the wall already ate.
        const exitHit = { actor: beyondActor.actor, head: beyondActor.head, dist: hit.dist + thickness + beyondActor.dist, point: beyondActor.point };
        const penW = Object.create(w); penW.damage = w.damage * PEN_DMG_MUL;   // cheap prototype override — never mutates the shared weapon table
        gunHit(exitHit, penW, shotDir);
        if (CBZ.gore && CBZ.gore.spray) CBZ.gore.spray(beyondActor.point, 0.4, shotDir, goreOpts(beyondActor, w, cal, true));
        fireTracer(exitPt, beyondActor.point, w, false);
      } else {
        // nothing behind it: still show the round carrying through the cover —
        // a short, visibly DIFFERENT exit puff so a penetration clearly reads
        // as "that went through", not a second impossible impact on the wall.
        const farPt = exitPt.clone().addScaledVector(shotDir, Math.min(remaining, 6));
        fireTracer(exitPt, farPt, w, false);
      }
      return;
    }

    // RICOCHET — thick/hard surface, shallow grazing angle, rare + telegraphed.
    if (graze < RICOCHET_GRAZE && rng() < RICOCHET_CHANCE) {
      // reflect shotDir off the TRUE wall normal (horizontal-plane reflection
      // — walls here are near-vertical, same simplification the wall-impact
      // branch above already makes for its spark cone, but using fnx/fnz
      // here — not the synthetic wnx/wnz — so the deflection is a real
      // physical reflection, not just "back roughly the way it came".
      const dot = shotDir.x * fnx + shotDir.z * fnz;
      const rx = shotDir.x - 2 * dot * fnx, rz = shotDir.z - 2 * dot * fnz;
      const rl = Math.hypot(rx, rz) || 1;
      const deflectDir = new THREE.Vector3(rx / rl, shotDir.y * 0.4, rz / rl).normalize();
      const deflectEnd = hit.point.clone().addScaledVector(deflectDir, 7 + rng() * 5);
      fireTracer(hit.point, deflectEnd, w, false);
      if (CBZ.bulletImpact) CBZ.bulletImpact(hit.point, { x: fnx, y: 0.25, z: fnz }, { kind: "spark", power: cal * 1.2 });
      CBZ.sfx && CBZ.sfx("hit", { pitch: 1.3, volume: 0.5 });
      // tiny stray-damage roll: a nearby actor along the deflection MIGHT eat
      // a token hit. Deliberately small range + flat damage — this is flavor,
      // never the headline outcome of firing a gun near a wall.
      if (rng() < RICOCHET_STRAY_CHANCE) {
        const strayHit = findActorHit(hit.point, deflectDir, 9, w, true);
        if (strayHit && strayHit.actor) {
          const strayW = Object.create(w); strayW.damage = RICOCHET_STRAY_DMG; strayW.headMult = 1;
          gunHit({ actor: strayHit.actor, head: false, dist: strayHit.dist, point: strayHit.point }, strayW, deflectDir);
        }
      }
    }
  }

  function aimedActor(maxRange, passive) {
    const stamp = CBZ._matrixOwnStamp;
    const isArmed = armed();
    const mode = CBZ.game ? CBZ.game.mode : "";
    const isSh = shoulderActive();
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    const pitch = fps.active ? fps.fp : (CBZ.cam ? CBZ.cam.pitch : 0);
    // Exact same-frame cache only if computed LIVE on this frame, OR passive
    // cross-frame reuse (up to 2 reused frames = 3 frames total) when camera
    // barely moved (< 0.03 m, forward dot > 0.99999) and cached target is live.
    // Non-passive calls (trigger pull / melee / external combat) are ALWAYS
    // 100% live uncached.
    const sameMeta = _aimCacheWeapon === fps.weapon && _aimCacheRange === maxRange &&
      _aimCacheArmed === isArmed && _aimCacheMode === mode && _aimCacheShoulder === isSh;
    if (passive && sameMeta) {
      if (stamp != null && stamp === _aimCacheStamp && _aimCacheYaw === yaw && _aimCachePitch === pitch) {
        return _aimCacheHit;
      }
      if (_aimCacheStamp >= 0 && _aimCacheReuses < 2) {
        const cp = CBZ.camera && CBZ.camera.position;
        if (cp) {
          const dx = cp.x - _aimCacheCx, dy = cp.y - _aimCacheCy, dz = cp.z - _aimCacheCz;
          if (dx * dx + dy * dy + dz * dz < 0.0009) {
            aimForward(fwd);
            const dot = fwd.x * _aimCacheFx + fwd.y * _aimCacheFy + fwd.z * _aimCacheFz;
            if (dot > 0.99999) {
              const h = _aimCacheHit;
              const live = !h || (h.actor && !h.actor.dead && !h.actor.culled && !h.actor._despawned &&
                !h.crowdRow && !h.civilAircraft && !h.aircraft &&
                (!h.actor.group || h.actor.group.visible !== false));
              if (live) {
                if (stamp == null || stamp !== _aimCacheLastStamp) { _aimCacheLastStamp = stamp != null ? stamp : -1; _aimCacheReuses++; }
                return h;
              }
            }
          }
        }
      }
    }
    aimForward(fwd);
    const p = CBZ.player;
    if (isSh) eye.copy(CBZ.camera.position);
    else inCabin(eye.set(p.pos.x, p.pos.y + eyeHeight(p), p.pos.z), p.pos);
    const w = isArmed ? weapon() : { melee: true, range: maxRange, bodyRadius: BODY_R, headRadius: 0.32 };
    const wall = wallDistance(eye, fwd, maxRange);
    const lim = wall ? Math.max(0.1, wall.distance - 0.04) : maxRange;
    let hit = findActorHit(eye, fwd, lim, w, false, _ahAimRes);
    // AIRCRAFT CREW (AIM_VEHICLE_OCCUPANTS): the police gunship/jets and civil
    // planes fly with real pilots visible through real canopy glass, but they
    // live outside the on-foot lists, so the acquire was blind to them. Ray-
    // test the SAME published craft volumes resolveShot fires against — the
    // nearest wins against any on-foot hit, walls still occlude (lim), and the
    // canopy glass IS the craft: a snap onto it routes today's manual damage
    // (cityAircraftDamage / cityDamageCivilAircraft), no new damage path.
    if (CBZ.CONFIG.AIM_VEHICLE_OCCUPANTS !== false && CBZ.game.mode === "city") {
      const cap = hit ? hit.dist : lim;
      const pol = CBZ.cityAircraftRayTest ? CBZ.cityAircraftRayTest(eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, cap) : null;
      const civ = CBZ.cityCivilAircraftRayTest ? CBZ.cityCivilAircraftRayTest(eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z, cap) : null;
      let air = pol, civil = false;
      if (civ && (!air || civ.dist < air.dist)) { air = civ; civil = true; }
      if (air && (!hit || air.dist < hit.dist)) {
        occPilot.pos.set(air.x, air.y, air.z);   // live cockpit point for pos consumers
        occPoint.set(air.x, air.y, air.z);
        hit = civil
          ? { actor: null, occupant: occPilot, civilAircraft: air.rec, dist: air.dist, head: false, point: occPoint }
          : { actor: null, occupant: occPilot, aircraft: true, dist: air.dist, head: false, point: occPoint };
      }
    }
    const cp = CBZ.camera && CBZ.camera.position;
    _aimCacheStamp = stamp != null ? stamp : -1;
    _aimCacheLastStamp = _aimCacheStamp;
    _aimCacheReuses = 0;
    _aimCacheWeapon = fps.weapon; _aimCacheRange = maxRange;
    _aimCacheArmed = isArmed; _aimCacheMode = mode; _aimCacheShoulder = isSh;
    _aimCacheYaw = yaw; _aimCachePitch = pitch; _aimCacheHit = hit;
    _aimCacheCx = cp ? cp.x : NaN; _aimCacheCy = cp ? cp.y : NaN; _aimCacheCz = cp ? cp.z : NaN;
    _aimCacheFx = fwd.x; _aimCacheFy = fwd.y; _aimCacheFz = fwd.z;
    return hit;
  }

  // ---- damage ----
  // CITY mode reuses this exact hitscan but routes the hit into the city's own
  // death/loot/crime systems (cops, gangs, wanted) instead of the prison AI.
  // ---- GORE_LOCATIONAL: hit LOCATION drives lethality (owner: "depending
  //   where, be DEAD... It's just physics"). A head hit is already a one-shot
  //   kill (lethalHead, below); this adds the LIMB read — an arm/leg round
  //   carries far less energy into the vitals than a torso hit, so it does
  //   reduced damage. Torso keeps the weapon's baseline. Flag off → flat body
  //   damage (pre-flag behaviour), a one-line revert. ----
  function locational() { return !CBZ.CONFIG || CBZ.CONFIG.GORE_LOCATIONAL !== false; }
  const LIMB_DMG_MULT = 0.55;        // arms/legs bleed the round's lethality
  const _locV = new THREE.Vector3();
  // classify a NON-head body hit as "torso" or "limb" from the world hit point,
  // in the actor ROOT local frame — the SAME rig bands wounds.js pickPart() uses,
  // so the damage and the visible hole always agree. Trustworthy only for a
  // normal standing rig; the caller gates on that.
  function bodyRegionAt(a, wp) {
    const g = a.group; if (!g) return "torso";
    g.updateWorldMatrix(true, false);
    _locV.copy(wp); g.worldToLocal(_locV);
    const x = _locV.x, y = _locV.y;
    if (y < 1.02) return "limb";                          // below the hips → leg
    if (y <= 1.98 && Math.abs(x) > 0.47) return "limb";   // lateral in the torso band → arm
    return "torso";
  }
  /* A ROUND INTO A LIVING MAN. One call for every survivor of a player shot
     in every mode: CBZ.verbs.shot (systems/verbs_strike.js) reads the zone
     off his rig at the hit point, sums a shotgun's pellets into one blast,
     and answers with a snap / fold and steps / a knee / a dead arm. False =
     no rig to answer with; the caller keeps its old body impulse. */
  const _shotO = { point: null, dir: null, cal: 1, wkey: "", dist: 0, share: 1, head: false };
  /* did this round go through him (systems/verbs_strike.js V.roundExits, the
     one rule): handed to the blood as opts.exit so an exit wound sprays out of
     the far side and a round that stays in bleeds from the entry alone */
  const _goreO = { exit: false, cal: 1, head: false };
  function goreOpts(hit, w, cal, spent) {
    const V = CBZ.verbs, a = hit.actor || hit.corpse || null;
    const zone = a && V && V.shotZone && hit.point ? V.shotZone(a, hit.point) : null;
    _goreO.exit = V && V.roundExits ? V.roundExits({ cal, wkey: w.key, pellets: w.pellets, head: !!hit.head, zone, dist: hit.dist, spent: !!spent, nonlethal: !!w.nonlethal }) : !w.pellets;
    _goreO.cal = cal; _goreO.head = !!hit.head;
    return _goreO;
  }
  /* THE ROUND GOES INTO HIS BODY (systems/vitals.js): a bleed where it went
     in, and the one answer to "is he dead": the head, the heart or a body
     riddled with rounds kills; anything else whose hp ran out puts him DOWN,
     awake and bleeding (he bleeds out unless someone wraps it). noKill: the
     caller keeps the death (gun game / warlord keep their hp deaths and only
     want the bleed). Returns vitals' { outcome, zone } or null. */
  const _vwO = { kind: "bullet", point: null, head: false, zone: null, cal: 1, by: null, fromX: 0, fromZ: 0, dirX: 0, dirZ: 0, critical: false, noKill: true };
  function vitalsRound(a, hit, w, cal, critical) {
    const VT = CBZ.vitals;
    if (!VT || !VT.wound || w.nonlethal || !a || a.dead || a.animal || a.netKind) return null;
    const VB = CBZ.verbs;
    _vwO.point = hit.point || null; _vwO.head = !!hit.head; _vwO.cal = cal;
    _vwO.zone = hit.head ? "head" : (VB && VB.shotZone && hit.point && !hit.occupant ? VB.shotZone(a, hit.point) : null);
    _vwO.by = CBZ.player; _vwO.fromX = CBZ.player.pos.x; _vwO.fromZ = CBZ.player.pos.z;
    // the round's own line (a man it floors goes down along it, not away from you)
    _vwO.dirX = hit.dir ? hit.dir.x : 0; _vwO.dirZ = hit.dir ? hit.dir.z : 0;
    _vwO.critical = !!critical; _vwO.noKill = true;
    try { return VT.wound(a, _vwO); } catch (e) { return null; }
  }
  function shotLiving(a, hit, w, shotDir, cal) {
    const V = CBZ.verbs;
    if (!V || !V.shot || w.nonlethal || !a || a.dead || a.animal || a.netKind) return false;
    // a man already on the floor does not stagger: the round moves him where
    // he lies (bodyfall.js poke: the part it hit, never a restarted fall). A
    // man down on ONE KNEE is still on his feet's business: CBZ.verbs.shot
    // decides whether this one takes him the rest of the way.
    const f = a.char && a.char.fall;
    const kneeling = !!(f && f.on && f.phase !== "getup" && (f.variant === "kneel" || f.variant === "liver"));
    if (lyingLiving(a) && !kneeling) {
      if (a._bf && a._bf.on && CBZ.bodyFall && shotDir) CBZ.bodyFall.poke(a, shotDir.x, shotDir.z, 3 + 2 * cal, hit.point);
      return true;
    }
    // Mid-getup / posture transition (e.g. rolling up off a beach towel): never
    // abort the transition into a standing stagger or knee-knockdown pop.
    if (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(a)) return true;
    _shotO.point = hit.point || null; _shotO.dir = shotDir || null; _shotO.cal = cal;
    _shotO.wkey = w.key || ""; _shotO.dist = hit.dist || 0;
    _shotO.share = w.pellets > 1 ? 1 / w.pellets : 1; _shotO.head = !!hit.head;
    return V.shot(a, _shotO);
  }
  function cityGunHit(a, hit, w, shotDir) {
    if (shotDir) hit.dir = shotDir; // wildlife + downstream death physics read the same resolved trajectory
    if (a) a._pHitT = CBZ.now;      // who you shot: your dog joins in (city/dogbrain.js)
    // WILDLIFE: an animal routes into the hunting system (its own damage/skin
    // path — never the human death/wanted/gore chain). See city/wildlife.js.
    if (a.animal && CBZ.cityWildlifeHit) return CBZ.cityWildlifeHit(a, hit, w);
    // a soldier of the war (city/army.js): the battle core's own funnel takes
    // the round below, once its range and head have been priced here
    const armyUnit = !!(a.armyUnit && CBZ.army && CBZ.army.shot);
    // (e) per-weapon-CLASS falloff SHAPE, not one shared linear ramp — the
    // shotgun/sniper/smg/rifle curves live once in weapon-data.js and every
    // shooter (this + the prison gunHit below) calls the same evaluator.
    const fall = CBZ.weaponFalloffMul ? CBZ.weaponFalloffMul(w, hit.dist)
      : (hit.dist <= w.dropStart ? 1 : Math.max(w.minDamage, 1 - ((hit.dist - w.dropStart) / Math.max(1, w.range - w.dropStart)) * (1 - w.minDamage)));
    // GORE_LOCATIONAL limb falloff — trustworthy only for a normal standing rig
    // (a seated/occupant/hidden rig's local frame can't be trusted → treat as
    // torso). Headshots (lethalHead) are unaffected; torso keeps the baseline.
    let locMult = 1;
    if (locational() && !hit.head && hit.point && !hit.occupant && !a._npcAttached &&
        a.group && a.group.visible !== false && (hit.peerZone || bodyRegionAt(a, hit.point)) === "limb") {
      locMult = LIMB_DMG_MULT;
    }
    let dmg = Math.max(1, Math.round(w.damage * (hit.head ? w.headMult : 1) * fall * locMult));
    // Identical hit location and range pricing for human and AI targets.
    if (a.netKind && CBZ.net && CBZ.net.localGunHit) return CBZ.net.localGunHit(a, hit, w, dmg);
    let lethalHead = hit.head && !w.nonlethal;
    if (armyUnit) {
      const r = CBZ.army.shot(a, dmg, hit, w) || { head: !!hit.head, down: false, dmg: dmg };
      if (CBZ.body && CBZ.body.flash) CBZ.body.flash(a);
      if (CBZ.doHitstop) CBZ.doHitstop(hit.head ? 0.085 : 0.05);
      return r;
    }
    /* A SOLDIER'S KIT (entities/combatkit.js) is armour: systems/armour.js
       decides whether his helmet or plate stopped this round (raw: this
       hitscan already priced the head and the limbs). A limb has no plate. */
    const kitArm = a.char && a.char._combatKit && a.char._combatKit.armour;
    if (kitArm && CBZ.armour && !w.nonlethal && locMult >= 1) {
      const ar = CBZ.armour.resolve({ armour: kitArm, dmg: dmg, raw: true, kind: "bullet", wid: w.key,
        region: hit.head ? "head" : "torso", headshot: !!hit.head,
        dirX: shotDir ? shotDir.x : undefined, dirZ: shotDir ? shotDir.z : undefined, yaw: a.group ? a.group.rotation.y : 0 });
      dmg = Math.max(1, Math.round(ar.dmg));
      if (ar.stopped) {
        lethalHead = false;
        if (CBZ.bulletImpact && hit.point) { try { CBZ.bulletImpact(hit.point, { x: -(shotDir ? shotDir.x : 0), y: 0.3, z: -(shotDir ? shotDir.z : 0) }, { kind: "spark", power: 0.6 }); } catch (e) {} }
      }
    }
    const fx = CBZ.player.pos.x, fz = CBZ.player.pos.z;
    const cal = caliber(w);
    const dir = shotDir ? { x: shotDir.x, y: shotDir.y, z: shotDir.z } : null;
    // One coherent impulse record follows the round into survivors, deaths and
    // cops. Weapon knock, caliber and remaining range energy now affect the
    // reaction; the exact ray direction replaces generic "away from player".
    const force = (3.0 + ((w.knock || 1) * 2.7)) * (0.72 + cal * 0.28) * Math.sqrt(Math.max(0.25, fall));
    const fling = w.key === "shotgun" && hit.dist <= 7 ? 6.5 : Math.max(1.4, force * 0.38);
    const imp = { sheet: true,
      fromX: fx, fromZ: fz, dir: dir, force: force, fling: fling,
      cal: cal, wkey: w.key, dist: hit.dist, point: hit.point,
      share: w.pellets > 1 ? 1 / w.pellets : 1,     // one pellet's part of the blast (CBZ.verbs.shot)
      headshot: !!hit.head, byPlayer: true,
    };
    if (a.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(a.gang, 0.4);
    let down = false, dropped = false;
    if (a.kind === "cop") {
      CBZ.cityHurtCop && CBZ.cityHurtCop(a, lethalHead ? 9999 : dmg, imp);
      down = !!a.dead;
      if (!down) vitalsRound(a, hit, w, cal, false);                 // he bleeds from it
    } else if (w.nonlethal) {
      CBZ.cityKOPed && CBZ.cityKOPed(a, fx, fz); down = true;       // taser → KO
    } else {
      if (lethalHead) a.hp = 0; else a.hp -= dmg;
      // one of your own people: he and whoever saw it (city/ownblow.js), and they see a dead man too
      const own = !!(CBZ.ownBoss && CBZ.ownBoss(a)) && CBZ.ownBlow(a, { gun: true, down: a.hp <= 0 });
      // THE BODY DECIDES (systems/vitals.js): the head, the heart, a riddled
      // chest kill here; a man whose hp ran out otherwise goes DOWN, awake,
      // bleeding hard, and dies of it only if nobody wraps it in time
      const vr = vitalsRound(a, hit, w, cal, a.hp <= 0);
      const dies = vr ? vr.outcome === "dead" : a.hp <= 0;
      if (dies) { CBZ.cityKillPed && CBZ.cityKillPed(a, imp, hit.head ? "headshot" : "shot"); down = true; }
      else if (vr && vr.outcome === "down") {
        a.hp = Math.max(1, a.hp);            // alive: vitals holds him on the floor
        dropped = true;
        const supp = hit.suppressed ?? !!(CBZ.gunModsSuppressed && CBZ.gunModsSuppressed(w.id || w.key));
        CBZ.cityAlarm && CBZ.cityAlarm(a.pos.x, a.pos.z, supp ? 6 : 16, 1, CBZ.city.playerActor);
        a.rage = null; a.state = "flee";
      }
      else {
        // a suppressed round barely carries — far fewer bystanders snap to it
        const supp = hit.suppressed ?? !!(CBZ.gunModsSuppressed && CBZ.gunModsSuppressed(w.id || w.key));
        CBZ.cityAlarm && CBZ.cityAlarm(a.pos.x, a.pos.z, supp ? 6 : 16, 1, CBZ.city.playerActor);
        // a living man takes the round on his rig: zone, caliber, steps
        // (CBZ.verbs.shot); the old slide + limb flail only for a body with no rig
        const wasPropLying = !!(a._propLie || a._propBed || (a.char && a.char.lying));
        if (!shotLiving(a, hit, w, shotDir, cal)) CBZ.body && CBZ.body.hit(a, { fromX: fx, fromZ: fz, dir: dir, force: force * (hit.head ? 1.2 : 1) });
        if (a._protUnit) CBZ.cityGuardShot?.(a);
        // hit at the wheel, or beside it, and alive: he brakes and is out of the door, or puts his foot down (vehicles.js)
        if (a._occCar && a._npcAttached && CBZ.carDriverShock) CBZ.carDriverShock(a._occCar, null, { x: fx, z: fz }, true);
        // A surviving sunbather / sleeper smoothly rolls up via propWake instead
        // of popping instantaneously to standing or surrendering flat on a towel.
        if (wasPropLying) {
          a.surrender = false; a.surrenderT = 0; a.poseHandsUp = false;
          if (CBZ.propWake) { try { CBZ.propWake(a); } catch (e) {} }
        }
        // Route wounded civilians away from the shooter immediately. Armed
        // defenders and guards keep their existing self-defence response.
        const B = (CBZ.CITY && CBZ.CITY.aggro) || {};
        if (own) { /* his */ }
        else if (!CBZ.cityShotBack(a, CBZ.city.playerActor) && !CBZ.citySurvivedShot?.(a, fx, fz) && !a.rage) {
          if (a.armed || a.aggr >= (B.bold || 0.5)) { a.rage = CBZ.city.playerActor; a.state = "fight"; a.alarmed = Math.max(a.alarmed || 0, 6); }
          else { a.state = "flee"; a.alarmed = Math.max(a.alarmed || 0, 6); }
        }
      }
    }
    // every connecting shot pops the target's head (same juice as the prison) —
    // the death/cop paths route through their own systems, so flash explicitly.
    if (CBZ.body && CBZ.body.flash) CBZ.body.flash(a);
    if (CBZ.doHitstop) CBZ.doHitstop(hit.head ? 0.085 : 0.05);
    if (lethalHead && down && CBZ.doSlowmo) CBZ.doSlowmo(0.18);
    else if (hit.head && CBZ.doSlowmo) CBZ.doSlowmo(0.1);   // reward a non-fatal headshot too
    return { head: hit.head, down, dropped, dmg };
  }

  // the island games' people are survival's (CBZ.bots): a round goes
  // through the mode's own bus (surv.hurt, or archipelago.js hurt)
  function islandShots() { return !!(CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode) && !noGunplay(CBZ.game.mode)); }
  function islandGunHit(a, hit, w) {
    const def = CBZ.modes && CBZ.modes[CBZ.game.mode];
    const fall = CBZ.weaponFalloffMul ? CBZ.weaponFalloffMul(w, hit.dist)
      : (hit.dist <= w.dropStart ? 1 : Math.max(w.minDamage, 1 - ((hit.dist - w.dropStart) / Math.max(1, w.range - w.dropStart)) * (1 - w.minDamage)));
    const dmg = hit.head && !w.nonlethal ? 999 : Math.max(1, Math.round(w.damage * (hit.head ? w.headMult : 1) * fall));
    const P = CBZ.player;
    const was = !!a.dead;
    const imp = { fromX: P.pos.x, fromZ: P.pos.z, fling: Math.min(6, 1.5 + (w.knock || 1) * 1.2), cause: "shot", byPlayer: true, sheet: true };
    if (CBZ.hurtWorldActor) CBZ.hurtWorldActor(a, dmg, imp);
    else if (def && def.hurt) def.hurt(a, dmg, imp);
    return { head: !!hit.head, down: !was && !!a.dead, dropped: false, dmg: dmg };
  }
  // what the killing round was, for the body it drops (systems/bodyfall.js)
  const _killShot = { dirX: 0, dirZ: 0, zone: null, cal: 1, wkey: "", dist: 0, point: null, head: false };
  function gunHit(hit, w, shotDir) {
    const a = hit.actor;
    if (hit.thru > 0 && hit.thru < 1) { w = Object.assign(Object.create(w), { damage: w.damage * hit.thru * (hit.head ? 1.5 : 1) }); hit.head = false; }      // (what came through his shield)
    if (CBZ.game.mode === "city") return cityGunHit(a, hit, w, shotDir);
    if (islandShots() && CBZ.bots && CBZ.bots.indexOf(a) >= 0) return islandGunHit(a, hit, w);
    // the islands' street people, police and animals take a round the city's way
    if (econWorld()) return cityGunHit(a, hit, w, shotDir);
    const guardish = a.kind === "guard" || a.kind === "warden";
    if (CBZ.game.role === "cop" && CBZ.prisonShiftMen) CBZ.prisonShiftMen.force(a, !w.nonlethal, false);      // an officer's round or his taser: did he have cause
    if (a.hp == null) a.hp = maxHpOf(a);
    if (shotDir) hit.dir = shotDir;     // the bleed and the fall read the round's own line
    // (e) same shared per-class falloff evaluator as cityGunHit above.
    const fall = CBZ.weaponFalloffMul ? CBZ.weaponFalloffMul(w, hit.dist)
      : (hit.dist <= w.dropStart ? 1 : Math.max(w.minDamage, 1 - ((hit.dist - w.dropStart) / Math.max(1, w.range - w.dropStart)) * (1 - w.minDamage)));
    let dmg = Math.max(1, Math.round(w.damage * (hit.head ? w.headMult : 1) * fall));
    let lethalHeadshot = hit.head && !w.nonlethal;
    /* WORN ARMOUR (city/armor.js's kit, dressed on a prison body: the tower
       posts wear a plate carrier and a helmet). The plate eats most of a
       body round while it lasts; the helmet turns a head shot from the end
       into a hard knock. Both wear down, the same pool the city drains. */
    const kit = a._armorKitMap;
    if (kit && (a._armor || 0) > 0 && !w.nonlethal) {
      const K = CBZ.ARMOR_KITS || {};
      if (hit.head && kit.head) {
        lethalHeadshot = false;
        const eat = Math.round(dmg * (1 - ((K[kit.head] && K[kit.head].headFrac) || 0.25)));
        a._armor = Math.max(0, a._armor - eat); dmg = Math.max(1, dmg - eat);
      } else if (!hit.head && kit.chest) {
        const eat = Math.round(dmg * ((K[kit.chest] && K[kit.chest].absorb) || 0.7));
        a._armor = Math.max(0, a._armor - eat); dmg = Math.max(1, dmg - eat);
      }
      if (CBZ.sfx) { try { CBZ.sfx("hit", { dist: hit.dist, volume: 0.5, ghost: true }); } catch (e) {} }
    }
    if (lethalHeadshot) a.hp = 0;
    else a.hp -= dmg;

    // A surviving prison target now enters the SAME directional body-impulse
    // contract as a surviving city target. Previously jail rounds exposed only
    // root knockback, then reactions.js guessed a 0.55-rad torso hinge from the
    // player's position—the torch hand folded through the face and the real ray
    // direction was lost. Keep the established root shove below; this record
    // supplies the missing direction/energy to the pose without changing travel.
    if (!w.nonlethal && !lethalHeadshot && a.hp > 0 && !shotLiving(a, hit, w, shotDir, caliber(w)) && CBZ.body && CBZ.body.hit) {
      const cal = caliber(w);
      const force = (3.0 + ((w.knock || 1) * 2.7)) * (0.72 + cal * 0.28) * Math.sqrt(Math.max(0.25, fall));
      const dir = shotDir ? { x: shotDir.x, y: shotDir.y, z: shotDir.z } : null;
      CBZ.body.hit(a, {
        fromX: CBZ.player.pos.x, fromZ: CBZ.player.pos.z,
        dir: dir, force: force, cal: cal, wkey: w.key,
        dist: hit.dist, point: hit.point, byPlayer: true,
      });
    }
    if (guardish) a.hunt = 3;
    else if (CBZ.provokeGang) CBZ.provokeGang(a, 12);

    if (w.nonlethal) {
      a.hp = Math.max(a.hp, 28);
      // the taser: the legs go, the muscles lock, he is conscious and cuffable
      if (CBZ.vitals && CBZ.vitals.tase) { try { CBZ.vitals.tase(a, 6, { by: CBZ.player }); } catch (e) { /* vitals off */ } }
      a.ko = Math.max(a.ko || 0, guardish ? 4.5 : 5.5);
      a.aiState = a.aiState === "fight" ? "flee" : a.aiState;
      CBZ.game.kos = (CBZ.game.kos || 0) + 1;
      if (CBZ.game.koLog) CBZ.game.koLog[a.data.name] = true;
      if (!guardish && a.gang >= 0 && CBZ.noteGangIncident) CBZ.noteGangIncident(a, "ko", 7, { source: w.key || "taser" });
      if (CBZ.killstreakOnDown) CBZ.killstreakOnDown(a, w.key);
      CBZ.doHitstop && CBZ.doHitstop(0.075);
      // the jail searches a tased man by hand (Search on him, systems/interact.js)
      if (CBZ.game.mode !== "escape" && CBZ.econ && CBZ.econ.lootActor) CBZ.econ.lootActor(a, {}); // frisk the stunned target
      return { head: false, down: true, dmg };
    }

    // THE BODY DECIDES in the prison (systems/vitals.js): the head, the heart
    // or a riddled chest kill; hp run out otherwise = DOWN, awake, bleeding.
    // The gun game and warlord keep their fast hp deaths; the round still
    // opens a bleed in every survivor (drips, a trail, a slower man).
    const vitalsDecides = CBZ.game.mode === "escape";
    const vr = vitalsRound(a, hit, w, caliber(w), vitalsDecides && a.hp <= 0);
    const dies = vitalsDecides && vr ? vr.outcome === "dead" : (lethalHeadshot || a.hp <= 0);
    // a man the round did not kill is shoved along it (a dead man's shove is
    // his fall's, below: a step taken by a man already dropping was a second,
    // contradicting push)
    if (!dies && CBZ.knockback) CBZ.knockback(a, CBZ.player.pos.x, CBZ.player.pos.z, w.knock * (hit.head ? 1.25 : 1));
    let down = false, dropped = false;
    if (!dies && vr && vitalsDecides && vr.outcome === "down") { a.hp = Math.max(1, a.hp); dropped = true; }
    if (dies && !a.dead) {
      down = true;
      // HOW the round killed him goes to the body (systems/bodyfall.js): where
      // it went in, what it was, from how far, along which line
      const ks = _killShot, VB = CBZ.verbs;
      ks.dirX = shotDir ? shotDir.x : 0; ks.dirZ = shotDir ? shotDir.z : 0;
      ks.head = !!hit.head; ks.zone = hit.head ? "head" : (VB && VB.shotZone && hit.point ? VB.shotZone(a, hit.point) : null);
      ks.cal = caliber(w); ks.wkey = w.key || ""; ks.dist = hit.dist || 0; ks.point = hit.point || null;
      if (CBZ.aiKill) CBZ.aiKill(a, { group: CBZ.playerChar.group }, { noKnock: true, exit: goreOpts(hit, w, caliber(w)).exit, shot: ks });
      else { a.dead = true; a.ko = 0; a.hp = 0; }
      if (CBZ.game.koLog) CBZ.game.koLog[a.data.name] = true;
      if (CBZ.killstreakOnDown) CBZ.killstreakOnDown(a, w.key);
      CBZ.doHitstop && CBZ.doHitstop(hit.head ? 0.085 : 0.055);
      if (hit.head && CBZ.doSlowmo) CBZ.doSlowmo(0.18);
    }
    return { head: hit.head, down, dropped, dmg: lethalHeadshot ? maxHpOf(a) : dmg };
  }

  // ---- firing and reload control ----
  function finishReloadStep() {
    const w = WEAPONS[reloadWeapon];
    const cap = magOf(reloadWeapon);   // extended/drum mag capacity (gunmods.js)
    if (reloadWeapon !== fps.weapon) { fps.reloading = 0; syncAmmo(); setAmmoHud(); return; }

    if (w.shellReload) {
      if (fps.rounds[reloadWeapon] < cap && fps.reserves[reloadWeapon] > 0) {
        fps.rounds[reloadWeapon]++;
        fps.reserves[reloadWeapon]--;
        CBZ.sfx && CBZ.sfx("shell");
      }
      if (fps.rounds[reloadWeapon] < cap && fps.reserves[reloadWeapon] > 0 && !triggerHeld) {
        fps.reloading = w.reload;
      } else {
        fps.reloading = 0;
        CBZ.sfx && CBZ.sfx("rack");
        // the rack you HEAR is a rack you see: the pump slides back and home
        // under the off hand (first person, and the third-person gun rides
        // the same stroke off CBZ.fpsPumpRack)
        if (w.pump) pumpT = 1;
      }
      syncAmmo();
      setAmmoHud();
      return;
    }

    const need = cap - fps.rounds[reloadWeapon];
    const give = Math.min(need, fps.reserves[reloadWeapon]);
    fps.rounds[reloadWeapon] += give;
    fps.reserves[reloadWeapon] -= give;
    fps.reloading = 0;
    CBZ.sfx && CBZ.sfx("rack");
    syncAmmo();
    setAmmoHud();
  }

  function reload() {
    if (!(fps.active || shoulderActive()) || !armed()) return;
    const w = weapon();
    if (fps.reloading > 0 || fps.rounds[fps.weapon] >= magOf(fps.weapon) || fps.reserves[fps.weapon] <= 0) return;
    reloadWeapon = fps.weapon;
    fps.reloading = w.reload;
    CBZ.sfx && CBZ.sfx("reload");
    setAmmoHud();
  }

  // ---- ratchet declaration (see CBZ.prisonPromptAudit in interactions.js).
  // act:null = the key glyph is gone but the ACTION already had a touch
  // surface, so a second pill would be duplicate chrome.
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "dryfire", act: null, was: "Empty - press R", surface: "#treload" }
  );

  function dryClick() {
    if (dryCD > 0) return;
    dryCD = 0.22;
    CBZ.sfx && CBZ.sfx("empty");
    // PRISON_TOUCH_PROMPTS: "press R" is unactionable on a touchscreen. No pill
    // is needed here — touch.js already ships a RELOAD button (#treload, wired
    // to CBZ.fpsReload), so the fix is to name the surface the player HAS.
    const ptp = !CBZ.CONFIG || CBZ.CONFIG.PRISON_TOUCH_PROMPTS !== false;
    const touch = !!(CBZ.touchMode || (document.body && document.body.classList.contains("touch")));
    const dry = ptp && touch ? "Empty - tap RELOAD" : "Empty - press R";
    // THE CHIP ALREADY SAYS IT. The shared hotbar draws a dry gun with the
    // empty marker, and a dry-fire click is the other half. Both were on
    // screen while this line printed the same fact in words.
    if (CBZ.jailTell) CBZ.jailTell.hint(fps.reserve > 0 ? dry : "No reserve ammo", 1.0);
    else if (CBZ.flashHint) CBZ.flashHint(fps.reserve > 0 ? dry : "No reserve ammo", 1.0);
  }

  /* A THRUST WITH THE DRAWN BLADE. Its own cooldown (`shotCD`, the same field
     the guns use — one weapon rhythm, not two) and its own reach, both read
     from the weapon row so the shank's speed is tuning data and not a constant
     buried in a shooter. The first-person hand swings silently: the stab's
     audio is the hit, and `triggerFistPunch`'s whoosh is a bare-knuckle cue. */
  /* THE DEAD ARE STILL THERE. aimedActor() looks for the living; with nobody
     standing in reach, a body on the floor in front of you is what the blade
     or the fist goes into. A ray at the lying rig (findCorpseHit), no further
     than a arm's reach along the floor. */
  function aimedCorpse(reach) {
    aimForward(fwd);
    const p = CBZ.player;
    if (shoulderActive()) eye.copy(CBZ.camera.position);
    else inCabin(eye.set(p.pos.x, p.pos.y + eyeHeight(p), p.pos.z), p.pos);
    const far = (shoulderActive() ? eye.distanceTo(p.pos) : 0) + 2.6;
    const wall = wallDistance(eye, fwd, far);
    const hit = findCorpseHit(eye, fwd, wall ? Math.max(0.1, wall.distance - 0.04) : far);
    if (!hit || Math.hypot(hit.point.x - p.pos.x, hit.point.z - p.pos.z) > reach) return null;
    return hit;
  }
  function strikeCorpse(blade) {
    const c = aimedCorpse(1.6);
    if (!c) return false;
    const dir = { x: fwd.x, y: fwd.y, z: fwd.z };
    if (blade && CBZ.corpseStab) CBZ.corpseStab(c.corpse, c.point, dir, { by: CBZ.player });
    else if (CBZ.bodyFall && CBZ.bodyFall.poke) CBZ.bodyFall.poke(c.corpse, dir.x, dir.z, 2.4, c.point);   // a fist or a boot: a shove, no mark
    triggerFistPunch(true);
    CBZ.sfx && CBZ.sfx(blade ? "hit" : "punch");
    return true;
  }
  function meleeStrike(w) {
    if (shotCD > 0) return;
    shotCD = w.interval || 0.42;
    const hit = aimedActor(w.range || MELEE);
    if (!(hit && hit.actor) && strikeCorpse(true)) return;
    const strike = CBZ.prisonStab || CBZ.punch;
    if (!strike) { triggerFistPunch(true); CBZ.sfx && CBZ.sfx("whoosh", { volume: .55 }); return; }
    const r = strike(hit && hit.actor);
    // the first-person hand swings AFTER the body has its kind and clock, so
    // both views run the same stab on the same beat
    if (r && r.ok) triggerFistPunch(true);
    if (r && r.msg) { if (CBZ.jailTell) CBZ.jailTell.hint(r.msg, 2.4); else if (CBZ.flashHint) CBZ.flashHint(r.msg, 2.4); }
  }

  /* ============================================================ ONE ROUND, LANDED
     EVERY consequence of a bullet arriving somewhere: the glass it went
     through, the flesh, the corpse, the crowd, the aircraft, the car, the wall
     — plus penetration and ricochet. This used to be the INSIDE of shoot()'s
     per-pellet loop, which is exactly why it could only ever describe a
     hitscan round: to be a projectile a bullet has to be able to arrive on a
     LATER frame than the trigger pull, and none of this could be reached from
     there. It is otherwise unchanged, line for line.

     `acc` is the trigger pull's tally (head / down / hitSomething / the two
     thud distances) — a shotgun fires nine of these and gets ONE hit marker,
     and a flown rifle round carries its own so the marker arrives with it. */
  function newLand(a) {
    a = a || {};
    a.head = false; a.down = false; a.hitSomething = false;
    a.wallThud = -1; a.carThud = -1;
    return a;
  }
  function roundFeedback(w, cal, acc) {
    // Impact thud by caliber: a 7.62 lands a deeper, louder concrete smack.
    // Once per trigger pull (or once per flown round), never over the flesh foley.
    if (acc.wallThud >= 0 && !acc.hitSomething) surfaceThud("hit", cal, acc.wallThud);
    // HIT MARKER: one flash per round that connected. Kills paint it red.
    // (no "HEADSHOT"/"TARGET DOWN" text — the marker, gore and foley own the kill)
    if (acc.hitSomething) flashHitMarker(acc.down, acc.head);
    if (acc.head) { CBZ.sfx && CBZ.sfx("headshot"); }
    else if (acc.hitSomething) { CBZ.sfx && CBZ.sfx("hit"); }
  }
  /* ---- THE ROUND STOPS IN WHAT YOU CAN SEE (owner 2026-12-08: "every
     surface in gang city should be shootable and leave a gun mark") ----------
     resolveShot answers the GAMEPLAY question against CBZ.losBlockers, and in
     Gang City the whole ground there is one invisible plane at y = 0.085 that
     no footway, kerb, tree pit or paving stone is part of. Marking THAT hit
     buried every hole under the pavement and threw white grit the colour of
     the hidden plane. So the world mark is placed by a second, purely visual
     ray (systems/surfacehit.js) along the round's real line, from the muzzle
     to just past the gameplay hit: the first static opaque surface on it is
     where the hole, the chips and the dust go. Gameplay that belongs to a
     WALL (pieces, chewing a murder hole, penetration, ricochet) still runs
     only when that visible surface is the wall the resolver found. */
  const _vsDir = new THREE.Vector3();
  function visibleStrike(w, hit, shotDir, origin, cal, acc) {
    if (!CBZ.surfaceHit || !hit || !hit.point || !origin) return false;
    // the round's real line: muzzle -> where the resolver says it stopped
    _vsDir.copy(hit.point).sub(origin);
    let reach = _vsDir.length();
    if (reach < 0.05) { _vsDir.copy(shotDir); reach = 0.05; } else _vsDir.multiplyScalar(1 / reach);
    const START = Math.min(0.25, reach * 0.5);     // never the shooter's own hands
    // past a wall hit: a little (the box is the wall), or further when the LOS
    // box the resolver hit is not drawn at all (a collider standing proud of
    // the facade): the mark goes on the facade, never on the invisible box
    const wallDrawn = hit.wall && hit.wallHit && hit.wallHit.object ? drawnInScene(hit.wallHit.object) : true;
    const sx = origin.x + _vsDir.x * START, sy = origin.y + _vsDir.y * START, sz = origin.z + _vsDir.z * START;
    let sh = CBZ.surfaceHit(sx, sy, sz, _vsDir.x, _vsDir.y, _vsDir.z, reach - START + (hit.wall ? 0.4 : 0.05));
    // nothing drawn at the LOS box: what is drawn is further on (a batched
    // collider standing ~1.5 m proud of its facade, the invisible street plane)
    if (!sh && hit.wall) sh = CBZ.surfaceHit(sx, sy, sz, _vsDir.x, _vsDir.y, _vsDir.z, reach - START + 3);
    if (!sh) return !wallDrawn;        // an undrawn box and nothing behind it: no mark in thin air
    const P = { x: sh.point.x, y: sh.point.y, z: sh.point.z };
    const N = { x: sh.normal.x, y: sh.normal.y, z: sh.normal.z };
    const obj = sh.object, mat = sh.material;
    const dist = (hit.dist != null ? Math.max(0, hit.dist - reach) : 0) + START + sh.distance;
    const floor = N.y > 0.65;
    // the struck face's real colour, and for ground what it kicks up
    const surf = { color: CBZ.surfaceHitColor ? CBZ.surfaceHitColor(sh) : undefined };
    const kind = CBZ.surfaceHitKind ? CBZ.surfaceHitKind(sh, surf.color) : null;
    if (CBZ.bulletImpact) {
      CBZ.bulletImpact(P, N, { kind: "spark", power: cal, material: mat, object: obj, color: surf.color, surface: kind || undefined, exact: true });
      if (cal >= 1.2 && dist < 45 && !floor && CBZ.cityChunk && rng() < (cal - 1.1) * 0.35)
        CBZ.cityChunk(P.x, P.y, P.z, { count: 1, force: 1.4, material: mat, color: surf.color, dirx: N.x, dirz: N.z });
    }
    if (CBZ.bulletHole) {
      const hopts = { size: 0.15 + cal * 0.13, dist: dist, material: mat, object: obj, surface: kind || undefined, exact: true, dir: _vsDir };
      // a PROP (a bench, a bin, a hydrant, a post): the hole is projected onto
      // its real triangles and rides it; big architecture and ground take the
      // one instanced world pool
      if (obj && !obj.isInstancedMesh && !kind && obj.geometry) {
        if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
        const bs = obj.geometry.boundingSphere, sc = obj.matrixWorld.getMaxScaleOnAxis ? obj.matrixWorld.getMaxScaleOnAxis() : 1;
        if (bs && bs.radius * sc < 2.5) hopts.parent = obj;
      }
      if (!hopts.parent && hit.wall && hit.wallHit) { const mv = wallWoundParent(hit.wallHit); if (mv && obj && isUnder(obj, mv)) hopts.parent = mv; }
      let made = CBZ.bulletHole(P, N, hopts);
      if (!made && hopts.parent) { delete hopts.parent; made = CBZ.bulletHole(P, N, hopts); }
    }
    // the wall the resolver struck IS what you see: the wall's own gameplay
    const sameWall = hit.wall && !floor && Math.hypot(P.x - hit.point.x, P.y - hit.point.y, P.z - hit.point.z) < 0.45;
    if (sameWall) {
      const wallObj = hit.wallHit && hit.wallHit.object;
      const pieceId = wallObj && wallObj.userData && wallObj.userData.pieceId;
      if (pieceId != null && CBZ.structDamage) CBZ.structDamage.hit(pieceId, w.damage, "bullet");
      if ((CBZ.modeHas ? CBZ.modeHas("breach") : CBZ.game.mode === "city") &&
          cal >= 1.2 && !w.pellets && CBZ.cityFracture && CBZ.cityFracture.chewWall)
        CBZ.cityFracture.chewWall(hit.point.x, hit.point.y, hit.point.z);
      const hl = Math.hypot(N.x, N.z) || 1;
      tryPenetrateOrRicochet(w, hit, shotDir, cal, N.x / hl, N.z / hl, acc);
    }
    if (acc.wallThud < 0) acc.wallThud = dist;
    return true;
  }
  function isUnder(o, root) { for (let p = o; p; p = p.parent) if (p === root) return true; return false; }
  // drawn = visible all the way up AND not a batched-away original (core/batch.js
  // hides wall originals that the merged shell draws instead: those count as drawn)
  function drawnInScene(o) {
    if (!o) return false;
    if (o._cbzBatchHidden || (CBZ.batchWallSliceOf && CBZ.batchWallSliceOf(o))) return true;
    for (let p = o; p; p = p.parent) if (p.visible === false) return false;
    return true;
  }

  /* `segReach` is set ONLY by a flown bullet: the length of the SEGMENT this
     round covered on this frame. It exists because updateBullets rewrites
     hit.dist to the true travelled distance (the damage falloff, the impact
     LOD and the bullet-hole ladder all mean "how far has this round flown"),
     and the glass ray below means something completely different — how far
     along THIS segment to look for a pane. Left conflated, a 300 m sniper
     round shattered every window within 300 m of where it landed. */
  /* A CAR WINDOW A ROUND PASSED THROUGH breaks like real auto glass:
     laminated front windshields spiderweb, craze, spray fine glass into the
     cabin, and blow out under repeated hits or heavy caliber; tempered side &
     rear windows explode on contact into safety-glass dice, Fresnel shards,
     glints, and jagged frame remnants riding the door/body. Already-shattered
     windows pass rounds through open air silently with zero floating marks. */
  const _cgP = new THREE.Vector3();
  function stampCarGlass(hit, shotDir, origin, lim, w, cal) {
    const list = hit && hit.carGlass;
    if (!list || !list.length) return null;
    hit.carGlass = null;                      // once per round
    const nIn = { x: -shotDir.x, y: -shotDir.y, z: -shotDir.z };
    const cVal = cal != null ? cal : (w ? caliber(w) : 1.0);
    const resList = [];
    for (let i = 0; i < list.length; i++) {
      const g = list[i], car = g.car;
      if (!car || !car.group) continue;
      let hitAnyIntact = false;
      for (let e = 0; e < 2; e++) {
        const t = e === 0 ? g.dist : g.out;
        if (t == null || (lim != null && t > lim + 0.05)) continue;
        if (e === 0 && g.brokenIn) continue;
        if (e === 1 && g.brokenOut) continue;
        _cgP.copy(origin).addScaledVector(shotDir, t);
        const n = e === 0 ? (g.nIn || nIn) : (g.nOut || shotDir);
        const paneId = e === 0 ? g.paneIn : g.paneOut;
        if (CBZ.carGlass && CBZ.carGlass.hit) {
          const r = CBZ.carGlass.hit(car, {
            pane: paneId,
            point: { x: _cgP.x, y: _cgP.y, z: _cgP.z },
            normal: n,
            dir: { x: shotDir.x, y: shotDir.y, z: shotDir.z },
            cal: cVal,
            pellets: !!(w && w.pellets),
            dist: t,
            directPlayer: true,
          });
          if (r && !r.alreadyBroken) { hitAnyIntact = true; resList.push(r); }
        } else {
          hitAnyIntact = true;
          if (CBZ.bulletHole) CBZ.bulletHole(_cgP, n, { size: 0.24, parent: car.group, dist: t, car: true, surface: "glass", noProp: true, dir: shotDir });
          if (CBZ.bulletImpact && t < 45) CBZ.bulletImpact(_cgP, n, { kind: "dust", surface: "glass", power: 0.9 * cVal, color: 0xdcf2f8, dir: shotDir });
          if (CBZ.sfx) CBZ.sfx("glass", { volume: 0.65, pitch: 1.1 + rng() * 0.2 });
        }
      }
      // Shooting out a police car's glass (even if the round passes cleanly through
      // empty cabin air without hitting bodywork/crew) alerts the cruiser's crew!
      if (hitAnyIntact && CBZ.cityPoliceUnitHit && !(hit.car === car && !hit.carInside)) {
        try { CBZ.cityPoliceUnitHit(car, "shot", (w && w.pellets ? 1.8 : 4.0) * cVal); } catch (e) {}
      }
    }
    return resList;
  }

  // Resolve glazing once for the exact travelled segment. An earlier
  // implementation extended it past hard cover and behind the muzzle,
  // and could damage a target through a still-intact security pane.
  /* THE SHEET OF SOMEBODY'S RIOT SHIELD, on the same line: it stops there, or goes on to him with what is left of it (hit.thru). */
  function onShield(hit, o, d, reach, w) {
    const RS = CBZ.riotShield; if (!RS || !RS.live.length || !w || w.flame) return hit;
    const h = RS.ray(o, d, hit.dist == null ? reach : Math.min(reach, hit.dist), CBZ.playerChar, hit.actor); if (!h) return hit;
    const k = w.nonlethal ? (RS.hit(h.H, { s: h.s, y: h.y, melee: "rock", force: w.key === "taser" ? 0.1 : 1, dir: d }), 0) : RS.hit(h.H, { s: h.s, y: h.y, round: w.id || w.key, pellets: 1, dir: d });
    const who = h.H.own; if (who && who.kind === "cop" && !who.netKind && CBZ.game.mode === "city" && CBZ.cityHurtCop) CBZ.cityHurtCop(who, 1e-4, { sheet: true, byPlayer: true, fromX: o.x, fromZ: o.z, force: 0 });      // (a shot at an officer, wherever it stopped)
    if (k > 0) { hit.thru = k; return hit; }
    return { heldByGlass: true, onShield: true, point: h.point.clone(), dist: h.t, carGlass: hit.carGlass };
  }
  function throughGlass(hit, o, d, reach, w) { return onShield(throughPanes(hit, o, d, reach), o, d, reach, w); }
  function throughPanes(hit, o, d, reach) {
    const glass = CBZ.cityShatterRay || (econHands() ? CBZ.islandGlassRay : null);
    if (!glass) return hit;
    const q = { directPlayer: true, round: {} };
    const limit = Math.min(reach, hit.dist == null ? reach : hit.dist);
    if (CBZ.game.mode === "gungame" && CBZ.ggRounds) CBZ.ggRounds.along(o, d, limit, "player");
    const pane = glass(o.x, o.y, o.z, d.x, d.y, d.z, limit, true, q);
    if (!pane && CBZ.game.mode !== "city" && econHands() && CBZ.islandGlassRay && glass !== CBZ.islandGlassRay)
      CBZ.islandGlassRay(o.x, o.y, o.z, d.x, d.y, d.z, limit, true, q);
    const stop = q.round.stoppedAt;
    if (stop == null) return hit;
    return { heldByGlass: true, point: o.clone().addScaledVector(d, stop), dist: stop, carGlass: hit.carGlass };
  }
  function panelStruck(car, point, normal, dist, w, shotDir, cal, acc) {
    if (CBZ.cityDamageCar) CBZ.cityDamageCar(car, (w.pellets ? 1.7 : 4.2) * cal, { byPlayer: true, crumple: cal >= 1.0, point: point, normal: normal, dir: shotDir, cal: cal });
    if (CBZ.bulletImpact) {
      CBZ.bulletImpact(point, normal, { kind: "spark", power: cal });
      if (dist < 45) CBZ.bulletImpact(point, normal, { kind: "chip", power: cal * 0.8, color: car.color });
    }
    if (CBZ.bulletHole && car.group) CBZ.bulletHole(point, normal, { size: 0.12 + cal * 0.1, parent: car.group, dist: dist, car: true, dir: shotDir });
    carShudder(car, cal);
    if (acc.carThud < 0) acc.carThud = dist;
  }
  function landRound(w, hit, shotDir, origin, cal, acc, segReach) {
      // the car windows this round went in (and out) through, then the person
      // in the seat it reached: a blob seat becomes its real body right here,
      // so the round lands on somebody who can bleed and die at the wheel.
      const cgRes = stampCarGlass(hit, shotDir, origin, segReach != null ? segReach : hit.dist, w, cal);
      if (cgRes && cgRes.length) hit._carGlassRes = cgRes;
      if (hit.door) {                          // and the hole in the door it came through
        const D = hit.door; panelStruck(D.car, origin.clone().addScaledVector(shotDir, D.dist), D.normal, D.dist, w, shotDir, cal, acc);
      }
      if (hit.seat && !hit.actor) {
        const who = CBZ.carSeatTake ? CBZ.carSeatTake(hit.seat.car, hit.seat.seat) : null;
        if (who) hit.actor = who;
        else if (CBZ.netSeatStruck && CBZ.netSeatStruck(hit.seat, w, hit)) { acc.hitSomething = true; acc.head = acc.head || hit.head; if (CBZ.gore && CBZ.gore.spray && !w.nonlethal) CBZ.gore.spray(hit.point, 0.5, shotDir); return; }
        else { hit.car = hit.seat.car; hit.carInside = true; hit.normal = { x: -shotDir.x, y: -shotDir.y, z: -shotDir.z }; }
      }
      if (hit.heldByGlass) return;
      // Shooting a shop cash register pops its cash drawer open showing the bills inside.
      if (!w.nonlethal && CBZ.cityRegisters && CBZ.cityRegisters.hitRay) {
        const rReach = (segReach != null ? segReach : (hit.dist != null ? hit.dist : w.range)) + 0.05;
        CBZ.cityRegisters.hitRay(origin.x, origin.y, origin.z, shotDir.x, shotDir.y, shotDir.z, rReach);
      }
      if (hit.actor) {
        acc.hitSomething = true;
        const r = gunHit(hit, w, shotDir);
        acc.head = acc.head || r.head;
        acc.down = acc.down || r.down;
        // taserfx owns the contact glow/arcs; the generic round impact is a
        // large white bullet spark that visually erases the two probe contacts.
        // a non-lethal round (beanbag) on a body: a puff off the cloth, no blood
        if (w.nonlethal && w.key !== "taser" && CBZ.bulletImpact) CBZ.bulletImpact(hit.point, { x: -shotDir.x, y: 0.3, z: -shotDir.z }, { kind: "dust", color: 0x9a948a, power: 0.5 });
        // One small flesh response per round/pellet. The death path already emits
        // its single full gore event; calling that here as well used to create a
        // pool-sized explosion for every pellet in a shotgun blast.
        if (!w.nonlethal && !hit.actor.animal && CBZ.gore && CBZ.gore.spray) {
          const wet = w.pellets ? 0.34 : (r.head ? 0.95 : 0.58) * Math.max(0.7, cal);
          CBZ.gore.spray(hit.point, wet, shotDir, goreOpts(hit, w, cal));
        }
        // the body CARRIES the hit: a dark entry wound stamped on the struck
        // part + blood soaking into the clothing (systems/wounds.js). Per
        // pellet — a shotgun blast scatters wounds (wounds.js caps the burst).
        // `dir` is what lets wounds.js work out where the round came OUT.
        // shotDir is the normalised ray this shot was fired along and was
        // already in scope — it just was not handed over, so the player's own
        // shots produced entry marks only while SWAT fire (the one caller that
        // did pass a direction) got exits.
        if (CBZ.bodyWound && !w.nonlethal && !hit.actor.animal && (!r.down || hit.actor.kind === "cop")) CBZ.bodyWound(hit.actor, hit.point, { head: hit.head, cal, dir: shotDir });
      } else if (hit.corpse) {
        // DOWNED BODY (every game): keep shooting it — it accumulates holes AND
        // jerks. CBZ.corpseHit (systems/bodyfall.js) re-kicks a verlet slot
        // (city/ragdoll.js) or shoves and jolts a body lying in its collapse,
        // and STAMPS the wound itself — so we do NOT call bodyWound here (that
        // would double-stamp). Force scales with caliber on the same scale
        // cityRagdoll uses (~6 pistol .. ~14 shotgun).
        acc.hitSomething = true;
        const force = (w.pellets ? 5.2 : 4.4) * (0.65 + 0.42 * cal) * (w.knock || 1);
        const corpseOpts = { cal, head: hit.head, by: CBZ.player, wkey: w.key, part: hit.part || null, exact: !!hit.part, pellets: w.pellets || 0 };
        // down but not dead, or kneeling with his hands up (warlord/line.js)
        if (hit.corpse.onShot && !w.nonlethal) hit.corpse.onShot(hit.point, shotDir, corpseOpts);
        const took = CBZ.corpseHit ? CBZ.corpseHit(hit.corpse, hit.point, shotDir, force, corpseOpts) : false;
        if (!took && !w.nonlethal) {
          if (CBZ.bodyWound) CBZ.bodyWound(hit.corpse, hit.point, { head: hit.head, cal, dir: shotDir, wkey: w.key, part: hit.part || null, exact: !!hit.part });
          if (CBZ.vitals) CBZ.vitals.wound(hit.corpse, { kind: "bullet", point: hit.point, head: hit.head, cal });   // the pool grows
          if (CBZ.goreCorpseShot) CBZ.goreCorpseShot(hit.corpse, hit.point, shotDir, corpseOpts);
        }
        const bloodRem = CBZ.goreBloodLeft ? CBZ.goreBloodLeft(hit.corpse) : 1;
        if (!w.nonlethal && bloodRem > 0.005 && CBZ.gore && CBZ.gore.spray) {
          const bloodScale = 0.22 + 0.78 * Math.sqrt(bloodRem);
          CBZ.gore.spray(hit.point, (w.pellets ? 0.35 : 0.55 * cal) * bloodScale, shotDir, goreOpts(hit, w, cal));
        } else if (!w.nonlethal && bloodRem <= 0.005 && CBZ.bulletImpact) {
          // Completely drained body: dry cloth/flesh puff instead of infinite red spray
          CBZ.bulletImpact(hit.point, { x: -shotDir.x, y: 0.35, z: -shotDir.z }, { kind: "dust", color: 0x6b5a52, power: 0.35 });
        }
        // what this gun does to a head it does to a dead man's too (gore.js)
        if (hit.head && !w.nonlethal && CBZ.goreHead) CBZ.goreHead(hit.corpse, { dir: shotDir, point: hit.point, wkey: w.key, dist: hit.dist });
      } else if (hit.crowdRow != null) {
        // a person in a crowd (crowdstore.js): the round lands, the people round them run
        acc.hitSomething = true;
        if (!w.nonlethal && CBZ.crowds) {
          const to = CBZ.crowds.shoot(hit.crowdRow, { head: hit.head, cal: cal, byPlayer: true, cause: "gunfire", fromX: origin.x, fromZ: origin.z });
          if (to === CBZ.crowds.DEAD) acc.down = true;
        }
        acc.head = acc.head || hit.head;
        // a child in the crowd (the store's prot row) is never hurt: no blood
        const kidRow = !!(CBZ.crowds && CBZ.crowds.S.prot && CBZ.crowds.S.prot[hit.crowdRow]);
        if (!w.nonlethal && !kidRow && CBZ.gore && CBZ.gore.spray) CBZ.gore.spray(hit.point, hit.head ? 0.9 : 0.55, shotDir, goreOpts(hit, w, cal));
      } else if (hit.aircraft) {
        // bullets chip the gunship — sparks off the hull, damage routed to the heli
        acc.hitSomething = true;
        if (CBZ.cityAircraftDamage) CBZ.cityAircraftDamage(w.damage, origin.x, origin.z);
        if (CBZ.bulletImpact) CBZ.bulletImpact(hit.point, { x: -shotDir.x, y: 0.4, z: -shotDir.z }, { kind: "spark", power: 1.3 });
      } else if (hit.lightAir) {
        // plain gunfire on Air-1 / the ambient GA fleet: route the round into the
        // module's own hp pool (police.js / airtraffic.js) via the callback the ray
        // test attached — a small per-bullet chip, so it takes a burst. Same spark +
        // decal feedback as the gunship; the module owns the wounded-smoke + down arc.
        acc.hitSomething = true;
        if (hit.lightAir.hitBullet) hit.lightAir.hitBullet(w.damage, origin.x, origin.z, hit.lightAir.rec);
        if (CBZ.bulletImpact) CBZ.bulletImpact(hit.point, { x: -shotDir.x, y: 0.4, z: -shotDir.z }, { kind: "spark", power: 1.3 });
      } else if (hit.civilAircraft) {
        // The parked gate plane itself takes the round. Damage, boarding and
        // later flight all share this record, so a wreck can never be hijacked.
        acc.hitSomething = true;
        if (CBZ.cityDamageCivilAircraft) CBZ.cityDamageCivilAircraft(hit.civilAircraft, w.damage, hit.point, { byPlayer: true });
        if (CBZ.bulletImpact) CBZ.bulletImpact(hit.point, { x: -shotDir.x, y: 0.35, z: -shotDir.z }, { kind: "spark", power: Math.max(1, cal) });
      } else if (hit.car && hit.carInside) {
        // through the glass and into the seats / floor / headliner: the cabin
        // keeps the round. Upholstery and carpet take it quietly — a puff of
        // stuffing, no paint chips, no sheet-metal hole.
        acc.hitSomething = true;
        if (CBZ.cityDamageCar) CBZ.cityDamageCar(hit.car, (w.pellets ? 0.6 : 1.4) * cal, { byPlayer: true, crumple: false, point: hit.point, normal: hit.normal, dir: shotDir, cal: cal });
        if (CBZ.bulletImpact && hit.dist < 45) CBZ.bulletImpact(hit.point, hit.normal, { kind: "dust", power: 0.5 * cal, color: 0x4a4640 });
      } else if (hit.car) {
        // CALIBER vs SHEET METAL: real engine damage (rifle rounds punch panels
        // ~2x harder than a 9mm; heavy rounds also dent), a panel shudder, paint
        // chips in THIS car's coat, and a persistent hole that RIDES the panel.
        panelStruck(hit.car, hit.point, hit.normal, hit.dist, w, shotDir, cal, acc);
      } else if (visibleStrike(w, hit, shotDir, origin, cal, acc)) {
        // the round stopped in a surface you can SEE (systems/surfacehit.js):
        // street, footway, kerb, lot, paving, a bench, a bin, a wall. Its mark,
        // chips and dust are all made there, in that surface's own material.
      } else if (hit.wall) {
        // B5: a confirmed losBlockers hit whose struck object carries
        // userData.pieceId (systems/pieces.js stamps this on every piece
        // mesh it builds) is a player-built piece taking a bullet — chip it
        // for the weapon's base damage (structdamage.js applies the wood-
        // tier bullet mult, ~0.35, so ~30 rifle rounds fell a 250hp wall).
        // Only wall/doorframe-shaped pieces register as losBlockers today
        // (systems/building.js's blockLOS flags), so this is the whole
        // hit-testable set this wave; other bullet paths (car/actor/corpse/
        // crowd/aircraft above) have no piece concept to hook.
        const wallObj = hit.wallHit && hit.wallHit.object;
        const pieceId = wallObj && wallObj.userData && wallObj.userData.pieceId;
        if (pieceId != null && CBZ.structDamage) CBZ.structDamage.hit(pieceId, w.damage, "bullet");
        // surface normal of the struck wall (faces back toward the shooter):
        // walls in this game are near-vertical, so reflect the shot dir onto the
        // horizontal plane for a believable ricochet cone + a persistent hole.
        const nx = -shotDir.x, nz = -shotDir.z;
        const nl = Math.hypot(nx, nz) || 1;
        const wnx = nx / nl, wnz = nz / nl;
        if (CBZ.bulletImpact) {
          // the struck face's OWN material + colour: the impact throws chips
          // of what was hit (gunfx.js: sparks only off metal)
          const surf = surfaceAt(hit.wallHit);
          CBZ.bulletImpact(hit.point, { x: wnx, y: 0.18, z: wnz }, { kind: "spark", power: cal, material: surf.material, object: surf.object, color: surf.color });
          // heavy rounds CHEW concrete: a second dust kick + the odd chunk
          // knocked clean off the face (LOD: only worth drawing inside ~45u)
          if (cal >= 1.2 && hit.dist < 45) {
            CBZ.bulletImpact(hit.point, { x: wnx, y: 0.3, z: wnz }, { kind: "dust", power: cal - 0.3, material: surf.material, object: surf.object, color: surf.color });
            if (CBZ.cityChunk && rng() < (cal - 1.1) * 0.45) CBZ.cityChunk(hit.point.x, hit.point.y, hit.point.z, { count: 1, force: 1.6, material: surf.material, color: surf.color, dirx: wnx, dirz: wnz });
          }
        }
        // persistent pock — static walls remember the hit in world space;
        // moving doors carry the same mark with the panel when they open.
        // The hole lies on the STRUCK FACE's own normal (not the shot direction
        // flattened to horizontal — that tilted every oblique hole off the
        // wall) and is drawn in the struck material (gunfx.js atlas).
        if (CBZ.bulletHole) {
          const hs = surfaceAt(hit.wallHit);
          const fn = faceNormalOf(hit.wallHit, shotDir);
          CBZ.bulletHole(hit.point, fn || { x: wnx, y: 0, z: wnz }, {
            size: 0.15 + cal * 0.13, dist: hit.dist,
            parent: wallWoundParent(hit.wallHit),
            material: hs.material, object: hs.object,
          });
        }
        else if (CBZ.cityBulletHole) CBZ.cityBulletHole(hit.point.x, hit.point.y, hit.point.z, wnx, 0, wnz);
        // rifle-class rounds CHEW: sustained heavy fire on one wall cell quietly
        // grinds open a murder hole (city/fracture.js counts per 1.2u cell)
        if ((CBZ.modeHas ? CBZ.modeHas("breach") : CBZ.game.mode === "city") &&
            cal >= 1.2 && !w.pellets && CBZ.cityFracture && CBZ.cityFracture.chewWall)
          CBZ.cityFracture.chewWall(hit.point.x, hit.point.y, hit.point.z);
        if (acc.wallThud < 0) acc.wallThud = hit.dist;
        // (d) PENETRATION / RICOCHET — purely additive flavor on top of the
        // normal wall mark above; rare + telegraphed (see the function header).
        tryPenetrateOrRicochet(w, hit, shotDir, cal, wnx, wnz, acc);
      } else if (segReach == null && shotDir && shotDir.y < -0.015) {
        // Hitscan ground impact: rounds aimed downward at roads/forecourts hit
        // the asphalt/dirt (sparks/dust + igniting ground oil/fuel slicks).
        const gy0 = typeof CBZ.groundAt === "function" ? +CBZ.groundAt(origin.x, origin.z) : 0.09;
        if (isFinite(gy0) && origin.y > gy0) {
          const tG = (gy0 - origin.y) / shotDir.y;
          if (tG > 0.15 && tG <= (hit.dist != null ? hit.dist : w.range)) {
            const gx = origin.x + shotDir.x * tG;
            const gz = origin.z + shotDir.z * tG;
            const gy = typeof CBZ.groundAt === "function" ? +CBZ.groundAt(gx, gz) : gy0;
            const gPt = { x: gx, y: (isFinite(gy) ? gy : gy0) + 0.02, z: gz };
            const surf = CBZ.game.mode === "city" ? "asphalt" : "dirt";
            if (CBZ.bulletImpact) CBZ.bulletImpact(gPt, { x: 0, y: 1, z: 0 }, { kind: "dust", surface: surf, power: cal });
            if (CBZ.bulletHole) CBZ.bulletHole(gPt, { x: 0, y: 1, z: 0 }, { size: 0.10 + cal * 0.08, dist: tG, noProp: true, surface: surf });
          }
        }
      }
  }

  /* ============================================================ PROJECTILES
     THE ROUND LEAVES THE BARREL AND THEN IT HAS TO GET THERE.

     WHAT WAS WRONG. Every bullet in this game was a Raycaster call in the same
     frame as the trigger pull, and the ONE weapon that pretended otherwise —
     the sniper — did it by bending a hitscan ray downward by an invented angle
     and delaying the HIT MARKER by an invented number of milliseconds. So a
     400 m shot arrived instantly, drop was a cosmetic nudge nobody could aim
     around, and the scope's mil ticks marked nothing.

     WHAT IS TRUE NOW. A rifle-class round is a real body: it leaves the muzzle
     at the cartridge's published velocity, loses speed to drag at a rate
     solved from that cartridge's published retained velocity at 300 m, and
     falls at 9.81 m/s^2 the whole way. Each frame it resolves the SEGMENT it
     covered (one raycast, through the same resolveShot every hitscan round
     uses, so cover, cars, glass and actors all behave identically) and lands
     through landRound() above the instant it touches something.

     In both city games every single-projectile firearm travels. Other
     modes keep their existing rifle cutoff. Buckshot is a bounded volley
     of rays. Tasers and launchers have their own effects and timing.
     cfg_WEAPON_BALLISTICS=0 disables projectile simulation. */
  const GRAV = 9.81;
  function ballisticRound(w) {
    return !!(w && w.v0 > 0 && (w.v0 >= 600 || CBZ.game.mode === "city") && !w.nonlethal && !w.pellets && !w.melee && !w.explosive &&
      CBZ.CONFIG.WEAPON_BALLISTICS !== false);
  }
  /* Time of flight to `dist`, integrated the same way the live bullet is
     stepped: v(t) = v0 * exp(-dragK * t), so distance is the integral of that
     and the inverse has a closed form. Used by the latency audit and by any
     tool asking "how long is this round in the air". */
  function bulletFlightTime(w, dist) {
    // ONE LAW: weapons/ballistics.js owns the flight maths every gun shares
    if (CBZ.ballistics) return Math.min(12, CBZ.ballistics.tof(w.v0 || 0, w.dragK || 0, dist));
    const v0 = w.v0 || 0, k = w.dragK || 0;
    if (v0 <= 0) return 0;
    if (k <= 1e-4) return dist / v0;
    const reach = v0 / k;                     // asymptotic maximum travel
    if (dist >= reach * 0.999) return 12;     // never gets there
    return -Math.log(1 - dist / reach) / k;
  }
  CBZ.bulletFlightTime = bulletFlightTime;
  /* THE DROP, in metres, of a level shot at `dist`. Not used by the sim (the
     live bullet just falls); published because a probe has to be able to state
     the holdover the mil ticks are for, and re-deriving it in the tool is how
     a tool ends up measuring its own arithmetic. */
  CBZ.bulletDrop = function (w, dist) {
    if (!ballisticRound(w)) return 0;
    const t = bulletFlightTime(w, dist);
    return 0.5 * GRAV * t * t;
  };

  const BULLET_MAX = 24;
  const bullets = [];
  for (let i = 0; i < BULLET_MAX; i++) {
    bullets.push({ live: false, w: null, cal: 1, t: 0, dist: 0, max: 0,
                   x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, acc: newLand(), muzzle: new THREE.Vector3() });
  }
  let bulletIdx = 0;
  // Integrate the exponential along the original bore, with independent
  // gravitational fall. Never damp gravity or apply a whole frame of drag
  // to the distance already travelled. Matches bulletDrop and tof exactly.
  function stepBullet(b, dt) {
    const k = b.w.dragK || 0, dv = k > 1e-4 ? Math.expm1(-k * dt) : 0;
    const ds = k > 1e-4 ? -dv / k : dt, vy = b.vy + GRAV * b.t;
    b.x += b.vx * ds; b.z += b.vz * ds;
    b.y += vy * ds - GRAV * dt * (b.t + dt * 0.5);
    b.t += dt;
    b.vx *= 1 + dv; b.vz *= 1 + dv; b.vy = vy * (1 + dv) - GRAV * b.t;
  }
  const _bPrev = new THREE.Vector3(), _bNow = new THREE.Vector3(), _bDir = new THREE.Vector3();
  const _UPN = { x: 0, y: 1, z: 0 };
  const _bGnd = new THREE.Vector3();

  // Clamp the sweep BEFORE doing any world queries, breaking glass or
  // drawing streaks. A frame spanning the range limit ends on that limit.
  function flightSegment(b, dt, start, end, dir) {
    start.set(b.x, b.y, b.z);
    stepBullet(b, dt);
    end.set(b.x, b.y, b.z);
    const span = b.span = end.distanceTo(start);
    if (!(span > 1e-8)) return 0;
    dir.copy(end).sub(start).multiplyScalar(1 / span);
    const seg = Math.min(span, b.max - b.dist);
    if (seg < span) end.copy(start).addScaledVector(dir, seg);
    return seg;
  }
  // Only root-find at a crossing. An underground shot (tunnel, cellar)
  // starting under the outdoor height field stays in its actual room.
  function groundCrossing(o, d, reach) {
    const height = CBZ.groundAt;
    if (!height) return o.y > 0.09 && o.y + d.y * reach <= 0.09 ? (0.09 - o.y) / d.y : Infinity;
    let hi = reach, lo = 0;
    let h1 = o.y + d.y * hi - height(o.x + d.x * hi, o.z + d.z * hi);
    if (!(h1 <= 0)) return Infinity;
    let h0 = o.y - height(o.x, o.z);
    if (!(h0 > 0)) return Infinity;
    for (let i = 0; i < 9; i++) {
      const t = i === 0 ? hi * h0 / (h0 - h1) : (lo + hi) * 0.5;
      const h = o.y + d.y * t - height(o.x + d.x * t, o.z + d.z * t);
      if (Math.abs(h) < 0.0001) return t;
      if (h > 0) lo = t; else hi = t;
    }
    return hi;
  }
  function struckTarget(hit) {
    return hit && (hit.actor || hit.seat || hit.wall || hit.car || hit.corpse ||
      hit.crowdRow != null || hit.aircraft || hit.civilAircraft || hit.lightAir);
  }
  // A visible bench can be closer than the person behind it WITHIN one
  // timestep. Compare all candidates first. Keep the resolver on ties so
  // damageable walls, glass and vehicles retain their gameplay behaviour.
  function clipShot(hit, o, d, reach, terrain, preview) {
    const limit = struckTarget(hit) ? Math.min(reach, hit.dist) : reach;
    const vs = CBZ.surfaceHit && CBZ.surfaceHit(o.x, o.y, o.z, d.x, d.y, d.z, limit, !!preview);
    const v = vs && vs.distance >= 0 && vs.distance <= limit ? vs.distance : Infinity;
    const t = terrain ? groundCrossing(o, d, Math.min(limit, v)) : Infinity;
    const stop = Math.min(t, v);
    if (stop > limit || (struckTarget(hit) && stop + 0.002 >= limit)) return hit;
    // HUD callers only compare identity. They do not need a point,
    // debris, glass damage or a blocking geometry build.
    if (preview) return null;
    return { point: o.clone().addScaledVector(d, stop), dist: stop, ground: t + 0.002 < v,
      visible: v <= t + 0.002, carGlass: hit.carGlass, actor: null, wall: false };
  }
  // Observer rounds use identical integration. Only test scenery here.
  // The shooter's collision owns all damage, including moving targets.
  const _obsA = new THREE.Vector3(), _obsB = new THREE.Vector3(), _obsD = new THREE.Vector3();
  CBZ.fpsStepObserved = function (b, dt, detail) {
    const seg = flightSegment(b, dt, _obsA, _obsB, _obsD);
    if (!(seg > 0)) return 0;
    const wall = wallDistance(_obsA, _obsD, seg);
    let len = wall ? Math.min(seg, wall.distance) : seg;
    const vs = detail && CBZ.surfaceHit && CBZ.surfaceHit(_obsA.x, _obsA.y, _obsA.z, _obsD.x, _obsD.y, _obsD.z, len, true);
    if (vs) len = Math.min(len, vs.distance);
    const ground = groundCrossing(_obsA, _obsD, len);
    b.ox = _obsA.x; b.oy = _obsA.y; b.oz = _obsA.z;
    b.dx = _obsD.x; b.dy = _obsD.y; b.dz = _obsD.z;
    b.ground = ground < len - 0.002;
    if (b.ground) len = ground;
    if (vs || wall || b.ground) {
      b.phase = 1;
      b.bx = b.ox + b.dx * len; b.by = b.oy + b.dy * len; b.bz = b.oz + b.dz * len;
      const n = vs && vs.normal || (wall && faceNormalOf(wall, _obsD));
      b.nx = n ? n.x : -b.dx; b.ny = n ? n.y : -b.dy; b.nz = n ? n.z : -b.dz;
      b.obj = vs ? vs.object : wall && wall.object;
      b.mat = vs ? vs.material : null;
    }
    b.dist += len;
    return len;
  };
  function launchBullet(w, origin, dir, cal, suppressed, scratch) {
    const b = scratch || bullets[bulletIdx];
    if (!scratch) bulletIdx = (bulletIdx + 1) % bullets.length;
    b.clock = null; b.serial = 0; b.remaining = b.stepFraction = 0;
    b.live = true; b.w = w; b.cal = cal; b.t = 0; b.dist = 0;
    b.tracer = !scratch && nextIsTracer(w); b.tcol = tracerColorOf(w); b.mm = boreOf(w);
    b.max = w.range; b.suppressed = !!suppressed;
    b.muzzle.copy(origin);
    b.x = origin.x; b.y = origin.y; b.z = origin.z;
    const v = w.v0 || 800;
    b.vx = dir.x * v; b.vy = dir.y * v; b.vz = dir.z * v;
    newLand(b.acc);
    return b;
  }
  let roundNumber = 0;
  // Only wake between frames for a round passing near a player. The
  // estimate schedules work, never a hit. Re-run the actual world sweep
  // up to elapsed time, including intervening cover and gravity. The
  // others move meanwhile, from where the last picture (posedAt) has them
  // to where one drawn now would have them (netactors.js).
  let posedAt = 0;
  function wakeAtPass(b, dir) {
    if (!CBZ.netRemoteActor || !CBZ.net.players || typeof setTimeout !== "function") return;
    let nearest = Infinity;
    for (const id of CBZ.net.players.keys()) {
      const r = CBZ.netRemoteActor(id);
      if (!r?.pos || r.dead || r.loading || r.driving) continue;
      const x=r.pos.x-b.x, y=r.pos.y+1-b.y, z=r.pos.z-b.z;
      const d=x*dir.x+y*dir.y+z*dir.z;
      if (d>0 && d<=b.max && d<nearest && x*x+y*y+z*z-d*d<6.25) nearest=d;
    }
    if (!Number.isFinite(nearest)) return;
    const wait=bulletFlightTime(b.w, nearest+.06)*1000;
    if (!(wait>0 && wait<130)) return;
    const serial=b.serial;
    setTimeout(function () {
      if (!b.live || b.serial!==serial || b.clock==null || !CBZ.net.active || CBZ.net.roomEpoch!==b.roomEpoch ||
          CBZ.game.mode!=="city" || CBZ.game.state!=="playing" || CBZ.cardUp || document.hidden) return;
      const now=performance.now(), elapsed=now-b.clock, since=now-posedAt;
      if (elapsed<.1 || elapsed>100 || since<elapsed-.01 || since>100 || !CBZ.netStrideAhead?.(since)) return;
      b.clock=now;
      b.early=true;
      try { stepRound(b,elapsed/1000,elapsed/since,1); } finally { b.early=false; }
    }, Math.max(0,Math.ceil(wait-(performance.now()-b.clock))));
  }
  // sweep: how much of the others' stride this step takes; past: 1 if that stride begins at their drawn pose, 0 if it ends there.
  function stepRound(b, elapsed, sweep, past = 0) {
    // Segments at most 1/30 s long keep gravity chord error below 1.4 mm.
    const n=Math.min(6,Math.ceil(elapsed*30));
    for (let j=0;b.live && j<n;j++) {
      b.stepFraction = sweep/n;
      b.remaining = b.stepFraction*(n-j) - past;
      advanceBullet(b,elapsed/n);
    }
  }
  function updateBullets(dt) {
    if (!(dt > 0)) return;
    let now;
    if (CBZ.net?.active) posedAt = now = performance.now();
    for (let i=0;i<bullets.length;i++) {
      const b=bullets[i];
      if (!b.live) continue;
      if (b.clock == null) {
        stepRound(b,dt,0);
        continue;
      }
      if (!CBZ.net?.active || b.roomEpoch !== CBZ.net.roomEpoch) { b.live=false; continue; }
      if (now == null) now=performance.now();
      // A touch between two frames did not happen at the prior frame.
      // A deadline callback may already have simulated part of the step.
      const since=(now-b.clock)/1000;
      const elapsed=since>.25 ? Math.min(.2,dt) : Math.min(.2,since);
      if (elapsed<=0) continue;
      b.clock=now;
      stepRound(b,elapsed,Math.min(1,elapsed/dt));
    }
  }
  function advanceBullet(b, dt) {
    const seg = flightSegment(b, dt, _bPrev, _bNow, _bDir), w = b.w;
    if (!(seg > 0)) { b.live = false; return; }
    const resolved = clipShot(resolveShot(w, _bDir, _bPrev, seg, true, null, b), _bPrev, _bDir, seg, true);
    const hit = throughGlass(resolved, _bPrev, _bDir, seg, w);
    const struck = struckTarget(hit) || hit.visible || hit.ground || hit.heldByGlass;
    const end = struck ? hit.point : _bNow;
    const len = struck ? hit.dist : seg;
    if (CBZ.roundStreak) CBZ.roundStreak(_bPrev.x, _bPrev.y, _bPrev.z, end.x, end.y, end.z, b.tracer, b.tcol, b.mm, dt);
    b.dist += len;
    if (struck || b.dist >= b.max - 1e-7 || b.t >= 4) b.live = false;
    if (struck && !hit.ground) {
      // Falloff uses total distance, glass and other ray queries use the
      // final sweep only. The shooter may already have switched weapons.
      hit.dist = b.dist;
      hit.suppressed = b.suppressed; hit.muzzle = b.muzzle;
      if (b.serial) {
        hit.round = b.serial;
        if (hit.actor || hit.crowdRow != null || hit.corpse || hit.seat) CBZ.net.roundLanded?.(b.serial,hit);
      }
      landRound(w, hit, _bDir, _bPrev, b.cal, b.acc, len);
      roundFeedback(w, b.cal, b.acc);
      return hit;
    }
    if (hit.carGlass) stampCarGlass(hit, _bDir, _bPrev, len, w, b.cal);
    if (hit.ground) {
      _bGnd.copy(end); _bGnd.y += 0.02;
      const surf = CBZ.game.mode === "city" ? "asphalt" : "dirt";
      if (CBZ.bulletImpact) CBZ.bulletImpact(_bGnd, _UPN, { kind: "dust", surface: surf, power: b.cal });
      if (CBZ.bulletHole) CBZ.bulletHole(_bGnd, _UPN, { mm: b.mm, noProp: true, surface: surf });
      return hit;
    }
  }
  /* WHAT A LEVEL SHOT DOES AT RANGE — DRIVE-ONLY, for
     tools/warlord-cover-check.mjs. It runs the SAME stepBullet the live round
     runs, on a scratch body, with no world in the way: fire dead level from
     the origin and report how far the round has fallen by the time it has
     covered `dist`. It exists because the alternative is a tool re-deriving
     the drop in node, which measures the tool's arithmetic and not the game's.
     A hitscan weapon answers 0, which is the truthful answer for one. */
  CBZ.fpsBallisticProbe = function (id, dist, step) {
    const w = CBZ.weaponById ? CBZ.weaponById(id) : null;
    if (!w) return null;
    const out = { id: id, ballistic: ballisticRound(w), v0: w.v0 || 0, dist: dist,
                  drop: 0, tof: 0, vEnd: w.v0 || 0 };
    if (!out.ballistic) return out;
    const b = { w: w, t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: -(w.v0 || 800) };
    const h = Math.max(1 / 1000, Math.min(0.2, step || 1 / 480));
    const arrival = Math.min(6, bulletFlightTime(w, Math.max(0, dist)));
    while (arrival - b.t > 1e-10) stepBullet(b, Math.min(h, arrival - b.t));
    out.drop = -b.y; out.tof = b.t; out.travel = -b.z;
    out.vEnd = Math.round(Math.hypot(b.vx, b.vy, b.vz));
    return out;
  };
  /* ONE ROUND, FROM HERE, THIS WAY — DRIVE-ONLY (capture presets). The same
     resolveShot + landRound a hitscan trigger pull runs, with the muzzle and
     direction given, so a staged shot lands exactly where it is aimed (the
     player's aim stack is not in the question). Answers what the round met. */
  CBZ.fpsTraceShot = function (id, ox, oy, oz, dx, dy, dz, segment) {
    const w = CBZ.weaponById ? CBZ.weaponById(id) : null;
    if (!w) return null;
    const o = new THREE.Vector3(ox, oy, oz), d = new THREE.Vector3(dx, dy, dz).normalize();
    // A finite lane can exercise the live projectile path without touching
    // anyone beyond its endpoint or advancing other projectiles in flight.
    if (segment && segment.reach > 0 && ballisticRound(w)) {
      if (segment.rear) stopBarrelAtGlass(segment.rear, o);
      const b = launchBullet(w, o, d, caliber(w), false, {acc: {}, muzzle: new THREE.Vector3()});
      b.max = Math.min(w.range, segment.reach);
      const dt = Math.max(1/480, Math.min(1/30, segment.dt || 1/60));
      let hit;
      try { while (b.live) hit = advanceBullet(b, dt); } finally { b.live = false; }
      return { dist: b.dist, kind: hit ? (reticleHitKind(hit) || (hit.ground ? "ground" : hit.heldByGlass ? "glass" : "surface")) : "",
        actor: hit && hit.actor ? { dead: !!hit.actor.dead, hp: hit.actor.hp } : null };
    }
    const bare = findActorHit(o, d, 60, w, false);
    const ch0 = findCarHit(o, d, 60);
    const hit = throughGlass(resolveShot(w, d, o), o, d, w.range, w);
    const out = { carT: ch0 ? +ch0.dist.toFixed(2) : null, bare: bare ? { dist: +bare.dist.toFixed(2), occ: !!bare.occupant, inCar: !!(bare.actor && bare.actor.inCar) } : null, kind: reticleHitKind(hit), dist: hit.dist, glass: hit.carGlass ? hit.carGlass.length : 0,
                  seat: !!hit.seat, carInside: !!hit.carInside };
    landRound(w, hit, d, o, caliber(w), newLand(), null);
    out.actor = hit.actor ? { dead: !!hit.actor.dead, hp: hit.actor.hp, inCar: !!hit.actor.inCar } : null;
    if (hit._carGlassRes) out.carGlassHits = hit._carGlassRes;
    return out;
  };
  CBZ.fpsBulletsInFlight = function () {
    let n = 0;
    for (let i = 0; i < bullets.length; i++) if (bullets[i].live) n++;
    return n;
  };

  const _shotAcc = newLand();
  // Tangent of the half-angle used by spreadDir, shared with the HUD.
  function shotCone(w, kick, heat) {
    const supported = bipodActive(w);
    const moving = supported ? 0 : (CBZ.player.grounded === false ? 0.6 : Math.min(1, (CBZ.player.speed || 0) / 6));
    const moveBloom = w.spread * moving * (w.moveSpread || 1.4);
    const raised = aimHeld ? (fps.active && CBZ.sights?.fpAdsK ? CBZ.sights.fpAdsK() : 1) : 0;
    const stance = STANCE_SPREAD[stanceOf()] || 1;
    const pressure = CBZ.suppressionAccuracyMul ? CBZ.suppressionAccuracyMul(CBZ.player) : 1;
    const mod = CBZ.gunModsSpreadMul ? CBZ.gunModsSpreadMul(w.id || w.key) : 1;
    return (w.spread * (1 + kick * 0.18) + heat + moveBloom) * (1 - 0.6 * raised) *
      stance * (supported ? 0.32 : 1) * pressure * mod;
  }
  // Carry the fractional frame between shots in a held burst. At most
  // one shot per frame, with no backlog after a hitch or trigger release.
  function nextShotDelay(interval, late) {
    return late < interval ? interval - late : interval;
  }
  function shoot(late = 0) {
    if (CBZ.cityMenuOpen && CBZ.game.mode === "city") { triggerHeld = false; return; }
    if (!(fps.active || shoulderActive() || carGun()) || CBZ.game.state !== "playing" || CBZ.player.dead || (CBZ.player.stun || 0) > 0 || (CBZ.player.driving && !carGun()) || CBZ.player._swim) return;
    if (!armed()) {
      if (CBZ.game.mode === "city") return;   // city/combat.js owns unarmed melee in the city
      const hit = aimedActor(MELEE);
      if (!(hit && hit.actor) && punchCD <= 0 && strikeCorpse(false)) { punchCD = 0.38; return; }
      // A PUNCH IS A PUNCH. The swing animates, the body reacts, the health
      // moves; the returned sentence describing all three was the caption.
      // The hand swings AFTER combat.js has agreed to the punch (it is the one
      // that knows the kind and the arm, and whether a swing is still in
      // flight) — the hand used to swing on every click, punch or no punch.
      if (CBZ.punch) {
        const r = CBZ.punch(hit && hit.actor);
        if (r && r.ok) triggerFistPunch();
        if (r && r.msg) { if (CBZ.jailTell) CBZ.jailTell.hint(r.msg, 2.4); else if (CBZ.flashHint) CBZ.flashHint(r.msg, 2.4); }
      }
      else { triggerFistPunch(); CBZ.sfx && CBZ.sfx("whoosh", { volume: .55 }); }
      return;
    }

    const w = weapon();
    /* ---- MELEE WEAPONS DO NOT FIRE -------------------------------------
       The divert happens HERE, above every line that assumes a magazine:
       the mod lookups, the shot cooldown, the reload interrupt, the dry
       click, the round decrement, the recoil ladder, the tracer. A shank
       has none of those and faking them (a 1-round mag that "reloads")
       is how a melee weapon ends up behaving like a very short gun.

       Everything a thrust needs already exists three lines above, in the
       unarmed branch: aimedActor() finds the man in front of you and
       CBZ.punch lands on the animation's drive frame. The stab is the same
       two calls with the blade profile — systems/combat.js owns what a
       blade does; this file only owns the trigger. */
    if (w && w.melee) { meleeStrike(w); return; }
    // ---- attached weapon mods (city/gunmods.js): a suppressor kills the flash
    // + muffles the report, a muzzle brake / grip settles the recoil, a grip /
    // laser tightens the cone. All no-ops (mul 1, supp false) when nothing's on
    // the gun or gunmods.js isn't loaded, so every other mode is byte-identical.
    const _mid = weaponIdOf(fps.weapon);
    const modSupp = !!(CBZ.gunModsSuppressed && CBZ.gunModsSuppressed(_mid));
    const modRec = (CBZ.gunModsRecoilMul && CBZ.gunModsRecoilMul(_mid)) || 1;
    if (shotCD > 0) return;
    if (shieldArm() && CBZ.shieldHand) { const q = aimedActor(1.3); if (q && q.actor && CBZ.shieldHand.close(q.actor)) { shotCD = 0.5; return; } }      // (he stands against the shield)
    if (fps.reloading > 0) {
      if (w.shellReload && fps.rounds[fps.weapon] > 0) {
        fps.reloading = 0;
        CBZ.sfx && CBZ.sfx("rack");
        setAmmoHud();
      } else return;
    }
    if (fps.rounds[fps.weapon] <= 0) { dryClick(); return; }

    // The shot starts when we consume the cartridge. Ray setup, sound
    // and muzzle effects are part of the elapsed time, even on a slow frame.
    const firedAt = CBZ.net?.active ? performance.now() : 0;
    shotCD = nextShotDelay(w.interval, late);
    fps.rounds[fps.weapon]--;
    syncAmmo();
    setAmmoHud();

    // Sample intent before the discharge kicks the view. The first round leaves
    // on the aim the player saw; the next round naturally reads the kicked view.
    // A scoped shot follows the rendered view, including head motion.
    // Reconstructing from yaw and pitch samples next frame's recovery.
    aimForward(preKickAim);

    // Dispersion belongs to the pose at ignition. This shot's bloom
    // and recoil only widen subsequent shots.
    const recoilBefore = recoil, bloomBefore = bloom;
    const RK = 0.32;  // controlled climb; view kick still sells weapon weight
    // BURST RESET: a fire gap > 0.25s wipes the ramp + pattern position, so the
    // next round is a fresh first-shot (soft, dead-centre). sinceShot was
    // accumulated by the frame loop; reset it now that we've fired.
    if (sinceShot > 0.25) shotsInBurst = 0;
    sinceShot = 0;
    const adsK = adsRecoilMul();
    // support ladder: a loaded bipod (crouch+ADS+still, above) is the deepest
    // brace; otherwise PRONE steadies the LMG (~0.45x, physics.js's stance
    // machine publishes the hook — feature-detected so this file stands alone).
    // One choke point: supportK feeds the cosmetic recoil, side kick, bloom
    // pump AND the real pitch/yaw view kicks below.
    /* THE BRACE LADDER. A deployed bipod is the floor; below it, the stance
       the body is actually in. physics.js's playerProneSteady was an LMG-only
       special case bolted on top of a stance the gun otherwise ignored — it
       still composes, so the M249 keeps its extra prone reward, but every
       other weapon in the game now gets paid for going down too. */
    const supportK = bipodActive(w)
      ? 0.34
      : (STANCE_RECOIL[stanceOf()] || 1) * (CBZ.playerProneSteady ? CBZ.playerProneSteady(w) : 1);
    // cosmetic accumulators (viewmodel kick + reticle bloom) — unchanged feel,
    // just softened under ADS so holding RMB visibly settles the gun.
    recoil = Math.min(w.maxRecoil, recoil + w.recoil * RK * adsK * supportK * modRec);
    recoilSide += (rng() * 2 - 1) * w.sideKick * RK * adsK * supportK * modRec;
    /* SETTLE TIME IS PER WEAPON. 0.06 s for everything meant a Desert Eagle
       and an Uzi returned to centre on the same clock. `w.settle` is how long
       the muzzle stays up before the spring starts pulling it back — short on
       a light fast gun, long on a bolt gun you have to work anyway. */
    recoilHold = w.settle > 0 ? w.settle : 0.06;
    // each shot pumps bloom; auto fire stacks fast, single shots barely at all.
    // capped so even mag-dumps stay usable. moving adds extra below in the loop.
    bloom = Math.min(w.spread * 2.6, bloom + w.spread * (w.auto ? 0.9 : 0.45) * adsK * supportK);
    if (!w.noRecoil) {
      // AIM-OFFSET kick (the part that decides where bullets go) — into the
      // dedicated recoilPitch/recoilYaw channels, NOT the player's stored aim.
      const ramp = rampCurve(shotsInBurst, w.rampMax || 1.6);
      // first shot of a fresh burst is SOFTER (0.6x) + dead-centre — pinpoint tap.
      const firstShot = shotsInBurst === 0 ? 0.6 : 1;
      const basePitch = w.climb * RK;
      const jitter = 0.92 + rng() * 0.16;                       // <=8% noise
      const pitchKick = basePitch * ramp * firstShot * jitter * adsK * supportK * modRec;
      /* THE PATTERN IS THE WEAPON'S OWN. YAW_PATTERN was ONE fifteen-entry
         table shared by every automatic weapon in the game, scaled by a single
         per-gun `yawWeave` amplitude — so an AK-47 and an MP5 climbed and
         weaved through the identical shape at different sizes, and there was
         nothing to LEARN about a particular gun. A row's `spray` (weapon-data)
         is that gun's own horizontal signature; the shared table is the
         fallback for anything that has not declared one, so nothing regresses.
         Vertical climb stays w.climb x the ramp: the shape a rifle draws is
         mostly up, and the horizontal is what tells two rifles apart. */
      const sprayTab = (w.spray && w.spray.length) ? w.spray : YAW_PATTERN;
      const pat = sprayTab[shotsInBurst % sprayTab.length];
      const yawKick = (pat * (w.yawWeave || 0.6) + (rng() * 2 - 1) * 0.15) * basePitch * ramp * adsK * supportK * modRec;
      kickView(pitchKick, yawKick);
      shotsInBurst++;
    }
    CBZ.playLog?.log("fire");
    if (CBZ.gunHold && CBZ.gunHold.shot) CBZ.gunHold.shot(CBZ.playerChar, w.key);
    pumpT = w.pump ? 1 : pumpT; rdyT = rdyP = -1;
    if (w.fireMode === "bolt") boltT = 0;       // up, back, forward, down before the next round

    // Camera establishes intent. Only the post-spread muzzle path is sent to peers.
    const _shotOrigin = launchOrigin(w, _shotOriginVec, true);
    // Two-ray shoulder aim: camera ray establishes intent, then the actual ray
    // starts at the rendered muzzle and converges on that point. Close cover can
    // therefore catch the barrel-side shot (truthful parallax), while open-space
    // rounds still land exactly under the reticle instead of leaving the chest.
    _shotFwdVec.copy(preKickAim);
    const sight = resolveShot(w, _shotFwdVec, undefined, undefined, false, _shotCam);
    if (sight && sight.point) sightPoint.copy(sight.point);
    else sightPoint.copy(CBZ.camera.position).addScaledVector(_shotFwdVec, w.range);
    _shotFwdVec.copy(sightPoint).sub(_shotOrigin).normalize();
    // Prevent a close target between the barrel and camera from
    // steering the shot back through the shooter.
    if (_shotFwdVec.dot(preKickAim) <= 0) _shotFwdVec.copy(preKickAim);

    // a suppressor chokes the muzzle flash down to a dim spit and clips the tail
    const taserShot = w.key === "taser";
    const flashScale = (taserShot ? 0.14 : w.flash) * (0.9 + rng() * 0.28) * (modSupp ? 0.2 : 1);
    const flashT = taserShot ? 0.07 : (modSupp ? 0.02 : (w.key === "shotgun" ? 0.065 : 0.04));
    if (fps.active) {
      const activeModel = weaponModels[fps.weapon];
      if (!setMuzzleSpriteFromModel(muzzle, activeModel)) muzzle.position.copy(activeModel.userData.muzzle);
      muzzle.material.map = taserShot ? taserFlashTex : CBZ.gunFlashTex || taserFlashTex;
      muzzle.scale.setScalar(flashScale);
      muzzle.rotation.z = rng() * Math.PI * 2;
      muzzle.visible = flashScale > 0.02;
      muzzleT = muzzleMax = flashT;
      if (!taserShot && CBZ.muzzleGas) CBZ.muzzleGas(_shotOrigin, _shotFwdVec, w.flash);
    } else if (flashScale > 0.02 && CBZ.muzzleFlash) {
      aimForward(fwd);
      CBZ.muzzleFlash(muzzleWorld(tmp2), { scale: flashScale * 1.2, dir: taserShot ? null : fwd, life: flashT,
        color: taserShot ? 0x9fdcff : undefined });
    }

    if (CBZ.sfx) {
      // suppressed: drop the volume + pitch to a muffled "thup" (the audio system
      // reads {pitch,volume}); otherwise the weapon's own sfx tuning stands.
      if (modSupp || w.sfxPitch || w.sfxVol) {
        shotSfxOpts.pitch = (w.sfxPitch || 1) * (modSupp ? 0.78 : 1) * (0.96 + rng() * 0.08);  // jitter so bursts don't sound machine-stamped
        shotSfxOpts.volume = (w.sfxVol || 1) * (modSupp ? 0.34 : 1);
        CBZ.sfx(w.sfx || "shoot", shotSfxOpts);
      } else CBZ.sfx(w.sfx || "shoot");
    }
    CBZ.shake && CBZ.shake(w.shake);
    // a launcher does not freeze the world on the press: the round has to be
    // seen leaving the tube on this frame, not 6% of the way out of it
    if (!w.explosive) CBZ.doHitstop && CBZ.doHitstop(w.key === "shotgun" ? 0.028 : 0.014);
    if (!econWorld()) CBZ.reportCrime && CBZ.reportCrime(w.heat, { type: w.nonlethal ? "taser" : "gunfire", actorRole: CBZ.game.role, weapon: w.key });
    // A taser expends a front cartridge; there is no hot brass case to eject.
    if (!taserShot) ejectCasing(w);

    const origin = _shotOrigin;
    fwd.copy(_shotFwdVec);

    // EXPLOSIVE (RPG/bazooka) — REAL PROJECTILE FLIGHT (b): the impact POINT is
    // still resolved synchronously at the moment of firing (so it always lands
    // exactly under the reticle — unchanged from before), but the rocket no
    // longer detonates the same frame it's fired. A visible projectile now
    // flies the eye→impact line over a real flight time (launchRocket, with a
    // gravity sag), and `detonate()` below — the EXACT same FX call sequence
    // the old instant branch ran, unchanged line-for-line — fires once it
    // actually arrives. CITY-ONLY (escape/survival never see these systems).
    // The BLAST is the kill, so the normal per-pellet damage loop is skipped.
    if (w.explosive) {
      const MIN_DET = 0.15;   // the warhead's own standoff off a surface
      const ammoSpec = rocketAmmoSpec(w) || { id: "standard", homing: false };
      // LOCK-ON (systems/lockon.js): a RED on-screen lock overrides pull-time
      // acquisition — undefined means that system is absent/disabled, so the
      // legacy path below runs byte-identically; null means it's on with no
      // lock, which flies dead straight (the owner's "no lock, no homing").
      let guidedTarget = CBZ.lockonFireTarget ? CBZ.lockonFireTarget() : undefined;
      if (guidedTarget === undefined) guidedTarget = ammoSpec.homing ? acquireHomingTarget(origin, fwd, ammoSpec) : null;
      // a rocket REACHES across the whole map — its detonation must not be capped
      // at the gun's per-pellet `range` (200), or a tower you aim at 250u down a
      // boulevard shows the fireball in empty air SHORT of the wall and the facade
      // never reacts (owner-filmed "far/high building unaffected"). FAR ≈ the map
      // diagonal: long enough to reach any facade, the trace is the same cheap
      // losBlockers raycast regardless of distance.
      const FAR = 450;
      const hit = resolveShot(w, fwd, origin);
      // an aircraft hit in OPEN AIR (Air-1 / ambient fleet / airborne gunship) must
      // not spray solid debris cubes out of empty sky (owner: "shooting cubes down"
      // instead of real damage) — the craft's own crash arc is the wreckage. Flagged
      // here, honoured by the airburst gate on the cityExplosion call below.
      const airTarget = !!(hit && (hit.aircraft || hit.civilAircraft || hit.lightAir));
      // A DEDICATED long-range wall trace so a distant facade beyond w.range is
      // actually struck — resolveShot only looks out to w.range, so a far tower
      // returns wall:false and the rocket used to die at 200u in open air.
      const farWall = wallDistance(eye, fwd, FAR);
      // Detonate at the NEAREST of: what the close ray HIT (actor/car/near wall),
      // the FAR wall down the sightline, where the ray crosses the STREET, or FAR.
      // The ground-crossing is the original "far-away" fix; the far-wall trace is
      // the new one — together a rocket lands ON whatever it's pointed at, near or
      // far, and the big blast radius does the rest.
      // ARMING (ARM_M, by the flight code): a body or a car inside the arming
      // distance does not set the round off. A wall is solid at any range:
      // fire into one and it goes off there. MIN_DET used to push that blast 4 m
      // down the line, i.e. through the wall and out the far side.
      const bodyHit = (hit.actor || hit.seat || hit.car || hit.aircraft || hit.civilAircraft || hit.lightAir) && hit.dist >= ARM_M;
      let detT = (hit.wall || bodyHit) && hit.dist ? Math.max(MIN_DET, hit.dist) : FAR;
      if (farWall && farWall.distance < detT) detT = Math.max(MIN_DET, farWall.distance);
      if (fwd.y < -0.01) {   // where the line meets the ground under you
        const g0 = CBZ.floorAt ? (+CBZ.floorAt(eye.x, eye.z, eye.y) || 0) : 0;
        const gt = (g0 - eye.y) / fwd.y;
        if (gt > 0 && gt < detT) detT = Math.max(MIN_DET, gt);
      }
      detT = Math.min(detT, FAR);   // never past the map
      // the wall the rocket actually lands on (close hit OR the far facade) — used
      // below to stamp the struck face's scar at the real impact point.
      let wallStruck = (hit.wall && hit.wallHit && hit.dist <= detT + 0.6) ? hit.wallHit
        : (farWall && Math.abs(farWall.distance - detT) < 0.6) ? farWall : null;
      let wallPoint = (hit.wall && hit.wallHit && hit.dist <= detT + 0.6) ? hit.point
        : (farWall && Math.abs(farWall.distance - detT) < 0.6 && farWall.point) ? farWall.point.clone() : null;
      const pt = eye.clone().addScaledVector(fwd, detT);
      // pre-resolved shot direction + origin for the detonation closure below.
      // MUST be clones, not the shared `eye`/`fwd` scratch vectors — detonate()
      // can now run many frames after this shot (real flight time), by which
      // point other shots/frames will have overwritten the shared vectors.
      const launchDir = fwd.clone();
      // (the house it is going to hit is cut while it flies: city/collapse.js prepare)
      if (CBZ.game.mode === "city" && CBZ.structure && CBZ.structure.aimAt) { try { const p0 = CBZ.camera.position; CBZ.structure.aimAt(p0.x, p0.y, p0.z, launchDir.x, launchDir.y, launchDir.z, 260); } catch (e) {} }
      const launchEye = eye.clone();
      const detonate = function () {
        // ---- THE SPLIT (2026-08-06) ----------------------------------------
        // OWNER: "in prison mode the RPGs don't blow up, but in Gang City the
        // RPGs blow up beautifully." This whole body used to sit inside ONE
        // `if (CBZ.game.mode === "city")`, so a rocket fired in the prison, in
        // Gun Game or on the disaster island produced a camera shake and
        // nothing else — no fireball, no damage, no sound, no scorch.
        //
        // The block was never city-shaped as a whole. It is two things welded
        // together, and they are separated here:
        //
        //   BLAST      the fireball, smoke, shockwave, sound, shake, ground
        //              scorch and blast damage. Owned by crashfx.js's
        //              cityExplosion, which draws with the pooled FX system and
        //              reads no city record. Runs wherever the mode declares
        //              the capability (systems/modecaps.js) — which is
        //              everywhere. THE PEOPLE it hurts are resolved by the
        //              mode's own roster (CBZ.blastWorldActors, called from
        //              applyBlastDamage), so a rocket in the mess hall kills
        //              the men in the mess hall through CBZ.aiKill and not
        //              through a city helper pasted into the prison.
        //   CITY WORLD glass, the facade carve, the walkable breach, the
        //              aircraft splashes and the car it landed on. Every one of
        //              these reads a CITY record (cityGlass, cityFracture,
        //              cityCars, the aircraft fleets) that does not exist in
        //              the other maps. Stays on the mode enum, deliberately.
        //
        // The prison and the arena get the explosion; the city keeps the
        // demolition. When those systems grow a non-city owner (a prison wall
        // that can be breached), the second gate is where that lands.
        const cityWorld = CBZ.game.mode === "city";
        const blastOn = CBZ.modeHas ? CBZ.modeHas("blast") : cityWorld;
        if (blastOn) {
          const groundHit = pt.y < 3.5;   // the blast actually couples to the street
          // the fireball/smoke/damage bloom AT the impact height — a tower hit
          // 30u up no longer pops at the kerb below it (crashfx reads opts.y). This
          // single call is ALSO what carves the facade: cityExplosion is wrapped to
          // run the fracture chain (cityFracture.blastAt at opts.y, power-scaled), so
          // the hole/scar appears at ANY impact height. The RPG branch must NOT carve
          // the same wall a second time — it only adds flavor (scar/debris/breach).
          // AIRBURST: suppress the falling-cube debris when the rocket detonates on
          // an aircraft (or otherwise high in open air) with no wall/ground to couple
          // to — crashfx then skips its chunk spray, leaving a clean fiery airburst;
          // the downed craft's own fall arc (fireball/smoke/scorch on impact) is the
          // real wreckage. Wall/ground blasts pass airburst:false → debris unchanged.
          // pt.y > 12 is the backstop for a homing hit whose fire-time ray missed
          // the hull sphere (airTarget false) yet still detonates up at aircraft
          // altitude — clearly above street/low-ledge combat, below every craft.
          const airburst = !groundHit && !wallStruck && (airTarget || pt.y > 12);
          // THE ROCKET NAMES ITS ORDNANCE (systems/impactbus.js). One verb
          // replaces the hand-rolled power/radius pair and buys what the
          // inline call could never have: the structural ledger at the real
          // impact height, a fuel-fire term, the ejecta direction, and the
          // ordnance identity every downstream wrapper reads (which is what
          // lets a car under the blast tell an RPG from a car fire). The
          // "rpg" row IS these numbers — 1.9 power / 13 radius, straight off
          // weapon-data.js — so nothing about the fireball moves; the row was
          // corrected UP to match the weapon, not the other way round.
          // The 40 mm launcher shares this branch and is deliberately
          // byte-identical to the rocket (weapon-data gives both 1.9/13), so
          // it rides the same row rather than inventing a duplicate.
          // THE NUMBER GUARD is not paranoia: `w.blastPower/blastRadius` are
          // WEAPON DATA, and a future explosive authored with different ones
          // must not be quietly re-priced as an RPG. It takes the row only
          // when the row IS its numbers, and otherwise fires the exact line
          // the rocket has always fired. Same for flag-off / bus-absent.
          // CITY-ONLY BUS: the ordnance bus's extra work beyond the fireball is
          // the STRUCTURAL ledger (city/structural.js, cityDamageBuilding, the
          // fracture escalation) — city records, every one. Outside the city we
          // take the plain cityExplosion line, which is the same numbers by
          // construction (the "rpg" row IS 1.9/13, straight off weapon-data),
          // so the picture and the damage are identical and only the building
          // bookkeeping is skipped.
          // THE FACE IT HIT: its world normal (toward the shooter) seats the
          // fireball volume off the face, and its colour is the dust it throws
          // (city/crashfx.js surfTone). A ground hit reads the ground's own tone.
          let surfNormal = null, surface = null;
          if (wallStruck && wallStruck.face && wallStruck.object && wallStruck.object.getWorldQuaternion) {
            const sn = wallStruck.face.normal.clone().applyQuaternion(wallStruck.object.getWorldQuaternion(wallQ));
            if (sn.lengthSq() > 0.25) {
              if (sn.dot(launchDir) > 0) sn.multiplyScalar(-1);
              surfNormal = sn.normalize();
            }
            let sm = wallStruck.object.material;
            if (Array.isArray(sm)) sm = sm[wallStruck.face.materialIndex || 0] || sm[0];
            if (sm && sm.color) surface = { r: sm.color.r, g: sm.color.g, b: sm.color.b };
          }
          const useBus = cityWorld && CBZ.detonate && CBZ.CONFIG && CBZ.CONFIG.ORDNANCE_BUS_ALL !== false &&
                         (w.blastPower || 1.4) === 1.9 && (w.blastRadius || 7) === 13;
          if (useBus) {
            CBZ.detonate(pt.x, pt.y, pt.z, "rpg", {
              byPlayer: true, airburst: airburst,
              dirx: launchDir.x, dirz: launchDir.z,
              kind: w.projPlain ? undefined : "rpg", dir: launchDir,
              surface: surface, surfNormal: surfNormal,
            });
          } else {
            // CBZ.cityExplosion is the head of a wrapper chain that couples the
            // blast to city records (structural ledger, bank vaults, site
            // walls, wildlife, armored trucks) and stays installed for the rest
            // of the session once the city has been visited. Outside the city
            // we detonate through CBZ.cityBlastCore — the same fireball,
            // damage, sound and shake, before any of those wraps. City mode is
            // untouched and still runs the full chain.
            const boom = cityWorld ? CBZ.cityExplosion : (CBZ.cityBlastCore || null);
            if (boom) boom(pt.x, pt.z, { power: w.blastPower || 1.4, radius: w.blastRadius || 7, byPlayer: true, y: pt.y, airburst: airburst,
              kind: w.projPlain ? undefined : "rpg", dir: launchDir, surface: surface, surfNormal: surfNormal });
          }
          // the face that HELD keeps the soot and the fragment pocks (every
          // mark ray-checked against the real geometry; glass refuses)
          if (wallStruck && canLeaveBlastScar(wallStruck) && CBZ.blastSurfaceMark) {
            try { CBZ.blastSurfaceMark(wallStruck, launchDir, w.blastPower || 1.4); } catch (e) {}
          }
          /* ENOUGH ROCKETS OPEN IT (systems/breach.js). The rocket banks its
             warhead mass into the wall it hit, at the STANDOFF coupling — a
             shaped charge penetrates rather than breaches, which is why the
             research says an RPG hole is ~30 cm and never a doorway. So one
             rocket wrecks; several into the same panel eventually open it, and
             a vault or a door opens when the running total reaches the pounds
             it declared. WARHEAD_LB is the PG-7-class filler in TNT-equivalent
             pounds; at 0.35 coupling that is 0.77 lb a shot, so a man-sized
             hole costs about seven rockets — or one 5 lb brick in contact. */
          if (CBZ.breachDeliver) {
            const WARHEAD_LB = 2.2;
            try { CBZ.breachDeliver(pt.x, pt.y, pt.z, WARHEAD_LB, false, { byPlayer: true }); } catch (e) {}
          }
          /* ---- THE TWO HALVES THAT WERE NEVER CITY-SHAPED -----------------
             OWNER (2026-08-11): "make RPGs and explosions work in the prison
             game like how they work in Gang City."

             The 2026-08-06 split (see the top of this closure) moved the
             fireball, the sound, the shake and the blast damage out onto the
             capability, and MEASURED in escape mode they all fire — a rocket
             in the yard kills the men in the yard and carves the wall it hits
             (cityFracture.blastAt asks CBZ.modeHas("breach"), so the prison's
             room walls open and its `noBreach` perimeter refuses). What stayed
             behind in the city block was the part you SEE at the wall: the
             facade coming down, and the ground-level widening that turns a
             hole into a doorway. Neither is city-shaped, and one of them says
             so in its own header — city/crashfx.js:1789 opens cityBlastWall
             with "NO MODE GATE. fpsmode.js calls this on every rocket that
             finds a wall, in every mode; outside the city it was the silent
             half of the RPG the owner filmed. Reads CBZ.colliders for the
             roofline and nothing else." It then sat inside `if (cityWorld)`.
             cityBreach (city/buildings.js:2194) is the same: colliders,
             carveHole, cityChunk, and a self-dedup against the fracture ledger
             it shares — no lot, no building record, no arena.

             So both now ask for `breach`, the capability that already decides
             whether a blast may open a wall here at all. City mode is
             byte-identical (modeHas("breach") is 1 there and always was); the
             prison, Gun Game and the disaster island get the avalanche and the
             doorway they were always meant to have. ---- */
          const mayOpen = CBZ.modeHas ? CBZ.modeHas("breach") : cityWorld;
          // a DIRECT hit on a ground-floor wall widens into a real, WALKABLE
          // hole. Self-dedups via cityFracture.recent() (armed synchronously by
          // blastAt a tick ago), so it never double-carves the wall the
          // explosion chain already opened.
          if (mayOpen && !cityWorld && groundHit && CBZ.cityBreach) {
            try { CBZ.cityBreach(pt.x, pt.z, (w.blastRadius || 7) * 0.28); } catch (e) {}
          }
          // detonated ON a face → the facade REACTS: debris avalanche pouring
          // down it, concrete dust out of the wound, a parapet block near the
          // roofline. Flavor only — the real hole is the carve above.
          if (mayOpen && !cityWorld && wallStruck && canLeaveBlastScar(wallStruck) && CBZ.cityBlastWall) {
            const sd0 = new THREE.Vector3(-launchDir.x, 0, -launchDir.z);
            if (sd0.lengthSq() < 1e-6) sd0.set(0, 1, 0); else sd0.normalize();
            const wf0 = wallStruck.face, wo0 = wallStruck.object;
            if (wf0 && wo0 && wo0.getWorldQuaternion) {
              const wn0 = wf0.normal.clone().applyQuaternion(wo0.getWorldQuaternion(wallQ));
              if (wn0.lengthSq() > 0.25) {
                if (wn0.dot(launchDir) > 0) wn0.multiplyScalar(-1);
                sd0.copy(wn0.normalize());
              }
            }
            try { CBZ.cityBlastWall(wallPoint || pt, sd0, { power: w.blastPower || 1.4 }); } catch (e) {}
          }

          // ---- everything below reads a CITY record ------------------------
          if (cityWorld) {
          // wreck the storefront HARD — shatter a wide radius of glass (was +2)
          if (CBZ.cityShatter) CBZ.cityShatter(pt.x, pt.z, (w.blastRadius || 7) + 8);
          // AND ray-shatter every pane in the rocket's ACTUAL flight path (eye→impact):
          // the radial burst above only reaches glass near where the blast LANDS, so a
          // rocket that detonates a hair short of (or beside) a tower used to leave the
          // window you aimed at intact. This is the SAME path ray-shatter that makes the
          // rifle reliably break far glass — now on the rocket, so "even RPGs" break it.
          if (CBZ.cityShatterRay) CBZ.cityShatterRay(launchEye.x, launchEye.y, launchEye.z, launchDir.x, launchDir.y, launchDir.z, detT + (w.blastRadius || 7), true);
          if (groundHit && CBZ.cityScorch) CBZ.cityScorch(pt.x, pt.z, (w.blastRadius || 7) * 0.6);   // big scorch on the building/ground
          // a DIRECT hit on a ground-floor wall blasts a real, WALKABLE hole through
          // it (blastRadius 13 → r≈3.6, a satisfying car-sized breach you can run in).
          // GROUND-ONLY BONUS: the facade carve at any height already came from the
          // cityExplosion chain above; this just widens a street-level hit into a
          // walkable breach. cityBreach self-dedups via cityFracture.recent() (which
          // blastAt armed synchronously a tick ago) so it never double-carves.
          if (groundHit && CBZ.cityBreach) CBZ.cityBreach(pt.x, pt.z, (w.blastRadius || 7) * 0.28);
          // detonated ON a building face (near OR far) → the facade REACTS (crashfx):
          // debris avalanche pouring down the facade, a lingering smoke column from
          // the wound, a parapet block near the roofline, concrete dust. NO carve
          // (cityBlastWall is flavor only — the real hole is the cityExplosion chain).
          // DEGATED: now fires for a far facade too, not just a near-wall hit.
          if (wallStruck && canLeaveBlastScar(wallStruck) && CBZ.cityBlastWall) {
            // wall-face normal: the raycast's struck face rotated to world (the
            // exact face-entry normal, same idea as findCarHit's AABB slabs);
            // falls back to the reflected horizontal shot direction.
            const sd = new THREE.Vector3(-launchDir.x, 0, -launchDir.z);
            if (sd.lengthSq() < 1e-6) sd.set(0, 1, 0); else sd.normalize();
            const wf = wallStruck.face, wo = wallStruck.object;
            if (wf && wo && wo.getWorldQuaternion) {
              const wn = wf.normal.clone().applyQuaternion(wo.getWorldQuaternion(wallQ));
              if (wn.lengthSq() > 0.25) {
                if (wn.dot(launchDir) > 0) wn.multiplyScalar(-1);   // always face the shooter
                sd.copy(wn.normalize());
              }
            }
            // the scar goes on the wall point the raycast found
            CBZ.cityBlastWall(wallPoint || pt, sd, { power: w.blastPower || 1.4 });
          }
          // a rocket that lands on/near the gunship nearly halves it (≈2 rockets kill)
          if (CBZ.cityAircraftSplash) CBZ.cityAircraftSplash(pt.x, pt.y, pt.z, (w.blastRadius || 7) + 4, 90);
          // Civil aircraft are the real boardable plane records, not disposable
          // target dummies. A direct RPG wrecks one; a near miss falls off.
          if (CBZ.cityCivilAircraftSplash) CBZ.cityCivilAircraftSplash(pt.x, pt.y, pt.z, (w.blastRadius || 7) + 4, 520, { byPlayer: true });
          // Air-1 + the ambient GA fleet joined the lockable pool (lockon.js)
          // before they had damage models, so a homing hit detonated ON them
          // for nothing. Same fan-out, their own seams — police.js /
          // airtraffic.js own the shoot-down arcs, and both seams no-op
          // behind POLICE_AIR_DAMAGE / AIRTRAFFIC_DAMAGE. One rocket downs
          // these light airframes at contact; both seams fall damage off with
          // distance so a near miss wounds into tier smoke instead.
          if (CBZ.cityPoliceAirSplash) CBZ.cityPoliceAirSplash(pt.x, pt.y, pt.z, (w.blastRadius || 7) + 4, 90);
          if (CBZ.cityAirTrafficSplash) CBZ.cityAirTrafficSplash(pt.x, pt.y, pt.z, (w.blastRadius || 7) + 4, 140);
          // ---- A ROCKET INTO A CAR DID NOTHING TO THE CAR. --------------
          // `hit.car` was resolved at fire time and used for ONE thing: to
          // decide where the rocket stops (detT, above). The explosive branch
          // deliberately skips the per-pellet damage loop because "the BLAST
          // is the kill" — but nothing in the blast chain had ever touched
          // CBZ.cityCars, so the vehicle you aimed at absorbed the shot and
          // drove on. The general fix is the vehicle coupling on the blast
          // primitives themselves (systems/impactbus.js); THIS is the other
          // half of it — a DIRECT hit is not a near miss, and it should not
          // be priced by distance falloff like one.
          //   `direct: true` is what buys the 0.2-0.4 s fuel-flash beat in
          //   vehicles.js instead of the blast's 0.4-1.6 s fuse: you shot the
          //   car, so it goes now — but never in the same frame, because the
          //   flash before the fireball is the whole read.
          //   The crater comes through cityCarImpact along the rocket's own
          //   flight vector, so the hole is where the round went in.
          if (hit && hit.car && !hit.car.dead && hit.car.pos && CBZ.cityDamageCar &&
              Math.hypot(hit.car.pos.x - pt.x, hit.car.pos.z - pt.z) < 6) {
            const tgt = hit.car;
            if (CBZ.cityCarImpact) {
              try {
                CBZ.cityCarImpact(tgt, hit.point || pt,
                  { x: launchDir.x, y: Math.min(-0.1, launchDir.y), z: launchDir.z },
                  32, { r: 1.5 });
              } catch (e) {}
            }
            try {
              CBZ.cityDamageCar(tgt, 260, {
                byPlayer: true, blast: true, direct: true,
                fromX: pt.x, fromZ: pt.z, cause: "explosion",
              });
            } catch (e) {}
          }
          }   // end cityWorld (glass / facade / breach / aircraft / cars)
        }     // end blastOn (the shared fireball + damage)
        // kick scales with how close the blast is to the lens — a rocket at your
        // feet rattles, one parked 100u up a tower rumbles (crashfx attenuates
        // its own explosion shake the same way)
        const camD = CBZ.camera ? CBZ.camera.position.distanceTo(pt) : 0;
        CBZ.shake && CBZ.shake(((w.shake || 1) + 0.6) * Math.max(0.3, Math.min(1, 1.25 - camD / 130)));
        CBZ.doHitstop && CBZ.doHitstop(0.05);
      };
      // FLIGHT TIME + visible arc: projSpeed/projGravity (weapon-data.js) drive
      // a real travel delay instead of detonating the instant the trigger is
      // pulled. Weapons without projSpeed (defensive default) keep the OLD
      // instant-detonate behaviour so this never silently breaks a future
      // explosive that doesn't carry the new fields. PACE V2 (c): rockets
      // cruise 20% hotter — see the WEAPON_ROCKET_PACE_V2 block above.
      const projSpeed = ((guidedTarget && ammoSpec.speed) || w.projSpeed || 0) * PACE_SPEED_MUL;
      if (projSpeed > 0) {
        const lockPoint = guidedTarget && guidedTarget.seek ? guidedTarget.seek() : null;
        const flightDist = lockPoint
          ? Math.hypot(lockPoint.x - origin.x, lockPoint.y - origin.y, lockPoint.z - origin.z)
          : origin.distanceTo(pt);
        const flightDur = Math.max(0.04, flightDist / projSpeed);
        // visual sag: how far the arc dips at its midpoint under projGravity
        // over the flight time (s = 1/8 * g * t^2 for a midpoint sag — the
        // peak of a parabola released over the full duration), capped so a
        // very long shot doesn't sag the rocket into the ground mid-flight.
        const sag = guidedTarget ? 0 : Math.min(flightDist * 0.18, 0.125 * (w.projGravity || 0) * flightDur * flightDur);
        const guideOpts = guidedTarget ? {
          homing: true,
          seek: guidedTarget.seek,
          speed: projSpeed,
          turnRate: guidedTarget.turnRate || ammoSpec.turnRate || 2.4,   // lockon.js carries a per-weapon cap
          targetRadius: guidedTarget.radius || 2,
          maxLife: Math.max(3.8, Math.min(8, flightDur + 2.5)),
          impactPoint: pt,
          onImpact: function (actualPoint, actualWall) {
            pt.copy(actualPoint);
            detT = launchEye.distanceTo(pt);
            wallStruck = actualWall || null;
            wallPoint = actualWall && actualWall.point ? actualWall.point.clone() : null;
          },
        } : null;
        const flightOpts = guideOpts || {};
        if (w.projPlain) flightOpts.plain = true;   // launched shell, no exhaust dressing
        else flightOpts.tail = rocketTailWorld(origin, launchDir);   // where the backblast leaves
        launchRocket(origin, pt, flightDur, sag, detonate, flightOpts);
        // a brief launch flare only (the flying mesh IS the tracer now) — no
        // fireTracer() instant line all the way to `pt`, which would visibly
        // spoil the flight by drawing the whole path before the rocket arrives.
      } else {
        fireTracer(origin, pt, w, false);
        detonate();
      }
      // firing still raises wanted: replicate the witnessed-crime block below so
      // launching a rocket is at least as loud as discharging a firearm. This
      // fires at LAUNCH (the report is "shots fired", not "it landed") so a
      // witness reacts to the whoosh/launch sound immediately, same as before.
      if (econWorld() && CBZ.cityCrime) {
        CBZ.cityCrime(120, { x: CBZ.player.pos.x, z: CBZ.player.pos.z, type: "shots-fired" });
        CBZ.cityEvent && CBZ.cityEvent("bullet-impact", { weapon: w.key, panic: 4, damage: 0.3 }, { silent: true, noWanted: true });
        CBZ.cityAlarm && CBZ.cityAlarm(CBZ.player.pos.x, CBZ.player.pos.z, 40, 1.6, CBZ.city.playerActor);
      }
      return;
    }

    const pellets = w.pellets || 1;
    const cone = shotCone(w, recoilBefore, bloomBefore);
    const cal = caliber(w);   // round weight, threaded into every surface impact below
    /* PROJECTILE OR RAY — see the PROJECTILES block. A ballistic round is
       launched here and lands on a later frame; everything else resolves in
       this one, exactly as it always did. */
    const ballistic = ballisticRound(w);
    const acc = newLand(_shotAcc);
    const tell = CBZ.net && CBZ.net.active && CBZ.net.onShot;
    // Transmit the five visible pellet endpoints in one shot event. The
    // other pellets only generate their normal authoritative hit events.
    const volley = tell && pellets > 1 ? [] : null;
    for (let i = 0; i < pellets; i++) {
      spreadDir(fwd, cone, shotDir);
      if (ballistic) {
        const b = launchBullet(w, origin, shotDir, cal, modSupp);
        if (tell) {
          b.serial = roundNumber = roundNumber % 65535 + 1;
          b.clock = firedAt; b.roomEpoch = CBZ.net.roomEpoch;
          // The receiver sweeps its own scenery. A second full-range ray
          // against this frame's actors prematurely stopped moving shots.
          sightPoint.copy(origin).addScaledVector(shotDir, w.range);
          CBZ.net.onShot(origin, sightPoint, w, { flight: true, serial: b.serial, suppressed: modSupp, tracer: b.tracer });
          wakeAtPass(b,shotDir);
        }
        continue;
      }
      const resolved = resolveShot(w, shotDir, origin);
      const hit = throughGlass(w.nonlethal ? resolved : clipShot(resolved, origin, shotDir, w.range, false), origin, shotDir, w.range, w);
      hit.suppressed = modSupp; hit.muzzle = origin;
      if (volley && i < 5) {
        if (i === 0) sightPoint.copy(hit.point);
        else volley.push(Math.round((hit.point.x - origin.x) * 100),
          Math.round((hit.point.y - origin.y) * 100), Math.round((hit.point.z - origin.z) * 100));
        if (i === Math.min(5, pellets) - 1)
          CBZ.net.onShot(origin, sightPoint, w, { volley, suppressed: modSupp });
      } else if (tell && !volley) CBZ.net.onShot(origin, hit.point, w, hit);
      const end = hit.point || eye.clone().addScaledVector(shotDir, w.range);
      if (i < 5 || pellets === 1) {
        if (w.key === "taser" && CBZ.taserFx && CBZ.taserFx.fire) {
          // Twin physical probe wires + body arc replace the firearm tracer.
          CBZ.taserFx.fire(origin, end, { target: hit.actor || null });
        } else fireTracer(origin, end, w, i === 0 && nextIsTracer(w));
      }
      landRound(w, hit, shotDir, origin, cal, acc);
    }
    /* A FLOWN ROUND HAS NOT ARRIVED YET, so there is nothing to confirm: the
       marker, the thud and the flesh-hit foley all travel WITH the bullet and
       fire from updateBullets the frame it actually lands. acc is empty for a
       ballistic shot, so this is a no-op rather than a branch. */
    roundFeedback(w, cal, acc);
    // discharging a firearm in the city is a witnessed crime (city wanted system)
    if (econWorld() && CBZ.cityCrime) {
      CBZ.cityCrime(w.nonlethal ? 20 : (acc.hitSomething ? 100 : 55), { x: CBZ.player.pos.x, z: CBZ.player.pos.z, suppressed: modSupp, type: "shots-fired" });
      CBZ.cityEvent && CBZ.cityEvent("bullet-impact", { weapon: w.key, panic: w.nonlethal ? 1 : 3, damage: acc.hitSomething ? 0 : 0.3 }, { silent: true, noWanted: true });
      CBZ.cityAlarm && CBZ.cityAlarm(CBZ.player.pos.x, CBZ.player.pos.z, modSupp ? 8 : 24, 1.2, CBZ.city.playerActor);
    }
  }

  function fireControl(down) {
    // Mounted aquatic predators own the trigger before firearm state does.
    // This covers mouse, keyboard and gamepad; touch also intercepts at its
    // outer edge so third-person unarmed taps reach the same mouth action.
    const animalDown = typeof down === "boolean" ? down : true;
    if (CBZ.cityMountedAnimalAttack && CBZ.cityMountedAnimalAttack(animalDown)) {
      triggerHeld = false;
      return;
    }
    // a charge / the detonator / a frag in your hand (systems/helditems.js):
    // the trigger is that object's use, never a punch or a shot
    if (CBZ.heldItem && CBZ.heldItem.use(animalDown)) { triggerHeld = false; return; }
    if (typeof down === "boolean") {
      triggerHeld = down;
      if (down) shoot();
      return;
    }
    shoot();
  }

  function switchWeapon(delta) {
    if (!armed()) return;
    if (switchCD > 0) return;            // ignore rapid repeats — prevents Q spam/lag
    const av = availableIndices();
    if (av.length <= 1) return;          // nothing to switch to: stay silent, no sfx churn
    switchCD = 0.22;
    const pos = Math.max(0, av.indexOf(fps.weapon));
    const oldId = CBZ.currentWeaponId || weaponIdOf(fps.weapon);
    fps.weapon = av[(pos + delta + av.length) % av.length];
    CBZ.currentWeaponId = weaponIdOf(fps.weapon);
    markWeaponTransition(oldId, CBZ.currentWeaponId, "switch");
    fps.reloading = 0;
    // per-weapon draw time: a heavy rifle (AK equip 0.5s) takes a beat to
    // shoulder before it can fire — switching itself stays instant.
    shotCD = Math.max((WEAPONS[fps.weapon] && WEAPONS[fps.weapon].equip) || 0, Math.min(shotCD, 0.08));
    syncAmmo();
    for (let i = 0; i < weaponModels.length; i++) { const m = weaponModels[i]; if (m) m.visible = i === fps.weapon; }
    for (let i = 0; i < carriedModels.length; i++) { const m = carriedModels[i]; if (m) m.visible = i === fps.weapon; }
    muzzle.position.copy(weaponModels[fps.weapon].userData.muzzle);
    CBZ.sfx && CBZ.sfx("switch");
    // the boxed hotbar highlights the slot you just switched to, which is the
    // whole point of having a boxed hotbar. Naming it in text as well was the
    // second readout the shared renderer exists to remove.
    if (CBZ.jailTell) CBZ.jailTell.hint(weapon().label, 0.85);
    else if (CBZ.flashHint) CBZ.flashHint(weapon().label, 0.85);
    setAmmoHud();
    if (CBZ.game.mode === "city" && CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // DIRECT SLOT SELECT (number keys 1-9) — pick the Nth weapon in the hotbar,
  // in the SAME order the city HUD draws them, so [1]..[9] map to what you see.
  // WHY: scrolling/Q through a growing arsenal is clumsy; an RPG, an AK and a
  // sidearm should each be one keypress (GTA/CS muscle memory). 0-based slot.
  function selectWeaponSlot(slot) {
    if (cuffedHands()) return false;
    const oldId = armed() ? (CBZ.currentWeaponId || weaponIdOf(fps.weapon)) : null;
    if (econHands()) CBZ.game.cityHolstered = false;   // drawing a gun un-holsters (re-arms)
    if (CBZ.game.mode === "escape") CBZ.game.prisonHolstered = false;
    const av = availableIndices();
    if (slot < 0 || slot >= av.length) return false;
    const idx = av[slot];
    if (idx === fps.weapon) {
      const sameId = weaponIdOf(idx);
      CBZ.currentWeaponId = sameId;
      markWeaponTransition(oldId, sameId, oldId ? "select" : "draw");
      setAmmoHud();
      if (CBZ.game.mode === "city" && CBZ.cityHudDirty) CBZ.cityHudDirty();
      return true;
    }
    fps.weapon = idx;
    CBZ.currentWeaponId = weaponIdOf(fps.weapon);
    markWeaponTransition(oldId, CBZ.currentWeaponId, oldId ? "switch" : "draw");
    fps.reloading = 0;
    shotCD = Math.max((WEAPONS[fps.weapon] && WEAPONS[fps.weapon].equip) || 0, Math.min(shotCD, 0.08));  // heavy guns take a beat to shoulder
    syncAmmo();
    for (let i = 0; i < weaponModels.length; i++) { const m = weaponModels[i]; if (m) m.visible = i === fps.weapon; }
    for (let i = 0; i < carriedModels.length; i++) { const m = carriedModels[i]; if (m) m.visible = i === fps.weapon; }
    if (weaponModels[fps.weapon] && weaponModels[fps.weapon].userData.muzzle) muzzle.position.copy(weaponModels[fps.weapon].userData.muzzle);
    CBZ.sfx && CBZ.sfx("switch");
    // the boxed hotbar highlights the slot you just switched to, which is the
    // whole point of having a boxed hotbar. Naming it in text as well was the
    // second readout the shared renderer exists to remove.
    if (CBZ.jailTell) CBZ.jailTell.hint(weapon().label, 0.85);
    else if (CBZ.flashHint) CBZ.flashHint(weapon().label, 0.85);
    setAmmoHud();
    if (CBZ.game.mode === "city" && CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  CBZ.fpsSelectSlot = selectWeaponSlot;
  // Select by WEAPON ID. systems/inventory.js's bar (every game) speaks ids:
  // it draws CBZ.weaponInventory order while slots
  // here index availableIndices' catalog order, and the mapping between the
  // two belongs to the file that owns both orderings — this one.
  CBZ.fpsSelectWeaponId = function (id) {
    const idx = weaponIndex(id);
    if (idx < 0) return false;
    const s = availableIndices().indexOf(idx);
    return s >= 0 ? selectWeaponSlot(s) : false;
  };

  // THE BAR (guns, the bat, throwables, the light, the phone, cards, keys) is
  // systems/inventory.js in every game, the city included: one model, one
  // renderer, one digit handler. This file only owns the gun orderings it
  // maps between (CBZ.fpsSelectWeaponId above) and the wheel (below).

  const fpBody = { on: false, hid: [] };   // YOUR BODY UNDER THE LENS, below
  function setActive(on) {
    // INTO the head the look carries over: the orbit's DOWN-positive
    // cam.pitch becomes the eye's UP-positive fps.fp (the way out, below,
    // already hands it back the same way). Raising a gun never snaps where
    // you were looking.
    const was = fps.active;
    if (on && !was && CBZ.cam && typeof CBZ.cam.pitch === "number") {
      fps.fp = Math.max(-1.3, Math.min(1.3, -CBZ.cam.pitch));
    }
    fps.active = on;
    if (on && !was) fpRiseT = FP_RISE;
    if (!on && fpBody.on) fpBodyOff();
    if (CBZ.playerChar) CBZ.playerChar.group.visible = !on;
    // Same owner as the per-frame pass below (aquaticRide): the eye toggle can
    // land AFTER this frame's onAlways(52), so without it a [V] pressed mid-ride
    // flashed one frame of fists before the next frame took them away.
    vm.visible = on && !aquaticRide() && !cuffedHands();
    const cross = crossEl();
    if (cross) {
      // Leaving FP used to write display:none even though shoulderActive()
      // became true in the same call. The per-frame change-only cache still
      // remembered `true`, so it never restored the element in third person.
      // Resolve the final shared owner now and keep the cache honest.
      // ...and the same rule as the per-frame pass (crosshairWanted): without
      // it, toggling the eye view mid-ride or torch in hand flashes a reticle
      // for the frame before onAlways(52) catches up.
      const show = crosshairWanted();
      cross.style.display = show ? "block" : "none";
      _crossShown = show;
    }
    document.body.classList.toggle("fps", on);
    setAmmoHud();
    if (!on && was) {
      triggerHeld = false;
      // hand the FP look pitch to the third-person orbit so toggling out of
      // first person keeps looking where you were looking — the orbit used to
      // inherit whatever stale cam.pitch was left over (often the steep spawn
      // value), which armed-3PS turned into a sky/ceiling stare.
      // SIGN: fps.fp is UP-positive, cam.pitch is DOWN-positive. Copying
      // fps.fp straight across FLIPPED your view vertically on every [V]: leave
      // first person looking up at a roof and the orbit swung above you and
      // stared at the pavement. Negate, and clamp in the orbit's own sense
      // (-0.9 = look up, 0.6 = look down) rather than fps.fp's.
      if (CBZ.cam && typeof fps.fp === "number") CBZ.cam.pitch = Math.max(-0.9, Math.min(0.6, -fps.fp));
    }
    if (!on) triggerHeld = false;
    // toggling FPS on hides the body; clear the 3PS present-weapon/carry poses
    // so the rig's arms are not stuck raised when the body re-appears
    // unarmed/holstered.
    if (CBZ.playerChar && on) { CBZ.playerChar.aimingPose = false; CBZ.playerChar.carryPose = false; }
  }

  /* ---- YOUR BODY UNDER THE LENS (prison, 2026-09-29) ----------------------
     Owner: low health is known "by blood coming out, by looking down and
     seeing a hole, by limping". First person used to hide the whole rig
     (setActive above), so looking down showed the floor and the hole the
     round made in you was nowhere. In the prison the rig now stays drawn
     under the eye: the head and neck go (the lens is in them) and the arms go
     (the viewmodel hands are the arms here), and the body stands square to
     the lens with the front of the chest ~13 cm ahead of the eye. Straight
     ahead the shoulders sit under the bottom edge of the frame (the frame's
     lowest ray passes 31 degrees down, the shoulder edge is ~49 degrees
     down); look down and there is your chest, your gut, your legs, and the
     holes and the stains wounds.js stamped on them.
     Not while crouched or prone (the torso folds forward into the lens), on
     the floor, seated, riding or diving: the rig is hidden then, as before.
     In the city the body is there for as long as he kicks: a door used to fly
     open before two fists that had not moved. The lens dips to his boot a
     little (kickK), the fists go apart, and both come up with it. Legs only:
     leaning back behind his foot his own chest would fill the frame. */
  const FP_BODY_FRONT = 0.13;     // m the chest's front face sits ahead of the eye
  function fpBodyWanted() {
    const P = CBZ.player, ch = CBZ.playerChar, g = CBZ.game;
    if (!fps.active || !ch || !ch.group || !P || P.dead) return false;
    if (!g || g.state !== "playing" || g.mode !== "escape" && !(g.mode === "city" && ch.kickT > 0)) return false;
    if (P.prone || P.crouch || P.driving || (P.ko || 0) > 0) return false;
    if (ch.crouch || ch.pronePose || ch.slidePose || ch.skydiving || ch.riding || ch.lying || ch.sitting) return false;
    if (ch.fall && ch.fall.on) return false;
    if (CBZ.playerDowned && CBZ.playerDowned()) return false;
    if (P.captureState && P.captureState !== "normal") return false;
    if (aquaticRide()) return false;
    // the eye is a fixed 1.65 m: only a body it sits in (head above, shoulders below)
    const m = ch.group.userData && ch.group.userData.characterMetric;
    if (m && (m.height < 1.6 || m.height > 2.1)) return false;
    return true;
  }
  // 0..1: how far he is into a kick (up with the knee, down again when the foot goes back)
  function kickK() {
    const ch = CBZ.playerChar; if (!fps.active || !ch || !(ch.kickT > 0) || !ch.kickDur) return 0;
    const p = 1 - ch.kickT / ch.kickDur, ease = function (a, b) { const u = Math.max(0, Math.min(1, (p - a) / (b - a))); return u * u * (3 - 2 * u); };
    return ease(0.08, 0.4) * (1 - ease(0.56, 0.94));
  }
  function fpBodyOff() {
    for (let i = 0; i < fpBody.hid.length; i++) fpBody.hid[i].visible = true;
    fpBody.hid.length = 0;
    fpBody.on = false;
  }
  CBZ.fpBodyOn = function () { return fpBody.on; };
  CBZ.onAlways(52.5, function () {
    const ch = CBZ.playerChar;
    if (!fpBodyWanted()) {
      if (fpBody.on) {
        fpBodyOff();
        if (ch && ch.group && fps.active) ch.group.visible = false;
      }
      return;
    }
    if (!fpBody.on) {
      fpBody.on = true;
      const L = ch.low || {}, Pp = ch.parts || {};
      const cut = [ch.head, ch.neck, Pp.la, Pp.ra, L.la, L.ra];
      for (let i = 0; i < cut.length; i++) {
        const o = cut[i];
        if (o && o.visible !== false && fpBody.hid.indexOf(o) < 0) { o.visible = false; fpBody.hid.push(o); }
      }
      if (CBZ.game.mode !== "escape" && ch.body) {
        const legs = [Pp.ll, Pp.rl], keep = function (o) { return legs.some(function (l) { for (let q = l; q; q = q.parent) if (q === o) return true; return false; }); };
        const strip = function (n) { for (const o of n.children) { if (legs.indexOf(o) >= 0) continue; if (keep(o)) strip(o); else if (o.visible !== false) { o.visible = false; fpBody.hid.push(o); } } };
        strip(ch.group);
      }
    }
    ch.group.visible = true;
    if (CBZ.game.mode !== "escape") return;      // (the blow has set his feet, and the boot is on its mark)
    // square to the lens, and stood so the chest front is FP_BODY_FRONT ahead
    // of the eye (written absolutely off player.pos, as physics.js writes it)
    const yaw = Math.atan2(-Math.sin(CBZ.cam.yaw), -Math.cos(CBZ.cam.yaw));
    ch.group.rotation.y = yaw;
    const hs = (ch.group.userData && ch.group.userData.humanScale) || 0.7;
    const half = ((ch.profile && ch.profile.torsoD) || 0.5) * hs * 0.5;
    const back = half - FP_BODY_FRONT;
    const P = CBZ.player;
    ch.group.position.x = P.pos.x - Math.sin(yaw) * back;
    ch.group.position.z = P.pos.z - Math.cos(yaw) * back;
  });

  /* ---- WHAT'S IN YOUR HANDS PICKS THE CAMERA (owner, 2026-10-22) ---------
     "First person when a gun is out should be 100 percent in the game, and
     melee weapons should make the character third person." There is no view
     button any more. This is the ONE place the rule lives; systems/camera.js
     drives the eased push into / pull out of the head off it, and every mode
     that seats its own lens (warlord/gunplay.js) asks the same question.

       a person in your grip ........................ third
       in the cabin of an airliner .................. FIRST
       a FIREARM drawn (not holstered, not melee) .... FIRST
       a melee weapon (bat, knife, shank) ............ third
       a lit flashlight, or binoculars up ............ FIRST
       the phone's light, held out ................... third
       empty hands .................................... third

     Being hit or knocked down does not change it: armed is first person,
     period (the owner rejected cutting out to third on a knockdown).

     null = another camera owns the lens and the rule keeps its hands off:
     the car seat / chase, aircraft, boats, an animal under you, swimming, a
     cinematic, the arrival intro, the death cam and the spectator. */
  function handsPick() {
    if (CBZ.grapple && CBZ.grapple.holding && CBZ.grapple.holding()) return "tp";
    if (cuffedHands()) return "tp";
    // (between the rows of a cabin there is no room behind him)
    if (CBZ.cityCabinAboard && CBZ.cityCabinAboard()) return "fp";
    const g = CBZ.game;
    // the island games have no gunplay (fpsmode's trigger stands down there)
    const guns = !noGunplay(g && g.mode);
    if (guns && armed()) {
      const w = weapon();
      return (w && w.melee) ? "tp" : "fp";
    }
    if (g && (CBZ.economyMode ? CBZ.economyMode() : g.mode === "city") && g.cityMeleeWeapon) return "tp";
    // (the phone's light keeps the third person: the body is what holds it out)
    if (CBZ.playerFlashlight && CBZ.playerFlashlight.on && CBZ.playerFlashlight.on() &&
        !(CBZ.playerFlashlight.kind && CBZ.playerFlashlight.kind() === "phone")) return "fp";
    if (CBZ.hmBinoculars && CBZ.hmBinoculars.active && CBZ.hmBinoculars.active()) return "fp";
    return "tp";
  }
  function handsView() {
    const g = CBZ.game, P = CBZ.player;
    if (!g || g.state !== "playing" || !P) return null;
    if (g.mode === "sharksim") return null;
    if (P.dead || P.driving || P._aircraft || P._swim || P._aquaticMount || P._mountedAnimal) return null;
    const ch = CBZ.playerChar;
    if (ch && (ch.riding || ch.skydiving)) return null;
    if (CBZ.cityCam && CBZ.cityCam.death) return null;
    if (CBZ.cineCam && CBZ.cineCam.active) return null;
    if (CBZ.cineActive && CBZ.cineActive()) return null;
    if (CBZ.camIntroActive && CBZ.camIntroActive()) return null;
    if (CBZ.spectator && CBZ.spectator.owns && CBZ.spectator.owns()) return null;
    if (CBZ.ggMatch && CBZ.ggMatch.lens()) return null;
    if (CBZ.cityChuteState && CBZ.cityChuteState()) return null;
    return handsPick();
  }
  /* CODE MAY STILL SET THE VIEW (a probe, a scripted beat): CBZ.setFPS /
     toggleFPS / fpsSetActive keep working and the choice HOLDS until the
     hands change (or another camera takes the lens and gives it back). The
     player has no such switch; the rule's own flips go through
     CBZ.fpsApplyView, which never holds. */
  let viewHold = null;
  function codeSetView(on) {
    on = !!on;
    viewHold = { on: on, base: handsView() };
    setActive(on);
    if (CBZ.camHandsSnap) CBZ.camHandsSnap();
  }
  CBZ.handsPick = handsPick;
  CBZ.viewForHands = function () {
    // (a hole two metres high has no room for a lens behind him: systems/burrow.js)
    if (CBZ.inBurrow && !(CBZ.player && (CBZ.player.dead || CBZ.player.driving)) && CBZ.inBurrow()) return "fp";
    const raw = handsView();
    if (raw !== null && CBZ.boarding?.takingWheel?.()) return "tp";
    if (viewHold) {
      if (raw === viewHold.base) return raw === null ? null : (viewHold.on ? "fp" : "tp");
      viewHold = null;
    }
    return raw;
  };
  CBZ.fpsApplyView = function (on) { if (!!on !== fps.active) setActive(!!on); };
  CBZ.toggleFPS = function () { codeSetView(!fps.active); };
  CBZ.setFPS = codeSetView;
  CBZ.fpsFire = fireControl;
  CBZ.fpsReload = reload;
  CBZ.fpsNextWeapon = function () { switchWeapon(1); };
  CBZ.fpsPrevWeapon = function () { switchWeapon(-1); };
  CBZ.fpsResetWeapons = resetWeapons;
  // add reserve ammo to a weapon (city shops / ammo boxes top you up)
  CBZ.fpsAddAmmo = function (n, id) {
    const i = id != null ? weaponIndex(id) : fps.weapon;
    if (i < 0 || !fps.reserves) return;
    fps.reserves[i] = (fps.reserves[i] || 0) + (n || 0);
    if (i === fps.weapon) syncAmmo();
    setAmmoHud();
  };
  // A recovered gun carries its own load. Never grant the shop's prefilled
  // slot, and never cancel a reload / switch guns just to take spare rounds.
  CBZ.fpsRecoverWeapon = function (id, count) {
    const i = weaponIndex(id);
    if (i < 0 || !Number.isSafeInteger(count) || count < 0 || WEAPONS[i].holdClass === "melee") return null;
    if (!CBZ.hasWeapon(id)) {
      const mag = Math.min(count, magOf(i));
      fps.rounds[i] = mag;
      fps.reserves[i] = count - mag;
      const active = fps.weapon, remaining = fps.reloading;
      CBZ.unlockWeapon(id, { select: !CBZ.hasWeapon(CBZ.currentWeaponId) });
      // Inventory change normally aborts reload when selecting a new slot.
      if (remaining > 0 && fps.weapon === active && i !== active) {
        fps.reloading = remaining;
        setAmmoHud();
      }
      return { id, first: true, count };
    }
    const guns = CBZ.ballistics?.GUN, active = CBZ.currentWeaponId;
    const cart = guns?.[id]?.cart;
    const slot = cart && CBZ.hasWeapon(active) && guns[active]?.cart === cart ? active : id;
    if (count) CBZ.fpsAddAmmo(count, slot);
    return { id: slot, first: false, count };
  };
  CBZ.fpsActive = function () { return fps.active; };
  // the lens' pitch, up positive; given one, it goes there (systems/verbs_work.js looks down at the work)
  CBZ.fpsPitch = function (v) { if (v != null) fps.fp = Math.max(-1.3, Math.min(1.3, v)); return fps.fp; };
  CBZ.fpsSetActive = codeSetView;                     // programmatic FP enter/exit (holds until the hands change)
  // ---- gamepad + weapon-mod hooks ----
  // let a controller (systems/gamepad.js) drive ADS the same as holding RMB.
  CBZ.fpsSetAim = function (on) { aimHeld = !!on; };
  CBZ.fpsAimHeld = function () { return aimHeld; };
  // A burst aimed into a crowd is not a sequence of robbery demands.
  CBZ.fpsFiring = function () { return triggerHeld || sinceShot < 0.6; };
  // expose the per-weapon view/carry model arrays + id lookup so city/gunmods.js
  // can bolt scope / suppressor / grip child meshes onto the actual held guns.
  CBZ.fpsWeaponModels = weaponModels;      // first-person viewmodels (index === weapon slot)
  CBZ.fpsCarriedModels = carriedModels;    // third-person carried guns
  CBZ.fpsWeaponIdOf = weaponIdOf;
  CBZ.fpsWeaponCount = function () { return WEAPONS.length; };
  CBZ.fpsWeaponIndex = function () { return fps.weapon; };
  // DO YOU ACTUALLY OWN A GUN — not "is first person on". fps.weapon is only
  // ever an INDEX into WEAPONS; it is 0 (the first slot) on a player who has
  // never picked anything up, so reading it as a weapon says "armed" to an
  // empty-handed inmate. availableIndices() is the same ownership test the
  // swap/reload paths already normalise against, so this cannot drift from
  // what those verbs would actually do.
  CBZ.fpsHasWeapon = function () { return availableIndices().length > 0; };
  // A bench can work on a stowed gun, too. Return excess rounds to
  // reserve on a downsize. A larger magazine still needs a reload.
  CBZ.fpsResyncAmmo = function () {
    for (let i = 0; i < WEAPONS.length; i++) {
      const excess = fps.rounds[i] - magOf(i);
      if (excess > 0) {
        fps.rounds[i] -= excess;
        fps.reserves[i] = (fps.reserves[i] || 0) + excess;
      }
    }
    syncAmmo(); setAmmoHud();
  };
  // TRUE while the player is HOLDING RMB to aim down sights, with a gun out and
  // mid-play (FPS or the 3PS shoulder). Read by city/camera.js to punch the
  // over-shoulder cam IN + narrow FOV on ADS. (Spread/recoil reduction is read
  // locally via aimHeld; this is the camera-side hook.)
  CBZ.isADS = function () { return aimHeld && armed() && (fps.active || shoulderActive()) && CBZ.game.state === "playing"; };
  CBZ.weaponThirdPersonActive = shoulderActive;
  CBZ.playerArmed = armed;
  CBZ.playerMuzzleWorld = function (out) { return muzzleWorld(out || new THREE.Vector3()); };
  // THE intent ray, for the other systems that used to re-derive it from the
  // lens. Once the third-person frame can be pinned (CAM_TP_FIXED_ANGLE) the
  // lens and the aim are two different directions, and every consumer that
  // guesses gets a different answer than the round does.
  CBZ.playerAimDir = function (out) { return aimForward(out || new THREE.Vector3()); };
  // ---- aim introspection for other systems (e.g. systems/intimidate.js) ----
  CBZ.currentGun = function () { return armed() ? weapon() : null; };   // equipped weapon or null
  CBZ.aimedActor = aimedActor;                                         // {actor,dist,head,point} | null
  // true while the player is actively presenting a firearm (FPS or the
  // third-person shoulder), in either pointing or aiming stance, mid-play.
  CBZ.isAimingWeapon = function () {
    return CBZ.game.state === "playing" && armed() && (fps.active || shoulderActive());
  };
  CBZ.onWeaponInventoryChanged = function (id, first) {
    const idx = weaponIndex(id);
    if (idx >= 0) fps.weapon = idx;
    normalizeWeapon();
    fps.reloading = 0;
    syncAmmo();
    // lazily built: a slot can hold undefined until its model is first drawn
    for (let i = 0; i < weaponModels.length; i++) { const m = weaponModels[i]; if (m) m.visible = i === fps.weapon; }
    for (let i = 0; i < carriedModels.length; i++) { const m = carriedModels[i]; if (m) m.visible = i === fps.weapon; }
    setAmmoHud();
    if (CBZ.game.mode === "city" && CBZ.cityHudDirty) CBZ.cityHudDirty();
    // (the view follows the gun on its own: CBZ.viewForHands)
  };

  // ---- input ----
  document.addEventListener("mousemove", (e) => {
    if (!fps.active || document.pointerLockElement == null) return;
    // scoped look is proportionally finer (systems/lockon.js real sniper scope)
    const sensMul = CBZ.fpsLookSensMul ? CBZ.fpsLookSensMul() : 1;
    fps.fp = Math.max(-1.3, Math.min(1.3, fps.fp - e.movementY * SENS * sensMul));
    // cuffed: you can still look round, just not straight up or down at your feet
    if (CBZ.cuffedPlayer && cuffedHands()) fps.fp = CBZ.cuffedPlayer.clampPitch(true, fps.fp);
  });
  document.addEventListener("mousedown", (e) => {
    if (noGunplay(CBZ.game.mode)) return;   // island games: grapple / the mount own the pointer, not gunplay
    if ((fps.active || shoulderActive() || carGunEligible()) && CBZ.game.state === "playing" && document.pointerLockElement) {
      e.preventDefault();
      if (e.button === 0) fireControl(true);
      else if (e.button === 2) aimHeld = !cuffedHands();   // RMB raises the gun to aim (in a car: out of the window)
    }
  });
  document.addEventListener("mouseup", (e) => {
    if (e.button === 0) fireControl(false);
    else if (e.button === 2) aimHeld = false;
  });
  // suppress the context menu so right-click can drive third-person aiming
  document.addEventListener("contextmenu", (e) => {
    if ((fps.active || shoulderActive() || carGunEligible()) && CBZ.game.state === "playing") e.preventDefault();
  });
  addEventListener("wheel", (e) => {
    // CITY: the wheel walks EMPTY HANDS -> each gun -> back round. Only the
    // durable selection: a throwable, the flashlight or the phone would fire
    // just from scrolling past them; they answer the number keys and taps.
    if (CBZ.game.mode === "city") {
      if (CBZ.game.state !== "playing" || CBZ.cityMenuOpen || (CBZ.fullMap && CBZ.fullMap.active)) return;
      // guns put away for a cop (police.js stowGuns): a scroll brings them back
      if ((CBZ.game._copStow || CBZ.game.cityStowedWeapon) && CBZ.cityRedrawWeapon) { e.preventDefault(); CBZ.cityRedrawWeapon(); return; }
      const INV = CBZ.inventory;
      if (!INV) return;
      const bar = INV.entries();
      const sel = [-1];                          // -1 = nothing in your hands
      let cur = -1;
      for (let i = 0; i < bar.length; i++) {
        if (bar[i].kind !== "gun") continue;
        sel.push(i);
        if (bar[i].active) cur = i;
      }
      if (sel.length <= 1) return;
      e.preventDefault();
      const pos = sel.indexOf(cur);
      const next = sel[(pos + (e.deltaY > 0 ? 1 : -1) + sel.length) % sel.length];
      if (next < 0) CBZ.cityHolster(true);
      else INV.select(next);
      return;
    }
    if (!(fps.active || shoulderActive()) || !armed()) return;
    e.preventDefault();
    switchWeapon(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    // (no [V]: what is in your hands picks the view — CBZ.viewForHands)
    if (k === "r" && (fps.active || shoulderActive())) reload();
    else if (k === "x" && (fps.active || shoulderActive()) && weapon().explosive &&
      !CBZ.cityMenuOpen && !(CBZ.fullMap && CBZ.fullMap.active) &&
      !(CBZ.buildMode && CBZ.buildMode.active)) {
      if (cycleRocketAmmoType()) { e.preventDefault(); if (CBZ.sfx) CBZ.sfx("rack", { volume: 0.35 }); }
    }
    // NOTE: Q (swap gun) is intentionally NOT handled here. Browsers buffer
    // keydown events during a lag spike and drain them over the following
    // frames, which produced "leftover" weapon switches after you stopped
    // mashing. Instead we read the live key state once per frame below
    // (rising-edge + cooldown), so buffered duplicates collapse to nothing.
    // F is unified enter/exit vehicle/seat across all modes (never fire).
    // H: homing on/off (owner toggle). Works in every missile-capable context:
    // RPG on foot, armed aircraft, tank main gun, and modshop rocket cars.
    else if (k === "h" && CBZ.lockonHomingSet &&
      (((fps.active || shoulderActive()) && weapon().explosive) ||
       (CBZ.player && CBZ.player._aircraft) ||
       (CBZ.cityArmorActive && CBZ.cityArmorActive() && (!CBZ.cityArmorFireMode || CBZ.cityArmorFireMode() === "cannon")) ||
       (CBZ.player && CBZ.player._vehicle && CBZ.player._vehicle.mods && CBZ.player._vehicle.mods.launcher))) {
      const nextH = CBZ.lockonHomingSet(!CBZ.lockonHomingOn());
      if (CBZ.sfx) CBZ.sfx("rack", { volume: 0.3, pitch: nextH ? 1.25 : 0.8 });
      if (CBZ.city && CBZ.city.note) {
        try { CBZ.city.note(nextH ? "Homing ON · Lock-on active [H]" : "Homing OFF · Crosshair aim [H]", 2.0); } catch (e) {}
      }
    }
  });

  // ---- per-run reset ----
  let lastElapsed = 0;
  function checkReset() {
    const el = (CBZ.game.elapsed || 0);
    if (el + 0.001 < lastElapsed) {
      if (fps.active) setActive(false);
      for (const b of bullets) b.live = false;
      // City restore may have already loaded the saved kit before this tick.
      if (CBZ.gunModsReset && !CBZ.cityGunModsRestored?.()) CBZ.gunModsReset();
      resetWeapons();
      // a fresh run starts on unmarked streets — wipe last run's bullet pocks
      // and rocket scars/smoking wounds
      if (CBZ.bulletHolesReset) CBZ.bulletHolesReset();
      if (CBZ.cityBlastFxReset) CBZ.cityBlastFxReset();
      shudders.length = 0;
    }
    lastElapsed = el;
  }

  // ---- camera override and effects update ----
  // change-only style write: setting style.display every frame invalidates
  // style and measured milliseconds across a session (perf pass)
  CBZ.onAlways(52, function (dt) {
    checkReset();
    // (the release puts away code that rests: with a gun out, that of a shot is kept ready, tools/idle-code.mjs)
    if (window.__cbzReady) window.__cbzReady(CBZ.game.state === "playing" && !CBZ.cardUp && armed());
    const chutePresentation = !!((CBZ.cityChuteState && CBZ.cityChuteState()) ||
      (CBZ.playerChar && CBZ.playerChar.skydiving));
    // bailout.js owns a dedicated two-hand/riser viewmodel. Hide the generic
    // fist/gun while it is active, then restore it automatically on landing.
    /* The gun stays in your hands down a scope too: you look THROUGH its
       ocular (systems/sights.js), not at a black mask with the gun deleted. */
    const seatGun = carGun();
    const cuffs = cuffedHands();
    if (ddT < 0) vm.visible = !!((fps.active || seatGun) && !chutePresentation && !aquaticRide() && !cuffs);
    const aiming = fps.active || shoulderActive() || seatGun;
    /* A SHARK HAS NO GUNSIGHT.

       OWNER (2026-09-01): "first person shark game should not have a crosshair
       ... failing at the req lol."

       The line above this one already knows: `vm.visible` drops the first-person
       hands on an aquatic mount, because you are the animal and animals have no
       hands. The reticle was the one piece of the gun HUD that never got the
       memo — it was gated on fpsmode being ACTIVE, full stop, with no reference
       to `armed()` or `aquaticRide()`. The ammo readout hides itself for free
       (it asks `armed()`, which is false on a shark); the crosshair asked
       nothing, so riding a shark in the eye view put a firearm reticle in the
       middle of the screen and left it there.

       Same predicate as the hands, for the same reason, so the two cannot
       disagree about whether you are currently a person. */
    // (the whole rule, the torch included, is crosshairWanted() above)
    const crossShow = crosshairWanted();
    const cross = crossEl();
    if (cross && crossShow !== _crossShown) { cross.style.display = crossShow ? "block" : "none"; _crossShown = crossShow; }
    // While driving turret armor (tank/IFV/APC/gun-truck), pin the crosshair
    // cleanly at screen centre so manual crosshair aiming works immediately
    // (with or without homing lock-on) without running on-foot rifle pose logic.
    const isArmorReticle = !!(cross && crossShow && !aiming && armorGun());
    if (cross && isArmorReticle !== _crossArmor) { cross.classList.toggle("armor", isArmorReticle); _crossArmor = isArmorReticle; }
    if (isArmorReticle) {
      placeCross(cross, 34, 50, 50);
      const hasLock = !!(CBZ.lockonTarget && CBZ.lockonTarget());
      if (hasLock !== _crossLocked) { cross.classList.toggle("locked", hasLock); _crossLocked = hasLock; }
      if (_crossHot !== false) { cross.classList.remove("hot"); _crossHot = false; }
      if (_crossBlocked !== false) { cross.classList.remove("blocked"); _crossBlocked = false; }
      if (_crossDry !== false) { cross.classList.remove("dry"); _crossDry = false; }
      reticleState.x = 50; reticleState.y = 50; reticleState.conePx = 34; reticleState.blocked = false;
    }

    const shotDt = CBZ.net?.active && CBZ.wallDt > 0 ? Math.min(0.1, CBZ.wallDt) : dt;
    const late = triggerHeld && shotCD > 0 ? Math.max(0, shotDt - shotCD) : 0;
    if (shotCD > 0) shotCD = Math.max(0, shotCD - shotDt);
    if (dryCD > 0) dryCD = Math.max(0, dryCD - dt);
    if (punchCD > 0) punchCD = Math.max(0, punchCD - dt);
    if (switchCD > 0) switchCD = Math.max(0, switchCD - dt);
    if (fpRiseT > 0) fpRiseT = Math.max(0, fpRiseT - dt);
    if (fpSwapT > 0) {
      fpSwapT = Math.max(0, fpSwapT - dt);
      fpSwapP = 1 - fpSwapT / fpSwapDur;
      if (fpSwapT <= 0) fpSwapP = 1;
    }

    // Q = swap gun, polled at frame rate. A switch only fires on a fresh
    // press (key was up last frame, down now) and only when off cooldown,
    // so a backlog of buffered keydowns can never replay as extra switches.
    const qNow = !!(CBZ.keys && CBZ.keys["q"]);
    // (not in city/archipelago: Q there is the verb wheel, and the mouse wheel swaps)
    if (qNow && !qWasDown && switchCD <= 0 && aiming && armed() && !(CBZ.economyMode ? CBZ.economyMode() : CBZ.game.mode === "city")) switchWeapon(1);
    qWasDown = qNow;

    updateRockets(dt);   // (b) in-flight RPG projectiles: fly the arc, detonate on arrival
    updateRocketSmoke(dt);
    // Match the remote movement clock. Local hit-stop must not delay
    // PvP hits, while solo slow motion still applies to the entire world.
    updateBullets(shotDt);
    // PANEL SHUDDER decay: shot cars wobble then settle dead-flat. Runs here
    // (above the !aiming early-out) so a shudder finishes even if the player
    // holsters the instant after the burst.
    for (let i = shudders.length - 1; i >= 0; i--) {
      const s = shudders[i];
      s.t += dt;
      const ud = s.car.group && s.car.group.userData;
      if (!ud || !ud.body || s.car.dead) { shudders.splice(i, 1); continue; }
      const k = s.t / s.dur;
      if (k >= 1) { ud.body.rotation.x = 0; shudders.splice(i, 1); continue; }
      ud.body.rotation.x = Math.sin(s.t * 72) * s.amp * (1 - k);
    }


    // DEATH DROP — runs in the unconditional zone so it finishes even though
    // view.js flips fps off the instant you die. The viewmodel pitches forward,
    // accelerates down and yaws/rolls out of the grip, then hides; meanwhile
    // the world prop falls from hand height, smacks the pavement and settles
    // on its side beside the body.
    if (ddT >= 0) {
      ddT += dt;
      const k = Math.min(1, ddT / DD_DUR);
      vm.visible = true; gun.visible = true; fists.visible = false; muzzle.visible = false; fpArms.visible = false;
      gun.position.set(k * 0.34, -k * k * 1.5, -k * 0.18);     // falls away, accelerating
      gun.rotation.set(k * 1.9, -k * 0.8, k * 1.1);            // pitches forward, yaws + rolls free
      if (k >= 1) { ddT = -1; gun.position.set(0, 0, 0); gun.rotation.set(0, 0, 0); vm.visible = false; }
    }
    if (dropMesh && !dropBody) {
      dropLife -= dt;
      if (dropLife <= 0) clearWorldDrop();
      else if (!dropLanded) {
        dropVy -= 20 * dt;
        dropMesh.position.x += dropVx * dt; dropMesh.position.y += dropVy * dt; dropMesh.position.z += dropVz * dt;
        dropMesh.rotation.x += dropSx * dt; dropMesh.rotation.y += dropSy * dt; dropMesh.rotation.z += dropSz * dt;
        const fl = (CBZ.floorAt ? CBZ.floorAt(dropMesh.position.x, dropMesh.position.z) : 0) + 0.09;
        if (dropMesh.position.y <= fl && dropVy < 0) {
          dropMesh.position.y = fl; dropLanded = true;
          dropMesh.rotation.set(0, dropMesh.rotation.y, Math.PI / 2 - 0.18);   // settles on its side
          if (CBZ.sfx) CBZ.sfx("shell");                                        // the clatter of steel on pavement
        }
      }
    }

    // THE FIRST-PERSON FLASH GOES OUT ON ITS OWN CLOCK. Its fade sat below
    // the not-aiming early-out, so a shot fired on the frame you holstered or
    // left the eye view kept the flash lit, frozen at the barrel, and it came
    // back the next time the gun did. It fades here, in the unconditional
    // zone, by the length THIS shot was given (a suppressed spit is 0.02 s).
    if (muzzleT > 0) {
      muzzleT -= dt;
      muzzle.material.opacity = Math.max(0, muzzleT / muzzleMax);
      if (muzzleT <= 0) muzzle.visible = false;
    }

    // HIT MARKER animation: ticks punch OUT from centre on the hit, then ease
    // back in while fading. A kill marker also rotates the whole cluster a few
    // degrees into an X and lingers longer. Runs unconditionally so it always
    // finishes its fade even if you lower the gun the instant after a kill.
    if (hitMarkerT > 0) {
      hitMarkerT = Math.max(0, hitMarkerT - dt);
      const k = hitMarkerT / hitMarkerDur;             // 1 -> 0
      const e = k * k;                                  // ease-out fade
      // splay snaps wide (~9px) then settles to ~5px as it fades
      const spread = 5 + e * 5;
      hitMarker.placeTicks(spread);
      const spin = hitMarkerKill ? (1 - k) * 14 : 0;    // tilt into an X on a kill
      const sc = 0.85 + e * 0.35;
      hitMarker.wrap.style.transform =
        "translate(-50%,-50%) rotate(" + spin.toFixed(1) + "deg) scale(" + sc.toFixed(2) + ")";
      hitMarker.wrap.style.opacity = Math.min(1, k * 1.6).toFixed(3);
      if (hitMarkerT <= 0) hitMarker.wrap.style.display = "none";
    }

    // a corpse doesn't present a weapon: shoulderActive() doesn't know about
    // death, so without this gate the carried gun stayed posed in the dead
    // player's grip and the arm-damp below kept aiming the ragdoll (user: "you
    // don't hold your weapon when you die"). The death tumble above owns the vm.
    if (!aiming || (CBZ.player && CBZ.player.dead)) {
      carriedGun.visible = false;
      // STUCK-POSE FIX: this early-out skips the pose writer at the bottom of
      // the TP branch, so holstering / switching to melee / dying while in TP
      // used to leave aimingPose latched true and the rig frozen squared-up
      // forever ("holds arms up like squaring up all the time"). Clear both
      // stance flags on the way out so animChar's natural idle takes over.
      if (CBZ.playerChar) { CBZ.playerChar.aimingPose = false; CBZ.playerChar.carryPose = false; }
      return;
    }

    if (fps.reloading > 0) {
      fps.reloading -= shieldArm() ? dt * 0.62 : dt;             // (one-handed behind a shield it takes longer)
      if (fps.reloading <= 0) finishReloadStep();
      else setAmmoHud();
    }
    // NOTE: held-trigger auto fire moved BELOW the pose updates — see end of
    // this callback. Firing here read last frame's camera/rig mid-recoil-swing,
    // which is the other half of "sustained fire creeps off the barrel".

    let bobY = 0, bobX = 0;
    const p = CBZ.player;
    if (fps.active) {
      const eyeH = eyeHeight(p);   // prone (stance machine) hugs the deck
      if (p.grounded && p.speed > 0.6 && (p.stun || 0) <= 0) {
        bobPhase += dt * (6 + p.speed * 1.1);
        bobY = Math.sin(bobPhase * 2) * 0.035;
        bobX = Math.sin(bobPhase) * 0.03;
      }
      forward(fwd);
      buildBasis(fwd);
      // a car door beat (CBZ.moves board/alight) carries the head down into
      // the cabin and back out: the lens rides the head, not a fixed 1.65 m
      const carEye = CBZ.moves && CBZ.moves.eyeY ? CBZ.moves.eyeY(p) : null;
      eye.set(p.pos.x, carEye != null ? carEye : p.pos.y + eyeH + bobY - (CBZ.verbs && CBZ.verbs.fpDip ? CBZ.verbs.fpDip() : 0), p.pos.z).addScaledVector(right, bobX);
      CBZ.camera.position.copy(eye);
      tmp.copy(eye).add(fwd);
      CBZ.camera.lookAt(tmp);
      if (fpRoll !== 0 && !armed()) CBZ.camera.rotateZ(fpRoll);   // the torso turns behind a cross or a hook
      const nod = fpBody.on ? kickK() * Math.min(0.3, Math.max(0, fps.fp + 0.5) * 0.6) : 0; if (nod > 0) CBZ.camera.rotateX(-nod);   // (and the lens to the boot)
      headRide(dt);
      // ADS ZOOM (RMB): ease the FPS lens ~14° tighter while aiming, back out on
      // release. Capture the hip fov from camera.js's value only while NOT aiming
      // (and clamp sane) so reading our own zoomed value can never ratchet it.
      //
      // SINGLE-OWNER GATE (city FPS-FOV flicker fix): in the CITY, the first-person
      // lens is OWNED by systems/camera.js's cc.fp branch (onAlways 50) — it eases
      // camera.fov toward an ADS-aware target with its OWN SmoothDamp state. This
      // block ALSO ran every city frame easing toward the ADS fov with a
      // SEPARATE easing; two writers racing toward the (same) target with different
      // smoothing states produced the in/out ADS FLICKER while RMB was held. So in
      // city we SKIP this entirely and let camera.js solely drive the FOV. Outside
      // city (prison/escape FPS) camera.js's city branch never runs, so this block
      // remains the sole FOV owner there — byte-identical behaviour for those modes.
      // FP-FOV runs in ALL modes now. While fps.active, camera.js bows out of the
      // FP lens (it early-returns) so THIS block is the genuine sole FP-FOV owner
      // — no second writer to race, no flicker. (The old `mode!=="city"` gate left
      // city FP with nobody narrowing the FOV → RMB never zoomed.)
      {
        const ads = aimHeld && armed();
        // HIP FOV IS A STABLE BASELINE — captured ONCE, never re-read from the
        // live lens. The old code re-captured it every non-ADS frame; that was
        // the RATCHET bug: camera.js now bows out of the FP lens (sole-owner fix),
        // so right after you release RMB the lens is still easing BACK from the
        // ADS punch-in — re-capturing that half-zoomed value as the new "hip" made
        // every right-click zoom in further and never zoom back out. A fixed hip
        // means RMB eases to hip−DROP and release eases cleanly back to hip.
        if (fpsHipFov === 0) fpsHipFov = 75;   // FP hip; the ADS target is the weapon's own optic (below)
        // a mounted scope (city/gunmods.js) overrides the ADS target with a much
        // tighter lens — a red-dot barely nudges it, a sniper scope slams it to ~12°.
        // The factory sniper's REAL scope (systems/lockon.js) reads first; it
        // returns null whenever a gunsmith optic is fitted, so exactly one wins.
        const scopeF = (CBZ.fpsScopeFov && CBZ.fpsScopeFov()) || (CBZ.cityScopeFov && CBZ.cityScopeFov());
        const aw = armed() ? weapon() : null;
        const wantFov = scopeF ? scopeF
          : (ads && CBZ.weaponAdsFov ? CBZ.weaponAdsFov(aw, fpsHipFov) : (ads ? fpsHipFov - 25 : fpsHipFov));
        /* AND THE SPEED OF THE PUNCH-IN IS THE OPTIC'S OWN. A Glock comes up
           in 0.20 s and a 7 kg belt-fed gun with a magnified sight does not;
           the old single `dt * 12` meant every weapon in the game shouldered
           at the same rate, which is the same flatness the FOV had. Coming
           OUT is always fast — dropping a gun off the eye is not the same
           motion as bringing it up. */
        const oRow = (aw && CBZ.gunModsScopeOf && CBZ.gunModsScopeOf(aw.id)) || (CBZ.weaponOptic ? CBZ.weaponOptic(aw) : null);
        const adsSec = Math.max(0.06, ((oRow && oRow.ads) || 0.22) * (aw && CBZ.gunModsAdsMul ? CBZ.gunModsAdsMul(aw.id) : 1));
        const easeK = ads ? (1 / adsSec) : 9;
        if (Math.abs(CBZ.camera.fov - wantFov) > 0.05) {
          CBZ.camera.fov += (wantFov - CBZ.camera.fov) * Math.min(1, dt * easeK * 2.2);
          CBZ.camera.updateProjectionMatrix();
        }
      }
    }

    // SMOOTHER recoil RECOVERY: after a brief hold (so the kick reads), the gun
    // springs back toward true centre with an ease that's gentle near zero —
    // no abrupt rubber-band snap, no lingering offset. recoilSide settles a bit
    // faster (horizontal kick should self-correct first, like real muzzle climb
    // recovery). Pulling the muzzle climb (fp/pitch) back down is what makes a
    // mag-dump return to where you were aiming instead of drifting up the wall.
    if (recoilHold > 0) recoilHold = Math.max(0, recoilHold - dt);
    else {
      const rk = 1 - Math.pow(0.0004, dt);          // ~smooth critically-damped feel (settles a touch faster — mag dumps recenter)
      recoil += (0 - recoil) * rk;
    }
    // Return the visible camera impulse. Recovery moves the same pitch/yaw the
    // shot kicked; it cannot silently bend a bullet away from the reticle.
    {
      const wNow = armed() ? weapon() : null;
      const recenter = (wNow && wNow.recenter) || 0.18;     // seconds to settle
      // "firing this frame" while an auto weapon's trigger is held → recover slow
      // (so the kick reads); otherwise recover full speed (4x).
      const firing = recoilHold > 0 || (triggerHeld && wNow && wNow.auto && fps.rounds[fps.weapon] > 0);
      const recoverK = firing ? 0.25 : 1.0;
      // ADS_RECOIL_SETTLE: while aiming, recover the view-return debt faster so
      // the reticle SETTLES back onto the target between shots instead of
      // wandering up-screen. Reuses adsRecoilMul()'s aimHeld predicate as the ADS
      // gate; the recoil KICK is untouched — only the recentering RATE is tuned.
      // Clamped ≤1 so a fast burst can't over-correct past true centre.
      const adsSettle = (CBZ.CONFIG.ADS_RECOIL_SETTLE !== false && adsRecoilMul() < 1) ? 1.7 : 1.0;
      const settle = Math.min(1, recoverK * adsSettle * (1 - Math.exp(-dt / recenter)));
      const rp = recoilPitch * settle;
      const ry = recoilYaw * settle;
      if (fps.active) fps.fp = Math.max(-1.3, Math.min(1.3, fps.fp - rp));
      // Recovery must clamp against the same envelope the kick did (owned by
      // CBZ.camPitchRange), or a shot fired near the top would not fully return.
      else if (CBZ.cam) { const r = CBZ.camPitchRange ? CBZ.camPitchRange() : [-1.0, 0.9]; CBZ.cam.pitch = Math.max(r[0], Math.min(r[1], CBZ.cam.pitch + rp)); }
      if (CBZ.cam) CBZ.cam.yaw -= ry;
      recoilPitch -= rp;
      recoilYaw -= ry;
      if (Math.abs(recoilPitch) < 1e-5) recoilPitch = 0;
      if (Math.abs(recoilYaw) < 1e-5) recoilYaw = 0;
      // BURST RESET: a fire gap of >0.25s wipes the ramp + pattern position so
      // the next round is a fresh, pinpoint first shot.
      sinceShot += dt;
      if (sinceShot > 0.25 && shotsInBurst !== 0) shotsInBurst = 0;
    }
    recoilSide += (0 - recoilSide) * Math.min(1, 13 * dt);
    vmPunch += (0 - vmPunch) * Math.min(1, 10 * dt);
    readyTick(dt, WEAPONS[fps.weapon]);
    pumpT = Math.max(0, pumpT - dt * 4.5);
    if (boltT >= 0) {
      boltT += dt;
      // done, or taken over by a reload / a weapon that has no bolt
      const bw = WEAPONS[fps.weapon];
      if (boltT > BOLT_DELAY + BOLT_DUR || fps.reloading > 0 || !bw || bw.fireMode !== "bolt") boltT = -1;
    }
    // BLOOM tightens back toward zero when not firing; faster while standing
    // still (the discipline reward). triggerHeld auto-fire keeps it propped up.
    {
      const settleSpeed = (CBZ.player.speed || 0) < 0.6 && CBZ.player.grounded !== false ? 6.5 : 3.2;
      bloom = Math.max(0, bloom - bloom * Math.min(1, settleSpeed * dt) - 0.0008 * dt);
    }

    if (!armed()) animFists(dt);

    const w = weapon();
    const reloadDip = fps.reloading > 0 ? 0.13 + Math.sin(CBZ.now * 0.018) * 0.025 : 0;
    const fpDip = CBZ.gunReload ? 0 : reloadDip;                   // (applyWork brings the gun up to be worked)
    if (fps.active || seatGun) {
      // First-person: the player body is hidden, so the 3PS aim/carry poses
      // must not linger on the rig (animChar reads these flags). Clear here.
      if (CBZ.playerChar) { CBZ.playerChar.aimingPose = false; CBZ.playerChar.carryPose = false; }
      // A holster flips the gameplay gate immediately, but its outgoing gun
      // must begin from the armed carry pose. Starting it from the fist pose
      // pulled a long gun inward/UP before the stow offsets ran, which read as
      // a draw. Keep the old viewmodel on its actual carry baseline until it
      // has dipped out, then reveal the fist.
      const fpStowingGun = fpSwapT > 0 && !!fpSwapFrom && !fpSwapTo && fpSwapP < 0.80;
      if (armed() || fpStowingGun) {
        // THE HIP CARRY, then the sight. systems/sights.js solves the raise:
        // the gun's own sight eye point onto the camera, its line of sight
        // onto the view axis, both hands still on it (the arms re-solve off
        // the moved gun in poseFpArms). Bullets fly the camera ray, which is
        // now exactly the sight line. Recoil at the hip kicks the corner
        // carry; down the sights it kicks the gun OFF the sight line and
        // sights.js lets it settle back as `recoil` decays.
        vm.position.set(
          0.36 - bobX * 0.5 + recoilSide * 0.55,
          -0.34 + bobY * 0.5 - recoil * 0.08 - vmPunch * 0.18 - fpDip,
          -0.72 + recoil * 0.12 - vmPunch * 0.3
        );
        vm.rotation.set(-0.10 + recoil * 0.26 + vmPunch * 0.4 + fpDip * 0.8, 0, recoilSide * 0.7 - bobX * 0.18);
        if (CBZ.sights && CBZ.sights.fpApply && !fpStowingGun) {
          adsOpts.aim = aimHeld; adsOpts.dt = dt; adsOpts.recoil = recoil; adsOpts.recoilSide = recoilSide;
          adsOpts.punch = vmPunch; adsOpts.reload = fps.reloading > 0; adsOpts.swap = fpSwapT > 0;
          adsOpts.bobX = bobX; adsOpts.bobY = bobY;
          CBZ.sights.fpApply(vm, weaponModels[fps.weapon], w, adsOpts);
        }
        // (a reload brings the gun in to the off hand: applyWork)
        if (rdyT >= 0) {
          // up from below the frame, then canted a little to look at the action, and level
          const tu = 0.20 + 0.20 * rdyHv, up = Math.max(0, 1 - rdyT / tu), e = up * up, look = Math.sin(Math.PI * Math.min(1, Math.max(0, (rdyT - 0.1) / (rdyDur - 0.1))));
          // (what is heavy does not stop where it is told to: past level, back, still)
          const o = Math.max(0, rdyT - tu * 0.8), over = rdyHv * Math.exp(-6 * o) * Math.sin(11 * o) * (1 - Math.max(0, (rdyT - rdyDur + 0.12) / 0.12));
          vm.position.y += 0.035 * over - 0.52 * e; vm.position.x += 0.10 * e; vm.rotation.x += 0.55 * e - 0.07 * over;
          vm.rotation.z += 0.16 * look; vm.position.x -= 0.03 * look;
        }
      } else {
        // unarmed single hand sits low and to the right (Minecraft-style)
        vm.position.set(0.12 * (1 - guardK) + bobX * 0.4, -0.30 + bobY * 0.5 - vmPunch * 0.05, -0.66 - vmPunch * 0.05);
        vm.rotation.set(vmPunch * 0.10, 0, -bobX * 0.10);   // (y too: a sighted pose may have left a yaw)
      }
      // First person gets only the near-field portion of a holster: the old
      // gun dips out below/right, then the fist rises. The full hand-to-mount
      // travel belongs to the visible third-person body in holsterprops.js.
      if (fpStowingGun) {
        const k = fpSwapP / 0.80;
        const e = k * k * (3 - 2 * k);
        vm.position.x += 0.25 * e;
        vm.position.y -= 0.65 * e;
        vm.position.z -= 0.16 * e;
        vm.rotation.x += 0.30 * e;
        vm.rotation.z += 0.20 * e;
      } else if (fpSwapT > 0 && fpSwapTo) {
        const dip = Math.sin(Math.PI * fpSwapP) * 0.08;
        vm.position.y -= dip;
        vm.rotation.x += dip * 0.9;
      }
      // the eye has just arrived in the head (systems/camera.js hands
      // blend): the gun finishes coming up into the frame instead of
      // appearing there
      if (fpRiseT > 0) {
        const r = fpRiseT / FP_RISE, e = r * r;
        vm.position.y -= 0.32 * e;
        vm.position.x += 0.06 * e;
        vm.rotation.x += 0.28 * e;
      }
      carriedGun.visible = false;
    } else {
      attachCarriedGun();
      carriedGun.visible = armed() && !CBZ.player._swim && !chutePresentation;
      // the hold engine's class (systems/actorweapons.js CBZ.holds): the Uzi
      // rides slot "auto" but is a handgun; the stocked MP5 is a long gun
      const longGun = CBZ.holds ? CBZ.holds.classOf(w) === "long" : (w.slot === "long" || w.slot === "rifle" || w.slot === "auto");
      const util = w.slot === "utility";
      // Two carry stances: a relaxed LOW-READY (gun lowered and tucked to
      // the side so it never juts through the chest when viewed from
      // behind) and a raised AIM pose. We only raise when actually PRESENTING
      // — aiming (RMB), holding the trigger, or while recoil settles after a
      // shot — so by default the player CARRIES the weapon (RDR2/Fortnite
      // carry) instead of permanently pointing it. A regression had hard-wired
      // `aim = true`, which both squared the arms up forever AND barrel-locked
      // the gun along the camera ray every frame — from the over-shoulder cam
      // a forward-locked barrel is foreshortened to a few pixels behind the
      // torso, which is why the owner never SAW the gun in third person.
      // CITY_TP_LOWREADY=false reverts to the old always-raised behavior.
      const aim = CBZ.CONFIG.CITY_TP_LOWREADY === false ? true : presenting();
      // gun sits a touch lower / tilted down when at the ready
      // Nudge the carried gun a touch UP + FORWARD so the muzzle clears the
      // chest silhouette when the arm is raised into the present-weapon pose
      // (animChar owns the arm; this just keeps the barrel reading on-screen).
      carriedGun.position.set(
        (longGun ? 0.04 : 0.00) + recoilSide * 0.18,
        (aim ? (longGun ? 0.04 : 0.01) : -0.12) - reloadDip * 0.16,
        (aim ? (longGun ? 0.30 : (util ? 0.14 : 0.22)) : 0.02) - recoil * 0.07
      );
      // Barrel-down-the-forearm baseline (-π/2, no Math.PI on Y) — the FALLBACK
      // orientation if the world barrel-lock below can't run (no parent yet).
      carriedGun.rotation.set(
        -1.571 + (aim ? 0.0 : 0.18) + recoil * 0.12 + reloadDip * 0.22,
        -0.04,
        -0.03 + recoilSide * 0.75
      );
      // ---- WORLD BARREL LOCK (the owner-reported "gun faces the wrong way" in
      // third person): the pose chain (body-yaw damp → shoulder → elbow → hand)
      // only APPROXIMATES the aim, so the barrel visibly drifted off the
      // crosshair — FP is exact because it draws its own viewmodel. Standard TP
      // fix: keep the gun's POSITION parented to the hand, but override its
      // ORIENTATION in world space every frame so the barrel points exactly at
      // the crosshair ray's far point (parallax-correct from the gun's own
      // position). Recoil/reload kick re-applied as local perturbations on top.
      // Only while PRESENTING — the low-ready carry keeps the local
      // down-forward fallback pose above (a lowered gun locked to the horizon
      // crosshair would twist against the hip-carry arm).
      if (aim && carriedGun.parent && CBZ.camera) {
        carriedGun.parent.updateWorldMatrix(true, false);
        carriedGun.getWorldPosition(_blGunPos);
        // aimForward() rather than the lens quaternion: identical while the
        // camera IS the aim (it is literally getWorldDirection), and the only
        // correct answer once the frame is pinned (CAM_TP_FIXED_ANGLE) — a
        // barrel locked to a lens that no longer follows the reticle would
        // photograph a man firing level at something above his head.
        aimForward(_blDir);
        _blTarget.copy(CBZ.camera.position).addScaledVector(_blDir, 120);
        _blDir.copy(_blTarget).sub(_blGunPos).normalize();
        // matrix with -Z along the aim dir (+Y kept upright) = barrel on target
        _blMat.lookAt(_blZero, _blDir, _blUp);
        _blWorldQ.setFromRotationMatrix(_blMat);
        carriedGun.parent.getWorldQuaternion(_blParentQ);
        carriedGun.quaternion.copy(_blParentQ.invert()).multiply(_blWorldQ);
        // kick: muzzle climbs on recoil, dips on reload — about the gun's own X
        carriedGun.rotateX(recoil * 0.12 + reloadDip * 0.22);
      }
      if (CBZ.playerChar) {
        const yaw = Math.atan2(-Math.sin(CBZ.cam.yaw), -Math.cos(CBZ.cam.yaw));
        // CAM_FACING_BLEND: ramp the ease rate in after a draw (see physics.js's
        // twin on the unarmed side) so drawing a gun sweeps the body to camera-
        // forward instead of snapping it.
        const faceEase = CBZ.camFacingEase ? CBZ.camFacingEase() : 1;
        CBZ.playerChar.group.rotation.y = CBZ.lerpAngle(CBZ.playerChar.group.rotation.y, yaw, 1 - Math.pow(0.00008, dt * faceEase));
        // HAND OFF the arm pose to animChar (the single owner of the arms — see
        // entities/character.js). fpsmode no longer writes ra/la directly: it
        // only RAISES the flag + feeds the data the pose needs, so the per-frame
        // animChar pass can HOLD the aim pose without a tug-of-war damping the
        // arm back toward idle. animChar reads aimingPose / aimLong / aimRecoil /
        // aimRecoilSide and builds the Fortnite-style present-weapon pose.
        // TWO-STANCE: present pose only while actually presenting; otherwise
        // the LOW-READY carry (armed() is guaranteed true in this branch —
        // shoulderActive() gates `aiming`). Unarmed/holstered never reaches
        // here (early-out above clears both flags), giving the NPC-style idle.
        CBZ.playerChar.aimingPose = aim;
        CBZ.playerChar.carryPose = !aim;
        CBZ.playerChar.aimLong = longGun;
        CBZ.playerChar.aimRecoil = recoil;
        CBZ.playerChar.aimRecoilSide = recoilSide;
        // HOW HEAVY IS THIS THING (weapon-data.js `hold`) — the pose is the
        // rig's, the WEIGHT is the weapon's. Same hand-off contract as
        // aimLong: fpsmode raises no arm, it just publishes the data. Absent
        // `hold` reads 0 and every existing weapon poses exactly as before.
        const hold = w && w.hold;
        CBZ.playerChar.aimHeavy = hold ? (hold.heavy || 0) : 0;
        CBZ.playerChar.aimSupport = hold ? (hold.support || 0) : 0;
        // The body draws a deployed bipod off the same signal the ballistics
        // brace off — one notion of "supported", never two.
        CBZ.playerChar.aimBipod = bipodActive(w);
      }
    }

    for (let i = 0; i < weaponModels.length; i++) { const m = weaponModels[i]; if (m) m.visible = i === fps.weapon; }
    for (let i = 0; i < carriedModels.length; i++) { const m = carriedModels[i]; if (m) m.visible = i === fps.weapon; }
    // THE RACK: one stroke (CBZ.gunReload.rack), on the viewmodel and the carried gun
    const RLk = CBZ.gunReload;
    const rackDz = RLk ? RLk.rackAt(pumpT) : 0;
    const sg = weaponModels[1];
    if (sg && sg.userData.pump) sg.userData.pump.position.z = sg.userData.pumpBaseZ + rackDz;
    const carriedSg = carriedModels[1];
    if (carriedSg && carriedSg.userData.pump) carriedSg.userData.pump.position.z = carriedSg.userData.pumpBaseZ + rackDz;
    // the same rack, published for the third-person gun (systems/holsterprops.js
    // slides that prop's pump and systems/actorweapons.js the support hand on it)
    CBZ.fpsPumpRack = rackDz;
    // …and the bolt: where the firing hand is in working it (-1 = on the grip)
    CBZ.fpsBoltCycle = boltT >= BOLT_DELAY ? Math.min(1, (boltT - BOLT_DELAY) / BOLT_DUR) : -1;
    const fpStowingGun = fps.active && fpSwapT > 0 && !!fpSwapFrom && !fpSwapTo && fpSwapP < 0.80;
    // TAKING A THING (systems/verbs_pickup.js): for its beat a pickup owns one
    // hand's wrist target; a held gun dips out of frame and comes back after.
    fistT[0].handW = 0; fistT[1].handW = 0;          // a holder sets its hand frame every frame it holds
    const pick = CBZ.verbs && CBZ.verbs.fpPickup ? CBZ.verbs.fpPickup(vm, fistT, handR, handL, armed() || fpStowingGun) : null;
    // what he carries, and what he holds to use (entities/carry.js), in the hands nothing else has this beat
    if (CBZ.carry && !(pick && pick.carry)) CBZ.carry.fp(armed() || fpStowingGun ? null : vm, fistT, handR, handL, null, pick ? pick.side : CBZ.heldItem && CBZ.heldItem.current() === "phone" ? "r" : null);
    // the phone before his eyes; the other hand at a frag's ring (systems/helditems.js)
    if (CBZ.heldItem) CBZ.heldItem.fpHold(pick ? null : vm, fistT, pick ? null : handR, handL);
    if (CBZ.smokeLungs) CBZ.smokeLungs.fpArm(fistT);              // a sleeve over the mouth
    // a vault / mantle puts the bare hands on the obstacle (after the fists' own pose)
    if (!pick && !armed()) fpPlants(); else { fistT[0].plantW = 0; fistT[1].plantW = 0; }
    const beside = !!(pick && pick.keepGun);            // (the off hand takes it and the gun stays on him: a robbery)
    gun.visible = (armed() || fpStowingGun) && (beside || !(pick && pick.hands));
    fists.visible = (!armed() && !fpStowingGun) || !beside && !!(pick && pick.hands);
    if (ddT < 0) gun.position.y = pick ? -0.9 * pick.gunDip : 0;
    poseFpArms(dt, beside);
    if (CBZ.fpTorchHold) CBZ.fpTorchHold(FP_TORCH_VIEW);

    // HELD-TRIGGER auto fire — AFTER this frame's camera + viewmodel +
    // carried-gun/arm pose are final, so every round of a burst samples the
    // SAME fresh matrices a single tap does (taps fire post-render from the
    // mouse event). The flash sprite, tracer and casing all read muzzleWorld
    // off the pose that's about to be RENDERED, keeping the stream visually
    // welded to the barrel through a whole mag-dump.
    if (triggerHeld && w.auto) shoot(late);

    // `cross` is already resolved at the top of this same pass
    if (cross) {
      const isArmed = armed();
      // Project the actual cone into CSS pixels using the vertical lens
      // angle. Keep a readable centre gap on accurate guns and a cap on
      // the widest moving shotgun patterns.
      const tangent = Math.tan((CBZ.camera.fov || 75) * Math.PI / 360);
      const diameter = isArmed && !w.melee ? shotCone(w, recoil, bloom) * window.innerHeight / tangent : 0;
      const size = isArmed ? Math.min(112, Math.max(14, diameter + 4) + (fps.reloading > 0 ? 6 : 0)) : 18;
      reticleState.conePx = size;

      // Throttle passive reticle raycasts (aimedActor + camera/muzzle resolveShot)
      // when NOT firing; always scan immediately on trigger pull, weapon/ADS/
      // visibility change, or a large camera jump.
      const camYaw = CBZ.cam ? CBZ.cam.yaw : 0;
      const camPitch = fps.active ? fps.fp : (CBZ.cam ? CBZ.cam.pitch : 0);
      const cp = CBZ.camera && CBZ.camera.position;
      const cx = cp ? cp.x : 0, cy = cp ? cp.y : 0, cz = cp ? cp.z : 0;
      const dYaw = Math.abs(camYaw - _retLastYaw), dPitch = Math.abs(camPitch - _retLastPitch);
      const dxC = cx - _retLastX, dyC = cy - _retLastY, dzC = cz - _retLastZ;
      const dPos2 = dxC * dxC + dyC * dyC + dzC * dzC;
      const passiveStill = dYaw < 0.002 && dPitch < 0.002 && dPos2 < 0.0025;
      const nearlyStill = dYaw < 0.015 && dPitch < 0.015 && dPos2 < 0.0025;
      const bigMove = dYaw > 0.08 || dPitch > 0.08 || dPos2 > 0.0625;
      const stateChanged = _retFrame === 0 || fps.weapon !== _retLastW || isArmed !== _retLastArmed ||
        aimHeld !== _retLastAim || crossShow !== _retLastShow;
      const netActive = !!(CBZ.net && CBZ.net.active);
      const needScan = triggerHeld || stateChanged || bigMove ||
        (crossShow && ((passiveStill || (netActive && nearlyStill)) ? (_retFrame % 3 === 0) : (_retFrame & 1) === 0));
      _retFrame++;

      if (needScan) {
        _retLastYaw = camYaw; _retLastPitch = camPitch;
        _retLastX = cx; _retLastY = cy; _retLastZ = cz;
        _retLastW = fps.weapon; _retLastArmed = isArmed;
        _retLastAim = aimHeld; _retLastShow = crossShow;

        const aim = aimedActor(isArmed ? w.range : MELEE, true);
        // The muzzle ray reports cover to the HUD. Its impact cannot drag
        // the sight around when a person or obstacle crosses the barrel.
        let cameraHit = null, muzzleHit = null, muzzleBlocked = false, surfaceBlocked = false, surfacePending = false;
        if (isArmed && CBZ.camera) {
          aimForward(reticleDir);
          cameraHit = resolveShot(w, reticleDir, undefined, undefined, false, _shotCam);
          if (cameraHit && cameraHit.point) reticlePoint.copy(cameraHit.point);
          else reticlePoint.copy(CBZ.camera.position).addScaledVector(reticleDir, w.range);
          const checkProps = !w.explosive && !w.nonlethal && !w.melee;
          // (what he looks at over the sight is made ready for the round: surfacehit.js)
          if (checkProps && CBZ.surfaceAhead && (_retFrame & 7) < 2) CBZ.surfaceAhead(CBZ.camera.position, reticleDir, cameraHit ? cameraHit.dist + 1 : w.range);
          launchOrigin(w, reticleOrigin, false, checkProps && reticleDamageable(cameraHit));
          const intendedDistance = reticleOrigin.distanceTo(reticlePoint);
          _barrelDir.copy(reticleDir);
          reticleDir.copy(reticlePoint).sub(reticleOrigin).normalize();
          if (reticleDir.dot(_barrelDir) <= 0) reticleDir.copy(_barrelDir);
          muzzleHit = resolveShot(w, reticleDir, reticleOrigin, undefined, false, _shotMuz);
          // Visible desks, rails and other props can stop the actual
          // round even when the camera and collider rays both see a body.
          // Reuse the live nearest-hit rule with nonblocking mesh queries.
          if (checkProps && reticleDamageable(muzzleHit)) {
            surfaceBlocked = !clipShot(muzzleHit, reticleOrigin, reticleDir, muzzleHit.dist, ballisticRound(w), true);
            // Wait for the triangle grid before promising a clear shot.
            surfacePending = !surfaceBlocked && !!CBZ.surfaceHit?.passed;
          }
          const cameraIdentity = reticleHitIdentity(cameraHit);
          const muzzleIdentity = reticleHitIdentity(muzzleHit);
          // Camera intent and barrel truth are allowed to disagree beside cover,
          // but the HUD must SAY so. Amber means the actual muzzle ray is caught
          // by something nearer than the object under the centre sight.
          muzzleBlocked = !!(cameraIdentity && muzzleIdentity !== cameraIdentity && muzzleHit &&
            muzzleHit.dist + 0.22 < intendedDistance && (muzzleHit.wall || reticleDamageable(muzzleHit)));
        }
        _retLastBlocked = surfaceBlocked || muzzleBlocked;
        _retLastTarget = surfaceBlocked ? "surface" : surfacePending ? "" : reticleHitKind(muzzleHit || cameraHit);
        _retLastAimHit = !surfacePending && !!aim;
        _retLastMuzDmg = !surfacePending && reticleDamageable(muzzleHit);
        // A HOT reticle over somebody no weapon in this game can hurt is the HUD
        // promising a shot that childsafe.js will refuse (AIM_CHILD_NO_ASSIST).
        // Tested on BOTH the acquire and the real muzzle hit, because either can
        // be the protected actor; childUnaided(null) is false, so nothing else
        // changes and the "blocked"/"dry"/"locked" states are untouched.
        _retLastProt = childUnaided(aim && aim.actor) || childUnaided(muzzleHit && muzzleHit.actor);
      }

      // The crosshair follows manual input only. In the optional pinned
      // third-person view the camera and input can point different ways, so
      // project the input direction itself, independent of target distance.
      let sx = 50, sy = 50;
      if (isArmed && CBZ.camera && CBZ.camAimDecoupled && CBZ.camAimDecoupled()) {
        aimForward(reticleDir);
        reticlePoint.copy(CBZ.camera.position).addScaledVector(reticleDir, 10).project(CBZ.camera);
        if (reticlePoint.z > -1 && reticlePoint.z < 1) {
          sx = Math.max(4, Math.min(96, 50 + reticlePoint.x * 50));
          sy = Math.max(4, Math.min(96, 50 - reticlePoint.y * 50));
        }
      }
      placeCross(cross, size, sx, sy);
      reticleState.x = sx; reticleState.y = sy;
      reticleState.blocked = _retLastBlocked;
      reticleState.target = _retLastTarget;
      const hotNow = !_retLastBlocked && !_retLastProt && (_retLastAimHit || _retLastMuzDmg);
      const dryNow = isArmed && fps.ammo <= 0;
      if (hotNow !== _crossHot) { cross.classList.toggle("hot", hotNow); _crossHot = hotNow; }
      if (_retLastBlocked !== _crossBlocked) { cross.classList.toggle("blocked", _retLastBlocked); _crossBlocked = _retLastBlocked; }
      if (dryNow !== _crossDry) { cross.classList.toggle("dry", dryNow); _crossDry = dryNow; }
      if (_crossLocked !== false) { cross.classList.remove("locked"); _crossLocked = false; }
    }
  });

  // keep ammo HUD honest if you pick up the gun mid-FPS
  CBZ.onUpdate(53, setAmmoHud);

  // Declared at LOAD, not on the first trigger pull, so CBZ.blastAudit()
  // reports what the world is WIRED with rather than what has been shot. The
  // rocket and the 40 mm share this one site: weapon-data gives both the same
  // 1.9/13, and both leave through the same `w.explosive` branch. An ARRAY
  // because this file loads well before systems/impactbus.js does.
  (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("fps:rocket");
})();
