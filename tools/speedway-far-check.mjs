#!/usr/bin/env node
/* tools/speedway-far-check.mjs — THE SPEEDWAY FROM THE AIR, in plain node.

   The stadium has two forms: the building (race_track + race_venue: in the
   city 92k..159k triangles and 8..15 MB, a third of a second to stand in
   one call) and race_venue.far() (about 6k triangles, there from the moment
   the city is). city/island_speedway.js shows the far one
   whenever the real one is not standing. This holds the far form to the real
   one, and the hand-over to its rules, with numbers only:

     1. what the far form costs: draw calls, triangles, bytes (both layouts)
     2. it is the same building: footprint, height, towers, a top-down height
        map and the colours of the track, the stands and the infield against
        the real build, painted textures and all
     3. the texture averages baked into it (K.FAR_TINT, NOISE_MEAN) against
        the textures as painted now
     4. the stepped build is the build (same geometry, bit for bit)
     5. in the city, on a phone: the far form is made by the site's own
        streamed job (so it is in the world exactly when the site's ground
        is), it is drawn at every distance and in every aircraft state in
        which the phone refuses the full build, the build is in steps, and
        the two forms hand over both ways

   No browser, no world, no wall-clock assertions.

     nice -n 10 node tools/speedway-far-check.mjs
     nice -n 10 node tools/speedway-far-check.mjs --png <dir>    also draw both forms (real.png, far.png)   */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const pngDir = process.argv.includes("--png") ? process.argv[process.argv.indexOf("--png") + 1] : null;

let failed = 0;
function check(name, ok, detail) { if (!ok) failed++; console.log((ok ? "  ok   " : "  FAIL ") + name + (detail != null ? "  (" + detail + ")" : "")); }
const r1 = (v) => +v.toFixed(1), r3 = (v) => +v.toFixed(3);

// ---- a page with a real (software) 2D canvas: the textures are painted, pixel for pixel -------------
globalThis.window = globalThis;
globalThis.document = fakeDocument();
const THREE = require(path.join(ROOT, "src/vendor/three.r187.js"));
globalThis.THREE = THREE;
const core = require(path.join(ROOT, "src/race/race_core.js"));
const TR = require(path.join(ROOT, "src/race/race_track.js"));
const VN = require(path.join(ROOT, "src/race/race_venue.js"));
const K = TR.kit, D = core.DIMS;

function real(quality) {
  const g = new THREE.Group();
  const track = TR.build(THREE, core, { quality }), venue = VN.build(THREE, core, { quality, surroundings: false });
  g.add(track.group); g.add(venue.group);
  const left = []; venue.surroundings.traverse((o) => { if (o.isMesh) left.push(o.name); });
  venue.group.remove(venue.surroundings);            // as city/island_speedway.js stands it
  return { group: g, track, venue, left };
}
function census(group) {
  let draws = 0, tris = 0, bytes = 0;
  const box = new THREE.Box3();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    draws++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    for (const k in o.geometry.attributes) bytes += o.geometry.attributes[k].array.byteLength;
    if (o.geometry.index) bytes += o.geometry.index.array.byteLength;
    o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
  });
  return { draws, tris, bytes, box };
}

