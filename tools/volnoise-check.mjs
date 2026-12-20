#!/usr/bin/env node
/* tools/volnoise-check.mjs — THE NOISE ATLAS IS THE SAME BYTES, BUILT FASTER.

   systems/volfx.js builds the 64^3 noise every volume marches (the blast,
   the fire, the nuke's cloud): 64 slices in a 528x528 RGBA atlas. It used to
   recompute every lattice gradient for every voxel that touched it and read
   all 27 worley cells: 16 ms a slice, 1.07 s in all, and whatever was not
   built when a nuke went off was finished inside the detonation's frame
   (150 to 754 ms measured). It now keeps each lattice point once, reads
   only the worley cells that could hold the nearest point, and steps by
   rows so a frame budget holds.

   This runs the REAL noise code out of src/systems/volfx.js against the
   code as it was (kept here, verbatim) and compares all 1,115,136 bytes;
   then builds it again in budgeted steps, with a forced finish from the
   middle, and compares again.

   Plain node, no browser, deterministic, about two seconds:
     nice -n 10 node tools/volnoise-check.mjs        exit 0 = ok */
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/systems/volfx.js", import.meta.url), "utf8");
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log("FAIL " + m); } else console.log("ok   " + m); };

/* the noise section of the real file, run here (a vm context would make every
   Math read slow enough to take 20 s; the section needs only clamp and THREE) */
const A = src.indexOf("  const NS = 64, TILE = NS + 2, ATL = TILE * 8;"), B = src.indexOf("  let idleArmed = false;");
ok(A > 0 && B > A, "found the noise atlas section of src/systems/volfx.js");
const THREE = { DataTexture: function (d, w, h) { this.image = { data: d, width: w, height: h }; }, LinearFilter: 1, RGBAFormat: 2, ClampToEdgeWrapping: 3 };
function real() {
  return new Function("THREE", "function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }\n" + src.slice(A, B) +
    "\nreturn { noise, noiseStep, noiseWork, lat: function () { return [latG, latF]; } };")(THREE);
}

/* ---- the atlas as it was built before (verbatim) ---- */
function before() {
  const NS = 64, TILE = NS + 2, ATL = TILE * 8;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ihash(x, y, z, s) {
    let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function wrapi(i, p) { i %= p; return i < 0 ? i + p : i; }
  function perlin(x, y, z, P, s) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const w = zf * zf * zf * (zf * (zf * 6 - 15) + 10);
    let acc = 0;
    for (let c = 0; c < 8; c++) {
      const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
      const gx = wrapi(xi + dx, P), gy = wrapi(yi + dy, P), gz = wrapi(zi + dz, P);
      const th = ihash(gx, gy, gz, s) * 6.2831853, ph = Math.acos(ihash(gx, gy, gz, s + 7) * 2 - 1);
      const g0 = Math.sin(ph) * Math.cos(th), g1 = Math.sin(ph) * Math.sin(th), g2 = Math.cos(ph);
      const d = g0 * (xf - dx) + g1 * (yf - dy) + g2 * (zf - dz);
      acc += d * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
    }
    return acc;
  }
  function worley(x, y, z, P, s) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let best = 9;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy, cz = zi + dz;
      const wx = wrapi(cx, P), wy = wrapi(cy, P), wz = wrapi(cz, P);
      const fx = cx + ihash(wx, wy, wz, s) - x;
      const fy = cy + ihash(wx, wy, wz, s + 1) - y;
      const fz = cz + ihash(wx, wy, wz, s + 2) - z;
      const d = fx * fx + fy * fy + fz * fz;
      if (d < best) best = d;
    }
    return Math.min(1, Math.sqrt(best));
  }
  const _vox = new Uint8Array(NS * NS * 4), D = new Uint8Array(ATL * ATL * 4);
  for (let z = 0; z < NS; z++) {
    const f = 1 / NS;
    for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) {
      const px = x * f, py = y * f, pz = z * f;
      const pf = perlin(px * 4, py * 4, pz * 4, 4, 11) * 0.62 +
                 perlin(px * 8, py * 8, pz * 8, 8, 12) * 0.28 +
                 perlin(px * 16, py * 16, pz * 16, 16, 13) * 0.10;
      const w1 = 1 - worley(px * 4, py * 4, pz * 4, 4, 21);
      const p01 = clamp(pf * 0.9 + 0.5, 0, 1);
      const billow = clamp((p01 - (1 - w1)) / (1 - (1 - w1) * 0.999), 0, 1) * 0.55 + w1 * 0.45;
      const wg = (1 - worley(px * 6, py * 6, pz * 6, 6, 31)) * 0.62 +
                 (1 - worley(px * 12, py * 12, pz * 12, 12, 32)) * 0.26 +
                 (1 - worley(px * 24, py * 24, pz * 24, 24, 33)) * 0.12;
      const pb = perlin(px * 16, py * 16, pz * 16, 16, 41) * 0.66 + perlin(px * 32, py * 32, pz * 32, 32, 42) * 0.34;
      const o = (y * NS + x) * 4;
      _vox[o] = Math.round(clamp(billow, 0, 1) * 255);
      _vox[o + 1] = Math.round(clamp(wg, 0, 1) * 255);
      _vox[o + 2] = Math.round(clamp(pb * 0.9 + 0.5, 0, 1) * 255);
      _vox[o + 3] = 255;
    }
    const tx = (z % 8) * TILE, ty = Math.floor(z / 8) * TILE;
    for (let j = 0; j < TILE; j++) {
      const sy = wrapi(j - 1, NS);
      for (let i = 0; i < TILE; i++) {
        const sx = wrapi(i - 1, NS);
        const si = (sy * NS + sx) * 4, di = ((ty + j) * ATL + tx + i) * 4;
        D[di] = _vox[si]; D[di + 1] = _vox[si + 1]; D[di + 2] = _vox[si + 2]; D[di + 3] = 255;
      }
    }
  }
  return D;
}
function diff(a, b) {
  if (a.length !== b.length) return "lengths " + a.length + " vs " + b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return "byte " + i + ": " + a[i] + " vs " + b[i];
  return "";
}
// the bytes are not flat (a build that wrote nothing would also "match" nothing)
function spread(d) { const seen = new Set(); for (let i = 0; i < d.length; i += 4) { seen.add(d[i]); seen.add(d[i + 1]); seen.add(d[i + 2]); } return seen.size; }

