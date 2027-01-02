/* ============================================================
   city/motel.js — THE MOTEL (CBZ.cityMotel) and the kit its rooms are
   built from (CBZ.motelKit).

   OWNER (2026-12-05): the hitman "wakes in a motel room" and the city had
   no motel. The room was a free-standing hut (own foundation, own roof, a
   window, a wall cooler) dropped on the first clear patch by the door of
   the first house or tower, which in the booted city is the empty ground
   floor of a ten-storey block: a house standing inside a hall, its door
   opening on the hall, a bathroom door on the back wall with nothing
   behind it, no neighbours, no office, no sign, no parking.

   So the city has a motel: an L of rooms round a parking court on a block
   of its own, its court open to the street the block's driveway is cut on.
   Numbered doors on a covered walk, a window and a cooler by each, an
   office on the street corner (counter, key board, the clerk's side behind
   it), a breezeway with the ice chest and a soda machine, the laundry and
   linen in the corner, a sign at the driveway, MOTEL on the eave, bays
   with wheel stops, a few cars. Every room is furnished (the bed, the
   dresser and its set, the table under the window, a real bathroom behind
   a real door, the vanity and the open closet); the hitman's
   (city/hitman_room.js) is one of them, second or third along the back wing.

   THIS FILE
     the kit      textures, materials, the merged-mesh batcher and the
                  geometry helpers (they were city/hitman_room.js's own; the
                  room and the motel are built from one set), the unit plan
                  (U, LAY) and the three builders every room is made by
     the motel    build(site): the wings, the office, the court
     the site     CBZ.cityMotelClaim (the city generator's call),
                  CBZ.cityMotelEnsure (open ground, when the city rolled no
                  block for it) and CBZ.cityMotelStand (a motel on a site its
                  caller picked: Frontier has one in every town and more on
                  the highway, streamed like any town parcel)

   A MOTEL IS A BUSINESS (2026-12-21). Its lot carries a real trade
   ("motel": city/shops.js keeps its till, city/peds.js posts its clerk
   behind the counter, city/racket.js can lean on it), and two of its rooms
   are LET: built whole behind a door that opens (city/lodging.js rents you
   one; a thief on the run holes up in the other, city/chase.js). The rest
   stay what they were: shut doors, drawn curtains, a lit window.

   Everything static is merged per material (about 40 draw calls for the
   whole motel, rooms next door included). No lights are added: lamps,
   signs and the walk's ceiling lights are emissive.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;

  /* ---------------- small reads ------------------------------------------ */
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ================================================================
     TEXTURES — canvas-painted, metric-tiled, sRGB-decoded (core/renderer.js
     outputs sRGB; an sRGB canvas uploaded LINEAR reads washed out).
     ================================================================ */
  function aniso() {
    try { return Math.min(8, CBZ.renderer && CBZ.renderer.capabilities ? CBZ.renderer.capabilities.getMaxAnisotropy() : 1); } catch (e) { return 1; }
  }
  function cv(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function speckle(cc, w, h, seed, n, dark, light, size) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = r() * h, s = (size || 1.6) * (0.5 + r());
      cc.fillStyle = r() < 0.5 ? dark : light;
      cc.fillRect(x, y, s, s);
    }
  }
  function lazyTileTex(name, w, h, paint, tile, opts) {
    const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
    const maxSide = phone ? 512 : 2048;
    const sc = Math.max(w, h) > maxSide ? (maxSide / Math.max(w, h)) : 1;
    const dw = sc < 1 ? Math.max(1, Math.round(w * sc)) : w;
    const dh = sc < 1 ? Math.max(1, Math.round(h * sc)) : h;
    const run = sc < 1
      ? function (cc) { cc.save(); cc.scale(dw / w, dh / h); paint(cc); cc.restore(); }
      : paint;
    let t;
    if (CBZ.lazyCanvasTexture) {
      t = CBZ.lazyCanvasTexture(dw, dh, run, { name: "hm-" + name });
    } else {
      const c = cv(dw, dh);
      run(c.getContext("2d"));
      t = new THREE.CanvasTexture(c);
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    }
    if (tile !== false) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (typeof tile === "number") t.repeat.set(1 / (tile || 1), 1 / ((opts && opts.tileV) || tile || 1));
    }
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    if (!(opts && opts.noAniso)) t.anisotropy = aniso();
    t._shared = true;
    return t;
  }
  function paperTex(c, freeAfter) {
    let src = c;
    const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
    if (phone && src && (src.width > 512 || src.height > 512)) {
      const sc = 512 / Math.max(src.width, src.height);
      const dw = Math.max(1, Math.round(src.width * sc)), dh = Math.max(1, Math.round(src.height * sc));
      const tmp = cv(dw, dh);
      const tctx = tmp.getContext("2d");
      if (tctx) tctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, dw, dh);
      src = tmp;
    }
    const t = new THREE.CanvasTexture(src);
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso();
    t.minFilter = THREE.LinearMipmapLinearFilter || t.minFilter;
    if (freeAfter && CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    return t;
  }
  function drawWalnut(cc) {
    cc.fillStyle = "#4b3120"; cc.fillRect(0, 0, 256, 256);
    const r = rng(55);
    for (let i = 0; i < 80; i++) {
      const y = r() * 256; cc.strokeStyle = "rgba(20,10,4," + (0.06 + r() * 0.14).toFixed(3) + ")"; cc.lineWidth = 0.6 + r() * 2;
      cc.beginPath(); cc.moveTo(0, y); for (let x = 0; x <= 256; x += 32) cc.lineTo(x, y + Math.sin(x * 0.03 + i) * 2.5); cc.stroke();
    }
  }

  const PAINT = {
    carpet: function () {
      // the motel carpet: a dark plum ground, a small repeating lozenge in
      // teal and dull gold, worn pile noise. 0.5 m repeat.
      return lazyTileTex("carpet", 256, 256, function (cc) {
        cc.fillStyle = "#3a2a31"; cc.fillRect(0, 0, 256, 256);
        speckle(cc, 256, 256, 11, 9000, "rgba(0,0,0,.22)", "rgba(255,230,210,.06)", 1.2);
        for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
          const x = gx * 64 + (gy % 2 ? 32 : 0), y = gy * 64 + 32;
          cc.strokeStyle = "rgba(64,112,108,.75)"; cc.lineWidth = 3;
          cc.beginPath(); cc.moveTo(x, y - 18); cc.lineTo(x + 14, y); cc.lineTo(x, y + 18); cc.lineTo(x - 14, y); cc.closePath(); cc.stroke();
          cc.fillStyle = "rgba(170,132,64,.7)"; cc.beginPath(); cc.arc(x, y, 3.2, 0, 6.29); cc.fill();
          cc.fillStyle = "rgba(170,132,64,.35)";
          cc.fillRect(x - 32, y - 1, 10, 2); cc.fillRect(x + 22, y - 1, 10, 2);
        }
        speckle(cc, 256, 256, 12, 2600, "rgba(20,10,14,.35)", "rgba(120,90,100,.12)", 1);
      }, 0.55);
    },
    wallpaper: function () {
      // tired beige paper, a faint tone-on-tone stripe and a small damask dot
      return lazyTileTex("wallpaper", 256, 256, function (cc) {
        cc.fillStyle = "#c9b996"; cc.fillRect(0, 0, 256, 256);
        for (let x = 0; x < 256; x += 32) { cc.fillStyle = "rgba(120,96,60,.08)"; cc.fillRect(x, 0, 12, 256); }
        for (let y = 16; y < 256; y += 32) for (let x = 22; x < 256; x += 32) {
          cc.fillStyle = "rgba(140,110,70,.16)";
          cc.beginPath(); cc.ellipse(x, y + ((x / 32) % 2 ? 16 : 0), 3, 5, 0, 0, 6.29); cc.fill();
        }
        speckle(cc, 256, 256, 21, 5000, "rgba(90,70,40,.06)", "rgba(255,250,235,.05)", 1.4);
        const gr = cc.createLinearGradient(0, 0, 0, 256);
        gr.addColorStop(0, "rgba(90,70,40,.05)"); gr.addColorStop(1, "rgba(90,70,40,0)");
        cc.fillStyle = gr; cc.fillRect(0, 0, 256, 256);
      }, 0.53);
    },
    stucco: function () {
      return lazyTileTex("stucco", 256, 256, function (cc) {
        cc.fillStyle = "#d4c4a4"; cc.fillRect(0, 0, 256, 256);
        speckle(cc, 256, 256, 31, 14000, "rgba(80,64,40,.16)", "rgba(255,248,230,.22)", 1.5);
        speckle(cc, 256, 256, 32, 400, "rgba(80,64,40,.12)", "rgba(255,248,230,.12)", 5);
      }, 1.3);
    },
    ceiling: function () {
      return lazyTileTex("ceiling", 128, 128, function (cc) {
        cc.fillStyle = "#e3ddd0"; cc.fillRect(0, 0, 128, 128);
        speckle(cc, 128, 128, 41, 3000, "rgba(90,80,60,.12)", "rgba(255,255,255,.3)", 1.3);
      }, 0.7);
    },
    wood: function (base, streak, seed) {
      return lazyTileTex("wood-" + (seed || 51), 256, 256, function (cc) {
        cc.fillStyle = base; cc.fillRect(0, 0, 256, 256);
        const r = rng(seed || 51);
        for (let i = 0; i < 90; i++) {
          const y = r() * 256, a = 0.05 + r() * 0.12;
          cc.strokeStyle = streak.replace("A", a.toFixed(3)); cc.lineWidth = 0.6 + r() * 2.2;
          cc.beginPath(); cc.moveTo(0, y);
          for (let x = 0; x <= 256; x += 32) cc.lineTo(x, y + Math.sin(x * 0.03 + i) * (1.5 + r() * 3));
          cc.stroke();
        }
        speckle(cc, 256, 256, (seed || 51) + 1, 1500, "rgba(0,0,0,.08)", "rgba(255,240,220,.05)", 1);
      }, 0.9);
    },
    walnut: function () {
      return lazyTileTex("walnut", 256, 256, drawWalnut, 0.9);
    },
    bedspread: function () {
      // a quilted burgundy spread: stitched diamond grid, a paler medallion
      return lazyTileTex("bedspread", 256, 256, function (cc) {
        cc.fillStyle = "#6a2330"; cc.fillRect(0, 0, 256, 256);
        speckle(cc, 256, 256, 61, 6000, "rgba(0,0,0,.14)", "rgba(255,210,200,.06)", 1.3);
        cc.strokeStyle = "rgba(214,176,120,.55)"; cc.lineWidth = 1.5; cc.setLineDash([4, 3]);
        for (let k = -256; k < 512; k += 42) {
          cc.beginPath(); cc.moveTo(k, 0); cc.lineTo(k + 256, 256); cc.stroke();
          cc.beginPath(); cc.moveTo(k, 256); cc.lineTo(k + 256, 0); cc.stroke();
        }
        cc.setLineDash([]);
        for (let y = 0; y < 256; y += 84) for (let x = 0; x < 256; x += 84) {
          const cx = x + 42, cy = y + 42;
          cc.fillStyle = "rgba(205,160,110,.35)";
          for (let p = 0; p < 6; p++) { const a = p * 1.047; cc.beginPath(); cc.ellipse(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, 7, 3.5, a, 0, 6.29); cc.fill(); }
          cc.fillStyle = "rgba(60,90,70,.6)"; cc.beginPath(); cc.arc(cx, cy, 4, 0, 6.29); cc.fill();
        }
      }, 0.84);
    },
    linen: function () {
      return lazyTileTex("linen", 128, 128, function (cc) {
        cc.fillStyle = "#ece8df"; cc.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 128; i += 2) { cc.fillStyle = "rgba(120,110,90,.05)"; cc.fillRect(i, 0, 1, 128); cc.fillRect(0, i, 128, 1); }
      }, 0.25);
    },
    cork: function () {
      return lazyTileTex("cork", 256, 256, function (cc) {
        cc.fillStyle = "#a47748"; cc.fillRect(0, 0, 256, 256);
        speckle(cc, 256, 256, 71, 16000, "rgba(70,40,15,.35)", "rgba(230,190,140,.3)", 2);
        speckle(cc, 256, 256, 72, 900, "rgba(50,28,10,.45)", "rgba(210,170,120,.25)", 3.5);
        // pin holes from years of other people's paper
        const r = rng(73);
        for (let i = 0; i < 60; i++) { cc.fillStyle = "rgba(30,15,5,.55)"; cc.beginPath(); cc.arc(r() * 256, r() * 256, 0.9, 0, 6.29); cc.fill(); }
      }, 0.45);
    },
    foam: function () {
      // egg-crate case foam
      return lazyTileTex("foam", 128, 128, function (cc) {
        cc.fillStyle = "#26272a"; cc.fillRect(0, 0, 128, 128);
        for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) {
          const gr = cc.createRadialGradient(x + 8, y + 8, 1, x + 8, y + 8, 9);
          gr.addColorStop(0, "rgba(90,92,98,.55)"); gr.addColorStop(1, "rgba(0,0,0,.35)");
          cc.fillStyle = gr; cc.fillRect(x, y, 16, 16);
        }
        speckle(cc, 128, 128, 81, 1500, "rgba(0,0,0,.25)", "rgba(120,120,130,.12)", 1);
      }, 0.12);
    },
    concrete: function () {
      return lazyTileTex("concrete", 128, 128, function (cc) {
        cc.fillStyle = "#8d8980"; cc.fillRect(0, 0, 128, 128);
        speckle(cc, 128, 128, 91, 4000, "rgba(40,40,40,.2)", "rgba(255,255,255,.12)", 1.4);
      }, 1.0);
    },
    roof: function () {
      return lazyTileTex("roof", 128, 128, function (cc) {
        cc.fillStyle = "#3d3b38"; cc.fillRect(0, 0, 128, 128);
        speckle(cc, 128, 128, 101, 5000, "rgba(0,0,0,.3)", "rgba(190,180,160,.25)", 1.6);
      }, 0.8);
    },
    blinds: function () {
      // horizontal slats with thin gaps (alphaTest cuts the gaps)
      return lazyTileTex("blinds", 64, 256, function (cc) {
        cc.clearRect(0, 0, 64, 256);
        for (let y = 0; y < 256; y += 16) {
          const gr = cc.createLinearGradient(0, y, 0, y + 13);
          gr.addColorStop(0, "#f2eee4"); gr.addColorStop(0.55, "#ddd6c6"); gr.addColorStop(1, "#b9b09c");
          cc.fillStyle = gr; cc.fillRect(0, y, 64, 13);
        }
      }, 1, { noAniso: true });
    },
    stripes: function () {
      // sunlight through the blinds: soft warm bars on a black ground (additive)
      return lazyTileTex("stripes", 128, 256, function (cc) {
        cc.fillStyle = "#000"; cc.fillRect(0, 0, 128, 256);
        for (let y = 0; y < 256; y += 21) {
          const gr = cc.createLinearGradient(0, y, 0, y + 9);
          gr.addColorStop(0, "rgba(255,226,170,0)"); gr.addColorStop(0.5, "rgba(255,226,170,1)"); gr.addColorStop(1, "rgba(255,226,170,0)");
          cc.fillStyle = gr; cc.fillRect(0, y, 128, 9);
        }
        const edge = cc.createLinearGradient(0, 0, 128, 0);
        edge.addColorStop(0, "rgba(0,0,0,1)"); edge.addColorStop(0.12, "rgba(0,0,0,0)"); edge.addColorStop(0.88, "rgba(0,0,0,0)"); edge.addColorStop(1, "rgba(0,0,0,1)");
        cc.fillStyle = edge; cc.fillRect(0, 0, 128, 256);
      }, false, { noAniso: true });
    },
    kraft: function () {
      return lazyTileTex("kraft", 128, 128, function (cc) {
        cc.fillStyle = "#a9814f"; cc.fillRect(0, 0, 128, 128);
        speckle(cc, 128, 128, 111, 2500, "rgba(60,40,20,.2)", "rgba(240,210,160,.15)", 1.3);
      }, 0.3);
    },
    dresserFace: function () {
      // walnut veneer with three drawer seams per 0.26 m and brass pulls
      return lazyTileTex("dresser", 256, 256, function (cc) {
        drawWalnut(cc);
        for (let y = 0; y < 256; y += 85) { cc.fillStyle = "rgba(10,5,2,.8)"; cc.fillRect(0, y, 256, 3); }
        for (let y = 42; y < 256; y += 85) for (let x = 64; x < 256; x += 128) {
          cc.fillStyle = "#b08a45"; cc.fillRect(x - 14, y - 2, 28, 5);
          cc.fillStyle = "rgba(255,240,200,.5)"; cc.fillRect(x - 14, y - 2, 28, 1.5);
        }
      }, false);
    },
    /* ---- the motel's own surfaces ---- */
    brick: function () {
      // running bond, 21.5 x 6.5 cm bricks on 1 cm joints: 4 bricks x 8 courses per tile (0.9 x 0.6 m)
      return lazyTileTex("brick", 256, 256, function (cc) {
        cc.fillStyle = "#b9b1a2"; cc.fillRect(0, 0, 256, 256);
        const r = rng(131);
        const tones = ["#8f4a38", "#96513c", "#87432f", "#9c5a44", "#7d3f2f", "#a3604a"];
        for (let row = 0; row < 8; row++) {
          const off = (row % 2) * 32;
          for (let k = -1; k < 4; k++) {
            const x = k * 64 + off + 1.5, y = row * 32 + 1.5;
            cc.fillStyle = tones[(r() * tones.length) | 0];
            cc.fillRect(x, y, 61, 29);
            cc.fillStyle = "rgba(255,230,200,.07)"; cc.fillRect(x, y, 61, 3);
            cc.fillStyle = "rgba(0,0,0,.14)"; cc.fillRect(x, y + 26, 61, 3);
          }
        }
        speckle(cc, 256, 256, 132, 5000, "rgba(40,20,10,.16)", "rgba(255,225,200,.10)", 1.5);
      }, 0.9, { tileV: 0.6 });
    },
    curtain: function () {
      // a lined motel curtain: a muted gold weave with a darker vertical stripe every 12 cm
      return lazyTileTex("curtain", 128, 128, function (cc) {
        cc.fillStyle = "#a88b55"; cc.fillRect(0, 0, 128, 128);
        for (let x = 0; x < 128; x += 32) { cc.fillStyle = "rgba(70,48,22,.35)"; cc.fillRect(x + 4, 0, 7, 128); cc.fillStyle = "rgba(255,235,190,.14)"; cc.fillRect(x + 18, 0, 5, 128); }
        for (let i = 0; i < 128; i += 2) { cc.fillStyle = "rgba(60,40,20,.07)"; cc.fillRect(0, i, 128, 1); }
        speckle(cc, 128, 128, 141, 1800, "rgba(50,30,10,.10)", "rgba(255,240,200,.08)", 1.2);
      }, 0.48);
    },
    bathFloor: function () {
      // 5 cm mosaic in two sea greens with a white every so often, dark grout
      return lazyTileTex("bathfloor", 256, 256, function (cc) {
        cc.fillStyle = "#55534e"; cc.fillRect(0, 0, 256, 256);
        const r = rng(151);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const v = r();
          cc.fillStyle = v < 0.3 ? "#6f8f92" : v < 0.42 ? "#d9d5c9" : "#9fb5b3";
          cc.fillRect(x * 32 + 1.5, y * 32 + 1.5, 29, 29);
        }
        speckle(cc, 256, 256, 152, 2500, "rgba(60,55,45,.10)", "rgba(255,255,255,.10)", 1.3);
      }, 0.4);
    },
    wallTile: function () {
      // 10 cm glazed wall tile, the seafoam green of its decade
      return lazyTileTex("walltile", 256, 256, function (cc) {
        cc.fillStyle = "#e4e0d4"; cc.fillRect(0, 0, 256, 256);
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
          const gr = cc.createLinearGradient(x * 64, y * 64, x * 64 + 64, y * 64 + 64);
          gr.addColorStop(0, "#a8cbbd"); gr.addColorStop(1, "#8fb7a8");
          cc.fillStyle = gr; cc.fillRect(x * 64 + 1.5, y * 64 + 1.5, 61, 61);
        }
      }, 0.4);
    },
    vinyl: function () {
      // the office floor: 30 cm vinyl tile, two tones
      return lazyTileTex("vinyl", 256, 256, function (cc) {
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
          cc.fillStyle = (x + y) % 2 ? "#b9ad92" : "#8e7f66"; cc.fillRect(x * 128, y * 128, 128, 128);
        }
        cc.strokeStyle = "rgba(40,30,20,.35)"; cc.lineWidth = 1.5;
        cc.strokeRect(0, 0, 128, 128); cc.strokeRect(128, 128, 128, 128); cc.strokeRect(128, 0, 128, 128); cc.strokeRect(0, 128, 128, 128);
        speckle(cc, 256, 256, 161, 9000, "rgba(40,30,20,.12)", "rgba(255,245,225,.10)", 1.6);
      }, 0.6);
    },
    hedge: function () {
      return lazyTileTex("hedge", 128, 128, function (cc) {
        cc.fillStyle = "#2f4f2a"; cc.fillRect(0, 0, 128, 128);
        const r = rng(171);
        for (let i = 0; i < 900; i++) {
          cc.fillStyle = ["#3d6a33", "#274322", "#4a7a3c", "#1f361c", "#557f3f"][(r() * 5) | 0];
          const x = r() * 128, y = r() * 128, s = 2 + r() * 4;
          cc.beginPath(); cc.ellipse(x, y, s, s * 0.55, r() * 3.14, 0, 6.29); cc.fill();
        }
      }, 0.5);
    },
    mulch: function () {
      return lazyTileTex("mulch", 128, 128, function (cc) {
        cc.fillStyle = "#4a3526"; cc.fillRect(0, 0, 128, 128);
        const r = rng(181);
        for (let i = 0; i < 700; i++) {
          cc.fillStyle = ["#5c4330", "#3a281b", "#6b4f38", "#2e2016"][(r() * 4) | 0];
          cc.save(); cc.translate(r() * 128, r() * 128); cc.rotate(r() * 3.14); cc.fillRect(-4, -1, 8, 2); cc.restore();
        }
      }, 0.6);
    },
    paintLine: function () {
      // worn white road paint
      return lazyTileTex("paintline", 64, 64, function (cc) {
        cc.fillStyle = "#d9d7cf"; cc.fillRect(0, 0, 64, 64);
        speckle(cc, 64, 64, 191, 500, "rgba(60,60,60,.35)", "rgba(255,255,255,.2)", 2.2);
      }, 0.5);
    },
    /* The room numbers and door plates: one 512 sheet, cells of 128 x 64
       (a plaque is 2:1). CELLS says which cell a label is in. */
    plaques: function () {
      return lazyTileTex("plaques", 512, 512, function (cc) {
        cc.fillStyle = "#1c1d1f"; cc.fillRect(0, 0, 512, 512);
        cc.textAlign = "center"; cc.textBaseline = "middle";
        for (const key in CELLS) {
          const c = CELLS[key], x = c[0] * 128, y = c[1] * 64, w = (c[2] || 1) * 128;
          cc.fillStyle = "#23262a"; cc.fillRect(x, y, w, 64);
          cc.strokeStyle = "#b9965a"; cc.lineWidth = 3; cc.strokeRect(x + 4, y + 4, w - 8, 56);
          cc.fillStyle = "#e9dcbb";
          let fs = key.length <= 2 ? 46 : 26;
          do { cc.font = "700 " + fs + "px 'Helvetica Neue', Helvetica, Arial, sans-serif"; fs -= 2; } while (cc.measureText(key).width > w - 22 && fs > 10);
          cc.fillText(key, x + w / 2, y + 34);
        }
      }, false);
    },
    signMotel: function () {
      // the pole sign's main face: MOTEL in cream on deep teal, a salmon band under it with the name
      return lazyTileTex("sign-motel", 1024, 512, function (cc) {
        cc.fillStyle = "#0f5f63"; cc.fillRect(0, 0, 1024, 512);
        cc.fillStyle = "#0b4b4f"; for (let x = 0; x < 1024; x += 16) cc.fillRect(x, 0, 6, 512);
        cc.strokeStyle = "#f3e7c9"; cc.lineWidth = 14; cc.strokeRect(22, 22, 980, 468);
        cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.font = "900 300px 'Helvetica Neue', Helvetica, Arial, sans-serif";
        cc.fillStyle = "rgba(0,0,0,.45)"; cc.fillText("MOTEL", 520, 208);
        cc.fillStyle = "#fbf1d6"; cc.fillText("MOTEL", 512, 198);
        cc.fillStyle = "#e0795f"; cc.fillRect(60, 360, 904, 96);
        cc.font = "700 62px 'Helvetica Neue', Helvetica, Arial, sans-serif";
        cc.fillStyle = "#fff6e2"; cc.fillText("HARBOR LIGHTS", 512, 410);
      }, false);
    },
    signVacancy: function () {
      return lazyTileTex("sign-vacancy", 512, 128, function (cc) {
        cc.fillStyle = "#16171a"; cc.fillRect(0, 0, 512, 128);
        cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.font = "800 84px 'Helvetica Neue', Helvetica, Arial, sans-serif";
        cc.shadowColor = "#ff5a3c"; cc.shadowBlur = 18;
        cc.fillStyle = "#ff6a4a"; cc.fillText("VACANCY", 256, 68);
        cc.shadowBlur = 0;
      }, false);
    },
    signBoard: function () {
      // the reader board: black letters slid onto white rails
      return lazyTileTex("sign-board", 512, 256, function (cc) {
        cc.fillStyle = "#ece8dc"; cc.fillRect(0, 0, 512, 256);
        cc.fillStyle = "rgba(0,0,0,.18)"; for (let y = 0; y < 256; y += 64) cc.fillRect(0, y + 60, 512, 4);
        cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.font = "800 44px 'Helvetica Neue', Helvetica, Arial, sans-serif";
        cc.fillStyle = "#17181a";
        ["COLOR TV · AIR COND", "WEEKLY RATES", "ICE · FREE PARKING", "NO PETS"].forEach(function (t, i) { cc.fillText(t, 256, 32 + i * 64); });
      }, false);
    },
    signOffice: function () {
      return lazyTileTex("sign-office", 512, 128, function (cc) {
        cc.fillStyle = "#0f5f63"; cc.fillRect(0, 0, 512, 128);
        cc.strokeStyle = "#f3e7c9"; cc.lineWidth = 8; cc.strokeRect(10, 10, 492, 108);
        cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.font = "900 80px 'Helvetica Neue', Helvetica, Arial, sans-serif";
        cc.fillStyle = "#fbf1d6"; cc.fillText("OFFICE", 256, 68);
      }, false);
    },
    signIce: function () {
      return lazyTileTex("sign-ice", 512, 128, function (cc) {
        cc.fillStyle = "#e9e5d8"; cc.fillRect(0, 0, 512, 128);
        cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.font = "900 70px 'Helvetica Neue', Helvetica, Arial, sans-serif";
        cc.fillStyle = "#1f5f8a"; cc.fillText("ICE · VENDING", 256, 68);
      }, false);
    },
    /* The fronts of the three machines in the breezeway, one sheet:
       left third the soda machine's lit panel, middle the snack machine's
       keypad column, right the ice chest's door lettering. */
    machines: function () {
      return lazyTileTex("machines", 512, 512, function (cc) {
        // soda front (0..192): a lit panel, a column of selection buttons
        const gr = cc.createLinearGradient(0, 0, 0, 512);
        gr.addColorStop(0, "#c8242c"); gr.addColorStop(1, "#8d141b");
        cc.fillStyle = gr; cc.fillRect(0, 0, 192, 512);
        cc.fillStyle = "#f6f1e4"; cc.beginPath(); cc.ellipse(96, 170, 70, 110, 0, 0, 6.29); cc.fill();
        cc.textAlign = "center"; cc.textBaseline = "middle";
        cc.font = "900 44px 'Helvetica Neue', Helvetica, Arial, sans-serif"; cc.fillStyle = "#b01c24";
        cc.fillText("COLD", 96, 140); cc.fillText("SODA", 96, 196);
        for (let i = 0; i < 6; i++) { cc.fillStyle = "#1a1b1e"; cc.fillRect(40, 300 + i * 30, 112, 24); cc.fillStyle = ["#d33", "#e90", "#2a6", "#36c", "#a3c", "#888"][i]; cc.fillRect(46, 304 + i * 30, 30, 16); cc.fillStyle = "#ddd"; cc.fillRect(84, 309 + i * 30, 60, 6); }
        // snack keypad column (192..320)
        cc.fillStyle = "#24262a"; cc.fillRect(192, 0, 128, 512);
        cc.fillStyle = "#0c0d0f"; cc.fillRect(206, 40, 100, 44);
        cc.font = "700 26px monospace"; cc.fillStyle = "#7dff9a"; cc.fillText("1.25", 256, 63);
        for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) { cc.fillStyle = "#c9c5ba"; cc.fillRect(210 + c * 32, 110 + r * 32, 26, 26); }
        cc.fillStyle = "#0c0d0f"; cc.fillRect(216, 260, 80, 10); cc.fillRect(226, 290, 60, 34);
        cc.fillStyle = "#8a8d92"; cc.fillRect(206, 420, 100, 60);
        // ice chest door (320..512)
        cc.fillStyle = "#f2f4f6"; cc.fillRect(320, 0, 192, 512);
        cc.font = "900 110px 'Helvetica Neue', Helvetica, Arial, sans-serif"; cc.fillStyle = "#1f6fb0";
        cc.fillText("ICE", 416, 150);
        cc.fillStyle = "#9fd0ee"; for (let i = 0; i < 7; i++) { cc.beginPath(); cc.moveTo(340 + i * 26, 250); cc.lineTo(352 + i * 26, 222); cc.lineTo(364 + i * 26, 250); cc.closePath(); cc.fill(); }
        cc.fillStyle = "#1f6fb0"; cc.fillRect(336, 252, 160, 8);
      }, false);
    },
    /* One printed picture for over the bed: a harbour at dusk. */
    // silvered glass as it hangs over a vanity: the far wall and the ceiling's light in it, darker to the foot, a sheen across
    mirror: function () {
      return lazyTileTex("mirror", 128, 128, function (cc) {
        const g = cc.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "#d6d9d2"); g.addColorStop(0.34, "#c2c5ba"); g.addColorStop(0.62, "#9da39b"); g.addColorStop(1, "#6d736f"); cc.fillStyle = g; cc.fillRect(0, 0, 128, 128);
        cc.save(); cc.translate(64, 64); cc.rotate(-0.62); for (const q of [[-30, 15, 0.2], [-9, 5, 0.26], [26, 22, 0.12]]) { cc.fillStyle = "rgba(255,255,255," + q[2] + ")"; cc.fillRect(q[0], -120, q[1], 240); } cc.restore();
      });
    },
    print: function () {
      return lazyTileTex("print", 256, 160, function (cc) {
        const sky = cc.createLinearGradient(0, 0, 0, 110);
        sky.addColorStop(0, "#39476a"); sky.addColorStop(0.6, "#d98a5a"); sky.addColorStop(1, "#f0c27a");
        cc.fillStyle = sky; cc.fillRect(0, 0, 256, 110);
        cc.fillStyle = "#f6dfa4"; cc.beginPath(); cc.arc(170, 104, 18, 0, 6.29); cc.fill();
        cc.fillStyle = "#27394c"; cc.fillRect(0, 106, 256, 54);
        cc.fillStyle = "rgba(246,210,150,.5)"; for (let i = 0; i < 9; i++) cc.fillRect(150 + (i % 3) * 7 - i * 2, 112 + i * 5, 40 - i * 3, 2);
        cc.fillStyle = "#151c26"; cc.beginPath(); cc.moveTo(30, 118); cc.lineTo(90, 118); cc.lineTo(80, 128); cc.lineTo(38, 128); cc.closePath(); cc.fill();
        cc.fillRect(58, 78, 2, 40); cc.beginPath(); cc.moveTo(60, 80); cc.lineTo(84, 114); cc.lineTo(60, 114); cc.closePath(); cc.fill();
        cc.fillStyle = "#1d2a3a"; cc.fillRect(0, 100, 256, 7);
      }, false);
    },
  };
  // where each label sits on the plaque sheet: [column, row, columns wide]
  const CELLS = {
    "1": [0, 0], "2": [1, 0], "3": [2, 0], "4": [3, 0], "5": [0, 1], "6": [1, 1], "7": [2, 1], "8": [3, 1],
    "MANAGER": [0, 2, 2], "OFFICE": [2, 2, 2], "LAUNDRY": [0, 3, 2], "STAFF ONLY": [2, 3, 2],
    "PRIVATE": [0, 4, 2], "RING BELL": [2, 4, 2], "NO SMOKING": [0, 5, 2], "CHECK OUT 11": [2, 5, 2],
  };

  /* ---------------- shared materials (built once, kept across worlds) ---- */
  let MATS = null;
  function std(o) {
    const m = new THREE.MeshStandardMaterial({
      color: o.color != null ? o.color : 0xffffff, roughness: o.roughness != null ? o.roughness : 0.85,
      metalness: o.metalness || 0, map: o.map || null,
    });
    if (o.emissive != null) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei != null ? o.ei : 1; }
    if (o.side) m.side = o.side;
    if (o.transparent) { m.transparent = true; m.opacity = o.opacity != null ? o.opacity : 1; m.depthWrite = o.depthWrite !== false; }
    if (o.alphaTest) m.alphaTest = o.alphaTest;
    m._shared = true;
    return m;
  }
  function mats() {
    if (MATS) return MATS;
    const walnutTex = PAINT.walnut();
    const M = MATS = {
      stucco: std({ map: PAINT.stucco(), roughness: 0.95 }),
      trim: std({ color: 0x8f6b4a, roughness: 0.8 }),
      roof: std({ map: PAINT.roof(), roughness: 1 }),
      concrete: std({ map: PAINT.concrete(), roughness: 1 }),
      ceiling: std({ map: PAINT.ceiling(), roughness: 1 }),
      wallpaper: std({ map: PAINT.wallpaper(), roughness: 0.92 }),
      carpet: std({ map: PAINT.carpet(), roughness: 1 }),
      baseboard: std({ color: 0xd8d0bf, roughness: 0.6 }),
      walnut: std({ map: walnutTex, roughness: 0.6 }),
      oak: std({ map: PAINT.wood("#8a6641", "rgba(40,22,8,A)", 57), roughness: 0.65 }),
      dresserFace: std({ map: PAINT.dresserFace(), roughness: 0.6 }),
      spread: std({ map: PAINT.bedspread(), roughness: 0.95 }),
      linen: std({ map: PAINT.linen(), roughness: 0.95 }),
      cork: std({ map: PAINT.cork(), roughness: 1 }),
      frameWood: std({ color: 0x5a3a22, roughness: 0.55 }),
      foam: std({ map: PAINT.foam(), roughness: 1 }),
      foamCut: std({ color: 0x0d0e10, roughness: 1 }),
      caseShell: std({ color: 0x1b1d20, roughness: 0.55 }),
      caseTrim: std({ color: 0x5c6066, roughness: 0.4, metalness: 0.5 }),
      gunMetal: std({ color: 0x24272b, roughness: 0.42, metalness: 0.45 }),
      gunPoly: std({ color: 0x2b2d30, roughness: 0.8 }),
      gunWood: std({ color: 0x5b3a22, roughness: 0.55 }),
      gunOlive: std({ color: 0x3c3f33, roughness: 0.85 }),
      glassLens: std({ color: 0x223040, roughness: 0.1, metalness: 0.3 }),
      steel: std({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.6 }),
      brass: std({ color: 0xb08a45, roughness: 0.35, metalness: 0.6 }),
      black: std({ color: 0x131416, roughness: 0.45 }),
      plastic: std({ color: 0x2c2e31, roughness: 0.6 }),
      doorPaint: std({ color: 0x95170c, roughness: 0.5 }),
      bathDoor: std({ color: 0xe2dccd, roughness: 0.55 }),
      shadeOn: std({ color: 0xf1dfb8, emissive: 0xffc58a, ei: 0.85, roughness: 1, side: THREE.DoubleSide }),
      bulbDome: std({ color: 0xfff4de, emissive: 0xffe2b0, ei: 0.9, roughness: 1 }),
      porch: std({ color: 0xfff1d0, emissive: 0xffd790, ei: 1.0, roughness: 1 }),
      ceramic: std({ color: 0xece6da, roughness: 0.35 }),
      glassAsh: std({ color: 0x9fb2b0, roughness: 0.1, transparent: true, opacity: 0.55 }),
      kraft: std({ map: PAINT.kraft(), roughness: 1 }),
      cupWhite: std({ color: 0xf2efe8, roughness: 0.7 }),
      coffeeLid: std({ color: 0x2a2624, roughness: 0.5 }),
      acUnit: std({ color: 0xcfc9bb, roughness: 0.7 }),
      grille: std({ color: 0x5d5a55, roughness: 0.8 }),
      tape: std({ color: 0x8e9196, roughness: 0.6 }),
      wireRed: std({ color: 0x9c1c16, roughness: 0.5 }),
      vialGlass: std({ color: 0xb8d0d8, roughness: 0.05, transparent: true, opacity: 0.45 }),
      vialLiquid: std({ color: 0x7f9a4a, roughness: 0.2, transparent: true, opacity: 0.85 }),
      pinRed: std({ color: 0xb3261e, roughness: 0.35 }),
      pinWhite: std({ color: 0xe8e4da, roughness: 0.35 }),
      string: new THREE.MeshBasicMaterial({ color: 0x8c1a17 }),
      glass: new THREE.MeshBasicMaterial({ color: 0x9fb4c0, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }),
      blinds: std({ map: PAINT.blinds(), roughness: 0.8, alphaTest: 0.5, side: THREE.DoubleSide }),
      sunStripes: new THREE.MeshBasicMaterial({ map: PAINT.stripes(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3 }),
      tvOff: std({ color: 0x0d0f12, roughness: 0.25 }),
      newsprint: std({ color: 0xe0dccf, roughness: 1 }),
      // ---- the motel's own ----
      brick: std({ map: PAINT.brick(), roughness: 0.95 }),
      tarmac: std({ map: PAINT.concrete(), color: 0x4a4b4d, roughness: 1 }),
      curtain: std({ map: PAINT.curtain(), roughness: 1, side: THREE.DoubleSide }),
      bathFloor: std({ map: PAINT.bathFloor(), roughness: 0.55 }),
      wallTile: std({ map: PAINT.wallTile(), roughness: 0.3 }),
      vinyl: std({ map: PAINT.vinyl(), roughness: 0.6 }),
      hedge: std({ map: PAINT.hedge(), roughness: 1 }),
      mulch: std({ map: PAINT.mulch(), roughness: 1 }),
      paintLine: std({ map: PAINT.paintLine(), roughness: 0.9 }),
      plaques: std({ map: PAINT.plaques(), roughness: 0.5 }),
      print: std({ map: PAINT.print(), roughness: 0.7 }),
      machines: std({ map: PAINT.machines(), roughness: 0.5, emissive: 0xffffff, ei: 0.1 }),
      signMotel: std({ map: PAINT.signMotel(), roughness: 0.6, emissive: 0xffffff, ei: 0.06 }),
      signVacancy: std({ map: PAINT.signVacancy(), roughness: 0.6, emissive: 0xffffff, ei: 0.3 }),
      signBoard: std({ map: PAINT.signBoard(), roughness: 0.7, emissive: 0xffffff, ei: 0.04 }),
      signOffice: std({ map: PAINT.signOffice(), roughness: 0.6, emissive: 0xffffff, ei: 0.06 }),
      signIce: std({ map: PAINT.signIce(), roughness: 0.6, emissive: 0xffffff, ei: 0.04 }),
      signRed: std({ color: 0xa60f07, roughness: 0.45, emissive: 0x3a0803, ei: 0.3 }),
      plaster: std({ color: 0xe6e0d2, roughness: 0.95 }),
      bathPaint: std({ color: 0x96ad9c, roughness: 0.8 }),
      officePaint: std({ color: 0xcab786, roughness: 0.85 }),
      soffit: std({ color: 0xe9e2d0, roughness: 0.9 }),
      fascia: std({ color: 0x063233, roughness: 0.6 }),
      post: std({ color: 0xf0ead9, roughness: 0.6 }),
      galv: std({ color: 0x8e9498, roughness: 0.5, metalness: 0.5 }),
      rubber: std({ color: 0x060607, roughness: 0.95 }),
      chairTeal: std({ color: 0x0b4641, roughness: 0.5, metalness: 0.2 }),
      iceWhite: std({ color: 0xeef1f2, roughness: 0.45 }),
      machineRed: std({ color: 0x730406, roughness: 0.45 }),
      mirror: std({ map: PAINT.mirror(), roughness: 0.3 }),
      glassDark: std({ color: 0x070b0e, roughness: 0.08, metalness: 0.6, transparent: true, opacity: 0.6, depthWrite: false }),
      glassFrost: std({ color: 0xa9b9bc, roughness: 0.9, emissive: 0x9aa7aa, ei: 0.08 }),
      lampOn: std({ color: 0xfff6e0, emissive: 0xffe6b0, ei: 0.95, roughness: 1 }),
    };
    // (the sheets that are whole pictures keep the emissive on the picture, not the white of the box)
    for (const k of ["machines", "signMotel", "signVacancy", "signBoard", "signOffice", "signIce"]) M[k].emissiveMap = M[k].map;
    // paint lies on the ground: pulled forward so it never fights the asphalt from a distance
    M.paintLine.polygonOffset = true; M.paintLine.polygonOffsetFactor = -2; M.paintLine.polygonOffsetUnits = -4;
    // (floors lie a centimetre up and are not pulled: pulled, a carpet came through the door sill that lies on it)
    for (const k of ["plaques", "machines", "signMotel", "signVacancy", "signBoard", "signOffice", "signIce", "tvOff", "dresserFace", "print", "foamCut"]) {
      if (M[k]) { M[k].polygonOffset = true; M[k].polygonOffsetFactor = -1; M[k].polygonOffsetUnits = -2; }
    }
    // One material per fitting. The shared world-space light mask can turn
    // off a single room even after all the fixtures merge into one mesh.
    if (CBZ.fitoutLamp) for (const m of [M.bulbDome, M.shadeOn, M.lampOn]) CBZ.fitoutLamp(m);
    M.blinds.map.repeat.set(1, 1);
    M.string._shared = M.glass._shared = M.sunStripes._shared = true;
    return M;
  }

  /* ================================================================
     GEOMETRY HELPERS
     ================================================================ */
  // scale a geometry's UVs so 1 UV unit = 1 metre (textures carry the tile)
  function scaleUV(geo, su, sv) {
    const uv = geo.attributes.uv; if (!uv) return geo;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    uv.needsUpdate = true;
    return geo;
  }
  // a box, its picture laid in metres
  function boxGeo(w, h, d) { return CBZ.airfieldParts.box(w, h, d, 1); }                 // (cut once: city/airport_kit.js)
  function planeGeo(w, h) { return scaleUV(new THREE.PlaneGeometry(w, h), w, h); }
  // a box with rounded edges and corners (cushions, pillows, cases, knobs)
  function roundBox(w, h, d, r, seg) { return CBZ.airfieldParts.cut("motel" + w + "," + h + "," + d + "," + r + "," + (seg || 2), function () { return roundCut(w, h, d, r, seg); }); }
  function roundCut(w, h, d, r, seg) {
    r = Math.max(0.0005, Math.min(r, w / 2 - 0.0005, h / 2 - 0.0005, d / 2 - 0.0005));
    const sw = Math.max(0.0005, w - 2 * r), sd = Math.max(0.0005, d - 2 * r);
    const cr = Math.min(sw, sd) * 0.18;
    const s = new THREE.Shape();
    const x0 = -sw / 2, x1 = sw / 2, y0 = -sd / 2, y1 = sd / 2;
    s.moveTo(x0 + cr, y0); s.lineTo(x1 - cr, y0); s.quadraticCurveTo(x1, y0, x1, y0 + cr);
    s.lineTo(x1, y1 - cr); s.quadraticCurveTo(x1, y1, x1 - cr, y1);
    s.lineTo(x0 + cr, y1); s.quadraticCurveTo(x0, y1, x0, y1 - cr);
    s.lineTo(x0, y0 + cr); s.quadraticCurveTo(x0, y0, x0 + cr, y0);
    const depth = Math.max(0.0005, h - 2 * r);
    const geo = new THREE.ExtrudeGeometry(s, { depth: depth, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelOffset: 0, bevelSegments: seg || 2, curveSegments: 3 });
    geo.translate(0, 0, -depth / 2);
    geo.rotateX(-Math.PI / 2);                     // extrusion axis -> +Y; shape Y -> -Z
    return geo;
  }
  // a flat profile (points in XY) extruded `depth` thick, centred on z
  function profile(pts, depth, bevel) {
    const s = new THREE.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const b = bevel || 0;
    const geo = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, depth - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 1, curveSegments: 4 });
    geo.translate(0, 0, -(depth - 2 * b) / 2);
    return geo;
  }
  // a cylinder whose axis runs along +X from x0 to x1 (r0 at x0, r1 at x1)
  function rod(x0, x1, r0, r1, seg) {
    const len = Math.abs(x1 - x0);
    const geo = new THREE.CylinderGeometry(r1, r0, len, seg || 12, 1);
    geo.rotateZ(-Math.PI / 2);                     // +Y -> +X (radiusTop lands at +X)
    geo.translate((x0 + x1) / 2, 0, 0);
    return geo;
  }
  // a flat panel showing one rectangle (u0,v0)-(u1,v1) of a sheet
  function panelGeo(w, h, u0, v0, u1, v1) {
    const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    uv.needsUpdate = true;
    return geo;
  }
  // a pleated cloth: a zig-zag in plan, w wide and h tall, pleats `fold` deep
  function pleatGeo(w, h, fold, n) {
    const s = new THREE.Shape(), t = 0.012;
    n = Math.max(2, n | 0);
    const step = w / n;
    s.moveTo(-w / 2, 0);
    for (let i = 1; i <= n; i++) s.lineTo(-w / 2 + i * step, (i % 2) * fold);
    for (let i = n; i >= 0; i--) s.lineTo(-w / 2 + i * step, (i % 2) * fold + t);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2);                     // extrusion -> +Y, the fold depth -> -Z
    geo.translate(0, 0, fold / 2);
    // cloth UVs: metres across and up
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
    uv.needsUpdate = true;
    return geo;
  }

  /* ---------------- the static batcher -------------------------------------
     Collect every non-moving piece with its material key and bake it into
     one merged mesh per material: a whole wing of the motel, or a room's
     shell and furniture, is a couple of dozen draw calls instead of a few
     hundred. Pieces are placed in the current FRAME (push / pop): the lot,
     a wing on it, a room in the wing. A `lite` batch draws every rounded
     box as a plain one (the rooms next door, seen only through a cut roof). */
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  function Batch(opts) { this.by = {}; this.m = null; this.stack = []; this.lite = !!(opts && opts.lite); this.remap = this.lite ? LITE : null; }
  Batch.prototype.push = function (x, y, z, ry) {
    const t = new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0)), new THREE.Vector3(1, 1, 1));
    this.stack.push(this.m);
    this.m = this.m ? this.m.clone().multiply(t) : t;
    return this;
  };
  Batch.prototype.pop = function () { this.m = this.stack.length ? this.stack.pop() : null; return this; };
  Batch.prototype.add = function (geo, key, x, y, z, rx, ry, rz) {
    if (this.remap && key in this.remap) { key = this.remap[key]; if (!key) { geo.dispose(); return; } }
    _e.set(rx || 0, ry || 0, rz || 0);
    _q.setFromEuler(_e);
    _m4.compose(_v.set(x || 0, y || 0, z || 0), _q, _s);
    if (this.m) _m4.premultiply(this.m);
    const gg = geo;
    gg.applyMatrix4(_m4);
    if (!gg.attributes.normal) gg.computeVertexNormals();
    gg.clearGroups();
    (this.by[key] || (this.by[key] = [])).push(gg);
  };
  Batch.prototype.box = function (key, w, h, d, x, y, z, rx, ry, rz) { this.add(boxGeo(w, h, d), key, x, y, z, rx, ry, rz); };
  Batch.prototype.rbox = function (key, w, h, d, r, x, y, z, rx, ry, rz, seg) {
    this.add(this.lite ? boxGeo(w, h, d) : roundBox(w, h, d, r, seg || (r < 0.025 ? 1 : 2)), key, x, y, z, rx, ry, rz);
  };
  // turned pieces with no more sides than their size shows: a knob is not cut like a lampshade
  const sides = function (B, r, n) { return Math.max(B.lite ? 5 : 6, Math.min(n, Math.round((B.lite ? 5 : 7) + r * (B.lite ? 30 : 75)))); };
  Batch.prototype.cyl = function (r0, r1, h, n, hs, open) { return new THREE.CylinderGeometry(r0, r1, h, sides(this, Math.max(r0, r1), n), hs || 1, !!open); };
  Batch.prototype.ball = function (r, w, h) { return new THREE.SphereGeometry(r, sides(this, r, w), Math.max(3, Math.min(h, r < 0.04 ? 4 : h))); };
  // own: { mat: {key: material} (looked up before the shared table), geos: [] (the merged geometries, for disposal) }
  // flags: { frozen, cast: true | {key: 1} }
  const never = function () { return false; };
  Batch.prototype.finish = function (parent, own, flags) { return this.finishSteps(parent, own, flags, never).next().value; };
  Batch.prototype.finishSteps = function* (parent, own, flags, tired) {
    const MM = mats();
    const MAX_V = 65535;
    const made = [];
    if (CBZ.facadeOpenings) yield* CBZ.facadeOpenings.apartGeosSteps(Object.values(this.by), !(flags && flags.cast), tired);      // (no face of one part in the plane of another's)
    for (const key in this.by) {
      const list = this.by[key];
      const mat = (own && own.mat && own.mat[key]) || MM[key];
      if (!mat) { if (window.console) console.error("[motel kit] no material '" + key + "'"); continue; }
      const needUV = !!(mat && (mat.map || mat.alphaMap || mat.normalMap || mat.roughnessMap || mat.emissiveMap));
      let start = 0;
      while (start < list.length) {
        let end = start, nv = 0, ni = 0;
        while (end < list.length) {
          const g0 = list[end], pc = g0.attributes.position.count;
          if (end > start && nv + pc > MAX_V) break;
          nv += pc;
          ni += g0.index ? g0.index.count : pc;
          end++;
        }
        const pos = new Float32Array(nv * 3);
        const nrm = new Int8Array(nv * 3);
        const uv = needUV ? new Float32Array(nv * 2) : null;
        const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
        let vo = 0, io = 0;
        for (let i = start; i < end; i++) {
          if ((i & 7) === 0 && tired()) { yield; tired(true); }
          const g0 = list[i];
          const pa = g0.attributes.position, na = g0.attributes.normal, ua = g0.attributes.uv;
          const pc = pa.count, o3 = vo * 3;
          pos.set(pa.array, o3);
          if (na) {
            const ns = na.array;
            for (let k = 0; k < pc * 3; k++) {
              const q = Math.round(ns[k] * 127);
              nrm[o3 + k] = q < -127 ? -127 : q > 127 ? 127 : q;
            }
          } else {
            for (let k = 0; k < pc * 3; k += 3) { nrm[o3 + k] = 0; nrm[o3 + k + 1] = 127; nrm[o3 + k + 2] = 0; }
          }
          if (uv && ua) uv.set(ua.array, vo * 2);
          if (g0.index) {
            const ia = g0.index.array;
            for (let k = 0; k < ia.length; k++) idx[io + k] = ia[k] + vo;
            io += ia.length;
          } else {
            for (let k = 0; k < pc; k++) idx[io + k] = vo + k;
            io += pc;
          }
          vo += pc;
          g0.dispose();
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3, true));
        if (uv) geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.computeBoundingSphere();
        if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal"]);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.matrixAutoUpdate = !(flags && flags.frozen);
        if (!mesh.matrixAutoUpdate) mesh.updateMatrix();
        const c = flags && flags.cast;
        mesh.castShadow = !!(c === true ? !NO_CAST[key] : c && c[key]);
        mesh.receiveShadow = true;
        parent.add(mesh);
        made.push(mesh);
        if (own && own.geos) own.geos.push(geo);
        start = end;
      }
      list.length = 0;                       // (a build that is over still holds what it went through)
    }
    this.by = {};
    return made;
  };
  /* A lite batch draws with fewer materials: small brass and odd finishes
     fold into the nearest big one (null = not drawn at all), so the rooms
     next door cost a dozen draw calls, not forty. */
  const LITE = {
    brass: null, cupWhite: null, coffeeLid: null, kraft: null, glassAsh: null, wireRed: null, plastic: "black",
    frameWood: "walnut", oak: "walnut", dresserFace: "walnut", baseboard: "plaster", bathDoor: "plaster", bathPaint: "plaster",
    shadeOn: "bulbDome", tvOff: "black", caseTrim: "steel", glassFrost: "ceramic", trim: "walnut", grille: "black", cork: "walnut",
  };
  // glass, light and paint on the ground throw no shadow
  const NO_CAST = { glass: 1, glassDark: 1, glassFrost: 1, mirror: 1, porch: 1, bulbDome: 1, paintLine: 1, shadeOn: 1, signMotel: 1, signVacancy: 1, signBoard: 1, signOffice: 1, signIce: 1, plaques: 1, lampOn: 1, sunStripes: 1 };

  /* ================================================================
     THE UNIT: one motel room, in metres. Every room in the motel is this
     room, and the hitman's (city/hitman_room.js) is one of them with his
     things in it. Origin = the middle of the unit's floor, +z = the front
     (the door and the window, on the covered walk), y = 0 the floor.

       clear inside  x -2.15..2.15 (4.3 m)   z -3.80..3.80 (7.6 m)   ceiling 2.60
       walls         0.15 outside that; rooms share them (module 4.45 m)

                 REAR WALL (z -3.80), a frosted window over the tub
        +-------------------------+-+----------------+
        | tub 1.5 x 0.75   toilet | | vanity + mirror|
        |        BATHROOM         |d|  DRESSING      | rail of clothes
        |   x -2.15..0.25         |o|  ALCOVE        | on the right wall
        |   z -3.80..-1.70        |o|  x 0.35..2.15  | z -3.25..-2.11
        +--[ towel ]--------------+r+ - - header - - +   <- z -1.60 (PZ)
        | desk under the board/mirror                |
        | nightstand (lamp)                          |
        |=========                          dresser  | x 1.65..2.15
        |  BED  x -2.15..-0.10                + TV   | z 0.20..1.60
        |       z  0.35..1.80                        |
        |=========                          luggage  |
        | nightstand                        rack     |
        |      table x -1.55..-0.35 + chair          |
        +--[ window x -1.75..-0.15 ]------[ door ]---+
                 FRONT WALL (z +3.80)      x 1.00..1.90, hinge at 1.90
     ================================================================ */
  const U = {
    HX: 2.15, HZ: 3.8, IH: 2.6, WT: 0.15, SL: 0.11, WALL_H: 2.64,
    DOOR: { x0: 1.0, x1: 1.9, h: 2.08 },
    WIN: { x0: -1.75, x1: -0.15, y0: 0.95, y1: 2.05 },
    GAP: { x0: -0.9, x1: -0.5 },                // where the curtains of a let room do not meet
    PZ: -1.6, PT: 0.1, BX: 0.25,
    BDOOR: { z0: -2.65, z1: -1.8, h: 2.03 },
    BWIN: { x0: -1.5, x1: -0.9, y0: 1.72, y1: 2.12 },
    BOUT: { x0: -1.75, x1: -0.85, y0: 1.2, y1: 2.08 },         // over the tub of a room somebody may sleep in: a sash a man gets through (city/motelwindow.js). He is 38 cm to a side (TUNE.playerRadius): under 78 cm the dive refuses it
  };
  U.OX = U.HX + U.WT; U.OZ = U.HZ + U.WT; U.AX = U.BX + U.PT;
  U.MOD = 2 * U.HX + U.WT; U.DEP = 2 * U.OZ;
  const LAY = {
    BED: { x0: -2.15, x1: -0.1, z0: 0.35, z1: 1.8, top: 0.6 },
    STAND_A: { x: -1.92, z: 0.07 }, STAND_B: { x: -1.92, z: 2.08 },
    DESK: { x: -0.95, z: U.PZ + 0.28, w: 1.3, d: 0.56 },
    BOARD: { x: -0.95, y: 1.62, z: U.PZ + 0.03, w: 1.8, h: 1.1 },
    TABLE: { x: -0.95, z: 3.12, w: 1.2, d: 0.8, top: 0.755 },
    DRESSER: { x0: 1.65, x1: 2.15, z0: 0.2, z1: 1.6, top: 0.78 }, TV_Z: 0.9,
    RAIL: { x0: 1.58, x1: 2.15, z0: -3.25, z1: -2.11, x: 1.87, y: 1.82 },
    RACK: { x0: 1.57, x1: 2.15, z0: 1.82, z1: 2.6, top: 0.5 },
    VANITY: { x0: U.AX, x1: U.AX + 1.1, z0: -U.HZ, z1: -U.HZ + 0.5, top: 0.84 },
    TUB: { x0: -U.HX, x1: -U.HX + 1.5, z0: -U.HZ, z1: -U.HZ + 0.75, h: 0.5 },
    TOILET: { x: -0.2, z: -U.HZ + 0.36 },
    LIGHT: { x: 0.0, y: 2.25, z: 0.95 },
    SPAWN: { x: 0.75, z: 0.15 },
    PHONE: { x: -0.55, z: 0.85 },
  };

  // a level sheet, its pattern laid from the unit's own origin so two sheets meet without a seam
  function flatGeo(x0, x1, z0, z1, down) {
    const geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
    geo.rotateX(down ? Math.PI / 2 : -Math.PI / 2);
    geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), -p.getZ(i));
    uv.needsUpdate = true;
    return geo;
  }
  // an upright sheet at depth z facing +z (face 1) or -z (face -1)
  function wz(S, key, x0, x1, y0, y1, z, face) {
    if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return;
    S.add(planeGeo(x1 - x0, y1 - y0), key, (x0 + x1) / 2, (y0 + y1) / 2, z, 0, face < 0 ? Math.PI : 0, 0);
  }
  // an upright sheet at x facing +x (face 1) or -x (face -1)
  function wx(S, key, z0, z1, y0, y1, x, face) {
    if (z1 - z0 < 0.005 || y1 - y0 < 0.005) return;
    S.add(planeGeo(z1 - z0, y1 - y0), key, x, (y0 + y1) / 2, (z0 + z1) / 2, 0, face < 0 ? -Math.PI / 2 : Math.PI / 2, 0);
  }

  /* The inside faces of a unit: carpet, tile, ceiling, paper, the two
     partitions that make the bathroom, baseboards, casings. */
  function unitShell(S, out) {
    const HX = U.HX, HZ = U.HZ, IH = U.IH, PZ = U.PZ, PT = U.PT, BX = U.BX, AX = U.AX, WT = U.WT;
    const D = U.DOOR, W = U.WIN, BD = U.BDOOR;
    // floors (>= 12 mm over concrete slab to prevent z-fighting)
    S.add(flatGeo(-HX, HX, PZ, HZ), "carpet", 0, 0.012, 0);
    S.add(flatGeo(AX, HX, -HZ, PZ), "carpet", 0, 0.012, 0);
    S.add(flatGeo(-HX, BX, -HZ, PZ - PT), "bathFloor", 0, 0.012, 0);
    S.box("steel", PT + 0.02, 0.008, BD.z1 - BD.z0, BX + PT / 2, 0.014, (BD.z0 + BD.z1) / 2);        // the bathroom threshold
    // ceiling
    S.add(flatGeo(-HX, HX, -HZ, HZ, true), "ceiling", 0, IH, 0);
    // the bedroom's paper
    wz(S, "wallpaper", -HX, AX, 0, IH, PZ, 1);
    wx(S, "wallpaper", PZ, HZ, 0, IH, -HX, 1);
    wx(S, "wallpaper", -HZ, HZ, 0, IH, HX, -1);
    wz(S, "wallpaper", AX, HX, 0, IH, -HZ, 1);
    wx(S, "wallpaper", -HZ, BD.z0, 0, IH, AX, 1);
    wx(S, "wallpaper", BD.z1, PZ, 0, IH, AX, 1);
    wx(S, "wallpaper", BD.z0, BD.z1, BD.h, IH, AX, 1);
    wz(S, "wallpaper", -HX, W.x0, 0, IH, HZ, -1); wz(S, "wallpaper", W.x0, W.x1, 0, W.y0, HZ, -1); wz(S, "wallpaper", W.x0, W.x1, W.y1, IH, HZ, -1);
    wz(S, "wallpaper", W.x1, D.x0, 0, IH, HZ, -1); wz(S, "wallpaper", D.x0, D.x1, D.h, IH, HZ, -1); wz(S, "wallpaper", D.x1, HX, 0, IH, HZ, -1);
    // the bathroom: tile to 1.3 m, paint over it
    const TH = 1.3;
    function bathWall(fn, a0, a1, at, face, y0) {
      const lo = y0 || 0;
      if (lo < TH) fn(S, "wallTile", a0, a1, lo, TH, at, face);
      fn(S, "bathPaint", a0, a1, Math.max(lo, TH), IH, at, face);
    }
    bathWall(wx, -HZ, PZ - PT, -HX, 1);
    if (!out) bathWall(wz, -HX, BX, -HZ, 1);
    else {
      // round a window that opens: the tile below and beside it, the paint above, the thickness of the wall
      const o = U.BOUT, ow = o.x1 - o.x0, ox = (o.x0 + o.x1) / 2, oz = -HZ - WT / 2;
      wz(S, "wallTile", -HX, BX, 0, o.y0, -HZ, 1);
      for (const q of [[-HX, o.x0], [o.x1, BX]]) { wz(S, "wallTile", q[0], q[1], o.y0, TH, -HZ, 1); wz(S, "bathPaint", q[0], q[1], TH, IH, -HZ, 1); }
      wz(S, "bathPaint", o.x0, o.x1, o.y1, IH, -HZ, 1);
      S.box("baseboard", ow + 0.12, 0.03, WT + 0.06, ox, o.y0 - 0.012, oz + 0.02); S.box("baseboard", ow, 0.02, WT, ox, o.y1 - 0.008, oz);
      for (const x of [o.x0 + 0.008, o.x1 - 0.008]) S.box("baseboard", 0.02, o.y1 - o.y0, WT, x, (o.y0 + o.y1) / 2, oz);
    }
    bathWall(wz, -HX, BX, PZ - PT, -1);
    bathWall(wx, -HZ, BD.z0, BX, -1);
    bathWall(wx, BD.z1, PZ - PT, BX, -1);
    bathWall(wx, BD.z0, BD.z1, BX, -1, BD.h);
    S.box("ceramic", 2.4, 0.03, 0.012, (-HX + BX) / 2, TH + 0.015, -HZ + 0.006);                       // the tile's cap course on the long wall
    // the two partitions (plaster, a centimetre inside their finished faces)
    S.box("plaster", AX + HX, IH, PT - 0.02, (AX - HX) / 2, IH / 2, PZ - PT / 2);
    S.box("plaster", PT - 0.02, IH, BD.z0 + HZ, BX + PT / 2, IH / 2, (BD.z0 - HZ) / 2);
    S.box("plaster", PT - 0.02, IH, PZ - PT - BD.z1, BX + PT / 2, IH / 2, (PZ - PT + BD.z1) / 2);
    S.box("plaster", PT - 0.02, IH - BD.h, BD.z1 - BD.z0, BX + PT / 2, (IH + BD.h) / 2, (BD.z0 + BD.z1) / 2);
    // the header over the dressing alcove
    S.box("wallpaper", HX - AX, IH - 2.22, 0.1, (AX + HX) / 2, (IH + 2.22) / 2, PZ - 0.05);
    // baseboards (not across the doors)
    const bb = 0.09, bt = 0.014;
    S.box("baseboard", AX + HX, bb, bt, (AX - HX) / 2, bb / 2, PZ + bt / 2);
    S.box("baseboard", bt, bb, HZ - PZ, -HX + bt / 2, bb / 2, (HZ + PZ) / 2);
    S.box("baseboard", bt, bb, 2 * HZ, HX - bt / 2, bb / 2, 0);
    S.box("baseboard", D.x0 + HX, bb, bt, (-HX + D.x0) / 2, bb / 2, HZ - bt / 2);
    S.box("baseboard", HX - D.x1, bb, bt, (D.x1 + HX) / 2, bb / 2, HZ - bt / 2);
    S.box("baseboard", HX - AX, bb, bt, (AX + HX) / 2, bb / 2, -HZ + bt / 2);
    S.box("baseboard", bt, bb, BD.z0 + HZ, AX + bt / 2, bb / 2, (BD.z0 - HZ) / 2);
    S.box("baseboard", bt, bb, PZ - BD.z1, AX + bt / 2, bb / 2, (PZ + BD.z1) / 2);
    // the line where paper meets ceiling
    S.box("baseboard", AX + HX, 0.035, 0.02, (AX - HX) / 2, IH - 0.018, PZ + 0.01);
    S.box("baseboard", 0.02, 0.035, HZ - PZ, -HX + 0.01, IH - 0.018, (HZ + PZ) / 2);
    S.box("baseboard", 0.02, 0.035, HZ - PZ, HX - 0.01, IH - 0.018, (HZ + PZ) / 2);
    S.box("baseboard", 2 * HX, 0.035, 0.02, 0, IH - 0.018, HZ - 0.01);
    // the window from inside: stool, the wall's thickness round the opening
    const wcx = (W.x0 + W.x1) / 2, wcy = (W.y0 + W.y1) / 2, ww = W.x1 - W.x0, wh = W.y1 - W.y0;
    S.box("baseboard", ww + 0.16, 0.035, 0.06, wcx, W.y0 - 0.03, HZ - 0.02);
    S.box("baseboard", ww, 0.02, WT * 0.6, wcx, W.y0 + 0.004, HZ + WT * 0.3);
    S.box("wallpaper", 0.02, wh, WT * 0.6, W.x0 + 0.01, wcy, HZ + WT * 0.3);
    S.box("wallpaper", 0.02, wh, WT * 0.6, W.x1 - 0.01, wcy, HZ + WT * 0.3);
    S.box("wallpaper", ww, 0.02, WT * 0.6, wcx, W.y1 - 0.01, HZ + WT * 0.3);
    // the front door's casing, inside
    S.box("trim", 0.07, D.h + 0.05, 0.025, D.x0 - 0.035, (D.h + 0.05) / 2, HZ - 0.012);
    S.box("trim", 0.07, D.h + 0.05, 0.025, D.x1 + 0.035, (D.h + 0.05) / 2, HZ - 0.012);
    S.box("trim", D.x1 - D.x0 + 0.21, 0.07, 0.025, (D.x0 + D.x1) / 2, D.h + 0.035, HZ - 0.012);
    // the bathroom door: casing on the alcove side, the leaf standing open against the tile
    const bcz = (BD.z0 + BD.z1) / 2, bw = BD.z1 - BD.z0;
    S.box("baseboard", 0.025, BD.h + 0.05, 0.07, AX + 0.012, (BD.h + 0.05) / 2, BD.z0 - 0.035);
    S.box("baseboard", 0.025, BD.h + 0.05, 0.07, AX + 0.012, (BD.h + 0.05) / 2, BD.z1 + 0.035);
    S.box("baseboard", 0.025, 0.07, bw + 0.21, AX + 0.012, BD.h + 0.035, bcz);
    const a = 1.42, L = bw - 0.03, hx = BX - 0.025, hz = BD.z1 - 0.03;
    const lcx = hx - Math.sin(a) * L / 2, lcz = hz - Math.cos(a) * L / 2;
    S.box("bathDoor", 0.04, BD.h - 0.02, L, lcx, (BD.h - 0.02) / 2 + 0.012, lcz, 0, a + Math.PI, 0);
    const kx = hx - Math.sin(a) * (L - 0.08), kz = hz - Math.cos(a) * (L - 0.08);
    S.add(new THREE.SphereGeometry(0.028, 10, 8), "brass", kx + Math.cos(a) * 0.05, 1.0, kz - Math.sin(a) * 0.05);
    S.add(new THREE.SphereGeometry(0.028, 10, 8), "brass", kx - Math.cos(a) * 0.05, 1.0, kz + Math.sin(a) * 0.05);
    // lights: the room's flush dome on a brass ring, a small one in the bathroom, a bar over the mirror
    const dome = new THREE.SphereGeometry(0.2, S.lite ? 8 : 18, S.lite ? 3 : 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    dome.scale(1, 0.45, 1);
    S.add(dome, "bulbDome", LAY.LIGHT.x, IH - 0.005, LAY.LIGHT.z);
    S.add(new THREE.CylinderGeometry(0.215, 0.215, 0.02, 20), "brass", LAY.LIGHT.x, IH - 0.012, LAY.LIGHT.z);
    const d2 = new THREE.SphereGeometry(0.13, S.lite ? 6 : 14, S.lite ? 3 : 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    d2.scale(1, 0.5, 1);
    S.add(d2, "bulbDome", (-HX + BX) / 2, IH - 0.004, (-HZ + PZ - PT) / 2 + 0.2);
    S.box("steel", 0.66, 0.05, 0.05, (LAY.VANITY.x0 + LAY.VANITY.x1) / 2, 2.12, -HZ + 0.03);
    S.rbox("bulbDome", 0.6, 0.07, 0.07, 0.02, (LAY.VANITY.x0 + LAY.VANITY.x1) / 2, 2.06, -HZ + 0.075);
  }

  /* The bathroom's fixtures and the vanity in the dressing alcove. */
  function unitBath(S, out) {
    const HX = U.HX, HZ = U.HZ, PZ = U.PZ, PT = U.PT, BX = U.BX;
    const T = LAY.TUB, tl = T.x1 - T.x0, tw = T.z1 - T.z0, tcx = (T.x0 + T.x1) / 2, tcz = (T.z0 + T.z1) / 2;
    // the tub: a floor and four walls, so it is hollow
    S.box("ceramic", tl, 0.12, tw, tcx, 0.06, tcz);
    S.rbox("ceramic", tl, T.h - 0.1, 0.08, 0.02, tcx, T.h / 2 + 0.05, T.z1 - 0.04);
    S.box("ceramic", tl, T.h - 0.1, 0.05, tcx, T.h / 2 + 0.05, T.z0 + 0.025);
    S.rbox("ceramic", 0.08, T.h - 0.1, tw, 0.02, T.x1 - 0.04, T.h / 2 + 0.05, tcz);
    S.box("ceramic", 0.05, T.h - 0.1, tw, T.x0 + 0.025, T.h / 2 + 0.05, tcz);
    S.add(S.cyl(0.025, 0.025, 0.004, 10), "steel", T.x0 + 0.3, 0.122, tcz);          // the drain
    // spout, two taps, the riser and the shower head on the end wall
    S.add(rod(0, 0.12, 0.018, 0.016, 8), "steel", T.x0 + 0.0, 0.62, tcz);
    for (const s of [-1, 1]) S.add(rod(0, 0.05, 0.022, 0.022, 8), "steel", T.x0, 0.78, tcz + s * 0.11);
    S.add(S.cyl(0.009, 0.009, 1.1, 6), "steel", T.x0 + 0.02, 1.4, tcz);
    S.add(rod(0, 0.16, 0.009, 0.009, 6), "steel", T.x0 + 0.02, 1.95, tcz, 0, 0, -0.35);
    S.add(S.cyl(0.05, 0.02, 0.05, 12), "steel", T.x0 + 0.18, 1.89, tcz, 0, 0, 1.2);
    // the curtain rod and the curtain, pushed back to the tap end
    S.add(rod(T.x0, T.x1, 0.011, 0.011, 8), "steel", 0, 2.0, T.z1 - 0.03);
    S.add(pleatGeo(0.62, 1.82, 0.05, 12), "linen", T.x0 + 0.36, 0.16, T.z1 - 0.05);
    // the toilet: pedestal, bowl, seat and lid, the tank on the wall
    const tx = LAY.TOILET.x, tz = LAY.TOILET.z;
    S.rbox("ceramic", 0.22, 0.3, 0.34, 0.03, tx, 0.15, tz + 0.02);
    const bowl = S.cyl(0.19, 0.13, 0.16, 16); bowl.scale(1, 1, 1.25);
    S.add(bowl, "ceramic", tx, 0.33, tz + 0.08);
    const seat = S.cyl(0.195, 0.195, 0.025, 16); seat.scale(1, 1, 1.25);
    S.add(seat, "bathDoor", tx, 0.425, tz + 0.08);
    S.rbox("ceramic", 0.44, 0.36, 0.18, 0.02, tx, 0.62, -HZ + 0.1);
    S.rbox("ceramic", 0.46, 0.03, 0.2, 0.01, tx, 0.815, -HZ + 0.1);
    S.add(rod(0, 0.07, 0.006, 0.006, 6), "steel", tx - 0.19, 0.74, -HZ + 0.2);
    // paper on the east wall, a towel on a bar, the bin
    S.add(rod(0, 0.12, 0.05, 0.05, 12).rotateY(Math.PI / 2), "linen", BX - 0.06, 0.66, tz + 0.12);
    S.box("steel", 0.02, 0.02, 0.16, BX - 0.01, 0.66, tz + 0.06);
    S.add(rod(-0.3, 0.3, 0.009, 0.009, 6), "steel", -1.25, 1.25, PZ - PT - 0.06);
    for (const s of [-1, 1]) S.box("steel", 0.02, 0.02, 0.06, -1.25 + s * 0.3, 1.25, PZ - PT - 0.03);
    S.rbox("linen", 0.46, 0.5, 0.025, 0.01, -1.25, 1.02, PZ - PT - 0.075);
    S.add(S.cyl(0.11, 0.09, 0.26, 12), "plastic", -1.92, 0.13, PZ - PT - 0.18);
    // the frosted window over the tub
    const BW = U.BWIN, bwx = (BW.x0 + BW.x1) / 2, bwy = (BW.y0 + BW.y1) / 2;
    if (!out) {
      S.box("baseboard", BW.x1 - BW.x0 + 0.08, BW.y1 - BW.y0 + 0.08, 0.02, bwx, bwy, -HZ + 0.008);
      wz(S, "glassFrost", BW.x0, BW.x1, BW.y0, BW.y1, -HZ + 0.02, 1);
    }
    // the vanity: a cabinet on a toe kick, the top, a basin sunk in it, the tap, the mirror
    const V = LAY.VANITY, vcx = (V.x0 + V.x1) / 2, vcz = (V.z0 + V.z1) / 2, vw = V.x1 - V.x0;
    S.box("black", vw - 0.08, 0.1, 0.36, vcx, 0.05, vcz - 0.02);
    S.box("walnut", vw - 0.02, V.top - 0.14, 0.46, vcx, 0.1 + (V.top - 0.14) / 2, vcz - 0.01);
    S.box("black", 0.004, V.top - 0.22, 0.004, vcx, 0.1 + (V.top - 0.14) / 2, V.z1 - 0.018);              // the seam between its two doors
    for (const s of [-1, 1]) S.add(S.ball(0.012, 8, 6), "brass", vcx + s * 0.05, 0.6, V.z1 - 0.008);
    S.rbox("ceramic", vw, 0.04, V.z1 - V.z0 + 0.02, 0.012, vcx, V.top - 0.02, vcz + 0.01);
    const rim = S.cyl(0.2, 0.2, 0.012, 20); rim.scale(1, 1, 0.78);
    S.add(rim, "ceramic", vcx, V.top + 0.006, vcz + 0.02);
    const well = S.cyl(0.17, 0.17, 0.004, 20); well.scale(1, 1, 0.76);
    S.add(well, "caseTrim", vcx, V.top + 0.014, vcz + 0.02);
    S.add(S.cyl(0.012, 0.014, 0.14, 8), "steel", vcx, V.top + 0.07, V.z0 + 0.09);
    S.add(rod(0, 0.11, 0.009, 0.009, 6).rotateY(-Math.PI / 2), "steel", vcx, V.top + 0.13, V.z0 + 0.09);
    for (const s of [-1, 1]) S.add(S.cyl(0.016, 0.016, 0.03, 8), "steel", vcx + s * 0.09, V.top + 0.015, V.z0 + 0.09);
    S.box("frameWood", 0.96, 0.76, 0.02, vcx, 1.5, -HZ + 0.012);
    wz(S, "mirror", vcx - 0.44, vcx + 0.44, 1.16, 1.84, -HZ + 0.024, 1);
    // what a motel leaves on the vanity: the ice bucket, two wrapped glasses, a folded towel
    S.add(S.cyl(0.075, 0.065, 0.16, 14), "steel", V.x1 - 0.14, V.top + 0.08, vcz - 0.06);
    for (const s of [0, 1]) S.add(S.cyl(0.03, 0.026, 0.085, 10), "cupWhite", V.x1 - 0.3 - s * 0.075, V.top + 0.043, vcz - 0.12);
    S.rbox("linen", 0.24, 0.05, 0.16, 0.015, V.x0 + 0.17, V.top + 0.025, vcz - 0.04);
  }

  function chair(S, x, z, ry) {
    const c = Math.cos(ry), s = Math.sin(ry);
    function at(lx, lz) { return [x + lx * c + lz * s, z - lx * s + lz * c]; }
    let p = at(0, 0);
    S.rbox("oak", 0.44, 0.05, 0.42, 0.015, p[0], 0.46, p[1], 0, ry, 0);
    for (const lx of [-0.19, 0.19]) for (const lz of [-0.18, 0.18]) { p = at(lx, lz); S.box("oak", 0.035, 0.44, 0.035, p[0], 0.22, p[1], 0, ry, 0); }
    p = at(0, 0.19);
    S.rbox("oak", 0.42, 0.34, 0.035, 0.012, p[0], 0.82, p[1], -0.08, ry, 0);
    for (const lx of [-0.19, 0.19]) { p = at(lx, 0.19); S.box("oak", 0.035, 0.42, 0.035, p[0], 0.66, p[1], 0, ry, 0); }
  }

  /* What stands in a unit. o.story: the hitman's room, where the board hangs
     over the desk and his things lie about (and the TV screen, the hard case
     and the clothes are city/hitman_room.js's own moving pieces). */
  function unitFurniture(S, o) {
    o = o || {};
    const HX = U.HX, HZ = U.HZ, PZ = U.PZ;
    const BED = LAY.BED, DR = LAY.DRESSER, TB = LAY.TABLE, RAIL = LAY.RAIL, RK = LAY.RACK;
    // ---- the bed: frame, mattress, spread, two pillows, headboard ----
    const bl = BED.x1 - BED.x0, bw = BED.z1 - BED.z0, bcx = (BED.x0 + BED.x1) / 2, bcz = (BED.z0 + BED.z1) / 2;
    // (24 cm under it: city/hiding.js)
    S.rbox("walnut", bl - 0.04, 0.09, bw - 0.02, 0.02, bcx + 0.01, 0.285, bcz);
    for (const sx of [BED.x0 + 0.1, BED.x1 - 0.08]) for (const sz of [BED.z0 + 0.08, BED.z1 - 0.08]) S.box("walnut", 0.06, 0.25, 0.06, sx, 0.125, sz);
    S.rbox("linen", bl - 0.1, 0.24, bw - 0.08, 0.05, bcx + 0.03, 0.425, bcz);
    S.rbox("spread", bl - 0.42, 0.07, bw + 0.02, 0.03, bcx + 0.2, BED.top - 0.02, bcz);
    S.rbox("spread", 0.06, 0.36, bw + 0.02, 0.025, BED.x1 - 0.02, BED.top - 0.2, bcz);
    S.rbox("spread", bl - 0.42, 0.34, 0.04, 0.018, bcx + 0.2, BED.top - 0.19, BED.z0);
    S.rbox("spread", bl - 0.42, 0.34, 0.04, 0.018, bcx + 0.2, BED.top - 0.19, BED.z1);
    S.rbox("linen", 0.3, 0.05, bw - 0.1, 0.02, BED.x0 + 0.62, BED.top - 0.035, bcz, 0, 0, 0, 2);
    S.rbox("linen", 0.42, 0.13, 0.62, 0.06, BED.x0 + 0.3, BED.top + 0.02, bcz - 0.33, 0, 0.04, -0.12, 3);
    S.rbox("linen", 0.42, 0.13, 0.62, 0.06, BED.x0 + 0.31, BED.top + 0.025, bcz + 0.33, 0, -0.05, -0.12, 3);
    S.rbox("walnut", 0.05, 0.62, bw + 0.14, 0.012, -HX + 0.03, 0.9, bcz);
    S.box("walnut", 0.03, 0.04, bw + 0.14, -HX + 0.04, 1.22, bcz);
    // the print over the bed, in a frame
    S.box("frameWood", 0.02, 0.5, 0.78, -HX + 0.012, 1.72, bcz);
    S.add(panelGeo(0.7, 0.42, 0, 0, 1, 1), "print", -HX + 0.027, 1.72, bcz, 0, Math.PI / 2, 0);
    // ---- nightstands, a lamp on each (the hitman keeps his ashtray where the front one was) ----
    function stand(cx, cz) {
      S.rbox("walnut", 0.46, 0.56, 0.44, 0.012, cx, 0.3, cz);
      S.box("black", 0.005, 0.16, 0.36, cx + 0.232, 0.44, cz);
      S.add(S.ball(0.014, 8, 6), "brass", cx + 0.24, 0.44, cz);
    }
    stand(LAY.STAND_A.x, LAY.STAND_A.z);
    stand(LAY.STAND_B.x, LAY.STAND_B.z);
    const bedLamp = function (lx, lz) {
      S.add(S.cyl(0.07, 0.085, 0.05, 16), "ceramic", lx, 0.605, lz);
      S.add(S.cyl(0.06, 0.07, 0.2, 16), "ceramic", lx, 0.73, lz);
      S.add(S.cyl(0.012, 0.012, 0.16, 8), "brass", lx, 0.9, lz);
      S.add(S.cyl(0.12, 0.17, 0.22, 20, 1, true), "shadeOn", lx, 1.05, lz);
    };
    bedLamp(LAY.STAND_A.x - 0.03, LAY.STAND_A.z - 0.05);
    if (!o.story) bedLamp(LAY.STAND_B.x - 0.1, LAY.STAND_B.z + 0.08);
    // the radio beside it, its dial towards the bed (city/nightradio.js speaks out of it)
    S.rbox("walnut", 0.1, 0.115, 0.2, 0.012, -1.77, 0.638, 0.185);
    S.box("shadeOn", 0.003, 0.03, 0.15, -1.7195, 0.665, 0.185);
    S.box("black", 0.002, 0.036, 0.15, -1.7195, 0.617, 0.185);
    for (const kz of [-0.045, 0.045]) S.add(S.cyl(0.011, 0.011, 0.014, 10), "brass", -1.714, 0.617, 0.185 + kz, 0, 0, Math.PI / 2);
    // the room telephone on the front stand
    const px = LAY.STAND_B.x + (o.story ? -0.02 : 0.1), pz = LAY.STAND_B.z + (o.story ? 0.04 : -0.08);
    S.rbox("plastic", 0.2, 0.05, 0.16, 0.012, px, 0.605, pz, 0, 0.2, 0);
    S.rbox("plastic", 0.05, 0.04, 0.2, 0.014, px - 0.05, 0.65, pz, 0, 0.2, 0);
    if (o.story) {
      // his ashtray, a cigarette on the rim, a lighter
      S.add(S.cyl(0.06, 0.055, 0.025, 14), "glassAsh", px + 0.13, 0.595, pz - 0.14);
      S.add(S.cyl(0.035, 0.035, 0.004, 12), "black", px + 0.13, 0.605, pz - 0.14);
      S.rbox("cupWhite", 0.08, 0.008, 0.012, 0.003, px + 0.16, 0.61, pz - 0.145, 0, 0.5, 0);
      S.rbox("wireRed", 0.025, 0.07, 0.012, 0.004, px + 0.14, 0.59, pz + 0.16, Math.PI / 2, 0, 0.3);
    }
    // ---- the desk and its chair, against the bathroom wall ----
    const dx = LAY.DESK.x, dz = LAY.DESK.z;
    S.rbox("walnut", 1.3, 0.035, 0.56, 0.008, dx, 0.74, dz);
    S.box("walnut", 0.04, 0.72, 0.52, dx - 0.62, 0.36, dz);
    S.rbox("walnut", 0.42, 0.72, 0.52, 0.01, dx + 0.44, 0.36, dz);
    S.box("black", 0.36, 0.006, 0.004, dx + 0.44, 0.5, dz + 0.262);
    S.add(S.ball(0.013, 8, 6), "brass", dx + 0.44, 0.62, dz + 0.265);
    S.add(S.ball(0.013, 8, 6), "brass", dx + 0.44, 0.36, dz + 0.265);
    S.box("walnut", 1.2, 0.3, 0.02, dx - 0.02, 0.55, PZ + 0.02);
    chair(S, dx - 0.05, PZ + 0.95, 0.12);
    if (o.story) {
      // on the desk: a paper cup of coffee in its sleeve, a folded paper bag, a motel pen
      S.add(S.cyl(0.043, 0.032, 0.12, 16), "cupWhite", dx - 0.4, 0.817, dz + 0.06);
      S.add(S.cyl(0.046, 0.046, 0.012, 16), "coffeeLid", dx - 0.4, 0.882, dz + 0.06);
      S.add(S.cyl(0.044, 0.044, 0.035, 16, 1, true), "kraft", dx - 0.4, 0.83, dz + 0.06);
      S.rbox("kraft", 0.18, 0.22, 0.11, 0.01, dx + 0.42, 0.87, dz - 0.06, 0, 0.25, 0);
      S.box("kraft", 0.18, 0.03, 0.08, dx + 0.42, 0.99, dz - 0.06, 0.35, 0.25, 0);
      S.add(rod(0, 0.14, 0.004, 0.004, 6), "black", dx + 0.05, 0.762, dz + 0.1, 0, 0.4, 0);
      // the corkboard over it, in its frame
      const BO = LAY.BOARD, fw = 0.045, fd = 0.045;
      S.box("cork", BO.w, BO.h, 0.03, BO.x, BO.y, PZ + 0.015);
      S.box("frameWood", BO.w + 2 * fw, fw, fd, BO.x, BO.y + BO.h / 2 + fw / 2, PZ + fd / 2);
      S.box("frameWood", BO.w + 2 * fw, fw, fd, BO.x, BO.y - BO.h / 2 - fw / 2, PZ + fd / 2);
      S.box("frameWood", fw, BO.h, fd, BO.x - BO.w / 2 - fw / 2, BO.y, PZ + fd / 2);
      S.box("frameWood", fw, BO.h, fd, BO.x + BO.w / 2 + fw / 2, BO.y, PZ + fd / 2);
    } else {
      // any other room: a mirror over the desk, the motel's folder on it
      S.box("frameWood", 0.9, 0.7, 0.02, dx, 1.5, PZ + 0.012);
      wz(S, "mirror", dx - 0.41, dx + 0.41, 1.19, 1.81, PZ + 0.027, 1);
      S.box("kraft", 0.22, 0.008, 0.3, dx - 0.3, 0.762, dz + 0.02, 0, 0.15, 0);
    }
    // ---- the dresser and the set on it ----
    const dcx = (DR.x0 + DR.x1) / 2, dcz = (DR.z0 + DR.z1) / 2, dl = DR.z1 - DR.z0;
    S.rbox("walnut", DR.x1 - DR.x0, DR.top - 0.06, dl, 0.012, dcx, (DR.top - 0.06) / 2 + 0.06, dcz);
    S.box("black", 0.44, 0.06, dl - 0.06, dcx + 0.02, 0.03, dcz);
    S.add(planeGeo(dl - 0.04, DR.top - 0.1), "dresserFace", DR.x0 - 0.005, (DR.top - 0.1) / 2 + 0.07, dcz, 0, -Math.PI / 2, 0);
    S.box("black", 0.2, 0.012, 0.28, dcx, DR.top + 0.006, LAY.TV_Z);
    S.box("black", 0.04, 0.12, 0.05, dcx + 0.02, DR.top + 0.06, LAY.TV_Z);
    S.rbox("black", 0.05, 0.44, 0.76, 0.012, dcx + 0.03, DR.top + 0.34, LAY.TV_Z);
    if (!o.story) S.add(new THREE.PlaneGeometry(0.7, 0.394), "tvOff", dcx - 0.001, DR.top + 0.34, LAY.TV_Z, 0, -Math.PI / 2, 0);
    // ---- the table under the window and its chair ----
    S.rbox("oak", TB.w, 0.035, TB.d, 0.01, TB.x, TB.top - 0.018, TB.z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      S.add(S.cyl(0.02, 0.018, TB.top - 0.035, 8), "steel", TB.x + sx * (TB.w / 2 - 0.07), (TB.top - 0.035) / 2, TB.z + sz * (TB.d / 2 - 0.07));
    }
    chair(S, TB.x + 0.92, TB.z + 0.03, Math.PI / 2 - 0.2);
    // ---- the heater and cooler under the window (its sleeve goes through the wall) ----
    const wcx = (U.WIN.x0 + U.WIN.x1) / 2;
    S.rbox("acUnit", 1.0, 0.46, 0.17, 0.02, wcx, 0.26, HZ - 0.085);
    S.box("grille", 0.9, 0.012, 0.09, wcx, 0.492, HZ - 0.1);
    S.box("grille", 0.86, 0.1, 0.006, wcx, 0.12, HZ - 0.172);
    // ---- the open closet in the alcove: two cheeks, a shelf, the rail ----
    const rcx = (RAIL.x0 + RAIL.x1) / 2, rcz = (RAIL.z0 + RAIL.z1) / 2;
    S.box("walnut", RAIL.x1 - RAIL.x0, 2.1, 0.02, rcx, 1.05, RAIL.z0);
    S.box("walnut", RAIL.x1 - RAIL.x0, 2.1, 0.02, rcx, 1.05, RAIL.z1);
    S.box("walnut", RAIL.x1 - RAIL.x0, 0.025, RAIL.z1 - RAIL.z0, rcx, 1.96, rcz);
    S.add(rod(-0.56, 0.56, 0.012, 0.012, 10).rotateY(Math.PI / 2), "steel", RAIL.x, RAIL.y, rcz);
    S.rbox("linen", 0.4, 0.1, 0.6, 0.03, RAIL.x, 2.03, rcz, 0, 0, 0, 2);                          // the spare blanket
    if (o.story) {
      // his shoes: a pair (they were two black bricks), each a sole, the vamp
      // over the toes, the heel counter round the dark opening
      for (const [sx, sz] of [[RAIL.x - 0.05, RAIL.z0 + 0.25], [RAIL.x - 0.03, RAIL.z0 + 0.4]]) {
        S.rbox("black", 0.3, 0.024, 0.105, 0.01, sx, 0.012, sz);
        const vamp = new THREE.SphereGeometry(0.06, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        vamp.scale(1.55, 0.95, 0.78);
        S.add(vamp, "black", sx - 0.055, 0.022, sz);
        S.rbox("black", 0.13, 0.085, 0.088, 0.025, sx + 0.075, 0.066, sz);
        S.add(S.cyl(0.036, 0.036, 0.004, 10).scale(1.25, 1, 1), "grille", sx + 0.07, 0.11, sz);
      }
    } else {
      // three bare hangers
      for (let i = 0; i < 3; i++) {
        const hz = RAIL.z0 + 0.3 + i * 0.27;
        S.box("oak", 0.4, 0.014, 0.012, RAIL.x, RAIL.y - 0.08, hz, 0, 0.1 * (i - 1), 0);
        S.add(S.cyl(0.003, 0.003, 0.08, 5), "steel", RAIL.x, RAIL.y - 0.04, hz);
      }
    }
    // ---- the luggage rack by the door: crossed legs, three straps ----
    const kcx = (RK.x0 + RK.x1) / 2, kcz = (RK.z0 + RK.z1) / 2, kw = RK.x1 - RK.x0 - 0.06, kd = RK.z1 - RK.z0;
    for (const s of [-1, 1]) {
      S.box("steel", 0.022, 0.62, 0.022, kcx + s * (kw / 2 - 0.02), RK.top / 2, kcz, 0.62, 0, 0);
      S.box("steel", 0.022, 0.62, 0.022, kcx + s * (kw / 2 - 0.02), RK.top / 2, kcz, -0.62, 0, 0);
    }
    for (const s of [-1, 1]) S.add(rod(-kw / 2, kw / 2, 0.012, 0.012, 6), "steel", kcx, RK.top - 0.012, kcz + s * (kd / 2 - 0.2));
    for (const s of [-1, 0, 1]) S.box("black", 0.05, 0.006, kd - 0.38, kcx + s * (kw / 2 - 0.1), RK.top, kcz);
    if (o.story) {
      // his hold-all on it
      S.rbox("black", 0.5, 0.26, 0.3, 0.08, kcx, RK.top + 0.135, kcz, 0, Math.PI / 2 + 0.08, 0, 3);
      S.add(rod(-0.16, 0.16, 0.01, 0.01, 6), "black", kcx, RK.top + 0.29, kcz, 0, Math.PI / 2 + 0.08, 0);
    }
  }

  /* ================================================================
     PARTS THE MOTEL AND THE HITMAN'S ROOM BOTH DRAW
     ================================================================ */
  // a brass-edged plate with one label off the plaque sheet, facing +z
  function plaque(S, label, w, x, y, z, ry) {
    const c = CELLS[label]; if (!c) return;
    const span = c[2] || 1, h = w / (2 * span);
    const u0 = c[0] / 4, u1 = (c[0] + span) / 4, v1 = 1 - c[1] / 8, v0 = 1 - (c[1] + 1) / 8;
    const co = Math.cos(ry || 0), si = Math.sin(ry || 0);
    S.box("black", w + 0.012, h + 0.012, 0.008, x, y, z, 0, ry || 0, 0);
    S.add(panelGeo(w, h, u0, v0, u1, v1), "plaques", x + si * 0.01, y, z + co * 0.01, 0, ry || 0, 0);
  }
  /* A room door's leaf, drawn round its hinge: the origin is the hinge line
     at the floor, the leaf runs to -x, its outside face looks +z. The slab,
     a kick plate, lever handles on both faces, the deadbolt, the peephole,
     the chain inside and the room's number outside. */
  function doorLeaf(S, o) {
    o = o || {};
    const D = U.DOOR, w = D.x1 - D.x0 - 0.01, h = D.h - 0.018, cx = -w / 2 - 0.005, t = 0.045;
    S.rbox("doorPaint", w, h, t, 0.006, cx, 0.015 + h / 2, 0);
    S.box("steel", w - 0.06, 0.2, 0.004, cx, 0.13, t / 2 + 0.002);                    // kick plate
    const hx = -w + 0.075;
    for (const s of [-1, 1]) {
      S.add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 14).rotateX(Math.PI / 2), "brass", hx, 1.0, s * (t / 2 + 0.006));
      S.add(rod(0, 0.11, 0.009, 0.008, 8), "brass", hx, 1.0, s * (t / 2 + 0.03));
      S.add(new THREE.CylinderGeometry(0.009, 0.009, 0.03, 8).rotateX(Math.PI / 2), "brass", hx, 1.0, s * (t / 2 + 0.018));
      S.add(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 12).rotateX(Math.PI / 2), "brass", hx, 1.14, s * (t / 2 + 0.007));   // deadbolt
    }
    S.add(new THREE.CylinderGeometry(0.008, 0.008, t + 0.012, 8).rotateX(Math.PI / 2), "brass", cx, 1.55, 0);                      // peephole
    S.box("brass", 0.02, 0.1, 0.01, hx - 0.015, 1.35, -t / 2 - 0.005);                                                           // the chain's plate
    if (o.label) plaque(S, o.label, 0.15, cx, 1.72, t / 2 + 0.005, 0);
    // three hinges on the hinge line
    for (const y of [0.25, 1.05, 1.85]) S.add(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 6), "steel", -0.004, y, t / 2 + 0.004);
  }

  /* One room's face on the covered walk (unit metres): stucco over a brick
     dado, the window in its aluminium frame, the cooler's sleeve under it,
     the door in its casing, the light beside it. o.closed draws the leaf
     shut and the curtains drawn; the hitman's room hangs its own door and
     glazes its own window (they move and break). */
  function unitFront(S, o) {
    o = o || {};
    const T = 0.14, OZ = U.OZ, zc = OZ - T / 2, H = U.WALL_H, D = U.DOOR, W = U.WIN, HX = U.HX;
    const x0 = -U.OX, x1 = HX;
    function piece(a, b, y0, y1) { if (b - a > 0.001 && y1 - y0 > 0.001) S.box("stucco", b - a, y1 - y0, T, (a + b) / 2, (y0 + y1) / 2, zc); }
    piece(x0, W.x0, 0, H); piece(W.x0, W.x1, 0, W.y0); piece(W.x0, W.x1, W.y1, H);
    piece(W.x1, D.x0, 0, H); piece(D.x0, D.x1, D.h, H); piece(D.x1, x1, 0, H);
    // brick to sill height under a sloped cap
    const BH = 0.88;
    function dado(a, b) {
      S.box("brick", b - a, BH, 0.03, (a + b) / 2, BH / 2, OZ + 0.015);
      S.box("concrete", b - a, 0.05, 0.07, (a + b) / 2, BH + 0.02, OZ + 0.03, 0.25, 0, 0);
    }
    dado(x0, D.x0 - 0.075); dado(D.x1 + 0.075, x1);
    // the window: head, sill, jambs, the bar down the middle
    const wcx = (W.x0 + W.x1) / 2, wcy = (W.y0 + W.y1) / 2, ww = W.x1 - W.x0, wh = W.y1 - W.y0;
    S.box("steel", ww + 0.1, 0.05, 0.07, wcx, W.y1 + 0.02, OZ - 0.005);
    S.box("steel", ww + 0.14, 0.045, 0.11, wcx, W.y0 - 0.02, OZ + 0.02);
    S.box("steel", 0.05, wh, 0.07, W.x0 - 0.02, wcy, OZ - 0.005);
    S.box("steel", 0.05, wh, 0.07, W.x1 + 0.02, wcy, OZ - 0.005);
    S.box("steel", 0.04, wh, 0.05, wcx, wcy, OZ - 0.03);
    if (o.let) {
      // a room somebody may be in: plain glass, and curtains that do not quite meet. Stand right at it and you see in; so does whoever looks for you
      const g = U.GAP, l = g.x0 - W.x0 + 0.03, r = W.x1 - g.x1 + 0.03;
      if (!CBZ.addBreakableGlass) wz(S, "glass", W.x0, W.x1, W.y0, W.y1, OZ - 0.045, 1);
      S.add(pleatGeo(l, wh + 0.04, 0.045, 7), "curtain", W.x0 - 0.03 + l / 2, W.y0 - 0.02, OZ - 0.105);
      S.add(pleatGeo(r, wh + 0.04, 0.045, 3), "curtain", W.x1 + 0.03 - r / 2, W.y0 - 0.02, OZ - 0.105);
    } else if (o.closed) {
      wz(S, "glassDark", W.x0, W.x1, W.y0, W.y1, OZ - 0.045, 1);
      S.add(pleatGeo(ww / 2 + 0.03, wh + 0.04, 0.045, 12), "curtain", wcx - ww / 4, W.y0 - 0.02, OZ - 0.105);
      S.add(pleatGeo(ww / 2 + 0.03, wh + 0.04, 0.045, 12), "curtain", wcx + ww / 4, W.y0 - 0.02, OZ - 0.105);
    }
    // the cooler's sleeve through the dado
    S.rbox("acUnit", 0.72, 0.42, 0.3, 0.02, wcx, 0.45, OZ + 0.15);
    S.box("grille", 0.6, 0.24, 0.012, wcx, 0.47, OZ + 0.303);
    for (let i = 0; i < 5; i++) S.box("acUnit", 0.6, 0.012, 0.016, wcx, 0.38 + i * 0.045, OZ + 0.31);
    // the door: casing, the liners through the wall, the sill plate
    const dcx = (D.x0 + D.x1) / 2;
    S.box("trim", 0.07, D.h + 0.05, 0.03, D.x0 - 0.035, (D.h + 0.05) / 2, OZ + 0.012);
    S.box("trim", 0.07, D.h + 0.05, 0.03, D.x1 + 0.035, (D.h + 0.05) / 2, OZ + 0.012);
    S.box("trim", D.x1 - D.x0 + 0.21, 0.07, 0.03, dcx, D.h + 0.035, OZ + 0.012);
    S.box("trim", 0.02, D.h, U.WT, D.x0 + 0.01, D.h / 2, U.HZ + U.WT / 2);
    S.box("trim", 0.02, D.h, U.WT, D.x1 - 0.01, D.h / 2, U.HZ + U.WT / 2);
    S.box("trim", D.x1 - D.x0, 0.02, U.WT, dcx, D.h - 0.01, U.HZ + U.WT / 2);
    S.box("steel", D.x1 - D.x0, 0.014, U.WT + 0.04, dcx, 0.007, U.HZ + U.WT / 2);
    if (o.closed) { S.push(D.x1, 0, U.HZ + U.WT / 2, 0); doorLeaf(S, { label: o.label }); S.pop(); }
    if (o.let && o.label) plaque(S, o.label, 0.15, D.x1 + 0.16, 1.62, OZ + 0.02, 0);          // his number is by the door: the door swings
    // the light by the door: a back plate, a glass jar, its cap
    const lx = D.x0 - 0.3;
    S.box("black", 0.11, 0.16, 0.03, lx, 1.98, OZ + 0.015);
    S.add(rod(0, 0.07, 0.012, 0.012, 6).rotateY(-Math.PI / 2), "black", lx, 2.03, OZ + 0.03);
    S.add(new THREE.CylinderGeometry(0.05, 0.042, 0.13, 12), "porch", lx, 1.95, OZ + 0.1);
    S.add(new THREE.CylinderGeometry(0.056, 0.056, 0.025, 12), "black", lx, 2.03, OZ + 0.1);
    // the mat
    S.box("rubber", 0.72, 0.018, 0.45, dcx, 0.009, OZ + 0.33);
    // the soffit light over the door
    S.add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14), "lampOn", dcx, H - 0.011, OZ + 0.8);
    S.add(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 14), "steel", dcx, H - 0.005, OZ + 0.8);
    // the rear wall's frosted window, from outside
    const BW = o.let ? U.BOUT : U.BWIN, bwx = (BW.x0 + BW.x1) / 2, bwy = (BW.y0 + BW.y1) / 2;
    const bw = BW.x1 - BW.x0, bh = BW.y1 - BW.y0;
    S.box("steel", bw + 0.1, 0.05, 0.07, bwx, BW.y1 + 0.025, -OZ - 0.03); S.box("steel", bw + 0.16, 0.05, 0.1, bwx, BW.y0 - 0.025, -OZ - 0.04);
    S.box("steel", 0.05, bh, 0.07, BW.x0 - 0.025, bwy, -OZ - 0.03); S.box("steel", 0.05, bh, 0.07, BW.x1 + 0.025, bwy, -OZ - 0.03);
    if (!o.let) {
      S.box("steel", 0.035, bh, 0.05, bwx, bwy, -OZ - 0.03);
      wz(S, "glassFrost", BW.x0, BW.x1, BW.y0, BW.y1, -OZ - 0.012, -1);
    }
    // a vent stack over the bathroom
    S.add(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8), "galv", -0.25, H + 0.16 + 0.21, -U.HZ + 0.3);
    S.add(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 8), "galv", -0.25, H + 0.16 + 0.43, -U.HZ + 0.3);
  }
  // a metal lawn chair on the walk: a tube frame, a pressed seat and back
  function lawnChair(S, x, z, ry, key) {
    S.push(x, 0, z, ry);
    S.rbox(key, 0.5, 0.03, 0.46, 0.012, 0, 0.4, 0);
    S.rbox(key, 0.5, 0.42, 0.03, 0.012, 0, 0.66, -0.23, 0.22, 0, 0);
    for (const s of [-1, 1]) {
      S.add(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), "steel", s * 0.25, 0.2, 0.2);
      S.add(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6), "steel", s * 0.25, 0.31, -0.2, -0.12, 0, 0);
      S.add(rod(-0.24, 0.24, 0.012, 0.012, 6).rotateY(Math.PI / 2), "steel", s * 0.25, 0.012, 0);
      S.add(rod(-0.2, 0.2, 0.012, 0.012, 6).rotateY(Math.PI / 2), "steel", s * 0.25, 0.58, 0);
    }
    S.pop();
  }

  /* ================================================================
     THE MOTEL. One L of rooms round a parking court on a city block (or,
     where the city has no block to give, a single row on open ground).
     LOT METRES: origin = the middle of the lot, +z = the street the court
     opens to, +x to the right as you face the building from that street.
     y = 0 is the lot's own ground; the walk and every floor stand SL above.

       COURT (a 30 x 30 m block; walls 0.6 m inside the lot line)

            rear street
        +------------------------------------------------+
        | laundry   |ice| 3  |  4  |  5  |  6  |   wing A, rooms face +z
        |   and     |   +----+-----+-----+-----+
        |  linen    +---+========== covered walk
        +-----------+ . |  P   P   P   P   P   P      (nose-in bays)
        |  2        | w |
        +-----------+ a |          the court
        |  1        | l |
        +-----------+ k |  P P P         planting, the sign
        | manager   |   | (facing the bed of shrubs)
        +-----------+   |
        |  OFFICE   |   |        <- in ->
        +-----------+---+--------[ kerb drop ]-----------+
            the street the lot's driveway is cut on (+z)

     wing B (the left one) faces +x into the court; its rooms run from the
     office at the street back to the corner. Rooms are numbered from the
     office round to the far end of wing A.
     ================================================================ */
  const SB = 0.6, WALK = 1.6, OVER = 1.75;
  let MOTEL = null;                 // the city's own (the hitman's): one, on its block
  const STOOD = [];                 // the rest: { lot, site, M } (CBZ.cityMotelStand)

  /* A PIECE AT A TIME, two and a half milliseconds each, when it is streamed (cityMotelStand); at once for whoever cannot wait. Nothing
     of it is in the world until it is whole: the group, the walls and the doors go in at the end. */
  function build(site) { const it = buildSteps(site); let q = it.next(); while (!q.done) q = it.next(); return q.value; }
  function* buildSteps(site) {
    const tired = CBZ.pacer(2.5);
    mats(); yield; tired(true);
    const yaw = Math.atan2(site.nx, site.nz), co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
    const G = new THREE.Group();
    G.name = "cityMotel";
    G.position.set(site.x, site.gy, site.z);
    G.rotation.y = yaw;
    G.userData.transient = false;
    const own = { geos: [], mat: {} };
    // I: the rooms next door, seen through a cut roof; R: the rooms somebody can walk into
    const S = new Batch(), I = new Batch({ lite: true }), R = new Batch({ lite: !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone") });
    const cols = [], plats = [], beds = [];
    const M = {
      root: site.root, lot: site.lot || null, group: G, x: site.x, z: site.z, gy: site.gy, yaw: yaw, plan: site.plan,
      rooms: [], bays: [], office: null, name: site.name || "Harbor Lights Motel", own: own, cols: cols, plats: plats, stalls: [], doors: [], lets: [], guestRooms: [], _pendingDoors: [],
    };
    // lot metres -> world
    function WL(lx, lz) { return { x: site.x + lx * co + lz * si, z: site.z - lx * si + lz * co }; }
    function solid(x0, z0, x1, z1, y0, y1, extra) {
      const a = WL(x0, z0), b = WL(x1, z1);
      const c = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), y0: site.gy + y0, y1: site.gy + y1, ref: G, _motel: true };
      if (extra) Object.assign(c, extra);
      cols.push(c);
      return c;
    }
    // Keep the glass out of the static merge. The wall already stops a body,
    // while its eyes opening admits a ray. Each sash shatters independently.
    const panes = [];
    function glaze(a, b, y0, y1, count) {
      if (!CBZ.addBreakableGlass) return;
      const dx = (b[0] - a[0]) / count, dz = (b[1] - a[1]) / count;
      for (let i = 0; i < count; i++) panes.push({
        x: a[0] + (i + 0.5) * dx, z: a[1] + (i + 0.5) * dz, y: SL + (y0 + y1) / 2,
        w: Math.abs(dx) || 0.03, d: Math.abs(dz) || 0.03, h: y1 - y0,
        ox: site.x, oy: site.gy, oz: site.z, yaw: yaw, solid: false, view: true, role: "motel"
      });
    }
    // a window in that wall (two points of it on the wall's line, `to` puts them on the lot): a look goes through the glass, core/losgrid.js losWalls
    function pane(c, xa, za, xb, zb, y0, y1, to) {
      const p = to(xa, za), q = to(xb, zb), a = WL(p[0], p[1]), b = WL(q[0], q[1]), X = c.maxX - c.minX >= c.maxZ - c.minZ;
      c.eyes = [X ? Math.min(a.x, b.x) : Math.min(a.z, b.z), X ? Math.max(a.x, b.x) : Math.max(a.z, b.z), site.gy + U.SL + y0, site.gy + U.SL + y1];
    }
    function deck(x0, z0, x1, z1) {
      const a = WL(x0, z0), b = WL(x1, z1);
      plats.push({ minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), top: site.gy + U.SL, _motel: true });
      S.box("concrete", x1 - x0, U.SL + 0.3, z1 - z0, (x0 + x1) / 2, (U.SL - 0.3) / 2, (z0 + z1) / 2);
    }
    const SL = U.SL, H = U.WALL_H, OZ = U.OZ, MOD = U.MOD, DEP = U.DEP, WT = U.WT, BH = 0.88;

    /* A WING, in its own metres: x along the row, the rear wall at z = -OZ,
       the fronts at z = +OZ, y = 0 the floor. w.at = [lot x, lot z, yaw] of
       its origin. Cells are laid left to right from w.x0; a room cell is one
       module (its own left wall and its clear width). */
    function* wing(w) {
      const wc = Math.round(Math.cos(w.at[2])), ws = Math.round(Math.sin(w.at[2]));
      const toLot = function (x, z) { return [w.at[0] + x * wc + z * ws, w.at[1] - x * ws + z * wc]; };
      const wsolid = function (x0, z0, x1, z1, y0, y1, extra) { const a = toLot(x0, z0), b = toLot(x1, z1); return solid(a[0], a[1], b[0], b[1], SL + y0, SL + y1, extra); };
      S.push(w.at[0], SL, w.at[1], w.at[2]); I.push(w.at[0], SL, w.at[1], w.at[2]); R.push(w.at[0], SL, w.at[1], w.at[2]);
      const T = 0.14;
      // the rear wall, and the two end walls where the wing has them
      { const o = U.BOUT, z = -OZ + T / 2; let from = w.rear[0], cx = w.x0;
        const strip = function (a, b, y0, y1) { if (b - a > 0.001) S.box("stucco", b - a, y1 - y0, T, (a + b) / 2, (y0 + y1) / 2, z); };
        for (const c of w.cells) { if (c.let) { const bx = cx + WT + U.HX; strip(from, bx + o.x0, 0, H); strip(bx + o.x0, bx + o.x1, 0, o.y0); strip(bx + o.x0, bx + o.x1, o.y1, H); from = bx + o.x1; } cx += c.w; }
        strip(from, w.rear[1], 0, H); }
      // the brick course runs right round the building
      S.box("brick", w.rear[1] - w.rear[0], BH, 0.03, (w.rear[0] + w.rear[1]) / 2, BH / 2, -OZ - 0.015);
      S.box("concrete", w.rear[1] - w.rear[0], 0.05, 0.07, (w.rear[0] + w.rear[1]) / 2, BH + 0.02, -OZ - 0.03, -0.25, 0, 0);
      let x = w.x0;
      for (const c of w.cells) {
        if (tired()) { yield; tired(true); }
        const cx0 = x, cx1 = x + c.w;
        // the cell's left wall (an outside wall on a wing's end, a party wall inside)
        // ("ext": the wing's own end; "stucco": a wall you can walk up to, as in the breezeway)
        if (c.wall !== false) {
          const kind = c.wall === "ext" ? "ext" : (c.wall === "stucco" || c.t === "alcove") ? "stucco" : "party";
          const z0 = -OZ + T, z1 = (c.t === "alcove" || (kind === "ext" && c.front === false)) ? OZ : OZ - T;
          if (kind === "ext") {
            S.box("stucco", T, H, z1 - z0, cx0 + T / 2, H / 2, (z0 + z1) / 2);
            S.box("brick", 0.03, BH, z1 + OZ, cx0 - 0.015, BH / 2, (z1 - OZ) / 2);
            S.box("concrete", 0.07, 0.05, z1 + OZ, cx0 - 0.03, BH + 0.02, (z1 - OZ) / 2, 0, 0, 0.25);
          } else if (c.t === "alcove") {
            // Alcove's left wall separates the breezeway from the furnished Laundry:
            // open behind the alcove back wall (into the water-heater bay) and cut
            // a real doorway [dz - 0.45, dz + 0.45] for the swinging LAUNDRY door.
            const aback = OZ - 3.0, dz = OZ - 1.25, d0 = dz - 0.45, d1 = dz + 0.45, dh = 2.08;
            S.box("stucco", WT - 0.02, H, d0 - aback, cx0 + WT / 2, H / 2, (aback + d0) / 2);
            S.box("stucco", WT - 0.02, H, z1 - d1, cx0 + WT / 2, H / 2, (d1 + z1) / 2);
            S.box("stucco", WT - 0.02, H - dh, d1 - d0, cx0 + WT / 2, dh + (H - dh) / 2, dz);
          } else S.box(kind === "stucco" ? "stucco" : "plaster", WT - 0.02, H, z1 - z0, cx0 + WT / 2, H / 2, (z0 + z1) / 2);
        }
        if (c.t === "room") {
          const bx = cx0 + WT + U.HX;
          const rec = { label: c.label, kind: c.kind || "guest", open: !!c.open, next: !!c.next, lot: toLot(bx, 0), yaw: w.at[2] };
          S.push(bx, 0, 0, 0);
          // The manager also has a furnished room behind a working locked door.
          const stay = !c.open && !c.let;
          unitFront(S, { closed: !c.open && !c.let && !stay, let: !!c.let || stay, label: c.label });
          if (c.sit) { lawnChair(S, 0.42, OZ + 0.42, 0.1, "chairTeal"); if (c.sit > 1) lawnChair(S, -1.98, OZ + 0.4, -0.12, "chairTeal"); }
          S.pop();
          if (c.let) {
            R.push(bx, 0, 0, 0); unitShell(R, true); if (tired()) { yield; tired(true); } unitBath(R, true); if (tired()) { yield; tired(true); } unitFurniture(R, {}); R.pop(); if (tired()) { yield; tired(true); }
            letRoom(rec, bx, wsolid, toLot, wc, ws);
          } else if (stay) {
            I.push(bx, 0, 0, 0); unitShell(I); if (tired()) { yield; tired(true); } unitBath(I); unitFurniture(I, {}); I.pop();
            letRoom(rec, bx, wsolid, toLot, wc, ws, true);
          } else {
            rec.cell = [cx0, cx1];
          }
          M.bays.push(rec);
          if (rec.kind === "guest") M.rooms.push(rec);
        } else if (c.t === "blind") {
          if (c.front !== false) {
            S.box("stucco", c.w, H, T, (cx0 + cx1) / 2, H / 2, OZ - T / 2);
            S.box("brick", c.w, BH, 0.03, (cx0 + cx1) / 2, BH / 2, OZ + 0.015);
            S.box("concrete", c.w, 0.05, 0.07, (cx0 + cx1) / 2, BH + 0.02, OZ + 0.03, 0.25, 0, 0);
            if (c.phone) payPhone((cx0 + cx1) / 2 + 0.1);
          }
          if (c.hollow) {
            // Walkable interior (Laundry room): perimeter wall colliders instead of a solid block
            wsolid(cx0, -OZ, cx1, -OZ + T, -0.4, H + 0.3);
            if (c.front !== false) wsolid(cx0, OZ - T, cx1, OZ, -0.4, H + 0.3);
            if (c.wall !== false) wsolid(cx0, -OZ, cx0 + (c.wall === "ext" ? T : WT), OZ, -0.4, H + 0.3);
          } else {
            wsolid(cx0, -OZ, cx1, OZ, -0.4, H + 0.3);
          }
        } else if (c.t === "alcove") {
          alcove(cx0, cx1, wsolid, toLot);
        }
        x = cx1;
      }
      if (w.endWall) {
        S.box("stucco", T, H, DEP - T, x + WT - T / 2, H / 2, T / 2); wsolid(x, -OZ, x + WT, OZ, -0.4, H + 0.3);
        S.box("brick", 0.03, BH, DEP, x + WT + 0.015, BH / 2, 0);
        S.box("concrete", 0.07, 0.05, DEP, x + WT + 0.03, BH + 0.02, 0, 0, 0, -0.25);
      }
      // the pay phone on the blank wall by the breezeway: a hooded board, the set, its handset on the hook, the book on the shelf
      function payPhone(px) {
        const z = OZ + 0.03;
        S.box("galv", 0.56, 0.95, 0.03, px, 1.45, z + 0.015);
        for (const sd of [-1, 1]) S.box("galv", 0.02, 0.95, 0.3, px + sd * 0.28, 1.45, z + 0.15);
        S.box("galv", 0.6, 0.025, 0.34, px, 1.935, z + 0.16);
        S.rbox("black", 0.26, 0.46, 0.14, 0.02, px + 0.03, 1.5, z + 0.1);
        S.box("steel", 0.14, 0.14, 0.012, px + 0.03, 1.5, z + 0.176);
        S.box("steel", 0.1, 0.03, 0.012, px + 0.03, 1.66, z + 0.176);
        S.box("steel", 0.08, 0.06, 0.012, px + 0.03, 1.36, z + 0.176);
        S.rbox("black", 0.055, 0.22, 0.055, 0.02, px - 0.15, 1.52, z + 0.1);
        S.rbox("black", 0.07, 0.05, 0.08, 0.015, px - 0.15, 1.62, z + 0.11); S.rbox("black", 0.07, 0.05, 0.08, 0.015, px - 0.15, 1.42, z + 0.11);
        S.add(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5), "steel", px - 0.12, 1.25, z + 0.1, 0, 0, 0.25);
        S.box("galv", 0.56, 0.02, 0.26, px, 1.0, z + 0.13);
        S.box("kraft", 0.2, 0.05, 0.26, px + 0.1, 1.035, z + 0.13, 0, 0.1, 0);
      }
      // posts along the walk's kerb, a plate under each and a cap over it
      for (const px of w.posts || []) {
        S.box("post", 0.09, H, 0.09, px, H / 2, OZ + WALK - 0.1);
        S.box("steel", 0.15, 0.015, 0.15, px, 0.008, OZ + WALK - 0.1);
        S.box("post", 0.16, 0.05, 0.16, px, H - 0.025, OZ + WALK - 0.1);
        wsolid(px - 0.06, OZ + WALK - 0.16, px + 0.06, OZ + WALK - 0.04, 0, H);
      }
      // the roof: a deck with a deep eave over the walk, a fascia round it, gravel on top
      const r0 = w.roof[0], r1 = w.roof[1], rz0 = -OZ - 0.3, rz1 = OZ + OVER;
      S.box("soffit", r1 - r0, 0.16, rz1 - rz0, (r0 + r1) / 2, H + 0.08, (rz0 + rz1) / 2);
      S.add(flatGeo(r0 + 0.06, r1 - 0.06, rz0 + 0.06, rz1 - 0.06), "roof", 0, H + 0.19, 0);
      const FH = 0.34, fy = H + 0.16 + 0.06 - FH / 2;
      const ff = w.fascia || [r0, r1];
      S.box("fascia", ff[1] - ff[0], FH, 0.05, (ff[0] + ff[1]) / 2, fy, rz1 + 0.025);
      S.box("fascia", r1 - r0 + 0.1, FH, 0.05, (r0 + r1) / 2, fy, rz0 - 0.025);
      if (w.capL !== false) S.box("fascia", 0.05, FH, rz1 - rz0, r0 - 0.025, fy, (rz0 + rz1) / 2);
      if (w.capR !== false) S.box("fascia", 0.05, FH, rz1 - rz0, r1 + 0.025, fy, (rz0 + rz1) / 2);
      // downpipes at the rear corners
      for (const dx of w.pipes || []) {
        S.box("galv", 0.07, H, 0.06, dx, H / 2, -OZ - 0.035);
        S.box("galv", 0.09, 0.03, 0.08, dx, 0.5, -OZ - 0.04); S.box("galv", 0.09, 0.03, 0.08, dx, 1.9, -OZ - 0.04);
      }
      S.pop(); I.pop(); R.pop();
    }

    /* A ROOM THAT IS LET: its walls and furniture as solids (the unit's own
       numbers, as city/hitman_room.js stands them), its door on a hinge with a
       lock (city/interior_programs.js CBZ.cityUnitDoors: whoever has the room
       opens it, anybody else picks, pries or kicks), and its bed. */
    function letRoom(rec, bx, wsolid, toLot, wc, ws, stay) {
      const D = U.DOOR, W = U.WIN, BD = U.BDOOR, HX = U.HX, HZ = U.HZ, OX = U.OX, OZ2 = U.OZ, IH = U.IH, PZ = U.PZ, PT = U.PT, BX = U.BX, AX = U.AX, top = H + 0.3;
      const put = function (x0, z0, x1, z1, y0, y1, noStep) { return wsolid(bx + x0, z0, bx + x1, z1, y0, y1, noStep ? { noStep: true } : null); };
      // the rear wall round the bathroom window: a sill, a lintel, and the sash itself while it is shut
      const O = U.BOUT; if (stay) put(-OX, -OZ2, OX, -HZ, -0.4, top);
      let shut = null; if (!stay) { put(-OX, -OZ2, O.x0, -HZ, -0.4, top); put(O.x1, -OZ2, OX, -HZ, -0.4, top); put(O.x0, -OZ2, O.x1, -HZ, -0.4, O.y0); put(O.x0, -OZ2, O.x1, -HZ, O.y1, top);
        shut = wsolid(bx + O.x0, -OZ2, bx + O.x1, -HZ, O.y0, O.y1, { noLook: true }); }
      put(-OX, -OZ2, -HX, OZ2, -0.4, top); put(HX, -OZ2, OX, OZ2, -0.4, top);
      glaze(toLot(bx + W.x0, OZ2 - 0.045), toLot(bx + W.x1, OZ2 - 0.045), W.y0, W.y1, 2);
      pane(put(-OX, HZ, D.x0, OZ2, -0.4, top), bx + U.GAP.x0, HZ, bx + U.GAP.x1, HZ, W.y0, W.y1, toLot); put(D.x1, HZ, OX, OZ2, -0.4, top); put(D.x0, HZ, D.x1, OZ2, D.h, top);
      put(-HX, PZ - PT, AX, PZ, 0, IH); put(BX, -HZ, AX, BD.z0, 0, IH); put(BX, BD.z1, AX, PZ - PT, 0, IH); put(BX, BD.z0, AX, BD.z1, BD.h, IH);
      const L = LAY, b = L.BED, d = L.DRESSER, t = L.TABLE;
      put(b.x0, b.z0, b.x1, b.z1, 0, 0.62);
      for (const q of [L.STAND_A, L.STAND_B]) put(q.x - 0.23, q.z - 0.22, q.x + 0.23, q.z + 0.22, 0, 0.6);
      put(L.DESK.x - L.DESK.w / 2, PZ, L.DESK.x + L.DESK.w / 2, PZ + L.DESK.d, 0, 0.76);
      put(d.x0, d.z0, d.x1, d.z1, 0, d.top); put(t.x - t.w / 2, t.z - t.d / 2, t.x + t.w / 2, t.z + t.d / 2, 0, t.top);
      put(L.RACK.x0, L.RACK.z0, L.RACK.x1, L.RACK.z1, 0, L.RACK.top, true); put(L.TUB.x0, L.TUB.z0, L.TUB.x1, L.TUB.z1, 0, L.TUB.h, true);
      put(L.TOILET.x - 0.23, -HZ, L.TOILET.x + 0.23, L.TOILET.z + 0.34, 0, 0.8, true); put(L.VANITY.x0, L.VANITY.z0, L.VANITY.x1, L.VANITY.z1, 0, L.VANITY.top);
      const at = function (x, z) { const q = toLot(bx + x, z), v = WL(q[0], q[1]); return { x: v.x, z: v.z }; };
      const dcx = (D.x0 + D.x1) / 2;
      if (stay) rec.guest = true; else rec.let = true;
      if (!stay) { const c = (O.x0 + O.x1) / 2, h = O.y1 - O.y0, sw = O.x1 - O.x0, B = new Batch(), g = new THREE.Group();
        for (const s of [-1, 1]) { B.box("steel", 0.04, h, 0.03, s * (sw / 2 - 0.02), h / 2, 0); B.box("steel", sw - 0.08, 0.04, 0.03, 0, h / 2 + s * (h / 2 - 0.02), 0); }
        wz(B, "glassFrost", -sw / 2 + 0.03, sw / 2 - 0.03, 0.03, h - 0.03, 0.004, 1); wz(B, "glassFrost", -sw / 2 + 0.03, sw / 2 - 0.03, 0.03, h - 0.03, -0.004, -1);
        B.finish(g, own, {}); const lp = toLot(bx + c, -HZ - U.WT / 2); g.position.set(lp[0], SL + O.y0, lp[1]); g.rotation.y = rec.yaw; G.add(g);
        rec.sash = { g: g, col: shut, y: SL + O.y0, up: h - 0.1, open: false, tub: at(c, -HZ + 0.42), out: at(c, -OZ2 - 0.95), top: site.gy + SL + L.TUB.h, room: rec }; }
      rec.walk = at(dcx, OZ2 + 0.75); rec.step = at(dcx - 0.25, HZ - 0.75); rec.hide = at(0.75, -0.35); rec.door = null;     // outside the door, just inside it (clear of the luggage rack), out of its line
      // along the row, in the world: the wing's own x axis on the lot, turned with the lot
      const rx = wc * co - ws * si, rz = -wc * si - ws * co;
      M._pendingDoors.push({ lotPt: toLot(bx + dcx, HZ + U.WT / 2), col: wsolid(bx + D.x0, HZ, bx + D.x1, OZ2, 0, D.h, { door: true }), w: D.x1 - D.x0, h: D.h, label: "Room " + rec.label, hex: 0x95170c, dir: [rx, rz], hinge: 1, side: -1, room: rec });
      const by = M.yaw + rec.yaw, bc = at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), hd = at(b.x0 - 1, (b.z0 + b.z1) / 2);
      beds.push({ room: rec, x: bc.x, z: bc.z, hx: hd.x - bc.x, hz: hd.z - bc.z, len: b.x1 - b.x0, yaw: by });
      // (the room beside the cheap one is lived in tonight: city/motelnight.js. The clerk does not let it.)
      rec.site = M.lot; if (rec.kind === "manager") M.manager = rec; else if (stay) M.guestRooms.push(rec); else if (rec.next) M.next = rec; else M.lets.push(rec);
    }

    /* The breezeway: an open bay with the ice chest and the soda machine,
       the laundry's door in its side wall. */
    function alcove(cx0, cx1, wsolid, toLot) {
      const T = 0.14, back = OZ - 3.0, ax0 = cx0 + WT, mid = (ax0 + cx1) / 2;
      const dz = OZ - 1.25, d0 = dz - 0.45, d1 = dz + 0.45;
      S.box("stucco", cx1 - ax0, H, T, mid, H / 2, back - T / 2);
      // Perimeter colliders around the water-heater bay behind the alcove and split around the laundry doorway
      wsolid(cx0, -OZ, cx1, -OZ + T, -0.4, H + 0.3);
      wsolid(ax0, back - T, cx1, back, -0.4, H + 0.3);
      wsolid(cx1 - 0.02, -OZ, cx1 + 0.04, back, -0.4, H + 0.3);
      wsolid(cx0, back, ax0, d0, -0.4, H + 0.3);
      wsolid(cx0, d1, ax0, OZ, -0.4, H + 0.3);
      // the hanging sign across the opening
      S.box("post", 1.5, 0.34, 0.06, mid, H - 0.3, OZ - 0.1);
      S.add(panelGeo(1.42, 0.28, 0, 0, 1, 1), "signIce", mid, H - 0.3, OZ - 0.058);
      for (const s of [-1, 1]) S.box("steel", 0.02, 0.14, 0.02, mid + s * 0.6, H - 0.07, OZ - 0.1);
      // the laundry's door in the side wall: real framed opening + hinged swinging leaf
      S.box("trim", WT + 0.03, 2.1, 0.07, cx0 + WT / 2, 1.05, d0 - 0.035); S.box("trim", WT + 0.03, 2.1, 0.07, cx0 + WT / 2, 1.05, d1 + 0.035);
      S.box("trim", WT + 0.03, 0.07, 1.02, cx0 + WT / 2, 2.1, dz);
      plaque(S, "LAUNDRY", 0.3, ax0 + 0.025, 2.28, dz, Math.PI / 2);
      const dCol = wsolid(cx0, d0, ax0, d1, 0, 2.08, { door: true });
      const lotPt = toLot(cx0 + WT / 2, dz);
      M._pendingDoors.push({ lotPt: lotPt, col: dCol, w: d1 - d0, h: 2.08, label: "Laundry", hex: 0x2f7377 });
      // the ice chest: a white cabinet on legs, two slanted doors, the compressor's grille over them
      const ix = ax0 + 0.72, iz = back + 0.42;
      S.rbox("iceWhite", 1.2, 1.55, 0.74, 0.03, ix, 0.92, iz);
      for (const s of [-1, 1]) for (const q of [-1, 1]) S.box("steel", 0.06, 0.15, 0.06, ix + s * 0.52, 0.075, iz + q * 0.3);
      for (const s of [-1, 1]) {
        S.rbox("iceWhite", 0.54, 0.7, 0.05, 0.015, ix + s * 0.29, 0.75, iz + 0.385, -0.1, 0, 0);
        S.box("steel", 0.03, 0.22, 0.03, ix + s * 0.08, 0.8, iz + 0.43);
      }
      S.add(panelGeo(1.0, 0.5, 320 / 512, 1 - 290 / 512, 1, 1), "machines", ix, 1.38, iz + 0.382);
      S.box("grille", 1.1, 0.14, 0.02, ix, 1.78, iz + 0.36);
      wsolid(ix - 0.6, iz - 0.37, ix + 0.6, iz + 0.42, 0, 1.75, { noStep: true });
      // the soda machine: a cabinet, the lit front, the coin plate, the chute
      const sx = cx1 - 0.6, sz = back + 0.44;
      S.rbox("machineRed", 0.92, 1.83, 0.8, 0.025, sx, 0.94, sz);
      S.box("black", 0.8, 0.05, 0.7, sx, 0.025, sz);
      S.add(panelGeo(0.8, 1.42, 0, 0, 192 / 512, 1), "machines", sx - 0.03, 1.06, sz + 0.412);
      S.box("black", 0.5, 0.16, 0.03, sx - 0.05, 0.22, sz + 0.4);
      S.box("steel", 0.078, 0.3, 0.02, sx + 0.414, 1.1, sz + 0.408);      // (beside the lit front, not half over it)
      wsolid(sx - 0.46, sz - 0.4, sx + 0.46, sz + 0.42, 0, 1.85, { noStep: true });
      // a bin, the drain in the floor, the light overhead
      S.add(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 12), "galv", ax0 + 0.3, 0.31, OZ - 0.35);
      S.add(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 12), "black", ax0 + 0.3, 0.63, OZ - 0.35);
      S.add(new THREE.CylinderGeometry(0.08, 0.08, 0.006, 10), "steel", mid, 0.004, back + 1.5);
      S.rbox("lampOn", 0.9, 0.05, 0.16, 0.02, mid, H - 0.03, back + 1.5);
    }

    /* THE OFFICE, in its own metres: origin = the middle of its floor, +z =
       the wall with the street door, +x = the court. A counter runs across
       it: the public stand in front (the door, the window, two chairs), the
       clerk works behind (the key board, the night window, the safe under
       the counter where no one at the door can see it, the door marked
       PRIVATE to the manager's unit). */
    function office(ox, oz, o) {
      const hx = 3.8, hz = (o.depth - 2 * WT) / 2, T = 0.14, OH = 2.6;
      const toLot = function (x, z) { return [ox + x, oz + z]; };
      const osolid = function (x0, z0, x1, z1, y0, y1, extra) { const a = toLot(x0, z0), b = toLot(x1, z1); return solid(a[0], a[1], b[0], b[1], SL + y0, SL + y1, extra); };
      S.push(ox, SL, oz, 0);
      const ex = hx + WT, ez = hz + WT;
      const DO = { x0: 1.6, x1: 2.6, h: 2.1 }, SW = { x0: -3.1, x1: 0.9, y0: 0.96, y1: 2.25 }, KXr = 2.3;
      function wallZ(a, b, y0, y1, z) { if (b - a > 0.001 && y1 - y0 > 0.001) S.box("stucco", b - a, y1 - y0, T, (a + b) / 2, (y0 + y1) / 2, z); }
      function wallX(a, b, y0, y1, x) { if (b - a > 0.001 && y1 - y0 > 0.001) S.box("stucco", T, y1 - y0, b - a, x, (y0 + y1) / 2, (a + b) / 2); }
      // the street wall: the shop window and the door
      const fz = ez - T / 2;
      wallZ(-ex, SW.x0, 0, H, fz); wallZ(SW.x0, SW.x1, 0, SW.y0, fz); wallZ(SW.x0, SW.x1, SW.y1, H, fz);
      wallZ(SW.x1, DO.x0, 0, H, fz); wallZ(DO.x0, DO.x1, DO.h, H, fz); wallZ(DO.x1, ex, 0, H, fz);
      for (const q of [[-ex, DO.x0 - 0.08], [DO.x1 + 0.08, ex]]) {
        S.box("brick", q[1] - q[0], BH, 0.03, (q[0] + q[1]) / 2, BH / 2, ez + 0.015);
        S.box("concrete", q[1] - q[0], 0.05, 0.07, (q[0] + q[1]) / 2, BH + 0.02, ez + 0.03, 0.25, 0, 0);
      }
      const swx = (SW.x0 + SW.x1) / 2, swy = (SW.y0 + SW.y1) / 2, sww = SW.x1 - SW.x0, swh = SW.y1 - SW.y0;
      S.box("steel", sww + 0.12, 0.06, 0.09, swx, SW.y1 + 0.03, ez - 0.02); S.box("steel", sww + 0.16, 0.06, 0.13, swx, SW.y0 - 0.03, ez);
      for (const fx of [SW.x0 - 0.03, SW.x0 + sww / 3, SW.x0 + 2 * sww / 3, SW.x1 + 0.03]) S.box("steel", 0.06, swh, 0.09, fx, swy, ez - 0.02);
      glaze(toLot(SW.x0, ez - 0.03), toLot(SW.x1, ez - 0.03), SW.y0, SW.y1, 3);      // (a pane is 3 cm deep: between the faces of its bars, and before the sign behind it)
      if (!CBZ.addBreakableGlass) wz(S, "glass", SW.x0, SW.x1, SW.y0, SW.y1, ez - 0.05, 1);
      pane(osolid(-ex, hz, DO.x0, ez, -0.4, H + 0.3), SW.x0, hz, SW.x1, hz, SW.y0, SW.y1, toLot); osolid(DO.x1, hz, ex, ez, -0.4, H + 0.3); osolid(DO.x0, hz, DO.x1, ez, DO.h, H + 0.3);
      // the door: an aluminium frame, the glazed leaf standing open into the room
      S.box("steel", 0.06, DO.h + 0.06, WT + 0.02, DO.x0 - 0.03, (DO.h + 0.06) / 2, hz + WT / 2);
      S.box("steel", 0.06, DO.h + 0.06, WT + 0.02, DO.x1 + 0.03, (DO.h + 0.06) / 2, hz + WT / 2);
      S.box("steel", DO.x1 - DO.x0 + 0.12, 0.06, WT + 0.02, (DO.x0 + DO.x1) / 2, DO.h + 0.03, hz + WT / 2);
      S.box("steel", DO.x1 - DO.x0, 0.016, WT + 0.06, (DO.x0 + DO.x1) / 2, 0.008, hz + WT / 2);
      S.push(DO.x1 - 0.02, 0, hz + 0.02, 0);
      const lw = DO.x1 - DO.x0 - 0.05;
      S.box("steel", 0.045, DO.h - 0.03, 0.07, 0, DO.h / 2, -0.035); S.box("steel", 0.045, DO.h - 0.03, 0.07, 0, DO.h / 2, -lw + 0.035);
      S.box("steel", 0.045, 0.09, lw, 0, DO.h - 0.06, -lw / 2); S.box("steel", 0.045, 0.22, lw, 0, 0.125, -lw / 2); S.box("steel", 0.045, 0.06, lw, 0, 1.0, -lw / 2);
      wx(S, "glass", -lw + 0.07, -0.07, 0.235, DO.h - 0.105, -0.01, -1);
      S.add(rod(0, 0.3, 0.012, 0.012, 8).rotateY(Math.PI / 2), "steel", -0.05, 1.05, -lw + 0.3);
      S.pop();
      osolid(DO.x1 - 0.06, hz - lw, DO.x1 + 0.02, hz, 0, DO.h);
      // the sign over the door, the hours on the glass
      S.box("fascia", 1.5, 0.35, 0.1, (DO.x0 + DO.x1) / 2, 2.34, ez + 0.06);       // (under the edge of the eave: at 2.42 the eave took the tops of the letters from the street)
      S.add(panelGeo(1.2, 0.3, 0, 0, 1, 1), "signOffice", (DO.x0 + DO.x1) / 2, 2.34, ez + 0.122);
      S.box("black", 0.7, 0.2, 0.05, swx, 2.0, ez - 0.09);
      S.add(panelGeo(0.66, 0.165, 0, 0, 1, 1), "signVacancy", swx, 2.0, ez - 0.053);
      // the court wall (the night window) and the wall on the side street (a window)
      const NW = o.row ? null : { z0: -2.25, z1: -0.95, y0: 1.0, y1: 2.0 }, RW = { z0: 0.5, z1: 2.1, y0: 0.95, y1: 2.05 };
      const cx = ex - T / 2, rx = -ex + T / 2;
      if (NW) {
        wallX(-ez, NW.z0, 0, H, cx); wallX(NW.z0, NW.z1, 0, NW.y0, cx); wallX(NW.z0, NW.z1, NW.y1, H, cx); wallX(NW.z1, ez - T, 0, H, cx);
        const nz = (NW.z0 + NW.z1) / 2, ny = (NW.y0 + NW.y1) / 2;
        S.box("steel", 0.08, 0.05, NW.z1 - NW.z0 + 0.1, ex - 0.01, NW.y1 + 0.02, nz); S.box("steel", 0.08, NW.y1 - NW.y0, 0.05, ex - 0.01, ny, NW.z0 - 0.02); S.box("steel", 0.08, NW.y1 - NW.y0, 0.05, ex - 0.01, ny, NW.z1 + 0.02);
        S.box("steel", 0.3, 0.035, NW.z1 - NW.z0 + 0.14, ex + 0.08, NW.y0 - 0.015, nz);          // the shelf you sign on
        glaze(toLot(ex - 0.05, NW.z0), toLot(ex - 0.05, NW.z1), NW.y0, NW.y1, 1);
        if (!CBZ.addBreakableGlass) wx(S, "glass", NW.z0, NW.z1, NW.y0, NW.y1, ex - 0.05, 1);
        plaque(S, "RING BELL", 0.3, ex + 0.008, 2.14, nz, Math.PI / 2);
      } else wallX(-ez, ez - T, 0, H, cx);
      wallX(-ez, RW.z0, 0, H, rx); wallX(RW.z0, RW.z1, 0, RW.y0, rx); wallX(RW.z0, RW.z1, RW.y1, H, rx); wallX(RW.z1, ez - T, 0, H, rx);
      const rwz = (RW.z0 + RW.z1) / 2, rwy = (RW.y0 + RW.y1) / 2;
      S.box("steel", 0.08, 0.05, RW.z1 - RW.z0 + 0.1, -ex + 0.01, RW.y1 + 0.02, rwz); S.box("steel", 0.1, 0.05, RW.z1 - RW.z0 + 0.14, -ex - 0.01, RW.y0 - 0.02, rwz);
      S.box("steel", 0.08, RW.y1 - RW.y0, 0.05, -ex + 0.01, rwy, RW.z0 - 0.02); S.box("steel", 0.08, RW.y1 - RW.y0, 0.05, -ex + 0.01, rwy, RW.z1 + 0.02);
      S.box("steel", 0.05, RW.y1 - RW.y0, 0.04, -ex + 0.03, rwy, rwz);
      glaze(toLot(-ex + 0.05, RW.z0), toLot(-ex + 0.05, RW.z1), RW.y0, RW.y1, 2);
      if (!CBZ.addBreakableGlass) wx(S, "glass", RW.z0, RW.z1, RW.y0, RW.y1, -ex + 0.05, -1);
      pane(osolid(-ex, -ez, -hx, ez, -0.4, H + 0.3), -hx, RW.z0, -hx, RW.z1, RW.y0, RW.y1, toLot);
      const courtWall = osolid(hx, -ez, ex, ez, -0.4, H + 0.3);
      if (NW) pane(courtWall, hx, NW.z0, hx, NW.z1, NW.y0, NW.y1, toLot);
      // the back wall: a party wall with the manager's unit in the court, an outside wall in a row
      if (o.row) S.box("stucco", 2 * ex, H, T, 0, H / 2, -ez + T / 2);
      else S.box("plaster", 2 * hx, H, WT - 0.02, 0, H / 2, -hz - WT / 2);
      osolid(-ex, -ez, ex, -hz, -0.4, H + 0.3);
      // ---- inside ----
      S.add(flatGeo(-hx, hx, -hz, hz), "vinyl", 0, 0.012, 0);
      S.add(flatGeo(-hx, hx, -hz, hz, true), "ceiling", 0, OH, 0);
      wz(S, "officePaint", -hx, hx, 0, OH, -hz, 1);
      wx(S, "officePaint", -hz, RW.z0, 0, OH, -hx, 1); wx(S, "officePaint", RW.z0, RW.z1, 0, RW.y0, -hx, 1); wx(S, "officePaint", RW.z0, RW.z1, RW.y1, OH, -hx, 1); wx(S, "officePaint", RW.z1, hz, 0, OH, -hx, 1);
      if (NW) { wx(S, "officePaint", -hz, NW.z0, 0, OH, hx, -1); wx(S, "officePaint", NW.z0, NW.z1, 0, NW.y0, hx, -1); wx(S, "officePaint", NW.z0, NW.z1, NW.y1, OH, hx, -1); wx(S, "officePaint", NW.z1, hz, 0, OH, hx, -1); }
      else wx(S, "officePaint", -hz, hz, 0, OH, hx, -1);
      wz(S, "officePaint", -hx, SW.x0, 0, OH, hz, -1); wz(S, "officePaint", SW.x0, SW.x1, 0, SW.y0, hz, -1); wz(S, "officePaint", SW.x0, SW.x1, SW.y1, OH, hz, -1);
      wz(S, "officePaint", SW.x1, DO.x0, 0, OH, hz, -1); wz(S, "officePaint", DO.x0, DO.x1, DO.h, OH, hz, -1); wz(S, "officePaint", DO.x1, hx, 0, OH, hz, -1);
      // a timber dado round the public side, baseboards
      S.box("walnut", SW.x0 + hx, 0.9, 0.02, (SW.x0 - hx) / 2, 0.45, hz - 0.01);
      S.box("walnut", 0.02, 0.9, hz - 0.2, -hx + 0.01, 0.45, (hz + 0.2) / 2);
      S.box("walnut", 0.02, 0.9, hz - 0.2, hx - 0.01, 0.45, (hz + 0.2) / 2);
      S.box("walnut", DO.x0 - SW.x1, 0.9, 0.02, (SW.x1 + DO.x0) / 2, 0.45, hz - 0.01); S.box("walnut", hx - DO.x1, 0.9, 0.02, (DO.x1 + hx) / 2, 0.45, hz - 0.01);
      // what a guest reads while he waits: the rules by the door, the hour on the wall behind the desk
      plaque(S, "NO SMOKING", 0.3, hx - 0.025, 1.55, 1.3, -Math.PI / 2);
      plaque(S, "CHECK OUT 11", 0.42, KXr, 1.52, -hz + 0.02, 0);
      // the brick course outside, on the side street and on the court
      S.box("brick", 0.03, BH, 2 * ez, -ex - 0.015, BH / 2, 0); S.box("concrete", 0.07, 0.05, 2 * ez, -ex - 0.03, BH + 0.02, 0, 0, 0, 0.25);
      if (!o.row) { S.box("brick", 0.03, BH, 2 * ez, ex + 0.015, BH / 2, 0); S.box("concrete", 0.07, 0.05, 2 * ez, ex + 0.03, BH + 0.02, 0, 0, 0, -0.25); }
      S.box("baseboard", 2 * hx, 0.09, 0.014, 0, 0.045, -hz + 0.007);
      // the counter: a panelled front, a top with a lip for the guest to write on, the flap at the far end
      const CZ0 = -0.45, CZ1 = 0.2, CX0 = -2.7, ccz = (CZ0 + CZ1) / 2;
      S.box("walnut", hx - CX0, 0.92, 0.5, (CX0 + hx) / 2, 0.56, ccz - 0.05);
      for (let px = CX0 + 0.55; px < hx - 0.3; px += 1.06) S.box("oak", 0.9, 0.66, 0.012, px, 0.56, ccz + 0.206);
      S.rbox("oak", hx - CX0 + 0.04, 0.045, 0.72, 0.012, (CX0 + hx) / 2 - 0.02, 1.045, ccz);
      S.box("black", hx - CX0 - 0.06, 0.1, 0.4, (CX0 + hx) / 2, 0.05, ccz - 0.06);
      osolid(CX0, CZ0, hx, CZ1 + 0.03, 0, 1.07, { noStep: true });
      // the flap is up and the half door under it stands open against the wall: the way to the clerk's side,
      // the key board and the safe (down, it was a wall: nobody but the clerk could ever be back there)
      const FW = CX0 + hx;
      S.rbox("oak", 0.04, FW - 0.04, 0.6, 0.01, -hx + 0.03, 1.065 + (FW - 0.04) / 2, ccz);
      S.box("walnut", 0.035, 0.86, FW - 0.06, -hx + 0.045, 0.52, CZ1 - 0.12 - (FW - 0.06) / 2);
      plaque(S, "STAFF ONLY", 0.26, CX0 + 0.55, 0.72, ccz + 0.216, 0);
      // on the counter: the bell, the register, the card pad and its pen, the plate
      S.add(new THREE.CylinderGeometry(0.045, 0.05, 0.012, 14), "black", 0.4, 1.074, ccz + 0.12);
      const bell = new THREE.SphereGeometry(0.04, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      S.add(bell, "brass", 0.4, 1.078, ccz + 0.12);
      S.add(new THREE.CylinderGeometry(0.006, 0.006, 0.016, 6), "brass", 0.4, 1.124, ccz + 0.12);
      S.rbox("caseTrim", 0.36, 0.14, 0.34, 0.015, 1.9, 1.138, ccz - 0.08);
      S.box("black", 0.3, 0.1, 0.02, 1.9, 1.24, ccz - 0.22, 0.5, 0, 0);
      S.box("ceramic", 0.3, 0.012, 0.16, 1.9, 1.214, ccz + 0.0, -0.3, 0, 0);
      S.box("kraft", 0.2, 0.012, 0.14, -0.6, 1.074, ccz + 0.14, 0, 0.12, 0);
      S.add(rod(0, 0.13, 0.004, 0.004, 6), "black", -0.42, 1.082, ccz + 0.16, 0, 0.5, 0);
      // behind it: the key board on the back wall, the clerk's stool, the cabinet, the safe under the counter
      const KX = 0.9;
      S.box("walnut", 1.1, 0.74, 0.03, KX, 1.52, -hz + 0.015);
      const nk = M.keys || 8;
      for (let k = 0; k < nk; k++) {
        const kx = KX - 0.42 + (k % 4) * 0.28, ky = 1.7 - Math.floor(k / 4) * 0.34;
        S.add(rod(0, 0.03, 0.004, 0.004, 5).rotateY(-Math.PI / 2), "brass", kx, ky, -hz + 0.03);
        if (k !== M.hitKey) { S.box("brass", 0.012, 0.05, 0.004, kx, ky - 0.03, -hz + 0.05); S.rbox("machineRed", 0.045, 0.085, 0.006, 0.002, kx, ky - 0.1, -hz + 0.05); }
      }
      chair(S, 0.9, -1.02, Math.PI);
      osolid(0.68, -1.25, 1.12, -0.8, 0, 0.5, { noStep: true });
      const seat = toLot(0.9, -1.02);
      // (the anchor is the floor under the chair; the cushion is the chair's seat: entities/moves_posture.js)
      M.seat = { x: seat[0], y: SL, z: seat[1], yaw: 0, cushionH: 0.48, floorBelow: 0 };
      const dk = toLot(1.9, -0.98), dc = toLot(1.9, 0.85), dw = WL(dk[0], dk[1]), dq = WL(dc[0], dc[1]);
      M.desk = { x: dw.x, z: dw.z, face: M.yaw, front: { x: dq.x, z: dq.z } };
      S.rbox("caseTrim", 0.46, 1.32, 0.6, 0.01, -1.3, 0.66, -hz + 0.31);
      for (let k = 0; k < 4; k++) { S.box("black", 0.4, 0.004, 0.004, -1.3, 0.2 + k * 0.32, -hz + 0.612); S.box("steel", 0.12, 0.02, 0.02, -1.3, 0.3 + k * 0.32, -hz + 0.62); }
      osolid(-1.53, -hz, -1.07, -hz + 0.62, 0, 1.32, { noStep: true });
      S.rbox("gunMetal", 0.46, 0.5, 0.44, 0.012, 3.1, 0.25, CZ0 - 0.27);
      S.add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14).rotateX(Math.PI / 2), "steel", 3.1, 0.3, CZ0 - 0.5);
      osolid(2.86, CZ0 - 0.5, 3.34, CZ0, 0, 0.5, { noStep: true });
      // wall clock on the back office wall
      S.add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 20).rotateX(Math.PI / 2), "ceramic", -0.4, 2.2, -hz + 0.015);
      if (CBZ.clock && CBZ.clock.hang) { const p = toLot(-0.4, -hz + 0.03); CBZ.clock.hang({ group: G, x: p[0], y: SL + 2.2, z: p[1], r: 0.15, d1: 0.004, d2: 0.007 }); }
      // the public side: a chair and a low table under the side window, a chair under the shop window, a rack of leaflets by the door, a plant behind it
      chair(S, -3.3, 2.52, -Math.PI / 2); chair(S, -2.35, hz - 0.32, 0);
      S.rbox("oak", 0.45, 0.03, 0.45, 0.01, -3.35, 0.45, 1.89); S.box("oak", 0.05, 0.44, 0.05, -3.35, 0.22, 1.89);
      S.box("kraft", 0.2, 0.01, 0.27, -3.35, 0.47, 1.89, 0, 0.3, 0);
      osolid(-hx, 1.6, -3.05, 2.77, 0, 0.5, { noStep: true }); osolid(-2.59, hz - 0.55, -2.11, hz - 0.05, 0, 0.5, { noStep: true });      // (clear of the way to the flap)
      S.box("black", 0.42, 0.9, 0.05, 1.24, 1.35, hz - 0.03);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S.box(["kraft", "ceramic", "machineRed"][(r + c) % 3], 0.11, 0.2, 0.012, 1.11 + c * 0.13, 1.05 + r * 0.29, hz - 0.066, 0.1, 0, 0);
      S.add(new THREE.CylinderGeometry(0.19, 0.15, 0.34, 12), "brick", 3.35, 0.17, hz - 0.45);
      const bush = new THREE.SphereGeometry(0.36, 10, 8); bush.scale(1, 1.5, 1);
      S.add(bush, "hedge", 3.35, 0.9, hz - 0.45);
      osolid(3.1, hz - 0.7, hx, hz - 0.2, 0, 1.3, { noStep: true });
      S.box("rubber", 0.9, 0.018, 0.6, (DO.x0 + DO.x1) / 2, 0.009, hz - 0.4);
      // two strip lights
      for (const lz of [-1.6, 1.3]) { S.box("steel", 1.3, 0.04, 0.2, 0, OH - 0.02, lz); S.rbox("lampOn", 1.22, 0.03, 0.14, 0.01, 0, OH - 0.05, lz); }
      S.pop();
      const od = toLot((DO.x0 + DO.x1) / 2, ez), oi = toLot((DO.x0 + DO.x1) / 2, hz - 1.6);
      M.office = { door: WL(od[0], od[1]), inside: WL(oi[0], oi[1]), room: { a: WL(ox - hx, oz - hz), b: WL(ox + hx, oz + hz) } };   // (room: its clear inside, for the night's light)
    }

    /* What is in the corner block, behind the door marked LAUNDRY (lot metres;
       x0..x1, z0..z1 = its clear inside along the side street): the machines
       on the street wall, the folding table, the shelves of linen, the cart,
       and behind the breezeway the two water heaters and the mop sink. */
    function laundry(x0, z0, x1, z1, bx1, bz1) {
      I.push(0, SL, 0, 0);
      // five machines along the side-street wall: three washers, two dryers
      for (let k = 0; k < 5; k++) {
        const mz = z0 + 0.5 + k * 0.72, mx = x0 + 0.38, dry = k > 2;
        I.box("iceWhite", 0.72, 0.9, 0.68, mx, 0.45, mz);
        I.box("steel", 0.72, 0.1, 0.68, mx, 0.95, mz);
        I.add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 14).rotateZ(Math.PI / 2), dry ? "steel" : "glassDark", mx + 0.365, 0.45, mz);
        I.add(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 14).rotateZ(Math.PI / 2), "steel", mx + 0.355, 0.45, mz);
      }
      // the folding table, three stacks on it
      const tx = (x0 + x1) / 2 + 0.3, tz = z0 + 2.6;
      I.box("oak", 2.0, 0.04, 0.9, tx, 0.9, tz);
      for (const sx of [-0.9, 0.9]) for (const sz of [-0.38, 0.38]) I.box("steel", 0.04, 0.88, 0.04, tx + sx, 0.44, tz + sz);
      for (let k = 0; k < 3; k++) I.box("linen", 0.45, 0.12 + k * 0.06, 0.6, tx - 0.65 + k * 0.62, 0.98 + k * 0.03, tz);
      // linen shelving along the rear wall: three bays, four shelves, folded sheets and towels
      for (let bay = 0; bay < 3; bay++) {
        const sx = x0 + 2.2 + bay * 1.3, sz = z0 + 0.3;
        for (const px of [-0.6, 0.6]) for (const pz of [-0.24, 0.24]) I.box("steel", 0.04, 2.0, 0.04, sx + px, 1.0, sz + pz);
        for (let sh = 0; sh < 4; sh++) {
          I.box("steel", 1.24, 0.03, 0.52, sx, 0.25 + sh * 0.55, sz);
          for (let q = 0; q < 2; q++) I.box("linen", 0.5, 0.3, 0.4, sx - 0.3 + q * 0.6, 0.42 + sh * 0.55, sz);
        }
      }
      // the housekeeping cart by the breezeway door
      const cx = x1 - 0.9, cz = z1 - 2.2;
      I.box("galv", 0.5, 0.75, 1.0, cx, 0.55, cz); I.box("linen", 0.46, 0.5, 0.34, cx, 0.6, cz + 0.68);
      for (const px of [-0.2, 0.2]) for (const pz of [-0.4, 0.4]) I.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8).rotateZ(Math.PI / 2), "black", cx + px, 0.06, cz + pz);
      // behind the breezeway: two water heaters on their pipes, the mop sink, the panel
      for (let k = 0; k < 2; k++) {
        const hx = x1 + 0.7 + k * 0.85, hz = z0 + 0.5;
        I.add(new THREE.CylinderGeometry(0.3, 0.3, 1.5, 12), "galv", hx, 0.85, hz);
        I.add(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), "steel", hx - 0.12, 2.0, hz); I.add(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), "steel", hx + 0.12, 2.0, hz);
      }
      I.box("ceramic", 0.6, 0.35, 0.6, bx1 - 0.4, 0.18, bz1 - 0.4); I.add(new THREE.CylinderGeometry(0.15, 0.13, 0.3, 10), "galv", bx1 - 1.1, 0.15, bz1 - 0.35);
      I.box("galv", 0.5, 0.7, 0.12, x1 + 1.4, 1.5, bz1 - 0.07);
      // the store end: a second run of shelving, spare mattresses on edge, two canvas bins, the handyman's bench
      for (let bay = 0; bay < 3; bay++) {
        const sx = x0 + 2.6 + bay * 1.3, sz = z0 + 5.4;
        for (const px of [-0.6, 0.6]) for (const pz of [-0.24, 0.24]) I.box("steel", 0.04, 2.0, 0.04, sx + px, 1.0, sz + pz);
        for (let sh = 0; sh < 4; sh++) {
          I.box("steel", 1.24, 0.03, 0.52, sx, 0.25 + sh * 0.55, sz);
          I.box(sh % 2 ? "linen" : "oak", 1.0, 0.3, 0.4, sx, 0.42 + sh * 0.55, sz);
        }
      }
      for (let k = 0; k < 4; k++) I.box("linen", 0.22, 1.4, 1.95, x1 - 0.2 - k * 0.24, 0.72, z0 + 4.6, 0, 0, 0.06);
      for (let k = 0; k < 2; k++) {
        const bx = x0 + 1.0 + k * 1.1, bz = z1 - 0.9;
        I.box("galv", 0.9, 0.7, 0.7, bx, 0.5, bz); I.box("linen", 0.8, 0.16, 0.6, bx, 0.9, bz);
        for (const px of [-0.35, 0.35]) for (const pz of [-0.25, 0.25]) I.add(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8).rotateZ(Math.PI / 2), "black", bx + px, 0.06, bz + pz);
      }
      const wbx = x0 + 4.6, wbz = z1 - 0.38;
      I.box("oak", 2.2, 0.05, 0.65, wbx, 0.9, wbz);
      // overhead strip lights inside the laundry so the room reads cleanly when opened
      I.box("lampOn", 1.2, 0.04, 0.16, (x0 + x1) / 2, H - 0.04, z0 + 2.5);
      I.box("lampOn", 1.2, 0.04, 0.16, (x0 + x1) / 2, H - 0.04, z1 - 1.8);
      for (const px of [-1.0, 1.0]) for (const pz of [-0.26, 0.26]) I.box("steel", 0.05, 0.88, 0.05, wbx + px, 0.44, wbz + pz);
      I.box("steel", 2.1, 0.03, 0.55, wbx, 0.3, wbz);
      I.box("machineRed", 0.5, 0.24, 0.26, wbx - 0.6, 1.045, wbz); I.box("galv", 0.3, 0.3, 0.3, wbx + 0.5, 1.075, wbz); I.box("oak", 0.4, 0.3, 0.4, wbx + 0.2, 0.47, wbz);
      I.pop();
    }

    // what stands on a roof: spinning vents, the hatch, the aerial
    function roofGear(list) {
      for (const g of list) {
        const y = SL + H + 0.19;
        if (g[2] === "vent") {
          S.add(new THREE.CylinderGeometry(0.14, 0.16, 0.26, 10), "galv", g[0], y + 0.13, g[1]);
          const globe = new THREE.SphereGeometry(0.22, 10, 6); globe.scale(1, 0.8, 1);
          S.add(globe, "galv", g[0], y + 0.4, g[1]);
          for (let k = 0; k < 6; k++) S.box("steel", 0.02, 0.3, 0.06, g[0] + Math.cos(k * 1.047) * 0.215, y + 0.4, g[1] + Math.sin(k * 1.047) * 0.215, 0, -k * 1.047, 0);
        } else if (g[2] === "hatch") {
          S.box("galv", 0.9, 0.22, 0.9, g[0], y + 0.11, g[1]); S.box("steel", 0.96, 0.04, 0.96, g[0], y + 0.24, g[1]);
        } else if (g[2] === "aerial") {
          S.add(new THREE.CylinderGeometry(0.02, 0.025, 3.0, 6), "steel", g[0], y + 1.5, g[1]);
          for (let k = 0; k < 4; k++) S.add(rod(-0.5 + k * 0.08, 0.5 - k * 0.08, 0.008, 0.008, 5), "steel", g[0], y + 2.9 - k * 0.3, g[1]);
          S.add(rod(-0.35, 0.35, 0.01, 0.01, 5).rotateY(Math.PI / 2), "steel", g[0], y + 2.3, g[1]);
        }
      }
    }

    /* The sign at the driveway: two poles, the MOTEL cabinet, VACANCY under
       it, the reader board, an arrow of bulbs pointing in. Its faces look
       up and down the street. */
    function poleSign(x, z) {
      S.push(x, 0, z, 0);
      for (const s of [-1, 1]) {
        S.add(new THREE.CylinderGeometry(0.07, 0.08, 7.6, 10), "post", 0, 3.8, s * 0.8);
        S.add(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 10), "concrete", 0, 0.06, s * 0.8);
        solid(x - 0.1, z + s * 0.8 - 0.1, x + 0.1, z + s * 0.8 + 0.1, 0, 7.6);
      }
      S.rbox("fascia", 0.36, 1.6, 3.3, 0.04, 0, 5.5, 0);
      S.rbox("black", 0.3, 0.5, 2.0, 0.03, 0, 4.36, 0);
      S.rbox("post", 0.22, 1.2, 2.6, 0.03, 0, 3.4, 0);
      for (const s of [-1, 1]) {
        S.add(panelGeo(3.1, 1.42, 0, 0, 1, 1), "signMotel", s * 0.192, 5.5, 0, 0, s * Math.PI / 2, 0);
        S.add(panelGeo(1.86, 0.4, 0, 0, 1, 1), "signVacancy", s * 0.162, 4.36, 0, 0, s * Math.PI / 2, 0);
        S.add(panelGeo(2.44, 1.08, 0, 0, 1, 1), "signBoard", s * 0.122, 3.4, 0, 0, s * Math.PI / 2, 0);
      }
      // the arrow: a bent band of sheet metal over the cabinet, a bulb every 30 cm
      const pts = [[-1.9, 0.5], [0.6, 0.5], [0.6, 0.85], [1.9, 0.0], [0.6, -0.85], [0.6, -0.5], [-1.9, -0.5]];
      const ar = profile(pts, 0.1, 0.01);
      ar.rotateY(Math.PI / 2);
      S.add(ar, "signRed", 0, 7.45, 0.1, -0.5, 0, 0);
      for (let i = 0; i < 9; i++) {
        const t = -1.7 + i * 0.36, by = 7.45 - t * Math.sin(0.5), bz = 0.1 - t * Math.cos(0.5);
        for (const s of [-1, 1]) S.add(new THREE.SphereGeometry(0.045, 8, 6), "lampOn", s * 0.075, by, bz);
      }
      S.pop();
    }
    // letters standing on the eave, on a rail: M O T E L
    function roofLetters(x0, y, z) {
      const Lh = 1.25, gap = 0.26;
      const shapes = {
        M: { w: 1.1, p: [[0, 0], [0, 1], [0.2, 1], [0.5, 0.48], [0.8, 1], [1, 1], [1, 0], [0.8, 0], [0.8, 0.66], [0.58, 0.26], [0.42, 0.26], [0.2, 0.66], [0.2, 0]] },
        T: { w: 0.9, p: [[0, 1], [1, 1], [1, 0.82], [0.61, 0.82], [0.61, 0], [0.39, 0], [0.39, 0.82], [0, 0.82]] },
        E: { w: 0.8, p: [[0, 0], [0, 1], [1, 1], [1, 0.82], [0.26, 0.82], [0.26, 0.59], [0.8, 0.59], [0.8, 0.41], [0.26, 0.41], [0.26, 0.18], [1, 0.18], [1, 0]] },
        L: { w: 0.75, p: [[0, 0], [0, 1], [0.27, 1], [0.27, 0.18], [1, 0.18], [1, 0]] },
      };
      let x = x0;
      const start = x0;
      for (const ch of "MOTEL") {
        let geo, w;
        if (ch === "O") {
          w = 0.95;
          const s = new THREE.Shape(); s.absellipse(w / 2, Lh / 2, w / 2, Lh / 2, 0, Math.PI * 2, false, 0);
          const hole = new THREE.Path(); hole.absellipse(w / 2, Lh / 2, w / 2 - 0.2, Lh / 2 - 0.2, 0, Math.PI * 2, true, 0);
          s.holes.push(hole);
          geo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 10 });
          geo.translate(0, 0, -0.06);
        } else {
          const d = shapes[ch]; w = d.w;
          geo = profile(d.p.map(function (q) { return [q[0] * w, q[1] * Lh]; }), 0.12, 0);
        }
        S.add(geo, "signRed", x, y + 0.2, z);
        for (const sx of [0.12, w - 0.12]) S.box("steel", 0.04, 0.2, 0.04, x + sx, y + 0.1, z);
        x += w + gap;
      }
      const end = x - gap;
      S.box("steel", end - start + 0.3, 0.05, 0.05, (start + end) / 2, y + 0.175, z - 0.09);
      S.box("steel", end - start + 0.3, 0.05, 0.05, (start + end) / 2, y + 1.2, z - 0.09);
      for (let bx = start + 0.1; bx <= end; bx += 1.24) {
        S.box("steel", 0.04, 1.25, 0.04, bx, y + 0.72, z - 0.09);
        S.box("steel", 0.04, 1.5, 0.04, bx, y + 0.62, z - 0.55, 0.62, 0, 0);
      }
    }
    // a parking bay's paint and its wheel stop: the car noses to (x, z) along (dx, dz)
    function bay(x, z, dx, dz, w, len, stop) {
      const px = -dz, pz = dx;                                   // across the bay
      const cx = x - dx * len / 2, cz = z - dz * len / 2;
      for (const s of [-1, 1]) {
        const lx = cx + px * s * w / 2, lz = cz + pz * s * w / 2;
        S.add(flatGeo(-(Math.abs(dx) * len + Math.abs(px) * 0.1) / 2, (Math.abs(dx) * len + Math.abs(px) * 0.1) / 2, -(Math.abs(dz) * len + Math.abs(pz) * 0.1) / 2, (Math.abs(dz) * len + Math.abs(pz) * 0.1) / 2), "paintLine", lx, 0.012, lz);
      }
      if (stop !== false) {
        const sx = x - dx * 0.75, sz = z - dz * 0.75;
        S.rbox("concrete", Math.abs(px) * 1.8 + Math.abs(dx) * 0.16, 0.11, Math.abs(pz) * 1.8 + Math.abs(dz) * 0.16, 0.03, sx, 0.055, sz);
      }
      const a = WL(cx, cz), f = WL(cx + dx, cz + dz);
      M.stalls.push({ x: a.x, z: a.z, heading: Math.atan2(f.x - a.x, f.z - a.z) });
    }
    // a bed of shrubs inside a kerb: the dark of each here, its leaves when the rest is merged
    const leafed = [];
    function planter(x0, z0, x1, z1, shrubs) {
      const k = 0.15;
      S.box("concrete", x1 - x0, 0.16, k, (x0 + x1) / 2, 0.08, z0 + k / 2); S.box("concrete", x1 - x0, 0.16, k, (x0 + x1) / 2, 0.08, z1 - k / 2);
      S.box("concrete", k, 0.16, z1 - z0 - 2 * k, x0 + k / 2, 0.08, (z0 + z1) / 2); S.box("concrete", k, 0.16, z1 - z0 - 2 * k, x1 - k / 2, 0.08, (z0 + z1) / 2);
      S.add(flatGeo(x0 + k, x1 - k, z0 + k, z1 - k), "mulch", 0, 0.15, 0);
      for (const s of shrubs || []) {
        const h = s[2] * (s[3] || 0.8) * 1.7, g = new THREE.SphereGeometry(s[2] * 0.7, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.6); g.scale(1, h * 0.42 / s[2] / 0.7, 1);
        S.add(g, "hedge", s[0], 0.1 + h * 0.4, s[1]); leafed.push([s[0], 0.08, s[1], s[0] * 3.1, s[2] * 2.1, h / 0.86, s[2] * 2.1]);
      }
    }

    if (site.plan === "court") yield* buildCourt(); else yield* buildRow();
    if (site.paved) {
      // the court's tarmac, and the mouth of the drive out to the road
      S.add(flatGeo(-site.hw, site.hw, -site.hd, site.hd), "tarmac", 0, 0.006, 0);
      if (site.reach > 0) S.add(flatGeo(-site.hw + 9.4, 4.0, site.hd, site.hd + site.reach), "tarmac", 0, 0.006, 0);
    }

    function* buildCourt() {
      const hw = site.hw - SB, hd = site.hd - SB;                 // the walls' outer faces (14.4 on a 30 m block)
      const zA = -hd + OZ, xB = -hw + OZ;                         // wing A's and wing B's centre lines
      const fA = zA + OZ, fB = xB + OZ;                           // their fronts (z of A's, x of B's)
      const nA = Math.max(1, Math.floor((hw - fB - WT) / MOD));   // rooms along wing A
      const aL = hw - WT - nA * MOD;                              // where A's rooms start
      const offD = 5.9;                                           // the office's depth along the street side of wing B
      const nB = Math.max(1, Math.floor((hd - offD - fA - 0.3) / MOD));
      const bEnd = hd - offD;                                     // lot z of the office's back wall
      const bL = bEnd - nB * MOD;                                 // lot z where wing B's rooms stop
      // numbers: the manager's unit beside the office, then 1.. round to A's far end
      let n = 0;
      const cellsB = [];
      for (let k = 0; k < nB; k++) cellsB.push(k === 0 ? { t: "room", w: MOD, kind: "manager", label: "MANAGER", sit: 0 } : { t: "room", w: MOD, label: String(++n), sit: k === 1 ? 1 : 0 });
      cellsB.push({ t: "blind", w: bL - fA, wall: true, phone: true, hollow: true });
      const cellsA = [{ t: "blind", w: fB + hw, wall: "ext", front: false, hollow: true }, { t: "alcove", w: aL - fB, wall: true }];
      // the hitman's: third along wing A, but never the last two. The last is the cheap room and the one before it is lived in
      // (city/motelnight.js). (On a 30 m block there are four, the third WAS the one beside the cheap one, and the city's only motel had no neighbour.)
      const open = site.noHit ? -1 : Math.max(0, Math.min(nA - 3, 2));
      for (let k = 0; k < nA; k++) cellsA.push({ t: "room", w: MOD, label: String(++n), open: k === open, let: k !== open && (k === 0 || k >= nA - 2), next: k === nA - 2 && k > 0 && k !== open, wall: k === 0 ? "stucco" : true, sit: k === 0 ? 2 : k === nA - 1 ? 1 : 0 });
      M.keys = n; M.hitKey = open < 0 ? -1 : (nB - 1) + open;
      // the slabs: under each wing and its walk
      deck(-hw, -hd, hw, fA + WALK);
      deck(-hw, fA + WALK, fB + WALK, site.hd);
      const postsA = [fB + WALK - 0.1]; for (let k = 0; k <= nA; k++) postsA.push(aL + k * MOD + (k === nA ? WT - 0.05 : 0.05));
      yield* wing({ at: [0, zA, 0], x0: -hw, cells: cellsA, endWall: true, rear: [-hw, hw], roof: [-hw - 0.3, hw + 0.3], fascia: [fB + OVER, hw + 0.3], posts: postsA, pipes: [-hw + 0.4, hw - 0.4] });
      // wing B: wing x runs from the office (lot z = bEnd) back to the corner (lot z = fA)
      const postsB = [-hd + 0.1, -bEnd - offD / 2]; for (let k = 0; k < nB; k++) postsB.push(-bEnd + k * MOD + 0.05);
      yield* wing({ at: [xB, 0, Math.PI / 2], x0: -bEnd, cells: cellsB, endWall: false, rear: [-bEnd, -fA], roof: [-hd - 0.3, -fA - OVER], fascia: [-hd - 0.3, -fA - OVER], capR: false, posts: postsB, pipes: [-bEnd + 0.4] });
      if (tired()) { yield; tired(true); }
      office(xB, hd - offD / 2, { depth: offD });
      if (tired()) { yield; tired(true); }
      const pXa = 4.3;                                            // where the planting starts, right of the driveway
      // a poured strip across the driveway at the lot line
      S.box("concrete", pXa - (fB + WALK + 1.0), 0.08, 0.8, (pXa + fB + WALK + 1.0) / 2, -0.025, site.hd - 0.4);
      // the court: bays nose-in to wing A's walk, two along wing B's, three facing the planting
      const kA = fA + WALK, kB = fB + WALK;
      const nSt = Math.floor((hw - 0.4 - (kB + 2.7)) / 2.7), st0 = hw - 0.4 - nSt * 2.7;
      for (let k = 0; k < nSt; k++) bay(st0 + (k + 0.5) * 2.7, kA + 0.05, 0, -1, 2.7, 5.0);
      for (let k = 0; k < 2; k++) bay(kB + 1.25, kA + 2.2 + k * 5.9, 0, -1, 2.4, 5.9, false);
      // hatching where the two walks meet: keep clear
      for (let k = 0; k < 4; k++) S.add(flatGeo(-0.05, 0.05, -1.5, 1.5), "paintLine", kB + 0.5 + k * 0.55, 0.012, kA + 1.2, 0, 0.7, 0);
      // the planting along the street, right of the driveway, with the sign in it
      const pX0 = pXa, pZ0 = site.hd - 3.6;
      planter(pX0, pZ0, site.hw - 0.15, site.hd - 0.15, [[pX0 + 2.6, site.hd - 1.0, 0.55, 0.75], [pX0 + 4.3, site.hd - 1.9, 0.7, 0.8], [pX0 + 6.2, site.hd - 0.95, 0.5, 0.8], [pX0 + 7.9, site.hd - 2.0, 0.75, 0.75], [pX0 + 9.6, site.hd - 1.1, 0.55, 0.8], [pX0 + 5.3, pZ0 + 0.7, 0.4, 0.9], [pX0 + 8.9, pZ0 + 0.75, 0.42, 0.9]]);
      solid(pX0, pZ0, site.hw - 0.15, site.hd - 0.15, 0, 0.16);
      poleSign(pX0 + 1.0, site.hd - 1.75);
      for (let k = 0; k < 3; k++) bay(site.hw - 0.5 - (k + 0.5) * 2.7, pZ0 - 0.05, 0, 1, 2.7, 5.0);
      // a low wall down the side street, from wing A's end to the planting
      const wz0 = kA + 0.3, wz1 = pZ0;
      S.box("stucco", 0.22, 0.62, wz1 - wz0, site.hw - 0.26, 0.31, (wz0 + wz1) / 2);
      S.box("concrete", 0.3, 0.06, wz1 - wz0 + 0.04, site.hw - 0.26, 0.65, (wz0 + wz1) / 2);
      solid(site.hw - 0.4, wz0, site.hw - 0.12, wz1, 0, 0.68);
      // a short one left of the driveway, off the end of wing B's walk
      S.box("stucco", 0.9, 0.62, 0.22, kB + 0.5, 0.31, site.hd - 0.26); S.box("concrete", 0.94, 0.06, 0.3, kB + 0.5, 0.65, site.hd - 0.26);
      solid(kB + 0.05, site.hd - 0.4, kB + 0.95, site.hd - 0.12, 0, 0.68);
      if (tired()) { yield; tired(true); }
      roofLetters(aL + (nA * MOD - 5.8) / 2, SL + H + 0.22, fA + OVER - 0.35);
      if (tired()) { yield; tired(true); }
      laundry(-hw + WT, -hd + WT, fB - WT, fA + 1.4, aL - WT, zA + OZ - 3.0 - WT);
      roofGear([[-hw + 4, -hd + 4.5, "hatch"], [-hw + 2.2, -hd + 2.2, "vent"], [aL + MOD * 1.5, zA - 1.8, "vent"], [hw - 3, zA - 1.8, "vent"], [xB - 1.5, 2.0, "vent"], [xB, hd - 2.5, "aerial"]]);
      // utility vent and electric meters on the side-street wall (laundry is entered from the breezeway)
      const sdz = -hd + 5.2;
      S.box("grille", 0.03, 0.4, 0.6, -hw - 0.012, SL + 2.1, sdz + 2.0);
      // (three sockets on nipples under a wire trough, its riser going up the wall to the eave; a meter is a glass jar on a steel ring over a dial)
      S.rbox("galv", 0.11, 0.15, 1.0, 0.01, -hw - 0.055, SL + 1.86, sdz - 2.32);
      S.add(new THREE.CylinderGeometry(0.03, 0.03, H - 2.15, 10), "galv", -hw - 0.045, SL + 1.93 + (H - 2.15) / 2, sdz - 2.0);
      for (let k = 0; k < 3; k++) {
        const mz = sdz - 2.0 - k * 0.32, my = SL + 1.42, turn = (r, l, n) => new THREE.CylinderGeometry(r, r, l, n).rotateZ(Math.PI / 2);
        S.rbox("galv", 0.11, 0.42, 0.22, 0.012, -hw - 0.055, SL + 1.36, mz); S.add(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 10), "galv", -hw - 0.055, SL + 1.68, mz);
        S.add(turn(0.09, 0.025, 20), "galv", -hw - 0.122, my, mz); S.add(turn(0.062, 0.03, 18), "soffit", -hw - 0.145, my, mz);
        S.add(new THREE.CylinderGeometry(0.07, 0.078, 0.075, 20).rotateZ(Math.PI / 2), "glass", -hw - 0.17, my, mz);
      }
      M.frontage = { x0: -2.7, x1: 2.7 };
      // where the city's FOR SALE board and an owner's address post stand (city/plots.js): off the walk, at the lot line
      M.mouth = WL((kB + pXa) / 2 + 0.4, site.hd + 1.6);          // where one comes in off the road, on foot too
      M.signAt = WL(kB + 0.5, site.hd - 0.95); M.postAt = WL(pXa + 0.35, site.hd - 0.5);
    }

    /* The row: where there is no block for a court. The office at the left
       end, four rooms, the walk, one line of bays, the sign at the road. */
    function* buildRow() {
      const nR = 4, offW = 2 * (3.8 + WT), offD = 5.9;
      const len = offW + nR * MOD + WT, x0 = -len / 2;
      const zc = -site.hd + SB + OZ, f = zc + OZ;
      const cells = [];
      for (let k = 0; k < nR; k++) cells.push({ t: "room", w: MOD, label: String(k + 1), open: k === 1 && !site.noHit, let: k === 0 || k >= nR - 2, next: k === nR - 2, wall: k === 0 ? false : true, sit: k === 0 ? 1 : 0 });
      M.keys = nR; M.hitKey = site.noHit ? -1 : 1;
      deck(x0, zc - OZ, x0 + len, f + WALK);
      const rx0 = x0 + offW - WT;
      const posts = [x0 + 0.1]; for (let k = 0; k <= nR; k++) posts.push(rx0 + WT + k * MOD + (k === nR ? -0.05 : 0.05));
      yield* wing({ at: [0, zc, 0], x0: rx0, cells: cells, endWall: true, rear: [rx0, x0 + len], roof: [x0 - 0.3, x0 + len + 0.3], posts: posts, pipes: [x0 + len - 0.4] });
      if (tired()) { yield; tired(true); }
      office(x0 + offW / 2, f - offD / 2, { depth: offD, row: true });
      if (tired()) { yield; tired(true); }
      // the first room's side wall, where it stands deeper than the office
      S.box("stucco", 0.14, H, DEP - offD, rx0 + 0.07, SL + H / 2, zc - OZ + (DEP - offD) / 2);
      const k0 = f + WALK;
      const nSt = Math.floor((len - 1) / 2.7), st0 = x0 + (len - nSt * 2.7) / 2;
      for (let k = 0; k < nSt; k++) bay(st0 + (k + 0.5) * 2.7, k0 + 0.05, 0, -1, 2.7, 5.0);
      poleSign(x0 + len + 0.2 - 1.2, k0 + 5.6);
      roofLetters(rx0 + (nR * MOD - 5.8) / 2, SL + H + 0.22, f + OVER - 0.35);
      roofGear([[rx0 + MOD * 1.5, zc - 1.8, "vent"], [x0 + len - 3, zc - 1.8, "vent"], [x0 + 2.5, f - 3, "aerial"]]);
      M.frontage = { x0: x0, x1: x0 + len };
      M.mouth = WL(x0 + len / 2, site.hd + 1.6);
      M.signAt = WL(x0 + 1.0, k0 + 6.0); M.postAt = WL(x0 + 3.0, k0 + 6.0);
    }

    if (tired()) { yield; tired(true); }
    yield* S.finishSteps(G, own, { frozen: true, cast: true }, tired);
    if (CBZ.mergeStaticSubtree) CBZ.mergeStaticSubtree(G, "motel-merged", { allowFrozen: true, skipNames: /cityMotelRooms|door|neon|sign|glass/i });
    if (leafed.length && CBZ.vegetationKit) CBZ.vegetationKit.shrubs(G, "bush", leafed, null, true);
    // the other rooms' insides: their own group, drawn only from close by (the tick below)
    const inside = new THREE.Group();
    inside.name = "cityMotelRooms";
    if (tired()) { yield; tired(true); }
    yield* I.finishSteps(inside, own, { frozen: true }, tired);
    yield* R.finishSteps(inside, own, { frozen: true }, tired);
    if (tired()) { yield; tired(true); }
    G.add(inside);
    M.inside = inside;
    M.glass = [];
    for (const spec of panes) M.glass.push(...CBZ.addBreakableGlass(G, spec));
    site.root.add(G);
    G.updateMatrixWorld(true);
    if (M._pendingDoors && M._pendingDoors.length && CBZ.cityUnitDoors && CBZ.cityUnitDoors.add) {
      const D = CBZ.cityUnitDoors;
      for (const pd of M._pendingDoors) {
        const wp = WL(pd.lotPt[0], pd.lotPt[1]);
        const dRec = D.add({
          id: "motel:" + pd.label.toLowerCase() + ":" + Math.round(wp.x * 10) + ":" + Math.round(wp.z * 10),
          label: pd.label, x: wp.x, z: wp.z, floorY: site.gy + SL, col: pd.col,
          dirX: pd.dir ? pd.dir[0] : si, dirZ: pd.dir ? pd.dir[1] : co, runX: Math.abs(pd.dir ? pd.dir[0] : si) > 0.5, w: pd.w, h: pd.h, hex: pd.hex, hinge: pd.hinge || -1, side: pd.side || 1,
          root: G, free: false,
          leaf: function (Lw, Hh, hf) {
            const grp = new THREE.Group();
            const G0 = D.leafGeometry ? D.leafGeometry(Lw, Hh, hf) : null;
            if (G0) {
              const wm = new THREE.Mesh(G0.wood, new THREE.MeshLambertMaterial({ color: pd.hex }));
              const bm = new THREE.Mesh(G0.brass, new THREE.MeshLambertMaterial({ color: 0xc9a45a }));
              wm.receiveShadow = true; bm.receiveShadow = true;
              grp.add(wm, bm);
            } else {
              const m = new THREE.Mesh(new THREE.BoxGeometry(Lw, Hh, 0.045), new THREE.MeshLambertMaterial({ color: pd.hex }));
              m.position.set(Lw / 2, Hh / 2, 0); grp.add(m);
            }
            return grp;
          },
        });
        if (dRec) { M.doors.push(dRec); if (pd.room) { pd.room.door = dRec; dRec.motelRoom = pd.room; } }
      }
      M._pendingDoors = [];
    }
    const C = (CBZ.colliders = CBZ.colliders || []), P = (CBZ.platforms = CBZ.platforms || []);
    for (const c of cols) C.push(c);
    for (const p of plats) P.push(p);
    // whoever is in the next room is behind a wall: for a look and a round as well
    if (CBZ.losWalls) CBZ.losWalls(M, cols);
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    if (CBZ.markPlatformsDirty) { try { CBZ.markPlatformsDirty(); } catch (e) {} }

    // the beds of the rooms that are let: whose is it tonight is city/lodging.js's to say
    if (CBZ.propRegisterBed) for (const b of beds) {
      const r = CBZ.propRegisterBed(b.x, site.gy + SL, b.z, b.hx, b.hz, b.len, site.gy + SL + LAY.BED.top, "bed", site.lot || null);
      if (r) { r.under = { w: LAY.BED.z1 - LAY.BED.z0, l: LAY.BED.x1 - LAY.BED.x0, h: 0.24 }; if (CBZ.hideUnder) CBZ.hideUnder(r); }
      if (r && b.room.guest) b.room.bed = r; else if (r) { r.motelBed = b.room.label; r.isMine = function () { return !!(CBZ.cityLodgingMotelBed && CBZ.cityLodgingMotelBed(r)); }; }
    }

    /* A ROOM IS WORTH ITS PRICE (city/lodging.js). Of the rooms that are let the one
       by the office is the good one: a chain on the door and the clerk's window two
       doors down. The far one is the cheap one: a hollow door that one kick opens. */
    { let good = null, gd = 1e9; for (const r of M.lets) { const d = Math.hypot(r.walk.x - M.desk.x, r.walk.z - M.desk.z); if (d < gd) { gd = d; good = r; } }
      if (M.next && M.next.door) M.next.door.thin = true;
      for (const r of M.lets) { r.grade = r === good && M.lets.length > 1 ? "good" : "cheap"; if (r.door) { r.door.chain = r.grade === "good"; r.door.thin = r.grade === "cheap"; } } }

    // the hitman's room: where it is, and the stand-in that holds its place until he is in it
    for (const b of M.bays) {
      const w = WL(b.lot[0], b.lot[1]);
      b.x = w.x; b.z = w.z; b.gy = site.gy + SL;
      // the unit's +z (its front) in the world
      const by = yaw + b.yaw;
      b.nx = Math.round(Math.sin(by)); b.nz = Math.round(Math.cos(by));
    }
    M.hit = M.bays.filter(function (b) { return b.open && !b.let; })[0] || null;
    if (M.hit) standIn(M, true);
    return M;
  }

  /* The hitman's bay before his room is built (a phone builds it when he is
     near): the same shut door and drawn curtains as its neighbours, and a
     solid where the room will be. city/hitman_room.js swaps it out. */
  function standIn(M, on) {
    const b = M.hit; if (!b) return;
    if (on && !M.stand) {
      const g = new THREE.Group();
      g.position.set(b.lot[0], U.SL, b.lot[1]);       // (the bay's place on the lot: the motel group is the lot)
      g.rotation.y = b.yaw;
      const S = new Batch();
      const D = U.DOOR, W = U.WIN, OZ = U.OZ, ww = W.x1 - W.x0, wh = W.y1 - W.y0, wcx = (W.x0 + W.x1) / 2;
      S.push(D.x1, 0, U.HZ + U.WT / 2, 0); doorLeaf(S, { label: b.label }); S.pop();
      wz(S, "glassDark", W.x0, W.x1, W.y0, W.y1, OZ - 0.045, 1);
      S.add(pleatGeo(ww / 2 + 0.03, wh + 0.04, 0.045, 12), "curtain", wcx - ww / 4, W.y0 - 0.02, OZ - 0.105);
      S.add(pleatGeo(ww / 2 + 0.03, wh + 0.04, 0.045, 12), "curtain", wcx + ww / 4, W.y0 - 0.02, OZ - 0.105);
      const own = { geos: [], mat: {} };
      S.finish(g, own, { frozen: true });
      M.group.add(g);
      const co = Math.round(Math.cos(M.yaw + b.yaw)), si = Math.round(Math.sin(M.yaw + b.yaw));
      const P0 = function (lx, lz) { return { x: b.x + lx * co + lz * si, z: b.z - lx * si + lz * co }; };
      const a = P0(-U.OX, -U.OZ), e = P0(U.OX, U.OZ);
      const col = { minX: Math.min(a.x, e.x), maxX: Math.max(a.x, e.x), minZ: Math.min(a.z, e.z), maxZ: Math.max(a.z, e.z), y0: b.gy - 0.4, y1: b.gy + U.WALL_H + 0.3, ref: M.group, _motel: true };
      (CBZ.colliders = CBZ.colliders || []).push(col);
      M.cols.push(col);
      M.stand = { g: g, own: own, col: col };
    } else if (!on && M.stand) {
      const st = M.stand; M.stand = null;
      if (st.g.parent) st.g.parent.remove(st.g);
      for (const geo of st.own.geos) { try { geo.dispose(); } catch (e) {} }
      const C = CBZ.colliders || [], i = C.indexOf(st.col); if (i >= 0) C.splice(i, 1);
      const j = M.cols.indexOf(st.col); if (j >= 0) M.cols.splice(j, 1);
    } else return;
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
  }

  function unbuild() {
    const M = MOTEL; if (!M) return;
    MOTEL = null;
    const C = CBZ.colliders || [], P = CBZ.platforms || [];
    for (const c of M.cols) { const i = C.indexOf(c); if (i >= 0) C.splice(i, 1); }
    if (CBZ.losWallsDrop) CBZ.losWallsDrop(M);
    if (CBZ.cityGlassRelease) CBZ.cityGlassRelease(M.glass);
    for (const p of M.plats) { const i = P.indexOf(p); if (i >= 0) P.splice(i, 1); }
    if (M.doors && CBZ.cityUnitDoors && CBZ.cityUnitDoors.remove) {
      for (const d of M.doors) CBZ.cityUnitDoors.remove(d);
    }
    if (M.group.parent) M.group.parent.remove(M.group);
    for (const geo of M.own.geos) { try { geo.dispose(); } catch (e) {} }
    if (M.stand) for (const geo of M.stand.own.geos) { try { geo.dispose(); } catch (e) {} }
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    if (CBZ.markPlatformsDirty) { try { CBZ.markPlatformsDirty(); } catch (e) {} }
  }

  /* ================================================================
     WHERE IT STANDS

     A motel needs a block. The city's lot loop (city/buildings.js) rolls
     every parcel from one random stream, so a parcel cannot simply be
     reserved for it up front: every parcel after it would roll differently
     and the whole downtown would be a different city. Instead the motel
     takes a parcel AFTER the loop, and only one whose block is still a
     record: a plain apartment block that the streamed city has not built
     yet (its shell draws nothing from the stream). The record that replaces
     it keeps the one number the later prop pass rolls on (the block's
     height, as `height`), so not one draw moves and every other parcel is
     the parcel it was.

     Which one: on the rim of the grid if there is one there (a motor court
     wants the edge of town, its back to the perimeter road), never in the
     two southern district kinds (the prop pass builds its camps against the
     walls of blocks there, by the same stream).

     A seed that rolled no such parcel: the motel is a single row on open
     ground beside a perimeter street (CBZ.cityMotelEnsure, asked for by the
     hitman's room). No ground for that either: there is no motel, and the
     room says so (it is never put inside another building).
     ================================================================ */
  function arena() { return CBZ.city && CBZ.city.arena; }
  function sideOf(nx, nz) { return nz < 0 ? 0 : nz > 0 ? 1 : nx < 0 ? 2 : 3; }
  function record(M, nx, nz, heightWas) {
    const o = M.office;
    const rec = {
      name: M.name, motel: true, sign: 0x2f7377, side: sideOf(nx, nz),
      // (the mainland's door record: a point 1.6 m inside the door, its normal pointing in)
      door: { x: o.inside.x, z: o.inside.z, nx: -nx, nz: -nz },
      roofCrowned: true,                       // nothing of the city's goes on this roof
      owner: { type: "business", id: null, name: M.name, buyable: false, _acct: { cash: 2600 } },
      shop: { kind: "motel", name: M.name, sign: 0x2f7377 },
      vendorSpot: { x: M.desk.x, z: M.desk.z, face: M.desk.face }, counterFront: M.desk.front,
    };
    Object.defineProperty(rec, "motelOf", { value: M, enumerable: false, configurable: true, writable: true });
    if (heightWas > 0) rec.height = heightWas;
    return rec;
  }
  // the kerb spots city/plots.js reads off a lot that knows its own frontage
  function signSpots(M, lot) {
    const fy = Math.atan2(Math.round(Math.sin(M.yaw)), Math.round(Math.cos(M.yaw)));
    if (M.signAt) lot.signAt = { x: M.signAt.x, z: M.signAt.z, yaw: fy };
    if (M.postAt) lot.postAt = { x: M.postAt.x, z: M.postAt.z, yaw: fy };
  }
  function pickLot(city, homeLots) {
    const N = (CBZ.CITY && CBZ.CITY.blocks) || 6;
    let best = null, bs = -Infinity;
    for (let i = 0; i < homeLots.length; i++) {
      const l = homeLots[i], b = l && l.building;
      if (!l || !l.grid || l.kind !== "tower" || !b || !b.deferred || !b.home || b.home.listed) continue;
      if (Math.min(l.w || 0, l.d || 0) < 29) continue;
      const D = city.districts && city.districts[l.district], k = D ? D.kind : "";
      if (k === "projects" || k === "industrial") continue;
      const ring = (l.i === 0 || l.i === N - 1 || l.j === 0 || l.j === N - 1) ? 1 : 0;
      const s = ring * 4 + (k === "core" ? -3 : k === "commercial" ? 2 : 1) + (b.name === "House" ? -0.5 : 0) - i * 0.001;
      if (s > bs) { bs = s; best = l; }
    }
    return best;
  }
  function takeLot(city, lot, height) {
    const toCx = city.center.x - lot.cx, toCz = city.center.z - lot.cz;
    // the street the parcel fronts when the plan says (city/downtown_plan.js), else the face toward the centre
    const F = lot.face && (lot.face.nx || lot.face.nz) ? lot.face : null;
    const nx = F ? F.nx : Math.abs(toCx) > Math.abs(toCz) ? (toCx > 0 ? 1 : -1) : 0;
    const nz = F ? F.nz : nx ? 0 : (toCz > 0 ? 1 : -1);
    const gy = city.street && city.street.yLot != null ? city.street.yLot : 0.125;
    unbuild();
    const M = build({ root: city.root, lot: lot, x: lot.cx, z: lot.cz, gy: gy, nx: nx, nz: nz,
      hw: (nz ? lot.w : lot.d) / 2, hd: (nz ? lot.d : lot.w) / 2, plan: "court" });
    MOTEL = M;
    const was = lot.building || {};
    lot.kind = "motel";
    lot.groundKind = "industrial"; lot.groundWealth = 0.5;      // the court is asphalt (city/cityground.js)
    signSpots(M, lot);
    lot.building = record(M, nx, nz, +was.h || +height || 0);
    return M;
  }
  /* The generator's two calls.
       cityMotelClaim(city, homeLots)        after the lot loop: take the best parcel that is still a record
       cityMotelClaim(city, null, lot)       an unstreamed build, at a plain apartment parcel about to be
                                             built: true = the motel took it (the first one on the rim) */
  CBZ.cityMotelClaim = function (city, homeLots, lot, height) {
    if (!city || !city.root || (CBZ.CONFIG && CBZ.CONFIG.MOTEL_LOT === false)) return false;
    if (MOTEL && MOTEL.root === city.root && MOTEL.lot) return false;
    if (lot) {
      const N = (CBZ.CITY && CBZ.CITY.blocks) || 6;
      const D = city.districts && city.districts[lot.district], k = D ? D.kind : "";
      if (!lot.grid || k === "projects" || k === "industrial" || k === "core" || Math.min(lot.w || 0, lot.d || 0) < 29) return false;
      // (a planned parcel was chosen for it; otherwise only the rim of the grid)
      const planned = !!(lot.plan && lot.plan.use === "motel");
      if (!planned && !(lot.i === 0 || lot.i === N - 1 || lot.j === 0 || lot.j === N - 1)) return false;
      takeLot(city, lot, height);
      return true;
    }
    const pick = homeLots && pickLot(city, homeLots);
    if (!pick) return false;
    takeLot(city, pick);
    const i = homeLots.indexOf(pick);
    if (i >= 0) homeLots.splice(i, 1);
    return true;
  };

  /* Open ground for the row: the quay outside one of the four perimeter
     streets, clear of every collider, lot and road, level, dry. The row
     fronts the street it stands beside. */
  const ROW = { hw: 13.6, hd: 8.6 };
  function openGround(A) {
    if (!A || !isFinite(A.minX) || !isFinite(A.maxX) || !isFinite(A.minZ) || !isFinite(A.maxZ)) return null;
    const cols = CBZ.colliders || [], lots = (A.lots || []).concat((A.annex && A.annex.lots) || []), roads = A.roads || [];
    const floor = function (x, z) { try { return CBZ.floorAt ? (CBZ.floorAt(x, z) || 0) : 0; } catch (e) { return 0; } };
    const wet = function (x, z) { try { return !!(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)); } catch (e) { return false; } };
    const gap = 3.0;
    const strips = [
      { nx: -1, nz: 0, fx: A.maxX + gap + ROW.hd }, { nx: 1, nz: 0, fx: A.minX - gap - ROW.hd },
      { nx: 0, nz: -1, fz: A.maxZ + gap + ROW.hd }, { nx: 0, nz: 1, fz: A.minZ - gap - ROW.hd },
    ];
    function clear(r, gy) {
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c || c._motel || c._hmRoom) continue;
        if (r.maxX < c.minX || r.minX > c.maxX || r.maxZ < c.minZ || r.minZ > c.maxZ) continue;
        if (c.y0 != null && (c.y1 < gy + 0.25 || c.y0 > gy + 4)) continue;
        return false;
      }
      for (let i = 0; i < lots.length; i++) {
        const l = lots[i]; if (!l || !isFinite(l.cx)) continue;
        const hw = (l.w || 0) / 2 + 2, hd = (l.d || l.w || 0) / 2 + 2;
        if (r.maxX < l.cx - hw || r.minX > l.cx + hw || r.maxZ < l.cz - hd || r.minZ > l.cz + hd) continue;
        return false;
      }
      for (let i = 0; i < roads.length; i++) {
        const q = roads[i]; if (!q || q.x == null || q.z == null) continue;
        const w = (q.w || A.ROAD || 18) / 2, h = (q.len || 0) / 2;
        const x0 = q.vertical ? q.x - w : q.x - h, x1 = q.vertical ? q.x + w : q.x + h, z0 = q.vertical ? q.z - h : q.z - w, z1 = q.vertical ? q.z + h : q.z + w;
        if (r.maxX < x0 || r.minX > x1 || r.maxZ < z0 || r.minZ > z1) continue;
        return false;
      }
      const zs = A.noSpawn || [];
      for (let i = 0; i < zs.length; i++) {
        const q = zs[i]; if (!q || !isFinite(q.minX)) continue;
        if (r.maxX < q.minX || r.minX > q.maxX || r.maxZ < q.minZ || r.minZ > q.maxZ) continue;
        return false;
      }
      return true;
    }
    for (const st of strips) {
      const alongX = st.fz != null;
      const lo = (alongX ? A.minX : A.minZ) + ROW.hw + 6, hi = (alongX ? A.maxX : A.maxZ) - ROW.hw - 6;
      const mid = (lo + hi) / 2;
      // from the middle of the side outward, both ways
      for (let k = 0; k * 7 <= (hi - lo) / 2; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = mid + sg * k * 7;
        const x = alongX ? t : st.fx, z = alongX ? st.fz : t;
        const ex = alongX ? ROW.hw : ROW.hd, ez = alongX ? ROW.hd : ROW.hw;
        const r = { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez };
        let ylo = Infinity, yhi = -Infinity, dry = true;
        for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
          const px = x + u * ex, pz = z + v * ez, y = floor(px, pz);
          ylo = Math.min(ylo, y); yhi = Math.max(yhi, y);
          if (wet(px, pz)) dry = false;
        }
        if (!dry || yhi - ylo > 0.2) continue;
        if (!clear(r, yhi)) continue;
        return { x: x, z: z, gy: yhi, nx: st.nx, nz: st.nz };
      }
    }
    return null;
  }

  /* A MOTEL ON A SITE SOMEBODY CHOSE (Frontier: one by the road into every
     town, more between them). spec: { name, x, z, nx, nz (toward the road),
     hw, hd, reach (metres of drive out to the carriageway), district, plan }.
     The lot is there from the first minute, a shop like any other (its till
     trades, it is on the map, it can be owed protection); the building is one
     streamed parcel, like a town's. The ground must be flat and clear: that
     is the caller's to know. */
  CBZ.cityMotelStand = function (city, spec) {
    if (!city || !city.root || !spec) return null;
    const alongX = !!spec.nz, hw = spec.hw || 15, hd = spec.hd || 15;
    const lot = { cx: spec.x, cz: spec.z, w: 2 * (alongX ? hw : hd), d: 2 * (alongX ? hd : hw), kind: "motel", district: spec.district || null, town: spec.town || null, grid: false, roadside: true, building: null };
    const site = { root: city.root, lot: lot, x: spec.x, z: spec.z, gy: spec.gy || 0, nx: spec.nx, nz: spec.nz, hw: hw, hd: hd, plan: spec.plan || "court", name: spec.name, noHit: true, paved: true, reach: spec.reach || 0 };
    // where the desk and the office door will be, before anything stands: the
    // office's own numbers (office(): hx 3.8, the register at 1.9, door 1.6..2.6)
    const yaw = Math.atan2(spec.nx, spec.nz), co = Math.round(Math.cos(yaw)), si = Math.round(Math.sin(yaw));
    const W = function (x, z) { return { x: spec.x + x * co + z * si, z: spec.z - x * si + z * co }; };
    const ox = -(hw - SB) + U.OZ, oz = hd - SB - 5.9 / 2, desk = W(ox + 1.9, oz - 0.98), front = W(ox + 1.9, oz + 0.85), door = W(ox + 2.1, oz + (5.9 - 2 * U.WT) / 2 - 1.6);
    const plan0 = { name: spec.name, office: { inside: door }, desk: { x: desk.x, z: desk.z, face: yaw, front: front } };
    lot.building = record(plan0, spec.nx, spec.nz, 0);
    lot.building.motelOf = null; lot.building.ownDrive = true;      // (the court meets the road itself: city/approach.js lays no drive over it)
    lot.address = spec.address || null;
    const e = { lot: lot, site: site, M: null };
    STOOD.push(e);
    (city.lots = city.lots || []).push(lot); (city.shopLots = city.shopLots || []).push(lot);
    const raise = function* () {
      const M = yield* buildSteps(site);
      e.M = M; lot.building.motelOf = M;
      M.lot = lot; signSpots(M, lot);
      Object.assign(lot.building.vendorSpot, { x: M.desk.x, z: M.desk.z, face: M.desk.face });
      lot.building.counterFront = M.desk.front;
      Object.assign(lot.building.door, { x: M.office.inside.x, z: M.office.inside.z });
    };
    const whole = function () { const it = raise(); while (!it.next().done) {} };
    if (CBZ.sliceAt) CBZ.sliceAt({ minX: lot.cx - lot.w / 2 - 6, maxX: lot.cx + lot.w / 2 + 6, minZ: lot.cz - lot.d / 2 - 6, maxZ: lot.cz + lot.d / 2 + 6 }, whole, { name: "motel " + (spec.name || ""), gen: raise });
    else whole();
    return lot;
  };
  // every motel this world has: [{ lot, M (null until it stands), name }]
  CBZ.cityMotels = function () {
    const A = arena(), out = [];
    if (!A) return out;
    if (MOTEL && MOTEL.root === A.root && MOTEL.lot) out.push({ lot: MOTEL.lot, M: MOTEL, name: MOTEL.name });
    for (const e of STOOD) if (e.site.root === A.root && !e.lot.demolished) out.push({ lot: e.lot, M: e.M && e.M.group.parent ? e.M : null, name: e.site.name });
    return out;
  };

  // the motel of the world that is up (null if it has none)
  CBZ.cityMotel = function () {
    const A = arena();
    return MOTEL && A && MOTEL.root === A.root ? MOTEL : null;
  };
  /* The motel, built on open ground if this city gave it no block. Asked
     for by the hitman's room; null = this world has nowhere honest to put
     one. Tried once per world. */
  let refusedRoot = null;
  CBZ.cityMotelEnsure = function () {
    const A = arena();
    if (!A || !A.root) return null;
    if (MOTEL && MOTEL.root === A.root) return MOTEL;
    if (refusedRoot === A.root) return null;
    let M = null;
    try {
      const g = openGround(A);
      if (g) {
        unbuild();
        M = build({ root: A.root, lot: null, x: g.x, z: g.z, gy: g.gy, nx: g.nx, nz: g.nz, hw: ROW.hw, hd: ROW.hd, plan: "row" });
        MOTEL = M;
        // a parcel of its own in the city's list, so the stories that ask for "the motel" find it
        const alongX = g.nz !== 0;
        const lot = { cx: g.x, cz: g.z, w: 2 * (alongX ? ROW.hw : ROW.hd), d: 2 * (alongX ? ROW.hd : ROW.hw), kind: "motel", district: null, grid: false, building: record(M, g.nx, g.nz, 0) };
        M.lot = lot; for (const r of M.lets.concat(M.guestRooms, M.next || [])) r.site = lot;
        signSpots(M, lot);
        if (A.lots) A.lots.push(lot);
      }
    } catch (e) { if (window.console) console.error("[motel] open ground", e); M = null; }
    if (!M) refusedRoot = A.root;
    return M;
  };
  // what stands, for tools: the plan, the rooms, where the row would go if it had to
  CBZ.cityMotelAudit = function () {
    const M = CBZ.cityMotel(), A = arena();
    let row = null;
    try { row = openGround(A); } catch (e) { row = String(e); }
    if (!M) return { built: false, rowSite: row };
    let tris = 0, meshes = 0;
    M.group.traverse(function (o) { if (o.isMesh && o.geometry) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });
    return {
      built: true, plan: M.plan, at: { x: M.x, z: M.z, yaw: +M.yaw.toFixed(2) }, lot: M.lot ? { i: M.lot.i, j: M.lot.j, kind: M.lot.kind } : null,
      rooms: M.rooms.map(function (r) { return r.label; }), hit: M.hit ? { label: M.hit.label, x: +M.hit.x.toFixed(2), z: +M.hit.z.toFixed(2), gy: +M.hit.gy.toFixed(3), nx: M.hit.nx, nz: M.hit.nz } : null,
      standIn: !!M.stand, colliders: M.cols.length, decks: M.plats.length, stalls: M.stalls.length, meshes: meshes, tris: Math.round(tris), rowSite: row,
    };
  };
  // the hitman's room is in its bay (true) or gone from it (false)
  CBZ.cityMotelRoom = function (built) { if (MOTEL) standIn(MOTEL, !built); };

  function isMotelHostDown(M) {
    if (!M) return false;
    const lot = M.lot || null;
    const b = lot && lot.building;
    const g0 = b && b.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (b && (b._tornDown || b.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (M.group && M.group.userData && M.group.userData._cbzDown) return true;
    return false;
  }
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    const M = MOTEL;
    if (!M) return;
    const mb = M.lot && M.lot.building;
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    const refB = realB || b || (lot && lot.building);
    const hit = (lot && M.lot === lot) || (mb && (sameB(mb, b) || sameB(mb, realB))) ||
      (refB && Math.abs(M.x - (refB.ox != null ? refB.ox : (lot ? lot.cx : 0))) <= (refB.w || 30) * 0.5 + 2 &&
        Math.abs(M.z - (refB.oz != null ? refB.oz : (lot ? lot.cz : 0))) <= (refB.d || 30) * 0.5 + 2) ||
      isMotelHostDown(M);
    if (hit) unbuild();
  });

  /* THE MOTELS NEAR YOU: the insides are drawn only when somebody could see
     into one, the signs come up as the light goes, and somebody is staying: a
     few cars in the bays once the city's own kerbs are parked. The clerk is the
     shop's own (city/peds.js posts him at lot.building.vendorSpot). */
  let parkT = 0;
  /* WHO IS STAYING: in each of the other rooms somebody who passes through, for three nights, and then somebody else; one
     room in three is free (city/residents.js, kind "room"). He sleeps there, he is up in it in the morning and in the
     evening, or stands on the walk by his door, and is out by day. His door is locked; go in, and he has something to say
     (city/fitout_plans.js, a tenant's ladder). */
  function lodgers(M) {
    const RS = CBZ.residents, FP = CBZ.fitoutProps, lot = M.lot; if (M.staying || !CBZ.cityStaffPost || !RS || !FP || !FP.folk || !lot) return;
    M.staying = true; const venue = "motel:" + Math.round(M.x) + ":" + Math.round(M.z); if (CBZ.cityStaffVenue) CBZ.cityStaffVenue(venue, { stations: 0, note: "the guests" });
    const here = function () { const m = lot.building && lot.building.motelOf; return m === M && !!M.group.parent && !lot.demolished; };
    M.guestRooms.forEach(function (r, i) {
      if (!r.door || !r.bed) return; const h = RS.unit(lot.cx, lot.cz, { id: "room:" + Math.round(lot.cx) + "_" + Math.round(lot.cz) + ":" + i, n: i, floor: 0, y: r.gy, label: "Room " + r.label }, { kind: "room", motel: true });
      const at = function (x, z) { return { x: r.x + r.nz * x + r.nx * z, z: r.z - r.nx * x + r.nz * z }; }, u = CBZ.hash01 ? CBZ.hash01(r.x, r.z, 0x4d11) : 0.5;
      const home = { room: true, id: r.door.id, door: r.door, warned: false, x0: 0, x1: 0, z0: 0, z1: 0, y: r.gy, dx: r.door.x, dz: r.door.z, inX: -r.nx, inZ: -r.nz,
        inside: function (q) { const dx = q.x - r.x, dz = q.z - r.z; return Math.abs(dx * r.nz - dz * r.nx) < U.HX && Math.abs(dx * r.nx + dz * r.nz) < U.HZ && Math.abs((q.y || 0) - r.gy) < 1.8; } };
      const F = FP.folk(h, home, {}), put = function (what, q, face, bed) {
        const s = F.spec(0, what, {}), k = s.res; s.opts.floorY = r.gy;
        CBZ.cityStaffPost({ venue: venue, id: venue + ":" + i + ":" + what, res: k, job: "motel guest", x: q.x, z: q.z, face: face, bed: bed || null, opts: s.opts, near: 60, far: 100, after: s.after,
          release: function (ped, why) { return !!CBZ.homeward && CBZ.homeward.left(ped, k, why); },
          alive: function (p) { if (!here()) return false; if (p && p.ped && !p.ped.dead && (p.ped._ladder || p.ped.rage)) return true; return s.when(p); } });
      };
      const f = Math.atan2(r.nx, r.nz); put("bed", at((LAY.BED.x0 + LAY.BED.x1) / 2, (LAY.BED.z0 + LAY.BED.z1) / 2), f, r.bed);
      if (u < 0.3) put("up", at(-0.5 - u, U.OZ + 1.0), f + (u - 0.15) * 2); else put("up", at(0.75, 0.6 + u), f + (u - 0.6) * 2.4);
      r.door.lodger = function () { const p = RS.body(RS.key(h, 0)); return p && p !== true && p._propBed ? p : null; };
    });
  }
  // a door along the row that is somebody's (not a let one): where a guest who has just paid is going
  CBZ.cityMotelDoorFor = function (lot, h) {
    const M = lot && lot.building && lot.building.motelOf;
    if (!M || !M.group.parent) return null;
    const L = M.rooms.filter(function (r) { return !r.let && r !== M.hit; });
    if (!L.length) return null;
    const r = L[Math.floor(h * L.length) % L.length], tx = r.nz, tz = -r.nx, a = (U.DOOR.x0 + U.DOOR.x1) / 2, o = U.OZ + 0.7;
    return { x: r.x + r.nx * o + tx * a, z: r.z + r.nz * o + tz * a, fx: r.x + tx * a, fz: r.z + tz * a, label: r.label };
  };
  function tend(M, slow) {
    const pl = CBZ.player, d = pl && pl.pos ? Math.hypot(pl.pos.x - M.x, pl.pos.z - M.z) : Infinity;
    if (M.inside) M.inside.visible = d < (CBZ.sightTo ? CBZ.sightTo(1.5, 3) : 160);
    if (!slow) return;
    if (d <= 200) lodgers(M);
    // (the cars in the bays stand there from where the haze closes)
    const S = CBZ.sight ? CBZ.sight() : null, from = S ? S.far + 60 : 200, late = !!(S && M._tended && d < S.far - 40);
    if (d > from) return;
    M._tended = true;
    if (late && !CBZ.unseen({ x: M.x, z: M.z, r: 18 })) return;
    const A = arena();
    if (!CBZ.cityAddParkedCar || !CBZ.cityCars || !A || A.root !== M.root || A.kerbParked == null) return;
    for (const c of CBZ.cityCars) if (c && c._motelParked === M.name && c._arenaRoot === A.root) return;
    const n = M.stalls.length;
    let made = 0;
    for (let i = 0; i < n && made < 4; i++) {
      const s = M.stalls[i];
      // (the bay at the hitman's own door stays empty: he came on foot)
      if (M.hit && Math.hypot(s.x - M.hit.x, s.z - M.hit.z) < 9.2 && Math.abs((s.x - M.hit.x) * M.hit.nz - (s.z - M.hit.z) * M.hit.nx) < 2.6) continue;
      const h = CBZ.hash01 ? CBZ.hash01(s.x, s.z, 0x4d07) : (i % 3) / 3;
      if (h > 0.42) continue;
      let c = null;
      try { c = CBZ.cityAddParkedCar(s.x, s.z, s.heading, {}); } catch (e) { c = null; }
      if (c) { c._motelParked = M.name; made++; }
    }
    if (!made && n) {
      // every roll came up empty: one car, in the first bay, so the place is not deserted
      try { const c = CBZ.cityAddParkedCar(M.stalls[0].x, M.stalls[0].z, M.stalls[0].heading, {}); if (c) c._motelParked = M.name; } catch (e) {}
    }
  }
  let _nt = -1, _full = false;
  if (CBZ.onUpdate) CBZ.onUpdate(39.3, function (dt) {
    if (!MOTEL && !STOOD.length) return;
    if (MOTEL && isMotelHostDown(MOTEL)) {
      if (MOTEL.group) MOTEL.group.visible = false;
      if (MOTEL.inside) MOTEL.inside.visible = false;
      unbuild();
    }
    const g = CBZ.game, slow = (parkT -= dt || 0.016) <= 0;
    if (slow) parkT = 2;
    const live = slow && g && g.mode === "city" && g.state === "playing";
    if (MOTEL) tend(MOTEL, live);
    // (one that stands is tended; one that was let go of, core/citystream.js, lets go of its meshes' arrays too)
    for (const e of STOOD) if (e.M) { if (e.M.group.parent) tend(e.M, live); else if (e.M.own.geos.length && CBZ.streamFreed && CBZ.streamFreed(e.M.group)) e.M.own.geos.length = 0; }
    if (!live || !MATS) return;
    const nt = CBZ.litAmount == null ? 0 : Math.max(0, Math.min(1, CBZ.litAmount));
    const full = !!(CBZ.refugees && CBZ.refugees.full());                        // (nothing left to let: the light under the name is off. city/refugees.js)
    if (Math.abs(nt - _nt) <= 0.03 && full === _full) return;
    _nt = nt; _full = full;
    MATS.signMotel.emissiveIntensity = 0.06 + nt * 0.7; MATS.signBoard.emissiveIntensity = 0.04 + nt * 0.6;
    MATS.signOffice.emissiveIntensity = 0.06 + nt * 0.7; MATS.signIce.emissiveIntensity = 0.04 + nt * 0.6;
    MATS.signVacancy.emissiveIntensity = full ? 0 : 0.12 + nt * 0.88; if (MATS.signVacancy.color) MATS.signVacancy.color.setScalar(full ? 0.3 : 1); MATS.machines.emissiveIntensity = 0.1 + nt * 0.5;
    MATS.signRed.emissiveIntensity = 0.06 + nt * 1.14; MATS.lampOn.emissiveIntensity = 0.06 + nt * 1.04; MATS.porch.emissiveIntensity = 0.04 + nt * 1.06;      // (the lamps of the walk burned at noon)
  });

  CBZ.motelKit = {
    U: U, LAY: LAY, CELLS: CELLS,
    rng: rng, cv: cv, speckle: speckle, lazyTileTex: lazyTileTex, paperTex: paperTex, aniso: aniso,
    std: std, mats: mats,
    scaleUV: scaleUV, boxGeo: boxGeo, planeGeo: planeGeo, roundBox: roundBox, profile: profile, rod: rod,
    panelGeo: panelGeo, pleatGeo: pleatGeo, flatGeo: flatGeo, wz: wz, wx: wx,
    Batch: Batch,
    unitShell: unitShell, unitBath: unitBath, unitFurniture: unitFurniture, chair: chair,
    doorLeaf: doorLeaf, plaque: plaque,
  };
})();