/* a top-down raster: the highest surface over each cell, and its colour as the
   renderer would have it before lighting (texel x vertex colour, linear light) */
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const GRID = { x0: -212, z0: -128, cell: 2, nx: 212, nz: 136 };
function topDown(group) {
  const N = GRID.nx * GRID.nz, H = new Float32Array(N).fill(-1e9), C = new Float32Array(N * 3);
  group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  group.traverse((o) => {
    if (!o.isMesh || o.name === "halo" || o.name === "tyremarks") return;
    const m = o.material; if (!m || m.transparent || m.isShaderMaterial) return;
    const g = o.geometry, pos = g.attributes.position, col = m.vertexColors ? g.attributes.color : null, uv = g.attributes.uv;
    const img = m.map && m.map.image && typeof m.map.image._data === "function" ? m.map.image : null;
    const data = img ? img._data() : null, base = m.color ? [m.color.r, m.color.g, m.color.b] : [1, 1, 1];
    const idx = g.index.array;
    const P = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      const ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-9) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - GRID.x0) / GRID.cell - 0.5)), i1 = Math.min(GRID.nx - 1, Math.ceil((Math.max(ax, bx, cx) - GRID.x0) / GRID.cell - 0.5));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - GRID.z0) / GRID.cell - 0.5)), j1 = Math.min(GRID.nz - 1, Math.ceil((Math.max(az, bz, cz) - GRID.z0) / GRID.cell - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const qx = GRID.x0 + (i + 0.5) * GRID.cell, qz = GRID.z0 + (j + 0.5) * GRID.cell;
        const w0 = ((bx - qx) * (cz - qz) - (cx - qx) * (bz - qz)) / area, w1 = ((cx - qx) * (az - qz) - (ax - qx) * (cz - qz)) / area, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const y = w0 * P[a * 3 + 1] + w1 * P[b * 3 + 1] + w2 * P[c * 3 + 1], k = j * GRID.nx + i;
        if (y <= H[k]) continue;
        let r = base[0], gg = base[1], bl = base[2];
        if (data && uv) {
          let tu = w0 * uv.getX(a) + w1 * uv.getX(b) + w2 * uv.getX(c), tv = w0 * uv.getY(a) + w1 * uv.getY(b) + w2 * uv.getY(c);
          tu -= Math.floor(tu); tv -= Math.floor(tv);
          const tx = Math.min(img.width - 1, Math.floor(tu * img.width)), ty = Math.min(img.height - 1, Math.floor((1 - tv) * img.height)), o4 = (ty * img.width + tx) * 4;
          if (m.alphaTest && data[o4 + 3] / 255 < m.alphaTest) continue;
          r *= lin(data[o4]); gg *= lin(data[o4 + 1]); bl *= lin(data[o4 + 2]);
        }
        if (col) { r *= w0 * col.getX(a) + w1 * col.getX(b) + w2 * col.getX(c); gg *= w0 * col.getY(a) + w1 * col.getY(b) + w2 * col.getY(c); bl *= w0 * col.getZ(a) + w1 * col.getZ(b) + w2 * col.getZ(c); }
        H[k] = y; C[k * 3] = r; C[k * 3 + 1] = gg; C[k * 3 + 2] = bl;
      }
    }
  });
  return { H, C };
}
// which part of the place a cell is: by its (s, u) on the circuit
const REGION = (() => {
  const out = new Uint8Array(GRID.nx * GRID.nz), o = {};
  for (let j = 0; j < GRID.nz; j++) for (let i = 0; i < GRID.nx; i++) {
    core.nearest(GRID.x0 + (i + 0.5) * GRID.cell, GRID.z0 + (j + 0.5) * GRID.cell, null, o);
    const u = o.u;
    out[j * GRID.nx + i] = u < D.APRON_IN - 1 ? 1 : (u > D.INNER + 0.5 && u < D.HALF_W - 0.5) ? 2 : (u > K.STAND.U0 + 0.5 && u < K.STAND.uTop - 0.5) ? 3 : 0;
  }
  return out;
})();
const REGION_NAME = [null, "infield", "racing surface", "stands"];

