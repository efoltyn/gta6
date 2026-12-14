const subjects = [
  { id: "close-protection-wrist-hip", label: "1. Bodyguard / Security Suit Wrist & Hip Close-up", shot: "close-protection-wrist-hip" },
  { id: "security-duty-hips", label: "2. Security Uniform Duty Belt & Wrist Close-up", shot: "security-duty-hips" },
  { id: "guard-bling-wrist", label: "3. Bodyguard With Valuables vs Bare-Armed Civilian", shot: "guard-bling-wrist" },
  { id: "wasted-security-label", label: "4. WASTED Screen & Killfeed Attribution", shot: "wasted-security-label" },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, err: "missing CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideChrome = () => {
    document.querySelectorAll("#hud, #cityHud, #cityMinimap, #minimap, #lockHint, #pointerHint, #lockOverlay").forEach((el) => { el.style.display = "none"; });
    document.querySelectorAll("div, span, p, button").forEach((el) => {
      if (el.id === "cityWasted" || (el.closest && el.closest("#cityWasted"))) return;
      if (el.children.length === 0 && /click to capture the mouse/i.test(el.textContent || "")) {
        let box = el;
        while (box.parentElement && box.parentElement !== document.body && box.parentElement.textContent.trim() === el.textContent.trim()) box = box.parentElement;
        box.style.display = "none";
      }
    });
  };

  let S = window.__secPreset;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      const bl = document.getElementById("bootload");
      const blGone = !bl || getComputedStyle(bl).display === "none" || parseFloat(getComputedStyle(bl).opacity || "1") < 0.05;
      if (blGone && CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return false;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    const bl2 = document.getElementById("bootload");
    if (bl2) bl2.style.display = "none";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    await wait(80); // drain any already-queued rAF tick so shot 1 stays locked to our camera
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);

    for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30);

    const A = CBZ.city.arena;
    // Fixed deterministic road spot (same coordinates & background in before and after)
    const spot = { x: 0, z: 0 };
    if (A && A.roads && A.roads.length) {
      const r0 = A.roads[0];
      if (r0 && Number.isFinite(r0.x) && Number.isFinite(r0.z)) { spot.x = r0.x; spot.z = r0.z; }
    }
    let seed = 4242;
    const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

    function mk(dx, dz, yaw, opts) {
      const p = CBZ.cityMakePed(spot.x + dx, spot.z + dz, rng, Object.assign({ allowVisibleSpawn: true, controlled: true, face: yaw }, opts));
      if (!p) return null;
      p._spawnHidden = false; p.controlled = true; p.rage = null; p.state = "stand";
      if (opts.nameKnown === false) p.nameKnown = false;
      if (A && A.root && p.group && !p.group.parent) A.root.add(p.group);
      if (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0) CBZ.cityPeds.push(p);
      if (!opts.skipRedress && CBZ.cityRedressPed) CBZ.cityRedressPed(p);
      p.pos.set(spot.x + dx, 0, spot.z + dz);
      p.group.position.set(spot.x + dx, 0, spot.z + dz);
      p.group.rotation.y = yaw;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
      return p;
    }

    // Row 1 (z = 0): Bodyguard / close-protection / secret service suits angled showing left wrist & hip
    const d1 = mk(-0.62, 0, -Math.PI * 0.45, { kind: "security", archetype: "security", job: "close protection", gender: "m", armed: false, nameKnown: false });
    const d2 = mk(0.0, 0, -Math.PI * 0.45, { kind: "security", archetype: "security", job: "bodyguard", gender: "f", armed: false, nameKnown: false });
    const d3 = mk(0.62, 0, -Math.PI * 0.45, { kind: "security", archetype: "security", job: "secret service", gender: "m", armed: false, nameKnown: false });

    // Row 2 (z = -10): Security uniform duty belts (left side, back, right side)
    const u1 = mk(-0.85, -10, -Math.PI * 0.55, { kind: "security", archetype: "security", job: "private security", gender: "m", armed: false, nameKnown: false });
    const u2 = mk(0.0, -10, Math.PI, { kind: "security", archetype: "security", job: "private security", gender: "m", armed: false, nameKnown: false });
    const u3 = mk(0.85, -10, Math.PI * 0.55, { kind: "security", archetype: "security", job: "uniformed division officer", gender: "m", armed: false, nameKnown: false });

    // Row 3 (z = -20): Close protection guards with rich valuables vs bare-armed civilian with watch
    const b1 = mk(-0.75, -20, -Math.PI * 0.45, { kind: "security", archetype: "security", job: "close protection", gender: "m", armed: false, valuables: ["Rolex", "Tennis Bracelet"] });
    const b2 = mk(0.0, -20, Math.PI * 0.45, { kind: "security", archetype: "security", job: "close protection", gender: "m", armed: false, valuables: ["Tennis Bracelet", "Omega"] });
    const b3 = mk(0.75, -20, -Math.PI * 0.45, { kind: "civilian", archetype: "civilian", gender: "m", shortSleeve: true, skipRedress: true, armed: false });
    if (b3 && CBZ.wristwatch) CBZ.wristwatch.wear(b3.char, "steel");

    S = window.__secPreset = { spot, d1, d2, d3, u1, u2, u3, b1, b2, b3 };
  }

  hideChrome();
  const shot = input.subject.shot;
  const cam = CBZ.camera;
  const s = S.spot;
  CBZ.CONFIG.PED_INSTANCED = false;

  if (shot === "wasted-security-label") {
    if (CBZ.cityDeathReset) CBZ.cityDeathReset();
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = true;
    const g = S.d1;
    g.nameKnown = false;
    const labelBy = CBZ.cityActorLabel ? CBZ.cityActorLabel(g, "by") : null;
    const labelFeed = CBZ.cityActorLabel ? CBZ.cityActorLabel(g, "feed") : null;
    const labelTitle = CBZ.cityActorLabel ? CBZ.cityActorLabel(g, "title") : null;
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(s.x, 0, s.z + 2.2);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    }
    if (CBZ.cityKillPlayer) {
      CBZ.cityKillPlayer("shot", { fromX: g.pos.x, fromZ: g.pos.z, dmg: 120, attacker: g });
    }
    // Step ~4.5s (135 frames at 30Hz, accounting for 0.5x death slow-mo) so #cityWasted reveals naturally
    for (let i = 0; i < 135; i++) CBZ.stepSim(1 / 30);
    hideChrome();
    const ov = document.getElementById("cityWasted");
    if (ov) {
      ov.style.display = "flex";
      Array.from(ov.children).forEach((el) => {
        el.style.transition = "none";
        el.style.opacity = "1";
        el.style.transform = "scale(1)";
      });
    }
    cam.position.set(s.x, 1.45, s.z + 4.4);
    cam.lookAt(s.x, 0.9, s.z + 0.8);
    cam.updateMatrixWorld(true);
    if (typeof CBZ.skySync === "function") CBZ.skySync();
    CBZ.renderer.render(CBZ.scene, cam);
    const subText = ov && ov.children[1] ? ov.children[1].textContent : "";
    return { ok: true, shot, metrics: { labelBy, labelFeed, labelTitle, wastedSubtitle: subText } };
  }

  if (CBZ.cityDeathReset) CBZ.cityDeathReset();
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;

  const SHOTS = {
    "close-protection-wrist-hip": { pos: [s.x, 0.95, s.z + 1.28],      look: [s.x, 0.89, s.z] },
    "security-duty-hips":         { pos: [s.x, 1.00, s.z - 10 + 1.85], look: [s.x, 0.92, s.z - 10] },
    "guard-bling-wrist":          { pos: [s.x, 0.96, s.z - 20 + 1.55], look: [s.x, 0.90, s.z - 20] },
  };
  const sh = SHOTS[shot];
  if (CBZ.player && CBZ.player.pos) {
    CBZ.player.pos.set(sh.pos[0], 0, sh.pos[2] + 6.0);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
  }
  for (let i = 0; i < 20; i++) {
    cam.position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
    cam.lookAt(sh.look[0], sh.look[1], sh.look[2]);
    cam.updateMatrixWorld(true);
    CBZ.stepSim(1 / 30);
  }
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  cam.position.set(sh.pos[0], sh.pos[1], sh.pos[2]);
  cam.lookAt(sh.look[0], sh.look[1], sh.look[2]);
  cam.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  CBZ.renderer.render(CBZ.scene, cam);
  hideChrome();

  const countWatches = (list) => list.filter((p) => p && p.char && p.char._ww && p.char._ww.inst).length;
  const countBracelets = (list) => list.filter((p) => p && p._bling && p._bling.meshes.some((m) => m.name === "jewel-bracelet")).length;
  const metrics = {
    detailWatchesMounted: countWatches([S.d1, S.d2, S.d3]),
    securityWatchesMounted: countWatches([S.u1, S.u2, S.u3]),
    guardBlingWatches: countWatches([S.b1, S.b2]),
    guardBlingBracelets: countBracelets([S.b1, S.b2]),
    bareCivilianWatchMounted: countWatches([S.b3]),
  };
  return { ok: true, shot, metrics };
}

export default {
  id: "security-bracelet-and-label",
  title: "Security Naming & Wrist/Hip Cleanup",
  defaultBefore: "origin/main",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageAll,
};
