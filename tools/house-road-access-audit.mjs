#!/usr/bin/env node
/* ============================================================================
   tools/house-road-access-audit.mjs — Exhaustive Pure-Node Road-Access Audit

   Audits EVERY house, farmstead, rowhouse, perimeter apartment, town home,
   village hut, outskirts lot, Zillow land parcel, biome dwelling, and estate
   across Gang City without launching Chrome (~2 s runtime).

   Usage:
     node tools/house-road-access-audit.mjs [--root <dir>] [--seeds 90210,1,2,4,5] [--strict] [--json]
============================================================================ */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const hasFlag = (f) => argv.includes(f);
const getOpt = (f, d) => {
  const i = argv.indexOf(f);
  return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d;
};

const ROOT = path.resolve(getOpt("--root", path.resolve(HERE, "..")));
const STRICT = hasFlag("--strict");
const AS_JSON = hasFlag("--json");
const SEEDS = String(getOpt("--seeds", "90210"))
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n) && n > 0);
if (!SEEDS.length) SEEDS.push(90210);

const require = createRequire(import.meta.url);
const snap = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/metro-world-snapshot.json"), "utf8"));

function readSrc(rel) {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

function makeCityEnv(seed) {
  const ctx2d = new Proxy(
    {
      measureText: (t) => ({ width: String(t).length * 8 }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      createPattern: () => ({}),
    },
    {
      get: (t, k) => (t[k] !== undefined ? t[k] : typeof k === "string" ? () => {} : undefined),
      set: (t, k, v) => { t[k] = v; return true; },
    }
  );
  const document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d, style: {} }),
    getElementById: () => null,
    body: { appendChild() {} },
    head: { appendChild() {} },
    addEventListener() {},
  };
  const win = {
    console, Math, Date, JSON, Object, Array, Number, String, Boolean, RegExp,
    Set, Map, WeakMap, WeakSet, Float32Array, Uint16Array, Uint32Array, Int16Array,
    Int32Array, Uint8Array, Float64Array, document, performance: { now: () => Date.now() },
    navigator: { userAgent: "node-audit" }, innerWidth: 1280, innerHeight: 720,
    devicePixelRatio: 1, setTimeout, clearTimeout, addEventListener() {},
  };
  win.window = win;
  win.self = win;
  win.globalThis = win;
  win.CBZ = { CONFIG: {}, WORLD_SEED: seed };
  const context = vm.createContext(win);
  function load(rel) {
    const code = readSrc(rel);
    if (!code) throw new Error("Missing file: " + rel);
    vm.runInContext(code, context, { filename: rel });
  }
  load("src/vendor/three.r187.js");
  return { win, load, context, CBZ: win.CBZ, THREE: win.THREE };
}

function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t, qz = az + dz * t;
  return { d: Math.hypot(px - qx, pz - qz), t, qx, qz };
}

function polySegDist(x, z, pts, closed) {
  let best = { d: 1e9, pt: [x, z], hw: 0 };
  const n = pts.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const ax = Array.isArray(a) ? a[0] : a.x, az = Array.isArray(a) ? a[1] : a.z;
    const bx = Array.isArray(b) ? b[0] : b.x, bz = Array.isArray(b) ? b[1] : b.z;
    const r = segDist(x, z, ax, az, bx, bz);
    if (r.d < best.d) best = { d: r.d, pt: [r.qx, r.qz] };
  }
  return best;
}

function L2W(b, lx, lz) {
  const r = +b.rot || 0, c = Math.cos(r), s = Math.sin(r);
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
}

