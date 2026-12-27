/* ============================================================
   systems/helditems.js — THE CHARGE, THE DETONATOR AND THE FRAG ARE IN
   YOUR HAND, AND THE ONE USE INPUT DOES WHAT THE THING IN YOUR HAND DOES.

   OWNER (2026-09-28): "it's not clear how to use it (you hold to use it). It
   shouldn't be its own button, that's dumb; it should be something you have
   to hold."

   Before: a dedicated C4 button on the glass with a tap/hold grammar you had
   to be told about ([B] tap = plant, hold = detonate), and a grenade that
   left your pocket the instant you touched its hotbar cell.

   Now (rules in systems/helditem_model.js, pure and node-checked):
     select the CHARGE cell (or [B]) -> the brick is in your right hand. Look
       at a wall / door / car / person / the ground within reach and a ghost
       of the brick lies flush on it. HOLD use: the hand pushes forward and
       presses it on. Tap to throw it, even at a nearby target.
     a charge is out -> a DETONATOR cell appears. In your hand, press use:
       your fingers squeeze its lever and everything goes.
     select the GRENADE cell -> the frag is in your hand. HOLD use: the ring
       comes out and the arm winds back. RELEASE: the throw, harder the
       longer you held.
     select the GAUZE cell (a roll you carry) -> the roll is in your hand.
       HOLD use (or keep the cell's digit held): you wrap your worst open
       wound, both hands low, one circling the other (systems/vitals.js runs
       the clock, ~4 s, and stops it if you are hit or walk off). LET GO
       early: you stop, the roll stays in your hand.
   Drawing a gun puts the item away; selecting the item holsters the gun.

   Seams: CBZ.heldItem = { current(), select(kind), clear(), use(down),
   fpHold(vm, fistT, handR, handL) } (fpsmode.js calls fpHold in its viewmodel
   pass and use() at the top of fireControl; touch.js's FIRE calls use()).
   Explosives: CBZ.cityC4PlantAt / cityC4Throw / cityC4Detonate
   (city/explosives.js); frag: CBZ.cityThrowFromInventory({power}).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.heldItemModel) return;
  const M = CBZ.heldItemModel;

  /* A GAME'S OWN THING IN THE HAND (an extinguisher, a bar, a bottle): the game
     says what it is and what using it does, this file puts it in the hand and
     hands it the one use input, in both views. def = {
       build(), have(), use(down) -> false when the press is not for it,
       grip: {pose, basis, off}, plumb: it hangs straight down whatever the wrist does,
       fp(T, L, prop) moves the first-person wrists, tp(ch, prop, at) the body's
       (at = the default place for the right hand, world; change it) } */
  const DEF = Object.create(null);

  let held = null;          // "c4" | "mine" | "detonator" | "grenade" | "smoke" | "bandage" | "phone" | "rod" | "board" | null
  let down = false, downT = 0;
  let pressedT = 0;         // the push-and-return after a brick goes on
  let squeezeT = -1, squeezeFired = false;
  let throwGone = 0;        // the frag has left the hand; a fresh one comes up after
  let ghostPl = null;       // this frame's placement under the look
  let lastMode = "";
  const hinted = new Set();

  function game() { return CBZ.game || {}; }
  function mode() { return game().mode || ""; }
  function blastLive() { return CBZ.modeHas ? CBZ.modeHas("blast") : mode() === "city"; }
  function c4Count() { try { return CBZ.cityC4Count ? CBZ.cityC4Count() | 0 : 0; } catch (e) { return 0; } }
  function planted() { try { return CBZ.cityC4Planted ? CBZ.cityC4Planted() | 0 : 0; } catch (e) { return 0; } }
  function placeable() { return held === "c4" || held === "mine"; }
  function canPlace() {
    if (held === "mine") return CBZ.cityMineCount?.() > 0 && CBZ.cityMinePlanted?.() < CBZ.cityMineMaxPlanted?.();
    return c4Count() > 0 && planted() < (CBZ.cityC4MaxPlanted?.() ?? M.MAX_OUT);
  }
  function econMode() { return CBZ.economyMode ? CBZ.economyMode() : mode() === "city"; }
  function grenades() { try { return econMode() && CBZ.cityGrenadeCount ? CBZ.cityGrenadeCount() | 0 : 0; } catch (e) { return 0; } }
  function smokes() { try { return econMode() && CBZ.citySmokeCount ? CBZ.citySmokeCount() | 0 : 0; } catch (e) { return 0; } }
  function rolls() { try { return CBZ.vitals && CBZ.vitals.bandages ? CBZ.vitals.bandages() | 0 : 0; } catch (e) { return 0; } }
  function boards() { return econMode() ? (game().cityInv || {}).Snowboard | 0 : 0; }
  function wrapping() { try { return !!(CBZ.vitals && CBZ.player && CBZ.vitals.bandaging(CBZ.player) >= 0); } catch (e) { return false; } }
  function state() {
    const live = blastLive();
    return { c4: live ? c4Count() : 0, mines: live ? CBZ.cityMineCount?.() || 0 : 0, planted: live ? planted() : 0, grenades: grenades(), rod: !!(CBZ.fishRodOut && CBZ.fishRodOut()), smokes: smokes(), bandages: rolls(), boards: boards(), wrapping: wrapping(), held: held };
  }
  function gunDrawn() { try { return !!(CBZ.fpsArmed && CBZ.fpsArmed()); } catch (e) { return false; } }
  function holsterGun() {
    if (!gunDrawn()) return;
    if (econMode() && CBZ.cityHolster) CBZ.cityHolster(true);
    else if (CBZ.playerHolster) CBZ.playerHolster(true);
  }
  // cuffed (CBZ.arrest.playerCuffed): hands behind the back hold nothing
  function cuffed() { const C = CBZ.cuffedPlayer; return !!(C && C.on && C.on()); }
  function sfx(name, o) { if (CBZ.sfx) { try { CBZ.sfx(name, o || {}); } catch (e) {} } }

  function setHeld(k) {
    if (k === held) return;
    // the roll leaves your hand: whatever wrap was going stops there
    if (held === "bandage" && wrapping() && CBZ.vitals) CBZ.vitals.cancelBandage(CBZ.player);
    held = k;
    ghostPl = lastPl = null;
    down = false; downT = 0; squeezeT = -1; squeezeFired = false; throwGone = 0; pressedT = 0;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  function select(kind, item) {
    if (cuffed()) return false;
    // (cans of several colours are one thing in the hand: picking another colour changes the can, not the hand)
    if (kind === "smoke" && CBZ.citySmokeItem) { const was = CBZ.citySmokeItem(), now = CBZ.citySmokeItem(item); if (held === "smoke" && item && now !== was) { if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true; } }
    const k = DEF[kind] ? (DEF[kind].have() ? kind : null) : M.resolveHeld(kind, state());
    if (!k) return false;
    if (k === held) { setHeld(null); sfx("equip", { volume: 0.25 }); return true; }   // picked again = put away
    holsterGun();
    setHeld(k);
    if (placeable() && !hinted.has(k) && CBZ.city?.note) {
      hinted.add(k);
      const action = CBZ.isMobileDevice || CBZ.touchMode ? "Tap" : "Click";
      CBZ.city.note(action + " to throw · Hold to stick" + (k === "mine" ? " · Arms in 2s" : ""), k === "mine" ? 3 : 2.4);
    }
    sfx("equip", { volume: 0.4 });
    return true;
  }

  // ---- USE: the one input -------------------------------------------------
  function use(isDown) {
    if (!held) return false;
    const G = game(), P = CBZ.player;
    if (G.state !== "playing" || !P || P.dead) return false;
    if (CBZ.cityMenuOpen) return false;
    if (held === "board") return true;       // (both hands are its: no punch, no shot)
    if (DEF[held]) return P.driving ? false : DEF[held].use(!!isDown) !== false;
    if (held === "detonator") {
      if (isDown && squeezeT < 0) { squeezeT = 0; squeezeFired = false; }
      return true;
    }
    if (held === "rod") { if (isDown && CBZ.fishUse) CBZ.fishUse(); return true; }      // strike, or reel in
    if (held === "bandage") {
      // hold = wrap the worst open wound (vitals keeps the clock and finishes
      // it); let go before it is done = stop. Nothing open: nothing happens.
      const VT = CBZ.vitals;
      if (!VT) return true;
      down = !!isDown;
      if (isDown) { if (VT.bandaging(P) < 0) VT.bandage(P); }
      else if (VT.bandaging(P) >= 0) VT.cancelBandage(P);
      return true;
    }
    if (P.driving) return false;           // the brick and the frag want both feet on the ground
    if (placeable()) {
      if (throwGone > 0 || pressedT > 0) return true;
      if (isDown && !down) { down = true; downT = 0; }
      else if (!isDown && down) {
        // A completed press consumes down in tick(). Release cannot also throw it.
        down = false;
        if (canPlace()) {
          lastPl = ghostPl = null; throwGone = THROW; flown = pinned = false;
        }
      }
      return true;
    }
    if (thrown()) {
      if (throwGone > 0) return true;
      if (isDown) { down = true; downT = 0; pinned = true; }
      else if (down) { down = false; throwPow = M.throwPower(downT); throwGone = THROW; flown = false; if (pinned) pin(); }
      return true;
    }
    return false;
  }

  /* THE THROW, one movement in both views: the free hand takes the ring and pulls it away (PIN), the arm goes
     up and back behind the ear as long as the button is held, and on letting go comes over and
     through: the thing leaves the hand at LEAVE, the arm runs out downward and across. */
  const PRESS = 0.8, _pv = new THREE.Vector3(); let lastPl = null;      // the hands stay on it that long
  function pressAt() { return down ? ghostPl : pressedT > 0 ? lastPl : null; }
  const PIN = 0.3, THROW = 0.62, LEAVE = 0.13;
  let pinned = false, throwPow = 1, flown = false;
  const thrown = function () { return held === "grenade" || held === "smoke"; };
  function pin() { pinned = false; sfx("switch", { volume: 0.5, pitch: 1.6 }); }
  const winding = () => thrown() || (placeable() && (throwGone > 0 || (down && !ghostPl)));
  function throwTick(inMotion) {
    if (placeable()) {
      if (inMotion && !flown && THROW - throwGone >= LEAVE) {
        flown = true;
        if (held === "mine" ? CBZ.cityMineThrow?.() : CBZ.cityC4Throw?.()) sfx("whoosh", { volume: 0.4 });
        else throwGone = 0;
      }
      return;
    }
    if (!thrown()) return;
    if (down && pinned && downT >= PIN * 0.62) pin();
    if (inMotion && !flown && THROW - throwGone >= LEAVE) { flown = true; if (CBZ.cityThrowFromInventory) { try { CBZ.cityThrowFromInventory({ power: throwPow, item: held === "grenade" ? M.GRENADE_ITEM : CBZ.citySmokeItem ? CBZ.citySmokeItem() : null, held: true }); } catch (e) {} } }
  }
  // 0..1 up and back, 0..1 over and through, 0..1 back to rest
  const s01 = function (a, b, v) { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  function throwPhase(o) {
    const t = throwGone > 0 ? THROW - throwGone : 0; o.pin = down && !placeable() ? s01(0, PIN * 0.6, downT) * (1 - s01(PIN, PIN + 0.25, downT)) : 0; o.pull = down && !placeable() ? s01(PIN * 0.6, PIN, downT) : 0;
    // A quick toss starts at the presented hand. Ease into a shorter
    // wind-up instead of snapping behind the shoulder for a single frame.
    o.wind = placeable() ? s01(0, .10, Math.min(downT, .1) + t) :
      down ? s01(PIN * 0.8, PIN + 0.32, downT) : throwGone > 0 ? 1 : 0;
    o.go = throwGone > 0 ? s01(placeable() ? .04 : 0, .2, t) : 0;
    o.end = throwGone > 0 ? s01(.3, THROW, t) : 0;
    return o;
  }
  const PH = { pin: 0, pull: 0, wind: 0, go: 0, end: 0 };

  // ---- the props ------------------------------------------------------------
  const PROPS = { fp: {}, tp: {} };
  /* THE GAUZE ROLL: a real one is 5 cm across and 5-7 cm wide, woven, the
     end face showing the wound spiral. A short open tube for the body, two
     end discs, and a tail of gauze hanging off it. Local +X is its axle. */
  function buildRoll() {
    const g = new THREE.Group();
    const cloth = new THREE.MeshLambertMaterial({ color: 0xebe6d8 });
    const end = new THREE.MeshLambertMaterial({ color: 0xd9d3c3 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.055, 16, 1, true), cloth);
    body.rotation.z = Math.PI / 2;
    g.add(body);
    for (let s = -1; s <= 1; s += 2) {
      const d = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.026, 16), end);
      d.position.x = s * 0.0275; d.rotation.y = s * Math.PI / 2;
      g.add(d);
    }
    const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.07), new THREE.MeshLambertMaterial({ color: 0xebe6d8, side: THREE.DoubleSide }));
    tail.position.set(0, -0.045, 0.024); tail.rotation.x = 0.25;
    g.add(tail);
    return g;
  }
  function buildProp(kind) {
    let m = null;
    if (DEF[kind]) m = DEF[kind].build();
    else if (kind === "c4" && CBZ.buildC4Brick) m = CBZ.buildC4Brick(THREE);
    else if (kind === "mine") m = CBZ.buildProximityMine?.(THREE) || CBZ.cityMineMesh?.();
    else if (kind === "detonator" && CBZ.buildC4Detonator) m = CBZ.buildC4Detonator(THREE);
    else if (kind === "bandage") m = buildRoll();
    else if (kind === "board" && CBZ.createSnowboard) { m = new THREE.Group(); m.add(CBZ.createSnowboard()); }
    else if (kind === "rod" && CBZ.fishRodProp) m = CBZ.fishRodProp();             // city/fishing.js's
    else if (kind === "phone" && CBZ.phoneBuildProp) m = CBZ.phoneBuildProp();   // city/phone.js's handset
    else if (kind === "grenade" && CBZ.grenadeMesh || kind.indexOf("smoke") === 0 && CBZ.smokeCanMesh) {
      m = kind === "grenade" ? CBZ.grenadeMesh(THREE) : CBZ.smokeCanMesh(THREE, kind.slice(6));
      if (m) {
        // held at its real size (9 cm tall), whatever the thrown-read boost is
        const box = new THREE.Box3().setFromObject(m), sz = box.getSize(new THREE.Vector3());
        if (sz.y > 1e-4) m.scale.multiplyScalar((kind === "grenade" ? 0.09 : 0.15) / sz.y);
      }
    }
    // what it is, for the hold engine (systems/actorweapons.js CBZ.holds.classOf)
    if (m) m.userData.heldKind = kind.indexOf("smoke") === 0 ? "smoke" : kind;
    return m;
  }
  // FP copies ride the viewmodel's late queue (after its depth clear), so they
  // get their own material clones: the world's charges keep the shared set.
  const look = function (k) { return k === "smoke" ? "smoke:" + (CBZ.citySmokeColour ? CBZ.citySmokeColour() : "white") : k; };      // (a can for each colour)
  function fpProp(kind) {
    kind = look(kind);
    if (PROPS.fp[kind] !== undefined) return PROPS.fp[kind];
    const m = buildProp(kind);
    if (m) m.traverse(function (o) {
      o.frustumCulled = false; o.renderOrder = 1001;
      if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.depthTest = true; o.material.depthWrite = o.material.opacity >= 1; }
    });
    PROPS.fp[kind] = m || null;
    return PROPS.fp[kind];
  }
  function tpProp(kind) {
    kind = look(kind);
    if (PROPS.tp[kind] !== undefined) return PROPS.tp[kind];
    const m = buildProp(kind);
    if (m) m.traverse(function (o) { o.userData.dynamic = true; });
    PROPS.tp[kind] = m || null;
    return PROPS.tp[kind];
  }

  // How each prop sits in a closed hand. Hand frame (systems/fphands.js): +X
  // across the palm (the grip axis), +Y the back of the hand, +Z up the arm;
  // gripCentre(pose) is the middle of what the fingers close round.
  const GRIP = {
    // too thick for a fist: the palm lies on the face with the receiver (clear of
    // the hand, +X), the fingers over the far edge, the back free to go on a wall
    c4: { pose: "hook", basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at: [0.02, -0.057, -0.034] },
    // the disk the same way, by its rim
    mine: { pose: "hook", basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at: [0, -0.041, 0.008] },
    // the detonator's body runs along the grip axis, its lever (-Z face) in the fingers
    detonator: { pose: "hold22", basis: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], off: [0, 0, 0] },
    // fuze up past the thumb, the lever in the web of the hand
    grenade: { pose: "hold34", basis: [[0, 0, 1], [-1, 0, 0], [0, -1, 0]], off: [0, 0, 0] },
    smoke: { pose: "hold34", basis: [[0, 0, 1], [-1, 0, 0], [0, -1, 0]], off: [0, 0, 0] },
    // the roll's axle along the grip axis, held in the fingers
    bandage: { pose: "hold34", basis: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], off: [0, 0, 0] },
    // the handset's long edge up the fingers, its back in the palm, the glass out
    phone: { pose: "hold34", basis: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], off: [0, -0.012, 0.02] },
    // the rod by its reel seat, tip out past the thumb, the reel hanging under the fist
    rod: { pose: "hold22", basis: [[0, 0, 1], [-1, 0, 0], [0, -1, 0]], off: [0, 0, 0] },
  };
  /* THE ROD IS AIMED, NOT GRIPPED SQUARE: a handle crosses the palm slantwise,
     nearly in line with the forearm. ROD_HAND is the right hand's own frame in
     the view (palm to the left, thumb on top), ROD_IN_HAND the rod turned in it
     so its tip goes out ahead and up and the reel hangs down. */
  const frame = function (x, y, z) { return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
  const ROD_UP = 0.60;                                         // the tip's rise at rest (radians over level)
  const ROD_HAND = (function () {
    const z = new THREE.Vector3(0.16, 0.02, 0.98).normalize(), y = new THREE.Vector3(1, 0.10, 0), x = new THREE.Vector3();
    x.crossVectors(y, z).normalize(); y.crossVectors(z, x).normalize(); return frame(x, y, z);
  })();
  const ROD_IN_HAND = (function () {
    const y = new THREE.Vector3(-0.07, Math.sin(ROD_UP), -Math.cos(ROD_UP)).normalize(), z = new THREE.Vector3(0, -1, 0), x = new THREE.Vector3();
    x.crossVectors(y, z).normalize(); z.crossVectors(x, y); return ROD_HAND.clone().invert().multiply(frame(x, y, z));
  })();
  const _rq = new THREE.Quaternion(), _rx = new THREE.Vector3(1, 0, 0);
  const _gc = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
  const _mb = new THREE.Matrix4();
  function seatInHand(prop, kind, FPH) {
    const G = GRIP[kind];
    if (FPH && FPH.gripCentre) FPH.gripCentre(G.pose, _gc); else _gc.set(0, -0.05, -0.04);
    if (G.at) prop.position.fromArray(G.at); else prop.position.set(_gc.x + G.off[0], _gc.y + G.off[1], _gc.z + G.off[2]);
    _bx.fromArray(G.basis[0]); _by.fromArray(G.basis[1]); _bz.fromArray(G.basis[2]);
    _mb.makeBasis(_bx, _by, _bz);
    prop.quaternion.setFromRotationMatrix(_mb);
    if (kind === "rod") prop.quaternion.copy(ROD_IN_HAND);
  }

  // the detonator lever and the frag's ring follow the hand's state
  const _pq = new THREE.Quaternion(), _uq = new THREE.Quaternion(), _uy = new THREE.Vector3(0, 1, 0);
  // hung from its handle: upright in the frame `up` (the view, or the body's own turn), whatever the wrist does
  function plumb(prop, up, yaw) {
    if (!prop.parent) return;
    prop.parent.getWorldQuaternion(_pq).invert();
    if (up) up.getWorldQuaternion(_uq); else _uq.setFromAxisAngle(_uy, yaw);
    prop.quaternion.copy(_pq).multiply(_uq);
  }
  function animProp(prop, kind) {
    if (!prop) return;
    if (kind === "detonator" && prop.userData.lever) {
      const o = prop.userData.leverOpen, s = prop.userData.leverShut;
      const k = squeezeT < 0 ? 0 : Math.min(1, squeezeT / 0.1) * (squeezeT > 0.4 ? Math.max(0, 1 - (squeezeT - 0.4) / 0.2) : 1);
      prop.userData.lever.rotation.x = o + (s - o) * k;
    }
    if ((kind === "grenade" || kind === "smoke") && prop.userData.ring) prop.userData.ring.visible = !(down && !pinned) && !(throwGone > 0);
  }

  /* FIRST PERSON: fpsmode.js calls this in its viewmodel pass, the same slot
     systems/verbs_pickup.js's fpPickup uses. It owns the RIGHT wrist target
     while an item is held, and parents the prop to the right hand, so the
     arm IK, the hand and the thing in it are one object. */
  const PRESENT = { x: 0.15, y: -0.13, z: 0.02, roll: 0.55, bend: 0.12 };
  function fpHold(vm, fistT, handR) {
    const mine = held ? look(held) : "";
    for (const k in PROPS.fp) { const p = PROPS.fp[k]; if (p && k !== mine && k !== "phone") p.visible = false; }
    if (!held || !handR || !fistT || !fistT[0]) return false;
    // the phone: city/phone.js holds the handset up at reading distance and
    // poses this wrist under it (one handset for the eye, whatever the view)
    // the board: under the arm at the hip, its nose low on the right of what he sees. (ridden, it is under his feet)
    if (held === "board") {
      const b = fpProp("board"); if (!b) return false;
      b.visible = !!vm && !CBZ.player?._snowboard; if (!b.visible) return false;
      if (b.parent !== vm) { vm.add(b); b.position.set(0.44, -0.43, -0.40); b.rotation.set(0.10, 0.10, -Math.PI / 2); }
      fistT[0].vis = false; return true;
    }
    if (held === "phone") return !!(CBZ.phoneFpHold && CBZ.phoneFpHold(vm, fistT[0], handR));
    const prop = fpProp(held);
    if (!prop) return false;
    const FPH = CBZ.fpHands;
    if (prop.parent !== handR) { handR.add(prop); seatInHand(prop, held, FPH); }
    prop.visible = !(throwGone > 0 && flown) && !(placeable() && !down && pressedT > 0 && lastPl);
    animProp(prop, held);
    const T = fistT[0];
    T.vis = true; T.hook = 0;
    T.curl = GRIP[held].pose;
    T.x = PRESENT.x; T.y = PRESENT.y; T.z = PRESENT.z; T.roll = PRESENT.roll; T.bend = PRESENT.bend;
    if (DEF[held]) {
      if (DEF[held].plumb && vm) plumb(prop, vm, 0);
      if (DEF[held].fp) { try { DEF[held].fp(T, fistT[1], prop); } catch (e) {} }
      return true;
    }
    if (placeable() && !winding()) {
      // the press: the hand drives the brick out toward the surface
      const k = down ? Math.min(1, downT / M.PLACE_HOLD) : (pressedT > 0 ? Math.min(1, pressedT / 0.3) : 0);
      const e = k * k * (3 - 2 * k), at = pressAt();
      if (at && vm) {
        // the palm goes to the very place, brick and all, and leans on it; the other hand smooths the tape down
        vm.updateWorldMatrix(true, false); _pv.set(at.pos.x + at.normal.x * 0.03, at.pos.y, at.pos.z + at.normal.z * 0.03); vm.worldToLocal(_pv);
        const lx = _pv.x + 0.03, ly = _pv.y - 0.03, lz = _pv.z + 0.12, f = Math.min(1, 1.02 / Math.max(0.01, Math.hypot(lx - 0.38, ly + 0.51, lz - 0.21)));
        T.x += (0.38 + (lx - 0.38) * f - T.x) * e; T.y += (-0.51 + (ly + 0.51) * f - T.y) * e; T.z += (0.21 + (lz - 0.21) * f - T.z) * e; T.bend += (-0.55 - T.bend) * e; T.roll += (0.15 - T.roll) * e;
        const L = fistT[1], h = down ? 0 : Math.min(1, pressedT / 0.25) * Math.min(1, (PRESS - pressedT) / 0.16); if (L && h > 0.01) { const g = Math.sin((PRESS - pressedT) * 9) * 0.05; L.vis = true; L.hook = 0; L.curl = "relaxed"; L.x = -0.30 + (T.x - 0.17 + 0.30) * h; L.y = -0.42 + (T.y + g + 0.42) * h; L.z = 0.1 + (T.z + 0.01 - 0.1) * h; L.roll = 0.2; L.bend = -0.5 * h; }
      } else { T.z -= 0.34 * e; T.y += 0.07 * e; T.x -= 0.05 * e; T.bend -= 0.35 * e; }
    } else if (winding() && (down || throwGone > 0)) {
      const q = throwPhase(PH), k = 1 - q.end;
      // up to the chest while the ring is pulled, up and back, then over and out, and down across him
      T.x += (-0.07 * q.pin + 0.13 * q.wind * (1 - q.go) - 0.10 * q.go) * k; T.y += (0.05 * q.pin + 0.20 * q.wind * (1 - q.go) + 0.07 * q.go - 0.24 * s01(0.12, 0.34, THROW - throwGone) * q.go) * k;
      T.z += (0.04 * q.pin + 0.24 * q.wind * (1 - q.go) - 0.30 * q.go) * k; T.bend += (-0.75 * q.wind * (1 - q.go) + 0.45 * q.go) * k; T.roll += (0.35 * q.wind * (1 - q.go) - 0.35 * q.go) * k;
      if (flown && throwGone > 0) T.curl = "relaxed";
      const L = fistT[1];                                       // the other hand: to the ring, a tug, away with it
      if (L && q.pin > 0.01) { L.vis = true; L.hook = 0; L.curl = q.pull < 0.9 ? "hold22" : "relaxed"; L.x = -0.02 - 0.17 * q.pull; L.y = -0.10 - 0.07 * q.pull - 0.16 * (1 - q.pin); L.z = 0.03; L.roll = 0.5; L.bend = 0.05; }
    } else if (held === "detonator") {
      T.y += 0.03; T.roll += 0.25;
      if (squeezeT >= 0 && squeezeT < 0.3) T.z += 0.015 * Math.sin(Math.min(1, squeezeT / 0.1) * Math.PI);
    } else if (held === "rod") {
      // lower and further out than a thing you look at; it swings back for the cast and nods to a bite
      const up = CBZ.fishRodLift ? CBZ.fishRodLift() : 0;
      T.x = 0.10; T.y = -0.07 + 0.10 * up; T.z = -0.02 + 0.10 * Math.max(0, up);
      if (!T.handQ) T.handQ = new THREE.Quaternion();
      T.handQ.copy(ROD_HAND).premultiply(_rq.setFromAxisAngle(_rx, up)); T.handW = 1;
    } else if (held === "bandage") {
      // WRAPPING: both hands come down and in, the left forearm held across,
      // the right hand with the roll circling round it. One motion, no text.
      const VT = CBZ.vitals;
      const p = VT && CBZ.player ? VT.bandaging(CBZ.player) : -1;
      if (p >= 0) {
        wrapK = Math.min(1, wrapK + 0.08);
        wrapA += 0.16;
      } else wrapK = Math.max(0, wrapK - 0.08);
      if (wrapK > 0) {
        const k = wrapK * wrapK * (3 - 2 * wrapK);
        const cx = 0.01, cy = -0.17, cz = 0.06, r = 0.05;
        T.x += (cx + r * Math.cos(wrapA) - T.x) * k;
        T.y += (cy + r * 0.8 * Math.sin(wrapA) - T.y) * k;
        T.z += (cz + 0.02 * Math.sin(wrapA) - T.z) * k;
        T.roll += (0.9 + 0.5 * Math.sin(wrapA) - T.roll) * k;
        T.bend += (0.25 - T.bend) * k;
        const L = fistT[1];
        if (L) {
          L.vis = true; L.curl = "relaxed"; L.hook = 0;
          L.x = -0.11; L.y = -0.19; L.z = 0.09; L.roll = 0.55; L.bend = 0.05;
        }
      }
    }
    return true;
  }
  let wrapK = 0, wrapA = 0;

  // THIRD PERSON: the same prop in the body's right hand, the arm brought up
  // in front of the chest while presenting it.
  const _hand = new THREE.Vector3();
  let tpKind = null;
  function tpTick(dt) {
    const ch = CBZ.playerChar;
    const sock = ch && ch.sockets && ch.sockets.rightHand;
    const fp = !!(CBZ.fps && CBZ.fps.active);
    // On phone displays the full-screen VIEW handset already fills the viewport;
    // skip allocating/attaching the redundant 3P phone prop mesh.
    // (the board under his arm is the one he rides: city/snowboard.js)
    const show = held && held !== "board" && !fp && sock && !(held === "phone" && CBZ.deviceClass === "phone");
    const mine = held ? look(held) : null;
    if (tpKind && (tpKind !== mine || !show)) {
      const old = PROPS.tp[tpKind];
      if (old) old.visible = false;
      // the body's phone hold lets go: the hand back on its forearm, chin up
      if (tpKind === "phone" && ch && CBZ.human && CBZ.human.phoneHold) { try { CBZ.human.phoneHold.release(ch, "r"); } catch (e) {} }
      tpKind = null;
    }
    if (!show) return;
    const prop = tpProp(held);
    if (!prop) return;
    // THE PHONE IS HELD BY THE BODY (entities/character.js THE PHONE HOLD):
    // the elbow at the side, the forearm up, the glass to the eyes, the chin
    // down — the handset seated in the palm (the hand mesh's own frame, so it
    // turns with the hand), not on the fixed wrist socket.
    if (held === "phone" && CBZ.human && CBZ.human.phoneHold && ch.parts && ch.parts.ra && ch.parts.ra.userData.cap) {
      if (prop.parent !== ch.parts.ra.userData.cap) CBZ.human.phoneSeat(ch, prop, { arm: "r" });
      prop.visible = true; tpKind = mine;
      try { CBZ.human.phoneHold(ch, "read", { arm: "r" }); } catch (e) {}
      return;
    }
    if (held === "rod") { tpRod(ch, prop); tpKind = mine; return; }
    // seated in the drawn hand's own frame, as in first person: the wrist
    // socket is a fixed point beside it, turned another way
    const part = ch.parts && ch.parts.ra, palm = (part && part.userData.cap) || sock;
    if (prop.parent !== palm) { palm.add(prop); seatInHand(prop, held, CBZ.fpHands); }
    prop.visible = !(throwGone > 0 && flown) && !(placeable() && !down && pressedT > 0 && lastPl); tpKind = mine;
    animProp(prop, held);
    const P = CBZ.player;
    if (!ch.group || !P || !P.pos || !CBZ.charArmTo) return;
    const yaw = ch.group.rotation.y, bx = Math.sin(yaw), bz = Math.cos(yaw);
    if (DEF[held]) {
      _hand.set(P.pos.x + bx * 0.34 - bz * 0.17, P.pos.y + 1.12, P.pos.z + bz * 0.34 + bx * 0.17);
      try {
        if (DEF[held].tp) DEF[held].tp(ch, prop, _hand, yaw);
        if (CBZ.charArmTo.rest) CBZ.charArmTo.rest(ch, "r", 0);
        CBZ.charArmTo(ch, _hand, "r", 1);
        if (ch.setHandPose) ch.setHandPose("r", "grip");
        if (DEF[held].plumb) plumb(prop, null, yaw);
      } catch (e) {}
      return;
    }
    let reach = 0.36, up = 1.18;
    if (placeable() && !winding()) {
      const k = down ? Math.min(1, downT / M.PLACE_HOLD) : (pressedT > 0 ? Math.min(1, pressedT / 0.3) : 0);
      reach += 0.3 * k; up += 0.12 * k; const at = pressAt();
      if (at && k > 0.02) {
        const e = k * k * (3 - 2 * k), hx = P.pos.x + bx * 0.36 - bz * 0.16, hz = P.pos.z + bz * 0.36 + bx * 0.16, hy = P.pos.y + 1.18, tx = at.pos.x + at.normal.x * 0.09, ty = at.pos.y - 0.03, tz = at.pos.z + at.normal.z * 0.09;
        _hand.set(hx + (tx - hx) * e, hy + (ty - hy) * e, hz + (tz - hz) * e);
        try { if (CBZ.charArmTo.rest) CBZ.charArmTo.rest(ch, "r", 0); CBZ.charArmTo(ch, _hand, "r", 1); if (ch.setHandPose) ch.setHandPose("r", down ? GRIP[held].pose : "relaxed"); if (!down) { _hand.x += -bz * -0.2; _hand.z += bx * -0.2; CBZ.charArmTo(ch, _hand, "l", Math.min(1, pressedT / 0.25)); } } catch (e2) {}
        return;
      }
    }
    let side = 0.16;
    if (winding() && (down || throwGone > 0)) {
      const q = throwPhase(PH), k = 1 - q.end; reach += (-0.08 * q.pin - 0.62 * q.wind * (1 - q.go) + 0.32 * q.go - 0.12 * s01(0.12, 0.34, THROW - throwGone) * q.go) * k; up += (0.05 * q.pin + 0.62 * q.wind * (1 - q.go) + 0.42 * q.go - 0.75 * s01(0.12, 0.36, THROW - throwGone) * q.go) * k; side += (0.14 * q.wind * (1 - q.go) - 0.22 * q.go) * k;
      if (q.pin > 0.05) { const r = 0.34, a = 0.02 - 0.3 * q.pull; _hand.set(P.pos.x + bx * r - bz * a, P.pos.y + 1.22, P.pos.z + bz * r + bx * a); try { CBZ.charArmTo(ch, _hand, "l", q.pin); } catch (e) {} }
    }
    _hand.set(P.pos.x + bx * reach - bz * side, P.pos.y + up, P.pos.z + bz * reach + bx * side);
    try {
      if (CBZ.charArmTo.rest) CBZ.charArmTo.rest(ch, "r", 0);
      CBZ.charArmTo(ch, _hand, "r", 1);
      if (ch.setHandPose) ch.setHandPose("r", throwGone > 0 && flown ? "relaxed" : GRIP[held].pose);
    } catch (e) {}
  }

  /* THE ROD IN THIRD PERSON is seated on the body and both hands go to it: the
     right to the reel seat, the left ahead of the reel, the butt outside his
     right hip (at his belt the left arm could only reach it through him). Hung
     off the wrist, two metres of rod would swing with every breath of the arm. */
  const ROD_SEAT = [-0.14, 1.12, 0.34], ROD_FORE = 0.13;
  function tpRod(ch, prop) {
    const g = ch.group, k = 1 / (g.scale.x || 1), up = CBZ.fishRodLift ? CBZ.fishRodLift() : 0;
    if (prop.parent !== g) { g.add(prop); prop.scale.setScalar(k); }
    prop.position.set(ROD_SEAT[0] * k, (ROD_SEAT[1] + 0.12 * Math.max(0, up)) * k, (ROD_SEAT[2] - 0.10 * Math.max(0, up)) * k);
    prop.rotation.set(Math.PI / 2 - ROD_UP - up, 0, -0.22);
    prop.visible = true;
    if (!CBZ.charArmTo) return;
    try {
      prop.updateWorldMatrix(true, false);
      if (CBZ.charArmTo.rest) { CBZ.charArmTo.rest(ch, "r", 0); CBZ.charArmTo.rest(ch, "l", 0); }
      CBZ.charArmTo(ch, prop.localToWorld(_hand.set(0, 0, 0)), "r", 1);
      CBZ.charArmTo(ch, prop.localToWorld(_hand.set(0, ROD_FORE, 0)), "l", 1);
      if (ch.setHandPose) { ch.setHandPose("r", "grip"); ch.setHandPose("l", "grip"); }
    } catch (e) {}
  }

  // ---- the ghost: where the brick will go ---------------------------------
  const previews = {};
  let ghost = null;
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xc8d6a6, transparent: true, opacity: 0.32, depthWrite: false });
  function ensureGhost() {
    if (ghost && ghost.userData.heldKind === held) return ghost;
    if (ghost) ghost.visible = false;
    ghost = previews[held];
    if (ghost) return ghost;
    ghost = buildProp(held);
    if (!ghost) return null;
    previews[held] = ghost;
    ghost.traverse(function (o) { o.userData.mover = true; if (o.material) o.material = ghostMat; o.renderOrder = 2; });
    if (ghost.userData.led) ghost.userData.led.visible = false;
    ghost.visible = false;
    return ghost;
  }
  const _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();
  const _boxes = [], _actors = [], _near = [];
  const machines = [], hulls = new Set();
  const _o = { x: 0, y: 0, z: 0 }, _d = { x: 0, y: 0, z: 0 };
  const _personBoxes = [];
  for (let i = 0; i < 8; i++) _personBoxes.push({ minX: 0, maxX: 0, minZ: 0, maxZ: 0, y0: 0, y1: 0, person: true, ref: null });
  const WORLD = { boxes: _boxes, floorAt: null };

  function gatherWorld(px, pz, R) {
    _boxes.length = 0;
    const cols = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(px, pz, R, _near) : (CBZ.colliders || []);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.maxX < px - R || c.minX > px + R || c.maxZ < pz - R || c.minZ > pz + R) continue;
      // A parked machine's walking blocker can cover empty air under a wing.
      if (hulls.has(c) || hulls.has(c.ref) || hulls.has(c.veh)) continue;
      _boxes.push(c);
    }
    if (CBZ.worldActors) {
      const list = CBZ.worldActors(_actors);
      let k = 0;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || !a.group || a === CBZ.player || a.dead || a.group === CBZ.playerChar?.group) continue;
        const ap = CBZ.actorPos ? CBZ.actorPos(a) : (a.pos || a.group.position);
        if (!ap || Math.abs(ap.x - px) > R || Math.abs(ap.z - pz) > R) continue;
        const b = _personBoxes[k] || (_personBoxes[k] = { person: true });
        k++;
        b.minX = ap.x - 0.24; b.maxX = ap.x + 0.24; b.minZ = ap.z - 0.24; b.maxZ = ap.z + 0.24;
        b.y0 = (ap.y || 0) + 0.2; b.y1 = (ap.y || 0) + 1.75; b.ref = a;
        _boxes.push(b);
      }
      for (; k < _personBoxes.length && _personBoxes[k].ref; k++) _personBoxes[k].ref = null;
      _actors.length = 0;
    }
    WORLD.floorAt = CBZ.floorAt || flat;
    return WORLD;
  }

  const flat = () => 0;
  const carRay = new THREE.Raycaster(), carHits = [], normalMatrix = new THREE.Matrix3();
  const carBounds = new THREE.Box3(), rayLocal = new THREE.Ray(), carInverse = new THREE.Matrix4();
  let panel = null;
  function carPanels(o, root) {
    if ((!root && !o.visible) || o.userData?.heldKind || o.userData?.occupant || o.userData?.c4Placed || o.userData?.minePlaced || o.userData?.fx || o.userData?.noHit) return;
    if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes?.position && o.material?.visible !== false &&
        o.material?.colorWrite !== false && o.material?.blending !== THREE.AdditiveBlending) {
      carHits.length = 0;
      if (CBZ.rayMesh) CBZ.rayMesh(o, carRay, carHits);
      else if (o.geometry.attributes.position.array) o.raycast(carRay, carHits);
      for (const h of carHits) if (h.face && h.distance <= carRay.far) { panel = h; carRay.far = h.distance; }
    }
    for (const child of o.children) carPanels(child, false);
  }

  // Both the preview and the flying brick hit the drawn vehicle. A box the
  // height of a roof leaves the brick hovering above a sloped hood. For a
  // moving car, cast the relative path in the car's end-of-frame pose.
  function inHull(obj) {
    for (let node = obj; node; node = node.parent) if (hulls.has(node)) return true;
    return false;
  }
  function surface(o, d, reach, dt = 0, lag = dt) {
    const mx = o.x + d.x * reach * .5, mz = o.z + d.z * reach * .5;
    for (const m of CBZ.cityMilitaryVehicles || []) {
      if (!m?.pos || m.destroyed || !m.group?.parent || !m.group.visible || (m._world || "city") !== CBZ.game.mode) continue;
      const flight = m.group.userData.craft || m;
      const span = Math.max(m.footW || 3, m.footL || 5, m.aircraftDims?.span || 0, m.aircraftDims?.length || 0);
      const r = span + 1 + reach * .5 + (Math.abs(m.v || 0) + Math.abs(flight.vx || 0) + Math.abs(flight.vz || 0)) * lag;
      if (Math.abs(m.pos.x - mx) > r || Math.abs(m.pos.z - mz) > r || Math.abs(m.pos.y - o.y) > r + reach + Math.abs(flight.vy || 0) * lag) continue;
      machines.push(m); hulls.add(m.group);
      if (m.collider) hulls.add(m.collider);
    }
    let best = M.pickSurface(o, d, gatherWorld(mx, mz, reach * .5 + .4), reach);
    if (CBZ.surfaceHit) {
      const h = CBZ.surfaceHit(o.x, o.y, o.z, d.x, d.y, d.z, best ? best.dist : reach, true);
      if (h && h.normal && (!best || h.distance < best.dist - .001) && !inHull(h.object)) {
        // placement() copies out the contact before the next surface query.
        best = { kind: h.normal.y > .65 ? "ground" : "wall", point: h.point, normal: h.normal, dist: h.distance };
      }
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length + machines.length; i++) {
      const machine = i >= cars.length;
      const car = machine ? machines[i - cars.length] : cars[i];
      if (!car?.pos || !car.group?.parent || car.player || (CBZ.player?.driving && car === CBZ.player._vehicle)) continue;
      const dims = car._visualDims || car.dims || {};
      const r = .5 * (dims.length || 4.6) + .5 * (dims.width || 2) + .5 * reach;
      const motion = machine && car.group.userData.craft || car;
      let vx = motion.vx || 0, vy = motion.vy || 0, vz = motion.vz || 0;
      if (dt && !vx && !vz && car.v) {
        vx = Math.sin(car.heading || 0) * car.v;
        vz = Math.cos(car.heading || 0) * car.v;
      }
      if (!machine && (Math.abs(car.pos.x - mx) > r + Math.abs(vx) * lag || Math.abs(car.pos.z - mz) > r + Math.abs(vz) * lag)) continue;
      const ray = carRay.ray;
      ray.origin.set(o.x + vx * lag, o.y + vy * lag, o.z + vz * lag);
      ray.direction.set(d.x * reach - vx * dt, d.y * reach - vy * dt, d.z * reach - vz * dt);
      const len = ray.direction.length();
      if (len < 1e-8) continue;
      ray.direction.multiplyScalar(1 / len);
      carRay.far = best ? len * best.dist / reach : len;
      // Reject misses before walking the wheel, body, cabin and lamp meshes.
      car.group.updateWorldMatrix(true, false);
      rayLocal.copy(ray).applyMatrix4(carInverse.copy(car.group.matrixWorld).invert());
      const hw = .5 * (dims.width || 2) + .3, hl = .5 * (dims.length || 4.6) + .3;
      carBounds.min.set(-hw, -.3, -hl);
      carBounds.max.set(hw, (dims.height || 1.6) + .35, hl);
      if (!machine && !rayLocal.intersectsBox(carBounds)) continue;
      car.group.updateWorldMatrix(false, true);
      panel = null;
      carPanels(car.group, true);
      if (!panel) continue;
      const normal = panel.face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(panel.object.matrixWorld));
      if (normal.dot(ray.direction) > 0) normal.negate();
      best = { kind: machine ? "machine" : "car", ref: car, point: panel.point, normal, dist: reach * panel.distance / len };
      panel = null;
    }
    carHits.length = machines.length = 0;
    hulls.clear();
    return best;
  }

  function pickTick() {
    ghostPl = null;
    const P = CBZ.player, cam = CBZ.camera;
    if (!placeable() || throwGone > 0 || pressedT > 0 || !P || !P.pos || !cam || P.driving || P.dead) return;
    if (!canPlace()) return;
    cam.getWorldPosition(_eye); cam.getWorldDirection(_dir);
    const cx = P.pos.x, cy = (P.pos.y || 0) + 1.3, cz = P.pos.z;
    const back = Math.hypot(_eye.x - cx, _eye.y - cy, _eye.z - cz);
    _o.x = _eye.x; _o.y = _eye.y; _o.z = _eye.z; _d.x = _dir.x; _d.y = _dir.y; _d.z = _dir.z;
    const hit = surface(_o, _d, M.REACH + back, 0, 0);
    if (!hit) return;
    // the charge goes where YOUR HAND can reach, not where the camera can
    if (Math.hypot(hit.point.x - cx, hit.point.y - cy, hit.point.z - cz) > M.REACH) return;
    // never onto yourself
    if (hit.kind === "person" && hit.ref === CBZ.player) return;
    ghostPl = M.placement(hit, M.REACH + back, ensureGhost()?.userData.thick);
  }

  function ghostTick() {
    if (!ghostPl) { if (ghost) ghost.visible = false; return; }
    const gh = ensureGhost();
    if (!gh) return;
    if (gh.parent !== CBZ.scene && CBZ.scene) CBZ.scene.add(gh);
    gh.position.set(ghostPl.pos.x, ghostPl.pos.y, ghostPl.pos.z);
    _n.set(ghostPl.normal.x, ghostPl.normal.y, ghostPl.normal.z);
    gh.quaternion.setFromUnitVectors(_up, _n);
    // brightens as the press completes
    ghostMat.opacity = 0.22 + (down ? 0.4 * Math.min(1, downT / M.PLACE_HOLD) : 0);
    gh.visible = true;
  }

  // ---- the frame ------------------------------------------------------------
  function tick(dt) {
    const G = game(), m = mode();
    if (m !== lastMode) { lastMode = m; setHeld(null); }
    if (held) {
      const P = CBZ.player;
      if (G.state !== "playing" || !P || P.dead) setHeld(null);
      else if (gunDrawn()) setHeld(null);                 // a gun came up: the item went away
      else if (cuffed()) setHeld(null);                   // the cuffs went on: it went back in the pocket
      else {
        const k = DEF[held] ? (DEF[held].have() ? held : null) : throwGone > 0 || (placeable() && pressedT > 0) ? held : M.resolveHeld(held, state());        // (the last one gone: the arm still comes through)
        if (k !== held) setHeld(k);                       // last brick on: the detonator is in your hand
      }
    }
    if (pressedT > 0) pressedT = Math.max(0, pressedT - dt);
    const inMotion = throwGone > 0;
    if (inMotion) throwGone = Math.max(0, throwGone - dt);
    if (down) downT += dt;
    throwTick(inMotion);
    pickTick();
    if (placeable() && down && downT >= M.PLACE_HOLD && ghostPl) {
      down = false;
      const ok = held === "mine" ? CBZ.cityMinePlantAt?.(ghostPl) : CBZ.cityC4PlantAt?.(ghostPl);
      if (ok) { pressedT = PRESS; lastPl = { pos: ghostPl.pos, normal: ghostPl.normal }; }
      ghostPl = null;
    }
    if (held === "detonator" && squeezeT >= 0) {
      squeezeT += dt;
      if (!squeezeFired && squeezeT >= 0.1) {
        squeezeFired = true;
        sfx("switch", { volume: 0.7, pitch: 0.55 });
        if (CBZ.cityC4Detonate) { try { CBZ.cityC4Detonate(); } catch (e) {} }
      }
      if (squeezeT >= 0.6) squeezeT = -1;
    }
    ghostTick();
    tpTick(dt);
  }
  if (CBZ.onAlways) CBZ.onAlways(51.9, tick);

  // ---- the mouse: while an item is in hand the left button is ITS use -------
  // Window capture so it wins over the unarmed punch and the gun's own
  // listener; only while something is actually held.
  function mouseEligible() {
    return held && game().state === "playing" && document.pointerLockElement && !CBZ.cityMenuOpen;
  }
  addEventListener("mousedown", function (e) {
    if (e.button !== 0 || !mouseEligible()) return;
    if (use(true)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  addEventListener("mouseup", function (e) {
    if (e.button !== 0 || !held) return;
    if (use(false)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // the hotbar face of the detonator cell: the device itself, drawn
  CBZ.detonatorFaceHtml = function () {
    return "<svg viewBox='0 0 40 40' aria-hidden='true' style='width:70%;height:70%'>" +
      "<rect x='14' y='6' width='12' height='26' rx='2' fill='#4b5438' stroke='#1d2016'/>" +
      "<path d='M13 9 L7 30' stroke='#5d6846' stroke-width='4' stroke-linecap='round'/>" +
      "<path d='M17 5 q3 -4 6 0' fill='none' stroke='#8a9096' stroke-width='1.6'/>" +
      "<path d='M20 32 v3 q0 3 -4 3 h-6' fill='none' stroke='#39402c' stroke-width='1.6'/></svg>";
  };

  /* A HOTBAR KEY HELD IS THE USE INPUT HELD, for the roll: the bar's digit
     puts it in your hand and, still held, wraps; the key coming up is the
     release. (inventory.js / fpsmode's city bar call this on the digit.) */
  let keyDown = null;
  function keyHold(kind, code) {
    if (kind !== "bandage") return false;
    if (held !== "bandage" && !select("bandage")) return false;
    keyDown = code || "?";
    use(true);
    return true;
  }
  addEventListener("keyup", function (e) {
    if (!keyDown || (e.code || e.key) !== keyDown) return;
    keyDown = null;
    if (held === "bandage") use(false);
  });

  CBZ.heldItem = {
    define: function (kind, def) { DEF[kind] = def; GRIP[kind] = def.grip; },
    // its picture on the bar is the thing itself, photographed
    face: function (kind) { const S = CBZ.iconStudio; if (!DEF[kind]) return null; if (!S) return ""; try { return S.photo("held-" + kind, DEF[kind].build) || ""; } catch (e) { return ""; } },
    keyHold: keyHold,
    surface: surface,
    placeable: placeable,
    current: function () { return held; },
    // the drawn copy, whichever view it is in (null while nothing is held)
    prop: function () { const p = held && PROPS[CBZ.fps && CBZ.fps.active ? "fp" : "tp"][look(held)]; return p && p.parent && p.visible ? p : null; },
    select: select,
    clear: function () { setHeld(null); },
    use: use,
    fpHold: fpHold,
    ghost: function () { return ghostPl; },
    audit: function () { return { held: held, down: down, downT: downT, ghost: !!ghostPl, state: state() }; },
  };
})();
