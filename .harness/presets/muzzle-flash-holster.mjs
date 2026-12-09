/* muzzle-flash-holster.mjs — "the muzzle flash stays in front of him after he
   puts the gun away".

   The mechanism (systems/gunfx.js): a round was switched off only AFTER its
   strike (impact + bullet hole) returned, inside the same always-updater that
   fades every muzzle flash. One strike that throws, and that round throws
   again every frame: the fade never runs again, every flash alive stays lit,
   and an NPC's keeps being re-anchored to his chest, half a metre down the
   line of fire, after his gun is in the leather.

   Two pages, the same staging on both builds:
     natural   two NPCs fire bursts at a wall and the pavement, holster, 1 s
               passes. Metrics say whether any real strike threw ([always]).
     bad-hit   the same, but a bullet hole at one spot fails every time it is
               drawn (staged: CBZ.bulletHole throws for that point), which is
               what any real failing strike does: same round, same inputs.
   metrics: liveFlashes after the holster (should be 0), roundsLive, the
   always-chain errors seen. */

import { layout3dPreset } from "./lib/layout3d-stage.mjs";
import { STAGE_HELPERS } from "./npc-muzzle-cones.mjs";

function scene(badHit) {
  return `
    ${STAGE_HELPERS}
    if (CBZ.dayPhase) CBZ.dayPhase(0.78);
    const A = pickStreetAnchor(H, 1);
    CBZ.player.pos.set(A.cx - A.nx * 7.0 - A.tx * 2.0, 0.1, A.cz - A.nz * 7.0 - A.tz * 2.0);
    for (let i = 0; i < 8; i++) CBZ.stepSim(1 / 60);
    clearAllPlumes();
    const shooters = pickShooters(2, A.cx, A.cz);
    if (shooters.length < 2) return null;
    const errs = [];
    const ce = console.error;
    // HARNESS TRAP: ba fails a page on ANY console.error, and the loop logs
    // every caught updater throw. The staged throw is counted here and kept
    // out of the console; anything real still goes through (and fails it).
    console.error = function () {
      const m = (arguments[1] && arguments[1].message) || "";
      try { errs.push(String(arguments[0]) + " " + m); } catch (_) {}
      if (m.indexOf("staged:") === 0) return;
      return ce.apply(console, arguments);
    };
    const bh = CBZ.bulletHole;
    let bad = null, badThrows = 0;
    if (${badHit ? "true" : "false"}) {
      CBZ.bulletHole = function (pos) {
        if (!bad && pos) bad = { x: pos.x, y: pos.y, z: pos.z };
        if (bad && pos && Math.abs(pos.x - bad.x) < 0.05 && Math.abs(pos.y - bad.y) < 0.05 && Math.abs(pos.z - bad.z) < 0.05) {
          badThrows++;
          throw new Error("staged: this bullet hole cannot be drawn");
        }
        return bh.apply(this, arguments);
      };
    }
    // stand 3 m off the front wall; A fires into the wall, B into the pavement
    const sx = [A.cx - A.nx * 3.2 - A.tx * 1.2, A.cx - A.nx * 3.6 + A.tx * 1.2];
    const sz = [A.cz - A.nz * 3.2 - A.tz * 1.2, A.cz - A.nz * 3.6 + A.tz * 1.2];
    const aim = [
      [A.cx - A.nx * 0.8 - A.tx * 1.2, 1.5, A.cz - A.nz * 0.8 - A.tz * 1.2],
      [A.cx - A.nx * 1.4 + A.tx * 1.2, 0.6, A.cz - A.nz * 1.4 + A.tz * 1.2],
    ];
    try {
      for (let burst = 0; burst < 5; burst++) {
        for (let s = 0; s < 2; s++) poseShooter(shooters[s], sx[s], sz[s], aim[s][0], aim[s][1], aim[s][2], s ? "deagle" : "ak47");
        CBZ.stepSim(0.016);
        for (let s = 0; s < 2; s++) fireNpcShot(shooters[s], aim[s][0], aim[s][1], aim[s][2]);
        for (let f = 0; f < 4; f++) CBZ.stepSim(0.016);
      }
      // the last shot, then both put their guns away on the next frame
      for (let s = 0; s < 2; s++) fireNpcShot(shooters[s], aim[s][0], aim[s][1], aim[s][2]);
      CBZ.stepSim(0.016);
      for (let s = 0; s < 2; s++) if (CBZ.actorHolster) CBZ.actorHolster(shooters[s], true);
      // one second of nobody shooting
      for (let f = 0; f < 60; f++) CBZ.stepSim(1 / 60);
    } finally {
      CBZ.bulletHole = bh;
      console.error = ce;
    }
    const au = CBZ.gunfxFlashAudit ? CBZ.gunfxFlashAudit() : {};
    const alw = errs.filter((m) => m.indexOf("[always]") >= 0);
    const metrics = {
      liveFlashesAfterHolster: au.liveFlashes,
      zombiePlumes: au.zombiePlumes,
      roundsLive: CBZ.roundsLive ? CBZ.roundsLive() : null,
      alwaysErrors: alw.length,
      realAlwaysErrors: alw.filter((m) => m.indexOf("staged:") < 0).length,
      firstAlwaysError: alw[0] || null,
      stagedThrows: badThrows,
      holstered: shooters.map((p) => !!p._holstered),
    };
    const mx = (sx[0] + sx[1]) / 2, mz = (sz[0] + sz[1]) / 2;
    const camX = mx - A.nx * 3.4 - A.tx * 2.6, camZ = mz - A.nz * 3.4 - A.tz * 2.6;
    return {
      pos: [camX, 1.7, camZ],
      look: [mx, 1.3, mz],
      fov: 52,
      stand: [camX, 0.1, camZ],
      steps: 0,
      metrics: metrics,
    };
  `;
}

export default layout3dPreset({
  id: "muzzle-flash-holster",
  title: "Muzzle flash goes out when the gun goes away",
  description: "Two NPCs fire, holster, and one second later nothing of the flash is left, even when one bullet hole cannot be drawn.",
  subjects: [
    {
      id: "natural",
      kind: "play",
      label: "Two NPCs fire at a wall and the pavement, holster, 1 s later (night)",
      focus: "Should show no flash on either build unless a real strike throws; the metrics count always-chain errors.",
      view: scene(false),
    },
    {
      id: "bad-hit",
      kind: "play",
      label: "Same, but one bullet hole fails every time it is drawn, 1 s after holstering",
      focus: "BEFORE: the failing round throws every frame, so the flash never fades and rides in front of the NPC with his gun away. AFTER: the round is retired, the flash goes out, 0 live flashes.",
      view: scene(true),
    },
  ],
});