// ============================================================================
//  1) METRO + COUNTRYSIDE AUDIT (using live planners + ground + house_metro)
// ============================================================================
function auditMetroAndCountryside(seed) {
  const env = makeCityEnv(seed);
  const { CBZ, load } = env;
  CBZ.onUpdate = () => {};
  CBZ.onAlways = () => {};
  CBZ.colliders = [];
  CBZ.addLandmass = () => {};
  CBZ.registerCityRegion = () => {};
  CBZ.registerCityWaterBody = () => {};
  CBZ.cityGroundHeightAt = () => 0;
  CBZ.floorAt = () => 0;
  CBZ.assets = { define() {}, has() { return false; }, get() { return null; } };
  CBZ.hash01 = (x, z, s) => {
    let h = (Math.round(x * 16) * 374761393 + Math.round(z * 16) * 668265263 + (s | 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  CBZ.cmat = (c) => ({ color: c });

  // World plan + highways + metro stack
  load("src/world/worldplan.js");
  load("src/city/highways.js");
  load("src/city/highwaynet.js");
  load("src/city/zoning.js");
  load("src/city/metroplan.js");
  load("src/city/metro_ground.js");
  load("src/city/metro_fabric.js");
  load("src/city/house_yard.js");
  load("src/city/house_metro.js");
  load("src/city/metro.js");
  load("src/city/countryside.js");

  // Also restore snapshot hw fallback if worldPlan didn't emit a route
  const city = {
    regions: snap.regions.map((r) => Object.assign({ kind: "rect" }, r)),
    roads: snap.roads.map((r) => ({ x: r[0], z: r[1], vertical: !!r[2], len: r[3], w: r[4], district: r[5],
      rural: r[5] === "highway" && (r[4] || 11) <= 13 })),
    minX: snap.city.minX, maxX: snap.city.maxX, minZ: snap.city.minZ, maxZ: snap.city.maxZ,
    center: { x: 0, z: 0 },
    annex: snap.annex,
  };
  // Include Coyle farmland road in city.roads just like world
  city.roads.push({ x: 2560, z: -702.75, vertical: true, len: 1194.5, w: 24, district: "highway", rural: true, owner: "farmland" });

  // Override highwayNetTable from snap for metro planning determinism matching metro-plan-check
  const origHwFn = CBZ.highwayNetTable;
  CBZ.highwayNetTable = () => snap.hw;
  CBZ.HIGHWAY_NET_HALF = snap.H;

  const metrics = {
    seed,
    metroHouses: 0,
    metroRefused: 0,
    farmsteadsTotal: 0,
    farmsteadsBroken: 0,
    collectorHouses: 0,
    collectorSidewalkHit: 0,
    driveMisaligned: 0,
    fenceOnAsphalt: 0,
    rowhousesTotal: 0,
    rowhousesNoRoad: 0,
    aptsTotal: 0,
    aptsLandlocked: 0,
    slicedGradePads: 0,
    countryHouses: 0,
    countryFenceInRoad: 0,
    countryDriveBad: 0,
  };
  const samples = [];
  const pushSample = (tag, info) => { if (samples.length < 30) samples.push(tag + ": " + info); };

  const planned = [];
  const cities = [];
  CBZ.metroCities = cities;

  for (const site of CBZ.metroLib.siteTable(city)) {
    const P = CBZ.metroLib.planSite(city, site, planned);
    const regions = CBZ.metroLib.planRegions(P);
    planned.push({ id: site.id, regions, plan: P });
    const S = CBZ.metroGround.solve(P);
    const M = { id: site.id, name: site.name, tier: site.tier, biome: site.biome, plan: P, solve: S, ground: { solve: S } };
    cities.push(M);
    for (const rg of regions) city.regions.push(Object.assign({ biome: "metro", metro: site.id }, rg));

    // Check grade corridor slicing (pad street ending abruptly right at excl without grid)
    for (const cr of P.corridors || []) {
      if (!cr.grade) continue;
      for (const pad of S.pads || []) {
        const hit = cr.ax === "x"
          ? (pad.x1 > cr.at + cr.half && pad.x0 < cr.at - cr.half && pad.z1 > cr.a0 && pad.z0 < cr.a1)
          : (pad.z1 > cr.at + cr.half && pad.z0 < cr.at - cr.half && pad.x1 > cr.a0 && pad.x0 < cr.a1);
        if (hit && pad.ribs && pad.ribs.length) {
          metrics.slicedGradePads++;
          pushSample("SLICED_GRADE_PAD", `${site.id} pad ${pad.cell}`);
        }
      }
    }

    // Build collector index per pad for sidewalk checks
    const colSegs = [];
    for (const s of P.streets || []) {
      if (s.k !== "col" || !s.pts) continue;
      for (let i = 0; i < s.pts.length - 1; i++) {
        colSegs.push({ ax: s.pts[i].x, az: s.pts[i].z, bx: s.pts[i + 1].x, bz: s.pts[i + 1].z, h: s.w / 2 });
      }
    }
    const streetDistEdge = (x, z) => {
      let best = 1e9;
      for (const s of P.streets || []) {
        if (!s.pts || s.pts.length < 2) continue;
        const n = s.closed ? s.pts.length : s.pts.length - 1;
        for (let i = 0; i < n; i++) {
          const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length];
          const d = segDist(x, z, a.x, a.z, b.x, b.z).d - (s.w || 10) / 2;
          if (d < best) best = d;
        }
      }
      for (const b of P.bulbs || []) {
        const d = Math.hypot(x - b.x, z - b.z) - (b.r || 12);
        if (d < best) best = d;
      }
      return best;
    };

    const FK = { none: 0, road: 1, walk: 2, lot: 3, lawn: 4, padRoad: 5, elev: 6, rail: 7, field: 8, excl: 9 };
    const roadDistAlong = (b, lx, startZ) => {
      let dFirstRoad = null;
      for (let t = 0.25; t <= 36; t += 0.25) {
        const wp = L2W(b, lx, startZ + t);
        const kd = S.kindAt(wp[0], wp[1]);
        if (kd === FK.road || kd === FK.padRoad) {
          dFirstRoad = t + (kd === FK.padRoad ? 0.6 : 0); // ROLL=0.6 on padRoad
          break;
        }
      }
      return dFirstRoad;
    };

    for (let i = 0; i < P.bldgs.length; i++) {
      const b = P.bldgs[i];
      if (!b) continue;

      if (b.type === "house") {
        metrics.metroHouses++;
        if (b.farm) {
          metrics.farmsteadsTotal++;
          const fnx = Math.sin(+b.rot || 0), fnz = Math.cos(+b.rot || 0);
          let bestS = null, bestD = 1e9;
          for (const s of P.streets || []) {
            if (!s.pts || s.pts.length < 2) continue;
            const r = polySegDist(b.x, b.z, s.pts, !!s.closed);
            const ed = r.d - (s.w || 9) / 2;
            if (ed < bestD) { bestD = ed; bestS = { pt: r.pt, ed }; }
          }
          const toRoadX = bestS ? bestS.pt[0] - b.x : 0, toRoadZ = bestS ? bestS.pt[1] - b.z : 0;
          const len = Math.hypot(toRoadX, toRoadZ) || 1;
          const dot = (toRoadX / len) * fnx + (toRoadZ / len) * fnz;
          if (!bestS || bestD > 20 || dot <= 0.5) {
            metrics.farmsteadsBroken++;
            pushSample("FARM_BAD", `${site.id} @(${b.x},${b.z}) ed=${bestD.toFixed(1)} dot=${dot.toFixed(2)}`);
          }
        }
        const Lt = CBZ.metroHomes.lotLocal(M, i);
        if (!Lt) {
          metrics.metroRefused++;
          pushSample("METRO_REFUSED", `${site.id} b#${i} (${b.x},${b.z}) exurb=${!!b.exurb} farm=${!!b.farm}`);
          continue;
        }
        // Collector sidewalk + fence check
        if (!b.exurb) {
          const fencePt = L2W(b, 0, b.d / 2 + Lt.front - 0.35);
          let minCol = 1e9;
          for (const cs of colSegs) {
            const d = segDist(fencePt[0], fencePt[1], cs.ax, cs.az, cs.bx, cs.bz).d - cs.h;
            if (d < minCol) minCol = d;
          }
          if (minCol < 6.0) {
            metrics.collectorHouses++;
            if (minCol >= 2.05 && minCol <= 3.65) {
              metrics.collectorSidewalkHit++;
              pushSample("COL_FENCE_SW", `${site.id} b#${i} colDist=${minCol.toFixed(2)}`);
            }
          }
          // Fence corners on road asphalt (ignore perpendicular side perimeter footway if house corner isn't inside road)
          for (const sx of [-1, 1]) {
            const cp = L2W(b, Lt.lcx + sx * (Lt.lotW / 2 - 0.35), b.d / 2 + Lt.front - 0.35);
            const kd = S.kindAt(cp[0], cp[1]);
            const inRoad = kd === FK.padRoad || kd === FK.road;
            if (inRoad) {
              metrics.fenceOnAsphalt++;
              pushSample("FENCE_ON_ROAD", `${site.id} b#${i} kd=${kd} @(${cp[0].toFixed(1)},${cp[1].toFixed(1)})`);
              break;
            }
          }
          // Driveway tip vs road edge
          const dTipLocal = b.d / 2 + Lt.front + (Lt.driveVerge != null ? Lt.driveVerge : 1.0) - 0.02;
          const dRoad = roadDistAlong(b, Lt.driveX, b.d / 2);
          if (dRoad != null) {
            const diff = (dTipLocal - b.d / 2) - dRoad;
            if (Math.abs(diff) > 0.75) {
              metrics.driveMisaligned++;
              pushSample("DRIVE_GAP", `${site.id} b#${i} diff=${diff.toFixed(2)}m`);
            }
          }
        }
      } else if (b.type === "row") {
        metrics.rowhousesTotal++;
        const FACE = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] };
        const dir = b.face === "rot" ? [Math.sin(+b.rot || 0), Math.cos(+b.rot || 0)] : (FACE[b.face] || [0, 1]);
        const hd = Math.abs(dir[0]) > 0.5 ? b.w / 2 : b.d / 2;
        let hitRoad = false;
        for (let t = 0.5; t <= 16; t += 0.5) {
          const x = b.x + dir[0] * (hd + t), z = b.z + dir[1] * (hd + t);
          const kd = S.kindAt(x, z);
          if (kd === FK.road || kd === FK.padRoad) { hitRoad = true; break; }
          if (kd === FK.elev) break;
        }
        if (!hitRoad) {
          metrics.rowhousesNoRoad++;
          pushSample("ROW_NO_ROAD", `${site.id} b#${i} @(${b.x},${b.z}) face=${b.face}`);
        }
      } else if (b.type === "apt") {
        metrics.aptsTotal++;
        let anyRoad = false;
        for (const [dx, dz, hd] of [[0, 1, b.d / 2], [0, -1, b.d / 2], [1, 0, b.w / 2], [-1, 0, b.w / 2]]) {
          const d = streetDistEdge(b.x + dx * (hd + 5), b.z + dz * (hd + 5));
          if (d <= 14) { anyRoad = true; break; }
        }
        if (!anyRoad) {
          metrics.aptsLandlocked++;
          pushSample("APT_LANDLOCKED", `${site.id} b#${i} @(${b.x},${b.z})`);
        }
      }
    }
  }

  // Now Countryside
  if (origHwFn) CBZ.highwayNetTable = origHwFn;
  const Z = CBZ.zoningFor(city);
  const CP = CBZ.countrysidePlan(city, Z);
  const MC = { id: "countryside", plan: CP, ground: null, solve: null };
  CBZ.metroCountryside = MC;

  // Build rural highway polylines (using real highwaySmoothPath if present)
  const ruralPolys = [];
  for (const rt of CBZ.highwayNetTable()) {
    if (!rt.rural) continue;
    const pts = CBZ.highwaySmoothPath ? CBZ.highwaySmoothPath(rt.pts, rt.fillet || 60, 9) : rt.pts;
    ruralPolys.push({ pts, half: (rt.width || 11) / 2 });
  }
  for (const r of city.roads) {
    if (!r || !r.rural || r.metro || r.district !== "highway" || !isFinite(r.x)) continue;
    const h = r.len / 2;
    const pts = r.vertical ? [{ x: r.x, z: r.z - h }, { x: r.x, z: r.z + h }] : [{ x: r.x - h, z: r.z }, { x: r.x + h, z: r.z }];
    ruralPolys.push({ pts, half: (r.w || 11) / 2 });
  }
  const countryRoadDist = (x, z) => {
    let best = 1e9;
    for (const p of ruralPolys) {
      const r = polySegDist(x, z, p.pts, false);
      const d = r.d - p.half;
      if (d < best) best = d;
    }
    return best;
  };

  for (let i = 0; i < CP.bldgs.length; i++) {
    const b = CP.bldgs[i];
    if (!b || b.type !== "house") continue;
    metrics.countryHouses++;
    const Lt = CBZ.metroHomes.lotLocal(MC, i);
    if (!Lt) {
      metrics.countryDriveBad++;
      pushSample("COUNTRY_REFUSED", `b#${i} @(${b.x},${b.z})`);
      continue;
    }
    const fwPos = L2W(b, 0, b.d / 2);
    const fencePos = L2W(b, 0, b.d / 2 + Lt.front - 0.35);
    const dVerge = Lt.driveVerge != null ? Lt.driveVerge : 1.0;
    const tipPos = L2W(b, 0, b.d / 2 + Lt.front + dVerge - 0.02);
    const dFenceRoad = countryRoadDist(fencePos[0], fencePos[1]);
    const dTipRoad = countryRoadDist(tipPos[0], tipPos[1]);
    if (dFenceRoad < 0.2) {
      metrics.countryFenceInRoad++;
      pushSample("COUNTRY_FENCE_IN_ROAD", `b#${i} @(${b.x},${b.z}) dFence=${dFenceRoad.toFixed(2)}m`);
    }
    if (Math.abs(dTipRoad) > 0.45) {
      metrics.countryDriveBad++;
      pushSample("COUNTRY_DRIVE_GAP", `b#${i} @(${b.x},${b.z}) dTip=${dTipRoad.toFixed(2)}m`);
    }
    void fwPos;
  }

  return { metrics, samples };
}

