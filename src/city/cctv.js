/* ============================================================
   city/cctv.js — security cameras and the monitors that show them
   (flag CCTV_V1, default true).

   OWNER: "Computers on desks — one of the purposes of them is cameras.
   Add cameras to the game, and there's a purpose for computers."
   OWNER (2026-12-04): "all the cameras that you see when you're in one of
   those rooms are pointed outside. And that doesn't make a lot of sense.
   And they're kind of in dumb places."

   WHAT A REAL INSTALL LOOKS LIKE (the placement rules below follow it):
     • Every entrance is covered twice: from OUTSIDE, by a camera on the
       facade near the corner looking ALONG the wall at the door and the
       pavement in front of it, and from INSIDE, by a ceiling dome a few
       metres in that looks back at the door, so a face is caught as it
       walks in. Mount height ~2.5-3.5 m; higher than ~4 m loses faces.
     • Inside, a camera high in a back corner sees the whole floor.
     • The money gets its own camera: the teller line from behind the
       counter, the vault door. The control room itself is on camera.
     • The back and the side of the building (alley, loading, parking,
       dumpsters) are covered from the corners, looking along the walls.
     • City cameras sit at INTERSECTIONS, on the pole at the corner, looking
       into the junction. Not on a random lamp halfway down a block.
     • Nothing hangs in mid-air, stands in a roadway, or points at a wall.

   SO THE SECURITY ROOM OF A BUILDING WATCHES THAT BUILDING. A building with
   a control room (interior_programs.js `securityroom`), a guarded trade
   (bank, gun store, jeweller, casino, security firm, civic halls) or a
   security desk is a SITE: it gets its own set of cameras laid out from its
   own shell (door, walls, floors, vault), and every monitor registered in
   that building shows those cameras and nothing else. Monitors that belong
   to nobody (the security company's wall, the federal ops video wall) show
   the CITY NETWORK: street cameras plus the outside cameras of every site.

   THE HEAD AIMS. A camera is a fixed mount (wall plate + arm, lamp-shaft
   clamp, pole cap, ceiling dome or pendant) plus a bullet head on a ball
   knuckle that pans and tilts toward what it watches. The feed is rendered
   from the lens of that head, so what is on the monitor is exactly where
   the camera in the world is pointing.

   API
     CBZ.cctvCameras                 every camera record (phone app reads it)
     CBZ.cctvSite(b, opts)           declare building b a site (idempotent)
     CBZ.cctvAddScreen(x,y,z,nx,nz,o) a monitor face; o.b ties it to a site
     CBZ.cctvPhoneFeed               the phone Cams app's own live feed
     CBZ.cctvRenderNow(opts)         synchronous render (headless captures)
     CBZ.cctvGeo.wall(pitch)         merged wall camera (gunstore.js)

   OFF: CBZ.CONFIG.CCTV_V1 = false removes the whole layer.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  if (CBZ.CONFIG.CCTV_V1 == null) CBZ.CONFIG.CCTV_V1 = true;

  // ---- tunables -----------------------------------------------------------
  const RT_W = 256, RT_H = 144;        // monitor feed resolution (CCTV-grade)
  const PHONE_RT_W = 320, PHONE_RT_H = 200;
  const FEED_CHANNELS = 6;             // distinct live feeds at once (a 2x3 wall)
  const SCREEN_RANGE = 26;             // monitors within this of the player get a feed
  const SCREEN_RANGE2 = SCREEN_RANGE * SCREEN_RANGE;
  const READ_RANGE = 22;               // the viewer must be this close to read a monitor
  const READ_RANGE2 = READ_RANGE * READ_RANGE;
  const FEED_HZ = 2;                   // monitor renders per second, round-robin (real CCTV cadence)
  const PHONE_FEED_HZ = 8;
  const LOS_EVERY = 0.25;
  const OVERLAY_POOL = 16;
  const SEQ_SEC = 8;                   // a site with more cameras than channels sequences them
  const NET_CYCLE_SEC = 4.5;           // the city network wall steps through its cameras
  const EXT_MOUNT_H = 3.45;            // outside, on a wall that told nobody where its cornice is: over a shop's fascia (2.48..3.23)
  const IN_MOUNT_MAX = 3.0;            // interior wall cameras: faces stay readable
  const PENDANT_OVER = 3.4;            // ceilings higher than this get a pendant drop
  const PENDANT_TO = 3.1;              // ...down to this height over the floor
  const STREET_CAM_H = 5.0;            // the arm's height on a lamp shaft
  const STREET_CAM_MAX = 10;
  const STREET_SPACING = 140;          // metres between two junction cameras
  const POLE_H = 4.4;                  // free-standing site pole
  const MAX_PAN = 80 * Math.PI / 180;  // a head on an arm cannot look back into its wall
  const FOV_EXT = 62, FOV_IN = 78, FOV_STREET = 58, FOV_DEFAULT = 64;
  const FEED_TINT = 0xc2d0dc;
  const PHONE_FEED_TINT = 0xeaf4f2;
  const SCREEN_GAP = 0.018;
  const FEED_FAR_FULL = 80, FEED_FAR_MIN = 60, SCOPE_PAD = 18, SCOPE_MEASURES = 24;

  // ---- public buses -------------------------------------------------------
  CBZ.cctvCameras = CBZ.cctvCameras || [];
  const screens = [];
  CBZ.cctvScreens = screens;
  const sites = new Map();             // building record -> site
  const pendingSites = [];
  let layoutGen = 0;                   // bumps whenever a site is (re)laid
  let poolCounts = {};
  let siteSerial = 0;
  function uniqueSites() {
    const out = new Set();
    for (const s of sites.values()) if (!s.merged) out.add(s);
    return out;
  }
  // ONE BUILDING, ONE SITE. The control room on floor 1 hands in its shell
  // record; the city pass hands in the lot's building. When those are two
  // objects for one building, the second folds into the first: the room camera
  // joins, both records point at the one site, and there is one set of cameras.
  function canonical(s) {
    if (!s.lot) s.lot = lotOfBuilding(s.b);
    const cb = s.lot && s.lot.building;
    if (!cb || cb === s.b) return s;
    const other = sites.get(cb);
    if (!other || other === s) { sites.set(cb, s); if (s.recs.indexOf(cb) < 0) s.recs.push(cb); return s; }
    // fold s into other
    for (const r of s.recs) { sites.set(r, other); if (other.recs.indexOf(r) < 0) other.recs.push(r); }
    if (s.room && !other.room) { other.room = s.room; if (other.laid) { other.laid = false; pendingSites.push(other); } }
    if (!s.interior) other.interior = other.interior && s.interior;
    for (const c of s.cams) dropCam(c);
    s.cams.length = 0;
    s.merged = other;
    return other;
  }

  CBZ.cctvAddScreen = function (x, y, z, nx, nz, opts) {
    if (!CBZ.CONFIG.CCTV_V1) return;
    const L = Math.hypot(nx || 0, nz || 0) || 1;
    const ux = (nx || 0) / L, uz = (nz != null ? nz : 1) / L;
    for (let i = 0; i < screens.length; i++) {
      const s = screens[i];
      if (Math.abs(s.x - x) < 0.14 && Math.abs(s.y - y) < 0.14 && Math.abs(s.z - z) < 0.14) return;
    }
    if (screens.length >= 4000) return;
    const o = opts || null;
    const w = (o && o.w > 0.05) ? +o.w : 0.5;
    const h = (o && o.h > 0.05) ? +o.h : 0.3;
    const ch = (o && o.channel != null && isFinite(o.channel))
      ? (((o.channel | 0) % FEED_CHANNELS) + FEED_CHANNELS) % FEED_CHANNELS
      : (screens.length % FEED_CHANNELS);
    screens.push({ x: x, y: y, z: z, nx: ux, nz: uz, w: w, h: h, channel: ch,
      b: (o && o.b) || null, losT: -1e9, losClear: false });
  };

  // A building becomes a site. Called from the build path (security rooms,
  // security desks) and from the city pass (guarded trades). The layout waits
  // for the first tick, when the arena, its lots and every collider exist.
  //   opts.room     { mount:{x,y,z}, normal:{x,z}, aim:{x,y,z} } world coords —
  //                 the control room's own camera
  //   opts.interior false → outside cameras only (the gun store dresses its
  //                 own sales floor, see gunstore.js cityWatch)
  CBZ.cctvSite = function (b, opts) {
    if (!CBZ.CONFIG.CCTV_V1 || !b) return null;
    let s = sites.get(b);
    if (!s) {
      // (a building that was freed with its district is watched by nobody: core/citystream.js letGo)
      sites.forEach(function (q, k) { const u = k.group && k.group.userData; if (!u || !u._cbzFreed) return; sites.delete(k); const i = q.recs.indexOf(k); if (i >= 0) q.recs.splice(i, 1); if (!q.recs.length) { for (const c of q.cams) dropCam(c); q.cams.length = 0; const w = pendingSites.indexOf(q); if (w >= 0) pendingSites.splice(w, 1); } });
      s = { b: b, recs: [b], lot: null, name: null, cams: [], laid: false, room: null, interior: true, id: "site" + (++siteSerial) };
      sites.set(b, s);
      pendingSites.push(s);
    }
    if (opts) {
      if (opts.room && !s.room) { s.room = opts.room; if (s.laid) { s.laid = false; pendingSites.push(s); } }
      if (opts.interior === false) s.interior = false;
      if (opts.lot) s.lot = opts.lot;
    }
    return s;
  };

  // ========================================================================
  //  GEOMETRY — mounts never tilt; only the head pans and tilts on its knuckle.
  // ========================================================================
  function col(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }
  const _e3 = new THREE.Euler(), _q3 = new THREE.Quaternion(), _p3 = new THREE.Vector3(), _s3 = new THREE.Vector3(1, 1, 1);
  function T(x, y, z) { return new THREE.Matrix4().makeTranslation(x, y, z); }
  function TR(rx, ry, rz, x, y, z) {
    _e3.set(rx || 0, ry || 0, rz || 0); _q3.setFromEuler(_e3);
    return new THREE.Matrix4().compose(_p3.set(x, y, z), _q3, _s3);
  }
  function Z(x, y, z) { return TR(Math.PI / 2, 0, 0, x, y, z); }      // (a thing made along +Y, laid along +Z)

  // rgb: one colour, or a function of the corner in the part's own frame (what black glass shows of the sky is painted on)
  function bakePart(geo, mat4, rgb) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position, n = p.count, c = new Float32Array(n * 3), f = typeof rgb === "function";
    for (let i = 0; i < n; i++) { const q = f ? rgb(p.getX(i), p.getY(i), p.getZ(i)) : rgb; c[i * 3] = q[0]; c[i * 3 + 1] = q[1]; c[i * 3 + 2] = q[2]; }
    if (mat4) g.applyMatrix4(mat4);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return g;
  }
  function mergeParts(parts) {
    let nPos = 0;
    for (const g of parts) nPos += g.attributes.position.count;
    const pos = new Float32Array(nPos * 3), nrm = new Float32Array(nPos * 3), c = new Float32Array(nPos * 3);
    let op = 0;
    for (const g of parts) {
      pos.set(g.attributes.position.array, op);
      if (g.attributes.normal) nrm.set(g.attributes.normal.array, op);
      c.set(g.attributes.color.array, op);
      op += g.attributes.position.array.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    out.setAttribute("color", new THREE.BufferAttribute(c, 3));
    out.computeBoundingSphere();
    for (const g of parts) g.dispose && g.dispose();
    return out;
  }
  // a turned part: [[radius, height], ...] about +Y, listed from the bottom up
  function lathe(prof, seg, rgb, mat4) {
    return bakePart(new THREE.LatheGeometry(prof.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), seg), mat4, rgb);
  }
  // a bent pipe or a cable through points
  function pipe(pts, r, seg, steps, rgb) {
    const c = new THREE.CatmullRomCurve3(pts.map(function (q) { return new THREE.Vector3(q[0], q[1], q[2]); }), false, "centripetal");
    return bakePart(new THREE.TubeGeometry(c, steps, r, seg, false), null, rgb);
  }
  const disc = function (r, seg, mat4, rgb) { return bakePart(new THREE.CircleGeometry(r, seg), mat4, rgb); };

  // White paint: a graphite camera is the same thing under instanceColor (TONES), so its black parts stay black.
  const C_BODY = col(0xe6e7e4), C_SEAM = col(0x8f9290), C_ZINC = col(0x8b9197), C_SCREW = col(0x55595d),
    C_CABLE = col(0x17181a), C_IRLED = col(0x2b1a1c), C_RING = col(0x33383d), C_LENS = col(0x0a1119), C_GLINT = col(0xa9bccb);
  const TONES = [0xffffff, 0x4a4f55];
  // black glass: darkest low down, with a band of sky across its upper part
  function glass(r) {
    return function (x, y) {
      const u = Math.max(0, Math.min(1, (y + x * 0.35) / r * 0.5 + 0.5)), k = 0.035 + 0.13 * u * u;
      return [k * 0.86, k * 0.96, k * 1.12];
    };
  }
  function smoke(r) {
    return function (x, y) {      // (a tinted bubble hanging from its rim: the light over it lies round the rim)
      const u = Math.max(0, Math.min(1, 1 + y / r)), k = 0.05 + 0.17 * u * u * u;
      return [k * 0.92, k * 0.98, k * 1.06];
    };
  }
  // a lens behind its glass, facing +Z at the origin: a black barrel, the coated front element, one glint
  function lensParts(r) {
    return [
      disc(r * 1.42, 16, T(0, 0, 0.0008), C_RING), disc(r * 1.2, 16, T(0, 0, 0.0014), col(0x0d0e10)),
      disc(r, 14, T(0, 0, 0.002), function (x, y) { const k = Math.max(0, (y - x) / r); return [C_LENS[0] + 0.03 * k, C_LENS[1] + 0.07 * k, C_LENS[2] + 0.13 * k]; }),
      disc(r * 0.24, 6, T(-r * 0.36, r * 0.4, 0.0026), C_GLINT),
    ];
  }

  /* THE BULLET. 72 mm across and 225 long over its sun shield, on a two-axis joint: the origin is the tilt axle, the
     head looks along +Z, `pitch` bakes a tilt in (the instanced heads get theirs from the matrix). */
  const HEAD_AXIS = 0.056;                                        // the body's middle over the axle
  const HEAD_LENS = { x: 0, y: HEAD_AXIS, z: 0.16 };              // lens glass, knuckle-relative, unrotated
  // the shield: a rolled strip `half` radians either side of the top, 2 mm thick, its brow longer than its cheeks
  function visor(r, half, z0, z1, cut, rgb) {
    const N = 12, t = 0.002, P = [], I = [], at = function (i, q, z) { const a = -half + 2 * half * i / N; return [Math.sin(a) * q, Math.cos(a) * q, z]; };
    const brow = function (i) { const u = Math.abs(2 * i / N - 1); return z1 - cut * u * u; };
    const quad = function (a, b, c, d) { const n = P.length / 3; P.push.apply(P, a.concat(b, c, d)); I.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (let i = 0; i < N; i++) {
      quad(at(i, r, z0), at(i, r, brow(i)), at(i + 1, r, brow(i + 1)), at(i + 1, r, z0));
      quad(at(i + 1, r - t, z0), at(i + 1, r - t, brow(i + 1)), at(i, r - t, brow(i)), at(i, r - t, z0));
      quad(at(i, r - t, brow(i)), at(i + 1, r - t, brow(i + 1)), at(i + 1, r, brow(i + 1)), at(i, r, brow(i)));
      quad(at(i + 1, r - t, z0), at(i, r - t, z0), at(i, r, z0), at(i + 1, r, z0));
    }
    // its lower edges are turned in to the body
    quad(at(0, 0.0355, z0), at(0, 0.0355, brow(0)), at(0, r, brow(0)), at(0, r, z0));
    quad(at(N, r, z0), at(N, r, brow(N)), at(N, 0.0355, brow(N)), at(N, 0.0355, z0));
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const q = g.toNonIndexed(); q.computeVertexNormals();
    // (rolled, not folded: the corners of the two skins take the roll's own direction)
    const p = q.attributes.position, n = q.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const l = Math.hypot(p.getX(i), p.getY(i)) || 1, k = (n.getX(i) * p.getX(i) + n.getY(i) * p.getY(i)) / l;
      if (Math.abs(k) > 0.8) n.setXYZ(i, Math.sign(k) * p.getX(i) / l, Math.sign(k) * p.getY(i) / l, 0);
    }
    return bakePart(q, null, rgb);
  }
  function housingParts(pitch) {
    const up = T(0, HEAD_AXIS, 0), face = 0.1512, parts = [];
    const on = function (g) { g.applyMatrix4(up); parts.push(g); };
    on(lathe([[0, -0.047], [0.022, -0.047], [0.0305, -0.0435], [0.0345, -0.036], [0.036, -0.022], [0.036, 0.121], [0.0352, 0.1215]], 20, C_BODY, Z(0, 0, 0)));
    on(lathe([[0.0352, 0.1215], [0.0352, 0.1235]], 20, C_SEAM, Z(0, 0, 0)));
    on(lathe([[0.0352, 0.1235], [0.0368, 0.1245], [0.0375, 0.13], [0.0375, 0.147], [0.0367, 0.1525], [0.0348, 0.155], [0.0328, 0.1548], [0.0322, face]], 20, C_BODY, Z(0, 0, 0)));
    on(disc(0.0324, 20, T(0, 0, face), glass(0.0324)));
    for (let k = 0; k < 12; k++) {
      const a = (k + 0.5) * Math.PI / 6;
      on(disc(0.0031, 6, T(Math.cos(a) * 0.0232, Math.sin(a) * 0.0232, face + 0.0008), C_IRLED));
    }
    for (const g of lensParts(0.0098)) { g.applyMatrix4(T(0, 0, face)); on(g); }
    on(visor(0.0405, 1.42, -0.034, 0.178, 0.026, C_BODY));
    on(bakePart(new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 8), T(0, 0.0415, 0.05), C_SCREW));      // the shield's thumbscrew
    // the foot cast under the body, down to the tilt axle and the cheek screws on it
    parts.push(bakePart(new THREE.CylinderGeometry(0.0125, 0.0175, 0.026, 12), T(0, 0.0125, 0), C_BODY));
    parts.push(bakePart(new THREE.BoxGeometry(0.026, 0.01, 0.056), T(0, 0.0215, 0.006), C_BODY));
    parts.push(bakePart(new THREE.CylinderGeometry(0.0145, 0.0145, 0.033, 12), TR(0, 0, Math.PI / 2, 0, 0, 0), C_BODY));
    parts.push(bakePart(new THREE.CylinderGeometry(0.0062, 0.0062, 0.053, 6), TR(0, 0, Math.PI / 2, 0, 0, 0), C_SCREW));
    if (pitch) { const M = TR(-pitch, 0, 0, 0, 0, 0); for (const g of parts) g.applyMatrix4(M); }
    return parts;
  }
  function headGeo() { return mergeParts(housingParts(0)); }

  // Mounts. Origin = the contact with the support; +Z = away from it.
  const KNUCKLE = { wall: { x: 0, y: 0.034, z: 0.094 } };
  // a round junction box on the wall, its arm, the pan joint the head turns on, and the cable down into the wall
  function wallMountParts() {
    const k = KNUCKLE.wall, P = [
      lathe([[0.0565, 0], [0.0565, 0.026], [0.0545, 0.0315], [0.0495, 0.0345], [0.022, 0.0355], [0.0175, 0.04], [0.0155, 0.05], [0.0155, k.z]], 20, C_BODY, Z(0, 0, 0)),
      lathe([[0.0572, 0.021], [0.0572, 0.0222]], 20, C_SEAM, Z(0, 0, 0)),
      lathe([[0, -0.0195], [0.013, -0.0195], [0.018, -0.0165], [0.0195, -0.011], [0.0195, 0.004], [0.0185, 0.005]], 14, C_BODY, T(0, 0, k.z)),
      lathe([[0.0178, 0.005], [0.0178, 0.0065]], 14, C_SEAM, T(0, 0, k.z)),
      lathe([[0.0195, 0.0065], [0.0195, 0.017], [0.017, 0.0195], [0, 0.0195]], 14, C_BODY, T(0, 0, k.z)),
      // gland, cable, and the plug where it goes in
      bakePart(new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 6), T(0, -0.061, 0.0165), C_CABLE),
      bakePart(new THREE.CylinderGeometry(0.006, 0.0075, 0.01, 8), T(0, -0.071, 0.0165), C_CABLE),
      pipe([[0, -0.072, 0.0165], [0, -0.1, 0.018], [0.004, -0.118, 0.0195], [0.008, -0.113, 0.009], [0.009, -0.106, -0.004]], 0.0036, 6, 10, C_CABLE),
      bakePart(new THREE.CylinderGeometry(0.0095, 0.011, 0.004, 10), Z(0.009, -0.107, 0.002), C_CABLE),
    ];
    for (const s of [-1, 1]) for (const y of [0.004, 0.013]) P.push(bakePart(new THREE.BoxGeometry(0.009, 0.014, 0.024), T(s * 0.0212, y + 0.0175, k.z), C_BODY));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 2; P.push(bakePart(new THREE.CylinderGeometry(0.004, 0.004, 0.002, 6), Z(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.0355), C_SCREW)); }
    return P;
  }

  /* THE DOME. A cast ring 118 mm across, a smoked bubble under it. `y` is what it hangs from; the lens is a patch of its
     own (eyeGeo) turned to what the camera watches. */
  const DOME_R = 0.0435, DOME_DROP = 0.0405;
  function domeParts(y, z) {
    const M = T(0, y, z || 0);
    return [
      lathe([[0.0465, -0.0405], [0.0535, -0.04], [0.0572, -0.036], [0.059, -0.0285], [0.059, -0.006], [0.0575, 0]], 22, C_BODY, M),
      lathe([[0.0432, -0.0425], [0.0465, -0.0425], [0.0468, -0.04]], 22, C_CABLE, M),
      bakePart(new THREE.SphereGeometry(DOME_R, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), T(0, y - DOME_DROP, z || 0), smoke(DOME_R)),
    ];
  }
  function domeGeo() { return mergeParts(domeParts(0, 0)); }
  // the lens seen through a bubble of radius 1, looking along +Z
  function eyeGeo() {
    const a = 0.3, cap = function (ang, r, rgb) {
      const g = new THREE.SphereGeometry(r, 14, 3, 0, Math.PI * 2, 0, ang); return bakePart(g, Z(0, 0, 0), rgb);
    };
    return mergeParts([cap(a * 1.5, 1.012, col(0x24282c)), cap(a * 1.24, 1.02, col(0x0b0c0e)), cap(a, 1.028, col(0x0f1c29)),
      bakePart(new THREE.CircleGeometry(0.07, 6), T(-0.1, 0.11, 1.03), C_GLINT)]);
  }

  // The gooseneck: a flange on the wall, a swept arm, a bell the dome screws up into.
  const GOOSE = { y: -0.062, z: 0.205 };                         // where its dome hangs
  function gooseArm(z0) {
    return [
      pipe([[0, 0, z0], [0, 0.004, z0 + 0.05], [0, 0.026, z0 + 0.115], [0, 0.034, z0 + 0.16], [0, 0.016, z0 + 0.192], [0, -0.022, z0 + 0.2]], 0.0165, 10, 14, C_BODY),
      lathe([[0.057, -0.0625], [0.0595, -0.058], [0.0575, -0.05], [0.046, -0.04], [0.029, -0.032], [0.0215, -0.022], [0.0165, -0.018]], 20, C_BODY, T(0, 0, z0 + 0.2)),
    ];
  }
  function gooseParts() {
    const P = gooseArm(0.005).concat(domeParts(GOOSE.y, GOOSE.z));
    P.push(lathe([[0.056, 0], [0.056, 0.007], [0.053, 0.0105], [0.032, 0.013], [0.022, 0.02], [0.0165, 0.032]], 20, C_BODY, Z(0, 0, 0)));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; P.push(bakePart(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 6), Z(Math.cos(a) * 0.043, Math.sin(a) * 0.043, 0.0125), C_ZINC)); }
    return P;
  }
  /* ON A CORNER: a folded steel saddle lies on both walls, and the arm stands out of it on the diagonal. The origin is the
     arris of the wall, +Z the diagonal between the two faces. */
  const CORNER = { y: -0.062, z: 0.238 };
  function cornerParts() {
    const s = Math.SQRT1_2, P = [];
    const plan = [[0.105 * s, -0.105 * s], [0.143 * s, -0.067 * s], [0.052, 0.036], [-0.052, 0.036], [-0.143 * s, -0.067 * s], [-0.105 * s, -0.105 * s], [0, 0]];
    const S = new THREE.Shape(plan.map(function (q) { return new THREE.Vector2(q[0], -q[1]); }));
    P.push(bakePart(new THREE.ExtrudeGeometry(S, { depth: 0.13, bevelEnabled: false }), TR(-Math.PI / 2, 0, 0, 0, -0.065, 0), C_BODY));
    for (const k of [-1, 1]) {      // the ears it is bolted through, flat on either wall
      const M = TR(0, k * Math.PI / 4, 0, k * 0.125 * s, 0, -0.125 * s).multiply(T(0, 0, 0.003));
      P.push(bakePart(new THREE.BoxGeometry(0.09, 0.13, 0.006), M, C_BODY));
      for (const y of [-0.045, 0.045]) P.push(bakePart(new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 6), M.clone().multiply(Z(k * 0.028, y, 0.005)), C_ZINC));
    }
    P.push(lathe([[0.046, 0], [0.046, 0.005], [0.03, 0.009], [0.0165, 0.022]], 16, C_BODY, Z(0, 0, 0.036)));
    return P.concat(gooseArm(0.038), domeParts(CORNER.y, CORNER.z));
  }

  // The turret: a ring screwed to the wall or the ceiling (+Z away from it), and the ball that turns in it.
  const TURRET = { z: 0.038, r: 0.0385 };
  function turretGeo() {
    return mergeParts([
      lathe([[0.053, 0], [0.053, 0.018], [0.0505, 0.0245], [0.045, 0.028], [0.0402, 0.0282], [0.0385, 0.02]], 22, C_BODY, Z(0, 0, 0)),
      lathe([[0.0537, 0.0125], [0.0537, 0.0138]], 22, C_SEAM, Z(0, 0, 0)),
    ]);
  }
  function ballGeo() {
    const R = TURRET.r, f = 0.0315, a = Math.acos(f / R), P = [
      bakePart(new THREE.SphereGeometry(R, 20, 10, 0, Math.PI * 2, a, Math.PI - a), Z(0, 0, 0), C_BODY),
      lathe([[R * Math.sin(a), f], [R * Math.sin(a) - 0.0018, f + 0.0012], [R * Math.sin(a) - 0.003, f - 0.0004]], 20, C_BODY, Z(0, 0, 0)),
      disc(R * Math.sin(a) - 0.0028, 20, T(0, 0, f), glass(0.022)),
    ];
    for (const g of lensParts(0.0072)) { g.applyMatrix4(T(0, 0.004, f)); P.push(g); }
    for (const s of [-1, 1]) P.push(disc(0.0036, 8, T(s * 0.0115, -0.0085, f + 0.0008), C_IRLED));
    return mergeParts(P);
  }

  // Under a high ceiling a dome hangs on a pipe: unit length along -Y from the origin (instance scale.y = length).
  function rodGeo() { return mergeParts([lathe([[0.0135, -1], [0.0135, 0]], 10, C_BODY)]); }
  function capGeo() { return mergeParts([lathe([[0.0135, -0.03], [0.022, -0.026], [0.048, -0.008], [0.05, 0]], 18, C_BODY)]); }

  /* THE STREET CAMERA: a pan-tilt dome under a sun shield, 210 mm across, hung from an arm that is banded to the pole, and
     lower down the locked box with its power and its radio. The origin is the pole's own middle at the arm's height. */
  const PTZ = { y: -0.33, z: 0.6, r: 0.078 };
  function ptzParts() {
    const dark = C_CABLE, M = T(0, 0, PTZ.z), y = PTZ.y;
    return [
      pipe([[0, 0, 0.14], [0, 0.03, 0.26], [0, 0.085, 0.42], [0, 0.092, 0.54], [0, 0.055, PTZ.z - 0.008], [0, -0.03, PTZ.z]], 0.024, 10, 16, C_BODY),
      lathe([[0.04, -0.075], [0.043, -0.07], [0.043, -0.035], [0.036, -0.026], [0.024, -0.022]], 18, C_BODY, M),
      lathe([[0.097, y + 0.105], [0.106, y + 0.105], [0.107, y + 0.112], [0.1, y + 0.17], [0.086, y + 0.215], [0.06, y + 0.242], [0.04, -0.08], [0.04, -0.072]], 22, C_BODY, M),
      lathe([[0.076, y + 0.008], [0.0855, y + 0.008], [0.0885, y + 0.014], [0.0885, y + 0.08], [0.097, y + 0.105]], 22, C_BODY, M),
      lathe([[0.0775, y], [0.0835, y], [0.0845, y + 0.008]], 22, dark, M),
      bakePart(new THREE.SphereGeometry(PTZ.r, 22, 9, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), T(0, y, PTZ.z), smoke(PTZ.r)),
    ];
  }
  // what is banded to the pole: the arm's saddle at 0, the box `down` metres under it, the conduit between
  function bandedParts(r0, r1, down) {
    const P = [], BOX = col(0xb9bdbc);
    const band = function (y, r) { P.push(lathe([[r + 0.0015, y - 0.0095], [r + 0.0015, y + 0.0095]], 16, C_ZINC)); P.push(bakePart(new THREE.BoxGeometry(0.026, 0.026, 0.012), T(-r - 0.004, y, 0), C_ZINC)); };
    band(0.055, r0); band(-0.055, r0);
    P.push(bakePart(new THREE.BoxGeometry(0.11, 0.17, 0.05), T(0, 0, r0 + 0.018), C_BODY));
    P.push(lathe([[0.044, 0.13], [0.044, 0.16], [0.032, 0.172], [0.024, 0.19]], 14, C_BODY, Z(0, 0, r0 - 0.11)));
    const y = -down, z = r1 + 0.105;
    band(y + 0.13, r1); band(y - 0.13, r1);
    P.push(bakePart(new THREE.BoxGeometry(0.3, 0.4, 0.17), T(0, y, z), BOX));
    P.push(bakePart(new THREE.BoxGeometry(0.284, 0.384, 0.012), T(0, y, z + 0.0885), col(0xc6cac8)));          // its door, in a gasket's gap
    P.push(bakePart(new THREE.BoxGeometry(0.34, 0.012, 0.215), TR(0.06, 0, 0, 0, y + 0.211, z + 0.008), BOX));     // rain hood
    P.push(bakePart(new THREE.BoxGeometry(0.018, 0.06, 0.012), T(0.115, y, z + 0.099), C_SCREW));                 // swing handle
    for (const s of [-1, 1]) P.push(bakePart(new THREE.CylinderGeometry(0.006, 0.006, 0.04, 6), T(-0.144, y + s * 0.13, z + 0.09), C_SCREW));
    for (const s of [-1, 1]) P.push(bakePart(new THREE.BoxGeometry(0.06, 0.035, 0.05), T(0, y + s * 0.13, r1 + 0.012), C_ZINC));
    P.push(pipe([[0.09, y + 0.2, z - 0.03], [0.09, y + 0.3, z - 0.035], [0.075, y + 0.42, r0 + 0.012], [0.07, -0.16, r0 + 0.012], [0.045, -0.075, r0 + 0.02]], 0.0105, 7, 12, C_ZINC));
    return P;
  }
  function lampArmGeo() { return mergeParts(ptzParts().concat(bandedParts(0.121, 0.13, 1.55))); }
  // a pole of its own where there is no lamp to hang it on
  const POLE_ARM_Y = POLE_H - 0.18;
  function poleParts() {
    const POLE = col(0x7d8388), DARK = col(0x4a4f54), P = [
      bakePart(new THREE.BoxGeometry(0.34, 0.022, 0.34), T(0, 0.036, 0), DARK),
      lathe([[0.215, 0], [0.215, 0.012], [0.2, 0.025], [0, 0.025]], 18, col(0x8b8880)),
      lathe([[0.082, 0.047], [0.058, POLE_H], [0.052, POLE_H + 0.02], [0, POLE_H + 0.028]], 16, POLE),
      lathe([[0.1, 0.047], [0.1, 0.062], [0.084, 0.085]], 16, POLE),
      bakePart(new THREE.BoxGeometry(0.085, 0.17, 0.02), T(0, 0.62, -0.074), POLE), bakePart(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 6), Z(0, 0.68, -0.086), DARK),
    ];
    for (const sx of [-0.13, 0.13]) for (const sz of [-0.13, 0.13]) P.push(bakePart(new THREE.CylinderGeometry(0.0125, 0.0125, 0.075, 6), T(sx, 0.06, sz), C_ZINC), bakePart(new THREE.CylinderGeometry(0.021, 0.021, 0.018, 6), T(sx, 0.056, sz), C_ZINC));
    for (const g of ptzParts().concat(bandedParts(0.062, 0.072, 1.6))) { g.applyMatrix4(T(0, POLE_ARM_Y, 0)); P.push(g); }
    return P;
  }
  function poleGeo() { return mergeParts(poleParts()); }

  // the merged straight-ahead wall camera other files stand themselves
  function headGeoWall(pitch) {
    const P = wallMountParts();
    const H = housingParts(pitch != null ? pitch : -0.36);
    const M = T(KNUCKLE.wall.x, KNUCKLE.wall.y, KNUCKLE.wall.z);
    for (const g of H) g.applyMatrix4(M);
    return mergeParts(P.concat(H));
  }
  // a ceiling dome with its lens turned (yaw, pitch), merged: for whoever builds a room's own mesh of it
  function domeOne(yaw, pitch) {
    const e = eyeGeo(); e.applyMatrix4(new THREE.Matrix4().makeScale(DOME_R, DOME_R, DOME_R));
    e.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-(pitch == null ? -0.8 : pitch), yaw || 0, 0, "YXZ"))); e.applyMatrix4(T(0, -DOME_DROP, 0));
    return mergeParts(domeParts(0, 0).concat([e]));
  }
  CBZ.cctvGeo = { wall: headGeoWall, dome: domeOne, poleGeo: poleGeo, POLE_H: POLE_H,
    goose: function () { return mergeParts(gooseParts()); }, corner: function () { return mergeParts(cornerParts()); }, lampArm: lampArmGeo, turret: turretGeo, ball: ballGeo };

  // ========================================================================
  //  WORLD HELPERS
  // ========================================================================
  function groundAt(x, z) {
    let y = 0;
    try {
      if (CBZ.cityGroundHeightAt) { const g = +CBZ.cityGroundHeightAt(x, z); if (Number.isFinite(g)) y = g; }
    } catch (e) {}
    try {
      const st = (CBZ.streetKit && CBZ.streetKit.heightAt) ? CBZ.streetKit : (CBZ.city && CBZ.city.arena && CBZ.city.arena.street);
      if (st && typeof st.heightAt === "function") { const h = +st.heightAt(x, z); if (Number.isFinite(h) && h > y) y = h; }
    } catch (e) {}
    return y;
  }
  // a solid collider (not a lamp or post) containing the point: the first one a
  // walk of the whole array would meet (systems/physics.js), asked of the few
  // near it. (All of them were walked for every 4 cm of every wall looked for:
  // half a second of the first frame in Frontier.)
  const _at = [];
  function colliderAt(px, py, pz) {
    const L = CBZ.collidersNearOrdered ? CBZ.collidersNearOrdered(px, pz, 0.01, _at) : CBZ.colliders || [];
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c) continue;
      if (px < c.minX || px > c.maxX || pz < c.minZ || pz > c.maxZ) continue;
      if (c.y0 != null && py < c.y0) continue;
      if (c.y1 != null && py > c.y1) continue;
      if ((c.maxX - c.minX) < 0.45 && (c.maxZ - c.minZ) < 0.45) continue;
      return c;
    }
    return null;
  }
  // Seat a wall plate flush on the face of the wall behind (fx,fz) along the
  // outward normal (ox,oz): returns the face point, or null when no wall.
  // The search walks INTO the wall first (a desk or a sign standing in front of
  // it must not win), then a little way out for a face that sits proud.
  function snapWall(fx, my, fz, ox, oz, reachIn, reachOut) {
    const a = reachOut != null ? reachOut : 0.35, b = reachIn != null ? reachIn : 1.25;
    const face = function (c) {
      let sx = fx, sz = fz;
      if (Math.abs(ox) > 0.5) sx = ox > 0 ? c.maxX : c.minX;
      else sz = oz > 0 ? c.maxZ : c.minZ;
      return { x: sx, y: my, z: sz };
    };
    for (let d = -0.12; d <= b; d += 0.04) {
      const c = colliderAt(fx - ox * d, my, fz - oz * d);
      if (c) return face(c);
    }
    for (let d = -0.16; d >= -a; d -= 0.04) {
      const c = colliderAt(fx - ox * d, my, fz - oz * d);
      if (c) return face(c);
    }
    return null;
  }
  function aimFrom(px, py, pz, tx, ty, tz) {
    const dx = tx - px, dy = ty - py, dz = tz - pz;
    return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz) || 1e-3) };
  }
  function wrapPi(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  // knuckle-relative offset rotated by (yaw, pitch) — the head's own frame
  function rotYP(v, yaw, pitch) {
    const cp = Math.cos(-pitch), sp = Math.sin(-pitch);
    const y1 = v.y * cp - v.z * sp, z1 = v.y * sp + v.z * cp;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    return { x: v.x * cy + z1 * sy, y: y1, z: -v.x * sy + z1 * cy };
  }

  // ========================================================================
  //  CAMERA RECORDS + MESH POOLS
  // ========================================================================
  // Every camera carries the pieces that draw it (cam._rows: [{ p: piece, x, y, z, yaw, pitch, s, tone }]); the
  // instanced pools are rebuilt from the live camera list, so dropping a camera drops its mount and head with it and
  // nothing can be left floating.
  let meshDirty = true;
  let camSerial = 0;
  function record(spec, rows) {
    const cam = Object.assign({
      id: "cctv" + (++camSerial), fov: FOV_DEFAULT, interior: false, network: true, ours: true,
    }, spec);
    const tone = cam.tone || 0; delete cam.tone;
    for (const r of rows) r.tone = tone;
    Object.defineProperty(cam, "_rows", { value: rows, enumerable: false });
    CBZ.cctvCameras.push(cam);
    meshDirty = true;
    return cam;
  }
  // metres right (x), up (y) and out (z) of a mount that faces `yaw`
  function off(x, y, z, yaw, dx, dy, dz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return { x: x + dx * c + dz * s, y: y + dy, z: z - dx * s + dz * c };
  }

  // A bullet on a wall. (mx,my,mz) = mount contact, mYaw = mount facing, target = what it watches. The head pans (never
  // more than MAX_PAN off its wall) and tilts on the knuckle; the feed comes from its lens.
  function bullet(kind, mx, my, mz, mYaw, tx, ty, tz, spec, extra) {
    const k = off(mx, my, mz, mYaw, KNUCKLE.wall.x, KNUCKLE.wall.y, KNUCKLE.wall.z);
    const a = aimFrom(k.x, k.y + HEAD_LENS.y, k.z, tx, ty, tz);
    const yaw = mYaw + Math.max(-MAX_PAN, Math.min(MAX_PAN, wrapPi(a.yaw - mYaw)));
    const pitch = Math.max(-1.2, Math.min(0.05, a.pitch)), lens = rotYP(HEAD_LENS, yaw, pitch);
    return record(Object.assign({
      kind: kind, mountKind: "wall",
      pos: { x: k.x + lens.x, y: k.y + lens.y, z: k.z + lens.z },
      aimYaw: yaw, aimPitch: pitch, mountPos: { x: mx, y: my, z: mz },
    }, spec || {}), (extra || []).concat([{ p: "wall", x: mx, y: my, z: mz, yaw: mYaw }, { p: "head", x: k.x, y: k.y, z: k.z, yaw: yaw, pitch: pitch }]));
  }
  // A turret on a wall (or, up = true, on a ceiling): the ball turns in its ring.
  function turret(kind, mx, my, mz, mYaw, up, tx, ty, tz, spec) {
    const k = up ? { x: mx, y: my - TURRET.z, z: mz } : off(mx, my, mz, mYaw, 0, 0, TURRET.z);
    const a = aimFrom(k.x, k.y, k.z, tx, ty, tz), pitch = Math.max(up ? -1.4 : -1.1, Math.min(up ? -0.12 : 0.05, a.pitch));
    const yaw = up ? a.yaw : mYaw + Math.max(-1.1, Math.min(1.1, wrapPi(a.yaw - mYaw)));
    const lens = rotYP({ x: 0, y: 0.004, z: TURRET.r }, yaw, pitch);
    return record(Object.assign({
      kind: kind, mountKind: "turret", pos: { x: k.x + lens.x, y: k.y + lens.y, z: k.z + lens.z },
      aimYaw: yaw, aimPitch: pitch, mountPos: { x: mx, y: my, z: mz },
    }, spec || {}), [{ p: "turret", x: mx, y: my, z: mz, yaw: up ? 0 : mYaw, pitch: up ? -Math.PI / 2 : 0 }, { p: "ball", x: k.x, y: k.y, z: k.z, yaw: yaw, pitch: pitch }]);
  }
  /* A dome: what it hangs from, and its bubble there (out, down, radius). The camera inside turns any way under the
     horizon, so nothing here is ever clamped to its wall. */
  const HUNG = {
    ceiling: { p: "dome", z: 0, y: -DOME_DROP, r: DOME_R },
    goose: { p: "goose", z: GOOSE.z, y: GOOSE.y - DOME_DROP, r: DOME_R },
    corner: { p: "corner", z: CORNER.z, y: CORNER.y - DOME_DROP, r: DOME_R },
    lamp: { p: "lamparm", z: PTZ.z, y: PTZ.y, r: PTZ.r },
    pole: { p: "pole", z: PTZ.z, y: POLE_ARM_Y + PTZ.y, r: PTZ.r },
  };
  function dome(kind, how, mx, my, mz, mYaw, tx, ty, tz, spec, extra) {
    const H = HUNG[how], b = off(mx, my, mz, mYaw, 0, H.y, H.z);
    const a = aimFrom(b.x, b.y, b.z, tx, ty, tz), pitch = Math.max(-1.35, Math.min(-0.03, a.pitch));
    const rows = (extra || []).concat([{ p: H.p, x: mx, y: my, z: mz, yaw: mYaw },
      { p: "eye", x: b.x, y: b.y, z: b.z, yaw: a.yaw, pitch: Math.min(pitch, -0.42), s: H.r }]);      // (its ring hides a lens nearer the horizon)
    return record(Object.assign({
      kind: kind, mountKind: how, pos: { x: b.x, y: b.y - H.r * 0.5, z: b.z },
      aimYaw: a.yaw, aimPitch: pitch, mountPos: { x: mx, y: my, z: mz },
    }, spec || {}), rows);
  }
  // under a ceiling, or on a pipe down from one too high to read a face from
  function ceilingDome(kind, x, ceilY, floorY, z, tx, ty, tz, spec) {
    const drop = ceilY - floorY > PENDANT_OVER ? ceilY - (floorY + PENDANT_TO) : 0;
    return dome(kind, "ceiling", x, ceilY - drop, z, 0, tx, ty, tz, spec, drop ? [{ p: "cap", x: x, y: ceilY, z: z }, { p: "cap", x: x, y: ceilY - drop + 0.03, z: z }, { p: "rod", x: x, y: ceilY, z: z, s: [1, Math.max(0.05, drop), 1] }] : null);
  }
  // Another file's camera (the gun store's sales floor), stood by this file so its head aims where its feed looks and it
  // draws in the shared pools: a turret on the wall inside a room, a bullet outside.
  //   { mount:{x,y,z}, normal:{x,z}, aim:{x,y,z}, name, label, kind, lot, fov, interior }
  // The caller owns its lifetime: splicing it out of CBZ.cctvCameras removes it.
  CBZ.cctvWallCam = function (o) {
    if (!CBZ.CONFIG.CCTV_V1 || !o || !o.mount || !o.normal || !o.aim) return null;
    const m = o.mount, a = o.aim, yaw = Math.atan2(o.normal.x, o.normal.z), inside = o.interior !== false;
    const spec = { name: o.name, label: o.label, lot: o.lot || null, interior: inside, network: false, fov: o.fov || FOV_IN, external: true };
    return inside ? turret(o.kind || "site", m.x, m.y, m.z, yaw, false, a.x, a.y, a.z, spec) : bullet(o.kind || "site", m.x, m.y, m.z, yaw, a.x, a.y, a.z, spec);
  };
  function standPole(kind, x, z, tx, ty, tz, spec) {
    return dome(kind, "pole", x, groundAt(x, z), z, Math.atan2(tx - x, tz - z), tx, ty, tz, spec);
  }

  /* THE PIECES: each shape once, instanced. far: what it is from across the street on a phone (core/drawpack.js
     plainForms), a tube or two in its own colours. */
  const LIE = [Math.PI / 2, 0, 0], WHITE = 0xe6e7e4, BLACK = 0x15181b;
  const domeFar = function (y, z) { return [{ tube: [0.058, 0.041], at: [0, y - 0.02, z], hex: WHITE }, { tube: [0.036, 0.034], at: [0, y - 0.058, z], hex: BLACK }]; };
  const ptzFar = function (y) {
    return [{ tube: [0.095, 0.2], at: [0, y + PTZ.y + 0.12, PTZ.z], hex: WHITE }, { tube: [0.066, 0.07], at: [0, y + PTZ.y - 0.03, PTZ.z], hex: BLACK },
      { box: [0.045, 0.045, 0.5], at: [0, y + 0.05, 0.36], hex: WHITE }, { box: [0.3, 0.42, 0.18], at: [0, y - 1.57, 0.235], hex: 0xb9bdbc }];
  };
  const PIECES = {
    wall: { name: "cctv-mount-wall", geo: function () { return mergeParts(wallMountParts()); }, far: { err: 0.012, reach: 0.11, r: 0.16, parts: [{ tube: [0.055, 0.036], at: [0, 0, 0.018], turn: LIE, hex: WHITE }, { box: [0.035, 0.05, 0.07], at: [0, 0.004, 0.075], hex: WHITE }] } },
    head: { name: "cctv-head", geo: headGeo, far: { err: 0.012, reach: 0.12, r: 0.24, parts: [{ tube: [0.039, 0.205], at: [0, 0.058, 0.062], turn: LIE, hex: WHITE }, { tube: [0.033, 0.006], at: [0, 0.056, 0.165], turn: LIE, hex: BLACK }] } },
    dome: { name: "cctv-dome", geo: domeGeo, far: { err: 0.012, reach: 0.1, r: 0.12, y: -0.04, parts: domeFar(0, 0) } },
    eye: { name: "cctv-eye", geo: eyeGeo },
    goose: { name: "cctv-goose", geo: function () { return mergeParts(gooseParts()); }, far: { err: 0.014, reach: 0.16, r: 0.3, parts: domeFar(GOOSE.y, GOOSE.z).concat([{ tube: [0.055, 0.014], at: [0, 0, 0.007], turn: LIE, hex: WHITE }, { box: [0.031, 0.034, 0.19], at: [0, 0.015, 0.1], hex: WHITE }, { tube: [0.017, 0.06], at: [0, -0.005, 0.2], hex: WHITE }]) } },
    corner: { name: "cctv-corner", geo: function () { return mergeParts(cornerParts()); }, far: { err: 0.02, reach: 0.18, r: 0.36, parts: domeFar(CORNER.y, CORNER.z).concat([{ box: [0.12, 0.13, 0.05], at: [0, 0, 0.012], hex: WHITE }, { box: [0.031, 0.034, 0.19], at: [0, 0.015, 0.13], hex: WHITE }, { tube: [0.017, 0.06], at: [0, -0.005, 0.233], hex: WHITE }]) } },
    turret: { name: "cctv-turret", geo: turretGeo },
    ball: { name: "cctv-ball", geo: ballGeo },
    rod: { name: "cctv-pendant", geo: rodGeo },
    cap: { name: "cctv-pendant-cap", geo: capGeo },
    lamparm: { name: "cctv-lamp-arm", geo: lampArmGeo, big: true, far: { err: 0.03, reach: 0.4, r: 1.4, y: -0.7, parts: ptzFar(0) } },
    pole: { name: "cctv-pole", geo: poleGeo, big: true, far: { err: 0.03, reach: 1.2, r: 2.8, y: 2.2, parts: ptzFar(POLE_ARM_Y).concat([{ tube: [0.07, POLE_H], at: [0, POLE_H / 2, 0], hex: 0x7d8388 }, { tube: [0.2, 0.04], at: [0, 0.02, 0], hex: 0x8b8880, min: 0.1 }]) } },
  };
  // a phone keeps its normals and colours a byte each, and only on the GPU
  function packed(geo) {
    if (CBZ.deviceClass !== "phone") return geo;
    for (const k of ["normal", "color"]) {
      const a = geo.attributes[k], S = a.array, n = k === "normal", q = n ? new Int8Array(S.length) : new Uint8Array(S.length), m = n ? 127 : 255;
      for (let i = 0; i < S.length; i++) q[i] = Math.max(n ? -127 : 0, Math.min(m, Math.round(S[i] * m)));
      geo.setAttribute(k, new THREE.BufferAttribute(q, 3, true));
    }
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color"]);
    return geo;
  }

  let camRoot = null;
  let builtCount = -1;
  const CCTV_CELL = 128;
  function buildCamMeshes() {
    meshDirty = false;
    builtCount = CBZ.cctvCameras.length;
    const lists = {};
    poolCounts = {};
    for (const c of CBZ.cctvCameras) {
      const R = c && c.ours && c._rows;
      if (R) for (const r of R) { (lists[r.p] || (lists[r.p] = [])).push(r); poolCounts[r.p] = (poolCounts[r.p] || 0) + 1; }
    }
    if (!camRoot) { camRoot = new THREE.Group(); camRoot.name = "cctv-cams"; CBZ.scene.add(camRoot); }
    for (let i = camRoot.children.length - 1; i >= 0; i--) {
      const m = camRoot.children[i]; camRoot.remove(m); m.dispose();
    }
    let mat = buildCamMeshes.mat;
    if (!mat) {
      // (moulded plastic and glass take a soft light; a phone draws them matt)
      mat = buildCamMeshes.mat = CBZ.deviceClass === "phone" || !THREE.MeshPhongMaterial ? new THREE.MeshLambertMaterial({ vertexColors: true })
        : new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x23262a, shininess: 34 });
      if (CBZ.softEdge) CBZ.softEdge(mat);
    }
    const o = new THREE.Object3D(), tint = new THREE.Color();
    o.rotation.order = "YXZ";
    for (const key in lists) {
      // (its shape is cut once and kept, one geometry a cell: every shape of them was cut anew whenever one camera came or went, 47 ms)
      const P = PIECES[key], list = lists[key], cells = P.cells || (P.cells = [packed(P.geo())]), geo = cells[0], byCell = new Map();
      if (!geo._shared) { geo._shared = true; geo.computeBoundingSphere(); }
      const own = geo.boundingSphere;
      for (const r of list) {
        const k = Math.floor(r.x / CCTV_CELL) + "," + Math.floor(r.z / CCTV_CELL);
        let a = byCell.get(k); if (!a) byCell.set(k, a = []);
        a.push(r);
      }
      let n = 0;
      byCell.forEach(function (sub) {
        let g = cells[n];
        if (!g) { g = cells[n] = new THREE.BufferGeometry(); for (const ak in geo.attributes) g.setAttribute(ak, geo.attributes[ak]); g._shared = true; g.boundingSphere = own; }
        n++;
        const m = new THREE.InstancedMesh(g, mat, sub.length);
        m.name = P.name;
        m.frustumCulled = true; m.castShadow = false; m.receiveShadow = false;
        m.userData.drawDist = (CBZ.isMobileDevice ? 55 : 85) * (P.big ? 1.8 : 1);
        for (let i = 0; i < sub.length; i++) {
          const r = sub[i], s = r.s == null ? 1 : r.s;
          o.position.set(r.x, r.y, r.z); o.rotation.set(-(r.pitch || 0), r.yaw || 0, 0);
          if (Array.isArray(s)) o.scale.set(s[0], s[1], s[2]); else o.scale.setScalar(s);
          o.updateMatrix();
          m.setMatrixAt(i, o.matrix);
          m.setColorAt(i, tint.setHex(TONES[r.tone] || TONES[0]));
        }
        m.instanceMatrix.needsUpdate = true;
        const box = new THREE.Box3();
        for (const r of sub) box.expandByPoint(_p3.set(r.x, r.y, r.z));
        m._cbzCellSphere = m.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        m.boundingSphere.radius += P.big ? 5 : 1;
        camRoot.add(m);
        if (P.far && CBZ.plainForms) CBZ.plainForms.add(m, P.far);
      });
    }
  }

  // ========================================================================
  //  WHERE A CAMERA CAN HANG ON A FRONT
  // ========================================================================
  /* Asked once by the shell's builder (city/buildings.js, opts.watched) while it still holds every box it drew: the four
     corners of the building and a place on each wall beside each corner, right under the lowest cornice, on a flat piece
     of what really covers the wall, with nothing standing where the arm would be. Building-local.
       o: { lists: [[x0,x1,y0,y1,z0,z1]...], w, d, top, shared: [face], door: face, fascia: a shop sign is still to be hung }
       → { corner: { "sx,sz": {x,y,z,nx,nz} }, wall: { "face,end": {x,y,z,nx,nz,arm} } }     faces: 0 -z, 1 +z, 2 -x, 3 +x
     arm: how much farther out it has to hang to see past a ledge or a sign under it. */
  CBZ.cctvSeats = function (o) {
    const hw = o.w / 2, hd = o.d / 2, NEAR = 1.7, faces = [];
    for (let s = 0; s < 4; s++) {
      const alongX = s < 2, out = s % 2 ? 1 : -1, half = alongX ? hw : hd, plane = out * (alongX ? hd : hw), L = [];
      if (!(o.shared && o.shared.indexOf(s) >= 0)) for (const list of o.lists) for (const r of list) {
        if (r[2] > 6.4 || r[3] < 2.2) continue;
        const a = alongX ? r[0] : r[4], b = alongX ? r[1] : r[5];
        if (a > -half + NEAR && b < half - NEAR) continue;
        const c = alongX ? r[4] : r[0], d = alongX ? r[5] : r[1], i = out > 0 ? c - plane : plane - d, q = out > 0 ? d - plane : plane - c;
        if (q > -0.4 && i < 0.7) L.push([a, b, r[2], r[3], i, q]);
      }
      faces.push({ s: s, alongX: alongX, out: out, half: half, plane: plane, L: L, shared: !L.length });
    }
    // how far proud of the shell's plane the wall's own surface is at (t, y); null: no wall there
    const skin = function (F, t, y) {
      let q = null, more = true;
      while (more) { more = false; for (const b of F.L) if (t > b[0] && t < b[1] && y > b[2] && y < b[3] && (q == null ? b[4] < 0.06 : b[5] > q + 0.001 && b[4] < q + 0.05)) { q = b[5]; more = true; } }
      return q;
    };
    // the plane a plate a x b would lie on there: its outermost point, if the wall under it is flat to 4 cm
    const flat = function (F, t, y, a, b) {
      let hi = -9, lo = 9;
      for (const e of [[0, 0], [-a, -b], [a, -b], [-a, b], [a, b]]) { const q = skin(F, t + e[0], y + e[1]); if (q == null) return null; hi = Math.max(hi, q); lo = Math.min(lo, q); }
      return hi - lo < 0.04 ? hi : null;
    };
    const airy = function (F, t, y, q) {        // nothing in front of it that the arm, the dome or the view would run into
      return !F.L.some(function (b) { return b[5] > q + 0.02 && b[4] < q + 0.34 && b[0] < t + 0.1 && b[1] > t - 0.1 && b[2] < y + 0.045 && b[3] > y - 0.24; });
    };
    const LOW = 2.75;
    const levels = function (F, t) {            // under each course that projects over that spot, the lowest first; then plain heights
      const floor = o.fascia && F.s === o.door ? 3.44 : LOW, H = [];
      for (const b of F.L) if (t > b[0] && t < b[1] && b[1] - b[0] > 0.8 && b[2] > floor + 0.1 && b[2] < 5.4) { const q = skin(F, t, b[2] - 0.12); if (q != null && b[5] > q + 0.05) H.push(b[2] - 0.095); }
      H.sort(function (a, b) { return a - b; });
      const top = Math.min(o.top - 0.25, 5);
      for (const y of [3.44, 3.6, 3.8, 3.3, 3.1, 2.95, 2.8, 4.1]) if (y >= floor && y < top) H.push(y);
      return H;
    };
    // how far out what is under it along that wall comes: a camera over a ledge or a sign has to look past its edge
    const ledge = function (F, t, y, q) {
      let p = o.fascia && F.s === o.door ? 0.47 - q : 0;
      for (const b of F.L) if (b[3] < y - 0.05 && b[3] > y - 1.6 && b[0] < t + 1.1 && b[1] > t - 1.1 && b[4] < q + 0.3) p = Math.max(p, b[5] - q);
      return p;
    };
    const at = function (F, t, q, y) {
      const c = F.plane + F.out * q, p = ledge(F, t, y, q), arm = p > 0.12 ? Math.min(0.55, p + 0.12 - 0.205) : 0;
      return Object.assign(F.alongX ? { x: t, y: y, z: c, nx: 0, nz: F.out } : { x: c, y: y, z: t, nx: F.out, nz: 0 }, { arm: arm > 0.03 ? arm : 0, p: p });
    };
    const res = { corner: {}, wall: {}, fascia: !!o.fascia };
    for (const F of faces) if (!F.shared) for (const e of [-1, 1]) {
      let put = null, best = 9;                // the place with the least under it to look past, the nearest to the corner among equals
      for (let k = 0; k < 8 && best > 0.12; k++) {
        const t = e * (F.half - 0.24 - k * 0.12);
        for (const y of levels(F, t)) {
          const q = flat(F, t, y, 0.06, 0.065); if (q == null || !airy(F, t, y, q)) continue;
          const c = at(F, t, q, y); if (c.p < best - 0.02) { best = c.p; put = c; } if (best <= 0.12) break;
        }
      }
      if (put) res.wall[F.s + "," + e] = put;
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const A = faces[sz > 0 ? 1 : 0], B = faces[sx > 0 ? 3 : 2]; if (A.shared || B.shared) continue;
      const tA = sx * (hw - 0.07), tB = sz * (hd - 0.07);
      for (const y of levels(A, tA).filter(function (q) { return !(o.fascia && (A.s === o.door || B.s === o.door)) || q >= 3.44; })) {
        const a = flat(A, tA, y, 0.06, 0.065), b = flat(B, tB, y, 0.06, 0.065); if (a == null || b == null) continue;
        if (!airy(A, sx * (hw + b - 0.08), y, a) || !airy(B, sz * (hd + a - 0.08), y, b) || Math.max(ledge(A, tA, y, a), ledge(B, tB, y, b)) > 0.14) continue;
        res.corner[sx + "," + sz] = { x: sx * (hw + b), y: y, z: sz * (hd + a), nx: sx * Math.SQRT1_2, nz: sz * Math.SQRT1_2 };
        break;
      }
    }
    return res;
  };
  // a trade that is watched (asked by the builders before the shell is made)
  const GUARDED = { bank: 1, guns: 1, jewelry: 1, pawn: 1, security: 1, casino: 1, cityhall: 1, courthouse: 1, federal: 1 };
  CBZ.cctvGuards = function (kind) { return CBZ.CONFIG.CCTV_V1 !== false && !!GUARDED[kind]; };

  // ========================================================================
  //  SITE LAYOUT — a building's own cameras, from its own shell.
  // ========================================================================
  // The door-relative frame every trade dresser in the game uses: n points IN
  // from the front door, t along the facade; depth 0 = front outer face,
  // depth 2*halfIn = back outer face; lat measured from the centre line.
  function frameOf(b, lot) {
    const bx = b.ox != null ? b.ox : (lot ? lot.cx : null);
    const bz = b.oz != null ? b.oz : (lot ? lot.cz : null);
    if (bx == null || bz == null) return null;
    const w = b.w || (lot && lot.w), d = b.d || (lot && lot.d);
    if (!(w > 3) || !(d > 3)) return null;
    let dx, dz;
    if (b.localDoor && b.localDoor.x != null) { dx = bx + b.localDoor.x; dz = bz + b.localDoor.z; }
    else if (b.door && b.door.x != null) { dx = b.door.x; dz = b.door.z; }
    else return null;
    let nx = 0, nz = 0;
    const ex = bx - dx, ez = bz - dz;
    if (Math.abs(ex) > 0.25 || Math.abs(ez) > 0.25) {
      if (Math.abs(ex) >= Math.abs(ez)) nx = ex > 0 ? 1 : -1; else nz = ez > 0 ? 1 : -1;
    } else if (b.localDoor && b.localDoor.nx != null) {
      if (Math.abs(b.localDoor.nx) > 0.5) nx = Math.sign(b.localDoor.nx); else nz = Math.sign(b.localDoor.nz || 1);
    } else return null;
    const tx = -nz, tz = nx;
    const halfIn = (Math.abs(nx) > 0.5 ? w : d) / 2;
    const halfTan = (Math.abs(nx) > 0.5 ? d : w) / 2;
    const doorLat = (dx - bx) * tx + (dz - bz) * tz;
    const base = (b.group && b.group.position && Number.isFinite(b.group.position.y)) ? b.group.position.y : 0;
    const floorTops = Array.isArray(b.floorTops) ? b.floorTops : null;
    const FH = b.FH > 2.4 ? b.FH : 3.2;
    // the stair core, its landing and any lift chase (building-local rects the
    // shell reserves before anything is furnished): no camera goes in there
    const keep = (b.shaftRects || []).concat(b.keepRects || []);
    return {
      reserved: function (x, z, pad) {
        const lx = x - bx, lz = z - bz, p = pad || 0;
        for (let i = 0; i < keep.length; i++) {
          const r = keep[i];
          if (r && lx > r.x0 - p && lx < r.x1 + p && lz > r.z0 - p && lz < r.z1 + p) return true;
        }
        return false;
      },
      bx: bx, bz: bz, nx: nx, nz: nz, tx: tx, tz: tz, halfIn: halfIn, halfTan: halfTan, doorLat: doorLat,
      wt: b.wt != null ? b.wt : 0.3, FH: FH, storeys: b.storeys || 1,
      floor0: base + (floorTops ? floorTops[0] : 0.14),
      ceil0: base + (floorTops && floorTops[1] != null ? floorTops[1] - 0.2 : FH - 0.2),   // under the floor-1 slab
      ground: groundAt(dx - nx * 1.5, dz - nz * 1.5),
      at: function (depth, lat) {
        return { x: bx + nx * (depth - halfIn) + tx * lat, z: bz + nz * (depth - halfIn) + tz * lat };
      },
    };
  }

  function siteName(s) {
    const b = s.b, lot = s.lot;
    return (b && b.name) || (lot && lot.building && lot.building.name)
      || (lot && lot.building && lot.building.shop && lot.building.shop.name)
      || (lot && lot.name) || "Building";
  }

  // The record an interior program is handed is not always the lot's own
  // `building` object (a tower's shell record vs the lot's spec), so a lot is
  // matched by identity first and by footprint second.
  function lotOfBuilding(b) {
    const A = CBZ.city && CBZ.city.arena;
    const lots = (A && A.lots) || [];
    for (let i = 0; i < lots.length; i++) if (lots[i] && lots[i].building === b) return lots[i];
    if (b && b.ox != null && b.oz != null) {
      let best = null, bd = 2.5;
      for (let i = 0; i < lots.length; i++) {
        const l = lots[i], lb = l && l.building;
        if (!lb) continue;
        const x = lb.ox != null ? lb.ox : l.cx, z = lb.oz != null ? lb.oz : l.cz;
        const d = Math.hypot(x - b.ox, z - b.oz);
        if (d < bd) { bd = d; best = l; }
      }
      return best;
    }
    return null;
  }

  // Is (x,y,z) open air (no wall, column or core in it)?
  function openAt(x, y, z) { return !colliderAt(x, y, z); }

  // Hang a dome on a bracket (or `make`: another mount) on the inner/outer face of a wall near (depth, lat), sliding along
  // the wall until the plate has a wall behind it and the camera has air in front of it.
  // A building far from the player has its colliders PARKED by the streamer (core/citystream.js), so a wall search out
  // there finds nothing. Every face asked for here is one the shell's own numbers put exactly (outer facade at depth 0 / D,
  // inner faces at wt / D - wt), so when no collider answers at all, the shell's face is the face.
  function onWall(F, kind, depth, lat, y, ox, oz, target, spec, slideDir, make) {
    const yaw = Math.atan2(ox, oz), hang = make || function (p) { return dome(kind, "goose", p.x, y, p.z, yaw, target.x, target.y, target.z, spec); };
    let sawWall = false;
    for (let pass = 0; pass < 2 && !sawWall; pass++) for (let k = 0; k < 7; k++) {
      const p = F.at(depth, lat + (slideDir || 0) * k * 0.9);
      if (F.reserved(p.x + ox * 0.35, p.z + oz * 0.35, 0.5)) continue;
      if (pass) return hang(p, yaw);
      const face = snapWall(p.x, y, p.z, ox, oz, 0.6, 0.3);
      if (!face) continue;
      sawWall = true;
      if (openAt(face.x + ox * 0.3, y - 0.05, face.z + oz * 0.3)) return hang(face, yaw);
    }
    return null;
  }
  // a ceiling dome near (depth, lat), stepped along the wall line until clear
  function freeDome(F, depth, lat, inSpan, ceil, step) {
    for (let k = 0; k < 6; k++) {
      const l = Math.max(-(inSpan - 0.5), Math.min(inSpan - 0.5, lat + step * k));
      const p = F.at(depth, l);
      if (!F.reserved(p.x, p.z, 0.4) && openAt(p.x, ceil - 0.4, p.z)) return p;
    }
    return null;
  }

  /* OUTSIDE, EVERY CAMERA HANGS AT A CORNER, under the cornice (cctvSeats, above, says where on this very front), and looks
     along the wall: at the door, along the back, along the far side. A bank or a public building has domes on corner
     brackets; a shop has bullets on the wall beside the corner. (dep, lat): which corner, in the door's frame. */
  function atCorner(F, s, kind, front, lat, target, spec) {
    const dep = front ? 0 : 2 * F.halfIn, c = F.at(dep, lat), S = s.seats, g = S ? S.y0 : 0;
    const sx = Math.sign(c.x - F.bx), sz = Math.sign(c.z - F.bz), bullets = BULLETS[kind];
    const w = function (q) { return { x: F.bx + q.x, y: g + q.y, z: F.bz + q.z }; };
    // a wall face of that corner, the one the target can be seen from
    const out = front ? { x: -F.nx, z: -F.nz } : { x: F.nx, z: F.nz }, side = { x: F.tx * Math.sign(lat), z: F.tz * Math.sign(lat) };
    const faceOf = function (n) { return n.z < -0.5 ? 0 : n.z > 0.5 ? 1 : n.x < -0.5 ? 2 : 3; };
    const flat = function (n) { const f = faceOf(n), q = S && S.wall[f + "," + (f < 2 ? sx : sz)]; return q ? Object.assign(w(q), { nx: q.nx, nz: q.nz, arm: q.arm }) : null; };
    const sees = function (n) { const p = F.at(dep, lat); return (target.x - p.x) * n.x + (target.z - p.z) * n.z; };
    const n = sees(side) > sees(out) + 0.5 ? side : out;
    const far = Math.hypot(target.x - c.x, target.z - c.z);
    spec.fov = Math.max(26, Math.min(FOV_EXT, 2 * Math.atan(3.4 / Math.max(3, far)) * 180 / Math.PI));      // (a lens for the distance: a face at a far door still fills some of the picture)
    const k = S && S.corner[sx + "," + sz], q = flat(n) || flat(n === out ? side : out);
    if (k && !bullets) { const p = w(k); return dome(kind, "corner", p.x, p.y, p.z, Math.atan2(k.nx, k.nz), target.x, target.y, target.z, spec); }
    if (q) {
      const yaw = Math.atan2(q.nx, q.nz), a = q.arm || 0, x = q.x + q.nx * a, z = q.z + q.nz * a;
      const arm = a ? [{ p: "cap", x: q.x, y: q.y, z: q.z, yaw: yaw, pitch: Math.PI / 2 }, { p: "rod", x: q.x, y: q.y, z: q.z, yaw: yaw, pitch: Math.PI / 2, s: [1.2, a, 1.2] }] : null;
      return bullets ? bullet(kind, x, q.y, z, yaw, target.x, target.y, target.z, spec, arm) : dome(kind, "goose", x, q.y, z, yaw, target.x, target.y, target.z, spec, arm);
    }
    if (S) return null;                                    // (its builder looked, and there is no place for one on that corner)
    const l = Math.sign(lat) * (F.halfTan - 0.35);
    return n === out ? onWall(F, kind, dep, l, F.floor0 + EXT_MOUNT_H, out.x, out.z, target, spec, -Math.sign(lat))
      : onWall({ at: function (d, k2) { return F.at(d + k2, lat); }, reserved: function () { return false; } }, kind, front ? 0.35 : dep - 0.35, 0, F.floor0 + EXT_MOUNT_H, side.x, side.z, target, spec, front ? 1 : -1);
  }
  const BULLETS = { guns: 1, jewelry: 1, pawn: 1, security: 1 };

  function laySite(s) {
    s.laid = true;
    if (!s.lot) s.lot = lotOfBuilding(s.b);
    const lot = s.lot;
    // a re-lay (its control room, or its shell, arrived after the first lay): start clean
    if (s.cams.length) { for (const c of s.cams) dropCam(c); s.cams.length = 0; }
    s.name = siteName(s);
    const st = s.station = stationOf(s); s.seatsOf = seatsFor(s); s.down = !!(lot && lot.demolished);
    if (s.down) return;
    if (st) { layStation(s, st); return; }
    if (s.b.gas || s.b.fuelStation) return;                  // (its forecourt is not built yet)
    // lay from the record that knows its floors (the shell), else any of them
    let b = s.b;
    for (const r of s.recs) if (Array.isArray(r.floorTops) && r.localDoor) { b = r; break; }
    const F = frameOf(b, lot);
    if (!F) return;
    const gy = b.group && b.group.position ? b.group.position.y : 0;
    s.seats = s.seatsOf ? Object.assign({ y0: Number.isFinite(gy) ? gy : 0 }, s.seatsOf) : null;
    const kind = (lot && ((lot.building && lot.building.shop && lot.building.shop.kind) || lot.kind)) || "site";
    const isShop = !!(lot && lot.building && lot.building.shop);
    const tone = CBZ.hash01 && CBZ.hash01(F.bx, F.bz, 0x0cc7) < 0.35 ? 1 : 0;
    const tag = function (label, interior) {
      return { name: s.name + " · " + label, label: label, site: s.id, lot: lot, interior: !!interior, network: !interior,
        fov: interior ? FOV_IN : FOV_EXT, tone: interior ? 0 : tone };
    };
    const add = function (c) { if (c) s.cams.push(c); return c; };
    const n = { x: F.nx, z: F.nz }, t = { x: F.tx, z: F.tz };
    const D = 2 * F.halfIn, inSpan = F.halfTan - F.wt;
    const s1 = F.doorLat <= 0 ? 1 : -1;                    // the long side of the front, away from the door

    // 1) FRONT ENTRANCE: from the corner nearer the door, unless that is right over it
    {
      const doorOut = F.at(-2.2, F.doorLat), tgt = { x: doorOut.x, y: F.ground + 1.1, z: doorOut.z };
      // (a shop's name hangs over the pavement at the + end of its front, buildings.js signAwning: not from behind that)
      const want = s.seats && s.seats.fascia ? -Math.sign(F.tx + F.tz) : -s1, e = Math.abs(want * F.halfTan - F.doorLat) > 2.4 ? want : -want;
      add(atCorner(F, s, kind, true, e * F.halfTan, tgt, tag("Front Entrance", false)) || atCorner(F, s, kind, true, -e * F.halfTan, tgt, tag("Front Entrance", false)));
    }
    if (s.interior) {
      const ceil = F.ceil0, fl = F.floor0, low = ceil - fl <= PENDANT_OVER;
      const inH = fl + Math.min(IN_MOUNT_MAX, ceil - fl - 0.3);
      // high in a corner of a room: on its ceiling, or on a bracket on its wall where the ceiling is too far up
      const inCorner = function (depth, lat, slide, tgt, spec) {
        const l = Math.sign(lat || 1) * Math.max(0, Math.abs(lat) - 0.05), p = low ? freeDome(F, depth - 0.45, l, inSpan, ceil, slide * 0.7) : null;
        return p ? dome(kind, "ceiling", p.x, ceil, p.z, 0, tgt.x, tgt.y, tgt.z, spec) : onWall(F, kind, depth, lat, inH, -n.x, -n.z, tgt, spec, slide);
      };
      // 2) ENTRANCE FROM INSIDE: a dome a few metres in, looking back at the door
      {
        const dd = Math.min(4.8, D * 0.32);
        const p = freeDome(F, dd, F.doorLat + s1 * 1.3, inSpan, ceil, s1 * 0.8);
        const tgt = F.at(F.wt + 0.5, F.doorLat);
        if (p) add(ceilingDome(kind, p.x, ceil, fl, p.z, tgt.x, fl + 1.55, tgt.z, tag("Lobby Entrance", true)));
      }
      const v = lot && lot._vaultRoom;
      const vaultLat = (v && v.plx != null && b.ox != null) ? (b.ox + v.plx - F.bx) * t.x + (b.oz + v.plz - F.bz) * t.z : null;
      // a bank laid out in rooms (city/bank.js CBZ.bankPlan): its hall ends at
      // the teller line and its back corner is the manager's office or the
      // stair, so its hall and teller cameras go where the plan says
      const BP = (lot && lot._bankPlan && (lot._bankPlan.full || lot._bankPlan.mid)) ? lot._bankPlan : null;
      const SP = b.shopPlan && b.shopPlan.SD != null && b.shopPlan.ub != null ? b.shopPlan : null;      // (a trade in a room of its own: the sales floor ends at SD, not at the back wall)
      // 3) THE FLOOR, from high in a back corner across the whole room to the front
      //    (a bank: the corner away from the strongroom, which would fill the view)
      if (BP) {
        // on the teller line's wall, toward the stair side, down the hall to the street door
        const lat = BP.s * (BP.hT - 2.4);
        const tgt = F.at(D * 0.1, -lat * 0.4);
        add(inCorner(BP.cD - 0.1, lat, -BP.s, { x: tgt.x, y: fl + 0.4, z: tgt.z }, tag("Banking Hall", true)));
      } else {
        const HALL = { bank: "Banking Hall", casino: "Gaming Floor", jewelry: "Showroom", cityhall: "Public Hall",
          courthouse: "Public Hall", federal: "Public Hall", cityannex: "Public Hall", postoffice: "Public Hall", dmv: "Public Hall", security: "Front Office" };
        const hallName = HALL[kind] || (isShop ? "Sales Floor" : "Lobby");
        if (SP && SP.w) {
          const u = Math.abs(SP.ua) > Math.abs(SP.ub) ? SP.ua + 0.5 : SP.ub - 0.5, p = SP.w(u, SP.SD - 0.45), q = SP.w((SP.ua + SP.ub) / 2 - Math.sign(u - (SP.ua + SP.ub) / 2) * (SP.ub - SP.ua) * 0.2, SP.wt + SP.SD * 0.25);
          if (!F.reserved(p.x, p.z, 0.3)) add(ceilingDome(kind, p.x, ceil, fl, p.z, q.x, fl + 0.5, q.z, tag(hallName, true)));
        } else {
          const side = vaultLat != null ? (vaultLat > 0 ? -1 : 1) : -s1;
          const lat = side * (inSpan - 0.4);
          const tgt = F.at(D * 0.28, -side * inSpan * 0.35);
          add(inCorner(D - F.wt, lat, -side, { x: tgt.x, y: fl + 0.4, z: tgt.z }, tag(hallName, true)));
        }
      }
      // 4) THE MONEY: a bank's teller line and its vault door
      if (vaultLat != null) {
        const px = b.ox + v.plx, pz = b.oz + v.plz;
        const partDepth = (px - F.bx) * n.x + (pz - F.bz) * n.z + F.halfIn;
        const vLat = vaultLat;
        const tellerLat = vLat + (vLat > 0 ? -2.6 : 2.6);
        if (BP) {
          // on the secure wall behind the tellers, over their shoulders at the windows
          const cust = F.at(BP.hall1 - 1.4, 0);
          // (a bank with no secure wall of its own: on the back wall instead)
          const lineMid = BP.s * (BP.lineU0 + BP.lineU1) / 2;
          if (BP.w2 != null) add(inCorner(BP.w2 - 0.1, BP.s * BP.lineU1 * 0.5, BP.s, { x: cust.x, y: fl + 1.2, z: cust.z }, tag("Teller Line", true)));
          else { const c2 = F.at(BP.hall1 - 1.4, lineMid); add(inCorner(D - F.wt, lineMid, -BP.s, { x: c2.x, y: fl + 1.2, z: c2.z }, tag("Teller Line", true))); }
        } else {
          const cust = F.at(partDepth - 3.6, tellerLat * 0.4);
          add(inCorner(partDepth, tellerLat, vLat > 0 ? -1 : 1, { x: cust.x, y: fl + 1.2, z: cust.z }, tag("Teller Line", true)));
        }
        // the vault door from the staff side of the counter, well off to one side
        const vp = freeDome(F, partDepth - 1.5, vLat + (vLat > 0 ? -3.4 : 3.4), inSpan, ceil, vLat > 0 ? -0.8 : 0.8);
        const vd = F.at(partDepth, vLat);
        if (vp) add(ceilingDome(kind, vp.x, ceil, fl, vp.z, vd.x, fl + 1.1, vd.z, tag("Vault Door", true)));
      }
      // 5) THE CONTROL ROOM watches itself (high on the monitor wall, over the operators)
      if (s.room && s.room.mount) {
        const R = s.room;
        const f = snapWall(R.mount.x, R.mount.y, R.mount.z, R.normal.x, R.normal.z, 0.7, 0.3) || R.mount;
        add(turret(kind, f.x, f.y, f.z, Math.atan2(R.normal.x, R.normal.z), false,
          R.aim.x, R.aim.y, R.aim.z, tag("Security Office", true)));
      }
    }
    // 6) REAR: from a back corner along the alley / loading side; 7) SIDE: from the other, forward along its wall
    {
      const r = F.at(D + 2.2, -s1 * F.halfTan * 0.3), q = F.at(Math.max(1.2, D * 0.3), -s1 * (F.halfTan + 2.2));
      add(atCorner(F, s, kind, false, s1 * F.halfTan, { x: r.x, y: F.ground + 0.8, z: r.z }, tag("Rear", false)));
      add(atCorner(F, s, kind, false, -s1 * F.halfTan, { x: q.x, y: F.ground + 0.8, z: q.z }, tag("Side", false)));
    }
    numberCams(s);
  }
  function numberCams(s) { for (let i = 0; i < s.cams.length; i++) s.cams[i].channelCode = "CAM " + String(i + 1).padStart(2, "0"); }

  /* A FILLING STATION (world/fuel_station.js) watches its pumps and its till: a dome under each end of the canopy's soffit
     looking across the islands, one under the awning at the shop's door, one over the till. */
  function stationOf(s) {
    for (const r of [s.lot && s.lot.building].concat(s.recs)) if (r && r.stationRec && !r.stationRec.destroyed) return r.stationRec;
    return null;
  }
  function layStation(s, st) {
    const C = st.canopyCenter, SF = st.shopFloor, W = SF && SF.toWorld; if (!C || !W) return;
    const tag = function (label, interior) { return { name: s.name + " · " + label, label: label, site: s.id, lot: s.lot, interior: !!interior, network: !interior, fov: interior ? FOV_IN : FOV_EXT, tone: 0 }; };
    const kind = "gas", y = C.y;
    for (const e of [-1, 1]) {
      const p = W(C.lx + e * (C.w / 2 - 0.7), C.lz + C.d / 2 - 0.7), q = W(C.lx - e * C.w * 0.12, C.lz - C.d * 0.12);
      s.cams.push(dome(kind, "ceiling", p.x, y, p.z, 0, q.x, C.y - C.h + 0.9, q.z, tag(e < 0 ? "Pumps West" : "Pumps East", false)));
    }
    const fy = SF.gy + SF.fy, d = st.door;
    s.cams.push(dome(kind, "ceiling", d.x - d.nx * 0.85 - d.nz * 1.3, fy + 3.055, d.z - d.nz * 0.85 + d.nx * 1.3, 0, d.x + d.nx * 1.6, fy + 1.0, d.z + d.nz * 1.6, tag("Shop Door", false)));
    // (over the clerk's shoulder: the register, whoever stands before it, the shelves behind him)
    const e = SF.counter.x > (SF.x0 + SF.x1) / 2 ? -1 : 1, m = W(SF.counter.x - e * 1.45, SF.register.z + 0.9), c = W(SF.counter.x + e * 1.1, SF.register.z);
    s.cams.push(dome(kind, "ceiling", m.x, fy + 3.2, m.z, 0, c.x, fy + 1.15, c.z, tag("Till", true)));
    numberCams(s);
  }

  /* WHAT STANDS CHANGES: a district's shells go up as one comes near (and only then know their own corners), a building
     comes down, a filling station is built or burns. Once a second each site is asked, and laid again if it is so. */
  function seatsFor(s) { for (const r of s.recs) if (r.camSeats) return r.camSeats; return null; }
  function sweep() {
    for (const st of CBZ.fuelStations || []) {
      if (st.destroyed || !st.shopFloor) continue;
      const b = (st.lot && st.lot.building) || st._watched || (st._watched = { stationRec: st, group: st.group, name: st.name });
      if (!sites.has(b)) CBZ.cctvSite(b, st.lot ? { lot: st.lot } : null);
    }
    for (const s of uniqueSites()) {
      if (!s.laid) continue;
      const down = !!(s.lot && s.lot.demolished);
      if (down === !!s.down && stationOf(s) === (s.station || null) && (seatsFor(s) === (s.seatsOf || null) || s.station)) continue;
      s.laid = false; pendingSites.push(s);
    }
  }

  function dropCam(c) {
    const i = CBZ.cctvCameras.indexOf(c);
    if (i >= 0) CBZ.cctvCameras.splice(i, 1);
    meshDirty = true;
  }

  // ========================================================================
  //  THE CITY NETWORK — guarded trades, the precinct, the tower, the base gate,
  //  the airport, and junction cameras on the street.
  // ========================================================================
  function placeCity(arena, city) {
    // a new arena: drop this file's cameras (other files' pushes stay)
    for (let i = CBZ.cctvCameras.length - 1; i >= 0; i--) {
      const c = CBZ.cctvCameras[i];
      if (c && c.ours && !c.external) CBZ.cctvCameras.splice(i, 1);
    }
    for (const s of uniqueSites()) { s.cams.length = 0; if (s.laid) { s.laid = false; pendingSites.push(s); } }
    const cityCams = [];

    // guarded trades are sites whether or not a control room was built over them (the filling stations: sweep, below)
    for (const lot of arena.lots || []) {
      const b = lot && lot.building, k = b && ((b.shop && b.shop.kind) || lot.kind);
      if (b && GUARDED[k]) CBZ.cctvSite(b, { lot: lot, interior: k !== "guns" });
    }

    // Precinct 13: on the pier beside the doors, watching the steps
    try {
      const st = CBZ.cityPoliceStation && CBZ.cityPoliceStation();
      if (st && st.x != null && !(st.lot && siteOf(st.lot.building))) {
        const d = st.lot && st.lot.building && st.lot.building.door;
        let ux = d ? -(d.nx || 0) : 0, uz = d ? -(d.nz != null ? d.nz : -1) : 1;
        const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L;
        const tx = -uz, tz = ux;
        const y0 = groundAt(st.x + ux * 2, st.z + uz * 2);
        const face = snapWall(st.x + tx * 2.55, y0 + 3.15, st.z + tz * 2.55, ux, uz) || { x: st.x + tx * 2.55, y: y0 + 3.15, z: st.z + tz * 2.55 };
        cityCams.push(bullet("jail", face.x, face.y, face.z, Math.atan2(ux, uz),
          st.x + ux * 3.5, y0 + 1.0, st.z + uz * 3.5, { name: "Precinct 13 · Front Steps", fov: FOV_EXT }));
      }
    } catch (e) {}

    // The Spire: on the pier beside the hangar mouth, looking into the apron in front of it
    try {
      const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
      const mlot = mt && mt.lot, mb = mlot && mlot.building;
      if (mb && !siteOf(mb)) {
        const F = frameOf(mb, mlot);
        if (F) {
          const hbW = (mb.hangar && mb.hangar.door && mb.hangar.door.w) || 13;
          const lat = F.doorLat + (hbW / 2 + 1.1);
          const mouth = F.at(-5, F.doorLat);
          const c = onWall(F, "exec", 0, lat, F.floor0 + 3.6, -F.nx, -F.nz, { x: mouth.x, y: F.ground + 1.0, z: mouth.z },
            { name: (mb.name || "The Spire") + " · Hangar Apron", fov: FOV_EXT }, 1);
          if (c) cityCams.push(c);
        }
      }
    } catch (e) {}

    // The base: a pole inside the fence beside the gate road, watching the gate
    try {
      const MB = CBZ._militaryBase;
      if (MB && MB.gate && MB.maxX != null) {
        const gx = MB.maxX, gz = MB.gate.z;
        let px = gx - 8, pz = gz + 16;
        for (let k = 0; k < 6 && colliderAt(px, groundAt(px, pz) + 1, pz); k++) pz += 1.5;
        cityCams.push(standPole("military", px, pz, gx + 4, groundAt(gx + 4, gz) + 1.2, gz, { name: "Fort Gate · Checkpoint", fov: FOV_EXT }));
      }
    } catch (e) {}

    // The airport: on the terminal, airside over two contact stands, landside over the kerb
    try {
      const ap = CBZ.airportById && (CBZ.airportById("halloran") || null);
      if (ap && ap.toWorld) {
        const termZ0 = 2 * ap.apronZ - ap.taxiZ;           // airside glass line, local
        const termZ1 = 2 * ap.termZ - termZ0;              // landside face, local
        const toW = function (lx, lz) { return ap.toWorld(lx, lz); };
        const out = toW(0, termZ0 - 10), ctr = toW(0, termZ0);
        let ax = out.x - ctr.x, az = out.z - ctr.z; const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
        // the contact stands (jet bridges at the glass), not the remote ones out on the apron
        const all = (ap.gates || []).filter(function (g) { return g && g.lx != null; });
        const contact = all.filter(function (g) { return !/-R\d/.test(String(g.id || "")); });
        const gates = (contact.length ? contact : all).sort(function (a, b) { return a.lx - b.lx; });
        const pick = gates.length >= 2 ? [gates[0], gates[gates.length - 1]] : gates;
        const midLx = gates.length ? (gates[0].lx + gates[gates.length - 1].lx) / 2 : 0;
        for (let i = 0; i < pick.length; i++) {
          const g = pick[i];
          const m = toW(g.lx + (i === 0 ? 14 : -14), termZ0);
          const y0 = groundAt(m.x, m.z);
          const face = snapWall(m.x + ax * 0.6, y0 + 7.5, m.z + az * 0.6, ax, az, 2.5, 1.0) || { x: m.x, y: y0 + 7.5, z: m.z };
          const stand = toW(g.lx, g.lz != null ? g.lz : ap.standZ);
          cityCams.push(dome("terminal", "goose", face.x, face.y, face.z, Math.atan2(ax, az), stand.x, y0 + 2.0, stand.z,
            { name: (ap.name || "Airport") + " · Stand " + (g.num || g.id || i + 1), fov: FOV_EXT }));
        }
        const k0 = toW(midLx, termZ1), kOut = toW(midLx, termZ1 + 10);
        let lx = kOut.x - k0.x, lz = kOut.z - k0.z; const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
        const km = toW(midLx - 30, termZ1), kt = toW(midLx + 10, termZ1 + 7);
        const ky = groundAt(km.x, km.z);
        const kf = snapWall(km.x - lx * 0.6, ky + 4.2, km.z - lz * 0.6, lx, lz, 2.5, 1.0) || { x: km.x, y: ky + 4.2, z: km.z };
        cityCams.push(dome("terminal", "goose", kf.x, kf.y, kf.z, Math.atan2(lx, lz), kt.x, ky + 1.0, kt.z,
          { name: (ap.name || "Airport") + " · Departures Kerb", fov: FOV_EXT }));
      }
    } catch (e) {}

    // Streets: the lamp at a junction corner, looking into the junction
    try { placeJunctionCams(arena, city, cityCams); } catch (e) {}
    meshDirty = true;
  }

  function placeJunctionCams(arena, city, cityCams) {
    const roads = ((city && city.roads) || arena.roads || []).filter(function (r) { return r && r.len > 30 && r.district !== "highway"; });
    const V = roads.filter(function (r) { return r.vertical; }), H = roads.filter(function (r) { return !r.vertical; });
    const junctions = [];
    for (let i = 0; i < V.length; i++) for (let j = 0; j < H.length; j++) {
      const v = V[i], h = H[j];
      if (Math.abs(h.z - v.z) > v.len / 2 - 4 || Math.abs(v.x - h.x) > h.len / 2 - 4) continue;
      junctions.push({ x: v.x, z: h.z });
    }
    const lamps = (arena.streetProps || []).filter(function (p) { return p && p.type === "lamp"; });
    if (!junctions.length || !lamps.length) return;
    const ctr = arena.center || { x: 0, z: 0 };
    const hash = function (x, z) { return CBZ.hash01 ? CBZ.hash01(x, z, 0x0cca) : 0.5; };
    junctions.sort(function (a, b) {
      return (Math.hypot(a.x - ctr.x, a.z - ctr.z) * (0.7 + 0.6 * hash(a.x, a.z))) - (Math.hypot(b.x - ctr.x, b.z - ctr.z) * (0.7 + 0.6 * hash(b.x, b.z)));
    });
    const chosen = [];
    for (let i = 0; i < junctions.length && chosen.length < STREET_CAM_MAX; i++) {
      const J = junctions[i];
      let ok = true;
      for (const c of chosen) if (Math.hypot(c.x - J.x, c.z - J.z) < STREET_SPACING) { ok = false; break; }
      if (!ok) continue;
      // the lamp on a corner of this junction (sidewalk, 7-26 m from its centre)
      let best = null, bd = 1e9;
      for (let k = 0; k < lamps.length; k++) {
        const L = lamps[k], d = Math.hypot(L.x - J.x, L.z - J.z);
        if (d < 7 || d > 26) continue;
        if (d < bd) { bd = d; best = L; }
      }
      if (!best) continue;
      chosen.push(J);
      const y0 = groundAt(best.x, best.z);
      const yaw = Math.atan2(J.x - best.x, J.z - best.z);
      cityCams.push(dome("street", "lamp", best.x, y0 + STREET_CAM_H, best.z, yaw, J.x, groundAt(J.x, J.z) + 0.3, J.z,
        { name: "Traffic Cam · Junction " + (chosen.length), fov: FOV_STREET }));
    }
  }

  // ========================================================================
  //  FEED RESOURCES
  // ========================================================================
  let rts = null, feedMats = null, rtFreshCh = null, feedCam = null, overlays = null, feedRoot = null, resReady = false;
  let phoneRT = null, phoneMat = null, phoneFresh = false, phoneCamSpec = null, phoneFeedT = 0;
  // the burned-in caption every CCTV recorder writes over its picture
  let capScene = null, capCam = null, capCanvas = null, capCtx = null, capTex = null;

  function makeRT(w, h) {
    const t = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
    t.texture.generateMipmaps = false;
    if (THREE.screenTarget) THREE.screenTarget(t);
    else if (THREE.SRGBColorSpace) t.texture.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function buildFeedResources() {
    if (resReady) return;
    resReady = true;
    rts = []; feedMats = []; rtFreshCh = [];
    for (let ch = 0; ch < FEED_CHANNELS; ch++) {
      const t = makeRT(RT_W, RT_H);
      const m = new THREE.MeshBasicMaterial({ map: t.texture, color: FEED_TINT, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      if ("toneMapped" in m) m.toneMapped = false;
      if (THREE.screenTargetMap) THREE.screenTargetMap(m);
      rts.push(t); feedMats.push(m); rtFreshCh.push(false);
    }
    feedCam = new THREE.PerspectiveCamera(FOV_DEFAULT, RT_W / RT_H, 0.15, FEED_FAR_FULL);
    feedRoot = new THREE.Group();
    feedRoot.name = "cctv-feeds";
    const unitQuad = new THREE.PlaneGeometry(1, 1);
    overlays = [];
    for (let i = 0; i < OVERLAY_POOL; i++) {
      const m = new THREE.Mesh(unitQuad, feedMats[i % FEED_CHANNELS]);
      m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; m.visible = false;
      m.userData.cctv = true;
      feedRoot.add(m); overlays.push(m);
    }
    CBZ.scene.add(feedRoot);
    // caption strip: a canvas quad drawn over the top of the RT after the scene
    capCanvas = document.createElement("canvas");
    capCanvas.width = 512; capCanvas.height = 40;
    capCtx = capCanvas.getContext("2d");
    capTex = new THREE.CanvasTexture(capCanvas);
    capTex.minFilter = THREE.LinearFilter; capTex.generateMipmaps = false;
    if (THREE.SRGBColorSpace) capTex.colorSpace = THREE.SRGBColorSpace;
    const capMat = new THREE.MeshBasicMaterial({ map: capTex, transparent: true, depthTest: false, depthWrite: false });
    if ("toneMapped" in capMat) capMat.toneMapped = false;
    capScene = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2 * 40 / 512 * (RT_W / RT_H)), capMat);
    q.position.set(0, 1 - (40 / 512 * (RT_W / RT_H)), 0);
    capScene.add(q);
    capCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  }
  function ensurePhoneRT() {
    buildFeedResources();
    if (!phoneRT) {
      phoneRT = makeRT(PHONE_RT_W, PHONE_RT_H);
      phoneMat = new THREE.MeshBasicMaterial({ map: phoneRT.texture, color: PHONE_FEED_TINT, fog: false, transparent: false, depthWrite: false });
      if ("toneMapped" in phoneMat) phoneMat.toneMapped = false;
      if (THREE.screenTargetMap) THREE.screenTargetMap(phoneMat);
    }
    return phoneMat;
  }
  function clockText() { return CBZ.clock ? CBZ.clock.text() : ""; }       // the game's one clock (core/daynight.js)
  function drawCaption(cam) {
    const g = capCtx;
    g.clearRect(0, 0, 512, 40);
    g.fillStyle = "rgba(0,0,0,0.42)";
    g.fillRect(0, 0, 512, 40);
    g.font = "bold 22px Menlo, Consolas, monospace";
    g.textBaseline = "middle";
    g.fillStyle = "#f2f4f0";
    const code = cam.channelCode || "CAM";
    const label = String(cam.label || (cam.name ? cam.name.split("·").pop() : "") || "").trim().toUpperCase();
    g.fillText((code + "  " + label).slice(0, 30), 10, 21);
    const clk = clockText();
    g.fillText(clk, 512 - 10 - g.measureText(clk).width, 21);
    g.fillStyle = "#e23b30";
    g.beginPath(); g.arc(512 - 22 - g.measureText(clk).width, 21, 6, 0, Math.PI * 2); g.fill();
    capTex.needsUpdate = true;
  }

  // ========================================================================
  //  LIFECYCLE
  // ========================================================================
  let placedArena = null, sweepAt = -1e9;
  function ensureInit() {
    const city = CBZ.city, arena = city && city.arena;
    if (!arena || !arena.lots) return false;
    if (placedArena !== arena) {
      placedArena = arena;
      buildFeedResources();
      // resolve the control rooms' buildings to their lots FIRST, so the city
      // pass sees which buildings already have a site
      for (const s of pendingSites.slice()) if (!s.merged) canonical(s);
      placeCity(arena, city);
    }
    const now = perfNow();
    if (now - sweepAt > 1000) { sweepAt = now; sweep(); }
    while (pendingSites.length) {
      let s = pendingSites.shift();
      if (s.merged) continue;
      s = canonical(s);
      if (!s.laid) { try { laySite(s); } catch (e) { s.laid = true; } layoutGen++; }
    }
    // another file splicing its camera out (a gun store torn down) changes the count
    if (meshDirty || CBZ.cctvCameras.length !== builtCount) buildCamMeshes();
    return true;
  }

  // ========================================================================
  //  HEARTBEAT
  // ========================================================================
  let lastRealFrame = -1e9;
  function perfNow() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
  if (typeof requestAnimationFrame === "function") {
    const beat = function () { lastRealFrame = perfNow(); requestAnimationFrame(beat); };
    requestAnimationFrame(beat);
  }

  // ========================================================================
  //  WHICH CAMERAS A MONITOR SHOWS
  // ========================================================================
  // A screen in a site building shows that site's cameras (this file's plus
  // any another file stood for the same building, e.g. the gun store's sales
  // floor). Anything else shows the city network.
  function siteCamsOf(s) {
    if (!s) return null;
    const out = s.laid ? s.cams.slice() : [];
    const L = CBZ.cctvCameras;
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (c && (!c.ours || c.external) && c.lot && (c.lot === s.lot || s.recs.indexOf(c.lot.building) >= 0)) out.push(c);
    }
    return out.length ? out : null;
  }
  function siteOf(b) {
    let s = b ? sites.get(b) : null;
    while (s && s.merged) s = s.merged;
    return s || null;
  }
  function networkCams() {
    const out = [];
    const L = CBZ.cctvCameras;
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c && c.ours && c.network) out.push(c); }
    return out;
  }
  let activeKey = undefined, activeList = null, seqT = 0, seqIdx = 0;
  function setActive(site) {
    const key = site || null;
    if (key === activeKey) return;
    activeKey = key;
    activeList = (key && siteCamsOf(key)) || null;
    seqT = 0; seqIdx = 0;
    if (rtFreshCh) for (let c = 0; c < FEED_CHANNELS; c++) rtFreshCh[c] = false;
  }
  function camForChannel(ch) {
    if (activeList && activeList.length) {
      const N = activeList.length;
      if (N <= FEED_CHANNELS) return activeList[ch % N];
      return activeList[(ch + seqIdx * FEED_CHANNELS) % N];
    }
    const net = networkCams();
    if (!net.length) return null;
    const stride = net.length >= FEED_CHANNELS ? Math.max(1, Math.floor(net.length / FEED_CHANNELS)) : 1;
    return net[(seqIdx + ch * stride) % net.length];
  }

  // ========================================================================
  //  RENDERING
  // ========================================================================
  const _near = [];
  function deactivate() {
    if (overlays) for (let i = 0; i < overlays.length; i++) overlays[i].visible = false;
    if (feedRoot) feedRoot.visible = false;
  }
  const _viewF = new THREE.Frustum(), _viewM = new THREE.Matrix4(), _viewS = new THREE.Sphere();
  const _losRay = new THREE.Raycaster(), _losO = new THREE.Vector3(), _losD = new THREE.Vector3(), _camP = new THREE.Vector3();
  let simT = 0;
  function screenInView(s, cp) {
    const vx = cp.x - s.x, vy = cp.y - s.y, vz = cp.z - s.z;
    const d2 = vx * vx + vy * vy + vz * vz;
    if (d2 > READ_RANGE2) return false;
    if (vx * s.nx + vz * s.nz <= 0) return false;
    _viewS.center.set(s.x, s.y, s.z); _viewS.radius = Math.max(0.45, Math.max(s.w, s.h) * 0.65);
    if (!_viewF.intersectsSphere(_viewS)) return false;
    if (simT - s.losT >= LOS_EVERY) {
      s.losT = simT;
      const d = Math.sqrt(d2);
      if (d < 0.6 || !CBZ.losRaycast || !CBZ.losBlockers || !CBZ.losBlockers.length) s.losClear = true;
      else {
        _losO.set(cp.x, cp.y, cp.z);
        _losD.set(-vx / d, -vy / d, -vz / d);
        _losRay.set(_losO, _losD);
        _losRay.near = 0; _losRay.far = d - 0.35;
        const hits = CBZ.losRaycast(_losRay, CBZ.losBlockers);
        s.losClear = !hits || hits.length === 0;
      }
    }
    return s.losClear;
  }

  // SCOPED FEED: hide arena subtrees wholly outside the feed frustum for the
  // feed render only (measured spheres, a per-render measuring budget).
  const _scopeHidden = [], _scopeFrustum = new THREE.Frustum(), _scopeM = new THREE.Matrix4(), _scopeSph = new THREE.Sphere();
  let auRenders = 0, auHidden = 0, auCandidates = 0, auMeasured = 0, auInView = false, auSeen = null;
  let _scopeBudget = 0, _scopeSeen = 0;
  function feedFar() {
    const r = CBZ.cityCullRadius || 0;
    if (!r) return FEED_FAR_FULL;
    return Math.max(FEED_FAR_MIN, Math.min(FEED_FAR_FULL, r));
  }
  function scopeRestore() {
    for (let i = _scopeHidden.length - 1; i >= 0; i--) _scopeHidden[i].visible = true;
    _scopeHidden.length = 0;
  }
  function scopeOne(o, strict) {
    if (!o || !o.visible) return 1;
    if (!o.isMesh && !o.isGroup) return 1;
    if (o === camRoot || o === feedRoot) return 1;
    if (!CBZ.subtreeSphereMeasured || !CBZ.subtreeSphere) return 1;
    if (!CBZ.subtreeSphereMeasured(o)) {
      if (_scopeBudget <= 0) return 1;
      _scopeBudget--; auMeasured++;
    }
    const b = CBZ.subtreeSphere(o);
    if (b.lit) return 1;
    if (b.dyn) return (b.r > 400 && o.isGroup && o.children.length && !(o.userData && o.userData.dynamic) &&
      o.position.x === b.px && o.position.z === b.pz) ? 2 : 1;
    if (strict && b.loose) return 1;
    if (o.position.x !== b.px || o.position.z !== b.pz) { b.dyn = true; return 1; }
    _scopeSeen++;
    _scopeSph.center.set(b.x, b.y, b.z);
    _scopeSph.radius = b.r + SCOPE_PAD;
    if (_scopeFrustum.intersectsSphere(_scopeSph)) return 0;
    o.visible = false;
    _scopeHidden.push(o);
    return 0;
  }
  function scopeApply(root) {
    scopeRestore();
    feedCam.updateMatrixWorld();
    _scopeM.multiplyMatrices(feedCam.projectionMatrix, feedCam.matrixWorldInverse);
    _scopeFrustum.setFromProjectionMatrix(_scopeM);
    _scopeBudget = SCOPE_MEASURES; _scopeSeen = 0;
    const kids = root.children;
    for (let i = 0; i < kids.length; i++) {
      if (scopeOne(kids[i], false) !== 2) continue;
      const inner = kids[i].children;
      for (let j = 0; j < inner.length; j++) scopeOne(inner[j], true);
    }
    const top = CBZ.scene ? CBZ.scene.children : [];
    for (let i = 0; i < top.length; i++) if (top[i] !== root) scopeOne(top[i], true);
    auCandidates = _scopeSeen;
    return _scopeHidden.length;
  }

  const _sky = new THREE.Color();
  function renderCamToTarget(cam, target, aspect) {
    if (!cam || !cam.pos || !target || !CBZ.renderer) return false;
    buildFeedResources();
    const p = cam.pos;
    const pitch = cam.aimPitch != null ? cam.aimPitch : -0.36;
    const yaw = cam.aimYaw != null ? cam.aimYaw : 0;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    feedCam.position.set(p.x, p.y, p.z);
    feedCam.lookAt(p.x + Math.sin(yaw) * cp, p.y + sp, p.z + Math.cos(yaw) * cp);
    const far = cam.far || (cam.interior ? Math.min(160, feedFar()) : feedFar());
    const fov = cam.fov || FOV_DEFAULT;
    const asp = aspect || (RT_W / RT_H);
    if (feedCam.far !== far || feedCam.fov !== fov || Math.abs(feedCam.aspect - asp) > 0.001) {
      feedCam.far = far; feedCam.fov = fov; feedCam.aspect = asp;
      feedCam.updateProjectionMatrix();
    }
    const renderer = CBZ.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : true, prevNeeds = renderer.shadowMap ? renderer.shadowMap.needsUpdate : false;
    const prevAutoClear = renderer.autoClear;
    const camVis = camRoot ? camRoot.visible : false, feedVis = feedRoot ? feedRoot.visible : false;
    if (camRoot) camRoot.visible = false;
    if (feedRoot) feedRoot.visible = false;
    const hiddenCamKids = [];
    if (CBZ.camera && CBZ.camera.children) {
      for (let i = 0; i < CBZ.camera.children.length; i++) {
        const ch = CBZ.camera.children[i];
        if (ch && ch.visible) { ch.visible = false; hiddenCamKids.push(ch); }
      }
    }
    if (renderer.shadowMap) renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    auHidden = 0;
    let ok = false;
    // the dome of the sky stands farther out than this picture reaches: behind the houses is the haze of the hour, not black
    const sc = CBZ.scene, bg = sc.background;
    if (!bg && !cam.interior && sc.fog && sc.fog.color) sc.background = _sky.copy(sc.fog.color);
    try {
      const aroot = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
      if (aroot) auHidden = scopeApply(aroot);
      renderer.setRenderTarget(target);
      const shoot = function () { renderer.render(CBZ.scene, feedCam); };
      if (!cam.interior && CBZ.crowds && CBZ.crowds.film) CBZ.crowds.film(feedCam, target.height, shoot); else shoot();
      scopeRestore();
      if (capScene && !cam.plain) {                       // (a telephone's own picture has nothing written on it)
        drawCaption(cam);
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(capScene, capCam);
      }
      ok = true;
    } catch (e) {
      ok = false;
    } finally {
      sc.background = bg;
      scopeRestore();
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTarget || null);
      if (renderer.shadowMap) { renderer.shadowMap.autoUpdate = prevAuto; renderer.shadowMap.needsUpdate = prevNeeds; }
      if (camRoot) camRoot.visible = camVis;
      if (feedRoot) feedRoot.visible = feedVis;
      for (let i = 0; i < hiddenCamKids.length; i++) hiddenCamKids[i].visible = true;
    }
    if (ok) auRenders++;
    return ok;
  }

  // {pos, aimYaw, aimPitch, fov, far, plain}: one picture of the world as it stands, into a target of the caller's own
  CBZ.cctvFilm = renderCamToTarget;

  function renderChannel(ch) {
    if (!rts || !rts[ch]) return false;
    const cam = camForChannel(ch);
    if (!cam) return false;
    const ok = renderCamToTarget(cam, rts[ch], RT_W / RT_H);
    if (ok) rtFreshCh[ch] = true;
    return ok;
  }

  // the key a screen is fed under: its building's site if that site has
  // cameras, else null (the city network). Also the gun store: a monitor in a
  // building whose only cameras another file stood still finds them by lot.
  function screenKey(s) {
    if (!s.b) return null;
    if (s._keyAt !== layoutGen) {
      s._keyAt = layoutGen;
      const st = siteOf(s.b);
      s._key = (st && siteCamsOf(st)) ? st : null;
    }
    return s._key;
  }

  CBZ.cctvPhoneFeed = {
    material: function () { return ensurePhoneRT(); },
    setCam: function (spec) {
      const prevId = phoneCamSpec && phoneCamSpec.id;
      phoneCamSpec = spec || null;
      if (!spec) { phoneFresh = false; return; }
      ensurePhoneRT();
      if (spec.id !== prevId) { phoneFresh = false; phoneFeedT = 0; }
    },
    getCam: function () { return phoneCamSpec; },
    isFresh: function () { return !!phoneFresh; },
    renderNow: function (spec) {
      if (spec) { phoneCamSpec = spec; ensurePhoneRT(); }
      if (!phoneCamSpec || !phoneRT) return false;
      const ok = renderCamToTarget(phoneCamSpec, phoneRT, PHONE_RT_W / PHONE_RT_H);
      if (ok) phoneFresh = true;
      return ok;
    },
  };

  function gatherNear(rx, ry, rz) {
    _near.length = 0;
    for (let i = 0; i < screens.length; i++) {
      const s = screens[i];
      const dx = s.x - rx, dy = s.y - ry, dz = s.z - rz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < SCREEN_RANGE2) _near.push({ s: s, d2: d2 });
    }
    _near.sort(function (a, b) { return a.d2 - b.d2; });
    return Math.min(_near.length, OVERLAY_POOL);
  }

  // Synchronous render for headless captures: every nearby channel + the phone.
  CBZ.cctvRenderNow = function (opts) {
    if (!CBZ.CONFIG.CCTV_V1 || !ensureInit()) return { channels: 0, phone: false };
    opts = opts || {};
    let renderedCh = 0;
    const P = CBZ.player;
    const refPos = opts.pos || (CBZ.camera ? _camP.setFromMatrixPosition(CBZ.camera.matrixWorld) : (P && P.pos));
    let n = 0;
    if (refPos && screens.length) {
      n = gatherNear(refPos.x, refPos.y, refPos.z);
      if (n) {
        setActive(screenKey(_near[0].s));
        const chSet = [];
        for (let i = 0; i < n; i++) {
          if (screenKey(_near[i].s) !== activeKey) continue;
          const ch = _near[i].s.channel % FEED_CHANNELS;
          if (chSet.indexOf(ch) < 0) chSet.push(ch);
        }
        for (let i = 0; i < chSet.length; i++) if (renderChannel(chSet[i])) renderedCh++;
        applyOverlaysKeyed(n);
      }
    }
    let phoneOk = false;
    if (phoneCamSpec && phoneRT) {
      phoneOk = renderCamToTarget(phoneCamSpec, phoneRT, PHONE_RT_W / PHONE_RT_H);
      if (phoneOk) phoneFresh = true;
    }
    return { channels: renderedCh, near: n, phone: phoneOk, site: activeKey ? (activeKey.name || "building") : "network" };
  };
  // Only monitors fed under the active key show a picture: a monitor of a
  // different building than the one being watched stays dark.
  function applyOverlaysKeyed(n) {
    for (let i = 0; i < n; i++) _near[i].s._fedKey = screenKey(_near[i].s);
    let anyFresh = false;
    for (let i = 0; i < overlays.length; i++) {
      const o = overlays[i];
      if (i >= n) { o.visible = false; continue; }
      const s = _near[i].s;
      const ch = s.channel % FEED_CHANNELS;
      if (!rtFreshCh[ch] || s._fedKey !== activeKey) { o.visible = false; continue; }
      anyFresh = true;
      if (o.material !== feedMats[ch]) o.material = feedMats[ch];
      o.position.set(s.x + s.nx * SCREEN_GAP, s.y, s.z + s.nz * SCREEN_GAP);
      o.rotation.set(0, Math.atan2(s.nx, s.nz), 0);
      o.scale.set(s.w || 0.5, s.h || 0.3, 1);
      o.visible = true;
    }
    feedRoot.visible = anyFresh;
  }

  let feedT = 0, _netFreshCd = 0, chCursor = 0;
  function tick(dt) {
    if (!CBZ.CONFIG.CCTV_V1) return;
    const g = CBZ.game;
    if (!g || g.state !== "playing" || g.mode !== "city") { if (camRoot) camRoot.visible = false; deactivate(); return; }
    if (!ensureInit()) { deactivate(); return; }
    if (camRoot) camRoot.visible = true;
    if (CBZ.CONFIG.RENDER_FRAMES === false) { deactivate(); return; }
    if (perfNow() - lastRealFrame > 40) { deactivate(); return; }
    const tier = CBZ.getQualityLevel ? CBZ.getQualityLevel() : 4;
    if (tier < 2) { deactivate(); return; }
    simT += dt;

    if (phoneCamSpec && phoneRT) {
      phoneFeedT -= dt;
      if (phoneFeedT <= 0 || !phoneFresh) {
        phoneFeedT = 1 / PHONE_FEED_HZ;
        if (renderCamToTarget(phoneCamSpec, phoneRT, PHONE_RT_W / PHONE_RT_H)) phoneFresh = true;
      }
    }

    if (!screens.length) { deactivate(); return; }
    const P = CBZ.player; if (!P || !P.pos) { deactivate(); return; }
    const n = gatherNear(P.pos.x, P.pos.y, P.pos.z);
    if (!n) { deactivate(); for (let c = 0; c < FEED_CHANNELS; c++) rtFreshCh[c] = false; return; }

    // the building being watched = the nearest monitor the viewer can read
    let inView = false, key = undefined, close = false, minDist = Infinity;
    const usedCh = [];
    const camera = CBZ.camera;
    if (camera) {
      camera.updateMatrixWorld();
      _viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _viewF.setFromProjectionMatrix(_viewM);
      _camP.setFromMatrixPosition(camera.matrixWorld);
      for (let i = 0; i < n; i++) {
        const s = _near[i].s;
        if (!screenInView(s, _camP)) continue;
        const k = screenKey(s);
        if (key === undefined) { key = k; setActive(k); }
        if (k !== activeKey) continue;
        inView = true; auSeen = s;
        // Keep only genuinely close / large readable screens at full rate when busy.
        const distance = Math.hypot(_camP.x - s.x, _camP.y - s.y, _camP.z - s.z);
        if (distance < minDist) minDist = distance;
        const pixels = CBZ.renderer.domElement.height * Math.abs(camera.projectionMatrix.elements[5]) * 0.5;
        if (distance < 3.0 || pixels * Math.max(s.w, s.h) >= 220 * distance) close = true;
        const ch = s.channel % FEED_CHANNELS;
        if (usedCh.indexOf(ch) < 0) usedCh.push(ch);
      }
    }
    auInView = inView;

    seqT += dt;
    const N = activeList ? activeList.length : 0;
    const period = activeList ? SEQ_SEC : NET_CYCLE_SEC;
    if (seqT >= period && (!activeList || N > FEED_CHANNELS)) {
      seqT = 0;
      seqIdx = activeList ? (seqIdx + 1) % Math.ceil(N / FEED_CHANNELS) : seqIdx + 1;
    }

    const moveSpd = (CBZ.sight && CBZ.sight().speed) || 0;
    const netActive = !!(CBZ.net && CBZ.net.active);
    if (inView && usedCh.length && moveSpd < 6 && (!netActive || minDist <= 25)) {
      // Slow or defer monitor renders during heavy frames (both MP and solo),
      // and space out initial !rtFreshCh renders so switching sites doesn't burst 6 RTs back-to-back.
      const load = CBZ.stepLoad ? CBZ.stepLoad() : 0;
      const workMs = CBZ.frameWorkMs || 0;
      const firing = !!(CBZ.fps && CBZ.fps.fireTimer > 0);
      const netFreshBusy = netActive && workMs > 16;
      const frameBusy = workMs > 24 || (netActive && workMs > 18);
      const busy = frameBusy || (!close && load >= 2);
      const veryBusy = !close && (workMs > 30 || load >= 2 || (netActive && workMs > 18));
      feedT -= dt;
      if (_netFreshCd > 0) _netFreshCd -= dt;
      if (workMs <= 24) {
        let pickCh = -1;
        for (let i = 0; i < usedCh.length; i++) if (!rtFreshCh[usedCh[i]]) { pickCh = usedCh[i]; break; }
        const allowFresh = pickCh >= 0 && (netFreshBusy ? _netFreshCd <= 0 : (!busy || feedT <= 0.15));
        const allowRepeat = pickCh < 0 && feedT <= 0 && !veryBusy && !firing;
        if (allowFresh || allowRepeat) {
          if (pickCh < 0) { pickCh = usedCh[chCursor % usedCh.length]; chCursor = (chCursor + 1) % usedCh.length; }
          if (netFreshBusy && !rtFreshCh[pickCh]) _netFreshCd = 0.5;
          feedT = netActive ? 6.0 : (busy ? (close ? 1.0 : 2.0) : 1 / FEED_HZ);
          renderChannel(pickCh);
        }
      }
    }
    applyOverlaysKeyed(n);
  }

  if (CBZ.onUpdate) CBZ.onUpdate(92, tick);
  else CBZ.updaters.push({ order: 92, fn: tick });

  let _camCullAcc = 0;
  if (CBZ.onAlways) CBZ.onAlways(7.45, function (dt) {
    if (!camRoot || !CBZ.camera) return;
    _camCullAcc += (dt || 0.016);
    if (_camCullAcc < 0.25) return;
    _camCullAcc = 0;
    const cp = CBZ.camera.position;
    const kids = camRoot.children;
    for (let i = 0; i < kids.length; i++) {
      const m = kids[i], bs = m.geometry && m.geometry.boundingSphere;
      if (!bs) continue;
      const dd = (m.userData && m.userData.drawDist) || 85;
      const dx = bs.center.x - cp.x, dy = bs.center.y - cp.y, dz = bs.center.z - cp.z;
      const lim = dd + bs.radius + 15;      // (each camera dissolves before dd by itself: core/sight.js)
      const vis = (dx * dx + dy * dy + dz * dz) <= lim * lim;
      if (m.visible !== vis) m.visible = vis;
    }
  });

  CBZ.cctvInfo = function () {
    let siteCams = 0, laid = 0;
    const U = uniqueSites();
    for (const s of U) { if (s.laid) laid++; siteCams += s.cams.length; }
    return {
      cameras: CBZ.cctvCameras.length, network: networkCams().length, sites: U.size, sitesLaid: laid, siteCams: siteCams,
      screens: screens.length, mounts: poolCounts,
      channels: FEED_CHANNELS, active: !!(feedRoot && feedRoot.visible), inView: auInView,
      watching: activeKey ? (activeKey.name || "building") : "network",
      phoneActive: !!(phoneCamSpec && phoneFresh),
    };
  };
  // every camera of the site that owns building b (tools, phone app)
  CBZ.cctvSiteCams = function (b) { ensureInit(); return siteCamsOf(siteOf(b)) || []; };
  CBZ.cctvSiteList = function () {
    ensureInit();
    const out = [];
    for (const s of uniqueSites()) out.push({ name: s.name, kind: s.lot && s.lot.kind, room: s.room || null,
      cams: s.cams.map(function (c) { return c.label + "/" + c.mountKind; }) });
    return out;
  };
  CBZ.cctvFeedBench = function (i) {
    if (!ensureInit()) return null;
    if (i != null) seqIdx = i;
    const t0 = perfNow();
    renderChannel(0);
    return { ms: perfNow() - t0, hidden: auHidden, candidates: auCandidates };
  };
  CBZ.cctvFeedAudit = function () {
    return {
      renders: auRenders, inView: auInView, channels: FEED_CHANNELS,
      seen: auInView && auSeen ? { x: auSeen.x, y: auSeen.y, z: auSeen.z, nx: auSeen.nx, nz: auSeen.nz, channel: auSeen.channel } : null,
      lastHiddenCount: auHidden, far: feedCam ? feedCam.far : 0, candidates: auCandidates, measured: auMeasured,
    };
  };
})();
