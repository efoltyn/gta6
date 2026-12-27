/* ============================================================
   world/building_dress.js — WHAT A CITY ROOF IS MADE OF, AND WHAT
   STANDS ON IT.

   Any window above the third floor looks down on a block of these. Two
   things make one: its skin, and what a building's services need on it.
   Not a scatter pass: dishes, aerials and boxes strewn about are junk.

   1. THE ROOF DECK (CBZ.roofDeckMaterial). A granulated modified-bitumen
      cap sheet: 1 m rolls with torched side laps and staggered end laps and
      mineral granule speckle (world/textures_surface.js "roofing", baked
      once), projected in WORLD METRES so every roof carries the sheet at
      real scale. On top of that, in-shader: repair patches, dirt
      banked against the parapet, ponding stains with tide marks where
      water sits after rain, and a per-building membrane family (grey cap
      sheet, sun-faded light grey, tan granules, a newer dark re-roof). It
      is the roof slab's OWN material (city/buildings.js passes it to the
      slab lbox), so it costs no extra geometry, and it is a Standard
      material so the low sun rakes across the laps like it does on the
      promoted walls around it.

   2. ROOF PLANT, PLACED LIKE A BUILDING SERVICES ENGINEER WOULD. Not a
      lattice. One pass per roof, AFTER elevators.js / roofloot.js /
      the helipad have claimed their ground, so nothing lands on a lift
      headhouse, a stash, a fire-escape bridge, a helipad, a roof billboard
      or the spawn point at the slab centre. Every roof gets what that
      building actually needs:
        · roof drains (cast-iron dome strainers in a lead sump) - every roof
        · plumbing vent stacks through flashing boots, clustered over the
          wet stack - every roof
        · packaged rooftop units (curb, louvred condenser coil, top fan
          with guard, service panels, rain hood, disconnect, a yellow gas
          line on a pipe stand) - sized by roof area, 0 to 3
        · an upblast exhaust fan on a curb (kitchens, toilets) - most
        · domed skylights in a row down the long axis - some low-rises
        · a roof hatch where there is no stair to the roof
        · a timber water tank on a braced steel stand - rare, 3-6 storeys
      The shapes are world/wallfix.js's; this file says what stands where.
      All of it is instanced per prototype (the big pieces in 400 m cells,
      frustum- and fog-culled per cell; the small ones one pool each), the big
      pieces carry y-gated colliders pushed into b.colliders (so demolition
      splices them with the building), and a building that collapses takes
      its plant with it (the batchHideGroup / batchShowGroup wrap below,
      the same seam city/localinst.js uses).

   3. The PRISON FACADE PASS (unchanged, bottom of file).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const DK = CBZ.detailKit || null;          // DK.proto: many parts -> one vertex-coloured geometry

  // =====================================================================
  //  1. THE ROOF DECK MATERIAL
  // =====================================================================
  const DECK_TILE = 6.0;                      // metres per "roofing" tile (textures_surface.js)
  /* WHICH MEMBRANE A ROOF WEARS, by its middle. Asked twice: on the GPU by the roof itself (below), and here by its copy that is
     seen from the air (city/metro_fabric.js deckOf). The sine hash this was is another number on every GPU, so the copy could
     only guess, and a dark roof turned white on the way in. Whole numbers under 1024 and one fract say the same to both. */
  const TINTS = [[0.46, 1, 1, 1], [0.70, 1.20, 1.19, 1.16], [0.86, 1.13, 1.03, 0.86], [2, 0.74, 0.74, 0.76]];
  const kin = (v) => { const q = Math.floor(v * 0.5 + 0.137); return ((q % 1024) + 1024) % 1024; };
  CBZ.roofDeckTint = function (x, z) {
    const k = kin(x) * 0.6180340 + kin(z) * 0.7548777, f = k - Math.floor(k);
    for (const t of TINTS) if (f < t[0]) return t;
    return TINTS[0];
  };
  let _deck = null;
  CBZ.roofDeckMaterial = function () {
    if (_deck) return _deck;
    const q = CBZ.qualityLevel == null ? 2 : CBZ.qualityLevel;
    let maps = null;
    try { maps = CBZ.surfaceMaps ? CBZ.surfaceMaps("roofing", { repeat: 1, res: q <= 1 ? 256 : 512 }) : null; } catch (e) { maps = null; }
    const m = new THREE.MeshStandardMaterial({
      // with the baked sheet the colour lives in the map; without it (tier 0,
      // textures off) a mid grey membrane, never the old near-white slab
      color: maps ? 0xffffff : 0x6f6c66,
      vertexColors: true,                     // the slab's fake-AO shading (buildings.js shadeGeo)
      roughness: 0.93, metalness: 0.0,
      envMapIntensity: 0.5,
    });
    if (maps) {
      m.map = maps.map;
      m.normalMap = maps.normalMap;
      m.normalScale.set(0.9, 0.9);
      m.roughnessMap = maps.roughnessMap;
    }
    m._shared = true;
    m.onBeforeCompile = function (sh) {
      const v = sh.vertexShader, f = sh.fragmentShader;
      if (v.indexOf("#include <project_vertex>") < 0 || f.indexOf("#include <map_fragment>") < 0
        || f.indexOf("#include <roughnessmap_fragment>") < 0) return;
      sh.vertexShader = v
        .replace("#include <common>",
          "#include <common>\nvarying vec4 rdLH;\nvarying vec4 rdTK;\nvarying float rdUpV;\n#ifdef DECK_SHEET\nattribute vec4 aDeckL;\nattribute vec2 aDeckC;\n#endif")
        .replace("#include <project_vertex>",
          "#include <project_vertex>\n" +
          "  {\n" +
          "    vec3 rdW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\n" +
          "    vec3 rdN = normalize( mat3( modelMatrix ) * normal );\n" +
          "    rdUpV = step( 0.5, rdN.y );\n" +
          // the slab is a scaled unit box: local position x scale = metres
          // from the slab centre, and half the scale is the half-extent
          "    vec2 rdS = vec2( length( modelMatrix[0].xyz ), length( modelMatrix[2].xyz ) );\n" +
          "    rdLH = vec4( position.xz * rdS, 0.5 * rdS );\n    vec2 rdC0 = modelMatrix[3].xz;\n" +
          // (many roofs on one sheet, core/drawpack.js: each corner brings its own slab along)
          "#ifdef DECK_SHEET\n    rdLH = aDeckL; rdC0 = aDeckC;\n#endif\n" +
          // ONE value per roof (its centre), so the membrane family is a
          // property of the building, not a noise field across it
          "    float rdK = fract( dot( mod( floor( rdC0 * 0.5 + 0.137 ), 1024.0 ), vec2( 0.6180340, 0.7548777 ) ) );\n" +
          "    vec3 rdTint = rdK < 0.46 ? vec3( 1.0 )\n" +
          "           : ( rdK < 0.70 ? vec3( 1.20, 1.19, 1.16 )\n" +          // sun-faded light grey cap sheet
          "           : ( rdK < 0.86 ? vec3( 1.13, 1.03, 0.86 )\n" +          // tan granules
          "           :                vec3( 0.74, 0.74, 0.76 ) ) );\n" +     // a newer dark re-roof
          "    rdTK = vec4( rdTint, rdK );\n" +
          "    vec3 rdA = abs( rdN );\n" +
          "    vec2 rdUv = ( rdA.y > 0.5 ? rdW.xz : ( rdA.x > rdA.z ? rdW.zy : rdW.xy ) ) * " + (1 / DECK_TILE).toFixed(6) + ";\n" +
          // (each picture is read by a coordinate of its own since three r15x. This wrote vUv, which nothing reads any more: one
          // six-metre sheet was stretched over every roof, and its one-metre rolls were four)
          "  #ifdef USE_MAP\n    vMapUv = rdUv;\n  #endif\n  #ifdef USE_NORMALMAP\n    vNormalMapUv = rdUv;\n  #endif\n  #ifdef USE_ROUGHNESSMAP\n    vRoughnessMapUv = rdUv;\n  #endif\n" +
          "  }");
      sh.fragmentShader = f
        .replace("#include <common>",
          "#include <common>\nvarying vec4 rdLH;\nvarying vec4 rdTK;\nvarying float rdUpV;\n" +
          "float rdHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }\n" +
          "float rdNoise( vec2 p ) {\n" +
          "  vec2 i = floor( p ), u = fract( p ); u = u * u * ( 3.0 - 2.0 * u );\n" +
          "  return mix( mix( rdHash( i ), rdHash( i + vec2( 1.0, 0.0 ) ), u.x ),\n" +
          "              mix( rdHash( i + vec2( 0.0, 1.0 ) ), rdHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );\n" +
          "}\n" +
          "float rdPond = 0.0;")
        .replace("#include <map_fragment>",
          "#include <map_fragment>\n" +
          "  {\n" +
          "    float rdUp = step( 0.5, rdUpV );\n" +
          "    vec2 rdL = rdLH.xy, rdH = rdLH.zw;\n" +
          "    vec3 rdTint = rdTK.rgb; float rdK = rdTK.w;\n" +
          // local coords + a per-roof offset keep the noise inputs small
          // (a sin-hash on raw world metres bands on mediump GPUs)
          "    vec2 rdP = rdL + vec2( rdK * 71.0, rdK * 37.0 );\n" +
          // DIRT BANKED AGAINST THE PARAPET: wind drops grit where the air
          // stalls, water drains to the edges, so the last 0.8 m is darker
          "    vec2 rdE = rdH - abs( rdL );\n" +
          "    float rdEd = min( rdE.x, rdE.y );\n" +
          "    float rdEdge = mix( 0.66, 1.0, smoothstep( 0.02, 0.85, rdEd ) );\n" +
          "    rdEdge *= mix( 0.82, 1.0, smoothstep( 0.4, 1.9, max( rdE.x, rdE.y ) ) );\n" +   // corners hold the most
          // PONDING: flat roofs are never flat; the low spots hold water,
          // leave a darker silt stain and a crisp tide mark at its rim
          "    float rdN1 = rdNoise( rdP * 0.21 ) * 0.62 + rdNoise( rdP * 0.57 + 11.0 ) * 0.38;\n" +
          "    rdPond = smoothstep( 0.60, 0.74, rdN1 );\n" +
          "    float rdRing = smoothstep( 0.57, 0.60, rdN1 ) - smoothstep( 0.60, 0.635, rdN1 );\n" +
          "    float rdDirt = rdNoise( rdP * 1.7 ) * 0.10 + rdNoise( rdP * 0.09 ) * 0.10;\n" +
          // REPAIR PATCHES: a torched-on square of newer, darker cap sheet
          // with a black bitumen bead, in about one 4.5 m cell in five
          "    vec2 rdC = floor( rdP / 4.5 );\n" +
          "    float rdPatch = 1.0;\n" +
          "    if ( rdHash( rdC + 3.7 ) < 0.22 ) {\n" +
          "      vec2 rdSz = vec2( 0.35 + rdHash( rdC + 2.2 ) * 0.5, 0.25 + rdHash( rdC + 5.9 ) * 0.4 );\n" +
          "      vec2 rdQ = abs( rdP - ( rdC * 4.5 + 0.9 + vec2( rdHash( rdC + 1.3 ), rdHash( rdC + 8.1 ) ) * 2.7 ) );\n" +
          "      float rdM = min( rdSz.x - rdQ.x, rdSz.y - rdQ.y );\n" +
          "      rdPatch = rdM < 0.0 ? 1.0 : ( rdM < 0.016 ? 0.42 : 0.80 );\n" +
          "    }\n" +
          "    vec3 rdMul = rdTint * rdEdge * rdPatch * mix( 1.0, 0.80, rdPond ) * ( 1.0 - rdRing * 0.12 ) * ( 0.92 + rdDirt );\n" +
          "    diffuseColor.rgb *= mix( rdTint, rdMul, rdUp );\n" +
          "    rdPond *= rdUp;\n" +
          "  }")
        .replace("#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\n  roughnessFactor *= mix( 1.0, 0.72, rdPond );");
    };
    m.customProgramCacheKey = function () { return "cbzRoofDeck2" + (maps ? "m" : "p"); };
    if (CBZ.gfxRegisterPbr) { try { CBZ.gfxRegisterPbr(m); } catch (e) { /* env optional */ } }
    // twenty roofs in a street, each a draw of its own for a dozen triangles: how they go on the packer's sheet
    let sheet = null; const len = function (e, k) { return Math.hypot(e[k], e[k + 1], e[k + 2]); };
    if (!maps) m.userData.stand = {
      key: "deck", own: true, attrs: [["aDeckL", 4], ["aDeckC", 2]],
      mat: function () {
        if (sheet) return sheet; const st = m.userData.stand; m.userData.stand = null; sheet = m.clone(); m.userData.stand = st;
        sheet.defines = Object.assign({}, m.defines, { DECK_SHEET: 1 }); sheet.onBeforeCompile = m.onBeforeCompile; sheet.customProgramCacheKey = function () { return "cbzRoofDeck2s" + (maps ? "m" : "p"); }; sheet._shared = true;
        if (CBZ.gfxRegisterPbr) { try { CBZ.gfxRegisterPbr(sheet); } catch (e) {} } return sheet;
      },
      put: function (w, o, x, y, z, k) { const e = o.matrixWorld.elements, sx = len(e, 0), sz = len(e, 8); if (k) { w[0] = e[12]; w[1] = e[14]; } else { w[0] = x * sx; w[1] = z * sz; w[2] = 0.5 * sx; w[3] = 0.5 * sz; } },
    };
    _deck = m;
    return m;
  };

  // =====================================================================
  //  INSTANCE POOLS. The engine is draw-call bound, so: the big pieces (RTU,
  //  fan, skylight, tank) pool per 400 m cell, so r128 frustum-culls cells and
  //  core/farcull's fog-reach pass drops cells past the fog; the small cheap
  //  ones (vents, drains, hatches: a few hundred verts each) are ONE pool each
  //  for the whole city. About 3 + 4 x (cells in view) draws in total.
  // =====================================================================
  const SECT = 400, SEEN = { drain: 80, vent: 150, hatch: 190 };      // metres each is worth sending (the big pieces: 380)
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function Pools(name, geo, cast, citywide) { this.name = name; this.geo = geo; this.cast = cast; this.citywide = !!citywide; this.items = []; }
  Pools.prototype.add = function (x, y, z, ry, sy, grp) {
    this.items.push({ x: x, y: y, z: z, ry: ry || 0, sy: sy || 1, grp: grp });
  };
  Pools.prototype.build = function (root, out, byGroup) {
    if (!this.items.length || !this.geo) return;
    const secs = new Map();
    for (const it of this.items) {
      const k = this.citywide ? "all" : Math.floor(it.x / SECT) + "," + Math.floor(it.z / SECT);
      let a = secs.get(k); if (!a) { a = []; secs.set(k, a); } a.push(it);
    }
    if (!this.geo.boundingSphere) this.geo.computeBoundingSphere();
    const pr = this.geo.boundingSphere ? this.geo.boundingSphere.radius + this.geo.boundingSphere.center.length() : 4;
    const mat = DK.litMaterial();
    const self = this;
    secs.forEach(function (recs) {
      const g = self.geo.clone();
      let nx = 1e9, xx = -1e9, ny = 1e9, xy = -1e9, nz = 1e9, xz = -1e9;
      let scale = 1;
      for (const r of recs) {
        if (Math.abs(r.sy) > scale) scale = Math.abs(r.sy);
        if (r.x < nx) nx = r.x; if (r.x > xx) xx = r.x;
        if (r.y < ny) ny = r.y; if (r.y > xy) xy = r.y;
        if (r.z < nz) nz = r.z; if (r.z > xz) xz = r.z;
      }
      const im = new THREE.InstancedMesh(g, mat, recs.length);
      im._cbzCellSphere = im.boundingSphere = new THREE.Sphere(new THREE.Vector3((nx + xx) / 2, (ny + xy) / 2, (nz + xz) / 2),
        Math.hypot(xx - nx, xy - ny, xz - nz) / 2 + pr * scale + 1);
      im.name = "roofplant-" + self.name;
      im.castShadow = !!self.cast; im.receiveShadow = true;
      im.frustumCulled = true;
      im.userData.worldSpacePool = true;      // non-empty userData: batch/localinst leave it alone
      // (as far as it is a pixel and a half in the picture: a unit of 1.2 m to some 700 m, a tank to 1500. They ended at 380 m all alike, and a
      // plane saw the white boxes and the tanks of a whole street come out of its roofs. SEEN: the small things, which nobody misses)
      const plain = CBZ.wallFix.far(self.name), px = (window.innerHeight || 800) / (2 * Math.tan(30 * Math.PI / 180)) / 1.5, lim = SEEN[self.name];
      im.userData.drawDist = CBZ.isMobileDevice ? Math.min(220, (lim || 380) * 0.58) : lim || Math.round(Math.max(380, Math.min(1500, (plain && plain.reach < 1e5 ? plain.reach : 1) * px)));
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i];
        _e.set(0, r.ry, 0); _q.setFromEuler(_e);
        _v.set(r.x, r.y, r.z); _s.set(1, r.sy, 1);
        _m4.compose(_v, _q, _s);
        im.setMatrixAt(i, _m4);
        if (r.grp) {
          let a = byGroup.get(r.grp); if (!a) { a = []; byGroup.set(r.grp, a); }
          a.push({ im: im, i: i, m: _m4.clone() });
        }
      }
      im.instanceMatrix.needsUpdate = true;
      root.add(im);
      out.push(im);
      if (CBZ.softEdge) CBZ.softEdge(mat);
      if (plain && CBZ.plainForms) CBZ.plainForms.add(im, plain);
    });
  };
  // =====================================================================
  //  3. THE ROOF PASS
  // =====================================================================
  const H = function (x, z, salt) {
    if (CBZ.hash01) return CBZ.hash01(x, z, salt);
    const n = Math.sin(x * 127.1 + z * 311.7 + salt * 0.017) * 43758.5453;
    return n - Math.floor(n);
  };

  let builtFor = null, livePools = [], liveGroups = new Map(), audit = null;

  function dispose() {
    for (const im of livePools) { if (im.parent) im.parent.remove(im); if (im.geometry) im.geometry.dispose(); }
    livePools = []; liveGroups = new Map();
  }

  // what already stands on this roof, as circles + rects in WORLD xz
  function blockers(b, lot, S) {
    const circ = [], rect = [];
    const rcx = b.roofCx != null ? b.roofCx : (S.x0 + S.x1) / 2;
    const rcz = b.roofCz != null ? b.roofCz : (S.z0 + S.z1) / 2;
    circ.push({ x: rcx, z: rcz, r: 2.8 });                              // spawn point / slab centre
    if (b.helipad) circ.push({ x: b.helipad.x, z: b.helipad.z, r: (b.helipad.r || 6) + 1.6 });
    if (b.lift && b.lift.roof) circ.push({ x: b.lift.roof.x, z: b.lift.roof.z, r: 3.4 });
    // lift chases, the stair core (its bulkhead stands on the roof) and the
    // landing outside the bulkhead door
    const sr = (b.shaftRects || []).concat(b.keepRects || []);
    for (const r of sr) {
      if (!r || !Number.isFinite(r.x0)) continue;
      rect.push({ x0: b.ox + r.x0 - 1.6, x1: b.ox + r.x1 + 1.6, z0: b.oz + r.z0 - 1.6, z1: b.oz + r.z1 + 1.6 });
    }
    if (b.fireEscape) circ.push({ x: b.ox + (b.fireEscape.side || 1) * (b.w / 2 - 1.3), z: b.fireEscape.z, r: 3.2 });
    if (b.roofCrown) {
      const c = b.roofCrown;
      rect.push({ x0: b.ox + c.x0 - 1.0, x1: b.ox + c.x1 + 1.0, z0: b.oz + c.z0 - 1.0, z1: b.oz + c.z1 + 1.0 });
    }
    // what the shell's own dressing stands on its roof: a workshop's glazed monitor, a dealer's units, a flue
    for (const q of b.crownBoxes || []) if (q[3] > b.h + 0.25 && q[2] < b.h + 0.6) rect.push({ x0: b.ox + q[0] - 0.7, x1: b.ox + q[1] + 0.7, z0: b.oz + q[4] - 0.7, z1: b.oz + q[5] + 0.7 });
    const st = CBZ.cityRoofStashes ? CBZ.cityRoofStashes() : null;
    if (st) for (const s of st) if (s && s.b === b) circ.push({ x: s.x, z: s.z, r: 1.7 });
    const ads = CBZ.cityAdBoards || [];
    for (const a of ads) {
      if (!a || a.kind !== "roof") continue;
      if (a.x > S.x0 - 2 && a.x < S.x1 + 2 && a.z > S.z0 - 2 && a.z < S.z1 + 2) circ.push({ x: a.x, z: a.z, r: 4.0 });
    }
    return { circ: circ, rect: rect };
  }

  function buildRoofPlant(A) {
    dispose();
    if (!DK || !DK.litMaterial || !CBZ.wallFix) return;
    const pools = {
      rtu: new Pools("rtu", CBZ.wallFix.proto("rtu"), false), fan: new Pools("fan", CBZ.wallFix.proto("fan"), false),
      vent: new Pools("vent", CBZ.wallFix.proto("vent"), false, true), drain: new Pools("drain", CBZ.wallFix.proto("drain"), false, true),
      sky: new Pools("skylight", CBZ.wallFix.proto("skylight"), false), hatch: new Pools("hatch", CBZ.wallFix.proto("hatch"), false, true),
      tank: new Pools("tank", CBZ.wallFix.proto("tank"), true),
      mast: new Pools("mast", CBZ.wallFix.proto("mast"), true), dish: new Pools("dish", CBZ.wallFix.proto("dish"), false),
    };
    const count = { roofs: 0, rtu: 0, fan: 0, vent: 0, drain: 0, sky: 0, hatch: 0, tank: 0, mast: 0, dish: 0, colliders: 0 };
    const MAX = { rtu: 220, fan: 160, tank: 48, sky: 150, vent: 720, drain: 600, hatch: 200, mast: 40, dish: 160 };
    const sets = [A.lots || []];
    if (A.annex && A.annex.lots) sets.push(A.annex.lots);
    const seen = new Set();
    let collidersAdded = 0;

    for (const set of sets) for (const lot of set) {
      const b = lot && lot.building;
      if (!b || b.park || !b.group || seen.has(b)) continue;
      if (!(b.w > 5 && b.d > 5 && b.h > 2)) continue;
      if (b.roofCrowned || b.ownRoof || b.helipad || b.hangar) continue; // dome / mansard / civic crown or helipad deck owns the roof
      seen.add(b);
      const wt = b.wt != null ? b.wt : 0.4;
      const slabMinX = -b.w / 2 + wt;
      const gy = b.group.position ? b.group.position.y : 0;
      const S = {
        x0: b.ox + slabMinX, x1: b.ox + b.w / 2 - wt,
        z0: b.oz - b.d / 2 + wt, z1: b.oz + b.d / 2 - wt,
      };
      const sw = S.x1 - S.x0, sd = S.z1 - S.z0;
      if (sw < 3.5 || sd < 3.5) continue;
      const Y = gy + b.h;                              // the membrane surface (slab top = storeys*FH)
      const bl = blockers(b, lot, S);
      const placed = [];
      const ox = b.ox, oz = b.oz;
      const longX = sw >= sd;
      const derelict = !!(b.boarded || b.abandoned);
      count.roofs++;

      // is a footprint (world centre, half-extents incl. walkway) legal here?
      const EDGE = 1.0;                                 // a fitter walks between plant and parapet
      function fits(x, z, hx, hz, edge) {
        const e = edge == null ? EDGE : edge;
        if (x - hx < S.x0 + e || x + hx > S.x1 - e || z - hz < S.z0 + e || z + hz > S.z1 - e) return false;
        for (const c of bl.circ) {
          const dx = Math.max(Math.abs(x - c.x) - hx, 0), dz = Math.max(Math.abs(z - c.z) - hz, 0);
          if (dx * dx + dz * dz < c.r * c.r) return false;
        }
        for (const r of bl.rect) if (x + hx > r.x0 && x - hx < r.x1 && z + hz > r.z0 && z - hz < r.z1) return false;
        for (const q of placed) if (x + hx > q.x0 && x - hx < q.x1 && z + hz > q.z0 && z - hz < q.z1) return false;
        return true;
      }
      function claim(x, z, hx, hz) { placed.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz }); }
      // deterministic candidate walk over the slab (never rng: an order-free
      // position hash, so a roof is dressed the same on every client)
      function spot(salt, hx, hz, edge, tries) {
        const n = tries || 28;
        for (let k = 0; k < n; k++) {
          const u = H(ox + k * 3.1, oz - k * 1.7, salt), v = H(oz + k * 2.3, ox + k * 0.9, salt + 7);
          const x = S.x0 + hx + 1 + u * Math.max(0, sw - 2 * hx - 2);
          const z = S.z0 + hz + 1 + v * Math.max(0, sd - 2 * hz - 2);
          if (fits(x, z, hx, hz, edge)) return { x: x, z: z };
        }
        return null;
      }
      function solid(x, z, hx, hz, y1) {
        if (!CBZ.colliders) return;
        const c = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: Y, y1: Y + y1, ref: null, noCam: true, noBreach: true };
        CBZ.colliders.push(c);
        if (Array.isArray(b.colliders)) b.colliders.push(c);
        collidersAdded++;
      }
      const G = b.group;

      // ---- DRAINS: one per ~140 m2, in the field, never under plant ------
      const nDrain = Math.max(1, Math.min(4, Math.round(sw * sd / 140)));
      for (let k = 0; k < nDrain && count.drain < MAX.drain; k++) {
        const d = spot(0x5d10 + k * 13, 0.45, 0.45, 1.6, 20);
        if (!d) continue;
        pools.drain.add(d.x, Y, d.z, 0, 1, G); claim(d.x, d.z, 0.5, 0.5); count.drain++;
      }

      // ---- VENT STACKS: one cluster of 2-3 over the wet stack -------------
      {
        const c = spot(0x5d20, 0.7, 0.45, 0.8, 20);
        if (c && count.vent < MAX.vent) {
          const n = 2 + (H(ox, oz, 0x5d21) < 0.5 ? 1 : 0);
          for (let i = 0; i < n; i++) {
            const t = (i - (n - 1) / 2) * 0.55;
            const vx = longX ? c.x + t : c.x + (i % 2 ? 0.18 : -0.1);
            const vz = longX ? c.z + (i % 2 ? 0.18 : -0.1) : c.z + t;
            pools.vent.add(vx, Y, vz, 0, 0.8 + H(vx, vz, 0x5d22) * 0.6, G); count.vent++;
          }
          claim(c.x, c.z, 0.9, 0.6);
        }
      }
      if (derelict) continue;                          // a dead building keeps its drains and stacks, nothing live

      // ---- ROOF HATCH where no stair reaches the roof (a shell with a stair
      // plan comes up through its bulkhead) ----------------------------------
      if (!b.stairPlan && sw * sd > 30 && count.hatch < MAX.hatch) {
        const hs = spot(0x5d30, 0.55, 0.6, 1.2, 20);
        if (hs) { pools.hatch.add(hs.x, Y, hs.z, longX ? 0 : Math.PI / 2, 1, G); claim(hs.x, hs.z, 0.9, 1.2); count.hatch++; }
      }

      // ---- PACKAGED ROOFTOP UNITS, sized to the floor area they serve ------
      const area = sw * sd;
      const nRtu = area < 60 ? 0 : area < 170 ? 1 : area < 380 ? 2 : 3;
      const ry = longX ? 0 : Math.PI / 2;
      const hx = longX ? 1.75 : 1.1, hz = longX ? 1.1 : 1.75;       // unit + gas line + a service aisle
      for (let k = 0; k < nRtu && count.rtu < MAX.rtu; k++) {
        const r = spot(0x5d40 + k * 17, hx + 0.6, hz + 0.6, 1.0, 36);
        if (!r) break;
        const flip = H(r.x, r.z, 0x5d41) < 0.5 ? Math.PI : 0;        // which way the condenser end faces
        pools.rtu.add(r.x, Y, r.z, ry + flip, 1, G);
        claim(r.x, r.z, hx + 0.6, hz + 0.6);
        solid(r.x, r.z, longX ? 1.18 : 0.64, longX ? 0.64 : 1.18, 1.6);
        count.rtu++;
      }

      // ---- EXHAUST FAN ------------------------------------------------------
      if (area > 45 && count.fan < MAX.fan && H(ox, oz, 0x5d50) < 0.75) {
        const f = spot(0x5d51, 0.9, 0.9, 1.0, 24);
        if (f) { pools.fan.add(f.x, Y, f.z, 0, 1, G); claim(f.x, f.z, 0.9, 0.9); solid(f.x, f.z, 0.36, 0.36, 0.95); count.fan++; }
      }

      // ---- SKYLIGHTS: a row down the long axis of a low-rise ----------------
      if (b.storeys <= 4 && area > 110 && count.sky < MAX.sky && H(ox, oz, 0x5d60) < 0.4) {
        const n = area > 260 ? 3 : 2, step = 2.4;
        const run = (n - 1) * step;
        const s0 = spot(0x5d61, (longX ? run / 2 : 0) + 1.2, (longX ? 0 : run / 2) + 1.2, 1.2, 24);
        if (s0) {
          for (let i = 0; i < n; i++) {
            const t = -run / 2 + i * step;
            const sx = longX ? s0.x + t : s0.x, sz = longX ? s0.z : s0.z + t;
            pools.sky.add(sx, Y, sz, 0, 1, G); solid(sx, sz, 0.58, 0.58, 0.62); count.sky++;
          }
          claim(s0.x, s0.z, (longX ? run / 2 : 0) + 1.2, (longX ? 0 : run / 2) + 1.2);
        }
      }

      // ---- WATER TANK: the masonry walk-ups and lofts that really carry them
      // (a brick or stone block of 3-12 storeys, about half of them), rare on
      // anything else of 3-6 -------------------------------------------------
      const preWar = b.dressStyle === "brick" || b.dressStyle === "stone" || b.dressStyle === "artdeco" || b.dressStyle === "victorian";
      const tankP = preWar && b.storeys >= 3 && b.storeys <= 12 ? 0.5 : (b.storeys >= 3 && b.storeys <= 6 ? 0.16 : 0);
      if (area >= 120 && count.tank < MAX.tank && H(ox, oz, 0x5d70) < tankP) {
        const t = spot(0x5d71, 1.9, 1.9, 1.0, 30);
        if (t) {
          pools.tank.add(t.x, Y, t.z, H(t.x, t.z, 0x5d72) * Math.PI * 0.5, 1, G);
          claim(t.x, t.z, 1.9, 1.9); solid(t.x, t.z, 1.3, 1.3, 5.9); count.tank++;
        }
      }

      // ---- TELECOM MAST on a tall roof (a carrier leases the top of most
      // towers over ~8 storeys), a SATELLITE DISH on a third of the rest ------
      if (b.storeys >= 8 && area >= 150 && count.mast < MAX.mast && H(ox, oz, 0x5d80) < 0.55) {
        const m = spot(0x5d81, 1.3, 1.3, 1.2, 30);
        if (m) { pools.mast.add(m.x, Y, m.z, H(m.x, m.z, 0x5d82) * Math.PI, 1, G); claim(m.x, m.z, 1.3, 1.3); solid(m.x, m.z, 1.1, 1.1, 0.5); count.mast++; }
      }
      if (area >= 60 && count.dish < MAX.dish && H(ox, oz, 0x5d90) < 0.33) {
        const q = spot(0x5d91, 0.6, 0.6, 0.8, 24);
        if (q) { pools.dish.add(q.x, Y, q.z, (H(q.x, q.z, 0x5d92) - 0.5) * 1.2 + Math.PI, 1, G); claim(q.x, q.z, 0.6, 0.6); count.dish++; }
      }
    }

    const root = A.root || CBZ.scene;
    const byGroup = new Map();
    for (const k in pools) pools[k].build(root, livePools, byGroup);
    liveGroups = byGroup;
    // (a house that fell before this ran, a save's ruins for one: its roof does not hang over it)
    for (const l of (A.lots || []).concat((A.annex && A.annex.lots) || [])) { const g = l && l.demolished && l.building && byGroup.get(l.building.group); if (g) for (const e of g) { e.im.setMatrixAt(e.i, _zero); e.im.instanceMatrix.needsUpdate = true; } }
    count.colliders = collidersAdded;
    if (collidersAdded && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    count.pools = livePools.length;
    audit = count;
    if (CBZ.propPurgeCensus) {
      try { CBZ.propPurgeCensus({ roofItems: count.rtu + count.fan + count.tank + count.sky + count.hatch + count.mast + count.dish }); } catch (e) { /* census optional */ }
    }
  }

  // a building that collapses (demolition.js / structural.js hide its group
  // through batchHideGroup) takes its roof plant with it, and gets it back on
  // a rebuild. Wrapped once, markers copied forward, chain-safe.
  function wrapHide() {
    const hide = CBZ.batchHideGroup, show = CBZ.batchShowGroup;
    if (typeof hide === "function" && !hide._roofPlantWrapped) {
      const w = function (top) {
        const r = hide.apply(this, arguments);
        const a = liveGroups.get(top);
        if (a) { for (const e of a) { e.im.setMatrixAt(e.i, _zero); e.im.instanceMatrix.needsUpdate = true; } }
        return r;
      };
      for (const k in hide) if (/Wrapped$/.test(k)) w[k] = hide[k];
      w._roofPlantWrapped = true;
      CBZ.batchHideGroup = w;
    }
    if (typeof show === "function" && !show._roofPlantWrapped) {
      const w2 = function (top) {
        const r = show.apply(this, arguments);
        const a = liveGroups.get(top);
        if (a) { for (const e of a) { e.im.setMatrixAt(e.i, e.m); e.im.instanceMatrix.needsUpdate = true; } }
        return r;
      };
      for (const k in show) if (/Wrapped$/.test(k)) w2[k] = show[k];
      w2._roofPlantWrapped = true;
      CBZ.batchShowGroup = w2;
    }
  }

  // AFTER elevators.js (36.6) and roofloot.js (36.7) have claimed their roof
  // ground in the same first city frame; re-dressed when the arena is rebuilt.
  if (CBZ.onUpdate) CBZ.onUpdate(36.8, function () {
    const g = CBZ.game;
    if (!g || g.mode !== "city") return;
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.lots || A === builtFor) return;
    builtFor = A;
    wrapHide();
    try { buildRoofPlant(A); } catch (e) { console.error("[roof plant]", e); }
  });
  // what stands on the city's roofs, for the console and the gates
  CBZ.roofPlantAudit = function () { return audit ? Object.assign({}, audit) : null; };

  // =====================================================================
  //  THE PRISON FACADE PASS  (PRISON_DRESS_V2)
  // =====================================================================
  // The city pass above dresses city/buildings.js's lots. The PRISON is a
  // different world — a handful of hand-raised roomShell boxes under
  // CBZ.prisonRoot — and from inside the yard those boxes are 6 m of blank
  // render with a coloured sign band on them. Same disease, same cure, so it
  // lives in the same file: the elevation you stare at while you walk the
  // yard gets the layer a real building has.
  //
  // IT DRESSES ONLY WHAT REGISTERS. CBZ.prisonShells is pushed by the rooms
  // that own themselves (cafeteria, lounge, and the south block's four), so
  // nothing here reaches into a shell another file owns — no cell block, no
  // armory, no guard hut. A room opts in with one line.
  //
  // TIMING: this runs with the prison build (core/prisonlazy.js replays it at
  // this file's parse point), after every shell above has registered; the
  // prison batch (core/batch.js ensurePrisonBatched) merges the result.
  //
  // WIRE: none. world/razorwire.js owns every coil in the compound and crowns
  // the PERIMETER on purpose — a 6 m room roof inside the wire is not a
  // climbing risk, so wiring it would be decoration pretending to be security.
  // What these roofs get instead is the thing they were actually missing: a
  // coping band, so the top of the wall reads as an edge.
  CBZ.definePrison("world/building_dress.js#prisonFacade", function prisonFacade() {
    const CFG = CBZ.CONFIG || {};
    if (CFG.PRISON_DRESS_V2 === false) return;
    const shells = CBZ.prisonShells;
    const PD = CBZ.prisonDress;
    if (!shells || !shells.length || !PD || !CBZ.addBox) return;
    const addBox = CBZ.addBox;
    let nWin = 0, nPipe = 0, nBand = 0;

    for (let i = 0; i < shells.length; i++) {
      const s = shells[i];
      if (!s || !s.face) continue;
      const f = s.face;
      const xAxis = (f === "E" || f === "W");
      const sign = (f === "E" || f === "S") ? 1 : -1;          // outward direction
      // the wall's centreline, its OUTER face (walls are 0.5 thick, centred on
      // the rect edge), and the span of the elevation along its own axis
      const edge = f === "E" ? s.x1 : f === "W" ? s.x0 : f === "S" ? s.z1 : s.z0;
      const out = edge + sign * 0.25;
      const a0 = xAxis ? s.z0 : s.x0, a1 = xAxis ? s.z1 : s.x1;
      const span = a1 - a0, mid = (a0 + a1) / 2;
      const h = s.h || 6;
      const tone = s.tone != null ? s.tone : 0x8a929c;
      // is `p` inside this elevation's door gap (plus a reveal either side)?
      const isDoorFace = s.door === f;
      const at = function (p, offset, w, hgt, thick, color, opts) {
        // one call places a box on this elevation without the caller ever
        // knowing which axis it is on
        return xAxis
          ? addBox(out + sign * offset, hgt, p, thick, opts.h, w, color, opts)
          : addBox(p, hgt, out + sign * offset, w, opts.h, thick, color, opts);
      };

      // ---- COPING: the drip edge along the top of the elevation -----------
      // One box, and it is the highest-value line in the pass: it is what
      // stops a wall and a sky meeting at a hard unshaded corner.
      at(mid, 0.06, span + 0.5, h - 0.16, 0.22, 0x6f7a86, { h: 0.22, cast: false });
      nBand++;

      // ---- BARRED WINDOWS: a rhythm, not a scatter ------------------------
      // Institutions repeat a bay. Count comes from the span, positions are
      // symmetric about the centre, and any bay that lands on the doorway is
      // simply not built — the rhythm survives the gap, which is exactly how
      // a real elevation handles its entrance.
      if (!s.quiet && CBZ.prisonWindowBays) {
        const wy = s.windowY || 1.9;
        for (const p of s.bays || CBZ.prisonWindowBays(a0, a1, isDoorFace ? s.dc : null, s.dw)) {
          for (const k of [-1, 1]) {
            at(p, 0.05, 1.32, wy + k * 0.54, 0.14, 0x323d48, { h: 0.06, cast: false });
            at(p + k * 0.63, 0.05, 0.06, wy, 0.14, 0x323d48, { h: 1.02, cast: false });
          }
          for (const k of [-1, 1])                                               // bars, proud of the reveal
            at(p + k * 0.28, 0.16, 0.075, wy, 0.075, 0x2a2f38, { h: 1.06, cast: false });
          at(p, 0.1, 1.5, wy - 0.66, 0.2, 0xa8b0b8, { h: 0.1, cast: false });     // sill
          nWin++;
        }
      }

      // ---- DOWNPIPE at the yard-side corner of the elevation --------------
      // Rainwater has to come off a roof somewhere. Placed at the corner
      // furthest from the door so it never lands in a doorway reveal.
      const corner = (isDoorFace && s.dc != null && s.dc > mid) ? a0 + 0.45 : a1 - 0.45;
      const px = xAxis ? out + sign * 0.16 : corner;
      const pz = xAxis ? corner : out + sign * 0.16;
      PD.pipe(px, (h - 0.3) / 2 + 0.15, pz, h - 0.3, "y", 0.075, 0x8b8f8c);
      addBox(px + (xAxis ? sign * 0.06 : 0), 0.24, pz + (xAxis ? 0 : sign * 0.06),
        xAxis ? 0.26 : 0.2, 0.34, xAxis ? 0.2 : 0.26, 0x7c817e, { cast: false });  // shoe
      nPipe++;
    }

    // Census, printed the way the city pass prints its own — an audit nobody
    // has executed is not a measurement (CLAUDE.md), so it is at least
    // countable from the console the first time somebody looks.
    CBZ.prisonFacadeAudit = function () {
      return { shells: shells.length, windows: nWin, downpipes: nPipe, copings: nBand };
    };
  });
})();
