/* HELICOPTER SHOOT-DOWN, FALL & IMPACT + ALL EXPLOSION TYPES
   Before/after visual verification preset for Gang City.
   Covers:
     1. Helicopter Shot & Falling — Air-1 spiraling down toward the avenue after fatal hits
     2. Helicopter Ground Impact (t=0.14s) — initial detonation flash, shockwave & eruption
     3. Helicopter Ground Impact (t=0.65s) — rolling turbulent hydrocarbon fireball & rising soot
     4. Helicopter Crash Aftermath (t=3.5s) — burning wreckage hulk, crater scorch, ground fires & oily plume
     5. RPG-7 Street Detonation (t=0.25s) — concussive warhead flash, core, dust skirt & sparks
     6. Frag Grenade Detonation (t=0.16s) — crisp sharp shrapnel & grit pop, small fast plume
     7. C4 Breaching Charge on Wall (t=0.22s) — directional blast along wall normal, white-hot flash & masonry dust
     8. Car Cook-Off Explosion (t=0.45s) — tall fuel fireball, oily soot & burnt car hulk
     9. Fuel Tanker BLEVE Detonation (t=0.45s) — massive hydrocarbon explosion (no fake spheres/rings/cubes)
    10. Heavy Bomb / Airstrike (Mk-82, t=0.55s) — large multi-lobe volumetric detonation, clods & towering plume */

