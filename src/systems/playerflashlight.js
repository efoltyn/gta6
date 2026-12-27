/* ============================================================
   systems/playerflashlight.js — THE PLAYER'S OWN FLASHLIGHT.

   OWNER: "The flashlight is a cool thing in inventory because at night it
   helps. That's inventory that matters."

   The item already existed and already changed hands: the prison's "Guard
   Torch" (systems/economy.js) comes off a dead guard as a physical drop
   (systems/prisondrops.js) or out of a living one's pocket (economy.js
   liftBest), and the city now sells a "Flashlight" at the hardware counter
   (city/economy.js SHOP_STOCK.hardware) and turns one up in racks/stockrooms
   (city/interior_programs.js LOOT_ITEMS). What was missing is the only reason
   to carry it: LIGHT. This file is that and nothing else.

   ONE MODEL. The thing in your hand is CBZ.buildFlashlight (weapons/
   flashlight.js), the same factory the guards hold, the floor drop lies as
   and the inventory icon photographs.

   IN A HAND, NEVER FLOATING. The torch is a CHILD OF A HAND, seated by
   systems/fphands.js torchMount() in the 'torch' grip — reverse fist,
   fingers round the 3 cm body, thumb on the tail switch, lens out of the
   little-finger side — and the hand is posed so the lens points where you
   look. Who holds it:
     · nothing drawn          the RIGHT hand, carried up beside the jaw;
     · a one-hand gun         the OFF (left) hand, Harries-style: the torch
       (pistol, taser)        fist tucked under the firing fist, both aimed
                              down the same line;
     · a long gun             the torch goes on the gun's RAIL, under the bore
       (grips.hold)           ahead of the handguard, glass behind the muzzle.
   First person does the same in the viewmodel through fpsmode.js's hook
   (CBZ.fpTorchHold, called right after its arms are posed).

   ONE AIM, BOTH VIEWS (2026-09-29, owner: "3rd person flashlight looks dumb,
   there's some 3rd/1st person disagreement"). The disagreement was real:
     · first person pointed the torch at a point 12 m down the crosshair;
     · third person pointed the hand PARALLEL to the camera's look, from a hand
       half a metre left of and a metre in front of the camera, so the beam
       and the crosshair never met, and a look down at the floor put the pool
       a body-length off the reticle.
   Now both views cast ONE ray down the crosshair (what you are actually
   looking at: floor, wall, or 16 m of nothing) and both torches are pointed
   AT THAT POINT from their own lens. Same origin rule (the lens of the torch
   you can see), same aim point, same two lights, same falloff, same pool.

   THE BEAM LEAVES THE LENS AND STOPS AT A SURFACE. Every frame the lights,
   their target, the pool and the air cone are synced to the held torch's
   lens (its world transform). In first person the viewmodel is a ~2.5x world
   hung in front of the camera, so the lens point is pulled back toward the
   eye by that scale: same point on screen, real distance. The beam is then
   cast (CBZ.torchBeam.cast, below) into the world's floor and collider boxes:
   the pool lands on the FIRST surface — a wall in front of you gets the
   pool, not the floor behind it — and the lit-dust cone ends there too.

   BUILT ONCE. The light count is compiled into every lit
   program; the SpotLights are made the first time you OWN a light (the
   hitch lands on the pickup, not on the click), are pinned by core/lightpin.js
   (always inside the spot budget), and off is `intensity = 0`, their slots
   handed back in the city (lampsIn). Shadowless.

   THREE LIGHTS, ONE RIG (the city's dark, core/lights.js cityNight):
     torch   the Flashlight you buy: a white-hot spot that still lands at 40 m
             inside a wide spill. It is what makes a black field crossable.
     phone   what everybody has: the handset's own light, wide, weak, gone by
             twelve metres, and it needs a free hand (drawing a gun puts it
             out; asking for it puts the gun away). The hotbar's light cell is there after dark for anyone.
     car     the lamps of the car you drive, the pair of them on its nose,
             lighting the road and whoever stands in it. Same lights, because
             a man at the wheel is not holding a torch: the city never pays
             for both.
   The prison keeps the torch it was tuned with (KIND.prison).

   YOU LIGHT YOURSELF UP. `CBZ.player.flashlightOn` is the same field a guard
   carries. systems/fixtures.js reads it twice: as a SENSOR the holder sees
   the whole range inside his beam, and as a TARGET a man holding a lit torch
   in the black is seen as though he stood under a lamp. The trade is real.

   Contract (the hotbar toggles through this; do not rename):
     CBZ.playerFlashlight = { owned(), on(), toggle(), set(on), kind(), beam }
     CBZ.torchBeam = { cast(), lay() }        (see WHERE A BEAM LANDS)
     CBZ.torchHold = { hand(), release() }    any rig, a torch in its fist
   Audit: CBZ.playerFlashlightAudit() -> { owned, on, lightBuilt, intensity, holder, aimDist, landsOn }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // ---- what counts as owning one, per mode --------------------------------
  const ITEM = { escape: "Guard Torch", city: "Flashlight" };
  function mode() { return (CBZ.game && CBZ.game.mode) || ""; }
  function torchOwned() {
    const g = CBZ.game;
    if (!g) return false;
    const m = g.mode;
    if (m === "escape") return ((g.inventory && g.inventory[ITEM.escape]) || 0) > 0;
    // the isles carry the city's pockets (the economy runs on both)
    if (m === "city" || m === "archipelago") return ((g.cityInv && g.cityInv[ITEM.city]) || 0) > 0;
    return false;
  }
  // the handset's own light: in the city's pocket from dusk to dawn, for
  // anybody with no torch (city/phone.js: every player carries a phone)
  function phoneLight() {
    return mode() === "city" && ((CBZ.nightAmount || 0) > 0.3 || !!(CBZ.sunless && CBZ.sunless())) && typeof CBZ.phoneBuildProp === "function";
  }
  function owned() { return torchOwned() || phoneLight(); }
  // which light the switch throws: "torch" | "phone" | null
  function kind() { return torchOwned() ? "torch" : phoneLight() ? "phone" : null; }

  let lit = false;
  function click() { if (CBZ.sfx) { try { CBZ.sfx("switch"); } catch (e) {} } }
  function publish() { if (CBZ.player) CBZ.player.flashlightOn = lit; }
  function set(on) {
    const want = !!on && owned();
    if (want === lit) return;
    lit = want;
    publish();
    click();
  }
  // cuffed (CBZ.arrest.playerCuffed): the torch is in a pocket, not a hand.
  // It goes out when the cuffs go on and comes back on when they come off.
  function cuffed() { const C = CBZ.cuffedPlayer; return !!(C && C.on && C.on()); }
  let cuffLit = false;
  function toggle() {
    if (!owned()) { if (lit) set(false); return false; }
    if (cuffed()) return false;
    // the phone wants an empty hand: asking for its light puts the gun away
    if (kind() === "phone" && !phoneFree()) {
      if (CBZ.cityHolster) { try { CBZ.cityHolster(true); } catch (e) {} }
      if (!phoneFree()) return false;
      lit = false;
    }
    set(!lit);
    return lit;
  }
  // where the lit beam is this frame: lens (o*) and where it lands (x, y, z).
  // systems/prisonnight.js asks it whether a point is inside the beam (being
  // in a beam is being lit, for every eye in the prison). One record, reused.
  // reach / cos are the beam's own (systems/nightsight.js reads them): how far
  // it still shows a man, and the cosine of its half-angle.
  const BEAM = { on: false, ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, wall: false, reach: 15, cos: Math.cos(0.42), kind: null, body: 0, at: 0 };
  CBZ.playerFlashlight = {
    owned: owned,
    // shining, or it would be if you were not at the wheel (a phone's light
    // goes out while a gun has the hand, and comes back when it is put away)
    on: function () { return lit && owned() && !(kind() === "phone" && !phoneFree()); },
    toggle: toggle,
    set: set,
    kind: kind,
    beam: BEAM,
  };

  // ---- the numbers ----------------------------------------------------------
  /* A REAL TORCH IS TWO LIGHTS. A reflector throws a tight HOT spot (the
     emitter's image) inside a much wider, dimmer SPILL. One SpotLight with a
     0.38 rad cone was neither: a flat disc with a soft edge. Now the hot spot
     and the spill are two SpotLights sharing one origin and one aim.
     Falloff: r128's legacy lights attenuate as (1 - d/distance)^decay, so a
     decay of 2 over 26 m gives the near-square roll-off a real beam has (65%
     at 5 m, 38% at 10 m, 18% at 15 m) and fades out instead of stopping. */
  /* PER LIGHT. hot/spill: SpotLight angle, penumbra, intensity by day and by
     night. dist/decay: r128's (1 - d/dist)^decay. The city's torch wants the
     real inverse-square shape (bright at your feet, still there at 40 m), so
     its cut-off is far out and its decay steep: 80% at 5 m, 64% at 10, 38% at
     20, 9% at 40. pool: the additive cookie's gain: since r187 every lit
     surface is lit per pixel, so in the city the lights themselves draw the
     spot and the cookie is only the glare of its centre; the prison was
     painted with the cookie and keeps it. reach: how far a beam still lands
     on something you can make out (the cast, and every NPC's eyes). air: lit
     dust from the side (tp) and from behind the light (fp). */
  const COLOR = 0xfff1d6;      // warm white LED
  const KIND = {
    prison: { color: COLOR, hot: [0.19, 0.55, 0.22, 1.75], spill: [0.50, 0.95, 0.07, 0.55], dist: 26, decay: 2,
      pool: 0.36, poolA: 0.34, reach: 22, air: [0.15, 0.06], half: 0.42, near: 0 },
    torch: { color: COLOR, hot: [0.30, 1.0, 0.25, 3.8], spill: [1.02, 1.0, 0.08, 1.8], dist: 80, decay: 3.4,
      pool: 0.05, poolA: 0.12, reach: 50, air: [0.20, 0.09], half: 0.50, near: 22 },
    phone: { color: 0xeaf1ff, hot: [0.95, 1.0, 0.05, 0.75], spill: [1.35, 1.0, 0.02, 0.35], dist: 17, decay: 2,
      pool: 0, poolA: 0.5, reach: 12, air: [0.04, 0], half: 0.62, near: 3 },
    // (the pair is the two lamps: one each side of the nose, see aimFromCar)
    car: { color: 0xfff0d2, hot: [0.68, 1.0, 0, 4.4], spill: [0.68, 1.0, 0, 4.4], dist: 122, decay: 3.2,
      pool: 0, poolA: 0.2, reach: 75, air: [0.06, 0.02], half: 0.50, near: 9, twin: true },
  };
  function setOf(k) { return mode() === "escape" ? KIND.prison : KIND[k] || KIND.torch; }
  const AIM_MAX = 30;          // m the crosshair ray looks for what you are looking at
  const AIM_FAR = 16;          // m of focus when the crosshair looks at nothing
  const SNAP = Math.cos(12 * Math.PI / 180);  // a settled torch within 12 deg of the aim points AT it
  // appearance units per real metre (weapons/appearances/sidearm.js GUN_K):
  // a rail torch is drawn at the gun's own scale
  const RAIL_K = 2.0;

  // ---- the rig (built once, on first ownership) ---------------------------
  const R = {
    built: false, hot: null, spill: null, target: null, target2: null, pool: null, cone: null,
    world: null,        // the torch a BODY holds: a body hand, or the drawn gun's rail
    fp: null,           // the viewmodel's torch (own materials, viewmodel render queue)
    tpSide: 0,          // which body hand holds it: -1 left, 1 right, 0 none
    arm: 0,             // 0..1 the holding arm's blend onto its target
    fpSeen: false,      // fpsmode ran the hook this frame
    fpView: null, fpHand: null, holder: "none",
    set: null, one: false,   // the KIND the lights are set to; is there only one of them
    aimDist: AIM_FAR,   // camera -> what the crosshair is on (last frame), metres
    lands: "none",      // floor | wall | air (audit)
  };
  function spot(color, target) {
    const s = new THREE.SpotLight(color, 0, 26, 0.3, 0.5, 2);
    s.castShadow = false;
    s.userData.mover = true;
    s.userData.pinFirst = true;     // core/lightpin.js: always inside the spot budget
    s.target = target;
    CBZ.scene.add(s);
    return s;
  }
  // turn the lights into another lamp: uniforms only, nothing recompiles
  function setLamp(K) {
    if (R.set === K) return;
    R.set = K;
    const put = function (l, a) { l.color.setHex(K.color); l.angle = a[0]; l.penumbra = a[1]; l.distance = K.dist; l.decay = K.decay; };
    put(R.hot, K.hot); put(R.spill, K.spill);
    // ONE LAMP is a phone's whole spot budget (config.js), and lightpin gives
    // it to the first of the pair: alone, a hot spot is a keyhole. In the city
    // that one lamp is a middling cone, peaked at its centre by a full
    // penumbra, and the cookie stands in for the hot spot.
    R.one = K !== KIND.prison && +CBZ.CONFIG.LIGHT_BUDGET_SPOT < 2;
    if (R.one) { R.hot.angle = K.spill[0] * 0.7 + K.hot[0] * 0.3; R.hot.penumbra = 1; }
    if (R.pool) R.pool.material.color.setHex(K.color);
    if (R.cone) R.cone.material.color.setHex(K.color);
  }
  function build() {
    if (R.built || !THREE || !CBZ.scene) return;
    R.built = true;
    R.target = new THREE.Object3D(); R.target2 = new THREE.Object3D();
    R.target.userData.mover = R.target2.userData.mover = true;
    CBZ.scene.add(R.target); CBZ.scene.add(R.target2);
    R.hot = spot(COLOR, R.target);
    R.spill = spot(COLOR, R.target2);

    // THE POOL: the searchlights' soft cookie (hot core, faint reflector
    // rings, feathered edge), laid on WHATEVER the beam lands on and stretched
    // along the beam into the ellipse a raking light really throws. In the
    // prison it IS the visible spot; in the city it is the glare at its centre.
    const poolMat = CBZ.softPoolMaterial ? CBZ.softPoolMaterial(COLOR, 0)
      : new THREE.MeshBasicMaterial({ color: COLOR, transparent: true, opacity: 0, depthWrite: false,
        blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), poolMat);
    pool.renderOrder = 2;
    pool.frustumCulled = false;
    pool.userData.mover = true;
    pool.visible = false;
    CBZ.scene.add(pool);
    R.pool = pool;

    // THE BEAM IN THE AIR: lit dust from the lens to where it lands, only when
    // it is dark enough to see one. The shared soft-beam program fades at its
    // silhouette, thins with distance, has no hard mouth and fades when the
    // eye is inside it, so from behind your own torch it is a faint shaft.
    if (CBZ.unitBeamGeometry && CBZ.softBeamMaterial) {
      const cone = new THREE.Mesh(CBZ.unitBeamGeometry(0.012), CBZ.softBeamMaterial(COLOR, 0));
      cone.renderOrder = 3;
      cone.frustumCulled = false;
      cone.userData.mover = true;
      cone.visible = false;
      CBZ.scene.add(cone);
      R.cone = cone;
    }
  }

  // (the city wants it from the first dusk on: made behind the card, not in the frame the dusk falls in, 26 ms)
  if (CBZ.beforePlay) CBZ.beforePlay(function () { if (mode() === "city" && !R.built) { build(); hideAll(); } });

  /* ============================================================
     WHERE A BEAM LANDS — CBZ.torchBeam. One answer for every hand torch in
     the game (yours, and the guards' in systems/prisonnight.js): the first
     thing a ray from the lens meets — the floor under it (the ground query,
     so an upper tier or a stair counts) or a wall (the world's own collider
     boxes; oriented ones in their own frame, height-limited ones only across
     their span). Grid-walked through physics.js's segment query; nothing
     allocated per call.
       cast(ox,oy,oz, dx,dy,dz, maxT, floorY, out?) -> out
         { hit, wall, t, x, y, z, nx, ny, nz }
       lay(mesh, hit, dx,dy,dz, radius) -> |cos incidence|
         seats a unit (2x2) plane on the hit surface, stretched along the
         beam by 1/cos(incidence)
     ============================================================ */
  const HIT = { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
  // the wall half is physics.js's one collider ray (oriented boxes in their
  // own frame, bands honoured, grid-walked). A box the lens is INSIDE (a hand
  // through a thin collider) or entered within 3 cm has no face to light.
  const WRAY = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const WRAY_OPTS = { minT: 0.03 };
  function cast(ox, oy, oz, dx, dy, dz, maxT, floorY, out) {
    out = out || HIT;
    out.hit = false; out.wall = false;
    out.nx = 0; out.ny = 1; out.nz = 0;
    let best = maxT;
    if (dy < -1e-3 && floorY != null && isFinite(floorY)) {
      let tf = (oy - floorY) / -dy;
      if (tf > 0 && tf < best && CBZ.groundAt) {
        try {
          const gy = CBZ.groundAt(ox + dx * tf, oz + dz * tf, oy);
          if (isFinite(gy) && Math.abs(gy - floorY) < 1.2 && gy < oy) tf = (oy - gy) / -dy;
        } catch (e) {}
      }
      if (tf > 0 && tf < best) { best = tf; out.hit = true; }
    }
    if (CBZ.rayColliders && best > 0.05) {
      let c = null;
      try { c = CBZ.rayColliders(ox, oy, oz, dx, dy, dz, best, WRAY, WRAY_OPTS); } catch (e) {}
      if (c && WRAY.t < best) {
        best = WRAY.t; out.hit = true; out.wall = true;
        out.nx = WRAY.nx; out.ny = WRAY.ny; out.nz = WRAY.nz;
      }
    }
    out.t = best;
    out.x = ox + dx * best; out.y = oy + dy * best; out.z = oz + dz * best;
    return out;
  }
  const _ln = new THREE.Vector3(), _lu = new THREE.Vector3(), _lw = new THREE.Vector3(), _lm = new THREE.Matrix4();
  function lay(mesh, h, dx, dy, dz, r) {
    _ln.set(h.nx, h.ny, h.nz);
    const dn = dx * h.nx + dy * h.ny + dz * h.nz;
    _lu.set(dx, dy, dz).addScaledVector(_ln, -dn);            // the beam's run along the surface
    if (_lu.lengthSq() < 1e-6) { _lu.set(0, 1, 0).addScaledVector(_ln, -_ln.y); if (_lu.lengthSq() < 1e-6) _lu.set(1, 0, 0); }
    _lu.normalize();
    _lw.crossVectors(_lu, _ln);                                // X = Y x Z: a right-handed frame
    _lm.makeBasis(_lw, _lu, _ln);
    mesh.quaternion.setFromRotationMatrix(_lm);
    const cosI = Math.abs(dn);
    const stretch = Math.min(3, 1 / Math.max(0.33, cosI));
    mesh.scale.set(r, r * stretch, 1);
    mesh.position.set(h.x + h.nx * 0.025, h.y + h.ny * 0.025, h.z + h.nz * 0.025);
    return cosI;
  }
  CBZ.torchBeam = { cast: cast, lay: lay };

  // ---- the two torches (built on first use) --------------------------------
  function worldTorch() {
    if (!R.world && CBZ.buildFlashlight) {
      R.world = CBZ.buildFlashlight({ lit: true });
      R.world.visible = false;
      R.world.userData.dynamic = true;
    }
    return R.world;
  }
  function fpTorch() {
    if (!R.fp && CBZ.buildFlashlight) {
      const t = CBZ.buildFlashlight({ lit: true, private: true });
      // the viewmodel's queue: drawn after the depth clear, depth-tested
      // against itself, like the hands and guns it sits among
      t.traverse(function (o) {
        o.renderOrder = 1000;
        o.frustumCulled = false;
        o.castShadow = false;
        if (o.material) { o.material.depthTest = true; o.material.depthWrite = true; o.material.transparent = true; }
      });
      t.visible = false;
      R.fp = t;
    }
    return R.fp;
  }

  // ---- seating ---------------------------------------------------------------
  function seatInHand(t, hand, side) {
    if (t.parent !== hand) hand.add(t);
    CBZ.fpHands.torchMount(side, t.userData.handle, t.position, t.quaternion);
    t.scale.setScalar(1);
    t.visible = true;
  }
  /* THE RAIL: where a torch mounts on a long gun, in the gun's own frame,
     measured once per gun model from its real parts. Under the bore just
     ahead of the handguard (the support hand's part, grips.hold), glass a
     few cm behind the muzzle; on a vertical-grip tube (the launchers) the
     underside is the grip hand's, so it goes on the left side of the tube. */
  const RAILS = new WeakMap();
  const _rb = new THREE.Box3(), _rbb = new THREE.Box3(), _rm = new THREE.Matrix4();
  const RAIL_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);  // torch +Z onto the gun's -Z (forward)
  function skipForRail(o, model) {
    for (let p = o; p && p !== model; p = p.parent) {
      if (p.userData && (p.userData.fpGripHand || p.userData.side || p.userData.flashlight)) return true;
      if (p === model.userData.fpSupport) return true;
    }
    return false;
  }
  function railOf(model, t) {
    let r = RAILS.get(model);
    if (r !== undefined) return r;
    r = null;
    const gr = model.userData.grips, hold = gr && gr.hold, mz = model.userData.muzzle;
    if (hold && mz) {
      const K = RAIL_K, len = t.userData.length * K, head = t.userData.headRadius * K;
      const under = hold.kind !== "vgrip";
      let tailZ = under ? hold.z - (hold.len || 0.2) / 2 + 0.02 * K : hold.z - (hold.d || 0.08) / 2 - 0.03 * K;
      let lensZ = tailZ - len;
      const lim = mz.z + 0.03 * K;                      // the glass stays behind the muzzle
      if (lensZ < lim) { lensZ = lim; tailZ = lensZ + len; }
      _rb.makeEmpty();
      model.traverse(function (o) {
        if (!o.isMesh || !o.geometry || skipForRail(o, model)) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        _rm.identity();
        for (let p = o; p && p !== model; p = p.parent) { p.updateMatrix(); _rm.premultiply(p.matrix); }
        _rbb.copy(o.geometry.boundingBox).applyMatrix4(_rm);
        if (_rbb.max.z < lensZ || _rbb.min.z > tailZ) return;
        if (under && (_rbb.min.x > 0.08 * K || _rbb.max.x < -0.08 * K)) return;   // off to a side: not under the bore
        _rb.union(_rbb);
      });
      const gap = head + 0.003 * K;
      const pos = new THREE.Vector3();
      if (under) pos.set(mz.x, (_rb.isEmpty() ? mz.y - 0.05 * K : _rb.min.y) - gap, 0);
      else pos.set((_rb.isEmpty() ? mz.x - 0.06 * K : _rb.min.x) - gap, mz.y, 0);
      pos.z = lensZ + t.userData.beamOrigin.z * K;       // RAIL_Q maps torch z onto -z
      r = { pos: pos, k: K };
    }
    RAILS.set(model, r);
    return r;
  }
  function seatOnRail(t, model) {
    const r = railOf(model, t);
    if (!r) return false;
    if (t.parent !== model) model.add(t);
    t.position.copy(r.pos);
    t.quaternion.copy(RAIL_Q);
    t.scale.setScalar(r.k);
    t.visible = true;
    return true;
  }

  /* The hand's frame from what the torch must do: its X runs along the torch
     (the lens out of the little finger: +X right hand, -X left), its Z up the
     forearm toward `elbowHint` (made square to the torch — a reverse grip
     holds the tube across the forearm). */
  const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3(), _bm = new THREE.Matrix4();
  function handBasis(side, dir, elbowHint, outQ) {
    _bx.copy(dir).multiplyScalar(side < 0 ? -1 : 1);
    _bz.copy(elbowHint).addScaledVector(_bx, -elbowHint.dot(_bx));
    if (_bz.lengthSq() < 1e-8) _bz.set(0, -1, 0).addScaledVector(_bx, _bx.y);
    _bz.normalize();
    _by.crossVectors(_bz, _bx);
    _bm.makeBasis(_bx, _by, _bz);
    return outQ.setFromRotationMatrix(_bm);
  }

  // ---- third person: a body hand ---------------------------------------------
  function bodyHand(ch, side) {
    const part = ch && ch.parts && (side < 0 ? ch.parts.la : ch.parts.ra);
    const cap = part && part.userData && part.userData.cap;
    return cap && cap.userData && cap.userData.fit ? cap : null;
  }
  function releaseBodyHand(ch) {
    if (R.tpSide && ch && ch.setHandPose) ch.setHandPose(R.tpSide < 0 ? "l" : "r", "relaxed");
    R.tpSide = 0;
    R.arm = 0;
  }
  function armBusy(ch) {
    return !!(ch.slidePose || ch.cuffed || ch.surrender || ch.handsUp || ch.verbHold || (CBZ.player && CBZ.player.dead));
  }
  const _hq = new THREE.Quaternion(), _lq = new THREE.Quaternion(), _gc = new THREE.Vector3();
  const _W = new THREE.Vector3(), _s = new THREE.Vector3(), _fz = new THREE.Vector3();
  // close `side`'s body hand on the torch with the lens along `dir`, its grip
  // centre at world C, the arm solved to it (blend k)
  function holdInBodyHand(ch, side, C, dir, elbowHint, solveArm, k) {
    const hand = bodyHand(ch, side);
    if (!hand) return null;
    const arm = side < 0 ? "l" : "r";
    if (ch.setHandPose) ch.setHandPose(arm, "torch");
    if (!solveArm || !CBZ.charArmTo || !CBZ.charArmTo.wrist) return hand;   // held where the arm already is
    handBasis(side, dir, elbowHint, _hq);
    const fit = hand.userData.fit, low = hand.parent;
    low.updateWorldMatrix(true, false);
    _s.setFromMatrixScale(low.matrixWorld);
    CBZ.fpHands.gripCentre("torch", _gc);
    if (side < 0) _gc.x = -_gc.x;
    _W.copy(_gc).multiplyScalar(fit.s * _s.x).applyQuaternion(_hq);
    _W.subVectors(C, _W);                                   // where the wrist crease must be
    _fz.set(0, 0, 1).applyQuaternion(_hq);                  // wrist -> elbow
    try { CBZ.charArmTo.wrist(ch, _W, arm, _fz, k); } catch (e) {}
    low.updateWorldMatrix(true, false);
    low.getWorldQuaternion(_lq);
    hand.quaternion.copy(_lq.invert()).multiply(_hq);
    hand.position.set(0, fit.wristY, 0);
    if (CBZ.charWristTwist) CBZ.charWristTwist(ch, arm);    // the forearm turns with the hand
    return hand;
  }

  /* WHERE A TORCH IS CARRIED WITH THE HANDS EMPTY: up beside the jaw, the
     forearm straight up out of a low elbow, the lens out of the bottom of the
     fist. It was at chest height 40 cm out in front, and there the wrist
     cannot do it: the lens comes out of the little finger, square to the
     forearm, so a hand that far forward (forearm pointing ahead) has to be
     bent sideways past the ~35 degrees a wrist has. The body draws a wrist
     inside its range (entities/character.js wristLimit) whatever is asked of
     it, so the beam left the hand 28 degrees off the crosshair on average and
     76 at worst: the pool beside, above or behind what you were looking at.
     From the jaw it is 0 anywhere within 40 degrees either side and 35 up or
     down (tools/night-check.mjs part 9). Hung off the SHOULDER, so it follows
     a crouch, a lean and a short body. */
  function carryAt(ch, side, yaw, outC, outEh) {
    const part = ch && ch.parts && (side < 0 ? ch.parts.la : ch.parts.ra);
    if (!part) return false;
    part.updateWorldMatrix(true, false);
    outC.setFromMatrixPosition(part.matrixWorld);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz * side, rz = fx * side;   // ahead, and out on this side
    outC.x += fx * 0.18 + rx * 0.11; outC.y += 0.17; outC.z += fz * 0.18 + rz * 0.11;
    outEh.set(rx * 0.35 - fx * 0.1, -1, rz * 0.35 - fz * 0.1);
    return true;
  }

  /* THE SAME HOLD FOR ANYBODY (city/nighttorches.js: an officer, a guard, a
     soldier): hand() closes that side's fist on `model` with its grip centre
     at world C and the lens along dir, the arm blended in by k; release()
     opens it again. One grip, one arm solve, whoever carries the light. */
  CBZ.torchHold = {
    carry: carryAt,
    hand: function (ch, side, C, dir, elbowHint, k, model) {
      if (!CBZ.fpHands || !CBZ.fpHands.torchMount) return null;
      // k ~ 0: carried where the arm already swings (a man running with it)
      const hand = holdInBodyHand(ch, side, C, dir, elbowHint, k > 0.01, k);
      if (hand) seatInHand(model, hand, side);
      return hand;
    },
    release: function (ch, side) { if (ch && ch.setHandPose) ch.setHandPose(side < 0 ? "l" : "r", "relaxed"); },
  };

  const _fwd = new THREE.Vector3(), _org = new THREE.Vector3(), _v = new THREE.Vector3();
  const _right = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _C = new THREE.Vector3();
  const _dir = new THREE.Vector3(), _eh = new THREE.Vector3(), _camP = new THREE.Vector3();
  const _bf = new THREE.Vector3(), _br = new THREE.Vector3();
  const _aimP = new THREE.Vector3(), _toAim = new THREE.Vector3(), _q = new THREE.Quaternion();
  const AIM_HIT = { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };
  const BEAM_HIT = { hit: false, wall: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 };

  // systems/helditems.js puts a charge / frag / detonator in the RIGHT hand
  function itemInRight() {
    if (CBZ.officerBody && CBZ.officerBody.arm(CBZ.player, "r")) return true;       // (entities/officerbody.js has that hand)
    try { return !!(CBZ.heldItem && CBZ.heldItem.current && CBZ.heldItem.current()); } catch (e) { return false; }
  }

  // point the hand from grip centre C at the shared aim point, never behind the body
  function aimFrom(C, bf) {
    _dir.subVectors(_aimP, C);
    if (_dir.lengthSq() < 0.04) _dir.copy(_fwd);
    _dir.normalize();
    if (_dir.x * bf.x + _dir.z * bf.z < 0.15) { _dir.set(bf.x, _dir.y, bf.z).normalize(); }
    return _dir;
  }

  // third person: who holds it and where; returns the torch whose lens lights
  function holdThirdPerson(ch, P, dt) {
    const t = worldTorch();
    if (!t || !ch || !CBZ.fpHands || !CBZ.fpHands.torchMount) return null;
    const prop = CBZ.tpHandWeapon ? CBZ.tpHandWeapon() : null;
    const gr = prop && prop.userData && prop.userData.grips;
    if (prop && gr && gr.hold) {
      // a long gun: the off hand is on the handguard, the torch on the rail
      releaseBodyHand(ch);
      if (!seatOnRail(t, prop)) { t.visible = false; return null; }
      R.holder = "rail";
      return t;
    }
    const item = !prop && itemInRight();
    const side = prop || item ? -1 : 1;
    if (R.tpSide !== side) { releaseBodyHand(ch); R.tpSide = side; }
    const busy = armBusy(ch);
    R.arm = busy ? 0 : R.arm + (1 - R.arm) * Math.min(1, 10 * (dt || 0.016));
    // body frame (the rig faces its own group yaw, not the camera)
    const yaw = ch.group ? ch.group.rotation.y : 0;
    _bf.set(Math.sin(yaw), 0, Math.cos(yaw));
    _br.set(-Math.cos(yaw), 0, Math.sin(yaw));             // the body's right
    if (prop) {
      // HARRIES: the torch fist under the firing fist, aimed down the same line
      const fg = prop.userData.fireGrip;
      if (fg && fg.at) { prop.updateWorldMatrix(true, false); prop.localToWorld(_C.set(0, fg.at[0], fg.at[1])); }
      else { const hr = bodyHand(ch, 1); if (hr) hr.getWorldPosition(_C); else _C.set(P.pos.x, P.pos.y + 1.25, P.pos.z).addScaledVector(_bf, 0.4); }
      aimFrom(_C, _bf);
      // (behind and under the firing wrist, the forearm coming straight across
      // the chest: beside the gun itself, where it was, the off wrist would
      // have to bend 77 degrees sideways and the beam went where the wrist did)
      _C.addScaledVector(_up, -0.13).addScaledVector(_bf, -0.28);
      _eh.copy(_br).multiplyScalar(-1);
    } else if (!carryAt(ch, side, yaw, _C, _eh)) {
      _C.set(P.pos.x, P.pos.y + 1.48, P.pos.z).addScaledVector(_bf, 0.17).addScaledVector(_br, 0.3 * side);
      _eh.set(0, -1, 0);
    }
    // THE LENS POINTS AT WHAT THE CROSSHAIR IS ON, not parallel to the camera
    aimFrom(_C, _bf);
    const hand = holdInBodyHand(ch, side, _C, _dir, _eh, !busy, R.arm);
    if (!hand) { t.visible = false; return null; }
    seatInHand(t, hand, side);
    R.holder = side < 0 ? "off-hand" : "right-hand";
    return t;
  }

  // ---- first person: the viewmodel hook (fpsmode.js FP_TORCH_VIEW) ------------
  const TORCH_FORE = new THREE.Vector3(0, 0, 1);            // straight wrist: forearm continues the hand's +Z
  const _vmInv = new THREE.Matrix4(), _pm = new THREE.Matrix4(), _hm = new THREE.Matrix4(), _k3 = new THREE.Vector3();
  const _aim = new THREE.Vector3(), _fW = new THREE.Vector3(), _fq = new THREE.Quaternion();
  // put a viewmodel hand at vm-space wrist W, rotation Q, size k
  function setInVm(V, hand, W, Q, k) {
    _pm.identity();
    for (let o = hand.parent; o && o !== V.vm; o = o.parent) { o.updateMatrix(); _pm.premultiply(o.matrix); }
    _hm.compose(W, Q, _k3.set(k, k, k));
    _hm.premultiply(_pm.invert());
    _hm.decompose(hand.position, hand.quaternion, hand.scale);
  }
  function armFor(V, i, hand, arm) {
    const fl = hand.userData.foreLocal;
    hand.userData.foreLocal = TORCH_FORE;
    try { V.gunArm(i, hand, arm); } catch (e) {}
    hand.userData.foreLocal = fl;
    arm.visible = true;
  }
  // give back the hand the torch borrowed last frame (fpsmode re-poses
  // position/pose every frame; rotation and size are what it does not)
  function restoreFpHand(V) {
    const h = R.fpHand;
    R.fpHand = null;
    if (!h) return;
    if (h.userData.baseQ) h.quaternion.copy(h.userData.baseQ);
    if (h === V.handL) h.scale.setScalar(V.HAND_K);
  }
  function fpHold(V) {
    R.fpSeen = true;
    R.fpView = V;
    restoreFpHand(V);
    const t = R.fp;
    const want = lit && torchOwned() && V.vm.visible && !V.dying() && !!(CBZ.fpHands && CBZ.fpHands.torchMount);
    const model = want ? V.model() : null;
    const gr = model && model.userData.grips;
    const kind = !want ? "" : model ? (gr && gr.hold ? "rail" : "off")
      : !V.fists.visible ? "" : itemInRight() ? "left" : (V.handR.visible ? "right" : "");
    if (!kind) { if (t) t.visible = false; return; }
    const T = fpTorch();
    if (!T) return;
    if (kind === "rail") {
      if (!seatOnRail(T, model)) T.visible = false;
      return;
    }
    const H = CBZ.fpHands;
    V.vm.updateMatrix();
    _vmInv.copy(V.vm.matrix).invert();
    // the crosshair's point — the SAME one third person aims at (last frame's
    // cast: this hook runs before the tick), in viewmodel space
    _aim.set(0, 0, -Math.max(1.5, R.aimDist)).applyMatrix4(_vmInv);
    if (kind === "right" || kind === "left") {
      // nothing drawn: the right fist carries it (the left while a held item
      // has the right), wherever the fist table has that wrist
      const side = kind === "right" ? 1 : -1;
      const hand = side > 0 ? V.handR : V.handL;
      if (hand.visible) V.inVm(hand, null, _fW, null);
      // the left's carry: fpsmode's HAND_REST wrist mirrored across the
      // CAMERA (vm hangs right of the eye), brought into vm space
      else _fW.set(-0.62, -0.58, -0.68).applyMatrix4(_vmInv);
      hand.visible = true;
      _dir.subVectors(_aim, _fW).normalize();
      handBasis(side, _dir, _eh.set(0.40 * side, -1, 0.30), _fq);
      H.setPose(hand, "torch");
      setInVm(V, hand, _fW, _fq, V.HAND_K);
      seatInHand(T, hand, side);
      armFor(V, side > 0 ? 0 : 1, hand, side > 0 ? V.armR : V.armL);
      R.fpHand = hand;
      return;
    }
    // THE OFF HAND on a one-hand gun: out of the two-hand cup, under the
    // firing fist (Harries), the torch aimed down the same line
    const fire = model.userData.fpFire;
    const k = fire ? V.worldScaleInVm(fire) : V.HAND_K;
    let hand = model.userData.fpSupport;
    if (hand) hand.visible = true;       // (at the hip a handgun's off hand is out of frame: the torch brings it up)
    if (!hand) {
      // a gun with no support hand (the taser): the fist rig's left hand
      hand = V.handL;
      V.fists.visible = true; V.handR.visible = false; hand.visible = true;
    }
    const fg = fire && fire.userData.grasp;
    if (fg && fg.prism) V.inVm(fire.parent, fg.prism.o, _C, null);
    else V.inVm(model, null, _C, null);
    _dir.subVectors(_aim, _C).normalize();
    _C.addScaledVector(_up, -0.085 * k).addScaledVector(_dir, 0.02 * k);
    handBasis(-1, _dir, _eh.set(-0.80, -0.65, 0.25), _fq);
    H.gripCentre("torch", _gc);
    _gc.x = -_gc.x;
    _fW.copy(_gc).multiplyScalar(k).applyQuaternion(_fq);
    _fW.subVectors(_C, _fW);
    H.setPose(hand, "torch");
    setInVm(V, hand, _fW, _fq, k);
    seatInHand(T, hand, -1);
    armFor(V, 1, hand, V.armL);
    R.fpHand = hand;
  }
  CBZ.fpTorchHold = fpHold;

  // ---- how dark it is where you stand --------------------------------------
  function darkness(x, z) {
    const m = mode();
    if (m === "escape" && CBZ.prisonLights && CBZ.prisonLights.level) {
      try { return 1 - Math.max(0, Math.min(1, CBZ.prisonLights.level(x, z))); } catch (e) {}
    }
    // the perceived-darkness clock (core/daynight.js), not 1 - sin(sun): a
    // torch at four in the afternoon is not a torch at night
    if (typeof CBZ.nightAmount === "number") return Math.max(0, Math.min(1, CBZ.nightAmount));
    const d = typeof CBZ.dayness === "number" ? CBZ.dayness : 1;
    return 1 - Math.max(0, Math.min(1, d));
  }

  function firstPerson() {
    if (CBZ.fps && CBZ.fps.active) return true;
    return mode() === "city" && !!(CBZ.cityCam && CBZ.cityCam.fp);
  }

  /* OFF, THEY GIVE THEIR SLOTS BACK, in the city: pinned first into the spot
     budget, a dark pair kept every one of a phone's or a tablet's slots from
     the headlights and torches coming at you (city/nighttorches.js). The
     count in the shader does not move: core/lightpin.js tops it up at the
     render call. The prison keeps them in the scene, as it always has. */
  function lampsIn(on) {
    const free = mode() === "city" && CBZ.CONFIG.LIGHT_COUNT_PIN !== false;
    R.hot.visible = on || !free;
    R.spill.visible = on ? !(free && R.one) : !free;
  }
  function lampsOff() {
    BEAM.on = false; BEAM.kind = null;
    if (R.hot) { R.hot.intensity = 0; R.spill.intensity = 0; lampsIn(false); }
    if (R.pool) R.pool.visible = false;
    if (R.cone) R.cone.visible = false;
    R.lands = "none";
  }
  function handsOff() {
    if (R.world) R.world.visible = false;
    if (R.fp) R.fp.visible = false;
    releaseBodyHand(CBZ.playerChar);
    phoneDown();
    R.holder = "none";
  }
  function hideAll() { lampsOff(); handsOff(); }

  /* ---- THE PHONE, HELD UP. The body already knows how a phone is held out in
     front of the eyes (entities/character.js phoneHold "film"), which is
     exactly how a man lights his way with one. A gun, a charge or the phone
     being read has the hand: then the light is out, or (reading) it simply
     shines from where the handset is. */
  let phoneProp = null, phoneUp = false;
  function phoneDown() {
    if (phoneProp) phoneProp.visible = false;
    if (!phoneUp) return;
    phoneUp = false;
    const PH = CBZ.human && CBZ.human.phoneHold, ch = CBZ.playerChar;
    if (PH && ch && ch._phoneHold === "film") { try { PH.release(ch, "r"); } catch (e) {} }
  }
  function phoneFree() {
    if (CBZ.fpsArmed ? CBZ.fpsArmed() : (CBZ.tpHandWeapon && CBZ.tpHandWeapon())) return false;
    return !itemInRight();
  }
  function reading() { try { return !!(CBZ.phoneIsOpen && CBZ.phoneIsOpen()); } catch (e) { return false; } }
  function phoneHoldTp(ch) {
    const H = CBZ.human;
    if (!ch || !H || !H.phoneHold || !H.phoneSeat || reading() || armBusy(ch)) { phoneDown(); return false; }
    if (!phoneProp) { try { phoneProp = CBZ.phoneBuildProp(); } catch (e) { phoneProp = null; } if (phoneProp) phoneProp.userData.dynamic = true; }
    if (!phoneProp) return false;
    if (H.phoneHold(ch, "film", { arm: "r" }) == null) { phoneDown(); return false; }
    phoneUp = true;
    H.phoneSeat(ch, phoneProp, { arm: "r" });
    phoneProp.visible = true;
    return true;
  }

  /* ---- THE CAR YOU DRIVE. city/carlamps.js says whether its lamps burn
     (`_lampsOn`: a driven car, after dark). The lights go to its nose, along
     the body's own nose-to-tail axis (so they climb with it), dipped to land
     some thirty metres up the road. */
  const _cf = new THREE.Vector3(), _cr = new THREE.Vector3();
  let halfCar = 0, oneLamp = 0;                // half the distance between its lamps
  function lampsOfCar(P) {
    const c = P.driving && !P._aircraft ? P._vehicle : null;
    return c && c._lampsOn && c.group && !c.dead ? c : null;
  }
  function aimFromCar(c) {
    const D = c.group.userData && c.group.userData.vehicleDims;
    c.group.updateWorldMatrix(true, false);
    c.group.getWorldDirection(_cf);
    _org.copy(c.group.position).addScaledVector(_cf, (D && D.length ? D.length * 0.5 : 2.2) + 0.15);
    _org.y += D && D.height ? Math.min(1.2, D.height * 0.44) : 0.66;
    halfCar = (D && D.width ? D.width : 1.9) * 0.36;
    oneLamp = c._lampSide > 0 ? 1 : c._lampSide < 0 ? -1 : 0;           // (city/carlamps.js: only the left one burns, only the right, 0 both)
    if (oneLamp && R.one) { _org.x += _cf.z * oneLamp * halfCar; _org.z -= _cf.x * oneLamp * halfCar; }      // one light for the pair: it moves over to the lamp that is left
    _fwd.copy(_cf); _fwd.y -= 0.055; _fwd.normalize();
  }

  /* THE CROSSHAIR POINT. One ray down the camera's look, started level with
     the player's head (in third person the stretch of ray behind the body
     would otherwise find the floor under the camera boom). What it meets —
     floor, wall, or AIM_FAR metres of nothing — is where every view's torch
     is pointed. */
  let rayTurn = 0;
  function castAim(P) {
    let t0 = 0;
    if (!firstPerson()) {
      const hx = P.pos.x - _camP.x, hy = P.pos.y + 1.55 - _camP.y, hz = P.pos.z - _camP.z;
      t0 = Math.max(0, hx * _fwd.x + hy * _fwd.y + hz * _fwd.z);
    }
    const ox = _camP.x + _fwd.x * t0, oy = _camP.y + _fwd.y * t0, oz = _camP.z + _fwd.z * t0;
    // (in the city what you look at and where the beam lands are asked in turn, a
    // frame each: the point moves with your look every frame, at the distance last found)
    if (mode() === "escape" || (rayTurn & 1) === 0) cast(ox, oy, oz, _fwd.x, _fwd.y, _fwd.z, AIM_MAX, P.pos.y, AIM_HIT);
    const t = AIM_HIT.hit ? Math.max(0.6, AIM_HIT.t) : AIM_FAR;
    _aimP.set(ox + _fwd.x * t, oy + _fwd.y * t, oz + _fwd.z * t);
    R.aimDist = t0 + t;
  }

  function tick(dt) {
    const m = mode();
    const has = (m === "escape" || m === "city" || m === "archipelago") && owned();
    // LOSING IT PUTS IT OUT: sold, frisked, dropped on death, a new run.
    if (!has && lit) { lit = false; publish(); }
    const cuffs = has && cuffed();
    if (cuffs && lit) { cuffLit = true; set(false); }
    else if (!cuffs && cuffLit) { cuffLit = false; if (has) set(true); }
    if ((has || (m === "city" && (CBZ.nightAmount || 0) > 0.2)) && !R.built) build();
    const fpSeen = R.fpSeen;
    R.fpSeen = false;
    // the viewmodel skipped its pass (a car, a cutscene): nothing may stay
    // borrowed or drawn there
    if (!fpSeen) {
      if (R.fp) R.fp.visible = false;
      if (R.fpHand && R.fpView) restoreFpHand(R.fpView);
    }
    if (!R.built) return;
    const P = CBZ.player, cam = CBZ.camera;
    // a mode that swaps the scene root must not strand the rig
    if (R.hot.parent !== CBZ.scene && CBZ.scene) {
      CBZ.scene.add(R.target); CBZ.scene.add(R.target2); CBZ.scene.add(R.hot); CBZ.scene.add(R.spill); CBZ.scene.add(R.pool);
      if (R.cone) CBZ.scene.add(R.cone);
    }
    if (!P || !P.pos || !cam || P.dead) { if (P) P.flashlightOn = false; hideAll(); return; }
    const car = m === "city" ? lampsOfCar(P) : null;
    const what = car ? "car" : lit ? kind() : null;
    const shining = !!what && !(what === "phone" && !phoneFree());
    // what everyone's eyes read (systems/fixtures.js, nightsight.js): a light
    // in the HAND, and only while it shines
    const inHand = shining && !car;
    if (P.flashlightOn !== inHand) P.flashlightOn = inHand;
    if (!shining) { hideAll(); return; }
    const K = setOf(what);
    setLamp(K);

    const fp = firstPerson();
    cam.getWorldPosition(_camP);
    if (car) {
      handsOff();
      R.holder = "car";
      aimFromCar(car);
      shine(K, what, P, fp, null);
      return;
    }
    cam.getWorldDirection(_fwd);
    castAim(P);
    const ch = CBZ.playerChar;

    // ---- the hand ----------------------------------------------------------
    let src = null;
    if (fp) {
      if (R.world) R.world.visible = false;
      releaseBodyHand(ch);
      phoneDown();
      if (what === "torch" && fpSeen && R.fp && R.fp.visible) { src = R.fp; R.holder = R.fpHand ? (R.fpHand === (R.fpView && R.fpView.handR) ? "right-hand" : "off-hand") : "rail"; }
      else R.holder = "none";
    } else if (what === "phone") {
      if (R.world) R.world.visible = false;
      releaseBodyHand(ch);
      R.holder = phoneHoldTp(ch) ? "phone" : "none";
    } else {
      phoneDown();
      src = holdThirdPerson(ch, P, dt);
      if (!src) { if (R.world) R.world.visible = false; releaseBodyHand(ch); R.holder = "none"; }
    }

    // ---- the beam: out of the lens, at the crosshair's point ---------------
    if (src) {
      src.updateWorldMatrix(true, false);
      _org.copy(src.userData.beamOrigin);
      src.localToWorld(_org);
      if (fp) {
        // the viewmodel is a scaled world in front of the eye: bring the lens
        // back to real distance along its own sight line
        const s = src.matrixWorld.getMaxScaleOnAxis() || 1;
        _org.sub(_camP).multiplyScalar(1 / s).add(_camP);
        _fwd.subVectors(_aimP, _org).normalize();
      } else {
        // the torch you can see decides where the light goes; once the arm has
        // settled on the aim (it is posed at it) the last few degrees of IK
        // slack snap to the exact point, so beam and crosshair agree
        _v.copy(src.userData.beamOrigin).add(src.userData.forward);
        src.localToWorld(_v);
        _v.sub(_org).normalize();
        _toAim.subVectors(_aimP, _org).normalize();
        if (_v.dot(_toAim) > SNAP && (R.holder === "rail" || R.arm > 0.85)) _fwd.copy(_toAim);
        else _fwd.copy(_v);
      }
    } else if (fp) {
      // no hand in view (a car, a pickup beat): at the camera, a little right and below
      _right.crossVectors(_fwd, _up).normalize();
      _org.copy(_camP).addScaledVector(_right, 0.16).addScaledVector(_up, -0.2).addScaledVector(_fwd, 0.12);
      _fwd.subVectors(_aimP, _org).normalize();
    } else if (R.holder === "phone") {
      // the camera island on the handset's back, a hand's breadth ahead of it
      phoneProp.updateWorldMatrix(true, false);
      _org.set(0, 0.05, -0.01).applyMatrix4(phoneProp.matrixWorld);
      _fwd.subVectors(_aimP, _org).normalize();
      _org.addScaledVector(_fwd, 0.12);
    } else {
      // no reachable hand (rig without hands): chest height, just ahead
      _org.set(P.pos.x + _fwd.x * 0.35, P.pos.y + 1.3, P.pos.z + _fwd.z * 0.35);
      _fwd.subVectors(_aimP, _org).normalize();
    }

    shine(K, what, P, fp, src);
  }

  // the lamps at _org down _fwd, whoever holds them; where they land; the air
  function shine(K, what, P, fp, src) {
    const dark = darkness(P.pos.x, P.pos.z);
    // ---- where it lands -------------------------------------------------
    const h = BEAM_HIT;
    if (K === KIND.prison || (rayTurn & 1) === 1 || what !== BEAM.kind || !BEAM.on) cast(_org.x, _org.y, _org.z, _fwd.x, _fwd.y, _fwd.z, K.reach, P.pos.y, h);
    else { h.x = _org.x + _fwd.x * h.t; h.y = _org.y + _fwd.y * h.t; h.z = _org.z + _fwd.z * h.t; }
    rayTurn++;
    R.lands = h.hit ? (h.wall ? "wall" : "floor") : "air";
    BEAM.on = true; BEAM.kind = what;
    BEAM.ox = _org.x; BEAM.oy = _org.y; BEAM.oz = _org.z;
    BEAM.x = h.x; BEAM.y = h.y; BEAM.z = h.z;
    BEAM.wall = !!(h.hit && h.wall);
    BEAM.reach = K === KIND.prison ? 15 : K.reach;
    BEAM.cos = Math.cos(K.half);
    // ---- the lights -----------------------------------------------------
    // the eye stops down for whatever is close (K.near metres): without it a
    // torch good for forty metres is one flat white on a wall at nine
    // (city/beamshadows.js says how near the nearest body in the beam is)
    const at = Math.min(h.hit ? h.t : 1e9, BEAM.body > 0 ? BEAM.body : 1e9);
    const near = K.near > 0 ? Math.min(1, 0.13 + 0.87 * at / K.near) : 1;
    BEAM.at = at;
    R.hot.position.copy(_org);
    R.spill.position.copy(_org);
    R.target.position.copy(_org).addScaledVector(_fwd, 8);
    R.target2.position.copy(R.target.position);
    if (K.twin && !R.one) {
      // a lamp each side of the nose, each turned out a little to its own side:
      // two beams that cross on the road and reach into both verges
      _cr.crossVectors(_fwd, _up).normalize();
      R.hot.position.addScaledVector(_cr, halfCar); R.target.position.addScaledVector(_cr, halfCar + 0.55);
      R.spill.position.addScaledVector(_cr, -halfCar); R.target2.position.addScaledVector(_cr, -halfCar - 0.30);
    }
    // (of a car's pair the first is the right lamp, the second the left: a smashed one is out)
    const only = K.twin ? oneLamp : 0;
    R.hot.intensity = (K.hot[2] + (K.hot[3] - K.hot[2]) * dark) * near * (only ? (R.one ? 0.55 : only > 0 ? 0 : 1) : 1);
    R.spill.intensity = R.one || only < 0 ? 0 : (K.spill[2] + (K.spill[3] - K.spill[2]) * dark) * near;
    lampsIn(true);
    R.hot.updateMatrixWorld(); R.spill.updateMatrixWorld(); R.target.updateMatrixWorld(); R.target2.updateMatrixWorld();
    if (src && src.userData.lensMat) src.userData.lensMat.emissiveIntensity = 1.2 + dark * 0.8;

    // ---- the pool on the first surface, the dust up to it --
    const gain = K.pool * (R.one ? 1.6 : 1);
    if (gain > 0 && h.hit && h.t > 0.25) {
      const r = Math.max(0.18, h.t * Math.tan(K.poolA));
      const cosI = lay(R.pool, h, _fwd.x, _fwd.y, _fwd.z, r);
      // irradiance ~ cos(incidence) / distance^2, softened so arm's length is
      // hot without whiting out, and nearly nothing in daylight
      const fall = 1 / (1 + (h.t / 6) * (h.t / 6));
      R.pool.material.opacity = (0.02 + gain * Math.pow(dark, 1.3)) * fall * (0.5 + 0.5 * cosI);
      R.pool.visible = R.pool.material.opacity > 0.004;
    } else {
      R.pool.visible = false;
    }
    if (R.cone) {
      if (CBZ.softBeamTime) CBZ.softBeamTime.value = (CBZ.now || 0) * 0.001;   // the drift in the dust
      // lit dust needs a dark room to be seen at all; rain, snow and blown
      // sand in the beam are what it is really seen by
      const k = Math.max(0, (dark - 0.35) / 0.65);
      const op = K.air[fp ? 1 : 0] * k * k * (K === KIND.prison ? 1 : 1 + 2.4 * airThick());
      if (op > 0.003) {
        const len = Math.max(0.5, Math.min(h.hit ? h.t : K.reach * 0.7, 26));
        const rEnd = len * Math.tan((K === KIND.prison ? K.poolA : 0.30) * 0.9);
        R.cone.position.copy(_org);
        R.cone.quaternion.copy(_q.setFromUnitVectors(_up, _fwd));
        R.cone.scale.set(rEnd, len, rEnd);
        R.cone.material.opacity = Math.min(0.5, op);
        R.cone.visible = true;
      } else R.cone.visible = false;
    }
  }
  // how much there is in the air for a beam to light, 0..1
  function airThick() {
    const W = CBZ.weather;
    if (!W) return 0;
    return Math.min(1, Math.max(W.intensity || 0, (W.ashfall || 0), Math.max(0, ((W.wind || 0) - 9) / 16) * 0.7));
  }
  CBZ.torchBeam.airThick = airThick;

  // 54.7: after camera.js (50), fpsmode (52, which runs CBZ.fpTorchHold right
  // after its arms), holsterprops (54) and gunhands' off-hand pass (54.6), so
  // the arm we take is not overwritten this frame and the light leaves from
  // where the lens and the camera actually ended up.
  if (CBZ.onAlways) CBZ.onAlways(54.7, tick);

  CBZ.playerFlashlightAudit = function () {
    return {
      owned: owned(),
      on: CBZ.playerFlashlight.on(),
      lightBuilt: !!R.hot,
      kind: BEAM.on ? BEAM.kind : null,
      intensity: R.hot ? Math.round((R.hot.intensity + R.spill.intensity) * 1000) / 1000 : 0,
      holder: R.holder,
      aimDist: Math.round(R.aimDist * 100) / 100,
      landsOn: R.lands,
    };
  };


  /* ============================================================
     WHERE A PRISONER FINDS ONE (besides a guard's belt).
     Laid through prisondrops.js's CBZ.prisonPlaceItem: the same prop, the
     same walk-over pickup (addItem("Guard Torch")), the same new-run re-lay.
     Deferred to the first escape tick for the same reason every other
     placement is: prisondrops registers its prop type after the world parses.
     ============================================================ */
  const PLACED = [
    // the corner duty desk (entities/keycard.js: slab top 0.94, x 12.95..14.85,
    // z -11.98..-11.03), front edge between the card (13.5,-11.5) and the mug
    // (14.52,-11.24), clear of the clipboard and the lamp base at the back.
    ["Guard Torch", 14.05, 1.02, -11.24],
    // the powerhouse (world/prisonwings.js): left on the top run of the middle
    // pipe bank (x -96..-85, z 83, top at 1.59 m), between two stanchions.
    ["Guard Torch", -90.8, 1.68, 83.0, "honest"],
  ];
  let placed = false;
  if (CBZ.onUpdate) CBZ.onUpdate(41.9, function () {
    if (placed || !CBZ.prisonPlaceItem || mode() !== "escape") return;
    placed = true;
    const honest = !(CBZ.CONFIG && CBZ.CONFIG.PRISON_PROP_HONESTY_V1 === false);
    for (let i = 0; i < PLACED.length; i++) {
      const p = PLACED[i];
      if (p[4] === "honest" && !honest) continue;     // no pipe bank to lie on
      try { CBZ.prisonPlaceItem(p[0], p[1], p[2], p[3]); } catch (e) {}
    }
  });
})();
