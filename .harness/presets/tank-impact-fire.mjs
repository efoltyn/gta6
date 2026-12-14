/* TANK IMPACT FIREBALL & SMOKE HANDOFF — building wall + ground verification.
   Fires real 120mm tank rounds from an M1A2 Abrams into a Gang City building
   facade and onto open ground, photographing the complete explosion arc from
   t = 0.08s fireball flash through t = 9.0s clean dissipation. */

const subjects = [
  {
    id: "wall-008s",
    label: "Tank Round on Building — t = 0.08s (Impact Flash & Eruption)",
    focus: "Immediate 120mm tank shell detonation on a masonry building facade: incandescent white-gold fireball core, bright flash glare, radial sparks, and outward blast.",
    action: "fireWall",
    steps: 2, // 0.08s at 1/25
  },
  {
    id: "wall-025s",
    label: "Tank Round on Building — t = 0.25s (Boiling Fireball)",
    focus: "0.25s after impact: vivid orange-gold turbulent fireball boiling outward from the wall breach inside dark soot folds — BEFORE was almost pure grey smoke because uFC lagged ~4m behind smokeCentre() and sootIn smothered the outer shell.",
    action: "advance",
    steps: 4, // ~0.24s cumulative
  },
  {
    id: "wall-055s",
    label: "Tank Round on Building — t = 0.55s (Fire-to-Smoke Handoff)",
    focus: "0.55s after impact: hot orange-amber flame pockets and glowing crevices still rolling inside dark detonation soot and pulverized masonry dust.",
    action: "advance",
    steps: 8, // ~0.56s cumulative
  },
  {
    id: "wall-130s",
    label: "Tank Round on Building — t = 1.30s (Ember Glow -> Rolling Dust)",
    focus: "1.30s after impact: fireball cooled into natural turbulent masonry dust and dark cordite smoke billowing off the fractured facade.",
    action: "advance",
    steps: 19, // ~1.32s cumulative
  },
  {
    id: "wall-450s",
    label: "Tank Round on Building — t = 4.5s (Wispy Thinning)",
    focus: "4.5s after impact: smoke fraying into soft drifting wisps while exposed rooms and rubble are clearly visible.",
    action: "advance",
    steps: 80, // ~4.52s cumulative
  },
  {
    id: "wall-900s",
    label: "Tank Round on Building — t = 9.0s (Cleared)",
    focus: "9.0s after impact: zero lingering smoke volumes, crisp sky and clean damaged building.",
    action: "advance",
    steps: 112, // ~9.0s cumulative
  },
  {
    id: "ground-020s",
    label: "Tank Round on Open Ground — t = 0.20s (Ground Fireball)",
    focus: "Direct 120mm tank shell detonation on open pavement at t = 0.20s: verifies vivid boiling fireball, lens flash, sparks, and turbulent dust ring on flat ground too.",
    action: "fireGround",
    steps: 5, // 0.20s at 1/25
  },
];

