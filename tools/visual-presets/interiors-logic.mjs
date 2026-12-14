/*
  interiors-logic.mjs — Gang City interior architectural logic & club nightlife.

  Six interiors in one deterministic city (seed 90210), framed from building-local
  coordinates so BEFORE (origin/main) and AFTER (fix/interior-logic) photograph
  the exact same buildings:
    1. apartment-foyer          — outside/at the open street door of a multi-unit
                                  apartment tower, looking straight into the ground
                                  entrance foyer (no-regression check).
    2. casino-from-door         — outskirts Royale Casino (city/casino.js) just inside
                                  the front door looking toward the back wall (BEFORE:
                                  empty undressed shell; AFTER: dressed gaming floor,
                                  cashier cage, and solid BOH wall hiding the vault).
    3. casino-back-room         — inside Royale Casino's BOH corridor looking at the
                                  side-facing steel count-room door & count clerk.
    4. casino-flagship-from-door— Downtown The Golden Ace Casino (games/casino.js)
                                  from the front entrance (no-regression check that
                                  its walled cage/count room hides the safe).
    5. club-floor               — Velvet Club at night, looking across the glowing
                                  LED dance floor, dancers, overhead moving-head beams
                                  & mirror ball straight toward the DJ booth.
    6. bank-lift                — Meridian Trust (2+ storey bank), standing in the
                                  banking hall looking at the elevator alcove and the
                                  adjacent teller-line partition wall.

  STAGING (both sides, zero typed world coordinates):
  - Lots come from CBZ.city.arena sorted deterministically by (i, j) + predicate
    using ONLY properties that exist on both builds.
  - rAF is frozen after #bootload hides; CBZ.stepSim advances ~2.5 s per shot so
    lazy rooms, fit-outs, club dancers, staff, and animated lighting settle.
  - Every new hook is feature-detected so origin/main renders cleanly with zero
    JavaScript exceptions.
*/

const READY =
  "document.getElementById('playBtn') && document.querySelector('.mode-btn[data-mode=\"city\"]')";

