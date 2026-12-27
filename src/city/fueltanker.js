/* ============================================================
   city/fueltanker.js — HIGH-CRAFT CYLINDRICAL FUEL TANKER TRUCK.

   Built on CBZ.cityCarKit (same PBR materials, real wheels, dual rear axles,
   beveled cab geometry, chrome trim, canvas DOT UN-1203 FLAMMABLE placards)
   so it stands shoulder-to-shoulder with emergencykit.js's Fire Engine.

   Registers:
     - CBZ.carStyleBuilders.tanker  (builds the 9.8 m 3-axle tanker body)
     - CBZ.spawnFuelTanker(x, z, heading, opts)  (spawns a drivable tanker)
     - Automatically parks delivery tankers near intact gas stations and
       mixes fuel tankers into Gang City road traffic.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  if (!window.THREE) return;
  const THREE = window.THREE;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const geoCache = Object.create(null);
  function cached(key, fn) {
    let g = geoCache[key];
    if (!g) { g = fn(); g._shared = true; geoCache[key] = g; }
    return g;
  }
  const k3 = (a) => a.map((v) => (+v).toFixed(3)).join("|");

  function rbGeo(w, h, d, r) {
    return cached("tk_rb|" + k3([w, h, d, r]), function () {
      r = Math.max(0.004, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
      const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3).toNonIndexed();
      const P = g.attributes.position, N = g.attributes.normal;
      const H = [w / 2, h / 2, d / 2], I = [w / 2 - r, h / 2 - r, d / 2 - r];
      const map = (c, ax) => {
        const a = Math.abs(c), s = c < 0 ? -1 : 1;
        return s * (a > 0.4 ? H[ax] : a > 0.1 ? I[ax] : 0);
      };
      for (let i = 0; i < P.count; i++) {
        const x = map(P.getX(i), 0), y = map(P.getY(i), 1), z = map(P.getZ(i), 2);
        const cx = clamp(x, -I[0], I[0]), cy = clamp(y, -I[1], I[1]), cz = clamp(z, -I[2], I[2]);
        let nx = x - cx, ny = y - cy, nz = z - cz;
        const l = Math.hypot(nx, ny, nz);
        if (l > 1e-6) {
          nx /= l; ny /= l; nz /= l;
          P.setXYZ(i, cx + nx * r, cy + ny * r, cz + nz * r);
          N.setXYZ(i, nx, ny, nz);
        } else P.setXYZ(i, x, y, z);
      }
      g.computeBoundingSphere();
      return g;
    });
  }

  function put(root, geo, mat, x, y, z, rx, ry, rz, sx, sy, sz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    if (sx != null || sy != null || sz != null) m.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.noSeal = true;
    root.add(m);
    return m;
  }

  function RB(root, mat, x0, x1, y0, y1, z0, z1, r) {
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
    return put(root, rbGeo(w, h, d, r == null ? 0.035 : r), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }

  // ---- Canvas Hazmat UN-1203 FLAMMABLE Diamond Placard & Tank Stripe ----
  let _placardMat = null, _stripeMat = null;
  function placardMat() {
    if (_placardMat) return _placardMat;
    if (typeof document === "undefined") return new THREE.MeshStandardMaterial({ color: 0xcc221b });
    const c = document.createElement("canvas"); c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 256, 256);
    g.save();
    g.translate(128, 128);
    g.rotate(Math.PI / 4);
    g.fillStyle = "#c81d18";
    g.fillRect(-86, -86, 172, 172);
    g.strokeStyle = "#f4f4f0";
    g.lineWidth = 8;
    g.strokeRect(-76, -76, 152, 152);
    g.restore();
    // white center band with UN 1203
    g.fillStyle = "#f6f6f2";
    g.fillRect(58, 102, 140, 52);
    g.fillStyle = "#111316";
    g.font = "900 42px -apple-system,Segoe UI,sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("1203", 128, 130);
    // flame icon above
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(128, 42);
    g.quadraticCurveTo(148, 66, 138, 86);
    g.quadraticCurveTo(128, 94, 118, 86);
    g.quadraticCurveTo(108, 66, 128, 42);
    g.fill();
    // class 3 digit at bottom
    g.fillStyle = "#ffffff";
    g.font = "900 26px -apple-system,Segoe UI,sans-serif";
    g.fillText("3", 128, 198);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    _placardMat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.42, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 });
    _placardMat._shared = true;
    return _placardMat;
  }

  function sideStripeMat() {
    if (_stripeMat) return _stripeMat;
    if (typeof document === "undefined") return new THREE.MeshStandardMaterial({ color: 0xc81d18 });
    const c = document.createElement("canvas"); c.width = 512; c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#c81d18"; g.fillRect(0, 12, 512, 104);
    g.fillStyle = "#f4f4f0"; g.fillRect(0, 12, 512, 10); g.fillRect(0, 106, 512, 10);
    g.fillStyle = "#ffffff";
    g.font = "900 48px -apple-system,Segoe UI,sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("FLAMMABLE · FUEL", 256, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    _stripeMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.36, metalness: 0.18, polygonOffset: true, polygonOffsetFactor: -2 });
    _stripeMat._shared = true;
    return _stripeMat;
  }

  // ---- Shared PBR materials for the tanker ----
  const M = {};
  function mats() {
    const K = CBZ.cityCarKit;
    if (!M.steel) {
      M.cab = K && K.paintMat ? K.paintMat("tankerCab", 0xe6e8eb, { metalness: 0.35, roughness: 0.32, envMapIntensity: 0.95 })
        : new THREE.MeshStandardMaterial({ color: 0xe6e8eb, metalness: 0.35, roughness: 0.32 });
      M.accent = K && K.paintMat ? K.paintMat("tankerAccent", 0xc41e1a, { metalness: 0.38, roughness: 0.30, envMapIntensity: 0.95 })
        : new THREE.MeshStandardMaterial({ color: 0xc41e1a, metalness: 0.38, roughness: 0.30 });
      M.steel = new THREE.MeshStandardMaterial({ color: 0xd4dae0, metalness: 0.82, roughness: 0.22, envMapIntensity: 1.15 });
      M.steelRing = new THREE.MeshStandardMaterial({ color: 0x9fa7b0, metalness: 0.78, roughness: 0.34 });
      M.chrome = K && K.chromeMat ? K.chromeMat() : new THREE.MeshStandardMaterial({ color: 0xdfe4ea, metalness: 0.92, roughness: 0.14 });
      M.dark = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.25, roughness: 0.78 });
      M.chassis = new THREE.MeshStandardMaterial({ color: 0x262a31, metalness: 0.35, roughness: 0.72 });
      M.brass = new THREE.MeshStandardMaterial({ color: 0xc89e3c, metalness: 0.75, roughness: 0.34 });
      M.glass = K && K.glassMat ? K.glassMat() : new THREE.MeshStandardMaterial({ color: 0x162632, metalness: 0.7, roughness: 0.12, transparent: true, opacity: 0.82 });
      M.head = K && K.lightFrontMat ? K.lightFrontMat() : new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe9b5, emissiveIntensity: 1.1 });
      M.tail = K && K.lightTailMat ? K.lightTailMat() : new THREE.MeshStandardMaterial({ color: 0xd82018, emissive: 0xc81610, emissiveIntensity: 0.95 });
      M.amber = new THREE.MeshStandardMaterial({ color: 0xffa820, emissive: 0xff9200, emissiveIntensity: 0.9 });
      M.seat = new THREE.MeshStandardMaterial({ color: 0x2c2f36, roughness: 0.85, metalness: 0.05 });
      for (const k in M) if (M[k]) M[k]._shared = true;
    }
    return M;
  }

  /* ============================================================
     BUILD THE 3-AXLE CYLINDRICAL FUEL TANKER TRUCK (forward = +Z)
     Length ~9.8 m (z: -4.9 .. +4.9), Width 2.55 m, Height 3.35 m
     ============================================================ */
  function buildFuelTanker() {
    const K = CBZ.cityCarKit;
    const m = mats();
    const root = new THREE.Group();
    root.name = "fuel-tanker";

    // ---- 1. HEAVY LADDER CHASSIS & BUMPER ----
    for (const s of [-1, 1]) {
      put(root, cached("tk_rail", () => new THREE.BoxGeometry(0.16, 0.26, 9.2)), m.chassis, s * 0.48, 0.78, -0.05);
      // saddle fuel tanks under cab steps
      put(root, cached("tk_sad", () => new THREE.CylinderGeometry(0.26, 0.26, 1.35, 14)), m.steelRing, s * 1.02, 0.68, 2.35, Math.PI / 2, 0, 0);
      // cab entry steps
      put(root, cached("tk_stp", () => new THREE.BoxGeometry(0.24, 0.05, 0.78)), m.chrome, s * 1.16, 0.56, 2.45);
    }
    // crossmembers
    for (const cz of [-4.4, -2.9, -1.2, 0.6, 2.2, 4.1]) {
      put(root, cached("tk_xmem", () => new THREE.BoxGeometry(1.12, 0.20, 0.16)), m.chassis, 0, 0.78, cz);
    }
    // polished stainless front bumper + rear ICC underride crash bar
    RB(root, m.chrome, -1.28, 1.28, 0.44, 0.88, 4.62, 4.92, 0.05);
    RB(root, m.dark, -1.24, 1.24, 0.48, 0.76, -4.92, -4.68, 0.03);
    for (const s of [-1, 1]) {
      put(root, cached("tk_mud", () => new THREE.BoxGeometry(0.62, 0.58, 0.05)), m.dark, s * 0.94, 0.42, -4.55);
      // rear curved aluminum fender over tandem duals
      put(root, cached("tk_fend", () => new THREE.BoxGeometry(0.72, 0.08, 2.85)), m.steelRing, s * 0.95, 1.24, -2.95);
    }

    // ---- 2. CONVENTIONAL HEAVY DAY-CAB TRACTOR (z: 1.75 .. 4.70) ----
    // Hood & sloped nose
    RB(root, m.cab, -0.92, 0.92, 0.96, 1.98, 3.20, 4.66, 0.08);
    // Red racing/fleet stripe down hood & doors
    RB(root, m.accent, -0.94, 0.94, 1.26, 1.48, 3.22, 4.68, 0.02);
    // Front wheel fenders
    for (const s of [-1, 1]) {
      RB(root, m.cab, s * 0.90, s * 1.25, 0.88, 1.66, 3.25, 4.58, 0.07);
      // headlights in chrome bezels + amber turn signals
      put(root, cached("tk_hl", () => new THREE.BoxGeometry(0.32, 0.18, 0.08)), m.head, s * 0.98, 1.24, 4.61);
      put(root, cached("tk_tlf", () => new THREE.BoxGeometry(0.14, 0.14, 0.08)), m.amber, s * 1.18, 1.24, 4.59);
    }
    // Chrome radiator grille + horizontal louvers
    RB(root, m.chrome, -0.68, 0.68, 1.02, 1.90, 4.62, 4.72, 0.04);
    for (let gy = 1.12; gy <= 1.80; gy += 0.13) {
      put(root, cached("tk_gl", () => new THREE.BoxGeometry(1.18, 0.045, 0.06)), m.dark, 0, gy, 4.71);
    }
    // Cab lower body + doors
    const DZ = [2.085, 3.020]; K.cabTub(root, m.cab, { x: 1.18, y0: 0.92, floor: 1.26, y1: 2.02, zB: 1.78, zF: 3.26, z0: DZ[0], z1: DZ[1] });
    for (const s of [-1, 1]) for (const q of [[1.80, DZ[0] - 0.006], [DZ[1] + 0.006, 3.24]]) RB(root, m.accent, s * 1.17, s * 1.196, 1.24, 1.48, q[0], q[1], 0.006);
    // the doors: the stripe runs over them
    for (const s of [1, -1]) K.plateDoor(root, { id: s > 0 ? "FL" : "FR", side: s, x: 1.184, t: 0.07, z0: DZ[0], z1: DZ[1], zu: 2.955, y0: 0.975, y1: 2.668, belt: 2.005, paint: m.cab, glass: m.glass, dark: m.dark, chrome: m.chrome, pull: 1.72,
      extra: function (g, X, Z) { RB(g, m.accent, X(-0.002), X(0.012), 1.24, 1.48, Z(DZ[0] + 0.006), Z(DZ[1] - 0.006), 0.004); } });
    // Cab greenhouse (roof, rear bulkhead, pillars, tinted windshield + side glass)
    RB(root, m.cab, -1.14, 1.14, 2.66, 2.94, 1.80, 3.10, 0.07);
    RB(root, m.cab, -1.14, 1.14, 2.00, 2.72, 1.78, 2.04, 0.04);
    for (const s of [-1, 1]) {
      // A-pillars & B-pillars
      put(root, cached("tk_ap", () => new THREE.BoxGeometry(0.10, 0.72, 0.12)), m.cab, s * 1.08, 2.34, 3.06, -0.22, 0, 0);
      // West-Coast chrome mirrors on twin brackets
      put(root, cached("tk_mir", () => new THREE.BoxGeometry(0.06, 0.44, 0.18)), m.chrome, s * 1.38, 2.28, 3.02);
      put(root, cached("tk_mbr", () => new THREE.BoxGeometry(0.24, 0.03, 0.03)), m.chrome, s * 1.26, 2.46, 3.02);
      put(root, cached("tk_mbr", () => new THREE.BoxGeometry(0.24, 0.03, 0.03)), m.chrome, s * 1.26, 2.10, 3.02);
      // a grab handle behind each door
      put(root, cached("tk_hdl", () => new THREE.BoxGeometry(0.05, 0.36, 0.04)), m.chrome, s * 1.20, 1.72, 2.02);
      // Twin gleaming vertical chrome exhaust stacks behind cab!
      put(root, cached("tk_exh", () => new THREE.CylinderGeometry(0.075, 0.08, 2.35, 12)), m.chrome, s * 1.06, 2.25, 1.62);
      put(root, cached("tk_ext", () => new THREE.CylinderGeometry(0.075, 0.075, 0.32, 10)), m.chrome, s * 1.06, 3.48, 1.54, -0.45, 0, 0);
    }
    // Sloped front windshield + sun visor + 5 amber clearance lamps
    put(root, cached("tk_ws", () => new THREE.BoxGeometry(2.04, 0.68, 0.06)), m.glass, 0, 2.34, 3.10, -0.22, 0, 0);
    RB(root, m.chrome, -1.14, 1.14, 2.66, 2.76, 3.08, 3.26, 0.02);
    for (let li = -2; li <= 2; li++) {
      put(root, cached("tk_cl", () => new THREE.BoxGeometry(0.11, 0.06, 0.09)), m.amber, li * 0.42, 2.95, 3.08);
    }
    // the room: the one solver every cab uses (seats, wheel, dials; whoever drives it is seen)
    K.dressCabin(root, { cabW: 2.20, zR: 1.95, zF: 3.16, zTR: 2.05, zTF: 3.02, roofW: 2.16, beltY: 2.015, roofY: 2.655, floorY: 1.285, rows: 1, seatLayout: "cab2", doorSpans: [DZ], doors: [1, -1].map((s) => ({ id: s > 0 ? "FL" : "FR", side: s, row: 0, z0: DZ[0], z1: DZ[1] })) }, { style: "tanker" });

    // ---- 3. THE ICONIC POLISHED CYLINDRICAL FUEL TANK (z: -4.55 .. +1.35) ----
    const tankGroup = new THREE.Group();
    tankGroup.name = "tanker_cylinder";
    const tankY = 2.16, tankR = 1.08, tankLen = 5.45, tankZ = -1.62;
    // Main polished stainless cylinder barrel (axis along Z)
    const barrel = put(tankGroup, cached("tk_cyl", () => new THREE.CylinderGeometry(tankR, tankR, tankLen, 28)), m.steel, 0, tankY, tankZ, Math.PI / 2, 0, 0);
    barrel.name = "tanker_barrel";
    // Elliptical front & rear tank end domes
    const domeGeo = cached("tk_dome", () => new THREE.SphereGeometry(tankR, 24, 14));
    put(tankGroup, domeGeo, m.steel, 0, tankY, tankZ + tankLen / 2, 0, 0, 0, 1, 1, 0.42);
    put(tankGroup, domeGeo, m.steel, 0, tankY, tankZ - tankLen / 2, 0, 0, 0, 1, 1, 0.42);
    // 4 structural reinforcement rings & steel cradle saddles bolting cylinder to chassis
    const ringGeo = cached("tk_ring", () => new THREE.TorusGeometry(tankR + 0.025, 0.042, 8, 28));
    for (const rz of [-3.95, -2.40, -0.85, 0.70]) {
      put(tankGroup, ringGeo, m.steelRing, 0, tankY, rz);
      put(tankGroup, cached("tk_crad", () => new THREE.BoxGeometry(1.56, 0.58, 0.24)), m.chassis, 0, 1.12, rz);
    }
    // Top aluminum grated catwalk + twin rollover safety coaming rails + 3 dome hatches
    put(tankGroup, cached("tk_cat", () => new THREE.BoxGeometry(0.76, 0.05, tankLen + 0.15)), m.steelRing, 0, tankY + tankR + 0.05, tankZ);
    for (const s of [-1, 1]) {
      put(tankGroup, cached("tk_railT", () => new THREE.BoxGeometry(0.06, 0.16, tankLen + 0.2)), m.chrome, s * 0.44, tankY + tankR + 0.14, tankZ);
    }
    const hatchGeo = cached("tk_htch", () => new THREE.CylinderGeometry(0.28, 0.30, 0.16, 14));
    for (const hz of [-3.35, -1.62, 0.12]) {
      put(tankGroup, hatchGeo, m.chrome, 0, tankY + tankR + 0.12, hz);
      put(tankGroup, cached("tk_hcap", () => new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12)), m.accent, 0, tankY + tankR + 0.22, hz);
    }
    // Curved cylindrical & elliptical-dome patches for the FLAMMABLE stripes and
    // UN-1203 hazmat placards so decals hug the stainless tank within ~5 mm instead
    // of floating 10–18 cm off the curved cylinder and rear dome as flat planes.
    const _decalNoop = function () {};
    function cylPatchGeo(key, R, lenZ, arcH, sideSign, yOff, segH) {
      return cached(key, function () {
        const rows = segH || 12;
        const midTh = Math.asin(clamp(yOff / R, -0.82, 0.82));
        const dTh = arcH / R;
        const halfL = lenZ * 0.5;
        const pos = [], nrm = [], uv = [], idx = [];
        for (let j = 0; j <= rows; j++) {
          const v = j / rows;
          const th = midTh + (v - 0.5) * dTh;
          const ct = Math.cos(th), st = Math.sin(th);
          const x = sideSign * R * ct, y = R * st;
          const nx = sideSign * ct, ny = st;
          for (let i = 0; i <= 1; i++) {
            const u = i;
            const z = sideSign > 0 ? (halfL - u * lenZ) : (-halfL + u * lenZ);
            pos.push(x, y, z);
            nrm.push(nx, ny, 0);
            uv.push(u, v);
          }
        }
        for (let j = 0; j < rows; j++) {
          const r0 = j * 2, r1 = r0 + 2;
          idx.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeBoundingSphere();
        return g;
      });
    }
    function domePatchGeo(key, R, zScale, w, h, yOff, segs) {
      return cached(key, function () {
        const n = segs || 10;
        const pos = [], nrm = [], uv = [], idx = [];
        const r2 = R * R, rz2 = (R * zScale) * (R * zScale);
        for (let j = 0; j <= n; j++) {
          const v = j / n;
          const y = yOff + (v - 0.5) * h;
          for (let i = 0; i <= n; i++) {
            const u = i / n;
            const x = (0.5 - u) * w;
            const rem = Math.max(0.01, r2 - x * x - y * y);
            const z = -zScale * Math.sqrt(rem);
            let nx = x / r2, ny = y / r2, nz = z / rz2;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl; ny /= nl; nz /= nl;
            pos.push(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006);
            nrm.push(nx, ny, nz);
            uv.push(u, v);
          }
        }
        const stride = n + 1;
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const a = j * stride + i, b = a + 1, c = a + stride, d = c + 1;
            idx.push(a, b, d, a, d, c);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeBoundingSphere();
        return g;
      });
    }
    function tagTankDecal(mesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.raycast = _decalNoop;
      mesh.userData.decal = true;
      mesh.userData.noHit = true;
      mesh.userData.goreDecal = true;
      return mesh;
    }
    const decalR = tankR + 0.005;
    for (const s of [-1, 1]) {
      const sk = s > 0 ? "R" : "L";
      const sGeo = cylPatchGeo("tk_stpl_c_" + sk, decalR, 3.05, 0.54, s, 0.08, 12);
      const pGeo = cylPatchGeo("tk_plq_c_" + sk, decalR, 0.70, 0.70, s, -0.10, 12);
      tagTankDecal(put(tankGroup, sGeo, sideStripeMat(), 0, tankY, tankZ + 0.16));
      tagTankDecal(put(tankGroup, pGeo, placardMat(), 0, tankY, tankZ - 1.82));
      // Under-belly pipe manifold, hose tube & brass discharge valves
      put(tankGroup, cached("tk_htube", () => new THREE.CylinderGeometry(0.095, 0.095, 4.8, 10)), m.steelRing, s * 0.96, 1.24, tankZ, Math.PI / 2, 0, 0);
      for (let vi = 0; vi < 3; vi++) {
        put(tankGroup, cached("tk_valv", () => new THREE.CylinderGeometry(0.065, 0.065, 0.22, 8)), m.brass, s * 0.98, 1.02, -0.55 - vi * 0.42, 0, 0, Math.PI / 2);
      }
    }
    // Rear end-cap UN-1203 diamond placard curved onto the elliptical dome + rear access ladder
    const rearPlacGeo = domePatchGeo("tk_rplq_d", tankR, 0.42, 0.72, 0.72, 0.05, 10);
    tagTankDecal(put(tankGroup, rearPlacGeo, placardMat(), 0, tankY, tankZ - tankLen / 2));
    for (const s of [-1, 1]) {
      put(tankGroup, cached("tk_ladr", () => new THREE.CylinderGeometry(0.025, 0.025, 2.35, 6)), m.chrome, 0.52 + s * 0.19, 2.05, -4.64, 0.12, 0, 0);
    }
    for (let ry = 1.05; ry <= 3.05; ry += 0.28) {
      put(tankGroup, cached("tk_rung", () => new THREE.CylinderGeometry(0.018, 0.018, 0.38, 6)), m.chrome, 0.52, ry, -4.64 + (ry - 2.05) * 0.12, 0, 0, Math.PI / 2);
    }
    // Rear quad red LED taillights + amber markers
    for (const s of [-1, 1]) {
      put(tankGroup, cached("tk_rtl", () => new THREE.BoxGeometry(0.22, 0.14, 0.06)), m.tail, s * 0.88, 0.68, -4.93);
      put(tankGroup, cached("tk_rtl2", () => new THREE.BoxGeometry(0.14, 0.14, 0.06)), m.amber, s * 1.10, 0.68, -4.93);
    }
    root.add(tankGroup);

    // ---- 4. 3 AXLES OF REAL WHEELS (front steer + tandem dual rear axles) ----
    if (K && K.makeWheel) {
      const R = 0.52, W = 0.30, dualGap = 0.32;
      const addAxle = function (z, dual) {
        for (const s of [-1, 1]) {
          const wh = K.makeWheel(R, W, 0xcfd4da, 0.55);
          wh.rotation.z = -s * Math.PI / 2;
          wh.position.set(s * 1.08, R, z);
          root.add(wh);
          if (dual) {
            const tw = K.makeWheel(R, W * 0.96, 0xcfd4da, 0.55);
            tw.rotation.z = -s * Math.PI / 2;
            tw.position.set(s * (1.08 - dualGap), R, z);
            root.add(tw);
          }
        }
      };
      addAxle(3.92, false);   // front steer axle
      addAxle(-2.22, true);   // rear tandem 1 (duals)
      addAxle(-3.58, true);   // rear tandem 2 (duals)
    }

    root.userData.isFuelTanker = true;
    return root;
  }

  CBZ.carStyleBuilders = CBZ.carStyleBuilders || {};
  CBZ.carStyleBuilders.tanker = buildFuelTanker;
  CBZ.buildFuelTankerMesh = buildFuelTanker;

  /* ============================================================
     PUBLIC SPAWNER — CBZ.spawnFuelTanker(x, z, heading, opts)
     Registers a full drivable, shootable Fuel Tanker in CBZ.cityCars.
     ============================================================ */
  CBZ.spawnFuelTanker = function (x, z, heading, opts) {
    opts = opts || {};
    const A = CBZ.city && CBZ.city.arena;
    const parent = opts.parent || (A && A.root) || CBZ.scene;
    if (!parent || !CBZ.cityRegisterVehicle) return null;
    const grp = buildFuelTanker();
    const gy = opts.y != null ? opts.y : (CBZ.floorAt ? CBZ.floorAt(x, z, 20) : 0);
    grp.position.set(x, isFinite(gy) ? gy : 0, z);
    grp.rotation.y = heading || 0;
    grp.userData.dynamic = true;
    parent.add(grp);
    const car = CBZ.cityRegisterVehicle(grp, {
      body: "truck", style: "tanker", persist: opts.persist !== false,
      heading: heading || 0,
      model: { name: "Fuel Tanker", value: 38000, rarity: 0.12, body: "truck", style: "tanker" },
      dims: { width: 2.55, length: 9.8, height: 3.35, wheelbase: 6.4 },
      color: 0xd4dae0,
      ai: !!opts.ai,
    });
    if (car) {
      car.style = "tanker";
      car._isFuelTanker = true;
      car._tankHp = opts.tankHp != null ? opts.tankHp : 55;
      car._tankMaxHp = car._tankHp;
      car._tankLeaks = [];
      car._tankExploded = false;
      car._fuelCap = 260;
      car._fuel = 260;
      car._playerCarFeel = { class: "truck", accel: 0.52, top: 0.74, turn: 0.48, grip: 0.70, brake: 0.56, drift: 1.05, roll: 1.4 };
    }
    return car;
  };

  /* ============================================================
     AUTO-STOCK GAS STATIONS & ARTERIALS WITH FUEL TANKERS
     Parks a delivery tanker beside gas stations (clear of pumps)
     and puts cruising fuel tankers onto the city road grid.
     ============================================================ */
  let _stockedWorld = null;
  function stockFuelTankers() {
    const g = CBZ.game;
    if (!g || g.mode !== "city") return;
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.root || !CBZ.cityCars || !CBZ.cityRegisterVehicle) return;
    if (_stockedWorld === A) return;
    _stockedWorld = A;

    const stations = (CBZ.fuelStations || []).slice().sort(function (a, b) {
      return Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z);
    });
    let parked = 0;
    for (let i = 0; i < stations.length && parked < 6; i++) {
      const st = stations[i];
      if (!st || st.destroyed) continue;
      // Only stock stations with enough forecourt lane width near the playable core
      if (Math.hypot(st.x, st.z) > 2200) continue;
      const w2 = st.w2 || (st.full ? 12 : 9);
      if (w2 < 8.5) continue;
      const cs = Math.cos(st.rotY || 0), sn = Math.sin(st.rotY || 0);
      // Park neatly in the right-hand delivery lane clear of pumps (+4.0) & curb (+w2)
      const lx = st.full ? 7.4 : Math.min(w2 - 1.8, 6.4), lz = -5.2;
      const wx = st.x + lx * cs + lz * sn;
      const wz = st.z - lx * sn + lz * cs;
      const hdg = (st.rotY || 0) + Math.PI; // nose pointing out toward the road
      const car = CBZ.spawnFuelTanker(wx, wz, hdg, { persist: true, ai: false });
      if (car) { car._deliveryStation = st; parked++; }
    }
  }

  if (CBZ.onUpdate) {
    CBZ.onUpdate(19.4, function () {
      if (CBZ.game && CBZ.game.mode === "city" && CBZ.city && CBZ.city.arena && CBZ.cityCars && CBZ.cityCars.length > 0) {
        stockFuelTankers();
      }
    });
  }
})();
