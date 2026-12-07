/* npc-muzzle-cones.mjs — Before/After visual verification for the NPC muzzle
   flash zombie-cone bug in Gang City (src/systems/gunfx.js).

   ROOT CAUSE (introduced in f9d52659):
     CBZ.muzzleFlash gave each InstancedMesh flame cone ("gunfx-flash-plumes")
     plLife = life * 0.9 while the parent flash record lived for 1.0 * life.
     On any frame landing in [0.9 * life, 1.0 * life) — routine at 60 fps —
     priority 54.5 zeroed the expired plume matrix and stopped ticking it,
     then priority 99.9 reAnchor() for NPCs overwrote ZERO_M back to full
     scale with its instanceColor still set, leaving weird white additive
     cones permanently frozen in mid-air across Gang City.

   AFTER:
     - reAnchor() checks f.life > 0, plLife[pl] > 0, and a per-slot generation
       counter before touching any plume matrix; expiry clears both matrix and
       color via killPlume() and detaches f.pl = -1; roundsReset() clears all
       live flashes and plumes.
     - ensurePlume() uses a soft fiery orange-gold gradient texture with
       FrontSide rendering so active mid-shot flashes read as real flame
       rather than solid white cones, and vanish completely with 0 leftovers. */

import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const STAGE_HELPERS = `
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
    const list = (CBZ.cityPeds || []).filter((p) => p && !p.dead && p.group && p.char && p.pos);
    // Prefer peds already closest to the camera/anchor so their full 3D mesh rig is active
    list.sort((a, b) => Math.hypot(a.pos.x - cx, a.pos.z - cz) - Math.hypot(b.pos.x - cx, b.pos.z - cz));
    return list.slice(0, n);
  }
  function poseShooter(p, x, z, aimX, aimY, aimZ, weapon) {
    p.dead = false;
    p.armed = true;
    p.weapon = weapon;
    p.ammo = 60;
    p.pos.set(x, 0.08, z);
    if (p.vel) p.vel.set(0, 0, 0);
    p.speed = 0;
    p.group.position.set(x, 0.08, z);
    p.yaw = Math.atan2(aimX - x, aimZ - z);
    p.group.rotation.y = p.yaw;
    p._gunLowered = false;
    p.aimT = 2.0;
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
    if (CBZ.actorAimAt) CBZ.actorAimAt(p, aimX, aimY, aimZ);
    p.group.updateMatrixWorld(true);
  }
  function fireNpcShot(p, aimX, aimY, aimZ) {
    if (CBZ.actorAimAt) CBZ.actorAimAt(p, aimX, aimY, aimZ);
    p.group.updateMatrixWorld(true);
    let from = null;
    if (CBZ.actorMuzzle) { try { from = CBZ.actorMuzzle(p); } catch (_) {} }
    if (!from) {
      const dx = aimX - p.pos.x, dz = aimZ - p.pos.z, dl = Math.hypot(dx, dz) || 1;
      from = { x: p.pos.x + dx / dl * 0.6, y: 1.42, z: p.pos.z + dz / dl * 0.6 };
    }
    CBZ.tracer(from, { x: aimX, y: aimY, z: aimZ }, {
      muzzleScale: 1.2, hit: false, shooter: p, weapon: p.weapon, brass: false,
    });
  }
`;

