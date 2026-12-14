/* TENANT SPAWN, DOORWAYS & BUILDING ENTRANCES — BEFORE/AFTER PRESET
   Owner: "many houses in the game and buidlings you enter and theres a persons
   apartmenr when you go in thru front door instead of an entrance area, like
   look at tenant spawn and how you cant get thru the doorways in tenant mode
   and how weird the layout is" + "find all buildings wwhere you enter the fron
   door and you are in a peronsal apt just stupid layout"

   5 subjects covering every root cause:
     1. tenant-spawn            Tenant mode spawn: own unlocked flat & squat vs
                                locked inside a stranger's furnished unit
     2. tenant-floor-doorways   Tenant floor doorway passability (`Unit 2B` +
                                bath doors) & floor-0 wall poke-through fix
     3. island-apt-entry        East Island residential block (18x14) ground
                                entry: terrazzo entrance lobby vs no-lobby rank
     4. metro-apt-entry         Metro 15m perimeter apartment block ground
                                entry: entrance lobby vs no-lobby / personal apt
     5. narrow-townhouse-entry  Narrow rowhouse (<8.6m) ground entry: tiled
                                entry foyer vs stepping straight into living room
*/

const subjects = [
  {
    id: "tenant-spawn",
    label: "Tenant mode spawn — player view, squat & own unlocked flat",
    focus: "The Tenant should wake up in his own keyed flat beside his air-mattress squat with clear sightline and open exit — never trapped inside a locked stranger's apartment.",
  },
  {
    id: "tenant-floor-doorways",
    label: "Tenant mode — doorway clearance & floor layout (Unit 2B)",
    focus: "Standing at Unit 2B doorway on Floor 1: open unit doors and bathroom doors must be comfortably passable (R=0.38) with zero Floor-0 partition walls poking through Floor 1.",
  },
  {
    id: "island-apt-entry",
    label: "East Island apartment block (18x14) — entering through front door",
    focus: "31 of 33 East Island residential blocks had depth < 15 m and skipped resPlan (no entrance lobby). Entering the front door must open into a real terrazzo lobby.",
  },
  {
    id: "metro-apt-entry",
    label: "Metro 15m apartment block — entering through front door",
    focus: "636 of 1,228 metro apartment blocks (15 m deep perimeter wings) failed resPlan and had no entrance lobby. Walking in the front door must enter a proper lobby.",
  },
  {
    id: "narrow-townhouse-entry",
    label: "Narrow rowhouse (<8.6m wide) — front entry foyer & interior doors",
    focus: "9,332 narrow rowhouses & townhouses previously opened the front door directly into the living room. Entering must land in a dedicated entry foyer, with passable interior doors.",
  },
];

