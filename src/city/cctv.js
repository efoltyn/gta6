/* ============================================================
   city/cctv.js — THE CCTV LAYER (flag CCTV_V1, default true).

   OWNER (verbatim intent): "Computers on desks — one of the purposes of
   them is cameras. Add cameras to the game, and there's a purpose for
   computers. Put footage from the cameras."

   Two halves that meet in the middle:

     1) CAMERAS IN THE WORLD — flush-mounted security-camera props placed
        DETERMINISTICALLY where the city watches itself: bank / gun-store /
        jewelry / casino / Sentinel Security / civic landmarks, the precinct,
        the military gate, the airport terminal, the executive mega-tower
        flanking pier, major downtown towers, and a hashed subset of street
        lamp shafts.
        Three non-tilted mount pools (wall plate, 360° lamp-shaft clamp,
        pole-cap flange) keep every mounting plate/collar strictly plumb/level
        and flush against its support while ONLY the camera housing pitches
        down on its ball knuckle. Every camera registers
        { id, name, kind, lot, pos, aimYaw, aimPitch } in CBZ.cctvCameras.

     2) MULTI-CHANNEL FOOTAGE ON MONITORS + 3D PHONE CAMS APP —
        Security control rooms, Sentinel Security's monitor wall, ops centers,
        desk terminals, and the executive office register monitor faces via
        CBZ.cctvAddScreen(x, y, z, nx, nz, opts). A 6-channel round-robin RT
        bank (256x144 each, rendering 1 channel per tick at FEED_HZ) lets
        multi-screen security rooms display up to 6 DIFFERENT live camera
        feeds simultaneously at the same tiny per-tick GPU budget.
        CBZ.cctvPhoneFeed provides a dedicated lazy 320x200 live feed RT for
        the 3D smartphone's Security Cams app (zero cost when closed).

   OFF: CBZ.CONFIG.CCTV_V1 = false (config.js) removes the whole layer.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  if (CBZ.CONFIG.CCTV_V1 == null) CBZ.CONFIG.CCTV_V1 = true;

  // ---- tunables (one-line knobs; owner judges the look by playing) --------
  const RT_W = 256, RT_H = 144;        // shared feed resolution (low, CCTV-grade)
  const PHONE_RT_W = 320, PHONE_RT_H = 200; // 3D smartphone Cams app live feed
  const FEED_CHANNELS = 6;             // distinct live camera channels for multi-screen rooms
  const SCREEN_RANGE = 26;             // monitors within this of the player get a feed overlay
  const SCREEN_RANGE2 = SCREEN_RANGE * SCREEN_RANGE;
  const READ_RANGE = 22;               // the CAMERA must be this close to an overlaid monitor to render its feed
  const READ_RANGE2 = READ_RANGE * READ_RANGE;
  const FEED_HZ = 10;                  // max world-monitor RT renders per second (round-robin across channels)
  const PHONE_FEED_HZ = 8;             // live phone Cams app refresh rate while open
  const LOS_EVERY = 0.25;              // seconds between wall tests of one monitor
  const OVERLAY_POOL = 16;             // max live feed screens shown at once (supports 6-screen wall + consoles)
  const CYCLE_SEC = 4.5;               // dwell per camera before advancing the channel offset
  const MOUNT_H = 3.25;                // standard wall-camera mount height (above ground)
  const SHOP_MOUNT_H = 3.56;           // clears storefront fascia signboard (y = 2.48..3.23)
  const POLE_H = 4.4;                  // street/gate camera pole height
  const CAM_PITCH = -0.36;             // wall cams pitch down cleanly on their ball knuckle
  const POLE_PITCH = -0.48;            // lamp & pole cams pitch further down
  const FEED_FOV = 64;                 // cctv lens field of view
  const FEED_TINT = 0xc2d0dc;          // cool, slightly desaturated monitor multiply (no shader)
  const PHONE_FEED_TINT = 0xeaf4f2;    // crisp phone monitor tint
  const SCREEN_GAP = 0.018;            // live feed sits slightly proud of the physical glass
  const STREET_POLE_MAX = 8;           // cap on hashed street-pole cameras
  const STREET_POLE_THRESH = 0.14;     // hash01 gate for a lamp post to earn a street cam
  const TOWER_CAM_MAX = 4;             // additional tall downtown tower exterior cameras
  // ---- scoped-feed knobs (see the SCOPED FEED block above renderFeed) -----
  const FEED_FAR_FULL = 520;           // the as-shipped feed far plane
  const FEED_FAR_MIN = 260;            // never scope tighter than this, whatever a tier publishes
  const SCOPE_PAD = 18;                // metres of slack added to every measured subtree sphere
  const SCOPE_MEASURES = 24;           // fresh subtree measurements allowed per feed render

  // ---- public buses -------------------------------------------------------
  CBZ.cctvCameras = CBZ.cctvCameras || [];   // { id, name, kind, lot, pos:{x,y,z}, aimYaw, aimPitch }
  const screens = [];                         // feed-screen anchors { x,y,z, nx,nz, w,h, channel, losT, losClear }
  CBZ.cctvScreens = screens;                  // read-only view for probes (tools, console)

  // Build-path registration from interior builders (security rooms, Sentinel
  // Security, ops centers, desk farms, exec office). World coords + OUTWARD
  // screen normal. Optional opts: { w, h, channel }. Deduped within 0.14m.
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
    screens.push({ x: x, y: y, z: z, nx: ux, nz: uz, w: w, h: h, channel: ch, losT: -1e9, losClear: false });
  };

  // ========================================================================
  //  GEOMETRY — bullet security cameras whose MOUNTING PLATES / CLAMPS /
  //  FLANGES NEVER TILT!
  //
  //  Each geometry is placed with YAW-ONLY rotation around its exact support
  //  contact point:
  //    • headGeoWall(pitch):  origin (0,0,0) = exact back face of vertical wall
  //      plate; outward normal = +Z. Only the camera head pitches down around
  //      its ball knuckle at (0, 0.095, 0.285).
  //    • headGeoClamp(pitch): origin (0,0,0) = exact center axis of street-lamp
  //      shaft at mount height (r ≈ 0.108 m); two 360° galvanized banding
  //      straps hug the pole with zero air gap while the arm + pitched head
  //      project along +Z.
  //    • headGeoPole(pitch):  origin (0,0,0) = exact top face of the pole cap;
  //      horizontal adaptor flange sits flush at y = 0 centered on the pole
  //      axis while ONLY the camera head pitches down on its ball knuckle.
  // ========================================================================
  function col(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }
  const _e3 = new THREE.Euler(), _q3 = new THREE.Quaternion(), _p3 = new THREE.Vector3(), _s3 = new THREE.Vector3(1, 1, 1);
  function T(x, y, z) { return new THREE.Matrix4().makeTranslation(x, y, z); }
  function TR(rx, ry, rz, x, y, z) {
    _e3.set(rx || 0, ry || 0, rz || 0); _q3.setFromEuler(_e3);
    return new THREE.Matrix4().compose(_p3.set(x, y, z), _q3, _s3);
  }
  // A Y-axis cylinder laid along +Z (rotation.x = PI/2 points +Y at +Z)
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
      const p = g.attributes.position.array; pos.set(p, op);
      const nn = g.attributes.normal ? g.attributes.normal.array : null; if (nn) nrm.set(nn, op);
      c.set(g.attributes.color.array, op);
      op += p.length;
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
    C_CABLE = col(0x141518), C_LED = col(0xd92e2e);

  // Camera housing + sun shield + lens + IR ring + saddle clamp, pitched by
  // `pitch` (negative = nose down) around the ball-joint pivot (px, py, pz).
  function housingPartsAt(px, py, pz, pitch) {
    const R = 0.075, L = 0.32;
    const parts = [
      bakePart(new THREE.CylinderGeometry(R, R, L, 14), Z(0, 0, 0.0), C_BODY),                       // housing
      bakePart(new THREE.CylinderGeometry(R * 1.02, R * 1.02, 0.035, 14), Z(0, 0, -L / 2 - 0.012), C_BEZEL),   // rear cap
      bakePart(new THREE.CylinderGeometry(R * 1.03, R * 1.03, 0.03, 14), Z(0, 0, L / 2 + 0.01), C_BEZEL),     // front bezel
      bakePart(new THREE.CylinderGeometry(R * 0.82, R * 0.82, 0.006, 14), Z(0, 0, L / 2 + 0.027), C_DARK),    // black face
      bakePart(new THREE.CylinderGeometry(0.03, 0.034, 0.03, 12), Z(0, 0, L / 2 + 0.04), C_DARK),             // lens barrel
      bakePart(new THREE.CylinderGeometry(0.024, 0.024, 0.004, 12), Z(0, 0, L / 2 + 0.056), C_GLASS),         // lens glass
      // saddle clamp directly under housing -> joins the ball knuckle cleanly
      bakePart(new THREE.BoxGeometry(0.064, 0.022, 0.115), T(0, -0.082, -0.015), C_METAL),
      bakePart(new THREE.CylinderGeometry(0.018, 0.018, 0.036, 8), T(0, -0.10, -0.015), C_METAL),
      // tiny status indicator dot on front bezel
      bakePart(new THREE.BoxGeometry(0.014, 0.014, 0.008), T(0.044, 0.044, L / 2 + 0.028), C_LED),
    ];
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + Math.PI / 8;
      parts.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.005, 6), Z(Math.cos(a) * 0.05, Math.sin(a) * 0.05, L / 2 + 0.03), C_IR));
    }
    // sun shield half-shell over top
    parts.push(bakePart(new THREE.CylinderGeometry(R + 0.014, R + 0.014, L + 0.07, 14, 1, true, Math.PI / 2, Math.PI), Z(0, 0, 0.035), C_SHIELD));

    // Transform: shift saddle bottom (0, -0.11, -0.015) to origin, rotate nose down
    // (+X rotation by -pitch when pitch < 0), then translate to ball knuckle (px, py, pz).
    const mShift = T(0, 0.11, 0.015);
    const mRot = TR(-(pitch != null ? pitch : CAM_PITCH), 0, 0, 0, 0, 0);
    const mPos = T(px, py, pz);
    const M = new THREE.Matrix4().multiplyMatrices(mPos, mRot).multiply(mShift);
    for (let i = 0; i < parts.length; i++) parts[i].applyMatrix4(M);
    return parts;
  }

  // WALL-MOUNTED CAMERA: back face of vertical mounting plate sits at z = 0.000.
  function headGeoWall(pitch) {
    const P = [
      bakePart(new THREE.BoxGeometry(0.14, 0.19, 0.022), T(0, 0, 0.011), C_METAL),                 // plumb wall plate (z = 0..0.022)
      bakePart(new THREE.CylinderGeometry(0.019, 0.022, 0.27, 8), Z(0, 0, 0.15), C_METAL),         // horizontal arm (z = 0.015..0.285)
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0, 0.285), C_METAL),                   // elbow
      bakePart(new THREE.CylinderGeometry(0.018, 0.02, 0.09, 8), T(0, 0.045, 0.285), C_METAL),     // short vertical riser
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0.095, 0.285), C_METAL),               // ball knuckle
      // conduit cable tucked cleanly from wall plate up into the rear cap
      bakePart(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), TR(0.76, 0, 0, 0, 0.068, 0.088), C_CABLE),
    ];
    for (const sx of [-0.048, 0.048]) for (const sy of [-0.072, 0.072])
      P.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), Z(sx, sy, 0.024), C_DARK));
    return mergeParts(P.concat(housingPartsAt(0, 0.095, 0.285, pitch != null ? pitch : CAM_PITCH)));
  }

  // LAMP-SHAFT CLAMP CAMERA: origin (0,0,0) = center axis of tapered street-lamp
  // shaft at y0 + 5.0 (shaft radius ≈ 0.114 m). Two 360° galvanized banding
  // straps wrap cleanly outside the pole shaft while the bracket & pitched housing project +Z.
  function headGeoClamp(pitch) {
    const P = [
      bakePart(new THREE.CylinderGeometry(0.132, 0.132, 0.034, 20), T(0, -0.062, 0), C_STRAP),     // lower pole band (clean wrap)
      bakePart(new THREE.CylinderGeometry(0.130, 0.130, 0.034, 20), T(0, 0.062, 0), C_STRAP),      // upper pole band (clean wrap)
      bakePart(new THREE.BoxGeometry(0.12, 0.19, 0.026), T(0, 0, 0.128), C_METAL),                 // clamp saddle plate
      bakePart(new THREE.CylinderGeometry(0.019, 0.022, 0.26, 8), Z(0, 0, 0.258), C_METAL),        // horizontal arm (z = 0.13..0.39)
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0, 0.39), C_METAL),                    // elbow
      bakePart(new THREE.CylinderGeometry(0.018, 0.02, 0.09, 8), T(0, 0.045, 0.39), C_METAL),      // vertical riser
      bakePart(new THREE.SphereGeometry(0.026, 10, 6), T(0, 0.095, 0.39), C_METAL),                // ball knuckle
      // conduit cable cleanly tucked between saddle plate and rear cap
      bakePart(new THREE.CylinderGeometry(0.006, 0.006, 0.15, 6), TR(0.78, 0, 0, 0, 0.068, 0.198), C_CABLE),
    ];
    for (const sx of [-0.04, 0.04]) for (const sy of [-0.062, 0.062])
      P.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), Z(sx, sy, 0.142), C_DARK));
    return mergeParts(P.concat(housingPartsAt(0, 0.095, 0.39, pitch != null ? pitch : POLE_PITCH)));
  }

  // POLE-CAP CAMERA: origin (0,0,0) = exact top face of the site pole cap
  // (y = y0 + POLE_H - 0.275). Adaptor flange sits strictly level at y = 0
  // dead-centered on the pole axis; ONLY the housing pitches on the ball joint.
  function headGeoPole(pitch) {
    const P = [
      bakePart(new THREE.CylinderGeometry(0.078, 0.084, 0.026, 14), T(0, 0.013, 0), C_METAL),      // level flange (y = 0..0.026)
      bakePart(new THREE.CylinderGeometry(0.022, 0.026, 0.145, 10), T(0, 0.092, 0), C_METAL),      // vertical riser post
      bakePart(new THREE.SphereGeometry(0.028, 10, 6), T(0, 0.168, 0), C_METAL),                   // ball knuckle
    ];
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + Math.PI / 4;
      P.push(bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 6), T(Math.cos(a) * 0.056, 0.028, Math.sin(a) * 0.056), C_DARK));
    }
    return mergeParts(P.concat(housingPartsAt(0, 0.168, 0, pitch != null ? pitch : POLE_PITCH)));
  }

  // A SITE CCTV POLE: anchor-bolted base plate (bottom at y = 0.000), tapered
  // galvanised shaft, handhole, NEMA junction box at 2.4 m, top cap (top face
  // at y = POLE_H - 0.275 where headGeoPole seats flush).
  function poleGeo() {
    const POLE = col(0x8d9398), DARK = col(0x3a3f45), BOX = col(0xbfc3c4);
    const P = [
      bakePart(new THREE.BoxGeometry(0.36, 0.025, 0.36), T(0, 0.0125, 0), DARK),                                       // base plate
      bakePart(new THREE.CylinderGeometry(0.075, 0.1, POLE_H - 0.31, 12), T(0, (POLE_H - 0.31) / 2 + 0.025, 0), POLE), // shaft
      bakePart(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 12), T(0, POLE_H - 0.29, 0), POLE),                        // top cap (top = POLE_H - 0.275)
      bakePart(new THREE.BoxGeometry(0.07, 0.14, 0.02), T(0, 0.55, 0.095), DARK),                                      // handhole cover
      bakePart(new THREE.BoxGeometry(0.26, 0.32, 0.14), T(0, 2.4, -0.16), BOX),                                        // junction box
      bakePart(new THREE.BoxGeometry(0.24, 0.02, 0.15), T(0, 2.57, -0.16), BOX),                                       // lid lip
      bakePart(new THREE.CylinderGeometry(0.012, 0.012, 1.7, 5), T(0.0, 3.4, -0.105), DARK),                           // conduit
    ];
    for (const sx of [-0.14, 0.14]) for (const sz of [-0.14, 0.14])
      P.push(bakePart(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 6), T(sx, 0.045, sz), DARK));
    for (const sy of [2.3, 2.5]) P.push(bakePart(new THREE.CylinderGeometry(0.092, 0.092, 0.02, 12), T(0, sy, 0), DARK));
    return mergeParts(P);
  }

  CBZ.cctvGeo = { wall: headGeoWall, clamp: headGeoClamp, pole: headGeoPole, poleGeo: poleGeo, POLE_H: POLE_H };

  // ========================================================================
  //  FEED RESOURCES — 6-channel world monitor RT bank + lazy 3D phone RT.
  // ========================================================================
  let rts = null, feedMats = null, rtFreshCh = null, feedCam = null, overlays = null, feedRoot = null, resReady = false;
  let phoneRT = null, phoneMat = null, phoneFresh = false, phoneCamSpec = null, phoneFeedT = 0;

  function makeRT(w, h) {
    const t = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat,
    });
    t.texture.generateMipmaps = false;
    if (THREE.screenTarget) THREE.screenTarget(t);
    else if (THREE.SRGBColorSpace) t.texture.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function buildFeedResources() {
    if (resReady) return;
    resReady = true;
    rts = [];
    feedMats = [];
    rtFreshCh = [];
    for (let ch = 0; ch < FEED_CHANNELS; ch++) {
      const t = makeRT(RT_W, RT_H);
      const m = new THREE.MeshBasicMaterial({
        map: t.texture, color: FEED_TINT,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      if ("toneMapped" in m) m.toneMapped = false;
      if (THREE.screenTargetMap) THREE.screenTargetMap(m);
      rts.push(t);
      feedMats.push(m);
      rtFreshCh.push(false);
    }
    feedCam = new THREE.PerspectiveCamera(FEED_FOV, RT_W / RT_H, 0.3, FEED_FAR_FULL);
    feedRoot = new THREE.Group();
    feedRoot.name = "cctv-feeds";
    const unitQuad = new THREE.PlaneGeometry(1, 1);
    overlays = [];
    for (let i = 0; i < OVERLAY_POOL; i++) {
      const m = new THREE.Mesh(unitQuad, feedMats[i % FEED_CHANNELS]);
      m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false;
      m.visible = false;
      m.userData.cctv = true;
      feedRoot.add(m);
      overlays.push(m);
    }
    CBZ.scene.add(feedRoot);
  }

  function ensurePhoneRT() {
    buildFeedResources();
    if (!phoneRT) {
      phoneRT = makeRT(PHONE_RT_W, PHONE_RT_H);
      phoneMat = new THREE.MeshBasicMaterial({
        map: phoneRT.texture, color: PHONE_FEED_TINT,
        fog: false, transparent: false, depthWrite: false,
      });
      if ("toneMapped" in phoneMat) phoneMat.toneMapped = false;
      if (THREE.screenTargetMap) THREE.screenTargetMap(phoneMat);
    }
    return phoneMat;
  }

  // ========================================================================
  //  GROUND & COLLIDER HELPERS — keep every camera seated 0.000 m flush.
  // ========================================================================
  function groundAt(x, z) {
    let y = 0;
    try {
      if (CBZ.cityGroundHeightAt) {
        const g = +CBZ.cityGroundHeightAt(x, z);
        if (Number.isFinite(g)) y = g;
      }
    } catch (e) {}
    try {
      const st = (CBZ.streetKit && CBZ.streetKit.heightAt) ? CBZ.streetKit : (CBZ.city && CBZ.city.arena && CBZ.city.arena.street);
      if (st && typeof st.heightAt === "function") {
        const h = +st.heightAt(x, z);
        if (Number.isFinite(h) && h > y) y = h;
      }
    } catch (e) {}
    return y;
  }

  function colliderAt(px, py, pz) {
    const L = CBZ.colliders || [];
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c) continue;
      if (px < c.minX || px > c.maxX || pz < c.minZ || pz > c.maxZ) continue;
      if (c.y0 != null && py < c.y0) continue;
      if (c.y1 != null && py > c.y1) continue;
      // ignore tiny thin lamp/pole colliders when searching for a building wall
      if ((c.maxX - c.minX) < 0.45 && (c.maxZ - c.minZ) < 0.45) continue;
      return c;
    }
    return null;
  }

  // Snap a proposed wall-plate point (fx, my, fz) with outward unit normal (ox, oz)
  // flush to the exact outer face of the solid building wall collider behind it.
  // Returns { x, y, z, hit: true } if a real wall collider backs the point.
  function snapWallCollider(fx, my, fz, ox, oz) {
    // Search slightly outward (-0.35) to inward (+1.2) along -outward for the
    // outermost solid wall face.
    for (let d = -0.35; d <= 1.25; d += 0.04) {
      const c = colliderAt(fx - ox * d, my, fz - oz * d);
      if (!c) continue;
      // Snap cleanly to the exact outer face of this collider along (ox, oz)
      let sx = fx, sz = fz;
      if (Math.abs(ox) > 0.5) sx = ox > 0 ? c.maxX : c.minX;
      else sz = oz > 0 ? c.maxZ : c.minZ;
      return { x: sx, y: my, z: sz, hit: true };
    }
    return { x: fx, y: my, z: fz, hit: false };
  }

  // ========================================================================
  //  PLACEMENT — rebuilt per world (arena identity).
  //  Three head pools (wall, lamp-clamp, pole-cap) + one pole pool.
  // ========================================================================
  let camRoot = null, headWallMesh = null, headClampMesh = null, headPoleMesh = null, poleMesh = null;
  const _walls = [];   // { x, y, z, yaw } — back face of vertical wall plate
  const _clamps = [];  // { x, y, z, yaw } — center axis of street-lamp shaft
  const _poleHeads = []; // { x, y, z, yaw } — top face of site pole cap
  const _poles = [];   // { x, y0, z, yaw }

  function pushCamRecord(kind, name, lot, lx, ly, lz, yaw, pitch, mountKind, mx, my, mz) {
    CBZ.cctvCameras.push({
      id: "cctv" + CBZ.cctvCameras.length,
      kind: kind,
      name: name || kind,
      lot: lot || null,
      pos: { x: lx, y: ly, z: lz },
      aimYaw: yaw,
      aimPitch: pitch,
      mountKind: mountKind,
      mountPos: { x: mx, y: my, z: mz },
    });
  }

  function addWallMount(kind, mx, my, mz, ox, oz, name, lot) {
    const yaw = Math.atan2(ox, oz);
    _walls.push({ x: mx, y: my, z: mz, yaw: yaw });
    // Lens glass stands ~0.50 m proud of the wall plate and +0.12 m above plate center
    pushCamRecord(kind, name, lot, mx + ox * 0.50, my + 0.12, mz + oz * 0.50, yaw, CAM_PITCH, "wall", mx, my, mz);
    return true;
  }

  function addClampMount(kind, lx, ly, lz, yaw, name, lot) {
    _clamps.push({ x: lx, y: ly, z: lz, yaw: yaw });
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    pushCamRecord(kind, name, lot, lx + sx * 0.60, ly + 0.12, lz + sz * 0.60, yaw, POLE_PITCH, "clamp", lx, ly, lz);
    return true;
  }

  function addPoleCam(kind, x, z, yaw, name, lot) {
    const y0 = groundAt(x, z);
    const capTopY = y0 + POLE_H - 0.275;
    _poles.push({ x: x, y0: y0, z: z, yaw: yaw });
    _poleHeads.push({ x: x, y: capTopY, z: z, yaw: yaw });
    const sx = Math.sin(yaw), sz = Math.cos(yaw);
    pushCamRecord(kind, name, lot, x + sx * 0.26, capTopY + 0.23, z + sz * 0.26, yaw, POLE_PITCH, "pole", x, capTopY, z);
    return true;
  }

  // Resolve a flush wall-mounted camera on ANY building lot (downtown buildings.js
  // shells, towngen.js town shops, Mega-Tower flanking pier, civic landmarks).
  // Never trusts whether door.nx/nz is inward vs outward — derives the true
  // outward normal directly from the building center -> door vector, places on
  // the exact outer shell face, and snaps/validates against real wall colliders
  // so a camera can NEVER float inside an open bay, portico, or doorway!
  function addLotWallCam(kind, lot, opts) {
    if (!lot || !lot.building) return false;
    const b = lot.building;
    const door = b.door;
    if (!door || door.x == null) return false;
    opts = opts || {};

    const bx = b.ox != null ? b.ox : (b.x != null ? b.x : lot.cx);
    const bz = b.oz != null ? b.oz : (b.z != null ? b.z : lot.cz);
    const bw = b.w || lot.w || 12;
    const bd = b.d || lot.d || 12;

    // Determine TRUE outward cardinal normal (ox, oz) pointing from center -> door
    let ox = 0, oz = 0;
    const ddx = door.x - bx, ddz = door.z - bz;
    if (Math.abs(ddx) > 0.25 || Math.abs(ddz) > 0.25) {
      if (Math.abs(ddx) >= Math.abs(ddz)) ox = ddx > 0 ? 1 : -1;
      else oz = ddz > 0 ? 1 : -1;
    } else if (typeof b.side === "number") {
      if (b.side === 0) oz = -1;
      else if (b.side === 1) oz = 1;
      else if (b.side === 2) ox = -1;
      else ox = 1;
    } else {
      const L = Math.hypot(door.nx || 0, door.nz || 0) || 1;
      ox = -(door.nx || 0) / L; oz = -(door.nz != null ? door.nz : 1) / L;
    }

    const tx = -oz, tz = ox;                                    // tangent along facade
    const halfSpan = (Math.abs(ox) > 0.5 ? bd : bw) / 2;
    const halfDepth = (Math.abs(ox) > 0.5 ? bw : bd) / 2;

    // Base tangential coordinate: door center along wall (clamped inside facade)
    const doorTan = (door.x - bx) * tx + (door.z - bz) * tz;
    const baseTan = Math.max(-(halfSpan - 0.6), Math.min(halfSpan - 0.6, doorTan + (opts.tanOff || 0)));

    const fx0 = bx + ox * halfDepth + tx * baseTan;
    const fz0 = bz + oz * halfDepth + tz * baseTan;
    const y0 = groundAt(fx0, fz0);
    const isShop = kind === "bank" || kind === "guns" || kind === "jewelry" || kind === "security" || kind === "casino";
    const isCivic = kind === "cityhall" || kind === "courthouse" || kind === "federal";
    const baseH = opts.h != null ? opts.h : (isCivic ? 4.35 : (isShop ? SHOP_MOUNT_H : MOUNT_H));
    const my0 = y0 + baseH;

    // Validate & snap flush onto an actual solid building wall collider.
    let best = snapWallCollider(fx0, my0, fz0, ox, oz);
    if (!best.hit && (CBZ.colliders && CBZ.colliders.length)) {
      // If center is an open double-height bay / portico / hangar mouth, shift
      // tangentially to the nearest solid structural pier!
      const shifts = [1.5, -1.5, 2.6, -2.6, 3.8, -3.8, 5.2, -5.2, 6.8, -6.8, 8.2, -8.2];
      for (let i = 0; i < shifts.length; i++) {
        const t2 = baseTan + shifts[i];
        if (Math.abs(t2) > halfSpan - 0.45) continue;
        const p2 = snapWallCollider(bx + ox * halfDepth + tx * t2, my0, bz + oz * halfDepth + tz * t2, ox, oz);
        if (p2.hit) { best = p2; break; }
      }
      // Or try slightly higher onto a solid header spandrel if still unhit
      if (!best.hit) {
        for (let dh = 0.7; dh <= 2.8; dh += 0.7) {
          const p3 = snapWallCollider(fx0, my0 + dh, fz0, ox, oz);
          if (p3.hit) { best = p3; break; }
        }
      }
    }

    const label = opts.name || (b.name ? (b.name + " Front") : (kind.toUpperCase() + " Front"));
    return addWallMount(kind, best.x, best.y, best.z, ox, oz, label, lot);
  }

  function placeCameras(arena, city) {
    CBZ.cctvCameras.length = 0;
    _walls.length = 0; _clamps.length = 0; _poleHeads.length = 0; _poles.length = 0;
    const center = arena.center || { x: 0, z: 0 };

    // 1) Guarded shop & civic fronts (bank, guns, jewelry, security, casino, civic landmarks)
    const GUARDED = { bank: 1, guns: 1, jewelry: 1, security: 1, casino: 1, cityhall: 1, courthouse: 1, federal: 1 };
    const shopLots = arena.shopLots || (arena.lots || []).filter(function (l) { return l.building && l.building.shop; });
    const usedLots = new Set();
    for (let i = 0; i < shopLots.length; i++) {
      const lot = shopLots[i], b = lot && lot.building, shop = b && b.shop;
      const sk = (shop && shop.kind) || lot.kind;
      if (sk && GUARDED[sk]) {
        if (addLotWallCam(sk, lot)) usedLots.add(lot);
      }
    }

    // 2) Executive Mega-Tower — ground floor has a 13m x 5.6m OPEN hangar bay
    //    centered on the front face! Mount cleanly on the solid structural pier
    //    flanking the hangar bay (never floating in midair inside the doorway!).
    try {
      const mt = CBZ.cityMegaTower && CBZ.cityMegaTower();
      const mlot = mt && mt.lot;
      const mb = mlot && mlot.building;
      if (mlot && mb) {
        const hbW = (mb.hangar && mb.hangar.door && mb.hangar.door.w) || 13;
        const pierOff = hbW / 2 + 1.1;
        addLotWallCam("exec", mlot, { tanOff: pierOff, h: 3.6, name: (mb.name || "The Spire") + " Entrance" });
        usedLots.add(mlot);
      }
    } catch (e) {}

    // 3) The JAIL / PRECINCT 13:
    //    Precinct 13's `door` is ALREADY at the outer wall face (o.z + 10.3)
    //    with outward normal +Z, NOT 1.6 m inside! Mount flush on its lintel
    //    face and snap to its wall collider (fixes the 1.9 m floating camera!).
    try {
      const jail = CBZ.games && CBZ.games.api && CBZ.games.api.jail;
      const o = jail && jail.anchor && jail.anchor();
      if (o && o.x != null) {
        addPoleCam("jail", o.x, o.z + 8, 0, "Jail Gate Cam", null);
      } else {
        const st = CBZ.cityPoliceStation && CBZ.cityPoliceStation();
        if (st && st.precinct && st.x != null) {
          const d = st.lot && st.lot.building && st.lot.building.door;
          const ox = d ? -(d.nx || 0) : 0, oz = d ? -(d.nz != null ? d.nz : -1) : 1;
          const L = Math.hypot(ox, oz) || 1;
          const ux = ox / L, uz = oz / L;
          const tx = -uz, tz = ux;
          // Precinct 13's doorway spans ±2.0 m; mount flush on the solid brick
          // pier immediately beside the entrance so the plate sits solidly on the
          // masonry wall (never floating 1.9 m out over the front steps!).
          const px = st.x + tx * 2.55, pz = st.z + tz * 2.55;
          const y0 = groundAt(px, pz);
          const snapped = snapWallCollider(px, y0 + 3.15, pz, ux, uz);
          addWallMount("jail", snapped.x, snapped.y, snapped.z, ux, uz, "Precinct 13 Entrance", st.lot || null);
        } else if (st && st.lot && st.lot.building) {
          addLotWallCam("jail", st.lot, { name: "Police Station Front" });
        }
      }
    } catch (e) {}

    // 4) Military gate — pole cam at the base's east checkpoint, grounded via groundAt
    try {
      const MB = CBZ._militaryBase;
      if (MB && MB.center && MB.maxX != null) addPoleCam("military", MB.maxX + 6, MB.center.z, Math.PI / 2, "Military Gate Cam", null);
    } catch (e) {}

    // 5) Airport terminal — pole cam over arrivals apron, grounded via groundAt
    try {
      const sp = arena.airportSpawn || (city && city.airportSpawn);
      if (sp && sp.x != null) addPoleCam("terminal", sp.x + 3, sp.z - 4, sp.yaw != null ? sp.yaw : Math.PI, "Airport Apron Cam", null);
    } catch (e) {}

    // 6) Tall downtown office towers — deterministic subset so building security
    //    rooms show crisp varied views around major skyscrapers too.
    const tallCands = (arena.lots || []).filter(function (l) {
      return l && !usedLots.has(l) && l.building && l.building.door && (l.building.storeys || 0) >= 6
        && (l.kind === "office" || l.kind === "tower");
    });
    tallCands.sort(function (a, b) {
      return ((b.building.storeys || 0) - (a.building.storeys || 0)) || ((a.cx || 0) - (b.cx || 0));
    });
    for (let i = 0; i < tallCands.length && i < TOWER_CAM_MAX; i++) {
      const lt = tallCands[i];
      if (addLotWallCam("tower", lt, { name: (lt.building.name || "Downtown Tower") + " Plaza" })) usedLots.add(lt);
    }

    // 7) STREET cameras — deterministic hashed subset of EXISTING street-lamp
    //    poles, clamped 360° directly onto the shaft at groundAt + 5.0 m.
    const lamps = (arena.streetProps || []).filter(function (p) { return p && p.type === "lamp"; });
    let lampCams = 0;
    for (let i = 0; i < lamps.length && lampCams < STREET_POLE_MAX; i++) {
      const p = lamps[i];
      const h = CBZ.hash01 ? CBZ.hash01(p.x, p.z, 0x0cca) : ((i * 0.61803398875) % 1);
      if (h > STREET_POLE_THRESH) continue;
      const y0 = groundAt(p.x, p.z);
      addClampMount("street", p.x, y0 + 5.0, p.z, Math.atan2(center.x - p.x, center.z - p.z), "Street Cam #" + (lampCams + 1), null);
      lampCams++;
    }

    buildCamMeshes();
  }

  function buildCamMeshes() {
    if (!camRoot) { camRoot = new THREE.Group(); camRoot.name = "cctv-cams"; CBZ.scene.add(camRoot); }
    for (let i = camRoot.children.length - 1; i >= 0; i--) {
      const m = camRoot.children[i]; camRoot.remove(m); if (m.geometry) m.geometry.dispose();
    }
    headWallMesh = headClampMesh = headPoleMesh = poleMesh = null;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const dummy = new THREE.Object3D();

    // Every pool uses YAW-ONLY rotation so wall plates, lamp clamps, and pole
    // flanges remain 100% plumb/level and flush to their support!
    const pool = function (name, geo, list) {
      if (!list.length) { geo.dispose(); return null; }
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      m.name = name;
      m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        dummy.position.set(c.x, c.y != null ? c.y : (c.y0 || 0), c.z);
        dummy.rotation.set(0, c.yaw || 0, 0);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
      camRoot.add(m);
      return m;
    };

    headWallMesh = pool("cctv-head-wall", headGeoWall(CAM_PITCH), _walls);
    headClampMesh = pool("cctv-head-clamp", headGeoClamp(POLE_PITCH), _clamps);
    headPoleMesh = pool("cctv-head-pole", headGeoPole(POLE_PITCH), _poleHeads);
    poleMesh = pool("cctv-pole", poleGeo(), _poles);
  }

  // ========================================================================
  //  LIFECYCLE — (re)place when a new city arena appears.
  // ========================================================================
  let placedArena = null;
  function ensureInit() {
    const city = CBZ.city, arena = city && city.arena;
    if (!arena || !arena.lots) return false;
    if (placedArena === arena) return true;
    placedArena = arena;
    buildFeedResources();
    placeCameras(arena, city);
    return true;
  }

  // ========================================================================
  //  HEARTBEAT — a real animation frame ran recently.
  // ========================================================================
  let lastRealFrame = -1e9;
  function perfNow() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
  if (typeof requestAnimationFrame === "function") {
    const beat = function () { lastRealFrame = perfNow(); requestAnimationFrame(beat); };
    requestAnimationFrame(beat);
  }

  // ========================================================================
  //  MULTI-CHANNEL FEED PUMP + PHONE LIVE FEED
  // ========================================================================
  let cycleT = 0, camBaseIdx = 0, chCursor = 0, feedT = 0, simT = 0;
  const _near = [];
  function deactivate() {
    if (overlays) for (let i = 0; i < overlays.length; i++) overlays[i].visible = false;
    if (feedRoot) feedRoot.visible = false;
  }

  const _viewF = new THREE.Frustum(), _viewM = new THREE.Matrix4(), _viewS = new THREE.Sphere();
  const _losRay = new THREE.Raycaster(), _losO = new THREE.Vector3(), _losD = new THREE.Vector3(), _camP = new THREE.Vector3();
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

  const _scopeHidden = [];
  const _scopeFrustum = new THREE.Frustum();
  const _scopeM = new THREE.Matrix4();
  const _scopeSph = new THREE.Sphere();
  let auRenders = 0, auHidden = 0, auCandidates = 0, auMeasured = 0, auInView = false, auSeen = null;

  function feedFar() {
    const r = CBZ.cityCullRadius || 0;
    if (!r) return FEED_FAR_FULL;
    return Math.max(FEED_FAR_MIN, Math.min(FEED_FAR_FULL, r));
  }

  function scopeRestore() {
    for (let i = _scopeHidden.length - 1; i >= 0; i--) _scopeHidden[i].visible = true;
    _scopeHidden.length = 0;
  }

  let _scopeBudget = 0, _scopeSeen = 0;
  function scopeOne(o, strict) {
    if (!o || !o.visible) return 1;
    if (!o.isMesh && !o.isGroup) return 1;
    if (o === camRoot || o === feedRoot) return 1;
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
    feedCam.updateMatrixWorld(true);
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

  // Render ONE camera spec into a specific WebGLRenderTarget.
  function renderCamToTarget(cam, target, aspect) {
    if (!cam || !cam.pos || !target || !CBZ.renderer) return false;
    buildFeedResources();
    const p = cam.pos;
    const pitch = cam.aimPitch != null ? cam.aimPitch : CAM_PITCH;
    const yaw = cam.aimYaw != null ? cam.aimYaw : 0;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    feedCam.position.set(p.x, p.y, p.z);
    feedCam.lookAt(p.x + Math.sin(yaw) * cp, p.y + sp, p.z + Math.cos(yaw) * cp);
    const far = feedFar();
    const fov = cam.fov || FEED_FOV;
    const asp = aspect || (RT_W / RT_H);
    if (feedCam.far !== far || feedCam.fov !== fov || Math.abs(feedCam.aspect - asp) > 0.001) {
      feedCam.far = far; feedCam.fov = fov; feedCam.aspect = asp;
      feedCam.updateProjectionMatrix();
    }
    const renderer = CBZ.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAuto = renderer.shadowMap ? renderer.shadowMap.autoUpdate : true;
    // Hide CCTV layer + in-hand 3D phone viewmodel during feed capture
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
      if (CBZ.carInstanceFullDraw) CBZ.carInstanceFullDraw();
      renderer.render(CBZ.scene, feedCam);
      ok = true;
    } catch (e) {
      ok = false;
    } finally {
      scopeRestore();
      renderer.setRenderTarget(prevTarget || null);
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = prevAuto;
      if (camRoot) camRoot.visible = camVis;
      if (feedRoot) feedRoot.visible = feedVis;
      for (let i = 0; i < hiddenCamKids.length; i++) hiddenCamKids[i].visible = true;
    }
    if (ok) auRenders++;
    return ok;
  }

  // Pick a distinct city camera for monitor channel `ch` (0..5) so every screen
  // in a multi-screen security room shows a DIFFERENT live camera feed!
  function camForChannel(ch) {
    const list = CBZ.cctvCameras;
    const N = list.length;
    if (!N) return null;
    // Spread channels evenly across the camera list (coprime-ish stride)
    const stride = N >= FEED_CHANNELS ? Math.max(1, Math.floor(N / FEED_CHANNELS)) : 1;
    const idx = (camBaseIdx + ch * stride) % N;
    return list[idx];
  }

  function renderChannel(ch) {
    if (!rts || !rts[ch]) return false;
    const cam = camForChannel(ch);
    if (!cam) return false;
    const ok = renderCamToTarget(cam, rts[ch], RT_W / RT_H);
    if (ok) rtFreshCh[ch] = true;
    return ok;
  }

  function applyOverlays(n) {
    let anyFresh = false;
    for (let i = 0; i < overlays.length; i++) {
      const o = overlays[i];
      if (i >= n) { o.visible = false; continue; }
      const s = _near[i].s;
      const ch = s.channel % FEED_CHANNELS;
      if (!rtFreshCh[ch]) { o.visible = false; continue; }
      anyFresh = true;
      if (o.material !== feedMats[ch]) o.material = feedMats[ch];
      o.position.set(s.x + s.nx * SCREEN_GAP, s.y, s.z + s.nz * SCREEN_GAP);
      o.rotation.set(0, Math.atan2(s.nx, s.nz), 0);
      o.scale.set(s.w || 0.5, s.h || 0.3, 1);
      o.visible = true;
    }
    feedRoot.visible = anyFresh;
  }

  // Public 3D smartphone live feed API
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
      if (spec) {
        phoneCamSpec = spec;
        ensurePhoneRT();
      }
      if (!phoneCamSpec || !phoneRT) return false;
      const ok = renderCamToTarget(phoneCamSpec, phoneRT, PHONE_RT_W / PHONE_RT_H);
      if (ok) phoneFresh = true;
      return ok;
    },
  };

  // Synchronous render helper for headless `ba` captures & tests: renders ALL
  // visible nearby multi-channel monitor feeds PLUS any active phone feed.
  CBZ.cctvRenderNow = function (opts) {
    if (!CBZ.CONFIG.CCTV_V1 || !ensureInit()) return { channels: 0, phone: false };
    opts = opts || {};
    let renderedCh = 0;
    const camera = CBZ.camera;
    const P = CBZ.player;
    const refPos = opts.pos || (camera ? _camP.setFromMatrixPosition(camera.matrixWorld) : (P && P.pos));
    if (refPos && screens.length && CBZ.cctvCameras.length) {
      _near.length = 0;
      const rx = refPos.x, ry = refPos.y, rz = refPos.z;
      for (let i = 0; i < screens.length; i++) {
        const s = screens[i];
        const dx = s.x - rx, dy = s.y - ry, dz = s.z - rz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < SCREEN_RANGE2) _near.push({ s: s, d2: d2 });
      }
      _near.sort(function (a, b) { return a.d2 - b.d2; });
      const n = Math.min(_near.length, OVERLAY_POOL);
      const chSet = [];
      for (let i = 0; i < n; i++) {
        const ch = _near[i].s.channel % FEED_CHANNELS;
        if (chSet.indexOf(ch) < 0) chSet.push(ch);
      }
      for (let i = 0; i < chSet.length; i++) {
        if (renderChannel(chSet[i])) renderedCh++;
      }
      applyOverlays(n);
    }
    let phoneOk = false;
    if (phoneCamSpec && phoneRT) {
      phoneOk = renderCamToTarget(phoneCamSpec, phoneRT, PHONE_RT_W / PHONE_RT_H);
      if (phoneOk) phoneFresh = true;
    }
    return { channels: renderedCh, near: _near.length, phone: phoneOk };
  };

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

    // 1) Dedicated 3D Phone Cams live feed (independent of nearby wall monitors!)
    if (phoneCamSpec && phoneRT) {
      phoneFeedT -= dt;
      if (phoneFeedT <= 0 || !phoneFresh) {
        phoneFeedT = 1 / PHONE_FEED_HZ;
        if (renderCamToTarget(phoneCamSpec, phoneRT, PHONE_RT_W / PHONE_RT_H)) phoneFresh = true;
      }
    }

    // 2) World monitor bank (multi-screen security rooms & desk terminals)
    if (!CBZ.cctvCameras.length || !screens.length) { deactivate(); return; }
    const P = CBZ.player; if (!P || !P.pos) { deactivate(); return; }

    _near.length = 0;
    const px = P.pos.x, py = P.pos.y, pz = P.pos.z;
    for (let i = 0; i < screens.length; i++) {
      const s = screens[i];
      const dx = s.x - px, dy = s.y - py, dz = s.z - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < SCREEN_RANGE2) _near.push({ s: s, d2: d2 });
    }
    if (!_near.length) { deactivate(); for (let c = 0; c < FEED_CHANNELS; c++) rtFreshCh[c] = false; return; }
    _near.sort(function (a, b) { return a.d2 - b.d2; });
    const n = Math.min(_near.length, OVERLAY_POOL);

    let inView = false;
    const camera = CBZ.camera;
    const usedCh = [];
    if (camera) {
      camera.updateMatrixWorld();
      _viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _viewF.setFromProjectionMatrix(_viewM);
      _camP.setFromMatrixPosition(camera.matrixWorld);
      for (let i = 0; i < n; i++) {
        const s = _near[i].s;
        if (screenInView(s, _camP)) {
          inView = true;
          auSeen = s;
          const ch = s.channel % FEED_CHANNELS;
          if (usedCh.indexOf(ch) < 0) usedCh.push(ch);
        }
      }
    }
    auInView = inView;

    cycleT += dt;
    if (cycleT >= CYCLE_SEC) { cycleT = 0; camBaseIdx = (camBaseIdx + 1) % CBZ.cctvCameras.length; }

    if (inView && usedCh.length) {
      feedT -= dt;
      // Prioritize any channel that has never drawn yet so a 6-screen wall fills
      // completely in ~0.6 s on first entry, then refreshes smoothly round-robin.
      let pickCh = -1;
      for (let i = 0; i < usedCh.length; i++) {
        if (!rtFreshCh[usedCh[i]]) { pickCh = usedCh[i]; break; }
      }
      if (pickCh >= 0 || feedT <= 0) {
        if (pickCh < 0) {
          pickCh = usedCh[chCursor % usedCh.length];
          chCursor = (chCursor + 1) % usedCh.length;
        }
        feedT = 1 / FEED_HZ;
        renderChannel(pickCh);
      }
    }

    applyOverlays(n);
  }

  if (CBZ.onUpdate) CBZ.onUpdate(92, tick);
  else CBZ.updaters.push({ order: 92, fn: tick });

  CBZ.cctvInfo = function () {
    return {
      cameras: CBZ.cctvCameras.length,
      screens: screens.length,
      walls: _walls.length,
      clamps: _clamps.length,
      poles: _poles.length,
      channels: FEED_CHANNELS,
      active: !!(feedRoot && feedRoot.visible),
      inView: auInView,
      phoneActive: !!(phoneCamSpec && phoneFresh),
    };
  };

  CBZ.cctvFeedBench = function (i) {
    if (!ensureInit() || !CBZ.cctvCameras.length) return null;
    if (i != null) camBaseIdx = i;
    const t0 = perfNow();
    renderChannel(0);
    return { ms: perfNow() - t0, hidden: auHidden, candidates: auCandidates };
  };
  CBZ.cctvFeedAudit = function () {
    return {
      renders: auRenders,
      inView: auInView,
      channels: FEED_CHANNELS,
      seen: auInView && auSeen ? { x: auSeen.x, y: auSeen.y, z: auSeen.z, nx: auSeen.nx, nz: auSeen.nz, channel: auSeen.channel } : null,
      lastHiddenCount: auHidden,
      far: feedCam ? feedCam.far : 0,
      candidates: auCandidates,
      measured: auMeasured,
    };
  };
})();
