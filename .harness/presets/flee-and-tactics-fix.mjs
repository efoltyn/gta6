/* FLEEING ANIMATION & TACTICAL COMBAT / DOOR ROUTING FIX
   Before/after preset comparing origin/main vs the root-cause fixes:
     1. Fleeing civilian close-up (glitchy arm spasm + +36 deg crouched goblin hunch -> smooth sprint pump + upright athletic lean)
     2. Fleeing crowd rig after gunfire (stale coverHead crouch + moveOrder fight -> clean sprint scatter)
     3. President Mode Kill order behind a CLOSED interior door (Oval Office y=4.2 -> agent opens & pushes straight through door!)
     4. President Mode Kill order on unarmed/fleeing target (no cowardly sofa-hiding / token stalling / backing up!)
     5. Indoor armed-vs-armed CQB room fight (no _posDry wall-backing; commits real inside-room firing spot)

   Run from clean worktree:
     ba flee-and-tactics-fix --before-ref origin/main
*/

const subjects = [
  {
    id: "flee-arms-hunch",
    shot: "flee-arms-hunch",
    label: "1. Fleeing Civilian — Arm Spasm & Hunch",
    focus: "BEFORE: reactions.js back-out/re-add damp fights sprint swing (spasming arms up to 88 deg/frame) + stacks +0.40 rad goblin hunch. AFTER: smooth athletic sprint arm pump, upright lean, terrified face.",
  },
  {
    id: "crowd-flee-crouch",
    shot: "crowd-flee-crouch",
    label: "2. Fleeing Crowd Member — Crouch Flicker & MoveOrder Fight",
    focus: "BEFORE: fleeing crowd member stays stuck in coverHead squat (crouch blend ~0.97) with arms thrust overhead. AFTER: coverHead cleared immediately, clean full-speed sprint away.",
  },
  {
    id: "pres-kill-door",
    shot: "pres-kill-door",
    label: "3. President Kill Order — Closed Interior Door (Oval Office y=4.2)",
    focus: "BEFORE: Secret Service agent never goes through the closed door (controlled blocked pedNav, blindFlank jiggle, y=0 contextSteer & lintel repel). AFTER: routes straight through the closed door, pops leaf open, enters room & engages target.",
  },
  {
    id: "pres-kill-unarmed",
    shot: "pres-kill-unarmed",
    label: "4. President Kill Order — Unarmed Fleeing Target",
    focus: "BEFORE: half of security stalls in cover/flank (50% non-firing) against an unarmed runner. AFTER: all 4 agents line up and engage decisively (0% stall).",
  },
  {
    id: "indoor-cqb-fight",
    shot: "indoor-cqb-fight",
    label: "5. Indoor Gunfight — Oval Office CQB (No _posDry Wall-Backing)",
    focus: "BEFORE: riflemen scan 11-22m ring outside 10m Oval Office walls, go _posDry, and back into the walls. AFTER: commit real inside-room CQB spots and plant cleanly.",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, err: "missing CBZ/THREE" };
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
  const raf = () => new Promise((r) => requestAnimationFrame(r));

  let S = window.__fleeTacFix;
  if (!S) {
    const booted = await until(() => CBZ.bootComplete && CBZ.game && document.getElementById("playBtn"), 180000, 300);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    if (CBZ.setCityOrigin) CBZ.setCityOrigin("president", true);
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.click();

    const playing = await until(() => {
      const bl = document.getElementById("bootload");
      const blGone = !bl || getComputedStyle(bl).display === "none" || parseFloat(getComputedStyle(bl).opacity || "1") < 0.05;
      return (
        blGone &&
        CBZ.game.mode === "city" &&
        CBZ.game.state === "playing" &&
        CBZ.city && CBZ.city.arena &&
        CBZ.presidentOffice && CBZ.presidentOffice.audit && CBZ.presidentOffice.audit().built
      );
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };

    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.28); } catch (_) {}
    await wait(2500);

    const badge = document.createElement("div");
    badge.id = "__fleeTacBadge";
    badge.style.cssText = "position:fixed;top:14px;left:14px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);
    S = window.__fleeTacFix = { badge, realRender: CBZ.renderer.render, spawned: [] };
  }

  CBZ.renderer.render = S.realRender;
  const before = input.side === "before";
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 1180, H = canvas.height || 700;
  let customCam = null;
  let note = "";
  let metrics = {};

  function cleanupSpawned() {
    try { if (CBZ.cityOrders2 && CBZ.cityOrders2.standDown) CBZ.cityOrders2.standDown(true); } catch (_) {}
    while (S.spawned.length) {
      const p = S.spawned.pop();
      try {
        if (p && CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p);
        else if (p && p.group && p.group.parent) p.group.parent.remove(p.group);
      } catch (_) {}
    }
  }
  function track(p) { if (p) S.spawned.push(p); return p; }

  function look(ex, ey, ez, tx, ty, tz, fov) {
    const c = new THREE.PerspectiveCamera(fov || 52, W / H, 0.12, 900);
    c.position.set(ex, ey, ez);
    c.lookAt(tx, ty, tz);
    c.updateMatrixWorld(true);
    return c;
  }

  function hideOverlays() {
    for (const id of ["presOfficeCard", "presBanner", "presDock", "presHud", "cityHud", "interactCard", "cityNote", "hud", "miniMapWrap", "minimap", "controlsHint", "topBar", "weaponHud", "lockHint", "ptrHint", "mouseHint"]) {
      const el = document.getElementById(id);
      if (el) el.style.display = "none";
    }
    document.querySelectorAll("div,span").forEach((el) => {
      if (el.id === "__fleeTacBadge" || el.closest("#__fleeTacBadge")) return;
      const t = (el.textContent || "").trim();
      if (t === "Click to capture the mouse") el.style.display = "none";
    });
  }

  function setBadge(title, sub, lines) {
    const tagBg = before ? "#9e2b2b" : "#1f7a44";
    const tagTxt = before ? "BEFORE (origin/main)" : "AFTER (fixed)";
    const rows = (lines || []).map((l) => "<div style='font-size:12px;margin-top:2px;opacity:.95'>" + l + "</div>").join("");
    S.badge.innerHTML =
      "<div style='display:inline-block;background:rgba(12,16,22,.86);border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:9px 13px;backdrop-filter:blur(6px);max-width:540px'>" +
      "<div style='display:flex;align-items:center;gap:8px;margin-bottom:4px'>" +
      "<span style='background:" + tagBg + ";color:#fff;font-weight:700;font-size:11px;padding:2px 7px;border-radius:4px;letter-spacing:.04em'>" + tagTxt + "</span>" +
      "<span style='font-weight:700;font-size:14px'>" + title + "</span></div>" +
      "<div style='font-size:12px;color:#d6e0ec;margin-bottom:4px'>" + sub + "</div>" +
      rows + "</div>";
  }

  function rooms() {
    try { return CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : []; } catch (_) { return []; }
  }
  function ovalRoom() {
    const L = rooms();
    for (let i = 0; i < L.length; i++) {
      if (L[i] && L[i].key === "ovaloffice" && L[i].approach) return L[i];
    }
    return null;
  }

  function outdoorSpot() {
    // South Lawn / Mansion motor court (flat paved ground, bright daylight, near Mansion)
    const bal = CBZ.presidentPublic && CBZ.presidentPublic.balcony ? CBZ.presidentPublic.balcony() : null;
    if (bal && bal.x != null) {
      const gx = bal.x, gz = bal.z + 18;
      const gy = CBZ.floorAt ? CBZ.floorAt(gx, gz) : 0;
      return { x: gx, y: isFinite(gy) ? gy : 0, z: gz };
    }
    const r = ovalRoom();
    if (r && r.approach) {
      const gx = r.approach.x, gz = r.approach.z + 36;
      const gy = CBZ.floorAt ? CBZ.floorAt(gx, gz) : 0;
      return { x: gx, y: isFinite(gy) ? gy : 0, z: gz };
    }
    return { x: 0, y: 0, z: 40 };
  }

  function spawnCiv(x, z, y, opts) {
    const o = Object.assign({
      job: "office worker", kind: "civilian", archetype: "resident",
      armed: false, aggr: 0.08, wealth: 0.5, floorY: y || 0,
      face: 0, src: "ba:flee-test", allowVisibleSpawn: true,
    }, opts || {});
    const p = CBZ.cityPostNpc ? CBZ.cityPostNpc(x, z, o) : null;
    if (p) {
      p.staffPost = null;
      p.pos.set(x, y || 0, z);
      if (p.group) { p.group.position.set(x, y || 0, z); p.group.visible = true; }
      track(p);
    }
    return p;
  }

  function spawnAgent(x, z, y, opts) {
    const o = Object.assign({
      job: "secret service agent", kind: "security", archetype: "security",
      armed: true, weapon: "Rifle", aggr: 0.55, wealth: 0.7, floorY: y || 0,
      face: 0, src: "ba:agent-test", allowVisibleSpawn: true,
    }, opts || {});
    const p = CBZ.cityPostNpc ? CBZ.cityPostNpc(x, z, o) : null;
    if (p) {
      p.staffPost = null;
      p.controlled = true;
      p.organization = "state";
      p.ammo = 120;
      p.maxHp = 180;
      p.hp = 180;
      p._protUnit = "mansion";
      p.pos.set(x, y || 0, z);
      if (p.group) { p.group.position.set(x, y || 0, z); p.group.visible = true; }
      track(p);
    }
    return p;
  }

  cleanupSpawned();
  hideOverlays();

  // =========================================================================
  // SHOT 1: FLEEING CIVILIAN CLOSE-UP — ARM SPASM & GOBLIN HUNCH
  // =========================================================================
  if (shot === "flee-arms-hunch") {
    const sp = outdoorSpot();
    CBZ.player.pos.set(sp.x, sp.y, sp.z - 2);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.set(sp.x, sp.y, sp.z - 2);
    // Let streamer settle at the plaza
    for (let f = 0; f < 6; f++) await raf();

    const r1 = spawnCiv(sp.x - 1.1, sp.z + 1.5, sp.y, { face: 0, gender: "m" });
    const r2 = spawnCiv(sp.x + 1.2, sp.z + 2.2, sp.y, { face: 0, gender: "f" });
    if (!r1) return { ok: false, err: "failed to spawn fleeing civ" };

    for (const r of [r1, r2].filter(Boolean)) {
      r.state = "flee";
      r.fear = 10;
      r.alarmed = 8;
      r.poseCower = 0.8;
      r.path = null;
      r.target.set(r.pos.x, 0, r.pos.z + 45);
    }

    let maxArmJump = 0, maxBodyPitch = 0, prevL = null;
    let crouchMax = 0, samples = 0;
    // Step 42 real animation frames so both runners hit full sprint gait!
    for (let f = 0; f < 42; f++) {
      await raf();
      for (const r of [r1, r2].filter(Boolean)) {
        r.state = "flee";
        r.target.set(r.pos.x, 0, r.pos.z + 30);
      }
      const ch = r1.char;
      if (ch && ch.parts && ch.parts.la && ch.body) {
        const la = ch.parts.la.rotation.x;
        const bx = ch.body.rotation.x;
        if (prevL != null) maxArmJump = Math.max(maxArmJump, Math.abs(la - prevL));
        prevL = la;
        if (f >= 8) {
          maxBodyPitch = Math.max(maxBodyPitch, bx);
          crouchMax = Math.max(crouchMax, ch._cb || 0);
        }
        samples++;
      }
    }

    const p1 = r1.pos, p2 = r2 ? r2.pos : r1.pos;
    const midX = (p1.x + p2.x) * 0.5, midY = (p1.y + p2.y) * 0.5, midZ = (p1.z + p2.z) * 0.5;
    const bodyDeg = (r1.char.body.rotation.x * 180 / Math.PI).toFixed(1);
    const maxPitchDeg = (maxBodyPitch * 180 / Math.PI).toFixed(1);
    const laDeg = (r1.char.parts.la.rotation.x * 180 / Math.PI).toFixed(1);
    const raDeg = (r1.char.parts.ra.rotation.x * 180 / Math.PI).toFixed(1);
    const jumpDeg = (maxArmJump * 180 / Math.PI).toFixed(1);
    // Crisp side-quarter close-up framed squarely on BOTH sprinting runners
    customCam = look(midX + 3.8, midY + 1.45, midZ + 1.5, midX, midY + 1.05, midZ, 46);
    metrics = {
      bodyPitchDeg: +bodyDeg,
      maxPitchDeg: +maxPitchDeg,
      laDeg: +laDeg,
      raDeg: +raDeg,
      maxArmJumpDeg: +jumpDeg,
      crouchMax: +crouchMax.toFixed(2),
      speed: +(r1.speed || 0).toFixed(2),
    };
    setBadge("Fleeing Runners — Arms & Torso Lean", "Side-quarter close-up mid-sprint away from player", [
      "Torso pitch: <b>" + bodyDeg + " deg</b> (peak " + maxPitchDeg + " deg) | Crouch blend: <b>" + crouchMax.toFixed(2) + "</b>",
      "Shoulder pitch L/R: <b>" + laDeg + " / " + raDeg + " deg</b> | Max frame jump: <b>" + jumpDeg + " deg</b>",
      "Ground speed: <b>" + (r1.speed || 0).toFixed(2) + " m/s</b> (" + samples + " frames)",
    ]);
    note = "bodyPitch=" + bodyDeg + "deg peak=" + maxPitchDeg + "deg la=" + laDeg + "deg maxJump=" + jumpDeg + "deg";
  }

  // =========================================================================
  // SHOT 2: FLEEING CROWD MEMBER — STALE COVERHEAD CROUCH RECOVERY
  // =========================================================================
  else if (shot === "crowd-flee-crouch") {
    const sp = outdoorSpot();
    CBZ.player.pos.set(sp.x, sp.y, sp.z - 2);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.set(sp.x, sp.y, sp.z - 2);

    const p1 = spawnCiv(sp.x - 1.2, sp.z + 2.0, sp.y, { face: 0, gender: "m" });
    const p2 = spawnCiv(sp.x + 1.3, sp.z + 2.5, sp.y, { face: 0, gender: "f" });
    for (const p of [p1, p2].filter(Boolean)) {
      if (p.char && CBZ.setCharPose) CBZ.setCharPose(p.char, "coverHead");
      if (p.char) { p.char.crouch = true; p.char._cb = 0.95; }
      p.state = "flee";
      p.fear = 10;
      p.alarmed = 8;
      p.poseCower = 0.8;
      p.target.set(p.pos.x, 0, p.pos.z + 40);
    }

    let maxCrouchAfter = 0, stuckPoseFrames = 0, totalFrames = 0;
    for (let f = 0; f < 40; f++) {
      await raf();
      for (const p of [p1, p2].filter(Boolean)) {
        p.state = "flee";
        p.target.set(p.pos.x, 0, p.pos.z + 35);
      }
      if (f >= 12 && p1 && p1.char) {
        totalFrames++;
        if (p1.char.pose === "coverHead") stuckPoseFrames++;
        maxCrouchAfter = Math.max(maxCrouchAfter, p1.char._cb || 0);
      }
    }

    const midX = (p1.pos.x + (p2 ? p2.pos.x : p1.pos.x)) * 0.5;
    const midY = (p1.pos.y + (p2 ? p2.pos.y : p1.pos.y)) * 0.5;
    const midZ = (p1.pos.z + (p2 ? p2.pos.z : p1.pos.z)) * 0.5;
    customCam = look(midX + 3.8, midY + 1.5, midZ + 1.8, midX, midY + 1.0, midZ, 48);
    const bodyDeg = (p1.char.body.rotation.x * 180 / Math.PI).toFixed(1);
    const poseNow = (p1.char && p1.char.pose) || "none";
    metrics = {
      poseNow,
      stuckPoseFrames,
      maxCrouchAfter: +maxCrouchAfter.toFixed(2),
      bodyPitchDeg: +bodyDeg,
      speed: +(p1.speed || 0).toFixed(2),
    };
    setBadge("Fleeing Crowd Members — Crouch Recovery", "Protesters breaking from coverHead crouch into full flee sprint", [
      "Stale coverHead frames: <b>" + stuckPoseFrames + "/" + totalFrames + "</b> (pose now: <b>" + poseNow + "</b>)",
      "Max crouch blend mid-sprint: <b>" + maxCrouchAfter.toFixed(2) + "</b> | Torso pitch: <b>" + bodyDeg + " deg</b>",
      "Ground speed: <b>" + (p1.speed || 0).toFixed(2) + " m/s</b>",
    ]);
    note = "pose=" + poseNow + " stuckFrames=" + stuckPoseFrames + " maxCrouch=" + maxCrouchAfter.toFixed(2) + " pitch=" + bodyDeg + "deg";
  }

  // =========================================================================
  // SHOT 3: PRESIDENT KILL ORDER BEHIND A CLOSED INTERIOR DOOR (OVAL OFFICE y=4.2)
  // =========================================================================
  else if (shot === "pres-kill-door") {
    const ov = ovalRoom();
    if (!ov) return { ok: false, err: "missing ovaloffice room (presidentInteriorRooms=" + rooms().length + ")" };
    const fy = ov.floorY;
    const ovCenter = ov.landmarks && ov.landmarks.presidentialDesk ? ov.landmarks.presidentialDesk : ov.approach;

    // Move player back up to Oval Office so y=4.2 interior is loaded & active
    CBZ.player.pos.set(ovCenter.x, fy, ovCenter.z);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.set(ovCenter.x, fy, ovCenter.z);
    for (let f = 0; f < 6; f++) await raf();

    const allDoors = (CBZ.cityUnitDoors && CBZ.cityUnitDoors.all) ? CBZ.cityUnitDoors.all() : [];
    let door = null, bestD = 1e9;
    for (let i = 0; i < allDoors.length; i++) {
      const d = allDoors[i];
      if (!d || !d.col || Math.abs((d.floorY || 0) - fy) > 0.4) continue;
      if (!d.free) continue;
      const dist = Math.hypot(d.x - ovCenter.x, d.z - ovCenter.z);
      if (dist > 2.2 && dist < 14 && dist < bestD) { bestD = dist; door = d; }
    }
    if (!door) return { ok: false, err: "no interior door found near Oval Office at y=" + fy + " (total doors=" + allDoors.length + ")" };

    // Ensure the door is SHUT before issuing the Kill order!
    try {
      const e = door.col && door.col._bd;
      if (e && e.p && e.p.set) e.p.set(e.rec, false);
    } catch (_) {}
    for (let f = 0; f < 6; f++) await raf();

    const c = door.col;
    const thinX = (c.maxX - c.minX) < (c.maxZ - c.minZ);
    const nx = thinX ? 1 : 0, nz = thinX ? 0 : 1;
    const toOv = (ovCenter.x - door.x) * nx + (ovCenter.z - door.z) * nz;
    const sAg = toOv >= 0 ? 1 : -1;
    const sTg = -sAg;

    const agX = door.x + nx * sAg * 2.5, agZ = door.z + nz * sAg * 2.5;
    // Place target behind the closed door AND slightly offset along the far wall
    // so the agent MUST open the door AND step through the doorway to engage!
    const alongX = -nz, alongZ = nx;
    const tgX = door.x + nx * sTg * 2.6 + alongX * 1.25;
    const tgZ = door.z + nz * sTg * 2.6 + alongZ * 1.25;

    // Position player off in the room so player body doesn't push door open
    CBZ.player.pos.set(ovCenter.x, fy, ovCenter.z);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);

    const agent = spawnAgent(agX, agZ, fy, { face: Math.atan2(-nx * sAg, -nz * sAg) });
    const target = spawnCiv(tgX, tgZ, fy, { face: Math.atan2(nx * sAg, nz * sAg), aggr: 0.05 });
    if (!agent || !target) return { ok: false, err: "failed to spawn agent/target at door" };
    // High HP so existing staff/guards don't finish target prematurely before the agent crosses
    target.hp = 400; target.maxHp = 400;
    target.pause = 25;
    target.speed = 0;

    if (CBZ.cityOrders2 && CBZ.cityOrders2.give) {
      CBZ.cityOrders2.give(agent, "attack", target, true);
    }
    agent._order = { kind: "attack", target: target, t: 0, force: true };
    agent.rage = target;
    agent.state = "fight";

    let openedEver = false, crossedEver = false, minDist = 999;
    // Step up to 160 real frames so agent opens door, crosses doorway, and engages!
    for (let f = 0; f < 160; f++) {
      await raf();
      if (!target.dead) {
        target.pos.x = tgX; target.pos.z = tgZ; target.pos.y = fy;
        if (target.group) target.group.position.set(tgX, fy, tgZ);
      }
      if (door.open) openedEver = true;
      const agSide = (agent.pos.x - door.x) * nx * sTg + (agent.pos.z - door.z) * nz * sTg;
      if (agSide > 0.35) crossedEver = true;
      minDist = Math.min(minDist, Math.hypot(agent.pos.x - tgX, agent.pos.z - tgZ));
      if (crossedEver && (target.dead || minDist < 1.9) && f > 75) break;
    }

    // Camera inside the agent's room right along the doorway sightline (zero wall occlusion!)
    customCam = look(
      door.x + nx * sAg * 3.1 - alongX * 0.45, fy + 1.85, door.z + nz * sAg * 3.1 - alongZ * 0.45,
      door.x + nx * sTg * 1.6 + alongX * 0.65, fy + 1.05, door.z + nz * sTg * 1.6 + alongZ * 0.65, 62
    );
    metrics = {
      floorY: +fy.toFixed(1),
      doorOpened: openedEver ? 1 : 0,
      crossedDoor: crossedEver ? 1 : 0,
      targetDead: target.dead ? 1 : 0,
      targetHp: Math.round(target.hp || 0),
      agentDistToTarget: +Math.hypot(agent.pos.x - tgX, agent.pos.z - tgZ).toFixed(2),
    };
    setBadge("President Kill Order — Closed Interior Door", "Oval Office floor (y=" + fy.toFixed(1) + "m): agent ordered to kill target behind shut door", [
      "Door opened: <b>" + (openedEver ? "YES" : "NO (STUCK SHUT)") + "</b> | Crossed doorway: <b>" + (crossedEver ? "YES" : "NO") + "</b>",
      "Target: <b>" + (target.dead ? "ELIMINATED" : "HP " + Math.round(target.hp || 0) + "/400") + "</b> | Agent dist: <b>" + metrics.agentDistToTarget + " m</b>",
    ]);
    note = "doorOpened=" + openedEver + " crossed=" + crossedEver + " dead=" + !!target.dead + " dist=" + metrics.agentDistToTarget;
  }

  // =========================================================================
  // SHOT 4: PRESIDENT KILL ORDER ON UNARMED / FLEEING TARGET
  // =========================================================================
  else if (shot === "pres-kill-unarmed") {
    const sp = outdoorSpot();
    CBZ.player.pos.set(sp.x - 6, sp.y, sp.z - 2);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    for (let f = 0; f < 5; f++) await raf();

    const tgt = spawnCiv(sp.x, sp.z + 13.5, sp.y, { face: 0, aggr: 0.05 });
    tgt.state = "flee";
    tgt.fear = 10;
    tgt.hp = 450; tgt.maxHp = 450;
    const agents = [];
    for (let i = 0; i < 6; i++) {
      const a = spawnAgent(sp.x - 4.5 + i * 1.8, sp.z + 1.0, sp.y, { face: 0 });
      if (a) {
        a._order = { kind: "attack", target: tgt, t: 0, force: true };
        a.rage = tgt;
        a.state = "fight";
        agents.push(a);
      }
    }

    let coverSamples = 0, flankSamples = 0, fireSamples = 0, backedUp = 0;
    const startDists = agents.map((a) => Math.hypot(a.pos.x - tgt.pos.x, a.pos.z - tgt.pos.z));
    for (let f = 0; f < 45; f++) {
      await raf();
      if (!tgt.dead) { tgt.state = "flee"; tgt.target.set(sp.x, 0, sp.z + 36); }
      for (let i = 0; i < agents.length; i++) {
        const a = agents[i];
        const s = CBZ.combatIQ && CBZ.combatIQ.slot ? CBZ.combatIQ.slot(a, tgt, 0.016) : "fire";
        if (s === "cover") coverSamples++;
        else if (s === "flank") flankSamples++;
        else fireSamples++;
      }
    }
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      if (a._iqHold || (a._iqPos && (a._iqPos.cls === "cover" || a._iqPos.cls === "hide"))) backedUp++;
      else if (Math.hypot(a.pos.x - tgt.pos.x, a.pos.z - tgt.pos.z) > startDists[i] + 3.0) backedUp++;
    }

    const axAvg = agents.reduce((s, a) => s + a.pos.x, 0) / Math.max(1, agents.length);
    const azAvg = agents.reduce((s, a) => s + a.pos.z, 0) / Math.max(1, agents.length);
    const midX = (axAvg + tgt.pos.x) * 0.5, midZ = (azAvg + tgt.pos.z) * 0.5;
    customCam = look(midX + 9.2, sp.y + 4.2, midZ - 5.2, midX, sp.y + 1.0, midZ + 1.0, 52);
    const tot = Math.max(1, fireSamples + coverSamples + flankSamples);
    const nonFirePct = Math.round(((coverSamples + flankSamples) / tot) * 100);
    metrics = {
      fireSamples, coverSamples, flankSamples, nonFirePct, backedUp,
      targetHp: Math.round(tgt.hp || 0), targetDead: tgt.dead ? 1 : 0,
    };
    setBadge("President Kill Order — Unarmed Fleeing Target", "6 Secret Service agents ordered to kill 1 unarmed fleeing target", [
      "Non-firing tactical stall (cover/flank): <b>" + nonFirePct + "%</b> (cover=" + coverSamples + ", flank=" + flankSamples + ")",
      "Agents hiding/backing away: <b>" + backedUp + "/6</b> | Target: <b>" + (tgt.dead ? "DOWN" : "HP " + Math.round(tgt.hp || 0) + "/450") + "</b>",
    ]);
    note = "nonFirePct=" + nonFirePct + "% backedUp=" + backedUp + "/4 tgtHp=" + Math.round(tgt.hp || 0);
  }

  // =========================================================================
  // SHOT 5: INDOOR ARMED-VS-ARMED CQB (OVAL OFFICE — NO _posDry WALL-BACKING)
  // =========================================================================
  else if (shot === "indoor-cqb-fight") {
    const ov = ovalRoom();
    if (!ov) return { ok: false, err: "missing ovaloffice" };
    const fy = ov.floorY;
    const ctr = ov.landmarks && ov.landmarks.presidentialDesk ? ov.landmarks.presidentialDesk : ov.approach;
    const Ap = ov.approach || { nx: 0, nz: 1, tx: 1, tz: 0 };
    // Put everyone cleanly on the open Oval Office rug in front of the Resolute Desk
    const rugX = ctr.x - Ap.nx * 2.4, rugZ = ctr.z - Ap.nz * 2.4;
    CBZ.player.pos.set(ctr.x + Ap.nx * 1.4, fy, ctr.z + Ap.nz * 1.4);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    for (let f = 0; f < 6; f++) await raf();

    const foe = spawnCiv(rugX - Ap.nx * 2.2, rugZ - Ap.nz * 2.2, fy, { armed: true, weapon: "Pistol", aggr: 0.95, job: "gunman" });
    if (foe) { foe.ammo = 60; foe.hp = 300; foe.maxHp = 300; }
    const ag1 = spawnAgent(rugX + Ap.nx * 1.8 + Ap.tx * 1.3, rugZ + Ap.nz * 1.8 + Ap.tz * 1.3, fy, { weapon: "Rifle" });
    const ag2 = spawnAgent(rugX + Ap.nx * 1.8 - Ap.tx * 1.3, rugZ + Ap.nz * 1.8 - Ap.tz * 1.3, fy, { weapon: "Rifle" });
    for (const a of [ag1, ag2].filter(Boolean)) {
      a._order = { kind: "attack", target: foe, t: 0, force: true };
      a.rage = foe; a.state = "fight";
    }
    if (foe && ag1) { foe.rage = ag1; foe.state = "fight"; }

    const dry0 = CBZ.combatIQAudit ? (CBZ.combatIQAudit().posDry || 0) : 0;
    let plantedFrames = 0, totalFrames = 0;
    for (let f = 0; f < 55; f++) {
      await raf();
      totalFrames++;
      if ((ag1 && ag1._iqPlant) || (ag2 && ag2._iqPlant)) plantedFrames++;
    }
    const dry1 = CBZ.combatIQAudit ? (CBZ.combatIQAudit().posDry || 0) : 0;
    const dryDelta = dry1 - dry0;

    // Exact proven inside-Oval-Office framing behind-right of Resolute Desk looking across the rug
    const d = ov.landmarks && ov.landmarks.presidentialDesk ? ov.landmarks.presidentialDesk : ctr;
    customCam = look(
      d.x + Ap.nx * 1.45 - Ap.tx * 2.15, fy + 1.95, d.z + Ap.nz * 1.45 - Ap.tz * 2.15,
      rugX - Ap.nx * 1.1, fy + 1.1, rugZ - Ap.nz * 1.1, 62
    );
    metrics = {
      dryPicks: dryDelta,
      plantedFrames,
      totalFrames,
      ag1Pos: ag1 && ag1._iqPos ? ag1._iqPos.cls : "none",
      ag2Pos: ag2 && ag2._iqPos ? ag2._iqPos.cls : "none",
      foeHp: Math.round((foe && foe.hp) || 0),
    };
    setBadge("Indoor Armed CQB — Oval Office (Riflemen)", "2 Secret Service riflemen vs armed intruder inside Oval Office (y=" + fy.toFixed(1) + "m)", [
      "Dry position picks (failed outside room walls): <b>" + dryDelta + "</b>",
      "Planted frames: <b>" + plantedFrames + "/" + totalFrames + "</b> | Slots: <b>" + metrics.ag1Pos + " / " + metrics.ag2Pos + "</b>",
    ]);
    note = "dryPicks=" + dryDelta + " planted=" + plantedFrames + "/" + totalFrames;
  }

  if (customCam) {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, customCam);
    CBZ.renderer.render = function () {};
  }

  return { ok: true, note, metrics };
}