// ============================================================================
//  2) TOWNS, MINI-CITIES, GRAIN TOWNS & FOREIGN VILLAGES AUDIT
// ============================================================================
function auditTownsAndVillages(seed) {
  const env = makeCityEnv(seed);
  const { CBZ, THREE, load } = env;
  CBZ.colliders = []; CBZ.onUpdate = () => {}; CBZ.onAlways = () => {}; CBZ.addLandmass = () => {};
  CBZ.registerCityRegion = () => {}; CBZ.registerCityWaterBody = () => {};
  CBZ.cityGroundHeightAt = () => 0;
  CBZ.hash01 = (x, z, s) => {
    let h = (Math.round(x * 16) * 374761393 + Math.round(z * 16) * 668265263 + (s | 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  CBZ.cmat = (c) => new THREE.MeshLambertMaterial({ color: c });
  CBZ.cityMakeBuilding = (root, x, z, w, d, storeys) => ({ w, d, ox: x, oz: z, storeys, FH: 3.2, lbox() { return null; } });

  load("src/world/worldplan.js");
  load("src/city/streetkit.js");
  load("src/city/cityground.js");
  load("src/city/citytemplates.js");
  load("src/city/villagekit.js");
  load("src/city/settlements.js");
  load("src/city/roadrules.js");
  load("src/city/house_yard.js");
  load("src/city/townplan.js");
  load("src/city/towngen.js");
  load("src/city/countries.js");

  const metrics = {
    kerbedTownsWithHouses: 0,
    kerbedTownsMissingDrops: 0,
    miniGrainGateMisses: 0,
    minicitiesOnLinkRoad: 0,
    onRoadShortDrives: 0,
    villageCompounds: 0,
    villageBadFootpaths: 0,
    villageGateMisses: 0,
  };
  const samples = [];
  const pushSample = (t, info) => { if (samples.length < 25) samples.push(t + ": " + info); };

  // Test all settlements in townplan / towngen
  const tp = CBZ._townPlan;
  const runTown = (label, cfg, linkClearRect) => {
    const root = new THREE.Group();
    const A = { roads: [], lots: [], shopLots: [], homeLots: [] };
    CBZ.streetKit.reset();
    const town = CBZ.buildTown(root, Object.assign({}, cfg, { arena: A }));
    const surf = CBZ.streetKit.surfaces[0];
    const hasInnerHome = town.lots.some((l) => l.kind === "home" && !l.fringe);
    if (surf && hasInnerHome) {
      metrics.kerbedTownsWithHouses++;
      const totalDrives = surf.stats && surf.stats.driveways > 0
        ? surf.stats.driveways
        : (surf.solve && Array.isArray(surf.solve.blocks)
          ? surf.solve.blocks.reduce((acc, b) => acc + (b && Array.isArray(b.drives) ? b.drives.length : 0), 0)
          : 0);
      if (totalDrives <= 0) {
        metrics.kerbedTownsMissingDrops++;
        pushSample("TOWN_NO_DROPS", `${label} homeLots=${town.lots.filter((l) => l.kind === "home" && !l.fringe).length}`);
      }
    }
    if (linkClearRect) {
      for (const s of (town.fringe && town.fringe.sites) || []) {
        if (s.x + s.w / 2 > linkClearRect.minX && s.x - s.w / 2 < linkClearRect.maxX &&
            s.z + s.d / 2 > linkClearRect.minZ && s.z - s.d / 2 < linkClearRect.maxZ) {
          metrics.minicitiesOnLinkRoad++;
          pushSample("LINK_COLLISION", `${label} ${s.kind} @(${s.x},${s.z})`);
        }
      }
    }
  };

  // Templates + country settlements
  for (const id of Object.keys(CBZ.CITY_TEMPLATES || {})) {
    if (id === "village") continue;
    runTown("tpl:" + id, Object.assign({}, CBZ.CITY_TEMPLATES[id], { cx: 3000, cz: 3000, rng: lcg(seed + id.length), district: id }));
  }
  for (const cd of CBZ.COUNTRIES || []) {
    for (const s of cd.settlements || []) {
      const base = CBZ.cityTemplate(s.baseTemplate);
      if (!base) continue;
      if (s.baseTemplate === "village" && tp && tp.villagePlan) {
        // Test villagePlan directly matching minicities/countries call
        const cx = s.cx || 0, cz = s.cz || 0;
        const bw = s.blockW || base.blockW, bd = s.blockD || base.blockD, rw = s.roadW || base.roadW;
        const R = { minX: cx - (s.cols * (bw + rw) + rw) / 2, maxX: cx + (s.cols * (bw + rw) + rw) / 2,
                    minZ: cz - (s.rows * (bd + rw) + rw) / 2, maxZ: cz + (s.rows * (bd + rw) + rw) / 2 };
        const gates = s.gates || [{ x: cx, z: R.minZ, horiz: false, half: 5.5 }];
        const vp = tp.villagePlan({ cx, cz, rect: R, gates, H: CBZ.hash01 });
        for (const e of vp.entries || []) {
          let best = 1e9;
          for (const L of vp.lanes) {
            const d = polySegDist(e.x, e.z, L.pts, false).d - L.half;
            if (d < best) best = d;
          }
          if (best > 2.0) {
            metrics.villageGateMisses++;
            pushSample("VILLAGE_GATE", `${s.name} d=${best.toFixed(1)}`);
          }
        }
        for (let k = 0; k < vp.lots.length; k++) {
          const lt = vp.lots[k];
          metrics.villageCompounds++;
          const dr = lt.door;
          const tgt = lt.laneTarget;
          let reachDist = 1e9;
          if (tgt) {
            const dLane = Math.min(...vp.lanes.map((L) => polySegDist(tgt.x, tgt.z, L.pts, false).d - L.half));
            const dSq = Math.hypot(tgt.x - vp.square.x, tgt.z - vp.square.z) - vp.square.r;
            reachDist = Math.min(dLane, dSq);
          } else {
            const run = (lt.laneGap != null ? lt.laneGap : 2.5) + 1.6;
            const ex = dr.x + dr.nx * (run - 0.8), ez = dr.z + dr.nz * (run - 0.8);
            const dLane = Math.min(...vp.lanes.map((L) => polySegDist(ex, ez, L.pts, false).d - L.half));
            const dSq = Math.hypot(ex - vp.square.x, ez - vp.square.z) - vp.square.r;
            reachDist = Math.min(dLane, dSq);
          }
          if (reachDist > 1.2) {
            metrics.villageBadFootpaths++;
            pushSample("VILLAGE_FOOTPATH", `${s.name} lot#${k} miss=${reachDist.toFixed(1)}`);
          }
        }
      } else {
        runTown("country:" + s.id, Object.assign({}, base, {
          cx: 4000, cz: 4000, cols: s.cols, rows: s.rows, blockW: s.blockW, blockD: s.blockD, roadW: s.roadW,
          rng: lcg(seed + s.id.length), name: s.name, district: s.id,
        }));
      }
    }
  }

  // Test minicities & grain towns source + plan gate projection
  if (tp && tp.streets) {
    const mcSrc = readSrc("src/city/minicities.js");
    // Check that grain & mini-city town gates match < 40 m on rectified edge
    for (const [name, cx, cz, hx, hz, px, pz] of [
      ["Cape Harbor", 490, 3095, 130, 120, 490, 2637],
      ["Foundry Flats", -2100, 765, 130, 110, -342, 765],
      ["Harlan", -1660, 74, 74, 62, -1660, 100],
      ["Kesh Junction", 7010, -2360, 74, 62, 7180, -2360],
      ["Coyle Siding", 7126, -1350, 74, 62, 7126, -1480],
    ]) {
      const horiz = Math.abs(px - cx) >= Math.abs(pz - cz);
      const gx = horiz ? (px < cx ? cx - hx : cx + hx) : cx;
      const gz = horiz ? cz : (pz < cz ? cz - hz : cz + hz);
      const sp = tp.streets({
        cx, cz, cols: 3, rows: 3, blockW: 36, blockD: 36, roadW: 13,
        mainW: 13, sideW: 13, gates: [{ x: gx, z: gz, horiz, half: 10 }], H: CBZ.hash01,
      });
      if (!sp.ends.some((e) => e.gate)) {
        metrics.miniGrainGateMisses++;
        pushSample("GATE_MISS", name);
      }
    }
    // Check Goldspire _OG.dz fix in minicities.js
    if (/road:\s*\{\s*x:\s*340,\s*z:\s*470\s*\}/.test(mcSrc)) {
      metrics.miniGrainGateMisses++;
      pushSample("GOLDSPIRE_ROAD_TYPO", "missing _OG.dz on goldspire road plug");
    }
  }

  // Verify towngen fringeDrives reach for onRoad
  const tgSrc = readSrc("src/city/towngen.js");
  if (!/onRoad\s*\?\s*\(TP\.VERGE\s*\+\s*1\.4\)/.test(tgSrc)) {
    metrics.onRoadShortDrives++;
    pushSample("ONROAD_DRIVE_SHORT", "towngen.js missing onRoad TP.VERGE + 1.4 reach");
  }

  return { metrics, samples };
}

// ============================================================================
//  3) STATIC ARCHITECTURAL INVARIANTS FOR OUTSKIRTS / ZILLOW / BIOMES / GOV
// ============================================================================
function auditOutskirtsBiomesGov() {
  const issues = [];
  const check = (cond, name) => { if (!cond) issues.push(name); };

  const bldSrc = readSrc("src/city/buildings.js");
  check(/!r\.bridge/.test(bldSrc), "buildings.estateSite missing !r.bridge filter");
  check(/!s\.axis\s*&&\s*s\.pts/.test(bldSrc), "buildings.estateSite missing curved street check");
  check(/terrainFlattenUnder/.test(bldSrc), "buildings.estateSite missing terrainFlattenUnder");
  check(/estateSite\s*\(\s*w\s*,\s*d\s*,[\s\S]{0,60}commercial\s*:\s*true/.test(bldSrc), "buildings.cityOutskirts commercials missing estateSite frontage");

  const zilSrc = readSrc("src/city/zillow.js");
  check(/function roadSideSpot/.test(zilSrc), "zillow.js landLots missing roadSideSpot street frontage search");

  const forSrc = readSrc("src/city/biome_forest.js");
  check(/trail\(\s*CX\s*\+\s*200\s*,\s*CZ\s*\+\s*50\s*,\s*CX\s*\+\s*260\s*,\s*CZ\s*\+\s*176/.test(forSrc), "biome_forest.js missing trail to Ranger Cabin");
  check(/cityMakeBuilding\s*\(\s*root\s*,\s*cabX\s*,\s*cabZ\s*,\s*16\s*,\s*12\s*,\s*1\s*,\s*0x6e5436\s*,\s*1/.test(forSrc), "biome_forest.js cabin door side should be numeric 1");
  check(/lakeX\s*\+\s*lakeR\s*\+\s*32/.test(forSrc), "biome_forest.js campsite not moved onto dry eastern shore");

  const snowSrc = readSrc("src/city/biome_snow.js");
  check(/Ski Lodge Access Spur/.test(snowSrc), "biome_snow.js missing Ski Lodge Access Spur");
  check(/ry:\s*Math\.PI/.test(snowSrc), "biome_snow.js Hunter's Cabin missing ry: Math.PI");
  check(/snow-cabin-track/.test(snowSrc), "biome_snow.js missing Hunter's Cabin forestry track");

  const farmSrc = readSrc("src/city/biome_farmland.js");
  check(/homeLots\.push\s*\(\s*farmLot\s*\)/.test(farmSrc), "biome_farmland.js Farmhouse missing city.homeLots push");
  check(/townGates/.test(farmSrc) || /SPINE_X,\s*z:\s*TOWN\.minZ/.test(farmSrc), "biome_farmland.js Harvest Market missing north farm-spine gate");

  const desSrc = readSrc("src/city/biome_desert.js");
  check(/Roadside Motel driveway mouths/.test(desSrc) && /mxr\s*-\s*12/.test(desSrc), "biome_desert.js missing Motel asphalt highway aprons");
  check(/desert-mine-track/.test(desSrc), "biome_desert.js missing Abandoned Mine track");

  const govSrc = readSrc("src/city/govcomplex.js");
  check(/West-side concrete access drive|cliff-access-drive/.test(govSrc) && /cx\s*-\s*58,\s*cz\s*\+\s*23\.25/.test(govSrc), "govcomplex.js Cliff House missing access drive");
  check(/courtyard access drive|finca-courtyard-drive/.test(govSrc) && /cx\s*\+\s*8,\s*cz\s*\+\s*16\.5/.test(govSrc), "govcomplex.js La Finca missing courtyard drive");
  check(/internal asphalt drive|compound-access-drive/.test(govSrc) && /cx\s*\+\s*14,\s*cz\s*-\s*4/.test(govSrc), "govcomplex.js The Compound missing internal drive");

  return issues;
}

// ============================================================================
//  MAIN
// ============================================================================
const t0 = Date.now();
const perSeed = SEEDS.map((seed) => ({
  seed,
  metro: auditMetroAndCountryside(seed),
  town: auditTownsAndVillages(seed),
}));
const staticIssues = auditOutskirtsBiomesGov();

let totalViolations = staticIssues.length;
const sum = {
  metroRefused: 0,
  farmsteadsBroken: 0,
  collectorSidewalkHit: 0,
  fenceOnAsphalt: 0,
  driveMisaligned: 0,
  rowhousesNoRoad: 0,
  aptsLandlocked: 0,
  slicedGradePads: 0,
  countryFenceInRoad: 0,
  countryDriveBad: 0,
  kerbedTownsMissingDrops: 0,
  miniGrainGateMisses: 0,
  minicitiesOnLinkRoad: 0,
  onRoadShortDrives: 0,
  villageBadFootpaths: 0,
  villageGateMisses: 0,
  staticIssues: staticIssues.length,
};

for (const s of perSeed) {
  const m = s.metro.metrics, t = s.town.metrics;
  sum.metroRefused += m.metroRefused;
  sum.farmsteadsBroken += m.farmsteadsBroken;
  sum.collectorSidewalkHit += m.collectorSidewalkHit;
  sum.fenceOnAsphalt += m.fenceOnAsphalt;
  sum.driveMisaligned += m.driveMisaligned;
  sum.rowhousesNoRoad += m.rowhousesNoRoad;
  sum.aptsLandlocked += m.aptsLandlocked;
  sum.slicedGradePads += m.slicedGradePads;
  sum.countryFenceInRoad += m.countryFenceInRoad;
  sum.countryDriveBad += m.countryDriveBad;
  sum.kerbedTownsMissingDrops += t.kerbedTownsMissingDrops;
  sum.miniGrainGateMisses += t.miniGrainGateMisses;
  sum.minicitiesOnLinkRoad += t.minicitiesOnLinkRoad;
  sum.onRoadShortDrives += t.onRoadShortDrives;
  sum.villageBadFootpaths += t.villageBadFootpaths;
  sum.villageGateMisses += t.villageGateMisses;
}
for (const k of Object.keys(sum)) totalViolations += sum[k];
totalViolations -= staticIssues.length; // already counted once

if (AS_JSON) {
  console.log(JSON.stringify({ root: ROOT, ms: Date.now() - t0, totalViolations, sum, staticIssues, perSeed }, null, 2));
} else {
  console.log(`\n== house-road-access-audit (${ROOT}) in ${Date.now() - t0} ms ==`);
  console.log("TOTAL VIOLATIONS:", totalViolations);
  console.log("Summary:", JSON.stringify(sum));
  if (staticIssues.length) console.log("Static issues:", staticIssues);
  for (const s of perSeed) {
    const allSamples = s.metro.samples.concat(s.town.samples);
    if (allSamples.length) {
      console.log(`-- Seed ${s.seed} sample violations (${allSamples.length}):`);
      for (const line of allSamples.slice(0, 12)) console.log("   ", line);
    }
  }
}

process.exit(STRICT && totalViolations > 0 ? 1 : 0);
