/* ============================================================
   weapons/weapon-data.js - tuning data + run weapon inventory.

   FALLOFF SHAPES (combat-realism pass): every weapon used to share ONE
   linear damage-vs-distance ramp (full damage to dropStart, then a
   straight line down to minDamage at range) regardless of weapon class —
   a shotgun "fell off" exactly like a sniper. Real guns don't: pellets
   spread into a cone and lose authority FAST past their effective range,
   a sniper round barely sheds energy across realistic engagement
   distances (it just runs out of MAP), an SMG drops off a cliff past
   close quarters, and a rifle sits in between. `falloff` is a curve-SHAPE
   tag consumed by ONE shared evaluator (CBZ.weaponFalloffMul, fpsmode.js's
   gunHit/cityGunHit call it instead of each rolling its own formula) — add
   a shape here, every caller gets it for free, no copy-pasted math per gun.
     "flat"    — pistols/rifles: the original straight ramp (default if
                 `falloff` is omitted, so nothing regresses).
     "pellet"  — shotgun: fast EXPONENTIAL decay past dropStart (the cone
                 has already spread the pattern thin) but a sharper near-
                 dropStart shoulder so close-range blasts still one-shot.
     "sniper"  — minimal falloff across the ENTIRE listed range (a slow
                 sqrt-shaped curve, never below ~0.92x even at max range)
                 — the one-shot potential is in the flat `damage`/headMult,
                 not the falloff; SNIPER_DROP below adds a separate ballistic
                 drop/lead effect on TOP of this (see (b)/(f) in fpsmode.js).
     "smg"     — steep close-range-favoured falloff (quadratic past
                 dropStart) — SMGs/uzis hit hard in a room, fall apart at
                 range, harder than the rifle curve.
     "rifle"   — moderate/balanced (gentle quadratic) — between flat and
                 smg; carbine/AK/LMG land here for a believable mid-curve.
   minDamage still acts as the curve's floor in every shape.

   REAL BULLETS (`v0` / `dragK`, 2026-09-04): the sniper used to carry a
   `sniperDrop` table — a cosmetic downward BEND of a hitscan ray plus a fake
   "flight time" delay on the hit marker. It was the only weapon that pretended
   to have ballistics, every number in it was invented, and the bend was applied
   to a ray that had already arrived. It is gone. Every rifle-class weapon here
   now declares its REAL muzzle velocity (`v0`, m/s, sourced per row) and a
   retardation constant (`dragK`, 1/s of exponential velocity decay, solved from
   that cartridge's published retained velocity at 300 m), and fpsmode.js flies
   an actual projectile along them under 9.81 m/s^2. A 300 m shot with the
   M118LR above needs about 0.9 m of holdover, which is what the scope's mil
   ticks are FOR. Gang City and Frontier also fly pistol and SMG rounds.
   The shotgun's pellet volley resolves immediately. Its v0 sets tracer speed.

   OPTICS (`optic`): the id of a row in CBZ.WEAPON_OPTICS below. Before this
   field existed there was exactly ONE optic in the game — systems/lockon.js
   hard-coded "the bolt sniper, and only the bolt sniper, gets a scope" — and
   every other gun in the game got the identical 25-degree FOV punch whether it
   was a Glock or an M249. Magnification, ADS time, the sight picture and the
   AI's engagement band all read this row now.

   HOW A GUN IS HELD (`bipod` / `hold`) — OWNER, 2026-08-03: "fix how character
   holds guns, especially those like light machine gun that have a bipod."
   Both fields are DATA the body reads; neither is a pose and neither names a
   weapon anywhere else in the codebase:
     bipod:true  — the appearance factory draws real legs (see
                   weapons/appearances/lmg.js, which publishes
                   userData.bipod{hinges,feet}). fpsmode's bipodActive() keys
                   on THIS, not on `key === "lmg"`, so the day a second
                   belt-fed gun or a bipod sniper ships it is one field, not a
                   new branch. Prone counts as deployed: legs on the deck IS
                   the stance the hardware exists for.
     hold.heavy  — 0..1 "carry this with the weight low". entities/character.js
                   blends it into the low-ready and present poses: the support
                   hand moves FORWARD under the handguard, the elbow closes,
                   and the gun hand rides lower. 0 (or absent) is exactly the
                   pose every weapon has always had, so nothing regresses.
     hold.support — extra metres of forward reach for the support hand, on the
                   same 0..1 scale of the arm's travel. A launcher gets very
                   little (it rides the shoulder); a belt-fed gun gets the most.

   REAL DIMENSIONS (`real`) — gun-scale pass, 2026-08-16 (owner: "many feel
   small scale to human in game — make all math sized"). Every row now carries
   the researched overall length (metres, muzzle to butt) of the actual firearm
   its model portrays. weapons/weapon-scale.js consumes this: it measures each
   appearance model's authored length once and derives ONE mathematically
   consistent display scale for every consumer (NPC hands, player third-person,
   stowed mounts, racks, shops, floor drops) instead of the five unrelated
   magic scalars those call sites used to carry. `real.ref` names the reference
   weapon + source so the number can be re-checked, not re-guessed.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};

  // holdClass: how many hands (systems/actorweapons.js CBZ.holds). "handgun"
  // = one hand in third person, two only aimed in first person; "long" = two
  // hands always; "melee" = one fist. The MP5 (smg) has a fixed stock: long.
  CBZ.FPS_WEAPONS = [
    {
      id: "sidearm", key: "sidearm", holdClass: "handgun", label: "9MM SIDEARM", short: "9MM", slot: "pistol",
      appearanceFactory: "sidearm", magSize: 17, fireMode: "semi", fireDelay: 0.145, reloadTime: 1.05,
      mag: 17, reserve: 85, reload: 1.05, interval: 0.145, range: 82,
      damage: 36, headMult: 2.6, dropStart: 44, minDamage: 0.58, falloff: "flat",
      spread: 0.0055, bodyRadius: 0.62, headRadius: 0.33,
      recoil: 0.21, maxRecoil: 0.58, climb: 0.023, sideKick: 0.016,
      recenter: 0.12, rampMax: 1.5, yawWeave: 0.45,
      shake: 0.26, heat: 44, knock: 1.35, flash: 0.34,
      sfx: "shoot_pistol", tracer: 0.018, auto: false,
      real: { len: 0.204, ref: "Glock 17. 204mm OAL (us.glock.com)" },
      hold: { heavy: 0.08, support: 0, stance: "pistol" },
      optic: "iron",
      v0: 360, dragK: 0.60,   // 9x19 124gr from a 114mm Glock 17 barrel: ~360 m/s (Federal/Speer factory data)
      settle: 0.06,
    },
    {
      id: "shotgun", key: "shotgun", holdClass: "long", label: "12G PUMP", short: "12G", slot: "long",
      appearanceFactory: "shotgun", magSize: 6, fireMode: "pump", fireDelay: 0.78, reloadTime: 0.42,
      mag: 6, reserve: 30, reload: 0.42, interval: 0.78, range: 44,
      damage: 18, headMult: 1.35, dropStart: 14, minDamage: 0.34, falloff: "pellet",
      spread: 0.061, pellets: 9, bodyRadius: 0.78, headRadius: 0.36,
      recoil: 0.60, maxRecoil: 0.98, climb: 0.058, sideKick: 0.034,
      recenter: 0.25, rampMax: 1.0, yawWeave: 0.3,
      shake: 0.74, heat: 64, knock: 2.45, flash: 0.70,
      sfx: "shoot_shotgun", tracer: 0.014, shellReload: true, pump: true,
      auto: false,
      real: { len: 0.978, ref: "Remington 870, 18.5in barrel. 38.5in OAL (thegunzone)" },
      hold: { heavy: 0.38, support: 0.28, stance: "long" },
      optic: "iron",
      v0: 400, dragK: 2.40,   // 12ga 00 buck: 1300 fps = 396 m/s (Federal). Round balls shed velocity brutally.
      settle: 0.24,
    },
    {
      id: "carbine", key: "carbine", holdClass: "long", label: "M4 CARBINE", short: "556", slot: "rifle",
      appearanceFactory: "carbine", magSize: 30, fireMode: "auto", fireDelay: 0.084, reloadTime: 1.45,
      mag: 30, reserve: 120, reload: 1.45, interval: 0.084, range: 118,
      damage: 28, headMult: 2.25, dropStart: 72, minDamage: 0.62, falloff: "rifle",
      spread: 0.0072, bodyRadius: 0.61, headRadius: 0.32,
      recoil: 0.115, maxRecoil: 0.68, climb: 0.013, sideKick: 0.024,
      recenter: 0.18, rampMax: 1.8, yawWeave: 1.0,
      shake: 0.20, heat: 39, knock: 1.08, flash: 0.42,
      sfx: "shoot_carbine", tracer: 0.012, auto: true,
      real: { len: 0.838, ref: "Colt M4, stock extended. 33in/838mm OAL (Wikipedia)" },
      hold: { heavy: 0.26, support: 0.27, stance: "long" },
      optic: "dot",
      v0: 905, dragK: 0.57,   // 5.56 M855 from a 14.5in M4: 2970 fps = 905 m/s (TM 9-1005-319). dragK solved from the published 300m retained ~750 m/s.
      settle: 0.09, spray: [0, 0, 0.06, 0.14, 0.24, 0.30, 0.24, 0.10, -0.08, -0.22, -0.30, -0.24, -0.10, 0.08, 0.22],
    },
    {
      id: "smg", key: "smg", holdClass: "long", label: "COMPACT SMG", short: "SMG", slot: "auto",
      appearanceFactory: "smg", magSize: 32, fireMode: "auto", fireDelay: 0.064, reloadTime: 1.25,
      mag: 32, reserve: 128, reload: 1.25, interval: 0.064, range: 72,
      damage: 21, headMult: 2.05, dropStart: 36, minDamage: 0.50, falloff: "smg",
      spread: 0.0105, bodyRadius: 0.63, headRadius: 0.33,
      recoil: 0.085, maxRecoil: 0.74, climb: 0.010, sideKick: 0.034,
      recenter: 0.15, rampMax: 1.8, yawWeave: 1.4,
      shake: 0.17, heat: 34, knock: 0.90, flash: 0.36,
      sfx: "shoot_smg", tracer: 0.010, auto: true,
      real: { len: 0.680, ref: "H&K MP5A2, fixed stock. 680mm OAL (Wikipedia)" },
      hold: { heavy: 0.20, support: 0.19, stance: "compact" },
      optic: "dot",
      v0: 400, dragK: 0.60,   // 9x19 from the MP5's 225mm barrel: ~400 m/s (H&K data sheet)
      settle: 0.06, spray: [0, 0.10, -0.12, 0.16, -0.18, 0.20, -0.22, 0.18, -0.14, 0.22, -0.20, 0.16, -0.18, 0.14, -0.10],
    },
    {
      id: "revolver", key: "revolver", holdClass: "handgun", label: ".357 MAGNUM", short: "357", slot: "pistol",
      appearanceFactory: "revolver", magSize: 6, fireMode: "semi", fireDelay: 0.5, reloadTime: 1.6,   // own silhouette: cylinder + hammer + underlug (was sharing the 9mm's)
      mag: 6, reserve: 36, reload: 1.6, interval: 0.5, range: 92,
      damage: 64, headMult: 2.8, dropStart: 50, minDamage: 0.66, falloff: "flat",
      spread: 0.004, bodyRadius: 0.62, headRadius: 0.33,
      recoil: 0.42, maxRecoil: 0.8, climb: 0.05, sideKick: 0.02,
      recenter: 0.14, rampMax: 1.5, yawWeave: 0.4,
      shake: 0.5, heat: 52, knock: 2.4, flash: 0.5,
      sfx: "shoot_deagle", tracer: 0.02, auto: false,   // big-bore voice (real .45 recording)
      real: { len: 0.292, ref: "Colt Python, 6in barrel. 11.5in OAL (colt.com/Wikipedia)" },
      hold: { heavy: 0.24, support: 0, stance: "pistol" },
      optic: "iron",
      v0: 442, dragK: 0.55,   // .357 Magnum 158gr from a 6in Python: 1450 fps = 442 m/s (Remington)
      settle: 0.16,
    },
    {
      id: "deagle", key: "deagle", holdClass: "handgun", label: ".50 DESERT EAGLE", short: "50AE", slot: "pistol",
      appearanceFactory: "deagle", magSize: 7, fireMode: "semi", fireDelay: 0.4, reloadTime: 1.35,   // own silhouette: massive slab slide + .50 bore (was sharing the 9mm's)
      mag: 7, reserve: 49, reload: 1.35, interval: 0.4, range: 90,
      damage: 75, headMult: 2.7, dropStart: 48, minDamage: 0.64, falloff: "flat",
      spread: 0.0045, bodyRadius: 0.62, headRadius: 0.33,
      recoil: 0.5, maxRecoil: 0.86, climb: 0.058, sideKick: 0.026,
      recenter: 0.15, rampMax: 1.5, yawWeave: 0.4,
      shake: 0.56, heat: 56, knock: 2.7, flash: 0.56,
      sfx: "shoot_deagle", tracer: 0.022, auto: false,  // big-bore voice (real .45 recording)
      real: { len: 0.273, ref: "Desert Eagle Mk XIX, 6in barrel. 10.75in OAL (magnumresearch)" },
      hold: { heavy: 0.34, support: 0, stance: "pistol" },
      optic: "iron",
      v0: 472, dragK: 0.55,   // .50 AE 300gr: 1550 fps = 472 m/s (Magnum Research)
      settle: 0.19,
    },
    {
      // The status rifle: out-damages the carbine per round but handles LAZY —
      // slow to bring up (equip), slow to feed (reload), and run-and-gun throws
      // shots wide (moveSpread). Plant your feet and it earns its price tag.
      id: "ak47", key: "ak47", holdClass: "long", label: "AK-47", short: "762", slot: "rifle",
      appearanceFactory: "ak47", magSize: 30, fireMode: "auto", fireDelay: 0.097, reloadTime: 1.8,
      mag: 30, reserve: 120, reload: 1.8, interval: 0.097, range: 112,
      damage: 34, headMult: 2.3, dropStart: 64, minDamage: 0.6, falloff: "rifle",
      spread: 0.011, moveSpread: 2.3, bodyRadius: 0.61, headRadius: 0.32,
      recoil: 0.17, maxRecoil: 0.82, climb: 0.02, sideKick: 0.03,
      recenter: 0.2, rampMax: 1.9, yawWeave: 1.1,
      shake: 0.28, heat: 46, knock: 1.4, flash: 0.5, equip: 0.5,
      sfx: "shoot_ak47", tracer: 0.013, auto: true,   // dedicated layered voice (audio.js) owns the pitch/weight
      real: { len: 0.880, ref: "AK-47, fixed stock. 880mm OAL (Wikipedia)" },
      hold: { heavy: 0.54, support: 0.31, stance: "long" },
      optic: "iron",
      v0: 715, dragK: 0.62,   // 7.62x39 M43: 715 m/s (AK-47 spec, Wikipedia)
      settle: 0.13, spray: [0, 0.05, 0.18, 0.34, 0.48, 0.55, 0.42, 0.10, -0.28, -0.52, -0.60, -0.45, -0.15, 0.20, 0.45],
    },
    {
      id: "uzi", key: "uzi", holdClass: "handgun", label: "MICRO UZI", short: "UZI", slot: "auto",
      appearanceFactory: "uzi", magSize: 25, fireMode: "auto", fireDelay: 0.052, reloadTime: 1.15,   // own silhouette: mag-in-grip stub + wire stock (was sharing the MP5's)
      mag: 25, reserve: 125, reload: 1.15, interval: 0.052, range: 56,
      damage: 16, headMult: 1.9, dropStart: 26, minDamage: 0.45, falloff: "smg",
      spread: 0.016, bodyRadius: 0.63, headRadius: 0.33,
      recoil: 0.075, maxRecoil: 0.78, climb: 0.009, sideKick: 0.044,
      recenter: 0.15, rampMax: 1.8, yawWeave: 1.5,
      shake: 0.15, heat: 30, knock: 0.7, flash: 0.3,
      sfx: "shoot_smg", tracer: 0.009, auto: true,
      real: { len: 0.267, ref: "IMI Micro Uzi, stock folded. 267mm OAL (dockeryarmory)" },
      hold: { heavy: 0.12, support: 0.10, stance: "compact" },
      optic: "iron",
      v0: 350, dragK: 0.62,   // 9x19 from the Micro Uzi's 134mm barrel: ~350 m/s (IMI)
      settle: 0.05, spray: [0, 0.22, -0.26, 0.30, -0.34, 0.28, -0.30, 0.36, -0.24, 0.32, -0.36, 0.26, -0.28, 0.34, -0.30],
    },
    {
      id: "sniper", key: "sniper", holdClass: "long", label: "BOLT SNIPER", short: "SNIP", slot: "rifle",
      appearanceFactory: "sniper", magSize: 5, fireMode: "bolt", fireDelay: 1.25, reloadTime: 2.0,   // own silhouette: scope + bolt + long barrel (was sharing the M4's)
      mag: 5, reserve: 25, reload: 2.0, interval: 1.25, range: 240,
      damage: 130, headMult: 3.0, dropStart: 180, minDamage: 0.85, falloff: "sniper",
      spread: 0.0015, bodyRadius: 0.6, headRadius: 0.34,
      recoil: 0.6, maxRecoil: 0.95, climb: 0.07, sideKick: 0.01,
      recenter: 0.3, rampMax: 1.0, yawWeave: 0.15,
      shake: 0.66, heat: 70, knock: 3.0, flash: 0.6,
      sfx: "shoot_sniper", tracer: 0.02, auto: false,   // dedicated long-boom voice (Mosin recording)
      real: { len: 1.092, ref: "M24 SWS (Rem 700). 43in/1092mm OAL (Wikipedia)" },
      hold: { heavy: 0.6, support: 0.36, stance: "long" }, // long heavy barrel, support hand well forward
      optic: "m3a",
      v0: 786, dragK: 0.44,   // 7.62x51 M118LR 175gr from a 24in M24: 2580 fps = 786 m/s (US Army). dragK solved from the published 300m retained ~660 m/s.
      settle: 0.34,
    },
    {
      id: "lmg", key: "lmg", holdClass: "long", label: "M249 LMG", short: "LMG", slot: "auto",
      appearanceFactory: "lmg", magSize: 100, fireMode: "auto", fireDelay: 0.075, reloadTime: 3.2,   // own silhouette: ammo box + bipod + feed cover (was sharing the M4's)
      mag: 100, reserve: 200, reload: 3.2, interval: 0.075, range: 120,
      damage: 27, headMult: 2.0, dropStart: 60, minDamage: 0.58, falloff: "rifle",
      spread: 0.014, bodyRadius: 0.62, headRadius: 0.32,
      recoil: 0.16, maxRecoil: 0.88, climb: 0.018, sideKick: 0.034,
      recenter: 0.22, rampMax: 2.0, yawWeave: 1.0,
      shake: 0.3, heat: 50, knock: 1.3, flash: 0.55,
      sfx: "shoot_lmg", tracer: 0.014, auto: true,      // dedicated belt-fed voice
      // The legs in the model are hardware, not decoration: prone or braced
      // they carry the gun, and the body rests it on them.
      bipod: true,
      real: { len: 1.035, ref: "FN M249 SAW, std barrel. 40.75in OAL (fnamerica.com)" },
      hold: { heavy: 1.0, support: 0.46, stance: "heavy" }, // 7.5 kg belt-fed — the heaviest carry in the game
      optic: "mgo",
      v0: 915, dragK: 0.57,   // 5.56 M855 from the M249's 465mm barrel: 915 m/s (FN America)
      settle: 0.15, spray: [0, 0.08, 0.20, 0.36, 0.46, 0.44, 0.30, 0.06, -0.22, -0.40, -0.48, -0.42, -0.24, 0.02, 0.26],
    },
    {
      id: "bazooka", key: "bazooka", holdClass: "long", label: "RPG / ROCKET LAUNCHER", short: "RPG", slot: "long",
      appearanceFactory: "bazooka", magSize: 1, fireMode: "single", fireDelay: 1.4, reloadTime: 1.4,
      mag: 1, reserve: 4, reload: 1.4, interval: 1.4, range: 200,
      damage: 1, headMult: 1.0, dropStart: 200, minDamage: 1.0, falloff: "flat",
      spread: 0.004, bodyRadius: 0.62, headRadius: 0.33,
      recoil: 0.9, maxRecoil: 1.0, climb: 0.08, sideKick: 0.02,
      recenter: 0.4, rampMax: 1.0, yawWeave: 0, noRecoil: true,
      shake: 1.1, heat: 70, knock: 3.0, flash: 0.9,
      // LAUNCH sound is a deep tube THUMP, not the boom: the fire sfx used to
      // be the same "explosion" sample crashfx plays at impact, so the ear got
      // the boom at t=0 and the eye got it ~0.3s later — that gap read as lag
      // (owner: "takes too long from after i shoot"). The boom now happens
      // exactly once, where the rocket lands (crashfx owns it).
      sfx: "shoot_shotgun", sfxPitch: 0.62, sfxVol: 1.25, tracer: 0.03, auto: false,
      explosive: true, blastPower: 1.9, blastRadius: 13,
      // X cycles the loaded guidance package while this weapon is shouldered.
      // Both consume the same physical rocket inventory; only the seeker and
      // flight tuning differ, so inventory code does not need a parallel gun.
      ammoTypes: [
        { id: "standard", label: "HE-GUIDED", homing: true, lockRange: 250, lockConeDeg: 20, turnRate: 2.35, speed: 95 },
        { id: "homing", label: "HOMING", homing: true, lockRange: 260, lockConeDeg: 18, turnRate: 2.6, speed: 82 },
      ],
      // REAL PROJECTILE FLIGHT (b): muzzle velocity (m/s) and gravity (m/s^2)
      // for the visible travel arc fpsmode.js now flies the rocket along
      // instead of resolving impact the instant the trigger is pulled.
      // OWNER RE-TUNE (2026-07-27, "takes too long from after i shoot"):
      // fpsmode's WEAPON_ROCKET_PACE_V2 multiplies every rocket speed here by
      // 1.2 (95 → 114 u/s effective, still far under a real RPG-7's ~295 m/s
      // sustained) and repays the soft-launch ramp with a sustainer burst, so
      // a 30u shot lands in ~0.28s guided / ~0.26s ballistic instead of the
      // old ~0.64s guided. CBZ.weaponLatencyAudit() prints the live budget.
      // projGravity stays a mild arc (real RPGs are near-flat over city
      // ranges, but zero gravity read as "still hitscan" in testing).
      projSpeed: 95, projGravity: 6,
      // real.len is the LOADED length: 950mm launcher (Wikipedia) plus the
      // PG-7 warhead riding ahead of the bell — the model draws the rocket
      // loaded, so the researched length must include it too (~1.35m).
      real: { len: 1.35, ref: "RPG-7 950mm + loaded PG-7 warhead ≈ 1.35m (weaponsystems.net)" },
      // The tube rides the SHOULDER, so the support hand stays close to the
      // body: heavy, but with almost none of the LMG's forward reach.
      hold: { heavy: 0.8, support: 0.10, stance: "shoulder" },
      // the PGO-7 the model carries on its left bracket IS the sight you
      // shoot an RPG-7 through (systems/sights.js puts the eye at its cup)
      optic: "pgo7",
    },
    {
      id: "taser", key: "taser", holdClass: "handgun", label: "X26 TASER", short: "TASER", slot: "utility",
      appearanceFactory: "taser", magSize: 2, fireMode: "stun", fireDelay: 0.92, reloadTime: 1.05,
      mag: 2, reserve: 10, reload: 1.05, interval: 0.92, range: 22,
      damage: 10, headMult: 1.0, dropStart: 18, minDamage: 0.85, falloff: "flat",
      spread: 0.010, bodyRadius: 0.80, headRadius: 0.36,
      recoil: 0.05, maxRecoil: 0.22, climb: 0.004, sideKick: 0.006,
      recenter: 0.12, rampMax: 1.0, yawWeave: 0.2,
      shake: 0.12, heat: 14, knock: 0.40, flash: 0.22,
      sfx: "shoot_taser", tracer: 0.006, auto: false, nonlethal: true,
      real: { len: 0.185, ref: "Taser X26 with cartridge. 7.3in OAL (X26E spec sheet)" },
      hold: { heavy: 0.04, support: 0, stance: "pistol" },
      optic: "iron",                 // the X26's fixed notch + blade (appearances/taser.js)
    },
    {
      /* SHANK — the first MELEE weapon in this table, and the reason `melee`
         exists as a field.

         Prison Escape is a mode about shivs, and the shiv was a number. It
         lived at systems/combat.js's `11 + (hasItem("Shiv") ? 9 : 0)`: having
         one IN THE BAG made your BARE FIST hit for nine more, and the wound it
         opened was `melee:"blunt"` — a bruise. You could not hold it, draw it,
         see it, drop it or stab with it, and `buildActorWeapon("Shiv")` fell
         through NAME_TO_ID and handed back a 9 mm pistol.

         Registering it HERE — rather than inventing a prison-local blade — is
         what makes it physical for free, because every one of those consumers
         is already keyed off this row: actorweapons builds the hand model,
         holsterprops stows it in the waistband, prisondrops throws it on the
         floor with real mass, itemicons PHOTOGRAPHS it for the bag icon, and
         fpsmode gives it a first-person viewmodel. One row, six systems.

         `melee: true` is the only new behaviour, and it means exactly one
         thing: this weapon does not fire. fpsmode's shoot() diverts to the
         stab before it touches a magazine, so every ammo/reload/recoil/tracer
         field below would be dead weight — the ones that remain are the ones
         a melee weapon genuinely has. `range` is the REACH (fists are 1.9;
         a held blade buys ~20 cm) and `interval` is the time between thrusts:
         fast, because that is a shank's whole character — you do not wind up
         with one, you put it in someone four times before they answer.

         slot "utility" is deliberate reuse, not laziness: it is the taser's
         slot, and it already means "small, one-handed, rides the hip, poses
         like a pistol" in setReadyPose / holsterprops / buildActorWeapon's
         scale. That is a shank's carry exactly. A new slot value would have
         meant auditing every `slot ===` branch in the tree for no gain. */
      id: "shank", key: "shank", holdClass: "melee", label: "PRISON SHANK", short: "SHANK", slot: "utility",
      appearanceFactory: "shank", melee: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.42, range: 2.12,
      damage: 26, headMult: 1.9, dropStart: 2.12, minDamage: 1.0, falloff: "flat",
      spread: 0, bodyRadius: 0.70, headRadius: 0.34,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0,
      recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.30, heat: 9, knock: 0.55, flash: 0,
      sfx: "punch", tracer: 0, auto: false,
      // What the blade does that a fist cannot: it OPENS people. Consumed by
      // systems/combat.js's stab (wounds.js draws the `blade` kind, gore.js's
      // "stabbed" cause throws the arterial arcs) — both of which have existed
      // in this engine for months with nothing in the prison able to reach them.
      bleed: 0.55, woundKind: "blade",
      // No factory spec sheet for contraband: a ground-stock shiv with a
      // wrapped grip runs 20-30cm end to end; 0.26 sits mid-band.
      real: { len: 0.26, ref: "improvised stock shiv, blade + wrapped grip ≈ 26cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" },
      optic: "none",
    },
    {
      id: "bat", key: "bat", holdClass: "melee", label: "BASEBALL BAT", short: "BAT", slot: "utility",
      appearanceFactory: "bat", melee: true, nonGun: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.52, range: 2.45, damage: 28, headMult: 1.6,
      dropStart: 2.45, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.72, headRadius: 0.36,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.38, heat: 6, knock: 1.4, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0, woundKind: "blunt",
      real: { len: 0.84, ref: "standard ash baseball bat ≈ 84cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "knife", key: "knife", holdClass: "melee", label: "COMBAT KNIFE", short: "KNIFE", slot: "utility",
      appearanceFactory: "knife", melee: true, nonGun: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.38, range: 2.15, damage: 40, headMult: 1.9,
      dropStart: 2.15, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.70, headRadius: 0.34,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.28, heat: 9, knock: 0.55, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0.65, woundKind: "blade",
      real: { len: 0.30, ref: "combat knife ≈ 30cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "machete", key: "machete", holdClass: "melee", label: "MACHETE", short: "MACHETE", slot: "utility",
      appearanceFactory: "machete", melee: true, nonGun: true, sever: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.48, range: 2.55, damage: 52, headMult: 2.0,
      dropStart: 2.55, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.74, headRadius: 0.36,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.42, heat: 12, knock: 0.9, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0.85, woundKind: "blade",
      real: { len: 0.58, ref: "bush machete ≈ 58cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "sword", key: "sword", holdClass: "melee", label: "LONGSWORD", short: "SWORD", slot: "utility",
      appearanceFactory: "sword", melee: true, nonGun: true, sever: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.52, range: 2.85, damage: 64, headMult: 2.2,
      dropStart: 2.85, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.78, headRadius: 0.38,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.46, heat: 14, knock: 1.05, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0.95, woundKind: "blade",
      real: { len: 0.96, ref: "steel longsword ≈ 96cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "katana", key: "katana", holdClass: "melee", label: "KATANA", short: "KATANA", slot: "utility",
      appearanceFactory: "katana", melee: true, nonGun: true, sever: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.44, range: 2.95, damage: 68, headMult: 2.4,
      dropStart: 2.95, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.78, headRadius: 0.38,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.44, heat: 14, knock: 0.95, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 1.0, woundKind: "blade",
      real: { len: 1.02, ref: "Japanese katana ≈ 102cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "hatchet", key: "hatchet", holdClass: "melee", label: "HATCHET", short: "HATCHET", slot: "utility",
      appearanceFactory: "hatchet", melee: true, nonGun: true, sever: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.48, range: 2.35, damage: 44, headMult: 1.9,
      dropStart: 2.35, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.72, headRadius: 0.36,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.38, heat: 10, knock: 1.0, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0.75, woundKind: "blade",
      real: { len: 0.40, ref: "camp hatchet ≈ 40cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "pickaxe", key: "pickaxe", holdClass: "melee", label: "PICKAXE", short: "PICK", slot: "utility",
      appearanceFactory: "pickaxe", melee: true, nonGun: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.58, range: 2.55, damage: 38, headMult: 1.8,
      dropStart: 2.55, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.74, headRadius: 0.36,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.42, heat: 10, knock: 1.25, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0.55, woundKind: "blade",
      real: { len: 0.82, ref: "steel pickaxe ≈ 82cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "crowbar", key: "crowbar", holdClass: "melee", label: "CROWBAR", short: "CROWBAR", slot: "utility",
      appearanceFactory: "crowbar", melee: true, nonGun: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.48, range: 2.35, damage: 28, headMult: 1.6,
      dropStart: 2.35, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.70, headRadius: 0.35,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.34, heat: 7, knock: 1.2, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0.15, woundKind: "blunt",
      real: { len: 0.60, ref: "forged steel crowbar ≈ 60cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      id: "baton", key: "baton", holdClass: "melee", label: "BATON", short: "BATON", slot: "utility",
      appearanceFactory: "baton", melee: true, nonGun: true,
      mag: 0, reserve: 0, reload: 0, interval: 0.44, range: 2.30, damage: 22, headMult: 1.5,
      dropStart: 2.30, minDamage: 1.0, falloff: "flat", spread: 0, bodyRadius: 0.70, headRadius: 0.35,
      recoil: 0, maxRecoil: 0, climb: 0, sideKick: 0, recenter: 0, rampMax: 1.0, yawWeave: 0,
      shake: 0.30, heat: 5, knock: 1.15, flash: 0, sfx: "punch", tracer: 0, auto: false,
      bleed: 0, woundKind: "blunt",
      real: { len: 0.58, ref: "police nightstick baton ≈ 58cm" },
      hold: { heavy: 0, support: 0, stance: "pistol" }, optic: "none",
    },
    {
      // GRENADE LAUNCHER (owner ask): the RPG's beautiful explosion, less
      // reloading. It is a pure REUSE weapon: `explosive: true` routes it
      // through fpsmode's existing rocket branch — SAME blastPower/blastRadius
      // as the bazooka, so cityExplosion runs the byte-identical FX chain (no
      // new composer, no new FX). What is authored here is only the launcher's
      // own character: a 6-round drum (reload a fifth as often as the RPG's
      // single tube), a slower lofted round (projSpeed 50 / heavy projGravity
      // arc — a lobbed 40mm, not a flat rocket), and NO guidance: dumbfire
      // gates it out of lockon.js's missile platform, homing:false keeps
      // pull-time acquisition off, and the explicit ammoTypes row stops
      // rocketAmmoSpec's DEFAULT_ROCKET_SPEC (homing:true) from adopting it.
      // projPlain strips the shared projectile mesh's exhaust flame + fins for
      // this weapon's flights — a launched shell, not a burning rocket.
      id: "glauncher", key: "glauncher", holdClass: "long", label: "GRENADE LAUNCHER", short: "40MM", slot: "long",
      appearanceFactory: "glauncher",
      mag: 6, reserve: 18, reload: 2.3, interval: 0.72, range: 200,
      damage: 1, headMult: 1.0, dropStart: 200, minDamage: 1.0, falloff: "flat",
      spread: 0.006, bodyRadius: 0.62, headRadius: 0.33,
      recoil: 0.5, maxRecoil: 0.9, climb: 0.045, sideKick: 0.02,
      recenter: 0.2, rampMax: 1.0, yawWeave: 0.2,
      shake: 0.6, heat: 70, knock: 2.2, flash: 0.5,
      sfx: "shoot_shotgun", sfxPitch: 0.72, sfxVol: 1.1, tracer: 0.02, auto: false,
      explosive: true, blastPower: 1.9, blastRadius: 13,
      // authored 42 → ~50 u/s effective under fpsmode's PACE_SPEED_MUL (1.2):
      // 30m in ~0.6s with a real visible loft — the hang IS this weapon's
      // identity next to the flat fast rocket.
      dumbfire: true, projPlain: true,
      ammoTypes: [{ id: "standard", label: "40MM HE", homing: false, speed: 42 }],
      projSpeed: 42, projGravity: 24,
      real: { len: 0.778, ref: "Milkor MGL/M32, stock extended. 778mm OAL (Wikipedia)" },
      hold: { heavy: 0.58, support: 0.29, stance: "long" },
      optic: "iron",
    },
    // City shops only. Append new rows so existing weapon indexes in saves,
    // loadouts and network messages retain their old meanings.
    {
      id: "kestrel", key: "kestrel", cityOnly: true, holdClass: "handgun", label: "KESTREL 9", short: "K9", slot: "pistol",
      appearanceFactory: "kestrel", magSize: 18, fireMode: "semi", fireDelay: 0.128, reloadTime: 0.98,
      mag: 18, reserve: 72, reload: 0.98, interval: 0.128, range: 70,
      damage: 33, headMult: 2.6, dropStart: 35, minDamage: 0.55, falloff: "flat",
      spread: 0.0062, bodyRadius: 0.62, headRadius: 0.33,
      recoil: 0.24, maxRecoil: 0.64, climb: 0.026, sideKick: 0.018,
      recenter: 0.105, rampMax: 1.55, yawWeave: 0.50,
      shake: 0.24, heat: 42, knock: 1.24, flash: 0.37,
      sfx: "shoot_pistol", sfxPitch: 1.12, tracer: 0.017, auto: false,
      real: { len: 0.184, ref: "Kestrel 9, original compact frame" },
      hold: { heavy: 0.07, support: 0, stance: "pistol" },
      optic: "iron", v0: 340, dragK: 0.60, settle: 0.055,
    },
    {
      id: "tempest", key: "tempest", cityOnly: true, holdClass: "long", label: "TEMPEST CARBINE", short: "TMP", slot: "rifle",
      appearanceFactory: "tempest", magSize: 30, fireMode: "auto", fireDelay: 0.072, reloadTime: 1.38,
      mag: 30, reserve: 120, reload: 1.38, interval: 0.072, range: 106,
      damage: 25, headMult: 2.25, dropStart: 57, minDamage: 0.58, falloff: "rifle",
      spread: 0.008, bodyRadius: 0.61, headRadius: 0.32,
      recoil: 0.13, maxRecoil: 0.76, climb: 0.015, sideKick: 0.025,
      recenter: 0.15, rampMax: 2.02, yawWeave: 1.12,
      shake: 0.22, heat: 43, knock: 1.02, flash: 0.49,
      sfx: "shoot_carbine", sfxPitch: 1.09, tracer: 0.012, auto: true,
      real: { len: 0.708, ref: "Tempest, original compact carbine with stock extended" },
      hold: { heavy: 0.22, support: 0.25, stance: "long" },
      optic: "iron", v0: 805, dragK: 0.57, settle: 0.085,
      spray: [0, 0.04, 0.09, 0.20, 0.34, 0.31, 0.16, -0.04, -0.17, -0.34, -0.25, -0.14, 0.09, 0.26],
    },
    {
      id: "ranger", key: "ranger", cityOnly: true, holdClass: "long", label: "RANGER DMR", short: "DMR", slot: "rifle",
      appearanceFactory: "ranger", magSize: 20, fireMode: "semi", fireDelay: 0.285, reloadTime: 1.78,
      mag: 20, reserve: 60, reload: 1.78, interval: 0.285, range: 205,
      damage: 62, headMult: 2.45, dropStart: 135, minDamage: 0.74, falloff: "sniper",
      spread: 0.0024, bodyRadius: 0.60, headRadius: 0.33,
      recoil: 0.36, maxRecoil: 0.85, climb: 0.035, sideKick: 0.014,
      recenter: 0.245, rampMax: 1.35, yawWeave: 0.24,
      shake: 0.41, heat: 56, knock: 2.12, flash: 0.52,
      sfx: "shoot_ranger", sfxPitch: 1.18, sfxVol: 0.83, tracer: 0.016, auto: false,
      real: { len: 1.026, ref: "Ranger, original semi-automatic marksman rifle" },
      hold: { heavy: 0.45, support: 0.34, stance: "long" },
      optic: "acog", v0: 786, dragK: 0.44, settle: 0.205,
    },
  ];

  /* ============================================================ OPTICS
     ONE SIGHT MODEL, PARAMETERISED — not five sights.

     WHAT WAS THERE. systems/lockon.js asked one question, `w.key === "sniper"
     || w.scoped === true`, and answered it with a hard-coded FOV of 16 and a
     hard-coded DOM tube. Every other gun in the game — a Glock, an MP5, an
     M249 — got the identical ADS_FOV_DROP of 25 degrees off the hip lens, with
     no optic in front of the eye at all. So "aiming" meant the same thing on
     all fourteen weapons, and the sniper's scope was the only one that was a
     different verb.

     WHAT A ROW IS. `mag` is the TRUE optical magnification of the sight that is
     actually bolted to that weapon in the real world (sourced per row). The ADS
     field of view is derived from it with the TANGENT law, never by dividing:

         fovAds = 2 * atan( tan(fovHip / 2) / mag )

     That correction matters and it was already wrong: lockon.js's comment said
     "hip 75 -> ~4.7x true optical zoom" for its FOV of 16, which is 75/16. The
     honest magnification of a 16-degree lens seen from a 75-degree one is
     tan(37.5)/tan(8) = 5.46x. A linear ratio is not a zoom.

     `mag: 1` optics (irons, and a reflex sight, which really is 1x — an
     Aimpoint does not magnify anything) get no optical zoom at all. What they
     get is `lean`: a small fixed FOV narrowing that stands for the shooter
     bringing the weapon up and putting their eye behind it. That is a VIEWPORT
     convention, not physics, and it is labelled as one so nobody later "fixes"
     it into a fake magnification.

     `ads` is seconds from hip to sighted — a pistol comes up fast, a 7 kg
     belt-fed gun with a magnified optic does not. `swayMul` scales the body's
     own hold wobble (systems/fpsmode.js SWAY_STANCE, in real milliradians): a
     pistol at arm's length is worse than the same body behind a shouldered
     rifle. The wobble is NOT multiplied by `mag` — through a 10x optic a
     4-mrad hold already LOOKS ten times bigger, because that is what an optic
     does. Multiplying it again would be counting the magnification twice.

     `tube` marks a magnified optic. systems/sights.js draws every sight
     picture on the gun itself: the eye at the ocular and the magnified world
     in the glass for a tube, a reticle at infinity on the glass for a dot,
     and the gun's own rear notch and front post for irons. */
  CBZ.WEAPON_OPTICS = {
    // no sight at all: a taser, a shank. Aiming does nothing optical.
    none: { id: "none", label: "", mag: 1, lean: 0, ads: 0.14, swayMul: 1.0, tube: false, dot: false },
    // irons. `lean` 12 deg: enough that shouldering the weapon reads on screen,
    // far short of the 25 deg every gun used to get.
    iron: { id: "iron", label: "IRON", mag: 1, lean: 12, ads: 0.20, swayMul: 1.15, tube: false, dot: false },
    // a reflex/red-dot sight. Aimpoint CompM4, Trijicon MRO, EOTech EXPS3 are
    // all 1x — the dot is projected at infinity, there is no magnification.
    // `lean` is a touch deeper than irons because the head comes further up
    // behind a mounted sight, and the dot itself is the accuracy gain.
    dot: { id: "dot", label: "RED DOT", mag: 1, lean: 17, ads: 0.24, swayMul: 1.0, tube: false, dot: true },
    // Trijicon M145 Machine Gun Optic — the 3.4x24 sight the US Army issues ON
    // the M249. Not a made-up "4x for LMGs".
    mgo: { id: "mgo", label: "3.4x MGO", mag: 3.4, ads: 0.44, swayMul: 0.95, tube: true, dot: false, ticksMil: 1 },
    // Ranger's issued 4× optic shares the gunsmith chevron.
    acog: { id: "acog", label: "4x ACOG", reticle: "chevron", mag: 4.0, ads: 0.40, swayMul: 0.95, tube: true, dot: false, ticksMil: 1 },
    // Leupold Ultra M3A 10x42 — the optic actually issued on the M24 SWS this
    // weapon row already cites for its length. The brief said "8x"; the real
    // sight on the real rifle is 10x and costs nothing to be honest about.
    m3a: { id: "m3a", label: "10x M3A", mag: 10.0, ads: 0.55, swayMul: 0.9, tube: true, dot: false, ticksMil: 1 },
    // PGO-7, the 2.7x optical sight issued on the RPG-7, on its left bracket.
    pgo7: { id: "pgo7", label: "2.7x PGO-7", mag: 2.7, ads: 0.50, swayMul: 1.05, tube: true, dot: false, ticksMil: 1 },
  };
  // the optic row for a weapon record (or a weapon id). Never null: an
  // un-tagged weapon reads as irons, which is what an un-tagged gun has.
  CBZ.weaponOptic = function (w) {
    if (typeof w === "string") w = weaponById(w);
    const t = CBZ.WEAPON_OPTICS;
    if (!w) return t.iron;
    return t[w.optic] || t.iron;
  };
  /* THE ADS FIELD OF VIEW FOR A WEAPON, in degrees, off whatever hip lens the
     caller is running. ONE owner of this arithmetic: fpsmode's FOV block,
     lockon's tube and the warlord's shoulder camera all call this rather than
     each carrying its own drop. */
  CBZ.weaponAdsFov = function (w, hipFov) {
    const o = CBZ.weaponOptic(w);
    const hip = hipFov > 1 ? hipFov : 75;
    /* A MAGNIFIED OPTIC NO LONGER ZOOMS THE WHOLE SCREEN. The magnification
       lives in the glass now (systems/sights.js renders the ocular through a
       second camera at the optic's own power), so the world AROUND the scope
       stays 1x, the way it does to a shooter. The main lens only leans in. */
    if (o.mag > 1.02) return Math.max(20, hip - (o.lean || 22));
    return Math.max(20, hip - (o.lean || 0));
  };
  // the look-sensitivity multiplier that keeps a mouse flick covering the same
  // WORLD angle at any magnification: the tangent ratio, not the FOV ratio.
  CBZ.weaponAdsSensMul = function (w, hipFov) {
    const hip = hipFov > 1 ? hipFov : 75;
    const fov = CBZ.weaponAdsFov(w, hip);
    return Math.tan(fov * Math.PI / 360) / Math.tan(hip * Math.PI / 360);
  };

  // ---- SHARED DAMAGE-FALLOFF EVALUATOR (e) ----------------------------------
  // ONE function every shooter (fpsmode.js gunHit/cityGunHit; usable by any
  // future caller, e.g. NPC weapons) calls instead of rolling its own ramp.
  // Returns a 0..1 multiplier on base damage for a hit at `dist`. Curve shape
  // comes from w.falloff (defaults to "flat" = the original linear ramp, so
  // any weapon without an explicit tag is byte-identical to before this pass).
  function falloffMul(w, dist) {
    const start = w.dropStart != null ? w.dropStart : w.range;
    const range = Math.max(1, w.range || start || 1);
    const floor = w.minDamage != null ? w.minDamage : 0.5;
    if (dist <= start) return 1;
    const span = Math.max(1, range - start);
    const t = Math.min(1, (dist - start) / span);   // 0 at dropStart .. 1 at max range
    const shape = w.falloff || "flat";
    let k;
    switch (shape) {
      case "pellet":   // shotgun: the pattern has already spread thin — decays
        // fast (cubic ease, not a straight line) so a pellet blast loses most
        // authority quickly past its short dropStart, while still easing OUT
        // of 1.0 at t=0 (not an instant cliff) so a hair past dropStart isn't
        // a damage discontinuity.
        k = 1 - (1 - Math.pow(1 - t, 3));
        break;
      case "sniper":   // a heavy slow round barely sheds energy across its
        // listed range — high exponent biases the curve to stay near 1.0
        // until late t, only easing toward the (high) floor near max range.
        k = 1 - Math.pow(t, 1.6) * (1 - floor);
        break;
      case "smg":      // steep close-range-favoured drop-off — quadratic-plus,
        // an SMG falls apart fast once past its short effective range.
        k = 1 - Math.pow(t, 0.85) * (1 - floor);
        break;
      case "rifle":    // moderate/balanced — gentle quadratic between flat and smg.
        k = 1 - Math.pow(t, 1.3) * (1 - floor);
        break;
      case "flat":
      default:         // the original straight linear ramp (unchanged feel).
        k = 1 - t * (1 - floor);
        break;
    }
    return Math.max(floor, Math.min(1, k));
  }
  CBZ.weaponFalloffMul = falloffMul;

  // NPC tracer spread — per weapon-SLOT half-angle (radians) of the visual
  // jitter applied to city NPC bullet streaks (city/combat.js tracer wrap,
  // gated by CBZ.CONFIG.NPC_TRACER_SPREAD). Slots match FPS_WEAPONS above:
  // pistols/autos are sloppier, rifles tighter, "long" = shotgun/launcher.
  // Typical miss offset ≈ 0.5 × value × distance (≈0.65m for a pistol at 20m).
  CBZ.NPC_SPREAD = { pistol: 0.065, rifle: 0.040, auto: 0.090, long: 0.075, utility: 0.055, _def: 0.055 };

  CBZ.weaponInventory = CBZ.weaponInventory || [];
  CBZ.currentWeaponId = CBZ.currentWeaponId || null;

  // Prison Escape keeps a nine-slot firearm rail: the ORDER guns sit in on
  // the one hotbar (systems/inventory.js gunOrder), so a gun never slides when
  // another is picked up. The digit that picks a gun is NOT decided here: it is
  // the bar's, 1..9 = the Nth usable cell, the same in every game. (This used
  // to claim 1 = empty hands and 2..0 = guns; no key handler ever read that.)
  const PRISON_SLOT_KEYS = Object.freeze(["2", "3", "4", "5", "6", "7", "8", "9", "0"]);
  const prisonSlots = CBZ.prisonWeaponSlots = Array.isArray(CBZ.prisonWeaponSlots)
    ? CBZ.prisonWeaponSlots.slice(0, PRISON_SLOT_KEYS.length)
    : [];
  while (prisonSlots.length < PRISON_SLOT_KEYS.length) prisonSlots.push(null);

  // (asked thousands of times a second in a fight: no function is made for an answer)
  function weaponById(id) {
    const L = CBZ.FPS_WEAPONS;
    for (let i = 0; i < L.length; i++) if (L[i].id === id || L[i].key === id) return L[i];
    return null;
  }
  function normalizeId(id) { const w = weaponById(id); return w ? w.id : null; }

  function reconcilePrisonSlots() {
    const owned = new Set();
    for (let i = 0; i < CBZ.weaponInventory.length; i++) {
      const id = normalizeId(CBZ.weaponInventory[i]);
      if (id) owned.add(id);
    }
    const seen = new Set();
    for (let i = 0; i < prisonSlots.length; i++) {
      const id = normalizeId(prisonSlots[i]);
      if (!id || !owned.has(id) || seen.has(id)) prisonSlots[i] = null;
      else { prisonSlots[i] = id; seen.add(id); }
    }
    // A new pickup becomes usable immediately, but never disturbs a player's
    // existing arrangement. Once all nine slots are occupied, later pickups
    // wait in the stash's UNASSIGNED row until the player chooses a home.
    for (let i = 0; i < CBZ.weaponInventory.length; i++) {
      const id = normalizeId(CBZ.weaponInventory[i]);
      if (!id || seen.has(id)) continue;
      const free = prisonSlots.indexOf(null);
      if (free < 0) break;
      prisonSlots[free] = id;
      seen.add(id);
    }
    return prisonSlots;
  }

  function assignPrisonWeaponSlot(slot, id) {
    slot = slot | 0;
    if (slot < 0 || slot >= prisonSlots.length) return false;
    const nid = id == null ? null : normalizeId(id);
    if (nid && CBZ.weaponInventory.indexOf(nid) < 0) return false;
    reconcilePrisonSlots();
    const from = nid ? prisonSlots.indexOf(nid) : -1;
    const displaced = prisonSlots[slot] || null;
    if (from === slot) return true;
    prisonSlots[slot] = nid;
    if (from >= 0) prisonSlots[from] = displaced;
    return true;
  }

  function swapPrisonWeaponSlots(a, b) {
    a |= 0; b |= 0;
    if (a < 0 || a >= prisonSlots.length || b < 0 || b >= prisonSlots.length) return false;
    reconcilePrisonSlots();
    const t = prisonSlots[a]; prisonSlots[a] = prisonSlots[b]; prisonSlots[b] = t;
    return true;
  }

  function prisonUnslottedWeapons() {
    reconcilePrisonSlots();
    return CBZ.weaponInventory.filter((id) => prisonSlots.indexOf(normalizeId(id)) < 0);
  }

  function syncLegacyGunItem() {
    // the shared weapon strip already shows every held gun; mirroring a "Gun"
    // proxy into the 9-slot bag would double-report the same fact
    if (CBZ.CONFIG.WEAPON_STRIP_SHARED !== false) return;
    if (CBZ.econ && CBZ.weaponInventory.length && !CBZ.econ.hasItem("Gun")) {
      CBZ.econ.addItem("Gun", 1);
    }
  }

  function unlockWeapon(id, opts) {
    opts = opts || {};
    const nid = normalizeId(id);
    if (!nid) return false;
    const first = CBZ.weaponInventory.indexOf(nid) < 0;
    if (first) CBZ.weaponInventory.push(nid);
    reconcilePrisonSlots();
    if (opts.select !== false || !CBZ.currentWeaponId) CBZ.currentWeaponId = nid;
    syncLegacyGunItem();
    if (CBZ.onWeaponInventoryChanged) CBZ.onWeaponInventoryChanged(nid, first);
    return first;
  }

  function hasWeapon(id) {
    const nid = normalizeId(id);
    return !!nid && CBZ.weaponInventory.indexOf(nid) >= 0;
  }

  /* The inverse of unlockWeapon, and it exists because the SHANK is the first
     weapon in this table that is also a bag ITEM. A gun you own, you own; a
     shiv can be confiscated at reception (systems/prisontiers.js's CONTRA
     sweep), traded, or simply used up. Without a way to hand the row back, the
     weapon rail would keep offering a blade the player no longer has — which is
     the same class of lie as the blade that could not be held. */
  function lockWeapon(id) {
    const nid = normalizeId(id);
    if (!nid) return false;
    const i = CBZ.weaponInventory.indexOf(nid);
    if (i < 0) return false;
    CBZ.weaponInventory.splice(i, 1);
    if (CBZ.currentWeaponId === nid) CBZ.currentWeaponId = CBZ.weaponInventory[0] || null;
    reconcilePrisonSlots();
    if (CBZ.onWeaponInventoryChanged) CBZ.onWeaponInventoryChanged(nid, false);
    return true;
  }

  function hasAnyWeapon() {
    return CBZ.weaponInventory.length > 0;
  }

  function equippedWeapon() {
    return hasWeapon(CBZ.currentWeaponId) ? weaponById(CBZ.currentWeaponId) : null;
  }

  function setCurrentWeapon(id) {
    const nid = normalizeId(id);
    if (!nid || !hasWeapon(nid)) return false;
    CBZ.currentWeaponId = nid;
    if (CBZ.onWeaponInventoryChanged) CBZ.onWeaponInventoryChanged(nid, false);
    return true;
  }

  function resetWeaponInventory(role) {
    CBZ.weaponInventory.length = 0;
    CBZ.currentWeaponId = null;
    prisonSlots.fill(null);
    if (role === "cop") {
      unlockWeapon("sidearm", { select: true });
      unlockWeapon("taser", { select: false });
    }
  }

  CBZ.weaponById = weaponById;
  CBZ.PRISON_WEAPON_SLOT_KEYS = PRISON_SLOT_KEYS;
  CBZ.prisonWeaponLoadout = reconcilePrisonSlots;
  CBZ.assignPrisonWeaponSlot = assignPrisonWeaponSlot;
  CBZ.swapPrisonWeaponSlots = swapPrisonWeaponSlots;
  CBZ.prisonUnslottedWeapons = prisonUnslottedWeapons;
  CBZ.prisonWeaponLoadoutAudit = function () {
    const slots = reconcilePrisonSlots().slice();
    const assigned = slots.filter(Boolean);
    return {
      slots,
      assigned: assigned.length,
      unique: new Set(assigned).size,
      unassigned: prisonUnslottedWeapons().length,
    };
  };
  CBZ.unlockWeapon = unlockWeapon;
  CBZ.lockWeapon = lockWeapon;
  CBZ.hasWeapon = hasWeapon;
  CBZ.hasAnyWeapon = hasAnyWeapon;
  CBZ.equippedWeapon = equippedWeapon;
  CBZ.setCurrentWeapon = setCurrentWeapon;
  CBZ.resetWeaponInventory = resetWeaponInventory;
})();
