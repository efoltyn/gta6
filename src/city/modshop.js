/* ============================================================
   city/modshop.js — THE MOD GARAGE / WAR-MACHINE WORKSHOP.

   WHY (why-first law): the city already has a CHOP SHOP, but the chop shop
   only ever DELETES a car — you drive a ride in and it vanishes for cash.
   That's the whole reason the player never keeps a good car: there's no
   in-world reason to. This garage is that reason. You drive your car into a
   second bay alongside the chop shop and instead of cutting it up you turn it
   into a WAR MACHINE you want to keep:

     • SELL          — same payout math as the chop shop (a fair-market exit).
     • RESPRAY       — repaint + restyle (cheap heat-shedding cosmetic).
     • ARMOR "black shields" — matte-black bolt-on plates along the doors,
                       hood and grille that SHRUG bullets/rams (but NOT
                       explosives — an RPG/C4 stays the counter, per armored.js).
     • ROCKET BOOSTER — a rear nozzle + a [Shift] velocity burst with a
                       recharge meter, for escapes and ramming.
     • ROOF TURRET   — an aimable MG on the roof. It YAWS toward where the
                       camera looks; hold left-click to hitscan-fire (tracer,
                       damages the first ped/car hit). Firing = a crime.
     • ROCKET LAUNCHER — twin hood pods; left-click (or [R] to toggle which
                       weapon fires) launches a REAL missile via the exact
                       aircraft.js cityFireMissile chain. Finite ammo,
                       resupplied at the shop.
     • PERFORMANCE   — bumps the car's handling-feel (accel/top/grip) so a
                       war machine also DRIVES like one.

   The aim is the CAMERA forward (decoupled from the car heading) so you can
   drive one way and shoot another — the GTA weaponized-vehicle feel.

   DESIGN / SAFETY:
     • All mod state lives on the car object (car.mods) so it survives the
       instance; applyMods(car) rebuilds the child meshes from that state,
       which is MP-safe (a puppet car re-dresses from its own mods record).
     • Attachments are CHILD MESHES on car.group — we NEVER touch the
       playercars.js geometry. They rotate with the car for free.
     • cityDamageCar is wrapped ONCE (idempotent guard) to apply the armor
       multiplier — mirrors armored.js exactly. Explosives bypass it (they
       route through cityExplosion), so RPG/C4 stays a hard counter.
     • Everything gates g.mode==='city'; jail / disaster-survival never run a
       line. Every cross-module call is feature-detected.
     • The shop is a driving:true interaction zone at the chop shop's second
       bay (buildings.js stamps building.modZone); opening shows an HTML menu.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  if (!g) return;

  // deterministic LCG (project convention: never Math.random()) — used only
  // for the respray colour pick below.
  let _s = 90121;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  // ---- tuning ---------------------------------------------------------------
  const TUNE = {
    armorMul: { light: 0.5, heavy: 0.2 },   // fraction of bullet/ram damage taken
    boostBurst: 22,           // velocity added (m/s) over the burst
    boostDur: 0.6,            // seconds of burst
    boostRecharge: 2.5,       // seconds to refill
    turretCD: 0.1,            // seconds between turret shots
    turretDmgPed: 34,         // hitscan damage to a ped
    turretDmgCar: 26,         // hitscan damage to a car
    turretRange: 90,
    launcherCD: 0.9,          // seconds between rockets
    launcherAmmoMax: 12,
    crimeShots: 120,          // CBZ.cityCrime weight for opening fire
    // ---- THE WEDGE (hydraulic ram blade) ----
    wedgeMinSpeed: 11,        // m/s — below this the blade just shoves like any bumper
    wedgeReach: 1.6,          // blade reach beyond the nose (scoop trigger distance)
    wedgeCone: 0.45,          // dot(dirToVictim, forward) must exceed this (nose-mounted)
    wedgeLaunchDmg: 30,       // engine damage on the scoop (plus a speed term)
    wedgeLandDmg: 46,         // extra slam damage when the flipped car lands
    wedgeGravity: 24,         // m/s² for the flip arc
    wedgeArmor: 0.3,          // the plow soaks crash energy for the rammer (car.armor floor)
  };

  // tiered prices (gated on cash). Sell has no price (it pays YOU).
  const PRICE = {
    respray:   1200,
    armor:    { light: 6500, heavy: 14000 },
    booster:   9000,
    turret:    18000,
    launcher:  26000,
    launcherAmmo: 4000,       // a full resupply
    perf:     { 1: 5000, 2: 11000, 3: 20000 },
    wedge:     24000,
    glow:      1500,
  };

  // underglow colour menu (name → hex). One shared additive material per colour.
  const GLOW_COLORS = { violet: 0x8a2be2, cyan: 0x22d3ee, red: 0xff2d2d, lime: 0x7cfc00 };
  const glowMats = {};

  /* ============================================================
     THE BOLT-ONS, BUILT LIKE PARTS (2026-10-31, Opus 5.5). What was here:
     every mod a handful of unit boxes hung at fractions of the car's
     bounding box — the armour a black slab beside each door, the
     supercharger a grey brick on the hood, the wing a plank. What is here:
     the same mods as real hardware, FITTED to the body they are bolted to.
     The fit reads the car's own numbers: its body context (the slim partCtx
     every lofted body publishes: nose and tail planes, the bonnet and deck
     heights, cowl and deck stations, belt line, roof) and falls back to the
     bounding dims on a body without one (the trucks).
       armour    plated door skins with bolt rows, window grilles (bars in a
                 frame), a ribbed hood plate, a tubular bull bar with uprights
                 and a skid plate; heavy adds a roof cage
       wedge     a ribbed plow blade raked over the nose, chevroned hazard
                 edge, a steel cutting lip, side wings, two hydraulic rams
                 with chrome pistons
       perf      1: quad exhaust tips (rolled lips, sooted throats)
                 2: + a finned front-mount intercooler with its pipes, louvred
                    hood vents
                 3: + a polished roots blower with a butterfly scoop through
                    the hood, and a GT wing on swan-neck uprights with
                    endplates and a gurney
       booster   twin bell nozzles with throats and cooling rings on a frame
       turret    a ring mount, a gun cradle with cooling jacket and flash
                 hider, an ammo can and a gunner's shield
       launcher  two seven-tube rocket pods on rails with their fins
     Handles unchanged: turret.userData.muzzle, launcher.userData.muzzles,
     booster.userData.flames (the per-frame loops read these). Static parts
     are merged per material inside the mod root (one draw per material). */
  let MAT = null;
  function assets() {
    if (MAT) return MAT;
    const K = CBZ.cityCarKit;
    const role = function (key, r, col, o) {
      if (K && K.roleMat) return K.roleMat("mod-" + key, r, col, o);
      const m = new THREE.MeshLambertMaterial({ color: col }); m._shared = true; return m;
    };
    MAT = {
      plate:  role("plate", "plastic", 0x24272c),
      plateE: role("plateE", "plastic", 0x3a3f46),
      metal:  role("metal", "plastic", 0x41464d),
      barrel: role("barrel", "plastic", 0x16181b),
      soot:   role("soot", "plastic", 0x0b0b0c),
      nozzle: role("nozzle", "plastic", 0x5b5f66),
      flame:  new THREE.MeshBasicMaterial({ color: 0xffae3a }),
      pod:    role("pod", "plastic", 0x3c4a3a),
      tip:    new THREE.MeshBasicMaterial({ color: 0xff6a3a }),
      hazard: role("hazard", "plastic", 0xe7c11f),
      chrome: (K && K.chromeMat) ? K.chromeMat() : role("chrome", "plastic", 0xd7dde4),
      alu:    role("alu", "plastic", 0xb9c0c7),
      carbon: role("carbon", "plastic", 0x1d1f22),
    };
    for (const k in MAT) MAT[k]._shared = true;
    return MAT;
  }
  function shape() { return CBZ.cityCarKit && CBZ.cityCarKit.shape; }

  // ---- the fit: THIS car's body numbers (lofted partCtx, else its dims) -------
  function fitOf(car, dims) {
    const v = car && car.group && car.group.userData && car.group.userData.carVisual;
    const c = (v && v.userData && v.userData.partCtx) || null;
    const hl = dims.length / 2, hw = dims.width / 2, h = dims.height;
    const f = {
      hw: hw, hl: hl, h: h,
      front: c && c.frontZ != null ? c.frontZ : hl,
      rear: c && c.rearZ != null ? c.rearZ : -hl,
      noseTop: c && c.noseTopY != null ? c.noseTopY : h * 0.55,
      tailTop: c && c.tailTopY != null ? c.tailTopY : h * 0.6,
      base: c && c.baseY != null ? c.baseY : 0.3,
      belt: c && c.beltY != null ? c.beltY : h * 0.62,
      roof: c && c.roofY != null ? c.roofY : h,
      roofZ: c && c.roofZ != null ? c.roofZ : -dims.length * 0.04,
      roofW: c && c.roofW ? c.roofW : dims.width * 0.7,
      roofLen: c && c.roofLen ? c.roofLen : dims.length * 0.36,
      cowl: c && c.zCowl != null ? c.zCowl : hl * 0.35,
      deck: c && c.zDeck != null ? c.zDeck : -hl * 0.55,
    };
    // the hood runs from the cowl to just short of the nose; the doors span the cabin
    f.hoodLen = Math.max(0.5, f.front - 0.18 - f.cowl);
    f.hoodZ = f.cowl + f.hoodLen / 2;
    f.hoodY = Math.max(f.noseTop, f.belt - 0.08);
    f.doorZ0 = f.deck + 0.1; f.doorZ1 = f.cowl - 0.05;
    return f;
  }

  // ---- one draw per material: bake the root's static meshes ------------------
  function mergeStatic(root) {
    const byMat = new Map();
    root.children.slice().forEach(function (m) {
      if (!m.isMesh || m.children.length || !m.geometry || !m.geometry.attributes.position) return;
      (byMat.get(m.material) || byMat.set(m.material, []).get(m.material)).push(m);
    });
    const v = new THREE.Vector3(), nm = new THREE.Matrix3();
    byMat.forEach(function (list, mat) {
      if (list.length < 2) return;
      let n = 0;
      const geos = list.map(function (m) { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry; n += g.attributes.position.count; m.updateMatrix(); return [g, m.matrix]; });
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      let o = 0;
      geos.forEach(function (gm) {
        const g = gm[0], M4 = gm[1], P = g.attributes.position, N = g.attributes.normal;
        nm.getNormalMatrix(M4);
        for (let i = 0; i < P.count; i++, o += 3) {
          v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(M4); pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
          if (N) { v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize(); nor[o] = v.x; nor[o + 1] = v.y; nor[o + 2] = v.z; }
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      geo.computeBoundingSphere();
      const merged = new THREE.Mesh(geo, mat);
      merged.castShadow = false;
      root.add(merged);
      list.forEach(function (m) {
        root.remove(m);
        if (m.geometry && !m.geometry._shared && m.geometry.dispose) m.geometry.dispose();   // an earlier merge
      });
    });
  }

  // ---- dims of THIS car's visual (defensive — many fallbacks) ----------------
  function carDims(car) {
    let d = car && car._visualDims;
    if (!d && car && car.group && car.group.userData) {
      const v = car.group.userData.carVisual;
      d = (v && v.userData && v.userData.vehicleDims) || car.group.userData.vehicleDims;
    }
    d = d || (car && car.dims) || null;
    return {
      width:  (d && d.width)  || 2.0,
      length: (d && d.length) || 4.4,
      height: (d && d.height) || 1.5,
    };
  }

  // ---- find / create the attachment root on the car.group --------------------
  // One group holds every bolt-on so applyMods can wipe + rebuild cleanly.
  function modRoot(car, make) {
    const grp = car && car.group;
    if (!grp) return null;
    let root = grp.userData && grp.userData._modRoot;
    if (root && root.parent !== grp) root = null;   // a visual swap orphaned it
    if (!root && make) {
      root = new THREE.Group();
      root.userData._modRoot = true;
      grp.add(root);
      grp.userData._modRoot = root;
    }
    return root || null;
  }
  function clearModRoot(car) {
    const grp = car && car.group; if (!grp) return;
    const root = grp.userData && grp.userData._modRoot;
    if (root) {
      root.traverse(function (o) {
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) o.geometry.dispose();
      });
      if (root.parent) root.parent.remove(root);
      grp.userData._modRoot = null;
    }
  }

  // ============================================================
  // BUILD each attachment (local space: +z = nose, +y = up).
  // ============================================================
  function buildArmor(root, f, tier) {
    const M = assets(), S = shape();
    const heavy = tier === "heavy";
    const th = heavy ? 0.035 : 0.025;
    const z0 = f.doorZ0, z1 = f.doorZ1, zm = (z0 + z1) / 2;
    const yLo = f.base + 0.12, yHi = f.belt - 0.03;
    [-1, 1].forEach(function (s) {
      const x = s * (f.hw + 0.005);
      // door skin plate + its bolt rows
      S.RBX(root, M.plate, x, x + s * th, yLo, yHi, z0, z1, 0.012);
      [yLo + 0.05, yHi - 0.05].forEach(function (y) {
        for (let z = z0 + 0.08; z < z1 - 0.04; z += 0.16) S.CYLX(root, M.plateE, 0.014, 0.012, x + s * (th + 0.004), y, z, "x", 6);
      });
      S.RBX(root, M.plateE, x + s * th, x + s * (th + 0.012), yLo, yHi, zm - 0.015, zm + 0.015, 0.004);
      // window grille: a frame and vertical bars over the side glass
      // (the side glass leans in: bars run from the belt out at the door to
      // the roof rail in at the greenhouse, a hand's width off the glass)
      const gx0 = s * (f.hw - 0.02), gx1 = s * (f.roofW / 2 + 0.05);
      const gy0 = f.belt + 0.02, gy1 = f.roof - 0.08;
      if (gy1 - gy0 > 0.12) {
        S.rod(root, M.metal, [gx0, gy0, z0 + 0.1], [gx0, gy0, z1 - 0.1], 0.016);
        S.rod(root, M.metal, [gx1, gy1, z0 + 0.15], [gx1, gy1, z1 - 0.2], 0.016);
        for (let z = z0 + 0.16; z < z1 - 0.18; z += 0.11) S.rod(root, M.metal, [gx0, gy0, z], [gx1, gy1, z], 0.009, 0.009, 6);
      }
    });
    // ribbed hood plate following the bonnet
    S.RBX(root, M.plate, -f.hw * 0.78, f.hw * 0.78, f.hoodY + 0.005, f.hoodY + 0.005 + th, f.hoodZ - f.hoodLen * 0.44, f.hoodZ + f.hoodLen * 0.44, 0.01);
    [-0.4, 0, 0.4].forEach(function (k) {
      S.RBX(root, M.plateE, k * f.hw - 0.025, k * f.hw + 0.025, f.hoodY + th, f.hoodY + th + 0.025, f.hoodZ - f.hoodLen * 0.4, f.hoodZ + f.hoodLen * 0.4, 0.008);
    });
    // tubular bull bar on two uprights, skid plate under the nose
    const zb = f.front + 0.16, yb0 = f.base + 0.05, yb1 = Math.max(f.noseTop, f.base + 0.6) + 0.05;
    [-1, 1].forEach(function (s) {
      S.rod(root, M.metal, [s * f.hw * 0.55, yb0, zb], [s * f.hw * 0.55, yb1, zb], 0.035);
      S.rod(root, M.metal, [s * f.hw * 0.55, yb1, zb], [s * f.hw * 0.25, yb1 + 0.06, zb + 0.02], 0.035);
      S.rod(root, M.metal, [s * f.hw * 0.55, yb0 + 0.08, zb], [s * f.hw * 0.55, yb0 + 0.08, zb - 0.22], 0.03);
    });
    S.rod(root, M.metal, [-f.hw * 0.25, yb1 + 0.06, zb + 0.02], [f.hw * 0.25, yb1 + 0.06, zb + 0.02], 0.035);
    S.rod(root, M.metal, [-f.hw * 0.75, yb0 + 0.12, zb + 0.02], [f.hw * 0.75, yb0 + 0.12, zb + 0.02], 0.04);
    S.rod(root, M.metal, [-f.hw * 0.55, (yb0 + yb1) / 2, zb], [f.hw * 0.55, (yb0 + yb1) / 2, zb], 0.03);
    S.RBX(root, M.plate, -f.hw * 0.7, f.hw * 0.7, yb0 - 0.04, yb0 + 0.0, f.front - 0.3, zb + 0.04, 0.01);
    if (heavy) {
      // roof cage: a rail frame round the roof on four posts
      const rw = f.roofW / 2 + 0.03, ry = f.roof + 0.1, rz0 = f.roofZ - f.roofLen * 0.42, rz1 = f.roofZ + f.roofLen * 0.42;
      [[-rw, rz0], [rw, rz0], [-rw, rz1], [rw, rz1]].forEach(function (p) { S.rod(root, M.metal, [p[0], f.roof - 0.01, p[1]], [p[0], ry, p[1]], 0.022); });
      S.rod(root, M.metal, [-rw, ry, rz0], [rw, ry, rz0], 0.025); S.rod(root, M.metal, [-rw, ry, rz1], [rw, ry, rz1], 0.025);
      S.rod(root, M.metal, [-rw, ry, rz0], [-rw, ry, rz1], 0.025); S.rod(root, M.metal, [rw, ry, rz0], [rw, ry, rz1], 0.025);
      for (let i = 1; i < 4; i++) { const z = rz0 + (rz1 - rz0) * i / 4; S.rod(root, M.metal, [-rw, ry, z], [rw, ry, z], 0.016); }
      S.RBX(root, M.plate, -rw + 0.04, rw - 0.04, ry - 0.03, ry - 0.01, rz1 - 0.3, rz1, 0.01);
    }
    mergeStatic(root);
  }

  function buildBooster(root, f) {
    const M = assets(), S = shape();
    const grp = new THREE.Group();
    grp.userData._booster = true;
    const y = Math.max(f.base + 0.25, f.tailTop - 0.1), z = f.rear - 0.12;
    // the frame the bells hang on
    S.RBX(grp, M.metal, -f.hw * 0.62, f.hw * 0.62, y - 0.03, y + 0.03, z + 0.02, z + 0.18, 0.01);
    const flames = [];
    [-1, 1].forEach(function (sx) {
      const x = sx * f.hw * 0.36;
      S.CYLX(grp, M.metal, 0.11, 0.16, x, y, z - 0.03, "z", 16);                // throat housing
      S.CYLX(grp, M.nozzle, 0.12, 0.42, x, y, z - 0.30, "z", 22, 0.24, true);   // bell (open)
      S.CYLX(grp, M.soot, 0.115, 0.40, x, y, z - 0.29, "z", 22, 0.23, true);    // sooted inner
      [-0.18, -0.36].forEach(function (dz) { S.CYLX(grp, M.chrome, 0.15 + (-dz) * 0.22, 0.025, x, y, z + dz, "z", 22); });
      const flame = CBZ.createRocketPlume
        ? CBZ.createRocketPlume({ name: "car-rocket-booster", lightRange: 6 })
        : new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 8), M.flame);
      if (!(flame.userData && flame.userData.rocketPlume)) flame.rotation.x = -Math.PI / 2;
      flame.position.set(x, y, z - 0.56);
      flame.visible = false;
      grp.add(flame);
      flames.push(flame);
    });
    grp.userData.flames = flames;
    root.add(grp);
    return grp;
  }

  function buildTurret(root, f) {
    const M = assets(), S = shape();
    const grp = new THREE.Group();          // yaws each frame
    grp.userData._turret = true;
    grp.position.set(0, f.roof + 0.02, f.roofZ);
    // ring mount + pedestal
    S.CYLX(grp, M.metal, 0.36, 0.06, 0, 0.03, 0, "y", 24);
    S.CYLX(grp, M.plateE, 0.30, 0.04, 0, 0.08, 0, "y", 24);
    S.CYLX(grp, M.metal, 0.07, 0.2, 0, 0.2, 0, "y", 12);
    // cradle + receiver + barrel with cooling jacket and flash hider (local +z)
    S.RBX(grp, M.metal, -0.12, 0.12, 0.26, 0.38, -0.30, 0.22, 0.02);
    S.RBX(grp, M.barrel, -0.09, 0.09, 0.30, 0.44, -0.26, 0.20, 0.02);
    S.CYLX(grp, M.barrel, 0.055, 0.42, 0, 0.36, 0.42, "z", 14);
    S.CYLX(grp, M.metal, 0.07, 0.3, 0, 0.36, 0.36, "z", 14);
    for (let i = 0; i < 4; i++) S.CYLX(grp, M.soot, 0.072, 0.015, 0, 0.36, 0.25 + i * 0.07, "z", 14);
    S.CYLX(grp, M.barrel, 0.04, 0.5, 0, 0.36, 0.86, "z", 12);
    S.CYLX(grp, M.metal, 0.05, 0.08, 0, 0.36, 1.12, "z", 12);
    // spade grips, ammo can, the shield
    [-1, 1].forEach(function (s) { S.rod(grp, M.barrel, [s * 0.06, 0.32, -0.30], [s * 0.06, 0.40, -0.40], 0.018); });
    S.RBX(grp, M.pod, 0.12, 0.30, 0.24, 0.42, -0.14, 0.12, 0.015);
    S.RBX(grp, M.plate, -0.36, 0.36, 0.20, 0.70, 0.12, 0.16, 0.02);
    S.RBX(grp, M.soot, -0.08, 0.08, 0.40, 0.48, 0.115, 0.165, 0.01);
    // muzzle anchor (worldpos read for tracers/hitscan origin)
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0.36, 1.18); grp.add(muzzle);
    grp.userData.muzzle = muzzle;
    mergeStatic(grp);
    root.add(grp);
    return grp;
  }

  function buildLauncher(root, f) {
    const M = assets(), S = shape();
    const grp = new THREE.Group();
    grp.userData._launcher = true;
    const muzzles = [];
    const y = f.hoodY + 0.2, zc = f.hoodZ;
    [-1, 1].forEach(function (sx) {
      const x = sx * f.hw * 0.58;
      // rail and mount
      S.RBX(grp, M.metal, x - 0.05, x + 0.05, f.hoodY, y - 0.12, zc - 0.2, zc + 0.2, 0.01);
      // the pod: a hex body with seven tubes looking out of its face
      S.put(grp, S.loftGeo([
        { z: zc - 0.48, y: y, hw: 0.15, hh: 0.14, p: 2.6 },
        { z: zc + 0.40, y: y, hw: 0.15, hh: 0.14, p: 2.6 },
      ], 12), M.pod);
      const tubes = [[0, 0]].concat([0, 1, 2, 3, 4, 5].map(function (i) { const a = i * Math.PI / 3; return [Math.cos(a) * 0.085, Math.sin(a) * 0.085]; }));
      tubes.forEach(function (t) {
        S.CYLX(grp, M.metal, 0.034, 0.06, x + t[0], y + t[1], zc + 0.42, "z", 10);
        S.CYLX(grp, M.soot, 0.026, 0.062, x + t[0], y + t[1], zc + 0.43, "z", 10);
      });
      S.CYLX(grp, M.tip, 0.024, 0.02, x, y, zc + 0.455, "z", 8);
      // fins at the tail
      [[0.17, 0], [-0.17, 0], [0, 0.16]].forEach(function (d) {
        S.RBX(grp, M.plateE, x + d[0] - (d[0] ? 0.0 : 0.008), x + d[0] + (d[0] ? Math.sign(d[0]) * 0.06 : 0.008), y + d[1] - (d[1] ? 0 : 0.008), y + d[1] + (d[1] ? 0.06 : 0.008), zc - 0.48, zc - 0.30, 0.004);
      });
      const muzzle = new THREE.Object3D();
      muzzle.position.set(x, y, zc + 0.6);
      grp.add(muzzle);
      muzzles.push(muzzle);
    });
    grp.userData.muzzles = muzzles;
    mergeStatic(grp);
    root.add(grp);
    return grp;
  }

  // THE WEDGE — a raked, ribbed plow blade over the nose (battering-ram
  // snowplow). Purely visual here; the flip physics live in the 37.7 step.
  function buildWedge(root, f) {
    const M = assets(), S = shape();
    const grp = new THREE.Group();
    grp.userData._wedge = true;
    const bw = f.hw * 2 * 1.12, bh = Math.max(0.55, f.noseTop - f.base + 0.25);
    const zb = f.front + 0.36, rake = 0.55;
    // the blade: a slab raked back, with vertical ribs behind it
    const blade = S.put(grp, S.loftGeo([
      { z: -0.03, y: 0, hw: bw / 2, hh: bh / 2, p: 10 },
      { z: 0.03, y: 0, hw: bw / 2, hh: bh / 2, p: 10 },
    ], 20), M.plate, 0, f.base + bh / 2 + 0.06, zb);
    blade.rotation.x = -rake;
    const yc = f.base + bh / 2 + 0.06;
    const bladeBase = [0, yc - Math.cos(rake) * bh / 2, zb + Math.sin(rake) * bh / 2];
    const bladeTop = [0, yc + Math.cos(rake) * bh / 2, zb - Math.sin(rake) * bh / 2];
    for (let i = -3; i <= 3; i++) {
      const x = i * bw / 7.5;
      S.bar(grp, M.plateE, [x, bladeBase[1] + 0.05, bladeBase[2] - 0.06], [x, bladeTop[1] - 0.04, bladeTop[2] - 0.05], 0.04, 0.08, 0.01);
    }
    // the hazard edge: yellow with black chevrons along the top
    S.bar(grp, M.hazard, [-bw / 2, bladeTop[1] + 0.03, bladeTop[2] + 0.04], [bw / 2, bladeTop[1] + 0.03, bladeTop[2] + 0.04], 0.12, 0.08, 0.01);
    for (let i = 0; i < 9; i++) {
      const x = -bw / 2 + 0.12 + i * (bw - 0.24) / 8;
      const c = S.put(grp, S.loftGeo([{ z: 0, y: 0, hw: 0.025, hh: 0.05, p: 8 }, { z: 0.01, y: 0, hw: 0.025, hh: 0.05, p: 8 }], 8), M.soot, x, bladeTop[1] + 0.005, bladeTop[2] + 0.058);
      c.rotation.set(-rake, 0, 0.6);
    }
    // the steel cutting lip
    S.RBX(grp, M.metal, -bw / 2, bw / 2, f.base - 0.02, f.base + 0.1, bladeBase[2] - 0.05, bladeBase[2] + 0.22, 0.02);
    [-1, 1].forEach(function (sx) {
      // side wings so struck cars slide UP the blade, not around it
      const wing = S.put(grp, rboxGeoM(0.05, bh * 0.8, 0.7, 0.015), M.plate, sx * (bw / 2 - 0.02), f.base + bh * 0.42, zb - 0.28);
      wing.rotation.y = sx * 0.35;
      // hydraulic rams: barrel to the chassis, chrome piston to the blade
      const a = [sx * f.hw * 0.55, f.base + 0.2, f.front - 0.15], b = [sx * f.hw * 0.55, f.base + bh * 0.5, zb - 0.05];
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      S.rod(grp, M.metal, a, mid, 0.055);
      S.rod(grp, M.chrome, mid, b, 0.03);
      S.CYLX(grp, M.metal, 0.06, 0.08, a[0], a[1], a[2], "x", 10);
    });
    mergeStatic(grp);
    root.add(grp);
    return grp;
  }
  function rboxGeoM(w, h, d, r) { return CBZ.cityCarKit.rboxGeo(w, h, d, r); }

  // PERFORMANCE bolt-ons — the money must be VISIBLE on the car:
  //   tier 1: quad exhaust tips
  //   tier 2: + a finned front-mount intercooler and louvred hood vents
  //   tier 3: + a roots blower and scoop through the hood, and a GT wing
  function buildPerf(root, f, tier) {
    const M = assets(), S = shape();
    const ty = f.base + 0.08, tz = f.rear - 0.06;
    [-1, 1].forEach(function (sx) {
      [0.30, 0.18].forEach(function (k) {
        const x = sx * f.hw * (k + 0.35);
        S.CYLX(root, M.chrome, 0.048, 0.24, x, ty, tz, "z", 18);
        S.CYLX(root, M.chrome, 0.056, 0.03, x, ty, tz - 0.12, "z", 18);
        S.CYLX(root, M.soot, 0.04, 0.03, x, ty, tz - 0.125, "z", 14);
      });
    });
    if (tier >= 2) {
      const iw = f.hw * 1.2, iy = f.base + 0.2, iz = f.front + 0.02;
      S.RBX(root, M.alu, -iw / 2, iw / 2, iy - 0.13, iy + 0.13, iz - 0.05, iz + 0.03, 0.01);
      for (let i = 0; i < 9; i++) { const y = iy - 0.11 + i * 0.0275; S.RBX(root, M.soot, -iw / 2 + 0.04, iw / 2 - 0.04, y - 0.004, y + 0.004, iz + 0.025, iz + 0.035, 0.002); }
      [-1, 1].forEach(function (sx) {
        S.RBX(root, M.alu, sx * iw / 2, sx * (iw / 2 + 0.06), iy - 0.15, iy + 0.15, iz - 0.06, iz + 0.04, 0.015);   // end tanks
        S.rod(root, M.alu, [sx * (iw / 2 + 0.03), iy + 0.1, iz - 0.03], [sx * (iw / 2 + 0.03), iy + 0.14, iz - 0.35], 0.035);
        // louvred vents on the hood
        const vx = sx * f.hw * 0.42, vz = f.hoodZ + f.hoodLen * 0.05;
        S.RBX(root, M.carbon, vx - f.hw * 0.17, vx + f.hw * 0.17, f.hoodY - 0.005, f.hoodY + 0.012, vz - f.hoodLen * 0.2, vz + f.hoodLen * 0.2, 0.01);
        for (let i = 0; i < 5; i++) {
          const z = vz - f.hoodLen * 0.16 + i * f.hoodLen * 0.08;
          S.RBX(root, M.soot, vx - f.hw * 0.14, vx + f.hw * 0.14, f.hoodY + 0.008, f.hoodY + 0.022, z - 0.012, z + 0.012, 0.004);
        }
      });
    }
    if (tier >= 3) {
      // the roots blower on its manifold, polished, with a butterfly scoop
      const bz = f.hoodZ - f.hoodLen * 0.08, by = f.hoodY;
      S.RBX(root, M.metal, -0.22, 0.22, by - 0.01, by + 0.06, bz - 0.3, bz + 0.3, 0.02);
      S.put(root, S.loftGeo([
        { z: bz - 0.26, y: by + 0.16, hw: 0.17, hh: 0.10, p: 3 },
        { z: bz + 0.26, y: by + 0.16, hw: 0.17, hh: 0.10, p: 3 },
      ], 20), M.chrome);
      for (let i = 0; i < 6; i++) { const z = bz - 0.22 + i * 0.088; S.RBX(root, M.alu, -0.18, 0.18, by + 0.06, by + 0.27, z - 0.008, z + 0.008, 0.004); }
      S.CYLX(root, M.metal, 0.08, 0.06, 0.18, by + 0.16, bz + 0.27, "z", 16);             // pulley snout
      S.RBX(root, M.carbon, -0.16, 0.16, by + 0.26, by + 0.42, bz - 0.12, bz + 0.18, 0.03);  // scoop
      S.RBX(root, M.soot, -0.13, 0.13, by + 0.28, by + 0.40, bz + 0.17, bz + 0.19, 0.01);
      [-0.06, 0.06].forEach(function (x) { S.RBX(root, M.chrome, x - 0.003, x + 0.003, by + 0.29, by + 0.39, bz + 0.165, bz + 0.18, 0.001); });
      // GT wing: swan-neck uprights from the deck, the plane, endplates, gurney
      const wz = f.rear + 0.32, wy = f.tailTop + 0.32, ww = f.hw * 2 * 0.94;
      [-1, 1].forEach(function (sx) {
        const x = sx * f.hw * 0.42;
        S.bar(root, M.carbon, [x, f.tailTop - 0.01, wz + 0.22], [x, wy + 0.06, wz + 0.04], 0.02, 0.10, 0.008);
        S.RBX(root, M.carbon, sx * (ww / 2), sx * (ww / 2 + 0.012), wy - 0.12, wy + 0.10, wz - 0.20, wz + 0.16, 0.01);
      });
      const wingG = S.loftGeo([
        { z: wz + 0.16, y: wy, hw: ww / 2, hh: 0.012, p: 2.2 },
        { z: wz + 0.04, y: wy + 0.025, hw: ww / 2, hh: 0.03, p: 2.2 },
        { z: wz - 0.14, y: wy + 0.04, hw: ww / 2, hh: 0.012, p: 2.2 },
      ], 16);
      S.put(root, wingG, M.carbon);
      S.RBX(root, M.soot, -ww / 2, ww / 2, wy + 0.04, wy + 0.075, wz - 0.16, wz - 0.13, 0.004);
    }
    mergeStatic(root);
  }
  // UNDERGLOW — one additive plane under the car; shared material per colour.
  function buildGlow(root, dims, colorName) {
    let mat = glowMats[colorName];
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: GLOW_COLORS[colorName] || GLOW_COLORS.violet,
        transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false,
      });
      mat._shared = true;
      glowMats[colorName] = mat;
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(dims.width + 0.9, dims.length + 1.1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.07;
    root.add(m);
    return m;
  }

  // ============================================================
  // APPLY: (re)build every saved mod from car.mods onto car.group.
  // ============================================================
  function applyMods(car) {
    if (!car || !car.group || !car.mods) return;
    clearModRoot(car);
    const root = modRoot(car, true);
    if (!root) return;
    const dims = carDims(car);
    const fit = fitOf(car, dims);          // THIS body's planes: parts sit on it, not on its bounding box
    const m = car.mods;
    // cache live handles on the car so the per-frame loop avoids a scene walk
    car._modFx = car._modFx || {};
    // each part on its own: one dressing failure must never cost the others,
    // and never the car (nor the perf reshape below)
    const dress = function (fn) { try { return fn(); } catch (e) { return null; } };
    if (shape()) {                         // no car kit on this page: nothing to bolt on with
      if (m.armor) dress(function () { buildArmor(root, fit, m.armor); });
      if (m.wedge) dress(function () { buildWedge(root, fit); });
      if (m.perf) dress(function () { buildPerf(root, fit, m.perf | 0); });
      if (m.booster) car._modFx.booster = dress(function () { return buildBooster(root, fit); });
      if (m.turret) car._modFx.turret = dress(function () { return buildTurret(root, fit); });
      if (m.launcher) car._modFx.launcher = dress(function () { return buildLauncher(root, fit); });
    }
    if (m.glow) car._modFx.glow = dress(function () { return buildGlow(root, dims, m.glow); });
    // a respray / [C] style-cycle rebuilds car._playerCarFeel from the new
    // style's stock FEEL table (playercars.js) — re-assert the perf reshape
    // on top so a built motor doesn't quietly revert to stock after a paint job.
    try { if (m.perf) applyPerf(car); } catch (e) { /* never break the car */ }
  }
  CBZ.cityApplyCarModsRebuild = applyMods;   // public: re-dress after a visual swap / MP spawn

  // single mod application (from the shop menu)
  function cityApplyCarMod(car, modId, tier) {
    if (!car || !car.group) return false;
    car.mods = car.mods || {};
    const m = car.mods;
    switch (modId) {
      case "armor":    m.armor = (tier === "heavy") ? "heavy" : "light"; break;
      case "booster":  m.booster = true; break;
      case "turret":   m.turret = true; break;
      case "launcher": m.launcher = m.launcher || { ammo: 0 }; m.launcher.ammo = TUNE.launcherAmmoMax; break;
      case "perf":     m.perf = Math.max(m.perf || 0, tier | 0 || 1); applyPerf(car); break;
      case "wedge":    m.wedge = true; car.armor = Math.max(car.armor || 0, TUNE.wedgeArmor); break;
      case "glow":     m.glow = (GLOW_COLORS[tier] != null) ? tier : "violet"; break;
      case "paint":    m.paint = tier || m.paint; break;
      default: return false;
    }
    applyMods(car);
    return true;
  }
  CBZ.cityApplyCarMod = cityApplyCarMod;

  // PERFORMANCE: bump the published handling-feel (vehicles.js reads
  // car._playerCarFeel for accel/top/grip) AND reshape the actual per-gear
  // torque-band curve vehicles.js's gearTorqueMul() reads (car._perfGearTorque
  // — see vehicles.js CBZ.cityGearTorqueBase). A flat accel scalar makes every
  // gear "feel faster" by the same amount everywhere in its band; a Stage 3
  // build should also CHANGE the shape — less of a low-end dip, a higher and
  // longer-held peak, and the fall-off near redline pushed later — so shifting
  // through a built motor reads differently than a stock one, not just quicker.
  function applyPerf(car) {
    const tier = (car.mods && car.mods.perf) | 0;
    if (!tier) return;
    const base = car._perfBaseFeel || car._playerCarFeel || (CBZ.cityPlayerCarFeel && CBZ.cityPlayerCarFeel(car.detailStyle)) || null;
    if (!base) return;
    if (!car._perfBaseFeel) car._perfBaseFeel = Object.assign({}, base);
    const k = 1 + tier * 0.16;                       // +16% per tier
    const f = Object.assign({}, car._perfBaseFeel);
    if (f.accel != null) f.accel *= k;
    if (f.top != null) f.top *= (1 + tier * 0.1);
    if (f.grip != null) f.grip *= (1 + tier * 0.06);
    f._perfTier = tier;          // marker: promote/restyle resets the feel — we re-assert off this
    car._playerCarFeel = f;
    reshapeGearTorque(car, tier);
  }
  // build a per-tier RESHAPED torque-band table from vehicles.js's base curve:
  //   • raise the low-end (less of a soft-idle dip — a built motor pulls
  //     harder right off the bottom of the band),
  //   • raise + flatten the mid/peak (more of the band sits near peak torque),
  //   • push the fall-off later (keypoint that used to sit at the gear's END
  //     moves outward, so the curve stays fuller deeper into the redline).
  // Computed once per tier change (cached on the car) — zero per-frame cost.
  function reshapeGearTorque(car, tier) {
    const baseTable = CBZ.cityGearTorqueBase;
    if (!baseTable) return;   // vehicles.js not loaded (headless/order issue) — flat scalar still applied above
    const lowBoost = 1 + tier * 0.05, peakBoost = 1 + tier * 0.07, fallEase = tier * 0.05;
    car._perfGearTorque = baseTable.map(function (curve) {
      return curve.map(function (pt, i) {
        const t = pt[0], mul = pt[1];
        // points past the curve's own peak (mul below the curve's max) get the
        // fall-off softened toward the peak value instead of dropping as hard.
        const peak = Math.max.apply(null, curve.map(function (p) { return p[1]; }));
        const isFalling = i === curve.length - 1 || (mul < peak && t > curve[Math.max(0, i - 1)][0]);
        let m = mul * (t < 0.25 ? lowBoost : peakBoost);
        if (isFalling && mul < peak) m = mul + (peak - mul) * fallEase;
        return [t, Math.min(1.15, m)];
      });
    });
  }

  // ============================================================
  // RESTORE: re-dress a freshly-spawned car from a garage record
  // ({ name, color, mods }). Used by realestate.js retrieve (and safe for any
  // future spawner). Old string records are up-converted by the caller.
  // ============================================================
  CBZ.cityRestoreCarMods = function (car, rec) {
    if (!car || !rec) return car;
    if (rec.color != null && rec.color !== car.color) {
      car.color = rec.color;
      // repaint via the public re-skin path (rebuilds the visual in car.color)
      const ud = car.group && car.group.userData;
      const style = (ud && ud.carStyle) || car.detailStyle;
      if (style && CBZ.citySetCarVisual) { try { CBZ.citySetCarVisual(car, style); } catch (e) { /* keep old paint */ } }
    }
    if (rec.mods) {
      try { car.mods = JSON.parse(JSON.stringify(rec.mods)); } catch (e) { car.mods = rec.mods; }
      if (car.mods.wedge) car.armor = Math.max(car.armor || 0, TUNE.wedgeArmor);
      car._perfBaseFeel = null;                 // fresh visual → fresh base feel
      if (car.mods.perf) applyPerf(car);
      applyMods(car);
    }
    return car;
  };

  // ============================================================
  // ARMOR: wrap cityDamageCar ONCE (idempotent), mirroring armored.js.
  // Explosives bypass this (they route through cityExplosion) so RPG/C4 stays
  // the counter. Everything that isn't a modded car passes straight through.
  // ============================================================
  function installDamageWrap() {
    const orig = CBZ.cityDamageCar;
    if (typeof orig !== "function" || orig._modWrapped) return;
    const wrapped = function (car, amount, opts) {
      let amt = amount;
      try {
        if (car && car.mods && car.mods.armor && g.mode === "city" && !car.dead) {
          const ram = !opts || (!opts.point && !opts.crumple);   // crash path passes no point
          // explosives DON'T arrive here as car-damage — but if a caller routes
          // a blast through here we still let it through unscaled (opts.blast).
          // ram and bullet both shrug equally here (the armor is omnidirectional);
          // `ram` is kept readable for future per-direction tuning.
          if (!(opts && opts.blast)) {
            void ram;
            amt = amount * (TUNE.armorMul[car.mods.armor] || 1);
          }
        }
      } catch (e) { /* never break the shared damage chain */ }
      return orig.call(this, car, amt, opts);
    };
    wrapped._modWrapped = true;
    // preserve any flags prior wrappers (armored.js) stamped so feature-detects
    // elsewhere keep working through our wrapper.
    wrapped._armoredWrapped = orig._armoredWrapped;
    wrapped._origArmored = orig._origArmored;
    wrapped._origMod = orig;
    CBZ.cityDamageCar = wrapped;
  }

  // PERF must survive re-entry SYNCHRONOUSLY: cityPromotePlayerCar (inside
  // cityEnterVehicle) resets car._playerCarFeel to the stock style feel, so we
  // re-compose the tier right after every enter — not a frame later (the
  // per-frame re-assert in the 12.2 loop stays as the restyle safety net).
  // Same idempotent wrap style as installDamageWrap.
  function installEnterWrap() {
    const orig = CBZ.cityEnterVehicle;
    if (typeof orig !== "function" || orig._modPerfWrapped) return;
    const wrapped = function (car) {
      const r = orig.apply(this, arguments);
      try {
        if (r && car && car.mods && car.mods.perf) { car._perfBaseFeel = null; applyPerf(car); }
      } catch (e) { /* never break entering a car */ }
      return r;
    };
    wrapped._modPerfWrapped = true;
    wrapped._origModPerf = orig;
    CBZ.cityEnterVehicle = wrapped;
  }

  // ============================================================
  // AIM: camera-forward direction (decoupled from car heading).
  // ============================================================
  const _camDir = new THREE.Vector3();
  function cameraForward() {
    const cam = CBZ.camera;
    if (cam && cam.getWorldDirection) {
      cam.getWorldDirection(_camDir);
      if (_camDir.lengthSq() > 1e-6) return _camDir;
    }
    // fallback: the player car's heading
    const car = liveCar();
    if (car) { _camDir.set(Math.sin(car.heading), 0, Math.cos(car.heading)); return _camDir; }
    _camDir.set(0, 0, 1);
    return _camDir;
  }

  function liveCar() {
    const P = CBZ.player;
    return (P && P.driving && P._vehicle) ? P._vehicle : null;
  }

  // ============================================================
  // TRACER pool (turret fire) — a few reused thin boxes.
  // ============================================================
  const tracers = [];
  let TRACER_GEO = null, TRACER_MAT = null;
  function fireTracer(x, y, z, dx, dy, dz, len) {
    if (!TRACER_GEO) {
      TRACER_GEO = new THREE.BoxGeometry(0.04, 0.04, 1);
      TRACER_MAT = new THREE.MeshBasicMaterial({ color: 0xffe27a });
      TRACER_GEO._shared = TRACER_MAT._shared = true;
    }
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!root) return;
    const t = new THREE.Mesh(TRACER_GEO, TRACER_MAT);
    t.position.set(x + dx * len * 0.5, y + dy * len * 0.5, z + dz * len * 0.5);
    t.scale.z = len;
    t.lookAt(x + dx * len, y + dy * len, z + dz * len);
    root.add(t);
    tracers.push({ mesh: t, life: 0.06 });
  }
  function stepTracers(dt) {
    for (let i = tracers.length - 1; i >= 0; i--) {
      const t = tracers[i];
      t.life -= dt;
      if (t.life <= 0) { if (t.mesh.parent) t.mesh.parent.remove(t.mesh); tracers.splice(i, 1); }
    }
  }

  // ============================================================
  // TURRET hitscan: ray from muzzle worldpos along camera dir; damage the
  // first ped/car hit (closest along the ray within a small lateral radius).
  // ============================================================
  const _muzW = new THREE.Vector3();
  function fireTurret(car) {
    const turret = car._modFx && car._modFx.turret;
    if (!turret || !turret.userData.muzzle) return;
    turret.userData.muzzle.getWorldPosition(_muzW);
    const dir = cameraForward();
    const ox = _muzW.x, oy = _muzW.y, oz = _muzW.z;
    const dx = dir.x, dy = dir.y, dz = dir.z;
    const R = TUNE.turretRange;
    let bestT = R, hitKind = null, hitObj = null, hx = 0, hy = 0, hz = 0;

    // helper: closest-approach test of a point to the ray
    function consider(px, py, pz, radius, kind, obj) {
      const rx = px - ox, ry = py - oy, rz = pz - oz;
      const along = rx * dx + ry * dy + rz * dz;
      if (along < 0.5 || along > bestT) return;
      const cx = ox + dx * along, cy = oy + dy * along, cz = oz + dz * along;
      const off = Math.hypot(px - cx, py - cy, pz - cz);
      if (off > radius) return;
      bestT = along; hitKind = kind; hitObj = obj; hx = px; hy = py; hz = pz;
    }

    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i]; if (!p || p.dead || !p.pos) continue;
      consider(p.pos.x, 1.0, p.pos.z, 1.0, "ped", p);
    }
    const cops = CBZ.cityCops || [];
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i]; if (!c || c.dead || !c.pos) continue;
      consider(c.pos.x, 1.0, c.pos.z, 1.0, "ped", c);
    }
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (!c || c === car || c.dead || !c.pos) continue;
      consider(c.pos.x, 0.9, c.pos.z, 1.6, "car", c);
    }

    const tlen = (hitKind ? bestT : R);
    fireTracer(ox, oy, oz, dx, dy, dz, tlen);
    if (CBZ.sfx) CBZ.sfx("hit");

    if (hitKind === "ped") {
      const p = hitObj;
      p.hp = (p.hp == null ? 100 : p.hp) - TUNE.turretDmgPed;
      if (p.hp <= 0) {
        if (CBZ.cityKillPed) CBZ.cityKillPed(p, { fromX: ox, fromZ: oz, attacker: (CBZ.city && CBZ.city.playerActor) || null, byPlayer: true, force: 6, fling: 5 }, "turret");
        else { p.dead = true; }
      } else if (CBZ.body && CBZ.body.hit) {
        const ndx = hx - ox, ndz = hz - oz, nl = Math.hypot(ndx, ndz) || 1;
        CBZ.body.hit(p, { dir: { x: ndx / nl, z: ndz / nl }, force: 4 });
      }
    } else if (hitKind === "car") {
      if (CBZ.cityDamageCar) CBZ.cityDamageCar(hitObj, TUNE.turretDmgCar, { byPlayer: true, point: { x: hx, y: hy, z: hz } });
    }
    if (CBZ.cityCrime) CBZ.cityCrime(TUNE.crimeShots, { type: "shots-fired", x: car.pos.x, z: car.pos.z });
  }

  // ============================================================
  // ROCKET LAUNCHER: real missile via aircraft.js cityFireMissile.
  // ============================================================
  function fireLauncher(car) {
    if (!CBZ.cityFireMissile) return;
    const m = car.mods && car.mods.launcher;
    if (!m || (m.ammo | 0) <= 0) {
      if (CBZ.city && CBZ.city.note) CBZ.city.note("Rocket pods empty, resupply at the mod garage.", 1.6);
      if (CBZ.sfx) CBZ.sfx("empty");
      return;
    }
    const L = car._modFx && car._modFx.launcher;
    const muzzles = (L && L.userData.muzzles) || [];
    car._modPodPick = ((car._modPodPick | 0) + 1) % Math.max(1, muzzles.length);
    const mz = muzzles[car._modPodPick];
    const dir = cameraForward();
    let fx, fy, fz;
    if (mz) { mz.getWorldPosition(_muzW); fx = _muzW.x; fy = _muzW.y; fz = _muzW.z; }
    else { fx = car.pos.x + dir.x * 2; fy = 1.4; fz = car.pos.z + dir.z * 2; }
    // nudge the spawn forward so it clears the car's own collider
    fx += dir.x * 1.2; fy += dir.y * 1.2; fz += dir.z * 1.2;
    const ok = CBZ.cityFireMissile(fx, fy, fz, dir.x, dir.y, dir.z, { byPlayer: true });
    if (ok) {
      m.ammo -= 1;
      if (CBZ.sfx) CBZ.sfx("whoosh");
      if (CBZ.shake) CBZ.shake(0.5);
      if (CBZ.cityCrime) CBZ.cityCrime(TUNE.crimeShots + 40, { type: "shots-fired", x: car.pos.x, z: car.pos.z });
      if (m.ammo <= 0 && CBZ.city && CBZ.city.note) CBZ.city.note("Last rocket away, pods empty.", 1.4);
    }
  }

  // ============================================================
  // INPUT: own keydown / mousedown handlers gated on driving.
  //   • [Shift]  → booster burst
  //   • [R]      → toggle active weapon (turret ⇄ launcher)
  //   • L-click  → fire the active weapon (hold for turret)
  // ============================================================
  let mouseDown = false;
  function activeWeapon(car) {
    // prefer the explicitly-toggled weapon if it exists; else whichever is fitted
    const m = car.mods || {};
    if (car._modWeapon === "launcher" && m.launcher) return "launcher";
    if (car._modWeapon === "turret" && m.turret) return "turret";
    if (m.turret) return "turret";
    if (m.launcher) return "launcher";
    return null;
  }

  addEventListener("keydown", function (e) {
    if (g.mode !== "city" || g.state !== "playing") return;
    const car = liveCar();
    if (!car || CBZ.cityMenuOpen || (CBZ.player && CBZ.player.dead)) return;
    const k = (e.key || "").toLowerCase();
    if ((k === "shift" || e.key === "Shift") && car.mods && car.mods.booster) {
      if (!e.repeat) startBoost(car);
      return;
    }
    if (k === "r" && !e.repeat && car.mods && car.mods.turret && car.mods.launcher) {
      car._modWeapon = (activeWeapon(car) === "turret") ? "launcher" : "turret";
      if (CBZ.city && CBZ.city.note) CBZ.city.note("Weapon: " + (car._modWeapon === "turret" ? "roof turret" : "rocket launcher"), 1.0);
      e.preventDefault();
    }
  });

  addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    if (g.mode !== "city" || g.state !== "playing") return;
    const car = liveCar();
    if (!car || CBZ.cityMenuOpen || (CBZ.player && CBZ.player.dead)) return;
    const w = activeWeapon(car);
    if (!w) return;
    mouseDown = true;
    if (w === "launcher") fireLauncherGated(car);   // single shot per click
  });
  addEventListener("mouseup", function (e) { if (e.button === 0) mouseDown = false; });

  function fireLauncherGated(car) {
    if ((car._modLaunchCD || 0) > 0) return;
    car._modLaunchCD = TUNE.launcherCD;
    fireLauncher(car);
  }

  // ---- booster physics -------------------------------------------------------
  function startBoost(car) {
    if ((car._boostReady == null ? 1 : car._boostReady) < 1) return;  // still recharging
    car._boostT = TUNE.boostDur;
    car._boostReady = 0;
    if (CBZ.sfx) CBZ.sfx("whoosh");
    if (CBZ.shake) CBZ.shake(0.4);
  }
  function stepBooster(car, dt) {
    // recharge
    if ((car._boostReady == null ? 1 : car._boostReady) < 1 && (car._boostT || 0) <= 0) {
      car._boostReady = Math.min(1, (car._boostReady || 0) + dt / TUNE.boostRecharge);
    }
    const fx = car._modFx && car._modFx.booster;
    const flames = fx && fx.userData.flames;
    if ((car._boostT || 0) > 0) {
      car._boostT -= dt;
      // push velocity along the heading (vehicles.js reads car.v + car.vx/vz)
      const add = TUNE.boostBurst * dt / TUNE.boostDur;
      car.v = (car.v || 0) + add;
      const fwdX = Math.sin(car.heading), fwdZ = Math.cos(car.heading);
      if (car.vx != null) car.vx += fwdX * add;
      if (car.vz != null) car.vz += fwdZ * add;
      if (flames) for (let i = 0; i < flames.length; i++) {
        if (!(CBZ.setRocketPlume && CBZ.setRocketPlume(flames[i], 1, (CBZ.now || performance.now()) * 0.001, 0.9, 0.72))) flames[i].visible = true;
      }
    } else if (flames) {
      for (let i = 0; i < flames.length; i++) {
        if (!(CBZ.setRocketPlume && CBZ.setRocketPlume(flames[i], 0, 0))) flames[i].visible = false;
      }
    }
  }

  // ---- turret aim + auto-fire while held -------------------------------------
  const _carPosW = new THREE.Vector3();
  function stepTurret(car, dt) {
    const t = car._modFx && car._modFx.turret;
    if (!t) return;
    // yaw the turret toward camera-forward, in the car-group's LOCAL frame
    const dir = cameraForward();
    const worldYaw = Math.atan2(dir.x, dir.z);
    const localYaw = worldYaw - (car.heading || 0);
    // ease toward target
    let cur = t.rotation.y;
    let diff = localYaw - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    t.rotation.y = cur + diff * Math.min(1, dt * 12);
    // fire while held (turret weapon active)
    car._modTurretCD = Math.max(0, (car._modTurretCD || 0) - dt);
    if (mouseDown && activeWeapon(car) === "turret" && car._modTurretCD <= 0 && !CBZ.cityMenuOpen) {
      car._modTurretCD = TUNE.turretCD;
      fireTurret(car);
    }
  }

  // ============================================================
  // THE WEDGE — flip physics. Runs at order 37.7: AFTER the AI traffic loop
  // (37) and the solid collision resolve (37.6) have written this frame's car
  // transforms, so the flip arc owns the FINAL pose (car.pos aliases
  // group.position, and those writers stomp y to 0 / rotation.y to heading).
  //
  // Lifecycle per victim:
  //   scoop  — player's wedge car at speed, victim inside the blade cone →
  //            launch: ai=false + abandoned=true (AI loop and traffic
  //            recyclers both leave such cars alone), damage ONCE through the
  //            public CBZ.cityDamageCar chain (opts tagged _wedgeHit so any
  //            wrapper can identify/idempote the impact).
  //   flight — ballistic arc + tumble (rollRate/pitchRate chosen so total
  //            rotation = π × halfTurns: odd → lands on its roof).
  //   land   — roof landing = wrecked/disabled (slam damage, stays a solid
  //            obstacle, pose re-asserted every frame); wheels landing =
  //            battered but alive, handed back to traffic with a spin-out.
  // ============================================================
  const flips = [];
  function wedgeVmag(car) {
    return Math.max(Math.abs(car.v || 0), Math.hypot(car.vx || 0, car.vz || 0));
  }
  // PRE-COLLISION speed sample (order 11.5 — right after the player drive at
  // 11, BEFORE resolveCars at 37.6). The solid-collision pass bleeds most of
  // the rammer's speed in the very frame first contact happens, so sampling
  // speed at 37.7 would read the post-crash value and the scoop would never
  // arm. This is the speed the blade actually ARRIVED with.
  CBZ.onUpdate(11.5, function () {
    if (g.mode !== "city" || g.state !== "playing") return;
    const car = liveCar();
    if (car && car.mods && car.mods.wedge) car._wedgePreV = wedgeVmag(car);
  });
  function stepWedgeScoop(car, dt) {
    const vmag = Math.max(wedgeVmag(car), car._wedgePreV || 0);
    if (vmag < TUNE.wedgeMinSpeed) return;
    const fx = Math.sin(car.heading || 0), fz = Math.cos(car.heading || 0);
    const myHalf = carDims(car).length / 2;
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c === car || c.dead || c.player || c._wedgeFlip) continue;
      if ((c._wedgeUntil || 0) > (CBZ.now || 0)) continue;
      const dx = c.pos.x - car.pos.x, dz = c.pos.z - car.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.001) continue;
      const cd = carDims(c);
      const reach = myHalf + Math.hypot(cd.length, cd.width) * 0.5 + TUNE.wedgeReach + vmag * dt;
      if (dist > reach) continue;
      if ((dx * fx + dz * fz) / dist < TUNE.wedgeCone) continue;   // not on the blade
      launchFlip(car, c, vmag, dx / dist, dz / dist);
    }
  }
  function launchFlip(rammer, victim, speed, dirx, dirz) {
    victim._wedgeFlip = true;
    victim._wedgeUntil = (CBZ.now || 0) + 4000;
    // park the AI: the loop skips !ai cars, recyclers skip abandoned ones —
    // from here until landing, the flip record owns this car's transform.
    victim.ai = false; victim.abandoned = true;
    victim.wreckT = 0; victim.spin = 0; victim.v = 0; victim.vx = 0; victim.vz = 0;
    victim.pullover = 0; victim.turning = null; victim.roadRageTarget = null;
    const vy0 = Math.min(13, 5.5 + speed * 0.28);
    const T = 2 * vy0 / TUNE.wedgeGravity;                 // ballistic flight time
    const halfTurns = speed > 24 ? 3 : 1;                  // fast ram = 1.5 flips; both land roof-down
    const rate = Math.PI * halfTurns / Math.max(0.25, T);
    // tumble about the axis that reads right for the contact: side hit → roll
    // along its own length; head-on/rear → end-over-end pitch.
    const vh = victim.heading || 0;
    const along = dirx * Math.sin(vh) + dirz * Math.cos(vh);
    const lat = dirx * Math.cos(vh) - dirz * Math.sin(vh);
    const f = {
      car: victim, y: 0, vy: vy0,
      vx: dirx * speed * 0.6, vz: dirz * speed * 0.6,
      pitch: 0, roll: 0, pitchRate: 0, rollRate: 0,
      yawRate: (Math.random() - 0.5) * 2.2,
      halfTurns, landed: false, restY: 0,
    };
    if (Math.abs(lat) >= Math.abs(along)) f.rollRate = rate * (lat >= 0 ? 1 : -1);
    else f.pitchRate = rate * (along >= 0 ? -1 : 1);
    flips.push(f);
    // the scoop is a real hit — once, through the public damage chain (armor
    // wraps et al. see it; _wedgeHit lets any wrapper idempote this impact).
    if (CBZ.cityDamageCar) CBZ.cityDamageCar(victim, TUNE.wedgeLaunchDmg + speed * 0.8, { byPlayer: true, _wedgeHit: true });
    if (CBZ.cityCrashFX) CBZ.cityCrashFX(victim.pos.x, victim.pos.z, { speed: speed, hard: true, dir: { x: dirx, z: dirz } });
    if (CBZ.sfx) CBZ.sfx("ko");
    if (CBZ.shake) CBZ.shake(0.5);
    if (CBZ.doHitstop) CBZ.doHitstop(0.05);
    if (CBZ.cityCrime) CBZ.cityCrime(28, { type: "vehicular-assault", x: victim.pos.x, z: victim.pos.z });
    if (CBZ.cityRankEvent) { try { CBZ.cityRankEvent("crash", { speed: speed, hard: true, carA: rammer, carB: victim }); } catch (e) {} }
  }
  function landFlip(f) {
    const c = f.car, dims = carDims(c);
    f.landed = true;
    const upside = (f.halfTurns % 2) === 1;
    // snap the tumble to its exact final pose (integration ≈ π×halfTurns)
    f.pitch = f.pitchRate ? Math.sign(f.pitchRate) * Math.PI * (upside ? 1 : 0) : 0;
    f.roll = f.rollRate ? Math.sign(f.rollRate) * Math.PI * (upside ? 1 : 0) : 0;
    if (upside) {
      // resting on its roof: raise the group so the cabin sits ON the road,
      // with a touch of roof-crush settle + a lazy resting tilt.
      f.restY = dims.height * 0.88;
      if (f.roll) f.pitch = (Math.random() - 0.5) * 0.12; else f.roll = (Math.random() - 0.5) * 0.12;
      if (CBZ.cityDamageCar) CBZ.cityDamageCar(c, TUNE.wedgeLandDmg, { byPlayer: true, _wedgeHit: true });
      c.ai = false; c.abandoned = true;          // wrecked — stays a dead solid obstacle
    } else {
      // 360° — slammed back onto its wheels: battered, spins out, drives on
      f.restY = 0;
      if (CBZ.cityDamageCar) CBZ.cityDamageCar(c, TUNE.wedgeLandDmg * 0.5, { byPlayer: true, _wedgeHit: true });
      c._wedgeFlip = false;
      c.ai = true; c.abandoned = false;
      c.wreckT = 1.4; c.spin = (Math.random() - 0.5) * 2.4;
    }
    if (CBZ.cityCrashFX) CBZ.cityCrashFX(c.pos.x, c.pos.z, { speed: 14, hard: true });
    if (CBZ.shake && CBZ.camera) {
      const cm = CBZ.camera.position, dx = c.pos.x - cm.x, dz = c.pos.z - cm.z;
      if (dx * dx + dz * dz < 70 * 70) CBZ.shake(0.4);
    }
  }
  function stepFlips(dt) {
    for (let i = flips.length - 1; i >= 0; i--) {
      const f = flips[i], c = f.car;
      // wreck exploded / world rebuilt / car reaped / player climbed into it →
      // drop the record (a driven car belongs to the drive loop, not us)
      if (!c || c.dead || c._reap || !c.group || !c.group.parent || c.player) {
        if (c) c._wedgeFlip = false;
        flips.splice(i, 1);
        continue;
      }
      if (!f.landed) {
        f.vy -= TUNE.wedgeGravity * dt;
        f.y += f.vy * dt;
        c.pos.x += f.vx * dt; c.pos.z += f.vz * dt;
        f.vx *= Math.pow(0.6, dt); f.vz *= Math.pow(0.6, dt);   // air drag
        f.pitch += f.pitchRate * dt; f.roll += f.rollRate * dt;
        c.heading = (c.heading || 0) + f.yawRate * dt;
        const A = CBZ.city && CBZ.city.arena;
        if (A && A.clampToCity) { try { A.clampToCity(c.pos, 2); } catch (e) {} }
        if (f.y <= 0 && f.vy < 0) landFlip(f);
      } else if (!c._wedgeFlip) {
        // landed upright and handed back to traffic — restore + release
        c.pos.y = 0;
        c.group.rotation.set(0, c.heading, 0);
        flips.splice(i, 1);
        continue;
      }
      // own the FINAL pose this frame (earlier writers zero y / rotation.y)
      c.pos.y = f.landed ? f.restY : Math.max(0, f.y);
      c.group.rotation.set(f.pitch, c.heading, f.roll);
    }
  }
  CBZ.onUpdate(37.7, function (dt) {
    if (g.mode !== "city") { if (flips.length) flips.length = 0; return; }
    if (g.state !== "playing") return;
    const car = liveCar();
    if (car && !car.dead && car.mods && car.mods.wedge) stepWedgeScoop(car, dt);
    if (flips.length) stepFlips(dt);
  });

  // ============================================================
  // PER-FRAME (order 12 — just after the player drive at order 11): aim,
  // booster physics, cooldowns, weapon, HUD.
  // ============================================================
  CBZ.onUpdate(12.2, function (dt) {
    installDamageWrap();   // idempotent; survives load-order + hot reloads
    installEnterWrap();
    stepTracers(dt);
    if (g.mode !== "city") { hideHud(); return; }
    if (g.state !== "playing") { hideHud(); return; }
    const car = liveCar();
    if (!car) { hideHud(); return; }
    // ensure attachments exist (MP puppet / after a visual swap)
    if (car.mods && (!car._modFx || (car.mods.turret && !car._modFx.turret) ||
        (car.mods.launcher && !car._modFx.launcher) || (car.mods.booster && !car._modFx.booster) ||
        (car.mods.glow && !car._modFx.glow) ||
        !(car.group && car.group.userData && car.group.userData._modRoot))) {
      applyMods(car);
    }
    // PERF feel survives re-entry/restyle: promote/citySetCarVisual reset
    // car._playerCarFeel to the stock style feel — re-compose when the marker
    // is missing (the fresh stock feel becomes the new base).
    if (car.mods && car.mods.perf &&
        (!car._playerCarFeel || car._playerCarFeel._perfTier !== (car.mods.perf | 0))) {
      car._perfBaseFeel = null;
      applyPerf(car);
    }
    car._modLaunchCD = Math.max(0, (car._modLaunchCD || 0) - dt);
    if (car.mods && car.mods.booster) stepBooster(car, dt);
    if (car.mods && car.mods.turret) stepTurret(car, dt);
    // underglow breathes a little (shared material per colour — all glow cars
    // of that colour pulse together; one uniform write, no per-car cost)
    _glowT += dt;
    for (const k in glowMats) glowMats[k].opacity = 0.34 + 0.14 * (0.5 + 0.5 * Math.sin(_glowT * 2.4));
    updateHud(car);
  });
  let _glowT = 0;

  // ============================================================
  // HUD: a small DOM strip — boost meter + active-weapon + rocket ammo.
  // ============================================================
  let HUD = null;
  function hudEl() {
    if (HUD) return HUD;
    if (typeof document === "undefined" || !document.body) return null;
    const d = document.createElement("div");
    d.id = "modshopHud";
    d.style.cssText = "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:45;display:none;" +
      "background:rgba(13,16,21,.78);border:1px solid #3a4150;border-radius:10px;padding:5px 12px;color:#e8eef7;" +
      "font-family:Fredoka,system-ui,sans-serif;font-size:13px;pointer-events:none;text-align:center;white-space:nowrap";
    document.body.appendChild(d);
    HUD = d;
    return d;
  }
  function hideHud() { if (HUD && HUD.style.display !== "none") HUD.style.display = "none"; }
  let _hudTxt = "";
  function updateHud(car) {
    const m = car.mods;
    if (!m || (!m.booster && !m.turret && !m.launcher && !m.wedge)) { hideHud(); return; }
    const el = hudEl(); if (!el) return;
    let parts = [];
    if (m.wedge) {
      const sp = wedgeVmag(car);
      parts.push(sp >= TUNE.wedgeMinSpeed ? "WEDGE ARMED" : "wedge " + (sp | 0) + "/" + TUNE.wedgeMinSpeed);
    }
    if (m.booster) {
      const r = (car._boostReady == null ? 1 : car._boostReady);
      const pct = Math.round(r * 100);
      const bars = Math.round(r * 10);
      parts.push("BOOST [" + "█".repeat(bars) + "-".repeat(10 - bars) + "] " + (r >= 1 ? "READY" : pct + "%"));
    }
    const w = activeWeapon(car);
    if (m.turret || m.launcher) {
      let ws = "";
      if (w === "turret") ws = "TURRET";
      else if (w === "launcher") ws = "ROCKETS x" + ((m.launcher && m.launcher.ammo) | 0);
      if (m.turret && m.launcher) ws += "   [R] swap";
      parts.push(ws);
    }
    const txt = parts.join("   |   ");
    if (txt !== _hudTxt) { el.innerHTML = txt; _hudTxt = txt; }
    if (el.style.display !== "block") el.style.display = "block";
  }

  // ============================================================
  // THE SHOP: a driving:true interaction zone at the mod-garage bay; what it
  // does to your car is its verbs (bayRows below). No menu.
  // ============================================================
  function modLot() {
    const A = CBZ.city && CBZ.city.arena;
    if (!A) return null;
    // the mod garage rides on the chop shop building (buildings.js stamps
    // building.modZone there alongside the chopZone).
    const lot = A.chopShop;
    if (lot && lot.building && lot.building.modZone) return lot;
    return null;
  }

  function fmt$(n) { return "$" + ((n | 0).toLocaleString ? (n | 0).toLocaleString("en-US") : ("" + (n | 0))); }

  function sellPayout(car) {
    // mirror sellToChop math: base value × owned/stolen fraction × condition.
    const E = (CBZ.CITY && CBZ.CITY.econ) || {};
    const base = car.model ? (car.model.value || 3000) : 3000;
    const frac = car.owned ? (E.chopOwned || 0.85) : (E.chopStolen || 0.42);
    let cond = { valueMul: 1, label: "fair" };
    if (CBZ.cityVehicleCondition) { try { cond = CBZ.cityVehicleCondition(car) || cond; } catch (e) { /* keep default */ } }
    // a built-out war machine is worth more on the exit
    let modBonus = 1;
    const m = car.mods || {};
    if (m.armor) modBonus += m.armor === "heavy" ? 0.18 : 0.09;
    if (m.wedge) modBonus += 0.12;
    if (m.booster) modBonus += 0.08;
    if (m.turret) modBonus += 0.12;
    if (m.launcher) modBonus += 0.14;
    if (m.perf) modBonus += m.perf * 0.05;
    if (m.glow) modBonus += 0.02;
    return { pay: Math.round(base * frac * (cond.valueMul || 1) * modBonus), cond: cond };
  }

  /* WHAT THE BAY WILL DO TO THE CAR YOU DROVE IN, each with its price, as
     verbs on the bay (city/interactions.js: from the driver's seat they are
     round the wheel, Q or a tap). What is already bolted on is not offered
     again; performance offers its next stage; underglow offers the next
     colour. (This was a nine-tab HTML panel: "[1-9] tab, [a-d] buy".) */
  function bayRows(car) {
    const m = car.mods || {}, R = [];
    const add = function (label, price, fn) { R.push({ label: label + " " + fmt$(price), fn: fn }); };
    add("Respray it", PRICE.respray, function () { doRespray(car); });
    if (!m.armor) add("Light plating", PRICE.armor.light, function () { doMod(car, "armor", "light", PRICE.armor.light); });
    if (m.armor !== "heavy") add("Heavy plating", PRICE.armor.heavy, function () { doMod(car, "armor", "heavy", PRICE.armor.heavy); });
    if (!m.wedge) add("Ram wedge", PRICE.wedge, function () { doMod(car, "wedge", null, PRICE.wedge); });
    if (!m.booster) add("Rocket booster", PRICE.booster, function () { doMod(car, "booster", null, PRICE.booster); });
    if (!m.turret) add("Roof gun", PRICE.turret, function () { doMod(car, "turret", null, PRICE.turret); });
    if (!m.launcher) add("Rocket pods", PRICE.launcher, function () { doMod(car, "launcher", null, PRICE.launcher); });
    else if ((m.launcher.ammo | 0) < TUNE.launcherAmmoMax) add("Load the rockets", PRICE.launcherAmmo, function () { doResupply(car); });
    const stage = (m.perf | 0) + 1;
    if (stage <= 3) add("Performance stage " + stage, PRICE.perf[stage], function () { doMod(car, "perf", stage, PRICE.perf[stage]); });
    const cols = Object.keys(GLOW_COLORS);
    if (cols.length) {
      const next = cols[(cols.indexOf(m.glow) + 1) % cols.length];
      add("Underglow, " + next.toLowerCase(), PRICE.glow, function () { doMod(car, "glow", next, PRICE.glow); });
    }
    const sp = sellPayout(car);
    R.push({ label: "Sell it to the shop " + fmt$(sp.pay), fn: function () { doSell(car); } });
    return R;
  }
  const BAY_ROWS = 12;
  let _bayCar = null, _bayAt = -1, _bay = [];
  function bay() {
    const car = liveCar(), now = CBZ.now || 0;
    if (!car) { _bayCar = null; _bay = []; return _bay; }
    if (car === _bayCar && now - _bayAt < 200) return _bay;
    _bayCar = car; _bayAt = now; _bay = bayRows(car);
    return _bay;
  }
  CBZ.cityModShopOpen = function () { return false; };     // (there is no menu to open)

  // ---- shop actions ----------------------------------------------------------
  function doMod(car, modId, tier, price) {
    if (price > 0 && !(CBZ.city && CBZ.city.spend && CBZ.city.spend(price))) {
      if (CBZ.city && CBZ.city.note) CBZ.city.note("That runs " + fmt$(price) + ".", 1.8);
      return;
    }
    cityApplyCarMod(car, modId, tier);
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Installed, your ride's meaner now.", 1.6);
  }
  function doResupply(car) {
    const m = car.mods && car.mods.launcher; if (!m) return;
    if (m.ammo >= TUNE.launcherAmmoMax) { if (CBZ.city && CBZ.city.note) CBZ.city.note("Pods already full.", 1.2); return; }
    if (!(CBZ.city && CBZ.city.spend && CBZ.city.spend(PRICE.launcherAmmo))) {
      if (CBZ.city && CBZ.city.note) CBZ.city.note("Rockets run " + fmt$(PRICE.launcherAmmo) + " a load.", 1.6);
      return;
    }
    m.ammo = TUNE.launcherAmmoMax;
    if (CBZ.sfx) CBZ.sfx("reload");
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Rockets loaded, " + m.ammo + " ready.", 1.6);
  }
  function doRespray(car) {
    if (!(CBZ.city && CBZ.city.spend && CBZ.city.spend(PRICE.respray))) {
      if (CBZ.city && CBZ.city.note) CBZ.city.note("A respray runs " + fmt$(PRICE.respray) + ".", 1.6);
      return;
    }
    // pick a fresh colour + cycle style; recolour the visual.
    const palette = [0x2b2f36, 0xb02a2a, 0x1f5fb0, 0x2f8f4f, 0xe0a52a, 0xe8e8ec, 0x6a2f9a, 0xff6a00];
    const col = palette[(rng() * palette.length) | 0];
    car.color = col;
    let restyled = false;
    if (CBZ.cityCyclePlayerCarStyle) { try { CBZ.cityCyclePlayerCarStyle(); restyled = true; } catch (e) { /* keep */ } }
    // recolour the live visual body to the new colour (paint without a rebuild).
    try { recolor(car, col); } catch (e) { /* cosmetic */ }
    // a visual swap orphaned our attachments — re-dress.
    if (car.mods) applyMods(car);
    if (CBZ.sfx) CBZ.sfx("switch");
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Fresh paint" + (restyled ? " + new lines" : "") + ", looks clean.", 1.8);
  }
  function recolor(car, col) {
    const visual = car._playerCarVisual || (car.group && car.group.userData && car.group.userData.carVisual);
    if (!visual) return;
    visual.traverse(function (o) {
      if (!o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach(function (mm) {
        if (mm && mm._playerCarOwned && mm.color && mm.color.setHex && o.userData && o.userData.bodyPaint) mm.color.setHex(col);
        // fallback: paint the largest body materials even without a bodyPaint tag
        else if (mm && mm._playerCarOwned && mm.color && mm.color.setHex && o.userData && o.userData.isBody) mm.color.setHex(col);
      });
    });
  }
  function doSell(car) {
    const sp = sellPayout(car);
    if (CBZ.cityExitVehicle) CBZ.cityExitVehicle();
    if (car.group && car.group.parent) car.group.parent.remove(car.group);
    if (CBZ.cityCars) { const idx = CBZ.cityCars.indexOf(car); if (idx >= 0) CBZ.cityCars.splice(idx, 1); }
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(sp.pay); else g.cash = (g.cash || 0) + sp.pay;
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(2);
    if (CBZ.city && CBZ.city.big) CBZ.city.big("SOLD " + (car.model ? car.model.name : "car") + " + " + fmt$(sp.pay));
    if (CBZ.sfx) CBZ.sfx("coin");
  }

  // ============================================================
  // ZONE registration: a driving:true zone at the mod garage bay.
  // ============================================================
  function registerZone() {
    if (!CBZ.interactions || !CBZ.interactions.registerZone) return;
    if (registerZone._done) return;
    registerZone._done = true;
    const I = CBZ.interactions;
    I.registerZone({
      id: "zone-modshop", kind: "modshop", prio: 12, driving: true,
      find: function (px, pz) {
        const lot = modLot(); if (!lot) return null;
        const mz = lot.building.modZone;
        if (Math.hypot(px - mz.x, pz - mz.z) > mz.r) return null;
        if (!lot._modZTarget) lot._modZTarget = { x: mz.x, z: mz.z, lot: lot };
        return lot._modZTarget;
      },
      options: (function () {
        const out = [];
        for (let i = 0; i < BAY_ROWS; i++) {
          out.push({ id: "modshop-row-" + i, wheel: true, prio: 30 - i, forceYes: true,
            canShow: function () { return !!bay()[i]; },
            label: function () { const r = bay()[i]; const s = r ? r.label : ""; const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; },
            onSelect: function () { const r = bay()[i]; _bayAt = -1; if (r) r.fn(); } });
        }
        return out;
      })(),
    });
    if (I.describe) I.describe("modshop", function () { return { label: "Mod bay", note: "" }; });
  }

  // install the zone once interactions exist (retry on the update loop until then)
  CBZ.onUpdate(99.7, function () {
    if (g.mode !== "city") return;
    registerZone();
  });

  /* ==========================================================================
     THE GARAGE ITSELF (2026-09-27 de-slop). The chop shop / mod garage used to
     be a car DEALERSHIP inside (turntable pads, price placards) with a wall of
     painted "tyre" blocks. It is a working shop floor now, drawn lazily for
     the one garage you are at, merged through CBZ.storeFixtureKit:
       • sealed grey concrete over the slab, painted bay lines, a trench drain,
         oil stains where cars have stood;
       • the MOD BAY (at the modZone the menu opens from): a two-post
         clear-floor lift (base plates, 3 m columns, overhead beam and
         hydraulic line, four swing arms with pads, the power unit);
       • the CHOP BAY (at the chopZone): bare floor, a trolley jack and axle
         stands;
       • rolling tool chests, a steel workbench with a vise under a pegboard of
         tools, a two-tier tyre rack of real tyres, an air compressor with its
         tank, belt guard and a hose reel, oil drums;
       • the service desk dressed on the room's counter (till, parts binder);
       • LED battens hung from the ceiling (the fit-out puts none in a chop
         shop): the tubes are the only thing that glows.
     (2026-12-05) None of the wall kit had ever stood: its placement test
     sampled the wall face itself, which the shell calls outside the room, so
     the garage was a lift and a desk in a bare hall. Fixed, and added what a
     chop shop is for: the STRIP BAY (an engine on a shop crane, the gas-axe
     trolley), a second lift with a car up on it, a scrap skip, heavy racking
     of doors, bumpers, bonnets and seats, stacked tyres and leaning doors.
     ========================================================================== */
  const GAR = { built: null, group: null, bounds: null, stats: null, cols: null };
  function isModHostDown(lot, b) {
    const bb = b || (lot && lot.building);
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
  function dropGarCols(cols) {
    if (!cols || !cols.length || !CBZ.colliders) return;
    const set = new Set(cols);
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(set);
    else {
      const C = CBZ.colliders;
      let w = 0;
      for (let i = 0; i < C.length; i++) if (!set.has(C[i])) C[w++] = C[i];
      C.length = w;
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    cols.length = 0;
  }
  function tyre(k, x, y, z, ry) {
    k.torus(x, y, z, 0.26, 0.085, 0x141414, "solid", 0, ry, 0, null, 16);
    k.cyl(x, y, z, 0.2, 0.2, 0.16, 0x1c1c1c, "solid", 0, ry - Math.PI / 2, Math.PI / 2, 12);     // sidewall/bead face
  }
  function buildGarage(lot, out) {
    out = out || GAR;
    if (isModHostDown(lot, lot && lot.building)) return false;
    const KIT = CBZ.storeFixtureKit;
    const b = lot.building;
    const dr = b.localDoor || b.door;
    if (!KIT || !dr || dr.nx == null || !b.w || !b.d) return false;
    const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
    const wt = b.wt != null ? b.wt : 0.4;
    const inx = dr.nx, inz = dr.nz, tx = -inz, tz = inx;
    const along = Math.abs(inx) > 0.5;
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    const FF = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;   // no fit-out floor here: the slab IS the floor
    const CEIL = ((Array.isArray(b.floorTops) && b.floorTops[1] != null) ? b.floorTops[1] : FF + (b.FH || 4.6)) - 0.212;
    const W = function (lat, dep) { return { x: ox + tx * lat + inx * (dep - halfIn), z: oz + tz * lat + inz * (dep - halfIn) }; };
    const LD = function (x, z) { const dx = x - ox, dz = z - oz; return { lat: dx * tx + dz * tz, dep: dx * inx + dz * inz + halfIn }; };
    const yawF = function (dLat, dDep) { return Math.atan2(tx * dLat + inx * dDep, tz * dLat + inz * dDep); };
    const k = KIT.create();
    const at = function (lat, dep, dLat, dDep) { const p = W(lat, dep); k.frame(p.x, FF, p.z, yawF(dLat, dDep)); };
    const Tf = halfTan - wt, back = 2 * halfIn - wt;
    const cols = out.cols = [];
    const collide = function (l0, l1, d0, d1, y1) {
      const a = W(l0, d0), q = W(l1, d1);
      const r = { minX: Math.min(a.x, q.x), maxX: Math.max(a.x, q.x), minZ: Math.min(a.z, q.z), maxZ: Math.max(a.z, q.z), y0: 0, y1: FF + y1 };
      if (CBZ.colliders) { CBZ.colliders.push(r); cols.push(r); }
    };
    const occ = [];
    const take = function (l0, l1, d0, d1) { occ.push([Math.min(l0, l1), Math.max(l0, l1), Math.min(d0, d1), Math.max(d0, d1)]); };
    const free = function (l0, l1, d0, d1) {
      const a0 = Math.min(l0, l1), a1 = Math.max(l0, l1), c0 = Math.min(d0, d1), c1 = Math.max(d0, d1);
      if (a0 < -Tf - 0.01 || a1 > Tf + 0.01 || c0 < wt - 0.01 || c1 > back + 0.01) return false;
      for (let i = 0; i < occ.length; i++) { const o = occ[i]; if (a1 > o[0] && a0 < o[1] && c1 > o[2] && c0 < o[3]) return false; }
      if (typeof b.clearFloorPoint === "function") {
        // (sampled 10 cm inside the rect: a piece that stands ON a wall has its
        //  back corners exactly on the wall face, which the shell's own test
        //  calls outside the room. Every chest, bench, drum and rack in this
        //  garage was refused by that for as long as the file has existed.)
        const pts = [[(a0 + a1) / 2, (c0 + c1) / 2], [a0 + 0.1, c0 + 0.1], [a1 - 0.1, c0 + 0.1], [a0 + 0.1, c1 - 0.1], [a1 - 0.1, c1 - 0.1]];
        for (let i = 0; i < pts.length; i++) { const p = W(pts[i][0], pts[i][1]); if (!b.clearFloorPoint(p.x - ox, p.z - oz, 0.05)) return false; }
      }
      return true;
    };

    // ---- the floor: sealed concrete, trench drain, stains ----
    at(0, halfIn, 0, -1);
    k.box(0, 0.004, 0, 2 * Tf, 0.008, 2 * halfIn - 2 * wt, 0x8e8c86, "gloss");
    k.box(0, 0.0085, halfIn - wt - 1.2, 2 * Tf - 0.4, 0.002, 0.12, 0x2a2a2a, "metal");   // trench drain grate near the door
    const rr = KIT.rng(Math.round(ox * 11 + oz * 3));
    for (let i = 0; i < 7; i++) k.cyl((rr() - 0.5) * (2 * Tf - 2), 0.0092, (rr() - 0.5) * (2 * halfIn - 4), 0.3 + rr() * 0.5, 0.3 + rr() * 0.5, 0.001, 0x6a6862, "gloss", 0, 0, 0, 14);

    // ---- the service desk (the room's counter) + its queue/staff side ----
    const C = KIT.counterOf(lot);
    if (C) {
      const cc = LD(C.x, C.z), hl = (along ? C.d : C.w) / 2, hd = (along ? C.w : C.d) / 2;
      take(cc.lat - hl - 0.4, cc.lat + hl + 0.4, cc.dep - hd - 1.2, back);
      const Lc = Math.max(C.w, C.d), D = Math.min(C.w, C.d);
      k.frame(C.x, 0, C.z, KIT.yawOf(C.tx, C.tz));
      const top = KIT.dressCounter(k, Lc, D, C.top, FF, { clad: 0x3a3e44, trim: 0x9aa0a6, work: 0x2a2c30, kick: 0x121214, workKind: "metal" });
      KIT.till(k, -Lc / 2 + 0.55, top, D);
      k.box(Lc / 2 - 0.45, top + 0.03, 0.05, 0.32, 0.06, 0.26, 0x1c3a6a);           // parts binder
      k.box(Lc / 2 - 0.45, top + 0.061, 0.05, 0.3, 0.002, 0.24, 0xf2f0e8);
    }
    take(-1.5, 1.5, 0, 3.0);                                                        // the doorway lane

    // ---- THE MOD BAY: a two-post lift at the modZone ----
    const mz = b.modZone ? LD(b.modZone.x, b.modZone.z) : { lat: Tf - 3, dep: 6.6 };
    const bayLat = Math.max(-(Tf - 2.4), Math.min(Tf - 2.4, mz.lat));
    const bayDep = Math.max(3.4, Math.min(back - 3.2, mz.dep));
    let lift = false;
    // a two-post lift at (lat, dep). `up`: its carriages and arms raised that far
    // (a car on them), else parked on the floor with the arms swung open.
    const twoPost = function (lat, dep, up) {
      take(lat - 2.1, lat + 2.1, dep - 2.8, dep + 2.8);
      at(lat, dep, 0, -1);                                                          // local X across the bay, Z toward the door
      const H = Math.min(3.9, CEIL - FF - 0.1), steel = 0x2a4a8a, dark = 0x1c1e22, cy = up || 0;
      for (const e of [-1, 1]) {
        const x = e * 1.62;
        k.box(x, 0.012, 0, 0.62, 0.024, 0.62, 0x5a5c60, "metal");                   // base plate
        k.box(x, H / 2, 0, 0.3, H, 0.34, steel, "gloss");                           // column
        k.box(x - e * 0.155, H / 2, 0, 0.012, H - 0.1, 0.2, dark);                  // carriage slot
        k.box(x - e * 0.2, cy + 0.18, 0, 0.14, 0.2, 0.3, 0x6a6c70, "metal");        // carriage
        for (const zz of [-1, 1]) {                                                 // swing arms + pads (open when parked, under the sills when up)
          const a = zz * (up ? 0.95 : 0.5) * e;
          k.box(x - e * (up ? 0.45 : 0.6), cy + 0.14, zz * (up ? 0.55 : 0.32), 1.0, 0.07, 0.1, 0x6a6c70, "metal", 0, a, 0);
          k.cyl(x - e * (up ? 0.72 : 1.05), cy + 0.2, zz * (up ? 1.0 : 0.62), 0.07, 0.07, 0.06, 0x121212, "solid", 0, 0, 0, 12);
        }
        k.box(x, 0.004, 0, 0.2, 0.008, 5.0, 0xe0b41a);                              // bay line along the post
      }
      k.box(0, H - 0.08, 0, 3.6, 0.16, 0.2, steel, "gloss");                        // overhead beam
      k.cyl(0, H - 0.2, 0.12, 0.012, 0.012, 3.3, 0x121212, "solid", 0, 0, Math.PI / 2, 6);   // hydraulic line
      k.box(1.62 + 0.3, 1.1, 0.1, 0.24, 0.5, 0.3, 0x1c1e22, "gloss");               // power unit: motor + tank
      k.cyl(1.62 + 0.3, 1.45, 0.1, 0.08, 0.08, 0.2, 0x3a3c40, "metal", 0, 0, 0, 12);
      k.box(1.62 + 0.28, 1.2, 0.26, 0.05, 0.08, 0.02, 0xd8d6cc);                    // up/down button
      k.box(0, 0.004, 2.5, 3.6, 0.008, 0.12, 0xe0b41a);                              // stop line at the bay mouth
      collide(lat - 1.8, lat - 1.45, dep - 0.2, dep + 0.2, H);
      collide(lat + 1.45, lat + 1.8, dep - 0.2, dep + 0.2, H);
    };
    if (Tf >= 3.0 && back > 7 && free(bayLat - 2.1, bayLat + 2.1, bayDep - 2.8, bayDep + 2.8)) {
      lift = true;
      twoPost(bayLat, bayDep, 0);
    }

    // ---- THE CHOP BAY: bare floor, a trolley jack, axle stands ----
    const cz0 = b.chopZone ? LD(b.chopZone.x, b.chopZone.z) : { lat: 0, dep: 5 };
    const cbLat = Math.max(-(Tf - 2.0), Math.min(Tf - 2.0, cz0.lat)), cbDep = Math.max(3.2, Math.min(back - 3.0, cz0.dep));
    if (free(cbLat - 1.6, cbLat + 1.6, cbDep - 2.5, cbDep + 2.5)) {
      take(cbLat - 1.6, cbLat + 1.6, cbDep - 2.5, cbDep + 2.5);
      at(cbLat, cbDep, 0, -1);
      for (const e of [-1, 1]) k.box(e * 1.5, 0.004, 0, 0.1, 0.008, 4.8, 0xe0b41a);
      // trolley jack parked at the bay side
      at(cbLat + 1.25, cbDep - 1.6, 0, -1);
      k.box(0, 0.09, 0, 0.3, 0.1, 0.62, 0xb81c1c, "gloss");
      for (const e of [-1, 1]) for (const zz of [-0.24, 0.24]) k.cyl(e * 0.14, 0.045, zz, 0.045, 0.045, 0.03, 0x121212, "solid", 0, 0, Math.PI / 2, 10);
      k.cyl(0, 0.16, 0.34, 0.06, 0.06, 0.04, 0x3a3a3a, "metal", 0, 0, 0, 12);   // saddle
      k.cyl(0, 0.5, -0.55, 0.015, 0.015, 0.9, 0x9aa0a6, "metal", 0.9, 0, 0, 6);    // handle
      for (let i = 0; i < 2; i++) {                                                 // axle stands
        at(cbLat - 1.25, cbDep - 1.3 + i * 0.45, 0, -1);
        for (let j = 0; j < 4; j++) k.box(Math.cos(j * Math.PI / 2) * 0.1, 0.18, Math.sin(j * Math.PI / 2) * 0.1, 0.03, 0.38, 0.03, 0xb81c1c, "gloss", Math.sin(j * Math.PI / 2) * 0.25, 0, -Math.cos(j * Math.PI / 2) * 0.25);
        k.cyl(0, 0.42, 0, 0.025, 0.025, 0.2, 0x9aa0a6, "metal", 0, 0, 0, 8);
        k.box(0, 0.53, 0, 0.1, 0.03, 0.05, 0x3a3a3a, "metal");
      }
    }

    // ---- WALL KIT along both side walls: chests, bench, compressor, drums; tyres on the back wall
    const wallRun = function (side, dFrom, dTo, pieces) {
      let d = dFrom;
      for (let i = 0; i < pieces.length; i++) {
        const P2 = pieces[i];
        while (d + P2.len <= dTo && !free(side * (Tf - P2.deep), side * Tf, d, d + P2.len)) d += 0.25;
        if (d + P2.len > dTo) break;
        take(side * (Tf - P2.deep - 0.3), side * Tf, d, d + P2.len);
        at(side * Tf, d + P2.len / 2, -side, 0);                                    // local +Z = the room, X along the wall
        P2.draw();
        collide(side * (Tf - P2.deep), side * Tf, d, d + P2.len, P2.h);
        d += P2.len + 0.35;
      }
    };
    const chest = { len: 1.4, deep: 0.62, h: 1.5, draw: function () {
      const red = 0xb01c1c;
      k.box(0, 0.08, 0.31, 1.36, 0.1, 0.5, 0x1c1c1c);                                // casters base
      for (const e of [-0.6, 0.6]) for (const zz of [0.12, 0.5]) k.cyl(e, 0.05, zz, 0.045, 0.045, 0.04, 0x121212, "solid", 0, 0, Math.PI / 2, 10);
      k.box(0, 0.55, 0.31, 1.36, 0.84, 0.56, red, "gloss");                          // roll cab
      for (let i = 0; i < 6; i++) {
        const y = 0.2 + i * 0.13 + 0.06;
        k.box(0, y, 0.595, 1.3, 0.11, 0.01, 0xa01818, "gloss");
        k.box(0, y + 0.035, 0.605, 1.1, 0.014, 0.012, 0xc9ced4, "metal");            // drawer pull
      }
      k.box(0, 0.99, 0.31, 1.4, 0.03, 0.6, 0x2a2c30, "metal");                       // worktop
      k.box(0, 1.24, 0.24, 1.32, 0.46, 0.44, red, "gloss");                          // top chest
      for (let i = 0; i < 3; i++) k.box(0, 1.08 + i * 0.12, 0.465, 1.26, 0.1, 0.01, 0xa01818, "gloss");
      k.box(0, 1.475, 0.24, 1.34, 0.03, 0.46, 0xa01818, "gloss", -0.05);              // lid
      k.box(0.3, 1.02, 0.35, 0.25, 0.02, 0.06, 0x9aa0a6, "metal", 0, 0.4, 0);        // wrench left out
    } };
    const bench = { len: 2.2, deep: 0.8, h: 1.0, draw: function () {
      const L2 = 2.2;
      k.box(0, 0.93, 0.4, L2, 0.05, 0.75, 0x6a4a2a, "gloss");                       // butcher-block top
      for (const e of [-1, 1]) for (const zz of [0.08, 0.72]) k.box(e * (L2 / 2 - 0.06), 0.45, zz, 0.05, 0.9, 0.05, 0x3a4a5a, "metal");
      k.box(0, 0.2, 0.4, L2 - 0.1, 0.03, 0.7, 0x3a4a5a, "metal");                   // lower shelf
      // bench vise
      k.box(0.7, 1.0, 0.72, 0.16, 0.1, 0.22, 0x2a4a8a, "gloss");
      k.box(0.7, 1.08, 0.82, 0.16, 0.08, 0.04, 0x2a4a8a, "gloss");
      k.cyl(0.7, 1.02, 0.95, 0.012, 0.012, 0.22, 0x9aa0a6, "metal", Math.PI / 2, 0, 0, 6);
      // pegboard with tools
      k.box(0, 1.6, 0.012, L2, 1.0, 0.018, 0xb89a6a);
      for (let i = 0; i < 9; i++) k.box(-0.9 + i * 0.07, 1.62, 0.03, 0.022, 0.18 + i * 0.015, 0.006, 0x9aa0a6, "metal");   // spanners, by size
      for (let i = 0; i < 5; i++) {                                                  // screwdrivers
        k.cyl(-0.1 + i * 0.07, 1.78, 0.03, 0.012, 0.014, 0.1, [0xc01c1c, 0xe0b41a, 0x1c5aa0, 0xc01c1c, 0x1c1c1c][i], "solid", 0, 0, 0, 6);
        k.cyl(-0.1 + i * 0.07, 1.66, 0.03, 0.003, 0.003, 0.14, 0x9aa0a6, "metal", 0, 0, 0, 4);
      }
      k.box(0.55, 1.62, 0.035, 0.05, 0.3, 0.02, 0x6a4a2a);                           // hammer
      k.box(0.55, 1.78, 0.035, 0.14, 0.04, 0.03, 0x3a3c40, "metal");
      k.box(0.8, 1.55, 0.05, 0.3, 0.3, 0.06, 0x2a2c30, "metal");                    // socket rail case
      k.box(0, 2.05, 0.2, L2 - 0.2, 0.04, 0.1, 0x2a2c30, "metal");                  // bench light
      k.box(0, 2.028, 0.2, L2 - 0.3, 0.006, 0.06, 0xf4f8ff, "glow");
    } };
    const compressor = { len: 1.5, deep: 0.62, h: 1.2, draw: function () {
      k.cyl(0, 0.42, 0.3, 0.26, 0.26, 1.3, 0xb01c1c, "gloss", 0, 0, Math.PI / 2, 16); // tank
      for (const e of [-1, 1]) k.sphere(e * 0.65, 0.42, 0.3, 0.26, 0xb01c1c, "gloss", 0.3, 1, 1);
      for (const e of [-0.45, 0.45]) k.box(e, 0.1, 0.3, 0.08, 0.2, 0.4, 0x1c1c1c);     // feet
      k.box(-0.2, 0.78, 0.3, 0.36, 0.26, 0.3, 0x1c1c1c, "gloss");                     // motor
      k.box(0.25, 0.78, 0.3, 0.3, 0.3, 0.26, 0x3a3c40, "metal");                      // pump head
      k.box(0.03, 0.8, 0.47, 0.5, 0.26, 0.03, 0xe0b41a, "gloss");                     // belt guard
      k.cyl(0.5, 0.75, 0.3, 0.04, 0.04, 0.08, 0x9aa0a6, "metal", 0, 0, 0, 8);          // gauge
      k.cyl(0, 1.4, 0.06, 0.2, 0.2, 0.12, 0x1c1c1c, "gloss", Math.PI / 2, 0, 0, 16);  // hose reel on the wall
      k.torus(0, 1.4, 0.13, 0.15, 0.02, 0xe0b41a, "solid", 0, 0, 0, null, 16);
    } };
    const drums = { len: 1.3, deep: 0.62, h: 0.9, draw: function () {
      for (const e of [-0.32, 0.32]) {
        k.cyl(e, 0.44, 0.31, 0.29, 0.29, 0.88, e < 0 ? 0x1c4a8a : 0x2a2c30, "gloss", 0, 0, 0, 16);
        for (const y of [0.3, 0.6]) k.torus(e, y, 0.31, 0.29, 0.012, 0x1c1c1c, "solid", Math.PI / 2, 0, 0, null, 16);
        k.cyl(e + 0.12, 0.885, 0.31, 0.03, 0.03, 0.01, 0x9aa0a6, "metal", 0, 0, 0, 8);
      }
    } };
    const s = (CBZ.hash01 ? CBZ.hash01(lot.cx, lot.cz, "garside") : 0.3) < 0.5 ? -1 : 1;
    wallRun(s, 1.2, back - 0.2, [chest, bench, chest]);
    wallRun(-s, 1.2, back - 0.2, [compressor, drums, chest]);
    // the tyre rack against the back wall, beside the desk
    const rackL = 2.4;
    for (const side of [-1, 1]) {
      const lat = side * (Tf - rackL / 2 - 0.1);
      if (!free(lat - rackL / 2, lat + rackL / 2, back - 0.6, back)) continue;
      take(lat - rackL / 2, lat + rackL / 2, back - 0.9, back);
      at(lat, back, 0, -1);
      for (const e of [-1, 1]) for (const zz of [0.06, 0.5]) k.box(e * (rackL / 2 - 0.03), 1.0, zz, 0.05, 2.0, 0.05, 0xd06a1a, "gloss");
      for (const y of [0.12, 1.1]) for (const zz of [0.06, 0.5]) k.box(0, y, zz, rackL, 0.06, 0.04, 0xd06a1a, "gloss");
      for (const y of [0.12, 1.1]) {
        const n = Math.floor((rackL - 0.2) / 0.22);
        for (let i = 0; i < n; i++) tyre(k, -rackL / 2 + 0.2 + i * 0.22, y + 0.37, 0.28, Math.PI / 2);
      }
      collide(lat - rackL / 2, lat + rackL / 2, back - 0.56, back, 2.0);
      break;
    }

    // ---- THE STRIP BAY: what a chop shop is for ---------------------------------
    // On the side of the door away from the lift: an engine out of a car,
    // hanging off a shop crane; the gas-axe trolley beside the chop bay; and
    // along the back wall heavy racking of what has already come off cars
    // (doors on edge, bumpers, bonnets, wheels, seats), tyres stacked by it and
    // doors leaning on the wall waiting for a buyer. Car paint, not shop paint:
    // the colours are the cars these came off.
    const PAINTS = [0x8a1f24, 0x1c3a6a, 0xd8d6cc, 0x2a2c30, 0xc9a227, 0x2e6b4a, 0x6a7078];
    const carDoor = function (x, y, z, col, rx, ry) {
      // a door skin with its window frame, a handle and the hinge edge
      const c = Math.cos(rx || 0), sn = Math.sin(rx || 0);
      const up = function (h, dz) { return [y + h * c - (dz || 0) * sn, z + h * sn + (dz || 0) * c]; };
      let q = up(0.33); k.box(x, q[0], q[1], 1.05, 0.66, 0.05, col, "gloss", rx || 0, ry || 0, 0);
      q = up(0.9); k.box(x - 0.5, q[0], q[1], 0.05, 0.5, 0.04, col, "gloss", rx || 0, ry || 0, 0);
      q = up(0.88); k.box(x + 0.42, q[0], q[1], 0.05, 0.46, 0.04, col, "gloss", rx || 0, ry || 0, -0.25);
      q = up(1.13); k.box(x - 0.08, q[0], q[1], 0.9, 0.05, 0.04, col, "gloss", rx || 0, ry || 0, 0);
      q = up(0.5, 0.03); k.box(x + 0.34, q[0], q[1], 0.14, 0.03, 0.02, 0x1c1c1c, "solid", rx || 0, ry || 0, 0);
      q = up(0.3, -0.03); k.box(x, q[0], q[1], 0.9, 0.4, 0.01, 0x2a2c30, "solid", rx || 0, ry || 0, 0);   // the trim card inside
    };
    const wheelAlloy = function (x, y, z, ry) {
      tyre(k, x, y, z, ry);
      k.cyl(x, y, z, 0.17, 0.17, 0.17, 0xb9bec4, "metal", 0, ry - Math.PI / 2, Math.PI / 2, 10);
      k.cyl(x, y, z, 0.05, 0.05, 0.19, 0x3a3c40, "metal", 0, ry - Math.PI / 2, Math.PI / 2, 8);
    };
    const side0 = b.modZone ? (LD(b.modZone.x, b.modZone.z).lat >= 0 ? -1 : 1) : -1;      // the side without the lift
    // the engine crane, an engine on its chain
    const hLat = side0 * Math.min(Tf - 4.2, 6.6), hDep = Math.max(4.4, Math.min(back - 6, 6.2));
    if (free(hLat - 0.8, hLat + 0.8, hDep - 1.3, hDep + 1.2)) {
      take(hLat - 1.0, hLat + 1.0, hDep - 1.5, hDep + 1.4);
      at(hLat, hDep, 0, -1);
      const RED = 0xb01c1c, DK = 0x1c1c1c, IRON = 0x4a4d52;
      for (const e of [-1, 1]) {                                                    // the legs, splayed, a caster at each end
        k.box(e * 0.42, 0.11, 0.25, 0.08, 0.08, 1.6, RED, "gloss", 0, e * 0.12, 0);
        for (const zz of [-0.5, 1.02]) k.cyl(e * (0.42 + (zz > 0 ? 0.09 : -0.07)), 0.04, zz, 0.04, 0.04, 0.035, DK, "solid", 0, 0, Math.PI / 2, 10);
      }
      k.box(0, 0.11, -0.5, 0.86, 0.08, 0.1, RED, "gloss");                           // the back cross member
      k.box(0, 0.95, -0.5, 0.1, 1.7, 0.1, RED, "gloss");                             // the mast
      k.box(0, 0.5, -0.24, 0.06, 0.06, 0.9, RED, "gloss", 0.95, 0, 0);               // its brace
      k.box(0, 1.98, 0.08, 0.09, 0.09, 1.45, RED, "gloss", -0.32, 0, 0);             // the boom
      k.cyl(0, 1.25, -0.2, 0.035, 0.045, 1.0, 0x9aa0a6, "metal", 0.42, 0, 0, 10);     // the ram
      k.box(0, 0.86, -0.42, 0.03, 0.03, 0.5, DK, "solid", 0.9, 0, 0);                // the pump handle
      const tz2 = 0.76, ty = 2.2;                                                    // the boom's tip
      for (let i = 0; i < 6; i++) k.torus(0, ty - 0.06 - i * 0.075, tz2, 0.03, 0.008, 0x8a9096, "metal", 0, (i % 2) * Math.PI / 2, 0, null, 8);
      k.torus(0, ty - 0.56, tz2, 0.045, 0.012, 0x3a3c40, "metal", 0, 0, 0, Math.PI * 1.5, 10);   // the hook
      // the engine: block, sump, head, rocker cover, the front pulleys, manifolds, the flywheel housing
      const ey = ty - 1.55, ez = tz2;
      k.box(0, ey + 0.27, ez, 0.46, 0.34, 0.62, IRON, "metal");
      k.box(0, ey + 0.05, ez, 0.4, 0.12, 0.56, 0x2a2c30, "metal");
      k.box(0, ey + 0.5, ez, 0.4, 0.12, 0.6, 0x6a6e73, "metal");
      k.box(0, ey + 0.6, ez, 0.3, 0.09, 0.56, RED, "gloss");
      for (let i = 0; i < 4; i++) k.cyl(0, ey + 0.66, ez - 0.2 + i * 0.133, 0.022, 0.022, 0.05, DK, "solid", 0, 0, 0, 8);   // plug leads
      k.cyl(0, ey + 0.2, ez + 0.33, 0.1, 0.1, 0.04, 0x1c1c1c, "solid", Math.PI / 2, 0, 0, 14);
      k.cyl(0.14, ey + 0.4, ez + 0.33, 0.06, 0.06, 0.04, 0x9aa0a6, "metal", Math.PI / 2, 0, 0, 12);
      k.cyl(-0.15, ey + 0.38, ez + 0.33, 0.05, 0.05, 0.04, 0x9aa0a6, "metal", Math.PI / 2, 0, 0, 12);
      for (let i = 0; i < 4; i++) k.cyl(0.27, ey + 0.38, ez - 0.2 + i * 0.133, 0.03, 0.03, 0.14, 0x7a5a3a, "metal", 0, 0, Math.PI / 2 - 0.5, 8);   // exhaust manifold
      k.box(-0.3, ey + 0.46, ez, 0.14, 0.1, 0.5, 0x9aa0a6, "metal");                  // intake
      k.cyl(0, ey + 0.27, ez - 0.36, 0.24, 0.24, 0.1, 0x55595e, "metal", Math.PI / 2, 0, 0, 16);
      for (const e of [-1, 1]) k.box(e * 0.07, ey + 0.8, ez, 0.012, 0.42, 0.012, 0x8a9096, "metal", 0, 0, e * 0.33);    // the lifting sling
      // a drip tray under it
      k.box(0, 0.02, ez, 0.7, 0.04, 0.8, 0x2a2c30, "metal");
      collide(hLat - 0.5, hLat + 0.5, hDep - 1.1, hDep + 0.6, 2.2);
    }
    // the gas-axe trolley: oxygen and acetylene, a regulator on each, the hose coiled on the handle
    const gLat = side0 * 2.5, gDep = Math.max(4.0, Math.min(back - 6, 7.4));
    if (free(gLat - 0.4, gLat + 0.4, gDep - 0.4, gDep + 0.4)) {
      take(gLat - 0.5, gLat + 0.5, gDep - 0.5, gDep + 0.5);
      at(gLat, gDep, 0, -1);
      k.box(0, 0.06, 0, 0.5, 0.04, 0.34, 0x2a2c30, "metal");
      for (const e of [-1, 1]) k.cyl(e * 0.27, 0.11, -0.12, 0.11, 0.11, 0.04, 0x141414, "solid", 0, 0, Math.PI / 2, 12);
      k.box(0, 0.75, -0.19, 0.5, 1.4, 0.03, 0x2a2c30, "metal");
      k.box(0, 1.46, -0.22, 0.44, 0.03, 0.05, 0x2a2c30, "metal");
      const cyl2 = [[-0.12, 0x1c4a8a, 1.25], [0.12, 0x8a1f24, 1.05]];
      for (const c of cyl2) {
        k.cyl(c[0], 0.08 + c[2] / 2, 0, 0.1, 0.1, c[2], c[1], "gloss", 0, 0, 0, 14);
        k.sphere(c[0], 0.08 + c[2], 0, 0.1, c[1], "gloss", 1, 0.6, 1);
        k.cyl(c[0], 0.2 + c[2], 0, 0.03, 0.03, 0.12, 0xb8963e, "metal", 0, 0, 0, 8);
        k.cyl(c[0], 0.22 + c[2], 0.07, 0.035, 0.035, 0.03, 0xd8d6cc, "metal", Math.PI / 2, 0, 0, 10);   // the gauge
      }
      k.box(0, 0.6, 0.11, 0.5, 0.012, 0.012, 0x9aa0a6, "metal");                      // the chain round them
      k.torus(0, 1.3, -0.25, 0.14, 0.018, 0x8a1f24, "solid", 0, 0, 0, null, 14);       // the hose
      k.torus(0, 1.3, -0.275, 0.13, 0.018, 0x1c4a8a, "solid", 0, 0, 0, null, 14);
      collide(gLat - 0.28, gLat + 0.28, gDep - 0.25, gDep + 0.2, 1.5);
    }
    // heavy racking on the back wall, either side of the desk: what came off the cars
    let nRack = 0;
    for (const rl of [side0 * 5.4, side0 * 8.3, -side0 * 5.4]) {
      const RL = 2.5, RD = 0.9;
      if (!free(rl - RL / 2, rl + RL / 2, back - RD, back)) continue;
      take(rl - RL / 2 - 0.1, rl + RL / 2 + 0.1, back - RD - 0.9, back);
      at(rl, back, 0, -1);
      const BLUE = 0x1c4a8a, ORG = 0xd06a1a, zc = RD / 2;
      for (const e of [-1, 1]) for (const zz of [0.05, RD - 0.05]) k.box(e * (RL / 2 - 0.04), 1.2, zz, 0.08, 2.4, 0.06, BLUE, "gloss");
      for (const e of [-1, 1]) { k.box(e * (RL / 2 - 0.04), 0.5, zc, 0.03, 0.03, RD - 0.1, BLUE, "gloss", 0.55, 0, 0); k.box(e * (RL / 2 - 0.04), 1.5, zc, 0.03, 0.03, RD - 0.1, BLUE, "gloss", -0.55, 0, 0); }
      const decks = [0.14, 0.95, 2.2];
      for (const dy of decks) {
        for (const zz of [0.05, RD - 0.05]) k.box(0, dy, zz, RL - 0.16, 0.1, 0.05, ORG, "gloss");
        k.box(0, dy + 0.06, zc, RL - 0.2, 0.02, RD - 0.12, 0x9aa0a6, "metal");
      }
      // bottom deck: seats; middle: doors on edge; top: bumpers and a bonnet
      const pc = function (i) { return PAINTS[(i + nRack * 3 + Math.abs(Math.round(ox + oz))) % PAINTS.length]; };
      for (let i = 0; i < 2; i++) {
        const sx = -0.6 + i * 1.2;
        k.box(sx, 0.34, zc + 0.05, 0.5, 0.14, 0.5, 0x2a2c30);
        k.box(sx, 0.62, zc - 0.2, 0.5, 0.56, 0.13, 0x2a2c30, "solid", -0.18, 0, 0);
        k.box(sx, 0.94, zc - 0.27, 0.26, 0.16, 0.1, 0x2a2c30, "solid", -0.18, 0, 0);
        for (const e of [-1, 1]) k.box(sx + e * 0.2, 0.24, zc + 0.05, 0.03, 0.05, 0.46, 0x6a7078, "metal");
      }
      for (let i = 0; i < 4; i++) carDoor(-0.1, 1.03, 0.16 + i * 0.17, pc(i), 0.06, 0);
      k.box(0.2, 2.37, zc + 0.12, 1.75, 0.2, 0.24, pc(4), "gloss");                  // a bumper
      k.box(0.2, 2.35, zc + 0.25, 0.5, 0.1, 0.02, 0x1c1c1c);                         // its grille opening
      k.box(-0.1, 2.35, zc - 0.2, 1.7, 0.18, 0.2, pc(5), "gloss");
      k.box(0.3, 2.56, zc, 1.4, 0.04, 0.8, pc(6), "gloss", 0.03, 0.05, 0);            // a bonnet lying on them
      collide(rl - RL / 2, rl + RL / 2, back - RD, back, 2.6);
      nRack++;
    }
    // tyres stacked flat by the wall and wheels standing against it; doors leaning beside them
    {
      const wl = side0 * (Tf - 0.45);
      let d0 = 9.0;
      while (d0 < back - 6 && !free(Math.min(wl - 0.4, wl + 0.4), Math.max(wl - 0.4, wl + 0.4), d0, d0 + 3.4)) d0 += 0.5;
      if (d0 < back - 6) {
        take(Math.min(wl - 0.6, wl + 0.6), Math.max(wl - 0.6, wl + 0.6), d0, d0 + 3.4);
        at(side0 * Tf, d0 + 1.7, -side0, 0);                                         // +Z into the room, X along the wall
        for (let st = 0; st < 2; st++) for (let i = 0; i < 4 + st; i++) k.torus(-1.25 + st * 0.72, 0.09 + i * 0.175, 0.42, 0.26, 0.085, 0x141414, "solid", Math.PI / 2, 0, 0, null, 16);
        wheelAlloy(0.2, 0.345, 0.14, 0);
        wheelAlloy(0.78, 0.345, 0.2, 0.12);
        for (let i = 0; i < 3; i++) carDoor(1.2 - i * 0.03, 0.02, 0.4 - i * 0.1, PAINTS[(i * 2 + 1) % PAINTS.length], -0.2, 0);
        collide(Math.min(wl - 0.45, wl + 0.45), Math.max(wl - 0.45, wl + 0.45), d0, d0 + 3.4, 1.1);
      }
    }

    // a second lift further down the strip side, a car up on it at working height
    // (the same car every street has: CBZ.cityBuildPlayerCarVisual, standing still)
    const carUp = [];
    {
      const l2 = side0 * Math.min(Tf - 4.4, 7.0), d2 = Math.min(back - 8.5, 13.4);
      if (Tf >= 6 && d2 > 10 && free(l2 - 2.1, l2 + 2.1, d2 - 2.8, d2 + 2.8)) {
        const UP = 0.92;
        twoPost(l2, d2, UP);
        collide(l2 - 1.0, l2 + 1.0, d2 - 2.3, d2 + 2.3, UP + 1.45);
        carUp.push({ lat: l2, dep: d2, up: UP });
      }
    }
    // the scrap skip on the lift's side wall: an open steel bin of what is left of a car once the parts are off
    {
      const sl = -side0 * (Tf - 0.85);
      let d0 = 9.5;
      while (d0 < back - 6 && !free(sl - 0.75, sl + 0.75, d0, d0 + 2.4)) d0 += 0.5;
      if (d0 < back - 6) {
        take(sl - 0.9, sl + 0.9, d0 - 0.2, d0 + 2.6);
        at(-side0 * Tf, d0 + 1.2, side0, 0);                                         // +Z into the room, X along the wall
        const SK = 0x8a6a1c, zc = 0.85;
        k.box(0, 0.06, zc, 2.1, 0.06, 1.3, 0x3a3a3a, "metal");
        for (const e of [-1, 1]) k.box(e * 1.12, 0.6, zc, 0.06, 1.05, 1.36, SK, "gloss", 0, 0, e * 0.16);
        for (const zz of [zc - 0.66, zc + 0.66]) k.box(0, 0.6, zz, 2.2, 1.05, 0.06, SK, "gloss");
        for (const e of [-0.7, 0, 0.7]) k.box(e, 0.6, zc + 0.7, 0.08, 1.0, 0.05, 0x6a5216, "gloss");          // its ribs
        k.box(0, 1.14, zc, 2.36, 0.07, 1.44, 0x6a5216, "gloss");                                                // the rim (a frame, drawn as four rails)
        k.box(0, 1.14, zc, 2.16, 0.08, 1.24, 0x1c1c1c);                                                         // the dark of the inside
        // what is in it: a cut roof skin, a wing, a crumpled bonnet, exhaust pipe
        k.box(-0.3, 1.2, zc, 1.3, 0.03, 0.9, PAINTS[0], "gloss", 0.18, 0.3, 0.1);
        k.box(0.5, 1.26, zc + 0.1, 0.9, 0.03, 0.5, PAINTS[2], "gloss", -0.3, -0.5, 0.25);
        k.box(-0.6, 1.3, zc - 0.2, 0.7, 0.03, 0.6, PAINTS[1], "gloss", 0.5, 0.9, -0.2);
        k.cyl(0.3, 1.32, zc - 0.3, 0.03, 0.03, 1.5, 0x7a5a3a, "metal", 0.2, 0.4, Math.PI / 2 - 0.2, 8);
        collide(sl - 0.72, sl + 0.72, d0, d0 + 2.4, 1.2);
      }
    }

    // ---- LED battens off the ceiling, over the bays and the benches ----
    const lampH = Math.min(CEIL - FF - 0.35, 3.6);
    const hang = function (lat, dep, len) {
      at(lat, dep, 0, -1);
      const drop = CEIL - FF - lampH;
      for (const e of [-1, 1]) k.cyl(0, lampH + drop / 2, e * (len / 2 - 0.1), 0.003, 0.003, drop, 0x6a6e74, "metal", 0, 0, 0, 4);
      k.box(0, lampH + 0.03, 0, 0.14, 0.05, len, 0xd8dade, "metal");
      k.box(0, lampH, 0, 0.1, 0.012, len - 0.06, 0xf4f8ff, "glow");
    };
    if (lampH > 2.4) {
      for (let lat = -(Tf - 1.2); lat <= Tf - 1.2 + 1e-6; lat += Math.max(2.6, (2 * Tf - 2.4) / 3)) {
        for (let dep = 2.5; dep <= back - 1.5; dep += 3.2) hang(lat, dep, 1.5);
      }
    }

    const group = new THREE.Group();
    k.build(group);
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!root) return false;
    root.add(group);
    out.group = group;
    // the car on the second lift (a whole car, standing still)
    for (const c of carUp) {
      if (!CBZ.cityBuildPlayerCarVisual) break;
      let v = null;
      try { v = CBZ.cityBuildPlayerCarVisual("muscle", PAINTS[4]); } catch (e) { v = null; }
      if (!v) break;
      const p = W(c.lat, c.dep);
      v.rotation.y = yawF(0, -1);
      let minY = 0;
      try { minY = new THREE.Box3().setFromObject(v).min.y; } catch (e) { minY = 0; }
      v.position.set(p.x, FF + c.up - 0.05 - (isFinite(minY) ? minY : 0), p.z);        // its sills on the pads
      v.traverse(function (o) { if (o) o.castShadow = false; });
      group.add(v);
      (out.cars = out.cars || []).push(v);                 // (a car's geometry is the car cache's: never disposed here)
    }
    out.bounds = { minX: ox - b.w / 2 - 3, maxX: ox + b.w / 2 + 3, minZ: oz - b.d / 2 - 3, maxZ: oz + b.d / 2 + 3 };
    out.lot = lot;
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    if (CBZ.interiorTrackFixture) { try { CBZ.interiorTrackFixture("mod-garage", b, group); } catch (e) {} }
    let meshes = 0, verts = 0;
    group.traverse(function (o) { if (o.isMesh) { meshes++; verts += o.geometry.attributes.position.count; } });
    out.stats = { meshes: meshes, verts: verts, lift: lift, colliders: cols.length };
    return true;
  }
  CBZ.onUpdate(99.8, function () {
    if (g.mode !== "city") { if (GAR.group) GAR.group.visible = false; return; }
    const A = CBZ.city && CBZ.city.arena;
    if (!A) return;
    if (GAR.built && GAR.built !== A) { freeGarage(GAR); dropGarCols(GAR.cols); GAR.built = null; GAR.bounds = null; GAR.lot = null; }
    const lot = A.chopShop, P = CBZ.player;
    if (!lot || !lot.building || !P || !P.pos) return;
    if (isModHostDown(lot, lot.building)) {
      if (GAR.group || (GAR.cols && GAR.cols.length)) {
        freeGarage(GAR); dropGarCols(GAR.cols); GAR.built = null; GAR.bounds = null; GAR.lot = null;
      }
      return;
    }
    if (!GAR.built) {
      const dx = P.pos.x - lot.cx, dz = P.pos.z - lot.cz;
      if (dx * dx + dz * dz > 50 * 50) return;
      GAR.built = A;
      try { buildGarage(lot); } catch (e) { /* the bay zone still works without the dressing */ }
    }
    if (GAR.group && GAR.bounds) {
      const B = GAR.bounds, x = P.pos.x, z = P.pos.z;
      const vis = x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ;
      if (GAR.group.visible !== vis) GAR.group.visible = vis;
    }
  });
  /* THE TOWNS' CHOP SHOPS (Foundry Flats builds one): the same working
     garage on their own lot, built when you come within 50 m and freed past
     140 m (the town's shell goes and comes with the town). Gang City's keeps
     its mod bay and its chop bay; a town's has the garage without them. */
  const TGAR = new Map();
  let tgarT = 0, tgarArena = null;
  function freeGarage(R) {
    if (R.group && R.cars) for (const v of R.cars) if (v.parent) v.parent.remove(v);
    if (R.group) { if (R.group.parent) R.group.parent.remove(R.group); R.group.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
    R.group = null;
  }
  CBZ.onUpdate(99.81, function (dt) {
    const A = CBZ.city && CBZ.city.arena, P = CBZ.player;
    if (g.mode !== "city" || !A || !P || !P.pos) { TGAR.forEach(function (R) { if (R.group) R.group.visible = false; }); return; }
    if (tgarArena !== A) { TGAR.forEach(freeGarage); TGAR.clear(); tgarArena = A; }
    TGAR.forEach(function (R, lot) {
      if (!R.group || !R.bounds) return;
      if (isModHostDown(lot, lot.building)) { R.group.visible = false; return; }
      const B = R.bounds, x = P.pos.x, z = P.pos.z;
      const vis = x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ;
      if (R.group.visible !== vis) R.group.visible = vis;
    });
    tgarT -= dt || 0;
    if (tgarT > 0) return;
    tgarT = 0.7;
    TGAR.forEach(function (R, lot) {
      const b = lot.building, gone = !b || !b.group || !b.group.parent || isModHostDown(lot, b);
      if (gone || Math.hypot(P.pos.x - lot.cx, P.pos.z - lot.cz) > 140) {
        freeGarage(R);
        dropGarCols(R.cols);
        TGAR.delete(lot);
      }
    });
    const lots = A.shopLots || [];
    for (let i = 0; i < lots.length; i++) {
      const L = lots[i];
      if (!L || !L.town || L === A.chopShop || TGAR.has(L) || L.kind !== "chop") continue;
      const b = L.building;
      if (!b || !b.group || !b.group.parent || !b.w || isModHostDown(L, b)) continue;
      if (Math.hypot(P.pos.x - L.cx, P.pos.z - L.cz) > 50) continue;
      const R = { group: null, bounds: null, stats: null, cols: null };
      TGAR.set(L, R);
      try { buildGarage(L, R); } catch (e) { /* the shell still stands */ }
    }
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    const matchB = function (lb, bx, bz) {
      return (b && (lb === b || (Math.abs((lb.ox != null ? lb.ox : bx) - (b.ox || 0)) < 0.05 && Math.abs((lb.oz != null ? lb.oz : bz) - (b.oz || 0)) < 0.05))) ||
        (realB && (lb === realB || (Math.abs((lb.ox != null ? lb.ox : bx) - (realB.ox || 0)) < 0.05 && Math.abs((lb.oz != null ? lb.oz : bz) - (realB.oz || 0)) < 0.05)));
    };
    const A = CBZ.city && CBZ.city.arena;
    const cl = GAR.lot || (A && A.chopShop);
    if (GAR.built && cl && ((lot && cl === lot) || (cl.building && matchB(cl.building, cl.cx, cl.cz)) || isModHostDown(cl, cl.building))) {
      freeGarage(GAR); dropGarCols(GAR.cols); GAR.built = null; GAR.bounds = null; GAR.lot = null;
    }
    TGAR.forEach(function (R, tl) {
      if ((lot && tl === lot) || (tl.building && matchB(tl.building, tl.cx, tl.cz)) || isModHostDown(tl, tl.building)) {
        freeGarage(R); dropGarCols(R.cols); TGAR.delete(tl);
      }
    });
  });
  CBZ.cityModGarageAudit = function () { return GAR.stats ? Object.assign({ built: !!GAR.group }, GAR.stats) : null; };

})();
