/* HOSTAGE, GRAB & MOGUL-KID FIX — before/after verification preset for Gang City.
   Tests and photographs all 4 behaviors side-by-side:
   1. Kids are never drafted/tagged "Mogul" or offered "Shake down $..." (and adult shakedown works cleanly)
   2. Grabbing a hostage at gunpoint shows YOUR HOSTAGE's options (Rob / Ransom / Throw / Execute / Let go), not bystanders
   3. Bare-handed grab keeps options on the GRABBED person (Carry / Rob / Throw / Knock out / Drop), not bystanders
   4. Cops, SWAT & gangsters hold fire in a standoff when you hold a hostage, while a sniper can still shoot & hit you */

const subjects = [
  {
    id: "kid-not-mogul",
    label: "1. Kids Never Tagged 'Mogul' / No Shakedown On Kids",
    focus: "High-wealth child ped in downtown with player aiming a pistol. BEFORE: millionaires.js drafts kids as 'Mogul' and shows 'Shake down $...' + gunpoint demands on a child (plus shakeDown throws ReferenceError on guard). AFTER: zero kids drafted as moguls, no shakedown/gunpoint card on kids, adult shakedown works cleanly.",
    shot: "kid-not-mogul",
  },
  {
    id: "hostage-grab-card",
    label: "2. Gunpoint Grab (Hostage) Keeps Options On Your Hostage",
    focus: "Player grabbed a hostage at gunpoint while two bystanders stand directly ahead in the aim cone. BEFORE: gunpoint +100 score hijacks #interact onto a bystander (no options for your hostage). AFTER: #interact stays locked on your Hostage with Rob / Ransom / Throw / Execute / Let go.",
    shot: "hostage-grab-card",
  },
  {
    id: "bare-grab-card",
    label: "3. Bare-Handed Grab Keeps Options On Grabbed Person",
    focus: "Player grabbed a ped unarmed while a bystander stands directly in front of the camera. BEFORE: only Carry/Drop (or hijacked by bystander / dropped on E keyup). AFTER: #interact stays on the Grabbed person with Carry / Rob / Throw / Knock out / Drop.",
    shot: "bare-grab-card",
  },
  {
    id: "hostage-standoff-vs-sniper",
    label: "4. Hostage Standoff (Hold Fire) vs Sniper Still Hits",
    focus: "4-star standoff with live hostage: beat cop (Pistol), SWAT (SMG), gangster (AK-47) at 10 m, plus SWAT Sniper at 22 m along a clear street. BEFORE: cops, SWAT & gangsters shoot straight at you. AFTER: non-snipers hold fire (0 shots) aiming in a standoff while the sniper still shoots & hits.",
    shot: "hostage-standoff-vs-sniper",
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

  let S = window.__hmfSeq;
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
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(90);
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30);
    await wait(200);

    // Find a clear straight downtown road stretch with unobstructed 28 m LOS
    const A = CBZ.city.arena;
    let spot = { x: 0, z: 0, yaw: 0 };
    for (let t = 0; t < 80; t++) {
      const rp = A.randomRoadPoint ? A.randomRoadPoint() : { x: 0, z: 0, heading: 0 };
      if (!rp || !isFinite(rp.x) || !isFinite(rp.z)) continue;
      // Check clear LOS along +Z, -Z, +X, -X for 28 m (plus +-4 m lateral lanes)
      const dirs = [0, Math.PI, Math.PI / 2, -Math.PI / 2];
      let found = false;
      for (const yaw of dirs) {
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);
        let clear = true;
        if (CBZ.clearLineOfFire) {
          for (const lat of [-3.5, 0, 3.5]) {
            if (!CBZ.clearLineOfFire(rp.x, 1.4, rp.z, rp.x + fx * 26 + rx * lat, 1.4, rp.z + fz * 26 + rz * lat)) {
              clear = false; break;
            }
          }
        }
        if (clear) { spot = { x: rp.x, z: rp.z, yaw }; found = true; break; }
      }
      if (found) break;
    }

    const overlay = document.createElement("div");
    overlay.id = "__hmfOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__hmfSeq = { overlay, created: [], spot };
  }

  const g = CBZ.game;
  const P = CBZ.player;
  const A = CBZ.city.arena;
  const { x: bx, z: bz, yaw: byaw } = S.spot;
  const fx = -Math.sin(byaw), fz = -Math.cos(byaw);
  const rx = Math.cos(byaw), rz = -Math.sin(byaw);
  const ptAt = (fwd, right) => ({ x: bx + fx * fwd + rx * (right || 0), z: bz + fz * fwd + rz * (right || 0) });

  // Safe reset: never splice live ped arrays mid-frame (avoids Three.js buffer null crash)
  function resetState() {
    try { if (g.cityHostage && CBZ.cityReleaseHostage) CBZ.cityReleaseHostage(false); } catch (_) {}
    g.cityHostage = null;
    try { if (CBZ.grapple) CBZ.grapple.release(false); } catch (_) {}
    try {
      const pa = CBZ.city && CBZ.city.playerActor;
      if (CBZ.verbs && pa && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(pa)) CBZ.verbs.release(CBZ.verbs.sessionOf(pa), "set");
    } catch (_) {}
    g.wanted = 0;
    g.cityHeat = 0;
    if (P) { P.dead = false; P.hp = P.maxHp || 100; P.driving = false; P._aircraft = null; }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    for (const o of S.created) {
      if (!o) continue;
      o.dead = true;
      o.rage = null;
      o.curTarget = null;
      o.hostage = false;
      o.controlled = false;
      o.restraint = null;
      if (o.pos) o.pos.set(-9000, -50, -9000);
      if (o.group) o.group.visible = false;
    }
    S.created.length = 0;
  }

  function equipGun(on) {
    if (on) {
      if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
      if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(60);
      g.cityMeleeWeapon = null;
      g.cityHolstered = false;
      if (P) P.holstered = false;
    } else {
      g.cityHolstered = true;
      if (P) P.holstered = true;
    }
  }

  let rngSeed = 777123;
  const detRng = () => { rngSeed = (rngSeed * 1103515245 + 12345) & 0x7fffffff; return rngSeed / 0x7fffffff; };

  function spawnPed(x, z, opts) {
    const p = CBZ.cityMakePed(x, z, detRng, opts || {});
    if (!p) return null;
    A.root.add(p.group);
    CBZ.cityPeds.push(p);
    p.pos.set(x, 0, z);
    p.target.set(x, 0, z);
    p.pause = 99;
    p.state = "idle";
    S.created.push(p);
    return p;
  }

  function step(n) {
    for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30);
  }

  function keepInteractHudOnly() {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    const inter = document.getElementById("interact");
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__hmfOverlay") continue;
      if (child === inter || (inter && child.contains && child.contains(inter))) {
        child.style.visibility = "";
        continue;
      }
      child.style.visibility = "hidden";
    }
  }

  resetState();
  const subject = input.subject;
  const facts = {};
  const metrics = {};

  if (subject.shot === "kid-not-mogul") {
    const M = CBZ.cityMillionaires;
    if (M && M.tycoons) M.tycoons.length = 0;
    const kids = [];
    // Place 6 high-wealth kids ~100 m offscreen so millionaires.js draftBody() sees them
    for (let i = 0; i < 6; i++) {
      const kp = ptAt(100 + i * 2, 12);
      const k = spawnPed(kp.x, kp.z, { age: 8, wealth: 5.0, name: "Timmy " + (i + 1) });
      if (k) { k.wealth = 5.0; k.child = true; k.band = "child"; kids.push(k); }
    }
    P.pos.set(bx, 0, bz);
    if (CBZ.cam) { CBZ.cam.yaw = byaw; CBZ.cam.pitch = -0.06; }
    equipGun(true);
    for (let i = 0; i < 150; i++) {
      if (M) M.spawnCD = 0;
      CBZ.stepSim(1 / 30);
    }
    const allKidMoguls = (CBZ.cityPeds || []).filter((p) => p && !p.dead && (p.child || p.band === "child" || (p.ageYears != null && p.ageYears < 18)) && (p._milli || p._milliGuard)).length;

    const showKid = kids.find((k) => k._milli) || kids[0];
    const kpFront = ptAt(2.4, 0);
    if (showKid) {
      showKid.pos.set(kpFront.x, 0, kpFront.z);
      showKid.target.set(kpFront.x, 0, kpFront.z);
      showKid.pause = 99;
      showKid.group.rotation.y = Math.atan2(bx - kpFront.x, bz - kpFront.z);
      showKid.fear = 0; showKid.alarmed = 0; showKid.state = "idle";
    }

    // Verify adult Mogul shakeDown executes without ReferenceError
    let shakedownOk = 1;
    const adultTycoon = M && M.tycoons && M.tycoons.find((r) => r && r.ped && !r.ped.dead && !r.ped.child);
    if (adultTycoon && adultTycoon.ped) {
      const p = adultTycoon.ped;
      const oldPos = p.pos.clone();
      const offPt = ptAt(40, 40);
      p.pos.set(offPt.x, 0, offPt.z);
      try {
        if (CBZ.cityMilliShakeDown) CBZ.cityMilliShakeDown(p, {});
        else {
          const cand = { t: p, d: 2, kind: "ped:gunpoint", layers: ["ped:civ", "ped"], gunpoint: true };
          const w = CBZ.interactions && CBZ.interactions.wheelOf ? CBZ.interactions.wheelOf(cand) : [];
          const sd = w.find((x) => x.opt && x.opt.id === "milli-shakedown");
          if (sd && sd.opt && sd.opt.onSelect) sd.opt.onSelect(p, CBZ.interactions.ctx());
        }
      } catch (err) {
        shakedownOk = 0;
        facts.shakedownErr = String(err && err.message || err).slice(0, 36);
      }
      p.pos.copy(oldPos);
    }

    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    step(12);
    const rows = CBZ.interactions && CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : [];
    const kidHasShakedown = rows.some((r) => /shake\s*down/i.test(String(r.label || "")) || r.id === "milli-shakedown");

    facts.hasGun = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    facts.kidMogulsDrafted = allKidMoguls;
    facts.kidTag = (showKid && showKid._milliTitle) || "none";
    facts.kidCardOpts = rows.map((r) => r.label).join(", ") || "none";
    facts.adultShakedownOk = shakedownOk;
    metrics.kidMoguls = allKidMoguls;
    metrics.kidShakedownShown = kidHasShakedown ? 1 : 0;
    metrics.adultShakedownOk = shakedownOk;
  } else if (subject.shot === "hostage-grab-card") {
    P.pos.set(bx, 0, bz);
    if (CBZ.cam) { CBZ.cam.yaw = byaw; CBZ.cam.pitch = -0.05; }
    equipGun(true);
    const pV = ptAt(1.3, -0.3);
    const pB1 = ptAt(2.8, 0.05);
    const pB2 = ptAt(4.0, -0.5);
    const victim = spawnPed(pV.x, pV.z, { name: "Marcus Bell", wealth: 0.7 });
    const by1 = spawnPed(pB1.x, pB1.z, { name: "Bystander One", wealth: 0.3 });
    const by2 = spawnPed(pB2.x, pB2.z, { name: "Bystander Two", wealth: 0.3 });
    if (victim) victim.cash = 420;
    step(5);
    if (victim && CBZ.cityTakeHostage) CBZ.cityTakeHostage(victim);
    for (let i = 0; i < 36; i++) {
      if (by1) { by1.pos.set(pB1.x, 0, pB1.z); by1.state = "idle"; by1.fear = 0; by1.alarmed = 0; }
      if (by2) { by2.pos.set(pB2.x, 0, pB2.z); by2.state = "idle"; by2.fear = 0; by2.alarmed = 0; }
      CBZ.stepSim(1 / 30);
    }
    const cur = CBZ.interactions && CBZ.interactions.current ? CBZ.interactions.current() : null;
    const rows = CBZ.interactions && CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : [];
    const onHostage = !!(cur && cur.target === victim && cur.kind === "pedheld");
    facts.hostageActive = !!(g.cityHostage === victim);
    facts.cardTarget = (cur && cur.target && cur.target.name) || "NONE";
    facts.cardKind = (cur && cur.kind) || "none";
    facts.onHostage = onHostage ? "YES" : "NO (bystander!)";
    facts.opts = rows.map((r) => r.key.toUpperCase() + ":" + r.label).join(" ");
    metrics.hostageCardOwned = onHostage ? 1 : 0;
    metrics.hostageOptCount = onHostage ? rows.length : 0;
  } else if (subject.shot === "bare-grab-card") {
    P.pos.set(bx, 0, bz);
    if (CBZ.cam) { CBZ.cam.yaw = byaw; CBZ.cam.pitch = -0.05; }
    equipGun(false);
    const pV = ptAt(1.1, 0);
    const pB = ptAt(2.5, 0.2);
    const victim = spawnPed(pV.x, pV.z, { name: "Devon Cruz", wealth: 0.5 });
    const bystander = spawnPed(pB.x, pB.z, { name: "Random Passerby", wealth: 0.3 });
    if (victim) victim.cash = 180;
    step(4);
    if (victim && CBZ.grapple) CBZ.grapple.grab(victim);
    for (let i = 0; i < 36; i++) {
      if (bystander) { bystander.pos.set(pB.x, 0, pB.z); bystander.state = "idle"; bystander.fear = 0; bystander.alarmed = 0; }
      CBZ.stepSim(1 / 30);
    }
    const cur = CBZ.interactions && CBZ.interactions.current ? CBZ.interactions.current() : null;
    const rows = CBZ.interactions && CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : [];
    const onGrabbed = !!(cur && cur.target === victim && cur.kind === "pedheld");
    facts.cardTarget = (cur && cur.target && cur.target.name) || "NONE";
    facts.cardKind = (cur && cur.kind) || "none";
    facts.onGrabbed = onGrabbed ? "YES" : "NO (bystander!)";
    facts.opts = rows.map((r) => r.key.toUpperCase() + ":" + r.label).join(" ");
    metrics.grabCardOwned = onGrabbed ? 1 : 0;
    metrics.grabOptCount = onGrabbed ? rows.length : 0;
  } else if (subject.shot === "hostage-standoff-vs-sniper") {
    P.pos.set(bx, 0, bz);
    if (CBZ.cam) { CBZ.cam.yaw = byaw; CBZ.cam.pitch = -0.04; }
    equipGun(true);
    P.hp = P.maxHp = 200;
    g.wanted = 4;
    g.cityHeat = 400;
    g._copsFiredUponT = CBZ.now || Date.now();

    const pV = ptAt(1.2, -0.2);
    const pG = ptAt(10.0, -3.2);
    const pC = ptAt(10.5, 0.2);
    const pSW = ptAt(11.0, 3.4);
    const pSN = ptAt(22.0, 1.2);
    const victim = spawnPed(pV.x, pV.z, { name: "Hostage Mark", wealth: 0.5 });
    const gangster = spawnPed(pG.x, pG.z, { name: "Armed Gangster", armed: true, weapon: "AK-47", aggr: 0.85, gang: "vipers" });
    if (gangster) {
      gangster.armed = true; gangster.weapon = "AK-47"; gangster.ammo = 60;
      gangster.rage = CBZ.city.playerActor; gangster.state = "fight";
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(gangster);
    }
    const cop = CBZ.citySpawnCop ? CBZ.citySpawnCop(pC.x, pC.z, false) : null;
    const swat = CBZ.citySpawnCop ? CBZ.citySpawnCop(pSW.x, pSW.z, true) : null;
    const sniper = CBZ.citySpawnCop ? CBZ.citySpawnCop(pSN.x, pSN.z, true) : null;
    if (cop) {
      cop.weapon = "Pistol"; cop.sniper = false; cop.armed = true; cop.curTarget = CBZ.city.playerActor; cop.sees = true; cop.shootCD = 0;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(cop);
      S.created.push(cop);
    }
    if (swat) {
      swat.weapon = "SMG"; swat.sniper = false; swat.armed = true; swat.curTarget = CBZ.city.playerActor; swat.sees = true; swat.shootCD = 0;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(swat);
      S.created.push(swat);
    }
    if (sniper) {
      sniper.weapon = "Sniper"; sniper.sniper = true; sniper.name = "SWAT Sniper"; sniper.armed = true;
      sniper.curTarget = CBZ.city.playerActor; sniper.sees = true; sniper.shootCD = 0;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(sniper);
      S.created.push(sniper);
    }

    // Grab hostage BEFORE combat ticks
    if (victim && CBZ.cityTakeHostage) CBZ.cityTakeHostage(victim);
    step(15);

    let nonSniperShots = 0, sniperShots = 0, nonSniperHits = 0, sniperHits = 0;
    const origTracer = CBZ.tracer;
    const origHurt = CBZ.cityHurtPlayer;
    if (origTracer) {
      CBZ.tracer = function (from, to, opts) {
        const sh = opts && opts.shooter;
        if (sh === cop || sh === swat || sh === gangster) nonSniperShots++;
        if (sh === sniper) sniperShots++;
        return origTracer.apply(this, arguments);
      };
    }
    if (origHurt) {
      CBZ.cityHurtPlayer = function (dmg, hfx, hfz, reason, head, attacker) {
        if (attacker === cop || attacker === swat || attacker === gangster) nonSniperHits++;
        if (attacker === sniper) sniperHits++;
        const keepHp = P.hp;
        const r = origHurt.apply(this, arguments);
        if (P.hp < 50) P.hp = Math.max(50, keepHp - 20);
        return r;
      };
    }
    try {
      for (let i = 0; i < 135; i++) {
        g._copsFiredUponT = CBZ.now || Date.now();
        if (gangster && !gangster.dead) { gangster.rage = CBZ.city.playerActor; gangster.state = "fight"; }
        if (cop && !cop.dead) { cop.curTarget = CBZ.city.playerActor; cop.sees = true; }
        if (swat && !swat.dead) { swat.curTarget = CBZ.city.playerActor; swat.sees = true; }
        if (sniper && !sniper.dead) { sniper.curTarget = CBZ.city.playerActor; sniper.sees = true; }
        CBZ.stepSim(1 / 30);
      }
    } finally {
      if (origTracer) CBZ.tracer = origTracer;
      if (origHurt) CBZ.cityHurtPlayer = origHurt;
    }

    facts.hostageActive = !!(g.cityHostage && !g.cityHostage.dead);
    facts.nonSniperShots = nonSniperShots;
    facts.nonSniperHits = nonSniperHits;
    facts.sniperShots = sniperShots;
    facts.sniperHits = sniperHits;
    metrics.nonSniperShots = nonSniperShots;
    metrics.sniperShots = sniperShots;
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
  id: "hostage-mogul-fix",
  title: "Gang City: No Kid Moguls, Grabbed/Hostage Actions & Hostage Standoff Deterrence",
  description: "Fixes children being drafted/tagged as Moguls with Shake down $..., keeps interaction options locked on your grabbed/hostage target with full actions, and makes non-sniper shooters hold fire in a hostage standoff while snipers can still hit you.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    kidMoguls: { label: "Children drafted as Moguls/Guards", better: "lower" },
    kidShakedownShown: { label: "Shakedown shown on a child", better: "lower" },
    adultShakedownOk: { label: "Adult Mogul shakedown executes cleanly", better: "higher" },
    hostageCardOwned: { label: "Gunpoint grab card stays on hostage", better: "higher" },
    hostageOptCount: { label: "Hostage action options shown", better: "higher" },
    grabCardOwned: { label: "Bare-handed grab card stays on grabbed ped", better: "higher" },
    grabOptCount: { label: "Grabbed ped action options shown", better: "higher" },
    nonSniperShots: { label: "Shots fired by non-snipers at hostage-holder", better: "lower" },
    sniperShots: { label: "Shots fired by sniper at hostage-holder", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
