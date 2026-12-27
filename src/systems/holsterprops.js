/* ============================================================
   systems/holsterprops.js — every gun VISIBLE on the player's body.

   Owned-but-not-drawn weapons read on the rig instead of vanishing into a
   hammerspace, Fortnite-style:
     · best long gun strapped DIAGONALLY across the back;
     · a SECOND long gun crosses it in an X (mirrored diagonal, staggered);
     · best pistol rides a real holster on the RIGHT HIP;
     · the DRAWN weapon shows in the HAND in third person, barrel-locked to
       the crosshair while presenting (owner: "gun still not visible in
       hands when aiming in TP" — this module now owns that display and
       hides fpsmode's legacy carriedGun so one gun never shows twice).
   Mount transforms live on the rig itself (CBZ.charMounts, entities/
   character.js) and are parented to rig.body, so everything follows the
   walk/sprint/crouch animation and first-person (whole rig hidden) needs
   no special-casing.

   Models come from CBZ.buildActorWeapon (systems/actorweapons.js) — the same
   cheap box guns NPCs carry — rebuilt ONLY when the chosen id changes.

   Flags (one-line reverts):
     CHAR_WEAPON_MOUNTS  false → the old single-back/waistband placement.
     CHAR_TP_HAND_GUN    false → hand display off (fpsmode's carriedGun
                                 becomes visible again untouched).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  if (CBZ.CONFIG.CHAR_WEAPON_MOUNTS == null) CBZ.CONFIG.CHAR_WEAPON_MOUNTS = true;
  if (CBZ.CONFIG.CHAR_TP_HAND_GUN == null) CBZ.CONFIG.CHAR_TP_HAND_GUN = true;
  if (CBZ.weaponPhysics && CBZ.weaponPhysics.adopt) CBZ.weaponPhysics.adopt("tp-held");

  // hip = pistol-ish slots; back = everything long. utility (taser) stays
  // beltable; heavy launchers ride the back like rifles.
  function isHip(meta) { return meta && (meta.slot === "pistol" || meta.slot === "utility"); }
  function isLongSlot(slot) { return slot === "long" || slot === "rifle" || slot === "auto"; }

  const mounts = {
    back: { prop: null, id: null },
    back2: { prop: null, id: null },
    hip: { prop: null, id: null },
    hand: { prop: null, id: null, long: false },
  };
  let transfer = null;
  let lastTransitionSeq = 0;
  const TRANSFER_POS_A = new THREE.Vector3(), TRANSFER_POS_B = new THREE.Vector3(), TRANSFER_POS = new THREE.Vector3();
  const TRANSFER_SCALE_A = new THREE.Vector3(), TRANSFER_SCALE_B = new THREE.Vector3(), TRANSFER_SCALE = new THREE.Vector3();
  const TRANSFER_Q_A = new THREE.Quaternion(), TRANSFER_Q_B = new THREE.Quaternion(), TRANSFER_Q = new THREE.Quaternion();
  const TRANSFER_WORLD = new THREE.Matrix4(), TRANSFER_LOCAL = new THREE.Matrix4(), TRANSFER_INV = new THREE.Matrix4();
  const TRANSFER_STATE_A = new THREE.Vector3(), TRANSFER_STATE_B = new THREE.Vector3(), TRANSFER_STATE_C = new THREE.Vector3();

  function disposeProp(m) {
    if (!m.prop) return;
    if (m.prop.parent) m.prop.parent.remove(m.prop);
    m.prop.traverse((obj) => {
      if (obj.geometry && obj.geometry.dispose && !obj.geometry._shared) obj.geometry.dispose();
      const mm = obj.material;
      if (mm && !mm._shared && mm.dispose) mm.dispose();
    });
    m.prop = null; m.id = null; m.holster = null;
  }

  /* ---- THE HOLSTER --------------------------------------------------------
     A pistol on the hip rides IN something. This is a moulded Kydex OWB
     holster cut to THIS gun: its shell is measured off the gun model's own
     vertices (the slide/frame ahead of the grip for its height and width, the
     trigger guard's foot for its depth), so a Glock, a Python and a Desert
     Eagle each get their own. The shell covers the muzzle, the dust cover and
     the whole trigger guard; the mouth is cut on a rake from behind the rear
     of the guard up to the slide, so the grip and the back of the slide stand
     clear for the hand, the way a real one is cut. A belt loop rides the
     body side (the gun's left: a right-hip holster), with three eyelets along
     the seam. Built in the gun model's own units and space, cached per gun,
     and parented to the hip prop; when the gun is DRAWN the prop stays
     mounted with only its holster showing, so an empty holster stays on the
     hip instead of the whole rig vanishing. */
  const HOLSTERS = new Map();
  let holsterMats = null;
  function holsterMatsGet() {
    if (holsterMats) return holsterMats;
    const k = new THREE.MeshPhongMaterial({ color: 0x141517, shininess: 38, specular: 0x2a2c30 });
    const e = new THREE.MeshPhongMaterial({ color: 0x5b6067, shininess: 60, specular: 0x8a9098 });
    k._shared = true; e._shared = true;
    holsterMats = { kydex: k, eyelet: e };
    return holsterMats;
  }
  function holsterGeo(prop, id) {
    if (HOLSTERS.has(id)) return HOLSTERS.get(id);
    const A = prop.userData && prop.userData.anchors;
    let out = null;
    if (A && A.muzzle && A.trigger && A.grip) {
      const k = A.k || 2.2;
      const zMz = A.muzzle.pos.z, zTr = A.trigger.pos.z;
      const zMouthTop = A.grip.pos.z - 0.035 * k;       // the slide is covered to here
      const zMouthBot = zTr + 0.028 * k;                 // just behind the trigger guard
      // measure the gun ahead of the mouth, in the prop's own space
      let x0 = Infinity, x1 = -Infinity, yTop = -Infinity, yBot = Infinity, yDust = Infinity;
      const v = new THREE.Vector3(), M = new THREE.Matrix4();
      prop.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        M.identity();
        for (let p = o; p && p !== prop; p = p.parent) { p.updateMatrix(); M.premultiply(p.matrix); }
        const pa = o.geometry.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(M);
          if (v.z > zMouthBot) continue;
          if (v.z < zMouthTop) { if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.y > yTop) yTop = v.y; }
          if (v.y < yBot) yBot = v.y;
          if (v.z < zTr - 0.070 * k && v.y < yDust) yDust = v.y;   // ahead of the guard
        }
      });
      if (isFinite(x0) && isFinite(yTop) && isFinite(yBot)) {
        if (!isFinite(yDust)) yDust = yBot;
        const wall = 0.0032 * k, b = 0.0022 * k;
        // [forward (= -z), up]; the shell's outline, clockwise from the muzzle top
        const fF = -zMz + 0.010 * k, fTR = -zMouthTop, fBR = -zMouthBot;
        const yT = yTop + wall, yB = yBot - wall, yD = Math.min(yDust - wall, yT - 0.02 * k);
        const fG = -zTr + 0.052 * k;                   // the guard's front curve (~50 mm ahead of the blade)
        const pts = [[fF, yT - 0.010 * k], [fF - 0.008 * k, yT], [fTR, yT], [fTR - 0.010 * k, yT - 0.012 * k],
          [fBR + 0.006 * k, yB + 0.012 * k], [fBR, yB], [fG - 0.010 * k, yB], [fG + 0.006 * k, (yB + yD) / 2],
          [fG + 0.018 * k, yD], [fF - 0.008 * k, yD], [fF, yD + 0.010 * k]];
        const s = new THREE.Shape();
        s.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
        s.closePath();
        const width = (x1 - x0) + 2 * wall, depth = Math.max(0.001, width - 2 * b);
        const shell = new THREE.ExtrudeGeometry(s, { depth: depth, steps: 1, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4 });
        shell.translate(0, 0, -depth / 2);
        shell.rotateY(Math.PI / 2);                  // shape x (forward) -> -z, extrusion -> x
        shell.translate((x0 + x1) / 2, 0, 0);
        shell.computeVertexNormals();
        shell._shared = true;
        // the belt loop on the body side, and three eyelets along the seam
        const loopH = (yT - yB) * 0.95, loopL = 0.050 * k;
        const loop = new THREE.BoxGeometry(0.004 * k, loopH, loopL);
        loop.translate(x0 - wall - 0.004 * k, (yT + yB) / 2 + 0.006 * k, -(fTR + fBR) / 2 + 0.002 * k);
        loop._shared = true;
        const eye = new THREE.CylinderGeometry(0.0032 * k, 0.0032 * k, width + 0.002 * k, 10).rotateZ(Math.PI / 2);
        eye._shared = true;
        const eyes = [[fF - 0.014 * k, yD + 0.004 * k], [(fF + fG) / 2, yD - 0.001 * k], [fG - 0.016 * k, yB + 0.006 * k]]
          .map(function (q) { return [(x0 + x1) / 2, q[1] + 0.004 * k, -q[0]]; });
        out = { shell: shell, loop: loop, eye: eye, eyes: eyes };
      }
    }
    HOLSTERS.set(id, out);
    return out;
  }
  function ensureHolster(m) {
    if (!m.prop || m.holster) return m.holster || null;
    const G = holsterGeo(m.prop, m.id);
    if (!G) return null;
    const MT = holsterMatsGet();
    const h = new THREE.Group();
    h.name = "holster";
    h.add(new THREE.Mesh(G.shell, MT.kydex));
    h.add(new THREE.Mesh(G.loop, MT.kydex));
    G.eyes.forEach(function (p) { const e = new THREE.Mesh(G.eye, MT.eyelet); e.position.set(p[0], p[1], p[2]); h.add(e); });
    h.traverse(function (o) { o.castShadow = false; });
    m.prop.add(h);
    m.holster = h;
    return h;
  }
  // gunShown false: the hip prop stays mounted, only its (empty) holster drawn
  function showHipGun(m, gunShown) {
    if (!m.prop) return;
    m.prop.visible = true;
    const h = ensureHolster(m);
    const kids = m.prop.children;
    for (let i = 0; i < kids.length; i++) if (kids[i] !== h) kids[i].visible = gunShown;
    if (!h && !gunShown) m.prop.visible = false;
  }

  // the hip prop on its own (a holstered gun, unmounted): the turntable, a
  // shop shelf or an icon can show exactly what rides the hip
  CBZ.holsteredPistolModel = function (id, empty) {
    if (!CBZ.buildActorWeapon) return null;
    const m = { prop: CBZ.buildActorWeapon(id), id: id, holster: null };
    m.prop.position.set(0, 0, 0);
    m.prop.rotation.set(0, 0, 0);
    showHipGun(m, !empty);
    return m.prop;
  };

  /* THE ARM HANGS ROUND THE HOLSTER. The hip prop rides where a real arm
     hangs (entities/character.js: the anatomy pass put the wrist beside the
     hip), so while it is worn the idle carry opens just enough to clear it
     (CBZ.humanArmGearFit measures the prop; a claim by name, given back when
     the hip is bare). Only on a change of prop: nothing per frame. */
  let hipGearProp = null, hipGearRig = null;
  function hipGearSync(ch) {
    const p = mounts.hip.prop && mounts.hip.prop.visible && mounts.hip.prop.parent ? mounts.hip.prop : null;
    if (p === hipGearProp && ch === hipGearRig) return;
    if (hipGearRig && hipGearRig !== ch && CBZ.humanArmGear) CBZ.humanArmGear(hipGearRig, "hip-stow", null);
    hipGearProp = p; hipGearRig = ch;
    if (!CBZ.humanArmGearFit) return;
    if (p) CBZ.humanArmGearFit(ch, "hip-stow", [p], 0.006); else CBZ.humanArmGear(ch, "hip-stow", null);
  }

  // ---- STOWED props on the body mounts ------------------------------------
  // A stowed gun is the same physical object as a drawn one, so it wears the
  // same real-dimension scale (weapons/weapon-scale.js); the caller's legacy
  // 0.92 remains only as the module-absent fallback.
  function backSurfaceKey(ch) {
    let k = (ch && ch._jacketMesh && ch._jacketMesh.visible) ? "J" : "";
    const kids = ch && ch.body && ch.body.children;
    if (kids) {
      for (let i = 0; i < kids.length; i++) {
        const o = kids[i], ak = o && o.visible && o.userData && o.userData.armorKind;
        if (ak === "vest" || ak === "vestHi") k += "|" + ak + ":" + (o.userData.kitId || "");
      }
    }
    return k;
  }

  function mountTo(m, id, mountGroup, scale, seatKey) {
    if (m.id !== id) {
      disposeProp(m);
      if (id && CBZ.buildActorWeapon) {
        m.prop = CBZ.buildActorWeapon(id);
        m.id = id;
        // OVERWRITE the hand-mount transform buildActorWeapon ships (see
        // charMounts contract): the mount group carries the whole pose.
        m.prop.position.set(0, 0, 0);
        m.prop.rotation.set(0, 0, 0);
        m.prop.scale.setScalar((CBZ.weaponHeldScale && CBZ.weaponHeldScale(id)) || scale);
        m.seatedOn = null;
        m.seatKey = null;
        // stowed guns never cast the aim shadow of a drawn one; keep the
        // silhouette cheap (decorative — colliders/LOS never see them)
        m.prop.traverse((obj) => { obj.castShadow = false; });
      }
    }
    if (m.prop) {
      const sk = seatKey != null ? seatKey : "";
      if (m.prop.parent !== mountGroup || m.seatedOn !== mountGroup || m.seatKey !== sk) {
        mountGroup.add(m.prop);
        // a SEATED mount (hip / back / back2: entities/character.js solves it
        // against this body's real surface) seats the gun flush against the body
        if (CBZ.charMountSeat) CBZ.charMountSeat(mountGroup, m.prop, m.prop.position);
        m.seatedOn = mountGroup;
        m.seatKey = sk;
      }
      m.prop.visible = true;
    }
  }
  // The transfer's destination on a seated mount: an empty node at the exact
  // seat the stowed prop will take, so the travelling gun lands where the
  // stowed one appears instead of popping by the seat offset at the end.
  function seatAnchor(mountGroup, prop) {
    if (!mountGroup || !mountGroup.userData || !mountGroup.userData.seat || !CBZ.charMountSeat) return mountGroup;
    let a = mountGroup.userData.seatAnchor;
    if (!a) {
      a = new THREE.Group();
      a.name = "weapon-stow-seat";
      a.userData.isMount = true;
      mountGroup.add(a);
      mountGroup.userData.seatAnchor = a;
    }
    // measure the gun at the scale it will be stowed at
    const sx = prop.scale.x, sy = prop.scale.y, sz = prop.scale.z;
    prop.scale.setScalar((CBZ.weaponHeldScale && CBZ.weaponHeldScale(mounts.hand.id)) || 0.92);
    CBZ.charMountSeat(mountGroup, prop, a.position);
    prop.scale.set(sx, sy, sz);
    return a;
  }

  // ---- legacy placement (CHAR_WEAPON_MOUNTS=false revert path) ------------
  function mountLegacy(m, id, body, place) {
    if (m.id !== id) {
      disposeProp(m);
      if (id && CBZ.buildActorWeapon) {
        m.prop = CBZ.buildActorWeapon(id);
        m.id = id;
        m.prop.traverse((obj) => { obj.castShadow = false; });
        place(m.prop);
      }
    }
    if (m.prop) {
      if (m.prop.parent !== body) body.add(m.prop);
      m.prop.visible = true;
    }
  }
  function placeBackLegacy(prop) {
    prop.position.set(0.05, 1.42, -0.34);
    prop.rotation.set(0, Math.PI / 2, 0);      // barrel along body X (sideways)
    prop.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), -0.62); // then tip it diagonal
  }
  function placeHipLegacy(prop) {
    prop.position.set(-0.24, 1.08, -0.3);
    prop.rotation.set(-Math.PI / 2, 0, 0);     // barrel straight down
    prop.rotateZ(0.28);                        // canted toward the spine
  }

  // Choose what rides each mount. LATER entries in weaponInventory are newer
  // acquisitions — prefer them, GTA-style "latest primary on the back". Up to
  // TWO long guns stow (the X-cross); the drawn copy is skipped exactly once
  // so a duplicate id still shows.
  function pickStowed(heldId) {
    const longs = [];
    let hip = null;
    const inv = CBZ.weaponInventory || [];
    let heldSkipped = !heldId;
    for (let i = inv.length - 1; i >= 0; i--) {
      const id = inv[i];
      if (!heldSkipped && id === heldId) { heldSkipped = true; continue; }
      const meta = CBZ.weaponById && CBZ.weaponById(id);
      if (!meta) continue;
      if (isHip(meta)) { if (!hip) hip = id; }
      else if (longs.length < 2) longs.push(id);
    }
    return { back: longs[0] || null, back2: longs[1] || null, hip };
  }

  function transferZone(stow, id) {
    if (!id) return null;
    if (stow.hip === id) return "hip";
    if (stow.back === id) return "back";
    if (stow.back2 === id) return "back2";
    return null;
  }

  function endTransfer() {
    if (!transfer) return;
    if (transfer.prop && transfer.prop.parent) transfer.prop.parent.remove(transfer.prop);
    if (transfer.source && transfer.source.parent) transfer.source.parent.remove(transfer.source);
    transfer = null;
  }

  function beginTransfer(rec, ch, stow, mp) {
    if (!rec || !rec.from || !ch || !mp || (CBZ.fps && CBZ.fps.active)) return;
    const zone = transferZone(stow, rec.from);
    const source = mounts.hand.prop;
    const target = zone && mp[zone] && source ? seatAnchor(mp[zone], source) : null;
    if (!target || !source || mounts.hand.id !== rec.from || !source.parent) return;
    endTransfer();

    // Clone the exact visible hand model, including this weapon's dimensions
    // and materials. It lives under the common world root while every frame
    // recomputes BOTH moving endpoints: animated wrist and live body mount.
    // That is what keeps the weapon in the hand while the hand reaches.
    source.parent.updateWorldMatrix(true, true);
    target.updateWorldMatrix(true, true);
    const moving = source.clone(true);
    source.parent.add(moving);
    moving.position.copy(source.position);
    moving.quaternion.copy(source.quaternion);
    moving.scale.copy(source.scale);
    // Track the hand with a geometry-free anchor. A gun-to-gun switch replaces
    // the old visible hand prop later in this same frame; retaining that prop
    // as the endpoint made the outgoing transfer die on the next update.
    const sourceAnchor = new THREE.Group();
    sourceAnchor.name = "weapon-stow-hand-anchor";
    source.parent.add(sourceAnchor);
    sourceAnchor.position.copy(source.position);
    sourceAnchor.quaternion.copy(source.quaternion);
    sourceAnchor.scale.copy(source.scale);
    (CBZ.prisonRoot || CBZ.scene).attach(moving);
    moving.visible = true;
    moving.traverse((o) => { if (o.isMesh) o.castShadow = false; });

    const meta = CBZ.weaponById && CBZ.weaponById(rec.from);
    const heavy = meta && meta.hold ? Math.max(0, Math.min(1, meta.hold.heavy || 0)) : 0;
    const dur = (zone === "hip" ? 0.56 : 0.74) + heavy * (zone === "hip" ? 0.08 : 0.16);
    transfer = {
      seq: rec.seq,
      id: rec.from,
      to: rec.to || null,
      zone,
      prop: moving,
      source: sourceAnchor,
      target,
      t: 0,
      dur,
      progress: 0,
    };
    if (CBZ.charReach) {
      CBZ.charReach(ch, {
        arm: "r", dur, amt: 1,
        kind: zone === "hip" ? "holster-hip" : "holster-back",
        high: zone === "hip" ? 0.12 : 0.92,
        side: zone === "hip" ? 1 : -1,
        target,
      });
    }
  }

  function updateTransfer(dt) {
    if (!transfer || !transfer.prop || !transfer.prop.parent) { transfer = null; return; }
    transfer.t = Math.min(transfer.dur, transfer.t + Math.max(0, dt || 0));
    const p = transfer.t / transfer.dur;
    // Keep the gun physically welded to the animated grip through the reach.
    // At the reach dwell (62%) the hand begins handing it into the mount; only
    // that short final leg blends from the live wrist to the live back/hip
    // socket. Interpolating for the full duration made the gun visibly leave
    // the hand while the arm was still moving, especially on the short hip arc.
    const handoff = Math.max(0, Math.min(1, (p - 0.62) / 0.38));
    const e = handoff * handoff * (3 - 2 * handoff);
    transfer.progress = p;
    const source = transfer.source, target = transfer.target, parent = transfer.prop.parent;
    if (!source || !source.parent || !target || !target.parent || !parent) { endTransfer(); return; }
    source.updateWorldMatrix(true, false);
    target.updateWorldMatrix(true, false);
    parent.updateWorldMatrix(true, false);
    source.matrixWorld.decompose(TRANSFER_POS_A, TRANSFER_Q_A, TRANSFER_SCALE_A);
    target.matrixWorld.decompose(TRANSFER_POS_B, TRANSFER_Q_B, TRANSFER_SCALE_B);
    // land the travelling gun at the exact scale the destination mount will
    // show it at (real-dimension scale, or the legacy 0.92 stow fallback)
    TRANSFER_SCALE_B.multiplyScalar((CBZ.weaponHeldScale && CBZ.weaponHeldScale(transfer.id)) || 0.92);
    TRANSFER_POS.lerpVectors(TRANSFER_POS_A, TRANSFER_POS_B, e);
    TRANSFER_Q.slerpQuaternions(TRANSFER_Q_A, TRANSFER_Q_B, e);
    TRANSFER_SCALE.lerpVectors(TRANSFER_SCALE_A, TRANSFER_SCALE_B, e);
    TRANSFER_WORLD.compose(TRANSFER_POS, TRANSFER_Q, TRANSFER_SCALE);
    TRANSFER_INV.copy(parent.matrixWorld).invert();
    TRANSFER_LOCAL.multiplyMatrices(TRANSFER_INV, TRANSFER_WORLD);
    TRANSFER_LOCAL.decompose(transfer.prop.position, transfer.prop.quaternion, transfer.prop.scale);
    if (p >= 1) endTransfer();
  }

  CBZ.weaponTransferState = function () {
    if (!transfer) return { active: false };
    let handGunGap = null, handMountGap = null, gunMountGap = null;
    if (transfer.source && transfer.source.parent && transfer.prop && transfer.prop.parent && transfer.target && transfer.target.parent) {
      transfer.source.getWorldPosition(TRANSFER_STATE_A);
      transfer.prop.getWorldPosition(TRANSFER_STATE_B);
      transfer.target.getWorldPosition(TRANSFER_STATE_C);
      handGunGap = TRANSFER_STATE_A.distanceTo(TRANSFER_STATE_B);
      handMountGap = TRANSFER_STATE_A.distanceTo(TRANSFER_STATE_C);
      gunMountGap = TRANSFER_STATE_B.distanceTo(TRANSFER_STATE_C);
    }
    return {
      active: true,
      id: transfer.id,
      to: transfer.to,
      zone: transfer.zone === "back2" ? "back" : transfer.zone,
      progress: transfer.progress,
      duration: transfer.dur,
      handGunGap,
      handMountGap,
      gunMountGap,
    };
  };

  if (CBZ.onUpdate) CBZ.onUpdate(37, function (dt) {
    const ch = CBZ.playerChar;
    if (!ch || !ch.body) return;
    const g = CBZ.game;
    // survival/battle-royale keeps its own loadout drama; jail + city show steel.
    // ...and not in a car's first person (city/view.js): the eye is inside
    // this body, and a launcher slung across its back stood up through the
    // left third of the driver's-seat frame (measured).
    const show = g && (g.mode === "city" || g.mode === "escape") && !(CBZ.player && CBZ.player.dead) &&
      !(CBZ.carFpActive && CBZ.carFpActive());
    if (!show) {
      endTransfer();
      if (mounts.back.prop) mounts.back.prop.visible = false;
      if (mounts.back2.prop) mounts.back2.prop.visible = false;
      if (mounts.hip.prop) mounts.hip.prop.visible = false;
      hipGearSync(ch);
      return;
    }
    // What's actually in the hand right now (drawn, not holstered/melee)?
    const armed = CBZ.playerArmed && CBZ.playerArmed();
    const heldId = armed ? CBZ.currentWeaponId : null;
    const stow = pickStowed(heldId);
    const mp = (CBZ.CONFIG.CHAR_WEAPON_MOUNTS !== false && CBZ.charMounts) ? CBZ.charMounts(ch) : null;
    if (mp) {
      const surfKey = backSurfaceKey(ch);
      if (stow.back) mountTo(mounts.back, stow.back, mp.back, 0.92, surfKey);
      else if (mounts.back.prop) mounts.back.prop.visible = false;
      const b1Key = surfKey + "|" + (stow.back || "") + "|" + (mounts.back.prop ? mounts.back.prop.position.x.toFixed(3) : "");
      if (stow.back2) mountTo(mounts.back2, stow.back2, mp.back2, 0.92, b1Key);
      else if (mounts.back2.prop) mounts.back2.prop.visible = false;
      // the hip keeps its holster while its pistol is in the hand: the prop
      // stays mounted (as the drawn id) with only the empty holster showing
      const hipMeta = !stow.hip && heldId && CBZ.weaponById ? CBZ.weaponById(heldId) : null;
      const hipHeld = hipMeta && isHip(hipMeta) && !hipMeta.melee ? heldId : null;
      if (stow.hip || hipHeld) { mountTo(mounts.hip, stow.hip || hipHeld, mp.hip, 0.92); showHipGun(mounts.hip, !!stow.hip); }
      else if (mounts.hip.prop) mounts.hip.prop.visible = false;
    } else {
      if (stow.back) mountLegacy(mounts.back, stow.back, ch.body, placeBackLegacy);
      else if (mounts.back.prop) mounts.back.prop.visible = false;
      if (mounts.back2.prop) mounts.back2.prop.visible = false;   // legacy shows one long gun only
      if (stow.hip) mountLegacy(mounts.hip, stow.hip, ch.body, placeHipLegacy);
      else if (mounts.hip.prop) mounts.hip.prop.visible = false;
    }
    const rec = CBZ.weaponTransition;
    if (mp && rec && rec.seq !== lastTransitionSeq) {
      lastTransitionSeq = rec.seq;
      beginTransfer(rec, ch, stow, mp);
    }
    hipGearSync(ch);
    updateTransfer(dt);
    // The destination copy yields to the moving copy until contact. There is
    // one gun travelling, never a static gun already on the back underneath it.
    if (transfer && mounts[transfer.zone] && mounts[transfer.zone].prop) {
      if (transfer.zone === "hip" && mp) showHipGun(mounts.hip, false);
      else mounts[transfer.zone].prop.visible = false;
    }
  });

  // ---- DRAWN weapon IN THE HAND (third person) -----------------------------
  // Runs at onAlways(54): after animChar posed the arm, after systems/camera
  // (50) fixed the lens, and after fpsmode's onAlways(52) wrote its own
  // carriedGun state — so our hide of that legacy prop wins the frame.
  const _hgPos = new THREE.Vector3(), _hgDir = new THREE.Vector3(), _hgTarget = new THREE.Vector3();
  const _hgZero = new THREE.Vector3(0, 0, 0), _hgUp = new THREE.Vector3(0, 1, 0);
  const _hgMat = new THREE.Matrix4();
  const _hgWorldQ = new THREE.Quaternion(), _hgParentQ = new THREE.Quaternion();
  const _hgBodyQ = new THREE.Quaternion();
  // LOW-READY barrel direction, in BODY space (+Z = facing, +X = right): the
  // muzzle rides forward-down and slightly OUT to the right, so both ends of
  // the gun break the torso silhouette from the rear chase camera (the very
  // first version pointed it across the body at -X, which kept the whole rifle
  // inside the torso box).
  // TUNABLE, because "can you see it" is a question the camera and the pose
  // answer TOGETHER and neither one can be tuned blind — tools/tp-gun-view-
  // check.mjs sweeps these live against the real chase camera and reports the
  // fraction of the barrel that survives to the lens. Body space, +Z = facing,
  // +X = the character's right; normalized on read, so authoring them by feel
  // is fine.
  CBZ.TP_LOWREADY = CBZ.TP_LOWREADY || {
    // MEASURED, not guessed (tools/tp-gun-view-check.mjs --sweep --carry --pose).
    // The obvious "fix" here is to raise the muzzle toward a modern low ready —
    // and it is wrong, by a factor of three: at −0.42 (25° down) only 39% of the
    // barrel survives to the lens and it spans 5.6% of the frame, because a
    // raised barrel points along the camera's own axis and foreshortens into a
    // stub tucked against the body. Left hanging at −0.82 it is BROADSIDE to a
    // chase camera — 69% visible, 14% of the frame — which is why the earlier
    // screenshot-diagnosed pose was right and the framing was what was wrong.
    // The forward cant is the one thing worth adding: it lifts the muzzle out
    // of the bottom edge (NDC −0.66 vs −0.75) and off the leg.
    long: [0.32, -0.82, 0.55],
    pistol: [0.20, -0.90, 0.44],   // same shape, a touch more cant than the old 0.38
    // PORT ARMS (CHAR_PORT_ARMS_CARRY, the default long-gun carry): muzzle
    // diagonally UP and ACROSS the body toward the left shoulder, hand at the
    // lower chest (entities/character.js raises the arm). This escapes the
    // measured dead end above — the hanging barrel is only broadside until the
    // camera frames the character at all tightly, at which point it is inside
    // the leg's silhouette and 0% of it survives. A diagonal across the TORSO
    // is broadside at every framing the tiers actually use, and the muzzle
    // rides at shoulder height where nothing occludes it.
    portLong: [-0.42, 0.74, 0.34],
  };
  const LOWREADY_LONG = new THREE.Vector3(), LOWREADY_PISTOL = new THREE.Vector3();
  function lowReadyDir(long) {
    const key = long
      ? (CBZ.CONFIG.CHAR_PORT_ARMS_CARRY !== false ? "portLong" : "long")
      : "pistol";
    const v = (CBZ.TP_LOWREADY && CBZ.TP_LOWREADY[key]) ||
      (long ? [0.32, -0.82, 0.55] : [0.20, -0.90, 0.44]);
    return (long ? LOWREADY_LONG : LOWREADY_PISTOL).set(v[0], v[1], v[2]).normalize();
  }
  /* ---- A BARREL MAY NOT POINT INTO THE GROUND ------------------------------
     OWNER: "when player is laying down and crouched make gun look right
     especially in third person — rn gun can go under ground."
     TWO faults, and the first one is why prone is the worst case:
     (a) the low-ready vectors above are authored in BODY space against an
         UPRIGHT torso, and prone PITCHES that frame by 1.42 rad. Worked
         through: (0.34, -0.82, 0.36) leaves the pitched body pointing
         (0.34, -0.48, -0.76) — 28° below horizontal and BACKWARD, out of a
         hand that prone has put ~0.1 m off the deck. The rifle is under the
         terrain before its own length is even considered. So a pitched torso
         no longer aims the gun: past PITCH_FREE we take the body's YAW only
         and present the rifle down-range, which is what a prone shooter does.
     (b) even upright, "muzzle down" plus a slope, a kerb or a crouch can put
         the tip below the floor. That is one inequality, not a stance table:
         with the muzzle at hand + dir·len, staying clear means
             dir.y >= (floorY + MUZZLE_CLEAR - handY) / len
         so the direction is rotated UP to exactly that grazing angle, keeping
         its azimuth. No pose is tested, and it covers every stance, every gun
         length and every piece of ground the player can stand on. */
  const PRONE_READY = new THREE.Vector3(0.16, 0.06, 0.99).normalize();  // down-range, a touch up and right
  const PITCH_FREE = 0.8;      // rad of torso pitch past which the body stops aiming the gun
  const MUZZLE_CLEAR = 0.05;   // m of air under the muzzle at the grazing angle
  const _hgUpAxis = new THREE.Vector3(0, 1, 0);
  /* ---- A GUN BEING RELOADED IS NOT A GUN BEING AIMED ---------------------
     systems/gunhands.js owns the reload clock (it reads fpsmode's own
     fps.reloading, so there is one timer, not two) and publishes the envelope
     here. Two things happen to the weapon while that envelope is up:
       · it comes off the crosshair to a WORK position — muzzle forward and a
         little down, in body space — because a magazine change happens in
         front of your chest, not down the sights. This is also what makes a
         reload read when the player never raised the sights at all;
       · it ROLLS about its own barrel toward the body, presenting the magwell
         to the hand that is coming for it. From the chase camera that roll is
         most of the animation; the arm is the other half.
     Absent the module, gunReloadPose is undefined and every line below is
     skipped — the gun poses exactly as it always has. */
  const RELOAD_WORK = new THREE.Vector3(0.12, -0.30, 0.95).normalize();
  const _rlDir = new THREE.Vector3();
  function reloadPose() {
    if (!CBZ.gunReloadPose || CBZ.CONFIG.CHAR_RELOAD_ANIM === false) return null;
    const r = CBZ.gunReloadPose();
    return r && r.active && r.weight > 0.001 ? r : null;
  }
  // blend the aim/low-ready direction toward the work position
  function reloadAimBlend(rl, ch, dir) {
    if (!rl || !ch || !ch.body) return;
    ch.body.getWorldQuaternion(_hgBodyQ);
    // the style's own work direction (CBZ.gunReload: a magazine is changed
    // with the muzzle across the body, a rocket loaded with it well to the left)
    if (rl.work) _rlDir.set(rl.work[0], rl.work[1], rl.work[2]).normalize();
    else _rlDir.copy(RELOAD_WORK);
    _rlDir.applyQuaternion(_hgBodyQ);
    dir.lerp(_rlDir, rl.weight).normalize();
  }

  if (CBZ.onAlways) CBZ.onAlways(54, function (dt) {
    const hand = mounts.hand;
    if (CBZ.CONFIG.CHAR_TP_HAND_GUN === false) {
      if (hand.prop) hand.prop.visible = false;
      return;
    }
    const ch = CBZ.playerChar;
    const g = CBZ.game;
    const inTP = !(CBZ.fps && CBZ.fps.active);
    const econ = CBZ.economyMode ? CBZ.economyMode() : (g && g.mode === "city");
    const meleeHeldName = (econ && g && g.cityMeleeWeapon && !g.cityMeleeStowed && !(CBZ.cityHasGun && CBZ.cityHasGun())) ? g.cityMeleeWeapon : null;
    const gunShown = !!(CBZ.playerArmed && CBZ.playerArmed());
    const show = ch && ch.sockets && inTP &&
      // (the warlord's battle is a "slice" page that mounts fpsmode for its
      // one armed man: his third-person gun is this held prop too)
      g && (econ || g.mode === "escape" || (g.mode === "slice" && CBZ.warlord && CBZ.warlord.gunplay)) &&
      CBZ.player && !CBZ.player.dead && !CBZ.player.driving && !CBZ.player._swim &&
      (gunShown || !!meleeHeldName);
    let heldId = null;
    if (show) {
      if (gunShown) {
        heldId = CBZ.currentWeaponId || null;
        if (!heldId && CBZ.weaponInventory && CBZ.weaponInventory.length &&
            CBZ.fps && CBZ.FPS_WEAPONS && CBZ.FPS_WEAPONS[CBZ.fps.weapon]) {
          const fid = CBZ.FPS_WEAPONS[CBZ.fps.weapon].id;
          if (CBZ.weaponInventory.indexOf(fid) >= 0) heldId = fid;
        }
      } else if (meleeHeldName) {
        heldId = CBZ.weaponIdFromName ? CBZ.weaponIdFromName(meleeHeldName) : String(meleeHeldName).toLowerCase();
      }
    }
    if (!heldId) {
      if (hand.prop) hand.prop.visible = false;
      // Release the firing hand ONCE on the armed -> unarmed transition. Calling
      // setHandPose("r", "relaxed") unconditionally every frame while unarmed
      // wiped out right-hand plant/grip/open poses (mantles, kong vaults,
      // touches, surrender) at onAlways(54).
      if (hand._hadHeld) {
        hand._hadHeld = false;
        if (ch && ch.setHandPose) ch.setHandPose("r", "relaxed");
      }
      return;
    }
    hand._hadHeld = true;
    // one gun never shows twice: fpsmode's legacy TP carriedGun (the parent
    // group of CBZ.fpsCarriedModels) yields ONLY while this display is live —
    // survival keeps its own carried-gun drama untouched. Runs after
    // fpsmode's onAlways(52) visibility write, so the hide wins the frame.
    // Guard-called — if fpsmode ever drops the export this is a no-op.
    const cm = CBZ.fpsCarriedModels;
    const cg = cm && cm.length ? cm[0].parent : null;
    if (cg && cg !== hand.prop) cg.visible = false;
    const socket = ch.sockets.thirdPersonWeapon || ch.sockets.weapon || ch.sockets.rightHand;
    if (!socket) return;
    if (hand.id !== heldId) {
      disposeProp(hand);
      if (CBZ.buildActorWeapon) {
        hand.prop = CBZ.buildActorWeapon(heldId);
        hand.id = heldId;
        hand.long = isLongSlot(hand.prop.userData && hand.prop.userData.weaponSlot);
        // REAL-DIMENSION SIZING (weapons/weapon-scale.js): derived from the
        // researched real gun length. The class READ factors were calibrated
        // against THIS display's screenshot-tuned 1.25/1.15 pair, so the
        // player's rifles keep their approved size within a few percent —
        // what changes is that every OTHER display of the same gun (NPC
        // hands, mounts, racks, drops) now lands on the same world length.
        hand.prop.scale.setScalar(
          (CBZ.weaponHeldScale && CBZ.weaponHeldScale(heldId)) || (hand.long ? 1.25 : 1.15)
        );
        // THE GUN'S OWN REACH, measured once per drawn weapon — the muzzle
        // clearance below needs a length, and a per-weapon table of lengths
        // would be wrong the day somebody adds a gun. Box3 on an unparented
        // prop is its local box WITH the scale just set; the socket chain adds
        // the rig's metre conversion, so multiply it in. The sniper (the game's
        // longest barrel) is therefore the worst case and is solved by the same
        // line as the pistol.
        hand.len = 0;
        if (THREE.Box3) {
          const bb = new THREE.Box3().setFromObject(hand.prop);
          if (isFinite(bb.min.x) && isFinite(bb.max.x)) {
            const hs = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0.70;
            hand.len = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) * hs;
          }
        }
      }
    }
    if (!hand.prop) return;
    if (hand.prop.parent !== socket) socket.add(hand.prop);
    // During a gun-to-gun swap the outgoing piece reaches its mount before the
    // incoming piece appears. Gameplay selection is already live, but visually
    // this prevents two guns occupying the same hand halfway through a stow.
    const drawingBlocked = !!(transfer && transfer.to && transfer.t < transfer.dur * 0.62);
    hand.prop.visible = !drawingBlocked;
    // the body's real hand closes on it: a blade in a fist; a gun's own grip
    // in a hand sized and oriented on it (aimHandProp -> CBZ.gunHold.fire)
    const melee = !!(hand.prop.userData && hand.prop.userData.weaponMelee);
    if (melee && !drawingBlocked && CBZ.carry && CBZ.carry.wield(ch, hand.prop)) return;
    if (ch.setHandPose && (drawingBlocked || melee || !CBZ.gunHold)) {
      ch.setHandPose("r", drawingBlocked ? "relaxed" : melee ? "grip" : "pistol");
    }
    // (a blade or a club lies in the fist and goes where the arm goes)
    hand.prop.position.set(0.02, 0.02, 0.03);
    /* THE PUMP RACKS IN THIRD PERSON TOO. fpsmode racked only its own two
       models; the gun you see in the body's hands kept its fore-end parked
       while the shot cycled. Same stroke, off the same clock (CBZ.fpsPumpRack),
       and the off hand rides it (actorweapons.js supportTarget reads _pumpDz). */
    const pump = hand.prop.userData.pump;
    if (pump) {
      const dz = CBZ.fpsPumpRack || 0;
      pump.position.z = hand.prop.userData.pumpBaseZ + dz;
      hand.prop.userData._pumpDz = dz;
    }
    // A BIPOD'D GUN UNFOLDS ITS LEGS when fpsmode's bipodActive() says the
    // body is braced on them (prone, or crouched + shouldered + still) — the
    // same bit the ground rest pulls the gun onto the deck by, so the legs
    // and the rest solve never disagree (weapons/appearances/lmg.js drive()).
    const bipod = hand.prop.userData.bipod;
    if (bipod && bipod.drive) bipod.drive(!!(CBZ.fpsBipodActive && CBZ.fpsBipodActive()), dt);
    aimHandProp();
  });

  /* ---- ORIENT THE DRAWN GUN, callable more than once a frame -------------
     Extracted so systems/gunhands.js can re-run it AFTER it has moved the
     arms. It has to: the weapon's world orientation is written as a LOCAL
     quaternion relative to the wrist socket, and the aim ray is
     parallax-corrected from the gun's own POSITION — so a pass that shoulders
     the rifle (pulling the firing hand back until the off hand can reach the
     handguard) invalidates both inputs. Re-running is cheap and is the only
     thing that keeps the barrel on the crosshair afterwards. */
  function aimHandProp() {
    const hand = mounts.hand;
    const ch = CBZ.playerChar;
    if (!hand.prop || !hand.prop.parent || !ch || !ch.body || ch._wield && ch._wield.prop === hand.prop) return;
    const socket = hand.prop.parent;
    const rl = reloadPose();
    const presenting = (CBZ.tpPresenting && CBZ.tpPresenting()) || !!rl;
    if (presenting && CBZ.camera) {
      // WORLD BARREL LOCK while presenting: the pose chain (body-yaw damp →
      // shoulder → elbow → hand) only APPROXIMATES the aim, so a socket-posed
      // barrel drifts off the crosshair. Keep POSITION parented to the hand
      // but override ORIENTATION in world space so the barrel points exactly
      // at the crosshair ray's far point (parallax-correct from the gun's own
      // position) — the same technique fpsmode.js validated.
      hand.prop.getWorldPosition(_hgPos);          // r128: refreshes parent matrices itself
      // THE AIM, NOT THE LENS. These are the same vector right up until the
      // third-person frame is PINNED (CAM_TP_FIXED_ANGLE, systems/camera.js),
      // where the camera deliberately holds its resting angle and vertical look
      // drives the GUN instead. Reading the lens quaternion there locks the
      // barrel to the horizon while the rounds, the acquire cone and the
      // reticle all follow cam.pitch — a man firing level at a helicopter above
      // his head. fpsmode's legacy carried-gun path has taken aimForward() for
      // exactly this reason and left this one, which is the prop you actually
      // see in the city and the prison, still on the lens.
      if (CBZ.playerAimDir) CBZ.playerAimDir(_hgDir);
      else _hgDir.set(0, 0, -1).applyQuaternion(CBZ.camera.quaternion);
      _hgTarget.copy(CBZ.camera.position).addScaledVector(_hgDir, 120);
      _hgDir.copy(_hgTarget).sub(_hgPos).normalize();
      reloadAimBlend(rl, ch, _hgDir);   // …unless it is being reloaded
      // Physics wins over a point-blank aim ray: when crouched/prone beside a
      // slope, the crosshair may be below the muzzle's physically possible
      // line. Keep the bullet ray authoritative, but do not render half the gun
      // inside the ground. The shared solver samples hand→muzzle, not just the
      // floor under the hand.
      if ((!CBZ.CONFIG || CBZ.CONFIG.TP_GUN_GROUND_CLEAR !== false) &&
          hand.len > 0 && CBZ.weaponPhysics && CBZ.weaponPhysics.clearDirection) {
        CBZ.weaponPhysics.clearDirection(_hgPos, _hgDir, hand.len, MUZZLE_CLEAR);
      }
      _hgMat.lookAt(_hgZero, _hgDir, _hgUp);       // -Z along the aim dir = barrel on target
      _hgWorldQ.setFromRotationMatrix(_hgMat);
      socket.getWorldQuaternion(_hgParentQ);
      hand.prop.quaternion.copy(_hgParentQ.invert()).multiply(_hgWorldQ);
      if (rl) {
        // roll the magwell toward the hand coming for it, and drop the muzzle
        hand.prop.rotateZ(rl.cant);
        hand.prop.rotateX(rl.dip);
      }
    } else {
      // LOW-READY (screenshot-diagnosed): the old socket-local pose pointed
      // the barrel straight down the lowered forearm — dead away from the
      // chase camera and buried inside the arm boxes, so from behind the gun
      // rendered as NOTHING (the owner's "can't see it in hand"). Orient in
      // WORLD space off the BODY's facing instead, like the barrel-lock:
      //   · long guns lie ACROSS the body (muzzle down-left past the hip —
      //     the Fortnite two-hand low carry; a 1.9u rifle breaks the body
      //     silhouette on both sides from any angle);
      //   · pistols hang muzzle-down BESIDE the right thigh, nudged outward
      //     so the flank shows at the silhouette edge from behind.
      // (a) a PITCHED torso does not aim the gun — see the note by PRONE_READY
      const groundClear = !CBZ.CONFIG || CBZ.CONFIG.TP_GUN_GROUND_CLEAR !== false;
      const pitched = groundClear && Math.abs(ch.body.rotation.x || 0) > PITCH_FREE;
      if (pitched) {
        _hgDir.copy(PRONE_READY).applyAxisAngle(_hgUpAxis, (ch.group && ch.group.rotation.y) || 0);
      } else {
        ch.body.getWorldQuaternion(_hgBodyQ);
        _hgDir.copy(lowReadyDir(hand.long)).applyQuaternion(_hgBodyQ);
      }
      // (b) the muzzle stays above the floor, whatever the stance or the slope
      if (groundClear && hand.len > 0 && CBZ.weaponPhysics && CBZ.weaponPhysics.clearDirection) {
        hand.prop.getWorldPosition(_hgPos);
        CBZ.weaponPhysics.clearDirection(_hgPos, _hgDir, hand.len, MUZZLE_CLEAR);
      } else if (groundClear && hand.len > 0 && CBZ.floorAt) {
        // Degrade path for a partial load without actorweapons.js's shared
        // physics owner. It keeps the old under-hand sample; the normal path
        // above additionally samples the muzzle and every point between.
        hand.prop.getWorldPosition(_hgPos);
        const yMin = (CBZ.floorAt(_hgPos.x, _hgPos.z) + MUZZLE_CLEAR - _hgPos.y) / hand.len;
        if (_hgDir.y < yMin) {
          const yT = yMin > 0.95 ? 0.95 : yMin;               // never past straight up
          const h = Math.sqrt(_hgDir.x * _hgDir.x + _hgDir.z * _hgDir.z) || 1e-4;
          const k = Math.sqrt(Math.max(0, 1 - yT * yT)) / h;  // keep the azimuth, lift the pitch
          _hgDir.set(_hgDir.x * k, yT, _hgDir.z * k);
        }
      }
      _hgMat.lookAt(_hgZero, _hgDir, _hgUp);
      _hgWorldQ.setFromRotationMatrix(_hgMat);
      socket.getWorldQuaternion(_hgParentQ);
      hand.prop.quaternion.copy(_hgParentQ.invert()).multiply(_hgWorldQ);
    }
    /* THE FIST ON THE GRIP (systems/gunhands.js CBZ.gunHold.fire): the body's
       right hand closes on this gun's own grip where the arm has it, and the
       gun is seated in that fist. Presenting, the barrel lock above is law and
       only the arm may give; at low ready the gun turns with the fist when the
       wrist would otherwise bend past what a wrist does. The ground-rest lift
       (character.js gunGroundRest) rides the arm, so the hand comes up with
       the gun instead of the gun leaving the hand. */
    if (CBZ.gunHold && hand.prop.visible) {
      CBZ.gunHold.fire(ch, hand.prop, presenting, ch._gunRestY || 0);
    }
  }
  CBZ.tpHandWeaponRelock = aimHandProp;

  /* THE DRAWN GUN, for anything that has to reason about where it physically
     ended up this frame rather than where the pose meant to put it. This
     module is the one owner of that prop and of its final world orientation,
     so it is the one place that can answer honestly. Null unless a weapon is
     actually visible in the third-person hand.
     Consumer: systems/gunhands.js (support-hand IK + the reload animation). */
  CBZ.tpHandWeapon = function () {
    return mounts.hand.prop && mounts.hand.prop.visible && mounts.hand.prop.parent
      ? mounts.hand.prop : null;
  };
})();