const built = {};
for (const q of ["low", "high"]) {
  console.log("\n== quality " + q + " ==");
  const R = real(q), F = VN.far(THREE, core, { quality: q });
  built[q] = { R, F };
  const cr = census(R.group), cf = census(F.group);

  console.log("-- what it costs");
  console.log("  real: " + cr.draws + " draws, " + cr.tris + " triangles, " + r1(cr.bytes / 1048576) + " MB of geometry, " + R.venue.stats.crowd + " fans");
  console.log("  far:  " + cf.draws + " draws, " + cf.tris + " triangles, " + r1(cf.bytes / 1024) + " KB of geometry (desktop layout)");
  check("the far form is 4 draw calls", cf.draws === 4 && F.stats.draws === 4, F.group.children.map((m) => m.name).join(" "));
  check("the far form is under 8000 triangles", cf.tris < 8000 && cf.tris === F.stats.tris, cf.tris);
  check("it is under 8% of the real build's triangles", cf.tris / cr.tris < 0.08, (100 * cf.tris / cr.tris).toFixed(1) + "%");
  check("the far form is under 600 KB", cf.bytes < 600 * 1024, r1(cf.bytes / 1024) + " KB");
  check("no painted texture in the far form (halo and chain link only)", F.materials.filter((m) => m.map).every((m) => /halo|link/.test(m.name)));

  console.log("-- the same building");
  const SP = VN.spec(core), a = cr.box, b = cf.box;
  check("footprint: the far form's box is the real one's, to 1 m", Math.abs(a.min.x - b.min.x) < 1 && Math.abs(a.max.x - b.max.x) < 1 && Math.abs(a.min.z - b.min.z) < 1 && Math.abs(a.max.z - b.max.z) < 1,
    "x " + r1(b.min.x) + ".." + r1(b.max.x) + " vs " + r1(a.min.x) + ".." + r1(a.max.x) + ", z " + r1(b.min.z) + ".." + r1(b.max.z) + " vs " + r1(a.min.z) + ".." + r1(a.max.z));
  check("height: the tops agree to 0.5 m and clear the spec's roof line", Math.abs(a.max.y - b.max.y) < 0.5 && b.max.y > SP.height, r1(b.max.y) + " vs " + r1(a.max.y) + " m, roof " + SP.height + ", masts " + SP.mastHeight);
  check("the same towers", F.stats.towers === R.venue.stats.towers && F.stats.towers === R.track.spots.length, F.stats.towers);
  const haloOf = (g) => { let n = 0; g.traverse((o) => { if (o.isMesh && o.name === "halo") n += o.geometry.index.count / 6; }); return n; };
  check("a halo on every one", haloOf(F.group) === F.stats.towers && haloOf(R.group) === F.stats.towers, haloOf(F.group));

  const tr = topDown(R.group), tf = topDown(F.group);
  let both = 0, either = 0, sum = 0, n = 0; const diffs = [];
  for (let k = 0; k < tr.H.length; k++) {
    const hr = tr.H[k] > 2, hf = tf.H[k] > 2;
    if (hr || hf) either++;
    if (hr && hf) { both++; const d = Math.abs(tr.H[k] - tf.H[k]); sum += d; n++; diffs.push(d); }
  }
  diffs.sort((x, y) => x - y);
  const p95 = diffs[Math.floor(diffs.length * 0.95)];
  check("from above, what stands over 2 m is the same ground (2 m cells)", both / either > 0.97, (100 * both / either).toFixed(1) + "% of " + either + " cells");
  check("and the same height: mean within 0.8 m, 95% within 1.6 m (a coarse step is 5 or 6 rows)", sum / n < 0.8 && p95 < 1.6, "mean " + r3(sum / n) + " m, 95% " + r3(p95) + " m");
  for (let reg = 1; reg <= 3; reg++) {
    const A = [0, 0, 0], B = [0, 0, 0]; let c = 0;
    for (let k = 0; k < REGION.length; k++) {
      if (REGION[k] !== reg || tr.H[k] < -1e8 || tf.H[k] < -1e8) continue;
      for (let j = 0; j < 3; j++) { A[j] += tr.C[k * 3 + j]; B[j] += tf.C[k * 3 + j]; }
      c++;
    }
    const worst = Math.max(...[0, 1, 2].map((j) => Math.abs(A[j] - B[j]) / c));
    check("colour from above, " + REGION_NAME[reg] + ": the two forms within 0.02 (linear)", worst < 0.02,
      "far " + B.map((x) => r3(x / c)).join(" ") + "  real " + A.map((x) => r3(x / c)).join(" "));
  }
}

