/* npc-muzzle-cones.mjs — Before/After visual verification for BOTH:
     1) Live NPC muzzle flash quality on REAL armed AIs actively aiming & firing
        rifles (AK-47, M4 carbine) and pistols in daylight and at night.
     2) Elimination of the zombie floating cones permanently left behind in
        mid-air after NPC gunfights end.

   BEFORE (1307da4d):
     - Active muzzle flashes are a rigid double-sided flat white LatheGeometry
       cone + plain blurry dot with zero dynamic muzzle illumination.
     - reAnchor() at priority 99.9 resurrects expired plume matrices after
       plLife (0.9*life) hits 0, leaving glowing white cones frozen in mid-air
       all across the street forever.

   AFTER:
     - Crossed 3D jagged multi-lobe flame + compensator side-vent + 6-petal
       starburst crown cards with fiery gradient & spark streaks, rolled
       randomly around the bore each shot, plus spiky core glow, dynamic warm
       muzzle PointLight illuminating the AI/gun/street, subtle propellant
       smoke wisp, and full-hierarchy matrix re-anchoring locked to the barrel.
     - Generation-guarded killPlume + reAnchor liveness check leaves 0 cones
       behind once firing stops. */

import { layout3dPreset } from "./lib/layout3d-stage.mjs";

export const STAGE_HELPERS = `
  function clearAllPlumes() {
    if (CBZ.roundsReset) CBZ.roundsReset();
    const pm = CBZ.scene && CBZ.scene.getObjectByName && CBZ.scene.getObjectByName("gunfx-flash-plumes");
    if (pm && pm.instanceMatrix) {
      const z = new THREE.Matrix4().makeScale(0, 0, 0);
      const blk = new THREE.Color(0, 0, 0);
      for (let i = 0; i < pm.count; i++) {
        pm.setMatrixAt(i, z);
        if (pm.setColorAt) pm.setColorAt(i, blk);
      }
      pm.instanceMatrix.needsUpdate = true;
      if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    }
  }
  function pickStreetAnchor(H, idx) {
    const lots = H.lots((l, b) => b && b.h >= 12 && b.door);
    const l = lots[idx] || lots[0];
    if (!l) return { cx: 0, cz: -680, nx: 0, nz: -1, tx: 1, tz: 0 };
    const F = H.frame(l.building);
    const p = F.at(-8.0, 0, 0.12);
    return { cx: p.x, cz: p.z, nx: F.nx, nz: F.nz, tx: F.tx, tz: F.tz };
  }
  function pickShooters(n, cx, cz) {
    // Prefer real city peds/cops whose full 3D mesh group is already near & active
    const all = (CBZ.cityPeds || []).concat(CBZ.cityCops || []);
    const list = all.filter((p) => p && !p.dead && !p.inCar && !p._inCar && p.group && p.char && p.char.parts && p.pos);
    list.sort((a, b) => {
      const va = a.group.visible ? 0 : 1, vb = b.group.visible ? 0 : 1;
      if (va !== vb) return va - vb;
      return Math.hypot(a.pos.x - cx, a.pos.z - cz) - Math.hypot(b.pos.x - cx, b.pos.z - cz);
    });
    return list.slice(0, n);
  }
  function poseShooter(p, x, z, aimX, aimY, aimZ, weapon) {
    const tgt = { pos: new THREE.Vector3(aimX, aimY, aimZ) };
    p.dead = false;
    p.armed = true;
    p.weapon = weapon;
    p.ammo = 60;
    p._holstered = false;
    p._gunLowered = false;
    p._gunHidden = false;
    p.surrender = false;
    p.surrenderT = 0;
    p.ko = 0;
    p.koT = 0;
    if (p._phys) { p._phys.down = 0; p._phys.air = false; p._phys.heldBy = null; }
    p.pos.set(x, 0.08, z);
    if (p.vel) p.vel.set(0, 0, 0);
    p.speed = 0;
    p.group.visible = true;
    p.group.position.set(x, 0.08, z);
    p.yaw = Math.atan2(aimX - x, aimZ - z);
    p.group.rotation.y = p.yaw;
    // Pass target object { pos } so actorAimAt triggers gunDiscipline ("fired", lv=3),
    // shows the 3D weapon prop, and puts both arms into the shouldered aiming stance!
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
    if (CBZ.gunDiscipline && CBZ.gunDiscipline.trigger) {
      try { CBZ.gunDiscipline.trigger(p, "fired"); } catch (_) {}
    }
    if (CBZ.actorAimAt) CBZ.actorAimAt(p, tgt, 1.0);
    p.group.updateMatrixWorld(true);
    return tgt;
  }
  function fireNpcShot(p, aimX, aimY, aimZ) {
    const tgt = poseShooter(p, p.pos.x, p.pos.z, aimX, aimY, aimZ, p.weapon);
    let from = null;
    if (CBZ.actorMuzzle) { try { from = CBZ.actorMuzzle(p); } catch (_) {} }
    if (!from) {
      const dx = aimX - p.pos.x, dz = aimZ - p.pos.z, dl = Math.hypot(dx, dz) || 1;
      from = { x: p.pos.x + dx / dl * 0.65, y: 1.42, z: p.pos.z + dz / dl * 0.65 };
    }
    CBZ.tracer(from, { x: aimX, y: aimY, z: aimZ }, {
      muzzleScale: 1.0, hit: false, shooter: p, weapon: p.weapon, brass: false,
    });
    return tgt;
  }
`;

