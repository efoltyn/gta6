/* B-2 detached right-wing cube + Nuke storyboard / lifetime / multi-nuke
   before/after preset for `ba`.

   Tests and photographs:
     1-2) B-2 Spirit banking hard right & hard left in real flight (BEFORE: gray
          hatch box detaches and floats near the right wing; AFTER: rigidly
          locked to R.lean & flush/hidden in flight).
     3-6) Nuke storyboard beats (t=3.5s fireball, t=10s formation, t=28s mature
          cauliflower anvil, t=105s natural dissipation vs old 900s / 15-min cloud).
     7)   Three simultaneous nukes dropped via real B-2 CBZ.strategicBombDrop()
          across 3 different districts (BEFORE: ammo drains 3->0 yet nukefx
          singleton only renders 1 cloud; AFTER: all 3 drops detonate and render
          3 simultaneous mushroom clouds across the skyline). */

const subjects = [
  {
    id: "b2-bank-right",
    label: "B-2 Spirit — Hard Right Turn (Right Wing Check)",
    focus: "BEFORE: Crew hatch gray cube (parented to root gp instead of banking R.lean) disconnects out of the right wing and floats in mid-air when turning. AFTER: Locked to R.lean and hidden flush when shut — zero detached cube.",
  },
  {
    id: "b2-bank-left",
    label: "B-2 Spirit — Side-to-Side Left Turn (Right Wing Check)",
    focus: "BEFORE: Snapping from a right turn into a hard left turn swings the detached gray hatch cube wildly out of the right wing. AFTER: Clean seamless flying-wing silhouette through hard side-to-side turns.",
  },
  {
    id: "nuke-t3s-fireball",
    label: "Nuke Storyboard t=3.5s — Boiling Fireball & Base Surge",
    focus: "BEFORE: Smooth marble-like sphere inside muddy smoke with a hard vertical cylinder skirt. AFTER: Turbulent boiling plasma fireball with dark soot cracks, incandescent glow, and rolling ground surge.",
  },
  {
    id: "nuke-t10s-formation",
    label: "Nuke Storyboard t=10s — Mushroom Formation & Condensation Collar",
    focus: "BEFORE: Pale muddy blob with wide straight tube stem and thin cylinder wall. AFTER: Vigorous overhanging cauliflower torus with blazing ember core, pinched fibrous updraft stem, and white Wilson collar.",
  },
  {
    id: "nuke-t28s-mature",
    label: "Nuke Storyboard t=28s — Iconic Mature Mushroom Cloud",
    focus: "BEFORE: Muddy beige featureless column slowly climbing toward a 10.8 km smear. AFTER: Monumental ~2.2 km high-contrast sunlit ivory cauliflower cap with brooding charcoal under-bowl and crisp suction stem.",
  },
  {
    id: "nuke-t105s-dissipate",
    label: "Nuke Storyboard t=105s — Natural Dissipation (~115s life vs 900s)",
    focus: "BEFORE: Cloud lasts 900 s (15 full minutes!) and is still 100% solid (fade=1.00) at 105 s. AFTER: Stem breaks up from below and anvil dissipates cleanly (~115 s total lifetime, gone by 2 min).",
  },
  {
    id: "multi-nuke-3cities",
    label: "3 Simultaneous Nukes Dropped Across 3 Districts/Cities",
    focus: "BEFORE: All 3 B61s drop and leave ammo (3->0), yet nukefx singleton silently drops clouds #2 and #3 (only 1/3 cloud visible). AFTER: All 3 B61s detonate and render 3 simultaneous mushroom clouds across the skyline.",
  },
];

