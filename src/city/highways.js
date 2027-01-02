/* ============================================================
   city/highways.js — THE FREEWAY BUILDER.

   CBZ.buildHighway(root, opts) is the one builder every causeway, approach
   road and the continental network (highwaynet.js) calls. It returns its
   record SYNCHRONOUSLY (drivable city.roads records, footprint, deckTop) and
   builds its GEOMETRY LATE — in one landmass pass after the continent has
   published the coast (order 97.5). That is not a convenience, it is the only
   way to be honest: whether a stretch of deck crosses water, which other roads
   T into it, where the towns are — none of that exists when an island module
   at order 30 calls this. Built late, every highway knows all of it.

   THE CROSS-SECTION (paved roads; dirt tracks stay plain)
     lanes as the record says (traffic drives CBZ.roadLanes' lane centres —
     the paint is laid on exactly those offsets), a 3 m outer shoulder with a
     solid white edge line and milled rumble strips, an inner shoulder with a
     yellow edge line, 3 m dashes on a 12 m cycle, raised pavement markers,
     and on divided roads an F-shape concrete median barrier. The surface and
     the paint are city/road_look.js's; gravel lies against the edge. The last
     40 m before a town's street are lanes only (CBZ.highwayEnds, for joins). The shoulder is
     ADDED outside the record's travelled way, so a 24 m causeway record keeps
     every lane where it was; the deck is simply wider than the old ribbon.

   WATER: a deck 0.56 m over the sea is a CAUSEWAY ON FILL, so that is what
   it is drawn as: rip-rap armour stone from the shoulder down below the
   waterline on every side the coast oracle says is sea, and a W-beam
   guardrail on posts along it. (The old suspension-bridge dressing hung a
   26 m tower and a catenary off a deck lying ON the water — a bridge with no
   clearance is not a bridge. It is gone; the network's real bridge is the
   interchange flyover, city/interchange.js.)

   BENDS on the network are SUPERELEVATED (banked toward the centre, 4 %),
   and the bank is solid: a ground-height provider (worldmap.js
   registerCityGroundHeight) serves the same surface to feet, AI wheels and
   the player car, with a 1:2 fill slope outside the raised edge.

   PHYSICS OF THE FURNITURE: every barrier, guardrail and sound wall that is
   drawn is solid (CBZ.orientedCollider, height-banded), and nothing that is
   not drawn is. Colliders are only placed on straight axis-aligned runs,
   where AI lane-followers stay inside the lines; on filleted bends the
   furniture is visual only (cars follow the drawn bend: city/roadrules.js
   CBZ.roadLines). Every junction
   another road record makes with a highway gaps the barrier and the edge
   furniture, so traffic can still turn.

   DRAW CALLS: geometry is merged per ~400 m CHUNK per highway (deck, paint,
   furniture = 3 calls, each chunk frustum-culls on its own bounds); paint and
   furniture of chunks far from the camera are hidden by a tiny distance pass.
   All highways share one material per kind. Gantry steel and the one sign
   atlas are two draws for the whole world.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const CHUNK = 400;             // metres of route per merged chunk
  const STEP = 8;                // station spacing (deck/furniture sampling)
  const SHOULDER_OUT = 3.0;      // paved outer shoulder on multi-lane roads
  const BANK = 0.04;             // superelevation cross-slope on network bends
  const RUNOFF = 70;             // metres of bank runoff either side of an arc
  const LIP = 0.7;               // the gravel against the deck's edge, down to the ground
  const TOWN_END = 40;           // where a highway hands its shoulders, median and edge lines over to a town's street
  const HEAD_R = 13;             // a turning circle at a free end: a truck gets round in 26 m
  // (paint/furniture chunks hide past the eye's fog, core/sight.js: the old
  //  650 m gate dropped gantry signs and rails inside a 1000-1400 m fog)

  let _highways = [];
  let _pending = [];
  let _lateDone = false;
  CBZ.cityHighways = function () { return _highways; };
  /* WHICH REGIONS A HIGHWAY IS WALLED OFF FROM (the sound walls in buildHighway, WALL_LAT outside the edge line, on the
     side of a town less than WALL_REACH off, never on the town's own ground): a small town, not an airfield, whose
     name also has "port" in it. CBZ.soundWallNear: may one stand at a point of that line (x, z), seen from the road at
     (px, pz)? Whoever puts something up beside a highway asks this (frontier/places.js F.signSpot). */
  const WALL_LAT = 5, WALL_REACH = 150;
  function walledTown(r) {
    if (!r || r.kind !== "rect" || r.underlay) return false;
    if (/bridge|causeway|link|approach/i.test(r.name || "")) return false;
    const area = (r.maxX - r.minX) * (r.maxZ - r.minZ), says = (r.subtitle || "") + " " + (r.name || "");
    return area < 900 * 900 && !/airport|airfield/i.test(says) && /city|town|district|strip|flats|port|village|harbor/i.test(says);
  }
  function soundWallNear(towns, x, z, px, pz) {
    for (const r of towns) if (x > r.minX - 6 && x < r.maxX + 6 && z > r.minZ - 6 && z < r.maxZ + 6) return false;   // never inside the town
    for (const r of towns) {
      const dx = Math.max(r.minX - x, 0, x - r.maxX), dz = Math.max(r.minZ - z, 0, z - r.maxZ);
      // the town must lie on THIS side of the road
      if (Math.hypot(dx, dz) < WALL_REACH && ((r.minX + r.maxX) / 2 - px) * (x - px) + ((r.minZ + r.maxZ) / 2 - pz) * (z - pz) > 0) return true;
    }
    return false;
  }
  CBZ.soundWallNear = function (towns, x, z, px, pz) { return soundWallNear(towns.filter(walledTown), x, z, px, pz); };
  CBZ.soundWallLat = WALL_LAT;

  // ============================================================
  //  SMOOTH POLYLINE (highwaynet): fillet every interior corner into an arc
  //  (radius: the waypoint's own `r`, else the route's).
  // ============================================================
  CBZ.highwaySmoothPath = function (pts, radius, step) {
    radius = radius || 60; step = step || 9;
    if (!pts || pts.length < 3) return (pts || []).map(function (p) { return { x: p.x, z: p.z }; });
    const out = [{ x: pts[0].x, z: pts[0].z }];
    for (let i = 1; i < pts.length - 1; i++) {
      const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
      let ax = p1.x - p0.x, az = p1.z - p0.z, bx = p2.x - p1.x, bz = p2.z - p1.z;
      const la = Math.hypot(ax, az) || 1e-6, lb = Math.hypot(bx, bz) || 1e-6;
      ax /= la; az /= la; bx /= lb; bz /= lb;
      const dot = Math.max(-1, Math.min(1, ax * bx + az * bz));
      const turn = Math.acos(dot);
      if (turn < 0.02) { out.push({ x: p1.x, z: p1.z }); continue; }
      // a waypoint may carry its own radius (highwaynet.js: the sweeping
      // corners and the long shallow S-bends across open country)
      let r = p1.r || radius, t = r * Math.tan(turn / 2);
      const tMax = Math.min(la * 0.45, lb * 0.45);
      if (t > tMax) { t = tMax; r = t / Math.tan(turn / 2); }
      const Ax = p1.x - ax * t, Az = p1.z - az * t;
      const Bx = p1.x + bx * t, Bz = p1.z + bz * t;
      const s = (ax * bz - az * bx) >= 0 ? 1 : -1;
      const Cx = Ax + (-az * s) * r, Cz = Az + (ax * s) * r;
      const a0 = Math.atan2(Az - Cz, Ax - Cx);
      let sweep = Math.atan2(Bz - Cz, Bx - Cx) - a0;
      while (sweep > Math.PI) sweep -= 2 * Math.PI;
      while (sweep < -Math.PI) sweep += 2 * Math.PI;
      const n = Math.max(2, Math.ceil(Math.abs(sweep) * r / step));
      for (let k = 0; k <= n; k++) {
        const ang = a0 + sweep * (k / n);
        out.push({ x: Cx + Math.cos(ang) * r, z: Cz + Math.sin(ang) * r });
      }
    }
    out.push({ x: pts[pts.length - 1].x, z: pts[pts.length - 1].z });
    return out;
  };

  // ============================================================
  //  SHARED MATERIALS (one of each for every highway in the world)
  // ============================================================
  // (asphalt, bridge surfacing and concrete are city/road_look.js's; the dirt
  //  track, which wears the ground's own skin, is made here)
  let _mats = null;
  /* DIRT TRACKS WEAR THE ONE GROUND (world/textures_surface.js groundSkin).
     The old dirt deck was a flat 0x6b5a42 Lambert with a hash speckle: from
     the road it read as a brown ribbon of paint laid on textured country.
     Now the deck's vertex colour is the track's soil tone (DIRT_TRACK_RGB,
     set per triangle by the deck builder), groundSkin brings the real soil
     map, mottle and far fade, and the two wheel ruts plus a grassy crown are
     layered on top from the deck's own lateral attribute (aSec.x). */
  function dirtDeckMaterial() {
    if (!CBZ.groundSkin) return CBZ.roadLook.layer("dirt", 0);
    // sandY far below the deck: a causeway at sea level is a track, not a beach
    const m = CBZ.groundSkin({ name: "dirt-track", far: 320, sandY: [-9, -8], chroma: 0.5, srgb: true });
    const skin = m.onBeforeCompile;
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aSec;\nvarying float vTrkLat;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvTrkLat = aSec.x;");
      // inserted first, so the skin's block lands between the chunk and ours
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vTrkLat;")
        .replace("#include <color_fragment>", [
          "#include <color_fragment>",
          "{",
          "  float lt = mod(vTrkLat, 3.6) - 1.8;",                                    // one 3.6 m lane
          "  float rut = smoothstep(0.55, 0.0, abs(lt - 0.9)) + smoothstep(0.55, 0.0, abs(lt + 0.9));",
          "  float crown = smoothstep(0.45, 0.0, abs(lt));",                          // grass between the ruts
          "  diffuseColor.rgb *= 1.0 - 0.16 * min(rut, 1.0);",
          "  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 1.05, 0.62), crown * 0.45);",
          "}",
        ].join("\n"));
      if (skin) skin(sh);
    };
    m.customProgramCacheKey = function () { return "cbzGroundSkin2-dirtdeck"; };
    m.userData.dirtDeck = true;
    return m;
  }
  const DIRT_TRACK_RGB = (function () { const c = new THREE.Color(0x7a6448); return [c.r, c.g, c.b]; })();
  // a deck at its depth step (road_look.js layer: how decks that meet are ordered)
  const _dirt = new Map();
  function deckLayer(kind, step) {
    if (kind !== "dirt") return CBZ.roadLook.layer(kind, step);
    let m = _dirt.get(step);
    if (!m) {
      m = dirtDeckMaterial();
      if (step) { m.polygonOffset = true; m.polygonOffsetFactor = -step; m.polygonOffsetUnits = -2 * step; }
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10);
      _dirt.set(step, m);
    }
    return m;
  }
  function mats() {
    if (_mats) return _mats;
    _mats = {
      asphalt: deckLayer("asphalt", 4), ramp: deckLayer("ramp", 5),
      paint: CBZ.roadLook.paintMaterial(),
      furn: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    };
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(_mats.furn, 0.10);
    return _mats;
  }

  // ============================================================
  //  GEOMETRY ACCUMULATOR — flat-shaded, vertex-coloured, non-indexed.
  // ============================================================
  const _col = new THREE.Color();
  const PAL = {}, RAW = {};
  /* A HEX IS A COLOUR AS SEEN, AN ALBEDO IS LINEAR. ColorManagement is off, so
     setHex alone handed the lights 0.64 for a mid-grey barrier: concrete,
     steel and paint all burned out to the same cream. raw() is for the hexes
     that are albedos already (roadLook.paint). */
  function col(hex) {
    let c = PAL[hex];
    if (!c) { _col.setHex(hex).convertSRGBToLinear(); c = PAL[hex] = [_col.r, _col.g, _col.b]; }
    return c;
  }
  function raw(hex) {
    let c = RAW[hex];
    if (!c) { _col.setHex(hex); c = RAW[hex] = [_col.r, _col.g, _col.b]; }
    return c;
  }
  // the two paints of the road, k: what the weather and the tyres left of it
  function paintCol(name, k) {
    const c = raw(CBZ.roadLook.paint[name]);
    return k == null ? c : [c[0] * k, c[1] * k, c[2] * k];
  }
  function Acc(withSec) { const Row = CBZ.Row; this.R = []; this.p = new Row(Float64Array); this.n = new Row(Float64Array); this.c = new Row(Uint8Array);      // (R: its boxes, for apart)
    this.sec = withSec ? new Row(Float32Array) : null; this.lane = withSec ? new Row(Float32Array) : null; }
  const byte = function (v) { return Math.max(0, Math.min(255, Math.round(v * 255))); };
  const WHITE3 = [1, 1, 1];
  // (shadeB, shadeC: the colours at b and c where they are not a's)
  Acc.prototype.tri = function (a, b, c, color, up, sa, sb, sc, lane, shadeB, shadeC) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    let vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (up && ny < 0) { const t = b; b = c; c = t; const ts = sb; sb = sc; sc = ts; const tk = shadeB; shadeB = shadeC; shadeC = tk; nx = -nx; ny = -ny; nz = -nz; }
    const L = Math.hypot(nx, ny, nz);
    if (L < 1e-9) return;
    nx /= L; ny /= L; nz /= L;
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2]); this.p.push(c[0], c[1], c[2]);
    this.n.push(nx, ny, nz, nx, ny, nz); this.n.push(nx, ny, nz);
    const cc = color || WHITE3, cb = shadeB || cc, cd = shadeC || cc;
    for (const k of [cc, cb, cd]) this.c.push(byte(k[0]), byte(k[1]), byte(k[2]));
    if (this.sec) {
      for (const k of [sa, sb, sc]) { this.sec.push(k[0], k[1], k[2], k[3]); this.lane.push(lane[0], lane[1], lane[2], lane[3]); }
    }
  };
  Acc.prototype.quad = function (a, b, c, d, color, up) { this.tri(a, b, c, color, up); this.tri(a, c, d, color, up); };
  // oriented box: centre, half extents along (ux,uz) / up / (vx,vz)
  Acc.prototype.box = function (cx, cy, cz, ux, uz, hl, hh, hw, color, noBottom) {
    const vx = -uz, vz = ux, v0 = this.p.length / 3;
    const P = [];
    for (let i = 0; i < 8; i++) {
      const sl = (i & 1) ? 1 : -1, sw = (i & 2) ? 1 : -1, sy = (i & 4) ? 1 : -1;
      P.push([cx + ux * hl * sl + vx * hw * sw, cy + hh * sy, cz + uz * hl * sl + vz * hw * sw]);
    }
    const F = [[4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];      // (each wound to face out)
    if (!noBottom) F.push([0, 1, 3, 2]);
    for (const f of F) this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], color);
    this.R.push(v0, this.p.length / 3, color ? color.join() : "");
  };
  Acc.prototype.empty = function () { return !this.p.length; };
  Acc.prototype.mesh = function (mat) { const it = this.meshSteps(mat); let r = it.next(); while (!r.done) r = it.next(); return r.value; };
  Acc.prototype.meshSteps = function* (mat) {
    if (!this.p.length) return null;
    const pSrc = this.p.all(), nSrc = this.n.all(), cSrc = this.c.all();
    // no face of one box in the plane of another's (city/facade_openings.js)
    if (this.R.length > 3 && CBZ.facadeOpenings) { const L = []; for (let i = 0; i < this.R.length; i += 3) L.push(pSrc, nSrc, this.R[i], this.R[i + 1], this.R[i + 2]); yield* CBZ.facadeOpenings.apartSteps(L, false, function () { return true; }); }
    const hasSec = !!this.sec, secSrc = hasSec ? this.sec.all() : null, laneSrc = hasSec ? this.lane.all() : null;
    const nv = (pSrc.length / 3) | 0;
    // Deduplicate identical vertices into an indexed Uint16 (or Uint32 if >65535)
    // mesh with Int8 normalized normals and Uint8 normalized colors.
    const idxArr = new Uint32Array(nv);
    // Bucket by quantized position. Compare every channel against the FIRST
    // vertex in a bucket entry before welding: a stripe or lane boundary can
    // share all three coordinates with the deck. Numeric collisions therefore
    // cannot merge distinct vertices. No per-vertex strings or Map entries.
    const head = new Uint32Array(1 << Math.ceil(Math.log2(nv)));
    const next = new Uint32Array(nv), source = new Uint32Array(nv);
    const uP = new Float32Array(nv * 3), uN = new Int8Array(nv * 3), uC = new Uint8Array(nv * 3);
    const uSec = hasSec ? new Float32Array(nv * 4) : null, uLane = hasSec ? new Float32Array(nv * 4) : null;
    let unique = 0;
    for (let i = 0; i < nv; i++) {
      if ((i & 511) === 511) yield;
      const i3 = i * 3;
      const x = pSrc[i3], y = pSrc[i3 + 1], z = pSrc[i3 + 2];
      const nx = Math.max(-127, Math.min(127, Math.round(nSrc[i3] * 127)));
      const ny = Math.max(-127, Math.min(127, Math.round(nSrc[i3 + 1] * 127)));
      const nz = Math.max(-127, Math.min(127, Math.round(nSrc[i3 + 2] * 127)));
      const r = cSrc[i3], gg = cSrc[i3 + 1], b = cSrc[i3 + 2];
      const qx = Math.round(x * 1000), qy = Math.round(y * 1000), qz = Math.round(z * 1000);
      const h = Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791);
      const slot = (h ^ (h >>> 16)) & (head.length - 1);
      let id = -1;
      scan: for (let k = head[slot] - 1; k >= 0; k = next[k] - 1) {
        const i0 = source[k] * 3, j = k * 3;
        if (Math.round(pSrc[i0] * 1000) !== qx || Math.round(pSrc[i0 + 1] * 1000) !== qy || Math.round(pSrc[i0 + 2] * 1000) !== qz ||
            uN[j] !== nx || uN[j + 1] !== ny || uN[j + 2] !== nz ||
            uC[j] !== r || uC[j + 1] !== gg || uC[j + 2] !== b) continue;
        if (hasSec) {
          for (let q = 0; q < 4; q++) {
            const a = i * 4 + q, c = source[k] * 4 + q, m = q === 2 ? 10 : 100;
            if (Math.round(secSrc[a] * 100) !== Math.round(secSrc[c] * 100) ||
                Math.round(laneSrc[a] * m) !== Math.round(laneSrc[c] * m)) continue scan;
          }
        }
        id = k; break;
      }
      if (id < 0) {
        id = unique++;
        next[id] = head[slot]; head[slot] = id + 1; source[id] = i;
        const j = id * 3;
        uP[j] = x; uP[j + 1] = y; uP[j + 2] = z;
        uN[j] = nx; uN[j + 1] = ny; uN[j + 2] = nz;
        uC[j] = r; uC[j + 1] = gg; uC[j + 2] = b;
        if (hasSec) for (let q = 0; q < 4; q++) {
          uSec[id * 4 + q] = secSrc[i * 4 + q]; uLane[id * 4 + q] = laneSrc[i * 4 + q];
        }
      }
      idxArr[i] = id;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(uP.slice(0, unique * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(uN.slice(0, unique * 3), 3, true));
    g.setAttribute("color", new THREE.BufferAttribute(uC.slice(0, unique * 3), 3, true));
    g.setIndex(new THREE.BufferAttribute(unique <= 65535 ? new Uint16Array(idxArr) : idxArr, 1));
    if (hasSec) {
      // (road_look.js: the attribute contract. surfacehit.js knows a road by asphaltLane)
      g.setAttribute("aSec", new THREE.BufferAttribute(uSec.slice(0, unique * 4), 4));
      g.setAttribute("asphaltLane", new THREE.BufferAttribute(uLane.slice(0, unique * 4), 4));
    }
    g.computeBoundingSphere();
    if (CBZ.gpuOnlyAttrs) {
      CBZ.gpuOnlyAttrs(g, hasSec ? ["normal", "color", "aSec", "asphaltLane"] : ["normal", "color"]);
    }
    // the rows are copied into the attributes above: given back (a highway record's closures keep its chunks' accumulators reachable)
    for (const r of [this.p, this.n, this.c, this.sec, this.lane]) if (r) r.over();
    for (const a of [head, next, source, uP, uN, uC, uSec, uLane, unique <= 65535 ? idxArr : null]) if (a && a.buffer.transfer) a.buffer.transfer(0);
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.userData.hwy = true;            // batch-exempt: custom shader / polygonOffset survive
    return m;
  };

  // ============================================================
  //  STATIONS — the route resampled every <= STEP m, with frames + s.
  // ============================================================
  function stationize(path, step) {
    const st = [];
    let s = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1e-6) continue;
      const n = Math.max(1, Math.ceil(L / step));
      for (let k = (st.length ? 1 : 0); k <= n; k++) {
        const t = k / n;
        st.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, s: s + L * t });
      }
      s += L;
    }
    // frames: tangent (tx,tz), lateral n = (tz,-tx), mitre scale at path vertices
    for (let i = 0; i < st.length; i++) {
      const p = st[i], a = st[Math.max(0, i - 1)], b = st[Math.min(st.length - 1, i + 1)];
      let t0x = p.x - a.x, t0z = p.z - a.z, t1x = b.x - p.x, t1z = b.z - p.z;
      const l0 = Math.hypot(t0x, t0z), l1 = Math.hypot(t1x, t1z);
      if (l0 > 1e-6) { t0x /= l0; t0z /= l0; } else { t0x = t1x / (l1 || 1); t0z = t1z / (l1 || 1); }
      if (l1 > 1e-6) { t1x /= l1; t1z /= l1; } else { t1x = t0x; t1z = t0z; }
      let tx = t0x + t1x, tz = t0z + t1z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      p.tx = tx; p.tz = tz; p.nx = tz; p.nz = -tx;
      p.mit = 1 / Math.max(0.5, tx * t1x + tz * t1z);
      p.dn = (t1x - t0x) * p.nx + (t1z - t0z) * p.nz; // >0: the curve centre is on the +n side
    }
    return st;
  }
  // straight axis-aligned runs: [i0, i1] station ranges
  function straightRuns(st) {
    const runs = [];
    let i0 = 0;
    function axisOf(i) {
      const a = st[i], b = st[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
      if (Math.abs(dx / L) < 1e-4) return "v";
      if (Math.abs(dz / L) < 1e-4) return "h";
      return null;
    }
    for (let i = 0; i < st.length - 1; i++) {
      const ax = axisOf(i);
      const nxt = i + 1 < st.length - 1 ? axisOf(i + 1) : null;
      if (ax && nxt === ax) continue;
      if (ax && (i + 1 - i0) >= 1 && axisOf(i0) === ax) runs.push({ i0: i0, i1: i + 1, axis: ax });
      i0 = i + 1;
    }
    return runs;
  }

  // ============================================================
  //  CBZ.buildHighway — record now, geometry in the late pass.
  // ============================================================
  // a freed deck: its floor, its chunks and its joins go with it
  function forget(rec) {
    if (rec.surf) surfDrop(rec.surf);
    let w = 0; for (const k of _hwyDetailChunks) if (!(CBZ.streamFreed && CBZ.streamFreed(k.detail[0]))) _hwyDetailChunks[w++] = k;
    _hwyDetailChunks.length = w;
    if (CBZ.roadJoins && CBZ.roadJoins.forget) CBZ.roadJoins.forget(rec);
  }
  // do two lines of points come within `d` metres of each other?
  function meets(P, Q, d) {
    const off = function (p, a, b) { const ux = b.x - a.x, uz = b.z - a.z, t = Math.max(0, Math.min(1, ((p.x - a.x) * ux + (p.z - a.z) * uz) / (ux * ux + uz * uz || 1))); return Math.hypot(p.x - a.x - ux * t, p.z - a.z - uz * t); };
    const side = function (a, b, c) { return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x); };
    for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) {
      const a = P[i - 1], b = P[i], c = Q[j - 1], e = Q[j];
      if (off(a, c, e) < d || off(b, c, e) < d || off(c, a, b) < d || off(e, a, b) < d) return true;
      if (side(a, b, c) * side(a, b, e) < 0 && side(c, e, a) * side(c, e, b) < 0) return true;
    }
    return false;
  }
  CBZ.buildHighway = function (root, opts) {
    opts = opts || {};
    const cityRoads = opts.cityRoads || (CBZ.city && CBZ.city.roads) || null;
    let path = (opts.path && opts.path.length >= 2) ? opts.path : [{ x: 0, z: 0 }, { x: 0, z: 100 }];
    const smooth = !!opts.smooth;
    if (smooth && path.length > 2) path = CBZ.highwaySmoothPath(path, opts.filletRadius || 60, opts.filletStep || 9);
    const width = opts.width != null ? opts.width : 24;
    const isDirt = opts.theme === "dirt";
    const lanesPerDir = Math.max(1, (opts.lanesPerDir != null ? opts.lanesPerDir : (!isDirt && width >= 23) ? 3 : 2) | 0);
    const laneW = opts.laneW != null ? opts.laneW : 3.6;
    const median = opts.median != null ? !!opts.median : (!isDirt && lanesPerDir >= 3);
    const medianW = opts.medianW != null ? opts.medianW : 1.2;
    const markings = opts.markings != null ? !!opts.markings : !isDirt;
    const medHalf = median ? medianW / 2 : 0;
    const trav = medHalf + lanesPerDir * laneW;           // edge-line offset == traffic's outer lane edge
    // multi-lane: a real 3 m shoulder OUTSIDE the record's travelled way;
    // single-lane approaches keep the footprint their caller sized
    const shoulder = isDirt ? 0 : (lanesPerDir >= 2 ? SHOULDER_OUT : Math.max(1.2, width / 2 - trav));
    const half = isDirt ? width / 2 : trav + shoulder;
    /* THE SAME ROAD AGAIN: the streamer frees a district and runs its builder anew. The new deck takes the old record's
       place; it stood beside it, and the old one still held the road's joins: the freeway to the speedway came back
       with a square corner and every other join of it missing. */
    let slot = _highways.findIndex(function (r) {
      const P = r.spec.path;
      return P.length === path.length && Math.abs(r.half - half) < 0.01 && P.every(function (q, i) { return Math.hypot(q.x - path[i].x, q.z - path[i].z) < 0.5; });
    });
    const was = slot < 0 ? null : _highways[slot];
    if (slot < 0) slot = _highways.length; else forget(was);
    // tiny deterministic depth layer: separate builders meet at one elevation
    // (one that no deck it meets has: dealt round by number, the first and the eighth lay in one plane where they crossed)
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const p of path) {
      minX = Math.min(minX, p.x - half); maxX = Math.max(maxX, p.x + half);
      minZ = Math.min(minZ, p.z - half); maxZ = Math.max(maxZ, p.z + half);
    }
    let step = was ? was.step : slot % 7;
    if (!was) {
      const met = new Set();
      for (const r of _highways) { const f = r.footprint; if (f.maxX > minX - 2 && f.minX < maxX + 2 && f.maxZ > minZ - 2 && f.minZ < maxZ + 2 && meets(path, r.spec.path, half + r.half + 2)) met.add(r.step); }
      for (let i = 0; i < 7 && met.has(step); i++) step = (step + 1) % 7;
    }
    const deckY = 0.085 + step * 0.0008;
    const heightAt = typeof opts.heightAt === "function" ? opts.heightAt : null;
    function gradeAt(x, z) { return (heightAt ? heightAt(x, z) : 0) + deckY; }

    const group = new THREE.Group();
    group.name = "highway";
    group.userData.terrain = true;
    (root || CBZ.scene).add(group);

    let totLen = 0;
    for (let i = 0; i < path.length - 1; i++) totLen += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);

    // ---- DRIVABLE RECORDS (unchanged contract: axis-aligned legs) ----------
    const builtRoads = [];
    if (opts.registerRoads !== false && cityRoads) {
      const roads = cityRoads;
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i], b = path[i + 1];
        const adx = Math.abs(b.x - a.x), adz = Math.abs(b.z - a.z);
        if (adx < 0.5 && adz < 0.5) continue;
        let seg;
        if (adx > adz) seg = { x: (a.x + b.x) / 2, z: a.z, vertical: false, len: adx, district: "highway" };
        else seg = { x: a.x, z: (a.z + b.z) / 2, vertical: true, len: adz, district: "highway" };
        seg.w = width; seg.lanesPerDir = lanesPerDir; seg.laneW = laneW;
        if (median) { seg.median = true; seg.medianW = medianW; }
        let dup = false;
        for (let k = 0; k < roads.length; k++) {
          const r = roads[k];
          if (!!r.vertical !== !!seg.vertical) continue;
          if (Math.abs(r.x - seg.x) < 1.0 && Math.abs(r.z - seg.z) < 1.0) { dup = true; break; }
        }
        if (dup) continue;
        if (CBZ.roadClamp && !opts.through) CBZ.roadClamp(seg, {      // (through: a country's own highway runs through all of its regions)
           dest: path[path.length - 1], origin: path[0], owner: opts.owner });
        roads.push(seg);
        builtRoads.push(seg);
      }
    }

    const rec = {
      group,
      deckTop: gradeAt, step: step,
      footprint: { minX, maxX, minZ, maxZ },
      length: totLen, deckY: deckY, width: width, half: half,
      roads: builtRoads,
      // the late pass's inputs
      spec: {
        path, smooth, isDirt, markings, theme: opts.theme || "asphalt", lanesPerDir, laneW, median, medianW,
        medHalf, trav, half, deckY, heightAt, route: opts.route || null,
        // deck depth order (road_look.js layer), same cycle as deckY. It
        // starts at 0.5, not 0: without an offset a deck seen from the air
        // lost to the ground's own road bed 8 cm under it.
        layer: 0.5 + step * 0.4,
        bank: smooth && !heightAt && !isDirt && opts.bank !== false,
        // a free end that is a turning circle; a deck that is a BRIDGE where
        // it has water on both sides (city/roadbridges.js)
        headA: !!opts.headA, headB: !!opts.headB, bridges: !!opts.bridges && !isDirt,
        // an end that carries on from a WIDER deck: { half, len } = that
        // deck's half width, and the length this one takes to narrow from it
        taperA: opts.taperA || null, taperB: opts.taperB || null,
      },
      // interchange hooks (set before the late pass): world rects where the
      // OUTER shoulder is replaced by an attached ramp lane, and points the
      // median barrier must clear (piers)
      cuts: [], barrierGaps: [], built: false,
    };
    _highways[slot] = rec;
    // before the late pass: queue; after it (a runtime road) or with no world
    // pipeline (tools): build at once against whatever world exists
    if (CBZ.addLandmass && !_lateDone) _pending.push(rec);
    else { buildNow(rec, (CBZ.city && CBZ.city.arena) || CBZ.city || null); if (_sf.length > _sfN * SF) _sf = _sf.slice(0, _sfN * SF); }
    return rec;
  };

  // ============================================================
  //  THE DECK IS THE FLOOR. Every triangle of deck, taper, turning circle
  //  and bank fill this file draws (and the bridge slab and approach fill
  //  city/roadbridges.js draws) is kept here, and the ground provider at the
  //  bottom of this file answers with the highest one under a point. Feet,
  //  AI tyres and the driven car stand on exactly the surface that is drawn.
  //  (The old provider served only the bank's lift, without the deck's own
  //  8.5 cm, read from the first bend box that held the point: decks were
  //  walked 8-12 cm inside the asphalt, bridges 0.1-0.3 m.)
  //  A grid of 32 m cells holds triangle indices; a triangle is 14 numbers:
  //  its plan box, vertex C, the barycentric rows, the three heights, and what
  //  it is made of (highwayDeckAt: 1 the paving, 2 gravel or earth, 0 the
  //  country's own bank).
  // ============================================================
  const SURF_CELL = 32, SF = 14;
  let _sf = new Float32Array(SF * 8192), _sfN = 0;
  let _sfFree = [], _sfLog = null;
  const _sfGrid = new Map();
  function sfKey(ix, iz) { return (ix + 4096) * 8192 + (iz + 4096); }   // a small int out to 131 km
  function surfTri(a, b, c, stuff) {
    // (the corners rounded first, as they are kept: two triangles that share an edge still share it to the bit)
    const f = Math.fround, ax = f(a[0]), az = f(a[2]), bx = f(b[0]), bz = f(b[2]), cx = f(c[0]), cz = f(c[2]);
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (!(Math.abs(d) > 1e-9)) return;                 // no plan area: a vertical face
    const id = _sfFree.length ? _sfFree.pop() : _sfN++;
    if ((id + 1) * SF > _sf.length) { const g = new Float32Array(Math.ceil(Math.max(8192, _sf.length / SF * 1.5)) * SF); g.set(_sf); _sf = g; }
    const o = id * SF, F = _sf;
    const minX = Math.min(ax, bx, cx), maxX = Math.max(ax, bx, cx), minZ = Math.min(az, bz, cz), maxZ = Math.max(az, bz, cz);
    F[o] = minX; F[o + 1] = maxX; F[o + 2] = minZ; F[o + 3] = maxZ;
    F[o + 4] = cx; F[o + 5] = cz;
    F[o + 6] = (bz - cz) / d; F[o + 7] = (cx - bx) / d; F[o + 8] = (cz - az) / d; F[o + 9] = (ax - cx) / d;
    F[o + 10] = a[1]; F[o + 11] = b[1]; F[o + 12] = c[1]; F[o + 13] = stuff == null ? 1 : stuff;
    const i0 = Math.floor(minX / SURF_CELL), i1 = Math.floor(maxX / SURF_CELL);
    const k0 = Math.floor(minZ / SURF_CELL), k1 = Math.floor(maxZ / SURF_CELL);
    for (let ix = i0; ix <= i1; ix++) for (let iz = k0; iz <= k1; iz++) {
      const key = sfKey(ix, iz);
      let bk = _sfGrid.get(key);
      if (!bk) { bk = []; _sfGrid.set(key, bk); }
      bk.push(id);
    }
    if (_sfLog) _sfLog.push(id);
  }
  // (what one road laid, by its numbers: they are used again)
  function surfDrop(ids) {
    const gone = new Set(ids), F = _sf, keys = new Set();
    for (const id of ids) {
      const o = id * SF, i1 = Math.floor(F[o + 1] / SURF_CELL), k1 = Math.floor(F[o + 3] / SURF_CELL);
      for (let ix = Math.floor(F[o] / SURF_CELL); ix <= i1; ix++) for (let iz = Math.floor(F[o + 2] / SURF_CELL); iz <= k1; iz++) keys.add(sfKey(ix, iz));
      _sfFree.push(id);
    }
    for (const key of keys) { const bk = _sfGrid.get(key); if (bk) _sfGrid.set(key, bk.filter(function (id) { return !gone.has(id); })); }
  }
  function surfQuad(a, b, c, d, stuff) { surfTri(a, b, c, stuff); surfTri(a, c, d, stuff); }
  let _sfStuff = 0;                                    // what the triangle surfHeight last answered with is made of
  function surfHeight(x, z) {
    _sfStuff = 0;
    const bk = _sfGrid.get(sfKey(Math.floor(x / SURF_CELL), Math.floor(z / SURF_CELL)));
    if (!bk) return 0;
    const F = _sf;
    let best = 0;
    for (let i = 0; i < bk.length; i++) {
      const o = bk[i] * SF;
      if (x < F[o] || x > F[o + 1] || z < F[o + 2] || z > F[o + 3]) continue;
      const px = x - F[o + 4], pz = z - F[o + 5];
      const l1 = F[o + 6] * px + F[o + 7] * pz;
      if (l1 < -1e-4) continue;                        // (the rows are kept as Float32: the slack road_joins' floor has)
      const l2 = F[o + 8] * px + F[o + 9] * pz;
      if (l2 < -1e-4 || l1 + l2 > 1 + 1e-4) continue;
      const y = l1 * F[o + 10] + l2 * F[o + 11] + (1 - l1 - l2) * F[o + 12];
      if (y > best) { best = y; _sfStuff = F[o + 13]; }
    }
    return best;
  }
  // the very deck that is drawn, asked by whoever wants to know what he is on (city/groundgrip.js): "asphalt", "dirt", "" beside it, null: none is laid yet
  const STUFF = ["", "asphalt", "dirt"];
  CBZ.highwayDeckAt = function (x, z) {
    if (!_sfN) return null; const J = CBZ.roadJoins; if (J && J.heightAt && J.heightAt(x, z) != null) return "asphalt";      // (where roads meet the join draws the floor)
    surfHeight(x, z); return STUFF[_sfStuff];
  };
  function surfReset() { _sfN = 0; _sfFree = []; _sfGrid.clear(); }

  // ============================================================
  //  THE LATE PASS
  // ============================================================
  let _signAcc = null, _gantryAcc = null, _atlas = null;

  function waterOracle(city) {
    const T = city && city.mapTerrain;
    if (T && typeof T.shoreAt === "function") {
      return function (x, z) { try { return T.shoreAt(x, z) < -0.5; } catch (e) { return false; } };
    }
    return function () { return false; };
  }

  // junction gaps along straight runs from every other road record
  function junctionGaps(rec, st, runs, roads) {
    const S = rec.spec, gaps = [];
    if (!roads) return gaps;
    const own = new Set(rec.roads);
    // (an airport writes its road's records itself: they lie on the deck and crossed it at every bend)
    const ownLeg = function (r) {
      return runs.some(function (run) {
        const a = st[run.i0], b = st[run.i1], v = run.axis === "v";
        if (!!r.vertical !== v || Math.abs(v ? r.x - a.x : r.z - a.z) > 2) return false;
        const lo = v ? Math.min(a.z, b.z) : Math.min(a.x, b.x), hi = v ? Math.max(a.z, b.z) : Math.max(a.x, b.x), m = v ? r.z : r.x;
        return Math.min(hi, m + r.len / 2) - Math.max(lo, m - r.len / 2) > r.len * 0.5;
      });
    };
    for (const run of runs) {
      const a = st[run.i0], b = st[run.i1];
      const vert = run.axis === "v";
      const lo = vert ? Math.min(a.z, b.z) : Math.min(a.x, b.x), hi = vert ? Math.max(a.z, b.z) : Math.max(a.x, b.x);
      const c = vert ? a.x : a.z;
      const sgn = vert ? Math.sign(b.z - a.z) || 1 : Math.sign(b.x - a.x) || 1;
      for (let k = 0; k < roads.length; k++) {
        const r = roads[k];
        if (own.has(r) || !r || r.len == null) continue;
        if (!!r.vertical === vert || ownLeg(r)) continue;           // parallel, or this road's own next leg: not a junction
        const along = vert ? r.z : r.x;                            // where it meets our axis
        // a road whose deck edge meets our deck END (a T stem's end) counts too
        const reachEnd = (r.w || 18) / 2 + 3;
        if (along < lo - reachEnd || along > hi + reachEnd) continue;
        const r0 = (vert ? r.x : r.z) - r.len / 2, r1 = (vert ? r.x : r.z) + r.len / 2;
        if (r1 < c - S.half - 4 || r0 > c + S.half + 4) continue;
        const s = a.s + (along - (vert ? a.z : a.x)) * sgn;
        const gh = (r.w || 18) / 2 + 6;
        // which lateral sides does it reach? n = (tz,-tx); lat = dot(p - a, n)
        const latOf = function (v) { return vert ? (v - c) * a.nx : (v - c) * a.nz; };
        const l0 = latOf(r0), l1 = latOf(r1);
        gaps.push({ road: r, s: s, s0: s - gh, s1: s + gh, neg: Math.min(l0, l1) < -1, pos: Math.max(l0, l1) > 1,
          m0: s - gh - 20, m1: s + gh + 20, cross: Math.min(l0, l1) < 1 && Math.max(l0, l1) > -1,
          side: s - gh > 0 && s + gh < st[st.length - 1].s && ((r.w || 18) / 2 + 1 < S.half || !(Math.min(l0, l1) < -1 && Math.max(l0, l1) > 1)) });
      }
    }
    // Also check all other built/planned highways directly (catches angled/causeway/endpoint
    // highway junctions whose city.roads record didn't overlap the centreline, so no median
    // barrier, guardrail or soundwall ever blocks another highway).
    for (let hIdx = 0; hIdx < _highways.length; hIdx++) {
      const other = _highways[hIdx];
      if (!other || other === rec || !other.spec) continue;
      const opts = Array.isArray(other.spec.smooth) ? other.spec.smooth : other.spec.path;
      if (!opts || opts.length < 2) continue;
      const oh = other.half || 10;
      const reach = S.half + oh + 4;
      for (const run of runs) {
        const a = st[run.i0], b = st[run.i1];
        const vert = run.axis === "v";
        const lo = vert ? Math.min(a.z, b.z) : Math.min(a.x, b.x), hi = vert ? Math.max(a.z, b.z) : Math.max(a.x, b.x);
        const c = vert ? a.x : a.z;
        const sgn = vert ? Math.sign(b.z - a.z) || 1 : Math.sign(b.x - a.x) || 1;
        for (let k = 0; k < opts.length - 1; k++) {
          const p0 = opts[k], p1 = opts[k + 1];
          const x0 = p0.x, z0 = p0.z, x1 = p1.x, z1 = p1.z;
          const minA = vert ? Math.min(z0, z1) : Math.min(x0, x1), maxA = vert ? Math.max(z0, z1) : Math.max(x0, x1);
          const minL = vert ? Math.min(x0, x1) : Math.min(z0, z1), maxL = vert ? Math.max(x0, x1) : Math.max(z0, z1);
          if (maxA < lo - reach || minA > hi + reach) continue;
          if (maxL < c - reach || minL > c + reach) continue;
          // skip parallel segments running along our own axis
          const dA = Math.abs((vert ? z1 - z0 : x1 - x0)), dL = Math.abs((vert ? x1 - x0 : z1 - z0));
          if (dL < 1.5 && dA > 8) continue;
          // (where it meets this road's middle, or comes nearest: half way along it, a slanting road opened the shoulder somewhere else)
          const q0 = vert ? x0 : z0, q1 = vert ? x1 : z1, a0 = vert ? z0 : x0, a1 = vert ? z1 : x1;
          const along = Math.max(lo, Math.min(hi, dL < 1e-6 ? (a0 + a1) / 2 : a0 + (a1 - a0) * Math.max(0, Math.min(1, (c - q0) / (q1 - q0)))));
          const s = a.s + (along - (vert ? a.z : a.x)) * sgn;
          const gh = oh + 8;
          const latOf = function (v) { return vert ? (v - c) * a.nx : (v - c) * a.nz; };
          const l0 = latOf(minL), l1 = latOf(maxL);
          const neg = Math.min(l0, l1) < -1, pos = Math.max(l0, l1) > 1;      // (one that ends on the middle opens its own side only)
          gaps.push({ s: s, s0: s - gh, s1: s + gh, neg: neg, pos: pos, m0: s - gh - 18, m1: s + gh + 18, cross: true,
            side: s - gh > 0 && s + gh < st[st.length - 1].s && !(Math.min(l0, l1) < -2 && Math.max(l0, l1) > 2) });
        }
      }
    }
    return gaps;
  }

  /* A DECK NEVER LIES ON A STREET-KIT STREET. The airport causeway's record
     starts 31 m inside the downtown grid (z -566, the grid ends at -535) and
     the military causeway's ends 32 m inside it (x -133 vs -165): their
     decks were laid at 0.085 over the kit's 0.05 carriageway, so the grid's
     edge streets and the x 0 / z -700 streets carried a second road on top
     — freeway lane lines, rumble strips and edge lines running across and
     along the kit's own markings, and the deck's square end as a seam. The
     record (traffic, regions) is untouched; only what is DRAWN is trimmed
     back to the first point outside every kit surface, where the kit's road
     ends and the deck takes over. */
  function trimToKit(path) {
    const SK = CBZ.streetKit;
    if (!SK || !SK.regionAt || !SK.surfaces || !SK.surfaces.length || !path || path.length < 2) return path;
    const out = path.slice();
    const cut = function (a, b) {          // first point from a toward b off every kit
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L < 1 || SK.regionAt(a.x, a.z) === -1) return null;
      for (let d = 0.5; d < L - 8; d += 0.5) {
        const x = a.x + (b.x - a.x) * d / L, z = a.z + (b.z - a.z) * d / L;
        if (SK.regionAt(x, z) === -1) return Object.assign({}, a, { x: x, z: z });
      }
      return null;
    };
    const h = cut(out[0], out[1]);
    if (h) out[0] = h;
    const n = out.length;
    const t = cut(out[n - 1], out[n - 2]);
    if (t) out[n - 1] = t;
    return out;
  }

  /* WHERE A HIGHWAY BECOMES ANOTHER KIND OF ROAD. An end with a town street,
     a kit street or a place of the Frontier ahead of it; not one that runs on
     into another highway, and not a turning circle or a taper. */
  function meetsAhead(rec, x, z, dx, dz, city) {
    const px = x + dx * 3, pz = z + dz * 3;
    for (const o of _highways) {
      if (o === rec || !o.spec || o.spec.isDirt) continue;
      const P = o.spec.path, r = o.half + 1.5;
      for (let k = 0; k + 1 < P.length; k++) {
        const ax = P[k].x, az = P[k].z, ex = P[k + 1].x - ax, ez = P[k + 1].z - az, l2 = ex * ex + ez * ez;
        if (l2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / l2));
        if (Math.hypot(ax + ex * t - px, az + ez * t - pz) < r) return null;
      }
    }
    const SK = CBZ.streetKit;
    if (SK && SK.regionAt && SK.surfaces && SK.surfaces.length) for (let d = 1; d <= 9; d += 2) if (SK.regionAt(x + dx * d, z + dz * d) !== -1) return "street";
    const own = new Set(rec.roads);
    for (const r of (city && city.roads) || []) {
      if (!r || r.len == null || own.has(r) || r.district === "highway" || r.elevated) continue;
      const hx = r.vertical ? (r.w || 12) / 2 : r.len / 2, hz = r.vertical ? r.len / 2 : (r.w || 12) / 2;
      if (Math.max(Math.abs(px - r.x) - hx, Math.abs(pz - r.z) - hz) < 6) return r;
    }
    const F = CBZ.frontier;
    if (F && F.on && F.places) for (const p of F.places) {
      const ax = p[1] - x, az = p[2] - z, d = Math.hypot(ax, az);
      if (d < 200 && (ax * dx + az * dz) > 0.8 * d) return "town";
    }
    return null;
  }
  function townEnds(rec, st, city) {
    const S = rec.spec, out = [];
    if (S.isDirt || st.length < 2) return out;
    const L = st[st.length - 1].s, len = Math.min(TOWN_END, L / 3);
    for (const e of [[st[0], -1, S.headA || S.taperA], [st[st.length - 1], 1, S.headB || S.taperB]]) {
      if (e[2]) continue;
      const p = e[0], dx = p.tx * e[1], dz = p.tz * e[1];
      // (city/road_joins.js lays the last metres itself, on the way to the street's width: this deck stops where that begins)
      const most = Math.min(45, L * 0.45), own = CBZ.roadJoins && CBZ.roadJoins.claim ? CBZ.roadJoins.claim(rec, { end: e[1] > 0 ? 1 : 0, x: p.x, z: p.z, dx: dx, dz: dz, L: most }, city) : null;
      if (own) { out.push({ p: p, dx: dx, dz: dz, meets: own, len: own.L, join: true, s0: e[1] < 0 ? -1 : L - own.L, s1: e[1] < 0 ? own.L : L + 1 }); continue; }
      const meets = meetsAhead(rec, p.x, p.z, dx, dz, city);
      if (meets) out.push({ p: p, dx: dx, dz: dz, meets: meets, len: len, s0: e[1] < 0 ? -1 : L - len, s1: e[1] < 0 ? len : L + 1 });
    }
    // ... and lays the bend where this road's own path turns square
    for (const c of CBZ.roadJoins && CBZ.roadJoins.corners ? CBZ.roadJoins.corners(rec, city) : []) {
      let p = st[0]; for (const q of st) if (Math.hypot(q.x - c.x, q.z - c.z) < Math.hypot(p.x - c.x, p.z - c.z)) p = q;
      out.push({ p: p, join: true, corner: true, s0: p.s - c.a, s1: p.s + c.b });
    }
    return out;
  }
  /* CBZ.highwayEnds() -> every end, and every T, where a highway meets another
     kind of road (joins build there). dir points out of the highway, y is the
     deck. kind "end": the last `len` metres of deck are its travelled lanes
     with lane lines (and an undivided road's centre line) only, half width `trav`; `halfW` is the
     whole deck before that (trav + shoulder). kind "tee": the point is on the
     deck's edge, `road` is the record that comes in, halfW is that road's. */
  CBZ.highwayEnds = function (city) {
    city = city || (CBZ.city && (CBZ.city.arena || CBZ.city)) || null;
    const out = [];
    for (const rec of _highways) {
      const S = rec.spec;
      if (S.isDirt) continue;
      const st = rec.stations || stationize(trimToKit(S.path), STEP);
      if (st.length < 2) continue;
      const base = { shoulder: S.half - S.trav, trav: S.trav, lanesPerDir: S.lanesPerDir, laneW: S.laneW, median: S.median ? S.medianW : 0, rec: rec };
      const yOf = function (p, lat) { return rec.yAt ? rec.yAt(p, lat) : (S.heightAt ? S.heightAt(p.x + p.nx * lat, p.z + p.nz * lat) : 0) + S.deckY; };
      for (const e of rec.townEnds || townEnds(rec, st, city)) if (!e.corner) out.push(Object.assign({ kind: "end", x: e.p.x, z: e.p.z, dirX: e.dx, dirZ: e.dz, halfW: S.half,
        len: e.len, y: yOf(e.p, 0), road: !e.join && typeof e.meets === "object" ? e.meets : null }, base));
      const L = st[st.length - 1].s;
      for (const g of junctionGaps(rec, st, straightRuns(st), city ? city.roads : null)) {
        if (!g.road || g.road.district === "highway" || g.road.elevated || g.s < 0 || g.s > L) continue;
        let i = 0; while (i < st.length - 2 && st[i + 1].s < g.s) i++;
        const a = st[i], b = st[i + 1], t = Math.max(0, Math.min(1, (g.s - a.s) / (b.s - a.s)));
        for (const side of [-1, 1]) {
          if (!(side < 0 ? g.neg : g.pos)) continue;
          const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: a.nx, nz: a.nz, s: g.s, e: 0, out: 0 };
          out.push(Object.assign({ kind: "tee", x: p.x + p.nx * side * S.half, z: p.z + p.nz * side * S.half, dirX: p.nx * side, dirZ: p.nz * side,
            halfW: (g.road.w || 12) / 2, len: 0, y: yOf(p, side * S.half), road: g.road }, base));
        }
      }
    }
    return out;
  };

  // (steps of some milliseconds, not of thirty-two stations: the streamer weighs the world's lists between two)
  function paced(f) { return function* () { const it = f(); for (;;) { const t0 = performance.now(); do { if (it.next().done) return; } while (performance.now() - t0 < 3); yield; } }; }

  function buildNow(rec, city) {
    if (rec.built) return;
    const was = _sfLog; _sfLog = rec.surf = [];
    try { buildDeck(rec, city); } finally { _sfLog = was; }
  }
  function buildDeck(rec, city) {
    rec.built = true;
    const S = rec.spec, M = mats();
    const st = stationize(trimToKit(S.path), STEP);
    if (st.length < 2) return;
    const runs = straightRuns(st);
    const isWater = waterOracle(city);
    const roads = city ? city.roads : null;
    let gaps = junctionGaps(rec, st, runs, roads);
    const totalS = st[st.length - 1].s;
    const half = S.half;
    // THE MOUTHS OF ROADS THAT END ON THIS ONE'S SIDE are laid whole by city/road_joins.js, from the edge line out:
    // no shoulder of this deck's there, exactly as far as the corners go, and everything between its edge lines runs on
    rec.mouths = !S.isDirt && CBZ.roadJoins && CBZ.roadJoins.tees ? CBZ.roadJoins.tees(rec, city) : [];
    for (const m of rec.mouths) {
      let best = null;
      for (let i = 0; i + 1 < st.length; i++) {
        const a = st[i], b = st[i + 1], ex = b.x - a.x, ez = b.z - a.z, t = Math.max(0, Math.min(1, ((m.x - a.x) * ex + (m.z - a.z) * ez) / (ex * ex + ez * ez || 1))), d = Math.hypot(a.x + ex * t - m.x, a.z + ez * t - m.z);
        if (!best || d < best.d) best = { d: d, s: a.s + (b.s - a.s) * t, a: a };
      }
      const p = best.a, pos = p.nx * m.nx + p.nz * m.nz > 0, on = p.tx * m.ux + p.tz * m.uz > 0, g0 = best.s - m.w[on ? 0 : 1], g1 = best.s + m.w[on ? 1 : 0];
      for (const g of gaps) if (g.side && Math.abs(g.s - best.s) < 8) { if (pos) g.pos = false; else g.neg = false; }
      gaps.push({ s: best.s, s0: g0, s1: g1, neg: !pos, pos: pos, m0: g0 - 20, m1: g1 + 20, cross: true, side: true, mouth: true });
    }
    // WHERE THIS DECK NARROWS FROM A WIDER ONE (a freeway that ends and goes
    // on as a two-lane road): the taper is plain asphalt with its own edge
    // lines, so this deck's own edge line and rumble stand down along it
    const TAPERS = [];
    for (const e of [[S.taperA, true], [S.taperB, false]]) {
      const t = e[0];
      if (!t || S.isDirt || !(t.half > half + 0.5)) continue;
      const len = Math.min(t.len || 70, totalS * 0.4);
      const T = e[1] ? { s0: 0, s1: len, wideS: 0, thinS: len, wide: t.half } : { s0: totalS - len, s1: totalS, wideS: totalS, thinS: totalS - len, wide: t.half };
      TAPERS.push(T);
      gaps.push({ s0: T.s0, s1: T.s1, neg: true, pos: true, m0: -2, m1: -1, cross: false });
    }
    const KIND = S.lanesPerDir < 2 && S.route ? "country" : "highway";     // (the network's two-lane roads: older, paler)
    const ENDS = rec.townEnds = townEnds(rec, st, city);
    function inEnd(sq) { for (const e of ENDS) if (sq > e.s0 && sq < e.s1) return true; return false; }
    function gone(sq) { for (const e of ENDS) if (e.join && sq > e.s0 && sq < e.s1) return true; return false; }
    // a crossing that a join has made one road of leaves no box behind; nor does the road this one ends on: it runs up to the
    // mouth there as it is (it lay bare and shoulderless for thirty-six metres before it)
    const opens = [st[0], st[st.length - 1]].map(function (p, i) {
      const k = i ? 1 : -1;
      return { s: p.s, how: !S.isDirt && !inEnd(p.s) && CBZ.roadJoins && CBZ.roadJoins.mouth && CBZ.roadJoins.mouth(rec, { end: i, x: p.x, z: p.z, dx: p.tx * k, dz: p.tz * k, L: totalS * 0.45 }, city) };
    });
    gaps = gaps.filter(function (g) {
      if (g.s == null) return true;
      const s = Math.max(0, Math.min(totalS, g.s));
      const o = opens.find(function (e) { return e.how && Math.abs(e.s - s) < 3; });
      if (o && o.how === "lanes") g.side = true;             // (rails and edge lines still open there)
      return !gone(s) && !(o && o.how !== "lanes");
    });
    // what the interchange pass attached to this record, as it stood when the
    // highway was built: a chunk built later (city streaming) must draw the
    // same furniture gaps the full-city build drew
    const CUTS = rec.cuts.slice(), PIERS = rec.barrierGaps.slice();

    // ---- banking: per-station cross slope e and the outer side ------------
    for (const p of st) { p.e = 0; p.out = 0; }
    if (S.bank) {
      const arc = st.map(function (p) { return Math.abs(p.dn) > 1e-3 ? (p.dn > 0 ? -1 : 1) : 0; });   // outer side
      // arc stations are the fillet's own vertices; a station within 6 m of
      // one (the midpoints stationize adds) is on the arc too
      // only arc stations within reach can win: s rises along st, so a
      // sliding window over the arc list visits exactly the j the full scan
      // did not skip, in the same order (same winner, same ties) — the full
      // scan was stations² per highway
      const arcIdx = [];
      for (let j = 0; j < st.length; j++) if (arc[j]) arcIdx.push(j);
      let lo = 0;
      for (let i = 0; i < st.length; i++) {
        let best = 0, side = 0;
        while (lo < arcIdx.length && st[arcIdx[lo]].s < st[i].s - (RUNOFF + 6) - 1e-9) lo++;
        for (let q = lo; q < arcIdx.length; q++) {
          const j = arcIdx[q];
          if (st[j].s > st[i].s + RUNOFF + 6 + 1e-9) break;
          const d = Math.abs(st[j].s - st[i].s);
          if (d > RUNOFF + 6) continue;
          const v = d <= 6 ? BANK : BANK * (1 - (d - 6) / RUNOFF);
          if (v > best) { best = v; side = arc[j]; }
        }
        st[i].e = best; st[i].out = side;
      }
    }
    // height of the road surface at station i, lateral offset lat
    // BRIDGES (city/roadbridges.js): where the deck has water on both sides
    // it climbs an embankment and crosses on a real span. BR.grade(s) is the
    // lift at station s (0 everywhere else); planned below, once the water
    // is known.
    let BR = null;
    function yAt(p, lat) {
      const x = p.x + p.nx * lat, z = p.z + p.nz * lat;
      let y = (S.heightAt ? S.heightAt(x, z) : 0) + S.deckY;
      if (p.e > 0) { const l = Math.max(-half, Math.min(half, lat)); y += p.e * (p.out * l + half); }
      if (BR) y += BR.grade(p.s);
      return y;
    }
    function groundAt(x, z) { return S.heightAt ? S.heightAt(x, z) : 0; }
    function P3(p, lat, dy) { const m = p.mit || 1; return [p.x + p.nx * lat * m, yAt(p, lat) + (dy || 0), p.z + p.nz * lat * m]; }
    // interpolated station at arbitrary s (for dashes, posts)
    // (out: a scratch station for a caller that only reads it — the probes
    // below ran this per metre of highway, one object each, in the drive)
    function at(s, out) {
      let lo = 0, hi = st.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (st[mid].s <= s) lo = mid; else hi = mid; }
      const a = st[lo], b = st[hi], t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
      const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t, nl = Math.hypot(nx, nz) || 1;
      const o = out || {};
      o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t; o.s = s; o.nx = nx / nl; o.nz = nz / nl; o.tx = -nz / nl; o.tz = nx / nl;
      o.e = a.e + (b.e - a.e) * t; o.out = a.out || b.out; o.mit = 1;
      return o;
    }
    const _atS = {};
    function inGap(s, side, median) {
      for (const g of gaps) {
        if (median) { if (g.cross && s >= g.m0 && s <= g.m1) return true; continue; }
        if (s >= g.s0 && s <= g.s1 && (side < 0 ? g.neg : g.pos)) return true;
      }
      return false;
    }
    function isCut(p, side) {
      if (!CUTS.length) return false;
      const x = p.x + p.nx * side * (S.trav + 0.6), z = p.z + p.nz * side * (S.trav + 0.6);
      for (const c of CUTS) if (x >= c.minX && x <= c.maxX && z >= c.minZ && z <= c.maxZ) return true;
      return false;
    }
    function waterSide(p, side) {
      // on a bridge the edge is the bridge's own (parapet, railing): no
      // armour stone and no causeway guardrail there
      if (BR && BR.onSpan(p.s)) return false;
      const o = half + 3;
      return isWater(p.x + p.nx * side * o, p.z + p.nz * side * o);
    }
    if (S.bridges && CBZ.roadBridgePlan) {
      try {
        BR = CBZ.roadBridgePlan({ st: st, runs: runs, gaps: gaps, half: half, totalS: totalS, spec: S, at: at,
          wet: function (p) { const o = half + 3; return isWater(p.x + p.nx * o, p.z + p.nz * o) && isWater(p.x - p.nx * o, p.z - p.nz * o); } });
      } catch (e) { console.error("[highways] bridge plan", e); BR = null; }
    }
    // THE SHOULDER IS DECK, NOT SEA. A causeway's Link region was sized by its
    // caller to the old 24 m ribbon; the water oracle (waterfield overDeck)
    // would call the new shoulder water and float a car parked on it. Widen
    // the region to the deck, under the caller's own name, per straight run.
    if (city && city.regions && CBZ.registerCityRegion) {
      for (const run of runs) {
        const a = st[run.i0], b = st[run.i1], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        const need = { minX: Math.min(a.x, b.x) - half - 0.3, maxX: Math.max(a.x, b.x) + half + 0.3,
          minZ: Math.min(a.z, b.z) - half - 0.3, maxZ: Math.max(a.z, b.z) + half + 0.3 };
        let host = null;
        for (const r of city.regions) {
          if (!r || r.kind === "circle" || !/bridge|causeway|link/i.test(r.name || "")) continue;
          if (mx >= r.minX && mx <= r.maxX && mz >= r.minZ && mz <= r.maxZ) { host = r; break; }
        }
        if (!host) continue;
        const pad = host.pad || 0;
        if (host.minX - pad <= need.minX && host.maxX + pad >= need.maxX && host.minZ - pad <= need.minZ && host.maxZ + pad >= need.maxZ) continue;
        CBZ.registerCityRegion(city, { name: host.name, subtitle: host.subtitle, biome: host.biome, kind: "rect",
          minX: need.minX, maxX: need.maxX, minZ: need.minZ, maxZ: need.maxZ, pad: 0.5 });
      }
    }
    for (const p of st) {
      p.cutN = isCut(p, -1); p.cutP = isCut(p, 1);
      p.wN = waterSide(p, -1); p.wP = waterSide(p, 1);
    }
    // stations a long strip needs: a flat straight run is exact with a vertex
    // every 64 m, a bend, a bank or a terrain-following deck needs all of them
    for (let i = 0; i < st.length; i++) {
      const p = st[i], q = st[Math.max(0, i - 1)];
      p.keep = !!S.heightAt || p.e > 0 || Math.abs(p.dn) > 1e-6 || (i % 8) === 0 ||
        p.cutN !== q.cutN || p.cutP !== q.cutP || p.wN !== q.wN || p.wP !== q.wP ||
        !!(BR && BR.near(p.s));
    }

    // ---- chunks ------------------------------------------------------------
    // CITY SLICES (core/slice.js + core/citystream.js). Every 400 m chunk is
    // its own unit: walk() below draws the deck, paint and furniture of the
    // chunks in `want` only (null = all, the whole-city build) and hands the
    // rest a sink that keeps nothing. The walk is otherwise the same walk, in
    // the same order, over the same stations, so a chunk drawn alone holds
    // exactly the triangles and colliders it holds in the full build.
    const LASTK = Math.floor(totalS / CHUNK);
    const NULL_ACC = { tri: function () {}, quad: function () {}, box: function () {} };
    const NULL_CHUNK = { deck: NULL_ACC, paint: NULL_ACC, furn: NULL_ACC, off: true };
    let chunks = null, colliders = null, want = null;
    function chunkOf(s) {
      const k = Math.max(0, Math.min(LASTK, Math.floor(s / CHUNK)));
      if (want && !want[k]) return NULL_CHUNK;
      let c = chunks[k];
      if (!c) c = chunks[k] = { deck: new Acc(true), paint: new Acc(false), furn: new Acc(false) };
      return c;
    }
    // the interval scans (edge lines, rails, rip-rap, sound walls) are the
    // expensive part of a walk (water and ground oracles every 2-4 m) and do
    // not depend on `want`: the first walk records them in call order, every
    // later walk of this highway replays them
    let runMemo = null, runN = 0;
    function runsWhere(test, s0, s1, step) { const it = runsSteps(test, s0, s1, step); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
    function* runsSteps(test, s0, s1, step) {
      if (runMemo && runMemo.done) return runMemo[runN++];
      // contiguous s-intervals where test(s) holds, at `step` resolution
      const out = []; let a = null, n = 0;
      for (let s = s0; s <= s1 + 1e-6; s += step) {
        if ((++n & 31) === 0) yield;
        const ok = test(s);
        if (ok && a == null) a = s;
        if (!ok && a != null) { out.push([a, s - step]); a = null; }
      }
      if (a != null) out.push([a, s1]);
      if (runMemo) runMemo.push(out);
      return out;
    }
    // the towns a sound wall answers to, as registered when this was built
    const towns = (!S.isDirt && S.lanesPerDir >= 2 && city && city.regions) ? city.regions.filter(walledTown) : null;

    // the deck's vertex stations: every station, plus a point at each
    // junction box edge (walk() draws the deck on exactly these)
    const cutsS = [];
    for (const g of gaps) { if (g.s0 > 0 && g.s0 < totalS) cutsS.push(g.s0); if (g.s1 > 0 && g.s1 < totalS) cutsS.push(g.s1); }
    for (const e of ENDS) for (const q of [e.s0, e.s1]) if (q > 0 && q < totalS) cutsS.push(q);
    cutsS.sort(function (x, y) { return x - y; });
    const deckPts = [];
    {
      let ci = 0;
      for (let i = 0; i < st.length; i++) {
        while (ci < cutsS.length && cutsS[ci] < st[i].s - 1e-6) {
          const q = at(cutsS[ci]);
          const lo = st[Math.max(0, i - 1)];
          q.cutN = lo.cutN; q.cutP = lo.cutP; q.mit = 1;
          if (!deckPts.length || cutsS[ci] > deckPts[deckPts.length - 1].s + 1e-3) deckPts.push(q);
          ci++;
        }
        deckPts.push(st[i]);
      }
    }

    /* ONE STRETCH OF DECK between two stations, for the floor and the picture
       alike: `lats` are the lateral edges of its strips at a and at b (one
       strip; two where a road comes in from one side; four where the cross
       fall changes, or the paint sinks into the twisted quad), `lip` says on
       which sides gravel lies against its edge. */
    function stretch(a, b) {
      const mid = (a.s + b.s) / 2, end = inEnd(mid), span = !!(BR && BR.onSpan(mid));
      let jn = false, jp = false, box = false, mn = false, mp = false;
      for (const g of gaps) if (mid >= g.s0 && mid <= g.s1) {
        if (g.mouth) { mn = mn || g.neg; mp = mp || g.pos; continue; }
        jn = jn || g.neg; jp = jp || g.pos; box = box || !g.side;
      }
      // (a hand on under the edge line of a mouth: the seam lies beneath it)
      const wide = function (cut, mouth) { return cut || end ? S.trav : mouth ? S.trav + 0.12 : half; };
      const nA = wide(a.cutN, mn), nB = wide(b.cutN, mn), pA = wide(a.cutP, mp), pB = wide(b.cutP, mp);
      const lats = [[-nA, -nB]];
      if (Math.abs((a.e || 0) - (b.e || 0)) > 1e-6) lats.push([-half / 2, -half / 2], [0, 0], [half / 2, half / 2]);
      // (a side road opens the shoulder and nothing else: the lanes run on)
      else if ((jn || jp) && !box && !S.isDirt) {
        if (jn) lats.push([-Math.min(S.trav, nA), -Math.min(S.trav, nB)]);
        if (jp) lats.push([Math.min(S.trav, pA), Math.min(S.trav, pB)]);
      } else if (jn !== jp) lats.push([0, 0]);
      lats.push([pA, pB]);
      const lipOf = function (side, joined, ca, cb) {
        if (S.isDirt || end || span || joined || ca || cb) return false;
        if ((a.e > 0 || b.e > 0) && (a.out || b.out) === side) return false;       // the bank's own slope is there
        return !(BR && (BR.grade(a.s) > 0.02 || BR.grade(b.s) > 0.02));            // and the bridge's
      };
      return { gone: gone(mid), box: box, end: end, span: span, jn: jn, jp: jp, lats: lats, lipN: lipOf(-1, jn || mn, a.cutN, b.cutN), lipP: lipOf(1, jp || mp, a.cutP, b.cutP) };
    }
    // the foot of the gravel: on the ground, a finger into it
    function foot(p, lat) { const m = p.mit || 1, x = p.x + p.nx * lat * m, z = p.z + p.nz * lat * m; return [x, groundAt(x, z) - 0.02, z]; }
    function lipQuad(a, b, side) { return [P3(a, side * half), foot(a, side * (half + LIP)), foot(b, side * (half + LIP)), P3(b, side * half), 2]; }
    // a taper's edge at t = 0 (wide) .. 1: it leaves one line and joins the other without a corner
    function taperLat(T, t) { return half + (T.wide - half) * (1 - t * t * (3 - 2 * t)); }
    const TAPER_N = 10;

    // ---- THE FLOOR: the same triangles walk() draws, for the ground provider.
    // Done here, once, for the whole road (a streamed chunk is drawn later,
    // its floor is needed now). A flat straight stretch is one quad up to 64 m.
    {
      const flatAt = function (p) { return !S.heightAt && !(p.e > 0) && !(BR && BR.grade(p.s) !== 0) && Math.abs((p.mit || 1) - 1) < 1e-6; };
      const MADE = S.isDirt ? 2 : 1; let run = null;
      const flush = function () {
        if (!run) return;
        surfQuad(run.aL, run.aR, run.bR, run.bL, MADE);
        if (run.lipN) surfQuad.apply(null, lipQuad(run.a, run.b, -1));
        if (run.lipP) surfQuad.apply(null, lipQuad(run.a, run.b, 1));
        run = null;
      };
      for (let i = 0; i < deckPts.length - 1; i++) {
        const a = deckPts[i], b = deckPts[i + 1], D = stretch(a, b), Z = D.lats.length - 1;
        if (D.gone) { flush(); continue; }
        const eN = D.lats[0], eP = D.lats[Z];
        const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
        if (L > 1e-6 && eN[0] === eN[1] && eP[0] === eP[1] && flatAt(a) && flatAt(b)) {
          const ux = dx / L, uz = dz / L, bL = P3(b, eN[1]), bR = P3(b, eP[1]);
          if (run && run.eN === eN[0] && run.eP === eP[0] && run.lipN === D.lipN && run.lipP === D.lipP && run.len + L <= 64 &&
              Math.abs(ux - run.ux) < 1e-6 && Math.abs(uz - run.uz) < 1e-6) {
            run.bL = bL; run.bR = bR; run.b = b; run.len += L;
          } else {
            flush();
            run = { a: a, b: b, aL: P3(a, eN[0]), aR: P3(a, eP[0]), bL: bL, bR: bR, eN: eN[0], eP: eP[0], lipN: D.lipN, lipP: D.lipP, ux: ux, uz: uz, len: L };
          }
          continue;
        }
        flush();
        for (let k = 0; k < Z; k++) surfQuad(P3(a, D.lats[k][0]), P3(a, D.lats[k + 1][0]), P3(b, D.lats[k + 1][1]), P3(b, D.lats[k][1]), MADE);
        if (D.lipN) surfQuad.apply(null, lipQuad(a, b, -1));
        if (D.lipP) surfQuad.apply(null, lipQuad(a, b, 1));
      }
      flush();
      for (const T of TAPERS) for (let k = 0; k < TAPER_N; k++) {
        const t0 = k / TAPER_N, t1 = (k + 1) / TAPER_N, p0 = at(T.wideS + (T.thinS - T.wideS) * t0), p1 = at(T.wideS + (T.thinS - T.wideS) * t1);
        const w0 = taperLat(T, t0), w1 = taperLat(T, t1);
        for (const side of [-1, 1]) {
          surfQuad(P3(p0, side * half), P3(p0, side * w0), P3(p1, side * w1), P3(p1, side * half));
          surfQuad(P3(p0, side * w0), foot(p0, side * (w0 + LIP)), foot(p1, side * (w1 + LIP)), P3(p1, side * w1), 2);
        }
      }
      for (const end of [[S.headA, st[0], -1], [S.headB, st[st.length - 1], 1]]) {
        if (!end[0] || S.isDirt) continue;
        const p = end[1], dir = end[2], R = HEAD_R, cx = p.x + p.tx * dir * (R - 2), cz = p.z + p.tz * dir * (R - 2), y = yAt(p, 0);
        for (let k = 0; k < 28; k++) {
          const a0 = k / 28 * Math.PI * 2, a1 = (k + 1) / 28 * Math.PI * 2;
          surfTri([cx, y, cz], [cx + Math.cos(a0) * R, y, cz + Math.sin(a0) * R], [cx + Math.cos(a1) * R, y, cz + Math.sin(a1) * R]);
        }
      }
      // the bank's fill slope, as drawn in walk()
      if (S.bank) {
        for (let i = 0; i < st.length - 1; i++) {
          const a = st[i], b = st[i + 1];
          if (!(a.e > 0 || b.e > 0)) continue;
          const side = a.out || b.out; if (!side) continue;
          const ha = yAt(a, side * half) - S.deckY, hb = yAt(b, side * half) - S.deckY;
          surfQuad(P3(a, side * half, -0.01), [a.x + a.nx * side * (half + 2 * ha + 0.3), -0.02, a.z + a.nz * side * (half + 2 * ha + 0.3)],
            [b.x + b.nx * side * (half + 2 * hb + 0.3), -0.02, b.z + b.nz * side * (half + 2 * hb + 0.3)], P3(b, side * half, -0.01), 0);
        }
      }
    }

    /* (a piece at a time: a chunk of the freeway was 28 ms in one frame of a phone's drive, the first of its road, with the
       scans, more. Whoever wants it now drains it.) */
    function* walkSteps() {
    runN = 0;

    // ---- DECK --------------------------------------------------------------
    // A JUNCTION BOX, where two highways cross, IS PLAIN ASPHALT on the side the
    // other comes in: no rumble, no lane paint, no markers. (A side road opens
    // the shoulder only.) The deck is split exactly at every
    // box boundary so the rumble stops square, not on a station; the far side
    // of a T runs on as if nothing were there.
    function inBox(sq, side) {
      for (const g of gaps) if (!g.side && sq >= g.s0 && sq <= g.s1 && (side == null || (side < 0 ? g.neg : g.pos))) return true;
      return false;
    }
    // toward a town the asphalt becomes the town's, and out of a freeway's end it is still the freeway's
    const LK = CBZ.roadLook, grey = function (kind) { return (LK.asphalt(kind).tint & 255) / (LK.asphalt(KIND).tint & 255); }, TOWN = grey("street"), WIDER = grey("highway");
    function tone(sq) {
      if (S.isDirt) return DIRT_TRACK_RGB;                       // groundSkin reads the soil tone off the vertex
      let t = 0;
      for (const T of TAPERS) if (sq > T.s0 - 0.01 && sq < T.s1 + 0.01) { const k = 1 + (WIDER - 1) * (1 - Math.abs(sq - T.wideS) / (T.s1 - T.s0)); return [k, k, k]; }
      for (const e of ENDS) if (!e.join && sq > e.s0 - 0.01 && sq < e.s1 + 0.01) t = Math.max(t, 1 - Math.abs(sq - (e.s0 < 0 ? 0 : totalS)) / e.len);
      if (!(t > 0)) return null;
      const k = 1 + (TOWN - 1) * t; return [k, k, k];
    }
    for (let i = 0; i < deckPts.length - 1; i++) {
      if ((i & 63) === 63) yield;
      const a = deckPts[i], b = deckPts[i + 1], C = chunkOf((a.s + b.s) / 2);
      if (C.off) continue;
      const D = stretch(a, b);
      if (D.gone) continue;
      const va = a.s, vb = b.s, ca = tone(a.s), cb = tone(b.s);
      for (let k = 0; k + 1 < D.lats.length; k++) {
        const L = D.lats[k], R = D.lats[k + 1], sd = L[0] + R[0];
        const lanes = !D.box && Math.abs(sd) / 2 < S.trav && Math.max(Math.abs(L[0]), Math.abs(R[0])) <= S.trav + 1e-6;
        const joined = lanes ? false : sd < -1e-6 ? D.jn : sd > 1e-6 ? D.jp : D.box && (D.jn || D.jp);
        const eo = S.isDirt || joined || D.end ? 1e4 : S.trav, ei = S.median && !S.isDirt && !joined && !D.end ? S.medHalf : 0;
        const la = S.isDirt ? [0, S.laneW, 0, half] : [joined ? 0 : S.medHalf, S.laneW, joined ? 0 : S.lanesPerDir, joined || D.span ? 0 : half];
        // (plain asphalt, where all drive: as dark as the worn lanes beside it)
        const mouth = joined && !S.isDirt && CBZ.roadJoins ? CBZ.roadJoins.worn : 1, dim = function (c) { return mouth === 1 ? c : (c || WHITE3).map(function (v) { return v * mouth; }); };
        const xa = dim(ca), sa = dim(cb) || WHITE3;
        const aL = P3(a, L[0]), aR = P3(a, R[0]), bL = P3(b, L[1]), bR = P3(b, R[1]);
        C.deck.tri(aL, aR, bR, xa, true, [L[0], va, eo, ei], [R[0], va, eo, ei], [R[1], vb, eo, ei], la, xa || WHITE3, sa);
        C.deck.tri(aL, bR, bL, xa, true, [L[0], va, eo, ei], [R[1], vb, eo, ei], [L[1], vb, eo, ei], la, sa, sa);
      }
      // THE EDGE IS NOT A KNIFE'S: gravel lies against it, down to the land
      for (const side of [-1, 1]) if (side < 0 ? D.lipN : D.lipP) lip(C, lipQuad(a, b, side), va, vb);
    }
    // (the surface shader makes gravel of whatever lies past the deck's half width)
    function lip(C, Q, va, vb) {
      const la = [0, S.laneW, 0, half], q = half + LIP;
      C.deck.tri(Q[0], Q[1], Q[2], null, true, [half, va, 1e4, 0], [q, va, 1e4, 0], [q, vb, 1e4, 0], la);
      C.deck.tri(Q[0], Q[2], Q[3], null, true, [half, va, 1e4, 0], [q, vb, 1e4, 0], [half, vb, 1e4, 0], la);
    }

    const WHITE = paintCol("white"), YELLOW = paintCol("yellow"), RPM = raw(0xd8d8d0), RPMY = raw(0xd09018), LW = LK.line;
    // ---- TAPERS: asphalt each side from the wider deck's edge in to this
    //      one's, and the edge line that leads the outer lanes in ------------
    for (const T of TAPERS) {
      const C = chunkOf((T.s0 + T.s1) / 2);
      if (C.off) continue;
      for (let k = 0; k < TAPER_N; k++) {
        const t0 = k / TAPER_N, t1 = (k + 1) / TAPER_N, p0 = at(T.wideS + (T.thinS - T.wideS) * t0), p1 = at(T.wideS + (T.thinS - T.wideS) * t1);
        const w0 = taperLat(T, t0), w1 = taperLat(T, t1), la = [0, 3.6, 0, half], ca = tone(p0.s) || WHITE3, cb = tone(p1.s) || WHITE3;
        // the edge line runs a shoulder's width inside, on to this deck's own
        const l0 = S.trav + LW / 2 + (T.wide - SHOULDER_OUT - S.trav) * (w0 - half) / (T.wide - half), l1 = S.trav + LW / 2 + (T.wide - SHOULDER_OUT - S.trav) * (w1 - half) / (T.wide - half);
        for (const side of [-1, 1]) {
          const A = P3(p0, side * half), B = P3(p0, side * w0), E = P3(p1, side * w1), D = P3(p1, side * half);
          // (its lateral is told from its own edge, so the edge breaks up like the deck's)
          C.deck.tri(A, B, E, ca, true, [half * 2 - w0, p0.s, 1e4, 0], [half, p0.s, 1e4, 0], [half, p1.s, 1e4, 0], la, ca, cb);
          C.deck.tri(A, E, D, ca, true, [half * 2 - w0, p0.s, 1e4, 0], [half, p1.s, 1e4, 0], [half * 2 - w1, p1.s, 1e4, 0], la, cb, cb);
          lip(C, [B, foot(p0, side * (w0 + LIP)), foot(p1, side * (w1 + LIP)), E], p0.s, p1.s);
          C.paint.quad(P3(p0, side * l0 - LW / 2, 0.012), P3(p0, side * l0 + LW / 2, 0.012), P3(p1, side * l1 + LW / 2, 0.012), P3(p1, side * l1 - LW / 2, 0.012), WHITE, true);
        }
      }
    }

    // ---- A TURNING CIRCLE at a free end (the plan's `head`): the road ends
    //      in a place to turn round, not in a square edge on the grass ---------
    for (const end of [[S.headA, st[0], -1], [S.headB, st[st.length - 1], 1]]) {
      if (!end[0] || S.isDirt) continue;
      const p = end[1], dir = end[2], C = chunkOf(p.s);
      if (C.off) continue;
      const R = HEAD_R, cx = p.x + p.tx * dir * (R - 2), cz = p.z + p.tz * dir * (R - 2), y = yAt(p, 0);
      const la = [0, 3.6, 0, R], N = 28;
      for (let k = 0; k < N; k++) {
        const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2;
        const q0 = [cx + Math.cos(a0) * R, y, cz + Math.sin(a0) * R], q1 = [cx + Math.cos(a1) * R, y, cz + Math.sin(a1) * R];
        C.deck.tri([cx, y, cz], q0, q1, null, true, [0, 0, 1e4, 0], [R * Math.cos(a0), R * Math.sin(a0), 1e4, 0], [R * Math.cos(a1), R * Math.sin(a1), 1e4, 0], la);
        // the edge line round it, open where the road comes in
        const ux = Math.cos((a0 + a1) / 2), uz = Math.sin((a0 + a1) / 2);
        if (ux * -p.tx * dir + uz * -p.tz * dir > 0.86) continue;
        const r0 = R - 0.6 - LW, r1 = R - 0.6;
        C.paint.quad([cx + Math.cos(a0) * r0, y + 0.012, cz + Math.sin(a0) * r0], [cx + Math.cos(a0) * r1, y + 0.012, cz + Math.sin(a0) * r1],
          [cx + Math.cos(a1) * r1, y + 0.012, cz + Math.sin(a1) * r1], [cx + Math.cos(a1) * r0, y + 0.012, cz + Math.sin(a1) * r0], WHITE, true);
      }
    }

    yield;
    // ---- PAINT (paved only) -------------------------------------------------
    function stripe(s0, s1, lat, w, color) {
      // solid line along [s0,s1] at lateral lat, sampled on stations
      const pts = [at(s0)];
      for (const p of st) if (p.s > s0 && p.s < s1 && p.keep) pts.push(p);
      pts.push(at(s1));
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], C = chunkOf((a.s + b.s) / 2);
        if (C.off) continue;
        C.paint.quad(P3(a, lat - w / 2, 0.012), P3(a, lat + w / 2, 0.012), P3(b, lat + w / 2, 0.012), P3(b, lat - w / 2, 0.012), color, true);
      }
    }
    function cutAtS(s, side) { const p = at(s, _atS); return isCut(p, side); }
    // a raised marker on the road: a hand's breadth, two centimetres proud
    function marker(sq, lat, color) {
      const C = chunkOf(sq);
      if (C.off) return;
      // (a low prism: the two faces a driver sees)
      const a = at(sq - 0.06), m = at(sq), b = at(sq + 0.06), h = 0.05;
      const r0 = P3(m, lat - h, 0.024), r1 = P3(m, lat + h, 0.024);
      C.paint.quad(P3(a, lat - h, 0.003), P3(a, lat + h, 0.003), r1, r0, color, true);
      C.paint.quad(r0, r1, P3(b, lat + h, 0.003), P3(b, lat - h, 0.003), color, true);
    }
    // the two yellow lines of a median close round its end in a half ellipse
    function medianNose(sq, dir) {
      const C = chunkOf(sq), w = S.medHalf - LW / 2;
      if (C.off) return;
      for (let k = 0; k < 8; k++) {
        const a0 = -Math.PI / 2 + Math.PI * k / 8, a1 = -Math.PI / 2 + Math.PI * (k + 1) / 8, len = 1.6 * w;
        const p0 = at(sq + dir * len * Math.cos(a0)), p1 = at(sq + dir * len * Math.cos(a1)), q0 = at(sq + dir * (len - LW) * Math.cos(a0)), q1 = at(sq + dir * (len - LW) * Math.cos(a1));
        C.paint.quad(P3(q0, (w - LW / 2) * Math.sin(a0), 0.012), P3(p0, (w + LW / 2) * Math.sin(a0), 0.012), P3(p1, (w + LW / 2) * Math.sin(a1), 0.012), P3(q1, (w - LW / 2) * Math.sin(a1), 0.012), YELLOW, true);
      }
    }
    if (S.markings && !S.isDirt) {
      const endPad = 1.0;
      for (const side of [-1, 1]) {
        // outer edge line — broken where an attached ramp lane owns the edge
        for (const r of yield* runsSteps(function (s) { return !inEnd(s) && !cutAtS(s, side) && !inGap(s, side, false); }, endPad, totalS - endPad, 2)) {
          if (r[1] - r[0] > 1) stripe(r[0], r[1], side * (S.trav + LW / 2), LW, WHITE);
        }
        if (S.median) {
          for (const r of yield* runsSteps(function (s) { return !inEnd(s) && !inGap(s, 0, true); }, endPad, totalS - endPad, 2)) {
            if (!(r[1] - r[0] > 1)) continue;
            stripe(r[0], r[1], side * (S.medHalf - LW / 2), LW, YELLOW);
            if (side > 0) { if (r[0] > 4) medianNose(r[0], -1); if (r[1] < totalS - 4) medianNose(r[1], 1); }
          }
        }
        // lane dividers: dash, gap, and a raised marker in the middle of every other gap
        for (let k = 1; k < S.lanesPerDir; k++) {
          const lat = side * (S.medHalf + k * S.laneW);
          yield;
          for (let s = 6; s + LK.dash < totalS - endPad; s += LK.cycle) {
            if (inBox(s, side) || inBox(s + LK.dash, side) || gone(s) || gone(s + LK.dash)) continue;
            const C = chunkOf(s + LK.dash / 2);
            if (C.off) continue;
            const a = at(s), b = at(s + LK.dash), h = CBZ.hash01 ? CBZ.hash01(Math.round(a.x), Math.round(a.z), 41) : 0.5;
            C.paint.quad(P3(a, lat - LW / 2, 0.012), P3(a, lat + LW / 2, 0.012), P3(b, lat + LW / 2, 0.012), P3(b, lat - LW / 2, 0.012), paintCol("white", 1 - (1 - LK.paint.wornK) * h * 0.7), true);
            if (((s / LK.cycle) | 0) % 2 === 0) marker(s + LK.dash + (LK.cycle - LK.dash) / 2, lat, RPM);
          }
        }
        // yellow markers beside the inner edge line every 24 m
        if (S.median) for (let s = 12; s < totalS - 2; s += 24) if (!inEnd(s) && !inGap(s, 0, true) && !inBox(s)) marker(s, side * (S.medHalf + 0.12), RPMY);
      }
      // undivided: double yellow in the middle, up to the very end (a divided
      // road's last metres have no centre line: where its median goes is the join's)
      const mid = (LK.gapDouble + LW) / 2;
      for (const r of yield* runsSteps(function (s) { return !S.median && !gone(s) && !(inGap(s, 0, true) && inBox(s)); }, 0, totalS, 2)) {
        if (r[1] - r[0] < 1) continue;
        stripe(r[0], r[1], -mid, LW, YELLOW); stripe(r[0], r[1], mid, LW, YELLOW);
      }
    }

    yield;
    // ---- MEDIAN BARRIER (F-shape) -------------------------------------------
    const CONC = col(0xa4a39b), CONC_D = col(0x8d8c85), STEEL = col(0x9aa1a8), POST = col(0x707780);
    const CUSH_Y = col(0xe2b418), CUSH_K = col(0x1f1f21), DEL_W = col(0xf4f4ee), DEL_P = col(0x7a7d78);
    const STONE = [col(0x6f6a61), col(0x5f5b54), col(0x7c776c), col(0x55524c), col(0x837d71)];
    const FILL = raw(0x222b1a), WALL_A = col(0x9e998e), WALL_B = col(0x928d82);
    const F_SHAPE = [[-0.305, 0], [-0.305, 0.075], [-0.18, 0.255], [-0.075, 0.81], [0.075, 0.81], [0.18, 0.255], [0.305, 0.075], [0.305, 0]];
    const W_BEAM = [[0, -0.155], [0.06, -0.1], [0.02, -0.05], [0.02, 0.05], [0.06, 0.1], [0, 0.155]];
    function extrude(acc, s0, s1, lat, profile, color, yBase, closed) {
      // profile [latOffset, height]; along stations between s0..s1
      const pts = [at(s0)];
      for (const p of st) if (p.s > s0 + 0.5 && p.s < s1 - 0.5 && p.keep) pts.push(p);
      pts.push(at(s1));
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], C = acc || chunkOf((a.s + b.s) / 2);
        if (C.off) continue;
        const A = C.furn || C;
        for (let k = 0; k < profile.length - 1 + (closed ? 1 : 0); k++) {
          const p0 = profile[k], p1 = profile[(k + 1) % profile.length];
          const ya = yBase != null ? yBase : 0;
          A.quad(P3(a, lat + p0[0], ya + p0[1]), P3(a, lat + p1[0], ya + p1[1]), P3(b, lat + p1[0], ya + p1[1]), P3(b, lat + p0[0], ya + p0[1]),
            k === 1 || k === 5 ? CONC_D : color);
        }
      }
    }
    function cushion(s, lat, dir) {
      const p = at(s), C = chunkOf(s), y = yAt(p, lat);
      const cx = p.x + p.nx * lat + p.tx * dir * 1.2, cz = p.z + p.nz * lat + p.tz * dir * 1.2;
      C.furn.box(cx, y + 0.45, cz, p.tx, p.tz, 1.1, 0.45, 0.32, CUSH_Y);
      for (let k = -1; k <= 1; k += 2) C.furn.box(cx + p.tx * k * 0.55, y + 0.46, cz + p.tz * k * 0.55, p.tx, p.tz, 0.12, 0.46, 0.33, CUSH_K);
      pendingCushions.push([Math.min(s, s + dir * 2.3), Math.max(s, s + dir * 2.3), lat]);
    }
    const pendingCushions = [];
    const RAIL = { mat: "rail" }, BARRIER = { mat: "barrier" }, SCREEN = { mat: "concrete", t: 0.16 };      // (what it is, for who drives into it: city/standing.js)
    function addWallColliders(s0, s1, lat, hwid, h, yOff, give) {
      // honest boxes on straight axis-aligned runs only (see header)
      for (const run of runs) {
        const ra = st[run.i0].s, rb = st[run.i1].s;
        const a0 = Math.max(s0, ra), b0 = Math.min(s1, rb);
        if (b0 - a0 < 0.5) continue;
        for (let s = a0; s < b0 - 0.01; s += 40) {
          const e = Math.min(b0, s + 40), ck = chunkOf((s + e) / 2);
          if (ck.off) continue;
          const m = at((s + e) / 2);
          const cx = m.x + m.nx * lat, cz = m.z + m.nz * lat;
          const y = yAt(m, lat) + (yOff || 0);
          const c = CBZ.orientedCollider
            ? CBZ.orientedCollider(cx, cz, hwid, (e - s) / 2, Math.atan2(m.tx, m.tz), y - 0.3, y + h)
            : { minX: cx - hwid, maxX: cx + hwid, minZ: cz - (e - s) / 2, maxZ: cz + (e - s) / 2, y0: y - 0.3, y1: y + h };
          if (CBZ.standing) CBZ.standing.mark(c, give || BARRIER);
          colliders.push(c);
          colliders.push(ck);
        }
      }
    }
    if (S.median && !S.isDirt && S.medianW >= 0.8) {
      const pierHit = function (s) {
        if (!PIERS.length) return false;
        const p = at(s);
        for (const g of PIERS) if (Math.hypot(p.x - g.x, p.z - g.z) < g.r) return true;
        return false;
      };
      for (const r of yield* runsSteps(function (s) { return !inEnd(s) && !inGap(s, 0, true) && !pierHit(s); }, 3, totalS - 3, 2)) {
        if (r[1] - r[0] < 6) continue;
        extrude(null, r[0], r[1], 0, F_SHAPE, CONC, 0, false);
        cushion(r[0], 0, -1); cushion(r[1], 0, 1);
        addWallColliders(r[0], r[1], 0, 0.3, 0.81, 0);
      }
      for (const c of pendingCushions) addWallColliders(c[0], c[1], c[2], 0.33, 0.9, 0);
    }

    yield;
    // ---- GUARDRAILS, RIP-RAP FILL, DELINEATORS ------------------------------
    function railWanted(p, side) {
      if (S.isDirt) return false;
      if (side < 0 ? p.cutN : p.cutP) return false;
      if (side < 0 ? p.wN : p.wP) return true;                      // over water: a causeway edge
      // outside of a curve: a freeway's. A two-lane country road's bend is
      // marked by its delineators (a W-beam round every one of them was a
      // steel fence down the whole road, and 20 triangles a post)
      if (p.e > 0 && p.out === side) return S.lanesPerDir >= 2;
      if (BR && BR.onFill(p.s)) return true;                        // up on a bridge approach: a drop either side
      return false;
    }
    function* stoneStrip(side, s0, s1) {
      // armour stone from the deck edge down below the sea surface
      const seaY = (CBZ.SEA_Y != null ? CBZ.SEA_Y : -0.48);
      const rows = [[0, 0], [0.7, -0.12], [1.9, -0.75], [3.2, -1.55], [4.8, -2.7]];
      const pts = [at(s0)];
      for (const p of st) if (p.s > s0 && p.s < s1) pts.push(p);
      pts.push(at(s1));
      // resample to ~1.6 m for lumpy stones
      const fine = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const n = Math.max(1, Math.ceil((pts[i + 1].s - pts[i].s) / 1.6));
        for (let k = 0; k < n; k++) fine.push(at(pts[i].s + (pts[i + 1].s - pts[i].s) * k / n));
      }
      fine.push(pts[pts.length - 1]);
      const edge = side * half;
      function V(p, r) {
        const lat = edge + side * rows[r][0];
        const top = yAt(p, edge);
        const jx = CBZ.hash01 ? CBZ.hash01(Math.round(p.x * 3), Math.round(p.z * 3), 71 + r) : 0.5;
        const jy = CBZ.hash01 ? CBZ.hash01(Math.round(p.z * 3), Math.round(p.x * 3), 13 + r) : 0.5;
        // (under the shoulder's slope as far as that goes, 70 cm out and 10 down: a stone laid in it by chance shimmered through it)
        const y = r === 0 ? top - 0.09 : r === 1 ? top - 0.17 - jy * 0.25 : Math.max(seaY - 2.8, top + rows[r][1] + (jy - 0.5) * 0.45);
        return [p.x + p.nx * (lat + side * (r ? (jx - 0.5) * 0.5 : 0)), y, p.z + p.nz * (lat + side * (r ? (jx - 0.5) * 0.5 : 0))];
      }
      for (let i = 0; i < fine.length - 1; i++) {
        if ((i & 31) === 31) yield;
        const a = fine[i], b = fine[i + 1], C = chunkOf((a.s + b.s) / 2);
        if (C.off) continue;
        for (let r = 0; r < rows.length - 1; r++) {
          const h = CBZ.hash01 ? CBZ.hash01(Math.round(a.s * 2), r, 5 + side) : 0.5;
          C.furn.quad(V(a, r), V(a, r + 1), V(b, r + 1), V(b, r), STONE[(h * STONE.length) | 0]);
        }
      }
    }
    /* A RAIL DOES NOT JUST STOP. Its last three panels swing out from the road
       and end in the yellow and black head that takes a car's nose. */
    const FLARE = 5.7, OUT = 0.6;
    function* guardrail(side, s0, s1, collide) {
      const lat = side * (half - 0.45), f0 = s0 + FLARE, f1 = s1 - FLARE;
      const beamProf = W_BEAM.map(function (q) { return [side * q[0], q[1]]; });
      extrude(null, f0, f1, lat, beamProf, STEEL, 0.62, false);
      let n = 0; yield;
      const latAt = function (sq) { const u = Math.max(0, f0 - sq, sq - f1) / FLARE; return lat + side * OUT * u * u; };
      const yOf = function (p, l) { const x = p.x + p.nx * l, z = p.z + p.nz * l; return Math.abs(l) <= half ? yAt(p, l) : Math.max(groundAt(x, z), yAt(p, side * half) - (Math.abs(l) - half) * 0.15); };
      const count = Math.max(1, Math.round((s1 - s0) / 1.905));
      for (let k = 0; k <= count; k++) {
        const s = s0 + (s1 - s0) * k / count;
        if ((++n & 31) === 0) yield;
        const C = chunkOf(s);
        if (C.off) continue;
        const p = at(s), l = latAt(s), y = yOf(p, l), x = p.x + p.nx * (l + side * 0.12), z = p.z + p.nz * (l + side * 0.12);
        C.furn.box(x, y + 0.36, z, p.tx, p.tz, 0.05, 0.4, 0.075, POST);
        C.furn.box(x - p.nx * side * 0.07, y + 0.62, z - p.nz * side * 0.07, p.tx, p.tz, 0.18, 0.1, 0.05, POST);   // blockout
      }
      for (const end of [[s0, f0, -1], [f1, s1, 1]]) {
        for (let k = 0; k < 3; k++) {
          const sa = end[0] + FLARE * k / 3, sb = end[0] + FLARE * (k + 1) / 3, C = chunkOf((sa + sb) / 2);
          if (C.off) continue;
          const a = at(sa), b = at(sb), la = latAt(sa), lb = latAt(sb), ya = yOf(a, la) + 0.62, yb = yOf(b, lb) + 0.62;
          const V = function (p, l, y, q) { return [p.x + p.nx * (l + q[0]), y + q[1], p.z + p.nz * (l + q[0])]; };
          for (let q = 0; q + 1 < beamProf.length; q++) C.furn.quad(V(a, la, ya, beamProf[q]), V(a, la, ya, beamProf[q + 1]), V(b, lb, yb, beamProf[q + 1]), V(b, lb, yb, beamProf[q]), STEEL);
        }
        const tip = end[2] < 0 ? s0 : s1, C = chunkOf(tip);
        if (C.off) continue;
        const p = at(tip), l = latAt(tip), y = yOf(p, l), x = p.x + p.nx * l + p.tx * end[2] * 0.15, z = p.z + p.nz * l + p.tz * end[2] * 0.15;
        C.furn.box(x, y + 0.62, z, p.tx, p.tz, 0.18, 0.3, 0.17, STEEL);
        for (let k = 0; k < 4; k++) C.furn.box(x + p.tx * end[2] * 0.19, y + 0.395 + k * 0.15, z + p.tz * end[2] * 0.19, p.tx, p.tz, 0.012, 0.075, 0.18, k & 1 ? CUSH_K : CUSH_Y);
        // the head stands a step off the rail's line: it is solid where it stands
        if (collide) addWallColliders(Math.min(tip, tip + end[2] * 0.35), Math.max(tip, tip + end[2] * 0.35) + 0.3, l, 0.2, 0.92, 0, RAIL);
      }
      if (!collide) return;
      addWallColliders(f0 - FLARE / 2, f1 + FLARE / 2, lat, 0.18, 0.82, 0, RAIL);
      addWallColliders(s0, f0 - FLARE / 2, lat + side * OUT * 0.6, 0.22, 0.82, 0, RAIL); addWallColliders(f1 + FLARE / 2, s1, lat + side * OUT * 0.6, 0.22, 0.82, 0, RAIL);
    }
    for (const side of [-1, 1]) {
      // water fill
      for (const r of yield* runsSteps(function (s) { const p = at(s, _atS); return side < 0 ? waterSide(p, -1) : waterSide(p, 1); }, 0, totalS, 4)) {
        yield* stoneStrip(side, Math.max(0, r[0] - 4), Math.min(totalS, r[1] + 4));
      }
      if (S.isDirt) continue;
      // rails: water edges (solid), curve outsides (visual on arcs)
      for (const r of yield* runsSteps(function (s) {
        const p = at(s);
        p.cutN = isCut(p, -1); p.cutP = isCut(p, 1);
        p.wN = side < 0 && waterSide(p, -1); p.wP = side > 0 && waterSide(p, 1);
        return railWanted(p, side) && !inGap(s, side, false);
      }, 2, totalS - 2, 2)) {
        if (r[1] - r[0] < 16) continue;
        yield* guardrail(side, r[0], r[1], true);
      }
      // delineators where there is no rail
      for (let s = 20; s < totalS - 10; s += 48) {
        const p = at(s);
        if (inEnd(s) || inGap(s, side, false) || isCut(p, side)) continue;
        if (waterSide(p, side) || (p.e > 0 && p.out === side && S.lanesPerDir >= 2)) continue;
        if (BR && BR.near(s)) continue;                            // the approach has its rail, the span its parapet
        if (chunkOf(s).off) continue;
        // (on the driver's right both ways: a white reflector, a hand under the top of a grey post, clear of the gravel)
        const lat = side * (half + LIP + 0.4), x = p.x + p.nx * lat, z = p.z + p.nz * lat, g = groundAt(x, z), C = chunkOf(s);
        C.furn.box(x, g + 0.58, z, p.tx, p.tz, 0.03, 0.6, 0.05, DEL_P, true);
        C.furn.box(x, g + 1.06, z, p.tx, p.tz, 0.036, 0.07, 0.045, DEL_W, true);
      }
    }
    // superelevation fill slope outside the raised edge
    if (S.bank) {
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i], b = st[i + 1];
        if (!(a.e > 0 || b.e > 0)) continue;
        const side = a.out || b.out; if (!side) continue;
        const C = chunkOf((a.s + b.s) / 2);
        if (C.off) continue;
        const ha = yAt(a, side * half) - S.deckY, hb = yAt(b, side * half) - S.deckY;
        const aT = P3(a, side * half, -0.01), bT = P3(b, side * half, -0.01);
        const aB = [a.x + a.nx * side * (half + 2 * ha + 0.3), -0.02, a.z + a.nz * side * (half + 2 * ha + 0.3)];
        const bB = [b.x + b.nx * side * (half + 2 * hb + 0.3), -0.02, b.z + b.nz * side * (half + 2 * hb + 0.3)];
        C.furn.quad(aT, aB, bB, bT, FILL);
      }
    }

    yield;
    // ---- SOUND WALLS near towns --------------------------------------------
    if (towns) {
      if (towns.length) {
        const wallLat = half + WALL_LAT;
        // Pre-collect other highway segment bounding boxes + interchange ramp points so no
        // soundwall ever juts across a crossing highway, intersection corner, or flyover ramp.
        const otherSegs = [];
        for (let hi = 0; hi < _highways.length; hi++) {
          const oh = _highways[hi];
          if (!oh || oh === rec || !oh.spec) continue;
          const op = Array.isArray(oh.spec.smooth) ? oh.spec.smooth : oh.spec.path;
          if (!op || op.length < 2) continue;
          const pad = (oh.half || 12) + 12;
          for (let k = 0; k < op.length - 1; k++) {
            const a = op[k], b = op[k + 1];
            otherSegs.push([a.x, a.z, b.x, b.z, pad, Math.min(a.x, b.x) - pad, Math.max(a.x, b.x) + pad, Math.min(a.z, b.z) - pad, Math.max(a.z, b.z) + pad]);
          }
        }
        const nearOtherHwy = function (x, z) {
          for (let i = 0; i < otherSegs.length; i++) {
            const o = otherSegs[i];
            if (x < o[5] || x > o[6] || z < o[7] || z > o[8]) continue;
            const dx = o[2] - o[0], dz = o[3] - o[1], l2 = dx * dx + dz * dz;
            let t = l2 > 1e-6 ? ((x - o[0]) * dx + (z - o[1]) * dz) / l2 : 0;
            if (t < 0) t = 0; else if (t > 1) t = 1;
            const px = o[0] + dx * t - x, pz = o[1] + dz * t - z;
            if (px * px + pz * pz < o[4] * o[4]) return true;
          }
          return false;
        };
        const nearGapWall = function (s) {
          for (let i = 0; i < gaps.length; i++) {
            const g = gaps[i];
            if (s >= g.s0 - 38 && s <= g.s1 + 38) return true;
          }
          return false;
        };
        for (const side of [-1, 1]) {
          const near = function (s) {
            const p = at(s, _atS);
            const x = p.x + p.nx * side * wallLat, z = p.z + p.nz * side * wallLat;
            if (inGap(s, side, false) || nearGapWall(s) || isCut(p, side) || waterSide(p, side) || nearOtherHwy(x, z)) return false;
            return soundWallNear(towns, x, z, p.x, p.z);
          };
          for (const run of runs) {
            for (const r of yield* runsSteps(near, st[run.i0].s + 6, st[run.i1].s - 6, 4)) {
              if (r[1] - r[0] < 30) continue;
              const lat = side * wallLat;
              yield;
              for (let s = r[0]; s < r[1] - 0.5; s += 4) {
                const e = Math.min(r[1], s + 4), m = at((s + e) / 2), C = chunkOf(m.s);
                if (C.off) continue;
                const x = m.x + m.nx * lat, z = m.z + m.nz * lat, g = groundAt(x, z);
                const tone = (((s / 4) | 0) % 3 === 0) ? WALL_B : WALL_A;
                C.furn.box(x, g + 2.25, z, m.tx, m.tz, (e - s) / 2 - 0.12, 2.25, 0.12, tone);
                C.furn.box(x + m.tx * ((e - s) / 2), g + 2.4, z + m.tz * ((e - s) / 2), m.tx, m.tz, 0.16, 2.4, 0.2, POST);
                C.furn.box(x, g + 4.55, z, m.tx, m.tz, (e - s) / 2, 0.06, 0.16, CONC_D);
              }
              addWallColliders(r[0], r[1], lat, 0.2, 4.6, -S.deckY, SCREEN);
            }
          }
        }
      }
    }

    }   // walkSteps()
    function walk() { const it = walkSteps(); while (!it.next().done) {} }

    // ---- emit chunk meshes ---------------------------------------------------
    const deckMat = deckLayer(S.isDirt ? "dirt" : S.theme === "concrete" ? "concrete" : KIND === "country" ? KIND : "asphalt", S.layer || 0);
    function emit(list, cols, group) { const it = emitSteps(list, cols, group); while (!it.next().done) {} }
    function* emitSteps(list, cols, group) {
      for (const C of list) {
        if (!C) continue;
        const d = yield* C.deck.meshSteps(deckMat);
        if (d) { d.receiveShadow = true; group.add(d); }
        yield;
        const detail = [];
        const pm = yield* C.paint.meshSteps(M.paint);
        if (pm) { pm.renderOrder = 1; pm.userData.roadPaint = true; group.add(pm); detail.push(pm); }
        yield;
        const fm = yield* C.furn.meshSteps(M.furn);
        if (fm) { fm.castShadow = false; fm.receiveShadow = true; group.add(fm); detail.push(fm); }
        if (detail.length && d) registerChunk(d, detail);
      }
      if (CBZ.colliders) for (let i = 0; i < cols.length; i += 2) CBZ.colliders.push(cols[i]);
    }
    // On desktop build all highway chunks upfront (each 400 m chunk is frustum-culled
    // and cheap) so highways never pop into player view; keep chunk streaming on mobile.
    const SL = !!(CBZ.isMobileDevice && CBZ.slice && CBZ.sliceAt && CBZ.sliceKeepsRect && city && city.root);
    if (!SL) {
      // the whole city (or a relief-following road, whose ground oracle is only
      // final for the build it is drawn in): every chunk now, as always
      chunks = []; colliders = []; want = null;
      walk();
      emit(chunks, colliders, rec.group);
      chunks = colliders = null;
    } else {
      // A SLICE: each chunk is a CBZ.sliceAt job over its own rect. The chunks
      // the slice sees are drawn by one walk now; the rest are queued (the
      // streamer walks again when one comes into range, replaying the scans).
      const reach = half + 12;            // rip-rap, sound walls, fill, delineators
      const rects = [];
      for (let k = 0; k <= LASTK; k++) {
        // strips on a flat straight run only keep every 8th station (64 m),
        // so a quad owned by this chunk can reach 32 m past its end
        const s0 = k * CHUNK - 72, s1 = (k + 1) * CHUNK + 72;
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (const p of st) {
          if (p.s < s0 || (p.s > s1 && k < LASTK)) continue;
          if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z;
        }
        rects.push(x0 <= x1 ? { minX: x0 - reach, maxX: x1 + reach, minZ: z0 - reach, maxZ: z1 + reach } : null);
      }
      runMemo = [];
      let doneMemo = null;            // the scans of the first whole walk of this road
      let boot = null, bootCols = null;
      const bootWant = rects.map(function (r) { return !!(r && CBZ.sliceKeepsRect(r.minX, r.maxX, r.minZ, r.maxZ)); });
      if (bootWant.indexOf(true) >= 0) {
        chunks = []; colliders = []; want = bootWant;
        walk(); runMemo.done = true; doneMemo = runMemo;
        boot = chunks; bootCols = colliders;
      }
      const parent = city.root;
      rects.forEach(function (r, k) {
        if (!r) return;
        const raise = function* () {
          let list, cols;
          if (bootWant[k]) {
            // drawn by the boot walk (consumed once: a freed chunk re-walks)
            bootWant[k] = false;
            list = boot[k] ? [boot[k]] : []; cols = [];
            if (boot[k]) for (let i = 0; i < bootCols.length; i += 2) if (bootCols[i + 1] === boot[k]) cols.push(bootCols[i], null);
            boot[k] = null;
          } else {
            /* THE PIECES OF TWO WALKS MAY LIE BETWEEN EACH OTHER (somebody nearer is built first): what a walk writes to is this
               closure's, so each has its own, put in place for its piece and taken out after it */
            const mine = { chunks: [], colliders: [], want: [], memo: doneMemo || [], n: 0 }; mine.want[k] = true;
            const it = walkSteps();
            for (let first = true; ; first = false) {
              const was = [chunks, colliders, want, runMemo, runN]; let q;
              chunks = mine.chunks; colliders = mine.colliders; want = mine.want; runMemo = mine.memo; if (!first) runN = mine.n;
              try { q = it.next(); } finally { mine.n = runN; chunks = was[0]; colliders = was[1]; want = was[2]; runMemo = was[3]; runN = was[4]; }
              if (q.done) break;
              yield;
            }
            if (!doneMemo) { mine.memo.done = true; doneMemo = mine.memo; }
            list = mine.chunks; cols = mine.colliders;
          }
          yield;
          const g = new THREE.Group();
          g.name = "highway"; g.userData.terrain = true;
          yield* emitSteps(list, cols, g);
          if (g.children.length || cols.length) parent.add(g);
        };
        CBZ.sliceAt(r, function () { const it = raise(); while (!it.next().done) {} }, { name: "highway " + (S.route || "") + " chunk " + k, pure: true, gen: paced(raise) });
      });
      chunks = colliders = null; want = null;
    }
    rec.stations = st;
    rec.at = at;
    rec.yAt = yAt;
    if (BR && BR.spans.length && CBZ.roadBridgeBuild) {
      try { CBZ.roadBridgeBuild(rec, BR, { at: at, half: half, spec: S, city: city, surfQuad: surfQuad }); } catch (e) { console.error("[highways] bridge build", e); }
    }
    rec.bridges = BR ? BR.spans : [];
    // open water on BOTH sides along a straight run: bridge-landmark candidates
    rec.waterRuns = [];
    const memo = runMemo; runMemo = null;
    if (!S.isDirt) for (const run of runs) {
      for (const r of runsWhere(function (sq) { const p = at(sq, _atS); return waterSide(p, -1) && waterSide(p, 1); }, st[run.i0].s, st[run.i1].s, 4)) {
        if (r[1] - r[0] >= 150) rec.waterRuns.push({ s0: st[run.i0].s, s1: st[run.i1].s, wet: r[1] - r[0] });
      }
    }
    runMemo = memo;
  }

  // ============================================================
  //  THE SUSPENSION-BRIDGE LANDMARK (owner's favourite: kept). Dressing over
  //  the causeway-on-fill: two towers standing BESIDE the deck (solid, full
  //  height colliders), catenary main cables (Newton-solved, below) and an
  //  instanced run of hangers. It is chosen by the world, not by a
  //  fingerprint: the late pass dresses the straight run with the longest
  //  open-water span (>= 150 m) nearest downtown.
  // ============================================================
  function solveCatenary(dx, dy, sag) {
    sag = Math.max(0.05, sag);
    if (dx <= 1e-4) return { a: 1e6, offsetX: dx / 2, offsetY: -1e6 };
    // vertex sag relative to the straight chord, for a trial `a` — the exact
    // (non-approximated) quantity Newton-Raphson drives to zero below.
    function vertexSag(a) {
      const half = dx / 2;
      const sh = Math.sinh(half / a) || 1e-12;
      const offX = half - a * Math.asinh(dy / (2 * a * sh));
      const offY = -a * Math.cosh(-offX / a);
      const chordY = dy * (offX / dx);           // straight chord's height at x=offX
      return chordY - (offY + a);                // chord height minus the curve's vertex height
    }
    // shallow-cable parabolic approximation (exact in the small-sag limit) —
    // a well-conditioned starting guess with no large-number cancellation.
    let a = (dx * dx) / (8 * sag);
    for (let i = 0; i < 40; i++) {
      const h = Math.max(a * 1e-4, 1e-6);
      const g = vertexSag(a) - sag;
      const gPrime = (vertexSag(a + h) - sag - g) / h;
      if (!isFinite(g) || Math.abs(gPrime) < 1e-9) break;
      let next = a - g / gPrime;
      if (!isFinite(next) || next <= 0) next = a / 2;    // keep it in-domain
      if (Math.abs(next - a) < 1e-4) { a = next; break; }
      a = next;
    }
    if (!isFinite(a) || a <= 0) a = (dx * dx) / (8 * sag);   // non-convergent — safe fallback
    const half = dx / 2;
    const sh = Math.sinh(half / a) || 1e-12;
    const offX = half - a * Math.asinh(dy / (2 * a * sh));
    const offY = -a * Math.cosh(-offX / a);
    return { a, offsetX: offX, offsetY: offY };
  }
  // sample nPts points along the solved catenary from anchor A to anchor B
  // (world-space, A/B are {x,y,z}); returns an array of THREE.Vector3 in the
  // curve's own local sag plane mapped back into world XYZ. `sag` is metres
  // of droop below the straight A→B chord at the curve's lowest point.
  function catenaryPoints(A, B, sag, nPts) {
    const dx = Math.hypot(B.x - A.x, B.z - A.z);   // horizontal span (XZ plane)
    const dy = B.y - A.y;
    const { a, offsetX, offsetY } = solveCatenary(dx, dy, sag);
    const ux = dx > 1e-6 ? (B.x - A.x) / dx : 0, uz = dx > 1e-6 ? (B.z - A.z) / dx : 0;
    const pts = [];
    for (let i = 0; i <= nPts; i++) {
      const t = i / nPts, x = t * dx;
      const y = a * Math.cosh((x - offsetX) / a) + offsetY;
      pts.push(new THREE.Vector3(A.x + ux * x, A.y + y, A.z + uz * x));
    }
    return pts;
  }
  function buildSuspensionDressing(group, path, width, deckY, gradeAt) {
    if (!THREE.TubeGeometry || !THREE.CatmullRomCurve3) return;   // headless/minimal THREE stub — skip gracefully
    // the span runs along path[0]->path[1] (the fingerprinted call is a
    // straight 2-point causeway); towers stand 1/5 of the way in from each
    // end so the cable's central sag reads clearly over the main gap, with a
    // shorter "back-stay" segment from each tower down to its own deck anchor.
    const a0 = path[0], a1 = path[path.length - 1];
    let dx = a1.x - a0.x, dz = a1.z - a0.z;
    const span = Math.hypot(dx, dz) || 1e-3;
    dx /= span; dz /= span;
    const px = -dz, pz = dx;                    // unit perpendicular (across the deck)
    const towerT = span * 0.18;                 // towers stand 18% of the way in from each end
    const towerY = deckY + 26;                   // tower deck-top height (tall enough to read over the gap)
    // A TOWER STANDS BESIDE THE CARRIAGEWAY, NEVER IN IT. This was
    // `width/2 - 1.2`, which put a 26 m concrete leg 1.2 m INBOARD of the deck
    // edge — on a 24 m deck the outer travel lane ends at 11.4 and the leg
    // occupied 10.02..11.58, i.e. squarely in traffic — and drew it with no
    // collider, so cars drove straight THROUGH a bridge tower. Two faults, one
    // number: pushing the offset out by exactly one leg half-width seats the
    // leg's INNER face on the deck edge, so the silhouette still straddles the
    // deck, the outer lane is clear, and the leg can be solid (below) without
    // turning that lane into a trap. Cables and hangers ride the SAME constant
    // — one object, one number (the lampMast/ATTACH law).
    const LEG_R = 0.55;                          // half-width of the 1.1 m square leg
    const railOff = width / 2 + LEG_R;           // cable line == tower line == deck edge + leg

    const towerMat = new THREE.MeshLambertMaterial({ color: 0x8b929c });
    const cableMat = new THREE.MeshLambertMaterial({ color: 0x2a2d33 });
    const hangerMat = new THREE.MeshLambertMaterial({ color: 0x3a3e46 });

    function towerAt(t) {
      const bx = a0.x + dx * t, bz = a0.z + dz * t;
      return { x: bx, z: bz, y: gradeAt(bx, bz) };
    }
    const towers = [towerAt(towerT), towerAt(span - towerT)];

    // ---- two tapered steel suspension towers straddling the deck (concrete
    //      pier footings, multi-tier portal struts, diagonal X-bracing, crown
    //      piers, and rounded cable saddles) ----
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x9fa3a8, roughness: 0.9, metalness: 0.05 });
    towers.forEach((tw) => {
      const tg = new THREE.Group();
      tg.position.set(tw.x, tw.y, tw.z);
      const yaw = Math.atan2(dx, dz);
      tg.rotation.y = yaw;
      const legH = towerY - tw.y;
      const legGeo = new THREE.CylinderGeometry(LEG_R * 0.78, LEG_R * 1.18, legH, 8);
      const footGeo = new THREE.BoxGeometry(LEG_R * 2.8, 3.6, LEG_R * 3.0);
      const saddleGeo = new THREE.CylinderGeometry(LEG_R * 0.95, LEG_R * 0.95, LEG_R * 2.2, 12);
      saddleGeo.rotateZ(Math.PI / 2);
      for (const s of [-1, 1]) {
        const foot = new THREE.Mesh(footGeo, pierMat);
        foot.position.set(s * railOff, 1.8, 0);
        foot.castShadow = true;
        tg.add(foot);
        const leg = new THREE.Mesh(legGeo, towerMat);
        leg.position.set(s * railOff, legH / 2, 0);
        leg.castShadow = true;
        tg.add(leg);
        // rounded cable saddle atop each leg
        const saddle = new THREE.Mesh(saddleGeo, towerMat);
        saddle.position.set(s * railOff, legH + 0.55, 0);
        tg.add(saddle);
        const lx = tw.x + s * railOff * dz, lz = tw.z - s * railOff * dx;
        const ext = LEG_R * (Math.abs(dz) + Math.abs(dx));
        if (CBZ.colliders) CBZ.colliders.push({
          minX: lx - ext, maxX: lx + ext, minZ: lz - ext, maxZ: lz + ext,
          ref: leg, noCam: true,
        });
      }
      // Portal crossbeams (above deck clearance + upper strut + crown tie)
      const spanW = railOff * 2;
      for (const fy of [0.46, 0.74, 0.95]) {
        const y = legH * fy;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(spanW + 0.8, fy > 0.9 ? 1.1 : 0.75, 0.9), towerMat);
        beam.position.set(0, y, 0);
        tg.add(beam);
      }
      // Diagonal X-bracing between portal tiers
      const bayH = legH * 0.28;
      const diagLen = Math.hypot(spanW * 0.92, bayH);
      const diagAng = Math.atan2(bayH, spanW * 0.92);
      const diagGeo = new THREE.BoxGeometry(diagLen, 0.36, 0.36);
      for (const baseF of [0.46, 0.74]) {
        const midY = legH * (baseF + 0.11);
        for (const sg of [-1, 1]) {
          const br = new THREE.Mesh(diagGeo, towerMat);
          br.position.set(0, midY, 0);
          br.rotation.z = sg * diagAng;
          tg.add(br);
        }
      }
      group.add(tg);
    });

    // ---- main cable per side: three catenary spans (back-stay/main/back-stay)
    //      strung tower-to-tower over deck anchors, sampled into one smooth
    //      CatmullRomCurve3 per side and extruded as a single TubeGeometry ----
    const hangerSpots = [];   // {x,y,z, hx,hy,hz (deck point)} accumulated across both sides
    [-1, 1].forEach((s) => {
      const offX = px * s * railOff, offZ = pz * s * railOff;
      const anchorA = { x: a0.x + offX, y: gradeAt(a0.x, a0.z) + 1.2, z: a0.z + offZ };
      const tA = { x: towers[0].x + offX, y: towerY, z: towers[0].z + offZ };
      const tB = { x: towers[1].x + offX, y: towerY, z: towers[1].z + offZ };
      const anchorB = { x: a1.x + offX, y: gradeAt(a1.x, a1.z) + 1.2, z: a1.z + offZ };

      // sample each of the 3 sub-spans with its own catenary SAG in metres
      // (Newton-solved `a` per span — a real hanging cable, not a hand-tuned
      // bezier), stitched into one point list for the smooth CatmullRomCurve3
      // below. A real suspension bridge's main cable sags gently (roughly
      // span/9..span/11 — the classic engineering ratio) while the back-stay
      // from tower down to the low deck anchor is short and much straighter.
      const mainSag = Math.hypot(tB.x - tA.x, tB.z - tA.z) / 10;
      const backSag = Math.max(0.3, Math.hypot(tA.x - anchorA.x, tA.z - anchorA.z) / 30);
      const segPts = [];
      [[anchorA, tA, backSag], [tA, tB, mainSag], [tB, anchorB, backSag]].forEach(([A, B, sag], si) => {
        const pts = catenaryPoints(A, B, sag, 14);
        for (let i = si === 0 ? 0 : 1; i < pts.length; i++) segPts.push(pts[i]);   // skip dup joint point
      });
      const curve = new THREE.CatmullRomCurve3(segPts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.22, 6, false), cableMat);
      tube.castShadow = false;
      group.add(tube);

      // ---- hangers: vertical drops from the MAIN span (tA..tB, the sagging
      //      part) down to the existing deck, every ~10m. Sampled straight off
      //      the same segPts (the main-span slice) rather than re-solving. ----
      const mainSpan = catenaryPoints(tA, tB, mainSag, 20);
      for (let i = 1; i < mainSpan.length - 1; i += 2) {   // every other sample ≈ 10 spots
        const p = mainSpan[i];
        const deckY2 = gradeAt(p.x, p.z);
        if (p.y - deckY2 < 1.0) continue;   // near the towers the cable is nearly AT deck height — skip degenerate hangers
        hangerSpots.push({ x: p.x, y: p.y, z: p.z, dy: deckY2 + 0.3 });
      }
    });

    // one InstancedMesh for every hanger cable (thin vertical tube, scaled per
    // instance to its own drop length) — a single draw call no matter how many
    // hangers the span has.
    if (hangerSpots.length) {
      const hangGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 5);
      const him = new THREE.InstancedMesh(hangGeo, hangerMat, hangerSpots.length);
      const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), q0 = new THREE.Quaternion(), scl = new THREE.Vector3();
      hangerSpots.forEach((hs, i) => {
        const drop = Math.max(0.1, hs.y - hs.dy);
        pos.set(hs.x, (hs.y + hs.dy) / 2, hs.z);
        scl.set(1, drop, 1);
        m4.compose(pos, q0, scl);
        him.setMatrixAt(i, m4);
      });
      him.instanceMatrix.needsUpdate = true; him.castShadow = false;
      group.add(him);
    }
  }

  // ============================================================
  //  GANTRIES + ONE SIGN ATLAS (shared with city/interchange.js)
  // ============================================================
  const ATLAS_W = 1024, ATLAS_H = 1024, SLOT_W = 512, SLOT_H = 204;
  let _slot = 0;
  /* THE ATLAS IS ITS PANEL LIST. Signs are added a slot at a time as highway
     jobs stream in; the atlas keeps each slot's spec and the canvas exists
     only while three uploads it (core/texfree.js lazyCanvasTexture: painted
     from the whole list at the upload, given back after). A new sign
     re-uploads the list. It used to be a 1024x1024 canvas held for the
     session (4 MB at the phone boot) and kept out of the sweep, because the
     sweep shrinking it lost every sign painted before. */
  function atlas() {
    if (_atlas) return _atlas;
    let cv = null;
    try { cv = document.createElement("canvas"); } catch (e) { cv = null; }
    if (!cv || !cv.getContext || !cv.getContext("2d")) return null;   // (only the capability probe)
    cv.width = 1; cv.height = 1;
    const specs = [];
    const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
    const dw = phone ? 512 : ATLAS_W, dh = phone ? 512 : ATLAS_H;
    const paintAll = function (g) {
      g.save();
      if (phone) g.scale(dw / ATLAS_W, dh / ATLAS_H);
      g.fillStyle = "#1f6b3a"; g.fillRect(0, 0, ATLAS_W, ATLAS_H);
      for (let i = 0; i < specs.length; i++) if (specs[i]) paintPanel(g, i, specs[i]);
      g.restore();
    };
    let tex;
    if (CBZ.lazyCanvasTexture) tex = CBZ.lazyCanvasTexture(dw, dh, paintAll, { name: "hwy-signs" });
    else {
      cv.width = dw; cv.height = dh;
      tex = new THREE.CanvasTexture(cv);
      if (CBZ.texKeep) CBZ.texKeep(tex);
    }
    tex.colorSpace = THREE.SRGBColorSpace;           // sRGB-authored colours (the pale-sign bug class)
    tex.anisotropy = 4;
    const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0x111111, emissiveMap: tex });
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(mat, 0.10);
    _atlas = { tex: tex, mat: mat, specs: specs, eager: !CBZ.lazyCanvasTexture,
      // the eager fallback paints into its own canvas at once
      paint: function () { if (_atlas.eager) paintAll(tex.image.getContext("2d")); tex.needsUpdate = true; } };
    return _atlas;
  }
  function shield(g, x, y, s, num) {
    // plain white route shield, black numerals
    g.save(); g.translate(x, y);
    g.fillStyle = "#ffffff"; g.strokeStyle = "#111"; g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-s * 0.5, -s * 0.5); g.lineTo(s * 0.5, -s * 0.5); g.lineTo(s * 0.5, s * 0.05);
    g.quadraticCurveTo(s * 0.5, s * 0.45, 0, s * 0.6); g.quadraticCurveTo(-s * 0.5, s * 0.45, -s * 0.5, s * 0.05);
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = "#111"; g.font = "bold " + Math.round(s * 0.62) + "px Arial, Helvetica, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(num), 0, s * 0.02);
    g.restore();
  }
  function arrow(g, x, y, s, ang) {
    g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(0, -s * 0.5); g.lineTo(s * 0.32, -s * 0.12); g.lineTo(s * 0.1, -s * 0.12); g.lineTo(s * 0.1, s * 0.5);
    g.lineTo(-s * 0.1, s * 0.5); g.lineTo(-s * 0.1, -s * 0.12); g.lineTo(-s * 0.32, -s * 0.12); g.closePath(); g.fill();
    g.restore();
  }
  // panel content: { routes:[n...], dir:"NORTH", arrow: radians (0 = up), exit: "5" }
  function drawPanel(spec) {
    const A = atlas();
    if (!A) return null;
    const key = JSON.stringify(spec || {});
    A.byKey = A.byKey || {};
    if (A.byKey[key]) return A.byKey[key];
    const maxSlots = Math.floor(ATLAS_W / SLOT_W) * Math.floor(ATLAS_H / SLOT_H);
    if (_slot >= maxSlots) return null;
    const cols = Math.max(1, Math.floor(ATLAS_W / SLOT_W));
    const i = _slot++, sx = (i % cols) * SLOT_W, sy = Math.floor(i / cols) * SLOT_H;
    A.specs[i] = spec;
    A.paint();
    const uv = { u0: sx / ATLAS_W, u1: (sx + SLOT_W) / ATLAS_W, v0: 1 - (sy + SLOT_H) / ATLAS_H, v1: 1 - sy / ATLAS_H };
    A.byKey[key] = uv;
    return uv;
  }
  /* LIMITS: a row of R2-1 plates in one slot, 4:5 each, black on white. */
  const LIMITS = [35, 45, 55, 60, 65];
  function paintLimits(g, sx, sy) {
    const w = SLOT_W / LIMITS.length;
    LIMITS.forEach(function (n, k) {
      const x = sx + k * w, c = x + w / 2;
      g.fillStyle = "#f4f4ef"; g.fillRect(x, sy, w, 128);
      g.strokeStyle = "#17191c"; g.lineWidth = 3; g.strokeRect(x + 5, sy + 5, w - 10, 118);
      g.fillStyle = "#17191c"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "bold 20px Arial, Helvetica, sans-serif"; g.fillText("SPEED", c, sy + 24, w - 22); g.fillText("LIMIT", c, sy + 46, w - 22);
      g.font = "bold 60px Arial, Helvetica, sans-serif"; g.fillText(String(CBZ.speedLimitRead ? CBZ.speedLimitRead(n) : n), c, sy + 89, w - 20);
    });
  }
  function paintPanel(g, i, spec) {
    if (spec.limits) { const c = Math.max(1, Math.floor(ATLAS_W / SLOT_W)); paintLimits(g, (i % c) * SLOT_W, Math.floor(i / c) * SLOT_H); return; }
    const cols = Math.max(1, Math.floor(ATLAS_W / SLOT_W));
    const sx = (i % cols) * SLOT_W, sy = Math.floor(i / cols) * SLOT_H;
    if (spec.chevron) {
      g.fillStyle = "#e8b81a"; g.fillRect(sx, sy, SLOT_W, SLOT_H);
      g.fillStyle = "#111";
      // `left`: the chevrons point to the reader's left (a bend to the left)
      g.save();
      if (spec.left) { g.translate(sx * 2 + SLOT_W, 0); g.scale(-1, 1); }
      for (let k = 0; k < 3; k++) {
        const cx = sx + 110 + k * 150;
        g.beginPath(); g.moveTo(cx - 40, sy + 20); g.lineTo(cx + 30, sy + SLOT_H / 2); g.lineTo(cx - 40, sy + SLOT_H - 20);
        g.lineTo(cx - 5, sy + SLOT_H - 20); g.lineTo(cx + 65, sy + SLOT_H / 2); g.lineTo(cx - 5, sy + 20); g.closePath(); g.fill();
      }
      g.restore();
    } else {
      g.fillStyle = "#1f6b3a"; g.fillRect(sx, sy, SLOT_W, SLOT_H);
      g.strokeStyle = "#ffffff"; g.lineWidth = 6; g.strokeRect(sx + 8, sy + 8, SLOT_W - 16, SLOT_H - 16);
      let x = sx + 64;
      const routes = spec.routes || [];
      const shieldSize = routes.length > 1 ? 82 : 92;
      const shieldStep = routes.length > 1 ? 92 : 104;
      for (const r of routes) { shield(g, x, sy + 88, shieldSize, r); x += shieldStep; }
      g.fillStyle = "#ffffff"; g.textAlign = "left"; g.textBaseline = "middle";
      if (spec.dir) {
        const textX = x - 12;
        const maxDirW = (sx + SLOT_W - (spec.arrow != null ? 124 : 24)) - textX;
        let fs = 50;
        do { g.font = "bold " + fs + "px Arial, Helvetica, sans-serif"; fs -= 3; } while (g.measureText(spec.dir).width > maxDirW && fs > 24);
        g.fillText(spec.dir, textX, sy + 84);
      }
      if (spec.arrow != null) arrow(g, sx + SLOT_W - 64, sy + 110, 102, spec.arrow);
      if (spec.exit) {
        g.fillStyle = "#ffffff"; g.font = "bold 34px Arial, Helvetica, sans-serif"; g.textAlign = "left";
        g.fillText("EXIT " + spec.exit, sx + 30, sy + 170);
      }
    }
  }
  function signQuad(uv, cx, cy, cz, fx, fz, w, h) {
    // face normal (fx,fz) toward the approaching driver; right vector r
    if (!uv) return;
    if (!_signAcc) _signAcc = { p: [], n: [], uv: [] };
    // the reader's RIGHT, looking at the face (whose normal is (fx,fz))
    const rx = fz, rz = -fx;
    const P = [
      [cx - rx * w / 2, cy - h / 2, cz - rz * w / 2], [cx + rx * w / 2, cy - h / 2, cz + rz * w / 2],
      [cx + rx * w / 2, cy + h / 2, cz + rz * w / 2], [cx - rx * w / 2, cy + h / 2, cz - rz * w / 2],
    ];
    const U = [[uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1]];
    for (const t of [[0, 1, 2], [0, 2, 3]]) {
      for (const k of t) { _signAcc.p.push(P[k][0], P[k][1], P[k][2]); _signAcc.n.push(fx, 0, fz); _signAcc.uv.push(U[k][0], U[k][1]); }
    }
  }
  function gantryAcc() { if (!_gantryAcc) _gantryAcc = new Acc(false); return _gantryAcc; }
  /* A truss gantry across ONE carriageway: posts outside both edges (on the
     median side it stands in the barrier line), a two-chord box truss, and
     the panels hung from it facing the driver. (x,z) = carriageway centre,
     (tx,tz) = direction of travel, span = post-to-post, y0 = road top. */
  CBZ.highwayGantry = function (o) {
    const A = gantryAcc(), fx = -o.tx, fz = -o.tz, rx = -o.tz, rz = o.tx;
    const H = 6.6, half = o.span / 2;
    const pcx = o.px != null ? o.px : o.x, pcz = o.pz != null ? o.pz : o.z;   // where the panels hang
    const STEELG = col(0x8d949b), DARK = col(0x5d636a);
    const legs = [];
    for (const s of [-1, 1]) {
      const px = o.x + rx * s * half, pz = o.z + rz * s * half;
      A.box(px, o.y0 + H / 2, pz, o.tx, o.tz, 0.22, H / 2 + 0.3, 0.22, STEELG);
      A.box(px, o.y0 + 0.25, pz, o.tx, o.tz, 0.5, 0.35, 0.5, col(0x9a9890));                 // footing, a hand into the road
      if (CBZ.colliders) { const c = CBZ.orientedCollider ? CBZ.orientedCollider(px, pz, 0.35, 0.35, 0, o.y0 - 1, o.y0 + H + 1)
        : { minX: px - 0.35, maxX: px + 0.35, minZ: pz - 0.35, maxZ: pz + 0.35 }; legs.push(c); CBZ.colliders.push(c); }
    }
    // (one leg gone and all of it comes down, across the road or along it as it was hit)
    if (CBZ.standing) for (const c of legs) CBZ.standing.mark(c, "gantry", { mates: legs, flat: [o.tx, o.tz], tall: H + 2.5, arm: 2.5, y: o.y0 });
    // truss chords (4) + verticals/diagonals
    const L = half + 0.3;
    for (const c of [[H + 0.9, 0.45], [H + 0.9, -0.45], [H - 0.1, 0.45], [H - 0.1, -0.45]]) {
      A.box(o.x + o.tx * c[1], o.y0 + c[0], o.z + o.tz * c[1], rx, rz, L, 0.07, 0.07, STEELG);
    }
    for (let d = -half; d <= half; d += 1.5) {
      for (const k of [0.45, -0.45]) A.box(o.x + rx * d + o.tx * k, o.y0 + H + 0.4, o.z + rz * d + o.tz * k, rx, rz, 0.04, 0.5, 0.04, DARK);
    }
    // panels (and their catwalk) on the upstream face
    const n = o.panels.length;
    const pw = Math.min(7.5, (o.panelSpan || o.span - 1.5) / Math.max(1, n) - 0.4), ph = pw * (SLOT_H / SLOT_W);
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * (pw + 0.4);
      const cx = pcx + rx * off + fx * 0.62, cz = pcz + rz * off + fz * 0.62;
      signQuad(drawPanel(o.panels[i]), cx, o.y0 + H + 0.4, cz, fx, fz, pw, Math.max(2.4, ph));
      A.box(cx - fx * 0.05, o.y0 + H + 0.4, cz - fz * 0.05, rx, rz, pw / 2, Math.max(2.4, ph) / 2, 0.03, DARK);   // panel back
    }
  };
  // a chevron/object marker on a post, facing (fx,fz), with solid backing board
  CBZ.highwayChevronSign = function (x, y0, z, fx, fz) {
    const A = gantryAcc(), rx = fz, rz = -fx;
    A.box(x, y0 + 1.05, z, fx, fz, 0.05, 1.05, 0.05, col(0x8d949b));
    A.box(x + fx * 0.03, y0 + 2.1, z + fz * 0.03, rx, rz, 0.96, 0.39, 0.025, col(0x4c5258));
    signQuad(drawPanel({ chevron: true }), x + fx * 0.08, y0 + 2.1, z + fz * 0.08, fx, fz, 1.9, 0.76);
  };

  /* BENDS ARE SIGNED. A two-lane country road that bends at less than 700 m
     radius through 14 degrees or more gets curve chevrons on the OUTSIDE of
     the bend, the way a highway authority marks one: a board every 35-45 m
     from just before the curve to just past it, back to back on one post,
     each face turned to the traffic that meets the bend from its side, the
     chevrons pointing the way the road turns for that driver. (A bend on
     these roads read from the driver's seat only by its marker posts.)
     Built in the late pass into the world's one gantry mesh and its one
     sign mesh: no draw call of its own. */
  const BEND_MAX_R = 700, BEND_MIN_TURN = 14 * Math.PI / 180;
  function bendChevrons() {
    const up = [];      // (two curves meet: one board there, not two a car's length apart, each before the other)
    const POST = col(0x8d949b), BACK = col(0x4c5258);
    const uvL = drawPanel({ chevron: true, left: true }), uvR = drawPanel({ chevron: true });
    if (!uvL || !uvR) return 0;
    let n = 0;
    for (const rec of _highways) {
      const S = rec.spec, st = rec.stations;
      if (!S || !S.route || S.isDirt || S.lanesPerDir !== 1 || !st || st.length < 3 || !rec.at) continue;
      // runs of stations on one arc (same sense of turn). The arc's own
      // vertices carry the turn; the midpoints stationize adds between them
      // are straight, so a run reaches across gaps of up to 12 m.
      const arcs = [];
      let cur = null;
      for (let q = 0; q < st.length; q++) {
        const p = st[q];
        if (Math.abs(p.dn) < 1e-4) continue;
        const sg = Math.sign(p.dn);
        if (cur && cur.sg === sg && p.s - st[cur.j].s <= 12) cur.j = q;
        else { if (cur) arcs.push(cur); cur = { sg: sg, i: q, j: q }; }
      }
      if (cur) arcs.push(cur);
      for (const arc of arcs) {
        const sg = arc.sg;
        const a = st[Math.max(0, arc.i - 1)], b = st[Math.min(st.length - 1, arc.j + 1)];
        const turn = Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz))), len = b.s - a.s;
        if (turn < BEND_MIN_TURN || len < 8 || len / turn > BEND_MAX_R) continue;
        // the outside: away from the curve's centre (dn > 0: centre on +n)
        const out = -sg, lat = out * (S.half + 2.2);
        const s0 = a.s - 12, s1 = b.s + 12, k = Math.max(2, Math.round((s1 - s0) / 40) + 1);
        for (let q = 0; q < k; q++) {
          const s = s0 + (s1 - s0) * q / (k - 1);
          if (s < 4 || s > st[st.length - 1].s - 4) continue;
          const p = rec.at(s), x = p.x + p.nx * lat, z = p.z + p.nz * lat;
          if (up.some(function (q) { return Math.hypot(q[0] - x, q[1] - z) < 12; })) continue;
          up.push([x, z]);
          const y0 = S.heightAt ? S.heightAt(x, z) : 0;
          const A = gantryAcc();
          A.box(x, y0 + 1.05, z, p.tx, p.tz, 0.03, 1.05, 0.05, POST);      // (as deep as the board, not as its faces: it stood in their plane)
          A.box(x, y0 + 2.1, z, -p.tz, p.tx, 0.62, 0.3, 0.035, BACK);
          // +s traffic: the board faces back along the road; the road turns
          // toward the centre, on +n (its left) when sg > 0
          signQuad(sg > 0 ? uvL : uvR, x - p.tx * 0.05, y0 + 2.1, z - p.tz * 0.05, -p.tx, -p.tz, 1.2, 0.5);
          signQuad(sg > 0 ? uvR : uvL, x + p.tx * 0.05, y0 + 2.1, z + p.tz * 0.05, p.tx, p.tz, 1.2, 0.5);
          if (CBZ.colliders) { const c = CBZ.orientedCollider ? CBZ.orientedCollider(x, z, 0.08, 0.08, 0, y0 - 0.5, y0 + 2.4)
            : { minX: x - 0.08, maxX: x + 0.08, minZ: z - 0.08, maxZ: z + 0.08, y0: y0 - 0.5, y1: y0 + 2.4 }; if (CBZ.standing) CBZ.standing.mark(c, "chevron", { arm: 0.8, tall: 2.5, y: y0 }); CBZ.colliders.push(c); }
          n++;
        }
      }
    }
    return n;
  }

  /* THE LIMIT STANDS BESIDE THE ROAD. No highway had a single limit sign: the number was a badge on the
     screen. A plate on two posts on the driver's right, each way: just after a highway begins and every
     1.3 km from there, never in the mouth of a road that joins, nor behind a direction board or in front of
     one (frontier/places.js F.roadSigns). (roadrules.js posts the number.) */
  function limitSigns(city) {
    if (!CBZ.roadLimitOf) return 0;
    const uv = drawPanel({ limits: 1 }); if (!uv) return 0;
    const POST = col(0x8d949b), BACK = col(0x9aa0a2), roads = (city && city.roads) || [], boards = CBZ.frontier && CBZ.frontier.roadSigns ? CBZ.frontier.roadSigns() : [], du = (uv.u1 - uv.u0) / LIMITS.length;
    const mouth = function (x, z, v) {
      for (const r of roads) { if (!r || r.bendLink || !!r.vertical === v) continue; const a = r.vertical ? z - r.z : x - r.x, b = r.vertical ? x - r.x : z - r.z; if (Math.abs(a) < r.len / 2 + 25 && Math.abs(b) < (r.w || 12) / 2 + 16) return true; }
      return false;
    };
    let n = 0;
    for (const rec of _highways) {
      const S = rec.spec, st = rec.stations;
      if (!S || S.isDirt || !st || st.length < 2 || !rec.at) continue;
      const L = st[st.length - 1].s;
      if (L < 240) continue;
      for (const way of [1, -1]) for (let t = 90; t < L - 120; t += 1300) {
        let p = null;
        for (let k = 0; k < 8 && !p; k++) { const s = way > 0 ? t + k * 22 : L - t - k * 22; if (s < 20 || s > L - 20) break; const q = rec.at(s); if (!mouth(q.x, q.z, Math.abs(q.tz) > Math.abs(q.tx)) && !boards.some(function (b) { return Math.hypot(b.x - q.x, b.z - q.z) < 55; })) p = q; }
        if (!p) continue;
        let on = null;
        for (const r of roads) if (r && !r.bendLink && Math.abs(p.x - r.x) <= (r.vertical ? (r.w || 12) / 2 + 3 : r.len / 2) && Math.abs(p.z - r.z) <= (r.vertical ? r.len / 2 : (r.w || 12) / 2 + 3)) { on = r; break; }
        const at = on ? LIMITS.indexOf(CBZ.roadLimitOf(on)) : -1;
        if (at < 0) continue;
        const tx = p.tx * way, tz = p.tz * way, rx = -tz, rz = tx, lat = S.half + 1.9, x = p.x + rx * lat, z = p.z + rz * lat, y0 = S.heightAt ? S.heightAt(x, z) : 0;
        if (!isFinite(y0)) continue;
        const A = gantryAcc(), W2 = 0.6, H2 = 0.75, cy = y0 + 2.1 + H2;
        for (const s of [-1, 1]) A.box(x + rx * s * 0.36, y0 + 1.7, z + rz * s * 0.36, tx, tz, 0.035, 1.7, 0.035, POST);
        A.box(x - tx * 0.055, cy, z - tz * 0.055, rx, rz, W2, H2, 0.012, BACK);
        signQuad({ u0: uv.u0 + du * at, u1: uv.u0 + du * (at + 1), v0: uv.v1 - 128 / ATLAS_H, v1: uv.v1 }, x - tx * 0.075, cy, z - tz * 0.075, -tx, -tz, W2 * 2, H2 * 2);
        if (CBZ.colliders) {
          const c = CBZ.orientedCollider ? CBZ.orientedCollider(x, z, 0.4, 0.06, Math.atan2(rx, rz) - Math.PI / 2, y0 - 0.5, y0 + 3.6) : { minX: x - 0.4, maxX: x + 0.4, minZ: z - 0.4, maxZ: z + 0.4, y0: y0 - 0.5, y1: y0 + 3.6 };
          if (CBZ.standing) CBZ.standing.mark(c, "sign", { arm: 0.7, tall: 3.8, y: y0 }); CBZ.colliders.push(c);
        }
        n++;
      }
    }
    return n;
  }

  // ============================================================
  //  GROUND PROVIDER: the drawn decks (see surfTri above)
  // ============================================================
  if (CBZ.registerCityGroundHeight) CBZ.registerCityGroundHeight(surfHeight, { name: "Highway decks", biome: "road" });

  // ---- distance pass: hide far paint/furniture chunks -----------------------
  // Driven at 4 Hz from CBZ.onAlways(7.6) using true 3D distance from the live
  // camera, capped at 1,150 m (750 m mobile) for sub-pixel 12 cm lane dashes
  // and 0.8 m guardrails while keeping asphalt decks visible to the full 11 km
  // horizon. Moving detailCull out of per-chunk onBeforeRender also allows
  // merging highway-network deck chunks into 2 km spatial cells (-400 calls).
  const _hwyDetailChunks = [];
  function registerChunk(deckMesh, detail) {
    if (!deckMesh || !deckMesh.geometry || !deckMesh.geometry.boundingSphere || !detail || !detail.length) return;
    _hwyDetailChunks.push({
      c: deckMesh.geometry.boundingSphere.center.clone(),
      r: deckMesh.geometry.boundingSphere.radius,
      detail: detail,
      on: true,
    });
  }
  let _hwyCullAcc = 0;
  if (CBZ.onAlways) CBZ.onAlways(7.6, function (dt) {
    if (!_hwyDetailChunks.length || !CBZ.camera) return;
    _hwyCullAcc += (dt || 0.016);
    if (_hwyCullAcc < 0.25) return;
    _hwyCullAcc = 0;
    const reach = CBZ.sight ? CBZ.sight().reach : 910;
    const far = Math.min(reach, CBZ.isMobileDevice ? 750 : 1150);
    const p = CBZ.camera.position;
    for (let i = 0; i < _hwyDetailChunks.length; i++) {
      const k = _hwyDetailChunks[i];
      const d = Math.hypot(k.c.x - p.x, k.c.y - p.y, k.c.z - p.z) - k.r;
      const on = d < far;
      if (on !== k.on) {
        k.on = on;
        for (let j = 0; j < k.detail.length; j++) k.detail[j].visible = on;
      }
    }
  });

  // Merge static highway-network deck chunks sharing the exact same material
  // inside 2,400 m spatial tiles. Preserves all custom shader attributes
  // (aSec, asphaltLane), Int8 normals, Uint8 colors, and 11 km horizon
  // while cutting ~380 separate highway deck draw calls down to ~25-35.
  function mergeHighwayDecks(city) {
    const root = city && city.root;
    const netGrp = root && root.getObjectByName ? root.getObjectByName("highway-network") : null;
    if (!netGrp) return;
    const CELL = 2400;
    const buckets = new Map();
    const collect = (parent) => {
      for (let i = 0; i < parent.children.length; i++) {
        const o = parent.children[i];
        if (o.isGroup) { collect(o); continue; }
        if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.material) continue;
        if (!o.userData || !o.userData.hwy || o.userData.roadPaint) continue;
        const g = o.geometry;
        const pos = g.attributes && g.attributes.position;
        const nrm = g.attributes && g.attributes.normal;
        const colA = g.attributes && g.attributes.color;
        const sec = g.attributes && g.attributes.aSec;
        const lane = g.attributes && g.attributes.asphaltLane;
        const idx = g.index;
        if (!pos || !nrm || !colA || !sec || !lane || !idx) continue;
        if (!pos.array || !nrm.array || !colA.array || !sec.array || !lane.array || !idx.array) continue;
        if (!g.boundingSphere) g.computeBoundingSphere();
        const c = g.boundingSphere.center;
        const key = o.material.id + "|" + (o.renderOrder | 0) + "|" + (o.receiveShadow ? 1 : 0) + "|" +
          Math.floor(c.x / CELL) + "," + Math.floor(c.z / CELL);
        let b = buckets.get(key);
        if (!b) { b = { mat: o.material, ro: o.renderOrder | 0, recv: !!o.receiveShadow, meshes: [] }; buckets.set(key, b); }
        b.meshes.push(o);
      }
    };
    collect(netGrp);
    buckets.forEach(function (b) {
      if (b.meshes.length < 2) return;
      let totalV = 0, totalI = 0;
      for (let i = 0; i < b.meshes.length; i++) {
        const g = b.meshes[i].geometry;
        totalV += g.attributes.position.count;
        totalI += g.index.count;
      }
      const P = new Float32Array(totalV * 3);
      const N = new Int8Array(totalV * 3);
      const C = new Uint8Array(totalV * 3);
      const S = new Float32Array(totalV * 4);
      const L = new Float32Array(totalV * 4);
      const IX = totalV <= 65535 ? new Uint16Array(totalI) : new Uint32Array(totalI);
      let vOff = 0, iOff = 0;
      for (let i = 0; i < b.meshes.length; i++) {
        const m = b.meshes[i], g = m.geometry;
        const nv = g.attributes.position.count, ni = g.index.count;
        P.set(g.attributes.position.array, vOff * 3);
        N.set(g.attributes.normal.array, vOff * 3);
        C.set(g.attributes.color.array, vOff * 3);
        S.set(g.attributes.aSec.array, vOff * 4);
        L.set(g.attributes.asphaltLane.array, vOff * 4);
        const srcI = g.index.array;
        for (let k = 0; k < ni; k++) IX[iOff + k] = srcI[k] + vOff;
        vOff += nv; iOff += ni;
        if (m.parent) m.parent.remove(m);
        g.dispose();
      }
      const mg = new THREE.BufferGeometry();
      mg.setAttribute("position", new THREE.BufferAttribute(P, 3));
      mg.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
      mg.setAttribute("color", new THREE.BufferAttribute(C, 3, true));
      mg.setAttribute("aSec", new THREE.BufferAttribute(S, 4));
      mg.setAttribute("asphaltLane", new THREE.BufferAttribute(L, 4));
      mg.setIndex(new THREE.BufferAttribute(IX, 1));
      mg.computeBoundingSphere();
      if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(mg, ["normal", "color", "aSec", "asphaltLane"]);
      const mm = new THREE.Mesh(mg, b.mat);
      mm.name = "highway";
      mm.receiveShadow = b.recv;
      mm.castShadow = false;
      mm.renderOrder = b.ro;
      mm.matrixAutoUpdate = false;
      mm.updateMatrix();
      mm.userData.hwy = true;
      netGrp.add(mm);
    });
  }

  // ---- the kit city/interchange.js builds with --------------------------------
  CBZ._hwyKit = { Acc: Acc, col: col, raw: raw, paintCol: paintCol, surfQuad: surfQuad, mats: mats, deckLayer: deckLayer, registerChunk: registerChunk, stationize: stationize };

  // ---- pipeline hooks -----------------------------------------------------------
  if (CBZ.addLandmass) {
    // a fresh world: forget the previous build's highways, bends, chunks, signs
    CBZ.addLandmass(function () {
      // records already built belong to the previous world; anything still
      // pending was registered for THIS one (a caller outside the pipeline)
      _highways = _highways.filter(function (r) { return !r.built; });
      _lateDone = false;
      surfReset();
      _hwyDetailChunks.length = 0;
      _signAcc = null; _gantryAcc = null; _slot = 0;
      if (_atlas) { _atlas.specs.length = 0; _atlas.paint(); }
    }, -1000);
    // the late build: after the continent (97) has published the coast
    CBZ.addLandmass(CBZ.steps(function* (city) {            // (a road at a time: config.js)
      const list = _pending.slice(); _pending = []; _lateDone = true;
      for (const rec of list) { try { buildNow(rec, city); } catch (e) { console.error("[highways]", e); } yield; }
      try { mergeHighwayDecks(city); } catch (e) { console.error("[highways] merge", e); }
      yield;
      if (CBZ.buildInterchanges) { try { yield* CBZ.stepped(CBZ.buildInterchanges, CBZ, [city]); } catch (e) { console.error("[interchange]", e); } }
      _sf = _sf.slice(0, _sfN * SF);                          // (every deck is laid: no room kept for more, surfTri makes its own)
      _sfGrid.forEach(function (v, k) { _sfGrid.set(k, v.slice()); });
      yield;
      try { causewayMouthGantries(city); } catch (e) { console.error("[highways] gantries", e); }
      try { CBZ.highwayBendSigns = bendChevrons(); } catch (e) { console.error("[highways] bend signs", e); }
      try { CBZ.highwayLimitSigns = limitSigns(city); } catch (e) { console.error("[highways] limit signs", e); }
      try { dressLandmarkBridge(city); } catch (e) { console.error("[highways] bridge", e); }
      // the world's gantry steel + sign faces: two draws
      const root = city && city.root;
      if (root && _gantryAcc && !_gantryAcc.empty()) {
        const gm = _gantryAcc.mesh(mats().furn); root.add(gm);
      }
      if (root && _signAcc && _signAcc.p.length && _atlas) {
        const g = new THREE.BufferGeometry();
        const nv = (_signAcc.p.length / 3) | 0;
        const qn = new Int8Array(_signAcc.n.length);
        for (let i = 0; i < qn.length; i++) { const q = Math.round(_signAcc.n[i] * 127); qn[i] = q < -127 ? -127 : q > 127 ? 127 : q; }
        g.setAttribute("position", new THREE.Float32BufferAttribute(_signAcc.p, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(qn, 3, true));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(_signAcc.uv, 2));
        g.computeBoundingSphere();
        if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal"]);
        _signAcc = null;
        const m = new THREE.Mesh(g, _atlas.mat);
        m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.hwy = true;
        root.add(m);
      }
    }), 97.5);
  }

  function dressLandmarkBridge(city) {
    const cx = city && city.center ? city.center.x : 0, cz = city && city.center ? city.center.z : -700;
    let best = null, bd = 1e18;
    for (const rec of _highways) {
      if (!rec.waterRuns || !rec.waterRuns.length || rec.spec.route) continue;   // causeways, not the network
      for (const w of rec.waterRuns) {
        const m = rec.at((w.s0 + w.s1) / 2), d = Math.hypot(m.x - cx, m.z - cz);
        if (d < bd) { bd = d; best = { rec: rec, w: w }; }
      }
    }
    if (!best) return;
    const R = best.rec, a = R.at(best.w.s0 + 1), b = R.at(best.w.s1 - 1);
    const buildBridge = function () {
      buildSuspensionDressing(R.group, [{ x: a.x, z: a.z }, { x: b.x, z: b.z }], R.half * 2, R.deckY,
        function (x, z) { return R.spec.heightAt ? R.spec.heightAt(x, z) + R.deckY : R.deckY; });
    };
    if (CBZ.isMobileDevice && CBZ.slice && CBZ.sliceAt) {
      const pad = 40;
      CBZ.sliceAt({
        minX: Math.min(a.x, b.x) - pad, maxX: Math.max(a.x, b.x) + pad,
        minZ: Math.min(a.z, b.z) - pad, maxZ: Math.max(a.z, b.z) + pad,
      }, buildBridge, { name: "highway landmark-bridge" });
      return;
    }
    buildBridge();
  }

  /* Gantries at the causeway mouths that leave the downtown grid: over the
     OUTBOUND carriageway, 70 m out, showing the route numbers that dock onto
     that causeway (highwaynet docks), the heading as a cardinal, an arrow. */
  function causewayMouthGantries(city) {
    if (!city || !isFinite(city.minX)) return;
    const net = CBZ.cityHighwayNet ? CBZ.cityHighwayNet() : null;
    const card = function (tx, tz) {
      if (Math.abs(tx) > Math.abs(tz)) return tx > 0 ? "EAST" : "WEST";
      return tz > 0 ? "SOUTH" : "NORTH";                        // -Z is north
    };
    let n = 0;
    for (const rec of _highways) {
      if (n >= 3 || !rec.stations || rec.spec.isDirt || rec.spec.lanesPerDir < 3) continue;
      const st = rec.stations, a = st[0], b = st[st.length - 1];
      const dA = Math.max(city.minX - a.x, 0, a.x - city.maxX, city.minZ - a.z, 0, a.z - city.maxZ);
      const dB = Math.max(city.minX - b.x, 0, b.x - city.maxX, city.minZ - b.z, 0, b.z - city.maxZ);
      if (Math.min(dA, dB) > 45) continue;
      const fromA = dA <= dB;
      const s = fromA ? 70 : rec.length - 70;
      if (s < 10 || s > rec.length - 10) continue;
      const p = rec.at(s);
      const tx = fromA ? p.tx : -p.tx, tz = fromA ? p.tz : -p.tz;
      // outbound carriageway = the side traffic moving (tx,tz) uses (CBZ.roadLaneCenter)
      const r0 = rec.roads[0] || { vertical: Math.abs(tz) > Math.abs(tx), w: rec.width, lanesPerDir: 3, laneW: 3.6, median: true, medianW: rec.spec.medianW };
      const dir = r0.vertical ? (tz > 0 ? 1 : -1) : (tx > 0 ? 1 : -1);
      const off = CBZ.roadLaneCenter(r0, dir, 0);
      const sideSign = Math.sign(off) || 1;                     // world axis sign of the carriageway
      // posts: one in the median barrier line, one beyond the outer shoulder
      const S = rec.spec, mid = S.medHalf + (S.trav - S.medHalf) / 2, outer = S.half + 1.2;
      const gx = r0.vertical ? p.x + sideSign * outer / 2 : p.x, gz = r0.vertical ? p.z : p.z + sideSign * outer / 2;
      const cx = r0.vertical ? p.x + sideSign * mid : p.x, cz = r0.vertical ? p.z : p.z + sideSign * mid;
      const routes = [];
      if (net) for (const R of net) for (const d of (R.docks || [])) {
        if (d.x >= rec.footprint.minX - 2 && d.x <= rec.footprint.maxX + 2 && d.z >= rec.footprint.minZ - 2 && d.z <= rec.footprint.maxZ + 2) {
          const num = parseInt(String(R.id).replace(/\D/g, ""), 10);
          if (num && routes.indexOf(num) < 0) routes.push(num);
        }
      }
      if (!routes.length) continue;
      CBZ.highwayGantry({ x: gx, z: gz, px: cx, pz: cz, tx: tx, tz: tz, y0: rec.yAt(p, 0), span: outer, panelSpan: S.trav - S.medHalf,
        panels: [{ routes: routes.slice(0, 2), dir: card(tx, tz), arrow: 0 }] });
      n++;
    }
  }
})();