export default layout3dPreset({
  id: "npc-muzzle-cones",
  title: "Gang City NPC muzzle flash zombie cones",
  description: "Verifies that NPC gunshots no longer leave floating white muzzle-flash cones frozen in mid-air after firing stops, and that active mid-shot muzzle flashes render as realistic soft orange flame on the barrel.",
  subjects: [
    {
      id: "npc-cones-street-day",
      kind: "fake3d",
      label: "Downtown street — 0.7 s AFTER an NPC gang firefight (daylight)",
      focus: "BEFORE: 18 NPC shots leave weird floating white cones permanently frozen in mid-air along the street long after firing stops. AFTER: 0 cones left behind.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.28);
        const A = pickStreetAnchor(H, 0);
        CBZ.player.pos.set(A.cx - A.nx * 7.5, 0.1, A.cz - A.nz * 7.5);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(3, A.cx, A.cz);
        if (shooters.length < 2) return null;
        const weapons = ["ak47", "carbine", "smg"];
        const aimX = A.cx + A.tx * 24, aimY = 1.45, aimZ = A.cz + A.tz * 24;
        for (let burst = 0; burst < 6; burst++) {
          for (let s = 0; s < shooters.length; s++) {
            const lat = -4.5 + s * 3.0 + burst * 0.55;
            const dep = -1.6 + s * 1.5;
            poseShooter(shooters[s], A.cx + A.tx * lat + A.nx * dep, A.cz + A.tz * lat + A.nz * dep,
              aimX, aimY + (burst % 2) * 0.25, aimZ, weapons[s % weapons.length]);
          }
          CBZ.stepSim(0.016);
          for (let s = 0; s < shooters.length; s++) {
            fireNpcShot(shooters[s], aimX, aimY + (burst % 2) * 0.25, aimZ);
          }
          for (let f = 0; f < 5; f++) CBZ.stepSim(0.016);
        }
        for (let f = 0; f < 45; f++) CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 7.5 - A.tx * 2.0;
        const camZ = A.cz - A.nz * 7.5 - A.tz * 2.0;
        const lookX = A.cx + A.tx * 1.2, lookZ = A.cz + A.tz * 1.2;
        return {
          pos: [camX, 2.35, camZ],
          look: [lookX, 1.35, lookZ],
          fov: 58,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "npc-cones-closeup-day",
      kind: "fake3d",
      label: "Close-up — Street 0.7 s AFTER an NPC rifle burst",
      focus: "BEFORE: a trail of 5 weird solid white cones stays frozen in mid-air where the NPC fired his AK-47 burst. AFTER: completely clean street with 0 lingering cones.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.28);
        const A = pickStreetAnchor(H, 1);
        CBZ.player.pos.set(A.cx - A.nx * 4.5, 0.1, A.cz - A.nz * 4.5);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(1, A.cx, A.cz);
        if (!shooters.length) return null;
        const p = shooters[0];
        const aimX = A.cx + A.tx * 18, aimY = 1.45, aimZ = A.cz + A.tz * 18;
        for (let burst = 0; burst < 5; burst++) {
          const lat = -1.4 + burst * 0.55;
          poseShooter(p, A.cx + A.tx * lat, A.cz + A.tz * lat, aimX, aimY + (burst % 2) * 0.15, aimZ, "ak47");
          CBZ.stepSim(0.016);
          fireNpcShot(p, aimX, aimY + (burst % 2) * 0.15, aimZ);
          for (let f = 0; f < 5; f++) CBZ.stepSim(0.016);
        }
        // Wait 0.72 s after firing stops, holding the NPC visibly on screen
        for (let f = 0; f < 45; f++) {
          poseShooter(p, A.cx + A.tx * 1.6, A.cz + A.tz * 1.6, aimX, aimY, aimZ, "ak47");
          CBZ.stepSim(0.016);
        }
        const camX = A.cx - A.nx * 3.8 + A.tx * 0.4;
        const camZ = A.cz - A.nz * 3.8 + A.tz * 0.4;
        return {
          pos: [camX, 1.72, camZ],
          look: [A.cx + A.tx * 0.5, 1.38, A.cz + A.tz * 0.5],
          fov: 56,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "npc-cones-street-night",
      kind: "fake3d",
      label: "Night firefight aftermath — 0.7 s AFTER shooting stops",
      focus: "BEFORE: bright glowing white cones litter the night street permanently after NPCs stop firing. AFTER: night street is completely clean once muzzle flashes expire.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.76);
        const A = pickStreetAnchor(H, 2);
        CBZ.player.pos.set(A.cx - A.nx * 7.5, 0.1, A.cz - A.nz * 7.5);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(3, A.cx, A.cz);
        if (shooters.length < 2) return null;
        const weapons = ["carbine", "ak47", "sidearm"];
        const aimX = A.cx + A.tx * 24, aimY = 1.45, aimZ = A.cz + A.tz * 24;
        for (let burst = 0; burst < 6; burst++) {
          for (let s = 0; s < shooters.length; s++) {
            const lat = -4.0 + s * 2.8 + burst * 0.5;
            const dep = -1.4 + s * 1.4;
            poseShooter(shooters[s], A.cx + A.tx * lat + A.nx * dep, A.cz + A.tz * lat + A.nz * dep,
              aimX, aimY + (burst % 2) * 0.2, aimZ, weapons[s % weapons.length]);
          }
          CBZ.stepSim(0.016);
          for (let s = 0; s < shooters.length; s++) {
            fireNpcShot(shooters[s], aimX, aimY + (burst % 2) * 0.2, aimZ);
          }
          for (let f = 0; f < 5; f++) CBZ.stepSim(0.016);
        }
        for (let f = 0; f < 45; f++) CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 7.5 - A.tx * 1.5;
        const camZ = A.cz - A.nz * 7.5 - A.tz * 1.5;
        return {
          pos: [camX, 2.3, camZ],
          look: [A.cx + A.tx * 1.2, 1.35, A.cz + A.tz * 1.2],
          fov: 58,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
    {
      id: "npc-flash-live-midshot",
      kind: "fake3d",
      label: "Active NPC muzzle flash WHILE firing (0.016 s mid-shot)",
      focus: "BEFORE: even while firing, double-sided untextured additive plume clips to a flat sharp white paper cone. AFTER: soft warm orange-gold flame plume that fades smoothly to zero with 0 cones left behind.",
      view: `
        ${STAGE_HELPERS}
        if (CBZ.dayPhase) CBZ.dayPhase(0.28);
        const A = pickStreetAnchor(H, 3);
        CBZ.player.pos.set(A.cx - A.nx * 3.8, 0.1, A.cz - A.nz * 3.8);
        for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
        clearAllPlumes();
        const shooters = pickShooters(1, A.cx, A.cz);
        if (!shooters.length) return null;
        const p = shooters[0];
        const aimX = A.cx + A.tx * 18, aimY = 1.45, aimZ = A.cz + A.tz * 18;
        poseShooter(p, A.cx, A.cz, aimX, aimY, aimZ, "ak47");
        CBZ.stepSim(0.016);
        fireNpcShot(p, aimX, aimY, aimZ);
        CBZ.stepSim(0.016);
        const camX = A.cx - A.nx * 3.4 + A.tx * 0.7;
        const camZ = A.cz - A.nz * 3.4 + A.tz * 0.7;
        return {
          pos: [camX, 1.68, camZ],
          look: [A.cx + A.tx * 0.7, 1.42, A.cz + A.tz * 0.7],
          fov: 52,
          stand: [camX, 0.1, camZ],
          steps: 0,
        };
      `,
    },
  ],
});
