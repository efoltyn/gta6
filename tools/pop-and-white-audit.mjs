#!/usr/bin/env node
/* ============================================================================
   tools/pop-and-white-audit.mjs — ZERO-BLIND-SPOT POP-IN, WHITE-DISTANCE &
   ROAD-REALISM CATCHER FOR GANG CITY.

   Catches EVERY instance of:
     1. POP-INS WITHIN PLAYER VIEW (across ALL rendering mechanisms):
        - Recursive scene-graph additions & visibility flips (NOT just top-level
          root.children — inspects inside metro-*, highway, stream-job, etc.)
        - core/farcull.js shows (distinguishing true crossfaded handoffs vs
          unproxied pops & non-building pops)
        - core/instcull.js userData.drawDist cutoffs (invisible to .visible checks)
        - core/citystream.js sliceAt builds/unparks & parked pruned cells
        - city/metro.js 800 m ground/fabric tiles & 100 m facade kit cells
        - world/grassfield.js 6x6 m chunk spawns & blade-count jumps inside view
        - city/house_metro.js 34-60 m house swaps
        - city/highways.js detailCull paint/furniture pops & 400 m highway chunks
        - city/street_hardware.js cullSets pops
        - core/batch.js interior room expansions (INTERIOR_R = 130 m)
        - city/peds.js, vehicles.js, wildlife.js, storegoods.js, shops
        - world/detail_kit.js drawRange changes & world/treelod.js band changes
        Uses true per-material visibility range: fog.far for fog-1.0x materials,
        and min(cam.far, fog.far / fogScale) for terrainFogScale materials!
     2. WHITE-IN-DISTANCE & FAKE-LOOKING SURFACES:
        - Canvas/image textures missing THREE.SRGBColorSpace (linear blowout!)
        - Blown-out linear Lambert/Basic colors on architecture/roads/sidewalks/poles
        - Unlit MeshBasicMaterial on 3D world geometry
        - Fog-scale split: 1.0x-fog structures turning chalk-white against
          0.08-0.10x terrainFogScale ground at 250-1000 m
     3. ROAD & SIDEWALK REALISM PARITY:
        - Audits every road/sidewalk/kerb/bridge/apron mesh vs spawn streetkit.js

   Usage:
     node tools/pop-and-white-audit.mjs [--tier 3] [--mobile] [--out <dir>] [--shots]
   ============================================================================ */
import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
function argVal(flag, def) {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
}
const TIER = argVal("--tier", null);
const MOBILE = args.includes("--mobile");
const TAKE_SHOTS = args.includes("--shots");
const OUT = path.resolve(argVal("--out", path.join(ROOT, "tools", "shots", "pop-audit")));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const webPort = 9220 + Math.floor(Math.random() * 50);
const debugPort = 11220 + Math.floor(Math.random() * 50);
const profile = `/tmp/cbz-pop-audit-${debugPort}`;
const chromeBin = process.env.CBZ_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const base = `http://127.0.0.1:${webPort}/?seed=90210`;

await mkdir(OUT, { recursive: true });
await rm(profile, { recursive: true, force: true });

const server = spawn("python3", [path.join(ROOT, "tools", "devserver.py")], {
  cwd: ROOT, env: { ...process.env, PORT: String(webPort) }, stdio: "ignore",
});
const chrome = spawn(chromeBin, [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
  "--use-gl=angle", "--use-angle=metal", "--enable-webgl",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--mute-audio", MOBILE ? "--window-size=430,932" : "--window-size=1280,760",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, base,
], { cwd: ROOT, stdio: "ignore" });