// ---- the baked texture averages against the textures as painted -----------------------------------
console.log("\n-- the texture averages the far form bakes in");
{
  const R = built.low.R;
  const maps = {};
  R.track.group.traverse((o) => { if (o.isMesh && o.material.map) maps["track:" + o.name.split("#")[0]] = o.material.map.image; });
  R.venue.group.traverse((o) => { if (o.isMesh && o.material.map) maps["venue:" + o.name.split("#")[0]] = o.material.map.image; });
  const mean = (cv, x0, y0, x1, y1) => {
    const d = cv._data(), W = cv.width; const s = [0, 0, 0]; let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * W + x) * 4; s[0] += lin(d[o]); s[1] += lin(d[o + 1]); s[2] += lin(d[o + 2]); n++; }
    return s.map((v) => v / n);
  };
  const near = (got, want) => Math.max(...[0, 1, 2].map((j) => Math.abs(got[j] - want[j]))) < Math.max(0.012, 0.06 * Math.max(...want));
  const say = (got, want) => "painted " + got.map(r3).join(" ") + ", baked " + want.join(" ");
  const whole = (cv) => mean(cv, 0, 0, cv.width, cv.height);
  let m = whole(maps["venue:struct"]); check("NOISE_MEAN is the venue's noise", near(m, VN.NOISE_MEAN), say(m, VN.NOISE_MEAN));
  m = whole(maps["track:struct"]); check("FAR_TINT.noise is the track's noise", near(m, K.FAR_TINT.noise), say(m, K.FAR_TINT.noise));
  m = whole(maps["track:grass"]); check("FAR_TINT.grass is the infield grass", near(m, K.FAR_TINT.grass), say(m, K.FAR_TINT.grass));
  const span = D.WALL_U - D.INNER;
  for (const kind of ["concrete", "asphalt"]) {
    const cv = maps["track:" + kind], row = (u) => Math.round(cv.height - (u - D.INNER) / span * cv.height);
    let ok = true, worst = "";
    for (const b of K.FAR_TINT[kind]) {
      const got = mean(cv, 0, row(b[1]), cv.width, row(b[0])), want = [b[2], b[3], b[4]];
      if (!near(got, want)) { ok = false; worst += " [" + b[0] + ".." + b[1] + ": " + say(got, want) + "]"; }
    }
    const bands = K.FAR_TINT[kind];
    check("FAR_TINT." + kind + ": " + bands.length + " bands across the track, edge to edge", ok && bands[0][0] === D.INNER && bands[bands.length - 1][1] === D.WALL_U && bands.every((b, i) => !i || b[0] === bands[i - 1][1]), worst || null);
  }
  const A = K.signAtlas(THREE), cv = A.tex.image, tile = (r) => mean(cv, r[0], r[1], r[0] + r[2], r[1] + r[3]);
  m = tile(A.safer); check("FAR_TINT.safer is the SAFER face", near(m, K.FAR_TINT.safer), say(m, K.FAR_TINT.safer));
  check("FAR_TINT.sponsors are the eight boards' grounds", A.sponsors.every((r, i) => near(tile(r), K.FAR_TINT.sponsors[i])));
  check("FAR_TINT.sponsorsWide are the four wide boards' grounds", A.sponsorsWide.every((r, i) => near(tile(r), K.FAR_TINT.sponsorsWide[i])));
}

// ---- the stepped build is the build ---------------------------------------------------------------
console.log("\n-- the build in steps");
// (from here on no pixel is read: a canvas that only has to exist, so the builds below cost no painting)
{
  const ctx = new Proxy({}, { get: (t, k) => k === "canvas" ? { width: 64, height: 64 } : k === "measureText" ? () => ({ width: 10 }) : (k === "createLinearGradient" || k === "createRadialGradient") ? () => ({ addColorStop() {} }) : typeof k === "string" ? () => {} : undefined, set: () => true });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx }) };
}
{
  const sha = (groups) => {
    const h = crypto.createHash("sha1");
    for (const g of groups) g.traverse((o) => {
      if (!o.isMesh) return; h.update(o.name + "|");
      for (const k of ["position", "normal", "uv", "color"]) { const a = o.geometry.attributes[k]; if (a) h.update(Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength)); }
      if (o.geometry.index) h.update(Buffer.from(o.geometry.index.array.buffer, o.geometry.index.array.byteOffset, o.geometry.index.array.byteLength));
    });
    return h.digest("hex");
  };
  for (const q of ["low", "high"]) {
    let steps = 0, r;
    const it = TR.buildSteps(THREE, core, { quality: q }); do { r = it.next(); steps++; } while (!r.done); const t = r.value;
    const iv = VN.buildSteps(THREE, core, { quality: q, surroundings: false }); do { r = iv.next(); steps++; } while (!r.done); const v = r.value;
    v.group.remove(v.surroundings);
    const a = sha([t.group, v.group]), b = sha([built[q].R.track.group, built[q].R.venue.group]);
    check(q + ": " + steps + " steps stand the geometry build() stands, bit for bit", a === b && steps > 40, a.slice(0, 12));
  }
  const full = VN.build(THREE, core, { quality: "low" }), names = [];
  full.surroundings.traverse((o) => { if (o.isMesh) names.push(o.name); });
  const left = built.low.R.left;
  check("the race page's car park and skyline are left out when the host says so, and only then",
    names.includes("horizon") && names.includes("lot_cars") && !left.includes("horizon") && !left.includes("lot_cars"), names.join(" ") + "  ->  " + (left.join(" ") || "nothing"));
}