export default {
  id: "interiors-logic",
  title: "Gang City interior logic: dressed casinos with hidden vaults, real foyers, clean lift alcoves, live Velvet Club",
  description:
    "Six interiors in one deterministic city (seed 90210), photographed from the same building-local cameras on both sides. " +
    "Checks apartment tower ground foyers (never dumping the street door straight into a flat), outskirts Royale Casino dressing " +
    "and vault concealment behind a full-height back-of-house wall, Downtown flagship Golden Ace no-regression, Velvet Club nightlife " +
    "(dancers, DJ, staff, glowing LED dance floor & overhead lighting rig at night), and bank elevator placement clear of the teller-line wall.",
  beforeLabel: "BEFORE · origin/main",
  afterLabel: "AFTER · interior logic",
  pairNote: "Same seed (90210), same deterministic lots, building-local cameras",
  defaultFocus: "Does the layout obey real building logic — clear entrances, dressed venues with hidden back-of-house, clash-free lifts, and a living club?",
  viewport: { width: 1180, height: 720 },
  urlParams: { seed: 90210 },
  stageTimeoutMs: 480000,
  readyExpression: READY,
  subjects: [
    {
      id: "apartment-foyer",
      label: "Apartment tower — from the open street door",
      focus: "Looking straight in through the open front door: a real entrance foyer, never a personal flat directly behind the street door.",
    },
    {
      id: "casino-from-door",
      label: "Royale Casino — from the front entrance",
      focus: "BEFORE: outskirts Royale Casino was never dressed (empty shell). AFTER: full gaming floor, cashier cage, and a solid back-of-house partition hiding the count room completely.",
    },
    {
      id: "casino-back-room",
      label: "Royale Casino — back-of-house corridor & count room",
      focus: "BEFORE: empty undressed rear room. AFTER: screened inside the back-of-house corridor with a side-facing steel count-room door and count clerk.",
    },
    {
      id: "casino-flagship-from-door",
      label: "Golden Ace Casino (flagship) — from the front entrance",
      focus: "No-regression check on Downtown's flagship casino (games/casino.js): public gaming floor with walled cage/count room keeping the safe screened from the street door.",
    },
    {
      id: "club-floor",
      label: "The Velvet Club — dance floor, lighting rig & DJ booth at night",
      focus: "BEFORE: empty static room at midnight. AFTER: glowing animated LED dance floor, 22 live dancers, overhead moving-head beams + mirror ball, and DJ booth behind the floor.",
    },
    {
      id: "bank-lift",
      label: "Bank — elevator alcove and teller partition",
      focus: "BEFORE: the bank's solid teller-line wall slices straight through the elevator cab and apron. AFTER: the lift alcove sits cleanly in the public banking hall clear of all walls.",
    },
  ],
  metrics: {
    aptGroundLobby: {
      label: "Apartment tower has a real ground-floor lobby clear of residential units (1 = yes)",
      unit: "",
      better: "higher",
    },
    casinoDressed: {
      label: "Royale Casino dressed with layout and count room / safe (1 = dressed)",
      unit: "",
      better: "higher",
    },
    vaultVisibleFromDoor: {
      label: "Casino count-room / vault door visible in a straight 2D line from the street door (0 = hidden)",
      unit: "",
      better: "lower",
    },
    clubDancers: {
      label: "Live dancers on The Velvet Club dance floor at night",
      unit: "dancers",
      better: "higher",
    },
    bankLiftWallClash: {
      label: "Foreign solid walls intersecting the bank elevator cab interior or boarding apron (0 = clean)",
      unit: "clashes",
      better: "lower",
    },
  },
  metricsNote:
    "All five metrics are measured directly off the live scene/colliders identically on both builds via feature detection: " +
    "aptGroundLobby verifies the tower's ground floor has a lobby with zero residential unit overlap in the street-door aisle; " +
    "casinoDressed verifies Royale Casino has a real _casinoLay and count room/safe; " +
    "vaultVisibleFromDoor casts a 2D segment from the casino street door to the vault door against solid interior wall colliders (>= 1.8 m); " +
    "clubDancers reads live GPU/ped dancers on the Velvet Club floor at midnight; " +
    "bankLiftWallClash tests the bank elevator cab interior (clear of its own back/side walls, cheeks, and closed door leaf) and boarding apron against foreign solid wall colliders (>= 1.8 m).",

  stage: async function stageInteriorsLogic(input) {
    const CBZ = window.CBZ;
    const T = window.THREE;
    if (!CBZ || !T) return { ok: false, err: "no CBZ/THREE" };

    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (test, budgetMs, stepMs) => {
      const deadline = Date.now() + budgetMs;
      while (Date.now() < deadline) {
        try { if (test()) return true; } catch (_) {}
        await wait(stepMs || 250);
      }
      return false;
    };

    // ---- boot once per page (identical house pattern) ----------------------
    let S = window.__interiorsLogicSeq;
    if (!S) {
      const booted = await until(
        () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") &&
          document.querySelector('.mode-btn[data-mode="city"]'),
        300000
      );
      if (!booted) return { ok: false, err: "never booted" };
      document.querySelector('.mode-btn[data-mode="city"]').click();
      await wait(250);
      const playing = await until(() => {
        if (CBZ.game.state === "playing") return true;
        const btn = document.getElementById("playBtn");
        if (btn) btn.click();
        return CBZ.game.state === "playing";
      }, 240000, 300);
      if (!playing) return { ok: false, err: "never reached playing" };
      try { if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts"; } catch (_) {}
      try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
      await until(() => {
        const c = document.getElementById("bootload");
        return !c || c.style.display === "none" || !c.isConnected;
      }, 60000, 200);
      window.requestAnimationFrame = function () { return 0; };
      try {
        const c = document.getElementById("bootload");
        if (c) c.style.display = "none";
        if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide();
      } catch (_) {}
      await wait(600);
      for (let i = 0; i < 60; i++) {
        CBZ.hitstop = 0;
        CBZ.slowmo = 0;
        CBZ.stepSim(1 / 60);
      }
      S = window.__interiorsLogicSeq = {};
      window.__cbzVisualCompare = {
        render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
      };
    }

    const step = (secs) => {
      const n = Math.max(1, Math.round(secs * 60));
      for (let i = 0; i < n; i++) {
        CBZ.hitstop = 0;
        CBZ.slowmo = 0;
        CBZ.stepSim(1 / 60);
        if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.dead = false; }
      }
    };

    // Set time of day via real daynight.js API (hour = (phase * 24 + 6) % 24)
    const setHour = (hour) => {
      const phase = (((hour - 6) % 24) + 24) % 24 / 24;
      try { if (typeof CBZ.dayPhase === "function") CBZ.dayPhase(phase); } catch (_) {}
      try { if (typeof CBZ.dayJump === "function") CBZ.dayJump(hour); } catch (_) {}
      try { if (typeof CBZ.setTimeOfDay === "function") CBZ.setTimeOfDay(hour); } catch (_) {}
    };

    const SUBJ = input.subject.id;
    const isNightShot = SUBJ === "club-floor";
    setHour(isNightShot ? 0 : 13);
    step(0.2);

    // ---- deterministic lot pickers (ONLY properties present on both sides) --
    const A = (CBZ.city && CBZ.city.arena) || {};
    const byIJ = (a, c) =>
      ((a.i != null ? a.i : 1e6) - (c.i != null ? c.i : 1e6)) ||
      ((a.j != null ? a.j : 1e6) - (c.j != null ? c.j : 1e6)) ||
      ((a.cx || 0) - (c.cx || 0)) ||
      ((a.cz || 0) - (c.cz || 0));
    const sortLots = (arr) => (arr || [])
      .filter((l) => l && l.building && l.building.w > 8 && l.building.d > 8 && !l.demolished)
      .slice()
      .sort(byIJ);
    const shopLots = sortLots(A.shopLots);
    const homeLots = sortLots(A.homeLots);
    const allLots = sortLots(A.lots);
    const first = (arr, pred) => { for (const l of arr) if (pred(l)) return l; return null; };

    const topsOf = (b) => b.floorTops || [0.14].concat(
      Array.from({ length: b.storeys | 0 }, (_, i) => (i + 1) * (b.FH || 3.2))
    );

    const doorFrameOf = (b) => {
      const dn = b && b.localDoor;
      if (!dn) return null;
      let nx = dn.nx || 0, nz = dn.nz || 0;
      if (Math.abs(nx) >= Math.abs(nz)) {
        nx = Math.abs(dn.x) > 0.1 ? -Math.sign(dn.x) : (nx >= 0 ? 1 : -1);
        nz = 0;
      } else {
        nz = Math.abs(dn.z) > 0.1 ? -Math.sign(dn.z) : (nz >= 0 ? 1 : -1);
        nx = 0;
      }
      const tx = -nz, tz = nx;
      const wt = b.wt != null ? b.wt : 0.4;
      const alongX = Math.abs(nx) > 0.5;
      const depth = alongX ? b.w : b.d;
      const width = alongX ? b.d : b.w;
      return { x: dn.x, z: dn.z, nx, nz, tx, tz, wt, alongX, depth, width };
    };

    // Geometry helpers shared across metrics
    const rectOverlap = (a, c) => {
      const ox = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0);
      const oz = Math.min(a.z1, c.z1) - Math.max(a.z0, c.z0);
      return (ox > 0 && oz > 0) ? { ox, oz } : null;
    };

    const segIntersectsBox2D = (x0, z0, x1, z1, bx0, bx1, bz0, bz1) => {
      let t0 = 0, t1 = 1;
      const dx = x1 - x0, dz = z1 - z0;
      const clips = [[-dx, x0 - bx0], [dx, bx1 - x0], [-dz, z0 - bz0], [dz, bz1 - z0]];
      for (let i = 0; i < 4; i++) {
        const p = clips[i][0], q = clips[i][1];
        if (Math.abs(p) < 1e-9) {
          if (q < 0) return false;
        } else {
          const r = q / p;
          if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
          else { if (r < t0) return false; if (r < t1) t1 = r; }
        }
      }
      return t0 <= t1;
    };

    const isExteriorWallCol = (b, c) => {
      const ox = b.ox || 0, oz = b.oz || 0, wt = b.wt != null ? b.wt : 0.4;
      const ix0 = -b.w / 2 + wt, ix1 = b.w / 2 - wt;
      const iz0 = -b.d / 2 + wt, iz1 = b.d / 2 - wt;
      const x0 = c.minX - ox, x1 = c.maxX - ox, z0 = c.minZ - oz, z1 = c.maxZ - oz;
      const EPS = 0.08;
      return x1 <= ix0 + EPS || x0 >= ix1 - EPS || z1 <= iz0 + EPS || z0 >= iz1 - EPS;
    };

    const openStreetDoorOf = (b, df) => {
      if (!df || !CBZ.cityDoorsGet) return;
      const ox = b.ox || 0, oz = b.oz || 0;
      const wx = ox + df.x, wz = oz + df.z;
      let best = null, bestD2 = 6.25;
      try {
        for (const dr of CBZ.cityDoorsGet()) {
          if (!dr || dr.demolished) continue;
          const dx = (dr.wx || 0) - wx, dz = (dr.wz || 0) - wz;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; best = dr; }
        }
      } catch (_) {}
      if (!best) return;
      try {
        best.open = true;
        best.hold = Math.max(best.hold || 0, 12);
        best.t = 1;
        const sg = best.swingSign || 1;
        if (best.pivot) best.pivot.rotation.y = (best.maxAng || 1.4) * sg;
        if (best.pivot2) best.pivot2.rotation.y = (best.maxAng2 || -1.4) * sg;
        if (best.colIn && best.col && CBZ.colliderRemove) {
          CBZ.colliderRemove(best.col);
          best.colIn = false;
        }
      } catch (_) {}
    };

    // Deterministic subject lot selection
    const pickAptLot = () => {
      const isMultiRes = (l) => {
        const b = l.building;
        return (b.storeys | 0) >= 2 && !b.hangar && !b.shop && !b.office && !b.abandoned && !!b.localDoor;
      };
      // Prefer a compact multi-unit residential block if loaded (where origin/main lacked resPlan),
      // otherwise pick the first Downtown multi-unit apartment tower by (i, j) — identical on both builds.
      return first(homeLots, (l) => isMultiRes(l) && Math.min(l.building.w, l.building.d) < 10.5) ||
        first(homeLots, isMultiRes) ||
        first(allLots, (l) => (l.kind === "tower" || l.kind === "home") && isMultiRes(l));
    };
    const pickCasinoLot = () =>
      // Prefer an outskirts/city-casino lot (e.g. Royale Casino) not claimed by games/casino.js,
      // since Downtown's Golden Ace is claimed by games/casino.js (_gamePkg) in the live browser.
      first(shopLots, (l) => l.kind === "casino" && !l._gamePkg) ||
      first(allLots, (l) => l.kind === "casino" && !l._gamePkg) ||
      first(shopLots, (l) => l.kind === "casino") ||
      first(allLots, (l) => l.kind === "casino");
    const pickCasinoFlagshipLot = () =>
      first(shopLots, (l) => l.kind === "casino" && !!l._gamePkg) ||
      first(allLots, (l) => l.kind === "casino" && !!l._gamePkg) ||
      first(shopLots, (l) => l.kind === "casino") ||
      first(allLots, (l) => l.kind === "casino");
    const pickClubLot = () =>
      (A.clubLot && A.clubLot.building ? A.clubLot : null) ||
      first(shopLots, (l) => l.kind === "bar") ||
      first(allLots, (l) => l.kind === "bar");
    const pickBankLot = () =>
      first(shopLots, (l) => l.kind === "bank" && (l.building.storeys | 0) >= 2 && !!l.building.lift) ||
      first(shopLots, (l) => l.kind === "bank" && (l.building.storeys | 0) >= 2) ||
      first(allLots, (l) => l.kind === "bank" && (l.building.storeys | 0) >= 2) ||
      first(shopLots, (l) => l.kind === "bank");

    let lot = null;
    if (SUBJ === "apartment-foyer") lot = pickAptLot();
    else if (SUBJ === "casino-from-door" || SUBJ === "casino-back-room") lot = pickCasinoLot();
    else if (SUBJ === "casino-flagship-from-door") lot = pickCasinoFlagshipLot();
    else if (SUBJ === "club-floor") lot = pickClubLot();
    else if (SUBJ === "bank-lift") lot = pickBankLot();
    if (!lot || !lot.building) return { ok: false, err: "no lot for " + SUBJ };

    const b = lot.building;
    const tops = topsOf(b);
    const baseY = tops[0] != null ? tops[0] : 0.14;
    const ox = b.ox != null ? b.ox : (lot.cx || 0);
    const oz = b.oz != null ? b.oz : (lot.cz || 0);
    const wt = b.wt != null ? b.wt : 0.4;
    const df = doorFrameOf(b) || { x: -b.w / 2, z: 0, nx: 1, nz: 0, tx: 0, tz: 1, wt, alongX: true, depth: b.w, width: b.d };

    // Building-local eye/look + player stand point (defaults to eye)
    let eye = { x: 0, z: 0 };
    let look = { x: 0, z: 0 };
    let eyeY = baseY + 1.62;
    let lookY = baseY + 1.28;
    let standAt = null;

    const inPt = (inFromOuter, lat) => ({
      x: df.x + df.nx * inFromOuter + df.tx * lat,
      z: df.z + df.nz * inFromOuter + df.tz * lat,
    });

    if (SUBJ === "apartment-foyer") {
      // Stand just outside the street door looking straight in through the open doorway
      eye = inPt(-0.55, 0);
      look = inPt(Math.min(df.depth - wt - 0.8, 6.8), 0);
      eyeY = baseY + 1.62;
      lookY = baseY + 1.26;
      // Place player just inside the foyer so storey-0 lazy fit-out builds & lights cleanly
      standAt = inPt(wt + 2.2, 0);
    } else if (SUBJ === "casino-from-door" || SUBJ === "casino-flagship-from-door") {
      // Stand just inside the street door looking straight toward the back wall.
      // Player stands inside the casino BEFORE step(1.2) + step(1.3) so lazy 3D
      // furniture (city/casino.js BUILD_R=70 or games/casino.js) builds & renders.
      eye = inPt(wt + 1.15, 0);
      look = inPt(df.depth - wt - 1.5, 0);
      eyeY = baseY + 1.65;
      lookY = baseY + 1.32;
      standAt = inPt(wt + 3.2, 0);
    } else if (SUBJ === "casino-back-room") {
      const v = lot._vaultRoom || null;
      const lay = lot._casinoLay || null;
      const hDeep = df.depth / 2 - wt;
      const hTan = df.width / 2 - wt;
      if (v && v.plx != null && v.plz != null) {
        const vinx = v.inx || 0, vinz = v.inz || 0;
        if (lay && lay.boh) {
          // AFTER: stand clearly inside the BOH corridor looking directly at the
          // side-facing steel count-room door & count clerk. Derive backDist from
          // bohL0..bohL1 so 18x16 (Royale Casino) and 27x27 shells never clip a wall.
          const vLat = v.plx * df.tx + v.plz * df.tz;
          const outLat = -(vinx * df.tx + vinz * df.tz);
          const corrMid = ((lay.boh.bohDep + (lay.boh.pt || 0.24) / 2) + (hDeep - 0.22)) / 2;
          if (Math.abs(outLat) > 0.5) {
            const outDir = Math.sign(outLat);
            const farEnd = outDir > 0 ? lay.boh.bohL1 : lay.boh.bohL0;
            const avail = Math.abs(farEnd - vLat);
            const backDist = Math.max(1.8, Math.min(3.5, avail - 0.85));
            const camLat = vLat + outDir * backDist;
            eye = {
              x: df.nx * corrMid + df.tx * camLat,
              z: df.nz * corrMid + df.tz * camLat,
            };
          } else {
            eye = {
              x: v.plx - vinx * 2.8,
              z: v.plz - vinz * 2.8,
            };
          }
          look = { x: v.plx, z: v.plz };
        } else {
          // BEFORE: exposed count-room door faces the public gaming floor; stand
          // ~3.2 m in front of it, clamped cleanly inside the interior shell.
          const rawX = v.plx - vinx * 3.2;
          const rawZ = v.plz - vinz * 3.2;
          const dVal = Math.max(-hDeep + 1.0, Math.min(hDeep - 1.0, rawX * df.nx + rawZ * df.nz));
          const lVal = Math.max(-hTan + 1.0, Math.min(hTan - 1.0, rawX * df.tx + rawZ * df.tz));
          eye = { x: df.nx * dVal + df.tx * lVal, z: df.nz * dVal + df.tz * lVal };
          look = { x: v.plx, z: v.plz };
        }
      } else {
        eye = inPt(df.depth - wt - 5.5, 0);
        look = inPt(df.depth - wt - 0.5, 0);
      }
      eyeY = baseY + 1.58;
      lookY = baseY + 1.32;
      standAt = eye;
    } else if (SUBJ === "club-floor") {
      // Compute the exact dance-floor & DJ-booth frame club.js uses on both builds
      const halfIn = df.depth / 2;
      const Tf = df.width / 2 - wt;
      const back = df.depth - wt;
      const h01 = (x, z, salt) => {
        if (CBZ.hash01) return CBZ.hash01(x, z, salt);
        let h = (Math.imul(((x * 100) | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(((z * 100) | 0) + 0x632be5ab, 0xc2b2ae35)) >>> 0;
        const str = String(salt || "");
        for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x27d4eb2f) >>> 0;
        h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
        return (h >>> 0) / 4294967296;
      };
      const s = h01(lot.cx || ox, lot.cz || oz, "clubdj") < 0.5 ? -1 : 1;
      const cFront = back - 3.6;
      const dfH = Math.max(1.2, Math.min(2.4, Tf - 2.3, (cFront - 1.2 - 2.6) / 2));
      const dfD = Math.max(2.6 + dfH, Math.min(halfIn, cFront - 1.4 - dfH));
      // Stand alongside the dance floor on the -s side (clear of VIP booths, -z lift,
      // and front high-tops, well > 10 m from the outside bouncer) and look STRAIGHT
      // across the LED dance floor & 22 dancers directly AT the DJ booth on the +s wall.
      // Overhead truss, moving heads, volumetric beams & mirror ball sit right above
      // the foreground dancers while the DJ booth sits dead-center behind them.
      const eyeLat = -s * Math.min(Tf - 2.4, dfH + 3.8);
      const eyeDep = Math.max(wt + 4.8, dfD - 0.6);
      const lookLat = s * (Tf - 0.75);
      const lookDep = dfD;
      eye = inPt(eyeDep, eyeLat);
      look = inPt(lookDep, lookLat);
      eyeY = baseY + 1.65;
      lookY = baseY + 1.38;
      standAt = eye;
    } else if (SUBJ === "bank-lift") {
      // Frame Meridian Trust's elevator alcove and adjacent teller-line partition
      // from the open public banking hall (clear of waiting benches, queue belts,
      // and loan desks; identical building-local camera on both builds).
      const bp = (typeof CBZ.bankPlan === "function") ? (() => { try { return CBZ.bankPlan(b); } catch (_) { return null; } })() : null;
      if (bp && bp.hall1 != null && bp.hT != null) {
        const s = bp.s || -1;
        // W(dep, u) in bank.js: depth from outer door wall, lateral = s * u
        const bPt = (dep, u) => ({
          x: bp.inx * (dep - df.depth / 2) + bp.tx * (s * u),
          z: bp.inz * (dep - df.depth / 2) + bp.tz * (s * u),
        });
        eye = bPt(Math.max(wt + 3.0, bp.hall1 - 5.4), Math.min(bp.hT - 4.5, 5.6));
        look = bPt(Math.max(wt + 2.0, bp.hall1 - 1.4), bp.hT - 0.9);
      } else {
        // Fallback for compact/non-full bank shells: aim at lift peek if present
        const pk = (typeof CBZ.cityLiftPeek === "function") ? CBZ.cityLiftPeek(b) : null;
        if (pk && pk.f) {
          const lf = pk.f;
          const lx = lf.px - lf.nx * (wt + 1.2) + lf.tx * (pk.lat || 0);
          const lz = lf.pz - lf.nz * (wt + 1.2) + lf.tz * (pk.lat || 0);
          eye = { x: lx - lf.nx * 5.2 - df.nx * 2.2, z: lz - lf.nz * 5.2 - df.nz * 2.2 };
          look = { x: lx, z: lz };
        } else {
          eye = inPt(wt + 3.0, -2.0);
          look = inPt(df.depth * 0.55, 2.0);
        }
      }
      eyeY = baseY + 1.65;
      lookY = baseY + 1.35;
      standAt = eye;
    }

    // Clamp stand/eye strictly inside the outer footprint for safety
    const P = CBZ.player;
    const pLoc = standAt || eye;
    const put = () => {
      if (!P || !P.pos) return;
      P.pos.set(ox + pLoc.x, baseY + 0.1, oz + pLoc.z);
      if (P.vel) { P.vel.x = 0; P.vel.y = 0; P.vel.z = 0; }
      if (CBZ.playerChar && CBZ.playerChar.group) {
        CBZ.playerChar.group.position.copy(P.pos);
        CBZ.playerChar.group.visible = false;
      }
    };

    if (SUBJ === "apartment-foyer") openStreetDoorOf(b, df);
    put();
    step(1.2);
    if (isNightShot) setHour(0);
    if (SUBJ === "apartment-foyer") openStreetDoorOf(b, df);
    put();
    step(1.3);
    if (SUBJ === "apartment-foyer") openStreetDoorOf(b, df);
    put();

    // Position the live camera cleanly in building-local coordinates
    const cam = CBZ.camera;
    cam.position.set(ox + eye.x, eyeY, oz + eye.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(ox + look.x, lookY, oz + look.z);
    const wantFov = SUBJ === "club-floor" ? 74 : 72;
    if (cam.fov && cam.fov < wantFov) { cam.fov = wantFov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);

    // ---- Honest, feature-detected metrics (identical logic on both builds) --
    const metrics = {};

    if (SUBJ === "apartment-foyer") {
      let hasLobby = false;
      let unitHitsDoor = false;
      try {
        const site = (typeof CBZ.fitoutSiteOf === "function") ? CBZ.fitoutSiteOf(b) : null;
        const fl0 = site && site.floors && site.floors[0];
        const info0 = fl0 && fl0.info;
        hasLobby = Boolean(
          b.lobbyRect0 ||
          (fl0 && fl0.prog === "lobby") ||
          (info0 && (info0.lobby || info0.foyer || (info0.plan && info0.plan.lobby)))
        );
        const units = [];
        if (info0 && Array.isArray(info0.units)) {
          for (const u of info0.units) if (u && u.kind !== "laundry" && u.kind !== "office") units.push(u);
        }
        if (Array.isArray(b.unitRects0)) {
          for (const u of b.unitRects0) if (u && u.kind !== "laundry" && u.kind !== "office") units.push(u);
        }
        const a0 = inPt(wt, -1.0), a1 = inPt(wt + 3.0, 1.0);
        const aisle = { x0: Math.min(a0.x, a1.x), x1: Math.max(a0.x, a1.x), z0: Math.min(a0.z, a1.z), z1: Math.max(a0.z, a1.z) };
        for (const u of units) {
          if (u.x0 == null) continue;
          const ov = rectOverlap(aisle, u);
          if (ov && ov.ox > 0.08 && ov.oz > 0.08) { unitHitsDoor = true; break; }
        }
      } catch (_) {}
      metrics.aptGroundLobby = (hasLobby && !unitHitsDoor) ? 1 : 0;
    }

    if (SUBJ === "casino-from-door" || SUBJ === "casino-back-room" || SUBJ === "casino-flagship-from-door") {
      if (SUBJ === "casino-from-door" || SUBJ === "casino-back-room") {
        const hasLay = !!lot._casinoLay;
        const hasVault = !!(lot._vaultRoom || (lot._casinoLay && lot._casinoLay.safe));
        metrics.casinoDressed = (hasLay && hasVault) ? 1 : 0;
      }
      let visible = 0;
      try {
        const v = lot._vaultRoom;
        if (v && v.x != null && v.z != null) {
          const sx = ox + df.x + df.nx * (wt + 0.35);
          const sz = oz + df.z + df.nz * (wt + 0.35);
          const tx = v.x - (v.inx || 0) * 0.35;
          const tz = v.z - (v.inz || 0) * 0.35;
          let blocked = false;
          const cols = CBZ.colliders || [];
          for (let i = 0; i < cols.length; i++) {
            const c = cols[i];
            if (!c || c === v.col || c.door || c.grille) continue;
            if (c.maxX < ox - b.w / 2 || c.minX > ox + b.w / 2 || c.maxZ < oz - b.d / 2 || c.minZ > oz + b.d / 2) continue;
            if (isExteriorWallCol(b, c)) continue;
            const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 0;
            if (y1 - y0 < 1.8 || y1 < baseY + 1.8 || y0 > baseY + 1.2) continue;
            const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ;
            if (Math.max(dx, dz) < 1.0 && !c.wall && !c.partition) continue;
            if (segIntersectsBox2D(sx, sz, tx, tz, c.minX, c.maxX, c.minZ, c.maxZ)) {
              blocked = true;
              break;
            }
          }
          visible = blocked ? 0 : 1;
        }
      } catch (_) {}
      metrics.vaultVisibleFromDoor = visible;
    }

    if (SUBJ === "club-floor") {
      let dancers = 0;
      try {
        const au = (typeof CBZ.cityClubRoomAudit === "function") ? CBZ.cityClubRoomAudit() : null;
        if (au && typeof au.dancers === "number") dancers = Math.max(dancers, au.dancers | 0);
        const peds = CBZ.cityPeds || [];
        let pedDancers = 0;
        for (let i = 0; i < peds.length; i++) {
          const p = peds[i];
          if (!p || p.dead || !p.pos) continue;
          if (Math.abs(p.pos.x - ox) > b.w / 2 || Math.abs(p.pos.z - oz) > b.d / 2) continue;
          const pose = p.char && p.char.pose;
          if (pose === "dance" || pose === "danceB" || p._clubDancer) pedDancers++;
        }
        dancers = Math.max(dancers, pedDancers);
      } catch (_) {}
      metrics.clubDancers = dancers;
    }

    if (SUBJ === "bank-lift") {
      let clashes = 0;
      try {
        const pk = (typeof CBZ.cityLiftPeek === "function") ? CBZ.cityLiftPeek(b) : null;
        if (pk && pk.f) {
          const f = pk.f, off = pk.lat || 0;
          const V = pk.V || { frameLat: 1.02, side: 1.04, gdoor: 2.0, dhw: 0.78 };
          const P2 = (lat, dep) => ({
            x: f.px - f.nx * (wt + dep) + f.tx * (off + lat),
            z: f.pz - f.nz * (wt + dep) + f.tz * (off + lat),
          });
          const rectOf = (l0, l1, d0, d1) => {
            const a = P2(l0, d0), q = P2(l1, d1);
            return { x0: Math.min(a.x, q.x), x1: Math.max(a.x, q.x), z0: Math.min(a.z, q.z), z1: Math.max(a.z, q.z) };
          };
          // Stay strictly inside the lift's OWN structural envelope so its back wall
          // (dep 0..0.16), side walls (|lat| side ± 0.08), door-frame cheeks
          // (|lat| frameLat ± 0.30 @ dep gdoor+0.04 ± 0.275), and closed door leaf
          // (dep gdoor ± 0.07) are NEVER counted as foreign wall clashes.
          const gdoor = V.gdoor || 2.0;
          const sideW = V.side || 1.04;
          const dhw = V.dhw || 0.78;
          const cabInnerHalf = Math.max(0.4, Math.min(dhw + 0.07, sideW - 0.19));
          const cabInner = rectOf(-cabInnerHalf, cabInnerHalf, 0.25, gdoor - 0.32);
          const apronHalf = Math.max(0.4, dhw - 0.08);
          const apron = rectOf(-apronHalf, apronHalf, gdoor + 0.38, gdoor + 1.25);
          const cols = CBZ.colliders || [];
          const seen = new Set();
          for (let i = 0; i < cols.length; i++) {
            const c = cols[i];
            if (!c || c.door) continue;
            if (c.maxX < ox - b.w / 2 || c.minX > ox + b.w / 2 || c.maxZ < oz - b.d / 2 || c.minZ > oz + b.d / 2) continue;
            if (isExteriorWallCol(b, c)) continue;
            const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 0;
            if (y1 - y0 < 1.8 || y1 <= baseY + 0.35 || y0 >= baseY + 2.45) continue;
            const lb = { x0: c.minX - ox, x1: c.maxX - ox, z0: c.minZ - oz, z1: c.maxZ - oz };
            const ovC = rectOverlap(cabInner, lb);
            const ovA = rectOverlap(apron, lb);
            if ((ovC && ovC.ox >= 0.08 && ovC.oz >= 0.08) || (ovA && ovA.ox >= 0.08 && ovA.oz >= 0.08)) {
              const key = `${lb.x0.toFixed(1)},${lb.z0.toFixed(1)},${lb.x1.toFixed(1)},${lb.z1.toFixed(1)}`;
              if (!seen.has(key)) { seen.add(key); clashes++; }
            }
          }
        }
      } catch (_) {}
      metrics.bankLiftWallClash = clashes;
    }

    return {
      ok: true,
      lot: { i: lot.i, j: lot.j, kind: lot.kind, name: b.name || null, storeys: b.storeys | 0 },
      floor: 0,
      metrics,
    };
  },
};
