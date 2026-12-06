/* tools/phone-places.js — WHERE THE TWO LAYOUT WAVES ADDED THE MOST, for
   tools/speed.mjs --places (runs in the page; plain ES5, no backticks).

     node tools/speed.mjs --device phone --play --places tools/phone-places.js \
       --modes city,survival,archipelago --tier 0 --root <tree> --json out.json

   Every place is found from what every build has (the downtown junctions,
   the government sites, the metro plans, the towns' regions, the island
   record), never from something only the new code makes, so the same list
   measures the tree before the first wave, main, and a branch. A place is
   where the player stands plus the camera; `goto` first sends the player
   somewhere so the streamer builds the place before it is looked for.

   The lift probe times THE moment a town tower's lift is built (it goes up
   the first time somebody comes within 40 m of the tower: city/elevators.js
   lazyLift), and its stair core (within 14 m). */
(function () {
  "use strict";
  var C = window.CBZ;
  function ground(x, z) {
    try { var f = C.cityGroundHeightAt; if (f) { var y = f(x, z); if (y != null && isFinite(y)) return y; } } catch (_) {}
    return 0;
  }
  // a person standing at (x, z) looking at (lx, ly, lz)
  function eye(x, z, lx, lz, o) {
    o = o || {};
    var y = o.y != null ? o.y : ground(x, z);
    return { x: x, y: y + 0.05, z: z, cam: { x: x, y: y + (o.eye || 1.7), z: z, lx: lx, ly: o.ly != null ? o.ly : y + (o.aim || 1.6), lz: lz } };
  }
  // a camera anywhere, the player on the ground under it (or at `stand`)
  function cam(px, py, pz, lx, ly, lz, stand) {
    var s = stand || [px, null, pz];
    var sy = s[1] != null ? s[1] : ground(s[0], s[2]);
    return { x: s[0], y: sy + 0.05, z: s[2], cam: { x: px, y: py, z: pz, lx: lx, ly: ly, lz: lz } };
  }
  // a mainland building's door frame (as .harness/presets/lib/layout3d-stage.mjs H.frame)
  function frame(b) {
    var ld = b.localDoor || null, wd = b.door || null, nx = 0, nz = -1;
    if (ld && (ld.nx || ld.nz)) { nx = ld.nx || 0; nz = ld.nz || 0; } else if (wd && (wd.nx || wd.nz)) { nx = wd.nx || 0; nz = wd.nz || 0; }
    if (Math.abs(nx) >= Math.abs(nz)) { nx = Math.sign(nx) || 1; nz = 0; } else { nz = Math.sign(nz) || 1; nx = 0; }
    var tx = -nz, tz = nx;
    var halfIn = (Math.abs(nx) > 0.5 ? b.w : b.d) / 2, halfTan = (Math.abs(nx) > 0.5 ? b.d : b.w) / 2;
    var FH = b.FH || 3.2, gy = (b.group && b.group.position ? b.group.position.y : 0) || 0;
    function floorY(i) { return gy + (b.floorTops && b.floorTops[i] != null ? b.floorTops[i] : (i ? i * FH : 0.14)); }
    function at(depth, lat) { return { x: b.ox - nx * halfIn + nx * depth + tx * (lat || 0), z: b.oz - nz * halfIn + nz * depth + tz * (lat || 0) }; }
    return { nx: nx, nz: nz, tx: tx, tz: tz, halfIn: halfIn, halfTan: halfTan, D: 2 * halfIn, floorY: floorY, at: at };
  }
  // an island building's frame (as .harness/presets/lib/layout3d-isles-stage.mjs H.frame)
  function iframe(b) {
    var yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw));
    var lw = b.lw || b.w, ld = b.ld || b.d, nx = si, nz = co, tx = co, tz = -si, halfIn = ld / 2;
    function at(depth, lat) { return { x: b.ox + (lat || 0) * tx + (-halfIn + depth) * nx, z: b.oz + (lat || 0) * tz + (-halfIn + depth) * nz }; }
    return { nx: nx, nz: nz, tx: tx, tz: tz, halfIn: halfIn, halfTan: lw / 2, D: 2 * halfIn, gy: b.gy || 0, at: at };
  }
  function metro(id) { var L = C.metroCities || []; for (var i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i]; return null; }
  function region(name) {
    var A = C.city && C.city.arena, R = (A && A.regions) || [];
    for (var i = 0; i < R.length; i++) if (R[i] && R[i].name === name && R[i].minX != null) return R[i];
    return null;
  }
  // no disaster while an island is measured (the director's calm starts again)
  function calm() {
    var D = C.disasters;
    try { if (D && D.start && (D.state() !== "idle" || (D.timeLeft && D.timeLeft() < 40))) D.start(); } catch (_) {}
  }

  /* THE OLD WALL-SPOT FINDER, verbatim from main's city/turftags.js (lines
     93-241 at 5b08dadb): the checks place compares where it puts a gang's tag
     with where the new one did, on the same walls, in the same world. */
  var OLD_TAGS = (function () {
    var THREE = window.THREE, CBZ = window.CBZ, W = 1.9, H = 1.25;
    function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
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

    return { findSolidSpot: findSolidSpot };
  })();
  var city = [
    { name: "downtown", label: "Downtown at street level",
      // the junction nearest the middle of the downtown grid; standing on the
      // street 14 m short of it, looking along the street through it
      resolve: function () {
        var A = C.city && C.city.arena, I = (A && A.intersections) || [];
        if (!I.length) return null;
        var sx = 0, sz = 0;
        I.forEach(function (i) { sx += i.x; sz += i.z; });
        sx /= I.length; sz /= I.length;
        var best = null, bd = 1e18;
        I.forEach(function (i) { var d = (i.x - sx) * (i.x - sx) + (i.z - sz) * (i.z - sz); if (d < bd) { bd = d; best = i; } });
        var x = best.x, z = best.z + (best.hz || 9) + 14;
        return { spot: eye(x, z, x, z - 160), info: { junction: [Math.round(best.x), Math.round(best.z)] } };
      } },

    { name: "federal", label: "The federal floors (Bureau HQ, a desk floor)",
      // the Bureau's main slab (city/govcomplex.js "agency", 6 planned floors):
      // floor 2 is a desk floor; from inside the west end of the front
      // offices, looking down the length of the 124 m slab
      resolve: function (C, S, step) {
        var sites = C.govComplexes || [], s = null;
        for (var i = 0; i < sites.length; i++) if (sites[i] && sites[i].id === "agency") s = sites[i];
        if (!s) return null;
        var sh = C.govShells ? C.govShells() : [], b = null;
        for (var j = 0; j < sh.length; j++) {
          var e = sh[j], nm = (e && (e.name || (e.b && e.b.name))) || "";
          if (e && e.b && nm === "Bureau Headquarters") b = e.b;
        }
        if (!b) return step >= 2 ? { skip: "the Bureau's slab never stood" } : { goto: { x: s.cx, z: s.cz + 20 } };
        var F = frame(b), y = F.floorY(2), p = F.at(6, -F.halfTan + 5), q = F.at(6, F.halfTan - 5);
        return { spot: eye(p.x, p.z, q.x, q.z, { y: y }), info: { floors: (b.floorTops || []).length, w: b.w, d: b.d } };
      } },

    { name: "terrace", label: "A terrace street with yards (metro)",
      // the metro street segment with the most rowhouses within ~60 m, from
      // its middle at eye height, looking along it
      resolve: function () {
        var best = null;
        (C.metroCities || []).forEach(function (M) {
          var P = M && M.plan; if (!P || !P.streets || !P.bldgs) return;
          var G = {}, n0 = 0;
          P.bldgs.forEach(function (b) { if (b.type !== "row") return; n0++; var k = Math.floor(b.x / 40) + "," + Math.floor(b.z / 40); G[k] = (G[k] || 0) + 1; });
          if (n0 < 20) return;
          P.streets.forEach(function (s) {
            if (!s.pts || s.pts.length < 2 || s.w > 16) return;
            for (var i = 0; i + 1 < s.pts.length; i++) {
              var a = s.pts[i], c = s.pts[i + 1], L = Math.hypot(c.x - a.x, c.z - a.z);
              if (L < 70) continue;
              var mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2, n = 0;
              for (var dx = -1; dx <= 1; dx++) for (var dz = -1; dz <= 1; dz++) n += G[(Math.floor(mx / 40) + dx) + "," + (Math.floor(mz / 40) + dz)] || 0;
              if (!best || n > best.n) best = { n: n, x: mx, z: mz, dx: (c.x - a.x) / L, dz: (c.z - a.z) / L, city: M.id, w: s.w };
            }
          });
        });
        if (!best) return null;
        return { spot: eye(best.x, best.z, best.x + best.dx * 140, best.z + best.dz * 140), info: { city: best.city, rows: best.n, x: Math.round(best.x), z: Math.round(best.z) } };
      } },

    { name: "carpark", label: "Kingsport's biggest car park, by the mall doors",
      // (the vehicles lane's mall-lot-kerb page: the biggest painted lot of
      // the Kingsport plan, at the edge nearest the building it serves)
      resolve: function () {
        var M = metro("kingsport"); if (!M || !M.plan) return null;
        var best = null;
        (M.plan.parking || []).forEach(function (pk) { if (pk.kind !== "lot") return; var a = (pk.x1 - pk.x0) * (pk.z1 - pk.z0); if (!best || a > best.a) best = { a: a, pk: pk }; });
        if (!best) return null;
        var r = best.pk, c = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2], b = null, bd = 1e9;
        (M.plan.bldgs || []).forEach(function (q) { var d = Math.hypot(q.x - c[0], q.z - c[1]); if (d < bd) { bd = d; b = q; } });
        if (!b) return null;
        var dx = Math.max(r.x0, Math.min(r.x1, b.x)), dz = Math.max(r.z0, Math.min(r.z1, b.z));
        var ux = c[0] - dx, uz = c[1] - dz, L = Math.hypot(ux, uz) || 1;
        var px = dx + ux / L * 48 + uz / L * 10, pz = dz + uz / L * 48 - ux / L * 10;
        return { spot: eye(px, pz, dx - uz / L * 6, dz + ux / L * 6, { eye: 1.7, aim: 1.2 }), info: { bays: Math.round(best.a / 13.5), x: Math.round(px), z: Math.round(pz) } };
      } },

    { name: "freight", label: "Kingsport freight yard",
      // from a footbridge's height beside the yard, looking along its tracks
      resolve: function () {
        var M = metro("kingsport"); if (!M || !M.plan) return null;
        var y = null; (M.plan.rail || []).forEach(function (r) { if (!y && r.yard) y = r; });
        if (!y) return null;
        var m = (y.a0 + y.a1) / 2;
        function P(a, l) { return y.axis === "x" ? [a, y.at + l] : [y.at + l, a]; }
        var c = P(m - 160, 36), t = P(m + 40, 0), gy = ground(c[0], c[1]);
        return { spot: cam(c[0], gy + 8, c[1], t[0], gy + 1, t[1]), info: { x: Math.round(c[0]), z: Math.round(c[1]) } };
      } },

    { name: "metroroofs", label: "Metro roofs, from a roof (north-east)",
      // the facades lane's roof (4364, 32.4, -1903), looking out over the
      // roofs to the north-east
      resolve: function () {
        return { spot: cam(4364, 34.1, -1903, 4565, 18, -2125, [4364, 32.4, -1903]) };
      } },

    { name: "mainstreet", label: "A town's Main Street (Brandt Crossing)",
      // the towns lane's main-street page, at eye height
      resolve: function () {
        return { spot: cam(301.5, ground(301.5, -2219) + 2.1, -2219, 299, ground(299, -2330) + 3.2, -2330) };
      } },

    { name: "towerlift", label: "A town tower, as somebody walks up to it (Goldspire)",
      // go beside Goldspire (out of reach of any of its towers), let the town
      // build, then take the tallest tower near there that has no lift yet
      // (the lazy lift's own test: city/elevators.js lazyLift); stand 46 m off
      // its door (outside the 40 m the lazy lift waits for)
      resolve: function (C, S, step) {
        // Goldspire's finance towers first, then Neon Reef's casino strip:
        // step 0 goes to the first; each later step looks round where it went
        // and, finding no tower, goes on to the next town
        var towns = ["Goldspire", "Neon Reef"].map(region).filter(Boolean);
        if (!towns.length) return null;
        function goTo(i) { var R = towns[i]; window.__phoneLiftAt = { x: (R.minX + R.maxX) / 2, z: R.maxZ + 140 }; return { goto: window.__phoneLiftAt }; }
        if (step === 0) { window.__phoneLiftDiag = []; return goTo(0); }
        var A = C.city && C.city.arena, ev = A.elevatorLots || [], best = null, at = window.__phoneLiftAt || { x: 0, z: 0 };
        var diag = { lots: 0, built: 0, tall: 0, lifted: 0, listed: 0 };
        [A.shopLots || [], A.lots || []].forEach(function (L) {
          L.forEach(function (l) {
            var b = l && l.building; diag.lots++;
            if (!b || !b.group || !b.group.parent || b.park || b.abandoned || b.hangar || b.fuelStation || b.w == null) return;
            if (Math.hypot(b.ox - at.x, b.oz - at.z) > 1500) return;
            diag.built++;
            if (!Array.isArray(b.floorTops) || b.floorTops.length - 1 < 5) return;
            diag.tall++;
            if (b.lift) { diag.lifted++; return; }
            if (ev.indexOf(l) >= 0) { diag.listed++; return; }
            if (!best || b.floorTops.length > best.b.floorTops.length) best = { l: l, b: b };
          });
        });
        if (!best) {
          window.__phoneLiftDiag.push(diag);
          return step < towns.length ? goTo(step) : { skip: "no tower without a lift near Goldspire or Neon Reef " + JSON.stringify(window.__phoneLiftDiag) };
        }
        var b = best.b, F = frame(b), p = F.at(-46, 0), q = F.at(0, 0);
        window.__phoneLift = { b: b, F: F };
        return { spot: eye(p.x, p.z, q.x, q.z, { aim: 6 }), info: { name: b.name || "?", storeys: b.floorTops.length - 1, x: Math.round(b.ox), z: Math.round(b.oz) } };
      },
      // the moment: from 46 m to 36 m off the door (inside the lazy lift's
      // 40 m), then to 10 m (inside the stair core's 14 m), one frame at a
      // time; which frame raised the lift and the core, and what it cost
      probe: function (C, S, sp) {
        var L = window.__phoneLift; if (!L) return { err: "no tower" };
        var b = L.b, F = L.F;
        function walk(depth, n, done) {
          var p = F.at(depth, 0), y = ground(p.x, p.z), s = { x: p.x, y: y + 0.05, z: p.z, cam: { x: p.x, y: y + 1.7, z: p.z, lx: b.ox, ly: y + 6, lz: b.oz } };
          S.place(s);
          var rows = [], hit = -1;
          for (var i = 0; i < n; i++) {
            var r = S.step(1, { path: S.pin(s), perUpdater: true })[0];
            rows.push(r);
            if (hit < 0 && done()) hit = i;
            if (hit >= 0 && i >= hit + 8) break;
          }
          var cpus = rows.map(function (r) { return r.cpu; }).slice().sort(function (a, c) { return a - c; });
          var med = cpus[cpus.length >> 1] || 0;
          var at = hit >= 0 ? rows[hit] : null;
          // the three worst frames of the walk, and who spent each
          var worst = rows.map(function (r, i) { return [i, Math.round(r.cpu), S.topU(r)]; }).sort(function (a, c) { return c[1] - a[1]; }).slice(0, 3);
          // the lift's own updater (city/elevators.js, order 36.65) in the frame that raised it
          var own = 0; if (at && at.u) for (var k in at.u) if (/elevators\.js/.test(k)) own += at.u[k];
          return { built: hit >= 0, frame: hit, frameMs: at ? Math.round(at.cpu) : null, liftMs: at ? Math.round(own) : null, by: at ? S.topU(at) : null,
            next: hit >= 0 ? rows.slice(hit + 1, hit + 5).map(function (r) { return Math.round(r.cpu); }) : [],
            worstMs: Math.round(cpus[cpus.length - 1] || 0), worst: worst, medianMs: Math.round(med * 10) / 10, frames: rows.length };
        }
        var before = !!b.lift;
        var lift = walk(-36, 90, function () { return !!b.lift; });
        var core = walk(-10, 90, function () { return !!b._stairCore; });
        return { liftBefore: before, lift: lift, core: core, stops: b.lift && b.lift.stops ? b.lift.stops.length : 0 };
      } },

    { name: "checks", label: "Play checks: gang tags, a hull, flags, a lift ride",
      // in front of the gang-held block nearest the middle of downtown
      resolve: function (C) {
        var A = C.city && C.city.arena; if (!A || !C.cityLotFront) return null;
        var I = A.intersections || [], sx = 0, sz = 0; I.forEach(function (i) { sx += i.x; sz += i.z; }); if (I.length) { sx /= I.length; sz /= I.length; }
        var held = A.lots.filter(function (l) { return l && l.building && l.building.gang && l.building.door && !l.demolished; })
          .sort(function (a, b) { return Math.hypot(a.cx - sx, a.cz - sz) - Math.hypot(b.cx - sx, b.cz - sz); });
        if (!held.length) return null;
        var f = C.cityLotFront(held[0]); if (!f) return null;
        var x = f.x + f.ox * 12, z = f.z + f.oz * 12;
        return { spot: eye(x, z, f.x, f.z), info: { lot: [Math.round(held[0].cx), Math.round(held[0].cz)], held: held.length } };
      },
      probe: function (C, S, sp) {
        var out = {};
        var step = function (n) { var w = 0; for (var i = 0; i < n; i++) { var r = S.step(1, { path: S.pin(sp) })[0]; if (r.cpu > w) w = r.cpu; } return Math.round(w); };
        // 1. the tags the game put up, against the old finder's spots for the same walls
        try {
          out.tagsWorstFrame = step(90);
          var shown = C.cityTurfTags ? C.cityTurfTags() : [];
          var A = C.city.arena, P = C.player.pos, lots = A.lots.filter(function (l) { var b = l && l.building; return b && b.gang && b.door && !l.demolished && Math.hypot(l.cx - P.x, l.cz - P.z) <= 120; })
            .sort(function (a, b) { return Math.hypot(a.cx - P.x, a.cz - P.z) - Math.hypot(b.cx - P.x, b.cz - P.z); }).slice(0, 10);
          var gangOf = function (id) { var L = C.cityGangs || []; for (var i = 0; i < L.length; i++) if (L[i] && L[i].id === id) return L[i]; return null; };
          var cmp = [], t0 = performance.now();
          lots.forEach(function (l) {
            var b = l.building, rec = gangOf(b.gang), color = rec && rec.color != null ? rec.color : (b.gangColor != null ? b.gangColor : 0xb079ea), name = (rec && rec.name) || b.gang;
            var key = b.gang + "|" + color + "|" + name + "|" + Math.round(l.cx) + "," + Math.round(l.cz);
            var f = C.cityLotFront(l); if (!f) return;
            var o = OLD_TAGS.findSolidSpot(A.root, b, f, key);
            var best = null, bd = 1e9; shown.forEach(function (t) { var d = Math.hypot(t.x - (o ? o.x : 1e9), t.y - (o ? o.y : 1e9), t.z - (o ? o.z : 1e9)); if (d < bd) { bd = d; best = t; } });
            cmp.push(o ? (bd < 0.01 ? "same" : "differs by " + bd.toFixed(3) + " m") : "no wall (old)");
          });
          out.tags = { shown: shown.length, walls: lots.length, oldFinderMs: Math.round(performance.now() - t0), compare: cmp };
        } catch (e) { out.tags = { err: String(e && e.message || e) }; }
        // 2. a shark against a moored hull is pushed out of it
        try {
          var boats = C.marineAllBoats ? C.marineAllBoats() : [], rec = null;
          for (var i = 0; i < boats.length && !rec; i++) if (boats[i] && boats[i].group && boats[i].pos) rec = boats[i];
          if (rec) {
            var gp = rec.group.position, B = { x: gp.x, y: gp.y + 0.2, z: gp.z, ax: 1, ay: 0, az: 0, vx: 0, vy: 0, vz: 0, skipHeadOf: null, ramOK: false };
            var fake = { group: new THREE.Group(), species: { aquatic: true, len: 2.5 }, _hullCap: { x0: -1.2, x1: 1.2, R: 0.35, abs: true, liveLen: false } };
            out.hull = { boats: boats.length, hits: C.marineHullContact(fake, B), pushedOut: +Math.hypot(B.x - gp.x, B.z - gp.z).toFixed(2) };
          } else out.hull = { boats: 0 };
        } catch (e) { out.hull = { err: String(e && e.message || e) }; }
        // 3. the flags: pooled staffs and the ones still on their own
        try { var pools = 0, inst = 0, own = 0; C.scene.traverse(function (o) { if (o.name === "flagstaff-pool") { pools++; inst += o.count; } else if (o.name === "flagstaff") own++; });
          out.flags = { pools: pools, staffsInPools: inst / 3, staffsOnTheirOwn: own }; } catch (e) { out.flags = { err: String(e && e.message || e) }; }
        // 4. a tall downtown lift: called, ridden four landings, doors open there
        try {
          var els = C.cityElevators ? C.cityElevators() : [], el = null;
          els.forEach(function (e) { if (e.stops && e.stops.length >= 6 && e.b && e.b.group && e.b.group.parent && (!el || e.stops.length > el.stops.length)) el = e; });
          out.lift = { lifts: els.length, audit: C.cityElevatorAudit ? C.cityElevatorAudit().failures : null };
          if (el) {
            var s0 = el.stops[0], k = Math.min(4, el.stops.length - 2), sk = el.stops[k], Pl = C.player, pools2 = 0;
            el.b.group.traverse(function (o) { if (o.isInstancedMesh && /^lift-/.test(o.name)) pools2++; });
            out.lift.building = el.b.name || "?"; out.lift.landings = el.stops.length; out.lift.instancedPools = pools2;
            var at = function (x, y, z) { return { x: x, y: y, z: z, cam: { x: x, y: y + 1.6, z: z, lx: s0.pad.x, ly: y + 1.4, lz: s0.pad.z } }; };
            var pad = at(s0.pad.x, s0.floor + 0.05, s0.pad.z);
            S.place(pad); S.step(8, { path: S.pin(pad) });
            out.lift.called = C.cityLiftCall ? !!C.cityLiftCall() : false;
            var n = 0; while (n < 400 && !(s0.rig.open > 0.95)) { S.step(1, { path: S.pin(pad) }); n++; }
            out.lift.groundOpen = s0.rig.open > 0.95 ? n : -1;
            var q = s0.pt(0, s0.door * 0.5); Pl.pos.set(q.x, s0.floor + 0.05, q.z); S.pose = null;
            S.step(12);
            out.lift.rideAsked = C.cityLiftGoTo ? !!C.cityLiftGoTo(k) : false;
            var m = 0; while (m < 1500 && !(Math.abs(Pl.pos.y - sk.floor) < 0.6 && sk.rig.open > 0.95)) { S.step(1); m++; }
            out.lift.arrived = Math.abs(Pl.pos.y - sk.floor) < 0.6 && sk.rig.open > 0.95; out.lift.landing = k; out.lift.frames = m;
            var L = sk.rig.leaves[0];
            if (L.im) { var M = new THREE.Matrix4(); L.im.getMatrixAt(L.ii, M); var v = new THREE.Vector3().setFromMatrixPosition(M); out.lift.openLeafDrawn = [+v.x.toFixed(2), +v.z.toFixed(2)]; }
            out.lift.openLeaf = [+L.m.position.x.toFixed(2), +L.m.position.z.toFixed(2)]; out.lift.leafShut = [+L.baseX.toFixed(2), +L.baseZ.toFixed(2)];
          }
        } catch (e) { out.lift = Object.assign(out.lift || {}, { err: String(e && e.message || e) }); }
        return out;
      } },
  ];

  // an island: the street in front of the building nearest the island's
  // middle (Disaster Island and The Isles' Port Royal share the town plan),
  // and the ground floor of the nearest shop
  // (an island still standing up: give it frames where the player is)
  function wait(step) { var p = C.player && C.player.pos; return step < 3 && p ? { goto: { x: p.x, y: p.y, z: p.z } } : null; }
  function islandStreet(C0, S, step) {
    calm();
    var I = C.island; if (!I || !I.buildings || !I.buildings.length) return wait(step);
    var bs = I.buildings.slice().sort(function (a, c) { return Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz); });
    var b = bs[0], F = iframe(b), p = F.at(-9, 0), q = F.at(-9, 120);
    return { spot: eye(p.x, p.z, q.x, q.z, { y: F.gy }), info: { by: b.name || b.use || "?", buildings: I.buildings.length } };
  }
  function islandShop(C0, S, step) {
    calm();
    var I = C.island; if (!I || !I.buildings) return wait(step);
    var bs = I.buildings.filter(function (b) { return b.kind === "shop" || b.use === "shop" || /shop|store|market/i.test(b.name || ""); })
      .sort(function (a, c) { return Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz); });
    var b = bs[0]; if (!b) return null;
    var F = iframe(b), p = F.at(0.8, 0.6), q = F.at(F.D - 1, 0.2);
    return { spot: eye(p.x, p.z, q.x, q.z, { y: F.gy + 0.08, aim: 1.2 }), info: { shop: b.name || "?" } };
  }
  var islandProbe = function () { calm(); return null; };

  window.__speedPlaces = {
    city: city,
    survival: [
      { name: "island", label: "Disaster Island, the town street", resolve: islandStreet, probe: islandProbe },
      { name: "islandshop", label: "Disaster Island, inside a shop", resolve: islandShop, probe: islandProbe },
    ],
    archipelago: [
      { name: "isles", label: "The Isles, Port Royal's street", resolve: islandStreet, probe: islandProbe },
      { name: "islesshop", label: "The Isles, inside a shop", resolve: islandShop, probe: islandProbe },
    ],
  };
  return Object.keys(window.__speedPlaces).length;
})();