const subjects = [
  {
    id: "heli-shot-falling",
    label: "Helicopter Shot Down — Spinning Fall to Ground",
    focus: "Air-1 police helicopter shot down over downtown avenue, caught mid-descent (~18-24 m AGL) spiraling toward the street. Evaluates damage/shoot-down hit feedback, burning engine flame/sparks trail, smoke realism, and realistic forward-momentum spin physics.",
    shot: "heli-shot-falling",
    phase: 0.30,
  },
  {
    id: "heli-impact-flash",
    label: "Helicopter Impact — t = 0.14s (Detonation Flash & Eruption)",
    focus: "Immediate ground impact of the crashed helicopter: bright incandescent core, volumetric fireball expansion, lens glare, radial sparks, ground dust surge, and outward debris.",
    shot: "heli-impact-flash",
    phase: 0.30,
  },
  {
    id: "heli-impact-fireball",
    label: "Helicopter Impact — t = 0.65s (Rolling Hydrocarbon Fireball)",
    focus: "0.65s after helicopter crash: billowing turbulent orange-gold fuel fireball rolling upward, black soot folds wrapping incandescent fire pockets, ground dust skirt, and embers.",
    shot: "heli-impact-fireball",
    phase: 0.30,
  },
  {
    id: "heli-impact-aftermath",
    label: "Helicopter Crash Aftermath — t = 3.5s (Wreckage, Fires & Plume)",
    focus: "3.5s after helicopter impact: charred broken helicopter wreckage resting on scorched asphalt, active volumetric ground fires, and a rising pitch-black oily smoke column (BEFORE: helicopter completely vanishes on impact).",
    shot: "heli-impact-aftermath",
    phase: 0.30,
  },
  {
    id: "exp-rpg-street",
    label: "RPG-7 Rocket Explosion — Street Impact (t = 0.25s)",
    focus: "Shaped-charge RPG detonation on asphalt: sharp incandescent core, high-velocity sparks, pulverized asphalt dust surge, turbulent soot-wrapped fireball.",
    shot: "exp-rpg-street",
    phase: 0.30,
  },
  {
    id: "exp-grenade-street",
    label: "Frag Grenade Explosion — Street Impact (t = 0.16s)",
    focus: "Compact high-explosive fragmentation pop: crisp brief flash, dense shrapnel spark spray, kicked-up pavement grit/dust, compact grey-brown smoke puff (distinct from fuel blasts).",
    shot: "exp-grenade-street",
    phase: 0.30,
  },
  {
    id: "exp-c4-wall",
    label: "C4 Breaching Charge — Masonry Wall Detonation (t = 0.22s)",
    focus: "Directional contact C4 blast against building facade: intense white-hot brisant flash, concrete dust & spall jetting outward along the wall normal.",
    shot: "exp-c4-wall",
    phase: 0.30,
  },
  {
    id: "exp-car-cookoff",
    label: "Car Explosion — Fuel Tank Cook-Off (t = 0.45s)",
    focus: "Vehicle fuel detonation on the street: tall buoyant hydrocarbon fireball, glowing internal pockets, thick black oily smoke, and charred car hulk.",
    shot: "exp-car-cookoff",
    phase: 0.30,
  },
  {
    id: "exp-fuel-tanker",
    label: "Fuel Tanker BLEVE — Massive Hydrocarbon Detonation (t = 0.45s)",
    focus: "Fuel tanker explosion: towering multi-lobe volumetric hydrocarbon fireball, realistic soot & glowing fire cores, flying sparks/debris, zero fake solid spheres, neon rings, or 2D card stacks.",
    shot: "exp-fuel-tanker",
    phase: 0.30,
  },
  {
    id: "exp-heavy-bomb",
    label: "Heavy Bomb / Airstrike (Mk-82) — Street Detonation (t = 0.55s)",
    focus: "500 lb Mk-82 heavy detonation: massive volumetric fireball erupting into boiling cauliflower smoke, ejecta clod fan, shock shell, and wide ground dust skirt.",
    shot: "exp-heavy-bomb",
    phase: 0.30,
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, error: "no CBZ/THREE" };
  const sub = input.subject || {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms, stepMs) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (fn()) return true; } catch (_) {}
      await wait(stepMs || 200);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const el of Array.from(document.body.children)) {
      if (el === canvas || (canvas && el.contains && el.contains(canvas))) continue;
      if (el.tagName === "SCRIPT" || el.tagName === "STYLE") continue;
      el.style.setProperty("display", "none", "important");
    }
  };
  const keepSafe = (wantStars) => {
    const g = CBZ.game, P = CBZ.player;
    if (P) {
      P.dead = false; P.hp = 100; P.surrender = false; P.surrenderT = 0; P.crouch = false;
    }
    if (g) {
      g.busted = false; g.invuln = 999;
      if (g.state === "paused" || g.state === "busted" || g.state === "dead") {
        try { if (CBZ.setState) CBZ.setState("playing"); else g.state = "playing"; } catch (_) { g.state = "playing"; }
      }
      if (wantStars) {
        if ((g.wanted | 0) < wantStars) {
          if (CBZ.cityRaiseStars) { try { CBZ.cityRaiseStars(wantStars, "staged"); } catch (_) {} }
          else if (CBZ.cityAddStars) { try { CBZ.cityAddStars(wantStars, "staged"); } catch (_) {} }
        }
        const th = CBZ.CITY && CBZ.CITY.starHeat && CBZ.CITY.starHeat[wantStars];
        if (th != null && (g.heat || 0) < th + 50) g.heat = th + 80;
        if ((g.wanted | 0) < wantStars) g.wanted = wantStars;
        if (P && P.pos) g.cityLastKnown = { x: P.pos.x, z: P.pos.z, t: CBZ.now || 0 };
      } else {
        g.wanted = 0; g.heat = 0;
      }
    }
    if (P && P.pos && CBZ.cityCops) {
      for (let i = 0; i < CBZ.cityCops.length; i++) {
        const c = CBZ.cityCops[i];
        if (!c || c.dead || c._airPilot || !c.pos) continue;
        c._arrestingPlayer = false; c._arresting = false;
        const dx = c.pos.x - P.pos.x, dz = c.pos.z - P.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 26) {
          const ang = d > 0.1 ? Math.atan2(dz, dx) : (i * 1.7);
          c.pos.x = P.pos.x + Math.cos(ang) * 34;
          c.pos.z = P.pos.z + Math.sin(ang) * 34;
          if (c.group) c.group.position.set(c.pos.x, c.pos.y, c.pos.z);
        }
      }
    }
  };
  const tick = (n, dt, phase, wantStars) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      keepSafe(wantStars || 0);
      try { CBZ.stepSim(step); } catch (_) {}
      keepSafe(wantStars || 0);
    }
  };

  let S = window.__expHeliSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && (CBZ.bootComplete || document.getElementById("playBtn")), 300000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
      CBZ.CONFIG.CONTROLS_AUTO = false;
      CBZ.CONFIG.POLICE_HELI_SLOW_RESPONSE = false;
    }
    if (CBZ.game.mode !== "city" && CBZ.setMode) CBZ.setMode("city");
    if (CBZ.game.state !== "playing" && CBZ.startRun) CBZ.startRun();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, error: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.volNoise && CBZ.volNoise.finish) CBZ.volNoise.finish(); } catch (_) {}
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(300);
    tick(20, 1 / 30, 0.30, 0);

    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root) return { ok: false, error: "arena missing" };
    const cx = A.center ? A.center.x : 0, cz = A.center ? A.center.z : -700;
    // Find a clean downtown intersection with open sky and an adjacent masonry building
    let bestV = null, bestD = 1e9;
    for (const r of (A.roads || [])) {
      if (!r || !r.vertical) continue;
      const d = Math.hypot(r.x - cx, r.z - cz);
      if (d < bestD) { bestD = d; bestV = r; }
    }
    let bestH = null, bestHD = 1e9;
    const vx = bestV ? bestV.x : cx, vz = bestV ? bestV.z : cz;
    for (const r of (A.roads || [])) {
      if (!r || r.vertical) continue;
      const d = Math.abs(r.z - vz);
      if (d < bestHD) { bestHD = d; bestH = r; }
    }
    const openX = vx;
    const openZ = bestH ? bestH.z : vz;
    const gy = (x, z) => {
      try {
        if (A.groundDecalY) { const v = +A.groundDecalY(x, z); if (isFinite(v)) return v; }
        if (CBZ.floorAt) { const v = +CBZ.floorAt(x, z); if (isFinite(v)) return v; }
      } catch (_) {}
      return 0;
    };

    // Pick a clean exterior masonry building wall from A.lots facing an open street
    let wallHit = null;
    let bestWallD = 1e9;
    for (const lot of (A.lots || [])) {
      const b = lot && lot.building;
      if (!b || !isFinite(b.ox) || !isFinite(b.oz) || !(b.w > 4) || !(b.d > 4)) continue;
      if (b.h != null && (b.h < 6 || b.h > 45)) continue;
      const d = Math.hypot(b.ox - openX, b.oz - openZ);
      if (d < 8 || d > 90 || d >= bestWallD) continue;
      // Pick the face oriented closest to openX, openZ with clear street outside
      const faces = [
        { wx: b.ox, wz: b.oz + b.d * 0.5, nx: 0, nz: 1 },
        { wx: b.ox, wz: b.oz - b.d * 0.5, nx: 0, nz: -1 },
        { wx: b.ox + b.w * 0.5, wz: b.oz, nx: 1, nz: 0 },
        { wx: b.ox - b.w * 0.5, wz: b.oz, nx: -1, nz: 0 },
      ];
      for (const f of faces) {
        const cxOut = f.wx + f.nx * 14, czOut = f.wz + f.nz * 14;
        const gndOut = gy(cxOut, czOut);
        const roofOut = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(cxOut, czOut, 1e6, 1) : 0;
        if (roofOut > gndOut + 2.0) continue;
        const gndFace = gy(f.wx + f.nx * 0.6, f.wz + f.nz * 0.6);
        // Shift slightly along wall tangent to stay clear of sidewalk trees & doorways
        const tx = -f.nz, tz = f.nx;
        bestWallD = d;
        wallHit = { x: f.wx + tx * 3.5 + f.nx * 0.25, y: gndFace + 2.8, z: f.wz + tz * 3.5 + f.nz * 0.25, nx: f.nx, nz: f.nz };
        break;
      }
    }

    S = window.__expHeliSeq = {
      A, openX, openZ, gy, wallHit,
      heliImpact: null,
      tempCars: [],
    };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const P = CBZ.player, cam = CBZ.camera;
  const setPlayer = (x, z) => {
    const y = S.gy(x, z);
    P.pos.set(x, y, z);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(P.pos);
    if (CBZ.bodyTeleported) { try { CBZ.bodyTeleported(P); } catch (_) {} }
    if (CBZ.game) CBZ.game.cityLastKnown = { x, z, t: CBZ.now || 0 };
  };
  const setCam = (ex, ey, ez, lx, ly, lz, fov) => {
    if (CBZ.cineCam) { try { CBZ.cineCam.active = false; } catch (_) {} }
    cam.fov = fov || 60;
    cam.aspect = (input.width || 1280) / (input.height || 720);
    cam.position.set(ex, ey, ez);
    cam.lookAt(lx, ly, lz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };
  const clearTrafficNear = (x, z, r) => {
    const cars = CBZ.cityCars || [];
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c.pos || S.tempCars.includes(c)) continue;
      if (Math.hypot(c.pos.x - x, c.pos.z - z) < r) {
        c.pos.x += 120; c.pos.z += 120;
        c.v = 0; c.vx = 0; c.vz = 0;
        if (c.group) c.group.position.copy(c.pos);
      }
    }
  };
  const pickClearCam = (tx, ty, tz, dist, hOff, candidates) => {
    const list = candidates || [
      [0, -1], [0, 1], [-1, 0], [1, 0],
      [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7],
    ];
    let best = null;
    for (const [dx, dz] of list) {
      const ex = tx + dx * dist, ez = tz + dz * dist;
      const gnd = S.gy(ex, ez);
      const ey = Math.max(gnd + hOff, ty - 2 + hOff * 0.4);
      const roof = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(ex, ez, 1e6, 1) : 0;
      if (roof > gnd + 2.0) continue;
      // Check midpoint isn't inside a building either
      const mx = (ex + tx) * 0.5, mz = (ez + tz) * 0.5;
      const mRoof = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(mx, mz, 1e6, 1) : 0;
      if (mRoof > S.gy(mx, mz) + Math.max(4, (ey + ty) * 0.5 - S.gy(mx, mz))) continue;
      best = [ex, ey, ez];
      break;
    }
    if (!best) best = [tx, S.gy(tx, tz) + hOff, tz - dist];
    return best;
  };
  const clearFxAndTempCars = () => {
    if (CBZ.cityBlastFxReset) { try { CBZ.cityBlastFxReset(); } catch (_) {} }
    if (CBZ.fuelHazards && CBZ.fuelHazards.clearFx) { try { CBZ.fuelHazards.clearFx(); } catch (_) {} }
    for (const tc of S.tempCars) {
      if (tc && tc.group && tc.group.parent) tc.group.parent.remove(tc.group);
      const idx = CBZ.cityCars ? CBZ.cityCars.indexOf(tc) : -1;
      if (idx >= 0) CBZ.cityCars.splice(idx, 1);
    }
    S.tempCars.length = 0;
  };
  const collectAudit = () => {
    const v = CBZ.volfx && CBZ.volfx.audit ? CBZ.volfx.audit() : {};
    const b = CBZ.blastFxAudit ? CBZ.blastFxAudit() : {};
    return {
      volBlasts: v.blasts || 0,
      volHeavy: v.heavy || 0,
      volFires: v.fires || 0,
      volSparks: v.sparks || 0,
      volClods: v.clods || 0,
      volGlares: v.glares || 0,
      puffsLive: b.puffsLive || 0,
      marks: b.marks || 0,
    };
  };

  const shotId = sub.shot || sub.id;
  const phase = sub.phase != null ? sub.phase : 0.30;
  const metrics = {};

  // ---- HELICOPTER SHOOT-DOWN -> FALL -> IMPACT -> AFTERMATH SEQUENCE ----
  if (shotId === "heli-shot-falling") {
    clearFxAndTempCars();
    setPlayer(S.openX, S.openZ);
    // Bring Air-1 into engaged orbit directly over the downtown intersection
    const t0 = Date.now();
    let settled = 0;
    for (let step = 0; step < 900 && Date.now() - t0 < 70000; step++) {
      setPlayer(S.openX, S.openZ);
      tick(2, 1 / 20, phase, 4);
      const hp = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (!hp) continue;
      const hd = Math.hypot(hp.x - S.openX, hp.z - S.openZ);
      if (hd < 95 && hp.y > 24) {
        settled++;
        // Wait until Air-1 is directly over open street (no tall roof under it)
        const roof = CBZ.surfaceTopAt ? CBZ.surfaceTopAt(hp.x, hp.z, 1e6, 1) : 0;
        const gnd = S.gy(hp.x, hp.z);
        if (settled >= 30 && roof <= gnd + 2.0 && hd < 75) break;
      }
    }
    const hp0 = CBZ.cityChopperPos && CBZ.cityChopperPos();
    if (!hp0) return { ok: false, error: "Air-1 failed to spawn" };
    // Hit it twice with realistic RPG-class explosive splash so it enters wounded -> downed spin
    if (CBZ.cityPoliceAirSplash) {
      CBZ.cityPoliceAirSplash(hp0.x, hp0.y, hp0.z, 10, 90);
      tick(4, 1 / 20, phase, 4);
      const hp1 = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (hp1) CBZ.cityPoliceAirSplash(hp1.x, hp1.y, hp1.z, 10, 90);
    }
    // Step down until mid-fall (roughly 40-55% of the way to the ground)
    const gnd0 = S.gy(hp0.x, hp0.z);
    const targetY = gnd0 + Math.max(15, (hp0.y - gnd0) * 0.48);
    let lastHp = { x: hp0.x, y: hp0.y, z: hp0.z };
    for (let i = 0; i < 120; i++) {
      tick(1, 1 / 30, phase, 4);
      const hp = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (!hp) break;
      lastHp = { x: hp.x, y: hp.y, z: hp.z };
      if (hp.y <= targetY) break;
    }
    // Frame from unobstructed street vantage looking at spiraling burning helicopter + smoke trail
    const gnd = S.gy(lastHp.x, lastHp.z);
    const [camX, camY, camZ] = pickClearCam(lastHp.x, lastHp.y, lastHp.z, 34, 4.5, [
      [0.6, -0.8], [-0.6, -0.8], [0, -1], [0, 1], [1, 0], [-1, 0],
    ]);
    setCam(camX, Math.max(S.gy(camX, camZ) + 4.5, gnd + 5.0), camZ, lastHp.x, lastHp.y - 1.5, lastHp.z, 62);
    S.heliLast = lastHp;
    S.heliCamDir = [(camX - lastHp.x) / 34, (camZ - lastHp.z) / 34];
    Object.assign(metrics, collectAudit(), {
      heliY: +lastHp.y.toFixed(1),
      heliAgl: +(lastHp.y - gnd).toFixed(1),
    });
  } else if (shotId === "heli-impact-flash") {
    // Continue stepping the falling helicopter until exact ground impact!
    let lastPos = S.heliLast || { x: S.openX, y: 20, z: S.openZ };
    let impacted = false;
    for (let i = 0; i < 240; i++) {
      const pre = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (pre) lastPos = { x: pre.x, y: pre.y, z: pre.z };
      tick(1, 1 / 60, phase, 4);
      const post = CBZ.cityChopperPos && CBZ.cityChopperPos();
      if (!post) { impacted = true; break; }
    }
    const gy = S.gy(lastPos.x, lastPos.z);
    S.heliImpact = { x: lastPos.x, y: gy, z: lastPos.z, impacted };
    // Advance 0.14s into detonation flash & initial fireball expansion
    tick(7, 1 / 50, phase, 0);
    const [camX, camY, camZ] = pickClearCam(lastPos.x, gy + 4.5, lastPos.z, 26, 5.5, [
      S.heliCamDir || [0.6, -0.8], [0.6, -0.8], [-0.6, -0.8], [0, -1], [0, 1], [1, 0], [-1, 0],
    ]);
    S.heliImpCam = [camX, camY, camZ];
    setCam(camX, Math.max(S.gy(camX, camZ) + 4.5, gy + 5.5), camZ, lastPos.x, gy + 4.5, lastPos.z, 58);
    Object.assign(metrics, collectAudit(), { impacted: impacted ? 1 : 0 });
  } else if (shotId === "heli-impact-fireball") {
    const imp = S.heliImpact || { x: S.openX, y: S.gy(S.openX, S.openZ), z: S.openZ };
    // Advance from t=0.14s to t=0.65s (+0.51s)
    tick(17, 0.03, phase, 0);
    const c = S.heliImpCam || [imp.x - 18, imp.y + 6.5, imp.z - 24];
    setCam(c[0], Math.max(c[1], imp.y + 6.0), c[2], imp.x, imp.y + 5.5, imp.z, 60);
    Object.assign(metrics, collectAudit());
  } else if (shotId === "heli-impact-aftermath") {
    const imp = S.heliImpact || { x: S.openX, y: S.gy(S.openX, S.openZ), z: S.openZ };
    // Advance from t=0.65s to t=3.5s (+2.85s)
    tick(57, 0.05, phase, 0);
    const [camX, camY, camZ] = pickClearCam(imp.x, imp.y + 3.0, imp.z, 20, 4.8, [
      S.heliCamDir || [0.6, -0.8], [0.6, -0.8], [-0.6, -0.8], [0, -1], [0, 1],
    ]);
    setCam(camX, Math.max(S.gy(camX, camZ) + 4.0, imp.y + 4.8), camZ, imp.x, imp.y + 2.8, imp.z, 58);
    // Check if persistent helicopter wreckage exists on the ground
    let wreckMeshes = 0;
    if (CBZ.scene) {
      CBZ.scene.traverse((o) => {
        if (o && o.visible && o.userData && o.userData.heliWreck) wreckMeshes++;
      });
    }
    Object.assign(metrics, collectAudit(), { heliWreckMeshes: wreckMeshes });
  } else if (shotId === "exp-rpg-street") {
    clearFxAndTempCars();
    const x = S.openX, z = S.openZ, y = S.gy(x, z);
    clearTrafficNear(x, z, 28);
    setPlayer(x - 35, z - 35);
    if (CBZ.detonate) CBZ.detonate(x, y + 0.4, z, "rpg", { byPlayer: true });
    else if (CBZ.cityExplosion) CBZ.cityExplosion(x, z, { power: 1.9, radius: 13, y: y + 0.4, byPlayer: true, kind: "rpg" });
    tick(5, 1 / 20, phase, 0);
    setCam(x - 10, y + 4.0, z - 15, x, y + 3.2, z, 56);
    Object.assign(metrics, collectAudit());
  } else if (shotId === "exp-grenade-street") {
    clearFxAndTempCars();
    const x = S.openX, z = S.openZ, y = S.gy(x, z);
    clearTrafficNear(x, z, 28);
    setPlayer(x - 35, z - 35);
    if (CBZ.detonate) CBZ.detonate(x, y + 0.25, z, "grenade", { byPlayer: true });
    else if (CBZ.cityExplosion) CBZ.cityExplosion(x, z, { power: 1.0, radius: 6, y: y + 0.25, byPlayer: true, kind: "grenade" });
    tick(4, 1 / 25, phase, 0);
    setCam(x - 7.5, y + 2.8, z - 10.5, x, y + 2.0, z, 54);
    Object.assign(metrics, collectAudit());
  } else if (shotId === "exp-c4-wall") {
    clearFxAndTempCars();
    const w = S.wallHit || { x: S.openX, y: S.gy(S.openX, S.openZ) + 2.2, z: S.openZ, nx: 0, nz: 1 };
    clearTrafficNear(w.x, w.z, 26);
    setPlayer(w.x + w.nx * 24, w.z + w.nz * 24);
    if (CBZ.detonate) {
      CBZ.detonate(w.x, w.y, w.z, "c4", {
        byPlayer: true, dirx: -w.nx, dirz: -w.nz, normal: { x: w.nx, y: 0, z: w.nz },
      });
    } else if (CBZ.cityExplosion) {
      CBZ.cityExplosion(w.x, w.z, {
        power: 1.4, radius: 6, y: w.y, byPlayer: true, kind: "c4",
        normal: { x: w.nx, y: 0, z: w.nz },
      });
    }
    if (CBZ.cityBlastWall) { try { CBZ.cityBlastWall({ x: w.x, y: w.y, z: w.z }, { x: w.nx, y: 0, z: w.nz }, { power: 1.8 }); } catch (_) {} }
    tick(5, 1 / 22, phase, 0);
    const tx = -w.nz, tz = w.nx;
    const ex = w.x + w.nx * 14 + tx * 8, ez = w.z + w.nz * 14 + tz * 8;
    setCam(ex, S.gy(ex, ez) + 3.6, ez, w.x + w.nx * 1.2, w.y + 0.8, w.z + w.nz * 1.2, 58);
    Object.assign(metrics, collectAudit());
  } else if (shotId === "exp-car-cookoff") {
    clearFxAndTempCars();
    const x = S.openX, z = S.openZ, y = S.gy(x, z);
    clearTrafficNear(x, z, 30);
    setPlayer(x - 36, z - 36);
    let car = null;
    if (CBZ.cityMakeCar) {
      car = CBZ.cityMakeCar(x, z, 0.35, { kind: "sedan" });
      if (car) {
        car.ai = false; car.v = 0; car.vx = 0; car.vz = 0;
        S.tempCars.push(car);
        tick(2, 1 / 30, phase, 0);
        car._fuse = 0.01; car._onFire = true; car.engineHp = 0;
        if (CBZ.cityDamageCar) CBZ.cityDamageCar(car, 500, { byPlayer: true, blast: true });
        tick(4, 1 / 30, phase, 0);
        if (!car._exploded && CBZ.detonate) CBZ.detonate(x, y + 1.0, z, "carcook", { byPlayer: true });
      }
    } else if (CBZ.detonate) {
      CBZ.detonate(x, y + 1.0, z, "carcook", { byPlayer: true });
    }
    tick(9, 1 / 20, phase, 0);
    setCam(x - 12, y + 4.4, z - 16, x, y + 3.8, z, 58);
    Object.assign(metrics, collectAudit());
  } else if (shotId === "exp-fuel-tanker") {
    clearFxAndTempCars();
    const x = S.openX, z = S.openZ, y = S.gy(x, z);
    clearTrafficNear(x, z, 42);
    setPlayer(x - 58, z - 58);
    let tanker = null;
    if (CBZ.spawnFuelTanker) {
      tanker = CBZ.spawnFuelTanker(x, z, 0.25, { persist: true, ai: false });
      if (tanker) {
        S.tempCars.push(tanker);
        tick(2, 1 / 30, phase, 0);
        if (CBZ.fuelHazards && CBZ.fuelHazards.detonateTanker) {
          CBZ.fuelHazards.detonateTanker(tanker, { byPlayer: true });
        }
      }
    } else if (CBZ.fuelHazards && CBZ.fuelHazards.detonateFuelMassive) {
      CBZ.fuelHazards.detonateFuelMassive(x, y + 2.0, z, { scale: 1.08, byPlayer: true });
    }
    tick(9, 1 / 20, phase, 0);
    setCam(x - 24, y + 9.0, z - 34, x, y + 10.0, z, 62);
    Object.assign(metrics, collectAudit());
  } else if (shotId === "exp-heavy-bomb") {
    clearFxAndTempCars();
    const x = S.openX, z = S.openZ, y = S.gy(x, z);
    clearTrafficNear(x, z, 45);
    setPlayer(x - 65, z - 65);
    if (CBZ.detonate) CBZ.detonate(x, y + 0.6, z, "mk82", { byPlayer: true });
    else if (CBZ.cityAirstrikeExplosion) CBZ.cityAirstrikeExplosion(x, z, { power: 3.0, radius: 16, y: y + 0.6, byPlayer: true, kind: "heavy" });
    tick(11, 1 / 20, phase, 0);
    setCam(x - 30, y + 12.0, z - 42, x, y + 12.0, z, 62);
    Object.assign(metrics, collectAudit());
  }

  hideHud();
  try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
  return { ok: true, metrics };
}

export default {
  id: "explosions-and-heli",
  title: "Gang City — Helicopter Shoot-Down & Explosion Visual Realism Overhaul",
  description: "Before/after comparison of helicopter shoot-down, burning spiral fall, crash impact, persistent wreckage, and every explosion class (helicopter crash, RPG, grenade, C4, car cook-off, fuel tanker BLEVE, heavy bomb).",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (overhauled explosions & heli crash)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0, cfg_POLICE_HELI_SLOW_RESPONSE: 0 },
  stageTimeoutMs: 420000,
  pairNote: "Identical seed (90210), identical daylight phase (0.30), identical camera framing and sim timesteps.",
  method: "Boots Gang City with deterministic stepSim clock and full 64^3 3D noise atlas, shoots down police Air-1 and captures mid-fall, impact flash, rolling fireball, and aftermath wreckage, then captures RPG, grenade, C4, car cook-off, fuel tanker BLEVE, and Mk-82 heavy bomb detonations.",
  subjects,
  stage: stageAll,
};