async function stageB2Nuke(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, err: "missing CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const tick = (dt) => {
    CBZ.hitstop = 0; CBZ.slowmo = 0;
    CBZ.stepSim(dt == null ? 1 / 60 : dt);
    if (CBZ.player) CBZ.player.hp = 100;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const ch of Array.from(document.body.children)) {
      if (ch === canvas || (canvas && ch.contains && ch.contains(canvas))) continue;
      if (ch.id === "__b2nOverlay") continue;
      ch.style.visibility = "hidden";
    }
    const nf = document.getElementById("nukeFlash");
    if (nf) nf.style.opacity = "0";
  };
  const setFlightFog = (eyeY) => {
    if (CBZ.scene && CBZ.scene.fog && CBZ.sightAirFar) {
      const af = CBZ.sightAirFar(Math.max(450, eyeY || 450));
      CBZ.scene.fog.far = af;
      CBZ.scene.fog.near = Math.round(af * 0.22);
    }
  };
  const syncSky = () => {
    if (typeof CBZ.skySync === "function") { try { CBZ.skySync(); } catch (_) {} }
  };

  let S = window.__b2NukeState;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return false;
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(13.0); } catch (_) {} }

    // Ensure the B-2 unit file is loaded and registered before freezing rAF
    if (CBZ.milModels && CBZ.milModels.load) {
      try { await CBZ.milModels.load(["b2_spirit"]); } catch (_) {}
    }
    window.requestAnimationFrame = function () { return 0; };
    await wait(500);

    if (CBZ.strategicEnsureB2) CBZ.strategicEnsureB2();
    let planes = [];
    for (let i = 0; i < 240; i++) {
      tick(1 / 60);
      if (CBZ.strategicEnsureB2) CBZ.strategicEnsureB2();
      planes = CBZ.cityOriginPlanes ? CBZ.cityOriginPlanes() : [];
      if (planes.some((p) => /b.?2|spirit/i.test(String(p.id) + " " + String(p.name)))) break;
    }
    const b2 = planes.find((p) => /b.?2|spirit/i.test(String(p.id) + " " + String(p.name))) || planes[0];
    if (!b2 || !b2.rec) return { ok: false, err: "B-2 not found" };

    // Spawn airborne in the B-2 over Gang City and retract landing gear cleanly
    const craft = CBZ.cityAirborneStart(b2.rec, { alt: 460, speed: 95, heading: 0 });
    if (!craft) return { ok: false, err: "cityAirborneStart failed" };
    craft.pos.set(0, 460, 1400);
    if (craft.group && craft.group.userData && craft.group.userData.setGear) {
      craft.group.userData.setGear(0);
    }
    for (let i = 0; i < 20; i++) {
      craft.pos.y = 460;
      tick(1 / 30);
    }

    const overlay = document.createElement("div");
    overlay.id = "__b2nOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-meta></div><div data-source></div>";
    document.body.appendChild(overlay);

    S = window.__b2NukeState = {
      craft, b2Rec: b2.rec, overlay,
      nukeStarted: false, nukeT: 0,
      gx: 0, gz: -220, gy: (CBZ.floorAt && CBZ.floorAt(0, -220)) || 0,
    };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const id = input.subject.id;
  const craft = S.craft;
  const cam = CBZ.camera;
  cam.aspect = input.width / input.height;
  let metrics = {};
  let metaLine = "";

  // Drive real side-to-side turn input (D then A) with gear up so the detached
  // hatch box under/beside the right wing is unmistakably exposed on BEFORE.
  function frameB2RightWing(rollSign, holdFrames) {
    const grp = craft.group;
    const ud = grp.userData || {};
    if (ud.setGear) ud.setGear(0);
    const key = rollSign > 0 ? "d" : "a";
    const code = rollSign > 0 ? "KeyD" : "KeyA";
    window.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true }));
    for (let i = 0; i < holdFrames; i++) {
      craft.pos.y = 460;
      tick(1 / 60);
    }
    window.dispatchEvent(new KeyboardEvent("keyup", { key, code, bubbles: true }));

    grp.updateMatrixWorld(true);
    const rig = ud.rig;
    const lean = rig && rig.state && rig.state.lean;
    const hatch = ud.b2Hatch;
    let hatchDetachedM = 0;
    let hatchVisible = !!(hatch && hatch.visible);
    if (hatch && lean) {
      const wpActual = hatch.getWorldPosition(new T.Vector3());
      const wpExpected = new T.Vector3(-5.2, hatch.position.y, 1.25).applyMatrix4(lean.matrixWorld);
      hatchDetachedM = +wpActual.distanceTo(wpExpected).toFixed(3);
    }
    // Frame from rear-starboard level with the wing so any box floating above
    // or below the right (-X) wing stands out cleanly against sky & ground.
    const center = grp.position.clone();
    const fwd = new T.Vector3(0, 0, 1).applyQuaternion(grp.quaternion);
    const right = new T.Vector3(-1, 0, 0).applyQuaternion(grp.quaternion);
    const up = new T.Vector3(0, 1, 0);
    const eye = center.clone().addScaledVector(fwd, -21).addScaledVector(right, 8.2).addScaledVector(up, 1.4);
    const look = center.clone().addScaledVector(right, 5.2).addScaledVector(up, 1.4);
    cam.fov = 48; cam.near = 0.5; cam.far = 16000;
    cam.position.copy(eye); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    setFlightFog(eye.y);
    syncSky();
    metrics = {
      hatchDetachedM: hatchVisible ? hatchDetachedM : 0,
      hatchVisible: hatchVisible ? 1 : 0,
      leanDeltaDeg: lean ? +Math.abs(lean.rotation.z * 180 / Math.PI).toFixed(1) : 0,
    };
    metaLine = `hatchVisible=${hatchVisible} · detached=${metrics.hatchDetachedM}m · leanDelta=${metrics.leanDeltaDeg}°`;
  }

  async function advanceNukeTo(targetT, dist, alt, aimY) {
    if (!S.nukeStarted) {
      S.nukeStarted = true;
      S.nukeT = 0;
      if (CBZ.cityNukeFxAbort) CBZ.cityNukeFxAbort();
      if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(13.0); } catch (_) {} }
      craft.pos.set(-2400, 700, 2400);
      craft.speed = 95;
      // Fire the exact nukefx spectacle over downtown Gang City (keeps skyline
      // intact for scale and avoids 7-minute headless building-collapse lag).
      if (CBZ.cityNukeFX) CBZ.cityNukeFX(S.gx, S.gy + 1.2, S.gz, { byPlayer: false });
      else if (CBZ.strategicNukeDetonate) CBZ.strategicNukeDetonate(S.gx, S.gz, { byPlayer: false });
    }
    let stepIdx = 0;
    while (S.nukeT < targetT - 1e-5) {
      const step = S.nukeT < 4 ? 1 / 30 : 0.08;
      const dt = Math.min(step, targetT - S.nukeT + 1e-5);
      // Park the B-2 well off to the side so it stays inside the map and never photobombs
      craft.pos.set(-2400, 700, 2400);
      craft.speed = 95;
      tick(dt);
      S.nukeT += dt;
      if (++stepIdx % 40 === 0) await wait(0);
    }
    const camX = S.gx, camZ = S.gz + dist;
    cam.fov = 55; cam.near = 2; cam.far = 35000;
    cam.position.set(camX, S.gy + alt, camZ);
    cam.lookAt(S.gx, S.gy + aimY, S.gz);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    setFlightFog(S.gy + alt);
    syncSky();
    // 1 micro-tick so nukefx updates uniforms with this exact camera position
    tick(1 / 240);
    cam.position.set(camX, S.gy + alt, camZ);
    cam.lookAt(S.gx, S.gy + aimY, S.gz);
    cam.updateMatrixWorld(true);
    setFlightFog(S.gy + alt);
    syncSky();
    const dbg = CBZ.nukeFxDebug ? CBZ.nukeFxDebug() : null;
    const lv = dbg && dbg.live;
    const audit = CBZ.nukeFxAudit ? CBZ.nukeFxAudit("nuke") : null;
    metrics = {
      cloudTop: lv ? lv.cloudTop : 0,
      capW: lv ? lv.capWNow : 0,
      stemW: lv ? lv.stemWNow : 0,
      fade: lv ? lv.fade : 0,
      dur: lv && lv.dur != null ? lv.dur : (audit && audit.beats ? audit.beats.end : 0),
    };
    metaLine = `t=${S.nukeT.toFixed(1)}s · top=${metrics.cloudTop}m · capW=${metrics.capW}m · stemW=${metrics.stemW}m · fade=${metrics.fade} · dur=${metrics.dur}s`;
  }

  if (id === "b2-bank-right") {
    frameB2RightWing(1, 55);
  } else if (id === "b2-bank-left") {
    frameB2RightWing(-1, 95);
  } else if (id === "nuke-t3s-fireball") {
    await advanceNukeTo(3.5, 1500, 340, 300);
  } else if (id === "nuke-t10s-formation") {
    await advanceNukeTo(10.0, 2400, 440, 620);
  } else if (id === "nuke-t28s-mature") {
    await advanceNukeTo(28.0, 3800, 560, 1150);
  } else if (id === "nuke-t105s-dissipate") {
    await advanceNukeTo(105.0, 4100, 560, 1200);
  } else if (id === "multi-nuke-3cities") {
    // Clean slate, then drop 3 real B61s from the B-2 across 3 distinct cities/districts!
    if (CBZ.cityNukeFxAbort) CBZ.cityNukeFxAbort();
    if (CBZ.setTimeOfDay) { try { CBZ.setTimeOfDay(13.0); } catch (_) {} }
    craft.nukeAmmo = 3; craft.maxNukeAmmo = 3; craft._dropCD = 0;
    if (CBZ.strategicPayloadSelect) CBZ.strategicPayloadSelect("nuke");
    const dropSites = [
      { x: -1900, z: -1950 }, // Northwest Coast / Bay
      { x: 0,     z: -2150 }, // North Bay behind Gang City Skyline
      { x: 1900,  z: -1950 }, // Northeast Coast / Mercy Foothills
    ];
    let dropsAccepted = 0;
    for (let k = 0; k < 3; k++) {
      const fy = (CBZ.floorAt && CBZ.floorAt(dropSites[k].x, dropSites[k].z)) || 0;
      // Reset heading/pitch/speed so each B61 falls cleanly onto its own outer district
      // (~2.3 s fall from 26 m AGL, never drifting into downtown skyscraper clusters).
      craft.heading = 0; craft.pitch = 0; craft.roll = 0;
      craft.pos.set(dropSites[k].x, fy + 26, dropSites[k].z);
      craft.speed = 25; craft._dropCD = 0;
      const ok = CBZ.strategicBombDrop ? !!CBZ.strategicBombDrop() : false;
      if (ok) dropsAccepted++;
      // Wait 27.5 s between drops (> 2.3 s fall + 24 s strategic.js nk.hold) so
      // BEFORE drains ammo 3->2->1->0 just like flying between 3 cities in-game.
      const waitS = k < 2 ? 27.5 : 10;
      const dt = 0.10;
      const nSteps = Math.round(waitS / dt);
      for (let s = 0; s < nSteps; s++) {
        craft.pos.set(0, 760, 3400);
        craft.speed = 95;
        tick(dt);
        if (s % 40 === 39) await wait(0);
      }
    }
    const camPos = new T.Vector3(0, 780, 2500);
    cam.fov = 60; cam.near = 2; cam.far = 35000;
    cam.position.copy(camPos);
    cam.lookAt(0, 820, -2000);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    setFlightFog(camPos.y);
    syncSky();
    tick(1 / 240);
    cam.position.copy(camPos);
    cam.lookAt(0, 820, -2000);
    cam.updateMatrixWorld(true);
    setFlightFog(camPos.y);
    syncSky();
    const dbg = CBZ.nukeFxDebug ? CBZ.nukeFxDebug() : null;
    const activeClouds = dbg ? (dbg.activeCount != null ? dbg.activeCount : (dbg.live ? 1 : 0)) : 0;
    const ammoLeft = craft.nukeAmmo | 0;
    metrics = {
      dropsAccepted,
      ammoLeft,
      activeClouds,
    };
    metaLine = `B61 drops=${dropsAccepted}/3 · ammoLeft=${ammoLeft} · visibleMushroomClouds=${activeClouds}/3`;
  }

  hideHud();
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, cam);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:6px 10px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = input.subject.label;
  q("name").style.cssText = "position:absolute;top:52px;left:22px;font-size:24px;font-weight:800;letter-spacing:-.02em";
  q("focus").textContent = input.subject.focus;
  q("focus").style.cssText = "position:absolute;top:84px;left:24px;color:#d6e2ec;font-size:12.5px;font-weight:550;max-width:740px";
  q("meta").textContent = metaLine;
  q("meta").style.cssText = "position:absolute;bottom:18px;right:22px;padding:5px 10px;border-radius:6px;background:rgba(12,16,22,0.72);color:#f7d97e;font:12px ui-monospace,SFMono-Regular,Menlo,monospace";
  q("source").textContent = new URL(input.sourceUrl).host + new URL(input.sourceUrl).pathname;
  q("source").style.cssText = "position:absolute;bottom:18px;left:22px;color:#9cb0bf;font:11px ui-monospace,SFMono-Regular,Menlo,monospace";

  return { ok: true, metrics };
}

export default {
  id: "b2-nuke-fix",
  title: "B-2 Right-Wing Cube Fix + Nuke Storyboard, Lifetime & Multi-Nuke Overhaul",
  description: "Verifies the detached gray hatch cube near the B-2 right wing during side-to-side banking is gone, the nuclear mushroom cloud looks crisp and realistic with a ~2-minute lifecycle, and all 3 B-2 nuclear drops detonate simultaneously across different cities.",
  beforeLabel: "BEFORE · ORIGIN/MAIN",
  afterLabel: "AFTER · LOCAL",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  subjects,
  stage: stageB2Nuke,
};
