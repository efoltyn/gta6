/* TANK BUILDING-IMPACT SMOKE — timeline & realism check.
   Fires real 120mm tank rounds from an M1A2 Abrams into a Gang City building
   and photographs the smoke/dust evolution from impact (0.25s) through 16s,
   plus a two-shot salvo. */

const subjects = [
  {
    id: "impact-025s",
    label: "Tank Round on Building — t = 0.25s (Impact Burst)",
    focus: "Immediate detonation against the masonry wall: brief flash, concrete/plaster dust ejection, and initial soot/propellant puff expanding outward from the hit point.",
    action: "fire1",
    steps: 5, // 0.25s at 1/20
  },
  {
    id: "plume-15s",
    label: "Tank Round on Building — t = 1.5s (Early Billow)",
    focus: "1.5s after impact: turbulent dust & smoke billowing away from the breach and lifting. Should look soft, wispy, and grounded to the wall hit — never a hard plastic/clay cauliflower sphere or clipping through the building.",
    action: "advance",
    steps: 25, // cumulative 1.5s
  },
  {
    id: "plume-45s",
    label: "Tank Round on Building — t = 4.5s (Thinning & Dispersal)",
    focus: "4.5s after impact: a 120mm tank shell's dust & smoke should be visibly thinning, breaking into wisps, and drifting away with the wind — not swelling into a dense 16m mushroom cloud.",
    action: "advance",
    steps: 60, // cumulative 4.5s
  },
  {
    id: "plume-90s",
    label: "Tank Round on Building — t = 9.0s (Cleared)",
    focus: "9.0s after impact: smoke from a single tank shell should have dissipated cleanly so the damaged facade is clearly visible. BEFORE: a massive 20m opaque smoke balloon still hangs over the building with fade still at 1.0.",
    action: "advance",
    steps: 90, // cumulative 9.0s
  },
  {
    id: "plume-16s",
    label: "Tank Round on Building — t = 16.0s (Long Aftermath)",
    focus: "16.0s after impact: BEFORE still renders a giant 24m artificial cauliflower cloud floating 25m above the building (27s total lifetime). AFTER: zero lingering smoke.",
    action: "advance",
    steps: 140, // cumulative 16.0s
  },
  {
    id: "salvo-2shots",
    label: "Two-Shot Tank Salvo on Building — 2.0s After 2nd Hit",
    focus: "Firing two tank rounds 2.5s apart into adjacent sections of the facade (captured 2.0s after shot 2). Tests multi-shot behavior, facade depth intersection, and ensures rapid shots do not merge into a 70-second mega-capsule.",
    action: "salvo",
    steps: 40,
  },
];