const ref = before();
ok(ref.length === 528 * 528 * 4 && spread(ref) > 200, `the atlas as it was: ${ref.length} bytes, ${spread(ref)} distinct channel values`);

// 1) one finish() from nothing
const one = real();
ok(one.noiseStep(null) === true && one.noise.done && one.noise.z === 64, "finished at once: done, 64 slices");
const d1 = diff(one.noise.data, ref);
ok(!d1, "built at once: every byte the same as before" + (d1 ? " -> " + d1 : ""));
ok(one.noise.tex && one.noise.tex.image.data === one.noise.data && one.noise.tex.image.width === 528, "the texture holds the atlas (528 x 528)");
ok(one.lat()[0] === null && one.lat()[1] === null, "the lattice tables are dropped with the last slice");
ok(one.noiseWork.forced === 1 && one.noiseWork.steps === 1, "a forced finish is counted as one (noiseWork.forced)");

// 2) in the smallest steps: a step is 8 rows, 512 steps, never a slice at once
const two = real();
let steps = 0, sawPartial = false;
while (!two.noise.done && steps < 5000) { two.noiseStep(0); steps++; if (two.noise.row > 0) sawPartial = true; }
ok(steps === 512 && sawPartial, `stepped with no budget: ${steps} steps of 8 rows (a step was a whole slice: 64 steps)`);
const d2 = diff(two.noise.data, ref);
ok(!d2, "built in 512 steps: every byte the same" + (d2 ? " -> " + d2 : ""));
ok(two.noiseWork.forced === 0 && two.noiseWork.steps === 512, "no step of a budgeted build is counted as forced");

// 3) a detonation in the middle: 200 steps, then finish at once from mid-slice
const three = real();
for (let i = 0; i < 203; i++) three.noiseStep(0);
ok(!three.noise.done && three.noise.z === 25 && three.noise.row === 24, `stopped mid-slice (slice ${three.noise.z}, row ${three.noise.row})`);
three.noiseStep(null);
const d3 = diff(three.noise.data, ref);
ok(three.noise.done && !d3 && three.noiseWork.forced === 1, "finished from the middle: every byte the same, one forced finish counted" + (d3 ? " -> " + d3 : ""));
ok(three.noiseStep(0) === true && three.noiseWork.steps === 204, "a step after the atlas is done does nothing");

console.log(`\n${checks - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
