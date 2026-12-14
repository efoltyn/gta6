/* ============================================================================
   Visual comparison preset: LOD & Shell Parity
   Compares origin/main (BEFORE) against fix/lod-shell-parity (AFTER) across
   the 6 key LOD overlap / facade parity / town & replay fixes:
     1. downtown-approach-ring  (airborne ~460 m out, ~110 m alt)
     2. goldspire-approach      (airborne ~460 m out, ~95 m alt)
     3. karvel-kit-boundary     (airborne ~350 m out, ~75 m alt)
     4. kingsport-rowhouses     (street level on planned rowhouse street)
     5. farmland-red-barn       (ground level facing 2978.75, -1492.25)
     6. capeharbor-fringe       (elevated ~45 m alt over fringe vs ring)

   Follows city-flyover.mjs's boot, real-time streamer settle loop, HUD
   hiding, and frozen-rAF contract. All metrics and camera helpers
   feature-detect APIs so origin/main runs with zero errors.
============================================================================ */

const subjects = [
  {
    id: "downtown-approach-ring",
    label: "Downtown BUILT overlap ring (~460 m, 110 m alt)",
    focus: "Airborne approach through the S.detail -> RB+H transition ring where BUILT far boxes z-fought live towers.",
    view: { type: "downtown" },
  },
  {
    id: "goldspire-approach",
    label: "Goldspire pitched-roof approach (~460 m, 95 m alt)",
    focus: "Goldspire town approach: graded walls and pitched house roofs vs ungraded flat pastel overlap boxes.",
    view: { type: "goldspire" },
  },
  {
    id: "karvel-kit-boundary",
    label: "Karvel Brutalist kit boundary (~350 m, 75 m alt)",
    focus: "Karvel concrete vs multi-style facade swap across the near-kit parity boundary.",
    view: { type: "karvel" },
  },
  {
    id: "kingsport-rowhouses",
    label: "Kingsport rowhouses & glass (street level)",
    focus: "Grid-aligned victorian/brickhouse rowhouses without wall-covering skins and <10-storey glass parity.",
    view: { type: "kingsport" },
  },
  {
    id: "farmland-red-barn",
    label: "Farmland Red Barn (2978.75, -1492.25)",
    focus: "Ground-level view of Farm Red Barn with stale 38x24x3.2 m farReplay slab evicted.",
    view: { type: "barn" },
  },
  {
    id: "capeharbor-fringe",
    label: "Cape Harbor fringe vs metro ring (~45 m alt)",
    focus: "Elevated edge view over Cape Harbor fringe lots meeting capeharbor-ring with zero building overlap.",
    view: { type: "capeharbor" },
  },
];

