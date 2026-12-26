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
  const EXT_MOUNT_H = 3.4;             // facade cameras, above the door head
  const SHOP_MOUNT_H = 3.56;           // clears a storefront fascia (2.48..3.23)
  const IN_MOUNT_MAX = 3.0;            // interior wall cameras: faces stay readable
  const PENDANT_OVER = 3.4;            // ceilings higher than this get a pendant drop
  const PENDANT_TO = 3.1;              // ...down to this height over the floor
  const STREET_CAM_H = 5.0;            // clamp height on a lamp shaft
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
  function Z(x, y, z) { return TR(Math.PI / 2, 0, 0, x, y, z); }

  function bakePart(geo, mat4, rgb) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(mat4);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = rgb[0]; c[i * 3 + 1] = rgb[1]; c[i * 3 + 2] = rgb[2]; }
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
  const C_BODY = col(0xd9dbd8), C_SHIELD = col(0xe8e9e6), C_DARK = col(0x1b1d21), C_BEZEL = col(0x2a2d32),
    C_GLASS = col(0x1f4a5c), C_IR = col(0x4a1c1c), C_METAL = col(0x9aa0a6), C_STRAP = col(0x7e858c),
    C_CABLE = col(0x141518), C_LED = col(0xd92e2e), C_DOME = col(0x23272c), C_WHITE = col(0xe4e5e2);

  // The bullet head, built around its ball knuckle at the origin, looking +Z.
  // `pitch` bakes a tilt in (only the merged gunstore camera uses it); the
  // instanced heads get theirs from the instance matrix.
  const HEAD_LENS = { x: 0, y: 0.11, z: 0.25 };   // lens glass, knuckle-relative, unrotated
  function housingParts(pitch) {
    const R = 0.075, L = 0.32;
    const parts = [
      bakePart(new THREE.CylinderGeometry(R, R, L, 14), Z(0, 0, 0.0), C_BODY),
      bakePart(new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.035, 14), Z(0, 0, -L / 2 - 0.012), C_BEZEL),
      bakePart(new THREE.CylinderGeometry(R * 1.03, R * 1.03, 0.03, 14), Z(0, 0, L / 2 + 0.01), C_BEZEL),
      bakePart(new THREE.CylinderGeometry(R * 0.82, R * 0.82, 0.006, 14), Z(0, 0, L / 2 + 0.027), C_DARK),
      bakePart(new THREE.CylinderGeometry(0.03, 0.034, 0.03, 12), Z(0, 0, L / 2 + 0.04), C_DARK),
      bakePart(new THREE.CylinderGeometry(0.024, 0.024, 0.004, 12), Z(0, 0, L / 2 + 0.056), C_GLASS),
      bakePart(new THREE.BoxGeometry(0.064, 0.022, 0.115), T(0, -0.082, -0.015), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.018, 0.018, 0.036, 8), T(0, -0.10, -0.015), C_METAL),
      bakePart(new THREE.BoxGeometry(0.014, 0.014, 0.008), T(0.044, 0.044, L / 2 + 0.028), C_LED),
    ];
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + Math.PI / 8;
      parts.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.005, 6), Z(Math.cos(a) * 0.05, Math.sin(a) * 0.05, L / 2 + 0.03), C_IR));
    }
    parts.push(bakePart(new THREE.CylinderGeometry(R + 0.014, R + 0.014, L + 0.07, 14, 1, true, Math.PI / 2, Math.PI), Z(0, 0, 0.035), C_SHIELD));
    // saddle bottom (0,-0.11,-0.015) onto the knuckle, then the tilt
    const M = new THREE.Matrix4().multiplyMatrices(TR(-(pitch || 0), 0, 0, 0, 0, 0), T(0, 0.11, 0.015));
    for (let i = 0; i < parts.length; i++) parts[i].applyMatrix4(M);
    return parts;
  }
  function headGeo() { return mergeParts(housingParts(0)); }

  // Mounts. Origin = the contact with the support; +Z = away from it.
  const KNUCKLE = { wall: { x: 0, y: 0.095, z: 0.285 }, clamp: { x: 0, y: 0.095, z: 0.39 }, pole: { x: 0, y: 0.168, z: 0 } };
  function wallMountParts() {
    const P = [
      bakePart(new THREE.BoxGeometry(0.14, 0.19, 0.022), T(0, 0, 0.011), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.019, 0.022, 0.27, 8), Z(0, 0, 0.15), C_METAL),
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0, 0.285), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.018, 0.02, 0.09, 8), T(0, 0.045, 0.285), C_METAL),
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0.095, 0.285), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), TR(0.76, 0, 0, 0, 0.068, 0.088), C_CABLE),
    ];
    for (const sx of [-0.048, 0.048]) for (const sy of [-0.072, 0.072])
      P.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), Z(sx, sy, 0.024), C_DARK));
    return P;
  }
  function clampMountParts() {
    const P = [
      bakePart(new THREE.CylinderGeometry(0.132, 0.132, 0.034, 20), T(0, -0.062, 0), C_STRAP),
      bakePart(new THREE.CylinderGeometry(0.130, 0.130, 0.034, 20), T(0, 0.062, 0), C_STRAP),
      bakePart(new THREE.BoxGeometry(0.12, 0.19, 0.026), T(0, 0, 0.128), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.019, 0.022, 0.26, 8), Z(0, 0, 0.258), C_METAL),
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0, 0.39), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.018, 0.02, 0.09, 8), T(0, 0.045, 0.39), C_METAL),
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0.095, 0.39), C_METAL),
    ];
    for (const sx of [-0.04, 0.04]) for (const sy of [-0.062, 0.062])
      P.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), Z(sx, sy, 0.142), C_DARK));
    return P;
  }
  function poleMountParts() {
    const P = [
      bakePart(new THREE.CylinderGeometry(0.078, 0.084, 0.026, 14), T(0, 0.013, 0), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.022, 0.026, 0.145, 10), T(0, 0.092, 0), C_METAL),
      bakePart(new THREE.SphereGeometry(0.028, 10, 6), T(0, 0.168, 0), C_METAL),
    ];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      P.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6), T(Math.cos(a) * 0.056, 0.028, Math.sin(a) * 0.056), C_DARK));
    }
    return P;
  }
  // Ceiling dome: origin = the ceiling contact, hangs 0.11 m down.
  const DOME_LENS_Y = -0.085;
  function domeGeo() {
    const P = [
      bakePart(new THREE.CylinderGeometry(0.1, 0.1, 0.018, 18), T(0, -0.009, 0), C_WHITE),
      bakePart(new THREE.CylinderGeometry(0.088, 0.094, 0.038, 18), T(0, -0.037, 0), C_WHITE),
      bakePart(new THREE.SphereGeometry(0.074, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), T(0, -0.056, 0), C_DOME),
      bakePart(new THREE.BoxGeometry(0.012, 0.008, 0.012), T(0.07, -0.05, 0.03), C_LED),
    ];
    return mergeParts(P);
  }
  // Pendant rod: unit length along -Y from the origin (instance scale.y = length).
  function rodGeo() {
    return mergeParts([
      bakePart(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 12), T(0, -0.01, 0), C_WHITE),          // ceiling canopy (scaled away with the rod — kept short)
      bakePart(new THREE.CylinderGeometry(0.019, 0.019, 1.0, 8), T(0, -0.5, 0), C_WHITE),
    ]);
  }
  function poleGeo() {
    const POLE = col(0x8d9398), DARK = col(0x3a3f45), BOX = col(0xbfc3c4);
    const P = [
      bakePart(new THREE.BoxGeometry(0.36, 0.025, 0.36), T(0, 0.0125, 0), DARK),
      bakePart(new THREE.CylinderGeometry(0.075, 0.1, POLE_H - 0.31, 12), T(0, (POLE_H - 0.31) / 2 + 0.025, 0), POLE),
      bakePart(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12), T(0, POLE_H - 0.29, 0), POLE),
      bakePart(new THREE.BoxGeometry(0.07, 0.14, 0.02), T(0, 0.55, 0.095), DARK),
      bakePart(new THREE.BoxGeometry(0.26, 0.32, 0.14), T(0, 2.4, -0.16), BOX),
      bakePart(new THREE.BoxGeometry(0.24, 0.02, 0.15), T(0, 2.57, -0.16), BOX),
      bakePart(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 5), T(0.0, 3.4, -0.105), DARK),
    ];
    for (const sx of [-0.14, 0.14]) for (const sz of [-0.14, 0.14])
      P.push(bakePart(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 6), T(sx, 0.045, sz), DARK));
    for (const sy of [2.3, 2.5]) P.push(bakePart(new THREE.CylinderGeometry(0.092, 0.092, 0.02, 12), T(0, sy, 0), DARK));
    return mergeParts(P);
  }
  const POLE_CAP_Y = POLE_H - 0.275;

  // the merged straight-ahead wall camera other files stand themselves
  function headGeoWall(pitch) {
    const P = wallMountParts();
    const H = housingParts(pitch != null ? pitch : -0.36);
    const M = T(KNUCKLE.wall.x, KNUCKLE.wall.y, KNUCKLE.wall.z);
    for (const g of H) g.applyMatrix4(M);
    return mergeParts(P.concat(H));
  }
  CBZ.cctvGeo = { wall: headGeoWall, poleGeo: poleGeo, POLE_H: POLE_H };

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
  // Every camera carries the mesh rows that draw it (cam._rows); the instanced
  // pools are rebuilt from the live camera list, so dropping a camera drops
  // its mount and head with it and nothing can be left floating.
  let meshDirty = true;
  let camSerial = 0;
  function record(spec, rows) {
    const cam = Object.assign({
      id: "cctv" + (++camSerial), fov: FOV_DEFAULT, interior: false, network: true, ours: true,
    }, spec);
    Object.defineProperty(cam, "_rows", { value: rows || {}, enumerable: false });
    CBZ.cctvCameras.push(cam);
    meshDirty = true;
    return cam;
  }

  // A bullet head on a mount. (mx,my,mz) = mount contact, mYaw = mount facing,
  // target = what it watches. The head pans (never more than MAX_PAN off its
  // wall) and tilts on the knuckle; the feed comes from its lens.
  function bullet(kind, mountKind, mx, my, mz, mYaw, tx, ty, tz, spec, extraRows) {
    const kn = KNUCKLE[mountKind];
    const cy = Math.cos(mYaw), sy = Math.sin(mYaw);
    const kx = mx + kn.x * cy + kn.z * sy, ky = my + kn.y, kz = mz - kn.x * sy + kn.z * cy;
    const a = aimFrom(kx, ky + 0.11, kz, tx, ty, tz);
    let yaw = a.yaw;
    if (mountKind !== "pole") {
      const d = wrapPi(yaw - mYaw);
      if (d > MAX_PAN) yaw = mYaw + MAX_PAN; else if (d < -MAX_PAN) yaw = mYaw - MAX_PAN;
    }
    const pitch = Math.max(-1.2, Math.min(0.05, a.pitch));
    const lens = rotYP(HEAD_LENS, yaw, pitch);
    const rows = Object.assign({ head: { x: kx, y: ky, z: kz, yaw: yaw, pitch: pitch } }, extraRows || {});
    rows[mountKind === "wall" ? "wall" : (mountKind === "clamp" ? "clamp" : "polecap")] = { x: mx, y: my, z: mz, yaw: mYaw };
    return record(Object.assign({
      kind: kind, mountKind: mountKind,
      pos: { x: kx + lens.x, y: ky + lens.y, z: kz + lens.z },
      aimYaw: yaw, aimPitch: pitch,
      mountPos: { x: mx, y: my, z: mz },
    }, spec || {}), rows);
  }
  // A ceiling dome (or a pendant dome under a tall ceiling).
  function dome(kind, x, ceilY, floorY, z, tx, ty, tz, spec) {
    let y = ceilY;
    const rows = {};
    if (ceilY - floorY > PENDANT_OVER) {
      const drop = ceilY - (floorY + PENDANT_TO);
      rows.rod = { x: x, y: ceilY, z: z, len: drop };
      y = ceilY - drop;
    }
    rows.dome = { x: x, y: y, z: z };
    const ly = y + DOME_LENS_Y;
    const a = aimFrom(x, ly, z, tx, ty, tz);
    return record(Object.assign({
      kind: kind, mountKind: "dome",
      pos: { x: x, y: ly - 0.02, z: z },
      aimYaw: a.yaw, aimPitch: Math.max(-1.35, Math.min(0.0, a.pitch)),
      mountPos: { x: x, y: ceilY, z: z },
    }, spec || {}), rows);
  }
  // Another file's camera (the gun store's sales floor), stood by this file so
  // its head aims where its feed looks and it draws in the shared pools.
  //   { mount:{x,y,z}, normal:{x,z}, aim:{x,y,z}, name, label, kind, lot, fov }
  // The caller owns its lifetime: splicing it out of CBZ.cctvCameras removes it.
  CBZ.cctvWallCam = function (o) {
    if (!CBZ.CONFIG.CCTV_V1 || !o || !o.mount || !o.normal || !o.aim) return null;
    return bullet(o.kind || "site", "wall", o.mount.x, o.mount.y, o.mount.z, Math.atan2(o.normal.x, o.normal.z),
      o.aim.x, o.aim.y, o.aim.z, { name: o.name, label: o.label, lot: o.lot || null, interior: o.interior !== false,
        network: false, fov: o.fov || FOV_IN, external: true });
  };
  function standPole(kind, x, z, tx, ty, tz, spec) {
    const y0 = groundAt(x, z);
    const yaw = Math.atan2(tx - x, tz - z);
    return bullet(kind, "pole", x, y0 + POLE_CAP_Y, z, yaw, tx, ty, tz, spec,
      { pole: { x: x, y: y0, z: z, yaw: yaw + Math.PI } });   // junction box on the back
  }

  let camRoot = null;
  let builtCount = -1;
  function buildCamMeshes() {
    meshDirty = false;
    builtCount = CBZ.cctvCameras.length;
    const P_WALL = [], P_CLAMP = [], P_POLECAP = [], P_POLE = [], P_DOME = [], P_ROD = [], P_HEAD = [];
    const L = CBZ.cctvCameras;
    for (let i = 0; i < L.length; i++) {
      const r = L[i] && L[i].ours && L[i]._rows;
      if (!r) continue;
      if (r.wall) P_WALL.push(r.wall);
      if (r.clamp) P_CLAMP.push(r.clamp);
      if (r.polecap) P_POLECAP.push(r.polecap);
      if (r.pole) P_POLE.push(r.pole);
      if (r.dome) P_DOME.push(r.dome);
      if (r.rod) P_ROD.push(r.rod);
      if (r.head) P_HEAD.push(r.head);
    }
    poolCounts = { walls: P_WALL.length, clamps: P_CLAMP.length, poles: P_POLE.length, domes: P_DOME.length, heads: P_HEAD.length };
    if (!camRoot) { camRoot = new THREE.Group(); camRoot.name = "cctv-cams"; CBZ.scene.add(camRoot); }
    for (let i = camRoot.children.length - 1; i >= 0; i--) {
      const m = camRoot.children[i]; camRoot.remove(m); if (m.geometry) m.geometry.dispose();
    }
    const mat = buildCamMeshes.mat || (buildCamMeshes.mat = new THREE.MeshLambertMaterial({ vertexColors: true }));
    const o = new THREE.Object3D();
    o.rotation.order = "YXZ";
    const CCTV_CELL = 128;
    const pool = function (name, geo, list, place) {
      if (!list.length) { geo.dispose(); return; }
      if (CBZ.deviceClass === "phone" && geo.attributes) {
        const na = geo.attributes.normal;
        if (na && na.array && !(na.array instanceof Int8Array)) {
          const sa = na.array, qn = new Int8Array(sa.length);
          for (let i = 0; i < sa.length; i++) {
            const v = Math.round(sa[i] * 127);
            qn[i] = v < -127 ? -127 : v > 127 ? 127 : v;
          }
          geo.setAttribute("normal", new THREE.BufferAttribute(qn, na.itemSize || 3, true));
        }
        const ca = geo.attributes.color;
        if (ca && ca.array && !(ca.array instanceof Uint8Array)) {
          const sa = ca.array, qc = new Uint8Array(sa.length);
          for (let i = 0; i < sa.length; i++) {
            const v = Math.round(sa[i] * 255);
            qc[i] = v < 0 ? 0 : v > 255 ? 255 : v;
          }
          geo.setAttribute("color", new THREE.BufferAttribute(qc, ca.itemSize || 3, true));
        }
        if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color", "uv"]);
      }
      geo._shared = true;
      const byCell = new Map();
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const k = Math.floor((c.x || 0) / CCTV_CELL) + "," + Math.floor((c.z || 0) / CCTV_CELL);
        let a = byCell.get(k); if (!a) { a = []; byCell.set(k, a); }
        a.push(c);
      }
      let first = true;
      byCell.forEach(function (sub) {
        let g;
        if (first) { g = geo; first = false; }
        else {
          g = new THREE.BufferGeometry();
          for (const ak in geo.attributes) g.setAttribute(ak, geo.attributes[ak]);
          if (geo.index) g.setIndex(geo.index);
          g._shared = true;
        }
        let nx = 1e9, xx = -1e9, ny = 1e9, xy = -1e9, nz = 1e9, xz = -1e9;
        for (let i = 0; i < sub.length; i++) {
          const c = sub[i];
          if (c.x < nx) nx = c.x; if (c.x > xx) xx = c.x;
          if (c.y < ny) ny = c.y; if (c.y > xy) xy = c.y;
          if (c.z < nz) nz = c.z; if (c.z > xz) xz = c.z;
        }
        g.boundingSphere = new THREE.Sphere(
          new THREE.Vector3((nx + xx) * 0.5, (ny + xy) * 0.5, (nz + xz) * 0.5),
          Math.hypot(xx - nx, xy - ny, xz - nz) * 0.5 + 2.5
        );
        const m = new THREE.InstancedMesh(g, mat, sub.length);
        m.name = name;
        m.frustumCulled = true; m.castShadow = false; m.receiveShadow = false;
        m.userData.drawDist = CBZ.isMobileDevice ? 55 : 85; if (CBZ.softEdge) CBZ.softEdge(mat);
        for (let i = 0; i < sub.length; i++) {
          o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
          place(sub[i]);
          o.updateMatrix();
          m.setMatrixAt(i, o.matrix);
        }
        m.instanceMatrix.needsUpdate = true;
        camRoot.add(m);
      });
    };
    const yawOnly = function (c) { o.position.set(c.x, c.y, c.z); o.rotation.set(0, c.yaw || 0, 0); };
    pool("cctv-mount-wall", mergeParts(wallMountParts()), P_WALL, yawOnly);
    pool("cctv-mount-clamp", mergeParts(clampMountParts()), P_CLAMP, yawOnly);
    pool("cctv-mount-pole", mergeParts(poleMountParts()), P_POLECAP, yawOnly);
    pool("cctv-pole", poleGeo(), P_POLE, yawOnly);
    pool("cctv-dome", domeGeo(), P_DOME, function (c) { o.position.set(c.x, c.y, c.z); });
    pool("cctv-pendant", rodGeo(), P_ROD, function (c) { o.position.set(c.x, c.y, c.z); o.scale.set(1, Math.max(0.05, c.len), 1); });
    pool("cctv-head", headGeo(), P_HEAD, function (c) { o.position.set(c.x, c.y, c.z); o.rotation.set(-c.pitch, c.yaw, 0); });
  }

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

  // Mount a bullet on the inner/outer face of a wall near `p`, sliding along the
  // wall toward `slideTo` (lat) until the plate has a wall behind it and the
  // head has air in front of it.
  // A building far from the player has its colliders PARKED by the streamer
  // (core/citystream.js), so a wall search out there finds nothing. Every face
  // asked for here is one the shell's own numbers put exactly (outer facade at
  // depth 0 / D, inner faces at wt / D - wt), so when no collider answers at
  // all, the shell's face is the face.
  function wallBullet(F, kind, depth, lat, y, ox, oz, target, spec, slideDir) {
    let sawWall = false;
    for (let k = 0; k < 7; k++) {
      const l = lat + (slideDir || 0) * k * 0.9;
      const p = F.at(depth, l);
      if (F.reserved(p.x + ox * 0.35, p.z + oz * 0.35, 0.5)) continue;
      const face = snapWall(p.x, y, p.z, ox, oz, 0.6, 0.3);
      if (!face) continue;
      sawWall = true;
      if (!openAt(face.x + ox * 0.35, y + 0.1, face.z + oz * 0.35)) continue;
      return bullet(kind, "wall", face.x, y, face.z, Math.atan2(ox, oz), target.x, target.y, target.z, spec);
    }
    if (sawWall) return null;
    for (let k = 0; k < 7; k++) {
      const p = F.at(depth, lat + (slideDir || 0) * k * 0.9);
      if (F.reserved(p.x + ox * 0.35, p.z + oz * 0.35, 0.5)) continue;
      return bullet(kind, "wall", p.x, y, p.z, Math.atan2(ox, oz), target.x, target.y, target.z, spec);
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

  function laySite(s) {
    s.laid = true;
    if (!s.lot) s.lot = lotOfBuilding(s.b);
    const lot = s.lot;
    // lay from the record that knows its floors (the shell), else any of them
    let b = s.b;
    for (const r of s.recs) if (Array.isArray(r.floorTops) && r.localDoor) { b = r; break; }
    const F = frameOf(b, lot);
    if (!F) return;
    s.name = siteName(s);
    const kind = (lot && ((lot.building && lot.building.shop && lot.building.shop.kind) || lot.kind)) || "site";
    const isShop = !!(lot && lot.building && lot.building.shop);
    const tag = function (label, interior) {
      return { name: s.name + " · " + label, label: label, site: s.id, lot: lot, interior: !!interior, network: !interior,
        fov: interior ? FOV_IN : FOV_EXT };
    };
    const add = function (c) { if (c) s.cams.push(c); };
    const n = { x: F.nx, z: F.nz }, t = { x: F.tx, z: F.tz };
    const D = 2 * F.halfIn, inSpan = F.halfTan - F.wt;
    // the long side of the facade, away from the door, is where the corner camera goes
    const s1 = F.doorLat <= 0 ? 1 : -1;

    // a re-lay (its control room arrived after the first lay): start clean
    if (s.cams.length) { for (const c of s.cams) dropCam(c); s.cams.length = 0; }

    // 1) FRONT ENTRANCE — facade, near the corner, looking along the wall at the door
    {
      const lat = Math.max(-(F.halfTan - 0.7), Math.min(F.halfTan - 0.7, F.doorLat + s1 * Math.min(8, Math.max(3.5, F.halfTan * 0.6))));
      const y = F.floor0 + (isShop ? SHOP_MOUNT_H : EXT_MOUNT_H);
      const doorOut = F.at(-2.4, F.doorLat);
      add(wallBullet(F, kind, 0, lat, y, -n.x, -n.z, { x: doorOut.x, y: F.ground + 1.0, z: doorOut.z }, tag("Front Entrance", false), -s1));
    }
    if (s.interior) {
      const ceil = F.ceil0, fl = F.floor0;
      const inH = fl + Math.min(IN_MOUNT_MAX, ceil - fl - 0.3);
      // 2) ENTRANCE FROM INSIDE — a dome a few metres in, looking back at the door
      {
        const dd = Math.min(4.8, D * 0.32);
        const p = freeDome(F, dd, F.doorLat + s1 * 1.3, inSpan, ceil, s1 * 0.8);
        const tgt = F.at(F.wt + 0.5, F.doorLat);
        if (p) add(dome(kind, p.x, ceil, fl, p.z, tgt.x, fl + 1.55, tgt.z, tag("Lobby Entrance", true)));
      }
      const v = lot && lot._vaultRoom;
      const vaultLat = (v && v.plx != null && b.ox != null) ? (b.ox + v.plx - F.bx) * t.x + (b.oz + v.plz - F.bz) * t.z : null;
      // a bank laid out in rooms (city/bank.js CBZ.bankPlan): its hall ends at
      // the teller line and its back corner is the manager's office or the
      // stair, so its hall and teller cameras go where the plan says
      const BP = (lot && lot._bankPlan && (lot._bankPlan.full || lot._bankPlan.mid)) ? lot._bankPlan : null;
      // 3) THE FLOOR — high in a back corner, across the whole room to the front
      //    (a bank: the corner away from the strongroom, which would fill the view)
      if (BP) {
        // on the teller line's wall, toward the stair side, down the hall to the street door
        const lat = BP.s * (BP.hT - 2.4);
        const tgt = F.at(D * 0.1, -lat * 0.4);
        add(wallBullet(F, kind, BP.cD - 0.1, lat, inH, -n.x, -n.z, { x: tgt.x, y: fl + 0.4, z: tgt.z }, tag("Banking Hall", true), -BP.s));
      } else {
        const side = vaultLat != null ? (vaultLat > 0 ? -1 : 1) : -s1;
        const lat = side * (inSpan - 0.4);
        const tgt = F.at(D * 0.28, -side * inSpan * 0.35);
        const HALL = { bank: "Banking Hall", casino: "Gaming Floor", jewelry: "Showroom", cityhall: "Public Hall",
          courthouse: "Public Hall", federal: "Public Hall", cityannex: "Public Hall", postoffice: "Public Hall", dmv: "Public Hall", security: "Front Office" };
        const hallName = HALL[kind] || (isShop ? "Sales Floor" : "Lobby");
        add(wallBullet(F, kind, D - F.wt, lat, inH, -n.x, -n.z, { x: tgt.x, y: fl + 0.4, z: tgt.z }, tag(hallName, true), -side));
      }
      // 4) THE MONEY — a bank's teller line and its vault door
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
          if (BP.w2 != null) add(wallBullet(F, kind, BP.w2 - 0.1, BP.s * BP.lineU1 * 0.5, inH, -n.x, -n.z, { x: cust.x, y: fl + 1.2, z: cust.z }, tag("Teller Line", true), BP.s));
          else { const c2 = F.at(BP.hall1 - 1.4, lineMid); add(wallBullet(F, kind, D - F.wt, lineMid, inH, -n.x, -n.z, { x: c2.x, y: fl + 1.2, z: c2.z }, tag("Teller Line", true), -BP.s)); }
        } else {
          const cust = F.at(partDepth - 3.6, tellerLat * 0.4);
          add(wallBullet(F, kind, partDepth, tellerLat, inH, -n.x, -n.z, { x: cust.x, y: fl + 1.2, z: cust.z }, tag("Teller Line", true), vLat > 0 ? -1 : 1));
        }
        // the vault door from the staff side of the counter, well off to one side
        const vp = freeDome(F, partDepth - 1.5, vLat + (vLat > 0 ? -3.4 : 3.4), inSpan, ceil, vLat > 0 ? -0.8 : 0.8);
        const vd = F.at(partDepth, vLat);
        if (vp) add(dome(kind, vp.x, ceil, fl, vp.z, vd.x, fl + 1.1, vd.z, tag("Vault Door", true)));
      }
      // 5) THE CONTROL ROOM watches itself (high on the monitor wall, over the operators)
      if (s.room && s.room.mount) {
        const R = s.room;
        const f = snapWall(R.mount.x, R.mount.y, R.mount.z, R.normal.x, R.normal.z, 0.7, 0.3) || R.mount;
        add(bullet(kind, "wall", f.x, f.y, f.z, Math.atan2(R.normal.x, R.normal.z),
          R.aim.x, R.aim.y, R.aim.z, tag("Security Office", true)));
      }
    }
    // 6) REAR — the back wall, from its corner, along the alley / loading side
    {
      const lat = s1 * (F.halfTan - 0.7);
      const tgt = F.at(D + 6, -s1 * F.halfTan * 0.3);
      add(wallBullet(F, kind, D, lat, F.floor0 + EXT_MOUNT_H, n.x, n.z, { x: tgt.x, y: F.ground + 0.6, z: tgt.z }, tag("Rear", false), -s1));
    }
    // 7) SIDE — the far side wall near the back, looking forward along it
    {
      const q = -s1;
      const p = F.at(D - 1.0, q * F.halfTan);
      const face = snapWall(p.x, F.floor0 + EXT_MOUNT_H, p.z, q * t.x, q * t.z, 0.6, 0.3)
        || { x: p.x, y: F.floor0 + EXT_MOUNT_H, z: p.z };
      {
        const tgt = F.at(1.2, q * (F.halfTan + 4.5));
        add(bullet(kind, "wall", face.x, face.y, face.z, Math.atan2(q * t.x, q * t.z), tgt.x, F.ground + 0.6, tgt.z, tag("Side", false)));
      }
    }
    for (let i = 0; i < s.cams.length; i++) s.cams[i].channelCode = "CAM " + String(i + 1).padStart(2, "0");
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

    // guarded trades are sites whether or not a control room was built over them
    const GUARDED = { bank: 1, guns: 1, jewelry: 1, security: 1, casino: 1, cityhall: 1, courthouse: 1, federal: 1 };
    const lots = arena.lots || [];
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i], b = lot && lot.building;
      if (!b) continue;
      const k = (b.shop && b.shop.kind) || lot.kind;
      if (!GUARDED[k]) continue;
      CBZ.cctvSite(b, { lot: lot, interior: k !== "guns" });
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
        cityCams.push(bullet("jail", "wall", face.x, face.y, face.z, Math.atan2(ux, uz),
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
          const c = wallBullet(F, "exec", 0, lat, F.floor0 + 3.6, -F.nx, -F.nz, { x: mouth.x, y: F.ground + 1.0, z: mouth.z },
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
          cityCams.push(bullet("terminal", "wall", face.x, face.y, face.z, Math.atan2(ax, az), stand.x, y0 + 2.0, stand.z,
            { name: (ap.name || "Airport") + " · Stand " + (g.num || g.id || i + 1), fov: FOV_EXT }));
        }
        const k0 = toW(midLx, termZ1), kOut = toW(midLx, termZ1 + 10);
        let lx = kOut.x - k0.x, lz = kOut.z - k0.z; const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
        const km = toW(midLx - 30, termZ1), kt = toW(midLx + 10, termZ1 + 7);
        const ky = groundAt(km.x, km.z);
        const kf = snapWall(km.x - lx * 0.6, ky + 4.2, km.z - lz * 0.6, lx, lz, 2.5, 1.0) || { x: km.x, y: ky + 4.2, z: km.z };
        cityCams.push(bullet("terminal", "wall", kf.x, kf.y, kf.z, Math.atan2(lx, lz), kt.x, ky + 1.0, kt.z,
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
      cityCams.push(bullet("street", "clamp", best.x, y0 + STREET_CAM_H, best.z, yaw, J.x, groundAt(J.x, J.z) + 0.3, J.z,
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
  let placedArena = null;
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

  function renderCamToTarget(cam, target, aspect) {
    if (!cam || !cam.pos || !target || !CBZ.renderer) return false;
    buildFeedResources();
    const p = cam.pos;
    const pitch = cam.aimPitch != null ? cam.aimPitch : -0.36;
    const yaw = cam.aimYaw != null ? cam.aimYaw : 0;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    feedCam.position.set(p.x, p.y, p.z);
    feedCam.lookAt(p.x + Math.sin(yaw) * cp, p.y + sp, p.z + Math.cos(yaw) * cp);
    const far = cam.interior ? Math.min(160, feedFar()) : feedFar();
    const fov = cam.fov || FOV_DEFAULT;
    const asp = aspect || (RT_W / RT_H);
    if (feedCam.far !== far || feedCam.fov !== fov || Math.abs(feedCam.aspect - asp) > 0.001) {
      feedCam.far = far; feedCam.fov = fov; feedCam.aspect = asp;
      feedCam.updateProjectionMatrix();
    }
    const renderer = CBZ.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : true;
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
    if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false;
    auHidden = 0;
    let ok = false;
    try {
      const aroot = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
      if (aroot) auHidden = scopeApply(aroot);
      renderer.setRenderTarget(target);
      renderer.render(CBZ.scene, feedCam);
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
      scopeRestore();
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevTarget || null);
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = prevAuto;
      if (camRoot) camRoot.visible = camVis;
      if (feedRoot) feedRoot.visible = feedVis;
      for (let i = 0; i < hiddenCamKids.length; i++) hiddenCamKids[i].visible = true;
    }
    if (ok) auRenders++;
    return ok;
  }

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
