/* ============================================================
   world/mountain_detail.js: STRATA AND SNOW ON GROUND THAT IS DRAWN BY THE
   POINT (the country's hills, city/continent.js; the far backdrop,
   world/terrain_overhaul.js; Frontier's hills, frontier/world.js). The ranges
   one climbs are world/mountain_carve.js and world/range_land.js.

     CBZ.mtnNoise(x, z, cell, salt)      value noise; cell in metres
     CBZ.mtnHiGate(h)                    0 under 45 m, 1 over 70: what is added
                                         to a hill may not make a mountain of it
     CBZ.mtnTerrace(h, x, z, o)          height cut into tilted beds; never
                                         higher than it was
     CBZ.mtnStrataTint(out, x, z, y, slope, faceLight, o)
                                         the rock's colour, banded by the same
                                         beds; returns how bare the ground is
     CBZ.mtnSnowCover(x, z, y, slope, faceLight, o)   how much snow lies, 0..1
     CBZ.mtnConcavity(heightAt, x, z, e, scale)   1 in a hollow, -1 on a crest
     CBZ.mtnSlopeAt(heightAt, x, z, e)   1 - normal.y
     CBZ.mtnAdaptiveAxis(n, lo, hi, weightFn, o)  grid lines, close together
                                         where the weight is
     CBZ.mtnGridGeometry(xs, zs)         a flat indexed grid on two such axes

   Functions of the place alone, and nothing is allocated per call. Loads
   before config.js and core/seed.js: what those give is looked up when asked.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  if (!window.THREE) return;
  const THREE = window.THREE;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function sm(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a + (b - a) * t; }

  let _hash01 = null, _noise2 = null;          // core/seed.js's, once it is there
  function h01(x, z, salt) {
    const H = _hash01 || (_hash01 = CBZ.hash01 || null);
    if (H) return H(x, z, salt);
    let h = ((Math.round(x * 10) * 374761393) ^ (Math.round(z * 10) * 668265263) ^ (salt * 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function n2(x, z, cell, salt) {
    const f = _noise2 || (_noise2 = CBZ.noise2 || null);
    if (f) return f(x, z, cell, salt);
    const gx = x / cell, gz = z / cell, ix = Math.floor(gx), iz = Math.floor(gz), fx = sm(gx - ix), fz = sm(gz - iz);
    const a = h01(ix * cell, iz * cell, salt), b = h01((ix + 1) * cell, iz * cell, salt);
    const c = h01(ix * cell, (iz + 1) * cell, salt), d = h01((ix + 1) * cell, (iz + 1) * cell, salt);
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    return ab + (cd - ab) * fz;
  }
  CBZ.mtnNoise = n2;
  CBZ.mtnHiGate = function (h) { return sm((h - 45) / 25); };

  // ---- the beds: one field for the steps, the colours and the snow on the steps. o: { salt, dip, dipCell, dipCell2 }
  function beddingDip(x, z, o) {
    const salt = (o.salt | 0), dip = o.dip == null ? 26 : o.dip;
    return (n2(x, z, o.dipCell == null ? 620 : o.dipCell, salt + 51) - 0.5) * dip +
           (n2(x, z, o.dipCell2 == null ? 170 : o.dipCell2, salt + 57) - 0.5) * dip * 0.42;
  }
  CBZ.mtnTerrace = function (h, x, z, o) {
    o = o || {};
    const amount = o.amount == null ? 0 : o.amount;
    if (amount <= 0 || !(h > 0)) return h;
    const step = o.step == null ? 17 : o.step, dip = beddingDip(x, z, o), hb = h + dip;
    if (hb <= 0) return h;
    const bi = Math.floor(hb / step), hard = 0.55 + 0.9 * h01(bi * 13.77, 4.2, (o.salt | 0) + 61);    // (some beds hold a wider step)
    const outH = mix(h, (bi + Math.pow(hb / step - bi, 1 + hard)) * step - dip, clamp01(amount));
    return outH < h ? outH : h;
  };

  // ---- the rock. o: the beds' { step } and { rock, rockDark, slope0, slope1, aspect, vegHold, vegSlope, mixOut }
  const _rockA = new THREE.Color(), _rockB = new THREE.Color();
  CBZ.mtnStrataTint = function (out, x, z, y, slope, faceLight, o) {
    o = o || {};
    const salt = (o.salt | 0), step = o.step == null ? 17 : o.step;
    const hb = (y + beddingDip(x, z, o)) / step, bi = Math.floor(hb), fr = hb - bi;
    const bedH = h01(bi * 13.77, 4.2, salt + 61), bedV = h01(bi * 13.77, 91.5, salt + 67);
    _rockA.copy(o.rock || _rockA.setHex(0x6a655c));
    _rockB.copy(o.rockDark || _rockB.setHex(0x353a3d));
    _rockA.r *= 0.90 + bedH * 0.24;            // from bed to bed: warm with iron, or cool
    _rockA.g *= 0.93 + bedH * 0.12;
    _rockA.b *= 1.02 - bedH * 0.16;
    out.copy(_rockA).lerp(_rockB, 0.26 + bedV * 0.24);
    out.multiplyScalar(1 - 0.12 * Math.max(sm((fr - 0.88) / 0.12), sm((0.08 - fr) / 0.08)));          // the joint between two
    const asp = o.aspect == null ? 1 : o.aspect, lit = clamp01(faceLight);
    out.r *= (0.82 + 0.30 * lit * asp);
    out.g *= (0.83 + 0.27 * lit * asp);
    out.b *= (0.86 + 0.20 * lit * asp);
    // steep ground is bare; under the trees' line it has to be steeper for that (vegHold 0..1)
    const vshift = (o.vegHold == null ? 0 : clamp01(o.vegHold)) * (o.vegSlope == null ? 0.30 : o.vegSlope);
    const s0 = (o.slope0 == null ? 0.10 : o.slope0) + vshift, s1 = (o.slope1 == null ? 0.34 : o.slope1) + vshift;
    const bare = sm((slope - s0) / Math.max(1e-3, s1 - s0));
    if (o.mixOut) o.mixOut.v = bare;
    return bare;
  };

  /* ---- the snow. o: { line, band       the height it begins at, over how many metres
                         aspect, wob       how much higher that is in the sun, how far it wanders
                         shed0, shed1      the slopes it slides off; slopeHold the slope of the landform, where slope is a boulder's
                         concave, gully, spine   the hollow (mtnConcavity), how far down it holds snow, how bare a crest is
                         patch, patchCell  how much it breaks into patches, their size
                         ledge, bedSalt    how much lies on the steps of the beds (their o, their salt) } */
  const _bedO = { salt: 0, dip: undefined, dipCell: undefined, dipCell2: undefined };
  CBZ.mtnSnowCover = function (x, z, y, slope, faceLight, o) {
    o = o || {};
    const salt = (o.salt | 0), line = o.line == null ? 60 : o.line, band = o.band == null ? 70 : o.band;
    const aspectShift = (clamp01(faceLight) - 0.5) * (o.aspect == null ? 46 : o.aspect), wob = o.wob == null ? 26 : o.wob;
    const feather = (n2(x, z, 210, salt + 131) - 0.5) * wob + (n2(x, z, 47, salt + 137) - 0.5) * wob * 0.45;
    let conc = o.concave != null ? +o.concave : 0;
    if (!(conc === conc)) conc = 0;
    if (conc > 1) conc = 1; else if (conc < -1) conc = -1;
    let cover = sm((y - (line + aspectShift + feather - (o.gully == null ? 0 : o.gully) * conc)) / Math.max(1, band));
    const sh0 = o.shed0 == null ? 0.16 : o.shed0, sh1 = o.shed1 == null ? 0.52 : o.shed1;
    let shedS = slope;
    if (o.slopeHold != null) { const h = +o.slopeHold; if (h === h) shedS = h; }
    cover *= 0.10 + 0.90 * (1 - sm((shedS - sh0) / Math.max(1e-3, sh1 - sh0)));
    cover = clamp01(cover * (0.86 + 0.28 * n2(x, z, 90, salt + 141)));
    if (o.spine) cover *= 1 - clamp01(o.spine) * sm((-conc - 0.10) / 0.55) * (0.42 + 0.58 * sm((slope - 0.16) / 0.42));
    if (o.patch) {                             // (half covered is not half white: it is patches with an edge)
      const pa = clamp01(o.patch), pc = o.patchCell == null ? 120 : o.patchCell;
      const pn = (n2(x, z, pc, salt + 151) - 0.5) * 0.74 + (n2(x, z, pc * 0.34, salt + 157) - 0.5) * 0.26;
      cover = clamp01((cover - (0.5 + pn * (0.55 + 0.35 * pa))) * (1 / Math.max(0.12, 1 - 0.82 * pa)) + 0.5);
    }
    if (o.ledge) {
      const step = o.step == null ? 17 : o.step;
      _bedO.salt = o.bedSalt == null ? salt : o.bedSalt;
      _bedO.dip = o.dip; _bedO.dipCell = o.dipCell; _bedO.dipCell2 = o.dipCell2;
      const hb = (y + beddingDip(x, z, _bedO)) / step, fr = hb - Math.floor(hb);
      const tread = 1 - sm((fr - 0.05) / 0.32), flat = 1 - sm((slope - 0.34) / 0.34), alt = sm((y - (o.line == null ? 60 : o.line) * 0.55) / Math.max(1, band));
      cover = clamp01(cover + clamp01(o.ledge) * tread * flat * alt * (1 - cover));
    }
    return cover;
  };

  // ---- the lie of the land, off any height function; e: how large a feature is asked about, metres
  CBZ.mtnConcavity = function (heightAt, x, z, e, scale) {
    if (typeof heightAt !== "function") return 0;
    e = e || 6;
    const lap = (heightAt(x + e, z) + heightAt(x - e, z) + heightAt(x, z + e) + heightAt(x, z - e)) * 0.25 - heightAt(x, z);
    const k = lap / (e * (scale == null ? 0.10 : scale));
    return k / (1 + (k < 0 ? -k : k));
  };
  CBZ.mtnSlopeAt = function (heightAt, x, z, e) {
    e = e || 3;
    const dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
    const g = Math.sqrt(dx * dx + dz * dz) / (2 * e);
    return 1 - 1 / Math.sqrt(1 + g * g);
  };

  // ---- a grid with its points where they are needed
  // n + 1 places in [lo, hi], as close together as the weight says (its running sum, inverted, so they never cross).
  // opts: { profile: at how many places the weight is asked, floor: the least of it anywhere, 0..1 }
  CBZ.mtnAdaptiveAxis = function (n, lo, hi, weightFn, opts) {
    opts = opts || {};
    const out = new Float64Array(n + 1), M = opts.profile || 128, floorW = opts.floor == null ? 0.34 : opts.floor, span = hi - lo;
    const even = function () { for (let k = 0; k <= n; k++) out[k] = lo + span * (k / n); return out; };
    if (!(span > 0) || n < 1 || typeof weightFn !== "function") return even();
    const w = new Float64Array(M), cdf = new Float64Array(M + 1);
    let wmax = 1e-9;
    for (let i = 0; i < M; i++) {
      let v = +weightFn(lo + span * ((i + 0.5) / M));
      if (!Number.isFinite(v) || v < 0) v = 0;
      w[i] = v; if (v > wmax) wmax = v;
    }
    for (let i = 0; i < M; i++) w[i] = floorW + (1 - floorW) * (w[i] / wmax);
    for (let i = 0; i < M; i++) cdf[i + 1] = cdf[i] + (w[Math.max(0, i - 1)] + 2 * w[i] + w[Math.min(M - 1, i + 1)]) * 0.25;
    const total = cdf[M];
    if (!(total > 0)) return even();
    let j = 0;
    for (let k = 0; k <= n; k++) {
      const target = (k / n) * total;
      while (j < M && cdf[j + 1] < target) j++;
      const c0 = cdf[Math.min(j, M)], c1 = cdf[Math.min(j + 1, M)];
      out[k] = lo + span * Math.min(1, (j + (c1 > c0 ? (target - c0) / (c1 - c0) : 0)) / M);
    }
    out[0] = lo; out[n] = hi;
    return out;
  };
  // (its heights are left at 0; userData.cols, .rows)
  CBZ.mtnGridGeometry = function (xs, zs) {
    const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3);
    let p = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { pos[p++] = xs[i]; pos[p++] = 0; pos[p++] = zs[j]; }
    const idx = new (nx * nz > 65534 ? Uint32Array : Uint16Array)((nx - 1) * (nz - 1) * 6);
    let q = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx[q++] = a; idx[q++] = c; idx[q++] = b;
      idx[q++] = b; idx[q++] = c; idx[q++] = d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.userData.cols = nx; geo.userData.rows = nz;
    return geo;
  };
})();
