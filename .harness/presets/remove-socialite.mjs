const subjects = [
  { id: "wealthy-spouse-couple", label: "1. Wealthy Couple & Spouse Name/Title (Before: '(Socialite)' vs After: Clean Name + Kept Logic)", shot: "wealthy-spouse-couple" },
  { id: "affluent-whales-lineup", label: "2. Upscale Street Whales & Company Owners (Gowns/Suits, Jewelry, Drip, Real Roles)", shot: "affluent-whales-lineup" },
  { id: "dossier-and-city-audit", label: "3. Aim Dossier & Live City Census (Zero Socialite Labels, Wealth/Family Systems Intact)", shot: "dossier-and-city-audit" },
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
      if (el.id === "cityAimDossier" || el.id === "cityAimTag" || el.id === "baSocialiteHud") return;
      if (el.closest && (el.closest("#cityAimDossier") || el.closest("#cityAimTag") || el.closest("#baSocialiteHud"))) return;
      if (el.children.length === 0 && /click to capture the mouse/i.test(el.textContent || "")) {
        let box = el;
        while (box.parentElement && box.parentElement !== document.body && box.parentElement.textContent.trim() === el.textContent.trim()) box = box.parentElement;
        box.style.display = "none";
      }
    });
  };

  function ensureOverlay() {
    let el = document.getElementById("baSocialiteHud");
    if (!el) {
      el = document.createElement("div");
      el.id = "baSocialiteHud";
      el.style.cssText =
        "position:fixed;left:16px;bottom:16px;z-index:95;pointer-events:none;" +
        "background:rgba(10,14,20,0.88);border:1px solid rgba(231,189,85,0.55);border-radius:10px;" +
        "padding:10px 14px;color:#f3f6fb;font:600 12px/1.45 Inter,system-ui,Arial,sans-serif;" +
        "max-width:560px;box-shadow:0 8px 28px rgba(0,0,0,0.5);";
      document.body.appendChild(el);
    }
    return el;
  }

  function ensureLabelsLayer() {
    let el = document.getElementById("baPedTags");
    if (!el) {
      el = document.createElement("div");
      el.id = "baPedTags";
      el.style.cssText = "position:fixed;inset:0;z-index:92;pointer-events:none;overflow:hidden;";
      document.body.appendChild(el);
    }
    el.innerHTML = "";
    return el;
  }

  function projectHead(p, cam) {
    const pos = p && (p.pos || (p.group && p.group.position));
    if (!pos || !cam) return null;
    const v = new THREE.Vector3(pos.x, (pos.y || 0) + 2.02, pos.z);
    v.project(cam);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  function drawPedTag(layer, p, cam, subtitle) {
    const pt = projectHead(p, cam);
    if (!pt) return;
    const title = CBZ.cityTitle ? CBZ.cityTitle(p) : (p.job || p.archetype || "");
    const isBad = /socialite/i.test(String(p.name || "")) || /socialite/i.test(String(title || "")) || /socialite/i.test(String(p.archetype || ""));
    const box = document.createElement("div");
    box.style.cssText =
      "position:absolute;transform:translate(-50%,-100%);white-space:nowrap;text-align:center;" +
      "padding:5px 10px;border-radius:8px;font:700 12px/1.25 Inter,system-ui,Arial,sans-serif;" +
      "background:" + (isBad ? "rgba(130,24,24,0.92)" : "rgba(12,18,28,0.88)") + ";" +
      "border:1px solid " + (isBad ? "#ff7a70" : "rgba(231,189,85,0.65)") + ";" +
      "color:#f7f9fc;box-shadow:0 4px 14px rgba(0,0,0,0.45);";
    box.style.left = pt.x + "px";
    box.style.top = (pt.y - 6) + "px";
    const drip = CBZ.cityPedDrip ? CBZ.cityPedDrip(p) : 0;
    const vals = (p.valuables && p.valuables.length) ? p.valuables.slice(0, 2).join(", ") : "none";
    box.innerHTML =
      '<div style="font-size:13px;color:' + (isBad ? "#ffd1cc" : "#ffe08a") + '">' + (p.name || "Unknown") + "</div>" +
      '<div style="font-size:11px;color:#dce6f4">Role: ' + title + " · Drip " + drip + " · $" + (p.cash | 0) + "</div>" +
      '<div style="font-size:10px;color:#aebbc7">' + (subtitle || ("Ice: " + vals)) + "</div>";
    layer.appendChild(box);
  }

  let S = window.__socPreset;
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
    await wait(80);
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30);

    const peds = (CBZ.cityPeds || []).filter((p) => p && !p.dead && !p._crowd);
    const isSocArch = (p) => String(p.archetype || "").toLowerCase() === "socialite";
    const isSocName = (p) => /\(socialite\)/i.test(String(p.name || ""));
    const titleOf = (p) => (CBZ.cityTitle ? String(CBZ.cityTitle(p) || "") : "");
    const isSocTitle = (p) => /^socialite$/i.test(titleOf(p));

    // Live census of the real booted city (before we stage anyone)
    const liveSocialiteNames = peds.filter(isSocName);
    const liveSocialiteArch = peds.filter(isSocArch);
    const liveSocialiteTitles = peds.filter(isSocTitle);
    const liveAffluent = peds.filter((p) => !!(p.affluent || isSocArch(p)));
    const liveWealthySpouses = peds.filter((p) => p.isFamily && p.partner && !p.protectGang && (p.wealth || 0) >= 0.88);
    const liveCompanies = (CBZ.cityCompanies && CBZ.cityCompanies.list) ? CBZ.cityCompanies.list() : [];
    const owners = liveCompanies.map((c) => c && c.owner).filter(Boolean);
    const ownersMale = owners.filter((o) => o.gender === "m").length;
    const ownersFemale = owners.filter((o) => o.gender === "f").length;
    const wealthyCouplesHighDrip = liveWealthySpouses.filter((p) => (CBZ.cityPedDrip ? CBZ.cityPedDrip(p) : 0) >= 30).length;
    const wealthyWithIce = liveAffluent.filter((p) => p.valuables && p.valuables.length > 0).length;

    const census = {
      totalPeds: peds.length,
      socialiteNames: liveSocialiteNames.length,
      socialiteArchetypes: liveSocialiteArch.length,
      socialiteTitles: liveSocialiteTitles.length,
      affluentOrSocialiteCount: liveAffluent.length,
      affluentWithValuables: wealthyWithIce,
      wealthySpouses: liveWealthySpouses.length,
      wealthySpousesClubDrip: wealthyCouplesHighDrip,
      companyOwners: owners.length,
      companyOwnersMale: ownersMale,
      companyOwnersFemale: ownersFemale,
      sampleSpouseNames: liveWealthySpouses.slice(0, 4).map((p) => p.name),
      sampleWhaleTitles: liveAffluent.slice(0, 5).map((p) => (p.name || "?") + " [" + titleOf(p) + "]"),
    };

    const A = CBZ.city.arena;
    const spot = { x: 0, z: 0 };
    if (A && A.roads && A.roads.length) {
      const r0 = A.roads[0];
      if (r0 && Number.isFinite(r0.x) && Number.isFinite(r0.z)) { spot.x = r0.x; spot.z = r0.z; }
    }

    // Pick REAL spawned wealthy couple from the city (prefer one whose spouse was woven by weaveFamilies)
    let spouse = liveSocialiteNames[0] || liveWealthySpouses.find((p) => p.partner && (p.affluent || isSocArch(p) || (p.partner && (p.partner.affluent || isSocArch(p.partner))))) || liveWealthySpouses[0] || null;
    let head = spouse && spouse.partner ? spouse.partner : null;
    // Fallback if seed happened to have boss/tycoon couples first
    if (!spouse || !head) {
      spouse = peds.find((p) => p.isFamily && p.partner) || liveAffluent[0] || peds[0];
      head = (spouse && spouse.partner) || liveAffluent[1] || peds[1];
    }

    // Pick REAL affluent/socialite street whales + company owners for lineup
    const whales = [];
    for (const p of liveAffluent) {
      if (p !== head && p !== spouse && !p.isCompanyOwner && whales.length < 3) whales.push(p);
    }
    const coOwner1 = owners.find((o) => o && o !== head && o !== spouse && whales.indexOf(o) < 0) || null;
    const coOwner2 = owners.find((o) => o && o !== head && o !== spouse && o !== coOwner1 && whales.indexOf(o) < 0) || null;
    const lineup = [];
    if (whales[0]) lineup.push({ ped: whales[0], note: "Street Whale" });
    if (whales[1]) lineup.push({ ped: whales[1], note: "Street Whale" });
    if (coOwner1) lineup.push({ ped: coOwner1, note: "Company Owner (" + (coOwner1.gender === "f" ? "F" : "M") + ")" });
    if (coOwner2) lineup.push({ ped: coOwner2, note: "Company Owner (" + (coOwner2.gender === "f" ? "F" : "M") + ")" });
    while (lineup.length < 4 && whales.length > lineup.length) {
      lineup.push({ ped: whales[lineup.length], note: "Street Whale" });
    }

    function place(p, x, z, yaw) {
      if (!p) return;
      p._spawnHidden = false; p.controlled = true; p.rage = null; p.state = "idle"; p.speed = 0; p.path = null;
      p.pos.set(x, 0, z);
      if (p.group) { p.group.visible = true; p.group.position.set(x, 0, z); p.group.rotation.y = yaw; }
      if (A && A.root && p.group && !p.group.parent) A.root.add(p.group);
    }

    // Stage Shot 1 couple at z = 0
    place(head, spot.x - 0.62, spot.z, 0.18);
    place(spouse, spot.x + 0.62, spot.z, -0.18);

    // Stage Shot 2 lineup at z = -12
    const xs = [-1.65, -0.55, 0.55, 1.65];
    for (let i = 0; i < lineup.length; i++) {
      place(lineup[i].ped, spot.x + xs[i], spot.z - 12, 0);
    }

    S = window.__socPreset = { spot, head, spouse, lineup, census };
  }

  hideChrome();
  const shot = input.subject.shot;
  const cam = CBZ.camera;
  const s = S.spot;
  CBZ.CONFIG.PED_INSTANCED = false;
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;

  const dossierEl = document.getElementById("cityAimDossier");
  const tagLayer = ensureLabelsLayer();
  const hud = ensureOverlay();

  if (shot === "wealthy-spouse-couple") {
    if (dossierEl) dossierEl.style.display = "none";
    const pos = [s.x, 1.38, s.z + 3.45];
    const look = [s.x, 1.18, s.z];
    for (let i = 0; i < 8; i++) {
      cam.position.set(pos[0], pos[1], pos[2]);
      cam.lookAt(look[0], look[1], look[2]);
      cam.updateMatrixWorld(true);
      CBZ.stepSim(1 / 30);
    }
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    cam.position.set(pos[0], pos[1], pos[2]);
    cam.lookAt(look[0], look[1], look[2]);
    cam.updateMatrixWorld(true);
    if (typeof CBZ.skySync === "function") CBZ.skySync();
    CBZ.renderer.render(CBZ.scene, cam);
    hideChrome();

    drawPedTag(tagLayer, S.head, cam, "Wealthy Head · Gender: " + (S.head && S.head.gender || "?"));
    drawPedTag(tagLayer, S.spouse, cam, "Woven Spouse · Gender: " + (S.spouse && S.spouse.gender || "?") + " · Same Surname");
    hud.innerHTML =
      '<div style="color:#ffe08a;font-size:13px;margin-bottom:3px">Wealthy Couple (social.js weaveFamilies)</div>' +
      "Head: <b>" + (S.head && S.head.name) + "</b> · Spouse: <b>" + (S.spouse && S.spouse.name) + "</b><br>" +
      "Partner linked: <b>" + (S.spouse && S.spouse.partner === S.head ? "YES" : "NO") + "</b> · " +
      "Valuables: <b>" + ((S.spouse && S.spouse.valuables && S.spouse.valuables.join(", ")) || "none") + "</b>";
    return { ok: true, shot, metrics: { headName: S.head && S.head.name, spouseName: S.spouse && S.spouse.name, spouseTitle: CBZ.cityTitle && CBZ.cityTitle(S.spouse), spouseDrip: CBZ.cityPedDrip && CBZ.cityPedDrip(S.spouse) } };
  }

  if (shot === "affluent-whales-lineup") {
    if (dossierEl) dossierEl.style.display = "none";
    const pos = [s.x, 1.45, s.z - 12 + 4.8];
    const look = [s.x, 1.15, s.z - 12];
    for (let i = 0; i < 8; i++) {
      cam.position.set(pos[0], pos[1], pos[2]);
      cam.lookAt(look[0], look[1], look[2]);
      cam.updateMatrixWorld(true);
      CBZ.stepSim(1 / 30);
    }
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    cam.position.set(pos[0], pos[1], pos[2]);
    cam.lookAt(look[0], look[1], look[2]);
    cam.updateMatrixWorld(true);
    if (typeof CBZ.skySync === "function") CBZ.skySync();
    CBZ.renderer.render(CBZ.scene, cam);
    hideChrome();

    for (const item of S.lineup) {
      drawPedTag(tagLayer, item.ped, cam, item.note + " · " + ((item.ped.valuables && item.ped.valuables.slice(0, 2).join(", ")) || "suit/gown"));
    }
    hud.innerHTML =
      '<div style="color:#ffe08a;font-size:13px;margin-bottom:3px">Affluent Street Whales & Company Owners</div>' +
      "Company owners gender split: <b>" + S.census.companyOwnersMale + "M / " + S.census.companyOwnersFemale + "F</b> (total " + S.census.companyOwners + ")<br>" +
      "Upscale attire, luxury jewelry loot, and club velvet-rope drip preserved without any Socialite label.";
    return { ok: true, shot, metrics: { companyOwnersMale: S.census.companyOwnersMale, companyOwnersFemale: S.census.companyOwnersFemale, lineupRoles: S.lineup.map((x) => CBZ.cityTitle && CBZ.cityTitle(x.ped)) } };
  }

  // Shot 3: Full dossier on the spouse + live citywide census
  const pos = [s.x + 0.55, 1.38, s.z + 2.85];
  const look = [s.x + 0.3, 1.12, s.z];
  for (let i = 0; i < 8; i++) {
    cam.position.set(pos[0], pos[1], pos[2]);
    cam.lookAt(look[0], look[1], look[2]);
    cam.updateMatrixWorld(true);
    CBZ.stepSim(1 / 30);
  }
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.lookAt(look[0], look[1], look[2]);
  cam.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  CBZ.renderer.render(CBZ.scene, cam);
  hideChrome();

  if (CBZ.cityActorDossier && S.spouse) {
    let card = document.getElementById("cityAimDossier");
    if (!card) {
      const style = document.createElement("style");
      style.textContent =
        "#cityAimDossier{position:fixed;right:18px;top:50%;transform:translateY(-48%);width:320px;z-index:96;pointer-events:none;color:#f4f7fa;background:linear-gradient(145deg,rgba(12,17,23,.96),rgba(24,31,39,.92));border:1px solid rgba(183,207,225,.42);border-left:4px solid #e7bd55;border-radius:8px;box-shadow:0 12px 34px rgba(0,0,0,.48);font-family:Inter,Arial,sans-serif}" +
        "#cityAimDossier .aimDHead{padding:10px 12px 8px;border-bottom:1px solid rgba(255,255,255,.13)}#cityAimDossier h3{font-size:16px;margin:0 0 3px}#cityAimDossier .aimDSub{font-size:10px;color:#aebbc7;text-transform:uppercase}" +
        "#cityAimDossier .aimDBody{padding:6px 11px 10px}#cityAimDossier .aimDSec{padding-top:7px}#cityAimDossier h4{margin:0 0 3px;font-size:9px;letter-spacing:.15em;color:#e7bd55;text-transform:uppercase}" +
        "#cityAimDossier .aimDRow{display:flex;gap:9px;justify-content:space-between;padding:2px 0;font-size:11px;border-bottom:1px solid rgba(255,255,255,.04)}#cityAimDossier .aimDRow span{color:#93a0ac}#cityAimDossier .aimDRow b{font-weight:600;text-align:right}";
      document.head.appendChild(style);
      card = document.createElement("aside");
      card.id = "cityAimDossier";
      document.body.appendChild(card);
    }
    card.innerHTML = CBZ.cityActorDossier(S.spouse, 2.8);
    card.style.display = "block";
  }

  const c = S.census;
  const anySoc = c.socialiteNames + c.socialiteArchetypes + c.socialiteTitles;
  hud.innerHTML =
    '<div style="color:' + (anySoc > 0 ? "#ff8a80" : "#8fe0a2") + ';font-size:13px;margin-bottom:4px">Live Gang City Census (' + c.totalPeds + " NPCs)</div>" +
    '<div>"(Socialite)" names: <b>' + c.socialiteNames + '</b> · archetype==="socialite": <b>' + c.socialiteArchetypes + '</b> · "Socialite" titles: <b>' + c.socialiteTitles + "</b></div>" +
    "<div>Affluent whales preserved: <b>" + c.affluentOrSocialiteCount + "</b> (" + c.affluentWithValuables + " with luxury jewelry/loot)</div>" +
    "<div>Wealthy woven spouses: <b>" + c.wealthySpouses + "</b> (" + c.wealthySpousesClubDrip + " clear club velvet-rope drip ≥30)</div>" +
    '<div style="color:#aebbc7;font-size:11px;margin-top:2px">Sample spouses: ' + (c.sampleSpouseNames.join(" · ") || "none") + "</div>";

  return { ok: true, shot, metrics: c };
}

export default {
  id: "remove-socialite",
  title: "Remove (Socialite) Label While Preserving Affluent Logic",
  defaultBefore: "origin/main",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageAll,
};