async function stage(input) {
  const C = window.CBZ;
  const T = window.THREE;
  if (!C || !T) return { ok: false, error: "no CBZ/THREE" };
  const sub = input.subject || {};

  if (!window.__tankFireRig) {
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
      new T.BoxGeometry(200, 0.2, 200),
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
    const tank = C.citySpawnMilitaryUnit("m1_abrams", x - 4, z + 25, Math.PI, { y: 0 });
    if (!tank) throw Error("Missing Abrams tank");
    C.markCollidersDirty?.();
    C.player.pos.set(x - 4, 1, z + 26);
    if (!C.cityBoardMilitaryVehicle(tank)) throw Error("Cannot enter tank");

    const css = document.createElement("style");
    C.renderer.domElement.id = "fireCanvas";
    css.textContent = "body * {visibility:hidden!important} #fireCanvas {visibility:visible!important}";
    document.head.appendChild(css);

    const inspectVols = () => {
      const out = [];
      C.scene.traverse((o) => {
        if (o && (o.name === "volfx" || o.name === "volfxHeavy") && o.visible && o.material && o.material.uniforms) {
          const U = o.material.uniforms;
          out.push({
            name: o.name,
            t: +(U.uT.value || 0).toFixed(3),
            rf: +(U.uBall.value.x || 0).toFixed(2),
            temp: +(U.uBall.value.y || 0).toFixed(3),
            rs: +(U.uBall.value.z || 0).toFixed(2),
            rise: +(U.uBall.value.w || 0).toFixed(2),
            fade: +(U.uSmoke.value.y || 0).toFixed(3),
            heatGain: +(U.uHeat.value.x || 0).toFixed(2),
            coreGlow: +(U.uHeat.value.y || 0).toFixed(3),
            fc: [+(U.uFC.value.x || 0).toFixed(2), +(U.uFC.value.y || 0).toFixed(2), +(U.uFC.value.z || 0).toFixed(2)],
            nrm: [+(U.uNrm.value.x || 0).toFixed(2), +(U.uNrm.value.y || 0).toFixed(2), +(U.uNrm.value.z || 0).toFixed(2)],
          });
        }
      });
      return out;
    };

    // Count vivid fire pixels (warm bright orange/yellow/white-gold) in the rendered canvas
    const measureFirePixels = () => {
      const cv = C.renderer.domElement;
      const gl = C.renderer.getContext();
      if (!cv || !gl) return 0;
      const w = cv.width, h = cv.height;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      let firePx = 0;
      for (let i = 0; i < buf.length; i += 4) {
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        // Saturated fiery orange/amber/gold or incandescent yellow-white fire
        if (r > 180 && (r - b) > 55 && g > 55 && r > g * 0.95) firePx++;
      }
      return firePx;
    };

    window.__tankFireRig = { lot, building, tank, inspectVols, measureFirePixels, elapsed: 0, mode: "wall" };
    for (let i = 0; i < 8; i++) {
      if (C.dayPhase) try { C.dayPhase(0.32); } catch (_) {}
      C.player.hp = 100;
      C.hitstop = C.slowmo = 0;
      C.stepSim(1 / 25);
    }
  }

  const rig = window.__tankFireRig;
  const b = rig.building;
  const gy = b.gy || 0;
  const faceZ = b.oz + b.d / 2;
  const dt = 1 / 25;

  const step = (n) => {
    for (let i = 0; i < n; i++) {
      if (C.dayPhase) try { C.dayPhase(0.32); } catch (_) {}
      C.cam.yaw = 0;
      C.cam.pitch = (C.CAM_DEFAULT_PITCH ?? 0.46) - 0.052;
      C.player.hp = 100;
      if (C.game) { C.game.invuln = 999; C.game.wanted = 0; C.game.heat = 0; }
      C.hitstop = C.slowmo = 0;
      C.stepSim(dt);
      rig.elapsed += dt;
    }
  };

  if (sub.action === "fireWall") {
    rig.mode = "wall";
    if (C.cityBlastFxReset) try { C.cityBlastFxReset(); } catch (_) {}
    rig.elapsed = 0;
    C.camera.position.set(b.ox - 3.5, gy + 5, faceZ + 24);
    C.camera.lookAt(b.ox - 3.5, gy + 4.2, faceZ);
    C.camera.updateMatrixWorld(true);
    rig.tank.fireCD = 0;
    if (!C.cityArmorFire()) throw Error("Tank did not fire");
    // Step until detonation registers in volfx (1-3 ticks of shell flight), then sub.steps
    for (let k = 0; k < 8; k++) {
      step(1);
      if (rig.inspectVols().length > 0) break;
    }
    rig.elapsed = dt;
    if (sub.steps > 1) step(sub.steps - 1);
  } else if (sub.action === "advance") {
    step(sub.steps);
  } else if (sub.action === "fireGround") {
    rig.mode = "ground";
    if (C.cityBlastFxReset) try { C.cityBlastFxReset(); } catch (_) {}
    rig.elapsed = 0;
    const gx = b.ox + 26, gz = faceZ + 12;
    C.detonate(gx, gy + 0.35, gz, "shell", { byPlayer: true, normal: { x: 0, y: 1, z: 0 } });
    step(sub.steps);
  }

  const cam = C.camera;
  cam.aspect = input.width / input.height;
  cam.fov = 52;
  cam.near = 0.25;
  if (rig.mode === "ground") {
    const gx = b.ox + 26, gz = faceZ + 12;
    cam.position.set(gx - 14, gy + 6.5, gz + 18);
    cam.lookAt(gx, gy + 2.6, gz);
  } else {
    cam.position.set(b.ox + 9, gy + 9.5, faceZ + 28);
    cam.lookAt(b.ox - 1.5, gy + b.h * 0.45, faceZ - 0.5);
  }
  cam.updateProjectionMatrix();
  C.skySync?.();
  C.renderer.render(C.scene, cam);

  const vols = rig.inspectVols();
  const firePx = rig.measureFirePixels();
  const v0 = vols[0] || {};

  return {
    ok: true,
    elapsed: +rig.elapsed.toFixed(2),
    vols,
    metrics: {
      firePixels: firePx,
      fireTemp: v0.temp || 0,
      activeVolumes: vols.length,
      smokeRadiusM: v0.rs || 0,
      smokeFade: v0.fade || 0,
    },
  };
}

export default {
  id: "tank-impact-fire",
  defaultBefore: "https://efoltyn.github.io/gta6/gang-city.html",
  title: "Tank Shell Impact — Fireball Visibility & Smoke Handoff",
  description: "120mm Abrams tank rounds on a Gang City building facade and open ground: verifying vivid impact fireball (0.08s–0.55s) transitioning cleanly into short-lived masonry dust & smoke (gone by 9s).",
  readyExpression: "window.CBZ?.stepSim && document.getElementById('playBtn')",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  viewport: { width: 960, height: 600 },
  metrics: {
    firePixels: { label: "Fire pixels" },
    fireTemp: { label: "Fireball temp (0-1)" },
    activeVolumes: { label: "Live volumes" },
    smokeRadiusM: { label: "Cloud radius", unit: "m" },
    smokeFade: { label: "Smoke fade (0-1)" },
  },
  subjects,
  stage,
};
