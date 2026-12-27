/* ============================================================
   city/far_boats.js: A BOAT IS THERE FROM AS FAR AS THE AIR IS CLEAR.

   Every hull afloat (the harbour's motor boats, the marina's, the trawlers
   and sloops outside, the yachts) is a car's record, and a phone builds a
   record's body when one is within sixty metres, or twenty-four when ten
   bodies stand, and lets it sleep past a hundred and fifteen. A car has a
   far form for the way there (src/frontier/far_forms.js); a boat had none:
   a trawler of eighteen metres and a yacht of a hundred and fifty came out
   of the empty water, and were gone again behind him.

   So a boat without a body is drawn as its own hull made coarse, two hundred
   to fifteen hundred triangles (far_boat_shapes.js, written by
   tools/far-boats.mjs), one draw a kind, where its record lies. When the body
   comes the far form dissolves off it in 0.6 s; when the body goes it is back
   in the same picture, in the same place.

     CBZ.farBoats.stats()   how many of each kind
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onAlways || !CBZ.farBoatShapes) return;
  const GIVE_S = 0.6, pools = new Map(), keys = new WeakMap();
  let boats = [], listT = 0, mat = null;

  function keyOf(c) {                             // the hull a record will raise (world/water_hulls.js), null: no boat
    const m = c.model; if (!m) return null;
    let k = keys.get(m);
    if (k === undefined) {
      const MH = CBZ.marineHulls;
      k = MH && (m.body === "boat" || MH.get(m.detailStyle)) ? MH.styleFor(null, m) : null;
      if (!k || !CBZ.farBoatShapes[k]) k = null;
      if (MH) keys.set(m, k);
    }
    return k || null;
  }
  function hullOf(c) { const k = keyOf(c), r = k && CBZ.marineHulls.get(k); return r && r.spec && r.spec.loa || 0; }
  function shape(k) {
    const q = CBZ.farBoatShapes[k], s = atob(q[1]), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    const a = new Int16Array(b.buffer), n = a.length / 10, P = new Float32Array(n * 9), N = new Int8Array(n * 9), K = new Uint8Array(n * 9);
    for (let i = 0, o = 0; i < a.length; i += 10, o += 9) {
      for (let j = 0; j < 9; j++) P[o + j] = a[i + j] * q[0];
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = 127 / (Math.hypot(x, y, z) || 1), c = a[i + 9];
      for (let j = 0; j < 9; j += 3) {
        N[o + j] = x * l; N[o + j + 1] = y * l; N[o + j + 2] = z * l;
        for (let e = 0; e < 3; e++) { const v = (c >> (10 - 5 * e) & 31) / 31; K[o + j + e] = Math.round(v * v * 255); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3, true)); g.setAttribute("color", new THREE.BufferAttribute(K, 3, true));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  function material() {
    if (mat) return mat;
    mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    mat.name = "far-boats"; mat.userData.cbzInstanceBounded = true;
    mat.onBeforeCompile = function (s) {
      s.vertexShader = "attribute float aSoft;\nvarying float vSoft;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvSoft = aSoft;");
      s.fragmentShader = "varying float vSoft;\n" + CBZ.SIGHT_DITHER_GLSL + "\n" + s.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif ( vSoft < 0.999 && cbzDither( gl_FragCoord.xy ) >= vSoft ) discard;");
    };
    mat.customProgramCacheKey = function () { return "far-boats-1"; };
    return mat;
  }
  function pool(k, root, cap) {
    let p = pools.get(k);
    if (p && p.im.parent === root && p.cap >= cap) return p;
    const g = p ? p.im.geometry : shape(k);
    if (p) { if (p.im.parent) p.im.parent.remove(p.im); if (p.im.dispose) p.im.dispose(); }
    cap = Math.max(4, cap + 2, p ? p.cap : 0);
    g.setAttribute("aSoft", new THREE.InstancedBufferAttribute(new Float32Array(cap), 1)); g.attributes.aSoft.setUsage(THREE.DynamicDrawUsage);
    const im = new THREE.InstancedMesh(g, material(), cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.name = "boats far off: " + k; im.count = 0; im.visible = false;
    im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = im.receiveShadow = false; im.userData.dynamic = true; im.raycast = function () {};
    root.add(im);
    pools.set(k, p = { im: im, cap: cap, list: [] });
    return p;
  }
  /* THE SWELL IS SOLVED A HUNDRED AND FIFTY METRES ROUND HIM (world/water_buoyancy.js). Past that a hull keeps the pose it had,
     and one that never was nearer has none: it lay on the floor under the water. Out there it lies level on the still sea. */
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), AFLOAT = -0.12, ISLE_AFLOAT = -0.44;
  let afloat = AFLOAT, isles = false;
  function poseOf(c, G, V) {
    if (c._farK < 1 || Math.hypot(G.position.x - V.x, G.position.z - V.z) < 145 || !(CBZ.cityWaterAt && CBZ.cityWaterAt(G.position.x, G.position.z))) { G.updateMatrix(); return G.matrix.elements; }
    return _m.compose(_p.set(G.position.x, afloat, G.position.z), _q.setFromEuler(_e.set(0, G.rotation.y, 0)), _one).elements;
  }
  function tick(dt) {
    // (the Isles have a sea of their own, a third of a metre lower: the ferries, the freighters and the harbours' boats, world/isles_sea.js)
    const g = CBZ.game, isle = g && g.mode === "archipelago" && CBZ.islesSea && CBZ.islesSea.root || null, A = isle ? { root: isle } : CBZ.city && CBZ.city.arena, V = CBZ.sight && CBZ.sight(), L = CBZ.cityCars;
    if (isles !== !!isle) { isles = !!isle; listT = 0; boats = []; } afloat = isle ? ISLE_AFLOAT : AFLOAT;
    if (!A || !A.root || !V || !L || !g || (g.mode !== "city" && !isle)) { pools.forEach(function (p) { p.im.visible = false; }); return; }
    if ((listT -= dt) <= 0) { listT = 0.5; boats = isle ? L.filter(function (c) { return c._world === "archipelago" && keyOf(c); }) : L.filter(keyOf); }
    pools.forEach(function (p) { p.list.length = 0; });
    const reach = isle ? 11000 : V.airborne ? V.horizonReach || V.far : V.far, give = Math.min(0.1, dt || 0.016) / GIVE_S;
    for (let i = 0; i < boats.length; i++) {
      const c = boats[i], G = c.group;
      if (!G || !G.parent || c.dead || c.player) { c._farK = 0; continue; }
      const body = !!c._proxy || G.visible && !c._deferred;
      // (drawn himself: it dissolves off him; not drawn: it is there, whole)
      c._farK = body ? Math.max(0, (c._farK || 0) - give) : 1;
      if (!(c._farK > 0) || Math.hypot(G.position.x - V.x, G.position.y - V.y, G.position.z - V.z) > reach + hullOf(c) / 2 + 14) continue;
      const k = keyOf(c); let p = pools.get(k); if (!p) p = pool(k, A.root, 1);
      p.list.push(c);
    }
    pools.forEach(function (p, k) {
      const n = p.list.length;
      if (n && (p.cap < n || p.im.parent !== A.root)) { const l = p.list; p = pool(k, A.root, n); p.list = l; }
      const M = p.im.instanceMatrix, a = M.array, S = p.im.geometry.attributes.aSoft; let moved = false, soft = false;
      for (let i = 0; i < n; i++) {
        const c = p.list[i], G = c.group, e = poseOf(c, G, V), o = i * 16;
        for (let j = 0; j < 16; j++) { const v = Math.fround(e[j]); if (a[o + j] !== v) { a[o + j] = v; moved = true; } }
        const s = Math.fround(c._farK); if (S.array[i] !== s) { S.array[i] = s; soft = true; }
      }
      if (p.im.count !== n) { p.im.count = n; moved = soft = true; }
      if (moved) M.needsUpdate = true; if (soft) S.needsUpdate = true;
      p.im.visible = n > 0;
    });
  }
  CBZ.onAlways(999.56, tick);
  CBZ.farBoats = { keyOf: keyOf, loa: hullOf, tick: tick,
    stats: function () { const o = {}; pools.forEach(function (p, k) { if (p.im.visible) o[k] = p.im.count; }); return { boats: boats.length, drawn: o }; } };
})();