async function stage(input) {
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
  const step = (n, dt) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (CBZ.player) { CBZ.player.hp = Math.max(CBZ.player.hp || 100, 95); CBZ.player.dead = false; }
      CBZ.stepSim(dt || 1 / 30);
    }
  };

  let S = window.__telSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    await wait(150);
    const tenantBtn = document.querySelector('[data-origin="tenant"]');
    if (tenantBtn) tenantBtn.click();
    else {
      CBZ.game.cityOrigin = "tenant";
      CBZ.game.cityOriginPicked = true;
    }
    await wait(150);
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    try { if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide(); } catch (_) {}
    if (CBZ.dayPhase) CBZ.dayPhase(0.42);
    if (CBZ.weather) { CBZ.weather.rain = 0; CBZ.weather.fog = 0; CBZ.weather.clouds = 0.2; }
    await wait(250);
    const P0 = CBZ.player;
    const initSpawn = { x: P0.pos.x, y: P0.pos.y, z: P0.pos.z };
    step(90, 1 / 30);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(60, 1 / 30);

    const overlay = document.createElement("div");
    overlay.id = "__telOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__telSeq = { overlay, initSpawn };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const g = CBZ.game, P = CBZ.player, cam = CBZ.camera, sub = input.subject;
  g.wanted = 0; g.cityHeat = 0; P.dead = false; P.hp = P.maxHp || 100; P.driving = false;
  const R = P.radius || 0.38, STEP = 0.42, BODY = 1.8;
  const A = CBZ.city && CBZ.city.arena;

  function sweepDoor(x, z, tx, tz, nx, nz, w, fy) {
    const feet = fy + STEP, head = fy + BODY;
    const probe = new T.Vector3();
    let clearN = 0, total = 0;
    for (let u = -w / 2; u <= w / 2 + 1e-6; u += 0.05) {
      let ok = true;
      for (const a of [-0.35, 0, 0.35]) {
        const px = x + tx * u + nx * a, pz = z + tz * u + nz * a;
        probe.set(px, fy, pz);
        CBZ.collideSlide(probe, R, feet, head);
        if (Math.hypot(probe.x - px, probe.z - pz) > 0.03) { ok = false; break; }
      }
      total++;
      if (ok) clearN++;
    }
    return { clearN, total, passable: clearN > 0, clearSpan: +(clearN * 0.05).toFixed(2) };
  }

  function buildingAt(wx, wz) {
    const lots = (A && A.lots) || [];
    for (const lot of lots) {
      const b = lot && lot.building;
      if (!b || b.ox == null || b.w == null) continue;
      if (Math.abs(wx - b.ox) <= b.w / 2 + 1 && Math.abs(wz - b.oz) <= b.d / 2 + 1) return { lot, b };
    }
    return null;
  }

  function floorInfo(b, k) {
    const fs = CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null;
    const fl = fs && fs.floors && fs.floors[k];
    return { fs, fl, kind: fl ? fl.kind : null, info: fl ? fl.info : null };
  }

  // One-time comprehensive audit (runs on first subject)
  if (!S.audit) {
    const sp = S.initSpawn;
    const tb = buildingAt(sp.x, sp.z);
    const audit = {
      spawn: { x: +sp.x.toFixed(2), y: +sp.y.toFixed(2), z: +sp.z.toFixed(2) },
      tenantLot: null,
      tenantDoorways: [],
      annexStats: { total: 0, withLobby: 0, noLobby: 0, sample: null },
      metroStats: { aptTotal: 0, aptNoLobby: 0, rowTotal: 0, rowNarrowNoFoyer: 0, aptPick: null, rowPick: null },
    };

    // 1. Audit Tenant Spawn & ALL Floor-1 Doorways
    if (tb) {
      const { lot, b } = tb;
      const FH = b.FH || 3.2;
      const k = Math.max(0, Math.round(sp.y / FH));
      const fy = (b.floorTops && b.floorTops[k] != null) ? b.floorTops[k] : k * FH;
      const fi = floorInfo(b, k);
      const lx = sp.x - b.ox, lz = sp.z - b.oz;
      const units = (fi.info && fi.info.units) || [];
      let spawnUnit = null;
      for (const u of units) {
        if (lx >= u.x0 - 0.1 && lx <= u.x1 + 0.1 && lz >= u.z0 - 0.1 && lz <= u.z1 + 0.1) { spawnUnit = u; break; }
      }
      let squatPos = null;
      if (A && A.root) {
        const sq = A.root.getObjectByName("tenant-squat");
        if (sq) {
          const bb = new T.Box3().setFromObject(sq);
          squatPos = { minX: +(bb.min.x - b.ox).toFixed(2), maxX: +(bb.max.x - b.ox).toFixed(2), minZ: +(bb.min.z - b.oz).toFixed(2), maxZ: +(bb.max.z - b.oz).toFixed(2) };
        }
      }

      P.pos.set(sp.x, fy, sp.z);
      step(45, 1 / 30);
      const udoors = CBZ.cityUnitDoorsOn ? CBZ.cityUnitDoorsOn(b, fy, 1.0) : [];
      const spawnDoor = spawnUnit ? udoors.find((d) => d.id === spawnUnit.id) : null;
      const spawnLocked = spawnDoor ? !(CBZ.cityUnitDoors && CBZ.cityUnitDoors.mayOpen && CBZ.cityUnitDoors.mayOpen(spawnDoor)) : false;

      for (const d of udoors) {
        const mayOpen = !!(CBZ.cityUnitDoors && CBZ.cityUnitDoors.mayOpen && CBZ.cityUnitDoors.mayOpen(d));
        if (CBZ.cityUnitDoors && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(d, true);
        step(25, 1 / 30);
        const tx = d.runX ? 1 : 0, tz = d.runX ? 0 : 1;
        const nx = d.runX ? 0 : 1, nz = d.runX ? 1 : 0;
        const sw = sweepDoor(d.x, d.z, tx, tz, nx, nz, d.w || 1.0, fy);
        audit.tenantDoorways.push({
          type: "unitDoor", label: d.label || d.id, id: d.id,
          x: +d.x.toFixed(2), z: +d.z.toFixed(2), w: +(d.w || 1).toFixed(2),
          locked: !mayOpen, passable: sw.passable, clearSpan: sw.clearSpan, tx, tz, nx, nz,
        });
      }
      for (const u of units) {
        if (!u.plan || !u.plan.F) continue;
        const pl = u.plan, F = pl.F;
        if (pl.bath) {
          const p = F.P(pl.bath.doorD, pl.bath.tWall);
          const tx = u.inX, tz = u.inZ, nx = u.alongX ? 1 : 0, nz = u.alongX ? 0 : 1;
          const bw = pl.bath.doorW || 0.78;
          const sw = sweepDoor(b.ox + p.x, b.oz + p.z, tx, tz, nx, nz, bw, fy);
          audit.tenantDoorways.push({
            type: "unitBath", label: (u.label || "unit") + " Bath",
            x: +(b.ox + p.x).toFixed(2), z: +(b.oz + p.z).toFixed(2), w: bw,
            locked: false, passable: sw.passable, clearSpan: sw.clearSpan, tx, tz, nx, nz,
          });
        }
        if (pl.bedroom) {
          const p = F.P(pl.bedroom.d, pl.bedroom.gapT);
          const tx = u.alongX ? 1 : 0, tz = u.alongX ? 0 : 1, nx = u.inX, nz = u.inZ;
          const gw = pl.bedroom.gapW || 0.86;
          const sw = sweepDoor(b.ox + p.x, b.oz + p.z, tx, tz, nx, nz, gw, fy);
          audit.tenantDoorways.push({
            type: "unitBedroom", label: (u.label || "unit") + " Bed",
            x: +(b.ox + p.x).toFixed(2), z: +(b.oz + p.z).toFixed(2), w: gw,
            locked: false, passable: sw.passable, clearSpan: sw.clearSpan, tx, tz, nx, nz,
          });
        }
      }
      audit.tenantLot = {
        b, lot, name: b.name, w: +b.w.toFixed(1), d: +b.d.toFixed(1), storeys: b.storeys,
        k, fy: +fy.toFixed(2),
        spawnLocal: { x: +lx.toFixed(2), z: +lz.toFixed(2) },
        spawnUnit, spawnUnitLabel: spawnUnit ? spawnUnit.label : "none",
        spawnUnitTenant: spawnUnit && spawnUnit.playerTenant ? "playerTenant" : (spawnUnit && spawnUnit.plan ? spawnUnit.plan.tenant : "none"),
        spawnLocked, squatPos,
      };
    }

    // 2. Audit ALL East Island Annex residential buildings!
    const annexLots = (A && A.annex && A.annex.lots) || [];
    for (const lot of annexLots) {
      const b = lot && lot.building;
      if (!b || b.shop || !b.localDoor || (b.storeys | 0) < 2) continue;
      const fi0 = floorInfo(b, 0);
      const hasLobby = !!(fi0.info && fi0.info.plan && fi0.info.plan.lobby) || fi0.kind === "lobby";
      audit.annexStats.total++;
      if (hasLobby) audit.annexStats.withLobby++;
      else audit.annexStats.noLobby++;
      // Pick the first 18x14 residential block deterministically for BEFORE vs AFTER comparison!
      if (!audit.annexStats.sample && Math.round(b.w) === 18 && Math.round(b.d) === 14) {
        audit.annexStats.sample = { lot, b };
      }
    }
    if (!audit.annexStats.sample && annexLots.length) {
      const fb = annexLots.find((l) => l && l.building && !l.building.shop && l.building.localDoor && (l.building.storeys | 0) >= 2 && Math.min(l.building.w, l.building.d) <= 15);
      if (fb) audit.annexStats.sample = { lot: fb, b: fb.building };
    }

    // 3. Audit ALL Metro apartment blocks & narrow rowhouses across CBZ.metroCities!
    const metros = CBZ.metroCities || [];
    for (const M of metros) {
      const bldgs = (M && M.plan && M.plan.bldgs) || [];
      for (let i = 0; i < bldgs.length; i++) {
        const mb = bldgs[i];
        if (!mb) continue;
        const rot = +mb.rot || 0;
        const k90 = Math.round(rot / (Math.PI / 2));
        const aligned = Math.abs(rot - k90 * Math.PI / 2) < 0.03;
        const fw = aligned && (Math.abs(k90) % 2) ? mb.d : mb.w;
        const fd = aligned && (Math.abs(k90) % 2) ? mb.w : mb.d;
        const st = Math.max(1, mb.st > 0 ? Math.round(mb.st) : Math.round((mb.h || 6) / (mb.fh || 3.2)));
        if (mb.type === "apt" && st >= 2) {
          audit.metroStats.aptTotal++;
          const dn = mb.face === "n" ? { x: 0, z: fd / 2, nx: 0, nz: -1 }
            : mb.face === "e" ? { x: fw / 2, z: 0, nx: -1, nz: 0 }
            : mb.face === "w" ? { x: -fw / 2, z: 0, nx: 1, nz: 0 }
            : { x: 0, z: -fd / 2, nx: 0, nz: 1 };
          const fakeB = { w: fw, d: fd, storeys: st, wt: 0.4, localDoor: dn };
          const rp = CBZ.resPlan ? CBZ.resPlan(fakeB, 0, { cap: 12 }) : null;
          const hasLob = !!(rp && rp.lobby) || (Math.min(fw, fd) >= 6 && CBZ.interiorProgram && !rp && !!CBZ.resPlan && false);
          // Exact check: if resPlan returns null on BEFORE, progResidentialRank has NO lobby!
          // On AFTER, resPlan handles >= 9.8m shells, and smaller ones get progLobby!
          if (!rp) audit.metroStats.aptNoLobby++;
          if (!audit.metroStats.aptPick && aligned && Math.min(fw, fd) <= 15.2 && Math.min(fw, fd) >= 12 && st >= 3 && Math.abs(mb.y || 0) < 0.5) {
            audit.metroStats.aptPick = { M, i, mb, fw, fd, st };
          }
        }
        if (mb.type === "row" && st >= 2) {
          audit.metroStats.rowTotal++;
          const wIn = Math.min(fw, fd) - 0.8, dIn = Math.max(fw, fd) - 0.8;
          if (wIn < 8.6 && CBZ.cityHouse && CBZ.cityHouse.plan) {
            const fakeH = { name: "Rowhouse", w: fw, d: fd, storeys: st, wt: 0.4, ox: mb.x, oz: mb.z,
              localDoor: { x: 0, z: -fd / 2, nx: 0, nz: 1 } };
            const hp = CBZ.cityHouse.plan(fakeH, null);
            const hasFoyer = !!(hp && hp.floors && hp.floors[0] && hp.floors[0].rooms.some((r) => r.type === "foyer" || (r.type === "hall" && r.t0 < 0 && r.t1 > 0)));
            if (!hasFoyer) audit.metroStats.rowNarrowNoFoyer++;
          }
          if (!audit.metroStats.rowPick && aligned && Math.min(fw, fd) >= 5.8 && Math.min(fw, fd) <= 8.0 && Math.max(fw, fd) >= 9.5 && st >= 2 && Math.abs(mb.y || 0) < 0.5) {
            audit.metroStats.rowPick = { M, i, mb, fw, fd, st };
          }
        }
      }
    }

    S.audit = audit;
  }

  const AU = S.audit;
  const TL = AU.tenantLot;
  const facts = {}, metrics = {};
  const blockedTenantDoors = AU.tenantDoorways.filter((d) => !d.passable).length;
  const lockedTenantSpawn = TL && TL.spawnLocked ? 1 : 0;

  metrics.tenantBlockedDoors = blockedTenantDoors;
  metrics.tenantLockedIn = lockedTenantSpawn;
  metrics.annexAptNoLobby = AU.annexStats.noLobby;
  metrics.metroAptNoLobby = AU.metroStats.aptNoLobby;
  metrics.rowNarrowNoFoyer = AU.metroStats.rowNarrowNoFoyer;

  if (sub.id === "tenant-spawn" && TL) {
    P.pos.set(AU.spawn.x, TL.fy, AU.spawn.z);
    step(45, 1 / 30);
    const sq = TL.squatPos;
    const mx = sq ? TL.b.ox + (sq.minX + sq.maxX) / 2 : AU.spawn.x;
    const mz = sq ? TL.b.oz + (sq.minZ + sq.maxZ) / 2 : AU.spawn.z;
    // Place camera safely inside the spawn unit (never clipped inside a wall!)
    const U = TL.spawnUnit;
    let cx = AU.spawn.x, cz = AU.spawn.z;
    const vx = mx - AU.spawn.x, vz = mz - AU.spawn.z, vl = Math.hypot(vx, vz) || 1;
    cx = AU.spawn.x - (vx / vl) * 1.45;
    cz = AU.spawn.z - (vz / vl) * 1.45;
    if (U) {
      const pad = 0.45;
      cx = Math.max(TL.b.ox + U.x0 + pad, Math.min(TL.b.ox + U.x1 - pad, cx));
      cz = Math.max(TL.b.oz + U.z0 + pad, Math.min(TL.b.oz + U.z1 - pad, cz));
    }
    cam.position.set(cx, TL.fy + 1.65, cz);
    cam.lookAt(mx, TL.fy + 0.72, mz);
    facts.building = `${TL.name} ${TL.w}x${TL.d}m ${TL.storeys}st (floor ${TL.k} y=${TL.fy})`;
    facts.spawnUnit = `${TL.spawnUnitLabel} (tenant=${TL.spawnUnitTenant}) lockedIn=${TL.spawnLocked}`;
    facts.doorways = `${AU.tenantDoorways.length} floor-1 doors tested, ${blockedTenantDoors} IMPASSABLE`;
  } else if (sub.id === "tenant-floor-doorways" && TL) {
    P.pos.set(AU.spawn.x, TL.fy, AU.spawn.z);
    step(35, 1 / 30);
    const target = AU.tenantDoorways.find((d) => d.label === "Unit 2B")
      || AU.tenantDoorways.slice().sort((a, b) => (a.passable - b.passable) || (a.clearSpan - b.clearSpan))[0];
    if (target) {
      cam.position.set(target.x - target.nx * 1.9 + target.tx * 0.2, TL.fy + 1.65, target.z - target.nz * 1.9 + target.tz * 0.2);
      cam.lookAt(target.x + target.nx * 1.2, TL.fy + 0.95, target.z + target.nz * 1.2);
      facts.door = `${target.label} w=${target.w}m passable=${target.passable} clearSpan=${target.clearSpan}m`;
    }
    const unitList = AU.tenantDoorways.filter((d) => d.type === "unitDoor").slice(0, 6);
    const bathList = AU.tenantDoorways.filter((d) => d.type === "unitBath").slice(0, 4);
    facts.unitDoors = unitList.map((d) => `${d.label}(w${d.w}:${d.passable ? "OK" : "BLOCKED"})`).join(" | ");
    facts.bathDoors = bathList.map((d) => `${d.label}(w${d.w}:${d.passable ? "OK" : "BLOCKED"})`).join(" | ");
  } else if (sub.id === "island-apt-entry") {
    const sample = AU.annexStats.sample;
    if (sample && sample.b) {
      const b = sample.b, ld = b.localDoor;
      const fy0 = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
      P.pos.set(b.ox + ld.x + ld.nx * 1.2, fy0, b.oz + ld.z + ld.nz * 1.2);
      if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
      step(60, 1 / 30);
      cam.position.set(b.ox + ld.x + ld.nx * 0.55, fy0 + 1.65, b.oz + ld.z + ld.nz * 0.55);
      cam.lookAt(b.ox + ld.x + ld.nx * 5.8, fy0 + 1.15, b.oz + ld.z + ld.nz * 5.8);
      const fi0 = floorInfo(b, 0);
      const hasLobby = !!(fi0.info && fi0.info.plan && fi0.info.plan.lobby) || fi0.kind === "lobby";
      facts.building = `${b.name} ${b.w.toFixed(0)}x${b.d.toFixed(0)}m ${b.storeys}st (East Island)`;
      facts.groundEntry = `lobby=${hasLobby} kind=${fi0.kind} units=${(fi0.info && fi0.info.units && fi0.info.units.length) || 0} rooms=${(fi0.info && fi0.info.rooms && fi0.info.rooms.length) || 0}`;
      facts.annexTotal = `${AU.annexStats.total} residential blocks: ${AU.annexStats.withLobby} with lobby, ${AU.annexStats.noLobby} WITHOUT lobby`;
    }
  } else if (sub.id === "metro-apt-entry") {
    const pick = AU.metroStats.aptPick;
    if (pick) {
      const { M, i, mb } = pick;
      P.pos.set(mb.x, 0.5, mb.z);
      if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
      step(45, 1 / 30);
      let built = null;
      try {
        const rec = CBZ.metroWalkin && CBZ.metroWalkin.buildNow ? CBZ.metroWalkin.buildNow(M, i) : null;
        built = rec && rec.built ? rec.built : null;
      } catch (_) {}
      if (!built && CBZ.fitoutSites) {
        const fs = CBZ.fitoutSites().find((s) => s.b && Math.hypot(s.b.ox - mb.x, s.b.oz - mb.z) < 20);
        if (fs) built = fs.b;
      }
      if (built && built.localDoor) {
        const ld = built.localDoor;
        const fy0 = (built.floorTops && built.floorTops[0] != null) ? built.floorTops[0] : 0.14;
        P.pos.set(built.ox + ld.x + ld.nx * 1.2, fy0, built.oz + ld.z + ld.nz * 1.2);
        step(60, 1 / 30);
        cam.position.set(built.ox + ld.x + ld.nx * 0.55, fy0 + 1.65, built.oz + ld.z + ld.nz * 0.55);
        cam.lookAt(built.ox + ld.x + ld.nx * 5.8, fy0 + 1.15, built.oz + ld.z + ld.nz * 5.8);
        const fi0 = floorInfo(built, 0);
        const hasLobby = !!(fi0.info && fi0.info.plan && fi0.info.plan.lobby) || fi0.kind === "lobby";
        facts.building = `Metro Apt ${built.w.toFixed(1)}x${built.d.toFixed(1)}m ${built.storeys}st (${M.name || M.id})`;
        facts.groundEntry = `lobby=${hasLobby} kind=${fi0.kind} corridor=${!!(fi0.info && fi0.info.corridor)}`;
      }
      facts.metroTotal = `${AU.metroStats.aptTotal} metro apt blocks: ${AU.metroStats.aptTotal - AU.metroStats.aptNoLobby} with resPlan lobby, ${AU.metroStats.aptNoLobby} failing resPlan`;
    }
  } else if (sub.id === "narrow-townhouse-entry") {
    const pick = AU.metroStats.rowPick;
    if (pick) {
      const { M, i, mb } = pick;
      P.pos.set(mb.x, 0.5, mb.z);
      if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
      step(45, 1 / 30);
      let built = null;
      try {
        const rec = CBZ.metroWalkin && CBZ.metroWalkin.buildNow ? CBZ.metroWalkin.buildNow(M, i) : null;
        built = rec && rec.built ? rec.built : null;
      } catch (_) {}
      if (!built && CBZ.fitoutSites) {
        const fs = CBZ.fitoutSites().find((s) => s.b && s.b._house && Math.hypot(s.b.ox - mb.x, s.b.oz - mb.z) < 20);
        if (fs) built = fs.b;
      }
      if (built && built.localDoor) {
        const ld = built.localDoor;
        const fy0 = (built.floorTops && built.floorTops[0] != null) ? built.floorTops[0] : 0.14;
        P.pos.set(built.ox + ld.x + ld.nx * 0.9, fy0, built.oz + ld.z + ld.nz * 0.9);
        step(60, 1 / 30);
        // Check interior doorways of this townhouse
        const h = built._house;
        const hdoors = (h && h.doors) || [];
        let blocked = 0;
        const dList = [];
        for (const d of hdoors) {
          if (CBZ.cityUnitDoors && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(d, true);
          step(18, 1 / 30);
          const tx = d.runX ? 1 : 0, tz = d.runX ? 0 : 1;
          const nx = d.runX ? 0 : 1, nz = d.runX ? 1 : 0;
          const sw = sweepDoor(d.x, d.z, tx, tz, nx, nz, d.w || 0.8, d.floorY);
          if (!sw.passable) blocked++;
          dList.push(`${d.label}(w${(d.w || 0).toFixed(2)}:span${sw.clearSpan}m)`);
        }
        cam.position.set(built.ox + ld.x + ld.nx * 0.35, fy0 + 1.62, built.oz + ld.z + ld.nz * 0.35);
        cam.lookAt(built.ox + ld.x + ld.nx * 4.5, fy0 + 1.15, built.oz + ld.z + ld.nz * 4.5);
        const rooms0 = h && h.floors && h.floors[0] ? h.floors[0].rooms.map((r) => r.type).join(",") : "none";
        facts.house = `Narrow Rowhouse ${built.w.toFixed(1)}x${built.d.toFixed(1)}m ${built.storeys}st kind=${h ? h.kind : "none"}`;
        facts.groundRooms = `floor0=[${rooms0}]`;
        facts.doors = `${hdoors.length} interior doors (${blocked} blocked): ${dList.slice(0, 4).join(" | ")}`;
      }
      facts.metroRows = `${AU.metroStats.rowTotal} metro rowhouses: ${AU.metroStats.rowNarrowNoFoyer} narrow WITHOUT entry foyer`;
    }
  }

  cam.updateMatrixWorld(true);
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const canvas = CBZ.renderer && CBZ.renderer.domElement;
  for (const child of Array.from(document.body.children)) {
    if (child === canvas || (canvas && child.contains && child.contains(canvas)) || child.id === "__telOverlay") continue;
    child.style.visibility = "hidden";
  }

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:54px;left:22px;font-size:19px;font-weight:800;max-width:740px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:84px;left:24px;color:#d6e4ee;font-size:11px;max-width:680px;line-height:1.4;background:rgba(10,16,24,.62);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join("\n");
  q("facts").style.cssText = "position:absolute;left:22px;bottom:20px;white-space:pre-wrap;font:11.5px ui-monospace,Menlo,monospace;color:#9fe8c3;background:rgba(10,16,24,.82);padding:8px 12px;border-radius:7px;max-width:1120px;line-height:1.45";
  return { ok: true, metrics, facts };
}

export default {
  id: "tenant-entrance-layout",
  title: "Gang City: Tenant spawn, doorways & building entrance layouts",
  defaultBefore: "local",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    tenantBlockedDoors: { label: "Impassable doorways on Tenant floor", better: "lower" },
    tenantLockedIn: { label: "Tenant spawned locked inside unit", better: "lower" },
    annexAptNoLobby: { label: "East Island residential blocks without ground lobby", better: "lower" },
    metroAptNoLobby: { label: "Metro apartment blocks failing resPlan lobby", better: "lower" },
    rowNarrowNoFoyer: { label: "Narrow metro rowhouses without entry foyer", better: "lower" },
  },
  subjects,
  stage,
};
