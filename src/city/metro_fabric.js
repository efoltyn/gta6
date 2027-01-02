/* ============================================================
   city/metro_fabric.js — EVERY BUILDING OF A METRO PLAN, DRAWN.

   WHY THIS FILE EXISTS. city/metroplan.js turns a seed into a real city —
   ~7,700 buildings for a metro (towers with setbacks, midtown slabs,
   walk-up perimeter blocks, rowhouse terraces, 2,500 suburban houses,
   warehouses, tanks, strip malls, a mall, a stadium, a campus, farms) plus
   a union station. The downtown's hand-built kit (city/buildings.js) costs
   dozens of meshes and colliders per building; at 7,700 buildings that is
   a dead browser. So this file draws the whole metro as ONE shared material
   and ONE mesh per 800 m tile, while keeping the "HD rule" (owner,
   2026-09-28: "don't kill the HDness"):

     * THE SILHOUETTE IS REAL GEOMETRY. Tower setback tiers, parapet walls
       with a coping ring, rooftop plant (headhouses with their doors, AC
       units on curbs with their fans, exhaust fans, water tanks on legs on
       the walk-ups, skylights on the sheds), stepped crowns and the spire,
       gable / hip / mansard / gambrel / sawtooth roofs WITH eaves (soffit +
       fascia, so the roof doesn't float when you look up at it), dormers,
       rowhouse cornices and stoops, house garages, chimneys and door hoods,
       shop awnings, strip-mall canopies on columns, cylindrical tanks and
       silos with domes, an open stadium bowl with raked stands, a roof
       canopy and light masts, a barrel-vaulted rail hall with glazed
       lunettes.
     * THE SURFACE IS A SHADER. A facade is drawn per pixel from a handful
       of per-vertex numbers (style, floor height, bay width, storey top,
       door bay, flags, glass tint, a building seed) with UVs in real
       units — u in BAYS along the wall, v in METRES above the lot — so a
       window is the right size on any wall: curtain wall with mullions and
       spandrels, deco piers, punched stone/brick windows with sills and
       lintels (arched on the campus), brutalist ribbon windows with rain
       streaks, corrugated sheds with clerestories and dock doors, rowhouse
       bays with a door and transom, clapboard/stucco houses with trim and
       shutters, storefronts with a sign-free fascia (owner's signage law),
       brick coursing / siding / slate / shingles / standing seams that
       fade out with fwidth before they can shimmer, glass that reflects a
       sky tint with a view-angle fresnel, and at NIGHT windows lit by hash
       (warm/cool, brighter at the ceiling, offices emptying as the night
       gets late).
     * THE FAR CITY IS THE CITY. There is no stand-in skyline. Every tile
       has two meshes of the SAME buildings from the SAME writer: the NEAR
       tile (every detail + the colliders) and the FAR tile, an HLOD that
       keeps each building's true footprint, height, setback tiers, roof
       form (gable / hip / mansard / gambrel / sawtooth / dome / spire /
       crown), headhouse and district facade, and drops only what is under
       a pixel past ~1 km (AC boxes, water tanks, awnings, canopies,
       stoops, cornice lips, soffits, parapet returns). Same material, same
       seed, same bay rule: the lit-window pattern is identical on both, so
       the swap is invisible. The far tile is one draw call and keeps no
       CPU copy of its arrays once they are on the GPU.
     * HAZE, NOT A WALL. The material rides the same fog scale as the
       ground the city stands on (metro_ground.js, 0.10: the terrain's
       atmospheric perspective), so a city 2-6 km away fades by distance
       like the land under it instead of vanishing at the street fog's end,
       and the same AIR as that ground (CBZ.aerialHaze: extinction plus a
       blue-grey in-scatter, in linear light), so it recedes into blue-grey
       instead of whitening.
     * COLOURS ARE sRGB, DECODED IN THE SHADER. Palettes are authored as
       display colours; the shader decodes them to linear reflectance at the
       end (see MF_MAIN), which is what keeps pale stone off white and brick
       off orange at every distance.

   PERFORMANCE LAW. No THREE.Geometry, no mergeBufferGeometries: every tile
   is written straight into typed arrays (Float32 position, Int8 normal,
   four packed Uint8/Int16 vec4 attributes, 16-bit index whenever a tile
   fits), one draw call per tile, deterministic (no Math.random — every
   variation is a hash of the building's position).

   ATTRIBUTE LAYOUT (per vertex, 36 bytes):
     position  Float32 x3   metres, relative to the tile mesh's origin
     normal    Int8    x4   normalized (w unused, keeps 4-byte alignment)
     aMfC      Uint8   x4   normalized: wall/roof colour rgb, building seed
     aMfG      Uint8   x4   normalized: glass tint rgb, flag bits
     aMfP      Uint8   x4   raw: mode, floor height*10, bay width*10, door bay
     aMfU      Int16   x4   raw: u*32 (bays, or metres on roofs), v*16
                            (metres above the 0.16 lot), storey top*16, bays

   API
     CBZ.metroFabric.prepare(P, opts)  -> { tiles (each: mesh = near, far = HLOD), material }
     CBZ.metroFabric.buildTile(P, tile)-> { colliders, stats:{ms, vertices, triangles, bytes} }
     CBZ.metroFabric.buildFarTile(P, tile) -> { stats }  (no colliders)
     CBZ.metroFabric.job(P, tile, far) + runJob(job, budgetMs) -> null | result
                                          (the same build, sliced across frames)
     CBZ.metroFabric.disposeTile(P, tile) (the near tile; far tiles are kept)
     CBZ.metroFabric.build(P, opts)    -> { meshes, colliders, stats, tiles }  (prepare + every tile, near + far)
     CBZ.metroFabric.material()
     CBZ.metroFabric.fadeMaterial(which, o) a fabric material with core/sight.js's
                                          dithered near/far crossfade
   opts = { root: THREE.Group, tile: 800, name: P.id, noKit }
   A plan building may carry `y` (its ground: the far copy of a shell on a
   hill) and a plan `farIds` (each far vertex carries its building's index,
   aFarId, so city/metro.js can fade one building at a time).
   A tile mesh is invisible until buildTile fills it (and again after
   disposeTile), so an unbuilt placeholder never reaches the renderer.
   The night / late-night / sky-tint uniforms are driven here from
   CBZ.onAlways(95) the first time a material is made — nothing to wire.
   Colliders are returned, never pushed: {minX,maxX,minZ,maxZ,y0,y1,ref}
   (houses via CBZ.orientedCollider), ref = the tile mesh that draws them.
============================================================ */
(function (G) {
  "use strict";
  const W = typeof window !== "undefined" ? window : G;
  const CBZ = W.CBZ || (W.CBZ = {});
  const THREE = W.THREE;
  if (!THREE) return;

  const GY = 0.12;                 // the lot / pad level every building stands on (below 0.14 house floor slab)
  const FOG_SCALE = 0.10;          // == metro_ground.js's ground material: one haze for the city and its ground
  const FOOT = GY - 0.3;           // walls run this far below it: no gap on a slope seam
  // the height a wall's facade counts its storeys from (a house counts from
  // its own floor, y = 0, as the real shell does; everything else from GY)
  let VOFF = GY;

  // ---------------------------------------------------------------------
  //  hashing (position-seeded, same family as metroplan.js)
  // ---------------------------------------------------------------------
  function sq(n, seed) {
    let m = (Math.imul(n | 0, 0xB5297A4D) + (seed | 0)) | 0;
    m ^= m >>> 8; m = (m + 0x68E31DA4) | 0; m ^= m << 8;
    m = Math.imul(m, 0x1B56C4E9); return m ^ (m >>> 8);
  }
  function hq(x, z, salt) {
    return (sq(salt | 0, sq(Math.round(z * 4) | 0, sq(Math.round(x * 4) | 0, 0x5eed))) >>> 0) / 4294967296;
  }
  const now = (typeof performance !== "undefined" && performance.now) ? function () { return performance.now(); } : Date.now;

  // ---------------------------------------------------------------------
  //  MODES and FLAGS (the shader's vocabulary; keep in sync with MF_FRAG)
  // ---------------------------------------------------------------------
  const M_PLAIN = 0, M_DECK = 1, M_SHINGLE = 2, M_METALROOF = 3, M_GLASS = 4, M_DECO = 5, M_STONE = 6,
    M_BRICK = 7, M_CONCRETE = 8, M_METAL = 9, M_ROW = 10, M_HOUSE = 11, M_STRIP = 12, M_STADIUM = 13,
    M_STANDS = 14, M_BARN = 15, M_MANSARD = 16, M_GLASSROOF = 17, M_GRASS = 18, M_LAMP = 19, M_STUCCO = 20,
    // M_KIT: a facade-kit box (FACADE CELLS below). Plain masonry noise, and
    // it counts as WALL for the ground grime and street-canyon occlusion
    // (the `wall` term in MF_MAIN takes every mode >= 20), so a pier darkens
    // toward its foot exactly like the painted wall it stands on.
    M_KIT = 21;
  const F_SHOP = 1, F_DOOR = 2, F_BLANK = 4, F_OFFICE = 8, F_GARAGE = 16, F_ARCH = 32, F_DOCK = 64, F_SPEC = 128;
  // F_DOCK on M_PLAIN = floodlit at night (tower crowns); F_SPEC on M_PLAIN = awning stripes;
  // F_SPEC on M_ROW = painted clapboard; on M_HOUSE = shutters; on M_BRICK = the clock face;
  // F_SPEC on M_METALROOF = glazed crown band (the rail hall);
  // F_GARAGE with F_DOOR = the street door is shut behind a grille, for good.

  const STYLE = {
    glass: [M_GLASS, 1.5], deco: [M_DECO, 1.8], stone: [M_STONE, 2.6], brick: [M_BRICK, 2.8],
    concrete: [M_CONCRETE, 3.0], metal: [M_METAL, 6.0], row: [M_ROW, 2.3], house: [M_HOUSE, 3.0],
    strip: [M_STRIP, 3.2], stadium: [M_STADIUM, 8.0], barn: [M_BARN, 2.5],
    stucco: [M_STUCCO, 2.6], panel: [M_CONCRETE, 1.8],
  };
  // a building's bay width: its variant's, or its style's
  function bayOf(b, sm) { return (b.v && b.v.bay) || sm[1]; }
  const DECKS = [0x6f6f6b, 0x86857f, 0x4d4b48, 0x958c80];
  const AWNINGS = [0x2f4f3a, 0x6b1f22, 0x1f2f4f, 0x2e2e30, 0x8a5a2a, 0x3d5a5a];

  // ---------------------------------------------------------------------
  //  THE SHARED SHADER CODE
  // ---------------------------------------------------------------------
  const MF_VARY = [
    "varying vec4 vMfC;", "varying vec4 vMfG;", "varying vec4 vMfP;", "varying vec4 vMfU;",
    "varying vec3 vMfN;", "varying vec3 vMfV;",
  ].join("\n");

  const MF_PARS = [
    MF_VARY,
    "uniform float uMfNight;", "uniform float uMfLate;", "uniform float uMfHome;", "uniform vec3 uMfSky;", "uniform vec3 uMfZen;", "uniform float uMfProj;", "uniform vec4 uMfHands;",
    "float mfH( vec3 p ) {",
    "  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );",
    "  p += dot( p, p.yzx + 33.33 );",
    "  return fract( ( p.x + p.y ) * p.z );",
    "}",
    "float mfBit( float f, float b ) { return mod( floor( f / b + 0.001 ), 2.0 ); }",
    "float mfBox( vec2 p, vec2 lo, vec2 hi, vec2 fw ) {",
    "  fw = max( fw, vec2( 1e-4 ) );",
    "  vec2 a = smoothstep( lo - fw, lo + fw, p ) - smoothstep( hi - fw, hi + fw, p );",
    "  return clamp( a.x, 0.0, 1.0 ) * clamp( a.y, 0.0, 1.0 );",
    "}",
    // 1 on a line repeating every `per` (half width hw), anti-aliased with fw, faded
    // to its mean before it can alias
    "float mfLine( float x, float per, float hw, float fw ) {",
    "  float d = abs( fract( x / per + 0.5 ) - 0.5 ) * per;",
    "  float l = 1.0 - smoothstep( hw - fw, hw + fw, d );",
    "  return mix( l, 2.0 * hw / per, smoothstep( 0.25, 0.6, fw / per ) );",
    "}",
    "float mfFade( float fw, float per ) { return 1.0 - smoothstep( 0.2, 0.55, fw / per ); }",
    // ONE DIGIT (a brass house number): p in the digit's cell, 0..1 each way,
    // seven segments lit by the digit's mask (a 1, b 2, c 4, d 8, e 16, f 32, g 64)
    "float mfSeg( vec2 p, vec2 a, vec2 b ) { vec2 pa = p - a, ba = b - a; float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 ); return length( pa - ba * h ); }",
    "float mfDigit( vec2 p, float d ) {",
    "  float m = d < 0.5 ? 63.0 : d < 1.5 ? 6.0 : d < 2.5 ? 91.0 : d < 3.5 ? 79.0 : d < 4.5 ? 102.0 : d < 5.5 ? 109.0 : d < 6.5 ? 125.0 : d < 7.5 ? 7.0 : d < 8.5 ? 127.0 : 111.0;",
    "  float s = 1.0;",
    "  if ( mfBit( m, 1.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.2, 0.9 ), vec2( 0.8, 0.9 ) ) );",
    "  if ( mfBit( m, 2.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.8, 0.9 ), vec2( 0.8, 0.5 ) ) );",
    "  if ( mfBit( m, 4.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.8, 0.5 ), vec2( 0.8, 0.1 ) ) );",
    "  if ( mfBit( m, 8.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.2, 0.1 ), vec2( 0.8, 0.1 ) ) );",
    "  if ( mfBit( m, 16.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.2, 0.5 ), vec2( 0.2, 0.1 ) ) );",
    "  if ( mfBit( m, 32.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.2, 0.9 ), vec2( 0.2, 0.5 ) ) );",
    "  if ( mfBit( m, 64.0 ) > 0.5 ) s = min( s, mfSeg( p, vec2( 0.2, 0.5 ), vec2( 0.8, 0.5 ) ) );",
    "  return 1.0 - smoothstep( 0.07, 0.11, s );",
    "}",
    "#define MF_PANE 0.6",
    "vec3 mfPal4( float h, vec3 a, vec3 b, vec3 c, vec3 d ) {",
    "  return h < 0.25 ? a : h < 0.5 ? b : h < 0.75 ? c : d;",
    "}",
  ].join("\n");

  // The facade, per pixel. Writes diffuseColor.rgb and mfEmit.
  const MF_MAIN = [
    "vec3 mfEmit = vec3( 0.0 );",
    "{",
    "  float mode = floor( vMfP.x + 0.5 );",
    "  float fl = floor( vMfG.a * 255.0 + 0.5 );",
    "  float fSHOP = mfBit( fl, 1.0 ), fDOOR = mfBit( fl, 2.0 ), fBLANK = mfBit( fl, 4.0 ), fOFF = mfBit( fl, 8.0 );",
    "  float fGAR = mfBit( fl, 16.0 ), fARCH = mfBit( fl, 32.0 ), fDOCK = mfBit( fl, 64.0 ), fSPEC = mfBit( fl, 128.0 );",
    "  float fh = max( vMfP.y * 0.1, 0.5 ), bw = max( vMfP.z * 0.1, 0.3 ), doorBay = floor( vMfP.w + 0.5 );",
    // vMfU.w packs the face's bay count (low 8 bits) and the BUILDING'S
    // VARIANT (high bits, see VARIANTS): 0 is the plain style
    "  float vr = floor( vMfU.w / 256.0 + 0.001 );",
    "  float u = vMfU.x, v = vMfU.y, top = vMfU.z, bays = vMfU.w - vr * 256.0;",
    "  float vW = mod( vr, 4.0 ), vH = mod( floor( vr / 4.0 ), 4.0 ), vVac = mod( floor( vr / 16.0 ), 2.0 ), vHome = mod( floor( vr / 32.0 ), 2.0 ), vOne = mod( floor( vr / 64.0 ), 2.0 );",
    "  float seed = floor( vMfC.a * 255.0 + 0.5 );",
    "  vec3 N = normalize( vMfN );",
    "  vec3 Vd = normalize( vMfV );",
    // THE FACE'S OWN FRAME, for the openings' depth (parallax below): the
    // horizontal tangent u grows along (signed off the screen derivatives),
    // and how steeply the eye looks into the wall
    "  vec3 mfT = normalize( vec3( N.z, 0.0, -N.x ) + vec3( 1e-5, 0.0, 0.0 ) );",
    "  if ( -( dot( dFdx( vMfV ), mfT ) * dFdx( vMfU.x ) + dot( dFdy( vMfV ), mfT ) * dFdy( vMfU.x ) ) < 0.0 ) mfT = -mfT;",
    "  float mfVn = max( dot( Vd, N ), 0.12 );",
    "  vec2 mfOff = vec2( dot( Vd, mfT ), Vd.y ) / mfVn;",   // metres walked across the face per metre of depth
    // the opening this pixel sits in (cell units) and its depth behind the wall
    "  vec2 oLo = vec2( 2.0 ), oHi = vec2( -1.0 ); float oDep = 0.0;",
    "  float faceId = floor( mod( atan( N.z, N.x ) * 0.63662 + 4.5, 4.0 ) );",
    "#ifdef MF_RAW",
    "  vec3 base = vMfC.rgb;",                                                      // (the copy of a real building: its colour is known)
    "#else",
    "  vec3 base = vMfC.rgb * ( 0.93 + 0.14 * mfH( vec3( seed, 3.1, 7.7 ) ) );",
    "#endif",
    "  vec3 col = base;",
    "  float fwu = max( fwidth( u ), 1e-4 ), fwv = max( fwidth( v ), 1e-4 );",
    "  float um = u * bw, fwum = fwu * bw;",
    "  float cu = fract( u ), cv = fract( v / fh ), flo = floor( v / fh ), colI = floor( u );",
    "  vec2 fwc = vec2( fwu, fwv / fh );",
    "  float blur = smoothstep( 0.3, 0.8, max( fwc.x, fwc.y ) );",
    "  float storeys = floor( top / fh + 0.02 );",
    "  float inWin = step( 0.0, v ) * step( flo, storeys - 1.0 ) * ( 1.0 - fBLANK );",
    "  float ground = 1.0 - step( 0.5, flo );",
    "  float cellH = mfH( vec3( seed + faceId * 37.0 + mode * 5.0, colI, flo ) );",
    // window state every facade style fills in
    "  float wm = 0.0;",          // vision glass coverage at this pixel
    "  float wAvg = 0.0;",        // the style's mean coverage (far filter)
    "  float lvl = 0.5;",         // 0..1 up the pane (blinds, ceiling light)
    "  float reflK = 0.7;",       // mirror strength of this glass
    "  float glassy = 0.0;",      // opaque-glass area (spandrels): reflects, never lit
    // (a home goes to bed: uMfHome, city/household.js share(); core/lodlights.js VS_WINDOWS says the same of its dot)
    "  float litP = mix( mix( 0.52 - 0.2 * uMfLate, 0.66 - 0.54 * uMfLate, fOFF ), uMfHome, vHome * ( 1.0 - fOFF ) );",
    // one household behind one door: all of it is up, or none; then six windows in ten (houseRoll below is the same roll)
    "  litP = mix( litP, 0.6 * step( mfH( vec3( seed, 19.0, 3.0 ) ), uMfHome / 0.6 ), vOne );",
    "  float litK = 1.0;",
    "  float wall = step( 3.5, mode ) * ( 1.0 - step( 13.5, mode ) ) + step( 14.5, mode ) * ( 1.0 - step( 15.5, mode ) ) + step( 19.5, mode );",
    "  vec3 stoneL = mix( base, vec3( 0.86, 0.83, 0.76 ), 0.55 );",
    "  if ( mode < 0.5 ) {",                                                        // PLAIN
    "    float n = mfH( vec3( floor( u * 2.0 ), floor( v * 2.0 ), seed ) );",
    "    col *= 1.0 + ( n - 0.5 ) * 0.06 * mfFade( max( fwu, fwv ), 0.5 );",
    "    if ( fSPEC > 0.5 ) col = mix( col, vec3( 0.86, 0.83, 0.74 ), step( 0.5, fract( u / 0.7 ) ) * mfFade( fwu, 0.7 ) + 0.5 * ( 1.0 - mfFade( fwu, 0.7 ) ) );",
    "    if ( fDOCK > 0.5 ) mfEmit += base * 0.5 * uMfNight;",
    "  } else if ( mode < 1.5 ) {",                                                 // DECK (flat roof)
    // what lies on it (world/textures_surface.js ROOF_SHEET_GLSL): a real roof's own, on the same world metres, so nothing jumps when the
    // roof itself comes. The tan one is gravel
    "    if ( N.y > 0.5 ) {",
    "#ifdef MF_RAW",
    "      vec2 dw = ( -( viewMatrix[ 3 ].xyz * mat3( viewMatrix ) ) - vMfV ).xz;",
    "      rsSheet( col, dw, max( fwidth( dw ), vec2( 1e-4 ) ), step( base.b, base.r * 0.68 ) );",
    "#else",
    "      col *= col; rsSheet( col, vec2( u, v ) + seed * 7.0, vec2( fwu, fwv ), step( base.b, base.r * 0.88 ) ); col = sqrt( col );",      // (these colours are as seen, not as lit)
    "#endif",
    "    }",
    "  } else if ( mode < 2.5 ) {",                                                 // SHINGLE
    "    float r = floor( v / 0.2 );",
    "    float x = u + mod( r, 2.0 ) * 0.17;",
    "    float fa = mfFade( fwv, 0.2 );",
    "    float s = fract( v / 0.2 );",
    "    col *= mix( 1.0, 0.8 + 0.2 * smoothstep( 0.0, 0.3, s ), fa );",
    "    col *= 1.0 - 0.18 * mfLine( x, 0.34, 0.012, fwu ) * fa;",
    "    col *= 1.0 + ( mfH( vec3( floor( x / 0.34 ), r, seed ) ) - 0.5 ) * 0.2 * fa;",
    "  } else if ( mode < 3.5 ) {",                                                 // METAL ROOF (standing seam)
    "    col *= 1.0 + 0.1 * mfLine( u, 0.5, 0.025, fwu );",
    "    col *= 1.0 - 0.05 * mfLine( u + 0.25, 0.5, 0.06, fwu );",
    "    if ( fSPEC > 0.5 ) {",
    "      float band = mfBox( vec2( 0.5, v ), vec2( 0.0, top * 0.5 - 3.6 ), vec2( 1.0, top * 0.5 + 3.6 ), vec2( 0.01, fwv ) );",
    "      float grid = max( mfLine( u, 2.0, 0.05, fwu ), mfLine( v, 1.2, 0.04, fwv ) );",
    "      wm = band * ( 1.0 - grid ); wAvg = wm; reflK = 0.9; litP = 1.0; litK = 0.35; lvl = 0.8;",
    "    }",
    "  } else if ( mode < 4.5 ) {",                                                 // GLASS curtain wall
    "    float mw = clamp( 0.07 / bw, 0.02, 0.12 );",
    "    float sp = clamp( 0.95 / fh, 0.1, 0.4 );",
    "    float lobby = ground * fSHOP;",
    "    vec2 lo = vec2( mw, mix( sp, 0.02, lobby ) ), hi = vec2( 1.0 - mw, mix( 0.965, 0.9, lobby ) );",
    "    wm = mfBox( vec2( cu, cv ), lo, hi, fwc ) * inWin;",
    "    wAvg = ( hi.x - lo.x ) * ( hi.y - lo.y ) * inWin;",
    "    lvl = ( cv - lo.y ) / ( hi.y - lo.y );",
    "    oLo = lo; oHi = hi; oDep = 0.10;",
    "    float gl = mfBox( vec2( cu, cv ), vec2( mw, 0.0 ), vec2( 1.0 - mw, 1.0 ), fwc );",
    "    glassy = mix( gl, 1.0 - 2.0 * mw, blur ) * step( -0.05, v );",
    "    col = mix( base, base * 1.12, 1.0 - gl );",
    "    reflK = 0.95;",
    "    if ( lobby > 0.5 ) litP = 0.9;",
    "  } else if ( mode < 5.5 ) {",                                                 // DECO piers
    "    vec2 lo = vec2( 0.3, 0.14 ), hi = vec2( 0.7, 0.9 );",
    "    oLo = lo; oHi = hi; oDep = 0.16;",
    "    wm = mfBox( vec2( cu, cv ), lo, hi, fwc ) * inWin;",
    "    wAvg = 0.4 * 0.76 * inWin;",
    "    lvl = ( cv - lo.y ) / ( hi.y - lo.y );",
    "    float strip = mfBox( vec2( cu, 0.5 ), vec2( 0.3, 0.0 ), vec2( 0.7, 1.0 ), fwc ) * step( 0.0, v ) * step( v, top );",
    "    col = mix( col, base * vec3( 0.42, 0.4, 0.38 ), mix( strip, 0.4, blur ) * ( 1.0 - fBLANK ) );",
    "    col = mix( col, base * 1.1, mfBox( vec2( 0.5, v ), vec2( 0.0, top + 0.05 ), vec2( 1.0, top + 0.5 ), vec2( 0.01, fwv ) ) );",
    "    reflK = 0.75;",
    "  } else if ( mode > 20.5 ) {",                                                // KIT relief (facade kit boxes, near cells)
    "    float n = mfH( vec3( floor( u * 2.0 ), floor( v * 2.0 ), seed + 7.0 ) );",
    "    col *= 1.0 + ( n - 0.5 ) * 0.06 * mfFade( max( fwu, fwv ), 0.5 );",
    "  } else if ( mode < 8.5 || ( mode > 9.5 && mode < 11.5 ) || mode > 19.5 ) {",  // PUNCHED: stone 6, brick 7, concrete 8, row 10, house 11, stucco 20
    "    vec2 lo = vec2( 0.29, 0.26 ), hi = vec2( 0.71, 0.84 );",
    "    if ( mode > 6.5 && mode < 7.5 ) { lo = vec2( 0.31, 0.27 ); hi = vec2( 0.69, 0.83 ); }",
    "    if ( mode > 7.5 && mode < 8.5 ) { lo = vec2( 0.07, 0.37 ); hi = vec2( 0.93, 0.83 ); }",
    "    if ( mode > 9.5 && mode < 10.5 ) { lo = vec2( 0.24, 0.24 ); hi = vec2( 0.76, 0.85 ); }",
    "    if ( mode > 10.5 ) { lo = vec2( 0.3, 0.3 ); hi = vec2( 0.7, 0.8 ); }",
    // the building's window: narrow / wide / paired, tall / squat / arched
    "    {",
    "      float cx = 0.5 * ( lo.x + hi.x ), hx = 0.5 * ( hi.x - lo.x );",
    "      if ( vW > 0.5 && vW < 1.5 ) hx *= 0.72;",
    "      else if ( vW > 1.5 && vW < 2.5 ) hx = min( hx * 1.32, 0.44 );",
    "      else if ( vW > 2.5 ) hx = min( hx * 1.22, 0.42 );",
    "      lo.x = cx - hx; hi.x = cx + hx;",
    "      if ( vH > 0.5 && vH < 1.5 ) { lo.y = max( 0.12, lo.y - 0.07 ); hi.y = min( 0.9, hi.y + 0.04 ); }",
    "      else if ( vH > 1.5 && vH < 2.5 ) { lo.y += 0.08; hi.y -= 0.05; }",
    "    }",
    "#ifdef MF_RAW",
    "    lo = vec2( 0.5 - 0.5 * vMfG.r, vMfG.g ); hi = vec2( 0.5 + 0.5 * vMfG.r, vMfG.b );",      // (its own openings, city/metro.js panesOn)
    "#else",
    "    fARCH = max( fARCH, step( 2.5, vH ) );",
    "#endif",
    "#ifdef MF_RAW",
    "    oLo = lo; oHi = hi; oDep = 0.08;",
    "#else",
    "    oLo = lo; oHi = hi; oDep = mode > 10.5 && mode < 11.5 ? 0.12 : 0.18;",
    "#endif",
    "    vec2 p = vec2( cu, cv );",
    "    wm = mfBox( p, lo, hi, fwc );",
    // paired: two lights to a bay, a mullion pier between them
    "    if ( vW > 2.5 ) wm *= 1.0 - mfBox( p, vec2( 0.5 * ( lo.x + hi.x ) - 0.035, lo.y - 0.01 ), vec2( 0.5 * ( lo.x + hi.x ) + 0.035, hi.y + 0.01 ), fwc ) * ( 1.0 - blur );",
    "    if ( fARCH > 0.5 ) {",
    "      float r = ( hi.x - lo.x ) * bw * 0.5;",
    "      float xm = ( cu - 0.5 * ( lo.x + hi.x ) ) * bw;",
    "      float ym = max( ( cv - hi.y ) * fh + r, 0.0 );",
    "      wm *= 1.0 - smoothstep( r - fwum, r + fwum, length( vec2( xm, ym ) ) );",
    "    }",
    "    wm *= inWin;",
    "    wAvg = ( hi.x - lo.x ) * ( hi.y - lo.y ) * inWin * ( fARCH > 0.5 ? 0.9 : 1.0 );",
    "    lvl = ( cv - lo.y ) / ( hi.y - lo.y );",
    "    float fade = 1.0 - blur;",
    // the reveal: a shadowed rim just inside the opening's frame
    "    float rim = mfBox( p, lo - vec2( 0.025, 0.02 ), hi + vec2( 0.025, 0.02 ), fwc ) * inWin - wm;",
    "    float sill = mfBox( p, vec2( lo.x - 0.035, lo.y - 0.05 ), vec2( hi.x + 0.035, lo.y ), fwc ) * inWin;",
    "    float lint = mfBox( p, vec2( lo.x - 0.02, hi.y ), vec2( hi.x + 0.02, hi.y + 0.055 ), fwc ) * inWin * ( 1.0 - fARCH );",
    // VACANT: the openings are boarded (weathered plywood), no glass, no light
    "    float board = 0.0;",
    "    if ( vVac > 0.5 ) { board = mix( wm, wAvg, blur ); wm = 0.0; wAvg = 0.0; }",
    // surface texture per style (faded before it can alias)
    "    if ( mode > 5.5 && mode < 6.5 ) {",                                         // ashlar stone
    "      float r = floor( v / 0.6 );",
    "      float j = max( mfLine( v, 0.6, 0.008, fwv ), mfLine( um + mod( r, 2.0 ) * 0.6, 1.2, 0.008, fwum ) );",
    "      col *= 1.0 - 0.12 * j * mfFade( fwv, 0.6 );",
    "      col = mix( col, stoneL * 0.98, mfBox( vec2( 0.5, cv ), vec2( 0.0, 0.0 ), vec2( 1.0, 0.035 ), fwc ) * step( 0.5, flo ) * 0.6 );",
    "    } else if ( ( mode > 6.5 && mode < 7.5 ) || ( mode > 9.5 && mode < 10.5 && fSPEC < 0.5 ) ) {",   // brick
    "      float r = floor( v / 0.077 );",
    "      float fa = mfFade( fwv, 0.077 );",
    "      float x = um + mod( r, 2.0 ) * 0.11;",
    "      float mor = max( mfLine( v, 0.077, 0.006, fwv ), mfLine( x, 0.225, 0.005, fwum ) );",
    "      col *= 1.0 + ( mfH( vec3( floor( x / 0.225 ), r, seed ) ) - 0.5 ) * 0.16 * fa;",
    "      col = mix( col, vec3( 0.62, 0.6, 0.56 ) * 0.9, mor * 0.45 * fa );",
    "    } else if ( mode > 7.5 && mode < 8.5 ) {",                                   // concrete panels + rain streaks
    "      float jt = max( 1.0 - smoothstep( 0.012, 0.012 + fwum * 1.5, min( cu, 1.0 - cu ) * bw ), mfLine( v, fh, 0.012, fwv ) );",
    "      col *= 1.0 - 0.14 * jt * mfFade( fwum, 0.4 );",
    "      float st = mfH( vec3( colI, flo, seed + 3.0 ) );",
    "      float streak = ( 1.0 - smoothstep( 0.0, 0.3, lo.y - cv ) ) * step( cv, lo.y ) * step( abs( cu - 0.2 - 0.6 * st ), 0.08 ) * inWin;",
    "      col *= 1.0 - 0.14 * streak * fade;",
    "      col *= 1.0 + ( mfH( vec3( floor( um / 0.3 ), floor( v / 0.3 ), seed ) ) - 0.5 ) * 0.07 * mfFade( fwv, 0.3 );",
    "    } else if ( ( mode > 9.5 && mode < 10.5 && fSPEC > 0.5 ) || ( mode > 10.5 && mode < 11.5 ) ) {",  // clapboard / siding
    "      float s = fract( v / 0.2 );",
    "      col *= mix( 1.0, 0.86 + 0.14 * smoothstep( 0.0, 0.85, s ), mfFade( fwv, 0.2 ) );",
    "    } else if ( mode > 19.5 ) {",                                                 // stucco
    "      col *= 1.0 + ( mfH( vec3( floor( um / 0.15 ), floor( v / 0.15 ), seed ) ) - 0.5 ) * 0.06 * mfFade( fwv, 0.15 );",
    "    }",
    // trim: houses get painted frames, masonry gets stone sills / lintels
    "    if ( mode > 10.5 ) {",
    "      vec3 trim = vec3( 0.9, 0.89, 0.85 );",
    "      float fr = mfBox( p, lo - vec2( 0.04, 0.035 ), hi + vec2( 0.04, 0.035 ), fwc ) * inWin - wm;",
    "      col = mix( col, trim, clamp( fr, 0.0, 1.0 ) * fade );",
    "      if ( fSPEC > 0.5 ) {",
    "        float sh = ( mfBox( p, vec2( lo.x - 0.13, lo.y ), vec2( lo.x - 0.045, hi.y ), fwc ) + mfBox( p, vec2( hi.x + 0.045, lo.y ), vec2( hi.x + 0.13, hi.y ), fwc ) ) * inWin;",
    "        vec3 shc = mfPal4( mfH( vec3( seed, 5.0, 1.0 ) ), vec3( 0.12, 0.2, 0.14 ), vec3( 0.08, 0.08, 0.09 ), vec3( 0.2, 0.12, 0.09 ), vec3( 0.12, 0.16, 0.24 ) );",
    "        col = mix( col, shc, sh * fade );",
    "      }",
    "      col = mix( col, vec3( 0.55, 0.54, 0.52 ), mfBox( vec2( 0.5, v ), vec2( 0.0, -1.0 ), vec2( 1.0, 0.32 ), vec2( 0.01, fwv ) ) );",
    "    } else {",
    "      col *= 1.0 - 0.35 * clamp( rim, 0.0, 1.0 ) * fade;",
    "      col = mix( col, stoneL, clamp( sill + lint, 0.0, 1.0 ) * fade * ( mode > 7.5 && mode < 8.5 ? 0.0 : 1.0 ) );",
    "      col = mix( col, base * 1.13, mfBox( vec2( 0.5, v ), vec2( 0.0, top + 0.05 ), vec2( 1.0, top + 0.4 ), vec2( 0.01, fwv ) ) );",
    "      col *= mix( 1.0, 0.82, mfBox( vec2( 0.5, v ), vec2( 0.0, -1.0 ), vec2( 1.0, 0.75 ), vec2( 0.01, fwv ) ) * ( 1.0 - fSHOP ) );",
    "    }",
    "    col = mix( col, vec3( 0.52, 0.44, 0.33 ) * ( 0.8 + 0.25 * mfH( vec3( colI, flo, seed + 5.0 ) ) ), board );",
    "    reflK = mode > 10.5 ? 0.55 : 0.65;",
    "  } else if ( mode < 9.5 ) {",                                                  // METAL shed / tank
    "    float cor = 0.5 + 0.5 * sin( um * 33.07 );",
    "    col *= 1.0 - 0.09 * cor * mfFade( fwum, 0.19 ) - 0.045 * ( 1.0 - mfFade( fwum, 0.19 ) );",
    "    if ( fBLANK > 0.5 ) {",
    "      col *= 1.0 - 0.16 * mfLine( v, 1.6, 0.03, fwv );",
    "      col *= 1.0 - 0.1 * mfLine( u, 1.0, 0.02, fwu );",
    "    } else {",
    "      col = mix( col, vec3( 0.5, 0.49, 0.47 ), mfBox( vec2( 0.5, v ), vec2( 0.0, -1.0 ), vec2( 1.0, 1.1 ), vec2( 0.01, fwv ) ) );",
    "      float even = 1.0 - mod( colI, 2.0 );",
    "      if ( top > 5.0 ) {",
    "        vec2 lo = vec2( 0.08, top - 2.4 ), hi = vec2( 0.92, top - 1.3 );",
    "        wm = mfBox( vec2( cu, v ), lo, hi, vec2( fwu, fwv ) ) * even;",
    "        oLo = vec2( lo.x, lo.y / fh ); oHi = vec2( hi.x, hi.y / fh ); oDep = 0.08 * even;",
    "        wAvg = 0.84 * 0.5 * 1.1 / fh;",
    "        lvl = ( v - lo.y ) / 1.1; litP = 0.3; reflK = 0.5;",
    "      }",
    "      if ( fDOCK > 0.5 ) {",
    "        float dkB = step( abs( mod( colI, 3.0 ) - 1.0 ), 0.1 ) * step( 0.1, abs( colI - doorBay ) );",
    "        float dk = mfBox( vec2( cu, v ), vec2( 0.12, -1.0 ), vec2( 0.88, 4.4 ), vec2( fwu, fwv ) ) * dkB;",
    "        vec3 dc = vec3( 0.6, 0.61, 0.6 ) * ( 1.0 - 0.12 * mfLine( v, 0.12, 0.012, fwv ) );",
    "        col = mix( col, dc, dk );",
    "        col = mix( col, vec3( 0.95, 0.75, 0.2 ), mfBox( vec2( cu, v ), vec2( 0.1, -1.0 ), vec2( 0.12, 1.0 ), vec2( fwu, fwv ) ) * dkB );",
    "      }",
    "    }",
    "  } else if ( mode < 12.5 ) {",                                                 // STRIP / MALL walls
    "    float fa = mfFade( fwv, 0.2 );",
    "    float r = floor( v / 0.2 );",
    "    float cmu = max( mfLine( v, 0.2, 0.006, fwv ), mfLine( um + mod( r, 2.0 ) * 0.2, 0.4, 0.006, fwum ) );",
    "    col *= 1.0 - 0.12 * cmu * fa;",
    "    col = mix( col, base * 0.85, mfLine( v, fh, 0.08, fwv ) * step( fh * 0.5, v ) );",
    "    if ( fSHOP < 0.5 && fDOOR < 0.5 ) {",
    "      float sd = mfBox( vec2( cu, v ), vec2( 0.34, -1.0 ), vec2( 0.66, 2.2 ), vec2( fwu, fwv ) ) * step( abs( mod( colI, 6.0 ) - 3.0 ), 0.1 );",
    "      col = mix( col, vec3( 0.45, 0.47, 0.48 ), sd );",
    "    }",
    "  } else if ( mode < 13.5 ) {",                                                 // STADIUM outer wall
    "    float rib = 1.0 - smoothstep( 0.45, 0.45 + fwum * 1.5, min( cu, 1.0 - cu ) * bw );",
    "    float op = mfBox( vec2( cu, v ), vec2( 0.0, 5.0 ), vec2( 1.0, 7.4 ), vec2( fwu, fwv ) ) + mfBox( vec2( cu, v ), vec2( 0.0, 15.5 ), vec2( 1.0, 17.9 ), vec2( fwu, fwv ) );",
    "    op *= 1.0 - rib;",
    "    col = mix( col, vec3( 0.1, 0.1, 0.11 ), op );",
    "    col = mix( col, base * 1.12, rib );",
    "    col = mix( col, base * 1.06, mfBox( vec2( 0.5, v ), vec2( 0.0, top - 3.0 ), vec2( 1.0, top + 10.0 ), vec2( 0.01, fwv ) ) );",
    "    mfEmit += vec3( 1.0, 0.9, 0.72 ) * op * 0.55 * uMfNight;",
    "  } else if ( mode < 14.5 ) {",                                                 // STANDS
    "    float fa = mfFade( fwv, 0.85 );",
    "    float rw = fract( v / 0.85 );",
    "    float seat = smoothstep( 0.3, 0.36, rw ) * ( 1.0 - smoothstep( 0.86, 0.92, rw ) );",
    "    float aisle = 1.0 - smoothstep( 0.6, 0.6 + fwu * 1.5, abs( fract( u / 14.0 + 0.5 ) - 0.5 ) * 14.0 );",
    "    float sm = mix( seat, 0.6, 1.0 - fa ) * ( 1.0 - mix( aisle, 0.085, 1.0 - mfFade( fwu, 14.0 ) ) );",
    "    col = mix( vec3( 0.56, 0.56, 0.54 ) * ( 0.85 + 0.15 * rw ), base, sm );",
    "  } else if ( mode < 15.5 ) {",                                                 // BARN boards + doors
    "    float fa = mfFade( fwum, 0.3 );",
    "    col *= 1.0 - 0.16 * mfLine( um, 0.3, 0.012, fwum ) * fa;",
    "    col = mix( col, vec3( 0.55, 0.54, 0.52 ), mfBox( vec2( 0.5, v ), vec2( 0.0, -1.0 ), vec2( 1.0, 0.4 ), vec2( 0.01, fwv ) ) );",
    "    if ( fDOOR > 0.5 ) {",
    "      float fw2 = bays * bw * 0.5;",
    "      vec2 dp = vec2( ( um - fw2 ) / 2.4, v / 2.15 - 1.0 );",
    "      float door = mfBox( dp, vec2( -1.0 ), vec2( 1.0 ), vec2( fwum / 2.4, fwv / 2.15 ) );",
    "      vec2 bq = dp - vec2( mfOff.x / 2.4, mfOff.y / 2.15 ) * 0.2;",
    "      col = mix( col, base * 0.55, door * ( 1.0 - step( abs( bq.x ), 1.0 ) * step( abs( bq.y ), 1.0 ) ) * ( 1.0 - blur ) );",
    "      dp = mix( bq, dp, blur );",
    "      float inner = mfBox( dp, vec2( -0.92 ), vec2( 0.92 ), vec2( fwum / 2.4, fwv / 2.15 ) );",
    "      float xb = max( 1.0 - smoothstep( 0.05, 0.09, abs( dp.x - dp.y ) ), 1.0 - smoothstep( 0.05, 0.09, abs( dp.x + dp.y ) ) ) * inner;",
    "      col = mix( col, vec3( 0.9, 0.88, 0.84 ), clamp( door - inner + xb, 0.0, 1.0 ) );",
    "      float loft = mfBox( vec2( um - fw2, v ), vec2( -1.0, 5.4 ), vec2( 1.0, 7.0 ), vec2( fwum, fwv ) );",
    "      col = mix( col, base * 0.55, loft );",
    "    }",
    "  } else if ( mode < 16.5 ) {",                                                 // MANSARD slate + dormers
    "    float r = floor( v / 0.17 );",
    "    float fa = mfFade( fwv, 0.17 );",
    "    col *= mix( 1.0, 0.82 + 0.18 * smoothstep( 0.0, 0.3, fract( v / 0.17 ) ), fa );",
    "    col *= 1.0 + ( mfH( vec3( floor( ( um + mod( r, 2.0 ) * 0.14 ) / 0.28 ), r, seed ) ) - 0.5 ) * 0.14 * fa;",
    "    if ( fBLANK < 0.5 ) {",
    "      vec2 lo = vec2( 0.3, 0.45 ), hi = vec2( 0.7, 1.85 );",
    "      wm = mfBox( vec2( cu, v ), lo, hi, vec2( fwu, fwv ) );",
    "      float fr = mfBox( vec2( cu, v ), lo - vec2( 0.05, 0.1 ), hi + vec2( 0.05, 0.14 ), vec2( fwu, fwv ) ) - wm;",
    "      col = mix( col, vec3( 0.86, 0.85, 0.8 ), fr );",
    "      wAvg = 0.4 * 1.4 / 2.6; lvl = ( v - lo.y ) / 1.4;",
    "      cellH = mfH( vec3( seed + faceId * 37.0 + 81.0, colI, 99.0 ) );",
    "    }",
    "  } else if ( mode < 17.5 ) {",                                                 // GLASS ROOF / glazed screens
    "    float grid = max( mfLine( u, 1.6, 0.045, fwu ), mfLine( v, 1.25, 0.04, fwv ) );",
    "    wm = 1.0 - grid; wAvg = 0.9; reflK = 0.9; litP = 1.0; litK = 0.3; lvl = 0.8;",
    "    cellH = 0.0;",
    "  } else if ( mode < 18.5 ) {",                                                 // GRASS (pitch)
    "    col *= 0.94 + 0.1 * step( 0.5, fract( u / 12.0 ) ) * mfFade( fwu, 12.0 ) + 0.05 * ( 1.0 - mfFade( fwu, 12.0 ) );",
    "  } else if ( mode < 19.5 ) {",                                                 // LAMP (flood heads)
    "    col = vec3( 0.82, 0.83, 0.84 );",
    "    mfEmit += vec3( 1.0, 0.97, 0.9 ) * ( 0.08 + 3.2 * uMfNight );",
    "  }",
    // ---- storefront on a shop ground floor (masonry, glass lobbies excluded) ----
    "  if ( fSHOP > 0.5 && ground > 0.5 && v > -0.1 && ( ( mode > 4.5 && mode < 8.5 ) || ( mode > 9.5 && mode < 10.5 ) || ( mode > 11.5 && mode < 12.5 ) ) ) {",
    "    float gTop = min( 3.3, fh - 0.75 );",
    "    float sf = mfBox( vec2( cu, v ), vec2( 0.03, 0.35 ), vec2( 0.97, gTop ), vec2( fwu, fwv ) );",
    "    if ( bw > 2.4 ) sf *= 1.0 - ( 1.0 - smoothstep( 0.012, 0.012 + fwu, abs( cu - 0.5 ) ) ) * ( 1.0 - blur );",
    "    float fas = mfBox( vec2( cu, v ), vec2( 0.0, gTop + 0.18 ), vec2( 1.0, min( gTop + 1.7, fh - 0.12 ) ), vec2( fwu, fwv ) );",
    "    float tn = mfH( vec3( floor( u / 2.0 ), seed, 21.0 ) );",
    "    vec3 tc = mfPal4( tn, vec3( 0.13, 0.24, 0.18 ), vec3( 0.32, 0.1, 0.1 ), vec3( 0.12, 0.15, 0.26 ), vec3( 0.1, 0.1, 0.11 ) );",
    "    tc = mix( tc, base * 0.9, step( 0.8, mfH( vec3( tn, 3.0, seed ) ) ) );",
    "#ifndef MF_RAW",
    "    col = mix( col, tc, fas );",
    "#endif",
    "    col = mix( col, vec3( 0.3, 0.3, 0.31 ), mfBox( vec2( 0.5, v ), vec2( 0.0, -1.0 ), vec2( 1.0, 0.35 ), vec2( 0.01, fwv ) ) );",
    "    wm = sf; wAvg = 0.9 * ( gTop - 0.35 ) / fh; lvl = ( v - 0.35 ) / ( gTop - 0.35 ); reflK = 0.6;",
    "    if ( vVac > 0.5 ) { col = mix( col, vec3( 0.5, 0.43, 0.33 ), mix( sf, wAvg, blur ) ); wm = 0.0; wAvg = 0.0; }",
    "    litP = 0.85; cellH = mfH( vec3( seed, colI, 44.0 + faceId ) );",
    "  }",
    // ---- the door (houses, rows, lobbies, mall entrances) ----
    "  if ( fDOOR > 0.5 && ground > 0.5 && abs( colI - doorBay ) < 0.1 && mode > 4.5 && mode != 15.0 ) {",
    "    float d0 = mode > 9.5 && mode < 10.5 && fSHOP < 0.5 ? 0.55 : 0.02;",
    "    float dw = min( 1.1 / bw, 0.8 ) * 0.5;",
    "    if ( mode > 11.5 && mode < 12.5 ) {",                                         // a mall entrance: a glazed bay
    "      float eTop = min( top - 0.6, 7.6 );",
    "      float ent = mfBox( vec2( cu, v ), vec2( 0.06, 0.02 ), vec2( 0.94, eTop ), vec2( fwu, fwv ) );",
    // the glazed entrance stands 20 cm back: its reveal, then mullioned doors
    "      vec2 eq = vec2( cu, v ) - vec2( mfOff.x / bw, mfOff.y ) * 0.2;",
    "      float eIn = step( 0.06, eq.x ) * step( eq.x, 0.94 ) * step( 0.02, eq.y ) * step( eq.y, eTop );",
    "      float eMul = ( 1.0 - smoothstep( 0.02, 0.035, abs( fract( ( eq.x - 0.06 ) / 0.22 + 0.5 ) - 0.5 ) * 0.22 * bw ) ) * ( 1.0 - blur );",
    "      col = mix( col, base * 0.6, ent * ( 1.0 - eIn ) * ( 1.0 - blur ) );",
    "      col = mix( col, vec3( 0.16, 0.17, 0.18 ), ent * eIn * eMul );",
    "      wm = max( wm, ent * mix( eIn * ( 1.0 - eMul ), 1.0, blur ) ); litP = 1.0; lvl = v / 7.6; cellH = 0.0;",
    "    } else {",
    "      float dr = mfBox( vec2( cu, v ), vec2( 0.5 - dw, d0 ), vec2( 0.5 + dw, d0 + 2.25 ), vec2( fwu, fwv ) );",
    "      float dh = mfH( vec3( seed, 17.0, faceId ) );",
    "      vec3 dc = mfPal4( dh, vec3( 0.14, 0.25, 0.18 ), vec3( 0.35, 0.11, 0.11 ), vec3( 0.11, 0.16, 0.27 ), vec3( 0.42, 0.29, 0.19 ) );",
    "      if ( mode > 10.5 && mode < 11.5 && dh > 0.6 ) dc = vec3( 0.86, 0.85, 0.8 );",
    "      if ( vVac > 0.5 ) dc = vec3( 0.5, 0.43, 0.33 );",
    // THE DOOR IS SET BACK 15 cm in its opening: where the eye's ray leaves
    // the opening before it reaches the leaf you see the reveal (jambs in
    // shadow, the head darker); on the leaf, at its own depth, stiles, rails
    // and two panels
    "      vec2 dq = vec2( cu, v ) - vec2( mfOff.x / bw, mfOff.y ) * 0.15;",
    "      float dIn = step( 0.5 - dw, dq.x ) * step( dq.x, 0.5 + dw ) * step( d0, dq.y ) * step( dq.y, d0 + 2.25 );",
    "      float dFade = 1.0 - blur;",
    "      vec3 dRev = base * mix( 0.6, 0.48, step( d0 + 2.25, dq.y ) );",
    "      vec2 dl = vec2( ( dq.x - ( 0.5 - dw ) ) / ( 2.0 * dw ), ( dq.y - d0 ) / 2.25 );",
    "      float pan = max( mfBox( dl, vec2( 0.2, 0.1 ), vec2( 0.8, 0.44 ), vec2( 0.02 ) ), mfBox( dl, vec2( 0.2, 0.54 ), vec2( 0.8, 0.88 ), vec2( 0.02 ) ) );",
    "      vec3 leafC = dc * ( 1.0 - 0.22 * pan * dFade );",
    // a shop's door is glass in a dark aluminium frame
    // a shop's door and a glass tower's lobby door are glass in a dark frame
    "      float glzD = max( fSHOP, step( 3.5, mode ) * step( mode, 4.5 ) );",
    "      float dGl = glzD * mfBox( dl, vec2( 0.13, 0.1 ), vec2( 0.87, 0.93 ), vec2( 0.02 ) ) * dIn;",
    "      if ( glzD > 0.5 ) leafC = vec3( 0.15, 0.16, 0.17 );",
    "      col = mix( col, mix( dRev, leafC, mix( dIn, 1.0, blur ) ), dr );",
    "      wm *= 1.0 - dr;",
    "      wm = max( wm, dr * dGl * ( 1.0 - blur ) );",
    // THE HOUSE NUMBER beside a row's or a house's door: two brass digits
    "      if ( mode > 9.5 && mode < 11.5 && vVac < 0.5 ) {",
    "        float hn = floor( 2.0 + mfH( vec3( seed, colI, 23.0 + faceId ) ) * 97.0 );",
    "        float nx0 = 0.5 - dw - 0.05 - 0.2 / bw, ny0 = d0 + 1.62;",
    "        vec2 np = vec2( ( cu - nx0 ) * bw / 0.1, ( v - ny0 ) / 0.16 );",
    "        float dg = 0.0;",
    "        if ( np.y > 0.0 && np.y < 1.0 && np.x > 0.0 && np.x < 2.0 ) dg = mfDigit( vec2( fract( np.x ), np.y ), np.x < 1.0 ? floor( hn / 10.0 ) : mod( hn, 10.0 ) );",
    "        col = mix( col, vec3( 0.78, 0.62, 0.3 ), dg * ( 1.0 - blur ) );",
    "      }",
    "      float tr = mfBox( vec2( cu, v ), vec2( 0.5 - dw, d0 + 2.35 ), vec2( 0.5 + dw, d0 + 2.7 ), vec2( fwu, fwv ) ) * step( 9.5, mode ) * step( mode, 10.5 );",
    "      wm = max( wm, tr );",
    "      float sc = mfBox( vec2( cu, v ), vec2( 0.5 + dw + 0.03, d0 + 1.8 ), vec2( 0.5 + dw + 0.03 + 0.16 / bw, d0 + 2.0 ), vec2( fwu, fwv ) );",
    "      mfEmit += vec3( 1.0, 0.78, 0.45 ) * sc * 2.0 * uMfNight * ( 1.0 - vVac );",
    // WHAT THE LAMP LIGHTS: at night it lit nothing but itself (a glowing
    // square beside a black door on a black wall). Its light falls on the
    // wall and the door round it, a warm pool fading over about a metre, on
    // the facade's own pixels (no light source: nothing per frame, nothing
    // for a phone to pay), faded out before the bay's edges
    "      vec2 lpq = vec2( ( cu - ( 0.5 + dw + 0.03 + 0.08 / bw ) ) * bw, v - ( d0 + 1.9 ) );",
    "      float lpool = exp( -dot( lpq, lpq ) * 1.1 ) * smoothstep( 0.0, 0.12, cu ) * smoothstep( 0.0, 0.12, 1.0 - cu );",
    "      mfEmit += col * vec3( 1.0, 0.82, 0.55 ) * lpool * 0.9 * uMfNight * ( 1.0 - vVac );",
    "    }",
    "  }",
    // ---- a street door that is shut for good: slats, a hood over them, a bottom rail, a dark line of guides ----
    "  if ( fGAR > 0.5 && fDOOR > 0.5 ) {",
    "    if ( ground > 0.5 && abs( colI - doorBay ) < 0.1 ) {",
    "      float gw = min( 0.95 / bw, 0.47 ), gx = ( cu - 0.5 ) / gw;",
    "      float gr = mfBox( vec2( cu, v ), vec2( 0.5 - gw, 0.0 ), vec2( 0.5 + gw, 2.55 ), vec2( fwu, fwv ) );",
    "      vec3 gc = vec3( 0.42, 0.44, 0.45 ) * ( 1.0 - 0.45 * mfLine( v, 0.09, 0.022, fwv ) * mfFade( fwv, 0.09 ) );",
    "      gc = mix( gc, vec3( 0.2, 0.21, 0.22 ), max( max( step( 2.27, v ), step( v, 0.1 ) ), step( 0.93, abs( gx ) ) ) );",
    "      col = mix( col, gc, gr ); wm *= 1.0 - gr;",
    "    }",
    "  } else if ( fGAR > 0.5 ) {",
    "    float gd = mfBox( vec2( cu, v ), vec2( 0.07, 0.0 ), vec2( 0.93, 2.3 ), vec2( fwu, fwv ) );",
    // the roller door hangs 25 cm back in its opening
    "    vec2 gq = vec2( cu, v ) - vec2( mfOff.x / bw, mfOff.y ) * 0.25;",
    "    float gIn = step( 0.07, gq.x ) * step( gq.x, 0.93 ) * step( gq.y, 2.3 );",
    "    vec3 gc = vec3( 0.86, 0.85, 0.82 ) * ( 1.0 - 0.14 * mfLine( gq.y, 0.55, 0.02, fwv ) );",
    "    col = mix( col, mix( base * 0.58, gc, mix( gIn, 1.0, blur ) ), gd ); wm = 0.0; wAvg = 0.0;",
    "  }",
    // ---- the clock face (campus tower): no numerals, no text ----
    "  if ( fSPEC > 0.5 && mode > 6.5 && mode < 7.5 ) {",
    "    vec2 cp = vec2( um - bays * bw * 0.5, v - top );",
    "    float d = length( cp );",
    "    float aa = max( fwum, fwv );",
    "    float disc = 1.0 - smoothstep( 2.3 - aa, 2.3 + aa, d );",
    "    float rim = disc - ( 1.0 - smoothstep( 2.05 - aa, 2.05 + aa, d ) );",
    "    vec2 hd = uMfHands.xy, md = uMfHands.zw;",   // the game's time: hour hand, minute hand (set by tick, once a game minute)
    "    float hh = 1.0 - smoothstep( 0.07, 0.07 + aa, length( cp - hd * clamp( dot( cp, hd ), 0.0, 1.2 ) ) );",
    "    float mh = 1.0 - smoothstep( 0.05, 0.05 + aa, length( cp - md * clamp( dot( cp, md ), 0.0, 1.8 ) ) );",
    "    col = mix( col, vec3( 0.9, 0.87, 0.78 ), disc );",
    "    col = mix( col, vec3( 0.08 ), clamp( rim + ( hh + mh ) * disc, 0.0, 1.0 ) );",
    "    mfEmit += vec3( 0.95, 0.88, 0.7 ) * disc * ( 1.0 - clamp( rim + hh + mh, 0.0, 1.0 ) ) * 0.7 * uMfNight;",
    "  }",
    // ---- THE OPENING HAS DEPTH: the glass and its frame stand oDep behind the
    //      wall. Follow the eye's ray to the glass plane: where it leaves the
    //      opening first you are looking at the REVEAL (a jamb, the head in
    //      shadow, the sill catching the sky); where it reaches the glass, the
    //      frame round it and the room behind are drawn at the glass's depth.
    //      Faded to the flat average before it can alias. ----
    "  if ( oDep > 0.0 && wm > 0.001 && blur < 0.99 ) {",
    "    vec2 pg = vec2( cu, cv ) - vec2( mfOff.x / bw, mfOff.y / fh ) * oDep;",
    "    float inX = step( oLo.x, pg.x ) * step( pg.x, oHi.x ), inY = step( oLo.y, pg.y ) * step( pg.y, oHi.y );",
    "    float rev = ( 1.0 - inX * inY ) * ( 1.0 - blur );",
    "    float sillF = step( pg.y, oLo.y ), headF = step( oHi.y, pg.y );",
    "    vec3 rc = base * ( 0.66 + 0.24 * sillF - 0.16 * headF );",
    "    vec2 fdm = min( pg - oLo, oHi - pg ) * vec2( bw, fh );",
    "    float frame = ( 1.0 - smoothstep( 0.04, 0.055, min( fdm.x, fdm.y ) ) ) * inX * inY * ( 1.0 - blur );",
    "    col = mix( col, rc, rev * wm );",
    "    col = mix( col, vec3( 0.16, 0.17, 0.18 ), frame * wm );",
    "    wm *= ( 1.0 - rev ) * ( 1.0 - frame );",
    "    lvl = mix( ( pg.y - oLo.y ) / max( oHi.y - oLo.y, 1e-3 ), lvl, blur );",
    "  }",
    // ---- ground contact grime on every wall ----
    "  col *= mix( 1.0, 0.84 + 0.16 * smoothstep( -0.3, 2.2, v ), wall );",
    // ---- street-canyon occlusion: the lower storeys see less sky (the
    //      buildings across the street hide it), so a facade darkens toward
    //      its foot; from a distance this is what seats a city on its ground
    "  col *= mix( 1.0, 0.9 + 0.1 * smoothstep( 0.0, 14.0, v ), wall );",
    // ---- glass: interior by day, a reflected sky, lit rooms by night ----
    "  float g = mix( wm, wAvg, blur );",
    "#ifdef MF_RAW",
    // THE PANE OF A REAL WINDOW is a pale sheet that shines with the sky by day and hardly by night (city/buildings.js tintMats, NIGHT_LIFT):
    // three glasses, six tenths of a sheet over the room behind it
    "  if ( g + glassy > 0.001 ) {",
    "    float gk = mod( seed, 3.0 ), gAll = clamp( g + glassy * ( 1.0 - g ), 0.0, 1.0 ), nl = 1.0 - 0.88 * smoothstep( 0.0, 1.0, uMfNight );",
    "    vec3 gc = gk < 0.5 ? vec3( 0.749, 0.914, 0.969 ) : gk < 1.5 ? vec3( 0.784, 0.937, 0.859 ) : vec3( 0.941, 0.867, 0.698 );",
    "    vec3 ge = gk < 0.5 ? vec3( 0.247, 0.541, 0.651 ) : gk < 1.5 ? vec3( 0.247, 0.612, 0.49 ) : vec3( 0.651, 0.502, 0.247 );",
    "    gc = mix( gc, vec3( 0.88, 0.87, 0.82 ), 0.7 );",
    "    float bl = step( 0.6, mfH( vec3( cellH * 91.0, seed, 5.0 ) ) ) * ( 1.0 - blur );",
    // (three in ten look into a dark room)
    "    float dk = mix( 1.0 - 0.5 * step( 0.7, mfH( vec3( cellH * 33.0, seed, 2.0 ) ) ), 0.85, blur );",
    // (a wall of glass from slab to slab is looked through, not at: the floors behind it are in their own shade)
    "    dk *= 1.0 - 0.56 * step( 0.85, vMfG.r );",
    "    col = mix( col, ( gc * MF_PANE + mix( 0.04, 0.16, bl ) ) * dk, gAll );",
    "    mfEmit += ge * 0.3 * nl * gAll;",
    "    float litOn = mix( step( cellH, litP ), litP, blur );",
    // (a lit room at two hundred metres is a dim room behind glass, two in five by a warm lamp; the glow is what is left of it from afar)
    "    vec3 roomC = mix( vec3( 0.07, 0.095, 0.105 ), vec3( 0.18, 0.145, 0.08 ), step( 0.68, mfH( vec3( cellH * 57.0, seed, 8.0 ) ) ) * ( 1.0 - blur ) + 0.4 * blur );",
    "    roomC = mix( roomC, vec3( 0.8, 0.59, 0.34 ), smoothstep( 160.0, 900.0, length( vMfV ) ) );",
    "    mfEmit += roomC * litOn * g * uMfNight * litK;",
    "  }",
    "  if ( false ) {",
    "#else",
    "  if ( g + glassy > 0.001 ) {",
    "#endif",
    "    vec3 gt = vMfG.rgb;",
    "    float bl = step( 0.68, mfH( vec3( cellH * 91.0, seed, 5.0 ) ) ) * step( 1.0 - 0.5 * mfH( vec3( cellH * 13.0, 2.0, seed ) ), lvl );",
    "    vec3 inter = mix( gt * 0.55, vec3( 0.72, 0.69, 0.62 ), bl * 0.8 * ( 1.0 - blur ) );",
    "    float ndv = clamp( dot( N, Vd ), 0.0, 1.0 );",
    "    float fres = 0.05 + 0.95 * pow( 1.0 - ndv, 5.0 );",
    "    vec3 R = reflect( -Vd, N );",
    "    vec3 sky = mix( uMfSky, uMfZen, smoothstep( 0.02, 0.7, R.y ) );",
    "    sky = mix( uMfSky * 0.38, sky, smoothstep( -0.06, 0.03, R.y + ( cellH - 0.5 ) * 0.05 ) );",
    "    float rk = reflK * ( 0.3 + 0.7 * fres ) * ( 0.85 + 0.3 * cellH );",
    "    float gAll = clamp( g + glassy * ( 1.0 - g ), 0.0, 1.0 );",
    "    col = mix( col, mix( inter, gt * 0.9, glassy * ( 1.0 - g ) ) * ( 1.0 - rk ), gAll );",
    "    mfEmit += sky * rk * gAll;",
    "    float litOn = mix( step( cellH, litP ), litP, blur );",
    "    float warm = step( 0.32, mfH( vec3( cellH * 7.0, seed * 0.37, 11.0 ) ) );",
    "    vec3 lc = mix( vec3( 0.62, 0.74, 1.0 ), vec3( 1.0, 0.74, 0.42 ), warm ) * ( 0.55 + 0.6 * mfH( vec3( cellH * 3.3, 1.0, seed ) ) );",
    "    lc *= mix( 0.7 + 0.5 * clamp( lvl, 0.0, 1.0 ), 0.95, blur );",
    // THE FAR WINDOWS ARE LIGHTS. Once a window cell is a few pixels wide
    // its own lit dot (core/lodlights.js, the same hash per cell) carries it,
    // so the averaged emission that used to paint the whole far facade as one
    // flat lit wall keeps only the room glow between the dots. The fade is
    // the cell's width on screen, the measure the dots fade in by.
    "    float mfPx = bw * uMfProj / max( length( vMfV ), 1.0 );",
    "    float mfDot = ( step( 3.5, mode ) * ( 1.0 - step( 8.5, mode ) ) + step( 9.5, mode ) * ( 1.0 - step( 11.5, mode ) ) + step( 19.5, mode ) * ( 1.0 - step( 20.5, mode ) ) ) * ( 1.0 - vVac );",
    "    mfEmit += lc * litOn * g * uMfNight * 1.25 * litK * ( 1.0 - 0.8 * mfDot * ( 1.0 - smoothstep( 2.5, 6.0, mfPx ) ) );",
    "  }",
    // ---- THE ALBEDO IS DECODED. Every colour above (the plan's district
    //      palettes, the deck/plant tables, the shader's own trims) is an
    //      sRGB DISPLAY colour, and it used to go to the lights as if it were
    //      linear reflectance: limestone 0xcdbf9f reflected 80%, a gravel roof
    //      52%, brick 0x8a3b26 came out salmon. Through the lights, the graded
    //      ACES and the fog every pale wall and every roof landed at 220-250,
    //      the horizon's own white, and brick at (235,170,130): "they look
    //      all the same and white. And some like orangish". Decoded (the
    //      sRGB curve, polynomial fit) and eased 30% toward grey (the grade
    //      adds +14% saturation and ACES pushes reds to orange), limestone
    //      lands at ~230 in sun / 200 in shade, brick is brick red, tar and
    //      gravel roofs are 50-170, glass reads dark. Near and far are one
    //      material, so the swap still matches.
    "  col = max( col, vec3( 0.0 ) );",
    // MF_RAW (the far copy of a building.js shell, city/metro.js BUILT): the
    // shell's own wall colour goes to the lights as its Lambert material
    // sends it (no decode, no ease), so the copy is the colour of the shell
    "#ifdef MF_RAW",
    "  diffuseColor.rgb = col;",
    "#else",
    "  col = col * ( col * ( col * 0.305306011 + 0.682171111 ) + 0.012522878 );",
    "  diffuseColor.rgb = mix( vec3( dot( col, vec3( 0.2126, 0.7152, 0.0722 ) ) ), col, 0.7 );",
    "#endif",
    "}",
  ].join("\n");

  // ---------------------------------------------------------------------
  //  MATERIALS
  // ---------------------------------------------------------------------
  const U = {
    uMfNight: { value: 0 }, uMfLate: { value: 0 }, uMfHome: { value: 0.52 }, uMfProj: { value: 1000 }, uMfHands: { value: new THREE.Vector4(-0.866, 0.5, 0.866, 0.5) },
    uMfSky: { value: new THREE.Color(0.62, 0.7, 0.8) }, uMfZen: { value: new THREE.Color(0.36, 0.5, 0.7) },
  };
  let mat = null, hooked = false;
  function injectFrag(sh) {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n" + CBZ.ROOF_SHEET_GLSL + "\n" + MF_PARS)
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + MF_MAIN)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += mfEmit;");
  }
  function okShader(sh) {
    return sh.vertexShader.indexOf("#include <project_vertex>") >= 0 && sh.fragmentShader.indexOf("#include <color_fragment>") >= 0 &&
      sh.fragmentShader.indexOf("#include <emissivemap_fragment>") >= 0;
  }
  /* one fabric material. opts.plain: the ordinary fog (a far copy of a
     shell that fogs like the shell), else the ground's scaled fog + air;
     opts.raw: MF_RAW colours (above); opts.ready: a facade cell's (FACADE CELLS), whose relief comes out of its wall */
  function makeMaterial(opts) {
    opts = opts || {};
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    m.name = "metro-fabric" + (opts.raw ? "-raw" : "") + (opts.plain ? "-plain" : "");
    m.fog = true;
    m.extensions = { derivatives: true };           // WebGL1: fwidth (r128 reads material.extensions.derivatives)
    m.userData.metroFabric = true;
    m.userData.cbzInstanceBounded = true;      // (its shader never moves a corner, a facade cell's by no more than its relief: core/drawpack.js may divide a tile)
    if (opts.raw) m.defines = { MF_RAW: "" };
    m.onBeforeCompile = function (sh) {
      if (!okShader(sh)) return;
      injectFrag(sh);
      if (opts.ready) kitVertex(sh, opts.ready);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aMfC;\nattribute vec4 aMfG;\nattribute vec4 aMfP;\nattribute vec4 aMfU;\n" + MF_VARY)
        .replace("#include <project_vertex>", [
          "#include <project_vertex>",
          "vMfC = aMfC; vMfG = aMfG; vMfP = aMfP;",
          opts.ready ? "vMfU = vec4( aMfU.x / 32.0, aMfU.y / 16.0, 0.0, 0.0 );" : "vMfU = vec4( aMfU.x / 32.0, aMfU.y / 16.0, aMfU.z / 16.0, aMfU.w );",
          "vec4 mfW = modelMatrix * vec4( transformed, 1.0 );",
          // the eye from viewMatrix: r128 never uploads cameraPosition to a
          // Lambert program (WebGLRenderer.setProgram), so it read (0,0,0)
          // and every facade took its fresnel, its sky reflection and its
          // window depth from the world origin instead of the camera
          "vMfV = -( viewMatrix[ 3 ].xyz * mat3( viewMatrix ) ) - mfW.xyz;",
          "vMfN = normalize( mat3( modelMatrix ) * objectNormal );",
        ].join("\n"));
    };
    const key = "cbzMetroFabric8" + (opts.raw ? "r" : "") + (opts.plain ? "p" : "") + (opts.ready ? "k" : "");
    m.customProgramCacheKey = function () { return key; };
    // atmospheric perspective of the land it stands on (see the header):
    // the fog's scale, and with it the air (terrain_overhaul.js aerialHaze)
    // that fills the kilometres the scaled fog never reaches: blue-grey,
    // not white
    if (!opts.plain && CBZ.terrainFogScale) CBZ.terrainFogScale(m, FOG_SCALE);
    hook();
    return m;
  }
  /* THE RELIEF COMES OUT OF THE WALL BY DISTANCE. uMfKit: full at x metres, all of it behind the painted wall at y and beyond, where
     its cell is built and dropped; z the eye's height as the cells' distances count it (city/metro.js). `ready` is for a cell that
     was late: it does the same in a second and a half. A corner's way back into the wall is in aMfU.zw (vert). */
  const KIT_U = { value: new THREE.Vector3(95, 136, 0) };
  function kitRange(r, lift) { KIT_U.value.set(r * 0.68, r * 0.97, lift); return KIT_U.value; }
  function kitVertex(sh, ready) {
    sh.uniforms.uMfKit = KIT_U; sh.uniforms.uMfReady = ready;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform vec3 uMfKit;\nuniform float uMfReady;").replace("#include <project_vertex>", [
      "vec2 mfE = ( modelMatrix * vec4( transformed, 1.0 ) ).xz + ( viewMatrix[ 3 ].xyz * mat3( viewMatrix ) ).xz;",
      "float mfIn = 1.0 - uMfReady * ( 1.0 - smoothstep( uMfKit.x, uMfKit.y, length( vec3( mfE, uMfKit.z ) ) ) );",
      "float mfO = aMfU.z + 32768.0;",
      "transformed -= vec3( mod( mfO, 256.0 ) - 128.0, aMfU.w, floor( mfO / 256.0 ) - 128.0 ) * mfIn / ( 64.0 * length( modelMatrix[ 0 ].xyz ) );",
      "#include <project_vertex>",
    ].join("\n"));
  }
  function material() {
    if (mat) return mat;
    return (mat = makeMaterial(null));
  }
  /* A FABRIC MATERIAL THAT CROSSFADES (core/sight.js sightFade): which
     "near" | "far", o = { ready, swap, readyMap, cover, plain, raw }.
     A new material per call (same program for the same options), so an
     owner can give each tile its own `ready`. */
  function fadeMaterial(which, o) {
    o = o || {};
    const m = makeMaterial({ plain: !!o.plain, raw: !!o.raw });
    if (CBZ.sightFade) CBZ.sightFade(m, which, { anchor: "world", ready: o.ready, swap: o.swap, readyMap: o.readyMap, cover: !!o.cover });
    return m;
  }
  // per-frame: night, "how late", and the sky the glass reflects (the fog
  // colour IS the horizon every other system matches)
  const _zen = new THREE.Color();
  let lateT = 0, handsAt = -1;
  function tick(dt) {
    const n = CBZ.nightAmount == null ? 0 : Math.max(0, Math.min(1, CBZ.nightAmount));
    U.uMfNight.value = n * (1 - (CBZ.blackoutNow || 0));
    // the campus tower's dial turns with the game's one clock (core/daynight.js): the shader gets the two hands' directions,
    // which change once a game minute
    if (CBZ.clock) { const mn = CBZ.clock.minute(); if (mn !== handsAt) { handsAt = mn; const H = CBZ.clock.hands(); U.uMfHands.value.set(Math.sin(H.h), Math.cos(H.h), Math.sin(H.m), Math.cos(H.m)); } }
    dt = +dt || 0.016;
    const hour = typeof CBZ.hourSeconds === "function" ? Math.max(1, CBZ.hourSeconds()) : 60;
    if (n > 0.85) lateT = Math.min(1, lateT + dt / (hour * 5));
    else if (n < 0.3) lateT = Math.max(0, lateT - dt / (hour * 2));
    U.uMfLate.value = lateT;
    U.uMfHome.value = CBZ.household && CBZ.household.share ? CBZ.household.share() : 0.52 - 0.2 * lateT;
    // pixels per metre at 1 m (the far windows' hand-over to their lights)
    U.uMfProj.value = CBZ.sightPixelRange ? CBZ.sightPixelRange(1) : 1000;
    const sc = CBZ.scene;
    if (sc && sc.fog && sc.fog.color) {
      U.uMfSky.value.copy(sc.fog.color);
      _zen.copy(sc.fog.color); _zen.r *= 0.62; _zen.g *= 0.76; _zen.b *= 1.02;
      U.uMfZen.value.copy(_zen);
    }
  }
  function hook() {
    if (hooked || typeof CBZ.onAlways !== "function") return;
    hooked = true;
    CBZ.onAlways(95, tick);
  }

  // ---------------------------------------------------------------------
  //  THE WRITER: typed arrays, grown by doubling, sliced once per tile
  // ---------------------------------------------------------------------
  let CAP = 0, ICAP = 0, nv = 0, ni = 0;
  // FAR: the tile being written is the distant HLOD of the same buildings —
  // every mass, roof and setback at its true size, minus the parts under a
  // pixel past ~1 km (AC boxes, awnings, stoops, soffits, parapet returns)
  let FAR = false;
  let YARD_RUN = null;           // [index, collider] marks round a terrace's yard (row -> runJob)
  // IDS: the job writes each vertex's building index (aFarId) for a far copy
  // whose buildings fade one by one (city/metro.js BUILT); FID grows with POS
  let IDS = false, FID = null, bId = 0;
  let POS = null, NRM = null, AC = null, AG = null, AP = null, AU = null, IDX = null;
  function growV(n) {
    let c = Math.max(CAP * 2, 65536); while (c < n) c *= 2;
    const p = new Float32Array(c * 3), nr = new Int8Array(c * 4), ac = new Uint8Array(c * 4), ag = new Uint8Array(c * 4),
      ap = new Uint8Array(c * 4), au = new Int16Array(c * 4);
    if (POS) { p.set(POS); nr.set(NRM); ac.set(AC); ag.set(AG); ap.set(AP); au.set(AU); CBZ.giveBack(POS, NRM, AC, AG, AP, AU); }
    POS = p; NRM = nr; AC = ac; AG = ag; AP = ap; AU = au; CAP = c;
    if (FID) { const f = new Uint16Array(c); f.set(FID.subarray(0, Math.min(FID.length, c))); CBZ.giveBack(FID); FID = f; }
  }
  function growI(n) {
    let c = Math.max(ICAP * 2, 131072); while (c < n) c *= 2;
    const ix = new Uint32Array(c); if (IDX) ix.set(IDX); CBZ.giveBack(IDX); IDX = ix; ICAP = c;
  }
  function need(v, i) { if (nv + v > CAP) growV(nv + v); if (ni + i > ICAP) growI(ni + i); }

  // brush: what every vertex written next carries
  let bC0 = 128, bC1 = 128, bC2 = 128, bSeed = 0, bG0 = 60, bG1 = 70, bG2 = 80, bFl = 0;
  let bMode = 0, bFh = 30, bBay = 30, bDoor = 255, bTop = 0, bBays = 0;
  // bVar: the building variant on a facade (0 on everything else); BVAR:
  // the variant of the building being written (facade() picks it up)
  let bVar = 0, BVAR = 0;
  // transform: local (x,z) -> world, then minus the tile origin; tY lifts a
  // building onto its own ground (a plan building's `y`; the metro's lots
  // are all at 0)
  let tX = 0, tZ = 0, tC = 1, tS = 0, oX = 0, oZ = 0, tY = 0;
  // KF: the part of a facade cell being written (kitStep), null for everything else: its corners carry their way back into the wall
  let KF = null;
  function frame(x, z, rot, kit) { tX = x; tZ = z; tC = Math.cos(rot || 0); tS = Math.sin(rot || 0); KF = kit || null; }
  function i16(x) { x = Math.round(x); return x < -32768 ? -32768 : x > 32767 ? 32767 : x; }
  function n8(x) { return (x * 127 + (x < 0 ? -0.5 : 0.5)) | 0; }

  function back8(m) { m = Math.round(m * 64) + 128; return m < 0 ? 0 : m > 255 ? 255 : m; }

  function vert(lx, ly, lz, nx, ny, nz, u, v) {
    const k = nv++;
    const k3 = k * 3, k4 = k * 4;
    POS[k3] = tX + lx * tC + lz * tS - oX; POS[k3 + 1] = ly + tY; POS[k3 + 2] = tZ - lx * tS + lz * tC - oZ;
    if (IDS) FID[k] = bId;
    NRM[k4] = n8(nx * tC + nz * tS); NRM[k4 + 1] = n8(ny); NRM[k4 + 2] = n8(-nx * tS + nz * tC); NRM[k4 + 3] = 0;
    AC[k4] = bC0; AC[k4 + 1] = bC1; AC[k4 + 2] = bC2; AC[k4 + 3] = bSeed;
    AG[k4] = bG0; AG[k4 + 1] = bG1; AG[k4 + 2] = bG2; AG[k4 + 3] = bFl;
    AP[k4] = bMode; AP[k4 + 1] = bFh; AP[k4 + 2] = bBay; AP[k4 + 3] = bDoor;
    AU[k4] = i16(u * 32); AU[k4 + 1] = i16(v * 16);
    if (KF) {
      const hw = KF.w / 2 - KIT_SINK, hd = KF.d / 2 - KIT_SINK, a = lx > hw ? lx - hw : lx < -hw ? lx + hw : 0, b = lz > hd ? lz - hd : lz < -hd ? lz + hd : 0;
      AU[k4 + 2] = back8(a * tC + b * tS) + 256 * back8(b * tC - a * tS) - 32768; AU[k4 + 3] = i16(Math.max(0, ly - GY - KF.wallTop + KIT_SINK) * 64);
    } else { AU[k4 + 2] = bTop; AU[k4 + 3] = (bBays & 255) + 256 * bVar; }
    return k;
  }
  // a planar quad a,b,c,d (in order round the edge) with uv (u0,v0)..(u1,v1);
  // the normal is the geometry's, turned to agree with the hint (hx,hy,hz)
  function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, hx, hy, hz, u0, v0, u1, v1) {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = dx - ax, e2y = dy - ay, e2z = dz - az;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    let L = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (L < 1e-9) {                       // collapsed on one edge: use the other diagonal
      const fx = cx - ax, fy = cy - ay, fz = cz - az;
      nx = e1y * fz - e1z * fy; ny = e1z * fx - e1x * fz; nz = e1x * fy - e1y * fx;
      L = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (L < 1e-9) return;
    }
    nx /= L; ny /= L; nz /= L;
    const flip = nx * hx + ny * hy + nz * hz < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    need(4, 6);
    const s = vert(ax, ay, az, nx, ny, nz, u0, v0);
    vert(bx, by, bz, nx, ny, nz, u1, v0);
    vert(cx, cy, cz, nx, ny, nz, u1, v1);
    vert(dx, dy, dz, nx, ny, nz, u0, v1);
    if (!flip) { IDX[ni++] = s; IDX[ni++] = s + 1; IDX[ni++] = s + 2; IDX[ni++] = s; IDX[ni++] = s + 2; IDX[ni++] = s + 3; }
    else { IDX[ni++] = s; IDX[ni++] = s + 2; IDX[ni++] = s + 1; IDX[ni++] = s; IDX[ni++] = s + 3; IDX[ni++] = s + 2; }
  }
  function tri(ax, ay, az, bx, by, bz, cx, cy, cz, hx, hy, hz, ua, va, ub, vb, uc, vc) {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const L = Math.sqrt(nx * nx + ny * ny + nz * nz); if (L < 1e-9) return;
    nx /= L; ny /= L; nz /= L;
    const flip = nx * hx + ny * hy + nz * hz < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    need(3, 3);
    const s = vert(ax, ay, az, nx, ny, nz, ua, va);
    vert(bx, by, bz, nx, ny, nz, ub, vb);
    vert(cx, cy, cz, nx, ny, nz, uc, vc);
    if (!flip) { IDX[ni++] = s; IDX[ni++] = s + 1; IDX[ni++] = s + 2; } else { IDX[ni++] = s; IDX[ni++] = s + 2; IDX[ni++] = s + 1; }
  }
  // index a triangle of already-written vertices, wound to face the hint (world)
  function triIdx(a, b, c, hx, hy, hz) {
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const e1x = POS[b3] - POS[a3], e1y = POS[b3 + 1] - POS[a3 + 1], e1z = POS[b3 + 2] - POS[a3 + 2];
    const e2x = POS[c3] - POS[a3], e2y = POS[c3 + 1] - POS[a3 + 1], e2z = POS[c3 + 2] - POS[a3 + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    need(0, 3);
    if (nx * hx + ny * hy + nz * hz >= 0) { IDX[ni++] = a; IDX[ni++] = b; IDX[ni++] = c; }
    else { IDX[ni++] = a; IDX[ni++] = c; IDX[ni++] = b; }
  }

  // ---------------------------------------------------------------------
  //  BRUSHES
  // ---------------------------------------------------------------------
  function hexC(h) { bC0 = (h >> 16) & 255; bC1 = (h >> 8) & 255; bC2 = h & 255; }
  function hexG(h) { bG0 = (h >> 16) & 255; bG1 = (h >> 8) & 255; bG2 = h & 255; }
  function shade(h, k) {
    const r = Math.min(255, Math.round(((h >> 16) & 255) * k)), g = Math.min(255, Math.round(((h >> 8) & 255) * k)), b = Math.min(255, Math.round((h & 255) * k));
    return (r << 16) | (g << 8) | b;
  }
  function q10(x) { return Math.max(1, Math.min(255, Math.round(x * 10))); }
  // a facade: mode, floor height, bay width; top (storey top, metres); flags set per face
  function facade(hex, glass, mode, fh, bay, top) {
    hexC(hex); hexG(glass == null ? 0x2f3a44 : glass);
    bMode = mode; bFh = q10(fh); bBay = q10(bay); bTop = i16(top * 16); bFl = 0; bDoor = 255; bBays = 1; bVar = BVAR;
  }
  function plain(hex, mode, fl) {
    hexC(hex); bMode = mode || M_PLAIN; bFl = fl || 0; bFh = 30; bBay = 10; bTop = 0; bBays = 0; bDoor = 255; bVar = 0;
  }
  // bays on a face of length len for the current brush
  function baysFor(len) { return Math.max(1, Math.round(len / (bBay / 10))); }

  // ---------------------------------------------------------------------
  //  PRIMITIVES (local frame)
  // ---------------------------------------------------------------------
  // face k of a box centred (ox,oz): 0 = +Z front, 1 = +X, 2 = -Z, 3 = -X.
  // L = left corner as seen from outside, (rx,rz) = left-to-right, (nx,nz) = out.
  const FK = [
    { lx: -1, lz: 1, rx: 1, rz: 0, nx: 0, nz: 1 }, { lx: 1, lz: 1, rx: 0, rz: -1, nx: 1, nz: 0 },
    { lx: 1, lz: -1, rx: -1, rz: 0, nx: 0, nz: -1 }, { lx: -1, lz: -1, rx: 0, rz: 1, nx: -1, nz: 0 },
  ];
  function faceLen(k, hw, hd) { return (k & 1) ? 2 * hd : 2 * hw; }
  // four facade walls; perFace(k, len) may set bFl/bDoor and return false to skip a face
  /* DOOR_MID: the door goes in the MIDDLE of the face, and the face gets an
     odd bay count so there is a middle bay. That is where the facade kit
     (city/facade_kit.js) cuts its doorway and hangs its reveal on every one
     of its grammars, so the painted door and the kit's real opening are the
     same door on a dressed building (FACADE CELLS below). The rule is the
     writer's, so the near tile, the far tile and the kit all agree. */
  const DOOR_MID = 254;
  function oddBays(len) {
    let n = baysFor(len);
    if (!(n & 1)) n += len / (bBay / 10) > n ? 1 : -1;
    return Math.max(1, n);
  }
  let bSide = 0;                 // (how many windows wide this side really is: a real building's copy)
  function walls(ox, oz, hw, hd, y0, y1, perFace) {
    const fl0 = bFl, d0 = bDoor;
    for (let k = 0; k < 4; k++) {
      const f = FK[k], len = faceLen(k, hw, hd);
      bFl = fl0; bDoor = d0;
      if (perFace && perFace(k, len) === false) continue;
      let bays = bSide || baysFor(len); bSide = 0;
      if (bDoor === DOOR_MID) { bays = oddBays(len); bDoor = bays >> 1; }
      bBays = bays;
      const ax = ox + f.lx * hw, az = oz + f.lz * hd, bx = ax + f.rx * len, bz = az + f.rz * len;
      quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, f.nx, 0, f.nz, 0, y0 - VOFF, bays, y1 - VOFF);
      if (FAR) winCells(ax, az, bx, bz, f.nx, f.nz, y0, y1, bays);
    }
    bFl = fl0; bDoor = d0;
  }
  /* THE FAR TILE'S WINDOWS AS LIGHTS (core/lodlights.js). One point per
     window cell of a lit-window facade, 0.35 m out from its centre, carrying
     what the facade shader hashes the cell by (building seed, mode, column,
     floor, the face's normal) so the light's own vertex shader lights it
     exactly when MF_MAIN lights that window. A cell whose hash is past the
     highest lit share any hour can reach (0.66 offices, 0.52 the rest) is
     never lit, so it is not written (the JS hash is the shader's in float32,
     with a margin). Vacant buildings and blank faces have no lit windows. */
  const WIN_MODES = { 4: 1, 5: 1, 6: 1, 7: 1, 8: 1, 10: 1, 11: 1, 20: 1 };
  let WN = 0, WCAP = 0, WP = null, WA = null, WB = null;
  function winNeed(n) {
    if (WN + n <= WCAP) return;
    let c = Math.max(WCAP * 2, 8192);
    while (c < WN + n) c *= 2;
    const p = new Float32Array(c * 3), a = new Uint8Array(c * 4), b = new Uint8Array(c * 4);
    if (WP) { p.set(WP.subarray(0, WN * 3)); a.set(WA.subarray(0, WN * 4)); b.set(WB.subarray(0, WN * 4)); CBZ.giveBack(WP, WA, WB); }
    WP = p; WA = a; WB = b; WCAP = c;
  }
  const f32 = Math.fround;
  function fr(x) { return f32(x - Math.floor(x)); }
  function mfHjs(x, y, z) {               // MF_PARS mfH, in float32
    let a = fr(f32(f32(x) * f32(0.1031))), b = fr(f32(f32(y) * f32(0.1030))), c = fr(f32(f32(z) * f32(0.0973)));
    const d = f32(f32(f32(a * f32(b + 33.33)) + f32(b * f32(c + 33.33))) + f32(c * f32(a + 33.33)));
    a = f32(a + d); b = f32(b + d); c = f32(c + d);
    return fr(f32(f32(a + b) * c));
  }
  // a house's household by its seed: up while this is under share / 0.6 (city/household.js); the shaders' own roll
  function houseRoll(P, i) { const b = P && P.bldgs && P.bldgs[i]; return b ? mfHjs(seedOf(b), 19, 3) : null; }
  function winCells(ax, az, bx, bz, nx, nz, y0, y1, bays) {
    if (!WIN_MODES[bMode] || (bFl & F_BLANK) || ((bVar >> 4) & 1) || bays > 255 || !CBZ.lodLights) return;
    const fh = bFh / 10, top = bTop / 16;
    const storeys = Math.floor(top / fh + 0.02);
    const f0 = Math.max(0, Math.floor(Math.max(0, y0 - GY) / fh)), f1 = Math.min(storeys - 1, Math.floor((y1 - GY) / fh - 0.05), 255);
    if (f1 < f0) return;
    const wnx = nx * tC + nz * tS, wnz = -nx * tS + nz * tC;
    const qx = n8(wnx), qz = n8(wnz);
    const L = Math.hypot(qx, qz) || 1;
    const faceId = Math.floor((((Math.atan2(qz / L, qx / L) * 0.63662 + 4.5) % 4) + 4) % 4);
    const key = bSeed + faceId * 37 + bMode * 5;
    const one = (bVar >> 6) & 1, office = (bFl & F_OFFICE) ? 1 : 0, maxP = (office ? 0.66 : one ? 0.6 : 0.52) + 0.03;
    const keep = CBZ.lodLights.windowKeep ? CBZ.lodLights.windowKeep() : 1;
    winNeed((f1 - f0 + 1) * bays);
    for (let fl = f0; fl <= f1; fl++) {
      const y = GY + (fl + 0.55) * fh;
      for (let c = 0; c < bays; c++) {
        if (mfHjs(key, c, fl) > maxP) continue;
        const t = (c + 0.5) / bays;
        const lx = ax + (bx - ax) * t + nx * 0.35, lz = az + (bz - az) * t + nz * 0.35;
        if (keep < 1 && hq(lx + tX, lz + tZ + fl * 3.1, 77) > keep) continue;
        const k = WN++, k3 = k * 3, k4 = k * 4;
        WP[k3] = tX + lx * tC + lz * tS; WP[k3 + 1] = y + tY; WP[k3 + 2] = tZ - lx * tS + lz * tC;
        WA[k4] = bSeed; WA[k4 + 1] = bMode; WA[k4 + 2] = c; WA[k4 + 3] = fl;
        WB[k4] = qx + 128; WB[k4 + 1] = qz + 128; WB[k4 + 2] = bBay; WB[k4 + 3] = office | (((bVar >> 5) & 1) << 1) | (one << 2);
      }
    }
  }
  function topQuad(ox, oz, hw, hd, y) {
    quad(ox - hw, y, oz - hd, ox + hw, y, oz - hd, ox + hw, y, oz + hd, ox - hw, y, oz + hd, 0, 1, 0, 0, 0, 2 * hw, 2 * hd);
  }
  // a plain box: 4 sides + top (no bottom); u,v in metres
  function box(ox, oz, hw, hd, y0, y1, noTop) {
    for (let k = 0; k < 4; k++) {
      const f = FK[k], len = faceLen(k, hw, hd);
      const ax = ox + f.lx * hw, az = oz + f.lz * hd, bx = ax + f.rx * len, bz = az + f.rz * len;
      quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, f.nx, 0, f.nz, 0, 0, len, y1 - y0);
    }
    if (!noTop) topQuad(ox, oz, hw, hd, y1);
  }
  // parapet: inner faces + a coping ring; the outer face is the facade (walls run to yTop)
  /* `well`: a far tile's parapet too. A tower of the horizon is a lid at the top of its walls, which nobody sees; the copy of a real
     building is flown over at four hundred metres, and its white lid became a tan roof sunk behind a parapet in half a second. */
  function parapet(ox, oz, hw, hd, yDeck, yTop, t, wallHex, deckHex, well, cope) {
    const ih = hw - t, id = hd - t;
    if (FAR && !well || ih < 0.5 || id < 0.5) { plain(deckHex, M_DECK); topQuad(ox, oz, hw, hd, yTop); return; }
    plain(shade(wallHex, 0.86));
    for (let k = 0; k < 4; k++) {
      const f = FK[k], len = faceLen(k, ih, id);
      const ax = ox + f.lx * ih, az = oz + f.lz * id, bx = ax + f.rx * len, bz = az + f.rz * len;
      quad(ax, yDeck, az, bx, yDeck, bz, bx, yTop, bz, ax, yTop, az, -f.nx, 0, -f.nz, 0, 0, len, yTop - yDeck);
    }
    // coping ring (8 verts, all up)
    plain(cope != null ? cope : shade(wallHex, 1.18));
    need(8, 24);
    const s = nv;
    const O = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], I = [[-ih, -id], [ih, -id], [ih, id], [-ih, id]];
    for (let k = 0; k < 4; k++) vert(ox + O[k][0], yTop, oz + O[k][1], 0, 1, 0, O[k][0] + hw, O[k][1] + hd);
    for (let k = 0; k < 4; k++) vert(ox + I[k][0], yTop, oz + I[k][1], 0, 1, 0, I[k][0] + hw, I[k][1] + hd);
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) & 3;
      triIdx(s + k, s + k1, s + 4 + k1, 0, 1, 0); triIdx(s + k, s + 4 + k1, s + 4 + k, 0, 1, 0);
    }
    plain(deckHex, M_DECK);
    topQuad(ox, oz, ih, id, yDeck);
  }
  // a gable roof over a body centred (ox,oz): ridge along local X when alongX
  function gable(ox, oz, hw, hd, yE, pitch, over, alongX, roofHex, trimHex, wallBrushFn) {
    const hl = alongX ? hw : hd, hc = alongX ? hd : hw;
    const rise = hc * pitch, yR = yE + rise, yT = yE - over * pitch, rk = 0.3;
    const P = function (al, ac) { return alongX ? [ox + al, oz + ac] : [ox + ac, oz + al]; };
    const hint = function (al, ac) { return alongX ? [al, ac] : [ac, al]; };
    const slant = Math.hypot(hc + over, rise + over * pitch);
    plain(roofHex, M_SHINGLE);
    for (let s = -1; s <= 1; s += 2) {
      const a = P(-hl - rk, s * (hc + over)), b = P(hl + rk, s * (hc + over)), c = P(hl + rk, 0), d = P(-hl - rk, 0), h = hint(0, s);
      quad(a[0], yT, a[1], b[0], yT, b[1], c[0], yR, c[1], d[0], yR, d[1], h[0], 1, h[1], 0, 0, 2 * (hl + rk), slant);
    }
    // soffits + fascia
    plain(trimHex);
    if (!FAR) for (let s = -1; s <= 1; s += 2) {
      const a = P(-hl - rk, s * hc), b = P(hl + rk, s * hc), c = P(hl + rk, s * (hc + over)), d = P(-hl - rk, s * (hc + over)), h = hint(0, s);
      quad(a[0], yT - 0.18, a[1], b[0], yT - 0.18, b[1], c[0], yT - 0.18, c[1], d[0], yT - 0.18, d[1], 0, -1, 0, 0, 0, 2 * (hl + rk), over);
      quad(d[0], yT - 0.18, d[1], c[0], yT - 0.18, c[1], c[0], yT, c[1], d[0], yT, d[1], h[0], 0, h[1], 0, 0, 2 * (hl + rk), 0.18);
    }
    // gable-end triangles in the wall's own facade
    wallBrushFn();
    for (let s = -1; s <= 1; s += 2) {
      const a = P(s * hl, -hc), b = P(s * hl, hc), c = P(s * hl, 0), h = hint(s, 0);
      const bays = baysFor(2 * hc); bBays = bays;
      // left-to-right from outside: right = (n.z, -n.x)
      const rx = h[1], rz = -h[0];
      const ua = ((a[0] - ox) * rx + (a[1] - oz) * rz + hc) / (2 * hc) * bays, ub = ((b[0] - ox) * rx + (b[1] - oz) * rz + hc) / (2 * hc) * bays;
      tri(a[0], yE, a[1], b[0], yE, b[1], c[0], yR, c[1], h[0], 0, h[1], ua, yE - VOFF, ub, yE - VOFF, bays / 2, yR - VOFF);
    }
    return yR;
  }
  // a hip roof (ridge along the longer side)
  function hip(ox, oz, hw, hd, yE, pitch, over, roofHex, trimHex) {
    const alongX = hw >= hd, hl = alongX ? hw : hd, hc = alongX ? hd : hw;
    const rise = hc * pitch, yR = yE + rise, yT = yE - over * pitch, rh = Math.max(0, hl - hc);
    const P = function (al, ac) { return alongX ? [ox + al, oz + ac] : [ox + ac, oz + al]; };
    const hint = function (al, ac) { return alongX ? [al, ac] : [ac, al]; };
    const eL = hl + over, eC = hc + over, slant = Math.hypot(eC, rise + over * pitch);
    plain(roofHex, M_SHINGLE);
    for (let s = -1; s <= 1; s += 2) {
      const a = P(-eL, s * eC), b = P(eL, s * eC), c = P(rh, 0), d = P(-rh, 0), h = hint(0, s);
      quad(a[0], yT, a[1], b[0], yT, b[1], c[0], yR, c[1], d[0], yR, d[1], h[0], 1, h[1], 0, 0, 2 * eL, slant);
      const e = P(s * eL, -eC), f = P(s * eL, eC), g = P(s * rh, 0), hh = hint(s, 0);
      const sl2 = Math.hypot(eL - rh, rise + over * pitch);
      tri(e[0], yT, e[1], f[0], yT, f[1], g[0], yR, g[1], hh[0], 1, hh[1], 0, 0, 2 * eC, 0, eC, sl2);
    }
    // soffit ring + fascia
    if (FAR) return yR;
    plain(trimHex);
    const ys = yT - 0.18;
    need(8, 24);
    const s0 = nv;
    const O = [P(-eL, -eC), P(eL, -eC), P(eL, eC), P(-eL, eC)], I = [P(-hl, -hc), P(hl, -hc), P(hl, hc), P(-hl, hc)];
    for (let k = 0; k < 4; k++) vert(O[k][0], ys, O[k][1], 0, -1, 0, 0, 0);
    for (let k = 0; k < 4; k++) vert(I[k][0], ys, I[k][1], 0, -1, 0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) & 3;
      triIdx(s0 + k, s0 + k1, s0 + 4 + k1, 0, -1, 0); triIdx(s0 + k, s0 + 4 + k1, s0 + 4 + k, 0, -1, 0);
    }
    for (let k = 0; k < 4; k++) {
      const a = O[k], b = O[(k + 1) & 3];
      const mx = (a[0] + b[0]) / 2 - ox, mz = (a[1] + b[1]) / 2 - oz;
      quad(a[0], ys, a[1], b[0], ys, b[1], b[0], yT, b[1], a[0], yT, a[1], mx, 0, mz, 0, 0, Math.hypot(b[0] - a[0], b[1] - a[1]), 0.18);
    }
    return yR;
  }
  // a cylinder with smooth normals; u in segments (bays), v metres above the lot
  function cylinder(cx, cz, r, y0, y1, seg) {
    need((seg + 1) * 2, seg * 6);
    const s = nv;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      vert(cx + c * r, y0, cz + sn * r, c, 0, sn, j, y0 - GY);
      vert(cx + c * r, y1, cz + sn * r, c, 0, sn, j, y1 - GY);
    }
    for (let j = 0; j < seg; j++) {
      const a = s + j * 2, b = a + 2;
      const am = (j + 0.5) / seg * Math.PI * 2, hx = Math.cos(am), hz = Math.sin(am);
      const wx = hx * tC + hz * tS, wz = -hx * tS + hz * tC;
      triIdx(a, b, b + 1, wx, 0, wz); triIdx(a, b + 1, a + 1, wx, 0, wz);
    }
  }
  function dome(cx, cz, r, y0, hgt, seg) {
    const rings = 3;
    need(seg * rings + 1 + seg, seg * rings * 6);
    const s = nv;
    for (let i = 0; i < rings; i++) {
      const ph = (i / rings) * Math.PI / 2, rr = Math.cos(ph) * r, yy = y0 + Math.sin(ph) * hgt;
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        const nx = c * Math.cos(ph) / r, ny = Math.sin(ph) / hgt, nz = sn * Math.cos(ph) / r, L = Math.hypot(nx, ny, nz);
        vert(cx + c * rr, yy, cz + sn * rr, nx / L, ny / L, nz / L, j * rr * 0.5, i * 2);
      }
    }
    const apex = vert(cx, y0 + hgt, cz, 0, 1, 0, 0, rings * 2);
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg, a = s + i * seg + j, b = s + i * seg + j1;
      const am = (j + 0.5) / seg * Math.PI * 2, hx = Math.cos(am), hz = Math.sin(am);
      const wx = hx * tC + hz * tS, wz = -hx * tS + hz * tC;
      if (i < rings - 1) { const c = a + seg, d = b + seg; triIdx(a, b, d, wx, 0.6, wz); triIdx(a, d, c, wx, 0.6, wz); }
      else triIdx(a, b, apex, wx, 1, wz);
    }
  }
  function pyramid(ox, oz, hb, ht, y0, y1) {   // square frustum (ht = top half-size)
    for (let k = 0; k < 4; k++) {
      const f = FK[k];
      const ax = ox + f.lx * hb, az = oz + f.lz * hb, bx = ax + f.rx * 2 * hb, bz = az + f.rz * 2 * hb;
      const dx = ox + f.lx * ht, dz = oz + f.lz * ht, cx = dx + f.rx * 2 * ht, cz = dz + f.rz * 2 * ht;
      quad(ax, y0, az, bx, y0, bz, cx, y1, cz, dx, y1, dz, f.nx, 0.3, f.nz, 0, 0, 2 * hb, Math.hypot(y1 - y0, hb - ht));
    }
    if (ht > 0.05) topQuad(ox, oz, ht, ht, y1);
  }
  // awning on face k of a box: fabric slope + valance + underside
  function awning(k, ox, oz, hw, hd, y, hex) {
    const f = FK[k], len = faceLen(k, hw, hd) - 1.0;
    if (FAR || len < 2) return;
    const cxw = ox + f.nx * hw, czw = oz + f.nz * hd;       // face centre
    const ax = cxw - f.rx * len / 2, az = czw - f.rz * len / 2, bx = ax + f.rx * len, bz = az + f.rz * len;
    const o = 1.3, dy = 0.45;
    plain(hex, M_PLAIN, hq(ox + k, oz, 811) < 0.4 ? F_SPEC : 0);
    quad(ax, y, az, bx, y, bz, bx + f.nx * o, y - dy, bz + f.nz * o, ax + f.nx * o, y - dy, az + f.nz * o, f.nx, 1, f.nz, 0, 0, len, 1.4);
    quad(ax, y, az, bx, y, bz, bx + f.nx * o, y - dy, bz + f.nz * o, ax + f.nx * o, y - dy, az + f.nz * o, -f.nx * 0.3, -1, -f.nz * 0.3, 0, 0, len, 1.4);
    quad(ax + f.nx * o, y - dy - 0.28, az + f.nz * o, bx + f.nx * o, y - dy - 0.28, bz + f.nz * o, bx + f.nx * o, y - dy, bz + f.nz * o, ax + f.nx * o, y - dy, az + f.nz * o, f.nx, 0, f.nz, 0, 0, len, 0.28);
  }

  // ---------------------------------------------------------------------
  //  ROOFTOP PLANT
  //
  //  What a services engineer puts on a flat roof, built from the parts the
  //  real things have, at their real sizes, so a roof painted all grey
  //  still says what stands on it:
  //    HEADHOUSE (towers, offices, walk-ups): the stair / lift room in the
  //      building's own masonry, its door on the side with the most open
  //      roof. The facade shader paints that door the way it paints a street
  //      door (the leaf set back in its opening, panels, a lamp lit at
  //      night) and a coping band; geometry adds a steel hood over the door,
  //      and on a lift room a frame proud of the wall and a vent louvre.
  //    PACKAGED UNITS (towers, offices, malls, strips): a dark curb under
  //      the cabinet; access panels at one end (M_CONCRETE's bay joints are
  //      the panel seams), the louvred condenser coil at the other (F_SPEC's
  //      stripes run up the face as slats); one or two fans on the lid, each
  //      a shroud ring with the dark guard on it; a louvred outdoor-air hood.
  //    EXHAUST FANS: upblast (curb, housing, flared windband) or mushroom
  //      (curb, round hood). PLUMBING VENTS: thin pipes in a cluster.
  //    WALK-UPS: the timber water tank where it always stood, now on four
  //      steel legs with a floor; on about half of them one more thing: a
  //      split condenser, a mushroom fan or a pair of vents.
  //    SHEDS (ware): skylight strips on curbs, roof ventilators (turbines or
  //      hooded cowls) between them down the middle.
  //  Laid out the way an engineer would: square to the building, 1.2-1.5 m
  //  in from the parapet, units of one model in a row on the side away from
  //  the headhouse, nothing on the headhouse, its door landing or the tank.
  //  Every size, count and spot is a hash of the building's position (no
  //  rng stream: the near tile, the far tile and the census must agree).
  //  The FAR tile keeps the headhouse box only, exactly as it always was.
  //  No colliders: the plant never had any.
  // ---------------------------------------------------------------------
  const PLANT = [0x8e908d, 0x9b9d99, 0x7c7f7d, 0xa7a49b];            // unit cabinets: greys, one beige
  const P_CURB = 0x3f4143, P_COIL = 0x2b2d2f, P_GRILLE = 0x1d1e20, P_HUB = 0x6f7275, P_STEEL = 0x2e2f31;
  const P_ALU = [0xb3b6b8, 0xa2a5a7, 0x979a9c];                       // spun aluminium fan hoods
  const P_DOOR = [0x3e4751, 0x4c5047, 0x5c2b25, 0x30343a, 0x596068];  // painted steel doors
  const P_PIPE = [0x56595c, 0x8f918f, 0xc9c8c2];                      // cast iron, galvanized, PVC

  function plantBox(x, z, hw, hd, y0, h, hex) { plain(hex); box(x, z, hw, hd, y0, y0 + h); }
  // a cabinet's access panels: M_CONCRETE's bay joints are the seams, one
  // panel to a u of width bw; F_BLANK and no storeys, so never a window.
  // (Its v must be metres above the lot, as rwall writes it: the style's
  // foot darkening and ground grime live below v 2.2.)
  function panelBrush(hex, bw) { hexC(hex); bMode = M_CONCRETE; bFl = F_BLANK; bFh = 255; bBay = q10(bw); bTop = 0; bBays = 1; bDoor = 255; bVar = 0; }

  // what already stands on the roof being written: rectangles, local frame
  const TAKEN = [];
  let nTaken = 0;
  function take(x0, x1, z0, z1) { TAKEN[nTaken++] = x0; TAKEN[nTaken++] = x1; TAKEN[nTaken++] = z0; TAKEN[nTaken++] = z1; }
  function isClear(x0, x1, z0, z1) {
    for (let k = 0; k < nTaken; k += 4) if (x1 > TAKEN[k] && x0 < TAKEN[k + 1] && z1 > TAKEN[k + 2] && z0 < TAKEN[k + 3]) return false;
    return true;
  }
  // a free spot for a thing (ex, ez) half size inside the usable roof (ox,
  // oz, uw, ud) with `gap` clear round it: six hashed tries, snapped to
  // 25 cm. The spot is left in SX, SZ.
  let SX = 0, SZ = 0;
  function spot(sx, sz, salt, ox, oz, uw, ud, ex, ez, gap) {
    const fx = uw - ex, fz = ud - ez;
    if (fx < 0 || fz < 0) return false;
    for (let t = 0; t < 6; t++) {
      const x = ox + Math.round((hq(sx + t, sz, salt) - 0.5) * 8 * fx) / 4;
      const z = oz + Math.round((hq(sx, sz + t, salt + 1) - 0.5) * 8 * fz) / 4;
      if (isClear(x - ex - gap, x + ex + gap, z - ez - gap, z + ez + gap)) { SX = x; SZ = z; return true; }
    }
    return false;
  }

  // a small frame on the roof: s runs along (ax, az), t along (bx, bz)
  let RO = 0, RP = 0, RAx = 1, RAz = 0, RBx = 0, RBz = 1;
  function rframe(x, z, ax, az, bx, bz) { RO = x; RP = z; RAx = ax; RAz = az; RBx = bx; RBz = bz; }
  function rq(s0, t0, y0, s1, t1, y1, s2, t2, y2, s3, t3, y3, hs, hy, ht, u0, v0, u1, v1) {
    quad(RO + s0 * RAx + t0 * RBx, y0, RP + s0 * RAz + t0 * RBz, RO + s1 * RAx + t1 * RBx, y1, RP + s1 * RAz + t1 * RBz,
      RO + s2 * RAx + t2 * RBx, y2, RP + s2 * RAz + t2 * RBz, RO + s3 * RAx + t3 * RBx, y3, RP + s3 * RAz + t3 * RBz,
      hs * RAx + ht * RBx, hy, hs * RAz + ht * RBz, u0, v0, u1, v1);
  }
  // an upright face (s0, t0) -> (s1, t1), y0..y1, facing (hs, ht): u across
  // it 0..u1, v metres above the lot. `slats`: u runs UP the face instead,
  // so F_SPEC's stripes lie across it as louvre slats (u1 / 0.7 of them)
  function rwall(s0, t0, s1, t1, y0, y1, hs, ht, u1, slats) {
    if (slats) rq(s0, t0, y0, s0, t0, y1, s1, t1, y1, s1, t1, y0, hs, 0, ht, 0, 0, u1, Math.hypot(s1 - s0, t1 - t0));
    else rq(s0, t0, y0, s1, t1, y0, s1, t1, y1, s0, t0, y1, hs, 0, ht, 0, y0 - GY, u1, y1 - GY);
  }
  function rtri(s0, t0, y0, s1, t1, y1, s2, t2, y2, hs, hy, ht) {
    tri(RO + s0 * RAx + t0 * RBx, y0, RP + s0 * RAz + t0 * RBz, RO + s1 * RAx + t1 * RBx, y1, RP + s1 * RAz + t1 * RBz,
      RO + s2 * RAx + t2 * RBx, y2, RP + s2 * RAz + t2 * RBz, hs * RAx + ht * RBx, hy, hs * RAz + ht * RBz, 0, 0, 1, 0, 0, 1);
  }
  // a flat face s0..s1 x t0..t1 at y, facing up (dy 1) or down (dy -1)
  function rflat(s0, t0, s1, t1, y, dy) { rq(s0, t0, y, s1, t0, y, s1, t1, y, s0, t1, y, 0, dy, 0, 0, 0, s1 - s0, t1 - t0); }
  // a box s0..s1 x t0..t1 x y0..y1; faces: 1 +s, 2 -s, 4 +t, 8 -t, 16 top, 32 underside
  function rbox(s0, t0, s1, t1, y0, y1, faces) {
    if (faces & 1) rwall(s1, t0, s1, t1, y0, y1, 1, 0, t1 - t0);
    if (faces & 2) rwall(s0, t1, s0, t0, y0, y1, -1, 0, t1 - t0);
    if (faces & 4) rwall(s1, t1, s0, t1, y0, y1, 0, 1, s1 - s0);
    if (faces & 8) rwall(s0, t0, s1, t0, y0, y1, 0, -1, s1 - s0);
    if (faces & 16) rflat(s0, t0, s1, t1, y1, 1);
    if (faces & 32) rflat(s0, t0, s1, t1, y0, -1);
  }

  // a band from radius r0 at y0 to r1 at y1 (a frustum), normals off its slope
  function frustum(cx, cz, r0, r1, y0, y1, seg) {
    need((seg + 1) * 2, seg * 6);
    const s = nv, L = Math.hypot(y1 - y0, r0 - r1) || 1, nh = (y1 - y0) / L, ny = (r0 - r1) / L;
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      vert(cx + c * r0, y0, cz + sn * r0, c * nh, ny, sn * nh, j, y0 - GY);
      vert(cx + c * r1, y1, cz + sn * r1, c * nh, ny, sn * nh, j, y1 - GY);
    }
    for (let j = 0; j < seg; j++) {
      const a = s + j * 2, b = a + 2, am = (j + 0.5) / seg * Math.PI * 2;
      const hx = Math.cos(am) * nh, hz = Math.sin(am) * nh, wx = hx * tC + hz * tS, wz = -hx * tS + hz * tC;
      triIdx(a, b, b + 1, wx, ny, wz); triIdx(a, b + 1, a + 1, wx, ny, wz);
    }
  }
  // a cone from radius r at y0 to its point at y1
  function cone(cx, cz, r, y0, y1, seg) {
    need(seg + 1, seg * 3);
    const s = nv, L = Math.hypot(y1 - y0, r) || 1, nh = (y1 - y0) / L, ny = r / L;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      vert(cx + c * r, y0, cz + sn * r, c * nh, ny, sn * nh, j, y0 - GY);
    }
    const ap = vert(cx, y1, cz, 0, 1, 0, 0, y1 - GY);
    for (let j = 0; j < seg; j++) triIdx(s + j, s + ((j + 1) % seg), ap, 0, 1, 0);
  }
  // a flat disc facing up (or down); its centre vertex may take another
  // colour (a fan's motor hub showing through the guard)
  function disc(cx, cz, r, y, seg, hex, hubHex, down) {
    need(seg + 1, seg * 3);
    const ny = down ? -1 : 1;
    hexC(hubHex == null ? hex : hubHex);
    const c0 = vert(cx, y, cz, 0, ny, 0, 0, 0);
    hexC(hex);
    const s = nv;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      vert(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, 0, ny, 0, r, 0);
    }
    for (let j = 0; j < seg; j++) triIdx(c0, s + j, s + ((j + 1) % seg), 0, ny, 0);
  }
  // a fan in its shroud ring, the dark guard flush on top
  function fan(x, z, r, y0, y1, seg, hex) {
    plain(hex); cylinder(x, z, r, y0, y1, seg);
    disc(x, z, r, y1, seg, P_GRILLE, P_HUB);
  }

  /* A PACKAGED ROOFTOP UNIT centred (x, z) on the deck at y: the cabinet 2a
     long (along frame X when ax, else Z), 2c wide, H tall, on a 0.36 m curb.
     The condenser end (+s when sg is 1) has louvred coil guards on its
     three faces and its fans on the lid; the panel end has the access
     panels and the outdoor-air hood, 0.36 m out past -a. 50 triangles and
     81 vertices with one fan, 74 and 108 with two. */
  function rtu(x, z, y, a, c, H, ax, sg, hex) {
    rframe(x, z, ax ? sg : 0, ax ? 0 : sg, ax ? 0 : 1, ax ? 1 : 0);
    const yb = y + 0.36, yt = yb + H, e = 0.07;
    plain(P_CURB);
    rbox(-a + e, -c + e, a - e, c - e, y, yb, 15);
    const cl = Math.min(Math.max(0.84 * a, 0.9), 1.8), sp = a - cl;   // the condenser's length, where it starts
    // the panel end: an access panel to every ~0.9 m
    const np = Math.max(1, Math.round((sp + a) / 0.9)), ne = Math.max(1, Math.round(2 * c / 0.9));
    panelBrush(hex, (sp + a) / np);
    rwall(-a, c, sp, c, yb, yt, 0, 1, np);
    rwall(sp, -c, -a, -c, yb, yt, 0, -1, np);
    bBay = q10(2 * c / ne);
    rwall(-a, -c, -a, c, yb, yt, -1, 0, ne);
    // the coil guards: slats every 9 cm
    plain(P_COIL, M_PLAIN, F_SPEC);
    const us = 0.7 * H / 0.09;
    rwall(sp, c, a, c, yb, yt, 0, 1, us, true);
    rwall(a, -c, sp, -c, yb, yt, 0, -1, us, true);
    rwall(a, c, a, -c, yb, yt, 1, 0, us, true);
    plain(hex);
    rflat(-a, -c, a, c, yt, 1);
    // the outdoor-air hood: a louvred wedge on the panel end, open below
    const w = 0.72 * c, d = 0.34, yh = yt - 0.1, yl = yh - 0.55 * H;
    plain(shade(hex, 0.94));
    rtri(-a, -w, yh, -a, -w, yl, -a - d, -w, yl, 0, 0, -1);
    rtri(-a, w, yh, -a - d, w, yl, -a, w, yl, 0, 0, 1);
    plain(P_COIL, M_PLAIN, F_SPEC);
    rq(-a, -w, yh, -a - d, -w, yl, -a - d, w, yl, -a, w, yh, -1, 1, 0, 0, 0, 0.7 * Math.hypot(d, yh - yl) / 0.07, 2 * w);
    // the condenser fans (last: fan() leaves the brush on the guard)
    const two = cl >= 1.6, rf = Math.min(0.38, 0.8 * c, (two ? cl / 4 : cl / 2) - 0.07);
    for (let i = 0; i < (two ? 2 : 1); i++) {
      const s = two ? sp + cl * (i ? 0.75 : 0.25) : sp + cl / 2;
      fan(RO + s * RAx, RP + s * RAz, rf, yt, yt + 0.16, 8, hex);
    }
  }
  // an upblast exhaust fan: the curb, the motor housing, the flared
  // windband round its dark throat
  function upblast(x, z, y, r, hex) {
    plain(P_CURB); box(x, z, r + 0.1, r + 0.1, y, y + 0.3);
    plain(hex); cylinder(x, z, r, y + 0.3, y + 0.78, 6);
    frustum(x, z, r, r * 1.32, y + 0.78, y + 0.92, 6);
    disc(x, z, r * 1.32, y + 0.92, 6, P_GRILLE, P_HUB);
  }
  // a mushroom (downblast) exhaust fan: the curb, the round hood over it
  // (its skirt comes down past the curb's top: no gap shows)
  function mushroom(x, z, y, r, hex) {
    const k = r * 0.66;
    plain(P_CURB); box(x, z, k, k, y, y + 0.36, true);
    plain(hex); cylinder(x, z, r, y + 0.3, y + 0.42, 6);
    cone(x, z, r, y + 0.42, y + 0.6, 6);
  }
  // plumbing vents: n thin pipes in a row 0.35 m apart (along X when ax)
  function vents(x, z, y, n, ax, sx, sz) {
    plain(P_PIPE[(hq(sx, sz, 975) * P_PIPE.length) | 0]);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 0.35, h = 0.42 + hq(sx + i, sz, 976) * 0.36;
      cylinder(ax ? x + o : x, ax ? z : z + o, 0.055, y, y + h, 4);
    }
  }
  // a split-system condenser (a walk-up's): coil guards all round, its fan
  // on the lid
  function condenser(x, z, y, k, h, hex) {
    rframe(x, z, 1, 0, 0, 1);
    const y0 = y, y1 = y0 + h, us = 0.7 * h / 0.08;
    plain(P_COIL, M_PLAIN, F_SPEC);
    rwall(k, -k, k, k, y0, y1, 1, 0, us, true); rwall(-k, k, -k, -k, y0, y1, -1, 0, us, true);
    rwall(k, k, -k, k, y0, y1, 0, 1, us, true); rwall(-k, -k, k, -k, y0, y1, 0, -1, us, true);
    plain(hex); rflat(-k, -k, k, k, y1, 1);
    fan(x, z, k * 0.72, y1, y1 + 0.05, 6, hex);
  }
  // a turbine ventilator: a square base, the vaned head (F_SPEC's stripes
  // round the cylinder are its vanes), a low cap
  function turbine(x, z, y, r) {
    plain(P_CURB); box(x, z, r + 0.08, r + 0.08, y, y + 0.28);
    plain(0xa9acae, M_PLAIN, F_SPEC); cylinder(x, z, r, y + 0.28, y + 0.72, 8);
    plain(0xb6b9bb); cone(x, z, r * 1.04, y + 0.72, y + 0.88, 8);
  }
  // a gravity ventilator: a square upstand under a hipped hood
  function cowl(x, z, y, k) {
    plain(P_CURB); box(x, z, k, k, y, y + 0.45);
    plain(0x9a9d9f); pyramid(x, z, k + 0.12, 0.08, y + 0.45, y + 0.78);
  }
  // the timber water tank on its steel stand: four legs, the tank's floor,
  // the staved and hooped tub (M_METAL's seams and girts), the conical roof
  function waterTank(x, z, y0) {
    plain(P_STEEL);
    for (let i = 0; i < 4; i++) cylinder(x + (i & 1 ? 1.35 : -1.35), z + (i & 2 ? 1.35 : -1.35), 0.12, y0, y0 + 2.4, 3);
    disc(x, z, 2.1, y0 + 2.4, 8, 0x3b3430, null, true);
    facade(0x7a5a3e, 0, M_METAL, 3, 1, 0); bFl = F_BLANK; bBay = q10(1.7); cylinder(x, z, 2.1, y0 + 2.4, y0 + 6.0, 8);
    plain(0x4a3a2c); cone(x, z, 2.2, y0 + 6.0, y0 + 7.1, 8);
  }

  /* THE STAIR / LIFT HEADHOUSE centred (x, z), (hw, hd) half size, h tall,
     its door on face k (FK). Its walls are the building's own masonry
     (glass and metal buildings: concrete), blank, with v counted from the
     roof, so the facade shader draws what it draws at street level: the
     panelled door set back 15 cm in its opening (F_DOOR, its lamp lit at
     night), a dark flashing band at the foot, and a light coping band at
     the head (the style's band over the storey top, put 0.45 m under the
     top). Real geometry adds what the shader cannot: the door frame 11 cm
     proud of the wall and a steel hood over it, and on a lift room a vent
     louvre high on another face. */
  function stairHead(b, x, z, hw, hd, y, h, k, big, sx, sz) {
    const sm = STYLE[b.style] || STYLE.stone;
    let mode = sm[0];
    if (mode === M_ROW) mode = M_BRICK;              // (a row's door stands on a stoop, 0.55 m up)
    if (mode !== M_DECO && mode !== M_STONE && mode !== M_BRICK && mode !== M_CONCRETE && mode !== M_STUCCO) mode = M_CONCRETE;
    const bw0 = Math.min(3.2, Math.max(1.5, bayOf(b, sm)));
    facade(b.wall, b.glass, mode, 3.0, bw0, h - 0.45);
    let doff = 0;
    for (let f = 0; f < 4; f++) {
      const F = FK[f], len = faceLen(f, hw, hd), bays = Math.max(1, Math.round(len / bw0));
      bBay = q10(len / bays); bBays = bays; bFl = F_BLANK; bDoor = 255;
      if (f === k) {
        bFl |= F_DOOR; bDoor = Math.min(bays - 1, (hq(sx, sz, 904) * bays) | 0);
        doff = (bDoor + 0.5) * len / bays - len / 2;
      }
      const ax = x + F.lx * hw, az = z + F.lz * hd, bx = ax + F.rx * len, bz = az + F.rz * len;
      quad(ax, y, az, bx, y, bz, bx, y + h, bz, ax, y + h, az, F.nx, 0, F.nz, 0, 0, bays, h);
    }
    plain(deckOf(b), M_DECK);
    topQuad(x, z, hw, hd, y + h);
    // the steel hood over the door. HARNESS TRAP: it is placed for MF_MAIN's
    // door (1.1 m wide, 0.02-2.27 m up, in the middle of bay bDoor); if that
    // door changes size or place, move the hood (and the frame below) too.
    const f = FK[k], yd = y + 2.3;
    rframe(x + f.nx * hw + f.rx * doff, z + f.nz * hd + f.rz * doff, f.rx, f.rz, f.nx, f.nz);
    plain(0x6c7074);
    rq(-0.8, 0, yd + 0.13, 0.8, 0, yd + 0.13, 0.8, 0.46, yd + 0.08, -0.8, 0.46, yd + 0.08, 0, 1, 0.3, 0, 0, 1.6, 0.46);
    rwall(-0.8, 0.46, 0.8, 0.46, yd, yd + 0.08, 0, 1, 1);
    rflat(-0.8, 0, 0.8, 0.46, yd, -1);
    if (!big) return;
    // a lift room's door also has a pressed-steel frame proud of the wall
    plain(P_DOOR[(hq(sx, sz, 905) * P_DOOR.length) | 0]);
    rwall(-0.67, 0.11, -0.55, 0.11, y, yd, 0, 1, 1); rwall(0.55, 0.11, 0.67, 0.11, y, yd, 0, 1, 1);
    // and a vent louvre high on another face (the motor room's air)
    const k2 = (k + (hq(sx, sz, 906) < 0.5 ? 1 : 3)) & 3, f2 = FK[k2];
    const lw = Math.min(0.6, faceLen(k2, hw, hd) / 2 - 0.3), yl1 = y + h - 0.7, yl0 = yl1 - 0.9;
    rframe(x + f2.nx * hw, z + f2.nz * hd, f2.rx, f2.rz, f2.nx, f2.nz);
    plain(P_COIL, M_PLAIN, F_SPEC); rwall(-lw, 0.06, lw, 0.06, yl0, yl1, 0, 1, 0.7 * 0.9 / 0.075, true);
    plain(shade(b.wall, 0.8)); rflat(-lw, 0, lw, 0.06, yl1, 1);
  }

  /* ROWS OF PACKAGED UNITS: n of one model, in a row along the deck's long
     axis on the side away from the headhouse (away* = -1 / 1, 0 none), a
     second row when the first is full; a unit that would stand on
     something already there is left out. */
  function unitRows(sx, sz, ox, oz, uw, ud, y, n, L, W, H, hex, awayX, awayZ) {
    const ax = uw >= ud, La = ax ? uw : ud, Lc = ax ? ud : uw;
    const turn = hq(sx, sz, 935) < 0.3;                       // the units stand across the row
    const ux = turn ? !ax : ax;                                // a unit's length runs along frame X
    const sg = hq(sx, sz, 936) < 0.5 ? 1 : -1;                 // which end is the condenser
    const ra = (turn ? W : L + 0.36) / 2, rc = (turn ? L + 0.36 : W) / 2;   // half extents along / across the row
    if (La < ra || Lc < rc) return;
    const gap = 1.3 + hq(sx, sz, 937) * 1.1, pitch = 2 * ra + gap;
    const per = Math.max(1, Math.floor((2 * La + gap) / pitch));
    let side = ax ? awayZ : awayX;
    if (!side) side = hq(sx, sz, 939) < 0.5 ? 1 : -1;
    const cm = Lc - rc, lines = [side * cm * 0.55, -side * cm * 0.55, side * cm, -side * cm];
    let left = n;
    for (let li = 0; li < lines.length && left > 0; li++) {
      // spread over the row, each unit over the part of the floor it serves,
      // or bunched up (a hash between the two)
      const c = lines[li], k = Math.min(left, per);
      const p = Math.max(pitch, (2 * La / k) * (0.55 + 0.45 * hq(sx, sz, 940))), span = (k - 1) * p + 2 * ra;
      const a0 = -La + ra + hq(sx + li, sz, 938) * Math.max(0, 2 * La - span);
      for (let i = 0; i < k && left > 0; i++) {
        const a = a0 + i * p;
        const cx = ax ? ox + a : ox + c, cz = ax ? oz + c : oz + a, ex = ax ? ra : rc, ez = ax ? rc : ra;
        if (!isClear(cx - ex - 0.6, cx + ex + 0.6, cz - ez - 0.6, cz + ez + 0.6)) continue;
        take(cx - ex, cx + ex, cz - ez, cz + ez);
        // the cabinet sits 0.18 m off its footprint's centre, away from its hood
        rtu(ux ? cx + sg * 0.18 : cx, ux ? cz : cz + sg * 0.18, y, L / 2, W / 2, H, ux, sg, hex);
        left--;
      }
    }
  }
  // a walk-up: on about half of them one more thing, a split condenser, a
  // mushroom fan or a pair of plumbing vents (walk-ups are most of the
  // metro's roofs: what each one carries is what a tile carries)
  function aptRoof(sx, sz, ox, oz, uw, ud, y) {
    if (hq(sx, sz, 950) >= 0.5) return;
    const pick = hq(sx, sz, 951);
    if (pick < 0.35) {
      const k = 0.42 + hq(sx, sz, 952) * 0.1;
      if (spot(sx, sz, 953, ox, oz, uw, ud, k, k, 0.6)) {
        condenser(SX, SZ, y, k, 0.72 + hq(sx, sz, 954) * 0.2, PLANT[(hq(sx, sz, 934) * PLANT.length) | 0]);
        take(SX - k, SX + k, SZ - k, SZ + k);
      }
    } else if (pick < 0.7) {
      const r = 0.3 + hq(sx, sz, 952) * 0.1;
      if (spot(sx, sz, 953, ox, oz, uw, ud, r, r, 0.6)) { mushroom(SX, SZ, y, r, P_ALU[(hq(sx, sz, 964) * P_ALU.length) | 0]); take(SX - r, SX + r, SZ - r, SZ + r); }
    } else if (spot(sx, sz, 957, ox, oz, uw, ud, 0.4, 0.15, 0.4)) vents(SX, SZ, y, 2, true, sx, sz);
  }
  // a shed (ware): skylight strips across the roof on curbs, and roof
  // ventilators (turbines, or hooded cowls) down the middle between them
  function shedRoof(sx, sz, ox, oz, uw, ud, y) {
    const ax = uw >= ud, La = ax ? uw : ud, Lc = ax ? ud : uw;
    rframe(ox, oz, ax ? 1 : 0, ax ? 0 : 1, ax ? 0 : 1, ax ? 1 : 0);
    const ns = Math.max(1, Math.min(6, Math.floor(2 * La / (9 + hq(sx, sz, 980) * 4)))), step = 2 * La / ns;
    const half = Math.max(1, Lc - 0.5);
    for (let i = 0; i < ns; i++) {
      const s = -La + (i + 0.5) * step;
      plain(P_CURB); rbox(s - 0.7, -half, s + 0.7, half, y, y + 0.32, 15);
      plain(0x3a4a55, M_GLASSROOF); rflat(s - 0.7, -half, s + 0.7, half, y + 0.32, 1);
    }
    const tur = hq(sx, sz, 981) < 0.55;
    const nv2 = ns > 1 ? ns - 1 : 2, every = nv2 > 4 ? 2 : 1;
    for (let i = 0; i < nv2; i += every) {
      const s = ns > 1 ? -La + (i + 1) * step : (i ? 0.5 : -0.5) * La;
      const x = RO + s * RAx, z = RP + s * RAz;
      if (tur) turbine(x, z, y, 0.3); else cowl(x, z, y, 0.42);
    }
  }

  // the plant on a deck rectangle (ox, oz, hw, hd: local frame, just inside
  // the parapet) at y; kind tower / office / apt / strip / mall / ware
  function roofPlant(b, ox, oz, hw, hd, y, kind) {
    const sx = b.x, sz = b.z;
    if (hw < 2.5 || hd < 2.5) return;
    if (FAR && b.bare) return;                       // (the copy of a real shell: what stands on that one's roof is in b.over, or there is nothing. city/metro.js BUILT)
    nTaken = 0;
    const apt = kind === "apt";
    let awayX = 0, awayZ = 0;
    if (apt || kind === "tower" || kind === "office") {
      // the lift / stair headhouse: size and spot as they always were (the
      // far tile draws this same box)
      const hh = apt ? 1.6 : Math.min(hw * 0.32, 6), hdd = apt ? 1.6 : Math.min(hd * 0.26, 4.5), hH = apt ? 2.7 : 4.2;
      const px = ox + (hq(sx, sz, 901) - 0.5) * (hw - hh - 1) * 1.2, pz = oz + (hq(sx, sz, 902) - 0.5) * (hd - hdd - 1) * 1.2;
      if (FAR) { plantBox(px, pz, hh, hdd, y, hH, shade(b.wall, 0.9)); return; }
      awayX = px > ox ? -1 : 1; awayZ = pz > oz ? -1 : 1;
      // a walk-up's water tank, in the corner away from it
      if (apt && hq(sx, sz, 903) < 0.45 && hw > 5 && hd > 5) {
        const tx = ox - Math.sign(px - ox || 1) * (hw * 0.45), tz = oz - Math.sign(pz - oz || 1) * (hd * 0.4);
        waterTank(tx, tz, y);
        take(tx - 2.3, tx + 2.3, tz - 2.3, tz + 2.3);
      }
      // the door opens on the most open roof, never onto the tank
      let k = 0, best = -1e9;
      for (let i = 0; i < 4; i++) {
        const f = FK[i];
        const open = f.nx > 0 ? ox + hw - px - hh : f.nx < 0 ? px - hh - ox + hw : f.nz > 0 ? oz + hd - pz - hdd : pz - hdd - oz + hd;
        const lx = px + f.nx * (hh + 1), lz = pz + f.nz * (hdd + 1), ex = f.nx ? 1 : hh, ez = f.nz ? 1 : hdd;
        const score = open - (isClear(lx - ex, lx + ex, lz - ez, lz + ez) ? 0 : 100);
        if (score > best) { best = score; k = i; }
      }
      stairHead(b, px, pz, hh, hdd, y, hH, k, !apt, sx, sz);
      take(px - hh - 0.7, px + hh + 0.7, pz - hdd - 0.7, pz + hdd + 0.7);
      // and keep its landing clear
      const f = FK[k], lx = px + f.nx * (hh + 1.2), lz = pz + f.nz * (hdd + 1.2), ex = f.nx ? 1.2 : hh, ez = f.nz ? 1.2 : hdd;
      take(lx - ex, lx + ex, lz - ez, lz + ez);
    }
    if (FAR) return;
    // the plant stays 1.2-1.5 m in from the parapet
    const m = Math.min(1.5, 0.6 + 0.12 * Math.min(hw, hd)), uw = hw - m, ud = hd - m;
    if (uw < 0.8 || ud < 0.8) return;
    if (kind === "ware") { shedRoof(sx, sz, ox, oz, uw, ud, y); return; }
    if (apt) { aptRoof(sx, sz, ox, oz, uw, ud, y); return; }
    if (kind === "mall" && b.shop) take(ox - 0.8 * (hw + 3) - 0.5, ox + 0.8 * (hw + 3) + 0.5, oz - 5.6, oz + 5.6);   // the hall's skylight (mall())
    if (kind === "tower" && b.h >= 70) take(b.x - 1, b.x + 1, b.z - 1, b.z + 1);   // the aircraft beacon (city/metro.js lodLights)
    // the packaged units: one model per roof, more of them on a bigger roof.
    // HARNESS TRAP: how many units, fans and walk-up extras there are is set
    // by the tiles' vertex budget, not by taste. A near tile over 65,535
    // vertices is cut into one more mesh (finish(): one more draw call, and
    // one more in the shadow pass). In Dec 2026 several tiles sat a few
    // thousand vertices under a cut (karvel 7,-3, kingsport -5,1,
    // neonreef-ring -3,-1). More plant per roof means more draw calls:
    // build every near tile in node and count before raising these.
    const big = kind === "tower" || kind === "office";
    const per = kind === "tower" ? 600 : big ? 800 : 850, most = kind === "tower" ? 2 : big ? 3 : kind === "strip" ? 5 : 8;
    const n = Math.min(most, Math.max(1, Math.floor(4 * uw * ud / per + hq(sx, sz, 930))));
    const L = (big ? 2.4 : 1.9) + hq(sx, sz, 931) * (big ? 1.6 : 1.4);
    const W = Math.min(2.2, Math.max(1.2, 0.46 * L + hq(sx, sz, 932) * 0.4)), H = (big ? 1.2 : 1.1) + hq(sx, sz, 933) * 0.4;
    unitRows(sx, sz, ox, oz, uw, ud, y, n, L, W, H, PLANT[(hq(sx, sz, 934) * PLANT.length) | 0], awayX, awayZ);
    // exhaust fans: kitchens, toilets, the car park
    const nf = kind === "mall" ? 2 + (hq(sx, sz, 960) < 0.5 ? 1 : 0) : kind === "strip" ? 1 + (hq(sx, sz, 960) < 0.5 ? 1 : 0) : hq(sx, sz, 960) < 0.6 ? 1 : 0;
    for (let i = 0; i < nf; i++) {
      const r = 0.26 + hq(sx + i, sz, 961) * 0.14, up = hq(sx + i, sz, 962) < 0.5, e = up ? r + 0.1 : r;
      if (!spot(sx + 9 * i, sz, 963, ox, oz, uw, ud, e, e, 0.9)) continue;
      const hex = P_ALU[(hq(sx + i, sz, 964) * P_ALU.length) | 0];
      if (up) upblast(SX, SZ, y, r, hex); else mushroom(SX, SZ, y, r, hex);
      take(SX - e, SX + e, SZ - e, SZ + e);
    }
    // a cluster of plumbing vents
    if (hq(sx, sz, 970) < 0.8 && spot(sx, sz, 971, ox, oz, uw, ud, 0.5, 0.15, 0.5)) vents(SX, SZ, y, hq(sx, sz, 972) < 0.4 ? 3 : 2, true, sx, sz);
  }

  // ---------------------------------------------------------------------
  //  BUILDINGS
  // ---------------------------------------------------------------------
  let COLS = null, REF = null;
  function aabb(minX, maxX, minZ, maxZ, y0, y1) { COLS.push({ minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, y0: y0, y1: y1, ref: REF }); }
  function oriented(cx, cz, hw, hd, yaw, y0, y1) {
    const c = CBZ.orientedCollider ? CBZ.orientedCollider(cx, cz, hw, hd, yaw, y0, y1) : fallbackOriented(cx, cz, hw, hd, yaw, y0, y1);
    c.ref = REF; COLS.push(c);
  }
  function fallbackOriented(cx, cz, hw, hd, yaw, y0, y1) {
    const ac = Math.abs(Math.cos(yaw)), as = Math.abs(Math.sin(yaw));
    const ex = hw * ac + hd * as, ez = hw * as + hd * ac;
    const c = { minX: cx - ex, maxX: cx + ex, minZ: cz - ez, maxZ: cz + ez, y0: y0, y1: y1 };
    if (as > 1e-4 && ac > 1e-4) { c.cx = cx; c.cz = cz; c.hw = hw; c.hd = hd; c.yaw = yaw; }
    return c;
  }
  function seedOf(b) { const s = (hq(b.x, b.z, 7) * 255) | 0; return b.real ? Math.min(84, (s / 3) | 0) * 3 + ((b.v && b.v.tint | 0) % 3) : s; }     // (a real building's: which of the three glasses it has, city/buildings.js tintMats)
  // (a real building's copy: the colour its own roof wears, world/building_dress.js, in the light this has without a sky of its own)
  function deckOf(b) {
    if (b.real && CBZ.roofDeckTint) { const v = b.v || {}, t = CBZ.roofDeckTint(b.x + (v.rx || 0), b.z + (v.rz || 0)), q = function (c, k) { return Math.min(255, Math.round(255 * c * t[k] * DECK_K)); }; return (q(0.159, 1) << 16) | (q(0.150, 2) << 8) | q(0.133, 3); }
    return DECKS[(hq(b.x, b.z, 71) * DECKS.length) | 0];
  }
  const DECK_K = 1.19;
  const FACE_K = { n: 0, e: 1, s: 2, w: 3 };
  const FACE_ROT = { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 };
  function grammarOf(P, b) { const d = P.districts && P.districts[b.dist]; return d && d.look ? d.look.grammar : ""; }

  // ---------------------------------------------------------------------
  //  VARIANTS — NO TWO NEIGHBOURS ALIKE.
  //
  //  Owner, on Kingsport: "The facades all look the same. It's stupid. Cool
  //  for a dystopian thing, maybe for a North Korea." The plan gave every
  //  district one look (a style and two to four wall colours) and the shader
  //  one window per style, so a district was one building repeated. Now
  //  every building gets its own VARIANT, once per plan, deterministic
  //  (position hash + plan order, never Math.random), and the near tile, the
  //  far HLOD and the facade kit all draw the same variant (one world):
  //
  //    * MATERIAL within the district's FAMILY (the look's grammar keeps the
  //      district's identity): brick in real tones, limestone / granite /
  //      terracotta / brownstone, precast concrete, stucco, metal panel,
  //      curtain wall with its own mullion and glass colours. `era` (a year,
  //      when the plan gives one) steers it: no curtain wall before 1930, no
  //      brownstone after 1940, and old buildings weather darker.
  //    * WINDOWS: bay width, storey height, and the window itself (narrow,
  //      wide, paired; tall, squat, arched: the shader's variant bits).
  //    * ROOFLINE: slabs get a cornice, a high parapet or a slate mansard
  //      storey; rows a bay window, a cornice in their own trim colour, a
  //      painted or a brick front.
  //    * THE NEIGHBOUR RULE: a building that would come out like the one
  //      before it on the same street (same material, colour, window) is
  //      moved one step along.
  //    * DETROIT (bldg.kind, when the plan gives it): pre-war stone and
  //      terracotta towers, the round glass riverfront cluster, main-street
  //      blocks, wood and brick houses, brick plants with big steel sash,
  //      sawtooth sheds, brick stacks, concrete grain elevators; bldg.vacant
  //      boards up windows and doors.
  //    * UNIFORM: plan.uniform, district.uniform or bldg.uniform = true keeps
  //      the building exactly as the plan wrote it (the planned capital's
  //      identical blocks are identical on purpose).
  // ---------------------------------------------------------------------
  const PAL = {
    brick: [0x8a3b26, 0x7a2e22, 0x6b4535, 0x9c4a2e, 0xb89a6e, 0x5d3a34, 0x7d6a5c, 0xa0523a, 0xbfa06a, 0x93452d, 0x6e3a2a, 0xa36b4c],
    paintedBrick: [0xd9d4c7, 0xc9c2b0, 0x55624f, 0x7b8a8c, 0x8a4a3a],
    stone: [0xcdbf9f, 0xb9ab8d, 0x9d9a94, 0xb99a72, 0xd8c9a8, 0xc8b89a, 0xe3dccd, 0xa8a293, 0xbdb4a2],
    brownstone: [0x6e4a3a, 0x5e4034, 0x7a5646, 0x6a4e40],
    terracotta: [0xd8c9a8, 0xe3dccd, 0xc9a27e, 0xd6b894, 0xcdbf9f],
    concrete: [0x8f8b84, 0xa39e94, 0x77736c, 0xb1aba0, 0x9a948a, 0x858178],
    stucco: [0xd9c9a8, 0xcfb89c, 0xe0d6c2, 0xbfae95, 0xc9b9a3, 0xd4c4b0],
    panel: [0x7d858a, 0x8c9296, 0x5f666b, 0xa8adb0, 0x4a5055, 0x6b6660],
    frame: [0x9aa2a8, 0x3d342b, 0x2b2d30, 0xd0d0cc, 0x6d8a86, 0x5d7f99, 0x8e9ba3, 0x4f5a60],
    glass: [0x3f6a86, 0x3f6f6a, 0x5a4a38, 0x46505a, 0x2a323a, 0x6a7884, 0x355060, 0x40505a],
    paint: [0xb8c7c9, 0xd9c9a3, 0xa9b89a, 0xc9a9a0, 0xe6e1d6, 0x8fa3b0, 0xcfbf8f, 0x9a8a78, 0x6f7f86, 0xd8b8a0, 0x7d8a6a, 0xa05a4a, 0x5f6f5a, 0xe0cfa0],
    trim: [0xe6e2d8, 0xd9d0bc, 0x3a3a3c, 0x5a3a2a, 0x2f4538, 0x8a8478, 0xc9c2b0],
    slate: [0x4b4d55, 0x3f4046, 0x55524c, 0x4a4f4a, 0x5b5048],
  };
  // material families by the district look's grammar: [material, weight]
  const FAMILY = {
    intl: [["glass", 6], ["panel", 1.5], ["stone", 1.5], ["deco", 1]],
    hightech: [["glass", 6.5], ["panel", 2.5], ["concrete", 1]],
    artdeco: [["deco", 4.5], ["stone", 2.5], ["brick", 1.5], ["glass", 1.5], ["panel", 0.5]],
    stone: [["stone", 4], ["deco", 2], ["brick", 2], ["glass", 1.5], ["panel", 0.5]],
    brick: [["brick", 6.5], ["stone", 1.2], ["stucco", 0.8], ["concrete", 1.5]],
    brutalist: [["concrete", 5.5], ["brick", 3], ["panel", 1.5]],
    greekrev: [["stone", 7], ["brick", 3]],
    industrial: [["metal", 6], ["brick", 4]],
  };
  const TOWER_OK = { glass: 1, deco: 1, stone: 1, panel: 1, brick: 1 };
  function pickW(list, h) {
    let t = 0; for (const e of list) t += e[1];
    let x = h * t;
    for (const e of list) { if ((x -= e[1]) < 0) return e[0]; }
    return list[list.length - 1][0];
  }
  function isUniform(P, b) {
    if (P.uniform || b.uniform) return true;
    const d = P.districts && P.districts[b.dist];
    return !!(d && d.uniform);
  }
  // a colour weathered by age (older is darker and a touch warmer)
  function aged(hex, era) {
    if (!(era > 1800)) return hex;
    const a = Math.max(0, Math.min(1, (2026 - era) / 110));
    return shade(hex, 1 - 0.12 * a);
  }
  function eraFilter(mat, era) {
    if (!(era > 1800)) return mat;
    if (era < 1930 && (mat === "glass" || mat === "panel")) return era < 1925 ? "stone" : "deco";
    if (era >= 1955 && (mat === "deco")) return "concrete";
    if (era >= 1965 && mat === "stone") return "panel";
    return mat;
  }
  /* The variant of one building, from its own hash and its district: a
     SHALLOW COPY of the plan's building with the fabric's fields replaced
     (style, wall, glass, fh, bay, roof, and the variant bits `vbits`). The
     plan's own object is never touched. */
  function nearHex(hex) {
    hex = (hex >>> 0) & 0xffffff;
    const dec = function (c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); };
    const ch = function (c8) {
      const T = dec(c8 / 255);
      let lo = 0, hi = 1;
      for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (0.82 * dec(m) + 0.18 * m < T) lo = m; else hi = m; }
      return Math.round((lo + hi) / 2 * 255);
    };
    return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
  }
  if (!CBZ.metroNearHex) CBZ.metroNearHex = nearHex;
  const KARVEL_WALL = aged(0x8e8a83, 1968);
  function variantOf(P, b, prev) {
    if (isUniform(P, b)) {
      if (P.id === "built" || P.id !== "karvel") return null;
      if (b.type === "tower" || b.type === "office" || b.type === "apt" || b.type === "row") {
        return {
          mat: "concrete",
          style: "concrete",
          wall: KARVEL_WALL,
          bay: 3.0,
          par: 0.9,
          vW: 0,
          vH: 1,
          vbits: 0,
          roof: b.roof === "flat" ? "flat" : b.roof,
        };
      }
      return null;
    }
    const h = function (salt) { return hq(b.x, b.z, salt); };
    const d = P.districts && P.districts[b.dist];
    const g = d && d.look ? d.look.grammar : "";
    const era = +b.era || 0, kind = b.kind || "";
    const v = { vW: 0, vH: 0 };
    const pick = function (list, salt) { return list[(h(salt) * list.length) | 0]; };
    let mat = null;
    if (b.type === "tower" || b.type === "office" || b.type === "apt") {
      if (b.style === "row") return rowVariant(P, b, g, era, h, pick, prev);
      if (kind === "prewar-tower") mat = h(611) < (era >= 1925 ? 0.7 : 0.35) ? "deco" : (h(612) < 0.2 ? "brick" : "stone");
      else if (kind === "glass-cluster") mat = "glass";
      else if (kind === "factory") mat = era >= 1940 && h(613) < 0.5 ? "concrete" : "brick";
      else if (kind === "elevator-head" || kind === "powerhouse") mat = kind === "powerhouse" ? "brick" : "concrete";
      else mat = pickW(FAMILY[g] || [[b.style === "glass" ? "glass" : b.style === "deco" ? "deco" : b.style === "concrete" ? "concrete" : b.style === "stone" ? "stone" : "brick", 1]], h(601));
      mat = eraFilter(mat, era);
      if (b.type === "tower" && !TOWER_OK[mat]) mat = h(602) < 0.5 ? "stone" : "glass";
      if (b.type === "tower" && mat === "brick" && b.h > 90) mat = "deco";
      // curtain walls are for towers and offices of some size
      if (mat === "glass" && b.type === "apt" && (b.st || 0) < 6) mat = "panel";
      v.mat = mat;
      if (mat === "glass") {
        v.style = "glass"; v.wall = pick(PAL.frame, 603); v.glass = pick(PAL.glass, 604);
        v.bay = [1.5, 1.35, 1.8, 2.1][(h(605) * 4) | 0];
      } else if (mat === "deco") {
        v.style = "deco"; v.wall = aged(h(606) < 0.35 && kind === "prewar-tower" ? pick(PAL.terracotta, 607) : pick(PAL.stone.concat(PAL.terracotta), 607), era);
        v.bay = [1.8, 1.6, 2.2][(h(608) * 3) | 0];
      } else if (mat === "stone") {
        const brown = h(609) < 0.22 && b.type !== "tower" && !(era >= 1940);
        v.style = "stone"; v.wall = aged(brown ? pick(PAL.brownstone, 610) : pick(PAL.stone, 610), era);
        v.bay = [2.6, 2.3, 3.0][(h(614) * 3) | 0];
        v.vW = [0, 0, 1, 3][(h(615) * 4) | 0]; v.vH = [0, 1, 3, 0, 1][(h(616) * 5) | 0];
      } else if (mat === "brick") {
        const painted = h(617) < 0.1;
        v.style = "brick"; v.wall = aged(painted ? pick(PAL.paintedBrick, 618) : pick(PAL.brick, 618), era);
        v.bay = kind === "factory" ? 4.2 : [2.8, 2.5, 3.2, 3.6][(h(619) * 4) | 0];
        v.vW = kind === "factory" ? 2 : [0, 0, 1, 2, 3][(h(620) * 5) | 0];
        v.vH = kind === "factory" ? 1 : [0, 0, 1, 2, 3][(h(621) * 5) | 0];
      } else if (mat === "concrete") {
        v.style = "concrete"; v.wall = aged(pick(PAL.concrete, 622), era);
        v.bay = [3.0, 2.4, 3.6][(h(623) * 3) | 0];
        v.vH = kind === "elevator-head" ? 2 : [0, 1, 2][(h(624) * 3) | 0];
      } else if (mat === "panel") {
        v.style = "panel"; v.wall = pick(PAL.panel, 625); v.glass = pick(PAL.glass, 626);
        v.bay = [1.8, 2.4, 1.5][(h(627) * 3) | 0];
      } else if (mat === "stucco") {
        v.style = "stucco"; v.wall = aged(pick(PAL.stucco, 628), era);
        v.bay = [2.6, 3.0][(h(629) * 2) | 0];
        v.vW = [0, 1][(h(630) * 2) | 0]; v.vH = [0, 3][(h(631) * 2) | 0];
      }
      // storey height: a walk-up is not an office floor
      const baseFh = b.fh || (b.type === "tower" ? 3.9 : 3.2);
      v.fh = b.type === "tower" ? baseFh * (0.95 + 0.1 * h(632)) : baseFh * (0.9 + 0.22 * h(632));
      if (kind === "factory") v.fh = Math.max(v.fh, 4.6);
      // the roofline of a slab
      if (b.type !== "tower") {
        const low = (b.h || 0) <= 32;
        const r = h(633);
        if ((mat === "brick" || mat === "stone") && low && r < 0.2 && !(era >= 1945)) v.roof = "mansard";
        else if ((mat === "brick" || mat === "stone" || mat === "stucco") && r < 0.6) v.cornice = true;
        v.par = mat === "glass" || mat === "panel" ? 0.6 + 0.8 * h(634) : 0.7 + 1.1 * h(634);
      }
      if (kind === "glass-cluster") v.round = true;
      // a pre-war tower may carry a stepped, floodlit crown instead of a flat top
      if (b.type === "tower" && b.roof === "flat" && (mat === "deco" || mat === "stone") && (b.st || 0) >= 18 && h(636) < 0.45) v.roof = "crown";
    } else if (b.type === "row") {
      return rowVariant(P, b, g, era, h, pick, prev);
    } else if (b.type === "house") {
      const brick = kind === "house-brick" || (kind !== "house-wood" && g !== "spanish" && h(640) < 0.25);
      v.houseMode = g === "spanish" && kind !== "house-brick" && kind !== "house-wood" ? "stucco" : brick ? "brick" : "wood";
      v.wall = v.houseMode === "brick" ? aged(pick(PAL.brick, 641), era) : v.houseMode === "stucco" ? pick(PAL.stucco, 641) : pick(PAL.paint, 641);
      v.trim = pick(PAL.trim, 642);
      v.vW = [0, 0, 1, 3][(h(643) * 4) | 0];
    } else if (b.type === "ware") {
      const brick = b.style === "brick" || (kind === "powerhouse") || (kind !== "elevator-head" && h(650) < 0.3);
      v.style = brick ? "brick" : "metal";
      // (a headhouse is galvanised sheet, weathered: not the concrete of the bins)
      v.wall = brick ? aged(pick(PAL.brick, 651), era) : kind === "elevator-head" ? pick([0xa3a8aa, 0x979ea1, 0xadb0ac, 0x8e979b], 651) : pick(PAL.panel.concat([0x8c9296, 0x9a8f7c, 0x7a8a7e]), 651);
      v.vH = kind === "powerhouse" ? 3 : 0;
    } else if (b.type === "tank" || b.type === "silo") {
      if (kind === "stack") { v.stack = true; v.wall = aged(pick(PAL.brick, 660), era); }
      else if (kind === "elevator" || b.type === "silo") { v.silo = true; v.wall = pick(PAL.concrete, 661); }
      else v.wall = shade(b.wall, 0.92 + 0.16 * h(662));
    } else return null;
    v.vbits = (v.vW & 3) | ((v.vH & 3) << 2) | (b.vacant ? 16 : 0) | (livedIn(b) ? (b.type === "house" ? 96 : 32) : 0);
    return neighbour(v, prev, h);
  }
  // SOMEBODY LIVES HERE (variant bit 32): its windows go out at bedtime. ONE HOUSEHOLD (bit 64, a house): together.
  // (The seven bits are the last there are: 127 * 256 + 255 is the most an Int16 holds.)
  // A hotel is a block of flats by its type, and has its night porter.
  const WORKS = { hotel: 1, factory: 1, powerhouse: 1, "elevator-head": 1 };
  function livedIn(b) { return (b.type === "house" || b.type === "row" || b.type === "apt") && !WORKS[b.kind]; }
  function rowVariant(P, b, g, era, h, pick, prev) {
    const v = { vW: 0, vH: 0 };
    const kind = b.kind || "";
    const paintedP = g === "victorian" ? 0.6 : kind === "mainstreet" ? 0.08 : 0.18;
    const r = h(670);
    if (r < paintedP) { v.painted = true; v.wall = pick(PAL.paint, 671); }
    else if (r < paintedP + (kind === "mainstreet" ? 0.25 : 0.1)) { v.stoneFront = true; v.wall = aged(kind === "mainstreet" ? pick(PAL.stone, 671) : pick(PAL.brownstone, 671), era); }
    else v.wall = aged(pick(PAL.brick, 671), era);
    v.trim = v.painted ? pick([0xe6e2d8, 0xf0ece0, 0x3a3a3c, 0x2f4538, 0x5a3a2a], 672) : pick(PAL.trim, 672);
    v.slate = pick(PAL.slate, 673);
    v.fh = (b.fh || 3.1) * (1 + 0.12 * h(674));       // taller, never shorter than planned
    v.vW = [0, 0, 1, 3][(h(675) * 4) | 0];
    v.vH = [0, 1, 1, 3, 2][(h(676) * 5) | 0];
    v.bayWin = !b.shop && h(677) < 0.35 && (b.st || 2) >= 2;
    v.cornice = 0.25 + 0.3 * h(678);
    v.vbits = (v.vW & 3) | ((v.vH & 3) << 2) | (b.vacant ? 16 : 0) | (livedIn(b) ? (b.type === "house" ? 96 : 32) : 0);
    return neighbour(v, prev, h);
  }
  // not the same as the building before it on the street
  function neighbour(v, prev, h) {
    if (!prev) return v;
    if (prev.wall === v.wall && prev.vbits === v.vbits && prev.style === v.style && prev.painted === v.painted) {
      v.wall = shade(v.wall, h(690) < 0.5 ? 0.86 : 1.12);
      v.vW = (v.vW + 1) & 3; v.vH = (v.vH + (v.vW === 0 ? 1 : 0)) & 3;
      v.vbits = (v.vbits & 112) | (v.vW & 3) | ((v.vH & 3) << 2);
    }
    return v;
  }
  // every building of the plan, once: the fabric's view of it (shared by
  // the near tile, the far tile and the facade kit); tracked so trim() frees
  // it immediately after tile builds go idle (pure & deterministic, lazy rebuild)
  const _varPlans = new Set();
  function planVariants(P) { if (P.__mfVar) return P.__mfVar; const it = variantSteps(P); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  function* variantSteps(P) {
    if (P.__mfVar) return P.__mfVar;
    const B = P.bldgs, out = new Array(B.length);
    let prevV = null, prevB = null;
    for (let i = 0; i < B.length; i++) {
      if ((i & 127) === 127) yield;
      const b = B[i];
      const near = prevB && prevB.dist === b.dist && prevB.type === b.type && Math.abs(prevB.x - b.x) + Math.abs(prevB.z - b.z) < 70;
      let v = null;
      try { v = variantOf(P, b, near ? prevV : null); } catch (e) { v = null; }
      if (!v) { out[i] = b; prevV = null; prevB = b; continue; }
      const vb = Object.assign({}, b);
      if (v.style) vb.style = v.style;
      if (v.wall != null) vb.wall = v.wall;
      if (v.glass != null) vb.glass = v.glass;
      if (v.fh) { vb.fh = v.fh; if (b.type !== "tower" && !isRow(b)) vb.st = Math.max(1, Math.round(b.h / v.fh)); }
      if (v.roof) vb.roof = v.roof;
      vb.v = v;
      out[i] = vb;
      prevV = v; prevB = b;
    }
    Object.defineProperty(P, "__mfVar", { value: out, enumerable: false, configurable: true });
    _varPlans.add(P);
    return out;
  }
  function vbOf(P, i) { return planVariants(P)[i]; }
  function tower(P, b, mask) {
    const dk = doorK(P, b);
    if (b.v && b.v.round) return roundTower(P, b);
    frame(0, 0, 0);
    const sm = STYLE[b.style] || STYLE.glass, mode = sm[0], bay = bayOf(b, sm), fh = b.fh || 3.9;
    const tiers = b.tiers && b.tiers.length ? b.tiers : [{ w: b.w, d: b.d, y0: 0, y1: b.h, x: b.x, z: b.z }];
    const seed = seedOf(b), deck = deckOf(b);
    let topY = GY + b.h;
    for (let k = 0; k < tiers.length; k++) {
      const t = tiers[k], last = k === tiers.length - 1;
      const y0 = k === 0 ? FOOT : GY + t.y0, y1 = GY + t.y1;
      const par = last ? (mode === M_GLASS ? 2.4 : 1.3) : 1.0;
      facade(b.wall, b.glass, mode, fh, bay, t.y1); bSeed = seed;
      const first = k === 0;
      walls(t.x, t.z, t.w / 2, t.d / 2, y0, y1 + par, function (f) {
        bFl = F_OFFICE | (first && b.shop ? F_SHOP : 0);
        if (first && f === dk) { bFl |= doorBits(b); bDoor = DOOR_MID; }
      });
      parapet(t.x, t.z, t.w / 2, t.d / 2, y1, y1 + par - 0.1, 0.35, b.wall, deck);
      aabb(t.x - t.w / 2, t.x + t.w / 2, t.z - t.d / 2, t.z + t.d / 2, first ? 0 : y0, y1 + par);
      if (last) {
        topY = y1 + par;
        if (b.roof === "crown" || b.roof === "spire") {
          // the stepped crown: three shrinking lanterns, floodlit at night
          let w = t.w * 0.8, d = t.d * 0.8, y = y1;
          const steps = b.roof === "spire" ? 2 : 3;
          for (let s = 0; s < steps; s++) {
            const hgt = 4.5 - s * 0.6;
            plain(shade(b.wall, 1.12 + s * 0.04), M_PLAIN, F_DOCK);
            box(t.x, t.z, w / 2, d / 2, y, y + hgt);
            y += hgt; w *= 0.78; d *= 0.78;
          }
          topY = y;
          if (b.roof === "spire") {
            const hb = Math.max(1.2, 0.09 * Math.min(t.w, t.d)), sh = Math.max(28, 0.2 * b.h);
            plain(0xb8bcc0);
            pyramid(t.x, t.z, hb, 0.12, y, y + sh);
            topY = y + sh;
            aabb(t.x - hb, t.x + hb, t.z - hb, t.z + hb, y, topY);
          }
        } else {
          roofPlant(b, t.x, t.z, t.w / 2 - 0.4, t.d / 2 - 0.4, y1, "tower");
        }
      }
    }
    // an entrance canopy over the lobby on the front (+Z) face
    if (FAR) return topY;
    const t0 = tiers[0];
    plain(shade(b.wall, 0.7));
    const cw = Math.min(9, t0.w * 0.4);
    box(t0.x, t0.z + t0.d / 2 + 1.6, cw / 2, 1.6, GY + 4.3, GY + 4.75);
    return topY;
  }

  /* A SHOP'S FRONT AS IT IS SEEN FROM ABOVE: its fascia and its awning in the trade's colour (city/buildings.js signAwning: the board from 2.3
     to 3.12, the canvas from 2.42 out over the pavement), from pier to pier. */
  function shopAwning(b, k) {
    const f = FK[k], hw = b.w / 2, hd = b.d / 2, L = faceLen(k, hw, hd), a = 0.75, z = L - 0.75, o = 0.72;
    const at = function (t, out) { return [b.x + f.lx * hw + f.rx * t + f.nx * out, b.z + f.lz * hd + f.rz * t + f.nz * out]; };
    const p = at(a, 0.06), q = at(z, 0.06), r = at(a, o), s = at(z, o);
    plain(b.v.awn); quad(p[0], 2.5, p[1], q[0], 2.5, q[1], q[0], 3.12, q[1], p[0], 3.12, p[1], f.nx, 0, f.nz, 0, 0, L, 0.6);
    quad(r[0], 2.29, r[1], s[0], 2.29, s[1], q[0], 2.5, q[1], p[0], 2.5, p[1], f.nx * 0.18, 0.98, f.nz * 0.18, 0, 0, L, o);
    plain(shade(b.v.awn, 0.78)); quad(r[0], 2.13, r[1], s[0], 2.13, s[1], s[0], 2.29, s[1], r[0], 2.29, r[1], f.nx, 0, f.nz, 0, 0, L, 0.16);
  }
  // the stone on top of a real parapet: the highest long flat course among its solids
  function copeOf(b) {
    let hex = null, y = b.h;
    for (const s of b.over || []) if (s.length !== 8 && s[6] > y && s[5] > b.h - 0.1 && s[6] - s[5] < 0.4 && Math.max((s[2] - s[1]) / b.w, (s[4] - s[3]) / b.d) > 0.8 && s[6] < b.h + 3) { y = s[6]; hex = s[0]; }
    return hex;
  }
  function slabPar(b) { return b.v && (b.v.par || b.over) ? b.v.par : 1.1; }
  function slab(P, b, mask) {
    frame(0, 0, 0);
    const sm = STYLE[b.style] || STYLE.stone, mode = sm[0], bay = bayOf(b, sm), fh = b.fh || 3.2;
    const seed = seedOf(b), deck = deckOf(b), hw = b.w / 2, hd = b.d / 2;
    const mans = b.roof === "mansard" && !b.over;
    const y1 = (b.over || b.real ? 0 : GY) + b.h, par = mans ? 0.25 : slabPar(b);
    if (b.real) VOFF = 0;
    const office = b.type === "office";
    if (b.v && b.v.door != null) mask = b.v.door >= 0 ? 1 << b.v.door : 0;      // (a real house: the side its door is on)
    const doorFace = mask ? doorK(P, b) : -1;
    facade(b.wall, b.glass, mode, fh, bay, b.h); bSeed = seed;
    walls(b.x, b.z, hw, hd, FOOT, y1 + par, function (k, len) {
      bFl = (office ? F_OFFICE : 0) | (b.shop && (mask & (1 << k)) ? F_SHOP : 0);
      if (k === doorFace) { bFl |= doorBits(b); bDoor = DOOR_MID; }
      if (b.v && b.v.sides && !(bSide = b.v.sides[k])) bFl |= F_BLANK;
    });
    VOFF = GY;
    if (b.v && b.v.awn != null && doorFace >= 0) shopAwning(b, doorFace);
    let top = y1 + par;
    if (mans) top = mansardRoof(b.x, b.z, hw, hd, y1 + par, seed, (b.v && b.v.slate) || PAL.slate[(hq(b.x, b.z, 673) * PAL.slate.length) | 0], true);
    else {
      parapet(b.x, b.z, hw, hd, y1, y1 + par - (b.real ? 0 : 0.1), 0.3, b.wall, deck, b.real, copeOf(b));
      if (b.over) { overs(b); for (const s of b.over) top = Math.max(top, s[6]); }
      else roofPlant(b, b.x, b.z, hw - 0.4, hd - 0.4, y1, office ? "office" : "apt");
    }
    if (b.shop && !office) for (let k = 0; k < 4; k++) if (mask & (1 << k)) awning(k, b.x, b.z, hw, hd, GY + Math.min(3.0, fh - 0.2), AWNINGS[(hq(b.x + k, b.z, 812) * AWNINGS.length) | 0]);
    // a projecting cornice (near only: under a pixel from the far tile; skip if the kit draws its own)
    const kg = !FAR ? kitGrammar(P, b) : null;
    if (!FAR && b.v && b.v.cornice && !mans && !(kg && KIT_CORNICE[kg])) corniceRing(b.x, b.z, hw, hd, y1 + par - 0.1, 0.42, 0.45, shade(b.wall, 1.12));
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, top);
    return top;
  }
  /* A SLATE MANSARD storey on a flat deck at y0: four raked slopes with
     dormers (M_MANSARD paints them), a flat top. `cx, cz` in the current
     frame. Returns the top. */
  function mansardRoof(cx, cz, hw, hd, y0, seed, slateHex, allDormers) {
    const h = 2.6, ins = 0.95, e = 0.12;
    const ow = hw + e, od = hd + e, iw = Math.max(0.5, ow - ins), id = Math.max(0.5, od - ins);
    hexC(slateHex); bMode = M_MANSARD; bFh = 30; bBay = q10(2.4); bTop = 0; bDoor = 255; bSeed = seed; bVar = 0;
    for (let k = 0; k < 4; k++) {
      const f = FK[k], len = faceLen(k, ow, od), ilen = faceLen(k, iw, id);
      bFl = !allDormers && (k === 1 || k === 3) ? F_BLANK : 0;
      const bys = baysFor(len); bBays = bys;
      const ax = cx + f.lx * ow, az = cz + f.lz * od, bx = ax + f.rx * len, bz = az + f.rz * len;
      const dx = cx + f.lx * iw, dz = cz + f.lz * id, qx = dx + f.rx * ilen, qz = dz + f.rz * ilen;
      const inset = (len - ilen) / 2 / len * bys;
      quad(ax, y0, az, bx, y0, bz, qx, y0 + h, qz, dx, y0 + h, dz, f.nx, 0.35, f.nz, 0, 0, bys, Math.hypot(h, ins));
      AU[(nv - 2) * 4] = i16((bys - inset) * 32); AU[(nv - 1) * 4] = i16(inset * 32);
      AU[(nv - 3) * 4] = i16(bys * 32);
    }
    plain(0x3f4046, M_DECK);
    topQuad(cx, cz, iw, id, y0 + h);
    return y0 + h;
  }
  /* A CORNICE all round a block: a ledge `out` deep, `h` tall, its top at y,
     with an underside (it is seen from the street) and a top. The four runs
     overlap at the corners, so a corner reads solid. */
  function corniceRing(cx, cz, hw, hd, y, h, out, hex) {
    plain(hex);
    for (let k = 0; k < 4; k++) {
      const f = FK[k], len = faceLen(k, hw, hd) + 2 * out;
      const hn = (k & 1) ? hw : hd;                    // centre to this face
      // the face's wall line, left to right from outside, then pushed out
      const ox = cx + f.nx * hn, oz = cz + f.nz * hn;       // face centre on the wall
      const ax = ox - f.rx * len / 2, az = oz - f.rz * len / 2, bx = ox + f.rx * len / 2, bz = oz + f.rz * len / 2;
      const px = f.nx * out, pz = f.nz * out;
      quad(ax + px, y - h, az + pz, bx + px, y - h, bz + pz, bx + px, y, bz + pz, ax + px, y, az + pz, f.nx, 0, f.nz, 0, 0, len, h);
      quad(ax, y - h, az, bx, y - h, bz, bx + px, y - h, bz + pz, ax + px, y - h, az + pz, 0, -1, 0, 0, 0, len, out);
      quad(ax, y, az, bx, y, bz, bx + px, y, bz + pz, ax + px, y, az + pz, 0, 1, 0, 0, 0, len, out);
    }
  }
  /* THE ROUND GLASS TOWERS (the riverfront cluster): each tier a cylinder of
     curtain wall, the same facade shader (u in segments, v in metres), a
     flat roof, a lantern on the tallest. */
  function roundTower(P, b) {
    frame(0, 0, 0);
    const fh = b.fh || 3.9, seed = seedOf(b), deck = deckOf(b);
    const tiers = b.tiers && b.tiers.length ? b.tiers : [{ w: b.w, d: b.d, y0: 0, y1: b.h, x: b.x, z: b.z }];
    let topY = GY + b.h;
    for (let k = 0; k < tiers.length; k++) {
      const t = tiers[k], last = k === tiers.length - 1;
      const r = Math.min(t.w, t.d) / 2, seg = Math.max(16, Math.min(40, Math.round(2 * Math.PI * r / 1.6)));
      const y0 = k === 0 ? FOOT : GY + t.y0, y1 = GY + t.y1, par = last ? 2.0 : 0.8;
      facade(b.wall, b.glass, M_GLASS, fh, 2 * Math.PI * r / seg, t.y1); bSeed = seed; bBays = seg;
      bFl = F_OFFICE | (k === 0 && b.shop ? F_SHOP : 0) | (k === 0 ? doorBits(b) : 0);   // the lobby door, in the first bay
      if (k === 0) bDoor = 0;
      cylinder(t.x, t.z, r, y0, y1 + par, seg);
      plain(deck, M_DECK);
      dome(t.x, t.z, r, y1 + par, 0.05, seg);
      const c = r * 0.92;
      aabb(t.x - c, t.x + c, t.z - c, t.z + c, k === 0 ? 0 : y0, y1 + par);
      topY = y1 + par;
      if (last && (b.roof === "crown" || b.roof === "spire")) {
        plain(shade(b.wall, 1.2), M_PLAIN, F_DOCK);
        cylinder(t.x, t.z, r * 0.55, topY, topY + 6, seg);
        plain(shade(b.wall, 1.1)); dome(t.x, t.z, r * 0.55, topY + 6, 0.05, seg);
        topY += 6;
        if (b.roof === "spire") {
          const sh = Math.max(24, 0.18 * b.h);
          plain(0xb8bcc0); pyramid(t.x, t.z, Math.max(0.9, r * 0.12), 0.1, topY, topY + sh);
          aabb(t.x - 1, t.x + 1, t.z - 1, t.z + 1, topY, topY + sh);
          topY += sh;
        }
      }
    }
    return topY;
  }

  /* A ROW's street front is its local +Z. face n/e/s/w: an axis-aligned
     terrace facing that way (b.w/b.d are world extents). face "rot": a row
     on a diagonal avenue, the house() convention: frame(b.x, b.z, b.rot),
     b.w the frontage along local x, b.d the depth, oriented collider. */
  function rowFrame(b) {
    const turned = b.face === "rot";
    const face = !turned && b.face && FACE_K[b.face] != null ? b.face : "s";
    const rot = turned ? (b.rot || 0) : FACE_ROT[face];
    const ns = turned || face === "n" || face === "s";
    return { rot: rot, turned: turned, Wd: ns ? b.w : b.d, Dp: ns ? b.d : b.w };
  }
  function rowCollider(b, rf, top) {
    if (rf.turned) oriented(b.x, b.z, rf.Wd / 2, rf.Dp / 2, rf.rot, 0, top);
    else aabb(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, 0, top);
    // the bay window stands 0.75 m out of the front: it is solid too
    if (b.v && b.v.bayWin && rf.bayW > 1.4) {
      const c = Math.cos(rf.rot), s = Math.sin(rf.rot), lx = rf.bayX, lz = rf.Dp / 2 + 0.375;
      oriented(b.x + lx * c + lz * s, b.z - lx * s + lz * c, rf.bayW / 2, 0.375, rf.rot, 0, GY + rf.bayTop);
    }
  }
  function row(P, b) {
    const rf = rowFrame(b), rot = rf.rot;
    frame(b.x, b.z, rot);
    const Wd = rf.Wd, Dp = rf.Dp, hw = Wd / 2, hd = Dp / 2;
    const fh = b.fh || 3.1, st = b.st || 2;
    const deckY = GY + st * fh + 0.25, parTop = Math.max(deckY + 0.5, GY + b.h);
    const painted = b.v ? !!b.v.painted : grammarOf(P, b) === "victorian";
    const seed = seedOf(b), deck = deckOf(b);
    const mansard = b.roof === "mansard";
    facade(b.wall, b.glass, M_ROW, fh, 2.3, st * fh); bSeed = seed;
    // the door is in the middle bay (DOOR_MID): that is where the facade
    // kit cuts it (FACADE CELLS)
    const hasDoor = !b.shop;
    walls(0, 0, hw, hd, FOOT, mansard ? deckY : parTop, function (k) {
      bFl = painted ? F_SPEC : 0;
      if (k === 0) { bFl |= F_DOOR; bDoor = DOOR_MID; if (b.shop) bFl |= F_SHOP; }
      else if (k === 1 || k === 3) bFl |= F_BLANK;
    });
    let top;
    if (mansard) {
      // the mansard storey: slate slopes, dormers front and back
      top = mansardRoof(0, 0, hw, hd, deckY, seed, b.slate || (b.v && b.v.slate) || 0x4b4d55, false);
    } else {
      parapet(0, 0, hw, hd, deckY, parTop, 0.22, b.wall, deck);
      top = parTop;
    }
    // A BAY WINDOW: a two-storey box standing out of the front, its own
    // windows painted on it. Massing, so the far tile has it too.
    const bayW = b.v && b.v.bayWin ? Math.min(2.8, Wd * 0.42) : 0;
    let bayX = 0;
    if (bayW > 1.4) {
      const pj = 0.75, yb = GY + 0.55, yt = GY + Math.min(st, 2) * fh - 0.15;
      bayX = (hq(b.x, b.z, 679) < 0.5 ? -1 : 1) * (hw - bayW / 2 - 0.35);
      facade(b.wall, b.glass, M_ROW, fh, bayW, st * fh); bSeed = seed;
      walls(bayX, hd + pj / 2, bayW / 2, pj / 2, yb, yt, function (k) { bFl = painted ? F_SPEC : 0; if (k === 2) return false; });
      plain(b.v.trim != null ? b.v.trim : shade(b.wall, 0.8));
      topQuad(bayX, hd + pj / 2, bayW / 2, pj / 2, yt);
      quad(bayX - bayW / 2, yb, hd, bayX + bayW / 2, yb, hd, bayX + bayW / 2, yb, hd + pj, bayX - bayW / 2, yb, hd + pj, 0, -1, 0, 0, 0, bayW, pj);
    }
    rf.bayW = bayW; rf.bayX = bayX; rf.bayTop = Math.min(st, 2) * fh;
    // (?cfg_METRO_ROW_YARDS=0 leaves the yards out: how the phone cost of a terrace yard is measured)
    // (its own run of the tile's index buffer: a house made real and cut out
    // of the tile, city/metro_walkin.js, keeps its yard, fences and wing)
    if (b.yd > 3 && !(CBZ.CONFIG && CBZ.CONFIG.METRO_ROW_YARDS === false)) {
      YARD_RUN = [ni, COLS ? COLS.length : 0];
      rowYard(b, rf, hw, hd, st, fh, seed);
      YARD_RUN.push(ni, COLS ? COLS.length : 0);
    }
    // a chimney stack on the party line, near the front and near the back of a deep one
    if (hq(b.x, b.z, 341) < 0.62) {
      const px = (hq(b.x, b.z, 342) < 0.5 ? -1 : 1) * (hw - 0.4), z0 = (hq(b.x, b.z, 343) - 0.2) * hd * 0.6, y1 = top + (mansard ? 0.9 : 1.2), brick = shade(b.v && b.v.painted ? 0x8a4a3a : b.wall, 0.8);
      for (const pz of hd > 5 ? [z0, z0 - hd * 0.8] : [z0]) {
        plain(brick, M_BRICK, F_BLANK); box(px, pz, 0.3, 0.55, deckY - 0.2, y1);
        if (FAR) continue;
        plain(0x9a958a); box(px, pz, 0.36, 0.61, y1, y1 + 0.1);
        plain(0xa0563c); for (const q of [-0.32, 0, 0.32]) box(px, pz + q, 0.09, 0.09, y1 + 0.1, y1 + 0.46);
      }
    }
    if (FAR) { frame(0, 0, 0); rowCollider(b, rf, top); return top; }
    // cornice along the front (skip if the facade kit draws its own cornice)
    const kg = kitGrammar(P, b);
    if (!(kg && KIT_CORNICE[kg])) {
      const cy = mansard ? deckY + 0.1 : parTop;
      const cd = b.v && b.v.cornice ? b.v.cornice + 0.1 : 0.38;
      plain(b.v && b.v.trim != null ? b.v.trim : painted ? 0xe6e2d8 : shade(b.wall, 0.72));
      quad(-hw, cy - 0.5, hd + cd, hw, cy - 0.5, hd + cd, hw, cy, hd + cd, -hw, cy, hd + cd, 0, 0, 1, 0, 0, Wd, 0.5);
      quad(-hw, cy - 0.5, hd, hw, cy - 0.5, hd, hw, cy - 0.5, hd + cd, -hw, cy - 0.5, hd + cd, 0, -1, 0, 0, 0, Wd, cd);
      quad(-hw, cy, hd, hw, cy, hd, hw, cy, hd + cd, -hw, cy, hd + cd, 0, 1, 0, 0, 0, Wd, cd);
    }
    // stoop to the door, or an awning over the corner shop
    if (hasDoor) {
      plain(0x9a958a);
      box(0, hd + 0.4, 0.8, 0.4, FOOT, GY + 0.55);                       // the landing at the door
      for (let i = 1; i <= 3; i++) box(0, hd + 0.8 + (i - 0.5) * 0.3, 0.8, 0.15, FOOT, GY + 0.55 - i * 0.18);
      plain(shade(b.wall, 0.86));
      for (const sg of [-1, 1]) {
        box(sg * 0.9, hd + 0.4, 0.1, 0.4, FOOT, GY + 1.25);             // cheek walls with the rail height
        box(sg * 0.9, hd + 1.25, 0.1, 0.45, FOOT, GY + 0.75);
      }
      // the stoop is solid: landing and treads are low enough to step onto,
      // the cheek walls are walls
      if (COLS) {
        const c = Math.cos(rot), s = Math.sin(rot);
        const sc = function (lx0, lx1, lz0, lz1, y1) {
          const mx = (lx0 + lx1) / 2, mz = (lz0 + lz1) / 2;
          oriented(b.x + mx * c + mz * s, b.z - mx * s + mz * c, (lx1 - lx0) / 2, (lz1 - lz0) / 2, rot, tY, tY + y1);
        };
        sc(-0.8, 0.8, hd, hd + 0.8, GY + 0.55);
        for (let i = 1; i <= 3; i++) sc(-0.8, 0.8, hd + 0.5 + i * 0.3, hd + 0.8 + i * 0.3, GY + 0.55 - i * 0.18);
        for (const sg of [-1, 1]) {
          sc(sg * 0.9 - 0.1, sg * 0.9 + 0.1, hd, hd + 0.8, GY + 1.25);
          sc(sg * 0.9 - 0.1, sg * 0.9 + 0.1, hd + 0.8, hd + 1.7, GY + 0.75);
        }
      }
    } else {
      awning(0, 0, 0, hw, hd, GY + 2.95, AWNINGS[(hq(b.x, b.z, 813) * AWNINGS.length) | 0]);
    }
    frame(0, 0, 0);
    rowCollider(b, rf, top);
    return top;
  }

  /* THE YARD BEHIND A TERRACE HOUSE (metroplan.js rowBlock: `yd` is the
     strip from the back wall to the service alley's edge). What a real
     rowhouse block has back there, built, not painted:
       * a BACK EXTENSION on about half of them: the two-storey kitchen wing
         against the party line, windows and a door to the yard (massing,
         so the far tile keeps the comb of wings seen from the air);
       * the PARTY FENCE on the line to the neighbour (board fence or a
         brick yard wall, by house), from the back wall or the wing to the
         alley; the last house of a run also closes its far side;
       * on the alley: a GARAGE (a third of them; a real opening with the
         door set back in it) or the rear fence with its GATE.
     Local frame: the front is +z, the back wall at -hd, the alley edge at
     -hd - yd. One collider per fence run, wing and garage. Near tile only,
     bar the wing. */
  function rowYard(b, rf, hw, hd, st, fh, seed) {
    const yd = b.yd, zB = -hd, zA = -hd - yd;
    const c = Math.cos(rf.rot), s = Math.sin(rf.rot);
    const alongX = b.face === "s" || b.face === "n";
    const low = (alongX ? c : -s) > 0 ? -1 : 1;           // local x sign of the run's low end
    const W = function (lx, lz) { return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; };
    const col = function (lx0, lx1, lz0, lz1, y1) {
      const p = W((lx0 + lx1) / 2, (lz0 + lz1) / 2);
      oriented(p[0], p[1], Math.abs(lx1 - lx0) / 2, Math.abs(lz1 - lz0) / 2, rf.rot, 0, y1);
    };
    // the back extension: on the low side, so it never meets the next
    // house's party fence
    let wingD = 0;
    if (st >= 2 && yd >= 12 && rf.Wd >= 4.6 && hq(b.x, b.z, 911) < 0.55) {
      wingD = Math.min(5.5, yd - 8);
      const ww = Math.min(4, Math.max(2.8, rf.Wd * 0.55)), wst = Math.min(st, 2);
      const wx = low * (hw - ww / 2), wz = zB - wingD / 2, wTop = GY + wst * fh;
      facade(b.wall, b.glass, M_ROW, fh, 2.3, wst * fh); bSeed = seed;
      walls(wx, wz, ww / 2, wingD / 2, FOOT, wTop + 0.35, function (k) {
        bFl = 0;
        if (k === 0) return false;                         // against the back wall
        // the party side is blank; the yard side has the kitchen door
        const party = low < 0 ? 3 : 1;
        if (k === party) bFl = F_BLANK;
        else if (k === 4 - party) { bFl = F_DOOR; bDoor = 0; }
      });
      plain(deckOf(b), M_DECK);
      topQuad(wx, wz, ww / 2, wingD / 2, wTop + 0.35);
      col(wx - ww / 2, wx + ww / 2, zB - wingD, zB, wTop + 0.35);
    }
    const brickWall = hq(b.x, b.z, 912) < 0.4, garage = rf.Wd >= 4.8 && hq(b.x, b.z, 914) < 0.33, gD = 5.6, gH = 2.75;
    if (FAR) {
      // (its garage on the alley is seen over the roofs: one body and its felt)
      if (garage) { plain(brickWall ? shade(b.wall, 0.82) : 0x8d8578, M_BRICK, F_BLANK); walls(0, zA + gD / 2, hw - 0.03, gD / 2, FOOT, GY + gH + 0.12); plain(0x3a3836, M_DECK); topQuad(0, zA + gD / 2, hw - 0.03, gD / 2, GY + gH + 0.12); }
      return;
    }
    const fenceHex = brickWall ? shade(b.wall, 0.78) : [0x6e5a44, 0x7c7468, 0x5a4a3a][(hq(b.x, b.z, 913) * 3) | 0];
    const fH = brickWall ? 1.65 : 1.8, fT = brickWall ? 0.11 : 0.04;
    const fenceBrush = function () { if (brickWall) plain(fenceHex, M_BRICK, F_BLANK); else plain(fenceHex, M_BARN); };
    const fenceTop = function (x0, x1, z0, z1) {          // brick coping / timber cap rail
      if (brickWall) { plain(0x9a958a); box((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) / 2 + 0.03, Math.abs(z1 - z0) / 2 + 0.03, GY + fH, GY + fH + 0.07); }
    };
    // garage or gate on the alley
    let zFenceEnd = zA;
    if (garage) {
      const gw = hw - 0.03, t = 0.22, dW = Math.min(2.6, rf.Wd - 1.4), dH = 2.2, gz0 = zA, gz1 = zA + gD;
      const gHex = brickWall ? shade(b.wall, 0.82) : 0x8d8578;
      // the body behind the door line, then the front wall round the opening
      plain(gHex, M_BRICK, F_BLANK);
      box(0, (gz0 + t + gz1) / 2, gw, (gz1 - gz0 - t) / 2, FOOT, GY + gH);
      const jw = (2 * gw - dW) / 2;
      box(-gw + jw / 2, gz0 + t / 2, jw / 2, t / 2, FOOT, GY + gH);
      box(gw - jw / 2, gz0 + t / 2, jw / 2, t / 2, FOOT, GY + gH);
      box(0, gz0 + t / 2, dW / 2, t / 2, GY + dH, GY + gH);
      // the roll-up door, set back in the opening
      plain([0x5d6266, 0x7b3a2c, 0x3f4a3e, 0xb9b3a6][(hq(b.x, b.z, 915) * 4) | 0], M_METAL, F_BLANK);
      quad(dW / 2, FOOT, gz0 + t - 0.005, -dW / 2, FOOT, gz0 + t - 0.005, -dW / 2, GY + dH, gz0 + t - 0.005, dW / 2, GY + dH, gz0 + t - 0.005, 0, 0, -1, 0, 0, dW, dH);
      // a felt roof with a lip
      plain(0x3a3836, M_DECK);
      box(0, (gz0 + gz1) / 2 - 0.1, gw + 0.05, gD / 2 + 0.15, GY + gH, GY + gH + 0.12);
      col(-gw, gw, gz0, gz1, GY + gH + 0.12);
      zFenceEnd = gz1;
    } else {
      // the rear fence with its gate (the gate on the side away from the wing)
      const gx = -low * (hw - 1.0), gw2 = 0.5;
      const xa = -hw, xb = gx - gw2, xc = gx + gw2, xd = hw;
      fenceBrush();
      if (xb - xa > 0.1) box((xa + xb) / 2, zA + fT, (xb - xa) / 2, fT, FOOT, GY + fH);
      if (xd - xc > 0.1) box((xc + xd) / 2, zA + fT, (xd - xc) / 2, fT, FOOT, GY + fH);
      fenceTop(xa, xb, zA, zA + 2 * fT); fenceTop(xc, xd, zA, zA + 2 * fT);
      // the gate leaf: boards in a frame, a hand's width clear of the posts
      plain(0x5a4632, M_BARN);
      box(gx, zA + fT, gw2 - 0.03, 0.03, GY + 0.08, GY + 1.7);
      col(-hw, hw, zA, zA + 2 * fT, GY + fH);
    }
    // party fences, from the house (or its wing) to the alley (or the garage)
    const zF0 = zB - (wingD > 0 ? wingD : 0), zF1 = zFenceEnd + (garage ? 0 : 2 * fT);
    const fence = function (lx, z0) {
      if (z0 - zF1 < 0.5) return;
      fenceBrush();
      box(lx, (z0 + zF1) / 2, fT, (z0 - zF1) / 2, FOOT, GY + fH);
      fenceTop(lx - fT, lx + fT, zF1, z0);
      col(lx - fT, lx + fT, zF1, z0, GY + fH);
    };
    fence(low * (hw - fT), zF0);
    if (b.ye) fence(-low * (hw - fT), zB);
  }

  /* A HOUSE'S PARTS, from its plan record: the garage wing inside the
     footprint (width gW, on side gs of local x), the body beside it (centre
     bx, half width bhw), and the drive metro_ground.js lays to it (offset
     driveOff along local x, width driveW: that file's own rule and hash,
     salt 71, repeated here because the garage has to stand where the drive
     leads). city/house_metro.js builds the real house from the same numbers. */
  function driveHash(x, z) {
    let h = (Math.round(x * 8) * 374761393 + Math.round(z * 8) * 668265263 + 71 * 2246822519) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function houseParts(b) {
    const Wd = b.w;
    // a double garage where the body beside it is still a house's width, a
    // single one on a narrower front, none (the drive is the parking) under that
    const gW = !b.garage ? 0 : Wd >= 15.4 ? 6.0 : Wd >= 12.2 ? 3.6 : 0;
    const gs = driveHash(b.x, b.z) < 0.5 ? -1 : 1;
    const driveW = b.garage ? 5.4 : 3.2;
    return { gW: gW, gs: gs, bx: -gs * gW / 2, bhw: (Wd - gW) / 2, driveW: driveW,
      driveOff: b.drive ? gs * Math.max(0, Wd / 2 - driveW / 2 - 1.2) : 0 };
  }
  /* ONE HOUSE, TWO LEVELS OF DETAIL. A suburb house used to be described
     twice: here (a painted box with a gable) and again by the real house
     (city/house_metro.js: a shell in some grammar picked off the district),
     and the two disagreed on the roof, the colours and the windows, so a
     house changed shape as you walked up to it. houseSpec is the house,
     once: its body and garage wing, storeys, wall / trim / roof colours, the
     roof's form, pitch, eave and the height it springs from, the bays its
     windows stand in and their size, the door (the middle bay of the front),
     its colour, the shutters, the chimney, the hood over the door. The tile
     below draws it in paint; the real house (house_metro.js's "metrohouse"
     grammar on a buildings.js shell, house_yard.js's garage) builds the same
     numbers in boxes. Everything is in the record's own frame: +z is the
     street, x along it, y up from the house's floor (y = 0 is the real
     shell's ground, the tile draws on the same zero). Pure: plan + hashes. */
  const HOUSE_FH = 3.2, HOUSE_BAY = 3.0, HOUSE_PITCH_G = 0.55;
  function hBays(len) { return Math.max(1, Math.round(len / HOUSE_BAY)); }
  function hOddBays(len) { let n = hBays(len); if (!(n & 1)) n += len / HOUSE_BAY > n ? 1 : -1; return Math.max(1, n); }
  function hex3(r, g, b) { return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255); }
  const SPEC = new WeakMap();
  function houseSpecOf(P, b) {
    let s = SPEC.get(b);
    if (s) return s;
    const rot = +b.rot || 0, co = Math.cos(rot), si = Math.sin(rot);
    const gr = grammarOf(P, b);
    const hm = b.v && b.v.houseMode;
    const mode = hm ? hm : gr === "spanish" ? "stucco" : "wood";
    const M = mode === "stucco" ? M_STUCCO : mode === "brick" ? M_BRICK : M_HOUSE;
    const seed = seedOf(b);
    const HP = houseParts(b);
    const st = Math.max(1, Math.min(3, Math.round(b.st > 0 ? b.st : 1)));
    const hd = b.d / 2, bx = HP.bx, bhw = HP.bhw, rTop = st * HOUSE_FH;
    const px = b.x + bx * co, pz = b.z - bx * si;             // the body's centre, world
    // the real shell's parapet (buildings.js: its position hash on the body
    // centre), so the roof springs where the parapet is buried in it
    const pp = 0.55 + (Math.abs(Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453) % 1) * 0.5;
    const kind = b.roof === "hip" ? "hip" : "gable";
    const pitch = mode === "stucco" ? 0.42 : kind === "hip" ? 0.5 : 0.62, eave = 0.5;
    const cop = rTop + pp + 0.12;
    const base = Math.max(rTop + 0.05, Math.min(rTop + pp - 0.005, cop - pitch * Math.max(0, eave - 0.14)));
    const alongX = bhw >= hd;
    const ridge = base + (alongX ? hd : bhw) * pitch;
    const wall = b.wall != null ? b.wall : 0xcfc8b8;
    const trim = b.v && b.v.trim != null && mode !== "stucco" ? b.v.trim : mode === "stucco" ? shade(wall, 0.85) : 0xdcd8ce;
    const shutters = mode === "wood" && (gr === "victorian" || (!!b.v && hq(b.x, b.z, 644) < 0.45));
    const vW = (b.v && b.v.vW) | 0;
    // the window in its bay cell (MF_MAIN's PUNCHED branch, house / brick / stucco)
    let lo = [0.3, 0.3], hi = [0.7, 0.8];
    if (M === M_BRICK) { lo = [0.31, 0.27]; hi = [0.69, 0.83]; }
    let hx = (hi[0] - lo[0]) / 2;
    if (vW === 1) hx *= 0.72; else if (vW === 2) hx = Math.min(hx * 1.32, 0.44); else if (vW === 3) hx = Math.min(hx * 1.22, 0.42);
    // the door's colour: the shader's own pick for the front face (seed, 17, face)
    const fnx = si, fnz = co, qx = n8(fnx), qz = n8(fnz), L = Math.hypot(qx, qz) || 1;
    const faceId = Math.floor((((Math.atan2(qz / L, qx / L) * 0.63662 + 4.5) % 4) + 4) % 4);
    const dh = mfHjs(seed, 17, faceId);
    let door = dh < 0.25 ? hex3(0.14, 0.25, 0.18) : dh < 0.5 ? hex3(0.35, 0.11, 0.11) : dh < 0.75 ? hex3(0.11, 0.16, 0.27) : hex3(0.42, 0.29, 0.19);
    if (M === M_HOUSE && dh > 0.6) door = hex3(0.86, 0.85, 0.8);
    const sh = mfHjs(seed, 5, 1);
    const shut = sh < 0.25 ? hex3(0.12, 0.2, 0.14) : sh < 0.5 ? hex3(0.08, 0.08, 0.09) : sh < 0.75 ? hex3(0.2, 0.12, 0.09) : hex3(0.12, 0.16, 0.24);
    const front = hOddBays(2 * bhw), side = hBays(2 * hd);
    let garage = null;
    if (HP.gW > 0) {
      const gd = Math.min(6.6, b.d - 0.5), gf = hd - 0.3;
      garage = { cx: HP.gs * (b.w / 2 - HP.gW / 2), hw: HP.gW / 2, z0: gf - gd, z1: gf, h: 2.9, kind: hq(b.x, b.z, 0x7d4) < 0.6 ? "gable" : "hip",
        pitch: HOUSE_PITCH_G, eave: 0.35, doors: HP.gW > 5 ? (hq(b.x, b.z, 0x7d2) < 0.5 ? 1 : 2) : 1 };
    }
    const chim = hq(b.x, b.z, 591) < 0.45 ? { x: bx + (hq(b.x, b.z, 592) < 0.5 ? -1 : 1) * (bhw - 0.7), z: -hd * 0.25, hw: 0.5, y0: base - 1.0, y1: ridge + 0.9 } : null;
    // some of the boarded and the brick ones have a porch, half their front or all of it, for a hood
    const pq = hq(b.x, b.z, 594), porch = mode !== "stucco" && bhw > 2.4 && pq < 0.42 ? { w: Math.max(3.8, Math.min(2 * bhw - 0.4, pq < 0.2 ? 2 * bhw : bhw * 1.1)), d: 1.9, y: 2.86, porch: true } : null;
    s = {
      x: b.x, z: b.z, rot: rot, w: b.w, d: b.d, st: st, fh: HOUSE_FH, mode: mode, seed: seed,
      wall: wall, trim: trim, roof: b.roofCol || 0x444040, glass: b.glass || 0x2b3238, door: door, shutters: shutters ? shut : null, arch: mode === "stucco",
      body: { cx: bx, hw: bhw, hd: hd }, px: px, pz: pz, pp: pp, rTop: rTop,
      kind: kind, pitch: pitch, eave: eave, rake: 0.3, base: base, ridge: ridge, alongX: alongX,
      bays: [front, side, front, side], win: { lo: lo[1], hi: hi[1], hx: hx, paired: vW === 3 },
      doorW: 1.1, doorH: 2.25, hood: porch || { w: 2.4, d: 1.3, y: 2.6 },
      chimney: chim, garage: garage, gs: HP.gs, driveOff: HP.driveOff, driveW: HP.driveW,
    };
    if (porch) s.posts = porch.w > 6 ? [-porch.w / 2 + 0.11, -1.35, 1.35, porch.w / 2 - 0.11] : [-porch.w / 2 + 0.11, porch.w / 2 - 0.11];
    SPEC.set(b, s);
    return s;
  }
  function houseSpec(P, i) { const b = P && P.bldgs && P.bldgs[i]; return b && b.type === "house" ? houseSpecOf(P, vbOf(P, i)) : null; }
  /* THE SOLIDS A REAL SHELL IS KNOWN BY (b.over: tools/lib/far-over.mjs says how one is written), over a body already drawn. */
  function overs(b, list, wall, roof) {
    frame(b.x, b.z, 0);
    for (const s of list || b.over) {
      plain(s[0] === -1 ? wall : s[0] === -2 ? roof : s[0]);
      if (s.length === 8) {
        const n = 8, x = s[1], z = s[2], r = s[3], R = s[5], y0 = s[4], y1 = s[6];
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2, c = (i + 1) / n * Math.PI * 2, m = (a + c) / 2, ca = Math.cos(a), sa = Math.sin(a), cc = Math.cos(c), sc = Math.sin(c);
          quad(x + ca * r, y0, z + sa * r, x + cc * r, y0, z + sc * r, x + cc * R, y1, z + sc * R, x + ca * R, y1, z + sa * R, Math.cos(m), (r - R) / Math.max(0.1, y1 - y0), Math.sin(m), 0, 0, 1, y1 - y0);
          if (R > 0.1) tri(x, y1, z, x + ca * R, y1, z + sa * R, x + cc * R, y1, z + sc * R, 0, 1, 0, 0, 0, 1, 0, 0, 1);
        }
        continue;
      }
      const x0 = s[1], x1 = s[2], z0 = s[3], z1 = s[4], y0 = s[5], y1 = s[6], f = s.length > 7, X0 = f ? s[7] : x0, X1 = f ? s[8] : x1, Z0 = f ? s[9] : z0, Z1 = f ? s[10] : z1, h = y1 - y0;
      const end = s.length === 12, along = end && X1 - X0 < (x1 - x0) * 0.2;      // (a gable: its ends are wall, along z or along x)
      if (along) plain(s[11]);
      quad(x0, y0, z0, x1, y0, z0, X1, y1, Z0, X0, y1, Z0, 0, (Z0 - z0) / h, -1, 0, 0, x1 - x0, h);
      quad(x0, y0, z1, x1, y0, z1, X1, y1, Z1, X0, y1, Z1, 0, (z1 - Z1) / h, 1, 0, 0, x1 - x0, h);
      if (end) plain(s[along ? 0 : 11]);
      quad(x0, y0, z0, x0, y0, z1, X0, y1, Z1, X0, y1, Z0, -1, (X0 - x0) / h, 0, 0, 0, z1 - z0, h);
      quad(x1, y0, z0, x1, y0, z1, X1, y1, Z1, X1, y1, Z0, 1, (x1 - X1) / h, 0, 0, 0, z1 - z0, h);
      if (end) plain(s[0]);
      if (X1 - X0 > 0.1 && Z1 - Z0 > 0.1) quad(X0, y1, Z0, X1, y1, Z0, X1, y1, Z1, X0, y1, Z1, 0, 1, 0, 0, 0, X1 - X0, Z1 - Z0);
      if (y0 > 2.4) quad(x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1, 0, -1, 0, 0, 0, x1 - x0, z1 - z0);      // (an eave, a balcony: one sees it from below)
    }
    frame(0, 0, 0);
  }
  function house(P, b) {
    try { const top = houseDraw(P, b); townLot(b, houseSpecOf(P, b)); return top; } finally { VOFF = GY; }
  }
  /* A town house's lot: its garage, drive, street line and trees stand beside its copy as they stand beside it (city/house_yard.js HL.far;
     nothing for a house that no town laid out). The roof is the biggest slope that is written down for the house, or the rule's. */
  function townLot(b, S) {
    const HL = CBZ.houseLot; if (!b.uniform || !HL || !HL.far) return;
    let roof = S.roof, wall = S.wall, big = 18, sloped = !b.over;
    if (b.paint) { wall = b.paint[0]; sloped = b.paint[1] >= 0; roof = b.paint[1]; }
    else for (const s of b.over || []) if (s.length > 8 && s[6] - s[5] > 0.8) {      // (a slope may be written as a leaf: a foot of no depth)
      const a = (Math.max(s[2], s[8]) - Math.min(s[1], s[7])) * (Math.max(s[4], s[10]) - Math.min(s[3], s[9]));
      if (a > big) { big = a; roof = s[0]; sloped = true; }
    }
    const L = HL.far(b.x, b.z, !sloped); if (!L) return;
    VOFF = GY; overs(b, L, wall, roof);
  }
  // the copy of a real house: its body to the top of its walls, then what stands out of it
  function houseOver(b, S) {
    const mode = S.mode === "stucco" ? M_STUCCO : S.mode === "brick" ? M_BRICK : M_HOUSE, top = b.h + b.v.par, flX = S.arch ? F_ARCH : (S.shutters != null ? F_SPEC : 0);
    frame(b.x, b.z, 0); VOFF = 0;
    // (b.paint: the facade's own colours, one above the other: tools/lib/far-over.mjs)
    for (let q = b.paint || [0, 0, S.wall, top], i = 2, y0 = FOOT; i < q.length; i += 2) {
      facade(q[i], b.real ? b.glass : S.glass, mode, b.fh || S.fh, HOUSE_BAY, b.h); bSeed = S.seed; bFl = flX;
      walls(0, 0, b.w / 2, b.d / 2, y0, q[i + 1], function (k) { bFl = flX; if (k === 0) { bFl |= F_DOOR; bDoor = DOOR_MID; } if (b.v.sides && !(bSide = b.v.sides[k])) bFl |= F_BLANK; });
      y0 = q[i + 1];
    }
    if (b.real) parapet(0, 0, b.w / 2, b.d / 2, b.h, top, 0.3, b.paint ? b.paint[b.paint.length - 2] : S.wall, deckOf(b), true, copeOf(b));
    else { plain(S.roof, M_DECK); topQuad(0, 0, b.w / 2, b.d / 2, top); }
    VOFF = GY; overs(b);
    let y = top; for (const s of b.over) y = Math.max(y, s[6]);
    oriented(b.x, b.z, b.w / 2, b.d / 2, 0, 0, y);
    return y;
  }
  function houseDraw(P, b) {
    const S = houseSpecOf(P, b);
    const rot = S.rot;
    if (b.over) return houseOver(b, S);
    frame(b.x, b.z, rot);
    const Wd = b.w, Dp = b.d, hd = S.body.hd;
    const fh = S.fh;
    const mode = S.mode === "stucco" ? M_STUCCO : S.mode === "brick" ? M_BRICK : M_HOUSE;
    const flX = S.arch ? F_ARCH : (S.shutters != null ? F_SPEC : 0);
    const seed = S.seed, roofHex = S.roof, trim = S.trim;
    const bx = S.body.cx, bhw = S.body.hw;
    const yE = S.base;
    VOFF = 0;
    const brush = function () { facade(S.wall, S.glass, mode, fh, HOUSE_BAY, S.st * fh); bSeed = seed; bFl = flX; };
    brush();
    walls(bx, 0, bhw, hd, FOOT, yE, function (k) {
      bFl = flX;
      if (k === 0) { bFl |= F_DOOR; bDoor = DOOR_MID; }
    });
    let ridge;
    if (S.kind === "hip") ridge = hip(bx, 0, bhw, hd, yE, S.pitch, S.eave, roofHex, trim);
    else ridge = gable(bx, 0, bhw, hd, yE, S.pitch, S.eave, S.alongX, roofHex, trim, brush);
    const G = S.garage;
    if (G) {
      // the garage wing house_yard.js builds: set 0.3 m back, its own depth,
      // a gable (or hip) whose end faces the street
      const gzc = (G.z0 + G.z1) / 2, ghd = (G.z1 - G.z0) / 2, gy = GY + G.h;
      facade(S.wall, 0x2b3238, mode, 3.0, G.hw * 2, 3.0); bSeed = seed;
      walls(G.cx, gzc, G.hw, ghd, FOOT, gy, function (k) {
        bFl = k === 0 ? (F_GARAGE | F_BLANK) : F_BLANK;
      });
      if (G.kind === "hip") hip(G.cx, gzc, G.hw, ghd, gy, G.pitch, G.eave, roofHex, trim);
      else gable(G.cx, gzc, G.hw, ghd, gy, G.pitch, G.eave, false, roofHex, trim, function () { plain(S.wall, M_KIT); });
    }
    VOFF = GY;
    if (S.chimney) {
      plain(0x7a4a3a);
      box(S.chimney.x, S.chimney.z, S.chimney.hw, S.chimney.hw, S.chimney.y0, S.chimney.y1);
    }
    // a door hood over the front door (the middle bay), or a porch: the porch from afar too
    const dx = bx, H = S.hood, hw2 = H.w / 2, hy = H.y + 0.15 - H.d * 0.23;      // (hy: the eave of it)
    if (!FAR || H.porch) {
      plain(roofHex, M_SHINGLE);
      quad(dx - hw2, H.y + 0.15, hd, dx + hw2, H.y + 0.15, hd, dx + hw2, hy, hd + H.d, dx - hw2, hy, hd + H.d, 0, 1, 0.2, 0, 0, H.w, H.d + 0.03);
      plain(trim);
      quad(dx - hw2, hy - 0.15, hd, dx + hw2, hy - 0.15, hd, dx + hw2, hy - 0.15, hd + H.d, dx - hw2, hy - 0.15, hd + H.d, 0, -1, 0, 0, 0, H.w, H.d);
      quad(dx - hw2, hy - 0.15, hd + H.d, dx + hw2, hy - 0.15, hd + H.d, dx + hw2, hy, hd + H.d, dx - hw2, hy, hd + H.d, 0, 0, 1, 0, 0, H.w, 0.15);
    }
    if (H.porch) {
      plain(0x8f8c84); box(dx, hd + H.d / 2, hw2, H.d / 2, FOOT, GY + 0.15);
      if (!FAR) { plain(trim); for (const t of S.posts) box(dx + t, hd + H.d - 0.14, 0.07, 0.07, GY + 0.15, hy - 0.1); }
    }
    if (FAR) { frame(0, 0, 0); oriented(b.x, b.z, Wd / 2, Dp / 2, rot, 0, ridge); return ridge; }
    // THE LOT, far: its fence lines, walk and carport (city/house_metro.js
    // reads the lot off the ground and gives them in this frame)
    const MH = CBZ.metroHomes;
    const far = MH && MH.farLot ? MH.farLot(P, bId) : null;
    // house_metro.js lays the lot at GY, the metro lot level. The countryside
    // has no ground solve: its yards lie on the plate, so the lot goes there.
    const CS = CBZ.metroCountryside;
    let dy = 0;
    if (far && CS && CS.plan === P && CBZ.floorAt) { const f = CBZ.floorAt(b.x, b.z); if (isFinite(f)) dy = f - (far.y0 != null ? far.y0 : GY); }
    if (far) for (const q of far) {
      plain(q[6], M_KIT);
      box((q[0] + q[1]) / 2, (q[2] + q[3]) / 2, (q[1] - q[0]) / 2, (q[3] - q[2]) / 2, q[4] + dy, q[5] + dy, q[7]);
    }
    frame(0, 0, 0);
    oriented(b.x, b.z, Wd / 2, Dp / 2, rot, 0, ridge);
    return ridge;
  }

  /* A GRAIN ELEVATOR'S HEADHOUSE (city/metroplan.js grainElevator, the one
     plan every elevator on the map comes from). A steel-clad shaft over the
     silos: blank corrugated cladding on its girts all the way up, the truck
     doors of the drive-through pit at its foot on both ends, the narrower
     head floor on top with its one band of small windows, the bucket leg
     standing up its back, and the enclosed conveyor gallery that runs from
     the shaft out over the silo tops to the far end of the bins. It was a
     shed 48 m tall (one "storey" with a band of clerestory glass at the top
     and loading docks along the foot) in the towns, and a twelve-storey
     office in the metros. About as many quads as the shed's parapet and
     roof plant; one more part of the tile's merged draw. */
  function headhouse(P, b) {
    frame(0, 0, 0);
    const hw = b.w / 2, hd = b.d / 2, H = b.h, yE = GY + H, seed = seedOf(b), deck = deckOf(b);
    const alongX = hw >= hd;                         // the long side runs across the silo rows
    const ends = alongX ? [1, 3] : [0, 2];           // the short faces: the drive-through pit
    const BASE = 6;
    // the foot: blank cladding, the truck doors in both short faces
    facade(b.wall, b.glass, M_METAL, BASE, 4.6, 4.5); bSeed = seed;
    walls(b.x, b.z, hw, hd, FOOT, GY + BASE, function (k) { const e = ends.indexOf(k) >= 0; bFl = e ? F_DOCK | F_DOOR : F_BLANK; if (e) bDoor = 0; });
    // the shaft: girts and corrugation, no windows
    facade(b.wall, b.glass, M_METAL, H, 4.5, H); bSeed = seed; bFl = F_BLANK;
    walls(b.x, b.z, hw, hd, GY + BASE, yE + 0.5);
    parapet(b.x, b.z, hw, hd, yE, yE + 0.5, 0.25, b.wall, deck);
    // the head floor: set in from the long faces, its window band under the eave
    const thw = alongX ? hw - 3 : hw - 1.2, thd = alongX ? hd - 1.2 : hd - 3, yT = yE + 6.5;
    if (thw > 1 && thd > 1) {
      facade(shade(b.wall, 1.05), b.glass, M_METAL, 6.5, 2.2, 6.5); bSeed = seed;
      walls(b.x, b.z, thw, thd, yE, yT);
      plain(shade(b.wall, 0.82), M_METALROOF); topQuad(b.x, b.z, thw + 0.3, thd + 0.3, yT);
    }
    // the bucket leg: a cased shaft up the back face, past the eave into the head
    {
      const back = alongX ? { x: b.x, z: b.z - hd - 0.8 } : { x: b.x - hw - 0.8, z: b.z };
      facade(shade(b.wall, 0.9), 0, M_METAL, H, 1.6, H); bSeed = seed; bFl = F_BLANK;
      walls(back.x, back.z, alongX ? 1.1 : 0.8, alongX ? 0.8 : 1.1, FOOT, yE + 3.5);
      plain(shade(b.wall, 0.8)); topQuad(back.x, back.z, alongX ? 1.1 : 0.8, alongX ? 0.8 : 1.1, yE + 3.5);
    }
    // the gallery over the bins
    const g = b.gallery;
    if (g && isFinite(g.x) && isFinite(g.z)) {
      const dx = g.x - b.x, dz = g.z - b.z, y0 = GY + g.y - 0.6, y1 = y0 + 2.8;
      facade(shade(b.wall, 0.95), b.glass, M_METAL, 2.8, 3.0, 2.8); bSeed = seed; bFl = F_BLANK;
      if (Math.abs(dx) >= Math.abs(dz)) {
        const x0 = b.x + Math.sign(dx) * (hw - 0.2), x1 = g.x - Math.sign(dx) * 4.5;
        if (Math.abs(x1 - x0) > 2) walls((x0 + x1) / 2, g.z, Math.abs(x1 - x0) / 2, 1.5, y0, y1);
        plain(shade(b.wall, 0.8), M_METALROOF); topQuad((x0 + x1) / 2, g.z, Math.abs(x1 - x0) / 2, 1.6, y1);
      } else {
        const z0 = b.z + Math.sign(dz) * (hd - 0.2), z1 = g.z - Math.sign(dz) * 4.5;
        if (Math.abs(z1 - z0) > 2) walls(g.x, (z0 + z1) / 2, 1.5, Math.abs(z1 - z0) / 2, y0, y1);
        plain(shade(b.wall, 0.8), M_METALROOF); topQuad(g.x, (z0 + z1) / 2, 1.6, Math.abs(z1 - z0) / 2, y1);
      }
    }
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, yE + 0.5);
    return yT;
  }

  function warehouse(P, b) {
    frame(0, 0, 0);
    const hw = b.w / 2, hd = b.d / 2, hgt = b.h, brick = b.style === "brick";
    const seed = seedOf(b), deck = deckOf(b);
    const fh = brick ? hgt / Math.max(1, Math.round(hgt / 4.4)) : hgt;
    const mode = brick ? M_BRICK : M_METAL, bay = brick ? 3.4 : 6.0;
    const yE = GY + hgt;
    const brush = function () { facade(b.wall, b.glass, mode, fh, bay, hgt); bSeed = seed; };
    brush();
    const saw = b.roof === "saw";
    // the street face: loading docks (roller doors) AND a personnel door; a
    // brick shed has its goods doors on a flank instead
    walls(b.x, b.z, hw, hd, FOOT, saw ? yE : yE + 0.6, function (k) {
      bFl = k === 0 ? (brick ? F_DOOR : F_DOCK | F_DOOR) : (brick && k === 2 ? F_GARAGE : 0);
      if (k === 0) bDoor = DOOR_MID;
    });
    let top = yE + 0.6;
    if (saw) {
      const n = Math.max(2, Math.round(b.w / 9)), dx = b.w / n, rise = 2.8;
      for (let i = 0; i < n; i++) {
        const x0 = b.x - hw + i * dx, x1 = x0 + dx;
        plain(shade(b.wall, 0.95), M_METALROOF);
        quad(x0, yE, b.z - hd, x0, yE, b.z + hd, x1, yE + rise, b.z + hd, x1, yE + rise, b.z - hd, -0.4, 1, 0, 0, 0, b.d, Math.hypot(dx, rise));
        plain(0x3a4a55, M_GLASSROOF);
        quad(x1, yE, b.z + hd, x1, yE, b.z - hd, x1, yE + rise, b.z - hd, x1, yE + rise, b.z + hd, 1, 0, 0, 0, 0, b.d, rise);
        brush();
        for (let s = -1; s <= 1; s += 2) {
          const bays = baysFor(b.w); bBays = bays;
          const zf = b.z + s * hd;
          // u runs left-to-right from outside: +Z face left is -X, -Z face left is +X
          const ua = s > 0 ? (x0 - (b.x - hw)) / b.w * bays : ((b.x + hw) - x0) / b.w * bays;
          const ub = s > 0 ? (x1 - (b.x - hw)) / b.w * bays : ((b.x + hw) - x1) / b.w * bays;
          tri(x0, yE, zf, x1, yE, zf, x1, yE + rise, zf, 0, 0, s, ua, hgt, ub, hgt, ub, hgt + rise);
        }
      }
      top = yE + rise;
    } else {
      parapet(b.x, b.z, hw, hd, yE, yE + 0.6, 0.25, b.wall, deck);
      roofPlant(b, b.x, b.z, hw - 1, hd - 1, yE, "ware");
    }
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, top);
    return top;
  }

  function tank(P, b) {
    frame(0, 0, 0);
    const r = Math.min(b.w, b.d) / 2 - (b.type === "tank" ? 0.3 : 0), seg = b.type === "silo" ? 14 : 18;
    const perim = 2 * Math.PI * r;
    const v = b.v || {};
    // a brick stack, a concrete grain silo, or a steel tank
    facade(b.wall, 0, v.stack ? M_BRICK : v.silo ? M_CONCRETE : M_METAL, 3, perim / seg, 0); bFl = F_BLANK; bSeed = seedOf(b); bBays = seg;
    const y1 = GY + b.h;
    cylinder(b.x, b.z, r, FOOT, y1, seg);
    let top;
    if (v.stack) {
      // the stack's cap: a corbelled band, open at the top
      plain(shade(b.wall, 0.6));
      cylinder(b.x, b.z, r + 0.25, y1 - 1.2, y1, seg);
      dome(b.x, b.z, r + 0.25, y1, 0.02, seg);
      top = y1;
    } else if (v.silo) {
      plain(shade(b.wall, 1.04));
      dome(b.x, b.z, r, y1, r * 0.12, seg);
      top = y1 + r * 0.12;
    } else {
      plain(shade(b.wall, 1.06));
      dome(b.x, b.z, r, y1, b.type === "silo" ? r * 0.9 : r * 0.28, seg);
      top = y1 + (b.type === "silo" ? r * 0.9 : r * 0.28);
    }
    aabb(b.x - r, b.x + r, b.z - r, b.z + r, 0, top);
    return top;
  }

  function strip(P, b) {
    const face = b.face && FACE_ROT[b.face] != null ? b.face : "s";
    const rot = FACE_ROT[face], ns = face === "n" || face === "s";
    frame(b.x, b.z, rot);
    const Wd = ns ? b.w : b.d, Dp = ns ? b.d : b.w, hw = Wd / 2, hd = Dp / 2;
    const seed = seedOf(b), deck = deckOf(b), fh = b.fh || 6, y1 = GY + b.h;
    facade(b.wall, b.glass, M_STRIP, fh, 3.2, b.h); bSeed = seed;
    walls(0, 0, hw, hd, FOOT, y1 + 1.2, function (k) { bFl = k === 0 ? F_SHOP | F_DOOR : 0; if (k === 0) bDoor = DOOR_MID; });
    parapet(0, 0, hw, hd, y1, y1 + 1.1, 0.25, b.wall, deck);
    roofPlant(b, 0, 0, hw - 2, hd - 2, y1, "strip");
    frame(0, 0, 0);
    aabb(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2, 0, y1 + 1.2);
    return y1 + 1.2;
  }

  function mall(P, b) {
    frame(0, 0, 0);
    const hw = b.w / 2, hd = b.d / 2, seed = seedOf(b), deck = deckOf(b), fh = b.fh || 6, y1 = GY + b.h;
    const hall = !!b.shop;
    facade(b.wall, b.glass, M_STRIP, fh, hall ? 3.2 : 6.0, b.h); bSeed = seed;
    const dk = doorK(P, b);
    walls(b.x, b.z, hw, hd, FOOT, y1 + 1.2, function (k) {
      bFl = hall && (k === 0 || k === 2) ? F_SHOP : 0;
      if (k === dk) { bFl |= F_DOOR; bDoor = DOOR_MID; }
    });
    parapet(b.x, b.z, hw, hd, y1, y1 + 1.1, 0.3, b.wall, deck);
    roofPlant(b, b.x, b.z, hw - 3, hd - 3, y1, "mall");
    // the canopy over the way in
    if (!FAR) {
      plain(shade(b.wall, 0.75));
      // (between the legs of the portal its near relief stands there: facades/bigbuildings.js)
      box(b.x, b.z + (dk === 0 ? 1 : -1) * (hd + 2.2), 4.3, 2.2, GY + 4.8, GY + 5.14);
    }
    let top = y1 + 1.2;
    if (hall) {
      // the skylight down the hall
      const L = hw * 0.8, hwS = 5, rise = 2.6;
      plain(0x3b4852, M_GLASSROOF);
      for (let s = -1; s <= 1; s += 2) {
        quad(b.x - L, y1, b.z + s * hwS, b.x + L, y1, b.z + s * hwS, b.x + L, y1 + rise, b.z, b.x - L, y1 + rise, b.z, 0, 1, s, 0, 0, 2 * L, Math.hypot(hwS, rise));
      }
      plain(shade(b.wall, 0.9));
      for (let s = -1; s <= 1; s += 2) tri(b.x + s * L, y1, b.z - hwS, b.x + s * L, y1, b.z + hwS, b.x + s * L, y1 + rise, b.z, s, 0, 0, 0, 0, 2 * hwS, 0, hwS, rise);
      top = y1 + rise;
    }
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, top);
    return top;
  }

  /* A MULTI-STOREY CAR PARK (metro sweep, 2026-12): what a downtown block
     that was one surface lot kerb to kerb becomes. Open decks you can read
     as decks: shops along the ground floor's street faces, then on every
     deck the slab edge and its concrete guard band standing 0.5 m proud of
     the dark open slot above it, columns in the slot, the band's ledge and
     soffit closed, a stair and lift core at one corner rising over the
     roof deck, lamp posts on the roof. */
  function ledgeRing(ox, oz, hwO, hdO, hwI, hdI, y, ny) {
    const O = [[-hwO, -hdO], [hwO, -hdO], [hwO, hdO], [-hwO, hdO]], I = [[-hwI, -hdI], [hwI, -hdI], [hwI, hdI], [-hwI, hdI]];
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) & 3;
      quad(ox + O[k][0], y, oz + O[k][1], ox + O[k1][0], y, oz + O[k1][1], ox + I[k1][0], y, oz + I[k1][1], ox + I[k][0], y, oz + I[k][1], 0, ny, 0, 0, 0, 1, 1);
    }
  }
  function garage(P, b, mask) {
    frame(0, 0, 0);
    const hw = b.w / 2, hd = b.d / 2, seed = seedOf(b), fh = b.fh || 3.1;
    const conc = b.wall || 0xaaa69d, dark = 0x232528, y1 = GY + b.h, g1 = GY + 4.4, R = 0.5;
    // the ground floor: shop fronts on the street faces, blank where it backs on
    facade(conc, b.glass || 0x33424c, M_CONCRETE, 4.4, 3.4, 4.4); bSeed = seed;
    walls(b.x, b.z, hw, hd, FOOT, g1, function (k) { bFl = (mask & (1 << k)) ? F_SHOP : F_BLANK; });
    for (let y = g1; y < y1 - 0.4; y += fh) {
      const yb = y + 1.15, yt = Math.min(y1, y + fh);
      plain(conc, M_CONCRETE);
      box(b.x, b.z, hw, hd, y, yb, true);                 // the slab edge and guard band
      ledgeRing(b.x, b.z, hw, hd, hw - R, hd - R, yb, 1);
      if (yt >= y1) break;
      plain(dark);
      box(b.x, b.z, hw - R, hd - R, yb, yt, true);         // the open slot: the deck in shadow
      plain(conc, M_CONCRETE);
      ledgeRing(b.x, b.z, hw, hd, hw - R, hd - R, yt, -1); // the next band's soffit
      if (!FAR) {
        plain(shade(conc, 0.92));
        for (let k = 0; k < 4; k++) {
          const f = FK[k], len = faceLen(k, hw - R, hd - R), n = Math.max(1, Math.round(len / 8.2));
          for (let i = 1; i < n; i++) {
            const t = i / n - 0.5;
            const cx = b.x + f.nx * (k & 1 ? hw - R - 0.2 : 0) + (k & 1 ? 0 : t * 2 * (hw - R)), cz = b.z + f.nz * (k & 1 ? 0 : hd - R - 0.2) + (k & 1 ? t * 2 * (hd - R) : 0);
            box(cx, cz, 0.22, 0.22, yb, yt, true);
          }
        }
      }
    }
    // the roof deck, its parapet, the stair and lift core, the lamps
    parapet(b.x, b.z, hw, hd, y1, y1 + 1.15, 0.3, conc, 0x55544f);
    const cx = b.x - hw + 4.2, cz = b.z - hd + 3.6;
    facade(shade(conc, 1.04), 0x2f3a44, M_CONCRETE, 3.4, 2.2, 3.4); bSeed = seed;
    walls(cx, cz, 3.6, 3.0, y1, y1 + 3.6, function (k) { bFl = k === 0 ? F_DOOR : F_BLANK; if (k === 0) bDoor = DOOR_MID; });
    plain(shade(conc, 1.1)); topQuad(cx, cz, 3.6, 3.0, y1 + 3.6);
    if (!FAR) {
      plain(0x3a3c3f);
      for (let i = 0; i < 4; i++) {
        const lx = b.x + (i & 1 ? 1 : -1) * (hw * 0.5), lz = b.z + (i & 2 ? 1 : -1) * (hd * 0.5);
        box(lx, lz, 0.09, 0.09, y1, y1 + 6.5, false);
        box(lx, lz, 0.32, 0.16, y1 + 6.5, y1 + 6.75, false);
      }
    }
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, y1 + 1.15);
    aabb(cx - 3.6, cx + 3.6, cz - 3.0, cz + 3.0, y1, y1 + 3.6);
    return y1 + 3.6;
  }

  function civic(P, b) {
    frame(0, 0, 0);
    const hw = b.w / 2, hd = b.d / 2, seed = seedOf(b), deck = deckOf(b);
    const fh = b.fh || 3.8, y1 = GY + b.h;
    const stone = b.style === "stone";
    const mode = stone ? M_STONE : M_BRICK, bay = b.type === "pavilion" ? 3.6 : 3.2;
    const brush = function () { facade(b.wall, b.glass || 0x33414b, mode, fh, bay, b.h); bSeed = seed; bFl = F_ARCH; };
    brush();
    const longX = hw >= hd, dk = doorK(P, b);
    const pitched = b.roof === "gable" || b.roof === "hip";
    walls(b.x, b.z, hw, hd, FOOT, pitched ? y1 : y1 + 1.0, function (k) {
      bFl = F_ARCH;
      if (k === dk) { bFl |= F_DOOR; bDoor = DOOR_MID; }
    });
    let top;
    const roofHex = b.roofCol || 0x3c4a44;
    if (pitched) top = gable(b.x, b.z, hw, hd, y1, 0.55, 0.45, longX, roofHex, shade(b.wall, 1.1), brush);
    else { parapet(b.x, b.z, hw, hd, y1, y1 + 0.9, 0.3, b.wall, deck); top = y1 + 1.0; roofPlant(b, b.x, b.z, hw - 1, hd - 1, y1, "office"); }
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, top);
    return top;
  }

  function clocktower(P, b) {
    frame(0, 0, 0);
    const seed = seedOf(b), hw = b.w / 2, shaftTop = GY + b.h - 9;
    facade(b.wall, 0x2f3a44, M_BRICK, 3.8, hw * 2 / 3, b.h - 9); bSeed = seed; bFl = F_ARCH;
    walls(b.x, b.z, hw, hw, FOOT, shaftTop, function (k) { bFl = F_ARCH | (k === 0 ? F_DOOR : 0); if (k === 0) bDoor = DOOR_MID; });
    // the clock stage: one bay a face, a dial centred on each (top = the dial's centre height)
    const sw = hw + 0.6, y0 = shaftTop, y1 = shaftTop + 6.5;
    facade(shade(b.wall, 1.05), 0x2f3a44, M_BRICK, 3.8, sw * 2, y0 + 3.3 - GY); bSeed = seed; bFl = F_SPEC | F_BLANK;
    walls(b.x, b.z, sw, sw, y0, y1);
    plain(shade(b.wall, 1.2));
    box(b.x, b.z, sw + 0.3, sw + 0.3, y1, y1 + 0.5);
    plain(b.roofCol || 0x3c4a44, M_SHINGLE);
    pyramid(b.x, b.z, sw, 0.1, y1 + 0.5, y1 + 16);
    aabb(b.x - sw, b.x + sw, b.z - sw, b.z + sw, 0, y1 + 16);
    return y1 + 16;
  }

  function barn(P, b) {
    frame(0, 0, 0);
    const hw = b.w / 2, hd = b.d / 2, seed = seedOf(b);
    const alongZ = hd >= hw;                   // the ridge runs the long way
    const run = alongZ ? hw : hd, len = alongZ ? hd : hw;
    const yE = GY + 4.4, yR = GY + b.h + 2.2, kx = run * 0.58, ky = yE + (yR - yE) * 0.62;
    const brush = function () { facade(b.wall, 0x2a2a2a, M_BARN, 4.4, 2.5, 4.4); bSeed = seed; };
    brush();
    walls(b.x, b.z, hw, hd, FOOT, yE, function (k) {
      const gableEnd = alongZ ? (k === 0 || k === 2) : (k === 1 || k === 3);
      bFl = gableEnd ? F_DOOR : 0; bDoor = 0;
    });
    const P2 = function (ac, al) { return alongZ ? [b.x + ac, b.z + al] : [b.x + al, b.z + ac]; };
    const H2 = function (ac, al) { return alongZ ? [ac, al] : [al, ac]; };
    const o = 0.35;
    plain(b.roofCol || 0x55565a, M_METALROOF);
    for (let s = -1; s <= 1; s += 2) {
      const a = P2(s * (run + o), -len - o), bb = P2(s * (run + o), len + o), c = P2(s * kx, len + o), d = P2(s * kx, -len - o), h = H2(s, 0);
      quad(a[0], yE - 0.25, a[1], bb[0], yE - 0.25, bb[1], c[0], ky, c[1], d[0], ky, d[1], h[0], 0.5, h[1], 0, 0, 2 * (len + o), Math.hypot(run + o - kx, ky - yE));
      const e = P2(s * kx, -len - o), f = P2(s * kx, len + o), g = P2(0, len + o), hh = P2(0, -len - o);
      quad(e[0], ky, e[1], f[0], ky, f[1], g[0], yR, g[1], hh[0], yR, hh[1], h[0], 2, h[1], 0, 0, 2 * (len + o), Math.hypot(kx, yR - ky));
    }
    // gambrel end walls (fan of three triangles each)
    brush();
    for (let s = -1; s <= 1; s += 2) {
      const n = H2(0, s);
      const pts = [P2(-run, s * len), P2(-kx, s * len), P2(0, s * len), P2(kx, s * len), P2(run, s * len)];
      const ys = [yE, ky, yR, ky, yE];
      const bays = baysFor(2 * run); bBays = bays; bFl = 0;
      const rx = n[1], rz = -n[0];
      const uOf = function (p) { return ((p[0] - b.x) * rx + (p[1] - b.z) * rz + run) / (2 * run) * bays; };
      for (let t = 1; t < 4; t++) {
        tri(pts[0][0], ys[0], pts[0][1], pts[t][0], ys[t], pts[t][1], pts[t + 1][0], ys[t + 1], pts[t + 1][1], n[0], 0, n[1],
          uOf(pts[0]), ys[0] - GY, uOf(pts[t]), ys[t] - GY, uOf(pts[t + 1]), ys[t + 1] - GY);
      }
    }
    aabb(b.x - hw, b.x + hw, b.z - hd, b.z + hd, 0, yR);
    return yR;
  }

  function stadium(P, b) {
    frame(0, 0, 0);
    const rx = b.w / 2, rz = b.d / 2, seg = 72, seed = seedOf(b);
    const yTop = GY + 30;
    const ring = function (s) { return function (j) { const a = (j / seg) * Math.PI * 2; return [b.x + Math.cos(a) * rx * s, b.z + Math.sin(a) * rz * s]; }; };
    const perimAt = function (s) { return Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz))) * s; };
    // a band between two (scale, y) profile points; mode brush set by caller; hint: out(+1)/in(-1), up weight
    const band = function (sA, yA, sB, yB, out, up, uPer) {
      const A = ring(sA), B = ring(sB);
      const pA = perimAt(sA);
      for (let j = 0; j < seg; j++) {
        const a0 = A(j), a1 = A(j + 1), b0 = B(j), b1 = B(j + 1);
        const am = ((j + 0.5) / seg) * Math.PI * 2, hx = Math.cos(am) / rx, hz = Math.sin(am) / rz, hl = Math.hypot(hx, hz);
        const u0 = j / seg * pA / uPer, u1 = (j + 1) / seg * pA / uPer;
        quad(a0[0], yA, a0[1], a1[0], yA, a1[1], b1[0], yB, b1[1], b0[0], yB, b0[1], out * hx / hl, up, out * hz / hl, u0, 0, u1, Math.hypot(yB - yA, (sB - sA) * 100));
      }
    };
    // outer wall (facade, v = height; overwrite v via a direct vertical band)
    facade(b.wall, 0x2f3a44, M_STADIUM, 30, 8, 30); bSeed = seed;
    const A = ring(1), pA = perimAt(1), bays = Math.round(pA / 8); bBays = Math.min(bays, 32767);
    for (let j = 0; j < seg; j++) {
      const a0 = A(j), a1 = A(j + 1);
      const am = ((j + 0.5) / seg) * Math.PI * 2;
      quad(a0[0], FOOT, a0[1], a1[0], FOOT, a1[1], a1[0], yTop, a1[1], a0[0], yTop, a0[1], Math.cos(am) / rx, 0, Math.sin(am) / rz, j / seg * bays, FOOT - GY, (j + 1) / seg * bays, yTop - GY);
    }
    plain(shade(b.wall, 1.08)); band(1.0, yTop, 0.965, yTop, 1, 1, 1);
    // stands: upper tier, the concourse riser, lower tier, the pitch wall
    const seat = [0x1f4f8a, 0x8a1f24, 0x2a6a3a][(hq(b.x, b.z, 55) * 3) | 0];
    plain(seat, M_STANDS); band(0.965, yTop - 1.5, 0.8, GY + 14, -1, 1.6, 1);
    plain(0x8f8d88); band(0.8, GY + 14, 0.8, GY + 11, -1, 0, 1);
    plain(seat, M_STANDS); band(0.8, GY + 11, 0.63, GY + 1.2, -1, 1.6, 1);
    plain(0x8f8d88); band(0.63, GY + 1.2, 0.63, GY + 0.02, -1, 0, 1);
    // the pitch
    plain(0x3f7a34, M_GRASS);
    {
      const I = ring(0.63), cxx = b.x, czz = b.z;
      need(seg + 1, seg * 3);
      const s0 = nv;
      for (let j = 0; j < seg; j++) { const p = I(j); vert(p[0], GY + 0.05, p[1], 0, 1, 0, p[0] - b.x + 200, p[1] - b.z + 200); }
      const c = vert(cxx, GY + 0.05, czz, 0, 1, 0, 200, 200);
      for (let j = 0; j < seg; j++) triIdx(s0 + j, s0 + (j + 1) % seg, c, 0, 1, 0);
    }
    // the roof canopy over the upper tier (top + underside)
    plain(0xd6d7d4, M_METALROOF); band(0.995, yTop + 0.4, 0.83, yTop + 3.8, 1, 3, 1);
    plain(0x55585c); band(0.995, yTop + 0.2, 0.83, yTop + 3.6, 0, -3, 1);
    // light masts
    for (let q = 0; q < 4; q++) {
      const a = Math.PI / 4 + q * Math.PI / 2, mx = b.x + Math.cos(a) * rx * 1.02, mz = b.z + Math.sin(a) * rz * 1.02;
      plain(0x9a9c9e);
      box(mx, mz, 0.6, 0.6, FOOT, GY + 58);
      const yaw = Math.atan2(b.x - mx, b.z - mz);        // local +Z faces the pitch
      frame(mx, mz, yaw);
      plain(0x6c6e70); box(0, 0.6, 4.2, 0.6, GY + 55, GY + 59.5);
      plain(0, M_LAMP);
      quad(-4.0, GY + 55.3, 1.25, 4.0, GY + 55.3, 1.25, 4.0, GY + 59.2, 1.25, -4.0, GY + 59.2, 1.25, 0, 0, 1, 0, 0, 8, 3.9);
      frame(0, 0, 0);
      aabb(mx - 0.6, mx + 0.6, mz - 0.6, mz + 0.6, 0, GY + 58);
    }
    // colliders: twelve oriented boxes round the bowl (the pitch stays open)
    const n = 12, sMid = 0.815, depth = (1 - 0.63) * Math.min(rx, rz) + 2;
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      const p0 = [b.x + Math.cos(a0) * rx * sMid, b.z + Math.sin(a0) * rz * sMid], p1 = [b.x + Math.cos(a1) * rx * sMid, b.z + Math.sin(a1) * rz * sMid];
      const cx = (p0[0] + p1[0]) / 2, cz = (p0[1] + p1[1]) / 2, len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const yaw = Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]);  // local +X along the chord (x' = cos, z' = -sin)
      oriented(cx, cz, len / 2 + 2, depth / 2, yaw, 0, yTop);
    }
    return yTop + 3.8;
  }

  function station(P, s) {
    const alongX = s.axis !== "z";
    const L = Math.max(s.w, s.d) / 2, D = Math.min(s.w, s.d) / 2;
    frame(s.x, s.z, alongX ? 0 : Math.PI / 2);
    const seed = (hq(s.x, s.z, 7) * 255) | 0;
    const wallTop = GY + 10, rise = 12, yC = wallTop + rise;
    const hex = 0xb9ab8d;
    // side walls: tall arched windows outside, plain inside, a cap on top
    for (let sd = -1; sd <= 1; sd += 2) {
      const z0 = sd * D;
      facade(hex, 0x3a4650, M_STONE, 10, 9.5, 10); bSeed = seed; bFl = F_ARCH;
      const bays = baysFor(2 * L); bBays = bays;
      const ax = sd > 0 ? -L : L, bx = -ax;
      quad(ax, FOOT, z0, bx, FOOT, z0, bx, wallTop, z0, ax, wallTop, z0, 0, 0, sd, 0, FOOT - GY, bays, wallTop - GY);
      plain(shade(hex, 0.82));
      quad(-L, FOOT, z0 - sd * 0.9, L, FOOT, z0 - sd * 0.9, L, wallTop, z0 - sd * 0.9, -L, wallTop, z0 - sd * 0.9, 0, 0, -sd, 0, 0, 2 * L, 10.3);
      plain(shade(hex, 1.15));
      quad(-L, wallTop, z0, L, wallTop, z0, L, wallTop, z0 - sd * 0.9, -L, wallTop, z0 - sd * 0.9, 0, 1, 0, 0, 0, 2 * L, 0.9);
      // ends of the wall slab
      for (let e = -1; e <= 1; e += 2) quad(e * L, FOOT, z0, e * L, FOOT, z0 - sd * 0.9, e * L, wallTop, z0 - sd * 0.9, e * L, wallTop, z0, e, 0, 0, 0, 0, 0.9, 10.3);
      const wx0 = s.x, wz0 = s.z;
      if (alongX) aabb(wx0 - L, wx0 + L, wz0 + Math.min(z0, z0 - sd * 0.9), wz0 + Math.max(z0, z0 - sd * 0.9), 0, wallTop);
      else aabb(wx0 + Math.min(z0, z0 - sd * 0.9), wx0 + Math.max(z0, z0 - sd * 0.9), wz0 - L, wz0 + L, 0, wallTop);
    }
    // the barrel vault: M segments across; outside standing seam with a glazed crown, inside dark steel
    const M = 14, arc = [];
    for (let i = 0; i <= M; i++) { const t = i / M, a = Math.PI * t; arc.push([-Math.cos(a) * D, wallTop + Math.sin(a) * rise]); }
    let arcLen = 0; const acc = [0];
    for (let i = 0; i < M; i++) { arcLen += Math.hypot(arc[i + 1][0] - arc[i][0], arc[i + 1][1] - arc[i][1]); acc.push(arcLen); }
    const E = L + 1.2;
    for (let i = 0; i < M; i++) {
      const p = arc[i], q = arc[i + 1], mz = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2 - wallTop;
      hexC(0x6d7478); bMode = M_METALROOF; bFl = F_SPEC; bTop = i16(arcLen * 16); bFh = 30; bBay = 10; bBays = 0; bDoor = 255; bSeed = seed;
      quad(-E, p[1], p[0], E, p[1], p[0], E, q[1], q[0], -E, q[1], q[0], 0, my, mz, 0, acc[i], 2 * E, acc[i + 1]);
      plain(0x3c3f42);
      quad(-E, p[1] - 0.25, p[0], E, p[1] - 0.25, p[0], E, q[1] - 0.25, q[0], -E, q[1] - 0.25, q[0], 0, -my, -mz, 0, acc[i], 2 * E, acc[i + 1]);
    }
    // the glazed lunettes at both ends (outside and inside), over a transfer beam
    for (let e = -1; e <= 1; e += 2) {
      const x = e * L;
      plain(0x3a4a55, M_GLASSROOF);
      need((M + 2) * 2, M * 6);
      for (let side = 0; side < 2; side++) {
        const hx = side === 0 ? e : -e;
        const s0 = nv;
        const c = vert(x, wallTop, 0, hx, 0, 0, D + 100, 0);
        for (let i = 0; i <= M; i++) vert(x, arc[i][1], arc[i][0], hx, 0, 0, arc[i][0] + D + 100, arc[i][1] - wallTop);
        const wx = hx * tC, wz = -hx * tS;
        for (let i = 0; i < M; i++) triIdx(c, s0 + 1 + i, s0 + 2 + i, wx, 0, wz);
      }
      plain(shade(hex, 0.9));
      quad(x, GY + 7, -D, x, GY + 7, D, x, wallTop, D, x, wallTop, -D, e, 0, 0, 0, 0, 2 * D, 3);
      quad(x, GY + 7, -D, x, GY + 7, D, x, wallTop, D, x, wallTop, -D, -e, 0, 0, 0, 0, 2 * D, 3);
      quad(x - 0.5, GY + 7, -D, x + 0.5, GY + 7, -D, x + 0.5, GY + 7, D, x - 0.5, GY + 7, D, 0, -1, 0, 0, 0, 1, 2 * D);
    }
    frame(0, 0, 0);
    return yC;
  }

  function emit(P, b, mask) {
    switch (b.type) {
      case "tower": return tower(P, b, mask);
      case "office": case "apt": return b.style === "row" ? row(P, Object.assign({}, b, { face: b.face || "s" })) : slab(P, b, mask);
      case "row": return row(P, b);
      case "house": return house(P, b);
      case "ware": return b.kind === "elevator-head" ? headhouse(P, b) : warehouse(P, b);
      case "tank": case "silo": return tank(P, b);
      case "strip": return strip(P, b);
      case "mall": return mall(P, b);
      case "civic": case "pavilion": return civic(P, b);
      case "clocktower": return clocktower(P, b);
      case "barn": return barn(P, b);
      case "stadium": return stadium(P, b);
      case "garage": return garage(P, b, mask);
      default: return slab(P, b, mask);
    }
  }

  // ---------------------------------------------------------------------
  //  STREET FACES: which walls of a perimeter-block building face a street
  //  (shops, awnings and the lobby door go there, never on the courtyard)
  // ---------------------------------------------------------------------
  /* WHICH SIDE THE STREET DOOR IS ON, one answer for the painted wall, the near relief and the building that is raised when
     one walks up (city/metro_walkin.js): the plan's own face, else the side nearest its block's edge out of those this
     type can have a door on. A door stands in the middle of that side. -1: no street door. */
  function doorK(P, b) {
    if (b.face && FACE_K[b.face] != null) return FACE_K[b.face];
    if (b.v && b.v.door != null) return b.v.door;
    let sides = 15;
    if (b.type === "ware") return 0;                         // (its docks and its yard are laid to +z)
    if (b.type === "strip") return 2;
    if (b.type === "mall") sides = 5;
    else if (b.type === "civic" || b.type === "pavilion") sides = (b.w >= b.d) === (b.kind !== "church") ? 5 : 10;      // (a church is entered at its gable)
    const l = blockGrid(P).get(Math.floor(b.x / 120) * 100003 + Math.floor(b.z / 120));
    let k0 = -1, near = 1e9;
    for (const q of l || []) if (b.x >= q.x0 && b.x <= q.x1 && b.z >= q.z0 && b.z <= q.z1) {
      const gap = [q.z1 - b.z - b.d / 2, q.x1 - b.x - b.w / 2, b.z - b.d / 2 - q.z0, b.x - b.w / 2 - q.x0];
      for (let k = 0; k < 4; k++) if (sides >> k & 1 && gap[k] < near - 0.05) { near = gap[k]; k0 = k; }
      break;
    }
    return k0 >= 0 ? k0 : sides === 10 ? 1 : 0;
  }
  // the door bits of a street front: a tower too tall for this device to raise has a locked one (city/metro_walkin.js)
  function sealed(b) { const W = CBZ.metroWalkin; return !!(W && W.sealed && !b.real && W.sealed(b)); }
  function doorBits(b) { return sealed(b) ? F_DOOR | F_GARAGE : F_DOOR; }
  const BLOCKS = new WeakMap();
  function blockGrid(P) {
    let grid = BLOCKS.get(P); if (grid) return grid;
    const CELL = 120; BLOCKS.set(P, grid = new Map());
    for (const k of P.blocks || []) {
      for (let ix = Math.floor(k.x0 / CELL); ix <= Math.floor(k.x1 / CELL); ix++)
        for (let iz = Math.floor(k.z0 / CELL); iz <= Math.floor(k.z1 / CELL); iz++) {
          const key = ix * 100003 + iz; let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(k);
        }
    }
    return grid;
  }
  function streetMasks(P) {
    const B = P.bldgs, out = new Uint8Array(B.length), CELL = 120, grid = blockGrid(P);
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (b.face && FACE_K[b.face] != null) { out[i] = 1 << FACE_K[b.face]; continue; }
      if (b.type !== "apt") { out[i] = 15; continue; }
      const l = grid.get(Math.floor(b.x / CELL) * 100003 + Math.floor(b.z / CELL));
      let blk = null;
      if (l) for (const k of l) if (b.x >= k.x0 && b.x <= k.x1 && b.z >= k.z0 && b.z <= k.z1) { blk = k; break; }
      if (!blk) { out[i] = 15; continue; }
      const lim = (blk.sw || 3) + 1.5;
      let m = 0;
      if (blk.z1 - (b.z + b.d / 2) <= lim) m |= 1;    // n
      if (blk.x1 - (b.x + b.w / 2) <= lim) m |= 2;    // e
      if ((b.z - b.d / 2) - blk.z0 <= lim) m |= 4;    // s
      if ((b.x - b.w / 2) - blk.x0 <= lim) m |= 8;    // w
      out[i] = m || 15;
    }
    return out;
  }

  // ---------------------------------------------------------------------
  //  FACADE CELLS — THE REAL FACADE KIT ON THE STREETS NEAR THE CAMERA.
  //
  //  Owner: "are facades on the massive cities?" They were not: the Gang
  //  City downtown wears city/facade_kit.js (real piers, reveals, sills,
  //  cornices, storefront iron: 3D boxes), and every metro building wore
  //  only the shader above, so a Kingsport street was flatter than
  //  downtown up close. Now the buildings within ~350 m of the camera are
  //  handed to the SAME kit, the same grammars, through a host written here:
  //
  //    * WHICH GRAMMAR. The building's own fabric style picks the family
  //      (what the shader already paints), the district look picks inside
  //      it: glass -> the look's intl/hightech, deco -> artdeco, stone ->
  //      stone, brick -> brick, concrete -> brutalist, rows -> brickhouse or
  //      victorian (the painted rows). Out of a grammar's storey range ->
  //      KIT_FALL, the nearest family member. Houses, warehouses, tanks,
  //      silos, strips, malls, civic halls, barns, the stadium, the station
  //      stay shader-only: the fabric already models them in 3D (gables,
  //      eaves, garages, porches, canopies, domes) and every house grammar
  //      would rebuild the roof and porch the fabric already built.
  //    * THE KIT FITS THE WALL THAT IS THERE. The fabric's bay grid goes in
  //      as ctx.grid (piers, reveals and sills land on the painted
  //      windows), its door is the middle bay (DOOR_MID) where every
  //      grammar cuts its doorway, and a shop's painted storefront keeps
  //      its ground storey (cut out of the kit like buildings.js's
  //      storefront keep-clear) with a real frame built here instead.
  //    * ONE WORLD. The kit's glass boxes are dropped (the shader's glass
  //      reflects and lights at night; a flat dark box over it would not),
  //      and the kit's palette is scaled per channel so its main colour IS
  //      the building's wall colour: the near street averages to the far
  //      HLOD. Everything is written through the fabric's own writer with
  //      mode M_KIT into the fabric material: one colour pipeline (the sRGB
  //      decode + 30% ease to grey in MF_MAIN), the same fog scale and
  //      aerial haze, the same foot grime and canyon occlusion as the wall.
  //    * NO NEW SILHOUETTE. The fabric owns the roofline (the far HLOD has
  //      it): a grammar's crown, roof furniture and anything buried inside
  //      the shell is dropped, nothing stands more than KIT_TOPLIP over the
  //      parapet or KIT_REACH past a wall (the footway), party walls of
  //      rows and perimeter blocks are never dressed (neighbours abut).
  //    * COST. One mesh per 200 m cell, the fabric material, no colliders
  //      (relief is under KIT_REACH and thin; the building colliders are
  //      the fabric's), faces buried in the shell or the ground culled,
  //      built as a sliced job under metro.js's frame budget, dropped when
  //      the camera leaves. CPU arrays freed once on the GPU.
  // ---------------------------------------------------------------------
  const KIT_CELL = 100;           // metres: one mesh
  // nothing past a wall further than this: the strip every street wall owns
  // in front of it (metroplan.js FRONTAGE), so the relief ends on its own land
  const KIT_REACH = (CBZ.metroPlanLib && CBZ.metroPlanLib.FRONTAGE) || 1.2;
  const KIT_SINK = 0.05;          // how far behind its wall the relief lies where it is not to be seen yet
  const KIT_TOPLIP = 0.6;         // a cornice may lip this far over the parapet top
  const KMAP = [1, 3, 0, 2];      // fabric face FK[k] -> kit side (0 -z, 1 +z, 2 -x, 3 +x)
  /* LEVELS OF DETAIL. A cell is built for the nearest distance the camera
     can be from it at its level (metro.js picks the level from the cell's
     nearest distance; KIT_LOD_R is where each level starts) and for the
     camera's height when it was built (cell.anchor.y, cell.anchor.slack:
     metro.js rebuilds a cell when the camera climbs or drops more). A box
     is at least max(level start, its height gap to the eye - slack) away,
     and it is dropped only if its face is under a pixel there (KIT_PX: 1080p
     at 60 deg, one pixel is ~0.0011 of the distance); relief shallower than
     half that is written as its front face only (its sides are sub-pixel).
     So a chevron 0.11 m tall is kept to ~100 m, a flute to ~90 m, a 0.3 m
     sill to ~270 m: nothing that shows is missing at any level, and a box
     that is kept is the same box, same colour, at every level. */
  const KIT_LOD_R = [0, 40, 110, 180];
  const KIT_PX = 0.0011;          // one pixel, in metres per metre of distance
  const KIT_FALL = { brickhouse: "brick", victorian: "brick", artdeco: "stone", stone: "brick", brutalist: "brick", walkup: "brick" };
  const KIT_CORNICE = { walkup: 1, brick: 1, stone: 1, victorian: 1, brickhouse: 1, brutalist: 1 };
  function isRow(b) { return b.type === "row" || ((b.type === "office" || b.type === "apt") && b.style === "row"); }
  /* THE SHEDS, SHOPS AND PUBLIC HALLS (city/facades/bigbuildings.js): which grammar, and what it must know of the building.
     Its bays are the ones painted here. */
  function worksDress(b) {
    const k = b.kind || "";
    if (b.h < 2.5) return null;
    if (b.type === "ware") return k === "elevator-head" ? null : { style: b.style === "brick" ? "brickworks" : "warehouse", bay: b.style === "brick" ? 3.4 : 6.0, pp: b.roof === "saw" ? 0 : 0.6 };
    if (b.type === "strip") return { style: "retail", bay: 3.2, pp: 1.2, shops: 2, big: k === "bigbox" || k === "cinema" };
    if (b.type === "mall") return { style: "retail", bay: b.shop ? 3.2 : 6.0, pp: 1.2, shops: b.shop ? 3 : 0, big: true };
    if (b.type === "civic" || b.type === "pavilion") {
      const pitched = b.roof === "gable" || b.roof === "hip";
      return { style: "civichall", use: k, brick: b.style !== "stone", bay: b.type === "pavilion" ? 3.6 : 3.2, pp: pitched ? 0 : 1.0 };
    }
    return null;
  }
  /* What is written over its door. A school and a church have their name from the plan; a firm gets one here, the same
     wherever the building is drawn. */
  const FIRMS = {
    ware: ["Kessel Freight", "Dunmore Cold Store", "Alder & Pike", "Northgate Storage", "Tollan Packing", "Merrow Steel", "Harbin Paper", "Castor Tyre", "Ostrander Pumps", "Vale Bottling", "Brandt Tool & Die", "Lowry Cable"],
    bigbox: ["Hollis Home", "Barnaby's", "Carpet Hall", "Valuemart", "Sportsyard", "Pinder Electric"],
    restaurant: ["Rosa's", "The Copper Pan", "Golden Wok", "Mel's Grill", "Pancake Barn", "Taqueria Sol"],
    autocentre: ["Tyre & Brake", "Fender's Auto", "Quick Lube", "Muffler King"],
    cinema: ["Orpheum 8", "Regent Cinemas"], bank: ["Citizens Savings", "Merchants Trust"],
    mall: ["Lambert's", "Whitlock & Co", "Fairmont", "The Galleria"], strip: ["Corner Plaza", "Maple Shops", "Station Row"],
    school: ["Public School"], church: [""], government: ["Government House"], ministry: ["Ministry"], museum: ["Museum"], theatre: ["Theatre"], hall: ["City Hall"],
  };
  function worksName(b) {
    if (b.name) return b.name;
    const l = FIRMS[b.kind] || FIRMS[b.type]; return l ? l[(hq(b.x, b.z, 0x511) * l.length) | 0] : "";
  }
  function kitGrammar(P, b) {
    if (typeof CBZ.facadeDef !== "function" || typeof CBZ.dressFacade !== "function") return null;
    if (CBZ.CONFIG && (CBZ.CONFIG.FACADE_KIT === false || CBZ.CONFIG.METRO_FACADES === false)) return null;
    if (!(b.h >= 2.5)) return null;               // no storey to dress (the planner emits a few zero-height lots)
    const wk = worksDress(b);
    if (wk) return CBZ.facadeDef(wk.style) ? wk.style : null;
    const g = grammarOf(P, b);
    const st = b.st || Math.max(1, Math.round(b.h / (b.fh || 3.2)));
    let id = null;
    const v = b.v || null;
    if (v && v.round) return null;                 // the round glass towers: shader and silhouette only
    // a UNIFORM plan (the planned capital) wears one grammar, on purpose
    if (isUniform(P, b)) {
      if (!(isRow(b) || b.type === "tower" || b.type === "office" || b.type === "apt")) return null;
      const d0 = CBZ.facadeDef("brutalist");
      return d0 ? "brutalist" : null;
    }
    if (isRow(b)) id = (v ? v.painted : g === "victorian") ? "victorian" : "brickhouse";
    else if (b.type === "tower" || b.type === "office" || b.type === "apt") {
      if (b.style === "glass") {
        if (st < 4) return null;
        id = g === "hightech" ? "hightech" : "intl";
      } else if (b.style === "panel" && st < 6) {
        return null;
      } else {
        id = b.style === "deco" ? "artdeco" : b.style === "stone" ? (b.roof === "mansard" ? "victorian" : "stone")
          : b.style === "brick" ? (b.roof === "mansard" ? "victorian" : "brick") : b.style === "stucco" ? "brick"
          : b.style === "concrete" || b.style === "panel" ? "brutalist" : null;
        // flats with nobody trading under them (facades/walkup.js)
        if (b.type === "apt" && !b.shop && (id === "brick" || id === "stone")) id = "walkup";
      }
    }
    for (let guard = 0; id && guard < 8; guard++) {
      const d = CBZ.facadeDef(id);
      const minSt = (b.style === "glass" && id === "intl") ? 4 : (d ? d.minStoreys : 0);
      if (d && st >= minSt && st <= d.maxStoreys) return id;
      id = KIT_FALL[id] || null;
    }
    return null;
  }
  // the fabric's bays on each kit side, as the walls() pass above lays them
  function kitGrid(bay, w, d, doorK) {
    bBay = q10(bay);
    const g = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const len = (k & 1) ? d : w;
      g[KMAP[k]] = k === doorK ? oddBays(len) : baysFor(len);
    }
    return g;
  }
  /* The parts of one building the kit dresses, each a box standing on the
     lot in its own frame: a row, a slab, or one tier of a tower. An upper
     tier is dressed as a building that starts two whole storeys under its
     own base (`shift`, on a painted floor line, so its floors are the
     painted floors) with everything under the base cut away: the grammar's
     portal and plinth land in those two phantom storeys and go with them,
     and the floors below are never generated at all. */
  function kitParts(P, b, mask) {
    const style = kitGrammar(P, b);
    if (!style) return null;
    const parts = [], wk = worksDress(b);
    if (wk) {
      const face = b.type === "strip" && FACE_ROT[b.face] != null ? b.face : b.type === "strip" ? "s" : "n", ns = face === "n" || face === "s";
      const w = ns ? b.w : b.d, d = ns ? b.d : b.w, st = Math.max(1, b.type === "ware" ? 1 : b.st || Math.round(b.h / (b.fh || 4)));
      const dk = b.type === "strip" ? 0 : doorK(P, b);
      parts.push({ own: wk, x: b.x, z: b.z, rot: b.type === "strip" ? FACE_ROT[face] : 0, w: w, d: d, fh: b.h / st, storeys: st, rTop: b.h, pp: wk.pp, wallTop: b.h + wk.pp, base: -1,
        lip: 2.4, doorSide: KMAP[dk], noDoor: true, leaf: true, doorH: 2.3, grid: kitGrid(wk.bay, w, d, dk), allow: 15, shops: 0, front: wk.shops || 0, name: worksName(b) });
    } else if (isRow(b)) {
      const rf = rowFrame(b), Wd = rf.Wd, Dp = rf.Dp;
      const fh = b.fh || 3.1, st = b.st || 2;
      const mansard = b.roof === "mansard";
      const deckY = st * fh + 0.25, parTop = Math.max(deckY + 0.5, b.h);
      const bayW = b.v && b.v.bayWin ? Math.min(2.8, Wd * 0.42) : 0;
      const bayX = bayW > 1.4 ? (hq(b.x, b.z, 679) < 0.5 ? -1 : 1) * (Wd / 2 - bayW / 2 - 0.35) : 0;
      parts.push({ x: b.x, z: b.z, rot: rf.rot, w: Wd, d: Dp, fh: fh, storeys: st, rTop: st * fh,
        pp: mansard ? 0.25 : parTop - st * fh, wallTop: mansard ? deckY : parTop, base: -1,
        doorSide: 1, noDoor: !!b.shop, leaf: !b.shop, doorY: 0.55, doorH: 2.85,
        bayWin: bayW > 1.4 ? { x0: bayX - bayW / 2 - 0.04, x1: bayX + bayW / 2 + 0.04, y0: 0.50, y1: Math.min(st, 2) * fh - 0.10 } : null,
        // the street front only: a terrace's back faces the block's yards
        grid: kitGrid(2.3, Wd, Dp, b.shop ? -1 : 0), allow: 2, shops: b.shop ? 2 : 0 });
    } else if (b.type === "tower") {
      const sm = STYLE[b.style] || STYLE.glass, mode = sm[0], fh = b.fh || 3.9;
      const dk = doorK(P, b);
      const tiers = b.tiers && b.tiers.length ? b.tiers : [{ w: b.w, d: b.d, y0: 0, y1: b.h, x: b.x, z: b.z }];
      for (let k = 0; k < tiers.length; k++) {
        const t = tiers[k], last = k === tiers.length - 1, first = k === 0;
        const par = last ? (mode === M_GLASS ? 2.4 : 1.3) : 1.0;
        const shift = first ? 0 : Math.max(0, (Math.floor(t.y0 / fh + 0.02) - 2) * fh);
        parts.push({ x: t.x, z: t.z, rot: 0, w: t.w, d: t.d, fh: fh, shift: shift, storeys: Math.max(1, Math.floor((t.y1 - shift) / fh + 0.02)), rTop: t.y1,
          pp: par, wallTop: t.y1 + par, base: first ? -1 : t.y0, doorSide: KMAP[dk], noDoor: !first, leaf: first, doorH: 2.3,
          grid: kitGrid(bayOf(b, sm), t.w, t.d, first && mode !== M_GLASS ? dk : -1), allow: 15,
          shops: first && b.shop && mode !== M_GLASS ? 15 : 0 });
      }
    } else {
      const sm = STYLE[b.style] || STYLE.stone, mode = sm[0], fh = b.fh || 3.2;
      const doorFace = mask ? doorK(P, b) : -1;
      let allow = 0, shops = 0;
      for (let k = 0; k < 4; k++) {
        const side = 1 << KMAP[k];
        if (b.type !== "apt" || (mask & (1 << k))) allow |= side;
        if (b.shop && (mask & (1 << k)) && mode !== M_GLASS) shops |= side;
      }
      const par = slabPar(b), mans = b.roof === "mansard";
      parts.push({ x: b.x, z: b.z, rot: 0, w: b.w, d: b.d, fh: fh, storeys: Math.max(1, Math.floor(b.h / fh + 0.02)), rTop: b.h,
        pp: mans ? 0.25 : par, wallTop: b.h + (mans ? 0.25 : par), base: -1, doorSide: doorFace >= 0 ? KMAP[doorFace] : 1, noDoor: doorFace < 0, leaf: doorFace >= 0, doorH: 2.3,
        grid: kitGrid(bayOf(b, sm), b.w, b.d, mode !== M_GLASS ? doorFace : -1), allow: allow, shops: shops });
    }
    for (const p of parts) p.style = style;
    return parts;
  }

  // ---- run the grammar against recording emitters -----------------------
  function kitHash(x, z) {
    return typeof CBZ.hash01 === "function" ? function (salt) { return CBZ.hash01(x, z, salt); } : function (salt) { return hq(x, z, salt); };
  }
  function kitRun(pt, b) {
    const boxes = [], rounds = [];
    const sh = pt.shift || 0;                   // grammar y -> metres above the lot
    const bx = function (x, y, z, w, h, d, col) {
      if (!(w > 0) || !(h > 0) || !(d > 0) || !Number.isFinite(x + y + z + w + h + d)) return;
      boxes.push([x - w / 2, x + w / 2, y - h / 2 + sh, y + h / 2 + sh, z - d / 2, z + d / 2, (col >>> 0) & 0xffffff]);
    };
    const rnd = function (kind) {
      return function (x, y, z, r, a, b2) {
        if (!(r > 0) || !Number.isFinite(x + y + z + r)) return;
        // ball/dome/lamp: (x,y,z,r,col); column/cone: (x,y,z,r,h,col)
        const tall = kind === 1 || kind === 2;
        rounds.push({ k: kind, x: x, y: y + sh, z: z, r: r, h: tall ? a : r, col: ((tall ? b2 : a) >>> 0) & 0xffffff });
      };
    };
    const nop = function () {};
    const wall = b.wall;
    const ctx = {
      ox: pt.x, oz: pt.z, w: pt.w, d: pt.d, storeys: pt.storeys, FH: pt.fh, WT: 0.3, rTop: pt.rTop - sh, pp: pt.pp,
      doorSide: pt.doorSide, slabCx: 0, slabCz: 0, slabW: pt.w - 0.6, slabD: pt.d - 0.6,
      garageGround: false, showroom: false, civic: null, dress: Object.assign({}, pt.own, { style: pt.style }), lite: !!pt.lite,
      grid: pt.grid, doorW: DOOR_W, doorH: pt.doorH, noDoor: pt.noDoor, doorTint: function (leaf, rail) { pt.paint = [leaf, rail]; },
      pal: { wall: wall, stone: shade(wall, 1.14), dirt: 0x2a2420, kind: pt.style === "brick" || pt.style === "brickhouse" || pt.style === "walkup" ? "brick" : "ashlar", id: null },
      color: wall, TRIM: shade(wall, 1.16), BASE: shade(wall, 0.6), PIL: shade(wall, 1.06), MULL: 0x39404a,
      hash: kitHash(pt.x, pt.z),
      dbox: bx, lbox: bx, plat: nop, disc: nop, plaque: nop, seal: nop,
      ball: rnd(0), column: rnd(1), cone: rnd(2), dome: rnd(3), lamp: rnd(4),
    };
    CBZ.dressFacade(ctx);
    pt.boxes = boxes; pt.rounds = rounds;
    pt.sign = ctx.__sign || null; pt.faced = ctx.__faced || null;
    pt.glass = ctx.__glass || null;             // the colours the grammar declared as glass (F.glass)
  }

  // ---- what of it is kept -----------------------------------------------
  function lum8(c) { return (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255; }
  const KSTAT = { boxes: 0, kept: 0, glass: 0, roof: 0, face: 0, cut: 0, lod: 0 };
  function kitCuts(pt) {
    const hw = pt.w / 2, hd = pt.d / 2, cuts = [];
    if (pt.base > 0) cuts.push({ x0: -1e4, x1: 1e4, z0: -1e4, z1: 1e4, y0: -1e4, y1: pt.base + 0.02 });
    // a shop's ground storey is its painted storefront: the kit leaves it,
    // corner piers 0.7 m each end survive (buildings.js's storefront bay)
    const top = pt.fh - 0.02;
    for (let s = 0; s < 4; s++) {
      if (!(pt.shops & (1 << s))) continue;
      if (s < 2) {
        const z0 = s === 1 ? hd - 0.05 : -hd - 40, z1 = s === 1 ? hd + 40 : -hd + 0.05;
        cuts.push({ x0: -hw + 0.7, x1: hw - 0.7, y0: -1, y1: top, z0: z0, z1: z1 });
      } else {
        const x0 = s === 3 ? hw - 0.05 : -hw - 40, x1 = s === 3 ? hw + 40 : -hw + 0.05;
        cuts.push({ x0: x0, x1: x1, y0: -1, y1: top, z0: -hd + 0.7, z1: hd - 0.7 });
      }
    }
    if (pt.bayWin) {
      const bw = pt.bayWin;
      cuts.push({ x0: bw.x0, x1: bw.x1, y0: bw.y0, y1: bw.y1, z0: hd - 0.05, z1: hd + 40 });
    }
    return cuts;
  }
  function kitKeep(pt, lod) {
    lod = lod | 0;
    const hw = pt.w / 2, hd = pt.d / 2, e = 0.01, allow = pt.allow, yTop = pt.wallTop + (pt.lip || KIT_TOPLIP);
    const A = pt.anchor, d0 = KIT_LOD_R[Math.max(0, Math.min(KIT_LOD_R.length - 1, lod))];
    // (a phone: a works' relief is its fronts where it is under a hand deep, and nothing thinner than two fingers)
    const lean = pt.own && CBZ.isMobileDevice, s0 = lean ? 0.1 : 0, f0 = lean ? 0.17 : 0;
    let sizeMin = Math.max(s0, KIT_PX * d0), flatMin = Math.max(f0, 0.45 * sizeMin);
    const cuts = kitCuts(pt), sub = CBZ.FACADE_F && CBZ.FACADE_F.subtractBox;
    const out = [];
    let q = pt.boxes;
    KSTAT.boxes += q.length;
    if (cuts.length && sub) {
      for (const c of cuts) {
        const nq = [];
        for (const bx of q) {
          if (bx[1] > c.x0 && bx[0] < c.x1 && bx[5] > c.z0 && bx[4] < c.z1 && bx[3] > c.y0 && bx[2] < c.y1) {
            KSTAT.cut++;
            for (const p of sub(bx, c)) { p.push(bx[6]); nq.push(p); }
          } else nq.push(bx);
        }
        q = nq;
      }
    }
    for (const bx of q) {
      let x0 = bx[0], x1 = bx[1], y0 = bx[2], y1 = bx[3], z0 = bx[4], z1 = bx[5];
      const col = bx[6];
      const ex = x1 - x0, ey = y1 - y0, ez = z1 - z0, thin = Math.min(ex, ey, ez);
      // GLASS: a dark pane or spandrel laid over an opening. The shader's
      // glass is there already (and reflects, and lights up at night)
      if (!pt.own && thin < 0.3 && ((pt.glass && pt.glass.has(col)) || (lum8(col) < 0.175 && ex * ey * ez / thin >= 0.45))) { KSTAT.glass++; continue; }
      // inside the footprint in plan: a crown, roof plant, or buried in the
      // shell. The fabric owns the roofline.
      if (x0 >= -hw - e && x1 <= hw + e && z0 >= -hd - e && z1 <= hd + e) { KSTAT.roof++; continue; }
      y1 = Math.min(y1, yTop); y0 = Math.max(y0, -0.3);
      if (y1 - y0 < 0.02) { KSTAT.roof++; continue; }
      // which face it dresses: the one it stands proud of most (a band that turns the corner is as proud of the next wall:
      // it belongs to the one it runs along)
      const run = ex >= ez ? 0.02 : -0.02, p0 = -hd - z0 + run, p1 = z1 - hd + run, p2 = -hw - x0, p3 = x1 - hw;
      let s = 0, pm = p0;
      if (p1 > pm) { s = 1; pm = p1; } if (p2 > pm) { s = 2; pm = p2; } if (p3 > pm) { s = 3; pm = p3; }
      if (!(allow & (1 << s))) { KSTAT.face++; continue; }
      // never through a party wall, never onto the footway
      if (!(allow & 1)) z0 = Math.max(z0, -hd); if (!(allow & 2)) z1 = Math.min(z1, hd);
      if (!(allow & 4)) x0 = Math.max(x0, -hw); if (!(allow & 8)) x1 = Math.min(x1, hw);
      x0 = Math.max(x0, -hw - KIT_REACH); x1 = Math.min(x1, hw + KIT_REACH);
      z0 = Math.max(z0, -hd - KIT_REACH); z1 = Math.min(z1, hd + KIT_REACH);
      if (x1 - x0 < 0.02 || z1 - z0 < 0.02) { KSTAT.face++; continue; }
      // what the face shows (along it x up it) and how deep it stands
      const along = s < 2 ? x1 - x0 : z1 - z0, deep = s < 2 ? z1 - z0 : x1 - x0;
      if (A) {
        const dy = Math.max(y0 - A.y, 0, A.y - y1) - A.slack;
        sizeMin = Math.max(s0, KIT_PX * Math.max(dy, d0)); flatMin = Math.max(f0, 0.45 * sizeMin);
      }
      if (Math.min(along, y1 - y0) < sizeMin) { KSTAT.lod++; continue; }
      out.push([x0, x1, y0, y1, z0, z1, col, deep < flatMin ? s : -1]);
    }
    const rs = [];
    for (const r of pt.rounds) {
      const yb = r.k === 0 ? r.y - r.r : r.y, yt = yb + (r.k === 0 ? 2 * r.r : r.h);
      if (yt > yTop + 0.01 || yb < -0.3) { KSTAT.roof++; continue; }
      const p0 = -hd - (r.z - r.r), p1 = r.z + r.r - hd, p2 = -hw - (r.x - r.r), p3 = r.x + r.r - hw;
      let s = 0, pm = p0;
      if (p1 > pm) { s = 1; pm = p1; } if (p2 > pm) { s = 2; pm = p2; } if (p3 > pm) { s = 3; pm = p3; }
      if (pm <= 0.01 || !(allow & (1 << s))) { KSTAT.face++; continue; }
      if (Math.abs(r.x) + r.r > hw + KIT_REACH || Math.abs(r.z) + r.r > hd + KIT_REACH) { KSTAT.face++; continue; }
      // a round piece cannot be clipped like a box: one that would poke
      // through a face the kit may not dress (a party wall, the side of an
      // end-of-terrace on its cross street's footway) is left out
      if ((!(allow & 1) && r.z - r.r < -hd - e) || (!(allow & 2) && r.z + r.r > hd + e) ||
          (!(allow & 4) && r.x - r.r < -hw - e) || (!(allow & 8) && r.x + r.r > hw + e)) { KSTAT.face++; continue; }
      if (r.r * 2 < KIT_PX * d0) { KSTAT.lod++; continue; }
      if (pt.bayWin && r.z + r.r > hd - 0.05 && r.x + r.r > pt.bayWin.x0 && r.x - r.r < pt.bayWin.x1 && yt > pt.bayWin.y0 && yb < pt.bayWin.y1) { KSTAT.face++; continue; }
      rs.push(r);
    }
    KSTAT.kept += out.length;
    pt.kept = out; pt.keptR = rs;
  }

  /* ONE WORLD, ONE WALL COLOUR. A grammar paints in its own palette (a
     loft's red, a Seagram's bronze); the far HLOD paints this building in
     its district wall colour. So the kit's palette is scaled, per channel,
     until its AREA-WEIGHTED MEAN is the wall colour: the kit replaces a
     piece of painted wall with relief of the same average colour, and the
     near street averages to what the far tile shows. Every colour keeps its
     contrast to the others (stone trim stays paler than brick, iron stays
     dark). A palette too far from the wall for a sane gain (a bronze
     curtain wall on a limestone tower) is re-mapped instead: each colour
     becomes the wall colour at that colour's own lightness relative to the
     mean. Glass is not in it (dropped: the shader's glass shows). */
  function kitGain(parts, wall, bStyle) {
    let a = 0, mr = 0, mg = 0, mb = 0;
    for (const pt of parts) for (const bx of pt.kept) {
      const ex = bx[1] - bx[0], ey = bx[3] - bx[2], ez = bx[5] - bx[4];
      const ar = Math.max(ex * ey, ey * ez, ex * ez), c = bx[6];
      mr += ((c >> 16) & 255) * ar; mg += ((c >> 8) & 255) * ar; mb += (c & 255) * ar; a += ar;
    }
    const g = [1, 1, 1];
    g.lum = 0;
    if (!(a > 0)) return g;
    const m = [mr / a, mg / a, mb / a];
    const tight = bStyle === "stucco" || bStyle === "panel";
    let wild = false;
    for (let i = 0; i < 3; i++) {
      const wv = (wall >> (16 - i * 8)) & 255;
      let k = (wv + 3) / (m[i] + 3);
      if (tight) k = Math.max(0.80, Math.min(1.30, k));
      else if (k < 0.4 || k > 2.5) wild = true;
      g[i] = k;
    }
    if (wild && !tight) g.lum = (m[0] * 0.299 + m[1] * 0.587 + m[2] * 0.114) / 255 || 0.01;
    g.wall = wall;
    return g;
  }
  // what the tools read: per grammar, how far the gain had to go, and the
  // kit's area-weighted mean colour against the wall it stands on
  function kitColourNote(style, parts, g, wall) {
    const C = KSTAT.colour || (KSTAT.colour = {});
    const r = C[style] || (C[style] = { n: 0, gain: [0, 0, 0], remapped: 0, meanDiff: [0, 0, 0], area: 0 });
    r.n++;
    if (g.lum) r.remapped++;
    for (let i = 0; i < 3; i++) r.gain[i] += g.lum ? 1 : g[i];
    let a = 0; const m = [0, 0, 0];
    for (const pt of parts) for (const bx of pt.kept) {
      const ex = bx[1] - bx[0], ey = bx[3] - bx[2], ez = bx[5] - bx[4], ar = Math.max(ex * ey, ey * ez, ex * ez);
      const c = gained(bx[6], g);
      m[0] += ((c >> 16) & 255) * ar; m[1] += ((c >> 8) & 255) * ar; m[2] += (c & 255) * ar; a += ar;
    }
    if (a > 0) for (let i = 0; i < 3; i++) r.meanDiff[i] += m[i] / a - ((wall >> (16 - i * 8)) & 255);
  }
  function gained(c, g) {
    if (g.lum) {
      const k = Math.max(0.25, Math.min(1.8, lum8(c) / g.lum)), w = g.wall;
      const r = Math.min(255, Math.round(((w >> 16) & 255) * k)), gg = Math.min(255, Math.round(((w >> 8) & 255) * k)), b = Math.min(255, Math.round((w & 255) * k));
      return (r << 16) | (gg << 8) | b;
    }
    const r = Math.min(255, Math.round(((c >> 16) & 255) * g[0])), gg = Math.min(255, Math.round(((c >> 8) & 255) * g[1])), b = Math.min(255, Math.round((c & 255) * g[2]));
    return (r << 16) | (gg << 8) | b;
  }

  // ---- write it ----------------------------------------------------------
  // an axis-aligned box in the part's frame, y metres above the lot; a face
  // whose front is inside the shell (or the ground) is never written
  /* BURIED FACES. A facade is relief laid on relief: a flute on a pier, a
     pier on a recessed field, a spandrel between two piers. A face whose
     front is inside another kit box of the same building can never be seen
     (its neighbour's volume is solid), so it is not written. One box must
     cover the whole face; a 2 m spatial hash finds the candidates. */
  const KH = 2;
  let KI = null;                  // the index of the part being written
  function kitIndex(list) {
    const G = new Map(), BIG = [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const ix0 = Math.floor(b[0] / KH), ix1 = Math.floor(b[1] / KH), iy0 = Math.floor(b[2] / KH), iy1 = Math.floor(b[3] / KH);
      const iz0 = Math.floor(b[4] / KH), iz1 = Math.floor(b[5] / KH);
      if ((ix1 - ix0 + 1) * (iy1 - iy0 + 1) * (iz1 - iz0 + 1) > 300) { BIG.push(i); continue; }
      for (let ix = ix0; ix <= ix1; ix++) for (let iy = iy0; iy <= iy1; iy++) for (let iz = iz0; iz <= iz1; iz++) {
        const k = (ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791);
        let l = G.get(k); if (!l) G.set(k, l = []); l.push(i);
      }
    }
    return { B: list, G: G, BIG: BIG };
  }
  // face of box `self` on axis ax (0 x, 1 y, 2 z) at plane p, facing sg,
  // spanning [a0,a1] x [b0,b1] on the other two axes (in x,y,z order)
  function buried(self, ax, sg, p, a0, a1, b0, b1) {
    if (!KI) return false;
    const KB = KI.B, KBIG = KI.BIG;
    const e = 0.003, q = p + sg * 0.01;
    const px = ax === 0 ? q : (a0 + a1) / 2, py = ax === 1 ? q : ax === 0 ? (a0 + a1) / 2 : (b0 + b1) / 2, pz = ax === 2 ? q : (b0 + b1) / 2;
    const k = (Math.floor(px / KH) * 73856093) ^ (Math.floor(py / KH) * 19349663) ^ (Math.floor(pz / KH) * 83492791);
    const l = KI.G.get(k);
    const test = function (i) {
      if (i === self) return false;
      const B = KB[i];
      const lo = B[ax * 2], hi = B[ax * 2 + 1];
      if (sg > 0 ? (lo > p + e || hi < p + 0.008) : (hi < p - e || lo > p - 0.008)) return false;
      const ua = ax === 0 ? 2 : 0, va = ax === 2 ? 2 : 4;          // the face's two in-plane axes
      return B[ua] <= a0 + e && B[ua + 1] >= a1 - e && B[va] <= b0 + e && B[va + 1] >= b1 - e;
    };
    if (l) for (let j = 0; j < l.length; j++) if (test(l[j])) return true;
    for (let j = 0; j < KBIG.length; j++) if (test(KBIG[j])) return true;
    return false;
  }
  // flat >= 0: relief too shallow to see its sides at this level: only the
  // face on kit side `flat` is written. `self` = its index in the buried
  // index (-1: not indexed)
  function kitBox(pt, x0, x1, y0, y1, z0, z1, flat, self) {
    const Y0 = GY + y0, Y1 = GY + y1;
    const I = self >= 0;
    if (flat >= 0) {
      if (flat === 1) { if (!(I && buried(self, 2, 1, z1, x0, x1, y0, y1))) quad(x0, Y0, z1, x1, Y0, z1, x1, Y1, z1, x0, Y1, z1, 0, 0, 1, x0, y0, x1, y1); }
      else if (flat === 0) { if (!(I && buried(self, 2, -1, z0, x0, x1, y0, y1))) quad(x1, Y0, z0, x0, Y0, z0, x0, Y1, z0, x1, Y1, z0, 0, 0, -1, x1, y0, x0, y1); }
      else if (flat === 3) { if (!(I && buried(self, 0, 1, x1, y0, y1, z0, z1))) quad(x1, Y0, z1, x1, Y0, z0, x1, Y1, z0, x1, Y1, z1, 1, 0, 0, z1, y0, z0, y1); }
      else if (!(I && buried(self, 0, -1, x0, y0, y1, z0, z1))) quad(x0, Y0, z0, x0, Y0, z1, x0, Y1, z1, x0, Y1, z0, -1, 0, 0, z0, y0, z1, y1);
      return;
    }
    const hw = pt.w / 2, hd = pt.d / 2, e = 0.005, yb = pt.base, yt = pt.wallTop;
    const inX = x0 >= -hw - e && x1 <= hw + e, inZ = z0 >= -hd - e && z1 <= hd + e, inY = y0 >= yb - e && y1 <= yt + e;
    if (!(inX && inY && z1 >= -hd - e && z1 < hd - e) && !(I && buried(self, 2, 1, z1, x0, x1, y0, y1)))
      quad(x0, Y0, z1, x1, Y0, z1, x1, Y1, z1, x0, Y1, z1, 0, 0, 1, x0, y0, x1, y1);
    if (!(inX && inY && z0 > -hd + e && z0 <= hd + e) && !(I && buried(self, 2, -1, z0, x0, x1, y0, y1)))
      quad(x1, Y0, z0, x0, Y0, z0, x0, Y1, z0, x1, Y1, z0, 0, 0, -1, x1, y0, x0, y1);
    if (!(inZ && inY && x1 >= -hw - e && x1 < hw - e) && !(I && buried(self, 0, 1, x1, y0, y1, z0, z1)))
      quad(x1, Y0, z1, x1, Y0, z0, x1, Y1, z0, x1, Y1, z1, 1, 0, 0, z1, y0, z0, y1);
    if (!(inZ && inY && x0 > -hw + e && x0 <= hw + e) && !(I && buried(self, 0, -1, x0, y0, y1, z0, z1)))
      quad(x0, Y0, z0, x0, Y0, z1, x0, Y1, z1, x0, Y1, z0, -1, 0, 0, z0, y0, z1, y1);
    if (!(inX && inZ && y1 < yt - e && y1 > yb) && !(I && buried(self, 1, 1, y1, x0, x1, z0, z1)))
      quad(x0, Y1, z0, x1, Y1, z0, x1, Y1, z1, x0, Y1, z1, 0, 1, 0, x0, y1, x1, y1);
    if (!(y0 <= 0.05 || (inX && inZ && y0 > yb + e && y0 <= yt)) && !(I && buried(self, 1, -1, y0, x0, x1, z0, z1)))
      quad(x0, Y0, z1, x1, Y0, z1, x1, Y0, z0, x0, Y0, z0, 0, -1, 0, x0, y0, x1, y0);
  }
  // a works' own box: brick and ashlar as this file's walls have them, its glass as a glazed screen
  const FACED = { brick: M_BRICK, ashlar: M_STONE, metal: M_METAL };
  function ownBrush(pt, hex, seed) {
    const gl = pt.glass && pt.glass.has(hex);
    kitBrush(hex, seed, pt.fh, gl ? M_GLASSROOF : pt.faced && FACED[pt.faced[hex]] || M_KIT);
    if (gl) hexG(hex); else if (bMode !== M_KIT) bFl = F_BLANK;
  }
  function kitBrush(hex, seed, fh, mode) {
    hexC(hex); bMode = mode || M_KIT; bFl = 0; bFh = q10(fh); bBay = 10; bTop = 0; bBays = 0; bDoor = 255; bSeed = seed; bVar = 0;
  }
  // the storefront a shop's painted ground storey gets in 3D: a stall
  // riser, a post on every painted bay line, the head beam and a ledge
  // over the fascia. Wall colours, so it reads as the building's own frame.
  function kitStorefront(pt, seed, wall) {
    const hw = pt.w / 2, hd = pt.d / 2, fh = pt.fh;
    const gTop = Math.min(3.3, fh - 0.75), fTop = Math.min(gTop + 1.7, fh - 0.12);
    const post = shade(wall, 0.72), trim = shade(wall, 1.1);
    for (let s = 0; s < 4; s++) {
      if (!(pt.shops & (1 << s))) continue;
      const horiz = s < 2, out = (s === 0 || s === 2) ? -1 : 1, half = horiz ? hd : hw, span = horiz ? pt.w : pt.d;
      const n = pt.grid[s] || 1, step = span / n;
      const put = function (t0, t1, y0, y1, p0, p1) {
        const n0 = out > 0 ? half + p0 : -half - p1, n1 = out > 0 ? half + p1 : -half - p0;
        if (horiz) kitBox(pt, t0, t1, y0, y1, n0, n1, -1, -1); else kitBox(pt, n0, n1, y0, y1, t0, t1, -1, -1);
      };
      kitBrush(post, seed, fh);
      put(-span / 2 + 0.7, span / 2 - 0.7, 0, 0.35, 0, 0.1);                   // stall riser
      for (let i = 1; i < n; i++) {
        const t = -span / 2 + i * step;
        if (Math.abs(t) > span / 2 - 0.9) continue;
        put(t - 0.09, t + 0.09, 0.35, gTop, 0, 0.12);                          // mullion post
      }
      put(-span / 2 + 0.7, span / 2 - 0.7, gTop, gTop + 0.18, 0, 0.16);         // head beam
      kitBrush(trim, seed, fh);
      put(-span / 2 + 0.5, span / 2 - 0.5, fTop, fTop + 0.14, 0, 0.3);         // ledge over the fascia
    }
  }
  /* THE STREET DOOR IN THE NEAR RELIEF: the leaves the real building hangs (city/buildings.js makeDoorPanel: 1.6 m clear,
     2.25 m high), in the colour the grammar gives them, in a frame that stands out of the wall by a hand so that they
     sit back in it. Written into its cell's own mesh, so it costs no draw and goes with the building when the walk-in
     one takes over; that one is handed the same paint (P.doorPaint). */
  const DOOR_W = 1.6, DOOR_WOOD = [0x3e2616, 0x4c301c, 0x30201a, 0x4a3020], DOOR_PAIR = { brickhouse: 1, victorian: 1 };
  function kitDoor(P, i, b, pt, seed, lod) {
    const s = pt.doorSide, horiz = s < 2, out = (s === 0 || s === 2) ? -1 : 1, half = horiz ? pt.d / 2 : pt.w / 2;
    const def = CBZ.facadeDef(pt.style), shop = !!((pt.shops | pt.front) >> s & 1), low = b.type !== "office" && b.type !== "tower" && b.h < 2.5 * (b.fh || 3.2);
    const timber = !shop && !!(DOOR_PAIR[pt.style] || def && def.leaf === "timber" || low && !(def && def.door));
    const wood = !!(def && def.leaf === "timber"), T = DOOR_WOOD[(hq(b.x, b.z, 0x1d4) * 4) | 0];
    // (as the building hangs them: a public pair in stained wood, a house's in the paint its grammar picks, glass in dark metal)
    const paint = wood ? [T, shade(T, 1.9), 1] : timber ? (pt.paint || [shade(pt.wall, 0.5), shade(pt.wall, 0.7)]) : [0x2a2e33, 0x2a2e33], y0 = pt.doorY || 0.03, y1 = y0 + 2.2, W = DOOR_W / 2;
    const leaf = wood ? shade(T, 1.45) : paint[0];
    if (timber) (P.doorPaint || (P.doorPaint = {}))[i] = paint;
    const put = function (t0, t1, a, b, p1) {
      const n0 = out > 0 ? half : -half - p1, n1 = out > 0 ? half + p1 : -half;
      if (horiz) kitBox(pt, t0, t1, a, b, n0, n1, -1, -1); else kitBox(pt, n0, n1, a, b, t0, t1, -1, -1);
    };
    if (sealed(b)) {                                         // let down and padlocked: guides, hood, slats, bottom rail
      kitBrush(0x33363a, seed, pt.fh);
      for (const g of [-1, 1]) put(g > 0 ? W : -W - 0.12, g > 0 ? W + 0.12 : -W, y0 - 0.03, y1 + 0.02, 0.13);
      put(-W - 0.12, W + 0.12, y1 + 0.02, y1 + 0.32, 0.24); put(-W, W, y0, y0 + 0.09, 0.09);
      kitBrush(0x6d7274, seed, pt.fh); put(-W, W, y0, y1 + 0.02, 0.05);
      if (lod < 2) for (let y = y0 + 0.22, k = lod < 1 && !CBZ.isMobileDevice ? 0.13 : 0.3; y < y1 - 0.05; y += k) put(-W, W, y, y + k * 0.45, 0.07);
      return;
    }
    const near = lod < 1 && !CBZ.isMobileDevice, leaves = shop ? [[-W, W]] : [[-W, 0], [0, W]];
    kitBrush(shade(pt.wall, 0.42), seed, pt.fh);
    for (const g of [-1, 1]) put(g > 0 ? W : -W - 0.09, g > 0 ? W + 0.09 : -W, y0 - 0.03, y1 + 0.09, 0.14);        // the frame
    put(-W, W, y1, y1 + 0.09, 0.14);
    if (!pt.doorY) { kitBrush(shade(pt.wall, 1.12), seed, pt.fh); put(-W - 0.2, W + 0.2, y0 - 0.06, y0, 0.34); }    // the threshold
    kitBrush(leaf, seed, pt.fh);
    if (timber || lod >= 2) put(-W, W, y0, y1, 0.03);
    if (lod >= 2) return;
    for (const L of leaves) {
      const a = L[0] + 0.015, b = L[1] - 0.015, st = timber ? 0.12 : 0.075, free = shop ? b - 0.12 : L[0] < 0 ? b - 0.09 : a + 0.09;
      kitBrush(leaf, seed, pt.fh);
      put(a, a + st, y0, y1, 0.065); put(b - st, b, y0, y1, 0.065);
      put(a + st, b - st, y0, y0 + 0.2, 0.065); put(a + st, b - st, y1 - st, y1, 0.065);
      if (timber) {
        put(a + st, b - st, y0 + 0.92, y0 + 1.06, 0.065);
        kitBrush(paint[1], seed, pt.fh);
        if (near) for (const q of [[y0 + 0.28, y0 + 0.84], [y0 + 1.14, y1 - 0.2]]) put(a + st + 0.06, b - st - 0.06, q[0], q[1], 0.05);
      } else {
        kitBrush(0x26313a, seed, pt.fh, M_GLASSROOF); hexG(0x26313a);
        put(a + st, b - st, y0 + 0.2, y1 - st, 0.03);
      }
      if (near) { kitBrush(timber ? 0xb08a44 : 0xb9bcbe, seed, pt.fh); if (timber) put(free - 0.03, free + 0.03, y0 + 0.93, y0 + 1.05, 0.12); else put(free - 0.02, free + 0.02, y0 + 0.75, y0 + 1.45, 0.13); }
    }
  }
  /* ONE building, as a resumable state: every part run through its
     grammar and kept (one part per step), the palette fitted to the wall,
     then the boxes written a chunk at a time. kitStep returns true when the
     building is done; it stops as soon as `end` passes, so a 40-storey deco
     tower never lands in one frame. Only this job owns the writer while it
     is unfinished (job()/runJob's lock), so the frame, the brush and the
     buried-face index are simply restored on resume. */
  let KIT_ANCHOR = null;
  function kitBegin(P, b, mask, lod) {
    const parts = kitParts(P, b, mask);
    if (!parts) return null;
    const A = KIT_ANCHOR;
    for (const pt of parts) {
      pt.wall = b.wall; pt.lite = !!pt.own && (lod >= 2 || !!CBZ.isMobileDevice);
      if (A) pt.anchor = { y: A.y - GY, slack: A.slack };
    }
    return { b: b, parts: parts, lod: lod, seed: seedOf(b), pi: 0, ph: 0, g: null, wi: 0, wb: 0, idx: null };
  }
  const KIT_CHUNK = 48;
  function kitStep(S, end, J) {
    const parts = S.parts;
    // run, then keep, each part: each its own step
    while (S.pi < parts.length) {
      const pt = parts[S.pi];
      if (S.ph === 0) { kitRun(pt, S.b); S.ph = 1; }
      else { kitKeep(pt, S.lod); pt.boxes = pt.rounds = null; S.ph = 0; S.pi++; }
      if (now() >= end) return false;
    }
    if (!S.g && parts[0].own) S.g = [1, 1, 1];
    if (!S.g) { S.g = kitGain(parts, S.b.wall, S.b.style); kitColourNote(parts[0].style, parts, S.g, S.b.wall); }
    const g = S.g, seed = S.seed;
    while (S.wi < parts.length) {
      const pt = parts[S.wi], K = pt.kept;
      frame(pt.x, pt.z, pt.rot, pt);
      if (!S.idx) {
        S.idx = kitIndex(K);
        if (K.length > KIT_CHUNK && now() >= end) { frame(0, 0, 0); return false; }
      }
      KI = S.idx;
      let last = -1;
      while (S.wb < K.length) {
        const stop = Math.min(K.length, S.wb + KIT_CHUNK);
        for (let i = S.wb; i < stop; i++) {
          const bx = K[i];
          if (bx[6] !== last) { last = bx[6]; if (pt.own) ownBrush(pt, last, seed); else kitBrush(gained(last, g), seed, pt.fh); }
          kitBox(pt, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], bx[7], i);
        }
        S.wb = stop;
        if (nv > KIT_FLUSH_V && J) kitFlush(J);
        if (S.wb < K.length && now() >= end) { KI = null; frame(0, 0, 0); return false; }
      }
      KI = null;
      for (const r of pt.keptR) {
        kitBrush(gained(r.col, g), seed, pt.fh, r.k === 4 ? M_LAMP : M_KIT);
        if (r.k === 1) cylinder(r.x, r.z, r.r, GY + r.y, GY + r.y + r.h, 8);
        else if (r.k === 2) pyramid(r.x, r.z, r.r, 0.02, GY + r.y, GY + r.y + r.h);
        else if (r.k === 3) dome(r.x, r.z, r.r, GY + r.y, r.r, 8);
        else if (r.k === 0) dome(r.x, r.z, r.r, GY + r.y - r.r, r.r * 2, 6);
        else kitBox(pt, r.x - r.r, r.x + r.r, r.y - r.r, r.y + r.r, r.z - r.r, r.z + r.r, -1, -1);
      }
      if (pt.shops) kitStorefront(pt, seed, pt.wall);
      else if (pt.front) { pt.shops = pt.front; kitStorefront(pt, seed, pt.wall); pt.shops = 0; }
      if (pt.leaf && J && S.b.h > 2.9) kitDoor(J.P, J.kb.i, S.b, pt, seed, S.lod | 0);
      if (pt.sign && pt.name && J) (J.signs || (J.signs = [])).push([J.kb.i, pt, S.b]);
      frame(0, 0, 0);
      pt.kept = pt.keptR = null;
      S.wi++; S.wb = 0; S.idx = null;
    }
    return true;
  }
  // the cells of a plan: every dressable building, by its centre
  function* kitPrepare(P, masks, root) {
    const byKey = new Map();
    const B = P.bldgs;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if ((i & 255) === 255) yield;
      if (!kitGrammar(P, vbOf(P, i))) continue;
      const ix = Math.floor(b.x / KIT_CELL), iz = Math.floor(b.z / KIT_CELL), key = ix + "," + iz;
      let c = byKey.get(key);
      if (!c) {
        c = { key: key, ix: ix, iz: iz, x0: ix * KIT_CELL, z0: iz * KIT_CELL, x1: (ix + 1) * KIT_CELL, z1: (iz + 1) * KIT_CELL,
          idx: [], masks: masks, root: root || null, meshes: null, chunks: 0, built: false, kit: true, name: P.id };
        byKey.set(key, c);
      }
      c.idx.push(i);
      // a building on a cell edge overhangs it: the streamer measures the
      // cell's real extent
      const r = Math.hypot(b.w, b.d) / 2 + KIT_REACH;
      c.x0 = Math.min(c.x0, b.x - r); c.x1 = Math.max(c.x1, b.x + r); c.z0 = Math.min(c.z0, b.z - r); c.z1 = Math.max(c.z1, b.z + r);
    }
    return Array.from(byKey.values()).sort(function (a, b) { return a.iz - b.iz || a.ix - b.ix; });
  }
  /* THE NAME, city/shop_signs.js's own letters on the grammar's panel. A building keeps its far sign: the cell takes it in and lets it go. */
  const SIGNS = new WeakMap();
  const lamp8 = function (hex) { const f = function (s) { const c = ((hex >> s) & 255) / 255; return Math.round(Math.min(1, c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878)) * 255); }; return (f(16) << 16) | (f(8) << 8) | f(0); };
  function nameMesh(q, on, text, style) {
    const pale = lum8(on) > 0.3, stone = style === "civichall" || style === "brickworks";
    return CBZ.shopSign.mesh({ style: stone ? "pin" : "letters", text: text, w: q.w, h: q.h, back: 0, letter: q.h * (stone ? 0.5 : 0.6), maxText: q.w - 0.3,
      panel: on, face: stone || pale ? 0x1c1d20 : 0xd9d5c8, trim: 0x121314 });
  }
  // the same name on the real building (its group's own frame): made anew each time that building is raised (what a building takes down with it is let go for good)
  function shellSign(b0, built, style) {
    const q = built.kitSign, text = worksName(b0); if (!q || !text || !CBZ.shopSign) return null;
    const m = nameMesh(q, lamp8(q.on != null ? q.on : built.color || 0x8b8f94), text, style); m.name = "metro sign"; m.raycast = noRaycast; m.userData.shopSign = true;
    const s = q.s, n = (s < 2 ? built.d : built.w) / 2 + q.proj + 0.012;
    m.position.set(s < 2 ? 0 : s === 3 ? n : -n, q.y, s < 2 ? (s === 1 ? n : -n) : 0);
    m.rotation.y = [Math.PI, 0, -Math.PI / 2, Math.PI / 2][s];
    built.group.add(m);
    return m;
  }
  function signFor(P, i, pt, b) {
    let m = SIGNS.get(P.bldgs[i]); if (m) return m;
    const q = pt.sign, s = q.s, n = (s < 2 ? pt.d : pt.w) / 2 + q.proj + 0.012, lx = s < 2 ? 0 : s === 3 ? n : -n, lz = s < 2 ? (s === 1 ? n : -n) : 0, c = Math.cos(pt.rot || 0), k = Math.sin(pt.rot || 0);
    m = nameMesh(q, lamp8(q.on != null ? q.on : pt.wall), pt.name, pt.style);
    m.position.set(pt.x + lx * c + lz * k, GY + (+b.y || 0) + q.y, pt.z - lx * k + lz * c);
    m.rotation.y = (pt.rot || 0) + [Math.PI, 0, -Math.PI / 2, Math.PI / 2][s];
    m.name = "metro sign"; m.raycast = noRaycast; m.matrixAutoUpdate = false; m.updateMatrix();
    SIGNS.set(P.bldgs[i], m);
    return m;
  }
  function cellSigns(P, cell, list) {
    for (const q of cell.signs || []) if (q[1].parent) q[1].parent.remove(q[1]);
    cell.signs = null; cell.plan = P;
    if (!list || !cell.root || !CBZ.shopSign) return;
    cell.signs = list.map(function (l) { return [l[0], signFor(P, l[0], l[1], l[2])]; });
    for (const q of cell.signs) { q[1].visible = false; cell.root.add(q[1]); }
  }
  // (its letters stand on the relief: where that is out of the wall. x, z: the eye)
  function lightSigns(cell, x, z) {
    const cut = cell.plan && cell.plan.__cut;
    for (const q of cell.signs || []) {
      if (x != null) q[2] = Math.hypot(q[1].position.x - x, q[1].position.z - z, KIT_U.value.z) < KIT_U.value.x + 4;
      q[1].visible = !!cell.shown && !!q[2] && !(cut && cut.has(q[0]));
    }
  }
  function kitMesh(cell, k) {
    if (!cell.readyU) { cell.readyU = { value: 0 }; cell.mat = makeMaterial({ ready: cell.readyU }); }
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), cell.mat);
    mesh.name = "metro-facades:" + cell.name + ":" + cell.key + ":" + k;
    mesh.position.set(((cell.ix + 0.5) * KIT_CELL), 0, ((cell.iz + 0.5) * KIT_CELL));
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    // relief that casts its own shadow is the point of it (a pier shading
    // the window beside it); metro.js lets only the near cells cast
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = true;
    mesh.raycast = noRaycast;                  // bullets and LOS hit the building colliders
    mesh.userData = { metroFacades: cell.key };
    mesh.visible = false;
    if (cell.root) cell.root.add(mesh);
    return mesh;
  }
  // a cell's meshes: shown / cast shadows (metro.js)
  function showKit(cell, on, shadow) {
    const ms = cell.meshes;
    if (cell.shown !== !!on || on) { cell.shown = !!on; lightSigns(cell); }
    if (!ms) return;
    for (let k = 0; k < ms.length; k++) {
      const v = on && k < (cell.chunks | 0);
      if (ms[k].visible !== v) ms[k].visible = v;
      if (ms[k].castShadow !== !!shadow) ms[k].castShadow = !!shadow;
    }
  }
  function disposeKit(P, cell) {
    if (!cell) return;
    if (JOB && JOB.tile === cell) { JOB = null; COLS = null; REF = null; KI = null; nv = 0; ni = 0; }
    const bx = (cell.ix + 0.5) * KIT_CELL, bz = (cell.iz + 0.5) * KIT_CELL;
    for (const m of cell.meshes || []) {
      const old = m.geometry;
      m.geometry = new THREE.BufferGeometry();
      if (old) old.dispose();
      setMaterialOne(m, Array.isArray(m.material) ? m.material[0] : m.material);
      m.position.set(bx, 0, bz);
      m.scale.set(1, 1, 1);
      m.updateMatrix();
      m.visible = false;
    }
    cellSigns(null, cell, null); cell.shown = false;
    cell.built = false; cell.chunks = 0; cell.kitChunkRngs = null; cell.kitDirty = false;
  }

  // ---------------------------------------------------------------------
  //  PREPARE: per tile, two empty meshes — the NEAR tile (every detail,
  //  colliders) and the FAR tile (the same buildings merged as their true
  //  massing, no colliders). No building geometry is written here.
  // ---------------------------------------------------------------------
  function roofReach(b) {
    if (b.roof === "spire" && b.type === "tower") return b.h + Math.max(28, 0.2 * b.h) + 12;
    if (b.type === "clocktower") return b.h + 16;
    if (b.type === "stadium") return 64;
    return b.h + 8;
  }
  function noRaycast() {}
  function tileMesh(P, t, name, far) {
    const g = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(g, material());
    mesh.name = "metro-fabric" + (far ? "-far:" : ":") + name + ":" + t.key;
    mesh.position.set((t.x0 + t.x1) / 2, 0, (t.z0 + t.z1) / 2);
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    // the far tile is past the shadow camera's reach by construction (it is
    // only drawn where the near tile is not), so it never enters the
    // shadow pass; it still RECEIVES so it shares the near tile's program
    mesh.castShadow = !far; mesh.receiveShadow = true; mesh.frustumCulled = true;
    mesh.userData = { metro: P.id, metroTile: t.key };
    if (far) {
      mesh.userData.metroFar = true;
      // its vertex arrays are freed once on the GPU (below): nothing may
      // raycast it (bullets and LOS hit the near tile's colliders anyway)
      mesh.raycast = noRaycast;
    }
    mesh.visible = false;                       // nothing to draw until a build fills it
    g.boundingSphere = t.sphere.clone();
    return mesh;
  }
  function prepare(P, opts) { const it = prepareSteps(P, opts); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  // (the same a piece at a time: a phone readies a city it has just begun to see, city/metro.js)
  function* prepareSteps(P, opts) {
    opts = opts || {};
    const T = opts.tile || 800, name = opts.name || P.id;
    const m = material();
    yield* variantSteps(P); yield;
    const masks = streetMasks(P); yield;
    const byKey = new Map();
    const tileOf = function (x, z) {
      const ix = Math.floor(x / T), iz = Math.floor(z / T), key = ix + "," + iz;
      let t = byKey.get(key);
      if (!t) {
        t = { key: key, ix: ix, iz: iz, x0: ix * T, z0: iz * T, x1: (ix + 1) * T, z1: (iz + 1) * T, idx: [], stations: [], built: false, farBuilt: false,
          mesh: null, far: null, bx0: 1e9, bx1: -1e9, bz0: 1e9, bz1: -1e9, by1: 0, masks: masks, tileSize: T };
        byKey.set(key, t);
      }
      return t;
    };
    const B = P.bldgs;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], t = tileOf(b.x, b.z), r = Math.hypot(b.w, b.d) / 2 + 4;
      t.idx.push(i);
      if (b.x - r < t.bx0) t.bx0 = b.x - r; if (b.x + r > t.bx1) t.bx1 = b.x + r;
      if (b.z - r < t.bz0) t.bz0 = b.z - r; if (b.z + r > t.bz1) t.bz1 = b.z + r;
      t.by1 = Math.max(t.by1, GY + (+b.y || 0) + roofReach(b));
      if ((i & 511) === 511) yield;
    }
    for (let i = 0; i < (P.stations || []).length; i++) {
      const s = P.stations[i], t = tileOf(s.x, s.z), r = Math.hypot(s.w, s.d) / 2 + 2;
      t.stations.push(i);
      t.bx0 = Math.min(t.bx0, s.x - r); t.bx1 = Math.max(t.bx1, s.x + r); t.bz0 = Math.min(t.bz0, s.z - r); t.bz1 = Math.max(t.bz1, s.z + r);
      t.by1 = Math.max(t.by1, GY + 24);
    }
    const tiles = Array.from(byKey.values()).sort(function (a, b) { return a.iz - b.iz || a.ix - b.ix; });
    for (const t of tiles) {
      t.sphere = tileSphere(t);
      t.mesh = tileMesh(P, t, name, false);
      t.far = tileMesh(P, t, name, true);
      if (opts.root) { opts.root.add(t.mesh); opts.root.add(t.far); }
      yield;
    }
    // the facade cells (no geometry, no mesh until one streams in)
    let kit = [];
    if (!opts.noKit) { try { kit = yield* kitPrepare(P, masks, opts.root); } catch (e) { if (typeof console !== "undefined") console.warn("[metro_fabric] facade cells", e); } }
    // what city/metro_promote.js needs to find one building's tile and cells
    P.__mfByKey = byKey; P.__mfT = T; P.__mfKit = kit;
    /* a building appended to P.bldgs after prepare (city/metro.js BUILT: a
       shell nobody planned) joins its tile; returns { tile, fresh } (fresh: a
       tile that did not exist, its meshes now under opts.root) */
    const add = function (i) {
      const b = B[i];
      if (!b) return null;
      const had = byKey.has(Math.floor(b.x / T) + "," + Math.floor(b.z / T));
      const t = tileOf(b.x, b.z), r = Math.hypot(b.w, b.d) / 2 + 4;
      t.idx.push(i);
      if (b.x - r < t.bx0) t.bx0 = b.x - r; if (b.x + r > t.bx1) t.bx1 = b.x + r;
      if (b.z - r < t.bz0) t.bz0 = b.z - r; if (b.z + r > t.bz1) t.bz1 = b.z + r;
      t.by1 = Math.max(t.by1, GY + (+b.y || 0) + roofReach(b));
      t.sphere = tileSphere(t);
      if (!had) {
        t.mesh = tileMesh(P, t, name, false);
        t.far = tileMesh(P, t, name, true);
        if (opts.root) { opts.root.add(t.mesh); opts.root.add(t.far); }
        tiles.push(t);
      } else {
        if (t.mesh && t.mesh.geometry && !t.built) t.mesh.geometry.boundingSphere = t.sphere.clone();
        if (t.far && t.far.geometry && !t.farBuilt) t.far.geometry.boundingSphere = t.sphere.clone();
      }
      if (P.__mfVar) { delete P.__mfVar; _varPlans.delete(P); }
      return { tile: t, fresh: !had };
    };
    return { tiles: tiles, material: m, kit: kit, add: add };
  }
  function tileSphere(t) {
    const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2;
    const ex = Math.max(Math.abs(t.bx0 - cx), Math.abs(t.bx1 - cx)), ez = Math.max(Math.abs(t.bz0 - cz), Math.abs(t.bz1 - cz));
    const cy = t.by1 / 2;
    return new THREE.Sphere(new THREE.Vector3(0, cy, 0), Math.sqrt(ex * ex + ez * ez + cy * cy) + 1);
  }

  // ---------------------------------------------------------------------
  //  BUILD ONE TILE — as a JOB that can run in slices across frames.
  //  One job owns the writer at a time (metro.js runs them serially), so a
  //  slice just stops between two buildings and the next slice carries on
  //  where the arrays left off. Synchronous callers (tools, node) run a job
  //  to the end in one go.
  // ---------------------------------------------------------------------
  let JOB = null;
  let _trimTimer = 0;
  function cancelTrim() {
    if (_trimTimer) { try { clearTimeout(_trimTimer); } catch (e) {} _trimTimer = 0; }
  }
  function scheduleTrim() {
    if (typeof setTimeout !== "function") return;
    if (_trimTimer) clearTimeout(_trimTimer);
    const delay = CBZ.deviceClass === "phone" ? 150 : 250;
    _trimTimer = setTimeout(function () { _trimTimer = 0; if (!JOB) trim(); }, delay);
  }
  // far: false = the near tile, true = the far HLOD, "kit" = a facade cell
  function job(P, tile, far) {
    cancelTrim();
    if (JOB) runJob(JOB, Infinity);            // a sync caller cut in: finish the one in flight first
    const kit = far === "kit";
    const J = { P: P, tile: tile, far: far === true, kit: kit, ids: far === true && !!P.farIds, lod: kit ? (tile.lod | 0) : 0, anchor: kit ? tile.anchor || null : null,
      chunks: kit ? [] : null, chunkRngs: kit ? [] : null, curRng: kit ? [] : null, vbase: 0, k: 0, st: 0, ms: 0, done: false, result: null, marks: null,
      // per building: [index, first index entry, end index entry, first collider, end collider]
      rng: kit ? null : [], vcuts: kit ? null : [] };
    JOB = J;
    nv = 0; ni = 0;
    if (kit) { oX = (tile.ix + 0.5) * KIT_CELL; oZ = (tile.iz + 0.5) * KIT_CELL; }
    else { oX = (tile.x0 + tile.x1) / 2; oZ = (tile.z0 + tile.z1) / 2; }
    COLS = []; REF = kit ? null : far ? tile.far : tile.mesh;
    WN = 0;
    return J;
  }
  // run up to `budget` ms of a job; returns the job's result when it finishes
  function runJob(J, budget) {
    if (J.done) return J.result;
    if (JOB !== J) throw new Error("metro_fabric: job run out of order");
    const t0 = now(), end = t0 + (budget > 0 ? budget : 0);
    const P = J.P, tile = J.tile, B = P.bldgs, masks = tile.masks || streetMasks(P);
    // (a building appended after prepare has no street mask: 0, no shop face)
    const stations = J.kit ? [] : tile.stations;
    FAR = J.far;
    IDS = !!J.ids;
    if (IDS && (!FID || FID.length < CAP)) { const f = new Uint16Array(Math.max(CAP, 65536)); if (FID) { f.set(FID.subarray(0, Math.min(FID.length, f.length))); CBZ.giveBack(FID); } FID = f; }
    try {
      if (J.kit) {
        // a facade cell: one building at a time, resumable inside it
        KIT_ANCHOR = J.anchor;
        while (J.kb || J.k < tile.idx.length) {
          if (!J.kb) {
            const i = tile.idx[J.k++];
            if (P.__cut && P.__cut.has(i)) continue;      // promoted (city/metro_promote.js): drawn on its own
            try { J.kb = kitBegin(P, vbOf(P, i), masks[i], J.lod); } catch (e) { J.kb = null; if (typeof console !== "undefined") console.warn("[metro_fabric] facade", B[i] && B[i].id, e); }
            if (!J.kb) continue;
            J.kb.i = i; J.kb.v0 = J.vbase + nv; J.kb.i0 = ni;
          }
          let done = true;
          try { done = kitStep(J.kb, end, J); } catch (e) { done = true; KI = null; if (typeof console !== "undefined") console.warn("[metro_fabric] facade", J.kb.b && J.kb.b.id, e); }
          frame(0, 0, 0);
          if (done) {
            if (ni > J.kb.i0) (J.curRng || (J.curRng = [])).push(J.kb.i, J.kb.i0, ni, 0, 0);
            if (J.marks) J.marks.push(J.kb.i, J.kb.v0, J.vbase + nv);
            J.kb = null;
          }
          if (nv > KIT_FLUSH_V) kitFlush(J);
          if (now() >= end) break;
        }
        KIT_ANCHOR = null;
      } else while (J.k < tile.idx.length) {
        const i = tile.idx[J.k++];
        const v0 = nv, i0 = ni, c0 = COLS ? COLS.length : 0;
        const vb = vbOf(P, i), own = P.bldgs[i];
        if (own && own.look) { own.look(); if (vb !== own) { vb.wall = own.wall; vb.style = own.style; } }      // (what its street puts over its paint: metro.js fabricOf)
        BVAR = vb.v ? vb.v.vbits | 0 : 0;
        tY = +vb.y || 0; bId = vb.slot != null ? vb.slot : i; YARD_RUN = null;
        try { emit(P, vb, masks[i]); }
        catch (e) { if (typeof console !== "undefined") console.warn("[metro_fabric] building", B[i] && B[i].id, e); }
        BVAR = 0; tY = 0;
        frame(0, 0, 0);
        if (J.marks) J.marks.push(i, v0, nv);
        if (J.rng) {
          const c1 = COLS ? COLS.length : 0, Y = YARD_RUN && YARD_RUN.length === 4 ? YARD_RUN : null;
          // a terrace's yard is a run of its own under the id -1 - i: never cut
          if (Y) J.rng.push(i, i0, Y[0], c0, Y[1], -1 - i, Y[0], Y[2], Y[1], Y[3], i, Y[2], ni, Y[3], c1);
          else J.rng.push(i, i0, ni, c0, c1);
        }
        YARD_RUN = null;
        if (J.vcuts) J.vcuts.push(nv, ni, J.rng ? J.rng.length : 0);
        if (now() >= end) break;
      }
      if (J.k >= tile.idx.length) while (J.st < stations.length) {
        station(P, P.stations[stations[J.st++]]); frame(0, 0, 0);
        if (J.vcuts) J.vcuts.push(nv, ni, J.rng ? J.rng.length : 0);
        if (now() >= end) break;
      }
    } finally { FAR = false; IDS = false; tY = 0; }
    J.ms += now() - t0;
    if (J.k < tile.idx.length || J.kb || J.st < stations.length) return null;
    J.done = true;
    J.result = finish(J);
    JOB = null;
    scheduleTrim();
    return J.result;
  }
  function freeArray() { this.array = null; }
  function boundsOf(v0, v1) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    const end = v1 * 3;
    for (let k = v0 * 3; k < end; k += 3) {
      const x = POS[k], y = POS[k + 1], z = POS[k + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    return { x0: x0, x1: x1, y0: y0, y1: y1, z0: z0, z1: z1 };
  }
  function quantFromBounds(B, quantLim) {
    if (!quantLim) return null;
    const maxHalf = Math.max((B.x1 - B.x0) * 0.5, (B.y1 - B.y0) * 0.5, (B.z1 - B.z0) * 0.5);
    if (!isFinite(maxHalf) || maxHalf > quantLim) return null;
    return { cx: (B.x0 + B.x1) * 0.5, cy: (B.y0 + B.y1) * 0.5, cz: (B.z0 + B.z1) * 0.5, s: Math.max(maxHalf, 1) };
  }
  // a slice [v0, v1) / [i0, i1) of the writer's arrays as a packed geometry
  // with local normalized Int16 position (6 B/vert vs 12 B/vert) and Uint16 index
  function writtenSlice(v0, v1, i0, i1, sphere, free, ids, qOverride, quantLim) {
    const g = new THREE.BufferGeometry();
    const cntV = v1 - v0, cntI = i1 - i0;
    if (!cntV || !POS) {
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(0), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(0), 4, true));
      g.setAttribute("aMfC", new THREE.BufferAttribute(new Uint8Array(0), 4, true));
      g.setAttribute("aMfG", new THREE.BufferAttribute(new Uint8Array(0), 4, true));
      g.setAttribute("aMfP", new THREE.BufferAttribute(new Uint8Array(0), 4, false));
      g.setAttribute("aMfU", new THREE.BufferAttribute(new Int16Array(0), 4, false));
      if (ids) g.setAttribute("aFarId", new THREE.BufferAttribute(new Uint16Array(0), 1, false));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(0), 1));
      if (sphere) g.boundingSphere = sphere.clone();
      return { g: g, bytes: 0, vertices: 0, triangles: 0, q: null };
    }
    const B = boundsOf(v0, v1);
    const q = qOverride !== undefined ? qOverride : quantFromBounds(B, quantLim);
    let posAttr;
    if (q) {
      const inv = 32767 / q.s, cx = q.cx, cy = q.cy, cz = q.cz;
      const qpos = new Int16Array(cntV * 3);
      for (let k = 0, s3 = v0 * 3; k < qpos.length; k += 3, s3 += 3) {
        const a = Math.round((POS[s3] - cx) * inv);
        const b = Math.round((POS[s3 + 1] - cy) * inv);
        const c = Math.round((POS[s3 + 2] - cz) * inv);
        qpos[k] = a < -32767 ? -32767 : a > 32767 ? 32767 : a;
        qpos[k + 1] = b < -32767 ? -32767 : b > 32767 ? 32767 : b;
        qpos[k + 2] = c < -32767 ? -32767 : c > 32767 ? 32767 : c;
      }
      posAttr = new THREE.BufferAttribute(qpos, 3, true);
      const invS = 1 / q.s;
      g.boundingBox = new THREE.Box3(
        new THREE.Vector3((B.x0 - cx) * invS, (B.y0 - cy) * invS, (B.z0 - cz) * invS),
        new THREE.Vector3((B.x1 - cx) * invS, (B.y1 - cy) * invS, (B.z1 - cz) * invS)
      );
      g.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(((B.x0 + B.x1) * 0.5 - cx) * invS, ((B.y0 + B.y1) * 0.5 - cy) * invS, ((B.z0 + B.z1) * 0.5 - cz) * invS),
        Math.hypot(B.x1 - B.x0, B.y1 - B.y0, B.z1 - B.z0) * 0.5 * invS + 0.5 * invS
      );
    } else {
      posAttr = new THREE.BufferAttribute(POS.slice(v0 * 3, v1 * 3), 3);
      g.boundingBox = new THREE.Box3(new THREE.Vector3(B.x0, B.y0, B.z0), new THREE.Vector3(B.x1, B.y1, B.z1));
      g.boundingSphere = new THREE.Sphere(
        new THREE.Vector3((B.x0 + B.x1) * 0.5, (B.y0 + B.y1) * 0.5, (B.z0 + B.z1) * 0.5),
        Math.hypot(B.x1 - B.x0, B.y1 - B.y0, B.z1 - B.z0) * 0.5 + 0.5
      );
    }
    const attrs = [
      ["position", posAttr],
      ["normal", new THREE.BufferAttribute(NRM.slice(v0 * 4, v1 * 4), 4, true)],
      ["aMfC", new THREE.BufferAttribute(AC.slice(v0 * 4, v1 * 4), 4, true)],
      ["aMfG", new THREE.BufferAttribute(AG.slice(v0 * 4, v1 * 4), 4, true)],
      ["aMfP", new THREE.BufferAttribute(AP.slice(v0 * 4, v1 * 4), 4, false)],
      ["aMfU", new THREE.BufferAttribute(AU.slice(v0 * 4, v1 * 4), 4, false)],
    ];
    if (ids) attrs.push(["aFarId", new THREE.BufferAttribute(FID ? FID.slice(v0, v1) : new Uint16Array(cntV), 1, false)]);
    for (const a of attrs) g.setAttribute(a[0], a[1]);
    let index;
    if (cntV <= 65535) {
      index = new Uint16Array(cntI);
      if (v0 === 0) for (let k = 0; k < cntI; k++) index[k] = IDX[i0 + k];
      else for (let k = 0; k < cntI; k++) index[k] = IDX[i0 + k] - v0;
    } else {
      index = new Uint32Array(cntI);
      if (v0 === 0) for (let k = 0; k < cntI; k++) index[k] = IDX[i0 + k];
      else for (let k = 0; k < cntI; k++) index[k] = IDX[i0 + k] - v0;
    }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    // THE FAR TILE (AND STREAMED / MOBILE NEAR TILES + FACADE CELLS) KEEP NO
    // CPU COPY via CBZ.gpuOnlyAttrs (which drops CPU arrays safely after upload
    // while supporting transparent WebGL2 readback if farcull/cut ever re-uploads).
    if (CBZ.gpuOnlyAttrs) {
      const dropNames = (free && FREE_FAR)
        ? (ids ? ["position", "normal", "aMfC", "aMfG", "aMfP", "aMfU", "aFarId", "index"] : ["position", "normal", "aMfC", "aMfG", "aMfP", "aMfU", "index"])
        : (ids ? ["normal", "aMfC", "aMfG", "aMfP", "aMfU", "aFarId"] : ["normal", "aMfC", "aMfG", "aMfP", "aMfU"]);
      CBZ.gpuOnlyAttrs(g, dropNames);
    }
    const bytes = cntV * ((q ? 6 : 12) + 4 + 4 + 4 + 4 + 8 + (ids ? 2 : 0)) + index.byteLength;
    return { g: g, bytes: bytes, vertices: cntV, triangles: cntI / 3, q: q };
  }
  function writtenGeometry(sphere, free, ids, quantLim) {
    return writtenSlice(0, nv, 0, ni, sphere, free, ids, undefined, quantLim);
  }
  function applyMeshQuant(mesh, baseX, baseZ, q) {
    if (q) {
      mesh.position.set(baseX + q.cx, q.cy, baseZ + q.cz);
      mesh.scale.setScalar(q.s);
    } else {
      mesh.position.set(baseX, 0, baseZ);
      mesh.scale.set(1, 1, 1);
    }
    mesh.updateMatrix();
  }
  function clearExtraChunks(mesh) {
    const ch = mesh && mesh._mfChunks;
    if (!ch || !ch.length) return;
    for (let i = 0; i < ch.length; i++) {
      const m = ch[i];
      if (m.parent) m.parent.remove(m);
      if (m.geometry) m.geometry.dispose();
    }
    mesh._mfChunks = null;
  }
  /* A FACADE CELL IS WRITTEN IN CHUNKS. Once the writer holds KIT_FLUSH_V
     vertices they become a finished geometry (16-bit index, ~2 MB) and the
     writer starts over, so no single frame copies or uploads a whole dense
     CBD cell. The chunks are handed to the cell's meshes together when the
     cell is done: the old level stays on screen until the new one is whole. */
  const KIT_FLUSH_V = 60000;
  function kitFlush(J) {
    if (!nv) return;
    if (J.kb && ni > J.kb.i0) (J.curRng || (J.curRng = [])).push(J.kb.i, J.kb.i0, ni, 0, 0);
    const w = writtenGeometry(null, true, false, 160);
    J.chunks.push(w);
    if (J.chunkRngs) J.chunkRngs.push(J.curRng || []);
    J.curRng = [];
    J.vbase += nv;
    nv = 0; ni = 0;
    if (J.kb) J.kb.i0 = 0;
  }
  function finish(J) {
    const t0 = now(), tile = J.tile, far = J.far, kit = J.kit;
    if (kit) return finishKit(J, t0);
    const mesh = far ? tile.far : tile.mesh;
    clearExtraChunks(mesh);
    const baseX = (tile.x0 + tile.x1) / 2, baseZ = (tile.z0 + tile.z1) / 2;
    // (the streamed/phone city drops a NEAR tile's JS copy after upload too:
    // it is never raycast either (its colliders are boxes, COLS), and metro
    // tiles a drive passed held ~50 MB of JS after it, memscope/abtrack)
    const free = far || !!(CBZ.slice && CBZ.slice.stream) || !!CBZ.isMobileDevice;
    if (free && FREE_FAR) mesh.raycast = noRaycast;
    let totalBytes = 0, totalTris = 0;
    let chunkRngs = null;
    if (nv > 65535 && !J.ids && J.vcuts && J.vcuts.length) {
      // Split dense >65535-vert tiles at building boundaries into Uint16 chunks
      // sharing one uniform mesh.scale/position so child chunks inherit cleanly.
      const gq = quantFromBounds(boundsOf(0, nv), 600);
      applyMeshQuant(mesh, baseX, baseZ, gq);
      const splits = [];
      let cv0 = 0, ci0 = 0, cr0 = 0, pv = 0, pi = 0, pr = 0;
      const vc = J.vcuts;
      for (let k = 0; k < vc.length; k += 3) {
        const ev = vc[k], ei = vc[k + 1], er = vc[k + 2];
        if (ev - cv0 > 65535 && pv > cv0) {
          splits.push([cv0, pv, ci0, pi, cr0, pr]);
          cv0 = pv; ci0 = pi; cr0 = pr;
        }
        pv = ev; pi = ei; pr = er;
      }
      if (nv > cv0 || ni > ci0) splits.push([cv0, nv, ci0, ni, cr0, J.rng ? J.rng.length : 0]);
      const baseMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const extras = [];
      chunkRngs = [];
      for (let s = 0; s < splits.length; s++) {
        const sp = splits[s];
        const w = writtenSlice(sp[0], sp[1], sp[2], sp[3], s === 0 ? tile.sphere : null, free, false, gq, 0);
        totalBytes += w.bytes; totalTris += w.triangles;
        const lr = [];
        if (J.rng) {
          for (let r = sp[4]; r < sp[5]; r += 5) lr.push(J.rng[r], J.rng[r + 1] - sp[2], J.rng[r + 2] - sp[2], J.rng[r + 3], J.rng[r + 4]);
        }
        chunkRngs.push(Int32Array.from(lr));
        if (s === 0) {
          const old = mesh.geometry;
          mesh.geometry = w.g;
          if (old && old !== w.g) old.dispose();
        } else {
          const cm = new THREE.Mesh(w.g, baseMat);
          cm.name = mesh.name + ":c" + s;
          cm.matrixAutoUpdate = false; cm.updateMatrix();
          cm.castShadow = mesh.castShadow; cm.receiveShadow = mesh.receiveShadow; cm.frustumCulled = true;
          if (free && FREE_FAR) cm.raycast = noRaycast;
          cm.userData = mesh.userData;
          mesh.add(cm);
          extras.push(cm);
        }
      }
      if (extras.length) mesh._mfChunks = extras;
    } else {
      const w = writtenGeometry(tile.sphere, free, J.ids, 600), g = w.g;
      applyMeshQuant(mesh, baseX, baseZ, w.q);
      const old = mesh.geometry;
      mesh.geometry = g;
      if (old && old !== g) old.dispose();
      totalBytes = w.bytes; totalTris = w.triangles;
    }
    if (far) tile.farBuilt = true; else tile.built = true;
    // THE CUT-OUT RANGES: where each building's triangles and colliders sit in
    // this build, so one building can be taken out of the merged mesh by draw
    // groups (city/metro_promote.js) without touching the GPU buffers, which a
    // far tile no longer has a CPU copy of
    // (whole numbers, read only from here: as a list grown by push they took four times the room)
    const rng = J.rng && Int32Array.from(J.rng);
    if (far) { tile.farRng = rng; tile.farChunkRngs = chunkRngs; }
    else { tile.nearRng = rng; tile.nearChunkRngs = chunkRngs; tile.colsAll = COLS; }
    applyCut(J.P, tile, far);
    // the far tile's window lights replace this tile's last set (a GPU-lost
    // rebuild writes the same key)
    if (far && CBZ.lodLights) CBZ.lodLights.windows(J.P.id + ":" + tile.key, WN, WP || new Float32Array(0), WA || new Uint8Array(0), WB || new Uint8Array(0));
    WN = 0;
    mesh.visible = false;                         // metro.js decides which of the pair is drawn
    const cols = COLS; COLS = null; REF = null;
    const out = { colliders: far ? [] : cols, empty: nv === 0,
      stats: { ms: J.ms + (now() - t0), vertices: nv, triangles: totalTris, bytes: totalBytes, buildings: tile.idx.length, far: far, kit: false } };
    if (J.marks) out.marks = J.marks;
    return out;
  }
  function finishKit(J, t0) {
    const cell = J.tile;
    kitFlush(J);
    COLS = null; REF = null;
    let vertices = 0, triangles = 0, bytes = 0;
    const baseX = (cell.ix + 0.5) * KIT_CELL, baseZ = (cell.iz + 0.5) * KIT_CELL;
    const meshes = cell.meshes || (cell.meshes = []);
    cell.kitChunkRngs = J.chunkRngs || null;
    const cut = J.P && J.P.__cut;
    for (let k = 0; k < J.chunks.length; k++) {
      const w = J.chunks[k];
      const m = meshes[k] || (meshes[k] = kitMesh(cell, k));
      applyMeshQuant(m, baseX, baseZ, w.q);
      const old = m.geometry;
      m.geometry = w.g;
      if (old && old !== w.g) old.dispose();
      const base = Array.isArray(m.material) ? m.material[0] : m.material;
      applyCutOne(m, cell.kitChunkRngs && cell.kitChunkRngs[k], cut, base);
      m.visible = false;                          // metro.js shows the cell
      vertices += w.vertices; triangles += w.triangles; bytes += w.bytes;
    }
    // a cell that needs fewer chunks at this level: the rest go empty
    for (let k = J.chunks.length; k < meshes.length; k++) {
      const old = meshes[k].geometry;
      meshes[k].geometry = new THREE.BufferGeometry();
      if (old) old.dispose();
      setMaterialOne(meshes[k], Array.isArray(meshes[k].material) ? meshes[k].material[0] : meshes[k].material);
      applyMeshQuant(meshes[k], baseX, baseZ, null);
      meshes[k].visible = false;
    }
    cell.chunks = J.chunks.length;
    cellSigns(J.P, cell, J.signs);
    cell.built = true;
    cell.lodBuilt = J.lod;
    J.chunks = null; J.chunkRngs = null; J.curRng = null;
    const out = { colliders: [], empty: triangles === 0,
      stats: { ms: J.ms + (now() - t0), vertices: vertices, triangles: triangles, bytes: bytes, buildings: cell.idx.length, far: false, kit: true, chunks: cell.chunks } };
    if (J.marks) out.marks = J.marks;
    return out;
  }
  let FREE_FAR = true;
  function buildTile(P, tile) {
    const J = job(P, tile, false);
    const r = runJob(J, Infinity);
    tile.mesh.visible = !r.empty;
    return r;
  }
  function buildFarTile(P, tile, opts) {
    const J = job(P, tile, true);
    if (opts && opts.marks) J.marks = [];
    return runJob(J, Infinity);
  }
  function disposeTile(P, tile) {
    if (!tile || !tile.mesh) return;
    if (JOB && JOB.tile === tile && !JOB.far) { JOB = null; COLS = null; REF = null; }   // dropped mid-build
    clearExtraChunks(tile.mesh);
    applyMeshQuant(tile.mesh, (tile.x0 + tile.x1) / 2, (tile.z0 + tile.z1) / 2, null);
    const old = tile.mesh.geometry;
    const g = new THREE.BufferGeometry();
    if (tile.sphere) g.boundingSphere = tile.sphere.clone();
    tile.mesh.geometry = g;
    if (old) old.dispose();
    tile.built = false;
    tile.nearRng = null; tile.nearChunkRngs = null; tile.colsAll = null;
    setMaterial(tile.mesh, Array.isArray(tile.mesh.material) ? tile.mesh.material[0] : tile.mesh.material);
    tile.mesh.visible = false;
  }
  // a far tile nobody can see any more: its buffers go, it is written again when he comes back (a phone, city/metro.js)
  function disposeFar(tile) {
    if (!tile || !tile.far || !tile.farBuilt || JOB && JOB.tile === tile) return false;
    clearExtraChunks(tile.far);
    applyMeshQuant(tile.far, (tile.x0 + tile.x1) / 2, (tile.z0 + tile.z1) / 2, null);
    const old = tile.far.geometry, g = new THREE.BufferGeometry();
    if (tile.sphere) g.boundingSphere = tile.sphere.clone();
    tile.far.geometry = g; if (old) old.dispose();
    tile.farBuilt = false; tile.farRng = null; tile.farChunkRngs = null; tile.far.visible = false;
    return true;
  }

  /* ---------------------------------------------------------------------
     ONE BUILDING OUT OF THE MERGED MESH (city/metro_promote.js).
     A tile is one geometry; a building is a contiguous run of its index
     buffer (the writer emits buildings one after another), recorded per
     build in tile.nearRng / tile.farRng. Cutting one is DRAW GROUPS around
     its run: no buffer is edited (a far tile has no CPU copy left to edit),
     the mesh draws the complement, and the material becomes a one-entry
     array so three honours the groups. Cut buildings are also skipped by
     the facade-cell writer and their near colliders are taken out.
     --------------------------------------------------------------------- */
  function setMaterialOne(mesh, m) {
    const g = mesh.geometry;
    const cut = !!(g && g.groups && g.groups.length);
    const cur = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (cur !== m || Array.isArray(mesh.material) !== cut) mesh.material = cut ? [m] : m;
  }
  function setMaterial(mesh, m) {
    if (!mesh) return;
    setMaterialOne(mesh, m);
    const ch = mesh._mfChunks;
    if (ch) for (let i = 0; i < ch.length; i++) setMaterialOne(ch[i], m);
  }
  function applyCutOne(mesh, rng, cut, base) {
    if (!mesh || !mesh.geometry) return 0;
    const g = mesh.geometry;
    if (g.groups && g.groups.length) g.clearGroups();
    const iv = [];
    if (rng && cut && cut.size && g.index) {
      for (let k = 0; k < rng.length; k += 5) if (cut.has(rng[k]) && rng[k + 2] > rng[k + 1]) iv.push([rng[k + 1], rng[k + 2]]);
    }
    if (iv.length) {
      iv.sort(function (a, b) { return a[0] - b[0]; });
      const N = g.index.count;
      let s = 0;
      for (const q of iv) { if (q[0] > s) g.addGroup(s, q[0] - s, 0); s = Math.max(s, q[1]); }
      if (N > s) g.addGroup(s, N - s, 0);
      if (!g.groups.length) g.addGroup(0, 0, 0);        // all of it cut: an empty draw
    }
    setMaterialOne(mesh, base);
    return iv.length;
  }
  function applyCut(P, tile, far) {
    const mesh = far ? tile.far : tile.mesh;
    if (!mesh || !mesh.geometry) return 0;
    const cut = P && P.__cut;
    const base = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const cr = far ? tile.farChunkRngs : tile.nearChunkRngs;
    if (cr && cr.length) {
      let n = applyCutOne(mesh, cr[0], cut, base);
      const ch = mesh._mfChunks;
      if (ch) for (let i = 0; i < ch.length; i++) n += applyCutOne(ch[i], cr[i + 1], cut, base);
      return n;
    }
    const rng = far ? tile.farRng : tile.nearRng;
    return applyCutOne(mesh, rng, cut, base);
  }
  function colsOf(tile, i) {
    const out = [], rng = tile.nearRng, all = tile.colsAll;
    if (!rng || !all) return out;
    for (let k = 0; k < rng.length; k += 5) if (rng[k] === i) for (let c = rng[k + 3]; c < rng[k + 4]; c++) if (all[c]) out.push(all[c]);
    return out;
  }
  function tileOfBuilding(P, i) {
    const b = P && P.bldgs && P.bldgs[i];
    if (!b || !P.__mfByKey) return null;
    const T = P.__mfT || 800;
    return P.__mfByKey.get(Math.floor(b.x / T) + "," + Math.floor(b.z / T)) || null;
  }
  function applyCutState(P, i, on) {
    const S = P.__cut || (P.__cut = new Set());
    if (on) S.add(i); else S.delete(i);
    const t = tileOfBuilding(P, i);
    let cols = [];
    if (t) {
      if (t.built) applyCut(P, t, false);
      if (t.farBuilt) applyCut(P, t, true);
      if (t.built) cols = colsOf(t, i);
      if (cols.length) {
        if (on) { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(cols); }
        else for (const c of cols) if (CBZ.colliders.indexOf(c) < 0) { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else CBZ.colliders.push(c); }
      }
    }
    for (const c of P.__mfKit || []) {
      if (c.idx.indexOf(i) < 0) continue;
      c.kitDirty = true; lightSigns(c);
      if (c.built && c.meshes && c.kitChunkRngs) {
        for (let k = 0; k < (c.chunks | 0); k++) {
          const m = c.meshes[k];
          if (m) applyCutOne(m, c.kitChunkRngs[k], S, Array.isArray(m.material) ? m.material[0] : m.material);
        }
      }
    }
    return { tile: t, colliders: cols.length };
  }
  function metroCutAcquire(P, i, owner) {
    if (!P || !(i >= 0)) return 0;
    const tag = owner == null ? "__direct" : String(owner);
    const M = P.__cutOwners || (P.__cutOwners = new Map());
    let os = M.get(i);
    if (!os) { os = new Set(); M.set(i, os); }
    const was = !!(P.__cut && P.__cut.has(i));
    os.add(tag);
    if (!was) applyCutState(P, i, true);
    return os.size;
  }
  function metroCutRelease(P, i, owner, skipApply) {
    if (!P || !(i >= 0)) return 0;
    const tag = owner == null ? "__direct" : String(owner);
    const M = P.__cutOwners;
    const os = M && M.get(i);
    if (os) {
      os.delete(tag);
      if (os.size === 0) M.delete(i);
    }
    const left = os ? os.size : 0;
    if (left === 0) {
      if (skipApply) { if (P.__cut) P.__cut.delete(i); }
      else if (P.__cut && P.__cut.has(i)) applyCutState(P, i, false);
    }
    return left;
  }
  function metroCutOwners(P, i) {
    const M = P && P.__cutOwners;
    const os = M && M.get(i);
    return os ? Array.from(os) : [];
  }
  // cut (on) or restore (off) building i of plan P everywhere it is drawn
  function cutBuilding(P, i, on) {
    if (!P) return { tile: null, colliders: 0 };
    if (on) {
      const was = !!(P.__cut && P.__cut.has(i));
      const M = P.__cutOwners || (P.__cutOwners = new Map());
      let os = M.get(i); if (!os) { os = new Set(); M.set(i, os); }
      os.add("__direct");
      if (!was) return applyCutState(P, i, true);
      const t = tileOfBuilding(P, i);
      return { tile: t, colliders: 0 };
    }
    const M = P.__cutOwners;
    const os = M && M.get(i);
    if (os) {
      os.delete("__direct");
      if (os.size === 0) M.delete(i);
    }
    if (!os || os.size === 0) return applyCutState(P, i, false);
    return { tile: tileOfBuilding(P, i), colliders: 0 };
  }
  // a near build's colliders were just registered (city/metro.js fabDone):
  // the cut buildings' go straight back out
  function afterCols(P, tile) {
    if (!P || !P.__cut || !P.__cut.size || !tile) return 0;
    let out = [];
    for (const i of P.__cut) { const c = colsOf(tile, i); if (c.length) out = out.concat(c); }
    if (out.length && CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(out);
    return out.length;
  }
  // release the writer's scratch + cached planVariants (after a burst of tile builds)
  function trim() {
    cancelTrim();
    if (JOB) return;
    CBZ.giveBack(POS, NRM, AC, AG, AP, AU, IDX, FID, WP, WA, WB);
    POS = NRM = AC = AG = AP = AU = IDX = FID = null; CAP = ICAP = 0;
    WP = WA = WB = null; WCAP = 0; WN = 0;
    _varPlans.forEach(function (P) { if (P && P.__mfVar) delete P.__mfVar; });
    _varPlans.clear();
  }

  // ---------------------------------------------------------------------
  //  BUILD EVERYTHING (node checks, small towns)
  // ---------------------------------------------------------------------
  function build(P, opts) {
    const t0 = now();
    const pr = prepare(P, opts);
    const meshes = [], colliders = [];
    let vertices = 0, triangles = 0, bytes = 0, worst = 0, worstKey = "";
    const far = { vertices: 0, triangles: 0, bytes: 0, worstMs: 0, drawCalls: 0 };
    for (const t of pr.tiles) {
      const r = buildTile(P, t);
      meshes.push(t.mesh);
      for (const c of r.colliders) colliders.push(c);
      vertices += r.stats.vertices; triangles += r.stats.triangles; bytes += r.stats.bytes;
      if (r.stats.ms > worst) { worst = r.stats.ms; worstKey = t.key; }
      if (opts && opts.far === false) continue;
      const f = buildFarTile(P, t, opts);
      if (opts && opts.marks) t.farMarks = f.marks;
      far.vertices += f.stats.vertices; far.triangles += f.stats.triangles; far.bytes += f.stats.bytes;
      far.worstMs = Math.max(far.worstMs, f.stats.ms); if (!f.empty) far.drawCalls++;
    }
    trim();
    return {
      meshes: meshes, colliders: colliders, tiles: pr.tiles, material: pr.material,
      stats: { buildings: P.bldgs.length, vertices: vertices, triangles: triangles, bytes: bytes, ms: now() - t0, drawCalls: meshes.length,
        worstTileMs: worst, worstTile: worstKey, far: far },
    };
  }

  const API = {
    build: build, prepare: prepare, prepareSteps: prepareSteps, disposeFar: disposeFar, buildTile: buildTile, buildFarTile: buildFarTile, job: job, runJob: runJob,
    disposeTile: disposeTile, trim: trim, material: material, fadeMaterial: fadeMaterial, tick: tick, uniforms: U,
    cutBuilding: cutBuilding, cutAcquire: metroCutAcquire, cutRelease: metroCutRelease, cutOwners: metroCutOwners,
    nearHex: nearHex, applyCut: applyCut, afterCols: afterCols, setMaterial: setMaterial, tileOfBuilding: tileOfBuilding,
    houseParts: houseParts, houseSpec: houseSpec, houseRoll: houseRoll,
    // A private single-house tile for Zillow. Never add it to the streamed
    // tile registry or the collider list, or interrupt a suspended tile job.
    housePortrait(P, i) {
      if (JOB || !P || !P.bldgs[i]) return null;
      const b=P.bldgs[i], t={key:"portrait",idx:[i],stations:[],
        x0:b.x-32,x1:b.x+32,z0:b.z-32,z1:b.z+32,
        sphere:new THREE.Sphere(new THREE.Vector3(),64)};
      t.mesh=tileMesh(P,t,"portrait",false);
      planVariants(P);
      const preview=Object.create(P);
      preview.__cut=null;
      preview.bldgs=P.bldgs;
      const source=tileOfBuilding(P,i);
      if (source) t.masks=source.masks;
      buildTile(preview,t);
      return t.mesh;
    },
    // facade cells: prepare() returns them as .kit; build one with
    // job(P, cell, "kit") + runJob, drop it with disposeKit
    // the fabric's view of every building of a plan (variants; the plan's own
    // object where the building is drawn as planned)
    variants: planVariants,
    disposeKit: disposeKit, showKit: showKit, kitRange: kitRange, kitSigns: lightSigns, kitGrammar: kitGrammar, worksDress: worksDress, worksName: worksName, shellSign: shellSign, doorFace: function (P, b) { const k = doorK(P, b); return k >= 0 ? "nesw"[k] : null; }, kitParts: kitParts, kitStats: KSTAT, KIT_CELL: KIT_CELL, KIT_REACH: KIT_REACH, KIT_LOD_R: KIT_LOD_R,
    setFreeFar: function (on) { FREE_FAR = !!on; },
    _glsl: { pars: MF_PARS, main: MF_MAIN },
  };
  CBZ.metroCutAcquire = metroCutAcquire;
  CBZ.metroCutRelease = metroCutRelease;
  CBZ.metroCutOwners = metroCutOwners;
  CBZ.metroFabric = API;
  if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);
