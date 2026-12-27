/* ============================================================
   city/lift_cab.js: what a passenger lift looks like.

   city/elevators.js owns the machine, the colliders and the ride. This file
   owns the picture of one landing: the car standing behind its doors
   (veneered wall panels between stainless strips, handrail, kick plates, a
   dropped ceiling with downlights, a stone floor with its border, the sills
   the doors run in), the car's operating panel with a button for every floor
   that lift really serves, and on the lobby side the stone surround, the
   stainless architrave, the floor indicator over the door and the call
   station.

   One landing is one geometry, drawn for every storey of a lift by one
   InstancedMesh, and the geometries are shared by every lift in the world.

   Frame of every geometry here: x across the door (metres from its centre
   line), y up from the landing's structural floor, z out from the wall the
   lift stands against toward the lobby. `hand` is the side (+1 / -1 in x) the
   call station and the operating panel are on.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !THREE.CanvasTexture) return;

  // ---- the one sheet every lift is cut from (pixels: x, y, w, h) -----------
  const S = 512;
  const CELL = {
    steel: [0, 0, 120, 252], leaf: [124, 0, 120, 252], stone: [248, 0, 120, 252], wood: [372, 0, 72, 252],
    plate: [448, 0, 60, 252],
    floor: [0, 256, 124, 124], border: [128, 256, 60, 60], sill: [128, 320, 60, 60], white: [192, 256, 28, 60],
    dark: [224, 256, 28, 60], black: [192, 320, 60, 60], sign: [256, 256, 92, 72], rating: [256, 332, 92, 48],
    lamp: [352, 256, 60, 60], cove: [416, 256, 28, 60], btn: [352, 320, 44, 44], btnOn: [400, 320, 44, 44],
    slats: [448, 256, 60, 60], key: [448, 320, 44, 44],
    up: [0, 384, 40, 52], dn: [44, 384, 40, 52], noUp: [88, 384, 40, 52], noDn: [132, 384, 40, 52], blank: [176, 384, 40, 52],
  };
  const LED = "0123456789GR-", INK = "0123456789GR-";
  for (let i = 0; i < LED.length; i++) {
    CELL["l" + LED[i]] = i < 7 ? [220 + i * 41, 384, 37, 52] : [(i - 7) * 41, 440, 37, 52];
    CELL["i" + INK[i]] = [250 + i * 20, 440, 18, 28];
  }

  function noise(g, x, y, w, h, n, dark, light, len) {
    let s = (x * 73 + y * 151 + n) | 1;
    const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) {
      g.fillStyle = r() < 0.5 ? dark : light;
      const px = x + r() * w, py = y + r() * h, L = Math.min(len * (0.3 + r()), y + h - py);
      g.fillRect(px, py, 0.6 + r() * 0.8, L);
    }
  }
  function paintSheet(g) {
    const R = function (n, f) { const c = CELL[n]; g.save(); g.beginPath(); g.rect(c[0], c[1], c[2], c[3]); g.clip(); f(c[0], c[1], c[2], c[3]); g.restore(); };
    const fill = function (x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); };
    g.fillStyle = "#8d9296"; g.fillRect(0, 0, S, S);
    // brushed stainless: the soft bands a long narrow lamp leaves on it, then the grain
    const steel = function (bands) {
      return function (x, y, w, h) {
        const q = g.createLinearGradient(x, 0, x + w, 0);
        bands.forEach(function (b) { q.addColorStop(b[0], b[1]); });
        g.fillStyle = q; g.fillRect(x, y, w, h);
        noise(g, x, y, w, h, 1500, "rgba(60,66,72,.06)", "rgba(255,255,255,.07)", 130);
        const v = g.createLinearGradient(0, y, 0, y + h);
        v.addColorStop(0, "rgba(255,255,255,.14)"); v.addColorStop(0.45, "rgba(255,255,255,0)"); v.addColorStop(1, "rgba(30,34,38,.20)");
        g.fillStyle = v; g.fillRect(x, y, w, h);
      };
    };
    R("steel", steel([[0, "#a3a8ab"], [0.22, "#b9bdbf"], [0.5, "#9aa0a4"], [0.78, "#b2b6b9"], [1, "#9ca2a5"]]));
    R("leaf", steel([[0, "#959b9f"], [0.16, "#aeb3b6"], [0.38, "#c3c7c9"], [0.6, "#a5aaae"], [1, "#8e9498"]]));
    R("plate", steel([[0, "#aeb2b5"], [0.5, "#bcc0c2"], [1, "#a8adb0"]]));
    // honed limestone, one slab with its joint round the edge
    R("stone", function (x, y, w, h) {
      fill(x, y, w, h, "#b9b2a5");
      let s = 77; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 260; i++) {
        const a = r(), px = x + r() * w, py = y + r() * h, rx = 3 + r() * 16;
        g.fillStyle = a < 0.5 ? "rgba(150,142,128,.10)" : "rgba(222,216,204,.13)";
        g.beginPath(); g.ellipse(px, py, rx, rx * (0.25 + r() * 0.4), r() * 0.5, 0, 7); g.fill();
      }
      g.strokeStyle = "rgba(128,118,102,.35)"; g.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) { let px = x - 5, py = y + (i + r()) * h / 4; g.beginPath(); g.moveTo(px, py); while (px < x + w + 5) { px += 14; py += (r() - 0.45) * 13; g.lineTo(px, py); } g.stroke(); }
      g.strokeStyle = "rgba(74,68,58,.85)"; g.lineWidth = 2; g.strokeRect(x, y, w, h);
      g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1; g.strokeRect(x + 2, y + 2, w - 4, h - 4);
    });
    // quartered walnut veneer, grain up the panel
    R("wood", function (x, y, w, h) {
      const q = g.createLinearGradient(x, 0, x + w, 0);
      q.addColorStop(0, "#6d4a2f"); q.addColorStop(0.35, "#7d573a"); q.addColorStop(0.7, "#735036"); q.addColorStop(1, "#68462d");
      g.fillStyle = q; g.fillRect(x, y, w, h);
      noise(g, x, y, w, h, 1500, "rgba(52,30,16,.11)", "rgba(168,124,84,.08)", 190);
    });
    // the car's floor: a dark honed tile with pale flecks, and its border
    R("floor", function (x, y, w, h) {
      fill(x, y, w, h, "#55565a");
      let s = 991; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 1500; i++) { g.fillStyle = r() < 0.55 ? "rgba(28,28,30,.45)" : "rgba(176,172,164,.38)"; g.fillRect(x + r() * w, y + r() * h, 0.8 + r() * 1.4, 0.8 + r() * 1.4); }
      g.strokeStyle = "rgba(20,20,22,.7)"; g.lineWidth = 1.4; g.strokeRect(x, y, w, h);
      g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
    });
    R("border", function (x, y, w, h) { fill(x, y, w, h, "#2f3033"); noise(g, x, y, w, h, 260, "rgba(12,12,14,.4)", "rgba(130,128,122,.22)", 2); });
    // an extruded aluminium sill: the grooves the door shoes run in
    R("sill", function (x, y, w, h) {
      fill(x, y, w, h, "#9a9c9d");
      for (let i = 0; i < 6; i++) { fill(x, y + 4 + i * 9.4, w, 3, "#5b5d5f"); fill(x, y + 7 + i * 9.4, w, 1.4, "#c4c6c6"); }
    });
    R("white", function (x, y, w, h) { fill(x, y, w, h, "#e6e4de"); });
    R("dark", function (x, y, w, h) { fill(x, y, w, h, "#17181a"); });
    R("black", function (x, y, w, h) { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, "#1a1c1f"); q.addColorStop(0.45, "#0b0c0d"); q.addColorStop(1, "#121315"); g.fillStyle = q; g.fillRect(x, y, w, h); });
    // the plate beside every lift: in a fire, the stairs
    R("sign", function (x, y, w, h) {
      fill(x, y, w, h, "#f2f1ec"); g.strokeStyle = "#a3201c"; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
      g.fillStyle = "#a3201c"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "800 15px Arial, sans-serif"; g.fillText("IN CASE OF", x + w / 2, y + 19); g.fillText("FIRE", x + w / 2, y + 36);
      g.fillStyle = "#1c1c1c"; g.font = "700 11px Arial, sans-serif"; g.fillText("USE THE STAIRS", x + w / 2, y + 55);
    });
    R("rating", function (x, y, w, h) {
      steel([[0, "#b4b8ba"], [1, "#a9aeb1"]])(x, y, w, h);
      g.fillStyle = "#26292c"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 12px Arial, sans-serif";
      g.fillText("1150 KG", x + w / 2, y + 15); g.font = "600 11px Arial, sans-serif"; g.fillText("15 PERSONS", x + w / 2, y + 33);
    });
    R("lamp", function (x, y, w, h) {
      g.clearRect(x, y, w, h);
      g.fillStyle = "#8f9396"; g.beginPath(); g.arc(x + w / 2, y + h / 2, 27, 0, 7); g.fill();
      const q = g.createRadialGradient(x + w / 2, y + h / 2, 2, x + w / 2, y + h / 2, 23);
      q.addColorStop(0, "#fffdf6"); q.addColorStop(0.6, "#fff3d8"); q.addColorStop(1, "#e9cf9e");
      g.fillStyle = q; g.beginPath(); g.arc(x + w / 2, y + h / 2, 23, 0, 7); g.fill();
    });
    R("cove", function (x, y, w, h) { fill(x, y, w, h, "#fff1d6"); });
    // (what stands on the panel is cut out: nothing round it is painted)
    const cut = function (x, y, w, h) { g.clearRect(x, y, w, h); };
    const button = function (ring, face) {
      return function (x, y, w, h) {
        cut(x, y, w, h);
        g.fillStyle = "#6f7478"; g.beginPath(); g.arc(x + w / 2, y + h / 2, 21, 0, 7); g.fill();
        g.fillStyle = ring; g.beginPath(); g.arc(x + w / 2, y + h / 2, 19.5, 0, 7); g.fill();
        const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, "#f4f5f5"); q.addColorStop(1, face);
        g.fillStyle = q; g.beginPath(); g.arc(x + w / 2, y + h / 2, 16, 0, 7); g.fill();
      };
    };
    R("btn", button("#8f9498", "#b9bdbf")); R("btnOn", button("#ffb02e", "#ffe2a4"));
    R("slats", function (x, y, w, h) { fill(x, y, w, h, "#b2b6b9"); for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) { g.fillStyle = "#1d1f21"; g.beginPath(); g.arc(x + 6 + i * 8, y + 6 + j * 8, 2.3, 0, 7); g.fill(); } });
    R("key", function (x, y, w, h) { fill(x, y, w, h, "#b2b6b9"); g.fillStyle = "#d6d8d9"; g.beginPath(); g.arc(x + 22, y + 22, 15, 0, 7); g.fill(); g.strokeStyle = "#5c6165"; g.lineWidth = 2; g.stroke(); fill(x + 20, y + 12, 4, 20, "#26292c"); });
    // the indicators: amber matrix on black glass
    const arrow = function (up, on) {
      return function (x, y, w, h) {
        fill(x, y, w, h, "#0b0c0d"); g.fillStyle = on ? "#ff9d2a" : "#2b2118"; const c = x + w / 2, m = y + h / 2, k = up ? -1 : 1;
        g.beginPath(); g.moveTo(c, m + 17 * k); g.lineTo(c + 13, m - 1 * k); g.lineTo(c + 5, m - 1 * k); g.lineTo(c + 5, m - 16 * k); g.lineTo(c - 5, m - 16 * k); g.lineTo(c - 5, m - 1 * k); g.lineTo(c - 13, m - 1 * k); g.closePath(); g.fill();
      };
    };
    R("up", arrow(true, true)); R("dn", arrow(false, true)); R("noUp", arrow(true, false)); R("noDn", arrow(false, false));
    R("blank", function (x, y, w, h) { fill(x, y, w, h, "#0b0c0d"); });
    for (let i = 0; i < LED.length; i++) R("l" + LED[i], function (x, y, w, h) {
      fill(x, y, w, h, "#0b0c0d"); g.fillStyle = "#ff9d2a"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "700 46px 'Courier New', monospace"; g.fillText(LED[i], x + w / 2, y + h / 2 + 2);
    });
    for (let i = 0; i < INK.length; i++) R("i" + INK[i], function (x, y, w, h) {
      cut(x, y, w, h); g.fillStyle = "#202326"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "700 25px Arial, sans-serif"; g.fillText(INK[i], x + w / 2, y + h / 2 + 1);
    });
  }
  let _tex = null, _room = null, _lit = null;
  function sheet() {
    if (_tex) return _tex;
    if (CBZ.lazyCanvasTexture) _tex = CBZ.lazyCanvasTexture(S, S, paintSheet, { name: "lift-sheet" });
    else { const c = document.createElement("canvas"); c.width = c.height = S; paintSheet(c.getContext("2d")); _tex = new THREE.CanvasTexture(c); }
    _tex.anisotropy = 4; _tex._shared = true;
    return _tex;
  }
  // everything that takes the room's light
  function roomMat() {
    if (!_room) { _room = new THREE.MeshPhongMaterial({ map: sheet(), vertexColors: true, specular: 0x34373a, shininess: 34 }); _room._shared = true; }
    return _room;
  }
  // everything that is its own light: downlights, displays, button rings
  function litMat() {
    if (!_lit) { _lit = new THREE.MeshBasicMaterial({ map: sheet(), alphaTest: 0.45 }); _lit._shared = true; }
    return _lit;
  }

  // ---- a geometry in the making ---------------------------------------------
  function uvOf(name) { const c = CELL[name], p = 1.2; return [(c[0] + p) / S, 1 - (c[1] + c[3] - p) / S, (c[0] + c[2] - p) / S, 1 - (c[1] + p) / S]; }
  function Bag() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  // four corners, counter-clockwise from the front, lower left first
  Bag.prototype.quad = function (a, b, c, d, cell, shade, tint) {
    const o = this.p.length / 3, t = uvOf(cell), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
    const P = [a, b, c, d], U = [t[0], t[1], t[2], t[1], t[2], t[3], t[0], t[3]];
    for (let k = 0; k < 4; k++) {
      const q = P[k], s = typeof shade === "function" ? shade(q[0], q[1], q[2]) : shade == null ? 1 : shade;
      this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.u.push(U[k * 2], U[k * 2 + 1]);
      if (tint) this.c.push(s * tint[0], s * tint[1], s * tint[2]); else this.c.push(s, s, s);
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
    return o;
  };
  // faces: any of l r b t k f (-x +x -y +y -z +z)
  Bag.prototype.box = function (x0, x1, y0, y1, z0, z1, cell, shade, faces, tint) {
    const F = faces || "lrbtkf", self = this, q = function (a, b, c, d) { self.quad(a, b, c, d, cell, shade, tint); };
    if (F.indexOf("f") >= 0) q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    if (F.indexOf("k") >= 0) q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    if (F.indexOf("r") >= 0) q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    if (F.indexOf("l") >= 0) q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    if (F.indexOf("t") >= 0) q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (F.indexOf("b") >= 0) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  };
  // a round bar between two points
  Bag.prototype.bar = function (a, b, r, cell, shade, seg) {
    const N = seg || 8, A = new THREE.Vector3(a[0], a[1], a[2]), D = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = D.length(); D.normalize();
    const X = new THREE.Vector3(Math.abs(D.y) > 0.9 ? 1 : 0, Math.abs(D.y) > 0.9 ? 0 : 1, 0).cross(D).normalize(), Y = new THREE.Vector3().crossVectors(D, X);
    const o = this.p.length / 3, t = uvOf(cell);
    for (let k = 0; k <= N; k++) {
      const h = k / N * Math.PI * 2, c = Math.cos(h), s = Math.sin(h), nx = X.x * c + Y.x * s, ny = X.y * c + Y.y * s, nz = X.z * c + Y.z * s;
      for (let e = 0; e < 2; e++) {
        const px = A.x + nx * r + D.x * L * e, py = A.y + ny * r + D.y * L * e, pz = A.z + nz * r + D.z * L * e, w = (shade == null ? 1 : shade) * (0.82 + 0.3 * Math.max(0, ny));
        this.p.push(px, py, pz); this.n.push(nx, ny, nz); this.u.push(t[0] + (t[2] - t[0]) * (0.3 + 0.4 * Math.abs(c)), t[1] + (t[3] - t[1]) * (0.2 + 0.6 * e)); this.c.push(w, w, w);
      }
    }
    for (let k = 0; k < N; k++) { const q = o + k * 2; this.i.push(q, q + 2, q + 3, q, q + 3, q + 1); }
  };
  Bag.prototype.done = function (paint) {
    const g = new THREE.BufferGeometry(), n = this.p.length, N8 = new Int8Array(n), C8 = new Uint8Array(n);
    for (let i = 0; i < n; i++) { N8[i] = Math.round(this.n[i] * 127); C8[i] = Math.max(0, Math.min(255, Math.round(this.c[i] * 255))); }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N8, 3, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.u), 2));
    if (paint !== false) g.setAttribute("color", new THREE.BufferAttribute(C8, 3, true));
    g.setIndex(this.i); g.computeBoundingBox(); g.computeBoundingSphere();
    g._shared = true;
    return g;
  };

  const FY = 0.16, CY = 2.44;                 // the car's floor and ceiling
  // the car's own light: from the ceiling, dimmer down the walls and in the corners
  function carLight(V) {
    const X0 = V.side - 0.08;
    return function (x, y, z) {
      const h = (y - FY) / (CY - FY), e = Math.min(1, (X0 - Math.abs(x)) / 0.3 + 0.45), w = Math.min(1, (z - 0.12) / 0.3 + 0.45);
      return (0.70 + 0.30 * h) * (0.86 + 0.14 * Math.min(1, Math.max(e, w)));
    };
  }

  /* ONE LANDING. V: elevators.js CAB_STD / CAB_CMP. roof: the lobby side is
     the penthouse's own front wall, drawn by elevators.js. */
  const ROOMS = new Map();
  function room(V, hand, roof) {
    const key = V.half + "|" + hand + "|" + (roof ? 1 : 0);
    let g = ROOMS.get(key); if (g) return g;
    const B = new Bag(), sh = carLight(V);
    const X0 = V.side - 0.08, ZB = 0.16, ZC = V.gdoor - 0.235, ZF = V.gdoor + 0.315, XD = V.frameLat - 0.3, XW = V.frameLat + 0.3;
    // --- the car's walls: a dark backing, then panels standing on it ---
    const back = function (x0, x1, y0, y1) { B.box(x0, x1, y0, y1, ZB, ZB + 0.012, "wood", sh, "lrtbf"); };
    const KICK = FY + 0.13, WA = FY + 0.80, WB = FY + 0.94;      // kick plate, and the rail band between lower and upper panels
    B.quad([-X0, FY, ZB], [X0, FY, ZB], [X0, CY, ZB], [-X0, CY, ZB], "dark", 0.9);
    for (const s of [-1, 1]) B.box(s > 0 ? X0 : -X0 - 0.02, s > 0 ? X0 + 0.02 : -X0, FY, CY, ZB, ZC, "dark", 0.9, s > 0 ? "l" : "r");
    const nb = V.half > 1.2 ? 3 : 2, gp = 0.008, pw = (2 * X0 - gp * (nb + 1)) / nb;
    for (let i = 0; i < nb; i++) {
      const a = -X0 + gp + i * (pw + gp);
      back(a, a + pw, KICK + gp, WA - gp); back(a, a + pw, WB + gp, CY - 0.05);
    }
    B.box(-X0, X0, FY, KICK, ZB, ZB + 0.008, "steel", sh, "tf"); B.box(-X0, X0, WA, WB, ZB, ZB + 0.014, "steel", sh, "tbf");
    // side walls: the operating panel's side stops short of the panel
    const PZ0 = V.gdoor - 0.585, PZ1 = V.gdoor - 0.265;
    for (const s of [-1, 1]) {
      const end = s === hand ? PZ0 - gp : ZC, n = 2, w = (end - ZB - 0.02 - gp * (n + 1)) / n;
      const sx0 = s > 0 ? X0 - 0.012 : -X0, sx1 = s > 0 ? X0 : -X0 + 0.012, face = s > 0 ? "ltbkf" : "rtbkf";
      for (let i = 0; i < n; i++) {
        const a = ZB + 0.02 + gp + i * (w + gp);
        B.box(sx0, sx1, KICK + gp, WA - gp, a, a + w, "wood", sh, face); B.box(sx0, sx1, WB + gp, CY - 0.05, a, a + w, "wood", sh, face);
      }
      B.box(s > 0 ? X0 - 0.008 : -X0, s > 0 ? X0 : -X0 + 0.008, FY, KICK, ZB, end, "steel", sh, s > 0 ? "lt" : "rt");
      B.box(s > 0 ? X0 - 0.014 : -X0, s > 0 ? X0 : -X0 + 0.014, WA, WB, ZB, end, "steel", sh, s > 0 ? "ltb" : "rtb");
      // handrail on its brackets
      const rx = s * (X0 - 0.065), ry = FY + 0.87, z0 = ZB + 0.09, z1 = end - 0.12;
      B.bar([rx, ry, z0], [rx, ry, z1], 0.017, "leaf", 1.05, 10);
      for (const z of [z0 + 0.1, z1 - 0.06]) B.bar([rx, ry, z], [s * (X0 - 0.012), ry - 0.004, z], 0.008, "leaf", 0.85, 6);
      B.bar([rx, ry, z1], [s * (X0 - 0.014), ry, z1 + 0.012], 0.017, "leaf", 1, 8);
    }
    { const rz = ZB + 0.075, ry = FY + 0.87, rx = X0 - 0.075;
      B.bar([-rx, ry, rz], [rx, ry, rz], 0.017, "leaf", 1.05, 10);
      for (const x of [-rx * 0.62, rx * 0.62]) B.bar([x, ry, rz], [x, ry - 0.004, ZB + 0.012], 0.008, "leaf", 0.85, 6); }
    // front returns, seen from inside, and the reveal the doors shut into
    for (const s of [-1, 1]) {
      const a = s > 0 ? XD : -X0, b = s > 0 ? X0 : -XD;
      B.box(a, b, FY, CY, ZC, ZC + 0.02, "steel", sh, "k");
      B.box(s > 0 ? XD : -XD - 0.02, s > 0 ? XD + 0.02 : -XD, FY - 0.02, 2.4, ZC, ZF, "steel", function (x, y, z) { return (0.72 + 0.2 * y / 2.4) * (z > V.gdoor ? 0.96 : 0.86); }, s > 0 ? "l" : "r");
    }
    B.box(-XD, XD, 2.4, CY, ZC, ZC + 0.02, "steel", 0.95, "k");
    B.box(-XD, XD, 2.4, 2.41, ZC, ZF, "steel", 0.6, "b");
    // --- the operating panel ---
    {
      const x0 = hand > 0 ? X0 - 0.018 : -X0, x1 = hand > 0 ? X0 : -X0 + 0.018, fc = hand > 0 ? "ltbkf" : "rtbkf";
      B.box(x0, x1, FY + 0.02, 2.16, PZ0, PZ1, "plate", sh, fc);
      B.box(x0, x1, 2.16 + gp, CY - 0.05, PZ0, PZ1, "steel", sh, fc);
      const on = function (z0, z1, y0, y1, cell, s2) { const x = hand * (X0 - 0.0195), a = hand > 0 ? z0 : z1, b = hand > 0 ? z1 : z0; panelQuad(B, hand, x, a, b, y0, y1, cell, s2); };
      const zc = (PZ0 + PZ1) / 2;
      on(zc - 0.11, zc + 0.11, 1.84, 2.02, "black", 1);                   // the display's glass
      on(zc - 0.085, zc + 0.085, 2.055, 2.125, "rating", 0.95);
      on(zc - 0.05, zc + 0.05, 0.50, 0.60, "slats", 0.9);                 // intercom
      on(zc - 0.11, zc - 0.066, 0.52, 0.564, "key", 0.95); on(zc + 0.066, zc + 0.11, 0.52, 0.564, "key", 0.95);
    }
    // --- ceiling: a white pan with a lit slot round it, six downlights in it ---
    B.quad([-X0, CY, ZB], [X0, CY, ZB], [X0, CY, ZC], [-X0, CY, ZC], "white", 0.86);
    B.box(-X0 + 0.13, X0 - 0.13, CY - 0.055, CY - 0.012, ZB + 0.13, ZC - 0.1, "white", 0.98, "lrbkf");
    // --- floor, border and the two sills ---
    {
      const z0 = ZB, z1 = ZC + 0.005, w = 0.12, f = function (x, y, z) { return 0.82 + 0.18 * Math.min(1, Math.min(X0 - Math.abs(x), z - ZB) / 0.4); };
      const flat = function (x0, x1, a, b, cell, s2, y) { B.quad([x0, y || FY, b], [x1, y || FY, b], [x1, y || FY, a], [x0, y || FY, a], cell, s2); };
      const nx = V.half > 1.2 ? 2 : 1;
      for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) {
        const xa = -X0 + w, xw = (2 * X0 - 2 * w) / nx, za = z0 + w, zw = (z1 - z0 - 2 * w) / 2;
        flat(xa + i * xw, xa + (i + 1) * xw, za + j * zw, za + (j + 1) * zw, "floor", 1);
      }
      flat(-X0, X0, z0, z0 + w, "border", f); flat(-X0, X0, z1 - w, z1, "border", 1);
      flat(-X0, -X0 + w, z0 + w, z1 - w, "border", 1); flat(X0 - w, X0, z0 + w, z1 - w, "border", 1);
      flat(-XD, XD, z1, V.gdoor - 0.065, "sill", 1, FY + 0.001);          // the car's sill
      flat(-XD, XD, V.gdoor - 0.065, V.gdoor - 0.035, "dark", 0.6, FY - 0.03);   // the running gap
      flat(-XD, XD, V.gdoor - 0.035, ZF + 0.02, "sill", 1, FY + 0.001);     // the landing's
      B.box(-XD, XD, 0, FY + 0.001, ZF, ZF + 0.02, "sill", 0.7, "f");
    }
    // --- the lobby side ---
    if (!roof) {
      const TOP = 3.19, st = function (x, y) { return 0.86 + 0.14 * Math.min(1, y / 1.1); }, YS = [0, 1.06, 2.12, TOP];
      const lift = function (n) { return function (x, y, z) { return st(x, y, z) * (0.965 + 0.035 * ((n * 7) % 3)); }; };
      for (const s of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const a = s > 0 ? XD + 0.08 : -XW, b = s > 0 ? XW : -XD - 0.08;
          B.box(a, b, YS[j], YS[j + 1], ZF - 0.01, ZF, "stone", lift(j + (s > 0 ? 1 : 0)), "f");
          for (let k = 0; k < 2; k++) B.box(s > 0 ? XW - 0.01 : -XW, s > 0 ? XW : -XW + 0.01, YS[j], YS[j + 1], ZF * k / 2, ZF * (k + 1) / 2, "stone", lift(j + k + 2), s > 0 ? "r" : "l");
        }
        B.box(s > 0 ? XD : -XD - 0.08, s > 0 ? XD + 0.08 : -XD, 0.02, 2.4, ZF - 0.01, ZF + 0.018, "steel", st, s > 0 ? "rf" : "lf");
        B.box(s > 0 ? XD + 0.08 : -XW - 0.008, s > 0 ? XW + 0.008 : -XD - 0.08, 0, 0.13, ZF - 0.01, ZF + 0.01, "border", 0.9, "lrtf");     // skirting
        B.box(s > 0 ? XW : -XW - 0.01, s > 0 ? XW + 0.01 : -XW, 0, 0.13, 0, ZF + 0.01, "border", 0.9, s > 0 ? "rt" : "lt");
      }
      B.box(-XD - 0.08, XD + 0.08, 2.4, 2.48, ZF - 0.01, ZF + 0.018, "steel", 1, "lrtbf");
      for (let k = 0; k < 2; k++) B.box((k - 1) * (XD + 0.08), k * (XD + 0.08), 2.48, TOP, ZF - 0.01, ZF, "stone", lift(k + 4), "f");
      B.box(-0.27, 0.27, 2.585, 2.775, ZF, ZF + 0.022, "steel", 1, "lrtbf"); B.box(-0.258, 0.258, 2.597, 2.763, ZF + 0.02, ZF + 0.024, "black", 1, "f");
      const fx = -hand * (V.frameLat + 0.03); B.box(fx - 0.075, fx + 0.075, 1.42, 1.54, ZF, ZF + 0.006, "sign", 1, "lrtbf");
    }
    const cx = hand * (V.frameLat + 0.03), zf = ZF + (roof ? 0.002 : 0);
    B.box(cx - 0.055, cx + 0.055, 0.95, 1.29, zf, zf + 0.012, "plate", 1, "lrtbf");
    B.box(cx - 0.022, cx + 0.022, 0.985, 1.029, zf + 0.011, zf + 0.0135, "key", 1, "f");
    g = B.done(); g.name = "lift-room";
    ROOMS.set(key, g);
    return g;
  }
  // a quad on the car's side wall, facing the middle of the car; z `a` is on the left of whoever reads it
  function panelQuad(B, hand, x, a, b, y0, y1, cell, s) {
    return B.quad([x, y0, a], [x, y0, b], [x, y1, b], [x, y1, a], cell, s);
  }

  /* THE LIGHTS AND THE BUTTONS, one geometry per lift: its panel carries that
     lift's own floors. `stops` is the served list bottom to top, each {no,
     roof}. The record keeps where the live quads are, so a changed floor
     rewrites a few uv numbers and nothing else. */
  function lit(V, hand, roof, stops) {
    const B = new Bag(), X0 = V.side - 0.08, ZB = 0.16, ZC = V.gdoor - 0.235, ZF = V.gdoor + 0.315;
    const zc = V.gdoor - 0.425, x = hand * (X0 - 0.0215);
    const on = function (u, w, y0, y1, cell, dx) {       // u: right of the panel's centre, as read
      const a = zc + hand * (u - w / 2), b = zc + hand * (u + w / 2);
      return panelQuad(B, hand, x - hand * (dx || 0), a, b, y0, y1, cell, 1);
    };
    const nx = V.half > 1.2 ? 3 : 2;                     // downlights
    for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) {
      const lx = (i - (nx - 1) / 2) * (V.half > 1.2 ? 0.52 : 0.5), lz = ZB + 0.13 + (ZC - ZB - 0.23) * (j ? 0.74 : 0.26), r = 0.05;
      B.quad([lx - r, CY - 0.0565, lz - r], [lx + r, CY - 0.0565, lz - r], [lx + r, CY - 0.0565, lz + r], [lx - r, CY - 0.0565, lz + r], "lamp", 1);
    }
    { const a = X0 - 0.03, b = X0 - 0.115, y = CY - 0.004, z0 = ZB + 0.03, z1 = ZC - 0.02, w = 0.085;      // the lit slot
      B.quad([-a, y, z0], [a, y, z0], [a, y, z0 + w], [-a, y, z0 + w], "cove", 1); B.quad([-a, y, z1 - w], [a, y, z1 - w], [a, y, z1], [-a, y, z1], "cove", 1);
      B.quad([-a, y, z0 + w], [-b, y, z0 + w], [-b, y, z1 - w], [-a, y, z1 - w], "cove", 1); B.quad([b, y, z0 + w], [a, y, z0 + w], [a, y, z1 - w], [b, y, z1 - w], "cove", 1); }
    const D = { dir: [], d1: [], d2: [], btn: [] };
    // the car's display
    D.dir.push(on(-0.062, 0.046, 1.90, 1.96, "noUp")); D.d1.push(on(-0.002, 0.056, 1.89, 1.97, "blank")); D.d2.push(on(0.054, 0.056, 1.89, 1.97, "blank"));
    if (!roof) {
      const hq = function (x0, x1, y0, y1, cell) { return B.quad([x0, y0, ZF + 0.0255], [x1, y0, ZF + 0.0255], [x1, y1, ZF + 0.0255], [x0, y1, ZF + 0.0255], cell, 1); };
      D.dir.push(hq(-0.17, -0.085, 2.62, 2.74, "noUp")); D.d1.push(hq(-0.06, 0.03, 2.615, 2.745, "blank")); D.d2.push(hq(0.03, 0.12, 2.615, 2.745, "blank"));
    }
    // a button for every floor: columns fill from the bottom, left to right
    const n = stops.length, cols = n <= 8 ? 1 : n <= 26 ? 2 : 3, rows = Math.ceil(n / cols), y0 = 0.78, y1 = 1.78;
    const pitch = Math.min(0.085, (y1 - y0) / rows), r = Math.min(0.021, pitch * 0.42), top = Math.min(y1, y0 + 0.16 + pitch * rows);
    for (let k = 0; k < n; k++) {
      const row = Math.floor(k / cols), col = k % cols, y = top - (rows - row - 0.5) * pitch, u = (col - (cols - 1) / 2) * 0.098;
      const name = stops[k].roof ? "R" : stops[k].no <= 0 ? "G" : String(stops[k].no), lw = r * 0.95, lh = r * 1.5;
      const w = name.length * lw; let q = u - 0.024 - w + lw / 2;
      for (let c = 0; c < name.length; c++) { on(q, lw, y - lh / 2, y + lh / 2, "i" + (INK.indexOf(name[c]) >= 0 ? name[c] : "-")); q += lw; }
      D.btn.push(on(u + 0.014, r * 2, y - r, y + r, "btn", 0.004));
    }
    const g = B.done(false); g._shared = false; g.name = "lift-lights";
    return { g: g, D: D, V: V };
  }
  function setCell(g, at, cell) {
    const t = uvOf(cell), a = g.attributes.uv.array, o = at * 2;
    a[o] = t[0]; a[o + 1] = t[1]; a[o + 2] = t[2]; a[o + 3] = t[1]; a[o + 4] = t[2]; a[o + 5] = t[3]; a[o + 6] = t[0]; a[o + 7] = t[3];
  }
  // the displays read floor `no` (a stop of the list, roof or not); dir -1 0 1; lamp = the button that is lit, or -1
  function show(L, no, isRoof, dir, lamp) {
    const s = isRoof ? "R" : no <= 0 ? "G" : String(no), c1 = "l" + (s.length > 1 ? s[0] : s), c2 = s.length > 1 ? "l" + s[1] : "blank";
    for (let i = 0; i < L.D.dir.length; i++) {
      setCell(L.g, L.D.dir[i], dir > 0 ? "up" : dir < 0 ? "dn" : "noUp");
      setCell(L.g, L.D.d1[i], CELL[c1] ? c1 : "blank"); setCell(L.g, L.D.d2[i], CELL[c2] ? c2 : "blank");
    }
    if (L.lamp !== lamp) {
      if (L.lamp >= 0 && L.D.btn[L.lamp] != null) setCell(L.g, L.D.btn[L.lamp], "btn");
      if (lamp >= 0 && L.D.btn[lamp] != null) setCell(L.g, L.D.btn[lamp], "btnOn");
      L.lamp = lamp;
    }
    L.g.attributes.uv.needsUpdate = true;
  }

  // ---- the pieces that move or change, as unit geometries -------------------
  // a door panel: 1 x 1 x 1, brushed, a dark meeting edge
  let _leaf = null, _btn = null, _lamp = null;
  function leaf() {
    if (_leaf) return _leaf;
    const B = new Bag(), s = function (x, y) { return 0.8 + 0.2 * (y + 0.5); };
    B.box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5, "leaf", s, "lrtbkf");
    _leaf = B.done(); _leaf.name = "lift-leaf"; return _leaf;
  }
  // the two call buttons on their plate, faces out along +z, centred on the pair
  function buttons() {
    if (_btn) return _btn;
    const list = [];
    for (const y of [0.036, -0.036]) {
      const c = new THREE.CylinderGeometry(0.0195, 0.0205, 0.012, 18); c.rotateX(Math.PI / 2); c.translate(0, y, 0); list.push(c.toNonIndexed()); c.dispose();
    }
    const P = [], N = [];
    for (const g of list) { P.push.apply(P, Array.from(g.attributes.position.array)); N.push.apply(N, Array.from(g.attributes.normal.array)); g.dispose(); }
    _btn = new THREE.BufferGeometry();
    _btn.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); _btn.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
    _btn.computeBoundingSphere(); _btn._shared = true; _btn.name = "lift-button"; return _btn;
  }
  // the hall lantern: an up and a down lens over the door
  function lantern() {
    if (_lamp) return _lamp;
    const P = [], N = [], tri = function (a, b, c) { P.push(a[0], a[1], 0, b[0], b[1], 0, c[0], c[1], 0); for (let i = 0; i < 3; i++) N.push(0, 0, 1); };
    tri([-0.024, 0.006], [0.024, 0.006], [0, 0.046]); tri([0.024, -0.006], [-0.024, -0.006], [0, -0.046]);
    _lamp = new THREE.BufferGeometry();
    _lamp.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); _lamp.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
    _lamp.computeBoundingSphere(); _lamp._shared = true; _lamp.name = "lift-lantern"; return _lamp;
  }

  CBZ.liftCab = { room: room, lit: lit, show: show, leaf: leaf, buttons: buttons, lantern: lantern, roomMat: roomMat, litMat: litMat, FLOOR: FY };
})();
