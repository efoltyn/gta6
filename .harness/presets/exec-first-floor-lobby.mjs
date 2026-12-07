/* EXECUTIVE BUILDING (THE SPIRE) — 1ST FLOOR ELEVATOR LOBBY VISUAL DIAGNOSTIC & BA PRESET
   Photographs the Spire Mega-Tower ground-floor residents' lobby around the elevator
   from multiple angles:
     1. Stepping out of the ground-floor elevator into the lobby
     2. Inside the lobby looking at the seating lounge (sofa, armchairs, coffee table, planters)
     3. Inside the lobby looking at the concierge desk, chair & glass doorway
     4. From the Spire car deck / hangar looking across at the lobby glass wall & walkway */

const subjects = [
  {
    id: "spire-lobby-from-elevator",
    label: "Executive Tower 1st Floor — Stepping Out of Elevator",
    shot: "from-elev",
    focus: "Standing just outside the Spire ground-floor elevator looking into the residents' lobby. BEFORE: mergeStill ignores furniture BufferGeometries whose scale was reset to (1,1,1) by applyShape, replacing every chair/sofa/table/tree part with giant 1m×1m×1m exploding cubes. AFTER: crisp, properly shaped furniture, glass lobby, concierge desk, and seating.",
  },
  {
    id: "spire-lobby-lounge",
    label: "Executive Tower 1st Floor — Lounge Seating & Planters",
    shot: "lounge",
    focus: "Close view of the lobby waiting area (sofa, coffee table, armchairs, mailboxes, and potted trees). BEFORE: giant 1m cube explosion covering the lounge and blocking the elevator hall. AFTER: clean rounded furniture, tapered planters, and realistic foliage.",
  },
  {
    id: "spire-lobby-concierge",
    label: "Executive Tower 1st Floor — Concierge Desk & Entry Door",
    shot: "concierge",
    focus: "Looking toward the concierge desk, task chair, and glass entrance door. BEFORE: task chair exploded into stacked 1m cubes and cluttered desk/door framing. AFTER: clean task chair, crisp desk joinery, and unobstructed glass doorway.",
  },
  {
    id: "spire-lobby-from-deck",
    label: "Executive Tower 1st Floor — View From Car Deck",
    shot: "from-deck",
    focus: "Looking back from the Spire parking/hangar deck toward the elevator lobby glass wall and walkway. BEFORE: giant 1m cube masses clipping through glass and filling the room. AFTER: clean architectural glazed lobby visible from the deck.",
  },
];

