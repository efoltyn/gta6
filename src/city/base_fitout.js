/* ============================================================
   city/base_fitout.js — WHAT IS INSIDE FORT BRANDT'S BUILDINGS.

   world/basekit.js plans the base and island_military.js raises its
   buildings as the city's own brick shells (real doors, floors, a stair
   core). Every one of them was an empty box: the headquarters was three
   36 x 22 m halls with nothing in them, the barracks had no bed, the mess
   did not exist, the control tower's cab was bare glass and the hangars
   held an aircraft and one brown block for a bench. This file fits them:

     headquarters  ground: entrance with the duty desk, the commander's
                   office, the armoury behind a wall with an issue hatch
                   and counter, the orderly room, toilets.
                   first: operations (map table, wall maps, desks) and the
                   radio room. second: offices and a briefing room.
     barracks      two dormitory bays a floor (bunks, wall lockers, foot
                   lockers) either side of a hall, the washroom behind it
                   (basins, toilet cubicles, showers).
     mess hall     the dining hall (tables and benches), the serving line,
                   and the kitchen behind its wall (ranges, kettles, prep
                   tables, sinks, cold room).
     air ops       the briefing room and flight planning desks.
     guardhouse    the gate desk under the window, CCTV, key press, rack.
     control tower the cab's console ring, screens and chairs.
     hangars       benches with vices, tool chests, an engine on its stand,
                   a maintenance platform, parts racks, drums, extinguishers.

   EVERY PROP IS AUTHORED IN ITS OWN FRAME AT REAL SIZE and dropped into
   per-material buckets (city/airport_fitout.js's Pen), so a building's whole
   fit-out is a dozen merged meshes; the bunks and lockers are instanced.
   Colliders go on desks, counters, racks, bunks and kitchen units.

   Frame used for a shell: Z = metres in from the inner face of the door
   wall, X = metres to your LEFT as you walk in (the Pen's +x after the turn
   that points +z into the building). The stair core's plan (cityStairPlan)
   is in the same depth/lateral frame with lateral = -X.

   Loaded after airport_fitout.js (it hangs on CBZ.airfieldParts.fit).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  function KIT() { return CBZ.airfieldParts || null; }

  /* ---- materials, made once ---- */
  let MATS = null, LAMP = null, SCREEN = null;
  function mats() {
    const P = KIT();
    if (MATS) return MATS;
    LAMP = P.lamp(0xfff4dc, 0.35, 1.2, null);
    SCREEN = P.lamp(0x86c2e2, 0.55, 1.0, null);
    MATS = {
      wall: P.plasterMat(0xb8b3a4), tile: P.plasterMat(0xd2d5d2), steel: P.steelMat(0x6f756c), chrome: P.steelMat(0xc4c8cc),
      olive: cmat(0x4c5638), oliveD: cmat(0x363d29), grey: cmat(0x7a7f78), greyL: cmat(0x9da19b), dark: cmat(0x25282c),
      frame: cmat(0x2f3338), wood: P.woodMat(0x7a5c3e), woodD: P.woodMat(0x4e3a28), lam: cmat(0x8e8a7c),
      blanket: cmat(0x4a5636), sheet: cmat(0xd9d5c9), pad: cmat(0x2b2f2a), rubber: cmat(0x17191c),
      porcelain: cmat(0xe6e6e1), red: cmat(0xa3261e), yellow: cmat(0xc79a1c), green: cmat(0x2e5a3a),
      door: cmat(0x55604a), glass: P.glassMat(0.34), floor: cmat(0x6b6e66), mat: cmat(0x3b3f3a),
      brass: cmat(0x9c7a35), paper: cmat(0xe9e5d8), blue: cmat(0x2c4a6b), kit: P.steelMat(0xa9aeb2),
      white: cmat(0xd8d8d2), conc: P.concreteMat(),
      lit: LAMP, screen: SCREEN, pic: CBZ.screens ? CBZ.screens.mat() : SCREEN,
    };
    return MATS;
  }
  let MAPTEX = null, RADIOTEX = null;
  function mapMat() {
    const P = KIT();
    if (!MAPTEX) {
      // a staff map: land and water, contours, a grid, unit symbols and a front line
      const t = P.canvasTex(512, 320, function (c, W, H) {
        c.fillStyle = "#c9c19c"; c.fillRect(0, 0, W, H);
        c.fillStyle = "#9fbfcf"; c.beginPath(); c.moveTo(0, H * 0.7); c.bezierCurveTo(W * 0.3, H * 0.55, W * 0.45, H * 0.95, W * 0.7, H * 0.8); c.lineTo(W, H * 0.9); c.lineTo(W, H); c.lineTo(0, H); c.fill();
        c.strokeStyle = "rgba(120,92,52,0.55)"; c.lineWidth = 1.2;
        for (let k = 0; k < 9; k++) { c.beginPath(); c.ellipse(W * 0.62, H * 0.34, 30 + k * 16, 18 + k * 10, 0.4, 0, 6.3); c.stroke(); }
        c.strokeStyle = "rgba(40,40,40,0.35)"; c.lineWidth = 1;
        for (let x = 0; x < W; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
        for (let y = 0; y < H; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
        c.strokeStyle = "#7b3a2a"; c.lineWidth = 3; c.beginPath(); c.moveTo(20, 60); c.lineTo(200, 150); c.lineTo(330, 120); c.lineTo(500, 210); c.stroke();
        c.strokeStyle = "#b8221a"; c.lineWidth = 4; c.setLineDash([10, 6]); c.beginPath(); c.moveTo(120, 0); c.bezierCurveTo(160, 120, 260, 160, 300, 320); c.stroke(); c.setLineDash([]);
        for (let i = 0; i < 9; i++) {
          const x = 40 + ((i * 97) % 420), y = 30 + ((i * 61) % 240);
          c.fillStyle = i % 3 ? "#1f4f8f" : "#b8221a"; c.fillRect(x, y, 22, 14);
          c.strokeStyle = "#f4f0e0"; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 22, y + 14); c.moveTo(x + 22, y); c.lineTo(x, y + 14); c.stroke();
        }
      }, true);
      MAPTEX = new THREE.MeshLambertMaterial({ map: t });
    }
    return MAPTEX;
  }
  function radioMat() {
    const P = KIT();
    if (!RADIOTEX) {
      // the front of a radio rack: units with dials, meters, LEDs and handles
      const t = P.canvasTex(128, 256, function (c, W, H) {
        c.fillStyle = "#1b1e1d"; c.fillRect(0, 0, W, H);
        let y = 4;
        let k = 0;
        while (y < H - 10) {
          const h = [22, 34, 16, 44][k % 4];
          c.fillStyle = k % 2 ? "#3a4136" : "#2c3230"; c.fillRect(6, y, W - 12, h - 3);
          c.fillStyle = "#9aa39a"; c.fillRect(8, y + 2, 4, h - 7); c.fillRect(W - 12, y + 2, 4, h - 7);
          if (h > 20) {
            c.fillStyle = "#0d1a12"; c.fillRect(18, y + 5, 40, h - 13);
            c.fillStyle = "#5fe08a"; c.fillRect(20, y + 7, 18 + (k * 7) % 18, 5);
            c.fillStyle = "#cfd3cf"; c.beginPath(); c.arc(80, y + h / 2, Math.min(9, h / 3), 0, 6.3); c.fill();
            c.beginPath(); c.arc(102, y + h / 2, Math.min(6, h / 4), 0, 6.3); c.fill();
          }
          c.fillStyle = k % 3 ? "#e04a2a" : "#e0c02a"; c.fillRect(64, y + 4, 4, 4);
          y += h; k++;
        }
      }, true);
      RADIOTEX = new THREE.MeshLambertMaterial({ map: t, emissive: 0x222222, emissiveMap: t });
    }
    return RADIOTEX;
  }

  /* ---- one fit-out: buckets, a pen, colliders, then one mesh per material ---- */
  function Job(group, toWorld, cols) {
    const P = KIT(), F = P.fit;
    const B = {};
    const pen = F.Pen(B);
    const signs = F.Signs();
    const inst = [];                       // [geoBuckets, list]
    const own = {};                        // a caller's own material for a bucket key
    const made = [];                       // its colliders: the walls among them stop a look as well
    const ctx = {
      // pen-root (the group's own frame) -> a world collider
      solid: function (cx, cz, w, d, y0, y1) {
        const w0 = toWorld(cx, cz);
        const c = { minX: w0.x - w / 2, maxX: w0.x + w / 2, minZ: w0.z - d / 2, maxZ: w0.z + d / 2, y0: w0.y + y0, y1: w0.y + y1, noStep: true };
        if (CBZ.colliders) CBZ.colliders.push(c);
        if (cols) cols.push(c);
        made.push(c);
        return c;
      },
    };
    return {
      B: B, pen: pen, signs: signs, ctx: ctx, P: P, F: F, group: group, toWorld: toWorld, cols: cols,
      mat: function (key, m) { own[key] = m; },
      // a repeated prop: draw it once with fn(pen) in its own frame, then
      // stand it at every [x, z, y, yaw] of `list` (the group's frame)
      instance: function (fn, list) {
        if (!list.length) return;
        const b = {}; const p2 = F.Pen(b); fn(p2);
        inst.push([b, list]);
      },
      flush: function (name) {
        const M = mats();
        const G = new THREE.Group(); G.name = name || "base-fitout"; P.apart(Object.values(B), true);
        for (const k of Object.keys(B)) {
          if (!B[k].length || k === "sign" || k === "map" || k === "radio") continue;
          P.addMerged(G, B[k], own[k] || M[k] || cmat(0x808080), { cast: false, receive: k !== "glass" });
        }
        if (B.map && B.map.length) P.addMerged(G, B.map, mapMat(), {});
        if (B.radio && B.radio.length) P.addMerged(G, B.radio, radioMat(), {});
        if (B.sign && B.sign.length) {
          const tex = signs.texture();
          tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
          const m = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5 });
          P.addMerged(G, B.sign, m, {});
        }
        for (const it of inst) {
          for (const k of Object.keys(it[0])) {
            const g = P.mergeGeos(it[0][k]);
            if (!g) continue;
            const im = P.instanceAt(g, M[k] || cmat(0x808080), it[1].map(function (q) { return [q[0], q[1], 0, q[2] || 0, q[3] || 0]; }), null);
            im.name = (name || "base-fitout") + "-" + k;
            G.add(im);
          }
        }
        group.add(G);
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        if (CBZ.losWalls && made.length) CBZ.losWalls(group, made);
        return G;
      },
    };
  }

  /* ================================================================
     PROPS (own frame: origin on the floor, +z the front)
  ================================================================ */
  // a steel-framed bunk bed, 0.95 x 2.0, ladder at the foot on +x
  function bunk(p) {
    const L = 2.0, W = 0.92;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.05, 1.72, 0.05, sx * (W / 2), 0.86, sz * (L / 2));
    for (const y of [0.34, 1.36]) {
      for (const sx of [-1, 1]) p.box("steel", 0.04, 0.06, L, sx * (W / 2), y, 0);
      for (const sz of [-1, 1]) p.box("steel", W, 0.04, 0.04, 0, y, sz * (L / 2));
      p.box("steel", W - 0.04, 0.02, L - 0.04, 0, y + 0.02, 0);
      p.box("blanket", W - 0.08, 0.14, L - 0.1, 0, y + 0.1, 0.02);
      p.box("sheet", W - 0.1, 0.03, 0.34, 0, y + 0.18, -L / 2 + 0.42);                 // turned-down sheet
      p.box("sheet", 0.52, 0.1, 0.3, 0, y + 0.22, -L / 2 + 0.22);                     // pillow
    }
    for (const sz of [-1, 1]) for (const y of [0.62, 1.62]) p.box("steel", W, 0.03, 0.03, 0, y, sz * (L / 2));
    // the ladder up the foot end
    for (const x of [W / 2 - 0.05, W / 2 - 0.42]) p.box("steel", 0.03, 1.4, 0.03, x, 0.7, L / 2 + 0.06);
    for (const y of [0.55, 0.85, 1.15]) p.box("steel", 0.4, 0.025, 0.025, W / 2 - 0.235, y, L / 2 + 0.06);
  }
  // a double wall locker, 0.9 x 1.85 x 0.5, doors on +z
  function locker(p) {
    p.box("olive", 0.9, 1.85, 0.5, 0, 0.925 + 0.08, 0);
    p.box("oliveD", 0.86, 0.08, 0.46, 0, 0.04, 0);                                         // plinth
    p.box("dark", 0.012, 1.78, 0.01, 0, 1.0, 0.255);                                       // door split
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) p.box("dark", 0.26, 0.012, 0.01, sx * 0.22, 1.72 - i * 0.04, 0.256);   // vents
      for (let i = 0; i < 4; i++) p.box("dark", 0.26, 0.012, 0.01, sx * 0.22, 0.32 - i * 0.04, 0.256);
      p.box("chrome", 0.03, 0.14, 0.03, sx * 0.05, 1.05, 0.27);                            // handle
      p.box("paper", 0.12, 0.06, 0.005, sx * 0.22, 1.5, 0.257);                            // name card
    }
  }
  // a foot locker, 0.8 x 0.4 x 0.42
  function footlocker(p) {
    p.box("oliveD", 0.8, 0.34, 0.42, 0, 0.17, 0);
    p.box("olive", 0.82, 0.07, 0.44, 0, 0.37, 0);
    p.box("brass", 0.08, 0.06, 0.02, 0, 0.32, 0.215);
    for (const sx of [-1, 1]) p.box("dark", 0.03, 0.04, 0.16, sx * 0.415, 0.22, 0);
  }
  // an office desk 1.6 x 0.8 with a pedestal, its chair and a monitor (user at -z)
  function desk(p, o) {
    o = o || {};
    const W = o.w || 1.6, D = o.d || 0.8, top = o.wood ? "wood" : "lam";
    p.box(top, W, 0.03, D, 0, 0.745, 0);
    p.box("grey", 0.42, 0.7, D - 0.06, W / 2 - 0.23, 0.36, 0);                             // pedestal
    for (let i = 0; i < 3; i++) { p.box("dark", 0.36, 0.008, 0.01, W / 2 - 0.23, 0.22 + i * 0.22, D / 2 - 0.025); p.box("chrome", 0.1, 0.02, 0.02, W / 2 - 0.23, 0.3 + i * 0.22, D / 2 - 0.02); }
    p.box("grey", 0.03, 0.72, D - 0.06, -W / 2 + 0.03, 0.36, 0);                           // end panel
    p.box("grey", W - 0.5, 0.4, 0.02, -0.2, 0.52, D / 2 - 0.05);                            // modesty panel
    if (o.monitor !== false) { p.push(o.mx || 0, 0.76, 0.12, Math.PI); monitorFace(p, 0.55); p.pop(); p.box("dark", 0.44, 0.02, 0.15, o.mx || 0, 0.77, -0.15); }
    if (o.papers !== false) { p.box("paper", 0.21, 0.012, 0.3, -W / 2 + 0.3, 0.765, -0.05, 0.2); p.box("dark", 0.17, 0.05, 0.12, W / 2 - 0.25, 0.79, 0.2); }
    if (o.chair !== false) { p.push(o.mx || 0, 0, -D / 2 - 0.4, 0); chair(p); p.pop(); }
  }
  function monitorFace(p, w, pic) {
    p.box("frame", 0.2, 0.012, 0.16, 0, 0.006, 0);
    p.box("frame", 0.03, 0.14, 0.02, 0, 0.08, -0.02);
    p.box("frame", w, w * 0.6, 0.03, 0, 0.14 + w * 0.3, 0);
    p.screen(pic || "doc", w - 0.04, w * 0.6 - 0.04, 0.006, 0, 0.14 + w * 0.3, 0.017);
  }
  // a five-star office chair facing +z
  function chair(p) {
    for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5; p.box("dark", 0.03, 0.03, 0.3, Math.sin(a) * 0.15, 0.06, Math.cos(a) * 0.15, a); }
    p.cyl("chrome", 0.025, 0.025, 0.36, 0, 0.26, 0, 6);
    p.box("pad", 0.48, 0.08, 0.46, 0, 0.46, 0);
    p.box("pad", 0.46, 0.5, 0.07, 0, 0.8, -0.24);
    p.box("dark", 0.04, 0.24, 0.04, 0, 0.56, -0.24);
  }
  // a four-legged steel chair facing +z
  function plainChair(p) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.025, 0.45, 0.025, sx * 0.19, 0.225, sz * 0.19);
    p.box("pad", 0.44, 0.05, 0.42, 0, 0.47, 0);
    for (const sx of [-1, 1]) p.box("steel", 0.025, 0.42, 0.025, sx * 0.19, 0.68, -0.2);
    p.box("pad", 0.42, 0.24, 0.03, 0, 0.78, -0.21);
  }
  // a four-drawer filing cabinet, 0.47 x 1.32 x 0.62, drawers on +z
  function filing(p) {
    p.box("grey", 0.47, 1.32, 0.62, 0, 0.66, 0);
    for (let i = 0; i < 4; i++) {
      p.box("greyL", 0.43, 0.29, 0.01, 0, 0.18 + i * 0.32, 0.315);
      p.box("chrome", 0.14, 0.025, 0.03, 0, 0.27 + i * 0.32, 0.33);
      p.box("paper", 0.07, 0.03, 0.005, 0, 0.23 + i * 0.32, 0.322);
    }
  }
  // a rifle lying along x (receiver, barrel, stock, magazine, sling)
  function rifle(p, x, y, z, ry, rz) {
    p.push(x, y, z, ry || 0, 0, rz || 0);
    p.box("dark", 0.32, 0.07, 0.04, 0, 0, 0);
    p.box("dark", 0.42, 0.022, 0.022, 0.37, 0.01, 0);
    p.box("dark", 0.26, 0.06, 0.035, -0.28, -0.01, 0);
    p.box("dark", 0.05, 0.13, 0.03, 0.06, -0.09, 0, 0, 0, -0.2);
    p.box("dark", 0.04, 0.08, 0.03, -0.08, -0.07, 0);
    p.box("olive", 0.6, 0.012, 0.01, 0, -0.05, 0.025);
    p.pop();
  }
  // an upright rifle rack, 1.6 wide: a base trough, a top bar with slots, ten rifles standing
  function rifleRack(p, n) {
    n = n || 10;
    const W = 1.6;
    p.box("woodD", W, 0.12, 0.34, 0, 0.06, 0);
    p.box("woodD", W, 0.06, 0.12, 0, 1.0, -0.1);
    for (const sx of [-1, 1]) p.box("woodD", 0.05, 1.08, 0.34, sx * (W / 2), 0.54, 0);
    p.box("steel", W, 0.02, 0.02, 0, 0.95, 0.04);                                          // the locking bar
    for (let i = 0; i < n; i++) rifle(p, -W / 2 + 0.1 + i * (W - 0.2) / (n - 1), 0.62, 0.0, 0, Math.PI / 2 + 0.06);
  }
  // steel shelving 1.8 x 2.0 x 0.5 with ammunition boxes
  function ammoShelf(p, seed) {
    const W = 1.8;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.04, 2.0, 0.04, sx * (W / 2 - 0.02), 1.0, sz * 0.23);
    for (const y of [0.12, 0.72, 1.32, 1.92]) p.box("steel", W, 0.025, 0.5, 0, y, 0);
    let s = seed || 3;
    for (const y of [0.135, 0.735, 1.335]) for (let i = 0; i < 4; i++) {
      s = (s * 16807) % 2147483647;
      if (s % 5 === 0) continue;
      const x = -W / 2 + 0.25 + i * 0.43;
      p.box("olive", 0.3, 0.19, 0.16, x, y + 0.1, 0.1);
      p.box("olive", 0.3, 0.19, 0.16, x, y + 0.1, -0.1);
      p.box("dark", 0.08, 0.02, 0.02, x, y + 0.205, 0.1);
      p.box("yellow", 0.1, 0.03, 0.002, x, y + 0.12, 0.181);
    }
  }
  // a fire extinguisher on a wall bracket (back to -z)
  function extinguisher(p) {
    p.box("steel", 0.14, 0.04, 0.04, 0, 1.05, -0.02);
    p.cyl("red", 0.08, 0.08, 0.52, 0, 0.78, 0.07, 10);
    p.cyl("red", 0.05, 0.08, 0.06, 0, 1.07, 0.07, 10);
    p.box("dark", 0.03, 0.08, 0.06, 0, 1.13, 0.08);
    p.box("rubber", 0.02, 0.34, 0.02, 0.07, 0.9, 0.13);
  }
  // a notice board on a wall (back to -z)
  function noticeBoard(p, w) {
    p.box("woodD", w, 0.9, 0.03, 0, 1.55, 0.015);
    p.box("green", w - 0.08, 0.82, 0.01, 0, 1.55, 0.032);
    for (let i = 0; i < 6; i++) p.box("paper", 0.21, 0.28, 0.004, -w / 2 + 0.25 + (i % 3) * (w - 0.4) / 2, 1.33 + ((i / 3) | 0) * 0.42, 0.04, 0, 0, (i % 2 ? 0.05 : -0.04));
  }

  /* ================================================================
     THE SHELL FRAME
  ================================================================ */
  function frameOf(sh) {
    const ld = sh.localDoor || { x: 0, z: -sh.d / 2, nx: 0, nz: 1 };
    const nx = ld.nx, nz = ld.nz, wt = sh.wt != null ? sh.wt : 0.4;
    const along = Math.abs(nx) > 0.5;
    const base = along ? { x: nx > 0 ? -sh.w / 2 + wt : sh.w / 2 - wt, z: 0 } : { x: 0, z: nz > 0 ? -sh.d / 2 + wt : sh.d / 2 - wt };
    const D = along ? sh.w - 2 * wt : sh.d - 2 * wt, W = along ? sh.d - 2 * wt : sh.w - 2 * wt;
    const sp = sh.stairPlan;
    // the stair core and its landing in this frame: X = -lateral
    const stair = sp ? {
      x0: -Math.max(sp.L0, sp.L1) - 0.15, x1: -Math.min(sp.L0, sp.L1) + 0.15, z0: sp.D0 - 0.2, z1: sp.D1,
      mx: -sp.latMid, mz0: sp.D0 - 1.75, side: sp.L1 > 0 ? -1 : 1,
    } : null;
    const tops = sh.floorTops || [0.14];
    const FH = sh.FH || 3.2;
    return {
      base: base, yaw: Math.atan2(nx, nz), D: D, W: W, hw: W / 2, stair: stair, FH: FH,
      y: function (i) { return tops[i] != null ? tops[i] : i * FH; },
      h: function (i) { return (i + 1) * FH - 0.2 - (tops[i] != null ? tops[i] : i * FH) - 0.02; },
      clear: function (x0, x1, z0, z1, pad) {
        pad = pad == null ? 0.3 : pad;
        if (!stair) return true;
        if (x1 > stair.x0 - pad && x0 < stair.x1 + pad && z1 > stair.z0 - pad && z0 < stair.z1 + pad) return false;
        if (x1 > stair.mx - 1.3 && x0 < stair.mx + 1.3 && z1 > stair.mz0 && z0 < stair.z0) return false;
        return true;
      },
    };
  }
  function shellJob(sh, name) {
    const g = sh.group;
    const gy = (g && g.position) ? g.position.y : 0;
    const job = Job(g, function (x, z) { return { x: sh.ox + x, y: gy, z: sh.oz + z }; }, sh.colliders);
    job.fr = frameOf(sh);
    job.name = name;
    return job;
  }
  // into the shell's frame at storey i (pen push; pop when done)
  function enter(job, i) { const f = job.fr; job.pen.push(f.base.x, f.y(i), f.base.z, f.yaw); }

  // a partition across the room (along X) at depth z, from X a to b, with openings [{a,b}] in X
  function wallX(job, z, a, b, h, ops) {
    const pen = job.pen;
    pen.push(0, 0, z, 0);
    job.F.wall(pen, job.ctx, a, b, h, 0.12, (ops || []).map(function (o) { return { a: o.a, b: o.b, y0: o.y0 || 0, y1: o.y1 || 2.15, solid: o.solid }; }), "wall");
    pen.pop();
  }
  // a partition along the depth at X = x, from depth a to b, openings in depth
  function wallZ(job, x, a, b, h, ops) {
    const pen = job.pen;
    pen.push(x, 0, 0, -Math.PI / 2);
    job.F.wall(pen, job.ctx, a, b, h, 0.12, (ops || []).map(function (o) { return { a: o.a, b: o.b, y0: o.y0 || 0, y1: o.y1 || 2.15, solid: o.solid }; }), "wall");
    pen.pop();
  }
  // a door leaf standing open in an opening; along X (at depth z, centred x) or along Z
  function doorX(job, x, z, w, label, flip) { job.pen.push(0, 0, z, flip ? Math.PI : 0); job.F.staffDoor(job.pen, job.signs, flip ? -x : x, w, label, true); job.pen.pop(); }
  function doorZ(job, x, z, w, label, flip) { job.pen.push(x, 0, 0, flip ? Math.PI / 2 : -Math.PI / 2); job.F.staffDoor(job.pen, job.signs, flip ? -z : z, w, label, true); job.pen.pop(); }
  // a prop at (x, z) turned ry, drawn by fn(pen), with an optional collider box (w x d in the prop frame)
  function prop(job, x, z, ry, fn, cw, cd, ch) {
    const pen = job.pen;
    pen.push(x, 0, z, ry || 0);
    fn(pen);
    if (cw) pen.solid(job.ctx, 0, 0, cw, cd, 0, ch || 1.0);
    pen.pop();
  }

  /* ================================================================
     HEADQUARTERS (36 x 22, three storeys; the door in the middle of a long side)
  ================================================================ */
  function fitHQ(sh) {
    const job = shellJob(sh, "hq-fitout"), f = job.fr, pen = job.pen, hw = f.hw, D = f.D;
    const st = f.stair;
    const sSide = st ? (st.x0 + st.x1 > 0 ? 1 : -1) : -1;             // which side (X sign) the stair stands
    /* ---------- GROUND ---------- */
    enter(job, 0);
    const H0 = f.h(0);
    // the commander's office, front left: its door is on the line from the
    // entrance to where hitman_m_general.js stands the General (X 7, Z 6.1)
    wallZ(job, 4.6, 0, 10.4, H0, [{ a: 3.6, b: 5.6 }]);
    wallX(job, 10.4, 4.6, hw, H0, []);
    doorZ(job, 4.6, 4.6, 1.0, "COMMANDER", true);
    prop(job, 8.2, 7.5, Math.PI, function (p) { desk(p, { w: 1.9, d: 0.9, wood: true }); }, 1.9, 0.9, 0.78);
    for (const x of [11.2, 12.4]) prop(job, x, 5.0, -Math.PI / 2, plainChair);
    prop(job, 15.0, 5.6, -Math.PI / 2, function (p) { p.box("woodD", 2.2, 0.03, 1.0, 0, 0.73, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("woodD", 0.06, 0.72, 0.06, sx * 1.0, 0.36, sz * 0.42); }, 2.2, 1.0, 0.75);
    for (const z of [4.4, 6.8]) prop(job, 15.0 + 0.9, z, -Math.PI / 2, plainChair);
    for (const z of [4.4, 6.8]) prop(job, 15.0 - 0.9, z, Math.PI / 2, plainChair);
    prop(job, hw - 0.3, 2.4, -Math.PI / 2, function (p) { for (let i = 0; i < 2; i++) { p.push(-0.5 + i * 1.0, 0, 0); filing(p); p.pop(); } }, 2.0, 0.65, 1.32);
    prop(job, 10.6, 10.15, Math.PI, function (p) { p.box("woodD", 2.0, 2.0, 0.4, 0, 1.0, 0); for (let i = 0; i < 4; i++) p.box("paper", 1.86, 0.3, 0.3, 0, 0.3 + i * 0.48, 0.02); }, 2.0, 0.4, 2.0);
    // the national and unit colours behind the desk
    for (const [x, c] of [[6.8, "red"], [9.6, "blue"]]) prop(job, x, 9.6, 0, function (p) { p.cyl("woodD", 0.25, 0.28, 0.06, 0, 0.03, 0, 10); p.cyl("brass", 0.02, 0.02, 2.3, 0, 1.18, 0, 6); p.box(c, 0.02, 0.9, 0.7, 0, 1.75, 0.36); });
    // the duty desk: a counter facing the door in the entrance
    // (prop frame: -z is the public side, toward the door; the clerk sits at +z)
    prop(job, -0.4, 7.6, 0, function (p) {
      p.box("lam", 3.0, 1.05, 0.12, 0, 0.525, -0.3);                                       // the counter's public face
      p.box("wood", 3.1, 0.04, 0.34, 0, 1.08, -0.3);                                       // transaction ledge
      p.box("lam", 3.0, 0.03, 0.7, 0, 0.75, 0.1);                                          // the worktop behind
      for (const sx of [-1, 1]) p.box("lam", 0.04, 0.74, 0.7, sx * 1.48, 0.37, 0.1);
      p.push(0.4, 0.76, 0.2, 0); monitorFace(p, 0.5); p.pop();
      p.box("dark", 0.2, 0.08, 0.16, -0.7, 0.8, 0.15);                                     // phone
      p.box("paper", 0.32, 0.03, 0.24, -0.2, 0.77, 0.1);                                   // the log
      p.push(0.2, 0, 0.9, Math.PI); chair(p); p.pop();
    }, 3.1, 1.1, 1.1);
    prop(job, 2.9, 0.06, 0, function (p) { noticeBoard(p, 1.4); });
    prop(job, -3.2, 0.06, 0, extinguisher);
    // THE ARMOURY, front right: a wall with an issue hatch and counter to the
    // hall (city/garrison.js stands the armourer at X -5, Z 9.6), its own
    // steel door from the corridor, and the racks and ammunition inside
    wallZ(job, -5.4, 0, 10.4, H0, [{ a: 7.6, b: 9.0, y0: 1.0, y1: 2.0, solid: true }]);
    const armLive = job.toWorld ? {
      root: job.group, toWorld: job.toWorld, cols: job.cols,
      id: "hq-armoury", label: "Armoury", hex: 0x55604a,
      free: function () { const r = CBZ.game && CBZ.game.career; return r === "military" || r === "general" || r === "president"; },
    } : null;
    wallX(job, 10.4, -hw, -5.4, H0, [{ a: -8.6, b: -7.6, solid: !armLive }]);
    prop(job, -5.4, 8.3, -Math.PI / 2, function (p) {
      p.box("steel", 1.4, 0.05, 0.62, 0, 1.0, 0.0);                                         // the counter, through the wall
      p.box("steel", 1.36, 0.96, 0.04, 0, 0.5, -0.28);
      for (let i = 0; i <= 9; i++) p.box("steel", 0.025, 0.95, 0.025, -0.68 + i * 0.151, 1.5, 0.0);   // the grille over it
      p.box("steel", 1.4, 0.05, 0.05, 0, 1.98, 0.0);
      p.box("paper", 0.3, 0.02, 0.22, 0.3, 1.035, 0.15);                                   // the issue book
    });
    pen.push(-8.1, 0, 10.4, Math.PI); job.F.staffDoor(pen, job.signs, 0, 1.0, "ARMOURY", false, armLive); pen.pop();
    for (let i = 0; i < 4; i++) prop(job, -hw + 0.25, 1.4 + i * 2.0, Math.PI / 2, function (p) { rifleRack(p, 10); }, 1.6, 0.36, 1.1);
    for (let i = 0; i < 3; i++) prop(job, -10.2 - i * 2.1, 10.1, Math.PI, function (p) { rifleRack(p, 10); }, 1.6, 0.36, 1.1);
    prop(job, -11.5, 5.0, 0, function (p) { p.push(0, 0, -0.28); ammoShelf(p, 7); p.pop(); p.push(0, 0, 0.28, Math.PI); ammoShelf(p, 11); p.pop(); }, 1.85, 1.05, 2.0);
    prop(job, -11.5, 1.4, 0, function (p) {                                                 // the cleaning bench
      p.box("wood", 2.2, 0.05, 0.7, 0, 0.9, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.05, 0.88, 0.05, sx * 1.05, 0.44, sz * 0.3);
      p.box("steel", 2.1, 0.03, 0.6, 0, 0.25, 0);
      rifle(p, -0.4, 0.96, 0.05, 0.1); p.box("dark", 0.12, 0.2, 0.08, 0.6, 1.02, 0.1); p.box("red", 0.22, 0.03, 0.3, 0.2, 0.94, -0.1);
    }, 2.2, 0.7, 0.95);
    // the orderly room behind the corridor: desks in pairs, cabinets on the walls
    for (const x of [-12, -7.6, -3.2, 1.2, 5.6, 10.0, 14.4]) {
      for (const z of [14.0, 17.6]) {
        if (!f.clear(x - 1.0, x + 1.0, z - 1.2, z + 1.4, 0.4)) continue;
        if (Math.abs(x - (-sSide * 14.6)) < 3.5 && z > 15) continue;                       // the toilets
        prop(job, x, z, 0, function (p) { desk(p, {}); }, 1.6, 0.8, 0.78);
      }
    }
    for (const x of [-15.6, -15.0, -14.4, 13.2, 13.8]) if (f.clear(x - 0.3, x + 0.3, D - 0.8, D, 0.2) && Math.abs(x - (-sSide * 14.6)) > 3.2) prop(job, x, D - 0.36, Math.PI, filing, 0.5, 0.65, 1.32);
    // toilets, in the back corner away from the stair
    const tx = -sSide * (hw - 2.1);
    wallX(job, D - 4.6, -sSide > 0 ? hw - 4.2 : -hw, -sSide > 0 ? hw : -hw + 4.2, H0, [{ a: tx - 0.5 + (-sSide) * 1.1, b: tx + 0.5 + (-sSide) * 1.1 }]);
    wallZ(job, tx + sSide * 2.1, D - 4.6, D, H0, []);
    toiletRow(job, tx, D - 0.3, 2, sSide);
    pen.pop();

    /* ---------- FIRST: OPERATIONS + RADIO ROOM ---------- */
    if (sh.storeys >= 2) {
      enter(job, 1);
      const H1 = f.h(1);
      // the radio room, front right, walled, a door off the operations floor
      wallZ(job, -6.4, 0, 8.0, H1, [{ a: 6.2, b: 7.2 }]);
      wallX(job, 8.0, -hw, -6.4, H1, []);
      doorZ(job, -6.4, 6.7, 1.0, "SIGNALS", false);
      for (let i = 0; i < 4; i++) prop(job, -hw + 0.4, 1.2 + i * 1.5, Math.PI / 2, radioRack, 0.65, 0.65, 2.0);
      for (const z of [2.0, 5.0]) prop(job, -11.5, z, -Math.PI / 2, function (p) { radioDesk(p); }, 2.2, 0.8, 0.8);
      prop(job, -8.0, 7.6, Math.PI, function (p) { p.push(0, 0, 0); filing(p); p.pop(); }, 0.5, 0.65, 1.32);
      // operations: the map table in the middle, wall maps, the watch desks
      prop(job, 2.0, 9.0, 0, mapTable, 4.6, 2.8, 0.95);
      for (let i = 0; i < 4; i++) for (const sz of [-1, 1]) prop(job, 0.2 + i * 1.2, 9.0 + sz * 1.95, sz > 0 ? Math.PI : 0, plainChair);
      prop(job, 2.0, 0.06, 0, function (p) { wallMap(p, 6.0, 2.2); });
      prop(job, 10.2, 0.06, 0, function (p) { wallMap(p, 3.0, 1.6); });
      for (const x of [7.6, 9.6, 11.6, 13.6]) if (f.clear(x - 1, x + 1, 13.0, 15.2)) prop(job, x, 14.0, Math.PI, function (p) { desk(p, { w: 1.8 }); }, 1.8, 0.8, 0.78);
      for (const x of [-12.5, -9.5, -6.5]) if (f.clear(x - 1, x + 1, 13.0, 15.2)) prop(job, x, 14.0, Math.PI, function (p) { desk(p, { w: 1.8 }); }, 1.8, 0.8, 0.78);
      prop(job, -2.6, 0.06, 0, extinguisher);
      prop(job, 6.0, 0.06, 0, function (p) { noticeBoard(p, 1.6); });
      pen.pop();
    }
    /* ---------- SECOND: OFFICES + BRIEFING ROOM ---------- */
    if (sh.storeys >= 3) {
      enter(job, 2);
      const H2 = f.h(2);
      // the briefing room across the front: a screen, a lectern, rows of chairs
      wallX(job, 9.0, -hw, hw, H2, [{ a: -1.2, b: 0.2 }]);
      doorX(job, -0.5, 9.0, 1.0, "BRIEFING", true);
      prop(job, 0, 0.1, 0, function (p) { p.box("frame", 3.6, 2.1, 0.06, 0, 1.6, 0); p.screen("slide", 3.4, 1.9, 0.01, 0, 1.6, 0.035); });
      prop(job, 2.8, 1.4, Math.PI, function (p) { p.box("woodD", 0.6, 1.1, 0.45, 0, 0.55, 0); p.box("woodD", 0.7, 0.04, 0.5, 0, 1.12, 0, 0, -0.2); }, 0.6, 0.45, 1.15);
      for (let r = 0; r < 3; r++) for (let i = -6; i <= 6; i++) { if (i === 0) continue; prop(job, i * 0.75, 3.4 + r * 1.3, Math.PI, plainChair); }
      // offices behind
      for (const x of [-12, -7, -2, 3, 8, 13]) if (f.clear(x - 1.2, x + 1.2, 11.5, 14.5)) prop(job, x, 13.0, 0, function (p) { desk(p, { w: 1.8, wood: true }); }, 1.8, 0.8, 0.78);
      for (const x of [-15.6, -15.0, 12.8, 13.4, 14.0]) if (f.clear(x - 0.3, x + 0.3, D - 0.8, D, 0.2)) prop(job, x, D - 0.36, Math.PI, filing, 0.5, 0.65, 1.32);
      pen.pop();
    }
    return job.flush("hq-fitout");
  }
  // a radio rack, 0.6 x 2.0 x 0.6, front +z
  function radioRack(p) {
    p.box("frame", 0.6, 2.0, 0.6, 0, 1.0, 0);
    const g = new THREE.PlaneGeometry(0.5, 1.8); p.add("radio", g, 0, 1.0, 0.302);
    p.box("chrome", 0.02, 1.8, 0.02, 0.27, 1.0, 0.31); p.box("chrome", 0.02, 1.8, 0.02, -0.27, 1.0, 0.31);
  }
  // an operator's desk with two radio sets, a headset and a log (user at -z)
  function radioDesk(p) {
    desk(p, { w: 2.2, monitor: false, papers: false, mx: -0.4 });
    for (const x of [-0.5, 0.45]) {
      p.box("olive", 0.5, 0.26, 0.38, x, 0.89, 0.12);
      p.box("dark", 0.44, 0.18, 0.01, x, 0.9, -0.075);
      p.add("radio", new THREE.PlaneGeometry(0.4, 0.16), x, 0.9, -0.081, Math.PI);
      p.cyl("dark", 0.012, 0.012, 0.5, x + 0.18, 1.27, 0.25, 5);                             // whip antenna
    }
    p.box("dark", 0.18, 0.03, 0.18, -0.95, 0.77, -0.15);                                    // headset
    p.box("paper", 0.3, 0.015, 0.22, 0.9, 0.765, -0.1);
  }
  // the operations map table: 4.4 x 2.6, a painted map under glass, on a steel frame
  function mapTable(p) {
    p.box("woodD", 4.6, 0.08, 2.8, 0, 0.9, 0);
    p.add("map", new THREE.PlaneGeometry(4.4, 2.6), 0, 0.942, 0, 0, -Math.PI / 2);
    p.box("glass", 4.42, 0.01, 2.62, 0, 0.95, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.08, 0.86, 0.08, sx * 2.1, 0.43, sz * 1.2);
    p.box("steel", 4.2, 0.05, 0.05, 0, 0.2, 1.2); p.box("steel", 4.2, 0.05, 0.05, 0, 0.2, -1.2);
    for (let i = 0; i < 6; i++) p.box(i % 2 ? "red" : "blue", 0.08, 0.05, 0.05, -1.4 + i * 0.6, 0.98, -0.6 + (i % 3) * 0.5);
  }
  function wallMap(p, w, h) {
    p.box("woodD", w + 0.1, h + 0.1, 0.04, 0, 0.9 + h / 2, 0.02);
    p.add("map", new THREE.PlaneGeometry(w, h), 0, 0.9 + h / 2, 0.045);
  }
  // a row of n toilet cubicles against the back wall at depth zb, from x0 toward -side
  function toiletRow(job, x0, zb, n, side) {
    for (let i = 0; i < n; i++) {
      const x = x0 + side * (i - (n - 1) / 2) * 1.0;
      prop(job, x, zb, Math.PI, function (p) {
        p.box("porcelain", 0.38, 0.4, 0.5, 0, 0.2, -0.05);                                 // bowl
        p.box("porcelain", 0.4, 0.04, 0.48, 0, 0.42, -0.06);                               // seat
        p.box("porcelain", 0.4, 0.38, 0.18, 0, 0.6, 0.18);                                 // cistern
        p.box("chrome", 0.06, 0.02, 0.02, 0.12, 0.8, 0.12);
      }, 0.4, 0.7, 0.45);
      if (i < n - 1 || true) prop(job, x + side * 0.5, zb - 0.75, 0, function (p) { p.box("lam", 0.03, 1.9, 1.5, 0, 1.08, 0); p.box("steel", 0.03, 0.15, 0.03, 0, 0.07, 0.6); }, 0.06, 1.5, 2.0);
    }
    prop(job, x0 - side * 0.2, zb - 2.6, 0, function (p) {                                   // basin and mirror on the cubicle wall
      p.box("porcelain", 0.55, 0.16, 0.42, 0, 0.84, 0); p.box("chrome", 0.03, 0.18, 0.03, 0, 1.0, -0.16); p.box("chrome", 0.5, 0.7, 0.01, 0, 1.55, -0.2);
    }, 0.55, 0.42, 0.9);
  }

  /* ================================================================
     BARRACKS (44 x 16, two storeys): a hall at the door, a dormitory bay
     either side, the washroom behind the hall
  ================================================================ */
  function fitBarracks(sh, id) {
    const job = shellJob(sh, "barracks-fitout"), f = job.fr, hw = f.hw, D = f.D;
    const bunks = [], lockers = [], foot = [];
    for (let s = 0; s < Math.max(1, sh.storeys); s++) {
      enter(job, s);
      const H = f.h(s), y = f.y(s);
      // the hall walls: the bays open off it near the front, and off the washroom into their back
      // aisle (the double row down the middle runs from wall to wall: the back half of every bay,
      // 57 m2 and a dozen beds, had no way in)
      for (const sg of [-1, 1]) wallZ(job, sg * 4.6, 0, D, H, [{ a: 3.0, b: 4.6 }, { a: D / 2 + 3.3, b: D / 2 + 4.4 }]);
      // the washroom behind the hall: basins down one side, cubicles at the back, showers on the other
      wallX(job, 6.4, -4.6, 4.6, H, [{ a: -0.6, b: 0.6 }]);
      doorX(job, 0, 6.4, 1.0, "ABLUTIONS", true);
      for (let i = 0; i < 4; i++) prop(job, 4.15, 7.6 + i * 1.0, -Math.PI / 2, function (p) {
        p.box("porcelain", 0.5, 0.16, 0.42, 0, 0.84, 0); p.box("chrome", 0.03, 0.2, 0.03, 0, 1.0, -0.16); p.box("chrome", 0.45, 0.6, 0.01, 0, 1.5, -0.2);
        p.box("steel", 0.04, 0.7, 0.04, 0, 0.42, -0.1);
      }, 0.45, 0.5, 0.9);
      for (let i = 0; i < 3; i++) {
        const x = -1.5 + i * 1.3;
        prop(job, x, D - 0.3, Math.PI, function (p) {
          p.box("porcelain", 0.38, 0.4, 0.5, 0, 0.2, -0.05); p.box("porcelain", 0.4, 0.04, 0.48, 0, 0.42, -0.06); p.box("porcelain", 0.4, 0.38, 0.18, 0, 0.6, 0.18);
        }, 0.4, 0.7, 0.45);
        prop(job, x - 0.65, D - 0.8, 0, function (p) { p.box("lam", 0.03, 1.9, 1.5, 0, 1.08, 0); }, 0.05, 1.5, 2.0);
        prop(job, x, D - 1.55, 0, function (p) { p.box("door", 1.2, 1.8, 0.03, 0, 1.08, 0); p.box("chrome", 0.06, 0.03, 0.04, 0.4, 1.0, 0.03); });
      }
      for (let i = 0; i < 3; i++) prop(job, -3.9, 7.4 + i * 1.3, Math.PI / 2, function (p) {
        p.box("tile", 1.25, 2.2, 0.04, 0, 1.1, -0.45); p.box("tile", 0.04, 2.2, 1.0, 0.62, 1.1, 0.05);
        p.box("chrome", 0.04, 0.5, 0.04, 0, 1.9, -0.4); p.cyl("chrome", 0.09, 0.09, 0.02, 0, 2.05, -0.28, 10);
        p.box("dark", 0.9, 0.02, 0.9, 0, 0.01, 0.02); p.box("sheet", 0.02, 1.4, 0.9, -0.6, 1.25, 0.05);
      });
      // the hall: a notice board and an extinguisher by the door, a duty table
      prop(job, 2.8, 0.06, 0, function (p) { noticeBoard(p, 1.2); });
      prop(job, -2.8, 0.06, 0, extinguisher);
      /* THE BAYS, an open-bay dormitory laid out the way the army lays one:
         the wing's whole length, from the hall wall to the end wall, is cut
         into equal bed spaces (a bunk and its wall locker each), and the
         wing's 15 m depth holds three rows, not two: a row head to each long
         wall and a double row head to head down the middle, with a pair of
         lockers back to back between its bunks. Two 2.5 m aisles run between
         the rows, and the hall door opens into the front one. (It was a run
         of six bunks a wall starting a bunk away from the hall and stopping
         4 m short of the end wall, with a 10 m empty floor between the rows.) */
      for (const sg of [-1, 1]) {
        const x0 = 4.6 + 0.08, x1 = hw - 0.08, L = x1 - x0;
        const n = Math.max(1, Math.floor(L / 2.3)), pitch = L / n;
        const zm = D / 2;
        const rows = [
          { zc: 1.15, ry: 0, lz: 0.3, lry: 0, fz: 2.55 },                       // head to the front wall
          { zc: D - 1.15, ry: Math.PI, lz: D - 0.3, lry: Math.PI, fz: D - 2.55 }, // head to the back wall
          { zc: zm - 1.07, ry: Math.PI, lz: zm - 0.27, lry: Math.PI, fz: zm - 2.47 }, // the middle row, front half
          { zc: zm + 1.07, ry: 0, lz: zm + 0.27, lry: 0, fz: zm + 2.47 },          // the middle row, back half
        ];
        for (let k = 0; k < n; k++) {
          const cx = sg * (x0 + (k + 0.5) * pitch);
          const bx = cx - sg * 0.5, lx = cx + sg * 0.66;                         // the bunk, and its locker on the end-wall side
          for (const r of rows) {
            if (!f.clear(Math.min(bx, lx) - 0.5, Math.max(bx, lx) + 0.5, r.zc - 1.4, r.zc + 1.4, 0.2)) continue;
            bunks.push([bx, r.zc, y, r.ry]);
            foot.push([bx, r.fz, y, r.ry]);
            lockers.push([lx, r.lz, y, r.lry]);
            solidF(job, f, bx, r.zc, 0.95, 2.05, y, y + 1.75);
          }
        }
        // the end wall: the bay's notice board and an extinguisher by the aisles
        prop(job, sg * (hw - 0.06), 3.9, sg > 0 ? -Math.PI / 2 : Math.PI / 2, function (p) { noticeBoard(p, 1.2); });
        prop(job, sg * (hw - 0.06), D - 3.9, sg > 0 ? -Math.PI / 2 : Math.PI / 2, extinguisher);
      }
      job.pen.pop();
    }
    // instanced in the shell's own frame (the frame turn applied per entry)
    const toL = function (q) { const p = fx(f, q[0], q[1]); return [p.x, p.z, q[2], f.yaw + q[3]]; };
    job.instance(function (p) { p.push(0, 0, 0, 0); bunk(p); p.pop(); }, bunks.map(toL));
    job.instance(locker, lockers.map(toL));
    job.instance(footlocker, foot.map(toL));
    for (const q of lockers) solidF(job, f, q[0], q[1], 0.9, 0.5, q[2], q[2] + 1.9);
    // the lower bunks of the ground floor are beds: the men sleep in them (city/baseday.js), and so can you
    const R = CBZ.fortRooms || (CBZ.fortRooms = { beds: {}, seats: [] }), own = R.beds[id || "barracks0"] = [];
    if (CBZ.propRegisterBed) for (const q of bunks) { if (q[2] > f.y(0) + 0.5) continue; const p = fx(f, q[0], q[1]), w = job.toWorld(p.x, p.z), a = f.yaw + q[3]; const r = CBZ.propRegisterBed(w.x, (w.y || 0) + q[2], w.z, -Math.sin(a), -Math.cos(a), 1.9, (w.y || 0) + q[2] + 0.52, "bunk", null); if (r) own.push(r); }
    return job.flush("barracks-fitout");
  }
  // a collider wX (across) x dZ (deep) at frame (X, Z), turned into the shell's axes
  function solidF(job, f, X, Z, wX, dZ, y0, y1) {
    const p = fx(f, X, Z), side = Math.abs(Math.sin(f.yaw)) > 0.5;
    job.ctx.solid(p.x, p.z, side ? dZ : wX, side ? wX : dZ, y0, y1);
  }
  // shell frame (X, Z) -> shell-local (x, z)
  function fx(f, X, Z) {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    return { x: f.base.x + X * c + Z * s, z: f.base.z - X * s + Z * c };
  }

  /* ================================================================
     MESS HALL (44 x 16, one storey): dining hall, serving line, kitchen
  ================================================================ */
  function fitMess(sh) {
    const job = shellJob(sh, "mess-fitout"), f = job.fr, hw = f.hw, D = f.D;
    enter(job, 0);
    const H = f.h(0);
    // the kitchen takes the right end behind a wall; the serving line runs along it
    const KX = -(hw - 10.5);                     // the kitchen wall (X), kitchen is X < KX
    wallZ(job, KX, 0, D, H, [{ a: 3.0, b: D - 3.0, y0: 0.95, y1: 1.5, solid: true }, { a: D - 2.2, b: D - 1.2 }]);
    doorZ(job, KX, D - 1.7, 1.0, "KITCHEN", false);
    // the serving line: a counter with hot wells, a sneeze guard, a tray rail
    prop(job, KX + 0.6, D / 2, Math.PI / 2, function (p) {
      const L = D - 6.4;
      p.box("kit", L, 0.9, 0.7, 0, 0.45, 0);
      p.box("steel", L, 0.04, 0.72, 0, 0.92, 0);
      for (let i = 0; i < 6; i++) { p.box("dark", 0.5, 0.02, 0.32, -L / 2 + 0.7 + i * (L - 1.4) / 5, 0.93, 0); p.box("chrome", 0.48, 0.12, 0.3, -L / 2 + 0.7 + i * (L - 1.4) / 5, 0.88, 0); }
      p.box("glass", L, 0.4, 0.02, 0, 1.35, 0.12, 0, -0.35);
      for (let i = 0; i <= 4; i++) p.box("chrome", 0.03, 0.5, 0.03, -L / 2 + i * L / 4, 1.2, 0.05);
      p.box("chrome", L, 0.03, 0.3, 0, 0.85, 0.5);                                       // tray rail
      for (let i = 0; i <= 4; i++) p.box("chrome", 0.03, 0.3, 0.03, -L / 2 + i * L / 4, 0.7, 0.5);
      p.box("steel", 0.6, 0.3, 0.45, L / 2 + 0.2, 1.08, 0.2);                             // the tray stack
    }, D - 6.4, 1.3, 1.0);
    // dining: tables with benches in rows across the hall
    for (let x = KX + 3.0; x < hw - 1.4; x += 3.2) for (const z of [2.6, 6.0, 9.4, 12.8]) {
      if (z > D - 1.8 || !f.clear(x - 1.4, x + 1.4, z - 1.2, z + 1.2)) continue;
      if (Math.abs(x) < 1.6 && z < 4) continue;                                            // the way in
      prop(job, x, z, 0, function (p) {
        p.box("lam", 0.8, 0.04, 2.4, 0, 0.75, 0);
        for (const sz of [-1, 1]) { p.box("steel", 0.7, 0.04, 0.04, 0, 0.36, sz * 1.0); p.box("steel", 0.05, 0.72, 0.05, 0, 0.37, sz * 1.0); }
        p.box("steel", 0.05, 0.05, 2.0, 0, 0.36, 0);
        for (const sx of [-1, 1]) { p.box("wood", 0.32, 0.04, 2.4, sx * 0.68, 0.45, 0); for (const sz of [-1, 1]) p.box("steel", 0.04, 0.43, 0.25, sx * 0.68, 0.22, sz * 1.0); }
        p.box("chrome", 0.1, 0.12, 0.1, 0, 0.83, 0.2); p.box("paper", 0.1, 0.15, 0.06, 0, 0.84, -0.1);
      }, 2.0, 2.4, 0.8);
      const R = CBZ.fortRooms || (CBZ.fortRooms = { beds: {}, seats: [] });
      if (CBZ.propRegisterSeat) for (const sx of [-1, 1]) for (const dz of [-0.8, 0, 0.8]) { const p = fx(f, x + sx * 0.68, z + dz), w = job.toWorld(p.x, p.z), c = Math.cos(f.yaw), n = Math.sin(f.yaw), r = CBZ.propRegisterSeat(w.x, (w.y || 0) + f.y(0), w.z, Math.atan2(-sx * c, sx * n), "bench", null, { cushion: 0.47 }); if (r) R.seats.push(r); }
    }
    prop(job, hw - 0.06, 3.0, -Math.PI / 2, extinguisher);
    prop(job, hw - 0.06, D - 3.0, -Math.PI / 2, function (p) { noticeBoard(p, 1.6); });
    // the kitchen: a range line on the end wall, prep tables, pot sinks, the cold room
    const kx0 = -hw, kw = KX - kx0;
    prop(job, kx0 + 0.55, D / 2 - 1.2, Math.PI / 2, function (p) {
      for (let i = 0; i < 3; i++) {
        const x = -1.6 + i * 1.0;
        p.box("kit", 0.9, 0.85, 0.85, x, 0.425, 0); p.box("dark", 0.88, 0.03, 0.82, x, 0.87, 0);
        for (const a of [-0.22, 0.22]) for (const b of [-0.2, 0.2]) p.cyl("dark", 0.11, 0.11, 0.04, x + a, 0.9, b, 10);
        p.box("dark", 0.7, 0.4, 0.02, x, 0.42, 0.43); p.box("chrome", 0.6, 0.03, 0.04, x, 0.66, 0.45);
      }
      p.box("kit", 3.2, 0.6, 1.1, -0.6, 2.25, -0.05);                                      // the extract hood
      p.cyl("kit", 0.42, 0.42, 0.75, 1.4, 0.78, 0.0, 16); p.box("steel", 0.06, 0.6, 0.06, 1.4, 0.3, 0.0);   // steam kettle
      p.cyl("dark", 0.44, 0.44, 0.03, 1.4, 1.16, 0.0, 16);
    }, 4.2, 1.0, 1.0);
    for (const z of [3.2, D - 4.6]) prop(job, kx0 + kw / 2 + 0.5, z, 0, function (p) {
      p.box("kit", 2.2, 0.04, 0.8, 0, 0.9, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("kit", 0.04, 0.88, 0.04, sx * 1.05, 0.44, sz * 0.36);
      p.box("kit", 2.1, 0.03, 0.72, 0, 0.18, 0);
      p.box("wood", 0.5, 0.04, 0.35, -0.5, 0.94, 0); p.cyl("chrome", 0.16, 0.14, 0.24, 0.5, 1.04, 0, 12);
      for (let i = 0; i < 3; i++) p.cyl("chrome", 0.13, 0.13, 0.16, -0.8 + i * 0.4, 0.28, 0.1, 10);
    }, 2.2, 0.8, 0.95);
    prop(job, kx0 + kw / 2, 0.45, 0, function (p) {                                         // pot sinks under the window
      p.box("kit", 2.4, 0.9, 0.7, 0, 0.45, 0);
      for (const x of [-0.6, 0.6]) p.box("dark", 0.9, 0.02, 0.5, x, 0.91, 0);
      for (const x of [-0.6, 0.6]) { p.box("chrome", 0.04, 0.35, 0.04, x, 1.1, -0.28); p.box("chrome", 0.04, 0.04, 0.25, x, 1.27, -0.18); }
    }, 2.4, 0.7, 0.95);
    // the cold room in the back corner: insulated panels, a heavy door
    prop(job, kx0 + 1.5, D - 1.6, 0, function (p) {
      p.box("kit", 3.0, 2.4, 3.2, 0, 1.2, 0);
      p.box("greyL", 1.0, 2.0, 0.08, 0.6, 1.0, -1.64);
      p.box("chrome", 0.06, 0.4, 0.1, 0.2, 1.1, -1.7);
      p.box("chrome", 0.1, 0.1, 0.06, 0.95, 1.4, -1.7); p.box("chrome", 0.1, 0.1, 0.06, 0.95, 0.6, -1.7);
    }, 3.0, 3.2, 2.4);
    prop(job, KX - 0.6, 1.6, -Math.PI / 2, function (p) { p.push(0, 0, 0); ammoShelfDry(p); p.pop(); }, 1.8, 0.5, 2.0);
    job.pen.pop();
    return job.flush("mess-fitout");
  }
  // dry-store shelving with tins and sacks
  function ammoShelfDry(p) {
    const W = 1.8;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("kit", 0.04, 2.0, 0.04, sx * (W / 2 - 0.02), 1.0, sz * 0.23);
    for (const y of [0.12, 0.72, 1.32, 1.92]) p.box("kit", W, 0.025, 0.5, 0, y, 0);
    for (const y of [0.135, 0.735, 1.335]) for (let i = 0; i < 6; i++) p.cyl(i % 2 ? "chrome" : "paper", 0.09, 0.09, 0.22, -0.7 + i * 0.28, y + 0.12, 0.05, 10);
  }

  /* ================================================================
     AIRFIELD OPS (26 x 20, two storeys): a briefing room and flight planning
  ================================================================ */
  function fitOps(sh) {
    const job = shellJob(sh, "ops-fitout"), f = job.fr, hw = f.hw, D = f.D;
    enter(job, 0);
    const H = f.h(0);
    // the front: a dispatch counter with the weather and flight boards
    prop(job, 0, 5.0, 0, function (p) {
      p.box("lam", 4.0, 1.05, 0.12, 0, 0.525, -0.3); p.box("wood", 4.1, 0.04, 0.34, 0, 1.08, -0.3);
      p.box("lam", 4.0, 0.03, 0.7, 0, 0.75, 0.1);
      for (const x of [-1.2, 0.4]) { p.push(x, 0.76, 0.25, 0); monitorFace(p, 0.5); p.pop(); }
      p.box("dark", 0.2, 0.08, 0.16, 1.4, 0.8, 0.15);
      for (const x of [-1.0, 1.0]) { p.push(x, 0, 0.95, Math.PI); chair(p); p.pop(); }
    }, 4.1, 1.1, 1.1);
    prop(job, 0, 9.0, Math.PI, function (p) {                                               // the status boards behind it
      for (const x of [-1.8, 0, 1.8]) { p.box("frame", 1.7, 1.2, 0.05, x, 1.7, 0); p.screen(x < 0 ? "map" : x > 0 ? "net" : "world", 1.6, 1.1, 0.01, x, 1.7, 0.03); }
      p.box("steel", 5.4, 0.05, 0.2, 0, 1.05, 0);
    });
    // briefing room on the left
    wallZ(job, 5.0, 0, D, H, [{ a: 2.0, b: 3.0 }]);
    doorZ(job, 5.0, 2.5, 1.0, "BRIEFING", true);
    prop(job, hw - 0.1, D / 2, -Math.PI / 2, function (p) { p.box("frame", 3.2, 1.9, 0.06, 0, 1.6, 0); p.screen("slide", 3.0, 1.7, 0.01, 0, 1.6, 0.035); });
    for (let r = 0; r < 4; r++) for (let i = -2; i <= 2; i++) prop(job, hw - 3.0 - r * 1.2, D / 2 + i * 0.85, Math.PI / 2, plainChair);
    // planning tables and the map wall on the right
    for (const z of [3.5, 8.5]) if (f.clear(-9, -3, z - 1.5, z + 1.5)) prop(job, -6.0, z, 0, function (p) {
      p.box("lam", 2.8, 0.04, 1.4, 0, 0.9, 0); p.add("map", new THREE.PlaneGeometry(1.2, 0.8), -0.5, 0.925, 0, 0.2, -Math.PI / 2);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.05, 0.88, 0.05, sx * 1.3, 0.44, sz * 0.62);
      p.box("paper", 0.3, 0.01, 0.4, 0.8, 0.925, 0.1);
    }, 2.8, 1.4, 0.95);
    for (const z of [3.5, 8.5]) for (const sz of [-1, 1]) prop(job, -6.0 + sz * 0.7, z + 1.15, Math.PI, function (p) { p.push(0, 0, 0); plainChair(p); p.pop(); });
    prop(job, -(hw - 0.06), 6.0, Math.PI / 2, function (p) { wallMap(p, 4.0, 1.8); });
    prop(job, -2.0, 0.06, 0, extinguisher);
    job.pen.pop();
    if (sh.storeys >= 2) {
      enter(job, 1);
      for (const x of [-9, -5, -1, 3, 7]) for (const z of [3.0, 7.5]) if (f.clear(x - 1, x + 1, z - 1.3, z + 1.2)) prop(job, x, z, 0, function (p) { desk(p, {}); }, 1.6, 0.8, 0.78);
      job.pen.pop();
    }
    return job.flush("ops-fitout");
  }

  /* ================================================================
     GUARDHOUSE (8 x 6): the gate desk under the window, CCTV, keys, a rack
  ================================================================ */
  function fitGuard(sh) {
    const job = shellJob(sh, "guard-fitout"), f = job.fr, hw = f.hw, D = f.D;
    enter(job, 0);
    // the desk along the right-hand wall as you come in: the one facing the gate lane
    prop(job, -(hw - 0.4), D / 2 + 0.3, -Math.PI / 2, function (p) {
      p.box("lam", 3.2, 0.04, 0.7, 0, 0.9, 0);
      p.box("grey", 3.1, 0.86, 0.04, 0, 0.45, 0.33);
      for (const sx of [-1, 1]) p.box("grey", 0.04, 0.88, 0.68, sx * 1.58, 0.44, 0);
      for (let i = 0; i < 3; i++) { p.push(-0.9 + i * 0.6, 0.92, 0.2, Math.PI); monitorFace(p, 0.42, ["cam1", "cctv", "cam2"][i]); p.pop(); }
      p.box("dark", 0.4, 0.06, 0.2, 0.8, 0.95, -0.05);                                        // the barrier control
      p.box("red", 0.06, 0.03, 0.06, 0.7, 0.99, -0.05); p.box("green", 0.06, 0.03, 0.06, 0.9, 0.99, -0.05);
      p.box("paper", 0.32, 0.02, 0.24, 1.15, 0.93, 0.0);
      p.push(-0.4, 0, -0.8, 0); chair(p); p.pop();
    }, 3.2, 0.7, 0.95);
    prop(job, hw - 0.06, 2.0, -Math.PI / 2, function (p) {                                    // the key press
      p.box("grey", 0.6, 0.8, 0.1, 0, 1.6, 0.05);
      for (let i = 0; i < 12; i++) p.box("brass", 0.02, 0.06, 0.01, -0.22 + (i % 6) * 0.09, 1.75 - ((i / 6) | 0) * 0.3, 0.11);
    });
    prop(job, hw - 0.25, D - 1.4, -Math.PI / 2, function (p) { rifleRack(p, 4); }, 1.6, 0.36, 1.1);
    prop(job, hw - 0.06, 4.0, -Math.PI / 2, extinguisher);
    prop(job, 0, D - 0.06, Math.PI, function (p) { noticeBoard(p, 1.2); });
    job.pen.pop();
    return job.flush("guard-fitout");
  }

  /* ================================================================
     CONTROL TOWER CAB: group is the tower's own (base-local, its frame);
     the cab floor is at y, centred (cx, cz), radius r inside the glass;
     `well` (cab-local rects): where the stair comes up through the floor
     (airport_kit.js P.climbTower), kept clear and railed by the stair
  ================================================================ */
  function fitTowerCab(group, toWorld, cx, y, cz, r, well) {
    const inWell = function (x, z, pad) {
      for (const h of well || []) if (x > h.x0 - pad && x < h.x1 + pad && z > h.z0 - pad && z < h.z1 + pad) return true;
      return false;
    };
    const job = Job(group, toWorld, null);
    const pen = job.pen;
    pen.push(cx, y, cz, 0);
    // the console ring: six sections under the glass, screens on each
    for (let i = 0; i < 6; i++) {
      const a = (i + 0.5) * Math.PI / 3 + 0.2;
      if (i === 3) continue;                                                                  // the hatch side
      pen.push(Math.sin(a) * (r - 0.55), 0, Math.cos(a) * (r - 0.55), a + Math.PI);
      pen.box("frame", 1.9, 0.82, 0.7, 0, 0.41, 0);
      pen.box("dark", 1.95, 0.04, 0.78, 0, 0.84, 0.02);
      pen.box("frame", 1.9, 0.3, 0.3, 0, 1.0, -0.22, 0, 0.5);                                 // the raked panel
      for (const x of [-0.5, 0.45]) { pen.box("frame", 0.6, 0.4, 0.04, x, 1.2, -0.32, 0, -0.25); pen.screen(x < 0 ? "radar" : "world", 0.56, 0.36, 0.01, x, 1.2, -0.296, 0, -0.25); }
      pen.box("dark", 0.5, 0.02, 0.18, 0, 0.87, 0.15);
      pen.pop();
    }
    // the supervisor's raised desk in the middle with the radar repeater
    pen.box("frame", 1.3, 0.75, 0.8, 0, 0.375, 0.6);
    pen.box("dark", 1.35, 0.04, 0.85, 0, 0.77, 0.6);
    pen.push(0, 0.79, 0.45, Math.PI); monitorFace(pen, 0.6, "radar"); pen.pop();
    // binoculars on a stand (by the glass on the far side when the stair comes up there)
    { const bx = inWell(1.1, -1.0, 0.4) ? -1.1 : 1.1, bz = inWell(bx, -1.0, 0.4) ? 1.6 : -1.0;
      pen.cyl("frame", 0.18, 0.22, 0.05, bx, 0.025, bz, 10); pen.cyl("steel", 0.02, 0.02, 1.2, bx, 0.62, bz, 6);
      pen.box("dark", 0.2, 0.08, 0.12, bx, 1.24, bz); }
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.6, chx = Math.sin(a) * (r - 1.6), chz = Math.cos(a) * (r - 1.6);
      if (inWell(chx, chz, 0.45)) continue;
      pen.push(chx, 0, chz, a); chair(pen); pen.pop();
    }
    if (!well) pen.box("frame", 1.2, 0.04, 1.2, 0, -0.02, -r + 1.0);                           // the stair hatch frame
    pen.pop();
    return job.flush("tower-cab-fitout");
  }

  // a workbench 2.4 x 0.75 with a pegboard, tools, a vice and a toolbox (back to -z)
  function bench(p) {
    p.box("woodD", 2.4, 0.06, 0.75, 0, 0.92, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.06, 0.9, 0.06, sx * 1.15, 0.45, sz * 0.32);
    p.box("steel", 2.3, 0.03, 0.7, 0, 0.2, 0);
    p.box("steel", 2.4, 0.9, 0.03, 0, 1.4, -0.36);                                           // pegboard
    for (let k = 0; k < 8; k++) p.box("dark", 0.04, 0.22, 0.02, -1.0 + k * 0.28, 1.45, -0.34, 0, 0, (k % 3 - 1) * 0.3);
    p.box("dark", 0.18, 0.14, 0.24, 0.85, 1.02, 0.2); p.box("dark", 0.04, 0.04, 0.3, 0.85, 1.05, 0.38);   // vice
    p.box("yellow", 0.4, 0.2, 0.25, -0.6, 1.05, 0.1);                                          // a toolbox
  }
  // a rolling tool chest, 0.7 x 1.5, drawers on +z
  function toolChest(p) {
    p.box("red", 0.7, 1.0, 0.48, 0, 0.6, 0);
    for (let k = 0; k < 6; k++) { p.box("dark", 0.66, 0.006, 0.01, 0, 0.25 + k * 0.15, 0.245); p.box("chrome", 0.5, 0.02, 0.02, 0, 0.3 + k * 0.15, 0.25); }
    p.box("red", 0.7, 0.4, 0.45, 0, 1.3, -0.01); p.box("dark", 0.72, 0.03, 0.47, 0, 1.115, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.cyl("rubber", 0.05, 0.05, 0.04, sx * 0.3, 0.05, sz * 0.18, 8, Math.PI / 2);
  }
  // a tyre rack: a steel frame with six wheels standing in it (back to -z)
  function tyreRack(p) {
    for (const sx of [-1, 1]) { p.box("steel", 0.05, 1.6, 0.05, sx * 1.0, 0.8, -0.25); p.box("steel", 0.05, 1.6, 0.05, sx * 1.0, 0.8, 0.25); }
    for (const y of [0.1, 0.9]) for (const sz of [-0.2, 0.2]) p.box("steel", 2.0, 0.04, 0.04, 0, y, sz);
    for (const y of [0.55, 1.35]) for (let k = 0; k < 3; k++) { p.cyl("rubber", 0.45, 0.45, 0.32, -0.62 + k * 0.62, y, 0, 16, 0, Math.PI / 2); p.cyl("steel", 0.24, 0.24, 0.33, -0.62 + k * 0.62, y, 0, 10, 0, Math.PI / 2); }
  }

  /* ================================================================
     MOTOR-POOL / GROUND-EQUIPMENT SHED (world/basekit.js shed(): open front
     on +z, `bays` bays, back wall at -d/2). It had one brown block and one
     red block in each bay for a bench and a tool chest.
  ================================================================ */
  /* THE SUPPLY WAREHOUSE: racks to the roof along the back, pallets in rows before them,
     the front third of the floor free for whoever carries (city/baseday.js). It was
     furnished as a third workshop: benches and vices, and eight men carrying crates out of it. */
  function palletLoad(k) {
    return function (p) {
      for (const z of [-0.4, 0, 0.4]) p.box("wood", 1.2, 0.1, 0.1, 0, 0.05, z); for (let i = 0; i < 6; i++) p.box("wood", 0.16, 0.03, 0.96, -0.52 + i * 0.208, 0.115, 0);
      if (k === 2) { for (const sx of [-1, 1]) for (const sz of [-1, 1]) { p.cyl(sx * sz > 0 ? "olive" : "blue", 0.27, 0.27, 0.86, sx * 0.29, 0.56, sz * 0.26, 14); p.cyl("dark", 0.28, 0.28, 0.03, sx * 0.29, 0.99, sz * 0.26, 14); } return; }
      const n = k === 1 ? 2 : 3; for (let y = 0; y < n; y++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const o = ((y * 3 + sx + sz * 2 + k) % 3) * 0.012; p.box(k === 3 ? "paper" : "olive", 0.56, 0.36, 0.45, sx * 0.3 + o, 0.32 + y * 0.375, sz * 0.24 - o); p.box("dark", 0.57, 0.03, 0.46, sx * 0.3 + o, 0.47 + y * 0.375, sz * 0.24 - o); }
    };
  }
  function fitSupply(group, toWorld, w, d) {
    const job = Job(group, toWorld, null), bays = Math.max(2, Math.round(w / 13)), bw = w / bays, zb = -d / 2 + 0.3;
    for (let i = 0; i < bays; i++) {
      const x0 = -w / 2 + i * bw;
      for (let n = 0; n < 5; n++) prop(job, x0 + 1.7 + n * 2.45, zb + 0.6, 0, function (p) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.08, 4.4, 0.08, sx * 1.14, 2.2, sz * 0.45);
        for (const y of [0.2, 1.6, 3.0]) { p.box("yellow", 2.3, 0.1, 0.06, 0, y, 0.46); p.box("steel", 2.3, 0.05, 0.92, 0, y, 0); for (let k = 0; k < 3; k++) { const h = ((i * 7 + n * 5 + k * 3 + y * 10) | 0) % 7; if (h === 3) continue; p.box(h % 3 ? "olive" : "paper", 0.62, 0.5 + (h % 4) * 0.13, 0.7, -0.75 + k * 0.75, y + 0.05 + (0.5 + (h % 4) * 0.13) / 2, 0); } }
      }, 2.4, 1.0, 4.4);
      for (let r = 0; r < 2; r++) for (let n = 0; n < 5; n++) { const h = (i * 5 + r * 3 + n * 7) % 9; if (h === 4) continue; prop(job, x0 + 2 + n * 2.2, zb + 3.6 + r * 2.7, 0, palletLoad(h % 4), 1.25, 1.05, 1.2); }
      prop(job, x0 + 0.2, d / 4, Math.PI / 2, extinguisher);
    }
    return job.flush("supply-fitout");
  }
  function fitShed(group, toWorld, w, d) {
    const job = Job(group, toWorld, null);
    const bays = Math.max(2, Math.round(w / 13)), bw = w / bays, zb = -d / 2 + 0.3;
    for (let i = 0; i < bays; i++) {
      const x = -w / 2 + (i + 0.5) * bw;
      prop(job, x - bw * 0.18, zb + 0.42, 0, bench, 2.4, 0.75, 0.95);
      prop(job, x + bw * 0.18, zb + 0.3, 0, toolChest, 0.7, 0.5, 1.5);
      prop(job, x + bw * 0.38, zb + 0.4, 0, function (p) { p.push(0, 0, 0); tyreRack(p); p.pop(); }, 2.1, 0.6, 1.6);
      prop(job, x - bw * 0.42, zb + 0.4, 0, function (p) { for (let k = 0; k < 2; k++) { p.cyl(k ? "olive" : "blue", 0.29, 0.29, 0.88, k * 0.62, 0.44, 0, 14); p.cyl("dark", 0.3, 0.3, 0.03, k * 0.62, 0.6, 0, 14); } }, 1.3, 0.6, 0.9);
      prop(job, x - bw * 0.5 + 0.2, d / 4, Math.PI / 2, extinguisher);
    }
    return job.flush("shed-fitout");
  }

  /* ================================================================
     MAINTENANCE HANGAR: the back wall and the sides (group frame: the
     hangar's own, front +z, floor y 0; w x d inside)
  ================================================================ */
  function fitHangar(group, toWorld, w, d, seed) {
    const job = Job(group, toWorld, null);
    const pen = job.pen, ctx = job.ctx;
    const zb = -d / 2 + 0.4;
    // benches with vices along the back wall, a tool chest between each
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + 4 + i * 4.2;
      prop(job, x, zb + 0.4, 0, bench, 2.4, 0.75, 0.95);
      prop(job, x + 2.1, zb + 0.4, 0, toolChest, 0.7, 0.5, 1.5);
    }
    // parts racking on the right wall
    for (let i = 0; i < 4; i++) prop(job, w / 2 - 0.8, -d / 2 + 4 + i * 2.2, -Math.PI / 2, function (p) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box("steel", 0.06, 2.8, 0.06, sx * 0.95, 1.4, sz * 0.4);
      for (const y of [0.15, 1.1, 2.05]) p.box("steel", 2.0, 0.04, 0.86, 0, y, 0);
      for (const y of [0.17, 1.12, 2.07]) for (let k = 0; k < 3; k++) p.box(k % 2 ? "olive" : "grey", 0.5, 0.35, 0.6, -0.65 + k * 0.65, y + 0.2, 0);
    }, 2.0, 0.9, 2.8);
    // a jet engine on its transport stand, on the left
    prop(job, -w / 2 + 5, -d / 2 + 9, Math.PI / 2, function (p) {
      p.box("yellow", 3.6, 0.12, 1.4, 0, 0.35, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { p.cyl("rubber", 0.16, 0.16, 0.1, sx * 1.5, 0.16, sz * 0.62, 10, Math.PI / 2); p.box("yellow", 0.1, 0.6, 0.1, sx * 1.1, 0.7, sz * 0.45); }
      p.cyl("kit", 0.55, 0.48, 3.2, 0, 1.4, 0, 18, 0, Math.PI / 2);
      p.cyl("dark", 0.5, 0.5, 0.02, -1.61, 1.4, 0, 18, 0, Math.PI / 2);
      p.cyl("frame", 0.12, 0.2, 0.3, -1.65, 1.4, 0, 10, 0, Math.PI / 2);
      p.cyl("steel", 0.45, 0.38, 0.6, 1.85, 1.4, 0, 16, 0, Math.PI / 2);
      for (let k = 0; k < 5; k++) p.box("steel", 0.04, 0.04, 1.0, -1.2 + k * 0.6, 1.92, 0, 0, 0, 0);
    }, 3.8, 1.5, 1.95);
    // a maintenance platform: stairs up to a railed deck, on castors
    prop(job, -w / 2 + 5, 4, 0, function (p) {
      const top = 2.4;
      p.box("yellow", 1.4, 0.06, 1.8, 0, top, -0.6);
      for (const sx of [-1, 1]) for (const sz of [-1.4, 0.2]) { p.box("yellow", 0.06, top, 0.06, sx * 0.65, top / 2, sz); p.cyl("rubber", 0.08, 0.08, 0.06, sx * 0.65, 0.08, sz, 8, Math.PI / 2); }
      for (let k = 0; k < 8; k++) p.box("steel", 1.2, 0.04, 0.25, 0, 0.3 + k * 0.3, 0.45 + (7 - k) * 0.24);
      for (const sx of [-1, 1]) { p.box("yellow", 0.05, 0.05, 2.5, sx * 0.62, 1.55, 1.25, 0, -0.85); p.box("yellow", 0.04, 1.0, 0.04, sx * 0.65, top + 0.5, -1.45); p.box("yellow", 0.04, 0.04, 1.8, sx * 0.65, top + 1.0, -0.6); }
      p.box("yellow", 1.3, 0.04, 0.04, 0, top + 1.0, -1.45);
    }, 1.4, 1.9, 2.5);
    // drums, an air compressor, an oil bowser and the extinguisher trolleys by the door
    for (let k = 0; k < 4; k++) prop(job, w / 2 - 2.2 - (k % 2) * 0.65, d / 2 - 6 - ((k / 2) | 0) * 0.65, 0, function (p) { p.cyl(k % 2 ? "blue" : "olive", 0.29, 0.29, 0.88, 0, 0.44, 0, 14); p.cyl("dark", 0.3, 0.3, 0.03, 0, 0.6, 0, 14); p.cyl("dark", 0.3, 0.3, 0.03, 0, 0.25, 0, 14); }, 0.6, 0.6, 0.9);
    prop(job, w / 2 - 3.4, d / 2 - 8.6, 0, function (p) { p.cyl("red", 0.3, 0.3, 1.2, 0, 0.55, 0, 14, 0, Math.PI / 2); p.box("dark", 0.5, 0.4, 0.4, 0.25, 1.05, 0); for (const sx of [-1, 1]) p.cyl("rubber", 0.14, 0.14, 0.06, sx * 0.45, 0.14, 0.32, 10, Math.PI / 2); }, 1.3, 0.7, 1.2);
    for (const sx of [-1, 1]) prop(job, sx * (w / 2 - 1.2), d / 2 - 2.0, 0, function (p) {
      p.cyl("red", 0.2, 0.2, 1.0, 0, 0.72, 0, 12); p.cyl("rubber", 0.2, 0.2, 0.08, 0, 0.18, 0.15, 10, 0, Math.PI / 2);
      p.box("steel", 0.04, 1.1, 0.04, 0, 0.75, -0.25); p.box("steel", 0.5, 0.04, 0.04, 0, 1.3, -0.25);
    }, 0.6, 0.6, 1.3);
    // the shift office: a glazed box in the back left corner
    prop(job, -w / 2 + 3.0, -d / 2 + 2.5, 0, function (p) {
      p.box("frame", 0.1, 2.6, 4.2, 2.5, 1.3, 0.0); p.box("frame", 5.0, 0.1, 0.1, 0, 2.55, 2.1);
      p.box("glass", 0.04, 1.4, 4.0, 2.5, 1.65, 0.0);
      p.box("greyL", 0.08, 0.9, 4.0, 2.5, 0.45, 0.0);
      p.box("greyL", 3.0, 0.9, 0.08, -0.6, 0.45, 2.1); p.box("glass", 3.0, 1.4, 0.04, -0.6, 1.65, 2.1);
      p.box("frame", 0.1, 2.6, 0.1, 0.95, 1.3, 2.1);
      p.box("dark", 1.0, 0.03, 0.08, 1.45, 2.15, 2.1);                                          // the door head
      p.box("greyL", 5.0, 0.08, 4.2, 0, 2.62, 0.0);
      p.push(-1.0, 0, 0.2, 0); desk(p, { w: 1.6 }); p.pop();
      p.push(-1.9, 0, -1.4, Math.PI / 2); filing(p); p.pop();
    });
    ctx.solid(-w / 2 + 3.0 + 2.5, -d / 2 + 2.5, 0.2, 4.2, 0, 2.6);
    ctx.solid(-w / 2 + 3.0 - 0.6, -d / 2 + 2.5 + 2.1, 3.0, 0.2, 0, 2.6);
    return job.flush("hangar-fitout");
  }

  /* ---- public ---- */
  function run(name, fn, a) { try { return fn.apply(null, a); } catch (e) { if (window.console) console.warn("[base_fitout] " + name + ":", e); return null; } }
  CBZ.baseFitout = {
    // a shell from cityMakeBuilding, by its plan id (hq, barracksN, mess, airops, guardhouse)
    shell: function (sh, id) {
      if (!sh || !sh.group || !KIT() || !KIT().fit) return null;
      if (id === "hq") return run(id, fitHQ, [sh]);
      if (/^barracks/.test(id)) return run(id, fitBarracks, [sh, id]);
      if (id === "mess") return run(id, fitMess, [sh]);
      if (id === "airops") return run(id, fitOps, [sh]);
      if (id === "guardhouse") return run(id, fitGuard, [sh]);
      return null;
    },
    towerCab: function (group, toWorld, cx, y, cz, r, well) { if (!KIT() || !KIT().fit) return null; return run("tower", fitTowerCab, [group, toWorld, cx, y, cz, r, well || null]); },
    shed: function (group, toWorld, w, d, id) { if (!KIT() || !KIT().fit) return null; return run("shed", id === "supply" ? fitSupply : fitShed, [group, toWorld, w, d]); },
    hangar: function (group, toWorld, w, d, seed) { if (!KIT() || !KIT().fit) return null; return run("hangar", fitHangar, [group, toWorld, w, d, seed]); },
    // the pen and the small props, for other small buildings (the marina's
    // harbour office, the dock gatehouse): job(group, toWorld(x, z) -> {x, y, z}, cols)
    job: function (group, toWorld, cols) { return KIT() && KIT().fit ? Job(group, toWorld, cols) : null; },
    props: { desk: desk, chair: chair, plainChair: plainChair, filing: filing, noticeBoard: noticeBoard, extinguisher: extinguisher,
      monitorFace: monitorFace, radioDesk: radioDesk, wallMap: wallMap, locker: locker },
  };
})();
