/* KO SECURITY LOOT & STRIP FIX — before/after verification preset for Gang City.
   Tests and photographs all 3 KO security scenarios side-by-side:
   1. Knocked-out _iOnly Security (Secret Service) with _phys.down / vitals KO (t.ko === 0) —
      BEFORE shows ONLY [I] Threaten (no Loot / Strip / Pick up);
      AFTER shows [I] Loot, [J] Strip, [HOLD E] Pick up and ZERO Threaten.
   2. Knocked-out armored private Security Guard while holding a drawn gun —
      BEFORE src-gunpoint hijacks & blanks the entire card;
      AFTER shows [I] Loot, [J] Unstrap, [K] Strip, [HOLD E] Pick up and ZERO Threaten.
   3. Knocked-out Mansion Gate Security (Uniformed Division, _iOnly + _protUnit:'mansion') —
      BEFORE shows Threaten + Bribe (no Loot / Strip), so Loot & Strip never execute;
      AFTER shows [I] Loot, [J] Strip (no Threaten / Bribe), loots cash & drops SMG, and strips into Police Uniform. */

const subjects = [
  {
    id: "ko-secret-service",
    label: "1. KO'd Secret Service Security (_iOnly)",
    focus: "Secret Service security guard (_iOnly) knocked down/out on the pavement (t.ko=0 while downed). BEFORE: _iOnly blocks ped-ko-loot & ped-ko-strip and threatenable only checked t.ko > 0, leaving ONLY [I] Threaten. AFTER: shows [I] Loot, [J] Strip, [HOLD E] Pick up and zero Threaten.",
    shot: "ko-secret-service",
  },
  {
    id: "ko-security-gun-drawn",
    label: "2. KO'd Armored Security With Gun Drawn",
    focus: "Armored private security guard (staffPost + vest) knocked out while player holds a drawn pistol. BEFORE: src-gunpoint hijacks the KO'd body with wheel-only Execute and blanks the entire card. AFTER: card shows [I] Loot, [J] Unstrap, [K] Strip, [HOLD E] Pick up.",
    shot: "ko-security-gun-drawn",
  },
  {
    id: "ko-gate-security-action",
    label: "3. KO'd Mansion Gate Security — Loot & Strip Executed",
    focus: "Uniformed Division gate security (_iOnly + _protUnit:'mansion') knocked down/out, then Loot & Strip invoked through the live card. BEFORE: card shows Threaten + Bribe (no Loot/Strip), so neither runs. AFTER: card offers Loot + Strip (no Threaten/Bribe), loots cash + disarms SMG, and strips into Police Uniform.",
    shot: "ko-gate-security-action",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__koSecSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(60);
    for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30);
    await wait(150);

    const A = CBZ.city.arena;
    let spot = { x: 0, z: 0, yaw: 0 };
    for (let t = 0; t < 80; t++) {
      const rp = A.randomRoadPoint ? A.randomRoadPoint() : { x: 0, z: 0, heading: 0 };
      if (!rp || !isFinite(rp.x) || !isFinite(rp.z)) continue;
      let ok = true;
      if (CBZ.clearLineOfFire) {
        if (!CBZ.clearLineOfFire(rp.x, 1.4, rp.z, rp.x, 1.4, rp.z - 14)) ok = false;
      }
      if (ok) { spot = { x: rp.x, z: rp.z, yaw: 0 }; break; }
    }

    const overlay = document.createElement("div");
    overlay.id = "__koSecOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__koSecSeq = { overlay, created: [], spot };
  }

  const g = CBZ.game;
  const P = CBZ.player;
  const A = CBZ.city.arena;
  const { x: bx, z: bz, yaw: byaw } = S.spot;
  const fx = -Math.sin(byaw), fz = -Math.cos(byaw);
  const rx = Math.cos(byaw), rz = -Math.sin(byaw);
  const ptAt = (fwd, right) => ({ x: bx + fx * fwd + rx * (right || 0), z: bz + fz * fwd + rz * (right || 0) });

  function resetState() {
    g.wanted = 0;
    g.cityHeat = 0;
    g.cityOutfitChanging = 0;
    CBZ.cityMenuOpen = false;
    if (P) { P.dead = false; P.hp = P.maxHp || 100; P.driving = false; P._aircraft = null; }
    // Ensure cash is sufficient for gate-bribe check and clear bindings so card stays clean
    g.cash = 50000;
    if (g.cityInv) { delete g.cityInv.Handcuffs; delete g.cityInv["Zip Ties"]; delete g.cityInv["Duct Tape"]; }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    for (const o of S.created) {
      if (!o) continue;
      o.dead = true;
      o.rage = null;
      o.curTarget = null;
      o.controlled = false;
      o.restraint = null;
      if (o.pos) o.pos.set(-9000, -50, -9000);
      if (o.group) o.group.visible = false;
    }
    S.created.length = 0;
  }

  function clearNearbyNPCs(cx, cz, radius) {
    const r2 = radius * radius;
    const lists = [CBZ.cityPeds || [], CBZ.cityCops || []];
    for (const list of lists) {
      for (const p of list) {
        if (!p || p.dead || !p.pos || S.created.indexOf(p) >= 0) continue;
        const dx = p.pos.x - cx, dz = p.pos.z - cz;
        if (dx * dx + dz * dz < r2) {
          p.pos.set(cx + 95, p.pos.y || 0, cz + 95);
          if (p.group) p.group.position.copy(p.pos);
        }
      }
    }
  }

  function equipGun(on) {
    if (on) {
      if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
      if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(60);
      g.cityMeleeWeapon = null;
      g.cityHolstered = false;
      if (P) P.holstered = false;
    } else {
      g.cityMeleeWeapon = null;
      g.cityHolstered = true;
      if (P) P.holstered = true;
    }
  }

  let rngSeed = 424299;
  const detRng = () => { rngSeed = (rngSeed * 1103515245 + 12345) & 0x7fffffff; return rngSeed / 0x7fffffff; };

  function spawnGuard(x, z, opts) {
    const p = CBZ.cityMakePed(x, z, detRng, Object.assign({ allowVisibleSpawn: true }, opts || {}));
    if (!p) return null;
    p._spawnHidden = false;
    if (A && A.root && p.group && !p.group.parent) A.root.add(p.group);
    if (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0) CBZ.cityPeds.push(p);
    p.controlled = true;
    p.pause = 99;
    p.speed = 0;
    if (p.target && p.target.set) p.target.set(x, 0, z);
    if (p.group) { p.group.position.set(x, p.pos.y || 0, z); p.group.visible = true; }
    S.created.push(p);
    return p;
  }

  function placePlayer(x, z, yaw, pitch) {
    const fy = CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
    P.pos.set(x, fy, z);
    if (P.vel) P.vel.set(0, 0, 0);
    P.yaw = yaw;
    if (CBZ.cam) { CBZ.cam.yaw = yaw; CBZ.cam.pitch = pitch != null ? pitch : 0.24; }
    if (P.group) { P.group.position.copy(P.pos); P.group.rotation.y = yaw; }
  }

  function readCard() {
    const el = document.getElementById("interact");
    if (!el || el.style.display === "none" || !el.classList.contains("show")) {
      return { visible: false, title: "", opts: [] };
    }
    const nameEl = el.querySelector("#iname, .iname, .ihead");
    const opts = Array.from(el.querySelectorAll(".iopt")).map((n) => ({
      key: (n.querySelector(".ikey") && n.querySelector(".ikey").textContent.trim()) || "",
      label: (n.querySelector(".ilab") && n.querySelector(".ilab").textContent.trim()) || n.textContent.trim(),
    }));
    return { visible: true, title: nameEl ? nameEl.textContent.trim() : "", opts };
  }

  function keepInteractHudOnly() {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    const inter = document.getElementById("interact");
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__koSecOverlay") continue;
      if (child === inter || (inter && child.contains && child.contains(inter))) {
        child.style.visibility = "";
        continue;
      }
      child.style.visibility = "hidden";
    }
    if (inter) {
      inter.style.visibility = "visible";
      inter.style.zIndex = "2147483646";
    }
  }

  function stepRefresh(frames) {
    for (let i = 0; i < (frames || 10); i++) {
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
      CBZ.stepSim(1 / 30);
    }
  }

  function aimAt(guard, pitch) {
    const dx = guard.pos.x - P.pos.x, dz = guard.pos.z - P.pos.z;
    const yaw = Math.atan2(-dx, -dz);
    P.yaw = yaw;
    if (CBZ.cam) { CBZ.cam.yaw = yaw; CBZ.cam.pitch = pitch != null ? pitch : 0.24; }
  }

  // Knock down via verbs.knockdown(noKo:true) + _phys.down — exact downed/KO state where
  // rig is flat on pavement (vitals.cuffable(p)===true) while p.ko===0 (islands, taser/knockdown, etc.)
  function knockDownNoLegacyKo(guard) {
    if (CBZ.verbs && CBZ.verbs.knockdown) {
      CBZ.verbs.knockdown(guard, { dir: { x: fx, z: fz }, ko: true, dur: 25, power: 0.75, noKo: true });
    }
    guard.ko = 0;
    if (guard._phys) guard._phys.down = 25;
  }

  const subject = input.subject;
  resetState();
  clearNearbyNPCs(bx, bz, 28);
  const facts = {};
  const metrics = {};

  if (subject.id === "ko-secret-service") {
    equipGun(false);
    placePlayer(bx, bz, byaw, 0.28);
    const gp = ptAt(1.85, 0);
    const guard = spawnGuard(gp.x, gp.z, {
      kind: "security", archetype: "security", job: "secret service",
      armed: true, weapon: "SMG", hp: 170, wealth: 0.55, cash: 420,
    });
    guard._iOnly = true;
    guard._protUnit = "mansion";
    guard._protRole = "agent";
    guard.organization = "state";
    if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(guard); } catch (_) {}
    stepRefresh(4);
    knockDownNoLegacyKo(guard);
    stepRefresh(16);
    guard._spawnHidden = false;
    if (guard.group) guard.group.visible = true;
    aimAt(guard, 0.28);
    stepRefresh(10);

    const card = readCard();
    const labels = card.opts.map((o) => o.label);
    const hasLoot = labels.some((l) => /^Loot$/i.test(l));
    const hasStrip = labels.some((l) => /^Strip$/i.test(l));
    const hasThreaten = labels.some((l) => /Threaten/i.test(l));
    const hasPickUp = labels.some((l) => /Pick up/i.test(l));

    facts.cardVisible = card.visible;
    facts.options = card.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";
    metrics.ssThreatenShown = hasThreaten ? 1 : 0;
    metrics.ssLootShown = hasLoot ? 1 : 0;
    metrics.ssStripShown = hasStrip ? 1 : 0;
    metrics.ssPickupShown = hasPickUp ? 1 : 0;

  } else if (subject.id === "ko-security-gun-drawn") {
    equipGun(true);
    placePlayer(bx, bz, byaw, 0.28);
    const gp = ptAt(1.9, 0);
    const guard = spawnGuard(gp.x, gp.z, {
      kind: "security", archetype: "security", job: "private security",
      armed: true, weapon: "Pistol", hp: 140, wealth: 0.46, cash: 280,
    });
    guard.staffPost = { x: gp.x, z: gp.z, lot: null };
    if (CBZ.cityArmorDressPed) try { CBZ.cityArmorDressPed(guard, ["vest"]); } catch (_) {}
    if (!guard._armorKit || !guard._armorKit.length) guard._armorKit = ["vest"];
    if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(guard); } catch (_) {}
    stepRefresh(4);
    if (CBZ.vitals && CBZ.vitals.ko) CBZ.vitals.ko(guard, 30, { dirX: fx, dirZ: fz, power: 0.85 });
    stepRefresh(16);
    guard._spawnHidden = false;
    if (guard.group) guard.group.visible = true;
    aimAt(guard, 0.28);
    stepRefresh(10);

    const card = readCard();
    const labels = card.opts.map((o) => o.label);
    const hasLoot = labels.some((l) => /^Loot$/i.test(l));
    const hasUnstrap = labels.some((l) => /^Unstrap$/i.test(l));
    const hasStrip = labels.some((l) => /^Strip$/i.test(l));
    const hasThreaten = labels.some((l) => /Threaten/i.test(l));

    facts.gunDrawn = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    facts.cardVisible = card.visible;
    facts.options = card.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";
    metrics.gunDrawnLootShown = hasLoot ? 1 : 0;
    metrics.gunDrawnUnstrapShown = hasUnstrap ? 1 : 0;
    metrics.gunDrawnStripShown = hasStrip ? 1 : 0;
    metrics.gunDrawnThreatenShown = hasThreaten ? 1 : 0;

  } else if (subject.id === "ko-gate-security-action") {
    equipGun(false);
    placePlayer(bx, bz, byaw, 0.16);
    const gp = ptAt(1.85, 0);
    const guard = spawnGuard(gp.x, gp.z, {
      kind: "security", archetype: "security", job: "uniformed division officer",
      armed: true, weapon: "SMG", hp: 170, wealth: 0.45, cash: 550,
    });
    guard._iOnly = true;
    guard._protUnit = "mansion";
    guard._protRole = "gate";
    guard.organization = "state";
    if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(guard); } catch (_) {}
    stepRefresh(4);
    knockDownNoLegacyKo(guard);
    stepRefresh(16);
    guard._spawnHidden = false;
    if (guard.group) guard.group.visible = true;
    aimAt(guard, 0.20);
    stepRefresh(10);

    const cardBefore = readCard();
    const labelsBefore = cardBefore.opts.map((o) => o.label);
    const hasLoot = labelsBefore.some((l) => /^Loot$/i.test(l));
    const hasStrip = labelsBefore.some((l) => /^Strip$/i.test(l));
    const hasThreaten = labelsBefore.some((l) => /Threaten/i.test(l));
    const hasBribe = labelsBefore.some((l) => /Bribe/i.test(l));

    // Only execute Loot & Strip if the live card actually offered them!
    const cash0 = g.cash || 0;
    let lootExecuted = 0, stripExecuted = 0;
    const outfitBefore = (g.cityWornOutfit && g.cityWornOutfit.id) || "";
    if (hasLoot && CBZ.cityLootBody) {
      const dl = CBZ.cityLootBody(guard);
      if (dl && (g.cash || 0) > cash0) lootExecuted = 1;
    }
    if (hasStrip && CBZ.cityOutfitSwapWithCorpse) {
      const ok = CBZ.cityOutfitSwapWithCorpse(guard);
      if (ok) {
        for (let i = 0; i < 95; i++) CBZ.stepSim(1 / 30);
        const outfitAfter = (g.cityWornOutfit && g.cityWornOutfit.id) || "";
        if (outfitAfter && outfitAfter !== outfitBefore && guard._clothesTaken) stripExecuted = 1;
      }
    }
    aimAt(guard, 0.16);
    stepRefresh(10);

    facts.cardBefore = cardBefore.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";
    facts.cashGained = "$" + Math.max(0, Math.round((g.cash || 0) - cash0));
    facts.wornOutfit = (g.cityWornOutfit && (g.cityWornOutfit.name || g.cityWornOutfit.id)) || "(default)";
    facts.guardDisarmed = !guard.armed;
    metrics.gateThreatenOrBribe = (hasThreaten || hasBribe) ? 1 : 0;
    metrics.gateLootExecuted = lootExecuted;
    metrics.gateStripExecuted = stripExecuted;
  }

  const camera = CBZ.camera;
  camera.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  keepInteractHudOnly();
  if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
  CBZ.stepSim(1 / 60);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:28px;color:#d6e4ee;font-size:12px;font-weight:550;max-width:660px;line-height:1.45;background:rgba(10,16,24,.55);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right;background:rgba(10,16,24,.72);padding:8px 12px;border-radius:7px;max-width:440px;line-height:1.4";

  return { ok: true, cam: [camera.position.x, camera.position.y, camera.position.z].map((v) => +v.toFixed(1)), metrics };
}

