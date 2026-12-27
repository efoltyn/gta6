/* ============================================================
   city/turftags.js — WHO HOLDS THIS BLOCK, SPRAYED ON ITS WALL.

   Turf was a field on a lot record (building.gang / gangColor) that only the
   radar, the map and a strip of HUD chips ever read; standing on a block
   there was nothing to see but the people. A set marks what it holds: its
   letters, in its colour, on the front wall of every building it claims.
   When a block changes hands the tag changes with it, and that is the whole
   announcement on the street.

   One small pool of quads (the lots nearest you), one cached canvas per set.
   The wall and the spot on it come off the lot's own record through
   CBZ.cityLotFront (city/playergang.js): the door's side of the building's
   rect, near the corner of that wall, at chest height. No coordinates.

   Exposes: CBZ.cityTurfTagsDirty() (a block changed hands: re-read now).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const N = 10, RANGE = 120;
  const W = 1.9, H = 1.25;
  const pool = [];
  const spotOf = new Map();          // "gang|colour|name|x,z" -> the wall spot worked out for it (or null: no solid wall)
  const texes = Object.create(null);
  let dirty = true, t = 0, lastX = 1e9, lastZ = 1e9, lastRoot = null, look = null;       // (look: the wall being looked over now)

  function hex6(n) { return "#" + ("000000" + (n >>> 0).toString(16)).slice(-6); }
  function gangOf(id) {
    const L = CBZ.cityGangs || [];
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i];
    return null;
  }
  // the set's letters: the capitals of its name ("Market Street Bloods" -> MSB)
  function letters(name) {
    const w = String(name || "").replace(/^the\s+/i, "").split(/\s+/).filter(Boolean);
    if (!w.length) return "X";
    if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
    if (w.length === 3 && /^(street|avenue|drive|quay)$/i.test(w[1])) return w.map(part => part[0]).join("").toUpperCase();
    return (w[0][0] + w[w.length - 1][0]).toUpperCase();
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

  function texFor(id, color, name) {
    const key = id + "|" + color + "|" + name;
    if (texes[key]) return texes[key];
    const c = document.createElement("canvas"); c.width = 256; c.height = 168;
    const x = c.getContext("2d");
    const col = hex6(color), tx = letters(name);
    let s = hash(key);
    const r01 = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    x.clearRect(0, 0, 256, 168);
    x.lineJoin = "round"; x.lineCap = "round";
    // the overspray: a soft cloud of the colour behind the letters
    for (let i = 0; i < 26; i++) {
      x.fillStyle = col; x.globalAlpha = 0.035 + r01() * 0.04;
      x.beginPath(); x.arc(40 + r01() * 176, 40 + r01() * 80, 14 + r01() * 26, 0, 6.283); x.fill();
    }
    x.globalAlpha = 1;
    x.save();
    x.translate(128, 86); x.rotate(-0.07 + r01() * 0.05);
    x.font = "italic 900 " + (tx.length > 2 ? 84 : 104) + "px Impact, 'Arial Black', Arial, sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    x.strokeStyle = "rgba(12,12,16,0.92)"; x.lineWidth = 15; x.strokeText(tx, 0, 0);
    x.strokeStyle = "rgba(255,255,255,0.55)"; x.lineWidth = 5; x.strokeText(tx, 0, 0);
    x.fillStyle = col; x.fillText(tx, 0, 0);
    // the stroke under it, one pass of the can
    x.strokeStyle = col; x.lineWidth = 9;
    x.beginPath(); x.moveTo(-98, 58); x.quadraticCurveTo(-10, 46 + r01() * 14, 100, 60); x.stroke();
    // a crown of three ticks over the first letter
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(-84, -56); x.lineTo(-76, -70); x.lineTo(-66, -58); x.lineTo(-56, -72); x.lineTo(-46, -58); x.lineTo(-38, -70); x.lineTo(-30, -56);
    x.stroke();
    x.restore();
    // runs: paint that ran down the brick
    x.fillStyle = col;
    for (let i = 0; i < 5; i++) {
      const dx = 50 + r01() * 156, len = 10 + r01() * 22;
      x.globalAlpha = 0.75; x.fillRect(dx, 126, 3, len);
      x.beginPath(); x.arc(dx + 1.5, 126 + len, 2.4, 0, 6.283); x.fill();
    }
    x.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    if ("colorSpace" in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(tex);
    texes[key] = tex;
    return tex;
  }

  const _tagNoop = function () {};
  /* THE LOOK FOR A PLACE IS TAKEN IN PIECES (core/loop.js CBZ.inPieces). It was one wall a refresh and each wall whole:
     a merged tile of downtown cut out and up to 135 rays, and the game stood for 135 to 190 ms every time the host
     came round a corner onto somebody's block. Nobody waits for a tag: it is on the wall a moment later. */
  let _pt = 0;
  function enough() { return performance.now() - _pt > 1; }
  const _tagRc = new THREE.Raycaster();
  const _tagO = new THREE.Vector3(), _tagD = new THREE.Vector3();
  const _tagN = new THREE.Vector3(), _tagM3 = new THREE.Matrix3();

  function isGlassOrDecal(o, face) {
    if (!o || !o.isMesh || !o.visible || o._bulletHole) return true;
    const u = o.userData;
    if (u && (u.decal || u.goreDecal || u.noHit || u.transient || u.fx)) return true;
    let m = o.material;
    if (Array.isArray(m)) m = m[(face && face.materialIndex) || 0] || m[0];
    if (!m || m.visible === false || m.polygonOffset) return true;
    if (m.transmission > 0 || (m.transparent && (m.opacity == null || m.opacity < 0.95))) return true;
    return !!(CBZ.debris && CBZ.debris.kindOf && CBZ.debris.kindOf(m) === "glass");
  }

  const _tagSph = new THREE.Sphere(), _tagIM = new THREE.Matrix4(), _tagWM = new THREE.Matrix4();

  // Gather visible rendered solid meshes under arena root (including instanced &
  // batched dressed pilasters, storefront surrounds, and masonry cladding) whose
  // bounds can overlap this building's front face.
  function offWall(q) { const c = q.center, x = Math.max(_fb.x0 - c.x, 0, c.x - _fb.x1), y = Math.max(_fb.y0 - c.y, 0, c.y - _fb.y1), z = Math.max(_fb.z0 - c.z, 0, c.z - _fb.z1); return x * x + y * y + z * z > q.radius * q.radius; }
  function* gatherFacadeMeshes(root, f, b) {
    const out = [];
    if (!root) return out;
    const rad = f.half + 3.0;
    const bGrp = b && b.group;
    // Walk only relevant candidates near this building's front face: skip terrain,
    // vegetation/scenery, crowd, cars, glassPool, and unrelated buildings.
    const kids = root.children, sph = CBZ.subtreeSphere;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i], ku = k.userData;
      if (ku && (ku.terrain || ku.underlay || ku.vegetationLayer || ku.forestBelt || ku.sceneryScale ||
          ku.waterSurface || ku.debrisRubble || ku.debrisGrit || ku.glassPool)) continue;
      const kn = k.name || "";
      if (kn === "city-crowd" || kn === "car-instances" || kn === "world-sea" ||
          kn.indexOf("continent") === 0 || kn.indexOf("metro-") === 0 || kn.indexOf("highway") === 0) continue;
      if (ku && ku.bld && b && ku.bld !== b) continue;
      const s = sph ? sph(k) : null;
      if (s && !s.dyn && (!s.loose || k !== bGrp) && s.r < 1e6 && Math.hypot(s.x - f.mx, s.z - f.mz) > s.r + rad + 1) continue;
      k.traverse(visit);
      if (enough()) { yield; _pt = performance.now(); }
    }
    return out;
    function visit(o) {
      if (!o || !o.isMesh || !o.visible || o._bulletHole) return;
      const u = o.userData;
      if (u && (u.decal || u.goreDecal || u.noHit || u.transient || u.fx || u.roadPaint ||
          u.terrain || u.underlay || u.vegetationLayer || u.forestBelt || u.sceneryScale ||
          u.waterSurface || u.debrisRubble || u.debrisGrit || u.glassPool ||
          u.worldSpacePool === "cityGlassTeeth" || u.worldSpacePool === "houseNumbers")) return;
      if (u && u.bld && b && u.bld !== b) return;
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) return;
      if (o.isInstancedMesh) {
        const nm = o.name || "";
        if (!(u && (u.masonryPool || u.localInst)) && nm.indexOf("masonryPool") !== 0 && nm.indexOf("localinst") !== 0) return;
        if (o.boundingSphere && offWall(o.boundingSphere)) return;
      } else {
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        if (geo.boundingSphere) {
          _tagSph.copy(geo.boundingSphere).applyMatrix4(o.matrixWorld);
          if (offWall(_tagSph)) return;
        }
      }
      out.push(o);
    }
  }

  /* THE FACADE, CUT OUT ONCE A WALL. The rays below used to hit-test every
     mesh near the wall through three.js, and a merged tile of the city (core/
     batch.js: the walls, slabs and inert dressing of a 112 m tile in one
     buffer) holds tens of thousands of triangles, every one tested by every
     ray, up to 135 rays a building. On the phone profile the first refresh
     downtown froze the game for 7.6 s on main and 19 s on the build before
     the layout waves (tools/speed.mjs --places, 2026-12-06). Now the
     triangles that can be hit (inside a box round this facade) are cut out of
     each candidate mesh in one pass, instanced pools instance by instance, in
     world space with the winding a mirrored matrix flips put back, and the
     rays test only those, by the rules three.js's own Mesh.raycast uses
     (material side, near/far). Same hits, a few milliseconds a wall. */
  const _fb = { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, z1: 0 };
  const _fa = new THREE.Vector3(), _fbv = new THREE.Vector3(), _fc = new THREE.Vector3(), _fp = new THREE.Vector3();
  const _fm = new THREE.Matrix4();
  const _fl = new THREE.Box3(), _fi = new THREE.Matrix4();
  function groupOf(groups, i) {
    for (let k = 0; k < groups.length; k++) { const G = groups[k]; if (i >= G.start && i < G.start + G.count) return G.materialIndex || 0; }
    return 0;
  }
  function* facadeTris(root, f, b) {
    // (as far as a ray of probeWallSpot can come, and no further: 1.45 m before the wall to 1.25 m behind it, half a tag
    // over and under a middle that is 1.35 to 2.55 m up. With metres to spare it was 78,000 triangles a wall)
    const ex = Math.abs(f.tx) * (f.half + 0.3) + Math.abs(f.ox) * 1.6;
    const ez = Math.abs(f.tz) * (f.half + 0.3) + Math.abs(f.oz) * 1.6;
    _fb.x0 = f.mx - ex; _fb.x1 = f.mx + ex; _fb.z0 = f.mz - ez; _fb.z1 = f.mz + ez; _fb.y0 = 1.3 - H / 2; _fb.y1 = 2.6 + H / 2;
    const T = { p: [], o: [], mi: [], side: [] };
    const meshes = yield* gatherFacadeMeshes(root, f, b);
    for (let mi = 0; mi < meshes.length; mi++) {
      const o = meshes[mi], g = o.geometry, pos = g.attributes.position, idx = g.index;
      try {
        if (!pos || !pos.count) continue;
        const mats = Array.isArray(o.material) ? o.material : null;
        const groups = mats && g.groups && g.groups.length ? g.groups : null;
        const n = idx ? idx.count : pos.count;
        if (pos.isInterleavedBufferAttribute ? !pos.data || !pos.data.array.length : !pos.array || pos.array.length < pos.count * pos.itemSize) continue;
        const reps = o.isInstancedMesh ? o.count : 1;
        const imArr = o.isInstancedMesh && o.instanceMatrix && o.instanceMatrix.array;
        const wme = o.matrixWorld && o.matrixWorld.elements;
        if (o.isInstancedMesh && !g.boundingSphere) g.computeBoundingSphere();
        const protoR = o.isInstancedMesh && g.boundingSphere ? g.boundingSphere.radius + 8 : 16;
        for (let k = 0; k < reps; k++) {
          if ((k & 127) === 127 && enough()) { yield; _pt = performance.now(); }
          if (o.isInstancedMesh) {
            if (imArr && wme) {
              const q = k * 16;
              const ix = imArr[q + 12] + wme[12], iz = imArr[q + 14] + wme[14];
              if (ix + protoR < _fb.x0 || ix - protoR > _fb.x1 || iz + protoR < _fb.z0 || iz - protoR > _fb.z1) continue;
            }
            o.getMatrixAt(k, _tagIM); _fm.multiplyMatrices(o.matrixWorld, _tagIM);
            if (g.boundingSphere) {
              _tagSph.copy(g.boundingSphere).applyMatrix4(_fm);
              const c = _tagSph.center, r = _tagSph.radius;
              if (c.x + r < _fb.x0 || c.x - r > _fb.x1 || c.z + r < _fb.z0 || c.z - r > _fb.z1 || c.y + r < _fb.y0 || c.y - r > _fb.y1) continue;
            }
          } else _fm.copy(o.matrixWorld);
          const flip = _fm.determinant() < 0;
          // (the wall's box as the mesh has it, wide enough whichever way it is turned: nearly every corner is thrown out by it, as a plain number)
          const raw = !pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize === 3 && Math.abs(_fm.determinant()) > 1e-9 ? pos.array : null;
          if (raw) _fl.set(_fa.set(_fb.x0, _fb.y0, _fb.z0), _fbv.set(_fb.x1, _fb.y1, _fb.z1)).applyMatrix4(_fi.copy(_fm).invert()).expandByScalar(1e-3 * (1 + _fl.max.length()));
          const lx0 = _fl.min.x, lx1 = _fl.max.x, ly0 = _fl.min.y, ly1 = _fl.max.y, lz0 = _fl.min.z, lz1 = _fl.max.z, I = idx ? idx.array : null;
          for (let t = 0; t + 2 < n; t += 3) {
            if (t % 1536 === 0 && enough()) { yield; _pt = performance.now(); }
            const a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2;
            if (raw) {
              const i = a * 3, j = b * 3, q = c * 3;
              if (raw[i] < lx0 && raw[j] < lx0 && raw[q] < lx0 || raw[i] > lx1 && raw[j] > lx1 && raw[q] > lx1 ||
                raw[i + 2] < lz0 && raw[j + 2] < lz0 && raw[q + 2] < lz0 || raw[i + 2] > lz1 && raw[j + 2] > lz1 && raw[q + 2] > lz1 ||
                raw[i + 1] < ly0 && raw[j + 1] < ly0 && raw[q + 1] < ly0 || raw[i + 1] > ly1 && raw[j + 1] > ly1 && raw[q + 1] > ly1) continue;
            }
            _fa.fromBufferAttribute(pos, a).applyMatrix4(_fm);
            _fbv.fromBufferAttribute(pos, b).applyMatrix4(_fm);
            _fc.fromBufferAttribute(pos, c).applyMatrix4(_fm);
            if (Math.max(_fa.x, _fbv.x, _fc.x) < _fb.x0 || Math.min(_fa.x, _fbv.x, _fc.x) > _fb.x1) continue;
            if (Math.max(_fa.z, _fbv.z, _fc.z) < _fb.z0 || Math.min(_fa.z, _fbv.z, _fc.z) > _fb.z1) continue;
            if (Math.max(_fa.y, _fbv.y, _fc.y) < _fb.y0 || Math.min(_fa.y, _fbv.y, _fc.y) > _fb.y1) continue;
            const m = groups ? groupOf(groups, t) : 0, mat = mats ? mats[m] : o.material;
            if (!mat) continue;
            if (flip) T.p.push(_fa.x, _fa.y, _fa.z, _fc.x, _fc.y, _fc.z, _fbv.x, _fbv.y, _fbv.z);
            else T.p.push(_fa.x, _fa.y, _fa.z, _fbv.x, _fbv.y, _fbv.z, _fc.x, _fc.y, _fc.z);
            T.o.push(o); T.mi.push(m); T.side.push(mat.side === THREE.BackSide ? 1 : mat.side === THREE.DoubleSide ? 2 : 0);
          }
        }
      } catch (e) { /* a mesh whose arrays were let go after upload: three could not hit it either */ }
    }
    return T;
  }
  // the nearest triangle of the cut-out facade the ray hits (three.js's rules)
  const _tHit = { distance: 0, point: new THREE.Vector3(), object: null, face: { materialIndex: 0, normal: new THREE.Vector3() } };
  function facadeHit(T, ray, near, far) {
    let best = -1, bd = Infinity;
    const P = T.p, y = ray.origin.y;                 // (it goes level: a triangle all over or all under it is not hit)
    for (let i = 0, j = 0; j < P.length; i++, j += 9) {
      if (P[j + 1] > y && P[j + 4] > y && P[j + 7] > y || P[j + 1] < y && P[j + 4] < y && P[j + 7] < y) continue;
      _fa.set(P[j], P[j + 1], P[j + 2]); _fbv.set(P[j + 3], P[j + 4], P[j + 5]); _fc.set(P[j + 6], P[j + 7], P[j + 8]);
      const s = T.side[i];
      const hit = s === 1 ? ray.intersectTriangle(_fc, _fbv, _fa, true, _fp) : ray.intersectTriangle(_fa, _fbv, _fc, s === 0, _fp);
      if (!hit) continue;
      const d = ray.origin.distanceTo(_fp);
      if (d < near || d > far || d >= bd) continue;
      bd = d; best = i; _tHit.point.copy(_fp);
    }
    if (best < 0) return null;
    const j = best * 9;
    _fa.set(P[j], P[j + 1], P[j + 2]); _fbv.set(P[j + 3], P[j + 4], P[j + 5]); _fc.set(P[j + 6], P[j + 7], P[j + 8]);
    _fbv.sub(_fa); _fc.sub(_fa); _tHit.face.normal.crossVectors(_fbv, _fc).normalize();
    _tHit.distance = bd; _tHit.object = T.o[best]; _tHit.face.materialIndex = T.mi[best];
    return _tHit;
  }

  // Probe the real facade geometry (both CBZ.losBlockers AND the actual rendered
  // facade/batched/instanced cladding meshes) so graffiti sits flush (1.5 cm
  // proud of the outermost visible solid masonry/pilaster face) and NEVER floats
  // 34 cm off a wall, gets buried behind dressed pilasters, or floats over glass.
  function probeWallSpot(T, cx, cy, cz, ox, oz, tx, tz, w, h) {
    if (!CBZ.losRaycast || !CBZ.losBlockers || !CBZ.losBlockers.length) return null;
    const halfW = w * 0.44, halfH = h * 0.42;
    const pts = [
      [0, 0],
      [-halfW, -halfH], [halfW, -halfH],
      [-halfW, halfH], [halfW, halfH],
    ];
    let minD = 1e9, maxD = -1e9, bestX = cx, bestZ = cz;
    const startOff = 1.45;
    _tagD.set(-ox, 0, -oz);
    for (let i = 0; i < pts.length; i++) {
      const px = cx + tx * pts[i][0], py = cy + pts[i][1], pz = cz + tz * pts[i][0];
      if (CBZ.cityShotHole && CBZ.cityShotHole(px, py, pz, ox, oz)) return null;
      _tagO.set(px + ox * startOff, py, pz + oz * startOff);
      _tagRc.set(_tagO, _tagD); _tagRc.near = 0; _tagRc.far = startOff + 1.25;
      let best = null;
      try {
        const hits = CBZ.losRaycast(_tagRc, CBZ.losBlockers);
        if (hits) {
          for (let k = 0; k < hits.length; k++) {
            const hk = hits[k];
            if (!hk || !hk.face || !hk.object) continue;
            if (!best || hk.distance < best.distance) best = hk;
          }
        }
      } catch (e) { return null; }
      const fh = T ? facadeHit(T, _tagRc.ray, _tagRc.near, _tagRc.far) : null;
      if (fh && (!best || fh.distance < best.distance)) best = fh;
      if (!best || isGlassOrDecal(best.object, best.face)) return null;
      // Face must actually look outward along (ox, 0, oz) (account for InstancedMesh matrix)
      if (best === _tHit) _tagN.copy(best.face.normal);             // cut out in world space already
      else {
        if (best.object.isInstancedMesh && best.instanceId != null) {
          best.object.getMatrixAt(best.instanceId, _tagIM);
          _tagWM.multiplyMatrices(best.object.matrixWorld, _tagIM);
          _tagM3.getNormalMatrix(_tagWM);
        } else {
          _tagM3.getNormalMatrix(best.object.matrixWorld);
        }
        _tagN.copy(best.face.normal).applyMatrix3(_tagM3).normalize();
      }
      if (_tagN.x * ox + _tagN.z * oz < 0.75) return null;
      const d = best.distance;
      if (d < minD) { minD = d; bestX = best.point.x; bestZ = best.point.z; }
      if (d > maxD) maxD = d;
      if (maxD - minD > 0.08) return null;   // recessed window, doorway, or corner step
    }
    // Seat flush 1.5 cm proud of the outermost rendered coplanar wall hit
    const faceCoord = (bestX * ox + bestZ * oz) + 0.015;
    const curCoord = cx * ox + cz * oz;
    const shift = faceCoord - curCoord;
    return { x: cx + ox * shift, y: cy, z: cz + oz * shift };
  }

  function* findSolidSpot(root, b, f, key) {
    _pt = performance.now();
    if (b && b.tagSpot) return { x: b.tagSpot.x, y: b.tagSpot.y, z: b.tagSpot.z, scale: 1 };   // (a wall made for it: a crew's boarded window, src/frontier/yards.js)
    const tris = CBZ.deviceClass === "phone" ? null : yield* facadeTris(root, f, b);
    const side = (hash(key) & 1) ? 1 : -1;
    const scales = [1.0, 0.74, 0.56];
    const door = b && b.door;
    for (let si = 0; si < scales.length; si++) {
      const sc = scales[si], w = W * sc, h = H * sc;
      const lim = f.half - w * 0.55;
      if (lim < 0.2) continue;
      // Prefer the deterministic preferred side first, then sweep across the facade
      const baseA = Math.min(lim, Math.max(1.2, f.half * 0.52));
      const alongs = [
        baseA * side, -baseA * side,
        lim * side, -lim * side,
        lim * 0.75 * side, -lim * 0.75 * side,
        lim * 0.35 * side, -lim * 0.35 * side,
        0,
      ];
      for (let ai = 0; ai < alongs.length; ai++) {
        const a = alongs[ai];
        if (Math.abs(a) > lim + 0.01) continue;
        if (enough()) { yield; _pt = performance.now(); }
        const cx = f.mx + f.tx * a, cz = f.mz + f.tz * a;
        // Stay clear of recessed entrance doorway openings
        if (door && Math.hypot(cx - door.x, cz - door.z) < 1.35) continue;
        let gy = 0.1;
        if (CBZ.floorAt) {
          const v = +CBZ.floorAt(cx + f.ox * 0.6, cz + f.oz * 0.6);
          if (isFinite(v)) gy = Math.max(0, Math.min(1.2, v));
        }
        const hit = probeWallSpot(tris, cx, gy + 1.35, cz, f.ox, f.oz, f.tx, f.tz, w, h);
        if (hit) return { x: hit.x, y: hit.y, z: hit.z, scale: sc };
      }
    }
    return null;
  }

  function ensurePool(root) {
    if (pool.length && pool[0].mesh.parent === root) return;
    for (const p of pool) if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
    pool.length = 0;
    const geo = new THREE.PlaneGeometry(W, H);
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.renderOrder = 2;
      mesh.raycast = _tagNoop;
      mesh.userData.transient = true;
      mesh.userData.decal = true;
      mesh.userData.noHit = true;
      mesh.userData.goreDecal = true;
      root.add(mesh);
      pool.push({ mesh: mesh, lot: null, key: "", hasSpot: false });
    }
  }

  function allLots(A) {
    return (A.annex && A.annex.lots && A.annex.lots.length) ? (A.lots || []).concat(A.annex.lots) : (A.lots || []);
  }

  function refresh() {
    const A = CBZ.city && CBZ.city.arena, P = CBZ.player;
    if (!A || !A.root || !P || !P.pos || !CBZ.cityLotFront) return;
    if (A.root !== lastRoot) { lastRoot = A.root; if (look) { look.drop(); look = null; } spotOf.clear(); for (const k in texes) { try { texes[k].dispose(); } catch (e) {} delete texes[k]; } }
    ensurePool(A.root);
    const hasLos = !!(CBZ.losRaycast && CBZ.losBlockers && CBZ.losBlockers.length);
    const cands = [];
    for (const lot of allLots(A)) {
      const b = lot.building;
      if (!b || !b.gang || lot.demolished || b.deferred || !b.door) continue;
      const dx = lot.cx - P.pos.x, dz = lot.cz - P.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > RANGE * RANGE) continue;
      cands.push({ lot: lot, d2: d2 });
    }
    cands.sort(function (a, b) { return a.d2 - b.d2; });
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i], c = cands[i];
      if (!c) { s.mesh.visible = false; s.lot = null; s.key = ""; s.hasSpot = false; continue; }
      const lot = c.lot, b = lot.building;
      const rec = gangOf(b.gang);
      const color = rec && rec.color != null ? rec.color : (b.gangColor != null ? b.gangColor : 0xb079ea);
      const name = (rec && rec.name) || b.gang;
      const key = b.gang + "|" + color + "|" + name + "|" + Math.round(lot.cx) + "," + Math.round(lot.cz);
      if (s.key !== key || !s.hasSpot) {
        const f = CBZ.cityLotFront(lot);
        if (!f) { s.mesh.visible = false; s.lot = null; s.key = ""; s.hasSpot = false; continue; }
        let spot = null;
        const known = spotOf.get(key), nowMs = performance.now();
        if (known !== undefined && !(known && known.retryAt && nowMs > known.retryAt)) spot = known && known.retryAt ? null : known;
        else {
          // (one wall at a time, the nearest first; when it is known everybody is looked at again)
          s.mesh.visible = false; s.lot = null; s.key = ""; s.hasSpot = false;
          if (!hasLos) dirty = true;
          else if (!look || look.done) look = CBZ.inPieces((function* () {
            let at = null; try { at = yield* findSolidSpot(A.root, b, f, key); } catch (e) { console.error("[a tag on a wall]", e); }
            spotOf.set(key, at || { retryAt: performance.now() + 20000 }); dirty = true;
          })(), { name: "a tag on a wall" });
          continue;
        }
        if (!spot) {
          // Pure glass/open facade or breached wall: never float graffiti in mid-air
          s.mesh.visible = false; s.lot = lot; s.key = key; s.hasSpot = true;
          continue;
        }
        s.mesh.position.set(spot.x, spot.y, spot.z);
        s.mesh.rotation.set(0, Math.atan2(f.ox, f.oz), 0);
        s.mesh.scale.set(spot.scale, spot.scale, 1);
        s.mesh.material.map = texFor(b.gang, color, name);
        s.mesh.material.needsUpdate = true;
        s.lot = lot; s.key = key; s.hasSpot = true;
        s.mesh.visible = true;
      }
    }
  }

  CBZ.cityTurfTagsDirty = function () { dirty = true; };
  // what is on the walls near you right now (a read, for looking at the work)
  CBZ.cityTurfTags = function () {
    const out = [];
    for (const s of pool) if (s.lot && s.mesh.visible) out.push({ gang: s.lot.building.gang, x: s.mesh.position.x, y: s.mesh.position.y, z: s.mesh.position.z, yaw: s.mesh.rotation.y });
    return out;
  };

  if (CBZ.onUpdate) CBZ.onThirdDriving(46.3, function (dt) {
    if (g.mode !== "city") { if (pool.length && pool[0].mesh.visible) for (const p of pool) p.mesh.visible = false; return; }
    t -= dt || 0;
    const P = CBZ.player;
    if (!P || !P.pos) return;
    if (P._aircraft || (P.driving && P._vehicle && Math.hypot(P._vehicle.vx || 0, P._vehicle.vz || 0) > 15)) return;
    if (CBZ.deviceClass === "phone" && (P.driving || (P.pos.y || 0) > 25)) return;
    const moved = Math.hypot(P.pos.x - lastX, P.pos.z - lastZ) > 8;
    if (!dirty && !moved && t > 0) return;
    if (!dirty && !moved) { t = 2; refresh(); return; }
    dirty = false; t = 2; lastX = P.pos.x; lastZ = P.pos.z;
    refresh();
  });
})();
