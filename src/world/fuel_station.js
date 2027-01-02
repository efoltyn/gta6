/* ============================================================
   world/fuel_station.js — ONE filling station, built for real.

   Shared by the Natural Disaster island (world/disaster_arena.js) and the
   city annex (city/expansion.js). Both used to carry their own copy of the
   same sketch: a grey pad, four white posts under a white slab with a red
   stripe, orange boxes for pumps, a yellow card on a stick for a price sign
   and a glass box for a shop. This is the one builder both now call.

   What a stranger should recognise in a screenshot:
     - a canopy with a THICK fascia (banded, LED edge strip) whose soffit
       carries a grid of recessed lights, and a warm pool of light on the
       concrete under it after dark (additive decal riding CBZ.nightAmount:
       no real THREE lights, so no shader recompiles on the iPad);
     - two raised pump islands with steel bollards, each carrying a
       two-sided dispenser: dark cabinet, white head, LCD screens, grade
       buttons, pump numbers, nozzles in their boots and hoses that loop;
       a bin and a squeegee bucket at the island ends;
     - a broom-finished concrete forecourt with saw-cut expansion joints and
       oil stains where cars actually stand;
     - a convenience store with an aluminium storefront, a lit interior you
       can see through the glass (gondola shelves of stock, glowing drink
       coolers on the back wall, the counter), an entrance awning with
       downlights, bollards in front of the glass, an ice merchandiser, a
       propane exchange cage, an air/water machine and a dumpster;
     - a price pylon with LED prices (octane numbers and prices only, no
       invented brand);
     - painted parking stalls with wheel stops, curbs along the sides and
       drive-in aprons to the road.

   LOCAL FRAME: x runs along the road frontage (-12..12), z runs from the
   road (-13, the front edge) to the back of the lot (+13). opts.rotY turns
   local -z toward the road; it must be a multiple of 90 degrees so the
   colliders stay axis-aligned.

   Draw calls per station: ~8, shared materials across every station.

   ANY LOT FROM 12 x 14 m UP. opts.frontage / opts.depth (metres, along the
   road and away from it) size the station to its lot: the full 24 x 26 m
   layout above is what a roadside stop and the island get (unchanged); a
   town's 15-23 m shop lot gets the compact one, laid out from the same
   parts: the store across the back of the lot (5 m deep, the same counter,
   coolers, gondolas), the forecourt in front of it under a canopy over one
   or two pump islands, the price sign at the front corner. No propane cage,
   air machine, dumpster or parking stalls when the lot has no room for them.

   CBZ.buildFuelStation(opts) -> { group, footprint, deckY, door, vendor }
     opts.parent    THREE.Object3D to add to (default CBZ.scene)
     opts.x, z, y   world position of the lot centre; y = ground under it
     opts.rotY      0 | PI/2 | PI | -PI/2
     opts.deck      forecourt top above y (island 0.15 = sidewalk height)
     opts.walkRise  store-front walk / store floor above the deck
     opts.apron     length of drive-in aprons to build in front of the lot
                    (0 when the road system cuts its own curb)
     opts.onGlass(mesh, wx, wy, wz, span)  register shatterable glass
     opts.onCut({x0,x1,z0,z1})             a driveway crossing the sidewalk
     opts.onPad({x0,x1,z0,z1}, topY)       a walkable raised surface
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};

  const W2F = 12, D2F = 13;          // the full lot's half-extents (frontage, depth)

  // ---- colour helpers: author in sRGB hex, store LINEAR (vertex colours) --
  const _c = new THREE.Color();
  function lin(hex, k) {
    _c.setHex(hex); _c.convertSRGBToLinear();
    k = k == null ? 1 : k;
    return [_c.r * k, _c.g * k, _c.b * k];
  }
  // the island grades bright: real albedos times ~0.65
  const C = {
    fascia: lin(0xe9ecef, 0.62), soffit: lin(0xdfe3e8, 0.34),
    stripe: lin(0x173a78, 0.8), pin: lin(0xc8202a, 0.8),
    led: [1.0, 0.98, 0.94], ledWarm: [1.0, 0.86, 0.62],
    column: lin(0xd9dde2, 0.55), clad: lin(0x2a2f36, 0.7),
    concrete: lin(0xa9a69f, 0.55), curb: lin(0xb9b6ae, 0.6),
    island: lin(0xbdbab2, 0.6), islandEdge: lin(0xd8a91c, 0.7),
    cabinet: lin(0x2b3036, 0.7), head: lin(0xeef0f2, 0.6), bezel: lin(0x15181c, 0.7),
    steel: lin(0x9aa1a8, 0.55), black: lin(0x0e0f10, 0.7), rubber: lin(0x1a1b1d, 0.7),
    bollard: lin(0xe3b21a, 0.62), band: lin(0x151515, 0.7),
    stucco: lin(0xc9b89c, 0.55), stuccoDk: lin(0x8f8270, 0.55), bulkhead: lin(0x6b4a3a, 0.6),
    alum: lin(0xb4b9be, 0.5), roof: lin(0x77797b, 0.5), hvac: lin(0xa7abae, 0.5),
    binGreen: lin(0x2f4a3a, 0.6), dump: lin(0x2c5a3c, 0.6), red: lin(0xc0282a, 0.7),
    blue: lin(0x2a5aa8, 0.7), iceWhite: lin(0xf2f4f6, 0.6), tank: lin(0xeeeeea, 0.62),
    paintW: [0.78, 0.78, 0.76], paintY: lin(0xf0c419, 0.9), stain: [1, 1, 1],
    // interior (unlit Basic: the store is lit from inside, day and night)
    inFloor: lin(0xd8d6cf, 0.62), inWall: lin(0xe6e2d8, 0.55), inCeil: lin(0xf0f0ea, 0.62),
    gondola: lin(0xd0d3d6, 0.5), counter: lin(0x6d5a48, 0.55), inDark: lin(0x30343a, 0.55),
    panel: [1.0, 1.0, 0.97],
  };

  // ---- atlas (signage + stock + decals), one 1024 canvas, baked once -----
  // rects in canvas pixels [x, y, w, h]
  const R = {
    price: [0, 0, 440, 520], lcd: [448, 0, 192, 128], num: [640, 0, 96, 96],
    buttons: [448, 128, 256, 64], air: [704, 96, 160, 80], ice: [864, 96, 160, 80],
    propane: [448, 192, 320, 80], open: [768, 192, 256, 96],
    cooler: [0, 784, 512, 240],
    stain: [512, 784, 128, 128], white: [648, 792, 48, 48], stain2: [704, 784, 128, 128],
    hours: [840, 784, 184, 96],
  };
  const AT = 1024;
  function uvRect(r, sub) {             // -> [u0, v0, u1, v1] (flipY)
    let x = r[0], y = r[1], w = r[2], h = r[3];
    if (sub) { x += sub[0] * w; y += sub[1] * h; w *= sub[2]; h *= sub[3]; }
    return [x / AT, 1 - (y + h) / AT, (x + w) / AT, 1 - y / AT];
  }

  function lcg(seed) { let s = seed >>> 0 || 1; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }

  /* The atlas is painted a panel at a time (a generator: the island's sliced
     upload paints it across slices, core/texfree.js lazyCanvasTexture);
     bakeAtlas() is the same picture in one go. On phones, painted directly
     at 512x512 (1.4 MB vs 5.6 MB mipmapped) with identical normalized UVs. */
  function* paintAtlasSteps(g, size) {
    const S = size || AT;
    const sc = S / AT;
    g.clearRect(0, 0, S, S);
    const font = function (px, w) { return (w || "bold") + " " + px + "px Helvetica, Arial, sans-serif"; };
    function text(t, x, y, px, col, align, w) {
      g.font = font(px, w); g.fillStyle = col; g.textAlign = align || "center"; g.textBaseline = "middle"; g.fillText(t, x, y);
    }
    g.save();
    if (sc !== 1) g.scale(sc, sc);
    // PRICE PANEL: octane rows, red LED prices, the tenth-cent 9
    (function () {
      const [x, y, w, h] = R.price;
      g.fillStyle = "#1d2126"; g.fillRect(x, y, w, h);
      g.fillStyle = "#0b0c0e"; g.fillRect(x + 10, y + 10, w - 20, h - 20);
      const rows = [["87", "3.49"], ["89", "3.79"], ["93", "4.09"], ["DIESEL", "3.99"]];
      const rh = (h - 40) / 4;
      rows.forEach(function (r, i) {
        const ry = y + 20 + i * rh;
        g.fillStyle = "#e9ecef"; g.fillRect(x + 20, ry + 8, 120, rh - 16);
        text(r[0], x + 80, ry + rh / 2, r[0].length > 3 ? 30 : 54, "#16202c");
        g.fillStyle = "#050505"; g.fillRect(x + 150, ry + 8, w - 170, rh - 16);
        g.save(); g.shadowColor = "#ff3b1f"; g.shadowBlur = 14 * sc;
        text(r[1], x + 150 + (w - 170) * 0.45, ry + rh / 2 + 2, 84, "#ff3a22", "center", "bold");
        text("9", x + w - 40, ry + rh / 2 - 16, 40, "#ff3a22", "center", "bold");
        g.restore();
      });
    })();
    yield 0;
    // PUMP LCD
    (function () {
      const [x, y, w, h] = R.lcd;
      g.fillStyle = "#222"; g.fillRect(x, y, w, h);
      g.fillStyle = "#a9c3a4"; g.fillRect(x + 8, y + 8, w - 16, h - 16);
      text("$", x + 30, y + 38, 28, "#1b2a1b"); text("0.00", x + 120, y + 38, 40, "#1b2a1b", "center", "bold");
      text("GAL", x + 34, y + 90, 20, "#1b2a1b"); text("0.000", x + 124, y + 90, 30, "#1b2a1b", "center", "bold");
    })();
    yield 0;
    // PUMP NUMBERS 1..4 (tiles side by side in one 96 px row: 4 x 96 = 384)
    for (let i = 0; i < 4; i++) {
      const x = R.num[0] + i * 96, y = R.num[1];
      g.fillStyle = "#173a78"; g.fillRect(x + 4, y + 4, 88, 88);
      text(String(i + 1), x + 48, y + 50, 64, "#ffffff");
    }
    yield 0;
    // GRADE BUTTONS
    (function () {
      const [x, y, w, h] = R.buttons;
      g.fillStyle = "#101214"; g.fillRect(x, y, w, h);
      const cols = ["#e9ecef", "#e9ecef", "#e9ecef", "#f2c419"];
      ["87", "89", "93", "DSL"].forEach(function (t, i) {
        const bx = x + 8 + i * 62;
        g.fillStyle = cols[i]; g.fillRect(bx, y + 10, 54, h - 20);
        text(t, bx + 27, y + h / 2, 22, "#111");
      });
    })();
    yield 0;
    function label(r, bg, fg, t, px) {
      const [x, y, w, h] = r;
      g.fillStyle = bg; g.fillRect(x, y, w, h);
      g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, w - 12, h - 12);
      text(t, x + w / 2, y + h / 2 + 2, px, fg);
    }
    label(R.air, "#c0282a", "#ffffff", "AIR", 46);
    label(R.ice, "#f4f6f8", "#1f5fb8", "ICE", 50);
    label(R.propane, "#f4f6f8", "#c0282a", "PROPANE", 50);
    label(R.hours, "#f4f6f8", "#16202c", "24 HOURS", 30);
    // OPEN neon
    (function () {
      const [x, y, w, h] = R.open;
      g.fillStyle = "#050505"; g.fillRect(x, y, w, h);
      g.save(); g.shadowColor = "#ff2020"; g.shadowBlur = 18 * sc; g.strokeStyle = "#ff5040"; g.lineWidth = 5;
      g.strokeRect(x + 14, y + 12, w - 28, h - 24);
      text("OPEN", x + w / 2, y + h / 2 + 2, 52, "#ff6a5a"); g.restore();
    })();
    yield 0;
    // (no GOODS strip: the shelves are built as shelves, and they stand
    // empty. The painted packets on them could never be bought — owner,
    // 2026-10-31: "I hate the gas stations when you put fake products.")
    yield 0;
    // COOLER DOORS: the lit cabinet behind the glass, its wire shelves bare
    // (nothing painted on them is a thing you could buy)
    (function () {
      const [x, y, w, h] = R.cooler;
      g.fillStyle = "#eef2f2"; g.fillRect(x, y, w, h);
      for (let s = 0; s < 5; s++) {
        const sy = y + 12 + s * 45;
        g.fillStyle = "#c9d0d4"; g.fillRect(x, sy + 30, w, 8);              // the shelf's shadow on the back
        g.fillStyle = "#8d9398"; g.fillRect(x, sy + 38, w, 4);              // the wire shelf
        for (let t = x + 6; t < x + w; t += 12) { g.fillStyle = "#a9afb4"; g.fillRect(t, sy + 38, 2, 4); }
      }
      g.fillStyle = "#2a2e32";
      for (let d = 0; d <= 4; d++) g.fillRect(x + d * (w / 4) - (d === 4 ? 8 : 0), y, 8, h);   // door frames
      g.fillRect(x, y, w, 8); g.fillRect(x, y + h - 8, w, 8);
      const gr = g.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,0.18)"); gr.addColorStop(0.56, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(x, y, w, h);
    })();
    g.fillStyle = "#ffffff"; g.fillRect(R.white[0], R.white[1], R.white[2], R.white[3]);
    g.restore();
    yield 0;
    // STAINS (alpha — putImageData uses raw canvas pixels, so scale rect explicitly)
    function* stain(r, seed) {
      const x = Math.round(r[0] * sc), y = Math.round(r[1] * sc);
      const w = Math.max(1, Math.round(r[2] * sc)), h = Math.max(1, Math.round(r[3] * sc));
      const r2 = lcg(seed);
      const id = g.createImageData(w, h), d = id.data;
      const blobs = [];
      for (let i = 0; i < 7; i++) blobs.push([w * (0.3 + r2() * 0.4), h * (0.3 + r2() * 0.4), w * (0.08 + r2() * 0.2)]);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        if (i === 0 && (j & 15) === 15) yield 0;
        let a = 0;
        for (const b of blobs) { const dd = Math.hypot(i - b[0], j - b[1]) / b[2]; a += Math.max(0, 1 - dd * dd); }
        a = Math.min(1, a) * (0.75 + 0.25 * r2());
        const o = (j * w + i) * 4;
        d[o] = 8; d[o + 1] = 7; d[o + 2] = 6; d[o + 3] = Math.round(a * 150);
      }
      g.putImageData(id, x, y);
    }
    yield* stain(R.stain, 0x0113); yield* stain(R.stain2, 0x0a51);
  }
  function bakeAtlas(size) { const it = bakeAtlasSteps(size); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  function* bakeAtlasSteps(size) {
    const S = size || AT;
    const cv = document.createElement("canvas"); cv.width = cv.height = S;
    const g = cv.getContext("2d");
    yield* paintAtlasSteps(g, S);
    const t = new THREE.CanvasTexture(cv);
    t.name = "fuel-atlas";
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = S < AT ? 4 : 8;
    return t;
  }

  // broom-finished concrete, 8 m tile, saw-cut joints every 4 m, stains
  /* The slab is a million noise texels (~130 ms of CPU, 530 ms on a 4x
     throttled phone-class core). It is painted as a resumable job, eight rows
     a step: in the background once the run is playing (slabStep below), or,
     if a station is uploaded first, in that island's sliced upload. The
     picture is uploaded once and kept (every station on every island shares
     the texture, so no island teardown frees it). */
  function slabSize() {
    return ((CBZ.deviceClass || "") === "phone" || (CBZ.qualityLevel != null && CBZ.qualityLevel <= 1)) ? 512 : 1024;
  }
  function bakeSlab() { const it = bakeSlabSteps(); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  function* bakeSlabSteps() {
    const N = slabSize();
    const cv = document.createElement("canvas"); cv.width = cv.height = N;
    const g = cv.getContext("2d");
    const id = g.createImageData(N, N), d = id.data, rnd = lcg(0xc0c2e7);
    const h01 = CBZ.hash01 || function (a, b, s) { const v = Math.sin(a * 12.9898 + b * 78.233 + s) * 43758.5453; return v - Math.floor(v); };
    // noise over a net of P by P knots that meets itself at the edges: the knots once, not four at every one of a quarter million dots
    const knots = function (P, salt) { const L = new Float64Array(P * P); for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) L[y * P + x] = h01(x, y, salt); return L; }, K8 = knots(8, 11), K32 = knots(32, 12);
    function vn(x, y, P, L) {
      const gx = x / (N / P), gy = y / (N / P), ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), x1 = (ix + 1) % P, y0 = iy * P, y1 = (iy + 1) % P * P;
      const a = L[y0 + ix], b = L[y0 + x1], c = L[y1 + ix], e = L[y1 + x1];
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + e) * ux * uy;
    }
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const blot = vn(i, j, 8, K8) * 0.6 + vn(i, j, 32, K32) * 0.4;
        const broom = (h01(i, j >> 1, 13) - 0.5) * 10;        // fine broom streaks run across
        let v = 150 + (blot - 0.5) * 26 + broom + (rnd() - 0.5) * 10;
        const o = (j * N + i) * 4;
        d[o] = v + 1; d[o + 1] = v - 1; d[o + 2] = v - 5; d[o + 3] = 255;
      }
      if ((j & 7) === 7) yield 0;
    }
    g.putImageData(id, 0, 0);
    // saw-cut joints: dark line with a light chipped lip
    const jw = Math.max(2, N / 340);
    for (const p of [0, N / 2]) {
      g.fillStyle = "rgba(48,46,44,0.85)"; g.fillRect(p, 0, jw, N); g.fillRect(0, p, N, jw);
      g.fillStyle = "rgba(200,198,190,0.35)"; g.fillRect(p + jw, 0, 1, N); g.fillRect(0, p + jw, N, 1);
    }
    // hairline cracks
    g.strokeStyle = "rgba(60,58,54,0.55)"; g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      let x = rnd() * N, y = rnd() * N, a = rnd() * 6.28;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 14; s++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * N / 90; y += Math.sin(a) * N / 90; g.lineTo(x, y); }
      g.stroke();
    }
    // tyre scuffs + small drips (the big stains are placed as decals)
    for (let k = 0; k < 26; k++) {
      const x = rnd() * N, y = rnd() * N, r = N / 200 + rnd() * N / 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(30,28,26,0.35)"); gr.addColorStop(1, "rgba(30,28,26,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    return t;
  }

  // soft rounded-rect light pool (data: additive intensity)
  function paintPool(g) {
    const N = 128, id = g.createImageData(N, N), d = id.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = Math.abs(i / (N - 1) * 2 - 1), v = Math.abs(j / (N - 1) * 2 - 1);
      const du = Math.max(0, u - 0.45) / 0.55, dv = Math.max(0, v - 0.45) / 0.55;
      const r = Math.min(1, Math.hypot(du, dv));
      const a = Math.pow(1 - r * r, 2);
      const o = (j * N + i) * 4, b = Math.round(255 * a);
      d[o] = b; d[o + 1] = b; d[o + 2] = b; d[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  }
  function bakePool() {
    const N = 128, cv = document.createElement("canvas"); cv.width = cv.height = N;
    paintPool(cv.getContext("2d"));
    const t = new THREE.CanvasTexture(cv);
    t.name = "fuel-lightpool";
    t._cbzFreeSmall = true;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    return t;
  }

  /* THE SLAB, PAINTED IN THE BACKGROUND. Once the run is playing on the
     islands, every frame gives bakeSlabSteps about a millisecond (eight rows
     a step) until the picture is done, a few seconds after the start; the
     first station you fly to then uploads a finished canvas (slabBake hands
     it over: a copy, not a bake) inside the island's hidden upload. A
     station drawn before that finishes the job in its own upload, exactly
     as before. (Idle callbacks were not enough: a phone-class frame at full
     load has no idle time to give.) */
  let slabJob = null, slabDone = null, slabArmed = false;
  // the lazy slab's baker (core/texfree.js lazyBaked): the finished picture,
  // or the job (the one the background started, carried on) to finish there
  function slabBake() {
    slabArmed = false;
    if (slabDone) { const v = slabDone; slabDone = null; return v; }
    const it = slabJob || bakeSlabSteps();
    slabJob = null;
    return it;
  }
  function onGpu(t) {
    const R = CBZ.renderer, pr = R && R.properties && R.properties.get(t);
    return !!(pr && pr.__webglInit);
  }
  function slabStep() {
    if (!slabArmed) return;
    const g = CBZ.game;
    if (!g || g.state !== "playing" || g.mode !== "archipelago") return;
    if (!CBZ.renderer || !CBZ.lazyBaked || (CBZ.CONFIG && CBZ.CONFIG.RENDER_FRAMES === false)) { slabArmed = false; return; }
    const tex = mats().slab.map;
    // drawn already, or already baked: nothing left to do here
    if (!tex || onGpu(tex) || slabDone) { slabArmed = false; slabJob = null; return; }
    if (!slabJob) slabJob = bakeSlabSteps();
    const t0 = performance.now();
    do {
      const r = slabJob.next();
      if (r.done) { slabDone = r.value; slabJob = null; slabArmed = false; return; }
    } while (performance.now() - t0 < 1);
  }
  if (CBZ.onAlways) { slabArmed = true; CBZ.onAlways(97.5, slabStep); }
  CBZ.fuelSlabAudit = function () { return { armed: slabArmed, baking: !!slabJob, baked: !!slabDone, onGpu: !!(M && M.slab.map && onGpu(M.slab.map)) }; };

  let M = null;
  function mats() {
    if (M) return M;
    let atlas = null, slab = null, pool = null;
    /* baked when first DRAWN (core/texfree.js lazyBaked): the 1024 atlas and
       the slab sat in the boot as 5 MB of canvas while no forecourt was in
       sight; both bakers are seeded (lcg), so a re-bake is the same picture */
    try {
      const phone = (CBZ.deviceClass || "") === "phone";
      const NA = phone ? 512 : AT;
      const NS = slabSize();
      const aniso = phone ? 4 : 8;
      if (CBZ.lazyCanvasTexture) {
        atlas = CBZ.lazyCanvasTexture(NA, NA, function* (g2) { yield* paintAtlasSteps(g2, NA); }, { name: "fuel-atlas" });
        atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = aniso;
        atlas._shared = true; atlas._cbzFreeSmall = true;
      } else if (CBZ.lazyBaked) {
        atlas = CBZ.lazyBaked(NA, NA, function () { return bakeAtlasSteps(NA); }, { name: "fuel-atlas" });
        atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = aniso;
        atlas._shared = true; atlas._cbzFreeSmall = true;
      } else {
        atlas = bakeAtlas(NA);
        atlas._shared = true; atlas._cbzFreeSmall = true;
        if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(atlas);
      }
      if (CBZ.lazyBaked) {
        slab = CBZ.lazyBaked(NS, NS, slabBake, { name: "fuel-slab" });
        slab.colorSpace = THREE.SRGBColorSpace; slab.wrapS = slab.wrapT = THREE.RepeatWrapping; slab.anisotropy = aniso;
        // every station on every island draws these two through M: an
        // island's teardown must not free them (a freed one was painted again,
        // 0.5 s of noise, on the arrival of the next island with a station)
        slab._shared = true; slab._cbzFreeSmall = true;
      } else {
        slab = bakeSlab();
        slab.name = "fuel-slab";
        slab._shared = true; slab._cbzFreeSmall = true;
        if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(slab);
      }
      if (CBZ.lazyCanvasTexture) {
        pool = CBZ.lazyCanvasTexture(128, 128, paintPool, { name: "fuel-lightpool" });
        pool._shared = true; pool._cbzFreeSmall = true;
      } else {
        pool = bakePool();
        if (pool) pool._shared = true;
      }
    } catch (e) { /* no canvas */ }
    const sh = function (m, name) { m._shared = true; m.name = name; return m; };
    M = {
      solid: sh(new THREE.MeshLambertMaterial({ vertexColors: true }), "fuel-solid"),
      glow: sh(new THREE.MeshBasicMaterial({ vertexColors: true }), "fuel-glow"),
      sign: sh(new THREE.MeshBasicMaterial({ vertexColors: true, map: atlas, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), "fuel-sign"),
      label: sh(new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), "fuel-label"),
      decal: sh(new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), "fuel-decal"),
      slab: sh(new THREE.MeshLambertMaterial({ vertexColors: true, map: slab }), "fuel-slab"),
      glass: sh(new THREE.MeshPhongMaterial({ color: 0x0b1418, specular: 0x6a7378, shininess: 90,
        transparent: true, opacity: 0.3, depthWrite: false }), "fuel-glass"),
      pool: sh(new THREE.MeshBasicMaterial({ map: pool, color: 0xffe9c8, transparent: true, opacity: 0,
        fog: false, premultipliedAlpha: true,
        // fogged, an added light adds the fog: in a storm the forecourt was a bright slab. Screened like the street lamps' pools (island_roads.js)
        blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), "fuel-lightpool"),
    };
    if (!atlas) { M.sign.map = null; M.label.map = null; M.decal.map = null; M.decal.visible = false; }
    if (!slab) M.slab.color.setRGB(0.3, 0.29, 0.27);
    else M.slab.color.setRGB(0.62, 0.62, 0.62);   // canvas ~0.30 linear -> ~0.19 albedo
    // the forecourt comes alive after dark
    if (CBZ.onUpdate) CBZ.onUpdate(48.2, function () {
      const n = CBZ.lightsOnAmount();
      const s = n <= 0.15 ? 0 : Math.min(1, (n - 0.15) / 0.5);
      M.pool.opacity = s * s * (3 - 2 * s) * 0.4;
      M.pool.visible = M.pool.opacity > 0.01;
    });
    return M;
  }

  /* HOW DARK IS IT, 0..1 — what switches street and forecourt lights on.
     The city runs the day/night clock (CBZ.nightAmount). On the island the
     light is the clock's hour graded by the disaster (modes/survival.js), so
     darkness is measured off the light rig itself (last frame's sun + sky):
     the lamps come on at dusk and night, and also under a black storm, an
     ash cloud or the nuke's winter. */
  CBZ.lightsOnAmount = function () {
    const island = CBZ.islandModeOn && CBZ.game && CBZ.islandModeOn(CBZ.game.mode);
    if (!island || !CBZ.sun) return CBZ.litAmount || 0;
    const sc = CBZ.sun.color, lum = CBZ.sun.intensity * (0.3 * sc.r + 0.59 * sc.g + 0.11 * sc.b) +
      (CBZ.hemi ? CBZ.hemi.intensity * 0.5 : 0);
    const k = (1.05 - lum) / 0.6;
    return k < 0 ? 0 : k > 1 ? 1 : k;
  };

  /* buildFuelStationSteps is the same build as a generator, yielding on the
     island build's slice clock (CBZ.sliceLate) between its sections, so a
     streamed island's forecourt is laid over frames; buildFuelStation runs it
     to the end, as it always ran. */
  CBZ.buildFuelStation = function (opts) {
    const it = CBZ.buildFuelStationSteps(opts, function () { return false; });
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  };
  CBZ.buildFuelStationSteps = function* (opts, lateFn) {
    const late = lateFn || CBZ.sliceLate || function () { return false; };
    opts = opts || {};
    const m = mats();
    const deck = opts.deck != null ? opts.deck : 0.15;
    const rise = opts.walkRise != null ? opts.walkRise : 0.15;
    const rotY = opts.rotY || 0;
    const ox = opts.x || 0, oz = opts.z || 0, oy = opts.y || 0;
    // THE PHONE'S NEAR FORM (city/facade_kit.js CBZ.facadeLite): no hoses,
    // nozzle grips, bare shelf boards or cage bars, and six-sided round parts
    const LITE = opts.lite != null ? !!opts.lite : !!(CBZ.facadeLite && CBZ.facadeLite());
    // THE LOT: half-frontage W2 and half-depth D2 (the module's 12 x 13 when
    // the caller names none). FULL is the 24 x 26 layout, numbers unchanged.
    const W2 = opts.frontage ? Math.max(6, Math.min(W2F, opts.frontage / 2)) : W2F;
    const D2 = opts.depth ? Math.max(7, Math.min(D2F, opts.depth / 2)) : D2F;
    const FULL = W2 >= W2F - 1e-6 && D2 >= D2F - 1e-6;
    // the store: full lot, the left of the back of the lot with the propane
    // cage beside it; compact, the whole back of the lot (5 m deep either way)
    const SX0 = FULL ? -11.2 : -W2 + 0.6, SX1 = FULL ? 2.2 : W2 - 0.6;
    const SZ1 = FULL ? 12.6 : D2 - 0.4, SZ0 = SZ1 - 5.0;
    // the pump islands: two at x +-4 on the full lot; compact, two where the
    // frontage takes them, else one down the middle; their run of z sits
    // between the front stop line and the store's walk
    const ISL = FULL ? [-4, 4] : (W2 >= 9 ? [-3.4, 3.4] : [0]);
    const PZ0 = FULL ? -9.3 : -D2 + 1.6, PZ1 = FULL ? -2.7 : Math.min(PZ0 + 6.6, SZ0 - 2.6);
    const pzc = (PZ0 + PZ1) / 2, pLen = PZ1 - PZ0;
    const group = new THREE.Group();
    group.name = "fuel-station";
    group.position.set(ox, oy, oz); group.rotation.y = rotY;
    (opts.parent || CBZ.scene).add(group);
    const cs = Math.round(Math.cos(rotY)), sn = Math.round(Math.sin(rotY));
    function toW(lx, lz) { return [ox + lx * cs + lz * sn, oz - lx * sn + lz * cs]; }
    function aabbW(x0, x1, z0, z1) {
      const a = toW(x0, z0), b = toW(x1, z1);
      return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
    }
    const cols = [];
    // local AABB collider, y relative to the station ground
    function solid(x0, x1, z0, z1, y0, y1, noCam, kind, how) { cols.push({ a: aabbW(x0, x1, z0, z1), y0: oy + y0, y1: oy + y1, noCam: !!noCam, kind: kind, how: how }); }
    // THE WALK SURFACES REGISTER THEMSELVES. The forecourt, the pump islands and
    // the store floor are drawn ABOVE the ground the station stands on (deck,
    // deck + 0.18, deck + rise). They used to be reported only to an optional
    // onPad hook, and the only caller that passed one was disaster_arena: every
    // city lot, town, Saltlands, highway and island station drew a slab you
    // stood INSIDE (21 cm deep in the store floor). A caller that owns its own
    // floor model still takes them through onPad; everyone else gets platforms.
    const pads = [];
    // (x0..x1, z0..z1) in the station's own frame; a station turned off the
    // axes (a highway one squares to its road) gets an oriented footprint
    function pad(x0, x1, z0, z1, top) {
      const c4 = [toW(x0, z0), toW(x1, z0), toW(x0, z1), toW(x1, z1)];
      const a = { x0: Math.min(c4[0][0], c4[1][0], c4[2][0], c4[3][0]), x1: Math.max(c4[0][0], c4[1][0], c4[2][0], c4[3][0]),
        z0: Math.min(c4[0][1], c4[1][1], c4[2][1], c4[3][1]), z1: Math.max(c4[0][1], c4[1][1], c4[2][1], c4[3][1]) };
      if (opts.onPad) { opts.onPad(a, top); return; }
      const p = { minX: a.x0, maxX: a.x1, minZ: a.z0, maxZ: a.z1, top: top };
      if (Math.abs(cs) > 1e-4 && Math.abs(sn) > 1e-4) {
        const m = toW((x0 + x1) / 2, (z0 + z1) / 2);
        p.obb = { cx: m[0], cz: m[1], ux: cs, uz: -sn, hl: Math.abs(x1 - x0) / 2, hw: Math.abs(z1 - z0) / 2 };
      }
      pads.push(p);
    }

    // ---- geometry accumulator (indexed + normalized Int8/Uint8 packing) ----
    const acc = {};
    function put(key, g, c) {
      const cnt = g.attributes.position.count;
      if (!g.index) {
        const idx = cnt > 65535 ? new Uint32Array(cnt) : new Uint16Array(cnt);
        for (let i = 0; i < cnt; i++) idx[i] = i;
        g.setIndex(new THREE.BufferAttribute(idx, 1));
      }
      const r8 = Math.max(0, Math.min(255, Math.round(c[0] * 255)));
      const g8 = Math.max(0, Math.min(255, Math.round(c[1] * 255)));
      const b8 = Math.max(0, Math.min(255, Math.round(c[2] * 255)));
      const col = new Uint8Array(cnt * 3);
      for (let i = 0; i < cnt; i++) { col[i * 3] = r8; col[i * 3 + 1] = g8; col[i * 3 + 2] = b8; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
      const na = g.attributes.normal;
      if (na && na.array instanceof Float32Array && na.itemSize === 3) {
        const src = na.array, dst = new Int8Array(src.length);
        for (let i = 0; i < src.length; i++) {
          const v = src[i];
          dst[i] = Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 127);
        }
        g.setAttribute("normal", new THREE.BufferAttribute(dst, 3, true));
      }
      if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
      (acc[key] || (acc[key] = [])).push(g);
      return g;
    }
    function bx(key, x, y, z, w, h, d, c) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return put(key, g, c); }
    function cy(key, x, y, z, rt, rb, h, c, seg, ts, tl) {
      const g = new THREE.CylinderGeometry(rt, rb, h, LITE ? Math.min(seg || 10, 6) : (seg || 10), 1, false, ts || 0, tl || Math.PI * 2);
      g.translate(x, y, z); return put(key, g, c);
    }
    // a flat quad facing `face` with optional atlas uv rect
    function quad(key, x, y, z, w, h, face, c, uv) {
      const g = new THREE.PlaneGeometry(w, h);
      if (uv) {
        const a = g.attributes.uv;
        for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1]));
      }
      if (face === "nz") g.rotateY(Math.PI);
      else if (face === "px") g.rotateY(Math.PI / 2);
      else if (face === "nx") g.rotateY(-Math.PI / 2);
      else if (face === "up") g.rotateX(-Math.PI / 2);
      else if (face === "dn") g.rotateX(Math.PI / 2);
      g.translate(x, y, z);
      return put(key, g, c);
    }
    function tube(key, pts, r, c) {
      if (LITE) return null;
      const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
      return put(key, new THREE.TubeGeometry(curve, 18, r, 5, false), c);
    }
    function bollard(x, z, y) {
      y = y == null ? deck : y;
      cy("solid", x, y + 0.5, z, 0.085, 0.085, 1.0, C.bollard, 10);
      cy("solid", x, y + 0.78, z, 0.088, 0.088, 0.1, C.band, 10);
      cy("solid", x, y + 1.02, z, 0.06, 0.085, 0.05, C.bollard, 10);
      solid(x - 0.1, x + 0.1, z - 0.1, z + 0.1, 0, y + 1.05, true, "bollard");
    }

    // ---- FORECOURT SLAB: textured top, concrete skirt, side curbs ---------
    {
      const g = new THREE.PlaneGeometry(W2 * 2, D2 * 2, 1, 1);
      g.rotateX(-Math.PI / 2); g.translate(0, deck, 0);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8);
      put("slab", g, [1, 1, 1]);
      const sk = C.concrete, SK = deck + 0.6;
      bx("solid", 0, deck - SK / 2 - 0.004, D2 - 0.05, W2 * 2, SK, 0.1, sk);
      bx("solid", -W2 + 0.05, deck - SK / 2 - 0.004, 0, 0.1, SK, D2 * 2, sk);
      bx("solid", W2 - 0.05, deck - SK / 2 - 0.004, 0, 0.1, SK, D2 * 2, sk);
      bx("solid", 0, deck - SK / 2 - 0.004, -D2 + 0.05, W2 * 2, SK, 0.1, sk);
      // raised border curbs down both sides and the back (not the frontage)
      bx("solid", -W2 + 0.12, deck + 0.075, 0.4, 0.24, 0.15, D2 * 2 - 0.8, C.curb);
      bx("solid", W2 - 0.12, deck + 0.075, 0.4, 0.24, 0.15, D2 * 2 - 0.8, C.curb);
      bx("solid", 0, deck + 0.075, D2 - 0.12, W2 * 2 - 0.48, 0.15, 0.24, C.curb);
      pad(-W2, W2, -D2, D2, oy + deck);
      // the curbs are stepped onto, not stood in
      pad(-W2, -W2 + 0.24, -D2 + 0.8, D2, oy + deck + 0.15);
      pad(W2 - 0.24, W2, -D2 + 0.8, D2, oy + deck + 0.15);
      pad(-W2, W2, D2 - 0.24, D2, oy + deck + 0.15);
    }
    // drive-in aprons out to the road edge (when the road doesn't cut its own)
    const AP = FULL ? [[-10, -4.6], [4.6, 10]] : [[-W2 + 1.0, -W2 + 1.0 + Math.min(5.4, W2 - 2.0)], [W2 - 1.0 - Math.min(5.4, W2 - 2.0), W2 - 1.0]];
    AP.forEach(function (a) {
      const x0 = a[0], x1 = a[1];
      if (opts.onCut) opts.onCut(aabbW(x0 - 0.6, x1 + 0.6, -D2 - (opts.cutDepth || 2.3), -D2 + 0.01));
      if (opts.apron > 0) {
        const L = opts.apron, g = new THREE.PlaneGeometry(x1 - x0, L);
        g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, deck - 0.004, -D2 - L / 2);
        const p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 8, p.getZ(i) / 8);
        put("slab", g, [0.95, 0.95, 0.95]);
      }
    });

    if (late()) yield 0;
    // ---- CANOPY: columns on the islands, thick banded fascia, lit soffit ---
    const cHalf = FULL ? 8 : Math.min(W2 - 0.8, Math.abs(ISL[ISL.length - 1]) + 3.6);
    const CX0 = -cHalf, CX1 = cHalf, CZ0 = pzc - pLen / 2 - 0.9, CZ1 = pzc + pLen / 2 + 0.9, CH = 4.7, FH = 1.15;
    const ccx = (CX0 + CX1) / 2, ccz = (CZ0 + CZ1) / 2, cw = CX1 - CX0, cd = CZ1 - CZ0;
    const colAt = [];
    for (const ix of ISL) for (const dz of [-(pLen / 2 - 0.9), pLen / 2 - 0.9]) colAt.push([ix, pzc + dz]);
    colAt.forEach(function (p) {
      bx("canopy", p[0], deck + 0.18 + (CH - 0.18) / 2, p[1], 0.42, CH - 0.18, 0.42, C.column);
      bx("canopy", p[0], deck + 0.18 + 0.55, p[1], 0.5, 1.1, 0.5, C.clad);           // kick cladding
      solid(p[0] - 0.25, p[0] + 0.25, p[1] - 0.25, p[1] + 0.25, 0, deck + CH);
    });
    bx("canopy", ccx, deck + CH + FH / 2, ccz, cw, FH, cd, C.fascia);                  // the fascia box
    bx("canopy", ccx, deck + CH + FH * 0.56, ccz, cw + 0.04, 0.34, cd + 0.04, C.stripe); // colour band
    bx("canopy", ccx, deck + CH + FH * 0.56 - 0.24, ccz, cw + 0.03, 0.06, cd + 0.03, C.pin);
    bx("canopyGlow", ccx, deck + CH + 0.04, ccz, cw + 0.05, 0.05, cd + 0.05, C.led);        // LED edge strip
    bx("canopy", ccx, deck + CH + FH + 0.04, ccz, cw - 0.3, 0.08, cd - 0.3, C.roof);   // roof membrane
    quad("canopyGlow", ccx, deck + CH - 0.02, ccz, cw - 0.06, cd - 0.06, "dn", C.soffit);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
      const lx = CX0 + 1.6 + i * (cw - 3.2) / 4, lz = CZ0 + 1.4 + j * (cd - 2.8) / 2;
      quad("canopyGlow", lx, deck + CH - 0.050, lz, 0.75, 0.75, "dn", C.led);
      bx("canopy", lx, deck + CH - 0.015, lz, 0.9, 0.04, 0.9, C.bezel);
    }
    solid(CX0, CX1, CZ0, CZ1, deck + CH, deck + CH + FH);

    if (late()) yield 0;
    // ---- PUMP ISLANDS + DISPENSERS -------------------------------------------
    const IY = deck + 0.18;
    const pumpRecs = [];
    for (let k = 0; k < ISL.length; k++) {
      const ix = ISL[k];
      if (late()) yield 0;
      const z0 = PZ0, z1 = PZ1, zc = (z0 + z1) / 2, L = z1 - z0 - 1.3;
      bx("solid", ix, deck + 0.09, zc, 1.3, 0.18, L, C.island);
      cy("solid", ix, deck + 0.09, zc - L / 2, 0.65, 0.65, 0.18, C.island, 12, Math.PI / 2, Math.PI);
      cy("solid", ix, deck + 0.09, zc + L / 2, 0.65, 0.65, 0.18, C.island, 12, -Math.PI / 2, Math.PI);
      bx("solid", ix - 0.652, deck + 0.09, zc, 0.01, 0.16, L, C.islandEdge);
      bx("solid", ix + 0.652, deck + 0.09, zc, 0.01, 0.16, L, C.islandEdge);
      pad(ix - 0.65, ix + 0.65, z0, z1, oy + IY);
      [z0 + 0.25, z1 - 0.25].forEach(function (bz) { bollard(ix - 0.35, bz, IY); bollard(ix + 0.35, bz, IY); });
      // bin + squeegee bucket by the columns
      cy("solid", ix, IY + 0.45, z0 + 1.05, 0.26, 0.24, 0.9, C.binGreen, 12);
      cy("solid", ix, IY + 0.92, z0 + 1.05, 0.27, 0.27, 0.06, C.black, 12);
      cy("solid", ix, IY + 0.35, z1 - 1.05, 0.16, 0.14, 0.3, C.blue, 10);
      bx("solid", ix, IY + 0.62, z1 - 1.05, 0.03, 0.55, 0.03, C.black);
      // dispenser: cabinet, head, screens both sides (separate "pumps" mesh so blast destroys them cleanly)
      const dz = zc, DH = 1.95;
      const pw = toW(ix, dz);
      pumpRecs.push({ x: pw[0], z: pw[1], y: oy + IY, lx: ix, lz: dz, hp: 36, leaking: false, leakT: 0, destroyed: false, nextPuddleT: 0 });
      bx("pumps", ix, IY + 0.55, dz, 0.62, 1.1, 1.3, C.cabinet);
      bx("pumps", ix, IY + 1.1 + 0.425, dz, 0.66, 0.85, 1.36, C.head);
      bx("pumps", ix, IY + DH - 0.02, dz, 0.7, 0.08, 1.4, C.stripe);
      bx("pumps", ix, IY + 0.04, dz, 0.7, 0.08, 1.4, C.black);                      // plinth
      // (driven over, it is off its plinth and its fuel comes up after it)
      const rec = pumpRecs[k]; solid(ix - 0.35, ix + 0.35, dz - 0.7, dz + 0.7, 0, IY + DH, false, "pump", { arm: 0.9, tall: 2, done: function () { if (CBZ.fuelHazards && rec.station) CBZ.fuelHazards.puncturePump(rec.station, rec, {}); } });
      for (let si = 0; si < 2; si++) {
        const sd = si ? 1 : -1;
        if (late()) yield 0;
        const fx = ix + sd * 0.33, face = sd > 0 ? "px" : "nx";
        quad("pumpsSign", fx + sd * 0.016, IY + 1.62, dz - 0.16, 0.40, 0.28, face, [1, 1, 1], uvRect(R.lcd));
        quad("pumpsSign", fx + sd * 0.016, IY + 1.3, dz - 0.16, 0.42, 0.13, face, [1, 1, 1], uvRect(R.buttons));
        bx("pumps", fx + sd * 0.005, IY + 1.45, dz + 0.24, 0.03, 0.36, 0.24, C.bezel);              // card reader
        quad("pumpsSign", fx + sd * 0.016, IY + 1.79, dz + 0.24, 0.16, 0.16, face, [1, 1, 1],
          uvRect(R.num, [((k * 2 + si) % 4) / 4, 0, 0.25, 1]));
        // two nozzles in their boots, tucked onto the outer cabinet cheeks (±0.56) clear of screens/buttons/numbers
        for (let ni = 0; ni < 2; ni++) {
          const nz = ni ? 0.56 : -0.56;
          if (late()) yield 0;
          const bz = dz + nz, by = IY + 0.95;
          bx("pumps", fx + sd * 0.05, by, bz, 0.1, 0.34, 0.14, C.black);                  // boot
          if (!LITE) {
            bx("pumps", fx + sd * 0.12, by + 0.1, bz, 0.08, 0.1, 0.22, ni ? C.stripe : C.rubber);   // grip
            cy("pumps", fx + sd * 0.12, by - 0.08, bz - 0.08, 0.012, 0.012, 0.22, C.steel, 6);        // spout
          }
          tube("pumps", [
            [ix + sd * 0.2, IY + DH + 0.05, bz * 0.8 + dz * 0.2],
            [fx + sd * 0.25, IY + DH - 0.15, bz],
            [fx + sd * 0.42, IY + 0.9, bz + (ni ? 0.04 : -0.04)],
            [fx + sd * 0.34, IY + 0.3, bz],
            [fx + sd * 0.2, by + 0.02, bz + (ni ? 0.06 : -0.06)],
          ], 0.019, C.rubber);
        }
      }
    }
    // oil stains where cars stand at the pumps, and a few in the lane
    const STAINS = FULL ? [[-6.2, -7.2], [-6.1, -4.4], [-1.9, -7.6], [-2.0, -4.9], [1.9, -6.8], [2.1, -4.2], [6.1, -7.4], [6.2, -4.6], [-0.2, -12.0], [0.4, 0.6]]
      : [].concat.apply([], ISL.map(function (ix) { return [[ix - 2.2, pzc - 1.2], [ix + 2.1, pzc + 1.4]]; }));
    STAINS.forEach(function (p, i) {
        const s = 0.9 + ((i * 37) % 7) * 0.12;
        quad("decal", p[0], deck + 0.004, p[1], s * 1.2, s * 1.6, "up", C.stain, uvRect(i & 1 ? R.stain2 : R.stain));
      });

    if (late()) yield 0;
    // ---- STORE ----------------------------------------------------------------
    const WALL = 0.25, SH = 4.2, PAR = 4.9;
    const fy = deck + rise;                               // store / walk floor
    const sxc = (SX0 + SX1) / 2, sw = SX1 - SX0, sd = SZ1 - SZ0, szc = (SZ0 + SZ1) / 2;
    // store-front walk with a curb, awning above it
    if (rise > 0) {
      bx("solid", sxc, deck + rise / 2, SZ0 - 0.7, sw + 1.2, rise, 1.4, C.curb);
      pad(SX0 - 0.6, SX1 + 0.6, SZ0 - 1.4, SZ1, oy + fy);
    }
    // walls (back, sides) and the parapet (back wall butts between side walls)
    bx("solid", sxc, fy + PAR / 2 - rise / 2, SZ1 - WALL / 2, sw - 2 * WALL, PAR + rise, WALL, C.stucco);
    bx("solid", SX0 + WALL / 2, fy + PAR / 2 - rise / 2, szc, WALL, PAR + rise, sd, C.stucco);
    bx("solid", SX1 - WALL / 2, fy + PAR / 2 - rise / 2, szc, WALL, PAR + rise, sd, C.stucco);
    bx("solid", sxc, fy + PAR - 0.06, szc, sw + 0.1, 0.12, sd + 0.1, C.stuccoDk);      // coping
    bx("solid", sxc, fy + SH + 0.02, szc, sw - 0.4, 0.06, sd - 0.4, C.roof);          // roof deck
    bx("solid", sxc + 3, fy + SH + 0.5, szc + 0.6, 2.2, 0.9, 1.4, C.hvac);            // rooftop unit
    bx("solid", sxc + 3, fy + SH + 0.97, szc + 0.6, 1.2, 0.04, 1.0, C.bezel);
    bx("solid", sxc - 3.4, fy + SH + 0.35, szc + 1.2, 1.2, 0.6, 1.0, C.hvac);
    // its two sides and its back, which are what most streets see: a block base course, the brand's band under the coping,
    // control joints in the render, and what a shop full of coolers hangs on its rear wall. (No door there: there is no way through)
    {
      const drum = function (x, y, z, r, h, c, n) { const g = new THREE.CylinderGeometry(r, r, h, LITE ? 8 : n); g.rotateX(Math.PI / 2); g.translate(x, y, z); put("solid", g, c); };
      const flank = function (y, h, t, c) {
        bx("solid", sxc, y, SZ1 + t / 2, sw + 2 * t, h, t, c);
        for (const e of [-1, 1]) bx("solid", e < 0 ? SX0 - t / 2 : SX1 + t / 2, y, szc, t, h, sd, c);
      };
      flank(deck + 0.45, 0.9, 0.05, C.bulkhead); flank(deck + 0.93, 0.06, 0.08, C.stuccoDk);
      flank(fy + PAR - 0.62, 0.42, 0.03, C.stripe); flank(fy + PAR - 0.89, 0.07, 0.035, C.pin);
      const y0 = deck + 0.96, y1 = fy + PAR - 0.93, ym = (y0 + y1) / 2, yh = y1 - y0;
      if (!LITE) {
        const nb = Math.max(2, Math.round(sw / 3.4)), ns = Math.max(2, Math.round(sd / 3.4));
        for (let i = 1; i < nb; i++) bx("solid", SX0 + sw * i / nb, ym, SZ1 + 0.004, 0.035, yh, 0.008, C.stuccoDk);
        for (let i = 1; i < ns; i++) for (const e of [SX0 - 0.004, SX1 + 0.004]) bx("solid", e, ym, SZ0 + sd * i / ns, 0.008, yh, 0.035, C.stuccoDk);
      }
      for (const e of [-1, 1]) {                                  // the roof's water: a hopper and a pipe at each end
        const x = sxc + e * (sw / 2 - 0.45);
        bx("solid", x, fy + SH - 0.02, SZ1 + 0.13, 0.32, 0.26, 0.24, C.steel); bx("solid", x, (deck + fy + SH) / 2, SZ1 + 0.1, 0.1, fy + SH - deck - 0.2, 0.09, C.steel);
        for (const h of [0.6, 1.9, 3.2]) bx("solid", x, deck + h, SZ1 + 0.1, 0.16, 0.04, 0.11, C.hvac);
      }
      for (let i = 0; i < 2; i++) {                               // the cold room's two condensers on their brackets, each with its fan and its pipes
        const x = sxc + sw * 0.16 + i * 1.35, y = deck + 2.35, z = SZ1 + 0.3;
        bx("solid", x, y, z, 1.05, 0.78, 0.42, C.hvac); bx("solid", x, y + 0.4, z, 1.09, 0.03, 0.46, C.steel);
        drum(x - 0.16, y, z, 0.29, 0.44, C.bezel, 14); drum(x - 0.16, y, z, 0.07, 0.45, C.steel, 8);
        for (const e of [-1, 1]) { bx("solid", x + e * 0.4, y - 0.42, z - 0.02, 0.05, 0.05, 0.5, C.steel); bx("solid", x + e * 0.4, y - 0.62, SZ1 + 0.03, 0.05, 0.44, 0.05, C.steel); }
        bx("solid", x + 0.46, y - 0.95, SZ1 + 0.03, 0.06, 1.1, 0.05, C.black);
      }
      const ex = sxc - sw * 0.2;                                  // the switchgear, its meter and the conduit up to the roof
      bx("solid", ex, deck + 1.55, SZ1 + 0.13, 0.72, 1.05, 0.24, C.hvac); bx("solid", ex, deck + 1.55, SZ1 + 0.255, 0.62, 0.95, 0.012, C.steel); bx("solid", ex + 0.24, deck + 1.55, SZ1 + 0.27, 0.03, 0.14, 0.03, C.black);
      bx("solid", ex + 0.62, deck + 1.7, SZ1 + 0.09, 0.3, 0.42, 0.16, C.steel); drum(ex + 0.62, deck + 1.76, SZ1 + 0.2, 0.11, 0.1, C.iceWhite, 12);
      bx("solid", ex, (deck + 2.07 + fy + PAR) / 2, SZ1 + 0.06, 0.07, fy + PAR - deck - 2.07, 0.07, C.steel); bx("solid", ex + 0.62, (deck + 1.91 + fy + PAR) / 2, SZ1 + 0.05, 0.05, fy + PAR - deck - 1.91, 0.05, C.steel);
      for (const x of [sxc - sw * 0.36, sxc + sw * 0.4]) {        // a lamp at each end of it
        bx("solid", x, deck + 3.15, SZ1 + 0.1, 0.34, 0.2, 0.2, C.clad); quad("glow", x, deck + 3.045, SZ1 + 0.12, 0.28, 0.13, "dn", C.ledWarm);
      }
    }
    solid(SX0, SX1, SZ1 - WALL, SZ1, 0, fy + PAR);
    solid(SX0, SX0 + WALL, SZ0, SZ1, 0, fy + PAR);
    solid(SX1 - WALL, SX1, SZ0, SZ1, 0, fy + PAR);
    solid(SX0, SX1, SZ0, SZ1, fy + SH, fy + PAR);
    // storefront: bulkhead, mullions, transom, sign band, door opening
    const DOORC = FULL ? -5.0 : sxc - 1.5, DOOR0 = DOORC - 0.9, DOOR1 = DOORC + 0.9;
    const GY0 = fy + 0.45, GY1 = fy + 2.9;
    const realBreakGlass = !opts.onGlass && !!CBZ.addBreakableGlass;
    [[SX0, DOOR0], [DOOR1, SX1]].forEach(function (s) {
      const a = s[0] + (s[0] === SX0 ? WALL : 0), b = s[1] - (s[1] === SX1 ? WALL : 0);
      bx("solid", (a + b) / 2, fy + 0.225, SZ0 + 0.1, b - a, 0.45, 0.2, C.bulkhead);
      // When unified breakable glass is active, only the knee-high masonry bulkhead
      // stays solid; the glass panes above GY0 own their own breakable colliders!
      solid(a, b, SZ0, SZ0 + 0.2, 0, realBreakGlass ? GY0 : GY1);
      const nm = Math.max(1, Math.round((b - a) / 1.6));
      const pitch = (b - a) / nm;
      for (let i = 0; i <= nm; i++) bx("solid", a + pitch * i, (GY0 + GY1) / 2, SZ0 + 0.1, 0.08, GY1 - GY0, 0.14, C.alum);
      // Cut the glass to these exact posts. Independently dividing each
      // run at 2 m left a mullion through the centre of a breakable pane.
      if (realBreakGlass) for (let i = 0; i < nm; i++) {
        CBZ.addBreakableGlass(group, {
          x: a + pitch * (i + 0.5), y: (GY0 + GY1) / 2, z: SZ0 + 0.1,
          w: pitch - 0.08, h: GY1 - GY0, d: 0.05, oy: oy, yaw: rotY,
          worldPt: toW, solid: true, view: true, maxBayW: 0, role: "fuel-storefront",
        });
      }
    });
    bx("solid", sxc, GY1 + 0.04, SZ0 + 0.1, sw - 0.5, 0.08, 0.16, C.alum);             // head rail
    bx("solid", sxc, GY0 - 0.02, SZ0 + 0.1, sw - 0.5, 0.05, 0.16, C.alum);
    bx("solid", DOOR0, (fy + GY1) / 2, SZ0 + 0.1, 0.1, GY1 - fy, 0.16, C.alum);   // door jambs
    bx("solid", DOOR1, (fy + GY1) / 2, SZ0 + 0.1, 0.1, GY1 - fy, 0.16, C.alum);
    bx("solid", sxc, (GY1 + 0.08 + fy + PAR) / 2, SZ0 + WALL / 2, sw - 2 * WALL, fy + PAR - GY1 - 0.08, WALL, C.stucco);  // sign band wall
    // glass: unified breakable Executive-grade panes in city mode, fallback merged mesh for islands
    const gl = [];
    if (realBreakGlass) {
      CBZ.addBreakableGlass(group, { x: DOOR0 - 0.4, y: fy + (GY1 - fy) / 2, z: SZ0 + 0.22, w: 0.95, h: GY1 - fy - 0.1, d: 0.04, oy: oy, yaw: rotY, worldPt: toW, solid: false, view: true });
      CBZ.addBreakableGlass(group, { x: DOOR1 + 0.4, y: fy + (GY1 - fy) / 2, z: SZ0 + 0.22, w: 0.95, h: GY1 - fy - 0.1, d: 0.04, oy: oy, yaw: rotY, worldPt: toW, solid: false, view: true });
    } else {
      [[SX0 + WALL, DOOR0 - 0.05], [DOOR1 + 0.05, SX1 - WALL]].forEach(function (s) {
        const g = new THREE.BoxGeometry(s[1] - s[0], GY1 - GY0, 0.03); g.translate((s[0] + s[1]) / 2, (GY0 + GY1) / 2, SZ0 + 0.1); gl.push(g);
      });
      // sliding door leaves parked open behind the fixed glass
      { const g = new THREE.BoxGeometry(0.95, GY1 - fy - 0.1, 0.03); g.translate(DOOR0 - 0.4, fy + (GY1 - fy) / 2, SZ0 + 0.22); gl.push(g); }
      { const g = new THREE.BoxGeometry(0.95, GY1 - fy - 0.1, 0.03); g.translate(DOOR1 + 0.4, fy + (GY1 - fy) / 2, SZ0 + 0.22); gl.push(g); }
    }
    // entrance awning with downlights
    bx("solid", sxc, fy + 3.25, SZ0 - 0.75, sw + 0.4, 0.35, 1.5, C.stripe);
    bx("solid", sxc, fy + 3.25 + 0.2, SZ0 - 0.75, sw + 0.42, 0.05, 1.52, C.fascia);
    quad("glow", sxc, fy + 3.06, SZ0 - 0.75, sw + 0.3, 1.4, "dn", C.soffit);
    for (let i = 0; i < 6; i++) quad("glow", SX0 + 1.2 + i * (sw - 2.4) / 5, fy + 3.04, SZ0 - 0.75, 0.3, 0.3, "dn", C.ledWarm);
    // OPEN + 24 HOURS mounted cleanly on the exterior glass face (proud of mullions at SZ0 + 0.03)
    quad("sign", DOOR0 - 1.7, fy + 2.2, SZ0 + 0.022, 0.9, 0.34, "nz", [1, 1, 1], uvRect(R.open));
    quad("label", DOOR1 + 1.3, fy + 2.35, SZ0 + 0.022, 0.7, 0.36, "nz", [1, 1, 1], uvRect(R.hours));
    // store-front bollards (a car can't reach the glass; skip directly in front of the ICE merchandiser)
    for (let x = SX0 + 0.8; x < SX1; x += 2.2) if (x >= SX0 + 2.0 && (x < DOOR0 - 0.6 || x > DOOR1 + 0.6)) bollard(x, SZ0 - 1.22, fy);
    if (late()) yield 0;
    // ---- interior (lit from inside: unlit Basic colours) ----
    const IX0 = SX0 + WALL + 0.01, IX1 = SX1 - WALL - 0.01, IZ1 = SZ1 - WALL - 0.01, IZ0 = SZ0 + 0.2;
    const ixc = (IX0 + IX1) / 2, izc = (IZ0 + IZ1) / 2, iw = IX1 - IX0, id = IZ1 - IZ0, CEIL = fy + 3.2;
    if (rise > 0) bx("solid", ixc, deck + rise / 2, izc, iw, rise, id, C.concrete);
    quad("glow", ixc, fy + 0.015, izc, iw, id, "up", C.inFloor);
    quad("glow", ixc, CEIL, izc, iw, id, "dn", C.inCeil);
    quad("glow", ixc, (fy + CEIL) / 2, IZ1, iw, CEIL - fy, "nz", C.inWall);
    quad("glow", IX0, (fy + CEIL) / 2, izc, id, CEIL - fy, "px", C.inWall);
    quad("glow", IX1, (fy + CEIL) / 2, izc, id, CEIL - fy, "nx", C.inWall);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++)
      quad("glow", IX0 + 1.6 + i * (iw - 3.2) / 3, CEIL - 0.02, IZ0 + 1.3 + j * 2.4, 1.2, 0.3, "dn", C.panel);
    // THE STORE'S FLOOR. In Gang City (opts.realGoods) the coolers, the
    // gondolas and everything on them are city/storegoods.js's: real catalog
    // items you can take off the shelf, pay for at this counter or walk out
    // with (CBZ.storeGoodsStation). The painted cooler and the bare boards
    // below are only for a caller with no shop floor (the disaster island).
    // Owner, 2026-12-03: "in gas stations i dont want fake snacks etc sitting
    // on fake painted shelves".
    const RG = !!opts.realGoods;
    const KX0 = SX0 + 0.8, KX1 = SX1 - 5.0, kxc = (KX0 + KX1) / 2;
    if (!RG) {
      bx("glow", kxc, fy + 1.05, IZ1 - 0.4, KX1 - KX0, 2.1, 0.8, C.inDark);
      quad("sign", kxc, fy + 1.05, IZ1 - 0.805, KX1 - KX0 - 0.2, 1.95, "nz", [1, 1, 1], uvRect(R.cooler));
      solid(KX0, KX1, IZ1 - 0.8, IZ1, 0, fy + 2.1);
    }
    // two gondola runs (bare, for a caller with no shop floor)
    const gz = SZ0 + 2.15, GX0 = SX0 + 0.9, GX1 = SX1 - 4.0, gL = (GX1 - GX0 - 0.9) / 2;
    if (!RG) [[GX0, GX0 + gL], [GX1 - gL, GX1]].forEach(function (run) {
      const g0 = run[0], g1 = run[1], gc = (g0 + g1) / 2, gl2 = g1 - g0;
      bx("glow", gc, fy + 0.8, gz, gl2, 1.6, 0.06, C.gondola);
      bx("glow", gc, fy + 0.07, gz, gl2, 0.14, 0.8, C.inDark);
      if (!LITE) for (const sd of [-1, 1]) for (let k = 0; k < 3; k++)
        bx("glow", gc, fy + 0.5 + k * 0.38, gz + sd * 0.2, gl2 - 0.04, 0.025, 0.38, C.gondola);
      bx("glow", gc, fy + 1.6, gz, gl2 + 0.02, 0.03, 0.12, C.inDark);
      solid(g0, g1, gz - 0.4, gz + 0.4, 0, fy + 1.6);
    });
    // the counter, and THE REGISTER on it: a POS built like one (the cash
    // drawer, the stem, the screen turned to the clerk, the receipt printer),
    // facing the clerk's side (+x). It was a dark cube and a cyan square.
    const CTX = SX1 - 2.6, CTZ = SZ0 + 2.1, CTOP = fy + 1.04, RZ = SZ0 + 1.4;
    bx("glow", CTX, fy + 0.5, CTZ, 0.8, 1.0, 3.0, C.counter);
    bx("glow", CTX, fy + 1.02, CTZ, 0.9, 0.04, 3.1, C.inWall);
    bx("glow", CTX + 0.02, CTOP + 0.05, RZ, 0.4, 0.1, 0.42, C.inDark);                     // cash drawer
    bx("glow", CTX + 0.02, CTOP + 0.103, RZ, 0.3, 0.006, 0.36, lin(0x3a3e44, 0.55));       // drawer lid seam
    bx("glow", CTX + 0.15, CTOP + 0.19, RZ, 0.05, 0.18, 0.05, lin(0x3a3e44, 0.55));       // stem
    bx("glow", CTX + 0.15, CTOP + 0.38, RZ, 0.035, 0.25, 0.36, lin(0x1d1f22, 0.55));      // screen housing
    bx("glow", CTX + 0.168, CTOP + 0.38, RZ, 0.016, 0.2, 0.31, [0.38, 0.58, 0.66]);        // the screen, to the clerk
    bx("glow", CTX + 0.08, CTOP + 0.065, RZ + 0.34, 0.2, 0.13, 0.15, lin(0x34383e, 0.55));  // receipt printer
    bx("glow", CTX + 0.0, CTOP + 0.132, RZ + 0.34, 0.06, 0.004, 0.08, lin(0xf4f2ea, 0.62)); // paper curl
    // the back bar behind the clerk: bare boards (nothing painted on them)
    bx("glow", SX1 - 0.6, fy + 1.3, SZ0 + 2.4, 0.2, 2.2, 3.4, C.inDark);
    for (let k = 0; k < 4; k++) bx("glow", SX1 - 0.82, fy + 0.85 + k * 0.36, SZ0 + 2.4, 0.26, 0.025, 3.3, C.gondola);
    solid(SX1 - 3.0, SX1 - 2.2, SZ0 + 0.6, SZ0 + 3.6, 0, fy + 1.05);
    solid(SX1 - 0.9, SX1 - 0.5, SZ0 + 0.7, SZ0 + 4.1, 0, fy + 2.4);

    if (late()) yield 0;
    // ---- ICE merchandiser, PROPANE cage, AIR machine, dumpster --------------
    bx("solid", SX0 + 1.0, fy + 0.62, SZ0 - 0.45, 1.6, 1.24, 0.75, C.iceWhite);
    bx("solid", SX0 + 1.0, fy + 1.27, SZ0 - 0.45, 1.64, 0.06, 0.79, C.blue);
    quad("label", SX0 + 1.0, fy + 0.8, SZ0 - 0.83, 1.0, 0.5, "nz", [1, 1, 1], uvRect(R.ice));
    solid(SX0 + 0.2, SX0 + 1.8, SZ0 - 0.85, SZ0 - 0.05, 0, fy + 1.3);
    // propane cage against the store's right wall (the full lot has room)
    if (FULL) {
      const px0 = 2.6, px1 = 4.4, pz0 = 8.2, pz1 = 11.0, ph = 1.9;
      [[px0, pz0], [px1, pz0], [px0, pz1], [px1, pz1]].forEach(function (p) { bx("solid", p[0], deck + ph / 2, p[1], 0.06, ph, 0.06, C.steel); });
      for (const y of [0.05, 0.95, ph]) {
        bx("solid", (px0 + px1) / 2, deck + y, pz0, px1 - px0, 0.04, 0.04, C.steel);
        bx("solid", (px0 + px1) / 2, deck + y, pz1, px1 - px0, 0.04, 0.04, C.steel);
        bx("solid", px1, deck + y, (pz0 + pz1) / 2, 0.04, 0.04, pz1 - pz0, C.steel);
      }
      for (let i = 0; !LITE && i < 9; i++) bx("solid", px1, deck + ph / 2, pz0 + (i + 0.5) * (pz1 - pz0) / 9, 0.02, ph, 0.02, C.steel);
      for (let i = 0; !LITE && i < 4; i++) {
        bx("solid", px0 + (i + 0.5) * (px1 - px0) / 4, deck + ph / 2, pz0, 0.02, ph, 0.02, C.steel);
        bx("solid", px0 + (i + 0.5) * (px1 - px0) / 4, deck + ph / 2, pz1, 0.02, ph, 0.02, C.steel);
      }
      for (const y of [0.06, 1.01]) bx("solid", (px0 + px1) / 2, deck + y, (pz0 + pz1) / 2, px1 - px0, 0.04, pz1 - pz0, C.steel);      // (a floor and a shelf: the upper bottles stood on nothing)
      for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        const tx = px0 + 0.5 + j * 0.8, tz = pz0 + 0.55 + i * 0.85, ty = deck + 0.08 + r * 0.95;
        cy("solid", tx, ty + 0.3, tz, 0.15, 0.15, 0.6, C.tank, 10);
        cy("solid", tx, ty + 0.66, tz, 0.07, 0.07, 0.14, C.steel, 8);
      }
      bx("solid", (px0 + px1) / 2, deck + ph / 2, pz0 + 0.02, px1 - px0, 0.02, 0.02, C.steel);
      quad("label", px1 + 0.03, deck + ph + 0.25, (pz0 + pz1) / 2, 1.5, 0.38, "px", [1, 1, 1], uvRect(R.propane));
      bx("solid", (px0 + px1) / 2, deck + ph + 0.02, (pz0 + pz1) / 2, px1 - px0, 0.04, pz1 - pz0, C.steel);
      solid(px0, px1, pz0, pz1, 0, deck + ph);
    }
    // air / water machine on its own pad with bollards
    if (FULL) {
      const ax = 9.8, az = 3.2;
      bx("solid", ax, deck + 0.05, az, 1.4, 0.1, 1.0, C.island);
      bx("solid", ax, deck + 0.5, az + 0.15, 0.12, 0.8, 0.12, C.steel);
      bx("solid", ax, deck + 1.25, az + 0.15, 0.62, 0.9, 0.42, C.red);
      quad("label", ax, deck + 1.45, az - 0.065, 0.46, 0.23, "nz", [1, 1, 1], uvRect(R.air));
      bx("solid", ax, deck + 1.1, az - 0.07, 0.3, 0.2, 0.02, C.bezel);
      const tor = new THREE.TorusGeometry(0.17, 0.018, 5, 18); tor.rotateY(Math.PI / 2); tor.translate(ax + 0.34, deck + 1.15, az + 0.15);
      put("solid", tor, C.black);
      bollard(ax - 0.75, az - 0.75); bollard(ax + 0.75, az - 0.75);
      solid(ax - 0.35, ax + 0.35, az - 0.1, az + 0.4, 0, deck + 1.7);
    }
    // dumpster in a block enclosure behind the canopy side
    if (FULL) {
      const dx = 8.8, dz = 10.6;
      bx("solid", dx, deck + 0.9, dz + 1.2, 3.4, 1.8, 0.2, C.stuccoDk);
      bx("solid", dx - 1.6, deck + 0.9, dz, 0.2, 1.8, 2.4, C.stuccoDk);
      bx("solid", dx + 1.6, deck + 0.9, dz, 0.2, 1.8, 2.4, C.stuccoDk);
      bx("solid", dx, deck + 0.65, dz + 0.2, 2.4, 1.2, 1.4, C.dump);
      bx("solid", dx, deck + 1.3, dz + 0.1, 2.5, 0.08, 1.55, C.black);
      solid(dx - 1.7, dx + 1.7, dz - 0.6, dz + 1.3, 0, deck + 1.8);
    }

    if (late()) yield 0;
    // ---- PAINT: parking stalls + wheel stops in front of the store ----------
    const WHITE = uvRect(R.white);
    for (let i = 0; FULL && i <= 4; i++) {
      const x = SX0 + 0.6 + i * 2.9;
      quad("decal", x, deck + 0.003, SZ0 - 4.15, 0.1, 4.6, "up", C.paintW, WHITE);
      if (i < 4) {
        bx("solid", x + 1.45, deck + 0.06, SZ0 - 2.3, 1.8, 0.12, 0.2, C.curb);
        solid(x + 0.55, x + 2.35, SZ0 - 2.4, SZ0 - 2.2, 0, deck + 0.12, true);
      }
    }
    // stop line at the canopy exit + direction lines along the islands
    quad("decal", 0, deck + 0.003, CZ0 - 0.7, Math.min(5.0, cw - 1), 0.3, "up", C.paintW, WHITE);
    ISL.forEach(function (ix) { quad("decal", ix, deck + 0.003, pzc, 1.7, pLen + 0.8, "up", C.paintY, WHITE); });

    if (late()) yield 0;
    // ---- PRICE PYLON at the front corner --------------------------------------
    {
      const px = -W2 + 1.4, pz = -D2 + 1.2, PH = FULL ? 6.4 : 5.2;
      bx("solid", px, deck + 0.3, pz, 1.7, 0.6, 0.9, C.stuccoDk);
      bx("solid", px, deck + 0.6 + (PH - 3.2) / 2, pz, 0.34, PH - 3.2, 0.5, C.clad);
      bx("solid", px, deck + PH - 1.4, pz, 0.36, 2.9, 2.5, C.clad);
      bx("solid", px, deck + PH + 0.12, pz, 0.46, 0.24, 2.6, C.stripe);
      quad("sign", px + 0.205, deck + PH - 1.4, pz, 2.3, 2.7, "px", [1, 1, 1], uvRect(R.price));
      quad("sign", px - 0.205, deck + PH - 1.4, pz, 2.3, 2.7, "nx", [1, 1, 1], uvRect(R.price));
      solid(px - 0.85, px + 0.85, pz - 0.45, pz + 0.45, 0, deck + PH);
    }

    if (late()) yield 0;
    // ---- NIGHT: light pools on the concrete ----------------------------------
    const pools = [];
    { const g = new THREE.PlaneGeometry(cw + 5, cd + 5); g.rotateX(-Math.PI / 2); g.translate(ccx, deck + 0.01, ccz); pools.push(g); }
    { const g = new THREE.PlaneGeometry(sw + 2, 4.6); g.rotateX(-Math.PI / 2); g.translate(sxc, deck + 0.01, SZ0 - 2.0); pools.push(g); }

    if (late()) yield 0;
    // ---- build the meshes ----------------------------------------------------
    const BGU = THREE.BufferGeometryUtils;
    const matForKey = {
      solid: m.solid, canopy: m.solid, pumps: m.solid,
      glow: m.glow, canopyGlow: m.glow,
      sign: m.sign, pumpsSign: m.sign,
      label: m.label, decal: m.decal, slab: m.slab,
    };
    let ref = null;
    const builtMeshes = {};
    if (CBZ.facadeOpenings) CBZ.facadeOpenings.apartGeos(Object.keys(acc).map(function (k) { return k === "decal" || k === "slab" ? null : acc[k]; }), false);      // (no box's face in the plane of another's)
    if (late()) yield 0;
    for (const key of Object.keys(acc)) {
      if (late()) yield 0;
      const geo = BGU.mergeBufferGeometries(acc[key], false);
      acc[key].forEach(function (g) { g.dispose(); }); acc[key].length = 0;      // (the station's record holds this room by its toWorld: the pieces stayed with it, a hundred of them, as long as the country)
      geo.computeBoundingSphere();
      if (CBZ.gpuOnlyAttrs && !geo._shared) CBZ.gpuOnlyAttrs(geo, ["normal", "color"]);
      const mesh = new THREE.Mesh(geo, matForKey[key] || m.solid);
      mesh.name = "fuel-" + key;
      mesh.userData.fuelStation = true;               // batch.js: keep identity
      mesh.castShadow = key === "solid" || key === "canopy" || key === "pumps";
      mesh.receiveShadow = key === "solid" || key === "canopy" || key === "pumps" || key === "slab" || key === "label";
      if (key === "decal") mesh.renderOrder = 1;
      group.add(mesh);
      builtMeshes[key] = mesh;
      if (key === "solid") ref = mesh;
    }
    let glassMesh = null;
    if (gl.length) {
      glassMesh = new THREE.Mesh(BGU.mergeBufferGeometries(gl, false), m.glass);
      gl.forEach(function (g) { g.dispose(); });
      glassMesh.name = "fuel-glass"; glassMesh.renderOrder = 2; glassMesh.userData.fuelStation = true;
      group.add(glassMesh);
      if (opts.onGlass) {
        const c = toW(sxc, SZ0 + 0.1);
        opts.onGlass(glassMesh, c[0], oy + (GY0 + GY1) / 2, c[1], sw / 2);
      }
    }
    const poolMesh = new THREE.Mesh(BGU.mergeBufferGeometries(pools, false), m.pool);
    pools.forEach(function (g) { g.dispose(); });
    poolMesh.name = "fuel-lightpool"; poolMesh.renderOrder = 1; poolMesh.userData.fuelStation = true;
    group.add(poolMesh);
    group.updateMatrixWorld(true);
    // Register solid walls, pumps & canopy in CBZ.losBlockers so bullets hit dispensers & walls cleanly
    if (CBZ.losBlockers) {
      for (const k of ["solid", "pumps", "canopy"]) {
        const bm = builtMeshes[k];
        if (!bm) continue;
        if (CBZ.losAdd) CBZ.losAdd(bm);
        else if (CBZ.losBlockers.indexOf(bm) < 0) CBZ.losBlockers.push(bm);
      }
    }

    if (late()) yield 0;
    // ---- colliders -------------------------------------------------------------
    const colliders = opts.colliders || CBZ.colliders;
    if (colliders) cols.forEach(function (c) {
      const rec = { minX: c.a.x0, maxX: c.a.x1, minZ: c.a.z0, maxZ: c.a.z1, ref: ref, y0: c.y0, y1: c.y1 };
      if (c.noCam) rec.noCam = true;
      if (c.kind && CBZ.standing) CBZ.standing.mark(rec, c.kind, c.how);
      colliders.push(rec);
    });
    if (pads.length) {
      const plats = opts.platforms || (CBZ.platforms = CBZ.platforms || []);
      for (let i = 0; i < pads.length; i++) plats.push(pads[i]);
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }

    // where the shop's door is and where its clerk stands (behind the
    // counter, facing the till), for a caller whose lot is a shop
    const dW = toW(DOORC, SZ0 - 1.6), vW = toW(SX1 - 1.7, SZ0 + 2.1);
    const cW = toW(ccx, ccz);
    const propW = FULL ? toW(3.5, 9.6) : null;
    const list = (CBZ.fuelStations = CBZ.fuelStations || []);
    // Prune stale detached stations from prior world builds
    for (let i = list.length - 1; i >= 0; i--) {
      if (!list[i] || !list[i].group || !list[i].group.parent) list.splice(i, 1);
    }
    const stationRec = {
      id: "fuelst:" + Math.round(ox) + ":" + Math.round(oz),
      group: group, x: ox, z: oz, y: oy, deckY: oy + deck, rotY: rotY, full: FULL, w2: W2, d2: D2,
      name: opts.brand || "Pump & Go Fuel",
      pumps: pumpRecs,
      propane: propW ? { x: propW[0], z: propW[1], y: oy + deck + 0.8, lx: 3.5, lz: 9.6, hp: 22, destroyed: false } : null,
      canopyCenter: { x: cW[0], z: cW[1], y: oy + deck + CH, lx: ccx, lz: ccz, w: cw, d: cd, h: CH },
      meshes: Object.assign({ glass: glassMesh, pool: poolMesh }, builtMeshes),
      destroyed: false, detonateQueued: false,
      door: { x: dW[0], z: dW[1], nx: -sn, nz: -cs },
      vendor: { x: vW[0], z: vW[1], face: Math.atan2(-cs, sn) },
    };
    for (const p of pumpRecs) p.station = stationRec;
    list.push(stationRec);
    // THE SHOP FLOOR, for a caller that stocks it (city/storegoods.js
    // CBZ.storeGoodsStation) and keeps a safe behind the counter (city/bank.js
    // CBZ.cityStoreSafe): the room, the counter, the safe's corner, all
    // station-local (the group's own frame)
    const shopFloor = {
      group: group, x0: IX0, x1: IX1, z0: IZ0, z1: IZ1, fy: fy, wall: WALL, gy: oy,
      counter: { x: CTX, z: CTZ, w: 0.8, d: 3.0 },
      register: { x: CTX + 0.02, y: CTOP + 0.1, z: RZ },
      drawer: (function () {
        const w = toW(CTX + 0.22, RZ);
        return { x: w[0], y: oy + CTOP + 0.05, z: w[1], outX: cs, outZ: -sn, width: 0.42, height: 0.10, depth: 0.36 };
      })(),
      // under the counter at its far end from the till, its door on the
      // clerk's side (it stood against the back wall in the clerk's corner,
      // facing the glass front and the forecourt, and in the way into the
      // clerk's aisle)
      safe: { lx: CTX + 0.13, lz: CTZ + 0.95, yaw: Math.PI / 2 },
      toWorld: function (lx, lz) { const w = toW(lx, lz); return { x: w[0], z: w[1] }; },
    };
    stationRec.shopFloor = shopFloor;
    return { group: group, footprint: aabbW(-W2, W2, -D2, D2), deckY: oy + deck, toWorld: toW,
      door: stationRec.door, vendor: stationRec.vendor, stationRec: stationRec, shopFloor: shopFloor };
  };
  CBZ.FUEL_STATION_SIZE = { frontage: W2F * 2, depth: D2F * 2 };
  CBZ.FUEL_STATION_MIN = { frontage: 12, depth: 14 };
})();
