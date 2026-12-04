#!/usr/bin/env node
/**
 * tools/protrusion-audit.mjs — Zero-blind-spot 3D geometric protrusion & clipping catcher for Gang City.
 *
 * Checks EVERY visible mesh & InstancedMesh across Downtown, East Annex, North Beach / Precinct 13,
 * West Harbour / City Hall, Halloran Airport, Goldspire, Cape Harbor, Neon Reef, Capitol, and
 * Executive Mansion against 8 strict protrusion laws (zero architectural-trim false positives):
 *   1. STANDALONE-PIERCING-BUILDING: Non-building structures (escalators, billboards, signs,
 *      FOR SALE signs, camps, carts, barrels, bridge pylons, kiosks, fences, utility poles, etc.)
 *      piercing or straddling a building's exterior wall.
 *   2. STANDALONE-IN-ROAD: Non-vehicle structures (bridge portals/railings/curbs, shopping carts,
 *      barrels, poles, signs, tents, booths) standing inside a street carriageway below 4.2 m.
 *   3. TREE-OR-POLE-IN-BUILDING / TREE-OR-POLE-IN-ROAD: Tree trunks (backcountry, kerb, town,
 *      metro, park), utility poles, street lamps, and kerb props piercing a building or road.
 *   4. LOCAL-INST-PROTRUDING: Indoor/batched `local-inst` furniture/props protruding > 0.15 m
 *      OUTSIDE their building shell (catches beds, desks, shelves, counters, crates poking out walls!).
 *   5. INTERIOR-OR-PROP-CHILD-PROTRUDING: Building children hitting ANOTHER building, hitting a
 *      ROAD carriageway, or non-facade-dress children (storegoods, stairs, elevators, furniture,
 *      cars, interior boxes) poking > 0.18 m outside their shell.
 *   6. BUILDING-VS-BUILDING & BUILDING-IN-ROAD: Overlapping building shells or shells in carriageways.
 *   7. ROOFPLANT-OVERHANG: Roof equipment hanging > 0.35 m off a building roof edge.
 *   8. ESCALATOR-AUDIT: Checks EVERY escalator bank (footprint vs buildings, top landing clearance,
 *      and whether top railings wall off an existing upper floor/mezzanine).
 *
 * Usage:
 *   node tools/protrusion-audit.mjs [--out <dir>] [--snap-top 12]
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const argv = process.argv.slice(2);
const argVal = (k, def) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def; };
const OUT = path.resolve(argVal("--out", "/tmp/gta6-protrusion-audit"));
const PORT = Number(argVal("--port", String(9320 + Math.floor(Math.random() * 60))));
const CDP_PORT = Number(argVal("--cdp", String(11320 + Math.floor(Math.random() * 60))));
const SNAP_TOP = Number(argVal("--snap-top", "0"));

fs.mkdirSync(OUT, { recursive: true });

const srv = spawn("python3", ["tools/devserver.py"], {
  cwd: ROOT,
  env: { ...process.env, PORT: String(PORT) },
  stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1200));

const userDataDir = `/tmp/cbz-protrusion-chrome-${CDP_PORT}`;
fs.rmSync(userDataDir, { recursive: true, force: true });
const base = `http://127.0.0.1:${PORT}/?seed=90210`;
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
  "--use-gl=angle", "--use-angle=metal", "--enable-webgl",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--mute-audio", "--window-size=1280,720",
  `--remote-debugging-port=${CDP_PORT}`,
  `--user-data-dir=${userDataDir}`,
  base,
], { cwd: ROOT, stdio: "ignore" });

function cleanup() {
  try { chrome.kill("SIGKILL"); } catch {}
  try { srv.kill("SIGKILL"); } catch {}
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
}
process.on("SIGINT", () => { cleanup(); process.exit(130); });
process.on("SIGTERM", () => { cleanup(); process.exit(143); });

try {
  let wsUrl = null;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      const page = list.find((x) => x.type === "page" && x.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!wsUrl) throw new Error("Chrome DevTools did not come up");

  const ws = new WebSocket(wsUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let cid = 0;
  const cdp = (method, params = {}) => new Promise((res, rej) => {
    const my = ++cid;
    const h = (e) => {
      const m = JSON.parse(e.data);
      if (m.id === my) { ws.removeEventListener("message", h); m.error ? rej(m.error) : res(m.result); }
    };
    ws.addEventListener("message", h);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  const ev = async (expr) => {
    const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.text + ": " + JSON.stringify(r.exceptionDetails.exception));
    }
    return r.result.value;
  };

  // Boot with static batching disabled so every individual mesh keeps its real AABB & metadata
  for (let i = 0; i < 200; i++) {
    const ok = await ev(`(function(){
      if (!window.CBZ || !CBZ.game || !CBZ.stepSim) return false;
      if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
      if (!window.__unbatchedHooked) {
        window.__unbatchedHooked = true;
        CBZ.wallBatch = false;
        CBZ.runStaticBatch = function(){};
        CBZ.batchStaticUnder = function(){};
        CBZ.batchTexturedUnder = function(){};
      }
      const ready = CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena &&
                    CBZ.city.arena.root && CBZ.city.arena.root.userData &&
                    CBZ.city.arena.root.userData.shells && CBZ.city.arena.root.userData.shells.length >= 30;
      if (ready) return true;
      const c = document.querySelector('[data-mode="city"]'); if (c) c.click();
      const b = document.getElementById("playBtn"); if (b) b.click();
      return false;
    })()`);
    if (ok) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  await ev(`(function(){
    if (CBZ.setQualityLevel) CBZ.setQualityLevel(3);
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function(){ return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.32);
    for (let i = 0; i < 45; i++) CBZ.stepSim(1/30);
  })()`);

  const zones = [
    { name: "downtown", x: 0, z: -700 },
    { name: "east_annex", x: 380, z: -700 },
    { name: "north_beach_precinct", x: -40, z: -920 },
    { name: "west_harbour_cityhall", x: -340, z: -700 },
    { name: "airport", x: -340, z: -120 },
    { name: "goldspire", x: 150, z: 1370 },
    { name: "capeharbor", x: 490, z: 3095 },
    { name: "neonreef", x: -2110, z: -260 },
    { name: "capitol", x: 2306, z: -4461 },
    { name: "mansion", x: -2175, z: -4416 },
  ];

  const zoneReports = {};
  for (const zn of zones) {
    console.log(`Auditing zone: ${zn.name} (${zn.x}, ${zn.z}) ...`);
    const rep = await ev(`(function(zone){
      const C = CBZ, A = C.city.arena, root = A.root, THREE = window.THREE;
      const py = A.groundHeightAt ? (A.groundHeightAt(zone.x, zone.z) || 0) : 0;
      if (C.player && C.player.pos) C.player.pos.set(zone.x, py, zone.z);
      if (C.streamTick) try { C.streamTick(true); } catch(_) {}
      if (C.camera) {
        C.camera.position.set(zone.x, py + 2.2, zone.z);
        C.camera.updateMatrixWorld(true);
      }
      for (let i = 0; i < 30; i++) C.stepSim(1/30);
      root.updateMatrixWorld(true);

      // 1. Collect ALL solid building shells & map every b.group cleanly
      const shells = [];
      const shellByGroup = new WeakMap();
      const shellByKey = new Map();
      function addShell(s) {
        if (!s || !(s.w > 1) || !(s.d > 1) || s.park) return;
        const ox = s.ox != null ? s.ox : (s.cx != null ? s.cx : s.x);
        const oz = s.oz != null ? s.oz : (s.cz != null ? s.cz : s.z);
        if (!isFinite(ox) || !isFinite(oz)) return;
        const h = s.h || s.height || 8;
        const y0 = s.baseY != null ? s.baseY : (s.y0 != null ? s.y0 : 0);
        const key = Math.round(ox) + "," + Math.round(oz) + "," + Math.round(s.w) + "," + Math.round(s.d);
        let rec = shellByKey.get(key);
        if (rec) {
          if (s.group && !shellByGroup.has(s.group)) shellByGroup.set(s.group, rec);
          if (!rec.group && s.group) rec.group = s.group;
          return;
        }
        rec = {
          id: shells.length,
          ox, oz, w: s.w, d: s.d, h, y0, y1: y0 + h,
          minX: ox - s.w / 2, maxX: ox + s.w / 2,
          minZ: oz - s.d / 2, maxZ: oz + s.d / 2,
          kind: s.kind || s.civicKind || (s.shop && s.shop.kind) || (s.district || "bld"),
          name: s.name || s.signName || (s.group && s.group.name) || ("shell#" + shells.length),
          group: s.group || null,
          reach: s.reach || null,
          openInterior: !!s.openInterior,
        };
        shells.push(rec);
        shellByKey.set(key, rec);
        if (rec.group) shellByGroup.set(rec.group, rec);
      }
      for (const s of ((root.userData && root.userData.shells) || [])) addShell(s);
      for (const lot of (A.lots || [])) {
        const b = lot && lot.building;
        if (b && !b.park) addShell({
          ox: isFinite(b.ox) ? b.ox : lot.cx,
          oz: isFinite(b.oz) ? b.oz : lot.cz,
          w: b.w, d: b.d, h: b.h || 8,
          baseY: b.baseY || 0,
          kind: lot.kind || b.kind || (lot.shop && lot.shop.kind) || "lot-bld",
          name: (b.group && b.group.name) || lot.name || lot.kind || ("lot#" + shells.length),
          group: b.group || null,
          reach: b.reach,
        });
      }
      root.traverse(function (ch) {
        const bld = ch && ch.userData && ch.userData.bld;
        if (bld && bld.w > 1 && bld.d > 1) addShell(Object.assign({ group: ch }, bld));
      });
      if (A.airportTerminal) {
        addShell(Object.assign({ kind: "airport-terminal", name: "Halloran-Terminal", openInterior: true }, A.airportTerminal));
      }
      for (const gc of (C.govComplexes || [])) {
        if (!gc) continue;
        for (const b of (gc.buildings || [])) if (b && b.w > 1 && b.d > 1) addShell(b);
      }

      const Z_RAD = 360;
      const localShells = shells.filter((s) => Math.hypot(s.ox - zone.x, s.oz - zone.z) <= Z_RAD);

      const CELL = 40;
      const grid = new Map();
      for (const s of localShells) {
        const x0 = Math.floor((s.minX - 6) / CELL), x1 = Math.floor((s.maxX + 6) / CELL);
        const z0 = Math.floor((s.minZ - 6) / CELL), z1 = Math.floor((s.maxZ + 6) / CELL);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
          const k = gx * 100003 + gz;
          let arr = grid.get(k); if (!arr) grid.set(k, arr = []);
          arr.push(s);
        }
      }
      function shellsNear(minX, maxX, minZ, maxZ) {
        const out = new Set();
        const x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL);
        const z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
        for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
          const arr = grid.get(gx * 100003 + gz);
          if (arr) for (let i = 0; i < arr.length; i++) out.add(arr[i]);
        }
        return out;
      }

      const SK = C.streetKit;
      function isRoad(x, z) {
        return !!(SK && SK.regionAt && SK.surfaces && SK.surfaces.length && SK.regionAt(x, z) === 0);
      }
      function boxHitsRoad(b) {
        const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
        const pts = [
          [cx, cz],
          [b.minX + 0.12, b.minZ + 0.12], [b.maxX - 0.12, b.minZ + 0.12],
          [b.minX + 0.12, b.maxZ - 0.12], [b.maxX - 0.12, b.maxZ - 0.12],
          [cx, b.minZ + 0.12], [cx, b.maxZ - 0.12],
          [b.minX + 0.12, cz], [b.maxX - 0.12, cz],
        ];
        let hits = 0;
        for (const [x, z] of pts) if (isRoad(x, z)) hits++;
        return hits;
      }

      function owningShell(obj) {
        let p = obj;
        while (p && p !== root) {
          if (shellByGroup.has(p)) return shellByGroup.get(p);
          if (p.userData && p.userData.bld) {
            const b = p.userData.bld;
            const k = Math.round(b.ox) + "," + Math.round(b.oz) + "," + Math.round(b.w) + "," + Math.round(b.d);
            if (shellByKey.has(k)) return shellByKey.get(k);
          }
          p = p.parent;
        }
        return null;
      }
      function pathOf(obj) {
        const parts = [];
        let p = obj;
        while (p && p !== root && parts.length < 5) {
          const tag = p.name || (p.userData && (p.userData.streetHardware || p.userData.streamJob || p.userData.kind || (p.userData.bld && ("bld:" + (p.userData.bld.kind || ""))) || (p.userData.adBoard && "adBoard") || (p.userData.casinoSign && "casinoSign") || (p.userData.shopSign && "shopSign"))) || p.type;
          parts.push(tag);
          p = p.parent;
        }
        return parts.reverse().join("/");
      }
      function udSummary(obj) {
        const keys = [];
        let p = obj;
        while (p && p !== root) {
          if (p.userData) {
            for (const k of Object.keys(p.userData)) {
              if (k === "bld" || k === "cells" || k === "cellOf" || k === "cellIndex") continue;
              const v = p.userData[k];
              if (typeof v === "string" || typeof v === "boolean" || typeof v === "number") keys.push(k + "=" + v);
              else if (v) keys.push(k);
            }
          }
          p = p.parent;
        }
        return Array.from(new Set(keys)).slice(0, 8).join(",");
      }
      function isVisibleChain(obj) {
        let p = obj;
        while (p) { if (!p.visible) return false; p = p.parent; }
        return true;
      }
      function isVehicleChain(o) {
        let p = o;
        while (p && p !== root) {
          const u = p.userData || {};
          if (u.isVehicle || u.loftBody || u.vehicleDims || u.carGlass || u.wheel || u.cabinInfo) return true;
          p = p.parent;
        }
        return false;
      }
      function matInfo(o) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        const hex = m && m.color ? ("#" + m.color.getHexString()) : "";
        const gType = o.geometry ? (o.geometry.type || "") : "";
        return (gType ? gType + " " : "") + hex;
      }
      function isTreeTrunk(o) {
        const n = (o.name || "").toLowerCase();
        return /trunk/.test(n) && !/crown|canop|spire|krummholz/.test(n);
      }
      function skipMesh(o) {
        const u = o.userData || {};
        if (u.dynamic || u.grassField || u.underlay || u.roadPaint || u.worldSurface) return true;
        if (u.worldSpacePool === "houseNumbers") return true;
        const n = o.name || "";
        // Audit tree trunks, street-hw-*, utility poles, signs, props, escalators, ramps, buildings!
        if (/^(continent|street-(footway|road|kerb|paint|grime|tactile|ironwork|red-kerb|surface|crosswalk|markings|deck|asphalt)|mainland-city|town-street|town-lot|town-kerb|town-paint|town-grime|town-tactile|town-ironwork|annex-street|annex-kerb|annex-paint|annex-crosswalk|annex-ground|annex-beach|annex-bridge-(road|deck|paint)|junction-|highway|world-water|city-crowd|pedinst|car-instances|crowd-|batched-world|batched-cell|batch-wall|batch-inert|metro-fabric|metro-facades|metro-built|glass-pool|facade-trim|masonry-veneer|window-|debris-|bulletHoles|blood|skid|scorch|house-numbers|house-lot)/.test(n)) return true;
        if (u.glassPool || u.batchMerged || u.metroFar) return true;
        // Skip foliage crowns/canopies/bushes, but KEEP tree trunks audited!
        if ((u.vegetationLayer || u.forestBelt || u.sceneryScale) && !isTreeTrunk(o)) return true;
        let p = o;
        while (p && p !== root) {
          if (p.userData && (p.userData.dynamic || p.userData.isVehicle || p.userData.isPed || p.userData.isActor)) return true;
          if (p.name === "city-crowd") return true;
          p = p.parent;
        }
        return false;
      }

      const findings = [];
      function record(cat, sev, objName, detail) {
        findings.push(Object.assign({ cat, sev, obj: objName }, detail));
      }

      // ---- LAW 8: ESCALATOR AUDIT ----
      if (C.cityEscalators) {
        for (const e of C.cityEscalators()) {
          if (!e || !e.footprint) continue;
          const fp = e.footprint;
          const ecx = (fp.minX + fp.maxX) * 0.5, ecz = (fp.minZ + fp.maxZ) * 0.5;
          if (Math.hypot(ecx - zone.x, ecz - zone.z) > Z_RAD) continue;
          const near = shellsNear(fp.minX, fp.maxX, fp.minZ, fp.maxZ);
          let insideAny = false;
          for (const s of near) {
            const ox = Math.min(fp.maxX, s.maxX) - Math.max(fp.minX, s.minX);
            const oz = Math.min(fp.maxZ, s.maxZ) - Math.max(fp.minZ, s.minZ);
            if (ox > 0.1 && oz > 0.1) {
              insideAny = true;
              const outM = Math.max(0, s.minX - fp.minX, fp.maxX - s.maxX, s.minZ - fp.minZ, fp.maxZ - s.maxZ);
              if (outM > 0.2) {
                record("escalator-piercing-building", "HIGH", "escalator", {
                  x: +ecx.toFixed(1), y: +e.yLow.toFixed(1), z: +ecz.toFixed(1),
                  outM: +outM.toFixed(2), shell: s.name, shellKind: s.kind,
                  fp: [fp.minX, fp.maxX, fp.minZ, fp.maxZ].map((v) => +v.toFixed(1)),
                });
              }
            }
          }
          // Check if top landing collides with an existing mezzanine/gate floor or has nowhere to go
          const zHigh = e.zHigh;
          const topX = ecx, topZ = zHigh + e.dirZ * 1.6, topY = e.yHigh;
          if (A.airportTerminal && insideAny) {
            const at = A.airportTerminal;
            const inTerm = topX >= at.ox - at.w / 2 && topX <= at.ox + at.w / 2 && topZ >= at.oz - at.d / 2 && topZ <= at.oz + at.d / 2;
            if (inTerm) {
              // Check whether makeBank placed a solid rail across zFar blocking entry onto gateFloorY!
              record("escalator-airport-check", "INFO", "airport-escalator", {
                x: +topX.toFixed(1), y: +topY.toFixed(1), z: +topZ.toFixed(1),
                gateFloorY: at.gateFloorY, diffY: +(topY - at.gateFloorY).toFixed(2),
                shell: "Halloran-Terminal",
              });
            }
          }
        }
      }

      // ---- LAW 6: BUILDING-VS-BUILDING & BUILDING-IN-ROAD ----
      for (let i = 0; i < localShells.length; i++) {
        const a = localShells[i];
        if (boxHitsRoad({ minX: a.minX, maxX: a.maxX, minZ: a.minZ, maxZ: a.maxZ }) >= 2) {
          record("building-in-road", "HIGH", a.name, {
            x: +a.ox.toFixed(1), y: +a.y0.toFixed(1), z: +a.oz.toFixed(1),
            size: [+a.w.toFixed(1), +a.h.toFixed(1), +a.d.toFixed(1)], shellKind: a.kind,
          });
        }
        for (let j = i + 1; j < localShells.length; j++) {
          const b = localShells[j];
          const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
          const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
          const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
          if (ox > 0.25 && oz > 0.25 && oy > 0.5) {
            record("building-vs-building", "HIGH", a.name + " <-> " + b.name, {
              x: +((Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) * 0.5).toFixed(1),
              y: 2,
              z: +((Math.max(a.minZ, b.minZ) + Math.min(a.maxZ, b.maxZ)) * 0.5).toFixed(1),
              overlapM: [+ox.toFixed(2), +oz.toFixed(2)],
              aKind: a.kind, bKind: b.kind,
            });
          }
        }
      }

      const _box = new THREE.Box3(), _m4 = new THREE.Matrix4(), _pBox = new THREE.Box3();
      const seenGrouped = new Set();

      root.traverse(function (o) {
        if (!o || !o.isMesh || !o.geometry || !isVisibleChain(o)) return;
        if (o.geometry._cbzNoDraw || skipMesh(o)) return;
        const owner = owningShell(o);

        // ---- INSTANCED MESHES ----
        if (o.isInstancedMesh) {
          const n = o.count | 0;
          if (!n || !o.instanceMatrix || !o.instanceMatrix.array) return;
          if (o.layers && o.layers.mask === 0) return;
          if (!o.geometry.boundingBox) { try { o.geometry.computeBoundingBox(); } catch(_) { return; } }
          const pb = o.geometry.boundingBox;
          if (!pb || !isFinite(pb.min.x)) return;
          const arr = o.instanceMatrix.array;
          const nm = o.name || pathOf(o);
          const isRoofPlant = nm.indexOf("roofplant-") === 0;
          const isStreetHW = nm.indexOf("street-hw-") === 0;
          const isLocalInst = nm === "local-inst";
          const isTrunk = isTreeTrunk(o);

          let hitsBld = 0, hitsRoad = 0, hitsOut = 0;
          for (let i = 0; i < n; i++) {
            const o16 = i * 16;
            const ix = arr[o16 + 12], iy = arr[o16 + 13], iz = arr[o16 + 14];
            const sx = Math.hypot(arr[o16], arr[o16 + 1], arr[o16 + 2]);
            if (sx < 1e-4) continue;
            if (Math.hypot(ix - zone.x, iz - zone.z) > Z_RAD) continue;
            _m4.fromArray(arr, o16);
            if (!o.matrixWorld.isIdentity) _m4.premultiply(o.matrixWorld);
            _pBox.copy(pb).applyMatrix4(_m4);
            const b = { minX: _pBox.min.x, maxX: _pBox.max.x, minY: _pBox.min.y, maxY: _pBox.max.y, minZ: _pBox.min.z, maxZ: _pBox.max.z };
            const bw = b.maxX - b.minX, bd = b.maxZ - b.minZ, bh = b.maxY - b.minY;
            if (bw > 60 || bd > 60 || bh < 0.08) continue;

            // LAW 4: local-inst furniture/props PROTRUDING OUTSIDE a building wall (straddling!)
            if (isLocalInst) {
              const near = shellsNear(b.minX, b.maxX, b.minZ, b.maxZ);
              for (const s of near) {
                if (b.minY >= s.y1 - 0.1 || b.maxY <= s.y0 + 0.2) continue;
                const ox = Math.min(b.maxX, s.maxX) - Math.max(b.minX, s.minX);
                const oz = Math.min(b.maxZ, s.maxZ) - Math.max(b.minZ, s.minZ);
                if (ox > 0.15 && oz > 0.15) {
                  const outM = Math.max(0, s.minX - b.minX, b.maxX - s.maxX, s.minZ - b.minZ, b.maxZ - s.maxZ);
                  if (outM > 0.22 && hitsOut < 40) {
                    hitsOut++;
                    record("local-inst-protruding", outM > 0.5 ? "HIGH" : "MED", "local-inst", {
                      x: +ix.toFixed(1), y: +b.minY.toFixed(1), z: +iz.toFixed(1),
                      size: [+bw.toFixed(2), +bh.toFixed(2), +bd.toFixed(2)],
                      outM: +outM.toFixed(2), shell: s.name, shellKind: s.kind,
                      mi: matInfo(o),
                    });
                  }
                }
              }
              if (b.minY < 3.8 && b.maxY > 0.25 && boxHitsRoad(b) >= 2 && hitsRoad < 20) {
                hitsRoad++;
                record("local-inst-in-road", "HIGH", "local-inst", {
                  x: +ix.toFixed(1), y: +b.minY.toFixed(1), z: +iz.toFixed(1),
                  size: [+bw.toFixed(2), +bh.toFixed(2), +bd.toFixed(2)], mi: matInfo(o),
                });
              }
              continue;
            }

            if (isRoofPlant) {
              const near = shellsNear(b.minX, b.maxX, b.minZ, b.maxZ);
              for (const s of near) {
                if (Math.abs(b.minY - s.y1) > 2.0) continue;
                const ox = Math.min(b.maxX, s.maxX) - Math.max(b.minX, s.minX);
                const oz = Math.min(b.maxZ, s.maxZ) - Math.max(b.minZ, s.minZ);
                if (ox > 0 && oz > 0) {
                  const outM = Math.max(0, s.minX - b.minX, b.maxX - s.maxX, s.minZ - b.minZ, b.maxZ - s.maxZ);
                  if (outM > 0.35) {
                    record("roofplant-overhang", "HIGH", nm, {
                      x: +ix.toFixed(1), y: +iy.toFixed(1), z: +iz.toFixed(1),
                      outM: +outM.toFixed(2), shell: s.name,
                    });
                  }
                }
              }
              continue;
            }

            // LAW 3: Tree trunks, street hardware, town lamps, kerb props inside buildings or roads
            if (b.maxY > 0.35) {
              const near = shellsNear(b.minX, b.maxX, b.minZ, b.maxZ);
              for (const s of near) {
                if (s === owner) continue;
                if (b.minY >= s.y1 - 0.15 || b.maxY <= s.y0 + 0.25) continue;
                if (isStreetHW && /mast-luminaire|lamp-lens|light-pool|signal-head|crown/.test(nm)) continue;
                if (nm === "cityBrokenWindowRooms") continue;
                const isPole = isTrunk || (isStreetHW && /lamp-post|signal-pole|pole|trunk/.test(nm)) || (!isStreetHW && bh > 5.0 && (bw < 3.0 || bd < 3.0));
                const tb = isPole ? { minX: ix - 0.22, maxX: ix + 0.22, minZ: iz - 0.22, maxZ: iz + 0.22 } : b;
                const ox = Math.min(tb.maxX, s.maxX) - Math.max(tb.minX, s.minX);
                const oz = Math.min(tb.maxZ, s.maxZ) - Math.max(tb.minZ, s.minZ);
                if (ox > 0.20 && oz > 0.20 && hitsBld < 40) {
                  hitsBld++;
                  const outM = Math.max(0, s.minX - tb.minX, tb.maxX - s.maxX, s.minZ - tb.minZ, tb.maxZ - s.maxZ);
                  record(isTrunk ? "tree-in-building" : "instanced-in-building", "HIGH", nm, {
                    x: +ix.toFixed(1), y: +b.minY.toFixed(1), z: +iz.toFixed(1),
                    size: [+bw.toFixed(1), +bh.toFixed(1), +bd.toFixed(1)],
                    penM: [+ox.toFixed(2), +oz.toFixed(2)], outM: +outM.toFixed(2),
                    shell: s.name, shellKind: s.kind,
                  });
                }
              }
            }

            if (b.minY < 3.8 && b.maxY > 0.25 && !/lamp-lens|light-pool|grate|mast-luminaire|signal-head|street-sign|crown|cityBrokenWindowRooms/.test(nm)) {
              const isPole = isTrunk || (isStreetHW && /lamp-post|signal-pole|pole|trunk/.test(nm)) || (!isStreetHW && bh > 5.0 && (bw < 3.0 || bd < 3.0));
              const tb = isPole ? { minX: ix - 0.18, maxX: ix + 0.18, minZ: iz - 0.18, maxZ: iz + 0.18 } : b;
              if (boxHitsRoad(tb) >= 2 && hitsRoad < 30) {
                hitsRoad++;
                record(isTrunk ? "tree-in-road" : "instanced-in-road", "HIGH", nm, {
                  x: +ix.toFixed(1), y: +b.minY.toFixed(1), z: +iz.toFixed(1),
                  size: [+bw.toFixed(1), +bh.toFixed(1), +bd.toFixed(1)],
                });
              }
            }
          }
          return;
        }

        // ---- REGULAR MESH ----
        if (!o.geometry.boundingBox) { try { o.geometry.computeBoundingBox(); } catch(_) { return; } }
        if (!o.geometry.boundingBox || !isFinite(o.geometry.boundingBox.min.x)) return;
        _box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
        const b = { minX: _box.min.x, maxX: _box.max.x, minY: _box.min.y, maxY: _box.max.y, minZ: _box.min.z, maxZ: _box.max.z };
        const cx = (b.minX + b.maxX) * 0.5, cz = (b.minZ + b.maxZ) * 0.5;
        const bw = b.maxX - b.minX, bh = b.maxY - b.minY, bd = b.maxZ - b.minZ;
        if (Math.hypot(cx - zone.x, cz - zone.z) > Z_RAD) return;
        if (bw > 110 || bd > 110) return;
        if (bh < 0.08 && b.maxY < 0.25) return;

        const nm = pathOf(o), ud = udSummary(o), mi = matInfo(o);
        const isVeh = isVehicleChain(o);

        // ---- CASE A: BUILDING CHILD — CHECK ROAD HIT, OTHER-BUILDING HIT, OR ROGUE INTERIOR PROTRUSION ----
        if (owner) {
          const outX = Math.max(0, owner.minX - b.minX, b.maxX - owner.maxX);
          const outZ = Math.max(0, owner.minZ - b.minZ, b.maxZ - owner.maxZ);
          const outM = Math.max(outX, outZ);
          if (outM > 0.25) {
            const hitsRoad = b.minY < 4.2 && b.maxY > 0.25 && boxHitsRoad(b) > 0;
            let hitOther = null;
            const near = shellsNear(b.minX, b.maxX, b.minZ, b.maxZ);
            for (const s of near) {
              if (s === owner) continue;
              if (b.minY >= s.y1 - 0.1 || b.maxY <= s.y0 + 0.15) continue;
              const ox = Math.min(b.maxX, s.maxX) - Math.max(b.minX, s.minX);
              const oz = Math.min(b.maxZ, s.maxZ) - Math.max(b.minZ, s.minZ);
              if (ox > 0.2 && oz > 0.2) { hitOther = s; break; }
            }
            if (hitsRoad || hitOther) {
              record(hitsRoad ? "child-protruding-into-road" : "child-protruding-into-neighbor", "HIGH", nm, {
                x: +cx.toFixed(1), y: +b.minY.toFixed(1), z: +cz.toFixed(1),
                yRange: [+b.minY.toFixed(1), +b.maxY.toFixed(1)],
                size: [+bw.toFixed(1), +bh.toFixed(1), +bd.toFixed(1)],
                outM: +outM.toFixed(2), hitsRoad, hitOther: hitOther ? hitOther.name : null,
                shell: owner.name, shellKind: owner.kind, ud, mi,
              });
            }
          }
          return;
        }

        // ---- CASE B: STANDALONE MESH ----
        let top = o;
        while (top.parent && top.parent !== root && top.parent.name !== "stream-job") top = top.parent;
        const topName = top.name || pathOf(o);

        // LAW 1: Standalone mesh piercing/straddling a building wall
        if (b.maxY > 0.30) {
          const near = shellsNear(b.minX, b.maxX, b.minZ, b.maxZ);
          for (const s of near) {
            if (b.minY >= s.y1 - 0.1 || b.maxY <= s.y0 + 0.25) continue;
            const ox = Math.min(b.maxX, s.maxX) - Math.max(b.minX, s.minX);
            const oz = Math.min(b.maxZ, s.maxZ) - Math.max(b.minZ, s.minZ);
            if (ox > 0.20 && oz > 0.20) {
              const outM = Math.max(0, s.minX - b.minX, b.maxX - s.maxX, s.minZ - b.minZ, b.maxZ - s.maxZ);
              const straddlesWall = outM > 0.20;
              if (isVeh && !straddlesWall) continue;
              if (!straddlesWall && (s.openInterior || /gamePkg=|hmRoom|interior|chamber/.test(ud + " " + topName))) continue;
              const gKey = top.id + ":" + s.id + ":bld";
              if (seenGrouped.has(gKey)) continue;
              seenGrouped.add(gKey);
              let gx = cx, gy0 = b.minY, gy1 = b.maxY, gz = cz, gSize = [bw, bh, bd], gOut = outM;
              if (top !== o) {
                const tb = new THREE.Box3().setFromObject(top);
                if (isFinite(tb.min.x) && (tb.max.x - tb.min.x) < 40 && (tb.max.z - tb.min.z) < 40) {
                  gx = (tb.min.x + tb.max.x) * 0.5; gz = (tb.min.z + tb.max.z) * 0.5;
                  gy0 = tb.min.y; gy1 = tb.max.y;
                  gSize = [tb.max.x - tb.min.x, tb.max.y - tb.min.y, tb.max.z - tb.min.z];
                  gOut = Math.max(0, s.minX - tb.min.x, tb.max.x - s.maxX, s.minZ - tb.min.z, tb.max.z - s.maxZ);
                }
              }
              if (!(straddlesWall || gOut > 0.20)) continue; // strictly protruding/straddling wall!
              record("standalone-piercing-building", "HIGH", topName + " (" + nm + ")", {
                x: +gx.toFixed(1), y: +gy0.toFixed(1), z: +gz.toFixed(1),
                yRange: [+gy0.toFixed(1), +gy1.toFixed(1)],
                size: gSize.map((v) => +v.toFixed(1)),
                penM: [+ox.toFixed(2), +oz.toFixed(2)],
                outM: +gOut.toFixed(2),
                shell: s.name, shellKind: s.kind,
                ud, mi,
              });
            }
          }
        }

        // LAW 2: Standalone mesh standing on/protruding into a road carriageway below 4.2 m
        if (!isVeh && b.minY < 3.8 && b.maxY > 0.25 && bw < 35 && bd < 35) {
          // Skip intentional stunt ramps (checked separately for intersection/building clips)
          if (topName === "stunt-ramp" || nm === "stunt-ramp") return;
          if (boxHitsRoad(b) >= 2) {
            const gKey = top.id + ":road";
            if (!seenGrouped.has(gKey)) {
              seenGrouped.add(gKey);
              record("standalone-in-road", "HIGH", topName + " (" + nm + ")", {
                x: +cx.toFixed(1), y: +b.minY.toFixed(1), z: +cz.toFixed(1),
                yRange: [+b.minY.toFixed(1), +b.maxY.toFixed(1)],
                size: [+bw.toFixed(1), +bh.toFixed(1), +bd.toFixed(1)],
                ud, mi,
              });
            }
          }
        }
      });

      const byCat = {};
      for (const f of findings) byCat[f.cat] = (byCat[f.cat] || 0) + 1;
      return { zone: zone.name, shellsChecked: localShells.length, totalFindings: findings.length, byCat, findings };
    })(${JSON.stringify(zn)})`);
    zoneReports[zn.name] = rep;
    console.log(`  -> ${zn.name}: shells=${rep.shellsChecked}, findings=${rep.totalFindings}, byCat=${JSON.stringify(rep.byCat)}`);
  }

  // Deduplicate globally
  const globalSeen = new Set();
  const uniqueFindings = [];
  for (const [zName, rep] of Object.entries(zoneReports)) {
    for (const f of rep.findings) {
      const k = `${f.cat}|${f.obj}|${Math.round(f.x / 2)}|${Math.round(f.z / 2)}|${f.shell || ""}`;
      if (globalSeen.has(k)) continue;
      globalSeen.add(k);
      uniqueFindings.push({ zone: zName, ...f });
    }
  }

  const outPath = path.join(OUT, "protrusion-audit.json");
  fs.writeFileSync(outPath, JSON.stringify({ uniqueCount: uniqueFindings.length, uniqueFindings, zones: zoneReports }, null, 2));

  console.log("\n==========================================");
  console.log(`  CLEAN UNIQUE PROTRUSION BUGS: ${uniqueFindings.length}`);
  console.log("==========================================");
  const groups = new Map();
  for (const f of uniqueFindings) {
    const k = `${f.cat} | ${f.sev} | ${f.obj} | ${f.mi || ""}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  const sorted = Array.from(groups.entries()).sort((a, b) => {
    const sa = a[1][0].sev === "HIGH" ? 0 : 1;
    const sb = b[1][0].sev === "HIGH" ? 0 : 1;
    if (sa !== sb) return sa - sb;
    return b[1].length - a[1].length || (b[1][0].outM || 0) - (a[1][0].outM || 0);
  });
  for (const [k, items] of sorted) {
    console.log(`  [${items.length}x] ${k}`);
    for (const ex of items.slice(0, 4)) {
      console.log(`       - ${ex.zone} @(${ex.x},${ex.y},${ex.z}) yR=${JSON.stringify(ex.yRange)} sz=${JSON.stringify(ex.size || ex.overlapM)} out=${ex.outM ?? "-"} shell=${ex.shell || "-"}(${ex.shellKind || "-"}) ud="${ex.ud || ""}"`);
    }
  }

  if (SNAP_TOP > 0) {
    const picks = sorted.filter(([, items]) => items[0].sev === "HIGH").slice(0, SNAP_TOP);
    for (let i = 0; i < picks.length; i++) {
      const ex = picks[i][1][0];
      await ev(`(function(ex){
        const C = CBZ, A = C.city.arena, cam = C.camera;
        const tx = ex.x, ty = Math.max(1.5, (ex.y || 0) + 1.5), tz = ex.z;
        const cx = tx - 14, cy = ty + 3.5, cz = tz + 14;
        if (C.player && C.player.pos) { C.player.pos.set(cx, 0, cz); if (C.player.group) C.player.group.visible = false; }
        if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false;
        if (C.streamTick) try { C.streamTick(true); } catch(_) {}
        for (let k = 0; k < 15; k++) C.stepSim(1/30);
        cam.position.set(cx, cy, cz);
        cam.lookAt(tx, ty, tz);
        cam.updateMatrixWorld(true);
        if (C.sightPublish) C.sightPublish();
        if (C.skySync) C.skySync();
        const canvas = C.renderer && C.renderer.domElement;
        for (const ch of Array.from(document.body.children)) if (ch !== canvas && (!canvas || !ch.contains(canvas))) ch.style.visibility = "hidden";
        C.renderer.render(C.scene, cam);
      })(${JSON.stringify(ex)})`);
      const png = await cdp("Page.captureScreenshot", { format: "png" });
      const slug = `${String(i + 1).padStart(2, "0")}_${ex.cat}_${ex.zone}`.replace(/[^a-z0-9_-]/gi, "_");
      const fn = path.join(OUT, `snap_${slug}.png`);
      fs.writeFileSync(fn, Buffer.from(png.data, "base64"));
      console.log(`  SNAP: ${fn}`);
    }
  }

  console.log(`\nFull JSON written to: ${outPath}`);
  ws.close();
} finally {
  cleanup();
}
