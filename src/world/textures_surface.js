/* ============================================================
   world/textures_surface.js — THE PROCEDURAL SURFACE LIBRARY.

   WHY THIS EXISTS: before this file the entire game shipped ZERO
   normal maps and ZERO bump maps. Every surface was either flat
   vertex colour or geometric detail (a wall is a box, a kerb is a
   thinner box), so at any distance closer than ~4m the world read as
   painted cardboard: an asphalt road and a plaster wall differ only in
   hue, never in how light scatters off them. src/vendor/WaterReflect.js
   already proves the fix works in this build — it synthesises a tiling
   CanvasTexture NORMAL MAP at runtime because the CDN water-normals
   asset is blocked — so this file generalises exactly that technique
   into a shared, cached, tier-aware library of tiling
   colour + normal + roughness maps for the surfaces the world is
   actually made of.

   NO ASSETS, NO NETWORK. Everything is drawn into an offscreen canvas
   from deterministic hash noise (CBZ.hashN — never Math.random, per the
   determinism law: these are baked once at load and must be identical
   on every client of a multiplayer world).

   DRAW-CALL SAFETY (read this before you texture anything shared):
   core/batch.js REFUSES to merge any material carrying a `.map`
   (mergeableKey/mergeableKeyV2 both bail on `mat.map`). Texturing a
   material that thousands of static meshes share would therefore un-merge
   them and re-create the ~2200-draw-call world batching exists to kill.
   This library is consequently only ever attached to materials that are
   ALREADY excluded from merging — one shared road material, one shared
   ground material, vehicle/glass materials, and the handful of merged
   output materials core/gfx.js promotes AFTER the batcher has run. It is
   never attached to the per-box materials CBZ.cmat()/CBZ.mat() hand out.

   PUBLIC API (safe for any other file to call):
     CBZ.surfaceMaps(name, opts) -> { map, normalMap, roughnessMap } | null
        opts: { repeat, res, srgb }   — cached per (name|repeat|res)
     CBZ.surfaceApply(material, name, opts) -> material
        attaches the maps + sane roughness/metalness/normalScale defaults
        for that surface, respects the live quality tier, sets
        material.needsUpdate, and no-ops on tier 0 / flag off.
     CBZ.surfaceDefaults(name) -> { roughness, metalness, normalScale, repeat }
     CBZ.surfaceNames -> string[]
   Names: asphalt, concrete, plaster, metal, dirt, grass, sand, rock, wood, glass.
     CBZ.surfaceMapMean(tex) -> [r,g,b] mean LINEAR colour of a colour map
     CBZ.groundSkin(opts) -> the ONE ground material (see its block below)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // GFX_SURFACE_TEX (owner: "make the world like 100x realer feeling").
  // On → CBZ.surfaceApply attaches procedural colour/normal/roughness maps.
  // Flip false (or ?cfg_GFX_SURFACE_TEX=0) for a one-line revert to the exact
  // prior untextured behaviour — every consumer feature-detects the return.
  if (CBZ.CONFIG.GFX_SURFACE_TEX == null) CBZ.CONFIG.GFX_SURFACE_TEX = true;
  // Base texture edge in pixels. Halved automatically on quality tiers 0-1.
  if (CBZ.CONFIG.GFX_SURFACE_RES == null) CBZ.CONFIG.GFX_SURFACE_RES = 256;
  // Anisotropic filtering cap for these maps. Roads seen at grazing angles are
  // the single biggest beneficiary; 4 is cheap on every GPU that reports it.
  if (CBZ.CONFIG.GFX_SURFACE_ANISO == null) CBZ.CONFIG.GFX_SURFACE_ANISO = 4;

  // ---- deterministic noise ------------------------------------------------
  // CBZ.hashN is the house order-independent avalanche hash (core/seed.js).
  // Lattice coordinates are wrapped modulo the octave period BEFORE hashing,
  // which is what makes every field below seamlessly tileable.
  const hashN = CBZ.hashN || function (a, b, c) {
    let h = ((a | 0) * 374761393 + (b | 0) * 668265263 + (c | 0) * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (h ^ (h >>> 16)) >>> 0;
  };
  function lat(xi, yi, per, salt) {
    const x = ((xi % per) + per) % per, y = ((yi % per) + per) % per;
    return hashN(x, y, salt) / 4294967296;
  }
  function smooth(t) { return t * t * (3 - 2 * t); }
  // Most of a 512² tile's samples ask for the very same four lattice
  // values. Hash each point once per bake, including the wrapped edge.
  // Keep doubles so interpolation and the authored bytes are unchanged.
  const lattices = new Map();
  function lattice(per, salt) {
    const key = salt * 1024 + per;
    let table = lattices.get(key);
    if (table) return table;
    const stride = per + 1;
    table = new Float64Array(stride * stride);
    for (let y = 0; y < per; y++) {
      for (let x = 0; x < per; x++) table[y * stride + x] = hashN(x, y, salt) / 4294967296;
      table[y * stride + per] = table[y * stride];
    }
    table.copyWithin(per * stride, 0, stride);
    lattices.set(key, table);
    return table;
  }
  function vnoise(x, y, per, salt) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const u = smooth(x - xi), v = smooth(y - yi);
    const cells = lattice(per, salt), stride = per + 1;
    const px = xi >= 0 && xi < per ? xi : ((xi % per) + per) % per;
    const py = yi >= 0 && yi < per ? yi : ((yi % per) + per) % per;
    const k = py * stride + px;
    const a = cells[k], b = cells[k + 1], c = cells[k + stride], d = cells[k + stride + 1];
    const x0 = a + (b - a) * u, x1 = c + (d - c) * u;
    return x0 + (x1 - x0) * v;
  }
  // fbm over `oct` octaves; u,v are 0..1 texture coords, `base` the first period
  function fbm(u, v, base, oct, salt) {
    let amp = 0.5, per = base, sum = 0, norm = 0;
    for (let o = 0; o < oct; o++) {
      sum += vnoise(u * per, v * per, per, salt + o * 7919) * amp;
      norm += amp;
      amp *= 0.5; per *= 2;
    }
    return sum / (norm || 1);
  }
  // ridged variant — thin bright/dark veins (cracks, wood grain, sand ripples)
  function ridge(u, v, base, oct, salt) {
    return 1 - Math.abs(fbm(u, v, base, oct, salt) * 2 - 1);
  }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // ---- surface authors ----------------------------------------------------
  // Each author fills three parallel fields over an NxN grid:
  //   col   Float32Array(N*N*3)  linear-ish sRGB colour 0..1 (see srgb note)
  //   hgt   Float32Array(N*N)    height 0..1 -> becomes the normal map
  //   rgh   Float32Array(N*N)    roughness 0..1
  // Height is deliberately authored at a HIGHER frequency than colour: the
  // eye reads "material" from specular breakup far more than from albedo.
  const SURFACES = {
    // ---- detail: the world-projected micro normal core/gfx.js stamps on
    //      every merged surface at the tiers with `normals`. It USED to be
    //      the concrete author above (pores at 96 and grit at 200 per tile,
    //      tiled every 0.42 m at 0.55 strength) — which is why, on the
    //      fastest tier, a painted steel boom read as a painted steel boom
    //      and on the high tier the same boom read as sandpaper. A blanket
    //      detail map cannot know what it is on, so it may only carry what
    //      EVERY surface shares: a broad, soft undulation (a panel is never
    //      dead flat) and a faint medium breakup. No pores, no grit.
    detail: {
      def: { roughness: 0.88, metalness: 0.0, normalScale: 0.35, repeat: 1 },
      author: function (u, v, out) {
        const broad = fbm(u, v, 3, 2, 0x0d81);
        const mid = fbm(u, v, 11, 2, 0x0d82);
        const l = 0.5;
        out.r = l; out.g = l; out.b = l;
        out.h = broad * 0.72 + mid * 0.28;
        out.q = 0.88;
      },
    },
    // ---- asphalt: aggregate stones in bitumen ---------------------------
    // (no baked cracks: they were the ridge of a 6-cell noise, i.e. curved
    // grooves repeating every road tile — the "fake curved lines" the owner
    // saw in low sun. world/materials.js asphaltDetail draws the real ones,
    // along the lane joints and as polygonal blocks.)
    asphalt: {
      def: { roughness: 0.92, metalness: 0.02, normalScale: 0.85, repeat: 6 },
      author: function (u, v, out) {
        const grain = fbm(u, v, 48, 3, 0x0a51);     // aggregate speckle
        const blotch = fbm(u, v, 4, 3, 0x0a52);     // patch/repair mottling
        const fine = fbm(u, v, 128, 1, 0x0a53);     // sub-stone grit
        const l = 0.16 + grain * 0.10 + blotch * 0.05 + fine * 0.03;
        out.r = l * 1.00; out.g = l * 1.01; out.b = l * 1.06;   // asphalt reads faintly blue
        out.h = grain * 0.62 + fine * 0.30;
        out.q = 0.97 - grain * 0.13 - blotch * 0.06;
      },
    },
    // ---- concrete: poured, pitted, water-stained -------------------------
    concrete: {
      def: { roughness: 0.90, metalness: 0.02, normalScale: 0.55, repeat: 4 },
      author: function (u, v, out) {
        const stain = fbm(u, v, 3, 4, 0x0b61);
        const pore = fbm(u, v, 96, 2, 0x0b62);
        const grit = fbm(u, v, 200, 1, 0x0b63);
        const l = 0.46 + stain * 0.16 - pore * 0.09 + grit * 0.04;
        out.r = l * 1.02; out.g = l * 1.00; out.b = l * 0.97;
        out.h = pore * 0.55 + grit * 0.25 + stain * 0.20;
        out.q = 0.94 - stain * 0.10 + pore * 0.05;
      },
    },
    // ---- plaster / stucco: troweled render on a facade -------------------
    plaster: {
      def: { roughness: 0.86, metalness: 0.0, normalScale: 0.65, repeat: 3 },
      author: function (u, v, out) {
        const trowel = fbm(u * 1.0, v * 0.42, 10, 3, 0x0c71);   // stretched sweeps
        const tooth = fbm(u, v, 72, 2, 0x0c72);
        const dirt = Math.pow(clamp01(1 - v + fbm(u, v, 5, 3, 0x0c73) * 0.35), 4) * 0.10;
        const l = 0.70 + trowel * 0.14 - tooth * 0.07 - dirt;
        out.r = l * 1.03; out.g = l * 1.00; out.b = l * 0.95;   // warm render
        out.h = trowel * 0.55 + tooth * 0.45;
        out.q = 0.88 - trowel * 0.08 + tooth * 0.08;
      },
    },
    // ---- painted metal: brushed panel, shallow dents, chipped paint ------
    metal: {
      def: { roughness: 0.40, metalness: 0.65, normalScale: 0.35, repeat: 3 },
      author: function (u, v, out) {
        const brush = fbm(u * 6.0, v * 0.25, 24, 2, 0x0d81);    // long streaks
        const dent = fbm(u, v, 7, 3, 0x0d82);
        const chip = Math.pow(clamp01(fbm(u, v, 26, 2, 0x0d83)), 7) * 0.8;
        const l = 0.55 + brush * 0.10 + dent * 0.06 - chip * 0.22;
        out.r = l * 1.00; out.g = l * 1.01; out.b = l * 1.04;
        out.h = brush * 0.35 + dent * 0.55 - chip * 0.35;
        out.q = 0.34 + brush * 0.14 + chip * 0.45;              // chips are matte
      },
    },
    // ---- dirt / gravel: loose ground, small stones -----------------------
    dirt: {
      def: { roughness: 0.96, metalness: 0.0, normalScale: 1.10, repeat: 8 },
      author: function (u, v, out) {
        const stone = Math.pow(fbm(u, v, 40, 2, 0x0e91), 1.6);
        const soil = fbm(u, v, 6, 4, 0x0e92);
        const grit = fbm(u, v, 150, 1, 0x0e93);
        const l = 0.24 + soil * 0.14 + stone * 0.12 + grit * 0.04;
        out.r = l * 1.16; out.g = l * 0.96; out.b = l * 0.72;   // earth brown
        out.h = stone * 0.70 + grit * 0.20 + soil * 0.10;
        out.q = 0.99 - stone * 0.06;
      },
    },
    // ---- grass: clumped blades, not a flat green sheet -------------------
    grass: {
      def: { roughness: 0.95, metalness: 0.0, normalScale: 0.75, repeat: 14 },
      author: function (u, v, out) {
        const clump = fbm(u, v, 9, 3, 0x0fa1);
        const blade = fbm(u * 0.35, v * 3.0, 90, 2, 0x0fa2);    // vertical streaks
        const dry = Math.pow(clamp01(fbm(u, v, 4, 3, 0x0fa3)), 3);
        const l = 0.24 + clump * 0.12 + blade * 0.08;
        out.r = l * (0.62 + dry * 0.62);
        out.g = l * 1.28;
        out.b = l * (0.50 + dry * 0.12);
        out.h = blade * 0.62 + clump * 0.38;
        out.q = 0.96 - clump * 0.05;
      },
    },
    // ---- sand: wind ripples + fine grain ---------------------------------
    sand: {
      def: { roughness: 0.93, metalness: 0.0, normalScale: 0.60, repeat: 10 },
      author: function (u, v, out) {
        const rip = 0.5 + 0.5 * Math.sin((v * 26 + fbm(u, v, 5, 2, 0x10b1) * 9) * Math.PI * 2 / 6);
        const drift = fbm(u, v, 7, 3, 0x10b2);
        const grain = fbm(u, v, 180, 1, 0x10b3);
        const l = 0.62 + rip * 0.07 + drift * 0.09 + grain * 0.03;
        out.r = l * 1.10; out.g = l * 1.01; out.b = l * 0.80;
        out.h = rip * 0.55 + drift * 0.30 + grain * 0.15;
        out.q = 0.95 - grain * 0.06;
      },
    },
    // ---- rock: fractured bedrock / talus — angular blocks split by joints,
    //      lichen-flecked. Used by CBZ.groundSkin on steep ground and on
    //      outcrops, so a cut bank reads as stone, not as green paint on a
    //      slope.
    rock: {
      def: { roughness: 0.92, metalness: 0.0, normalScale: 1.2, repeat: 4 },
      author: function (u, v, out) {
        const block = fbm(u, v, 5, 3, 0x11c1);
        const joint = Math.pow(clamp01(ridge(u, v, 4, 2, 0x11c2)), 10);
        const joint2 = Math.pow(clamp01(ridge(u * 0.6, v * 1.7, 9, 2, 0x11c3)), 14);
        const grain = fbm(u, v, 110, 1, 0x11c4);
        const lichen = Math.pow(clamp01(fbm(u, v, 22, 2, 0x11c5)), 5);
        const l = 0.36 + block * 0.22 + grain * 0.06 - (joint * 0.26 + joint2 * 0.18);
        out.r = l * (1.00 + lichen * 0.20);
        out.g = l * (0.98 + lichen * 0.30);
        out.b = l * (0.95 - lichen * 0.10);
        out.h = block * 0.55 + grain * 0.15 - joint * 0.5 - joint2 * 0.3 + 0.3;
        out.q = 0.93 - block * 0.05;
      },
    },
    // ---- wood: ring grain along one axis, knots --------------------------
    wood: {
      def: { roughness: 0.68, metalness: 0.0, normalScale: 0.60, repeat: 4 },
      author: function (u, v, out) {
        const warp = fbm(u, v, 5, 3, 0x11c1);
        const rings = 0.5 + 0.5 * Math.sin((u * 18 + warp * 5.2) * Math.PI * 2 / 3);
        const fibre = fbm(u * 0.2, v * 4.0, 110, 2, 0x11c2);
        const knot = Math.pow(clamp01(fbm(u, v, 4, 2, 0x11c3)), 9) * 0.7;
        const l = 0.34 + rings * 0.13 + fibre * 0.05 - knot * 0.16;
        out.r = l * 1.28; out.g = l * 0.92; out.b = l * 0.58;
        out.h = rings * 0.55 + fibre * 0.35 - knot * 0.30;
        out.q = 0.62 + rings * 0.12 + knot * 0.20;
      },
    },
    // ---- glass grime: streaks + dust in the corners ----------------------
    // Mostly a ROUGHNESS map: clean glass mirrors, dirty glass scatters. The
    // colour field stays near-white so it can multiply a tinted glass mat.
    glass: {
      def: { roughness: 0.10, metalness: 0.10, normalScale: 0.18, repeat: 2 },
      author: function (u, v, out) {
        const run = fbm(u * 4.0, v * 0.30, 30, 3, 0x12d1);      // rain runs
        const dust = fbm(u, v, 8, 3, 0x12d2);
        const edge = Math.pow(clamp01(1 - Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v)) * 5), 3);
        const soil = clamp01(run * 0.5 + dust * 0.35 + edge * 0.5);
        const l = 0.94 - soil * 0.12;
        out.r = l; out.g = l * 1.005; out.b = l * 1.02;
        out.h = run * 0.6 + dust * 0.4;
        out.q = 0.05 + soil * 0.55;
      },
    },
  };

  CBZ.surfaceNames = Object.keys(SURFACES);
  CBZ.surfaceDefaults = function (name) {
    const s = SURFACES[name];
    return s ? { roughness: s.def.roughness, metalness: s.def.metalness, normalScale: s.def.normalScale, repeat: s.def.repeat } : null;
  };

  // ---- baking -------------------------------------------------------------
  // One bake per (name, resolution): the three canvases are produced together
  // because they share the same noise evaluation (evaluating the fields twice
  // would double the only expensive part of this file).
  const bakeCache = new Map();   // "name|res" -> { color, normal, rough } canvases
  const texCache = new Map();    // "name|res|repeat" -> { map, normalMap, roughnessMap }

  function bake(name, N, ground) {
    const key = name + "|" + N;
    let got = bakeCache.get(key);
    if (got && got.color.width > 1 && (ground || (got.normal?.width > 1 && got.rough?.width > 1))) return got;
    const s = SURFACES[name];
    if (!s) return null;

    // The land shader samples only colour. Keep just its three albedos on
    // disk, at most 3 MiB total at 512². Never interrupt a shipped terrain
    // download to ask for one. A later material asking for all PBR channels
    // can still bake the full set, reusing the already live colour texture.
    const cCol = document.createElement("canvas"); cCol.width = cCol.height = N;
    const gCol = cCol.getContext("2d");
    const dCol = gCol.createImageData(N, N);
    let sig;
    const disk = "ground-albedo-" + name;
    if (ground && N >= 256 && N <= 512 && !CBZ.isMobileDevice && CBZ.game?.mode === "city" &&
        CBZ.bakeGet && CBZ.bakePut && CBZ.bakeSig && !/^(manifest|fetch|decode)$/.test(CBZ.bakeStats?.ship?.state)) {
      sig = CBZ.bakeSig("albedo-v1|" + key + "|" + hashN(3, 41, 211));
      const hit = CBZ.bakeGet(disk, sig);
      if (hit && hit.bytes instanceof Uint8Array && hit.bytes.length === dCol.data.length) {
        dCol.data.set(hit.bytes);
        gCol.putImageData(dCol, 0, 0);
        cCol._cbzMean = meanOfBytes(dCol.data);
        bakeCache.set(key, got = { color: cCol });
        return got;
      }
    }
    const hgt = ground ? null : new Float32Array(N * N);
    const rgh = ground ? null : new Float32Array(N * N);
    const out = { r: 0, g: 0, b: 0, h: 0, q: 0.9 };
    for (let y = 0; y < N; y++) {
      const v = y / N;
      for (let x = 0; x < N; x++) {
        const u = x / N;
        out.r = out.g = out.b = 0.5; out.h = 0.5; out.q = 0.9;
        s.author(u, v, out);
        const i = y * N + x;
        // Preserve Float32 rounding without an intermediate RGB array.
        dCol.data[i * 4] = (Math.fround(clamp01(out.r)) * 255) | 0;
        dCol.data[i * 4 + 1] = (Math.fround(clamp01(out.g)) * 255) | 0;
        dCol.data[i * 4 + 2] = (Math.fround(clamp01(out.b)) * 255) | 0;
        dCol.data[i * 4 + 3] = 255;
        if (!ground) { hgt[i] = clamp01(out.h); rgh[i] = clamp01(out.q); }
      }
    }

    lattices.clear();
    gCol.putImageData(dCol, 0, 0);
    // the map's mean colour from the bytes we just wrote (surfaceMapMean used
    // to read them back off the canvas: a GPU readback per map, 1.6 s+ of
    // govcomplex's build headless and slow on a phone). Same bytes, same stride.
    cCol._cbzMean = meanOfBytes(dCol.data);
    if (ground) {
      if (sig) CBZ.bakePut(disk, sig, { bytes: new Uint8Array(dCol.data.buffer) });
      bakeCache.set(key, got = { color: cCol });
      return got;
    }

    // normal canvas — central differences on the height field, wrapped so the
    // normal map tiles as seamlessly as the height that produced it.
    const cNrm = document.createElement("canvas"); cNrm.width = cNrm.height = N;
    const gNrm = cNrm.getContext("2d");
    const dNrm = gNrm.createImageData(N, N);
    const STR = N * 0.028;    // slope gain: keeps apparent bumpiness res-independent
    for (let y = 0; y < N; y++) {
      const ym = (y - 1 + N) % N, yp = (y + 1) % N;
      for (let x = 0; x < N; x++) {
        const xm = (x - 1 + N) % N, xp = (x + 1) % N;
        const dx = (hgt[y * N + xp] - hgt[y * N + xm]) * STR;
        const dz = (hgt[yp * N + x] - hgt[ym * N + x]) * STR;
        // tangent-space normal of the height field
        let nx = -dx, ny = -dz, nz = 1;
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx *= inv; ny *= inv; nz *= inv;
        const i = y * N + x;
        dNrm.data[i * 4] = ((nx * 0.5 + 0.5) * 255) | 0;
        dNrm.data[i * 4 + 1] = ((ny * 0.5 + 0.5) * 255) | 0;
        dNrm.data[i * 4 + 2] = ((nz * 0.5 + 0.5) * 255) | 0;
        dNrm.data[i * 4 + 3] = 255;
      }
    }
    gNrm.putImageData(dNrm, 0, 0);

    // roughness canvas (three.js samples the GREEN channel; we fill all three
    // so the same canvas can double as a metalness/AO source if ever needed)
    const cRgh = document.createElement("canvas"); cRgh.width = cRgh.height = N;
    const gRgh = cRgh.getContext("2d");
    const dRgh = gRgh.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const q = (rgh[i] * 255) | 0;
      dRgh.data[i * 4] = q; dRgh.data[i * 4 + 1] = q; dRgh.data[i * 4 + 2] = q; dRgh.data[i * 4 + 3] = 255;
    }
    gRgh.putImageData(dRgh, 0, 0);

    got = { color: cCol, normal: cNrm, rough: cRgh };
    bakeCache.set(key, got);
    return got;
  }

  function defaultQ() {
    return CBZ.deviceClass === "phone" ? 0 : (CBZ.deviceClass === "tablet" ? 1 : 2);
  }

  function anisoCap() {
    const tierAniso = CBZ.gfxTier && CBZ.gfxTier.aniso;
    const cap = tierAniso != null ? +tierAniso : (+CBZ.CONFIG.GFX_SURFACE_ANISO || 0);
    if (cap <= 1) return 1;
    try {
      const max = CBZ.renderer && CBZ.renderer.capabilities && CBZ.renderer.capabilities.getMaxAnisotropy
        ? CBZ.renderer.capabilities.getMaxAnisotropy() : 1;
      return Math.max(1, Math.min(cap, max));
    } catch (e) { return 1; }
  }

  function applyTexAniso(t, a) {
    if (!t || t.anisotropy === a) return;
    t.anisotropy = a;
    if (!t._cbzFreed && t.image && t.image.width > 1) { t.needsUpdate = true; return; }
    try {
      const r = CBZ.renderer, p = r && r.properties && r.properties.get(t);
      if (!p || !p.__webglTexture) return;
      const gl = r.getContext(), ext = gl && gl.getExtension("EXT_texture_filter_anisotropic");
      if (!ext) return;
      const prev = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, a);
      gl.bindTexture(gl.TEXTURE_2D, prev);
      p.__currentAnisotropy = a;
    } catch (e) {}
  }

  function refreshSurfaceAniso() {
    const a = anisoCap();
    texCache.forEach(function (got) {
      if (!got) return;
      applyTexAniso(got.map, a);
      applyTexAniso(got.normalMap, a);
      applyTexAniso(got.roughnessMap, a);
    });
  }
  if (CBZ.onQualityChange) CBZ.onQualityChange(refreshSurfaceAniso);
  else (CBZ._pendingQualityListeners = CBZ._pendingQualityListeners || []).push(refreshSurfaceAniso);

  function mkTex(canvas, repeat, srgb) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = anisoCap();
    // Colour maps are authored as sRGB bytes; normal/roughness are DATA and must stay linear.
    if (srgb && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  // Live texture resolution: 512 on desktop Tiers 3-4 for crisp close-up
  // micro-detail, 128 on phone Tiers 0-1 (and weak tiers) to save VRAM/fill.
  function resFor() {
    const base = Math.max(64, +CBZ.CONFIG.GFX_SURFACE_RES || 256);
    const q = CBZ.qualityLevel != null ? CBZ.qualityLevel : defaultQ();
    if (!CBZ.isMobileDevice && q >= 3) return Math.min(1024, Math.max(512, base));
    if (CBZ.deviceClass === "phone" && q <= 1) return Math.min(128, Math.max(64, base >> 1));
    return q <= 1 ? Math.max(64, base >> 1) : base;
  }

  // Textures are OFF entirely on tier 0 (the emergency tier already kills the
  // shadow pass; it must stay at least as cheap as it is today) and whenever
  // the feature flag is down.
  function texturesOn() {
    if (!CBZ.CONFIG.GFX_SURFACE_TEX) return false;
    return (CBZ.qualityLevel != null ? CBZ.qualityLevel : defaultQ()) >= 1;
  }
  CBZ.surfaceTexOn = texturesOn;

  /* CBZ.surfaceMaps(name, opts)
     -> { map, normalMap, roughnessMap, defaults } or null when disabled.
     Cached: calling this a thousand times with the same (name, repeat) hands
     back the SAME three THREE.Texture instances, so a thousand materials cost
     one upload — and, more importantly, materials that share textures stay
     eligible to share a material instance. */
  function surfaceMaps(name, opts, ground) {
    opts = opts || {};
    const s = SURFACES[name];
    if (!s) return null;
    if (opts.force !== true && !texturesOn()) return null;
    const N = opts.res ? Math.max(64, opts.res | 0) : resFor();
    const repeat = opts.repeat != null ? +opts.repeat : s.def.repeat;
    const key = name + "|" + N + "|" + repeat;
    let got = texCache.get(key);
    if (got && (ground || got.normalMap)) return got;
    const canvases = bake(name, N, ground);
    if (!canvases) return null;
    got = {
      map: got ? got.map : mkTex(canvases.color, repeat, opts.srgb !== false),
      normalMap: ground ? null : mkTex(canvases.normal, repeat, false),
      roughnessMap: ground ? null : mkTex(canvases.rough, repeat, false),
      defaults: s.def,
    };
    texCache.set(key, got);
    return got;
  }
  CBZ.surfaceMaps = function (name, opts) { return surfaceMaps(name, opts); };

  /* CBZ.surfaceApply(material, name, opts)
     Attach the library to a MeshStandardMaterial (or anything that accepts the
     same fields). Silently no-ops on tier 0 / flag off / unknown name, so a
     caller can wire it unconditionally.
       opts.repeat        world tiling density (defaults per surface)
       opts.color         false → leave material.color/map alone (normal +
                          roughness only). Use this when the caller owns the
                          albedo (e.g. hash-tinted building facades).
       opts.normalScale   override the surface's default bump strength
       opts.roughness /
       opts.metalness     override the surface's PBR defaults              */
  function surfaceApply(material, name, opts) {
    opts = opts || {};
    if (!material) return material;
    const maps = surfaceMaps(name, opts);
    if (!maps) return material;
    const d = maps.defaults;
    if (opts.color !== false && "map" in material) material.map = maps.map;
    if ("normalMap" in material) {
      material.normalMap = maps.normalMap;
      const ns = opts.normalScale != null ? +opts.normalScale : d.normalScale;
      if (material.normalScale && material.normalScale.set) material.normalScale.set(ns, ns);
    }
    if ("roughnessMap" in material) material.roughnessMap = maps.roughnessMap;
    if ("roughness" in material) material.roughness = opts.roughness != null ? +opts.roughness : d.roughness;
    if ("metalness" in material) material.metalness = opts.metalness != null ? +opts.metalness : d.metalness;
    material.needsUpdate = true;
    return material;
  }
  CBZ.surfaceApply = surfaceApply;

  /* CBZ.surfaceStandard(name, opts) — convenience: a brand-new
     MeshStandardMaterial already dressed in a surface. opts.color sets the
     base tint (the surface albedo multiplies it). */
  CBZ.surfaceStandard = function (name, opts) {
    opts = opts || {};
    const m = new THREE.MeshStandardMaterial({
      color: opts.tint != null ? opts.tint : 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
      envMap: CBZ.ENV || null,
    });
    return surfaceApply(m, name, opts);
  };

  /* CBZ.surfaceMapMean(tex) — the mean LINEAR colour of a colour map (sRGB
     bytes decoded). A consumer that multiplies a vertex-authored albedo by a
     map divides by this, so the map adds grain without moving the colour the
     vertex authored. Headless / tainted canvas -> [1,1,1]. */
  const _meanCache = new Map();
  function meanOfBytes(d) {
    const s2l = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 7) { r += s2l(d[i]); g += s2l(d[i + 1]); b += s2l(d[i + 2]); n++; }
    return n ? [r / n, g / n, b / n] : [1, 1, 1];
  }
  function surfaceMapMean(tex) {
    if (!tex) return [1, 1, 1];
    if (_meanCache.has(tex)) return _meanCache.get(tex);
    let out = [1, 1, 1];
    if (tex.image && tex.image._cbzMean) { _meanCache.set(tex, tex.image._cbzMean); return tex.image._cbzMean; }
    try {
      const img = tex.image, N = img.width;
      const d = img.getContext("2d").getImageData(0, 0, N, img.height).data;
      const s2l = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4 * 7) { r += s2l(d[i]); g += s2l(d[i + 1]); b += s2l(d[i + 2]); n++; }
      if (n) out = [r / n, g / n, b / n];
    } catch (e) { /* headless: leave the map un-normalised */ }
    _meanCache.set(tex, out);
    return out;
  }
  CBZ.surfaceMapMean = surfaceMapMean;

  /* ==================================================================
     CBZ.groundSkin(opts) — THE ONE GROUND MATERIAL (city + disaster island).

     WHAT IT REPLACES. The Gang Life backcountry (city/continent.js's plate,
     ~17 m between vertices) was a Lambert with vertex colours and nothing
     else: from the road it read as a smooth green blanket with Gouraud
     blotches, no grass, no soil, no stone, and every slope the same paint as
     the flat. The disaster island had solved half of it privately (a grass
     map normalised to mean 1 + a second rotated read against the tile
     checkerboard). This is that fix, grown up and shared:

       - the VERTEX COLOUR stays the author's macro albedo (land cover,
         biome blends, shore sand, strata outcrops: nobody's colour logic
         changes), and the pixel shader MULTIPLIES in world-space detail from
         this file's maps, each normalised to mean 1;
       - WHICH detail is chosen per pixel from what the ground is:
           grass  where the vertex colour is green (g/r),
           sand   where it is not green and sits near sea level,
           dirt   everywhere else that is not green (fields, tracks, scrub),
           rock   where the interpolated surface is STEEP, and there the
                  albedo is also pulled toward a desaturated stone of the
                  same brightness, so a cut bank or a hill crest is stone,
                  not green paint on a slope;
       - no tile can be counted: every layer reads its map twice (the second
         read rotated 37 deg at 3.2x the size) and mixes the two by a 9 m
         noise;
       - grass wears THE TURF (groundTurf, below: hue, bare soil and value
         at every scale from 150 m to 6 cm, each term faded to its own mean
         as it recedes) and THE GRASS GRAIN (its blades, on every tier),
         soil and sand a 23 m / 61 m value mottle;
       - where it meets a road (the road field, below): a gravel shoulder,
         a dry mown verge with wheel-worn soil, then the field;
       - the map detail fades out by `far` (mip averages are ~1 anyway; the
         fade keeps grazing angles from shimmering), the turf does not.

     Lambert on purpose: lighting stays per vertex (the cost the plate always
     had), only the albedo is per pixel: a handful of texture reads and
     noise taps, no new draw, no new geometry. Tier 0 / textures off: no
     maps, everything else (turf, verges, stone, decode) still runs.
       opts.extra.vertexColors = false + extra.color: a pad with no vertex
                      colours (an estate lawn) wears the same skin.

       opts.tile      { dirt, sand, rock } metres per repeat (the grass is
                      THE GRASS GRAIN at its own 1.6 m; a `grass` entry is ignored)
       opts.rockSlope [s0, s1] of 1-n.y where rock starts / is full
       opts.sandY     [y0, y1] world heights over which sand gives way
       opts.far       metres by which the per-pixel detail has faded
       opts.chroma    how much of the maps' own colour survives (0.35)
       opts.mottle    strength of the turf and the soil mottle (1)
       opts.wear      bare-soil patches in the grass (1; a kept lawn ~0.15)
       opts.extra     extra MeshLambertMaterial params (polygonOffset, side)
       opts.srgb      the vertex colours are sRGB DISPLAY colours (THREE.Color
                      hexes, which r128 hands over unconverted): decode them
                      to linear reflectance and ease them 20% toward grey (the
                      grade re-saturates). Without it a 0x4f7445 meadow
                      reflected 45% green and the whole backcountry rendered
                      as one pale mint (214,230,201) from the air. Applied on
                      every tier, maps or not.
       opts.cityMap   paint the far metro cities' ground (streets, blocks,
                      lawns, lots, fields, lamps at night) from the land-use
                      atlas city/metro.js rasterises (CBZ.farCityMap) — the
                      continent plate under the distant skyline
     ================================================================== */
  const GND_GLSL = [
    "float gndH( vec2 p ) { p = fract( p * vec2( 443.897, 441.423 ) ); p += dot( p, p.yx + 19.19 ); return fract( ( p.x + p.y ) * p.x ); }",
    "float gndVn( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );",
    "  return mix( mix( gndH( i ), gndH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( gndH( i + vec2( 0.0, 1.0 ) ), gndH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }",
    // two reads of one tiling map on desktop Tiers 2+, single tap on mobile /
    // Tiers 0-1 to halve ground texture bandwidth.
    "vec3 gndTap( sampler2D m, vec2 uv, float w ) {",
    "#ifdef GND_SINGLE_TAP",
    "  return texture2D( m, uv ).rgb;",
    "#else",
    "  vec3 a = texture2D( m, uv ).rgb;",
    "  vec3 b = texture2D( m, mat2( 0.8, -0.6, 0.6, 0.8 ) * uv * 0.3125 + vec2( 0.37, 0.11 ) ).rgb;",
    "  return mix( a, b, 0.25 + 0.5 * w );",
    "#endif",
    "}",
  ].join("\n");
  /* THE FAR CITY MAP. One RGBA atlas holding every metro's ground as seen
     from kilometres off (RGB = sqrt of linear albedo, A = 0 none / 0.5 ground
     / 1 lamp-lit street), and per city a world rect + its atlas rect.
     city/metro.js fills it (after load, in sliced jobs); until then the count
     is 0 and the plate draws its own country. */
  const CITY_MAX = 8;
  const _cityU = {
    uGndCity: { value: null },
    uGndCityN: { value: 0 },
    uGndCityR: { value: [] },
    uGndCityA: { value: [] },
    uGndNight: { value: 0 },
  };
  for (let i = 0; i < CITY_MAX; i++) { _cityU.uGndCityR.value.push(new THREE.Vector4(0, 0, 1, 1)); _cityU.uGndCityA.value.push(new THREE.Vector4(0, 0, 0, 0)); }
  let _cityHooked = false;
  CBZ.farCityMap = { uniforms: _cityU, max: CITY_MAX };
  const SRGB_GLSL =
    "vec3 gndLin( vec3 c ) { c = max( c, vec3( 0.0 ) ); c = c * ( c * ( c * 0.305306011 + 0.682171111 ) + 0.012522878 );\n" +
    "  return mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 0.8 ); }\n";
  /* CBZ.groundLinear(x) — the SAME decode for ground that does not wear the
     skin: pads, lawns, fields, airfields, estates. r128 hands a THREE.Color
     hex and a CanvasTexture's bytes to the lights unconverted, so an authored
     sRGB display colour arrives as linear reflectance: a 0x5d7c46 infield
     reflected 49% green and every pad rendered pale mint from the air, a
     wheat field pastel yellow, a 0x2c2f33 runway 18% (light grey).
       Color / hex -> a NEW THREE.Color of linear albedo: gndLin exactly (the
                      sRGB curve, eased 20% toward grey because the grade
                      re-saturates), so a pad and the plate it sits on
                      agree to the digit.
       Texture     -> the texture, marked sRGB, so the GPU decodes the canvas
                      (the painted layout keeps its per-texel colours).  */
  CBZ.groundLinear = function (x, out) {       // out: decode INTO this Color (no allocation)
    if (x && x.isTexture) {
      if (THREE.SRGBColorSpace && x.colorSpace !== THREE.SRGBColorSpace) { x.colorSpace = THREE.SRGBColorSpace; x.needsUpdate = true; }
      return x;
    }
    const c = out ? (x && x.isColor ? out.copy(x) : out.set(x)) : (x && x.isColor ? x.clone() : new THREE.Color(x));
    const f = function (v) { v = Math.max(0, v); return v * (v * (v * 0.305306011 + 0.682171111) + 0.012522878); };
    const r = f(c.r), g = f(c.g), b = f(c.b), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return c.setRGB(l + (r - l) * 0.8, l + (g - l) * 0.8, l + (b - l) * 0.8);
  };
  // find the city under this pixel in the loop, sample ONCE outside it (a
  // texture read inside divergent flow has undefined mip derivatives)
  const CITY_GLSL = [
    "vec4 gndCity( vec2 xz ) {",
    "  vec2 uv = vec2( 0.0 ); float hit = 0.0;",
    "  for ( int i = 0; i < " + CITY_MAX + "; i++ ) {",
    "    if ( float( i ) >= uGndCityN ) break;",
    "    vec4 r = uGndCityR[ i ];",
    "    vec2 t = ( xz - r.xy ) * r.zw;",
    "    if ( hit < 0.5 && t.x > 0.0 && t.y > 0.0 && t.x < 1.0 && t.y < 1.0 ) { vec4 a = uGndCityA[ i ]; uv = a.xy + t * a.zw; hit = 1.0; }",
    "  }",
    "  return texture2D( uGndCity, uv ) * hit;",
    "}",
  ].join("\n");
  function cityHook() {
    if (_cityHooked || !CBZ.onAlways) return;
    _cityHooked = true;
    CBZ.onAlways(95, function () { _cityU.uGndNight.value = Math.max(0, Math.min(1, +CBZ.litAmount || 0)); });
  }
  /* ==================================================================
     THE TURF — one grass look for every ground system, every tier.

     WHY. On the owner's iPad (tablet, quality tier 1) the fields round
     the city measured luminance CV 0.07-0.12 and a 2-px local contrast of
     0.5-2.7 levels out of 255 past 20 m: "plain green". The ground skin's
     variation was a 3.2 m grass texture (128 px on tiers 0-1, mip-averaged
     to its mean a few metres out) plus a +-14 % brightness mottle; the
     metro lawns had their own +-15 % mottle; the estate lawns a tiled
     texture; tier 0 got bare vertex colour. Nothing between 1 m and 20 m
     varied, and nothing at all varied in hue.

     WHAT. groundTurf(xz, dist, wear) is pure shader math (no texture, so it is
     the same on every tier and every device) and returns a multiplier for
     the lawn's own colour, MEAN (1,1,1) over the plane:
       - hue, never faded: sun-dried straw over a 61/150 m field, a deeper
         irrigated green in the low half of a 23 m field;
       - bare soil: 6-14 m worn patches with frayed edges, scaled by
         `wear` (1 a yard or a field, ~0.15 a head of state's lawn, which
         is also watered: less of it dries to straw; the soil and dry
         terms are divided by their own means, so any wear keeps mean 1);
       - value: clumps at 23, 61 and 8 m, tufts at 1.8 and 0.6 m, blades
         and thatch at 16 and 6 cm;
     and every term finer than a few pixels at its distance is replaced by
     ITS OWN MEAN as it recedes (not by grey, not by nothing), so the far
     field is the near field averaged: one world at every distance. The
     constants below (TURF_SOIL_MEAN, TURF_NORM) are measured by
     tools/ground-turf-check.mjs, which keeps a JS twin of this function and
     fails if they drift.

     The hash wraps its lattice at 289 cells, so world coordinates of
     several km never reach the float precision a mobile GPU runs out of.
     ================================================================== */
  const TURF_SOIL_MEAN = 0.0723, TURF_DRY_MEAN = 0.1759;
  const TURF_NORM = [1.0388, 1.0098, 1.0353];
  const TURF_GLSL = [
    "float tfH( vec2 p ) { p = mod( p, 289.0 ); vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }",
    "float tfN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );",
    "  return mix( mix( tfH( i ), tfH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( tfH( i + vec2( 0.0, 1.0 ) ), tfH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }",
    "vec3 groundTurf( vec2 xz, float d, float wear ) {",
    "  float m150 = tfN( xz * 0.0067 + vec2( 1.3, 7.1 ) );",
    "  float m61 = tfN( xz * 0.0164 + vec2( 3.1, 0.4 ) );",
    "  float m23 = tfN( xz * 0.0435 + vec2( 12.4, 2.6 ) );",
    "  float fM = 1.0 - smoothstep( 300.0, 900.0, d );",
    "  float fF = 1.0 - smoothstep( 40.0, 140.0, d );",
    "  float fG = 1.0 - smoothstep( 6.0, 30.0, d );",
    "  float dry = smoothstep( 0.50, 0.82, 0.6 * m61 + 0.4 * m150 );",
    "  float lush = ( 1.0 - smoothstep( 0.2, 0.52, m23 ) ) * ( 1.0 - dry );",
    // a kept lawn (low wear) is watered: less of it dries to straw; the
    // dry term is divided by its own mean so any wear keeps mean 1
    "  float dA = 0.8 * ( 0.3 + 0.7 * wear );",
    "  vec3 k = mix( vec3( 1.0 ), vec3( 1.30, 1.04, 0.60 ), dry * dA ) / mix( vec3( 1.0 ), vec3( 1.30, 1.04, 0.60 ), " + TURF_DRY_MEAN.toFixed(4) + " * dA )",
    "    * mix( vec3( 1.0 ), vec3( 0.80, 0.97, 0.86 ), lush * 0.85 );",
    "  float soil = " + TURF_SOIL_MEAN.toFixed(4) + ";",
    "  float n8 = 0.5;",
    "  if ( fM > 0.0 ) {",
    "    float n11 = tfN( xz * 0.09 + vec2( 7.7, 1.9 ) ), n4 = tfN( xz * 0.26 + vec2( 2.2, 5.5 ) );",
    "    soil = mix( soil, smoothstep( 0.68, 0.80, 0.68 * n11 + 0.32 * n4 ), fM );",
    "    n8 = mix( 0.5, tfN( xz * 0.125 + vec2( 5.7, 3.3 ) ), fM );",
    "  }",
    "  k *= mix( vec3( 1.0 ), vec3( 1.25, 0.76, 1.42 ), soil * 0.85 * wear ) / mix( vec3( 1.0 ), vec3( 1.25, 0.76, 1.42 ), " + (0.85 * TURF_SOIL_MEAN).toFixed(5) + " * wear );",
    "  float v = 1.0 + 0.36 * ( m23 - 0.5 ) + 0.26 * ( m61 - 0.5 ) + 0.32 * ( n8 - 0.5 );",
    "  if ( fF > 0.0 ) v += fF * ( 0.26 * ( tfN( xz * 0.55 + vec2( 9.2, 4.4 ) ) - 0.5 ) + 0.18 * ( tfN( xz * 1.7 + vec2( 1.1, 8.8 ) ) - 0.5 ) );",
    "  if ( fG > 0.0 ) v += fG * ( 0.22 * ( tfN( xz * 6.3 ) - 0.5 ) + 0.14 * ( tfN( xz * 17.0 + 3.3 ) - 0.5 ) );",
    "  return k * v * vec3( " + TURF_NORM.map(function (v) { return v.toFixed(4); }).join(", ") + " );",
    "}",
  ].join("\n");
  CBZ.GROUND_TURF_GLSL = TURF_GLSL;
  CBZ.groundTurfConst = { soilMean: TURF_SOIL_MEAN, dryMean: TURF_DRY_MEAN, norm: TURF_NORM.slice() };

  /* ==================================================================
     THE GRASS GRAIN — the blades, painted.

     WHY. Every lawn, park, verge, meadow and pasture once grew loose 3D
     blades out of it (world/grassfield.js, the dune tufts, the pasture
     tufts, the kerb weeds). The owner hated them ("I don't think we need
     any of those blades of grass. They're terrible. They're very low
     quality") and they are gone, so the ground's own paint has to read as
     grass from where you stand. The turf above carries hue and value from
     150 m down to 6 cm, but as value noise: up close a metro lawn was green
     velvet, and a downtown lawn went flat a few metres out.

     WHAT. One tileable 512 px map of a sward seen from a person's height
     (a 1.6 m tile, 3 mm a texel): blades in tufts over dark thatch, each
     tuft fanning one way, the tufts thinning and thickening over a 40 cm
     and an 18 cm clump field, so the lawn keeps a grain at 5-30 m where a
     single blade is smaller than a pixel, and mip-maps to its own mean
     beyond. Channels (linear multipliers, never colours):
       R  brightness, mean exactly 0.5 (0.5 = x1.0 in grassGrain below)
       G  height (blade tips high, thatch low): a bump or a cavity term
       B  hue, mean 0.5 (low: blue-green, high: yellow-green)
     Baked once (core/bakecache.js; ~0.1-0.3 s), one texture for every
     ground that grows grass: the ground skin (the country, the farm, the
     annex, the estates), the metro lawns and the lot ground of the
     downtown and the towns (city/cityground.js packs the same blades into
     its own detail map).
     ================================================================== */
  // a periodic fbm, rasterised on the coarsest grid that carries it and
  // bilinearly upsampled (a 4-period field has nothing at 1 px), on its own
  // small hash: the bake must cost a phone well under a second
  function ggHash(x, y, s) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function ggField(N, base, oct, salt) {
    const top = base << (oct - 1);
    let M = 8;
    while (M < top * 4 && M < N) M <<= 1;
    const c = new Float32Array(M * M);
    let norm = 0;
    for (let o = 0, amp = 0.5; o < oct; o++, amp *= 0.5) norm += amp;
    for (let o = 0, per = base, amp = 0.5; o < oct; o++, per *= 2, amp *= 0.5) {
      const lat = new Float32Array(per * per);
      for (let y = 0; y < per; y++) for (let x = 0; x < per; x++) lat[y * per + x] = ggHash(x, y, salt + o * 7919);
      for (let y = 0; y < M; y++) {
        const fy = y / M * per, yi = fy | 0, ty = smooth(fy - yi), r0 = (yi % per) * per, r1 = ((yi + 1) % per) * per;
        for (let x = 0; x < M; x++) {
          const fx = x / M * per, xi = fx | 0, tx = smooth(fx - xi), x0 = xi % per, x1 = (xi + 1) % per;
          const a = lat[r0 + x0], b = lat[r0 + x1], p = a + (b - a) * tx;
          c[y * M + x] += (p + (lat[r1 + x0] + (lat[r1 + x1] - lat[r1 + x0]) * tx - p) * ty) * amp / norm;
        }
      }
    }
    if (M === N) return c;
    const out = new Float32Array(N * N), k = M / N;
    for (let y = 0; y < N; y++) {
      const fy = y * k, y0 = fy | 0, ty = fy - y0, r0 = y0 * M, r1 = ((y0 + 1) % M) * M;
      for (let x = 0; x < N; x++) {
        const fx = x * k, x0 = fx | 0, tx = fx - x0, x1 = (x0 + 1) % M;
        const p = c[r0 + x0] + (c[r0 + x1] - c[r0 + x0]) * tx, q = c[r1 + x0] + (c[r1 + x1] - c[r1 + x0]) * tx;
        out[y * N + x] = p + (q - p) * ty;
      }
    }
    return out;
  }
  function grassGrainFields(N) {
    const TILE = 1.6, pxm = N / TILE;
    let rs = 0x6a55;
    const rnd = function () { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
    // where the sward is thick and where it thins (~40 and ~18 cm), each
    // clump's own green, and the thatch between the blades
    const C4 = ggField(N, 4, 2, 0x1c1), C9 = ggField(N, 9, 2, 0x1c2), T = ggField(N, 3, 2, 0x1c3), TH = ggField(N, 40, 2, 0x1c4);
    const L = new Float32Array(N * N), H = new Float32Array(N * N), P = new Float32Array(N * N), C = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) {
      C[i] = 0.62 * C4[i] + 0.38 * C9[i];
      const th = TH[i];
      L[i] = 0.07 + 0.08 * th; H[i] = 0.04 + 0.10 * th; P[i] = 0.42 + 0.2 * th;
    }
    const W = N - 1;          // (N is a power of two: & W wraps)
    // a blade: a stroke tapering from root to tip, brighter and higher toward
    // the tip, laid over whatever under it is lower
    function blade(x0, y0, ang, len, wid, tone, hue, vig) {
      const ca = Math.cos(ang), sa = Math.sin(ang), nx = -sa, ny = ca;
      for (let s = 0; s <= len; s += 0.6) {
        const t = s / len, w = Math.max(0.5, wid * (1 - 0.75 * t));
        const cx = x0 + ca * s, cy = y0 + sa * s, h = (0.35 + 0.65 * t) * vig, l = tone * (0.62 + 0.55 * t);
        for (let k = -w; k <= w; k += 0.6) {
          const i = ((Math.floor(cy + ny * k) & W) * N) + (Math.floor(cx + nx * k) & W);
          if (h > H[i]) { H[i] = h; L[i] = l * (1 - 0.18 * Math.abs(k) / (w + 0.5)); P[i] = hue; }
        }
      }
    }
    const step = 0.026 * pxm, n = Math.round((N / step) * (N / step));        // a tuft every ~2.6 cm
    for (let q = 0; q < n; q++) {
      const x = rnd() * N, y = rnd() * N, i = (Math.floor(y) & W) * N + (Math.floor(x) & W), c = C[i];
      if (rnd() > 0.45 + 0.9 * c) continue;                                    // thin ground grows fewer tufts
      const nb = 5 + Math.floor(rnd() * 7 + c * 6);
      const tone = 0.50 + 0.30 * c + (rnd() - 0.5) * 0.16;
      const hue = Math.max(0, Math.min(1, 0.5 + (T[i] - 0.5) * 0.9 + (rnd() - 0.5) * 0.3));
      const lean = rnd() * 6.2832;
      for (let b = 0; b < nb; b++) {
        const a = lean + (rnd() - 0.5) * 2.6;                                 // a tuft fans out, most of it one way
        const len = (0.018 + 0.045 * rnd() * (0.6 + 0.6 * c)) * pxm, wid = (0.0014 + 0.0014 * rnd()) * pxm;
        blade(x + (rnd() - 0.5) * 3, y + (rnd() - 0.5) * 3, a, len, wid, tone * (0.85 + 0.3 * rnd()),
          Math.max(0, Math.min(1, hue + (rnd() - 0.5) * 0.2)), 0.6 + 0.4 * rnd());
      }
    }
    // brightness to mean 0.5, hue to mean 0.5
    let sL = 0, sP = 0;
    for (let i = 0; i < N * N; i++) { sL += L[i]; sP += P[i]; }
    const kL = 0.5 / (sL / (N * N)), dP = 0.5 - sP / (N * N);
    for (let i = 0; i < N * N; i++) { L[i] = Math.min(1, L[i] * kL); P[i] = Math.max(0, Math.min(1, P[i] + dP)); }
    return { L: L, H: H, P: P };
  }
  /* THE SAME SWARD FROM THE SIDE, in the byte that was left over: strips of blades standing 64 texels (80 mm) tall, one over the other,
     each as long as the picture is wide. world/ground_relief.js grBlades stands them in the ground. 0 is air; above it, how light the
     blade is (its edge runs down to nothing, which draws its dark rim and lets the mips thin it out). */
  function grassSide(N) {
    const A = new Float32Array(N * N), R = 64;
    let rs = 0x51de;
    const rnd = function () { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
    function stem(row, x0, tall, lean, curl, wid, tone, ear) {
      const n = Math.ceil(tall * 1.6 + Math.abs(lean) * 1.6);
      for (let i = 0; i <= n; i++) {
        const t = i / n, y = tall * t * (1 - curl * t * t), x = x0 + lean * t * t;
        let w = wid * (1 - 0.82 * t * t) * (0.75 + 0.5 * Math.min(1, t * 4));
        if (ear && t > 0.72) w = 0.5 + 1.3 * Math.sin((t - 0.72) / 0.28 * 3.1416);
        const yi = Math.floor(y); if (yi < 0 || yi > R - 2) continue;                  // (the strip's top row stays air)
        for (let q = Math.floor(x - w - 1); q <= Math.ceil(x + w + 1); q++) {
          const c = Math.max(0, Math.min(1, w + 0.5 - Math.abs(q - x))); if (c <= 0) continue;
          const k = (row * R + yi) * N + (q & (N - 1)), l = tone * (1 - 0.22 * Math.max(0, (q - x) / (w + 0.5)));
          A[k] = Math.max(A[k] * (1 - c), A[k] + (l - A[k]) * c);
        }
      }
    }
    for (let row = 0; row < N / R; row++) {
      // in tufts with air between them: the undergrowth first, short and dark; then the blades, close to one another in tone and only one
      // in eight a light one; a few thin stalks with an ear
      const m = N / 256, at = []; for (let i = 0; i < 15 * m; i++) at.push([rnd() * N, 3 + rnd() * 9, 0.6 + rnd() * 0.5]);
      const spot = function () { const q = at[(rnd() * at.length) | 0]; return [q[0] + (rnd() + rnd() - 1) * q[1] * 1.6, q[2]]; };
      for (let i = 0; i < 84 * m; i++) { const q = spot(); stem(row, q[0], (8 + rnd() * 18) * q[1], (rnd() - 0.5) * 24, rnd() * 0.5, 0.9 + rnd() * 0.5, 0.40 + rnd() * 0.16, false); }
      for (let i = 0; i < 62 * m; i++) { const q = spot(), tall = (20 + 36 * rnd()) * q[1]; stem(row, q[0], tall, (rnd() - 0.5) * tall * 1.4, rnd() * rnd() * 0.6, 0.8 + rnd() * 0.9, rnd() < 0.13 ? 0.84 + rnd() * 0.16 : 0.48 + rnd() * 0.24, false); }
      for (let i = 0; i < 2 * m; i++) { const tall = 46 + rnd() * 15; stem(row, rnd() * N, tall, (rnd() - 0.5) * 22, 0, 0.55, 0.8 + rnd() * 0.1, rnd() < 0.6); }
    }
    return A;
  }
  // the packed bytes (R brightness, G height, B hue, A the side view), baked once per version
  const _grainBytes = {};
  CBZ.grassGrainBytes = function (N) {
    N = N || 512;
    if (_grainBytes[N]) return _grainBytes[N];
    const sig = CBZ.bakeSig ? CBZ.bakeSig("grain3:" + N) : null;
    const hit = sig && CBZ.bakeGet ? CBZ.bakeGet("grass-grain", sig) : null;
    if (hit && hit.T && hit.T.length === N * N * 4) return (_grainBytes[N] = hit.T);
    const F = grassGrainFields(N), side = grassSide(N), T = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      T[i * 4] = Math.round(F.L[i] * 255); T[i * 4 + 1] = Math.round(clamp01(F.H[i]) * 255);
      T[i * 4 + 2] = Math.round(F.P[i] * 255); T[i * 4 + 3] = Math.round(side[i] * 255);
    }
    if (sig && CBZ.bakePut) CBZ.bakePut("grass-grain", sig, { T: T });
    return (_grainBytes[N] = T);
  };
  let _grainTex = null;
  CBZ.grassGrain = function () {
    if (_grainTex) return _grainTex;
    const N = CBZ.deviceClass === "phone" ? 256 : 512, t = new THREE.DataTexture(CBZ.grassGrainBytes(N), N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    // grazing angles are where a lawn is seen: at least 4x anisotropic
    let gpuMax = 1;
    try { gpuMax = CBZ.renderer && CBZ.renderer.capabilities ? CBZ.renderer.capabilities.getMaxAnisotropy() : 1; } catch (e) {}
    t.anisotropy = Math.max(anisoCap(), Math.min(4, gpuMax));
    t.name = "grass-grain";
    t.needsUpdate = true;
    if (CBZ.deviceClass === "phone" && CBZ.freeDataAfterUpload) CBZ.freeDataAfterUpload(t);
    return (_grainTex = t);
  };
  /* WHAT LIES ON A FLAT ROOF, in world metres: read by the roof itself (world/building_dress.js) and by its copy seen from the air
     (city/metro_fabric.js), so that nothing changes on the way in. It was a picture of six metres by six, which a phone did not
     have: its roofs were one pale sheet, and the tar lines of the copy went out as the roof itself came.
     Two roofs. CAP SHEET: rolls a metre wide and ten long, each lapped by the next on a line of tar, no two of one batch; where a
     lap leaked somebody mopped tar over it. GRAVEL (g 1) on tar, blown thin in places. On both the squares of repairs, and the
     low places where water stood and left its silt. Every line is the share of the pixel it covers, and goes over into its mean
     before the pixel is as wide as what repeats.
       c    the colour, linear; comes back with all of it on     f  how much roof a pixel takes, in x and in z
       rsTar how much of the pixel is bare tar (it shines)       rsLap  the edge of a roll: the share of it, and how far beyond it
       rsGrit  which stone of the gravel this is, 0 to 1, where they are seen one by one (the wind takes them one by one) */
  CBZ.ROOF_SHEET_GLSL = [
    "float rsTar = 0.0, rsGrit = 0.5; vec2 rsLap = vec2( 0.0, 0.5 );",
    "float rsH( vec2 c ) { vec3 q = fract( mod( c.xyx, 1024.0 ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }",
    "float rsN( vec2 p ) {",
    "  vec2 i = floor( p ), u = p - i; u = u * u * ( 3.0 - 2.0 * u );",
    "  vec2 a = 50.0 * fract( vec2( i.x, i.x + 1.0 ) * 0.3183099 + 0.71 ), b = 50.0 * fract( vec2( i.y, i.y + 1.0 ) * 0.3183099 + 0.113 );",
    "  vec4 h = fract( a.xyxy * b.xxyy * ( a.xyxy + b.xxyy ) );",
    "  h.xy = mix( h.xy, h.zw, u.y ); return mix( h.x, h.y, u.x );",
    "}",
    // the share of a pixel f wide, d away, that a line w wide covers
    "float rsL( float d, float w, float f ) { return clamp( ( w + f ) * 0.5 - abs( d ), 0.0, min( w, f ) ) / f; }",
    "void rsSheet( inout vec3 c, vec2 p, vec2 f, float g ) {",
    "  float fm = max( f.x, f.y ), tone = 1.0;",
    // years of sun and rain
    "  float pond = 0.20, ring = 0.0;",
    "  if ( fm < 2.4 ) {",
    "    float n1 = rsN( p * 0.21 ) * 0.62 + rsN( p * 0.57 + 11.0 ) * 0.38, e1 = 0.15 * fm;",
    "    pond = mix( smoothstep( 0.57 - e1, 0.70 + e1, n1 ), 0.20, smoothstep( 0.8, 2.4, fm ) );",
    "    ring = ( smoothstep( 0.535, 0.575, n1 ) - smoothstep( 0.575, 0.640, n1 ) ) * ( 1.0 - smoothstep( 0.10, 0.45, fm ) );",
    "    if ( ring > 0.01 ) ring *= smoothstep( 0.35, 0.70, rsN( p * 0.37 + 5.0 ) );",
    "  }",
    "  if ( fm < 0.6 ) tone += ( rsN( p * 1.7 ) - 0.5 ) * 0.14 * ( 1.0 - smoothstep( 0.15, 0.6, fm ) );",
    "  tone += ( rsN( p * 0.09 ) - 0.5 ) * 0.16 * ( 1.0 - smoothstep( 3.0, 9.0, fm ) );",
    "  if ( g < 0.5 ) {",
    // the rolls lie along x; a roll's edge is where r is whole, the next one on top from there on
    "    float r = p.y + 0.095, row = floor( r ), d = r - row; rsLap.y = d; d -= step( 0.5, d );",
    "    float e = p.x * 0.1 + rsH( vec2( row, 3.0 ) ), en = floor( e ), ed = e - en; ed = ( ed - step( 0.5, ed ) ) * 10.0;",
    "    tone += ( ( rsH( vec2( row, 7.0 ) ) - 0.5 ) * 0.11 + ( rsH( vec2( row, en + 40.0 ) ) - 0.5 ) * 0.13 ) * ( 1.0 - smoothstep( 0.4, 1.2, f.y ) );",
    "    float wob = f.x < 0.4 ? mix( rsN( vec2( p.x * 3.1, row * 5.0 ) ), 0.5, smoothstep( 0.1, 0.4, f.x ) ) : 0.5, w = 0.008 + 0.014 * wob, many = smoothstep( 0.35, 0.9, f.y );",
    "    rsLap.x = rsL( d + 0.5 * w, w, f.y );",
    "    float mop = step( rsH( vec2( row, 11.0 ) ), 0.28 );",
    "    if ( mop > 0.5 ) mop = smoothstep( 0.50, 0.53 + 0.05 * f.x, rsN( vec2( p.x * 0.13, row * 3.7 ) ) ) * rsL( d + 0.01, 0.10 + 0.07 * wob, f.y );",
    "    float end = rsL( ed, 0.014 + 0.11 * step( rsH( vec2( row, en + 90.0 ) ), 0.25 ), f.x ) * ( 1.0 - smoothstep( 0.5, 2.0, fm ) );",
    "    rsTar = max( mix( rsLap.x, 0.015, many ), max( mix( mop, 0.018, many ), end ) );",
    "  } else {",
    "    float thin = rsN( p * vec2( 0.9, 1.3 ) ), blown = rsN( p * 4.1 );",
    "    tone += ( blown - 0.5 ) * 0.16 * ( 1.0 - smoothstep( 0.06, 0.25, fm ) ) + ( thin - 0.5 ) * 0.14 * ( 1.0 - smoothstep( 0.3, 1.0, fm ) );",
    "    if ( fm < 0.08 ) tone += ( rsN( p * 13.0 ) - 0.5 ) * 0.36 * ( 1.0 - smoothstep( 0.02, 0.08, fm ) );",
    "    rsTar = mix( 0.55 * ( 1.0 - smoothstep( 0.13, 0.30, thin * 0.7 + blown * 0.3 + ( rsGrit - 0.5 ) * 0.5 ) ), 0.045, smoothstep( 0.2, 0.9, fm ) );",
    "  }",
    // a repair: a square of newer sheet in its own tar, in one cell of five
    "  vec2 pc = floor( p / 4.5 );",
    "  if ( fm < 2.0 && rsH( pc + 3.7 ) < 0.2 ) {",
    "    vec2 sz = vec2( 0.35 + rsH( pc + 2.2 ) * 0.5, 0.25 + rsH( pc + 5.9 ) * 0.4 );",
    "    vec2 q = abs( p - ( pc * 4.5 + 0.9 + vec2( rsH( pc + 1.3 ), rsH( pc + 8.1 ) ) * 2.7 ) );",
    "    float m = min( sz.x - q.x, sz.y - q.y ), there = 1.0 - smoothstep( 0.8, 2.0, fm );",
    "    tone *= 1.0 - 0.34 * there * clamp( m / fm + 0.5, 0.0, 1.0 ); rsTar = max( rsTar, 0.9 * there * rsL( m - 0.012, 0.045, fm ) );",
    "  }",
    "  c = mix( c * tone * ( 1.0 - 0.16 * ring ), vec3( 0.105, 0.098, 0.084 ) * max( 1.0, c.g * 5.2 ), 0.42 * pond );",
    "  c = mix( c, vec3( 0.020, 0.019, 0.019 ), rsTar );",
    "}",
  ].join("\n");

  /* grassGrain(xz, dist) -> vec3( brightness x (mean 1), blade height, hue
     -0.5..0.5 ), read twice (the second read rotated 37 deg at 2.43x the
     size, switched by a 7 m noise, so no tile can be counted) and eased to
     its mean past 90-280 m (the mips are there already; the ease keeps a
     grazing far field calm). grassGrainTint(g) is the multiplier for a
     lawn's colour. Consumers bind uGrassGrain to CBZ.grassGrain(). */
  CBZ.GRASS_GRAIN_GLSL = [
    "#ifndef GG_TEX\n#define GG_TEX\nuniform sampler2D uGrassGrain;\n#endif",
    "float ggH( vec2 p ) { p = mod( p, 289.0 ); vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }",
    "float ggN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );",
    "  return mix( mix( ggH( i ), ggH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( ggH( i + vec2( 0.0, 1.0 ) ), ggH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }",
    "vec3 grassGrain( vec2 xz, float d ) {",
    "  vec2 u = xz * 0.625;",
    "  vec3 a = texture2D( uGrassGrain, u ).rgb;",
    "  vec3 b = texture2D( uGrassGrain, mat2( 0.8, -0.6, 0.6, 0.8 ) * u * 0.4115 + vec2( 0.37, 0.11 ) ).rgb;",
    "  vec3 g = mix( a, b, smoothstep( 0.25, 0.75, ggN( xz / 7.0 ) ) );",
    "  float f = 1.0 - smoothstep( 90.0, 280.0, d );",
    "  return vec3( 1.0 + ( 1.4 * g.r - 0.7 ) * f, mix( 0.5, g.g, f ), ( g.b - 0.5 ) * f );",
    "}",
    "vec3 grassGrainTint( vec3 g ) { return g.x * vec3( 1.0 + g.z * 0.22, 1.0 + g.z * 0.02, 1.0 - g.z * 0.36 ); }",
  ].join("\n");

  /* THE ROAD FIELD — where the country meets a road. A signed distance (m)
     from the nearest road EDGE over the whole continent plate (negative on
     the carriageway), one byte a texel: d = (byte - 128) / 4, so -32..+31.75
     m at 25 cm. Signed, because a signed distance to a straight edge is
     linear across the edge, so a 17 m texel still interpolates a 2 m gravel
     shoulder exactly. city/continent.js rasterises it once from the road
     records and the filleted freeway centrelines; until then (and on any
     ground that is not near a road) it reads "far from every road". The
     skin turns it into a gravel shoulder, a mown dry verge with wheel-worn
     soil, and the field beyond. */
  const _roadU = {
    uGndRoad: { value: null },
    uGndRoadR: { value: new THREE.Vector4(0, 0, 0, 0) },
  };
  (function () {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    t.needsUpdate = true;
    _roadU.uGndRoad.value = t;
  })();
  CBZ.groundRoadField = {
    uniforms: _roadU,
    // rect {minX,maxX,minZ,maxZ}; roads: [{x,z,len,vertical,w}]; segs:
    // [{x0,z0,x1,z1,half}]. Pure CPU raster + one upload; returns stats.
    build: function (rect, roads, segs, N) {
      const t0 = Date.now();
      N = N || 1024;
      const W = rect.maxX - rect.minX, D = rect.maxZ - rect.minZ;
      const cx = W / N, cz = D / N, REACH = 32;
      // THE RASTER IS THE BYTES. The 8-bit encoding below is monotonic in the
      // distance (clamp, then round), so the byte of the nearest road is the
      // smallest byte over every road: each segment writes its byte straight
      // in, identical texels, and no 2048^2 float raster (16 MB per build,
      // built twice at a boot and kept alive by the sample closure's context)
      const bytes = new Uint8Array(N * N).fill(255);
      function seg(ax, az, bx, bz, half) {
        const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - half - REACH - rect.minX) / cx)), x1 = Math.min(N - 1, Math.ceil((Math.max(ax, bx) + half + REACH - rect.minX) / cx));
        const z0 = Math.max(0, Math.floor((Math.min(az, bz) - half - REACH - rect.minZ) / cz)), z1 = Math.min(N - 1, Math.ceil((Math.max(az, bz) + half + REACH - rect.minZ) / cz));
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
        for (let j = z0; j <= z1; j++) {
          const pz = rect.minZ + (j + 0.5) * cz;
          for (let i = x0; i <= x1; i++) {
            const px = rect.minX + (i + 0.5) * cx;
            let t = L2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / L2 : 0;
            t = t < 0 ? 0 : t > 1 ? 1 : t;
            const d = Math.hypot(ax + dx * t - px, az + dz * t - pz) - half;
            if (d >= 31.75) continue;
            let v = Math.round(128 + (d < -32 ? -32 : d) * 4);
            v = v < 0 ? 0 : v;
            const k = j * N + i;
            if (v < bytes[k]) bytes[k] = v;
          }
        }
      }
      let n = 0;
      for (const r of roads || []) {
        if (!r || !isFinite(r.x) || !isFinite(r.z) || !isFinite(r.len)) continue;
        const half = (r.w || r.width || 12) / 2, hl = r.len / 2;
        if (r.vertical) seg(r.x, r.z - hl, r.x, r.z + hl, half); else seg(r.x - hl, r.z, r.x + hl, r.z, half);
        n++;
      }
      for (const s of segs || []) { seg(s.x0, s.z0, s.x1, s.z1, s.half); n++; }
      const tex = new THREE.DataTexture(bytes, N, N, THREE.RedFormat, THREE.UnsignedByteType);   // (LuminanceFormat is gone in r187; the shader reads .r)
      tex.unpackAlignment = 1;
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      // the CPU copy goes once it is on the GPU (one phone-sized MB)
      tex.onUpdate = function () { CBZ.packImage?.(tex); };
      const old = _roadU.uGndRoad.value;
      _roadU.uGndRoad.value = tex;
      _roadU.uGndRoadR.value.set(rect.minX, rect.minZ, 1 / W, 1 / D);
      if (old && old !== tex && old.image && old.image.width > 1) old.dispose();
      CBZ.groundRoadField.stats = { N: N, texel: +(W / N).toFixed(1), roads: n, ms: Date.now() - t0, builds: ((CBZ.groundRoadField.stats && CBZ.groundRoadField.stats.builds) || 0) + 1 };
      // (node checks read the field back through this)
      // (bilinear, like the GPU's read, from the SAME 8-bit texels the GPU
      // reads. It used to close over the float raster `f`: a 2048² Float32Array,
      // 16 MB held for the page's life by a function only a node check calls.
      // The bytes go after the upload, and then there is nothing to sample.)
      CBZ.groundRoadField.sample = function (x, z) {
        const B = tex.image && tex.image.data; if (!B) return NaN;
        const u = Math.max(0, Math.min(N - 1.001, (x - rect.minX) / W * N - 0.5)), v = Math.max(0, Math.min(N - 1.001, (z - rect.minZ) / D * N - 0.5));
        const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
        const q = function (ii, jj) { return (B[jj * N + ii] - 128) / 4; };
        return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
      };
      return CBZ.groundRoadField.stats;
    },
  };

  CBZ.groundSkin = function (opts) {
    opts = opts || {};
    const SRGB = !!opts.srgb, CITY = !!opts.cityMap;
    // THE DESERT ON THE PLATE is the sand of the dunes that stand on it (world/sand_look.js), told by the hue its land cover paints. Only in the plate's own
    // program, and only round the basin: a beach is not a desert
    const FOOT = CBZ.sandLook && !CBZ.FRONTIER && opts.name === "continent-ground" && CBZ.worldFoot && CBZ.worldFoot("desert"), DRY = !!(FOOT && CBZ.sandLook.ready);
    if (CITY) cityHook();
    const tile = Object.assign({ grass: 3.2, dirt: 2.6, sand: 2.6, rock: 5.5 }, opts.tile || {});
    const rockSlope = opts.rockSlope || [0.30, 0.55];
    const sandY = opts.sandY || [0.6, 2.2];
    const far = opts.far == null ? 420 : +opts.far;
    // vertex colours carry the land cover; a pad with none passes
    // extra.vertexColors = false and its lawn colour as extra.color
    const mat = new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff, vertexColors: true }, opts.extra || {}));
    mat.name = opts.name || "ground-skin";
    // these are the SAME cached maps the island volcano reads (sRGB-tagged:
    // the GPU decodes them for this custom sampler too).
    // Tier 0 / textures off: no maps, and the turf, the verges, the stone
    // and the decode all still run (they are math, not textures): the land
    // looks like the land on every tier.
    // (the grass is THE GRASS GRAIN on every tier, not a map: see above)
    const md = surfaceMaps("dirt", { repeat: 1 }, true);
    const ms = surfaceMaps("sand", { repeat: 1 }, true), mr = surfaceMaps("rock", { repeat: 1 }, true);
    const MAPS = !!(md && ms && mr);
    const SINGLE_TAP = !!(CBZ.isMobileDevice || (CBZ.qualityLevel != null ? CBZ.qualityLevel : defaultQ()) <= 1);
    function inv(t) { const m = surfaceMapMean(t); return new THREE.Vector3(1 / Math.max(0.02, m[0]), 1 / Math.max(0.02, m[1]), 1 / Math.max(0.02, m[2])); }
    const U = {
      uGndTile: { value: new THREE.Vector4(1 / tile.grass, 1 / tile.dirt, 1 / tile.sand, 1 / tile.rock) },
      uGndPar: { value: new THREE.Vector4(rockSlope[0], rockSlope[1], sandY[0], sandY[1]) },
      uGndFar: { value: far },
      uGndWear: { value: opts.wear == null ? 1 : +opts.wear },
      uGndMix: { value: new THREE.Vector2(opts.chroma == null ? 0.35 : +opts.chroma, opts.mottle == null ? 1 : +opts.mottle) },
      uGrassGrain: { value: CBZ.grassGrain() },
    };
    if (MAPS) Object.assign(U, {
      uGndD: { value: md.map }, uGndS: { value: ms.map }, uGndR: { value: mr.map },
      uGndKD: { value: inv(md.map) }, uGndKS: { value: inv(ms.map) }, uGndKR: { value: inv(mr.map) },
    });
    if (CITY) { Object.assign(U, _cityU); CBZ.farCityMap.sampled = true; }   // (metro.js builds the atlas only if some ground samples it)
    U.uGndOpt = { value: new THREE.Vector2(SRGB ? 1 : 0, CITY ? 1 : 0) };
    if (DRY) Object.assign(U, CBZ.sandLook.uniforms, { uGndDry: { value: new THREE.Vector4(FOOT.cx, FOOT.cz, FOOT.hx + 700, FOOT.hz + 700) } });
    mat.userData.groundSkin = true;
    mat.onBeforeCompile = function (sh) {
      const vs = sh.vertexShader, fs0 = sh.fragmentShader;
      if (vs.indexOf("#include <project_vertex>") < 0 || fs0.indexOf("#include <color_fragment>") < 0) return;
      Object.assign(sh.uniforms, U, _roadU);
      if (!CITY) Object.assign(sh.uniforms, _cityU);      // declared in every variant (one program), inert at N = 0
      sh.vertexShader = vs
        .replace("#include <common>", "#include <common>\nvarying vec3 vGndW;\nvarying vec3 vGndN;\nvarying float vGndD;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n" +
          "vGndW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n" +
          "vGndN = normalize( mat3( modelMatrix ) * objectNormal );\n" +
          "vGndD = length( mvPosition.xyz );");
      sh.fragmentShader = fs0
        .replace("#include <common>", "#include <common>\n" + (MAPS ? "#define GND_MAPS\n" : "") + (SINGLE_TAP ? "#define GND_SINGLE_TAP\n" : "") +
          "varying vec3 vGndW;\nvarying vec3 vGndN;\nvarying float vGndD;\n" +
          "#ifdef GND_MAPS\nuniform sampler2D uGndD;\nuniform sampler2D uGndS;\nuniform sampler2D uGndR;\n" +
          "uniform vec3 uGndKD;\nuniform vec3 uGndKS;\nuniform vec3 uGndKR;\n#endif\n" +
          "uniform vec4 uGndTile;\nuniform vec4 uGndPar;\nuniform float uGndFar;\nuniform vec2 uGndMix;\nuniform vec2 uGndOpt;\nuniform float uGndWear;\n" +
          "uniform sampler2D uGndRoad;\nuniform vec4 uGndRoadR;\n" +
          "uniform sampler2D uGndCity;\nuniform float uGndCityN;\nuniform vec4 uGndCityR[ " + CITY_MAX + " ];\nuniform vec4 uGndCityA[ " + CITY_MAX + " ];\nuniform float uGndNight;\n" +
          (DRY ? "uniform vec4 uGndDry;\n" + CBZ.sandLook.decl : "") + GND_GLSL + "\n" + SRGB_GLSL + TURF_GLSL + "\n" + CBZ.GRASS_GRAIN_GLSL + "\n" + CITY_GLSL)
        .replace("#include <color_fragment>", "#include <color_fragment>\nvec3 gndLamp = vec3( 0.0 );\n" + (DRY ? "vec3 cbzDN = vec3( 0.0 );\n" : "") + "{\n" +
          // grass/dirt/sand are told apart on the AUTHORED hue (g/r of the
          // display colour), so the decode comes after the classification
          "  vec3 vc0 = diffuseColor.rgb;\n" +
          "  vec3 vc = uGndOpt.x > 0.5 ? gndLin( vc0 ) : vc0;\n" +
          "  vec2 xz = vGndW.xz;\n" +
          "  float gr = vc0.g / max( vc0.r, 1e-4 );\n" +
          "  float grassW = smoothstep( 0.88, 1.22, gr );\n" +
          "  float slope = 1.0 - clamp( normalize( vGndN ).y, 0.0, 1.0 );\n" +
          // rock: steepness, frayed by a 7 m noise so the edge is a band of
          // outcrops, not a contour line
          "  float rockW = smoothstep( uGndPar.x, uGndPar.y, slope + ( gndVn( xz / 7.0 ) - 0.5 ) * 0.12 );\n" +
          "  float sandW = ( 1.0 - grassW ) * ( 1.0 - smoothstep( uGndPar.z, uGndPar.w, vGndW.y ) );\n" +
          "  vec3 det = vec3( 1.0 );\n" +
          "#ifdef CBZ_GR\n  GR_BEGIN\n#endif\n  float gndGrav = 0.0, gndSand = 0.0;\n" +
          "#ifdef GND_MAPS\n" +
          "  float fade = 1.0 - smoothstep( uGndFar * 0.35, uGndFar, vGndD );\n" +
          "  float w9 = gndVn( xz / 9.0 );\n" +
          "  if ( fade > 0.001 ) {\n" +
          "    vec3 tD = ( grassW < 0.999 && sandW < 0.999 && rockW < 0.999 ) ? gndTap( uGndD, xz * uGndTile.y, w9 ) * uGndKD : vec3( 1.0 );\n" +
          "    vec3 tS = ( sandW > 0.001 && rockW < 0.999 ) ? gndTap( uGndS, xz * uGndTile.z, w9 ) * uGndKS : vec3( 1.0 );\n" +
          "    vec3 tR = rockW > 0.001 ? gndTap( uGndR, xz * uGndTile.w, w9 ) * uGndKR : vec3( 1.0 );\n" +
          "    det = mix( mix( mix( tD, vec3( 1.0 ), grassW ), tS, sandW ), tR, rockW );\n" +
          // the vertex owns the hue; the map brings brightness and a little
          // of its own chroma
          "    float dl = dot( det, vec3( 0.2126, 0.7152, 0.0722 ) );\n" +
          "    det = mix( vec3( dl ), det, uGndMix.x );\n" +
          "    det = mix( vec3( 1.0 ), det, fade );\n" +
          "  }\n" +
          "#endif\n" +
          // THE GRASS GRAIN on the grass, on every tier (its own ease to the
          // mean; read outside any branch, so its mips stay right at an edge)
          // (near, the blades themselves stand in it, below)
          "#ifdef GR_FAR\n  float gndFlat = 1.0 - 0.3 * grFar;\n#else\n  const float gndFlat = 1.0;\n#endif\n" +
          "  det *= mix( vec3( 1.0 ), grassGrainTint( grassGrain( xz, vGndD ) ), grassW * ( 1.0 - sandW ) * ( 1.0 - rockW ) * gndFlat );\n" +
          // exposed rock: the vertex's own brightness, desaturated to stone
          "  float vl = dot( vc, vec3( 0.2126, 0.7152, 0.0722 ) );\n" +
          "  vec3 stone = vec3( vl ) * vec3( 1.08, 1.0, 0.90 ) * 1.25;\n" +
          "  vec3 base = mix( vc, stone, rockW * 0.8 );\n" +
          // THE TURF on the grass (the same function the metro lawns and the
          // estates wear); soil and sand keep a plain 23/61 m value mottle
          "  vec3 turf = mix( vec3( 1.0 ), groundTurf( xz, vGndD, uGndWear ), uGndMix.y );\n" +
          "  float m1 = gndVn( xz / 23.0 ), m2 = gndVn( xz / 61.0 + 3.1 );\n" +
          "  float mott = 1.0 + uGndMix.y * ( 0.28 * ( m1 * 0.55 + m2 * 0.45 ) - 0.14 );\n" +
          "  base *= mix( vec3( mott ), turf, grassW * ( 1.0 - rockW ) );\n" +
          (DRY ? "  { vec2 off = abs( xz - uGndDry.xy ) / uGndDry.zw; float dry = ( 1.0 - smoothstep( 0.80, 1.0, max( off.x, off.y ) ) ) * ( 1.0 - smoothstep( 0.89, 0.97, gr ) ) * smoothstep( 0.74, 0.83, gr );\n" +
          "    if ( dry > 0.004 ) { vec3 sn = normalize( vGndN ), sc = base; cbzSand( sc, cbzDN, vGndW, sn, vGndD, dry, ( 1.0 - smoothstep( 0.03, 0.13, length( sn.xz ) / max( sn.y, 0.2 ) ) ) * ( 1.0 - smoothstep( 3.0, 11.0, vGndW.y ) ) ); base = sc; det = mix( det, vec3( 1.0 ), dry ); gndSand = dry; } }\n" : "") +
          // WHERE THE COUNTRY MEETS A ROAD (signed metres from the road
          // edge): a 2-3 m gravel shoulder with a frayed inner edge, then a
          // mown verge drier than the field and worn to soil in wheel-ruts
          // near the shoulder, easing into the field by ~14 m. Edges widen
          // with distance so a 2 m band never shimmers at 500 m.
          "  if ( uGndRoadR.z > 0.0 ) {\n" +
          "    vec2 ruv = ( xz - uGndRoadR.xy ) * uGndRoadR.zw;\n" +
          "    if ( ruv.x > 0.0 && ruv.y > 0.0 && ruv.x < 1.0 && ruv.y < 1.0 ) {\n" +
          "      float e = ( texture2D( uGndRoad, ruv ).r * 255.0 - 128.0 ) * 0.25;\n" +
          "      if ( e < 18.0 ) {\n" +
          "        float aw = 0.5 + vGndD * 0.004;\n" +
          "        float fr = ( tfN( xz * 0.7 + 4.1 ) - 0.5 ) * 1.4;\n" +
          "        float grav = 1.0 - smoothstep( 2.4 - aw, 2.4 + aw, e + fr );\n" +
          "        float stones = 0.78 + 0.44 * tfN( xz * 7.5 ) * ( 1.0 - smoothstep( 15.0, 60.0, vGndD ) ) + 0.22 * smoothstep( 15.0, 60.0, vGndD );\n" +
          "        vec3 gravel = vec3( 0.150, 0.138, 0.118 ) * stones;\n" +
          "        float verge = 1.0 - smoothstep( 7.0, 15.0, e + fr * 2.0 );\n" +
          "        float rut = ( 1.0 - smoothstep( 2.6, 5.0, e ) ) * smoothstep( 0.45, 0.75, tfN( xz * 0.33 + 6.6 ) ) * ( 1.0 - smoothstep( 120.0, 400.0, vGndD ) );\n" +
          "        vec3 vg = base * mix( vec3( 1.0 ), vec3( 1.22, 1.06, 0.70 ), 0.75 * grassW );\n" +
          "        vg = mix( vg, base * vec3( 1.40, 0.76, 0.58 ), rut * 0.7 * grassW );\n" +
          "        base = mix( base, vg, verge );\n" +
          "        base = mix( base, gravel, grav ); gndGrav = grav;\n" +
          "      }\n" +
          "    }\n" +
          "  }\n" +
          "  vec3 gOut = base * det;\n" +
          // AT YOUR FEET (world/ground_relief.js): the tussocks of the turf, clods and a few stones in open earth, the chips of a shoulder
          "#ifdef CBZ_GR\n" +
          "  float open_ = ( 1.0 - rockW ) * ( 1.0 - gndSand ), sward = grassW * ( 1.0 - sandW ), who, low = 0.5;\n" +
          "  grThru = 0.34 * sward * open_ * ( 1.0 - gndGrav );\n" +
          // (a kept lawn is short and close; a field stands taller, and thin in places)
          "  if ( grFar > 0.003 && grThru > 0.002 ) gOut *= grBlades( sward * open_ * ( 1.0 - gndGrav ), mix( 0.040, 0.075, uGndWear ), 1.0 - uGndWear * 0.75 * smoothstep( 0.35, 0.85, 0.7 * tfN( xz * 0.55 + 3.7 ) + 0.3 * m1 ), grLow );\n" +
          // (and a kept one shows the mower's passes, 1.4 m wide, the blades leaning one way then back: lighter and darker by turns)
          "  float mown = sward * open_ * ( 1.0 - smoothstep( 0.2, 0.4, uGndWear ) ) * ( 1.0 - smoothstep( 60.0, 240.0, vGndD ) );\n" +
          "  if ( mown > 0.003 ) gOut *= 1.0 + ( smoothstep( -0.3, 0.3, sin( xz.x * 2.244 ) ) - 0.5 ) * mown * vec3( 0.13, 0.10, 0.06 );\n" +
          "  if ( grNear > 0.003 ) {\n" +
          "    gOut *= grSoil( 0.125, 0.016, open_ * ( 1.0 - 0.85 * gndGrav ) * ( 1.0 - 0.6 * sandW ) * ( 1.0 - smoothstep( 0.5, 0.9, sward ) ), low ); grLow = mix( mix( low, grLow, sward ), grLow, gndSand );\n" +
          "    float some = open_ * ( 1.0 - sward ) * ( 1.0 - sandW ) * ( 1.0 - gndGrav ) * 0.60 * smoothstep( 0.42, 0.85, 0.6 * tfN( vec2( 0.8 * xz.x - 0.6 * xz.y, 0.6 * xz.x + 0.8 * xz.y ) * 0.43 + 2.7 ) + 0.4 * tfN( xz * 1.9 ) );\n" +
          "    if ( some > 0.004 ) { float st = grPebbles( 0.0625, 0.026, some, who ); gOut = mix( gOut, mix( gOut, vec3( dot( gOut, vec3( 0.34 ) ) ), 0.45 ) * mix( 1.02, 1.78, who ), st ); grLow *= 1.0 - st; }\n" +
          "    if ( gndGrav > 0.004 ) { float bed = grBed( 0.03125, 0.016, gndGrav, 0.70, 0.55, low, who ); gOut *= bed * mix( vec3( 1.0 ), mix( vec3( 0.92, 0.97, 1.05 ), vec3( 1.10, 1.0, 0.86 ), who ), gndGrav * grNear * grSee( 0.03125 ) ); grLow = mix( grLow, low, gndGrav ); }\n" +
          "    grRg = mix( 0.95, 0.86, max( gndGrav, gndSand ) ); grShine = max( grShine, grNear * open_ * mix( 0.20, 0.14, sward ) );\n" +
          "  }\n" +
          "#endif\n" +
          // THE FAR CITY: where a metro stands, its own ground (streets,
          // blocks, lawns, lots, fields) replaces the country's; mipmapped,
          // so kilometres off it averages instead of shimmering. Its lawns
          // carry the same turf as the near tile (the atlas holds the
          // turf's MEAN, the turf multiplier has mean 1)
          "  if ( uGndOpt.y > 0.5 && uGndCityN > 0.5 ) {\n" +
          "    vec4 cm = gndCity( xz );\n" +
          "    float cw = smoothstep( 0.12, 0.4, cm.a );\n" +
          "    vec3 cc = cm.rgb * cm.rgb;\n" +
          "    float cg = smoothstep( 1.15, 1.45, cc.g / max( cc.r, 1e-4 ) );\n" +
          "    cc *= mix( vec3( 0.94 + 0.12 * m1 ), turf, cg );\n" +
          "    gOut = mix( gOut, cc, cw );\n" +
          "    gndLamp = vec3( 1.0, 0.62, 0.26 ) * smoothstep( 0.55, 1.0, cm.a ) * uGndNight * 0.55;\n" +
          "  }\n" +
          "#ifdef CBZ_GR\n  if ( uGrWet > 0.002 ) gOut *= grRain( grLow, grSee( 0.06 ) * grNear, -0.14 * grSward( gOut ), 0.30, grSoak( gOut ) );\n#endif\n" +
          "  diffuseColor.rgb = gOut;\n" +
          "}")
        .replace("#include <normal_fragment_maps>", DRY ? "#include <normal_fragment_maps>\nnormal = normalize( normal + mat3( viewMatrix ) * cbzDN );" : "#include <normal_fragment_maps>")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance += gndLamp;");
      if (CBZ.groundRelief) CBZ.groundRelief.dress(sh, ["blades", "stones", "pebbles", "soil"]);
    };
    mat.customProgramCacheKey = function () { return "cbzGroundSkin7" + (CBZ.groundRelief ? CBZ.groundRelief.key : "") + (MAPS ? "m" : "p") + (SINGLE_TAP ? "s" : "d") + (DRY ? "|" + CBZ.sandLook.key : ""); };
    return mat;
  };
})();
