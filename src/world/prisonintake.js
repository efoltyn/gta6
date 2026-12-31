/* ============================================================
   world/prisonintake.js: THE ROOMS A MAN IS PROCESSED IN.

   THE PORT'S OUTER GATE. Two ten-metre leaves on a ground track along the
     outer face of the north wall. They used to be drawn shut for good
     (world/prisongrounds.js); now they roll: a motor, a rail, a clang.
     THE INTERLOCK: the outer gate and the pen's man gate (the way to the
     intake door) are never open together. Shut, the gate is the wall it was:
     solid, breach-proof, blind.
   INTAKE, x 62..82, z -109..-101, between the pen and the warehouse, one
     long room walked east to west: the wall you are searched at (four pairs
     of painted feet), the property counter with the bag shelf behind it, the
     height chart and the camera on its post, a curtain with the orange behind
     it, the bedroll table, the door to the yard. A man who leaves by the
     front door walks it the other way.
   THE HEARING ROOM, in the segregation unit's empty hall: a table with three
     chairs on one side and one bolted stool on the other.
   THE BUS. Rows of benches, screens on the windows, a cage behind the
     driver: a real inside, since you are in it.

   CBZ.prisonIntake = { R (rects and spots), port, bus, bag, curtain }.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  CBZ.definePrison("world/prisonintake.js", function* () {
    const THREE = window.THREE;
    if (!CBZ.prisonKit || !CBZ.corridorKit || !CBZ.addBox) return;
    const K = CBZ.prisonKit, CK = CBZ.corridorKit, PD = CBZ.prisonDress || null, addBox = CBZ.addBox;
    const ROOT = CBZ.prisonRoot || CBZ.scene;
    const hosted = !!(CBZ.prisonRoot && CBZ.prisonRoot.userData.vehicleGateOpen);   // (another game stands this jail in its own land, its gate open)
    const VG = CBZ.prisonVehicleGate || { x0: 92, x1: 112, z: -116 };
    const dark = 0x3a4048, box = function (mat, x, y, z, w, h, d, o) { return K.stat(new THREE.BoxGeometry(w, h, d), mat, x, y, z, Object.assign({ cast: false }, o || {})); };
    const cyl = function (mat, x, y, z, r, h, o) { return K.stat(new THREE.CylinderGeometry(r, r, h, 12), mat, x, y, z, Object.assign({ cast: false }, o || {})); };
    const solid = function (x0, x1, z0, z1, y1, y0) { const c = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: y0 || 0, y1: y1 }; CBZ.colliders.push(c); return c; };
    const steel = K.skin("steel", 0x8f959c), steelD = K.skin("steel", dark), wood = K.skin("concrete", 0x8a6f4d), black = K.skin("steel", 0x1c1e22, 0.6), white = K.skin("steel", 0xe8e9e4, 0.6);

    /* ==========================================================
       1. THE PORT
       ========================================================== */
    const PEN_X = 90, MAN_Z = -107.2;
    const port = { k: 0, want: 0, leaves: [], cols: [], shut: true, hosted: hosted };
    if (!hosted) {
      const Z = VG.z - 1.0, LW = 10.3, P = [];
      for (const s of [-1, 1]) {
        const g = new THREE.Group(), p = new CK.Paint();
        g.userData.dynamic = g.userData.mover = true;
        p.box(0, 3.72, 0, LW, 6.9, 0.14, 0x5b636d);
        for (let i = 0; i <= 10; i++) p.box(-LW / 2 + 0.08 + i * (LW - 0.16) / 10, 3.72, 0, 0.11, 6.9, 0.26, 0x4a525c);      // the ribs
        for (const y of [0.42, 2.6, 4.9, 7.1]) p.box(0, y, 0, LW, 0.2, 0.3, 0x4a525c);
        for (const u of [-0.42, 0.42]) { p.cyl(u * LW, 0.16, 0, 0.15, 0.12, 0x1c1e22, 14, Math.PI / 2); p.box(u * LW, 0.24, 0, 0.42, 0.16, 0.24, dark); }   // on its rollers
        p.box(-s * (LW / 2 - 0.05), 3.72, 0, 0.1, 6.9, 0.34, 0xd9b233);                                                         // the meeting edge
        const m = p.mesh(g, true); g.position.set((VG.x0 + VG.x1) / 2 + s * 5.12, 0, Z); ROOT.add(g);
        const c = { minX: 0, maxX: 0, minZ: Z - 0.16, maxZ: Z + 0.16, y0: 0, y1: 7.2, noBreach: true, door: true, ref: m };
        c.minX = g.position.x - LW / 2; c.maxX = g.position.x + LW / 2;
        CBZ.colliders.push(c); if (CBZ.losBlockers && m) CBZ.losBlockers.push(m);
        port.leaves.push({ g: g, s: s, x: g.position.x, m: m, w: LW }); port.cols.push(c); P.push(m);
      }
      box(steelD, (VG.x0 + VG.x1) / 2, 0.02, Z, 42, 0.04, 0.12);                                                                 // the rail
      box(steelD, (VG.x0 + VG.x1) / 2, 7.42, Z, 42, 0.16, 0.12);
      for (const s of [-1, 1]) box(steel, (VG.x0 + VG.x1) / 2 + s * 10.9, 0.55, Z - 0.55, 0.7, 1.1, 0.5, { cast: true });         // the motor housings
    }
    function colOn(c, v) {
      if (!!c._off === !v) return;
      c._off = !v;
      if (v) { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else CBZ.colliders.push(c); }
      else if (CBZ.colliderRemove) CBZ.colliderRemove(c);
      else { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    // the man gate in the pen's west fence: a barred leaf in a steel frame
    const man = CK.door({ id: "prison-port-man", label: "The port's man gate", axis: "z", a0: MAN_Z - 0.6, a1: MAN_Z + 0.6, fixed: PEN_X, t: 0.12, h: 2.3,
      keys: ["Keycard"], lb: 3, hinge: 1, swing: -1, build: CK.barLeaf({ color: 0x4a525c }), headLamp: false, autoShut: 5 });
    port.man = man;
    (function overIt() {                                                     // the fence goes on over its head
      const g = new THREE.PlaneGeometry(1.4, 2.1), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.7, uv.getY(i) * 1.05);
      K.stat(g, K.skin("chainlink", 0xb9c0c7), PEN_X, 3.5, MAN_Z, { ry: Math.PI / 2, cast: false });
      for (const y of [2.44, 4.56]) box(steel, PEN_X, y, MAN_Z, 0.05, 0.05, 1.4);
      solid(PEN_X - 0.08, PEN_X + 0.08, MAN_Z - 0.7, MAN_Z + 0.7, 4.6, 2.4).noBreach = true;
    })();
    port.isShut = function () { return hosted || port.k <= 0.001; };
    // the interlock both ways: man waits on the gate, the gate waits on the man door
    port.set = function (v) {
      if (hosted) return false;
      if (v && (man.open || man.t > 0.001)) { man.setOpen(false); port.want = 0; port.pend = true; return false; }
      port.pend = false;
      if (port.want !== (v ? 1 : 0)) { port.want = v ? 1 : 0; port.hum = 0; if (CBZ.worldSfx) CBZ.worldSfx("key", 102, VG.z, { ref: 18, volume: 0.8 }); }
      return true;
    };
    man.interlock = { get open() { return !port.isShut() || port.want > 0; }, get t() { return port.k; }, setOpen: function () { port.set(false); } };
    port.reset = function (k) { port.want = 0; port.k = k || 0; port.pend = false; place(); };
    // somebody at the box in the pen runs it a stretch at a time (prisontruck.js, through CBZ.prisonVehicleGates): how far it is
    port.drive = function (k) {
      if (hosted || k === port.k) return port.k;
      if (k > 0 && (man.open || man.t > 0.001)) { man.setOpen(false); return port.k; }
      port.want = port.k = k; port.pend = false; place();
      for (const c of port.cols) colOn(c, k === 0 || k === 1);
      return k;
    };
    function place() {
      for (let i = 0; i < port.leaves.length; i++) {
        const L = port.leaves[i], c = port.cols[i], x = L.x + L.s * port.k * 9.9;
        L.g.position.x = x; c.minX = x - L.w / 2; c.maxX = x + L.w / 2;
      }
      const los = CBZ.losBlockers; if (!los) return;
      for (const L of port.leaves) { const i = los.indexOf(L.m); if (port.k < 0.5 && i < 0) los.push(L.m); else if (port.k >= 0.5 && i >= 0) los.splice(i, 1); }
    }
    port.tick = function (dt) {
      if (hosted) return;
      if (port.pend && man.t <= 0.001 && !man.open) port.set(true);
      if (port.k === port.want) return;
      for (const c of port.cols) colOn(c, false);
      const v = (port.v = Math.min(0.32, (port.v || 0) + dt * 0.3)) * dt, was = port.k;                                       // a tonne of steel gathers way
      port.k = port.k < port.want ? Math.min(port.want, port.k + v) : Math.max(port.want, port.k - v);
      place();
      if ((port.hum = (port.hum || 0) - dt) <= 0) { port.hum = 0.34; if (CBZ.worldSfx) CBZ.worldSfx("rumble", 102, VG.z, { ref: 12, volume: 0.35, gap: 0.2 }); }
      if (port.k === port.want) {
        port.v = 0;
        if (was !== port.k && CBZ.worldSfx) CBZ.worldSfx("metal_hit", 102, VG.z, { ref: 26, volume: 1 });
        for (const c of port.cols) colOn(c, true);
      }
    };

    /* ==========================================================
       2. INTAKE
       ========================================================== */
    const I = { x0: 62, x1: 82, z0: -109, z1: -101, h: 3.5 }, IN_Z = MAN_Z, OUT_Z = -103.4;
    CBZ.roomShell({ x0: I.x0, x1: I.x1, z0: I.z0, z1: I.z1, h: I.h, wall: 0xb9bdb6, skin: null,
      doors: [{ side: "E", center: IN_Z, width: 1.3 }, { side: "W", center: OUT_Z, width: 1.3 }] });
    if (CBZ.prisonRoof) CBZ.prisonRoof({ id: "intake", x0: I.x0, x1: I.x1, z0: I.z0, z1: I.z1, top: I.h, over: 0.3, cast: true, soffit: PD && PD.finish ? false : undefined });
    if (PD && PD.finish) PD.finish({ x0: I.x0 + 0.25, x1: I.x1 - 0.25, z0: I.z0 + 0.25, z1: I.z1 - 0.25 }, { id: "intake", base: 0x2b2d30,
      floor: "vct", floorTint: 0xb6b9b0, dado: 0x5f7468, dadoH: 1.25, ceilingY: 2.9, ceiling: { kind: "acoustic", lights: "troffer", nx: 6, nz: 3 },
      doors: [{ side: "E", a0: IN_Z - 0.65, a1: IN_Z + 0.65 }, { side: "W", a0: OUT_Z - 0.65, a1: OUT_Z + 0.65 }] });
    for (const s of [[I.x1, IN_Z], [I.x0, OUT_Z]]) addBox(s[0], (2.42 + I.h) / 2, s[1], 0.5, I.h - 2.42, 1.3, 0xb9bdb6, { cast: false });
    const inDoor = CK.door({ id: "prison-intake-in", label: "Intake", axis: "z", a0: IN_Z - 0.55, a1: IN_Z + 0.55, fixed: I.x1, t: 0.5, h: 2.3, keys: ["Keycard"], lb: 5, hinge: -1, swing: 1 });
    const outDoor = CK.door({ id: "prison-intake-out", label: "Intake", axis: "z", a0: OUT_Z - 0.55, a1: OUT_Z + 0.55, fixed: I.x0, t: 0.5, h: 2.3, keys: ["Keycard"], lb: 5, hinge: 1, swing: -1 });
    K.sign("INTAKE", I.x1 + 0.27, 2.85, IN_Z, 1.5, 0.36, Math.PI / 2, "#f3f3ef", "#1f3a5f");
    K.sign("STAND ON THE FEET\nHANDS ON THE WALL", 78.7, 2.35, I.z0 + 0.27, 2.0, 0.5, 0, "#1c1e22", "#d9b233");
    // four pairs of feet, a metre and a third apart, toes to the wall
    const FEET = []; const foot = K.skin("steel", 0xd9b233, 0.8);
    for (let i = 0; i < 4; i++) {
      const x = 80.7 - i * 1.34, z = I.z0 + 1.02; FEET.push({ x: x, z: z });
      for (const s of [-1, 1]) {
        const o = { rx: -Math.PI / 2, ry: s * 0.18, cast: false };
        K.stat(new THREE.CircleGeometry(0.055, 12).scale(0.85, 1.5, 1), foot, x + s * 0.19, 0.066, z - 0.07, o);
        K.stat(new THREE.CircleGeometry(0.04, 10).scale(0.85, 1.2, 1), foot, x + s * 0.17, 0.066, z + 0.09, o);
      }
    }
    // the bench along the south wall, for whoever waits
    box(steel, 79.3, 0.45, I.z1 - 0.52, 4.4, 0.05, 0.42, { cast: true });
    for (const x of [77.4, 79.3, 81.2]) { box(steelD, x, 0.22, I.z1 - 0.52, 0.06, 0.44, 0.34); }
    solid(77.1, 81.5, I.z1 - 0.74, I.z1 - 0.25, 0.48);

    // THE COUNTER. Steel top, a lip, a wire screen either side of the hatch.
    const C = { x0: 71.0, x1: 75.8, z: -103.7, top: 1.02 };
    box(K.skin("steel", 0x5f7468), (C.x0 + C.x1) / 2, 0.49, C.z, C.x1 - C.x0, 0.98, 0.56, { cast: true });
    box(steel, (C.x0 + C.x1) / 2, 1.0, C.z, C.x1 - C.x0 + 0.1, 0.04, 0.72);
    solid(C.x0, C.x1, C.z - 0.34, C.z + 0.34, 1.02);
    for (const x of [C.x0 - 0.04, C.x1 + 0.04]) { cyl(steelD, x, 1.9, C.z, 0.025, 1.8); }
    for (const q of [[C.x0, 72.2], [74.6, C.x1]]) {
      const w = q[1] - q[0], g = new THREE.PlaneGeometry(w, 1.5), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 2, uv.getY(i) * 0.75);
      K.stat(g, K.skin("chainlink", 0x5a6068), (q[0] + q[1]) / 2, 1.9, C.z, { cast: false });
      cyl(steelD, q[0] === C.x0 ? q[1] : q[0], 1.9, C.z, 0.018, 1.7);
      box(steelD, (q[0] + q[1]) / 2, 2.66, C.z, w, 0.04, 0.05);
      solid(q[0], q[1], C.z - 0.05, C.z + 0.05, 2.68, 1.02);
    }
    solid(C.x0 - 0.1, C.x0, C.z, I.z1 - 0.25, 2.6); solid(C.x1, C.x1 + 0.1, C.z, I.z1 - 0.25, 2.6);                          // his side is his
    for (const x of [C.x0 - 0.05, C.x1 + 0.05]) box(K.skin("block", 0x9aa39b), x, 1.3, (C.z + I.z1 - 0.25) / 2 + 0.17, 0.1, 2.6, I.z1 - 0.25 - C.z - 0.34);
    // the bag shelf on the wall behind him: brown paper, a tag on every neck
    const paper = [0xb08c5e, 0xa67f52, 0xb9976b].map(function (c) { return K.skin("concrete", c); }), tag = white;
    for (let r = 0; r < 4; r++) {
      const y = 0.62 + r * 0.52; box(steelD, 73.4, y, I.z1 - 0.46, 4.4, 0.03, 0.42);
      for (let i = 0; i < 11; i++) {
        const x = 71.45 + i * 0.39, h = CBZ.hash01 ? CBZ.hash01(x, r, 77) : (i * 7 + r * 3) % 10 / 10;
        if (h < 0.16 || r === 1 && i === 5) continue;                                                                           // (a gap; and the place yours goes)
        const hh = 0.24 + h * 0.12;
        box(paper[(i + r) % 3], x, y + 0.015 + hh / 2, I.z1 - 0.46 + (h - 0.5) * 0.06, 0.26, hh, 0.2, { ry: (h - 0.5) * 0.3 });
        box(paper[(i + r) % 3], x, y + 0.04 + hh, I.z1 - 0.46 + (h - 0.5) * 0.06, 0.2, 0.05, 0.05, { ry: (h - 0.5) * 0.3 });
        box(tag, x + 0.03, y + hh * 0.7, I.z1 - 0.57 + (h - 0.5) * 0.06, 0.08, 0.05, 0.004);
      }
    }
    for (const x of [71.16, 73.4, 75.64]) box(steelD, x, 1.25, I.z1 - 0.46, 0.04, 2.5, 0.04);
    // on the counter: the form and its pen on a string, a stamp, a lamp-less desk phone
    box(white, 73.4, C.top + 0.004, C.z - 0.14, 0.24, 0.006, 0.32);
    for (let i = 0; i < 6; i++) box(black, 73.38, C.top + 0.0085, C.z - 0.04 - i * 0.035, 0.17 - (i % 3) * 0.03, 0.001, 0.005);
    box(K.skin("steel", 0x7d2a22), 74.05, C.top + 0.05, C.z + 0.06, 0.06, 0.1, 0.06); box(black, 74.3, C.top + 0.01, C.z + 0.06, 0.18, 0.02, 0.12);

    // THE HEIGHT CHART, and the camera on its post
    const CH = { x: 67.9, z: I.z0 + 0.262, camZ: I.z0 + 3.0 };
    (function chart() {
      const cv = document.createElement("canvas"), W = 256, H = 384; cv.width = W; cv.height = H; const g = cv.getContext("2d");
      g.fillStyle = "#d9dcd6"; g.fillRect(0, 0, W, H);
      // 4'6" to 6'8" up the wall, a line every inch
      const Y0 = 1.3, Y1 = 2.1, yOf = function (m) { return H - (m - Y0) / (Y1 - Y0) * H; };
      g.fillStyle = "#1c1e22"; g.strokeStyle = "#1c1e22"; g.textBaseline = "middle"; g.font = "700 24px Arial, Helvetica, sans-serif";
      for (let inch = 52; inch <= 82; inch++) {
        const y = yOf(inch * 0.0254), foot = inch % 12 === 0, half = inch % 6 === 0;
        g.globalAlpha = foot ? 1 : half ? 0.75 : 0.35; g.lineWidth = foot ? 4 : 2; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
        g.globalAlpha = 1; if (half) for (const s of [0, 1]) { const t = Math.floor(inch / 12) + "'" + (inch % 12 ? inch % 12 + '"' : ""), w = g.measureText(t).width; g.fillStyle = "#d9dcd6"; const x = s ? W - w - 12 : 8; g.fillRect(x - 4, y - 14, w + 8, 28); g.fillStyle = "#1c1e22"; g.fillText(t, x, y); }
      }
      const tx = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace && CBZ.renderer && CBZ.renderer.outputColorSpace === THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.8), new THREE.MeshLambertMaterial({ map: tx })); m.position.set(CH.x, 1.7, CH.z); m.userData.dynamic = true; ROOT.add(m);
      box(steelD, CH.x, 2.11, CH.z - 0.004, 1.56, 0.03, 0.01); box(steelD, CH.x, 1.29, CH.z - 0.004, 1.56, 0.03, 0.01);
    })();
    cyl(steelD, CH.x, 0.75, CH.camZ, 0.025, 1.5); K.stat(new THREE.CylinderGeometry(0.2, 0.24, 0.03, 14), steelD, CH.x, 0.075, CH.camZ, { cast: false });
    box(black, CH.x, 1.57, CH.camZ, 0.17, 0.13, 0.12, { cast: true }); K.stat(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 14), black, CH.x, 1.57, CH.camZ - 0.09, { rx: Math.PI / 2, cast: false });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.03), new THREE.MeshLambertMaterial({ color: 0xf2f3ee, emissive: 0xffffff, emissiveIntensity: 0 }));
    bulb.position.set(CH.x, 1.69, CH.camZ - 0.05); bulb.userData.dynamic = true; ROOT.add(bulb); box(black, CH.x, 1.69, CH.camZ + 0.0, 0.18, 0.08, 0.07);
    solid(CH.x - 0.12, CH.x + 0.12, CH.camZ - 0.12, CH.camZ + 0.12, 1.7);
    K.stat(new THREE.CircleGeometry(0.05, 12).scale(0.85, 1.5, 1), foot, CH.x - 0.12, 0.066, CH.z + 0.62, { rx: -Math.PI / 2, cast: false });
    K.stat(new THREE.CircleGeometry(0.05, 12).scale(0.85, 1.5, 1), foot, CH.x + 0.12, 0.066, CH.z + 0.62, { rx: -Math.PI / 2, cast: false });

    // THE CURTAIN: a stall in the north-west corner, a rail, a grey sheet on rings
    const ST = { x0: I.x0 + 0.25, x1: 64.5, z0: I.z0 + 0.25, z1: -106.9 };
    box(K.skin("block", 0x9aa39b), ST.x1, 1.1, (ST.z0 + ST.z1) / 2, 0.1, 2.2, ST.z1 - ST.z0, { cast: true }); solid(ST.x1 - 0.05, ST.x1 + 0.05, ST.z0, ST.z1, 2.2);
    cyl(steel, (ST.x0 + ST.x1) / 2, 2.12, ST.z1, 0.014, ST.x1 - ST.x0, { rz: Math.PI / 2 });
    const cloth = new THREE.Mesh((function () {
      const w = ST.x1 - ST.x0 - 0.06, g = new THREE.PlaneGeometry(w, 1.78, 48, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w + 0.5) * Math.PI * 22) * 0.035); g.translate(w / 2, 0, 0); g.computeVertexNormals(); return g;
    })(), new THREE.MeshLambertMaterial({ color: 0x8f9a94, side: THREE.DoubleSide }));
    cloth.position.set(ST.x0 + 0.02, 1.2, ST.z1); cloth.userData.dynamic = true; cloth.castShadow = true; ROOT.add(cloth);
    const curtain = { k: 0, want: 0, cloth: cloth, tick: function (dt) {
      if (curtain.k === curtain.want) return;
      const v = dt * 1.7; curtain.k = curtain.k < curtain.want ? Math.min(curtain.want, curtain.k + v) : Math.max(curtain.want, curtain.k - v);
      const e = curtain.k * curtain.k * (3 - 2 * curtain.k); cloth.scale.set(0.16 + 0.84 * e, 1, 2.4 - 1.4 * e);
    } };
    cloth.scale.set(0.16, 1, 2.4);
    box(steelD, ST.x0 + 0.26, 1.35, ST.z0 + 0.8, 0.5, 0.03, 1.3);                                                             // the shelf of folded orange
    const orange = K.skin("concrete", 0xd96a1c);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - (i & 1); j++) box(orange, ST.x0 + 0.26, 1.40 + j * 0.055, ST.z0 + 0.3 + i * 0.32, 0.36, 0.05, 0.27, { ry: ((i * 3 + j) % 5 - 2) * 0.02 });
    // THE BEDROLL TABLE by the way out
    const T = { x: 65.9, z: -101.75, top: 0.86 };
    box(wood, T.x, 0.84, T.z, 2.0, 0.05, 0.75, { cast: true }); for (const a of [-0.92, 0.92]) for (const b of [-0.3, 0.3]) box(steelD, T.x + a, 0.41, T.z + b, 0.05, 0.82, 0.05);
    solid(T.x - 1.0, T.x + 1.0, T.z - 0.38, T.z + 0.38, 0.88);
    for (let i = 0; i < 4; i++) roll(null, T.x - 0.72 + i * 0.4, T.top + 0.16, T.z + 0.05);
    // a blanket rolled round a sheet and a cup, two straps
    function roll(parent, x, y, z) {
      const p = new CK.Paint(), q = parent || new THREE.Group();
      p.cyl(0, 0, 0, 0.15, 0.62, 0x6d7466, 14, Math.PI / 2); p.cyl(0, 0, 0, 0.10, 0.63, 0xcfd0c8, 12, Math.PI / 2); p.cyl(0, 0, 0, 0.045, 0.635, 0x6d7466, 10, Math.PI / 2);
      for (const s of [-0.18, 0.18]) p.cyl(0, 0, s, 0.154, 0.03, 0x39424e, 14, Math.PI / 2);
      const m = p.mesh(q, true); if (!parent) { q.position.set(x, y, z); ROOT.add(q); }
      return m;
    }
    // THE BAG WITH YOUR NAME ON IT: a paper sack, its neck folded, a tag
    const bag = new THREE.Group(); (function () {
      const p = new CK.Paint(); p.box(0, 0.15, 0, 0.27, 0.3, 0.19, 0xb08c5e); p.box(0, 0.32, 0, 0.22, 0.06, 0.06, 0xa67f52); p.box(0, 0.36, 0, 0.2, 0.05, 0.03, 0x9a7549);
      p.box(0.03, 0.2, -0.098, 0.12, 0.075, 0.004, 0xe8e9e4); for (let i = 0; i < 3; i++) p.box(0.03, 0.222 - i * 0.02, -0.1005, 0.085 - i * 0.012, 0.004, 0.001, 0x1c1e22);
      p.mesh(bag, true); bag.userData.dynamic = bag.userData.mover = true; bag.visible = false; ROOT.add(bag);
    })();
    const bagHome = { x: 71.45 + 5 * 0.39, y: 0.62 + 0.52 + 0.015, z: I.z1 - 0.46 };
    // a clock, a bin, and the room is an interior to the night rig
    K.stat(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 24), white, I.x0 + 0.27, 2.4, -105.6, { rz: Math.PI / 2, cast: false });
    K.program("intake", I.x0, I.x1, I.z0, I.z1);
    // THE WALK FROM THE PEN: a painted lane from the man gate to the door
    for (const s of [-1, 1]) K.paint((PEN_X + I.x1) / 2, MAN_Z + s * 0.9, PEN_X - I.x1 - 0.6, 0.08, 0xd9b233);

    /* ==========================================================
       3. THE HEARING ROOM
       ========================================================== */
    const H = { x0: 63.2, x1: 71.6, z0: 9.6, z1: 16.6, h: 3.0, dx: 65.2 };
    CBZ.roomShell({ x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z1, h: H.h, wall: 0xc6c2b2, skin: null, doors: [{ side: "S", center: H.dx, width: 1.3 }] });
    addBox((H.x0 + H.x1) / 2, H.h + 0.06, (H.z0 + H.z1) / 2, H.x1 - H.x0 + 0.5, 0.12, H.z1 - H.z0 + 0.5, 0xc9ccce, { solid: true, y0: H.h, y1: H.h + 0.12 });
    addBox(H.dx, (2.42 + H.h) / 2, H.z1, 1.3, H.h - 2.42, 0.5, 0xc6c2b2, { cast: false });
    if (PD && PD.finish) PD.finish({ x0: H.x0 + 0.25, x1: H.x1 - 0.25, z0: H.z0 + 0.25, z1: H.z1 - 0.25 }, { id: "hearing", base: 0x2b2d30,
      floor: "vct", floorTint: 0x9d9a8c, dado: 0x6f6a58, dadoH: 1.0, ceilingY: 2.8, ceiling: { kind: "acoustic", lights: "troffer", nx: 3, nz: 2 }, doors: [{ side: "S", a0: H.dx - 0.65, a1: H.dx + 0.65 }] });
    const hDoor = CK.door({ id: "prison-hearing", label: "The hearing room", axis: "x", a0: H.dx - 0.55, a1: H.dx + 0.55, fixed: H.z1, t: 0.5, h: 2.3, keys: ["Keycard"], lb: 3, hinge: 1, swing: -1, reader: true });
    K.sign("HEARINGS", H.dx + 1.7, 2.1, H.z1 + 0.27, 1.3, 0.32, 0, "#f3f3ef", "#1f3a5f");
    const TB = { x: 68.2, z: 11.9, top: 0.76, w: 3.4, d: 0.85 };
    box(wood, TB.x, 0.74, TB.z, TB.w, 0.05, TB.d, { cast: true }); box(K.skin("concrete", 0x6f5739), TB.x, 0.42, TB.z + 0.36, TB.w - 0.1, 0.6, 0.03);
    for (const a of [-1.6, 1.6]) box(K.skin("concrete", 0x6f5739), TB.x + a, 0.37, TB.z, 0.05, 0.72, TB.d - 0.12);
    solid(TB.x - TB.w / 2, TB.x + TB.w / 2, TB.z - TB.d / 2, TB.z + TB.d / 2, 0.78);
    const chairs = []; const vinyl = K.skin("steel", 0x2c3138, 0.7);
    for (let i = 0; i < 3; i++) {
      const x = TB.x + (i - 1) * 1.05, z = TB.z - 0.86; chairs.push({ x: x, y: 0, z: z, face: 0, cushion: 0.46 });
      box(vinyl, x, 0.43, z, 0.46, 0.07, 0.44, { cast: true }); box(vinyl, x, 0.78, z - 0.24, 0.44, 0.44, 0.05, { rx: -0.1 });
      for (const a of [-0.2, 0.2]) for (const b of [-0.18, 0.18]) cyl(steelD, x + a, 0.2, z + b, 0.012, 0.4);
      for (const a of [-0.2, 0.2]) box(steelD, x + a, 0.6, z - 0.215, 0.02, 0.5, 0.02);
    }
    const stool = { x: TB.x, y: 0, z: TB.z + 1.55, face: Math.PI, cushion: 0.46 };
    cyl(K.skin("steel", 0x52606d, 0.5), stool.x, 0.43, stool.z, 0.2, 0.06, { cast: true }); cyl(steel, stool.x, 0.2, stool.z, 0.035, 0.4); cyl(steel, stool.x, 0.075, stool.z, 0.17, 0.02);
    // the folder on the table, a jug, a tape recorder: what is said here is kept
    box(K.skin("concrete", 0xc9a86a), TB.x, TB.top + 0.012, TB.z - 0.05, 0.24, 0.018, 0.32); box(white, TB.x + 0.01, TB.top + 0.023, TB.z - 0.05, 0.21, 0.004, 0.28);
    box(black, TB.x + 0.62, TB.top + 0.03, TB.z + 0.12, 0.22, 0.06, 0.14); for (const s of [-0.05, 0.05]) cyl(steel, TB.x + 0.62 + s, TB.top + 0.062, TB.z + 0.12, 0.03, 0.004);
    K.stat(new THREE.CylinderGeometry(0.05, 0.06, 0.2, 12), K.skin("glass"), TB.x - 1.25, TB.top + 0.11, TB.z - 0.05, { cast: false });
    K.stat(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 24), white, TB.x, 2.35, H.z0 + 0.27, { rx: Math.PI / 2, cast: false });
    box(black, TB.x + 0.03, 2.35, H.z0 + 0.29, 0.07, 0.012, 0.004); box(black, TB.x, 2.4, H.z0 + 0.29, 0.01, 0.1, 0.004);
    K.program("hearing-room", H.x0, H.x1, H.z0, H.z1);
    CBZ.onUpdate(21.38, (function () { let done = false; return function () {
      if (done || !CBZ.prisonLights || !CBZ.prisonLights.rooms) return; done = true;
      CBZ.prisonLights.rooms.push({ id: "intake", x0: I.x0, x1: I.x1, z0: I.z0, z1: I.z1 });
    }; })());

    /* ==========================================================
       4. THE BUS (front at local -z, floor 0.95, the door on its right)
       ========================================================== */
    const bus = (function () {
      const root = new THREE.Group(), p = new CK.Paint(), FL = 0.95, L = 5.5, X = 1.22, GR = 0xd9dcd8, IN = 0xa9afae, DK = 0x2b3748;
      root.name = "prison-bus"; root.userData.dynamic = root.userData.mover = true; root.visible = false;
      const DZ0 = -5.05, DZ1 = -4.15, rows = 6, row = function (r) { return -2.55 + r * 1.22; };
      p.box(0, FL - 0.04, 0, 2.4, 0.08, 10.9, 0x3a3d40);                                          // the floor
      p.box(0, 0.62, 0, 1.6, 0.34, 10.4, 0x1c1e22);                                               // what hangs under it
      for (const s of [-1, 1]) {
        const x = s * X;
        const runs = s > 0 ? [[-L, DZ0], [DZ1, L]] : [[-L, L]];
        for (const r of runs) {
          const m = (r[0] + r[1]) / 2, w = r[1] - r[0];
          p.box(x, 1.05, m, 0.06, 1.2, w, GR); p.box(x + s * 0.035, 1.36, m, 0.012, 0.16, w, DK); p.box(x + s * 0.035, 0.8, m, 0.02, 0.05, w, 0x8b9299);
          p.box(x, 2.72, m, 0.06, 0.5, w, GR);
        }
        // posts, and the bars across the glass: you look out between them
        for (let i = 0; i <= 9; i++) { const z = -L + 0.05 + i * (2 * L - 0.1) / 9; if (s > 0 && z > DZ0 - 0.02 && z < DZ1 + 0.02) continue; p.box(x, 2.06, z, 0.07, 0.84, 0.07, GR); }
        const b0 = s > 0 ? DZ1 + 0.1 : -3.4;
        for (const y of [1.78, 1.92, 2.06, 2.2, 2.34]) p.box(x - s * 0.05, y, (b0 + L) / 2, 0.012, 0.014, L - b0, 0x30353b);
        p.box(x - s * 0.05, 2.9, 0, 0.1, 0.08, 10.8, IN);
        p.box(s * 1.42, 2.25, -L - 0.12, 0.08, 0.42, 0.2, 0x1c1e22); p.box(s * 1.32, 2.45, -L - 0.08, 0.24, 0.03, 0.03, 0x1c1e22);       // mirrors
      }
      p.box(0, 3.0, 0, 2.5, 0.08, 11, GR); p.box(0, 3.08, 0, 2.1, 0.08, 10.7, GR); p.box(0, 3.2, 2.6, 1.4, 0.18, 2.0, GR);
      // the nose and the tail
      p.box(0, 1.02, -L, 2.44, 1.14, 0.08, GR); p.box(0, 2.78, -L, 2.44, 0.4, 0.08, GR); p.box(0, 2.1, -L, 0.06, 1.0, 0.06, GR);
      p.box(0, 0.98, -L - 0.05, 1.2, 0.36, 0.03, 0x1c1e22); p.box(0, 0.58, -L - 0.12, 2.5, 0.24, 0.16, 0x3a4048); p.box(0, 0.58, L + 0.1, 2.5, 0.24, 0.16, 0x3a4048);
      for (const s of [-1, 1]) { p.cyl(s * 0.88, 1.02, -L - 0.05, 0.1, 0.05, 0xe4e9ec, 14, Math.PI / 2); p.box(s * 1.02, 1.2, L + 0.04, 0.16, 0.5, 0.04, 0x9e2019); }
      p.box(0, 1.65, L, 2.44, 1.4, 0.08, GR); p.box(0, 2.76, L, 2.44, 0.44, 0.08, GR); for (let i = -4; i <= 4; i++) p.box(i * 0.24, 2.44, L, 0.03, 0.24, 0.05, 0x30353b);
      // the step well and the driver's place
      p.box(0.86, 0.62, (DZ0 + DZ1) / 2, 0.3, 0.06, 0.86, 0x3a3d40); p.box(1.14, 0.31, (DZ0 + DZ1) / 2, 0.28, 0.06, 0.86, 0x3a3d40);
      for (const q of [[0.71, 0.77], [1.0, 0.47]]) p.box(q[0], q[1], (DZ0 + DZ1) / 2, 0.02, 0.3, 0.86, 0x3a3d40);
      p.box(-0.55, 1.35, -5.15, 1.2, 0.5, 0.35, 0x24282d); p.box(-0.72, 1.36, -4.25, 0.5, 0.1, 0.48, 0x24282d); p.box(-0.72, 1.75, -4.0, 0.48, 0.75, 0.1, 0x24282d); p.box(-0.72, 1.12, -4.25, 0.12, 0.4, 0.3, dark);
      const wheelG = new THREE.TorusGeometry(0.23, 0.02, 6, 18); wheelG.rotateX(-0.45); wheelG.translate(-0.72, 1.72, -4.86); p.add(wheelG, 0x1c1e22);
      // the cage behind him, its gate folded back
      for (let i = 0; i <= 18; i++) { const x = -1.16 + i * 0.129; if (x > -0.34 && x < 0.34) continue; p.cyl(x, 1.95, -3.45, 0.009, 2.0, 0x4a525c, 5); }
      for (const y of [0.97, 1.95, 2.92]) for (const s of [-1, 1]) p.box(s * 0.76, y, -3.45, 0.84, 0.05, 0.04, 0x4a525c);
      for (const s of [-1, 1]) p.box(s * 0.35, 1.95, -3.45, 0.04, 2.0, 0.05, 0x4a525c);
      // the benches: a shell of steel, a bar to lock a man to
      for (let r = 0; r < rows; r++) for (const s of [-1, 1]) {
        const z = row(r); p.box(s * 0.76, FL + 0.43, z, 0.84, 0.06, 0.44, 0x4f5a5e); p.box(s * 0.76, FL + 0.75, z + 0.25, 0.84, 0.72, 0.05, 0x4f5a5e);
        p.box(s * 0.76, FL + 0.2, z, 0.06, 0.42, 0.34, dark); p.box(s * 0.76, FL + 1.14, z + 0.25, 0.84, 0.035, 0.05, 0x8b9299);
      }
      p.box(0, 2.9, 0.6, 0.18, 0.04, 6.4, 0xeef0e8);
      p.mesh(root, true);
      const glass = K.skin("glass", 0x7d95a2), pane = function (w, h, x, y, z, ry) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass); m.position.set(x, y, z); m.rotation.y = ry || 0; root.add(m); };
      pane(2.4, 1.0, 0, 2.1, -L + 0.01); for (const s of [-1, 1]) pane(s > 0 ? L - DZ1 : 11, 0.84, s * (X + 0.01), 2.06, s > 0 ? (L + DZ1) / 2 : 0, Math.PI / 2);
      const wheels = [];
      for (const z of [-3.4, 3.5]) for (const s of [-1, 1]) {
        const g = new THREE.Group(), q = new CK.Paint(), t = new THREE.CylinderGeometry(0.5, 0.5, 0.28, 20); t.rotateZ(Math.PI / 2); q.add(t, 0x1c1e22);
        const h = new THREE.CylinderGeometry(0.26, 0.26, 0.3, 14); h.rotateZ(Math.PI / 2); q.add(h, 0xb4bcc4);
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; q.box(s * 0.155, Math.sin(a) * 0.17, Math.cos(a) * 0.17, 0.02, 0.05, 0.05, dark); }
        q.mesh(g, true); g.position.set(s * 1.05, 0.5, z); root.add(g); wheels.push(g);
      }
      const leaf = new THREE.Group(), d = new CK.Paint(); d.box(0, 1.25, 0.44, 0.05, 1.35, 0.88, GR); d.box(0, 2.62, 0.44, 0.05, 0.12, 0.88, GR);
      for (const z of [0.03, 0.44, 0.85]) d.box(0, 2.25, z, 0.05, 0.75, 0.05, GR); d.mesh(leaf, true); leaf.position.set(X + 0.02, -0.02, DZ0 + 0.01); root.add(leaf);
      ROOT.add(root);
      const B = { root: root, x: 0, z: 0, ry: 0, v: 0, door: 0, doorWant: 0, floor: FL, jolt: 0, sway: 0, roll: 0,
        show: function (v) { root.visible = !!v; if (!v) B.solid(false); },
        put: function (x, z, ry) { B.x = x; B.z = z; B.ry = ry; B.v = 0; B.a = 0; pose(); },
        seat: function (r, side, out) { return B.world(side * 0.76, FL, row(r) + 0.02, out || {}); },
        driver: function (out) { return B.world(-0.72, FL - 0.03, -4.25, out || {}); },
        world: function (lx, ly, lz, out) { const c = Math.cos(B.ry), s = Math.sin(B.ry); out.x = B.x + lx * c + lz * s; out.z = B.z - lx * s + lz * c; out.y = ly + root.position.y; return out; },
        // the tread under a man at (x, z): the floor, the two steps, the ground
        tread: function (x, z) {
          const c = Math.cos(B.ry), s = Math.sin(B.ry), lx = (x - B.x) * c - (z - B.z) * s;
          return lx < 0.72 ? FL : lx < 1.0 ? 0.65 : lx < 1.3 ? 0.34 : 0;
        },
        // parked it is a solid thing; under way nobody can be in front of it
        solid: function (on) {
          if (on === !!B.col) return;
          if (on) { const ew = Math.abs(Math.sin(B.ry)) > 0.7; B.col = { minX: B.x - (ew ? 5.6 : 1.3), maxX: B.x + (ew ? 5.6 : 1.3), minZ: B.z - (ew ? 1.3 : 5.6), maxZ: B.z + (ew ? 1.3 : 5.6), y0: 0.4, y1: 3.2, _off: true }; colOn(B.col, true); }
          else { colOn(B.col, false); B.col = null; }
        },
        // drive at v m/s along its nose (local -z)
        move: function (v, dt) {
          const a = (v - B.v) / Math.max(dt, 1e-3); B.v = v; B.x -= Math.sin(B.ry) * v * dt; B.z -= Math.cos(B.ry) * v * dt;
          for (const w of wheels) w.rotation.x -= v * dt / 0.5;
          B.a = (B.a || 0) + (Math.max(-3, Math.min(3, a)) - (B.a || 0)) * Math.min(1, dt * 5);
        },
        tick: function (dt, t) {
          if (!root.visible) return;
          const run = Math.abs(B.v) > 0.2;
          B.jolt = Math.sin(t * 9.3) * Math.sin(t * 2.7) * (run ? 0.014 : 0.0015) + Math.sin(t * 31) * 0.0012;
          B.roll += ((run ? Math.sin(t * 1.7) * 0.006 : 0) - B.roll) * Math.min(1, dt * 3);
          if (B.door !== B.doorWant) { const w = dt * 1.5; B.door = B.door < B.doorWant ? Math.min(B.doorWant, B.door + w) : Math.max(B.doorWant, B.door - w); const e = B.door * B.door * (3 - 2 * B.door); leaf.rotation.y = e * 1.62; }
          pose();
        },
      };
      function pose() { root.position.set(B.x, B.jolt, B.z); root.rotation.set(0, B.ry, 0, "YXZ"); root.rotation.x = -(B.a || 0) * 0.006; root.rotation.z = B.roll; }
      return B;
    })();

    CBZ.onUpdate(41.47, function (dt) { if (CBZ.prisonRoot && CBZ.prisonRoot.visible === false) return; port.tick(dt); curtain.tick(dt); });
    CBZ.prisonIntake = {
      port: port, bus: bus, curtain: curtain, bulb: bulb, bag: bag, bagHome: bagHome, roll: roll,
      doors: { man: man, in: inDoor, out: outDoor, hearing: hDoor },
      R: { room: I, pen: { x0: PEN_X, x1: 114, z0: VG.z, z1: -98 }, inZ: IN_Z, outZ: OUT_Z, feet: FEET, wallZ: I.z0 + 0.25, counter: C, chart: CH, stall: ST, table: T,
        hearing: H, desk: TB, chairs: chairs, stool: stool, gate: VG },
      reset: function () { port.reset(); curtain.want = 0; curtain.k = 0.001; curtain.tick(1); bulb.material.emissiveIntensity = 0; bag.visible = false; bus.show(false); bus.door = bus.doorWant = 0; },
    };
  });
})();
