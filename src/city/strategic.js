/* ============================================================
   city/strategic.js — STRATEGIC WEAPONS (part 2): the B-2, the
   bunker-buster, and the nuke. Partner file to city/bunkers.js.

   WHY ONE LAYER, NOT THREE BOLT-ONS (owner mandate): the pieces chain —
   the military bunker's vault holds the one PORTABLE nuclear stash (drawn
   as three warheads on a handling rack; taken, carried and used as ONE
   device) and its armory stocks the bunker-busters; every B-2 also carries
   three flight-only nuclear weapons. The B-2 on the Fort Brandt apron is
   the delivery platform; the buster is the only weapon that
   kills THROUGH a bunker roof, which matters because an intact bunker is
   the only thing that shelters you from the nuke. Steal the bomber, raid
   the vault, and the end of the world is a payload switch away.

   TWO ROUTES TO A DETONATION, and they converge on the same row:
     AIR    — load the bay, fly, release. The weapon is a real gravity bomb
              (CBZ.nukeWarhead) that tumbles off the ejector, settles
              nose-down, and — when the free fall would not already give the
              bomber its escape — STREAMS A RIBBON PARACHUTE, which is the
              actual B61 delivery rule. See the retardFor block for the
              arithmetic and the measured table.
     GROUND — plant it, run a three-beat ARMING sequence, then a 90 s clock
              solved against the distance a player can actually cover (see
              NK). The escape IS the mission and the answer is a vehicle.
   Both end in nukeDetonate() -> CBZ.detonate(.., "nuke") -> the bus, so the
   spectacle, the wave, the ledger and the consequences are one path.

   THE B-2: a chunky voxel flying wing (sawtooth trailing edge, no tail)
   parked on the military apron. It registers through the EXISTING
   military-hardware seam (CBZ.cityRegisterMilitaryVehicle) and therefore
   inherits, with zero new plumbing: the boarding interaction + heat
   (militaryvehicles.js), the aircraft_doors boarding arc (a real belly
   hatch eases open off rec._doorArcOpen — the same flag the airliner
   panels ride), lock-on targetability (lockon.js sweeps
   cityMilitaryVehicles), and the fly-the-ACTUAL-prop flight path
   (playeraircraft.js spawnFlyableFromProp). Its heavy/stable feel comes
   from stamping the spawned craft onto the existing "airliner" WING_V2
   row (fast, stately, hard-to-flick) — a deliberate reuse instead of
   editing the flight-model file mid-flight-feel-work by another agent.

   ORDNANCE PATHS — THE BUS (systems/impactbus.js). This file used to
   hand-roll four separate detonation fan-outs (a bomb's explosion+
   shatter, the buster's three-way verdict, the nuke's scheduled ring of
   blasts, the nuke's rolling demolition sweep). They are GONE. Every
   detonation here is now exactly one call:

       CBZ.detonate(x, y, z, "bomb" | "jdam" | "buster" | "nuke", opts)

   The bus owns the fan-out (FX composer, shake/rumble/whiteout, the
   propagating blast WAVE, and the structural ledger in city/structural.js
   which is what finally makes buildings genuinely suffer: penetration,
   fire, load-path failure, a real pancake collapse). What this file still
   owns is what only it knows: what was dropped, from where, by whom, and
   the consequences that are not blast (crime/stars, the bunker shelter
   guarantee, the lingering radiation zone, and portable-device planting).
   NEW ORDNANCE IS A TABLE ROW — "buster" is defined via
   CBZ.impact.define() below, with a high `pen` so it punches through the
   roof and detonates INSIDE, which is exactly what `pen` models.

   THE B-2 IS A REAL BOMBER: tap [B] to release one, HOLD [B] to walk a
   CARPET of bombs along the flight path (stagger = release interval x
   ground speed). The run is a public seam — CBZ.strategicBombRun(opts) /
   CBZ.strategicBombRunState() / CBZ.strategicOnBombRun — so the mission
   layer can hang "bomb the city" off it without touching this file. With no
   B-2 in the air the SAME seam calls in a RAID (CBZ.strategicCallStrike): a
   B-52 cell flown by playerair.js's one strike flight, every Mk-82 a real
   store off its bay clip through releaseStore() — what the bunker's map
   table tasks.
   [X] cycles the payload: Mk-84 · JDAM · GBU bunker buster · nuclear weapon.

   BALLISTICS ARE SOLVED, NOT INTEGRATED. y(t) = y0 + vy t - 1/2 g t^2 (g the
   real 9.81, and an iron bomb's light linear drag in closed form — see the
   GRAV / DRAG_TAU block) and the landing time is its root, so a round's impact
   POINT, TIME and SPEED are all known the instant it leaves the bay. That one
   change is what makes the carpet-walk dust land with the craters, lets an
   over-cap release snap straight to its end state instead of queueing, and
   gives the bunker-buster a real impact velocity to be priced by. Rounds are
   released with the AIRCRAFT'S OWN velocity (craft.vx/vy/vz), which is why
   they lead the target instead of dropping behind you. The JDAM's target
   acquisition is still lockon.js's CBZ.lockonMissileSeek — the ONE targeting
   system — but its flight is a bent parabola re-solved onto the aimpoint a
   few times a second, because a JDAM steers to a point; it does not chase.

   An INTACT bunker (bunkers.js) still shelters anyone inside a nuke; a
   breached one does not. Max wanted via the military-reason star API. NO
   new HUD element — the flight strip carries the bomb-camera tally, the killfeed
   carries individual deaths, and the flash/cloud are world FX.

   DETERMINISM: placement/build = hash01 only. Combat-time FX = runtime,
   Math.random allowed (same rule the C4/grenade paths follow). New FX
   materials are PARKED invisible in the scene at load so core/fxwarm's
   renderer.compile prewarms them (no first-nuke shader freeze).

   FLAGS: CBZ.CONFIG.STRAT_B2 / STRAT_BUNKER_BUSTER / STRAT_NUKE — each
   independently one-line revertible. Plain IIFE, THREE r128.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.STRAT_B2 == null) CBZ.CONFIG.STRAT_B2 = true;
  if (CBZ.CONFIG.STRAT_BUNKER_BUSTER == null) CBZ.CONFIG.STRAT_BUNKER_BUSTER = true;
  if (CBZ.CONFIG.STRAT_NUKE == null) CBZ.CONFIG.STRAT_NUKE = true;
  /* ---- THE NUCLEAR REDRAW (2026-07-28). Both are also declared in
     config.js; the `== null` idiom is idempotent, so whichever file the page
     loads first wins and this module still degrades on its own. ---------- */
  // NUKE_FX_V2 — the RETARDED FALL with its streamed ribbon parachute (see
  // the retardFor block). false => a plain parabola, no canopy.
  if (CBZ.CONFIG.NUKE_FX_V2 == null) CBZ.CONFIG.NUKE_FX_V2 = true;
  // NUKE_GROUND_COUNTDOWN — the planted device runs a three-beat ARMING
  // sequence and then a clock derived from the escape distance (see NK).
  // false => the flat 45 s timer with no arming beat.
  if (CBZ.CONFIG.NUKE_GROUND_COUNTDOWN == null) CBZ.CONFIG.NUKE_GROUND_COUNTDOWN = true;
  // HOLD-[B] carpet bombing. false => [B] is a single release exactly as
  // before (one-line revert of the whole run machinery).
  if (CBZ.CONFIG.STRAT_BOMB_RUN == null) CBZ.CONFIG.STRAT_BOMB_RUN = true;
  // The guided bomb payload. false => the payload cycle skips it and the
  // B-2 carries dumb iron only.
  if (CBZ.CONFIG.STRAT_JDAM == null) CBZ.CONFIG.STRAT_JDAM = true;
  // Engine fire when the player is at the throttle (owner: "no fire comes out
  // the back"). false => cold trenches exactly as before.
  if (CBZ.CONFIG.STRAT_B2_PLUME == null) CBZ.CONFIG.STRAT_B2_PLUME = true;
  // THE ORDNANCE READOUT on the flight strip + the switch headline. false =>
  // the payload state is invisible again, exactly as it shipped. See the long
  // note above drawPayloadHud() for WHY a toast could never have worked.
  if (CBZ.CONFIG.STRAT_PAYLOAD_FEEDBACK == null) CBZ.CONFIG.STRAT_PAYLOAD_FEEDBACK = true;
  // HOLD-[C] B-2 bomb camera is disabled by default so [C] acts as the standard
  // aircraft rear-view (check-six) camera in dogfights instead of hijacking the
  // lens into a front-facing ground shot. Flip true only for explicit bomb-cam demos.
  if (CBZ.CONFIG.STRAT_BOMB_CINEMATIC == null) CBZ.CONFIG.STRAT_BOMB_CINEMATIC = false;

  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.5; }
  function cm(hex, opts) { return CBZ.cmat ? CBZ.cmat(hex, opts) : (CBZ.mat ? CBZ.mat(hex, opts) : new THREE.MeshLambertMaterial({ color: hex })); }
  function bg(w, h, d) { return CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d); }
  // `opts` is NOT optional decoration: city/mode.js's note() runs every string
  // through phoneWorthy(), which returns FALSE for anything without a named
  // in-world sender unless it happens to match its money/danger vocabulary. An
  // unsigned "Payload: Mk-84 bombs (16)" is deleted at that chokepoint and
  // never reaches any surface at all. {from, app} is what makes it a delivery.
  function note(m, s, opts) { if (CBZ.city && CBZ.city.note) { try { CBZ.city.note(m, s, opts); } catch (e) {} } }
  function sfx(n, o) { if (CBZ.sfx) { try { CBZ.sfx(n, o); } catch (e) {} } }

  /* ---- THE ORDNANCE BUS ---------------------------------------------------
     One verb for every detonation in this file. `ensureRows()` registers the
     ONE warhead the shared table did not already carry (the bunker buster);
     everything else — bomb, jdam, nuke — is already a row in
     systems/impactbus.js and needs no code here at all.

     DEGRADE-SAFE (BLOCK LAW rule 2): with no bus loaded, detonate() falls
     back to the exact inline cityExplosion call this file made before the
     migration, so a partial load can never leave a bomb silent.            */
  const LEGACY_BLAST = {                       // the pre-bus numbers, verbatim
    bomb:   { power: 2.3, radius: 11 },
    jdam:   { power: 2.6, radius: 12 },
    buster: { power: 3.0, radius: 13 },
    nuke:   { power: 3.0, radius: 14 },
    mk82:   { power: 1.8, radius: 8 },
  };
  /* ---- ORDNANCE MASS + THE KINETIC LAW ------------------------------------
     Real ordnance, real kilograms. Mk-84 2000 lb = 925 kg carrying ~429 kg of
     tritonal (~1.8e9 J of CHEMISTRY); a GBU-31 is that same Mk-84 plus a ~45 kg
     tail kit; a GBU-28-class penetrator is 2130 kg.

     WHERE MOTION MATTERS AND WHERE IT DOES NOT. A general-purpose bomb's
     damage is its FILLER, not its fall — 1.8e9 J of explosive against maybe
     2e7 J of impact energy, two orders apart — so the `bomb`/`jdam` rows in
     systems/impactbus.js correctly declare refE 0 and ignore mass/speed. We
     still pass {mass, speed} to them: with refE 0 that is INERT today (the
     multiplier is exactly 1, byte-identical behaviour) and becomes free the
     day the bus prices them. Handing a neighbour honest data it does not
     consume yet is the degrade-safe way to do this.

     THE BUNKER BUSTER IS THE EXCEPTION AND IT IS THE WHOLE POINT. A kinetic
     penetrator's terminal effect genuinely is its motion: its depth into
     concrete scales with impact VELOCITY (Young's), and E goes as v², so
     depth goes as sqrt(E). Release it low and slow and it dents the berm;
     release it fast and high and it opens a command shelter. That is a real
     skill the player can learn, expressed as one row field and one square
     root — not a code path.                                                */
  // The buster is the GBU-57 MOP (2026-09-30): 13,600 kg, the 30,000 lb class
  // only a B-2 carries. Its reference energy scales with the mass, so the
  // penetration a given release earns (BUSTER_PEN_CE x sqrt(E/refE)) is the
  // same arithmetic the 2130 kg round had — heavier round, same law.
  const MASS = { bomb: 925, jdam: 970, buster: 13600, nuke: 4400, mk82: 241 };
  const BUSTER_REF_E = 3.4e7 * (13600 / 2130);   // 13.6 t arriving at ~180 m/s — a NOMINAL release
  const BUSTER_PEN_CE = 6.0;       // GBU-28's published ~6 m of reinforced concrete, at refE

  let _rowsDone = false;
  function ensureRows() {
    if (_rowsDone) return;
    const I = CBZ.impact;
    if (!I || !I.define || !I.row) return;      // bus not loaded yet — retry next tick
    _rowsDone = true;
    // GBU-57. What makes a bunker buster a bunker buster is not its blast —
    // it is PENETRATION: it does not stop at the roof or the berm, it carries
    // its energy to depth and detonates there. `pen` is precisely that model
    // (exponential energy decay, damage deposited across the floors it passes
    // through, the leftover blowing out the far side), so the weapon is a ROW,
    // not a code path. `refE` is the other half: the row's numbers are quoted
    // AT a nominal release and the bus scales FX by (E/refE)^1/3 and structure
    // by (E/refE)^2/3 from there. kmax 2.6 keeps a 600 m full-throttle release
    // meaningful without letting altitude alone turn it into a nuke.
    if (!I.row("buster")) I.define("buster", {
      power: 3.4, radius: 14, struct: 13, pen: 40, fire: 0.25,
      fx: "heavy", quake: 1.8, sfx: "rumble",
      refE: BUSTER_REF_E, kmin: 0.5, kmax: 2.6,
    });
  }
  ensureRows();
  // Impact kinetic energy in joules. Asks the BUS (CBZ.impact.kinetic) rather
  // than re-deriving 1/2mv^2 — one arithmetic, one place — and falls back to
  // the arithmetic only if the bus is absent.
  function energyOf(kind, speed) {
    const m = MASS[kind] || MASS.bomb;
    if (CBZ.impact && CBZ.impact.kinetic) {
      try { return CBZ.impact.kinetic(m, speed).E || 0; } catch (e) {}
    }
    return (speed > 0 ? 0.5 * m * speed * speed : 0);
  }
  // Concrete-equivalent penetration, metres, of a buster arriving at `speed`.
  // depth ∝ v ⇒ depth ∝ sqrt(E). Clamped so a degenerate speed can never hand
  // bunkers.js an absurd verdict.
  function busterPenCE(speed) {
    const E = energyOf("buster", speed);
    if (!(E > 0)) return BUSTER_PEN_CE;
    return BUSTER_PEN_CE * Math.sqrt(Math.max(0.09, Math.min(9, E / BUSTER_REF_E)));
  }
  // who gets the blame — the kill bus + city/structural.js's onCollapse seam
  // both key off this, which is how a mission can ask "did the PLAYER level
  // that block?" without any extra bookkeeping.
  function who() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player || null; }
  function detonate(x, y, z, kind, o) {
    ensureRows();
    o = o || {};
    if (o.by === undefined) o.by = who();
    if (CBZ.detonate) { try { return CBZ.detonate(x, y, z, kind, o); } catch (e) { return null; } }
    const L = LEGACY_BLAST[kind] || LEGACY_BLAST.bomb;
    if (CBZ.cityExplosion) {
      try {
        const op = { power: L.power, radius: L.radius, byPlayer: !!o.byPlayer };
        if (y > 3) op.y = y;
        CBZ.cityExplosion(x, z, op);
      } catch (e) {}
    }
    return null;
  }

  // ---- payload items live in the one city economy (explosives.js idiom:
  // register here, retry if the economy rebuilds; NOT in any shop stock —
  // these are found in bunkers, never bought). ----
  function ensureItems() {
    const e = CBZ.cityEcon;
    if (!e || !e.ITEMS) return false;
    if (!e.ITEMS["Bunker Buster"]) e.ITEMS["Bunker Buster"] = { value: 12000, tag: "ordnance", ordnance: true };
    if (!e.ITEMS["Nuclear Device"]) e.ITEMS["Nuclear Device"] = { value: 250000, tag: "ordnance", ordnance: true };
    return true;
  }
  ensureItems();
  function invCount(n) { const e = CBZ.cityEcon; return e && e.count ? e.count(n) : 0; }
  function invTake(n) { const e = CBZ.cityEcon; return !!(e && e.take && e.take(n, 1)); }
  function invAdd(n) { const e = CBZ.cityEcon; if (e && e.add) e.add(n, 1); }

  /* ==========================================================================
     1) THE B-2 — model, placement, registration, hatch, feel stamp, bay.
  ========================================================================== */

  /* ==========================================================================
     THE B-2 SPIRIT IS THE UNIT (units/vehicles/b2_spirit.js, through
     city/unitmodels.js): one model per machine. The airframe NPC War flies is
     the one parked on Fort Brandt's pad, flown by you, flown on a sortie and
     parked at a nation's war-room station: the real planform (two edge
     directions, the double-W trailing edge), the four-pane windscreen, the
     two bays with their rotary launchers of 2,000 lb weapons, the split drag
     rudders, the gear that retracts. The 700 lines of loft this file used to
     draw its own B-2 with are deleted.

     makeB2() is the adapter: it hands back { group, dims } and hangs the
     handles this file and the sorties drive on the group (setBay(k),
     setGear(k), bayOpen, gearDown, bayLocal, b2Spend()). It is null until
     the unit file is on the page, and asks for it.
  ========================================================================== */
  function makeB2(o) {
    const M = CBZ.milModels;
    if (!(M && M.has && M.has("b2_spirit"))) { if (M && M.load) { try { M.load(["b2_spirit"]); } catch (e) {} } return null; }
    const made = M.build("b2_spirit", { nation: o && o.nation });
    if (!made || !made.group) return null;
    const gp = made.group, ud = gp.userData, rig = made.rig, R = rig && rig.state;
    // the doors and the gear, driven by this file (the player's drop window,
    // a sortie's run-in) and posed by the unit's own rig
    ud.bayOpen = 0; ud.gearDown = 1;
    ud.setBay = function (k) {
      k = Math.max(0, Math.min(1, +k || 0));
      if (rig && rig.setBay) rig.setBay(k);
      // the unit's own tick (it runs while somebody flies it) holds the doors
      // where this file left them: open until we start closing them
      if (R && R.bays) for (let i = 0; i < R.bays.length; i++) R.bays[i].hold = k > 0.98 ? 1e9 : 0;
      ud.bayOpen = k;
    };
    ud.setGear = function (k) {
      k = Math.max(0, Math.min(1, +k || 0));
      if (rig && rig.setGear) rig.setGear(k);
      ud.gearDown = k;
    };
    // a store this file released leaves the launcher: the bottom weapon of
    // the next bay goes, and that launcher indexes round to the next one
    let side = 0;
    ud.b2Spend = function () {
      if (!R || !R.bays) return;
      for (let n = 0; n < R.bays.length; n++) {
        const B = R.bays[(side + n) % R.bays.length];
        if (B.next < 8 && B.bombs && B.bombs[B.next]) {
          B.bombs[B.next].mesh.visible = false;
          B.next++; B.hold = 3;
          side = (side + n + 1) % R.bays.length;
          return;
        }
      }
    };
    // the release point: under the rotary launcher, below the bay doors
    if (R && R.bays && R.bays[0] && R.bays[0].rla) {
      gp.updateMatrixWorld(true);
      const w = R.bays[0].rla.getWorldPosition(new THREE.Vector3());
      gp.worldToLocal(w);
      ud.bayLocal = new THREE.Vector3(0, w.y - 1.3, w.z);
    }
    // ---- THE CREW HATCH + DROP LADDER, on the unit's own skin. Under the
    // wing at local (-5.2, 1.25), outside the parked body collider (±4.6 m)
    // so the aircraft_doors walk-up reaches it, under 2 m of wing so you can
    // stand there. The hatch sits on the belly the airframe ACTUALLY has
    // there (a ray up from the tarmac to the skin), hinged on its forward
    // edge; the ladder drops out of it while the door arc is open (the
    // HATCH EASING below).
    {
      const HX = -5.2, HZ = 1.25;
      gp.updateMatrixWorld(true);
      let belly = 2.0;
      try {
        const rc = new THREE.Raycaster(new THREE.Vector3(HX, 0.05, HZ).applyMatrix4(gp.matrixWorld), new THREE.Vector3(0, 1, 0), 0, 8);
        const skin = [];
        gp.traverse(function (o) { if (o.isMesh && o.visible && !(o.userData && o.userData.crewFigure)) skin.push(o); });
        const hit = rc.intersectObjects(skin, false)[0];
        if (hit) belly = gp.worldToLocal(hit.point.clone()).y;
      } catch (e) {}
      const HATCH_Y = belly - 0.02;
      const hgeo = new THREE.BoxGeometry(1.05, 0.05, 1.55);
      hgeo.translate(0, 0, -0.775);                   // hinge on the forward edge
      const hatch = new THREE.Mesh(hgeo, cm(0x2c3035));
      hatch.position.set(HX, HATCH_Y, HZ);
      hatch.castShadow = true;
      hatch.visible = false;                          // flush/hidden in flight; shown only when hatch swings open
      // Parent to the banking airframe group (R.lean), NOT root gp: b2_spirit.js
      // rolls R.lean relative to gp in flight, so parenting to gp detached this
      // box out of the starboard wing whenever the player banked side-to-side.
      const hull = (R && R.lean) || gp;
      hull.add(hatch);
      const GEARM = cm(0x9aa0a6);
      const ladder = new THREE.Group();
      const drop = Math.max(0.8, HATCH_Y - 0.1), n = Math.max(3, Math.round(drop / 0.32));
      for (let i = 0; i < n; i++) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.1), GEARM);
        rung.position.set(0, -0.3 - i * (drop - 0.3) / Math.max(1, n - 1), 0); ladder.add(rung);
      }
      for (let i = 0; i < 2; i++) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, drop, 0.08), GEARM);
        rail.position.set(i ? 0.35 : -0.35, -drop / 2, 0); ladder.add(rail);
      }
      ladder.position.set(HX, HATCH_Y, HZ - 0.4);
      ladder.visible = false;
      hull.add(ladder);
      ud.b2Hatch = hatch; ud.b2Ladder = ladder;
      ud.b2HatchBase = { rx: hatch.rotation.x };
      ud.doorRig = { panel: hatch, doorX: HX, doorZ: HZ - 0.75 };
    }
    ud.cockpitClass = "bomber";
    const D = ud.aircraftDims || { family: "B-2-stealth", length: 20.9, span: 52.43, height: 5.18 };
    return { group: gp, dims: D };
  }

  // ---- PLACEMENT + REGISTRATION (landmass order 41 — right after the
  // bunkers so the whole strategic kit builds together; the apron slot is
  // clear of every authored Fort Brandt prop: jets end ~x -627, the heavy
  // bomber starts ~x -495, helipads sit at z -670).
  /* ---- THE AEROPLANE, PUBLISHED: CBZ.strategicModels.b2() -> { group, dims }
     | null (the war room parks a nation's bombers with it; world/airbase.js
     asks for it before CBZ.milModels.bomber). -------------------------------- */
  CBZ.strategicModels = { b2: makeB2 };

  /* THE PAD'S B-2 ARRIVES WITH ITS FILE. The unit file loads when the base
     wakes (the player within 1.5 km of the pad, or something asking for Fort
     Brandt's machines: the pilot origin, the air response, the war room),
     and the aeroplane parks the frame after it lands. */
  let b2rec = null, _b2Reg = false, _b2Want = null, _b2T = 0, _b2Forced = false;
  const B2_NEAR = 1500;
  // guarded: see CBZ.milModels in city/unitmodels.js for why
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    b2rec = null; _b2Reg = false; _b2Want = null; _b2Forced = false;
    if (CBZ.CONFIG.STRAT_B2 === false) return;
    // THE PAD RIDES THE BASE. This was the authored literal (-560, -566):
    // once the layout dial moved Fort Brandt (dx -900, dz -480) that spot was
    // Gang City West, and the B-2 parked between its office blocks. The spot
    // is protected land now, published once by city/zoning.js.
    const pad = (CBZ.protectedSite && CBZ.protectedSite("b2-pad")) ||
      (function () { const o = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 }; return { cx: -560 + o.dx, cz: -566 + o.dz }; })();
    _b2Want = { city: city, root: city.root || CBZ.scene, pad: pad };
    // keep the apron under it clear of wandering spawns (runway idiom)
    if (CBZ.registerNoSpawnZone) CBZ.registerNoSpawnZone(city, { minX: pad.cx - 6.6, maxX: pad.cx + 6.6, minZ: pad.cz - 12.5, maxZ: pad.cz + 12.5, label: "b2-apron" });
  }, 41);
  // the pilot who starts the game with this aeroplane
  function b2Origin() { const p = CBZ.cityOriginPlane && CBZ.cityOriginPlane(); return !!p && /b-?2|spirit/i.test(String(p)); }
  function b2Wanted() {
    const W = _b2Want; if (!W) return false;
    if (_b2Forced) return true;
    const F = CBZ.fortBrandtFleet;
    if (F && F.state && F.state() !== "idle") return true;
    if (b2Origin()) return true;
    const P = CBZ.player;
    if (!P || !P.pos) return false;
    const dx = P.pos.x - W.pad.cx, dz = P.pos.z - W.pad.cz;
    // a bomber is plain at 1.5 km in clear air: stand it while the haze still covers the pad
    const near = Math.max(B2_NEAR, Math.min(CBZ.deviceClass === "phone" ? 3000 : 1e9, CBZ.sight ? CBZ.sight().far + 200 : 0));
    return dx * dx + dz * dz < near * near;
  }
  function placeB2() {
    const W = _b2Want;
    if (!W || b2rec) return !!b2rec;
    // This pad is managed separately from the fort queue. Prepare its
    // airframe in slices too. An explicit pilot request can finish early.
    const M = CBZ.milModels;
    if (!_b2Forced && !W.prepared && M?.prepare && M.has?.("b2_spirit")) {
      const until = performance.now() + (CBZ.deviceClass === "phone" ? 2 : 4);
      try {
        const steps = W.preparing ||= M.prepare("b2_spirit", {});
        while (!steps.next().done) if (performance.now() >= until) return false;
      } catch (e) { console.warn("[fort] prepare B-2", e); }
      W.preparing = null;
      W.prepared = true;
      if (performance.now() >= until) return false;
    }
    // (you climb, the haze opens, and the empty pad is in the picture already: then not while you look at it)
    if (!_b2Forced && CBZ.unseen && !b2Origin()) {
      const now = performance.now(); if (now < (W.ask || 0)) return false; W.ask = now + 400;
      if (!CBZ.unseen({ x: W.pad.cx, z: W.pad.cz, r: 27, h: 5.5 })) return false;
    }
    const made = makeB2();
    if (!made) return false;
    _b2Want = null;
    const root = W.root, pad = W.pad;
    // nose to the taxiway: the stand's own heading from the base plan (models face +z)
    const wx = pad.cx, wz = pad.cz, rotY = pad.yaw != null ? pad.yaw : 0;
    made.group.position.set(wx, 0, wz);
    made.group.rotation.y = rotY;
    made.group.userData.milKind = "plane";
    made.group.userData.milName = "B-2 SPIRIT";
    made.group.userData.dynamic = true;                // never frozen/merged: it flies
    root.add(made.group);
    // the parked SOLID is the centre BODY only (9.2 m wide): a full 52.4 m
    // span box would wall off half the apron and stand between the player and
    // the walk-up point under the wing. footW stays the TRUE span (boarding
    // range + the footprint-scaled chase cam read it); colliderW/L feed the
    // re-park.
    const solid = { minX: wx - 4.6, maxX: wx + 4.6, minZ: wz - made.dims.length / 2, maxZ: wz + made.dims.length / 2, y0: 0, y1: made.dims.height, ref: made.group };
    CBZ.colliders.push(solid);
    b2rec = {
      group: made.group, pos: made.group.position, heading: rotY,
      kind: "plane", model: { name: "B-2 SPIRIT" }, collider: solid,
      colliderW: 9.2, colliderL: made.dims.length,
      modelYawOffset: 0, groundOffset: 0, aircraftDims: made.dims,
      footW: made.dims.span, footL: made.dims.length, taken: false, hot: true,
      b2: true,
    };
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return true;
  }
  CBZ.strategicEnsureB2 = function () {
    if (CBZ.CONFIG && CBZ.CONFIG.STRAT_B2 === false) return false;
    _b2Forced = true;
    if (!b2rec && _b2Want) placeB2();
    if (b2rec && !_b2Reg && CBZ.cityRegisterMilitaryVehicle) {
      CBZ.cityRegisterMilitaryVehicle(b2rec);
      _b2Reg = true;
    }
    return !!(b2rec && _b2Reg);
  };
  // registry hand-off — deferred one tick exactly like the islands (55.1);
  // ours at 55.15 so the base fleet lists first.
  CBZ.onUpdate(55.15, function (dt) {
    if (!b2rec && _b2Want) {
      const M = CBZ.milModels;
      const loaded = !!(M && M.has && M.has("b2_spirit"));
      if (loaded || (_b2T -= (dt || 0)) <= 0) {
        _b2T = 0.5;
        if (b2Wanted()) placeB2();
      }
    }
    if (_b2Reg || !b2rec || CBZ.CONFIG.STRAT_B2 === false) return;
    if (!CBZ.cityRegisterMilitaryVehicle) return;
    CBZ.cityRegisterMilitaryVehicle(b2rec);
    _b2Reg = true;
  });

  // ---- HATCH EASING — rides rec._doorArcOpen, the same flag the airliner
  // panels ease off (aircraft_doors sets it during the walk/step beats).
  let _hatchT = 0;
  CBZ.onUpdate(55.35, function (dt) {
    if (!b2rec || !b2rec.group || !b2rec.group.parent) return;
    const ud = b2rec.group.userData;
    if (!ud.b2Hatch) return;
    const want = b2rec._doorArcOpen ? 1 : 0;
    if (_hatchT === want && want === 0 && !ud.b2Ladder.visible && !ud.b2Hatch.visible) return;
    _hatchT += Math.sign(want - _hatchT) * dt / 0.45;
    _hatchT = Math.max(0, Math.min(1, _hatchT));
    const e = _hatchT * _hatchT * (3 - 2 * _hatchT);
    // Same sign class as the bay leaves: the hatch geometry is translated AFT
    // of its origin (hinge on the forward edge), so its free end sits at
    // z = -0.775 and R_x(θ) sends (0,z) to (-z·sinθ, z·cosθ). A POSITIVE θ
    // therefore lifted the panel UP into the wing root; it wants a negative one
    // to swing DOWN and aft, which is what the comment always claimed.
    ud.b2Hatch.visible = e > 0.01;
    ud.b2Hatch.rotation.x = (ud.b2HatchBase.rx || 0) - e * 1.35;   // swings down+aft
    ud.b2Ladder.visible = e > 0.35;
    ud.b2Ladder.scale.y = Math.max(0.001, e);
  });

  // Keep the heavy aircraft class for the autopilot and HUD. The
  // flying wing has its own handling row in playeraircraft.js.
  // A B-2 carries 80x Mk-82 or 16x 2000 lb-class. We fly the 2000 lb loadout,
  // so 16 iron + 4 of them swapped for guidance kits.
  const B2_BOMBS = 16, B2_MISSILES = 8, B2_JDAMS = 4, B2_NUKES = 3;
  let _bayT = 0, _bayOpen = 0;
  function isB2Rec(rec) {
    return !!(rec && (rec === b2rec || rec.b2 || rec.unitId === "b2_spirit"));
  }
  function flyingB2() {
    const P = CBZ.player;
    const c = P && P._aircraft;
    return (c && c.sourceRec && isB2Rec(c.sourceRec)) ? c : null;
  }
  CBZ.strategicEquipB2 = function (c) {
    if (!c || c._b2 || !isB2Rec(c.sourceRec)) return;
    c._b2 = true;
    c.airClass = "airliner";
    c.flightProfile = "spirit";
    c.ammo = Math.min(c.ammo, B2_MISSILES);
    c.maxAmmo = B2_MISSILES;
    c.bombAmmo = B2_BOMBS;
    c.jdamAmmo = B2_JDAMS;
    c.clusterAmmo = c.napalmAmmo = 4;
    c.nukeAmmo = B2_NUKES;
    c.maxNukeAmmo = B2_NUKES;
    c.displayName = "B-2 SPIRIT";
  };
  CBZ.onUpdate(12.35, function (dt) {
    const c = flyingB2();
    if (c && !c._b2Init) {
      c._b2Init = true;
      CBZ.strategicEquipB2(c);
      payload = "bomb";
      _payFlash = 0; _payTag = "";
      _b2Legend = 14;                              // the on-strip legend, then silence
      // ONE note. It carries NO key glyph on purpose: mode.js:91's NOTE_KEYBIND
      // deletes any string containing one, from every channel, which is exactly
      // why the old version of this line ("[B] tap: release · … · LMB missiles")
      // was never delivered to anybody. The keys are taught on the flight strip
      // instead (payloadHudText); this is the loadout, for the phone's record.
      note("B-2 SPIRIT airborne with sixteen Mk-84s, four JDAMs, and three nuclear bombs. Bunker busters only work if you drop them fast and from high up.",
        5.4, { from: "Flight Ops", app: "messages" });
    }
    // bay doors ease open around a drop window, then seal; the gear comes up
    // once she is flying and goes down again on a slow, low approach
    const activeB2 = (c && c.sourceRec) || b2rec;
    if (activeB2 && activeB2.group && activeB2.group.userData.setBay) {
      const ud = activeB2.group.userData;
      const want = _bayT > 0 ? 1 : 0;
      if (_bayT > 0) _bayT -= dt;
      if (_bayOpen !== want || (_bayOpen > 0 && _bayOpen < 1)) {
        _bayOpen += Math.sign(want - _bayOpen) * dt / 0.5;
        _bayOpen = Math.max(0, Math.min(1, _bayOpen));
        ud.setBay(_bayOpen);
      }
      if (ud.setGear && c?._gearCmd == null && !sorties.some(function (q) { return q.rec === activeB2; })) {
        let gw = 1;
        if (c && c.pos) {
          const agl = c.pos.y - (CBZ.floorAt ? (CBZ.floorAt(c.pos.x, c.pos.z) || 0) : 0);
          const spd = Math.hypot(c.vx || 0, c.vz || 0);
          gw = agl < 10 || (agl < 120 && spd < 70 && (c.vy || 0) < -0.5) ? 1 : 0;
        }
        const cur = ud.gearDown == null ? 1 : ud.gearDown;
        if (cur !== gw) ud.setGear(cur + Math.sign(gw - cur) * Math.min(Math.abs(gw - cur), dt / 4));
      }
    }
    // engine fire — lit only under a player at the throttle; flicker is
    // runtime FX so Math.random is sanctioned here
    const pud = activeB2 && activeB2.group && activeB2.group.userData;
    if (pud && pud.plumes) {
      const spd = c ? Math.hypot(c.vx || 0, c.vz || 0) : 0;
      const thr = c ? Math.min(1, 0.4 + spd / 46) : 0;
      for (let i = 0; i < pud.plumes.length; i++) {
        const p = pud.plumes[i];
        p.s.visible = thr > 0;
        if (thr <= 0) continue;
        const f = 0.72 + Math.random() * 0.56;
        p.s.material.opacity = (p.core ? 0.9 : 0.5) * thr * f;
        p.s.scale.set(p.bx * (0.85 + 0.3 * f), p.by * (0.8 + 0.5 * f) * (0.6 + 0.4 * thr), 1);
      }
    }
    // LAST in this updater, and this updater is 12.35 — playeraircraft.js's
    // drawHud() has already rewritten #cityFlightHud at order 12 this frame, so
    // the ordnance group appends cleanly onto the end of the instrument line.
    drawPayloadHud(c, dt);
  });

  /* ==========================================================================
     2) THE BOMB BAY — unguided gravity bombs + the two special payloads.
  ========================================================================== */
  let payload = "bomb";                    // one of these (cluster, napalm: city/firebombs.js)
  const PAYLOADS = ["bomb", "jdam", "cluster", "napalm", "buster", "nuke"];
  function payloadAvailable(k, craft) {
    if (k === "bomb") return craft && (craft.bombAmmo | 0) > 0;
    if (k === "jdam") return CBZ.CONFIG.STRAT_JDAM !== false && craft && (craft.jdamAmmo | 0) > 0;
    if (k === "cluster" || k === "napalm") return !!CBZ.fireBombs && !!craft && payloadCount(k, craft) > 0;
    if (k === "buster") return CBZ.CONFIG.STRAT_BUNKER_BUSTER !== false && invCount("Bunker Buster") > 0;
    if (k === "nuke") return CBZ.CONFIG.STRAT_NUKE !== false && craft && (craft.nukeAmmo | 0) > 0;
    return false;
  }
  // How many of `k` are actually aboard. ONE answer — the strip, the label and
  // the audit all read it, so a readout can never disagree with the rack.
  function payloadCount(k, c) {
    if (k === "bomb") return c ? (c.bombAmmo | 0) : 0;
    if (k === "jdam") return c ? (c.jdamAmmo | 0) : 0;
    if (k === "cluster" || k === "napalm") return c ? (c[k + "Ammo"] | 0) : 0;
    if (k === "buster") return invCount("Bunker Buster");
    return c ? (c.nukeAmmo | 0) : 0;
  }
  // THE STORES: the designation every readout prints (the desktop flight
  // strip, the touch stores strip, the Flight Ops note) comes from the ONE
  // munition table (weapons/munitiontable.js), whose aliases already name
  // these four bay keys: bomb = Mk 84, jdam = GBU-31(V)1, buster = GBU-57A/B,
  // nuke = B61. The strip shows the designation a stores page would ("MK 84",
  // "GBU-31", "GBU-57", "B61"), the note the row's full name.
  const DESIG = /^(mk\s*\d+|[a-z]+-\d+|[a-z]\d+)/i;
  const STORES = {};
  for (const k of PAYLOADS) {
    const row = CBZ.munitionTable && CBZ.munitionTable.get(k);
    const full = row && k !== "napalm" ? row.name : k;
    const m = DESIG.exec(full);
    STORES[k] = { name: (m ? m[1] : full).toUpperCase(), full: full };
  }
  function payloadLabel(k, c) { return STORES[k].full + " (" + payloadCount(k, c) + ")"; }
  // Is this station on the aircraft at all (a spent rack is still a station,
  // and the strip shows it at 0; a penetrator you never collected is not)?
  function stationLoaded(k, c) {
    if (k === "jdam") return CBZ.CONFIG.STRAT_JDAM !== false;
    if (k === "cluster" || k === "napalm") return !!CBZ.fireBombs;
    if (k === "buster") return CBZ.CONFIG.STRAT_BUNKER_BUSTER !== false && payloadCount("buster", c) > 0;
    if (k === "nuke") return CBZ.CONFIG.STRAT_NUKE !== false && !!c && (c.maxNukeAmmo | 0) > 0;
    return true;
  }
  // PICK one store. The cycle below and the touch strip's tap both land here,
  // so a selection made by thumb and one made by [X] say and sound the same.
  function selectPayload(k, c) {
    payload = k;
    payloadFlash("SELECTED", 2.0);
    note(payloadLabel(payload, c), 1.6, { from: "Flight Ops", app: "messages" });
    // The two SPECIALS are genuine headlines and belong in the record; the two
    // ordinary racks are not, and a news push per keypress would be spam.
    if ((payload === "buster" || payload === "nuke") && CBZ.city && CBZ.city.big) {
      try { CBZ.city.big(payload === "nuke" ? "Nuclear bomb armed" : "Bunker buster armed"); } catch (e) {}
    }
    sfx("switch", { pitch: 1.2, volume: 0.3 });
    return payload;
  }
  function pickPayload(k) {
    const c = flyingB2();
    if (!c || !STORES[k]) return payload;
    _b2Legend = 0;
    if (k === payload) return payload;
    if (!payloadAvailable(k, c)) { payloadFlash(STORES[k].name + " EMPTY", 1.6); return payload; }
    return selectPayload(k, c);
  }
  function cyclePayload() {
    const c = flyingB2();
    if (!c) return payload;
    const before = payload;
    const i = PAYLOADS.indexOf(payload);
    let next = payload;
    for (let k = 1; k <= PAYLOADS.length; k++) {
      const cand = PAYLOADS[(i + k) % PAYLOADS.length];
      if (payloadAvailable(cand, c)) { next = cand; break; }
    }
    _b2Legend = 0;                          // you found the key; stop teaching it
    if (next === before) {
      // [X] with nothing to switch TO must say WHY, or it reads as a dead key
      // (owner: "theres no way to change payload"). Name where the other
      // stores come from instead of silently re-picking the same rack.
      // CORRECTED: neither special is BOUGHT and neither comes from the vault
      // alone — the GBU-57s are taken free from the ordnance crate in the Fort
      // Brandt Deep Shelter's armory (bunkers.js:607/331, restocks daily) and
      // the B-2's nuclear rack is flight-only. The single vault device remains
      // a portable planting item; it is not secretly a fourth aircraft round.
      payloadFlash("NO OTHER STORES", 2.4);
      note("There's nothing else on board. JDAM rack " + (CBZ.CONFIG.STRAT_JDAM === false ? "is disabled" : "spent")
        + ". There are more GBU-57s in the crate in Fort Brandt's bunker. The nuclear bombs are gone.",
        3.2, { from: "Flight Ops", app: "messages" });
      return payload;
    }
    return selectPayload(next, c);
  }

  /* ---- THE ORDNANCE READOUT — the ONE surface a pilot can actually see -----
     OWNER: "it doesn't show when i switch payload." It never could. EVERY
     prose channel in this game funnels through city/mode.js, and every one of
     them is phone-only now:
       • city.note()  — mode.js:190 bails on phoneWorthy() (mode.js:116), which
         returns FALSE for anything that is not an authored communication, then
         routes what survives to cityPhoneNotify. Nothing is drawn on screen.
       • city.big()   — mode.js:240, same gate, straight to the phone's News app.
       • flashToast / flashHint / setObjective — systems/hud.js:33 routeCityText
         BLANKS the DOM element in city mode and forwards to the handset.
       • cityFeed     — city/hud.js:409 renderFeed() empties the element and
         sets display:none unconditionally.
     And mode.js's NOTE_KEYBIND (mode.js:91) drops any string carrying a key
     glyph outright — which is why this file's first-flight legend ("[B] tap:
     release · HOLD [B] … · [X] payload · LMB missiles") has never once been
     seen by anybody. Shouting louder cannot open a closed channel.

     What IS on screen while you fly is playeraircraft.js's #cityFlightHud
     instrument strip: altitude · speed · missiles · integrity. A bomb bay is
     ordnance state exactly like the missile count already sitting in it, so the
     payload belongs THERE — permanent, not a toast you have to catch.

     WHY THIS DOES NOT TOUCH playeraircraft.js: its drawHud() rewrites the
     element's textContent inside the order-12 updater; this file's B-2 updater
     is order 12.35, so appending here lands after it, every frame, forever. The
     HUD_MARK indexOf guard makes a frame where drawHud did NOT run a no-op
     instead of doubling the suffix. No element is created and no HUD doctrine
     is bent: this is the aircraft's own instrument line, in its own grammar. */
  const HUD_MARK = "  ✦";              // ✦ — this readout's own glyph
  let _payFlash = 0, _payTag = "", _b2Legend = 0, _lastPayTxt = "";
  const bombCine = {
    active: false, snap: false, kills0: 0, kills: 0,
    released: 0, impacts: 0,
    hasImpact: false, lastX: 0, lastY: 0, lastZ: 0,
  };
  function bombCineDeaths() {
    if (bombCine.active) {
      bombCine.kills = Math.max(bombCine.kills, Math.max(0, ((g && g.kills) | 0) - bombCine.kills0));
    }
    return bombCine.kills | 0;
  }
  function payloadFlash(tag, secs) { _payTag = tag || ""; _payFlash = secs || 2; }
  function payloadHudText(c) {
    const n = payloadCount(payload, c);
    return HUD_MARK + STORES[payload].name + " ×" + n +
      (_payFlash > 0 && _payTag ? "  " + _payTag : "") +
      (bombCine.active ? "   BOMB CAM · IMPACTS " + bombCine.impacts + " · DEATHS " + bombCineDeaths() : "") +
      // A 14 s legend, then silence. The permanent tutorial this repo bans is a
      // legend that never leaves; the owner cannot discover [X] any other way,
      // because the note that used to teach it is deleted upstream. Never on
      // touch — CLAUDE.md forbids key glyphs there, and the touch layer's own
      // pills (CBZ.strategicPayloadCycle / strategicBombHold) say the words.
      (_b2Legend > 0 && !CBZ.touchMode ? "   X:payload  B:drop (hold: carpet)  C:look back (hold)" : "");
  }
  // Append our group to the flight strip. Returns nothing; safe on every path.
  function drawPayloadHud(c, dt) {
    if (_payFlash > 0) _payFlash = Math.max(0, _payFlash - dt);
    if (_b2Legend > 0) _b2Legend = Math.max(0, _b2Legend - dt);
    if (CBZ.CONFIG.STRAT_PAYLOAD_FEEDBACK === false) return;
    if (typeof document === "undefined" || !document.getElementById) return;
    const el = document.getElementById("cityFlightHud");
    if (!el || el.style.display === "none") return;
    const t = el.textContent || "";
    if (t === _lastPayTxt || t.indexOf(HUD_MARK) >= 0) return;   // drawHud did not run this frame
    if (c) {
      const next = t + payloadHudText(c);
      if (next !== t) { _lastPayTxt = next; el.textContent = next; }
      return;
    }
    // NOT the B-2: the only thing worth saying here is why the bomb keys did
    // nothing, and only right after you pressed one (see the keydown handler).
    if (_payFlash > 0 && _payTag) {
      const next = t + HUD_MARK + _payTag;
      if (next !== t) { _lastPayTxt = next; el.textContent = next; }
    }
  }

  // ---- the falling ordnance: shapes + pools live in weapons/munitions.js ---
  // Mk-84 for the iron bomb, the Mk-84 + JDAM kit for the guided round, the
  // GBU-28 penetrator for the buster, the Mk-82 500 lb for a heavy bomber's
  // bay stick (playerair.js's B-52 cells); each a pooled, one-draw-call body
  // with its moving part (fuze vane / pop-out wings) dressed per frame below.
  const MU = CBZ.munitions;
  const BOMB_MUNITION = { bomb: "mk84", jdam: "jdam", buster: "gbu28", mk82: "mk82" };

  /* ==========================================================================
     CBZ.nukeWarhead(opts) — WHAT A NUCLEAR GRAVITY BOMB LOOKS LIKE.

     ONE model, THREE consumers (city/bunkers.js's vault rack, this file's
     falling round and armed device, systems/ordnance.js's nuclear kind). A
     weapon you pick up and the weapon you drop must be the same weapon.

     PROPORTIONS ARE REAL, then scaled ONCE. The reference is the B61 family:

         B61      length 3.58 m   diameter 0.338 m   ~320 kg   four tail fins
         B83      length 3.7 m    diameter 0.46 m

     A 10.6:1 pencil is unreadable at this game's scale, so the casing is
     drawn at L/D = 6.0 with the LENGTH 2.52 m and the DIAMETER thickened. That
     is a deliberate, named liberty; every other proportion is off the real
     article. The nose is a computed tangent ogive (munitions.kit.ogive).

     The casing is ONE cached, merged, vertex-coloured lathe + fins + bands +
     lugs (one draw call, built once); a caller's `len`/`rad` scale the mesh.

     opts:
       len, rad        casing length / body radius (defaults below).
       chute           build the ribbon-parachute assembly as a hidden child
                       (`group.userData.chute`) + its stowed pack. Flight only.
       lugs            draw the two lifting lugs (default true).
     (opts.mat / opts.geo are accepted and ignored: the body is one shared
     material now.)
     Returns a Group with the NOSE ALONG +X and the origin at mid-length, so a
     caller only ever writes rotation.y (bearing) and rotation.x (dive).
  ========================================================================== */
  const WH = {
    LEN: 2.52,          // casing length, metres (B61's 3.58 m at game scale)
    RAD: 0.21,          // body radius — L/D 6.0, see the note above
    NOSE: 0.62,         // ogive length: 0.246 of overall, the B61's own share
    TAIL: 0.30,         // boat-tail
    FIN_N: 4,           // cruciform, like every B61 mod
    FIN_SWEEP: 0.22,    // rad of leading-edge sweep
  };
  const WH_COL = {
    skin: 0xb9c0c7,     // the unpainted light-grey a stockpile weapon wears
    skinD: 0x7c838c,    // shadowed hardware: fins, tail kit, lugs
    band: 0xd4a017,     // yellow: the stencil / handling band
    arm: 0xb43a32,      // red: the arming band and the safing plate
    stencil: 0x2c3138,  // black stencilling plate
    chute: 0xd8d2c2,    // ribbon-chute canopy, undyed nylon/Kevlar
    chuteD: 0x8a8478,   // the woven ribbon slots
  };
  const _whGeo = {};
  function warheadGeo(lugs) {
    const key = lugs ? "lugs" : "bare";
    if (_whGeo[key]) return _whGeo[key];
    const K = MU.kit, L = WH.LEN, R = WH.RAD;
    const noseL = WH.NOSE, tailL = WH.TAIL, bodyL = L - noseL - tailL;
    const zt = -L / 2, zb = zt + tailL, zs = zb + bodyL;           // tail / body start / shoulder
    const P = [];
    P.push({ g: K.latheZ([[0, zt], [R * 0.78, zt], [R, zb]], 18), c: WH_COL.skinD });
    P.push({ g: K.latheZ([[R, zb], [R, zs]], 20), c: WH_COL.skin });
    P.push({ g: K.latheZ(K.ogive(R, noseL, zs, 10, 0.004).concat([[0, L / 2]]), 20), c: WH_COL.skin });
    // the RED arming band forward over the physics package, the YELLOW
    // handling band aft, the joint ring at the tail section
    P.push({ g: K.band(R, zb + bodyL * 0.72 - 0.058, zb + bodyL * 0.72 + 0.058, 1.035), c: WH_COL.arm });
    P.push({ g: K.band(R, zb + bodyL * 0.24 - 0.043, zb + bodyL * 0.24 + 0.043, 1.03), c: WH_COL.band });
    P.push({ g: K.band(R, zb - 0.01, zb + 0.05, 1.02), c: WH_COL.skinD });
    // the black stencil plate on the flank
    P.push({ g: K.box(0.012, R * 0.62, bodyL * 0.30, R * 0.975, 0, zb + bodyL * 0.5), c: WH_COL.stencil });
    // lifting lugs on the NATO 14 in spacing, scaled with the casing (±0.0497 L)
    if (lugs) for (const s of [-0.0497, 0.0497]) P.push({ g: K.box(0.07, 0.13, 0.10, 0, R + 0.055, zb + bodyL * 0.5 + s * L), c: WH_COL.skinD });
    // four swept fins in a cruciform, roots in the boat-tail
    const finC = L * 0.155, finS = R * 1.30, zc = zt + tailL * 0.55, sw = finS * Math.tan(WH.FIN_SWEEP);
    const r0 = R * 0.80, r1 = R * 0.86 + finS;
    K.fins(WH.FIN_N, [[r0, zc - finC / 2], [r0, zc + finC / 2], [r1, zc + finC / 2 - sw], [r1, zc - finC / 2 - sw * 0.35]], 0.028, Math.PI / 2)
      .forEach(function (g) { P.push({ g: g, c: WH_COL.skinD }); });
    // the tail-kit hoop joining the fin tips
    P.push({ g: K.latheZ([[R * 1.05, zt + 0.015], [R * 1.08, zt + 0.015], [R * 1.08, zt + 0.085], [R * 1.05, zt + 0.085]], 18), c: WH_COL.skinD });
    const geo = K.merge(P);
    geo.rotateY(Math.PI / 2);                 // nose +Z → +X
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    _whGeo[key] = geo;
    return geo;
  }
  // The ribbon chute's parts, built once. Canopy 1/3 true scale (2.4 m) so it
  // reads beside a 2.5 m casing; the rate it falls at is solved in retardFor().
  let _chute = null;
  function chuteParts() {
    if (_chute) return _chute;
    const canR = 1.20, canH = 0.62, canX = -1.55;
    const canMat = new THREE.MeshLambertMaterial({ color: WH_COL.chute, side: THREE.DoubleSide });
    const ribMat = new THREE.MeshLambertMaterial({ color: WH_COL.chuteD, side: THREE.DoubleSide });
    canMat._shared = ribMat._shared = true;
    const lineRun = -canX, skirtR = canR * 0.46;
    _chute = {
      canR: canR, canH: canH, canX: canX, canMat: canMat, ribMat: ribMat, skirtR: skirtR,
      splay: Math.atan2(skirtR, lineRun),
      can: new THREE.SphereGeometry(canR, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.5),
      hoops: [0.55, 0.85].map(function (k) {
        const rr = canR * Math.sqrt(Math.max(0.02, 1 - k * k));
        return { k: k, g: new THREE.CylinderGeometry(rr, rr, 0.05, 14, 1, true) };
      }),
      line: new THREE.BoxGeometry(Math.hypot(lineRun, skirtR), 0.022, 0.022),
      pack: new THREE.CylinderGeometry(WH.RAD * 0.74, WH.RAD * 0.62, 0.24, 12),
    };
    _chute.can._shared = _chute.line._shared = _chute.pack._shared = true;
    _chute.hoops.forEach(function (h) { h.g._shared = true; });
    return _chute;
  }
  CBZ.nukeWarhead = function (opts) {
    opts = opts || {};
    const L = +opts.len > 0 ? +opts.len : WH.LEN;
    const R = +opts.rad > 0 ? +opts.rad : WH.RAD;
    const gp = new THREE.Group();
    const body = new THREE.Mesh(warheadGeo(opts.lugs !== false), MU.material());
    body.scale.set(L / WH.LEN, R / WH.RAD, R / WH.RAD);
    body.castShadow = true; body.receiveShadow = true;
    gp.add(body);
    if (opts.chute) {
      const C = chuteParts(), x0 = -L / 2;
      const ch = new THREE.Group();
      // canopy: an upper hemisphere whose dome faces the airstream (aft)
      const can = new THREE.Mesh(C.can, C.canMat);
      can.scale.set(1, C.canH / C.canR, 1);
      can.rotation.z = Math.PI / 2;
      can.position.x = C.canX;
      ch.add(can);
      // the RIBBON SLOTS — two hoops of the darker weave
      for (let i = 0; i < C.hoops.length; i++) {
        const hoop = new THREE.Mesh(C.hoops[i].g, C.ribMat);
        hoop.rotation.z = Math.PI / 2;
        hoop.position.x = C.canX - C.canH * C.hoops[i].k;
        ch.add(hoop);
      }
      // six suspension lines splayed from the tail bridle to the skirt
      for (let i = 0; i < 6; i++) {
        const a = i * (Math.PI * 2 / 6);
        const ln = new THREE.Mesh(C.line, C.ribMat);
        ln.rotation.set(a, 0, Math.PI - C.splay);
        ln.position.set(C.canX * 0.5, Math.cos(a) * C.skirtR * 0.5, Math.sin(a) * C.skirtR * 0.5);
        ch.add(ln);
      }
      ch.visible = false;
      ch.position.x = x0;                              // streams off the tail
      ch.scale.setScalar(0.01);                        // packed until the snatch
      gp.add(ch);
      gp.userData.chute = ch;
      // the stowed pack, which is what you see before it streams
      const pack = new THREE.Mesh(C.pack, nukeMat(WH_COL.skinD));
      pack.rotation.z = -Math.PI / 2;
      pack.position.x = x0 - 0.10;
      gp.add(pack);
      gp.userData.chutePack = pack;
    }
    return gp;
  };

  function bombMesh(kind) {
    if (kind === "nuke") {
      /* CBZ.nukeWarhead builds nose-along-+X; every round in this file flies
         nose +Z. One outer Group with a single yaw reconciles them —
         RotY(-90 deg) maps +X onto +Z — so the flight attitude is unchanged. */
      const w = CBZ.nukeWarhead({ chute: true });
      const outer = new THREE.Group();
      w.rotation.y = -Math.PI / 2;
      outer.add(w);
      outer.userData.warhead = true;
      outer.userData.chute = w.userData.chute || null;
      outer.userData.chutePack = w.userData.chutePack || null;
      return outer;
    }
    return MU.acquire(BOMB_MUNITION[kind] || "mk84");
  }
  // a pooled body goes back to the pool; the nuclear round just leaves
  function dropBombMesh(o) {
    if (!o) return;
    if (o.userData && o.userData.munition) MU.release(o);
    else if (o.parent) o.parent.remove(o);
  }
  /* The flight body's own material pool. NOT CBZ.cmat: a cached city material
     is shared with static geometry the batcher may merge, and a falling bomb
     must never be able to hand one of those a different `side` or a different
     emissive. Pooled per colour, minted at most once each per session. */
  const _nukeMats = Object.create(null);
  function nukeMat(hex) {
    let m = _nukeMats[hex];
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: hex });
      m._shared = true;
      _nukeMats[hex] = m;
    }
    return m;
  }
  const bombs = [];                          // {mesh,kind,x0,y0,z0,vx,vy,vz,tau,t,sol,seek}
  /* ---- g. THE ONE CONSTANT every bomb in the game falls at ----------------
     Was 14 ("gamey-fast — reads right at flight alt"). It is the real 9.81
     now: a heavy bomber's stick from 900 m takes the 13.5 s a real one does,
     and the B-61's escape profile, the JDAM's glide budget and the buster's
     arrival speed are all solved against the same number. Nobody else types
     a g for a bomb: playerair.js leads its releases off CBZ.strategicFall
     (this solver), the walk prediction, the sortie's release timing and the
     bomb camera all evaluate the same arcs. */
  const GRAV = 9.81;
  /* ---- DRAG, KEPT CLOSED-FORM. A real low-drag bomb loses airspeed: by the
     time a Mk-82 from a B-52 at 200 m/s / 900 m hits, it has fallen ~190 m
     behind the aeroplane, and that lag is what makes a stick STREAM out
     behind and below the bomber instead of hanging in a vertical column under
     it (vacuum) — the look of every carpet-bombing photograph. Quadratic drag
     has no closed form with gravity; LINEAR drag does, so each iron bomb
     carries a time constant tau (dv/dt = g - v/tau):
         vx(t) = vx0·e^(-t/tau)            x(t) = x0 + vx0·tau·(1 - e^(-t/tau))
         vy(t) = -g·tau + (vy0 + g·tau)·e^(-t/tau)
         y(t)  = y0 - g·tau·t + tau·(vy0 + g·tau)·(1 - e^(-t/tau))
     g·tau is the terminal velocity. tau is fitted to the round's real drag at
     ~200 m/s (Cd ~0.3 on its diameter, its mass): Mk-82 241 kg / 0.273 m
     -> ~1.9 m/s^2 of drag -> tau ~100 s; Mk-84 925 kg / 0.458 m -> ~140 s;
     the 13.6 t MOP barely notices the air. The landing time is the root of a
     concave y(t): Newton from the vacuum root, converged in 2-3 steps, ONCE
     at release — per frame the bomb is still a pure evaluation.
     The JDAM flies its own steered parabola (its fins fly out the drag) and
     the B61's ballistic leg is the dense casing the RET block measures at
     1.045x vacuum over kilometres, so neither carries a tau. */
  const DRAG_TAU = { mk82: 100, bomb: 140, buster: 420 };
  function tauOf(kind) { return DRAG_TAU[kind] || 0; }
  const GLIDE_AUTH = 55;                             // JDAM cross-range authority, m/s of correction
  const REAIM = 0.35;                                // seconds between guided aimpoint re-solves
  /* Live ordnance in the air. EVERY released round is a record that flies its
     clock to its solved impact (records are a few numbers each); the quality
     tier only caps how many are DRAWN. It used to cap the records, and over
     the cap a release detonated the instant it left the bay — harmless for a
     B-2's four-bomb stick, but a B-52 cell's 81 Mk-82s would have gone off
     in the bombers' faces, 13 s early and 2.5 km short. A round over the
     draw cap still falls on time, it is just not drawn; RECORD_CAP is only a
     runaway guard. A Mk-82 is two draw calls (body + fuze vane). */
  function bombCap() { return Math.max(8, Math.round(CBZ.qScale ? CBZ.qScale(24, 96) : 96)); }
  const RECORD_CAP = 600;
  let _drawn = 0;                                    // rounds in `bombs` with a mesh

  /* ---- BALLISTICS, SOLVED — not integrated -------------------------------
     The old sim stepped `vy -= GRAV*dt` every frame and asked "have I hit the
     ground yet"; predictWalk() then guessed the SAME fall with a DIFFERENT
     formula (sqrt(2h/g), which throws away the release vy entirely), so the
     carpet-walk dust and the actual craters disagreed by metres. Both are gone.

     y(t) = y0 + vy·t − ½g·t² (or its drag form above), so the landing time is
     the positive root of y(t) = ys. Solving it at RELEASE means the impact
     point, the impact TIME and the impact SPEED are all known the instant the
     bomb leaves the bay. That is what buys, for free:
       • the dust walk lining up with the craters (cityBombWalk takes a `delay`)
       • a strike flight's lead (playerair.js asks CBZ.strategicFall)
       • the kinetic law (the buster is priced by the speed it actually arrives at)
     Per-frame the bomb is then a pure evaluation — no integration, no drift.
     ---------------------------------------------------------------------- */

  // Highest SOLID surface under (x,z): terrain, a roof/platform, or a bunker
  // berm. One answer, used by the solver and by the run's predicted walk, so
  // the two can never disagree again.
  function surfaceAt(x, z, fromY) {
    let s = 0;
    try {
      s = CBZ.groundAt ? CBZ.groundAt(x, z, fromY == null ? 600 : fromY)
        : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0);
    } catch (e) { s = 0; }
    if (!isFinite(s)) s = 0;
    if (CBZ.strategicBunkerHit) {
      const bk = CBZ.strategicBunkerHit(x, z);
      if (bk && bk.moundTop > s) s = bk.moundTop;      // burst ON the berm, not inside it
    }
    return s;
  }

  const T_MAX = 90;                                  // s — never leave one in the sky
  // the time to fall `h` metres from a release vertical speed `vy` (+ up),
  // under g alone (tau 0) or with linear drag tau
  function fallTime(h, vy, tau) {
    h = Math.max(0, h);
    const disc = vy * vy + 2 * GRAV * h;
    let t = disc <= 0 ? 0 : (vy + Math.sqrt(disc)) / GRAV;
    if (!(t > 0) || !isFinite(t)) return 0;
    if (tau > 0) {
      // Newton on f(t) = y(t) - ys, concave and falling: from the vacuum root
      // (short of the drag root) the first step overshoots and the rest walk
      // back monotonically
      const gT = GRAV * tau, A = vy + gT;
      for (let i = 0; i < 8; i++) {
        const u = -Math.expm1(-t / tau);
        const f = h - gT * t + tau * A * u;
        const fp = -gT + A * (1 - u);                   // vy(t) < 0
        if (!(fp < -1e-6)) break;
        const d = f / fp;
        t -= d;
        if (!(t > 0)) { t = 0; break; }
        if (Math.abs(d) < 1e-5) break;
      }
    }
    return t > T_MAX ? T_MAX : t;
  }
  // horizontal carry of a store `t` seconds after release, per m/s it left with
  function carryK(t, tau) { return tau > 0 ? tau * -Math.expm1(-t / tau) : t; }

  // The closed form. `ys` depends on where it lands, so the surface sample is
  // iterated 3x — it converges on the first pass over flat ground and still
  // lands honestly on a roof or a berm. `kind` picks the round's drag.
  function solveFall(x0, y0, z0, vx, vy, vz, kind) {
    const tau = tauOf(kind);
    let ys = surfaceAt(x0, z0, y0), t = 0, hx = x0, hz = z0;
    for (let i = 0; i < 3; i++) {
      t = fallTime(y0 - ys, vy, tau);
      const k = carryK(t, tau);
      hx = x0 + vx * k; hz = z0 + vz * k;
      const ns = surfaceAt(hx, hz, y0);
      if (Math.abs(ns - ys) < 0.05) { ys = ns; break; }
      ys = ns;
    }
    const E = tau > 0 ? Math.exp(-t / tau) : 1;
    const vyImp = tau > 0 ? -GRAV * tau + (vy + GRAV * tau) * E : vy - GRAV * t;
    return { t: t, x: hx, y: ys, z: hz, speed: Math.hypot(vx * E, vyImp, vz * E) };
  }

  /* ==========================================================================
     THE RETARDED FALL — a parachute, solved, not integrated.

     RESEARCH. The B61 has three selectable delivery options and the choice is
     made by PROFILE, not by taste:
       • FREE-FALL / ballistic — a high release. The fall time alone is the
         aircraft's escape. Little Boy: released at 9,470 m, burst at 600 m,
         8,870 m of fall in a measured 44.4 s. The vacuum answer for that drop
         is sqrt(2h/g) = sqrt(2*8870/9.81) = 42.5 s, so a dense streamlined
         casing falls at 1.045x the vacuum time over kilometres — drag is
         almost irrelevant and the closed-form parabola above is honest.
         (Fat Man agrees: 8,800 m released, 503 m burst, 43 s.)
       • RETARDED — a ribbon chute is streamed so the delivery aircraft can
         out-run its own weapon from a LOW release, where the fall time alone
         would not clear it. Mod-11 canopy 24 ft = 7.3 m; terminal velocity
         under it is 15.3 m/s (the drag balance is worked in CBZ.nukeWarhead)
         against a ~340 m/s free-fall terminal — a 22:1 retard.
       • LAYDOWN — chute, ground contact, then a fuze delay of tens of seconds
         while the aircraft leaves. That is the GROUND route in section 5,
         not this one.

     SO THE CHUTE IS NOT ALWAYS DEPLOYED, AND THE RULE IS THE REAL RULE:
     stream it only when the ballistic fall does not already buy the escape.

     THE ESCAPE NUMBER targets the aircraft-threatening 5 psi contour, not the
     much wider 1 psi broken-glass contour:
         severe 5 psi radius  = the bus's nuclear field       = 1,109 m
         bomber speed         = the airliner/heavy row vmax   =   105 m/s
         => straight-line clear time                           = 10.56 s
     A modest roll-out margin makes the profile target 12.0 s. The blast then
     still needs about two seconds to propagate to the departing aircraft.
     Above the altitude where free-fall already takes 12 s the chute stays stowed and
     the round is a plain ballistic drop, exactly like the high-release
     profile above. At the real g that crossover is h = 0.5*9.81*12^2 = 706 m.

     THE CANOPY'S DESCENT RATE IS THEN SOLVED PER DROP, not typed:
         t0  = 2.8 s of clean fall before the canopy is streamed (the real
               sequence lets the weapon separate and stabilise first)
         h0  = 0.5*g*t0^2 + eject*t0 = 0.5*9.81*7.84 + 1.5*2.8 = 42.7 m
         v0  = g*t0 + eject = 29.0 m/s at the moment of the snatch
         vt  = (h - h0) / (T_ESCAPE - t0)
     Clamped to [16, 70] m/s so it can never become a fiction in either
     direction, and a canopy is only ever streamed where it BITES: its solved
     vt must sit under 0.92*v0, the speed the weapon already has — a "chute"
     that accelerates its own bomb is worse than no chute. Where the weapon is
     still too slow off the ejector for that (a 300 m release wants 28 m/s
     against 29 m/s at 2.8 s), the stream simply waits, a tenth of a second
     at a time, until it does (3.0 s there; 7.6 s from 600 m, where the
     canopy only trims the last few hundred metres). (At the old gamey g of
     14 every release from 420 m to the crossover fell ballistic and short
     of the escape, the 600 m row below read 9.4 s; that gap is closed.)

     The chute phase is still CLOSED FORM, which is this file's whole
     doctrine. Velocity approaches vt exponentially with time constant tau,
     so with d = t - t0:
         v(d) = vt + (v0 - vt) e^(-d/tau)
         y(d) = y0 - vt*d - tau*(v0 - vt)(1 - e^(-d/tau))
     y is strictly decreasing, so the impact time is one bracketed bisection
     — 28 halvings of a 60 s bracket is 2e-7 s, run ONCE at release. The
     horizontal leg decays on the same tau (a canopy kills cross-range too),
     which is what makes a retarded round land where the aircraft was rather
     than downrange of it.

     MEASURED (CBZ.strategicState().delivery), across the release band (agl /
     profile / fall s / deploy s / canopy vt / how far a 105 m/s bomber is
     when it goes off):

        80 m  chute       4.77 s   2.8 s   16 m/s      501 m
       150 m  chute       9.14 s   2.8 s   16 m/s      960 m
       300 m  chute      11.95 s   3.0 s   28 m/s    1,255 m
       600 m  chute      11.96 s   7.6 s   69 m/s    1,255 m
       706 m  ballistic  12.15 s     —       —      1,275 m   <- crossover
     1,200 m  ballistic  15.79 s     —       —      1,658 m

     ONE HONEST LIMIT, left in on purpose. Below ~200 m the delivery cannot
     reliably clear the severe-pressure contour before the delayed shock
     catches it: the canopy is already at its VT_MIN floor and there is not
     enough sky left. That is the real laydown problem, not a bug, and it is
     why the bay already refuses a release under 14 m AGL.
  ========================================================================== */
  const RET = {
    T_ESCAPE: 12.0,     // s — clear the 1,109 m / 5 psi contour at 105 m/s
    T0: 2.8,            // s — clean fall before the canopy is streamed
    TAU: 0.45,          // s — the snatch; the exponential's time constant
    VT_MIN: 16,         // m/s — a canopy this small cannot do better
    VT_MAX: 70,         // m/s — past this it is not retarding anything
    BITE: 0.92,         // refuse a "retard" that is not one
  };
  // null => this round falls ballistically (the high-release profile).
  function retardFor(kind, y0, vy, ys) {
    if (kind !== "nuke" || CBZ.CONFIG.NUKE_FX_V2 === false) return null;
    const h = y0 - ys;
    if (!(h > 0)) return null;
    // the free fall already buys the escape: the canopy stays stowed
    if (fallTime(h, vy, 0) >= RET.T_ESCAPE) return null;
    // the canopy is streamed at the EARLIEST moment after the clean-fall
    // separation (T0) at which it genuinely retards — its solved descent rate
    // under the speed the weapon already has. A weapon still slow off the
    // ejector waits a little longer, so the snatch is always a snatch
    for (let i = 0; RET.T0 + i * 0.1 < RET.T_ESCAPE - 0.5; i++) {
      const t0 = Math.round((RET.T0 + i * 0.1) * 10) / 10;
      // the weapon must still BE in the air when the canopy is due
      const h0 = 0.5 * GRAV * t0 * t0 - vy * t0;
      if (h0 >= h) return null;                        // it lands before deploy
      const v0 = GRAV * t0 - vy;                       // downward speed at deploy
      if (!(v0 > 0)) continue;
      const vt = Math.max(RET.VT_MIN, Math.min(RET.VT_MAX, (h - h0) / (RET.T_ESCAPE - t0)));
      if (vt < v0 * RET.BITE) return { t0: t0, vt: vt, tau: RET.TAU, v0: v0, y0: y0 - h0, x0: 0, z0: 0, hx: 0, hz: 0 };
    }
    return null;
  }
  // Fill in the deploy-point position/impact time for a solved retard. `bal`
  // is the round's own BALLISTIC solve, which already found the surface.
  function solveRetard(b, ret, bal) {
    ret.x0 = b.x0 + b.vx * ret.t0;
    ret.z0 = b.z0 + b.vz * ret.t0;
    const ys = bal.y;
    const dv = ret.v0 - ret.vt;
    function yAt(d) {
      const e = Math.exp(-d / ret.tau);
      return ret.y0 - ret.vt * d - ret.tau * dv * (1 - e);
    }
    // BISECTION on a strictly decreasing function. lo is above the surface by
    // construction (retardFor refused otherwise); grow hi until it is below.
    let lo = 0, hi = 4;
    while (yAt(hi) > ys && hi < 60) hi *= 2;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) * 0.5;
      if (yAt(mid) > ys) lo = mid; else hi = mid;
    }
    const d = (lo + hi) * 0.5;
    const e = Math.exp(-d / ret.tau);
    const vyImp = -(ret.vt + dv * e);
    const hk = ret.tau * (1 - e);                      // horizontal decay integral
    ret.hx = ret.x0 + b.vx * hk;
    ret.hz = ret.z0 + b.vz * hk;
    return {
      t: ret.t0 + d, x: ret.hx, y: ys, z: ret.hz,
      speed: Math.hypot(b.vx * e, vyImp, b.vz * e),
    };
  }

  // GUIDED SOLVE. A JDAM is an INS/GPS bomb: it steers to an AIMPOINT, it does
  // not chase like a missile. So the guidance is one BENT PARABOLA, not a
  // per-frame homing integration — fall to the target's altitude, then set the
  // horizontal leg so the bomb ARRIVES there, clamped to a real cross-range
  // authority (a kit can correct a few hundred metres, not fly to the horizon).
  // Target acquisition is still lockon.js's CBZ.lockonMissileSeek — the ONE
  // targeting system in the game. Only the flight solver is ours.
  function solveGuided(x0, y0, z0, vx, vy, vz, tgt) {
    const disc = vy * vy + 2 * GRAV * Math.max(0, y0 - tgt.y);
    let t = disc <= 0 ? 0 : (vy + Math.sqrt(disc)) / GRAV;
    if (!(t > 0.2) || !isFinite(t)) return null;       // no time left to correct
    let nvx = (tgt.x - x0) / t, nvz = (tgt.z - z0) / t;
    const dx = nvx - vx, dz = nvz - vz, d = Math.hypot(dx, dz);
    if (d > GLIDE_AUTH) { nvx = vx + dx / d * GLIDE_AUTH; nvz = vz + dz / d * GLIDE_AUTH; }
    const vyImp = vy - GRAV * t;
    return {
      vx: nvx, vz: nvz,
      sol: { t: t, x: x0 + nvx * t, y: tgt.y, z: z0 + nvz * t, speed: Math.hypot(nvx, vyImp, nvz) },
    };
  }

  // where the round is at local time t on its parabola (pure evaluation).
  // With a streamed canopy the arc has TWO closed-form legs — see the block
  // above — and this is still one evaluation, never an integration.
  function bombAt(b, t, out) {
    const R = b.ret;
    if (R && t > R.t0) {
      const d = t - R.t0, e = Math.exp(-d / R.tau), dv = R.v0 - R.vt;
      const hk = R.tau * (1 - e);
      out.x = R.x0 + b.vx * hk;
      out.y = R.y0 - R.vt * d - R.tau * dv * (1 - e);
      out.z = R.z0 + b.vz * hk;
      out.vy = -(R.vt + dv * e);
      out.vx = b.vx * e; out.vz = b.vz * e;
      return out;
    }
    const tau = b.tau || 0;
    if (tau > 0) {                                    // linear drag (the DRAG_TAU block)
      const u = -Math.expm1(-t / tau), gT = GRAV * tau, A = b.vy + gT;
      out.x = b.x0 + b.vx * tau * u;
      out.y = b.y0 - gT * t + tau * A * u;
      out.z = b.z0 + b.vz * tau * u;
      out.vy = -gT + A * (1 - u);
      out.vx = b.vx * (1 - u); out.vz = b.vz * (1 - u);
      return out;
    }
    out.x = b.x0 + b.vx * t;
    out.y = b.y0 + b.vy * t - 0.5 * GRAV * t * t;
    out.z = b.z0 + b.vz * t;
    out.vy = b.vy - GRAV * t;
    out.vx = b.vx; out.vz = b.vz;
    return out;
  }
  const _bp = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };

  // THE BAY, in world space. localToWorld off the actual model is exact and
  // banks with the aircraft. The B-2 names its own (makeB2: under the rotary
  // launcher, measured off the unit's bay); another airframe (a B-52) names
  // its own on the record; the fallback is a belly point over the wheels.
  const BAY_LOCAL = new THREE.Vector3(0, 1.0, 0.35);
  const _bayWorld = new THREE.Vector3();
  function bayPoint(c) {
    const grp = c && c.group;
    if (grp && grp.localToWorld) {
      const bl = (c && c.bayLocal) || (grp.userData && grp.userData.bayLocal) || BAY_LOCAL;
      try { return grp.localToWorld(_bayWorld.copy(bl)); } catch (e) {}
    }
    return _bayWorld.set(c.pos.x, c.pos.y + 0.6, c.pos.z);
  }

  /* ---- THE HELD-C SHOT ----------------------------------------------------
     Strategic weapons publish a shot; systems/camera.js remains the only code
     that writes the camera transform. The lens sits ahead and off one wing,
     looking BACK through the B-2 toward the falling stick and then the latest
     impact. Its lifetime is literal input state: hold C and the shot exists;
     release C and the normal chase camera resumes on the next camera tick.

     Deaths are the canonical game.kills delta. We do not estimate victims from
     the blast radius and we do not wrap a kill function: if the shared death
     bus has not confirmed a kill, this number does not move.                 */
  const _bombCinePoint = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const _bombCineView = {
    active: false, snap: false,
    x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 52,
  };
  function startBombCine(c) {
    if (CBZ.CONFIG.STRAT_BOMB_CINEMATIC === false || !c) return false;
    if (bombCine.active) return true;                 // extend one continuous run/re-hold
    bombCine.active = true;
    bombCine.snap = true;
    bombCine.kills0 = (g && g.kills) | 0;
    bombCine.kills = 0;
    bombCine.released = 0;
    bombCine.impacts = 0;
    bombCine.hasImpact = false;
    bombCine.lastX = c.pos.x;
    bombCine.lastY = c.pos.y;
    bombCine.lastZ = c.pos.z;
    return true;
  }
  function stopBombCine() {
    if (!bombCine.active) return;
    bombCineDeaths();
    bombCine.active = false;
    bombCine.snap = false;
  }
  function bombCineRelease() {
    if (bombCine.active) bombCine.released++;
  }
  function bombCineImpact(b) {
    if (!bombCine.active || !b || !b.sol) return;
    bombCine.impacts++;
    bombCine.hasImpact = true;
    bombCine.lastX = b.sol.x;
    bombCine.lastY = b.sol.y;
    bombCine.lastZ = b.sol.z;
  }
  function tickBombCine(c) {
    if (!bombCine.active) return;
    bombCineDeaths();
    if (CBZ.CONFIG.STRAT_BOMB_CINEMATIC === false || !c || !g ||
        g.mode !== "city" || (CBZ.player && CBZ.player.dead) || !_bombCamHeld) {
      stopBombCine();
    }
  }
  CBZ.aircraftCinematicView = function () {
    const c = flyingB2();
    if (!bombCine.active || !c || CBZ.CONFIG.STRAT_BOMB_CINEMATIC !== true) return null;
    if (!bombs.length && !bombCine.hasImpact) return null;
    const hd = c.heading || 0;
    const fx = Math.sin(hd), fz = Math.cos(hd);
    const rx = Math.cos(hd), rz = -Math.sin(hd);
    const span = Math.max(34, (c.sourceRec && c.sourceRec.footW) || 52);
    const ahead = Math.max(68, Math.min(96, span * 1.5));
    const side = Math.max(10, Math.min(18, span * 0.26));
    const up = Math.max(17, Math.min(25, span * 0.38));
    _bombCineView.x = c.pos.x + fx * ahead + rx * side;
    _bombCineView.y = c.pos.y + up;
    _bombCineView.z = c.pos.z + fz * ahead + rz * side;

    if (bombCine.hasImpact) {
      _bombCineView.lx = bombCine.lastX;
      _bombCineView.ly = bombCine.lastY + 6;
      _bombCineView.lz = bombCine.lastZ;
    } else {
      let next = null, remain = Infinity;
      for (let i = 0; i < bombs.length; i++) {
        const b = bombs[i], r = b.sol.t - b.t;
        if (r < remain) { remain = r; next = b; }
      }
      if (next) {
        bombAt(next, Math.min(next.t, next.sol.t), _bombCinePoint);
        _bombCineView.lx = _bombCinePoint.x;
        _bombCineView.ly = _bombCinePoint.y;
        _bombCineView.lz = _bombCinePoint.z;
      } else {
        _bombCineView.lx = c.pos.x - fx * 70;
        _bombCineView.ly = c.pos.y - 28;
        _bombCineView.lz = c.pos.z - fz * 70;
      }
    }
    _bombCineView.active = true;
    _bombCineView.snap = bombCine.snap;
    bombCine.snap = false;
    return _bombCineView;
  };

  /* ---- STRAIGHT DOWN — the release velocity, once ------------------------
     OWNER: "bombs should drop straight down."

     This file used to type the release triple TWICE — once in dropPayload and
     once in predictWalk — and its own header already tells the story of what
     happens when the round and the prediction of the round are written by two
     different lines: the walk FX and the craters landed metres apart and the
     beat read as two separate events. So both now ask ONE function, and that
     function is aircraft.js's CBZ.ordnanceDropVel, which owns the law for every
     bomb bay in the game (BOMBS_DROP_STRAIGHT).

     GUIDED KITS KEEP A LITTLE MORE. A JDAM's whole cross-range budget is
     measured FROM its release velocity (solveGuided clamps the correction to
     GLIDE_AUTH m/s away from it), so a kit released with literally nothing to
     work with can only steer within that one cone. RESIDUAL_GUIDED 0.22 leaves
     the tail kit real authority while still arriving near-vertically — you must
     be roughly OVER the target, which is the owner's point, instead of gliding
     in from a kilometre out.

     DEGRADE-SAFE (BLOCK LAW rule 2): with aircraft.js absent this falls back to
     the exact ballistic triple this file wrote before the migration.          */
  const EJECT_MS = 1.5;                    // the bay physically pushes it down
  const RESIDUAL_GUIDED = 0.22;            // a tail kit needs SOME energy to steer with
  const _rv = { vx: 0, vy: 0, vz: 0 };
  function releaseVel(c, kind) {
    if (CBZ.ordnanceDropVel) {
      try {
        return CBZ.ordnanceDropVel("strategic:bay-release", c, _rv, {
          eject: EJECT_MS,
          residual: kind === "jdam" ? RESIDUAL_GUIDED : undefined,
        });
      } catch (e) {}
    }
    _rv.vx = c.vx || 0; _rv.vy = (c.vy || 0) - EJECT_MS; _rv.vz = c.vz || 0;
    return _rv;
  }
  // Lock acquisition through the same law, so this bay and the missile rails
  // ask lockon.js the identical question. Reads CBZ.* live (childsafe.js wraps
  // these) and keeps the undefined/null/value contract: undefined ⇒ system off
  // ⇒ this weapon has no legacy acquire of its own ⇒ dumb, which is honest.
  function ordSeek(site) {
    if (CBZ.ordnanceSeek) {
      try { return CBZ.ordnanceSeek(site, {}) || null; } catch (e) { return null; }
    }
    if (CBZ.lockonMissileSeek) { try { return CBZ.lockonMissileSeek() || null; } catch (e) {} }
    return null;
  }
  // Declared at LOAD so the ordnance census counts what the world is WIRED with.
  if (CBZ.ordnanceSite) {
    try {
      CBZ.ordnanceSite("strategic:bay-release", "bomb");
      CBZ.ordnanceSite("strategic:called-strike", "bomb");
      CBZ.ordnanceSite("strategic:jdam", "missile");
    } catch (e) {}
  }

  function dropPayload(force) {
    const c = flyingB2();
    if (!c || !g || g.mode !== "city") return false;
    // bomber discipline: a release on the deck detonates under your own tail
    const agl = c.pos.y - (CBZ.floorAt ? CBZ.floorAt(c.pos.x, c.pos.z) : 0);
    // A REFUSED RELEASE IS THE SAME BUG AS THE INVISIBLE PAYLOAD SWITCH: both
    // notes below are deleted upstream (mode.js phoneWorthy), so [B] simply did
    // nothing and read as a broken key. The strip is the surface that works.
    if (agl < 14) { if (!force) { payloadFlash("TOO LOW · CLIMB", 1.8); note("You're too low. Climb before you drop.", 1.4); } return false; }
    if (!payloadAvailable(payload, c)) { cyclePayload(); if (!payloadAvailable(payload, c)) { if (!force) { payloadFlash("BAY EMPTY", 1.8); note("Bay's empty.", 1.2); } return false; } }
    if (c._dropCD > 0) return false;
    const kind = payload;
    if (kind === "bomb") c.bombAmmo--;
    else if (kind === "jdam") c.jdamAmmo--;
    else if (kind === "cluster" || kind === "napalm") c[kind + "Ammo"]--;
    else if (kind === "buster") { if (!invTake("Bunker Buster")) return false; }
    else if (kind === "nuke") c.nukeAmmo--;
    c._dropCD = kind === "bomb" ? 0.2 : kind === "jdam" ? 0.6 : 1.4;
    _bayT = 1.3;                                     // bay doors swing for the release

    // THE RELEASE VELOCITY IS NOT OURS TO INVENT — releaseVel() (below) is the
    // ONE answer, shared with predictWalk so the dust line and the craters can
    // never disagree, and owned by aircraft.js's ordnance law so "straight down"
    // is a single flag for every bomb bay this game will ever grow.
    releaseStore(kind, bayPoint(c), releaseVel(c, kind), { cine: true, crime: c.pos });
    if (c.group && c.group.userData.b2Spend) c.group.userData.b2Spend();   // off the launcher
    return true;
  }

  /* ---- THE RELEASE, AND IT IS THE ONLY ONE --------------------------------
     Everything from "the store has left the bay" onward: the closed-form
     solve, the retard/parachute decision, the tumble, the guided re-solve, the
     over-cap snap and the mesh. It was the tail of dropPayload(), which is
     gated on flyingB2() — i.e. on the PLAYER being at the controls. That gate
     is correct for a keypress and wrong for everything else, and it is the
     reason this file could describe a called sortie but never fly one: the
     called path had to fake the whole delivery on the ground (calledStrike →
     cityBombWalk) because it had no way to put a real weapon in the air.

     Split out, the file's own stated law finally holds for a THIRD route.
     Whether the bomb leaves the bay because you pressed [B] or because a
     garrison bomber flew a strike you ordered, it is the same arc, the same
     parachute, the same impact solve and the same nukeDetonate — not a second
     implementation that will drift.

       releaseStore(kind, p, rv, opts) -> the bomb record, or null

     `p` is the world release point, `rv` the release velocity ({vx,vy,vz});
     both come from bayPoint()/releaseVel() so a caller never invents either.
     opts.cine  — publish the held-C shot (the player's camera; a called sortie
                  has no business seizing it)
     opts.crime — {x,z} to bill "shots fired" at, or falsy for none (an ordered
                  strike is billed once, by nukeDetonate, as terrorism)
     opts.age   — seconds the store has ALREADY been falling: a stick rippled
                  faster than the frame rate (a B-52's 27 Mk-82s in under a
                  second) lets each one go at its exact release point and
                  instant, not at the frame boundary
     ---------------------------------------------------------------------- */
  CBZ.strategicRelease = function (kind, p, rv, opts) {   // probe/tooling handle
    return releaseStore(kind, p, rv, opts || {});
  };
  function releaseStore(kind, p, rv, opts) {
    opts = opts || {};
    const nowMs = performance.now();
    const b = {
      mesh: null, kind: kind, t: 0, t0: nowMs, _lastMs: nowMs, reaim: 0, seek: null,
      x0: p.x, y0: p.y, z0: p.z,
      vx: rv.vx, vy: rv.vy, vz: rv.vz, tau: tauOf(kind),
      // carried to resolveImpact so the blame survives the fall (undefined on
      // the piloted path, which is what keeps that path byte-identical)
      by: opts.by, byPlayer: opts.byPlayer,
      // remote visual-only bombs fly the arc and vanish silently while "boom"
      // handles the synchronized impact
      remote: !!opts.remote, noImpact: !!opts.noImpact,
      // an act of STATE (a President's order, an enemy air force): the bus
      // still does every bit of damage, but nukeDetonate bills no street
      // crime to the player for it (city/warroom.js owns those consequences)
      stateAct: !!opts.stateAct, sortie: opts.sortie, bunkerOrder:opts.bunkerOrder,
    };
    b.sol = solveFall(b.x0, b.y0, b.z0, b.vx, b.vy, b.vz, kind);
    /* THE DELIVERY PROFILE, chosen the way a real one is: ballistic unless the
       free fall does not already buy the aircraft its escape (see retardFor).
       Solved HERE, at release, so the impact point/time/speed the whole file
       hangs off — the walk delay, the over-cap snap, the cinematic's aim —
       stay one number that nothing has to re-derive. */
    b.ret = retardFor(kind, b.y0, b.vy, b.sol.y);
    if (b.ret) b.sol = solveRetard(b, b.ret, b.sol);
    // Release tumble: a store leaves the bay with residual pitch/yaw and
    // settles nose-down within about a second. `spin` is the amplitude and
    // `phase` de-syncs successive rounds. Runtime-only, so a plain rng is
    // legal here (this is not a build path) — but it is derived from the
    // release position instead, which keeps a replay identical for free.
    b.tumble = 1.0;
    b.age = 0;
    const ago = opts.age > 0 ? Math.min(+opts.age, 0.5) : 0;
    b.phase = ((Math.abs(b.x0 * 12.9898 + b.z0 * 78.233) * 43758.5453) % 1) * 6.2832;

    // GUIDED: acquisition is lockon.js's — asked through the shared ordnance
    // law so this bay speaks the RPG's sentence — and the solve is ours (see
    // solveGuided). Undefined (lock-on disabled) or null (no red lock) leaves
    // the bomb dumb, which is the honest outcome: a JDAM with no aimpoint IS a
    // dumb bomb, and under BOMBS_DROP_STRAIGHT a dumb bomb now falls vertically.
    if (kind === "jdam") {
      b.seek = ordSeek("strategic:jdam") || null;
      reaimGuided(b);
    }
    if (opts.cine) bombCineRelease();

    sfx("whoosh", { pitch: 0.8, volume: 0.5 });
    // dropping ordnance on the city is a crime the moment it leaves the bay.
    // An ORDERED sortie passes no point and is billed once, as terrorism, by
    // nukeDetonate — the same charge sheet, not a second one.
    if (opts.crime && CBZ.cityCrime) {
      try { CBZ.cityCrime(kind === "bomb" ? 120 : 200, { x: opts.crime.x, z: opts.crime.z, type: "shots-fired" }); } catch (e) {}
    }

    // A RUNAWAY GUARD, not a budget: only past RECORD_CAP live rounds does a
    // release snap straight to its end state (possible BECAUSE the ballistics
    // are closed-form). The draw budget is bombCap(), below.
    if (bombs.length >= RECORD_CAP) { if (!b.noImpact) resolveImpact(b); return b; }
    b.t = ago; b.age = ago;
    if (!opts.remote && CBZ.net && CBZ.net.onBombDrop) {
      try { CBZ.net.onBombDrop(b); } catch (e) {}
    }

    // OVER THE DRAW CAP, or A MESH THAT FAILS TO BUILD, NEVER EATS THE WEAPON:
    // the round still flies its solved arc and resolves on time, it just is
    // not drawn
    if (_drawn < bombCap()) { try { b.mesh = bombMesh(kind); } catch (e) { b.mesh = null; } }
    if (b.mesh) {
      _drawn++;
      b.mesh.rotation.order = "YXZ";                 // yaw then pitch — nose tracks the arc
      bombAt(b, b.t, _bp);
      b.mesh.position.set(_bp.x, _bp.y, _bp.z);
      b.mesh.rotation.set(0, Math.atan2(b.vx, b.vz), 0);
      if (CBZ.scene) CBZ.scene.add(b.mesh);
    }
    bombs.push(b);
    return b;
  }
  function dropRound(b) {
    if (b.mesh) { dropBombMesh(b.mesh); b.mesh = null; _drawn = Math.max(0, _drawn - 1); }
  }
  function dropAllRounds() {
    for (const b of bombs) { b.abandoned = true; dropRound(b); }
    bombs.length = 0;
    _drawn = 0;
  }

  // Re-solve a guided round onto its (possibly moved) aimpoint from wherever
  // it is right now. Resetting the parabola's ORIGIN each time is what keeps
  // this closed-form: the bomb is always on exactly one analytic arc.
  function reaimGuided(b) {
    if (!b.seek) return;
    let t = null;
    try { t = b.seek(); } catch (e) { t = null; }
    if (!t) { b.seek = null; return; }                 // target died/left: go ballistic
    if (b.sol && b._lastAimX != null) {
      const dx = t.x - b._lastAimX, dy = (t.y || 0) - b._lastAimY, dz = t.z - b._lastAimZ;
      if (dx * dx + dy * dy + dz * dz < 1.0) { b.reaim = REAIM; return; }
    }
    bombAt(b, b.t, _bp);
    const gd = solveGuided(_bp.x, _bp.y, _bp.z, b.vx, _bp.vy, b.vz, t);
    if (!gd) { b.seek = null; return; }
    b._lastAimX = t.x; b._lastAimY = t.y || 0; b._lastAimZ = t.z;
    b.x0 = _bp.x; b.y0 = _bp.y; b.z0 = _bp.z;
    b.vy = _bp.vy; b.vx = gd.vx; b.vz = gd.vz;
    b.t = 0; b.reaim = REAIM;
    b.sol = gd.sol;
  }

  // ONE impact resolution, shared by the flying path and the over-cap snap.
  // Every branch ends in CBZ.detonate — the bus owns the fan-out, the row owns
  // the numbers, and {mass, speed} hands it the motion so the kinetic law can
  // price the hit (inert on rows with refE 0, which is every chemical warhead).
  function resolveImpact(b) {
    if (!g || g.mode !== "city") return;
    const s = b.sol;
    bombCineImpact(b);
    // a roof hit blooms ON the roof; ground level gets a little standoff
    const iy = s.y > 2.5 ? s.y : Math.max(0.6, s.y) + 1.0;
    if (b.kind === "buster") { resolveBuster(s.x, s.z, s.y, b.vx, b.vz, s.speed, b); return; }
    // ATTRIBUTION RIDES WITH THE WEAPON. b.by/b.byPlayer are what the release
    // was told (releaseStore); undefined leaves both branches on exactly the
    // defaults that shipped — who() for `by`, true for `byPlayer` — so the
    // piloted drop is unchanged and an ordered sortie can still name its owner.
    if (b.kind === "nuke") { nukeDetonate(s.x, s.z, { by: b.by, byPlayer: b.byPlayer, stateAct: b.stateAct, sortie: b.sortie }); b.landed = true; return; }
    detonate(s.x, iy, s.z, b.kind, {
      byPlayer: b.byPlayer !== false, by: b.by, dirx: b.vx, dirz: b.vz,
      mass: MASS[b.kind] || MASS.bomb, speed: s.speed,
    });
    b.landed = true;
    b.onGround?.(s.x, s.z);
  }

  /* ==========================================================================
     2b) THE CARPET BOMB RUN — the "bomb a city" fantasy.
     Holding [B] walks a STICK of bombs along the flight path: one release
     every RUN_INTERVAL seconds, so the ground stagger is release interval x
     ground speed and falls out of the flight for free (no path authoring).
     Research: carpet bombing is a SEQUENCE, not a bigger explosion — one
     pooled prefab fired N times with the dust merging along the line. The
     merge FX belongs to city/nukefx.js's CBZ.cityBombWalk(points, opts) if
     that file is loaded; without it the run is still a run.

     MISSION SEAM: CBZ.strategicBombRun(opts) starts one headlessly (opts
     {count, interval, kind, onDone}); CBZ.strategicBombRunState() reports
     progress; CBZ.strategicOnBombRun is a global completion hook. The score
     handed back is the run's own tally — bombs away, buildings condemned —
     read off city/structural.js rather than counted a second time here.
  ========================================================================== */
  const RUN_INTERVAL = 0.28;                 // seconds between releases
  const RUN_MAX = 24;                        // hard cap on a single stick
  const run = { active: false, want: 0, sent: 0, acc: 0, t: 0, interval: RUN_INTERVAL, kind: "bomb", onDone: null, x0: 0, z0: 0, _called: null };
  let _runCollapses = 0, _tapInstalled = false;

  /* Where the stick WILL land, using the SAME closed-form solver the rounds
     themselves fly. This is the fix for the run's oldest lie: the walk FX used
     to guess the fall with sqrt(2h/g) — throwing away the release vy and the
     aircraft's climb/dive entirely — so the dust line and the craters were
     metres apart and the beat read as two separate events. Now both come from
     solveFall(), and the walk is handed the fall TIME as its `delay`, so the
     dust blooms exactly when the first crater does.

     Returns {pts, tf}: the ground track, and the first round's time of flight. */
  function predictWalk(c, count, interval) {
    const pts = [];
    const p = bayPoint(c);
    const ax = c.vx || 0, ay = c.vy || 0, az = c.vz || 0;   // the AIRCRAFT's travel
    // the ROUND's release velocity — the SAME function dropPayload calls, not a
    // second copy of the same triple. Copied out because releaseVel returns a
    // shared scratch object and the loop below re-enters nothing that touches it.
    const r0 = releaseVel(c, run.kind === "jdam" ? "jdam" : "bomb");
    const vx = r0.vx, vy = r0.vy, vz = r0.vz;
    // the aircraft keeps flying between releases, so round i leaves from
    // (release point + aircraft velocity x i x interval) — that offset IS the
    // stagger, and it is why a carpet WALKS instead of stacking.
    let tf = 0;
    for (let i = 0; i < count; i++) {
      const lead = i * interval;
      const sol = solveFall(p.x + ax * lead, p.y + ay * lead, p.z + az * lead, vx, vy, vz, run.kind);
      if (i === 0) tf = sol.t;
      pts.push({ x: sol.x, y: sol.y, z: sol.z });
    }
    return { pts: pts, tf: tf };
  }

  function startRun(opts) {
    opts = opts || {};
    if (CBZ.CONFIG.STRAT_BOMB_RUN === false) return false;
    if (run.active) return false;
    const c = flyingB2();
    // NO B-2 IN THE AIR → this is a CALLED strike, not a flown one (see
    // calledStrike below). That is what the documented mission seam always
    // claimed to do and could never actually do: startRun used to bail here.
    if (!c || !g || g.mode !== "city") return calledStrike(opts);
    const kind = opts.kind || (payload === "nuke" ? "bomb" : payload);   // never carpet the device
    if (!payloadAvailable(kind, c)) return false;
    payload = kind;
    const stock = payloadCount(kind, c);
    run.active = true;
    run.kind = kind;
    run.want = Math.max(1, Math.min(RUN_MAX, opts.count || stock));
    run.interval = Math.max(0.08, opts.interval || RUN_INTERVAL);
    run.sent = 0; run.acc = run.interval; run.t = 0;
    run.onDone = typeof opts.onDone === "function" ? opts.onDone : null;
    run.x0 = c.pos.x; run.z0 = c.pos.z;
    _runCollapses = 0;
    // hand the predicted line to the walk composer if one exists. DRAW ONLY
    // (nukefx.js's default) — we simulate and detonate every round ourselves,
    // so a detonating walk would bill the whole stick twice.
    if (CBZ.cityBombWalk) {
      try {
        const w = predictWalk(c, run.want, run.interval);
        CBZ.cityBombWalk(w.pts, { kind: kind, interval: run.interval, delay: w.tf });
      } catch (e) {}
    }
    note("BOMB RUN · " + run.want + " away.", 1.8);
    return true;
  }

  /* ---- THE CALLED STRIKE — a real raid, flown in -------------------------
     "Bomb that district" with no player in the cockpit. This used to be a
     bodiless walk of dust kicks (nukefx.js's cityBombWalk in detonate mode):
     no aeroplane, no falling bomb, the craters just appeared on a timer. It
     is now a B-52 CELL (three B-52Hs in trail, by default) flown by
     playerair.js's CBZ.cityStrikeFlight — the ONE strike flight every bombing
     aeroplane in the game flies — which releases every Mk-82 off its own bay
     clip through releaseStore() above: the same solved fall, the same pooled
     body, the same CBZ.detonate, once per bomb. All this function adds is the
     order's grammar and the run bookkeeping (strategicBombRunState / onDone /
     CBZ.strategicOnBombRun), unchanged for its callers.
       opts: x, z (required)  heading (radians, the direction of travel)
             count     stores EACH aeroplane walks across the mark (default:
                       its whole load — 27 Mk-82 in a B-52's bay)
             kind      "bomb" (iron: what the airframe's bay carries) | "jdam"
             airframe  "b52" (default) | "b2" | "f35"     jets (default 3 / 1)
             interval  s between releases (else the airframe's stick spacing)
             speed, alt, tot (s to the first impact, if there is room)
             by, byPlayer, stateAct, label
             onImpact(im, flight, n), onDone(report)                       */
  function calledStrike(opts) {
    opts = opts || {};
    if (CBZ.CONFIG.STRAT_BOMB_RUN === false || !CBZ.cityStrikeFlight) return false;
    if (!g || g.mode !== "city") return false;
    if (run.active) return false;
    const tx = +opts.x, tz = +opts.z;
    if (!isFinite(tx) || !isFinite(tz)) return false;
    const airframe = opts.airframe === "b2" || opts.airframe === "f35" ? opts.airframe : "b52";
    const jets = Math.max(1, (opts.jets | 0) || (airframe === "b52" ? 3 : 1));
    const per = opts.count > 0 ? Math.round(+opts.count) : 0;     // 0 = the full load
    const speed = opts.speed > 0 ? +opts.speed : 0;
    const fo = {
      x: tx, z: tz, airframe: airframe, jets: jets, bombs: per, kind: opts.kind === "jdam" ? "jdam" : undefined,
      heading: opts.heading != null && isFinite(+opts.heading) ? +opts.heading : 0,
      speed: speed || undefined, alt: opts.alt > 0 ? +opts.alt : undefined, tot: opts.tot > 0 ? +opts.tot : undefined,
      by: opts.by !== undefined ? opts.by : who(), byPlayer: opts.byPlayer !== false, stateAct: !!opts.stateAct,
      label: opts.label || "", onImpact: typeof opts.onImpact === "function" ? opts.onImpact : null,
    };
    if (opts.interval > 0 && per > 1) fo.stick = +opts.interval * (speed || 200) * (per - 1);
    if (CBZ.ordnanceSite) { try { CBZ.ordnanceSite("strategic:called-strike", "bomb"); } catch (e) {} }
    let f = null;
    try { f = CBZ.cityStrikeFlight(fo); } catch (e) { f = null; }
    if (!f) return false;
    run.active = true; run.kind = f.kind; run.want = f.total; run.sent = 0;
    run.acc = 0; run.t = 0; run.interval = f.interval || RUN_INTERVAL;
    run.x0 = tx; run.z0 = tz;
    run.onDone = typeof opts.onDone === "function" ? opts.onDone : null;
    _runCollapses = 0;
    run._called = f;                                  // the raid in the air; the run ends when it does
    const each = f.jets.length ? f.jets[0].aims.length : 0;
    const what = f.kind === "mk82" ? "Mk-82" : f.kind === "jdam" ? "JDAM" : "Mk-84";
    const who_ = airframe === "b52" ? (f.jets.length > 1 ? "B-52 CELL" : "B-52") : airframe === "b2" ? "B-2" : "STRIKE";
    note(who_ + " INBOUND · " + (f.jets.length > 1 ? f.jets.length + " x " : "") + each + " " + what + ", " + Math.round(f.eta || 0) + "s out. Get clear.", 3.4);
    if (CBZ.sfxAt) CBZ.sfxAt("siren", tx, tz, { volume: 0.35 });
    return true;
  }
  CBZ.strategicCallStrike = calledStrike;
  function endRun(reason) {
    if (!run.active) return;
    run.active = false;
    run._called = null;
    let doomed = 0;
    const S = CBZ.structure;
    if (S && S.doomed) { try { doomed = (S.doomed() || []).length; } catch (e) { doomed = 0; } }
    const report = {
      kind: run.kind, dropped: run.sent, requested: run.want,
      collapses: _runCollapses,
      doomed: doomed,                 // condemned and still counting down
      reason: reason || "done",
      x: run.x0, z: run.z0,
    };
    const cb = run.onDone; run.onDone = null;
    if (cb) { try { cb(report); } catch (e) {} }
    if (typeof CBZ.strategicOnBombRun === "function") { try { CBZ.strategicOnBombRun(report); } catch (e) {} }
  }

  // Count the buildings THIS run felled, by listening to the structural
  // ledger's existing collapse seam. We CHAIN whatever hook is already there
  // (the mission layer owns that slot too) instead of clobbering it, and we
  // only ever read — no second damage ledger is created here.
  function wireCollapseTap() {
    if (_tapInstalled) return;
    const S = CBZ.structure;
    if (!S) return;                                   // ledger absent: no score, no crash
    _tapInstalled = true;
    const prev = typeof S.onCollapse === "function" ? S.onCollapse : null;
    const tap = function (ev) {
      if (run.active) _runCollapses++;
      if (prev) { try { prev(ev); } catch (e) {} }
    };
    tap._stratTap = true;
    S.onCollapse = tap;
  }

  // ballistic tick + impact resolution
  CBZ.onUpdate(12.45, function (dt) {
    ensureRows();
    wireCollapseTap();
    const wdt = (CBZ.wallDt != null ? CBZ.wallDt : dt);
    const nowMs = performance.now();
    const c = flyingB2();
    if (c && c._dropCD > 0) c._dropCD -= wdt;
    // ---- [B] hold-to-carpet: past RUN_HOLD the tap becomes a run.
    // `_bRan` latches the attempt: without it an empty/refused run re-fired
    // startRun() on EVERY frame the key stayed down.
    if (_bHeld) {
      if (!c || g.mode !== "city") { _bHeld = false; _bRan = false; }
      else {
        _bT += dt;
        if (_bT >= RUN_HOLD && !_bRan && !run.active && CBZ.CONFIG.STRAT_BOMB_RUN !== false) {
          _bRan = true;
          startRun({});
        }
      }
    }
    // ---- the carpet run: one release per interval while the trigger is held
    if (run.active) {
      run.t += wdt;
      if (run._called != null) {                        // a CALLED raid flies itself
        const f = run._called;
        run.sent = f.released | 0;
        // over when the last bomb has landed (the cell is still flying home)
        if (f.total > 0 && f.hits >= f.total) { run._called = null; endRun("done"); }
        else if (f.gone) { run._called = null; endRun(f.finished ? "done" : "aborted"); }
      } else if (!c || g.mode !== "city") endRun("aborted");
      else {
        run.acc += wdt;
        // A stalled cadence (release cooldown longer than the interval) must
        // not BANK time and then dump the backlog in one frame — cap the debt
        // at one extra beat so the stick resumes evenly instead of bunching.
        if (run.acc > run.interval * 2) run.acc = run.interval * 2;
        while (run.acc >= run.interval && run.sent < run.want) {
          if (!payloadAvailable(run.kind, c)) { endRun("empty"); break; }
          payload = run.kind;
          // too low / on cooldown: HOLD the cadence rather than burning the
          // beat. (Cap saturation no longer lands here — dropPayload snaps an
          // over-cap round straight to its impact, so the stagger is intact.)
          if (!dropPayload(true)) break;
          run.acc -= run.interval;
          run.sent++;
        }
        if (run.active && run.sent >= run.want) endRun("done");
      }
    }
    if (!g || g.mode !== "city") {                      // mode flip: sweep the sky
      dropAllRounds();
      stopBombCine();
      return;
    }
    // ---- THE FALL. Pure evaluation of each round's analytic arc; the impact
    // time was solved at release, so "have I landed" is a scalar compare, not
    // a terrain query per bomb per frame.
    // Advance using true wall-clock delta (capped at 0.5 s; > 1.0 s pause falls
    // back to wdt) so hitstop, slowmo, and WORLD_MAX never slow falling ordnance.
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      const raw = b._lastMs ? (nowMs - b._lastMs) * 0.001 : wdt;
      const stepS = raw > 1.0 ? wdt : Math.min(0.5, Math.max(0, raw));
      b._lastMs = nowMs;
      b.t += stepS;
      // time since RELEASE, which reaimGuided must not be able to rewind —
      // see the release-attitude block below for why that matters.
      b.age = (b.age || 0) + stepS;
      // GUIDED: re-solve the aimpoint a few times a second so a moving target
      // is still hit, then keep flying ONE parabola between solves.
      if (b.seek) {
        b.reaim -= stepS;
        if (b.reaim <= 0) reaimGuided(b);
      }
      if (b.t >= b.sol.t) {
        dropRound(b);
        bombs.splice(i, 1);
        if (!b.noImpact) resolveImpact(b);
        continue;
      }
      if (!b.mesh) continue;                            // an undrawn round only needs its clock
      bombAt(b, b.t, _bp);
      b.mesh.position.set(_bp.x, _bp.y, _bp.z);
      // nose tracks the arc: yaw down the ground track, pitch down the descent
      // angle — the CURRENT one, which drag steepens as the round sheds its
      // airspeed. (The old code pitched the nose UP as it fell — positive X
      // rotation is what points a +Z nose at the ground.)
      const hsp = Math.hypot(_bp.vx, _bp.vz);
      b.mesh.rotation.y = Math.atan2(b.vx, b.vz);
      b.mesh.rotation.x = Math.atan2(-_bp.vy, hsp > 0.001 ? hsp : 0.001);
      // the fuze's arming vane windmills up with airspeed; a GBU-28's tail
      // wings pop out of their slots a quarter second off the ejector
      MU.dressBomb(b.mesh, b.age, stepS, Math.hypot(hsp, _bp.vy));
      /* ---- RELEASE ATTITUDE. A store does not leave a bay already pointing
         where it is going: it pitches and yaws off the ejector, then the fins
         weathercock it nose-down within about a second. `tumble` is that
         settling, and it decays as e^(-3t) — 5% left by 1.0 s — so the beat
         is over before the round is small on screen. rotation.z is FREE on a
         +Z-nose body (it is roll), which is why the wobble can be added
         without disturbing the yaw/pitch solve above. */
      /* IT RIDES `age`, NOT `t`, AND THAT IS THE WHOLE POINT OF THE FIELD.
         `b.t` is time on the CURRENT parabola, and reaimGuided resets it to
         0 every REAIM (0.35 s) when it re-solves a JDAM onto a moved
         aimpoint. A settle keyed to b.t would therefore restart four times a
         second and a guided round would wobble the entire way down instead
         of for the first second. `age` is time since the store left the bay
         and nothing resets it. */
      if (b.tumble > 0) {
        b.tumble = Math.exp(-3.0 * b.age);
        if (b.tumble < 0.02) b.tumble = 0;
        const w = b.tumble, p = b.phase || 0, ta = b.age;
        b.mesh.rotation.x += Math.sin(ta * 7.4 + p) * 0.55 * w;
        b.mesh.rotation.y += Math.sin(ta * 5.1 + p * 1.7) * 0.40 * w;
        b.mesh.rotation.z = Math.sin(ta * 9.3 + p * 0.6) * 0.75 * w;
      } else if (!b.ret) {
        b.mesh.rotation.z = 0;
      }
      /* ---- THE CANOPY. It is streamed at ret.t0 and inflates over TAU, so
         the visible snatch and the arithmetic that actually slows the weapon
         are the SAME event — the bomb is seen to decelerate at the frame the
         solve says it does. Under the canopy the body hangs nose-down and
         swings gently on the risers, which is the one thing that makes a
         retarded weapon read differently from a falling one. */
      const CH = b.mesh.userData && b.mesh.userData.chute;
      if (b.ret && CH) {
        const d = b.t - b.ret.t0;
        if (d >= 0) {
          const inf = 1 - Math.exp(-d / (b.ret.tau * 0.8));   // canopy inflation
          CH.visible = true;
          CH.scale.setScalar(Math.max(0.01, inf));
          if (b.mesh.userData.chutePack) b.mesh.userData.chutePack.visible = d < 0.12;
          // riser swing: a decaying pendulum about the hang point
          const sw = Math.exp(-d * 0.35) * 0.16;
          b.mesh.rotation.x += Math.sin(d * 2.3 + (b.phase || 0)) * sw;
          b.mesh.rotation.z = Math.sin(d * 1.7 + (b.phase || 0) * 1.3) * sw * 1.4;
          if (!b.chuteSfx) { b.chuteSfx = true; sfx("whoosh", { pitch: 1.25, volume: 0.45 }); }
        } else if (CH.visible) {
          CH.visible = false;
        }
      }
    }
    tickBombCine(c);
  });

  /* ==========================================================================
     3) THE BUNKER-BUSTER — penetrate DOWN, detonate INSIDE.
     Impact grammar: a sharp surface spike (cosmetic — noDamage so the
     wrapped chain ignores it), a beat of silence while it burrows, then
     the REAL detonation under the surface:
       • over a BUNKER berm  → breach the structure (bunkers.js) + an
         interior blast + a kill-bus sweep of everyone inside. The ONLY
         weapon that ends a bunker.
       • over a BUILDING roof → the one-hit through-roof kill: demolition
         takes the whole building (its own batched teardown), plus a
         ground blast through the wrapped chain for the neighbours.
       • open ground → a deep crater blast, double scorch.
  ========================================================================== */
  const pendingBusters = [];                          // {x,z,surf,t,dx,dz,speed}
  function busterLanded(b) {
    b.landed = true;
    if (b.bunkerOrder) b.bunkerOrder.landed(b.sol.x, b.sol.z);
  }
  function resolveBuster(x, z, surf, vx, vz, speed, b) {
    if (CBZ.CONFIG.STRAT_BUNKER_BUSTER === false) {
      detonate(x, surf > 2.5 ? surf : 1.2, z, "bomb", { byPlayer: b.byPlayer !== false, mass: MASS.bomb, speed });
      busterLanded(b);
      return;
    }
    // THE ENTRY SPIKE is DRAW ONLY — a penetrator going in is a spike of dust
    // and spall, not a fireball. It used to be a raw cityExplosion with
    // noDamage, which is a damage API being called for a cosmetic; the pooled
    // dust/chunk primitives are the honest tools, they are already capped, and
    // they add no pool. The REAL detonation happens below, underground.
    const sy = surf > 2.5 ? surf : Math.max(0, surf);
    if (CBZ.cityDustKick) { try { CBZ.cityDustKick(x, sy + 0.4, z, 1.5); } catch (e) {} }
    if (CBZ.cityChunk) {
      try {
        CBZ.cityChunk(x, sy + 0.5, z, {
          count: Math.max(2, Math.round(CBZ.qScale ? CBZ.qScale(2, 6) : 5)),
          force: 5, color: 0x6f7275,
        });
      } catch (e) {}
    }
    // the burrow beat — a GBU does not go off at the surface, and the pause is
    // what sells that it is still travelling
    pendingBusters.push({ store:b, x: x, z: z, surf: surf, t: 0.4, _lastMs: performance.now(), dx: vx || 0, dz: vz || 0, speed: speed || 0 });
  }
  CBZ.onUpdate(12.5, function (dt) {
    if (!pendingBusters.length) return;
    const wdt = (CBZ.wallDt != null ? CBZ.wallDt : dt);
    const nowMs = performance.now();
    for (let i = pendingBusters.length - 1; i >= 0; i--) {
      const p = pendingBusters[i];
      const raw = p._lastMs ? (nowMs - p._lastMs) * 0.001 : wdt;
      const stepS = raw > 1.0 ? wdt : Math.min(0.5, Math.max(0, raw));
      p._lastMs = nowMs;
      p.t -= stepS;
      if (p.t > 0) continue;
      pendingBusters.splice(i, 1);
      busterDetonate(p.x, p.z, p.surf, p.dx, p.dz, p.speed, p.store);
      busterLanded(p.store);
    }
  });
  // THE THREE-WAY VERDICT, unchanged in shape — but each branch is now ONE
  // detonate() with the "buster" row (pen 40) instead of a hand-rolled blast,
  // and the BUILDING branch asks city/structural.js for the outcome instead of
  // yanking the lot straight to rubble. That is the difference between a
  // building vanishing and a building COMING DOWN.
  function busterDetonate(x, z, surf, dx, dz, speed, store) {
    // How deep this round actually got, in metres of concrete-equivalent. This
    // is the number the whole weapon hangs on, and it is REAL: it comes from
    // the impact speed the ballistic solver handed back, which comes from the
    // altitude and airspeed the player chose. Fast and high opens a command
    // shelter; low and slow dents the berm.
    const penCE = busterPenCE(speed);
    const kin = { mass: MASS.buster, speed: speed || 0 };

    // 1) a bunker berm under the impact → does it get THROUGH the roof?
    //    bunkers.js owns how thick its own roofs are and returns the verdict;
    //    we own what a verdict MEANS. This is the one weapon that ends a bunker.
    const bunker = CBZ.strategicBunkerHit && CBZ.strategicBunkerHit(x, z);
    if (bunker && !bunker.breached) {
      let v = null;
      try {
        v = CBZ.strategicBunkerBreach(bunker, { penCE, by: store.by === undefined ? who() : store.by, attacker: store.bunkerOrder?.attacker });
      } catch (e) { v = null; }
      // pre-penetration bunkers.js (or none): treat any hit as a breach, so a
      // partial load can never make the weapon a dud (BLOCK LAW rule 2).
      const verdict = v && v.verdict ? v.verdict : (v ? "breach" : "breach");
      const I = bunker.interior;
      const iy = (I.floorY != null ? I.floorY : 0) + 1.4;
      if (verdict === "breach") {
        // the blast lives INSIDE the room. struct is irrelevant down here (a
        // bunker is not a lot), so this is the bus doing FX + people + rumble.
        detonate(I.cx, iy, I.cz, "buster", { byPlayer: store.byPlayer !== false, mass: kin.mass, speed: kin.speed });
        // guarantee the interior kill through the KILL BUS with an honest cause
        sweepKill(I.minX - 1, I.maxX + 1, I.minZ - 1, I.maxZ + 1, "airstrike");
        note("Direct hit · " + (bunker.name || "the bunker") + " is breached.", 2.6);
      } else if (verdict === "crack") {
        // through most of the roof, not all of it: the room is survivable
        // hell, the shelter guarantee HOLDS, and the player is told why.
        detonate(I.cx, iy, I.cz, "buster", {
          byPlayer: store.byPlayer !== false, noDamage: false, scale: 0.45, mass: kin.mass, speed: kin.speed,
        });
        sweepKill(x - 4, x + 4, I.minZ - 1, I.maxZ + 1, "airstrike");
        note("The roof cracked but it held. Come in faster and higher.", 3.2);
      } else {
        // spent on the berm. Still a 2-tonne warhead going off on a hillside.
        detonate(x, Math.max(1.2, surf) + 0.8, z, "buster", {
          byPlayer: store.byPlayer !== false, dirx: dx, dirz: dz, scale: 0.6, mass: kin.mass, speed: kin.speed,
        });
        note("It didn't get through. Come in faster and higher.", 3.2);
      }
      return;
    }

    // 2) a building under the impact (came down on its roof) → THROUGH-ROOF.
    //    `pen` already carries the warhead to depth and guts the floorplates;
    //    forceCollapse is the guarantee that a GBU through a roof is fatal —
    //    but only when the round GOT there. A shallow release is now a heavy
    //    hit the ledger has to adjudicate, not a free demolition.
    //    Lot lookup delegates to the ledger's own CBZ.structure.lotAt (the
    //    hand-rolled scan this used to carry was a third copy of it).
    let hit = null;
    if (surf > 3) {
      if (CBZ.structure && CBZ.structure.lotAt) {
        try { hit = CBZ.structure.lotAt(x, z, 1.5); } catch (e) { hit = null; }
      } else {
        const A = CBZ.city && (CBZ.city.arena || CBZ.city);
        if (A && A.lots) {
          for (const lot of A.lots) {
            const b = lot.building;
            if (!b || lot.demolished) continue;
            if (Math.abs(x - b.ox) <= b.w / 2 && Math.abs(z - b.oz) <= b.d / 2) { hit = lot; break; }
          }
        }
      }
    }
    if (hit) {
      detonate(x, Math.max(1.2, surf - 3), z, "buster", {
        byPlayer: store.byPlayer !== false, dirx: dx, dirz: dz, lot: hit, mass: kin.mass, speed: kin.speed,
      });
      if (penCE >= BUSTER_PEN_CE * 0.6) {              // it genuinely reached the load path
        const byWho = who();
        const collapseLot = function () {
          if (hit.demolished) return;
          let fell = false;
          if (CBZ.structure && CBZ.structure.forceCollapse) {
            try { fell = !!CBZ.structure.forceCollapse(hit, { by: byWho }); } catch (e) { fell = false; }
          }
          // landmark tier / no ledger loaded: the pre-migration teardown still
          // applies, so a well-flown buster is never a dud (BLOCK LAW rule 2).
          if (!fell && CBZ.cityDemolition && CBZ.cityDemolition.destroy) {
            try { CBZ.cityDemolition.destroy(hit); } catch (e) {}
          }
        };
        if (!(CBZ.impact && CBZ.impact.later && CBZ.impact.later("buster.collapse", collapseLot))) collapseLot();
      }
      return;
    }
    // 3) open ground → the deep crater
    detonate(x, 1.2, z, "buster", {
      byPlayer: store.byPlayer !== false, dirx: dx, dirz: dz, mass: kin.mass, speed: kin.speed,
    });
    if (CBZ.cityScorch) { try { CBZ.cityScorch(x, z, 11); } catch (e) {} }
  }
  // kill-bus sweep of a rect (the buster's interior guarantee): named peds +
  // cops through their own bus entries — accurate causes, corner-feed lines.
  function sweepKill(x0, x1, z0, z1, cause) {
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || p.dead || !p.pos) continue;
      if (p.pos.x >= x0 && p.pos.x <= x1 && p.pos.z >= z0 && p.pos.z <= z1 && CBZ.cityKillPed) {
        try { CBZ.cityKillPed(p, { byPlayer: true, force: 8, fling: 5 }, cause); } catch (e) {}
      }
    }
    for (const cp of (CBZ.cityCops || [])) {
      if (!cp || cp.dead || !cp.pos) continue;
      if (cp.pos.x >= x0 && cp.pos.x <= x1 && cp.pos.z >= z0 && cp.pos.z <= z1 && CBZ.cityHurtCop) {
        try { CBZ.cityHurtCop(cp, 9999, { byPlayer: true }); } catch (e) {}
      }
    }
    const P = CBZ.player;
    if (P && !P.dead && P.pos.x >= x0 && P.pos.x <= x1 && P.pos.z >= z0 && P.pos.z <= z1 && CBZ.cityHurtPlayer) {
      try { CBZ.cityHurtPlayer(9999, (x0 + x1) / 2, (z0 + z1) / 2, "caught in an airstrike", false, null, false); } catch (e) {}
    }
  }

  /* ==========================================================================
     4) THE NUKE — multi-stage, staged-over-frames, kill-bus honest.
  ========================================================================== */
  // The blast radii that used to live here (R_DESTROY, the crowd pulses) are
  // now the "nuke" ROW in systems/impactbus.js — power 9, 126 m fireball and
  // an analytic pressure field out through the 3,276 m 1 psi contour. Only the
  // numbers the bus does not own survive.
  // VEHICLES ARE NOT HERE ANY MORE. `R_CAR: 130` plus a 3-wrecks-per-frame
  // queue used to live in this block; systems/impactbus.js now snapshots the
  // nuke's cars once and drains their arrival jobs through a shared budget.
  // Conventional wave-carrying warheads retain sweepRing. Keeping ours would
  // have billed the nuke's cars twice. Deleted, not disabled.
  /* ---- THE CONSEQUENCE RADII, TAKEN FROM THE RESEARCHED RINGS -----------
     OWNER: "the amount of DEATH in the radius should also be REAL."
     These three were framing numbers — 175 m of cops, a 160 m instant-death
     bubble and a 70 m hot zone — for an event whose 5 psi collapse contour
     is 1,109 m and whose 1 psi contour is 3,276 m. city/nukefx.js publishes
     CBZ.nukeRings() (the yield inverted out of the bus row, then Glasstone's
     1 kt reference radii cube-root scaled) and CBZ.nukeLethalAt() (the USSBS
     Hiroshima killed-by-distance survey). Both are read LIVE here, so this
     file carries no second copy of either and cannot drift from the bus.
     Degrade-safe: with nukefx.js absent every one falls back to the exact
     number it had before.                                               */
  function rings() {
    if (CBZ.nukeRings) { try { return CBZ.nukeRings(126); } catch (e) {} }
    return null;
  }
  function lethalAt(r) {
    if (CBZ.nukeLethalAt) { try { return CBZ.nukeLethalAt(r, 126); } catch (e) {} }
    return r < NK.R_KILL ? 1 : 0;                 // legacy: the flat cliff
  }
  const NK = {
    // Cop roster sweep. The bus does not own this roster, so this file compiles
    // it once through the same 1 psi/person consequence reach.
    R_KILL: 175,         // fallback only; nkKillR() below is the live answer
    R_PLAYER: 160,       // fallback only; nkPlayerR() below is the live answer
    RAD_R: 70,           // fallback only; nkRadR() below is the live answer
    RAD_DAYS: 1.2,       // PACE days (150 real s each, CBZ.paceTime) the zone stays hot
    /* ---- THE PLANTED-DEVICE CLOCK, and why it is not 45 any more ---------
       RESEARCH. The real article is the SADM (Special Atomic Demolition
       Munition, W54) and its bigger brother the MADM (W45): hand-emplaced by
       a two-man team, armed by a deliberate multi-step sequence and fired by
       a MECHANICAL TIMER whose only job was to outlast the team's withdrawal.
       The doctrinal problem with the whole weapon class was exactly that
       arithmetic — the delay had to beat the distance a team on foot could
       cover, and for many assigned targets it did not. That tension is the
       mechanic; it is not something to design around.

       SO THE NUMBER IS CHECKED AGAINST THIS GAME'S OWN DISTANCES:
         5 psi severe-blast contour    = 1,109 m
         2 psi wall/thermal contour    = 2,016 m
         a sprinting player           = walk 7 * sprint 1.7        = 11.9 m/s
                                        (systems/physics.js's own numbers)
         a car in traffic             = ~22 m/s sustained
       => clear 5 psi on foot              1,109 / 11.9 =  93.2 s
       => clear 5 psi by car               1,109 / 22   =  50.4 s
       => reach 2 psi by car               2,016 / 22   =  91.6 s

       TIMER = 90 s. On foot, open-air escape is intentionally not guaranteed;
       that is what the bunker is for. A car reaches roughly the 2 psi contour
       by detonation and the analytic front needs about four more seconds to
       arrive, which supplies the last separation. The answer is a vehicle or
       shelter, not pretending the real 3,276 m glass reach is only 900 m.

       ARM = 6 s of arming BEFORE the clock starts, in three beats. Real
       weapons cannot be made live by putting them down: a PAL unlock, then
       arming, then the timer. It is fully abortable, which is what makes
       setting it a decision rather than a button. */
    TIMER: 90,           // planted-device countdown (seconds, real)
    ARM: 6,              // arming sequence before the clock starts
    ARM_BEATS: 3,        // safe -> armed -> hot
  };
  // Flag-off returns the pre-2026-07-28 arc verbatim: 45 s, no arming beat.
  function nkTimer() { return CBZ.CONFIG.NUKE_GROUND_COUNTDOWN === false ? 45 : NK.TIMER; }
  function nkArm() { return CBZ.CONFIG.NUKE_GROUND_COUNTDOWN === false ? 0 : NK.ARM; }
  /* The cop roster is compiled once, so there is no performance reason to
     truncate it at 2 psi. It follows the same 1 psi field/fatality reach as
     every other person and is drained only when the shock arrives. */
  function nkKillR() { const T = rings(); return T ? T.psi1 : NK.R_KILL; }
  /* INSTANT, UNCONDITIONAL DEATH IS THE FIREBALL AND NOTHING ELSE (126 m).
     Everything outside it is the bus's graded wave, which now hurts the
     player on the researched curve instead of a 160 m on/off bubble — so
     you can be badly mauled at 400 m and limp away, which is both truer and
     a better game than a hard kill line inside the collapse radius. */
  function nkPlayerR() { const T = rings(); return T ? T.fireball : NK.R_PLAYER; }
  /* The 500 rem prompt-dose contour — about a 50% lethal dose untreated.
     Prompt gamma and neutrons attenuate exponentially in air, so this does
     NOT ride the cube root (see nukeRings): ~1,052 m for this yield. That is
     15x the 70 m this file used to claim. */
  function nkRadR() { const T = rings(); return T ? T.rad500 : NK.RAD_R; }
  const nks = [];                                    // concurrent live nuke resolutions (multi-city strikes)
  const radZones = [];                               // {x,z,r,until}
  // is the ground here still hot? (city/death.js: nobody is patched up there)
  CBZ.radiationAt = function (x, z) {
    const now = CBZ.paceTime ? CBZ.paceTime() : 0;
    for (const zn of radZones) if (now <= zn.until && Math.hypot(x - zn.x, z - zn.z) < zn.r + 60) return true;
    return false;
  };

  /* ---- THE MUSHROOM CLOUD IS NOT HERE ANY MORE.
     It was ~70 lines of bespoke geometry, three module-shared materials and a
     per-frame animator that only the nuke could ever use. The spectacle now
     belongs to the ordnance bus's "nuke" FX composer (city/nukefx.js registers
     it with CBZ.impact.fx("nuke", fn)) — one registration, zero edits here,
     and any future warhead can name the same composer.

     The white flash below survives as the DEGRADE PATH only: if nukefx.js is
     not loaded the bus falls back to the generic heavy composer, and a nuke
     with no whiteout would read as a large car fire. It is deliberately NOT
     registered as a composer, so it can never clobber the real one whichever
     file loads first.                                                       */
  function whiteout() {
    if (typeof document === "undefined" || !document.body) return;
    let el = document.getElementById("nukeFlash");
    if (!el) {
      el = document.createElement("div");
      el.id = "nukeFlash";
      el.style.cssText = "position:fixed;inset:0;background:#fff;opacity:0;pointer-events:none;z-index:80;transition:opacity 2.8s ease-out";
      document.body.appendChild(el);
    }
    el.style.transition = "none"; el.style.opacity = "1";
    // double rAF so the snap-to-white paints before the long fade starts
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      el.style.transition = "opacity 2.8s ease-out"; el.style.opacity = "0";
    }); });
  }

  /* ---- BUNKER SHELTER GUARD ------------------------------------------------
     The nuke's people-damage is the bus's job now (its analytic field owns
     the crowd/ped/player arrivals and researched lethality curve).
     The bus knows nothing about bunkers, and "an intact berm holds" is THIS
     file's rule — so we assert it the way this repo asserts every other
     cross-module rule: a lazy, marker-copying wrapper on the kill bus. It is
     one boolean test (`nk` null) whenever a nuke is not resolving, and it is
     scoped to the resolution window, so it cannot change ordinary combat.  */
  let _guardWrapped = false;
  function wireShelterGuard() {
    if (_guardWrapped) return;
    const orig = CBZ.cityKillPed;
    if (typeof orig !== "function") return;
    if (orig._stratShelterWrapped) { _guardWrapped = true; return; }
    const wrapped = function (p) {
      if (nks.length && p && p.pos && CBZ.strategicBunkerShelterAt) {
        try { if (CBZ.strategicBunkerShelterAt(p.pos.x, p.pos.y, p.pos.z)) return undefined; } catch (e) {}
      }
      return orig.apply(this, arguments);
    };
    for (const k in orig) if (k.endsWith("Wrapped")) wrapped[k] = orig[k];
    wrapped._stratShelterWrapped = true;
    CBZ.cityKillPed = wrapped;
    _guardWrapped = true;
  }

  /* ---- THE DETONATION.
     Everything that used to live here as bespoke machinery — the scheduled
     ring of explosions, the rolling per-frame demolition of every lot inside
     150 m, the three expanding crowd-kill pulses, the 24-actors-per-frame
     sweep, the mushroom cloud and its point light — is GONE. All of it is one
     row + one call now: the bus compiles finite target queues and resolves
     each against one analytic shock-arrival/pressure model. The structural
     ledger decides each building's fate, so towers catch fire, sag and
     pancake instead of blinking into rubble or being rediscovered every tick.

     What stays is what only this file knows: the bunker shelter guarantee,
     the wanted/panic consequence, the lingering radiation zone, and
     one-apocalypse-at-a-time.                                               */
  function nukeDetonate(x, z, opts) {
    if (CBZ.CONFIG.STRAT_NUKE === false) {
      detonate(x, 1.2, z, "bomb", { byPlayer: true });
      return;
    }
    if (!g || g.mode !== "city") return;
    opts = opts || {};
    wireShelterGuard();
    const y = (CBZ.floorAt ? CBZ.floorAt(x, z) : 0) + 1.2;

    // Open the shelter/resolution window BEFORE any consequence is evaluated.
    // Multiple concurrent detonations are tracked independently so all three
    // B-2 nuclear weapons resolve and show their own clouds across cities.
    nks.push({
      t: 0, x: x, z: z, hold: 24,
      copQueue: null, copI: 0, copExamined: 0, copsDone: false,
    });

    // ---- the player's shelter state is decided now; the verdict is not. The
    // pressure field applies damage and horizontal body drag when the same
    // shock that drives sound reaches the player.
    const P = CBZ.player;
    if (P && !P.dead) {
      const sheltered = !!(CBZ.strategicBunkerShelterAt && CBZ.strategicBunkerShelterAt(P.pos.x, P.pos.y, P.pos.z));
      const pd = Math.hypot(P.pos.x - x, P.pos.z - z);
      if (sheltered) {
        g.invuln = Math.max(g.invuln || 0, 12);       // the blast wave passes OVER
        if (pd < nkKillR()) note("The bunker held. Everything outside is gone.", 4);
      }
    }

    // ---- consequence: the whole state turns on you. The star API grants the
    // owner-reserved 5th star only for a military-scale reason — this is one.
    // An act of state (opts.stateAct — a President's order or an enemy air
    // force) is not a street crime: city/warroom.js prices it in approval,
    // relations and war instead.
    if (!opts.stateAct) {
      if (CBZ.cityCrime) { try { CBZ.cityCrime(400, { x: x, z: z, type: "terrorism", instant: true }); } catch (e) {} }
      if (CBZ.cityAddStars) { try { CBZ.cityAddStars(5, "Nuclear detonation, military response"); } catch (e) {} }
    }
    // panic buses (the loudest possible scare, C4's exact pattern)
    if (CBZ.cityPostEvent) { try { CBZ.cityPostEvent({ type: "explosion", pos: { x: x, y: 1, z: z }, radius: 400, intensity: 4 }); } catch (e) {} }
    if (CBZ.cityEvent) { try { CBZ.cityEvent("explosion", { x: x, z: z, panic: 40, damage: 30, nuke: true, managed: !!CBZ.detonate?._warroomWrapped }, { silent: true, noWanted: true }); } catch (e) {} }

    // The shared airstrike/RPG near-field already lays one central blast stain.
    // Do not add evenly spaced scorch decals here: from altitude they merge
    // into the exact fake ground ring a real pressure front does not leave.
    radZones.push({ x: x, z: z, r: nkRadR(), until: (CBZ.paceTime ? CBZ.paceTime() : 0) + NK.RAD_DAYS });

    // degrade path only — see whiteout()'s note. With nukefx.js loaded the
    // composer owns the flash, the fireball, the stem and the cap.
    if (!(CBZ.impact && CBZ.impact.hasFx && CBZ.impact.hasFx("nuke"))) {
      whiteout();
      if (CBZ.shake) { try { CBZ.shake(6); } catch (e) {} }
      if (CBZ.doHitstop && !(CBZ.player && CBZ.player._aircraft)) { try { CBZ.doHitstop(0.22); } catch (e) {} }
    }
    // ONE CALL. The row does the rest.
    detonate(x, y, z, "nuke", { byPlayer: opts.byPlayer !== false, by: opts.by, sortie:opts.sortie });
  }
  CBZ.strategicNukeDetonate = nukeDetonate;           // probe/tooling handle

  /* ==========================================================================
     THE ORDERED SORTIE — a bomber on its pad takes off, flies to a place and
     lets go of its stores there.

     OWNER (2026-08-04): "they should be able to order a nuke on a place and
     literally in the game, a B-2 should fly to that place and drop a nuke."
     OWNER (2026-09-30): "EVERY BOMB PAYLOAD NEEDS A SPECIFIC PLANE ... GET A
     B2, AND THEN ORDER A NUKE STRIKE" / "the B-2 takes off from YOUR airbase".

     So the sortie flies the bomber it is HANDED (opts.bomber): the B-2 parked
     at Fort Brandt (the default, b2rec), the B-52 beside it, or an aircraft a
     President bought for his own air station (city/warroom.js). It does not
     build an aeroplane and it does not teleport one: it CLAIMS the parked
     record through militaryvehicles.js's ownership protocol, rolls it down
     its own heading, climbs out, and releases through releaseStore() — the
     identical call the [B] key makes — then re-parks it on its pad.
       · steal the bomber, or blow it up, and nobody can order with it;
       · a real garrison trooper flies it when there is one on the base
         (CBZ.airSeatActor seats him); a bought airframe comes with its own
         crew (rec.ownCrew), so a small country's B-2 flies from a pier;
       · kill the trooper in the seat and the aeroplane goes down.

     WHEN TO LET GO is solved every frame, not tuned: the closed-form fall of
     a store released RIGHT NOW (solveFall, and the B61's parachute through
     retardFor/solveRetard) is evaluated against the mark, and the bay opens
     the moment that landing point reaches it. That holds through the climb,
     at any distance, for every kind — which a fixed release offset cannot.

     ALTITUDE IS THE WEAPON for a penetrator: a GBU-57 dropped from the B-2's
     900 m pass falls 13.6 s, arrives at ~131 m/s and gets ~4.4 m of
     concrete; two in the same hole open a head of state's bunker (7 m,
     city/bunkers.js wornCE) and Fort Brandt's (8.5 m). (The pass was 600 m
     when bombs fell at a "gamey" g of 14; at the real 9.81 that height only
     buys 3.6 m a round, and two no longer open Fort Brandt.)
     ========================================================================== */
  if (CBZ.CONFIG.STRAT_NUKE_SORTIE == null) CBZ.CONFIG.STRAT_NUKE_SORTIE = true;
  const SORTIE = {
    SPD: 165,          // cruise ground speed, m/s
    EGRESS_SPD: 205,   // and what it runs home at once the bay is empty
    RTB: 26,           // s of egress before the airframe is back on its pad
    WARN: 0.9,         // s between engine notes
    TAKEOFF: 5.5,      // s of take-off roll from 25 m/s to cruise
    ROLL: 130,         // m of runway before the wheels leave
    CLIMB: 38,         // m/s climb once airborne
    TURN: 0.55,        // rad/s turn rate (~300 m turn radius at cruise)
    RUN: 820,          // m of straight run-in at height before the mark
    ALT: { nuke: 210, buster: 900, bomb: 240, jdam: 240 },   // pass altitude AGL over the mark
  };
  const sorties = [];
  const _sv = { vx: 0, vy: 0, vz: 0 };
  const _sortieDrive = { thr: 0, agl: 0, speed: 0, vy: 0 };

  function nuclearActive() {
    if (nks.length || (armed && armed.length)) return true;
    for (let i = 0; i < bombs.length; i++) if (bombs[i].kind === "nuke") return true;
    return false;
  }

  function bomberAvailable(rec) {
    if (!rec || !rec.group || !rec.group.parent || rec.taken || rec._aiActive || rec.lost) return false;
    // viewscope temporarily hides distant aircraft between frames. A
    // parked plane can still take orders while it is outside the camera.
    if (rec.destroyed || rec.fuse > 0 || rec._armyHidden || rec._heldBy) return false;
    const g = rec.group, v = g.userData?.unitVeh;
    if (v?.dead || v?.vs?.wreck || v?.vs?.hp <= 0) return false;
    return g.visible !== false || !!(g._cbzScopeHidden || g._cbzFarcullHid || g.userData?.fleetAsleep);
  }
  // A free trooper to fly it, by the same test aircraft.js applies before it
  // scrambles anyone: alive, not already crewing something, not otherwise busy.
  function sortieCrew(rec) {
    rec = rec || b2rec;
    if (!rec || !rec.pos) return null;
    const troops = CBZ.cityMilitaryPersonnel || [];
    let best = null, bd = 400;
    for (let i = 0; i < troops.length; i++) {
      const p = troops[i];
      if (!p || p.dead || p._milPilot || p._airPilot || !p.pos) continue;
      if (CBZ.body && CBZ.body.busy) { try { if (CBZ.body.busy(p)) continue; } catch (e) {} }
      const d = Math.hypot(p.pos.x - rec.pos.x, p.pos.z - rec.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function claim(rec, crew) {
    if (CBZ.cityClaimMilitaryVehicle) return !!CBZ.cityClaimMilitaryVehicle(rec, crew);
    if (!bomberAvailable(rec)) return false;
    rec.taken = true; rec._aiActive = true;
    rec._aiHome = { x: rec.pos.x, y: rec.pos.y || 0, z: rec.pos.z, heading: rec.group.rotation.y || 0 };
    return true;
  }
  function release(rec, crashed) {
    if (CBZ.cityReleaseMilitaryVehicle) { try { CBZ.cityReleaseMilitaryVehicle(rec, !!crashed); return; } catch (e) {} }
    rec._aiActive = false;
    if (crashed) { rec.taken = true; return; }
    const h = rec._aiHome;
    if (h) { rec.pos.set(h.x, h.y, h.z); rec.group.position.copy(rec.pos); rec.group.rotation.set(0, h.heading, 0); }
    rec.taken = false;
  }

  function sortieEnd(s, crashed) {
    const i = sorties.indexOf(s);
    if (i < 0) return;
    sorties.splice(i, 1);
    const p = s.pilot;
    if (p) {
      if (CBZ.npcLife && CBZ.npcLife.detach) {
        p._seatHold = false;
        try { CBZ.npcLife.detach(p, { state: p.dead ? "dead" : "walk" }); } catch (e) {}
      }
      p._milPilot = null; p.inCar = false;
      if (!crashed && s.home) {
        p.pos.set(s.home.x + 3, 0, s.home.z + 2);
        if (p.group) { p.group.position.copy(p.pos); p.group.visible = true; }
      }
    }
    if (s.group && s.group.userData) {
      const ud = s.group.userData;
      if (ud.setGear) ud.setGear(1);
      if (ud.setBay) ud.setBay(0);
      if (CBZ.milAirDrive && ud.unitDrive) {
        _sortieDrive.thr = 0; _sortieDrive.agl = 0; _sortieDrive.speed = 0; _sortieDrive.vy = 0;
        CBZ.milAirDrive(s.group, _sortieDrive, 1 / 60);
      }
    }
    if (s.rec) release(s.rec, crashed);
    // A LOST AIRFRAME MUST NOT BE LEFT IN THE SKY. A destroyed record is never
    // re-parked (a shot-down machine never silently reappears on its pad), so
    // the mesh goes with it, and the record says so for whoever counts fleets.
    if (crashed && s.rec && s.rec.group) {
      s.rec.group.visible = false;
      s.rec.lost = true;
      note("The bomber went down.", 3.2, { from: "Strategic Command", app: "messages" });
    }
    if (typeof s.onEnd === "function") { try { s.onEnd({ crashed: !!crashed, rec: s.rec }); } catch (e) {} }
  }
  function sortieEndAll() { while (sorties.length) sortieEnd(sorties[0], false); }

  // where would a store released RIGHT NOW land?
  function predictLanding(s) {
    s.group.updateMatrixWorld(true);
    const bp = bayPoint(s);
    const rv = releaseVel(s, s.kind);
    const x0 = bp.x, y0 = bp.y, z0 = bp.z, vx = rv.vx, vy = rv.vy, vz = rv.vz;
    let sol = solveFall(x0, y0, z0, vx, vy, vz, s.kind);
    const ret = retardFor(s.kind, y0, vy, sol.y);
    if (ret) sol = solveRetard({ x0: x0, y0: y0, z0: z0, vx: vx, vy: vy, vz: vz }, ret, sol);
    return sol;
  }
  function letGo(s) {
    s.phase = "egress";
    s.t = 0;
    s.group.updateMatrixWorld(true);
    for (let k = 0; k < s.count; k++) {
      // the stores leave side by side across the bay: one hole, not a walk
      const bp = bayPoint(s);
      const off = (k - (s.count - 1) / 2) * 0.8;
      const p = { x: bp.x + s.az * off, y: bp.y, z: bp.z - s.ax * off };
      const rv = releaseVel(s, s.kind);
      _sv.vx = rv.vx; _sv.vy = rv.vy; _sv.vz = rv.vz;
      let b = null;
      try { b = releaseStore(s.kind, p, _sv, { by: s.by, byPlayer: s.byPlayer, stateAct: s.stateAct, sortie:s.sortie, bunkerOrder:s.bunkerOrder }); } catch (e) { b = null; }
      if (s.group.userData.b2Spend) s.group.userData.b2Spend();
      if (typeof s.onRelease === "function") { try { s.onRelease(b, k, s); } catch (e) {} }
    }
    if (s.kind === "nuke") {
      note("Weapon released.", 2.4, { from:"Strategic Command", app:"messages", tv:false });
    }
  }

  /* THE ORDER. opts:
       x, z        the aimpoint (required, finite)
       kind        "nuke" (default) | "buster" | "bomb"
       count       stores released together (1..4)
       bomber      the parked record to fly (default: the Fort Brandt B-2)
       alt         pass altitude AGL (default per kind, SORTIE.ALT)
       by/byPlayer/stateAct  blame, forwarded verbatim to the release
       label       what to call the place in the warning line
       onRelease(bombRecord, k, sortie) / onEnd({crashed, rec})
     Returns { ok:true, sortie } or { ok:false, why } — a STRING the caller can
     put in front of the player: every refusal is a real world fact. */
  function strategicSortie(opts) {
    opts = opts || {};
    const kind = opts.kind || "nuke";
    if (CBZ.CONFIG.STRAT_NUKE_SORTIE === false || (kind === "nuke" && CBZ.CONFIG.STRAT_NUKE === false)) {
      return { ok: false, why: "Strategic Command is offline." };
    }
    if (!g || g.mode !== "city") return { ok: false, why: "Not here." };
    const tx = +opts.x, tz = +opts.z;
    if (!isFinite(tx) || !isFinite(tz)) return { ok: false, why: "Pick a target first." };
    // Concurrent nukes are supported by nks[] and nukefx.js; individual bombers
    // still gate themselves via bomberAvailable(rec).
    if (!opts.bomber && !b2rec && CBZ.strategicEnsureB2) { try { CBZ.strategicEnsureB2(); } catch (e) {} }
    const rec = opts.bomber || b2rec;
    if (!rec || !rec.group || !rec.group.parent) return { ok: false, why: "There's no bomber." };
    if (!bomberAvailable(rec)) return { ok: false, why: "The bomber isn't on its pad." };
    const pilot = sortieCrew(rec);
    if (!pilot && !rec.ownCrew) return { ok: false, why: "There's no crew left on the base." };
    // a bought airframe's own crew is not a body in the world: the claim
    // protocol only needs to know somebody alive is in the seat
    if (!claim(rec, pilot || { dead: false, name: "aircrew" })) return { ok: false, why: "The bomber can't take off." };
    if (pilot) pilot._milPilot = true;

    const home = { x: rec.pos.x, y: rec.pos.y || 0, z: rec.pos.z };
    let dx = tx - home.x, dz = tz - home.z;
    let len = Math.hypot(dx, dz);
    if (!(len > 1)) { dx = 0; dz = 1; len = 1; }      // ordered onto its own pad
    const ax = dx / len, az = dz / len;
    const grp = rec.group;
    if (grp.userData) grp.userData.fleetAsleep = false;
    grp.visible = true;
    grp.rotation.set(0, Math.atan2(ax, az) + (rec.modelYawOffset || 0), 0);   // models here face +Z at yaw 0
    // PUT THE MAN IN THE SEAT BEFORE THE AEROPLANE MOVES.
    if (pilot && CBZ.airSeatActor) {
      try {
        CBZ.airSeatActor({ group: grp, airClass: "airliner", displayName: (rec.model && rec.model.name) || "BOMBER", modelYawOffset: rec.modelYawOffset || 0 }, pilot);
      } catch (e) {}
    }
    const alt = Math.max(60, opts.alt || SORTIE.ALT[kind] || 210);
    const cruiseY = surfaceAt(tx, tz) + alt;
    // THE RUN-IN NEEDS ROOM. A bomber climbs at CLIMB m/s; a mark closer than
    // the climb (plus a straight run to line up) gets an INITIAL POINT first:
    // fly out past the pad, then turn back and run in at height.
    const need = SORTIE.ROLL + ((cruiseY - home.y) / SORTIE.CLIMB) * SORTIE.SPD + SORTIE.RUN;
    const wps = [];
    if (len < need) wps.push({ x: tx - ax * need, z: tz - az * need, ip: true });
    wps.push({ x: tx, z: tz, ip: false });
    const s = {
      rec: rec, group: grp, pos: grp.position, pilot: pilot, home: home,
      bayLocal: rec.b2 ? null : (rec.bayLocal || new THREE.Vector3(0, 1.0, 0)),
      tx: tx, tz: tz, ax: ax, az: az, dist: len, cruiseY: cruiseY, wps: wps,
      h: Math.atan2(ax, az), yawOff: rec.modelYawOffset || 0,
      kind: kind, count: Math.max(1, Math.min(4, (opts.count | 0) || 1)),
      by: opts.by, byPlayer: opts.byPlayer !== false, stateAct: !!opts.stateAct, sortie:opts.sortie, bunkerOrder:opts.bunkerOrder,
      onRelease: opts.onRelease, onEnd: opts.onEnd, label: opts.label || null,
      phase: "inbound", t: 0, sndT: 0, travelled: 0, vx: 0, vy: 0, vz: 0,
    };
    /* IT TAXIS TO THE RUNWAY FIRST. A bomber parked on Fort Brandt's apron
       used to start its take-off roll from the stand, straight at the target —
       across the taxiway, across the runway, over the wire. The base publishes
       the way out (stand -> apron lane -> taxiway -> threshold, from
       world/basekit.js's plan); the roll then runs down the runway, toward
       whichever end faces the mark. A bomber parked anywhere else (a pier, a
       bought airframe on another field) rolls from where it stands, as before. */
    const MB = CBZ._militaryBase;
    if (MB && MB.taxiFrom && home.x > MB.minX && home.x < MB.maxX && home.z > MB.minZ && home.z < MB.maxZ) {
      const tx0 = MB.taxiFrom(home.x, home.z, dx >= 0 ? 1 : -1);
      if (tx0 && tx0.points && tx0.points.length) {
        s.phase = "taxi"; s.taxi = { points: tx0.points, i: 0, heading: tx0.heading };
        // it leaves the stand facing the way it was parked, not the target
        s.hTaxi = (rec._aiHome && isFinite(rec._aiHome.heading) ? rec._aiHome.heading : 0) - (rec.modelYawOffset || 0);
        grp.rotation.set(0, s.hTaxi + (rec.modelYawOffset || 0), 0);
      }
    }
    sorties.push(s);

    return { ok: true, sortie: s };
  }
  CBZ.strategicSortie = strategicSortie;
  // the old name, kept for the bunker's release console
  CBZ.strategicNuclearSortie = function (opts) { return strategicSortie(Object.assign({}, opts || {}, { kind: "nuke" })); };
  CBZ.strategicB2Rec = function () { return b2rec; };
  CBZ.strategicBomberAvailable = function (rec) { return bomberAvailable(rec); };

  function tickSortie(s, dt) {
    if (!g || g.mode !== "city" || !s.group || !s.group.parent) { sortieEnd(s, false); return; }
    // Kill the man in the seat and the aeroplane is nobody's — it goes down.
    if (s.pilot && s.pilot.dead) { sortieEnd(s, true); return; }
    if (s.phase === "taxi") {
      // 24 m/s along the base's taxi route, turning crisply at the corners
      // (it does not crab sideways), then lined up on the runway heading
      const T = s.taxi, tp = T.points[T.i];
      const ddx = tp.x - s.pos.x, ddz = tp.z - s.pos.z, dd = Math.hypot(ddx, ddz);
      let err = (dd > 0.5 ? Math.atan2(ddx, ddz) : s.hTaxi) - s.hTaxi;
      while (err > Math.PI) err -= 2 * Math.PI;
      while (err < -Math.PI) err += 2 * Math.PI;
      s.hTaxi += Math.max(-1.8 * dt, Math.min(1.8 * dt, err));
      const taxiSpd = Math.abs(err) < 0.45 ? 24 : 0;
      const step = taxiSpd * dt;
      if (dd <= Math.max(step, 0.6)) {
        s.pos.x = tp.x; s.pos.z = tp.z;
        if (++T.i >= T.points.length) {
          // on the threshold: line up, then the roll starts from here
          let e2 = T.heading - s.hTaxi;
          while (e2 > Math.PI) e2 -= 2 * Math.PI;
          while (e2 < -Math.PI) e2 += 2 * Math.PI;
          if (Math.abs(e2) > 0.06) { s.hTaxi += Math.max(-1.8 * dt, Math.min(1.8 * dt, e2)); T.i = T.points.length - 1; }
          else { s.phase = "inbound"; s.h = T.heading; s.t = 0; s.travelled = 0; }
        }
      } else if (step > 0) {
        s.pos.x += ddx / dd * step; s.pos.z += ddz / dd * step;
      }
      s.group.rotation.set(0, s.hTaxi + s.yawOff, 0);
      s.vx = Math.sin(s.hTaxi) * taxiSpd; s.vz = Math.cos(s.hTaxi) * taxiSpd; s.vy = 0;
      const tud = s.group.userData;
      if (CBZ.milAirDrive && tud && tud.unitDrive) {
        _sortieDrive.thr = 0.35; _sortieDrive.agl = 0; _sortieDrive.speed = taxiSpd; _sortieDrive.vy = 0;
        CBZ.milAirDrive(s.group, _sortieDrive, dt);
      }
      return;
    }
    s.t += dt;
    const spd = s.phase === "inbound"
      ? Math.min(SORTIE.SPD, 25 + s.t * (SORTIE.SPD - 25) / SORTIE.TAKEOFF)   // the take-off roll
      : SORTIE.EGRESS_SPD;
    const step = spd * dt;
    const y0 = s.pos.y;
    // STEER: on the runway it holds the runway heading; airborne it turns
    // toward the next waypoint at TURN rad/s and banks into the turn
    let turn = 0;
    if (s.phase === "inbound" && s.travelled > SORTIE.ROLL && s.wps.length) {
      const w = s.wps[0];
      if (w.ip) {
        const dIp = Math.hypot(w.x - s.pos.x, w.z - s.pos.z);
        if (w.minD == null || dIp < w.minD) w.minD = dIp;
        // Advance past the IP when close OR once closest approach is passed
        // so the bomber can never get trapped orbiting an inside-radius IP.
        if (dIp < 220 || (w.minD < 520 && dIp > w.minD + 25)) s.wps.shift();
      }
      const wp = s.wps[0];
      let err = Math.atan2(wp.x - s.pos.x, wp.z - s.pos.z) - s.h;
      while (err > Math.PI) err -= 2 * Math.PI;
      while (err < -Math.PI) err += 2 * Math.PI;
      turn = Math.max(-SORTIE.TURN * dt, Math.min(SORTIE.TURN * dt, err));
      s.h += turn;
      s.err = err;
    }
    s.ax = Math.sin(s.h); s.az = Math.cos(s.h);
    s.pos.x += s.ax * step;
    s.pos.z += s.az * step;
    s.travelled += step;
    if (s.phase === "inbound" && s.travelled > SORTIE.ROLL) {
      // wheels up after the roll, then a real climb rate to the pass altitude
      s.pos.y = Math.min(s.cruiseY, s.pos.y + SORTIE.CLIMB * dt);
    }
    s.group.rotation.set(0, s.h + s.yawOff, dt > 0 ? -Math.max(-0.6, Math.min(0.6, (turn / dt) * 1.4)) : 0);
    s.vx = s.ax * spd; s.vz = s.az * spd; s.vy = dt > 0 ? (s.pos.y - y0) / dt : 0;

    // THE BOMBER IS THE WARNING: a repeating engine note keyed to the player's
    // TRUE distance, a far-off rumble that swells into an overhead roar.
    s.sndT -= dt;
    if (s.sndT <= 0 && CBZ.sfx) {
      s.sndT = SORTIE.WARN;
      const P = CBZ.player;
      const d = P && P.pos ? Math.hypot(s.pos.x - P.pos.x, s.pos.z - P.pos.z) : 999;
      try { CBZ.sfx("rumble", { dist: d, volume: 0.85, force: true, ghost: true }); } catch (e) {}
    }

    if (s.phase === "inbound") {
      // Warn the target once the bomber is actually on approach.
      // This stays on the private channel until an impact is confirmed.
      if (s.kind === "nuke" && !s.warned && s.travelled > SORTIE.ROLL &&
          Math.hypot(s.tx - s.pos.x, s.tz - s.pos.z) < 2600) {
        s.warned = true;
        note("Bomber approaching " + (s.label || "the target") + ". Take cover.", 4.2,
          { from:"Strategic Command", app:"messages", tv:false });
        CBZ.sfxAt?.("siren", s.tx, s.tz, { volume:0.4 });
      }
      // the bay opens only on the run-in: past the initial point, lined up on
      // the mark and at height (or, after two minutes, whatever it has)
      const onRun = s.wps.length === 1 && Math.abs(s.err || 0) < 0.12 && s.pos.y >= s.cruiseY - 12;
      if (s.travelled > SORTIE.ROLL && (onRun || s.t > 120)) {
        const sol = predictLanding(s);
        const along = (sol.x - s.tx) * s.ax + (sol.z - s.tz) * s.az;
        const over = (s.pos.x - s.tx) * s.ax + (s.pos.z - s.tz) * s.az;
        const cross = Math.abs((s.pos.x - s.tx) * s.az - (s.pos.z - s.tz) * s.ax);
        // half a frame of lead: let go on the frame whose landing point is
        // NEAREST the mark, not the first one past it
        const dAlong = s.prevAlong != null ? along - s.prevAlong : 0;
        s.prevAlong = along;
        const closeEnough = cross < 260;
        if ((closeEnough && (along + dAlong * 0.5 >= 0 || over >= 0)) || s.t > 120) {
          s.aimed = { x: sol.x, z: sol.z, t: sol.t, y: s.pos.y };
          letGo(s);
        }
      } else {
        s.prevAlong = null;
      }
    } else if (s.t > SORTIE.RTB) {
      sortieEnd(s, false);                            // feet dry, back on the pad
      return;
    }
    // THE AIRFRAME MOVES: wheels up once she is climbing away (a real gear
    // cycle is ~8 s), bay doors open on the run-in a few kilometres out and
    // shut again two seconds after the stores are gone.
    const ud = s.group.userData;
    if (CBZ.milAirDrive && ud && ud.unitDrive) {
      _sortieDrive.thr = 0.95;
      _sortieDrive.agl = Math.max(0, s.pos.y - s.home.y);
      _sortieDrive.speed = spd;
      _sortieDrive.vy = s.vy;
      CBZ.milAirDrive(s.group, _sortieDrive, dt);
    }
    if (ud.setGear) {
      const gw = (s.pos.y - s.home.y) > 6 ? 0 : 1, cur = ud.gearDown == null ? 1 : ud.gearDown;
      if (cur !== gw) ud.setGear(cur + Math.sign(gw - cur) * Math.min(Math.abs(gw - cur), dt / 6));
    }
    if (ud.setBay) {
      const dT = Math.hypot(s.tx - s.pos.x, s.tz - s.pos.z);
      const bw = s.phase === "inbound" ? (s.wps.length === 1 && dT < 4000 && s.pos.y >= s.cruiseY - 20 ? 1 : 0)
        : (s.t < 2.5 ? 1 : 0);
      const cur = ud.bayOpen || 0;
      if (cur !== bw) ud.setBay(cur + Math.sign(bw - cur) * Math.min(Math.abs(bw - cur), dt / 1.4));
    }
  }
  // 42.55 sits between playerair.js's strike flights (42.5) and airtraffic.js's
  // ambient fleet (42.7): all three move aircraft.
  CBZ.onUpdate(42.55, function (dt) {
    for (let i = sorties.length - 1; i >= 0; i--) tickSortie(sorties[i], dt);
  });

  // Read-only: what the strike console and any probe need to know.
  CBZ.strategicSortieState = function () {
    const s = sorties[0] || null;
    if (!s) {
      return {
        active: false, bomber: bomberAvailable(b2rec),
        crew: !!sortieCrew(b2rec), channelBusy: nuclearActive(),
      };
    }
    return {
      active: true, phase: s.phase, bomber: false, crew: true, kind: s.kind,
      channelBusy: nuclearActive(), count: sorties.length,
      x: s.pos.x, y: s.pos.y, z: s.pos.z,
      tx: s.tx, tz: s.tz,
      pilot: s.pilot ? (s.pilot.name || "aircrew") : null,
      aimed: s.aimed || null,      // where the solve said the stores would land, at release
    };
  };
  CBZ.strategicSorties = function () { return sorties.slice(); };


  // ---- the aftermath resolver (order 34.7 — after systems/impactbus.js's
  // wave (34.4), city/structural.js's ledger (34.45) and demolition's ticker
  // (34.5), so anything condemned this frame has already been handed on).
  let _lastEl = 0;
  CBZ.onUpdate(34.7, function (dt) {
    wireShelterGuard();
    // fresh-run detection (the C4 g.elapsed-rewind trick): a new run must not
    // inherit radiation zones, armed devices, falling bombs or a half-resolved
    // apocalypse from the previous life of the city.
    const el = g.elapsed || 0;
    if (el + 0.001 < _lastEl) {
      radZones.length = 0;
      for (const p of pendingBusters) p.store.abandoned = true;
      pendingBusters.length = 0;
      dropAllRounds();
      for (const a of armed) if (a.mesh && a.mesh.parent) a.mesh.parent.remove(a.mesh);
      armed.length = 0;
      run.active = false; run.onDone = null; run.sent = 0; run._called = null;
      nks.length = 0;
      sortieEndAll();                      // and every bomber goes back on its pad
      if (CBZ.impact && CBZ.impact.clearWaves) { try { CBZ.impact.clearWaves(); } catch (e) {} }
    }
    _lastEl = el;
    // radiation zones tick even after the resolution finishes
    if (radZones.length) {
      const now = CBZ.paceTime ? CBZ.paceTime() : 0;
      const P = CBZ.player;
      for (let i = radZones.length - 1; i >= 0; i--) {
        const zn = radZones[i];
        if (now - 0.0001 > zn.until) { radZones.splice(i, 1); continue; }
        if (!P || P.dead || g.mode !== "city") continue;
        const d = Math.hypot(P.pos.x - zn.x, P.pos.z - zn.z);
        if (d < zn.r && !(CBZ.strategicBunkerShelterAt && CBZ.strategicBunkerShelterAt(P.pos.x, P.pos.y, P.pos.z))) {
          zn._acc = (zn._acc || 0) + 4 * dt * (1 - d / zn.r + 0.25);
          if (zn._acc >= 2) {
            zn._acc = 0;
            try { CBZ.cityHurtPlayer(2, zn.x, zn.z, "radiation sickness", false, null, false); } catch (e) {}
          }
        }
      }
    }
    if (!nks.length) return;
    if (g.mode !== "city") { nks.length = 0; return; }      // mode flip mid-apocalypse
    for (let ni = nks.length - 1; ni >= 0; ni--) {
      const rec = nks[ni];
      rec.t += dt;

      /* COPS are a separate roster, but use the field's same arrival, pressure,
         horizontal drag and deterministic lethality. Their roster is compiled
         once, sorted once, and consumed through a cursor — never rescanned. */
      if (!rec.copsDone) {
        if (!rec.copQueue) {
          rec.copQueue = [];
          const cops = CBZ.cityCops || [], RK = nkKillR(), R2 = RK * RK;
          for (let i = 0; i < cops.length; i++) {
            const cp = cops[i];
            if (!cp || cp.dead || !cp.pos) continue;
            const dx = cp.pos.x - rec.x, dz = cp.pos.z - rec.z, d2 = dx * dx + dz * dz;
            if (d2 > R2) continue;
            const d = Math.sqrt(d2);
            const at = CBZ.impact && CBZ.impact.shockArrival
              ? CBZ.impact.shockArrival(d, 126) : d / 343;
            rec.copQueue.push({ ref: cp, d: d, at: at });
          }
          rec.copQueue.sort(function (a, b) { return a.at - b.at; });
        }
        let killed = 0, examined = 0;
        const EXAMINE_CAP = CBZ.isMobileDevice ? 6 : 24;                       // roster work per frame
        const KILL_CAP = CBZ.isMobileDevice ? 2 : 12;
        while (rec.copI < rec.copQueue.length && examined < EXAMINE_CAP && killed < KILL_CAP) {
          const job = rec.copQueue[rec.copI];
          if (job.at > rec.t) break;
          rec.copI++;
          const cp = job.ref;
          examined++;
          rec.copExamined++;
          if (!cp || cp.dead || !cp.pos) continue;
          if (CBZ.strategicBunkerShelterAt && CBZ.strategicBunkerShelterAt(cp.pos.x, cp.pos.y, cp.pos.z)) continue;
          const dx = cp.pos.x - rec.x, dz = cp.pos.z - rec.z;
          const dl = Math.hypot(dx, dz) || 1;
          const dir = { x: dx / dl, y: 0, z: dz / dl };
          const pk = lethalAt(job.d);
          const roll = CBZ.hash01 ? CBZ.hash01(cp.pos.x, cp.pos.z, 0x4e0c) : Math.random();
          const force = CBZ.impact && CBZ.impact.nuclearDragAt
            ? CBZ.impact.nuclearDragAt(job.d, 126) : 0;
          if (roll < pk) {
            if (CBZ.cityHurtCop) { try { CBZ.cityHurtCop(cp, 9999, {
              byPlayer: true, fromX: rec.x, fromZ: rec.z, dir: dir,
              force: Math.min(13.5, force), fling: 0, kind: "nuke" }); } catch (e) {} }
            killed++;
          } else if (force > 0.45 && CBZ.body && CBZ.body.hit) {
            const psi = CBZ.impact && CBZ.impact.nuclearPressureAt
              ? CBZ.impact.nuclearPressureAt(job.d, 126) : 0;
            try { CBZ.body.hit(cp, { dir: dir, force: force,
              knockdown: psi >= 2 ? 1.3 : 0 }); } catch (e) {}
          }
        }
        if (rec.copI >= rec.copQueue.length) {
          rec.copsDone = true;
          rec.copQueue = null;
        }
      }

      if (rec.t > rec.hold) nks.splice(ni, 1);
    }
  });

  /* ==========================================================================
     5) THE PLACED DEVICE — carry it in, set the timer, get out (or don't).
     Both verbs live in the ONE interaction registry (touch pills for free,
     HUD doctrine intact: no new chrome, the killfeed carries the deaths).
  ========================================================================== */
  const armed = [];                                   // {x,z,t,arm,mesh,beep,phase}
  /* THE PLANTED DEVICE. Same warhead the vault holds and the bay drops — it
     lies on its own transport skid with an arming panel bolted to the flank,
     because what you set down is a weapon, not a prop. The LED is the one
     thing on it that moves, and it says which PHASE the device is in: amber
     while it arms, red once the clock is running, and its strobe rate rides
     the clock down. Parked colours are minted once (module-lifetime, like
     every other pooled material here). */
  let _ledAmber = null, _ledRed = null, _ledDark = null;
  function ledMats() {
    if (_ledRed) return;
    _ledRed = new THREE.MeshBasicMaterial({ color: 0xff3030 });
    _ledAmber = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    _ledDark = new THREE.MeshBasicMaterial({ color: 0x321208 });
    _ledRed._shared = _ledAmber._shared = _ledDark._shared = true;
  }
  function deviceMesh() {
    ledMats();
    const gp = new THREE.Group();
    // the weapon itself, lying on its side, nose along +X (no rotation needed)
    const w = CBZ.nukeWarhead({ chute: false });
    gp.add(w);
    // a low transport skid so it is not floating on its own curvature
    const skid = new THREE.Mesh(bg(1.9, 0.10, 0.72), nukeMat(0x4a5058));
    skid.position.set(0, -WH.RAD - 0.05, 0);
    gp.add(skid);
    for (const s of [-0.62, 0.62]) {
      const chock = new THREE.Mesh(bg(0.16, 0.20, 0.60), nukeMat(0x3a4046));
      chock.position.set(s, -WH.RAD + 0.08, 0);
      gp.add(chock);
    }
    // THE ARMING PANEL — the reason this reads as armed and not as dropped
    const panel = new THREE.Mesh(bg(0.42, 0.26, 0.06), nukeMat(0x24282d));
    panel.position.set(-0.18, WH.RAD * 0.42, WH.RAD * 0.94);
    gp.add(panel);
    const led = new THREE.Mesh(bg(0.09, 0.09, 0.09), _ledRed);
    led.position.set(-0.05, WH.RAD * 0.42, WH.RAD * 1.02);
    gp.add(led);
    gp.userData.led = led;
    // the safing pin's pigtail, pulled: a small red flag on the tail
    const flag = new THREE.Mesh(bg(0.02, 0.13, 0.16), nukeMat(WH_COL.arm));
    flag.position.set(-WH.LEN * 0.5 + 0.10, WH.RAD + 0.10, 0);
    gp.add(flag);
    gp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    return gp;
  }
  // The device's LED, driven by phase. Swapping the MATERIAL rather than
  // toggling `visible` keeps the strobe readable from the far side of a
  // street, where a 9 cm cube blinking out reads as nothing at all.
  function ledPhase(a) {
    const led = a.mesh && a.mesh.userData && a.mesh.userData.led;
    if (!led) return;
    if (a.arm > 0) {
      // arming: a slow, deliberate amber pulse, one per beat
      const beat = NK.ARM / Math.max(1, NK.ARM_BEATS);
      led.material = ((a.arm % beat) / beat) < 0.55 ? _ledAmber : _ledDark;
      return;
    }
    // running: the strobe accelerates all the way down, so the device is
    // legible as "how long have I got" without a HUD element existing.
    const hz = a.t < 10 ? 8 : a.t < 30 ? 4 : 2;
    led.material = ((a.t * hz) % 1) < 0.5 ? _ledRed : _ledDark;
  }
  let _plantWired = false;
  function wirePlantZones() {
    if (_plantWired || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    const I = CBZ.interactions;
    const _plantTok = { x: 0, z: 0 };            // stable identity → no panel churn
    I.registerZone({
      id: "nuke-plant", thumb: "last armed", kind: "nukeplant", radius: 2,
      find: function (px, pz) {
        if (CBZ.CONFIG.STRAT_NUKE === false) return null;
        const P = CBZ.player;
        if (!P || P.dead || P.driving || P._aircraft) return null;
        if (invCount("Nuclear Device") <= 0) return null;
        _plantTok.x = px; _plantTok.z = pz;
        return _plantTok;
      },
      options: [{
        id: "nuke-plant-arm", slot: "e", bad: true,
        label: function () { return "Plant " + nkTimer() + "s"; },
        onSelect: function (t) {
          if (!invTake("Nuclear Device")) return;
          const gy = CBZ.floorAt ? CBZ.floorAt(t.x, t.z) : 0;
          const m = deviceMesh();
          m.position.set(t.x, gy + 0.45, t.z);
          if (CBZ.scene) CBZ.scene.add(m);
          armed.push({
            x: t.x, z: t.z, t: nkTimer(), arm: nkArm(), mesh: m, armBeep: -1,
            // seed the beep at the FIRST mark the clock will produce, so the
            // opening tone is not fired in the same frame as the arming alarm
            // (two cues 16 ms apart read as one doubled sample, which is the
            // exact note city/nukefx.js's own sfx block makes about `force`).
            beep: Math.ceil(nkTimer() / 10) * 10,
          });
          if (nkArm() > 0) {
            note("Hold to arm it. " + nkTimer() + " seconds to get away once it's armed.", 3.4,
              { from: "Device", app: "messages" });
          } else {
            note("DEVICE ARMED · " + nkTimer() + " seconds. Run.", 3.2);
          }
          if (CBZ.cityCrime) { try { CBZ.cityCrime(200, { x: t.x, z: t.z, type: "planting-explosives" }); } catch (e) {} }
        },
      }],
    });
    if (I.describe) I.describe("nukeplant", function () {
      return { label: "Nuclear Device", note: "Set it down, start the timer, and get far away" };
    });
    I.registerZone({
      id: "nuke-abort", thumb: "armed", look: false, kind: "nukearmed", radius: 3,
      find: function (px, pz) {
        let best = null, bd = 9;
        for (const a of armed) {
          const dx = a.x - px, dz = a.z - pz, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = a; }
        }
        return best;
      },
      options: [{
        id: "nuke-abort-do", slot: "e",
        // The verb changes with the phase: you SAFE a device that is still
        // arming and you ABORT one whose clock is already running. Same
        // action, and it is available in both — a sequence you cannot stop
        // is not a decision, it is a cutscene.
        label: function (a) {
          return a.arm > 0
            ? "Disarm " + Math.ceil(a.arm) + "s"
            : "Abort " + Math.ceil(a.t) + "s";
        },
        onSelect: function (a) {
          const i = armed.indexOf(a);
          if (i < 0) return;
          armed.splice(i, 1);
          if (a.mesh && a.mesh.parent) a.mesh.parent.remove(a.mesh);
          invAdd("Nuclear Device");
          note(a.arm > 0 ? "You disarmed it."
                         : "Countdown stopped. Your hands are still shaking.", 2.4);
        },
      }],
    });
    if (I.describe) I.describe("nukearmed", function (a) {
      return a.arm > 0
        ? { label: "ARMING", note: Math.ceil(a.arm) + " seconds to hot" }
        : { label: "ARMED DEVICE", note: Math.ceil(a.t) + " seconds on the clock" };
    });
    _plantWired = true;
  }

  // countdown tick + LED strobe + the last-ten beeps
  CBZ.onUpdate(34.75, function (dt) {
    ensureItems();
    wirePlantZones();
    if (!armed.length) return;
    if (g.mode !== "city") {                          // a mode flip disarms cleanly
      for (const a of armed) if (a.mesh && a.mesh.parent) a.mesh.parent.remove(a.mesh);
      armed.length = 0;
      return;
    }
    for (let i = armed.length - 1; i >= 0; i--) {
      const a = armed[i];
      /* ---- PHASE 1: ARMING. Three beats, one tone each, amber LED. Nothing
         about the world is committed yet and the safe verb is live. */
      if (a.arm > 0) {
        a.arm -= dt;
        ledPhase(a);
        const beat = NK.ARM / Math.max(1, NK.ARM_BEATS);
        const b = Math.ceil(a.arm / beat);
        if (b !== a.armBeep) {
          a.armBeep = b;
          sfx("key", { pitch: 0.72 + (NK.ARM_BEATS - b) * 0.16, volume: 0.55 });
        }
        if (a.arm <= 0) {
          a.arm = 0;
          note("DEVICE HOT · " + Math.ceil(a.t) + " seconds! Get to a car!", 3.6);
          if (CBZ.city && CBZ.city.big) { try { CBZ.city.big("The bomb is armed"); } catch (e) {} }
          if (CBZ.shake) { try { CBZ.shake(1.2); } catch (e) {} }
        }
        continue;
      }
      /* ---- PHASE 2: THE CLOCK. -------------------------------------------
         The cadence is CONTINUOUS, not a last-ten special case: one tone per
         10 s down to T-30, per 5 s to T-10, then per second. That is what
         makes the device audible as a rising pressure from across a block
         instead of silent until it is already too late to run. */
      a.t -= dt;
      ledPhase(a);
      const step = a.t > 30 ? 10 : a.t > 10 ? 5 : 1;
      const mark = Math.ceil(a.t / step) * step;
      if (mark !== a.beep) {
        a.beep = mark;
        const u = 1 - Math.max(0, Math.min(1, a.t / Math.max(1, nkTimer())));
        sfx("key", { pitch: 0.95 + u * 0.75, volume: 0.42 + u * 0.28 });
        // three spoken milestones, on the channel this file already uses
        if (mark === 60 || mark === 30) note(mark + " seconds.", 1.6, { from: "Device", app: "messages" });
        if (mark === 10 && CBZ.city && CBZ.city.big) { try { CBZ.city.big("10"); } catch (e) {} }
      }
      if (a.t <= 0) {
        armed.splice(i, 1);
        if (a.mesh && a.mesh.parent) a.mesh.parent.remove(a.mesh);
        nukeDetonate(a.x, a.z);
      }
    }
  });

  /* ==========================================================================
     6) INPUT + TOUCH SEAM + PREWARM
  ========================================================================== */
  // [B] — TAP releases one, HOLD walks a carpet. Same key family as the C4
  // charge on foot (explosives.js releases the key while you are flying), same
  // tap/hold grammar, so there is one bomb verb in the game and not two.
  const RUN_HOLD = 0.4;                              // seconds before a hold becomes a run
  let _bHeld = false, _bT = 0, _bRan = false;
  let _bombCamHeld = false;
  addEventListener("keydown", function (e) {
    if (e.defaultPrevented) return;                   // C4's capture handler may own B
    const k = (e.key || "").toLowerCase();
    if (k !== "b" && k !== "x") return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!g || g.mode !== "city" || g.state !== "playing" || CBZ.cityMenuOpen) return;
    const craft = flyingB2();
    if (!craft) {
      // A DEAD KEY MUST SAY SO. Fort Brandt parks a B-52H (the NPC War unit,
      // island_military.js) that looks like the aircraft these keys belong to
      // and is not flown on this bomb-bay path — same for the gunship, the
      // airliner and the Raptor. Pressing [B] in one of them was silent, which
      // reads as a broken control rather than the wrong airframe. We do NOT
      // preventDefault here: the key still belongs to whoever else wants it.
      if (!e.repeat && CBZ.player && CBZ.player._aircraft) payloadFlash("NO BOMB BAY · TAKE THE B-2", 2.6);
      return;                                         // only the B-2 owns these keys
    }
    e.preventDefault();
    if (k === "x") { if (!e.repeat) cyclePayload(); return; }
    if (e.repeat || _bHeld) return;
    _bHeld = true; _bT = 0; _bRan = false;
    _b2Legend = 0;                                    // you found the key
  });
  addEventListener("keyup", function (e) {
    const k = (e.key || "").toLowerCase();
    if (k !== "b" || !_bHeld) return;
    _bHeld = false; _bRan = false;
    if (run.active) { endRun("released"); return; }
    if (_bT < RUN_HOLD) dropPayload();                // a tap is one bomb
  });
  // a lost keyup (alt-tab mid-run) must not leave the trigger stuck down
  addEventListener("blur", function () {
    _bHeld = false; _bRan = false; _bombCamHeld = false;
    stopBombCine();
    if (run.active) endRun("released");
  });
  // (the hold timer itself is ticked inside the existing 12.45 updater — no
  // new updater order is claimed for a two-line state machine)

  // the touch layer (touch_vehicle.js agent) wires these to pills/buttons
  CBZ.strategicBombDrop = dropPayload;
  CBZ.strategicPayloadCycle = cyclePayload;
  CBZ.strategicPayloadSelect = pickPayload;
  CBZ.strategicPayloadLoad = function (k) { if (PAYLOADS.indexOf(k) >= 0) payload = k; };      // (as it was when the game was left: nothing is said)
  // The stations as the touch stores strip draws them: every store this jet
  // carries, in rack order, with what is left and which one is selected.
  CBZ.strategicStores = function () {
    const c = flyingB2();
    if (!c) return null;
    const out = [];
    for (const k of PAYLOADS) {
      if (!stationLoaded(k, c)) continue;
      out.push({ k: k, name: STORES[k].name, n: payloadCount(k, c), sel: k === payload });
    }
    return out;
  };
  // slide-hold seam for systems/touch_vehicle.js: press-and-hold the bomb pill
  // and you get the carpet run, exactly like holding [B] on a keyboard.
  CBZ.strategicBombHold = function (down) {
    if (down) { if (!_bHeld) { _bHeld = true; _bT = 0; _bRan = false; } return true; }
    if (!_bHeld) return false;
    _bHeld = false; _bRan = false;
    if (run.active) { endRun("released"); return true; }
    return dropPayload();
  };
  CBZ.strategicBombCameraHold = function (down) {
    const c = flyingB2();
    if (down) {
      if (!c) return false;
      _bombCamHeld = true;
      return startBombCine(c);
    }
    _bombCamHeld = false;
    stopBombCine();
    return true;
  };

  /* ---- MISSION SEAMS -------------------------------------------------------
     The roles/missions layer needs three questions answered and none of them
     should cost it a new bookkeeping system:
       "is a bomb run in progress"  -> strategicBombRunState()
       "start / stop one for me"    -> strategicBombRun(opts) / ...Abort()
       "how much have I levelled"   -> strategicDevastation()
     The devastation report is computed ON DEMAND from city/structural.js's
     ledger — this file keeps NO second tally of who wrecked what. `by` is set
     on every detonate() above, which is what makes the per-building
     attribution ("was this the player?") free.                              */
  CBZ.strategicBombRun = function (opts) { return startRun(opts || {}); };
  CBZ.strategicBombRunAbort = function () { endRun("aborted"); };
  CBZ.strategicBombRunState = function () {
    return {
      active: run.active, kind: run.kind,
      called: run._called != null,          // flown off-map vs. from the cockpit
      dropped: run.sent, requested: run.want,
      interval: run.interval, elapsed: +run.t.toFixed(2),
      inAir: bombs.length, cap: bombCap(), collapses: _runCollapses,
    };
  };
  CBZ.strategicBombCameraState = function () {
    return {
      active: bombCine.active,
      released: bombCine.released,
      impacts: bombCine.impacts,
      deaths: bombCineDeaths(),
      held: _bombCamHeld,
      hasImpact: bombCine.hasImpact,
      enabled: CBZ.CONFIG.STRAT_BOMB_CINEMATIC !== false,
    };
  };
  /* NUMERIC PROBE (CLAUDE.md's closed loop is math over live state, never
     frames). Answers, without dropping anything: where would a release from
     (x,y,z) at (vx,vy,vz) land, when, how fast, and how deep would a buster
     get. This is what a CDP probe asserts a bomb run against.               */
  CBZ.strategicBallistics = function (x, y, z, vx, vy, vz, kind) {
    const s = solveFall(+x || 0, +y || 0, +z || 0, +vx || 0, +vy || 0, +vz || 0, kind);
    return {
      t: +s.t.toFixed(3), x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2),
      speed: +s.speed.toFixed(2),
      lead: +Math.hypot(s.x - (+x || 0), s.z - (+z || 0)).toFixed(2),
      busterE: Math.round(energyOf("buster", s.speed)),
      busterPenCE: +busterPenCE(s.speed).toFixed(2),
      grav: GRAV, tau: tauOf(kind),
    };
  };
  /* THE FALL, for anybody who has to LEAD a release (playerair.js's strike
     flights): where and when a `kind` store let go at (x,y,z) with velocity
     (vx,vy,vz) lands — the very solve releaseStore() will run, drag and all.
     `out` is optional caller scratch. Unrounded, unlike the probe above. */
  CBZ.strategicFall = function (kind, x, y, z, vx, vy, vz, out) {
    const s = solveFall(+x || 0, +y || 0, +z || 0, +vx || 0, +vy || 0, +vz || 0, kind);
    out = out || {};
    out.t = s.t; out.x = s.x; out.y = s.y; out.z = s.z; out.speed = s.speed;
    return out;
  };
  CBZ.strategicGrav = GRAV;
  /* EVERY BOMB IN THE AIR, NOW — the storyboard cameras' contract
     (tools/strike-look.mjs rides the lowest one down). Read-only: a fresh
     array of plain {x, y, z, kind}, drawn or not. */
  CBZ.strategicBombsInAir = function () {
    const out = [];
    for (let i = 0; i < bombs.length; i++) {
      const b = bombs[i];
      bombAt(b, Math.min(b.t, b.sol.t), _bp);
      out.push({ x: _bp.x, y: _bp.y, z: _bp.z, kind: b.kind });
    }
    return out;
  };
  CBZ.strategicOnBombRun = CBZ.strategicOnBombRun || null;   // fn(report) — mission hook
  CBZ.strategicDevastation = function () {
    const A = CBZ.city && (CBZ.city.arena || CBZ.city);
    const out = { lots: 0, damaged: 0, burning: 0, collapsed: 0, doomed: 0, byPlayer: 0, frac: 0 };
    if (!A || !A.lots) return out;
    const S = CBZ.structure;
    // CONDEMNED-BUT-STILL-STANDING is the most interesting number a bomb run
    // produces — a district counting down. structural.js publishes it; we read
    // it, we do not keep a second tally (degrade-safe: absent ⇒ 0).
    if (S && S.doomed) { try { out.doomed = (S.doomed() || []).length; } catch (e) { out.doomed = 0; } }
    const PL = who();
    for (let i = 0; i < A.lots.length; i++) {
      const lot = A.lots[i];
      if (!lot.building) continue;
      out.lots++;
      if (lot.demolished) out.collapsed++;
      if (!S || !S.state) continue;
      let st = null;
      try { st = S.state(lot); } catch (e) { st = null; }
      if (!st || !st.stage) continue;
      out.damaged++;
      if (st.fires) out.burning++;
      if (st.stage >= 5 && !lot.demolished) out.collapsed++;
      if (st.by && (st.by === PL || st.by === CBZ.player)) out.byPlayer++;
    }
    out.frac = out.lots ? +(out.collapsed / out.lots).toFixed(4) : 0;
    return out;
  };
  /* The payload readout, as a NUMBER a probe can assert on (CLAUDE.md's closed
     loop is math over live state, never frames). `strip` is the exact string
     appended to #cityFlightHud, so a probe can prove the switch is VISIBLE
     without taking a screenshot: cycle, read strip, assert it changed. */
  CBZ.strategicPayloadReadout = function () {
    const c = flyingB2();
    return {
      b2: !!c, payload: payload, short: STORES[payload].name,
      count: payloadCount(payload, c),
      strip: c ? payloadHudText(c) : "",
      flash: +_payFlash.toFixed(2), tag: _payTag, legend: +_b2Legend.toFixed(2),
      feedback: CBZ.CONFIG.STRAT_PAYLOAD_FEEDBACK !== false,
      el: (typeof document !== "undefined" && document.getElementById)
        ? !!document.getElementById("cityFlightHud") : false,
    };
  };
  CBZ.strategicState = function () {
    const c = flyingB2();
    return {
      b2: !!c, payload: payload,
      bombs: c ? (c.bombAmmo | 0) : 0,
      jdams: c ? (c.jdamAmmo | 0) : 0,
      busters: invCount("Bunker Buster"),
      nukes: c ? (c.nukeAmmo | 0) : 0,
      maxNukes: c ? (c.maxNukeAmmo | 0) : B2_NUKES,
      portableNukes: invCount("Nuclear Device"),
      armed: armed.length,
      inAir: bombs.length, cap: bombCap(),
      run: run.active ? { kind: run.kind, sent: run.sent, want: run.want, called: run._called != null } : null,
      bombCamera: CBZ.strategicBombCameraState(),
      nukeActive: nks.length > 0,
      nukeCount: nks.length,
      rad: radZones.length,
      bus: !!CBZ.detonate, ledger: !!CBZ.structure,
      /* ---- THE TWO ROUTES TO A DETONATION, AS NUMBERS ------------------
         Both are here so a probe can assert on them without dropping a
         weapon: the ground clock and its arming beat, and the air route's
         delivery profile at any release altitude. `deliveryAt(h)` is the
         one honest answer to "how long from when it leaves the bay". */
      plantTimer: nkTimer(), plantArm: nkArm(),
      plantLive: armed.map(function (a) {
        return { arm: +Math.max(0, a.arm).toFixed(2), t: +Math.max(0, a.t).toFixed(2) };
      }),
      escape: {
        // the derivation NK.TIMER is solved from — see its comment
        reach: 900, onFoot: +(900 / 11.9).toFixed(1), byCar: +(900 / 22).toFixed(1),
        bomberClear: +(900 / 105).toFixed(2), targetFall: RET.T_ESCAPE,
      },
      /* THE CONSEQUENCE MODEL, AS NUMBERS. Every one is read LIVE off
         city/nukefx.js's published rings, so this object proves that this
         file holds no second copy of the yield, the radii or the fatality
         curve — if the bus row moves, all of these move with it. */
      nuke: (function () {
        const T = rings();
        return {
          yieldKt: T ? T.W : null,
          fireball: T ? +T.fireball.toFixed(0) : null,
          psi20: T ? +T.psi20.toFixed(0) : null,
          psi5: T ? +T.psi5.toFixed(0) : null,
          psi2: T ? +T.psi2.toFixed(0) : null,
          psi1: T ? +T.psi1.toFixed(0) : null,
          copSweep: +nkKillR().toFixed(0),
          instantDeath: +nkPlayerR().toFixed(0),
          radZone: +nkRadR().toFixed(0),
          hold: 24,
          // the measured curve, sampled where this file actually uses it
          killed: [126, 504, 1109, 1533, 2016, 2554].map(function (r) {
            return { r: r, p: +lethalAt(r).toFixed(3) };
          }),
        };
      })(),
      /* THE DELIVERY PROFILE AT EVERY BAND, AS A TABLE. Deliberately an
         ARRAY OF PLAIN OBJECTS and not a function(agl): a CDP probe reads
         this through Runtime.evaluate with returnByValue, and JSON drops a
         function property SILENTLY — an audit surface that vanishes when
         serialised is worse than no audit surface. These are the same
         altitudes the retardFor block's measured table quotes, so the
         comment and the runtime can be diffed against each other. */
      delivery: [80, 150, 300, 600, 1200].map(deliveryProfile),
    };
  };
  // one row of the table above: what a nuclear round released at `agl` does.
  function deliveryProfile(agl) {
    const h = Math.max(1, +agl || 300);
    const bal = (EJECT_MS + Math.sqrt(EJECT_MS * EJECT_MS + 2 * GRAV * h)) / GRAV;
    const r = retardFor("nuke", h, -EJECT_MS, 0);
    if (!r) {
      return { agl: h, retarded: false, fall: +bal.toFixed(2), ballistic: +bal.toFixed(2),
               vt: 0, deploy: -1, snatch: 0, bomberClear: Math.round(bal * 105) };
    }
    // the same bracketed bisection solveRetard runs, on a zero-surface column
    const dv = r.v0 - r.vt;
    const yA = function (d) { return r.y0 - r.vt * d - r.tau * dv * (1 - Math.exp(-d / r.tau)); };
    let lo = 0, hi = 4;
    while (yA(hi) > 0 && hi < 60) hi *= 2;
    for (let i = 0; i < 28; i++) { const m = (lo + hi) * 0.5; if (yA(m) > 0) lo = m; else hi = m; }
    const fall = r.t0 + (lo + hi) * 0.5;
    return {
      agl: h, retarded: true, fall: +fall.toFixed(2), ballistic: +bal.toFixed(2),
      vt: +r.vt.toFixed(1), deploy: r.t0, snatch: +r.v0.toFixed(1),
      bomberClear: Math.round(fall * 105),
    };
  }

  // ---- PREWARM PARK: the lazy materials this file spawns mid-fight (bombs,
  // the device) sit invisible in the scene from load, so core/fxwarm's
  // renderer.compile(scene, camera) builds their programs on the play-start
  // beat instead of a mid-fight freeze (the fxwarm doctrine). The cloud
  // materials that used to be parked here left with the cloud — city/nukefx.js
  // owns that spectacle and its own prewarm now.
  /* THE BOMBER is built when a sortie is called, so its programs (the bay
     doors' two-sided skin, the inlet mouths that carry no normals, the wheel
     wells) linked on the frame it first drew, over the target. Declared to
     the warm-up instead (core/fxwarm.js, THE DECLARED WARM SETS): one is
     built off-scene as soon as the unit file is on the page, for its
     programs only. */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "unit:b2_spirit", order: 72, upload: false,
    ready: function () { const M = CBZ.milModels; return !!(CBZ.game && CBZ.game.mode === "city" && M && M.has && M.has("b2_spirit")); },
    make: function () { const gp = makeB2({}); return gp ? [gp] : []; },
  });
  let _warmed = false;
  CBZ.onAlways(1.1, function () {
    if (_warmed || !CBZ.scene) return;
    _warmed = true;
    try {
      const park = new THREE.Group();
      park.name = "strategic-fx-prewarm";
      park.visible = false;
      park.add(MU.build("mk84")); park.add(MU.build("jdam")); park.add(MU.build("gbu28")); park.add(deviceMesh());
      park.position.set(0, -400, 0);
      CBZ.scene.add(park);
    } catch (e) {}
  });
})();