export default {
  id: "ko-security-loot-strip",
  title: "Gang City: Knocked-Out Security Shows Loot & Strip (Not Threaten)",
  description: "Fixes knocked-out security guards (Secret Service, Uniformed Division, shop/building guards) only showing Threaten instead of Loot / Unstrap / Strip / Pick up, even with _iOnly, drawn guns, President Mode, or downed/vitals KO.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    ssThreatenShown: { label: "Secret Service KO: Threaten shown", better: "lower" },
    ssLootShown: { label: "Secret Service KO: Loot shown", better: "higher" },
    ssStripShown: { label: "Secret Service KO: Strip shown", better: "higher" },
    ssPickupShown: { label: "Secret Service KO: Pick up shown", better: "higher" },
    gunDrawnLootShown: { label: "Gun-drawn KO Security: Loot shown", better: "higher" },
    gunDrawnUnstrapShown: { label: "Gun-drawn KO Security: Unstrap shown", better: "higher" },
    gunDrawnStripShown: { label: "Gun-drawn KO Security: Strip shown", better: "higher" },
    gunDrawnThreatenShown: { label: "Gun-drawn KO Security: Threaten shown", better: "lower" },
    gateThreatenOrBribe: { label: "Gate Security KO: Threaten/Bribe shown", better: "lower" },
    gateLootExecuted: { label: "Gate Security KO: Loot executed", better: "higher" },
    gateStripExecuted: { label: "Gate Security KO: Strip executed into uniform", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