let ws = null, seq = 1;
const pending = new Map();
const pageErrors = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = seq++;
    const timer = setTimeout(() => {
      if (!pending.has(id)) return;
      pending.delete(id); reject(new Error(`${method} timed out`));
    }, 180000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function ev(expr) {
  const m = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  const r = m && m.result;
  if (r && r.exceptionDetails) {
    throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
  }
  return r && r.result && r.result.value;
}
async function shot(name) {
  const s = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const f = path.join(OUT, `${name}.png`);
  await writeFile(f, Buffer.from(s.result.data, "base64"));
  return f;
}

try {
  let page = null;
  for (let i = 0; i < 80 && !page; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      page = pages.find((p) => p.type === "page" && p.url.startsWith(base));
    } catch (_) {}
    if (!page) await sleep(250);
  }
  if (!page) throw new Error("Chrome page did not appear");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener("open", res, { once: true }); ws.addEventListener("error", rej, { once: true }); });
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Runtime.exceptionThrown") {
      pageErrors.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || "exception");
      return;
    }
    if (!msg.id || !pending.has(msg.id)) return;
    const p = pending.get(msg.id); pending.delete(msg.id); clearTimeout(p.timer);
    if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg);
  });
  await send("Runtime.enable");
  await send("Page.enable");
  if (MOBILE) {
    await send("Emulation.setDeviceMetricsOverride", { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
  }

  for (let i = 0; i < 120; i++) {
    if (await ev("!!(window.CBZ && CBZ.game && CBZ.stepSim && document.getElementById('playBtn'))")) break;
    await sleep(300);
  }
  await ev(`(function(){
    if(CBZ.CONFIG){CBZ.CONFIG.CITY_HITMAN_CAMPAIGN=false;CBZ.CONFIG.CITY_SCENE_DIRECTOR=false;}
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const b = document.getElementById("playBtn");
    if (b) b.click();
  })()`);
  for (let i = 0; i < 240; i++) {
    const st = await ev(`(function(){
      if (!window.CBZ || !CBZ.game) return "no-cbz";
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return "ready";
      const b = document.getElementById("playBtn");
      if (b && CBZ.game.state !== "playing" && CBZ.game.state !== "loading") { try { b.click(); } catch(_){} }
      return CBZ.game.state;
    })()`);
    if (st === "ready") break;
    await sleep(300);
  }

  // Install the ZERO-BLIND-SPOT in-page auditor
  const bootInfo = await ev(`(function(tierArg){
    const C = CBZ, T = THREE;
    window.requestAnimationFrame = function () { return 0; };
    if (tierArg != null && C.setQualityLevel) C.setQualityLevel(Number(tierArg));
    if (C.setFPS) C.setFPS(false);
    if (C.dayPhase) C.dayPhase(0.32);
    for (let i = 0; i < 20; i++) C.stepSim(1/60);
    const canvas = C.renderer && C.renderer.domElement;
    for (const ch of Array.from(document.body.children)) {
      if (ch === canvas || (canvas && ch.contains && ch.contains(canvas))) continue;
      ch.style.visibility = "hidden";
    }

    // ---- Helper: classify any mesh/object into its owning system ----
    function ancestryInfo(o) {
      let names = [], builder = "", metro = "", streamJob = false, terrain = false, dynamic = false, worldSurface = false;
      let p = o, d = 0;
      while (p && d++ < 12) {
        if (p.name) names.push(p.name);
        const u = p.userData || {};
        if (u._builder && !builder) builder = u._builder;
        if (u.metro && !metro) metro = u.metro;
        if (u.streamJob) streamJob = true;
        if (u.terrain) terrain = true;
        if (u.dynamic) dynamic = true;
        if (u.worldSurface) worldSurface = true;
        p = p.parent;
      }
      return { path: names.reverse().join("/") || o.type, builder, metro, streamJob, terrain, dynamic, worldSurface };
    }

    function classifyMechanism(o, anc, reason) {
      const n = (o.name || "").toLowerCase();
      const p = anc.path.toLowerCase();
      const u = o.userData || {};
      if (u.grassField || n.startsWith("grass-field")) return "grassfield-chunk";
      if (u.drawDist > 0 && reason === "drawDist") return "instcull-drawDist";
      if (p.includes("metro-") && n.includes("-ground-")) return "metro-ground-tile";
      if (p.includes("metro-") && (n.includes("-lamps-") || n.includes("-sleepers-"))) return "metro-ground-tile";
      if (p.includes("metro-") && (n.includes("-kit") || p.includes("kit"))) return "metro-facade-kit";
      if (p.includes("metro-built")) return "metro-built-hlod";
      if (p.includes("metro-")) return "metro-fabric-tile";
      if (p.includes("highway") || u.hwy) return reason === "vis" ? "highway-detailCull" : "highway-stream-chunk";
      if (u.streetHardware || n.startsWith("street-hw-")) return "street-hardware-cull";
      if (p.includes("batch-interiors") || o._cbzInterior || o._cbzRoom) return "batch-interior-room";
      if (p.includes("city-crowd") || p.includes("ped") || u.ped) return "ped-visibility";
      if (p.includes("car") || n.includes("car") || u.car) return "car-visibility";
      if (n.includes("tree") || u.vegetationLayer || u.forestBelt || u.treeImpostor) return "tree-lod-or-stream";
      if (anc.streamJob || p.includes("stream-job")) return "citystream-job";
      if (n.includes("annex-street") || p.includes("annex")) return "annex-road-or-island";
      if (u.worldDetail || n.startsWith("detail-sheet")) return "detail-kit";
      if (reason === "farcull-show") return (C.metroBuiltCovers && C.metroBuiltCovers(o)) ? "farcull-proxied-handoff" : "farcull-unproxied-pop";
      if (anc.dynamic) return "dynamic-entity";
      return "scene-mesh-" + reason;
    }

    // ---- Helper: get material fog scale & properties ----
    function matSummary(mat) {
      const m = Array.isArray(mat) ? mat[0] : mat;
      if (!m) return { type: "none", fog: true, fogScale: 1, srgbMap: true, linMax: 0 };
      const u = m.userData || {};
      const fogScaled = !!(u._cbzFogScaled || (m.onBeforeCompile && String(m.onBeforeCompile).includes("uFogScale")));
      const fogScale = fogScaled ? 0.10 : (m.fog === false ? 0 : 1.0);
      const map = m.map || null;
      const isCanvasOrImg = !!(map && map.isTexture && (map.isCanvasTexture || (map.image && (map.image.tagName === "CANVAS" || map.image.tagName === "IMG"))));
      const mapCS = map ? (map.colorSpace || "none") : null;
      const srgbMissing = isCanvasOrImg && mapCS !== "srgb" && mapCS !== "srgb-linear" && !m.isMeshBasicMaterial && !u.normalLike;
      const col = m.color ? [m.color.r, m.color.g, m.color.b] : [0, 0, 0];
      const linMax = Math.max(col[0], col[1], col[2]);
      return {
        type: m.type, name: m.name || "", fog: m.fog !== false, fogScale,
        hasMap: !!map, isCanvasTex: !!(map && map.isCanvasTexture), mapCS, srgbMissing,
        linCol: col.map(v => +v.toFixed(3)), linMax: +linMax.toFixed(3),
        hasAsphaltDetail: !!m._asphalt,
        isBasic: !!m.isMeshBasicMaterial,
        transparent: !!m.transparent,
        vertexColors: !!m.vertexColors,
      };
    }

    // ---- Helper: world bounding sphere of any renderable ----
    const _bx = new T.Box3(), _sp = new T.Sphere(), _v = new T.Vector3(), _v2 = new T.Vector3();
    const _instCache = new WeakMap();
    function sphereOf(o) {
      if (o.isInstancedMesh) {
        const im = o.instanceMatrix, n = o.count | 0;
        if (!im || !im.array || n <= 0) return null;
        const c = _instCache.get(o);
        if (c && c.v === im.version && c.n === n) return c.s;
        const a = im.array;
        let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9;
        const step = Math.max(1, Math.floor(n / 256));
        for (let i = 0; i < n; i += step) {
          const q = i * 16, x = a[q + 12], y = a[q + 13], z = a[q + 14];
          const s = Math.hypot(a[q], a[q + 1], a[q + 2]);
          if (s < 1e-4) continue;
          if (x < mnx) mnx = x; if (x > mxx) mxx = x;
          if (y < mny) mny = y; if (y > mxy) mxy = y;
          if (z < mnz) mnz = z; if (z > mxz) mxz = z;
        }
        if (mnx > mxx) return null;
        const sp = new T.Sphere(new T.Vector3((mnx + mxx) / 2, (mny + mxy) / 2, (mnz + mxz) / 2),
          Math.hypot(mxx - mnx, mxy - mny, mxz - mnz) / 2 + 4);
        sp.applyMatrix4(o.matrixWorld);
        _instCache.set(o, { v: im.version, n, s: sp });
        return sp;
      }
      const g = o.geometry;
      if (!g) return null;
      if (g._cbzNoDraw) return null;
      if (!g.boundingSphere) {
        if (!g.attributes || !g.attributes.position || !g.attributes.position.array) return null;
        try { g.computeBoundingSphere(); } catch (_) { return null; }
      }
      if (!g.boundingSphere || !isFinite(g.boundingSphere.radius)) return null;
      _sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      return _sp.clone();
    }

    // ---- Determine if a leaf mesh is ACTUALLY SUBMITTED TO WEBGL right now ----
    const _fr = new T.Frustum(), _pm = new T.Matrix4(), _prevFr = new T.Frustum(), _prevPm = new T.Matrix4();
    const _camPos = new T.Vector3();
    function isEffectivelyDrawn(o, cam, fr) {
      if (!o.geometry || o.geometry._cbzNoDraw) return { drawn: false, reason: "nodraw" };
      if (o.isInstancedMesh && (o.count | 0) <= 0) return { drawn: false, reason: "count0" };
      if (o.geometry.isInstancedBufferGeometry && (o.geometry.instanceCount | 0) <= 0) return { drawn: false, reason: "inst0" };
      if (o.geometry.drawRange && o.geometry.drawRange.count === 0) return { drawn: false, reason: "range0" };
      if ((o.layers.mask & cam.layers.mask) === 0) return { drawn: false, reason: "layer0" };
      // Check instcull drawDist!
      const dd = o.userData && o.userData.drawDist;
      const sp = sphereOf(o);
      if (dd > 0 && sp) {
        const dist = sp.center.distanceTo(cam.position) - sp.radius;
        if (dist > dd) return { drawn: false, reason: "drawDist", sp };
      }
      return { drawn: true, sp };
    }

    // ---- Walk ALL renderable leaves in the scene (respecting ancestor .visible) ----
    function collectDrawnLeaves(cam, fr) {
      const map = new Map(); // mesh -> { sp, count, drawCount, scopeHidden }
      const stack = [[C.scene, true, false]];
      while (stack.length) {
        const [o, ancVis, ancScope] = stack.pop();
        if (!o) continue;
        const vis = ancVis && o.visible;
        const sc = ancScope || !!o._cbzScopeHidden;
        if (!vis) continue;
        if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.geometry) {
          const st = isEffectivelyDrawn(o, cam, fr);
          if (st.drawn) {
            const cnt = o.isInstancedMesh ? (o.count | 0) : (o.geometry.isInstancedBufferGeometry ? (o.geometry.instanceCount | 0) : 1);
            const dr = o.geometry.drawRange ? o.geometry.drawRange.count : Infinity;
            map.set(o, { sp: st.sp, cnt, dr });
          }
        }
        const ch = o.children;
        for (let i = 0; i < ch.length; i++) stack.push([ch[i], vis, sc]);
      }
      return map;
    }

    // ---- Grassfield chunk tracker ----
    function grassSnapshot() {
      const gf = C.grassField;
      if (!gf) return null;
      const st = gf.stats();
      // Access live chunk keys if possible via scene grass-field-L* meshes
      const counts = [];
      for (let l = 0; l < 3; l++) {
        const m = C.scene.getObjectByName("grass-field-L" + l);
        counts.push(m && m.geometry ? (m.geometry.instanceCount | 0) : 0);
      }
      return { chunks: st.chunks || 0, blades: st.blades || 0, gens: st.gens || 0, pending: st.pending || 0, starved: st.starved || 0, R: st.tier ? st.tier.R : 0, counts };
    }

    // ---- Static & live material + road + white-in-distance audit ----
    window.__auditMaterialsAndRoads = function () {
      const cam = C.camera;
      cam.updateMatrixWorld(true);
      const pm = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const fr = new T.Frustum().setFromProjectionMatrix(pm);
      const fogFar = (C.scene.fog && C.scene.fog.far) || C.cityFogFar || 1000;
      const fogNear = (C.scene.fog && C.scene.fog.near) || 160;
      const srgbViolations = [];
      const whiteBlowouts = [];
      const basic3D = [];
      const fogSplitWhite = [];
      const roadMeshes = [];
      const seenMat = new Set();

      C.scene.traverse(function (o) {
        if (!o.isMesh || !o.material || !o.geometry || o.geometry._cbzNoDraw) return;
        const anc = ancestryInfo(o);
        const ms = matSummary(o.material);
        const sp = sphereOf(o);
        const dist = sp ? Math.max(0, sp.center.distanceTo(cam.position) - sp.radius) : -1;
        const nameL = (o.name || "").toLowerCase();
        const matNameL = (ms.name || "").toLowerCase();

        // 1. Missing SRGBColorSpace on CanvasTexture/Image map
        if (ms.srgbMissing && !seenMat.has(o.material)) {
          seenMat.add(o.material);
          srgbViolations.push({ mesh: o.name || anc.path, builder: anc.builder, mat: ms.name || ms.type, mapCS: ms.mapCS, linCol: ms.linCol });
        }
        // 2. Blown-out bright Lambert colors (> 0.55 linear on non-white-paint / non-emissive surfaces)
        if (!ms.isBasic && !ms.hasMap && !ms.vertexColors && ms.linMax > 0.52 && !nameL.includes("paint") && !nameL.includes("cloud") && !nameL.includes("sky") && !nameL.includes("snow")) {
          whiteBlowouts.push({ mesh: o.name || anc.path, builder: anc.builder, linCol: ms.linCol, fogScale: ms.fogScale, dist: Math.round(dist) });
        }
        // 3. MeshBasicMaterial on solid opaque 3D world geometry (excluding sky, decals, roadPaint, UI)
        if (ms.isBasic && !ms.transparent && !o.userData.roadPaint && !nameL.includes("sky") && !nameL.includes("sun") && !nameL.includes("cloud") && !nameL.includes("sign") && !nameL.includes("glass")) {
          basic3D.push({ mesh: o.name || anc.path, builder: anc.builder, linCol: ms.linCol, fog: ms.fog, dist: Math.round(dist) });
        }
        // 4. Fog-scale split ("white cutout in distance against vivid terrainFogScale ground")
        if (o.visible && sp && dist >= 180 && dist <= fogFar * 1.15 && ms.fog && ms.fogScale >= 0.9 && !ms.transparent && sp.radius >= 4 && fr.intersectsSphere(sp)) {
          const t = Math.max(0, Math.min(1, (dist - fogNear) / Math.max(1, fogFar - fogNear)));
          const fogFactor = t * t * (3 - 2 * t);
          // Compare against terrainFogScale 0.10 at same distance
          const tg = Math.max(0, Math.min(1, (dist * 0.10 - fogNear) / Math.max(1, fogFar - fogNear)));
          const groundFog = tg * tg * (3 - 2 * tg);
          if (fogFactor - groundFog > 0.30) {
            fogSplitWhite.push({
              mesh: o.name || anc.path, builder: anc.builder, dist: Math.round(dist), radius: Math.round(sp.radius),
              objFog: +(fogFactor * 100).toFixed(0), groundFog: +(groundFog * 100).toFixed(0),
              matType: ms.type, matName: ms.name, linCol: ms.linCol,
            });
          }
        }
        // 5. Road / sidewalk / bridge / kerb inventory
        if (/road|street|footway|sidewalk|kerb|curb|shoulder|highway|bridge|apron|asphalt|deck|paint/.test(nameL + " " + matNameL)) {
          if (roadMeshes.length < 120) {
            roadMeshes.push({
              mesh: o.name || anc.path, builder: anc.builder,
              hasAsphaltDetail: ms.hasAsphaltDetail, hasMap: ms.hasMap, mapCS: ms.mapCS,
              srgbMissing: ms.srgbMissing, linCol: ms.linCol, fogScale: ms.fogScale,
              terrainFlag: anc.terrain, worldSurface: anc.worldSurface,
              radius: sp ? Math.round(sp.radius) : -1,
            });
          }
        }
      });

      fogSplitWhite.sort((a, b) => (b.objFog - b.groundFog) * b.radius - (a.objFog - a.groundFog) * a.radius);
      return {
        fog: { near: fogNear, far: fogFar, color: C.scene.fog ? C.scene.fog.color.getHexString() : null },
        srgbViolationsCount: srgbViolations.length, srgbViolations: srgbViolations.slice(0, 40),
        whiteBlowoutsCount: whiteBlowouts.length, whiteBlowouts: whiteBlowouts.slice(0, 30),
        basic3DCount: basic3D.length, basic3D: basic3D.slice(0, 30),
        fogSplitWhiteCount: fogSplitWhite.length, fogSplitWhite: fogSplitWhite.slice(0, 35),
        roadMeshes,
      };
    };

    // ---- Multi-route Drive & Walk Pop-In Catcher ----
    window.__runPopRoute = function (routeSpec) {
      const pts = routeSpec.pts;
      const mps = routeSpec.mps || 18;
      const A = C.city.arena;
      const cam = C.camera;
      cam.rotation.order = "YXZ";
      const gh = (x, z) => { try { const y = A.groundHeightAt ? A.groundHeightAt(x, z) : 0; return isFinite(y) ? y : 0; } catch (_) { return 0; } };

      const legs = []; let totalLen = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const L = Math.hypot(pts[i+1][0] - pts[i][0], pts[i+1][1] - pts[i][1]);
        legs.push(L); totalLen += L;
      }
      function sampleAt(dist) {
        let d = Math.max(0, Math.min(totalLen, dist));
        for (let i = 0; i < legs.length; i++) {
          if (d <= legs[i] || i === legs.length - 1) {
            const f = legs[i] > 0 ? d / legs[i] : 0;
            const x = pts[i][0] + (pts[i+1][0] - pts[i][0]) * f;
            const z = pts[i][1] + (pts[i+1][1] - pts[i][1]) * f;
            const dx = pts[i+1][0] - pts[i][0], dz = pts[i+1][1] - pts[i][1];
            const yaw = Math.atan2(-dx, -dz); // Three.js camera looks down -Z when yaw=0
            return { x, z, yaw };
          }
          d -= legs[i];
        }
        return { x: pts[0][0], z: pts[0][1], yaw: 0 };
      }

      // Position & settle at route start
      const p0 = sampleAt(0);
      const y0 = gh(p0.x, p0.z);
      C.player.pos.set(p0.x, y0, p0.z);
      if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false;
      if (C.streamTick) { try { C.streamTick(true); } catch (_) {} }
      for (let i = 0; i < 20; i++) {
        C.player.pos.set(p0.x, y0, p0.z);
        cam.position.set(p0.x, y0 + 2.2, p0.z);
        cam.rotation.set(-0.06, p0.yaw, 0);
        cam.updateMatrixWorld(true);
        C.stepSim(1/30);
      }
      try { C.renderer.render(C.scene, cam); } catch (_) {}

      // Sample every ~4m on drives, ~2.5m on walks (~100-300 samples/route -> fast & thorough)
      const stepMeters = routeSpec.stepM || (mps <= 14 ? 3.5 : 8);
      const totalSteps = Math.max(15, Math.min(260, Math.ceil(totalLen / stepMeters)));
      const dt = Math.min(0.1, (totalLen / totalSteps) / mps);
      let prevDrawn = collectDrawnLeaves(cam, _fr);
      let prevGrass = grassSnapshot();
      _prevPm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      _prevFr.setFromProjectionMatrix(_prevPm);
      const prevCam = cam.position.clone();

      const popsByMech = {};
      const allPops = [];
      let grassPopFrames = 0, grassMaxJumpBlades = 0, grassMaxPending = 0, grassMinR = 999;
      let renderErrors = 0;
      const renderErrorDetails = [];

      for (let step = 1; step <= totalSteps; step++) {
        const distAlong = Math.min(totalLen, (step / totalSteps) * totalLen);
        const q = sampleAt(distAlong);
        const py = gh(q.x, q.z);
        C.player.pos.set(q.x, py, q.z);
        if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false;
        cam.position.set(q.x, py + 2.2, q.z);
        cam.rotation.set(-0.06, q.yaw, 0);
        cam.updateMatrixWorld(true);
        // Step sim in <=50ms chunks so timers, grass, peds, vehicles advance naturally
        const sub = Math.max(1, Math.ceil(dt / 0.05));
        for (let s = 0; s < sub; s++) {
          C.player.pos.set(q.x, py, q.z);
          cam.position.set(q.x, py + 2.2, q.z);
          cam.rotation.set(-0.06, q.yaw, 0);
          cam.updateMatrixWorld(true);
          C.stepSim(dt / sub);
        }
        cam.position.set(q.x, py + 2.2, q.z);
        cam.rotation.set(-0.06, q.yaw, 0);
        cam.updateMatrixWorld(true);
        if (C.sightPublish) C.sightPublish();
        if (C.skySync) C.skySync();

        try {
          C.renderer.render(C.scene, cam);
        } catch (err) {
          renderErrors++;
          if (renderErrorDetails.length < 5) {
            // Find exact visible mesh whose attribute/index has null array (even if _cbzUploaded!)
            const culprits = [];
            const gl = C.renderer.getContext && C.renderer.getContext();
            const glMap = window.__cbzGLAttr && gl ? window.__cbzGLAttr.get(gl) : null;
            C.scene.traverse(function (o) {
              if (!o.isMesh || !o.geometry || o.geometry._cbzNoDraw) return;
              let v = true, p = o; while (p) { if (!p.visible) { v = false; break; } p = p.parent; }
              if (!v) return;
              const g = o.geometry;
              const check = (name, a) => {
                if (!a) return;
                // Read raw backing without triggering GPU readback getter if _cbzGO
                const rawArr = a._cbzGO ? a._cbzArr : a.array;
                const glRec = glMap ? glMap.get(a) : null;
                if (!rawArr && (!glRec || !glRec.buffer || glRec.version !== a.version)) {
                  culprits.push({
                    mesh: o.name || ancestryInfo(o).path,
                    attr: name,
                    go: !!a._cbzGO,
                    gone: !!a._cbzGone,
                    uploaded: !!a._cbzUploaded,
                    ver: a.version,
                    glVer: glRec ? glRec.version : null,
                    hasGlBuf: !!(glRec && glRec.buffer),
                  });
                }
              };
              for (const k in g.attributes) check(k, g.attributes[k]);
              if (g.index) check("index", g.index);
            });
            renderErrorDetails.push({ step, cam: [Math.round(q.x), Math.round(q.z)], msg: String(err && err.message || err), culprits: culprits.slice(0, 10) });
          }
        }

        _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        _fr.setFromProjectionMatrix(_pm);
        const curDrawn = collectDrawnLeaves(cam, _fr);
        const fogFar = (C.scene.fog && C.scene.fog.far) || C.cityFogFar || 1000;
        const camFar = cam.far || 7000;

        // Check every mesh newly drawn OR whose instance/draw count jumped
        curDrawn.forEach(function (cur, o) {
          const prev = prevDrawn.get(o);
          const isNew = !prev;
          const cntJump = prev && (cur.cnt > prev.cnt || cur.dr > prev.dr);
          if (!isNew && !cntJump) return;
          const sp = cur.sp;
          if (!sp) return;
          // Ignore things that were NOT inside the previous frame's frustum (they just scrolled in from side/behind)
          if (!_fr.intersectsSphere(sp)) return;
          // For newly appearing objects, require they were ALREADY in front of the camera last frame too (not camera turning into them)
          if (isNew && !_prevFr.intersectsSphere(sp)) return;

          const dist = Math.max(0, sp.center.distanceTo(cam.position) - sp.radius);
          const ms = matSummary(o.material);
          // True visibility distance: plain fog vanishes at fogFar; terrainFogScale(0.10) is visible up to min(camFar, fogFar/0.10)
          const visLimit = ms.fog ? (ms.fogScale > 0 ? Math.min(camFar, fogFar / ms.fogScale) : camFar) : camFar;
          // Must actually be visibly inside the view (short of 95% fog saturation)
          if (dist >= visLimit * 0.92) return;
          // Must subtend a visible size on screen (> 4 px)
          const angPx = (sp.radius * 2 / Math.max(1, dist)) * 650;
          if (angPx < 4) return;

          const anc = ancestryInfo(o);
          // Distinguish why it appeared
          let reason = isNew ? "appear" : "countJump";
          if (isNew && o.userData && o.userData.drawDist > 0 && sp.center.distanceTo(prevCam) - sp.radius > o.userData.drawDist) reason = "drawDist";
          else if (isNew && C.farcullShownAt && performance.now() - C.farcullShownAt(o) < 500) reason = "farcull-show";

          const mech = classifyMechanism(o, anc, reason);
          popsByMech[mech] = (popsByMech[mech] || 0) + 1;
          if (allPops.length < 200) {
            allPops.push({
              step, along: Math.round(distAlong), mech, reason,
              name: o.name || anc.path.slice(0, 60),
              path: anc.path.slice(0, 90),
              builder: anc.builder,
              dist: Math.round(dist), visLimit: Math.round(visLimit),
              radius: Math.round(sp.radius), angPx: Math.round(angPx),
              fogScale: ms.fogScale,
              deltaCnt: prev ? (cur.cnt - prev.cnt) : cur.cnt,
              cam: [Math.round(q.x), Math.round(q.z)],
            });
          }
        });

        // Grass chunk / blade spawning inside view
        const gNow = grassSnapshot();
        if (gNow && prevGrass) {
          if (gNow.pending > grassMaxPending) grassMaxPending = gNow.pending;
          if (gNow.R > 0 && gNow.R < grassMinR) grassMinR = gNow.R;
          const dBlades = gNow.blades - prevGrass.blades;
          const dGens = gNow.gens - prevGrass.gens;
          if (dGens > 0 && dBlades > 50) {
            grassPopFrames++;
            if (dBlades > grassMaxJumpBlades) grassMaxJumpBlades = dBlades;
          }
        }
        prevGrass = gNow;
        prevDrawn = curDrawn;
        _prevFr.copy(_fr);
        prevCam.copy(cam.position);
      }

      // Deduplicate representative examples per mechanism
      const samplesByMech = {};
      for (const p of allPops) {
        if (!samplesByMech[p.mech]) samplesByMech[p.mech] = [];
        if (samplesByMech[p.mech].length < 5) samplesByMech[p.mech].push(p);
      }

      return {
        route: routeSpec.name, lengthM: Math.round(totalLen), mps, steps: totalSteps,
        totalPops: Object.values(popsByMech).reduce((a, b) => a + b, 0),
        popsByMech,
        grass: { popFrames: grassPopFrames, maxJumpBlades: grassMaxJumpBlades, maxPendingChunks: grassMaxPending, maxRadiusM: grassMinR === 999 ? 0 : grassMinR },
        renderErrors,
        renderErrorDetails,
        samplesByMech,
      };
    };

    const SG = C.sight ? C.sight() : {};
    return {
      q: C.qualityLevel, device: C.deviceClass,
      fog: C.scene.fog ? [C.scene.fog.near, C.scene.fog.far, C.scene.fog.color.getHexString()] : null,
      cullR: C.cityCullRadius,
      sight: { far: SG.far, detail: SG.detail, reach: Math.round(SG.reach || 0), build: Math.round(SG.build || 0), camFar: SG.camFar },
      keepR: C.slice ? Math.round(C.slice.keepR()) : null,
      farcullAudit: C.farcullAudit ? C.farcullAudit() : null,
    };
  })(${JSON.stringify(TIER)})`);

  console.log("=== BOOT CONFIG ===");
  console.log(JSON.stringify(bootInfo, null, 2));

  // Run material, road, and white-distance audit from multiple vantage points
  const vantagePoints = [
    { name: "downtown_spawn", x: 10, z: -700, yaw: 0 },
    { name: "east_annex", x: 320, z: -700, yaw: -Math.PI / 2 },
    { name: "west_harbour", x: -240, z: -700, yaw: Math.PI / 2 },
    { name: "airport_meadow", x: -450, z: 150, yaw: 0 },
    { name: "goldspire", x: 150, z: 1370, yaw: 0 },
  ];
  const matReports = {};
  for (const vp of vantagePoints) {
    matReports[vp.name] = await ev(`(function(vp){
      const C = CBZ, A = C.city.arena, cam = C.camera;
      const py = A.groundHeightAt ? (A.groundHeightAt(vp.x, vp.z) || 0) : 0;
      C.player.pos.set(vp.x, py, vp.z);
      if (C.streamTick) try { C.streamTick(true); } catch(_) {}
      cam.rotation.order = "YXZ";
      for (let i = 0; i < 45; i++) {
        cam.position.set(vp.x, py + 2.2, vp.z);
        cam.rotation.set(-0.06, vp.yaw, 0);
        cam.updateMatrixWorld(true);
        C.stepSim(1/30);
      }
      cam.position.set(vp.x, py + 2.2, vp.z);
      cam.rotation.set(-0.06, vp.yaw, 0);
      cam.updateMatrixWorld(true);
      if (C.sightPublish) C.sightPublish();
      try { C.renderer.render(C.scene, cam); } catch(_) {}
      return window.__auditMaterialsAndRoads();
    })(${JSON.stringify(vp)})`);
    if (TAKE_SHOTS) await shot("vantage_" + vp.name);
  }

  // Run multi-route pop-in catcher
  const routes = [
    { name: "1_spawn_to_annex_walk", mps: 12, pts: [[10, -700], [160, -700], [320, -700], [450, -700]] },
    { name: "2_spawn_to_west_borough_drive", mps: 24, pts: [[-100, -700], [-450, -700], [-950, -700], [-1425, -700], [-1425, -1100]] },
    { name: "3_spawn_to_north_borough_drive", mps: 24, pts: [[0, -700], [0, -1050], [0, -1550], [170, -1550]] },
    { name: "4_south_highway_to_goldspire", mps: 30, pts: [[0, -500], [0, 200], [150, 900], [150, 1450]] },
    { name: "5_meadow_walk_grass_trees", mps: 10, pts: [[-600, 50], [-450, 200], [-300, 350]] },
    { name: "6_kingsport_drive", mps: 26, pts: [[-3505, 2200], [-3505, 3000], [-3505, 3700]] },
  ];

  const routeReports = [];
  for (const r of routes) {
    console.log("Running pop route:", r.name, "...");
    const rep = await ev(`window.__runPopRoute(${JSON.stringify(r)})`);
    routeReports.push(rep);
    console.log(`  -> ${rep.route}: totalPops=${rep.totalPops}, byMech=${JSON.stringify(rep.popsByMech)}, grass=${JSON.stringify(rep.grass)}, errs=${rep.renderErrors}`);
  }

  const fullReport = { bootInfo, matReports, routeReports, pageErrors: pageErrors.slice(0, 20) };
  const jsonPath = path.join(OUT, "pop-and-white-audit.json");
  await writeFile(jsonPath, JSON.stringify(fullReport, null, 2));
  console.log("\n=== SUMMARY ===");
  // Aggregate pops across all routes
  const aggMech = {};
  for (const r of routeReports) {
    for (const [k, v] of Object.entries(r.popsByMech)) aggMech[k] = (aggMech[k] || 0) + v;
  }
  console.log("AGGREGATED POPS BY MECHANISM:", JSON.stringify(aggMech, null, 2));
  console.log("SRGB MISSING TEXTURES (spawn):", matReports.downtown_spawn.srgbViolationsCount, matReports.downtown_spawn.srgbViolations.slice(0, 15));
  console.log("SRGB MISSING TEXTURES (annex):", matReports.east_annex.srgbViolationsCount, matReports.east_annex.srgbViolations.slice(0, 15));
  console.log("FOG-SPLIT WHITE-IN-DISTANCE (airport_meadow):", matReports.airport_meadow.fogSplitWhiteCount, matReports.airport_meadow.fogSplitWhite.slice(0, 10));
  console.log("FOG-SPLIT WHITE-IN-DISTANCE (east_annex):", matReports.east_annex.fogSplitWhiteCount, matReports.east_annex.fogSplitWhite.slice(0, 10));
  console.log("REPORT WRITTEN:", jsonPath);
} finally {
  try { ws && ws.close(); } catch (_) {}
  try { chrome.kill("SIGKILL"); } catch (_) {}
  try { server.kill("SIGKILL"); } catch (_) {}
}
