/* ============================================================
   city/carinstances.js — PARKED CARS DRAW INSTANCED, NOT ONE BY ONE.

   WHY: a city car is ~22 draw calls (the per-material merge buckets, four
   wheels, the cabin, the baked shut doors). vehicles.js already hides
   parked cars past 150 m (the sleepers), but every settled parked car
   INSIDE that ring still paid its full ~22 draws, and a street has dozens
   of them. On the iPad that was most of the car half of the frame.

   WHAT (render-only, nothing about the car changes): a settled, sleepable
   parked car between PROXY_IN and the 150 m sleep ring is PROXIED. Its
   group is hidden and every mesh it was drawing becomes one instance in a
   shared THREE.InstancedMesh, one per (geometry, material, shadow flags,
   renderOrder, handedness). Same geometry objects, same material objects,
   same world matrices, so the picture is the same one the car drew itself.
   Cars of one style share the merged geometry (vehicles.js sharedMerge) and
   the fleet materials (playercars.js mats cache), so N parked cars of a
   style cost ~22 draws total instead of 22 x N.

   FAR TIER: past carlod.js's pixel-space switch a proxied car's meshes are
   drawn with their simplified twins (CBZ.carLod.lodOf: same materials, same
   attributes, geometric error < 1 px there) in their own pools; crossing the
   switch (with hysteresis) releases and re-acquires the car on the other
   tier. The captured real car is always at full detail (carLodRestore).

   PAINT is the one per-car material (recolorBody clones it per car). It is
   drawn through ONE shared paint material per paint signature (white base,
   identical clearcoat/env/roughness, emissive k*white) with instanceColor =
   the car's own paint colour, read off the car's live paint material at
   proxy time, so resprays and liveries are honoured. r128 multiplies the
   diffuse by instanceColor (fragment USE_COLOR -> diffuseColor.rgb *= vColor);
   one onBeforeCompile line multiplies the emissive by it too, so the paint's
   3% colour lift (recolorBody: emissive = colour x 0.03) stays exact. A paint
   that does not fit that shape (vertex colours, emissive not a multiple of
   its colour) keeps its own material in its own pool: still exact, just not
   shared.

   LIFECYCLE: a car is AWAKE (drawn itself), PROXIED (here) or ASLEEP
   (vehicles.js, hidden). vehicles.js's parked branch calls acquire(); the
   car then skips both per-car passes exactly like a sleeper. Every existing
   wake hook (CBZ.cityWakeCar: damage, fire, tyres, enter, carjack, hold,
   scrap, door pose, crash deform) releases a proxy. On top of that, the
   LAST runner before the draw (always 999.5) validates every proxy every
   frame: moved, heading/attitude changed, became unsleepable (car.ai set,
   wreck timer, driver, fire...), shown by someone else, removed from the
   graph, any source mesh's material/geometry/visibility swapped (brake
   lamps, door split, frost, a dent's copy-on-write), paint colour changed,
   children added (an occupant), too close, too far (-> sleep). So a proxy
   can never show a stale car, and a car is never drawn twice or zero times.

   CULLING: r128 culls an InstancedMesh as ONE object against its geometry's
   bounding sphere at the mesh's own transform, which for a pool spread over
   a 300 m ring is meaningless (and the geometry is shared with the real
   cars, so its sphere cannot be touched). Pools are frustumCulled=false and
   culled HERE per car instead: each proxy carries a world sphere that bounds
   all its meshes, tested against the camera's side and near planes each
   frame; a pool only rewrites (compacts) its instance buffer when one of
   its cars crosses in or out of view. Top/bottom/far planes are skipped on
   purpose (a street-level view never loses a car to them, and the ocean
   mirror sees just above/below the screen). city/cctv.js calls
   CBZ.carInstanceFullDraw() before its feed render so a monitor looking
   the other way still sees every proxied car.

   ZERO per-frame allocation: pools grow in doubling chunks, entries/records
   are recycled, released members are swap-removed, and instance buffers are
   uploaded only when a pool actually changed. New pools (each a new shader
   variant the first time it draws) are rate-limited per frame so the
   first proxy wave never compiles a dozen programs in one frame.

   Audit: CBZ.carInstanceAudit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // enter past 26 m, back to the real car inside 22 m (hysteresis). On a phone's sheet (below) it is the car to a fifth of a
  // millimetre, and a kerb of parked cars is forty draws apiece as themselves: from 14 m, and itself again at 11
  const NEARER = CBZ.deviceClass === "phone" && !(CBZ.CONFIG && (CBZ.CONFIG.CAR_SHEET === false || CBZ.CONFIG.CAR_SHEET === "0"));
  const PROXY_IN = NEARER ? 14 : 16, PROXY_OUT = NEARER ? 11 : 13;
  const PROXY_IN2 = PROXY_IN * PROXY_IN, PROXY_OUT2 = PROXY_OUT * PROXY_OUT;
  // == vehicles.js's sleep ring (the fog + 30 m, never under 150 m): the
  // pools draw a parked car all the way out to where the fog hides it
  function sleepD2() { return CBZ.carSleepD2 ? CBZ.carSleepD2() : 150 * 150; }
  // a MOVING car's ring (vehicles.js CBZ.carMoverD2: out to the fog, capped
  // per device; never nearer than the parked ring)
  const bodyOf = (c) => (CBZ.carBodyD2 ? CBZ.carBodyD2(c) : 1e12);
  function moverD2() { return CBZ.carMoverD2 ? CBZ.carMoverD2() : sleepD2(); }
  const CHUNK = 16;                             // first pool capacity; doubles on demand
  const NEW_SHADERS_PER_FRAME = 3;              // NEW shader-variant compiles spread over frames (avoids getProgramParameter stalls)
  const NEW_POOLS_PER_FRAME = 48;               // geometry-only pools reusing an already-warmed shader (buffer alloc is <0.05 ms)
  const CULL_PAD = 1.0;                         // m of slack on every car sphere test

  const pools = new Map();                      // key -> pool
  const poolList = [];                          // same pools, iterable without allocation
  const warmedShaders = new Set();              // shader-variant keys already compiled on the GPU
  const proxies = [];                           // live proxy records
  const freeRecs = [], freeEntries = [];
  const paintMats = new Map();                  // paint signature -> { mat, refs }
  const safeHook = new WeakMap();               // material -> onBeforeCompile is instancing-safe
  let newPoolsThisFrame = 0, newShadersThisFrame = 0, frame = 0, fullDraw = false, lastMode = null;
  const _found = [];                            // acquire scratch: meshes
  const _keys = [];                             // acquire scratch: pool keys
  const _sigs = [];                             // acquire scratch: paint signature or null
  const _negs = [];                             // acquire scratch: mirrored (negative determinant)
  const _geos = [];                             // acquire scratch: the geometry each mesh is drawn with (full or LOD)
  const NOOP_RENDER = THREE.Object3D.prototype.onBeforeRender;
  function noRaycast() {}
  const WARM = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1e4, 0, 1]);

  let _v = null, _v2 = null, _fr = null, _pm = null, _sph = null;
  function scratch() {
    if (_v) return true;
    if (!THREE.Vector3 || !THREE.Frustum || !THREE.Matrix4) return false;
    _v = new THREE.Vector3(); _v2 = new THREE.Vector3();
    _fr = new THREE.Frustum(); _pm = new THREE.Matrix4();
    return true;
  }
  function ready() {
    return !!(THREE.InstancedMesh && THREE.InstancedBufferAttribute && CBZ.scene && scratch());
  }

  /* ---- what may be drawn instanced ------------------------------------ */
  // An onBeforeCompile that reads modelMatrix (weather's surface coat, the
  // world detail shader) would see the POOL's matrix, not the car's.
  function hookSafe(m) {
    let ok = safeHook.get(m);
    if (ok !== undefined) return ok;
    ok = !(m.userData && m.userData._cbzCoat);
    if (ok && m.onBeforeCompile) ok = String(m.onBeforeCompile).indexOf("modelMatrix") < 0;
    safeHook.set(m, ok);
    return ok;
  }
  function matOk(m) {
    return !!m && !m.isShaderMaterial && !m.isRawShaderMaterial && hookSafe(m);
  }
  function isPaint(m) { return !!(m && (m._bodyPaint || m._playerCarOwned)); }

  // Walk the car exactly as projectObject would: an invisible node hides its
  // subtree. Returns false for anything this module cannot reproduce.
  let _mover = false;                           // collect() for a MOVING car (acquire(c, true))
  let _cabOff = false, _cabSeen = false;        // this acquire takes the light cabin, not the whole one (playercars.js CBZ.cabinFar)
  // does this car show its whole cabin at d2, as it did (was) or did not?
  function cabWhole(c, d2, was) { const CF = CBZ.cabinFar, v = c.group.userData && c.group.userData.carVisual; return !!(CF && v && v.userData._cabinBuilt) && CF.whole(d2, was, CBZ.camera); }
  const _hid = [];                              // acquire scratch: nodes that were hidden (a dark lightbar, a parked door)
  // the seated blob (vehicles.js occGeo/occMat: one shared merged body per
  // variant, one shared material): a plain leaf mesh, poolable like any part
  function seatBlob(o) {
    return o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.children.length && o.onBeforeRender === NOOP_RENDER;
  }
  /* A PART WITH NOT ONE CORNER is nothing to see and nothing to pool: it was a draw of its
     own, and the packed drawing could not say how big it is (r45, towns, 2026-12-22). Who
     makes it is written down once a kind: CBZ.carBare, "part < parents, car". */
  const bareSaid = CBZ.carBare = [];
  function noteBare(o) {
    if (bareSaid.length >= 24) return;
    const chain = []; let q = o, car = ""; for (; q && chain.length < 6; q = q.parent) { chain.push(q.name || q.type); const u = q.userData; if (u) { if (u.carStyle || u.style || u.playerCarStyle) car = u.carStyle || u.style || u.playerCarStyle; for (const k in u) if (/^(cut|hood|lid|door|glass|plate|engineBay|vcMerge|noSeal|carGlass|_cbzCarGlass)/.test(k)) chain[chain.length - 1] += "." + k; } }
    const g = o.geometry, line = chain.join(" < ") + ", car " + (car || (_car && _car.model && (_car.model.name || _car.model.body)) || "?") + (_car && _car._crash ? ", crashed" : "") + (_car && _car.dead ? ", a wreck" : "") + ", " + (g.name || g.type) + (g._shared ? ", shared" : "") + (g.boundingSphere ? ", ball " + (+g.boundingSphere.radius).toFixed(2) : "");
    if (bareSaid.indexOf(line) < 0) { bareSaid.push(line); console.warn("[cars] a part with no corners: " + line); }
  }
  let _car = null;                              // (the car acquire() is looking at)
  function kids(o) { const ch = o.children; for (let i = 0; i < ch.length; i++) if (!collect(ch[i])) return false; return true; }
  function collect(o) {
    // HIDDEN IS A STATE TOO. A node that is off now (a dark lightbar, a
    // headlamp cone, a promoted seat's blob) is remembered, and the proxy
    // is dropped the frame it comes on, so the pools never draw a car
    // missing something its real self would show.
    if (o.visible === false) { _hid.push(o); return true; }
    // a seated body. A MOVING car draws its seat blobs through the pools like
    // any other part (the driver stays behind the glass at every distance);
    // anything else seated (a promoted rig) is not this module's to draw:
    // acquire() refuses a near mover that has one, a far one leaves it out.
    if (o.userData && o.userData.occupant) {
      if (!_mover) { if (o.isMesh) return false; }
      else if (!seatBlob(o)) return true;
    }
    if (o.isMesh) {
      if (o.isSkinnedMesh || o.isInstancedMesh) return false;
      if (o.onBeforeRender !== NOOP_RENDER) return false;
      const geo = o.geometry;
      if (!geo || !geo.isBufferGeometry || !geo.attributes.position) return false;
      if (!geo.attributes.position.count) { noteBare(o); return kids(o); }
      if (geo._cbzFar) { _cabSeen = true; if (!!geo._cbzFar.lite !== _cabOff) return true; }   // one cabin of the two
      if (geo.morphAttributes && geo.morphAttributes.position && geo.morphAttributes.position.length) return false;
      const m = o.material;
      if (Array.isArray(m)) {
        for (let i = 0; i < m.length; i++) if (!matOk(m[i]) || isPaint(m[i])) return false;
      } else {
        if (!matOk(m)) return false;
        if (m.visible === false) return true;                         // r128 never draws it
      }
      _found.push(o);
    } else if (o.isPoints || o.isLine || o.isSprite || o.isLOD) return false;   // (a yacht's rooms are made and dropped as he moves about her: world/cabinkit.js)
    return kids(o);
  }

  /* ---- the shared paint --------------------------------------------------
     Signature = every property that shapes the paint except its colour. */
  function uuidOf(t) { return t ? t.uuid : "-"; }
  function emissiveK(m) {
    if (!m.emissive) return 0;
    const c = m.color, e = m.emissive, cs = c.r + c.g + c.b;
    if (cs <= 1e-6) return (e.r + e.g + e.b) <= 1e-6 ? 0 : -1;
    const k = (e.r + e.g + e.b) / cs;
    if (Math.abs(e.r - k * c.r) > 1e-4 || Math.abs(e.g - k * c.g) > 1e-4 || Math.abs(e.b - k * c.b) > 1e-4) return -1;
    return k;
  }
  function paintSig(m, k) {
    return [m.type, m.side, m.flatShading ? 1 : 0, m.transparent ? 1 : 0, m.opacity, m.depthWrite ? 1 : 0,
      m.depthTest ? 1 : 0, m.blending, m.alphaTest, m.fog ? 1 : 0, m.wireframe ? 1 : 0,
      m.polygonOffset ? m.polygonOffsetFactor + "/" + m.polygonOffsetUnits : 0,
      m.roughness, m.metalness, m.clearcoat, m.clearcoatRoughness, m.reflectivity, m.envMapIntensity,
      m.emissiveIntensity, m.transmission, m.sheen ? 1 : 0, Math.round(k * 1e5),
      uuidOf(m.map), uuidOf(m.envMap), uuidOf(m.normalMap), uuidOf(m.roughnessMap), uuidOf(m.metalnessMap),
      uuidOf(m.clearcoatMap), uuidOf(m.clearcoatNormalMap), uuidOf(m.clearcoatRoughnessMap), uuidOf(m.aoMap),
      uuidOf(m.emissiveMap), uuidOf(m.alphaMap), uuidOf(m.bumpMap), uuidOf(m.lightMap),
      m.onBeforeCompile ? String(m.onBeforeCompile).length : 0,
      // the flake and the pearl (city/carfx.js), in eighths: without them a plain blue car wore the yellow sheen of the first one drawn
      m._flakeU ? m._flakeU.value : 0, m._pearlU && m._pearlU.value.w > 0 ? m._pearlU.value.toArray().map(function (v) { return Math.round(v * 8); }).join("/") : 0].join(",");
  }
  function paintEmissive(sh) {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n\ttotalEmissiveRadiance *= vColor.rgb;\n#endif");
  }
  // null = this paint cannot be shared (it keeps its own material)
  function paintKey(m) {
    if (!m.color || m.vertexColors) return null;
    const k = emissiveK(m);
    if (k < 0) return null;
    return "P" + paintSig(m, k);
  }
  function paintShared(sig, src) {
    let rec = paintMats.get(sig);
    if (rec) return rec;
    const k = emissiveK(src);
    const mat = src.clone();
    mat.color.setRGB(1, 1, 1);
    if (mat.emissive) mat.emissive.setRGB(k, k, k);
    const prev = src.onBeforeCompile && src.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? src.onBeforeCompile : null;
    mat.onBeforeCompile = prev ? function (sh, r) { prev.call(this, sh, r); paintEmissive(sh); } : paintEmissive;
    const prevKey = prev ? String(prev) : "";
    mat.customProgramCacheKey = function () { return "cbzCarInstPaint|" + prevKey; };
    mat._shared = true; mat._bodyPaint = false; mat._carInstancePaint = true;
    mat.name = "car-instance-paint";
    rec = { mat: mat, refs: 0 };
    paintMats.set(sig, rec);
    return rec;
  }

  /* WARM THE POOL PROGRAMS BEFORE THE FIRST POOL (core/fxwarm.js, idle
     after boot): every material of every built car body, as the instanced
     program a pool draws it with (paint as the shared white-painted
     instance-coloured variant). A pool born on the frame a car comes into
     view then links nothing. Stand-ins only: count 0, never added anywhere. */
  CBZ.carInstancesWarmObjects = function () {
    const out = [], seenM = new Set(), seenMat = new Set();
    const T = CBZ.cityCarTemplates ? CBZ.cityCarTemplates() : [];
    for (let i = 0; i < T.length; i++) {
      if (!T[i]) continue;
      T[i].traverse(function (o) {
        if (!o.isMesh || o.isInstancedMesh || !o.geometry || Array.isArray(o.material) || !o.material) return;
        let m = o.material, colored = false, sig = null;
        if (isPaint(m) && (sig = paintKey(m))) { m = paintShared(sig, m).mat; colored = true; }
        else if (!sheetOn()) m = instTwin(m);
        if (seenM.has(m)) return; seenM.add(m);
        if (sheetOn()) {
          const k = colored ? "" : classOf(m);
          const mat = k ? classMat(k) : m;
          const mk = (colored || !!k ? "1|" : "0|") + mat.uuid;
          if (seenMat.has(mk)) return;
          seenMat.add(mk);
          const sm = sheetMesh({ mat: mat, colored: colored || !!k, cast: true }, 3);
          sm.castShadow = true;
          sm.receiveShadow = true;
          out.push(sm);
          return;
        }
        const im = new THREE.InstancedMesh(o.geometry, m, 1);
        if (colored) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
        im.count = 0;
        out.push(im);
      });
    }
    if (sheetOn()) {
      CLASS.forEach(function (c, k) {
        const mat = classMat(k);
        const mk = "1|" + mat.uuid;
        if (seenMat.has(mk)) return;
        seenMat.add(mk);
        const sm = sheetMesh({ mat: mat, colored: true, cast: true }, 3);
        sm.castShadow = true;
        sm.receiveShadow = true;
        out.push(sm);
      });
    }
    return out;
  };

  /* ---- ONE DRAW A MATERIAL (a phone) -----------------------------------------
     A pool a shape and a material was 49 draws for four cars in one street (looks/r102): four kinds of car, a dozen
     materials each. The materials are the fleet's own and mostly the same; what differs is the shape. So on a phone a pool is
     a MATERIAL, and every car's piece in it, of whatever shape, is one piece of one draw.
       SHAPES  every shape once in a texture, a corner a texel of 128 bits: where it is (14 bits a way, half a millimetre on a
               car), which way it looks (22), its colour (24), and its place in the picture, or its own light and gloss.
       PLACES  every piece six texels: the car's matrix, its paint, light and gloss, where its shape begins. A car that drives
               writes only these.
       INDEX   what is drawn: place << 17 | corner. The shader has no other input than that number (gl_VertexID), so nothing is
               copied for a second car of a kind, and corners are shared as in any mesh. Written again when a car comes into
               the pool or the picture, or leaves it.
     The material is the very one the car wears (twin(): an object that reads through to it, with one more step in its vertex
     shader), so what is changed on it, lamps by night, brakes, a tier, a tint, is seen here in the same picture.
     And what differs only in its colour, gloss, metal or own light is not even another material: chrome, trim, grille, rubber,
     badges and lamps are one pool (two: Lambert and Standard), and carry those numbers in their place (CLASS). They are read
     off the car's own material every frame, so a lamp that is lit is lit here.
     Who does not fit (a list of materials, corners with more to them than this) goes the old way, and so do a tablet and a
     desk. ?cfg_CAR_SHEET=0: all of them. */
  const SHEET_V = 17, ROW = 2048, PLACE_W = 384, WEIGH = 9000;      // bits of a corner's number; texels a row; places: 64 a row of six; corners taken in a frame
  const AT = { u: { value: null }, d: null, end: 0, holes: [], of: new WeakMap(), all: new Set(), took: 0 }, ST = { u: { value: null }, d: null, free: [], end: 1, dMin: 1e9, dMax: -1 };      // (place 0: nowhere)
  const sheetOn = function () { return !(CBZ.CONFIG && (CBZ.CONFIG.CAR_SHEET === false || CBZ.CONFIG.CAR_SHEET === "0")) && !!THREE.RGBAIntegerFormat && !(CBZ.renderer && CBZ.renderer.isWebGPURenderer) && !!(CBZ.renderer && CBZ.renderer.capabilities && CBZ.renderer.capabilities.isWebGL2 || CBZ.deviceClass === "phone"); };
  function sheetTex(d, w, whole) {
    const t = whole ? new THREE.DataTexture(d, w, d.length / 4 / w, THREE.RGBAIntegerFormat, THREE.UnsignedIntType) : new THREE.DataTexture(d, w, d.length / 4 / w, THREE.RGBAFormat, THREE.FloatType);
    if (whole) t.internalFormat = "RGBA32UI"; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; t._cbzNew = true; t.onUpdate = function () { t._cbzNew = false; }; return t;
  }
  // room for more rows: the old picture goes, a larger one with all of it is sent
  function sheetGrow(S, w, rows, whole) {
    const d = new (whole ? Uint32Array : Float32Array)(w * rows * 4); if (S.d) d.set(S.d); if (S.u.value) S.u.value.dispose(); S.d = d; S.u.value = sheetTex(d, w, whole);
  }
  function sheetSent(S, w, from, n) {      // texels from.. on have changed: row by row, as three sends them
    const t = S.u.value; if (t.updateRanges.length > 64 + 2 * t.image.height) { t.clearUpdateRanges(); t._cbzNew = true; }      // (nobody has looked for long: whole, next time)
    if (!t._cbzNew) for (let a = from, end = from + n; a < end;) { const b = Math.min(end, (Math.floor(a / w) + 1) * w); t.addUpdateRange(a * 4, (b - a) * 4); a = b; } t.needsUpdate = true;
  }
  const MAPS = ["map", "roughnessMap", "metalnessMap", "normalMap", "emissiveMap", "alphaMap", "aoMap", "bumpMap", "lightMap", "clearcoatMap", "clearcoatNormalMap", "clearcoatRoughnessMap", "specularMap"];
  const wearsPicture = function (m) { if (m.userData.cabinCodes) return true; for (let i = 0; i < MAPS.length; i++) if (m[MAPS[i]]) return true; return false; };
  const FITS = { position: 1, normal: 1, uv: 1, uv1: 1, uv2: 1, color: 1, cbzEmis: 1, cbzSurf: 1 };
  /* WHAT A SHAPE IS NOW. A car's own panel (not _shared: city/crashdeform.js) is written into dent after dent and stays the same
     object, so the object alone does not say what stands in the texture. A number that only ever grows: a new array has a higher
     id than the one before it, a written one a higher version. What all cars of a kind share is never written into: 0. */
  function stampOf(g) {
    if (g._shared) return 0; let v = 0; const A = g.attributes, add = function (a) { v += a.isInterleavedBufferAttribute ? a.data.version : a.id * 1048576 + a.version; };
    for (const k in A) add(A[k]); if (g.index) add(g.index); return v;
  }
  /* ROOM FOR n CORNERS: a hole somebody left, or the end; more rows when the end is reached, once those that no car has worn for
     half a minute have made room (a street put away behind him takes its shapes with it and says nothing). -1: none, and every
     shape in it is worn: the car goes on drawing itself. */
  const ROWS = 1024;
  function shapeHole(n) { const H = AT.holes; for (let i = 0; i < H.length; i++) if (H[i][1] >= n) { const at = H[i][0]; H[i][0] += n; if (!(H[i][1] -= n)) H.splice(i, 1); return at; } return -1; }
  function shapeBack(at, n) {      // (holes stand in order, and two that touch are one)
    const H = AT.holes; let i = 0; while (i < H.length && H[i][0] < at) i++; H.splice(i, 0, [at, n]);
    if (i + 1 < H.length && H[i][0] + H[i][1] === H[i + 1][0]) { H[i][1] += H[i + 1][1]; H.splice(i + 1, 1); } if (i && H[i - 1][0] + H[i - 1][1] === H[i][0]) { H[i - 1][1] += H[i][1]; H.splice(i, 1); }
    const l = H[H.length - 1]; if (l[0] + l[1] === AT.end) { AT.end = l[0]; H.pop(); }
  }
  function shapeSweep(rest) { AT.all.forEach(function (s) { if (s.used || frame - s.last < rest) return; AT.all.delete(s); s.r[s.k] = undefined; if (s.r.body) protoGeoCache.delete(s.r.body); shapeBack(s.at, s.n); }); }
  function shapeRoom(n) {
    let at = shapeHole(n); const have = function () { return AT.d ? AT.d.length / 4 : 0; };
    if (at < 0 && AT.end + n > have()) { shapeSweep(1800); at = shapeHole(n); if (at < 0 && have() >= 128 * ROW) { shapeSweep(240); at = shapeHole(n); } if (at < 0 && AT.end + n > ROWS * ROW) { shapeSweep(60); at = shapeHole(n); if (at < 0 && AT.end + n > ROWS * ROW) return -1; } }
    if (at >= 0) return at; at = AT.end; AT.end += n; if (AT.end > have()) sheetGrow(AT, ROW, Math.min(ROWS, Math.max(32, Math.ceil(Math.max(have() / ROW * 1.25, AT.end / ROW) / 8) * 8)), true); return at;
  }
  /* a shape's place in the texture: { at, scale, idx }. null: it does not fit. undefined: not in this frame, too many already */
  function shapeOf(geo, pic) {
    let r = AT.of.get(geo); const k = pic && !geo._cbzMerged ? "pic" : "own"; if (r && r.v !== stampOf(geo)) { shapeLeave(geo, r); r = undefined; } if (r && r[k] !== undefined) { if (r[k]) r[k].last = frame; return r[k]; }
    if (geo._cbzMerged && !geo.attributes.position) { protoGeoCache.delete(geo._cbzMerged); return undefined; }      // (its corners were here alone and have made room: the body is made again)
    const A = geo.attributes, n = A.position ? A.position.count : 0; let ok = n > 0 && n < 1 << SHEET_V && !!CBZ.attrNumbers; for (const a in A) if (!FITS[a]) ok = false;
    if (ok && AT.took && AT.took + n > WEIGH) return undefined;
    if (!r) { AT.of.set(geo, r = { v: 0, body: geo._cbzMerged || null }); geo.addEventListener("dispose", shapeGone); }
    if (ok && CBZ.geoExpandAll && [A.position, A.normal, A.uv, A.color, A.cbzEmis, A.cbzSurf, geo.index].some(function (a) { return a && !a.array && !(a.data && a.data.array); })) CBZ.geoExpandAll(geo);
    r.v = stampOf(geo); const NO = CBZ.attrNumbers, read = function (a) { return a ? NO(a) : null; }, P = ok && read(A.position), X = geo.index ? geo.index.array : null; if (!P || !P.a || geo.index && !X) return (r[k] = null);
    const N = read(A.normal), C = read(A.color), T = pic ? read(A.uv) : null, E = pic ? null : read(A.cbzEmis), G = pic ? null : read(A.cbzSurf), get = function (q, i, c) { return Math.max(q.a[i * q.s + q.o + c] / q.k, q.lo); };
    AT.took += n; let R = 1e-6, hue = 1;      // (a cabin's tones go over one)
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const v = Math.abs(get(P, i, c)); if (v > R) R = v; if (C) { const h = get(C, i, c); if (h > hue) hue = h; } }
    const at = shapeRoom(n); if (at < 0) return undefined;
    const d = AT.d, scale = R / 8191, byte = function (v) { return v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0; }, half = THREE.DataUtils.toHalfFloat, glow = function (v) { return byte(Math.sqrt(Math.max(0, v) / 4)); };      // (a lamp's light may be over one, a badge's a hundredth)
    for (let i = 0, o = at * 4; i < n; i++, o += 4) {
      const x = Math.round(get(P, i, 0) / scale) + 8191, y = Math.round(get(P, i, 1) / scale) + 8191, z = Math.round(get(P, i, 2) / scale) + 8191;
      let a = 0, b = 1, c = 0; if (N) { a = get(N, i, 0); b = get(N, i, 1); c = get(N, i, 2); } const l = Math.abs(a) + Math.abs(b) + Math.abs(c) || 1; a /= l; b /= l; if (c < 0) { const a0 = a; a = (1 - Math.abs(b)) * (a0 >= 0 ? 1 : -1); b = (1 - Math.abs(a0)) * (b >= 0 ? 1 : -1); }
      d[o] = x | y << 14 | (z & 15) << 28; d[o + 1] = z >> 4 | Math.round((a + 1) * 1023.5) << 10 | Math.round((b + 1) * 1023.5) << 21;
      d[o + 2] = (C ? byte(get(C, i, 0) / hue) | byte(get(C, i, 1) / hue) << 8 | byte(get(C, i, 2) / hue) << 16 : 0xffffff) | (G ? byte(get(G, i, 0)) << 24 : 0);
      d[o + 3] = T ? half(get(T, i, 0)) | half(get(T, i, 1)) << 16 : (E ? glow(get(E, i, 0)) | glow(get(E, i, 1)) << 8 | glow(get(E, i, 2)) << 16 : 0) | (G ? byte(get(G, i, 1)) << 24 : 0);
    }
    sheetSent(AT, ROW, at, n);
    if (!r.idx) { r.idx = n < 65536 ? new Uint16Array(X || n) : new Uint32Array(X || n); if (!X) for (let i = 0; i < n; i++) r.idx[i] = i; }
    if (geo._cbzMerged) { for (const a of Object.keys(A)) geo.deleteAttribute(a); geo.setIndex(null); }      // (made for this alone: nobody else reads it)
    const s = r[k] = { at: at, n: n, scale: scale, hue: hue, idx: r.idx, used: 0, gone: false, last: frame, r: r, k: k }; AT.all.add(s); return s;
  }
  // (a shape put away, by the streamer or for good, or written into since: its place is free once no car wears it)
  function shapeLeave(geo, r) { AT.of.delete(geo); geo.removeEventListener("dispose", shapeGone); for (const k of ["pic", "own"]) if (r[k]) { r[k].gone = true; shapeFree(r[k]); } }
  function shapeGone(e) { const r = AT.of.get(e.target); if (r) shapeLeave(e.target, r); }
  const shapeFree = function (s) { if (s.gone && !s.used) { s.gone = false; AT.all.delete(s); shapeBack(s.at, s.n); } };
  const PULL = "int cbzI = gl_VertexID, cbzRow = cbzI >> " + SHEET_V + "; ivec2 cbzA = ivec2( ( cbzRow & 63 ) * 6, cbzRow >> 6 );\n" +
    "vec4 cbz0 = texelFetch( cbzPlaces, cbzA, 0 ), cbz1 = texelFetch( cbzPlaces, cbzA + ivec2( 1, 0 ), 0 ), cbz2 = texelFetch( cbzPlaces, cbzA + ivec2( 2, 0 ), 0 ), cbz3 = texelFetch( cbzPlaces, cbzA + ivec2( 3, 0 ), 0 ), cbz4 = texelFetch( cbzPlaces, cbzA + ivec2( 4, 0 ), 0 ), cbz5 = texelFetch( cbzPlaces, cbzA + ivec2( 5, 0 ), 0 );\n" +
    "cbzM = mat4( cbz0.x, cbz1.x, cbz2.x, 0.0, cbz0.y, cbz1.y, cbz2.y, 0.0, cbz0.z, cbz1.z, cbz2.z, 0.0, cbz0.w, cbz1.w, cbz2.w, 1.0 ); cbzH = cbz3.rgb;\n" +
    "int cbzV = int( cbz3.w + 0.5 ) + ( cbzI & " + ((1 << SHEET_V) - 1) + " ); uvec4 cbzQ = texelFetch( cbzShapes, ivec2( cbzV & " + (ROW - 1) + ", cbzV >> 11 ), 0 );\n" +
    "cbzP = ( vec3( float( cbzQ.x & 16383u ), float( ( cbzQ.x >> 14 ) & 16383u ), float( ( cbzQ.x >> 28 ) | ( ( cbzQ.y & 1023u ) << 4 ) ) ) - 8191.0 ) * cbz4.x;\n" +
    "vec2 cbzO = vec2( float( ( cbzQ.y >> 10 ) & 2047u ), float( cbzQ.y >> 21 ) ) / 1023.5 - 1.0; cbzN = vec3( cbzO, 1.0 - abs( cbzO.x ) - abs( cbzO.y ) ); float cbzF = max( - cbzN.z, 0.0 );\n" +
    "cbzN.x += cbzN.x >= 0.0 ? - cbzF : cbzF; cbzN.y += cbzN.y >= 0.0 ? - cbzF : cbzF; cbzN = normalize( cbzN ); cbzC = vec3( float( cbzQ.z & 255u ), float( ( cbzQ.z >> 8 ) & 255u ), float( ( cbzQ.z >> 16 ) & 255u ) ) / 255.0; cbzC = cbz5.w < 0.5 ? vec3( 1.0 ) : cbzC * cbz5.w; cbzT = unpackHalf2x16( cbzQ.w );\n" +
    "cbzE = vec3( float( cbzQ.w & 255u ), float( ( cbzQ.w >> 8 ) & 255u ), float( ( cbzQ.w >> 16 ) & 255u ) ) / 255.0; cbzG = vec2( float( cbzQ.z >> 24 ), float( cbzQ.w >> 24 ) ) / 255.0;\n";
  /* THE CLASS OF WHAT IS PLAIN: "" when it is not. Its shader takes colour, light, gloss, metal and how strongly it mirrors the sky
     from the place, and a corner's own on top (vehicles.js cbzEmis, the merged far body's cbzSurf). */
  const HOOKLESS = THREE.Material.prototype.onBeforeCompile, CLASS = new Map();
  function classOf(m) {
    const std = m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial; if (!std && !m.isMeshLambertMaterial) return "";
    if (m.transparent || m.opacity !== 1 || m.side !== THREE.FrontSide || m.alphaTest > 0 || !m.depthWrite || !m.depthTest || m.blending !== THREE.NormalBlending || m.flatShading || m.polygonOffset || !m.fog || !m.toneMapped || m.wireframe || !m.visible || !m.colorWrite || m.alphaHash || wearsPicture(m) || !std && m.envMap) return "";
    let h = m.onBeforeCompile === HOOKLESS ? null : m._cbzTrimHooks ? m._cbzTrimHooks.filter(function (f) { return !/cbzEmis/.test(f); }) : m._cbzVcMerge ? null : [m.onBeforeCompile];
    if (h && !h.length) h = null; if (h && (h.length > 1 || !("envMap" in m) || !/cbzEnvK/.test(h[0]))) return "";
    // (the people in a car wear the look of people, world/materials.js: without it every driver was drawn pale. Any other word: not plain)
    let look = false; if (m.defines) for (const w in m.defines) if (w === "CBZ_LOOK") look = true; else if (w !== "STANDARD") return "";
    const k = "P|" + (std ? "S" + (m.envMap ? m.envMap.uuid : "") + (h ? "|e" : "") : "L") + (look ? "|look" : ""); if (!CLASS.has(k)) CLASS.set(k, { std: std, env: std ? m.envMap : null, hook: h && h[0], look: look, mat: null }); return k;
  }
  function classMat(k) {
    const c = CLASS.get(k); if (c.mat) return c.mat; const m = c.mat = c.std ? new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 1, envMap: c.env || null }) : new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    if (c.look) { m.defines = Object.assign({}, m.defines, { CBZ_LOOK: "" }); m._cbzLook = true; }
    m.name = "cars, " + (c.std ? "metal and gloss" : "plain"); m._shared = true;
    m.onBeforeCompile = function (sh, r) {
      if (c.hook) c.hook.call(m, sh, r);
      sh.vertexShader = "varying vec3 vCbzE;\nvarying vec3 vCbzK;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvCbzE = cbz4.yzw + cbzE * cbzE * 4.0; vCbzK = cbzG.x + cbzG.y > 0.0 ? vec3( cbzG, cbz5.z ) : cbz5.xyz;");
      sh.fragmentShader = "varying vec3 vCbzE;\nvarying vec3 vCbzK;\n" + sh.fragmentShader.replace("#include <envmap_physical_pars_fragment>", THREE.ShaderChunk.envmap_physical_pars_fragment).replace(/\* envMapIntensity/g, "* vCbzK.z")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vCbzK.x;").replace("#include <metalnessmap_fragment>", "float metalnessFactor = vCbzK.y;").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = vCbzE;");
    };
    m.customProgramCacheKey = function () { return "cbz-cars-" + (c.std ? "s" : "l") + (c.hook ? "e" : ""); }; return m;
  }
  // what of its material goes with a place (its colour stands in cr, cg, cb)
  function plainNow(e) {
    const m = e.mat, c = m.color, q = m.emissive, i = m.emissiveIntensity, own = m._cbzVcMerge || m._cbzTrimHooks, er = own ? 0 : q.r * i, eg = own ? 0 : q.g * i, eb = own ? 0 : q.b * i, ro = m.roughness == null ? 1 : m.roughness, me = m.metalness || 0, en = m.envMapIntensity == null ? 1 : m.envMapIntensity;
    if (c.r === e.cr && c.g === e.cg && c.b === e.cb && er === e.er && eg === e.eg && eb === e.eb && ro === e.ro && me === e.me && en === e.en) return false;
    e.cr = c.r; e.cg = c.g; e.cb = c.b; e.er = er; e.eg = eg; e.eb = eb; e.ro = ro; e.me = me; e.en = en; return true;
  }
  function pull(sh, colored) {
    sh.uniforms.cbzShapes = AT.u; sh.uniforms.cbzPlaces = ST.u; let v = sh.vertexShader, more = "";
    if (/attribute\s+vec3\s+cbzEmis\s*;/.test(v)) { v = v.replace(/attribute\s+vec3\s+cbzEmis\s*;/, "vec3 cbzEmis;"); more += "cbzEmis = cbzE * cbzE * 4.0;\n"; }
    if (/attribute\s+vec2\s+cbzSurf\s*;/.test(v)) { v = v.replace(/attribute\s+vec2\s+cbzSurf\s*;/, "vec2 cbzSurf;"); more += "cbzSurf = cbzG;\n"; }
    sh.vertexShader = "uniform highp usampler2D cbzShapes;\nuniform highp sampler2D cbzPlaces;\n#define USE_INSTANCING\n" + (colored ? "#define USE_INSTANCING_COLOR\n" : "") +
      "vec3 cbzP; vec3 cbzN; vec3 cbzC; vec3 cbzH; vec3 cbzE; vec2 cbzG; vec2 cbzT; mat4 cbzM;\n#define position cbzP\n#define normal cbzN\n#define color cbzC\n#define uv cbzT\n#define uv1 cbzT\n#define uv2 cbzT\n#define instanceMatrix cbzM\n#define instanceColor cbzH\n" +
      v.replace("void main() {", "void main() {\n" + PULL + more);
    if (colored) sh.fragmentShader = "#ifndef USE_COLOR\n#define USE_COLOR\n#endif\n" + sh.fragmentShader;
  }
  // lightweight non-sheet twin so InstancedMesh pools never share a Three.js
  // properties.get(mat) slot with live non-instanced car Meshes (avoids per-draw
  // isInstancedMesh thrash in WebGLRenderer setProgram -> getParameters).
  const instTwins = new WeakMap();
  function instTwin(m) {
    if (!m) return m;
    let t = instTwins.get(m); if (t) return t;
    t = Object.create(m);
    const own = new THREE.MeshBasicMaterial();
    const set = function (k, v) { Object.defineProperty(t, k, { value: v, writable: true, configurable: true, enumerable: true }); };
    let more = 0;
    set("uuid", own.uuid); Object.defineProperty(t, "id", { value: own.id }); set("_listeners", {}); set("_cbzInstTwin", true);
    Object.defineProperty(t, "version", { configurable: true, get: function () { return m.version + more; }, set: function (v) { more = v - m.version; } });
    instTwins.set(m, t); return t;
  }
  // the same material, drawn off the sheet: whatever is asked of it is asked of the one the cars wear
  const twins = new WeakMap();
  function twin(m, colored) {
    let L = twins.get(m); if (!L) twins.set(m, L = [null, null]); if (L[+colored]) return L[+colored];
    const t = Object.create(m), own = new THREE.MeshBasicMaterial(), set = function (k, v) { Object.defineProperty(t, k, { value: v, writable: true, configurable: true, enumerable: true }); }; let more = 0;
    set("uuid", own.uuid); Object.defineProperty(t, "id", { value: own.id }); set("_listeners", {}); set("name", (m.name || "car") + ", all cars"); set("_cbzCarSheet", true);
    Object.defineProperty(t, "version", { configurable: true, get: function () { return m.version + more; }, set: function (v) { more = v - m.version; } });
    set("onBeforeCompile", function (sh, r) { if (m.onBeforeCompile) m.onBeforeCompile.call(m, sh, r); pull(sh, colored); });
    set("customProgramCacheKey", function () { return "cbz-car-sheet-1" + (colored ? "c|" : "|") + m.customProgramCacheKey(); });
    L[+colored] = t; return t;
  }
  let lostWired = false;
  function sheetMesh(p, cap) {
    if (!lostWired && CBZ.renderer && CBZ.renderer.domElement && CBZ.renderer.domElement.addEventListener) { lostWired = true; CBZ.renderer.domElement.addEventListener("webglcontextlost", function () { for (const S of [AT, ST]) if (S.u.value) { S.u.value.clearUpdateRanges(); S.u.value._cbzNew = true; } }); }      // (the next one gets them whole)
    if (!AT.d) sheetGrow(AT, ROW, 32, true); if (!ST.d) sheetGrow(ST, PLACE_W, 4, false);      // (an empty sampler of the wrong kind is an error)
    const g = new THREE.BufferGeometry(); for (const q of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]]) g.setAttribute(q[0], new THREE.BufferAttribute(new Float32Array(3 * q[1]), q[1])); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
    const mesh = new THREE.Mesh(g, twin(p.mat, p.colored)); p.ix = new Uint32Array(cap); const X = new THREE.BufferAttribute(p.ix, 1); X.setUsage(THREE.DynamicDrawUsage); X._cbzKeep = true; g.setIndex(X); g.setDrawRange(0, 0);
    if (p.cast) { const D = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); D.onBeforeCompile = function (sh) { pull(sh, false); }; D.customProgramCacheKey = function () { return "cbz-car-sheet-depth"; }; D._shared = true; mesh.customDepthMaterial = D; }
    mesh.userData.packAll = true; mesh.userData.dynamic = true;      // (core/drawpack.js: it is what is in the picture already)
    return mesh;
  }
  function placeOf(e) { let i = ST.free.pop(); if (i === undefined) { i = ST.end++; const rows = ST.d ? ST.d.length / 4 / PLACE_W : 0; if (ST.end > rows * 64) sheetGrow(ST, PLACE_W, Math.max(4, rows * 2), false); } e.place = i; e.shape.used++; writePlace(e); }
  function writePlace(e) {
    const m = e.m, d = ST.d, o = ((e.place >> 6) * PLACE_W + (e.place & 63) * 6) * 4; for (let r = 0; r < 3; r++) { d[o + r * 4] = m[r]; d[o + r * 4 + 1] = m[4 + r]; d[o + r * 4 + 2] = m[8 + r]; d[o + r * 4 + 3] = m[12 + r]; }
    d[o + 12] = e.cr; d[o + 13] = e.cg; d[o + 14] = e.cb; d[o + 15] = e.shape.at; d[o + 16] = e.shape.scale; d[o + 17] = e.er; d[o + 18] = e.eg; d[o + 19] = e.eb; d[o + 20] = e.ro; d[o + 21] = e.me; d[o + 22] = e.en; d[o + 23] = e.mat.vertexColors ? e.shape.hue : 0;
    const row = e.place >> 6; if (row < ST.dMin) ST.dMin = row; if (row > ST.dMax) ST.dMax = row;
  }
  // (once a frame, ONE contiguous dirty row-band upload — avoids r187's per-row
  // texSubImage2D loop and its 3 gl.getParameter(UNPACK_*) stalls)
  function sendPlaces() {
    if (ST.dMin > ST.dMax) return;
    const dMin = ST.dMin, dMax = ST.dMax;
    ST.dMin = 1e9; ST.dMax = -1;
    const t = ST.u.value;
    if (!t) return;
    if (t._cbzNew) { t.clearUpdateRanges(); t.needsUpdate = true; return; }
    const R = CBZ.renderer;
    const props = R && R.properties && R.properties.get ? R.properties.get(t) : null;
    const hTex = props && props.__webglTexture;
    const gl = R && R.getContext ? R.getContext() : null;
    const st = R && R.state;
    if (hTex && gl && st && st.bindTexture && st.pixelStorei && st.unbindTexture) {
      const rowFloats = PLACE_W * 4;
      st.bindTexture(gl.TEXTURE_2D, hTex);
      st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      st.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, dMin, PLACE_W, dMax - dMin + 1, gl.RGBA, gl.FLOAT, ST.d.subarray(dMin * rowFloats, (dMax + 1) * rowFloats));
      st.unbindTexture();
      return;
    }
    // Fallback for non-GL / mock renderers (r187 updateRanges assumes height=1 per range).
    t.clearUpdateRanges(); t._cbzNew = true; t.needsUpdate = true;
  }
  // it has moved: a pool of matrices is written again, a place on the sheet at once
  const moved = function (e) { if (e.pool.sheet) writePlace(e); else e.pool.dirty = true; };
  /* THE LIST IS KEPT, NOT WRITTEN AGAIN. All cars of a street are in one list, a megabyte of numbers, and it was
     written anew, and sent, whenever one of them came into the lens or went behind a corner: in every step of a scene
     with some traffic (1 to 2 ms on a Mac, 2026-12-23), for one car of a hundred. Now who comes in is put at its end,
     who goes out stays in it unseen for as long as it takes, and whose place is taken away has his corners drawn into
     one point. When a third of it is such leftovers it is written again. (What is glass is drawn from the far to the
     near and keeps its order: those lists are short.) */
  const listedWhole = (p) => fullDraw || p.cast && CASTS;
  function touched(p, from, n) {
    const X = p.mesh.geometry.index; if (X.updateRanges.length > 60) { X.clearUpdateRanges(); X.addUpdateRange(0, Math.max(p.nIn, p.nAll)); } else X.addUpdateRange(from, n); X.needsUpdate = true;
  }
  function putIdx(d, w, e) {
    const X = e.shape.idx, n = X.length, b = e.place * (1 << SHEET_V); e.start = w; e.listed = true;
    if (e.neg) for (let i = 0; i < n; i += 3) { d[w++] = b + X[i]; d[w++] = b + X[i + 2]; d[w++] = b + X[i + 1]; } else for (let i = 0; i < n; i++) d[w++] = b + X[i];
    return w;
  }
  const spare = function (p, n) { p.stale += n; if (p.stale > 6000 && p.stale > p.nIn * 0.33) p.dirty = true; };
  function sheetIn(p, e) {                                     // he is to be seen in it from now on
    if (p.dirty) return; if (e.listed) { p.stale = Math.max(0, p.stale - e.shape.idx.length); return; }
    const n = e.shape.idx.length; if (p.mat.transparent || p.warmUntil || p.nIn + n > p.ix.length) { p.dirty = true; return; }
    const from = p.nIn; p.nIn = putIdx(p.ix, from, e); if (p.nAll > from) p.short = true; p.nAll = p.nIn; touched(p, from, n); sheetShow(p, p.nIn);      // (short: who is out of the lens is not behind it any more)
  }
  function sheetOut(p, e, seen) {                              // he is no longer in this list at all
    if (!e.listed) return; e.listed = false; if (p.dirty) return; if (p.mat.transparent) { p.dirty = true; return; }
    const n = e.shape.idx.length; p.ix.fill(0, e.start, e.start + n); touched(p, e.start, n); if (seen) spare(p, n);
  }
  function sheetNew(p, e, seen) { if (seen || listedWhole(p)) sheetIn(p, e); else p.short = true; }
  function rebuildSheet(p) {
    const all = listedWhole(p); let need = 3; for (const e of p.members) { need += e.shape.idx.length; e.listed = false; }
    if (need > p.ix.length) { const g = p.mesh.geometry; g.dispose(); p.ix = new Uint32Array(Math.ceil(need * 1.4)); const X = new THREE.BufferAttribute(p.ix, 1); X.setUsage(THREE.DynamicDrawUsage); X._cbzKeep = true; g.setIndex(X); }
    const d = p.ix; let w = 0; if (p.warmUntil && !p.members.length) { d[0] = d[1] = d[2] = 0; w = 3; }
    let L = p.members; if (p.mat.transparent && L.length > 1) { const D = new Map(); for (const e of L) if (!D.has(e.rec)) D.set(e.rec, carDist2(e.rec.car)); L = L.slice().sort(function (a, b) { return D.get(b.rec) - D.get(a.rec); }); }      // (glass: the farther car first)
    // (who is out of the lens is not written behind them: that was the whole city's cars for each that left it, 0.6 ms a step in
    // a shop on a street. Another lens has everybody put in when it draws: short, wrapRender)
    let out = 0; for (const e of L) if (all || e.rec.inView) w = putIdx(d, w, e); else out++;
    p.nIn = p.nAll = w; p.stale = 0; p.short = out > 0; const X = p.mesh.geometry.index; X.clearUpdateRanges(); X.addUpdateRange(0, w); X.needsUpdate = true;
    sheetShow(p, p.nIn); p.dirty = false; if (!p.members.length && !p.emptyAt) p.emptyAt = frame || 1;
  }
  let CASTS = false; const casts = function () { const s = CBZ.sun, R = CBZ.renderer; return !!(s && s.castShadow && R && R.shadowMap && R.shadowMap.enabled); };
  const sheetShow = function (p, n) { p.mesh.geometry.drawRange.count = n; p.mesh.visible = n > 0; };
  const show = function (p, n) { if (p.sheet) sheetShow(p, n); else { p.mesh.count = n; p.mesh.visible = n > 0; } };

  /* ---- pools ------------------------------------------------------------- */
  function makeMesh(p, cap) {
    const mesh = p.sheet ? sheetMesh(p, cap) : new THREE.InstancedMesh(p.geo, p.mat, cap);
    if (p.sheet) { /* (no matrices of its own) */ } else if (mesh.instanceMatrix.setUsage && THREE.DynamicDrawUsage) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (p.colored && !p.sheet) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      if (mesh.instanceColor.setUsage && THREE.DynamicDrawUsage) mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;                  // culled per car here (see header)
    mesh.castShadow = p.cast; mesh.receiveShadow = p.recv;
    mesh.renderOrder = p.order;
    if (p.neg) mesh.scale.x = -1;                // mirrored parts: r128 flips the winding off the OBJECT's determinant
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    mesh.raycast = noRaycast;                    // the hidden real car still answers every raycast
    mesh.name = "car-instances";
    mesh.userData.carInstancePool = true;
    return mesh;
  }
  function shaderKeyOf(src, paint, neg, paintSigKey) {
    // Key by WebGL shader-program features (NOT material.id!) — Three.js shares
    // one compiled program across all materials of the same type/flags. Keying
    // by m.id misclassified ~60 color materials as "new shaders", throttling
    // car instancing to 2 pools/frame and leaving 135 cars drawing raw meshes.
    const m = src.material;
    let mk;
    if (paint) {
      mk = "P|" + (m && m.type || "S") + "|" + (m && m.clearcoat > 0 ? 1 : 0);
    } else if (Array.isArray(m)) {
      mk = "A|" + m.length;
    } else if (m) {
      mk = (m.type || "M") + "|" + (m.map ? 1 : 0) + (m.transparent ? 1 : 0) + (m.vertexColors ? 1 : 0) +
        (m.flatShading ? 1 : 0) + (m.side | 0) + (m.alphaTest > 0 ? 1 : 0) + (m.clearcoat > 0 ? 1 : 0);
    } else {
      mk = "0";
    }
    return mk + "|" + (src.castShadow ? 1 : 0) + (src.receiveShadow ? 1 : 0) + "|" + (neg ? "n" : "p");
  }
  function canCreatePool(src, paint, neg, paintSigKey) {
    if (newPoolsThisFrame >= NEW_POOLS_PER_FRAME) return false;
    const sk = shaderKeyOf(src, paint, neg, paintSigKey);
    if (!warmedShaders.has(sk) && newShadersThisFrame >= NEW_SHADERS_PER_FRAME) return false;
    return true;
  }
  function poolLinked(p) { return !p.ticket || !CBZ.programLinked || CBZ.programLinked(p.ticket); }
  function getPool(key, src, geo, paint, neg, paintSigKey, sheet, plain) {
    let p = pools.get(key);
    if (p) return p;
    // The part's geometry is the model's, shared by every car of that model
    // and now by this pool, which stands in the scene for good: it must never
    // be packed away with a parked job that held one of those cars (the
    // streamer packs what nothing in the scene draws), and if that already
    // happened it comes back now.
    if (geo && !sheet) {
      if (CBZ.geoExpandAll && geo.attributes && ((geo.attributes.position && geo.attributes.position._cbzQ) || (geo.attributes.normal && geo.attributes.normal._cbzQn))) CBZ.geoExpandAll(geo);
      (geo.userData || (geo.userData = {}))._shared = true;
    }
    const sk = shaderKeyOf(src, paint, neg, paintSigKey);
    const isNewShader = !warmedShaders.has(sk);
    if (isNewShader) { warmedShaders.add(sk); newShadersThisFrame++; }
    p = {
      key: key, geo: sheet ? null : geo, sheet: !!sheet, mat: null, paintRec: null, colored: false,
      cast: !!src.castShadow, recv: !!src.receiveShadow, order: src.renderOrder | 0, neg: neg && !sheet,
      mesh: null, cap: 0, members: [], dirty: true, emptyAt: 0, warmUntil: isNewShader ? (frame + 3) : 0, nIn: 0, nAll: 0, stale: 0, short: false, ix: null,
    };
    if (paint) { p.paintRec = paintShared(paintSigKey, src.material); p.paintRec.refs++; p.mat = p.paintRec.mat; p.colored = true; }
    else if (plain) { p.mat = classMat(plain); p.colored = true; }
    else p.mat = sheet ? src.material : instTwin(src.material);
    p.cap = sheet ? 3000 : CHUNK;
    p.mesh = makeMesh(p, p.cap);
    // (a pool whose program is still with the driver is left out of the picture: the car
    // keeps drawing itself until the pool can, core/fxwarm.js)
    p.ticket = CBZ.programTicket ? CBZ.programTicket(p.mesh) : null;
    if (!p.warmUntil && !poolLinked(p)) p.warmUntil = frame + 1;
    CBZ.scene.add(p.mesh);
    pools.set(key, p); poolList.push(p);
    newPoolsThisFrame++;
    return p;
  }
  function grow(p, need) {
    if (p.sheet || need <= p.cap) return;
    let cap = p.cap;
    while (cap < need) cap *= 2;
    const old = p.mesh;
    p.cap = cap;
    p.mesh = makeMesh(p, cap);
    if (old.parent) old.parent.add(p.mesh);
    if (old.parent) old.parent.remove(old);
    old.dispose();                               // frees ONLY the instance buffers (geometry/material are shared)
    p.dirty = true;
  }
  function dropPool(p) {
    if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
    if (p.sheet) { p.mesh.geometry.dispose(); if (p.mesh.customDepthMaterial) p.mesh.customDepthMaterial.dispose(); } else p.mesh.dispose();
    pools.delete(p.key);
    const i = poolList.indexOf(p);
    if (i >= 0) { poolList[i] = poolList[poolList.length - 1]; poolList.pop(); }
    if (p.paintRec && --p.paintRec.refs <= 0) {
      for (const [sig, rec] of paintMats) if (rec === p.paintRec) { paintMats.delete(sig); break; }
      p.paintRec.mat.dispose(); if (p.sheet) p.mesh.material.dispose();
    }
  }
  // write the pool's drawn instances contiguously (in-view members only)
  function rebuild(p) {
    if (p.sheet) { rebuildSheet(p); return; }
    const arr = p.mesh.instanceMatrix.array;
    const col = p.colored ? p.mesh.instanceColor.array : null;
    const all = fullDraw || p.cast;             // a caster may shadow into view from off-screen
    let n = 0;
    if (p.warmUntil && !p.members.length) {      // compile-only draw: one instance collapsed to a point far below the map
      arr.set(WARM, 0);
      if (col) { col[0] = col[1] = col[2] = 1; }
      p.mesh.count = 1; p.mesh.visible = true; p.nIn = p.nAll = 1;
      if (p.mesh.instanceMatrix.clearUpdateRanges) { p.mesh.instanceMatrix.clearUpdateRanges(); p.mesh.instanceMatrix.addUpdateRange(0, 16); }
      p.mesh.instanceMatrix.needsUpdate = true;
      if (col) {
        if (p.mesh.instanceColor.clearUpdateRanges) { p.mesh.instanceColor.clearUpdateRanges(); p.mesh.instanceColor.addUpdateRange(0, 3); }
        p.mesh.instanceColor.needsUpdate = true;
      }
      p.dirty = false;
      return;
    }
    /* IN VIEW FIRST, THEN THE REST — ALL OF THEM WRITTEN. `count` draws the
       in-view prefix for the camera this was culled for; a render through ANY
       other camera (a storyboard shot, a monitor, a lens moved after the last
       tick) draws the whole pool instead (onBeforeRender below), so a pooled
       car is never missing from a view it was not culled for. */
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < p.members.length; i++) {
        const e = p.members[i];
        const inv = all || e.rec.inView;
        if (pass === 0 ? !inv : inv) continue;
        arr.set(e.m, n * 16);
        if (col) { col[n * 3] = e.cr; col[n * 3 + 1] = e.cg; col[n * 3 + 2] = e.cb; }
        n++;
      }
      if (pass === 0) p.nIn = n;
    }
    p.nAll = n;
    p.mesh.count = p.nIn;
    p.mesh.visible = p.nIn > 0;
    if (n > 0) {
      if (p.mesh.instanceMatrix.clearUpdateRanges) { p.mesh.instanceMatrix.clearUpdateRanges(); p.mesh.instanceMatrix.addUpdateRange(0, n * 16); }
      p.mesh.instanceMatrix.needsUpdate = true;
      if (col) {
        if (p.mesh.instanceColor.clearUpdateRanges) { p.mesh.instanceColor.clearUpdateRanges(); p.mesh.instanceColor.addUpdateRange(0, n * 3); }
        p.mesh.instanceColor.needsUpdate = true;
      }
    }
    p.dirty = false;
    if (!p.members.length && !p.emptyAt) p.emptyAt = frame || 1;
  }

  /* ---- records ------------------------------------------------------------ */
  function newEntry() {
    return freeEntries.pop() || { pool: null, idx: -1, rec: null, src: null, mat: null, geo: null, paint: false,
      m: new Float32Array(16), cr: 1, cg: 1, cb: 1, er: 0, eg: 0, eb: 0, ro: 1, me: 0, en: 1, place: 0, shape: null, stamp: 0, neg: false, plain: "", env: null, start: 0, listed: false };
  }
  function newRec() {
    return freeRecs.pop() || { mover: false, exact: false, car: null, entries: [], hid: [], cx: 0, cy: 0, cz: 0, r: 0, inView: true, out: 0, px: 0, pz: 0, ph: 0,
      gx: 0, gy: 0, gz: 0, rx: 0, ry: 0, rz: 0, vis: null, gch: 0, vch: 0, lod: false, lodPending: false, cabOff: false, hasCab: false,
      vpx: 0, vpy: 0, vpz: 0, vrx: 0, vry: 0, vrz: 0, st: 0, hung: [], pose: [] };
  }
  /* DISTANCE IS FROM THE EYE, IN 3D. It was ground distance, so from a
     helicopter 120 m up every car under it counted as 0 m away and drew
     itself whole (~22 draws a car): that was most of the aerial frame. */
  function carDist2(c) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return 0;
    const dx = c.pos.x - cam.x, dz = c.pos.z - cam.z;
    const dy = (c.group && c.group.position ? c.group.position.y : (c.pos.y || 0)) - cam.y;
    return dx * dx + dy * dy + dz * dz;
  }
  let _viewChanged = true;
  function frustumReady() {
    const cam = CBZ.camera;
    if (!cam || !cam.projectionMatrix) return false;
    cam.updateMatrixWorld();
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const e = _pm.elements;
    let same = (cam === _cullCam);
    if (same) for (let k = 0; k < 16; k++) if (Math.abs(e[k] - _cullPM[k]) > 1e-4 * (1 + Math.abs(e[k]))) { same = false; break; }
    _viewChanged = !same;
    if (_viewChanged) {
      _fr.setFromProjectionMatrix(_pm);
      _cullCam = cam; _cullPM.set(e);
    }
    return true;
  }
  /* WHICH VIEW THE POOLS WERE CULLED FOR. A render through another camera,
     or through this one after it moved (a storyboard reframing between the
     tick and the draw, a cutscene cut), is not that view. */
  let _cullCam = null;
  const _cullPM = new Float32Array(16), _vpm = new THREE.Matrix4();
  function sameView(cam) {
    if (!cam || cam !== _cullCam) return false;
    if (cam.matrixWorldAutoUpdate !== false && cam.parent == null) cam.updateMatrixWorld();
    _vpm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const e = _vpm.elements;
    for (let k = 0; k < 16; k++) if (Math.abs(e[k] - _cullPM[k]) > 1e-4 * (1 + Math.abs(e[k]))) return false;
    return true;
  }
  /* EVERY RENDER CHECKS ITS CAMERA ONCE. The pools draw the prefix culled
     for the main camera at the last tick; a render through any other camera
     (a monitor, a mirror, a storyboard or screenshot tool's lens), or through
     the main one after it was moved past that tick, draws every pooled car
     for that one render. One compare per render call, nothing per frame. */
  /* A PICTURE IS OF ONE MOMENT. A place let go and taken again between the last tick and this render (a mirror, a tablet, a card)
     would be drawn by the index of before with the shape of after. Whoever renders gets both written first. */
  let _whole = false;
  function settle() { if (_whole) { _whole = false; return; } for (let i = 0; i < poolList.length; i++) if (poolList[i].sheet && poolList[i].dirty) rebuild(poolList[i]); sendPlaces(); }
  function wrapRender() {
    const R = CBZ.renderer;
    if (!R || R._carInstWrapped || typeof R.render !== "function") return;
    R._carInstWrapped = true;
    const orig = R.render;
    R.render = function (scene, camera) {
      let flipped = false; if (poolList.length) settle();
      // Skip expanding all culled city cars for secondary render targets (CCTV monitors,
      // reflections, shadow maps) — only expand for direct screen/storyboard cameras.
      if (poolList.length && !this.getRenderTarget() && !sameView(camera)) {
        for (let i = 0; i < poolList.length; i++) {
          const p = poolList[i];
          if (p.short && !p.warmUntil) { fullDraw = true; rebuild(p); fullDraw = false; p.dirty = true; }
          else if (p.nAll > p.nIn && !p.warmUntil) { p._flip = true; show(p, p.nAll); flipped = true; }
        }
      }
      try { return orig.apply(this, arguments); }
      finally {
        if (flipped) for (let i = 0; i < poolList.length; i++) {
          const p = poolList[i];
          if (p._flip) { p._flip = false; show(p, p.nIn); }
        }
      }
    };
  }
  // side + near planes only (r128 plane order: 0 right, 1 left, 2 bottom, 3 top, 4 far, 5 near)
  // plus conservative building-box software occlusion cull from core/viewscope.js
  function sphereInView(r) {
    const P = _fr.planes;
    _v.set(r.cx, r.cy, r.cz);
    const rad = -(r.r + CULL_PAD);
    if (!(P[0].distanceToPoint(_v) >= rad && P[1].distanceToPoint(_v) >= rad && P[5].distanceToPoint(_v) >= rad)) return false;
    if (CBZ.isSphereOccluded && CBZ.isSphereOccluded(r.cx, r.cy, r.cz, r.r + 1.2)) return false;
    return true;
  }

  // (at once when he comes in; out again after most of a second: behind a lamp post and out of it is no reason to touch the list)
  function inLens(rec) {
    if (sphereInView(rec)) {
      rec.out = 0;
      if (!rec.inView) { rec.inView = true; for (let k = 0; k < rec.entries.length; k++) { const e = rec.entries[k], p = e.pool; if (!p.sheet) p.dirty = true; else if (!listedWhole(p)) sheetIn(p, e); } }
    } else if (rec.inView) {
      if (!rec.out) rec.out = frame;
      else if (frame - rec.out > 24) { rec.inView = false; for (let k = 0; k < rec.entries.length; k++) { const e = rec.entries[k], p = e.pool; if (!p.sheet) p.dirty = true; else if (!listedWhole(p) && !p.dirty) spare(p, e.shape.idx.length); } }
    }
  }

  /* ACQUIRE: vehicles.js calls this for a settled, sleepable, awake parked car
     past PROXY_IN. Returns true when the car is now drawn by the pools. */
  /* MOVING TRAFFIC (mover = true): a driving car past MOVE_R (45 m from the
     eye) is drawn by the same pools, so only the traffic around the player
     is whole meshes. Two ways an entry follows its car (frameTick):
       EXACT (inside EXACT_R): the car's own subtree world matrices, fresh
         every frame it changed (updateWorldMatrix is not subject to
         core/matrixskip's hidden skip), so the wheels roll and steer, the
         body pitches and rolls on its springs, the brake lamps and the seat
         blobs show, exactly as the real car would draw them;
       RELATIVE (past it, where vehicles.js no longer rolls wheels or springs
         a body): each entry's matrix relative to the car, recomposed from the
         car's live transform, out to the fog ring.
     A car crossing EXACT_R switches in place. A near mover with a promoted
     rig in a seat (vehicles.js promotes inside 24 m, hands back past 40 m)
     or an emergency unit (lightbar, rear doors, own AI) is refused. */
    // ---- static chassis prototype merger (render-only, zero visual loss) ----
    // Collapses 10-18 per-part non-wheel chassis meshes of each car model into
    // 1 merged paint mesh + 1-2 vertex-colored trim/metal meshes + 1 glass mesh
    // per car model, preserving envMap, existing vertex colors, exact shading,
    // roughness, metalness, and live dynamic fallback.
    const protoGeoCache = new Map();
    const trimMatCache = new Map();
    /* WHAT A PART'S OWN MATERIAL ADDS TO THE SHADER GOES WITH IT: the light its trim gives
       off by itself (vehicles.js cbzEmis: indicators, an ambulance's lamps) and the
       reflections that dim with the sun (world/carfx.js cbzEnvK). Left out, a car's lamps
       went dull and its chrome kept the noon sky at midnight from 75 m on. */
    const PLAIN_HOOK = THREE.Material.prototype.onBeforeCompile;
    function ownHook(m) { return m.onBeforeCompile && m.onBeforeCompile !== PLAIN_HOOK ? m.onBeforeCompile : null; }
    const hookIds = new Map();
    function hooksOf(items) {
      const out = [];
      for (let i = 0; i < items.length; i++) { const h = ownHook(items[i].mat); if (h && out.indexOf(h) < 0) out.push(h); }
      for (let i = 0; i < out.length; i++) if (!hookIds.has(out[i])) hookIds.set(out[i], hookIds.size + 1);
      return out.sort(function (a, b) { return hookIds.get(a) - hookIds.get(b); });
    }
    /* EACH PART KEEPS ITS OWN GLOSS AND METAL. Joined they had one of two values between them (0.78 and 0.08,
       0.30 and 0.75), so two fifths of every car changed its shine where it went to the pools: the trim is
       0.52, the chrome 0.07 and all metal. The values ride in the shape now (cbzSurf), and how strongly
       a part mirrors the sky (envMapIntensity) parts the buckets, which are no more than they were. */
    function surfHook(sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 cbzSurf;\nvarying vec2 vCbzSurf;").replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvCbzSurf = cbzSurf;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vCbzSurf;").replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n\troughnessFactor = vCbzSurf.x;").replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\n\tmetalnessFactor = vCbzSurf.y;");
    }
    function getTrimMat(isStd, envK, envMap, hooks) {
      const envId = envMap ? envMap.id : 0, hk = (hooks || []).map(function (h) { return hookIds.get(h); }).join("+");
      const k = (isStd ? "S" : "L") + envK.toFixed(2) + "|" + envId + (hk ? "|" + hk : "");
      let m = trimMatCache.get(k);
      if (m) return m;
      if (isStd) {
        m = new THREE.MeshStandardMaterial({
          color: 0xffffff, vertexColors: true,
          roughness: 1, metalness: 1,                     // (each part's own: cbzSurf)
          envMap: envMap || null, envMapIntensity: envK,
        });
      } else {
        m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
      }
      if (hk || isStd) {
        m.onBeforeCompile = function (sh, r) { for (let i = 0; hooks && i < hooks.length; i++) hooks[i].call(this, sh, r); if (isStd) surfHook(sh); };
        m.customProgramCacheKey = function () { return "cbzCarTrim|" + (isStd ? "surf|" : "") + hk; };
      }
      m._shared = true; m._cbzTrimHooks = hooks || [];
      m.name = "car-inst-trim-" + k;
      trimMatCache.set(k, m);
      return m;
    }
    const _mn = new THREE.Matrix3();
    /* The parts may have been packed away with a parked job (core/citystream.js:
       the array is null, the values wait in _cbzQ): they come back first, as
       getPool above brings its own back. A part whose arrays live only on the
       graphics card (core/batch.js) cannot be read at all: no merge for this
       car, and the caller draws its parts as they are. */
    function readable(g, withColors) {
      const A = g.attributes, need = [A.position, A.normal, withColors ? A.color : null, withColors ? A.cbzEmis : null, g.index];
      const gone = function (a) { return !!a && !a.array && !(a.data && a.data.array); };
      if (need.some(gone) && CBZ.geoExpandAll) CBZ.geoExpandAll(g);
      return !need.some(gone);
    }
    /* one part into the arrays from corner `off` on (off counts numbers, three a corner).
       The numbers are read from the arrays themselves (vehicles.js CBZ.attrNumbers), packed
       ones as three would give them back: getX again and again was most of the merge */
    function bakePart(it, off, pos, nrm, col, emi, surf) {
      const g = it.geo, A = g.attributes, m4 = it.relM.elements, count = A.position.count;
      const NO = CBZ.attrNumbers, P = NO(A.position), N = A.normal ? NO(A.normal) : null, C = col && A.color && it.mat && it.mat.vertexColors ? NO(A.color) : null, E = emi && A.cbzEmis ? NO(A.cbzEmis) : null;
      _mn.getNormalMatrix(it.relM);
      const n9 = _mn.elements, M = Math.max, pa = P.a, na = N && N.a, c = it.mat && it.mat.color, mr = c ? c.r : 1, mg = c ? c.g : 1, mb = c ? c.b : 1;
      const byte = function (v) { return v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0; };
      const cr0 = Math.max(0, Math.min(255, Math.round(mr * 255))), cg0 = Math.max(0, Math.min(255, Math.round(mg * 255))), cb0 = Math.max(0, Math.min(255, Math.round(mb * 255)));
      const ro = surf ? Math.round(255 * Math.min(1, it.mat.roughness != null ? it.mat.roughness : 1)) : 0, me = surf ? Math.round(255 * Math.min(1, it.mat.metalness || 0)) : 0;
      for (let k = 0; k < count; k++) {
        const vi = k;
        let q = vi * P.s + P.o;
        const x = M(pa[q] / P.k, P.lo), y = M(pa[q + 1] / P.k, P.lo), z = M(pa[q + 2] / P.k, P.lo), w = 1 / (m4[3] * x + m4[7] * y + m4[11] * z + m4[15]);
        pos[off] = (m4[0] * x + m4[4] * y + m4[8] * z + m4[12]) * w; pos[off + 1] = (m4[1] * x + m4[5] * y + m4[9] * z + m4[13]) * w; pos[off + 2] = (m4[2] * x + m4[6] * y + m4[10] * z + m4[14]) * w;
        if (N) {
          q = vi * N.s + N.o;
          const a = M(na[q] / N.k, N.lo), b = M(na[q + 1] / N.k, N.lo), d = M(na[q + 2] / N.k, N.lo);
          const X = n9[0] * a + n9[3] * b + n9[6] * d, Y = n9[1] * a + n9[4] * b + n9[7] * d, Z = n9[2] * a + n9[5] * b + n9[8] * d, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1);
          nrm[off] = X * l; nrm[off + 1] = Y * l; nrm[off + 2] = Z * l;
        } else { nrm[off] = 0; nrm[off + 1] = 1; nrm[off + 2] = 0; }
        if (C) {
          // (a byte colour is 0 to 1 here. It was divided by 255 again once, and a phone keeps
          // all of a car's colours in bytes: number plate, grille, lamp frames, stripes and the
          // driver were BLACK on every moving car from 75 m on, every parked one from 26, and
          // right again near by. "black squares on cars hoods far away that disappears",
          // iPhone, 2026-12-22)
          q = vi * C.s + C.o;
          col[off] = byte(M(C.a[q] / C.k, C.lo) * mr * 255); col[off + 1] = byte(M(C.a[q + 1] / C.k, C.lo) * mg * 255); col[off + 2] = byte(M(C.a[q + 2] / C.k, C.lo) * mb * 255);
        } else if (col) { col[off] = cr0; col[off + 1] = cg0; col[off + 2] = cb0; }
        if (surf) { const t = off / 3 * 2; surf[t] = ro; surf[t + 1] = me; }
        if (E) { q = vi * E.s + E.o; for (let e = 0; e < 3; e++) emi[off + e] = Math.min(255, M(E.a[q + e] / E.k, E.lo) * 255 + 0.5) | 0; }
        off += 3;
      }
      return off;
    }
    // (stops between two parts: core/loop.js inPieces)
    function* mergedCarGeo(items, withColors, withSurf) {
      let totalV = 0, totalX = 0;
      for (let i = 0; i < items.length; i++) if (!readable(items[i].geo, withColors)) return null;
      for (let i = 0; i < items.length; i++) {
        const g = items[i].geo, n = g.attributes.position.count;
        totalV += n; totalX += g.index ? g.index.count : n;
      }
      if (!totalV) return null;
      const X = totalV > 65535 ? new Uint32Array(totalX) : new Uint16Array(totalX); let nx = 0;      // (its corners shared as they were in its parts)
      const pos = new Float32Array(totalV * 3);
      const nrm = new Float32Array(totalV * 3);
      const col = withColors ? new Uint8Array(totalV * 3) : null;
      let emi = null, off = 0, since = 0; const surf = withSurf ? new Uint8Array(totalV * 2) : null;
      if (withColors) for (let i = 0; i < items.length && !emi; i++) if (items[i].geo.attributes.cbzEmis) emi = new Uint8Array(totalV * 3);
      for (let i = 0; i < items.length; i++) {
        if (since > 9000) { since = 0; yield; }
        if (!readable(items[i].geo, withColors)) return null;             // (put away meanwhile)
        const was = off, g = items[i].geo, ix = g.index && g.index.array, b = off / 3; off = bakePart(items[i], off, pos, nrm, col, emi, surf); since += off - was;
        for (let k = 0, n = ix ? g.index.count : (off - was) / 3; k < n; k++) X[nx++] = b + (ix ? ix[k] : k);
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      out.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
      if (col) out.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
      if (emi) out.setAttribute("cbzEmis", new THREE.BufferAttribute(emi, 3, true));
      if (surf) out.setAttribute("cbzSurf", new THREE.BufferAttribute(surf, 2, true));
      out.setIndex(new THREE.BufferAttribute(X, 1));
      out.computeBoundingSphere();
      out._shared = true; out._cbzMerged = "?";
      return out;
    }
    /* THE FAR BODY OF A CAR, MADE BESIDE THE GAME. The first of a kind to be far enough away
       had all its parts merged in the step it got there, sixteen samples of one frame in
       looks/r84. In play it is made after the steps, and the car draws itself until then, as
       it does while its pools warm up. undefined: not yet. null: it cannot be merged. */
    const mergeJobs = new Map();
    function farBody(ck, items, withColors, withSurf) {
      let geo = protoGeoCache.get(ck);
      if (geo) return geo;
      const g = CBZ.game;
      if (!CBZ.inPieces || !g || g.state !== "playing" || CBZ.cardUp) {
        const it = mergedCarGeo(items, withColors, withSurf); let q; do q = it.next(); while (!q.done); geo = q.value;
      } else {
        let J = mergeJobs.get(ck);
        if (!J || J.left) {
          if (mergeJobs.size > 40) mergeJobs.forEach(function (j, k) { if (j.done) mergeJobs.delete(k); });
          // (no car has asked for ten seconds: it is gone, and the job held its whole body)
          const K = J = CBZ.inPieces(mergedCarGeo(items, withColors, withSurf), { name: "far car", later: true, gone: function () { return CBZ.waited() - K.asked > 10000; } }); mergeJobs.set(ck, J);
        }
        J.asked = CBZ.waited();
        if (!J.done) return undefined;
        mergeJobs.delete(ck); geo = J.value || null;
      }
      if (geo) { protoGeoCache.set(ck, geo); geo._cbzMerged = ck; for (let i = 0; i < items.length; i++) ownBody(items[i].geo, ck); }
      return geo;
    }
    // a far body with somebody's own dented panel in it is his alone: dented again or straightened, the body goes with the panel
    const ownBodies = new WeakMap();
    function dropBodies(R) { for (const ck of R.cks) { const b = protoGeoCache.get(ck); if (b) { protoGeoCache.delete(ck); b.dispose(); } } R.cks.length = 0; }
    function ownGone(e) { const R = ownBodies.get(e.target); if (!R) return; e.target.removeEventListener("dispose", ownGone); ownBodies.delete(e.target); dropBodies(R); }
    function ownBody(g, ck) {
      if (g._shared) return; let R = ownBodies.get(g); const v = stampOf(g); if (!R) { ownBodies.set(g, R = { v: v, cks: [] }); g.addEventListener("dispose", ownGone); }
      if (R.v !== v) { dropBodies(R); R.v = v; } if (R.cks.indexOf(ck) < 0) R.cks.push(ck);
    }
    function q4(x) { return Math.round(x * 200); }
    function matSigLocal(e) {
      return q4(e[0]) + "," + q4(e[5]) + "," + q4(e[10]) + "," + q4(e[12]) + "," + q4(e[13]) + "," + q4(e[14]) + "," + q4(e[1]) + "," + q4(e[8]);
    }
    function foldableTrim(o, m, neg) {
      if (neg || !m || Array.isArray(m) || isPaint(m)) return false;
      if (m.transparent || (m.opacity != null && m.opacity < 0.99)) return false;
      if (m.side != null && m.side !== THREE.FrontSide) return false;
      if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.alphaMap || m.emissiveMap) return false;
      if (!(m.isMeshStandardMaterial || m.isMeshLambertMaterial)) return false;
      if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.02) return false;
      if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return false;
      if (m.vertexColors && !o.geometry.attributes.color) return false;
      return true;
    }
    function foldableSameMat(o, m, neg) {
      if (neg || !m || Array.isArray(m) || isPaint(m)) return false;
      if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap || m.alphaMap || m.emissiveMap) return false;
      if (m.vertexColors) return false;
      if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return false;
      return true;
    }
    function foldablePaint(o, m, neg, sig) {
      if (neg || !sig || !m || Array.isArray(m)) return false;
      if (m.map || m.normalMap || m.roughnessMap || m.metalnessMap) return false;
      if (!o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return false;
      return true;
    }

  const MOVE_R = 20, MOVE_IN2 = MOVE_R * MOVE_R, MOVE_OUT2 = (MOVE_R - 4) * (MOVE_R - 4);
  const EXACT_IN2 = 75 * 75, EXACT_OUT2 = 85 * 85;
  const _gw = new THREE.Matrix4(), _gi = new THREE.Matrix4(), _rm = new THREE.Matrix4();
  function moverRefused(c, d2) {
    if (c.player || c._heldBy || c.wreckT > 0 || c._onFire || c._emergency) return true;
    // Never proxy a car while vehicles.js still holds promoted occupant rigs
    // (hiding c.group skips syncOccupants and leaks occRigCars). External
    // scripted drivers (c.npcDriver without _occRigged) stay real inside 22 m.
    if (c._occRigged || (c.occ && c.occ.rigs > 0)) return true;
    return d2 < 22 * 22 && !!c.npcDriver;
  }
  // (what he waits for is a few frames away as a rule. When it is not, a program the driver is busy with or a pool
  // that finds no room, he took himself apart to ask every third frame for good: a quarter of a millisecond a step)
  function again(c) { const n = c._proxyTry = (c._proxyTry | 0) + 1; return n < 8 ? 3 : n < 20 ? 12 : 40; }
  function acquire(c, mover) {
    if (!c || c._proxy || c._sleep || !c.group || !c.pos || !ready()) return false;
    if (c._proxyRetry && frame < c._proxyRetry) return false;       // refused or invalidated recently
    // NOBODY IS PUT AWAY WITH HIS CAR. A parked one was not asked who sits in it: the driver you had
    // shot was hidden with the real car the moment it had rolled out, and the pools drew it empty.
    if (!mover && (c._occRigged || (c.occ && c.occ.rigs > 0) || c._leaving)) { c._proxyRetry = frame + 30; return false; }
    if (mover && moverRefused(c, carDist2(c))) { c._proxyRetry = frame + 30; return false; }
    const grp = c.group;
    if ((!mover && grp.visible === false) || !grp.parent) return false;
    const d2 = carDist2(c);
    if (mover ? (d2 <= MOVE_IN2 || d2 >= moverD2()) : (d2 <= PROXY_IN2 || d2 >= sleepD2())) return false;
    if (d2 >= bodyOf(c)) return false;                              // (its far form is what is seen of it out there: city/vehicles.js bodyD2)
    const wasVis = grp.visible; grp.visible = true;               // collect() walks what would draw
    _mover = !!mover;
    _cabOff = !cabWhole(c, d2, c._cabWas === true); _cabSeen = false;
    // the real car is captured at full detail; the pools pick the tier (carlod.js)
    if (CBZ.carLodRestore) CBZ.carLodRestore(c);
    const L = CBZ.carLod, lod = !!(L && L.wantLod(d2, false));
    let lodPending = false;
    _found.length = 0; _keys.length = 0; _sigs.length = 0; _negs.length = 0; _geos.length = 0; _hid.length = 0;
    _car = c; const ok = collect(grp); _car = null; _mover = false; grp.visible = wasVis;
    if (!ok || !_found.length) { _found.length = 0; _hid.length = 0; c._proxyRetry = frame + 120; return false; }
    // world matrices straight from the transforms (updateWorldMatrix is not
    // subject to core/matrixskip's hidden/stamped skips)
    grp.updateWorldMatrix(true, true);
    const canFoldChassis = (!mover || d2 >= EXACT_IN2) && _found.length >= 4;
    if (canFoldChassis || mover) _gi.copy(grp.matrixWorld).invert();
    const foldBuckets = canFoldChassis ? new Map() : null;
    const rawItems = []; // { o, geo, m, paint, sig, neg, relM, isMerged, mergedSrcs, protoGeo, protoMat, cast, recv, order }
    for (let i = 0; i < _found.length; i++) {
      const o = _found[i], m = o.material;
      let paint = false, sig = null;
      if (!Array.isArray(m) && isPaint(m) && (sig = paintKey(m))) paint = true;
      const neg = o.matrixWorld.determinant() < 0;
      let geo = o.geometry;
      if (lod) {
        const lg = L.lodOf(geo, L.relScale(o, grp), m);
        if (lg) geo = lg; else lodPending = true;
        if (!geo.attributes.position.count) continue;      // (all of it smaller than the far shape is exact: nothing left from here)
      }
      if (canFoldChassis && paint && foldablePaint(o, m, neg, sig)) {
        const relM = new THREE.Matrix4().multiplyMatrices(_gi, o.matrixWorld);
        const bk = "FP|" + sig + "|" + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + "|" + (o.renderOrder | 0);
        let arr = foldBuckets.get(bk);
        if (!arr) { arr = { kind: "paint", sig: sig, mat: m, cast: !!o.castShadow, recv: !!o.receiveShadow, order: o.renderOrder | 0, items: [] }; foldBuckets.set(bk, arr); }
        arr.items.push({ o: o, geo: geo, mat: m, relM: relM });
        continue;
      }
      if (canFoldChassis && !paint && foldableTrim(o, m, neg)) {
        const relM = new THREE.Matrix4().multiplyMatrices(_gi, o.matrixWorld);
        const isStd = !!m.isMeshStandardMaterial;
        const envK = isStd && m.envMap && m.envMapIntensity != null ? m.envMapIntensity : 1;
        const envId = (isStd && m.envMap) ? m.envMap.id : 0;
        const bk = "FT|" + (isStd ? "S" : "L") + envK.toFixed(2) + "|" + envId + "|" + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + "|" + (o.renderOrder | 0);
        let arr = foldBuckets.get(bk);
        if (!arr) { arr = { kind: "trim", isStd: isStd, envK: envK, envMap: isStd ? (m.envMap || null) : null, cast: !!o.castShadow, recv: !!o.receiveShadow, order: o.renderOrder | 0, items: [] }; foldBuckets.set(bk, arr); }
        arr.items.push({ o: o, geo: geo, mat: m, relM: relM });
        continue;
      }
      // Also fold multiple glass windows or parked static lights sharing the EXACT same material
      if (canFoldChassis && !paint && (m.transparent || !mover) && foldableSameMat(o, m, neg)) {
        const relM = new THREE.Matrix4().multiplyMatrices(_gi, o.matrixWorld);
        const bk = "FS|" + m.id + "|" + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + "|" + (o.renderOrder | 0);
        let arr = foldBuckets.get(bk);
        if (!arr) { arr = { kind: "same", mat: m, cast: !!o.castShadow, recv: !!o.receiveShadow, order: o.renderOrder | 0, items: [] }; foldBuckets.set(bk, arr); }
        arr.items.push({ o: o, geo: geo, mat: m, relM: relM });
        continue;
      }
      rawItems.push({ o: o, geo: geo, m: m, paint: paint, sig: sig, neg: neg, isMerged: false });
    }
    let waiting = false;
    if (foldBuckets) {
      foldBuckets.forEach(function (bk) {
        if (bk.items.length < 2) {
          const it = bk.items[0];
          rawItems.push({ o: it.o, geo: it.geo, m: it.mat, paint: bk.kind === "paint", sig: bk.kind === "paint" ? bk.sig : null, neg: false, isMerged: false });
          return;
        }
        // Build deterministic cache key for this exact car-model part bundle
        let ck = bk.kind + "|" + (bk.isStd ? "S" : "L") + "|";
        for (let i = 0; i < bk.items.length; i++) {
          const it = bk.items[i], mc = it.mat && it.mat.color;
          ck += it.geo.id + (it.geo._shared ? "" : "v" + stampOf(it.geo)) + "@" + matSigLocal(it.relM.elements) + (bk.kind === "trim" && mc ? ":" + Math.round(mc.r * 31) + "," + Math.round(mc.g * 31) + "," + Math.round(mc.b * 31) + (bk.isStd ? "s" + Math.round((it.mat.roughness || 0) * 100) + "/" + Math.round((it.mat.metalness || 0) * 100) : "") + (it.mat.vertexColors ? "v" : "") : "") + ";";
        }
        const mGeo = farBody(ck, bk.items, bk.kind === "trim", bk.kind === "trim" && bk.isStd);
        if (mGeo === undefined) { waiting = true; return; }
        if (!mGeo) {
          for (let i = 0; i < bk.items.length; i++) {
            const it = bk.items[i];
            rawItems.push({ o: it.o, geo: it.geo, m: it.mat, paint: bk.kind === "paint", sig: bk.kind === "paint" ? bk.sig : null, neg: false, isMerged: false });
          }
          return;
        }
        const protoMat = bk.kind === "trim" ? getTrimMat(bk.isStd, bk.envK, bk.envMap, hooksOf(bk.items)) : bk.mat;
        rawItems.push({
          o: bk.items[0].o, geo: mGeo, m: protoMat, paint: bk.kind === "paint",
          sig: bk.kind === "paint" ? bk.sig : null, neg: false, isMerged: true,
          mergedSrcs: bk.items, cast: bk.cast, recv: bk.recv, order: bk.order,
        });
      });
    }

    if (waiting) { _found.length = 0; _hid.length = 0; c._proxyRetry = frame + again(c); return false; }
    let missing = 0; const sheeted = sheetOn();
    if (sheeted && ST.end - ST.free.length + rawItems.length > 16000) { _found.length = 0; _hid.length = 0; c._proxyRetry = frame + 120; return false; }      // (a corner's number has 14 bits for a place)
    if (sheeted) for (let i = 0; i < rawItems.length; i++) { const r = AT.of.get(rawItems[i].geo); if (r && r.own) r.own.last = frame; if (r && r.pic) r.pic.last = frame; }      // (none of his makes room for another of his)
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i], o = it.o, m = it.m, paint = it.paint, sig = it.sig, neg = it.neg, geo = it.geo;
      let mk;
      if (Array.isArray(m)) { mk = "A"; for (let j = 0; j < m.length; j++) mk += m[j].id + ","; }
      else if (paint && sig) mk = sig;
      else mk = "M" + m.id;
      const cast = it.isMerged ? it.cast : !!o.castShadow;
      const recv = it.isMerged ? it.recv : !!o.receiveShadow;
      const order = it.isMerged ? it.order : (o.renderOrder | 0);
      // on the sheet a pool is its material, whatever the shape
      const shape = sheeted && !Array.isArray(m) ? shapeOf(geo, wearsPicture(m)) : null;
      if (shape === undefined) { missing++; continue; }
      it.shape = shape; it.plain = shape && !paint ? classOf(m) : ""; if (it.plain) mk = it.plain;
      const key = (shape ? "S" : geo.id) + "|" + mk + "|" + (cast ? 1 : 0) + (recv ? 1 : 0) + "|" + order + "|" + (neg && !shape ? "n" : "p");
      it.key = key;
      const fakeO = it.isMerged ? { material: m, castShadow: cast, receiveShadow: recv, renderOrder: order } : o;
      it.poolO = fakeO;
      if (!pools.has(key)) {
        if (canCreatePool(fakeO, paint, neg, sig)) {
          const np = getPool(key, fakeO, geo, paint, neg, sig, !!shape, it.plain);
          if (np.warmUntil) missing++;
        } else {
          missing++;
        }
      } else if (pools.get(key).warmUntil) missing++;
    }
    if (missing) { _found.length = 0; _hid.length = 0; c._proxyRetry = frame + again(c); return false; }
    c._proxyTry = 0;
    const view = frustumReady();
    const rec = newRec();
    rec.car = c;
    rec.mover = !!mover;
    rec.exact = !!mover && d2 < EXACT_IN2;
    if (!rec.mergedSrcs) rec.mergedSrcs = []; else rec.mergedSrcs.length = 0;
    for (let i = 0; i < _hid.length; i++) rec.hid.push(_hid[i]);
    _hid.length = 0;
    rec.px = c.pos.x; rec.pz = c.pos.z; rec.ph = c.heading;
    rec.gx = grp.position.x; rec.gy = grp.position.y; rec.gz = grp.position.z;
    rec.rx = grp.rotation.x; rec.ry = grp.rotation.y; rec.rz = grp.rotation.z;
    rec.vis = (grp.userData && grp.userData.carVisual) || null;
    rec.gch = grp.children.length; rec.vch = rec.vis ? rec.vis.children.length : 0;
    if (mover) markExact(rec); else markHung(rec, grp);
    grp.getWorldPosition(_v2);
    rec.cx = _v2.x; rec.cy = _v2.y; rec.cz = _v2.z;
    let rad = 0;
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i], o = it.o, mw = it.isMerged ? grp.matrixWorld : o.matrixWorld, key = it.key;
      const m = it.m, sig = it.sig, paint = it.paint;
      const p = getPool(key, it.poolO, it.geo, paint, it.neg, sig, !!it.shape, it.plain);
      const e = newEntry();
      e.pool = p; e.rec = rec; e.src = o; e.mat = m; e.geo = o.geometry; e.paint = paint; e.isMerged = !!it.isMerged;
      const src = mw.elements, dst = e.m;
      for (let k = 0; k < 16; k++) dst[k] = src[k];
      if (mover) {
        if (!e.rel) e.rel = new Float32Array(16);
        if (it.isMerged) {
          // Merged chassis geometry is already in grp local space -> identity rel matrix
          e.rel.fill(0); e.rel[0] = 1; e.rel[5] = 1; e.rel[10] = 1; e.rel[15] = 1;
        } else {
          _rm.multiplyMatrices(_gi, mw); e.rel.set(_rm.elements);
        }
      }
      if (p.neg) { dst[0] = -dst[0]; dst[4] = -dst[4]; dst[8] = -dst[8]; dst[12] = -dst[12]; }   // pool carries scale.x = -1
      if (paint) { e.cr = m.color.r; e.cg = m.color.g; e.cb = m.color.b; }
      e.shape = it.shape || null; e.neg = !!it.neg; e.plain = it.plain || ""; e.env = m.envMap || null; e.er = e.eg = e.eb = 0; if (e.plain) plainNow(e); e.stamp = stampOf(o.geometry); if (e.shape) placeOf(e);
      e.idx = p.members.length;
      p.members.push(e);
      if (p.members.length > p.cap) grow(p, p.members.length);
      if (!p.sheet) p.dirty = true; e.listed = false; p.emptyAt = 0;
      rec.entries.push(e);
      if (it.isMerged && it.mergedSrcs) {
        for (let j = 0; j < it.mergedSrcs.length; j++) {
          const ms = it.mergedSrcs[j];
          rec.mergedSrcs.push({ o: ms.o, geo: ms.o.geometry, stamp: stampOf(ms.o.geometry), mat: ms.mat, paint: paint,
            cr: paint ? ms.mat.color.r : 0, cg: paint ? ms.mat.color.g : 0, cb: paint ? ms.mat.color.b : 0 });
        }
      }
      // car sphere: bounds every mesh's own sphere in world space
      const geo = it.isMerged ? it.geo : o.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const bs = geo.boundingSphere;
      _v.copy(bs.center).applyMatrix4(mw);
      const d = Math.sqrt((_v.x - rec.cx) * (_v.x - rec.cx) + (_v.y - rec.cy) * (_v.y - rec.cy) + (_v.z - rec.cz) * (_v.z - rec.cz));
      rad = Math.max(rad, d + bs.radius * mw.getMaxScaleOnAxis());
    }
    rec.r = rad;
    rec.inView = view ? sphereInView(rec) : true; rec.out = 0;
    for (let i = 0; i < rec.entries.length; i++) { const e = rec.entries[i]; if (e.pool.sheet) sheetNew(e.pool, e, rec.inView); }
    rec.lod = lod; rec.lodPending = lodPending;
    rec.cabOff = _cabOff; rec.hasCab = _cabSeen; c._cabWas = !_cabOff;
    _found.length = 0; _keys.length = 0; _sigs.length = 0; _geos.length = 0;
    grp.visible = false;
    c._proxy = true;
    proxies.push(rec);
    c._proxyRec = rec;
    return true;
  }

  /* WHAT HANGS ON A PARKED CAR MAY MOVE while it stands: a door, a lid, a hood somebody opens. Whoever opens one wakes the car,
     mostly; every one of them is looked at all the same, and the car is itself again in the picture where one has stirred. */
  function markHung(rec, grp) {
    const H = rec.hung, P = rec.pose; for (let i = 0; i < _found.length; i++) for (let q = _found[i]; q && q !== grp; q = q.parent) { if (H.indexOf(q) >= 0) break; H.push(q); const a = q.position, r = q.rotation; P.push(a.x, a.y, a.z, r.x, r.y, r.z); }
  }
  function hungStill(rec) {
    const H = rec.hung, P = rec.pose; for (let i = 0, k = 0; i < H.length; i++, k += 6) { const a = H[i].position, r = H[i].rotation; if (r.x !== P[k + 3] || r.y !== P[k + 4] || r.z !== P[k + 5] || a.x !== P[k] || a.y !== P[k + 1] || a.z !== P[k + 2]) return false; }
    return true;
  }
  // what an EXACT mover's last recompose saw beyond the group transform:
  // the body visual's attitude (springs) and the steer; the wheels only turn
  // while c.v is not 0, so a car stopped at a light costs a compare a frame
  function markExact(rec) {
    const c = rec.car, v = rec.vis;
    if (v) { rec.vpx = v.position.x; rec.vpy = v.position.y; rec.vpz = v.position.z; rec.vrx = v.rotation.x; rec.vry = v.rotation.y; rec.vrz = v.rotation.z; }
    rec.st = c._aiSteer || 0;
  }
  function exactSame(rec) {
    const c = rec.car, grp = c.group, v = rec.vis;
    if (c.v || c.pos.x !== rec.px || c.pos.z !== rec.pz || c.heading !== rec.ph) return false;
    if (grp.position.y !== rec.gy || grp.rotation.x !== rec.rx || grp.rotation.z !== rec.rz) return false;
    if ((c._aiSteer || 0) !== rec.st) return false;
    if (v && (v.position.x !== rec.vpx || v.position.y !== rec.vpy || v.position.z !== rec.vpz ||
        v.rotation.x !== rec.vrx || v.rotation.y !== rec.vry || v.rotation.z !== rec.vrz)) return false;
    return true;
  }
  function exactRec(rec) {
    if (exactSame(rec)) return;
    const c = rec.car, grp = c.group;
    rec.px = c.pos.x; rec.pz = c.pos.z; rec.ph = c.heading; rec.gy = grp.position.y; rec.rx = grp.rotation.x; rec.rz = grp.rotation.z;
    markExact(rec);
    grp.updateWorldMatrix(false, true);
    const E = rec.entries;
    for (let i = 0; i < E.length; i++) {
      const e = E[i], dst = e.m, src = (e.isMerged ? grp.matrixWorld : e.src.matrixWorld).elements;
      for (let k = 0; k < 16; k++) dst[k] = src[k];
      if (e.pool.neg) { dst[0] = -dst[0]; dst[4] = -dst[4]; dst[8] = -dst[8]; dst[12] = -dst[12]; }
      moved(e);
    }
    const w = grp.matrixWorld.elements;
    rec.cx = w[12]; rec.cy = w[13]; rec.cz = w[14];
  }
  // EXACT -> RELATIVE: freeze each entry's current pose relative to the car
  function toRelative(rec) {
    const grp = rec.car.group;
    grp.updateWorldMatrix(false, true);
    _gi.copy(grp.matrixWorld).invert();
    const E = rec.entries;
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      if (!e.rel) e.rel = new Float32Array(16);
      _rm.multiplyMatrices(_gi, e.src.matrixWorld);
      e.rel.set(_rm.elements);
    }
    rec.exact = false;
    rec.px = NaN;                                // recompose on the next move
  }
  // a moving proxy follows its car: every entry = car world x its relative matrix
  function moveRec(rec) {
    if (rec.exact) { exactRec(rec); return; }
    const c = rec.car, grp = c.group;
    if (c.pos.x === rec.px && c.pos.z === rec.pz && c.heading === rec.ph &&
        grp.position.y === rec.gy && grp.rotation.x === rec.rx && grp.rotation.z === rec.rz) return;
    rec.px = c.pos.x; rec.pz = c.pos.z; rec.ph = c.heading; rec.gy = grp.position.y; rec.rx = grp.rotation.x; rec.rz = grp.rotation.z;
    grp.updateMatrix();
    if (grp.parent) _gw.multiplyMatrices(grp.parent.matrixWorld, grp.matrix); else _gw.copy(grp.matrix);
    const E = rec.entries;
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      if (!e.rel) continue;
      _rm.fromArray(e.rel).premultiply(_gw);
      const dst = e.m, src = _rm.elements;
      for (let k = 0; k < 16; k++) dst[k] = src[k];
      if (e.pool.neg) { dst[0] = -dst[0]; dst[4] = -dst[4]; dst[8] = -dst[8]; dst[12] = -dst[12]; }
      moved(e);
    }
    const w = _gw.elements;
    rec.cx = w[12]; rec.cy = w[13]; rec.cz = w[14];
  }

  /* RELEASE: the car draws itself again (group shown), instances gone. */
  function release(c) {
    if (!c || !c._proxy) return;
    const rec = c._proxyRec;
    c._proxy = false; c._proxyRec = null;
    if (c.group) { c.group.visible = true; c.group.userData._handoffAt = performance.now(); }
    if (!rec) return;
    dropEntries(rec);
    if (rec.mergedSrcs) rec.mergedSrcs.length = 0;
    rec.hid.length = 0; rec.hung.length = 0; rec.pose.length = 0; rec.car = null; rec.vis = null; rec.mover = false; rec.exact = false;
    const k = proxies.indexOf(rec);
    if (k >= 0) { proxies[k] = proxies[proxies.length - 1]; proxies.pop(); }
    freeRecs.push(rec);
  }
  // every piece of his out of its pool
  function dropEntries(rec) {
    for (let i = 0; i < rec.entries.length; i++) {
      const e = rec.entries[i], p = e.pool, mem = p.members;
      const last = mem.pop();                    // swap-remove
      if (last !== e) { mem[e.idx] = last; last.idx = e.idx; }
      if (!p.sheet || !mem.length) p.dirty = true; else sheetOut(p, e, rec.inView || listedWhole(p));
      if (e.shape) { ST.free.push(e.place); e.shape.used--; e.shape.last = frame; shapeFree(e.shape); e.shape = null; e.place = 0; e.plain = ""; }
      e.pool = null; e.rec = null; e.src = null; e.mat = null; e.geo = null; e.idx = -1; e.isMerged = false;
      if (e.rel) e.rel = null;
      freeEntries.push(e);
    }
    rec.entries.length = 0;
  }
  function releaseAll() {
    while (proxies.length) {
      const r = proxies[proxies.length - 1];
      if (r.car) release(r.car); else proxies.pop();
    }
  }


  /* THE CAR A STREET AWAY (CBZ.carForms) ------------------------------------------------------------------------------------
     A body is ten to twenty-five thousand triangles and takes its time to be built. What a car was without one, two hundred
     triangles of another make (frontier/far_forms.js), is good for a few points on the screen and was seen from across the
     street. So the finished bodies are also kept as they look from outside: assets/cars/forms.bin (tools/frontier-mid-cars.mjs),
     form 0 the body to five centimetres, form 1 to twelve. Every piece goes into the pool of the very material the body wears,
     by the same shader, light and lamps, so there is no other look to change into, and hardly a draw more.
     The file is packed car by car and opened as cars come: what is in use stands in the shape texture and nowhere else.
       show(c, form)   draw him so from now on, where he is; false: his form is not here yet (it is being fetched)
       ready(c, form)  could it be shown in this very frame
       fetch(c, form)  he will be wanted soon
       hide(c)  has(c)  knows(c)  begin() / end(): whom nobody showed in between is let go
     Who sits in him is who his body will be built with (vehicles.js carCrewFar). */
  const FORM = { H: null, asked: false, buf: null, at: 0, cars: new Map(), men: new Map(), of: new WeakMap(), styles: null, recs: [], pass: 0, open: 0, soon: null };
  function formFile() {
    if (FORM.asked) return; FORM.asked = true;
    if (typeof fetch !== "function" || typeof DecompressionStream !== "function" || typeof Response !== "function") return;
    fetch("assets/cars/forms.bin?v=forms1231").then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(function (b) {
      const n = new DataView(b).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
      for (const k in H.cars) { const q = H.cars[k]; FORM.cars.set(k, { name: k, r: q.r, seats: q.s.map(function (a) { return { id: a[0], isDriver: !!a[1], side: a[2], row: a[3], x: a[4], y: a[5], z: a[6], eye: a[7], roof: a[8] }; }), f: q.f.map(function (a) { return pack(a, a[3]); }) }); }
      for (const k in H.people) { const a = H.people[k]; FORM.men.set(k, Object.assign(pack(a, [{ k: "man", a: a[3] }]), { eye: a[4], top: a[5] })); }
      FORM.buf = b; FORM.at = 4 + n; FORM.H = true;
    }).catch(function (e) { console.warn("[car forms]", e); FORM.asked = false; FORM.soon = performance.now() + 20000; });
  }
  const pack = function (a, L) { return { off: a[0], len: a[1], n: a[2], wait: false, bad: false, raw: null, parts: L.map(function (q) { return { k: q.k, p: q.p || null, h: q.h, e: q.e, d: q.d, r: q.r, a: q.a, box: null, x: null }; }) }; };
  // its corners, unpacked (off the main thread, a millisecond or two later)
  function unpackForm(P) {
    if (P.wait || P.bad || FORM.open >= 6) return; P.wait = true; FORM.open++;
    new Response(new Response(new Uint8Array(FORM.buf, FORM.at + P.off, P.len)).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer().then(function (b) { P.raw = b; }).catch(function (e) { P.bad = true; console.warn("[car forms]", e); }).then(function () { P.wait = false; FORM.open--; });
  }
  const standing = function (q) { return q.box && q.box.own ? q.box.own : null; };
  // all of it in the shape texture? What is not goes there now, as much as a frame takes
  function formReady(P) {
    let all = true;
    for (let i = 0; i < P.parts.length; i++) {
      const q = P.parts[i], s = standing(q); if (s) { s.last = frame; continue; }
      if (!P.raw) { unpackForm(P); return false; }
      const a = q.a, n = a[1]; if (AT.took && AT.took + n > WEIGH) { all = false; continue; }
      if (!AT.d) sheetGrow(AT, ROW, 32, true); const at = shapeRoom(n); if (at < 0) { all = false; continue; }
      AT.took += n; AT.d.set(new Uint32Array(P.raw, a[0] * 16, n * 4), at * 4); sheetSent(AT, ROW, at, n);
      if (!q.x) q.x = new Uint16Array(P.raw.slice(P.n * 16 + a[2] * 2, P.n * 16 + (a[2] + a[3]) * 2));
      const box = q.box = { v: 0, body: null, own: null }; AT.all.add(box.own = { at: at, n: n, scale: a[4], hue: a[5], idx: q.x, used: 0, gone: false, last: frame, r: box, k: "own" });
    }
    if (all) P.raw = null; return all;
  }
  // whose form is his: by his model's name, else the first of his style
  function formOf(c) {
    if (!FORM.H || !c || c._indoorCar || !c.group) return null; const m = c.model; if (!c._deferred && c.group.userData.carVisual === c.group) return null;
    if (!m) return FORM.cars.get("") || null; let F = FORM.cars.get(m.name); if (F) return F; F = FORM.of.get(m); if (F !== undefined) return F;
    const inf = CBZ.cityInferCarStyle, E = CBZ.cityEcon; F = null;
    if (inf && E && E.CARS && m.body !== "boat") { if (!FORM.styles) { FORM.styles = new Map(); for (const q of E.CARS.concat(E.SPECIAL_VEHICLES || [])) { const w = FORM.cars.get(q.name); if (w && !FORM.styles.has(inf(q))) FORM.styles.set(inf(q), w); } } F = FORM.styles.get(inf(m)) || null; }
    FORM.of.set(m, F); return F;
  }
  /* HIS PAINT, by colour. The catalogue's bodies differ a little in gloss, each a pool of its own; here they go by three, dull
     work paint, a street car's, a deep one, so that a street of fifteen models is not fifteen draws. */
  const COATS = [{ metalness: 0.045, roughness: 0.56, envMapIntensity: 0.6, clearcoatRoughness: 0.09 }, { metalness: 0.06, roughness: 0.52, envMapIntensity: 0.78, clearcoatRoughness: 0.078 }, { metalness: 0.072, roughness: 0.41, envMapIntensity: 1.08, clearcoatRoughness: 0.042 }];
  const formPaints = new Map();
  function formPaint(p, hex, asIs) {                // (asIs: a police car's white doors, the colour as it stands on them)
    const w = p[2] < 0.7 ? 0 : p[2] < 0.92 ? 1 : 2, k = w + "|" + hex + (asIs ? "|" : ""); let q = formPaints.get(k); if (q) return q;
    if (formPaints.size > 300) formPaints.clear();
    const m = CBZ.vehicleMat("paint", hex), P = COATS[w]; m._paintResponse = P; m.metalness = P.metalness; m.roughness = P.roughness; m.envMapIntensity = P.envMapIntensity; m.clearcoatRoughness = P.clearcoatRoughness;
    if (asIs) { m.color.setHex(hex); m.emissive.setHex(0); } else if (CBZ.carPaintFinish) CBZ.carPaintFinish(m, hex); m._shared = true; formPaints.set(k, q = m); return q;
  }
  // the material of a piece: the one his body wears
  function formMat(q, c, hex) {
    switch (q.k) {
      case "paint": return formPaint(q.p, hex);
      case "coat": return formPaint(q.p, q.h, true);
      case "gloss": { const h = ownHook(CBZ.vehicleMat("chrome")); if (h && !hookIds.has(h)) hookIds.set(h, hookIds.size + 1); return getTrimMat(true, q.e, CBZ.ENV || null, h ? [h] : []); }
      case "plain": return getTrimMat(false, 1, null, []);
      case "cabin": return CBZ.cityCabinMat ? CBZ.cityCabinMat() : null;
      case "glass": return CBZ.vehicleMat("autoGlass", 0x02080f);
      case "lens": return CBZ.carParts.lens();
      case "front": return CBZ.vehicleMat("lightFront");
      case "tail": { const m = CBZ.vehicleMat("lightTail"); return c._brakeOn && CBZ.carBrakeMat ? CBZ.carBrakeMat(m) : m; }
      case "cab": { const L = CBZ.carParts.cabLamp(); return L ? c._cabDark ? L.off : L.on : null; }
      case "decal": return CBZ.emergencyKit && CBZ.emergencyKit.decalOf ? CBZ.emergencyKit.decalOf(q.d.replace("#", c.model && c.model.unit || "7")) : null;
      case "man": return CBZ.cityOccMat ? CBZ.cityOccMat() : null;
    }
    return null;
  }
  const PICS = { cabin: 1, cab: 1, decal: 1 }, _want = [], _crew = [], NOBODY = [];
  // the pool of a piece, or null: it is being warmed
  function formPool(w, q, c, hex) {
    const m = w.m = formMat(q, c, hex); if (!m) return undefined; const paint = isPaint(m), sig = paint ? paintKey(m) : null, order = q.k === "glass" ? 1 : 0;
    w.plain = paint || PICS[q.k] ? "" : classOf(m); w.paint = paint; w.q = q;
    const key = "S|" + (sig || w.plain || "M" + m.id) + "|00|" + order + "|p"; let p = pools.get(key);
    if (!p) { const o = { material: m, castShadow: false, receiveShadow: false, renderOrder: order }; if (!canCreatePool(o, paint, false, sig)) return null; p = getPool(key, o, null, paint, false, sig, true, w.plain); }
    p.emptyAt = p.members.length ? 0 : frame; return p.warmUntil ? null : p;
  }
  function formHex(c) { const u = c.group.userData; return u.paintHex != null ? u.paintHex : c.color != null ? c.color : 0x808890; }
  const ridden = function (c) { return !!(c.player || c.ai || c.npcDriver && !c.npcDriver.dead); };
  // everything he is drawn of: -> _want, or false if something of it is not here yet
  function formParts(c, F, form) {
    _want.length = 0; if (!formReady(F.f[form])) return false; const hex = formHex(c), rides = ridden(c); let bike = false, all = true;
    for (const q of F.f[form].parts) { if (q.r) { bike = true; if (!rides) continue; } const w = { m: null, plain: "", paint: false, q: q, p: null, seat: null, man: null }; w.p = formPool(w, q, c, hex); if (w.p === undefined) continue; if (!w.p) all = false; _want.push(w); }
    if (!bike && CBZ.carCrewFar) for (const [S, name] of CBZ.carCrewFar(c, F.seats)) { const P = FORM.men.get(name); if (!P) continue; if (!formReady(P)) { all = false; continue; } const w = { m: null, plain: "", paint: false, q: P.parts[0], p: null, seat: S, man: P }; w.p = formPool(w, P.parts[0], c, hex); if (w.p === undefined) continue; if (!w.p) all = false; _want.push(w); }
    return all && ST.end - ST.free.length + _want.length < 16000;
  }
  // what of him can change while he drives: other paint, somebody in or out, another sky, another form
  function formSame(rec, c, F, form) { return rec.F === F && rec.form === form && rec.hex === formHex(c) && rec.env === CBZ.ENV && rec.rides === ridden(c) && rec.crew === (c.occ || c._crewAt || null) && rec.left === c._left && rec.dark === !!c._cabDark && (!rec.gone || rec.gone === goneOf(c)); }
  const goneOf = function (c) { let n = 1; if (c.occ) for (const s of c.occ.seats) n = n * 2 + (s.gone ? 1 : 0); return n; };
  function formShow(c, form) {
    const F = formOf(c); if (!F || !sheetOn() || !ready()) return false; let rec = c._formRec;
    if (!rec || !formSame(rec, c, F, form)) {
      if (!formParts(c, F, form)) { if (!rec || rec.F !== F) return false; }      // (he stays as he is till it is)
      else {
        if (rec) dropEntries(rec); else { rec = c._formRec = { car: c, entries: [], inView: false, out: 0, cx: 0, cy: 0, cz: 0, r: 0, px: NaN, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, tail: null, pass: 0 }; FORM.recs.push(rec); }
        rec.F = F; rec.form = form; rec.hex = formHex(c); rec.env = CBZ.ENV; rec.rides = ridden(c); rec.crew = c.occ || c._crewAt || null; rec.left = c._left; rec.dark = !!c._cabDark; rec.gone = goneOf(c); rec.r = F.r; rec.px = NaN; rec.tail = null; rec.out = 0;
        for (const w of _want) {
          const e = newEntry(), m = w.m; e.pool = w.p; e.rec = rec; e.src = null; e.mat = m; e.geo = null; e.paint = w.paint; e.neg = false; e.isMerged = false; e.shape = standing(w.q); e.plain = w.plain; e.env = m.envMap || null; e.er = e.eg = e.eb = 0; e.cr = e.cg = e.cb = 1; e.ro = 1; e.me = 0; e.en = 1; e.rel = null;
          if (w.paint) { e.cr = m.color.r; e.cg = m.color.g; e.cb = m.color.b; } if (w.plain) plainNow(e); if (w.q.k === "tail") rec.tail = e;
          if (w.seat) { const S = w.seat, k = Math.max(0.5, Math.min(Math.max(0.55, Math.min(1, (S.eye - S.y) / w.man.eye)), (S.roof - 0.045 - S.y) / w.man.top)); e.rel = new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, S.x, S.y, S.z, 1]); }
          placeOf(e); e.listed = false; e.idx = w.p.members.length; w.p.members.push(e); w.p.emptyAt = 0; rec.entries.push(e);
        }
        formMove(rec); rec.inView = FORM.view ? sphereInView(rec) : true; for (const e of rec.entries) sheetNew(e.pool, e, rec.inView);
        _want.length = 0; rec.pass = FORM.pass; return true;
      }
    }
    rec.pass = FORM.pass; formMove(rec);
    if (FORM.view) inLens(rec);
    // (his brakes, and the lamps by night)
    if (rec.tail) { const m = CBZ.vehicleMat("lightTail"), w = c._brakeOn && CBZ.carBrakeMat ? CBZ.carBrakeMat(m) : m; if (rec.tail.mat !== w) { rec.tail.mat = w; if (plainNow(rec.tail)) writePlace(rec.tail); } }
    if (((frame + rec.entries.length + (c._farRow | 0)) & 15) === 0) for (const e of rec.entries) if (e.plain && plainNow(e)) writePlace(e);
    return true;
  }
  function formMove(rec) {
    const grp = rec.car.group, p = grp.position, r = grp.rotation; if (p.x === rec.px && p.y === rec.py && p.z === rec.pz && r.x === rec.rx && r.y === rec.ry && r.z === rec.rz) return;
    rec.px = p.x; rec.py = p.y; rec.pz = p.z; rec.rx = r.x; rec.ry = r.y; rec.rz = r.z;
    grp.updateMatrix(); if (grp.parent) _gw.multiplyMatrices(grp.parent.matrixWorld, grp.matrix); else _gw.copy(grp.matrix); const w = _gw.elements; rec.cx = w[12]; rec.cy = w[13]; rec.cz = w[14];
    for (const e of rec.entries) { const s = e.rel ? _rm.fromArray(e.rel).premultiply(_gw).elements : w, d = e.m; for (let k = 0; k < 16; k++) d[k] = s[k]; writePlace(e); }
  }
  function formHide(c) { const rec = c && c._formRec; if (!rec) return; dropEntries(rec); c._formRec = null; const i = FORM.recs.indexOf(rec); if (i >= 0) { FORM.recs[i] = FORM.recs[FORM.recs.length - 1]; FORM.recs.pop(); } }
  CBZ.carForms = {
    on: function () { return !!FORM.H && sheetOn(); },
    show: formShow, hide: formHide, knows: function (c) { return !!formOf(c) && sheetOn(); }, has: function (c) { return !!(c && c._formRec); },
    ready: function (c, form) { const F = formOf(c); if (!F || !sheetOn() || !ready()) return false; if (c._formRec && c._formRec.F === F) return true; const ok = formParts(c, F, form); _want.length = 0; return ok; },
    fetch: function (c, form) { const F = formOf(c); if (F && sheetOn()) formReady(F.f[form]); },
    begin: function () { if (!FORM.H) { if (!(FORM.soon > performance.now())) formFile(); } FORM.pass++; FORM.view = scratch() && frustumReady(); },
    end: function () { for (let i = FORM.recs.length - 1; i >= 0; i--) if (FORM.recs[i].pass !== FORM.pass) formHide(FORM.recs[i].car); },
    stats: function () { let seen = 0, tris = 0; const by = [0, 0]; for (const r of FORM.recs) { by[r.form]++; if (r.inView) { seen++; for (const e of r.entries) tris += e.shape.idx.length / 3; } } return { cars: FORM.recs.length, form: by, seen: seen, tris: Math.round(tris), corners: AT.end, texture: AT.d ? AT.d.byteLength : 0, places: ST.end - ST.free.length }; },
  };

  // Is this proxy still exactly the car it was captured from? `deep`: down to each of its pieces (a lamp
  // lit, a dent), sixty things a car: every picture within 30 m, further off one in four.
  function stillExact(rec, deep, d2) {
    const c = rec.car, grp = c.group;
    if (!grp || grp.visible !== false || !grp.parent || c.dead) return false;
    if (!rec.mover) {
      if (c.pos.x !== rec.px || c.pos.z !== rec.pz || c.heading !== rec.ph || !hungStill(rec)) return false;
      if (grp.position.x !== rec.gx || grp.position.y !== rec.gy || grp.position.z !== rec.gz) return false;
      if (grp.rotation.x !== rec.rx || grp.rotation.y !== rec.ry || grp.rotation.z !== rec.rz) return false;
    }
    const vis = (grp.userData && grp.userData.carVisual) || null;
    if (vis && vis === rec.vis && vis.children.length !== rec.vch) { _rekeyMiss = true; return false; }      // (a cabin was hung in it, or a cockpit: back in the pools at once)
    if (vis !== rec.vis || (!rec.mover && grp.children.length !== rec.gch)) return false;
    const sl = CBZ.cityCarSleepable;
    if (!rec.mover && sl && !sl(c)) return false;
    if (rec.mover && moverRefused(c, d2 != null ? d2 : carDist2(c))) return false;
    if (!deep) return true;
    const H = rec.hid;
    for (let i = 0; i < H.length; i++) if (H[i].visible !== false) return false;
    const E = rec.entries;
    for (let i = 0; i < E.length; i++) {
      const e = E[i], o = e.src;
      if (e.plain) { if (e.mat.transparent || (e.mat.envMap || null) !== e.env) { _matSwap = true; return false; } if (plainNow(e)) writePlace(e); }      // (it belongs to another class now: a sky came to it, or it is glass)
      if (e.isMerged) continue;
      if (o.geometry !== e.geo || o.visible === false || !o.parent || e.shape && stampOf(e.geo) !== e.stamp) return false;      // (dented where it stands: itself again)
      if (o.material !== e.mat && !rekey(e)) { _matSwap = true; return false; }
      if (e.paint) { const col = e.mat.color; if (col.r !== e.cr || col.g !== e.cg || col.b !== e.cb) return false; }
    }
    const MS = rec.mergedSrcs;
    if (MS && MS.length) {
      for (let i = 0; i < MS.length; i++) {
        const ms = MS[i], o = ms.o;
        if (stampOf(ms.geo) !== ms.stamp) return false; if (o.geometry !== ms.geo || o.visible === false || !o.parent || o.material !== ms.mat) { _matSwap = true; return false; }
        if (ms.paint) { const col = ms.mat.color; if (col.r !== ms.cr || col.g !== ms.cg || col.b !== ms.cb) return false; }
      }
    }
    return true;
  }
  /* A MATERIAL SWAP ON A MOVING CAR IS A POOL MOVE, NOT A RELEASE. The brake
     lamps flip their meshes between two shared materials (vehicles.js
     setBrake) many times a minute in traffic; releasing on every flip would
     put the car back to ~22 draws for two seconds each time. The entry moves
     to the (geometry, new material) pool instead. A pool that does not exist
     yet is made (rate-limited, it warms like any other) and the car draws
     itself until it has: _rekeyMiss asks frameTick for a short retry. */
  let _rekeyMiss = false, _matSwap = false;
  function rekey(e) {
    const o = e.src, m = o.material, p0 = e.pool;
    if (e.paint || !m || Array.isArray(m) || !matOk(m) || isPaint(m)) return false;
    if (p0.sheet && wearsPicture(m) !== wearsPicture(e.mat)) return false;
    const plain = p0.sheet ? classOf(m) : ""; if (plain && plain === e.plain) { e.mat = m; e.env = m.envMap || null; if (plainNow(e)) writePlace(e); return true; }      // (a lamp lit or out: only what its place says)
    const key = (p0.sheet ? "S" : p0.geo.id) + "|" + (plain || "M" + m.id) + "|" + (p0.cast ? 1 : 0) + (p0.recv ? 1 : 0) + "|" + p0.order + "|" + (p0.neg ? "n" : "p");
    const p = pools.get(key);
    if (!p) {
      if (canCreatePool(o, false, p0.neg, null)) {
        const np = getPool(key, o, p0.geo, false, p0.neg, null, p0.sheet, plain);
        if (np.warmUntil) { _rekeyMiss = true; return false; }
      } else {
        _rekeyMiss = true;
        return false;
      }
    }
    const p2 = pools.get(key);
    if (!p2 || p2.warmUntil) { _rekeyMiss = true; return false; }
    const mem = p0.members, last = mem.pop();   // swap-remove from the old pool
    if (last !== e) { mem[e.idx] = last; last.idx = e.idx; }
    const seen = e.rec.inView; if (!p0.sheet || !mem.length) p0.dirty = true; else sheetOut(p0, e, seen || listedWhole(p0));
    e.listed = false; e.pool = p2; e.mat = m; e.env = m.envMap || null; e.plain = plain; if (plain) plainNow(e); else e.er = e.eg = e.eb = 0; if (p0.sheet) writePlace(e); e.idx = p2.members.length;
    p2.members.push(e);
    if (p2.members.length > p2.cap) grow(p2, p2.members.length);
    if (p2.sheet) sheetNew(p2, e, seen); else p2.dirty = true; p2.emptyAt = 0;
    return true;
  }

  // THE LAST WORD BEFORE THE DRAW: validate, cull, upload.
  function frameTick() {
    frame++;
    newPoolsThisFrame = 0; AT.took = 0;
    if (casts() !== CASTS) { CASTS = !CASTS; for (let i = 0; i < poolList.length; i++) if (poolList[i].cast) poolList[i].dirty = true; }
    newShadersThisFrame = 0;
    if (poolList.length) wrapRender();
    const g = CBZ.game;
    // every vehicle world (config.js CBZ.VEHICLE_MODES: the island parks its
    // whole street through these pools too); a world switch lets every proxy go
    const live = !!(g && (CBZ.vehicleModeOn ? CBZ.vehicleModeOn(g.mode) : g.mode === "city"));
    if (!live || g.mode !== lastMode) {
      lastMode = g ? g.mode : null;
      if (proxies.length) releaseAll();
      while (FORM.recs.length) formHide(FORM.recs[0].car);
      for (let i = 0; i < poolList.length; i++) if (poolList[i].dirty) rebuild(poolList[i]);
      if (!live) return;
    }
    if (!proxies.length && !poolList.length) return;
    const view = scratch() && frustumReady();
    const SD0 = sleepD2(), MD0 = moverD2();
    let swapBudget = 1;
    for (let i = proxies.length - 1; i >= 0; i--) {
      const rec = proxies[i];
      if (i >= proxies.length) continue;          // a release above swapped the list
      const c = rec.car;
      if (!c) { proxies[i] = proxies[proxies.length - 1]; proxies.pop(); continue; }
      // something changed the car: it draws itself. For one-off material swaps
      // (e.g. quality.js / gfx.js switching Standard <-> Lambert across all 120
      // cars), retry in 2 frames so cars re-proxy immediately instead of drawing
      // 1,100+ raw meshes for 10 seconds; only flashing lightbars (4+ swaps in
      // 60 frames) back off to 120 frames.
      _rekeyMiss = false; _matSwap = false;
      const d2 = carDist2(c);
      const deep = rec.mover ? (((frame + i) & (d2 > 3600 ? 15 : d2 > 1296 ? 7 : 3)) === 0 || !!rec.dirty || !!c._proxyDirty) : ((frame + i) & 31) === 0;
      if (!stillExact(rec, deep, d2)) {
        release(c);
        if (_rekeyMiss) {
          c._proxyRetry = frame + 3;
        } else if (_matSwap) {
          if (frame - (c._matSwapF || 0) > 60) { c._matSwapF = frame; c._matSwapN = 1; }
          else c._matSwapN = (c._matSwapN || 0) + 1;
          c._proxyRetry = frame + (c._matSwapN >= 4 ? 120 : 2);
        } else {
          c._proxyRetry = frame + 120;
        }
        continue;
      }
      const body = bodyOf(c), SD2 = Math.min(SD0, body), MD2 = Math.min(MD0, body);
      if (rec.mover) {
        // near again: the real car draws itself; past the fog: hidden (vehicles.js's cull)
        if (d2 < MOVE_OUT2) { release(c); continue; }
        if (d2 > MD2) { release(c); if (c.group) c.group.visible = false; continue; }
        if (rec.exact ? d2 > EXACT_OUT2 : d2 < EXACT_IN2) {
          if (rec.exact) toRelative(rec);
          else if (rec.mergedSrcs && rec.mergedSrcs.length) {
            if (swapBudget > 0 && (!c._proxySwF || frame - c._proxySwF > 20)) {
              swapBudget--;
              c._proxySwF = frame;
              release(c);
              if (!acquire(c, true) && c.group) c.group.visible = true;
              continue;
            }
          } else { rec.exact = true; rec.px = NaN; }
        }
        moveRec(rec);
      } else {
        if (d2 < PROXY_OUT2) { release(c); continue; }
        if (d2 > SD2) {
          release(c);
          if (CBZ.citySleepCar) CBZ.citySleepCar(c);  // hidden past the ring, exactly like vehicles.js would next frame
          continue;
        }
      }
      // crossed the LOD switch (carlod.js, hysteresis in pixel space), or a
      // far-tier LOD it was waiting on has landed: re-proxy on the right tier.
      // If the other tier's pools are still warming, acquire() refuses and the
      // car draws itself at full detail until vehicles.js re-proxies it.
      const L = CBZ.carLod;
      // ...or has come where its other cabin is the one to show
      const cabFlip = rec.hasCab && cabWhole(c, d2, !rec.cabOff) === rec.cabOff;
      if (swapBudget > 0 && (!c._proxySwF || frame - c._proxySwF > 20) && (cabFlip || (L && (L.wantLod(d2, rec.lod) !== rec.lod || (rec.lodPending && (frame & 63) === 0))))) {
        swapBudget--;
        c._proxySwF = frame;
        const mv = rec.mover;
        release(c);
        if (!acquire(c, mv) && mv && c.group) c.group.visible = true;   // (a mover that cannot re-proxy draws itself)
        continue;
      }
      if (view && (rec.mover || _viewChanged || rec.out > 0 || ((frame + i) & 3) === 0)) {
        inLens(rec);
      }
    }
    for (let i = poolList.length - 1; i >= 0; i--) {
      const p = poolList[i];
      if (p.warmUntil && frame >= p.warmUntil && poolLinked(p)) { p.warmUntil = 0; p.dirty = true; p.emptyAt = 0; }
      if (p.dirty) rebuild(p);
      // an empty pool is kept a while (a car re-proxies on the next block);
      // one empty for ~10 s at 60 fps goes, so crashed/one-off buckets don't pile up
      if (!p.members.length && p.emptyAt && frame - p.emptyAt > 600) dropPool(p);
    }
    sendPlaces();
  }
  if (CBZ.onAlways) CBZ.onAlways(999.5, frameTick);

  // city/cctv.js: a second camera may look where the player is not.
  CBZ.carInstanceFullDraw = function () {
    if (!poolList.length) return;
    fullDraw = true;
    for (let i = 0; i < poolList.length; i++) rebuild(poolList[i]);
    fullDraw = false; sendPlaces(); _whole = true;
    for (let i = 0; i < poolList.length; i++) poolList[i].dirty = true;   // recompacted before the main draw
  };

  CBZ.carInstances = {
    acquire: acquire, release: release, releaseAll: releaseAll,
    MOVE_R: MOVE_R, MOVE_IN2: MOVE_IN2, MOVE_OUT2: MOVE_OUT2,
    PROXY_IN: PROXY_IN, PROXY_OUT: PROXY_OUT,
    _frameTick: frameTick,                       // exposed for the pure-node bookkeeping check
  };
  CBZ.carInstanceAudit = function () {
    let instances = 0, drawn = 0, drawnPools = 0, tris = 0;
    for (let i = 0; i < poolList.length; i++) {
      const p = poolList[i];
      instances += p.members.length;
      if (p.sheet) { if (p.mesh.visible && p.nIn > 0) { drawnPools++; tris += p.nIn / 3; for (const e of p.members) if (e.rec.inView) drawn++; } }
      else if (p.mesh.visible && p.mesh.count > 0) {
        drawnPools++; drawn += p.mesh.count;
        const g = p.geo, n = g.index ? g.index.count : g.attributes.position.count;
        tris += (n / 3) * p.mesh.count;
      }
    }
    return { proxied: proxies.length, pools: poolList.length, drawnPools: drawnPools, instances: instances,
      drawnInstances: drawn, drawnTris: Math.round(tris), paintMaterials: paintMats.size };
  };
})();