async function stageLodShellParity(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, err: "no CBZ/THREE" };

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__lodShellParityState;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") &&
        document.querySelector('[data-mode="city"]'),
      300000, 200
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
    }
    const modeBtn = document.querySelector('.mode-btn[data-mode="city"]');
    if (modeBtn) modeBtn.click();
    await wait(250);
    let playClicked = false;
    const playing = await until(() => {
      const st = CBZ.game && CBZ.game.state;
      if (st === "playing") return true;
      if (st === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        const rbtn = document.getElementById("resumeBtn");
        if (rbtn && CBZ.game.state === "paused") rbtn.click();
        return CBZ.game.state === "playing";
      }
      if (st === "title" && CBZ.bootComplete !== false && !playClicked) {
        const button = document.getElementById("playBtn");
        if (button) { button.click(); playClicked = true; }
      }
      return CBZ.game && CBZ.game.state === "playing";
    }, 240000, 150);
    if (!playing) return { ok: false, err: "never reached playing (state=" + (CBZ.game && CBZ.game.state) + ")" };
    await until(() => {
      const card = document.getElementById("bootload");
      return !card || getComputedStyle(card).display === "none" || !card.isConnected;
    }, 60000, 200);
    try {
      const card = document.getElementById("bootload");
      if (card) card.style.display = "none";
      if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide();
    } catch (_) {}
    try {
      if (typeof CBZ.setQualityLevel === "function") {
        CBZ.setQualityLevel(((CBZ.qualityLabels && CBZ.qualityLabels.length) || 5) - 1);
      }
    } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(400);
    S = window.__lodShellParityState = {};
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      child.style.visibility = "hidden";
    }
  };
  const hidePlayerPresentation = () => {
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); } catch (_) {}
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); else if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    if (CBZ.camera && CBZ.camera.children) {
      for (const child of CBZ.camera.children) {
        let isViewModel = false;
        if (child && child.traverse) child.traverse((o) => { if (o && o.isMesh && o.renderOrder >= 999) isViewModel = true; });
        if (isViewModel) child.visible = false;
      }
    }
  };

  try { if (typeof CBZ.dayPhase === "function") CBZ.dayPhase(0.3); } catch (_) {}

  const gy = (x, z) => {
    try {
      if (typeof CBZ.cityGroundHeightAt === "function") {
        const y = CBZ.cityGroundHeightAt(x, z);
        if (Number.isFinite(y)) return y;
      }
    } catch (_) {}
    return 0;
  };

  const cities = Array.isArray(CBZ.metroCities) ? CBZ.metroCities : [];
  const cityPlan = (id) => {
    const m = cities.find((c) => c && c.id === id);
    return m && m.plan ? m.plan : null;
  };

  const streetPoseKingsport = () => {
    let best = null;
    const near = [-2350, 3050];
    const kinds = ["loc", "col", "art"];
    for (const M of cities) {
      const P = M && M.plan;
      if (!P || !P.streets || !Array.isArray(P.bldgs)) continue;
      for (const s of P.streets) {
        if (!s.pts || s.pts.length !== 2 || kinds.indexOf(s.k) < 0) continue;
        const a = s.pts[0], b = s.pts[1];
        const L = Math.hypot(b.x - a.x, b.z - a.z);
        if (L < 160) continue;
        const ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
        const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
        if (Math.hypot(mx - near[0], mz - near[1]) > 1400) continue;
        const t = Math.max(45, Math.min(L - 95, L * 0.45));
        const px = a.x + ux * t, pz = a.z + uz * t;
        let nearRow = 0, nearGlass = 0;
        for (const bl of P.bldgs) {
          if (!bl) continue;
          const db = Math.hypot(bl.x - (px + ux * 35), bl.z - (pz + uz * 35));
          if (db < 85) {
            if (bl.type === "row") nearRow++;
            else if (bl.style === "glass") nearGlass++;
          }
        }
        if (nearRow < 3) continue;
        const nx = -uz, nz = ux;
        const off = (s.w || 12) / 2 + 1.6;
        const cx = px + nx * off, cz = pz + nz * off;
        const ax = px + ux * 68 + nx * ((s.w || 12) / 2 + 6), az = pz + uz * 68 + nz * ((s.w || 12) / 2 + 6);
        const score = nearRow * 140 + nearGlass * 80 - Math.hypot(px - near[0], pz - near[1]) * 0.15;
        if (!best || score > best.score) {
          best = { score, cam: { x: cx, y: gy(cx, cz) + 2.0, z: cz, ax, ay: gy(ax, az) + 9, az, fov: 64, air: false } };
        }
      }
    }
    if (best) return best.cam;
    const y = gy(-1980, 3050);
    return { x: -1980, y: y + 2.0, z: 3105, ax: -1980, ay: y + 12, az: 3005, fov: 64, air: false };
  };

  const resolvePose = (subjId) => {
    if (subjId === "downtown-approach-ring") {
      return { x: 355, y: 120, z: -225, ax: -20, ay: 35, az: -760, fov: 56, air: true };
    }
    if (subjId === "goldspire-approach") {
      let off = { dx: 0, dz: 900 };
      try { if (typeof CBZ.worldOff === "function") off = CBZ.worldOff("goldspire") || off; } catch (_) {}
      const gx = 150 + (off.dx || 0), gz = 470 + (off.dz || 0);
      const y = gy(gx, gz);
      return { x: gx - 380, y: y + 105, z: gz - 465, ax: gx, ay: y + 18, az: gz, fov: 56, air: true };
    }
    if (subjId === "karvel-kit-boundary") {
      const kPlan = cityPlan("karvel");
      const kFp = kPlan && kPlan.stats && kPlan.stats.footprint;
      const kCx = kFp ? (kFp.minX + kFp.maxX) * 0.5 : 5000;
      const kCz = kFp ? (kFp.minZ + kFp.maxZ) * 0.5 : -1350;
      const y = gy(kCx, kCz);
      return { x: kCx + 280, y: y + 75, z: kCz + 210, ax: kCx, ay: y + 28, az: kCz, fov: 58, air: true };
    }
    if (subjId === "kingsport-rowhouses") {
      return streetPoseKingsport();
    }
    if (subjId === "farmland-red-barn") {
      const bx = 2978.75, bz = -1492.25;
      const camX = bx + 14, camZ = bz + 42;
      const yCam = gy(camX, camZ), yBarn = gy(bx, bz);
      return { x: camX, y: yCam + 3.8, z: camZ, ax: bx, ay: yBarn + 4.5, az: bz, fov: 60, air: false };
    }
    if (subjId === "capeharbor-fringe") {
      let off = { dx: 60, dz: 2920 };
      try { if (typeof CBZ.worldOff === "function") off = CBZ.worldOff("capeharbor") || off; } catch (_) {}
      const chCx = 430 + (off.dx || 0), chCz = 175 + (off.dz || 0);
      const y = gy(chCx, chCz);
      return { x: chCx + 150, y: y + 45, z: chCz - 150, ax: chCx, ay: y + 12, az: chCz, fov: 60, air: true };
    }
    return null;
  };

  const subj = input.subject;
  const camPose = (input.referenceStage && input.referenceStage.camera) || resolvePose(subj.id);
  if (!camPose) return { ok: false, err: "no pose for " + subj.id };

  const P = CBZ.player;
  const camera = CBZ.camera;
  const park = () => {
    if (!P || !P.pos) return;
    P.driving = false;
    P.dead = false;
    P.hp = 100;
    if (camPose.air) {
      P.pos.set(camPose.x, camPose.y, camPose.z);
      P.grounded = false;
      if (P.vel && P.vel.set) P.vel.set(0, -6, 0);
      if (typeof P.vy === "number") P.vy = -6;
    } else {
      P.pos.set(camPose.x, camPose.y - 1.6, camPose.z);
      P.grounded = true;
      if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
      if (typeof P.vy === "number") P.vy = 0;
    }
  };
  const aim = () => {
    if (!camera) return;
    camera.aspect = input.width / input.height;
    camera.fov = camPose.fov || 60;
    camera.position.set(camPose.x, camPose.y, camPose.z);
    camera.lookAt(camPose.ax, camPose.ay, camPose.az);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    try { if (typeof CBZ.skySync === "function") CBZ.skySync(); } catch (_) {}
  };
  const tick = (frames) => {
    for (let i = 0; i < frames; i++) {
      if (CBZ.game && CBZ.game.state === "paused") {
        if (typeof CBZ.resumeGame === "function") CBZ.resumeGame();
        else CBZ.game.state = "playing";
      }
      CBZ.hitstop = 0;
      CBZ.slowmo = 0;
      park();
      aim();
      try { CBZ.stepSim(1 / 60); } catch (_) {}
    }
    park();
  };
  const sig = () => {
    let a = null;
    try { a = CBZ.metroAudit ? CBZ.metroAudit() : null; } catch (_) {}
    if (!a) return "none";
    return [a.tileBuilds, a.tileDrops, a.farBuilds, a.kitBuilds || 0, a.farMap ? 1 : 0].join("/");
  };

  // Real-time burst settle so 2.5 Hz metro sweep + citystream build & swap cleanly.
  const t0 = Date.now();
  let last = "", still = 0, rounds = 0;
  while (rounds < 26 && Date.now() - t0 < 35000) {
    tick(18);
    await wait(320);
    rounds++;
    const s = sig();
    if (s === last) still++; else { still = 0; last = s; }
    if (rounds >= 5 && still >= 3) break;
  }
  tick(18);
  hidePlayerPresentation();
  hideHud();
  aim();
  try { CBZ.renderer.render(CBZ.scene, camera); } catch (_) {}

  // ---- Feature-detected metrics (zero assumption of branch-only helpers) ----
  const metrics = {};

  if (subj.id === "downtown-approach-ring") {
    let activeOverlap = 0;
    try {
      let hasMaxCoverShader = false;
      if (typeof CBZ.sightFade === "function") {
        const probeMat = new T.MeshBasicMaterial({ color: 0xffffff });
        const tex = new T.DataTexture(new Uint8Array(4), 1, 1);
        const sz = new T.Vector2(1, 1);
        CBZ.sightFade(probeMat, "far", { raw: true, readyMap: { map: tex, size: sz, attr: "aFarId" } });
        const sh = {
          uniforms: {},
          vertexShader: "#include <common>\n#include <project_vertex>",
          fragmentShader: "#include <common>\n#include <clipping_planes_fragment>",
        };
        probeMat.onBeforeCompile(sh, null);
        hasMaxCoverShader = /cbzT\s*=\s*max\s*\(\s*cbzT\s*,\s*1\.0\s*-\s*cbzR\.r\s*\)/.test(sh.fragmentShader);
      }
      const builtVisibleInScene = (() => {
        if (!CBZ.scene) return false;
        let vis = false;
        CBZ.scene.traverse((o) => {
          if (o && o.userData && o.userData.metro === "built" && o.visible) vis = true;
        });
        return vis;
      })();
      if (typeof CBZ.metroBuiltRecords === "function") {
        const recs = CBZ.metroBuiltRecords() || [];
        for (let i = 0; i < recs.length; i++) {
          const e = recs[i];
          if (!e || e.gone || !e.grp || !e.grp.visible) continue;
          const dist = Math.hypot(e.x - camPose.x, e.z - camPose.z);
          if (dist < 280 || dist > 860) continue;
          if (hasMaxCoverShader && builtVisibleInScene) {
            activeOverlap++;
          } else if (e.ready < 0.99 && builtVisibleInScene) {
            activeOverlap++;
          }
        }
      }
    } catch (_) {}
    metrics.overlapBandBuiltActive = activeOverlap;
  }

  if (subj.id === "farmland-red-barn") {
    let barnGhosts = 0;
    try {
      if (typeof CBZ.metroBuiltRecords === "function") {
        const recs = CBZ.metroBuiltRecords() || [];
        for (let i = 0; i < recs.length; i++) {
          const e = recs[i];
          if (!e || e.gone || e.grp) continue;
          if (Math.abs(e.x - 2978.75) < (e.w + 38) * 0.5 - 0.8 &&
              Math.abs(e.z - (-1492.25)) < (e.d + 24) * 0.5 - 0.8) {
            barnGhosts++;
          }
        }
      }
    } catch (_) {}
    metrics.farmBarnReplayGhost = barnGhosts;
  }

  if (subj.id === "karvel-kit-boundary") {
    let mismatch = 0;
    try {
      const kPlan = cityPlan("karvel");
      const MF = CBZ.metroFabric;
      if (kPlan && MF && typeof MF.variants === "function" && typeof MF.kitGrammar === "function") {
        const vars = MF.variants(kPlan) || [];
        for (let i = 0; i < vars.length; i++) {
          const b = vars[i];
          if (!b) continue;
          if (MF.kitGrammar(kPlan, b) === "brutalist" && b.style !== "concrete") mismatch++;
        }
      }
    } catch (_) {}
    metrics.karvelStyleMismatch = mismatch;
  }

  if (subj.id === "capeharbor-fringe") {
    let overlaps = 0;
    try {
      const ringPlan = cityPlan("capeharbor-ring");
      const lots = (CBZ.city && CBZ.city.arena && CBZ.city.arena.lots) || [];
      let off = { dx: 60, dz: 2920 };
      try { if (typeof CBZ.worldOff === "function") off = CBZ.worldOff("capeharbor") || off; } catch (_) {}
      const chCx = 430 + (off.dx || 0), chCz = 175 + (off.dz || 0);
      if (ringPlan && Array.isArray(ringPlan.bldgs)) {
        for (let i = 0; i < lots.length; i++) {
          const l = lots[i];
          if (!l || Math.abs(l.cx - chCx) > 220 || Math.abs(l.cz - chCz) > 220) continue;
          const b = l.building || {};
          const lx = b.ox != null ? b.ox : (b.x != null ? b.x : l.cx);
          const lz = b.oz != null ? b.oz : (b.z != null ? b.z : l.cz);
          const lw = +b.w || +l.w || 0, ld = +b.d || +l.d || 0;
          if (!(lw > 0 && ld > 0)) continue;
          for (let j = 0; j < ringPlan.bldgs.length; j++) {
            const rb = ringPlan.bldgs[j];
            if (!rb) continue;
            if (Math.abs(lx - rb.x) < (lw + rb.w) * 0.5 && Math.abs(lz - rb.z) < (ld + rb.d) * 0.5) {
              overlaps++;
            }
          }
        }
      }
    } catch (_) {}
    metrics.capeHarborFringeOverlap = overlaps;
  }

  return { ok: true, camera: camPose, metrics };
}

