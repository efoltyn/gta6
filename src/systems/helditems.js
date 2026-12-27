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
       hold: how a hand has it (entities/carry.js; none: what the thing itself says),
       side: "l" for the left hand, both: it takes both hands,
       tick(ch, prop, H, dt, seen) every step it is in his hand: what using it does to it (CBZ.carry.toward, H.move, H.pose) } */
  const DEF = Object.create(null);

  let held = null;          // "c4" | "mine" | "detonator" | "grenade" | "smoke" | "bandage" | "phone" | "rod" | "board" | null
  let down = false, downT = 0;
  let pressedT = 0;         // the push-and-return after a brick goes on
  let squeezeT = -1, squeezeFired = false;
  let throwGone = 0;        // the frag has left the hand; a fresh one comes up after
  let ghostPl = null;       // this frame's placement under the look
  let lockPl = null;        // where it was as the button went down: he steps up to that place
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
    ghostPl = lockPl = lastPl = null;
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
      if (isDown && !down) { down = true; downT = 0; lockPl = ghostPl && (ghostPl.stick === "wall" || ghostPl.stick === "ground") ? ghostPl : null; }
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
  const PRESS = 0.8; let lastPl = null;      // the hands stay on it that long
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

  // ---- the things ------------------------------------------------------------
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
  /* HOW EACH IS HELD (entities/carry.js `fist`, `palm`): one thing and one hold, whoever looks at it.
     up: to the thumb, or off the palm; back: into the palm, or across it; thick: from its middle to the palm;
     feel: the boxes and rounds of it a hand feels. */
  const O = [0, 0, 0], Y1 = [0, 1, 0];
  // (the firing device: its body, and the lever at this angle under the fingers)
  const device = (t) => [{ box: [0.0225, 0.055, 0.016] }, { box: [0.018, 0.05, 0.004], at: [0, 0.05 - 0.05 * Math.cos(t) + 0.004 * Math.sin(t), -0.02 - 0.05 * Math.sin(t) - 0.004 * Math.cos(t)], tip: t }];
  const HOLD = {
    grenade: { id: "m67", how: "fist", kg: 0.4, box: [0.064, 0.091, 0.064], mid: O, grip: O, up: Y1, back: [1, 0, 0], thick: 0.0325, feel: [{ ball: 0.032 }] },
    smoke: { id: "can", how: "fist", kg: 0.6, box: [0.063, 0.15, 0.063], mid: O, grip: [0, 0.010, 0], up: Y1, back: [1, 0, 0], thick: 0.0315, feel: [{ r: 0.031, h: 0.0605, at: [0, -0.0055, 0] }] },
    detonator: { id: "det", how: "fist", kg: 0.3, box: [0.045, 0.13, 0.06], mid: O, grip: [0, -0.002, 0], up: Y1, back: [0, 0, 1], thick: 0.016, feel: device(0.30) },
    squeezed: { id: "det1", how: "fist", grip: [0, -0.002, 0], up: Y1, back: [0, 0, 1], thick: 0.016, feel: device(0.02) },
    bandage: { id: "roll", how: "fist", kg: 0.1, box: [0.055, 0.052, 0.052], mid: O, grip: O, up: [1, 0, 0], back: [0, 0, 1], thick: 0.0265, feel: [{ r: 0.027, h: 0.0275, ax: 0 }] },
    // the snowboard under his arm, its deck out, the arm between its bindings (ridden, it is under his feet: city/snowboard.js)
    board: { id: "board", how: "under", kg: 4, box: [0.27, 0.026, 1.54], mid: [0, 0, 0], edge: 0.004 },
    // the bundle on the flat of the hand, its receiver up and out to the side; the disc on the hand by its rim
    c4: { id: "m112", how: "palm", kg: 2.3, box: [0.279, 0.076, 0.102], mid: O, grip: [-0.012, 0, 0], up: Y1, back: [-1, 0, 0], thick: 0.0385, reach: 0.0515, feel: [{ box: [0.140, 0.0385, 0.0515] }] },
    mine: { id: "disc", how: "palm", kg: 1.9, box: [0.19, 0.048, 0.19], mid: O, grip: O, up: Y1, back: [-1, 0, 0], thick: 0.0255, reach: 0.095, feel: [{ r: 0.0945, h: 0.018, at: [0, -0.007, 0] }] },
  };
  function buildProp(kind) {
    let m = null;
    if (DEF[kind]) m = DEF[kind].build();
    else if (kind === "c4" && CBZ.buildC4Brick) m = CBZ.buildC4Brick(THREE);
    else if (kind === "mine") m = CBZ.buildProximityMine?.(THREE) || CBZ.cityMineMesh?.();
    else if (kind === "detonator" && CBZ.buildC4Detonator) m = CBZ.buildC4Detonator(THREE);
    else if (kind === "bandage") m = buildRoll();
    else if (kind === "board" && CBZ.createSnowboard) { const b = CBZ.createSnowboard(); b.rotation.z = Math.PI; m = new THREE.Group(); m.add(b); }
    else if (kind === "rod" && CBZ.fishRodProp) m = CBZ.fishRodProp();             // city/fishing.js's
    else if (kind === "phone" && CBZ.phoneBuildProp) m = CBZ.phoneBuildProp();   // city/phone.js's handset
    else if (kind === "grenade" && CBZ.grenadeMesh) m = CBZ.grenadeMesh(THREE);
    else if (kind.indexOf("smoke") === 0 && CBZ.smokeCanMesh) m = CBZ.smokeCanMesh(THREE, kind.slice(6));
    if (!m) return null;
    const what = kind.indexOf("smoke") === 0 ? "smoke" : kind;
    // (in the hand at its real size, whatever it is thrown at to be seen: weapons/weapon-scale.js)
    m.scale.setScalar(1);
    // what it is, for the hold engine (systems/actorweapons.js CBZ.holds.classOf)
    m.userData.heldKind = what; const D = DEF[kind], how = D ? D.hold : HOLD[what]; if (how) m.userData.hold = how;
    m.traverse(function (o) { o.userData.dynamic = true; });
    return m;
  }
  const look = function (k) { return k === "smoke" ? "smoke:" + (CBZ.citySmokeColour ? CBZ.citySmokeColour() : "white") : k; };      // (a can for each colour)
  const THINGS = {};
  function thing(kind) { return THINGS[kind] !== undefined ? THINGS[kind] : (THINGS[kind] = buildProp(kind)); }

  // the detonator lever and the frag's ring follow the hand's state
  function animProp(prop, kind) {
    if (!prop) return;
    if (kind === "detonator" && prop.userData.lever) {
      const o = prop.userData.leverOpen, s = prop.userData.leverShut;
      const k = squeezeT < 0 ? 0 : Math.min(1, squeezeT / 0.1) * (squeezeT > 0.4 ? Math.max(0, 1 - (squeezeT - 0.4) / 0.2) : 1);
      prop.userData.lever.rotation.x = o + (s - o) * k;
    }
    if ((kind === "grenade" || kind === "smoke") && prop.userData.ring) prop.userData.ring.visible = !(down && !pinned) && !(throwGone > 0);
  }

  /* IN HIS HAND, in either view: entities/carry.js has it there and draws it down the lens as well. What it is
     used for moves it: pressed on, the throw, the squeeze, the wrap. */
  let now = null;                                   // { kind, obj, ch, H }
  function putAway() { const n = now; now = null; if (!n) return; stoopOff(); CBZ.carry.toward(n.ch, n.obj, null); CBZ.carry.drop(n.ch, n.obj, { leave: true }); if (n.obj.parent) n.obj.parent.remove(n.obj); }
  function handFree(ch) {
    const C = CBZ.carry, o = C && C.of(ch, "r"); if (!o || (now && now.obj === o)) return true;
    const H = C.slot(ch, o); return !C.busy(ch, "l") && !!H.live && H.kind !== "pull" && !!C(ch, o, { side: "l", keep: H.keep });      // (what hangs from that hand goes over to the other)
  }
  const _hand = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pt = new THREE.Vector3(), MOVE = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
  const seen = () => !(CBZ.fps && CBZ.fps.active);
  function inHand(dt) {
    const ch = CBZ.playerChar, C = CBZ.carry, P = CBZ.player; if (!C) return;
    const want = held && ch && P && P.pos && !P.driving && !P.swimming && !(held === "board" && P._snowboard) ? look(held) : null;
    // the phone: read, his for as long as it is asked for (on a telephone's own small glass the big handset is enough)
    if (held === "phone") { if (now) putAway(); if (want && seen() && CBZ.deviceClass !== "phone") C.phone(ch, "read", { prop: thing("phone"), keep: true }); return; }
    if (now && (now.kind !== want || now.ch !== ch)) putAway();
    if (!want) return;
    if (!now || !C.has(ch, now.obj)) {
      const o = thing(want), rod = held === "rod", D = DEF[held], side = D && D.side || "r"; if (!o || (!rod && side === "r" && !handFree(ch))) return; if (rod) CBZ.fishRodFrom(o);      // (out of its rest, into both hands)
      const H = C(ch, o, { side, keep: true, T: 0.3 }); if (!H) return; now = { kind: want, obj: o, ch, H };
    }
    const o = now.obj, H = now.H, gone = throwGone > 0 && flown, stuck = placeable() && !down && pressedT > 0 && !!lastPl;
    o.visible = !gone && !stuck; animProp(o, held); H.move = null; H.pose = gone ? "relaxed" : "";
    if (DEF[held]) { if (DEF[held].tick) DEF[held].tick(ch, o, H, dt, seen()); return; }
    if (held === "rod") { CBZ.fishRodTip(ch, o, CBZ.fishRodLift(), !seen()); return; }
    if (held === "detonator" && squeezeT >= 0 && squeezeT < 0.6) { if (squeezeT > 0.03 && squeezeT < 0.42) H.pose = C.grip(ch, HOLD.squeezed, "r").pose; }
    // pressed on to where it goes: the thing is laid there with the flat of the hand, and the other smooths the tape down
    const at = placeable() && !winding() ? pressAt() : null, e = !at ? 0 : down ? s01(0.10, M.PLACE_HOLD, downT) : s01(0, 0.3, pressedT);
    if (e > 0.004) { if (seen() && CBZ.verbs && CBZ.verbs.stoop) CBZ.verbs.stoop(P, at.pos, e); pressOn(ch, o, at, e, !down); return; }
    stoopOff(); if (H.near) C.toward(ch, o, null);
    if (winding() && (down || throwGone > 0)) { throwArm(ch, P, H); return; }
    if (held === "bandage") wrapArms(ch, H, dt);
  }
  function stoopOff() { if (CBZ.verbs && CBZ.verbs.stoop) CBZ.verbs.stoop(null, null, 0); }
  function pressOn(ch, o, at, k, tape) {
    const n = _n.set(at.normal.x, at.normal.y, at.normal.z), q = _pq.setFromUnitVectors(_up, n).clone(), x = new THREE.Vector3(at.pos.x, at.pos.y, at.pos.z), yaw = ch.group.rotation.y, half = held === "mine" ? 0.024 : 0.039;
    // the fingers up a wall, or away from him over the ground
    const f = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y); if (f.lengthSq() < 0.2) f.set(Math.sin(yaw), 0, Math.cos(yaw)).addScaledVector(n, -(Math.sin(yaw) * n.x + Math.cos(yaw) * n.z)); f.normalize();
    const e = new THREE.Vector3(ch.group.position.x - x.x, 0, ch.group.position.z - x.z).normalize().multiplyScalar(0.8); e.y = -0.35 + 0.9 * Math.max(0, n.y);
    const hand = (u, v) => ({ p: _pt.set(u, half, v).applyQuaternion(q).add(x).clone(), n: n.clone(), f, e, pose: "plant", give: 1.1 }), G = { how: "palm", side: "r", x, q, la: null, ra: hand(held === "mine" ? 0 : -0.055, 0) };
    if (tape) { const w = Math.min(1, (PRESS - pressedT) / 0.16); if (w > 0.5) G.la = hand(held === "mine" ? 0.05 : 0.105, 0.03 * Math.sin((PRESS - pressedT) * 9)); }
    CBZ.carry.toward(ch, o, G, k, !seen());
  }
  /* THE THROW: the ring out to the other hand, the arm up and back behind the ear, over and through, down across him. */
  const RING = new THREE.Vector3(0.006, 0.0355, -0.0285), PINCH = { p: new THREE.Vector3(), n: new THREE.Vector3(0.62, 0.72, -0.10), f: new THREE.Vector3(-0.66, 0.10, 0.74), pose: "card", give: 0.9 };
  function throwArm(ch, P, H) {
    const q = throwPhase(PH), k = 1 - q.end, back = q.wind * (1 - q.go), run = s01(0.12, 0.34, THROW - throwGone) * q.go;
    MOVE.x = (0.037 * q.pin - 0.068 * back + 0.053 * q.go) * k; MOVE.y = (0.026 * q.pin + 0.105 * back + 0.037 * q.go - 0.126 * run) * k; MOVE.z = (-0.021 * q.pin - 0.126 * back + 0.158 * q.go) * k; MOVE.pitch = (-0.95 * back + 0.75 * q.go) * k; MOVE.roll = -0.3 * back * k; MOVE.yaw = 0; H.move = MOVE;
    if (!seen() || !ch.group || !CBZ.charArmTo) return;
    const yaw = ch.group.rotation.y, bx = Math.sin(yaw), bz = Math.cos(yaw), w = Math.max(q.wind, q.go) * k;
    if (w > 0.002) {
      const b = ch.body.rotation; b.y += (-0.46 * back + 0.44 * q.go - b.y) * w; b.x += (-0.12 * back + 0.24 * q.go - b.x) * w; if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);      // (the whole trunk is in it)
      const reach = 0.36 - 0.62 * back + 0.32 * q.go - 0.12 * run, up = 1.18 + 0.62 * back + 0.42 * q.go - 0.75 * run, side = 0.17 + 0.14 * back - 0.05 * q.go - 0.24 * run;
      _hand.set(P.pos.x + bx * reach - bz * side, P.pos.y + up, P.pos.z + bz * reach + bx * side); CBZ.charArmTo(ch, _hand, "r", w);
    }
    if (q.pin > 0.03 && now.obj.userData.ring) {
      const B = CBZ.carry.measure(ch), p = ch.body.worldToLocal(now.obj.userData.ring.localToWorld(_hand.copy(RING).setX(RING.x + 0.09 * q.pull)).clone()).multiplyScalar(B.k);
      const A = CBZ.carry.solve(B, 1, { p: p.toArray(), n: [0.62, 0.72, -0.10], f: [-0.66, 0.10, 0.74], pose: "card", e: [0.62, -0.30, -0.72], give: 0.9 }); if (A) { if (ch.setHandPose) ch.setHandPose("l", "card"); CBZ.carry.poseArm(ch, "l", A, q.pin); }
    }
  }
  /* THE WRAP: the left forearm held across him, the hand with the roll going round it. */
  let wrapK = 0, wrapA = 0;
  function wrapArms(ch, H, dt) {
    const on = wrapping(); wrapK = Math.max(0, Math.min(1, wrapK + (on ? dt : -dt) * 4.8)); if (on) wrapA += dt * 9.6; if (wrapK <= 0) return; const k = wrapK * wrapK * (3 - 2 * wrapK), c = Math.cos(wrapA), s = Math.sin(wrapA);
    MOVE.x = (0.082 - 0.026 * c) * k; MOVE.y = (-0.072 + 0.021 * s) * k; MOVE.z = (-0.124 - 0.010 * s) * k; MOVE.pitch = 0.25 * k; MOVE.roll = (0.35 + 0.5 * s) * k; MOVE.yaw = 0; H.move = MOVE;
    if (!seen()) return; const B = CBZ.carry.measure(ch), y = B.hip + 0.20, z = B.front(y, y + 0.05) + 0.13;
    const L = CBZ.carry.solve(B, 1, { p: [-0.05, y, z], n: [0.25, 0.62, 0.74], f: [-0.95, 0.05, 0.10], pose: "relaxed", c: [0, -0.014, -0.05], e: [0.93, 0.02, -0.30], give: 0.6 }); if (L) CBZ.carry.poseArm(ch, "l", L, k);
    const R = CBZ.carry.solve(B, -1, { p: [0.055 + 0.01 * c, y + 0.005 + 0.062 * s, z + 0.012 + 0.062 * c], n: [-0.35, 0.80, 0.30], f: [0.72, -0.05, 0.62], pose: "relaxed", c: [0, -0.05, -0.085], e: [-0.70, 0.02, -0.66], give: 0.9 }); if (R) CBZ.carry.poseArm(ch, "r", R, k);
  }

  /* FIRST PERSON: systems/fpsmode.js, after what he carries has its hands (CBZ.carry.fp). The phone's own reading
     hold (city/phone.js); the other hand on the ring, or the forearm that is wrapped. */
  function fpHold(vm, fistT, handR, handL) {
    if (!held || !handR || !fistT || !fistT[0]) return false;
    if (held === "phone") return !!(CBZ.phoneFpHold && CBZ.phoneFpHold(vm, fistT[0], handR));
    if (!vm || !now) return false; const L = fistT[1], ch = CBZ.playerChar;
    if (L && winding() && (down || throwGone > 0)) {
      const q = throwPhase(PH), ring = q.pin > 0.01 && now.obj.userData.ring ? CBZ.carry.fpPart(ch, now.obj, now.obj.userData.ring) : null;
      if (ring) CBZ.carry.fpTo(vm, fistT, handR, handL, "l", ring, _pt.copy(RING).setX(RING.x + 0.11 * q.pull), PINCH, q.pin);
    } else if (L && held === "bandage" && wrapK > 0) { L.vis = true; L.curl = "relaxed"; L.hook = 0; L.handW = 0; L.x = -0.11; L.y = -0.19 - 0.25 * (1 - wrapK); L.z = 0.09; L.roll = 0.55; L.bend = 0.05; }
    return true;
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
    ghost.userData.hold = null; ghost.traverse(function (o) { o.userData.mover = true; if (o.material) o.material = ghostMat; o.renderOrder = 2; });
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
    const far = (p) => Math.hypot(p.x - cx, p.y - cy, p.z - cz) > M.REACH || Math.hypot(p.x - cx, p.z - cz) > M.STEP + 0.6;
    if (down && lockPl) { if (!far(lockPl.pos) && _n.copy(lockPl.pos).sub(_eye).normalize().dot(_dir) > 0.8) { ghostPl = lockPl; return; } lockPl = null; }
    const back = Math.hypot(_eye.x - cx, _eye.y - cy, _eye.z - cz);
    _o.x = _eye.x; _o.y = _eye.y; _o.z = _eye.z; _d.x = _dir.x; _d.y = _dir.y; _d.z = _dir.z;
    const hit = surface(_o, _d, M.REACH + back, 0, 0);
    if (!hit) return;
    // the charge goes where YOUR HAND can reach, not where the camera can
    if (far(hit.point)) return;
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
    inHand(dt);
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
    define: function (kind, def) { DEF[kind] = def; },
    // its picture on the bar is the thing itself, photographed
    face: function (kind) { const S = CBZ.iconStudio; if (!DEF[kind]) return null; if (!S) return ""; try { return S.photo("held-" + kind, DEF[kind].build) || ""; } catch (e) { return ""; } },
    keyHold: keyHold,
    surface: surface,
    placeable: placeable,
    current: function () { return held; },
    // the drawn copy, whichever view it is in (null while nothing is held)
    prop: function () { return !now || !now.obj.visible ? null : seen() ? now.obj : CBZ.carry.fpPart(now.ch, now.obj); },
    select: select,
    clear: function () { setHeld(null); },
    use: use,
    fpHold: fpHold,
    thing: buildProp,
    ghost: function () { return ghostPl; },
    audit: function () { return { held: held, down: down, downT: downT, ghost: !!ghostPl, state: state() }; },
  };
})();