// ---- in the city, on a phone ------------------------------------------------------------------------
console.log("\n-- in the city, on a phone (city/island_speedway.js against a stubbed city)");
{
  const updates = [], landmasses = [], providers = [], fades = [];
  let clock = 0;
  Object.defineProperty(globalThis, "performance", { value: { now: () => (clock += 1) }, configurable: true });   // every step of a build "takes" 1 ms: no wall clock in this check
  Object.defineProperty(globalThis, "navigator", { value: { maxTouchPoints: 5 }, configurable: true });
  const CBZ = globalThis.CBZ;                     // the race modules registered themselves on it above
  Object.assign(CBZ, {
    CONFIG: {}, game: { mode: "city" }, colliders: [], cityCars: [], deviceClass: "phone", isMobileDevice: true,
    onUpdate(order, fn) { updates.push({ order, fn }); updates.sort((a, b) => a.order - b.order); },
    addLandmass(fn, order) { landmasses.push({ fn, order: order == null ? 50 : order }); },
    registerCityGroundHeight(fn) { providers.push(fn); return {}; },
    registerCityRegion() {}, buildHighway() {}, seedStream() { return null; }, freeCanvasAfterUpload() {}, markCollidersDirty() {}, sfx() {},
    city: { addCash() {}, note() {} },
    camera: new THREE.PerspectiveCamera(60, 0.46, 0.2, 5600),
    player: { pos: new THREE.Vector3(), driving: false, _vehicle: null, dead: false },
    sightFade(mat, which, o) { fades.push({ mat, which, o }); return mat; },
  });
  CBZ.orientedCollider = function (cx, cz, hw, hd, yaw, y0, y1) {
    const co = Math.cos(yaw || 0), si = Math.sin(yaw || 0), ex = hw * Math.abs(co) + hd * Math.abs(si), ez = hw * Math.abs(si) + hd * Math.abs(co);
    return { minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, y0, y1 };
  };
  const P = CBZ.player, cam = CBZ.camera, eye = { x: 0, z: 0, build: 612, reach: 872, speed: 0 };
  CBZ.sight = () => eye;                          // the phone profile's ring, as the live world reports it
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src/systems/solidground.js"), "utf8"), { filename: "solidground.js" });
  CBZ.registerGroundBase("city", (x, z) => { let b = 0; for (const f of providers) b = Math.max(b, f(x, z)); return b; });
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, "src/city/island_speedway.js"), "utf8"), { filename: "island_speedway.js" });
  const city = { root: new THREE.Group(), roads: [], annex: null };
  // the streamer, as far as this needs it (core/citystream.js sliceAt / park / unpark): a phone's
  // site is a job that is built when the site comes into the keep circle, and put away past it
  const siteJobs = [];
  CBZ.slice = { stream: true };
  CBZ.sliceAt = (rect, fn, opts) => { const job = { rect, fn, name: (opts && opts.name) || "", objs: null }; siteJobs.push(job); return job; };
  for (const l of landmasses.sort((a, b) => a.order - b.order)) l.fn(city);
  const SW = CBZ.speedway, ST = SW.stadium;
  const tick = (dt) => { for (const u of updates) u.fn(dt); };
  const at = (d, alt, aircraft, speed) => { P.pos.set(SW.VX + d, alt, SW.VZ); P._aircraft = aircraft ? {} : null; cam.position.set(SW.VX + d, 60 + alt, SW.VZ); eye.x = SW.VX + d; eye.z = SW.VZ; eye.speed = speed || 0; };

  const site = siteJobs.find((j) => j.name === "speedway-3d");
  at(2500, 250, true, 120); tick(1 / 30);
  check("a phone's site is one streamed job (speedway-3d); until it is built there is no site and no far form, and nothing breaks", !!site && site.noFree === true && !ST.far && !SW.form().far && !SW.ready());
  { const n0 = city.root.children.length; site.fn(); site.objs = city.root.children.slice(n0); }
  const F = ST.far, ground = site.objs.find((o) => o.userData && o.userData.worldSurface);
  check("the far form is made by that same job, with the ground it stands on: where the site is drawn, the bowl is on it",
    !!F && !!ground && site.objs.includes(F.group) && F.group.parent === city.root && F.group.visible && !SW.ready(), F ? F.group.name + ", " + F.stats.draws + " draws, " + F.stats.tris + " triangles, " + site.objs.length + " objects in the job" : "none");
  // the streamer puts the site away (park) and brings it back (unpark): the far form goes and comes with it
  for (const o of site.objs) city.root.remove(o);
  tick(1 / 30);
  const away = SW.form();
  for (const o of site.objs) city.root.add(o);
  tick(1 / 30);
  check("put away with the site and back with it (the streamer's park and unpark)", !away.far && !away.farInWorld && SW.form().far && SW.form().farInWorld);
  check("where the bowl is: its centre, half a turn, 7 cm up, tagged dynamic (never batched, culled or pruned)",
    !!F && F.group.position.x === SW.VX && F.group.position.z === SW.VZ && Math.abs(F.group.position.y - 0.07) < 1e-9 && Math.abs(F.group.rotation.y - Math.PI) < 1e-9 && F.group.userData.dynamic === true);
  check("its four materials take core/sight.js's crossfade as the far form, on one ready uniform, with no distance swap",
    fades.length === 4 && fades.every((f) => f.which === "far" && f.o.ready === fades[0].o.ready && f.o.swap.value >= 1e6 && F.materials.includes(f.mat)), fades.length + " materials, ready " + (fades[0] && fades[0].o.ready.value));
  {
    let bytes = 0; F.group.traverse((o) => { if (!o.isMesh) return; for (const k in o.geometry.attributes) bytes += o.geometry.attributes[k].array.byteLength; bytes += o.geometry.index.array.byteLength; });
    check("on a phone it is under 400 KB (the compact attribute layout)", bytes < 400 * 1024, r1(bytes / 1024) + " KB, " + F.stats.tris + " triangles, quality " + SW.QUALITY);
  }

  // a B-2 at 250 m and 120 m/s, from 2.5 km out to straight overhead: the phone refuses the building every time
  let seen = 0, stood = 0, stepped = 0; const ds = [2500, 1800, 1200, 900, 700, 540, 400, 250, 100, 0];
  for (const d of ds) { at(d, 250, true, 120); for (let k = 0; k < 5; k++) tick(1 / 30); const f = SW.form(); if (f.far && f.farInWorld && f.ready === 0) seen++; if (SW.ready() || f.building) stood++; if (f.stepping) stepped++; }
  check("with the site in the world, a B-2 over at 250 m: the far form is drawn at every distance from 2.5 km to overhead", seen === ds.length, seen + "/" + ds.length);
  check("and the phone stands nothing for the pass (no build, not a step of one)", stood === 0 && stepped === 0);
  at(300, 30, true, 60); for (let k = 0; k < 5; k++) tick(1 / 30);
  check("low but fast (30 m, 60 m/s): still the far form, still no build", SW.form().far && !SW.form().stepping && !SW.ready());
  at(1200, 0, false, 0); for (let k = 0; k < 5; k++) tick(1 / 30);
  check("on foot past the build ring (1200 m): the far form, no build", SW.form().far && !SW.form().stepping && !SW.ready());

  // on foot at 500 m: the building comes up behind the far form, in steps, and the two hand over
  at(500, 0, false, 0);
  tick(1 / 30);
  check("on foot at 500 m: the build starts, in steps, the far form still whole", SW.form().stepping && SW.form().far && SW.form().ready === 0 && !SW.ready());
  let frames = 1; while (!SW.ready() && frames < 4000) { tick(1 / 30); frames++; }
  const framesOut = frames;
  check("it stands after many frames, never in one (4 steps a frame on the check's clock)", SW.ready() && frames > 15, frames + " frames");
  let both = 0, covered = 0, n = 0;
  while (SW.form().ready < 1 && n < 200) { tick(1 / 30); n++; const f = SW.form(); if (f.far && f.building) { both++; if (f.cover && F.materials.every((m) => m.polygonOffset && m.polygonOffsetFactor < 0)) covered++; } }
  check("then the two dissolve into each other for half a second, the far form winning its ties", both >= 10 && both <= 20 && covered === both, both + " frames at 30 fps");
  tick(1 / 30);
  check("and the building has the picture: the far form off, its tie-break off", SW.form().building && !SW.form().far && !SW.form().cover && ST.group.visible && F.materials.every((m) => !m.polygonOffset));
  check("the building is the stepped one, with no car park of its own", ST.group.children.length === 2 && !ST.venue.surroundings.parent);

  // leaving: past 750 m the phone gives the building back, behind the far form
  at(800, 0, false, 0);
  tick(1 / 30);
  check("walking away past 750 m: the far form is back at once, over the building", SW.form().far && SW.form().building && SW.form().cover);
  n = 0; while (SW.ready() && n < 200) { tick(1 / 30); n++; }
  check("and after the half second the building is given back: the far form alone again", !SW.ready() && !ST.group && SW.form().far && SW.form().ready === 0 && !SW.form().cover, n + " frames");

  // dropped on the grid with nothing built: still no one-call build, only twice the frame's share
  at(40, 0, false, 0);
  tick(1 / 30);
  check("dropped inside the bowl with no building: still in steps, the far form drawn meanwhile", SW.form().stepping && SW.form().far && !SW.ready());
  frames = 1; while (!SW.ready() && frames < 4000) { tick(1 / 30); frames++; }
  check("at twice the frame's share (so in about half the frames)", SW.ready() && frames > 5 && frames < framesOut * 0.7, frames + " frames against " + framesOut);
  for (let k = 0; k < 20; k++) tick(1 / 30);
  check("and then the building has the picture, its infield walls with it", SW.form().building && !SW.form().far && SW.form().ready === 1 && ST.infieldCols.length > 20, ST.infieldCols.length + " colliders");

  // the flag, read at run time
  at(800, 0, false, 0); for (let k = 0; k < 40; k++) tick(1 / 30);
  CBZ.CONFIG.SPEEDWAY_FAR = false; tick(1 / 30);
  const off = SW.form();
  CBZ.CONFIG.SPEEDWAY_FAR = true; tick(1 / 30);
  check("CBZ.CONFIG.SPEEDWAY_FAR is read every frame: off hides the far form, on shows it again", !off.far && SW.form().far);

  // a desktop has no flying veto: the build no longer stalls anything
  CBZ.deviceClass = "desktop"; CBZ.isMobileDevice = false;
  at(900, 250, true, 120); tick(1 / 30);
  check("a desktop in the same B-2 at 900 m stands the building, in steps, behind the far form", SW.form().stepping && SW.form().far && !SW.ready());
}

// ---- the pictures ---------------------------------------------------------------------------------
if (pngDir) {
  const { renderViews } = await import("./lib/soft-render.mjs");
  fs.mkdirSync(pngDir, { recursive: true });
  const views = [{ yaw: 0.6, pitch: 0.55 }, { yaw: 0, pitch: 1.35 }, { yaw: 2.2, pitch: 0.16 }];
  for (const [name, g] of [["real", built.low.R.group], ["far", built.low.F.group]]) {
    g.traverse((o) => { if (o.isMesh && (o.name === "halo" || o.name === "tyremarks" || o.material.transparent)) o.visible = false; });
    const file = path.join(pngDir, name + ".png");
    renderViews(THREE, g, views, { w: 760, h: 520, span: 430, file, vertexColors: true });
    console.log("  wrote " + file);
  }
}

console.log(failed ? "\n" + failed + " FAILED" : "\nall speedway far-form checks pass");
process.exit(failed ? 1 : 0);
