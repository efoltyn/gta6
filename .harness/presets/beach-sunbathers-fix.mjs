/* BEACH SUNBATHERS, FAKE SHADOWS, STAND-UP GLITCH & BEACH PELLETS
   Before/after visual verification preset for Gang City's beach.
   Covers:
     1. Overall beach overview (pellets / wrack / sand artifacts)
     2. Close-up of the beach sand & strandline surface
     3. Lying sunbather on beach towel/lounger before shooting (fake shadows check)
     4. Lying sunbather 3 frames (+50 ms) after non-lethal shot (instant pop-up glitch + fake shadow check)
     5. Lying sunbather +350 ms after non-lethal shot (natural rise animation vs glitch)
     6. Lying sunbather shot fatally (stays lying / dies cleanly on towel without popping upright or giant fake shadow) */

const subjects = [
  {
    id: "beach-overview-pellets",
    label: "Gang City Beach — Strandline & Sand Surface",
    focus: "Mid-low view down the Gang City beach across the backshore, umbrellas, and strandline. BEFORE: hundreds of dark blocky octahedron 'pellets' litter the sand along two strandlines and cast harsh shadows, plus harsh dark footprint/crater stipple on the dry sand. AFTER: clean natural beach sand with smooth wind ripples and subtle natural detail.",
    shot: "beach-overview-pellets",
  },
  {
    id: "beach-sand-closeup",
    label: "Beach Sand & Strandline Close-Up",
    focus: "Close ground-level inspection of the dry sand and strandline zone. BEFORE: dark faceted octahedron pellets scattered all over the sand and sharp dark pill-shaped footprint bumps. AFTER: clean, realistic sun-lit beach sand without dark pellets or harsh craters.",
    shot: "beach-sand-closeup",
  },
  {
    id: "sunbather-lying-shadow",
    label: "Sunbather Lying on Beach — Contact Shadow",
    focus: "Close-up of a sunbather lying on a beach towel before being shot. BEFORE: a dark round standing-ped blob shadow floats off at the feet/over the bright towel and clips/floats across the sloped sand. AFTER: clean, subtle contact shading aligned under the actual lying body flush with the sloped sand/towel.",
    shot: "sunbather-lying-shadow",
  },
  {
    id: "sunbather-shot-50ms",
    label: "Shooting Lying Sunbather — 50 ms After Hit (Pop-Up & Shadows)",
    focus: "Three frames (+50 ms) after firing a non-lethal pistol shot into a lying beach sunbather. BEFORE: the sunbather pops upright or gets hit through a standing silhouette while a dark fake blob shadow sits detached on the sand/towel. AFTER: the sunbather stays grounded on the towel reacting to the hit and begins pushing up naturally with clean grounded shading.",
    shot: "sunbather-shot-50ms",
  },
  {
    id: "sunbather-shot-350ms",
    label: "Shooting Lying Sunbather — 350 ms Mid-Getup",
    focus: "350 ms after a non-lethal shot into a lying beach sunbather. BEFORE: already popped instantly to full standing height or glitching between lying/standing transforms. AFTER: smoothly rolling/pushing up off the towel at a natural human pace before scrambling away.",
    shot: "sunbather-shot-350ms",
  },
  {
    id: "sunbather-shot-fatal",
    label: "Fatal Shot on Lying Sunbather — Corpse & Shadow",
    focus: "After fatally shooting a sunbather lying on the beach. BEFORE: aborting the lie posture snaps them upright for a standing death-collapse AND leaves an oversized 1.5×2.3 m dark fake oval shadow floating/clipping on the sloped sand. AFTER: they slump/die right where they lay with a natural, slope-conforming, properly sized contact shadow.",
    shot: "sunbather-shot-fatal",
  },
];

