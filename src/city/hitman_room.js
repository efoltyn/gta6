/* ============================================================
   city/hitman_room.js — THE MOTEL ROOM IS THE MENU (CBZ.hmRoom).

   OWNER (2026-09-27): "I hate a popup that says 'the wall' and then a 'read
   wall' button... look at the room they spawn in and make the assets and
   things in that room more meaningful."

   So there is no card and no menu. There is a rented room: a corkboard over
   the desk you walk up to and read, a burner that buzzes on the bedspread,
   an envelope that slides in under the door, a TV left on the local news, a
   hard case on the table that IS the loadout, an open rail of clothes that
   IS the wardrobe, and a bed that is how the night passes. Every one of them
   is used through the only prompt the game has: a verb on the thing you are
   looking at (CBZ.hmVerbs, city/hitman_hands.js), and "looking closely" is
   CBZ.hmInspect leaning the camera in.

   PUBLIC API (the Hitman contract, section B):
     ensure() -> room | null   {name, lot, spawn:{x,z,heading}, door:{x,z},
                               board:{x,z}, center:{x,z}, floorY, number, inside(x,z)}
     board.set(items) / items() / reset() / defaults() / refresh()
     phone.ring({from, onAnswer}) / stop() / ringing()
     door.deliver(kind, {canvas | paint(ctx, canvas), verb, onPick}) / clear(kind) / waiting(kind)
     tv.news()   the set is on the news
     gunCase.open() / close() / isOpen()
     closet.open()
     sleep.now() / sleep.until(hour, done)
     on(event, cb)  events: enter leave answer pick change sleep
     onChange(cb)   (= on('change', cb))
     inRoom() -> bool
   CBZ.hitmanRoom() is the compat alias origins.js / campaign.js read.

   ------------------------------------------------------------------
   WHERE IT IS. One room of the city's motel (city/motel.js): third door
   along the back wing, its number on the door. The motel builds the room's
   outside (the walls, the roof, the walk, the door's casing, the cooler
   under the window, the lamp by the door) and every other room; this file
   builds what is inside his, hangs the door that opens and glazes the
   window that breaks. It was a hut of its own (foundation, four walls, a
   roof) dropped on the first clear patch by the door of the first house or
   tower in the city, which put it inside a tower's empty ground floor. A
   world with no motel has no room: ensure() returns null and the origin
   falls back to its own street spawn. It is never put inside a building.

   THE ROOM IN LOCAL METRES is the motel's unit (city/motel.js, U and LAY:
   the plan is drawn there). Origin = the middle of the unit's floor, y up,
   +Z the front (the door and the window, on the covered walk). The group is
   yawed by a multiple of 90 degrees, so every local rectangle maps to an
   EXACT world AABB, which is what CBZ.colliders needs.

     clear inside  x -2.15..2.15   z -3.80..3.80   ceiling 2.60
     the bathroom (tub, toilet) is the rear-left 2.4 x 2.1 m, its door in
     the dressing alcove (the vanity, the rail of clothes) at the rear right
     the bedroom is z -1.60..3.80: the desk and the corkboard on the
     bathroom wall, the bed's head on the left wall, the dresser and the TV
     on the right, the table and the hard case under the window

   COLLIDERS (y0 = floor, world AABB, all tagged _hmRoom): the four walls
   (the front split round the window and the door), the door leaf while it
   is shut, the two partitions round the bathroom (its doorway open), the
   bed, nightstands, desk, dresser, table, luggage rack, rail, tub, toilet
   and vanity. STEP_UP is 0.45, so the bed (0.62) blocks instead of being
   stepped on; the low ones are marked noStep.

   LIGHT. One PointLight, added at build (r128 recompiles every material in
   the scene when the light COUNT changes, so it is never added or removed at
   runtime). Everything else that glows (lamp shade, ceiling dome, TV, phone
   screen) is emissive or Basic. The motel's roof and walls cast shadows and
   the interior receives them, so the noon sun does not light the bedspread
   through the roof; daylight comes in as the blind stripes on the carpet,
   faded with CBZ.nightAmount.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.game) return;
  const g = CBZ.game;
  // the motel's kit: the unit plan, the materials, the batcher (city/motel.js loads first)
  const MK = CBZ.motelKit;
  if (!MK) return;

  /* ---------------- constants (the unit's, city/motel.js) ---------------- */
  const U = MK.U, LAY = MK.LAY;
  const HX = U.HX, HZ = U.HZ, IH = U.IH, WT = U.WT, PZ = U.PZ, PT = U.PT;
  const OX = U.OX, OZ = U.OZ;                       // outer shell half extents
  const DOOR = U.DOOR, WIN = U.WIN;
  const BED = LAY.BED, BOARD = LAY.BOARD, TABLE = LAY.TABLE, DRESSER = LAY.DRESSER, RAIL = LAY.RAIL, TV_Z = LAY.TV_Z;
  const SPAWN = LAY.SPAWN, LIGHT_AT = LAY.LIGHT, PHONE_AT = LAY.PHONE;
  const rng = MK.rng, cv = MK.cv, std = MK.std, mats = MK.mats, paperTex = MK.paperTex, aniso = MK.aniso;
  const boxGeo = MK.boxGeo, planeGeo = MK.planeGeo, roundBox = MK.roundBox, profile = MK.profile, rod = MK.rod, scaleUV = MK.scaleUV, Batch = MK.Batch;


  /* ---------------- small reads ------------------------------------------ */
  function arena() { return CBZ.city && CBZ.city.arena; }
  function P() { return CBZ.player || null; }
  function playing() { return g.mode === "city" && g.state === "playing"; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function now() { return (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000; }
  function night() { return CBZ.nightAmount == null ? 0 : clamp(CBZ.nightAmount, 0, 1); }
  function records() {
    try {
      const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
      if (!w) return null;
      w.records = w.records || {};
      w.records.hitman = w.records.hitman || { contracts: 0, completed: 0, failed: 0, highValue: 0, heat: 0, paid: 0 };
      return w.records.hitman;
    } catch (e) { return null; }
  }
  function paperKit() { return CBZ.hmPaper || null; }


  /* ================================================================
     STATE
     ================================================================ */
  let B = null;                                    // the built room
  let refusedRoot = null;
  const subs = { enter: [], leave: [], answer: [], pick: [], change: [], sleep: [] };
  function emit(ev, data) {
    const L = subs[ev]; if (!L) return;
    for (let i = 0; i < L.length; i++) { try { L[i](data); } catch (e) { if (window.console) console.error("[hmRoom] " + ev, e); } }
  }

  // local <-> world (yaw is a multiple of 90 degrees; see the header)
  function W(lx, ly, lz) {
    const c = B.cos, s = B.sin;
    return { x: B.ox + lx * c + lz * s, y: B.gy + (ly || 0), z: B.oz - lx * s + lz * c };
  }
  function L(wx, wz) {
    const dx = wx - B.ox, dz = wz - B.oz, c = B.cos, s = B.sin;
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  }
  function insideLocal(lx, lz, pad) { pad = pad || 0; return lx > -HX - pad && lx < HX + pad && lz > -HZ - pad && lz < HZ + pad; }

  /* ================================================================
     PLACEMENT — his room is one of the motel's. The motel is on its own
     block (city/motel.js; the city's generator gives it one), or on open
     ground beside a street where the city rolled no block for it. No
     motel, no room.
     ================================================================ */
  function motel() {
    let M = null;
    try { M = CBZ.cityMotel ? CBZ.cityMotel() : null; } catch (e) { M = null; }
    return M;
  }
  function motelLot() { const M = motel(); return M ? M.lot : null; }
  function place() {
    let M = motel();
    if (!M && CBZ.cityMotelEnsure) { try { M = CBZ.cityMotelEnsure(); } catch (e) { M = null; } }
    const bay = M && M.hit;
    if (!bay || !M.lot) return null;
    return { x: bay.x, z: bay.z, gy: bay.gy, nx: bay.nx, nz: bay.nz, lot: M.lot, label: bay.label };
  }

  /* ================================================================
     BUILD
     ================================================================ */
  function newMat(key, m) { B.mat[key] = m; B.ownMats.push(m); return m; }
  function mesh(geo, mat, parent, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false; m.receiveShadow = true;
    (parent || B.group).add(m);
    B.geos.push(geo);
    return m;
  }


  // the unit's own finishes, bathroom and furniture, with his things in it (city/motel.js)
  function buildShell(S) { MK.unitShell(S); MK.unitBath(S); }
  function buildFurniture(S) { MK.unitFurniture(S, { story: true }); }

  /* ---------------- dynamic pieces -------------------------------------- */
  function buildDoor() {
    const piv = new THREE.Group();
    piv.position.set(DOOR.x1, 0, HZ + WT / 2);
    const S = new Batch();
    MK.doorLeaf(S, { label: B.label });
    const made = S.finish(piv, B, null);
    for (let i = 0; i < made.length; i++) made[i].castShadow = true;
    B.group.add(piv);
    B.doorPivot = piv;
    B.doorOpen = 0; B.doorWant = 0;
  }
  function buildWindow() {
    const MM = mats();
    const w = WIN.x1 - WIN.x0, h = WIN.y1 - WIN.y0, cx = (WIN.x0 + WIN.x1) / 2, cy = (WIN.y0 + WIN.y1) / 2;
    if (CBZ.addBreakableGlass) {
      // addBreakableGlass rotates the local centre about the group origin.
      // The day/night tint belongs only to this room.
      const mat = MM.glass.clone(); B.ownMats.push(mat);
      const recs = CBZ.addBreakableGlass(B.group, {
        x: cx, y: cy, z: OZ - 0.04, w: w, h: h, d: 0.04,
        ox: B.ox, oy: B.gy, oz: B.oz, mat: mat,
        yaw: B.yaw || 0, solid: true, view: true, individual: true,
      });
      B.panes = recs;
      B.glass = (recs[0] && recs[0].mesh) || null;
    } else {
      B.glass = mesh(new THREE.PlaneGeometry(w, h), MM.glass.clone(), B.group, cx, cy, OZ - 0.04);
      B.ownMats.push(B.glass.material);
      B.glass.receiveShadow = false;
    }
    const bl = mesh(planeGeo(w + 0.08, h + 0.02), MM.blinds, B.group, cx, cy + 0.01, HZ - 0.04, 0, Math.PI, 0);
    bl.material.map.repeat.set(1 / 0.5, 1 / 0.4);   // 16 slats per 0.4 m: 2.5 cm mini-blinds
    // headrail
    mesh(boxGeo(w + 0.1, 0.04, 0.05), MM.baseboard, B.group, cx, WIN.y1 + 0.005, HZ - 0.04);
    // the sun through the slats, laid on the carpet and the table's front
    const st = mesh(new THREE.PlaneGeometry(w * 0.95, 1.7), MM.sunStripes.clone(), B.group, cx + 0.15, 0.024, HZ - 1.0, -Math.PI / 2, 0, 0.12);
    st.material.map = MM.sunStripes.map;
    st.material.polygonOffset = true; st.material.polygonOffsetFactor = -2; st.material.polygonOffsetUnits = -4;
    B.ownMats.push(st.material);
    st.renderOrder = 2;
    B.sunStripes = st;
  }
  function buildLight() {
    const L0 = new THREE.PointLight(0xffd9a8, 1.5, 9.5, 2);
    L0.position.set(LIGHT_AT.x, LIGHT_AT.y, LIGHT_AT.z);
    L0.castShadow = false;
    B.group.add(L0);
    B.light = L0;
    const m = B.lot && B.lot.building && B.lot.building.motelOf;
    if (m && m.hit) m.hit.light = L0;
  }

  /* ---------------- the guns in the foam --------------------------------
     The case holds THE game's guns: each is CBZ.buildActorWeapon (the model
     the player then carries, the NPCs carry, the gun store hangs and the
     inventory photographs), unmounted from the hand, at its real world size
     (weapons/weapon-scale.js) and laid on its right side. The cans the
     pistol and SMG are handed with ride beside them in their own cut-outs,
     the way a real case stores them, drawn by the same gunsmith part factory
     that bolts one on in hand (city/gunmods.js CBZ.gunModsPartModel).
     gunGroup stays for the case's other kit (binoculars, the vial). */
  function gunGroup(build) {
    const S = new Batch();
    build(S);
    const gg = new THREE.Group();
    S.finish(gg, B, null);
    gg.children.forEach(function (m) { m.castShadow = false; m.receiveShadow = true; });
    return gg;
  }
  // measure a group's visible meshes in its own space
  function footOf(gg, box) {
    gg.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(gg.matrixWorld).invert();
    box.makeEmpty();
    gg.traverse(function (o) {
      if (!o.isMesh || !o.geometry) return;
      for (let p = o; p && p !== gg; p = p.parent) if (p.visible === false) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
    });
    return box;
  }
  // a game gun lying on its right side, muzzle +x, centred on the group in
  // x/z with its lowest point on y = 0; `fitLen` caps its length, `magOut`
  // stores it with the magazine out (the SMG's mag would not fit the row)
  function caseGun(id, fitLen, magOut) {
    const gg = new THREE.Group(), side = new THREE.Group();
    gg.add(side);
    side.rotation.x = -Math.PI / 2;            // up -> toward the front, right side up
    let model = null;
    try { model = CBZ.buildActorWeapon ? CBZ.buildActorWeapon(id) : null; } catch (e) { model = null; }
    gg.userData.foot = [0.3, 0.1];
    if (!model) return gg;
    model.position.set(0, 0, 0);
    model.rotation.set(0, -Math.PI / 2, 0);    // muzzle -z -> +x
    let sc = (CBZ.weaponWorldScale && CBZ.weaponWorldScale(id)) || (1 / ((model.userData.anchors && model.userData.anchors.k) || 1.8));
    model.scale.setScalar(sc);
    if (magOut) model.traverse(function (o) { if (o.name === "part_mag") o.visible = false; });
    side.add(model);
    const box = new THREE.Box3();
    footOf(gg, box);
    const len = box.max.x - box.min.x;
    if (fitLen && len > fitLen) { sc *= fitLen / len; model.scale.setScalar(sc); footOf(gg, box); }
    side.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    model.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    gg.userData.foot = [box.max.x - box.min.x, box.max.z - box.min.z];
    return gg;
  }
  // a loose 9 mm can lying along x, centred, resting on y = 0
  function caseCan() {
    const g = new THREE.Group();
    const can = CBZ.gunModsPartModel ? CBZ.gunModsPartModel("suppressor", { nine: true }) : null;
    if (can) {
      can.rotation.y = -Math.PI / 2;           // its forward (-z) -> +x
      can.position.set(-0.063, 0.0167, 0);     // the can runs -0.020..0.146 m along its axis
      can.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
      g.add(can);
    }
    g.userData.foot = [0.168, 0.034];
    return g;
  }
  // the loadout: what the case holds, what taking it gives (the real weapon
  // API: weapons/weapon-data.js unlockWeapon + systems/fpsmode.js ammo +
  // city/gunmods.js g.cityGunMods), and where it sits in the foam (case
  // local: x along the case, z toward the hinge; the front, where you stand,
  // is -z).
  const LOADOUT = [
    { key: "rifle", id: "sniper", city: "Sniper", noun: "the rifle", ammo: 20, at: { x: 0.02, z: 0.19 } },
    { key: "shotgun", id: "shotgun", city: "Shotgun", noun: "the shotgun", ammo: 16, at: { x: 0.0, z: 0.02 } },
    { key: "pistol", id: "sidearm", city: "Pistol", noun: "the pistol", ammo: 34, mods: { muzzle: "suppressor" }, at: { x: -0.33, z: -0.2 } },
    { key: "smg", id: "smg", city: "SMG", noun: "the SMG", ammo: 90, mods: { muzzle: "suppressor" }, at: { x: 0.06, z: -0.2 } },
  ];
  const CASE = { w: 1.12, d: 0.7, base: 0.1, rim: 0.125, lid: 0.05, foam: 0.102 };

  function buildCase() {
    const MM = mats();
    const cg = new THREE.Group();
    cg.position.set(TABLE.x + 0.02, TABLE.top + 0.001, TABLE.z + 0.02);
    cg.rotation.y = 0.02;
    B.group.add(cg);
    B.caseGroup = cg;
    const S = new Batch();
    S.add(roundBox(CASE.w, CASE.base, CASE.d, 0.02), "caseShell", 0, CASE.base / 2, 0);
    // rim walls
    const rh = CASE.rim - CASE.base + 0.004, ry = CASE.base + rh / 2 - 0.004;
    S.add(boxGeo(CASE.w - 0.01, rh, 0.022), "caseShell", 0, ry, -CASE.d / 2 + 0.016);
    S.add(boxGeo(CASE.w - 0.01, rh, 0.022), "caseShell", 0, ry, CASE.d / 2 - 0.016);
    S.add(boxGeo(0.022, rh, CASE.d - 0.01), "caseShell", -CASE.w / 2 + 0.016, ry, 0);
    S.add(boxGeo(0.022, rh, CASE.d - 0.01), "caseShell", CASE.w / 2 - 0.016, ry, 0);
    S.add(scaleUV(new THREE.PlaneGeometry(CASE.w - 0.05, CASE.d - 0.05).rotateX(-Math.PI / 2), CASE.w, CASE.d), "foam", 0, CASE.foam, 0);
    // latches + handle on the front
    for (const lx of [-0.36, 0.36]) S.add(roundBox(0.07, 0.05, 0.02, 0.005), "caseTrim", lx, 0.1, -CASE.d / 2 - 0.006);
    S.add(roundBox(0.2, 0.025, 0.03, 0.01), "black", 0, 0.08, -CASE.d / 2 - 0.02);
    // hinge knuckles on the back
    for (const lx of [-0.4, 0, 0.4]) S.add(rod(-0.05, 0.05, 0.009, 0.009, 8), "caseTrim", lx, CASE.rim, CASE.d / 2 + 0.004);
    // THE GUNS, laid out in the foam from their MEASURED footprints: the
    // long gun along the hinge, the shotgun under it, the SMG (mag out) and
    // the pistol on the front row with their two cans and the binoculars.
    // Each loadout row's `at` is rewritten to where its gun actually lies,
    // so the verb hotspots (caseLocal(it.at)) follow the layout.
    const inner = CASE.w - 0.075, half = inner / 2;
    const guns = {
      rifle: caseGun("sniper", inner),
      shotgun: caseGun("shotgun", inner),
      smg: caseGun("smg", null, true),
      pistol: caseGun("sidearm"),
    };
    const cans = [caseCan(), caseCan()];
    const gap = 0.014;
    let zTop = CASE.d / 2 - 0.04;
    const placeAt = function (key, x, zMid) {
      const it = LOADOUT.find(function (r) { return r.key === key; });
      if (it) it.at = { x: x, z: zMid };
    };
    const fR = guns.rifle.userData.foot, fS = guns.shotgun.userData.foot, fM = guns.smg.userData.foot, fP = guns.pistol.userData.foot;
    placeAt("rifle", 0, zTop - fR[1] / 2); zTop -= fR[1] + gap;
    placeAt("shotgun", -half + fS[0] / 2, zTop - fS[1] / 2); zTop -= fS[1] + gap;
    const smgX = -half + fM[0] / 2;
    placeAt("smg", smgX, zTop - fM[1] / 2);
    const pX = smgX + fM[0] / 2 + 0.035 + fP[0] / 2;
    placeAt("pistol", pX, zTop - fP[1] / 2);
    const canX = smgX + fM[0] / 2 + 0.035 + 0.084;
    const canZ0 = zTop - fP[1] - 0.03;
    const binAt = { x: Math.min(half - 0.085, pX + fP[0] / 2 + 0.11), z: zTop - 0.075 };
    // foam cutouts (the recess each gun leaves when it is out)
    const cut = function (w, d, x, z) {
      S.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), "foamCut", x, CASE.foam + 0.005, z);
    };
    for (let i = 0; i < LOADOUT.length; i++) {
      const it = LOADOUT[i], f = guns[it.key].userData.foot;
      cut(f[0] + 0.03, f[1] + 0.02, it.at.x, it.at.z);
    }
    cut(0.19, 0.08, canX, canZ0 - 0.022);
    cut(0.17, 0.15, binAt.x, binAt.z);
    S.finish(cg, B, null);

    B.guns = {};
    for (let i = 0; i < LOADOUT.length; i++) {
      const it = LOADOUT[i], gg = guns[it.key];
      gg.position.set(it.at.x, CASE.foam + 0.002, it.at.z);
      cg.add(gg);
      B.guns[it.key] = gg;
    }
    cans.forEach(function (c, i) {
      c.position.set(canX, CASE.foam + 0.001, canZ0 - i * 0.044);
      cg.add(c);
    });
    // binoculars (always in the case)
    const bin = gunGroup(function (S2) {
      S2.add(rod(-0.06, 0.05, 0.024, 0.024, 16), "gunOlive", 0, 0, -0.031);
      S2.add(rod(-0.06, 0.05, 0.024, 0.024, 16), "gunOlive", 0, 0, 0.031);
      S2.add(rod(0.05, 0.07, 0.027, 0.027, 16), "black", 0, 0, -0.031);
      S2.add(rod(0.05, 0.07, 0.027, 0.027, 16), "black", 0, 0, 0.031);
      S2.add(rod(-0.08, -0.06, 0.018, 0.02, 12), "black", 0, 0, -0.031);
      S2.add(rod(-0.08, -0.06, 0.018, 0.02, 12), "black", 0, 0, 0.031);
      S2.add(boxGeo(0.07, 0.022, 0.03), "gunOlive", -0.01, 0, 0);
    });
    bin.position.set(binAt.x, CASE.foam + 0.02, binAt.z);
    bin.rotation.y = 0.1;
    cg.add(bin);

    // the lid on its hinge; the kit rides in the lid foam
    const lp = new THREE.Group();
    lp.position.set(0, CASE.rim, CASE.d / 2);
    cg.add(lp);
    const LS = new Batch();
    LS.add(roundBox(CASE.w, CASE.lid, CASE.d, 0.02), "caseShell", 0, CASE.lid / 2, -CASE.d / 2);
    LS.add(scaleUV(new THREE.PlaneGeometry(CASE.w - 0.05, CASE.d - 0.05).rotateX(Math.PI / 2), CASE.w, CASE.d), "foam", 0, -0.002, -CASE.d / 2);
    for (const lx of [-0.36, 0.36]) LS.add(roundBox(0.07, 0.03, 0.02, 0.005), "caseTrim", lx, 0.01, -CASE.d - 0.006);
    LS.finish(lp, B, null);
    B.lid = lp; B.lidOpen = 0; B.lidWant = 0;
    // vial (glass, a finger of something green) and the wrapped charge
    const vial = gunGroup(function (S2) {
      S2.add(rod(-0.04, 0.03, 0.011, 0.011, 12), "vialGlass");
      S2.add(rod(-0.037, 0.0, 0.0095, 0.0095, 12), "vialLiquid");
      S2.add(rod(0.03, 0.045, 0.012, 0.012, 12), "black");
    });
    vial.position.set(0.32, -0.018, -0.3);
    vial.rotation.set(Math.PI, 0.2, 0);
    lp.add(vial);
    const charge = gunGroup(function (S2) {
      S2.add(roundBox(0.14, 0.045, 0.08, 0.008), "kraft");
      S2.add(boxGeo(0.02, 0.048, 0.083), "tape", -0.035, 0, 0);
      S2.add(boxGeo(0.02, 0.048, 0.083), "tape", 0.035, 0, 0);
      S2.add(rod(-0.02, 0.06, 0.002, 0.002, 6), "wireRed", 0.07, 0.01, 0.01);
    });
    charge.position.set(0.12, -0.026, -0.32);
    charge.rotation.set(Math.PI, -0.1, 0);
    lp.add(charge);
    B.kit = { vial: vial, charge: charge, bin: bin };
    syncCase();
  }
  function kitCounts() {
    try { return (CBZ.agency && CBZ.agency.kit && CBZ.agency.kit()) || null; } catch (e) { return null; }
  }
  function carrying(id) { try { return !!(CBZ.hasWeapon && CBZ.hasWeapon(id)); } catch (e) { return false; } }
  function syncCase() {
    if (!B || !B.guns) return;
    for (let i = 0; i < LOADOUT.length; i++) {
      const it = LOADOUT[i];
      if (B.guns[it.key]) B.guns[it.key].visible = !carrying(it.id);
    }
    const k = kitCounts();
    if (B.kit) {
      B.kit.vial.visible = !!(k && k.vial > 0);
      B.kit.charge.visible = !!(k && k.charge > 0);
    }
  }

  /* ---------------- the phone on the bed ---------------------------------- */
  function buildPhone() {
    const pg = new THREE.Group();
    pg.position.set(PHONE_AT.x, BED.top + 0.021, PHONE_AT.z);
    pg.rotation.y = 0.5;
    B.group.add(pg);
    mesh(roundBox(0.07, 0.011, 0.145, 0.0045, 2), mats().black, pg, 0, 0, 0);
    // painted when it rings, stops, or the minute turns (core/clockface.js)
    const ph = B.phone = { g: pg, scr: null, ringing: false, from: "", onAnswer: null, t: 0, base: { x: PHONE_AT.x, z: PHONE_AT.z, ry: 0.5 } };
    const scr = ph.scr = CBZ.clock.screen(360, 740, function (cc) {
      const K = paperKit();
      if (K && K.phone) K.phone({ state: ph.ringing ? "ringing" : "idle", from: ph.from }, { canvas: cc.canvas });
      else { cc.fillStyle = "#050607"; cc.fillRect(0, 0, 360, 740); }
    }, { toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    scr.map.anisotropy = aniso();
    B.ownMats.push(scr);
    const sm = mesh(new THREE.PlaneGeometry(0.062, 0.128), scr, pg, 0, 0.0075, 0, -Math.PI / 2, 0, 0);
    sm.receiveShadow = false;
    phoneScreen();
  }
  function phoneScreen() {
    const ph = B.phone;
    ph.scr.stale(); ph.scr.color.setHex(ph.ringing ? 0xffffff : 0x3a3a3a);
  }
  // the buzz: a motor rattle synthesised on the game's own AudioContext
  // (systems/audio.js has no vibration sample), scaled by distance, and fed
  // into the game's sfx bus so the master (and every hush/duck) governs it
  function buzz(vol) {
    const ctx = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null;
    const bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : null;
    if (!ctx || !bus || ctx.state !== "running" || vol <= 0.002) return;
    try {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), gn = ctx.createGain(), am = ctx.createGain();
      o.type = "sawtooth"; o.frequency.value = 142;
      o2.type = "square"; o2.frequency.value = 31;
      am.gain.value = 0.5; o2.connect(am); am.connect(gn.gain);
      f.type = "lowpass"; f.frequency.value = 700; f.Q.value = 2;
      gn.gain.setValueAtTime(0.0001, t);
      gn.gain.linearRampToValueAtTime(vol, t + 0.03);
      gn.gain.setValueAtTime(vol, t + 0.36);
      gn.gain.linearRampToValueAtTime(0.0001, t + 0.4);
      o.connect(f); f.connect(gn); gn.connect(bus);
      o.start(t); o2.start(t); o.stop(t + 0.42); o2.stop(t + 0.42);
    } catch (e) {}
  }

  /* ---------------- the TV ---------------------------------------------------
     A set like every other (city/television.js): its own channel, switched over
     and off by whoever stands before it. What the Bureau does is in the news. */
  function buildTV() {
    const m = CBZ.tv ? CBZ.tv.screen(0.7, 0.394, { kind: "motel" }) : null; if (!m) return;
    m.position.set((DRESSER.x0 + DRESSER.x1) / 2 - 0.006, DRESSER.top + 0.34, TV_Z); m.rotation.y = -Math.PI / 2;   // proud of the bezel
    B.group.add(m); B.tv = { mesh: m };
  }
  // district names for the old clippings on the board (cityEcon's own names)
  const DKEYS = ["downtown", "projects", "waterfront", "uptown", "island"];
  function districtNames() {
    const E = CBZ.cityEcon, out = [];
    for (let i = 0; i < DKEYS.length; i++) {
      let n = null;
      try { n = E && E.districtName ? E.districtName(DKEYS[i]) : null; } catch (e) { n = null; }
      if (n && n !== "the city") out.push(n);
    }
    return out.length ? out : ["Downtown", "the Waterfront"];
  }
  // the morning paper leads with what the news is actually leading with
  function paperHeadline() {
    const N = CBZ.news;
    let h = null;
    try {
      const st = N ? N.stories() : [];
      if (st.length) h = st[st.length - 1].h;
      if (!h && N) { const a = N.ambient(); if (a.length) h = a[0].h; }
    } catch (e) { h = null; }
    return h || "City Edition";
  }
  /* ---------------- the rail of clothes -------------------------------------- */
  // only looks outfits.js can actually put on (CBZ.cityWearOutfit ids)
  const LOOKS = [
    { id: "suit", kind: "suit" },
    { id: "coveralls", kind: "coveralls" },
    { id: "mailman", kind: "jacket" },
    { id: "waiter", kind: "waiter" },
    { id: "denim_jacket", kind: "jacket" },
  ];
  function garment(rec, kind) {
    const MM = mats();
    const col = rec.colors || {};
    const torso = newMat("cloth_" + rec.id, std({ color: col.torso != null ? col.torso : 0x444444, roughness: 0.95 }));
    const legs = newMat("legs_" + rec.id, std({ color: col.legs != null ? col.legs : 0x333333, roughness: 0.95 }));
    const collar = newMat("collar_" + rec.id, std({ color: kind === "suit" || kind === "waiter" ? 0xe9e7e2 : (col.collar != null ? col.collar : 0x555555), roughness: 0.9 }));
    const gHang = new THREE.Group();                 // hook at y 0, garment faces +z
    const body = new THREE.Group();
    gHang.add(body);
    // hanger (always stays on the rail)
    mesh(new THREE.TorusGeometry(0.022, 0.0028, 5, 12, Math.PI * 1.3), MM.steel, gHang, 0, 0.0, 0, 0, Math.PI / 2, -0.3);
    mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.04, 5), MM.steel, gHang, 0, -0.035, 0);
    mesh(roundBox(0.42, 0.014, 0.012, 0.005), MM.oak, gHang, 0, -0.08, 0);
    mesh(boxGeo(0.23, 0.012, 0.01), MM.oak, gHang, -0.1, -0.066, 0, 0, 0, 0.16);
    mesh(boxGeo(0.23, 0.012, 0.01), MM.oak, gHang, 0.1, -0.066, 0, 0, 0, -0.16);
    // the cloth
    const top = [[-0.07, -0.062], [-0.2, -0.085], [-0.245, -0.14], [-0.265, -0.64], [-0.212, -0.655], [-0.194, -0.3], [-0.19, -0.74]];
    let pts;
    if (kind === "coveralls") {
      pts = top.concat([[-0.18, -1.33], [-0.035, -1.33], [0, -0.86], [0.035, -1.33], [0.18, -1.33]]);
    } else pts = top.slice();
    const mir = [];
    for (let i = top.length - 1; i >= 0; i--) mir.push([-top[i][0], top[i][1]]);
    pts = pts.concat(mir);
    pts.push([0, -0.12]);
    mesh(profile(pts, 0.05, 0.012), torso, body, 0, 0, 0);
    if (kind === "suit" || kind === "waiter") {
      // shirt front and (for the suit) a tie in the V
      mesh(profile([[-0.068, -0.066], [0.068, -0.066], [0, -0.34]], 0.01, 0), collar, body, 0, 0, 0.03);
      if (kind === "suit") mesh(profile([[-0.012, -0.08], [0.012, -0.08], [0.02, -0.3], [0, -0.33], [-0.02, -0.3]], 0.008, 0), MM.wireRed, body, 0, 0, 0.037);
      mesh(profile([[-0.3, 0], [0.3, 0], [0.28, -0.7], [-0.28, -0.7]], 0.025, 0.005), legs, body, 0, -0.6, -0.03);   // trousers behind
    } else {
      mesh(profile([[-0.075, -0.055], [0.075, -0.055], [0.05, -0.11], [-0.05, -0.11]], 0.012, 0.003), collar, body, 0, 0, 0.03);
    }
    if (kind === "jacket") {
      mesh(boxGeo(0.006, 0.6, 0.004), MM.black, body, 0, -0.42, 0.033);   // the zip / button line
    }
    return { g: gHang, body: body };
  }
  function buildCloset() {
    B.looks = [];
    let cat = null;
    try { cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null; } catch (e) { cat = null; }
    if (!cat || !CBZ.cityWearOutfit) return;
    const avail = LOOKS.filter(function (L0) { return !!cat[L0.id]; });
    const n = avail.length; if (!n) return;
    const span = RAIL.z1 - RAIL.z0 - 0.26;
    for (let i = 0; i < n; i++) {
      const L0 = avail[i];
      const gm = garment(cat[L0.id], L0.kind);
      const z = RAIL.z0 + 0.13 + (n === 1 ? span / 2 : span * i / (n - 1));
      gm.g.position.set(RAIL.x, RAIL.y + 0.012, z);
      gm.g.rotation.y = (i % 2 ? 0.05 : -0.04);
      B.group.add(gm.g);
      B.looks.push({ id: L0.id, name: cat[L0.id].name, g: gm.g, body: gm.body, z: z, pull: 0, want: 0 });
    }
    syncCloset();
  }
  function wornId() { return g.cityOutfitId || (g.cityWornOutfit && g.cityWornOutfit.id) || null; }
  function syncCloset() {
    if (!B || !B.looks) return;
    const w = wornId();
    for (let i = 0; i < B.looks.length; i++) B.looks[i].body.visible = B.looks[i].id !== w;
  }

  /* ---------------- the board ------------------------------------------------ */
  function buildBoard() {
    const bg = new THREE.Group();
    bg.position.set(BOARD.x, BOARD.y, PZ + 0.03);
    B.group.add(bg);
    B.board = { g: bg, items: [], nodes: [], custom: null, refreshT: 0 };
    boardDraw(null);
  }
  function clearBoardNodes() {
    const bd = B.board;
    for (let i = 0; i < bd.nodes.length; i++) {
      const n = bd.nodes[i];
      if (n.parent) n.parent.remove(n);
      if (n.geometry) n.geometry.dispose();
      if (n.material && !n.material._shared) { if (n.material.map && !n.material.map._shared) n.material.map.dispose(); n.material.dispose(); }
    }
    bd.nodes.length = 0;
  }
  function fallbackPaper(w, h, tone, lines) {
    const c = cv(w, h), cc = c.getContext("2d");
    cc.fillStyle = tone || "#ece6d6"; cc.fillRect(0, 0, w, h);
    cc.fillStyle = "#222"; cc.font = Math.round(h / 12) + "px serif";
    (lines || []).forEach(function (t, i) { cc.fillText(String(t).slice(0, 30), w * 0.06, h * 0.14 + i * h / 9); });
    return c;
  }
  /* A SHEET ON THE CORK IS DRAWN WHEN SOMEBODY SEES IT. His board hung in a closed room across the country with five
     papers on it, six megabytes of them (24 Dec 2026). it.canvas draws it for whoever takes it in his hand; the cork's own
     picture (sheetTex) paints itself when it is first drawn. */
  function sheet(o, cw, ch, make) {
    let held = null; o.cw = cw; o.ch = ch; o.make = make;
    Object.defineProperty(o, "canvas", { enumerable: true, configurable: true, get: function () { return held || (held = make()); }, set: function (v) { held = v; o.make = null; } });
    return o;
  }
  function sheetTex(it) {
    if (!it.make || !CBZ.lazyCanvasTexture) return paperTex(it.canvas);
    const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone"), sc = phone ? Math.min(1, 512 / Math.max(it.cw, it.ch)) : 1, w = Math.max(1, Math.round(it.cw * sc)), h = Math.max(1, Math.round(it.ch * sc));
    const t = CBZ.lazyCanvasTexture(w, h, function (cc) { const c = it.make ? it.make() : it.canvas; cc.drawImage(c, 0, 0, c.width, c.height, 0, 0, w, h); if (it.make) c.width = c.height = 1; }, { name: "hm-sheet", read: sc < 1 ? null : "board" });      // (as large on the card as paperTex has it)
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso(); t.minFilter = THREE.LinearMipmapLinearFilter || t.minFilter; return t;
  }
  function defaults() {
    const K = paperKit();
    const R0 = records() || { completed: 0, paid: 0 };
    const out = [];
    const me = B ? W(0, 0, 0) : { x: 0, z: 0 };
    const redraw = { onRedraw: function () { refreshBoard(); } };
    const dn = districtNames();
    // a street map clipping, the room circled
    const drawn = function (kind, spec, opts, cw, ch, tone, lines) { return function () { let c = null; try { c = K && K[kind] ? K[kind](spec, opts) : null; } catch (e) { c = null; } return c || fallbackPaper(cw, ch, tone, lines); }; };
    out.push(sheet({ id: "map", w: 0.42, h: 0.42, x: -0.6, y: 0.1, rot: -0.03, links: ["old1"], pin: "red" }, 512, 512, drawn("map", { places: [{ x: me.x, z: me.z, label: "here" }], center: { x: me.x, z: me.z }, radius: 260, title: "" }, redraw, 512, 512, "#ebe3cd", ["street map"])));
    // two old clippings, the kind of thing a man in this line keeps
    const done = R0.completed | 0;
    const c1 = done > 0
      ? { headline: "Man found dead in " + dn[done % dn.length], body: "Police said the man was found shortly before dawn. No arrests have been made and detectives have asked anyone who was in the area overnight to come forward. A neighbour said she heard nothing." }
      : { headline: "Still no arrest in dockside killing", body: "Eight months after the body of a shipping clerk was found beside the container yard, detectives say they have no suspect. The family has offered a reward for information. The case remains open." };
    const c2 = { headline: "Businessman's death ruled an accident", body: "The coroner found no evidence of foul play in the death of the property developer, who fell from the balcony of his apartment in March. His former partner declined to comment." };
    out.push(sheet({ id: "old1", w: 0.26, h: 0.347, x: 0.05, y: 0.16, rot: 0.035, links: [], pin: "white" }, 480, 640, drawn("clipping", c1, redraw, 480, 640, "#e5dfcf", [c1.headline])));
    out.push(sheet({ id: "old2", w: 0.24, h: 0.32, x: 0.5, y: 0.2, rot: -0.05, links: [], pin: "white" }, 480, 640, drawn("clipping", c2, redraw, 480, 640, "#e5dfcf", [c2.headline])));
    // his own index cards, in his own hand
    const paid = R0.paid | 0;
    const tally = ["Settled " + done, paid > 0 ? "$" + paid.toLocaleString() + " in" : "Nothing owed", "Rent paid to Friday"];
    const bits = ["Burner stays on", "No calls from the room", "Ice is by the laundry"];
    out.push(sheet({ id: "tally", w: 0.2, h: 0.13, x: 0.08, y: -0.33, rot: -0.02, links: [], pin: "red" }, 400, 260, drawn("note", { lines: tally, hand: true, tone: "index" }, null, 400, 260, "#f1ede0", tally)));
    out.push(sheet({ id: "rules", w: 0.19, h: 0.124, x: 0.52, y: -0.3, rot: 0.06, links: [], pin: "white" }, 400, 260, drawn("note", { lines: bits, hand: true, tone: "yellow" }, null, 400, 260, "#f0dc7a", bits)));
    return out;
  }
  function boardDraw(items) {
    const bd = B.board; if (!bd) return;
    clearBoardNodes();
    const MM = mats();
    const list = (items && items.length ? items : defaults()).filter(function (it) { return it && (it.make || it.canvas); });
    bd.items = list;
    const pinAt = {};
    const pinGeo = new THREE.CylinderGeometry(0.0065, 0.0075, 0.009, 12);
    const needleGeo = new THREE.CylinderGeometry(0.0007, 0.0007, 0.025, 4);   // stays inside the 3 cm cork
    let top = 0;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const cw = it.make ? it.cw : it.canvas.width || 1, ch = it.make ? it.ch : it.canvas.height || 1;
      const w = it.w || (it.h ? it.h * cw / ch : 0.25), h = it.h || w * ch / cw;
      it.w = w; it.h = h;
      // FLUSH to the cork: the group's origin IS the cork face (buildBoard),
      // so a sheet sits 1.5 mm proud of it and each later sheet 1.2 mm over
      // the last: enough depth separation not to z-fight at reading range,
      // too little to see as a gap. (It was 25 mm + 4 mm/sheet: every paper
      // floated a thumb's width off the board.)
      const z = 0.0015 + 0.0012 * i;
      top = z;
      const tex = sheetTex(it);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -(i + 1), polygonOffsetUnits: -2 });
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      pm.position.set(it.x || 0, it.y || 0, z);
      pm.rotation.z = it.rot || 0;
      pm.receiveShadow = true;
      bd.g.add(pm); bd.nodes.push(pm);
      it._mesh = pm; it._tex = tex;
      // the pin, top centre, through the paper into the cork
      const r = it.rot || 0, off = h / 2 - Math.min(0.02, h * 0.1);
      const px = (it.x || 0) - Math.sin(r) * off, py = (it.y || 0) + Math.cos(r) * off;
      pinAt[it.id] = { x: px, y: py, z: z + 0.006 };
      const head = new THREE.Mesh(pinGeo.clone(), it.pin === "white" ? MM.pinWhite : MM.pinRed);
      head.rotation.x = Math.PI / 2;
      head.position.set(px, py, z + 0.0046);             // 9 mm head, its underside on the sheet
      bd.g.add(head); bd.nodes.push(head);
      const nd = new THREE.Mesh(needleGeo.clone(), MM.steel);
      nd.rotation.x = Math.PI / 2;
      nd.position.set(px, py, z - 0.012);                 // head underside down into the cork
      bd.g.add(nd); bd.nodes.push(nd);
    }
    pinGeo.dispose(); needleGeo.dispose();
    // red string between linked pins, above the top paper
    const sz = top + 0.003;                                // at the pin heads, just over the top sheet
    for (let i = 0; i < list.length; i++) {
      const it = list[i], a = pinAt[it.id];
      const links = it.links || [];
      for (let j = 0; j < links.length; j++) {
        const b = pinAt[links[j]]; if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        if (len < 0.01) continue;
        const s = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.0032), MM.string);
        s.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, sz);
        s.rotation.z = Math.atan2(dy, dx);
        bd.g.add(s); bd.nodes.push(s);
      }
    }
    bd.refreshT = 6;
  }
  function refreshBoard() {
    const bd = B && B.board; if (!bd) return;
    for (let i = 0; i < bd.items.length; i++) if (bd.items[i]._tex) { const t = bd.items[i]._tex; if (t._cbzRelease) t._cbzRelease(); t.needsUpdate = true; }
  }
  // reading order: top row first, left to right (rows banded at 0.18 m)
  function readingOrder(list) {
    return list.slice().sort(function (a, b) {
      const ra = Math.round(-(a.y || 0) / 0.18), rb = Math.round(-(b.y || 0) / 0.18);
      return ra !== rb ? ra - rb : (a.x || 0) - (b.x || 0);
    });
  }

  /* ---------------- deliveries under the door ------------------------------ */
  function deliverMesh(kind, canvas, paint) {
    const K = paperKit();
    let c = canvas;
    /* THE MORNING PAPER IS PRINTED WHEN SOMEBODY LOOKS AT IT: a 1400 x 1900
       front page (10 MB of canvas) under the door of a room the player may
       never open. The texture paints it the first frame it is drawn and gives
       the canvas back after the upload (core/texfree.js); reading it (the
       pick-up) paints it again. */
    if (!c && kind === "paper" && K && K.newspaper && CBZ.lazyCanvasTexture) {
      const issue = { masthead: "The Morning Ledger", headline: paperHeadline() };
      const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
      const pw = phone ? 512 : 1400, ph = phone ? 695 : 1900;
      const paintFn = paint || function (ctx, lc) { K.newspaper(issue, { canvas: lc }); };
      const scaledPaint = phone
        ? function (ctx) {
            const tmp = cv(1400, 1900);
            try { paintFn(tmp.getContext("2d"), tmp); } catch (e) {}
            if (tmp.width && tmp.height) ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, 0, 0, pw, ph);
            tmp.width = 1; tmp.height = 1;
          }
        : paintFn;
      // (a caller's own issue comes as a painter: city/agency.js's daily paper)
      const ltex = CBZ.lazyCanvasTexture(pw, ph, scaledPaint, { name: "hm-paper" });
      if (THREE.SRGBColorSpace != null) ltex.colorSpace = THREE.SRGBColorSpace;
      ltex.anisotropy = aniso();
      ltex.minFilter = THREE.LinearMipmapLinearFilter || ltex.minFilter;
      const grp = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ map: ltex, roughness: 0.95 });
      B.ownMats.push(mat);
      B.ownTex.push(ltex);
      mesh(boxGeo(0.3, 0.012, 0.4), mats().newsprint, grp, 0, 0.006, 0);
      mesh(new THREE.PlaneGeometry(0.29, 0.39), mat, grp, 0, 0.0125, 0, -Math.PI / 2, 0, 0);
      grp.traverse(function (o) { o.receiveShadow = true; o.castShadow = false; });
      const out = { g: grp };
      Object.defineProperty(out, "canvas", { enumerable: true, get: function () { return ltex.image; } });
      return out;
    }
    if (!c) {
      try { c = kind === "paper" ? (K && K.newspaper ? K.newspaper({ masthead: "The Morning Ledger", headline: paperHeadline() }) : null) : (K && K.envelope ? K.envelope({ text: "", sealed: true }) : null); } catch (e) { c = null; }
      if (!c) c = fallbackPaper(kind === "paper" ? 280 : 256, kind === "paper" ? 380 : 160, kind === "paper" ? "#e0dccf" : "#e8dcc0", []);
    }
    const grp = new THREE.Group();
    const tex = paperTex(c, true);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    B.ownMats.push(mat);
    B.ownTex.push(tex);
    if (kind === "paper") {
      // folded in half: a newsprint slab, the top half of the front page up
      mesh(boxGeo(0.3, 0.012, 0.4), mats().newsprint, grp, 0, 0.006, 0);
      mesh(new THREE.PlaneGeometry(0.29, 0.39), mat, grp, 0, 0.016, 0, -Math.PI / 2, 0, 0);
    } else {
      mesh(boxGeo(0.22, 0.004, 0.1375), mats().newsprint, grp, 0, 0.002, 0);
      mesh(new THREE.PlaneGeometry(0.22, 0.1375), mat, grp, 0, 0.008, 0, -Math.PI / 2, 0, 0);
    }
    grp.traverse(function (o) { o.receiveShadow = true; o.castShadow = false; });
    return { g: grp, canvas: c };
  }

  /* ================================================================
     ENSURE (build once per arena root)
     ================================================================ */
  function disposeBuilt() {
    if (!B) return;
    if (CBZ.losWallsDrop) CBZ.losWallsDrop(B);
    if (CBZ.cityGlassRelease) CBZ.cityGlassRelease(B.panes);
    const cols = CBZ.colliders;
    if (cols) for (let i = cols.length - 1; i >= 0; i--) if (cols[i] && cols[i]._hmRoom) cols.splice(i, 1);
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    if (B.group && B.group.parent) B.group.parent.remove(B.group);
    if (B.board) clearBoardNodes();
    for (let i = 0; i < B.geos.length; i++) { try { B.geos[i].dispose(); } catch (e) {} }
    for (let i = 0; i < B.ownMats.length; i++) { try { B.ownMats[i].dispose(); } catch (e) {} }
    for (let i = 0; i < B.ownTex.length; i++) { try { B.ownTex[i].dispose(); } catch (e) {} }
    if (B.phone) B.phone.scr.map.dispose();
    B = null;
    if (CBZ.cityMotelRoom) { try { CBZ.cityMotelRoom(false); } catch (e) {} }
  }
  function solid(lx0, lz0, lx1, lz1, y0, y1, tag) {
    const a = W(lx0, 0, lz0), b = W(lx1, 0, lz1);
    const c = {
      minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z),
      y0: B.gy + y0, y1: B.gy + y1, ref: B.group, _hmRoom: true, _hmTag: tag || "",
    };
    (CBZ.colliders = CBZ.colliders || []).push(c);
    return c;
  }
  function buildColliders() {
    const BX = U.BX, AX = U.AX, BD = U.BDOOR, top = IH + 0.25;
    solid(-OX, -OZ, OX, -HZ, -0.4, top, "wall");
    solid(-OX, -OZ, -HX, OZ, -0.4, top, "wall");
    solid(HX, -OZ, OX, OZ, -0.4, top, "wall");
    // Front wall split cleanly around the breakable window opening WIN
    solid(-OX, HZ, WIN.x0, OZ, -0.4, top, "wall");
    solid(WIN.x0, HZ, WIN.x1, OZ, -0.4, WIN.y0, "wall");
    solid(WIN.x0, HZ, WIN.x1, OZ, WIN.y1, top, "wall");
    solid(WIN.x1, HZ, DOOR.x0, OZ, -0.4, top, "wall");
    solid(DOOR.x1, HZ, OX, OZ, -0.4, top, "wall");
    solid(DOOR.x0, HZ, DOOR.x1, OZ, DOOR.h, top, "lintel");
    B.doorCol = solid(DOOR.x0, HZ - 0.05, DOOR.x1, OZ, -0.4, DOOR.h, "door");
    // the bathroom's two partitions, its doorway open
    solid(-HX, PZ - PT, AX, PZ, 0, IH, "wall");
    solid(BX, -HZ, AX, BD.z0, 0, IH, "wall");
    solid(BX, BD.z1, AX, PZ - PT, 0, IH, "wall");
    solid(BX, BD.z0, AX, BD.z1, BD.h, IH, "lintel");
    // furniture
    solid(BED.x0, BED.z0, BED.x1, BED.z1, 0, 0.62, "bed");
    for (const s of [LAY.STAND_A, LAY.STAND_B]) solid(s.x - 0.23, s.z - 0.22, s.x + 0.23, s.z + 0.22, 0, 0.6, "stand");
    solid(LAY.DESK.x - LAY.DESK.w / 2, PZ, LAY.DESK.x + LAY.DESK.w / 2, PZ + LAY.DESK.d, 0, 0.76, "desk");
    solid(DRESSER.x0, DRESSER.z0, DRESSER.x1, DRESSER.z1, 0, DRESSER.top, "dresser");
    solid(TABLE.x - TABLE.w / 2, TABLE.z - TABLE.d / 2, TABLE.x + TABLE.w / 2, TABLE.z + TABLE.d / 2, 0, TABLE.top + 0.18, "table");
    solid(RAIL.x0, RAIL.z0, RAIL.x1, RAIL.z1, 0, 2.1, "rail");
    solid(LAY.RACK.x0, LAY.RACK.z0, LAY.RACK.x1, LAY.RACK.z1, 0, LAY.RACK.top + 0.26, "rack").noStep = true;
    solid(LAY.TUB.x0, LAY.TUB.z0, LAY.TUB.x1, LAY.TUB.z1, 0, LAY.TUB.h, "tub").noStep = true;
    solid(LAY.TOILET.x - 0.23, -HZ, LAY.TOILET.x + 0.23, LAY.TOILET.z + 0.34, 0, 0.8, "toilet").noStep = true;
    solid(LAY.VANITY.x0, LAY.VANITY.z0, LAY.VANITY.x1, LAY.VANITY.z1, 0, LAY.VANITY.top, "vanity");
    if (CBZ.losWalls) CBZ.losWalls(B, (CBZ.colliders || []).filter(function (c) { return c && c._hmRoom && c._hmTag === "wall"; }));        // (a look and a round stop at them too)
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
  }
  function setDoorCollider(closed) {
    const cols = CBZ.colliders || [];
    const i = cols.indexOf(B.doorCol);
    if (closed && i < 0) cols.push(B.doorCol);
    else if (!closed && i >= 0) cols.splice(i, 1);
    else return;
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
  }

  const MOBILE_BUILD_R = 45;
  function nearMotel(ox, gy, oz) {
    const pl = P();
    if (!pl || !pl.pos) return false;
    const dx = pl.pos.x - ox, dz = pl.pos.z - oz, dy = Math.abs((pl.pos.y || 0) - (gy || 0));
    return (dx * dx + dz * dz) <= (MOBILE_BUILD_R * MOBILE_BUILD_R) && dy <= 25;
  }
  function isHitmanOrigin() {
    return !!(g && (g.cityOrigin === "hitman" || (g.cityWorld && g.cityWorld.origin === "hitman")));
  }
  function ensureAnchor() {
    const A = arena();
    if (!A || !A.root || !A.lots || !A.lots.length) return B ? B.room : null;
    if (B && B.root === A.root) return B.room;
    if (refusedRoot === A.root) return null;
    if (B) disposeBuilt();
    const at = place();
    if (!at) { refusedRoot = A.root; return null; }
    const yaw = Math.atan2(at.nx, at.nz);                // local +Z -> the street
    B = {
      root: A.root, lot: at.lot, ox: at.x, oz: at.z, gy: at.gy, yaw: yaw, label: at.label || "",
      cos: Math.round(Math.cos(yaw)), sin: Math.round(Math.sin(yaw)),
      geos: [], ownMats: [], ownTex: [], mat: {},
      inside: false, deliveries: {}, sleeping: false,
      built3D: false,
      pending: { boardCustom: undefined, deliveries: {}, phoneRing: null },
    };
    const sp = W(SPAWN.x, 0, SPAWN.z), bc = W(BOARD.x, BOARD.y, PZ), bs = W(BOARD.x, 0, PZ + 0.75);
    const heading = Math.atan2(-(bc.x - sp.x), -(bc.z - sp.z));   // forward = (-sin, -cos) * yaw
    const dr = W((DOOR.x0 + DOOR.x1) / 2, 0, OZ + 0.8), ce = W(0, 0, 0);
    B.room = {
      name: "The motel room",
      lot: at.lot, number: at.label || "", floorY: at.gy,
      // `heading` is a CAMERA yaw (systems/camera.js: forward = (-sin yaw,
      // -cos yaw)), so cam.yaw = spawn.heading wakes you facing the corkboard.
      spawn: { x: sp.x, z: sp.z, heading: heading },
      door: { x: dr.x, z: dr.z },
      board: { x: bs.x, z: bs.z },
      center: { x: ce.x, z: ce.z },
      inside: function (x, z) { if (!B || !B.built3D) return false; const l = L(x, z); return insideLocal(l.x, l.z); },
    };
    return B.room;
  }
  function isMotelDown(lot, b) {
    const bb = b || (lot && lot.building) || null;
    const g0 = bb && bb.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, bb)) return true;
      if (rb && rb !== bb && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (bb && (bb._tornDown || bb.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  // (`soon`: he comes near the motel, nobody is in it: a piece between the steps. Whoever needs it now has the rest of it now)
  function ensure3D(soon) {
    if (!ensureAnchor() || !B) return null;
    if (B.built3D) return B.room;
    if (B.making && !B.making.done) { if (soon) return B.room; B.making.finish(); return B.built3D ? B.room : null; }
    const b = B, it = roomSteps(); if (soon && CBZ.inPieces) { b.making = CBZ.inPieces((function* () { for (;;) { if (B !== b || it.next().done) return; yield; } })(), { name: "a motel room" }); return b.room; }
    let r; while (!(r = it.next()).done) {} return r.value;
  }
  function* roomSteps() {
    if (isMotelDown(B.lot, B.lot && B.lot.building)) return null;
    const A = arena();
    if (!A || A.root !== B.root) return null;
    const group = new THREE.Group();
    group.position.set(B.ox, B.gy, B.oz);
    group.rotation.y = B.yaw;
    group.userData.transient = false;
    group.name = "hmRoom";
    B.group = group;
    try {
      const S = new Batch();
      buildShell(S); yield;
      buildFurniture(S); yield;
      S.finish(group, B, { frozen: true }); yield;
      buildDoor(); buildWindow(); buildLight(); yield;
      buildCase(); buildPhone(); yield; buildTV(); buildCloset(); yield; buildBoard(); yield;
    } catch (e) {
      if (window.console) console.error("[hmRoom] build failed", e);
      A.root.add(group); disposeBuilt(); refusedRoot = A.root; return null;
    }
    B.built3D = true;
    A.root.add(group);
    // the motel takes its stand-in (the shut door, the drawn curtains) out of the bay
    if (CBZ.cityMotelRoom) { try { CBZ.cityMotelRoom(true); } catch (e) {} }
    buildColliders();
    regVerbs();
    // Replay any queued board / delivery / phone / TV calls received while deferred
    const pend = B.pending;
    B.pending = null;
    if (pend) {
      if (pend.boardCustom !== undefined && B.board) {
        B.board.custom = pend.boardCustom;
        boardDraw(B.board.custom);
      }
      if (pend.phoneRing) ring(pend.phoneRing);
      if (pend.tvNews && B.tv) CBZ.tv.tune(B.tv.mesh, "news");
      for (const k in pend.deliveries) {
        if (pend.deliveries[k]) deliver(k, pend.deliveries[k]);
      }
    }
    return B.room;
  }
  function ensure(opts) {
    const rm = ensureAnchor();
    if (!rm || !B) return null;
    if (B.built3D) return rm;
    if (!CBZ.isMobileDevice || (opts && opts.force) || isHitmanOrigin()) return ensure3D();
    // (near: it is being made; whoever asks may leave his paper at the door meanwhile, B.pending)
    if (nearMotel(B.ox, B.gy, B.oz)) ensure3D(true);
    return rm;
  }

  /* ================================================================
     INSPECT HELPERS
     ================================================================ */
  function inspect(o) {
    const I = CBZ.hmInspect;
    if (!I || !I.enter) return false;
    if (I.active && I.active()) return false;
    try { return !!I.enter(o); } catch (e) { if (window.console) console.error("[hmRoom] inspect", e); return false; }
  }
  function camFov() { const c = CBZ.camera; return c && c.fov ? c.fov : 62; }
  function camAspect() { const c = CBZ.camera; return c && c.aspect ? c.aspect : 1.6; }
  // camera distance that fits a w x h sheet in view with a small margin
  function fitDist(w, h) {
    const t = Math.tan((camFov() * Math.PI / 180) / 2);
    return Math.max(0.2, Math.max((h / 2) / t, (w / 2) / (t * camAspect())) * 1.12);
  }

  function lookBoard() {
    if (!B || !B.board) return;
    const list = readingOrder(B.board.items);
    if (!list.length) return;
    // first the whole board, the way you see it when you walk up; then each paper
    const dAll = fitDist(BOARD.w + 0.2, BOARD.h + 0.15);
    const stops = [{ pos: W(BOARD.x, BOARD.y, PZ + 0.06 + dAll), look: W(BOARD.x, BOARD.y, PZ + 0.06), id: "board" }];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const lx = BOARD.x + (it.x || 0), ly = BOARD.y + (it.y || 0), lz = PZ + 0.03 + 0.03;
      const d = fitDist(it.w, it.h);
      stops.push({ pos: W(lx, ly, lz + d), look: W(lx, ly, lz), id: it.id });
    }
    inspect({ stops: stops, index: 0 });
  }

  /* ---------------- the case --------------------------------------------- */
  function caseLocal(x, y, z) {
    // case-group local -> room local (the case group is only nudged, ignore its tiny yaw)
    return { x: TABLE.x + 0.02 + x, y: TABLE.top + 0.001 + y, z: TABLE.z + 0.02 + z };
  }
  function giveGun(it) {
    const id = it.id;
    try {
      if (CBZ.unlockWeapon) { g.cityMeleeWeapon = null; CBZ.unlockWeapon(id, { select: true }); }
      else if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(it.city);
    } catch (e) {}
    // rounds come with the gun once per world (a put-back gun is not a refill)
    const R0 = records();
    if (R0) {
      R0.caseAmmo = R0.caseAmmo || {};
      if (!R0.caseAmmo[id] && CBZ.fpsAddAmmo) { try { CBZ.fpsAddAmmo(it.ammo, id); } catch (e) {} R0.caseAmmo[id] = 1; }
    }
    if (it.mods) {
      g.cityGunMods = g.cityGunMods || {};
      const cur = g.cityGunMods[id] || { scope: null, mag: null, muzzle: null, under: null };
      for (const k in it.mods) cur[k] = it.mods[k];
      g.cityGunMods[id] = cur;
      if (CBZ.gunModsDressAll) { try { CBZ.gunModsDressAll(); } catch (e) {} }
    }
    if (CBZ.cityHudDirty) { try { CBZ.cityHudDirty(); } catch (e) {} }
    if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("rack"); } catch (e) {} }
  }
  function returnGun(it) {
    try { if (CBZ.lockWeapon) CBZ.lockWeapon(it.id); } catch (e) {}
    if (CBZ.cityHudDirty) { try { CBZ.cityHudDirty(); } catch (e) {} }
    if (CBZ.sfx) { try { CBZ.sfx("equip"); } catch (e) {} }
  }
  function openCase() {
    if (!B || !B.lid) return;
    B.lidWant = 1;
    if (CBZ.sfx) { try { CBZ.sfx("switch"); } catch (e) {} }
    syncCase();
    const I = CBZ.hmInspect;
    if (!I || !I.enter) {
      // no hands module: the case still works, in one press it hands over
      // whatever is not already on you
      for (let i = 0; i < LOADOUT.length; i++) if (!carrying(LOADOUT[i].id)) giveGun(LOADOUT[i]);
      syncCase();
      return;
    }
    const cx = caseLocal(0, CASE.foam, 0);
    const stops = [{ pos: W(cx.x, cx.y + 0.72, cx.z - 0.42), look: W(cx.x, cx.y, cx.z + 0.04), id: "case" }];
    for (let i = 0; i < LOADOUT.length; i++) {
      const it = LOADOUT[i];
      const p = caseLocal(it.at.x, CASE.foam, it.at.z);
      const span = it.key === "rifle" || it.key === "shotgun" ? 1.0 : 0.46;
      const d = fitDist(span, span * 0.5);
      stops.push({ pos: W(p.x, p.y + d * 0.86, p.z - d * 0.5), look: W(p.x, p.y, p.z), id: it.key });
    }
    setTimeout(function () {
      if (!B) return;
      const ok = inspect({
        stops: stops, index: 0,
        onExit: function () { if (B) B.lidWant = 0; },
        verbs: [{
          key: "E",
          /* THE CASE OPENS ON THE WHOLE CASE, and that view used to have no
             verb at all: E there (the obvious press) shut the case, and on a
             phone there was no button. Only a player who knew to step to a
             gun with A/D or a swipe could take one ("I can't pick up the
             guns inside it"). The overview now takes everything that is in
             the foam, one gun at a time by hand, or puts it all back; each
             gun's own view still takes or returns just that gun. */
          verb: function (i) {
            if (i === 0) {
              let inCase = 0, onYou = 0;
              for (let k = 0; k < LOADOUT.length; k++) { if (carrying(LOADOUT[k].id)) onYou++; else inCase++; }
              return inCase ? "Take all" : onYou ? "Put all back" : "";
            }
            const it = LOADOUT[i - 1]; if (!it) return "";
            return carrying(it.id) ? "Put it back" : "Take " + it.noun;
          },
          /* BY HAND (systems/verbs_pickup.js). The body is out of frame in
             this lens, so the take plays on the lens hand: it reaches into
             the foam, closes on the gun and lifts it out (the gun is yours on
             the grab frame); "Put it back" is the same reach reversed. The
             gun changes hands on that frame OR after a second at the latest:
             a hand that never reaches (no lens hand, a take cut short) must
             never leave the gun in the case. */
          onUse: function (i) {
            const after = function () {
              syncCase();
              if (CBZ.hmInspect && CBZ.hmInspect.refreshVerb) CBZ.hmInspect.refreshVerb();
            };
            const one = function (it, done) {
              const model = B && B.guns && B.guns[it.key];
              const Vb = CBZ.verbs;
              let fired = false;
              const putBack = carrying(it.id);
              const act = function () {
                if (fired) return; fired = true;
                if (putBack) returnGun(it); else giveGun(it);
                if (model) model.visible = !carrying(it.id);
                after();
                if (done) done();
              };
              setTimeout(act, 1100);
              try {
                if (putBack && Vb && Vb.putDown && model) Vb.putDown(CBZ.player, model, null, { pose: "grip", lens: true, onPlaced: act });
                else if (!putBack && Vb && Vb.pickup && model) Vb.pickup(CBZ.player, model, { pose: "grip", keep: true, lens: true, onTaken: act });
                else act();
              } catch (e) { act(); }
            };
            if (i === 0) {
              let anyIn = false;
              for (let k = 0; k < LOADOUT.length; k++) if (!carrying(LOADOUT[k].id)) anyIn = true;
              const list = LOADOUT.filter(function (it) { return anyIn ? !carrying(it.id) : carrying(it.id); });
              let k = 0;
              const next = function () { if (k < list.length) one(list[k++], next); };
              next();
              return;
            }
            const it = LOADOUT[i - 1]; if (!it) return;
            one(it, null);
          },
        }],
      });
      if (!ok && B) B.lidWant = 0;
    }, 380);
  }

  /* ---------------- the rail ------------------------------------------------- */
  function openCloset() {
    if (!B || !B.looks || !B.looks.length) return;
    const stops = [];
    for (let i = 0; i < B.looks.length; i++) {
      const lk = B.looks[i];
      const d = fitDist(0.7, 1.05);
      stops.push({ pos: W(RAIL.x - 0.42 - d, RAIL.y - 0.45, lk.z), look: W(RAIL.x - 0.42, RAIL.y - 0.5, lk.z), id: lk.id });
    }
    let cur = 0;
    const pull = function (i) { cur = i; for (let k = 0; k < B.looks.length; k++) B.looks[k].want = k === i ? 1 : 0; };
    const ok = inspect({
      stops: stops, index: 0,
      onStop: function (i) { if (B) pull(i); },
      onExit: function () { if (B) for (let k = 0; k < B.looks.length; k++) B.looks[k].want = 0; },
      verbs: [{
        key: "E",
        verb: function (i) { const lk = B && B.looks[i]; if (!lk) return ""; return lk.id === wornId() ? "Put it back" : "Wear this"; },
        onUse: function (i) {
          const lk = B && B.looks[i]; if (!lk) return;
          let ok2 = false;
          const id = lk.id === wornId() ? "street" : lk.id;
          try { ok2 = !!CBZ.cityWearOutfit(id, { silent: true }); } catch (e) { ok2 = false; }
          if (!ok2) return;
          if (CBZ.sfx) { try { CBZ.sfx("whoosh"); } catch (e) {} }
          syncCloset();
          emit("change", { id: id, name: id === "street" ? "own clothes" : lk.name });
          if (CBZ.hmInspect && CBZ.hmInspect.refreshVerb) CBZ.hmInspect.refreshVerb();
        },
      }],
    });
    if (ok) pull(0);
    void cur;
  }

  /* ---------------- sleep --------------------------------------------------- */
  function advanceTo(hour) {
    if (!CBZ.dayPhase) return;
    const cur = CBZ.dayPhase();
    const curH = ((cur * 24 + 6) % 24 + 24) % 24;
    let dh = ((hour - curH) % 24 + 24) % 24;
    if (dh < 2) dh += 24;                          // "the next 07:00" is at least a real night away
    // THE one skip (core/daynight.js): the sun, the sky calendar and the PACE
    // clock move together, and polity.js's worldDay follows the pace clock
    // on its own, so nothing here bumps a counter by hand any more.
    if (CBZ.advanceClock) CBZ.advanceClock(dh / 24);
    try { if (CBZ.renderer && CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true; } catch (e) {}
  }
  function sleepUntil(hour, done) {
    if (!B || B.sleeping) return false;
    hour = hour == null ? 7 : +hour;
    B.sleeping = true;
    const wake = function () {
      advanceTo(hour);
      // wake standing at the side of the bed, facing the room
      const pl = P();
      if (pl && pl.pos && B) {
        const at = W(0.45, 0, 1.05), to = W(BOARD.x, 0, PZ);
        pl.pos.set(at.x, B.gy, at.z);
        if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-(to.x - at.x), -(to.z - at.z));
      }
      emit("sleep", { hour: hour, day: CBZ.dayCount ? CBZ.dayCount() : 0 });
    };
    const finish = function () { if (B) B.sleeping = false; if (done) { try { done(); } catch (e) {} } };
    if (CBZ.hmFade) {
      CBZ.hmFade(wake, 900);
      setTimeout(finish, 620 + 900 + 700);
    } else { wake(); finish(); }
    return true;
  }

  /* ================================================================
     VERBS (CBZ.hmVerbs; registered when hands exist, retried until then)
     ================================================================ */
  let verbsReg = false;
  const tok = {};
  function T(name, lx, ly, lz) {
    const w = W(lx, ly, lz);
    const t = tok[name] || (tok[name] = {});
    t.x = w.x; t.z = w.z; t.y = w.y; t.kind = name;
    return t;
  }
  function near(P0, lx, lz, r) {
    if (!B || !P0 || !P0.pos) return false;
    if (Math.abs(P0.pos.y - B.gy) > 1.3) return false;
    const l = L(P0.pos.x, P0.pos.z);
    return Math.hypot(l.x - lx, l.z - lz) < r;
  }
  function pinside(P0) {
    if (!B || !P0 || !P0.pos || Math.abs(P0.pos.y - B.gy) > 1.3) return false;
    const l = L(P0.pos.x, P0.pos.z);
    return insideLocal(l.x, l.z);
  }
  function regVerbs() {
    if (verbsReg) return;
    const V = CBZ.hmVerbs;
    if (!V || !V.add) return;
    verbsReg = true;
    V.add({
      id: "hmroom-delivery", prio: 30,
      find: function (px, pz, P0) {
        if (!B || !pinside(P0)) return null;
        for (const k in B.deliveries) {
          const d = B.deliveries[k];
          if (!d || d.t < d.dur) continue;
          if (!near(P0, d.to.x, d.to.z, 1.5)) continue;
          const t = T("delivery_" + k, d.to.x, 0.05, d.to.z); t.dk = k;
          return t;
        }
        return null;
      },
      verb: function (t) { const d = B && t && B.deliveries[t.dk]; return d ? (d.verb || "Pick up") : ""; },
      onUse: function (t) { pickDelivery(t.dk); },
    });
    V.add({
      id: "hmroom-phone", prio: 40,
      find: function (px, pz, P0) {
        if (!B || !B.phone || !B.phone.ringing || !pinside(P0)) return null;
        if (!near(P0, PHONE_AT.x, PHONE_AT.z, 2.2)) return null;
        return T("phone", PHONE_AT.x, BED.top, PHONE_AT.z);
      },
      verb: "Answer",
      onUse: function () { answerPhone(); },
    });
    V.add({
      id: "hmroom-board", prio: 20,
      find: function (px, pz, P0) {
        if (!B || !B.board || !pinside(P0)) return null;
        if (L(P0.pos.x, P0.pos.z).z < PZ) return null;          // (not through the wall, from the bathroom behind it)
        if (!near(P0, BOARD.x, PZ + 0.6, 1.9)) return null;
        return T("board", BOARD.x, BOARD.y, PZ);
      },
      verb: "Look",
      onUse: function () { lookBoard(); },
    });
    V.add({
      id: "hmroom-case", prio: 20,
      find: function (px, pz, P0) {
        if (!B || !B.lid || B.lidWant > 0 || !pinside(P0)) return null;
        if (!near(P0, TABLE.x, TABLE.z, 1.7)) return null;
        return T("case", TABLE.x, TABLE.top, TABLE.z);
      },
      verb: "Open",
      onUse: function () { openCase(); },
    });
    V.add({
      id: "hmroom-closet", prio: 20,
      find: function (px, pz, P0) {
        if (!B || !B.looks || !B.looks.length || !pinside(P0)) return null;
        if (!near(P0, RAIL.x0 - 0.2, (RAIL.z0 + RAIL.z1) / 2, 1.6)) return null;
        return T("closet", RAIL.x, 1.2, (RAIL.z0 + RAIL.z1) / 2);
      },
      verb: "Change",
      onUse: function () { openCloset(); },
    });
    V.add({
      id: "hmroom-bed", prio: 10,
      find: function (px, pz, P0) {
        if (!B || B.sleeping || !pinside(P0)) return null;
        if ((g.wanted | 0) > 0 || (B.phone && B.phone.ringing)) return null;
        if (!near(P0, BED.x1 - 0.5, (BED.z0 + BED.z1) / 2, 1.5)) return null;
        return T("bed", BED.x1 - 0.6, BED.top, (BED.z0 + BED.z1) / 2);
      },
      verb: "Sleep",
      onUse: function () { sleepUntil(7); },
    });
    V.add({
      id: "hmroom-door", prio: 8,
      find: function (px, pz, P0) {
        if (!B || !B.doorPivot) return null;
        const cx = (DOOR.x0 + DOOR.x1) / 2;
        if (!near(P0, cx, HZ, 1.8) || near(P0, cx, HZ + 0.07, 0.78)) return null;
        return T("door", cx, 1.0, HZ);
      },
      verb: function () { return B && B.doorWant > 0.5 ? "Close" : "Open"; },
      onUse: function () { if (!B) return; setDoor(B.doorWant > 0.5 ? 0 : 1); },
    });
  }

  function setDoor(v) {
    if (!B) return;
    if (v === B.doorWant) return;
    B.doorWant = v;
    if (v > 0) setDoorCollider(false);
    if (CBZ.sfx) { try { CBZ.sfx(v > 0 ? "door_open" : "door_close"); } catch (e) {} }
  }

  /* ---------------- phone / deliveries actions ----------------------------- */
  function ring(opts) {
    if (!ensure()) return null;
    opts = opts || {};
    if (!B.built3D) {
      if (B.pending) B.pending.phoneRing = opts;
      return {
        stop: stopRing,
        ringing: function () { return !!(B && ((B.phone && B.phone.ringing) || (B.pending && B.pending.phoneRing))); },
      };
    }
    if (!B.phone) return null;
    const ph = B.phone;
    ph.ringing = true; ph.from = opts.from || "Unknown"; ph.onAnswer = opts.onAnswer || null; ph.t = 0; ph.pulse = -1;
    phoneScreen();
    return { stop: stopRing, ringing: function () { return !!(B && B.phone && B.phone.ringing); } };
  }
  function stopRing() {
    if (!B) return;
    if (B.pending) B.pending.phoneRing = null;
    if (!B.phone) return;
    const ph = B.phone;
    ph.ringing = false; ph.onAnswer = null;
    ph.g.position.set(ph.base.x, BED.top + 0.021, ph.base.z);
    ph.g.rotation.set(0, ph.base.ry, 0);
    phoneScreen();
  }
  function answerPhone() {
    if (!B || !B.phone || !B.phone.ringing) return;
    const cb = B.phone.onAnswer, from = B.phone.from;
    stopRing();
    if (CBZ.sfx) { try { CBZ.sfx("pickup"); } catch (e) {} }
    emit("answer", { from: from });
    if (cb) { try { cb(); } catch (e) { if (window.console) console.error("[hmRoom] onAnswer", e); } }
  }
  function deliver(kind, opts) {
    if (!ensure()) return null;
    kind = kind === "paper" ? "paper" : "envelope";
    opts = opts || {};
    if (!B.built3D) {
      if (B.pending) B.pending.deliveries[kind] = opts;
      return {
        waiting: function () { return !!(B && ((B.deliveries && B.deliveries[kind]) || (B.pending && B.pending.deliveries[kind]))); },
        clear: function () { clearDelivery(kind); },
      };
    }
    clearDelivery(kind);
    const m = deliverMesh(kind, opts.canvas || null, typeof opts.paint === "function" ? opts.paint : null);
    const r = rng(((now() * 1000) | 0) + (kind === "paper" ? 7 : 3));
    const d = {
      kind: kind, g: m.g, canvas: null, verb: opts.verb || "Pick up", onPick: opts.onPick || null,
      from: { x: (DOOR.x0 + DOOR.x1) / 2, z: HZ + 0.12 }, to: { x: (DOOR.x0 + DOOR.x1) / 2 - 0.05 + (r() - 0.5) * 0.25, z: HZ - (kind === "paper" ? 0.42 : 0.32) - r() * 0.12 },
      ry0: (r() - 0.5) * 0.3, ry1: (r() - 0.5) * 0.9, t: 0, dur: 0.85,
    };
    // (read when it is picked up: a lazily printed paper prints then)
    Object.defineProperty(d, "canvas", { enumerable: true, configurable: true, get: function () { return m.canvas; } });
    m.g.position.set(d.from.x, 0.006, d.from.z);
    m.g.rotation.y = d.ry0;
    B.group.add(m.g);
    if (B._farHid) m.g.visible = false;
    B.deliveries[kind] = d;
    return { waiting: function () { return !!(B && B.deliveries[kind] === d); }, clear: function () { if (B && B.deliveries[kind] === d) clearDelivery(kind); } };
  }
  function clearDelivery(kind) {
    if (!B) return;
    if (B.pending && B.pending.deliveries) delete B.pending.deliveries[kind];
    const d = B.deliveries[kind]; if (!d) return;
    if (d.g.parent) d.g.parent.remove(d.g);
    d.g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
    delete B.deliveries[kind];
  }
  // TAKEN WITH A HAND (systems/verbs_pickup.js): the paper comes up off the
  // mat in the hand (it is picked up on the grab frame), and you read it once
  // it is up.
  function pickDelivery(kind) {
    if (!B) return;
    const d = B.deliveries[kind]; if (!d || d._taking) return;
    d._taking = true;
    const cb = d.onPick, canvas = d.canvas;
    const took = function () {
      if (B && B.deliveries[kind] === d) clearDelivery(kind);
      if (CBZ.sfx) { try { CBZ.sfx("pickup"); } catch (e) {} }
      emit("pick", { kind: kind, canvas: canvas });
    };
    const read = function () {
      if (cb) { try { cb(canvas); } catch (e) { if (window.console) console.error("[hmRoom] onPick", e); } }
      else if (CBZ.hmHold && CBZ.hmHold.open) { try { CBZ.hmHold.open(canvas, { kind: kind === "paper" ? "news" : "paper" }); } catch (e) {} }
    };
    if (CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(CBZ.player, d.g || null, { pose: "card", onTaken: took, onDone: read });
    else { took(); read(); }
  }

  /* ================================================================
     TICK
     ================================================================ */
  function ease(t) { return t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3); }
  let _waitT = 0;
  function tick(dt) {
    if (!playing()) return;
    const curRoot = arena() && arena().root;
    if (B && isMotelDown(B.lot, B.lot && B.lot.building)) {
      if (B.built3D) disposeBuilt();
      else if (B.group) B.group.visible = false;
      return;
    }
    if (!B || B.root !== curRoot || !B.built3D) {
      if (CBZ.isMobileDevice) {
        if ((_waitT -= (dt || 0.016)) > 0) return;
        _waitT = 0.5;
        if (!B || B.root !== curRoot) ensureAnchor();
        if (!B || isMotelDown(B.lot, B.lot && B.lot.building)) return;
        if (!isHitmanOrigin() && !nearMotel(B.ox, B.gy, B.oz)) return;
        ensure3D(!isHitmanOrigin());
      } else {
        const S = CBZ.slice;
        if (S && S.stream && (_waitT -= (dt || 0.016)) > 0) return;       // checked twice a second
        _waitT = 0.5;
        const lot = S && S.stream && S.keepR ? motelLot() : null, pl0 = P();
        if (lot && isMotelDown(lot, lot.building)) return;
        const door = lot && lot.building && lot.building.door;
        if (door && pl0 && pl0.pos && Math.hypot(pl0.pos.x - door.x, pl0.pos.z - door.z) > S.keepR()) return;
        ensure3D();
      }
    }
    if (!B || !B.built3D || isMotelDown(B.lot, B.lot && B.lot.building)) return;
    regVerbs();
    dt = Math.min(0.1, dt || 0.016);
    const pl = P();
    const camP = CBZ.camera && CBZ.camera.position;
    const rx = camP ? camP.x : (pl && pl.pos ? pl.pos.x : 1e9);
    const ry = camP ? camP.y : (pl && pl.pos ? (pl.pos.y || 0) : 0);
    const rz = camP ? camP.z : (pl && pl.pos ? pl.pos.z : 1e9);
    const dist3d = Math.hypot(rx - B.ox, ry - (B.gy || 0), rz - B.oz);
    const far = !pl || !pl.pos || dist3d > 52;
    // the room is the bay's door and window too (the motel's stand-in is gone): it goes only when a door is too small to see
    const gone = dist3d > Math.max(52, CBZ.sightTo ? CBZ.sightTo(2, 2) : 0), small = dist3d > Math.max(52, CBZ.sightTo ? CBZ.sightTo(0.6, 2) : 0);
    if (B.group && B.group.visible !== !gone) B.group.visible = !gone;
    if (B._farHid !== small) {
      B._farHid = small;
      const parts = [B.board && B.board.g, B.tv && B.tv.mesh, B.phone && B.phone.g];
      for (const k in B.deliveries) if (B.deliveries[k] && B.deliveries[k].g) parts.push(B.deliveries[k].g);
      for (let i = 0; i < parts.length; i++) if (parts[i]) parts[i].visible = !small;
    }

    // enter / leave
    const inNow = !!(pl && pinside(pl));
    if (inNow !== B.inside) { B.inside = inNow; emit(inNow ? "enter" : "leave", { room: B.room }); }

    // the door: approach opens it (from either side), and it swings
    if (pl && pl.pos && B.doorWant < 0.5) {
      const cx = (DOOR.x0 + DOOR.x1) / 2;
      if (near(pl, cx, HZ + 0.07, 0.7)) setDoor(1);       // walking into it, from either side
    }
    const dw = B.doorWant, dOpen = B.doorOpen;
    if (Math.abs(dw - dOpen) > 0.001) {
      B.doorOpen = dOpen + Math.sign(dw - dOpen) * Math.min(Math.abs(dw - dOpen), dt * 1.6);
      B.doorPivot.rotation.y = -ease(B.doorOpen) * 1.62;
      if (B.doorOpen < 0.002 && dw === 0) setDoorCollider(true);
    }

    // the lid
    if (Math.abs(B.lidWant - B.lidOpen) > 0.001) {
      B.lidOpen += Math.sign(B.lidWant - B.lidOpen) * Math.min(Math.abs(B.lidWant - B.lidOpen), dt * 2.2);
      B.lid.rotation.x = ease(B.lidOpen) * 1.78;
    }
    // clothes sliding off the rail toward you
    if (B.looks) for (let i = 0; i < B.looks.length; i++) {
      const lk = B.looks[i];
      if (Math.abs(lk.want - lk.pull) < 0.001) continue;
      lk.pull += Math.sign(lk.want - lk.pull) * Math.min(Math.abs(lk.want - lk.pull), dt * 3);
      const e = ease(lk.pull);
      lk.g.position.x = RAIL.x - 0.42 * e;
      lk.g.rotation.y = -Math.PI / 2 * e + (i % 2 ? 0.05 : -0.04) * (1 - e);
    }
    // deliveries slide in under the door
    for (const k in B.deliveries) {
      const d = B.deliveries[k];
      if (d.t >= d.dur) continue;
      d.t = Math.min(d.dur, d.t + dt);
      const e = ease(d.t / d.dur);
      d.g.position.set(d.from.x + (d.to.x - d.from.x) * e, 0.014, d.from.z + (d.to.z - d.from.z) * e);
      d.g.rotation.y = d.ry0 + (d.ry1 - d.ry0) * e;
      if (d.t >= d.dur && CBZ.sfx) { try { CBZ.sfx("whoosh"); } catch (e2) {} }
    }
    // the phone buzzes: buzz-buzz, rest, the whole thing rattling on the spread
    const ph = B.phone;
    if (ph && ph.ringing) {
      ph.t += dt;
      const cyc = ph.t % 2.3;
      const on = cyc < 0.4 || (cyc > 0.58 && cyc < 0.98);
      const pulse = cyc < 0.4 ? 0 : (cyc > 0.58 && cyc < 0.98 ? 1 : -1);
      if (pulse >= 0 && pulse !== ph.pulse) {
        const d = pl && pl.pos ? Math.hypot(pl.pos.x - W(PHONE_AT.x, 0, PHONE_AT.z).x, pl.pos.z - W(PHONE_AT.x, 0, PHONE_AT.z).z) : 99;
        buzz(0.16 * clamp(1 - d / 16, 0, 1) * (B.inside || d < 5 ? 1 : 0.35));
      }
      ph.pulse = pulse;
      if (on) {
        ph.g.position.set(ph.base.x + (Math.random() - 0.5) * 0.004, BED.top + 0.021 + Math.random() * 0.0015, ph.base.z + (Math.random() - 0.5) * 0.004);
        ph.g.rotation.y = ph.base.ry + (Math.random() - 0.5) * 0.03;
        ph.base.ry += (Math.random() - 0.5) * 0.004;       // it walks, a little, over a long ring
      }
      ph.scr.color.setScalar(on ? 1 : 0.8);
    }
    if (far) return;

    // day / night on the glass and the sun stripes
    const n = night();
    if (B.glass) {
      const gm = B.glass.material;
      gm.color.setRGB(0.62 * (1 - n) + 0.04 * n, 0.7 * (1 - n) + 0.06 * n, 0.75 * (1 - n) + 0.12 * n);
      gm.opacity = 0.35 + 0.35 * n;
    }
    if (B.sunStripes) B.sunStripes.material.opacity = 0.32 * (1 - n) * (1 - n);
    // board textures whose photographs are still loading
    if (B.board && B.board.refreshT > 0) {
      B.board.refreshT -= dt;
      B.board.pulse = (B.board.pulse || 0) - dt;
      if (B.board.pulse <= 0) { B.board.pulse = 0.5; refreshBoard(); }
    }
    // the case shows what you do not carry
    B.syncT = (B.syncT || 0) - dt;
    if (B.syncT <= 0) { B.syncT = 0.5; syncCase(); syncCloset(); }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.4, tick);
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    if (!B) return;
    const refB = realB || b || (lot && lot.building);
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    const hit = (lot && B.lot === lot) || (B.lot && B.lot.building && (sameB(B.lot.building, b) || sameB(B.lot.building, realB))) ||
      (refB && Math.abs(B.ox - (refB.ox != null ? refB.ox : (lot ? lot.cx : 0))) <= (refB.w || 30) * 0.5 + 2 &&
        Math.abs(B.oz - (refB.oz != null ? refB.oz : (lot ? lot.cz : 0))) <= (refB.d || 30) * 0.5 + 2) ||
      isMotelDown(B.lot, B.lot && B.lot.building);
    if (hit) disposeBuilt();
  });

  /* ================================================================
     THE PUBLIC FACE
     ================================================================ */
  CBZ.hmRoom = {
    ensure: ensure,
    inRoom: function () { return !!(B && B.inside); },
    on: function (ev, cb) { if (subs[ev] && typeof cb === "function") subs[ev].push(cb); },
    onChange: function (cb) { if (typeof cb === "function") subs.change.push(cb); },
    board: {
      set: function (items) {
        if (!ensure()) return false;
        const custom = items && items.length ? items : null;
        if (!B.built3D) { if (B.pending) B.pending.boardCustom = custom; return true; }
        if (!B.board) return false;
        B.board.custom = custom; boardDraw(B.board.custom); return true;
      },
      reset: function () {
        if (!ensure()) return false;
        if (!B.built3D) { if (B.pending) B.pending.boardCustom = null; return true; }
        if (!B.board) return false;
        B.board.custom = null; boardDraw(null); return true;
      },
      items: function () { return B && B.board ? B.board.items.slice() : []; },
      defaults: function () { return ensure3D() ? defaults() : []; },
      refresh: refreshBoard,
      look: function () { if (ensure3D()) lookBoard(); },
    },
    phone: {
      ring: ring,
      stop: stopRing,
      ringing: function () { return !!(B && ((B.phone && B.phone.ringing) || (B.pending && B.pending.phoneRing))); },
      answer: answerPhone,
    },
    door: {
      deliver: deliver,
      clear: function (kind) { clearDelivery(kind === "paper" ? "paper" : "envelope"); },
      waiting: function (kind) {
        const k = kind === "paper" ? "paper" : "envelope";
        return !!(B && ((B.deliveries && B.deliveries[k]) || (B.pending && B.pending.deliveries[k])));
      },
      open: function () { if (ensure3D()) setDoor(1); },
      close: function () { if (B && B.built3D) setDoor(0); },
      isOpen: function () { return !!(B && B.doorWant > 0.5); },
    },
    // the set is on the news (the Bureau's man is in it: city/agency.js)
    tv: { news: function () { if (!ensure()) return false; if (!B.built3D) { if (B.pending) B.pending.tvNews = true; return true; } return !!B.tv && CBZ.tv.tune(B.tv.mesh, "news"); } },
    gunCase: {
      open: function () { if (ensure3D()) openCase(); },
      close: function () { if (B && B.built3D) B.lidWant = 0; },
      isOpen: function () { return !!(B && B.lidWant > 0); },
      loadout: function () { return LOADOUT.map(function (it) { return { key: it.key, id: it.id, carried: carrying(it.id) }; }); },
    },
    closet: {
      open: function () { if (ensure3D()) openCloset(); },
      looks: function () { return B && B.looks ? B.looks.map(function (l) { return { id: l.id, name: l.name }; }) : []; },
    },
    sleep: {
      now: function (done) { return ensure3D() ? sleepUntil(7, done) : false; },
      until: function (hour, done) { return ensure3D() ? sleepUntil(hour, done) : false; },
      busy: function () { return !!(B && B.sleeping); },
    },
    audit: function () {
      return {
        built: !!(B && B.built3D), at: B ? { x: +B.ox.toFixed(1), z: +B.oz.toFixed(1), yaw: +B.yaw.toFixed(2) } : null,
        boardItems: B && B.board ? B.board.items.length : 0, verbs: verbsReg,
        colliders: (CBZ.colliders || []).filter(function (c) { return c && c._hmRoom; }).length,
        looks: B && B.looks ? B.looks.length : 0, ringing: !!(B && ((B.phone && B.phone.ringing) || (B.pending && B.pending.phoneRing))),
        deliveries: B ? Object.keys(B.deliveries) : [], inside: !!(B && B.inside),
      };
    },
  };
  // compat: origins.js / campaign.js / tools read room.spawn, room.board, room.name
  CBZ.hitmanRoom = function () { return ensure3D(); };
})();
