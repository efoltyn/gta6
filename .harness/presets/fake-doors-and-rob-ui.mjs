/* FAKE DOORS, INVISIBLE SPIRE DOORS, ROBBERY UI OVERLAP & GUN STORE TAKE PROMPT — BA PRESET
   Covers all four user-reported issues side-by-side (BEFORE = origin/main vs AFTER = fixed):
     1. Executive Mode Spawn Building (The Spire) — Apartment unit door:
        BEFORE: batched placeholder stowed inside permanently invisible "cbz-hidden-bin",
                so the real 3D door leaf is invisible while "Kick in" still appears over empty air.
        AFTER:  cbz-hidden-bin unwrapped; solid 3D panelled apartment door visible in frame.
     2. The Golden Ace Casino — Cage Staff Door (Closed):
        BEFORE: fake dark box + handle glued onto a solid uninterrupted wall; no door prompt.
        AFTER:  real framed mahogany & gold panelled swinging door with "Cage Staff Door" prompt.
     3. The Golden Ace Casino — Cage Staff Door (Opened into Cage & Count Room):
        BEFORE: impenetrable solid wall with fake glued box.
        AFTER:  door swings inward into the cage and drops its collider, opening straight into the cage & count room.
     4. Robbing Jewelry Store Clerk (Third-Person Gunpoint):
        BEFORE: "ped:vendor:gp" misclassified as non-person + card ignores player screen silhouette, covering the player/clerk.
        AFTER:  #interact card cleanly clears both the player silhouette and the clerk (0 px overlap).
     5. Robbing Casino Cashier (Third-Person Gunpoint):
        BEFORE: #interact card overlaps the player/cashier during cage holdup.
        AFTER:  #interact card cleanly clears both the player silhouette and Cage. Okafor (0 px overlap).
     6. Gun Store — Taking a Gun off the Wall:
        BEFORE: gunstore slots omitted `ay`, so anchorOf()+cardAnchor() added +1.05m and floated [E] Take near the ceiling.
        AFTER:  explicit gun height `ay` & compact `ar` keep [E] Take tight next to the gun without blocking it.
*/

const subjects = [
  {
    id: "spire-apt-door",
    label: "Executive Tower (The Spire) — Apartment Door & Kick Prompt",
    shot: "spire-apt-door",
    focus: "Standing in an apartment corridor of the Executive Mode spawn building (The Spire) facing a locked unit doorway. BEFORE: door leaf mounts inside invisible cbz-hidden-bin so there is NO door in the doorway while Kick in still appears over empty air. AFTER: real 3D panelled wooden door with brass handle stands solidly in the frame.",
  },
  {
    id: "casino-cage-door-closed",
    label: "Casino — Cage Staff Door (Closed + Prompt)",
    shot: "casino-cage-door-closed",
    focus: "Standing beside the cashier cage inside The Golden Ace Casino. BEFORE: fake static slab glued onto a solid uninterrupted wall with no interaction. AFTER: real framed mahogany & brass swinging door with live Cage Staff Door / Kick in prompt.",
  },
  {
    id: "casino-cage-door-open",
    label: "Casino — Cage Staff Door Opened Into Cage & Count Room",
    shot: "casino-cage-door-open",
    focus: "After opening the Casino Cage Staff Door. BEFORE: solid wall remains sealed; fake door cannot open. AFTER: door swings inward into the cage, collider clears, and the walkway opens straight into the cashier cage & count room.",
  },
  {
    id: "rob-jewelry-clerk",
    label: "Robbing Jewelry Store Clerk — Interaction Card Never Covers Player",
    shot: "rob-jewelry-clerk",
    focus: "Third-person gunpoint holdup inside the Jewelry Store facing the clerk across the counter. BEFORE: vendor:gunpoint card centers/overlaps across the player/clerk. AFTER: card sits cleanly off both the player and clerk (0 px overlap).",
  },
  {
    id: "rob-casino-cashier",
    label: "Robbing Casino Cashier — Interaction Card Never Covers Player",
    shot: "rob-casino-cashier",
    focus: "Third-person gunpoint holdup at The Golden Ace cashier cage facing Cage. Okafor. BEFORE: interaction options overlap the player/cashier. AFTER: interaction card cleanly avoids both the player and cashier (0 px overlap).",
  },
  {
    id: "gunstore-take-gun",
    label: "Gun Store — Take Button Positioned Near Gun (Not High Above)",
    shot: "gunstore-take-gun",
    focus: "Looking at a displayed gun inside the Gun Store to steal/take it. BEFORE: anchorOf() + cardAnchor() add +1.05m above the gun so [E] Take floats super high near the ceiling. AFTER: [E] Take sits tight next to the gun without blocking it.",
  },
];

