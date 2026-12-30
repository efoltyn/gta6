/* ============================================================
   city/airport_fitout.js — WHAT STANDS INSIDE A TERMINAL, AND WHERE.

   city/airport_kit.js draws the building (floors, roof, glass, the stair).
   This file fits it out from the plan the kit publishes (P.terminalPlan):

     landside hall   check-in piers that grow out of the back wall, each with
                     a collector belt that runs through the wall into the
                     baggage hall; car hire desks; a cafe with a back room;
                     public toilets; departure boards on frames
     behind the wall the baggage make-up hall (staff: sorting belt, make-up
                     carousel, bag carts, roller doors to the apron) and the
                     reclaim hall (carousels fed through a wall from the
                     break-down strip, trolleys, benches)
     security        a walled checkpoint: queue, X-ray lanes with roller
                     beds, walk-through arches, glass between the lanes,
                     repack benches; the only way airside is through an arch
     airside         gate lounges of back-to-back beam seating, a podium and
                     a framed boarding door with readers at every gate, a
                     cafe, and (two levels) a stair down to reclaim

   EVERY PROP IS AUTHORED IN ITS OWN FRAME (origin on the floor, +z its
   front) AT REAL SIZES and dropped into per-material buckets, so a whole
   terminal's furniture is about fifteen merged meshes. The beam seating is
   instanced. Nothing here adds a light.

   Loaded after airport_kit.js (it hangs on CBZ.airfieldParts).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.airfieldParts) return;
  const THREE = window.THREE;
  const P = CBZ.airfieldParts;
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  const CK = P.CHECKIN, parts = P.parts, rest = P.rest;
  // a phone gets every fixture, without the small loose things on them
  // (read when a terminal is fitted: the device class is not known at parse time)
  let LITE = false;

  /* ---- THE PEN: boxes and cylinders in a prop's own frame, into buckets ---- */
  function Pen(B) {
    const stack = [new THREE.Matrix4()];
    const tmp = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    function top() { return stack[stack.length - 1]; }
    const pen = {
      B: B,
      push: function (x, y, z, ry, rx, rz) {
        e.set(rx || 0, ry || 0, rz || 0, "YXZ");
        tmp.compose(v.set(x || 0, y || 0, z || 0), q.setFromEuler(e), one);
        stack.push(top().clone().multiply(tmp));
        return pen;
      },
      pop: function () { if (stack.length > 1) stack.pop(); return pen; },
      add: function (key, g, x, y, z, ry, rx, rz) {
        if (rz) g.rotateZ(rz);
        if (rx) g.rotateX(rx);
        if (ry) g.rotateY(ry);
        if (x || y || z) g.translate(x || 0, y || 0, z || 0);
        g.applyMatrix4(top());
        (B[key] || (B[key] = [])).push(g);
        return pen;
      },
      // a lit display with a picture of city/screens.js on it
      screen: function (name, w, h, d, x, y, z, ry, rx, rz) {
        if (!CBZ.screens) return pen.box("screen", w, h, d, x, y, z, ry, rx, rz);
        const g = new THREE.BoxGeometry(w, h, d); CBZ.screens.map(g.attributes.uv.array, name);
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(72).fill(1), 3));
        return pen.add("pic", g, x, y, z, ry, rx, rz);
      },
      box: function (key, w, h, d, x, y, z, ry, rx, rz) { return pen.add(key, new THREE.BoxGeometry(w, h, d), x, y, z, ry, rx, rz); },
      // a box whose texture runs in metres (walls, tops)
      tbox: function (key, w, h, d, x, y, z, ry) { return pen.add(key, P.boxM(w, h, d, 1), x, y, z, ry); },
      cyl: function (key, r0, r1, h, x, y, z, seg, rx, rz) { return pen.add(key, new THREE.CylinderGeometry(r0, r1, h, seg || 10), x, y, z, 0, rx, rz); },
      // a tube with no end caps (a roller, a post that stands on something)
      tube: function (key, r, h, x, y, z, seg, rx, rz) { return pen.add(key, new THREE.CylinderGeometry(r, r, h, seg || 6, 1, true), x, y, z, 0, rx, rz); },
      pt: function (x, y, z) { v.set(x, y || 0, z).applyMatrix4(top()); return [v.x, v.y, v.z]; },
      // which way the prop's +z points, as the kit's yaw (0 = +z)
      yaw: function () { const a = pen.pt(0, 0, 0), b = pen.pt(0, 0, 1); return Math.atan2(b[0] - a[0], b[2] - a[2]); },
      // a rect of the prop (w along its x, d along its z) as a collider. Props
      // stand at quarter turns, so the rect stays axis-aligned.
      solid: function (ctx, x, z, w, d, y0, y1) {
        const a = pen.pt(x - w / 2, 0, z - d / 2), b = pen.pt(x + w / 2, 0, z + d / 2);
        return ctx.solid((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, Math.abs(b[0] - a[0]), Math.abs(b[2] - a[2]), a[1] + y0, a[1] + y1);
      },
    };
    return pen;
  }

  /* ---- SIGNS: every worded board in the terminal on one small atlas ---- */
  const SIGN_COLS = 2, SIGN_ROWS = 24, SIGN_W = 512, SIGN_H = 64;
  function Signs() {
    const cells = [], index = new Map(), placed = [];
    return {
      cells: cells,
      // a board `w` metres wide (8:1) facing the prop's +z after `ry`
      put: function (pen, text, x, y, z, w, ry, noBack, tall) {
        let i = index.get(text);
        if (i == null) {
          if (cells.length >= SIGN_COLS * SIGN_ROWS) i = 0;
          else { i = cells.length; cells.push(text); index.set(text, i); }
        }
        const h = tall || w / 8, f = Math.min(1, (w / h) / 8);
        const g = new THREE.PlaneGeometry(w, h);
        const uv = g.attributes.uv, col = i % SIGN_COLS, row = (i / SIGN_COLS) | 0;
        const baseV = [];
        for (let k = 0; k < uv.count; k++) {
          const vy = uv.getY(k);
          baseV.push(vy);
          uv.setXY(k, (col + 0.5 + (uv.getX(k) - 0.5) * f) / SIGN_COLS, 1 - (row + 1 - vy) / SIGN_ROWS);
        }
        placed.push({ g: g, row: row, baseV: baseV });
        g.translate(0, 0, 0.032);          // 12 mm off its board: at 2 mm the two flickered from 30 m, across a hall of 80
        pen.add("sign", g, x, y, z, ry || 0);
        if (!noBack) pen.box("frame", w + 0.08, h + 0.08, 0.04, x, y, z, ry || 0);
      },
      texture: function () {
        const rows = Math.max(1, Math.ceil(cells.length / SIGN_COLS));
        for (let p = 0; p < placed.length; p++) {
          const it = placed[p], uv = it.g.attributes.uv;
          for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (it.row + 1 - it.baseV[k]) / rows);
          uv.needsUpdate = true;
        }
        const phone = CBZ.deviceClass === "phone";
        const sw = phone ? 256 : SIGN_W, sh = phone ? 32 : SIGN_H, s = sh / SIGN_H;
        return P.canvasTex(sw * SIGN_COLS, sh * rows, function (c) {
          c.fillStyle = "#14171c"; c.fillRect(0, 0, sw * SIGN_COLS, sh * rows);
          c.textAlign = "center"; c.textBaseline = "middle";
          for (let i = 0; i < cells.length; i++) {
            const x = (i % SIGN_COLS) * sw, y = ((i / SIGN_COLS) | 0) * sh;
            c.fillStyle = "#14171c"; c.fillRect(x, y, sw, sh);
            c.fillStyle = "#ffd451";
            let px = Math.round(44 * s);
            c.font = "700 " + px + "px Arial Narrow, Arial, sans-serif";
            const tw = c.measureText(cells[i]).width;
            const pad = Math.round(36 * s);
            if (tw > sw - pad) { px = Math.max(Math.round(18 * s), Math.floor(px * (sw - pad) / tw)); c.font = "700 " + px + "px Arial Narrow, Arial, sans-serif"; }
            c.fillText(cells[i], x + sw / 2, y + sh / 2 + Math.max(1, Math.round(2 * s)));
          }
        }, true);
      },
    };
  }

  /* ---- SMALL THINGS ---- */
  function stanchionPost(pen, x, z) {
    pen.cyl("frame", 0.17, 0.18, 0.025, x, 0.0125, z, 8);
    pen.tube("steel", 0.028, 0.9, x, 0.47, z, 5);
    pen.cyl("frame", 0.045, 0.045, 0.1, x, 0.94, z, 6);
  }
  // posts along a polyline [[x, z], ...] with the belt tape between them
  function stanchions(pen, pts, step) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const n = Math.max(1, Math.round(len / (step || 2)));
      for (let k = (i ? 1 : 0); k <= n; k++) stanchionPost(pen, a[0] + dx * k / n, a[1] + dz * k / n);
      pen.box("rubber", 0.012, 0.05, len, (a[0] + b[0]) / 2, 0.93, (a[1] + b[1]) / 2, Math.atan2(dx, dz));
    }
  }
  function stool(pen, x, z, h) {
    pen.cyl("frame", 0.2, 0.22, 0.03, x, 0.015, z, 12);
    pen.cyl("steel", 0.025, 0.025, h - 0.1, x, (h - 0.1) / 2 + 0.03, z, 6);
    pen.cyl("steel", 0.15, 0.15, 0.012, x, 0.24, z, 12);
    pen.cyl("rubber", 0.17, 0.17, 0.07, x, h - 0.035, z, 12);
  }
  // a flat monitor on a stand, its screen facing the frame's +z
  function monitor(pen, x, y, z, ry, w, pic) {
    w = w || 0.5;
    pen.push(x, y, z, ry);
    pen.box("frame", 0.2, 0.012, 0.16, 0, 0.006, 0);
    pen.box("frame", 0.03, 0.14, 0.02, 0, 0.08, -0.02);
    pen.box("frame", w, w * 0.6, 0.03, 0, 0.14 + w * 0.3, 0);
    pen.screen(pic || "desk", w - 0.04, w * 0.6 - 0.04, 0.006, 0, 0.14 + w * 0.3, 0.017);
    pen.pop();
  }
  // a wheeled suitcase standing on its wheels (front = +z), or lying on its back: the one people pull (city/carryitems.js), its
  // triangles by what they are made of, the shell in this bucket's colour. The big one has its handle up as it stands
  const CASES = {};
  function caseOf(big, up) {
    const k = (big ? "b" : "s") + (up ? "u" : ""); if (CASES[k]) return CASES[k]; const q = CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, null, null, { kind: "suitcase", hex: 0xffffff, h: big ? 0.72 : 0.55, up: up ? 1 : 0, lod: LITE ? 0.2 : 0.35 }); if (!q) return null;
    const A = q.geometry.attributes, P3 = A.position.array, N = A.normal.array, C = A.color.array, to = { shell: [[], []], rubber: [[], []], steel: [[], []] };
    for (let i = 0; i < P3.length; i += 9) { const l = Math.min(C[i], C[i + 1], C[i + 2]), t = to[l > 0.72 ? "shell" : l > 0.22 ? "steel" : "rubber"]; for (let j = i; j < i + 9; j++) { t[0].push(P3[j]); t[1].push(N[j]); } }
    q.geometry.computeBoundingBox(); const B = q.geometry.boundingBox, out = { h: big ? 0.72 : 0.55, d: B.max.x - B.min.x, parts: {} };
    for (const m in to) if (to[m][0].length) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(to[m][0], 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(to[m][1], 3)); g.rotateY(-Math.PI / 2); out.parts[m] = g; }
    return (CASES[k] = out);
  }
  function suitcase(pen, key, x, y, z, ry, lying, s) {
    s = s || 1; const big = s >= 1, c = caseOf(big, !lying && ((x * 13 + z * 7) | 0) % 2 === 0); if (!c) return;
    pen.push(x, y, z, ry, lying ? -Math.PI / 2 : 0, 0); if (lying) pen.push(0, -c.h / 2, c.d / 2);
    for (const m in c.parts) pen.add(m === "shell" ? key : m, c.parts[m].clone());
    if (lying) pen.pop(); pen.pop();
  }
  const BAGS = ["bagA", "bagB", "bagC", "bagD"];
  function tray(pen, x, y, z, ry) {
    pen.push(x, y, z, ry);
    pen.box("shell", 0.58, 0.015, 0.42, 0, 0.008, 0);
    for (const s of [-1, 1]) {
      pen.box("shell", 0.6, 0.11, 0.016, 0, 0.06, s * 0.21);
      pen.box("shell", 0.016, 0.11, 0.42, s * 0.29, 0.06, 0);
    }
    pen.pop();
  }
  // a slatted bench on steel legs, L long (along x)
  function slatBench(pen, x, z, ry, L) {
    pen.push(x, 0, z, ry);
    for (const s of [-1, 1]) {
      pen.box("steel", 0.05, 0.4, 0.05, s * (L / 2 - 0.2), 0.2, -0.15);
      pen.box("steel", 0.05, 0.4, 0.05, s * (L / 2 - 0.2), 0.2, 0.15);
      pen.box("steel", 0.05, 0.04, 0.4, s * (L / 2 - 0.2), 0.41, 0);
      pen.box("frame", 0.07, 0.015, 0.42, s * (L / 2 - 0.2), 0.008, 0);
    }
    pen.box("steel", L - 0.4, 0.04, 0.04, 0, 0.14, 0);
    for (let i = 0; i < 4; i++) pen.box("wood", L, 0.035, 0.095, 0, 0.45, -0.168 + i * 0.112);
    pen.pop();
  }
  // a real swinging steel staff door leaf in leafGeometry's frame (x: 0..L from hinge, y: 0..H)
  function steelDoorLeaf(Lw, Hh, hex) {
    const grp = new THREE.Group();
    const mDoor = cmat(hex != null ? hex : 0x5c646d);
    const mSteel = cmat(0x9aa2aa);
    const mFrame = cmat(0x2a2f36);
    const mGlass = new THREE.MeshLambertMaterial({ color: 0x3b4d5a, transparent: true, opacity: 0.65 });
    const addB = function (w, h, d, x, y, z, m) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); grp.add(mesh);
    };
    addB(Lw, Hh, 0.045, Lw / 2, Hh / 2, 0, mDoor);                                // main steel leaf
    for (const s of [-1, 1]) addB(Lw - 0.08, 0.22, 0.008, Lw / 2, 0.14, s * 0.025, mSteel); // kick plates
    addB(0.16, 0.5, 0.076, Lw * 0.34, Math.min(1.5, Hh - 0.36), 0, mGlass);        // vision panel
    addB(0.2, 0.54, 0.064, Lw * 0.34, Math.min(1.5, Hh - 0.36), 0, mFrame);        // (its frame 1 cm proud of the leaf a side)
    for (const s of [-1, 1]) {
      addB(0.04, 0.16, 0.012, Lw - 0.1, 1.02, s * 0.028, mSteel);                  // lock plate
      addB(0.13, 0.024, 0.024, Lw - 0.15, 1.04, s * 0.05, mSteel);                 // lever handle
    }
    return grp;
  }
  // a staff door set into a real opening of the wall it stands in (frame +z = the public face).
  // Pass `live` ({ root, toWorld, free, label, hex, cols, id }) to mount a real
  // swinging CBZ.cityUnitDoors door instead of a static shut leaf.
  function staffDoor(pen, signs, x, w, label, open, live) {
    w = w || 0.95;
    pen.push(x, 0, 0);
    for (const s of [-1, 1]) pen.box("frame", 0.06, 2.12, 0.34, s * (w / 2 + 0.01), 1.06, 0);
    pen.box("frame", w + 0.08, 0.06, 0.34, 0, 2.13, 0);
    for (const hy of [0.3, 1.05, 1.85]) pen.cyl("steel", 0.012, 0.012, 0.1, w / 2 - 0.015, hy, 0.085, 6);   // hinges
    if (label && signs) signs.put(pen, label, 0, 2.36, 0.2, 0.9, 0);
    const D = live && CBZ.cityUnitDoors;
    if (live && D && D.add && live.toWorld) {
      const p0 = pen.pt(0, 0, 0), pR = pen.pt(1, 0, 0), pB = pen.pt(0, 0, -1);
      const w0 = live.toWorld(p0[0], p0[2]), wR = live.toWorld(pR[0], pR[2]), wB = live.toWorld(pB[0], pB[2]);
      let ux = wR.x - w0.x, uz = wR.z - w0.z;
      const uL = Math.hypot(ux, uz) || 1; ux /= uL; uz /= uL;
      const bx = wB.x - w0.x, bz = wB.z - w0.z;
      const nx = -uz, nz = ux;
      const swingSide = (bx * nx + bz * nz) >= 0 ? 1 : -1;
      const fy = (w0.y != null ? w0.y : 0) + p0[1];
      const hw = (Math.abs(ux) * w + Math.abs(uz) * 0.18) / 2;
      const hd = (Math.abs(uz) * w + Math.abs(ux) * 0.18) / 2;
      const col = { minX: w0.x - hw, maxX: w0.x + hw, minZ: w0.z - hd, maxZ: w0.z + hd, y0: fy, y1: fy + 2.12, door: true };
      if (CBZ.colliders) CBZ.colliders.push(col);
      if (live.cols) live.cols.push(col);
      D.add({
        id: (live.id || "staff-door") + ":" + Math.round(w0.x * 10) + ":" + Math.round(w0.z * 10) + ":" + Math.round(fy * 10),
        label: live.label || label || "Staff Door",
        x: w0.x, z: w0.z, floorY: fy, col: col,
        dirX: ux, dirZ: uz, runX: Math.abs(ux) > 0.5,
        w: w, h: 2.1, hex: live.hex != null ? live.hex : 0x5c646d,
        hinge: 1, side: swingSide, root: live.root || CBZ.scene,
        free: live.free !== undefined ? live.free : true,
        leaf: function (Lw, Hh) { return steelDoorLeaf(Lw, Hh, live.hex); },
      });
      pen.pop();
      return;
    }
    // the leaf hangs on the +x jamb; open, it stands back into the room behind
    pen.push(w / 2 - 0.02, 0, 0.05, open ? -1.75 : 0);
    const c = -w / 2 + 0.02;
    pen.box("door", w - 0.04, 2.08, 0.045, c, 1.05, 0);
    pen.box("steel", w - 0.1, 0.22, 0.006, c, 0.14, 0.026);                   // kick plate
    pen.box("glass", 0.16, 0.5, 0.05, c + w / 2 - 0.2, 1.5, 0);               // vision panel
    pen.box("frame", 0.2, 0.54, 0.047, c + w / 2 - 0.2, 1.5, 0);
    pen.box("steel", 0.04, 0.16, 0.012, c - w / 2 + 0.1, 1.02, 0.03);         // lock plate
    pen.cyl("steel", 0.011, 0.011, 0.13, c - w / 2 + 0.15, 1.04, 0.055, 6, 0, Math.PI / 2);   // lever
    pen.cyl("steel", 0.011, 0.011, 0.13, c - w / 2 + 0.15, 1.04, -0.055, 6, 0, Math.PI / 2);
    pen.pop();
    pen.pop();
  }

  /* ---- WALLS: a run along the frame's x with real openings ----
     openings: [{ a, b, y0, y1, solid }] (x range, sill, head). The wall is
     drawn in pieces round each opening; `solid` keeps the collider whole
     (a shut door, a belt hatch). */
  function wall(pen, ctx, xa, xb, h, t, openings, key) {
    const ops = (openings || []).slice().sort(function (p, q) { return p.a - q.a; });
    key = key || "wall";
    let x = xa;
    function piece(a, b, y0, y1, col) {
      if (b - a < 0.02 || y1 - y0 < 0.02) return;
      pen.tbox(key, b - a, y1 - y0, t, (a + b) / 2, (y0 + y1) / 2, 0);
      if (col && ctx) pen.solid(ctx, (a + b) / 2, 0, b - a, Math.max(t, 0.3), y0, y1);
    }
    for (const o of ops) {
      piece(x, o.a, 0, h, true);
      const y0 = o.y0 || 0, y1 = o.y1 == null ? 2.2 : o.y1;
      piece(o.a, o.b, 0, y0, !o.solid);
      piece(o.a, o.b, y1, h, !o.solid && (o.window || y1 < 2.6));
      if (o.solid && ctx) { const c = pen.solid(ctx, (o.a + o.b) / 2, 0, o.b - o.a, Math.max(t, 0.3), 0, h); if (c && y0 > 0.5) c.eyes = [-1e9, 1e9, c.y0 + y0, c.y0 + y1]; }      // (a window: looked through, core/losgrid.js losWalls)
      x = o.b;
    }
    piece(x, xb, 0, h, true);
  }
  // the rubber strip curtain in a belt hatch (frame: the hatch centre on the wall line)
  function hatch(pen, w, y0, y1) {
    for (const s of [-1, 1]) pen.box("steel", 0.05, y1 - y0, 0.36, s * (w / 2 + 0.02), (y0 + y1) / 2, 0);
    pen.box("steel", w + 0.1, 0.05, 0.36, 0, y1 + 0.02, 0);
    const n = Math.max(3, Math.round(w / 0.13));
    for (let i = 0; i < n; i++) pen.box("rubber", w / n - 0.012, y1 - y0 - 0.04, 0.012, -w / 2 + (i + 0.5) * w / n, (y0 + y1) / 2 + 0.02, (i % 2 ? 0.02 : -0.02));
  }

  /* ---- CHECK-IN PIER ----
     frame: origin = the pier's centreline at the back wall, +z = out into
     the hall. n positions a side at CK.pitch; the collector belt runs down
     the middle and on through the wall behind. */
  function* checkinPier(pen, ctx, signs, n, zone, bagSeed) {
    const L = CK.first + (n - 1) * CK.pitch + CK.head;
    const cb0 = -1.0, cb1 = CK.first + (n - 1) * CK.pitch + 1.75, cbl = cb1 - cb0, cbm = (cb0 + cb1) / 2;
    pen.box("rubber", 0.78, 0.03, cbl, 0, 0.445, cbm);
    pen.box("rubber", 0.74, 0.02, cbl, 0, 0.3, cbm);                          // the return strand
    for (const s of [-1, 1]) pen.box("steel", 0.05, 0.2, cbl, s * 0.42, 0.4, cbm);
    for (let z = 0.5; z < cb1; z += 1.6) { yield* rest();
      for (const s of [-1, 1]) pen.box("steel", 0.05, 0.32, 0.05, s * 0.42, 0.16, z);
      pen.box("steel", 0.84, 0.04, 0.05, 0, 0.1, z);
    }
    pen.cyl("steel", 0.07, 0.07, 0.8, 0, 0.38, cb1, 10, 0, Math.PI / 2);      // the tail drum
    for (const s of [-1, 1]) { yield* rest();
      for (let k = 0; k < n; k++) { yield* rest();
        const z = CK.first + k * CK.pitch;
        // the desk: laminate carcass, a stone shelf to the passenger, the worktop to the agent
        pen.box("lam", 0.03, 0.96, 1.5, s * 2.335, 0.58, z);
        pen.box("frame", 0.03, 0.1, 1.46, s * 2.3, 0.05, z);
        for (const e of [-1, 1]) pen.box("lam", 0.76, 1.04, 0.03, s * 1.97, 0.52, z + e * 0.735);
        pen.box("stone", 0.36, 0.04, 1.56, s * 2.2, 1.06, z);
        pen.box("lam", 0.03, 0.3, 1.44, s * 2.03, 0.9, z);
        pen.box("wood", 0.66, 0.03, 1.44, s * 1.7, 0.745, z);
        pen.box("frame", 0.03, 0.72, 0.05, s * 1.4, 0.37, z - 0.69);          // the worktop's legs
        pen.box("frame", 0.03, 0.72, 0.05, s * 1.4, 0.37, z + 0.69);
        // on it: the agent's screen, keyboard, the two printers, the weight readout
        monitor(pen, s * 1.9, 0.76, z + 0.3, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0.46);
        pen.box("frame", 0.15, 0.02, 0.42, s * 1.62, 0.77, z + 0.3);
        pen.box("pale", 0.24, 0.17, 0.2, s * 1.84, 0.845, z - 0.44);
        pen.box("frame", 0.02, 0.012, 0.12, s * 1.715, 0.84, z - 0.44);       // its slot
        pen.box("pale", 0.2, 0.13, 0.17, s * 1.84, 0.825, z - 0.14);
        pen.box("frame", 0.05, 0.11, 0.2, s * 2.2, 1.135, z + 0.56);
        pen.box("screen", 0.006, 0.07, 0.16, s * 2.228, 1.14, z + 0.56);
        // the bag well beside it: the weigh belt at the passenger, the dispatch belt on to the collector
        const zw = z + 1.2;
        pen.box("steel", 1.02, 0.2, 0.66, s * 2.0, 0.14, zw);
        pen.box("rubber", 0.96, 0.02, 0.54, s * 2.0, 0.25, zw);
        for (const e of [-1, 1]) pen.box("steel", 1.02, 0.34, 0.03, s * 2.0, 0.29, zw + e * 0.33);
        pen.box("yellow", 0.03, 0.06, 0.66, s * 2.52, 0.03, zw);
        pen.box("steel", 1.08, 0.26, 0.6, s * 0.96, 0.25, zw);
        pen.box("rubber", 1.08, 0.02, 0.5, s * 0.96, 0.39, zw);
        for (const e of [-1, 1]) pen.box("steel", 1.08, 0.1, 0.03, s * 0.96, 0.42, zw + e * 0.285);
        for (const lx of [0.6, 1.35]) for (const e of [-1, 1]) pen.box("steel", 0.04, 0.14, 0.04, s * lx, 0.07, zw + e * 0.26);
        if (((k * 7 + (s > 0 ? 3 : 0) + bagSeed) % 4) === 0) suitcase(pen, BAGS[(k + bagSeed) % 4], s * 2.0, 0.26, zw, s > 0 ? Math.PI / 2 : -Math.PI / 2, false, 0.95);
      }
      // the overhead bulkhead on its posts, a screen over every desk
      const g0 = 0.45, g1 = L - 0.28;
      pen.box("frame", 0.26, 0.5, g1 - g0, s * 2.18, 2.72, (g0 + g1) / 2);
      pen.box("lit", 0.1, 0.02, g1 - g0 - 0.6, s * 2.1, 2.46, (g0 + g1) / 2);
      for (let k = 0; k < n; k++) { yield* rest();
        pen.box("frame", 0.07, 1.4, 0.07, s * 2.27, 1.78, CK.first + k * CK.pitch - 0.78);
        signs.put(pen, zone + (k + 1 + (s > 0 ? n : 0)), s * 2.315, 2.72, CK.first + k * CK.pitch, 1.3, s > 0 ? Math.PI / 2 : -Math.PI / 2, true, 0.4);
      }
      // the queue: belt barriers down the face, turned in at the wall end
      stanchions(pen, [[s * 2.9, 0.5], [s * 4.2, 0.5], [s * 4.2, L - 1.4]], 2.2);
      pen.solid(ctx, s * 1.97, L / 2, 0.82, L, 0, 1.08);
    }
    for (let k = 0; k < n; k++) pen.box("frame", 4.4, 0.05, 0.05, 0, 2.94, CK.first + k * CK.pitch - 0.78);
    // the head of the pier: a wall across it with the zone letter and the flights
    yield* rest(); pen.tbox("wall", 5.0, 2.98, 0.3, 0, 1.49, L - 0.15);
    pen.box("frame", 5.06, 0.1, 0.34, 0, 0.05, L - 0.15);
    signs.put(pen, "CHECK-IN " + zone, 0, 2.52, L + 0.01, 3.4, 0);
    pen.add("fids", new THREE.BoxGeometry(2.6, 1.3, 0.05), 0, 1.5, L + 0.03);
    pen.box("frame", 2.72, 1.42, 0.04, 0, 1.5, L + 0.012);
    pen.solid(ctx, 0, L / 2 - 0.6, 0.92, L - 1.2, 0, 0.5);
    pen.solid(ctx, 0, L - 0.15, 5.0, 0.3, 0, 2.98);
    return { L: L };
  }

  /* ---- SECURITY LANE ----
     frame: origin = the lane on the machine line, +z = landside (the way
     the passenger comes from). The X-ray line is on the passenger's left,
     the arch on the right. */
  const LANE = { xr: -1.15, arch: 0.96, bed: 2.9 };
  function* securityLane(pen, ctx, seed) {
    const XR = LANE.xr, BL = LANE.bed, AX = LANE.arch;
    for (const e of [1, -1]) { yield* rest();
      const za = e * 1.35, zb = e * (1.35 + BL), zm = (za + zb) / 2;
      for (const s of [-1, 1]) pen.box("steel", 0.04, 0.09, BL, XR + s * 0.36, 0.775, zm);
      for (let z = Math.min(za, zb) + 0.1; z < Math.max(za, zb) - 0.02; z += (LITE ? 0.32 : 0.16)) pen.tube("steel", 0.028, 0.68, XR, 0.79, z, 5, 0, Math.PI / 2);
      for (const zl of [za + e * 0.3, zb - e * 0.25]) { yield* rest();
        for (const s of [-1, 1]) {
          pen.box("steel", 0.05, 0.74, 0.05, XR + s * 0.34, 0.37, zl);
          pen.cyl("frame", 0.045, 0.045, 0.02, XR + s * 0.34, 0.01, zl, 8);
        }
        pen.box("steel", 0.68, 0.04, 0.04, XR, 0.22, zl);
      }
      for (const s of [-1, 1]) pen.box("steel", 0.04, 0.04, BL - 0.55, XR + s * 0.34, 0.22, zm);
      pen.box("steel", 0.78, 0.1, 0.03, XR, 0.84, zb);                        // the end stop
    }
    // trays: a stack at the start, some on the beds, one with a bag in it
    yield* rest(); for (let i = 0; i < (LITE ? 2 : 6); i++) tray(pen, XR, 0.82 + i * 0.035, 1.35 + BL - 0.4, 0);
    if (!LITE) tray(pen, XR, 0.82, 1.35 + BL - 1.3, 0.04);
    tray(pen, XR, 0.82, 1.35 + BL - 2.05, -0.03);
    tray(pen, XR, 0.82, -(1.35 + BL - 0.9), 0.05);
    pen.box(BAGS[seed % 4], 0.4, 0.22, 0.3, XR, 0.94, 1.35 + BL - 2.05, 0.2);
    pen.box(BAGS[(seed + 2) % 4], 0.36, 0.16, 0.28, XR, 0.91, -(1.35 + BL - 0.9), -0.15);
    // the machine: cabinet on a plinth, the belt through it, the hood with its lead curtains
    yield* rest(); pen.box("frame", 0.94, 0.06, 2.44, XR, 0.03, 0);
    pen.box("pale", 1.0, 0.64, 2.5, XR, 0.38, 0);
    pen.box("steel", 0.8, 0.06, 2.9, XR, 0.73, 0);
    pen.box("rubber", 0.7, 0.02, 2.9, XR, 0.77, 0);
    for (const s of [-1, 1]) pen.box("pale", 0.12, 0.8, 2.1, XR + s * 0.45, 1.1, 0);
    pen.box("pale", 1.02, 0.14, 2.1, XR, 1.57, 0);
    pen.box("frame", 0.02, 0.44, 1.5, XR + 0.512, 0.38, 0);                   // the service panel
    pen.box("frame", 0.02, 0.44, 1.5, XR - 0.512, 0.38, 0);
    for (const e of [-1, 1]) { yield* rest();
      pen.box("frame", 1.04, 0.08, 0.05, XR, 1.47, e * 1.06);
      for (let i = 0; i < 7; i++) pen.box("rubber", 0.105, 0.66, 0.012, XR - 0.36 + i * 0.12, 1.12, e * 1.0);
      pen.cyl("red", 0.035, 0.035, 0.03, XR + 0.525, 1.0, e * 0.9, 8, 0, Math.PI / 2);   // emergency stop
      pen.cyl("yellow", 0.05, 0.05, 0.012, XR + 0.515, 1.0, e * 0.9, 8, 0, Math.PI / 2);
    }
    pen.cyl("yellow", 0.045, 0.05, 0.09, XR, 1.685, 0.75, 8);                 // the beacon
    pen.cyl("frame", 0.055, 0.055, 0.02, XR, 1.65, 0.75, 8);
    // the operator, on the far side of the belt: two screens on a post, a shelf, a stool
    yield* rest(); pen.box("frame", 0.05, 1.5, 0.05, XR - 0.72, 0.75, -0.75);
    pen.box("frame", 0.22, 0.02, 0.22, XR - 0.72, 0.01, -0.75);
    pen.box("frame", 0.46, 0.03, 0.7, XR - 0.98, 0.98, -0.75);
    pen.box("frame", 0.14, 0.02, 0.38, XR - 1.02, 1.005, -0.75);
    for (const dz of [-0.26, 0.26]) { yield* rest();
      pen.box("frame", 0.04, 0.32, 0.48, XR - 0.76, 1.42, -0.75 + dz);
      pen.screen("bag", 0.006, 0.28, 0.44, XR - 0.783, 1.42, -0.75 + dz);
    }
    stool(pen, XR - 1.5, -0.75, 0.72);
    // the walk-through arch: two panels on foot plates, the head unit, zone lights on the far edge
    yield* rest(); for (const s of [-1, 1]) { yield* rest();
      pen.box("pale", 0.13, 2.05, 0.6, AX + s * 0.5, 1.045, 0);
      pen.box("frame", 0.24, 0.03, 0.76, AX + s * 0.5, 0.015, 0);
      pen.box("lit", 0.012, 1.5, 0.03, AX + s * 0.43, 1.15, -0.26);
    }
    pen.box("pale", 1.13, 0.2, 0.6, AX, 2.17, 0);
    pen.box("frame", 0.3, 0.1, 0.02, AX, 2.17, 0.305);
    pen.box("screen", 0.24, 0.06, 0.006, AX, 2.17, 0.318);
    // nobody squeezes between the machine and the arch
    yield* rest(); pen.box("steel", 0.05, 1.2, 0.05, XR + 0.6, 0.6, 0);
    pen.box("glass", AX - 0.565 - (XR + 0.63), 1.0, 0.03, (AX - 0.565 + XR + 0.63) / 2, 0.68, 0);
    pen.box("steel", AX - 0.565 - (XR + 0.6), 0.04, 0.05, (AX - 0.565 + XR + 0.6) / 2, 1.2, 0);
    // the search table past the arch, to one side of the way through
    yield* rest(); pen.push(AX + 1.25, 0, -2.3);
    pen.box("steel", 1.3, 0.04, 0.6, 0, 0.88, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pen.box("steel", 0.04, 0.86, 0.04, sx * 0.6, 0.43, sz * 0.25);
    pen.box("steel", 1.2, 0.03, 0.5, 0, 0.3, 0);
    pen.pop();
    pen.solid(ctx, XR, 0, 1.05, 2 * (1.35 + BL), 0, 1.6);
    pen.solid(ctx, (XR + 0.5 + AX - 0.44) / 2 - 0.1, 0, AX - 0.44 - (XR + 0.5) - 0.2, 0.2, 0, 1.25);
    pen.solid(ctx, AX + 1.25, -2.3, 1.3, 0.6, 0, 0.9);
  }

  /* ---- BEAM SEATING: one back-to-back unit of 2 x 4 seats, instanced ----
     unit frame: origin on the floor at its centre, rows face +z and -z. */
  const SEAT = { pitch: 0.56, n: 4, row: 0.4 };
  function seatUnitGeos(cush) {
    const B = {}, pen = Pen(B);
    for (const f of [1, -1]) {
      pen.push(0, 0, f * SEAT.row, f > 0 ? 0 : Math.PI);
      pen.box("steel", SEAT.pitch * SEAT.n + 0.12, 0.06, 0.09, 0, 0.33, 0);
      for (const s of [-1, 1]) {
        pen.box("steel", 0.06, 0.3, 0.07, s * 0.84, 0.165, 0);
        pen.box("steel", 0.07, 0.03, 0.62, s * 0.84, 0.015, 0.06);
      }
      for (let i = 0; i < SEAT.n; i++) {
        const x = (i - (SEAT.n - 1) / 2) * SEAT.pitch;
        pen.box("steel", 0.3, 0.07, 0.05, x, 0.385, 0.02);
        pen.box("shell", 0.5, 0.035, 0.46, x, cush - 0.05, 0.1, 0, -0.06);
        pen.box("pad", 0.44, 0.035, 0.4, x, cush - 0.018, 0.1, 0, -0.06);
        pen.box("shell", 0.5, 0.48, 0.035, x, cush + 0.25, -0.175, 0, -0.2);
        pen.box("pad", 0.44, 0.36, 0.03, x, cush + 0.27, -0.148, 0, -0.2);
      }
      for (let a = 0; a <= SEAT.n; a++) {
        const x = (a - SEAT.n / 2) * SEAT.pitch;
        pen.box("steel", 0.03, 0.22, 0.03, x, cush + 0.07, 0.04);
        pen.box("shell", 0.05, 0.03, 0.34, x, cush + 0.19, 0.12);
      }
      pen.pop();
    }
    // a link between the two beams at each leg
    for (const s of [-1, 1]) pen.box("steel", 0.06, 0.05, SEAT.row * 2, s * 0.84, 0.33, 0);
    const out = {};
    for (const k of Object.keys(B)) out[k] = P.mergeGeos(B[k]);
    return out;
  }

  /* ---- GATE: the framed boarding door with its readers and queue lane ----
     frame: origin = the door's centre on the glass line, +z = into the lounge */
  function gateDoor(pen, signs, num) {
    for (const s of [-1, 1]) pen.box("frame", 0.165, 2.62, 0.34, s * 1.2775, 1.31, 0.06);      // (5 mm inside the wall's own opening)
    pen.box("frame", 2.75, 0.36, 0.34, 0, 2.8, 0.06);
    signs.put(pen, "GATE " + num, 0, 2.8, 0.235, 2.0, 0, true);
    pen.box("steel", 2.4, 0.034, 0.4, 0, 0.018, 0.05);                        // the threshold plate (12 mm over the floors that meet under it: level with one, the two tops were one plane)
    for (const s of [-1, 1]) {
      pen.box("frame", 0.3, 0.02, 0.3, s * 0.82, 0.01, 1.4);
      pen.box("steel", 0.12, 0.96, 0.16, s * 0.82, 0.5, 1.4);
      pen.box("frame", 0.2, 0.06, 0.26, s * 0.82, 1.0, 1.42, 0, 0.35);
      pen.box("screen", 0.12, 0.012, 0.14, s * 0.82, 1.035, 1.43, 0, 0.35);
    }
    stanchions(pen, [[-1.55, 1.4], [-1.55, 5.4]], 2);
    stanchions(pen, [[1.55, 1.4], [1.55, 5.4]], 2);
  }
  /* the gate podium. frame: origin = the desk's centre, +z = the passenger's side */
  function podium(pen, ctx) {
    pen.box("frame", 1.84, 0.08, 0.5, 0, 0.04, 0);
    pen.box("lam", 1.9, 0.98, 0.04, 0, 0.57, 0.3);
    for (const s of [-1, 1]) pen.box("lam", 0.04, 0.98, 0.62, s * 0.93, 0.57, 0);
    pen.box("stone", 2.0, 0.04, 0.36, 0, 1.08, 0.2);
    pen.box("lam", 1.82, 0.3, 0.03, 0, 0.92, 0.03);
    pen.box("wood", 1.82, 0.03, 0.5, 0, 0.765, -0.22);
    pen.box("steel", 1.5, 0.06, 0.006, 0, 0.75, 0.323);                       // the trim strip on the front
    monitor(pen, -0.45, 0.78, -0.2, Math.PI, 0.46);
    pen.box("frame", 0.42, 0.02, 0.15, -0.45, 0.79, -0.38);                   // keyboard
    pen.box("pale", 0.24, 0.17, 0.2, 0.45, 0.865, -0.2);                      // boarding pass printer
    pen.box("frame", 0.1, 0.05, 0.16, 0.1, 0.805, -0.3);                      // scanner cradle
    pen.cyl("frame", 0.008, 0.008, 0.3, 0.72, 0.93, -0.1, 5, -0.3);           // the microphone
    pen.cyl("frame", 0.04, 0.04, 0.02, 0.72, 0.79, -0.06, 8);
    // the flight board on two posts off the desk ends
    for (const s of [-1, 1]) pen.box("frame", 0.06, 1.5, 0.06, s * 0.93, 1.83, 0.26);
    pen.box("frame", 2.0, 0.7, 0.07, 0, 2.3, 0.26);
    pen.add("fids", new THREE.BoxGeometry(1.9, 0.6, 0.02), 0, 2.3, 0.3);
    pen.solid(ctx, 0, 0, 1.9, 0.66, 0, 1.1);
  }

  /* ---- RECLAIM CAROUSEL ----
     frame: origin = its centre on the floor, long axis x, the feed comes
     from the wall on its -z side (`dWall` away). */
  function stadium(S, r, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pts.push([S / 2 + Math.cos(a) * r, Math.sin(a) * r]); }
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + Math.PI * i / n; pts.push([-S / 2 + Math.cos(a) * r, Math.sin(a) * r]); }
    return pts;
  }
  // a flat band between two loops, facing up, its texture running along it
  function flatRing(outer, inner, y, pitch) {
    const pos = [], uv = [];
    let run = 0;
    const n = outer.length;
    for (let i = 0; i < n; i++) {
      const a = outer[i], b = outer[(i + 1) % n], c = inner[(i + 1) % n], d = inner[i];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), u0 = run / pitch, u1 = (run + len) / pitch;
      pos.push(a[0], y, a[1], b[0], y, b[1], c[0], y, c[1], a[0], y, a[1], c[0], y, c[1], d[0], y, d[1]);
      uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
      run += len;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) {
      const p = g.attributes.position, u = g.attributes.uv;
      for (let i = 0; i < p.count; i += 3) {
        const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1), a1 = u.getX(i + 1), b1 = u.getY(i + 1);
        p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); u.setXY(i + 1, u.getX(i + 2), u.getY(i + 2));
        p.setXYZ(i + 2, x1, y1, z1); u.setXY(i + 2, a1, b1);
      }
      g.computeVertexNormals();
    }
    return g;
  }
  function* carousel(pen, ctx, signs, c, dWall, num, seed) {
    const R = c.w / 2, S = c.l - c.w, TW = 1.05, N = 14;
    const outer = stadium(S, R, N), inner = stadium(S, R - TW, N), lip = stadium(S, R + 0.035, N), kick = stadium(S, R - 0.05, N);
    pen.add("plates", flatRing(outer, inner, 0.44, 0.3));
    pen.add("steel", P.loft(outer, 0.07, outer, 0.44, 1));                    // the skirt
    pen.add("frame", P.loft(kick, 0, kick, 0.07, 1));                         // toe recess
    pen.add("rubber", P.loft(lip, 0.33, lip, 0.455, 1));                      // the bumper rail
    pen.add("rubber", flatRing(lip, outer, 0.455, 1));
    pen.add("steel", P.loft(inner, 0.44, inner, 0.74, 1, true));              // the island's wall
    pen.add("steel", P.cap(inner, 0.74));
    // the feed: an inclined belt from the hatch in the wall down to the island, then a slide to the plates
    yield* rest(); const fx = Math.min(S / 2 - 0.4, 2.2), zA = -dWall, zB = -0.25, yA = 1.42, yB = 1.0;
    const len = Math.hypot(zB - zA, yA - yB), tilt = Math.atan2(yA - yB, zB - zA);
    pen.push(fx, (yA + yB) / 2, (zA + zB) / 2, 0, tilt, 0);
    pen.box("steel", 0.9, 0.16, len + 0.7, 0, -0.1, -0.35);
    pen.box("rubber", 0.76, 0.02, len + 0.7, 0, -0.01, -0.35);
    for (const s of [-1, 1]) pen.box("steel", 0.04, 0.3, len + 0.7, s * 0.43, 0.06, -0.35);
    pen.pop();
    for (const z of [zA + 0.9, -R - 0.25]) for (const s of [-1, 1]) { yield* rest();
      const y = yA + (yB - yA) * (z - zA) / (zB - zA) - 0.18;
      pen.box("steel", 0.06, y, 0.06, fx + s * 0.4, y / 2, z);
    }
    pen.box("steel", 0.5, 0.26, 0.5, fx, 0.87, -0.3);                         // the head on the island
    pen.push(fx, 0.82, 0.38, 0, 0.42, 0);
    pen.box("steel", 0.86, 0.03, 0.95, 0, 0, 0);                              // the slide
    for (const s of [-1, 1]) pen.box("steel", 0.03, 0.14, 0.95, s * 0.43, 0.06, 0);
    pen.pop();
    pen.push(fx, 0, zA); hatch(pen, 0.96, 1.08, 1.86); pen.pop();
    // bags riding round
    yield* rest(); const per = 2 * S + 2 * Math.PI * (R - TW / 2), nb = 7;
    for (let i = 0; i < nb; i++) { yield* rest();
      let d = ((i * 0.61 + seed * 0.37) % 1) * per, x, z, yaw;
      const rr = R - TW / 2, arc = Math.PI * rr;
      if (d < S) { x = -S / 2 + d; z = rr; yaw = Math.PI / 2; }
      else if (d < S + arc) { const a = Math.PI / 2 - (d - S) / rr; x = S / 2 + Math.cos(a) * rr; z = Math.sin(a) * rr; yaw = a; }
      else if (d < 2 * S + arc) { x = S / 2 - (d - S - arc); z = -rr; yaw = Math.PI / 2; }
      else { const a = -Math.PI / 2 - (d - 2 * S - arc) / rr; x = -S / 2 + Math.cos(a) * rr; z = Math.sin(a) * rr; yaw = a; }
      suitcase(pen, BAGS[(i + seed) % 4], x, 0.45, z, yaw + (i % 2 ? 0.3 : -0.2), true, 0.9 + (i % 3) * 0.08);
    }
    // the belt's number and its flights on a post at the end
    yield* rest(); const tx = -c.l / 2 - 1.1;
    pen.box("frame", 0.4, 0.03, 0.4, tx, 0.015, 0);
    pen.box("steel", 0.09, 2.5, 0.09, tx, 1.25, 0);
    pen.box("frame", 0.1, 0.62, 1.1, tx, 2.45, 0);
    pen.add("fids", new THREE.BoxGeometry(0.02, 0.5, 1.0), tx + 0.06, 2.45, 0);
    pen.add("fids", new THREE.BoxGeometry(0.02, 0.5, 1.0), tx - 0.06, 2.45, 0);
    signs.put(pen, "BELT " + num, tx, 2.98, 0, 1.1, Math.PI / 2);
    signs.put(pen, "BELT " + num, tx, 2.98, 0, 1.1, -Math.PI / 2, true);
    pen.solid(ctx, 0, 0, c.l, c.w, 0, 0.8);
    pen.solid(ctx, fx, (zA - R) / 2, 0.9, -R - zA, 0, 1.5);
  }

  /* ---- BAGGAGE TROLLEYS nested in a rack. frame: the row runs along +x ---- */
  function trolley(pen, x, z) {
    pen.push(x, 0, z);
    for (const s of [-1, 1]) {
      pen.box("steel", 0.9, 0.03, 0.03, 0.05, 0.17, s * 0.24);
      pen.cyl("rubber", 0.075, 0.075, 0.04, -0.33, 0.075, s * 0.27, 10, Math.PI / 2);
      pen.box("steel", 0.03, 0.88, 0.03, -0.4, 0.6, s * 0.24);
      pen.box("steel", 0.03, 0.03, 0.26, -0.27, 0.72, s * 0.24, 0, 0, 0);
    }
    pen.cyl("rubber", 0.05, 0.05, 0.03, 0.45, 0.05, 0, 8, Math.PI / 2);
    pen.box("steel", 0.03, 0.1, 0.03, 0.45, 0.13, 0);
    pen.box("frame", 0.62, 0.02, 0.46, 0.12, 0.195, 0);
    pen.box("steel", 0.03, 0.14, 0.5, 0.49, 0.26, 0);
    pen.cyl("rubber", 0.02, 0.02, 0.56, -0.44, 1.04, 0, 6, Math.PI / 2);
    pen.box("frame", 0.02, 0.2, 0.46, -0.39, 0.84, 0);
    pen.box("frame", 0.24, 0.02, 0.46, -0.27, 0.72, 0);
    pen.pop();
  }
  function* trolleyBay(pen, ctx, n) {
    const L = n * 0.3 + 1.0;
    for (const s of [-1, 1]) { yield* rest();
      pen.cyl("steel", 0.025, 0.025, L, L / 2 - 0.6, 0.5, s * 0.42, 6, 0, Math.PI / 2);
      for (const x of [-0.55, L / 2 - 0.6, L - 0.65]) pen.cyl("steel", 0.025, 0.025, 0.5, x, 0.25, s * 0.42, 6);
    }
    for (let i = 0; i < n; i++) trolley(pen, i * 0.3, 0);
    pen.solid(ctx, L / 2 - 0.6, 0, L, 0.9, 0, 1.05);
  }

  /* ---- A BAG CART (the dolly the tug pulls). frame: tow bar toward +x ---- */
  function bagCart(pen, ctx, seed) {
    const bent = function (w, h, d, sx, sz, fn) { const g = new THREE.BoxGeometry(w, h, d, sx, 1, sz), p = g.attributes.position; for (let i = 0; i < p.count; i++) fn(p, i); g.computeVertexNormals(); return g; };
    // a deck in a channel frame, on a fixed axle and one that turns under the tow bar
    pen.box("frame", 2.6, 0.05, 1.32, 0, 0.51, 0);
    for (const s of [-1, 1]) { pen.box("steel", 2.7, 0.11, 0.05, 0, 0.495, s * 0.68); pen.box("steel", 0.05, 0.11, 1.32, s * 1.325, 0.495, 0); pen.box("frame", 0.12, 0.12, 0.9, s * 0.92, 0.4, 0); pen.box("frame", 2.4, 0.08, 0.06, 0, 0.45, s * 0.3); }
    pen.cyl("frame", 0.26, 0.26, 0.05, 0.92, 0.46, 0, 14);
    for (const sx of [-1, 1]) { pen.cyl("steel", 0.03, 0.03, 1.2, sx * 0.92, 0.2, 0, 6, Math.PI / 2); for (const sz of [-1, 1]) {
      pen.cyl("rubber", 0.2, 0.2, 0.12, sx * 0.92, 0.2, sz * 0.6, 16, Math.PI / 2); pen.cyl("steel", 0.125, 0.125, 0.126, sx * 0.92, 0.2, sz * 0.6, 12, Math.PI / 2); pen.cyl("frame", 0.05, 0.05, 0.15, sx * 0.92, 0.2, sz * 0.6, 8, Math.PI / 2);
      pen.box("frame", 0.1, 0.22, 0.03, sx * 0.92, 0.3, sz * 0.5); pen.tube("steel", 0.024, 1.28, sx * 1.3, 1.17, sz * 0.66, 6); } }
    for (const s of [-1, 1]) pen.box("steel", 1.02, 0.045, 0.04, 1.5, 0.36, s * 0.13, s * 0.24);                          // the tow bar: an A, its eye
    pen.add("steel", new THREE.TorusGeometry(0.055, 0.016, 5, 12), 2.05, 0.36, 0, 0, Math.PI / 2);
    // the canvas: a roof that sheds water, one end closed in folds, the sides rolled up under the eaves in their straps
    pen.add("shell", bent(2.78, 0.03, 1.48, 1, 6, function (p, i) { const z = p.getZ(i) / 0.74; p.setY(i, p.getY(i) + 0.11 * (1 - z * z)); }), 0, 1.8, 0);
    pen.add("shell", bent(0.03, 1.22, 1.3, 1, 10, function (p, i) { p.setX(i, p.getX(i) + 0.022 * Math.sin(p.getZ(i) * 24)); }), -1.3, 1.18, 0);
    for (const s of [-1, 1]) { pen.tube("steel", 0.02, 2.6, 0, 1.79, s * 0.68, 6, 0, Math.PI / 2); pen.cyl("shell", 0.055, 0.055, 2.5, 0, 1.72, s * 0.7, 8, 0, Math.PI / 2); for (const x of [-0.8, 0, 0.8]) pen.box("frame", 0.04, 0.13, 0.125, x, 1.725, s * 0.7);
      for (const y of [0.66, 0.8]) pen.tube("steel", 0.014, 2.6, 0, y, s * 0.66, 5, 0, Math.PI / 2); }
    for (let i = 0; i < 5; i++) suitcase(pen, BAGS[(i + seed) % 4], -0.9 + i * 0.45, 0.54, (i % 2 ? 0.25 : -0.22), Math.PI / 2 + (i % 2 ? 0.1 : -0.12), i % 3 === 0, 1);
    if (ctx) pen.solid(ctx, 0, 0, 2.7, 1.4, 0, 1.85);
  }

  /* ---- CAR HIRE: n counters in a row against a wall. frame: +z = the public ---- */
  function* hireDesks(pen, ctx, signs, n) {
    const W = n * 2.6;
    pen.tbox("wall", W + 0.3, 2.7, 0.12, 0, 1.35, 0.06);                      // the back panel on the wall
    signs.put(pen, "CAR HIRE", 0, 2.42, 0.13, 3.0, 0);
    for (let i = 0; i < n; i++) { yield* rest();
      const x = (i - (n - 1) / 2) * 2.6;
      pen.push(x, 0, 1.55);
      pen.box("frame", 2.2, 0.08, 0.5, 0, 0.04, 0);
      pen.box("lam", 2.3, 0.98, 0.04, 0, 0.57, 0.28);
      for (const s of [-1, 1]) pen.box("lam", 0.04, 0.98, 0.6, s * 1.13, 0.57, 0);
      pen.box("stone", 2.4, 0.04, 0.36, 0, 1.08, 0.18);
      pen.box("wood", 2.22, 0.03, 0.5, 0, 0.765, -0.2);
      monitor(pen, -0.5, 0.78, -0.2, Math.PI, 0.46);
      pen.box("frame", 0.42, 0.02, 0.15, -0.5, 0.79, -0.38);
      pen.box("pale", 0.3, 0.2, 0.34, 0.6, 0.88, -0.2);                       // contract printer
      pen.box("steel", 0.22, 0.3, 0.1, 0.9, 1.25, 0.2);                       // leaflet rack on the shelf
      pen.pop();
      pen.box("steel", 0.5, 0.6, 0.1, x + 0.7, 1.5, 0.17);                    // the key cabinet on the back panel
      pen.box("frame", 0.02, 0.5, 0.012, x + 0.7, 1.5, 0.226);
      pen.add("fids", new THREE.BoxGeometry(0.9, 0.5, 0.02), x - 0.5, 1.7, 0.13);
      pen.box("frame", 0.98, 0.58, 0.03, x - 0.5, 1.7, 0.115);
      stool(pen, x - 0.3, 0.9, 0.66);
      if (i < n - 1) pen.box("lam", 0.05, 1.5, 1.2, x + 1.3, 0.75, 1.2);      // the divider between firms
      pen.solid(ctx, x, 1.55, 2.3, 0.66, 0, 1.1);
    }
    pen.solid(ctx, 0, 0.06, W + 0.3, 0.2, 0, 2.7);
    return { W: W };
  }

  /* ---- CAFE ----
     frame: origin = the middle of its back wall line, +z = the customers.
     A back room behind the wall (a real door), the back bar on the wall,
     the staff aisle, the counter with its machine and display case, and
     tables out front. */
  function cafeTable(pen, ctx, x, z) {
    pen.cyl("frame", 0.24, 0.26, 0.03, x, 0.015, z, 14);
    pen.cyl("steel", 0.035, 0.035, 0.7, x, 0.37, z, 8);
    pen.cyl("wood", 0.38, 0.38, 0.035, x, 0.735, z, 18);
    for (let k = 0; k < 2; k++) {
      const a = k * Math.PI + 0.5, cx = x + Math.sin(a) * 0.68, cz = z + Math.cos(a) * 0.68;
      pen.push(cx, 0, cz, a + Math.PI);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) pen.cyl("steel", 0.013, 0.013, sz < 0 ? 0.82 : 0.44, sx * 0.17, sz < 0 ? 0.41 : 0.22, sz * 0.17, 5);
      pen.box("wood", 0.4, 0.03, 0.4, 0, 0.455, 0);
      pen.box("wood", 0.38, 0.2, 0.025, 0, 0.72, -0.175);
      pen.pop();
    }
    if (ctx) pen.solid(ctx, x, z, 0.5, 0.5, 0, 0.75);
  }
  function* cafe(pen, ctx, signs, o) {
    const W = o.w || 9, roomD = o.room == null ? 2.6 : o.room, H = 2.9;
    // the back wall with a real door ONLY when there is a store room behind it
    yield* rest(); if (roomD > 0) {
      const liveDoor = ctx && ctx.toW ? { root: o.root || ctx.F, toWorld: ctx.toW, free: true, id: "cafe-staff", label: "Staff Room" } : null;
      wall(pen, ctx, -W / 2, W / 2, H, 0.15, [{ a: W / 2 - 1.5, b: W / 2 - 0.5, y0: 0, y1: 2.16, solid: !liveDoor }]);
      staffDoor(pen, signs, W / 2 - 1.0, 0.95, "STAFF", false, liveDoor);
    } else {
      wall(pen, ctx, -W / 2, W / 2, H, 0.15, []);
    }
    if (roomD > 0) {
      pen.push(0, 0, -roomD); wall(pen, ctx, -W / 2, W / 2, H, 0.15); pen.pop();
      for (const s of [-1, 1]) { pen.push(s * (W / 2 - 0.075), 0, -roomD / 2, Math.PI / 2); wall(pen, ctx, -roomD / 2, roomD / 2, H, 0.15); pen.pop(); }
      pen.tbox("wall", W, 0.12, roomD + 0.15, 0, H + 0.06, -roomD / 2);       // its lid
    }
    // the back bar: under-counter fridges, a worktop, shelves of cups, the menu overhead
    yield* rest(); const BW = W - 2.4, bx = -1.0;
    pen.box("steel", BW, 0.84, 0.62, bx, 0.48, 0.39);
    pen.box("frame", BW - 0.04, 0.06, 0.56, bx, 0.03, 0.38);
    pen.box("stone", BW + 0.04, 0.04, 0.68, bx, 0.92, 0.41);
    for (let x = -BW / 2 + 0.45; x < BW / 2 - 0.2; x += 0.9) { yield* rest();
      pen.box("frame", 0.012, 0.76, 0.012, bx + x - 0.45, 0.48, 0.705);       // door joints
      pen.box("steel", 0.03, 0.3, 0.03, bx + x - 0.1, 0.6, 0.725);            // handles
    }
    for (const y of [1.45, 1.8]) { yield* rest();
      pen.box("wood", BW, 0.03, 0.26, bx, y, 0.2);
      if (!LITE) for (let x = -BW / 2 + 0.2; x < BW / 2 - 0.1; x += 0.3) pen.cyl("white", 0.04, 0.03, 0.09, bx + x, y + 0.06, 0.2, 6);
    }
    pen.box("steel", 0.5, 0.5, 0.45, bx - BW / 2 + 0.5, 1.19, 0.38);          // the oven
    pen.box("frame", 0.4, 0.3, 0.012, bx - BW / 2 + 0.5, 1.21, 0.61);
    pen.cyl("steel", 0.14, 0.14, 0.4, bx + BW / 2 - 0.4, 1.14, 0.4, 12);      // the hot water urn
    pen.cyl("frame", 0.015, 0.015, 0.1, bx + BW / 2 - 0.4, 1.02, 0.56, 5, Math.PI / 2);
    for (let i = 0; i < 3; i++) { yield* rest();
      const x = bx + (i - 1) * (BW / 3);
      pen.box("frame", BW / 3 - 0.12, 0.62, 0.05, x, 2.42, 0.11);
      pen.add("menu", new THREE.BoxGeometry(BW / 3 - 0.2, 0.54, 0.012), x, 2.42, 0.141);
    }
    // the counter out front, 1.25 m of staff aisle behind it
    yield* rest(); const cz = 2.3, CW = W - 1.6, ccx = -0.8;
    pen.box("frame", CW - 0.08, 0.08, 0.6, ccx, 0.04, cz);
    pen.box("wood", CW, 0.92, 0.05, ccx, 0.54, cz + 0.33);
    pen.box("wood", 0.05, 0.92, 0.7, ccx - CW / 2 + 0.025, 0.54, cz);
    pen.box("wood", 0.05, 0.92, 0.7, ccx + CW / 2 - 0.025, 0.54, cz);
    pen.box("stone", CW + 0.1, 0.04, 0.8, ccx, 1.02, cz + 0.02);
    pen.box("steel", CW - 0.1, 0.03, 0.6, ccx, 0.5, cz - 0.04);               // the shelf under it
    // the espresso machine: body on feet, group heads, the cup rail, the steam wand
    yield* rest(); const mx = ccx - CW / 2 + 1.1;
    pen.push(mx, 1.04, cz - 0.08, Math.PI);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) pen.cyl("frame", 0.025, 0.025, 0.05, sx * 0.36, 0.025, sz * 0.2, 6);
    pen.box("steel", 0.84, 0.36, 0.5, 0, 0.23, 0);
    pen.box("frame", 0.84, 0.1, 0.3, 0, 0.36, 0.14);
    pen.box("steel", 0.8, 0.02, 0.4, 0, 0.42, -0.04);
    for (const sx of [-1, 1]) pen.box("steel", 0.02, 0.06, 0.4, sx * 0.4, 0.45, -0.04);
    pen.box("steel", 0.8, 0.06, 0.02, 0, 0.45, -0.24);
    for (const gx of [-0.2, 0.2]) { yield* rest();
      pen.cyl("steel", 0.045, 0.045, 0.06, gx, 0.24, 0.27, 8);
      pen.cyl("frame", 0.012, 0.012, 0.16, gx, 0.2, 0.35, 5, Math.PI / 2);
      pen.cyl("white", 0.035, 0.028, 0.06, gx, 0.085, 0.27, 7);
    }
    pen.box("steel", 0.6, 0.02, 0.16, 0, 0.05, 0.27);
    pen.cyl("steel", 0.008, 0.008, 0.2, 0.38, 0.16, 0.24, 5, 0.3);
    for (let i = 0; i < 5; i++) pen.cyl("white", 0.04, 0.03, 0.07, -0.3 + i * 0.15, 0.47, -0.04, 7);
    pen.pop();
    pen.cyl("steel", 0.07, 0.09, 0.26, mx + 0.75, 1.17, cz - 0.1, 8);         // the grinder
    pen.cyl("glass", 0.08, 0.05, 0.16, mx + 0.75, 1.38, cz - 0.1, 8);
    // the till
    yield* rest(); monitor(pen, ccx + 0.4, 1.04, cz - 0.05, Math.PI, 0.34);
    pen.box("frame", 0.4, 0.1, 0.4, ccx + 0.4, 0.99, cz - 0.1);
    pen.box("frame", 0.1, 0.03, 0.16, ccx + 0.75, 1.07, cz + 0.2, 0, 0.3);    // card reader
    // the display case at the far end: glass on a steel frame, two shelves of plates
    yield* rest(); const dx = ccx + CW / 2 - 1.0;
    pen.box("glass", 1.5, 0.5, 0.012, dx, 1.3, cz + 0.36);
    pen.box("glass", 1.5, 0.012, 0.5, dx, 1.55, cz + 0.11);
    for (const s of [-1, 1]) { pen.box("glass", 0.012, 0.5, 0.5, dx + s * 0.75, 1.3, cz + 0.11); pen.box("steel", 0.02, 0.52, 0.02, dx + s * 0.75, 1.3, cz + 0.36); }
    pen.box("steel", 1.5, 0.02, 0.02, dx, 1.555, cz + 0.36);
    pen.box("steel", 1.46, 0.012, 0.42, dx, 1.3, cz + 0.11);
    for (let i = 0; i < 5; i++) for (const y of [1.045, 1.31]) { yield* rest();
      pen.cyl("white", 0.1, 0.07, 0.012, dx - 0.56 + i * 0.28, y, cz + 0.11, 8);
      pen.cyl("wood", 0.055, 0.05, 0.035 + (i % 2) * 0.02, dx - 0.56 + i * 0.28, y + 0.03, cz + 0.11, 6);
    }
    // the fascia over the counter on its two posts, with the name
    yield* rest(); for (const s of [-1, 1]) pen.box("frame", 0.08, H, 0.08, ccx + s * (CW / 2 + 0.2), H / 2, cz + 0.36);
    pen.box("frame", CW + 0.5, 0.5, 0.1, ccx, H - 0.25, cz + 0.36);
    signs.put(pen, o.name || "CAFE", ccx, H - 0.25, cz + 0.41, 3.2, 0, true);
    pen.box("lit", CW - 0.4, 0.02, 0.1, ccx, H - 0.52, cz + 0.2);
    // the staff way in at the open end, with a half gate
    yield* rest(); pen.box("wood", 0.04, 0.9, 0.7, W / 2 - 0.7, 0.5, cz - 0.5, 0.25);
    pen.solid(ctx, bx, 0.39, BW, 0.7, 0, 1.0);
    pen.solid(ctx, ccx, cz, CW, 0.8, 0, 1.1);
    // tables out front
    yield* rest(); const nt = Math.max(2, Math.floor(W / 2.6));
    for (let i = 0; i < nt; i++) cafeTable(pen, ctx, -W / 2 + 1.4 + i * ((W - 2.8) / Math.max(1, nt - 1)), cz + 2.6 + (i % 2) * 1.5);
  }

  /* ---- PUBLIC TOILETS ----
     frame: origin = the middle of the front wall line, +z = out to the
     hall, the rooms run back to -D. Two rooms behind one front wall; each
     has a doorway with a baffle, three cubicles and a row of basins. */
  function* toilets(pen, ctx, signs, o) {
    const W = o.w || 9, D = o.d || 6, H = o.h || 2.8, T = 0.15;
    const doors = [{ a: -W / 4 - 0.55, b: -W / 4 + 0.55, y0: 0, y1: 2.2 }, { a: W / 4 - 0.55, b: W / 4 + 0.55, y0: 0, y1: 2.2 }];
    if (!o.noFront) wall(pen, ctx, -W / 2, W / 2, H, T, doors);
    pen.push(0, 0, -D); wall(pen, ctx, -W / 2, W / 2, H, T, null); pen.pop();
    for (const x of [-W / 2 + T / 2, 0, W / 2 - T / 2]) { pen.push(x, 0, -D / 2, Math.PI / 2); wall(pen, ctx, -D / 2, D / 2, H, T, null, "tile"); pen.pop(); }
    if (o.lid) pen.tbox("wall", W + 0.1, 0.14, D + 0.2, 0, H + 0.07, -D / 2);
    pen.box("floor", W - 0.2, 0.012, D - 0.1, 0, 0.006, -D / 2);
    for (let r = 0; r < 2; r++) { yield* rest();
      const s = r ? 1 : -1, cx = s * W / 4, hw = W / 4 - T;
      pen.push(cx, 0, 0);
      for (const sx of [-1, 1]) pen.box("frame", 0.07, 2.2, 0.2, sx * 0.565, 1.1, 0);        // (2 cm into the opening, not in its reveal)
      pen.box("frame", 1.2, 0.05, 0.2, 0, 2.22, 0);
      signs.put(pen, r ? "WOMEN" : "MEN", 0, 2.48, 0.19, 0.9, 0);
      // the baffle: you turn round it, nobody sees in
      pen.tbox("tile", 1.7, H - 0.5, 0.1, -s * 0.25, (H - 0.5) / 2, -1.6);
      pen.solid(ctx, -s * 0.25, -1.6, 1.7, 0.2, 0, H - 0.5);
      // cubicles along the back wall: partitions on feet, doors, pans
      const cw = (2 * hw) / 3;
      for (let i = 0; i < 3; i++) { yield* rest();
        const x = -hw + cw * (i + 0.5);
        if (i > 0) {
          pen.box("lam", 0.03, 1.85, 1.5, x - cw / 2, 1.08, -D + 0.85);
          pen.box("steel", 0.03, 0.15, 0.03, x - cw / 2, 0.075, -D + 1.55);
        }
        pen.box("lam", 0.2, 1.85, 0.03, x - cw / 2 + 0.1 + (i === 0 ? 0.02 : 0), 1.08, -D + 1.6);   // the pilaster
        pen.box("door", cw - 0.26, 1.7, 0.03, x + 0.08, 1.05, -D + 1.6);
        pen.cyl("steel", 0.02, 0.02, 0.02, x + cw / 2 - 0.2, 1.05, -D + 1.625, 6, Math.PI / 2);
        pen.box("steel", cw - 0.05, 0.04, 0.04, x, 2.03, -D + 1.6);           // the head rail
        // the pan: bowl, seat, cistern, flush plate
        pen.cyl("white", 0.19, 0.14, 0.38, x, 0.2, -D + 0.52, 12);
        pen.cyl("white", 0.21, 0.2, 0.03, x, 0.41, -D + 0.52, 12);
        pen.box("white", 0.4, 0.42, 0.18, x, 0.62, -D + 0.17);
        pen.box("steel", 0.14, 0.08, 0.01, x, 0.92, -D + 0.265);
        pen.box("steel", 0.14, 0.11, 0.11, x + 0.3, 0.75, -D + 0.5);          // the roll holder on the partition side
      }
      pen.solid(ctx, 0, -D + 1.6, 2 * hw, 0.12, 0, 2.0);
      // basins on a vanity along the side wall nearest the middle, mirror over them
      const vx = -s * (hw - 0.3);
      pen.box("stone", 0.56, 0.05, 2.4, vx, 0.86, -2.9);
      pen.box("lam", 0.5, 0.3, 2.36, vx, 0.69, -2.9);
      for (const bz of [-3.6, -2.9, -2.2]) { yield* rest();
        pen.cyl("white", 0.17, 0.12, 0.1, vx, 0.855, bz, 12);
        pen.cyl("steel", 0.012, 0.012, 0.16, vx - s * 0.2, 0.96, bz, 5);
        pen.cyl("steel", 0.01, 0.01, 0.12, vx - s * 0.15, 1.035, bz, 5, 0, Math.PI / 2);
      }
      pen.box("steel", 0.012, 0.9, 2.3, -s * (hw - 0.02), 1.55, -2.9);        // the mirror
      pen.box("lit", 0.03, 0.05, 2.3, -s * (hw - 0.04), 2.06, -2.9);
      pen.box("pale", 0.24, 0.3, 0.16, s * (hw - 0.1), 1.2, -2.0, s > 0 ? 0 : 0);   // hand dryer on the outer wall
      pen.cyl("steel", 0.15, 0.13, 0.5, s * (hw - 0.3), 0.25, -0.5, 10);      // the bin by the door
      pen.solid(ctx, vx, -2.9, 0.6, 2.4, 0, 0.9);
      pen.box("lit", 1.0, 0.02, 0.2, 0, H - 0.02, -D / 2);
      pen.pop();
    }
  }

  /* ---- THE APRON FACE OF A BAGGAGE HALL ----
     frame: the wall runs along x on the glass line, +z = inside. Profiled
     cladding on a concrete plinth. ops: [{ a, b, y0, y1, roller }]: a roller
     door standing open (guides, the rolled curtain in its box, bollards
     outside) or a plain hatch for a belt. */
  function claddingFace(pen, ctx, xa, xb, h, ops) {
    let x = xa;
    const piece = function (a, b, y0, y1) {
      if (b - a < 0.05 || y1 - y0 < 0.05) return;
      if (y0 < 0.5) pen.tbox("conc", b - a, Math.min(0.5, y1) - y0, 0.3, (a + b) / 2, (y0 + Math.min(0.5, y1)) / 2, 0);
      if (y1 > 0.5) pen.tbox("clad", b - a, y1 - Math.max(0.5, y0), 0.22, (a + b) / 2, (y1 + Math.max(0.5, y0)) / 2, 0);
      pen.solid(ctx, (a + b) / 2, 0, b - a, 0.35, y0, y1);
    };
    for (const o of ops.slice().sort(function (p, q) { return p.a - q.a; })) {
      piece(x, o.a, 0, h);
      piece(o.a, o.b, 0, o.y0);
      piece(o.a, o.b, o.y1, h);
      if (o.roller) {
        for (const s of [-1, 1]) {
          const ex = s < 0 ? o.a : o.b;
          pen.box("steel", 0.1, o.y1, 0.14, ex - s * 0.05, o.y1 / 2, 0.16);
          pen.cyl("yellow", 0.09, 0.09, 1.0, ex + s * 0.3, 0.5, -0.8, 8);
          pen.cyl("frame", 0.1, 0.1, 0.06, ex + s * 0.3, 0.25, -0.8, 8);
        }
        pen.box("steel", o.b - o.a + 0.3, 0.45, 0.45, (o.a + o.b) / 2, o.y1 + 0.22, 0.34);
        for (let i = 0; i < 4; i++) pen.box("steel", o.b - o.a - 0.14, 0.09, 0.03, (o.a + o.b) / 2, o.y1 - 0.05 - i * 0.1, 0.16);
        pen.box("yellow", o.b - o.a - 0.14, 0.05, 0.05, (o.a + o.b) / 2, o.y1 - 0.47, 0.16);
      }
      x = o.b;
    }
    piece(x, xb, 0, h);
  }

  /* ---- SELF CHECK-IN: n kiosks a side, back to back. frame: +z / -z = the users ---- */
  function* kioskBank(pen, ctx, signs, n) {
    for (const f of [1, -1]) for (let i = 0; i < n; i++) { yield* rest();
      pen.push((i - (n - 1) / 2) * 0.95, 0, f * 0.2, f > 0 ? 0 : Math.PI);
      pen.box("frame", 0.5, 0.03, 0.42, 0, 0.015, 0.02);
      pen.box("pale", 0.42, 1.12, 0.22, 0, 0.59, -0.04);
      pen.box("frame", 0.46, 0.38, 0.07, 0, 1.3, 0.04, 0, -0.35);
      pen.screen("login", 0.4, 0.32, 0.008, 0, 1.313, 0.076, 0, -0.35);
      pen.box("frame", 0.3, 0.03, 0.15, 0, 0.98, 0.14);                       // the passport shelf
      pen.box("frame", 0.22, 0.02, 0.02, 0, 0.8, 0.075);                      // where the pass comes out
      pen.box("frame", 0.07, 0.11, 0.03, 0.15, 0.62, 0.075);                  // card reader
      pen.pop();
    }
    const W = n * 0.95;
    for (const s of [-1, 1]) pen.box("steel", 0.07, 2.4, 0.07, s * (W / 2 + 0.1), 1.2, 0);
    pen.box("frame", W + 0.34, 0.34, 0.1, 0, 2.3, 0);
    signs.put(pen, "SELF CHECK-IN", 0, 2.3, 0.035, 2.4, 0, true);
    signs.put(pen, "SELF CHECK-IN", 0, 2.3, -0.035, 2.4, Math.PI, true);
    pen.solid(ctx, 0, 0, W + 0.3, 0.9, 0, 1.5);
  }

  /* ---- A DEPARTURE BOARD on a goalpost frame (frame: +z = its face) ---- */
  function flightBoard(pen, ctx, w, both) {
    for (const s of [-1, 1]) {
      pen.box("frame", 0.5, 0.04, 0.5, s * (w / 2 + 0.1), 0.02, 0);
      pen.box("steel", 0.14, 4.6, 0.14, s * (w / 2 + 0.1), 2.3, 0);
      pen.solid(ctx, s * (w / 2 + 0.1), 0, 0.3, 0.3, 0, 4.6);
    }
    pen.box("frame", w + 0.34, 2.0, 0.16, 0, 3.6, 0);
    pen.add("fids", new THREE.BoxGeometry(w, 1.8, 0.02), 0, 3.6, 0.085);
    if (both) pen.add("fids", new THREE.BoxGeometry(w, 1.8, 0.02), 0, 3.6, -0.085);
  }

  /* ---- A SIGN hung on two rods (frame: the sign's centre line on the floor, +z its face) ---- */
  function hungSign(pen, signs, text, w, y, yTop, both) {
    for (const s of [-1, 1]) pen.tube("steel", 0.012, Math.max(0.1, yTop - y - w / 16), s * (w / 2 - 0.2), (yTop + y + w / 16) / 2, 0, 5);
    signs.put(pen, text, 0, y, 0, w, 0);
    if (both) signs.put(pen, text, 0, y, 0, w, Math.PI, true);
  }

  /* a glazed screen between posts (frame: along x at z = 0). The glass is the
     city's breakable glass when the terminal has it. */
  function glassScreen(pen, ctx, G, xa, xb, h) {
    if (xb - xa < 0.15) return;
    const a = pen.pt(xa, 0, 0), b = pen.pt(xb, 0, 0);
    const along = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]);
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (const x of [xa, xb]) pen.box("steel", 0.06, h + 0.08, 0.06, x, (h + 0.08) / 2, 0);
    pen.box("steel", xb - xa, 0.05, 0.06, (xa + xb) / 2, h + 0.06, 0);
    pen.box("steel", xb - xa, 0.08, 0.06, (xa + xb) / 2, 0.04, 0);
    if (ctx.glass) {
      ctx.glass(G, (a[0] + b[0]) / 2, a[1] + 0.08 + (h - 0.08) / 2, (a[2] + b[2]) / 2, along ? len : 0.05, h - 0.1, along ? 0.05 : len, { solid: true, maxBayW: 2.4, maxBayH: 3.3 });
    } else {
      pen.box("glass", xb - xa, h - 0.1, 0.03, (xa + xb) / 2, 0.08 + (h - 0.08) / 2, 0);
      pen.solid(ctx, (xa + xb) / 2, 0, xb - xa, 0.2, 0, h);
    }
  }

  /* ==============================================================
     FIT OUT A TERMINAL.
     o: { pl (P.terminalPlan), ctx (the kit's terminal context), G (the
          terminal's group), root, ySof(z) (the roof's underside),
          gates: [{ x, num }] }
     returns { posts } : staff posts in terminal-local metres
     ============================================================== */
  P.fitTerminal = parts(function* (o) {
    const pl = o.pl, ctx = o.ctx, G = o.G, root = o.root;
    const x0 = pl.x0, x1 = pl.x1, z0 = pl.z0, zb = pl.zb, two = pl.two, MY = pl.mezzY;
    const core = pl.core, arr = pl.arr, sec = pl.sec, mu = pl.mu, hall = pl.hall;
    const B = {}, pen = Pen(B), signs = Signs(), posts = [];
    LITE = CBZ.deviceClass === "phone";
    const GY = 0.08;                                   // the ground floor's finished top
    const UY = two ? MY + 0.06 : GY;                   // the airside floor
    const GH = two ? MY - 0.44 - GY : 3.2;             // a ground-floor partition, floor to slab
    const cush = (CBZ.propSeatHeight ? +CBZ.propSeatHeight("waiting") : 0) || 0.44;
    function ground(x, z, ry) { return pen.push(x, GY, z, ry); }
    function upper(x, z, ry) { return pen.push(x, UY, z, ry); }

    /* ---- 1. THE BACK WALL: the public hall in front, staff and bags behind ---- */
    const liveStaff = ctx && ctx.toW ? { root: ctx.F || G, toWorld: ctx.toW, free: true, id: "term-staff", label: "Baggage Hall" } : null;
    { yield* rest();
      const ops = [];
      for (const s of pl.islands) { yield* rest();
        ops.push({ a: s.x - 0.5, b: s.x + 0.5, y0: 0.14, y1: 0.92, solid: true, belt: true });
        for (const sg of [-1, 1]) ops.push({ a: s.x + sg * 1.05 - 0.5, b: s.x + sg * 1.05 + 0.5, y0: 0, y1: 2.16, solid: !liveStaff, door: "STAFF ONLY" });
      }
      const ph = Math.min(2.9, GH - 0.5);
      for (const p of arr.portals) ops.push({ a: p[0], b: p[1], y0: 0, y1: ph, portal: true });
      if (two) {
        for (const sg of [-1, 1]) ops.push({ a: pl.wc.x + sg * pl.wc.w / 4 - 0.55, b: pl.wc.x + sg * pl.wc.w / 4 + 0.55, y0: 0, y1: 2.2 });
      } else {
        ops.push({ a: sec.x0, b: sec.x1, y0: 0, y1: GH });     // the checkpoint passes through the wall
        // west of the first pier one looks through it: where the bags go
        const wa = x0 + 2, wb = pl.islands[0].x - 5; if (wb - wa > 4) ops.push({ a: wa, b: wb, y0: 0.88, y1: 2.82, solid: !ctx.glass, window: true });
      }
      ground(0, zb);
      wall(pen, ctx, x0 + 0.2, x1 - 0.2, GH, 0.3, ops);
      for (const op of ops) { yield* rest();
        const m = (op.a + op.b) / 2;
        if (op.door) staffDoor(pen, signs, m, 0.96, op.door, false, liveStaff);
        else if (op.window) {
          const p = pen.pt(m, (op.y0 + op.y1) / 2, 0);
          if (ctx.glass) ctx.glass(G, p[0], p[1], p[2], op.b - op.a, op.y1 - op.y0, 0.05, { solid: true, maxBayW: 2.2 });
          else pen.box("glass", op.b - op.a, op.y1 - op.y0, 0.03, m, (op.y0 + op.y1) / 2, 0);
          for (const y of [op.y0, op.y1]) pen.box("frame", op.b - op.a + 0.1, 0.07, 0.38, m, y, 0);
          const n = Math.max(2, Math.round((op.b - op.a) / 2.2)); for (let i = 0; i <= n; i++) pen.box("frame", 0.06, op.y1 - op.y0, 0.36, op.a + (op.b - op.a) * i / n, (op.y0 + op.y1) / 2, 0);
        }
        else if (op.belt) { pen.push(m, 0, 0); hatch(pen, op.b - op.a, op.y0, op.y1); pen.pop(); }
        else if (op.portal) {
          for (const s of [-1, 1]) pen.box("steel", 0.12, ph, 0.4, m + s * (op.b - op.a) / 2, ph / 2, 0);
          pen.box("steel", op.b - op.a + 0.24, 0.14, 0.4, m, ph + 0.05, 0);      // (2 cm under the wall it holds)
          signs.put(pen, "ARRIVALS", m, ph + 0.34, 0.17, 3.2, 0);
          signs.put(pen, "EXIT", m, ph + 0.34, -0.17, 2.4, Math.PI);
        }
      }
      pen.pop();
    }

    /* ---- THE LONG WALLS. Between two piers the next flights, where whoever stands in line looks; and at both ends of the hall the
       country one flies over, painted on the wall. ---- */
    for (let i = 1; i < pl.islands.length; i++) { yield* rest();
      ground((pl.islands[i - 1].x + pl.islands[i].x) / 2, zb + 0.17);
      const w = Math.min(4.8, pl.islands[i].x - pl.islands[i - 1].x - 12);
      if (w > 2) { pen.box("frame", w + 0.2, w / 2.56 + 0.2, 0.08, 0, 1.95, 0.02); pen.add("fids", new THREE.BoxGeometry(w, w / 2.56, 0.02), 0, 1.95, 0.075); }
      pen.pop();
    }
    { yield* rest();
      const mid = z0 + pl.D * 0.5, za = Math.max(zb + 1, mid + 1.6), zc = pl.z1 - 1.4, w = zc - za;
      if (w > 5) for (const s of [0, 1]) { yield* rest();
        const h = Math.min(5.2, w * 0.36), q = new THREE.PlaneGeometry(w, h), uv = q.attributes.uv; if (s) for (let k = 0; k < uv.count; k++) uv.setX(k, 1 - uv.getX(k));
        pen.push(s ? x1 - 0.27 : x0 + 0.27, 0, (za + zc) / 2, s ? -Math.PI / 2 : Math.PI / 2);
        pen.add("mural", q, 0, 1.3 + h / 2, 0.03);
        for (const y of [1.3, 1.3 + h]) pen.box("frame", w + 0.16, 0.08, 0.07, 0, y, 0.02); for (const e of [-1, 1]) pen.box("frame", 0.08, h, 0.07, e * w / 2, 1.3 + h / 2, 0.02);
        pen.pop();
      }
    }

    /* ---- 2. CHECK-IN: piers off the wall, their belts through it; kiosks by the core ---- */
    for (let i = 0; i < pl.islands.length; i++) { yield* rest();
      const s = pl.islands[i];
      ground(s.x, s.z0);
      yield* checkinPier(pen, ctx, signs, s.positions, String.fromCharCode(65 + i), i * 3);
      pen.pop();
      for (const sg of [-1, 1]) {
        posts.push({ lx: s.x + sg * 1.05, lz: s.z0 + CK.first + (s.positions - 1) * CK.pitch, face: sg > 0 ? Math.PI / 2 : -Math.PI / 2, id: "ck" + i + (sg > 0 ? "e" : "w") });
      }
    }
    ground(hall.kioskX, zb + 5.4);
    yield* kioskBank(pen, ctx, signs, 4);
    pen.pop();

    /* ---- 3. THE BAGGAGE HALL behind check-in (staff only) ---- */
    { yield* rest();
      const zs = zb - 2.6, last = pl.islands[pl.islands.length - 1];
      const xa = pl.islands[0].x - 1.2, xe = Math.min(mu.x1 - 6, last.x + 9);
      // each pier's belt runs on in and tips onto the sorting belt along the wall
      for (const s of pl.islands) { yield* rest();
        ground(s.x, zb);
        pen.box("rubber", 0.78, 0.03, 2.1, 0, 0.445, -1.2);
        for (const sg of [-1, 1]) pen.box("steel", 0.05, 0.2, 2.1, sg * 0.42, 0.4, -1.2);
        for (const sg of [-1, 1]) pen.box("steel", 0.05, 0.32, 0.05, sg * 0.42, 0.16, -1.3);
        pen.pop();
      }
      ground((xa + xe) / 2, zs);
      pen.box("rubber", xe - xa, 0.03, 0.8, 0, 0.36, 0);
      for (const sg of [-1, 1]) pen.box("steel", xe - xa, 0.24, 0.05, 0, 0.3, sg * 0.43);
      for (let x = -(xe - xa) / 2 + 0.6; x < (xe - xa) / 2; x += 2.2) for (const sg of [-1, 1]) pen.box("steel", 0.05, 0.2, 0.05, x, 0.1, sg * 0.43);
      pen.solid(ctx, 0, 0, xe - xa, 0.95, 0, 0.6);
      pen.pop();
      // the make-up carousel beside it, a slide from the belt down to its plates
      const mc = { l: 13, w: 3.4 }, mcx = xe - 3, mcz = zs - 0.6 - mc.w / 2;
      ground(mcx, mcz);
      {
        const R = mc.w / 2, S = mc.l - mc.w, outer = stadium(S, R, 10), inner = stadium(S, R - 0.95, 10);
        pen.add("plates", flatRing(outer, inner, 0.3, 0.3));
        pen.add("steel", P.loft(outer, 0, outer, 0.3, 1));
        pen.add("steel", P.loft(inner, 0, inner, 0.3, 1, true));
        pen.solid(ctx, 0, 0, mc.l, mc.w, 0, 0.5);
        for (let i = 0; i < (LITE ? 2 : 5); i++) suitcase(pen, BAGS[i % 4], -S / 2 + i * (S / 4), 0.31, (i % 2 ? 1 : -1) * (R - 0.48), Math.PI / 2 + i, true, 1);
      }
      pen.pop();
      ground(xe - 1.0, zs - 0.43);
      pen.box("steel", 0.9, 0.03, 0.7, 0, 0.33, -0.3, 0, -0.12);
      for (const sg of [-1, 1]) pen.box("steel", 0.03, 0.14, 0.7, sg * 0.45, 0.38, -0.3, 0, -0.12);
      pen.pop();
      // bag carts hitched in a train along the apron wall, between the doors
      for (let i = 0; i < 3; i++) { yield* rest();
        ground(pl.muDoors[0] + 6 + i * 3.6, mu.z0 + 2.4);
        bagCart(pen, ctx, i * 2);
        pen.pop();
      }
      for (let i = 0; i < 2; i++) { yield* rest();
        ground(pl.muDoors[1] + 6 + i * 3.6, mu.z0 + 2.4);
        bagCart(pen, ctx, i * 2 + 1);
        pen.pop();
      }
      // the supervisor's booth against the core wall: glazed above a dado, a desk, a screen
      ground(mu.x1 - 1.9, zb - 6.5, -Math.PI / 2);
      wall(pen, ctx, -1.8, 1.8, 1.0, 0.1, [{ a: 0.7, b: 1.6, y0: 0, y1: 1.0 }]);
      const glassAt = pen.pt(-0.55, 1.6, 0);
      if (ctx.glass) ctx.glass(G, glassAt[0], glassAt[1], glassAt[2], 2.5, 1.2, 0.05, { localYaw: pen.yaw(), solid: true });
      else pen.box("glass", 2.5, 1.2, 0.03, -0.55, 1.6, 0);
      for (const x of [-1.8, 0.7, 1.6, 1.8]) pen.box("frame", 0.06, 2.3, 0.08, x, 1.15, 0);
      pen.box("frame", 3.66, 0.08, 0.1, 0, 2.3, 0);
      for (const sx of [-1.8, 1.8]) pen.box("wall", 0.1, 2.3, 3.0, sx, 1.15, -1.5);
      pen.tbox("wall", 3.7, 0.1, 3.1, 0, 2.38, -1.5);
      pen.box("wood", 2.2, 0.04, 0.7, -0.5, 0.75, -0.6);
      for (const lx of [-1.5, 0.5]) pen.box("frame", 0.05, 0.74, 0.6, lx, 0.37, -0.6);
      monitor(pen, -0.7, 0.77, -0.75, 0, 0.5);
      monitor(pen, -0.1, 0.77, -0.75, 0, 0.5);
      stool(pen, -0.4, -1.4, 0.5);
      pen.solid(ctx, -0.55, 0, 2.5, 0.2, ctx.glass ? 2.2 : 0, 2.3);
      pen.solid(ctx, -1.8, -1.5, 0.2, 3.0, 0, 2.3);
      pen.solid(ctx, 1.8, -1.5, 0.2, 3.0, 0, 2.3);
      pen.pop();
      if (!LITE) for (let i = 0; i < 6; i++) { yield* rest();
        ground(xa + 2 + i * ((xe - xa - 4) / 5), zs + (i % 2 ? 0.05 : -0.05));
        suitcase(pen, BAGS[(i + 1) % 4], 0, 0.375, 0, Math.PI / 2 + (i % 3) * 0.2, true, 0.95);
        pen.pop();
      }
      // the wall that closes the hall at the core, and its apron face
      ground(mu.x1 + 0.15, (mu.z0 + zb) / 2, Math.PI / 2);
      wall(pen, ctx, -(zb - mu.z0) / 2, (zb - mu.z0) / 2, GH, 0.3);
      pen.pop();
      for (let x = mu.x0 + 4; x < mu.x1 - 2; x += 9) { ground(x, (mu.z0 + zb) / 2); pen.box("lit", 1.4, 0.04, 0.16, 0, GH - 0.03, 0); pen.pop(); }
    }

    /* ---- 4. THE APRON FACE of the ground floor where it is not glass ---- */
    { yield* rest();
      const rd = function (x) { return { a: x - 2.1, b: x + 2.1, y0: 0, y1: Math.min(3.3, pl.airSolidH - 0.5), roller: true }; };
      ground(0, z0);
      if (two) {
        claddingFace(pen, ctx, pl.airSolid[0][0], pl.airSolid[0][1], pl.airSolidH - GY, pl.muDoors.concat(pl.bdDoors).map(rd));
      } else {
        const c = pl.carousels[0], fx = c.x + Math.min((c.l - c.w) / 2 - 0.4, 2.2);
        claddingFace(pen, ctx, pl.airSolid[0][0], pl.airSolid[0][1], pl.airSolidH - GY, pl.muDoors.map(rd));
        claddingFace(pen, ctx, pl.airSolid[1][0], pl.airSolid[1][1], pl.airSolidH - GY, [{ a: fx - 0.5, b: fx + 0.5, y0: 1.06, y1: 1.88 }]);
      }
      pen.pop();
    }

    /* ---- 5. RECLAIM ---- */
    { yield* rest();
      const zw = arr.zw != null ? arr.zw : z0 + 0.15;   // the wall the bags come through
      if (arr.zw != null) {
        // two levels: the break-down strip behind its own wall, a hatch for each feed, and a
        // staff door that stands open (the way through for crew, and off the apron)
        // HARNESS TRAP: the apron face used to be all glass a player could break to
        // get in from the airside spawn. It is a wall now, so this open door (and
        // the roller doors) is the walking way from the apron into the building.
        const ops = pl.carousels.map(function (c) { const fx = c.x + Math.min((c.l - c.w) / 2 - 0.4, 2.2); return { a: fx - 0.5, b: fx + 0.5, y0: 1.06, y1: 1.88, solid: true }; });
        const dx = arr.x1 - 4;
        ops.push({ a: dx - 0.5, b: dx + 0.5, y0: 0, y1: 2.16 });
        ground(0, arr.zw);
        wall(pen, ctx, arr.x0 - 0.3, x1 - 0.2, GH, 0.3, ops);
        staffDoor(pen, signs, dx, 0.96, "STAFF ONLY", true);
        pen.pop();
        for (let i = 0; i < pl.carousels.length; i++) { yield* rest();
          ground(pl.carousels[i].x - 4.5 + 5.6, z0 + 3.4);
          bagCart(pen, ctx, i * 3 + 1);
          pen.pop();
        }
        // the wall that closes reclaim at the core, with a real staff door in it
        const wl = zb - z0 - 0.3;
        ground(arr.x0 - 0.15, z0 + 0.3 + wl / 2, Math.PI / 2);
        wall(pen, ctx, -wl / 2, wl / 2, GH, 0.3, [{ a: wl / 2 - 3.2, b: wl / 2 - 2.2, y0: 0, y1: 2.16, solid: !liveStaff }]);
        staffDoor(pen, signs, wl / 2 - 2.7, 0.96, "STAFF ONLY", false, liveStaff ? Object.assign({}, liveStaff, { id: "term-plant", label: "Service Hall" }) : null);
        pen.pop();
      } else {
        // one level: reclaim is a room off the hall, walled from the lounge; the bags come through the outer wall
        const wl = zb - z0 - 0.3;
        ground(arr.x0, z0 + 0.3 + wl / 2, Math.PI / 2);
        wall(pen, ctx, -wl / 2, wl / 2, GH, 0.3);
        pen.pop();
      }
      for (let i = 0; i < pl.carousels.length; i++) { yield* rest();
        const c = pl.carousels[i];
        ground(c.x, c.z);
        yield* carousel(pen, ctx, signs, c, c.z - zw, i + 1, i * 2 + 1);
        pen.pop();
      }
      // trolleys by the ways out, benches along the wall between them
      ground(arr.portals[0][1] + 1.6, zb - 1.0); yield* trolleyBay(pen, ctx, LITE ? 5 : 9); pen.pop();
      if (arr.portals[1]) {
        ground(arr.portals[1][0] - 4.9, zb - 1.0); yield* trolleyBay(pen, ctx, LITE ? 5 : 9); pen.pop();
        for (let x = arr.portals[0][1] + 8; x < arr.portals[1][0] - 8; x += 3.2) {
          ground(x, zb - 0.6); slatBench(pen, 0, 0, 0, 2.2); pen.solid(ctx, 0, 0, 2.2, 0.45, 0, 0.5); pen.pop();
        }
      }
      ground((arr.portals[0][0] + arr.portals[0][1]) / 2, zb - 2.2);
      hungSign(pen, signs, "BAGGAGE RECLAIM", 4.0, GH - 0.45, GH, false);
      pen.pop();
    }

    /* ---- 6. THE LANDSIDE HALL, arrivals side: car hire, a cafe, somewhere to wait, the boards ---- */
    { yield* rest();
      ground(hall.hireX, zb + 0.15);
      yield* hireDesks(pen, ctx, signs, 3);
      pen.pop();
      ground(hall.cafeX, zb + 0.15 + 2.75);
      yield* cafe(pen, ctx, signs, { w: hall.cafeW, room: 2.6, name: "CAFE", root: ctx.F || G });
      pen.pop();
      for (const bx of hall.boards) { ground(bx, hall.boardZ); flightBoard(pen, ctx, 4.6, true); pen.pop(); }
      if (two) {
        // the gate floor's edge says what is under it and where the stair goes
        pen.push(0, 0, pl.zm - 0.2);
        signs.put(pen, "CHECK-IN", (pl.dep.x0 + pl.dep.x1) / 2, MY - 0.2, 0, 3.2, 0);
        signs.put(pen, "DEPARTURES  ALL GATES", pl.stair.x + 3.6, MY - 0.2, 0, 3.4, 0);
        signs.put(pen, "ARRIVALS", (arr.x0 + arr.x1) / 2, MY - 0.2, 0, 3.2, 0);
        pen.pop();
      } else {
        ground((pl.dep.x0 + pl.dep.x1) / 2, zb + 12.6);
        hungSign(pen, signs, "CHECK-IN", 3.2, 4.2, o.ySof(zb + 12.6) - GY, true);
        pen.pop();
      }
    }

    /* ---- 7. PUBLIC TOILETS ---- */
    if (two) {
      ground(pl.wc.x, zb);
      yield* toilets(pen, ctx, signs, { w: pl.wc.w, d: pl.wc.d, h: GH, noFront: true });
      signs.put(pen, "TOILETS", 0, GH - 0.3, 0.17, 2.0, 0);
      pen.pop();
    } else {
      ground(pl.wc.x, zb + 0.15 + pl.wc.d);
      yield* toilets(pen, ctx, signs, { w: pl.wc.w, d: pl.wc.d, h: 2.8, lid: true });
      signs.put(pen, "TOILETS", 0, 2.62, 0.09, 2.0, 0);
      pen.pop();
    }

    /* ---- 8. SECURITY: a walled checkpoint, one way through ---- */
    { yield* rest();
      const SY = two ? UY : GY, PH = 2.5, lanes = sec.lanes;
      // the side screens, from where you come in to the way out by the apron glass
      // (one level: the west side is the baggage hall's own wall)
      for (const sx of two ? [sec.x0, sec.x1] : [sec.x1]) { yield* rest();
        const za = sec.zOut, ze = two ? sec.zIn : zb;
        pen.push(sx, SY, (za + ze) / 2, Math.PI / 2);
        glassScreen(pen, ctx, G, -(ze - za) / 2, (ze - za) / 2, PH);
        pen.pop();
      }
      // the machine line: the lanes, and glass from lane to lane and out to the sides
      for (let i = 0; i < lanes.length; i++) { yield* rest();
        pen.push(lanes[i], SY, sec.zLine);
        yield* securityLane(pen, ctx, i);
        pen.pop();
        const a = lanes[i] + LANE.arch + 0.58, b = i + 1 < lanes.length ? lanes[i + 1] + LANE.xr - 0.52 : sec.x1;
        pen.push(0, SY, sec.zLine); glassScreen(pen, ctx, G, a, b, PH); pen.pop();
      }
      pen.push(0, SY, sec.zLine); glassScreen(pen, ctx, G, two ? sec.x0 : mu.x1 + 0.3, lanes[0] + LANE.xr - 0.52, PH); pen.pop();
      // the queue in front of it, and what it is called
      const qz0 = sec.zLine + 1.35 + LANE.bed + 0.5, qz1 = Math.min(sec.zIn - 2.4, qz0 + 3.2);
      const qa = lanes[0] - 2.2, qe = lanes[lanes.length - 1] + 2.2;
      pen.push(0, SY, 0);
      if (qz1 - qz0 > 1.2) {
        const rows = Math.max(1, Math.floor((qz1 - qz0) / 1.3));
        for (let r = 0; r <= rows; r++) { yield* rest();
          const z = qz0 + (qz1 - qz0) * r / rows;
          stanchions(pen, [[qa + (r % 2 ? 1.6 : 0), z], [qe - (r % 2 ? 0 : 1.6), z]], 2.4);
        }
      }
      pen.pop();
      pen.push((sec.x0 + sec.x1) / 2, SY, sec.zLine + 1.25);
      hungSign(pen, signs, "SECURITY  BOARDING PASS READY", 6.4, 3.3, o.ySof(sec.zLine + 1.25) - SY, false);
      pen.pop();
      // benches to put your shoes back on, past the machines
      for (const sx of two ? [sec.x0 + 0.9, sec.x1 - 0.9] : [sec.x1 - 0.9]) { yield* rest();
        pen.push(sx, SY, sec.zLine - 3.2, Math.PI / 2);
        slatBench(pen, 0, 0, 0, 2.4);
        pen.solid(ctx, 0, 0, 2.4, 0.45, 0, 0.5);
        pen.pop();
      }
    }

    /* ---- 9. AIRSIDE: the gates, a coffee bar, the stair down to reclaim, the seating ---- */
    const keep = [[sec.x0 - 1.2, sec.x1 + 1.2, z0, two ? pl.zm : zb]];   // rects the seating stays out of
    for (const gt of o.gates) { yield* rest();
      upper(gt.x, z0);
      gateDoor(pen, signs, gt.num);
      pen.pop();
      const px = gt.x + 4.3 < pl.lounge.x1 - 1.4 ? gt.x + 4.3 : gt.x - 4.3;
      upper(px, z0 + 2.3);
      podium(pen, ctx);
      pen.pop();
      posts.push({ lx: px, lz: z0 + 1.3, face: 0, y: two ? UY : 0, id: "gate" + gt.num, job: "gate agent" });
      keep.push([Math.min(gt.x, px) - 2.4, Math.max(gt.x, px) + 2.4, z0, z0 + 6.2]);
    }
    if (pl.airCafe) {
      const ac = pl.airCafe;
      upper(ac.x, ac.z, Math.PI);
      yield* cafe(pen, ctx, signs, { w: ac.w, room: 0, name: "COFFEE BAR" });
      pen.pop();
      keep.push([ac.x - ac.w / 2 - 1.5, ac.x + ac.w / 2 + 1.5, ac.z - 7.0, ac.z + 0.5]);
    }
    if (arr.stair) {
      // (in the building's own heights: it joins two floors)
      const as = arr.stair, n = as.n, rise = (MY + 0.06) / n, zA = as.zTop, zB = zA + n * as.going, half = (n / 2) | 0;
      pen.push(as.x, 0, 0);
      for (let k = 0; k < n - 1; k++) { yield* rest();
        const y = MY + 0.06 - (k + 1) * rise, z = zA + (k + 0.5) * as.going;
        // the upper flight is treads on stringers, the lower a solid stepped base
        if (k < half) pen.tbox("wall", as.w, 0.14, as.going + 0.03, 0, y - 0.07, z);
        else pen.tbox("wall", as.w, y, as.going + 0.03, 0, y / 2, z);
        pen.box("yellow", as.w, 0.012, 0.04, 0, y + 0.003, z - as.going / 2 + 0.03);
        ctx.plat(as.x, z, as.w, as.going + 0.04, y);
      }
      for (const sg of [-1, 1]) { yield* rest();
        const sx = sg * (as.w / 2 + 0.06);
        pen.add("steel", P.member(sx, MY - 0.12, zA, sx, -0.1, zB - as.going, 0.1, 0.36));
        pen.add("steel", P.member(sx, MY + 0.98, zA, sx, 1.0, zB - as.going, 0.05, 0.05));
        for (let k = 0; k <= 4; k++) { yield* rest();
          const t = k / 4, z = zA + (zB - as.going - zA) * t, y = MY - 0.12 + (-0.1 - (MY - 0.12)) * t;
          pen.box("steel", 0.04, 1.1, 0.04, sx, y + 0.55, z);
        }
        for (let k = 0; k < n; k += 2) ctx.solid(as.x + sx, zA + (k + 1) * as.going, 0.2, as.going * 2 + 0.05, 0, MY + 0.06 - k * rise + 1.1);
      }
      ctx.solid(as.x, zA + half * as.going, as.w, 0.2, 0, MY * 0.5);        // nobody walks in under the low flight
      pen.pop();
      // the well's glass on three sides, and what the stair is for
      const hx0 = as.x - as.w / 2 - 0.2, hx1 = as.x + as.w / 2 + 0.2;
      upper(0, zB + 0.12); glassScreen(pen, ctx, G, hx0, hx1, 1.1); pen.pop();
      for (const hx of [hx0, hx1]) { upper(hx, (zA + zB) / 2 + 0.06, Math.PI / 2); glassScreen(pen, ctx, G, -(zB - zA) / 2 - 0.06, (zB - zA) / 2 + 0.06, 1.1); pen.pop(); }
      upper(as.x, zA - 0.4);
      hungSign(pen, signs, "ARRIVALS  BAGGAGE RECLAIM", 4.4, 3.0, o.ySof(zA - 0.4) - UY, true);
      pen.pop();
      keep.push([hx0 - 1.6, hx1 + 1.6, zA - 3.4, zB + 1.4]);
    }
    { yield* rest();
      // which gates are which way, hung where you come out of security
      const lz = z0 + 7.0, g = o.gates;
      const txt = g.length > 1 ? "GATES " + g[0].num + " - " + g[g.length - 1].num : "GATE " + (g[0] ? g[0].num : "");
      for (const sx of two ? [sec.x0 - 3.5, sec.x1 + 3.5] : [sec.x1 + 3.5]) { yield* rest();
        upper(sx, lz, Math.PI / 2);
        hungSign(pen, signs, txt, 3.0, 3.1, o.ySof(lz) - UY, true);
        pen.pop();
      }
    }
    // THE SEATING: back-to-back units in rows by each gate, clear of the doors,
    // the podiums, the coffee bar and the stair well
    // HARNESS TRAP: every seat is registered with the prop-seat system (ctx.seat),
    // about 200 a terminal where there were about 150. Nothing measured says that
    // list has a ceiling, but if seated bodies misbehave here, look at the count.
    const units = [];
    { yield* rest();
      const lg = pl.lounge, rowZ = [lg.z0 + 5.0, lg.z0 + 9.2].filter(function (z) { return z < lg.z1 - 1.2; });
      const clear = function (x, z) {
        for (const k of keep) if (x + 1.4 > k[0] && x - 1.4 < k[1] && z + 0.9 > k[2] && z - 0.9 < k[3]) return false;
        for (const u of units) if (Math.abs(u[0] - x) < 3.2 && Math.abs(u[1] - z) < 2) return false;
        return true;
      };
      for (const gt of o.gates) for (const z of rowZ) for (const dx of [-10.2, -6.8, -3.4, 8.4, 11.8, 15.2]) { yield* rest();
        const x = gt.x + dx;
        if (x > lg.x0 + 1.6 && x < lg.x1 - 1.6 && clear(x, z)) units.push([x, z]);
      }
    }
    for (const p of arr.portals) { yield* rest();
      const m = (p[0] + p[1]) / 2;
      for (const dx of [-5.1, -1.7, 1.7, 5.1]) units.push([m + dx, pl.treeZ - 3.2, GY]);      // (clear of the roof's columns)
    }
    for (const dx of [-3.4, 0, 3.4]) units.push([hall.kioskX + dx, zb + 9.6, GY]);
    if (units.length) {
      const geos = seatUnitGeos(cush);
      const list = units.map(function (u) { return [u[0], u[1], 0, u[2] == null ? UY : u[2], 0]; });
      const sm = { steel: P.steelMat(0x8c9298), shell: cmat(0x22262b), pad: cmat(0x0e1828) };
      for (const k of Object.keys(geos)) if (geos[k]) G.add(P.instanceAt(geos[k], sm[k], list, null));
      for (const u of units) { yield* rest();
        const uy = u[2] == null ? UY : u[2];
        ctx.solid(u[0], u[1], SEAT.pitch * SEAT.n + 0.1, 0.5, uy, uy + 0.95);
        if (ctx.seat) for (const f of [1, -1]) for (let i = 0; i < SEAT.n; i++) {
          ctx.seat(u[0] + (i - (SEAT.n - 1) / 2) * SEAT.pitch, uy > 1 ? uy : 0.06, u[1] + f * (SEAT.row + 0.1), f > 0 ? 0 : Math.PI, cush);
        }
      }
    }

    /* ---- one mesh per material ---- */
    const M = {
      steel: P.steelMat(0x8c9298), pale: cmat(0x8e9498), frame: cmat(0x2b3037), rubber: cmat(0x17191c),
      shell: cmat(0x4b535b), lam: cmat(0x566373), door: cmat(0x4f6274), stone: cmat(0x24272b), wood: P.woodMat(0xa68461),
      wall: P.plasterMat(0x625e57), tile: P.plasterMat(0x707678), white: cmat(0xc4c7c8), floor: cmat(0x5b6066),
      conc: P.concreteMat(), clad: P.cladMat(0x7d858c), glass: P.glassMat(0.36),
      yellow: cmat(0xc79a1c), red: cmat(0xa02c22),
      bagA: cmat(0x16181c), bagB: cmat(0x13253b), bagC: cmat(0x3d1616), bagD: cmat(0x262e1f),
      lit: P.lamp(0xfff4dc, 0.35, 1.25, root), screen: P.lamp(0x8fc4e8, 0.55, 1.0, root), pic: CBZ.screens ? CBZ.screens.mat() : null,
    };
    yield* P.apartSteps(Object.values(B), true);
    for (const k of Object.keys(B)) { yield* rest();
      if (k === "sign" || k === "mural" || k === "fids" || k === "plates" || k === "menu" || !B[k].length) continue;
      yield* P.merged(G, B[k], M[k] || cmat(0x808080), { cast: k !== "glass" && k !== "lit" && k !== "screen" && k !== "pic", receive: k !== "glass" && k !== "pic" });
    }
    if (B.sign && B.sign.length) {
      const tex = signs.texture();
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      const m = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex });
      P.glow(m, 0.45, 1.0, root);
      yield* P.merged(G, B.sign, m, {});
    }
    if (B.mural && B.mural.length) {
      yield* P.merged(G, B.mural, P.once("fit|mural", function () {
        const t = P.canvasTex(512, 184, function (c, W, H) {
          // flat colours, back to front: the morning, the range, the woods, the desert and its road, an aeroplane over all of it
          const band = function (col, f) { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 4) c.lineTo(x, f(x / W)); c.lineTo(W, H); c.closePath(); c.fill(); };
          ["#2f5a78", "#4d7f94", "#86a89f", "#cdb98c", "#d99a5c"].forEach(function (k, i) { c.fillStyle = k; c.fillRect(0, i * H * 0.13, W, H * 0.14); });
          c.fillStyle = "#f0d9a0"; c.beginPath(); c.arc(W * 0.71, H * 0.5, 21, 0, 7); c.fill();
          const saw = function (x, n, s) { const u = x * n + s, i = Math.floor(u), k = u - i, h = function (q) { return hash(q, s); }; return h(i) + (h(i + 1) - h(i)) * k; }, hash = function (a, b) { return CBZ.hash01 ? CBZ.hash01(a * 3.1, b * 7.7, 0x3a) : 0.5; };
          band("#50707c", function (x) { return H * (0.60 - 0.34 * saw(x, 9, 1) * (1 - x * 0.6)); });
          band("#e9ebe4", function (x) { const y = 0.60 - 0.34 * saw(x, 9, 1) * (1 - x * 0.6); return H * (y < 0.42 ? y : 2); }); band("#3d5c66", function (x) { return H * (0.66 - 0.30 * saw(x, 9, 1) * (1 - x * 0.6) + 0.04 * saw(x, 40, 2)); });
          band("#2e4a3c", function (x) { return H * (0.68 - 0.07 * saw(x, 26, 3) + 0.10 * x); });
          band("#b98a4e", function (x) { return H * (0.86 - 0.16 * Math.max(0, x - 0.25) - 0.02 * saw(x, 12, 4)); });
          band("#9a6f3c", function (x) { return H * (0.97 - 0.13 * Math.max(0, x - 0.4) - 0.02 * saw(x, 7, 5)); });
          c.fillStyle = "#4a4640"; c.beginPath(); c.moveTo(W * 0.36, H); c.lineTo(W * 0.47, H); c.lineTo(W * 0.615, H * 0.80); c.lineTo(W * 0.607, H * 0.80); c.closePath(); c.fill();
          c.save(); c.translate(W * 0.33, H * 0.20); c.rotate(-0.16); c.fillStyle = "#f4f1e8"; c.beginPath(); c.ellipse(0, 0, 46, 4.6, 0, 0, 7); c.fill();
          for (const q of [[[6, 0], [-16, 27], [-24, 27], [-9, 0]], [[4, -1], [-8, -15], [-13, -15], [-6, -1]], [[-34, -2], [-46, -17], [-52, -17], [-43, -1]]]) { c.beginPath(); q.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath(); c.fill(); }
          c.restore();
        }, true);
        return new THREE.MeshLambertMaterial({ map: t, color: 0x9a9a9a });
      }), {});
    }
    if (B.fids && B.fids.length) {
      const ft = P.fidsTex(o.ap);
      yield* P.merged(G, B.fids, new THREE.MeshLambertMaterial({ map: ft, emissive: 0xffffff, emissiveMap: ft, emissiveIntensity: 0.9 }), {});
    }
    if (B.menu && B.menu.length) {
      yield* P.merged(G, B.menu, P.once("fit|menu", function () {
        const t = P.canvasTex(128, 128, function (c, W, H) {
          c.fillStyle = "#1b1410"; c.fillRect(0, 0, W, H);
          c.fillStyle = "#e9d9b8"; c.fillRect(10, 10, 60, 8);
          for (let r = 0; r < 8; r++) { c.fillStyle = "#d8cdb6"; c.fillRect(10, 30 + r * 11, 50 + ((r * 37) % 30), 4); c.fillStyle = "#e0b060"; c.fillRect(104, 30 + r * 11, 14, 4); }
        }, true);
        return new THREE.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.7 });
      }), {});
    }
    if (B.plates && B.plates.length) {
      yield* P.merged(G, B.plates, P.once("fit|plates", function () {
        const t = P.canvasTex(64, 64, function (c, W, H) {
          c.fillStyle = "#1c1e21"; c.fillRect(0, 0, W, H);
          c.fillStyle = "#2c3035"; c.fillRect(4, 0, W - 10, H);
          c.fillStyle = "#3d4248"; c.fillRect(4, 0, 3, H);
          c.fillStyle = "#0c0d0e"; c.fillRect(W - 5, 0, 5, H);
        }, true);
        return new THREE.MeshLambertMaterial({ map: t });
      }), {});
    }
    return { posts: posts, seats: units.length * SEAT.n * 2 };
  });

  // the pen and the small parts, for a field's other small buildings (the car hire hut)
  P.fit = { Pen: Pen, Signs: Signs, stanchions: stanchions, stool: stool, monitor: monitor, staffDoor: staffDoor, wall: wall, suitcase: suitcase, slatBench: slatBench };
})();
