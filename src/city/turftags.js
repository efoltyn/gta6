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
  const texes = Object.create(null);
  let dirty = true, t = 0, lastX = 1e9, lastZ = 1e9, lastRoot = null;

  function hex6(n) { return "#" + ("000000" + (n >>> 0).toString(16)).slice(-6); }
  function gangOf(id) {
    const L = CBZ.cityGangs || [];
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i];
    return null;
  }
  // the set's letters: the capitals of its name ("Crimson Row" -> CR)
  function letters(name) {
    const w = String(name || "").replace(/^the\s+/i, "").split(/\s+/).filter(Boolean);
    if (!w.length) return "X";
    if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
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
    x.font = "italic 900 104px Impact, 'Arial Black', Arial, sans-serif";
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
    texes[key] = tex;
    return tex;
  }

  const _tagNoop = function () {};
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

  const _tagSph = new THREE.Sphere(), _tagPt = new THREE.Vector3(), _tagIM = new THREE.Matrix4(), _tagWM = new THREE.Matrix4();

  // Gather visible rendered solid meshes under arena root (including instanced &
  // batched dressed pilasters, storefront surrounds, and masonry cladding) whose
  // bounds can overlap this building's front face.
  function gatherFacadeMeshes(root, f) {
    const out = [];
    if (!root) return out;
    const rad = f.half + 3.0;
    _tagPt.set(f.mx, 2.0, f.mz);
    root.traverse(function (o) {
      if (!o || !o.isMesh || !o.visible || o._bulletHole) return;
      const u = o.userData;
      if (u && (u.decal || u.goreDecal || u.noHit || u.transient || u.fx || u.roadPaint || u.worldSpacePool === "cityGlassTeeth" || u.worldSpacePool === "houseNumbers")) return;
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) return;
      if (o.isInstancedMesh) {
        // InstancedMesh geometry boundingSphere is only the unit proto at origin;
        // use instance boundingSphere if computed, otherwise include so raycast checks instances.
        if (o.boundingSphere && o.boundingSphere.center.distanceTo(_tagPt) > o.boundingSphere.radius + rad) return;
      } else {
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        if (geo.boundingSphere) {
          _tagSph.copy(geo.boundingSphere).applyMatrix4(o.matrixWorld);
          if (_tagSph.center.distanceTo(_tagPt) > _tagSph.radius + rad) return;
        }
      }
      out.push(o);
    });
    return out;
  }

  // Probe the real facade geometry (both CBZ.losBlockers AND the actual rendered
  // facade/batched/instanced cladding meshes) so graffiti sits flush (1.5 cm
  // proud of the outermost visible solid masonry/pilaster face) and NEVER floats
  // 34 cm off a wall, gets buried behind dressed pilasters, or floats over glass.
  function probeWallSpot(facadeMeshes, cx, cy, cz, ox, oz, tx, tz, w, h) {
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
      if (facadeMeshes && facadeMeshes.length) {
        for (let mi = 0; mi < facadeMeshes.length; mi++) {
          let gh;
          try { gh = _tagRc.intersectObject(facadeMeshes[mi], false); } catch (e) { continue; }
          for (let k = 0; k < gh.length; k++) {
            const hk = gh[k];
            if (!hk || !hk.face || !hk.object) continue;
            if (!best || hk.distance < best.distance) best = hk;
          }
        }
      }
      if (!best || isGlassOrDecal(best.object, best.face)) return null;
      // Face must actually look outward along (ox, 0, oz) (account for InstancedMesh matrix)
      if (best.object.isInstancedMesh && best.instanceId != null) {
        best.object.getMatrixAt(best.instanceId, _tagIM);
        _tagWM.multiplyMatrices(best.object.matrixWorld, _tagIM);
        _tagM3.getNormalMatrix(_tagWM);
      } else {
        _tagM3.getNormalMatrix(best.object.matrixWorld);
      }
      _tagN.copy(best.face.normal).applyMatrix3(_tagM3).normalize();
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

  function findSolidSpot(root, b, f, key) {
    const facadeMeshes = gatherFacadeMeshes(root, f);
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
        const cx = f.mx + f.tx * a, cz = f.mz + f.tz * a;
        // Stay clear of recessed entrance doorway openings
        if (door && Math.hypot(cx - door.x, cz - door.z) < 1.35) continue;
        let gy = 0.1;
        if (CBZ.floorAt) {
          const v = +CBZ.floorAt(cx + f.ox * 0.6, cz + f.oz * 0.6);
          if (isFinite(v)) gy = Math.max(0, Math.min(1.2, v));
        }
        const hit = probeWallSpot(facadeMeshes, cx, gy + 1.35, cz, f.ox, f.oz, f.tx, f.tz, w, h);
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
    if (A.root !== lastRoot) { lastRoot = A.root; for (const k in texes) { try { texes[k].dispose(); } catch (e) {} delete texes[k]; } }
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
        let spot = hasLos ? findSolidSpot(A.root, b, f, key) : null;
        if (!spot && !hasLos) {
          // Geometry not streamed into losBlockers yet: retry next tick, stay hidden
          s.mesh.visible = false; s.lot = null; s.key = ""; s.hasSpot = false;
          dirty = true;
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

  if (CBZ.onUpdate) CBZ.onUpdate(46.3, function (dt) {
    if (g.mode !== "city") { if (pool.length && pool[0].mesh.visible) for (const p of pool) p.mesh.visible = false; return; }
    t -= dt || 0;
    const P = CBZ.player;
    if (!P || !P.pos) return;
    const moved = Math.hypot(P.pos.x - lastX, P.pos.z - lastZ) > 8;
    if (!dirty && !moved && t > 0) return;
    if (!dirty && !moved) { t = 2; refresh(); return; }
    dirty = false; t = 2; lastX = P.pos.x; lastZ = P.pos.z;
    refresh();
  });
})();