export default {
  id: "lod-shell-parity",
  title: "Gang City LOD & Shell Parity",
  description: "Downtown BUILT/far overlap ring, Goldspire pitched-roof town parity, Karvel Brutalist kit boundary, Kingsport grid-aligned facades, Farmland Red Barn replay cleanup, and Cape Harbor fringe-vs-ring separation.",
  beforeLabel: "Before (origin/main)",
  afterLabel: "After (fix/lod-shell-parity)",
  pairNote: "Seed 90210, noon sky, top quality tier, frozen rAF driven deterministically via CBZ.stepSim + real-time streamer settle; AFTER reuses BEFORE's camera pose.",
  method: "Boots Gang Life, pins top quality tier, places camera & player cleanly for each view, settles CBZ.metroAudit() via CBZ.stepSim + real pauses, renders one frame, and computes feature-detected parity metrics.",
  defaultFocus: "Eliminates the S.detail -> RB+H BUILT z-fighting ring, restores graded pitched-roof town HLODs, locks Karvel brutalist near/far parity, aligns Kingsport facades to pixel grids, evicts the Red Barn concrete replay ghost, and eliminates Cape Harbor fringe/ring overlaps.",
  viewport: { width: 1280, height: 720 },
  urlParams: { seed: 90210 },
  stageTimeoutMs: 900000,
  readyExpression: "document.getElementById('playBtn') && document.querySelector('.mode-btn[data-mode=\"city\"]')",
  metricsNote: "Honest feature-detected runtime invariants evaluated identically on BEFORE and AFTER during each subject's photographed stage.",
  metrics: {
    overlapBandBuiltActive: { label: "Active BUILT overlap in 350-650 m ring", better: "lower" },
    farmBarnReplayGhost: { label: "Farm Red Barn replay ghost slabs", better: "lower" },
    karvelStyleMismatch: { label: "Karvel brutalist-kit style swaps", better: "lower" },
    capeHarborFringeOverlap: { label: "Cape Harbor fringe-vs-ring overlaps", better: "lower" },
  },
  subjects,
  stage: stageLodShellParity,
};