export default layout3dPreset({
  id: "npc-muzzle-cones",
  title: "Gang City NPC muzzle flashes & zombie cone fix",
  description: "Shows real armed AIs actively aiming & firing rifles and pistols (side, front-3/4, night, multi-AI firefight) plus post-firefight aftermath confirming 0 zombie cones left behind.",
  subjects: [
    {
      id: "ai-firing-ak47-day",
      kind: "fake3d",
      label: "Armed AI actively firing AK-47 (side/3-quarter close-up, daylight)",
      focus: "BEFORE: rigid flat-white geometric cone sticking off the rifle barrel. AFTER: jagged fiery orange-gold flame jet with compensator side vents, glowing starburst core & smoke wisp locked onto the AK-47 barrel tip.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.28);
        const A = pickStreetAnchor(H, 0);
        CBZ.player.pos.set(A.cx - A.nx * 3.0, 0.1, A.cz - A.nz * 3.0);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(1, A.cx, A.cz);
        if (!shooters.length) return null;
        const p = shooters[0];
        const aimX = A.cx + A.tx * 20, aimY = 1.45, aimZ = A.cz + A.tz * 20;
        for (let i = 0; i < 4; i++) { poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "ak47"); CBZ.stepSim(0.016); }
        fireNpcShot(p, aimX, aimY, aimZ);
        poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "ak47");
        CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 2.5 + A.tx * 0.65;
        const camZ = A.cz - A.nz * 2.5 + A.tz * 0.65;
        return {
          pos: [camX, 1.56, camZ],
          look: [A.cx + A.tx * 0.45, 1.38, A.cz + A.tz * 0.45],
          fov: 46,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "ai-firing-m4-night",
      kind: "fake3d",
      label: "Armed AI firing M4 carbine at night (front 3/4 view)",
      focus: "BEFORE: flat white cone with no muzzle illumination on the AI or street. AFTER: fiery jagged flame jet + front 6-petal starburst crown + dynamic warm muzzle light illuminating the AI's face, rifle, jacket & street.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.76);
        const A = pickStreetAnchor(H, 1);
        CBZ.player.pos.set(A.cx - A.nx * 3.0 + A.tx * 2.0, 0.1, A.cz - A.nz * 3.0 + A.tz * 2.0);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(1, A.cx, A.cz);
        if (!shooters.length) return null;
        const p = shooters[0];
        const aimX = A.cx + A.tx * 18 - A.nx * 6, aimY = 1.45, aimZ = A.cz + A.tz * 18 - A.nz * 6;
        for (let i = 0; i < 4; i++) { poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "carbine"); CBZ.stepSim(0.016); }
        fireNpcShot(p, aimX, aimY, aimZ);
        poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "carbine");
        CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 2.3 + A.tx * 1.9;
        const camZ = A.cz - A.nz * 2.3 + A.tz * 1.9;
        return {
          pos: [camX, 1.54, camZ],
          look: [A.cx + A.tx * 0.3, 1.38, A.cz + A.tz * 0.3],
          fov: 48,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "ai-firing-pistol-closeup",
      kind: "fake3d",
      label: "Armed AI aiming & firing a pistol (close-up)",
      focus: "BEFORE: rigid white cone sticking off the pistol slide. AFTER: crisp compact fiery starburst flash & side vent locked dead-center on the pistol muzzle.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.74);
        const A = pickStreetAnchor(H, 2);
        CBZ.player.pos.set(A.cx - A.nx * 2.8, 0.1, A.cz - A.nz * 2.8);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(1, A.cx, A.cz);
        if (!shooters.length) return null;
        const p = shooters[0];
        const aimX = A.cx + A.tx * 16, aimY = 1.45, aimZ = A.cz + A.tz * 16;
        for (let i = 0; i < 4; i++) { poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "deagle"); CBZ.stepSim(0.016); }
        fireNpcShot(p, aimX, aimY, aimZ);
        poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "deagle");
        CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 2.2 + A.tx * 0.55;
        const camZ = A.cz - A.nz * 2.2 + A.tz * 0.55;
        return {
          pos: [camX, 1.54, camZ],
          look: [A.cx + A.tx * 0.4, 1.40, A.cz + A.tz * 0.4],
          fov: 46,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "ai-firefight-live-night",
      kind: "fake3d",
      label: "Live 2-AI street firefight at night (mid-burst)",
      focus: "BEFORE: earlier burst shots already leave floating white zombie cones behind while active shots show flat white cones. AFTER: both AIs light up the street with jagged fiery flashes and 0 leftover cones.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.76);
        const A = pickStreetAnchor(H, 3);
        CBZ.player.pos.set(A.cx - A.nx * 6.0, 0.1, A.cz - A.nz * 6.0);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(2, A.cx, A.cz);
        if (shooters.length < 2) return null;
        const p0 = shooters[0], p1 = shooters[1];
        // Fire 3 prior rounds each while strafing, then capture round 4 LIVE mid-flash!
        for (let b = 0; b < 3; b++) {
          const x0 = A.cx - A.tx * (3.6 - b * 0.45), z0 = A.cz - A.tz * (3.6 - b * 0.45);
          const x1 = A.cx + A.tx * (3.6 - b * 0.45), z1 = A.cz + A.tz * (3.6 - b * 0.45);
          poseShooter(p0, x0, z0, x1, 1.42, z1, "ak47");
          poseShooter(p1, x1, z1, x0, 1.42, z0, "carbine");
          CBZ.stepSim(0.016);
          fireNpcShot(p0, x1, 1.42, z1);
          fireNpcShot(p1, x0, 1.42, z0);
          for (let f = 0; f < 5; f++) {
            poseShooter(p0, x0, z0, x1, 1.42, z1, "ak47");
            poseShooter(p1, x1, z1, x0, 1.42, z0, "carbine");
            CBZ.stepSim(0.016);
          }
        }
        // Final active shot captured 1 frame in (0.016 s)
        const fx0 = A.cx - A.tx * 2.2, fz0 = A.cz - A.tz * 2.2;
        const fx1 = A.cx + A.tx * 2.2, fz1 = A.cz + A.tz * 2.2;
        poseShooter(p0, fx0, fz0, fx1, 1.42, fz1, "ak47");
        poseShooter(p1, fx1, fz1, fx0, 1.42, fz0, "carbine");
        fireNpcShot(p0, fx1, 1.42, fz1);
        fireNpcShot(p1, fx0, 1.42, fz0);
        CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 5.6;
        const camZ = A.cz - A.nz * 5.6;
        return {
          pos: [camX, 1.85, camZ],
          look: [A.cx, 1.38, A.cz],
          fov: 54,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "aftermath-day-street",
      kind: "fake3d",
      label: "Daytime firefight aftermath — 0.7 s AFTER AIs stop firing",
      focus: "BEFORE: floating white zombie cones remain frozen permanently in mid-air across the street beside the armed AIs. AFTER: 0 cones left behind anywhere.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.28);
        const A = pickStreetAnchor(H, 0);
        CBZ.player.pos.set(A.cx - A.nx * 6.5, 0.1, A.cz - A.nz * 6.5);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(2, A.cx, A.cz);
        if (shooters.length < 2) return null;
        const aimX = A.cx + A.tx * 22, aimY = 1.45, aimZ = A.cz + A.tz * 22;
        for (let burst = 0; burst < 6; burst++) {
          for (let s = 0; s < shooters.length; s++) {
            const lat = -3.4 + s * 2.4 + burst * 0.55;
            const dep = -0.8 + s * 1.4;
            poseShooter(shooters[s], A.cx + A.tx * lat + A.nx * dep, A.cz + A.tz * lat + A.nz * dep,
              aimX, aimY, aimZ, s === 0 ? "ak47" : "carbine");
          }
          CBZ.stepSim(0.016);
          for (let s = 0; s < shooters.length; s++) fireNpcShot(shooters[s], aimX, aimY, aimZ);
          for (let f = 0; f < 5; f++) CBZ.stepSim(0.016);
        }
        // Hold shooters posed with rifles in frame for 0.72 s of complete silence
        for (let f = 0; f < 45; f++) {
          for (let s = 0; s < shooters.length; s++) {
            const lat = 0.6 + s * 2.2, dep = -0.8 + s * 1.4;
            poseShooter(shooters[s], A.cx + A.tx * lat + A.nx * dep, A.cz + A.tz * lat + A.nz * dep,
              aimX, aimY, aimZ, s === 0 ? "ak47" : "carbine");
          }
          CBZ.stepSim(0.016);
        }
        const camX = A.cx - A.nx * 6.2 - A.tx * 0.8;
        const camZ = A.cz - A.nz * 6.2 - A.tz * 0.8;
        return {
          pos: [camX, 1.95, camZ],
          look: [A.cx + A.tx * 0.5, 1.35, A.cz + A.tz * 0.5],
          fov: 56,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "aftermath-night-street",
      kind: "fake3d",
      label: "Night firefight aftermath — 0.7 s AFTER AIs stop firing",
      focus: "BEFORE: bright glowing white zombie cones litter the dark street permanently after firing stops. AFTER: completely clean night street with 0 lingering cones.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.76);
        const A = pickStreetAnchor(H, 2);
        CBZ.player.pos.set(A.cx - A.nx * 6.5, 0.1, A.cz - A.nz * 6.5);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(2, A.cx, A.cz);
        if (shooters.length < 2) return null;
        const aimX = A.cx + A.tx * 22, aimY = 1.45, aimZ = A.cz + A.tz * 22;
        for (let burst = 0; burst < 6; burst++) {
          for (let s = 0; s < shooters.length; s++) {
            const lat = -3.4 + s * 2.4 + burst * 0.55;
            const dep = -0.8 + s * 1.4;
            poseShooter(shooters[s], A.cx + A.tx * lat + A.nx * dep, A.cz + A.tz * lat + A.nz * dep,
              aimX, aimY, aimZ, s === 0 ? "carbine" : "ak47");
          }
          CBZ.stepSim(0.016);
          for (let s = 0; s < shooters.length; s++) fireNpcShot(shooters[s], aimX, aimY, aimZ);
          for (let f = 0; f < 5; f++) CBZ.stepSim(0.016);
        }
        for (let f = 0; f < 45; f++) {
          for (let s = 0; s < shooters.length; s++) {
            const lat = 0.6 + s * 2.2, dep = -0.8 + s * 1.4;
            poseShooter(shooters[s], A.cx + A.tx * lat + A.nx * dep, A.cz + A.tz * lat + A.nz * dep,
              aimX, aimY, aimZ, s === 0 ? "carbine" : "ak47");
          }
          CBZ.stepSim(0.016);
        }
        const camX = A.cx - A.nx * 6.2 - A.tx * 0.8;
        const camZ = A.cz - A.nz * 6.2 - A.tz * 0.8;
        return {
          pos: [camX, 1.95, camZ],
          look: [A.cx + A.tx * 0.5, 1.35, A.cz + A.tz * 0.5],
          fov: 56,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
  ],
});