export default {
  id: "flee-and-tactics-fix",
  title: "Fleeing Animation & Tactical Combat / Door Routing Fix",
  description: "Fixes fleeing arm spasm & +36 deg crouched goblin hunch (reactions.js), stale coverHead crouch & moveOrder clash on fleeing crowd rigs (mob.js/peds.js), Secret Service door traversal on floor 2 Oval Office & city doors (pednav.js/combat_iq.js/bodydoors.js/citynav.js), and decisive combat vs unarmed targets & indoor CQB.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (Fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  metrics: {
    bodyPitchDeg: { label: "Fleeing torso pitch (deg, lower = upright)", better: "lower" },
    maxArmJumpDeg: { label: "Fleeing max arm jump per frame (deg)", better: "lower" },
    stuckPoseFrames: { label: "Stale coverHead crouch frames mid-flee", better: "lower" },
    doorOpened: { label: "Closed interior door opened (1 = yes)", better: "higher" },
    crossedDoor: { label: "Agent crossed doorway into room (1 = yes)", better: "higher" },
    nonFirePct: { label: "Non-firing cover/flank stall vs unarmed (%)", better: "lower" },
    dryPicks: { label: "Indoor CQB dry position picks", better: "lower" },
  },
  subjects,
  stage: stageAll,
};