async function stageFakeDoorsAndRobUI(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };

  const overlapArea = (a, b) => {
    if (!a || !b) return 0;
    const x = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    const y = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    return x > 0 && y > 0 ? Math.round(x * y) : 0;
  };
  const projectPoint = (cam, x, y, z, w, h) => {
    const v = new T.Vector3(x, y, z);
    const c = v.clone().applyMatrix4(cam.matrixWorldInverse);
    if (c.z >= -0.05) return null;
    v.project(cam);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  };
  const measureBoxRect = (cam, minX, minY, minZ, maxX, maxY, maxZ, w, h) => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity, vis = 0;
    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          const pt = projectPoint(cam, ix ? maxX : minX, iy ? maxY : minY, iz ? maxZ : minZ, w, h);
          if (!pt) continue;
          vis++;
          if (pt.x < l) l = pt.x;
          if (pt.x > r) r = pt.x;
          if (pt.y < t) t = pt.y;
          if (pt.y > b) b = pt.y;
        }
      }
    }
    if (!vis || !isFinite(l) || r <= 0 || l >= w || b <= 0 || t >= h) return null;
    return { l: Math.max(0, l), t: Math.max(0, t), r: Math.min(w, r), b: Math.min(h, b) };
  };
  const measurePlayerRect = (cam, w, h) => {
    const P = CBZ.player;
    const grp = CBZ.playerChar && CBZ.playerChar.group;
    if (!P || !P.pos || !grp || !grp.visible || P.driving || (CBZ.fps && CBZ.fps.active)) return null;
    try { grp.updateMatrixWorld(true); } catch (_) {}
    const box = new T.Box3();
    try { box.setFromObject(grp); } catch (_) {}
    if (box.isEmpty()) {
      return measureBoxRect(cam, P.pos.x - 0.34, P.pos.y, P.pos.z - 0.34, P.pos.x + 0.34, P.pos.y + 1.85, P.pos.z + 0.34, w, h);
    }
    return measureBoxRect(cam, box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, w, h);
  };
  const measurePedRect = (cam, ped, w, h) => {
    if (!ped || !ped.pos) return null;
    return measureBoxRect(cam, ped.pos.x - 0.28, ped.pos.y, ped.pos.z - 0.28, ped.pos.x + 0.28, ped.pos.y + 1.78, ped.pos.z + 0.28, w, h);
  };
  const measureInteractRect = () => {
    const el = document.getElementById("interact");
    if (!el) return null;
    const st = window.getComputedStyle(el);
    if (!el.classList.contains("show") || st.visibility === "hidden" || st.display === "none" || parseFloat(st.opacity || "0") < 0.05) return null;
    const br = el.getBoundingClientRect();
    if (!(br.width > 4 && br.height > 4)) return null;
    return { l: br.left, t: br.top, r: br.right, b: br.bottom, w: br.width, h: br.height };
  };
  const ancestorHiddenInfo = (obj) => {
    let cur = obj, hiddenInBin = false, hidden = false;
    while (cur) {
      if (cur.name === "cbz-hidden-bin") hiddenInBin = true;
      if (cur.visible === false) hidden = true;
      cur = cur.parent;
    }
    return { hidden, hiddenInBin };
  };
  const pointBlocked = (x, y, z, pad, skipCol) => {
    const C = CBZ.colliders || [];
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c.removed || c === skipCol) continue;
      if (c.y0 != null && y < c.y0) continue;
      if (c.y1 != null && y > c.y1) continue;
      if (x >= c.minX - pad && x <= c.maxX + pad && z >= c.minZ - pad && z <= c.maxZ + pad) return true;
    }
    return false;
  };
  const segBlocked = (x0, z0, x1, z1, y, skipCol) => {
    const steps = 8;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      if (pointBlocked(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t, 0.14, skipCol)) return true;
    }
    return false;
  };
  const computeCasinoCageDoor = (lot) => {
    const bld = lot && lot.building;
    const O = { x: lot.cx, z: lot.cz };
    const ROOMX = bld && bld.w ? bld.w / 2 - (bld.wt != null ? bld.wt : 0.3) : 9.6;
    const ROOMZ = bld && bld.d ? bld.d / 2 - (bld.wt != null ? bld.wt : 0.3) : 7.6;
    let ix = 1, iz = 0;
    if (bld && bld.door) {
      const dr = bld.door, ax = Math.abs(dr.nx || 0) > Math.abs(dr.nz || 0);
      const d = dr.x != null ? (ax ? (O.x - dr.x) : (O.z - dr.z)) : 0;
      const sg = Math.abs(d) > 0.05 ? Math.sign(d) : -Math.sign(ax ? dr.nx : (dr.nz || 1));
      ix = ax ? sg : 0; iz = ax ? 0 : sg;
    }
    const tx = -iz, tz = ix;
    const HD = Math.abs(ix) ? ROOMX : ROOMZ;
    const L = (dep, lat) => ({ x: O.x + ix * dep + tx * lat, z: O.z + iz * dep + tz * lat });
    const clear = (dep, lat, r) => {
      if (!bld || typeof bld.clearFloorPoint !== "function") return true;
      const p = L(dep, lat);
      return bld.clearFloorPoint(p.x - O.x, p.z - O.z, r || 0.7);
    };
    const rectClear = (d0, d1, l0, l1) => {
      for (let d = d0; d <= d1 + 0.01; d += 1.4) for (let l = l0; l <= l1 + 0.01; l += 1.4) if (!clear(d, l, 0.55)) return false;
      return true;
    };
    const backSide = rectClear(HD - 4.6, HD - 0.3, 2.6, 8.0) ? 1 : -1;
    const KIT = CBZ.shopFixtures;
    const C0 = KIT && KIT.counterOf && lot ? KIT.counterOf(lot) : null;
    let dep = HD - 2.4, lat = 0, Lc = 4.2, Dc = 0.85;
    if (C0) {
      const cc = { x: C0.x - O.x, z: C0.z - O.z };
      dep = cc.x * ix + cc.z * iz;
      lat = cc.x * tx + cc.z * tz;
      const along = Math.abs(C0.tx * tx + C0.tz * tz) > 0.5;
      Lc = along ? Math.max(C0.w, C0.d) : Math.min(C0.w, C0.d);
      Dc = along ? Math.min(C0.w, C0.d) : Math.max(C0.w, C0.d);
    }
    const front = dep - Dc / 2;
    const sd = -backSide;
    const e0 = lat - Lc / 2 - 0.06, e1 = lat + Lc / 2 + 0.06;
    const farSide = backSide > 0 ? [e0 - 0.12, e0] : [e1, e1 + 0.12];
    const dd0 = Math.max(front + 0.12, HD - 2.0), dd1 = Math.min(HD - 0.12, dd0 + 0.9);
    const latMid = (farSide[0] + farSide[1]) / 2;
    const doorPos = L((dd0 + dd1) / 2, latMid);
    const outX = tx * sd, outZ = tz * sd;
    return { doorPos, outX, outZ, ix, iz, tx, tz, front, lat, Dc, L };
  };

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const step = (n, dt) => {
    const d = dt || (1 / 30);
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (CBZ.player) { CBZ.player.hp = Math.max(CBZ.player.hp || 100, 95); CBZ.player.dead = false; }
      CBZ.stepSim(d);
    }
  };
  const keepInteractHudOnly = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    const inter = document.getElementById("interact");
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__fdruOverlay") continue;
      if (child === inter || (inter && child.contains && child.contains(inter))) {
        child.style.visibility = "";
        continue;
      }
      child.style.visibility = "hidden";
    }
  };

  let S = window.__fdruSeq;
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
    step(45, 1 / 60);

    const overlay = document.createElement("div");
    overlay.id = "__fdruOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);

    S = window.__fdruSeq = { overlay };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const g = CBZ.game;
  const P = CBZ.player;
  const cam = CBZ.camera;
  const sub = input.subject;
  const W = input.width, H = input.height;

  function equipGun(on, keepThirdPerson) {
    if (on) {
      if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
      if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(60);
      g.cityMeleeWeapon = null;
      g.cityHolstered = false;
      if (P) P.holstered = false;
      if (keepThirdPerson && CBZ.fpsSetActive) CBZ.fpsSetActive(false);
    } else {
      g.cityHolstered = true;
      if (P) P.holstered = true;
      if (CBZ.fpsSetActive) CBZ.fpsSetActive(false);
    }
  }

  function resetPlayer() {
    g.wanted = 0;
    g.cityHeat = 0;
    P.dead = false;
    P.hp = P.maxHp || 100;
    P.driving = false;
    P._vehicle = null;
    P._aircraft = null;
    if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
    else { P.vx = 0; P.vy = 0; P.vz = 0; }
    if (CBZ.fpsSetActive) try { CBZ.fpsSetActive(false); } catch (_) {}
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = true;
    if (CBZ.verbWheel && CBZ.verbWheel.close) try { CBZ.verbWheel.close(); } catch (_) {}
  }

  function faceTarget(px, pz, tx, tz, pitchDown) {
    const yaw = Math.atan2(-(tx - px), -(tz - pz));
    const p = pitchDown != null ? pitchDown : 0.08;
    if (CBZ.cam) { CBZ.cam.yaw = yaw; CBZ.cam.pitch = p; }
    if (CBZ.fps) CBZ.fps.fp = -p;
    P.yaw = Math.atan2(tx - px, tz - pz);
    return yaw;
  }

  resetPlayer();
  const facts = {};
  const metrics = {};
  const A = CBZ.city && CBZ.city.arena;
  const lots = ((A && A.lots) || []).concat((A && A.shopLots) || []);
  const findCasinoLot = () => lots.find((l) => l && l.kind === "casino" && l._gamePkg) || lots.find((l) => l && l.kind === "casino");

  let gunSlot = null;
  let robTargetPed = null;
  let overrideCam = null;

  if (sub.shot === "spire-apt-door") {
    equipGun(false);
    const mega = CBZ.cityMegaTower && CBZ.cityMegaTower();
    const lot = mega && mega.lot;
    const b = lot && lot.building;
    if (!b) return { ok: false, err: "Spire mega-tower missing" };

    P.pos.set(b.ox, 12.2, b.oz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(20, 1 / 60);

    const allDoors = CBZ.cityUnitDoorsOn ? CBZ.cityUnitDoorsOn(b) : [];
    const aptDoors = allDoors.filter((d) => d && d.floorY >= 7 && d.floorY < (b.execOffice ? b.execOffice.floorY - 2 : 900) && !d.free);
    // Pick a locked apartment door whose corridor side has wide unobstructed camera room
    // and check BOTH sides with deterministic world coords so BEFORE and AFTER frame the exact same door!
    let best = null;
    for (const d of aptDoors) {
      const nx = d.dirX != null ? -d.dirZ : (d.runX ? 0 : 1);
      const nz = d.dirX != null ? d.dirX : (d.runX ? 1 : 0);
      const tx = -nz, tz = nx;
      for (const sgn of [-1, 1]) {
        // Corridor side is open both straight back (up to 4m for camera boom) and laterally along the hall
        let clearFwd = 0, clearLat = 0;
        for (const dist of [0.8, 1.3, 1.8, 2.4, 3.1, 3.8]) {
          if (!pointBlocked(d.x + nx * sgn * dist, d.floorY + 1.0, d.z + nz * sgn * dist, 0.34, d.col)) clearFwd++;
          else break;
        }
        for (const lat of [-1.8, -0.9, 0.9, 1.8]) {
          if (!pointBlocked(d.x + nx * sgn * 1.4 + tx * lat, d.floorY + 1.0, d.z + nz * sgn * 1.4 + tz * lat, 0.32, d.col)) clearLat++;
        }
        const distCore = Math.hypot(d.x + nx * sgn * 1.4 - b.ox, d.z + nz * sgn * 1.4 - b.oz);
        const sc = clearFwd * 25 + clearLat * 12 - distCore * 0.4;
        if (!best || sc > best.sc) best = { d, nx, nz, tx, tz, sgn, clearFwd, clearLat, sc };
      }
    }
    if (!best) return { ok: false, err: "No Spire apartment doors found" };
    const { d: door, nx, nz, tx, tz, sgn } = best;

    if (door.open && CBZ.cityUnitDoors && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(door, false);
    const stand = { x: door.x + nx * sgn * 1.35 + tx * 0.25, z: door.z + nz * sgn * 1.35 + tz * 0.25 };
    P.pos.set(stand.x, door.floorY + 0.04, stand.z);
    faceTarget(stand.x, stand.z, door.x, door.z, 0.06);
    step(35, 1 / 30);
    // Keep player right in front of the door and use a clean corridor eye camera so the doorway is 100% framed
    P.pos.set(stand.x, door.floorY + 0.04, stand.z);
    faceTarget(stand.x, stand.z, door.x, door.z, 0.06);
    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    step(8, 1 / 60);
    // Guarantee an identical, unobstructed corridor view of the doorway on BOTH BEFORE and AFTER
    overrideCam = {
      pos: [door.x + nx * sgn * 2.45 + tx * 0.45, door.floorY + 1.52, door.z + nz * sgn * 2.45 + tz * 0.45],
      look: [door.x, door.floorY + 1.08, door.z],
    };

    const piv = door.pivot;
    const pInfo = piv ? ancestorHiddenInfo(piv) : { hidden: true, hiddenInBin: false };
    const mInfo = door.mesh ? ancestorHiddenInfo(door.mesh) : { hidden: true, hiddenInBin: false };
    const doorVisible = piv ? !pInfo.hidden : !mInfo.hidden;
    const rows = (CBZ.interactions && CBZ.interactions.rowsFor) ? CBZ.interactions.rowsFor() : [];
    facts.floorY = Math.round(door.floorY * 10) / 10;
    facts.doorVisible = doorVisible;
    facts.hiddenInBin = pInfo.hiddenInBin;
    facts.prompt = rows.map((r) => r.label).join(" / ") || "(none)";
    metrics.invisibleSpireDoors = doorVisible ? 0 : 1;
  } else if (sub.shot === "casino-cage-door-closed" || sub.shot === "casino-cage-door-open") {
    equipGun(false);
    const cLot = findCasinoLot();
    if (!cLot) return { ok: false, err: "Casino lot not found" };
    const geo = computeCasinoCageDoor(cLot);

    P.pos.set(cLot.cx, 0.16, cLot.cz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(35, 1 / 30);

    const cd = cLot._cageDoor || null;
    const dp = cd ? { x: cd.x, z: cd.z } : geo.doorPos;
    const fy = cd ? cd.floorY : 0.14;

    if (sub.shot === "casino-cage-door-closed") {
      if (cd && cd.open && CBZ.cityUnitDoors && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(cd, false);
      const sx = dp.x + geo.outX * 1.65 - geo.ix * 0.2;
      const sz = dp.z + geo.outZ * 1.65 - geo.iz * 0.2;
      P.pos.set(sx, fy + 0.04, sz);
      faceTarget(sx, sz, dp.x, dp.z, 0.08);
      step(35, 1 / 30);
      faceTarget(P.pos.x, P.pos.z, dp.x, dp.z, 0.08);
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
      step(8, 1 / 60);

      const rows = (CBZ.interactions && CBZ.interactions.rowsFor) ? CBZ.interactions.rowsFor() : [];
      const cur = (CBZ.interactions && CBZ.interactions.current) ? CBZ.interactions.current() : null;
      facts.cageDoorLive = !!cd;
      facts.target = (cur && cur.target && cur.target.label) || "(none)";
      facts.prompt = rows.map((r) => r.label).join(" / ") || "(none)";
      metrics.casinoCageDoorLive = cd ? 1 : 0;
    } else {
      const sx = dp.x + geo.outX * 1.65;
      const sz = dp.z + geo.outZ * 1.65;
      P.pos.set(sx, fy + 0.04, sz);
      if (cd && CBZ.cityUnitDoors && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(cd, true);
      faceTarget(sx, sz, dp.x - geo.outX * 2.2, dp.z - geo.outZ * 2.2, 0.08);
      step(45, 1 / 30);
      faceTarget(P.pos.x, P.pos.z, dp.x - geo.outX * 2.2, dp.z - geo.outZ * 2.2, 0.08);
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
      step(8, 1 / 60);

      const colCleared = !!(cd && cd.col && (cd.col.removed || (CBZ.colliders || []).indexOf(cd.col) < 0));
      const isOpen = !!(cd && cd.open && colCleared);
      facts.cageDoorOpen = isOpen;
      facts.colliderCleared = colCleared;
      metrics.casinoCageDoorOpen = isOpen ? 1 : 0;
    }
  } else if (sub.shot === "rob-jewelry-clerk") {
    const jLot = (CBZ.cityJewelryLot && CBZ.cityJewelryLot()) || lots.find((l) => l && l.kind === "jewelry");
    if (!jLot) return { ok: false, err: "Jewelry store lot not found" };

    P.pos.set(jLot.cx, 0.16, jLot.cz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(40, 1 / 30);

    const clerk = (CBZ.cityPeds || []).find((p) => p && !p.dead && p.vendor === jLot)
      || (CBZ.cityPeds || []).find((p) => p && !p.dead && Math.hypot(p.pos.x - jLot.cx, p.pos.z - jLot.cz) < 10 && p.vendor);
    if (!clerk) return { ok: false, err: "Jewelry clerk ped not found" };
    robTargetPed = clerk;

    // Stand on the open customer side of the counter looking squarely at the clerk in third-person
    const door = jLot.building && jLot.building.door;
    let dx = (door ? door.x : jLot.cx) - clerk.pos.x;
    let dz = (door ? door.z : jLot.cz) - clerk.pos.z;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const sx = clerk.pos.x + dx * 2.15;
    const sz = clerk.pos.z + dz * 2.15;
    P.pos.set(sx, (clerk.pos.y || 0.14) + 0.02, sz);
    equipGun(true, true);
    faceTarget(sx, sz, clerk.pos.x, clerk.pos.z, 0.12);
    step(25, 1 / 30);
    // Keep third-person and re-aim straight at the clerk's live position
    if (CBZ.fpsSetActive) CBZ.fpsSetActive(false);
    faceTarget(P.pos.x, P.pos.z, clerk.pos.x, clerk.pos.z, 0.12);
    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    step(10, 1 / 60);

    const rows = (CBZ.interactions && CBZ.interactions.rowsFor) ? CBZ.interactions.rowsFor() : [];
    facts.target = clerk.name || "Jewelry Clerk";
    facts.prompt = rows.map((r) => r.label).join(" / ") || "(none)";
  } else if (sub.shot === "rob-casino-cashier") {
    const cLot = findCasinoLot();
    if (!cLot) return { ok: false, err: "Casino lot not found" };

    P.pos.set(cLot.cx, 0.16, cLot.cz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(45, 1 / 30);

    // Match the actual casino cashier behind the cage ("Cage. Okafor" / role === "cashier" inside cLot)
    const cashier = (CBZ.cityPeds || []).find((p) => p && !p.dead && Math.hypot(p.pos.x - cLot.cx, p.pos.z - cLot.cz) < 22 && (/^Cage\./i.test(p.name || "") || p.role === "cashier"))
      || (CBZ.cityPeds || []).find((p) => p && !p.dead && p.vendor === cLot);
    if (!cashier) return { ok: false, err: "Casino cashier ped not found" };
    robTargetPed = cashier;

    const geo = computeCasinoCageDoor(cLot);
    // Stand in front of the cashier cage window facing straight at Cage. Okafor in third-person
    const stand = geo.L(geo.front - 1.35, geo.lat + 0.9);
    P.pos.set(stand.x, (cashier.pos.y || 0.14) + 0.02, stand.z);
    equipGun(true, true);
    faceTarget(stand.x, stand.z, cashier.pos.x, cashier.pos.z, 0.12);
    step(25, 1 / 30);
    if (CBZ.fpsSetActive) CBZ.fpsSetActive(false);
    faceTarget(P.pos.x, P.pos.z, cashier.pos.x, cashier.pos.z, 0.12);
    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    step(10, 1 / 60);

    const rows = (CBZ.interactions && CBZ.interactions.rowsFor) ? CBZ.interactions.rowsFor() : [];
    facts.target = cashier.name || "Casino Cashier";
    facts.prompt = rows.map((r) => r.label).join(" / ") || "(none)";
  } else if (sub.shot === "gunstore-take-gun") {
    equipGun(false);
    const gLot = (CBZ.cityGunstoreLot && CBZ.cityGunstoreLot()) || lots.find((l) => l && l.kind === "gunstore");
    if (!gLot) return { ok: false, err: "Gun store lot not found" };

    P.pos.set(gLot.cx, 0.16, gLot.cz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(40, 1 / 30);

    let bestGun = null;
    const bld = gLot.building;
    const hw = Math.min(5.5, ((bld && bld.w) || 12) * 0.38);
    const hd = Math.min(5.5, ((bld && bld.d) || 12) * 0.38);
    const yaws = [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4, Math.PI, -3 * Math.PI / 4, -Math.PI / 2, -Math.PI / 4];
    for (let dx = -hw; dx <= hw; dx += 1.0) {
      for (let dz = -hd; dz <= hd; dz += 1.0) {
        if (pointBlocked(gLot.cx + dx, 1.0, gLot.cz + dz, 0.35, null)) continue;
        P.pos.set(gLot.cx + dx, 0.16, gLot.cz + dz);
        for (const yw of yaws) {
          for (const pt of [0.10, 0.04, 0.18]) {
            if (CBZ.cam) { CBZ.cam.yaw = yw; CBZ.cam.pitch = pt; }
            if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
            CBZ.stepSim(1 / 60);
            const cur = CBZ.interactions && CBZ.interactions.current ? CBZ.interactions.current() : null;
            if (!cur || cur.kind !== "gunwall" || !cur.target || !cur.target.gun) continue;
            const rows = CBZ.interactions.rowsFor ? CBZ.interactions.rowsFor() : [];
            if (!rows.some((r) => /take/i.test(r.label || ""))) continue;
            const t = cur.target;
            const dist = Math.hypot(t.x - P.pos.x, t.z - P.pos.z);
            const clearLOS = !segBlocked(P.pos.x, P.pos.z, t.x, t.z, t.y || 1.4, null);
            const score = (clearLOS ? 100 : 0) + (t.row ? 20 : 0) + (t.y || 0) * 5 - Math.abs(dist - 1.5) * 4;
            if (!bestGun || score > bestGun.score) {
              bestGun = { slot: t, px: P.pos.x, pz: P.pos.z, yaw: yw, pitch: pt, score, clearLOS };
            }
          }
        }
      }
    }
    if (!bestGun) return { ok: false, err: "No Takeable gun store slot found" };

    gunSlot = bestGun.slot;
    P.pos.set(bestGun.px, 0.16, bestGun.pz);
    faceTarget(bestGun.px, bestGun.pz, gunSlot.x, gunSlot.z, bestGun.pitch);
    step(25, 1 / 30);
    faceTarget(P.pos.x, P.pos.z, gunSlot.x, gunSlot.z, bestGun.pitch);
    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    step(8, 1 / 60);

    const rows = (CBZ.interactions && CBZ.interactions.rowsFor) ? CBZ.interactions.rowsFor() : [];
    facts.gun = gunSlot.name || gunSlot.gun;
    facts.prompt = rows.map((r) => r.label).join(" / ") || "(none)";
  }

  cam.updateMatrixWorld(true);
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  keepInteractHudOnly();
  if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
  CBZ.stepSim(1 / 60);
  if (overrideCam) {
    cam.position.set(overrideCam.pos[0], overrideCam.pos[1], overrideCam.pos[2]);
    cam.lookAt(overrideCam.look[0], overrideCam.look[1], overrideCam.look[2]);
    cam.updateMatrixWorld(true);
  }
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, cam);

  if (sub.shot === "rob-jewelry-clerk" || sub.shot === "rob-casino-cashier") {
    const pRect = measurePlayerRect(cam, W, H);
    const tRect = measurePedRect(cam, robTargetPed, W, H);
    const cRect = measureInteractRect();
    const pOv = overlapArea(cRect, pRect);
    const tOv = overlapArea(cRect, tRect);
    facts.playerOverlapPx = pOv;
    facts.targetOverlapPx = tOv;
    facts.cardShowing = !!cRect;
    if (sub.shot === "rob-jewelry-clerk") {
      metrics.jewelryRobPlayerOverlapPx = pOv;
      metrics.jewelryRobTargetOverlapPx = tOv;
    } else {
      metrics.casinoRobPlayerOverlapPx = pOv;
      metrics.casinoRobTargetOverlapPx = tOv;
    }
  } else if (sub.shot === "gunstore-take-gun" && gunSlot) {
    const gunPt = projectPoint(cam, gunSlot.x, gunSlot.y, gunSlot.z, W, H);
    const cRect = measureInteractRect();
    const pRect = measurePlayerRect(cam, W, H);
    const gunRect = gunPt ? { l: gunPt.x - 28, t: gunPt.y - 16, r: gunPt.x + 28, b: gunPt.y + 16 } : null;
    const gunGapPx = (cRect && gunPt)
      ? Math.round(Math.max(0, gunPt.y - cRect.b, cRect.t - gunPt.y))
      : 999;
    const gunOv = overlapArea(cRect, gunRect);
    const plOv = overlapArea(cRect, pRect);
    facts.gunGapPx = gunGapPx;
    facts.gunOverlapPx = gunOv;
    facts.playerOverlapPx = plOv;
    metrics.gunPromptGapPx = gunGapPx;
    metrics.gunPromptOverlapPx = gunOv + plOv;
  }

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:54px;left:22px;font-size:20px;font-weight:800;letter-spacing:-.02em;max-width:700px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:84px;left:24px;color:#d6e4ee;font-size:11.5px;font-weight:550;max-width:680px;line-height:1.4;background:rgba(10,16,24,.58);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:22px;top:20px;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right;background:rgba(10,16,24,.75);padding:7px 11px;border-radius:7px;max-width:420px;line-height:1.4";

  return {
    ok: true,
    cam: [+cam.position.x.toFixed(2), +cam.position.y.toFixed(2), +cam.position.z.toFixed(2)],
    metrics,
  };
}

export default {
  id: "fake-doors-and-rob-ui",
  title: "Gang City: Real Doors (Spire + Casino Cage), Robbery UI Off Player & Gun Store Take Prompt",
  description: "Unwraps cbz-hidden-bin so Executive Tower (Spire) apartment doors are visible, replaces fake doors (Casino Cage Staff Door & walkable interiors) with real swinging doors, keeps robbery interaction options off the third-person player silhouette, and positions Gun Store Take prompts cleanly next to the gun.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · FIXED",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    invisibleSpireDoors: { label: "Invisible Spire Doors", better: "lower" },
    casinoCageDoorLive: { label: "Casino Cage Door Live", better: "higher" },
    casinoCageDoorOpen: { label: "Casino Cage Door Openable", better: "higher" },
    jewelryRobPlayerOverlapPx: { label: "Jewelry Robbery Card-Player Overlap (px²)", better: "lower" },
    jewelryRobTargetOverlapPx: { label: "Jewelry Robbery Card-Clerk Overlap (px²)", better: "lower" },
    casinoRobPlayerOverlapPx: { label: "Casino Robbery Card-Player Overlap (px²)", better: "lower" },
    casinoRobTargetOverlapPx: { label: "Casino Robbery Card-Cashier Overlap (px²)", better: "lower" },
    gunPromptGapPx: { label: "Gun Store Take Prompt Distance Above Gun (px)", better: "lower" },
    gunPromptOverlapPx: { label: "Gun Store Prompt Overlap (px²)", better: "lower" },
  },
  subjects,
  stage: stageFakeDoorsAndRobUI,
};
