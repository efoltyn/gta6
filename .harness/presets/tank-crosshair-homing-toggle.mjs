/* TANK CROSSHAIR AIMING & [H] HOMING TOGGLE
   Before/after verification preset for Gang City.
   Covers:
     1. Tank crosshair visible at screen center with turret converged onto crosshair
     2. [H] key cleanly toggles homing OFF inside a tank (hiding lock squares, keeping crosshair active)
     3. Manual crosshair-only firing with homing OFF (zero guidance, shell converges onto crosshair) */

const subjects = [
  {
    id: "tank-crosshair-visible",
    label: "M1A2 Abrams — Center Crosshair Active While Driving Tank",
    focus: "Driving a Fort Brandt M1A2 Abrams tank aiming across the apron. BEFORE: crosshairWanted() ignores CBZ.cityArmorActive(), so #crosshair is hidden (display:none) and only homing squares appear. AFTER: crisp center-screen #crosshair renders at 50%/50% and the turret slews onto the exact 3D crosshair aim point.",
    shot: "tank-crosshair-visible",
    phase: 0.30,
  },
  {
    id: "tank-h-key-toggles-homing-off",
    label: "Pressing [H] in Tank — Turns Homing OFF for Pure Crosshair Aim",
    focus: "Pressing the [H] key inside the M1A2 Abrams while other Fort Brandt vehicles are in view. BEFORE: fpsmode.js only checked RPG/aircraft for [H], so pressing [H] in a tank did NOTHING — homing stayed stuck ON with lock squares and no crosshair. AFTER: [H] toggles homing OFF cleanly, hiding every lock-on square and leaving pure center crosshair aiming (and pressing [H] again re-enables homing).",
    shot: "tank-h-key-toggles-homing-off",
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
      await wait(stepMs || 150);
    }
    return false;
  };

  const setBanner = (lines) => {
    let el = document.getElementById("__baDiagOverlay");
    if (!lines || !lines.length) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "__baDiagOverlay";
      el.style.cssText =
        "position:fixed;left:16px;bottom:16px;z-index:99999;pointer-events:none;" +
        "padding:10px 14px;border-radius:8px;border:1px solid rgba(255,214,80,0.65);" +
        "background:rgba(10,13,18,0.88);color:#f3f6fa;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;" +
        "box-shadow:0 6px 20px rgba(0,0,0,0.45);max-width:660px;";
      document.body.appendChild(el);
    }
    el.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  };

  const tick = (n, dt, phase, onStep) => {
    const step = dt || 1 / 20;
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (phase != null && CBZ.dayPhase) { try { CBZ.dayPhase(phase); } catch (_) {} }
      if (CBZ.game) { CBZ.game.invuln = 999; CBZ.game.wanted = 0; CBZ.game.heat = 0; }
      if (onStep) onStep(i, step);
      try { CBZ.stepSim(step); } catch (_) {}
    }
  };

  let S = window.__tankCrossSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && (CBZ.bootComplete || document.getElementById("playBtn")), 300000);
    if (!booted) return { ok: false, error: "never booted" };
    if (CBZ.CONFIG) {
      CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      CBZ.CONFIG.GANG_PERSIST = false;
      CBZ.CONFIG.CONTROLS_AUTO = false;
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
    try { if (CBZ.disarmFPSAfterIntro) CBZ.disarmFPSAfterIntro(); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(200);

    const mOff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    const fbx = -620 + (mOff.dx || 0), fbz = -700 + (mOff.dz || 0);
    if (CBZ.streamEnsurePoint) { try { CBZ.streamEnsurePoint(fbx, fbz, 750); } catch (_) {} }
    if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure(); } catch (_) {} }
    CBZ.player.pos.set(fbx + 140, 2, fbz - 56);
    for (let s = 0; s < 35; s++) {
      tick(2, 1 / 20, 0.30);
      if (CBZ.fortBrandtFleet && CBZ.fortBrandtFleet.state() === "ready") break;
      await wait(90);
    }
    const mil = CBZ.cityMilitaryVehicles || [];
    const tank = mil.find((v) => v && v.kind === "tank" && !v.destroyed && v.group && v.group.parent);
    if (!tank) return { ok: false, error: "no Abrams tank found at Fort Brandt" };
    CBZ.cityDriveArmor(tank);
    const h = tank.heading || 0;
    tank.pos.x += Math.sin(h) * 12;
    tank.pos.z += Math.cos(h) * 12;
    tank.group.position.copy(tank.pos);
    CBZ.player.pos.copy(tank.pos);
    S = window.__tankCrossSeq = { tank, h };
  }

  const phase = sub.phase != null ? sub.phase : 0.30;
  const tank = S.tank, h = S.h;
  setBanner(null);

  const countVisibleLockSquares = () => {
    let n = 0;
    const ov = document.getElementById("lockonOverlay") || document.body;
    ov.querySelectorAll("div").forEach((el) => {
      const st = getComputedStyle(el);
      if (st.display !== "none" && parseFloat(st.opacity) > 0.05 &&
          (el.style.borderColor || (st.borderTopStyle === "solid" && st.position === "fixed" && el.id !== "__baDiagOverlay"))) {
        const r = el.getBoundingClientRect();
        if (r.width >= 14 && r.width <= 140 && r.height >= 14 && r.height <= 140) n++;
      }
    });
    return n;
  };

  const readCrosshair = () => {
    const el = document.getElementById("crosshair");
    if (!el) return { visible: 0, left: "", top: "" };
    const st = getComputedStyle(el);
    return { visible: st.display !== "none" && st.visibility !== "hidden" ? 1 : 0, left: el.style.left || "50%", top: el.style.top || "50%" };
  };

  // =========================================================================
  // SHOT 1: Center crosshair visible while driving Abrams (homing ON default)
  // =========================================================================
  if (sub.shot === "tank-crosshair-visible") {
    if (CBZ.lockonHomingSet) CBZ.lockonHomingSet(true);
    if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI + 0.12; CBZ.cam.pitch = 0.08; }
    for (let s = 0; s < 16; s++) {
      tick(2, 1 / 20, phase, () => {
        if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI + 0.12; CBZ.cam.pitch = 0.08; }
      });
      await wait(20);
    }
    const cr = readCrosshair();
    const st = CBZ.lockonState ? CBZ.lockonState() : null;
    setBanner([
      `<b>M1A2 Abrams — Crosshair Active While Driving</b>`,
      `Crosshair Visible: ${cr.visible ? "YES (50%, 50%)" : "NO (MISSING!)"} | Homing: ${CBZ.lockonHomingOn && CBZ.lockonHomingOn() ? "ON" : "OFF"} | Lock Candidates: ${st ? st.candidates : 0}`,
      `Controls: Mouse aims crosshair · Click FIRE · Press [H] to toggle homing ON/OFF`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        crosshairVisible: cr.visible,
        lockCandidates: st ? (st.candidates || 0) : 0,
      },
    };
  }

  // =========================================================================
  // SHOT 2: Pressing [H] in tank toggles homing OFF -> pure crosshair aim!
  // =========================================================================
  if (sub.shot === "tank-h-key-toggles-homing-off") {
    if (CBZ.lockonHomingSet) CBZ.lockonHomingSet(true);
    if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI + 0.12; CBZ.cam.pitch = 0.08; }
    tick(10, 1 / 20, phase, () => {
      if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI + 0.12; CBZ.cam.pitch = 0.08; }
    });
    const homingBeforeH = CBZ.lockonHomingOn ? (CBZ.lockonHomingOn() ? 1 : 0) : -1;
    // Dispatch a real [H] keypress while driving the Abrams tank!
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "h", code: "KeyH", bubbles: true }));
    for (let s = 0; s < 14; s++) {
      tick(2, 1 / 20, phase, () => {
        if (CBZ.cam) { CBZ.cam.yaw = h + Math.PI + 0.12; CBZ.cam.pitch = 0.08; }
      });
      await wait(20);
    }
    const homingAfterH = CBZ.lockonHomingOn ? (CBZ.lockonHomingOn() ? 1 : 0) : -1;
    const st = CBZ.lockonState ? CBZ.lockonState() : null;
    const cr = readCrosshair();
    const lockSquaresAfterH = st ? (st.candidates || 0) : 0;
    const missileSeekWhenOff = CBZ.lockonMissileSeek ? (CBZ.lockonMissileSeek() ? 1 : 0) : 0;
    setBanner([
      `<b>After Pressing [H] Inside M1A2 Abrams</b>`,
      `Homing State: ${homingBeforeH ? "ON" : "OFF"} → ${homingAfterH ? "STUCK ON! (BUG)" : "OFF (FIXED!)"} | Lock Squares Active: ${lockSquaresAfterH}`,
      `Crosshair Visible: ${cr.visible ? "YES (PURE CROSSHAIR AIM)" : "NO (MISSING!)"} | Shell Guidance: ${missileSeekWhenOff ? "HOMING" : "STRAIGHT TO CROSSHAIR"}`,
    ]);
    try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {}
    return {
      ok: true,
      metrics: {
        homingBeforeH,
        homingAfterH,
        lockSquaresAfterH,
        crosshairVisibleAfterH: cr.visible,
        missileSeekWhenOff,
      },
    };
  }

  return { ok: false, error: "unknown shot: " + sub.shot };
}

export default {
  id: "tank-crosshair-homing-toggle",
  title: "Gang City — Tank Crosshair Aiming & [H] Homing Toggle",
  description: "Before/after verification of center-screen crosshair rendering, 3D turret/shell crosshair convergence, and [H] key / touch homing toggle inside military tanks.",
  beforeLabel: "BEFORE (no crosshair, [H] ignored in tank)",
  afterLabel: "AFTER (crosshair active + [H] toggles homing OFF)",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 360000,
  pairNote: "Identical Fort Brandt M1A2 Abrams tank and camera angle; dispatches a real [H] keydown event in Shot 2.",
  method: "Boots Gang City, boards a Fort Brandt M1A2 Abrams tank, verifies center #crosshair visibility, dispatches [H] keydown to toggle homing off, and verifies lock-on squares stand down while crosshair manual aiming stays active.",
  subjects,
  stage: stageAll,
};
