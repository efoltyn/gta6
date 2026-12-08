/* GLASS SHATTER REALISM — before/after visual verification preset
   Captures 6 high-detail moments of glass cracking, shattering, tumbling,
   settling, and frame remnants across Gang City street storefronts & Floor 50
   Executive view glass:
     1. crack-spiderweb       — Stage-1 punch spider-crack decal close-up
     2. shatter-midair-120ms  — 120 ms mid-shatter close-up (shot storefront)
     3. shatter-cascade-350ms — 350 ms cascading glass waterfall + pavement hit
     4. broken-frame-teeth    — Close-up of remaining glass shards in window frame
     5. settled-glass-ground  — Close-up of settled glass carpet on sidewalk
     6. exec-clear-shatter    — Floor 50 Executive low-iron glass mid-shatter

   HARNESS TRAP: stage() is serialized by toString(); keep all helpers inside. */

const subjects = [
  {
    id: "crack-spiderweb",
    label: "Stage-1 Impact — Spider-Crack Decal Close-Up",
    focus: "Close-up of a ground-floor window immediately after a melee punch cracks it. BEFORE: blurry 128px white spiderweb with 3 concentric circles and a flat white dot. AFTER: crisp 512px double-refraction spiderweb fracture with Hertzian crater, branching radial cracks, irregular polygonal facets, and tilted-facet sheen.",
    shot: "crack-spiderweb",
  },
  {
    id: "shatter-midair-120ms",
    label: "Gunshot Shatter — 120 ms Mid-Air Burst",
    focus: "Close-up 120 ms after a rifle shot punches through a storefront pane. BEFORE: ~6 flat cyan Lambert slabs popping upward inside a huge opaque white smoke cloud. AFTER: 20+ razor-sharp clear Fresnel radial wedges with gleaming frosted jade-white cut edges, acute splinters, and sparkling sun micro-glints with zero smoke bomb.",
    shot: "shatter-midair-120ms",
  },
  {
    id: "shatter-cascade-350ms",
    label: "Storefront Shatter — 350 ms Falling Waterfall",
    focus: "350 ms after shooting two adjacent storefront panes. BEFORE: sparse flat baby-blue tiles drifting in lingering white smoke. AFTER: dense cascading curtain of tumbling Fresnel shards catching sunlight, secondary pavement scatter, and crisp glints.",
    shot: "shatter-cascade-350ms",
  },
  {
    id: "broken-frame-teeth",
    label: "Broken Window Opening — Frame Remnants Close-Up",
    focus: "Close-up of the window frame after glass finishes falling. BEFORE: identical flat cyan 2-triangle shark-teeth with tilted bases sticking past the frame edge. AFTER: corner-heavy 3D glass wedges and stepped jagged edge shards seated flush in the putty with gleaming bright fractured rims.",
    shot: "broken-frame-teeth",
  },
  {
    id: "settled-glass-ground",
    label: "Sidewalk Aftermath — Settled Broken Glass Carpet",
    focus: "Low angle looking down at the sidewalk directly below the shattered storefront. BEFORE: a few chunky opaque cyan slabs hovering slightly above concrete. AFTER: realistic shimmering glass carpet of thin clear Fresnel wedges, bright frosted rims, acute daggers, and glittering crystal flecks flush on the pavement.",
    shot: "settled-glass-ground",
  },
  {
    id: "exec-clear-shatter",
    label: "Executive Floor 50 — Clear Architectural Glass Shatter (140 ms)",
    focus: "Inside the 50th-floor Executive Suite 140 ms after shooting out two clear low-iron curtain-wall panes. BEFORE: nearly invisible 0.13-opacity flat Lambert rectangles obscured by a big white smoke puff. AFTER: crisp sky-reflecting clear Fresnel shards with bright cut edges cascading past the mullions.",
    shot: "exec-clear-shatter",
  },
];

