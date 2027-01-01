/* ============================================================
   city/mansions.js: HOUSES MADE OF SEVERAL BLOCKS, AND THEIR GROUNDS.

   A mansion is authored once, in its own frame: the origin in the middle of
   the main block, -z toward the road, metres. The design (city/
   mansion_designs.js, frontier/mansion_designs.js) is a generator that calls
   the kit below:

     E.block()     a walkable shell (CBZ.cityMakeBuilding) with its windows,
                   doorways into its neighbours, wall stuff and trim, and its
                   rooms (city/house_plan.js ownPlan)
     E.gable() E.hip() E.mansard() E.flat() E.cone()   roofs with a thickness
     E.wall() E.gate() E.drive() E.pool() ...           the grounds

   The same generator run with E.far set lays the far form: the big boxes, the
   roofs and the window grid, in two draws, no shell. So what stands on the
   skyline is the house itself (world/far_stand.js lets one give way to the
   other), and a new design needs no measured far data.

   Everything of one kind of stuff on an estate is one mesh. The kinds are
   shared by all of them; the paint is in the vertices.
============================================================ */
(function (C) {
  "use strict";
  const T = window.THREE;
  if (!C || !T || !C.onUpdate) return;
  const PHONE = C.deviceClass === "phone" || !!C.isMobileDevice;
  const h01 = (x, z, s) => (C.hash01 ? C.hash01(x, z, s) : 0.5);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const M = C.mansions = { list: [], built: new Map() };
  /* WHOSE GROUND IT IS: the land of every great house of this world as it lies, known before anything is planted, laid or
     built. CBZ.mansionLand(x, z, pad): the land the point is on, or null (whatever grows wild asks it). */
  let LANDS = null;
  M.lands = () => LANDS || (LANDS = ((C.FRONTIER ? M.frontier : M.city) || []).map((D) => {
    const t = (x, z) => [[x, z], [z, -x], [-x, -z], [-z, x]][D.q & 3], a = t(D.land[0], D.land[2]), b = t(D.land[1], D.land[3]), g = t(D.gate[0], D.gate[1]), n = t(0, -1);
    return { id: D.id, minX: D.x + Math.min(a[0], b[0]), maxX: D.x + Math.max(a[0], b[0]), minZ: D.z + Math.min(a[1], b[1]), maxZ: D.z + Math.max(a[1], b[1]), gate: { x: D.x + g[0], z: D.z + g[1], nx: n[0], nz: n[1], w: D.gate[2] } };
  }));
  C.mansionLand = (x, z, pad) => { const p = pad || 0; for (const L of M.lands()) if (x > L.minX - p && x < L.maxX + p && z > L.minZ - p && z < L.maxZ + p) return L; return null; };

  /* ==================== WHAT THINGS ARE MADE OF ====================
     A kind is a grey canvas, `m` metres to a side; its mean is divided out,
     so a wall asked for in 0xe8dcc4 is that on average. `rel`: its relief. */
  const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const grey = (v, r, b) => "rgb(" + [v + (r || 0), v, v + (b || 0)].map((q) => clamp(Math.round(q), 0, 255)).join(",") + ")";
  function speck(g, w, h, r, n, lo, hi, s0, s1) {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.05 + r() * 0.12; g.fillStyle = grey(lo + r() * (hi - lo));
      const s = s0 + r() * (s1 - s0); g.fillRect(r() * w, r() * h, s, s * (0.5 + r()));
    }
    g.globalAlpha = 1;
  }
  // rows of blocks with a joint between: brick, ashlar, slate, flags
  function coursed(g, w, h, r, rows, per, joint, o) {
    o = o || {};
    g.fillStyle = grey(o.jointV != null ? o.jointV : 150); g.fillRect(0, 0, w, h);
    const rh = h / rows;
    for (let j = 0; j < rows; j++) {
      const cuts = [];
      const off = o.stag === 0 ? 0 : (j % 2) * 0.5 + (o.jit ? (r() - 0.5) * o.jit : 0);
      for (let i = 0; i <= per; i++) cuts.push((i + off + (o.jit && i ? (r() - 0.5) * o.jit : 0)) * w / per);
      cuts[per] = cuts[0] + w;
      for (let i = 0; i < per; i++) {
        const x0 = cuts[i] + joint / 2, ww = cuts[i + 1] - cuts[i] - joint, v = (o.v0 || 205) + (r() - 0.5) * (o.dv || 40), t = (r() - 0.5) * (o.hue || 10);
        for (const dx of [0, -w]) {
          if (x0 + dx + ww < 0 || x0 + dx > w) continue;
          g.fillStyle = grey(v, t, -t); g.fillRect(x0 + dx, j * rh + (o.top || 0) + joint / 2, ww, rh - joint - (o.top || 0));
          if (o.butt) { g.fillStyle = grey(v * 0.55); g.fillRect(x0 + dx, (j + 1) * rh - o.butt - joint / 2, ww, o.butt); }
          if (o.lit) { g.fillStyle = grey(Math.min(255, v * 1.12)); g.fillRect(x0 + dx, j * rh + joint / 2, ww, o.lit); }
        }
      }
    }
  }
  const KINDS = {
    paint: null,
    stucco: { m: 3, rel: 0.6, draw(g, w, h, r) { g.fillStyle = grey(214); g.fillRect(0, 0, w, h); speck(g, w, h, r, 2600, 150, 250, 2, 26); speck(g, w, h, r, 5000, 140, 255, 1, 3); } },
    brick: { m: 1.8, rel: 1.6, draw(g, w, h, r) { coursed(g, w, h, r, 24, 8, w / 160, { jointV: 176, v0: 186, dv: 62, hue: 16 }); speck(g, w, h, r, 3000, 110, 240, 1, 4); } },
    ashlar: { m: 2.4, rel: 1.4, draw(g, w, h, r) { coursed(g, w, h, r, 6, 3, w / 170, { jointV: 128, v0: 212, dv: 26, hue: 7 }); speck(g, w, h, r, 4200, 150, 250, 1, 8); } },
    rubble: { m: 2.4, rel: 2.4, draw(g, w, h, r) {
      g.fillStyle = grey(132); g.fillRect(0, 0, w, h);
      const n = 9;
      for (let j = 0; j < n; j++) {
        let x = -r() * w * 0.1; const y = j * h / n;
        while (x < w) {
          const ww = w * (0.09 + r() * 0.13), hh = h / n * (0.84 + r() * 0.1), v = 165 + r() * 78, t = (r() - 0.5) * 26;
          for (const dx of [0, -w, w]) {
            g.fillStyle = grey(v, t, -t); g.beginPath();
            const px = x + dx, a = Math.min(ww, hh) * 0.26;
            g.moveTo(px + a, y + 2); g.lineTo(px + ww - a, y + 3 + r() * 3); g.lineTo(px + ww - 3, y + a); g.lineTo(px + ww - 4, y + hh - a); g.lineTo(px + ww - a, y + hh); g.lineTo(px + a, y + hh - 1); g.lineTo(px + 3, y + hh - a); g.lineTo(px + 2, y + a); g.closePath(); g.fill();
          }
          x += ww + w * 0.008;
        }
      }
      speck(g, w, h, r, 4000, 120, 245, 1, 7);
    } },
    earth: { m: 3, rel: 1.0, draw(g, w, h, r) {
      let y = 0; g.fillStyle = grey(200); g.fillRect(0, 0, w, h);
      while (y < h) { const hh = h * (0.03 + r() * 0.07), v = 170 + r() * 62, t = 4 + r() * 22; g.fillStyle = grey(v, t, -t * 0.7); g.beginPath(); g.moveTo(0, y); for (let i = 0; i <= 8; i++) g.lineTo(i * w / 8, y + (i % 8 ? (r() - 0.5) * hh * 0.5 : 0)); g.lineTo(w, y + hh * 1.4); g.lineTo(0, y + hh * 1.4); g.closePath(); g.fill(); y += hh; }
      speck(g, w, h, r, 6000, 110, 250, 1, 5);
    } },
    concrete: { m: 2.4, rel: 1.1, draw(g, w, h, r) {
      const n = 12;
      for (let j = 0; j < n; j++) { const v = 196 + (r() - 0.5) * 34; g.fillStyle = grey(v); g.fillRect(0, j * h / n, w, h / n); g.globalAlpha = 0.1; for (let k = 0; k < 14; k++) { g.fillStyle = grey(140 + r() * 100); g.fillRect(0, (j + r()) * h / n, w, 1); } g.globalAlpha = 1; g.fillStyle = grey(v * 0.72); g.fillRect(0, j * h / n, w, 2); }
      speck(g, w, h, r, 2600, 140, 240, 1, 14);
      g.fillStyle = grey(96); for (const x of [0.25, 0.75]) for (const y of [0.29, 0.79]) { g.beginPath(); g.arc(x * w, y * h, w / 90, 0, 7); g.fill(); }
    } },
    cast: { m: 2.5, rel: 0.6, draw(g, w, h, r) { g.fillStyle = grey(212); g.fillRect(0, 0, w, h); speck(g, w, h, r, 900, 170, 245, 6, 60); speck(g, w, h, r, 4200, 150, 245, 1, 5); g.fillStyle = grey(128); g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h); } },
    boards: { m: 1.6, rel: 1.4, draw(g, w, h, r) { planky(g, w, h, r, 10, 2.5); } },
    planks: { m: 1.4, rel: 1.0, draw(g, w, h, r) { planky(g, w, h, r, 10, 3.5, true); } },
    logs: { m: 1.2, rel: 0, draw(g, w, h, r) {
      const n = 4, rh = h / n;
      for (let j = 0; j < n; j++) for (let y = 0; y < rh; y++) { const u = y / rh * 2 - 1, v = 224 * Math.sqrt(Math.max(0.02, 1 - u * u * 0.94)) + (r() - 0.5) * 16; g.fillStyle = grey(v + (u < 0 ? 10 : -14), 8, -10); g.fillRect(0, j * rh + y, w, 1); }
      speck(g, w, h, r, 1600, 110, 240, 1, 6);
    } },
    slate: { m: 1.6, rel: 1.6, draw(g, w, h, r) { coursed(g, w, h, r, 8, 6, 2, { jointV: 92, v0: 196, dv: 64, hue: 14, butt: 4, jit: 0.16 }); speck(g, w, h, r, 1800, 130, 250, 1, 6); } },
    shake: { m: 1.6, rel: 1.6, draw(g, w, h, r) { coursed(g, w, h, r, 7, 11, 2.5, { jointV: 84, v0: 192, dv: 82, hue: 18, butt: 6, jit: 0.34 }); speck(g, w, h, r, 2600, 120, 250, 1, 3); } },
    clay: { m: 1.76, rel: 0, draw(g, w, h, r) {
      const cols = 8, rows = 5, cw = w / cols, rh = h / rows;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const v = 206 + (r() - 0.5) * 66, t = (r() - 0.5) * 24;
        for (let x = 0; x < cw; x++) { const u = x / cw * 2 - 1, s = Math.abs(u) < 0.72 ? 0.62 + 0.42 * Math.sqrt(1 - (u / 0.72) * (u / 0.72)) - u * 0.1 : 0.34; g.fillStyle = grey(v * s, t, -t); g.fillRect(i * cw + x, j * rh, 1.2, rh); }
        g.fillStyle = grey(70); g.globalAlpha = 0.55; g.fillRect(i * cw, (j + 1) * rh - 4, cw, 4); g.globalAlpha = 1;
      }
    } },
    seam: { m: 1.8, rel: 0, draw(g, w, h, r) { g.fillStyle = grey(208); g.fillRect(0, 0, w, h); speck(g, w, h, r, 900, 170, 245, 4, 40); for (let i = 0; i < 4; i++) { const x = (i + 0.5) * w / 4; g.fillStyle = grey(250); g.fillRect(x - 3, 0, 3, h); g.fillStyle = grey(112); g.fillRect(x, 0, 4, h); } } },
    pave: { m: 2.4, rel: 1.0, draw(g, w, h, r) { coursed(g, w, h, r, 4, 3, 5, { jointV: 138, v0: 208, dv: 34, hue: 8, jit: 0.3 }); speck(g, w, h, r, 5000, 150, 250, 1, 6); } },
    quarry: { m: 1.2, rel: 1.0, draw(g, w, h, r) { g.fillStyle = grey(150); g.fillRect(0, 0, w, h); const n = 4, q = w / n; for (let i = 0; i < n * n; i++) { const v = 200 + (r() - 0.5) * 44, t = (r() - 0.5) * 20; g.fillStyle = grey(v, t, -t); g.fillRect((i % n) * q + 4, (i / n | 0) * q + 4, q - 8, q - 8); } speck(g, w, h, r, 3000, 150, 245, 1, 5); } },
    setts: { m: 1.6, rel: 1.6, draw(g, w, h, r) { coursed(g, w, h, r, 12, 10, 4, { jointV: 116, v0: 198, dv: 66, hue: 14, jit: 0.12 }); speck(g, w, h, r, 1500, 120, 240, 1, 4); } },
    gravel: { m: 1.5, rel: 1.6, draw(g, w, h, r) { g.fillStyle = grey(168); g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const v = 110 + r() * 140, t = (r() - 0.5) * 26; g.fillStyle = grey(v, t, -t); const s = 2 + r() * 5; g.fillRect(r() * w, r() * h, s, s * 0.8); } } },
    lawn: { m: 6, rel: 0, draw(g, w, h, r) { g.fillStyle = grey(196); g.fillRect(0, 0, w, h); for (let i = 0; i < 15000; i++) { g.globalAlpha = 0.25; g.fillStyle = grey(110 + r() * 145, (r() - 0.5) * 34, -10); g.fillRect(r() * w, r() * h, 1.5, 3 + r() * 5); } g.globalAlpha = 0.07; g.fillStyle = grey(255); g.fillRect(0, 0, w / 2, h); g.globalAlpha = 1; } },
    snow: { m: 7, rel: 0, draw(g, w, h, r) { g.fillStyle = grey(226, -3, 5); g.fillRect(0, 0, w, h); g.globalAlpha = 0.06; for (let i = 0; i < 260; i++) { const v = r() < 0.5 ? 170 : 255; g.fillStyle = grey(v, -6, 8); g.beginPath(); g.ellipse(r() * w, r() * h, 14 + r() * 46, 5 + r() * 14, r() * 0.7, 0, 7); g.fill(); } g.globalAlpha = 1; speck(g, w, h, r, 1600, 205, 255, 1, 3); } },
    hedge: { m: 1.6, rel: 2.2, draw(g, w, h, r) { g.fillStyle = grey(96); g.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { const v = 90 + r() * 165, x = r() * w, y = r() * h, s = 4 + r() * 8; g.fillStyle = grey(v * 0.92, 0, -16); g.beginPath(); g.ellipse(x, y, s, s * 0.5, r() * 3.1, 0, 7); g.fill(); } } },
    court: { m: 4, rel: 0, draw(g, w, h, r) { g.fillStyle = grey(214); g.fillRect(0, 0, w, h); speck(g, w, h, r, 9000, 170, 250, 1, 3); } },
  };
  function planky(g, w, h, r, n, gap, flatway) {
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const v = 196 + (r() - 0.5) * 48, t = 6 + r() * 14;
      const at = (a, b, c, d) => (flatway ? g.fillRect(b, a, d, c) : g.fillRect(a, b, c, d));
      g.fillStyle = grey(v, t, -t); at(i * bw, 0, bw, h);
      g.globalAlpha = 0.16; for (let k = 0; k < 18; k++) { g.fillStyle = grey(110 + r() * 140, 12, -12); at((i + r()) * bw, 0, 1 + r() * 2, h); } g.globalAlpha = 1;
      g.fillStyle = grey(70); at(i * bw, 0, gap, h);
      const j = r() * h; g.fillStyle = grey(110); at(i * bw, j, bw, 2);
    }
  }
  // the grass of an island in a drive, and the kerb: another's texture, laid over what they lie on
  const SAME = { turf: "lawn", kerb: "court" };
  for (const k in SAME) KINDS[k] = KINDS[SAME[k]];
  const MATS = Object.create(null), MEAN = Object.create(null), TEXS = Object.create(null);
  function texOf(kind) {
    if (SAME[kind]) { const t = texOf(SAME[kind]); MEAN[kind] = MEAN[SAME[kind]]; return t; }
    if (TEXS[kind] !== undefined) return TEXS[kind];
    TEXS[kind] = null; const K = KINDS[kind], n = PHONE ? 256 : 512;
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = cv.height = n;
    const g = cv.getContext && cv.getContext("2d", { willReadFrequently: true }); if (!g || !g.fillRect) return null;        // (its mean is read back below)
    let seed = 7; for (const c of kind) seed = seed * 31 + c.charCodeAt(0) | 0;
    g.scale(n / 512, n / 512); K.draw(g, 512, 512, seeded(seed >>> 0)); g.setTransform && g.setTransform(1, 0, 0, 1, 0, 0);
    let mean = 0.6;
    try { const d = g.getImageData(0, 0, n, n).data; let s = 0, c = 0; for (let i = 0; i < d.length; i += 52) { s += Math.pow((d[i] + d[i + 1] + d[i + 2]) / 765, 2.2); c++; } if (c && s > 0) mean = s / c; } catch (e) {}
    MEAN[kind] = mean;
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1 / K.m, 1 / K.m); t.anisotropy = PHONE ? 2 : 8; t._shared = true;
    return (TEXS[kind] = t);
  }
  function matOf(key) {
    if (MATS[key]) return MATS[key];
    let m;
    const L = C.outskirts && C.outskirts.mats ? C.outskirts.mats() : null;
    if (key === "lamp") m = L ? L.glow(0xffe2ae, 1.25) : new T.MeshLambertMaterial({ color: 0xffe2ae });
    else if (key === "glass") { m = new T.MeshPhongMaterial({ color: 0x9fb8c0, specular: 0x8899a0, shininess: 70, transparent: true, opacity: 0.32, depthWrite: false }); m.name = "mansion-glass"; }
    else if (key === "pane") { m = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x6f7c86, shininess: 60, emissive: 0xffc070, emissiveIntensity: 0 }); m.color.setScalar(LOUD); m.name = "mansion-pane"; }        // (a light over a door: the hall behind it, lit at night)
    else if (key === "wire") {
      m = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }); m.color.setScalar(LOUD); m.name = "mansion-wire";
      const n = 64, cv = typeof document === "undefined" ? null : document.createElement("canvas"), g = cv && ((cv.width = cv.height = n), cv.getContext("2d"));
      if (g && g.stroke) { g.strokeStyle = "#fff"; g.lineWidth = 4; for (const k of [-1, 0, 1]) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(k * n, s > 0 ? 0 : n); g.lineTo((k + 1) * n, s > 0 ? n : 0); g.stroke(); } const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(14, 14); t.anisotropy = PHONE ? 2 : 8; t._shared = true; m.map = t; } else m.opacity = 0.25;
    }
    else {
      const K = KINDS[key], t = K ? texOf(key) : null;
      m = new T.MeshLambertMaterial({ vertexColors: true, map: t }); m.color.setScalar(LOUD);
      if (t && K.rel && !PHONE) { m.bumpMap = t; m.bumpScale = K.rel; }
      m.name = "mansion-" + key;
    }
    m._shared = true;
    return (MATS[key] = m);
  }
  const _c = new T.Color();
  // (a colour is written as it looks: the shells' own paint goes through the same curve)
  function rgb(key, hex, k) { hex = hex == null ? 0xffffff : hex; _c.setHex(C.cityGradeHex ? C.cityGradeHex(hex) : hex); const m = (MEAN[key] ? 1 / MEAN[key] : 1) * (k || 1); return [_c.r * m, _c.g * m, _c.b * m]; }
  const shade = (hex, f) => { const q = (s) => clamp(Math.round(((hex >> s) & 255) * f), 0, 255); return q(16) << 16 | q(8) << 8 | q(0); };
  M.shade = shade;

  /* ==================== THE GEOMETRY OF AN ESTATE ==================== */
  const TEX = new Set(Object.keys(KINDS).filter((k) => KINDS[k]));
  /* (paint over the mean of its canvas goes past white: what is written is a share of LOUD, and the material multiplies it back) */
  const LOUD = 3;
  function Buf() { this.n = 0; this.R = []; this.room(900); }
  Buf.prototype.room = function (cap) { const g = (a, K, k) => { const q = new K(cap * k); if (a) q.set(a); return q; }; this.cap = cap; this.p = g(this.p, Float32Array, 3); this.q = g(this.q, Int8Array, 3); this.u = g(this.u, Float32Array, 2); this.c = g(this.c, Uint16Array, 3); };
  function Bag(far) { this.far = !!far; this.b = Object.create(null); this.tris = 0; }
  Bag.prototype.bucket = function (key) {
    if (this.far) key = key === "glow" ? "glow" : "far";
    else if (TEX.has(key)) matOf(key);
    return this.b[key] || (this.b[key] = new Buf());
  };
  /* WHAT ONE STANDS ON IS LAID DARKER THAN IT IS WRITTEN: sun and sky together fall on level ground at two and a half times what
     the picture has room for, and a wall gets less than half of that. Near and far alike. */
  const UNDERFOOT = { gravel: 0.26, setts: 0.28, pave: 0.28, court: 0.33, quarry: 0.36, lawn: 0.24, turf: 0.24, kerb: 0.36, snow: 0.5, planks: 0.5, boards: 0.5, concrete: 0.34, ashlar: 0.34, hedge: 0.55 };
  // a soft unevenness from place to place, s metres from one to the next, 0 .. 1
  function patch(x, z, s, salt) { const u = x / s, v = z / s, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); return (h01(i, j, salt) * (1 - a) + h01(i + 1, j, salt) * a) * (1 - b) + (h01(i, j + 1, salt) * (1 - a) + h01(i + 1, j + 1, salt) * a) * b; }
  const WORN = { gravel: [0.3, 0.2], setts: [0.2, 0.14], pave: [0.16, 0.1], court: [0.24, 0.12], lawn: [0.26, 0.14], turf: [0.26, 0.14], snow: [0.08, 0.05] };
  Bag.prototype.tri = function (key, col, a, b, c, o) {
    if (this.far && (key === "lamp" || key === "glass" || key === "wire")) return;
    const B = this.bucket(key);
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz);
    if (L < 1e-7) return;
    nx /= L; ny /= L; nz /= L;
    // metres along the level line of the face and up its slope: one bond over every face in a plane
    let hx = -nz, hz = nx; const hl = Math.hypot(hx, hz);
    if (hl < 0.02) { hx = 1; hz = 0; } else { hx /= -hl; hz /= -hl; }
    let sx = -hz * ny, sy = hz * nx - hx * nz, sz = hx * ny;
    if (hl < 0.02) { sx = 0; sy = 0; sz = 1; }
    const q = this.far && !(key === "glow") ? rgb("", col, o && o.k) : rgb(key, col, o && o.k), swap = o && o.turn, N = o && o.n;
    if (B.n + 3 > B.cap) B.room(B.cap * 2);
    const flat = ny > 0.9 ? UNDERFOOT[key] : 0, wear = flat && !this.far ? WORN[key] : null, tint = o && o.tint;
    const cs = 65535 / LOUD * (flat || 1);
    for (let i = 0; i < 3; i++) {
      const p = i === 0 ? a : i === 1 ? b : c, k = B.n++, k3 = k * 3, w = N ? N[i] : null;
      B.p[k3] = p[0]; B.p[k3 + 1] = p[1]; B.p[k3 + 2] = p[2];
      B.q[k3] = (w ? w[0] : nx) * 127; B.q[k3 + 1] = (w ? w[1] : ny) * 127; B.q[k3 + 2] = (w ? w[2] : nz) * 127;
      const u = p[0] * hx + p[2] * hz, v = p[0] * sx + p[1] * sy + p[2] * sz;
      B.u[k * 2] = swap ? v : u; B.u[k * 2 + 1] = swap ? u : v;
      const e = cs * (wear ? 1 + wear[0] * (patch(p[0], p[2], 7.3, 31) - 0.5) + wear[1] * (patch(p[0], p[2], 2.3, 32) - 0.5) : 1) * (tint ? tint(p[0], p[2], p[1]) : 1);
      B.c[k3] = Math.min(65535, q[0] * e); B.c[k3 + 1] = Math.min(65535, q[1] * e); B.c[k3 + 2] = Math.min(65535, q[2] * e);
    }
    this.tris++;
  };
  Bag.prototype.quad = function (key, col, a, b, c, d, o) { this.tri(key, col, a, b, c, o && o.n ? Object.assign({}, o, { n: [o.n[0], o.n[1], o.n[2]] }) : o); this.tri(key, col, a, c, d, o && o.n ? Object.assign({}, o, { n: [o.n[0], o.n[2], o.n[3]] }) : o); };
  // a box from corner to corner; `o.ry` turns it about its middle, `o.skip` leaves faces out ("b" bottom, "t" top, x X z Z)
  Bag.prototype.box = function (key, col, x0, x1, y0, y1, z0, z1, o) {
    if (x1 < x0) { const t = x0; x0 = x1; x1 = t; } if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return;
    if (this.far) { const s = [x1 - x0, y1 - y0, z1 - z0].sort((a, b) => a - b); if (s[1] < 0.42) return; }
    const sk = (o && o.skip) || (y0 < 0.03 ? "b" : ""), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, c = o && o.ry ? Math.cos(o.ry) : 1, s = o && o.ry ? Math.sin(o.ry) : 0;
    const q = (x, y, z) => { const a = x - cx, b = z - cz; return [cx + a * c + b * s, y, cz - a * s + b * c]; };
    const A = q(x0, y0, z0), B = q(x1, y0, z0), D = q(x1, y0, z1), E = q(x0, y0, z1), a = q(x0, y1, z0), b = q(x1, y1, z0), d = q(x1, y1, z1), e = q(x0, y1, z1);
    const G = this.far ? null : this.bucket(key), n0 = G && G.n;
    if (sk.indexOf("z") < 0) this.quad(key, col, B, A, a, b, o);
    if (sk.indexOf("Z") < 0) this.quad(key, col, E, D, d, e, o);
    if (sk.indexOf("x") < 0) this.quad(key, col, A, E, e, a, o);
    if (sk.indexOf("X") < 0) this.quad(key, col, D, B, b, d, o);
    if (sk.indexOf("t") < 0) this.quad(key, col, e, d, b, a, o);
    if (sk.indexOf("b") < 0) this.quad(key, col, A, B, D, E, o);
    if (G) G.R.push(n0, G.n, lookOf(col, o));
  };
  // (what makes one box look other than the next in the same stuff: its colour, its shade, its bond turned, a wash over it)
  const lookOf = (col, o) => col + (o ? "|" + (o.k || 1) + (o.turn ? "t" : "") + (o.tint ? "w" + TINT++ : "") : ""); let TINT = 0;
  // no face of one box in the plane of another's (city/facade_openings.js apart): once, when all of it is drawn
  // (fixed: what the shells inside it are made of, by city/buildings.js, boxes in the plan's frame)
  Bag.prototype.apart = function* (fixed) {
    if (this.far || !C.facadeOpenings) return; const L = []; for (const q of fixed || []) L.push(null, q, 0, 0, -1);
    for (const k in this.b) { const B = this.b[k]; for (let i = 0; i < B.R.length; i += 3) L.push(B.p, B.q, B.R[i], B.R[i + 1], k + B.R[i + 2]); B.R.length = 0; }
    yield* C.facadeOpenings.apartSteps(L, false, C.pacer ? C.pacer(3) : null);
  };
  // a thing turned on a lathe: profile [[r, y], ...] from the foot up
  Bag.prototype.lathe = function (key, col, x, z, prof, seg, o) {
    if (this.far) { let r = 0; for (const p of prof) r = Math.max(r, p[0]); if (r < 0.34 && !(o && o.keep)) return; seg = Math.min(seg, 8); }
    seg = PHONE ? Math.max(5, Math.ceil(seg * 0.6)) : seg;
    for (let j = 0; j + 1 < prof.length; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], dy = y1 - y0, dr = r1 - r0, L = Math.hypot(dy, dr) || 1, ny = -dr / L, nr = dy / L;
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        const n = [[ca * nr, ny, sa * nr], [cb * nr, ny, sb * nr]];
        const A = [x + ca * r0, y0, z + sa * r0], B = [x + cb * r0, y0, z + sb * r0], D = [x + cb * r1, y1, z + sb * r1], E = [x + ca * r1, y1, z + sa * r1];
        this.quad(key, col, B, A, E, D, Object.assign({}, o, { n: [n[1], n[0], n[0], n[1]] }));
      }
    }
  };
  Bag.prototype.disc = function (key, col, x, z, r, y, seg, r0) {
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2, A = [x + Math.cos(a) * r, y, z + Math.sin(a) * r], B = [x + Math.cos(b) * r, y, z + Math.sin(b) * r];
      if (r0) this.quad(key, col, B, A, [x + Math.cos(a) * r0, y, z + Math.sin(a) * r0], [x + Math.cos(b) * r0, y, z + Math.sin(b) * r0]); else this.tri(key, col, [x, y, z], B, A);
    }
  };
  // a bar of w by h from a to b (a ridge cap, a rail, a rafter)
  Bag.prototype.bar = function (key, col, a, b, w, h, o) {
    if (this.far && Math.min(w, h) < 0.3) return;
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 1e-3) return;
    let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz); if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
    const tx = (sz * dy) / L, ty = (sx * dz - sz * dx) / L, tz = (-sx * dy) / L, u = ty < 0 ? -1 : 1;
    const P = (q, s, t) => [q[0] + sx * s * w / 2 + tx * t * u * h / 2, q[1] + ty * t * u * h / 2, q[2] + sz * s * w / 2 + tz * t * u * h / 2];
    const A = [P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)], B = [P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1)], G = this.far ? null : this.bucket(key), n0 = G && G.n;
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (u < 0) this.quad(key, col, A[i], B[i], B[j], A[j], o); else this.quad(key, col, A[j], B[j], B[i], A[i], o); }
    if (u < 0) { this.quad(key, col, A[0], A[1], A[2], A[3], o); this.quad(key, col, B[3], B[2], B[1], B[0], o); } else { this.quad(key, col, A[3], A[2], A[1], A[0], o); this.quad(key, col, B[0], B[1], B[2], B[3], o); }
    if (G) G.R.push(n0, G.n, lookOf(col, o));
  };
  // a round (or, `flat`, a ribbon) section swept along a line of points: rad(t) its half width, t 0..1 on the way
  Bag.prototype.tube = function (key, col, pts, rad, seg, o) {
    o = o || {}; if (this.far) { let r = 0; for (let t = 0; t <= 1; t += 0.25) r = Math.max(r, rad(t)); if (r < 0.2) return; seg = Math.min(seg, 5); }
    const n = pts.length, k = o.flat || 1, V = (i) => new T.Vector3().fromArray(pts[o.closed ? (i + n) % n : clamp(i, 0, n - 1)]), R = [], q = new T.Vector3(); let side = null;
    for (let i = 0; i < n; i++) {
      const t = V(i + 1).sub(V(i - 1)).normalize(); if (!side) side = Math.abs(t.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0).cross(t); if (o.side) side = new T.Vector3().fromArray(o.side); side.addScaledVector(t, -side.dot(t)).normalize();
      const up = q.crossVectors(t, side).clone(), c = pts[i], w = rad(i / (o.closed ? n : n - 1)), L = [];
      for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), m = side.clone().multiplyScalar(x * k).addScaledVector(up, y).normalize(); L.push([[c[0] + side.x * x * w + up.x * y * w * k, c[1] + side.y * x * w + up.y * y * w * k, c[2] + side.z * x * w + up.z * y * w * k], [m.x, m.y, m.z]]); }
      R.push(L); side = side.clone();
    }
    for (let i = 0; i < (o.closed ? n : n - 1); i++) for (let j = 0; j < seg; j++) { const a = R[i][j], b = R[i][j + 1], c = R[(i + 1) % n][j + 1], d = R[(i + 1) % n][j]; this.quad(key, col, a[0], b[0], c[0], d[0], { n: [a[1], b[1], c[1], d[1]] }); }
    if (!o.closed) for (const [L, e] of [[R[0], 1], [R[n - 1], 0]]) for (let j = 1; j + 1 < seg; j++) e ? this.tri(key, col, L[0][0], L[j + 1][0], L[j][0]) : this.tri(key, col, L[0][0], L[j][0], L[j + 1][0]);
  };
  Bag.prototype.geo = function (key) {
    const B = this.b[key], g = new T.BufferGeometry(), n = B.n;
    g.setAttribute("position", new T.BufferAttribute(B.p.slice(0, n * 3), 3));
    g.setAttribute("normal", new T.BufferAttribute(B.q.slice(0, n * 3), 3, true));
    if (!this.far) g.setAttribute("uv", new T.BufferAttribute(B.u.slice(0, n * 2), 2));
    g.setAttribute("color", new T.BufferAttribute(B.c.slice(0, n * 3), 3, true));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  };
  M.Bag = Bag; M.matOf = matOf;

  /* ==================== THE SHELL'S OWN FACADE ====================
     Only what a shell must know of its walls: where the windows are and what
     they are framed in. The wall you see is laid over it (Block.clad). */
  if (C.registerFacade && C.HOUSE_PARTS) C.registerFacade("mansion", {
    label: "Mansion", maxStoreys: 4, structure: "masonry", window: "sash", crownsRoof: true, ownDoor: true,
    build(ctx, F) {
      const H = C.HOUSE_PARTS.begin(ctx, F), m = (ctx.dress && ctx.dress.M) || { wins: [], col: 0xe0d8c8 };
      F.windowFrame(ctx, m.frame != null ? m.frame : 0xefece4);
      H.publish({ body: m.col, trim: m.trimCol != null ? m.trimCol : m.col, roof: m.col, flat: true });
      if (m.door != null) H.doorColour(m.door);
      if (m.plate) ctx.__number = { t: m.plate, n: 0.12 };            // (the number hangs outside the door's case)
      for (const f of H.faces) {
        const holes = [];
        for (const w of m.wins) if (w.s === f.s) holes.push({ s: f.s, f: f, k: w.k, t: w.t, w: w.w, t0: w.t - w.w / 2, t1: w.t + w.w / 2, y0: w.y0, y1: w.y1 });
        for (let k = 0; k < H.ST; k++) { const w = m.wins.find((q) => q.s === f.s && q.k === k && q.style); F.windowStyle(ctx, f.s, k, (w && w.style) || m.style || "sash"); }
        if (f === H.df && H.doorHole()) holes.push(H.doorHole());
        H.skin(f, -0.2, H.rTop + H.PP, holes, m.col, 0.03);
        F.shut(ctx, f, -99, 99, 99);                   // (a wall drawn without a window has none)
      }
    },
  });

  /* ==================== ONE ESTATE, NEAR OR FAR ==================== */
  const NORM = { F: [0, -1], B: [0, 1], L: [-1, 0], R: [1, 0] };
  function Estate(rec, far) {
    this.rec = rec; this.far = !!far; this.g = new Bag(far); this.blocks = {};
    this.X = rec.x; this.Z = rec.z; this.q = ((rec.q || 0) % 4 + 4) % 4; this.ry = this.q * Math.PI / 2;
    this.c = Math.round(Math.cos(this.ry)); this.s = Math.round(Math.sin(this.ry));
    this.trees = []; this.pools = []; this.doors = []; this.gates = []; this.seats = []; this.lights = []; this.movers = []; this.stands = []; this.laid = []; this.paved = []; this.floors = []; this.isles = []; this.trails = [];
    if (!far) { this.K = new C.outskirts.Frame(rec.A.root, this.X, 0, this.Z, this.ry); }
  }
  const P = Estate.prototype;
  P.w = function (x, z) { return [this.X + x * this.c + z * this.s, this.Z - x * this.s + z * this.c]; };
  P.dir = function (nx, nz) { return [nx * this.c + nz * this.s, -nx * this.s + nz * this.c]; };
  P.yaw = function (nx, nz) { const d = this.dir(nx, nz); return Math.atan2(d[0], d[1]); };
  // a face of a block: which side of the shell it is, and which way its own coordinate runs there
  P.side = function (f) {
    const n = this.dir(NORM[f][0], NORM[f][1]), horiz = Math.abs(n[1]) > 0.5, a = f === "F" || f === "B" ? this.dir(1, 0) : this.dir(0, 1);
    return { s: horiz ? (n[1] < 0 ? 0 : 1) : n[0] < 0 ? 2 : 3, g: horiz ? a[0] : a[1] };
  };
  P.solid = function (x0, x1, z0, z1, y0, y1, o) { if (this.K) this.K.solid(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), y0, y1, o); };
  // (a balcony's floor runs in under the wall's facing, or there is a slit of nothing on its threshold)
  P.plat = function (x0, x1, z0, z1, top) { const e = top > 2 ? CLAD + 0.03 : 0; if (this.K) this.K.plat(Math.min(x0, x1) - e, Math.max(x0, x1) + e, Math.min(z0, z1) - e, Math.max(z0, z1) + e, top); };
  P.box = function (key, col, x0, x1, y0, y1, z0, z1, o) { this.g.box(key, col, x0, x1, y0, y1, z0, z1, o); if (o && o.solid) this.solid(x0, x1, z0, z1, y0, y1); if (o && o.plat) this.plat(x0, x1, z0, z1, y1); };
  // (about a middle: what furniture is thought of in)
  P.at = function (key, col, x, y, z, w, h, d, o) { this.box(key, col, x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, o); };
  P.lamp = function (x, y, z, w, h, o) {
    if (this.far) return;
    w = w || 0.2; h = h || 0.24; const G = this.g, c = o && o.cap;
    if (c == null) G.box("lamp", 0xffffff, x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - w / 2, z + w / 2, { skip: "" });
    else {
      // a lantern: a light in a cage of glass, four bars, a floor, a hipped roof and its knob
      const u = w / 2, y0 = y - h / 2, y1 = y + h / 2, t = Math.max(0.014, w * 0.06), r = u + 0.035 + w * 0.06, yr = y1 + 0.03 + w * 0.42, k = Math.min(0.09, w * 0.2);
      G.box("lamp", 0xffffff, x - k, x + k, y0 + h * 0.16, y0 + h * 0.62, z - k, z + k, { skip: "" }); this.at("paint", c, x, y0 + h * 0.08, z, k * 1.2, h * 0.16, k * 1.2);
      G.box("glass", 0xffffff, x - u + t / 2, x + u - t / 2, y0, y1, z - u + t / 2, z + u - t / 2, { skip: "tb" });
      for (const a of [-1, 1]) for (const b of [-1, 1]) this.at("paint", c, x + a * (u - t / 2), y, z + b * (u - t / 2), t, h, t, { skip: "" });
      this.at("paint", c, x, y0 - 0.02, z, w + 0.05, 0.04, w + 0.05, { skip: "" }); this.at("paint", c, x, y1 + 0.015, z, r * 2, 0.03, r * 2, { skip: "" });
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) G.face("paint", c, [x + a * r - b * r, y1 + 0.03, z + b * r + a * r], [x + a * r + b * r, y1 + 0.03, z + b * r - a * r], [x, yr, z], null, a, 0.8, b);
      this.at("paint", c, x, yr + 0.01, z, t * 2.2, t * 2.6, t * 2.2, { skip: "" });
    }
    if (!o || !o.dark) this.lights.push([x, y, z]);
  };

  /* ---- A BLOCK: one shell and what is laid on it ---- */
  function Block(E, id, o) {
    this.E = E; this.id = id; this.o = o; this.x = o.x; this.z = o.z; this.w = o.w; this.d = o.d; this.st = o.st || 1; this.fh = o.fh || 3.4;
    this.par = o.par != null ? o.par : 0.14; this.h = this.st * this.fh; this.top = this.h + this.par + 0.1;
    this.wins = []; this.ways = []; this.holes = []; this.b = null;
  }
  const Q = Block.prototype;
  // the half-length of a face, and its middle in the estate's frame
  Q.half = function (f) { return (f === "F" || f === "B" ? this.w : this.d) / 2; };
  Q.mid = function (f) { return f === "F" || f === "B" ? this.x : this.z; };
  // a box on a face: a along it (from the block's middle), o out from the wall
  Q.on = function (f, key, col, a0, a1, y0, y1, o0, o1, o) {
    const g = this.E.g, m = this.mid(f);
    if (f === "F") g.box(key, col, m + a0, m + a1, y0, y1, this.z - this.d / 2 - o1, this.z - this.d / 2 - o0, o);
    else if (f === "B") g.box(key, col, m + a0, m + a1, y0, y1, this.z + this.d / 2 + o0, this.z + this.d / 2 + o1, o);
    else if (f === "L") g.box(key, col, this.x - this.w / 2 - o1, this.x - this.w / 2 - o0, y0, y1, m + a0, m + a1, o);
    else g.box(key, col, this.x + this.w / 2 + o0, this.x + this.w / 2 + o1, y0, y1, m + a0, m + a1, o);
  };
  // a point on a face
  Q.pt = function (f, a, y, o) {
    const m = this.mid(f);
    return f === "F" ? [m + a, y, this.z - this.d / 2 - o] : f === "B" ? [m + a, y, this.z + this.d / 2 + o] : f === "L" ? [this.x - this.w / 2 - o, y, m + a] : [this.x + this.w / 2 + o, y, m + a];
  };
  // a flat piece of wall on a face, seen from outside
  Q.sheet = function (f, key, col, a0, a1, y0, y1, o, opt) {
    const flip = f === "F" || f === "R";
    const A = this.pt(f, flip ? a1 : a0, y0, o), B = this.pt(f, flip ? a0 : a1, y0, o), D = this.pt(f, flip ? a0 : a1, y1, o), E2 = this.pt(f, flip ? a1 : a0, y1, o);
    this.E.g.quad(key, col, A, B, D, E2, opt);
  };
  Q.poly = function (f, key, col, pts, o) {                // [[a, y] ...] counter-clockwise seen from outside at +a = left on F and R
    const V = pts.map((p) => this.pt(f, p[0], p[1], o)), flip = f === "F" || f === "R";
    for (let i = 1; i + 1 < V.length; i++) flip ? this.E.g.tri(key, col, V[0], V[i + 1], V[i]) : this.E.g.tri(key, col, V[0], V[i], V[i + 1]);
  };
  Q.stuff = function (f) { const w = (this.o.faces && this.o.faces[f]) || this.o.wall; return Array.isArray(w[0]) ? w : [[1e3, w[0], w[1]]]; };
  const CLAD = 0.045;
  function rects(a0, a1, y0, y1, holes) {
    const FO = C.facadeOpenings; if (FO && FO.solidRects) return FO.solidRects(a0, a1, y0, y1, holes);
    return [[a0, a1, y0, y1]];
  }
  // what is open, or lies against the next block, on a face
  Q.cut = function (f, pad) {
    const p = pad || 0, out = [];
    for (const h of this.holes) if (h.f === f) out.push({ a0: h.a0 - p, a1: h.a1 + p, y0: h.y0 - p, y1: h.y1 + p });
    for (const j of this.o.join || []) if (j[0] === f) out.push({ a0: j[1] - this.mid(f), a1: j[2] - this.mid(f), y0: -1, y1: j[3] });
    return out;
  };
  Q.clad = function () {
    this.clads = true;
    for (const f of ["F", "B", "L", "R"]) {
      const H = this.half(f) + CLAD, holes = this.cut(f), front = this.pt(f, 0, 0, CLAD), k = f === "F" || f === "B" ? 2 : 0; let y = -0.2;
      // (two blocks side by side with one front: each goes round its own corner, and the second as far as the first's)
      for (const id in this.E.blocks) {
        const b = this.E.blocks[id]; if (b === this || !b.clads || Math.abs(b.pt(f, 0, 0, CLAD)[k] - front[k]) > 0.004) continue;
        const m = b.mid(f) - this.mid(f), h = b.half(f) + CLAD, a0 = Math.max(-H, m - h), a1 = Math.min(H, m + h); if (a1 > a0 && a1 - a0 < 0.4) holes.push({ a0: a0, a1: a1, y0: -1, y1: b.top });
      }
      for (const [y1, key, col] of this.stuff(f)) {
        const yt = Math.min(y1, this.top); if (yt <= y) continue;
        for (const r of rects(-H, H, y, yt, holes)) this.sheet(f, key, col, r[0], r[1], r[2], r[3], CLAD, this.o.turn ? { turn: 1 } : null);
        y = yt;
      }
      if (this.E.far) continue;
      const [, key, col] = this.stuff(f)[0], dark = shade(col, 0.86), out = { F: "z", B: "Z", L: "x", R: "X" }[f];      // (the lining of an opening has no front: the wall's own sheet lies there)
      for (const h of this.holes) {
        if (h.f !== f || h.y0 < -0.3 && h.y1 < 0) continue;
        const y0 = Math.max(h.y0, 0.02);
        for (const s of [0, 1]) { const a = s ? h.a1 : h.a0; this.on(f, key, dark, a - (s ? 0 : 0.004), a + (s ? 0.004 : 0), y0, h.y1, -0.06, CLAD, { skip: "b" + out }); }
        this.on(f, key, shade(col, 0.7), h.a0, h.a1, h.y1 - 0.005, h.y1 + 0.004, -0.06, CLAD, { skip: "t" + out });
      }
    }
  };
  /* THE DRESSINGS OF A WINDOW. tr: { surround: [w, proj, hex], sill: [h, proj, hex],
     head: "flat" | "cornice" | "ped" | "key" | "jack", headCol, shut: hex, arch: true } */
  Q.dressWin = function (h, tr) {
    const f = h.f, on = (key, col, a0, a1, y0, y1, o0, o1, o) => this.on(f, key, col, a0, a1, y0, y1, o0, o1, o), W = h.a1 - h.a0, am = (h.a0 + h.a1) / 2, stone = tr.key || "paint";
    const S = tr.surround, sc = S ? S[2] : 0xe6e0d2, sw = S ? S[0] : 0, sp = S ? S[1] : 0.03;
    if (tr.arch) {
      const [, key, col] = this.stuff(f)[0], r = Math.min(W / 2, (h.y1 - h.y0) * 0.6), ys = h.y1 - r, n = PHONE ? 6 : 10, wall = tr.fill || [key, col];
      const arc = []; for (let i = 0; i <= n; i++) { const t = Math.PI * i / n; arc.push([am - Math.cos(t) * W / 2, ys + Math.sin(t) * r]); }
      for (const s of [0, 1]) for (let i = 0; i < n / 2; i++) {
        const p = s ? arc[n - i] : arc[i], q = s ? arc[n - i - 1] : arc[i + 1], c = [s ? h.a1 : h.a0, h.y1];
        this.poly(f, wall[0], wall[1], s ? [c, q, p] : [c, p, q], CLAD);
        this.poly(f, "paint", shade(wall[1], 0.6), s ? [c, q, p] : [c, p, q], -0.07);
      }
      if (S) for (let i = 0; i < n; i++) {
        const k = (sw + W / 2) / (W / 2), kr = (sw + r) / r, o = CLAD + sp, p = arc[i], q = arc[i + 1], pp = [am + (p[0] - am) * k, ys + (p[1] - ys) * kr], qq = [am + (q[0] - am) * k, ys + (q[1] - ys) * kr];
        this.poly(f, stone, sc, [p, q, qq, pp].reverse(), o);
        const e = (a, b) => { const A = this.pt(f, a[0], a[1], CLAD - 0.1), B = this.pt(f, b[0], b[1], CLAD - 0.1), c = this.pt(f, b[0], b[1], o), d = this.pt(f, a[0], a[1], o); this.E.g.quad(stone, shade(sc, 0.85), A, B, c, d); this.E.g.quad(stone, shade(sc, 0.85), d, c, B, A); };
        e(p, q); e(pp, qq);
      }
      if (S) for (const s of [-1, 1]) on(stone, sc, s < 0 ? h.a0 - sw : h.a1, s < 0 ? h.a0 : h.a1 + sw, Math.max(h.y0, 0.05), ys, 0, CLAD + sp);
    } else if (S) {
      for (const s of [-1, 1]) on(stone, sc, s < 0 ? h.a0 - sw : h.a1, s < 0 ? h.a0 : h.a1 + sw, Math.max(h.y0, 0.05), h.y1, 0, CLAD + sp);
      on(stone, sc, h.a0 - sw, h.a1 + sw, h.y1, h.y1 + sw * 1.1, 0, CLAD + sp);
    }
    const hy = h.y1 + (S && !tr.arch ? sw * 1.1 : 0), hc = tr.headCol != null ? tr.headCol : sc;
    if (tr.head === "cornice" || tr.head === "ped") {
      on(stone, hc, h.a0 - sw - 0.06, h.a1 + sw + 0.06, hy, hy + 0.13, 0, CLAD + 0.09); on(stone, hc, h.a0 - sw - 0.13, h.a1 + sw + 0.13, hy + 0.13, hy + 0.2, 0, CLAD + 0.17);
      if (tr.head === "ped") { const a0 = h.a0 - sw - 0.13, a1 = h.a1 + sw + 0.13, y = hy + 0.2, r = (a1 - a0) * 0.2; this.poly(f, stone, hc, [[a0, y], [am, y + r], [a1, y]], CLAD + 0.07); for (const s of [-1, 1]) { const p = this.pt(f, s < 0 ? a0 : a1, y + 0.03, CLAD + 0.06), q = this.pt(f, am, y + r + 0.03, CLAD + 0.06); this.E.g.bar(stone, hc, p, q, 0.22, 0.08); } }
    } else if (tr.head === "flat") on(stone, hc, h.a0 - sw - 0.1, h.a1 + sw + 0.1, hy, hy + 0.24, 0, CLAD + 0.04);
    else if (tr.head === "jack") { const y = h.y1; this.poly(f, "brick", tr.headCol != null ? tr.headCol : 0x9c5a44, [[h.a0 - 0.14, y + 0.3], [h.a1 + 0.14, y + 0.3], [h.a1, y], [h.a0, y]], CLAD + 0.012); }
    if (tr.head === "key" || tr.keystone) { const y = tr.arch ? h.y1 - 0.04 : hy - 0.02; on(stone, hc, am - 0.13, am + 0.13, y - 0.02, y + 0.3, 0, CLAD + (sp || 0.03) + 0.06); }
    if (tr.sill && h.y0 > 0.25) { const [sh, so, c] = tr.sill; on(stone, c, h.a0 - sw - 0.08, h.a1 + sw + 0.08, h.y0 - sh, h.y0, 0, CLAD + so); if (tr.apron) on(stone, sc, h.a0 - sw, h.a1 + sw, h.y0 - sh - 0.5, h.y0 - sh, 0, CLAD + 0.02); }
    if (tr.shut != null) {
      const w = Math.min(0.62, W / 2), y0 = h.y0 + 0.02, y1 = h.y1 - 0.02;
      for (const s of [-1, 1]) {
        const a = s < 0 ? h.a0 - sw - w - 0.03 : h.a1 + sw + 0.03;
        on("paint", tr.shut, a, a + w, y0, y1, CLAD + 0.012, CLAD + 0.05);
        if (!PHONE) for (let y = y0 + 0.14; y < y1 - 0.12; y += 0.09) if (Math.abs(y - (y0 + y1) / 2) > 0.08) on("paint", shade(tr.shut, 1.12), a + 0.06, a + w - 0.06, y, y + 0.05, CLAD + 0.05, CLAD + 0.064);
      }
    }
    if (tr.box) { on("paint", tr.box, h.a0 - 0.1, h.a1 + 0.1, h.y0 - 0.28, h.y0 - 0.04, CLAD, CLAD + 0.26); on("hedge", 0x4d6b3a, h.a0 - 0.06, h.a1 + 0.06, h.y0 - 0.06, h.y0 + 0.14, CLAD + 0.03, CLAD + 0.3); }
  };
  /* THE FRONT DOOR: what a house of this price has round the two leaves the shell hangs (1.64 by 2.27 m; none of this reaches into
     that). In rows from the door out: a jamb, a sidelight, the case; over it the transom, its head, what crowns it.
     o: { fr (jambs and glazing bars), key, col (the case), case (its width), side (a sidelight's width, 0: none), lights ("panes" |
          "lead" | "lattice" | "plain" | "panel"), low (the sidelight's timber below: its height), over (the height of what is over
          the door), head ("transom" | "fan" | "arch" | "gothic" | "panel" | "lattice"), wood (a timber panel's colour),
          order (pilasters), log (the case is of round timber), ent (an entablature's height), ped ("gable" | "round"), key1 (a keystone),
          hood (a label over it), lamps: [how far from the middle, how high], lampCol }                                       */
  const DW = 0.82, DH = 2.27;
  // how wide it may be, between the windows beside it: a sidelight's width and the case's, the width of the whole from the middle
  Q.portalFit = function (f, o) {
    const j = 0.09, inn = (s) => DW + j + (s ? s + 0.07 : 0); let free = o.max || 9, s = o.side || 0, c = o.case != null ? o.case : 0.24;
    for (const w of this.wins) if (w.f === f && w.y0 < DH) free = Math.min(free, Math.abs(w.a) - w.w / 2 - 0.16);
    if (inn(s) + c > free) { c = Math.max(0.12, Math.min(c, free - inn(s))); if (inn(s) + c > free) s = free - inn(0) - 0.07 - c; if (s < 0.2) { s = 0; c = Math.min(o.case != null ? o.case : 0.24, Math.max(0.12, free - inn(0))); } }
    return { side: s, cs: c, IN: inn(s), W: inn(s) + c };
  };
  Q.portal = function (f, o) {
    const E = this.E, G = E.g, n = NORM[f], c0 = CLAD - 0.01, fr = o.fr != null ? o.fr : 0xefece2, key = o.key || "paint", col = o.col != null ? o.col : fr, gl = o.glass != null ? o.glass : 0x2b373d;
    // (up to the sill of a window over it)
    const { side, cs, IN, W } = this.portalFit(f, o), j = 0.09; let top = o.top || 99; for (const w of this.wins) if (w.f === f && w.y0 >= DH && Math.abs(w.a) - w.w / 2 < W + 0.1) top = Math.min(top, w.y0 - 0.18);
    const ent = o.ent || 0, ped = o.ped ? W * (o.ped === "round" ? 0.3 : 0.36) : 0, over = Math.max(0, Math.min(o.over || 0, top - DH - 0.2 - ent - ped - (/fan|arch|gothic/.test(o.head) ? cs * 0.8 : 0))), y0 = DH + 0.1, y1 = y0 + over, on = (k, c, a0, a1, b0, b1, p0, p1, e) => this.on(f, k, c, a0, a1, b0, b1, p0, p1, e);
    if (E.far) { this.sheet(f, "paint", shade(o.door != null ? o.door : 0x4a3a2c, 0.8), -DW, DW, 0.12, DH, CLAD + 0.05); this.sheet(f, key, col, -W, W, DH, y1 + 0.1 + ent, CLAD + 0.05); for (const s of [-1, 1]) this.sheet(f, key, col, s < 0 ? -W : DW, s < 0 ? -DW : W, 0, DH, CLAD + 0.05); if (over) this.sheet(f, "paint", gl, -IN + 0.1, IN - 0.1, y0, y1, CLAD + 0.07, { k: 0.3 }); return; }
    const sky = { tint: (x, z, y) => (o.glass != null ? 0.55 : 0.22 + 0.16 * y) }, pane = (a0, a1, b0, b1) => this.sheet(f, "pane", gl, a0, a1, b0, b1, CLAD + 0.012, sky), bar = (a0, a1, b0, b1, p) => on("paint", fr, a0, a1, b0, b1, c0, CLAD + (p || 0.04), { skip: "" });
    // a slanting glazing bar, a hand inside the frame
    const lead = (a, b, w, c) => { const p = this.pt(f, a[0], a[1], CLAD + 0.024), q = this.pt(f, b[0], b[1], CLAD + 0.024); G.bar("paint", c != null ? c : fr, p, q, w, 0.02); };
    const lights = (a0, a1, b0, b1, kind) => {
      const w = a1 - a0, h = b1 - b0; if (w < 0.08 || h < 0.08) return;
      if (kind === "panel") { on("boards", o.wood, a0, a1, b0, b1, c0, CLAD + 0.03, { skip: "" }); return; }
      pane(a0, a1, b0, b1); if (kind === "plain") return;
      if (kind === "lead") { const d = 0.19, nx = Math.max(1, Math.round(w / d)), ny = Math.max(1, Math.round(h / (d * 1.4))), W1 = w / nx, H1 = h / ny; for (let i = 0; i < nx; i++) for (let k = 0; k < ny; k++) { const x = a0 + i * W1, y = b0 + k * H1; lead([x, y], [x + W1, y + H1], 0.014, 0x3b3f42); lead([x, y + H1], [x + W1, y], 0.014, 0x3b3f42); } return; }
      if (kind === "lattice") { const nx = Math.max(2, Math.round(w / 0.11)); for (let i = 1; i < nx; i++) bar(a0 + i * w / nx - 0.009, a0 + i * w / nx + 0.009, b0, b1, 0.03); const ny = Math.max(1, Math.round(h / 0.5)); for (let i = 1; i < ny; i++) bar(a0, a1, b0 + i * h / ny - 0.012, b0 + i * h / ny + 0.012, 0.034); return; }
      const nx = Math.max(1, Math.round(w / 0.42)), ny = Math.max(1, Math.round(h / 0.42)); for (let i = 1; i < nx; i++) bar(a0 + i * w / nx - 0.013, a0 + i * w / nx + 0.013, b0, b1, 0.032); for (let i = 1; i < ny; i++) bar(a0, a1, b0 + i * h / ny - 0.013, b0 + i * h / ny + 0.013, 0.032);
    };
    // the jambs, and a sidelight each side on its panelled foot
    for (const s of [-1, 1]) {
      const A = (a, b) => (s < 0 ? [-b, -a] : [a, b]), put = (k, c, a, b, h0, h1, p0, p1) => { const q = A(a, b); on(k, c, q[0], q[1], h0, h1, p0, p1, { skip: h0 < 0.05 ? "b" : "" }); };
      put("paint", fr, DW + 0.005, DW + j, 0, y0, c0, CLAD + 0.06);
      if (side) {
        const a = DW + j, b = a + side, lo = o.low != null ? o.low : 0.72, q = A(a, b);
        if (lo > 0.2) { put("paint", o.foot != null ? o.foot : fr, a, b, 0, lo, c0, CLAD + 0.03); put("paint", shade(o.foot != null ? o.foot : fr, 0.88), a + 0.06, b - 0.06, 0.24, lo - 0.1, c0, CLAD + 0.042); }
        bar(q[0], q[1], lo, lo + 0.06, 0.05); lights(q[0], q[1], lo + 0.06, DH, o.lights || "panes"); put("paint", fr, b, b + 0.07, 0, y0, c0, CLAD + 0.05);
      }
    }
    bar(-IN, IN, DH, y0, 0.07);
    // over the door
    const H = o.head || "transom", arched = /fan|arch|gothic/.test(H), curve = (r, a, k) => { const N = PHONE ? 10 : 18, L = []; for (let i = 0; i <= N; i++) { const t = Math.PI * i / N, u = -Math.cos(t); L.push([u * a, y0 + (H === "gothic" ? r * (0.62 * Math.pow(1 - Math.pow(Math.abs(u), 2.8), 0.5) + 0.38 * (1 - Math.abs(u))) : r * Math.sin(t)) + (k || 0)]); } return L; };
    let yt = y1;
    if (over > 0.15 && !arched) { lights(-IN + 0.02, IN - 0.02, y0, y1, H === "transom" ? o.lights || "panes" : H); if (H === "panel" && side) for (const s of [-1, 1]) on("paint", fr, s * (DW + j / 2) - 0.03, s * (DW + j / 2) + 0.03, y0, y1, c0, CLAD + 0.05); bar(-IN, IN, y1, y1 + 0.09, 0.07); yt = y1 + 0.09; }
    if (over > 0.15 && arched) {
      const a = IN, L = curve(over, a), M2 = curve(over + cs * 0.8, a + cs * 0.8), P3 = (p, q) => this.pt(f, p[0], p[1], q), oc = CLAD + (key === "paint" ? 0.07 : 0.1);
      if (ent) this.sheet(f, key, shade(col, 0.96), -W, W, y0, y1 + cs * 0.8 + 0.1, CLAD + 0.006);
      for (let i = 0; i + 1 < L.length; i++) {
        const p = L[i], q = L[i + 1], pp = M2[i], qq = M2[i + 1], sg = i < L.length / 2 ? -1 : 1, v = key === "paint" ? 1 : 0.9 + 0.16 * h01(i >> 1, this.x, 73);
        if (o.wood != null && H !== "fan") G.face("boards", o.wood, P3([0, y0], CLAD + 0.012), P3(p, CLAD + 0.012), P3(q, CLAD + 0.012), null, n[0], 0, n[1]); else G.face("pane", gl, P3([0, y0], CLAD + 0.012), P3(p, CLAD + 0.012), P3(q, CLAD + 0.012), null, n[0], 0, n[1], sky);
        G.face(key, shade(col, v), P3(p, oc), P3(q, oc), P3(qq, oc), P3(pp, oc), n[0], 0, n[1]);
        G.face(key, shade(col, 0.8), P3(p, c0), P3(q, c0), P3(q, oc), P3(p, oc), 0, -1, 0); G.face(key, shade(col, 0.94), P3(pp, c0), P3(qq, c0), P3(qq, oc), P3(pp, oc), X0(f, sg), 1, X1(f, sg));
      }
      // the bars of a fanlight run out from the middle, with a small half-round where they meet; an arch of wood is boarded
      if (o.wood == null || H === "fan") { const N = H === "gothic" ? 4 : 7; for (let i = 1; i < N; i++) { const e = L[Math.round(i / N * (L.length - 1))]; lead([e[0] * 0.24, y0 + (e[1] - y0) * 0.24], e, 0.026); } const S2 = L.map((p) => [p[0] * 0.24, y0 + (p[1] - y0) * 0.24]), S3 = L.map((p) => [p[0] * 0.66, y0 + (p[1] - y0) * 0.66]); for (const R of [S2, S3]) for (let i = 0; i + 1 < R.length; i++) lead(R[i], R[i + 1], 0.022); }
      yt = y1 + cs * 0.8;
      if (o.key1) { on(key, shade(col, 1.04), -0.13, 0.13, y1 - 0.06, y1 + cs * 0.8 + 0.12, c0, CLAD + 0.17, { skip: "" }); on(key, shade(col, 1.04), -0.17, 0.17, y1 + cs * 0.8 + 0.06, y1 + cs * 0.8 + 0.14, c0, CLAD + 0.2, { skip: "" }); }
      if (o.hood) { const R = curve(over + cs * 0.8 + 0.1, a + cs * 0.8 + 0.1), hc = shade(col, 0.9); for (let i = 0; i + 1 < R.length; i++) G.bar(key, hc, P3(R[i], CLAD + 0.08), P3(R[i + 1], CLAD + 0.08), 0.09, 0.14); for (const s of [-1, 1]) on(key, hc, s * (a + cs * 0.8 + 0.1) - 0.11, s * (a + cs * 0.8 + 0.1) + 0.11, y0 - 0.2, y0 + 0.02, c0, CLAD + 0.16, { skip: "" }); }
    }
    // the case up both sides
    const hc = arched && !ent ? y0 : yt;
    for (const s of [-1, 1]) {
      const m = s * (IN + cs / 2), h = cs / 2;
      if (o.log) { const p = this.pt(f, m, 0, CLAD + h * 0.8); G.lathe("logs", col, p[0], p[2], [[h * 1.05, 0], [h * 0.98, hc]], 12, { turn: 1 }); continue; }
      on(key, col, m - h, m + h, 0, hc, c0, CLAD + (o.order ? 0.1 : 0.07) + (arched && ent ? 0.01 : 0));      // (before the arch's own ring, which runs down behind it)
      if (o.order) { on(key, col, m - h - 0.03, m + h + 0.03, 0, 0.3, c0, CLAD + 0.14); on(key, col, m - h - 0.02, m + h + 0.02, hc - 0.19, hc - 0.15, c0, CLAD + 0.13, { skip: "" }); on(key, col, m - h - 0.035, m + h + 0.035, hc - 0.08, hc, c0, CLAD + 0.15, { skip: "" }); if (cs > 0.2) for (const k of [-1, 0, 1]) on(key, shade(col, 0.86), m + k * cs * 0.27 - 0.016, m + k * cs * 0.27 + 0.016, 0.42, hc - 0.28, CLAD + 0.095, CLAD + 0.117, { skip: "" }); }
    }
    if (o.log) { const p = this.pt(f, -W - 0.35, hc + cs * 0.52, CLAD + cs * 0.4), q = this.pt(f, W + 0.35, hc + cs * 0.52, CLAD + cs * 0.4); G.bar("logs", col, p, q, cs * 0.95, cs * 1.15); yt = hc + cs; }
    else if (!arched && !ent) { on(key, col, -W, W, yt, yt + cs, c0, CLAD + 0.07, { skip: "" }); on(key, shade(col, 1.03), -W - 0.05, W + 0.05, yt + cs, yt + cs + 0.06, c0, CLAD + 0.12, { skip: "" }); yt += cs + 0.06; }
    if (ent) {
      const e0 = Math.max(yt, arched ? y1 + 0.12 : yt), P1 = CLAD + 0.12; on(key, col, -W - 0.02, W + 0.02, e0, e0 + ent * 0.32, c0, P1, { skip: "" }); on(key, shade(col, 0.97), -W, W, e0 + ent * 0.32, e0 + ent * 0.66, c0, P1 - 0.02, { skip: "" });
      if (!PHONE) for (let a = -W + 0.02; a < W - 0.06; a += 0.13) on(key, col, a, a + 0.07, e0 + ent * 0.6, e0 + ent * 0.7, P1 - 0.03, P1 + 0.05, { skip: "" });
      on(key, col, -W - 0.08, W + 0.08, e0 + ent * 0.7, e0 + ent * 0.85, c0, P1 + 0.1, { skip: "" }); on(key, shade(col, 1.03), -W - 0.13, W + 0.13, e0 + ent * 0.85, e0 + ent, c0, P1 + 0.16, { skip: "" }); yt = e0 + ent;
      if (ped) {
        const a = W + 0.13, N = o.ped === "round" ? 12 : 2, L = []; for (let i = 0; i <= N; i++) { const u = -1 + 2 * i / N; L.push([u * a, yt + (o.ped === "round" ? ped * (Math.sqrt(1.9 - u * u) - Math.sqrt(0.9)) / (Math.sqrt(1.9) - Math.sqrt(0.9)) : ped * (1 - Math.abs(u)))]); }
        for (let i = 0; i < N; i++) { const A = this.pt(f, 0, yt, P1), B = this.pt(f, L[i][0], L[i][1], P1), C2 = this.pt(f, L[i + 1][0], L[i + 1][1], P1); G.face(key, shade(col, 0.95), A, B, C2, null, n[0], 0, n[1]); G.bar(key, col, this.pt(f, L[i][0], L[i][1] + 0.03, P1 + 0.02), this.pt(f, L[i + 1][0], L[i + 1][1] + 0.03, P1 + 0.02), 0.3, 0.1); }
      }
    }
    // a bell push, a mat, a lamp at each side
    { const s = this.pt(f, DW + j / 2 + 0.002, 1.32, CLAD + 0.065); E.at("paint", 0xb8903f, s[0], s[1], s[2], n[0] ? 0.02 : 0.055, 0.12, n[0] ? 0.055 : 0.02, { skip: "" }); }
    on("gravel", 0x9c7650, -0.62, 0.62, 0.13, 0.158, 0.3, 1.0);
    if (o.lamps) for (const s of [-1, 1]) {
      const [a, y, k] = o.lamps, w = 0.2 * (k || 1), p = this.pt(f, s * a, y, CLAD + 0.26), q = this.pt(f, s * a, y + w * 1.5, CLAD + 0.02), lc = o.lampCol != null ? o.lampCol : 0x23272a;
      on("paint", lc, s * a - 0.05, s * a + 0.05, y + w * 0.6, y + w * 2, c0, CLAD + 0.03, { skip: "" }); G.bar("paint", lc, q, [p[0], q[1] + 0.02, p[2]], 0.024, 0.024); G.bar("paint", lc, [p[0], y + w * 1.2, p[2]], [p[0], q[1] + 0.03, p[2]], 0.02, 0.02); E.lamp(p[0], y, p[2], w, w * 1.7, { cap: lc });
    }
  };
  // (which way the back of an arch looks, along the wall)
  const X0 = (f, s) => (f === "F" || f === "B" ? s * 0.6 : 0), X1 = (f, s) => (f === "F" || f === "B" ? 0 : s * 0.6);
  // a course round the block, broken where it is open: y0..y1, p out from the wall
  Q.belt = function (key, col, y0, y1, p, o) {
    if (y0 < 0.02) this.base = true;
    p = Math.max(p, CLAD + 0.015);                                   // (clear of the wall's own stuff: at 5 mm a painted foot flickered through it from the gate)
    for (const f of (o && o.faces) || ["F", "B", "L", "R"]) {
      const H = this.half(f) + p, cuts = this.cut(f, (o && o.gap) || 0).concat(this.front && f === (this.o.door || "F") ? [this.front] : []).filter((c) => c.y1 > y0 + 0.01 && c.y0 < y1 - 0.01).map((c) => ({ a0: c.a0, a1: c.a1, y0: y0 - 1, y1: y1 + 1 }));
      const ext = f === "F" || f === "B" ? H : this.half(f);
      for (const r of rects(-ext, ext, y0, y1, cuts)) this.on(f, key, col, r[0], r[1], y0, y1, o && o.o0 != null ? o.o0 : 0, p);
    }
  };
  // a cornice in steps [[h, p] ...] from y up
  Q.cornice = function (key, col, y, steps, o) { for (const [h, p] of steps) { this.belt(key, col, y, y + h, p, o); y += h; } return y; };
  Q.dentils = function (key, col, y, w, h, gap, p, o) {
    if (this.E.far) return;
    for (const f of (o && o.faces) || ["F", "B", "L", "R"]) { const H = this.half(f), n = Math.floor((2 * H) / (w + gap)), s = (2 * H) / n, cuts = this.cut(f); for (let i = 0; i < n; i++) { const a = -H + (i + 0.5) * s; if (cuts.some((c) => a > c.a0 - w && a < c.a1 + w && y < c.y1 && y + h > c.y0)) continue; this.on(f, key, col, a - w / 2, a + w / 2, y, y + h, CLAD, p); } }
  };
  Q.quoins = function (key, col, y0, y1, h, len, p, o) {
    if (this.E.far) return;
    const n = Math.round((y1 - y0) / h), hh = (y1 - y0) / n;
    for (const f of (o && o.faces) || ["F", "B", "L", "R"]) for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const side = f === "F" || f === "B", l = (i % 2 === (side ? 0 : 1)) ? len : len * 0.62, H = this.half(f) + (side ? CLAD + p : CLAD), y = y0 + i * hh;
      if (this.cut(f).some((c) => c.y1 > y && c.y0 < y + hh && (s < 0 ? c.a0 < -H + l : c.a1 > H - l))) continue;
      this.on(f, key, col, s < 0 ? -H : H - l, s < 0 ? -H + l : H, y + 0.012, y + hh - 0.012, 0, CLAD + p);
    }
  };
  Q.pilaster = function (f, a, key, col, w, y0, y1, p) {
    this.on(f, key, col, a - w / 2, a + w / 2, y0 + 0.25, y1 - 0.3, 0, p);
    this.on(f, key, col, a - w / 2 - 0.07, a + w / 2 + 0.07, y0, y0 + 0.25, 0, p + 0.06);
    this.on(f, key, col, a - w / 2 - 0.04, a + w / 2 + 0.04, y1 - 0.3, y1 - 0.2, 0, p + 0.04); this.on(f, key, col, a - w / 2 - 0.1, a + w / 2 + 0.1, y1 - 0.2, y1, 0, p + 0.09);
  };
  // timbers on a face: posts at a[], rails at y[], braces [[a0,y0,a1,y1]...]
  Q.timber = function (f, col, posts, rails, braces, w, p) {
    w = w || 0.2; p = p || 0.05; const cuts = this.cut(f), H = this.half(f);
    const clear = (a0, a1, y0, y1) => rects(a0, a1, y0, y1, cuts.filter((c) => c.a1 > a0 && c.a0 < a1 && c.y1 > y0 && c.y0 < y1));
    for (const [a, y0, y1] of posts) for (const r of clear(a - w / 2, a + w / 2, y0, y1)) this.on(f, "paint", col, r[0], r[1], r[2], r[3], 0, CLAD + p);
    for (const [y, a0, a1] of rails) for (const r of clear(a0 == null ? -H : a0, a1 == null ? H : a1, y - w / 2, y + w / 2)) this.on(f, "paint", col, r[0], r[1], r[2], r[3], 0, CLAD + p + 0.006);
    for (const [a0, y0, a1, y1] of braces || []) this.E.g.bar("paint", col, this.pt(f, a0, y0, CLAD + p / 2), this.pt(f, a1, y1, CLAD + p / 2), p, w * 0.86, null);
  };

  /* THE MASSING, SAID ONCE: this.set = { id: { x, z, w, d, st, fh } }, this.links = [[a, b, storey, along, width, height, leaf, colour] ...].
     What two blocks have in common follows from it: where one's wall is another's, no stuff is laid; a link is a doorway in both. */
  const OPP = { F: "B", B: "F", L: "R", R: "L" };
  function meet(a, b) {                                          // the face of a that b stands against, and how far along
    const ax = [a.x - a.w / 2, a.x + a.w / 2], az = [a.z - a.d / 2, a.z + a.d / 2], bx = [b.x - b.w / 2, b.x + b.w / 2], bz = [b.z - b.d / 2, b.z + b.d / 2], near = (p, q) => Math.abs(p - q) < 0.12;
    const ox = [Math.max(ax[0], bx[0]), Math.min(ax[1], bx[1])], oz = [Math.max(az[0], bz[0]), Math.min(az[1], bz[1])];
    if (ox[1] - ox[0] > 0.4) { if (near(az[0], bz[1])) return ["F", ox[0], ox[1]]; if (near(az[1], bz[0])) return ["B", ox[0], ox[1]]; }
    if (oz[1] - oz[0] > 0.4) { if (near(ax[0], bx[1])) return ["L", oz[0], oz[1]]; if (near(ax[1], bx[0])) return ["R", oz[0], oz[1]]; }
    return null;
  }
  // (a door the design says nothing of: a plain case and a light over it)
  const PLAIN = { case: 0.15, over: 0.34, head: "transom" };
  P.block = function* (id, o) {
    const E = this, S = E.set || {}, rec = E.rec; o = Object.assign({}, S[id], o);
    const top = (q) => (q.st || 1) * (q.fh || 3.4) + (q.par != null ? q.par : 0.14) + 0.1;
    if (S[id]) {
      o.join = (o.join || []).slice(); o.ways = (o.ways || []).slice();
      for (const k in S) { const m = k !== id && meet(S[id], S[k]); if (m) o.join.push([m[0], m[1], m[2], top(S[k])]); }
      for (const [a, b, k, at, w, h, leaf, col] of E.links || []) if (a === id || b === id) { const m = meet(S[a], S[b]); if (!m) { console.warn("[mansions] " + rec.id + ": " + a + " and " + b + " do not touch"); continue; } o.ways.push([a === id ? m[0] : OPP[m[0]], k, at, w, h, a === id ? leaf : null, col]); }
    }
    const B = E.blocks[id] = new Block(E, id, o);
    const H = {
      B: B,
      at(f, k, a, w, sill, head, e) { B.wins.push(Object.assign({ f: f, k: k, a: a - B.mid(f), w: w, y0: Math.max(k * B.fh + sill, k * B.fh + 0.31), y1: Math.min(k * B.fh + head, (k + 1) * B.fh - 0.31) }, e)); },
      // n windows evenly between a0 and a1 (the estate's coordinates along the face)
      row(f, k, n, a0, a1, w, sill, head, e) { for (let i = 0; i < n; i++) H.at(f, k, n === 1 ? (a0 + a1) / 2 : a0 + (a1 - a0) * i / (n - 1), w, sill, head, e); },
    };
    if (o.win) o.win(H, B);
    // [face, storey, along, width, height, leaf, colour]
    for (const q of o.ways || []) B.ways.push({ f: q[0], k: q[1], a: q[2] - B.mid(q[0]), w: q[3], h: q[4] || 2.25, leaf: q[5] || null, col: q[6] });
    const clash = (w) => B.ways.some((q) => q.f === w.f && q.k === w.k && Math.abs(q.a - w.a) < (q.w + w.w) / 2 + 0.25) || (w.f === o.door && w.k === 0 && Math.abs(w.a) < 0.8 + w.w / 2 + 0.72);
    B.wins = B.wins.filter((w) => !clash(w));
    if (E.far) {
      for (const w of B.wins) { B.sheet(w.f, "glow", 0xffffff, w.a - w.w / 2, w.a + w.w / 2, w.y0, w.y1, CLAD + 0.05, { k: 0.45 + 0.55 * h01(B.x + w.a, B.z + w.y0, 71), tint: (x, z, y) => 0.7 + 0.6 * (y - w.y0) / (w.y1 - w.y0) }); }        // (the sky in the upper panes)
      for (const w of B.ways) if (w.leaf === "glass") B.sheet(w.f, "glow", 0xffffff, w.a - w.w / 2, w.a + w.w / 2, w.k * B.fh + 0.1, w.k * B.fh + w.h, CLAD + 0.05);
      B.portal(o.door || "F", Object.assign({ door: o.doorCol }, PLAIN, o.portal));
      B.clad(); if (o.flat) { const y = B.h + 0.02; E.g.box("paint", o.flat, B.x - B.w / 2, B.x + B.w / 2, y - 0.3, y, B.z - B.d / 2, B.z + B.d / 2, { skip: "b" }); }
      return B;
    }
    const c = E.w(o.x, o.z), odd = E.q % 2, w = odd ? o.d : o.w, d = odd ? o.w : o.d, ds = E.side(o.door || "F").s;
    const face = {}; for (const f of ["F", "B", "L", "R"]) face[f] = E.side(f);
    const kind = B.stuff("F")[0];
    const front = o.door || "F", door = Object.assign({}, PLAIN, o.portal), wide = B.portalFit(front, door).W;
    B.front = { a0: -wide, a1: wide, y0: -1, y1: DH + 0.1 };                 // (no plinth runs across it)
    const opts = { facade: "office", house: true, ownFace: true, keepPlanes: true, stairs: false, retail: false, fh: B.fh, parapet: B.par, glassKind: "clear",
      dress: { style: "mansion", M: { col: kind[2], frame: o.frame, style: o.style, door: o.doorCol != null ? shade(o.doorCol, 0.45) : null, trimCol: o.trimCol, plate: door.plate || wide + 0.32,
        wins: B.wins.map((q) => ({ s: face[q.f].s, k: q.k, t: q.a * face[q.f].g, w: q.w, y0: q.y0, y1: q.y1, style: q.style })) } },
      ways: B.ways.map((q) => ({ s: face[q.f].s, k: q.k, t: q.a * face[q.f].g, w: q.w, h: q.h, leaf: q.leaf, col: q.col })),
      party: o.party ? o.party.map((f) => face[f].s) : undefined };
    const root = rec.A.root, args = [root, c[0], c[1], w, d, B.st, kind[2], ds, opts];
    let b;
    if (C.cityMakeBuilding.steps) { const it = C.cityMakeBuilding.steps.apply(null, args); let r = it.next(); while (!r.done) { yield; r = it.next(); } b = r.value; } else b = C.cityMakeBuilding.apply(null, args);
    if (!b) return B;
    B.b = b; b.name = o.name || rec.name; b.mansion = rec.id;
    { const u = Math.cos(E.ry), v = Math.sin(E.ry), X = (b.ox || 0) - E.X, Z = (b.oz || 0) - E.Z, L = E.shells || (E.shells = []);
      for (const q of b.fixedPlanes || []) { const x0 = (q[0] + X) * u - (q[4] + Z) * v, x1 = (q[1] + X) * u - (q[5] + Z) * v, z0 = (q[0] + X) * v + (q[4] + Z) * u, z1 = (q[1] + X) * v + (q[5] + Z) * u; L.push([Math.min(x0, x1), Math.max(x0, x1), q[2], q[3], Math.min(z0, z1), Math.max(z0, z1)]); }
      b.fixedPlanes = null; }
    const inv = {}; for (const f in face) inv[face[f].s] = [f, face[f].g];
    const hole = (s, t0, t1, y0, y1, e) => { const [f, g] = inv[s]; B.holes.push(Object.assign({ f: f, a0: Math.min(t0 * g, t1 * g), a1: Math.max(t0 * g, t1 * g), y0: y0, y1: y1 }, e)); };
    for (const p of b.openings || []) hole(p.s, p.t0, p.t1, p.y0, p.y1, { win: true, k: p.k });
    for (const p of b.ways || []) hole(p.s, p.t0, p.t1, p.k * B.fh - (p.k ? 0 : 1), p.k * B.fh + p.h, { way: p, k: p.k });
    hole(ds, -0.82, 0.82, -1, (o.doorTop || 2.25) + 0.02, { door: true, k: 0 });
    B.clad();
    for (const h of B.holes) {
      if (h.door || h.way && !h.way.leaf) continue;
      const w = B.wins.find((q) => q.f === h.f && q.k === h.k && Math.abs(q.a - (h.a0 + h.a1) / 2) < 0.6), tr = Object.assign({}, o.trim, h.way ? o.wayTrim : null, w && w.trim);
      B.dressWin(h, h.way ? Object.assign(tr, { sill: null, shut: null, box: null }) : tr);
    }
    B.portal(front, door);
    yield;
    if (o.rooms && C.cityHouse && C.cityHouse.furnish) {
      let lot = rec.lot;
      if (!o.main) lot = { cx: c[0], cz: c[1], i: rec.lot.i, j: 90 + Object.keys(E.blocks).length, w: w + 2, d: d + 2, wealth: 1, building: b, kind: "estate", outskirtsId: rec.lot.outskirtsId + ":" + id, private: true, estateOf: rec.lot };
      lot.ownPlan = (plan, X) => layRooms(E, B, o.rooms, plan, X);
      E.lots = E.lots || []; E.lots.push([lot, b]);
      if (!o.main) C.cityHouse.furnish(b, lot);
    }
    yield;
    return B;
  };

  /* ==================== THE ROOMS ====================
     rooms: { ceil: [m, ...], r: [[storey, type, x0, x1, z0, z1, extra] ...],
              d: [[storey, x, z, w, label, extra] ...], stair: { x0, x1, z0, z1, wall: "L" | "R" ... } }
     in the estate's frame, on the middles of the partitions; the walls are
     what lies between two rooms, the doors are points on them. A partition
     that would meet an outer wall at a window moves to the pier beside it. */
  function layRooms(E, B, R, plan, X) {
    const F = plan.F, h = X.PW / 2, L = (x, z) => { const u = x - B.x, v = z - B.z, a = u * E.c + v * E.s, b = -u * E.s + v * E.c; return [F.dOf(a, b), F.tOf(a, b)]; };
    const edge = (v, lo, hi) => (v < lo + 0.6 ? lo : v > hi - 0.6 ? hi : v), S = plan.st > 1 && R.stair;
    let ST = null;
    if (S) {
      const a = L(S.x0, S.z0), b = L(S.x1, S.z1), wl = L(S.wall[0], S.wall[1]);        // (a point on the side of the wall it runs along)
      const ex = (v) => (v < F.tLo + 0.35 ? F.tLo : v > F.tHi - 0.35 ? F.tHi : v), t0 = Math.min(a[1], b[1]), t1 = Math.max(a[1], b[1]), dT = Math.max(a[0], b[0]), rise = plan.tops[1] - plan.tops[0], n = Math.max(3, Math.round(rise / 0.172)), g = clamp((dT - Math.min(a[0], b[0])) / (n - 1), 0.25, 0.31);
      ST = { lane: [ex(t0), ex(t1)], open: wl[1] < (t0 + t1) / 2 ? 1 : -1, dS: dT - (n - 1) * g, dT: dT, g: g, n: n };
    }
    plan.g = { hLo: -1, hHi: 1, fD: F.D }; plan.manner = E.rec.D.manner;
    plan.floors.forEach((fl, k) => { const c = R.ceil && (R.ceil[k] || R.ceil[R.ceil.length - 1]); if (c) { fl.ceilH = Math.min(c, plan.tops[k + 1] - 0.2 - plan.tops[k] - 0.06); fl.ceil = fl.y + fl.ceilH; } });
    for (const fl of plan.floors) {
      const k = fl.k, rows = R.r.filter((q) => q[0] === k), rs = [];
      for (const q of rows) { const a = L(q[2], q[4]), b = L(q[3], q[5]); rs.push({ q: q, d0: edge(Math.min(a[0], b[0]), 0, F.D), d1: edge(Math.max(a[0], b[0]), 0, F.D), t0: edge(Math.min(a[1], b[1]), F.tLo, F.tHi), t1: edge(Math.max(a[1], b[1]), F.tLo, F.tHi) }); }
      // the partitions that meet an outer wall keep off its windows
      const snap = (key, lo, hi, w0, w1, p, q) => {
        const seen = new Map();
        for (const r of rs) for (const e of [key + "0", key + "1"]) {
          const v = r[e]; if (v < lo + 0.01 || v > hi - 0.01) continue;
          const id = Math.round(v * 50), walls = seen.get(id) || new Set(); if (r[p + "0"] < q[0] + 0.01) walls.add(w0); if (r[p + "1"] > q[1] - 0.01) walls.add(w1); seen.set(id, walls);
        }
        for (const [id, walls] of seen) {
          if (!walls.size) continue;
          // (half a metre at the most, not onto the stair or its head, and no way through the house narrower than 1.2 m)
          const v = id / 50, mine = rs.filter((r) => Math.round(r[key + "0"] * 50) === id || Math.round(r[key + "1"] * 50) === id), over = ST && mine.some((r) => r[p + "0"] < (p === "t" ? ST.lane[1] : ST.dT) && r[p + "1"] > (p === "t" ? ST.lane[0] : ST.dS));
          const beside = over && key === "t" && Math.min(Math.abs(v - ST.lane[0]), Math.abs(v - ST.lane[1])) < 0.35;
          const fits = (s) => !beside && !(over && (key === "t" ? s > ST.lane[0] - h && s < ST.lane[1] + h : s > ST.dS - 0.95 && s < ST.dT + 0.95 + h)) && mine.every((r) => { const q0 = r[key + "0"], q1 = r[key + "1"], w = q1 - q0; return (Math.round(q0 * 50) === id ? q1 - s : s - q0) >= Math.min(1.2 + X.PW, w); });
          const clear = (s) => !plan.wins.some((q) => walls.has(q.wall) && q.k === k && s + h + 0.07 > q.a0 && s - h - 0.07 < q.a1);
          let s = v; for (let i = 0; i < 10 && !clear(s); i++) { const q = [v - i * 0.05, v + i * 0.05].find((u) => clear(u) && fits(u)); if (q != null) s = q; }
          if (!clear(s)) { const q = plan.wins.find((q) => walls.has(q.wall) && q.k === k && s + h + 0.07 > q.a0 && s - h - 0.07 < q.a1), at = (e) => { const c = key === "d" ? F.P(e, 0) : F.P(0, e), z = key === "d" === (B.o.door === "L" || B.o.door === "R"); return (z ? B.x + c.x * E.c - c.z * E.s : B.z + c.x * E.s + c.z * E.c).toFixed(2); }; console.warn("[mansions] " + E.rec.id + "/" + B.id + ": a partition ends in a window, storey " + k + (key === "d" === (B.o.door === "L" || B.o.door === "R") ? " x " : " z ") + at(v) + ", the window " + q.wall + " " + at(q.a0) + " to " + at(q.a1)); continue; }
          for (const r of mine) for (const e of [key + "0", key + "1"]) if (Math.round(r[e] * 50) === id) r[e] = s;
        }
      };
      snap("d", 0, F.D, "lo", "hi", "t", [F.tLo, F.tHi]); snap("t", F.tLo, F.tHi, "front", "back", "d", [0, F.D]);
      const lines = [];                                      // { across, at, from, to, side rooms }
      for (const r of rs) {
        const o = Object.assign({}, r.q[6]); if (o.cor) delete o.cor;
        const inn = (v, lo, hi, s) => (v < lo + 0.01 || v > hi - 0.01 ? v : v + s * h);
        r.room = X.room(plan, k, r.q[1], inn(r.d0, 0, F.D, 1), inn(r.d1, 0, F.D, -1), inn(r.t0, F.tLo, F.tHi, 1), inn(r.t1, F.tLo, F.tHi, -1), o);
        for (const [across, at, a, b, lo, hi] of [[true, r.d0, r.t0, r.t1, 0, F.D], [true, r.d1, r.t0, r.t1, 0, F.D], [false, r.t0, r.d0, r.d1, F.tLo, F.tHi], [false, r.t1, r.d0, r.d1, F.tLo, F.tHi]]) if (at > lo + 0.01 && at < hi - 0.01) lines.push([across, at, a, b]);
      }
      const segs = [];
      for (const across of [true, false]) {
        const by = new Map(); for (const l of lines) if (l[0] === across) { const id = Math.round(l[1] * 100); by.has(id) || by.set(id, []); by.get(id).push(l); }
        for (const list of by.values()) { list.sort((a, b) => a[2] - b[2]); let cur = null; for (const l of list) { if (cur && l[2] <= cur.to + 0.02) cur.to = Math.max(cur.to, l[3]); else segs.push(cur = { across: across, at: l[1], from: l[2], to: l[3], gaps: [] }); } }
      }
      const outer = (s) => (s.across ? [F.tLo, F.tHi] : [0, F.D]);
      for (const s of segs) {
        const [lo, hi] = outer(s), meets = (v) => segs.some((q) => q.across !== s.across && Math.abs(q.at - v) < 0.02 && q.from < s.at + 0.02 && q.to > s.at - 0.02);
        s.f0 = s.from; s.t0 = s.to;
        if (s.from > lo + 0.01 && meets(s.from)) s.f0 += s.across ? -h : h;
        if (s.to < hi - 0.01 && meets(s.to)) s.t0 += s.across ? h : -h;
        // (a wall that runs on through a crossing one: the along ones give way)
      }
      for (const q of R.d || []) {
        if (q[0] !== k) continue;
        const p = L(q[1], q[2]), o = q[5] || {}; let best = null, bd = 1.3;
        for (const s of segs) { const off = Math.abs((s.across ? p[0] : p[1]) - s.at), c = s.across ? p[1] : p[0]; if (off < bd && c > s.from - 0.1 && c < s.to + 0.1) { bd = off; best = s; } }
        if (!best) { if (window.console) console.warn("[mansions] " + E.rec.id + "/" + B.id + ": no wall for a door at", q[1], q[2], "storey", k); continue; }
        const s = best, w = q[3] || X.DOOR_W, leaf = !o.open && w < 1.3, c = clamp(s.across ? p[1] : p[0], s.from + w / 2 + h + 0.06, s.to - w / 2 - h - 0.06);
        const sides = [-1, 1].map((e) => rs.find((r) => (s.across ? Math.abs((e < 0 ? r.d1 : r.d0) - s.at) < 0.02 && r.t0 < c && r.t1 > c : Math.abs((e < 0 ? r.t1 : r.t0) - s.at) < 0.02 && r.d0 < c && r.d1 > c)));
        // a leaf swings into the smaller room
        const area = (r) => (r ? (/hall|landing|corridor/.test(r.q[1]) ? 1e4 : 0) + (r.d1 - r.d0) * (r.t1 - r.t0) : 1e5), into = o.into || (area(sides[0]) < area(sides[1]) ? -1 : 1);
        s.gaps.push({ c: c, w: w, h: leaf ? X.DOOR_H : Math.min(o.h || 2.5, fl.ceilH - 0.05), door: leaf, hinge: o.hinge || 1, side: into, label: q[4] || "the door" });
        const nm = s.across ? ["back", "front"] : ["hi", "lo"];
        sides.forEach((r, i) => { if (r) r.room.doors.push({ wall: nm[i], a: c, w: w, leaf: leaf && (i ? 1 : -1) === into }); });
      }
      for (const s of segs) { s.gaps.sort((a, b) => a.c - b.c); fl.walls.push({ across: s.across, at: s.at, from: s.f0, to: s.t0, gaps: s.gaps }); }
      // the doorways in the outer walls are doors of the room they open in
      const ways = plan.wins.filter((q) => q.out && q.k === k).concat(k === 0 ? [{ wall: "front", a0: -0.8, a1: 0.8 }] : []);
      for (const q of ways) for (const r of rs) {
        const c = (q.a0 + q.a1) / 2, on = q.wall === "front" ? r.d0 < 0.01 : q.wall === "back" ? r.d1 > F.D - 0.01 : q.wall === "lo" ? r.t0 < F.tLo + 0.01 : r.t1 > F.tHi - 0.01, a = q.wall === "front" || q.wall === "back" ? [r.t0, r.t1] : [r.d0, r.d1];
        if (on && c > a[0] && c < a[1]) r.room.doors.push({ wall: q.wall, a: c, w: q.a1 - q.a0, leaf: q.a1 - q.a0 < 1.3 });
      }
    }
    if (ST) {
      const lane = ST.lane, open = ST.open, dS = ST.dS, dT = ST.dT;
      plan.s = open; plan.stair = { lane: lane, inner: open > 0 ? lane[1] : lane[0], wall: open > 0 ? lane[0] : lane[1], open: open, dS: dS, dT: dT, g: ST.g, n: ST.n, flights: [] };
      for (let k = 0; k < plan.st - 1; k++) plan.stair.flights.push({ k: k, y0: plan.tops[k], y1: plan.tops[k + 1], rise: (plan.tops[k + 1] - plan.tops[k]) / ST.n });
      Object.assign(plan.g, { lane: lane, dS: dS, dT: dT });
      for (const fl of plan.floors) for (const r of fl.rooms) if (/^(hall|landing)$/.test(r.type) && r.t0 < lane[1] && r.t1 > lane[0]) { r._stairs = true; if (fl.k === 0) Object.assign(plan.g, { hLo: r.t0, hHi: r.t1 }); }
      // nothing stands in the ways round a stair that are only as wide as a way: before its foot, past its head, along its open side
      const a0 = Math.min(lane[0], open > 0 ? 1e9 : lane[0] - 0.95), a1 = open > 0 ? lane[1] + 0.95 : lane[1], in0 = open > 0 ? lane[1] : lane[0];
      for (const fl of plan.floors) for (const r of fl.rooms) if (r._stairs) {
        const strip = (wall, wide, most, lo, hi) => { if (wide < most && hi > lo) r.doors.push({ wall: wall, a: (lo + hi) / 2, w: hi - lo, leaf: false }); };
        strip("front", dS - r.d0, 1.9, Math.max(a0, r.t0), Math.min(a1, r.t1)); strip("back", r.d1 - dT, 1.9, Math.max(a0, r.t0), Math.min(a1, r.t1)); strip(open > 0 ? "hi" : "lo", open > 0 ? r.t1 - in0 : in0 - r.t0, 1.5, Math.max(dS - 0.4, r.d0), Math.min(dT + 0.4, r.d1));
      }
    }
    homeSpots(plan, B);
    return true;
  }
  /* the safe, the wardrobe and the rack: a stretch of plain wall in the room each belongs in (fd, ft: into
     that wall). Every wing says the best it has and
     how good that is (rank), the furniture keeps clear of it, and the house takes the best of all its wings: M.spot */
  function homeSpots(plan, B) {
    const find = (re) => { for (const fl of plan.floors) for (const r of fl.rooms) if (re.test(r.type)) return r; return null; };
    const wall = (r, len, deep, us) => {
      for (const w of ["back", "lo", "hi", "front"]) {
        const across = w === "front" || w === "back", a0 = across ? r.t0 : r.d0, a1 = across ? r.t1 : r.d1;
        for (const u of us || [0.5, 0.25, 0.75, 0.12, 0.88]) {
          const c = clamp(a0 + (a1 - a0) * u, a0 + len / 2 + 0.05, a1 - len / 2 - 0.05);
          if (r.doors.some((q) => q.wall === w && Math.abs(q.a - c) < (q.w + len) / 2 + 0.15)) continue;
          if (r.ext[w] && plan.wins.some((q) => q.wall === w && q.k === r.k && q.a1 > c - len / 2 - 0.05 && q.a0 < c + len / 2 + 0.05)) continue;
          const n = w === "front" ? [-1, 0] : w === "back" ? [1, 0] : w === "lo" ? [0, -1] : [0, 1], o = deep / 2 + 0.02;
          const d = across ? (w === "front" ? r.d0 + o : r.d1 - o) : c, t = across ? c : w === "lo" ? r.t0 + o : r.t1 - o, hd = (across ? deep : len) / 2, ht = (across ? len : deep) / 2;
          // (and the metre of floor inside every door is for going in by: a wardrobe round the corner of one shut a bedroom off)
          if (r.doors.some((q) => { const f = q.wall === "front" || q.wall === "back", m = q.w / 2 + 0.1, u0 = f ? (q.wall === "front" ? r.d0 : r.d1 - 1) : q.a - m, u1 = f ? u0 + 1 : q.a + m, v0 = f ? q.a - m : q.wall === "lo" ? r.t0 : r.t1 - 1, v1 = f ? q.a + m : v0 + 1; return d + hd > u0 && d - hd < u1 && t + ht > v0 && t - ht < v1; })) continue;
          return { k: r.k, room: r, d: d, t: t, fd: n[0], ft: n[1] };
        }
      }
      return null;
    };
    const wing = B && B.id !== "main" ? 0.5 : 0, any = (list, len, deep, us) => { for (const [i, re] of list.entries()) { const r = find(re), s = r && wall(r, len, deep, us); if (s) { s.rank = i + wing; return s; } } return null; };
    plan.spots = {}; const S = plan.spots, a = any([/^den$|^library$|^study$|^bookroom$/, /^wardrobe$|^dress$/, /^master$|^bed$/, /^cards$|^games$|^lounge$|^living$|^greathall$/], 0.8, 0.8, [0.02, 0.98, 0.15, 0.85, 0.5])      // (in a corner: the desk has the middle)
     , b = any([/^wardrobe$|^dress$/, /^master$/, /^bed$/], 1.2, 0.62), c = any([/^guns$/, /^den$|^library$|^study$|^bookroom$/, /^games$|^cards$/, /^lounge$|^greathall$/], 1.3, 0.56);
    if (a) S.safe = a; if (b) S.wardrobe = b; if (c) S.rack = c;
  }
  // where a great house keeps it, whichever wing that is: { x, y, z, fx, fz } (city/house_plan.js spot)
  M.spot = (lot, what) => {
    const E = lot && lot.building && M.built.get(lot.building.mansion); if (!E || E.down) return null; let best = null, rk = 1e9;
    for (const [, b] of E.lots || []) { const s = b && b._house && b._house.spots && b._house.spots[what]; if (s && s.rank < rk) { rk = s.rank; best = b; } }
    return best && C.cityHouse.spotOf(best, what);
  };

  /* ==================== ROOFS ====================
     Each is a slab with a thickness, its underside resting on the wall head at
     `y`; a wing's ridge run into the main slope makes the valley. */
  // four corners in any order round, turned to face the way (nx, ny, nz)
  Bag.prototype.face = function (key, col, a, b, c, d, nx, ny, nz, o) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], e = c, vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    const k = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    if (d) k >= 0 ? this.quad(key, col, a, b, c, d, o) : this.quad(key, col, a, d, c, b, o);
    else k >= 0 ? this.tri(key, col, a, b, c, o) : this.tri(key, col, a, c, b, o);
  };
  /* o: { axis, x0, x1, z0, z1 (the walls), y, pitch, ov (eaves; [this side, that side]: none where it stands against a wall), rake (the same), th, key, col, edge, under, wall: [key, col], ends: [bool, bool], cap, off }
     or `sect`: [[across, y] ...] eave to eave, for a roof of another section */
  // still water: a pool, a pond, a basin
  P.water = function (x, y, z, w, d, deep, round, kind) {
    y = Math.max(y, 0.075); if (!this.far) { this.pools.push([x, y, z, w, d, deep, !!round, kind || (round ? "fountain" : "yard")]); return; }
    if (round) for (let i = 0; i < 12; i++) { const p = (j) => [x + Math.cos(j / 12 * 6.283) * w / 2, y, z + Math.sin(j / 12 * 6.283) * d / 2]; this.g.face("paint", 0x4b8a93, [x, y, z], p(i), p(i + 1), null, 0, 1, 0); } else this.g.face("paint", 0x4b8a93, [x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2], 0, 1, 0);
  };
  // a pond: a shelf of pebbles round still water, stones along its edge
  P.pond = function (x, z, w, d, deep, col, o) {
    o = o || {}; const n = this.far ? 10 : 30, ring = (k, i) => [x + Math.cos(i / n * 6.283) * (w / 2 + k), 0, z + Math.sin(i / n * 6.283) * (d / 2 + k)], at = (p, y) => [p[0], y, p[2]];
    // (the shelf climbs to a rim and dips under the water)
    const lip = [[1.1, 0.055], [0.12, 0.13], [-0.45, 0.05]]; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const [k, u] = lip[j], [l, v] = lip[j + 1]; this.g.face("gravel", o.shore || 0x9a9282, at(ring(k, i), u), at(ring(k, i + 1), u), at(ring(l, i + 1), v), at(ring(l, i), v), 0, 1, 0); }
    this.water(x, 0.078, z, w, d, deep, true, "pond"); if (this.far) return;
    for (let i = 0; i < n; i++) { const p = ring(0.12 + 0.35 * h01(i, x, 41), i); if (o.gap && o.gap(p[0], p[2])) continue; h01(i, z, 42) < 0.62 ? this.boulder(p[0], p[2], 0.24 + 0.4 * h01(z, i, 43), col) : this.reeds(p[0], p[2], 0.7 + 0.5 * h01(i, i, 44), o.reed || 0x6f8a45); }
  };
  // a clump of bamboo: jointed canes that lean out and nod, narrow leaves hanging in sprays from the upper two thirds
  P.bamboo = function (x, z, h, n, col) {
    const G = this.g; col = col || 0x6f8f3c; if (this.far) { G.lathe("hedge", col, x, z, [[0.5, 0], [0.9, h * 0.45], [1.25, h * 0.8], [0.3, h]], 7, { keep: true }); return; }
    n = PHONE ? Math.ceil(n / 2) : n;
    for (let i = 0; i < n; i++) {
      const u = (k) => h01(x * 3.1 + i, z * 1.7 + k, 71), a = u(1) * 6.283, r0 = 0.08 + 0.5 * u(2), H = h * (0.72 + 0.4 * u(3)), nod = 0.5 + 1.1 * u(4), c = Math.cos(a), s = Math.sin(a), g = shade(u(5) > 0.7 ? 0x9a9a4c : 0x6f8f46, 0.85 + 0.3 * u(6)), P2 = (t) => [x + c * (r0 + nod * t * t), H * (t - 0.06 * t * t * t), z + s * (r0 + nod * t * t)], m = 5, L = []; for (let j = 0; j <= m; j++) L.push(P2(j / m));
      G.tube("paint", g, L, (t) => 0.045 * (1 - 0.8 * t), 5); for (let j = 1; j < 9; j++) { const q = P2(j / 10); G.box("paint", shade(g, 0.72), q[0] - 0.05 * (1 - j / 13), q[0] + 0.05 * (1 - j / 13), q[1] - 0.012, q[1] + 0.012, q[2] - 0.05 * (1 - j / 13), q[2] + 0.05 * (1 - j / 13), { skip: "" }); }
      for (let j = 0; j < (PHONE ? 7 : 13); j++) {
        const t = 0.34 + 0.65 * (j + u(j + 10)) / (PHONE ? 7 : 13), q = P2(t), b = j * 2.4 + a, bc = Math.cos(b), bs = Math.sin(b), l = 0.55 * (1.15 - t * 0.5), e = [q[0] + bc * l, q[1] + 0.12, q[2] + bs * l];
        for (let k = 0; k < 4; k++) { const f = 0.35 + k * 0.22, w = b + (k % 2 ? 0.75 : -0.75), wc = Math.cos(w), ws = Math.sin(w), p = [q[0] + (e[0] - q[0]) * f, q[1] + (e[1] - q[1]) * f, q[2] + (e[2] - q[2]) * f], y = 0.42 + 0.14 * u(j * 5 + k), mid = [p[0] + wc * y * 0.5, p[1] - 0.05, p[2] + ws * y * 0.5], tip = [p[0] + wc * y * 0.9, p[1] - 0.3, p[2] + ws * y * 0.9], v = 0.035, kc = shade(col, 0.8 + 0.5 * u(j + k * 7)); for (const d of [-1, 1]) { G.face("hedge", kc, p, [mid[0] - ws * v, mid[1], mid[2] + wc * v], [mid[0] + ws * v, mid[1], mid[2] - wc * v], null, 0, d, 0); G.face("hedge", kc, [mid[0] - ws * v, mid[1], mid[2] + wc * v], [mid[0] + ws * v, mid[1], mid[2] - wc * v], tip, null, 0, d, 0); } }
      }
    }
    this.solid(x - 0.45, x + 0.45, z - 0.45, z + 0.45, 0, 2.5);
  };
  /* WHAT GROWS WITH NO WATER, leaf by leaf, h metres high. agave: broad hollowed blades out of one heart; yucca: a ball of narrow ones over a
     trunk in its dry skirt, some with a stalk of cream bells; ocotillo: canes from one root, in small leaf to the tip and red at the end;
     grass: a fountain of dry blades. Nothing is set in the way of a door. */
  P.desert = function (kind, x, z, h, col) {
    if (this.far || this.doorways().some(([a, b, nx, nz, w]) => { const o = (x - a) * nx + (z - b) * nz; return o > -1 && o < 2.6 && Math.abs((x - a) * nz + (z - b) * nx) < w + 0.7; })) return;
    const G = this.g, u = (i, k) => h01(x * 2.3 + i, z * 1.9 + k, 77);
    // n blades of length L and half width w from height y: el(t) how steep the t-th stands, sag how far its tip falls, dip how deep it is hollowed
    const blades = (n, y, L, w, el, sag, dip, c) => {
      if (PHONE) n = Math.ceil(n * 0.55);
      for (let i = 0; i < n; i++) {
        const t = i / n, a = i * 2.39996 + u(i, 1) * 0.5, e = el(t), l = L * (1 - 0.35 * t) * (0.85 + 0.3 * u(i, 2)), X = Math.cos(a), Z = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), k = shade(c, 0.82 + 0.34 * u(i, 3));
        const at = (f, s, d) => [x + X * (ce * l * f + 0.03 - se * d) - Z * s, y + se * l * f - sag * l * f * f + ce * d, z + Z * (ce * l * f + 0.03 - se * d) + X * s], N = [-X * se, ce, -Z * se], tip = at(1, 0, 0);
        const A = [at(0, -w * 0.55, 0), at(0, 0, -dip * 0.6), at(0, w * 0.55, 0)], B = [at(0.45, -w, 0), at(0.45, 0, -dip), at(0.45, w, 0)];
        for (const d of [1, -1]) for (const j of dip ? [0, 1] : [0]) { const q = dip ? j + 1 : 2, m = d > 0 ? k : shade(k, 0.74); G.face("paint", m, A[j], A[q], B[q], B[j], N[0] * d, N[1] * d, N[2] * d); G.face("paint", m, B[j], B[q], tip, null, N[0] * d, N[1] * d, N[2] * d); }
      }
    };
    if (kind === "agave") { blades(24, 0.02, h, h * 0.085, (t) => 0.22 + 1.2 * t, 0.06, h * 0.045, col || 0x7f9a8a); this.solid(x - h * 0.28, x + h * 0.28, z - h * 0.28, z + h * 0.28, 0, h * 0.5); }
    else if (kind === "grass") blades(34, 0, h, 0.011, (t) => 0.75 + 0.7 * t, 0.34, 0, col || 0xb7a56c);
    else if (kind === "yucca") {
      const y = h * 0.34; G.lathe("paint", 0x7d6a4c, x, z, [[0.13, 0], [0.1, y * 0.5], [0.17, y * 0.55], [0.12, y + 0.04]], 7); blades(16, y, h * 0.42, 0.02, () => -0.75, 0.1, 0, 0xa8946a); blades(46, y, h * 0.62, h * 0.02, (t) => -0.15 + 1.6 * t, 0, 0, col || 0x7d9468); this.solid(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0, h * 0.8);
      if (u(1, 9) > 0.55) { const t = h * 1.75; G.bar("paint", 0x8f8a5c, [x, y, z], [x, t, z], 0.03, 0.03); for (let i = 0; i < (PHONE ? 8 : 18); i++) { const a = i * 2.4, f = i / 18, r = 0.13 * (1 - 0.6 * f), q = t - 0.05 - (1 - f) * h * 0.62, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; G.lathe("paint", 0xf0e8cc, X, Z, [[0.045, q - 0.06], [0.035, q], [0.01, q + 0.035]], 5); } }
    } else {
      const n = PHONE ? 8 : 15, m = 6;
      for (let i = 0; i < n; i++) {
        const a = i * 2.39996 + u(i, 1), H = h * (0.72 + 0.34 * u(i, 2)), out = h * (0.1 + 0.34 * u(i, 3)), X = Math.cos(a), Z = Math.sin(a), at = (t) => { const r = 0.05 + out * Math.pow(t, 1.7), w = 0.05 * Math.sin(t * 7 + i); return [x + X * r - Z * w, H * t * (1 - 0.05 * t), z + Z * r + X * w]; }, L = []; for (let j = 0; j <= m; j++) L.push(at(j / m));
        G.tube("paint", shade(0x7a7458, 0.85 + 0.3 * u(i, 4)), L, (t) => 0.024 - 0.012 * t, 5);
        for (let j = 0, k = PHONE ? 20 : 52; j < k; j++) { const t = 0.1 + 0.86 * (j + u(i, j + 5)) / k, p = at(t), b = j * 2.39996 + i, c = Math.cos(b), s = Math.sin(b), l = 0.1 + 0.05 * u(j, i), w = 0.03, q = [p[0] + c * l * 0.5, p[1] + 0.03, p[2] + s * l * 0.5], e = [p[0] + c * l, p[1] + 0.05, p[2] + s * l], g = shade(col || 0x5f7d34, 0.75 + 0.5 * u(j, i + 40)); for (const d of [1, -1]) G.face("paint", g, p, [q[0] - s * w, q[1], q[2] + c * w], e, [q[0] + s * w, q[1], q[2] - c * w], 0, d, 0); }
        if (u(i, 60) > 0.3) { const F = []; for (let j = 0; j <= 4; j++) F.push(at(0.93 + 0.024 * j)); G.tube("paint", shade(0xd2492c, 0.85 + 0.3 * u(i, 61)), F, (t) => 0.012 + 0.03 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)), 5); }
      }
      this.solid(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0, 2);
    }
  };
  // garden sculpture on its plinth: "stone" pierced, "ribbon" of steel, "figure" in bronze, "column" of polished drops
  P.sculpture = function (kind, x, z, plinth, col) {
    const G = this.g, y = 0.6, PI2 = Math.PI * 2; G.box("cast", plinth, x - 0.8, x + 0.8, 0, y, z - 0.8, z + 0.8); G.box("paint", shade(plinth, 0.8), x - 0.86, x + 0.86, 0, 0.1, z - 0.86, z + 0.86); this.solid(x - 0.8, x + 0.8, z - 0.8, z + 0.8, 0, y + 2);
    if (kind === "stone") { const L = []; for (let i = 0; i < 22; i++) { const a = i / 22 * PI2; L.push([x + Math.cos(a) * 0.66 + 0.1 * Math.sin(a * 2), y + 1.12 + Math.sin(a) * 0.82, z + 0.14 * Math.cos(a * 2)]); } G.tube("paint", col || 0xd9d3c4, L, (t) => 0.33 + 0.11 * Math.cos(t * PI2 + 2.2), 12, { closed: true }); }
    else if (kind === "ribbon") { const L = []; for (let i = 0; i <= 40; i++) { const t = i / 40, a = t * PI2 * 1.35 + 0.6; L.push([x + Math.cos(a) * (0.72 - 0.2 * t), y + 0.06 + 2.5 * t - 0.4 * Math.sin(t * PI2), z + Math.sin(a) * (0.72 - 0.2 * t)]); } G.tube("paint", col || 0x9aa3a8, L, (t) => 0.3 * (1 - 0.45 * t), 8, { flat: 0.09 }); }
    else if (kind === "figure") { const c = col || 0x5a4a32, b = (pts, r) => G.tube("paint", c, pts.map((p) => [x + p[0], y + p[1], z + p[2]]), r, 9), m = (...k) => (t) => { const u = t * (k.length - 1), i = Math.min(k.length - 2, u | 0); return k[i] + (k[i + 1] - k[i]) * (u - i); };
      b([[-0.02, 0, -0.42], [-0.08, 0.05, -0.28], [-0.09, 0.5, -0.17], [-0.08, 0.95, -0.02], [-0.04, 1.2, 0]], m(0.05, 0.06, 0.09, 0.12, 0.13)); b([[0.1, 0, 0.46], [0.1, 0.1, 0.4], [0.1, 0.5, 0.2], [0.08, 0.92, 0.08], [0.04, 1.2, 0]], m(0.04, 0.05, 0.09, 0.12, 0.13)); b([[0, 1.12, 0], [0, 1.35, -0.03], [0, 1.62, -0.07], [0, 1.82, -0.07], [0, 1.95, -0.08]], m(0.18, 0.16, 0.22, 0.17, 0.06)); b([[0, 1.9, -0.08], [0, 1.98, -0.1], [0, 2.1, -0.12], [0, 2.23, -0.11], [0, 2.27, -0.1]], m(0.06, 0.09, 0.13, 0.1, 0.02)); b([[-0.22, 1.76, -0.06], [-0.34, 1.45, 0.08], [-0.3, 1.15, 0.02]], m(0.07, 0.055, 0.035)); b([[0.22, 1.76, -0.06], [0.36, 1.48, -0.16], [0.34, 1.32, -0.44]], m(0.07, 0.055, 0.035)); G.box("paint", c, x - 0.3, x + 0.3, y, y + 0.05, z - 0.62, z + 0.62, { skip: "b" }); }
    else { const c = col || 0x2a2c2e, prof = []; for (let i = 0; i <= 44; i++) { const t = i / 44; prof.push([0.07 + 0.34 * Math.abs(Math.sin(t * Math.PI * 3)) * (1 - 0.35 * t), y + t * 2.7]); } prof.push([0.02, y + 2.72]); G.lathe("paint", c, x, z, prof, 18, { keep: true }); }
  };
  // a planter of low flowers along x or z, from its foot at y
  P.trough = function (x0, x1, z0, z1, y, cols, wood) {
    if (this.far) return; const X = x1 - x0 > z1 - z0, L = X ? x1 - x0 : z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.max(1, Math.round(L / (PHONE ? 0.5 : 0.24)));
    if (wood != null) this.g.box("paint", wood, x0, x1, y, y + 0.2, z0, z1);
    for (let i = 0; i < n; i++) { const a = -L / 2 + (i + 0.5) * L / n, u = h01(x0 + i, z0, 48), v = h01(x0, z0 + i, 49), r = 0.13 + 0.06 * u, c = i % 2 ? cols[0] : cols[1 + (v * (cols.length - 1) | 0)], px = X ? cx + a : cx + (v - 0.5) * 0.08, pz = X ? cz + (v - 0.5) * 0.08 : cz + a, b = y + 0.17; this.g.lathe("hedge", shade(c, 0.85 + 0.3 * v), px, pz, [[r * 0.8, b], [r * 1.15, b + 0.09], [r * 0.85, b + 0.2 + 0.05 * u], [0.02, b + 0.25 + 0.06 * u]], 6); }
  };
  P.reeds = function (x, z, h, col) { if (this.far) return; for (let i = 0; i < (PHONE ? 5 : 9); i++) { const a = i * 2.4, r = 0.1 + 0.16 * h01(i, x, 45), k = h * (0.7 + 0.5 * h01(z, i, 46)), c = Math.cos(a), s = Math.sin(a), b = [x + c * r, 0.04, z + s * r], t = [x + c * (r + k * 0.32), k, z + s * (r + k * 0.32)], w = 0.03; for (const e of [-1, 1]) this.g.face("hedge", shade(col, 0.85 + 0.3 * h01(i, z, 47)), [b[0] - s * w, b[1], b[2] + c * w], [b[0] + s * w, b[1], b[2] - c * w], t, null, c * e, 0.2, s * e); } };
  /* HOW FAR A ROOF MAY RUN OUT over its walls: to the face of the next block where that stands higher, never on
     into its rooms. want = [left, right, front, back]; below nought where the plan itself runs into the wall */
  P.reach = function (x0, x1, z0, z1, y, want) {
    const m = want.slice(), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const id in this.set || {}) {
      const b = this.set[id], l = b.x - b.w / 2, r = b.x + b.w / 2, f = b.z - b.d / 2, k = b.z + b.d / 2; if ((b.st || 1) * (b.fh || 3.4) < y + 0.5 || (cx > l && cx < r && cz > f && cz < k)) continue;
      const ox = Math.min(x1, r) - Math.max(x0, l), oz = Math.min(z1, k) - Math.max(z0, f); if (ox < 0.3 && oz < 0.3) continue;
      if (ox < oz) { if (l > cx) m[1] = Math.min(m[1], l - x1 + 0.02); else m[0] = Math.min(m[0], x0 - r + 0.02); } else if (f > cz) m[3] = Math.min(m[3], f - z1 + 0.02); else m[2] = Math.min(m[2], z0 - k + 0.02);
    }
    return m;
  };
  P.gable = function (o) {
    const G = this.g, X = o.axis === "x", c0 = X ? o.z0 : o.x0, c1 = X ? o.z1 : o.x1, cm = (c0 + c1) / 2 + (o.off || 0), p = o.pitch || 0.6, V = (v, d) => (Array.isArray(v) ? v : [v != null ? v : d, v != null ? v : d]), v0 = V(o.ov, 0.5), k0 = V(o.rake, 0.35), th = o.th || 0.2;
    const lim = this.reach(o.x0, o.x1, o.z0, o.z1, o.y, X ? k0.concat(v0) : v0.concat(k0)), [ov, ow] = X ? lim.slice(2) : lim, rk = X ? lim : lim.slice(2), a0 = (X ? o.x0 : o.z0) - Math.min(0, rk[0]), a1 = (X ? o.x1 : o.z1) + Math.min(0, rk[1]);
    const at = (a, c, y) => (X ? [a, y, c] : [c, y, a]), edge = o.edge != null ? o.edge : 0xe8e2d4, under = o.under != null ? o.under : shade(edge, 0.8), key = o.key || "slate", col = o.col;
    const pr = o.pitch2 || (o.off ? ((cm - c0) * p) / (c1 - cm) : p), top = o.y + (cm - c0) * p, S = o.sect || [[c0 - ov, o.y - ov * p], [cm, top], [c1 + ow, o.y - ow * pr]];
    const A0 = a0 - Math.max(0, rk[0]), A1 = a1 + Math.max(0, rk[1]);
    for (let i = 0; i + 1 < S.length; i++) {
      const [ca, ya] = S[i], [cb, yb] = S[i + 1], L = Math.hypot(cb - ca, yb - ya), tv = th * L / Math.max(0.2, Math.abs(cb - ca)), ny = (cb - ca) / L, nc = -(yb - ya) / L;
      const n = X ? [0, ny, nc] : [nc, ny, 0];
      G.face(key, col, at(A0, ca, ya + tv), at(A1, ca, ya + tv), at(A1, cb, yb + tv), at(A0, cb, yb + tv), n[0], n[1], n[2]);
      if (!this.far) G.face("paint", under, at(A0, ca, ya), at(A1, ca, ya), at(A1, cb, yb), at(A0, cb, yb), -n[0], -n[1], -n[2]);
      for (const e of [0, 1]) { const a = e ? A1 : A0, d = e ? 1 : -1; G.face("paint", edge, at(a, ca, ya), at(a, cb, yb), at(a, cb, yb + tv), at(a, ca, ya + tv), X ? d : 0, 0, X ? 0 : d); }
    }
    for (const e of [0, S.length - 1]) { const q = S[e], r = S[e ? e - 1 : 1], L = Math.hypot(q[0] - r[0], q[1] - r[1]), tv = th * L / Math.max(0.2, Math.abs(q[0] - r[0])), d = e ? 1 : -1; G.face("paint", edge, at(A0, q[0], q[1]), at(A1, q[0], q[1]), at(A1, q[0], q[1] + tv), at(A0, q[0], q[1] + tv), X ? 0 : d, 0, X ? d : 0);
      if (o.gutter !== false && (e ? ow : ov) > 0.05) G.bar("paint", o.gutter || 0x3a3f42, at(A0 + 0.04, q[0] + d * 0.06, q[1] + tv - 0.09), at(A1 - 0.04, q[0] + d * 0.06, q[1] + tv - 0.09), 0.12, 0.11); }
    // the triangle of wall under it
    const W = o.wall, ends = o.ends || [1, 1], hi = S.reduce((m, q) => (q[1] > m[1] ? q : m), S[0]);
    if (W) for (const e of [0, 1]) if (ends[e]) {
      const a = e ? a1 + CLAD : a0 - CLAD, d = e ? 1 : -1, base = o.base != null ? o.base : o.y - 0.02, under2 = (c) => { for (let i = 0; i + 1 < S.length; i++) if (c >= S[i][0] - 1e-6 && c <= S[i + 1][0] + 1e-6) return S[i][1] + (S[i + 1][1] - S[i][1]) * (c - S[i][0]) / ((S[i + 1][0] - S[i][0]) || 1); return o.y; };
      const pts = [[c0 - CLAD, base], [c1 + CLAD, base]].concat(S.filter((q) => q[0] > c0 && q[0] < c1).reverse().map((q) => [q[0], q[1]])).concat([]);
      if (under2(c1) > base + 0.02) pts.splice(2, 0, [c1 + CLAD, under2(c1 + CLAD)]); if (under2(c0) > base + 0.02) pts.push([c0 - CLAD, under2(c0 - CLAD)]);
      for (let i = 1; i + 1 < pts.length; i++) G.face(W[0], W[1], at(a, pts[0][0], pts[0][1]), at(a, pts[i][0], pts[i][1]), at(a, pts[i + 1][0], pts[i + 1][1]), null, X ? d : 0, 0, X ? 0 : d, o.turn ? { turn: 1 } : null);
      if (o.barge) for (let i = 0; i + 1 < S.length; i++) { const aa = e ? A1 + 0.03 : A0 - 0.03; G.bar("paint", o.barge, at(aa, S[i][0], S[i][1] + th * 0.45), at(aa, S[i + 1][0], S[i + 1][1] + th * 0.45), 0.07, 0.34); }
    }
    if (o.cap !== false) { const tv = th * Math.hypot(1, p) + 0.05; G.bar(o.capKey || "paint", o.cap || shade(col, 0.82), at(A0 - 0.02, hi[0], hi[1] + tv), at(A1 + 0.02, hi[0], hi[1] + tv), 0.3, 0.12); }
    return { top: hi[1] + th, c: hi[0] };
  };
  /* rings: [[out, y] ...] offsets of the wall rectangle, from the eaves in: a hip, a mansard, a swept eave */
  P.rings = function (o) {
    const G = this.g, hw = (o.x1 - o.x0) / 2, hd = (o.z1 - o.z0) / 2, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, key = o.key || "slate", col = o.col, edge = o.edge != null ? o.edge : 0xe8e2d4, th = o.th || 0.2;
    const m = this.reach(o.x0, o.x1, o.z0, o.z1, o.rings[0][1], [9, 9, 9, 9]).map((v) => Math.max(0, v));
    const R = o.rings.map(([u, y]) => ({ x: Math.max(0, hw + u), z: Math.max(0, hd + u), y: y }));
    const cor = (r, i) => [cx + (i === 0 || i === 3 ? -Math.min(r.x, hw + m[0]) : Math.min(r.x, hw + m[1])), r.y, cz + (i < 2 ? -Math.min(r.z, hd + m[2]) : Math.min(r.z, hd + m[3]))], N = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < 4; i++) {
      const a = cor(R[j], i), b = cor(R[j], (i + 1) % 4), c = cor(R[j + 1], (i + 1) % 4), d = cor(R[j + 1], i), k = (o.keys && o.keys[j]) || key, cl = o.cols && o.cols[j] != null ? o.cols[j] : col;
      if (Math.hypot(c[0] - d[0], c[2] - d[2]) < 0.01) G.face(k, cl, a, b, c, null, N[i][0] * 0.4, 1, N[i][1] * 0.4); else G.face(k, cl, a, b, c, d, N[i][0], 0.4, N[i][1]);
      if (o.caps !== false) G.bar("paint", o.cap || shade(cl, 0.8), [a[0], a[1] + 0.03, a[2]], [d[0], d[1] + 0.03, d[2]], 0.24, 0.1);
    }
    const e = R[0], l = R[R.length - 1];
    for (let i = 0; i < 4; i++) { const a = cor(e, i), b = cor(e, (i + 1) % 4), dn = (p) => [p[0], p[1] - th, p[2]]; G.face("paint", edge, a, b, dn(b), dn(a), N[i][0], 0, N[i][1]); }
    if (!this.far && o.rings[0][0] > 0.02) { const y = e.y - th, w = { x: hw - 0.3, z: hd - 0.3, y: y }; for (let i = 0; i < 4; i++) G.face("paint", o.under != null ? o.under : shade(edge, 0.86), cor({ x: e.x, z: e.z, y: y }, i), cor({ x: e.x, z: e.z, y: y }, (i + 1) % 4), cor(w, (i + 1) % 4), cor(w, i), 0, -1, 0); }
    if (l.x > 0.02 && l.z > 0.02) G.face(o.topKey || key, o.topCol != null ? o.topCol : col, cor(l, 0), cor(l, 1), cor(l, 2), cor(l, 3), 0, 1, 0);
    else if (o.caps !== false) G.bar("paint", o.cap || shade(col, 0.8), [cx - l.x - 0.05, l.y + 0.03, cz - l.z - 0.05 * (l.z > 0 ? 1 : 0)], [cx + l.x + 0.05, l.y + 0.03, cz + l.z + 0.05 * (l.z > 0 ? 1 : 0)], 0.28, 0.12);
    return { y: l.y, x: l.x, z: l.z, cx: cx, cz: cz };
  };
  P.hip = function (o) { const ov = o.ov != null ? o.ov : 0.6, p = o.pitch || 0.6, m = Math.min(o.x1 - o.x0, o.z1 - o.z0) / 2, th = o.th || 0.2; return this.rings(Object.assign({}, o, { rings: (o.bell ? [[ov + o.bell, o.y - ov * p * 0.6 + th], [ov * 0.2, o.y - ov * 0.2 * p + th]] : [[ov, o.y - ov * p + th]]).concat([[-m, o.y + m * p + th]]) })); };
  P.mansard = function (o) { const m = Math.min(o.x1 - o.x0, o.z1 - o.z0) / 2, H = o.h || 3, k = o.in || 0.9, y = o.y + 0.15; return this.rings(Object.assign({}, o, { rings: o.curve ? [[0.28, y], [0.1, y + 0.25], [-k * 0.55, y + H * 0.4], [-k * 0.86, y + H * 0.75], [-k, y + H], [-m, y + H + (m - k) * (o.top || 0.28)]] : [[0.28, y], [-k, y + H], [-m, y + H + (m - k) * (o.top || 0.28)]] })); };
  // a flat slab that oversails: its edge, its soffit in timber
  P.flat = function (o) {
    const G = this.g, h = o.h || 0.32, ov = o.ov || 0, a = this.reach(o.x0, o.x1, o.z0, o.z1, o.y, Array.isArray(ov) ? ov : [ov, ov, ov, ov]), x0 = o.x0 - a[0], x1 = o.x1 + a[1], z0 = o.z0 - a[2], z1 = o.z1 + a[3];
    G.box(o.key || "paint", o.col, x0, x1, o.y, o.y + h, z0, z1, { skip: "b" }); G.face(o.underKey || "boards", o.under != null ? o.under : 0x9a6b42, [x0, o.y, z0], [x1, o.y, z0], [x1, o.y, z1], [x0, o.y, z1], 0, -1, 0);
    if (!this.far) { G.box("paint", shade(o.col, 0.72), x0 - 0.02, x1 + 0.02, o.y + h - 0.05, o.y + h + 0.035, z0 - 0.02, z1 + 0.02, { skip: "bt" }); G.box(o.topKey || "gravel", o.topCol != null ? o.topCol : 0x9c988e, x0 + 0.12, x1 - 0.12, o.y + h - 0.02, o.y + h + 0.03, z0 + 0.12, z1 - 0.12, { skip: "b" }); }
    if (o.plat !== false) this.plat(x0, x1, z0, z1, o.y + h);
    // (a big gravelled roof: a rooflight on its kerb, two vents, an outlet)
    if (this.far || o.topKey || o.bare || (o.x1 - o.x0) * (o.z1 - o.z0) < 32) return;
    const X = o.x1 - o.x0 > o.z1 - o.z0, y = o.y + h + 0.03, cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, L = (X ? o.x1 - o.x0 : o.z1 - o.z0) / 2, D = (X ? o.z1 - o.z0 : o.x1 - o.x0) / 2, pt = (u, v) => (X ? [cx + u * L, cz + v * D] : [cx + v * D, cz + u * L]), free = (p, r) => !Object.values(this.set || {}).some((b) => (b.st || 1) * b.fh > o.y + 0.6 && Math.abs(p[0] - b.x) < b.w / 2 + r && Math.abs(p[1] - b.z) < b.d / 2 + r);
    const l = pt(-0.34, 0.12); if (free(l, 1.2)) { const w = X ? 1 : 0.7, d = X ? 0.7 : 1; G.box("paint", 0x5b6063, l[0] - w, l[0] + w, y, y + 0.32, l[1] - d, l[1] + d, { skip: "b" }); G.box("glow", 0xffffff, l[0] - w + 0.09, l[0] + w - 0.09, y + 0.32, y + 0.36, l[1] - d + 0.09, l[1] + d - 0.09, { skip: "b" }); this.solid(l[0] - w, l[0] + w, l[1] - d, l[1] + d, y, y + 0.4); }
    for (const [u, v] of [[0.46, 0.5], [0.58, 0.5]]) { const p = pt(u, v); if (free(p, 0.4)) G.lathe("paint", 0x8d9296, p[0], p[1], [[0.09, y], [0.09, y + 0.55], [0.17, y + 0.57], [0.17, y + 0.66], [0.02, y + 0.76]], 8); }
  };
  P.cone = function (key, col, x, z, r, y, h, seg, o) { this.g.lathe(key, col, x, z, (o && o.prof) || [[r, y], [r * 0.52, y + h * 0.42], [0.02, y + h]], seg || 20, { keep: true }); if (!(o && o.bare)) { this.g.lathe("paint", 0x3a3f42, x, z, [[0.05, y + h - 0.2], [0.05, y + h + 0.5], [0.14, y + h + 0.62], [0.02, y + h + 1.2]], 6); } };
  P.chimney = function (x, z, w, d, y0, y1, key, col, o) {
    o = o || {}; const G = this.g, c = o.cap != null ? o.cap : 0xb9ae9a;
    G.box(key, col, x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2, { skip: "b" });
    G.box(key, col, x - w / 2 - 0.07, x + w / 2 + 0.07, y1 - 0.5, y1 - 0.32, z - d / 2 - 0.07, z + d / 2 + 0.07, { skip: "" }); G.box("paint", c, x - w / 2 - 0.12, x + w / 2 + 0.12, y1, y1 + 0.16, z - d / 2 - 0.12, z + d / 2 + 0.12, { skip: "" });
    const n = o.pots != null ? o.pots : Math.max(1, Math.round(Math.max(w, d) / 0.6)); for (let i = 0; i < n; i++) { const u = (i + 0.5) / n - 0.5, px = w >= d ? x + u * w : x, pz = w >= d ? z : z + u * d; G.lathe("paint", o.pot || 0xa8613f, px, pz, [[0.15, y1 + 0.16], [0.12, y1 + 0.5], [0.16, y1 + 0.56], [0.16, y1 + 0.64], [0.09, y1 + 0.64]], 8); }
  };
  // a dormer on a slope: its front stands at the plane `f` looks from
  P.dormer = function (o) {
    const G = this.g, n = NORM[o.f], w = o.w || 1.5, h = o.h || 1.5, y = o.y, L = o.len || 2.4, X = n[1] !== 0, x0 = X ? o.x - w / 2 : Math.min(o.x, o.x - n[0] * L), x1 = X ? o.x + w / 2 : Math.max(o.x, o.x - n[0] * L), z0 = X ? Math.min(o.z, o.z - n[1] * L) : o.z - w / 2, z1 = X ? Math.max(o.z, o.z - n[1] * L) : o.z + w / 2;
    G.box(o.wall[0], o.wall[1], x0, x1, y - 0.4, y + h, z0, z1, { skip: "b" });
    const fr = o.frame != null ? o.frame : 0xefece4, on = (key, c, a0, a1, y0, y1, p) => (X ? G.box(key, c, o.x + a0, o.x + a1, y0, y1, n[1] < 0 ? o.z - p : o.z, n[1] < 0 ? o.z : o.z + p, { skip: "" }) : G.box(key, c, n[0] < 0 ? o.x - p : o.x, n[0] < 0 ? o.x : o.x + p, y0, y1, o.z + a0, o.z + a1, { skip: "" })), gw = w / 2 - 0.24;
    on(this.far ? "glow" : "paint", 0x26323a, -gw, gw, y + 0.12, y + h - 0.2, 0.03);
    if (!this.far) { for (const s of [-1, 1]) on("paint", fr, s < 0 ? -w / 2 - 0.02 : gw - 0.02, s < 0 ? -gw + 0.02 : w / 2 + 0.02, y, y + h - 0.02, 0.09); on("paint", fr, -w / 2 - 0.06, w / 2 + 0.06, y - 0.04, y + 0.14, 0.13); on("paint", fr, -w / 2, w / 2, y + h - 0.22, y + h, 0.09); on("paint", fr, -0.03, 0.03, y + 0.1, y + h - 0.2, 0.06); on("paint", fr, -gw, gw, y + h * 0.5 - 0.03, y + h * 0.5 + 0.03, 0.06); }
    if (o.round) { const pts = []; for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8; pts.push([(X ? o.x : o.z) - Math.cos(t) * (w / 2 + 0.16), y + h + Math.sin(t) * w * 0.36]); } this.gable({ axis: X ? "z" : "x", x0: x0, x1: x1, z0: z0, z1: z1, y: y + h, sect: pts, rake: 0.14, th: 0.09, key: o.key, col: o.col, edge: fr, wall: ["paint", fr], cap: false, gutter: false, ends: n[0] + n[1] < 0 ? [1, 0] : [0, 1] }); }
    else if (o.flat) G.box("paint", o.col, x0 - 0.14, x1 + 0.14, y + h, y + h + 0.12, z0 - 0.14, z1 + 0.14, { skip: "" });
    else this.gable({ axis: X ? "z" : "x", x0: x0, x1: x1, z0: z0, z1: z1, y: y + h, pitch: o.pitch || 0.8, ov: 0.16, rake: 0.16, th: 0.1, key: o.key, col: o.col, edge: fr, wall: o.gwall || o.wall, cap: false, gutter: false, ends: n[0] + n[1] < 0 ? [1, 0] : [0, 1] });
  };

  /* ==================== ORDERS, RAILS, STEPS ==================== */
  P.column = function (x, z, y0, y1, r, col, o) {
    o = o || {}; const G = this.g, h = y1 - y0, key = o.key || "paint", seg = o.seg || 14;
    if (o.square) { G.box(key, col, x - r, x + r, y0, y1, z - r, z + r); if (o.trim !== false) { G.box("paint", o.cap || col, x - r - 0.07, x + r + 0.07, y0, y0 + 0.26, z - r - 0.07, z + r + 0.07); G.box("paint", o.cap || col, x - r - 0.08, x + r + 0.08, y1 - 0.2, y1, z - r - 0.08, z + r + 0.08, { skip: "" }); } }
    else {
      G.box(key, col, x - r * 1.42, x + r * 1.42, y0, y0 + r * 0.5, z - r * 1.42, z + r * 1.42);
      G.lathe(key, col, x, z, [[r * 1.34, y0 + r * 0.5], [r * 1.34, y0 + r * 0.8], [r * 1.04, y0 + r * 1.05], [r, y0 + r * 1.2], [r * 0.985, y0 + h * 0.36], [r * 0.85, y1 - r * 1.3], [r * 0.96, y1 - r * 1.2], [r * 0.86, y1 - r * 1.05], [r * 1.2, y1 - r * 0.62]], seg, { keep: r > 0.2 });
      if (o.ionic && !this.far) for (const s of [-1, 1]) for (const e of [-1, 1]) { const q = [x + s * r * 1.12, y1 - r * 0.72, z + e * r * 0.95]; G.bar(key, shade(col, 0.96), [q[0], q[1], q[2] - r * 0.12], [q[0], q[1], q[2] + r * 0.12], r * 0.62, r * 0.62); }
      G.box(key, col, x - r * 1.38, x + r * 1.38, y1 - r * 0.62, y1, z - r * 1.38, z + r * 1.38, { skip: "" });
    }
    this.solid(x - r, x + r, z - r, z + r, y0, y1);
  };
  P.rail = function (x0, z0, x1, z1, y, o) {
    o = o || {}; const G = this.g, X = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = X ? Math.abs(x1 - x0) : Math.abs(z1 - z0), kind = o.kind || "iron", col = o.col != null ? o.col : kind === "stone" ? 0xd8d0be : 0x23272a, h = o.h || 1.02, a = X ? Math.min(x0, x1) : Math.min(z0, z1), at = X ? z0 : x0;
    if (L < 0.2) return;
    const b = (key, c, u0, u1, y0, y1, t) => (X ? G.box(key, c, u0, u1, y + y0, y + y1, at - t / 2, at + t / 2, { skip: "" }) : G.box(key, c, at - t / 2, at + t / 2, y + y0, y + y1, u0, u1, { skip: "" }));
    if (kind === "stone") {
      b("paint", col, a, a + L, 0, 0.14, 0.3); b("paint", col, a, a + L, h - 0.16, h, 0.34); if (this.far) b("paint", shade(col, 0.8), a, a + L, 0.14, h - 0.16, 0.2);
      const n = Math.max(1, Math.round(L / (PHONE ? 0.46 : 0.3))); for (let i = 0; i < n; i++) { const u = a + (i + 0.5) * L / n; G.lathe("paint", col, X ? u : at, X ? at : u, [[0.065, y + 0.14], [0.1, y + 0.3], [0.05, y + h * 0.62], [0.075, y + h - 0.16]], 6); }
      const m = Math.max(1, Math.round(L / 3.6)); for (let i = 0; i <= m; i++) { const u = a + i * L / m; b("paint", col, u - 0.18, u + 0.18, 0, h + 0.04, 0.38); }
    } else if (kind === "glass") { b("glass", 0xffffff, a, a + L, 0.05, h - 0.05, 0.02); b("paint", col, a, a + L, h - 0.05, h, 0.05); b("paint", col, a, a + L, 0, 0.06, 0.08); }
    else if (kind === "cable" || kind === "ranch") { const n = Math.max(1, Math.round(L / 1.6)); for (let i = 0; i <= n; i++) { const u = a + i * L / n; b("paint", col, u - 0.05, u + 0.05, 0, h, 0.1); } b("paint", col, a, a + L, h - 0.06, h, 0.12); for (let k = 1; k < 5; k++) b("paint", o.wire || 0x8d9296, a, a + L, k * h / 5.2, k * h / 5.2 + 0.02, 0.02); }
    else if (kind === "timber") { const n = Math.max(1, Math.round(L / 0.16)), m = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i <= m; i++) { const u = a + i * L / m; b("paint", col, u - 0.08, u + 0.08, 0, h + 0.08, 0.16); } b("paint", col, a, a + L, h - 0.08, h, 0.14); b("paint", col, a, a + L, 0.1, 0.18, 0.08); if (!this.far) for (let i = 0; i < n; i++) { const u = a + (i + 0.5) * L / n; b("paint", shade(col, 0.94), u - 0.02, u + 0.02, 0.18, h - 0.08, 0.04); } }
    else { b("paint", col, a, a + L, h - 0.05, h, 0.06); b("paint", col, a, a + L, 0.08, 0.12, 0.04); if (!this.far) { const n = Math.max(1, Math.round(L / (PHONE ? 0.24 : 0.13))); for (let i = 0; i <= n; i++) { const u = a + i * L / n; b("paint", col, u - 0.009, u + 0.009, 0.12, h - 0.05, 0.018); } } }
    X ? this.solid(a, a + L, at - 0.08, at + 0.08, y, y + h) : this.solid(at - 0.08, at + 0.08, a, a + L, y, y + h);
  };
  // a flight of open steps going down the way f looks, from y1 at its top edge `at`
  P.steps = function (f, m, at, w, y1, y0, key, col, o) {
    const n = Math.max(1, Math.round((y1 - y0) / 0.16)), r = (y1 - y0) / n, g = (o && o.going) || 0.34, d = NORM[f][0] + NORM[f][1], X = f === "L" || f === "R";
    for (let i = 0; i < n; i++) { const top = y1 - r * i - (i ? 0 : r), a = at + d * g * i, b = at + d * g * (i + 1), t = y1 - r * (i + 1); void top; const x0 = X ? Math.min(at, b) : m - w / 2, x1 = X ? Math.max(at, b) : m + w / 2, z0 = X ? m - w / 2 : Math.min(at, b), z1 = X ? m + w / 2 : Math.max(at, b); void a; if (t > y0 + 0.01) { const c0 = X ? Math.min(a, b) : x0, c1 = X ? Math.max(a, b) : x1, e0 = X ? z0 : Math.min(a, b), e1 = X ? z1 : Math.max(a, b); this.g.box(key, col, c0, c1, y0 - 0.1, t, e0, e1, { skip: "b" }); this.plat(c0, c1, e0, e1, t); } }
    return at + d * g * n;
  };
  // paving a step up from the ground, walked onto from every side
  P.terrace = function (x0, x1, z0, z1, y, key, col, o) {
    this.g.box(key || "pave", col, x0, x1, -0.1, y, z0, z1, { skip: "b" }); this.plat(x0, x1, z0, z1, y); this.paved.push([x0, x1, z0, z1]);
    if (!(o && o.plain) && !this.far) this.g.box("paint", shade(col, 1.06), x0 - 0.03, x1 + 0.03, y - 0.05, y + 0.004, z0 - 0.03, z1 + 0.03, { skip: "bt" });
    if (y > 0.5) this.solid(x0 + 0.05, x1 - 0.05, z0 + 0.05, z1 - 0.05, 0, y - 0.05);
  };
  /* A ROW OF ARCHES from (x0, z0) to (x1, z1), n bays: columns or piers, the wall over them on both sides, a coping.
     o: { h (wall head), ys (springing), r?, key, col, th, col2 (the arch's edge), pier (width) | colR (columns), base } */
  P.arcade = function (x0, z0, x1, z1, n, o) {
    const G = this.g, X = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = X ? x1 - x0 : z1 - z0, a0 = X ? x0 : z0, at = X ? z0 : x0, th = o.th || 0.42, y0 = o.base || 0, bay = L / n, pw = o.pier || 0.5, seg = PHONE || this.far ? 6 : 12, key = o.key || "stucco", col = o.col;
    const V = (a, y, e) => (X ? [a, y, at + e * th / 2] : [at + e * th / 2, y, a]);
    for (let i = 0; i <= n; i++) {
      const a = a0 + i * bay, x = X ? a : at, z = X ? at : a;
      if (o.colR) this.column(x, z, y0, o.ys, o.colR, o.col2 || col, { seg: 10 }); else { G.box(key, col, x - (X ? pw : th) / 2, x + (X ? pw : th) / 2, y0, o.ys, z - (X ? th : pw) / 2, z + (X ? th : pw) / 2); if (!this.far) G.box("paint", o.col2 || col, x - (X ? pw : th) / 2 - 0.05, x + (X ? pw : th) / 2 + 0.05, o.ys - 0.16, o.ys, z - (X ? th : pw) / 2 - 0.05, z + (X ? th : pw) / 2 + 0.05, { skip: "" }); this.solid(x - (X ? pw : th) / 2, x + (X ? pw : th) / 2, z - (X ? th : pw) / 2, z + (X ? th : pw) / 2, y0, o.ys); }
      if (i === n) break;
      const b0 = a + pw / 2, b1 = a + bay - pw / 2, m = (b0 + b1) / 2, r = (b1 - b0) / 2, ry = Math.min(o.r || r, o.h - o.ys - 0.12);
      let q = [b0, o.ys];
      for (let j = 1; j <= seg; j++) { const t = Math.PI * j / seg, p = [m - Math.cos(t) * r, o.ys + Math.sin(t) * ry]; for (const e of [-1, 1]) G.face(key, col, V(q[0], q[1], e), V(p[0], p[1], e), V(p[0], o.h, e), V(q[0], o.h, e), X ? 0 : e, 0, X ? e : 0); G.face(key, shade(col, 0.8), V(q[0], q[1], -1), V(p[0], p[1], -1), V(p[0], p[1], 1), V(q[0], q[1], 1), 0, -1, 0); q = p; }
      if (o.pier !== 0) for (const [s, e] of [[a, b0], [b1, a + bay]]) for (const d of [-1, 1]) G.face(key, col, V(s, o.ys, d), V(e, o.ys, d), V(e, o.h, d), V(s, o.h, d), X ? 0 : d, 0, X ? d : 0);
    }
    const A = [Math.min(x0, x1) - (X ? pw / 2 : th / 2), Math.max(x0, x1) + (X ? pw / 2 : th / 2), Math.min(z0, z1) - (X ? th / 2 : pw / 2), Math.max(z0, z1) + (X ? th / 2 : pw / 2)];
    G.box("paint", o.col2 || shade(col, 1.05), A[0] - 0.08, A[1] + 0.08, o.h, o.h + 0.14, A[2] - 0.08, A[3] + 0.08, { skip: "" });
    for (const e of [0, 1]) { const p = V(a0 + (e ? L + pw / 2 : -pw / 2), 0, -1), r = V(a0 + (e ? L + pw / 2 : -pw / 2), 0, 1); G.face(key, col, [p[0], o.ys, p[2]], [r[0], o.ys, r[2]], [r[0], o.h, r[2]], [p[0], o.h, p[2]], X ? (e ? 1 : -1) : 0, 0, X ? 0 : (e ? 1 : -1)); }
  };
  P.pergola = function (x0, x1, z0, z1, h, col, o) {
    o = o || {}; const G = this.g, X = x1 - x0 >= z1 - z0, L = X ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(L / (o.bay || 3))), y = o.y || 0;
    for (let i = 0; i <= n; i++) for (const s of [0, 1]) { const u = (X ? x0 : z0) + 0.15 + i * (L - 0.3) / n, v = s ? (X ? z1 : x1) - 0.15 : (X ? z0 : x0) + 0.15; if (o.wallSide != null && o.wallSide === s) continue; this.column(X ? u : v, X ? v : u, y, y + h, o.r || 0.11, o.post != null ? o.post : col, { square: !o.round, trim: false, key: o.postKey }); }
    for (const s of [0, 1]) { const v = s ? (X ? z1 : x1) - 0.15 : (X ? z0 : x0) + 0.15; X ? G.box("paint", col, x0 - 0.3, x1 + 0.3, y + h, y + h + 0.2, v - 0.07, v + 0.07, { skip: "" }) : G.box("paint", col, v - 0.07, v + 0.07, y + h, y + h + 0.2, z0 - 0.3, z1 + 0.3, { skip: "" }); }
    const m = Math.round(L / (o.step || 0.5)); for (let i = 0; i <= m; i++) { const u = (X ? x0 : z0) + i * L / m; X ? G.box("paint", shade(col, 0.95), u - 0.035, u + 0.035, y + h + 0.17, y + h + 0.33, z0 - 0.35, z1 + 0.35, { skip: "" }) : G.box("paint", shade(col, 0.95), x0 - 0.35, x1 + 0.35, y + h + 0.17, y + h + 0.33, u - 0.035, u + 0.035, { skip: "" }); }
    if (o.vine) for (let i = 0; i < L * 1.3; i++) { const u = (X ? x0 : z0) + h01(i, L, 3) * L, v = (X ? z0 : x0) + h01(L, i, 4) * (X ? z1 - z0 : x1 - x0), r = 0.35 + h01(i, i, 5) * 0.4; this.at("hedge", o.vine, X ? u : v, y + h + 0.34, X ? v : u, r * 2, 0.22, r * 1.8, { ry: i }); }
    if (this.far) G.box("paint", shade(col, 0.9), x0, x1, y + h, y + h + 0.5, z0, z1, { skip: "" });
  };

  /* ==================== THE GROUNDS ==================== */
  const GY = { lawn: 0.035, snow: 0.035, court: 0.05, gravel: 0.055, setts: 0.06, pave: 0.07 }, LOOSE = { gravel: 1, setts: 1 };
  // (cut fine enough for its unevenness to show; the far form is one sheet)
  const CELL = { gravel: 1.6, setts: 2, pave: 2.4, lawn: 3.4, turf: 2.6, court: 3.4, snow: 5 };
  // where the wheels go: two bare lines 1.56 m apart, darker, the crown between them loose and pale; e: how far from the middle
  const ruts = (e) => { const d = Math.abs(Math.abs(e) - 0.78); return d < 0.42 ? 0.8 + 0.2 * (d / 0.42) * (d / 0.42) : Math.abs(e) < 0.36 ? 1.08 : 1; };
  const cuts = (a, b, s) => { const n = Math.max(1, Math.round((b - a) / s)), L = []; for (let i = 0; i <= n; i++) L.push(a + (b - a) * i / n); return L; };
  // (what is laid on the ground, sheet by sheet: each goes over the ones it laps, FO.lay)
  const sheet = (E, key, n0) => { const B = E.g.b[key]; if (B && B.n > n0) (E.sheets || (E.sheets = [])).push([B, n0, B.n]); }, now = (E, key) => (E.g.b[key] ? E.g.b[key].n : 0);
  P.ground = function (key, col, x0, x1, z0, z1, y) {
    const Y = y != null ? y : GY[key] || 0.05, G = this.g, n0 = now(this, key), s = (CELL[key] || 99) * (PHONE ? 2 : 1);
    if (LOOSE[key]) this.laid.push({ key: key, y: Y, x0: x0, x1: x1, z0: z0, z1: z1 }); else if (key === "pave") this.paved.push([x0, x1, z0, z1]);
    if (this.far) return G.face(key, col, [x0, Y, z0], [x1, Y, z0], [x1, Y, z1], [x0, Y, z1], 0, 1, 0);
    // a rectangle no wider than a drive is one
    const w = x1 - x0, d = z1 - z0, way = LOOSE[key] && Math.min(w, d) < 7 && Math.min(w, d) > 3.6 && Math.max(w, d) > 2.2 * Math.min(w, d), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    const o = way ? { tint: d > w ? (x) => ruts(x - mx) : (x, z) => ruts(z - mz) } : undefined, at = [0.36, 0.78, 1.2], side = (a, b, m) => [a].concat(at.map((q) => m - q).reverse(), at.map((q) => m + q), [b]);
    const X = way && d > w ? side(x0, x1, mx) : cuts(x0, x1, s), Z = way && w >= d ? side(z0, z1, mz) : cuts(z0, z1, s);
    for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Z.length; j++) { const a = [X[i], Y, Z[j]], b = [X[i + 1], Y, Z[j]], c = [X[i + 1], Y, Z[j + 1]], e = [X[i], Y, Z[j + 1]]; if (i + j & 1) { G.tri(key, col, a, e, c, o); G.tri(key, col, a, c, b, o); } else { G.tri(key, col, a, e, b, o); G.tri(key, col, b, e, c, o); } }
    sheet(this, key, n0);
  };
  P.round = function (key, col, x, z, r, y, r0) {
    if (key === "lawn" && y > 0.07) key = "turf";
    const Y = y != null ? y : GY[key] || 0.05, G = this.g, n0 = now(this, key);
    if (LOOSE[key]) this.laid.push({ key: key, y: Y, x: x, z: z, r: r, r0: r0 || 0 }); else if (key === "turf") this.isles.push([x, z, r, y]);
    if (this.far || !CELL[key]) return G.disc(key, col, x, z, r, Y, this.far ? 14 : 36, r0);
    // (round and round: the way the cars take about the island)
    const R = cuts(r0 || 0, r, CELL[key] * (PHONE ? 2 : 1) * 0.8), n = PHONE ? 24 : 40, m = r - 2.7, o = LOOSE[key] && r > 6 ? { tint: (a, b) => ruts(Math.hypot(a - x, b - z) - m) } : undefined;
    if (o) { for (const q of [-1.2, -0.78, -0.36, 0.36, 0.78, 1.2]) R.push(m + q); R.sort((a, b) => a - b); }
    for (let j = 0; j + 1 < R.length; j++) { if (R[j + 1] - R[j] < 0.04) { R[j + 1] = R[j]; continue; } for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, p = (t, q) => [x + Math.cos(t) * q, Y, z + Math.sin(t) * q]; if (R[j] > 0.01) G.tri(key, col, p(a, R[j]), p(b, R[j]), p(b, R[j + 1]), o); G.tri(key, col, p(a, R[j]), p(b, R[j + 1]), p(a, R[j + 1]), o); } }
    sheet(this, key, n0);
  };
  // a way along points, `half` wide each side, its corners eased. One that comes in from outside begins at the road
  P.strip = function (key, col, pts, half, y) {
    const Y = y != null ? y : GY[key], S = [], G = this.g, n0 = now(this, key), D = this.rec.D;
    if (D && D.road && pts[0][1] < D.gate[1] - 4) pts = [[pts[0][0], D.gate[1] - D.road]].concat(pts.slice(1));
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], a = pts[i - 1], b = pts[i + 1]; if (!a || !b) { S.push(p); continue; }
      const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(half * 2.2, la * 0.48, lb * 0.48), u = [p[0] + (a[0] - p[0]) / la * r, p[1] + (a[1] - p[1]) / la * r], v = [p[0] + (b[0] - p[0]) / lb * r, p[1] + (b[1] - p[1]) / lb * r];
      for (let k = 0; k <= 6; k++) { const t = k / 6, m = 1 - t; S.push([m * m * u[0] + 2 * m * t * p[0] + t * t * v[0], m * m * u[1] + 2 * m * t * p[1] + t * t * v[1]]); }
    }
    if (!this.far) for (let i = S.length - 1; i > 0; i--) { const a = S[i - 1], b = S[i], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / (PHONE ? 5 : 2.4)); for (let k = n - 1; k > 0; k--) S.splice(i, 0, [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    const drive = half > 1.7, O = this.far ? [-half, half] : drive && LOOSE[key] ? [-half, -1.2, -0.78, -0.36, 0.36, 0.78, 1.2, half] : [-half, 0, half];
    const L = S.map((p, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return O.map((e) => [p[0] - dz / l * e, Y, p[1] + dx / l * e]); });
    if (LOOSE[key]) this.laid.push({ key: key, y: Y, line: S, half: half, rim: [L.map((r) => r[0]), L.map((r) => r[r.length - 1])] });
    else this.trails.push([S, half]);
    // (what each vertex is told: its own place across the way)
    const o = !this.far && LOOSE[key] ? { k: 1 } : null;
    for (let i = 0; i + 1 < L.length; i++) for (let j = 0; j + 1 < O.length; j++) {
      const a = L[i][j], b = L[i][j + 1], c = L[i + 1][j + 1], d = L[i + 1][j], f = (e) => (drive ? ruts(e) : Math.abs(e) < 0.1 ? 0.9 : 1), ka = f(O[j]), kb = f(O[j + 1]);
      if (o) o.tint = (x, z) => (x === a[0] && z === a[2] || x === d[0] && z === d[2] ? ka : kb);
      G.face(key, col, a, b, c, d, 0, 1, 0, o || undefined);
    }
    sheet(this, key, n0);
  };
  /* THE EDGE OF A GRAVEL OR SETT WAY: a stone kerb, a hand wide and a thumb proud, wherever it meets grass or beds; none across
     the gate, through another piece of the drive, along a terrace or under a house. Laid last, when all of it is known. */
  P.kerbs = function () {
    if (!this.laid.length) return;
    const D = this.rec.D, G = this.g, gz = D ? D.gate[1] : -1e3, col = (D && D.kerb) || 0xb3aa98, W = 0.13;
    const segd = (L, x, z) => { let m = 1e9; for (let i = 1; i < L.length; i++) { const [ax, az] = L[i - 1], [bx, bz] = L[i], u = bx - ax, v = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * u + (z - az) * v) / (u * u + v * v || 1))); m = Math.min(m, Math.hypot(x - ax - u * t, z - az - v * t)); } return m; };
    const inLaid = (q, x, z) => (q.line ? segd(q.line, x, z) < q.half - 0.02 : q.r ? Math.hypot(x - q.x, z - q.z) < q.r - 0.02 && Math.hypot(x - q.x, z - q.z) > q.r0 : x > q.x0 + 0.02 && x < q.x1 - 0.02 && z > q.z0 + 0.02 && z < q.z1 - 0.02);
    const shut = []; for (const id in this.blocks) { const B = this.blocks[id]; shut.push([B.x - B.w / 2 - 0.1, B.x + B.w / 2 + 0.1, B.z - B.d / 2 - 0.1, B.z + B.d / 2 + 0.1]); }
    for (const r of this.paved) shut.push([r[0] - 0.12, r[1] + 0.12, r[2] - 0.12, r[3] + 0.12]); for (const r of this.floors) shut.push(r);
    const [lx0, lx1, , lz1] = D ? D.land : [-1e3, 1e3, 0, 1e3];
    const free = (x, z, own) => {
      if (z < gz + 0.6 && z > gz - 0.9 || x < lx0 + 0.4 || x > lx1 - 0.4 || z > lz1 - 0.4) return false;      // (the gate's own line, and the foot of the wall)
      for (const q of this.laid) if (q !== own && inLaid(q, x, z)) return false;
      const w = this.w(x, z); if (C.highwayDeckAt && C.highwayDeckAt(w[0], w[1])) return false;      // (nor out on the road itself, over its edge line)
      for (const r of shut) if (x > r[0] && x < r[1] && z > r[2] && z < r[3]) return false;
      for (const [L, h] of this.trails) if (segd(L, x, z) < h + 0.05) return false;
      return true;
    };
    const edge = (q, P0, P1, nx, nz) => { // a run from P0 to P1, its outside along n
      const l = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), n = Math.max(1, Math.round(l / 0.6)); let a = null;
      const put = (s, t) => { const p = (k, e, y) => [P0[0] + (P1[0] - P0[0]) * k / n + nx * e, y, P0[1] + (P1[1] - P0[1]) * k / n + nz * e], y1 = q.y + 0.05, c = shade(col, 0.92 + 0.14 * h01(P0[0] + s, P0[1], 71)), B = G.far ? null : G.bucket("kerb"), n0 = B && B.n; G.face("kerb", c, p(s, 0, y1), p(t, 0, y1), p(t, W, y1), p(s, W, y1), 0, 1, 0); G.face("kerb", c, p(s, 0, 0), p(t, 0, 0), p(t, 0, y1), p(s, 0, y1), -nx, 0, -nz); G.face("kerb", c, p(s, W, 0), p(t, W, 0), p(t, W, y1), p(s, W, y1), nx, 0, nz); if (B) B.R.push(n0, B.n, lookOf(c)); };      // (a piece: where two ways meet, two of them lie across one another)
      for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, x = P0[0] + (P1[0] - P0[0]) * k + nx * 0.07, z = P0[1] + (P1[1] - P0[1]) * k + nz * 0.07, ok = free(x, z, q); if (ok && a == null) a = i; if (!ok && a != null) { put(a, i); a = null; } if (ok && i - a >= 3) { put(a, i + 1); a = null; } }
      if (a != null) put(a, n);
    };
    for (const q of this.laid) {
      if (q.kerb === false) continue;
      if (q.rim) for (const [k, R] of q.rim.entries()) for (let i = 0; i + 1 < R.length; i++) { const a = R[i], b = R[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l < 0.05) continue; const s = k ? 1 : -1; edge(q, [a[0], a[2]], [b[0], b[2]], -(b[2] - a[2]) / l * s, (b[0] - a[0]) / l * s); }
      else if (q.r) { const n = Math.round(q.r * 5); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, m = (a + b) / 2; edge(q, [q.x + Math.cos(a) * q.r, q.z + Math.sin(a) * q.r], [q.x + Math.cos(b) * q.r, q.z + Math.sin(b) * q.r], Math.cos(m), Math.sin(m)); } }
      else { edge(q, [q.x0, q.z0], [q.x1, q.z0], 0, -1); edge(q, [q.x0, q.z1], [q.x1, q.z1], 0, 1); edge(q, [q.x0, q.z0], [q.x0, q.z1], -1, 0); edge(q, [q.x1, q.z0], [q.x1, q.z1], 1, 0); }
    }
    // the island in a turning circle has its kerb round it, the grass a little higher
    for (const [x, z, r, y] of this.isles) { if (!this.laid.some((q) => inLaid(q, x + r + 0.1, z))) continue; const n = Math.max(20, Math.round(r * 6)); G.lathe("kerb", col, x, z, [[r + W, 0.02], [r + W, y + 0.06], [r, y + 0.06], [r, y - 0.01]], n); }
  };
  /* what stands round the land: o.kind "wall" (key, col, cap, piers), "rail" (a dwarf wall and iron), "ranch", "picket", "slat" */
  P.fence = function (x0, z0, x1, z1, o) {
    const X = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = X ? Math.abs(x1 - x0) : Math.abs(z1 - z0), G = this.g, h = o.h || 2.1, t = o.t || 0.36, a = X ? Math.min(x0, x1) : Math.min(z0, z1), at = X ? z0 : x0;
    if (L < 0.3) return;
    const b = (key, col, u0, u1, y0, y1, th, e) => (X ? G.box(key, col, u0, u1, y0, y1, at - th / 2, at + th / 2, e) : G.box(key, col, at - th / 2, at + th / 2, y0, y1, u0, u1, e));
    const n = Math.max(1, Math.round(L / (o.step || 4.5))), cap = o.cap != null ? o.cap : 0xcfc6b2;
    const pier = (u, w, H) => { b(o.pkey || o.key || "stucco", o.pcol != null ? o.pcol : o.col, u - w / 2, u + w / 2, 0, H, w); b("paint", cap, u - w / 2 - 0.06, u + w / 2 + 0.06, H, H + 0.12, w + 0.12, { skip: "" }); };
    if (o.kind === "ranch") {
      for (let i = 0; i <= n; i++) { const u = a + i * L / n; b("paint", o.col, u - 0.08, u + 0.08, 0, h, 0.16); }
      for (const y of [0.35, 0.75, 1.15]) if (y < h) b("paint", shade(o.col, 1.06), a, a + L, y - 0.07, y + 0.07, 0.05, { skip: "" });
      if (this.far) b("paint", o.col, a, a + L, 0.5, 1.0, 0.45);
    } else if (o.kind === "rail") {
      const y = o.base || 0.6; b(o.key || "brick", o.col, a, a + L, 0, y, t); b("paint", cap, a, a + L, y, y + 0.08, t + 0.08, { skip: "" });
      for (let i = 0; i <= n; i++) pier(a + i * L / n, 0.5, h + 0.15);
      if (!this.far) {
        const m = Math.max(1, Math.round(L / (PHONE ? 0.3 : 0.16))), c = o.iron || 0x1e2224;
        for (const yy of [y + 0.16, h - 0.2]) b("paint", c, a, a + L, yy - 0.02, yy + 0.02, 0.04, { skip: "" });
        for (let i = 0; i < m; i++) { const u = a + (i + 0.5) * L / m; b("paint", c, u - 0.011, u + 0.011, y + 0.08, h, 0.022, { skip: "tb" }); }
      }
    } else if (o.kind === "picket") {
      const m = Math.max(1, Math.round(L / (PHONE ? 0.32 : 0.16)));
      if (this.far) b("paint", o.col, a, a + L, 0, h, 0.45); else for (let i = 0; i < m; i++) { const u = a + (i + 0.5) * L / m; b("paint", o.col, u - 0.045, u + 0.045, 0.08, h - 0.06 * (i % 2), 0.025, { skip: "b" }); }
      for (const y of [0.35, h - 0.3]) b("paint", shade(o.col, 0.94), a, a + L, y - 0.04, y + 0.04, 0.08, { skip: "" });
      const q = Math.max(1, Math.round(L / 2.6)); for (let i = 0; i <= q; i++) { const u = a + i * L / q; b("paint", o.col, u - 0.07, u + 0.07, 0, h + 0.08, 0.14); }
    } else if (o.kind === "slat") {
      if (this.far) b("boards", o.col, a, a + L, 0, h, 0.45);
      const m = Math.round(h / 0.2); for (let i = 0; i < m; i++) b("boards", o.col, a, a + L, 0.12 + i * 0.2, 0.28 + i * 0.2, 0.05, { skip: "" });
      for (let i = 0; i <= n; i++) { const u = a + i * L / n; b("paint", o.post || 0x2a2d30, u - 0.05, u + 0.05, 0, h + 0.05, 0.12); }
    } else {
      b(o.key || "stucco", o.col, a, a + L, 0, h, t);
      if (o.plinth) b("paint", o.plinth, a, a + L, 0, 0.4, t + 0.1, { skip: "bt" });
      if (o.tile) { b("clay", o.tile, a, a + L, h, h + 0.1, t + 0.26, { skip: "" }); b("clay", o.tile, a, a + L, h + 0.1, h + 0.2, t * 0.6); } else b("paint", cap, a, a + L, h, h + 0.1, t + 0.12, { skip: "" });
      if (o.piers !== false) for (let i = 0; i <= n; i++) pier(a + i * L / n, t + 0.22, h + 0.25);
    }
    X ? this.solid(a, a + L, at - t / 2, at + t / 2, 0, h) : this.solid(at - t / 2, at + t / 2, a, a + L, 0, h);
  };
  // the whole boundary, open at the gate in the front: o.gate { x, w }; o.open: sides left out; o.side: another kind for the other three
  P.bounds = function (x0, x1, z0, z1, o) {
    const g = o.gate, s = o.open || "", side = o.side || o;
    if (g) { this.fence(x0, z0, g.x - g.w / 2 - 0.9, z0, o); this.fence(g.x + g.w / 2 + 0.9, z0, x1, z0, o); } else if (s.indexOf("F") < 0) this.fence(x0, z0, x1, z0, o);
    if (s.indexOf("L") < 0) this.fence(x0, z0, x0, z1, side); if (s.indexOf("R") < 0) this.fence(x1, z0, x1, z1, side); if (s.indexOf("B") < 0) this.fence(x0, z1, x1, z1, side);
  };
  /* THE GATE: two piers with a lamp, two leaves that swing in for whoever comes up to them */
  P.gate = function (x, z, w, o) {
    o = o || {}; const G = this.g, h = o.h || 2.5, pw = o.pw || 0.95, ph = o.ph || h + 0.6, key = o.key || "stucco", col = o.col, cap = o.cap != null ? o.cap : 0xcfc6b2;
    for (const s of [-1, 1]) {
      const px = x + s * (w / 2 + pw / 2);
      G.box(key, col, px - pw / 2, px + pw / 2, 0, ph, z - pw / 2, z + pw / 2); this.solid(px - pw / 2, px + pw / 2, z - pw / 2, z + pw / 2, 0, ph);
      G.box("paint", cap, px - pw / 2 - 0.1, px + pw / 2 + 0.1, ph, ph + 0.16, z - pw / 2 - 0.1, z + pw / 2 + 0.1, { skip: "" }); G.box("paint", cap, px - pw / 2 + 0.08, px + pw / 2 - 0.08, ph + 0.16, ph + 0.3, z - pw / 2 + 0.08, z + pw / 2 - 0.08);
      if (o.top === "ball") G.lathe("paint", cap, px, z, [[0.12, ph + 0.3], [0.1, ph + 0.4], [0.24, ph + 0.52], [0.31, ph + 0.72], [0.24, ph + 0.92], [0.02, ph + 1.03]], 10);
      else if (o.top !== "none") this.lamp(px, ph + 0.52, z, 0.3, 0.38, { cap: 0x23272a });
      if (s > 0 && !this.far && pw > 0.85) { G.box("paint", 0x2a2c2e, px - 0.34, px + 0.34, 1.35, 1.8, z - pw / 2 - 0.03, z - pw / 2, { skip: "" }); G.box("paint", 0xc9a45a, px - 0.28, px + 0.28, 1.5, 1.54, z - pw / 2 - 0.04, z - pw / 2); G.box("paint", 0xc9a45a, px - 0.2, px + 0.2, 1.62, 1.68, z - pw / 2 - 0.04, z - pw / 2); }
    }
    if (o.arch) { const y = ph + 0.3; G.box("paint", o.arch, x - w / 2 - pw, x + w / 2 + pw, y, y + 0.34, z - 0.16, z + 0.16, { skip: "" }); }
    this.gates.push({ x: x, z: z, w: w, h: h, style: o.style || "iron", col: o.leaf != null ? o.leaf : 0x1e2224 });
  };
  function gateLeaf(L, h, style, col) {
    const G = new Bag(false), b = (c, x0, x1, y0, y1, t) => G.box("paint", c, x0, x1, y0, y1, -t / 2, t / 2, { skip: "" });
    if (style === "timber" || style === "steel") {
      const n = Math.round(L / 0.16); b(col, 0, L, 0.08, 0.24, 0.07); b(col, 0, L, h - 0.16, h, 0.07); b(col, 0, 0.12, 0.24, h - 0.16, 0.07); b(col, L - 0.12, L, 0.24, h - 0.16, 0.07);
      for (let i = 0; i < n; i++) b(shade(col, 0.92 + 0.1 * (i % 2)), 0.02 + i * L / n, (i + 1) * L / n - 0.012, 0.2, h - 0.12, 0.035);
      if (style === "timber") G.bar("paint", shade(col, 0.8), [0.1, 0.3, 0.045], [L - 0.1, h - 0.25, 0.045], 0.05, 0.13);
    } else if (style === "ranch") {
      for (const y of [0.25, 0.65, 1.05, 1.42]) b(col, 0, L, y - 0.07, y + 0.07, 0.05); b(col, 0, 0.14, 0.1, 1.5, 0.07); b(col, L - 0.14, L, 0.1, 1.5, 0.07); G.bar("paint", col, [0.1, 0.2, 0.04], [L - 0.1, 1.42, 0.04], 0.04, 0.13);
    } else {
      const n = Math.round(L / 0.15), top = (x) => h - 0.1 + 0.32 * Math.pow(x / L, 2);
      b(col, 0, L, 0.1, 0.16, 0.05); b(col, 0, L, 0.95, 1.0, 0.05); b(col, 0, 0.07, 0.05, top(0), 0.07); b(col, L - 0.06, L, 0.05, top(L) + 0.04, 0.06);
      for (let i = 1; i < n; i++) { const x = i * L / n; b(col, x - 0.012, x + 0.012, 0.12, top(x) + 0.12, 0.024); b(0xc9a45a, x - 0.022, x + 0.022, top(x) + 0.12, top(x) + 0.2, 0.03); if (i % 2) b(col, x - 0.04, x + 0.04, 1.0, 1.06, 0.03); }
      for (let i = 0; i < 6; i++) G.bar("paint", col, [i * L / 6, top(i * L / 6), 0], [(i + 1) * L / 6, top((i + 1) * L / 6), 0], 0.05, 0.05);
    }
    return G.geo("paint");
  }
  const SILL = 0xb9ae9a;
  /* A SMALL BUILDING OF THE KIT'S OWN: a gatehouse, a garage, stables, a pool house. Four walls with openings cut in them
     ([face, a0, a1, y0, y1, "pane" | "sash" | "arch"?], a from its own middle), a floor, a ceiling; no storey over it. */
  P.hut = function (o) {
    const G = this.g, t = o.t || 0.3, x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, z0 = o.z - o.d / 2, z1 = o.z + o.d / 2, h = o.h || 2.9, [key, col] = o.wall, inn = o.inner != null ? o.inner : 0xe4dfd3, seen = new Set((o.cut || []).map((q) => q[0]).concat((o.open || "").split("")));
    this.floors.push([x0 - 0.05, x1 + 0.05, z0 - 0.05, z1 + 0.05]);
    // (a wall nobody thought of gets a row of small high windows, none in the middle where a chimney may climb)
    const blind = o.blind || [h - 1.12, h - 0.42], more = []; for (const f of ["F", "B", "L", "R"]) { const L = (f === "F" || f === "B" ? o.w : o.d) - 1.2, n = L < 4 ? 1 : 2 * Math.max(1, Math.round(L / 6)); if (!seen.has(f) && L > 2) for (let i = 0; i < n; i++) { const a = n < 2 ? L * 0.24 : -L / 2 + (i + 0.5) * L / n; more.push([f, a - 0.55, a + 0.55, blind[0], blind[1], o.glass || "sash"]); } }
    if (more.length) o = Object.assign({}, o, { cut: (o.cut || []).concat(more) });
    if (!this.far && o.pipes !== false) { const f = o.f || (o.open || "F")[0] || "F", n = NORM[f] || NORM.F, X = n[1] !== 0, pc = o.pipe != null ? o.pipe : 0x3a3f42; for (const s of [-1, 1]) { const px = X ? (s < 0 ? x0 + 0.22 : x1 - 0.22) : n[0] < 0 ? x1 + 0.07 : x0 - 0.07, pz = X ? (n[1] < 0 ? z1 + 0.07 : z0 - 0.07) : s < 0 ? z0 + 0.22 : z1 - 0.22; G.lathe("paint", pc, px, pz, [[0.045, 0.06], [0.045, h]], 6); for (const y of [0.5, h * 0.55, h - 0.25]) this.at("paint", pc, px, y, pz, X ? 0.16 : 0.12, 0.05, X ? 0.12 : 0.16, { skip: "" }); this.at("paint", 0x9c978a, px - n[0] * 0.18, 0.06, pz - n[1] * 0.18, X ? 0.34 : 0.5, 0.1, X ? 0.5 : 0.34, { skip: "b" }); } }
    for (const f of ["F", "B", "L", "R"]) {
      if ((o.open || "").indexOf(f) >= 0) continue;
      const X = f === "F" || f === "B", H = (X ? o.w : o.d) / 2 - (X ? 0 : t), holes = (o.cut || []).filter((q) => q[0] === f).map((q) => ({ a0: q[1], a1: q[2], y0: q[3], y1: q[4], g: q[5] }));
      const pl = f === "F" ? z0 : f === "B" ? z1 - t : f === "L" ? x0 : x1 - t, m = X ? o.x : o.z, near = f === "F" || f === "L";
      const put = (k, c, a0, a1, y0, y1, p0, p1, e) => (X ? G.box(k, c, m + a0, m + a1, y0, y1, p0, p1, e) : G.box(k, c, p0, p1, y0, y1, m + a0, m + a1, e));
      const hard = (a0, a1, y0, y1, p0, p1) => (X ? this.solid(m + a0, m + a1, p0, p1, y0, y1) : this.solid(p0, p1, m + a0, m + a1, y0, y1));
      for (const r of rects(-H, H, -0.1, h, holes)) {
        put(key, col, r[0], r[1], r[2], r[3], pl, pl + t, { skip: r[2] < 0 ? "b" : "" }); hard(r[0], r[1], r[2], r[3], pl, pl + t);
        if (!this.far) { const i0 = near ? pl + t : pl - 0.02; put("paint", inn, r[0], r[1], Math.max(0.1, r[2]), r[3], i0, i0 + 0.02, { skip: "b" }); }
      }
      for (const q of holes) {
        if (q.g === "pane" || q.g === "sash") {
          if (this.far) { put("glow", 0xffffff, q.a0, q.a1, q.y0, q.y1, pl - 0.03, pl + t + 0.03, {}); continue; }
          const c = o.frame != null ? o.frame : 0xefece4, pm = pl + t / 2, n = Math.max(1, Math.round((q.a1 - q.a0) / 1.3));
          put("glass", 0xffffff, q.a0, q.a1, q.y0, q.y1, pm - 0.01, pm + 0.01, { skip: "" }); hard(q.a0, q.a1, q.y0, q.y1, pm - 0.04, pm + 0.04);
          for (let i = 0; i <= n; i++) { const a = clamp(q.a0 + (q.a1 - q.a0) * i / n, q.a0 + 0.03, q.a1 - 0.03); put("paint", c, a - 0.03, a + 0.03, q.y0, q.y1, pm - 0.04, pm + 0.04, { skip: "" }); }
          for (const y of [q.y0 + 0.03, q.y1 - 0.03].concat(q.g === "sash" ? [(q.y0 + q.y1) / 2] : [])) put("paint", c, q.a0, q.a1, y - 0.03, y + 0.03, pm - 0.036, pm + 0.036, { skip: "" });
          if (q.y0 > 0.3) put("paint", o.sill != null ? o.sill : SILL, q.a0 - 0.08, q.a1 + 0.08, q.y0 - 0.08, q.y0, pl - (near ? 0.07 : 0.03), pl + t + (near ? 0.03 : 0.07), { skip: "" });
        } else if (q.g !== "arch" && o.hood !== false && !this.far) put("paint", o.lintel != null ? o.lintel : shade(col, 0.8), q.a0 - 0.15, q.a1 + 0.15, q.y1, q.y1 + 0.2, pl - 0.03, pl + t + 0.03, { skip: "" });
      }
    }
    if (o.floor !== false) { G.box(o.floorKey || "pave", o.floor != null ? o.floor : 0xb8b2a6, x0 + 0.02, x1 - 0.02, -0.1, 0.1, z0 + 0.02, z1 - 0.02, { skip: "b" }); this.plat(x0, x1, z0, z1, 0.1); }
    if (o.ceil !== false && !this.far) G.face("paint", inn, [x0, h - 0.02, z0], [x1, h - 0.02, z0], [x1, h - 0.02, z1], [x0, h - 0.02, z1], 0, -1, 0);
    if (o.lampIn !== false) this.lamp(o.x, h - 0.1, o.z, 0.5, 0.08);
    return { x0: x0, x1: x1, z0: z0, z1: z1, h: h };
  };
  /* THE GARAGE: n bays whose doors roll up (city/house_yard.js), a bench along the back, a car's stand in each */
  P.garage = function (o) {
    const n = o.n || 4, bw = o.bay || 3.7, dw = o.dw || 2.9, dh = o.dh || 2.45, D = o.d || 7, f = o.f || "F", X = f === "F" || f === "B", W = n * bw + 0.5, h = o.h || 3.1, cut = [];
    for (let i = 0; i < n; i++) { const a = -W / 2 + 0.25 + (i + 0.5) * bw; cut.push([f, a - dw / 2, a + dw / 2, -1, dh]); }
    const side = o.sideDoor || (X ? "L" : "F"), H = this.hut(Object.assign({}, o, { w: X ? W : D, d: X ? D : W, h: h, cut: cut.concat([[side, -0.5, 0.5, -1, 2.15]], o.cut || []), floorKey: "cast", floor: 0xa7a49c, t: 0.34 }));
    const n0 = NORM[f], sg = n0[0] + n0[1], front = X ? (sg < 0 ? H.z0 : H.z1) : sg < 0 ? H.x0 : H.x1, back = X ? (sg < 0 ? H.z1 : H.z0) : sg < 0 ? H.x1 : H.x0, P2 = (a, p) => (X ? [o.x + a, p] : [p, o.z + a]), dc = o.doorCol != null ? o.doorCol : 0xe6e2d8;
    for (let i = 0; i < n; i++) {
      const a = cut[i][1] + dw / 2, p = P2(a, front - sg * 0.14); this.doors.push({ x: p[0], z: p[1], y: 0.1, w: dw, h: dh - 0.1, f: f, col: dc });
      if (this.far) { const q = P2(a, front), u = dw / 2; X ? this.g.box("paint", dc, q[0] - u, q[0] + u, 0, dh, q[1] - 0.45, q[1] + 0.45) : this.g.box("paint", dc, q[0] - 0.45, q[0] + 0.45, 0, dh, q[1] - u, q[1] + u); continue; }
      this.stands.push({ in: P2(a, front - sg * (D * 0.5 + 0.1)), out: P2(a, front + sg * 4.6), f: f });
      const l = P2(a, front - sg * D * 0.45); this.lamp(l[0], h - 0.08, l[1], 0.9, 0.06, { dark: true });
      if (o.lamps !== false && i) { const q = P2(a - bw / 2, front + sg * 0.14); this.lamp(q[0], dh - 0.15, q[1], 0.16, 0.26, { cap: 0x23272a }); }
    }
    if (!this.far) {
      const L = W - 3.4, q = (a, y, p, w, hh, d, key, c) => { const e = P2(a, back + sg * (0.36 + p)); this.at(key, c, e[0], y, e[1], X ? w : d, hh, X ? d : w, { skip: "" }); };
      q(0, 0.98, 0.34, L, 0.06, 0.62, "boards", 0x9a7046); for (const e of [-0.5, -0.17, 0.17, 0.5]) q(e * (L - 0.2), 0.52, 0.34, 0.1, 0.86, 0.56, "paint", 0x6a4c30);
      q(-L * 0.22, 1.7, 0.03, L * 0.42, 0.8, 0.04, "boards", 0xb18a5c); for (let i = 0; i < 9; i++) q(-L * 0.4 + i * L * 0.045, 1.72 + 0.1 * (i % 3), 0.07, 0.06, 0.3 + 0.1 * (i % 2), 0.03, "paint", [0x9aa0a4, 0xb0332a, 0x55595c][i % 3]);
      q(L * 0.3, 1.95, 0.22, L * 0.3, 0.05, 0.38, "boards", 0x8a6a48); for (let i = 0; i < 6; i++) q(L * (0.18 + i * 0.045), 2.08, 0.2, 0.16, 0.2, 0.16, "paint", [0x2f4a63, 0x9a2f28, 0xc9a13a, 0x3b5a3f, 0x2b2d30, 0x8c8f92][i]);
      const c0 = P2(-L / 2, back + sg * 0.34), c1 = P2(L / 2, back + sg * 1.02); this.solid(c0[0], c1[0], c0[1], c1[1], 0, 1.0);
    }
    return H;
  };
  P.fountain = function (x, z, r, col, o) {
    o = o || {}; const G = this.g, c = col, y = 0.55;
    G.lathe("paint", c, x, z, [[r + 0.25, 0], [r + 0.25, 0.12], [r + 0.1, 0.18], [r + 0.06, y - 0.12], [r + 0.2, y - 0.06], [r + 0.2, y], [r - 0.08, y], [r - 0.1, 0.1]], 24, { keep: true });
    for (const [a, b] of [[0.98, 0.42], [0.76, 0.76], [0.42, 0.98]]) this.solid(x - r * a, x + r * a, z - r * b, z + r * b, 0, y);
    this.water(x, y - 0.12, z, (r - 0.08) * 2, (r - 0.08) * 2, 0.4, true);
    if (o.plain) return;
    const k = r / 2.4, u = 0.2; G.lathe("paint", c, x, z, [[0.42 * k, 0.1], [0.42 * k, 0.5], [0.22 * k, 0.62], [0.17 * k, 1.1 * k + u], [0.26 * k, 1.25 * k + u], [1.12 * k, 1.5 * k + u], [1.2 * k, 1.6 * k + u], [1.12 * k, 1.6 * k + u], [0.2 * k, 1.46 * k + u], [0.12 * k, 1.7 * k + u], [0.1 * k, 2.3 * k + u], [0.6 * k, 2.5 * k + u], [0.64 * k, 2.58 * k + u], [0.16 * k, 2.52 * k + u], [0.06 * k, 3 * k + u], [0.02, 3.2 * k + u]], 16, { keep: true });
    if (!this.far) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, rr = i % 2 ? 1.2 * k : 0.64 * k, y1 = (i % 2 ? 1.58 : 2.56) * k + u, y0 = i % 2 ? y - 0.14 : 1.55 * k + u, e = rr + 0.22 * k; G.bar("glass", 0xffffff, [x + Math.cos(a) * rr, y1, z + Math.sin(a) * rr], [x + Math.cos(a) * e, y0, z + Math.sin(a) * e], 0.05, 0.05); }
  };
  P.pool = function (x, z, w, d, o) {
    o = o || {}; const G = this.g, c = o.col != null ? o.col : 0xd9d2c2, y = o.y || 0.1, k = 0.45, key = o.key || "pave", rim = shade(c, 1.05), dk = o.deck || [k, k, k, k];
    this.paved.push([x - w / 2 - dk[0], x + w / 2 + dk[1], z - d / 2 - dk[2], z + d / 2 + dk[3]]);
    if (o.deck) { const [a, b, e, f] = o.deck; for (const r of rects(x - w / 2 - a, x + w / 2 + b, z - d / 2 - e, z + d / 2 + f, [{ a0: x - w / 2, a1: x + w / 2, y0: z - d / 2, y1: z + d / 2 }])) { G.box(key, o.deckCol != null ? o.deckCol : c, r[0], r[1], -0.1, y, r[2], r[3], { skip: "b" }); this.plat(r[0], r[1], r[2], r[3], y); } }
    for (const s of [-1, 1]) { G.box("paint", rim, x + s * (w / 2 + k / 2) - k / 2, x + s * (w / 2 + k / 2) + k / 2, y - 0.12, y + 0.06, z - d / 2 - k, z + d / 2 + k, { skip: "b" }); G.box("paint", rim, x - w / 2, x + w / 2, y - 0.12, y + 0.06, z + s * (d / 2 + k / 2) - k / 2, z + s * (d / 2 + k / 2) + k / 2, { skip: "b" }); }
    this.water(x, y - 0.045, z, w, d, o.depth || 2.2, false); if (this.far) return;
    for (const s of [-1, 1]) { const px = x + w / 2 - 0.9 + s * 0.24, pz = z + d / 2; for (const [a, b] of [[[pz + 0.5, y], [pz + 0.5, y + 0.85]], [[pz + 0.5, y + 0.85], [pz - 0.12, y + 0.95]], [[pz - 0.12, y + 0.95], [pz - 0.12, y - 0.2]]]) G.bar("paint", 0xc4c9cc, [px, a[1], a[0]], [px, b[1], b[0]], 0.045, 0.045); }
  };
  P.spa = function (x, z, r, col) { this.g.lathe("paint", col, x, z, [[r + 0.35, 0], [r + 0.35, 0.5], [r, 0.5], [r, 0.2]], 20, { keep: true }); this.solid(x - r * 0.75, x + r * 0.75, z - r * 0.75, z + r * 0.75, 0, 0.46); this.water(x, 0.43, z, r * 2, r * 2, 0.9, true); };
  P.tennis = function (x, z, o) {
    o = o || {}; const G = this.g, X = o.axis === "x", W = 17, L = 34, a = X ? L / 2 : W / 2, b = X ? W / 2 : L / 2, y = 0.06;
    this.ground("court", o.out || 0x3c6b4e, x - a, x + a, z - b, z + b, y - 0.013); const ca = X ? 11.9 : 5.5, cb = X ? 5.5 : 11.9; this.ground("court", o.col || 0x3a5f86, x - ca, x + ca, z - cb, z + cb, y - 0.004);
    if (this.far) return;
    const ln = (u0, u1, v0, v1) => (X ? G.box("paint", 0xf1f0ea, x + v0, x + v1, y - 0.03, y + 0.008, z + u0, z + u1) : G.box("paint", 0xf1f0ea, x + u0, x + u1, y - 0.03, y + 0.008, z + v0, z + v1)), w = 0.05;
    for (const s of [-1, 1]) { ln(s * 5.485 - w, s * 5.485 + w, -11.835, 11.835); ln(s * 4.115 - w, s * 4.115 + w, -11.835, 11.835); ln(-5.535, 5.535, s * 11.885 - w, s * 11.885 + w); ln(-4.065, 4.065, s * 6.4 - w, s * 6.4 + w); } ln(-w, w, -6.35, 6.35);
    const at = (u, v) => (X ? [x + v, z + u] : [x + u, z + v]), n0 = at(-6.2, 0), n1 = at(6.2, 0), c = 0x2f4a3a, H = 3;
    for (const p of [n0, n1]) { G.lathe("paint", 0x2d4a38, p[0], p[1], [[0.05, 0], [0.05, 1.1]], 8); this.solid(p[0] - 0.06, p[0] + 0.06, p[1] - 0.06, p[1] + 0.06, 0, 1.1); }
    G.bar("paint", 0xf4f3ee, [n0[0], 1.02, n0[1]], [n1[0], 1.02, n1[1]], 0.05, 0.08); G.bar("glass", 0xffffff, [n0[0], 0.5, n0[1]], [n1[0], 0.5, n1[1]], 0.02, 0.96); this.solid(Math.min(n0[0], n1[0]) - 0.03, Math.max(n0[0], n1[0]) + 0.03, Math.min(n0[1], n1[1]) - 0.03, Math.max(n0[1], n1[1]) + 0.03, 0, 1);
    // the wire round it, and a gate in one long side by the net
    const gx = X ? -1 : -a, gz = X ? -b : -1, ge = X ? 1 : 0;
    { const u = ge ? [1, 0] : [0, 1], fr = (p0, p1, y0, y1) => G.box("paint", c, x + gx + u[0] * p0 - 0.04, x + gx + u[0] * p1 + 0.04, y0, y1, z + gz + u[1] * p0 - 0.04, z + gz + u[1] * p1 + 0.04, { skip: "" }); fr(0, 0, 0, H); fr(1.1, 1.1, 0, H); fr(0, 1.1, 2.12, 2.2); G.face("wire", c, [x + gx, 2.2, z + gz], [x + gx + u[0] * 1.1, 2.2, z + gz + u[1] * 1.1], [x + gx + u[0] * 1.1, H, z + gz + u[1] * 1.1], [x + gx, H, z + gz], u[1], 0, u[0]); this.solid(x + gx - 0.04, x + gx + u[0] * 1.1 + 0.04, z + gz - 0.04, z + gz + u[1] * 1.1 + 0.04, 2.15, H);
      // (the leaf, back against the outside of the wire)
      const q = (s, y0, y1, s1) => G.box("paint", c, x + gx - (ge ? s1 : 0.12) , x + gx - (ge ? s : 0.08), y0, y1, z + gz - (ge ? 0.12 : s1), z + gz - (ge ? 0.08 : s), { skip: "" }); q(0.04, 0.08, 2.1, 0.1); q(1.02, 0.08, 2.1, 1.08); for (const y of [0.08, 1.02, 2.04]) q(0.04, y, y + 0.06, 1.08); const e = 0.1; G.face("wire", c, ge ? [x + gx - 0.06, 0.1, z + gz - e] : [x + gx - e, 0.1, z + gz - 0.06], ge ? [x + gx - 1.06, 0.1, z + gz - e] : [x + gx - e, 0.1, z + gz - 1.06], ge ? [x + gx - 1.06, 2.08, z + gz - e] : [x + gx - e, 2.08, z + gz - 1.06], ge ? [x + gx - 0.06, 2.08, z + gz - e] : [x + gx - e, 2.08, z + gz - 0.06], ge ? 0 : 1, 0, ge ? 1 : 0); }
    for (const [x0, z0, x1, z1] of X ? [[-a, -b, -1, -b], [0.1, -b, a, -b], [-a, b, a, b], [-a, -b, -a, b], [a, -b, a, b]] : [[-a, -b, a, -b], [-a, b, a, b], [-a, -b, -a, -1], [-a, 0.1, -a, b], [a, -b, a, b]]) {
      const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 3), pt = (t) => [x + x0 + (x1 - x0) * t, z + z0 + (z1 - z0) * t];
      for (let i = 0; i <= n; i++) { const p = pt(i / n); G.box("paint", c, p[0] - 0.03, p[0] + 0.03, 0, H, p[1] - 0.03, p[1] + 0.03); }
      for (const yy of [0.08, 1.5, H]) { const p = pt(0), q = pt(1); G.bar("paint", c, [p[0], yy, p[1]], [q[0], yy, q[1]], 0.04, 0.04); }
      { const p = pt(0), q = pt(1); G.face("wire", c, [p[0], 0.08, p[1]], [q[0], 0.08, q[1]], [q[0], H, q[1]], [p[0], H, p[1]], z1 - z0, 0, x1 - x0); }
      this.solid(x + Math.min(x0, x1) - 0.03, x + Math.max(x0, x1) + 0.03, z + Math.min(z0, z1) - 0.03, z + Math.max(z0, z1) + 0.03, 0, H);
    }
  };
  // clipped box in a figure of four beds round a middle
  P.parterre = function (x, z, w, d, o) {
    o = o || {}; const G = this.g, c = o.col != null ? o.col : 0x3f5e30, h = 0.42, t = 0.42, gap = o.gap || 1.5, f = o.flower || [0xb84a5a, 0xe2c14e, 0xd8d2ea, 0xc46a35];
    this.ground(o.key || "gravel", o.path != null ? o.path : 0xcbbd9d, x - w / 2 - 1, x + w / 2 + 1, z - d / 2 - 1, z + d / 2 + 1);
    let i = 0; for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x0 = sx < 0 ? x - w / 2 : x + gap / 2, x1 = sx < 0 ? x - gap / 2 : x + w / 2, z0 = sz < 0 ? z - d / 2 : z + gap / 2, z1 = sz < 0 ? z - gap / 2 : z + d / 2;
      G.box("hedge", c, x0, x1, 0, h, z0, z0 + t); G.box("hedge", c, x0, x1, 0, h, z1 - t, z1); G.box("hedge", c, x0, x0 + t, 0, h, z0 + t, z1 - t); G.box("hedge", c, x1 - t, x1, 0, h, z0 + t, z1 - t);
      G.box("hedge", f[i % f.length], x0 + t, x1 - t, 0, 0.24, z0 + t, z1 - t, { skip: "bxXzZ" }); this.solid(x0, x1, z0, z1, 0, h);
      this.topiary(sx < 0 ? x0 + 0.8 : x1 - 0.8, sz < 0 ? z0 + 0.8 : z1 - 0.8, 1.7, "cone", c); i++;
    }
  };
  P.topiary = function (x, z, h, kind, col) { const c = col || 0x3f5e30, G = this.g; if (kind === "ball") G.lathe("hedge", c, x, z, [[0.02, 0], [h * 0.36, h * 0.14], [h * 0.5, h * 0.48], [h * 0.38, h * 0.84], [0.02, h]], 12); else if (kind === "column") G.lathe("hedge", c, x, z, [[h * 0.1, 0], [h * 0.13, h * 0.3], [h * 0.09, h * 0.75], [0.02, h]], 9, { keep: true }); else G.lathe("hedge", c, x, z, [[h * 0.3, 0.02], [h * 0.31, h * 0.12], [h * 0.02, h]], 10); };
  P.pot = function (x, z, h, col, plant, o) {
    const G = this.g, r = h * 0.55; if (this.far) return;
    if (o && o.square) G.box("paint", col, x - r, x + r, 0, h, z - r, z + r); else G.lathe("paint", col, x, z, [[r * 0.62, 0.02], [r * 0.7, h * 0.12], [r * 0.95, h * 0.78], [r * 1.08, h * 0.86], [r * 1.08, h], [r * 0.9, h], [r * 0.88, h * 0.88]], 12);
    this.at("hedge", 0x4a3a2c, x, h - 0.06, z, r * 1.5, 0.08, r * 1.5, { skip: "b" });
    if (plant === "cone") G.lathe("hedge", 0x3f5e30, x, z, [[r * 0.9, h - 0.05], [r * 0.95, h + 0.2], [0.02, h + r * 4.2]], 10); else if (plant !== "none") G.lathe("hedge", 0x41602f, x, z, [[0.05, h - 0.05], [r * 0.95, h + r * 0.5], [r * 1.05, h + r], [r * 0.8, h + r * 1.6], [0.02, h + r * 1.95]], 10);
    this.solid(x - r, x + r, z - r, z + r, 0, h + (plant === "none" ? 0 : r));
  };
  P.helipad = function (x, z, r, o) {
    o = o || {}; const G = this.g, c = o.col || 0x9b9c99, w = 0xe9e6dc;
    G.lathe("cast", c, x, z, [[r + 0.25, 0], [r, 0.12]], 28, { keep: true }); G.disc("cast", c, x, z, r, 0.12, 28);
    for (const [a, b] of [[0.98, 0.42], [0.76, 0.76], [0.42, 0.98]]) this.plat(x - r * a, x + r * a, z - r * b, z + r * b, 0.12);
    if (this.far) return;
    G.disc("paint", w, x, z, r * 0.8, 0.128, 28, r * 0.74); for (const s of [-1, 1]) G.box("paint", w, x + s * r * 0.24 - 0.2, x + s * r * 0.24 + 0.2, 0.1, 0.13, z - r * 0.42, z + r * 0.42); G.box("paint", w, x - r * 0.24 + 0.2, x + r * 0.24 - 0.2, 0.1, 0.13, z - 0.2, z + 0.2);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; this.lamp(x + Math.cos(a) * (r - 0.25), 0.2, z + Math.sin(a) * (r - 0.25), 0.16, 0.14, { dark: i % 4 !== 0 }); }
  };
  // a jetty out over the water the way f looks, from (x, z)
  P.jetty = function (x, z, f, L, w, y, o) {
    o = o || {}; const G = this.g, n = NORM[f], X = n[0] !== 0, ex = x + n[0] * L, ez = z + n[1] * L, col = o.col || 0x8d7350;
    const x0 = X ? Math.min(x, ex) : x - w / 2, x1 = X ? Math.max(x, ex) : x + w / 2, z0 = X ? z - w / 2 : Math.min(z, ez), z1 = X ? z + w / 2 : Math.max(z, ez);
    G.box("planks", col, x0, x1, y - 0.12, y, z0, z1, X ? { skip: "", turn: 1 } : { skip: "" }); this.plat(x0, x1, z0, z1, y);
    if (this.far) return;
    for (let i = 0; i <= L / 3.2; i++) for (const s of [-1, 1]) { const u = i * 3.2, px = X ? x + n[0] * u : x + s * w / 2, pz = X ? z + s * w / 2 : z + n[1] * u, lit = i % 3 === 1 && s > 0, t = y + (i % 2 || lit ? 0.75 : 0.1); G.lathe("paint", 0x5b4a36, px, pz, [[0.16, -3.4], [0.14, t], [0.02, t + 0.03]], 8); if (lit) this.lamp(px, y + 0.95, pz, 0.18, 0.22, { cap: 0x23272a }); }
  };

  /* ==================== WHAT ONE SITS ON OUT OF DOORS ==================== */
  P.seat = function (x, y, z, nx, nz, kind, cushion) { if (!this.far) this.seats.push([x, y, z, nx, nz, kind, cushion]); };
  // boxes thought of along the way a thing looks (p) and across it (l)
  P.oriented = function (x, z, nx, nz) { const X = nx !== 0, s = X ? nx : nz, G = this.g; return (key, c, p0, p1, l0, l1, y0, y1) => (X ? G.box(key, c, x + Math.min(p0 * s, p1 * s), x + Math.max(p0 * s, p1 * s), y0, y1, z + l0, z + l1, { skip: "" }) : G.box(key, c, x + l0, x + l1, y0, y1, z + Math.min(p0 * s, p1 * s), z + Math.max(p0 * s, p1 * s), { skip: "" })); };
  P.lounger = function (x, z, nx, nz, y, col) {
    if (this.far) return; y = y || 0.1; const B = this.oriented(x, z, nx, nz), w = 0.34, G = this.g, p = (a, yy) => [x + nx * a, yy, z + nz * a], c = col != null ? col : 0xeee8da, X = nx !== 0;
    B("paint", 0x8a6844, -0.97, 0.97, -w, w, y + 0.2, y + 0.26); for (const a of [-0.87, 0.77]) B("paint", 0x7a5a38, a, a + 0.08, -w + 0.02, w - 0.02, y, y + 0.2); B("paint", c, -0.45, 0.97, -w + 0.03, w - 0.03, y + 0.26, y + 0.36);
    G.bar("paint", c, p(-0.42, y + 0.34), p(-1.0, y + 0.84), 0.6, 0.1); G.bar("paint", 0x8a6844, p(-0.42, y + 0.25), p(-1.02, y + 0.77), 0.66, 0.04);
    this.solid(x - (X ? 0.97 : w), x + (X ? 0.97 : w), z - (X ? w : 0.97), z + (X ? w : 0.97), y, y + 0.36); this.seat(x, y, z, nx, nz, "deck", 0.36);
  };
  P.parasol = function (x, z, r, col, y) { if (this.far) return; const G = this.g; y = y || 0.1; G.lathe("paint", 0x7a5a38, x, z, [[0.3, y], [0.3, y + 0.08], [0.035, y + 0.09], [0.03, y + 2.7]], 8); G.lathe("paint", col, x, z, [[r, y + 2.12], [r, y + 2.24], [r * 0.5, y + 2.52], [0.03, y + 2.74]], 8); G.lathe("paint", shade(col, 0.7), x, z, [[0.03, y + 2.62], [r * 0.98, y + 2.13]], 8); this.solid(x - 0.1, x + 0.1, z - 0.1, z + 0.1, y, y + 2); };
  P.sofa = function (x, z, nx, nz, len, col, y, frame) {
    if (this.far) return; y = y || 0.1; const B = this.oriented(x, z, nx, nz), X = nx !== 0, d = 0.43, f = frame != null ? frame : 0x7a5a38, c = col != null ? col : 0xe8e2d4, H = len / 2, n = Math.max(1, Math.round(len / 0.8)), w = (len - 0.24) / n;
    B("paint", f, -d, d, -H + 0.1, H - 0.1, y + 0.12, y + 0.24); for (const e of [-1, 1]) B("paint", f, -d, d, e < 0 ? -H : H - 0.1, e < 0 ? -H + 0.1 : H, y, y + 0.58); B("paint", f, -d, -d + 0.08, -H + 0.1, H - 0.1, y + 0.24, y + 0.72);
    for (let i = 0; i < n; i++) { const a = -H + 0.12 + i * w, m = a + w / 2; B("paint", c, -d + 0.1, d - 0.02, a + 0.01, a + w - 0.01, y + 0.24, y + 0.42); B("paint", shade(c, 0.95), -d + 0.09, -d + 0.25, a + 0.02, a + w - 0.02, y + 0.42, y + 0.8); this.seat(X ? x : x + m, y, X ? z + m : z, nx, nz, "bench", 0.42); }
    this.solid(x - (X ? d : H), x + (X ? d : H), z - (X ? H : d), z + (X ? H : d), y, y + 0.42);
  };
  P.table = function (x, z, w, d, h, y, key, col, leg) { if (this.far) return; y = y || 0.1; this.at(key || "boards", col, x, y + h - 0.03, z, w, 0.06, d, { skip: "" }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.at("paint", leg != null ? leg : shade(col, 0.75), x + sx * (w / 2 - 0.08), y + (h - 0.06) / 2, z + sz * (d / 2 - 0.08), 0.07, h - 0.06, 0.07); this.solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h); };
  P.chair = function (x, z, nx, nz, y, col, seat) {
    if (this.far) return; y = y || 0.1; const B = this.oriented(x, z, nx, nz);
    for (const s of [-1, 1]) for (const e of [-1, 1]) B("paint", col, e * 0.2 - 0.022, e * 0.2 + 0.022, s * 0.21 - 0.022, s * 0.21 + 0.022, y, y + (e < 0 ? 0.9 : 0.43));
    B("paint", seat != null ? seat : shade(col, 1.1), -0.25, 0.25, -0.25, 0.25, y + 0.43, y + 0.49); B("paint", col, -0.23, -0.19, -0.188, 0.188, y + 0.62, y + 0.9); this.seat(x, y, z, nx, nz, "chair", 0.48);
  };
  // a table laid out of doors: n chairs a side along x (or z)
  P.dining = function (x, z, n, axis, y, col, chair) { const X = axis !== "z", L = n * 0.72 + 0.3; X ? this.table(x, z, L, 1, 0.75, y, "boards", col) : this.table(x, z, 1, L, 0.75, y, "boards", col); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const u = (i - (n - 1) / 2) * 0.72; X ? this.chair(x + u, z + s * 0.72, 0, -s, y, chair) : this.chair(x + s * 0.72, z + u, -s, 0, y, chair); } };
  P.firepit = function (x, z, r, col, key) { if (this.far) return; const G = this.g; G.lathe(key || "rubble", col, x, z, [[r + 0.25, 0], [r + 0.25, 0.42], [r, 0.42], [r, 0.2]], 16); G.disc("paint", 0x2a2522, x, z, r, 0.22, 16); for (let i = 0; i < 4; i++) G.bar("paint", 0x5b4330, [x - Math.cos(i) * r * 0.6, 0.26, z - Math.sin(i) * r * 0.6], [x + Math.cos(i) * r * 0.2, 0.44, z + Math.sin(i) * r * 0.2], 0.1, 0.1); this.solid(x - r, x + r, z - r, z + r, 0, 0.42); };
  P.bbq = function (x, z, nx, nz, w, key, col, y) { if (this.far) return; y = y || 0.1; const B = this.oriented(x, z, nx, nz), X = nx !== 0, H = w / 2; B(key, col, -0.37, 0.37, -H, H, y, y + 0.84); B("paint", 0x3a3d40, -0.41, 0.41, -H - 0.04, H + 0.04, y + 0.84, y + 0.9); B("paint", 0xb9bec2, -0.28, 0.28, -0.45, 0.45, y + 0.9, y + 1.15); B("paint", 0x25282a, 0.28, 0.32, -0.35, 0.35, y + 1, y + 1.04); this.solid(x - (X ? 0.4 : H), x + (X ? 0.4 : H), z - (X ? H : 0.4), z + (X ? H : 0.4), y, y + 0.9); };
  P.lampPost = function (x, z, h, col, o) { if (this.far) return; col = col != null ? col : 0x23272a; if (o && o.bollard) { this.at("paint", col, x, h / 2, z, 0.16, h, 0.16); this.lamp(x, h + 0.06, z, 0.18, 0.12, { cap: col }); } else { this.g.lathe("paint", col, x, z, [[0.17, 0], [0.17, 0.2], [0.07, 0.4], [0.045, h - 0.3], [0.1, h - 0.24]], 8); this.lamp(x, h, z, 0.26, 0.4, { cap: col }); } this.solid(x - 0.09, x + 0.09, z - 0.09, z + 0.09, 0, h); };
  P.tree = function (kind, x, z, h) { this.trees.push([kind, x, z, h]); };
  P.avenue = function (kind, x, z0, z1, step, off, h) { for (let z = z0; z <= z1 + 0.01; z += step) for (const s of [-1, 1]) this.tree(kind, x + s * off, z, h); };
  // a bed of planting: clumps over a rectangle
  // the doors in the outer walls on the ground: [x, z, nx, nz, half width]
  P.doorways = function () {
    const out = []; for (const id in this.blocks) { const B = this.blocks[id], put = (f, a, w) => { const p = B.pt(f, a, 0, 0); out.push([p[0], p[2], NORM[f][0], NORM[f][1], w / 2]); }; put(B.o.door || "F", 0, 1.6); for (const q of B.ways) if (q.k === 0 && q.leaf) put(q.f, q.a, q.w); }
    return out;
  };
  P.bed = function (x0, x1, z0, z1, cols, o) {
    if (x1 - x0 < 0.5 || z1 - z0 < 0.5) return;
    // (a bed before a door is two beds and the path between them)
    for (const [dx, dz, nx, nz, w] of this.doorways()) {
      const u = w + 0.25, near = nx ? (nx > 0 ? x0 - dx : dx - x1) : nz > 0 ? z0 - dz : dz - z1; if (near < -0.6 || near > 2.4 || (nx ? dz + u <= z0 || dz - u >= z1 : dx + u <= x0 || dx - u >= x1)) continue;
      if (nx) { this.ground("pave", 0xb7b0a2, x0, x1, Math.max(z0, dz - u), Math.min(z1, dz + u), 0.065); this.bed(x0, x1, z0, dz - u, cols, o); this.bed(x0, x1, dz + u, z1, cols, o); }
      else { this.ground("pave", 0xb7b0a2, Math.max(x0, dx - u), Math.min(x1, dx + u), z0, z1, 0.065); this.bed(x0, dx - u, z0, z1, cols, o); this.bed(dx + u, x1, z0, z1, cols, o); }
      return;
    }
    o = o || {}; const G = this.g; this.ground("lawn", o.soil || 0x5a4632, x0, x1, z0, z1, 0.05);
    if (this.far) { G.box("hedge", cols[0], x0, x1, 0, 0.55, z0, z1); return; }
    const n = Math.round((x1 - x0) * (z1 - z0) * (PHONE ? 0.7 : 1.5) * (o.k || 1));
    for (let i = 0; i < n; i++) { const u = h01(i + x0, z0, 11), v = h01(z0, i + x1, 12), r = (o.r || 0.36) * (0.7 + 0.7 * h01(i, i + x0, 13)), hh = (o.h || 0.55) * (0.6 + 0.8 * h01(i, x0, 14)), c = cols[(h01(i, z1, 15) * cols.length) | 0]; G.lathe("hedge", c, x0 + 0.25 + u * (x1 - x0 - 0.5), z0 + 0.25 + v * (z1 - z0 - 0.5), [[r * 0.7, 0], [r, hh * 0.45], [r * 0.6, hh * 0.88], [0.02, hh]], 6); }
  };

  /* ---- THE OUTBUILDINGS ONE LIVES OR WORKS IN: a hut and what stands in it, thought of from its door (a along the front, b in
     from it). Each gives the hut back; the roof is the design's. ---- */
  function inside(E, o) {
    const f = o.f || "F", n = NORM[f], X = n[1] !== 0, D = X ? o.d : o.w, sg = X ? 1 : 1, fx = X ? o.x : o.x + n[0] * o.w / 2, fz = X ? o.z + n[1] * o.d / 2 : o.z; void sg;
    const P2 = (a, b) => (X ? [fx + a, fz - n[1] * b] : [fx - n[0] * b, fz + a]);
    return { f: f, X: X, L: X ? o.w : o.d, D: D, n: n, p: P2, at: (key, c, a, b, y, la, h, lb) => { if (E.far) return; const q = P2(a, b); E.at(key, c, q[0], y, q[1], X ? la : lb, h, X ? lb : la, { skip: "" }); },
      hard: (a0, a1, b0, b1, y0, y1) => { const u = P2(a0, b0), v = P2(a1, b1); E.solid(u[0], v[0], u[1], v[1], y0, y1); } };
  }
  // the staff cottage: a door and a window each side of it, a bed, a stove and a table; `desk` a gatehouse, with the man's chair at the window
  P.cottage = function (o) {
    const I = inside(this, o), u = I.L / 2, g = o.glass || "sash", y0 = o.sillY || 0.85, y1 = o.headY || 2.15, cut = [[I.f, -0.5, 0.5, -1, 2.15]], side = I.X ? ["L", "R"] : ["F", "B"], e = o.desk ? 0.35 : 0.7;
    if (u > 2.4) cut.push([I.f, -u + e, -0.95, y0, y1, g], [I.f, 0.95, u - e, y0, y1, g]);
    cut.push([OPP[I.f], -0.7, 0.7, y0, y1, g]); for (const s of side) cut.push([s, -0.7, 0.7, y0, y1, g]);
    const H = this.hut(Object.assign({}, o, { cut: o.cut || cut })), w = 0x8a6844, y = 0.1;
    if (o.desk) { I.at("boards", w, u - 1.2, 0.75, y + 0.74, 1.6, 0.05, 0.6); for (const s of [-0.7, 0.7]) I.at("paint", 0x5b4330, u - 1.2 + s, 0.75, y + 0.36, 0.05, 0.72, 0.5); I.at("paint", 0x17191b, u - 1.4, 0.68, y + 0.96, 0.5, 0.32, 0.05); I.hard(u - 2, u - 0.4, 0.45, 1.05, y, y + 0.78); const q = I.p(u - 1.2, 1.45); this.chair(q[0], q[1], I.n[0], I.n[1], y, 0x3a3d40); I.at("paint", 0x55605a, -u + 0.75, I.D - 0.65, y + 0.9, 0.8, 1.8, 0.45); I.hard(-u + 0.35, -u + 1.15, I.D - 0.9, I.D - 0.4, y, y + 1.8); return H; }
    const b = I.D - 1.45, a = -u + 1.3; I.at("paint", 0x6a4c30, a, b, y + 0.2, 1.5, 0.22, 2.05); I.at("paint", 0xeee9dc, a, b, y + 0.42, 1.42, 0.22, 1.95); I.at("paint", o.quilt || 0x4f6d7a, a, b - 0.3, y + 0.545, 1.46, 0.05, 1.35); for (const s of [-0.36, 0.36]) I.at("paint", 0xf6f3ea, a + s, b + 0.72, y + 0.58, 0.56, 0.12, 0.36); I.at("paint", 0x6a4c30, a, I.D - 0.36, y + 0.6, 1.56, 1, 0.07); I.hard(a - 0.75, a + 0.75, b - 1, b + 1, y, y + 0.55);
    const k = u - 0.65; I.at("paint", 0xd9d4c6, k, I.D / 2 + 0.3, y + 0.43, 0.6, 0.86, 2.3); I.at("paint", 0x4a4d50, k, I.D / 2 + 0.3, y + 0.88, 0.64, 0.05, 2.34); I.at("paint", 0x1d1f21, k - 0.31, I.D / 2 + 0.9, y + 0.45, 0.02, 0.5, 0.55); I.hard(k - 0.32, k + 0.32, I.D / 2 - 0.87, I.D / 2 + 1.47, y, y + 0.9);
    const t = I.p(u * 0.28, I.D * 0.58); this.table(t[0], t[1], 0.95, 0.95, 0.75, y, "boards", w); for (const s of [-1, 1]) this.chair(t[0] + (I.X ? s * 0.72 : 0), t[1] + (I.X ? 0 : s * 0.72), I.X ? -s : 0, I.X ? 0 : -s, y, 0x5b4330);
    return H;
  };
  // the pool house: open to the water, a bar at one end, seats at the back; `post`: what holds its front up
  P.poolhouse = function (o) {
    const I = inside(this, o), u = I.L / 2, y = 0.1, H = this.hut(Object.assign({ open: I.f, inner: 0xeee9dd }, o)), c = o.cloth || 0xe9e4d8, w = o.wood || 0x9a7046;
    const n = Math.max(2, Math.round(I.L / 3.4)); for (let i = 0; i <= n; i++) { const a = -u + 0.22 + i * (I.L - 0.44) / n, q = I.p(a, 0.22); this.column(q[0], q[1], 0, H.h, (o.post && o.post.r) || 0.13, (o.post && o.post.col) || 0xeee9dd, o.post || { square: true, trim: false }); }
    const b = -u + 1.6; I.at(o.barKey || "boards", o.bar || w, b, I.D * 0.52, y + 0.52, 0.5, 1.04, I.D * 0.62); I.at("paint", 0x3a3d40, b, I.D * 0.52, y + 1.07, 0.66, 0.06, I.D * 0.62 + 0.16); I.hard(b - 0.3, b + 0.3, I.D * 0.2, I.D * 0.84, y, y + 1.1); for (let i = 0; i < 3; i++) { I.at("paint", 0x2a2d30, b + 0.72, I.D * (0.32 + i * 0.2), y + 0.36, 0.05, 0.72, 0.05); I.at("paint", c, b + 0.72, I.D * (0.32 + i * 0.2), y + 0.74, 0.36, 0.07, 0.36); const q = I.p(b + 0.72, I.D * (0.32 + i * 0.2)); this.seat(q[0], y, q[1], I.X ? -1 : 0, I.X ? 0 : -1, "stool", 0.78); }
    for (const yy of [1.35, 1.75]) { I.at("boards", w, -u + 0.45, I.D * 0.52, y + yy, 0.22, 0.04, I.D * 0.5); for (let i = 0; i < 7; i++) I.at("paint", [0x3a5a2e, 0x9a6a22, 0xb9c4c0, 0x6b3a16][i % 4], -u + 0.45, I.D * (0.31 + i * 0.07), y + yy + 0.14, 0.08, 0.24, 0.08); }
    const m = Math.max(1, Math.floor((I.L - 4) / 3.2)); for (let i = 0; i < m; i++) { const a = -u + 3.6 + (i + 0.5) * (I.L - 4) / m, q = I.p(a, I.D - 0.85), t = I.p(a, I.D - 2.1); this.sofa(q[0], q[1], I.n[0], I.n[1], 2.4, c, y, w); if (I.D > 3.4) this.table(t[0], t[1], I.X ? 1.1 : 0.6, I.X ? 0.6 : 1.1, 0.42, y, "boards", w); }
    return H;
  };
  // the stables: n loose boxes, a half door to each, straw, a rack of hay
  P.stables = function (o) {
    const n = o.n || 5, bay = o.bay || 3.5, L = n * bay + 0.6, f = o.f || "F", X = f === "F" || f === "B", D = o.d || 4.6, q0 = Object.assign({}, o, { w: X ? L : D, d: X ? D : L }), I = inside(this, q0), cut = [];
    for (let i = 0; i < n; i++) { const a = -L / 2 + 0.3 + (i + 0.5) * bay; cut.push([f, a - 0.65, a + 0.65, -1, 2.35]); }
    const H = this.hut(Object.assign({ h: 3, floorKey: "gravel", floor: 0xc2a765, ceil: false, lampIn: false }, q0, { cut: cut })), c = o.doorCol || 0x4a3a2c;
    for (let i = 0; i < n; i++) {
      const a = cut[i][1] + 0.65; I.at("boards", c, a, -0.04, 0.68, 1.28, 1.2, 0.06); I.at("paint", shade(c, 1.35), a, -0.08, 1.2, 1.28, 0.09, 0.03); I.at("paint", shade(c, 1.35), a, -0.08, 0.16, 1.28, 0.09, 0.03); I.hard(a - 0.65, a + 0.65, -0.08, 0.02, 0, 1.28);
      I.at("boards", c, a + 1.02, -0.05, 1.78, 0.66, 1.1, 0.05);
      if (i) { I.at("boards", 0x8a6a48, a - bay / 2, D / 2, 1.1, 0.08, 2, D - 0.7); I.hard(a - bay / 2 - 0.05, a - bay / 2 + 0.05, 0.3, D - 0.3, 0, 2.1); }
      I.at("hedge", 0xc8a94e, a, D - 0.55, 1.35, 1, 0.5, 0.34); I.at("paint", 0x3a3d40, a, D - 0.36, 1.35, 1.1, 0.06, 0.06); I.at("paint", 0x55605a, a + 0.95, D - 0.6, 0.55, 0.5, 0.3, 0.42);
    }
    return H;
  };
  // a low wall one sits on, a boulder, a cord of wood
  P.boulder = function (x, z, r, col, key) { const G = this.g, k = (i) => 0.8 + 0.4 * h01(x + i, z, 77); G.lathe(key || "ashlar", col, x, z, [[r * k(1), -0.1], [r * 1.05 * k(2), r * 0.3], [r * 0.72 * k(3), r * 0.72], [0.02, r * 0.9]], 7); if (r > 0.5) this.solid(x - r * 0.7, x + r * 0.7, z - r * 0.7, z + r * 0.7, 0, r * 0.75); };
  P.woodpile = function (x, z, nx, w, y) { if (this.far) return; for (let j = 0; j < 7; j++) for (let i = 0; i < w / 0.18; i++) { const c = [0xb08a5c, 0x9a7448, 0xc09a68][(i * 3 + j) % 3], u = -w / 2 + i * 0.18 + (j % 2) * 0.09; nx ? this.at("paint", c, x, (y || 0) + 0.09 + j * 0.16, z + u, 0.5, 0.15, 0.16, { skip: "" }) : this.at("paint", c, x + u, (y || 0) + 0.09 + j * 0.16, z, 0.16, 0.15, 0.5, { skip: "" }); } this.solid(x - (nx ? 0.25 : w / 2), x + (nx ? 0.25 : w / 2), z - (nx ? w / 2 : 0.25), z + (nx ? w / 2 : 0.25), 0, 1.2); };

  /* ==================== TREES ====================
     kind: [crown shape, tint, height]. A palm and a cypress have a far form of their own in the estate's far mesh; the rest are
     the far trees of world/far_stand.js. In Frontier its own flora stands (frontier/trees.js), near and far. */
  const WOOD = { oak: ["broad", 0x6f8c4c, 11], lime: ["broad", 0x7f9c58, 10], plane: ["broad", 0x7a9656, 12], maple: ["broad", 0xb5482c, 5], cherry: ["broad", 0xe7a9b8, 5], olive: ["broad", 0x9aa588, 4.5], apple: ["broad", 0x7d9a56, 4.5], birch: ["broad", 0x8aa25a, 9],
    fir: ["fir", 0x6d8f5c, 13], pine: ["fir", 0x7d9a5e, 12], cedar: ["fir", 0x6f8f6c, 14], palm: ["palm", 0x2a5214, 9], cypress: ["cypress", 0x3a5233, 8] };
  const FRONT = { oak: "oak", lime: "lime", plane: "lime", olive: "apple", apple: "apple", fir: "fir", pine: "fir", cedar: "fir", firSnow: "firSnow", palm: "palm", cypress: "cypress", juniper: "juniper", sage: "sage", oakGold: "oakGold" };
  let KIT = null;
  function woodKit() {
    if (KIT) return KIT;
    const V = C.vegetationKit; if (!V || !C.treeCrownGeo || !C.treeTrunkGeo) return null;
    const ramp = (g, low) => { if (g.attributes.color) return g; g.computeBoundingBox(); const p = g.attributes.position, y0 = g.boundingBox.min.y, h = g.boundingBox.max.y - y0 || 1, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = low + (1 - low) * Math.sqrt((p.getY(i) - y0) / h); g.setAttribute("color", new T.BufferAttribute(c, 3)); return g; };
    // a crown one metre high and one metre from its middle, its foot at 0
    const crown = (o) => { const g = ramp(C.treeCrownGeo(o).clone(), 0.6); g.computeBoundingBox(); const b = g.boundingBox, r = Math.max(b.max.x, -b.min.x, b.max.z, -b.min.z); g.translate(0, -b.min.y, 0); g.scale(1 / r, 1 / (b.max.y - b.min.y), 1 / r); g.computeBoundingSphere(); g._shared = true; return g; };
    const n = PHONE ? 11 : 16, stem = ramp(C.treeTrunkGeo({ rTop: 0.1, rBase: 0.24, h: 1, seg: 8, roots: 4, spread: 2.1, flare: 1.4, site: "island", uvRepeat: 1.4 }).clone(), 0.6); stem._shared = true;
    const pm = new T.MeshLambertMaterial({ color: 0x2a5214, vertexColors: true, side: T.DoubleSide }); pm.name = "beach-palm-frond"; pm._shared = true;
    return (KIT = { stem: stem, broad: [0, 1].map((v) => crown({ tiers: 2, r: [2.6, 2.3][v], h: [4, 4.4][v], cards: n + 2, site: "mansion", leaf: true, seed: 5 + v * 9 })), fir: [crown({ tiers: 4, r: 1.5, h: 5, seg: 7, site: "street", leaf: true, cards: n })], bark: V.material("wood"), leaf: V.material("foliage"), depth: V.depthMaterial ? V.depthMaterial("foliage") : null, palm: pm });
  }
  // where a crown begins and ends, and how wide it is, for a tree of height h
  const crownOf = (shape, h) => (shape === "fir" ? { y0: h * 0.1, y1: h, r: h * 0.24 } : { y0: Math.min(2.6, h * 0.26), y1: h, r: h * 0.4 });
  function plantNear(E, g) {
    const by = { stem: [], broad0: [], broad1: [], fir0: [], palm: [] }, K = woodKit(); if (!K) return;
    E.trees.forEach(([kind, x, z, h, tint], i) => {
      const W = WOOD[kind]; if (!W || W[0] === "cypress") return; h = (h || W[2]) * (0.82 + 0.36 * h01(x, z, 61)); const t = { x: x, z: z, h: h, ry: h01(x, z, 62) * 6.28, hex: tint || W[1], shape: W[0] };
      if (W[0] === "palm") by.palm.push(t); else { by.stem.push(t); by[W[0] + (W[0] === "fir" ? 0 : i & 1)].push(t); }
    });
    const q = new T.Object3D(), col = new T.Color(), lay = (geo, mat, L, put, cast) => { if (!L.length) return; const m = new T.InstancedMesh(geo, mat, L.length); L.forEach((t, i) => { put(q, t); q.updateMatrix(); m.setMatrixAt(i, q.matrix); if (mat === K.leaf) m.setColorAt(i, col.setHex(t.hex)); }); m.name = "mansion-trees"; m.castShadow = cast && !PHONE; m.receiveShadow = true; m.computeBoundingSphere(); if (mat === K.leaf && K.depth) m.customDepthMaterial = K.depth; g.add(m); };
    lay(K.stem, K.bark, by.stem, (d, t) => { d.position.set(t.x, -0.05, t.z); d.rotation.set(0, t.ry, 0); const s = t.h / (t.shape === "fir" ? 7.5 : 6); d.scale.set(s, t.h * (t.shape === "fir" ? 0.9 : 0.62), s); }, true);
    for (const k of ["broad0", "broad1", "fir0"]) lay(K[k.slice(0, -1)][+k.slice(-1)], K.leaf, by[k], (d, t) => { const c = crownOf(t.shape, t.h); d.position.set(t.x, c.y0, t.z); d.rotation.set(0, t.ry, 0); d.scale.set(c.r, c.y1 - c.y0, c.r); }, true);
    if (by.palm.length && C.vegetationKit.palmTrunk) {
      const tg = C.vegetationKit.palmTrunk(0), cg = C.vegetationKit.palmCrown(0), tp = (tg.userData.top) || { x: 0, y: 1 };
      lay(tg, K.bark, by.palm, (d, t) => { d.position.set(t.x, -0.3, t.z); d.rotation.set(0, t.ry, 0); d.scale.set(1, t.h + 0.3, 1); }, true);
      lay(cg, K.palm, by.palm, (d, t) => { const sy = t.h + 0.3, bx = tp.x; d.position.set(t.x + bx * Math.cos(t.ry), -0.3 + sy * tp.y - 0.05, t.z - bx * Math.sin(t.ry)); d.rotation.set(0, t.ry * 1.7, 0); d.scale.set(1, 1, 1); }, true);
    }
  }
  // the ones drawn in the estate's own meshes, near and far
  function plantOwn(E) {
    const G = E.g;
    for (const [kind, x, z, h0, tint] of E.trees) {
      const W = WOOD[kind]; if (!W) continue; const h = (h0 || W[2]) * (0.82 + 0.36 * h01(x, z, 61)), c = tint || W[1];
      if (W[0] === "cypress") { const r = h * 0.095, w = (k) => 0.88 + 0.24 * h01(x + k, z, 63); G.lathe("paint", 0x5b4a38, x, z, [[0.12, 0], [0.1, 0.6]], 6); G.lathe("hedge", c, x, z, [[r * 0.5, 0.35], [r * w(1), h * 0.16], [r * 1.05 * w(2), h * 0.36], [r * 0.84 * w(3), h * 0.6], [r * 0.5 * w(4), h * 0.82], [0.02, h]], 9, { keep: true }); }
      else if (W[0] === "palm" && E.far) { G.box("paint", 0x6d5d4a, x - 0.22, x + 0.22, 0, h, z - 0.22, z + 0.22); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + h, u = Math.cos(a), v = Math.sin(a), p = (r, y, s) => [x + u * r - v * s, h + y, z + v * r + u * s]; for (const s of [-1, 1]) { G.face("paint", 0x35571f, p(0, 0.1, 0), p(1.7, 0.75, s * 0.5), p(3.6, -0.9, 0), null, 0, s, 0); } } }
      if (!E.far) E.solid(x - 0.24, x + 0.24, z - 0.24, z + 0.24, 0, 3);
    }
  }

  /* ==================== STANDING IT UP ==================== */
  function* finish(E) {
    const rec = E.rec, root = rec.A.root, g = E.group = new T.Group(), LAID = { lawn: 1, turf: 1, kerb: 1, snow: 1, court: 1, gravel: 1, setts: 1, pave: 1 };
    g.name = "mansion-" + rec.id; g.userData.dynamic = true; g.position.set(E.X, 0, E.Z); g.rotation.y = E.ry; plantOwn(E); E.kerbs();
    // the foot of a wall the design gave none
    for (const id in E.blocks) { const B = E.blocks[id]; if (B.base) continue; const [, k, c] = B.stuff("F")[0], stone = /brick|ashlar|rubble|concrete|earth/.test(k); B.belt(stone ? k : "paint", stone ? shade(c, 0.78) : 0x8f8a80, 0, 0.3, CLAD + 0.05); }
    if (C.facadeOpenings && E.sheets && !E.far) C.facadeOpenings.lay(E.sheets.map(([B, a, b]) => ({ P: B.p, a: a, b: b }))); E.sheets = null; yield;
    yield* E.g.apart(E.shells); E.shells = null;
    for (const key in E.g.b) { const m = new T.Mesh(E.g.geo(key), matOf(key)); m.name = "mansion-" + key; m.castShadow = !LAID[key] && key !== "glass" && key !== "lamp" && key !== "wire"; m.receiveShadow = key !== "lamp"; if (key === "glass") m.renderOrder = 2; if (LAID[key]) m.userData.terrain = true; E.g.b[key] = null; g.add(m); yield; }
    E.g = null;
    if (!C.FRONTIER) plantNear(E, g);
    root.add(g); g.updateMatrixWorld(true); yield;
    if (C.cityPools) for (const [x, y, z, w, d, deep, round, kind] of E.pools) C.cityPools.add(g, kind, x, y, z, w, d, deep, round);
    if (C.propRegisterSeat) for (const [x, y, z, nx, nz, kind, cushion] of E.seats) { const p = E.w(x, z); C.propRegisterSeat(p[0], y, p[1], E.yaw(nx, nz), kind, rec.lot, { cushion: cushion }); }
    // the leaves of the gates, in the scene by themselves: they move
    E.leaves = [];
    for (const q of E.gates) for (const s of [-1, 1]) {
      const L = q.w / 2 - 0.03, o = new T.Group(), m = new T.Mesh(gateLeaf(L, q.h, q.style, q.col), matOf("paint")); m.castShadow = !PHONE; m.receiveShadow = true;
      o.position.set(q.x + s * (q.w / 2 - 0.01), 0, q.z); o.rotation.y = s > 0 ? Math.PI : 0; o.userData.dynamic = true; m.userData.dynamic = true; o.add(m); g.add(o);
      E.leaves.push({ o: o, y0: o.rotation.y, s: s, solid: E.K.solid(Math.min(q.x + s * q.w / 2, q.x), Math.max(q.x + s * q.w / 2, q.x), q.z - 0.06, q.z + 0.06, 0, q.h, { door: true }), p: E.w(q.x, q.z), a: 0, shut: true });
    }
    g.updateMatrixWorld(true);
    const HL = C.houseLot, S = E.stands.map((q) => { const p = E.w(q.in[0], q.in[1]), n = E.dir(-NORM[q.f][0], -NORM[q.f][1]); return { x: p[0], z: p[1], heading: Math.atan2(n[0], n[1]) }; });
    if (HL && HL.addMover) E.doors.forEach((q, i) => {
      const p = E.w(q.x, q.z), n = E.dir(NORM[q.f][0], NORM[q.f][1]), X = q.f === "F" || q.f === "B", c = new T.Color(q.col), u = q.w / 2;
      HL.addMover({ mesh: g, garageMesh: null, garageCols: [], down: false, lot: rec.lot, cx: p[0], cz: p[1], y0: 0, tier: "rich", nx: n[0], nz: n[1], gate: null, open: 0, want: 0, forced: false, on: false, stand: i ? null : S[0], car: null, carDone: i > 0, gx: p[0], gz: p[1],
        doors: [{ x: p[0], y: q.y, z: p[1], w: q.w, h: q.h, col: [c.r, c.g, c.b], solid: E.K.solid(q.x - (X ? u : 0.06), q.x + (X ? u : 0.06), q.z - (X ? 0.06 : u), q.z + (X ? 0.06 : u), 0, q.y + q.h, { door: true }), inst: -1 }] });
    });
    const H = rec.A._townLampHeads || (rec.A._townLampHeads = []);
    if (!rec.lit) { rec.lit = true; for (const [x, y, z] of E.lights) { const p = E.w(x, z); H.push({ im: null, i: 0, x: p[0], z: p[1], y: y, h: Math.max(4.2, y), ang: 0, mansion: rec.id }); } }
    if (C.losWalls) C.losWalls(g, E.K.cols); if (C.markCollidersDirty) C.markCollidersDirty();
    return S;
  }
  // the gates let in whoever comes up to them, and shut behind him; those of a house that belongs to a crew open for the crew
  // (city/gangmansion.js opens; false: whoever wants in goes over the wall)
  C.onUpdate(41.95, (dt) => {
    const p = C.player && C.player.pos; if (!p || !M.built.size) return;
    M.built.forEach((E) => {
      if (!!E.rec.lot.demolished !== !!E.down) M.fall(E, !E.down);
      if (E.down || Math.abs(p.x - E.X) > 160 || Math.abs(p.z - E.Z) > 160 || !E.group.parent) return;
      for (const L of E.leaves) {
        const o = E.rec.lot._gang && C.gangMansion ? C.gangMansion.opens(E.rec, L.p[0], L.p[1]) : null, want = o != null ? +o : (p.x - L.p[0]) ** 2 + (p.z - L.p[1]) ** 2 < 121 && Math.abs(p.y) < 3 ? 1 : 0;
        if (L.a === want) continue;
        const st = Math.min(dt, 0.1) / 1.4; L.a = Math.abs(want - L.a) <= st ? want : L.a + Math.sign(want - L.a) * st;
        L.o.rotation.y = L.y0 + L.s * 1.5 * L.a * L.a * (3 - 2 * L.a); L.o.updateMatrixWorld(true);
        const shut = L.a < 0.25; if (shut !== L.shut) { L.shut = shut; if (shut) C.colliderAdd ? C.colliderAdd(L.solid) : C.colliders.push(L.solid); else if (C.colliderRemove) C.colliderRemove(L.solid); }
      }
    });
  });

  /* ==================== THE LIST OF THEM ====================
     A design: { id, name, address, price, beds, baths, sqft, blurb, x, z, q (quarter turns), land: [x0, x1, z0, z1], gate: [x, z, w], main: { ... of its
     main block }, build: function* (E) }. `x, z` is the middle of the main block in the world; everything else is in its frame. */
  const drain = (it) => { let r; while (!(r = it.next()).done); return r.value; };
  function* farSteps(rec) {
    if (rec.farGeo) return rec.farGeo;
    const E = new Estate(rec, true); yield* rec.D.build(E); plantOwn(E); const o = {};
    for (const k in E.g.b) { o[k] = E.g.geo(k); o[k]._shared = true; } E.g = null; rec.farTrees = E.trees; rec.farE = E; yield; return (rec.farGeo = o);      // (the lists it was written in are as big again as what stands)
  }
  // a window from afar: by day the grey of a room behind glass, as the house itself shows it; by night lit (k)
  const paneTone = (m, k) => m.color.setRGB(0.1 + k, 0.1 + 0.68 * k, 0.106 + 0.34 * k).multiplyScalar(LOUD);
  // (it stands among the town's far houses and in their air, city/metro_fabric.js: in the street's haze it was a solid white cut-out before them from the sea)
  const farAir = (m) => { if (C.terrainFogScale) C.terrainFogScale(m, 0.10); const F = C.FRONTIER && C.frontier; if (F && F.valleyHaze) F.valleyHaze(m); return m; };
  const FAR_WALL = () => { const m = new T.MeshLambertMaterial({ vertexColors: true, name: "mansion-far" }); m.color.setScalar(LOUD); return farAir(m); }, FAR_LIT = () => { const m = new T.MeshBasicMaterial({ vertexColors: true, name: "mansion-far-panes" }); paneTone(m, 0); return farAir(m); };
  const PANES = []; let litK = -1;
  function* farStand(rec) {
    const o = yield* farSteps(rec), S = C.farStand.open("mansion:" + rec.id), root = rec.A.root, E = rec.farE;
    for (const k in o) { const mat = k === "glow" ? FAR_LIT() : FAR_WALL(); if (k === "glow") { PANES.push(mat); litK = -1; } const m = new T.Mesh(o[k], S.wear(mat, "far")); m.position.set(E.X, 0, E.Z); m.rotation.y = E.ry; m.name = "mansion-far-" + rec.id; m.updateMatrixWorld(true); m.matrixAutoUpdate = false; root.add(S.add(m)); }
    S.real(() => up(rec) || fallen(rec)); yield;
    if (C.FRONTIER) return;
    const L = []; for (const [kind, x, z, h0, tint] of E.trees) { const W = WOOD[kind]; if (!W || W[0] === "palm" || W[0] === "cypress") continue; const h = (h0 || W[2]) * (0.82 + 0.36 * h01(x, z, 61)), c = crownOf(W[0], h), p = E.w(x, z); L.push({ x: p[0], y: 0, z: p[1], h: c.y0, r: c.r, top: c.y1, bole: h / 45, conifer: W[0] === "fir", hex: tint || W[1], ry: h01(x, z, 62) * 6.28 }); }
    if (L.length) { const Q = C.farStand.trees("mansion-trees:" + rec.id, root, L); if (Q) Q.real(() => up(rec)); }
  }
  // is there a ruin to be seen on it (a house whose days are over while its town is away stands again from afar)
  const fallen = (rec) => { const D = C.cityDemolition; return D && D.ruined ? D.ruined(rec.lot) : !!rec.lot.demolished; };
  function up(rec) { const E = M.built.get(rec.id); let o = E && E.group, n = 0; while (o && n++ < 8) { if (o === C.scene) return true; o = o.parent; } return false; }
  C.onUpdate(41.96, () => { const k = Math.round(clamp(C.litAmount || 0, 0, 1) * 20) / 20; if (k === litK) return; litK = k; for (const m of PANES) paneTone(m, k); if (MATS.pane) MATS.pane.emissiveIntensity = 0.5 * k; });

  /* A house is not raised over a road, a lot or a city's own blocks: what is on the ground, or null. (What the worlds keep before
     anything stands is asked by tools/test-mansions.mjs; a metro lays its streets only when the world is built.) */
  M.taken = function (A, R) {
    const x0 = R.minX + 1, x1 = R.maxX - 1, z0 = R.minZ + 1, z1 = R.maxZ - 1, on = (a, b, c, d) => a < x1 && b > x0 && c < z1 && d > z0;
    for (const l of (A.lots || []).concat((A.annex && A.annex.lots) || [])) if (on(l.cx - l.w / 2, l.cx + l.w / 2, l.cz - l.d / 2, l.cz + l.d / 2)) return (l.building && l.building.name) || l.kind || "a lot";
    for (const r of A.roads || []) {
      const h = (r.len || 0) / 2, w = (r.w || 12) / 2, a = r.ax != null ? [r.ax, r.az, r.bx, r.bz] : r.vertical ? [r.x, r.z - h, r.x, r.z + h] : [r.x - h, r.z, r.x + h, r.z];
      if (!on(Math.min(a[0], a[2]) - w, Math.max(a[0], a[2]) + w, Math.min(a[1], a[3]) - w, Math.max(a[1], a[3]) + w)) continue;
      for (let i = 0, n = Math.max(1, Math.ceil(Math.hypot(a[2] - a[0], a[3] - a[1]) / 3)); i <= n; i++) { const x = a[0] + (a[2] - a[0]) * i / n, z = a[1] + (a[3] - a[1]) * i / n; if (on(x - w, x + w, z - w, z + w)) return r.name || "a road"; }
    }
    if (C.metroPointOpen) for (const m of (C.metroCities || []).concat(C.metroCountryside || [])) for (let x = x0; x <= x1; x += 6) for (let z = z0; z <= z1; z += 6) if (!C.metroPointOpen(m, x, z, 0)) return m.name;
    return null;
  };

  // the agency's board and the address post stand by the gate, one either side of the drive (city/plots.js)
  M.posts = (D, E) => { const [x, z, w] = D.gate, at = (x, z) => { const p = E.w(x, z); return { x: p[0], z: p[1], yaw: E.yaw(0, -1) }; }; return { signAt: at(x - w / 2 - 3.6, z - 1.5), postAt: at(x + w / 2 + 1.2, z + 2.4) }; };
  M.place = function* (A, list) {
    M.list.length = 0; M.built.clear(); PANES.length = 0;
    for (const [n, D] of list.entries()) {
      yield;
      const rec = { id: D.id, name: D.name, x: D.x, z: D.z, q: D.q || 0, A: A, D: D }, E0 = new Estate(rec, true), B = D.main, [lx0, lx1, lz0, lz1] = D.land, a = E0.w(lx0, lz0), b = E0.w(lx1, lz1), odd = E0.q % 2;
      const R = { minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) }, f = B.door || "F", nf = NORM[f], out = E0.dir(nf[0], nf[1]);
      const on = M.taken(A, R); if (on) { console.warn("[mansion] " + D.name + " is not raised: its ground is taken by " + on); continue; }
      const dp = E0.w((B.x || 0) + nf[0] * (B.w / 2 - 1.6), (B.z || 0) + nf[1] * (B.d / 2 - 1.6)), mid = E0.w(B.x || 0, B.z || 0), door = { x: dp[0], z: dp[1], nx: -out[0], nz: -out[1] };
      const home = { id: "mansion_" + D.id, name: D.name, price: D.price, tier: 5, listed: true, owned: false, door: door, floorY: 0, beds: D.beds, baths: D.baths, sqft: D.sqft, blurb: D.blurb };
      const bd = { name: D.name, ownFar: true, mansion: D.id, photo: D.photo, x: mid[0], z: mid[1], ox: mid[0], oz: mid[1], w: odd ? B.d : B.w, d: odd ? B.w : B.d, h: B.st * B.fh, storeys: B.st, side: E0.side(f).s, sign: B.wall ? (Array.isArray(B.wall[0]) ? B.wall[0][2] : B.wall[1]) : 0xe0d8c8, door: door, home: home, isHouse: true };
      const own = Object.keys(bd);
      const lot = rec.lot = { cx: (R.minX + R.maxX) / 2, cz: (R.minZ + R.maxZ) / 2, w: R.maxX - R.minX, d: R.maxZ - R.minZ, i: 600 + n, j: 100, kind: "home", district: 0, outskirtsId: home.id, streetAddress: D.address, wealth: 1, building: bd, ...M.posts(D, E0) };
      // what it looks like in the property app: the far form, whole
      bd.view = { x: lot.cx, z: lot.cz, w: Math.min(lot.w, 62), d: Math.min(lot.d, 62), h: B.st * B.fh + 5 };
      { const c = E0.w((B.x || 0) + (D.view ? D.view[0] : 0), (B.z || 0) + (D.view ? D.view[1] : 0)); bd.view.x = c[0]; bd.view.z = c[1]; if (D.view && D.view[2]) bd.view.w = bd.view.d = D.view[2]; }
      Object.defineProperty(bd, "portrait", { enumerable: false, value: () => { const o = drain(farSteps(rec)), g = new T.Group(); for (const k in o) { const m = new T.Mesh(o[k], k === "glow" ? FAR_LIT() : FAR_WALL()); m.position.set(E0.X, 0, E0.Z); m.rotation.y = E0.ry; g.add(m); } return g; } });
      A.lots.push(lot); A.homeLots.push(lot); if (C.FRONTIER && C.frontier && C.frontier.homes) C.frontier.homes.push(lot);
      const stand = function* () {
        // what it is made of, one canvas a step: the first wall of a house drew three of them at once
        const says = String(D.build) + JSON.stringify(D.main || null); for (const k of TEX) if (!MATS[k] && says.includes('"' + k + '"')) { matOf(k); yield; }
        const E = new Estate(rec, false);
        yield* D.build(E);
        const S = yield* finish(E), m = E.blocks.main, b1 = m && m.b; if (!b1) return;
        const keep = {}; for (const k of own) keep[k] = bd[k];
        Object.assign(bd, b1, keep); bd.h = b1.h || keep.h;
        bd.doors = (b1.doors || []).slice(); for (const id in E.blocks) if (id !== "main" && E.blocks[id].b && E.blocks[id].b.doors) bd.doors.push(...E.blocks[id].b.doors);
        if (S.length) bd.garage = { x: S[0].x, z: S[0].z, heading: S[0].heading, stands: S, spots: [], house: true, bays: S.length };
        M.built.set(rec.id, E); yield;
        if (C.cityHouse && C.cityHouse.furnish) C.cityHouse.furnish(bd, lot);
        home.beds = D.beds; if (lot.demolished) M.fall(E, true, true);
      };
      if (C.sliceAt) C.sliceAt(R, () => { drain(stand()); }, { name: "shell mansion " + D.id, gen: stand }); else drain(stand());
      if (C.farStand && C.farStand.wanted()) C.farStand.when(R, farStand(rec));
      M.list.push(rec); growFrontier(rec);
    }
  };
  // Frontier's own trees stand from the beginning, near and far (frontier/trees.js): where the design puts them is asked of a far run
  function growFrontier(rec) {
    const F = C.frontier; if (!C.FRONTIER || !F || !F.grow || !C.farStand) return;
    const go = function* () { yield* farSteps(rec); const by = {}, E = rec.farE; for (const [kind, x, z, h0] of E.trees) { const k = FRONT[kind]; if (!k || kind === "cypress") continue; const p = E.w(x, z), h = (h0 || (WOOD[kind] || [0, 0, 6])[2]) * (0.82 + 0.36 * h01(x, z, 61)); (by[k] || (by[k] = [])).push({ x: p[0], y: 0, z: p[1], h: h }); } for (const k in by) { yield; F.grow(rec.A.root, k, by[k]); } };
    drain(go());
  }
  /* KNOCKED DOWN, AND PUT UP AGAIN. The main block is a lot's building like another: city/demolition.js takes it out and on its day
     gives it back. The rest of the place (wings, facings, garden, garages, the doors indoors) goes and comes by what its lot says,
     asked every frame above. What was in the world's lists is remembered and goes back in them, but for what demolition has already
     put there. `raw`: a main block raised on a lot still in ruins, which nobody has taken out yet.                              */
  M.fall = function (E, down, raw) {
    const cols = new Set(E.K.cols), plats = new Set(E.K.plats), los = new Set(E.group._losWalls), up = !down; E.down = down;
    const show = (g) => { const f = down ? C.batchHideGroup : C.batchShowGroup; if (f) f(g); g.visible = up; };
    show(E.group);
    for (const [lot, b] of E.lots || []) {
      const wing = lot !== E.rec.lot;
      for (const q of b.doors || []) { for (const m of [q.leaf, q.leaf2]) if (m) los.add(m); q.demolished = down; if (down ? q.colIn : !q.colIn) { cols.add(q.col); q.colIn = up; if (up) { q.open = false; q.hold = q.t = q.pivot.rotation.y = 0; if (q.pivot2) q.pivot2.rotation.y = 0; } } }
      for (const d of (b._house && b._house.doors) || []) if (d.col) { cols.add(d.col); d.col._out = down; d.open = d.pendingShut = false; if (C.doorLeaf) C.doorLeaf.set(d, null, false); }
      if (!wing && !raw) continue;
      show(b.group); (down ? C.hideBuildingWorldPools : C.showBuildingWorldPools)(b); if (C.stairs) C.stairs.setOwnerActive(b, up); if (wing) (down ? C.markBuildingDown : C.clearBuildingDown)(lot, b);
      for (const p of b.windows || []) { if (!!p.shattered === down) continue; p.shattered = down; p.cracked = false; if (p.mesh) p.mesh.visible = up; else if (C._paneShow) C._paneShow(p, up); if (p.col) cols.add(p.col); }
      for (const c of b.colliders) cols.add(c); for (const p of b.platforms || []) plats.add(p); for (const m of (b.losMeshes || []).concat(b.group._losWalls || [])) los.add(m);
    }
    if (down) {
      const held = (list, S) => list.filter((q) => S.has(q)); E.gone = { cols: held(C.colliders, cols), plats: held(C.platforms, plats), los: held(C.losBlockers, los) };
      C.colliderRemoveMany(cols); C.platformRemoveMany(plats); C.losRemoveMany(los); return;
    }
    const back = (list, was) => { const S = new Set(list); return was.filter((q) => !S.has(q)); }, G = E.gone; E.gone = null; if (!G) return;
    C.colliderAddMany(back(C.colliders, G.cols)); C.platformAddMany(back(C.platforms, G.plats)); for (const m of back(C.losBlockers, G.los)) C.losAdd(m);
  };
  // one of them by itself, for looking at (tools/lab): near, or its far form
  M.show = function (D, far) {
    const root = new T.Group(); root.userData = {}; const A = { root: root, lots: [], homeLots: [] }, rec = { id: D.id, name: D.name, x: 0, z: 0, q: 0, A: A, D: D, lot: { cx: 0, cz: 0, w: 100, d: 100, i: 1, j: 1, wealth: 1, outskirtsId: "mansion_" + D.id } };
    if (far) { const o = drain(farSteps(rec)); for (const k in o) { const m = new T.Mesh(o[k], k === "glow" ? FAR_LIT() : FAR_WALL()); m.rotation.y = rec.farE.ry; root.add(m); } return root; }
    const E = new Estate(rec, false); drain(D.build(E)); drain(finish(E)); if (C.cityFlushPools) C.cityFlushPools(); root.userData.E = E; return root;
  };
  M.Estate = Estate; M.finish = finish; M.farSteps = farSteps; M.drain = drain;
})(window.CBZ);
