/* ============================================================
   city/aircraft.js — police AIR support.

   The police searchlight chopper (3+ stars) lives in police.js. THIS module is
   the heavy military escalation that GTA reserves for the top of the wanted
   meter:

     • 5 STARS — named soldiers leave their existing posts, board the helicopters
       and fighters already parked at Fort Brandt, spool, roll/lift from the real
       base, and only then join the hunt.  No anonymous aircraft is spawned near
       the player.  Surviving crews fly the same airframes back to their pads.

   Everything is hard-gated to high wanted, pooled, distance/time-sliced, and
   torn down the instant the heat drops. Every cross-module hook is feature-
   detected so a missing sibling module just degrades gracefully.
   ============================================================ */
(function () {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  // seeded LCG (project convention — NEVER Math.random, so a city run replays
  // deterministically). This module previously aliased rng straight to
  // Math.random; fixed here while the file is already open for the flight
  // model work.
  let _s = 90217;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  // ============================================================
  //  WHAT A HELICOPTER IS — the ONE flight envelope every rotorcraft AI in
  //  this game reads (CBZ.heliSpec). OWNER: "they should move around at
  //  correct speed and height."
  //
  //  MEASURED BEFORE (three unrelated models, none of them a helicopter):
  //    • this file's gunship  — 26 m absolute / 24 m AGL, orbit radius 22 m,
  //      14 m/s. 26 m is 85 ft: that is a camera drone hovering over the
  //      street, and a 22 m orbit is not an orbit, it is a hover directly
  //      over your head.
  //    • police.js Air-1      — 38 m AGL, orbit radius 18 - 1.5*stars, i.e.
  //      13.5 m at 3 stars and 10.5 m at 5. Tangential speed ~9 m/s.
  //    • airtraffic.js fleet  — 72-148 m, 70-140 m radius, 18-26 m/s. The one
  //      set of numbers that was already honest.
  //
  //  REAL: US law-enforcement air support patrols 500-1000 ft AGL (150-300 m)
  //  — above the rooftops, above small-arms range, and audible long before it
  //  is legible. Light-single cruise (Bell 206/407, MD 500 class) is 100-135 kt
  //  = 52-70 m/s; an ORBIT is flown far slower, 40-90 km/h = 11-25 m/s, banked
  //  into the turn. A police orbit is one lap in roughly 30-60 s.
  //
  //  THE ORBIT RADIUS IS NOT A CONSTANT. It falls out of the speed and the
  //  bank angle: a coordinated turn holds tan(bank) = v^2 / (g*R). Authoring a
  //  radius AND a speed AND a bank separately is what let all three sites
  //  drift into geometry no aircraft could fly. heliOrbitRadius() is that one
  //  equation, and airtraffic.js had already typed its inverse for its own
  //  bank — so this is the shared form of a formula the repo already trusted.
  //
  //  WHERE REALISM IS TRADED FOR PLAYABILITY, EXPLICITLY: the longest-ranged
  //  weapon in this game is the sniper at 240 m and the RPG — the sanctioned
  //  anti-air answer, and the weapon the two-blast rotorcraft rule is written
  //  for — reaches 200 m. A textbook 1000 ft / 400 m orbit puts the slant
  //  range past 430 m: unshootable by every gun in the game, which fails the
  //  owner's "must still be able to SEE and SHOOT it". So air support has TWO
  //  postures, which is also what a real ship does:
  //    SEARCH  (no eyes on you)  — 150 m AGL, 190 m orbit, 26 m/s. Slant from
  //            the orbit centre 242 m: realistically out of reach. You hear it
  //            and watch it circle.
  //    ENGAGED (painted / the gunner is working) — it comes DOWN and TIGHTENS
  //            to put the observer's optics and the gun's arc on you: 85 m AGL
  //            (279 ft), 112 m orbit, 20 m/s. Slant 141 m — sniper and RPG
  //            reach comfortably, a rifle (118 m) only when you close. That
  //            descent is the shootable window, and the helicopter EARNS it by
  //            committing. The gunship sits one step higher and faster.
  //  Every orbit here is flown at a 20 deg bank, which is what makes the three
  //  numbers in each row mutually consistent instead of three opinions.
  // ============================================================
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.AIR_HELI_REALISM == null) CBZ.CONFIG.AIR_HELI_REALISM = true;
  function heliRealism() { return CBZ.CONFIG.AIR_HELI_REALISM !== false; }
  const HELI_BANK_DEG = 20;                  // the coordinated-turn bank every orbit below is flown at
  function heliOrbitRadius(v, bankDeg) {
    const b = (bankDeg == null ? HELI_BANK_DEG : bankDeg) * Math.PI / 180;
    return (v * v) / (9.81 * Math.max(0.02, Math.tan(b)));
  }
  function heliOrbitBank(v, R) { return Math.atan((v * v) / (Math.max(1, R) * 9.81)); }
  // A searchlight is a focused xenon CONE (Nightsun SX-16 / TrakkaBeam class),
  // ~3.6 deg half-angle: ~8.5 m across at a 66 m engaged slant, ~13 m across
  // from search orbit — tight, legible, and physically matched to the real
  // raycasted slant distance from the belly gimbal to the lit surface.
  //
  // THIS NUMBER IS ALSO THE PAINT RADIUS (cityChopperPaints reads spotR), and
  // that is deliberate — one number, no parallel bookkeeping.
  const BEAM_HALF = 3.6 * Math.PI / 180;
  function heliBeamRadius(slantDist) {
    return Math.max(3.6, Math.min(11.5, Math.max(0, slantDist) * Math.tan(BEAM_HALF)));
  }
  // role → envelope. LEGACY is what each site used to hard-code, so
  // AIR_HELI_REALISM=false is a true one-line revert for all three.
  //
  // TUNED FOR URBAN CLOSE SUPPORT (not stratospheric sniping):
  //   The previous 150-165 m search / 85-95 m engaged rows left helicopters
  //   as specks 180-300 m away while shooting ground targets from 25-50 storeys
  //   up. Gang City's downtown p85 roofline is ~32 m (10 storeys); patrolling
  //   at 68-78 m AGL cleanly clears city blocks while staying legible, and
  //   descending to 42-48 m AGL (51-67 m coordinated 20° bank orbit, 66-83 m
  //   slant) puts gunners into realistic close-support firing range where
  //   players can see the airframe, crew, and tracers and shoot back cleanly.
  //   Strict firing-envelope gates (`maxFireDy`, `gunRange`, `maxFireDepDeg`)
  //   ensure no helicopter fires from high search or skyscraper-climb altitudes.
  const HELI_SPECS = {
    // police Air-1 — urban tactical light twin (Bell 407 / AS350 class)
    police:  {
      aglSearch: 68, agl: 42, vSearch: 16.5, v: 13.5, cruise: 46, climb: 11,
      roofClear: 10, gunRange: 95, maxFireDy: 56, maxFireDepDeg: 62, hp: 85,
    },
    // the 5-star military gunship (AH-64 Apache / UH-60) — urban CAS attack orbit
    gunship: {
      aglSearch: 78, agl: 48, vSearch: 19.5, v: 15.5, cruise: 54, climb: 12,
      roofClear: 11, gunRange: 125, maxFireDy: 66, maxFireDepDeg: 60,
      missileRange: 160, maxMissileDy: 85, maxMissileDepDeg: 58, hp: 140,
    },
    // ambient civil traffic is NOT air support: it transits, it does not orbit
    // a point, so it keeps its own stacked VFR bands and only shares the bank
    // equation and the audit.
    traffic: { aglSearch: 122, agl: 122, vSearch: 22, v: 22, cruise: 22, climb: 6, roofClear: 10, gunRange: 0, hp: 50 },
  };
  // The revert must be FAITHFUL, so the legacy rows pin their old radii
  // explicitly instead of letting heliOrbitRadius re-derive them — those orbits
  // were not flyable geometry and would not come back out of the equation.
  const HELI_LEGACY = {
    police:  { aglSearch: 38,  agl: 38,  vSearch: 9,  v: 9,  cruise: 36, climb: 12, roofClear: 9,  gunRange: 60,  maxFireDy: 52, maxFireDepDeg: 65, hp: 85,  R: 13.5, RS: 13.5 },
    gunship: { aglSearch: 26,  agl: 24,  vSearch: 11, v: 11, cruise: 24, climb: 9,  roofClear: 4,  gunRange: 45,  maxFireDy: 42, maxFireDepDeg: 65, missileRange: 90, maxMissileDy: 60, maxMissileDepDeg: 60, hp: 140, R: 22,   RS: 22 },
    traffic: { aglSearch: 122, agl: 122, vSearch: 22, v: 22, cruise: 22, climb: 6,  roofClear: 10, gunRange: 0,   hp: 50,  R: 105,  RS: 105 },
  };
  const specCache = Object.create(null);
  function heliSpec(role) {
    const on = heliRealism();
    const key = (HELI_SPECS[role] ? role : "police") + (on ? "|r" : "|l");
    if (specCache[key]) return specCache[key];
    const base = (on ? HELI_SPECS : HELI_LEGACY)[HELI_SPECS[role] ? role : "police"];
    const out = Object.assign({}, base);
    out.role = role;
    out.orbitR = out.R > 0 ? out.R : heliOrbitRadius(out.v);              // engaged orbit — derived, never authored
    out.orbitRSearch = out.RS > 0 ? out.RS : heliOrbitRadius(out.vSearch); // search orbit — same equation
    out.bank = HELI_BANK_DEG * Math.PI / 180;
    Object.freeze(out);
    specCache[key] = out;
    return out;
  }
  CBZ.heliSpec = heliSpec;
  CBZ.heliOrbitRadius = heliOrbitRadius;
  CBZ.heliOrbitBank = heliOrbitBank;
  CBZ.heliBeamRadius = heliBeamRadius;
  // Every rotorcraft owner pushes ONE census function here; heliAudit walks
  // them. Declared with `||` so load order between police.js (parses first),
  // this file and airtraffic.js cannot matter.
  CBZ.heliFleet = CBZ.heliFleet || [];

  // ============================================================
  //  VOLUMETRIC HELICOPTER SEARCHLIGHT (shared by Air-1 + Military Gunship)
  //  Replaces the old flat unshaded vertical yellow CylinderGeometry + hard
  //  CircleGeometry disc that hung straight under the aircraft (100+ m away
  //  from the ground pool!), stabbed through skyscrapers, and ran at full
  //  opacity in broad noon sunlight.
  //
  //  What every searchlight rig gets:
  //    · World-space volumetric ShaderMaterial cone anchored on the aircraft's
  //      actual belly/nose gimbal and aimed directly down the ray to the hit
  //      point — Fresnel silhouette fade + collimated xenon core + inverse-
  //      spread axial attenuation + drifting atmospheric dust + camera fade.
  //    · Real CBZ.losRaycast occlusion along the slanted beam so buildings,
  //      facades, and rooftops clip the shaft cleanly instead of being pierced.
  //    · Soft Gaussian xenon light-cookie pool aligned to the struck surface's
  //      normal (street, sidewalk, roof, OR vertical facade!) and elliptically
  //      stretched along the beam's slant incidence angle.
  //    · Directional belly-gimbal lens glare sprite that flares when looking
  //      up into the lamp.
  //    · Pooled dusk/night PointLight so cars, walls, and peds inside the pool
  //      actually receive 3D xenon illumination after dark.
  //    · Physically plausible day/dusk/night + rain/overcast scatter scaling.
  // ============================================================
  const _slNoop = function () {};
  const _slUp = new THREE.Vector3(0, 1, 0);
  const _slOrigin = new THREE.Vector3();
  const _slTarget = new THREE.Vector3();
  const _slDir = new THREE.Vector3();
  const _slRayStart = new THREE.Vector3();
  const _slHitPos = new THREE.Vector3();
  const _slHitNorm = new THREE.Vector3(0, 1, 0);
  const _slTan = new THREE.Vector3();
  const _slBi = new THREE.Vector3();
  const _slCam = new THREE.Vector3();
  const _slToCam = new THREE.Vector3();
  const _slM4 = new THREE.Matrix4();
  const _slInstM4 = new THREE.Matrix4();
  const _slNM3 = new THREE.Matrix3();
  const _slRay = new THREE.Raycaster();
  let _slConeGeo = null, _slPoolGeo = null, _slPoolTex = null, _slGlareTex = null;

  const SL_VERT = [
    "varying float vT;",
    "varying vec3 vViewNormal;",
    "varying vec3 vViewPos;",
    "varying vec3 vWorldPos;",
    "void main() {",
    "  vT = position.y;",
    "  vec4 worldPosition = modelMatrix * vec4(position, 1.0);",
    "  vWorldPos = worldPosition.xyz;",
    "  vec4 mvPosition = viewMatrix * worldPosition;",
    "  vViewPos = -mvPosition.xyz;",
    "  vViewNormal = normalize(normalMatrix * normal);",
    "  gl_Position = projectionMatrix * mvPosition;",
    "}",
  ].join("\n");

  const SL_FRAG = [
    "uniform float uTime;",
    "uniform float uOpacity;",
    "uniform float uAtmos;",
    "uniform float uFogFar;",
    "uniform vec3 uCoreColor;",
    "uniform vec3 uHaloColor;",
    "varying float vT;",
    "varying vec3 vViewNormal;",
    "varying vec3 vViewPos;",
    "varying vec3 vWorldPos;",
    "void main() {",
    "  float t = clamp(vT, 0.0, 1.0);",
    "  float camD = length(vViewPos);",
    "  vec3 V = vViewPos / max(camD, 1e-4);",
    "  float facing = abs(dot(normalize(vViewNormal), V));",
    "  float halo = pow(facing, 2.25);",
    "  float core = pow(facing, 6.0);",
    "  float neck = smoothstep(0.0, 0.028, t);",
    "  float spreadFade = 1.0 / (1.0 + 2.1 * t + 2.6 * t * t);",
    "  float endFade = 1.0 - smoothstep(0.84, 1.0, t);",
    "  vec3 p = vWorldPos * 0.24;",
    "  float n1 = sin(p.x * 1.3 + uTime * 0.42) * sin(p.y * 0.9 - uTime * 0.28) * sin(p.z * 1.5 + uTime * 0.31);",
    "  float n2 = sin(p.x * 3.7 - p.z * 3.1 + uTime * 0.75) * cos(p.y * 2.4 - uTime * 0.55);",
    "  float dust = 0.84 + (0.14 + 0.10 * uAtmos) * n1 + (0.06 + 0.05 * uAtmos) * n2;",
    "  float nearCam = smoothstep(1.5, 8.5, camD);",
    "  float fogAtten = 1.0 - smoothstep(uFogFar * 0.48, uFogFar * 0.98, camD);",
    "  float profile = (halo * 0.62 + core * 0.58) * (0.30 + 0.70 * spreadFade);",
    "  float alpha = clamp(uOpacity * profile * neck * endFade * dust * nearCam * fogAtten, 0.0, 0.92);",
    "  if (alpha < 0.002) discard;",
    "  vec3 col = mix(uHaloColor, uCoreColor, clamp(core * 1.2 + (1.0 - t) * 0.35, 0.0, 1.0));",
    "  gl_FragColor = vec4(col, alpha);",
    "  #include <tonemapping_fragment>",
    "  #include <colorspace_fragment>",
    "}",
  ].join("\n");

  function slConeGeo() {
    if (_slConeGeo) return _slConeGeo;
    const g = new THREE.CylinderGeometry(1.0, 0.032, 1.0, 32, 12, true);
    g.translate(0, 0.5, 0);
    g._shared = true;
    _slConeGeo = g;
    return g;
  }
  function slPoolGeo() {
    if (_slPoolGeo) return _slPoolGeo;
    const g = new THREE.PlaneGeometry(2, 2);
    g._shared = true;
    _slPoolGeo = g;
    return g;
  }
  function slPoolTex() {
    if (_slPoolTex) return _slPoolTex;
    const S = 256, c = document.createElement("canvas");
    c.width = c.height = S;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      let a = 0;
      if (r < 0.98) {
        const body = Math.exp(-r * r * 3.0) * 0.72;
        const hot = Math.exp(-r * r * 11.0) * 0.24;
        const spill = Math.exp(-r * r * 1.45) * 0.16;
        const edge = 1 - Math.pow(Math.max(0, (r - 0.52) / 0.46), 1.8);
        a = Math.max(0, (body + hot + spill) * edge);
      }
      const i = (y * S + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.min(255, Math.round(Math.min(1, a) * 255));
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex._shared = true;
    _slPoolTex = tex;
    return tex;
  }
  function slGlareTex() {
    if (_slGlareTex) return _slGlareTex;
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      let a = 0;
      if (r < 0.99) {
        const core = Math.exp(-r * r * 28.0);
        const glow = Math.exp(-r * r * 5.2) * 0.45;
        // subtle 4-ray optical aperture diffraction spikes
        const spH = Math.exp(-Math.abs(v) * 24.0) * Math.exp(-r * 3.2) * 0.24;
        const spV = Math.exp(-Math.abs(u) * 24.0) * Math.exp(-r * 3.2) * 0.24;
        const fade = 1 - Math.pow(Math.max(0, (r - 0.55) / 0.44), 1.6);
        a = Math.max(0, (core + glow + spH + spV) * fade);
      }
      const i = (y * S + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.min(255, Math.round(Math.min(1, a) * 255));
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex._shared = true;
    _slGlareTex = tex;
    return tex;
  }
  function slSurfaceY(x, z, fromY) {
    let gnd = 0;
    try {
      const A = CBZ.city && CBZ.city.arena;
      if (A && typeof A.groundDecalY === "function") {
        const v = +A.groundDecalY(x, z);
        if (isFinite(v)) gnd = v;
      } else if (CBZ.floorAt) {
        const v = +CBZ.floorAt(x, z);
        if (isFinite(v)) gnd = v;
      }
    } catch (e) {}
    let top = gnd;
    if (CBZ.surfaceTopAt) {
      try {
        const s = +CBZ.surfaceTopAt(x, z, fromY != null ? fromY : 1e6, 0.35);
        if (isFinite(s) && s > top && (fromY == null || s < fromY - 0.6)) top = s;
      } catch (e) {}
    }
    return top;
  }
  function slIsIgnoredHit(obj, craftGroup) {
    if (!obj) return true;
    for (let o = obj; o; o = o.parent) {
      if (craftGroup && o === craftGroup) return true;
      const ud = o.userData;
      if (ud && (ud.fx || ud.noHit || ud.transient || ud.aircraftDims || ud.hijackable)) return true;
    }
    return false;
  }
  function createHeliSearchlight(parentRoot, opts) {
    opts = opts || {};
    const coneMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uAtmos: { value: 0 },
        uFogFar: { value: 650 },
        uCoreColor: { value: new THREE.Color(opts.coreColor || 0xf8fbff) },
        uHaloColor: { value: new THREE.Color(opts.haloColor || 0xc6ddff) },
      },
      vertexShader: SL_VERT,
      fragmentShader: SL_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const cone = new THREE.Mesh(slConeGeo(), coneMat);
    cone.name = "heli-searchlight-cone";
    cone.frustumCulled = false;
    cone.renderOrder = 3;
    cone.castShadow = false;
    cone.receiveShadow = false;
    cone.raycast = _slNoop;
    cone.userData.fx = true; cone.userData.noHit = true; cone.userData.mover = true;
    cone.visible = false;

    const poolMat = new THREE.MeshBasicMaterial({
      color: opts.poolColor || 0xeaf3ff,
      map: slPoolTex(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    });
    const pool = new THREE.Mesh(slPoolGeo(), poolMat);
    pool.name = "heli-searchlight-pool";
    pool.renderOrder = 2;
    pool.castShadow = false;
    pool.receiveShadow = false;
    pool.raycast = _slNoop;
    pool.userData.fx = true; pool.userData.noHit = true; pool.userData.mover = true;
    pool.visible = false;

    const glareMat = new THREE.SpriteMaterial({
      map: slGlareTex(),
      color: opts.glareColor || 0xf4f9ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    const glare = new THREE.Sprite(glareMat);
    glare.name = "heli-searchlight-glare";
    glare.renderOrder = 4;
    glare.raycast = _slNoop;
    glare.userData.fx = true; glare.userData.noHit = true; glare.userData.mover = true;
    glare.visible = false;

    const light = new THREE.PointLight(opts.lightColor || 0xe6f0ff, 0, 26, 1.6);
    light.name = "heli-searchlight-pt";
    light.castShadow = false;
    light.visible = false;

    if (parentRoot) {
      parentRoot.add(cone);
      parentRoot.add(pool);
      parentRoot.add(glare);
      parentRoot.add(light);
    }

    const rig = {
      cone, pool, glare, light,
      aimX: 0, aimZ: 0, initialized: false,
      occluded: false, hitY: 0, spotR: 5, slantLen: 50,
      setAim(x, z) {
        rig.aimX = x; rig.aimZ = z; rig.initialized = true;
        const y = slSurfaceY(x, z, 1e6);
        rig.hitY = y;
        pool.position.set(x, y + 0.055, z);
      },
      setVisible(on) {
        const v = !!on;
        cone.visible = v;
        pool.visible = v;
        glare.visible = v;
        if (!v) { light.visible = false; light.intensity = 0; }
      },
      reparent(newRoot) {
        if (!newRoot) return;
        newRoot.add(cone);
        newRoot.add(pool);
        newRoot.add(glare);
        newRoot.add(light);
      },
      update(originW, targetX, targetZ, trackRate, dt, craftGroup, starBonus) {
        if (!rig.initialized) { rig.aimX = targetX; rig.aimZ = targetZ; rig.initialized = true; }
        if (trackRate > 0) {
          const k = Math.min(1, dt * trackRate);
          rig.aimX += (targetX - rig.aimX) * k;
          rig.aimZ += (targetZ - rig.aimZ) * k;
        }
        _slOrigin.copy(originW);
        const baseY = slSurfaceY(rig.aimX, rig.aimZ, _slOrigin.y - 1.2);
        _slTarget.set(rig.aimX, baseY, rig.aimZ);
        _slDir.copy(_slTarget).sub(_slOrigin);
        const fullLen = _slDir.length();
        if (!(fullLen > 1.0)) { rig.setVisible(false); return rig; }
        _slDir.multiplyScalar(1 / fullLen);

        // Real slanted-beam occlusion against CBZ.losBlockers so buildings
        // block the cone and catch the light cookie on their walls/roofs.
        let hitDist = fullLen;
        let occluded = false;
        _slHitPos.copy(_slTarget);
        _slHitNorm.set(0, 1, 0);
        const blk = CBZ.losBlockers;
        if (blk && blk.length && fullLen > 3.2) {
          const startOff = 2.4;
          _slRayStart.copy(_slOrigin).addScaledVector(_slDir, startOff);
          _slRay.set(_slRayStart, _slDir);
          _slRay.near = 0;
          _slRay.far = Math.max(0.2, fullLen - startOff - 0.35);
          let hits = null;
          try {
            hits = CBZ.losRaycast ? CBZ.losRaycast(_slRay, blk) : _slRay.intersectObjects(blk, false);
          } catch (e) { hits = null; }
          if (hits && hits.length) {
            for (let i = 0; i < hits.length; i++) {
              const h = hits[i];
              if (!h || slIsIgnoredHit(h.object, craftGroup)) continue;
              const d = startOff + h.distance;
              if (d < hitDist - 0.25) {
                hitDist = d;
                occluded = true;
                _slHitPos.copy(h.point);
                if (h.face && h.face.normal && h.object) {
                  if (h.instanceId != null && h.object.isInstancedMesh && h.object.getMatrixAt) {
                    h.object.getMatrixAt(h.instanceId, _slInstM4);
                    _slInstM4.premultiply(h.object.matrixWorld);
                    _slNM3.getNormalMatrix(_slInstM4);
                  } else {
                    _slNM3.getNormalMatrix(h.object.matrixWorld);
                  }
                  _slHitNorm.copy(h.face.normal).applyMatrix3(_slNM3).normalize();
                  if (_slHitNorm.dot(_slDir) > 0) _slHitNorm.negate();
                } else {
                  _slHitNorm.set(0, 1, 0);
                }
              }
              break;
            }
          }
        }
        rig.occluded = occluded;
        rig.hitY = _slHitPos.y;
        rig.slantLen = Math.max(2, hitDist);
        const spotR = heliBeamRadius(rig.slantLen) + (starBonus || 0);
        rig.spotR = spotR;

        // Environment scaling: barely-there sunlit dust by day, dramatic
        // volumetric xenon cone + bright elliptical pool + 3D illumination at night.
        const night = CBZ.nightAmount != null ? Math.max(0, Math.min(1, +CBZ.nightAmount)) : 0;
        const w = CBZ.weather;
        const rain = (w && isFinite(w.intensity)) ? Math.max(0, Math.min(1, +w.intensity)) : 0;
        const overcast = (w && isFinite(w.overcast)) ? Math.max(0, Math.min(1, +w.overcast)) : 0;
        const atmos = Math.min(1, rain * 0.85 + overcast * 0.35);
        const nightCurve = Math.pow(night, 0.85);
        const fogFar = (CBZ.scene && CBZ.scene.fog && CBZ.scene.fog.far) ? CBZ.scene.fog.far : 650;

        // 1) Volumetric cone spanning exact belly gimbal -> exact hit point
        const u = coneMat.uniforms;
        u.uTime.value = (CBZ.now || 0) * 0.001;
        u.uAtmos.value = atmos;
        u.uFogFar.value = Math.max(120, fogFar);
        // Daylight: subtle whisper (0.045 clear, up to 0.13 in storm/overcast).
        // Night: crisp volumetric shaft (0.44 clear, up to 0.58 in rain/fog).
        u.uOpacity.value = 0.045 + 0.085 * atmos + nightCurve * (0.39 + 0.14 * atmos);
        cone.position.copy(_slOrigin);
        cone.quaternion.setFromUnitVectors(_slUp, _slDir);
        // Cone flares to meet the soft ground pool smoothly
        const coneEndR = spotR * 1.08;
        cone.scale.set(coneEndR, rig.slantLen, coneEndR);
        cone.visible = true;

        // 2) Soft elliptical xenon pool cookie flush on the struck surface
        const cosInc = Math.max(0.30, -_slDir.dot(_slHitNorm));
        const isWall = Math.abs(_slHitNorm.y) < 0.55;
        _slTan.copy(_slDir).addScaledVector(_slHitNorm, -_slDir.dot(_slHitNorm));
        if (_slTan.lengthSq() < 1e-6) {
          if (Math.abs(_slHitNorm.y) < 0.9) _slTan.set(0, 1, 0); else _slTan.set(0, 0, 1);
          _slTan.addScaledVector(_slHitNorm, -_slTan.dot(_slHitNorm));
        }
        _slTan.normalize();
        // Right-handed surface basis: X = _slBi, Y = _slTan (beam slant), Z = _slHitNorm
        _slBi.crossVectors(_slTan, _slHitNorm).normalize();
        _slM4.makeBasis(_slBi, _slTan, _slHitNorm);
        pool.quaternion.setFromRotationMatrix(_slM4);
        pool.position.copy(_slHitPos).addScaledVector(_slHitNorm, isWall ? 0.065 : 0.055);
        const radScale = isWall ? 0.92 : 1.32;
        const maxStretch = isWall ? 1.65 : 2.35;
        const poolW = spotR * radScale;
        const poolL = poolW * Math.min(maxStretch, 1 / cosInc);
        pool.scale.set(poolW, poolL, 1);
        const onWater = !occluded && _slHitPos.y <= -0.2;
        const waterMul = onWater ? 0.52 : 1.0;
        const incMul = 0.55 + 0.45 * cosInc;
        poolMat.color.setHex(onWater ? 0xd2e7ff : (opts.poolColor || 0xeaf3ff));
        poolMat.opacity = (0.075 + 0.035 * overcast + nightCurve * 0.24) * waterMul * incMul;
        pool.visible = poolMat.opacity > 0.015;

        // 3) Directional belly-gimbal lens glare sprite
        const cam = CBZ.camera;
        let gOp = 0.22 + night * 0.48;
        let gSz = 1.6 + night * 1.1;
        if (cam) {
          cam.getWorldPosition(_slCam);
          _slToCam.copy(_slCam).sub(_slOrigin);
          const camD = _slToCam.length();
          if (camD > 0.5) {
            const align = Math.max(0, _slToCam.dot(_slDir) / camD);
            const flare = Math.pow(align, 4.5);
            const nearFade = Math.min(1, Math.max(0, (camD - 2.5) / 6.0));
            gOp = (0.24 + night * 0.42 + flare * (0.48 + night * 0.52)) * nearFade;
            gSz = (1.6 + night * 0.9 + flare * (3.6 + night * 3.2)) * Math.min(1.25, Math.max(0.55, camD / 55));
          }
        }
        glare.position.copy(_slOrigin).addScaledVector(_slDir, 0.14);
        glare.scale.set(gSz, gSz, 1);
        glareMat.opacity = Math.min(1, gOp);
        glare.visible = glareMat.opacity > 0.02;

        // 4) Real 3D xenon illumination on street/cars/buildings at dusk & night
        if (night > 0.15) {
          // (5.5 m back up the beam: at 2.5 m it hung over the head of whoever stood in
          // it, and wall, ground and he himself were one white patch: page, midnight.
          // At the spot it is a little over half as bright now, and even across it.)
          light.position.copy(_slHitPos).addScaledVector(_slDir, -5.5);
          light.distance = Math.max(22, Math.min(38, spotR * 3.4));
          light.intensity = Math.pow(night, 1.3) * 4.0 * (onWater ? 0.55 : 1.0);
          light.visible = light.intensity > 0.04;
        } else {
          light.intensity = 0;
          light.visible = false;
        }
        return rig;
      },
      dispose() {
        if (cone.parent) cone.parent.remove(cone);
        if (pool.parent) pool.parent.remove(pool);
        if (glare.parent) glare.parent.remove(glare);
        if (light.parent) light.parent.remove(light);
        try { coneMat.dispose(); } catch (e) {}
        try { poolMat.dispose(); } catch (e) {}
        try { glareMat.dispose(); } catch (e) {}
        if (light.dispose) { try { light.dispose(); } catch (e) {} }
      },
    };
    return rig;
  }
  CBZ.heliSearchlight = { create: createHeliSearchlight };

  // ---- tunables (kept conservative so phones survive a 5-star firefight) ----
  const HELI_STAR   = 5;      // military owns only the rare top wanted tier
  const JET_STAR    = 5;      // jets + missiles at 5 stars
  // Derived from the spec above — HELI_Y / HELI_AGL / HELI_R / HELI_SPEED /
  // HELI_CLEAR are gone. What remains is a hard floor for an inbound leg over
  // water or bare terrain, where there is no roof to clear and no ground AGL
  // reference worth trusting.
  function GS() { return heliSpec("gunship"); }
  const HELI_Y_FLOOR = 34;    // absolute floor while transiting (never skim the sea)
  const MISSILE_SPD = 46;     // m/s missile travel (legacy — see missileSpd())
  // MISSILE PACE V2 (owner: "really figure out on all guns but especially
  // missiles what the slowing factor is when player fires... and fix it").
  // The slowing factor HERE was this hard 46 m/s — slower than the F-22 that
  // fires it (JET_MAX 120: a player at cruise flew through his own ordnance)
  // and ~30x slower than the tank shell that ALSO rides this pool. 46 was
  // defended only by the point-test collision below (a faster tip stepped
  // clean through thin walls between frames); updateMissiles now sweeps the
  // step at ≤0.8m samples (ground + blockers + prox fuse all along the
  // segment, not just at the endpoint), so the speed is free to be honest:
  // 150 m/s — 30m in 0.2s, still readable in flight, still far under a real
  // AGM's 425. Homing turn authority scales ×1.8 with it so turn RADIUS
  // stays close to the old geometry (a maneuvering player can still shake
  // one). Flip false → 46 m/s point-test behaviour, byte-identical.
  if (CBZ.CONFIG && CBZ.CONFIG.AIR_MISSILE_PACE_V2 == null) CBZ.CONFIG.AIR_MISSILE_PACE_V2 = true;
  function missilePaceOn() { return !CBZ.CONFIG || CBZ.CONFIG.AIR_MISSILE_PACE_V2 !== false; }
  function missileSpd() { return missilePaceOn() ? 150 : MISSILE_SPD; }
  const MAX_MISSILES = 16;    // hard cap on live projectiles (supports multi-jet dogfights + player salvos)
  const JET_Y       = 52;     // jet pass altitude (highest — screams overhead)
  // a target this much below the aircraft's nose is a plausible down/level shot;
  // anything higher (player up on a roof above the heli) means the gunner would
  // have to fire straight up — physically can't, so the aircraft must REPOSITION.
  const FIRE_MARGIN = 3;      // metres the player must be BELOW the aircraft to be hittable
  const JET_SPEED   = 95;     // m/s — ground-strafe pass speed (air-to-air intercept scales up to 440 m/s)
  const MAX_JETS    = 2;
  const MAX_JETS_AIR = 3;     // 5★ air-to-air dogfight interceptor flight cap
  const missileStats = { launched: 0, detonated: 0, airbursts: 0, expiredQuietly: 0 };
  let _fortStreamEnsured = false;

  // Distance-attenuated camera shake: an explosion or downed craft 400 m away
  // must never violently rattle a player flying a bomber or jet.
  function shakeNear(x, y, z, strength, maxDist) {
    if (!CBZ.shake || !(strength > 0)) return;
    const P = CBZ.player && CBZ.player.pos;
    if (!P) return;
    const d = Math.hypot((x || 0) - P.x, (y || 0) - (P.y || 0), (z || 0) - P.z);
    const md = maxDist || 160;
    const s = Math.max(0, 1 - d / md);
    if (s > 0.04) CBZ.shake(strength * s * s);
  }
  /* THE SCRAMBLE HOLDS FORT BRANDT IN THE WORLD; IT DOES NOT BUILD IT.
     A fighter is a real airframe on the base's stands and its pilot a real
     soldier within PILOT_REACH of it (claimMilitary), so a response from
     3.6 km away needs the base streamed. This used to call
     CBZ.streamEnsurePoint: every job within 650 m built to the end inside
     this updater, in one frame (1,215 ms on the phone profile, 35 frames
     after a nuke raised five stars: jetCD 0.6 s), and the next plan listed
     the base to be freed, troops included, because nothing kept it. Now
     the streamer is ASKED (core/citystream.js CBZ.streamHoldLandmark): it
     builds the base under its own frame share and keeps it while the response
     lasts (asked again every frame at five stars; it lapses FORT_HOLD_S later).
     makeJet already waits for the machines (jetCD 1.0 / 2.5 s retry).
     CONFIG.AIR_FORT_STREAM_HOLD = false is the old one-call build. */
  if (CBZ.CONFIG.AIR_FORT_STREAM_HOLD == null) CBZ.CONFIG.AIR_FORT_STREAM_HOLD = true;
  const FORT_HOLD_S = 15;
  let _fortAt = null;                   // (asked every frame at five stars: worked out once)
  function fortBrandtAt() {
    if (_fortAt) return _fortAt;
    const sl = CBZ.cityStreamLandmarks && CBZ.cityStreamLandmarks["fort-brandt"];
    const woff = (CBZ.worldOff && CBZ.worldOff("military")) || { dx: 0, dz: 0 };
    return (_fortAt = { x: sl ? sl.x : (-620 + woff.dx), z: sl ? sl.z : (-700 + woff.dz) });
  }
  function holdFortBrandt() {
    if (CBZ.CONFIG.AIR_FORT_STREAM_HOLD === false || !CBZ.streamHoldLandmark) return false;
    const f = fortBrandtAt();
    try { return !!CBZ.streamHoldLandmark(f.x, f.z, 650, FORT_HOLD_S); } catch (e) { return false; }
  }
  function ensureFortBrandtAir() {
    if (!holdFortBrandt() && !_fortStreamEnsured && CBZ.streamEnsurePoint) {
      _fortStreamEnsured = true;
      const f = fortBrandtAt();
      try { CBZ.streamEnsurePoint(f.x, f.z, 650); } catch (e) {}
    }
    if (CBZ.fortBrandtFleet) {
      try { CBZ.fortBrandtFleet.ensure({ airOnly: true }); } catch (e) {}
    }
  }

  // ---- shared, never-disposed assets (cheap: one geom/mat reused everywhere)-
  let A_root = null;          // arena scene root (resolved lazily)
  let initialized = false;
  let heli = null;            // the single attack gunship, or null
  // A SCRAMBLE THAT FAILED MUST NOT BE RETRIED EVERY FRAME. A crew shot on the
  // apron (or one that could not reach the pad) releases the airframe, and the
  // request loop would otherwise re-claim it on the very next tick and march a
  // fresh man into the same fire — an unwatchable stutter and a claim/release
  // churn on the shared vehicle registry.
  let heliBoardCD = 0;
  const jets = [];            // live fighter passes
  const missiles = [];        // active missiles (subset of the pool)
  const missilePool = [];     // recycled missile records
  // WHAT FLIES. Every round on this pool is drawn by weapons/munitions.js at
  // its real shape and size, and leaves its smoke + motor flare in that
  // file's two shared point clouds. The launcher names the round by `site`.
  const MU = CBZ.munitions;
  const MUNITION_BY_SITE = {
    "air:jet-missile": "aam",        // the fighter's rail round
    "air:heli-missile": "atgm",      // the gunship's Hellfire-class
    "armor:tank-main": "shell",      // 120 mm HEAT, tracer, no motor smoke
    "armor:patriot-map": "pac3",     // what its cells hold
    "armor:mlrs": "mlrs",            // 227 mm guided rocket, 90 kg
  };
  const MUNITION_DEFAULT = "hydra";   // an unnamed launcher (the chop-shop rocket car) fires a 70 mm rocket
  const patriotStats = { launches: 0, impacts: 0, lastFlight: null, lastImpact: null };
  let cleanupBound = false;

  // shared geometry/materials — flagged ._shared so any disposer leaves them be
  let G = null;               // lazy geometry/material cache
  // The gunship's searchlight cone + ground pool. The airframes themselves are
  // the parked base units (Fort Brandt's NPC War airframes) that claimMilitary flies.
  function assets() {
    if (G) return G;
    const shared = (o) => { if (o) o._shared = true; return o; };
    G = {
      cone:      shared(new THREE.CylinderGeometry(0.4, 5.5, 1, 14, 1, true)),
      pool:      shared(new THREE.CircleGeometry(5, 20)),
      lightMat:  shared(new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false })),
      poolMat:   shared(new THREE.MeshBasicMaterial({ color: 0xfff3c0, transparent: true, opacity: 0.26, depthWrite: false })),
    };
    return G;
  }

  /* THE ISLES FLY THE SAME ROUNDS. The player's missiles (the runway F-35,
     an island gunship) were city-only: on the Isles CBZ.cityFireMissile
     answered false and city/playeraircraft.js fell back to a bare explosion
     26 m ahead, on the GROUND under that point, every shot: no missile left
     the rail, the blast went off below the jet. The pool, its trail and its
     detonate() are world-agnostic; they need a root to hang the round on and
     the ground it can hit (the archipelago's terrain, or the sea). The city's
     gunships and jets stay the city's: only the player's rounds fly here. */
  function islesOn() { return !!(g && g.mode === "archipelago"); }
  /* (the player's rounds, parked hidden at the top of the scene from load so
     core/fxwarm.js compiles their programs with everything else: the first
     missile off the rail draws nothing that was not already built) */
  let _roundsParked = false;
  CBZ.onAlways(1.1, function () {
    if (_roundsParked || !CBZ.scene || !MU || !MU.build) return;
    _roundsParked = true;
    try {
      for (const t of ["aam", "atgm"]) {
        const b = MU.build(t);
        if (!b) continue;
        b.visible = false; b.name = "round-prewarm:" + t; b.position.set(0, -400, 0);
        CBZ.scene.add(b);
      }
    } catch (e) {}
  });
  function root() {
    if (islesOn()) { const A = CBZ.surv && CBZ.surv.arena; return (A && A.root) || null; }
    if (A_root && A_root.parent !== undefined) return A_root;
    const arena = CBZ.city && CBZ.city.arena;
    A_root = arena ? arena.root : null;
    return A_root;
  }

  function angleDelta(a, b) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function turnToward(a, b, maxStep) {
    const d = angleDelta(a, b);
    return a + Math.max(-maxStep, Math.min(maxStep, d));
  }

  // Pick an authored parked airframe and a specific living soldier.  The
  // military-vehicle registry owns availability/collider bookkeeping; this
  // module only flies the claimed object.  There is deliberately no procedural
  // fallback: if the base has no available aircraft or pilot, no air response
  // materialises from nowhere.
  /* WHICH MACHINE. This returned the FIRST free record in the registry, which
     was fine while the crew teleported into it and is not fine now that they
     walk: Fort Brandt parks four helicopters in a row 30 m apart and five
     fighters in a row 34 m apart, so "the first one" routinely sat at the far
     end of the line with every other airframe's solid collider between it and
     the men. MEASURED: a weapons officer stopped dead 26 m short of his target,
     speed 0, wedged against the neighbouring helicopter — peds.js steers around
     obstacles, it does not path around a wall of them.
     Take the machine the crew is STANDING NEAREST instead. It is one sort, it
     reads better than the registry order ever did (you fly the aircraft you
     are next to), and it turns the walk into open ground. */
  function nearestFreeCrewDist(rec) {
    const troops = CBZ.militaryPersonnel ? CBZ.militaryPersonnel() : (CBZ.cityMilitaryPersonnel || []);
    let d = Infinity;
    for (let i = 0; i < troops.length; i++) {
      const p = troops[i];
      if (!p || p.dead || !p.pos || p._milPilot || p._airPilot || p.inCar || p._npcAttached) continue;
      const dd = Math.hypot(p.pos.x - rec.pos.x, p.pos.z - rec.pos.z);
      if (dd < d) d = dd;
    }
    return d;
  }
  function parkedMilitary(kind) {
    const list = CBZ.cityMilitaryVehicles || [];
    let bestRec = null, bestD = Infinity;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (!v || v.civilian || v.kind !== kind || v.taken || v.destroyed || v._heldBy || v.fuse>0 || v._aiActive || !v.group || !v.group.parent) continue;
      // NEVER SCRAMBLE THE STRATEGIC BOMBER AS A FIGHTER. The name test was the
      // only guard and it does not match "B-2 SPIRIT", so a 5-star response
      // could claim strategic.js's B-2 and fly strafing passes with it — and,
      // since the claim is exclusive, could also take the airframe out from
      // under an ordered nuclear sortie. `b2` is the record's own flag.
      if (kind === "plane" && (v.b2 || (v.model && /bomber|b-2/i.test(v.model.name || "")))) continue;
      // A SCRAMBLE IS A FIGHTER. Fort Brandt's apron is NPC War's units: the
      // F-35A goes; the B-52H and the A400M are not strike fighters.
      const uid = v.unitId || (v.group.userData && v.group.userData.unitId);
      if (kind === "plane" && (v.cargoLifter || (uid && !CBZ.isFighterUnit?.(uid) && uid !== "f35"))) continue;
      if (kind === "heli" && (!v.group.userData || typeof v.group.userData.unitDrive !== "function")) continue;
      if (!boardOn()) return v;                      // flag off: the original first-free answer
      // the gunship response scrambles an ATTACK helicopter when one is free;
      // a utility ship only goes if no attack ship can be crewed
      const d = nearestFreeCrewDist(v) + (kind === "heli" && !v.attackHeli ? 1000 : 0);
      if (d < bestD) { bestD = d; bestRec = v; }
    }
    // nothing on the stands yet: the base's fleet loads when the player comes
    // near it, or now, because the response has asked for a machine
    if (!bestRec) {
      if (farFlies()) { /* (by the plan: farClaim) */ }
      else if (kind === "plane") ensureFortBrandtAir();
      // (airOnly: the helicopters park ahead of the ground hulls, which wait
      // for a player near enough to see them: island_military.js fleetWaits)
      else if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure({ airOnly: true }); } catch (e) {} }
    }
    return bestRec;
  }
  // ONE ROSTER. `CBZ.cityMilitaryPersonnel` is island_military.js's own 44
  // bodies, and it was the ONLY list this function had ever read — so a
  // garrison sentry standing at the gate under city/garrison.js, or any other
  // body in the world stamped `organization:"military"`, could never be
  // aircrew. `CBZ.militaryPersonnel()` (city/fortresponse.js) is the merged
  // answer and the island list is one of its sources, so this degrades to
  // exactly what it did before when that file is absent.
  //
  // AND A WALK HAS A LENGTH. Boarding is real now (AIR_CREW_BOARD), so the
  // nearest free body is no longer a free choice: a man on the far side of the
  // reservation would spend the whole 30 s window crossing the apron and the
  // sortie would be given up. PILOT_REACH is what a crew can actually cover.
  const PILOT_REACH = 170;
  function militaryPilot(rec) {
    const troops = CBZ.militaryPersonnel ? CBZ.militaryPersonnel() : (CBZ.cityMilitaryPersonnel || []);
    let best = null, bd = Infinity, off = null, od = Infinity;
    for (let i = 0; i < troops.length; i++) {
      const p = troops[i];
      if (!p || p.dead || p._milPilot || p._airPilot || (CBZ.body && CBZ.body.busy && CBZ.body.busy(p))) continue;
      if (p.inCar || p._npcAttached || p.surrender || (p.ko || 0) > 0) continue;
      if (CBZ.boardingHolds && CBZ.boardingHolds(p)) continue;
      const d = Math.hypot(p.pos.x - rec.pos.x, p.pos.z - rec.pos.z);
      if (boardOn() && d > PILOT_REACH) { if (d < od) { od = d; off = p; } continue; }
      if (d < bd) { bd = d; best = p; }
    }
    // (nobody stands near it: he comes from further off, and where nobody watches the
    // apron nobody sees how long he took. One jet went up and the base had no second
    // pilot, with forty men on it.)
    return best || (off && !playerNear(rec, BOARD_VIEW) ? off : null);
  }
  // ============================================================
  //  CREW — a gunship is flown by PEOPLE, and the people are real game NPCs.
  //  Before this, the airframe carried exactly ONE occupant: a claimed roster
  //  soldier whose rig was set group.visible=false and parked at the origin,
  //  plus two decorative torso/head boxes in buildGunshipGroup() that only the
  //  studio photographer ever sees (makeHeli flies the island model, not that
  //  one). So the crew you could shoot was nobody, and the crew you could see
  //  was a prop.
  //
  //  No new occupant system is invented here. Seats are npclife ANCHORS and
  //  the bodies go in through CBZ.npcLife.attach, which is the same call the
  //  airliner cabin uses — so syncAttached() holds each body in its seat every
  //  frame (the documented "detaching is the only way a body leaves a seat"
  //  rule), the V2 chair pose solves feet-on-the-deck off the declared cushion,
  //  fpsmode's CHAR_SEATED_HITTABLE path makes them shootable through the
  //  glass, and aim_dossier's Lv.N pill reads the truthful `job` string.
  //  ROLES: Pilot / Weapons Systems Officer / Door Gunner — and each one has a
  //  CONSEQUENCE below (kill the pilot and the aircraft falls).
  // ============================================================
  if (CBZ.CONFIG.AIR_HELI_CREW == null) CBZ.CONFIG.AIR_HELI_CREW = true;
  function crewOn() { return CBZ.CONFIG.AIR_HELI_CREW !== false; }
  // Seat anchors come from the AIRFRAME (userData.crewSeats, real metres, +Z
  // nose): the attack helicopter seats a pilot aft-high and a gunner
  // forward-low, the utility helicopter adds a door gunner. crewNode() still
  // cancels any group scale, so the numbers stay metres whatever the model.
  function seatsOf(grp) { return (grp && grp.userData && grp.userData.crewSeats) || []; }
  function crewNode(grp) {
    if (!grp) return null;
    if (grp.userData._crewNode && grp.userData._crewNode.parent === grp) return grp.userData._crewNode;
    const n = new THREE.Group();
    const s = (grp.scale && grp.scale.x) || 1;
    n.scale.setScalar(s > 0.001 ? 1 / s : 1);       // author seats in metres, whatever the model scale
    n.name = "crew";
    n.userData.dynamic = true;                      // never batch/freeze a node that carries live rigs
    grp.add(n);
    grp.userData._crewNode = n;
    return n;
  }
  // Take a body OUT of a seat without killing it. island_airport.js owns the
  // shared form (CBZ.cityUnseat, the un-killed half of citySpillCabin); this is
  // the degrade-safe fallback for a build where that file did not load.
  function unseat(a, opts) {
    if (!a) return false;
    if (CBZ.cityUnseat) { try { return CBZ.cityUnseat(a, opts); } catch (e) {} }
    a._seatHold = false;
    if (CBZ.npcLife && CBZ.npcLife.detach) { try { return CBZ.npcLife.detach(a, { state: a.dead ? "dead" : "walk" }); } catch (e) {} }
    return false;
  }
  function seatCrew(craft) {
    if (!crewOn() || !craft || !craft.group || !CBZ.npcLife || !CBZ.npcLife.attach) return;
    const node = crewNode(craft.group); if (!node) return;
    for (let i = 0; i < craft.crew.length; i++) {
      const c = craft.crew[i];
      if (!c || !c.actor || c.actor.dead || c.seated) continue;
      const seats = seatsOf(craft.group);
      let s = null;
      for (let k = 0; k < seats.length; k++) if (seats[k].job === c.job) { s = seats[k]; break; }
      if (!s) continue;
      // AIR_CREW_BOARD: a man who has not reached the aircraft does not get a
      // seat in it. `aboard` is true by construction on the no-walk path, so
      // with the flag off this reads exactly as it always did.
      if (c.aboard === false) continue;
      c.actor.group.visible = true;
      // RE-ARM THE HOLD — cityUnseat drops `_seatHold` to get a body out of a
      // chair, and a body seated again later needs it back or syncAttached
      // stops defending its facing (the "passengers sit sideways" bug).
      c.actor._seatHold = true;
      const ok = CBZ.npcLife.attach(c.actor, node, {
        x: s.x, y: s.y, z: s.z, yaw: s.yaw, pose: "sit", state: "sit",
        cushionH: s.cushionH, floorBelow: s.floorBelow,
      });
      if (ok) { c.seated = true; c.actor.inCar = false; }
    }
  }
  // A FAST JET IS FLOWN BY A PERSON TOO (owner: "you arent in the cockpit").
  // The gunship's three seats are hand-authored because the island model is
  // ONE known shape. A scrambled base fighter or bomber can be any of several
  // airframes, so hand-authoring was never going to happen and its pilot was
  // simply `group.visible = false` — an empty canopy doing Mach 0.8 over the
  // city. The seat instead comes out of the COCKPIT GENERATOR
  // (CBZ.airPilotSeat / airPilotNode, city/playeraircraft.js), which already
  // solves an eye, a floor and a cushion for ANY model and costs a new
  // airframe nothing. Everything after that is the same machinery the gunship
  // crew use — npclife anchor, syncAttached hold, CHAR_SEATED_HITTABLE, and
  // releaseMilitary's existing unseat/kill teardown.
  function seatSolo(craft, actor) {
    if (!crewOn() || !actor || actor.dead || !craft || !craft.group || !actor.group) return false;
    if (!CBZ.airSeatActor) return false;
    const rec = craft.sourceRec || null;
    try {
      return CBZ.airSeatActor({
        group: craft.group,
        airClass: "jet",
        // the generator reads the NAME to tell a bomber from a fighter, so a
        // B-2's pilot sits on the bomber deck without a branch here
        displayName: (rec && rec.model && rec.model.name) || (rec && rec.milKind) || "",
        modelYawOffset: (rec && rec.modelYawOffset) || 0,
      }, actor);
    } catch (e) { return false; }
  }

  /* =========================================================================
     THE CREW RUNS TO THE AIRCRAFT — CBZ.CONFIG.AIR_CREW_BOARD.

     OWNER (2026-08-09, verbatim): "They don't run and get in the fighter when
     you have five stars… I'd see them run towards fire like a real NPC."

     He is describing THIS function, and he is right. `enlist` below set
     `inCar = true` and `group.visible = false` on the SAME FRAME the airframe
     was claimed, and `seatCrew`/`seatSolo` then put the body in the cockpit —
     so a man standing on the parade ground 200 m from the flight line ceased
     to exist and reappeared behind the canopy. `phase:"spool"` is ENGINE
     spool; it was never a boarding beat, and there has never been one.

     THE BEAT, AND WHY IT IS NOT A NEW LOCOMOTION SYSTEM. A scrambled crewman
     stays an ORDINARY ped: we write `target` / `state` / `pause`, which is the
     only steering contract peds.js has ever exposed, and we set `_boardRun` —
     city/boarding.js's OWN flag (peds.js:5803, a x1.9 multiplier on the shared
     mover) which exists for exactly this: "somebody called you and you are
     across the apron." Context steering, the vault probe, depenetration and
     animChar's run layer all still run, because it is the same mover.

     WHY NOT boarding.js's arc WHOLESALE: `seatsOf()` derives seats from
     `userData.cabin` (an airliner) or a car cabin, and a parked fighter has
     neither — its seat is solved by the COCKPIT GENERATOR (`CBZ.airSeatActor`,
     playeraircraft.js), which is what `seatSolo` already calls and what the
     strategic bomber already uses. Teaching boarding.js to speak cockpit is a
     bigger change in a file this wave does not own; the WALK is the part that
     was missing, and the walk is four fields.

     A BOARDING SORTIE CAN FAIL, AND THAT IS THE POINT. Shoot the man crossing
     the apron and no aircraft launches — the airframe is released and the next
     request tries again on its own cooldown. That is the same honest refusal
     strategic.js already prints for "No aircrew left on the base", and it is
     the whole reason the beat is worth having: the crew is now a target during
     the one window they are in the open.
     ========================================================================= */
  if (CBZ.CONFIG.AIR_CREW_BOARD == null) CBZ.CONFIG.AIR_CREW_BOARD = true;
  function boardOn() { return CBZ.CONFIG.AIR_CREW_BOARD !== false; }
  // BOTH OF THESE ARE MEASURED, NOT CHOSEN. Live world, seed 90210, five
  // scrambled crew: `_boardRun` puts a soldier on the apron at 2.9-4.1 m/s
  // (it is x1.9 on his own baseSpeed, so it varies by body), and Fort Brandt's
  // own geometry puts the parade ground 14 m from the nearest helipad and
  // ~130 m from the fighter line. A 170 m reach at 3 m/s is a 57 s run, so the
  // window has to clear that or every fighter sortie would be given up on the
  // walk — which is exactly what a 30 s window did on the first measured pass.
  // The staging that falls out is the right one: the gunship is up in seconds
  // because its crew is standing next to the pad, and fast air follows.
  const BOARD_T = 60;          // s a crewman gets to cross the apron before the sortie is given up
  const BOARD_REACH = 3.2;     // m from his own boarding mark at which he climbs in
  /* AND THE WALK IS ONLY RUN WHERE SOMEBODY CAN WATCH IT.
     This is the repo's own no-spawn-in-view discipline (citystaff mints inside
     170 m, peds.js draws inside 95 m) applied to a beat instead of a body, and
     it is forced by a measurement, not by taste. Fort Brandt is 1.3 km from the
     city; peds.js time-slices a body that far from the player, so a crewman
     whose `speed` field reads 3.5 m/s actually covers about 2 — MEASURED at
     130 m of apron still unfinished after forty seconds. Holding a fighter on
     the line for a minute and a half of a manhunt nobody can see is a pure
     downside: the player gets no scramble to watch AND no air support. Inside
     this radius the crew run and you watch them; outside it, nobody is there to
     see the difference and the seat is taken at once, exactly as it always was.
     `airCrewAudit().teleportedInView` is the ratchet, and it is the honest one. */
  const BOARD_VIEW = 420;      // m from the airframe within which the walk is worth running
  let _boardStat = { started: 0, walked: 0, timedOut: 0, killed: 0, teleported: 0, unwatched: 0 };

  function playerNear(rec, r) {
    const P = CBZ.player;
    if (!P || !P.pos || !rec || !rec.pos) return false;
    const dx = P.pos.x - rec.pos.x, dz = P.pos.z - rec.pos.z;
    return (dx * dx + dz * dz) < r * r;
  }

  /* WHERE HE RUNS TO. Beside the airframe, off the port beam, and CLEAR OF THE
     HULL — which is the whole difficulty, and the first version got it wrong.

     A parked machine is a solid world collider (island_military.js sizes it
     from the model's own span and length), so a boarding mark 3 m off the
     centreline sits UNDER THE WING of a fighter whose half-span is ~5 m. The
     ped's depenetration then pushed him back out every frame and he could
     never close the last three metres: MEASURED as three aircraft still in the
     board phase after forty seconds with nobody arriving and nothing timing
     out. The offset has to come from the AIRFRAME'S OWN FOOTPRINT — the same
     `footW`/`footL` militaryvehicles.js already carries on the record — not
     from a constant that happens to suit one model. */
  function boardMark(craft, c, i) {
    const rec = craft.sourceRec;
    const half = Math.max(+(rec && rec.footW) || 0, +(rec && rec.footL) || 0) * 0.5;
    const off = Math.max(6, half + 2.6);
    // APPROACH FROM THE SIDE HE IS ALREADY ON. A fixed port-beam mark points
    // along the flight line — straight through the neighbouring airframe — and
    // it was the second half of the wedged-crewman measurement. The bearing
    // from the man to the machine is by construction the open side, because he
    // is standing on it. Solved ONCE, when the mark is first needed, so it
    // cannot slide around the hull as he walks.
    const p = c && c.actor;
    let dx = p ? p.pos.x - craft.pos.x : 1, dz = p ? p.pos.z - craft.pos.z : 0;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const lx = -dz, lz = dx, t = (i - 1) * 1.5;         // a rank abreast, not a stack
    return { x: craft.pos.x + dx * off + lx * t, z: craft.pos.z + dz * off + lz * t };
  }

  /* Walk the unseated crew in. Returns "boarding" | "aboard" | "lost".

     THE AIRCRAFT LEAVES ON THE PILOT, NOT ON THE LAST MAN. Waiting for the
     whole crew made a three-seat gunship only as fast as its slowest gunner —
     MEASURED at fifty seconds of a sixty-second window still unspent with one
     man 68 m out — so the pad-hold could routinely outlive the manhunt that
     ordered it. A real gunship launches when the left seat is filled; anybody
     still on the apron is simply left behind, and crewLost() already models
     exactly what an empty seat costs (no WSO, the optics go slack; no door
     gunner, the chin gun stops). The men left behind are not deleted — they
     go back to being soldiers on their own base. */
  function boardTick(craft, dt) {
    if (!craft || !craft.crew) return "aboard";
    craft.boardT = (craft.boardT || 0) + dt;
    let pilot = null;
    for (let i = 0; i < craft.crew.length; i++) {
      const c = craft.crew[i], p = c && c.actor;
      if (!p) continue;
      if (p.dead) {
        // THE PILOT IS THE SORTIE. Lose him on the apron and the aeroplane
        // stays on the apron.
        if (c.job === "Pilot") { _boardStat.killed++; return "lost"; }
        continue;
      }
      if (c.job === "Pilot") pilot = c;
      if (c.seated || c.aboard) continue;
      const m = c.mark || (c.mark = boardMark(craft, c, i));
      const d = Math.hypot(p.pos.x - m.x, p.pos.z - m.z);
      if (d < BOARD_REACH) { c.aboard = true; continue; }
      // the four fields peds.js steers by — nothing else, and no integrator
      p.path = null; p.finalGoal = null;
      if (p.target && p.target.set) p.target.set(m.x, 0, m.z);
      p.state = "walk"; p.pause = 0; p._boardRun = true;
      p.rage = null; p.targetActor = null;
    }
    if (!pilot) { _boardStat.killed++; return "lost"; }
    if (pilot.aboard) return "aboard";
    if (craft.boardT > BOARD_T) { _boardStat.timedOut++; return "lost"; }
    return "boarding";
  }

  /* THE INVARIANT, DEFENDED RATHER THAN ASSUMED: `_milBoarding` is true only
     while a body is in the crew of a craft that is actually in the board
     phase. island_military.js's troop tick yields on that flag, so a stale one
     means a soldier nobody is steering — and the first version of this wave
     shipped exactly that, because `recall()` (written years before "board"
     existed) moved a craft out of the phase without telling the crew. The
     fix above closes that path; this sweep closes ALL of them, including the
     ones the next wave adds. One Set per frame over a 59-body roster. */
  function sweepBoarders() {
    if (!boardOn()) return;
    const live = (typeof Set === "function") ? new Set() : null;
    const add = function (c) {
      if (!c || c.phase !== "board" || !c.crew) return;
      for (let i = 0; i < c.crew.length; i++) if (c.crew[i] && c.crew[i].actor && live) live.add(c.crew[i].actor);
    };
    add(heli);
    for (let i = 0; i < jets.length; i++) add(jets[i]);
    const roster = CBZ.militaryPersonnel ? CBZ.militaryPersonnel() : (CBZ.cityMilitaryPersonnel || []);
    for (let i = 0; i < roster.length; i++) {
      const p = roster[i];
      if (!p || !p._milBoarding || p._milPilot?._armyOut) continue;
      if (live && live.has(p)) continue;
      p._milBoarding = false; p._boardRun = false;
    }
  }

  // He is at the door: hand him to the seat code that already existed. Anybody
  // who did NOT make it is dropped from the crew and handed back to the base —
  // an empty seat is an honest empty seat, and crewLost() prices it.
  function boardSeat(craft, solo) {
    // SEAT FIRST, PRUNE AFTER. seatCrew matches each crew row to its seat by job; the
    // row's INDEX, so dropping the men who did not make it before the seat
    // call would slide a door gunner into the weapons officer's chair. It
    // skips a row that is not `aboard` on its own; we only prepare the ones
    // that are.
    for (let i = 0; i < craft.crew.length; i++) {
      const c = craft.crew[i], p = c && c.actor;
      if (!p || p.dead || c.seated || !c.aboard) continue;
      p._boardRun = false; p._milBoarding = false;
      p.state = "pilot"; p.inCar = true; p.speed = 0;
      p.path = null; p.finalGoal = null;
      if (!solo) p.group.visible = false;               // seatCrew shows it again in the seat
    }
    if (solo) {
      // seatCrew stamps `seated` on each row it attaches; seatSolo (the cockpit
      // generator path a fighter uses) only ever returned a bool, so the jet's
      // one row stayed false forever and airCrewAudit reported a man in a seat
      // as still boarding. Stamp it from the call's own answer.
      const ok = seatSolo(craft, craft.pilot);
      if (ok && craft.crew[0]) craft.crew[0].seated = true;
    } else seatCrew(craft);
    // ANYBODY STILL ON THE APRON GOES BACK TO BEING A SOLDIER. The aeroplane
    // is leaving without him; he must not keep a claim on it, a pilot's job
    // title, or the boarding yield island_military.js honours.
    for (let i = craft.crew.length - 1; i >= 0; i--) {
      const c = craft.crew[i], p = c && c.actor;
      if (c && c.seated && p && !p.dead) continue;
      if (p) {
        p._boardRun = false; p._milBoarding = false; p._milPilot = null; p.inCar = false;
        if (p._airCrewPrevJob != null) { p.job = p._airCrewPrevJob; p._airCrewPrevJob = null; }
        if (!p.dead) { p.state = "walk"; p.pause = 0; p.path = null; p.finalGoal = null; }
      }
      craft.crew.splice(i, 1);
    }
    _boardStat.walked++;
  }

  /* THE FORT NEED NOT STAND FOR ITS MACHINES TO FLY. A fighter was a parked airframe with a soldier near it, so the first
     jet after five stars downtown waited until a phone had built a fort three kilometres off, and at a place nobody could
     see. If it is not built and you are far from it, the machine and its crew come off the plan (city/island_military.js
     fortPlanBase): the same stand, the same runway, as many as stand there, and what is shot down is gone for three days.
     When you are near, or it is built, it is the parked one. */
  const FAR = { ready: {}, asked: {}, out: {}, lost: {}, t0: 0 }, FAR_R = 1500, FAR_UNIT = { plane: "f35", heli: "ah64_apache" };
  function farBase() { const B = CBZ._militaryBase ? null : CBZ.fortPlanBase, P = CBZ.player; return B && B.stands && P && P.pos && Math.hypot(P.pos.x - B.center.x, P.pos.z - B.center.z) > FAR_R && CBZ.milModels && CBZ.milModels.build && CBZ.cityPostNpc ? B : null; }
  // is there no need to build it? (not when its models do not come: then it is built, as before)
  function farFlies() { if (!farBase()) { FAR.t0 = 0; return false; } const n = CBZ.now || 0; if (FAR.ready.f35) return true; if (!FAR.t0) FAR.t0 = n || 1; return n - FAR.t0 < 25000; }
  function farModel(id) {
    if (FAR.ready[id]) return true; if (FAR.asked[id]) return false; FAR.asked[id] = true;
    const no = function () { FAR.asked[id] = false; }; try { CBZ.milModels.load([id]).then(function (got) { if (got && got.indexOf(id) >= 0) FAR.ready[id] = true; else no(); }, no); } catch (e) { no(); } return false;
  }
  function farClaim(kind) {
    const B = farBase(), id = FAR_UNIT[kind], r = root(); if (!B || !id || !r || !farModel(id)) return null; const day = CBZ.worldDay ? CBZ.worldDay() | 0 : 0;
    const q = B.stands().filter(function (s) { return s.id === id && !FAR.out[s.n] && !(FAR.lost[s.n] != null && day - FAR.lost[s.n] < 3); })[0]; if (!q) return null;
    let made = null; try { made = CBZ.milModels.build(id, { seed: q.n }); } catch (e) { made = null; } if (!made || !made.group) return null;
    const G = made.group, y = CBZ.floorAt ? +CBZ.floorAt(q.x, q.z) || 0 : 0, h = q.s.yaw || 0; G.userData.keepFar = true; G.userData.dynamic = true; if (made.aircraftDims) G.userData.aircraftDims = made.aircraftDims; G.position.set(q.x, y, q.z); G.rotation.y = h; r.add(G);
    const rec = { group: G, pos: G.position, heading: h, kind: kind, model: { name: made.name }, unitId: id, unit: made, footW: made.footW, footL: made.footL, aircraftDims: made.aircraftDims || null, taken: true, _aiActive: true, _far: q, attackHeli: kind === "heli", _aiHome: { x: q.x, y: y, z: q.z, heading: h } };
    const jobs = kind === "heli" && crewOn() ? (seatsOf(G).map(function (s) { return s.job; })) : ["Pilot"], crew = [];
    for (let i = 0; i < Math.max(1, jobs.length); i++) {
      let p = null; try { p = CBZ.cityPostNpc(q.x + 3 + i * 1.6, q.z + 2, { archetype: "military", kind: "security", job: jobs[i] || "Pilot", armed: true, weapon: "Pistol", aggr: 0.5, hp: 120, src: "fort:far" }); } catch (e) { p = null; } if (!p) break;
      p.organization = "military"; p.controlled = true; p._milPilot = rec; p._farCrew = true; p.state = "pilot"; p.inCar = true; if (p.group) p.group.visible = false; crew.push({ actor: p, job: jobs[i] || "Pilot", seated: false, aboard: true, mark: null });
    }
    if (!crew.length) { r.remove(G); return null; } FAR.out[q.n] = true; return { rec: rec, pilot: crew[0].actor, crew: crew, home: Object.assign({}, rec._aiHome) };
  }
  // it is home again, or it is not coming home
  function farBack(rec, crashed) { const n = rec._far.n; if (crashed) { delete FAR.out[n]; FAR.lost[n] = CBZ.worldDay ? CBZ.worldDay() | 0 : 0; return; }
    // it stands on its pad until nobody sees the pad; the stand is not given out again before that
    const G = rec.group, away = function () { delete FAR.out[n]; if (G.parent) G.parent.remove(G); if (CBZ.disposeTree) { try { CBZ.disposeTree(G); } catch (e) {} } };
    if (!G) { delete FAR.out[n]; return; } const H = rec._aiHome; if (Math.abs(G.position.y - H.y) < 0.6) G.position.y = H.y;
    // (the fort has been built meanwhile, and its own machine of that kind stands on the same spot: one of the two is enough)
    const twin = (CBZ.cityMilitaryVehicles || []).some(function (v) { return v !== rec && v.unitId === rec.unitId && !v.taken && !v.destroyed && v.group && v.group.parent && Math.hypot(v.group.position.x - H.x, v.group.position.z - H.z) < 3; });
    if (twin || !CBZ.unseen) away(); else CBZ.unseen(G, away); }

  function claimMilitary(kind) {
    const rec = parkedMilitary(kind); if (!rec) return farClaim(kind);
    const pilot = militaryPilot(rec); if (!pilot) return null;
    if (!CBZ.cityClaimMilitaryVehicle || !CBZ.cityClaimMilitaryVehicle(rec, pilot)) return null;
    const crew = [];
    const walkIn = boardOn() && playerNear(rec, BOARD_VIEW);
    const enlist = function (p, job) {
      if (!p) return;
      p._milPilot = rec; p._milPilotPrev = { state: p.state, pause: p.pause };
      p.rage = null; p.targetActor = null; p.speed = 0;
      if (walkIn) {
        // HE IS STILL A MAN ON THE GROUND. `_milPilot` is already set, so
        // island_military.js's 5-star loop and this file's own pilot search
        // both skip him — he is spoken for — but nothing hides him and nothing
        // seats him until his feet get him there.
        //
        // `_milBoarding` is the yield island_military.js's own troop tick needs:
        // its `_milPilot` branch zeroes speed and force-HIDES any unseated
        // aircrew every frame (correct when a "crew" was an invisible
        // bookkeeping entry parked at the origin, fatal for a man running
        // across the apron). One flag, read in one place there.
        p._milBoarding = true;
        p.state = "walk"; p.pause = 0; p._boardRun = true;
        p.path = null; p.finalGoal = null;
        if (p.group) p.group.visible = true;
        _boardStat.started++;
      } else {
        p.state = "pilot"; p.inCar = true; p.group.visible = false;
        // Two different facts, counted apart, because only one of them is a
        // bug: a seat taken with nobody inside 420 m is bookkeeping, and a seat
        // taken in front of the player is the thing this wave deleted.
        if (boardOn()) _boardStat.unwatched++; else _boardStat.teleported++;
      }
      // TRUTHFUL JOB: cityTitle() reads a.job, so the overhead pill and the
      // dossier say what this person actually does. Nothing is hardcoded near
      // the HUD and level.js needs no edit for these to flow through.
      p._airCrewPrevJob = p.job;
      p.job = job;
      crew.push({ actor: p, job: job, seated: false, aboard: !walkIn, mark: null });
    };
    enlist(pilot, "Pilot");
    // a gunship is crewed, not solo — WSO + door gunner, if the base has bodies
    if (crewOn() && kind === "heli") {
      const seats = seatsOf(rec.group);
      for (let n = 1; n < seats.length; n++) {
        const extra = militaryPilot(rec);         // skips anyone already _milPilot
        if (!extra) break;
        enlist(extra, seats[n].job);
      }
    }
    return { rec, pilot, crew, home: Object.assign({}, rec._aiHome) };
  }
  function releaseMilitary(craft, crashed) {
    if (!craft) return;
    const rec = craft.sourceRec;
    const list = craft.crew && craft.crew.length ? craft.crew.map(function (c) { return c.actor; })
                                                : (craft.pilot ? [craft.pilot] : []);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p) continue;
      unseat(p, { state: p.dead ? "dead" : "walk" });
      p._milPilot = null; p.inCar = false; p._boardRun = false; p._milBoarding = false;
      if (p._airCrewPrevJob != null) { p.job = p._airCrewPrevJob; p._airCrewPrevJob = null; }
      // A MAN WHO NEVER GOT IN IS ALREADY SOMEWHERE REAL. The teleport-home
      // below exists because the crew had no position of their own while they
      // were bookkeeping entries inside the airframe; a crewman released
      // DURING the walk is on the apron on his own two feet — alive and
      // running, or dead where he fell — and snapping either one to the pad
      // would be the very bug this wave deleted. (A CRASH still places the
      // crew at the wreck: that is the airframe's own arc and it is right.)
      if (!crashed && craft.phase === "board") {
        if (!p.dead) {
          p.state = "walk"; p.pause = 0; p.path = null; p.finalGoal = null;
          p.rage = null; p.targetActor = null;
          if (p.group) p.group.visible = true;
        }
        continue;
      }
      p.pos.set(crashed ? craft.pos.x + (i - 1) * 1.4 : craft.home.x + 3 + i * 1.6,
        0,
        crashed ? craft.pos.z + (i - 1) * 1.1 : craft.home.z + 2);
      if (p.group) { p.group.position.copy(p.pos); p.group.visible = true; }
      if (crashed) {
        // Every seat is a real roster person, so losing the aircraft loses its
        // whole crew instead of quietly returning invisible NPCs to the base.
        if (!p.dead && CBZ.cityKillPed) CBZ.cityKillPed(p, {
          fromX: craft.pos.x - 1, fromZ: craft.pos.z - 1,
          force: 12, fling: 6, byPlayer: false,
        }, "killed in an aircraft crash");
      } else {
        p.state = p._stationed ? "walk" : ((p._milPilotPrev && p._milPilotPrev.state) || "idle");
        p.pause = 0; p.rage = null; p.targetActor = null;
      }
    }
    // (the far stand's men walk off and are taken away unseen: systems/leave.js)
    const unpost = function (p) { if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); } catch (e) {} } };
    if (rec && rec._far) { if (!crashed) list.forEach(function (p) { if (!p || p.dead) return; if (CBZ.leave && p.pos) CBZ.leave.go(p, { tag: "fort:far", remove: unpost }); else unpost(p); }); farBack(rec, !!crashed); }
    else if (rec && CBZ.cityReleaseMilitaryVehicle) CBZ.cityReleaseMilitaryVehicle(rec, !!crashed);
    craft.pilot = null;
    if (craft.crew) craft.crew.length = 0;
  }
  // Who is alive in which seat. The consequence of a dead crewman is per ROLE:
  // no pilot = nobody is flying it, no WSO = the optics/searchlight go slack,
  // no door gunner = the chin gun stops. That is what makes shooting the man
  // in the left seat different from shooting the man in the right.
  //
  // TWO predicates on purpose, because one cannot be degrade-safe in both
  // directions. `crewLost` answers "this seat was MANNED and that person is now
  // dead" — the only thing that may ever take a capability away, so a build
  // with AIR_HELI_CREW off (or a base with no spare soldiers) can never
  // accidentally disarm the aircraft. `crewHasAlive` answers the opposite
  // question for a capability that should require a live body.
  function crewSeat(craft, job) {
    const list = craft && craft.crew;
    if (!list) return null;
    for (let i = 0; i < list.length; i++) if (list[i] && list[i].job === job) return list[i];
    return null;
  }
  function crewLost(craft, job) {
    const c = crewSeat(craft, job);
    return !!(c && (!c.actor || c.actor.dead));
  }
  function crewHasAlive(craft, job) {
    const c = crewSeat(craft, job);
    return !!(c && c.actor && !c.actor.dead);
  }

  // ---------------------------------------------------------------- helpers --
  function player() { const P = CBZ.player; return P && !P.dead ? P : null; }
  function craftRadius(craft, fallback) {
    const r = craft && craft.sourceRec;
    if (!r) return fallback;
    return Math.max(fallback, Math.min(11, Math.max(r.footW || 0, r.footL || 0) * 0.42));
  }

  function aimPoint() {
    // Airborne targets are tracked in real 3D with velocity for radar/intercept
    // (fighters do not rely on a street-level police searchlight to see a jet or
    // bomber flying overhead). Ground targets prefer live painted/known position.
    const P = player();
    if (P) {
      const craft = P._aircraft && !P._aircraft.destroyed ? P._aircraft : null;
      const gnd = CBZ.floorAt ? (+CBZ.floorAt(P.pos.x, P.pos.z) || 0) : 0;
      const py = (P.pos.y || 0) + 1.4;
      const agl = Math.max(0, (P.pos.y || 0) - gnd);
      if (craft && (!craft.onGround || agl > 8)) {
        const vx = craft.vx || 0, vy = craft.vy || 0, vz = craft.vz || 0;
        const spd = craft.speed || Math.hypot(vx, vy, vz);
        return {
          x: P.pos.x, y: py, z: P.pos.z,
          vx: vx, vy: vy, vz: vz, speed: spd, agl: agl,
          airborne: true, craftKind: craft.kind || "jet",
          fastAir: craft.kind !== "heli" && (spd > 58 || agl > 125),
        };
      }
      const seesYou = CBZ.cityChopperPaints && CBZ.cityChopperPaints();
      if (seesYou || !g.cityLastKnown) {
        return { x: P.pos.x, y: py, z: P.pos.z, vx: 0, vy: 0, vz: 0, speed: 0, agl: agl, airborne: false, fastAir: false };
      }
    }
    const lk = g.cityLastKnown;
    if (lk) return { x: lk.x, y: 1.2, z: lk.z, vx: 0, vy: 0, vz: 0, speed: 0, agl: 0, airborne: false, fastAir: false };
    return P ? { x: P.pos.x, y: (P.pos.y || 0) + 1.2, z: P.pos.z, vx: 0, vy: 0, vz: 0, speed: 0, agl: 0, airborne: false, fastAir: false } : null;
  }

  // Can an aircraft sitting at (ax,ay,az) realistically see / track the player?
  // TWO conditions, both required:
  //   1) GEOMETRY — the player must be meaningfully BELOW the aircraft.
  //   2) LINE OF FIRE — nothing solid between the sensor/muzzle and the player.
  function canEngage(ax, ay, az, P) {
    if (!P) return false;
    const py = (P.pos.y || 0) + 1.4;                 // aim ~chest height of the player
    if (py > ay - FIRE_MARGIN) return false;         // player is at/above us → can't fire up
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(ax, ay, az, P.pos.x, py, P.pos.z)) return false;
    return true;
  }
  // Strict weapon firing envelope shared by Air-1 (police.js) and the military
  // gunship: a helicopter must descend into its tactical altitude & 3D slant
  // envelope (and stay within realistic gun depression angle — never shooting
  // straight down through its own belly or sniping from 150 m up) before firing.
  function canFireEnvelope(ax, ay, az, P, maxDy, maxRange, maxDepDeg) {
    if (!P || P.dead) return false;
    const py = (P.pos.y || 0) + 1.4;
    const dy = ay - py;
    if (dy < FIRE_MARGIN) return false;
    if (maxDy > 0 && dy > maxDy) return false;
    const dx = P.pos.x - ax, dz = P.pos.z - az;
    const horiz = Math.hypot(dx, dz);
    const slant = Math.hypot(horiz, dy);
    if (maxRange > 0 && slant > maxRange) return false;
    if (maxDepDeg > 0) {
      const maxTan = Math.tan(maxDepDeg * Math.PI / 180);
      if (dy > Math.max(1.5, horiz) * maxTan) return false;
    }
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(ax, ay, az, P.pos.x, py, P.pos.z)) return false;
    return true;
  }
  CBZ.heliCanFire = canFireEnvelope;

  // an edge/helipad spawn point for an inbound aircraft, biased toward an angle
  function edgePoint(angle, y) {
    const arena = CBZ.city && CBZ.city.arena;
    const cx = arena && arena.center ? arena.center.x : 0;
    const cz = arena && arena.center ? arena.center.z : 0;
    let span = 120;
    if (arena && arena.minX != null) span = Math.max(arena.maxX - arena.minX, arena.maxZ - arena.minZ) * 0.6 + 30;
    return { x: cx + Math.cos(angle) * span, y: y || (HELI_Y_FLOOR + GS().aglSearch * 0.5), z: cz + Math.sin(angle) * span };
  }

  // ---------------------------------------------------- MISSILE projectiles --
  // A pooled flight RECORD. Its body is a pooled munition mesh swapped in
  // per launch (munitions.acquire), its two motor-flare slots are claimed once.
  // `strat` asks for one of the long-range rounds (cruise / ballistic). They
  // ride the same records but have their own allowance on top of the
  // tactical cap, so a salvo never starves the police air of missiles.
  const MAX_STRAT = 8;
  function liveCount(strat) {
    let n = 0;
    for (let i = 0; i < missiles.length; i++) if (missiles[i].live && !!missiles[i].strat === !!strat) n++;
    return n;
  }
  function getMissile(strat) {
    if (liveCount(strat) >= (strat ? MAX_STRAT : MAX_MISSILES)) return null;
    let m = missilePool.pop();
    if (m) { m.live = true; return m; }
    return {
      group: new THREE.Group(), body: null, type: null, spec: null, flare: MU.claimFlares(2),
      trail: { x: 0, y: 0, z: 0, on: false }, live: true, dir: new THREE.Vector3(), life: 0,
      byPlayer: false, seek: null, route: null, site: null, fx: null, speed: 0, strat: null,
    };
  }
  function freeMissile(m) {
    m.live = false;
    if (m.group && m.group.parent) m.group.parent.remove(m.group);
    MU.flareOff(m.flare, 2);
    if (m.trail && m.trail.tube && CBZ.smokeTrail) {
      try { CBZ.smokeTrail.shared().close(m.trail.tube); } catch (e) {}
      m.trail.tube = null;
    }
    m.trail.on = false;
    if (m.strat) stratEnd(m);
    m.route = null; m.seek = null; m.site = null; m.fx = null; m.strat = null;
    m.spd = 0; m.maxLife = 0; m.out = false;
    if (missilePool.length < MAX_MISSILES + MAX_STRAT) missilePool.push(m);
  }

  // Internal launcher. `byPlayer` flags the projectile as the player's (so its
  // blast counts as a player crime + does player-attributed damage). The gunship
  // / jets pass no flag → false (unchanged). The PUBLIC player entry below
  // (CBZ.cityFireMissile) routes here with byPlayer:true.
  //
  // `seek` (optional): a zero-arg function returning a LIVE {x,y,z} point to
  // re-aim toward every frame (a simple proportional-nav-lite homer — see
  // updateMissiles). Pass null/omit for the old straight-line behaviour
  // (still used for anything fired at a static point, e.g. a building).
  function launchMissile(fx, fy, fz, target, byPlayer, seek, type, opts) {
    if (!target) return;
    const r = root(); if (!r) return;
    const m = getMissile(); if (!m) return;
    type = type || MUNITION_DEFAULT;
    opts = opts || null;
    if (m.type !== type) {
      if (m.body) MU.release(m.body);
      m.body = MU.acquire(type); m.type = type; m.spec = MU.spec(type);
      m.group.add(m.body);
    }
    m.group.position.set(fx, fy, fz);
    m.dir.set(target.x - fx, (target.y != null ? target.y : 1) - fy, target.z - fz).normalize();
    m.life = 0; m.heard = false; m.camD = null; m.byPlayer = !!byPlayer; m.seek = seek || null; m.route = null; m.site = null; m.fx = null;
    if (m.trail && m.trail.tube && CBZ.smokeTrail) {
      try { CBZ.smokeTrail.shared().close(m.trail.tube); } catch (e) {}
      m.trail.tube = null;
    }
    m.trail.on = false; m.out = false; m.lure = null; m.spent = false; m.fooled = false; m.last = null;
    const baseSpd = (opts && opts.baseSpeed > 0) ? opts.baseSpeed : 0;
    if (type === "aam") {
      // Air-to-air missiles must actually outrun a Mach-cruising jet/bomber
      m.spd = Math.max(missilePaceOn() ? 330 : 120, baseSpd + (missilePaceOn() ? 290 : 65));
      m.maxLife = (opts && opts.maxLife > 0) ? opts.maxLife : 6.2;
    } else {
      m.spd = Math.max(missileSpd(), baseSpd * 0.85 + (missilePaceOn() ? 130 : MISSILE_SPD));
      m.maxLife = (opts && opts.maxLife > 0) ? opts.maxLife : 4.8;
    }
    m.speed = m.spd;
    // orient nose along travel dir
    m.group.lookAt(fx + m.dir.x, fy + m.dir.y, fz + m.dir.z);
    r.add(m.group);
    if (missiles.indexOf(m) < 0) missiles.push(m);
    missileStats.launched++;
    // (what it is going to hit is cut while it flies: city/collapse.js prepare)
    if (type !== "aam" && !m.seek && CBZ.structure && CBZ.structure.aimAt) { try { CBZ.structure.aimAt(fx, fy, fz, m.dir.x, m.dir.y, m.dir.z, 420); } catch (e) {} }
    if (CBZ.sfx && !(opts && opts.silent)) {
      if (type === "shell") {
        CBZ.sfx("tank_cannon", byPlayer ? undefined : { dist: CBZ.camera ? Math.hypot(fx - CBZ.camera.position.x, fy - CBZ.camera.position.y, fz - CBZ.camera.position.z) : 40, ghost: true });
      } else {
        if (byPlayer) CBZ.sfx("missile_launch"); else MU.launchSound(fx, fy, fz);
      }
    }
    return m;
  }

  // The guest pilots we can see are real airborne targets. Reuse one
  // descriptor per flight, but resolve its location on every seeker read
  // so dismounts, stale packets and a replacement airframe break the lock.
  function pilotPosition(r, fly) {
    if (!fly || r.fly !== fly || !r.driving || r.dead || r.loading || performance.now() - fly.up > 900 ||
        !CBZ.net?.active || CBZ.netRemoteActor(r.id) !== r) return null;
    const p = r.carVis?.position || r.carWay.last();
    return p && p.y > floorAt(p.x, p.z) + 4.5 ? p : null;
  }
  const pilots = [];
  function airbornePilots() {
    pilots.length = 0;
    const net = CBZ.net;
    if (g.mode !== "city" || !net?.active || !CBZ.netRemoteActor) return pilots;
    for (const id of net.players.keys()) {
      const r = CBZ.netRemoteActor(id), fly = r?.fly;
      if (!fly || id === net.id) continue;
      const p = pilotPosition(r, fly);
      if (!p) continue;
      const heavy = fly.type === "b2_spirit" || fly.type === "airliner";
      const c = fly.lockTarget || (fly.lockTarget = {
        _netPilot: r, radius: heavy ? 11 : 4.5, fuse: heavy ? 18.5 : 8,
        _lockSeek: () => pilotPosition(r, fly),
      });
      c.pos = p;
      pilots.push(c);
    }
    return pilots;
  }

  // The remote aircraft moved while the boom was in transit. Tell its
  // pilot which instant of their own clock we saw. Never send a damage
  // amount or claim an authoritative position for somebody else's craft.
  function pilotSample(x, y, z) {
    let closest, dist = 34 * 34;
    for (const c of pilots) {
      const p = c.pos, d = (x-p.x)**2 + (y-p.y-1.2)**2 + (z-p.z)**2;
      if (d < dist) { closest = c; dist = d; }
    }
    if (!closest) return;
    const r = closest._netPilot, sample = r.carWay.last();
    if (!sample || !pilotPosition(r, r.fly)) return;
    const v = r.fly.motion, p = closest.pos;
    let ahead = 0;
    if (v) {
      const vv = v.vx*v.vx + v.vy*v.vy + v.vz*v.vz;
      const dp = (p.x-sample.x)*v.vx + (p.y-sample.y)*v.vy + (p.z-sample.z)*v.vz;
      if (vv > 1) ahead = Math.min(125, Math.max(0, Math.round(1000*dp/vv)));
    }
    // The display may lead by a few metres. A fast local connection can
    // deliver that future instant before the pilot has even flown there.
    ahead = Math.min(ahead, Math.max(0, Math.floor(performance.now() - r.fly.up)));
    return [r.id, sample.n + ahead];
  }

  // pick a live AI aircraft (gunship or jet) roughly ahead of a player-fired
  // missile's launch ray, within a forward cone + max range, so a player
  // salvo aimed AT the police air can lock on — but firing at a building or
  // the street (nothing hostile near that ray) stays a plain straight shot.
  // Returns a zero-arg `seek` getter (re-reads the live position every frame,
  // same lock-loss-on-death contract as the AI seekers) or null.
  const LOCK_CONE = Math.cos(18 * Math.PI / 180);   // ~18° half-angle
  const LOCK_RANGE = 160;
  function pickPlayerLockSeek(fx, fy, fz, nx, ny, nz) {
    let best = null, bestDot = LOCK_CONE;
    const consider = (obj, isHeli) => {
      if (!obj || obj.downed || !obj.pos) return;   // jets are downable now too — never lock a falling wreck
      const dx = obj.pos.x - fx, dy = obj.pos.y - fy, dz = obj.pos.z - fz;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1 || d > LOCK_RANGE) return;
      const dot = (dx * nx + dy * ny + dz * nz) / d;
      if (dot > bestDot) { bestDot = dot; best = obj; }
    };
    consider(heli, true);
    for (let i = 0; i < jets.length; i++) consider(jets[i], false);
    for (const c of airbornePilots()) consider(c, false);
    if (!best) return null;
    if (best._netPilot) return best._lockSeek;
    return function () { return (best && best.pos && !(best.downed)) ? { x: best.pos.x, y: best.pos.y, z: best.pos.z } : null; };
  }

  // Shared seeker hookup for handheld/vehicle launchers. It returns a live
  // position getter rather than the private craft object, so other weapon
  // systems can guide toward police air without learning this module's entity
  // layout or holding a stale position after the target is shot down.
  CBZ.cityAircraftAcquireTarget = function (fx, fy, fz, nx, ny, nz, range, coneCos) {
    range = range || LOCK_RANGE;
    coneCos = coneCos != null ? coneCos : LOCK_CONE;
    let best = null, bestDot = coneCos, bestDist = Infinity, bestRadius = 3.2;
    const consider = function (obj, radius) {
      if (!obj || obj.downed || !obj.pos) return;
      const dx = obj.pos.x - fx, dy = obj.pos.y - fy, dz = obj.pos.z - fz;
      const d = Math.hypot(dx, dy, dz);
      if (d < 1 || d > range) return;
      const dot = (dx * nx + dy * ny + dz * nz) / d;
      if (dot < bestDot || (Math.abs(dot - bestDot) < 0.002 && d >= bestDist)) return;
      best = obj; bestDot = dot; bestDist = d; bestRadius = radius;
    };
    consider(heli, craftRadius(heli, 3.6));
    for (let i = 0; i < jets.length; i++) consider(jets[i], craftRadius(jets[i], 3.2));
    for (const c of airbornePilots()) consider(c, c.radius);
    if (!best) return null;
    const target = best;
    return {
      kind: "aircraft", dot: bestDot, distance: bestDist, radius: bestRadius,
      seek: target._netPilot ? target._lockSeek : function () {
        return target && target.pos && !target.downed
          ? { x: target.pos.x, y: target.pos.y, z: target.pos.z }
          : null;
      },
    };
  };

  // PLURAL twin of the acquire API above, for systems/lockon.js UNIVERSAL
  // acquisition: enumerate EVERY live military craft so each one wears its own
  // candidate square — the single-best contract above hides all but one craft
  // along the aim ray (it stays for the legacy pull-time homing callers).
  // cb(obj, seek, x, y, z, radius, kind); returning false stops the walk
  // (candidate pool full). Seek getters are cached per craft record so the
  // per-frame enumeration allocates nothing.
  function lockSeekFor(craft) {
    if (!craft._lockSeek) {
      craft._lockSeek = function () {
        return craft.pos && !craft.downed
          ? { x: craft.pos.x, y: craft.pos.y, z: craft.pos.z }
          : null;
      };
    }
    return craft._lockSeek;
  }
  CBZ.cityAircraftEnumTargets = function (cb) {
    for (const c of airbornePilots()) {
      if (cb(c, c._lockSeek, c.pos.x, c.pos.y, c.pos.z, c.radius, "aircraft") === false) return;
    }
    if (heli && !heli.downed && heli.pos &&
        cb(heli, lockSeekFor(heli), heli.pos.x, heli.pos.y, heli.pos.z, craftRadius(heli, 3.6), "aircraft") === false) return;
    for (let i = 0; i < jets.length; i++) {
      const j = jets[i];
      if (!j || j.downed || !j.pos) continue;
      if (cb(j, lockSeekFor(j), j.pos.x, j.pos.y, j.pos.z, craftRadius(j, 3.2), "aircraft") === false) return;
    }
    for (let i = 0; i < EXTRA.length; i++) { const c = EXTRA[i]; if (!c.downed && cb(c, lockSeekFor(c), c.pos.x, c.pos.y, c.pos.z, c.radius || 4, "aircraft") === false) return; }
  };

  /* ==========================================================================
     THE ORDNANCE LAW — CBZ.ordnanceSite / ordnanceDropVel / ordnanceSeek.

     OWNER (2026-07-27, verbatim): "bombs should drop straight down and missiles
     on the military jets and helicopters should have the same homing as the
     rpg."

     Two questions, and until now EVERY release in this game answered them
     privately, in its own file, in its own words:

       1. WHAT VELOCITY does a store leave the aircraft with?
          strategic.js wrote `vx: c.vx, vy: c.vy - 1.5, vz: c.vz` in dropPayload
          and then RE-TYPED the identical triple in predictWalk — which is the
          same class of bug that file already documents and fixed once (the
          walk FX guessing the fall with a different formula than the rounds
          flew). Two copies of one rule is one rule waiting to disagree.
       2. WHO does a missile chase?
          Four launchers each re-type the same undefined/null/value dance over
          CBZ.lockonMissileSeek, and every one of them has to remember that
          UNDEFINED means "the lock system is off, run your legacy acquire" and
          NULL means "the system is on and you have no red lock, fly straight."
          Get that inverted once and homing either never fires or never stops.

     So both are one function each, and adoption REPLACES the line the caller
     already wrote (BLOCK LAW rule 1). Every call also REGISTERS its site, so
     CBZ.ordnanceAudit() counts what the world actually wired rather than what a
     comment claims — and a site that registers is a site that ran.

     WHY BOMBS FALL STRAIGHT (BOMBS_DROP_STRAIGHT). Real ordnance keeps the
     aeroplane's velocity, and that IS what strategic.js modelled: from a 300 m
     release at its GRAV 14 the fall takes 6.55 s, so a 105 m/s bomber threw its
     bombs 688 m downrange and the crater arrived at 49 degrees off vertical —
     a glide-in, a kilometre ahead of where you were looking. The owner's law
     overrides the ballistics: a bomb belongs UNDER the bomber. The residual is
     not zero, and that is deliberate — at literal zero the store separates aft
     at the full airframe speed and after six frames it is 10 m behind the bay,
     which reads as a round EJECTED BACKWARD out of the tail rather than one
     that fell out. DROP_RESIDUAL 0.08 gives 55 m of downrange over that same
     6.55 s fall and an impact 5.2 degrees off vertical (was 48.9) — the first
     half-second still reads as "it left the bay", and everything after it is a
     vertical drop. THE RESIDUAL ONLY EVER REMOVES MOTION THAT IS NOT DOWNWARD:
     a DIVE is inherited in full (it pushes the store down, which is the
     direction the owner asked for), a CLIMB is scaled by the same residual so a
     zoom-climb release cannot toss a bomb upward first.

     WHY MISSILES HOME LIKE THE RPG (MIL_MISSILE_HOMING). systems/lockon.js has
     been the ONE targeting path since it shipped, and its own header names the
     two hooks. This block does not add a third: ordnanceSeek is a THIN wrapper
     that calls the CBZ.* exports live (never a cached local — childsafe.js
     wraps both of them, and a cached reference would silently outlive the wrap)
     and preserves the contract exactly. `legacy` is the caller's own pull-time
     acquire, run only on UNDEFINED, so a lock-off world is byte-identical.

     Flags: CBZ.CONFIG.BOMBS_DROP_STRAIGHT · CBZ.CONFIG.MIL_MISSILE_HOMING —
     one-line reverts, both defaulted here rather than in src/config.js.
  ========================================================================== */
  if (CBZ.CONFIG.BOMBS_DROP_STRAIGHT == null) CBZ.CONFIG.BOMBS_DROP_STRAIGHT = true;
  if (CBZ.CONFIG.MIL_MISSILE_HOMING == null) CBZ.CONFIG.MIL_MISSILE_HOMING = true;
  const DROP_RESIDUAL = 0.08;        // fraction of airframe velocity a released store keeps
  const DROP_EJECT = 1.5;            // m/s the bay physically pushes it down (was inline in strategic.js)
  function dropStraight() { return CBZ.CONFIG.BOMBS_DROP_STRAIGHT !== false; }
  function milHoming() { return CBZ.CONFIG.MIL_MISSILE_HOMING !== false; }

  // ---- the site registry. Sites declare themselves the first time they ask a
  // question; the audit reports them. Registering is idempotent by id.
  const ORD_SITES = [];
  function ordSite(id, cls) {
    for (let i = 0; i < ORD_SITES.length; i++) if (ORD_SITES[i].id === id) return ORD_SITES[i];
    const s = { id: String(id || "?"), cls: cls === "missile" ? "missile" : "bomb", calls: 0, homed: 0 };
    ORD_SITES.push(s);
    return s;
  }
  CBZ.ordnanceSite = function (id, cls) { return ordSite(id, cls); };

  // THE RELEASE VELOCITY. Replaces the {vx, vy, vz} triple a bomb-bay site
  // writes. `out` is a caller-owned scratch object (no allocation per release);
  // omit it and one is made. `craft` is any record carrying vx/vy/vz — the
  // flight model's real world velocity, so this always agrees with what the
  // airframe is doing.
  //   opts.eject   — m/s of downward bay kick (default DROP_EJECT)
  //   opts.residual— override the horizontal keep-fraction (guided kits want more)
  CBZ.ordnanceDropVel = function (id, craft, out, opts) {
    const s = ordSite(id, "bomb"); s.calls++;
    out = out || { vx: 0, vy: 0, vz: 0 };
    opts = opts || {};
    const ax = (craft && craft.vx) || 0, ay = (craft && craft.vy) || 0, az = (craft && craft.vz) || 0;
    const eject = opts.eject == null ? DROP_EJECT : +opts.eject;
    if (!dropStraight()) {                       // legacy ballistic release, byte-identical
      out.vx = ax; out.vy = ay - eject; out.vz = az;
      return out;
    }
    const k = opts.residual == null ? DROP_RESIDUAL : Math.max(0, Math.min(1, +opts.residual));
    out.vx = ax * k;
    out.vz = az * k;
    // a DIVE is kept whole (it is downward); a CLIMB is scaled by the residual
    out.vy = (ay < 0 ? ay : ay * k) - eject;
    return out;
  };

  // WHO THE MISSILE CHASES. One wrapper over systems/lockon.js, with the RPG's
  // exact three-state contract intact:
  //   undefined ⇒ the lock system is absent/disabled → run opts.legacy (the
  //               caller's own pull-time acquire); byte-identical old behaviour
  //   null      ⇒ system on, no RED lock → fly straight (owner: "no lock, no homing")
  //   function  ⇒ RED lock → proportional homing on a live seek getter
  // `hand` picks which of lockon's two twins to ask: "missile" (the pooled
  // military round, with .turnRate + a proximity fuse) or "rocket" (the RPG's
  // record shape). Both are read off CBZ every call so childsafe.js's wraps hold.
  CBZ.ordnanceSeek = function (id, opts) {
    const s = ordSite(id, "missile"); s.calls++;
    opts = opts || {};
    if (!milHoming()) return typeof opts.legacy === "function" ? opts.legacy() : null;
    const fn = opts.hand === "rocket" ? CBZ.lockonFireTarget : CBZ.lockonMissileSeek;
    let seek;
    if (typeof fn === "function") { try { seek = fn(); } catch (e) { seek = undefined; } }
    // RPG PARITY (owner: "missiles just like how homing rpg is"): a maintained
    // red lock is the best answer, but with NONE held (seek === null) the tube
    // grabs whatever the RPG would grab at trigger time — lockonFireTarget's
    // best-under-the-crosshair. Live-read so childsafe's wraps keep working.
    if (seek === null && opts.hand !== "rocket" && typeof CBZ.lockonFireTarget === "function") {
      try { const ft = CBZ.lockonFireTarget(); if (ft) seek = ft; } catch (e) {}
    }
    if (seek === undefined) return typeof opts.legacy === "function" ? opts.legacy() : null;
    if (seek) s.homed++;
    return seek || null;
  };

  // The DEFAULT channel: any launcher that calls cityFireMissile without naming
  // itself lands here (today that is city/modshop.js's fitted car launcher).
  // Declared at LOAD so the audit reports the world's real wiring before a shot
  // is fired — an audit you have to shoot to populate is a test, not a census.
  ordSite("aircraft:fire-missile", "missile");

  // RATCHET. bombSites/missileSites are how many release sites in the world have
  // adopted the shared law; bombsStraight/missilesHoming are how many of them the
  // live flags actually put on the owner's behaviour, so flipping a flag OFF is
  // visible in the number rather than hidden behind it. `unguidedResidual` is the
  // horizontal keep-fraction in force (1 = the old full-lead ballistic release).
  // bombSites and missileSites may only ever go UP.
  CBZ.ordnanceAudit = function () {
    let bombSites = 0, bombsStraight = 0, missileSites = 0, missilesHoming = 0;
    const sites = [];
    for (let i = 0; i < ORD_SITES.length; i++) {
      const s = ORD_SITES[i];
      if (s.cls === "missile") { missileSites++; if (milHoming()) missilesHoming++; }
      else { bombSites++; if (dropStraight()) bombsStraight++; }
      sites.push({ id: s.id, cls: s.cls, calls: s.calls, homed: s.homed });
    }
    return {
      bombSites: bombSites, bombsStraight: bombsStraight,
      missileSites: missileSites, missilesHoming: missilesHoming,
      unguidedResidual: dropStraight() ? DROP_RESIDUAL : 1,
      ejectMs: DROP_EJECT,
      lockon: typeof CBZ.lockonMissileSeek === "function",
      sites: sites,
    };
  };

  // ---- PUBLIC: player-fired missile (the F-22 / chopper salvo) --------------
  // Fire a REAL missile from (x,y,z) travelling along the direction (dx,dy,dz).
  // It reuses the exact gunship missile pool + trail + detonate(cityExplosion)
  // chain, so it flies, smokes, and blows on the first building / ground / actor
  // it reaches — identical FX to the military's rockets. opts.byPlayer (default
  // TRUE here, since the only caller is the player's aircraft) flags the blast as
  // the player's crime. Returns true if a missile actually launched (false when
  // the MAX_MISSILES pool is saturated — the cap is respected so a mashing player
  // can't flood the scene). City-gated; a no-op outside city mode.
  //
  // We have a DIR, not a target point, so we project a target far down the ray and
  // hand it to launchMissile — the updateMissiles loop then detonates it the
  // instant it strikes geometry/ground, well before that far point.
  CBZ.cityFireMissile = function (x, y, z, dx, dy, dz, opts) {
    if (!g || (g.mode !== "city" && !islesOn())) return false;
    opts = opts || {};
    // normalize the supplied direction (defend against a non-unit vector)
    let nx = dx || 0, ny = dy || 0, nz = dz || 0;
    let len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (len < 1e-5) return false;              // no direction → nothing to fire
    nx /= len; ny /= len; nz /= len;
    // a target FAR along the dir — launchMissile reads this point ONCE to set
    // the initial direction (nothing ever "arrives" at it); the round is ended
    // by geometry, the prox fuse, or the 3.2s self-destruct (≈480m at the
    // PACE V2 150 m/s, ≈150m legacy).
    const FAR = 900;
    const target = { x: x + nx * FAR, y: y + ny * FAR, z: z + nz * FAR };
    const byPlayer = opts.byPlayer !== false;  // default TRUE for the player entry
    // HOMING: if the player's aim ray is roughly on a live police gunship/jet,
    // lock it (proportional-nav-lite, same as the AI's missiles) — otherwise
    // this stays the old straight shot (a building/ground strike never homes).
    // LOCK-ON (systems/lockon.js) through the ONE ordnance law above, so the
    // jet, the helicopter, the tank and the rocket car all acquire by the same
    // sentence the RPG does. `opts.site` is the caller's one-word adoption: it
    // is what makes CBZ.ordnanceAudit() count THIS launcher instead of lumping
    // every player round under one anonymous entry. The legacy branch is this
    // module's own pull-time cone acquire, run only when the lock system is
    // absent/disabled — so a lock-off world is byte-identical.
    const seek = byPlayer
      ? CBZ.ordnanceSeek(opts.site || "aircraft:fire-missile", {
          legacy: function () { return pickPlayerLockSeek(x, y, z, nx, ny, nz); },
        })
      : null;
    const m = launchMissile(x, y, z, target, byPlayer, seek, opts.munition || MUNITION_BY_SITE[opts.site] || MUNITION_DEFAULT, {
      baseSpeed: opts.baseSpeed || 0,
      maxLife: opts.maxLife || 0,
      silent: !!opts.silent,
    });
    return !!m;                                // false ⇒ pool was at MAX_MISSILES
  };

  // ---- PUBLIC: a launcher truck's round at a place on the ground, on the SAME pool ----
  // It leaves along the tube it stood in (opts.dir), burns, coasts over the top and
  // comes down on the point (weapons/munitions.js path); whatever house stands in the
  // way of it is what it hits. detonate() stays the one owner of the blast.
  CBZ.cityFireMissileAt = function (x, y, z, target, opts) {
    if (!g || g.mode !== "city" || !target) return false;
    if (CBZ.CONFIG && CBZ.CONFIG.PATRIOT_V1 === false) return false;
    opts = opts || {};
    const tx = +target.x, tz = +target.z;
    if (!isFinite(tx) || !isFinite(tz)) return false;
    const ty = isFinite(+target.y) ? +target.y : 1.0;
    const dx = tx - x, dz = tz - z, dist = Math.hypot(dx, dz);
    if (dist < 8) return false;                 // never launch back into the truck
    const targetPoint = { x: tx, y: ty, z: tz }, type = opts.munition || MUNITION_BY_SITE[opts.site] || "pac3";
    // (without a tube to ask: forty-five degrees up, towards it)
    const d = opts.dir || { x: dx / dist * 0.72, y: 0.69, z: dz / dist * 0.72 };
    const m = launchMissile(x, y, z, targetPoint, opts.byPlayer !== false, null, type, { silent: true });
    if (!m) return false;
    m.dir.set(d.x, d.y, d.z).normalize();
    m.group.lookAt(x + m.dir.x, y + m.dir.y, z + m.dir.z);
    m.route = MU.path({ x: x, y: y, z: z }, m.dir, targetPoint, { burn: m.spec.burn, dive: opts.dive || 0.95 });
    m.site = opts.site || "armor:patriot-map";
    // THE OWNER NAMED THE CLOUD: "explode on impact with the beautiful rpg
    // cloud". So the warhead identity travels WITH the round and detonate()
    // spends the bus's rpg row, scaled up for the size of the thing that
    // arrived — not the heavy/missile row whose additive fireball whites out
    // the very building it just hit.
    m.fx = { kind: opts.fxKind || "rpg" };
    const site = ordSite(m.site, m.fx.kind); site.calls++;
    patriotStats.launches++;
    patriotStats.lastFlight = {
      from: { x: x, y: y, z: z }, to: { x: tx, y: ty, z: tz },
      distance: +dist.toFixed(1), length: +m.route.len.toFixed(1),
    };
    return true;
  };

  CBZ.cityPatriotMissileAudit = function () {
    let liveRoutes = 0, live = null;
    for (let i = 0; i < missiles.length; i++) {
      const m = missiles[i];
      if (!m || !m.route) continue;
      liveRoutes++;
      if (!live) {
        const q = m.route, p = m.group.position;
        live = { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
          progress: +q.u.toFixed(3), munition: m.type, burning: m.life < m.spec.burn };
      }
    }
    const st = MU.stats();
    return {
      launches: patriotStats.launches, impacts: patriotStats.impacts,
      liveRoutes: liveRoutes, smokePuffs: st.smoke, smokeCap: st.smokeCap,
      lastFlight: patriotStats.lastFlight, lastImpact: patriotStats.lastImpact,
      live: live, sharedPool: true, sharedDetonation: true,
    };
  };

  /* ==========================================================================
     LONG-RANGE ROUNDS ON THE SAME POOL: CBZ.cityCruiseMissile and
     CBZ.cityBallisticMissile.

     Same records (getMissile / freeMissile), same pooled bodies drawn by
     weapons/munitions.js, same smoke and flare clouds, same detonate(). What
     differs is only the flight, so updateMissiles hands a record with a
     `strat` block to stepStrat() instead of its tactical branch. No
     self-destruct clock: a cruise round flies until it reaches its target or
     the ground, and the obstacle picture comes from city/airspace.js (every
     building record in the world, far ones included) plus the ground oracle.

     CRUISE (type "tomahawk"):
       boost   only when launched from the ground: the booster can burns with
               a big flare and a thick white column, the round climbs out and
               pitches over toward its route; the can drops away, the wings
               and tail fins pop out
       cruise  ~245 m/s, held 30-60 m over whatever is under it and ahead of it
               (ground or rooftops, sampled along the heading), heading eased
               toward each waypoint with a visible bank in every turn; the
               engine shows only a small hot glow and a faint haze
       popup   ~2 km out it climbs to a few hundred metres over the target
       dive    it pushes over and comes down steeply onto the aim point; the
               contact point is wherever the last step meets a building box
               or the ground (a facade hit lands on the wall)
     BALLISTIC (type "iskander"): a scripted terminal leg only — it appears
       high up-range along the line from `from`, curves into a steep dive and
       arrives some 25 s later: glowing nose, a bright streak behind it and a
       thin grey wake that hangs in the air.

     Every live one is listed by CBZ.cityMissilesInAir() for cameras.
  ========================================================================== */
  const G_ACC = 9.81;
  const CRUISE_V = 245, CRUISE_AGL = 42, ROOF_CLEAR = 32;
  const BOOST_T = 10;
  let stratSeq = 0;
  function airspace() { return CBZ.airspace; }
  function groundY(x, z) {
    if (CBZ.floorAt) { const v = +CBZ.floorAt(x, z); if (isFinite(v)) return v; }
    return 0;
  }
  // tallest roof within r of (x, z): the airspace index (100 m cells, far
  // buildings included), else the live surface query, else nothing
  function roofY(x, z, r) {
    const AS = airspace();
    if (AS && AS.topNear) { try { return +AS.topNear(x, z, r) || 0; } catch (e) { return 0; } }
    return roofTopAt(x, z);
  }
  // segment (x0 + d t, t in 0..1) against an oriented building box: entry t
  // and the entry face's world normal, or null
  const _sb = { t: 0, nx: 0, ny: 0, nz: 0 };
  function segRecord(r, x0, y0, z0, dx, dy, dz) {
    const co = r.co != null ? r.co : 1, si = r.si || 0;
    const rx = x0 - r.cx, rz = z0 - r.cz;
    const lx = rx * co - rz * si, lz = rx * si + rz * co, ldx = dx * co - dz * si, ldz = dx * si + dz * co;
    _sl.t0 = 0; _sl.t1 = 1; _sl.ax = 0; _sl.ay = 0; _sl.az = 0;
    if (!slab(lx, ldx, -r.hw, r.hw, 0) || !slab(y0, dy, r.y0, r.y1, 1) || !slab(lz, ldz, -r.hd, r.hd, 2)) return null;
    if (!_sl.ax && !_sl.ay && !_sl.az) return null;   // started inside: not an entry
    _sb.t = _sl.t0; _sb.ny = _sl.ay;
    _sb.nx = _sl.ax * co + _sl.az * si; _sb.nz = -_sl.ax * si + _sl.az * co;
    return _sb;
  }
  const _sl = { t0: 0, t1: 1, ax: 0, ay: 0, az: 0 };
  function slab(o, d, lo, hi, axis) {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    let a = (lo - o) / d, b = (hi - o) / d, n = -1;
    if (a > b) { const q = a; a = b; b = q; n = 1; }
    if (a > _sl.t0) { _sl.t0 = a; _sl.ax = axis === 0 ? n : 0; _sl.ay = axis === 1 ? n : 0; _sl.az = axis === 2 ? n : 0; }
    if (b < _sl.t1) _sl.t1 = b;
    return _sl.t0 <= _sl.t1;
  }
  // the first building or the ground the segment meets. Buildings are the
  // airspace index's records (every shell in the world, near or far) tested
  // as their real boxes, so a facade hit lands ON the wall; the index's own
  // sweep adds the live structures it knows (bridges, cranes, towers).
  const _hitTmp = { x: 0, y: 0, z: 0 }, _recs = [];
  function sweepStep(x0, y0, z0, x1, y1, z1) {
    let best = null;
    const AS = airspace();
    if (AS && AS.recordsAt) {
      const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz);
      let rs = null;
      try { rs = AS.recordsAt(x1, null, z1, len + 1, _recs); } catch (e) { rs = null; }
      if (rs) for (let i = 0; i < rs.length; i++) {
        const r = rs[i];
        if ((r.built && r.built.gone) || (r.lot && r.lot.demolished)) continue;
        if (Math.min(y0, y1) > r.y1) continue;
        const q = segRecord(r, x0, y0, z0, dx, dy, dz);
        if (!q || (best && q.t >= best.t)) continue;
        best = { t: q.t, x: x0 + dx * q.t, y: y0 + dy * q.t, z: z0 + dz * q.t, normal: { x: q.nx, y: q.ny, z: q.nz }, lot: r.lot || null, building: true };
      }
      if (AS.sweep) {
        let h = null;
        try { h = AS.sweep(x0, y0, z0, x1, y1, z1, 0.3, { records: false }); } catch (e) { h = null; }
        if (h && (!best || h.t < best.t)) best = { t: h.t, x: h.x, y: h.y, z: h.z, normal: { x: h.nx, y: h.ny, z: h.nz }, lot: h.lot || null, building: true };
      }
    } else {
      // no index loaded: the live colliders, sampled along the step
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), n = Math.min(40, Math.ceil(len / 0.8));
      for (let s = 1; s <= n; s++) {
        const k = s / n;
        _hitTmp.x = x0 + (x1 - x0) * k; _hitTmp.y = y0 + (y1 - y0) * k; _hitTmp.z = z0 + (z1 - z0) * k;
        if (hitsBlocker(_hitTmp)) { best = { t: k, x: _hitTmp.x, y: _hitTmp.y, z: _hitTmp.z, normal: null, lot: null, building: true }; break; }
      }
    }
    // the ground: where height-above-ground changes sign along the step
    const a0 = y0 - groundY(x0, z0), a1 = y1 - groundY(x1, z1);
    if (a1 <= 0.3 && (!best || best.t > 0)) {
      const t = a0 > 0.3 ? Math.max(0, Math.min(1, (a0 - 0.3) / (a0 - a1))) : 0;
      if (!best || t < best.t) {
        const gx = x0 + (x1 - x0) * t, gz = z0 + (z1 - z0) * t;
        best = { t: t, x: gx, y: groundY(gx, gz) + 0.4, z: gz, normal: { x: 0, y: 1, z: 0 }, lot: null, building: false };
      }
    }
    return best;
  }
  // closest approach of the step to the aim point (a target in mid-air, or
  // one inside a box the index does not know about, still gets its hit)
  function nearAim(x0, y0, z0, x1, y1, z1, tx, ty, tz, rad) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L2 = dx * dx + dy * dy + dz * dz;
    let t = L2 > 1e-9 ? ((tx - x0) * dx + (ty - y0) * dy + (tz - z0) * dz) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = x0 + dx * t, cy = y0 + dy * t, cz = z0 + dz * t;
    if ((cx - tx) * (cx - tx) + (cy - ty) * (cy - ty) + (cz - tz) * (cz - tz) > rad * rad) return null;
    return { t: t, x: cx, y: cy, z: cz, normal: null, lot: null, building: false };
  }

  // put the right pooled body on a record (the same swap launchMissile makes)
  function dressRecord(m, type) {
    if (m.type !== type) {
      if (m.body) MU.release(m.body);
      m.body = MU.acquire(type); m.type = type; m.spec = MU.spec(type);
      m.group.add(m.body);
    }
    const u = m.body.userData;
    if (u.booster) { u.booster.visible = false; }
    if (u.wings) u.wings.scale.set(1, 1, 1);
    if (u.sheath) u.sheath.visible = false;
    if (u.streak) u.streak.visible = false;
    m.body.rotation.set(0, 0, 0);
  }
  function newHandle(kind, type) {
    return { id: ++stratSeq, kind: kind, type: type, alive: true, launched: false, phase: "pending",
      x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, speed: 0, impact: null };
  }
  function writeHandle(m) {
    const h = m.strat.handle, p = m.group.position;
    h.x = p.x; h.y = p.y; h.z = p.z; h.dx = m.dir.x; h.dy = m.dir.y; h.dz = m.dir.z;
    h.speed = m.speed; h.phase = m.strat.phase; h.launched = m.strat.launched;
  }
  function stratEnd(m) {
    const S = m.strat, u = m.body && m.body.userData;
    if (u && u.booster && u.booster.parent !== m.body) {
      if (u.booster.parent) u.booster.parent.remove(u.booster);
      u.booster.visible = false; u.booster.position.set(0, 0, 0); u.booster.rotation.set(0, 0, 0);
      m.body.add(u.booster);
    }
    if (u && u.sheath) u.sheath.visible = false;
    if (u && u.streak) u.streak.visible = false;
    if (m.body) m.body.rotation.set(0, 0, 0);
    if (S && S.handle && S.handle.alive) { S.handle.alive = false; if (S.handle.phase !== "impact") S.handle.phase = "gone"; }
  }
  function stratImpact(m, hit) {
    const S = m.strat, h = S.handle;
    h.alive = false; h.phase = "impact";
    h.impact = { x: hit.x, y: hit.y, z: hit.z, building: !!hit.building, t: +S.t.toFixed(2),
      speed: +m.speed.toFixed(1), dive: +(Math.asin(Math.max(-1, Math.min(1, -m.dir.y))) * 180 / Math.PI).toFixed(1) };
    if (typeof S.onImpact === "function") { try { S.onImpact(h.impact, h); } catch (e) {} }
  }

  // ---- the cruise round, one step ----------------------------------------
  function smooth01(a, b, x) { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); }
  function stepCruise(m, dt, r) {
    const S = m.strat, p = m.group.position, sp = m.spec, u = m.body.userData;
    const px = p.x, py = p.y, pz = p.z;
    // where it is heading: the current waypoint, the target once they are flown
    let ax = S.tx, az = S.tz;
    while (S.wi < S.route.length) {
      const w = S.route[S.wi];
      if (Math.hypot(w.x - px, w.z - pz) < 260) { S.wi++; continue; }
      ax = w.x; az = w.z; break;
    }
    const rng = Math.hypot(S.tx - px, S.tz - pz);
    if (S.phase === "boost" && S.t >= S.boostT) {
      // burnout: the can drops away, the engine lights, the wings come out
      S.phase = "cruise"; S.sepT = S.t;
      MU.flareOff(m.flare, 2); m.trail.on = false;
      const bo = u.booster;
      if (bo && r) {
        m.group.updateMatrixWorld(true);
        r.attach(bo);
        S.boV.x = m.dir.x * m.speed * 0.82; S.boV.y = m.dir.y * m.speed * 0.82 - 2; S.boV.z = m.dir.z * m.speed * 0.82;
        S.boT = 0;
      }
    }
    if (S.phase === "cruise" && rng <= S.popR) S.phase = "popup";
    // ---- heading: eased toward the aim point, the bank follows the turn
    const toAim = Math.atan2(S.phase === "cruise" || S.phase === "boost" ? ax - px : S.tx - px, S.phase === "cruise" || S.phase === "boost" ? az - pz : S.tz - pz);
    const err = angleDelta(S.psi, toAim);
    const turnMax = S.phase === "dive" ? 1.1 : 0.13;
    const rate = Math.max(-turnMax, Math.min(turnMax, err * (S.phase === "dive" ? 3 : 0.7)));
    S.psi += rate * dt;
    const bankWant = S.phase === "boost" ? 0 : Math.max(-1.05, Math.min(1.05, Math.atan(S.v * rate / G_ACC)));
    S.bank += (bankWant - S.bank) * Math.min(1, dt * 2.2);
    // ---- pitch: the phase's flight-path angle, eased at a pitch rate
    let gWant = S.gam, gRate = 0.3;
    if (S.phase === "boost") {
      const k = S.t / S.boostT;
      S.v = 22 + (CRUISE_V - 22) * (1 - Math.pow(1 - Math.min(1, k), 1.7));
      gWant = (80 - 74 * smooth01(0.06, 0.8, k)) * Math.PI / 180;
      gRate = 1.2;
    } else if (S.phase === "cruise") {
      S.v += (CRUISE_V - S.v) * Math.min(1, dt * 0.6);
      // the height to hold: AGL over the ground here, roof clearance over
      // every roof ahead, ramped so it climbs before it gets there
      const hx = Math.sin(S.psi), hz = Math.cos(S.psi);
      let need = groundY(px, pz) + CRUISE_AGL;
      const ramp = Math.tan(9 * Math.PI / 180);
      for (let k = 0; k <= 16; k++) {
        const d = k * 75, sx = px + hx * d, sz = pz + hz * d;
        const top = Math.max(groundY(sx, sz) + CRUISE_AGL, roofY(sx, sz, 30) + ROOF_CLEAR);
        const req = top - d * ramp;
        if (req > need) need = req;
      }
      S.hold = need;
      gWant = Math.max(-0.15, Math.min(0.28, (need - py) * 0.035));
      gRate = 0.22;
    } else if (S.phase === "popup") {
      // climb hard, level off at the top, and push over once the target is
      // well below the nose: that is what makes the last leg a steep dive
      S.v += (CRUISE_V - 12 - S.v) * Math.min(1, dt * 0.6);
      if (py > S.apex) S.apex = py;
      const lam = Math.atan2(py - S.ty, Math.max(1, rng));
      if (py >= S.apexY - 50) S.top = true;
      gWant = S.top ? 0 : S.climb; gRate = 0.3;
      if (lam >= S.trigger) S.phase = "dive";
    }
    if (S.phase === "dive") {
      S.v += (275 - S.v) * Math.min(1, dt * 0.5);
      if (py > S.apex) S.apex = py;
      // pitch rate follows the sight-line's rate (x4) plus a little pursuit:
      // the round curves onto the aim point instead of chasing it past
      const lam = Math.atan2(S.ty - py, Math.max(0.5, rng));
      const lamDot = S.lamPrev == null || dt <= 0 ? 0 : (lam - S.lamPrev) / dt;
      S.lamPrev = lam;
      // the terminal pull is several g (a hard bunt onto a roof or a wall, not
      // a glide): with a 0.45 rad/s limit the round pushed over too late and
      // sailed ~60 m over its target into the street
      const gd = Math.max(-1.4, Math.min(1.4, 4 * lamDot + 2.2 * (lam - S.gam)));
      S.gam += gd * dt;
    } else {
      S.gam += Math.max(-gRate * dt, Math.min(gRate * dt, gWant - S.gam));
    }
    // ---- move
    const cg = Math.cos(S.gam);
    m.dir.set(Math.sin(S.psi) * cg, Math.sin(S.gam), Math.cos(S.psi) * cg);
    const step = S.v * dt;
    const nx = px + m.dir.x * step, ny = py + m.dir.y * step, nz = pz + m.dir.z * step;
    m.speed = S.v;
    // ---- contact along the step: a building, the ground, the aim point
    let hit = sweepStep(px, py, pz, nx, ny, nz);
    if (!hit && S.phase === "dive") hit = nearAim(px, py, pz, nx, ny, nz, S.tx, S.ty, S.tz, 3);
    if (hit) {
      p.set(hit.x, hit.y, hit.z);
      hit.dirx = m.dir.x; hit.dirz = m.dir.z; hit.by = S.by;
      return hit;
    }
    p.set(nx, ny, nz);
    m.group.lookAt(nx + m.dir.x, ny + m.dir.y, nz + m.dir.z);
    m.group.rotateZ(-S.bank);
    // ---- the parts: wings and tail fins out after the can goes
    if (u.wings) {
      const k = S.phase === "boost" ? 0 : Math.max(0, Math.min(1, (S.t - S.sepT - 0.2) / 0.8));
      const e = 0.12 + 0.88 * (1 - (1 - k) * (1 - k));
      u.wings.scale.set(e, e, 1);
    }
    // ---- exhaust
    const half = sp.L / 2;
    if (S.phase === "boost") {
      const bl = sp.boosterL || 0.7;
      const tx = nx - m.dir.x * (half + bl), ty = ny - m.dir.y * (half + bl), tz = nz - m.dir.z * (half + bl);
      MU.motorFlare(m.flare, tx, ty, tz, m.dir.x, m.dir.y, m.dir.z, 3.4);
      MU.trail(m.trail, tx, ty, tz, m.dir.x, m.dir.y, m.dir.z, sp.boost, S.v);
    } else {
      // the turbofan: a small hot glow in the nozzle and a faint haze
      const tx = nx - m.dir.x * half, ty = ny - m.dir.y * half, tz = nz - m.dir.z * half;
      const on = Math.min(1, Math.max(0, (S.t - S.sepT - 0.6) / 1.2));
      const fl = 0.85 + MU.rand() * 0.3;
      MU.setFlare(m.flare, tx, ty, tz, 0.5 * fl * on, 0.7 * on, 1, 0.66, 0.36);
      MU.setFlare(m.flare + 1, tx - m.dir.x * 0.5, ty - m.dir.y * 0.5, tz - m.dir.z * 0.5, 1.3 * fl * on, 0.16 * on, 1, 0.42, 0.14);
      if (on > 0.5) MU.trail(m.trail, tx, ty, tz, m.dir.x, m.dir.y, m.dir.z, sp.haze, S.v);
    }
    // ---- the spent can, falling away tumbling
    const bo = u.booster;
    if (bo && bo.parent && bo.parent !== m.body && bo.visible) {
      S.boT += dt;
      const V = S.boV, dg = Math.max(0, 1 - 0.35 * dt);
      V.x *= dg; V.z *= dg; V.y = V.y * dg - G_ACC * dt;
      bo.position.x += V.x * dt; bo.position.y += V.y * dt; bo.position.z += V.z * dt;
      bo.rotateX(dt * 2.6); bo.rotateY(dt * 0.9);
      if (S.boT < 1.6 && MU.rand() < 0.5) {
        MU.smoke(bo.position.x, bo.position.y, bo.position.z, 0, 0.4, 0, 0.8, 4.5, 3.5, 0.32, 0.9, 0.9, 0.88);
      }
      if (S.boT > 8 || bo.position.y < groundY(bo.position.x, bo.position.z)) bo.visible = false;
    }
    return null;
  }

  // ---- the ballistic body, one step --------------------------------------
  function bez(q, u, o) {
    const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
    o.x = a * q[0].x + b * q[1].x + c * q[2].x + d * q[3].x;
    o.y = a * q[0].y + b * q[1].y + c * q[2].y + d * q[3].y;
    o.z = a * q[0].z + b * q[1].z + c * q[2].z + d * q[3].z;
    return o;
  }
  const _bp = { x: 0, y: 0, z: 0 }, _bq = { x: 0, y: 0, z: 0 };
  function stepBallistic(m, dt) {
    const S = m.strat, p = m.group.position, sp = m.spec, u = m.body.userData;
    const px = p.x, py = p.y, pz = p.z;
    // speed: fastest up high, a little slower by the time it reaches the city
    const hk = Math.max(0, Math.min(1, py / S.h0));
    S.v = S.vLo + (S.vHi - S.vLo) * hk;
    S.s += S.v * dt;
    // arc length -> curve parameter (the table is monotonic; walk forward)
    const T = S.tab, n = T.length - 1;
    while (S.k < n && T[S.k + 1] < S.s) S.k++;
    let uu = 1;
    if (S.k < n) { const a = T[S.k], b = T[S.k + 1]; uu = (S.k + (b > a ? (S.s - a) / (b - a) : 0)) / n; }
    bez(S.q, Math.min(1, uu), _bp);
    bez(S.q, Math.min(1, uu + 0.002), _bq);
    let dx = _bq.x - _bp.x, dy = _bq.y - _bp.y, dz = _bq.z - _bp.z;
    const dl = Math.hypot(dx, dy, dz);
    if (dl > 1e-6) { dx /= dl; dy /= dl; dz /= dl; m.dir.set(dx, dy, dz); }
    m.speed = S.v;
    S.phase = _bp.y > 12000 ? "reentry" : "terminal";
    let hit = sweepStep(px, py, pz, _bp.x, _bp.y, _bp.z);
    if (!hit && S.s >= S.len) hit = { t: 1, x: S.tx, y: S.ty, z: S.tz, normal: null, lot: null, building: false };
    if (hit) {
      p.set(hit.x, hit.y, hit.z);
      hit.dirx = m.dir.x; hit.dirz = m.dir.z; hit.by = S.by;
      return hit;
    }
    p.set(_bp.x, _bp.y, _bp.z);
    m.group.lookAt(_bp.x + m.dir.x, _bp.y + m.dir.y, _bp.z + m.dir.z);
    // ---- the heat: a glowing shell on the nose, a white-hot point at the
    // tip, a streak of glowing wake, and a grey trail low down. Far away the
    // glow keeps a minimum on-screen size, as a bright point does.
    const cam = CBZ.camera;
    const cd = cam ? Math.hypot(cam.position.x - _bp.x, cam.position.y - _bp.y, cam.position.z - _bp.z) : 1000;
    const far = Math.max(1, cd / 900);
    const fl = 0.85 + MU.rand() * 0.3;
    const half = sp.L / 2;
    if (u.sheath) { u.sheath.visible = true; const s = 1 + 0.06 * (MU.rand() - 0.5); u.sheath.scale.set(s, s, 1); }
    if (u.streak) {
      u.streak.visible = true;
      // a short glowing tail, not a bar: by day the plasma behind a Mach 6
      // body is a few tens of metres of shimmer, the smoke tube does the rest
      const len = Math.max(14, Math.min(60, S.v * 0.022));
      // additive light on a daylight sky reads as a white bar whatever its
      // strength: the plasma tail is a night sight (shared material)
      const sh = CBZ.sunHeight != null ? CBZ.sunHeight : 0.5;
      u.streak.material.opacity = 0.025 + 0.3 * (1 - Math.max(0, Math.min(1, 0.5 + 2.2 * sh)));
      u.streak.scale.set(fl * (0.9 + 0.3 * (far - 1) / far), fl * (0.9 + 0.3 * (far - 1) / far), len);
    }
    const nx = _bp.x + m.dir.x * (half + 0.4), ny = _bp.y + m.dir.y * (half + 0.4), nz = _bp.z + m.dir.z * (half + 0.4);
    MU.setFlare(m.flare, nx, ny, nz, sp.flare * fl * Math.min(far, 8), 1, 1, 0.93, 0.8);
    MU.setFlare(m.flare + 1, _bp.x, _bp.y, _bp.z, sp.flare * 1.5 * fl * Math.min(far, 6), 0.3, 1, 0.5, 0.18);
    if (_bp.y < 16000) {
      const tx = _bp.x - m.dir.x * (half + 30), ty = _bp.y - m.dir.y * (half + 30), tz = _bp.z - m.dir.z * (half + 30);
      MU.trail(m.trail, tx, ty, tz, m.dir.x, m.dir.y, m.dir.z, sp.wake, S.v);
    }
    return null;
  }

  function stepStrat(m, dt, r) {
    const S = m.strat;
    if (!S.launched) {
      S.delay -= dt;
      if (S.delay > 0) return null;
      stratLaunch(m, r);
      if (!m.live || !m.strat) return null;
    }
    S.t += dt;
    m.life += dt;
    const hit = S.kind === "ballistic" ? stepBallistic(m, dt) : stepCruise(m, dt, r);
    if (!hit && S.t > S.maxT) {
      // out of fuel / lost: it comes down where it is
      const p = m.group.position;
      return { t: 1, x: p.x, y: Math.max(p.y, groundY(p.x, p.z) + 0.4), z: p.z, normal: null, lot: null, building: false,
        dirx: m.dir.x, dirz: m.dir.z, by: S.by };
    }
    if (!hit) writeHandle(m);
    return hit;
  }

  function stratLaunch(m, r) {
    const S = m.strat, p = m.group.position, u = m.body.userData;
    S.launched = true; S.t = 0;
    m.life = 0; m.trail.on = false;
    if (S.kind === "ballistic") {
      bez(S.q, 0, _bp);
      p.set(_bp.x, _bp.y, _bp.z);
      bez(S.q, 0.002, _bq);
      m.dir.set(_bq.x - _bp.x, _bq.y - _bp.y, _bq.z - _bp.z).normalize();
      S.phase = "reentry";
    } else {
      p.set(S.fx, S.fy, S.fz);
      const ground = groundY(S.fx, S.fz);
      const aim = S.route.length ? S.route[0] : { x: S.tx, z: S.tz };
      S.psi = S.heading != null ? S.heading : Math.atan2(aim.x - S.fx, aim.z - S.fz);
      if (S.fy - ground > 15) {
        S.phase = "cruise"; S.boostT = 0; S.sepT = -10; S.v = CRUISE_V; S.gam = 0;
        if (u.wings) u.wings.scale.set(1, 1, 1);
      } else {
        S.phase = "boost"; S.boostT = BOOST_T; S.sepT = 1e9; S.v = 22; S.gam = 80 * Math.PI / 180;
        p.y = Math.max(S.fy, ground + 1.5);
        if (u.booster) u.booster.visible = true;
        if (u.wings) u.wings.scale.set(0.12, 0.12, 1);
        MU.launchSound(S.fx, S.fy, S.fz);
      }
      const cg = Math.cos(S.gam);
      m.dir.set(Math.sin(S.psi) * cg, Math.sin(S.gam), Math.cos(S.psi) * cg);
    }
    m.speed = S.v || 0;
    m.group.lookAt(p.x + m.dir.x, p.y + m.dir.y, p.z + m.dir.z);
    if (r) r.add(m.group);
    writeHandle(m);
  }

  function stratRecord(kind, type, opts) {
    if (!g || g.mode !== "city") return null;
    const r = root(); if (!r) return null;
    if (!MU.spec(type)) return null;
    const m = getMissile(true); if (!m) return null;
    dressRecord(m, type);
    m.byPlayer = !!opts.byPlayer; m.seek = null; m.route = null; m.site = opts.site || ("strike:" + kind);
    m.fx = opts.fxKind ? { kind: opts.fxKind } : null;
    m.life = 0; m.speed = 0; m.out = false; m.trail.on = false;
    const h = newHandle(kind, type);
    m.strat = {
      kind: kind, handle: h, phase: "pending", launched: false, t: 0,
      delay: Math.max(0, +opts.delay || 0), by: opts.by != null ? opts.by : (opts.byPlayer ? "player" : null),
      onImpact: opts.onImpact || null, maxT: 900,
      tx: 0, ty: 0, tz: 0, v: 0,
    };
    h.abort = function () { if (m.strat && m.strat.handle === h) { freeMissile(m); const i = missiles.indexOf(m); if (i >= 0) missiles.splice(i, 1); } };
    ordSite(m.site, "missile").calls++;
    return m;
  }

  // CBZ.cityCruiseMissile({ from:{x,y,z}, target:{x,y,z}, type:"tomahawk",
  //   delay, byPlayer, by, onImpact, via:[{x,z},...], heading })
  // → a handle { id, alive, phase, x, y, z, dx, dy, dz, speed, impact, abort() }
  CBZ.cityCruiseMissile = function (opts) {
    opts = opts || {};
    const f = opts.from, t = opts.target;
    if (!f || !t || !isFinite(+f.x) || !isFinite(+f.z) || !isFinite(+t.x) || !isFinite(+t.z)) return null;
    const type = opts.type && MU.spec(opts.type) ? opts.type : "tomahawk";
    const m = stratRecord("cruise", type, opts);
    if (!m) return null;
    const S = m.strat;
    S.fx = +f.x; S.fz = +f.z; S.fy = isFinite(+f.y) ? +f.y : groundY(S.fx, S.fz);
    S.tx = +t.x; S.tz = +t.z; S.ty = isFinite(+t.y) ? +t.y : groundY(S.tx, S.tz) + 1;
    S.heading = isFinite(+opts.heading) ? +opts.heading : null;
    S.psi = 0; S.gam = 0; S.bank = 0; S.wi = 0; S.sepT = -10; S.boostT = 0; S.hold = 0; S.apex = -1e9;
    S.boV = { x: 0, y: 0, z: 0 }; S.boT = 0;
    const dist = Math.hypot(S.tx - S.fx, S.tz - S.fz);
    // the route: the caller's waypoints, or one gentle dogleg on a long leg
    // (alternating sides through a salvo) so the run in reads as flown
    S.route = [];
    if (Array.isArray(opts.via)) {
      for (const w of opts.via) if (w && isFinite(+w.x) && isFinite(+w.z)) S.route.push({ x: +w.x, z: +w.z });
    } else if (dist > 3000) {
      const ux = (S.tx - S.fx) / dist, uz = (S.tz - S.fz) / dist, side = (stratSeq & 1) ? 1 : -1;
      const off = Math.min(900, dist * 0.08) * side, at = 0.3;
      S.route.push({ x: S.fx + ux * dist * at - uz * off, z: S.fz + uz * dist * at + ux * off });
    }
    // the terminal manoeuvre: start ~1.8 km out, top out ~300 m over the aim
    // point, push over when it is ~38 degrees below the nose
    S.popR = Math.max(700, Math.min(1800, dist * 0.45));
    S.apexY = Math.max(S.ty, groundY(S.tx, S.tz)) + Math.max(160, Math.min(310, S.popR * 0.17));
    S.climb = 21 * Math.PI / 180;
    S.trigger = 34 * Math.PI / 180;
    S.top = false; S.lamPrev = null;
    writeHandle(m);
    if (missiles.indexOf(m) < 0) missiles.push(m);
    return m.strat.handle;
  };

  // CBZ.cityBallisticMissile({ target:{x,y,z}, from:{x,z}, type:"iskander",
  //   delay, byPlayer, by, onImpact }) → a handle (as above)
  CBZ.cityBallisticMissile = function (opts) {
    opts = opts || {};
    const t = opts.target;
    if (!t || !isFinite(+t.x) || !isFinite(+t.z)) return null;
    const type = opts.type && MU.spec(opts.type) ? opts.type : "iskander";
    const m = stratRecord("ballistic", type, opts);
    if (!m) return null;
    const S = m.strat;
    S.tx = +t.x; S.tz = +t.z; S.ty = isFinite(+t.y) ? +t.y : groundY(S.tx, S.tz) + 0.5;
    // up-range: toward the launcher (`from`), default from the west
    const f = opts.from || { x: S.tx - 60000, z: S.tz };
    let ux = (+f.x || 0) - S.tx, uz = (+f.z || 0) - S.tz;
    const fd = Math.hypot(ux, uz);
    if (fd < 1) { ux = -1; uz = 0; } else { ux /= fd; uz /= fd; }
    const D0 = fd > 1 ? Math.min(36000, fd * 0.85) : 36000, H0 = 26000;
    const P0 = { x: S.tx + ux * D0, y: S.ty + H0, z: S.tz + uz * D0 };
    const P3 = { x: S.tx, y: S.ty, z: S.tz };
    const chord = Math.hypot(D0, H0);
    const g0 = 32 * Math.PI / 180, g3 = 80 * Math.PI / 180;
    const P1 = { x: P0.x - ux * Math.cos(g0) * chord * 0.34, y: P0.y - Math.sin(g0) * chord * 0.34, z: P0.z - uz * Math.cos(g0) * chord * 0.34 };
    const P2 = { x: P3.x + ux * Math.cos(g3) * chord * 0.42, y: P3.y + Math.sin(g3) * chord * 0.42, z: P3.z + uz * Math.cos(g3) * chord * 0.42 };
    S.q = [P0, P1, P2, P3];
    const N = 240, tab = new Float32Array(N + 1);
    let L = 0;
    bez(S.q, 0, _bp);
    let lx = _bp.x, ly = _bp.y, lz = _bp.z;
    for (let i = 1; i <= N; i++) { bez(S.q, i / N, _bp); L += Math.hypot(_bp.x - lx, _bp.y - ly, _bp.z - lz); tab[i] = L; lx = _bp.x; ly = _bp.y; lz = _bp.z; }
    S.tab = tab; S.len = L; S.s = 0; S.k = 0;
    S.h0 = H0; S.vHi = 2050; S.vLo = 1750; S.v = S.vHi;
    S.maxT = 120;
    writeHandle(m);
    if (missiles.indexOf(m) < 0) missiles.push(m);
    return m.strat.handle;
  };

  // THE CAMERA CONTRACT: every long-range round in the air, in launch order.
  CBZ.cityMissilesInAir = function () {
    const out = [];
    for (let i = 0; i < missiles.length; i++) {
      const m = missiles[i];
      if (!m.live || !m.strat || !m.strat.launched) continue;
      const p = m.group.position, S = m.strat;
      out.push({ id: S.handle.id, x: p.x, y: p.y, z: p.z, dx: m.dir.x, dy: m.dir.y, dz: m.dir.z,
        alive: true, phase: S.phase, type: m.type, kind: S.kind, speed: m.speed,
        agl: p.y - groundY(p.x, p.z), hold: S.hold || 0, bank: S.bank || 0 });
    }
    return out;
  };

  // ---- PUBLIC: missile/blast tuning (so a player salvo reads punchy) --------
  // Read-only-ish knobs the player aircraft can consult. MISSILE_SPD/MAX_MISSILES
  // are the shared pool's tunables; the blast power/radius mirror detonate()'s
  // airstrike call so the FLIGHT agent can size its own UI/recoil to the hit.
  CBZ.cityMissileTuning = {
    get speed() { return missileSpd(); },   // live: honours AIR_MISSILE_PACE_V2
    maxLive: MAX_MISSILES,
    blastPower: 3.0,
    blastRadius: 16,
    // how many missiles are live right now (a caller can pace its fire-rate)
    liveCount() { return missiles.length; },
  };

  // proportional-nav-LITE turn rate: enough to run down a target flying
  // straight, not enough to out-turn a player who breaks hard (banks +
  // changes altitude). A fixed-wing-style cap — generous early in flight
  // (the missile is fast and the geometry forgives it), tightened by a
  // short "seeker arm" delay so a missile can't snap-track the instant it
  // leaves the rail (a real seeker has to acquire first).
  const HOMING_TURN_RATE = 1.8;     // rad/s
  const HOMING_ARM_T     = 0.35;    // s before the seeker starts steering
  // the aircraft a missile is after: "you", or his record; null when it is after something on the ground
  function airTarget(m, tp) {
    if (!m.byPlayer) { const P = player(), c = P && P._aircraft; return c && !c.destroyed && !c.onGround ? "you" : null; }
    if (!tp) return m.last || null;
    let best = null, bd = 144; const near = function (q) { if (!q || q.downed || !q.pos) return; const d = (q.pos.x - tp.x) * (q.pos.x - tp.x) + (q.pos.y - tp.y) * (q.pos.y - tp.y) + (q.pos.z - tp.z) * (q.pos.z - tp.z); if (d < bd) { bd = d; best = q; } };
    for (let i = 0; i < jets.length; i++) near(jets[i]);
    return (m.last = best);
  }
  // going over your head: once, when it is as near as it will come
  function flyBy(m, p) {
    const c = CBZ.camera; if (!c || m.heard || m.life < 0.6) return;
    const d = Math.hypot(c.position.x - p.x, c.position.y - p.y, c.position.z - p.z), was = m.camD;
    m.camD = d; if (was == null || d <= was) return;
    m.heard = true; if (was < 170 && CBZ.sfx) CBZ.sfx("missile_launch", { dist: was * 0.6, delay: was / 343, ghost: true, pitch: 0.62, volume: 0.7 });
  }
  function updateMissiles(dt, r, guestOnly) {
    // Resolve targets once per update, not once per swept fuse sample.
    const remotes = missiles.length ? airbornePilots() : null;
    for (let i = missiles.length - 1; i >= 0; i--) {
      const m = missiles[i];
      if (!m.live) { missiles.splice(i, 1); continue; }
      if (guestOnly && !m.byPlayer) { freeMissile(m); missiles.splice(i, 1); continue; }
      // the long-range rounds fly their own profile (stepStrat below); the
      // pool, the records and detonate() are the same
      if (m.strat) {
        const hit = stepStrat(m, dt, r);
        if (hit) {
          detonate(hit.x, hit.y, hit.z, m.byPlayer, m.fx, m.type, hit);
          stratImpact(m, hit);
          freeMissile(m); missiles.splice(i, 1);
        }
        continue;
      }
      const p = m.group.position;
      const sp = m.spec, half = sp.L / 2;
      const curSpd = m.spd > 0 ? m.spd : missileSpd();
      const seekerAlive = m.type === "aam" || m.life < (sp.burn + 1.4);
      // ---- HOMING: proportional-nav-lite. Only re-aims if the launcher gave
      // us a live `seek` getter and the seeker still has flight energy.
      if (!m.route && m.seek && m.life > HOMING_ARM_T && seekerAlive && CBZ.aeroPhysics) {
        let tp = m.seek();
        // at another aircraft it follows what it can see, turns as fast as it can and no
        // faster, and takes a flare for an engine (city/airfight.js)
        const who = m.type === "aam" && CBZ.airFight ? airTarget(m, tp) : null;
        if (who) {
          tp = CBZ.airFight.seeker(m, who, tp); if (CBZ.airFight.spent(m)) m.spent = true;
          if (tp) { const nd = CBZ.aeroPhysics.homingSteer(m.dir, tp.x - p.x, tp.y - p.y, tp.z - p.z, CBZ.airFight.rate(m), dt); m.dir.set(nd.x, nd.y, nd.z); m.group.lookAt(p.x + nd.x, p.y + nd.y, p.z + nd.z); }
        } else if (tp) {
          const baseTurn = m.seek.turnRate || HOMING_TURN_RATE;
          const speedMul = m.type === "aam"
            ? Math.max(1.0, Math.min(2.3, curSpd / 150))
            : (missilePaceOn() ? 1.8 : 1);
          const nd = CBZ.aeroPhysics.homingSteer(m.dir, tp.x - p.x, (tp.y != null ? tp.y : p.y) - p.y, tp.z - p.z, baseTurn * speedMul, dt);
          m.dir.set(nd.x, nd.y, nd.z);
          m.group.lookAt(p.x + nd.x, p.y + nd.y, p.z + nd.z);
        }
      }
      const prevX = p.x, prevY = p.y, prevZ = p.z;
      let routeHit = false, step = 0, met = null;
      if (m.route) {
        const q = m.route;
        routeHit = MU.pathStep(q, dt);
        p.set(q.x, q.y, q.z); m.dir.set(q.dx, q.dy, q.dz);
        m.group.lookAt(p.x + q.dx, p.y + q.dy, p.z + q.dz);
        step = Math.hypot(p.x - prevX, p.y - prevY, p.z - prevZ);
        // a house or a hill in its way (once it is clear of its own truck)
        met = m.life > 0.25 && step > 0 ? sweepStep(prevX, prevY, prevZ, p.x, p.y, p.z) : null;
      } else {
        // After motor burnout, bleed speed cleanly and arc slightly under gravity
        if (m.life >= sp.burn) {
          m.spd = Math.max(48, curSpd * Math.exp(-0.32 * dt));
          m.dir.y = Math.max(-0.98, m.dir.y - 0.16 * dt);
          m.dir.normalize();
          m.group.lookAt(p.x + m.dir.x, p.y + m.dir.y, p.z + m.dir.z);
        }
        step = (m.spd > 0 ? m.spd : curSpd) * dt;
        p.x += m.dir.x * step; p.y += m.dir.y * step; p.z += m.dir.z * step;
      }
      m.life += dt;
      if (dt > 0) m.speed = m.route ? m.route.v : step / dt;
      /* MOTOR + TRAIL (weapons/munitions.js). */
      const tx = p.x - m.dir.x * half, ty = p.y - m.dir.y * half, tz = p.z - m.dir.z * half;
      if (m.life < sp.burn) {
        MU.motorFlare(m.flare, tx, ty, tz, m.dir.x, m.dir.y, m.dir.z, sp.flare);
        if (sp.trail) MU.trail(m.trail, tx, ty, tz, m.dir.x, m.dir.y, m.dir.z, sp.trail, m.speed);
      } else if (!m.out) {
        MU.flareOff(m.flare, 2);                 // burnout: the round coasts dark
        if (m.trail && m.trail.tube && CBZ.smokeTrail) {
          try { CBZ.smokeTrail.shared().close(m.trail.tube); } catch (e) {}
          m.trail.tube = null;
        }
        m.out = true; m.trail.on = false;
      }
      // 3D proximity fuse test helper against airborne player craft / hostile aircraft
      const P0 = player();
      const pCraft = P0 && P0._aircraft && !P0._aircraft.destroyed ? P0._aircraft : null;
      const pProxR = pCraft ? Math.max(8.0, Math.min(18.5, (((pCraft.dims && pCraft.dims.span) || 12) * 0.40))) : 0;
      const pProxR2 = pProxR * pProxR;
      function airProxHit(sx, sy, sz) {
        if (remotes.length && m.life > (m.byPlayer ? 0.16 : 0.25) &&
            (m.type === "aam" || m.type === "atgm" || m.type === "hydra")) {
          for (let k = 0; k < remotes.length; k++) {
            const c = remotes[k], p = c.pos;
            if ((sx-p.x)**2 + (sy-p.y-1.2)**2 + (sz-p.z)**2 <= c.fuse*c.fuse) return true;
          }
        }
        if (!m.byPlayer) {
          if (pCraft && m.life > 0.25) {
            const dx = sx - P0.pos.x, dy = sy - ((P0.pos.y || 0) + 1.2), dz = sz - P0.pos.z;
            if (dx * dx + dy * dy + dz * dz <= pProxR2) return true;
          }
          return false;
        }
        if (m.life > 0.16) {
          if (heli && !heli.downed && heli.pos) {
            const dx = sx - heli.pos.x, dy = sy - heli.pos.y, dz = sz - heli.pos.z;
            if (dx * dx + dy * dy + dz * dz <= 72) return true;
          }
          for (let k = 0; k < jets.length; k++) {
            const jk = jets[k];
            if (!jk || jk.downed || !jk.pos) continue;
            const dx = sx - jk.pos.x, dy = sy - jk.pos.y, dz = sz - jk.pos.z;
            if (dx * dx + dy * dy + dz * dz <= 95) return true;
          }
        }
        return false;
      }
      // detonate ONLY on genuine impact: ground, building/vehicle, or real proximity fuse.
      flyBy(m, p);
      let hit = routeHit || !!met || !!m.spent, airburst = !!m.spent, hx = p.x, hy = p.y, hz = p.z;
      let hitCol = null, hitNormal = null;
      if (met) {
        hx = met.x; hy = met.y; hz = met.z; hitNormal = met.normal;
      } else if (routeHit && m.route) {
        hx = m.route.p3.x; hy = m.route.p3.y; hz = m.route.p3.z;
      } else if (!m.route && missilePaceOn() && step > 0) {
        const contact = {};
        const wall = firstBlocker(prevX, prevY, prevZ, p.x, p.y, p.z, contact);
        const nSamp = Math.min(28, Math.ceil(step / 0.8));
        for (let s = 1; s <= nSamp && !hit; s++) {
          const k = s / nSamp;
          const sx = prevX + (p.x - prevX) * k, sy = prevY + (p.y - prevY) * k, sz = prevZ + (p.z - prevZ) * k;
          if (wall <= k) {
            hitCol = contact.col;
            hit = true;
            hx = prevX + (p.x - prevX) * wall;
            hy = prevY + (p.y - prevY) * wall;
            hz = prevZ + (p.z - prevZ) * wall;
            break;
          }
          const fl = floorAt(sx, sz);
          if (sy <= fl + 0.6) { hit = true; hx = sx; hy = fl + 0.4; hz = sz; hitNormal = { x: 0, y: 1, z: 0 }; }
          else if (m.seek && m.seek.prox && m.seek.prox(sx, sy, sz)) { hit = true; airburst = sy > fl + 4.5; hx = sx; hy = sy; hz = sz; }
          else if (airProxHit(sx, sy, sz)) { hit = true; airburst = sy > fl + 4.5; hx = sx; hy = sy; hz = sz; }
        }
      } else if (!m.route) {
        const fl = floorAt(p.x, p.z);
        if (p.y <= fl + 0.6) { hit = true; hy = fl + 0.4; hitNormal = { x: 0, y: 1, z: 0 }; }
        if (!hit && (hitCol = hitsBlocker(p))) hit = true;
        if (!hit && m.seek && m.seek.prox && m.seek.prox(p.x, p.y, p.z)) { hit = true; airburst = p.y > fl + 4.5; }
        if (!hit && airProxHit(p.x, p.y, p.z)) { hit = true; airburst = p.y > fl + 4.5; }
      }
      // Back collider hits out to the entry face + compute outward normal so
      // volfx never spawns buried inside an AABB (box-clipped into a square)
      // and strike.js receives `struck` for real direct HEAT armor penetration!
      if (hit && hitCol) {
        const c = hitCol;
        const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
        const dxMin = Math.abs(hx - c.minX), dxMax = Math.abs(c.maxX - hx);
        const dzMin = Math.abs(hz - c.minZ), dzMax = Math.abs(c.maxZ - hz);
        const dyMax = Math.abs(y1 - hy);
        let nx = 0, ny = 0, nz = 0;
        const mMin = Math.min(dxMin, dxMax, dzMin, dzMax, dyMax);
        if (mMin === dxMin) { nx = -1; hx = c.minX - 0.18; }
        else if (mMin === dxMax) { nx = 1; hx = c.maxX + 0.18; }
        else if (mMin === dzMin) { nz = -1; hz = c.minZ - 0.18; }
        else if (mMin === dzMax) { nz = 1; hz = c.maxZ + 0.18; }
        else { ny = 1; hy = y1 + 0.18; }
        hitNormal = { x: nx, y: ny, z: nz };
      }
      // MISSED MISSILES IN EMPTY SKY MUST NOT EXPLODE ON NOTHING:
      // Previously `if (!hit && !m.route && m.life > 3.2) hit = true` called
      // detonate() in mid-air, spawning 30-second ground dust/soot clouds, dirt
      // clods, and unattenuated shake in empty sky. Now a missed missile coasts
      // dark after motor burnout and expires quietly when its fuel/range ends.
      const maxL = m.maxLife || 4.8;
      if (!hit && !m.route && (m.life > maxL || p.y > 2400)) {
        missileStats.expiredQuietly++;
        freeMissile(m); missiles.splice(i, 1);
        continue;
      }
      if (hit) {
        if (m.route) {
          patriotStats.impacts++;
          patriotStats.lastImpact = { x: +hx.toFixed(1), y: +hy.toFixed(1), z: +hz.toFixed(1) };
        }
        const hitInfo = {
          dirx: m.dir ? m.dir.x : 0,
          diry: m.dir ? m.dir.y : 0,
          dirz: m.dir ? m.dir.z : 0,
          speed: m.speed, lot: met ? met.lot : null,
          normal: hitNormal,
          struck: hitCol ? { kind: "collider", c: hitCol } : null,
          airburst: airburst,
        };
        detonate(hx, hy, hz, m.byPlayer, m.fx, m.type, hitInfo);
        freeMissile(m); missiles.splice(i, 1);
      }
    }
  }

  // what a round strikes underneath it: the city's actual ground height, or on the
  // Isles the island's ground or the sea over the abyssal plain
  function floorAt(x, z) {
    if (!islesOn()) return CBZ.floorAt ? (CBZ.floorAt(x, z) || 0) : 0;
    let y = -1e9;
    try { if (CBZ.archipelago && CBZ.archipelago.groundAt) y = CBZ.archipelago.groundAt(x, z); } catch (e) {}
    const sea = CBZ.survSeaMeanY ? CBZ.survSeaMeanY() : -0.8;
    return Math.max(Number.isFinite(y) ? y : -1e9, sea);
  }

  // Colliders whose (1 m padded) bounds can contain (x,z): the physics
  // broadphase bucket, not a walk over the city's ~142k boxes.
  function collidersAt(x, z, out) {
    if (CBZ.queryCollidersNear) return CBZ.queryCollidersNear(x, z, 1, out);
    return CBZ.colliders || [];
  }
  const _colsBlock = [], _colsFacade = [], _colsBeam = [];

  function firstBlocker(x, y, z, x1, y1, z1, contact) {
    const dx = x1 - x, dy = y1 - y, dz = z1 - z;
    const cols = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x + dx / 2, z + dz / 2,
      Math.hypot(dx, dz) / 2 + 1, _colsBlock) : CBZ.colliders;
    let first = Infinity;
    for (let i = 0; cols && i < cols.length; i++) {
      const c = cols[i];
      if (c._cbzGone) continue;
      _sl.t0 = 0; _sl.t1 = Math.min(first, 1);
      if (slab(x, dx, c.minX, c.maxX, 0) && slab(z, dz, c.minZ, c.maxZ, 2) &&
          slab(y, dy, c.y0 ?? 0, c.y1 ?? 18, 1) && _sl.t1 > 0) {
        first = _sl.t0;
        if (contact) contact.col = c;
      }
    }
    return first;
  }
  const _tmpBox = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
  function hitsBlocker(p) {
    const cols = collidersAt(p.x, p.z, _colsBlock);
    if (!cols || !cols.length) return null;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (p.x < c.minX || p.x > c.maxX || p.z < c.minZ || p.z > c.maxZ) continue;
      const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
      if (p.y >= y0 && p.y <= y1) return c;
    }
    return null;
  }

  // byPlayer (default false) marks this detonation as the player's — the blast
  // is then a player crime + does player-attributed kills. Gunship/jet missiles
  // pass nothing → false (police fire, no crime on you).
  /* EVERY ROUND SPENDS ITS OWN WARHEAD. The pool used to land every round on
     the "missile" row (a 9 kg Hellfire), so a 120 mm shell or a 70 mm Hydra
     gutted a room. The munition type IS the bus row now (systems/impactbus.js
     carries the charge in kg TNT per row and city/buildings.js prices holes,
     breaches, gutting and collapse off that charge). `fx.kind` only names the
     LOOK (the Patriot/MLRS "rpg cloud"); it never changes the charge. */
  // tomahawk is its own munition-table row; the ballistic body borrows the
  // heaviest general-purpose bomb row the table already prices
  const ROUND_ROW = { aam: "aam", atgm: "hellfire", hydra: "hydra", mlrs: "rocket227", patriot: "patriot", pac3: "patriot", shell: "shell",
    tomahawk: "tomahawk", iskander: "mk84" };
  // The pilot owns their airframe HP. Keep one three-dimensional falloff
  // for local enemy missiles and the remote boom replay.
  function pilotSplash(x, y, z, type, craft, pos) {
    const d = Math.hypot(x-pos.x, y-pos.y-1.2, z-pos.z);
    const radius = Math.max(22, Math.min(34, ((craft.dims?.span || 12) * 0.55) + 14));
    if (d <= radius) {
      const dmg = Math.max(10, Math.round((type === "aam" ? 78 : 40) * (1 - (d / radius) * 0.65)));
      CBZ.cityPlayerAircraftDamage(dmg, x, z);
    }
  }
  CBZ.cityRemoteAirburst = function (x, y, z, type, pos) {
    const craft = player()?._aircraft;
    if (!craft || craft.destroyed || craft.onGround || !CBZ.cityPlayerAircraftDamage ||
        CBZ.CONFIG.AIR_MISSILE_SPLASH === false || y <= floorAt(x,z) + 4.5 ||
        pos.y <= floorAt(pos.x,pos.z) + 4.5) return;
    pilotSplash(x, y, z, type, craft, pos);
  };

  function detonate(x, y, z, byPlayer, fx, type, hit) {
    const row = ROUND_ROW[type] || "missile";
    const o = { byPlayer: !!byPlayer };
    if (fx && fx.kind) o.fx = { kind: fx.kind };
    // a long-range round says which way it was going and what it struck
    if (hit) {
      o.dirx = hit.dirx; o.diry = hit.diry; o.dirz = hit.dirz; if (hit.speed) o.vel = hit.speed;
      if (hit.normal) o.normal = hit.normal;
      if (hit.struck) o.struck = hit.struck;
      if (hit.by != null) o.by = hit.by;
      if (hit.lot) o.lot = hit.lot;
      if (hit.airburst) o.airburst = true;
    }
    missileStats.detonated++;
    if (o.airburst) {
      missileStats.airbursts++;
      if (pilots.length && (type === "aam" || type === "atgm" || type === "hydra")) o.airSample = pilotSample(x,y,z);
    }
    const pilot = !byPlayer && player()?._aircraft;
    const hp = pilot && pilot.hp, over = pilot && pilot.over;
    CBZ.detonate(x, y, z, row, o);
    if (CBZ.CONFIG.AIR_MISSILE_SPLASH == null) CBZ.CONFIG.AIR_MISSILE_SPLASH = true;
    if (CBZ.CONFIG.AIR_MISSILE_SPLASH !== false) {
      const AR = 22;   // generous air-to-air proximity blast radius
      if (CBZ.cityAircraftSplash) { try { CBZ.cityAircraftSplash(x, y, z, AR, 90); } catch (e) {} }
      if (CBZ.cityCivilAircraftSplash) { try { CBZ.cityCivilAircraftSplash(x, y, z, AR, 520, { byPlayer: byPlayer }); } catch (e) {} }
      if (CBZ.cityPoliceAirSplash) { try { CBZ.cityPoliceAirSplash(x, y, z, AR, 90); } catch (e) {} }
      if (CBZ.cityAirTrafficSplash) { try { CBZ.cityAirTrafficSplash(x, y, z, AR, 140); } catch (e) {} }
      // cityHurtPlayer routes a close blast into the airframe. Keep the wider
      // proximity fuse for a miss, without hitting the same aircraft twice.
      if (pilot && !pilot.destroyed && player()?._aircraft === pilot && CBZ.cityPlayerAircraftDamage &&
          pilot.hp === hp && pilot.over === over) {
        try { pilotSplash(x, y, z, type, pilot, CBZ.player.pos); } catch (e) {}
      }
    }
    // Distance-attenuated shake only (previously fired unattenuated shake(1.2)
    // everywhere in the world, rattling high-altitude pilots on distant hits).
    shakeNear(x, y, z, o.airburst ? 0.45 : 0.75, o.airburst ? 95 : 165);
  }

  const _heliLampOrigin = new THREE.Vector3();
  function heliSearchlightOrigin(h) {
    if (!h || !h.group) return _heliLampOrigin.set(0, 0, 0);
    h.group.updateMatrixWorld();
    const uid = h.group.userData && h.group.userData.unitId;
    if (uid === "ah64_apache") _heliLampOrigin.set(0, 1.15, 5.55);       // TADS nose turret
    else if (uid === "uh60_black_hawk") _heliLampOrigin.set(0, 0.65, 3.6);
    else _heliLampOrigin.set(0, 0.55, 2.2);
    return _heliLampOrigin.applyMatrix4(h.group.matrixWorld);
  }

  function makeHeli() {
    const r = root(); if (!r) return null;
    const claim = claimMilitary("heli"); if (!claim) return null;
    const grp = claim.rec.group;
    // the airframe is an NPC War unit (island_military.js unitBuild): it turns
    // its own rotors (heliRotors -> CBZ.milAirDrive -> the unit's animate)
    if (!grp.userData || typeof grp.userData.unitDrive !== "function") {
      releaseMilitary({ sourceRec: claim.rec, pilot: claim.pilot, crew: claim.crew, home: claim.home, pos: grp.position }, false);
      return null;
    }
    const sl = createHeliSearchlight(r, {
      coreColor: 0xf7fbff, haloColor: 0xc2daff, poolColor: 0xe8f2ff, glareColor: 0xf2f8ff, lightColor: 0xe2eeff,
    });
    grp.visible = true;
    grp.position.set(claim.home.x, claim.home.y, claim.home.z);
    grp.rotation.set(0, claim.home.heading, 0);
    const craft = {
      group: grp, cone: sl.cone, pool: sl.pool, searchlight: sl,
      pos: grp.position, orbit: rng() * 6.28,
      missileCD: 3.5, gunCD: 1.0, leaveT: 0, spotR: 5.5, climb: 0,
      hp: 140, maxHp: 140, downed: false,           // armoured — ~2 rockets / a sustained burst
      spin: 0, vy: 0, vx: 0, vz: 0, yawRate: 0, rollDir: 1, fallT: 0, smokeCD: 0,
      sourceRec: claim.rec, pilot: claim.pilot, crew: claim.crew || [], home: claim.home,
      // THE CREW HAS TO GET HERE FIRST. "board" precedes "spool" — the rotors
      // do not turn until somebody is in the left seat, which is what makes a
      // scramble something you can watch (and interrupt).
      phase: boardOn() ? "board" : "spool", boardT: 0, launchT: 4.5, _worldCone: true,
    };
    if (!boardOn()) seatCrew(craft);
    return craft;
  }

  function despawnHeli(crashed) {
    if (!heli) return;
    const old = heli;
    if (heli.searchlight) {
      heli.searchlight.dispose();
      heli.searchlight = null;
    } else {
      if (heli.pool && heli.pool.parent) heli.pool.parent.remove(heli.pool);
      if (heli.cone && heli.cone.parent) heli.cone.parent.remove(heli.cone);
      disposeGroup(heli.pool); disposeGroup(heli.cone);
    }
    if (!heli.sourceRec) {
      if (heli.group && heli.group.parent) heli.group.parent.remove(heli.group);
      disposeGroup(heli.group);
    }
    releaseMilitary(old, !!crashed);
    heli = null;
  }

  function disposeGroup(obj) {
    if (!obj) return;
    obj.traverse(function (o) {
      if (o.isSprite) return;                 // shared sprite geom singleton
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) { try { o.geometry.dispose(); } catch (e) {} }
      const m = o.material;
      if (m && !m._shared && m.dispose) { try { m.dispose(); } catch (e) {} }
    });
  }

  // ---- SHOOT-DOWN: the gunship is armoured but killable. Bullets chip it, a
  //      rocket nearly halves it. WHY: a 4★ air threat you can only run from is
  //      a wall; one you can FIGHT (and watch spin out of the sky into a
  //      fireball) is a power fantasy + a reason to carry the RPG. ----
  function damageHeli(dmg, fromX, fromZ) {
    if (!heli || heli.downed) return;
    heli.hp -= dmg;
    if (CBZ.bulletImpact && heli.pos) { try { CBZ.bulletImpact({ x: heli.pos.x, y: heli.pos.y, z: heli.pos.z }, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 1.2 }); } catch (e) {} }
    if (CBZ.airBreak && heli.group) CBZ.airBreak.hit(heli.group, { frac: dmg / (heli.maxHp || 200), fromX: fromX, fromZ: fromZ, vel: { x: heli.vx || 0, y: 0, z: heli.vz || 0 } });
    if (heli.hp <= 0) downHeli();
  }
  function downHeli() {
    if (!heli || heli.downed) return;
    heli.downed = true;
    const hSpd = Math.hypot(heli.vx || 0, heli.vz || 0);
    if (hSpd < 4.0) {
      const ang = (heli.group && heli.group.rotation ? heli.group.rotation.y : 0) + (rng() - 0.5) * 0.5;
      const spd = 6.5 + rng() * 5.5;
      heli.vx = Math.sin(ang) * spd;
      heli.vz = Math.cos(ang) * spd;
    } else if (hSpd > 16) {
      const s = 16 / hSpd;
      heli.vx *= s; heli.vz *= s;
    }
    heli.vy = 1.6;                                          // brief upward tail-loss lurch, then spiraling descent
    heli.yawRate = (rng() < 0.5 ? -1 : 1) * (3.6 + rng() * 2.8); // tail-rotor-loss death spin
    heli.rollDir = heli.yawRate >= 0 ? 1 : -1;
    heli.fallT = 0; heli.smokeCD = 0;
    if (CBZ.airBreak && heli.group) CBZ.airBreak.shed(heli.group, rng() < 0.6 ? "tail" : "trotor", { x: heli.vx, y: heli.vy, z: heli.vz });
    heli.gunCD = heli.missileCD = 9999;                    // weapons dead
    if (heli.searchlight) heli.searchlight.setVisible(false);
    else { if (heli.cone) heli.cone.visible = false; if (heli.pool) heli.pool.visible = false; }
    if (heli.pos && CBZ.heliShootDownBurst) {
      try { CBZ.heliShootDownBurst(heli.pos.x, heli.pos.y, heli.pos.z, { scale: 1.15 }); } catch (e) {}
    }
    if (CBZ.sfx) CBZ.sfx("explosion");
    if (heli.pos) shakeNear(heli.pos.x, heli.pos.y, heli.pos.z, 0.45, 145);
    // (no banner — the falling fireball IS the message)
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(50);
    if (CBZ.cityFlavor) CBZ.cityFlavor("You shot down a military helicopter!", "#ff8b6b");
  }
  function dynamicAircraftCollider(c) {
    let o = c && c.ref;
    while (o) {
      if (o.userData && (o.userData.aircraftDims || o.userData.hijackable || o.userData.craft)) return true;
      o = o.parent;
    }
    return false;
  }
  function crashFacadeAt(x, y, z) {
    const cols = collidersAt(x, z, _colsFacade);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (dynamicAircraftCollider(c)) continue;
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      const y0 = c.y0 != null ? c.y0 : 0, y1 = c.y1 != null ? c.y1 : 18;
      if (y >= y0 && y <= y1 - 0.2) return c;
    }
    return null;
  }
  function wreckImpact(x, y, z, building, vx, vz) {
    if (CBZ.cityExplosion) {
      CBZ.cityExplosion(x, z, {
        power: building ? 2.4 : 2.15, radius: building ? 11 : 9.5, byPlayer: false,
        y, kind: "aircraft", charge: 18,
      });
    } else detonate(x, y, z);
    // Secondary forward fuel-vapor lobe along the crash momentum vector
    if (CBZ.volfx && CBZ.volfx.blast) {
      const sp = Math.hypot(vx || 0, vz || 0);
      const dx = sp > 0.5 ? (vx / sp) : 0, dz = sp > 0.5 ? (vz / sp) : 0;
      const gy = CBZ.floorAt ? (+CBZ.floorAt(x, z) || 0) : 0;
      try {
        CBZ.volfx.blast(x + dx * 3.2, y + 1.2, z + dz * 3.2, {
          P: 2.0, style: "aircraft", kg: 14, fireSize: 1.5, floorY: gy, life: 4.8,
          soot: [0.036, 0.033, 0.031], dust: [0.24, 0.22, 0.20], dustOn: !building, merge: false,
        });
      } catch (e) {}
    }
    if (building && CBZ.cityDamageBuilding) { try { CBZ.cityDamageBuilding(x, y, z, 2.2); } catch (e) {} }
    if (CBZ.cityShatter) { try { CBZ.cityShatter(x, z, building ? 14 : 10); } catch (e) {} }
    if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(x, y, z); } catch (e) {} }
  }
  /* THE ROTORS TURN AT THE MACHINE'S OWN RATE. thr 0..1 is the spool (the
     pad's wind-up, full power aloft, windmilling down); the unit's animate
     does the rest: rotor rpm, blur, gear, lights. */
  const _heliDrive = { thr: 0, agl: 0, speed: 0, vy: 0 };
  function heliRotors(h, dt, thr) {
    if (!h || !h.group || !CBZ.milAirDrive) return;
    _heliDrive.thr = thr;
    _heliDrive.agl = h.pos.y - (CBZ.floorAt ? (+CBZ.floorAt(h.pos.x, h.pos.z) || 0) : 0);
    _heliDrive.speed = Math.abs(h.speed || 0); _heliDrive.vy = h.vy || 0;
    CBZ.milAirDrive(h.group, _heliDrive, dt);
  }
  const _heliFa = { x: 0, y: 0, z: 0 }, _heliFb = { x: 0, y: 0, z: 0 };
  function fallHeli(dt) {
    if (!heli) return;
    heli.fallT = (heli.fallT || 0) + dt;
    const prevX = heli.pos.x, prevY = heli.pos.y, prevZ = heli.pos.z;
    // Autorotation drag + carried forward velocity with helical corkscrew drift
    const hDrag = Math.exp(-0.22 * dt);
    heli.vx = (heli.vx || 0) * hDrag;
    heli.vz = (heli.vz || 0) * hDrag;
    const spiral = 2.6 * Math.min(1, heli.fallT * 1.1);
    const spAng = heli.group.rotation.y;
    heli.pos.x += (heli.vx + Math.cos(spAng) * spiral) * dt;
    heli.pos.z += (heli.vz + Math.sin(spAng) * spiral) * dt;
    heli.vy = Math.max(-28, heli.vy - 13.5 * dt);             // terminal descent with windmilling rotor drag
    heli.pos.y += heli.vy * dt;
    // Violent tail-rotor-loss yaw spin + nose-down dive + chaotic bank (never robotic flat belly-up)
    heli.group.rotation.y += heli.yawRate * (1 + Math.min(0.6, heli.fallT * 0.25)) * dt;
    const targetPitch = Math.min(0.75, 0.22 + heli.fallT * 0.28) + Math.sin(heli.fallT * 6.0) * 0.16;
    heli.group.rotation.x += (targetPitch - heli.group.rotation.x) * Math.min(1, dt * 4.5);
    const targetBank = (heli.rollDir || 1) * (0.42 + Math.min(0.55, heli.fallT * 0.24)) + Math.sin(heli.fallT * 7.8) * 0.22;
    heli.group.rotation.z += (targetBank - heli.group.rotation.z) * Math.min(1, dt * 4.0);
    heliRotors(heli, dt, 0.28);                              // rotor windmilling down
    // Burning engine trail: continuous pitch-black oil smoke ribbon + orange flame licks + streaking sparks
    heli.smokeCD -= dt;
    if (heli.smokeCD <= 0) {
      heli.smokeCD = 0.052;
      if (CBZ.heliFallTrail) {
        try { CBZ.heliFallTrail(heli.pos.x, heli.pos.y, heli.pos.z, heli.vx, heli.vy, heli.vz, { scale: 1.15 }); } catch (e) {}
      } else if (CBZ.cityCrashSmoke) {
        try { CBZ.cityCrashSmoke(heli.pos.x, heli.pos.y, heli.pos.z); } catch (e) {}
      }
    }
    // Check swept building facade collision so a spiraling gunship crashes INTO towers instead of clipping them
    if (CBZ.airspace && CBZ.airspace.sweepAirframe) {
      _heliFa.x = prevX; _heliFa.y = prevY; _heliFa.z = prevZ;
      _heliFb.x = heli.pos.x; _heliFb.y = heli.pos.y; _heliFb.z = heli.pos.z;
      let hit = null;
      try { hit = CBZ.airspace.sweepAirframe(_heliFa, _heliFb, { span: 7.5, fuselage: 3.0 }); } catch (e) { hit = null; }
      if (hit) {
        wreckImpact(hit.x, hit.y, hit.z, true, heli.vx, heli.vz);
        shakeNear(hit.x, hit.y, hit.z, 0.72, 165);
        const dropGnd = CBZ.floorAt ? (+CBZ.floorAt(hit.x, hit.z) || 0) : 0;
        if (CBZ.spawnHeliWreck && heli.group) {
          const adopted = CBZ.spawnHeliWreck(heli.group, hit.x + (hit.nx || 0) * 1.4, dropGnd, hit.z + (hit.nz || 0) * 1.4, {
            inPlace: !!heli.sourceRec, heading: heli.group.rotation.y,
          });
          if (adopted && !heli.sourceRec) heli.group = null;
        }
        despawnHeli(true);
        return;
      }
    }
    // ground / rooftop impact → detonate where it lands and leave burning charred wreckage
    const ground = CBZ.floorAt ? CBZ.floorAt(heli.pos.x, heli.pos.z) : 0;
    let roof = roofTopAt(heli.pos.x, heli.pos.z);
    if (roof > prevY + 1.5) roof = 0;
    const surf = Math.max(ground, roof);
    if (heli.pos.y <= surf + 1.3) {
      const ix = heli.pos.x, iz = heli.pos.z, iy = surf + 1.0;
      wreckImpact(ix, iy, iz, surf > ground + 0.5, heli.vx, heli.vz);
      shakeNear(ix, iy, iz, 0.7, 160);
      if (CBZ.spawnHeliWreck && heli.group) {
        const adopted = CBZ.spawnHeliWreck(heli.group, ix, surf, iz, {
          inPlace: !!heli.sourceRec, heading: heli.group.rotation.y,
        });
        if (adopted && !heli.sourceRec) heli.group = null;
      }
      despawnHeli(true);
    }
  }
  // ray-test the police AIR — gunship AND jets — for the player's hitscan (NO
  // damage — the shoot loop applies it, so a shotgun's pellets each count).
  // dir must be normalized. Which craft the ray struck is remembered so the
  // cityAircraftDamage call that immediately follows lands on the right frame.
  let lastRayCraft = null;
  // whatever else of theirs is up there (city/armydrone.js): { pos, radius, downed, hurt(dmg) }
  const EXTRA = CBZ.cityAirExtras || (CBZ.cityAirExtras = []);
  CBZ.cityAirWreck = wreckImpact;
  CBZ.cityAircraftRayTest = function (ox, oy, oz, dx, dy, dz, range) {
    let best = null, bestT = Infinity, bestCraft = null;
    const test = function (craft, rad) {
      if (!craft || craft.downed || !craft.pos) return;
      const cx = craft.pos.x - ox, cy = craft.pos.y - oy, cz = craft.pos.z - oz;
      const t = cx * dx + cy * dy + cz * dz;                // projection onto the ray
      if (t < 0 || t > range || t >= bestT) return;
      const ex = ox + dx * t - craft.pos.x, ey = oy + dy * t - craft.pos.y, ez = oz + dz * t - craft.pos.z;
      if (ex * ex + ey * ey + ez * ez > rad * rad) return;  // generous hitbox (far + moving)
      bestT = t; bestCraft = craft;
      best = { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, dist: t };
    };
    test(heli, craftRadius(heli, 3.6));
    for (let i = 0; i < jets.length; i++) test(jets[i], craftRadius(jets[i], 3.2));
    for (let i = 0; i < EXTRA.length; i++) test(EXTRA[i], EXTRA[i].radius || 4);
    lastRayCraft = bestCraft;
    return best;
  };
  CBZ.cityAircraftDamage = function (dmg, fromX, fromZ) {
    // route to whatever the ray test just struck; the gunship stays the default
    // (splash callers and older paths never ray-tested first).
    const c = lastRayCraft;
    if (CBZ.armyEyes && CBZ.armyEyes.air) CBZ.armyEyes.air.shot();                // you fired at them
    if (c && c !== heli) {
      if (jets.indexOf(c) >= 0) damageJet(c, dmg); else if (c.hurt && EXTRA.indexOf(c) >= 0) c.hurt(dmg);
      return;   // the ray hit a jet (possibly gone by now) — never misroute to the heli
    }
    damageHeli(dmg, fromX, fromZ);
  };
  // explosion splash (rocket / blast near an aircraft) — damages ALL craft in radius.
  CBZ.cityAircraftSplash = function (x, y, z, radius, dmg) {
    let any = false;
    if (heli && !heli.downed && heli.pos) {
      const dx = heli.pos.x - x, dy = heli.pos.y - y, dz = heli.pos.z - z;
      if (dx * dx + dy * dy + dz * dz <= radius * radius) { damageHeli(dmg, x, z); any = true; }
    }
    for (let i = 0; i < jets.length; i++) {
      const j = jets[i];
      if (!j || j.downed || !j.pos) continue;
      const dx = j.pos.x - x, dy = j.pos.y - y, dz = j.pos.z - z;
      if (dx * dx + dy * dy + dz * dz <= radius * radius) { damageJet(j, dmg, "missile"); any = true; }
    }
    for (let i = EXTRA.length - 1; i >= 0; i--) { const c = EXTRA[i]; if (c.downed) continue; const dx = c.pos.x - x, dy = c.pos.y - y, dz = c.pos.z - z; if (dx * dx + dy * dy + dz * dz <= radius * radius) { c.hurt(dmg); any = true; } }
    if (any && CBZ.armyEyes && CBZ.armyEyes.air) CBZ.armyEyes.air.shot();         // (a rocket beside it is a shot at it)
    return any;
  };

  // Physical aircraft-to-aircraft impacts identify the authored vehicle record
  // (the same object claimed from Fort Brandt). Route that impulse to the live
  // response craft instead of damaging a stale parked shell or a generic heli.
  CBZ.cityAircraftCollisionImpact = function (rec, dmg, point) {
    if (!rec || !(dmg > 0)) return false;
    if (heli && !heli.downed && heli.sourceRec === rec) {
      damageHeli(dmg, point && point.x, point && point.z);
      return true;
    }
    for (let i = 0; i < jets.length; i++) {
      const j = jets[i];
      if (!j || j.downed || j.sourceRec !== rec) continue;
      damageJet(j, dmg);
      return true;
    }
    return false;
  };

  // ---- JET SHOOT-DOWN: mirrors the gunship's damage→down→fall→detonate arc.
  //      Same design rationale as damageHeli: a 5★ jet you could only hide from
  //      was a wall; one you can swat out of its strafe run is a power fantasy.
  function damageJet(j, dmg, how) {
    if (!j || j.downed) return;
    j.hp -= dmg; j.wasHit = true;
    if (CBZ.bulletImpact && j.pos) { try { CBZ.bulletImpact({ x: j.pos.x, y: j.pos.y, z: j.pos.z }, { x: 0, y: 1, z: 0 }, { kind: "spark", power: 1.2 }); } catch (e) {} }
    if (CBZ.airBreak && j.group) CBZ.airBreak.hit(j.group, { frac: dmg / (j.maxHp || 70), vel: { x: j.dir.x * (j.speed || 0), y: j.dir.y * (j.speed || 0), z: j.dir.z * (j.speed || 0) } });
    if (j.hp <= 0) downJet(j, how);
  }
  function downJet(j, how) {
    if (!j || j.downed) return;               // idempotent — one death per airframe
    j.downed = true; airKills++;
    j.fired = true;                           // a dying jet never gets its missile off
    if (j.burn) j.burn.visible = false;       // flame out; the smoke trail takes over
    closeJetContrails(j);
    CBZ.airWatch = { pos: j.pos, born: CBZ.now || 0, from: CBZ.now || 0, until: (CBZ.now || 0) + 9000 };       // (the camera watches him fall: city/playeraircraft.js fightView)
    if (CBZ.airWound) { CBZ.airWound.clear(j); CBZ.airWound.down(j, how || "gun", j.dir); }        // a wing, or fire; and he gets out, or not
    if (j.pos) shakeNear(j.pos.x, j.pos.y, j.pos.z, 0.4, 170);
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(60);
    if (CBZ.cityFlavor) CBZ.cityFlavor("You shot down a military fighter jet!", "#ff8b6b");
  }
  // the wreck on its way down (city/airwound.js): it keeps going the way it went, and
  // comes down on whatever is there: a facade at its own height, a roof, the street.
  // What is left of it lies there. Returns true when it is over (the caller lets it go).
  function fallJet(j, dt) {
    const W = CBZ.airWound; if (!W || !j.fallen) return true;
    const gr = CBZ.floorAt ? +CBZ.floorAt(j.pos.x, j.pos.z) || 0 : 0, surf = Math.max(gr, roofTopAt(j.pos.x, j.pos.z)), D = j.fallen;
    const how = W.fall(j, dt, surf); if (how === "burst") { wreckImpact(j.pos.x, j.pos.y, j.pos.z, false, D.vx, D.vz); shakeNear(j.pos.x, j.pos.y, j.pos.z, 0.6, 220); return true; }
    const facade = !how && crashFacadeAt(j.pos.x, j.pos.y, j.pos.z);
    if (facade) { W.clear(j); wreckImpact(j.pos.x, j.pos.y, j.pos.z, true, D.vx, D.vz); shakeNear(j.pos.x, j.pos.y, j.pos.z, 0.8, 170); return true; }
    if (!how) return false;
    wreckImpact(j.pos.x, surf + 1.0, j.pos.z, surf > gr + 0.5, D.vx, D.vz); shakeNear(j.pos.x, surf + 1.0, j.pos.z, 0.6, 150);
    if (CBZ.spawnHeliWreck && j.group) { try { CBZ.spawnHeliWreck(j.group, j.pos.x, surf, j.pos.z, { inPlace: !!j.sourceRec, heading: j.group.rotation.y }); } catch (e) {} }
    return true;
  }

  // tallest collider top under (x,z) — buildings register wall/slab colliders with
  // y1 = roof height, so this is the rooftop the gunship must stay ABOVE (no more
  // flying through towers) and the surface a crashing heli detonates ON (not the
  // street six storeys below). Same collider data the spotlight roof-scan uses.
  // the highest solid top under (x,z) seen from the sky: the one rest-on
  // query (systems/physics.js CBZ.surfaceTopAt). A roof is a CBZ.platforms
  // slab, not a collider — the old collider-only scan missed every roof
  // middle, so the gunship orbited and crashed THROUGH towers.
  function roofTopAt(x, z) {
    return CBZ.surfaceTopAt ? Math.max(0, CBZ.surfaceTopAt(x, z, 1e6, 1)) : 0;
  }

  function updateHeli(dt, r) {
    if (heli && heli.downed) { fallHeli(dt); return; }     // a dying heli ignores all AI
    // NOBODY IS FLYING IT. Shooting the man in the left seat is not a cosmetic
    // kill: the aircraft goes into the same ballistic fall arc a dead engine
    // does. This is the whole reason the crew is real bodies in real seats
    // rather than mesh silhouettes.
    if (heli && !heli.downed && heli.phase !== "spool" && heli.phase !== "stood" && crewLost(heli, "Pilot")) {
      if (CBZ.cityFlavor) CBZ.cityFlavor("The gunship's pilot is down, it's going in!", "#ff8b6b");
      downHeli();
      fallHeli(dt);
      return;
    }
    const stars = CBZ.jurisdiction?.canDeploy() === false ? 0 : g.wanted | 0;
    if (!heli) {
      if (heliBoardCD > 0) { heliBoardCD -= dt; return; }
      if (stars < HELI_STAR || g.state !== "playing") return;
      heli = makeHeli(); if (!heli) return;
    }
    // DOWN ON ITS PAD its rotors run out and its crew stay in their seats until nobody looks: they stood beside it in
    // one step. Called again meanwhile, they spool up again.
    if (heli.phase === "stood") {
      heli.standT = (heli.standT || 0) + dt; heliRotors(heli, dt, Math.max(0, 1 - heli.standT / 12));
      if (stars >= HELI_STAR && g.state === "playing") { heli.phase = "spool"; heli.launchT = 4.5; heli.standT = 0; }
      else if (!CBZ.unseen || CBZ.unseenAge(heli, heli.group)) despawnHeli(false);
      return;
    }
    if ((stars < HELI_STAR || g.state !== "playing") && heli.phase !== "return") {
      // A GUNSHIP NOBODY HAS BOARDED YET IS NOT AIRBORNE. Flipping it to
      // "return" flew an aeroplane home that had never left its pad and stranded
      // its crew mid-apron: they kept `_milBoarding`, so island_military.js went
      // on yielding to a boarding beat that was no longer running, and the
      // record was only cleaned up if the return leg happened to finish. Give
      // the airframe back instead — which is what despawnHeli/releaseMilitary
      // already do correctly, and what the jet branch below already did.
      // MEASURED: this is why a 50 s run at 5 stars ended with the gunship in
      // phase "return" holding two crew who had never been seated.
      if (heli.phase === "board") { despawnHeli(false); heliBoardCD = 3; return; }
      heli.phase = "return";
      if (heli.searchlight) heli.searchlight.setVisible(false);
      else { heli.pool.visible = false; heli.cone.visible = false; }
    }
    // THE CREW IS STILL RUNNING. Nothing on the airframe moves; the aircraft
    // sits on its pad and three real bodies cross the apron to it.
    if (heli.phase === "board") {
      if (stars < HELI_STAR || g.state !== "playing") { despawnHeli(false); return; }
      const r2 = boardTick(heli, dt);
      if (r2 === "lost") { despawnHeli(false); heliBoardCD = 6; return; }
      if (r2 === "aboard") { boardSeat(heli, false); heli.phase = "spool"; }
      return;
    }
    // Real spool at the authored helipad: the rotors gather speed for several
    // seconds before the skids ever leave the concrete.
    if (heli.phase === "spool") {
      heli.launchT -= dt;
      const k = 1 - Math.max(0, heli.launchT) / 4.5;
      heliRotors(heli, dt, 0.05 + k * 0.95);
      if (heli.launchT <= 0) heli.phase = "takeoff";
      return;
    }
    if (heli.phase === "takeoff") {
      if (stars < HELI_STAR || g.state !== "playing") { heli.phase = "return"; }
      else {
        heliRotors(heli, dt, 1);
        // A real rotorcraft leaves the pad at ~1200-1800 fpm, not 9 m/s. It
        // climbs to a departure height here and keeps climbing on the inbound
        // leg, so the pad beat stays short without teleporting it to altitude.
        const launchY = Math.max(HELI_Y_FLOOR, heli.home.y + 32);
        heli.pos.y += Math.min(GS().climb * dt, launchY - heli.pos.y);
        if (heli.pos.y >= launchY - 0.35) heli.phase = "inbound";
        return;
      }
    }
    if (heli.phase === "return") {
      const dx = heli.home.x - heli.pos.x, dz = heli.home.z - heli.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const safeY = Math.max(heli.home.y + 20, roofTopAt(heli.pos.x, heli.pos.z) + GS().roofClear + 2);
      if (d > 4) {
        const step = Math.min(d, GS().cruise * dt);
        heli.pos.x += dx / d * step; heli.pos.z += dz / d * step;
        heli.pos.y += (Math.max(safeY, heli.pos.y) - heli.pos.y) * Math.min(1, dt * 1.2);
      } else {
        heli.pos.x += dx * Math.min(1, dt * 2); heli.pos.z += dz * Math.min(1, dt * 2);
        heli.pos.y += (heli.home.y - heli.pos.y) * Math.min(1, dt * 0.65);
      }
      heli.group.rotation.y = turnToward(heli.group.rotation.y, Math.atan2(dx, dz), dt * 1.8);
      heli.group.rotation.z += (0 - heli.group.rotation.z) * Math.min(1, dt * 2.5);
      heliRotors(heli, dt, 1);
      if (d < 0.8 && Math.abs(heli.pos.y - heli.home.y) < 0.3) { heli.phase = "stood"; heli.standT = 0; }
      return;
    }
    heli.leaveT = 0;
    const aim = aimPoint();
    const cx = aim ? aim.x : heli.pos.x, cz = aim ? aim.z : heli.pos.z;
    // ---- POSTURE: search vs engaged (see the heliSpec header) --------------
    // Engaged = it has a real shot on you. That is the SAME question canEngage
    // already answers for the guns, so the descent is not a second threat model
    // bolted on: the ship comes down exactly when it could shoot, and climbs
    // back to its search orbit the moment you break the geometry.
    const SPEC = GS();
    const P0 = player();
    const painted0 = CBZ.cityChopperPaints ? CBZ.cityChopperPaints() : false;
    // FIXED-WING DOCTRINE: an AH-64 Apache cruises at ~54 m/s (~105 kt) and
    // operates in urban/low-altitude CAS airspace — it can NEVER catch a B-2
    // bomber or F-35 fighter jet or climb to jet altitude. When the player is
    // flying fast fixed-wing air, the gunship holds urban overwatch at search
    // height and leaves the high-speed intercept to the 5★ F-35 fighters.
    const pGnd0 = P0 && CBZ.floorAt ? (+CBZ.floorAt(P0.pos.x, P0.pos.z) || 0) : 0;
    const pCraft0 = P0 && P0._aircraft && !P0._aircraft.destroyed ? P0._aircraft : null;
    const playerFastAir = !!(pCraft0 && pCraft0.kind !== "heli" && !pCraft0.onGround &&
      ((pCraft0.speed || 0) > 58 || ((P0.pos.y || 0) - pGnd0) > 125));
    const nearOrbit = !!(P0 && !playerFastAir && Math.hypot(P0.pos.x - cx, P0.pos.z - cz) < SPEC.orbitRSearch * 1.35);
    const engaged = !!(P0 && nearOrbit && (painted0 || canEngage(heli.pos.x, heli.pos.y - 0.6, heli.pos.z, P0)));
    // ease the posture responsively so the gunship visibly swoops down into attack altitude
    heli._eng = (heli._eng || 0) + ((engaged ? 1 : 0) - (heli._eng || 0)) * Math.min(1, dt * 0.7);
    const post = heli._eng;
    const R = SPEC.orbitRSearch + (SPEC.orbitR - SPEC.orbitRSearch) * post;
    const vOrb = SPEC.vSearch + (SPEC.v - SPEC.vSearch) * post;
    const aglNow = SPEC.aglSearch + (SPEC.agl - SPEC.aglSearch) * post;
    heli.orbit += dt * (vOrb / Math.max(8, R));
    const tx = cx + Math.cos(heli.orbit) * R, tz = cz + Math.sin(heli.orbit) * R;
    const localGround = CBZ.floorAt ? (+CBZ.floorAt(tx, tz) || 0) : 0;
    const localRoof = roofTopAt(tx, tz);
    // Realistic gunship tactical ceiling — never climbs to 400-900 m chasing a jet/bomber.
    const maxHeliCeil = Math.max(localGround + 185, localRoof + 60);
    const needY = (P0 && !playerFastAir)
      ? Math.min(maxHeliCeil, (P0.pos.y || 0) + 1.4 + FIRE_MARGIN + 22)
      : 0;
    const ty = Math.min(maxHeliCeil, Math.max(HELI_Y_FLOOR, localGround + aglNow, localRoof + SPEC.roofClear, needY));
    const inbound = heli.phase === "inbound";
    const dxT = tx - heli.pos.x, dzT = tz - heli.pos.z;
    const distT = Math.hypot(dxT, dzT);
    const lat = inbound ? Math.min(1, dt * (SPEC.cruise / Math.max(distT, 1)))
                        : Math.min(1, dt * (vOrb / Math.max(R, 6)) * 1.6);
    const prevX = heli.pos.x, prevY = heli.pos.y, prevZ = heli.pos.z;
    // HARD HORIZONTAL SPEED CAP: a helicopter in orbit phase can NEVER rubber-
    // band at jet/bomber speed — lateral travel is physically capped at SPEC.cruise.
    let mx = dxT * lat, mz = dzT * lat;
    const maxStep = SPEC.cruise * dt;
    const mLen = Math.hypot(mx, mz);
    if (mLen > maxStep && mLen > 1e-6) {
      const scH = maxStep / mLen;
      mx *= scH; mz *= scH;
    }
    heli.pos.x += mx;
    heli.pos.z += mz;
    heli.vx = dt > 0.0001 ? mx / dt : 0;
    heli.vz = dt > 0.0001 ? mz / dt : 0;
    heli.speed = Math.hypot(heli.vx, heli.vz);
    // vertical rate is a REAL climb/descent rate now, not a proportional snap:
    // an aircraft cannot change 65 m of altitude in a heartbeat.
    {
      const dy = ty - heli.pos.y;
      heli.pos.y += Math.max(-SPEC.climb * dt, Math.min(SPEC.climb * dt, dy));
    }
    // bank into the turn + face flight direction (wrapped angle delta — no ±PI 360° flip!)
    const head = Math.atan2(tx - heli.pos.x + 0.0001, tz - heli.pos.z + 0.0001);
    heli.group.rotation.y = turnToward(heli.group.rotation.y, head, dt * 2.4);
    // ---- AERO LAYER (lift/drag/ETL/ground-effect) ------------------------
    // The gunship is still TARGET-SEEKING (the orbit/engagement AI above is
    // proven and untouched), but its actual motion now reads through the
    // shared aero core instead of a free teleport-lerp: derive this frame's
    // real world velocity from the position delta, resolve it into the
    // body frame, and let ETL (mushy near-hover, solid forward flight) +
    // ground effect (a cushioning bonus low over a roof/street) perturb the
    // commanded altitude by a small, bounded amount — enough to feel like a
    // real rotor disc reacting to the air, never enough to break the chase.
    if (CBZ.aeroPhysics && dt > 0.0001 && dt < 0.2) {
      const A = CBZ.aeroPhysics;
      const wvx = (heli.pos.x - prevX) / dt, wvy = (heli.pos.y - prevY) / dt, wvz = (heli.pos.z - prevZ) / dt;
      const local = A.localVelocity(wvx, wvy, wvz, heli.group.rotation.y, 0, heli.group.rotation.z);
      const fwdSpeed = Math.max(0, local.z);
      const etl = A.etlMul(fwdSpeed, 8.2, 12.3);
      const groundY = Math.max(CBZ.floorAt ? CBZ.floorAt(heli.pos.x, heli.pos.z) : 0, roofTopAt(heli.pos.x, heli.pos.z));
      const agl = Math.max(0, heli.pos.y - groundY);
      const gMul = A.groundEffectMul(agl, 9.4);    // ~9.4m main-rotor diameter
      const aero = A.aeroForces(local, { liftScale: 0.004, etl, groundMul: gMul,
        dragCoef: { px: 0.07, nx: 0.07, py: 0.05, ny: 0.05, pz: 0.02, nz: 0.09 } });
      // a stalled/low-ETL disc sags slightly; ground effect cushions a low pass —
      // both are SMALL (≤~0.6m of correction) so the engagement geometry (canEngage,
      // roofTopAt clearance, spotlight) never sees a meaningful altitude surprise.
      heli._aeroSag = (heli._aeroSag || 0) + (((aero.stalled ? -0.5 : 0) + (gMul - 1) * 1.6 + (etl - 1) * 0.8) - (heli._aeroSag || 0)) * Math.min(1, dt * 2);
      heli.pos.y += heli._aeroSag * dt;
      heli._etl = etl; heli._aoa = aero.aoaDeg;
    }
    // NO FLY-THROUGH: never let the body sink into a building — ride over the roof.
    // (checked AFTER the aero sag so the small cushion/sag correction can never
    // itself cause a roof clip — this clamp always has the final say)
    const bodyTop = roofTopAt(heli.pos.x, heli.pos.z);
    if (bodyTop > 0 && heli.pos.y < bodyTop + SPEC.roofClear) heli.pos.y = bodyTop + SPEC.roofClear;
    // BANK IS THE TURN, not a decorative wobble: the old sin(orbit)*0.14 was a
    // fixed 8 deg roll that had nothing to do with the circle being flown.
    // heliOrbitBank is the coordinated-turn angle for THIS speed and radius —
    // the same equation airtraffic.js already flew its fleet on.
    const bankT = inbound ? 0 : -heliOrbitBank(vOrb, R);
    heli.group.rotation.z += (bankT - heli.group.rotation.z) * Math.min(1, dt * 2.2);
    heliRotors(heli, dt, 1);
    // Wounded engine smoke + critical sparks when taking fire before shoot-down
    if (heli.hp < heli.maxHp * 0.65) {
      heli.smokeCD = (heli.smokeCD || 0) - dt;
      if (heli.smokeCD <= 0) {
        const crit = heli.hp < heli.maxHp * 0.35;
        heli.smokeCD = crit ? 0.085 : 0.16;
        if (CBZ.cityCrashSmoke) { try { CBZ.cityCrashSmoke(heli.pos.x, heli.pos.y + 0.4, heli.pos.z); } catch (e) {} }
        if (crit && CBZ.volfx && CBZ.volfx.sparks) {
          CBZ.volfx.sparks(heli.pos.x, heli.pos.y + 0.3, heli.pos.z, 4, { speed: 7.5, life: 0.38 });
        }
      }
    }
    if (inbound) {
      if (Math.hypot(heli.pos.x - tx, heli.pos.z - tz) < 38) {
        heli.phase = "orbit";
        if (heli.searchlight) { heli.searchlight.setAim(cx, cz); heli.searchlight.setVisible(true); }
        else { heli.pool.position.set(cx, 0.08, cz); heli.pool.visible = true; heli.cone.visible = true; }
      } else return;
    }
    // spotlight chases the player from the real under-nose turret gimbal and
    // raycasts cleanly against buildings/roofs/ground. Kill the WSO and the beam
    // stops tracking.
    const P = player();
    const optics = !crewLost(heli, "Weapons Systems Officer");
    // THE LIGHT SEARCHES (city/armyhunt.js): it is on you while one of them has
    // you in sight, else it goes round the place you were last seen. It used to
    // follow you wherever you were, seen or not.
    const EY = CBZ.armyEyes, seek = optics && EY ? EY.beam(heli.pos, dt) : null;
    const tgtx = seek ? seek.x : optics ? (P ? P.pos.x : cx) : (heli.searchlight ? heli.searchlight.aimX : heli.pool.position.x);
    const tgtz = seek ? seek.z : optics ? (P ? P.pos.z : cz) : (heli.searchlight ? heli.searchlight.aimZ : heli.pool.position.z);
    if (heli.searchlight) {
      if (playerFastAir) {
        heli.searchlight.setVisible(false);
        heli._beamOccluded = true;
      } else {
        heli.searchlight.setVisible(true);
        const originW = heliSearchlightOrigin(heli);
        heli.searchlight.update(originW, tgtx, tgtz, optics ? 0.95 : 0, dt, heli.group, stars * 0.25);
        heli.spotR = heli.searchlight.spotR;
        heli._beamY = heli.searchlight.hitY;
        heli._beamOccluded = heli.searchlight.occluded;
      }
    }
    const beam = heli.pool.position;

    // ---- WEAPONS ---------------------------------------------------------
    if (!aim || !P || playerFastAir) return;
    const painted = CBZ.cityChopperPaints ? CBZ.cityChopperPaints() : true;
    const dx = beam.x - P.pos.x, dz = beam.z - P.pos.z;
    const onTarget = !heli._beamOccluded && Math.abs((P.pos.y || 0) - beam.y) < 6 &&
      (dx * dx + dz * dz) < (heli.spotR * heli.spotR);
    // TRACK THE PLAYER'S VELOCITY (frame delta, smoothed) so the gunner can LEAD a
    // moving target instead of always shooting where you just WERE.
    if (heli._ppx != null && dt > 0.0001 && dt < 0.2) {
      const ivx = (P.pos.x - heli._ppx) / dt, ivz = (P.pos.z - heli._ppz) / dt;
      const k = 1 - Math.pow(0.001, dt);   // ~exp smoothing toward the live reading
      heli.pvx = (heli.pvx || 0) + (ivx - (heli.pvx || 0)) * k;
      heli.pvz = (heli.pvz || 0) + (ivz - (heli.pvz || 0)) * k;
    }
    heli._ppx = P.pos.x; heli._ppz = P.pos.z;
    // STRICT TACTICAL FIRING ENVELOPE: the gunship must have descended into its
    // attack altitude (<= maxFireDy above target), be within true 3D slant gunRange,
    // stay within the real M230 turret depression limit (<= 60°), and hold clear LOS.
    const gunMuzzle = CBZ.milAirPoint ? CBZ.milAirPoint(heli.group, "gun", 0, _heliLaunch) : null;
    const gx = gunMuzzle ? gunMuzzle.x : heli.pos.x;
    const gy = gunMuzzle ? gunMuzzle.y : heli.pos.y - 0.6;
    const gz = gunMuzzle ? gunMuzzle.z : heli.pos.z;
    const canFireGun = canFireEnvelope(gx, gy, gz, P, SPEC.maxFireDy || 66, SPEC.gunRange, SPEC.maxFireDepDeg || 60);
    const canFireMissile = canFireEnvelope(heli.pos.x, heli.pos.y - 0.4, heli.pos.z, P,
      SPEC.maxMissileDy || 85, SPEC.missileRange || 160, SPEC.maxMissileDepDeg || 58);
    // A DEAD GUNNER DOES NOT SHOOT. Same rule for the WSO and the missiles.
    const anyWeaponSeat = !!(crewSeat(heli, "Door Gunner") || crewSeat(heli, "Weapons Systems Officer"));
    const gunnerUp = !anyWeaponSeat ||
      crewHasAlive(heli, "Door Gunner") || crewHasAlive(heli, "Weapons Systems Officer");
    const wsoUp = !crewLost(heli, "Weapons Systems Officer");
    heli.gunCD -= dt;
    const has = !EY || EY.sees();                      // (nobody shoots at a man nobody sees)
    // (what it may fire at whom, and how often: one rule, city/armyhunt.js air)
    const ROE = EY && EY.air;
    if (gunnerUp && canFireGun && has && (!ROE || ROE.may("gun"))) {
      if (heli.burst == null || heli.burst <= 0) {
        if (heli.gunCD <= 0) { heli.burst = 3 + ((rng() * 2) | 0); }   // 3–4 rounds
      }
      if (heli.burst > 0 && heli.gunCD <= 0) {
        heli.burst--;
        heliGun(P);
        heli.gunCD = heli.burst > 0 ? (0.1 + rng() * 0.06) : ROE ? ROE.gap("gun") : (0.85 + rng() * 0.7);
      }
    } else if (heli.burst > 0) {
      heli.burst = 0;   // lost firing envelope mid-burst → hold fire
    }
    // missiles: only at 5 stars, on a long cooldown, inside tactical attack envelope
    if (stars >= JET_STAR && wsoUp) {
      heli.missileCD -= dt;
      if (heli.missileCD <= 0 && has && (painted || onTarget) && canFireMissile && (!ROE || ROE.may("missile"))) {
        heli.missileCD = ROE ? ROE.gap("missile") : 4.5 + rng() * 2.5;
        const side = rng() < 0.5 ? -1.5 : 1.5;
        // launch from a wing pod, lead the target a touch toward last-known
        const t = aimPoint();
        // HOMING: re-acquire the player's live position every frame, but only
        // while the gunship still has a real shot (canEngage — below us + clear
        // LOS) — once you duck behind cover or climb above the heli, the seeker
        // loses lock and the missile coasts straight on its last heading, same
        // as before. This keeps it beatable: break the engagement geometry and
        // you break the lock, not just the aim.
        const seekHeli = function () {
          const SP = player();
          if (!SP) return null;
          if (!canEngage(heli.pos.x, heli.pos.y - 0.4, heli.pos.z, SP)) return null;
          return { x: SP.pos.x, y: (SP.pos.y || 0) + 1.2, z: SP.pos.z };
        };
        // off a real rail: the airframe publishes its launch points
        const lp = CBZ.milAirPoint ? CBZ.milAirPoint(heli.group, "rail", (heli.shotN = (heli.shotN || 0) + 1), _heliLaunch) : null;
        if (lp) {
          launchMissile(lp.x, lp.y, lp.z, t, false, seekHeli, "atgm");
          if (CBZ.milAirFire) CBZ.milAirFire(heli.group, "rail", heli.shotN);   // the Hellfire leaves its rail
        } else launchMissile(heli.pos.x + side, heli.pos.y - 0.4, heli.pos.z, t, false, seekHeli, "atgm");
        // (no text — the missile has a smoke trail you can see)
      }
    }
  }

  const _heliLaunch = new THREE.Vector3();
  function heliGun(P) {
    if (!heli) return;
    const py = (P.pos.y || 0) + 1.4;                  // the player's ACTUAL chest height (rooftop included)
    // the CHIN GUN slews onto you and the rounds leave its muzzle
    if (CBZ.milAirAim) CBZ.milAirAim(heli.group, P.pos.x, py, P.pos.z);
    const gm = CBZ.milAirPoint ? CBZ.milAirPoint(heli.group, "gun", 0, _heliLaunch) : null;
    const from = gm ? { x: gm.x, y: gm.y, z: gm.z } : { x: heli.pos.x, y: heli.pos.y - 0.6, z: heli.pos.z };
    // LEAD THE TARGET: aim where the player WILL be after the round's flight, not
    // where they are. Time-of-flight ≈ slant range / muzzle speed; the lead is the
    // tracked velocity over that time, capped so a sprinter can't drag the aim off
    // the street. A running player who holds a straight line now gets raked; juking
    // (which spikes/reverses the smoothed velocity) still throws the gun off — so
    // strafing remains the counter-play, exactly as it should be.
    const rng3 = Math.hypot(heli.pos.x - P.pos.x, heli.pos.y - py, heli.pos.z - P.pos.z);
    // Time of flight and lead both scale with the REAL slant range now that the
    // ship engages from 100-190 m instead of 30. 380 m/s is the notional round
    // (a chin gun's, still far under a real 20 mm's 1030) and the cap rises
    // with it, so a sprinter at 190 m is genuinely led instead of clipped to a
    // 4.5 m offset that meant "aim where he was".
    const tof = Math.min(1.4, rng3 / 380);
    let lx = (heli.pvx || 0) * tof, lz = (heli.pvz || 0) * tof;
    const ll = Math.hypot(lx, lz), LMAX = 9;          // cap the lead distance
    if (ll > LMAX) { lx = lx / ll * LMAX; lz = lz / ll * LMAX; }
    const aimx = P.pos.x + lx, aimz = P.pos.z + lz;
    // DISPERSION GROWS WITH RANGE (~12 mrad). A flat +/-0.7 m cone was fair at
    // 30 m and superhuman at 190 — a helicopter gunner is not a laser.
    const spread = Math.max(1.4, rng3 * 0.012);
    const to = { x: aimx + (rng() - 0.5) * spread, y: py, z: aimz + (rng() - 0.5) * spread };
    // don't shoot through walls — test the line to the player's true elevation, not
    // a hardcoded ground height (so it neither hits a rooftop target through the roof
    // nor phantom-misses one it can plainly see from above). LOS is to the player's
    // real position (the lead only nudges the visible tracer + hit roll).
    if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(from.x, from.y, from.z, P.pos.x, py, P.pos.z)) return;
    const ROE = CBZ.armyEyes && CBZ.armyEyes.air;
    const hitP = Math.max(0.10, Math.min(0.55, 0.55 * (60 / Math.max(60, rng3)))) * (ROE ? ROE.aim() : 1);
    const hitRoll = rng() < hitP;
    // a hit is drawn into you (sparks off your car or your airframe), a miss
    // is the dispersed round walking the street round you; the chin gun's
    // belt carries a tracer every fifth round (weapons/ballistics.js m134)
    if (CBZ.tracer) CBZ.tracer(from, hitRoll ? { x: P.pos.x, y: py, z: P.pos.z } : to,
      { muzzleScale: 1.25, hit: hitRoll, shooter: heli, weapon: "m134_door", targetActor: P });
    if (CBZ.sfx) CBZ.sfx("shoot_lmg", { dist: rng3, ghost: true, pitch: 0.78, volume: 0.95 });
    // a led shot connects more often — but keep per-round damage LOW (it's a fast
    // burst), so a 5-star air rake stays survivable (the hitstop/missile caps are
    // unchanged). Hit chance rises when our lead actually tracked your motion.
    // ...and the hit ROLL falls off with range for the same reason. 0.55 stays
    // the point-blank figure (nothing the player already knew got harder); by
    // 190 m it is ~0.17, which is what buys the longer engagement range above.
    if (hitRoll && CBZ.cityHurtPlayer) {
      const c = heli.crew.find((q) => /gunner/i.test(q.job || "") && (q.actor || q.pos) && !(q.actor || q).dead) || heli.crew.find((q) => (q.actor || q.pos) && !(q.actor || q).dead), who = c && (c.actor || c) || heli.pilot;
      CBZ.cityHurtPlayer(6 + rng() * 6, heli.pos.x, heli.pos.z, "raked by a gunship", rng() < 0.02, who && who.pos && who.group ? who : "a military gunship", false, { kind: "bullet", origin: from, wkey: "m134_door", car: heli });
    }
  }

  // -------------------------------------------------------- FIGHTER JETS ----
  let jetNo = 0, airKills = 0;         // machines sent up; and how many of them you brought down (forgotten with the stars)
  // A fighter over a wanted guest runs a low identification pass, as
  // over a person on foot. Never give its seeker the host's aircraft.
  function fighterAim() {
    const suspect=CBZ.armyHunt?.fugitive?.();
    if (!suspect) return aimPoint();
    if(suspect.actor.dead||!(CBZ.netWanted?.(suspect.id)>=JET_STAR))return null;
    if (suspect.flight) return suspect.flight;
    const ground = suspect.actor.carWay?.last() || suspect.actor.pos;
    return {x:suspect.x,y:(ground.y||0)+1.4,z:suspect.z,airborne:false,remote:true};
  }
  function makeJet() {
    const r = root(); if (!r) return null;
    const claim = claimMilitary("plane"); if (!claim) return null;
    const grp = claim.rec.group;
    const plumes = (grp.userData && grp.userData.plume) || [];
    const burn = plumes[0] || null;
    grp.visible = true;
    grp.position.set(claim.home.x, claim.home.y, claim.home.z);
    grp.rotation.set(0, claim.home.heading, 0);
    if (burn) { burn.visible = true; if (burn.material) burn.material.opacity = 0; }
    // Destination is live, but departure always starts from the authored runway.
    const aim = fighterAim();
    const arena = CBZ.city && CBZ.city.arena;
    const cx = aim ? aim.x : (arena && arena.center ? arena.center.x : 0);
    const cz = aim ? aim.z : (arena && arena.center ? arena.center.z : 0);
    let freeSlot = 0;
    for (let s = 0; s < 3; s++) {
      let used = false;
      for (let k = 0; k < jets.length; k++) if (jets[k] && !jets[k].downed && jets[k].slot === s) { used = true; break; }
      if (!used) { freeSlot = s; break; }
    }
    const dir = new THREE.Vector3(Math.sin(claim.home.heading), 0, Math.cos(claim.home.heading));
    jetNo++;
    const j = {
      group: grp, burn, dir, pos: grp.position, life: 0, fired: false, target: { x: cx, y: aim ? (aim.y || 1.2) : 1.2, z: cz },
      // shoot-down state — mirrors the gunship's (hp / downed / falling wreck).
      // Lighter than the heli: one rocket splash (90) or a sustained rifle rake
      // drops it, which is fair for a target you only have a ~6s window on.
      hp: 70, maxHp: 70, downed: false,
      sourceRec: claim.rec, pilot: claim.pilot, home: claim.home, crew: claim.crew || [],
      phase: boardOn() ? "board" : "spool", boardT: 0, launchT: 2.6, heading: claim.home.heading,
      pitch: 0, roll: 0, speed: 0, phaseT: 0,
      // 5★ Air-to-Air Dogfight state
      ammo: 4, missileCD: 1.8, gunCD: 0.45, gunBurst: 0, flares: 3,
      // who sits in it: the first ones up are young, and whoever comes after men you shot down is better (city/airpilot.js)
      skill: Math.min(1, 0.08 + 0.17 * airKills + rng() * 0.22), mind: null, fly: null, wasHit: false,
      slot: freeSlot,
      contrailL: null, contrailR: null, ctLastL: null, ctLastR: null,
    };
    // put the man in the cockpit before the aeroplane moves — but only once he
    // has WALKED to it (see AIR_CREW_BOARD). With boarding off this is the
    // original same-frame seat, byte-for-byte.
    if (!boardOn()) seatSolo(j, claim.pilot);
    return j;
  }

  const _ctCol = new THREE.Color(0.76, 0.80, 0.86);
  const _ctPtL = new THREE.Vector3();
  const _ctPtR = new THREE.Vector3();
  function closeJetContrails(j) {
    if (!j || !CBZ.smokeTrail) return;
    const P = CBZ.smokeTrail.shared();
    if (j.contrailL) { try { P.close(j.contrailL); } catch (e) {} j.contrailL = null; }
    if (j.contrailR) { try { P.close(j.contrailR); } catch (e) {} j.contrailR = null; }
    j.ctLastL = null; j.ctLastR = null;
  }
  function updateJetContrails(j) {
    if (!j || j.downed || !j.group || !CBZ.smokeTrail) return;
    const fastHigh = (j.speed || 0) > 85 && j.pos.y > 26 &&
      (j.phase === "dogfight" ||
       j.phase === "inbound" || j.phase === "attack" || j.phase === "egress");
    if (!fastHigh) {
      if (j.contrailL || j.contrailR) closeJetContrails(j);
      return;
    }
    const P = CBZ.smokeTrail.shared();
    j.group.updateMatrixWorld();
    _ctPtL.set(-5.0, 0.35, -3.6).applyMatrix4(j.group.matrixWorld);
    _ctPtR.set(5.0, 0.35, -3.6).applyMatrix4(j.group.matrixWorld);
    const stepTube = function (key, lastKey, pt) {
      let h = j[key];
      if (!h || !P.alive(h)) {
        if (h) { try { P.close(h); } catch (e) {} }
        h = P.open({ w0: 0.42, w1: 2.35, life: 6.2, a0: 0.72, col: _ctCol, rise: 0.04, wind: 0.35, drag: 1.8 });
        j[key] = h;
        j[lastKey] = { x: pt.x, y: pt.y, z: pt.z };
        P.push(h, pt.x, pt.y, pt.z, -j.dir.x * 1.5, -j.dir.y * 1.5, -j.dir.z * 1.5);
        P.push(h, pt.x, pt.y, pt.z, -j.dir.x * 1.5, -j.dir.y * 1.5, -j.dir.z * 1.5);
        return;
      }
      const lp = j[lastKey];
      const gap = Math.max(8, (j.speed || 120) * 6.2 / (P.NP - 3));
      if (!lp || Math.hypot(pt.x - lp.x, pt.y - lp.y, pt.z - lp.z) >= gap) {
        P.push(h, pt.x, pt.y, pt.z, -j.dir.x * 1.5, -j.dir.y * 1.5, -j.dir.z * 1.5);
        if (!j[lastKey]) j[lastKey] = { x: pt.x, y: pt.y, z: pt.z };
        else { lp.x = pt.x; lp.y = pt.y; lp.z = pt.z; }
      } else {
        P.head(h, pt.x, pt.y, pt.z);
      }
    };
    stepTube("contrailL", "ctLastL", _ctPtL);
    stepTube("contrailR", "ctLastR", _ctPtR);
  }

  function despawnJet(j, crashed) {
    if (!j) return;
    closeJetContrails(j); if (CBZ.airWound) CBZ.airWound.clear(j);
    // UNSEAT BEFORE DISPOSING. releaseMilitary detaches the pilot's rig and
    // puts him back on the ground; a body still parented into the airframe
    // when disposeGroup ran would have its geometry freed underneath it. (The
    // order used to be the other way round; it was only ever safe because a
    // scrambled jet always has a sourceRec and so never took that branch.)
    releaseMilitary(j, !!crashed);
    if (!j.sourceRec) {
      if (j.group && j.group.parent) j.group.parent.remove(j.group);
      disposeGroup(j.group);
    }
  }

  const _jetDrive = { thr: 0, agl: 0, speed: 0, vy: 0 };
  function updateJets(dt, r) {
    const stars = CBZ.armyHunt?.fugitive?.() ? 5 : CBZ.jurisdiction?.canDeploy() === false ? 0 : g.wanted | 0;
    function plume(j, power) {
      // control surfaces follow the airframe, the nozzle glows with the
      // burner, the gear folds away once it is off the runway
      if (CBZ.milAirDrive) { _jetDrive.thr = Math.min(1, power); _jetDrive.afterburner = j.phase === "dogfight" ? j.fly?.afterburner : undefined; _jetDrive.agl = j.pos.y; _jetDrive.speed = Math.abs(j.speed || 0); CBZ.milAirDrive(j.group, _jetDrive, dt); }
      if (!j.burn) return;
      if (CBZ.setRocketPlume && j.burn.userData && j.burn.userData.rocketPlume) {
        CBZ.setRocketPlume(j.burn, power, j.life, 1.35, 1.15);
        return;
      }
      j.burn.visible = power > 0.01;
      if (j.burn.material) j.burn.material.opacity = Math.max(0, Math.min(0.98, power));
      j.burn.scale.z = 0.85 + power * 2.1 + Math.sin(j.life * 34) * 0.18;
    }
    function setHeading(j, want, rate) {
      j.heading = turnToward(j.heading, want, rate * dt);
      j.dir.set(Math.sin(j.heading), 0, Math.cos(j.heading));
      j.group.rotation.order = "YXZ";
      j.group.rotation.y = j.heading;
    }
    function fly(j, speed) {
      const step = speed * dt;
      j.pos.x += j.dir.x * step; j.pos.z += j.dir.z * step;
    }
    function seekPoint(j, tx, tz, rate) {
      setHeading(j, Math.atan2(tx - j.pos.x, tz - j.pos.z), rate);
    }
    /* A FIGHT IN THE AIR IS FLOWN BY SOMEBODY (city/airpilot.js: what he sees, what
       he wants), on the player's own flight model and the player's own row. He was
       on rails here: 1.48 rad/s at any speed for nothing, always knowing where you
       are, 210 m behind you. */
    const _me = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, v: 0, hp: 1 }, _wd = { floor: 0, hit: false, missile: null }, _tl = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, _ms = { eta: 0, x: 0, y: 0, z: 0, side: 1 }, _env = { onGround: false, agl: 100, authority: 1, groundMul: 1 };
    function groundUnder(x, z) { return Math.max(CBZ.floorAt ? +CBZ.floorAt(x, z) || 0 : 0, roofTopAt(x, z)); }
    // a missile of yours that is on its way to him: how long he has, and from which side
    function missileOn(j) {
      let best = null, eta = 6;
      for (let k = 0; k < missiles.length; k++) {
        const m = missiles[k]; if (!m || !m.live || !m.byPlayer || m.strat || !m.seek) continue;
        const p = m.group.position, dx = j.pos.x - p.x, dy = j.pos.y - p.y, dz = j.pos.z - p.z, d = Math.hypot(dx, dy, dz) || 1;
        if ((dx * m.dir.x + dy * m.dir.y + dz * m.dir.z) / d < 0.8) continue;
        const t = d / Math.max(80, (m.spd || 300) - (j.dir.x * dx + j.dir.y * dy + j.dir.z * dz) / d * j.speed); if (t < eta) { eta = t; best = p; }
      }
      if (!best) return null;
      _ms.eta = eta; _ms.d = Math.hypot(best.x - j.pos.x, best.y - j.pos.y, best.z - j.pos.z); _ms.x = best.x; _ms.y = best.y; _ms.z = best.z; _ms.side = Math.sin(Math.atan2(best.x - j.pos.x, best.z - j.pos.z) - j.heading) >= 0 ? 1 : -1; return _ms;
    }
    /* ONE AT A TIME. Three of them on one tail from the first minute to the last is no
       fight (the film of 2026-12-22: 110 s of it). One has his turn; the others stay
       wide and watch. He loses it when he leaves you, when he is hit, or when he has
       had it long enough; then it is the nearest one's. And nobody goes on shooting
       at an aeroplane that is on its way down. */
    const TURN_T = 26;                     // s
    function turnTick(dt) {
      const guest = CBZ.armyHunt?.fugitive?.();
      const c = !guest && player() && player()._aircraft, up = jets.filter(function (j) { return !j.downed && j.phase === "dogfight" && j.mind; }); let h = updateJets.turn;
      if (c && c.hp <= 0) { updateJets.turn = "nobody"; return; } if (h === "nobody") h = null;
      if (h && (up.indexOf(h) < 0 || (h.turnT += dt) > TURN_T || /extend|break|dive|search/.test(h.mind.mode) && h.turnT > 4)) { if (up.length > 1 || up.indexOf(h) < 0) { h.restT = 9; h = null; } else h.turnT = 0; }
      if (!h) { const p = guest ? guest.flight : player() && player().pos; let b = 1e9; if (p) for (let i = 0; i < up.length; i++) { const j = up[i], d = Math.hypot(j.pos.x - p.x, j.pos.y - p.y, j.pos.z - p.z) + (j.restT > 0 ? 3000 : 0); if (d < b) { b = d; h = j; } } if (h) h.turnT = 0; }
      for (let i = 0; i < up.length; i++) if (up[i].restT > 0) up[i].restT -= dt;
      updateJets.turn = h;
    }
    turnTick(dt);
    function flyPilot(j, foe, dt) {
      const id = j.group.userData.unitId;
      const A = CBZ.aeroPhysics, C = CBZ.cityWingRow && (CBZ.cityWingRow(id) || CBZ.cityWingRow("jet")); if (!CBZ.airPilot || !A || !A.planeStep || !C) return null;
      const st = j.fly || (j.fly = { airspeed: Math.max(90, j.speed), thr: 1, heading: j.heading, pitch: j.pitch || 0, roll: j.roll || 0 });
      const M = j.mind || (j.mind = CBZ.airPilot.make(j.skill, (j.pos.x * 7 + j.pos.z * 13 + jetNo * 101) | 0));
      const here = groundUnder(j.pos.x, j.pos.z);
      // what stands in his way, five times a second: over it if he can still climb that, else round it on the lower side
      if ((j.eyeT = (j.eyeT || 0) - dt) <= 0) {
        j.eyeT = 0.2; j.ahead = 0; if ((j.roundT = (j.roundT || 0) - 0.2) <= 0) j.round = 0;
        for (let q = 1; q <= 3; q++) {
          // (as wide as his wings and a good deal more)
          const t = q * 1.5, r = j.speed * t, cx = j.pos.x + j.dir.x * r, cz = j.pos.z + j.dir.z * r, wx = j.dir.z * 55, wz = -j.dir.x * 55, h = Math.max(groundUnder(cx, cz), groundUnder(cx + wx, cz + wz), groundUnder(cx - wx, cz - wz)); if (q < 3) j.ahead = Math.max(j.ahead, h);
          if (h + 30 - j.pos.y > j.speed * 0.42 * Math.max(0, t - 0.6)) {
            const l = groundUnder(j.pos.x + Math.sin(st.heading + 0.7) * r, j.pos.z + Math.cos(st.heading + 0.7) * r), e = groundUnder(j.pos.x + Math.sin(st.heading - 0.7) * r, j.pos.z + Math.cos(st.heading - 0.7) * r);
            if (!j.round) j.round = l < e || (l === e && st.roll < 0) ? -1 : 1;
            j.roundT = 0.7; break;
          }
        }
      }
      _me.x = j.pos.x; _me.y = j.pos.y; _me.z = j.pos.z; _me.heading = st.heading; _me.pitch = st.pitch; _me.roll = st.roll; _me.v = st.airspeed; _me.hp = j.hp / j.maxHp;
      _wd.floor = Math.max(here, j.round ? 0 : j.ahead); _wd.hit = !!j.wasHit; j.wasHit = false; _wd.wait = !!updateJets.turn && updateJets.turn !== j; _wd.missile = missileOn(j);
      /* THE FORT'S RADAR, over the radio, every three seconds until he sees you himself. Under
         45 m the trees hide you from it: then it is somebody on the ground who saw you go over,
         every nine seconds and a few hundred metres off. */
      _wd.told = null; j.radioT = (j.radioT == null ? 0 : j.radioT) - dt;
      if (foe && j.radioT <= 0) {
        const low = foe.y - groundUnder(foe.x, foe.z) < 45, e = low ? 700 : 0; j.radioT = low ? 9 : 3;
        _tl.x = foe.x + (e ? (rng() - 0.5) * e : 0); _tl.y = foe.y; _tl.z = foe.z + (e ? (rng() - 0.5) * e : 0); _tl.vx = foe.vx || 0; _tl.vy = foe.vy || 0; _tl.vz = foe.vz || 0; _wd.told = _tl;
      }
      const o = CBZ.airPilot.think(M, _me, foe, _wd, dt);
      // (two of them do not fly into each other)
      for (let k = 0; k < jets.length; k++) { const q = jets[k]; if (q === j || q.downed || !q.pos || Math.abs(q.pos.y - j.pos.y) > 60) continue; const dx = q.pos.x - j.pos.x, dz = q.pos.z - j.pos.z; if (dx * dx + dz * dz < 110 * 110) o.roll = Math.sin(Math.atan2(dx, dz) - st.heading) >= 0 ? 1 : -1; }
      if (j.round) { o.roll = j.round; o.pitch = 1; }
      _env.agl = Math.max(3, j.pos.y - here); _env.authority = 0.6 + 0.4 * _me.hp;
      A.planeStep(st, o, dt, _env, C);
      j.heading = st.heading; j.pitch = st.pitch; j.roll = st.roll; j.speed = st.airspeed;
      const v = Math.hypot(st.vx, st.vy, st.vz) || 1; j.dir.set(st.vx / v, st.vy / v, st.vz / v);
      j.pos.x += st.vx * dt; j.pos.y = Math.max(here + 12, j.pos.y + st.vy * dt); j.pos.z += st.vz * dt;
      j.group.rotation.order = "YXZ"; j.group.rotation.set(-j.pitch, j.heading, j.roll);
      return o;
    }
    function fireJet(j, airborneMode) {
      if (!airborneMode && j.fired) return;
      const t = aimPoint(); if (!t) return;
      if (!airborneMode) j.fired = true;
      const seekJet = function () {
        const SP = player(); if (!SP) return null;
        const pc = SP._aircraft && !SP._aircraft.destroyed ? SP._aircraft : null;
        const py = (SP.pos.y || 0) + 1.4;
        if (!pc && CBZ.clearLineOfFire && !CBZ.clearLineOfFire(j.pos.x, j.pos.y - 0.5, j.pos.z, SP.pos.x, py, SP.pos.z)) return null;
        // Slight velocity lead for airborne targets
        const leadT = pc ? 0.18 : 0;
        return {
          x: SP.pos.x + ((pc && pc.vx) || 0) * leadT,
          y: py + ((pc && pc.vy) || 0) * leadT,
          z: SP.pos.z + ((pc && pc.vz) || 0) * leadT,
        };
      };
      seekJet.turnRate = airborneMode ? 3.2 : 2.1;
      const aimT = airborneMode
        ? { x: t.x + (t.vx || 0) * 0.4, y: (t.y || 1.4) + (t.vy || 0) * 0.4, z: t.z + (t.vz || 0) * 0.4 }
        : t;
      launchMissile(
        j.pos.x + j.dir.x * 6.4, j.pos.y - 0.35 + j.dir.y * 6.4, j.pos.z + j.dir.z * 6.4,
        aimT, false, seekJet, "aam",
        { baseSpeed: j.speed || JET_SPEED, maxLife: airborneMode ? 6.5 : 4.8 }
      );
      if (CBZ.sfx && CBZ.player) {
        const d = Math.hypot(j.pos.x - CBZ.player.pos.x, j.pos.y - (CBZ.player.pos.y || 0), j.pos.z - CBZ.player.pos.z);
        CBZ.sfx("rumble", { dist: d, ghost: true });
      }
    }
    // his cannon: along his nose, and it hits what is there (city/airfight.js)
    const _rd = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, mine: false, by: null, dmg: 5, r: 5 };
    function fireJetCannon(j) {
      if (!CBZ.airFight) return;
      _rd.x = j.pos.x + j.dir.x * 7; _rd.y = j.pos.y + j.dir.y * 7; _rd.z = j.pos.z + j.dir.z * 7; _rd.dx = j.dir.x; _rd.dy = j.dir.y; _rd.dz = j.dir.z;
      _rd.vx = j.dir.x * j.speed; _rd.vy = j.dir.y * j.speed; _rd.vz = j.dir.z * j.speed; _rd.by = j; CBZ.airFight.fire(_rd);
      if (CBZ.muzzleFlash && (j.gunBurst & 1)) { try { CBZ.muzzleFlash({ x: _rd.x, y: _rd.y, z: _rd.z }, { scale: 1.6, dir: j.dir, life: 0.04 }); } catch (e) {} }
      if (CBZ.sfx && (j.gunBurst & 1)) { const P0 = CBZ.player, d = P0 && P0.pos ? Math.hypot(P0.pos.x - _rd.x, P0.pos.y - _rd.y, P0.pos.z - _rd.z) : 999; if (d < 700) CBZ.sfx("shoot_lmg", { dist: d, ghost: true, pitch: 0.7, volume: 0.9 }); }
    }

    for (let i = jets.length - 1; i >= 0; i--) {
      const j = jets[i];
      j.life += dt;
      if (j.downed) {
        // (45 s of FALLING. It was 45 s since he took off: whoever had flown longer than that was gone in the
        // frame he was hit, no fall, nobody under a parachute, the pilot booked dead)
        if (fallJet(j, dt) || (j.fallen ? j.fallen.t > 45 : j.life > 45)) { despawnJet(j, true); jets.splice(i, 1); }
        continue;
      }
      // (back on its stand, or called off before it moved: its pilot stays in it until nobody looks)
      if (j.phase === "stood") {
        plume(j, Math.max(0, 0.25 - j.phaseT * 0.05)); j.phaseT += dt;
        if (!CBZ.unseen || CBZ.unseenAge(j, j.group)) { despawnJet(j, false); jets.splice(i, 1); }
        continue;
      }
      if ((stars < JET_STAR || g.state !== "playing") && j.phase !== "return" && j.phase !== "landing" && j.phase !== "taxiHome") {
        if (j.phase === "spool") { j.phase = "stood"; j.phaseT = 0; continue; }
        if (j.phase === "board") { despawnJet(j, false); jets.splice(i, 1); continue; }
        j.phase = "return"; j.phaseT = 0;
      }

      j.phaseT = (j.phaseT || 0) + dt;
      if (j.phase === "board") {
        const r2 = boardTick(j, dt);
        if (r2 === "lost") { despawnJet(j, false); jets.splice(i, 1); continue; }
        if (r2 === "aboard") { boardSeat(j, true); j.phase = "spool"; j.phaseT = 0; }
        continue;
      }
      if (j.phase === "spool") {
        j.launchT -= dt;
        plume(j, 0.22 + (1 - Math.max(0, j.launchT) / 2.6) * 0.65);
        if (j.launchT <= 0) { j.phase = "taxi"; j.phaseT = 0; }
        continue;
      }
      if (j.phase === "taxi") {
        setHeading(j, 0, 0.95); j.speed += (10 - j.speed) * Math.min(1, dt * 2.2);
        if (Math.abs(angleDelta(j.heading, 0)) < 0.24) fly(j, j.speed);
        plume(j, 0.55);
        if (j.pos.z >= j.home.z + 20 || j.phaseT > 6.5) { j.phase = "lineup"; j.phaseT = 0; }
        continue;
      }
      if (j.phase === "lineup") {
        setHeading(j, Math.PI / 2, 0.9); j.speed += (9 - j.speed) * Math.min(1, dt * 2.4);
        if (Math.abs(angleDelta(j.heading, Math.PI / 2)) < 0.14) { j.phase = "takeoff"; j.phaseT = 0; j._rollX = j.pos.x; }
        plume(j, 0.7);
        continue;
      }
      const liveAim = fighterAim();
      if (liveAim) { j.target.x = liveAim.x; j.target.y = liveAim.y || 1.2; j.target.z = liveAim.z; }
      const airDogfight = !!(liveAim && liveAim.airborne);

      if (j.phase === "takeoff") {
        setHeading(j, Math.PI / 2, 0.45);
        const accelTO = airDogfight ? 36 : 22;
        const maxTO = airDogfight ? 115 : 78;
        j.speed = Math.min(maxTO, j.speed + accelTO * dt); fly(j, j.speed);
        if (j.speed > 42) j.pos.y += Math.min((airDogfight ? 14 : 8.5) * dt, 22 - j.pos.y);
        j.pitch = j.speed > 42 ? 0.16 : 0;
        j.group.rotation.order = "YXZ";
        j.group.rotation.x += (-j.pitch - j.group.rotation.x) * Math.min(1, dt * 3.0);
        plume(j, airDogfight ? 1.15 : 0.95);
        if (j.pos.y > 16 || j.pos.x - (j._rollX || j.pos.x) > 125) {
          j.phase = airDogfight ? "dogfight" : "inbound"; j.fly = null;
          j.phaseT = 0;
        }
        continue;
      }

      // Seamlessly transition between ground-strafe and 3D air-to-air dogfight
      // if the player takes off or lands mid-pursuit.
      // (called home and called back: whoever is whole and has fuel turns round)
      const back = j.phase === "return" && stars >= JET_STAR && j.hp >= j.maxHp * 0.4 && j.life < 260 && j.pos.y > 25;
      if (airDogfight && (back || j.phase === "inbound" || j.phase === "attack" || j.phase === "egress")) {
        j.phase = "dogfight"; j.phaseT = 0; j.fly = null;
      } else if (!airDogfight && j.phase === "dogfight") {
        j.phase = "inbound"; j.phaseT = 0; j.fly = null;
      }

      if (j.phase === "dogfight") {
        const o = flyPilot(j, liveAim, dt); if (!o) { j.phase = "inbound"; continue; }
        // A PILOT WHO SEES YOU SEES YOU: your stars do not go grey while he is behind you
        // (city/armyhunt.js: every eye of theirs is one "last seen"). They did, in the
        // middle of a turning fight, and he broke off and landed.
        if (j.mind.t - j.mind.knows < 1 && (j.sayT = (j.sayT || 0) - dt) <= 0 && CBZ.armyEyes && CBZ.armyEyes.report) { j.sayT = 0.5; CBZ.armyEyes.report("air", j); }
        plume(j, 0.35 + 0.85 * (j.fly.thr || 0)); if (CBZ.airWound) CBZ.airWound.smoke(j, dt);
        j.missileCD = (j.missileCD || 0) - dt; j.gunCD = Math.max(-dt, (j.gunCD || 0) - dt);      // (what he has not fired is not saved up: after ten quiet seconds a rookie let two hundred rounds go in four frames, 193 health in half a second, r40)
        // This seeker follows the host's cockpit. Interceptors use their
        // networked cannon when the fugitive is a remote pilot.
        if (o.missile && liveAim && !liveAim.remote && j.ammo > 0 && j.missileCD <= 0) { j.ammo--; j.missileCD = 7 + rng() * 5; j.mind.lock = 0; fireJet(j, true); if (CBZ.armyEyes && CBZ.armyEyes.radio) CBZ.armyEyes.radio("fox"); }
        if (o.flare && j.flares > 0 && CBZ.airFight) { j.flares--; CBZ.airFight.flares(j, j.pos.x, j.pos.y, j.pos.z, j.dir.x * j.speed, j.dir.y * j.speed, j.dir.z * j.speed); }
        // a burst is half a second, then he looks where it went
        if ((j.gunBurst || 0) <= 0 && o.gun && j.gunCD <= 0) j.gunBurst = 8 + ((rng() * 5) | 0);
        while (j.gunBurst > 0 && j.gunCD <= 0) { fireJetCannon(j); j.gunCD += --j.gunBurst > 0 ? 0.05 : 0.7 + rng() * 0.7; }
        // home: badly hit and got away, or the fuel is gone
        if ((j.hp < j.maxHp * 0.4 && o.mode !== "dive" && o.mode !== "break") || j.life > 260) { j.phase = "return"; j.phaseT = 0; }
      } else if (j.phase === "inbound" || j.phase === "attack") {
        const d = Math.hypot(j.target.x - j.pos.x, j.target.z - j.pos.z);
        seekPoint(j, j.target.x, j.target.z, j.phase === "attack" ? 0.48 : 0.62);
        j.speed += (JET_SPEED - j.speed) * Math.min(1, dt * 0.9); fly(j, j.speed);
        const safe = Math.max(JET_Y, roofTopAt(j.pos.x, j.pos.z) + 10,
          liveAim ? (liveAim.y || 0) + 18 : 0);
        j.pos.y += (safe - j.pos.y) * Math.min(1, dt * 0.8);
        j.pitch = 0;
        j.group.rotation.x += (0 - j.group.rotation.x) * Math.min(1, dt * 2);
        j.group.rotation.z = Math.max(-0.42, Math.min(0.42, angleDelta(j.group.rotation.y, Math.atan2(j.target.x - j.pos.x, j.target.z - j.pos.z)) * -0.8));
        plume(j, 0.95);
        if (j.phase === "inbound" && d < 105) { j.phase = "attack"; j.phaseT = 0; }
        // (at a man in the street it comes over low and loud, and drops nothing: city/armyhunt.js air)
        if (j.phase === "attack" && d < 68 && !CBZ.armyHunt?.fugitive?.() && (!CBZ.armyEyes || !CBZ.armyEyes.air || CBZ.armyEyes.air.may("missile"))) fireJet(j, false);
        if (j.phase === "attack" && ((j.fired && j.phaseT > 2.6) || j.phaseT > 9)) { j.phase = "egress"; j.phaseT = 0; }
      } else if (j.phase === "egress") {
        j.speed += (JET_SPEED - j.speed) * Math.min(1, dt); fly(j, j.speed);
        j.pos.y += (JET_Y + 12 - j.pos.y) * Math.min(1, dt * 0.7);
        j.group.rotation.z *= Math.pow(0.05, dt); plume(j, 0.92);
        if (j.phaseT > 3.5) { j.phase = "return"; j.phaseT = 0; }
      } else if (j.phase === "return") {
        if (CBZ.airWound) CBZ.airWound.smoke(j, dt);
        const ax = j.home.x - 95, az = j.home.z + 22;
        const d = Math.hypot(ax - j.pos.x, az - j.pos.z);
        seekPoint(j, ax, az, 0.72);
        // (out of a fight he goes home as fast as it will go, not at the speed of a landing)
        j.speed += ((airDogfight && d > 900 ? 330 : 88) - j.speed) * Math.min(1, dt * 0.8); fly(j, j.speed);
        const safe = Math.max(36, roofTopAt(j.pos.x, j.pos.z) + 10);
        j.pos.y += (safe - j.pos.y) * Math.min(1, dt * 0.65);
        j.pitch *= Math.pow(0.05, dt); j.roll *= Math.pow(0.05, dt);
        j.group.rotation.x *= Math.pow(0.05, dt); j.group.rotation.z *= Math.pow(0.05, dt);
        plume(j, 0.72);
        if (d < 80) { j.phase = "landing"; j.phaseT = 0; }
      } else if (j.phase === "landing") {
        const runwayZ = j.home.z + 22;
        const tx = j.home.x + 8, tz = runwayZ;
        seekPoint(j, tx, tz, 0.58 + 0.9 * Math.max(0, Math.min(1, (60 - j.speed) / 40)));      // (slow, he comes round tighter: he could orbit his own runway)
        const d = Math.hypot(tx - j.pos.x, tz - j.pos.z);
        const targetSpeed = Math.max(16, Math.min(48, d * 0.55));
        j.speed += (targetSpeed - j.speed) * Math.min(1, dt * 1.2); fly(j, j.speed);
        const wantY = Math.max(0, Math.min(14, d * 0.11));
        j.pos.y += (wantY - j.pos.y) * Math.min(1, dt * 0.9);
        j.group.rotation.x += ((j.pos.y > 1 ? 0.08 : 0) - j.group.rotation.x) * Math.min(1, dt * 2);
        j.group.rotation.z *= Math.pow(0.05, dt);
        plume(j, 0.42);
        // (on the ground and near it is there: at sixteen metres a second he turned circles
        // of twenty-seven round a spot he had to come within eight of, for ever)
        if ((d < 8 || (d < 70 && j.speed < 24)) && j.pos.y < 1.3 + d * 0.06) { j.pos.y = 0; j.phase = "taxiHome"; j.phaseT = 0; j.speed = 7; }
      } else if (j.phase === "taxiHome") {
        const d = Math.hypot(j.home.x - j.pos.x, j.home.z - j.pos.z);
        seekPoint(j, j.home.x, j.home.z, 0.7);
        j.speed += (Math.min(7, d * 0.8) - j.speed) * Math.min(1, dt * 2); fly(j, Math.max(0, j.speed));
        j.pos.y = 0; j.group.rotation.x *= Math.pow(0.03, dt); j.group.rotation.z = 0; plume(j, 0.25);
        if (d < 0.8) { j.phase = "stood"; j.phaseT = 0; continue; }
      }

      // Twin wingtip contrails in high-speed flight (makes chasing jets readable from >1 km!)
      updateJetContrails(j);

      // The aero layer still supplies ground-effect/AoA telemetry while the
      // route state machine supplies the actual authored departure/return path.
      if (CBZ.aeroPhysics && j.pos.y > 0.5) {
        const A = CBZ.aeroPhysics;
        const groundY = Math.max(CBZ.floorAt ? CBZ.floorAt(j.pos.x, j.pos.z) : 0, roofTopAt(j.pos.x, j.pos.z));
        const gMul = A.groundEffectMul(Math.max(0, j.pos.y - groundY), 10.8);
        const aero = A.aeroForces({ x: 0, y: 0, z: Math.max(1, j.speed) }, { liftScale: 0.0009, groundMul: gMul });
        j.pos.y += (gMul - 1) * 1.4 * dt; j._aoa = aero.aoaDeg;
      }
    }
  }



  // ----------------------------------------------------------- main tick -----
  let jetCD = 6;
  function teardown(keepPlayer) {
    pilots.length = 0;
    airKills = 0;
    despawnHeli();
    for (const j of jets) despawnJet(j);
    jets.length = 0;
    for (let i = missiles.length - 1; i >= 0; i--) {
      if (keepPlayer === true && missiles[i].byPlayer) continue;
      freeMissile(missiles[i]); missiles.splice(i, 1);
    }
    _fortStreamEnsured = false;
    jetCD = 6;
  }
  function recall() {
    // "board" IS A STILL-ON-THE-PAD PHASE, exactly like "spool", and this
    // function predates it. MEASURED, and it is the bug the ratchet's own
    // instrumentation caught: a wanted reset flew a gunship and a fighter
    // "home" from pads they had never left while their named crews — Hank
    // Adeyemi, Yara Novak — were still on foot halfway across the apron,
    // permanently flagged `_milBoarding`, so island_military.js went on
    // yielding to a boarding beat nobody was running. A craft nobody has
    // boarded is not recalled; it is GIVEN BACK.
    if (heli && !heli.downed) {
      if (heli.phase === "board") { despawnHeli(false); heliBoardCD = 3; }
      else if (heli.phase !== "stood") {
        heli.phase = "return";
        if (heli.searchlight) heli.searchlight.setVisible(false);
        else { heli.pool.visible = false; heli.cone.visible = false; }
      }
    }
    for (let i = 0; i < jets.length; i++) if (jets[i] && !jets[i].downed) {
      if (jets[i].phase === "stood") continue;
      if (jets[i].phase === "spool") { jets[i].phase = "stood"; jets[i].phaseT = 0; }
      else if (jets[i].phase === "board") {
        // Still on its parking spot: shut it down immediately; nothing moved.
        despawnJet(jets[i], false); jets.splice(i--, 1);
      } else { jets[i].phase = "return"; jets[i].phaseT = 0; }
    }
    // the police response's rounds go; a cruise or ballistic strike already
    // in the air is not the wanted level's to call back
    for (let i = missiles.length - 1; i >= 0; i--) if (!missiles[i].strat) { freeMissile(missiles[i]); missiles.splice(i, 1); }
    jetCD = 5; airKills = 0;
  }
  // expose a clean kill switch + air-threat & missile telemetry APIs
  CBZ.cityClearAircraft = teardown;
  CBZ.cityMissileStats = function () {
    return Object.assign({ live: missiles.length }, missileStats);
  };
  CBZ.cityAirThreats = function () {
    const P = player();
    const px = P ? P.pos.x : 0, py = P ? (P.pos.y || 0) : 0, pz = P ? P.pos.z : 0;
    const out = { jets: [], helis: [], missiles: [] };
    for (let i = 0; i < jets.length; i++) {
      const j = jets[i];
      if (!j || j.downed || !j.pos) continue;
      if (j.phase === "board" || j.phase === "spool" || j.phase === "taxi" || j.phase === "lineup" || j.phase === "taxiHome" || j.phase === "stood") continue;
      const dx = j.pos.x - px, dy = j.pos.y - py, dz = j.pos.z - pz;
      out.jets.push({
        id: i, x: j.pos.x, y: j.pos.y, z: j.pos.z,
        vx: j.dir.x * (j.speed || 0), vy: j.dir.y * (j.speed || 0), vz: j.dir.z * (j.speed || 0),
        heading: j.heading || 0, pitch: j.pitch || 0, roll: j.roll || 0,
        speed: j.speed || 0, phase: j.phase, ammo: j.ammo || 0,
        mode: j.mind && j.phase === "dogfight" ? j.mind.mode : null, lock: j.mind && j.ammo > 0 && j.missileCD < 1 ? j.mind.lock || 0 : 0, pilot: j.mind && CBZ.airPilot ? CBZ.airPilot.name(j.mind) : null,
        dist: Math.hypot(dx, dy, dz), hp: j.hp, maxHp: j.maxHp,
        label: j.sourceRec?.model?.name || "F-35",
      });
    }
    if (heli && !heli.downed && heli.pos && heli.phase !== "board" && heli.phase !== "spool" && heli.phase !== "stood") {
      const dx = heli.pos.x - px, dy = heli.pos.y - py, dz = heli.pos.z - pz;
      out.helis.push({
        kind: "gunship", x: heli.pos.x, y: heli.pos.y, z: heli.pos.z,
        heading: heli.group ? heli.group.rotation.y : 0,
        speed: heli.speed || 0, phase: heli.phase,
        dist: Math.hypot(dx, dy, dz), hp: heli.hp, maxHp: heli.maxHp,
        label: "AH-64",
      });
    }
    for (let i = 0; i < missiles.length; i++) {
      const m = missiles[i];
      if (!m || !m.live || m.byPlayer || m.strat || !m.group) continue;
      const mp = m.group.position;
      const dx = mp.x - px, dy = mp.y - py, dz = mp.z - pz;
      const d = Math.hypot(dx, dy, dz);
      const spd = m.spd || m.speed || missileSpd();
      const closing = d > 0.5 ? -((dx * m.dir.x + dy * m.dir.y + dz * m.dir.z) / d) * spd : spd;
      out.missiles.push({
        x: mp.x, y: mp.y, z: mp.z,
        dx: m.dir.x, dy: m.dir.y, dz: m.dir.z,
        speed: spd, dist: d, closing: closing,
        inbound: closing > 25 && d < 1400,
        type: m.type,
      });
    }
    return out;
  };

  CBZ.onUpdate(42, function (dt) {
    if (islesOn()) {
      // the player's rounds only (the city's air force stays home)
      if (heli || jets.length) teardown();
      const r = root();
      if (r && missiles.length) updateMissiles(dt, r);
      return;
    }
    if (g.mode !== "city") { if (heli || jets.length || missiles.length) teardown(); return; }
    // multiplayer guest: the shared wanted level must not spawn a LOCAL gunship
    if (CBZ.net && CBZ.net.noSim()) {
      const guest = CBZ.net.guest?.();
      if (heli || jets.length || (!guest && missiles.length)) teardown(guest);
      if (guest && missiles.length) {
        const r = root();
        if (r) updateMissiles(dt, r, true);
      }
      return;
    }
    const r = root(); if (!r) return;
    if (!cleanupBound) {
      cleanupBound = true;
      // Wanted reset recalls surviving crews; it does not erase them mid-flight.
      if (CBZ.cityWantedReset && !CBZ.cityWantedReset._airWrapped) {
        const orig = CBZ.cityWantedReset;
        CBZ.cityWantedReset = function () { const out = orig.apply(this, arguments); recall(); return out; };
        CBZ.cityWantedReset._airWrapped = true;
      }
    }
    const guest=CBZ.armyHunt?.fugitive?.();
    const stars = guest ? 5 : CBZ.jurisdiction?.canDeploy() === false ? 0 : g.wanted | 0;
    const playing = g.state === "playing";

    updateHeli(dt, r);

    // JETS: request real Fort Brandt F-35 airframes at 5 stars. When the player
    // is airborne, stream Fort Brandt + prioritize fighters so interceptors
    // scramble promptly from anywhere over the city and engage up to 3-strong.
    if (stars >= JET_STAR && playing) {
      if (!farFlies()) holdFortBrandt();                 // the base stays streamed while the response lasts (see ensureFortBrandtAir); far from it nobody needs it (farClaim)
      const P0 = guest ? guest.actor : player();
      const airTarget = guest ? !!guest.flight : !!(P0 && P0._aircraft && !P0._aircraft.destroyed && !P0._aircraft.onGround);
      const jetCap = airTarget ? MAX_JETS_AIR : MAX_JETS;
      // (who is falling does not fly any more: three wrecks on their way down held the next three on the ground, and
      // whoever shot well turned over an empty country for twelve seconds, r45)
      let flying = 0; for (let i = 0; i < jets.length; i++) if (!jets[i].downed) flying++;
      if (airTarget && flying === 0 && jetCD > 0.6) jetCD = 0.6;
      jetCD -= dt;
      if (jetCD <= 0 && flying < jetCap && fighterAim()) {
        const j = makeJet();
        if (j) {
          jets.push(j);
          jetCD = airTarget ? (3.5 + rng() * 2.5) : (7 + rng() * 5);
        } else {
          // Fort Brandt may still be streaming/building fighters — retry swiftly
          jetCD = airTarget ? 1.0 : 2.5;
        }
      }
    } else {
      _fortStreamEnsured = false;
      jetCD = 5;
    }
    updateJets(dt, r);
    updateMissiles(dt, r);
    sweepBoarders();
  });

  // ---- THE RATCHET --------------------------------------------------------
  // CBZ.heliAudit() — every rotorcraft the sim is flying right now, measured,
  // not asserted. `uncrewed` (an airborne helicopter with nobody in it) and
  // `belowRoofline` (a helicopter inside the building it is passing over) are
  // the two that must trend to ZERO and may only ever go DOWN. The others are
  // census: meanAGL / meanSpeed / orbitR are what the owner asked to be
  // "correct", so they are reported as numbers you can read rather than as a
  // claim in a comment. Every fleet owner pushes ONE provider into
  // CBZ.heliFleet, so a new rotorcraft appears here with no edit to this
  // function — and a fleet whose module did not load simply is not counted.
  /* CBZ.airCrewAudit() — DID ANYBODY WALK? The ratchet this wave exists to
     drive: `teleported` is the number of aircrew this session that went from
     the ground to a seat without crossing the distance between, and it is
     pinned at 0 in tools/math-gate.mjs. It is a COUNTER, not a snapshot, so a
     "fix" that simply stops scrambling anybody cannot pass — `walked` has to
     climb for the response to exist at all.

     `remaining` is the census of scramble paths that still seat a body
     instantly, counted file by file rather than guessed (the propUseAudit
     lesson). One is left and it is named, not hidden: strategic.js's nuclear
     sortie repositions the B-2 to its run-in point in the same call that seats
     the pilot, so a boarding beat there is a change to the sortie's geometry,
     not a change to its crewing — the next wave that opens that file owes it. */
  const AIR_CREW_INSTANT = [
    "strategic:nuclear-sortie",     // strategic.js:2836 — airSeatActor on the ordering frame
  ];
  CBZ.airCrewAudit = function () {
    let boarding = 0, seated = 0;
    const count = function (c) {
      if (!c || !c.crew) return;
      for (let i = 0; i < c.crew.length; i++) {
        const k = c.crew[i];
        if (!k || !k.actor || k.actor.dead) continue;
        // ASK THE SEAT, NOT THE PHASE. Counting "this craft is past the board
        // phase" as seated reported two men in a cockpit they had never
        // reached, which is precisely the fiction this wave exists to delete.
        if (k.seated) seated++; else boarding++;
      }
    };
    count(heli);
    for (let i = 0; i < jets.length; i++) count(jets[i]);
    return {
      // THE RATCHET: a seat taken in front of the player without the walk.
      // `unwatched` is the deliberate out-of-view shortcut and is census, not
      // a fail — see BOARD_VIEW.
      teleportedInView: _boardStat.teleported,
      teleported: _boardStat.teleported,          // legacy name, same number
      unwatched: _boardStat.unwatched,
      started: _boardStat.started, walked: _boardStat.walked,
      timedOut: _boardStat.timedOut, killedBoarding: _boardStat.killed,
      boarding: boarding, seated: seated,
      viewRadius: BOARD_VIEW,
      instantSites: AIR_CREW_INSTANT.length, remaining: AIR_CREW_INSTANT.slice(),
      enabled: boardOn(),
    };
  };

  CBZ.heliAudit = function () {
    const out = { helis: 0, crewed: 0, uncrewed: 0, meanAGL: 0, meanSpeed: 0, orbitR: 0, belowRoofline: 0, byRole: {} };
    let aglSum = 0, spdSum = 0, rSum = 0, rN = 0;
    const list = CBZ.heliFleet || [];
    for (let i = 0; i < list.length; i++) {
      let rows = null;
      try { rows = list[i](); } catch (e) { rows = null; }
      if (!rows || !rows.length) continue;
      for (let k = 0; k < rows.length; k++) {
        const h = rows[k];
        if (!h) continue;
        out.helis++;
        out.byRole[h.role] = (out.byRole[h.role] || 0) + 1;
        if (h.crew > 0) out.crewed++; else out.uncrewed++;
        aglSum += h.agl || 0; spdSum += h.speed || 0;
        if (h.orbitR > 0) { rSum += h.orbitR; rN++; }
        if (h.roofTop > 0 && h.y < h.roofTop) out.belowRoofline++;
      }
    }
    if (out.helis) { out.meanAGL = +(aglSum / out.helis).toFixed(1); out.meanSpeed = +(spdSum / out.helis).toFixed(1); }
    if (rN) out.orbitR = +(rSum / rN).toFixed(1);
    return out;
  };
  CBZ.heliFleet.push(function () {
    if (!heli || !heli.pos || !heli.group || !heli.group.parent) return null;
    const gy = Math.max(CBZ.floorAt ? (+CBZ.floorAt(heli.pos.x, heli.pos.z) || 0) : 0, 0);
    const SPEC = GS();
    let crew = 0;
    for (let i = 0; i < (heli.crew || []).length; i++) if (heli.crew[i].actor && !heli.crew[i].actor.dead) crew++;
    if (!crew && heli.pilot && !heli.pilot.dead) crew = 1;
    const post = heli._eng || 0;
    return [{
      role: "gunship", x: heli.pos.x, y: heli.pos.y, z: heli.pos.z,
      agl: heli.pos.y - gy,
      speed: heli.phase === "orbit" ? (SPEC.vSearch + (SPEC.v - SPEC.vSearch) * post) : SPEC.cruise,
      orbitR: heli.phase === "orbit" ? (SPEC.orbitRSearch + (SPEC.orbitR - SPEC.orbitRSearch) * post) : 0,
      crew: crew, roofTop: roofTopAt(heli.pos.x, heli.pos.z), downed: !!heli.downed,
    }];
  });

  // Read-only runtime evidence for the gameplay QA harness and minimap/debug
  // tooling.  It exposes identity + phase, never mutable craft internals.
  CBZ.cityMilitaryAirResponse = function () {
    return {
      helicopter: heli ? {
        phase: heli.phase, pilot: heli.pilot && heli.pilot.name,
        source: heli.sourceRec && vehLabel(heli.sourceRec),
        x: heli.pos.x, y: heli.pos.y, z: heli.pos.z,
      } : null,
      jets: jets.map(function (j) { return {
        phase: j.phase, pilot: j.pilot && j.pilot.name,
        source: j.sourceRec && vehLabel(j.sourceRec),
        x: j.pos.x, y: j.pos.y, z: j.pos.z,
      }; }),
    };
  };

  function vehLabel(rec) {
    return rec && rec.model && rec.model.name || rec && rec.kind || "aircraft";
  }

  // ordnance-bus adoption, declared at LOAD (CBZ.blastAudit()). An ARRAY
  // because this file loads before systems/impactbus.js does.
  (CBZ.ordnanceBusSites = CBZ.ordnanceBusSites || []).push("air:missile-pool");
})();