async function stageGlassShatter(input) {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const tick = (n, dt) => {
    const step = dt || (1 / 60);
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") { try { CBZ.setState("playing"); } catch (_) {} }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(step); } catch (_) {}
      if (CBZ.player) { CBZ.player.dead = false; CBZ.player.hp = 100; }
    }
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__glassOverlay") continue;
      child.style.visibility = "hidden";
    }
  };
  const hidePlayer = () => {
    try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    if (CBZ.player && CBZ.player.group) CBZ.player.group.visible = false;
    for (const child of (CBZ.camera.children || [])) {
      let vm = false;
      if (child && child.traverse) child.traverse((o) => { if (o && o.isMesh && o.renderOrder >= 999) vm = true; });
      if (vm) child.visible = false;
    }
  };
  const setCam = (cx, cy, cz, tx, ty, tz, fov) => {
    const cam = CBZ.camera;
    cam.aspect = (input.width || 1180) / Math.max(1, input.height || 700);
    cam.fov = fov || 50;
    cam.near = 0.05;
    cam.far = Math.max(1600, cam.far || 1600);
    cam.position.set(cx, cy, cz);
    cam.up.set(0, 1, 0);
    cam.lookAt(tx, ty, tz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
  };

  let S = window.__glassShatterSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    // Let any already-queued rAF callback flush and die before Shot 1 locks CBZ.camera
    await wait(350);
    if (CBZ.dayPhase) CBZ.dayPhase(0.24); // crisp morning sunlight angled onto street facades
    tick(90, 1 / 60);

    // Deterministically pick 4 clean, large, street-facing ground-floor panes
    // with unobstructed open sidewalk in front of them!
    const recs = CBZ.cityGlassRecs || [];
    const colsNear = (x, z, r) => (CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, r, []) : []);
    const blockedAt = (x, y, z) => {
      const cs = colsNear(x, z, 0.8);
      for (const c of cs) {
        if (!c || c.minX == null) continue;
        if (x >= c.minX - 0.2 && x <= c.maxX + 0.2 && z >= c.minZ - 0.2 && z <= c.maxZ + 0.2) {
          const y0 = c.y0 != null ? c.y0 : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
          if (y >= y0 && y <= y1) return true;
        }
      }
      return false;
    };

    const cands = [];
    for (let i = 0; i < recs.length; i++) {
      const gp = recs[i];
      if (!gp || gp.shattered || gp.mesh || !gp.pool || gp.yaw) continue;
      const horiz = gp.hd <= gp.hw;
      const pw = Math.max(gp.hw, gp.hd) * 2, ph = gp.hh * 2;
      if (pw < 1.0 || pw > 3.2 || ph < 1.2 || ph > 3.5) continue;
      if (gp.y < 1.0 || gp.y > 2.6) continue;
      // Prefer south- or east-facing panes near downtown so morning sun hits the glass directly
      let nx = 0, nz = 0;
      if (gp.win && gp.win.out) {
        nx = horiz ? 0 : gp.win.out;
        nz = horiz ? gp.win.out : 0;
      } else {
        const sPos = !blockedAt(gp.x + (horiz ? 0 : 2.8), gp.y, gp.z + (horiz ? 2.8 : 0)) &&
                     !blockedAt(gp.x + (horiz ? 0 : 4.2), gp.y, gp.z + (horiz ? 4.2 : 0));
        const sNeg = !blockedAt(gp.x - (horiz ? 0 : 2.8), gp.y, gp.z - (horiz ? 2.8 : 0)) &&
                     !blockedAt(gp.x - (horiz ? 0 : 4.2), gp.y, gp.z - (horiz ? 4.2 : 0));
        if (sPos === sNeg) continue;
        nx = horiz ? 0 : (sPos ? 1 : -1);
        nz = horiz ? (sPos ? 1 : -1) : 0;
      }
      // Verify clear camera corridor at 1.4 m, 2.8 m, 4.4 m outside
      if (blockedAt(gp.x + nx * 1.4, gp.y, gp.z + nz * 1.4)) continue;
      if (blockedAt(gp.x + nx * 3.0, gp.y, gp.z + nz * 3.0)) continue;
      if (blockedAt(gp.x + nx * 4.5, gp.y, gp.z + nz * 4.5)) continue;
      const d0 = Math.hypot(gp.x, gp.z);
      if (d0 > 240) continue;
      // Prefer +Z or +X faces (sunlit) and wider panes
      const sunScore = (nz > 0 || nx > 0 ? 0 : 80) - pw * 15;
      cands.push({ gp, horiz, nx, nz, pw, ph, score: d0 + sunScore });
    }
    cands.sort((a, b) => a.score - b.score || a.gp.x - b.gp.x || a.gp.z - b.gp.z);

    // Find a storefront row with 3+ adjacent panes on the same wall face, plus a separate pane for crack shot
    let row = null;
    for (let i = 0; i < cands.length; i++) {
      const a = cands[i];
      const sibs = cands.filter((b) =>
        b.horiz === a.horiz && b.nx === a.nx && b.nz === a.nz &&
        Math.abs((a.horiz ? b.gp.z - a.gp.z : b.gp.x - a.gp.x)) < 0.25 &&
        Math.abs(b.gp.y - a.gp.y) < 0.35 &&
        Math.abs((a.horiz ? b.gp.x - a.gp.x : b.gp.z - a.gp.z)) < 7.5
      );
      sibs.sort((p, q) => (a.horiz ? p.gp.x - q.gp.x : p.gp.z - q.gp.z));
      if (sibs.length >= 3) { row = sibs; break; }
    }
    if (!row) row = cands.slice(0, 3);
    if (!row.length) return { ok: false, err: "no storefront glass found" };

    // Also locate the Floor 50 Executive office building for the clear architectural glass shot
    const A = CBZ.city && CBZ.city.arena;
    const L = ((A && A.lots) || []).concat((A && A.shopLots) || [], (A && A.homeLots) || []);
    let execB = null;
    for (const lot of L) if (lot && lot.building && lot.building.execOffice && lot.building.execOffice.floorY != null) { execB = lot.building; break; }

    const overlay = document.createElement("div");
    overlay.id = "__glassOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__glassShatterSeq = { overlay, row, execB };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const sub = input.subject;
  const row = S.row;
  const p0 = row[0];
  const p1 = row[Math.min(1, row.length - 1)];
  const p2 = row[Math.min(2, row.length - 1)];
  const facts = {};

  // Keep player near the active pane so streaming / LOD keeps everything awake
  const parkNear = (x, y, z) => {
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.driving = false;
      CBZ.player.pos.set(x, y, z);
      CBZ.player.vy = 0; CBZ.player.grounded = true;
    }
    hidePlayer();
  };
  let finalCam = null;

  if (sub.shot === "crack-spiderweb") {
    const gp = p0.gp, nx = p0.nx, nz = p0.nz;
    const ux = p0.horiz ? 1 : 0, uz = p0.horiz ? 0 : 1;
    parkNear(gp.x + nx * 3.0, 0, gp.z + nz * 3.0);
    tick(4);
    // Stage-1 punch crack (force = false) from 0.45 m in front of p0 so no other pane sits in the way
    let target = gp;
    if (CBZ.cityShatterRay) {
      const savedCol = gp.col;
      gp.col = null;
      const hitRec = CBZ.cityShatterRay(gp.x + nx * 0.45, gp.y, gp.z + nz * 0.45, -nx, 0, -nz, 1.2, false, { back: 0.25 });
      gp.col = savedCol;
      if (hitRec) target = hitRec;
    }
    tick(6);
    finalCam = [target.x + nx * 1.55 + ux * 0.22, target.y + 0.04, target.z + nz * 1.55 + uz * 0.22, target.x, target.y, target.z, 44];
    facts.cracked = target.cracked ? 1 : 0;
    facts.shattered = target.shattered ? 1 : 0;
  } else if (sub.shot === "shatter-midair-120ms") {
    const gp = p1.gp, nx = p1.nx, nz = p1.nz;
    const ux = p1.horiz ? 1 : 0, uz = p1.horiz ? 0 : 1;
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    parkNear(gp.x + nx * 4.5, 0, gp.z + nz * 4.5);
    tick(4);
    // Shoot outward from 0.45 m behind p1 so the sunlit shard burst fills the entire frame
    if (CBZ.cityShatterRay) {
      CBZ.cityShatterRay(gp.x - nx * 0.45, gp.y + 0.08, gp.z - nz * 0.45, nx, -0.04, nz, 1.4, true, {});
    }
    tick(8, 1 / 60); // ~135 ms mid-air burst
    finalCam = [gp.x + nx * 2.95 + ux * 1.35, gp.y + 0.12, gp.z + nz * 2.95 + uz * 1.35, gp.x + nx * 0.25, gp.y - 0.12, gp.z + nz * 0.25, 48];
    const st = CBZ.debris && CBZ.debris.stats ? CBZ.debris.stats() : {};
    facts.liveShards = st.live || 0;
    facts.grit = st.grit || 0;
    facts.dustMotes = st.dust || 0;
    facts.teeth = gp.teeth || 0;
  } else if (sub.shot === "shatter-cascade-350ms") {
    const gp = p2.gp, nx = p2.nx, nz = p2.nz;
    const ux = p2.horiz ? 1 : 0, uz = p2.horiz ? 0 : 1;
    parkNear(gp.x + nx * 5.0, 0, gp.z + nz * 5.0);
    if (CBZ.cityShatterRay && !gp.shattered) {
      CBZ.cityShatterRay(gp.x - nx * 0.45, gp.y + 0.22, gp.z - nz * 0.45, nx, -0.04, nz, 1.4, true, {});
    }
    tick(22, 1 / 60); // ~365 ms cascading waterfall onto sidewalk
    finalCam = [gp.x + nx * 3.45 + ux * 1.55, gp.y - 0.05, gp.z + nz * 3.45 + uz * 1.55, gp.x + nx * 0.55, gp.y - 0.65, gp.z + nz * 0.55, 50];
    const st = CBZ.debris && CBZ.debris.stats ? CBZ.debris.stats() : {};
    facts.liveShards = st.live || 0;
    facts.grit = st.grit || 0;
    facts.dustMotes = st.dust || 0;
  } else if (sub.shot === "broken-frame-teeth") {
    // Let all shards finish falling and inspect the broken window frame teeth dead-center up close!
    tick(140, 1 / 60);
    const gp = p1.gp, nx = p1.nx, nz = p1.nz;
    const ux = p1.horiz ? 1 : 0, uz = p1.horiz ? 0 : 1;
    parkNear(gp.x + nx * 3.5, 0, gp.z + nz * 3.5);
    tick(3);
    finalCam = [gp.x + nx * 2.25 + ux * 0.35, gp.y + 0.06, gp.z + nz * 2.25 + uz * 0.35, gp.x, gp.y, gp.z, 48];
    facts.teeth = gp.teeth || 0;
    facts.shattered = gp.shattered ? 1 : 0;
  } else if (sub.shot === "settled-glass-ground") {
    // Low close-up looking straight down at the settled glass carpet on the sidewalk right below p1 & p2!
    const gp = p1.gp, nx = p1.nx, nz = p1.nz;
    const ux = p1.horiz ? 1 : 0, uz = p1.horiz ? 0 : 1;
    parkNear(gp.x + nx * 5.0, 0, gp.z + nz * 5.0);
    tick(16, 1 / 60);
    const gx = gp.x + nx * 1.35, gz = gp.z + nz * 1.35;
    finalCam = [gx + nx * 1.55 + ux * 1.35, 1.35, gz + nz * 1.55 + uz * 1.35, gx + ux * 0.15, 0.02, gz + uz * 0.15, 44];
    const st = CBZ.debris && CBZ.debris.stats ? CBZ.debris.stats() : {};
    facts.settledShards = (st.static || 0) + (st.live || 0);
    facts.grit = st.grit || 0;
  } else if (sub.shot === "exec-clear-shatter") {
    // Floor 50 Executive Suite: clear low-iron curtain wall glass mid-shatter!
    if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear();
    const b = S.execB;
    if (b && b.execOffice) {
      if (b.execOffice.ensure) try { b.execOffice.ensure(); } catch (_) {}
      const Y = b.execOffice.floorY;
      const fx = b.ox + b.w * 0.5, fz = b.oz - b.d * 0.18;
      parkNear(fx - 3.5, Y, fz);
      tick(20, 1 / 60);
      let hitN = 0;
      if (CBZ.cityShatterRay) {
        if (CBZ.cityShatterRay(fx - 1.8, Y + 1.55, fz + 0.1, 1, 0, 0, 4.0, true, {})) hitN++;
        if (CBZ.cityShatterRay(fx - 1.8, Y + 1.55, fz + 1.6, 1, 0, 0, 4.0, true, {})) hitN++;
      }
      tick(8, 1 / 60); // ~135 ms mid-shatter over the skyline
      finalCam = [fx - 3.4, Y + 1.65, fz - 1.9, fx + 0.8, Y + 1.35, fz + 0.6, 54];
      const st = CBZ.debris && CBZ.debris.stats ? CBZ.debris.stats() : {};
      facts.panesHit = hitN;
      facts.liveShards = st.live || 0;
      facts.dustMotes = st.dust || 0;
    } else {
      facts.execMissing = 1;
    }
  }

  if (finalCam) setCam(finalCam[0], finalCam[1], finalCam[2], finalCam[3], finalCam[4], finalCam[5], finalCam[6]);
  // Sync view-space sun vector & glass Fresnel uniforms to our exact shot camera
  if (CBZ.debris && CBZ.debris.glassMaterials && CBZ.debris.glassMaterials.sync) {
    try { CBZ.debris.glassMaterials.sync(); } catch (_) {}
  }

  hidePlayer();
  hideHud();
  if (CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true;
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const render = (CBZ.renderer.info && CBZ.renderer.info.render) || {};

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:23px;font-weight:800;letter-spacing:-.02em;max-width:740px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:94px;left:28px;color:#d0dde6;font-size:12.5px;font-weight:550;max-width:700px;line-height:1.45";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k} ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right";

  const metrics = { ...facts, drawCalls: Number(render.calls || 0) };
  const p = CBZ.camera.position;
  return { ok: true, cam: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], metrics };
}

export default {
  id: "glass-shatter-realism",
  title: "Glass Shattering Realism Overhaul",
  description: "Overhauls glass fracturing, Fresnel + specular shard optics with bright frosted cut edges, aligned radial spiderweb fracture geometry, impact-cone gravity kinematics, flush corner-heavy broken-frame glass remnants, 512px double-refraction spider-cracks, sparkling crystal micro-glints, and removes the fake white smoke bomb.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · REAL GLASS",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326 },
  stageTimeoutMs: 600000,
  metrics: {
    liveShards: { label: "Live 3D shards", better: "higher" },
    dustMotes: { label: "Smoke/dust motes", better: "lower" },
    drawCalls: { label: "Draw calls", better: "lower" },
  },
  subjects,
  stage: stageGlassShatter,
};
