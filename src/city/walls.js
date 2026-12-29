/* ============================================================
   city/walls.js — EVERY FENCE AND WALL A PERSON CAN PUT UP.

   A wall is what it is made of, how high it is and what is on top of it, and
   every combination is a kind of piece (systems/building.js) of its own:

       w.<material>.<look>.<decimetres>.<top>      "w.brick.red.25.razor"

   They are made when somebody first asks for one, so nothing has to list them.

     WHAT IT COSTS   a section is 3 m long. The price goes up faster than the
                     height: twice as high is three times the money.
     WHAT IT HOLDS   the box in the world carries what it is made of and how
                     thick (col.give), and a car, a lorry or a tank is held or
                     goes through by one law (city/crashphys.js wallTakes,
                     asked by city/standing.js). A charge asks the charge law
                     (systems/breach.js hole): it cracks, it gets a hole a man
                     can climb through, or it comes down.
     WHAT IS ON TOP  barbed wire on arms, a razor coil, or live wires. The
                     hands and legs of whoever goes over it pay for it
                     (snag, called by the vault in systems/physics.js), and
                     nobody but a player is fool enough to try.

   HOW IT IS DRAWN. A walled estate is a hundred sections, so sections of a lot
   that look alike are one InstancedMesh per part, and the post or pier where
   two meet is one of them too: a corner has one pier, not two halves. A
   section that is hurt steps out of the batch and is drawn by its own mesh:
   cracked, leaning, or with the hole in it.

     CBZ.walls.pick            { mat, look, h (dm), top } what is chosen now
     CBZ.walls.kind(pick?)     its kind name; gate(pick?) the gate that goes with it
     CBZ.walls.name(pick?)     "Red brick wall, 2.5 m, razor wire"
     CBZ.walls.price(pick?)    dollars a section
     CBZ.walls.read(words)     what a sentence asks for, as a pick, or null
     CBZ.walls.blast(piece, x, y, z, W, o)   a charge beside it
     CBZ.walls.snag(actor, rig, move)        somebody goes over the wire
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, B = CBZ && CBZ.building, K = CBZ && CBZ.compoundKit;
  if (!B || !K || CBZ.walls || !window.THREE) return;
  const THREE = window.THREE, M = K.make, CATALOG = B.CATALOG, CELL = B.CELL, L = CELL, G = CBZ.game;
  const { box, cyl, rod, bar, xf, worldUV, merge, coilGeo, det, mat, shared, canvasTex, speckle } = M;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const DEEP = 0.5;                       // a wall goes on into the ground, or a slope shows under it

  /* ================= WHAT THEY ARE PAINTED WITH ============================ */
  function paintWood(base, dark, light) {
    return function (x, w, h) {
      x.fillStyle = base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {       // the grain runs up the board
        const gx = det(i, 5) * w; x.strokeStyle = det(i, 9) < 0.6 ? dark : light; x.globalAlpha = 0.10 + det(i, 3) * 0.22; x.lineWidth = 0.6 + det(i, 7) * 1.8;
        x.beginPath(); x.moveTo(gx, 0); x.bezierCurveTo(gx + (det(i, 11) - 0.5) * 16, h * 0.33, gx + (det(i, 13) - 0.5) * 16, h * 0.66, gx, h); x.stroke();
      }
      for (let i = 0; i < 5; i++) { x.globalAlpha = 0.5; x.fillStyle = dark; x.beginPath(); x.ellipse(det(i, 21) * w, det(i, 23) * h, 2.5, 5, 0, 0, 7); x.fill(); }
      x.globalAlpha = 0.25; const g = x.createLinearGradient(0, h * 0.7, 0, h); g.addColorStop(0, "rgba(30,24,16,0)"); g.addColorStop(1, "rgba(30,24,16,1)"); x.fillStyle = g; x.fillRect(0, h * 0.7, w, h * 0.3); x.globalAlpha = 1;
    };
  }
  // stones as they were found, fitted: a jittered lattice, each cell its own stone
  function paintRubble(tones, joint) {
    return function (x, w, h) {
      x.fillStyle = joint; x.fillRect(0, 0, w, h);
      const rows = [0, 0.15, 0.27, 0.42, 0.53, 0.68, 0.82, 1]; let n = 0;
      for (let r = 0; r + 1 < rows.length; r++) {
        const y0 = rows[r] * h, y1 = rows[r + 1] * h, k = 5 + (r % 2) * 2, off = det(r, 3) * w / k;
        for (let c = -1; c <= k; c++) {
          n++; const x0 = c * w / k + off + (det(((c + k) % k) + r * 9, 5) - 0.5) * w / k * 0.5, x1 = (c + 1) * w / k + off + (det(((c + 1 + k) % k) + r * 9, 5) - 0.5) * w / k * 0.5, j = 2, s = 5;
          x.fillStyle = tones[Math.floor(det(((c + k) % k) + r * 13, 7) * tones.length) % tones.length];
          x.beginPath(); x.moveTo(x0 + j + s, y0 + j); x.lineTo(x1 - j - s, y0 + j + 1); x.quadraticCurveTo(x1 - j, y0 + j, x1 - j, y0 + j + s); x.lineTo(x1 - j - 1, y1 - j - s); x.quadraticCurveTo(x1 - j, y1 - j, x1 - j - s, y1 - j); x.lineTo(x0 + j + s, y1 - j - 1); x.quadraticCurveTo(x0 + j, y1 - j, x0 + j, y1 - j - s); x.lineTo(x0 + j + 1, y0 + j + s); x.quadraticCurveTo(x0 + j, y0 + j, x0 + j + s, y0 + j); x.fill();
          x.fillStyle = "rgba(255,255,255,0.13)"; x.fillRect(x0 + j + s, y0 + j, x1 - x0 - 2 * s, 2); x.fillStyle = "rgba(0,0,0,0.20)"; x.fillRect(x0 + j + s, y1 - j - 3, x1 - x0 - 2 * s, 3);
        }
      }
      speckle(x, w, h, 2600, "40,36,30", "250,245,235");
    };
  }
  function paintPlaster(base, dirt) {
    return function (x, w, h) {
      x.fillStyle = base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 30; i++) { const cx = det(i, 11) * w, cy = det(i, 29) * h, r = 14 + det(i, 5) * 46, g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, det(i, 17) < 0.5 ? "rgba(90,70,50,0.07)" : "rgba(255,252,244,0.12)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); }
      speckle(x, w, h, 1500, "80,64,48", "255,255,250");
      const g = x.createLinearGradient(0, h * 0.8, 0, h); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, dirt); x.fillStyle = g; x.fillRect(0, h * 0.8, w, h * 0.2);
    };
  }
  function paintMetal(base, streak, much) {
    return function (x, w, h) {
      x.fillStyle = base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 40 * much; i++) { const sx = det(i, 5) * w, y0 = det(i, 7) * h * 0.7, len = 20 + det(i, 13) * h * 0.6, g = x.createLinearGradient(0, y0, 0, y0 + len); g.addColorStop(0, streak); g.addColorStop(1, "rgba(0,0,0,0)"); x.globalAlpha = 0.15 + det(i, 3) * 0.35; x.fillStyle = g; x.fillRect(sx, y0, 1 + det(i, 19) * 6, len); }
      x.globalAlpha = 1; speckle(x, w, h, 900, "40,30,24", "240,240,240");
    };
  }
  function paintGabion(x, w, h) {          // stones behind a welded mesh
    paintRubble(["#8d8a83", "#a39e94", "#77746d", "#9a8f7e", "#b1aca2"], "#2c2925")(x, w, h);
    x.strokeStyle = "rgba(205,210,214,0.95)"; x.lineWidth = 1.6; for (let i = 0; i <= 10; i++) { x.beginPath(); x.moveTo(i * w / 10, 0); x.lineTo(i * w / 10, h); x.moveTo(0, i * h / 10); x.lineTo(w, i * h / 10); x.stroke(); }
  }
  // what a blow leaves on a wall that held
  function paintCracks(n) {
    return function (x, w, h) {
      x.clearRect(0, 0, w, h); x.lineCap = "round";
      for (let k = 0; k < n; k++) {
        let px = (0.2 + det(k, 5) * 0.6) * w, py = (0.25 + det(k, 9) * 0.5) * h; const arms = 4 + Math.floor(det(k, 3) * 3);
        for (let a = 0; a < arms; a++) {
          let ang = a / arms * 6.283 + det(k * 7 + a, 11), cx = px, cy = py, lw = 3.2;
          for (let s = 0; s < 9; s++) {
            const nx = cx + Math.cos(ang) * w * 0.05, ny = cy + Math.sin(ang) * h * 0.05; x.strokeStyle = "rgba(18,15,12,0.9)"; x.lineWidth = lw; x.beginPath(); x.moveTo(cx, cy); x.lineTo(nx, ny); x.stroke();
            x.strokeStyle = "rgba(255,250,240,0.28)"; x.lineWidth = 1; x.beginPath(); x.moveTo(cx + 1.5, cy + 1.5); x.lineTo(nx + 1.5, ny + 1.5); x.stroke();
            cx = nx; cy = ny; ang += (det(k * 31 + a * 7 + s, 13) - 0.5) * 1.5; lw *= 0.84;
          }
        }
        x.fillStyle = "rgba(24,20,16,0.85)"; x.beginPath(); for (let s = 0; s < 9; s++) { const r = w * (0.018 + det(k * 17 + s, 19) * 0.03), q = s / 9 * 6.283; x.lineTo(px + Math.cos(q) * r, py + Math.sin(q) * r); } x.fill();
      }
    };
  }
  function paintLive(x, w, h) {
    x.fillStyle = "#f2c21a"; x.fillRect(0, 0, w, h); x.strokeStyle = "#15130c"; x.lineWidth = 5; x.strokeRect(4, 4, w - 8, h - 8);
    x.fillStyle = "#15130c"; x.beginPath(); const p = [[0.56, 0.1], [0.3, 0.52], [0.47, 0.52], [0.38, 0.9], [0.7, 0.42], [0.52, 0.42], [0.66, 0.1]]; p.forEach((q, i) => x[i ? "lineTo" : "moveTo"](q[0] * w, q[1] * h)); x.fill();
  }
  // the kit's lazy materials (mat(key)) with the walls' own beside them
  const OWN = {};
  const lam = (key, w, h, paint, o) => () => new THREE.MeshLambertMaterial(Object.assign({ color: 0xffffff, map: canvasTex("wall_" + key, w, h, paint) }, o || {}));
  const MAKE = {
    cedar: lam("cedar", 128, 256, paintWood("#a9764a", "#5d3a20", "#d9ae7c")), weathered: lam("weathered", 128, 256, paintWood("#8f8a80", "#4b4740", "#c4beb2")), ebony: lam("ebony", 128, 256, paintWood("#3a322c", "#17120f", "#6a5c50")), whitewood: lam("whitewood", 128, 256, paintWood("#eceae3", "#b9b4a8", "#ffffff")),
    fieldstone: lam("fieldstone", 512, 256, paintRubble(["#8c8478", "#a1978a", "#776f64", "#b0a594", "#8a7a66"], "#4b453c")), sandstone: lam("sandstone", 512, 256, paintRubble(["#c5a77c", "#b8966a", "#d3b88f", "#a98860", "#c9ad86"], "#7d6748")), slate: lam("slate", 512, 256, paintRubble(["#565c63", "#666d75", "#484d54", "#757b82", "#5d6066"], "#2b2d31")),
    whiteplaster: lam("whiteplaster", 256, 256, paintPlaster("#eeeae0", "rgba(120,100,76,0.5)")), sandplaster: lam("sandplaster", 256, 256, paintPlaster("#d8be94", "rgba(110,80,48,0.5)")), clayplaster: lam("clayplaster", 256, 256, paintPlaster("#bd7f59", "rgba(86,50,30,0.5)")),
    whiteblock: lam("whiteblock", 256, 256, function (x, w, h) { x.fillStyle = "#eceae4"; x.fillRect(0, 0, w, h); x.fillStyle = "rgba(120,116,108,0.45)"; for (let r = 0; r <= 8; r++) { x.fillRect(0, r * h / 8 - 1, w, 2); for (let c = 0; c <= 4; c++) x.fillRect(c * w / 4 + (r % 2 ? w / 8 : 0) - 1, r * h / 8, 2, h / 8); } speckle(x, w, h, 1200, "90,86,78", "255,255,255"); }),
    paintedbrick: lam("paintedbrick", 256, 128, function (x, w, h) { x.fillStyle = "#e9e6de"; x.fillRect(0, 0, w, h); x.fillStyle = "rgba(120,112,100,0.5)"; for (let r = 0; r <= 10; r++) { x.fillRect(0, r * h / 10 - 0.5, w, 1); for (let c = 0; c <= 7; c++) x.fillRect(c * w / 7 + (r % 2 ? w / 14 : 0), r * h / 10, 1, h / 10); } speckle(x, w, h, 700, "110,100,88", "255,255,255"); }),
    zinc: lam("zinc", 256, 256, paintMetal("#aab1b6", "rgba(70,78,84,0.6)", 0.5), { side: THREE.DoubleSide }), rust: lam("rust", 256, 256, paintMetal("#8a5232", "rgba(48,22,12,0.9)", 2), { side: THREE.DoubleSide }), greensheet: lam("greensheet", 256, 256, paintMetal("#3f5b46", "rgba(20,30,22,0.7)", 0.7), { side: THREE.DoubleSide }), bluesheet: lam("bluesheet", 256, 256, paintMetal("#41617e", "rgba(20,30,44,0.7)", 0.7), { side: THREE.DoubleSide }),
    corten: lam("corten", 256, 256, paintMetal("#7c4327", "rgba(44,20,10,0.8)", 2.4)), plate: lam("plate", 256, 256, paintMetal("#4a5157", "rgba(16,18,20,0.8)", 1)), olive: lam("olive", 256, 256, paintMetal("#565b3f", "rgba(28,30,18,0.7)", 1)),
    cast: () => { M.askPhoto(); return lam("cast", 512, 512, (x, w, h, photo) => M.paintPanel(x, w, h, photo || M.PHOTO.im, true), { color: 0xe6e2da })(); },
    gabion: lam("gabion", 512, 256, paintGabion), tile: lam("tile", 64, 64, paintPlaster("#b5603c", "rgba(70,30,16,0.4)")),
    iron: () => (CBZ.pbrMat ? CBZ.pbrMat(0x17191b, { roughness: 0.5, metalness: 0.4 }) : new THREE.MeshLambertMaterial({ color: 0x17191b })),
    bronze: () => (CBZ.pbrMat ? CBZ.pbrMat(0x4a3a28, { roughness: 0.5, metalness: 0.5 }) : new THREE.MeshLambertMaterial({ color: 0x4a3a28 })),
    insul: () => new THREE.MeshLambertMaterial({ color: 0xc2561e }), livesign: lam("livesign", 96, 96, paintLive),
    crack1: lam("crack1", 256, 256, paintCracks(1), { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), crack2: lam("crack2", 256, 256, paintCracks(3), { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  const paint = (key) => OWN[key] || (MAKE[key] ? (OWN[key] = shared(MAKE[key]())) : null);
  function stuff(key) {
    const m = paint(key); if (m) return m;
    if (/^(brick|stone)_/.test(key)) return (OWN[key] = CBZ.masonryMat ? CBZ.masonryMat(key) : CBZ.cmat(0x8a4a36));
    return mat(key);
  }

  /* ================= WHAT THEY ARE BUILT OF ================================
     body(h, look) -> [[geometry, material], ...]: the first is the wall itself.
     pier(h, look) -> the same for the post where two sections meet.
     t metres thick (what a car meets), k the charge law's hardness, eq how thick
     a wall of that hardness it is worth to a charge. */
  // upright boards with a point on them, or without
  function pales(n, w, t, y0, h, z, point, jit) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i + 0.5) * L / n, g = new THREE.BoxGeometry(w, h - y0, t, point ? 2 : 1, 1, 1);
      if (point) { const P = g.attributes.position; for (let v = 0; v < P.count; v++) if (P.getY(v) > 0 && Math.abs(P.getX(v)) > 0.001) P.setY(v, P.getY(v) - point); g.computeVertexNormals(); }
      xf(g, x, (h + y0) / 2 + (jit ? (det(i, 7) - 0.5) * jit : 0), z + (jit ? (i % 2 ? 0.012 : -0.012) : 0));
      out.push(worldUV(g, 0.6, 2.4, det(i, 3) * 3, det(i, 5) * 2));
    }
    return out;
  }
  const rails = (ys, w, t, z) => ys.map((y, i) => worldUV(box(L, w, t, 0, y, z), 2.4, 0.6, i * 0.7, i * 0.3));
  // a sheet pressed into ribs: the profile, run up the wall
  function ribbed(h, y0, z, depth, ribs) {
    const n = ribs * 4, g = new THREE.PlaneGeometry(L, h - y0, n, 1), P = g.attributes.position, U = g.attributes.uv;
    for (let v = 0; v < P.count; v++) { const i = v % (n + 1), k = i % 4; P.setX(v, -L / 2 + L * ((i - (k === 1 ? 0.35 : k === 3 ? -0.35 : 0)) / n)); P.setZ(v, k === 2 || k === 1 ? -depth : 0); U.setXY(v, (P.getX(v) + 1.5) / 2, (P.getY(v)) / 2); }
    g.computeVertexNormals(); return xf(g, 0, (h + y0) / 2, z);
  }
  const solid = (h, t, tu, tv, bv) => worldUV(box(L, h + DEEP, t, 0, (h - DEEP) / 2, 0), tu, tv, 1.5, bv || 0);
  const coping = (h, w, th) => worldUV(box(L, th, w, 0, h - th / 2, 0), 2, 2);
  const cap = (h, s, lift) => worldUV(merge([box(s, 0.1, s, 0, h + lift, 0), xf(new THREE.ConeGeometry(s * 0.62, 0.14, 4), 0, h + lift + 0.12, 0, 0, Math.PI / 4, 0)]), 2, 2);
  const block = (h, s, tu, tv) => worldUV(box(s, h + DEEP, s, 0, (h - DEEP) / 2, 0), tu, tv);
  const thickOf = (m, h) => (typeof m.t === "function" ? m.t(h) : m.t);

  const wood = (look) => ({ white: "whitewood", cedar: "cedar", dark: "ebony", grey: "weathered" }[look] || "cedar");
  const iron = (look) => (look === "bronze" ? "bronze" : look === "white" ? "whitewood" : "iron");
  const MATS = {
    picket: { name: "picket fence", looks: { white: "White", cedar: "Cedar", grey: "Grey" }, H: [10, 12, 15], cost: 150, hp: 60, t: 0.05, give: "picket", tier: "wood", kind: "wood", open: true, k: 0.23, eq: 0.03,
      body: (h, l) => [[merge(pales(22, 0.085, 0.022, 0.06, h, -0.04, 0.06).concat(rails([h * 0.28, h * 0.74], 0.09, 0.04, 0))), wood(l)]],
      pier: (h, l) => [[worldUV(merge([box(0.1, h + 0.1 + DEEP, 0.1, 0, (h + 0.1 - DEEP) / 2, 0), xf(new THREE.ConeGeometry(0.085, 0.08, 4), 0, h + 0.14, 0, 0, Math.PI / 4, 0)]), 0.6, 2.4), wood(l)]] },
    boards: { name: "board fence", looks: { cedar: "Cedar", grey: "Weathered", dark: "Dark", white: "White" }, H: [15, 20, 25, 30], cost: 210, hp: 130, t: 0.06, give: "timber", tier: "wood", kind: "wood", k: 0.23, eq: 0.06,
      body: (h, l) => [[merge(pales(20, 0.149, 0.022, -0.1, h - 0.03, -0.04, 0, 0.02).concat(rails(h > 2 ? [0.35, h / 2, h - 0.35] : [0.3, h - 0.3], 0.1, 0.045, 0.01), rails([h], 0.035, 0.12, -0.02))), wood(l)]],
      pier: (h, l) => [[worldUV(box(0.12, h + 0.05 + DEEP, 0.12, 0, (h + 0.05 - DEEP) / 2, 0.02), 0.6, 2.4), wood(l)]] },
    slats: { name: "slatted fence", looks: { cedar: "Cedar", dark: "Black", grey: "Grey" }, H: [15, 20, 25], cost: 320, hp: 120, t: 0.05, give: "timber", tier: "wood", kind: "wood", k: 0.23, eq: 0.05,
      body: (h, l) => { const n = Math.round(h / 0.125), P = []; for (let i = 0; i < n; i++) P.push(worldUV(box(L, h / n - 0.014, 0.024, 0, (i + 0.5) * h / n, -0.03), 2.4, 0.6, det(i, 3) * 3, det(i, 5))); for (const x of [-0.75, 0, 0.75]) P.push(worldUV(box(0.05, h, 0.04, x, h / 2, 0), 0.6, 2.4)); return [[merge(P), wood(l)]]; },
      pier: (h) => [[merge([box(0.09, h + 0.02 + DEEP, 0.09, 0, (h + 0.02 - DEEP) / 2, 0)]), "iron"]] },
    logs: { name: "log palisade", looks: { cedar: "Log", dark: "Tarred", grey: "Old" }, H: [20, 25, 30, 40], cost: 420, hp: 260, t: 0.26, give: "timber", tier: "wood", kind: "wood", k: 0.23, eq: 0.2,
      body: (h, l) => { const P = []; for (let i = 0; i < 12; i++) { const r = 0.125 + det(i, 3) * 0.012, x = -L / 2 + (i + 0.5) * L / 12, j = (det(i, 7) - 0.5) * 0.16, a = cyl(r, r * 1.06, h - 0.25 + DEEP + j, 7, x, (h - 0.25 - DEEP + j) / 2, 0), c = xf(new THREE.ConeGeometry(r, 0.3, 7), x, h - 0.1 + j, 0); for (const g of [a, c]) { const U = g.attributes.uv; for (let v = 0; v < U.count; v++) U.setXY(v, U.getX(v) * 1.4 + det(i, 5), U.getY(v) * h / 2.4); P.push(g); } } return [[merge(P.concat(rails([h * 0.3, h * 0.72], 0.14, 0.08, 0.15))), wood(l)]]; },
      pier: null },
    railing: { name: "iron railing", looks: { black: "Black", bronze: "Bronze", white: "White" }, H: [10, 15, 20, 25, 30], cost: 640, hp: 260, t: 0.03, give: { mat: "railing", kJ: 24, kN: 95, kg: 22 }, tier: "steel", kind: "metal", open: true, k: 0.7, eq: 0.04,
      body: (h, l) => { const P = [box(L, 0.035, 0.05, 0, 0.14, 0), box(L, 0.035, 0.05, 0, h - 0.18, 0)]; if (h > 1.8) P.push(box(L, 0.03, 0.045, 0, h - 0.5, 0)); for (let i = 0; i < 25; i++) { const x = -L / 2 + (i + 0.5) * L / 25; P.push(box(0.02, h - 0.1, 0.02, x, h / 2, 0)); P.push(xf(new THREE.ConeGeometry(0.028, 0.12, 4), x, h - 0.01, 0)); } return [[merge(P), iron(l)], [solid(0.12, 0.26, 2, 2), "trim"]]; },
      pier: (h, l) => [[merge([box(0.08, h + 0.1 + DEEP, 0.08, 0, (h + 0.1 - DEEP) / 2, 0), xf(new THREE.SphereGeometry(0.07, 10, 8), 0, h + 0.15, 0)]), iron(l)]] },
    chain: { name: "chain-link fence", looks: { zinc: "Galvanised" }, H: [15, 20, 25, 30, 40], cost: 190, hp: 160, t: 0.05, give: "mesh", tier: "fence", kind: "metal", open: true, k: 0.23, eq: 0.02,
      body: (h) => [[worldUV(merge([xf(new THREE.PlaneGeometry(L, h - 0.08), 0, h / 2 + 0.02, 0)]), 0.42, 0.42), "chain"], [merge([rod(0.024, [-L / 2, h - 0.03, 0], [L / 2, h - 0.03, 0], 6), rod(0.008, [-L / 2, 0.1, 0], [L / 2, 0.1, 0], 4), box(L, 0.12, 0.26, 0, 0, 0)]), "galv"]],
      pier: (h) => [[merge([cyl(0.045, 0.045, h + 0.08 + DEEP, 8, 0, (h + 0.08 - DEEP) / 2, 0), cyl(0.055, 0.055, 0.05, 8, 0, h + 0.09, 0)]), "galv"]] },
    sheet: { name: "sheet-metal wall", looks: { zinc: "Zinc", rust: "Rusty", green: "Green", blue: "Blue" }, H: [15, 20, 25, 30, 40], cost: 300, hp: 220, t: 0.04, give: { mat: "sheet", kJ: 13, kN: 48, kg: 11 }, tier: "sheet", kind: "metal", k: 0.7, eq: 0.05,
      body: (h, l) => { return [[merge([ribbed(h, -0.05, 0, 0.045, 12)]), { zinc: "zinc", rust: "rust", green: "greensheet", blue: "bluesheet" }[l] || "zinc"], [merge([box(L, 0.06, 0.05, 0, h * 0.3, 0.05), box(L, 0.06, 0.05, 0, h * 0.78, 0.05), box(L, 0.03, 0.1, 0, h + 0.005, -0.01)]), "steel"]]; },
      pier: (h) => [[merge([box(0.1, h + 0.02 + DEEP, 0.1, 0, (h + 0.02 - DEEP) / 2, 0.06)]), "steel"]] },
    brick: { name: "brick wall", looks: { red: "Red", brown: "Brown", buff: "Buff", grey: "Grey", white: "Painted" }, H: [10, 15, 20, 25, 30, 40], cost: 880, hp: 440, t: (h) => (h > 2.1 ? 0.34 : 0.23), give: "brick", tier: "brick", kind: "brick", k: 0.35, eq: (t) => t,
      skin: (l) => (l === "white" ? "paintedbrick" : "brick_" + (l || "red")),
      body: (h, l, t, S) => [[solid(h - 0.08, t, 1.6, 0.8), S], [merge([coping(h, t + 0.1, 0.08), worldUV(box(L, 0.18, t + 0.08, 0, 0.06, 0), 2, 2)]), "trim"]],
      pier: (h, l, t, S) => [[block(h + 0.1, t + 0.16, 1.6, 0.8), S], [cap(h, t + 0.28, 0.13), "trim"]] },
    block: { name: "block wall", looks: { grey: "Grey", white: "White" }, H: [10, 15, 20, 25, 30, 40], cost: 560, hp: 360, t: 0.2, give: "masonry", tier: "brick", kind: "concrete", k: 0.35, eq: (t) => t,
      skin: (l) => (l === "white" ? "whiteblock" : "cmu"),
      body: (h, l, t, S) => [[solid(h - 0.06, t, 1.6, 1.6), S], [coping(h, t + 0.05, 0.06), "trim"]],
      pier: (h, l, t, S) => [[block(h + 0.04, t + 0.2, 1.6, 1.6), S], [worldUV(box(t + 0.28, 0.08, t + 0.28, 0, h + 0.08, 0), 2, 2), "trim"]] },
    stone: { name: "stone wall", looks: { field: "Fieldstone", sand: "Sandstone", slate: "Slate", lime: "Limestone", gran: "Granite" }, H: [10, 15, 20, 25, 30, 40], cost: 1350, hp: 620, t: 0.42, give: "stone", tier: "stone", kind: "rock", k: 0.45, eq: (t) => t,
      skin: (l) => ({ field: "fieldstone", sand: "sandstone", slate: "slate", lime: "stone_lime", gran: "stone_gran" }[l] || "fieldstone"),
      body: (h, l, t, S) => [[solid(h - 0.1, t, 2.4, 1.2), S], [coping(h, t + 0.1, 0.1), S === "stone_lime" ? "trim" : S]],
      pier: (h, l, t, S) => [[block(h + 0.14, t + 0.18, 2.4, 1.2), S], [cap(h, t + 0.3, 0.17), "trim"]] },
    render: { name: "plastered wall", looks: { white: "White", sand: "Sand", clay: "Terracotta" }, H: [10, 15, 20, 25, 30], cost: 640, hp: 320, t: 0.26, give: "adobe", tier: "brick", kind: "concrete", k: 0.23, eq: (t) => t,
      skin: (l) => ({ white: "whiteplaster", sand: "sandplaster", clay: "clayplaster" }[l] || "whiteplaster"),
      body: (h, l, t, S) => { const P = []; for (let i = 0; i < 14; i++) for (const s of [-1, 1]) P.push(xf(new THREE.CylinderGeometry(0.105, 0.115, t * 0.72, 6, 1, false, 0, Math.PI), -L / 2 + (i + 0.5) * L / 14, h - 0.07, s * t * 0.3, s > 0 ? Math.PI / 2 + 0.42 : -Math.PI / 2 - 0.42, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2)); return [[solid(h - 0.06, t, 3, 3), S], [merge(P.concat([box(L, 0.06, 0.12, 0, h + 0.03, 0)])), "tile"]]; },
      pier: (h, l, t, S) => [[block(h + 0.16, t + 0.2, 3, 3), S], [xf(new THREE.ConeGeometry((t + 0.34) * 0.72, 0.24, 4), 0, h + 0.28, 0, 0, Math.PI / 4, 0), "tile"]] },
    concrete: { name: "concrete wall", looks: { grey: "Cast" }, H: [10, 15, 20, 25, 30, 40, 50, 60], cost: 1150, hp: 520, t: (h) => 0.16 + 0.05 * h, give: "concrete", tier: "concrete", kind: "concrete", k: 0.45, eq: (t) => t,
      skin: () => "cast",
      body: (h, l, t, S) => [[solid(h - 0.1, t, 3, 3), S], [merge([coping(h, t + 0.12, 0.12), worldUV(box(L, 0.4, t + 0.16, 0, 0.0, 0), 2, 2)]), "trim"]],
      pier: (h, l, t) => [[block(h + 0.02, t + 0.12, 2, 2), "trim"]] },
    steel: { name: "steel wall", looks: { plate: "Plate", corten: "Rust-red", olive: "Olive" }, H: [20, 25, 30, 40, 50, 60], cost: 2400, hp: 820, t: (h) => 0.06 + 0.01 * h, give: "steel", tier: "steel", kind: "metal", k: 0.7, eq: (t) => t * 6,
      skin: (l) => ({ plate: "plate", corten: "corten", olive: "olive" }[l] || "plate"),
      body: (h, l, t, S) => { const P = [worldUV(box(L, h + DEEP, 0.05, 0, (h - DEEP) / 2, -0.02), 3, 3, 1.5)]; for (const x of [-1, 0, 1]) P.push(worldUV(box(0.05, h, 0.1, x * 0.75, h / 2, 0.05), 3, 3)); for (const y of [0.4, h * 0.55, h - 0.12]) P.push(worldUV(box(L, 0.08, 0.1, 0, y, 0.05), 3, 3)); P.push(worldUV(box(L, 0.05, 0.2, 0, h - 0.01, 0.01), 3, 3)); return [[merge(P), S]]; },
      pier: (h, l, t, S) => [[worldUV(merge([box(0.24, h + 0.06 + DEEP, 0.035, 0, (h + 0.06 - DEEP) / 2, -0.12), box(0.24, h + 0.06 + DEEP, 0.035, 0, (h + 0.06 - DEEP) / 2, 0.12), box(0.035, h + 0.06 + DEEP, 0.22, 0, (h + 0.06 - DEEP) / 2, 0), box(0.28, 0.04, 0.3, 0, h + 0.08, 0)]), 3, 3), S]] },
    gabion: { name: "gabion barrier", looks: { rock: "Rock-filled" }, H: [10, 20, 30], cost: 1500, hp: 1100, t: 1, give: "stone", tier: "stone", kind: "rock", k: 0.45, eq: () => 0.95,
      skin: () => "gabion",
      body: (h, l, t, S) => [[solid(h, t, 2, 1), S]], pier: null },
  };
  const ORDER = { Fences: ["picket", "boards", "slats", "logs", "railing", "chain", "sheet"], Walls: ["brick", "block", "stone", "render", "concrete", "steel", "gabion"] };
  const TOPS = { none: { name: "", cost: 0, up: 0 }, barb: { name: "barbed wire", cost: 160, up: 0.5 }, razor: { name: "razor wire", cost: 390, up: 0.5 }, live: { name: "live wires", cost: 1250, up: 0.65 } }, TOPN = ["none", "barb", "razor", "live"];

  /* ---- what is on top, standing on a wall `h` high -------------------------- */
  function barbs(P, a, b, n) {              // a strand with its barbs on it
    P.push(rod(0.0045, a, b, 3));
    for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k; P.push(box(0.05, 0.005, 0.005, x, y, z, 0, 0.6, 0.7), box(0.05, 0.005, 0.005, x + 0.01, y, z, 0.9, 0.2, -0.8)); }
  }
  const TOP = {
    barb: (h) => { const P = []; for (const x of [-0.75, 0.75]) P.push(bar(0.035, [x, h - 0.08, 0], [x, h + 0.12, 0]), bar(0.032, [x, h + 0.1, 0], [x, h + 0.46, -0.34])); for (let k = 0; k < 4; k++) { const u = k / 3; barbs(P, [-L / 2, h + 0.12 + 0.33 * u, -0.02 - 0.31 * u], [L / 2, h + 0.12 + 0.33 * u, -0.02 - 0.31 * u], 10); } return [[merge(P), "wire"]]; },
    razor: (h) => { const P = [coilGeo(L, h + 0.03, 0, 0.24, 16)]; for (let i = 0; i < 96; i++) { const a = i / 96 * 16 * 6.283, x = -L / 2 + i / 96 * L; P.push(box(0.055, 0.004, 0.02, x, h + 0.27 + Math.sin(a) * 0.24, Math.cos(a) * 0.24, a, 0.3, 0)); } for (const x of [-0.75, 0.75]) P.push(bar(0.035, [x, h - 0.06, 0], [x, h + 0.5, 0])); P.push(rod(0.005, [-L / 2, h + 0.27, 0], [L / 2, h + 0.27, 0], 3)); return [[merge(P), "wire"]]; },
    live: (h) => { const P = [], I = []; for (const x of [-0.75, 0.75]) { P.push(bar(0.03, [x, h - 0.08, 0], [x, h + 0.64, 0])); for (let k = 0; k < 5; k++) I.push(cyl(0.022, 0.022, 0.07, 8, x, h + 0.1 + k * 0.125, -0.04, Math.PI / 2, 0, 0)); } for (let k = 0; k < 5; k++) P.push(rod(0.005, [-L / 2, h + 0.1 + k * 0.125, -0.07], [L / 2, h + 0.1 + k * 0.125, -0.07], 3)); return [[merge(P), "wire"], [merge(I), "insul"], [merge([box(0.3, 0.3, 0.012, 0, h + 0.34, -0.09)]), "livesign"]]; },
  };

  /* ================= A KIND, WHEN SOMEBODY ASKS FOR IT ===================== */
  const round = (n) => (n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 50) * 50);
  function clean(p) {
    p = p || pick; const m = MATS[p.mat] ? p.mat : "brick", D = MATS[m], look = D.looks[p.look] ? p.look : Object.keys(D.looks)[0];
    let h = D.H[0]; for (const q of D.H) if (Math.abs(q - (p.h || 20)) < Math.abs(h - (p.h || 20))) h = q;
    return { mat: m, look: look, h: h, top: TOPS[p.top] ? p.top : "none" };
  }
  const nameOf = (p) => ((p = clean(p)), "w." + p.mat + "." + p.look + "." + p.h + "." + p.top);
  function pickOf(kind) { const a = typeof kind === "string" && kind.slice(0, 2) === "w." ? kind.split(".") : null; return a && MATS[a[1]] ? clean({ mat: a[1], look: a[2], h: +a[3], top: a[4] }) : null; }
  function priceOf(p) { p = clean(p); const h = p.h / 10; return round(MATS[p.mat].cost * Math.pow(h / 2, 1.58) + (p.top !== "none" ? TOPS[p.top].cost : 0)); }
  function words(p) {
    p = clean(p); const D = MATS[p.mat], l = D.looks[p.look], one = Object.keys(D.looks).length < 2, s = (one ? "" : l + " ") + D.name;
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() + ", " + (p.h / 10) + " m" + (p.top !== "none" ? ", " + TOPS[p.top].name : "");
  }
  const geos = new Map();
  // the drawn parts of a section or a pier, once: [{ g, m }]
  function partsOf(id, fn) {
    let a = geos.get(id); if (a) return a;
    a = (fn() || []).map((q) => { q[0]._shared = true; if (!q[0].boundingSphere) q[0].computeBoundingSphere(); return { g: q[0], m: stuff(q[1]) }; });
    geos.set(id, a); return a;
  }
  function make(kind) {
    const p = pickOf(kind); if (!p) return null;
    const D = MATS[p.mat], h = p.h / 10, t = thickOf(D, h), S = D.skin ? D.skin(p.look) : "", face = Math.max(0.05, t / 2);
    const body = () => partsOf("b." + p.mat + "." + p.look + "." + p.h, () => D.body(h, p.look, t, S)), top = () => (p.top === "none" ? [] : partsOf("t." + p.top + "." + p.h, () => TOP[p.top](h)));
    const give = typeof D.give === "string" ? { mat: D.give, t: D.give === "picket" || D.give === "mesh" ? 0 : t, h: h } : Object.assign({ t: 0, h: h }, D.give);
    const def = CATALOG[kind] = {
      kind: kind, kit: true, cityOnly: true, solid: true, walkTop: false, wall: p, slot: "edge", support: "ground", tier: D.tier, label: words(p), price: priceOf(p), give: give,
      footprint: { hx: L / 2, hz: face }, y0: 0, y1: h, mountY: h + (p.top === "none" ? 0 : TOPS[p.top].up), hp: Math.round(D.hp * (0.55 + 0.15 * h)), blockLOS: !D.open, body: body, top: top,
      pier: D.pier ? () => partsOf("p." + p.mat + "." + p.look + "." + p.h, () => D.pier(h, p.look, t, S)) : null,
      build: function () { const root = own(body(), top()); return root; },
      onPlace: function (piece) { for (const c of piece.colliders || []) { c.give = give; if (p.top !== "none") c.wire = p.top; } inBatch(piece); },
      onRemove: function (piece) { outBatch(piece); },
      onReplay: function (piece) { const c = piece.contents; if (c && c.hole) open(piece, c.hole, true); else hurt(piece, piece.hp / piece.maxHp < 0.33 ? 2 : piece.hp / piece.maxHp < 0.66 ? 1 : 0); },
      onHurt: hurt, onBroken: broken,
    };
    return def;
  }
  B.maker = make;                                   // building.js asks here for a kind it has no name for
  const OLD = { cwall: "w.concrete.grey.30.razor", bwall: "w.brick.red.30.none", fence: "w.chain.zinc.25.razor" };
  B.renamed = (k) => OLD[k] || k;                   // what the three fixed walls of older saves are now
  // a section on its own: the wall is the root, what belongs to it hangs on it
  function own(body, top) {
    const root = new THREE.Mesh(body[0].g, body[0].m); root.castShadow = root.receiveShadow = true;
    for (const q of body.slice(1).concat(top)) { const m = new THREE.Mesh(q.g, q.m); m.receiveShadow = true; m.castShadow = body.indexOf(q) >= 0; m.matrixAutoUpdate = false; root.add(m); }
    return root;
  }

  /* ================= THE BATCHES =========================================== */
  const pools = new Map(), _mx = new THREE.Matrix4(), _zero = new THREE.Matrix4().makeScale(0, 0, 0), dirty = new Set();
  function pool(grid, id, q, cast) {
    const k = grid + "|" + id; let P = pools.get(k);
    if (!P) pools.set(k, P = { k: k, q: q, cast: cast, im: null, cap: 0, at: new Map(), n: 0 });
    return P;
  }
  function grow(P) {
    const cap = P.cap ? P.cap * 2 : 16, im = new THREE.InstancedMesh(P.q.g, P.q.m, cap); im.castShadow = P.cast; im.receiveShadow = true; im.count = P.n; im.matrixAutoUpdate = false; im.userData.dynamic = true; im.name = "walls";
    if (P.im) { im.instanceMatrix.array.set(P.im.instanceMatrix.array); if (P.im.instanceColor) { im.setColorAt(0, _tone); im.instanceColor.array.set(P.im.instanceColor.array); } if (P.im.parent) P.im.parent.remove(P.im); P.im.dispose(); }
    P.im = im; P.cap = cap; CBZ.scene.add(im);
  }
  // cast one by one: no two sections of concrete or steel are quite the same grey
  const _tone = new THREE.Color(), TONED = /\|[bp]\.(?:concrete|steel|gabion)\./;
  function put(P, id, m) {
    let i = P.at.get(id); if (i == null) { if (P.n >= P.cap) grow(P); i = P.n++; P.at.set(id, i); P.im.count = P.n; }
    if (P.toned == null) P.toned = TONED.test(P.k); if (P.toned) { const e = m.elements, k = Math.abs(Math.round(e[12] * 2) * 31 + Math.round(e[14] * 2) * 17), t = 0.9 + 0.14 * det(k, 7); P.im.setColorAt(i, _tone.setRGB(t, t, t * (0.985 + 0.03 * det(k, 11)))); P.im.instanceColor.needsUpdate = true; }
    P.im.setMatrixAt(i, m); dirty.add(P);
  }
  function take(P, id) {
    const i = P.at.get(id); if (i == null) return; P.at.delete(id); const last = --P.n;
    if (i !== last) { P.im.getMatrixAt(last, _mx); P.im.setMatrixAt(i, _mx); if (P.im.instanceColor) { P.im.getColorAt(last, _tone); P.im.setColorAt(i, _tone); P.im.instanceColor.needsUpdate = true; } for (const [k, v] of P.at) if (v === last) { P.at.set(k, i); break; } }
    P.im.count = P.n; dirty.add(P);
    if (!P.n) { if (P.im.parent) P.im.parent.remove(P.im); P.im.dispose(); pools.delete(P.k); dirty.delete(P); }
  }
  function flush() { for (const P of dirty) { P.im.instanceMatrix.needsUpdate = true; P.im.computeBoundingSphere(); } dirty.clear(); }
  if (CBZ.onAlways) CBZ.onAlways(97, flush); else CBZ.onUpdate(97, flush);

  const ends = new Map();                           // "grid|x,z" -> { x, y, z, ids: Set, drawn: [Pool, id] }
  function endsOf(piece) { const a = piece.rot % 2 ? [0, 1] : [1, 0], p = piece.pos; return [-1, 1].map((s) => ({ x: p.x + a[0] * s * L / 2, z: p.z + a[1] * s * L / 2 })); }
  function pier(k) {
    const E = ends.get(k); if (!E) return;
    if (E.drawn) { for (const d of E.drawn) take(d, k); E.drawn = null; }
    let best = null; for (const id of E.ids) { const q = CBZ.pieces.get(id), d = q && q.defRef; if (q && q.alive && d && d.pier && (!best || d.y1 > best.d.y1)) best = { d: d, q: q }; }
    if (!E.ids.size) { ends.delete(k); return; } if (!best) return;
    const g = best.q.grid ? best.q.grid.id : "g", t = best.d.wall; _mx.makeRotationY(-best.q.rot * Math.PI / 2).setPosition(E.x, E.y, E.z);
    E.drawn = best.d.pier().map((q, i) => { const P = pool(g, "p." + t.mat + "." + t.look + "." + t.h + "#" + i, q, true); put(P, k, _mx); return P; });
  }
  function rows(piece) {
    const d = piece.defRef, t = d.wall, g = piece.grid ? piece.grid.id : "g", b = "b." + t.mat + "." + t.look + "." + t.h, o = "t." + t.top + "." + t.h;
    return d.body().map((q, i) => pool(g, b + "#" + i, q, true)).concat(d.top().map((q, i) => pool(g, o + "#" + i, q, false)));
  }
  function inBatch(piece) {
    const m = piece.meshRef; if (!m) return;
    m.visible = false;                              // (bullets and eyes still ask it: they do not look at `visible`)
    _mx.makeRotationY(-piece.rot * Math.PI / 2).setPosition(piece.pos.x, piece.pos.y, piece.pos.z);
    piece._wallRows = rows(piece); for (const P of piece._wallRows) put(P, piece.id, _mx);
    for (const e of endsOf(piece)) { const k = (piece.grid ? piece.grid.id : "g") + "|" + e.x.toFixed(1) + "," + e.z.toFixed(1); let E = ends.get(k); if (!E) ends.set(k, E = { x: e.x, y: piece.pos.y, z: e.z, ids: new Set(), drawn: null }); E.ids.add(piece.id); (piece._wallEnds || (piece._wallEnds = [])).push(k); pier(k); }
  }
  function stepOut(piece) { if (!piece._wallRows) return; for (const P of piece._wallRows) take(P, piece.id); piece._wallRows = null; if (piece.meshRef) piece.meshRef.visible = true; }
  function outBatch(piece) { if (piece._wallRows) { for (const P of piece._wallRows) take(P, piece.id); piece._wallRows = null; } for (const k of piece._wallEnds || []) { const E = ends.get(k); if (E) { E.ids.delete(piece.id); pier(k); } } piece._wallEnds = null; }

  /* ================= WHAT BLOWS DO TO THEM ================================= */
  const HARD = { brick: 1, concrete: 1, rock: 1 };
  // it held, and shows it: a lean, cracks on both faces of a masonry wall
  function hurt(piece, stage) {
    const m = piece.meshRef, d = piece.defRef; if (!m || !d || !d.wall || piece._holed || (piece._stage || 0) === stage) return;
    piece._stage = stage; if (!stage) { m.rotation.x = 0; m.updateMatrix(); if (piece._cracks) { m.remove(piece._cracks); piece._cracks = null; } return; }
    stepOut(piece); const hard = HARD[MATS[d.wall.mat].kind], s = det(parseInt(piece.id.slice(3), 36) || 1, 5) < 0.5 ? -1 : 1;
    m.rotation.order = "YXZ"; m.rotation.x = s * (hard ? 0.022 : 0.075) * stage; m.updateMatrix();
    if (!hard) return; const h = d.y1, t = Math.max(0.06, thickOf(MATS[d.wall.mat], h) / 2 + 0.004), key = "crack" + stage + "." + h + "." + t.toFixed(3);
    const g = partsOf(key, () => [[merge([xf(new THREE.PlaneGeometry(L, h), 0, h / 2, -t, 0, Math.PI, 0), xf(new THREE.PlaneGeometry(L, h), 0, h / 2, t)]), "crack" + stage]])[0];
    if (piece._cracks) m.remove(piece._cracks); piece._cracks = new THREE.Mesh(g.g, g.m); piece._cracks.renderOrder = 2; piece._cracks.matrixAutoUpdate = false; m.add(piece._cracks);
  }
  // it goes down: into what it was made of, the way it was pushed. at: { x, y, z, dx, dz, v }
  function broken(piece, type, at) {
    const m = piece.meshRef, d = piece.defRef, D = CBZ.debris; if (!m || !d) return; const k = MATS[d.wall.mat].kind, h = d.y1;
    stepOut(piece); if (piece._cracks) { m.remove(piece._cracks); piece._cracks = null; }
    const v = at && at.v > 0 ? Math.min(14, at.v * 0.55) : type === "explosive" ? 6 : 2.2, a = at || {}, w = { x: a.x != null ? a.x : piece.pos.x, y: a.y != null ? a.y : piece.pos.y + h * 0.4, z: a.z != null ? a.z : piece.pos.z };
    if (D) try { D.shatter(m, { kind: k, at: w, power: type === "explosive" ? 1.3 : 1, speed: v, dir: a.dx != null ? { x: a.dx, y: 0.12, z: a.dz } : undefined, maxPieces: k === "metal" ? 8 : 22, owner: piece.id }); if (D.dust && k !== "metal") D.dust(piece.pos.x, piece.pos.y + h * 0.4, piece.pos.z, { power: 1, color: k === "brick" ? 0xb88467 : k === "wood" ? 0xbfa17a : 0xb3ada2 }); } catch (e) {}
    if (CBZ.sfx) try { CBZ.sfx(k === "metal" ? "hit" : "rumble", { volume: 0.6, pitch: k === "wood" ? 1.3 : 0.8, x: piece.pos.x, z: piece.pos.z }); } catch (e) {}
  }
  /* A HOLE: the section is drawn again with it cut out, ragged, and the box in
     the world is three boxes round it. q = [along, middle, radius]. */
  function open(piece, q, quiet) {
    const d = piece.defRef, h = d.y1, r = Math.min(q[2], 1.05), u = clamp(q[0], -L / 2 + 0.2 + r, L / 2 - 0.2 - r), y = clamp(q[1], Math.min(r * 0.75, h / 2), h - 0.35 - r * 0.6), ground = y - r < 0.55, t = thickOf(MATS[d.wall.mat], h), D = MATS[d.wall.mat];
    const s = new THREE.Shape(), edge = (P, a) => { const k = r * (0.86 + 0.26 * det(Math.round(a * 9) + 40, 7)); P.push([u + Math.cos(a) * k, y + Math.sin(a) * k]); };
    s.moveTo(-L / 2, -DEEP); const ring = []; if (ground) { for (let i = 0; i <= 14; i++) edge(ring, Math.PI * 1.12 - i / 14 * Math.PI * 1.24); s.lineTo(ring[0][0] - 0.05, -DEEP); for (const p of ring) s.lineTo(p[0], Math.min(p[1], h - 0.14)); s.lineTo(ring[14][0] + 0.05, -DEEP); }
    s.lineTo(L / 2, -DEEP); s.lineTo(L / 2, h - 0.09); s.lineTo(-L / 2, h - 0.09); s.lineTo(-L / 2, -DEEP);
    if (!ground) { for (let i = 0; i < 18; i++) edge(ring, -i / 18 * Math.PI * 2); const H = new THREE.Path(); ring.forEach((p, i) => H[i ? "lineTo" : "moveTo"](p[0], Math.min(p[1], h - 0.14))); H.closePath(); s.holes.push(H); }
    const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 1 }); g.translate(0, 0, -t / 2); const S = D.skin ? D.skin(d.wall.look) : "", uv = { brick: [1.6, 0.8], block: [1.6, 1.6], stone: [2.4, 1.2], gabion: [2, 1] }[d.wall.mat] || [3, 3]; worldUV(g, uv[0], uv[1], 1.5);
    stepOut(piece); hurt(piece, 0); const m = piece.meshRef; m.geometry = g; m.material = stuff(S || "plate"); g.computeBoundingSphere(); piece._holed = true; piece._stage = 0; piece.contents = { hole: [+u.toFixed(2), +y.toFixed(2), +r.toFixed(2)] };
    // the boxes: beside it, over it, and under it if it does not reach the ground
    const old = piece.colliders.slice(), add = [], c0 = old[0], X = piece.rot % 2 ? 0 : 1, sg = piece.rot === 0 || piece.rot === 1 ? 1 : -1, f = r * 0.9, T = Math.max(0.05, t / 2);
    const bx = (a, b, y0, y1) => { if (b - a < 0.08 || y1 - y0 < 0.05) return; const p = piece.pos, lo = Math.min(a * sg, b * sg), hi = Math.max(a * sg, b * sg), n = Object.assign({}, c0, X ? { minX: p.x + lo, maxX: p.x + hi, minZ: p.z - T, maxZ: p.z + T } : { minX: p.x - T, maxX: p.x + T, minZ: p.z + lo, maxZ: p.z + hi }, { y0: p.y + y0, y1: p.y + y1 }); delete n._ord; delete n._qSeen; if (y1 < h - 0.01) delete n.wire; add.push(n); };
    bx(-L / 2, u - f, 0, h); bx(u + f, L / 2, 0, h); bx(u - f, u + f, y + r * 0.8, h); if (!ground) bx(u - f, u + f, 0, y - r * 0.85);
    swap(old, add); piece.colliders.length = 0; piece.colliders.push(...add);
    if (quiet) return; const a = piece.rot % 2 ? { x: 0, z: 1 } : { x: 1, z: 0 }, cx = piece.pos.x + a.x * u * sg, cz = piece.pos.z + a.z * u * sg;
    if (CBZ.debris) try { CBZ.debris.shatter({ box: { minX: cx - (X ? r * 0.8 : T), maxX: cx + (X ? r * 0.8 : T), minY: piece.pos.y + Math.max(0.05, y - r), maxY: piece.pos.y + y + r * 0.8, minZ: cz - (X ? T : r * 0.8), maxZ: cz + (X ? T : r * 0.8) }, material: stuff(S || "plate") }, { kind: D.kind, at: { x: cx, y: piece.pos.y + y, z: cz }, power: 1.2, speed: 6, maxPieces: 12, owner: piece.id }); } catch (e) {}
  }
  function swap(del, add) {
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(del); else for (const c of del) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }
    if (CBZ.colliderAddMany) CBZ.colliderAddMany(add); else CBZ.colliders.push(...add); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }
  /* A CHARGE OF W kg beside it. The charge law says how far it opens a wall of
     this stuff; what it did not open it has weakened, and the next one adds to it. */
  function blast(piece, x, y, z, W, o) {
    const d = piece.defRef, law = CBZ.blastLaw; if (!d || !d.wall || !law || !(W > 0)) return false;
    const D = MATS[d.wall.mat], h = d.y1, t = thickOf(D, h), a = piece.rot % 2 ? 1 : 0, sg = piece.rot === 0 || piece.rot === 1 ? 1 : -1, dx = x - piece.pos.x, dz = z - piece.pos.z, along = (a ? dz : dx) * sg, off = Math.abs(a ? dx : dz), ly = y - piece.pos.y;
    const far = Math.hypot(Math.max(0, off - t / 2), Math.max(0, Math.abs(along) - L / 2), Math.max(0, ly - h, -ly)), eq = typeof D.eq === "function" ? D.eq(t) : D.eq;
    const H = law.hole(W, { thick: eq, k: D.k, standoff: far < 0.35 ? 0 : far, shaped: !!(o && o.shaped), jetPen: o && o.jetPen, banked: piece._bank || 0 }), light = !HARD[D.kind] && d.wall.mat !== "steel";
    piece._bank = (piece._bank || 0) + H.Weff;
    const at = { x: x, y: y, z: z, dx: (piece.pos.x - x) || 0.01, dz: (piece.pos.z - z) || 0.01, v: 8 };
    // boards, sheets and railings go as a sail goes; masonry gives where it is opened
    if (light && far < 2.6 * Math.cbrt(W) * (d.wall.mat === "logs" || d.wall.mat === "railing" ? 0.6 : 1)) return kill(piece, at);
    if (H.breach) { if (piece._holed || H.r > 0.88 || h < 1.8 || D.open || !D.skin) return kill(piece, at); CBZ.walls.open(piece, [along, ly, H.r]); piece.hp = Math.min(piece.hp, piece.maxHp * 0.45); return true; }
    const f = clamp(H.Rb / eq, 0, 1), dmg = piece.maxHp * 0.5 * f * f; if (dmg > 1) CBZ.structDamage.hit(piece.id, dmg / Math.max(0.01, CBZ.structDamage.share ? CBZ.structDamage.share(piece, "explosive") : 1), "explosive", at);
    return true;
  }
  function kill(piece, at) { CBZ.structDamage.hit(piece.id, 1e7, "explosive", at); return true; }

  /* ================= THE WIRE ==============================================
     Whoever goes over it pays: barbs tear hands and shins, a razor coil cuts to
     the bone, live wires throw you off. `move` is the climb (systems/physics.js):
     it takes longer with wire in your sleeves. false: you do not get over. */
  const BITE = { barb: [9, 5], razor: [26, 10] };
  function snag(actor, rig, move) {
    const c = move && move.collider, k = c && c.wire; if (!k || actor !== CBZ.player) return true;
    const p = CBZ.player.pos, hurtMe = CBZ.cityHurtPlayer || CBZ.hurtPlayer;
    if (k === "live") {
      if (hurtMe) hurtMe(34, p.x + move.dirX, p.z + move.dirZ, "an electric fence", false, null, false, { zone: "arm", quiet: true });
      CBZ.player.vx = -move.dirX * 5; CBZ.player.vz = -move.dirZ * 5; CBZ.player.vy = 2.4; if (CBZ.shake) CBZ.shake(0.8); if (CBZ.sfx) CBZ.sfx("zap"); return false;
    }
    const b = BITE[k] || BITE.barb; move.duration *= k === "razor" ? 1.9 : 1.5;
    if (hurtMe) hurtMe(b[0] + Math.random() * b[1], p.x + move.dirX, p.z + move.dirZ, k === "razor" ? "razor wire" : "barbed wire", false, null, false, { zone: "arm", quiet: true });
    if (CBZ.gore && CBZ.gore.spray) try { CBZ.gore.spray({ x: move.ledgeX, y: move.top + 0.1, z: move.ledgeZ }, k === "razor" ? 0.8 : 0.35, { x: move.dirX, y: -0.4, z: move.dirZ }); } catch (e) {}
    return true;
  }

  /* ================= GATES TO GO WITH THEM =================================
     "gate.<leaf>.<look>.<decimetres>[.razor]"                                    */
  const wide = (list, k) => list.map((g) => { g.scale(k, 1, 1); return g; });
  function leafWood(P, h) { P.push(...wide(pales(38, 0.149 * 0.53, 0.024, 0.14, h - 0.06, -0.03, 0, 0.01), 5.6 / 3), worldUV(box(5.7, 0.14, 0.06, 0, 0.3, 0.02), 2.4, 0.6), worldUV(box(5.7, 0.14, 0.06, 0, h - 0.3, 0.02), 2.4, 0.6), worldUV(bar(0.1, [-2.7, 0.34, 0.02], [2.7, h - 0.34, 0.02]), 2.4, 0.6)); }
  function leafPale(P, h) { P.push(...wide(pales(42, 0.085 * 0.53, 0.022, 0.14, h, -0.03, 0.06), 5.6 / 3), worldUV(box(5.7, 0.1, 0.05, 0, 0.3, 0.01), 2.4, 0.6), worldUV(box(5.7, 0.1, 0.05, 0, h - 0.28, 0.01), 2.4, 0.6)); }
  function leafSlat(P, h) { const n = Math.round((h - 0.1) / 0.125); for (let i = 0; i < n; i++) P.push(worldUV(box(5.7, (h - 0.1) / n - 0.014, 0.026, 0, 0.1 + (i + 0.5) * (h - 0.1) / n, -0.02), 2.4, 0.6, det(i, 3) * 3, det(i, 5))); for (const x of [-2.8, -1.4, 0, 1.4, 2.8]) P.push(worldUV(box(0.07, h - 0.1, 0.05, x, h / 2 + 0.05, 0.01), 0.6, 2.4)); }
  function leafMesh(P, h) { P.push(box(5.72, 0.06, 0.06, 0, 0.16, 0), box(5.72, 0.06, 0.06, 0, h - 0.06, 0)); for (const x of [-2.83, -1.4, 0, 1.4, 2.83]) P.push(box(0.055, h - 0.1, 0.055, x, h / 2, 0)); }
  const timber = { looks: { cedar: "cedar", white: "whitewood", dark: "ebony", grey: "weathered" }, tier: "wood", give: { mat: "timber", t: 0.08 }, post: 0.18, h: [10, 12, 15, 20, 25, 30, 40] };
  const GATES = {
    pale: Object.assign({}, timber, { cost: 900, hp: 110, name: "picket gate", leaf: leafPale, open: true, post: 0.12 }), slat: Object.assign({}, timber, { cost: 1900, hp: 200, name: "slatted gate", leaf: leafSlat, post: 0.12 }), wood: Object.assign({}, timber, { cost: 1500, hp: 220, name: "timber gate", leaf: leafWood }),
    mesh: { looks: { zinc: "galv" }, h: [15, 20, 25, 30, 40], cost: 1300, hp: 200, tier: "fence", give: { mat: "mesh", t: 0 }, name: "chain-link gate", leaf: leafMesh, post: 0.1, open: true, skin: (h) => [() => worldUV(merge([xf(new THREE.PlaneGeometry(5.66, h - 0.2), 0, h / 2 + 0.05, 0)]), 0.42, 0.42), "chain"] },
    iron: { looks: { black: "iron", bronze: "bronze", white: "whitewood" }, h: [10, 15, 20, 25, 30, 40], cost: 3400, hp: 420, tier: "steel", give: { mat: "railing", kJ: 34, kN: 130, kg: 30, t: 0 }, name: "iron gate", leaf: M.ironLeaf, open: true, post: 0.24 },
    steel: { looks: { black: "steel", corten: "corten", olive: "olive", plate: "plate" }, h: [15, 20, 25, 30, 40, 50, 60], cost: 5200, hp: 640, tier: "steel", give: { mat: "steel", t: 0.05 }, name: "steel gate", leaf: M.steelLeaf, post: 0.3 },
  }, GOES = { picket: "pale", boards: "wood", slats: "slat", logs: "wood", chain: "mesh", sheet: "steel", railing: "iron", brick: "iron", stone: "iron", render: "iron", block: "steel", concrete: "steel", steel: "steel", gabion: "steel" };
  function gateName(style, look, h, razor) { const g = GATES[style]; let b = g.h[0]; for (const q of g.h) if (Math.abs(q - h) < Math.abs(b - h)) b = q; return "gate." + style + "." + (g.looks[look] ? look : Object.keys(g.looks)[0]) + "." + b + (razor ? ".razor" : ""); }
  function makeGate(kind) {
    const a = kind.split("."), g = GATES[a[1]], h = +a[3] / 10; if (!g || !g.looks[a[2]] || !(h > 0)) return null; const razor = a[4] === "razor", n = g.name.charAt(0).toUpperCase() + g.name.slice(1), paint = g.looks[a[2]];
    M.gateKind(kind, { label: n + ", " + h + " m" + (razor ? ", razor wire" : ""), h: h, price: round(g.cost * Math.pow(h / 2, 1.3) + (razor ? 800 : 0)), hp: g.hp, tier: g.tier, give: Object.assign({ h: h }, g.give), mat: paint, leaf: g.leaf, post: [g.post, paint], open: g.open, skin: g.skin && g.skin(h), top: razor ? "razor" : "" });
    return CATALOG[kind];
  }
  const makeWall = make; B.maker = (k) => (typeof k !== "string" ? null : k.slice(0, 2) === "w." ? makeWall(k) : k.slice(0, 5) === "gate." ? makeGate(k) : null);
  const gateFor = (p) => ((p = clean(p)), gateName(GOES[p.mat], p.look, p.h, p.top === "razor" && MATS[p.mat].kind !== "wood"));

  /* ================= WHAT A SENTENCE ASKS FOR ============================== */
  const SAY = [["picket", /\bpicket\b/], ["logs", /\b(?:palisade|stockade|logs?)\b/], ["slats", /\bslat(?:s|ted)?\b/], ["boards", /\b(?:wood(?:en)?|timber|boards?|plank(?:s|ed)?|cedar|privacy)\b/], ["chain", /\b(?:chain[- ]?link|chain|mesh|wire fence)\b/], ["railing", /\b(?:railings?|wrought|iron|bars?)\b/], ["sheet", /\b(?:sheet(?:s| metal)?|corrugated|tin|zinc|metal)\b/], ["gabion", /\b(?:gabions?|hesco|rock[- ]filled)\b/], ["block", /\b(?:blocks?|cinder ?blocks?|breeze ?blocks?)\b/], ["render", /\b(?:stucco|plaster(?:ed)?|adobe|render(?:ed)?)\b/], ["brick", /\bbricks?\b/], ["concrete", /\b(?:concrete|cement|cast)\b/], ["steel", /\b(?:steel|plates?|armou?red)\b/], ["stone", /\b(?:stones?|rocks?|granite|slate|limestone|sandstone)\b/]];
  const LOOK = { red: /\bred\b/, brown: /\bbrown\b/, buff: /\b(?:buff|yellow|tan)\b/, grey: /\bgr[ea]y\b|weathered|\bold\b/, white: /\bwhite\b|painted/, dark: /\b(?:dark|black)\b/, black: /\bblack\b/, bronze: /\bbronze\b/, cedar: /\bcedar\b/, rust: /\brust/, green: /\bgreen\b/, blue: /\bblue\b/, sand: /\bsand/, slate: /\bslate\b/, lime: /\blime/, gran: /\bgranite\b/, field: /\bfield/, clay: /\b(?:terracotta|clay)\b/, corten: /\b(?:corten|rust)/, olive: /\b(?:olive|army|military)\b/ };
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
  function read(s) {
    s = " " + String(s || "").toLowerCase() + " "; if (!/\b(?:walls?|fenc(?:e|es|ed|ing)|palisade|stockade|railings?|barriers?|gabions?)\b/.test(s)) return null;
    const p = { mat: "", look: "", h: 0, top: "none" }; for (const q of SAY) if (q[1].test(s)) { p.mat = q[0]; break; }
    if (/\brazor|\bconcertina/.test(s)) p.top = "razor"; else if (/\bbarbe?d|\bbarb(?:ed)?[- ]?wire|\bwire on (?:the )?top/.test(s)) p.top = "barb"; else if (/\belectri|\blive wires?/.test(s)) p.top = "live";
    if (p.top !== "none" && p.mat === "chain" && !/chain|mesh/.test(s)) p.mat = "";
    const m = s.match(/(\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)(?: and a (half))?[ -]?(m\b|met(?:er|re)s?|ft\b|foot|feet|')/);
    if (m) { let v = NUM[m[1]] || parseFloat(m[1].replace(",", ".")); if (m[2]) v += 0.5; if (/^f|'/.test(m[3])) v *= 0.3048; p.h = Math.round(v * 10); }
    else if (/\b(?:tallest|highest|as (?:tall|high) as)\b/.test(s)) p.h = 60; else if (/\b(?:tall|high|big|huge)\b/.test(s)) p.h = 30; else if (/\b(?:low|small|short|little)\b/.test(s)) p.h = 10;
    p.said = { mat: !!p.mat, h: !!p.h }; if (!p.mat) p.mat = /fenc/.test(s) ? "boards" : "brick"; if (!p.h) p.h = 20;
    for (const l in MATS[p.mat].looks) if (LOOK[l] && LOOK[l].test(s)) { p.look = l; break; }
    return Object.assign(clean(p), { said: p.said });
  }

  const pick = { mat: "brick", look: "red", h: 20, top: "none" };
  CBZ.walls = {
    MATS: MATS, ORDER: ORDER, TOPS: TOPS, TOPN: TOPN, pick: pick, clean: clean, kind: (p) => nameOf(p), of: pickOf, is: (k) => !!pickOf(k), name: words, price: priceOf, gate: (p) => gateFor(p), gateName: gateName,
    read: read, blast: blast, snag: snag, open: open, stuff: stuff, paint: paint, stats: () => ({ pools: pools.size, drawn: [...pools.values()].reduce((a, p) => a + p.n, 0), ends: ends.size }),
  };
  K.categories.unshift({ name: "Fences", walls: ORDER.Fences, kinds: [] }, { name: "Walls", walls: ORDER.Walls, kinds: [] });
})();