async function stageBeachFix(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__beachFixOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__beachFixSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.city.arena.shore) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.city.arena.shore;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28); // bright midday beach sun

    const A = CBZ.city.arena;
    const SH = A.shore;
    const bxc = (SH.beach.x0 + SH.beach.x1) / 2;
    const bz = SH.ES + 14;
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(bxc, 0.6, bz);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    }
    // Equip a pistol in Gang City so we can fire real player shots
    try {
      if (CBZ.unlockWeapon) CBZ.unlockWeapon("sidearm", { select: true });
      else if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
      if (CBZ.fpsAddAmmo) CBZ.fpsAddAmmo(60, "sidearm");
    } catch (_) {}

    for (let i = 0; i < 90; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.dead = false; }
    }
    await wait(200);

    const overlay = document.createElement("div");
    overlay.id = "__beachFixOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__beachFixSeq = { overlay, shotTarget: null, shotLog: null, fatalTarget: null };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const A = CBZ.city.arena;
  const SH = A.shore;
  const x0 = SH.beach.x0, x1 = SH.beach.x1, ES = SH.ES;
  const span = x1 - x0;
  const subject = input.subject;
  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = 52; camera.near = 0.2; camera.far = 4000;

  // Helper: find lying beach sunbathers
  const findLyingSunbathers = () => {
    const out = [];
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || p.dead || !p.group) continue;
      if (p._propBed && p._propLie && (p._propBed.kind === "towel" || p._propBed.kind === "lounger" || p.pos.z < A.minZ)) {
        out.push(p);
      }
    }
    out.sort((a, b) => a.pos.x - b.pos.x);
    return out;
  };

  const bodyCenter = (p) => {
    const vH = new THREE.Vector3(), vP = new THREE.Vector3();
    p.group.updateMatrixWorld(true);
    if (p.char && p.char.head && p.char.parts && p.char.parts.ll) {
      p.char.head.getWorldPosition(vH);
      p.char.parts.ll.getWorldPosition(vP);
      return {
        cx: (vH.x + vP.x) * 0.5,
        cy: (vH.y + vP.y) * 0.5,
        cz: (vH.z + vP.z) * 0.5,
        hx: vH.x, hy: vH.y, hz: vH.z,
        px: vP.x, py: vP.y, pz: vP.z,
      };
    }
    return { cx: p.pos.x, cy: p.pos.y + 0.3, cz: p.pos.z, hx: p.pos.x, hy: p.pos.y + 0.3, hz: p.pos.z, px: p.pos.x, py: p.pos.y + 0.3, pz: p.pos.z };
  };

  const snapPed = (p) => {
    const bc = bodyCenter(p);
    const g = p.group;
    return {
      state: p.state,
      dead: !!p.dead,
      hp: Math.round(p.hp || 0),
      propLie: !!p._propLie,
      pzState: p._pz ? p._pz.state : null,
      pzSeq: p._pz && p._pz.seq ? p._pz.seq.names[p._pz.seq.i] : null,
      chLying: !!(p.char && p.char.lying),
      chSit: !!(p.char && p.char.sitting),
      fallOn: !!(p.char && p.char.fall && p.char.fall.on),
      rollDeg: Math.round(((g.rotation.z || 0) * 180) / Math.PI),
      posY: +g.position.y.toFixed(2),
      headY: +bc.hy.toFixed(2),
      pelvisY: +bc.py.toFixed(2),
    };
  };

  const fireRealShotAt = (p, aimHead) => {
    const bc = bodyCenter(p);
    const tx = aimHead ? bc.hx : bc.cx;
    const ty = aimHead ? bc.hy : bc.cy;
    const tz = aimHead ? bc.hz : bc.cz;
    // Place player 2.4 m to the side (slightly toward the head end for headshots
    // so the bullet doesn't travel lengthwise through feet/torso into the skull)
    let sx = tx + 2.0, sz = tz + 1.4;
    if (aimHead) {
      const hdx = bc.hx - bc.px, hdz = bc.hz - bc.pz;
      const hl = Math.hypot(hdx, hdz) || 1;
      const ux = hdx / hl, uz = hdz / hl;
      sx = tx + ux * 1.4 - uz * 1.8;
      sz = tz + uz * 1.4 + ux * 1.8;
    }
    const gy = CBZ.floorAt ? CBZ.floorAt(sx, sz) : 0.5;
    CBZ.player.pos.set(sx, gy, sz);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    // Point camera from player eye straight at target and fire via real fpsFire
    if (CBZ.fpsSelectWeaponId) CBZ.fpsSelectWeaponId("sidearm");
    if (CBZ.fpsSetActive) CBZ.fpsSetActive(true);
    if (CBZ.fpsSetAim) CBZ.fpsSetAim(true);
    camera.position.set(sx, gy + 1.55, sz);
    camera.lookAt(tx, ty, tz);
    camera.updateMatrixWorld(true);
    // Sync CBZ.cam.yaw and CBZ.fps.fp (what fpsmode.js forward() reads!)
    const dv = new THREE.Vector3(tx - sx, ty - (gy + 1.55), tz - sz).normalize();
    if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-dv.x, -dv.z);
    if (CBZ.fps) CBZ.fps.fp = Math.asin(Math.max(-1, Math.min(1, dv.y)));
    const hpBefore = p.hp;
    const deadBefore = !!p.dead;
    const bleedsBefore = (p._vt && p._vt.bleeds) ? p._vt.bleeds.length : 0;
    const bfBefore = !!(p._bf && p._bf.on);
    const wasStruck = () => p.hp < hpBefore || (!!p.dead && !deadBefore) || ((p._vt && p._vt.bleeds ? p._vt.bleeds.length : 0) > bleedsBefore) || (!!(p._bf && p._bf.on) && !bfBefore);
    CBZ.fpsFire(true);
    CBZ.fpsFire(false);
    // If real ray missed due to BEFORE standing-hitbox bug on lying peds, wait
    // out pistol fire cooldown and ALSO fire at their feet (where BEFORE's
    // standing hitbox sits) so we capture BEFORE's exact shot-reaction glitch!
    let hitDirect = wasStruck();
    if (!hitDirect) {
      stepN(24);
      const fx = p.group.position.x, fy = p.group.position.y + (aimHead ? 1.50 : 1.00), fz = p.group.position.z;
      camera.position.set(sx, gy + 1.55, sz);
      camera.lookAt(fx, fy, fz);
      camera.updateMatrixWorld(true);
      const dv2 = new THREE.Vector3(fx - sx, fy - (gy + 1.55), fz - sz).normalize();
      if (CBZ.cam) CBZ.cam.yaw = Math.atan2(-dv2.x, -dv2.z);
      if (CBZ.fps) CBZ.fps.fp = Math.asin(Math.max(-1, Math.min(1, dv2.y)));
      CBZ.fpsFire(true);
      CBZ.fpsFire(false);
    }
    if (CBZ.fpsSetAim) CBZ.fpsSetAim(false);
    if (CBZ.fpsSetActive) CBZ.fpsSetActive(false);
    if (CBZ.setFPS) CBZ.setFPS(false);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    return { hitDirect, hitConnected: wasStruck(), hpBefore, hpAfter: p.hp, deadAfter: !!p.dead };
  };

  const stepN = (n) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.dead = false; }
    }
  };

  let facts = {};
  let cx, cy, cz, ax, ay, az;

  if (subject.shot === "beach-overview-pellets") {
    // Move player near beach center so blob shadows & sunbathers are active
    const px = x0 + span * 0.35, pz = ES + 10;
    CBZ.player.pos.set(px, 0.5, pz);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    stepN(10);
    // Clear low-oblique view down the beach past the lifeguard tower, showcasing strandline + dry sand + camps
    cx = x0 + span * 0.10; cy = 3.1; cz = ES - 4.5;
    ax = x0 + span * 0.62; ay = 0.35; az = ES + 7.0;
    let structTris = 0;
    CBZ.scene.traverse((o) => {
      if (o.isMesh && o.name === "beach-structures" && o.geometry && o.geometry.index) structTris = o.geometry.index.count / 3;
    });
    facts = { structTris: Math.round(structTris), sunbathers: findLyingSunbathers().length };
  } else if (subject.shot === "beach-sand-closeup") {
    const px = x0 + span * 0.42, pz = ES + 6.5;
    CBZ.player.pos.set(px + 8, 0.5, pz + 8);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    stepN(10);
    cx = px; cy = 1.65; cz = ES - 1.5;
    ax = px + 3.5; ay = 0.25; az = ES + 9.0;
    facts = { zone: "strandline+backshore" };
  } else if (subject.shot === "sunbather-lying-shadow") {
    const list = findLyingSunbathers();
    const target = list.find((p) => p._propBed && p._propBed.kind === "towel") || list[0];
    if (!target) return { ok: false, err: "no lying sunbather found" };
    S.shotTarget = target;
    const bc = bodyCenter(target);
    // Keep player close (<20 m) so blob shadows are acquired on this sunbather
    CBZ.player.pos.set(bc.cx + 6, 0.5, bc.cz + 6);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    stepN(15);
    const bc2 = bodyCenter(target);
    cx = bc2.cx - 1.6; cy = bc2.cy + 1.55; cz = bc2.cz - 2.2;
    ax = bc2.cx; ay = bc2.cy; az = bc2.cz;
    facts = Object.assign({ kind: target._propBed ? target._propBed.kind : "?", slot: target._blobSlot }, snapPed(target));
  } else if (subject.shot === "sunbather-shot-50ms") {
    let target = S.shotTarget;
    if (!target || target.dead) {
      const list = findLyingSunbathers();
      target = list.find((p) => p._propBed && p._propBed.kind === "towel") || list[0];
      S.shotTarget = target;
    }
    if (!target) return { ok: false, err: "no target for shot-50ms" };
    target.hp = 120; target.maxHp = 120; // ensure first pistol body shot is non-lethal
    const pre = snapPed(target);
    const res = fireRealShotAt(target, false);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    // Step 3 frames (50 ms)
    stepN(3);
    const post50 = snapPed(target);
    const bc = bodyCenter(target);
    cx = bc.cx - 1.7; cy = bc.cy + 1.55; cz = bc.cz - 2.3;
    ax = bc.cx; ay = bc.cy + 0.15; az = bc.cz;
    S.shotCam = { cx, cy, cz, ax, ay, az };
    facts = {
      direct: res.hitDirect,
      hit: res.hitConnected,
      preHeadY: pre.headY,
      post50HeadY: post50.headY,
      dHeadY: +(post50.headY - pre.headY).toFixed(2),
      rollDeg: post50.rollDeg,
      seq: post50.pzSeq || post50.pzState,
      state: post50.state,
    };
  } else if (subject.shot === "sunbather-shot-350ms") {
    const target = S.shotTarget;
    if (!target) return { ok: false, err: "no target for shot-350ms" };
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    // Advance another 18 frames (total 350 ms after shot)
    stepN(18);
    const post350 = snapPed(target);
    const bc = bodyCenter(target);
    cx = bc.cx - 1.9; cy = bc.cy + 1.55; cz = bc.cz - 2.5;
    ax = bc.cx; ay = bc.cy + 0.15; az = bc.cz;
    facts = {
      headY: post350.headY,
      pelvisY: post350.pelvisY,
      rollDeg: post350.rollDeg,
      seq: post350.pzSeq || post350.pzState,
      state: post350.state,
      lying: post350.chLying,
      sit: post350.chSit,
    };
  } else if (subject.shot === "sunbather-shot-fatal") {
    const list = findLyingSunbathers().filter((p) => p !== S.shotTarget);
    // Pick a far camp's towel sunbather so both BEFORE and AFTER shoot the exact same undisturbed target
    const target = list.slice().reverse().find((p) => p._propBed && p._propBed.kind === "towel") || list[list.length - 1];
    if (!target) return { ok: false, err: "no second lying sunbather for fatal shot" };
    S.fatalTarget = target;
    // Keep player near to acquire blob shadow
    const bc0 = bodyCenter(target);
    CBZ.player.pos.set(bc0.cx + 5, 0.5, bc0.cz + 5);
    stepN(12);
    const pre = snapPed(target);
    target.hp = 100;
    const res = fireRealShotAt(target, true);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
    // Measure max headY over the first 0.5 s (30 frames) to catch any standing pop-up glitch!
    let maxHeadY = pre.headY;
    let firstFrameHeadY = pre.headY;
    for (let f = 0; f < 30; f++) {
      stepN(1);
      const hy = bodyCenter(target).hy;
      if (f === 1) firstFrameHeadY = hy;
      if (hy > maxHeadY) maxHeadY = hy;
    }
    const post = snapPed(target);
    const bc = bodyCenter(target);
    cx = bc.cx - 1.8; cy = bc.cy + 1.75; cz = bc.cz - 2.4;
    ax = bc.cx; ay = bc.cy; az = bc.cz;
    facts = {
      direct: res.hitDirect,
      hit: res.hitConnected,
      dead: post.dead,
      preHeadY: pre.headY,
      f1HeadY: +firstFrameHeadY.toFixed(2),
      maxHeadY: +maxHeadY.toFixed(2),
      endHeadY: post.headY,
      rollDeg: post.rollDeg,
    };
  }

  camera.position.set(cx, cy, cz);
  camera.lookAt(ax, ay, az);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  // Hide player avatar and any first-person viewmodel children before syncing & rendering
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  for (const ch of camera.children) ch.visible = false;
  // Run late onAlways hooks (pedinstance at 96, sky at 99) against the posed
  // photograph camera so every in-frame ped is unparked on the exact shot frame.
  if (Array.isArray(CBZ.always)) {
    for (const a of CBZ.always) {
      if (a && a.order >= 95) { try { a.fn(0); } catch (_) {} }
    }
  }
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  CBZ.renderer.render(CBZ.scene, camera);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:6px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:52px;left:22px;padding:4px 10px;border-radius:7px;background:rgba(10,16,23,.68);font-size:20px;font-weight:800;letter-spacing:-.015em;max-width:740px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:22px;padding:6px 10px;border-radius:7px;background:rgba(10,16,23,.62);color:#e4eef6;font-size:11.5px;font-weight:550;max-width:700px;line-height:1.4";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}=${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;bottom:20px;left:22px;padding:7px 11px;border-radius:7px;background:rgba(10,16,23,.84);font:600 12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#dce8f2";
  return { ok: true, facts };
}

export default {
  id: "beach-sunbathers-fix",
  title: "Gang City Beach — Sunbather Shot Pop-Up, Fake Shadows & Beach Pellets",
  description: "Fixes fake blob shadows under lying/shot beach sunbathers, prevents lying sunbathers from popping instantly to standing when shot, and cleans up the dark pellet-like clutter on the Gang City beach.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageBeachFix,
};