async function stageExecLobby(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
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
      if (child.id === "__execLobbyOverlay") continue;
      child.style.visibility = "hidden";
    }
  };
  const tick = (n) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (CBZ.player) { CBZ.player.hp = Math.max(CBZ.player.hp || 100, 95); CBZ.player.dead = false; }
      CBZ.stepSim(1 / 60);
    }
  };

  let S = window.__execLobbySeq;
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
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    if (CBZ.weather) { CBZ.weather.rain = 0; CBZ.weather.fog = 0; CBZ.weather.clouds = 0.2; }
    await wait(250);
    tick(60);

    const mega = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const lot = mega && mega.lot;
    const b = lot && lot.building;
    if (!b) return { ok: false, err: "no Spire mega-tower found" };

    // Move player to Spire ground floor and ensure the lift + lobby are built & visible
    CBZ.player.pos.set(b.ox, 0.2, b.oz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    if (CBZ.cityLiftBuild && !b.lift) try { CBZ.cityLiftBuild(lot); } catch (_) {}
    tick(30);

    const elevs = (CBZ.cityElevators && CBZ.cityElevators()) || [];
    const el = elevs.find((e) => e && (e.b === b || (e.b && e.b.group === b.group)));
    if (!el || !el.stops || !el.stops[0]) return { ok: false, err: "Spire elevator not built" };
    const st0 = el.stops[0];

    // Derive the exact lift-local basis (same as tower_lobby.js)
    const o0 = st0.pt(0, 0), oL = st0.pt(1, 0), oD = st0.pt(0, 1);
    const tx = oL.x - o0.x, tz = oL.z - o0.z;
    const nx = oD.x - o0.x, nz = oD.z - o0.z;
    const ld = b.localDoor || { x: 0, z: b.d / 2 };
    const sgn = (((b.ox + ld.x) - o0.x) * tx + ((b.oz + ld.z) - o0.z) * tz) >= 0 ? 1 : -1;
    const depToCentre = Math.abs((b.ox - o0.x) * nx + (b.oz - o0.z) * nz);
    const DD = Math.max(5.2, Math.min(7.4, depToCentre - 6.6));
    const fy = (Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;

    // Audit ONLY 1st-floor lobby shaped furniture (y < 3.5) against rendered lift-still geometry:
    // On BEFORE, mergeStill ignored m.geometry and stamped a 1x1x1 UNIT box (corners at ±0.5)
    // around m.position for every merged _furnShape mesh.
    const liftStillByMat = new Map();
    const floor1Shaped = [];
    let liftStillCount = 0;
    b.group.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      if (m.name === "lift-still") {
        liftStillCount++;
        const k = m.material ? m.material.uuid : "";
        if (!liftStillByMat.has(k)) liftStillByMat.set(k, []);
        liftStillByMat.get(k).push(m);
      }
      if (m.geometry._furnShape && m.position.y < fy + 3.2) {
        floor1Shaped.push(m);
      }
    });
    let badCubeCount = 0;
    for (const m of floor1Shaped) {
      if (m.visible !== false) continue;
      const mergedList = liftStillByMat.get(m.material ? m.material.uuid : "") || [];
      const px = m.position.x, py = m.position.y, pz = m.position.z;
      let hasPlus = false, hasMinus = false;
      for (const mm of mergedList) {
        const pa = mm.geometry && mm.geometry.attributes && mm.geometry.attributes.position;
        if (!pa) continue;
        const arr = pa.array;
        for (let i = 0; i < arr.length; i += 3) {
          const dx = arr[i] - px, dy = arr[i + 1] - py, dz = arr[i + 2] - pz;
          if (!hasPlus && Math.abs(dx - 0.5) < 0.002 && Math.abs(dy - 0.5) < 0.002 && Math.abs(dz - 0.5) < 0.002) hasPlus = true;
          if (!hasMinus && Math.abs(dx + 0.5) < 0.002 && Math.abs(dy + 0.5) < 0.002 && Math.abs(dz + 0.5) < 0.002) hasMinus = true;
          if (hasPlus && hasMinus) break;
        }
        if (hasPlus && hasMinus) break;
      }
      if (hasPlus && hasMinus) badCubeCount++;
    }
    const furnShapeMeshes = floor1Shaped.length;

    const overlay = document.createElement("div");
    overlay.id = "__execLobbyOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__execLobbySeq = { overlay, b, el, st0, sgn, DD, fy, badCubeCount, furnShapeMeshes, liftStillCount };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const sub = input.subject;
  const { b, st0, sgn, DD, fy } = S;
  const P = CBZ.player;
  const cam = CBZ.camera;
  cam.aspect = input.width / input.height;
  cam.fov = 66;
  cam.updateProjectionMatrix();

  // Keep player near the lobby so the lift/lobby proximity gate is open,
  // then hide the player mesh AFTER tick() so sim doesn't unhide it in front of the lens.
  const stand = st0.pt(0, st0.door + 1.0);
  P.pos.set(stand.x, fy + 0.04, stand.z);
  P.driving = false;
  tick(6);
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;

  let posPt, lookPt, camY = fy + 1.72, lookY = fy + 1.15;
  if (sub.shot === "from-elev") {
    posPt = st0.pt(0, st0.door + 0.25);
    lookPt = st0.pt(-sgn * 0.4, DD - 0.6);
    camY = fy + 1.72; lookY = fy + 1.05;
  } else if (sub.shot === "lounge") {
    posPt = st0.pt(sgn * 1.1, 2.3);
    lookPt = st0.pt(-sgn * 3.0, DD - 2.1);
    camY = fy + 1.75; lookY = fy + 0.95;
  } else if (sub.shot === "concierge") {
    posPt = st0.pt(-sgn * 1.4, 2.5);
    lookPt = st0.pt(sgn * 4.5, DD - 2.3);
    camY = fy + 1.72; lookY = fy + 1.05;
  } else {
    posPt = st0.pt(0, DD + 5.2);
    lookPt = st0.pt(0, 2.0);
    camY = fy + 1.85; lookY = fy + 1.15;
  }

  cam.position.set(posPt.x, camY, posPt.z);
  cam.lookAt(lookPt.x, lookY, lookPt.z);
  cam.updateMatrixWorld(true);
  if (typeof CBZ.sightPublish === "function") CBZ.sightPublish();
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  CBZ.renderer.render(CBZ.scene, cam);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:20px;left:24px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:56px;left:24px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:740px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:88px;left:26px;color:#d6e4ee;font-size:12px;font-weight:550;max-width:740px;line-height:1.4";
  const badgeColor = S.badCubeCount > 0 ? "#ff9b9b" : "#9fe8c3";
  q("facts").textContent = `corrupted1mCubes ${S.badCubeCount} · lobbyShapedParts ${S.furnShapeMeshes} · liftStillMeshes ${S.liftStillCount}`;
  q("facts").style.cssText = `position:absolute;right:24px;top:22px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:${badgeColor};text-align:right;background:rgba(0,0,0,.55);padding:5px 9px;border-radius:6px`;

  return {
    ok: true,
    cam: [+cam.position.x.toFixed(2), +cam.position.y.toFixed(2), +cam.position.z.toFixed(2)],
    metrics: {
      corrupted1mCubes: S.badCubeCount,
      shapedParts: S.furnShapeMeshes,
    },
  };
}

export default {
  id: "exec-first-floor-lobby",
  title: "Gang City: Executive Tower (Spire) 1st-Floor Elevator Lobby 3D Fix",
  description: "Fixes mergeStill smashing shaped furniture (chairs, sofa, armchairs, coffee table, potted trees) into giant 1m×1m×1m cubes inside the Spire ground-floor elevator lobby.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · FIXED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    corrupted1mCubes: { label: "Corrupted 1m Cube Parts", better: "lower" },
    shapedParts: { label: "Shaped Furniture Parts", better: "neutral" },
  },
  subjects,
  stage: stageExecLobby,
};
