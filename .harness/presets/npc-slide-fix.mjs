/* .harness/presets/npc-slide-fix.mjs — Before/After visual verification for the
   "NPCs stand straight up and slide away instead of walking or running" fix.

   Shows:
     1. Live-baked GPU crowd "walk" clip across 4 stride phases (side-3/4 view)
     2. Live-baked GPU crowd "run" clip across 4 stride phases (side-3/4 view)
     3. Live-baked GPU crowd "talkWalk", "phoneWalk", "limp" & "signWalk" clips
     4. Live Gang City police officer moving at 84 m from player (peak stride side view) */

export default {
  id: "npc-slide-fix",
  title: "Gang City · NPCs walking & running instead of sliding upright",
  beforeLabel: "Before (origin/main)",
  afterLabel: "After (fix/npc-slide)",
  viewport: { width: 1080, height: 680 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  subjects: [
    { id: "crowd-walk", label: "Live-baked GPU crowd · walk stride lineup (4 phases)" },
    { id: "crowd-run", label: "Live-baked GPU crowd · run/flee stride lineup (4 phases)" },
    { id: "crowd-variants", label: "Live-baked GPU crowd · talkWalk, phoneWalk, limp, signWalk" },
    { id: "cop-far", label: "Live Gang City cop · moving at 84 m from player (side view)" },
  ],
  metrics: {
    walkPeriod: { label: "Walk clip period (s)" },
    runPeriod: { label: "Run clip period (s)" },
    walkStride: { label: "Walk stride (m)" },
    runStride: { label: "Run stride (m)" },
    copLegDeg: { label: "Far cop leg swing (deg)" },
  },
  stage: async function stage(input) {
    const C = window.CBZ, T = window.THREE, id = input.subject.id;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const step = (n, dt) => {
      const h = dt || 1 / 30;
      for (let i = 0; i < n; i++) {
        C.hitstop = 0;
        C.slowmo = 0;
        C.stepSim(h);
      }
    };
    const renderView = (s, pos, lookAt, fov) => {
      const cam = C.camera;
      const prevPos = cam.position.clone();
      const prevQ = cam.quaternion.clone();
      const prevFov = cam.fov;
      cam.fov = fov || 38;
      cam.aspect = 1080 / 680;
      cam.position.copy(pos);
      cam.lookAt(lookAt);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      C.renderer.setRenderTarget(null);
      s.origRender(C.scene, cam);
      cam.fov = prevFov;
      cam.position.copy(prevPos);
      cam.quaternion.copy(prevQ);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
    };

    if (!window._npcSlideScene) {
      while (!C.bootComplete) await wait(200);
      C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      C.setCityOrigin("hustler", true);
      document.getElementById("playBtn").click();
      while (C.game.state !== "playing") await wait(200);
      if (C.dayPhase) C.dayPhase(0.35);
      await wait(1200);
      window.requestAnimationFrame = () => 0;
      await wait(200);

      const roads = (C.city && C.city.arena && C.city.arena.roads) || [];
      const road = roads
        .filter((r) => r.len >= 80 && r.len < 800 && Math.hypot(r.x, r.z) < 160)
        .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0] || roads[0];
      const rx = road ? road.x : 0;
      const rz = road ? road.z : 0;
      const ry = C.floorAt ? (C.floorAt(rx, rz) || 0) : 0;

      // Step live Gang City frames so streetlife + crowdGPU.bake() run naturally
      // under real CBZ.game.mode === "city" && CBZ.game.state === "playing".
      C.player.pos.set(rx - 40, ry, rz - 40);
      step(50, 1 / 30);

      for (const car of (C.cityCars || [])) {
        if (car && car.pos && Math.hypot(car.pos.x - rx, car.pos.z - rz) < 48) {
          car.pos.x += 160;
          if (car.group) car.group.position.x += 160;
        }
      }

      const walkC = C.crowdGPU.clip("walk");
      const runC = C.crowdGPU.clip("run");
      const looks = [
        C.crowdGPU.look({ build: "m", skin: 0xd8a177, shirt: 0xc83e3b, pants: 0x263854, hair: 0x241a14, shoes: 0x222222 }),
        C.crowdGPU.look({ build: "f", skin: 0xf0c39a, shirt: 0x2c6eb8, pants: 0x1e2530, hair: 0x3a2518, shoes: 0x2b2b2b }),
        C.crowdGPU.look({ build: "m", skin: 0x8a5a3a, shirt: 0x3b7a4c, pants: 0x3a3f4a, hair: 0x151515, shoes: 0x1f1f1f }),
        C.crowdGPU.look({ build: "f", skin: 0xc08a5a, shirt: 0xd4a438, pants: 0x2b3b52, hair: 0x1e1612, shoes: 0x242424 }),
      ];
      const lineupLayer = C.crowdGPU.layer({ name: "ba-npc-slide-lineup", cap: 16, parent: C.scene, maxDraw: 200 });

      window._npcSlideScene = {
        rx, rz, ry, road, looks, lineupLayer,
        walkPeriod: walkC ? +walkC.period.toFixed(2) : 0,
        runPeriod: runC ? +runC.period.toFixed(2) : 0,
        walkStride: walkC && walkC.radPerM > 0 ? +(Math.PI * 2 / walkC.radPerM).toFixed(2) : 0,
        runStride: runC && runC.radPerM > 0 ? +(Math.PI * 2 / runC.radPerM).toFixed(2) : 0,
        origRender: C.renderer.render.bind(C.renderer),
        copLegDeg: 0,
      };
    }

    const s = window._npcSlideScene;
    const canvas = C.renderer.domElement;
    document.querySelectorAll("body > *").forEach((el) => {
      if (el !== canvas && !el.contains(canvas)) el.style.visibility = "hidden";
    });
    C.renderer.render = s.origRender;
    s.lineupLayer.clear();

    const alongX = s.road && !s.road.vertical;
    const ax = alongX ? 1 : 0, az = alongX ? 0 : 1;
    const sx = -az, sz = ax;

    if (id === "crowd-walk" || id === "crowd-run" || id === "crowd-variants") {
      const clips = id === "crowd-variants"
        ? ["talkWalk", "phoneWalk", "limp", "signWalk"]
        : [id === "crowd-run" ? "run" : "walk", id === "crowd-run" ? "run" : "walk", id === "crowd-run" ? "run" : "walk", id === "crowd-run" ? "run" : "walk"];
      const phases = id === "crowd-variants"
        ? [0.25, 0.75, 0.25, 0.75]
        : [0.0, 0.25, 0.5, 0.75];
      const yaw = Math.atan2(ax, az);
      // Hide player avatar so only the 4 crowd NPCs appear in the lineup
      const prevPlayerVis = C.playerChar && C.playerChar.group ? C.playerChar.group.visible : true;
      if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false;

      s.lineupLayer.begin();
      for (let i = 0; i < 4; i++) {
        const off = (i - 1.5) * 1.45;
        const px = s.rx + ax * off;
        const pz = s.rz + az * off;
        const py = C.floorAt ? (C.floorAt(px, pz) || s.ry) : s.ry;
        s.lineupLayer.add(px, py, pz, yaw, s.looks[i], clips[i], phases[i], 0, 1.0);
      }
      const pos = new T.Vector3(s.rx + sx * 6.2 + ax * 1.1, s.ry + 1.35, s.rz + sz * 6.2 + az * 1.1);
      const tgt = new T.Vector3(s.rx, s.ry + 0.92, s.rz);
      const prevP = C.camera.position.clone(), prevQ = C.camera.quaternion.clone();
      C.camera.position.copy(pos); C.camera.lookAt(tgt); C.camera.updateMatrixWorld(true);
      s.lineupLayer.commit(C.camera);
      C.camera.position.copy(prevP); C.camera.quaternion.copy(prevQ); C.camera.updateMatrixWorld(true);
      renderView(s, pos, tgt, 36);
      if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = prevPlayerVis;
      C.renderer.render = () => {};
      await wait(120);
      return {
        ok: true,
        metrics: {
          walkPeriod: s.walkPeriod,
          runPeriod: s.runPeriod,
          walkStride: s.walkStride,
          runStride: s.runStride,
          copLegDeg: s.copLegDeg,
        },
      };
    }

    if (id === "cop-far") {
      // Place a live Gang City cop 84 m from the player/main camera (past the old
      // 70 m ANIM_D2 cutoff), step until peak stride on AFTER (or 34 frames max),
      // and photograph him full-body from the side so stride separation is unmistakable.
      let cop = (C.cityCops || []).find((c) => c && !c.dead && c.char && c.group && !c._inUnitSeat && !c._airPilot && !c._swatPassenger);
      if (cop && cop.char && cop.group) {
        const y0 = C.floorAt ? (C.floorAt(s.rx, s.rz) || s.ry) : s.ry;
        const gx = s.rx + ax * 40, gz = s.rz + az * 40;

        C.player.pos.set(s.rx - ax * 84, y0, s.rz - az * 84);
        C.camera.position.set(s.rx - ax * 84, y0 + 2.2, s.rz - az * 84);
        C.camera.lookAt(s.rx, y0 + 1.0, s.rz);
        C.camera.updateMatrixWorld(true);

        cop.pos.set(s.rx, y0, s.rz);
        cop.group.position.set(s.rx, y0, s.rz);
        cop.group.rotation.set(0, Math.atan2(ax, az), 0);
        cop.group.visible = true;
        cop.ko = 0; cop.giveUp = false;
        cop._inUnitSeat = false; cop._exitingCar = false;
        cop._post = null; cop._radioT = 0; cop.gunstop = null;
        cop.curTarget = null; cop.npcTarget = null; cop.chaseCar = null;
        cop.searchT = 30; cop.searchX = gx; cop.searchZ = gz;
        cop._searchGoal = { x: gx, z: gz };
        cop.patrolTarget = new T.Vector3(gx, y0, gz);
        if (C.gait && C.gait.reset) C.gait.reset(cop.char);
        C.animChar(cop.char, 0, 1 / 60);
        if (cop.char.parts.ll) { cop.char.parts.ll.rotation.set(0, 0, 0); if (cop.char.low && cop.char.low.ll) cop.char.low.ll.rotation.set(0, 0, 0); }
        if (cop.char.parts.rl) { cop.char.parts.rl.rotation.set(0, 0, 0); if (cop.char.low && cop.char.low.rl) cop.char.low.rl.rotation.set(0, 0, 0); }
        if (C.moves && C.moves.reset && C.moves.motor) C.moves.reset(C.moves.motor(cop), cop.pos);

        let maxLeg = 0;
        for (let k = 0; k < 36; k++) {
          C.player.pos.set(cop.pos.x - ax * 84, y0, cop.pos.z - az * 84);
          C.camera.position.set(C.player.pos.x, y0 + 2.2, C.player.pos.z);
          C.camera.lookAt(cop.pos.x, (cop.pos.y || 0) + 1.0, cop.pos.z);
          C.camera.updateMatrixWorld(true);
          C.hitstop = 0; C.slowmo = 0;
          C.stepSim(1 / 30);
          const llx = cop.char.parts.ll ? cop.char.parts.ll.rotation.x : 0;
          const rlx = cop.char.parts.rl ? cop.char.parts.rl.rotation.x : 0;
          const sep = Math.abs(llx - rlx) * 180 / Math.PI;
          const swing = Math.max(Math.abs(llx), Math.abs(rlx)) * 180 / Math.PI;
          if (swing > maxLeg) maxLeg = swing;
          // Freeze right at wide mid-stride separation so the stride reads cleanly in side profile
          if (k >= 18 && sep > 32) break;
        }
        s.copLegDeg = Math.round(maxLeg);

        const savedLayers = [];
        cop.group.traverse((o) => {
          if (o.isMesh && o.layers.mask !== 1) {
            savedLayers.push([o, o.layers.mask]);
            o.layers.set(0);
          }
        });
        cop.group.visible = true;
        cop.group.updateMatrixWorld(true);

        const cyaw = cop.group.rotation.y || 0;
        const fx = Math.sin(cyaw), fz = Math.cos(cyaw);
        const rx2 = -fz, rz2 = fx;
        const p = cop.group.position;
        // True side-profile view so forward/trailing leg stride separation is unmistakable
        const pos = new T.Vector3(p.x + rx2 * 3.8 + fx * 0.4, p.y + 1.15, p.z + rz2 * 3.8 + fz * 0.4);
        const tgt = new T.Vector3(p.x, p.y + 0.90, p.z);
        renderView(s, pos, tgt, 38);
        for (const [o, mask] of savedLayers) o.layers.mask = mask;
      } else {
        renderView(s, new T.Vector3(s.rx + sx * 4, s.ry + 2, s.rz + sz * 4), new T.Vector3(s.rx, s.ry + 1, s.rz), 38);
      }
      C.renderer.render = () => {};
      await wait(120);
      return {
        ok: true,
        metrics: {
          walkPeriod: s.walkPeriod,
          runPeriod: s.runPeriod,
          walkStride: s.walkStride,
          runStride: s.runStride,
          copLegDeg: s.copLegDeg,
        },
      };
    }

    return { ok: true, metrics: {} };
  },
};