async function stage(input) {
  const C = window.CBZ;
  const T = window.THREE;
  if (!C || !T) return { ok: false, error: "no CBZ/THREE" };
  const sub = input.subject || {};

  if (!window.__tankSmokeRig) {
    C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    C.CONFIG.GANG_PERSIST = false;
    C.CONFIG.CONTROLS_AUTO = false;
    document.querySelector('.mode-btn[data-mode="city"]')?.click();
    document.getElementById("playBtn")?.click();
    const end = Date.now() + 240000;
    while (!(C.game && C.game.state === "playing" && (C.city?.arena || C.city)?.lots?.length)) {
      if (Date.now() > end) throw Error("City boot timeout");
      await new Promise((r) => setTimeout(r, 250));
    }
    await new Promise((r) => setTimeout(r, 1500));
    try { if (C.setQualityLevel) C.setQualityLevel(3); } catch (_) {}
    try { if (C.volNoise && C.volNoise.finish) C.volNoise.finish(); } catch (_) {}
    window.requestAnimationFrame = () => 0;
    await new Promise((r) => setTimeout(r, 250));

    const root = C.city.arena.root;
    const x = 6000, z = 6000;
    const pad = new T.Mesh(
      new T.BoxGeometry(180, 0.2, 180),
      new T.MeshLambertMaterial({ color: 0x45494f })
    );
    pad.position.set(x, -0.1, z);
    root.add(pad);

    const building = C.cityMakeBuilding(root, x, z, 20, 14, 5, 0xc2ad95, 1, {
      facade: "office",
      dress: { style: "brick" },
    });
    const lot = { cx: x, cz: z, w: 24, d: 18, building, kind: "office" };
    C.structure.extraLots.push(lot);

    await C.milModels.load(["m1_abrams"]);
    const tank = C.citySpawnMilitaryUnit("m1_abrams", x - 4, z + 24, Math.PI, { y: 0 });
    if (!tank) throw Error("Missing Abrams tank");
    C.markCollidersDirty?.();
    C.player.pos.set(x - 4, 1, z + 25);
    if (!C.cityBoardMilitaryVehicle(tank)) throw Error("Cannot enter tank");

    const css = document.createElement("style");
    C.renderer.domElement.id = "smokeCanvas";
    css.textContent = "body * {visibility:hidden!important} #smokeCanvas {visibility:visible!important}";
    document.head.appendChild(css);

    // Inspect volfx meshes directly to measure active smoke size/life/fade
    const findVolMeshes = () => {
      const out = [];
      C.scene.traverse((o) => {
        if (o && (o.name === "volfx" || o.name === "volfxHeavy") && o.visible && o.material && o.material.uniforms) {
          const U = o.material.uniforms;
          out.push({
            name: o.name,
            t: +(U.uT.value || 0).toFixed(2),
            rs: +(U.uBall.value.z || 0).toFixed(2),
            rise: +(U.uBall.value.w || 0).toFixed(2),
            fade: +(U.uSmoke.value.y || 0).toFixed(3),
            sig: +(U.uSmoke.value.x || 0).toFixed(3),
            dustW: +(U.uSmoke.value.w || 0).toFixed(3),
          });
        }
      });
      return out;
    };

    window.__tankSmokeRig = { lot, building, tank, findVolMeshes, elapsed: 0 };
    // Settle initial scene
    for (let i = 0; i < 8; i++) {
      if (C.dayPhase) try { C.dayPhase(0.32); } catch (_) {}
      C.player.hp = 100;
      C.hitstop = C.slowmo = 0;
      C.stepSim(1 / 20);
    }
  }

  const rig = window.__tankSmokeRig;
  const b = rig.building;
  const gy = b.gy || 0;
  const faceZ = b.oz + b.d / 2;

  const step = (n) => {
    for (let i = 0; i < n; i++) {
      if (C.dayPhase) try { C.dayPhase(0.32); } catch (_) {}
      C.cam.yaw = 0;
      C.cam.pitch = (C.CAM_DEFAULT_PITCH ?? 0.46) - 0.052;
      C.player.hp = 100;
      if (C.game) { C.game.invuln = 999; C.game.wanted = 0; C.game.heat = 0; }
      C.hitstop = C.slowmo = 0;
      C.stepSim(1 / 20);
      rig.elapsed += 1 / 20;
    }
  };

  const fireAt = (aimX, aimY) => {
    C.camera.position.set(aimX, gy + 5, faceZ + 24);
    C.camera.lookAt(aimX, gy + aimY, faceZ);
    C.camera.updateMatrixWorld(true);
    rig.tank.fireCD = 0;
    if (!C.cityArmorFire()) throw Error("Tank did not fire");
  };

  if (sub.action === "fire1") {
    if (C.cityBlastFxReset) try { C.cityBlastFxReset(); } catch (_) {}
    rig.elapsed = 0;
    fireAt(b.ox - 3.5, 4.2);
    step(sub.steps);
  } else if (sub.action === "advance") {
    step(sub.steps);
  } else if (sub.action === "salvo") {
    if (C.cityBlastFxReset) try { C.cityBlastFxReset(); } catch (_) {}
    rig.elapsed = 0;
    fireAt(b.ox - 4.5, 4.2);
    step(50); // 2.5s
    fireAt(b.ox + 3.5, 5.5);
    step(sub.steps); // 2.0s after 2nd shot
  }

  // Wide 3/4 view showing both the building facade and full sky above so any
  // oversized or lingering plume is completely visible in frame.
  const cam = C.camera;
  cam.position.set(b.ox + 12, gy + 11, faceZ + 34);
  cam.aspect = input.width / input.height;
  cam.fov = 55;
  cam.near = 0.25;
  cam.lookAt(b.ox, gy + b.h * 0.62, faceZ - 1);
  cam.updateProjectionMatrix();
  C.skySync?.();
  C.renderer.render(C.scene, cam);

  const vols = rig.findVolMeshes();
  const vAud = C.volfx && C.volfx.audit ? C.volfx.audit() : {};
  const bAud = C.blastFxAudit ? C.blastFxAudit() : {};
  const maxRs = vols.reduce((m, v) => Math.max(m, v.rs), 0);
  const maxFade = vols.reduce((m, v) => Math.max(m, v.fade), 0);
  const maxRise = vols.reduce((m, v) => Math.max(m, v.rise), 0);

  return {
    ok: true,
    elapsed: +rig.elapsed.toFixed(2),
    vols,
    volAudit: vAud,
    blastAudit: bAud,
    metrics: {
      activeVolumes: vols.length,
      maxSmokeRadiusM: +maxRs.toFixed(1),
      maxSmokeRiseM: +maxRise.toFixed(1),
      maxSmokeOpacity: +maxFade.toFixed(2),
      livePuffs: bAud.puffsLive || 0,
    },
  };
}

export default {
  id: "tank-building-smoke",
  defaultBefore: "https://efoltyn.github.io/gta6/gang-city.html",
  title: "Tank Shell vs Building — Impact Smoke Realism & Duration",
  description: "120mm Abrams tank rounds fired into a Gang City building facade: comparing impact burst, plume look, facade intersection, and dissipation from 0.25s to 16s.",
  readyExpression: "window.CBZ?.stepSim && document.getElementById('playBtn')",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  viewport: { width: 960, height: 600 },
  metrics: {
    activeVolumes: { label: "Live smoke volumes" },
    maxSmokeRadiusM: { label: "Smoke radius", unit: "m" },
    maxSmokeRiseM: { label: "Smoke rise", unit: "m" },
    maxSmokeOpacity: { label: "Smoke fade (0-1)" },
    livePuffs: { label: "Sprite puffs" },
  },
  subjects,
  stage,
};
