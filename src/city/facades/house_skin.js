/* ============================================================
   city/facades/house_skin.js — WHAT A HOUSE IS COVERED IN: clapboard, shingle,
   brick, render, clay tile, standing seam, corrugated sheet, block; and what
   its yard is: poured concrete, a brick wall, the leaves of a bush.

   Every covered surface of a house is laid as flat triangles, instances of
   one right triangle in ONE pool a 320 m cell (the lifecycle of the window
   and brick pools of city/buildings.js: world coordinates, on the city root,
   `masonryPool` so a fallen house takes its own with it). The pattern is
   drawn by the material, in metres along the surface: the courses run on
   round a window and across two pieces, a joint is as sharp as the eye is
   near, and every line is filtered over the pixel, so a street of clapboard
   does not crawl. It costs a wall two triangles and the street one draw.

   Brick, split stone, block, render and mud are core/wallskin.js's: the same joints with a depth, a sun side and a shade side, the
   same sand, weather and rain as the walls of the city (STUFF below). What is written for them here (#ifndef
   WK_HOUSE) is drawn only where that file is switched off.

     CBZ.houseSkin.MAT                    the coverings
     .tri(g, A, B, C, mat, hex, o)        a triangle, world corners, counter-clockwise seen from outside
     .quad(g, P, U, V, mat, hex, o)       the parallelogram P, P+U, P+U+V, P+V; U x V points out, V up the surface
        g: the house's group (whose it is). o.wear 0..3; o.at [x, y, z]: a point a course starts at (default the
        surface's lowest corner); o.zone (quad): "eave" darkens to its top, "foot" is splashed at its bottom,
        "sill" is streaked down from its top. "leaf" is no wall: its wear is what flowers in it (1 white, 2 red, 3 yellow)
     .grower(acc, g)                      what stands in a garden, bodies and sprigs into acc { p, n, c }, brick and leaves over them: .wall .hedge .bush .sprig
     .garden(root, name, fn(grow))        the same as two meshes of a root of its own (moved, turned, far from any house)
     .flush()                             the pools (CBZ.cityFlushPools calls it)
     .clear(x0, x1, z0, z1)               what covered a thing that stood on this ground and is gone

   A matrix has one number nothing reads: its third column's w (the unit
   triangle lies in z = 0). It carries covering, wear, zone and where the
   courses start, so whatever moves, hides or cuts an instance keeps it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const MAT = { paint: 0, brick: 1, lap: 2, shake: 3, asphalt: 4, slate: 5, tile: 6, seam: 7, corrugated: 8, stucco: 9,
    batten: 10, ribbed: 11, stone: 12, block: 13, adobe: 14, plank: 15, leaf: 16, concrete: 17, paling: 18 };
  // how tall a course of each is, in metres (the shader has the same list: hskH)
  const COURSE = [1, 0.15, 0.15, 0.16, 0.145, 0.22, 0.36, 4, 2.4, 1, 2.44, 1, 0.44, 0.2, 1, 0.19, 1, 1, 1];
  const ZONE = { none: 0, eave: 1, foot: 3, sill: 5 };

  // the coverings core/wallskin.js draws, and what it calls them
  const STUFF = { 1: 1, 9: 7, 12: 8, 13: 9, 14: 10 }, stuffOf = Object.keys(STUFF).map(function (m) { return "abs( m - " + m + ".0 ) < 0.5 ? " + STUFF[m] + ".0 : "; }).join("") + "0.0";
  const VARS = "varying vec2 vHp; varying vec3 vHt; varying vec4 vHk;";
  const GLSL = [
    VARS,
    "float hsk1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }",
    "float hskN( vec2 p ) { vec2 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hsk1( i ), hsk1( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hsk1( i + vec2( 0.0, 1.0 ) ), hsk1( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }",
    // how much of the pixel (s metres) about x lies in the stripe [0, w) of every P metres
    "float hskF( float x, float P, float w ) { float k = floor( x / P ); return k * w + min( x - k * P, w ); }",
    "float hskL( float x, float P, float w, float s ) { x -= floor( x / P ) * P; float h = max( s * 0.6, 0.0004 ); return mix( ( hskF( x + h, P, w ) - hskF( x - h, P, w ) ) / ( 2.0 * h ), w / P, smoothstep( 0.2 * P, 0.45 * P, s ) ); }",      // (finer than the pixels: its mean, no moire)
    // a cell's own number, gone to the middle when the cell is no bigger than the pixel
    "float hskC( vec2 c, float size, float s ) { return mix( hsk1( c ), 0.5, smoothstep( 0.35, 1.1, s / size ) ); }",
    "void houseSkin( inout vec3 col, inout vec3 nrm ) {",
    "  float id = floor( vHk.x ), wear = vHk.y, zone = vHk.z; vec2 p = vHp, b = vec2( 0.0 );",
    "  vec2 fw = fwidth( p ); float s = max( max( fw.x, fw.y ), 0.0003 ), near = 1.0 - smoothstep( 0.004, 0.02, s ), mid = 1.0 - smoothstep( 0.03, 0.12, s );",
    "  float big = hskN( p * 0.55 + 7.3 ), k = 1.0;",
    "  if ( id < 0.5 ) { k = 1.0 + 0.04 * ( big - 0.5 ); }",
    "#ifndef WK_HOUSE",
    "  else if ( id < 1.5 ) {",                                                     // BRICK: stretchers, a course of headers every sixth
    "    float r = floor( p.y / 0.075 ), hd = step( 4.5, mod( r, 6.0 ) ), P = mix( 0.225, 0.1125, hd ), o = mod( r, 2.0 ) * 0.1125 + hd * 0.056;",
    "    float c = floor( ( p.x + o ) / P ), h = hskC( vec2( c, r ), 0.12, s ), j = max( hskL( p.y, 0.075, 0.011, s ), hskL( p.x + o, P, 0.010, s ) );",
    "    vec3 br = col * ( 1.0 + 0.34 * ( h - 0.5 ) + 0.12 * ( big - 0.5 ) ) * mix( 1.0, 0.70, step( 0.94, h ) ); br.r *= 1.0 + 0.10 * ( hskC( vec2( r, c ), 0.12, s ) - 0.5 );",
    "    br *= 1.0 + near * 0.16 * ( hskN( p * 210.0 ) - 0.5 );",
    "    vec3 mo = mix( vec3( 0.63, 0.60, 0.54 ), col, 0.28 ); col = mix( br, mo * ( 1.0 - 0.25 * near ), j * 0.9 );",
    "    col *= 1.0 - wear * 0.05 * smoothstep( 0.45, 0.85, hskN( p * vec2( 1.7, 0.6 ) ) ); }",
    "#endif",
    "  else if ( id < 2.5 ) {",                                                     // CLAPBOARD: the board above shades the one below it
    "    float r = floor( p.y / 0.15 ), d = p.y - r * 0.15, bl = floor( p.x / 3.66 + hsk1( vec2( r, 3.0 ) ) ), h = hskC( vec2( bl, r ), 0.15, s );",
    "    k = 1.0 + 0.055 * ( h - 0.5 ) - 0.50 * hskL( p.y + 0.017, 0.15, 0.017, s ) + 0.09 * hskL( p.y, 0.15, 0.012, s ) + mid * 0.05 * ( 0.5 - d / 0.15 );",
    "    k -= 0.30 * mid * hskL( p.x + 3.66 * hsk1( vec2( r, 3.0 ) ), 3.66, 0.004, s );",
    "    k += near * 0.05 * ( hskN( vec2( p.x * 6.0, p.y * 260.0 ) ) - 0.5 ); }",
    "  else if ( id < 3.5 || ( id > 4.5 && id < 5.5 ) || ( id > 3.5 && id < 4.5 ) ) {",       // SHAKE, ASPHALT, SLATE: staggered courses of pieces
    "    float e = id < 3.5 ? 0.16 : id < 4.5 ? 0.145 : 0.22, w = id < 3.5 ? 0.17 : id < 4.5 ? 0.33 : 0.26, r = floor( p.y / e );",
    "    float o = w * ( 0.5 * mod( r, 2.0 ) + ( id < 4.5 && id > 3.5 ? 0.17 : 0.45 ) * hsk1( vec2( r, 9.0 ) ) ), c = floor( ( p.x + o ) / w ), h = hskC( vec2( c, r ), w * 0.6, s ), h2 = hskC( vec2( r, c + 31.0 ), w * 0.6, s );",
    "    float amp = id < 3.5 ? 0.20 : id < 4.5 ? 0.30 : 0.26;",
    "    k = 1.0 + amp * ( h - 0.5 ) - ( id < 4.5 ? 0.42 : 0.46 ) * hskL( p.y + 0.016, e, 0.016, s ) + 0.10 * hskL( p.y, e, 0.012, s ) - 0.42 * hskL( p.x + o, w, 0.007, s ) + 0.10 * ( big - 0.5 );",
    "    if ( id > 3.5 && id < 4.5 ) { k += near * 0.30 * ( hsk1( floor( p * 420.0 ) ) - 0.5 ) - 0.16 * step( 0.62, h2 ) * hskL( p.y + 0.05, e, 0.05, s ); }",
    "    else k += near * 0.12 * ( hskN( vec2( p.x * 220.0, p.y * 9.0 ) ) - 0.5 );",
    "    if ( id > 4.5 ) col = mix( col, col.bgr, 0.22 * ( h2 - 0.35 ) );",
    "    float moss = max( wear - 1.0, 0.0 ) * 0.10 * smoothstep( 0.60, 0.82, hskN( p * vec2( 1.7, 0.8 ) ) * 0.6 + hskN( p * 9.0 ) * 0.4 ); col = mix( col, vec3( 0.29, 0.31, 0.21 ), moss );",
    "    k -= wear * 0.05 * smoothstep( 0.42, 0.9, hskN( p * vec2( 2.4, 0.22 ) ) ); }",
    "  else if ( id < 6.5 ) {",                                                     // CLAY TILE: rolls and pans
    "    float x = p.x / 0.21, c = floor( x ), f = x - c, r = floor( p.y / 0.36 ), h = hskC( vec2( c, r ), 0.2, s ), a = 1.0 - smoothstep( 0.05, 0.16, s ), roll = 0.5 - 0.5 * cos( 6.2832 * f );",
    "    b.x = -sin( 6.2832 * f ) * 0.95 * a; k = 0.86 + 0.26 * mix( 0.5, roll, a ) + 0.30 * ( h - 0.5 ) - 0.46 * hskL( p.y + 0.022, 0.36, 0.022, s ) * mix( 1.0, 0.5 + 0.8 * roll, a ) + 0.10 * ( big - 0.5 );",
    "    k -= wear * 0.10 * smoothstep( 0.5, 0.8, hskN( p * vec2( 5.0, 1.3 ) ) ); }",
    "  else if ( id < 8.5 ) {",                                                     // STANDING SEAM, CORRUGATED
    "    float seam = step( id, 7.5 ), rust = hskN( p * vec2( 2.6, 0.7 ) ) * 0.6 + hskN( p * vec2( 17.0, 5.0 ) ) * 0.4;",
    "    if ( seam > 0.5 ) { float h = hskC( vec2( floor( p.x / 0.42 ), 1.0 ), 0.42, s ); k = 1.0 + 0.06 * ( h - 0.5 ) + 0.22 * hskL( p.x, 0.42, 0.018, s ) - 0.34 * hskL( p.x - 0.018, 0.42, 0.022, s ) + 0.05 * ( big - 0.5 ); }",
    "    else { float a = 1.0 - smoothstep( 0.02, 0.06, s ); b.x = cos( 82.67 * p.x ) * 0.8 * a; k = 1.0 + 0.10 * a * sin( 82.67 * p.x ) + 0.09 * ( hskC( vec2( floor( p.x / 0.76 ), floor( p.y / 2.4 ) ), 0.7, s ) - 0.5 ) - 0.32 * hskL( p.x, 0.76, 0.010, s ) - 0.40 * hskL( p.y + 0.014, 2.4, 0.014, s ); }",
    "    col = mix( col, vec3( 0.42, 0.24, 0.14 ), smoothstep( 0.80 - 0.13 * wear, 0.98 - 0.10 * wear, rust ) * ( wear > 0.5 ? 0.8 : 0.0 ) ); }",
    "#ifndef WK_HOUSE",
    "  else if ( id < 9.5 || id > 13.5 && id < 14.5 ) {",                           // RENDER, MUD PLASTER
    "    float mud = step( 10.0, id ), n1 = hskN( p * 2.3 ), n2 = hskN( p * 13.0 );",
    "    k = 1.0 + ( 0.06 + 0.06 * mud ) * ( big - 0.5 ) + ( 0.05 + 0.05 * mud ) * ( n1 - 0.5 ) + mid * 0.05 * ( n2 - 0.5 ) + near * 0.13 * ( hskN( p * 190.0 ) - 0.5 );",
    "    if ( mud > 0.5 ) b = mid * 0.16 * vec2( hskN( p * 3.1 + vec2( 0.2, 0.0 ) ) - hskN( p * 3.1 - vec2( 0.2, 0.0 ) ), hskN( p * 3.1 + vec2( 0.0, 0.2 ) ) - hskN( p * 3.1 - vec2( 0.0, 0.2 ) ) );",
    "    float cr = abs( hskN( p * vec2( 1.3, 2.1 ) + 0.35 * n1 ) - 0.5 ); k -= wear * 0.09 * mid * smoothstep( 0.48, 0.62, hskN( p * 0.5 + 21.0 ) ) * ( 1.0 - smoothstep( 0.0, 0.003 + 0.25 * s, cr ) );",
    "    k -= wear * 0.05 * smoothstep( 0.4, 0.9, hskN( p * vec2( 3.0, 0.35 ) ) ); }",
    "#endif",
    "  else if ( id < 10.5 ) {",                                                    // BOARD AND BATTEN
    "    float h = hskC( vec2( floor( p.x / 0.305 ), 2.0 ), 0.3, s ); k = 0.985 + 0.05 * ( h - 0.5 ) + 0.07 * hskL( p.x, 0.305, 0.045, s ) - 0.40 * hskL( p.x - 0.045, 0.305, 0.012, s ) - 0.18 * hskL( p.x + 0.006, 0.305, 0.006, s ) + near * 0.06 * ( hskN( vec2( p.x * 240.0, p.y * 5.0 ) ) - 0.5 ); }",
    "  else if ( id < 11.5 ) {",                                                    // RIBBED ALUMINIUM: a trailer's side
    "    k = 1.0 - 0.26 * hskL( p.x, 0.203, 0.008, s ) + 0.10 * hskL( p.x - 0.008, 0.203, 0.006, s ) - 0.20 * hskL( p.x - 0.07, 0.203, 0.006, s ) - 0.22 * hskL( p.x, 1.219, 0.012, s ) + 0.05 * ( big - 0.5 );",
    "    k -= wear * 0.07 * smoothstep( 0.45, 0.85, hskN( p * vec2( 7.0, 0.5 ) ) ); }",
    "#ifndef WK_HOUSE",
    "  else if ( id < 12.5 ) {",                                                    // FIELD STONE: broken courses
    "    float r = floor( p.y / 0.22 ), P = 0.34 + 0.22 * hsk1( vec2( r, 5.0 ) ), o = hsk1( vec2( r, 8.0 ) ), c = floor( p.x / P + o ), h = hskC( vec2( c, r ), 0.3, s ), h2 = hskC( vec2( r, c + 9.0 ), 0.3, s );",
    "    float j = max( hskL( p.y + 0.006 * hskN( p * 9.0 ), 0.22, 0.020, s ), hskL( p.x + o * P + 0.008 * hskN( p * 9.0 ), P, 0.020, s ) );",
    "    vec3 st = col * ( 1.0 + 0.42 * ( h - 0.5 ) ); st = mix( st, st.bgr, 0.25 * h2 ); st *= 1.0 + mid * 0.18 * ( hskN( p * 16.0 ) - 0.5 );",
    "    b = mid * 0.26 * vec2( hskN( p * 5.0 + vec2( 0.3, 0.0 ) ) - hskN( p * 5.0 - vec2( 0.3, 0.0 ) ), hskN( p * 5.0 + vec2( 0.0, 0.3 ) ) - hskN( p * 5.0 - vec2( 0.0, 0.3 ) ) );",
    "    col = mix( st, mix( vec3( 0.36, 0.34, 0.30 ), col, 0.25 ) * 0.62, j * 0.92 ); }",
    "  else if ( id < 13.5 ) {",                                                    // BLOCK, PARGED
    "    float r = floor( p.y / 0.2 ), o = mod( r, 2.0 ) * 0.2; k = 1.0 + 0.10 * ( hskC( vec2( floor( ( p.x + o ) / 0.4 ), r ), 0.3, s ) - 0.5 ) - 0.20 * max( hskL( p.y, 0.2, 0.010, s ), hskL( p.x + o, 0.4, 0.010, s ) ) + 0.12 * ( big - 0.5 ) + near * 0.14 * ( hskN( p * 150.0 ) - 0.5 ); }",
    "#endif",
    "  else if ( id > 17.5 ) {",                                                    // FENCE BOARDS, upright
    "    float h = hskC( vec2( floor( p.x / 0.142 ), 6.0 ), 0.14, s ), h2 = hskC( vec2( floor( p.x / 0.142 ), 9.0 ), 0.14, s ); k = 1.0 + 0.34 * ( h - 0.5 ) - 0.80 * hskL( p.x, 0.142, 0.007, s ) + mid * 0.20 * ( hskN( vec2( p.x * 70.0, p.y * 2.6 + 9.0 * h ) ) - 0.5 );",
    "    col = mix( col, vec3( dot( col, vec3( 0.36, 0.44, 0.20 ) ) ) * 1.12, 0.25 + 0.5 * h2 ); }",
    "  else if ( id > 16.5 ) {",                                                    // POURED CONCRETE, flat: it has no direction
    "    float n2 = hskN( p * 5.0 ), cr = abs( hskN( p * 0.62 + 0.10 * n2 ) - 0.5 );",
    "    k = 1.0 + 0.18 * ( hskN( p * 0.9 ) - 0.5 ) + mid * 0.12 * ( n2 - 0.5 ) + near * ( 0.20 * ( hskN( p * 170.0 ) - 0.5 ) + 0.14 * ( hsk1( floor( p * 260.0 ) ) - 0.5 ) );",
    "    k -= ( 0.07 + 0.08 * wear ) * smoothstep( 0.55, 0.9, hskN( p * 1.7 + 11.0 ) ) + ( wear > 0.5 ? 0.36 * mid * smoothstep( 0.45, 0.6, hskN( p * 0.31 + 5.0 ) ) * ( 1.0 - smoothstep( 0.0, 0.0015 + 0.3 * s, cr ) ) : 0.0 ); }",
    "  else if ( id > 15.5 ) {",                                                    // LEAVES: three layers of them, no two laid out the same way, dark between
    "    float a = 1.0 - smoothstep( 0.010, 0.05, s ); vec3 lf = col * 0.16, fl = wear < 1.5 ? vec3( 0.72, 0.70, 0.64 ) : wear < 2.5 ? vec3( 0.62, 0.12, 0.16 ) : vec3( 0.72, 0.54, 0.10 ); vec2 tl = vec2( 0.0 );",
    "    for ( int i = 0; i < 3; i ++ ) {",
    "      float fi = float( i ); vec2 ax = i == 0 ? vec2( 0.96, 0.28 ) : i == 1 ? vec2( 0.60, 0.80 ) : vec2( 0.80, -0.60 ), q = vec2( dot( p, ax ), dot( p, vec2( -ax.y, ax.x ) ) ) * ( 17.0 - 2.5 * fi ) + vec2( 3.7, 8.1 ) * fi, c = floor( q ); q -= c + 0.5;",
    "      float h = hsk1( c + 19.0 * fi ), h2 = hsk1( c.yx + 7.0 + 31.0 * fi ), t = 6.2832 * h, e = wear > 0.5 && fi > 1.5 && h2 > 0.84 ? 1.0 : 0.0; q = vec2( cos( t ) * q.x - sin( t ) * q.y, sin( t ) * q.x + cos( t ) * q.y );",
    "      float g = 0.66 + 0.34 * fract( h * 7.31 + h2 * 3.7 ), d = mix( abs( q.y ) - 0.31 * g * ( 1.0 - 4.0 * q.x * q.x / ( g * g ) ), length( q ) - 0.36, e ) + ( fi > 0.5 && h > 0.72 && e < 0.5 ? 1.0 : 0.0 ), hit = 1.0 - smoothstep( -0.02, 0.02 + 8.0 * s, d );",
    "      lf = mix( lf, mix( col * ( 0.22 + 0.07 * fi ) * ( 0.62 + 0.86 * h2 ) * ( 1.0 + 0.30 * ( 1.0 - smoothstep( 0.0, 0.05, abs( q.y ) ) ) ), fl * ( 0.6 + 1.4 * length( q ) ), e ), hit ); tl = mix( tl, vec2( h2 - 0.5, h - 0.5 ) * 1.3, hit ); }",
    "    col = mix( mix( col * 0.24, fl, wear > 0.5 ? 0.06 : 0.0 ), lf, a ) * ( 1.0 + 0.3 * ( hskN( p * 2.1 ) - 0.5 ) ); b = tl * a;",
    // (a face of leaves looks every way at once, and most of them up)
    "    nrm = normalize( nrm + 0.85 * ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ); }",
    "  else {",                                                                     // BOARDS, ROUGH
    "    float r = floor( p.y / 0.19 ), h = hskC( vec2( r, floor( p.x / 2.9 + hsk1( vec2( r, 4.0 ) ) ) ), 0.19, s ); k = 1.0 + 0.24 * ( h - 0.5 ) - 0.62 * hskL( p.y + 0.012, 0.19, 0.012, s ) - 0.45 * mid * hskL( p.x + 2.9 * hsk1( vec2( r, 4.0 ) ), 2.9, 0.007, s ) + mid * 0.16 * ( hskN( vec2( p.x * 2.4, p.y * 62.0 ) ) - 0.5 ); }",
    "  col *= k;",
    // paint that has had its time: off the boards in flakes, the wood grey under it. It goes first where water stands,
    // under a sill and at the wall's foot, and in a patch here and there where the sun has it
    "  if ( wear > 1.5 && ( id > 1.5 && id < 3.5 || id > 9.5 && id < 10.5 ) )  {",
    "    float wet = zone > 4.5 ? clamp( vHk.w, 0.0, 1.0 ) : zone > 2.5 && zone < 3.5 ? 1.0 - clamp( vHk.w, 0.0, 1.0 ) : 0.0;",
    "    float where = max( 0.85 * wet, smoothstep( 0.62, 0.92, hskN( p * vec2( 0.47, 0.71 ) + 41.0 ) ) );",
    "    float f = 0.50 * hskN( p * vec2( 3.1, 6.3 ) + 5.0 ) + 0.32 * hskN( p * vec2( 11.0, 23.0 ) ) + 0.18 * hskN( p * vec2( 37.0, 90.0 ) ), th = 0.94 - ( 0.22 + 0.06 * wear ) * where, off = smoothstep( th, th + 0.05 + 2.0 * s, f );",
    "    col = mix( col, mix( vec3( 0.46, 0.43, 0.39 ), col, 0.22 ) * ( 0.8 + 0.35 * hskN( vec2( p.x * 3.0, p.y * 80.0 ) ) ), mid * 0.7 * off ); }",
    "  if ( zone > 0.5 ) { float t = clamp( vHk.w, 0.0, 1.0 );",
    "    if ( zone < 1.5 ) col *= 1.0 - 0.40 * t * t;",
    "    else if ( zone < 3.5 ) { float a = 1.0 - t + 0.45 * ( hskN( p * vec2( 2.6, 5.0 ) ) - 0.5 ); col = mix( col, col * vec3( 0.52, 0.47, 0.40 ), ( 0.42 + 0.14 * wear ) * smoothstep( 0.15, 1.0, a ) ); }",
    "    else { float st = smoothstep( 0.30, 0.85, hskN( vec2( p.x * 17.0, p.y * 0.7 ) ) ); col *= 1.0 - ( 0.16 + 0.09 * wear ) * t * ( 0.35 + 0.65 * st ); } }",
    "  if ( b.x != 0.0 || b.y != 0.0 ) { vec3 T = normalize( vHt - nrm * dot( vHt, nrm ) ); nrm = normalize( nrm + T * b.x + cross( nrm, T ) * b.y ); }",
    "}",
  ].join("\n");
  const VPARS = VARS + "\nfloat hskH( float i ) { " +
    COURSE.map(function (h, i) { return "if ( i < " + (i + 0.5) + " ) return " + h.toFixed(4) + "; "; }).join("") + "return 1.0; }\n";
  const VMAIN = [
    "#include <project_vertex>",
    "vHk = vec4( 0.5, 0.0, 0.0, 0.0 ); vHp = position.xy; vHt = vec3( 1.0, 0.0, 0.0 );",
    "#ifdef USE_INSTANCING",
    "{ mat3 hM = mat3( modelMatrix ); vec3 hU = hM * instanceMatrix[ 0 ].xyz, hV = hM * instanceMatrix[ 1 ].xyz, hN = normalize( cross( hU, hV ) );",
    "  vec3 hT = abs( hN.y ) > 0.999 ? vec3( 1.0, 0.0, 0.0 ) : normalize( vec3( hN.z, 0.0, -hN.x ) ), hB = cross( hN, hT );",
    "  vec3 hP = ( modelMatrix * vec4( ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz, 1.0 ) ).xyz;",
    "  float q = instanceMatrix[ 2 ][ 3 ], i = floor( q ), z = floor( i / 80.0 ); i -= z * 80.0; float w = floor( i / 20.0 ), m = i - w * 20.0;",
    "  vHp = vec2( dot( hP, hT ), dot( hP, hB ) - ( q - floor( q ) ) * hskH( m ) );",
    // (an odd zone's twin is the quad's other half, turned round: its height runs the other way)
    "  float tw = z > 0.5 ? 1.0 - mod( z, 2.0 ) : 0.0;",
    "  vHk = vec4( m + 0.5, w, z - tw, mix( position.y, 1.0 - position.y, tw ) ); vHt = ( viewMatrix * vec4( hT, 0.0 ) ).xyz;",
    "/*stuff*/ }",
    "#endif",
  ].join("\n");
  // (six kilometres out a corner's place has half a millimetre left: the corner less the post is exact, the sum is not)
  const VSTUFF = "  mat3 hA = hM * mat3( instanceMatrix ); vec3 hO = ( modelMatrix * vec4( instanceMatrix[ 3 ].xyz, 1.0 ) ).xyz; float hK = " + stuffOf + ", hY = - ( q - floor( q ) ) * hskH( m ), hW = w, hZ = z - tw;\n";

  let MATERIAL = null;
  function material() {
    if (MATERIAL) return MATERIAL;
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
    m.name = "house-skin"; m._shared = true;
    // (it lies a finger's breadth off the wall it covers, and at two hundred metres that is less than the depth card can tell)
    m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
    m.onBeforeCompile = function (sh) {
      const WS = CBZ.wallSkin && CBZ.wallSkin.cover, call = "houseSkin( diffuseColor.rgb, normal );";
      sh.vertexShader = VPARS + (WS ? WS.vars : "") + sh.vertexShader.replace("#include <project_vertex>", WS ? VMAIN.replace("#ifdef USE_INSTANCING", WS.none + "#ifdef USE_INSTANCING").replace("/*stuff*/", VSTUFF + WS.vert) : VMAIN);
      if (WS) return WS.frag(sh, GLSL, call);
      sh.fragmentShader = sh.fragmentShader.replace("void main() {", GLSL + "\nvoid main() {")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n\t" + call);
    };
    m.customProgramCacheKey = function () { return "house-skin-" + (CBZ.wallSkin ? "9w8" : "8"); };
    return (MATERIAL = CBZ.softEdge ? (CBZ.softEdge(m), m) : m);
  }

  let pending = [];
  const sect = function () { return CBZ.deviceClass === "phone" || !(CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK) ? 320 : 1536; };      // (the panes' own cells: city/buildings.js sectorKey)
  const own = function () { return CBZ.poolOwner ? CBZ.poolOwner() : null; };
  function put(g, P, U, V, mat, wear, zone, at, hex) {
    const nx = U[1] * V[2] - U[2] * V[1], ny = U[2] * V[0] - U[0] * V[2], nz = U[0] * V[1] - U[1] * V[0], L = Math.hypot(nx, ny, nz);
    if (!(L > 1e-5)) return;
    const n = [nx / L, ny / L, nz / L];
    let tx = 1, tz = 0; if (Math.abs(n[1]) <= 0.999) { const q = Math.hypot(n[2], n[0]); tx = n[2] / q; tz = -n[0] / q; }
    // B = n x T, T = (tx, 0, tz)
    const bx = n[1] * tz, by = n[2] * tx - n[0] * tz, bz = -n[1] * tx, H = COURSE[mat];
    let ph = (at[0] * bx + at[1] * by + at[2] * bz) / H; ph -= Math.floor(ph); if (ph > 0.9999) ph = 0;
    ph = Math.round(ph * 8192) / 8192; if (ph >= 1) ph = 0;
    pending.push({ m: [U[0], U[1], U[2], 0, V[0], V[1], V[2], 0, n[0] * 0.02, n[1] * 0.02, n[2] * 0.02 || 1e-6 /* (a matrix with nothing on its diagonal reads as a hidden one: buildings.js, collapse.js) */, mat + 20 * wear + 80 * zone + ph, P[0], P[1], P[2], 1],
      c: hex, g: g, _grp: g, _own: own() });
  }
  const add = function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; };
  const sub = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
  const neg = function (a) { return [-a[0], -a[1], -a[2]]; };
  function tri(g, A, B, C, mat, hex, o) {
    const low = A[1] <= B[1] && A[1] <= C[1] ? A : B[1] <= C[1] ? B : C;
    put(g, A, sub(B, A), sub(C, A), mat, (o && o.wear) | 0, 0, (o && o.at) || low, hex);
  }
  function quad(g, P, U, V, mat, hex, o) {
    const z = o && o.zone ? ZONE[o.zone] : 0, w = (o && o.wear) | 0, at = (o && o.at) || (V[1] >= 0 ? P : add(P, V));
    put(g, P, U, V, mat, w, z, at, hex);
    put(g, add(add(P, U), V), neg(U), neg(V), mat, w, z ? z + 1 : 0, at, hex);
  }

  /* ---- WHAT GROWS ---- a clipped hedge, a bush: a plain body, the leaves laid over it, and sprigs standing out of it, which break
     its outline. Greens are the body's own; the leaves over it are three times as light. */
  const GREEN = [[0.036, 0.085, 0.022], [0.052, 0.095, 0.03], [0.03, 0.07, 0.034], [0.075, 0.105, 0.035]];
  const BRICK = [0x9a5440, 0x8a4a3a, 0xa8694c, 0xb08e68, 0x74453a];
  const BUSH = [0x54703f, 0x5f7346, 0x4c6847, 0x69743f];
  const h01 = function (a, b, k) { return CBZ.hash01(a, b, k); };
  const hexOf = function (c, k) { const v = function (x) { return Math.max(0, Math.min(255, Math.round(x * (k || 1) * 255))); }; return (v(c[0]) << 16) | (v(c[1]) << 8) | v(c[2]); };
  function grower(acc, host) {
    const LITE = !!(CBZ.facadeLite && CBZ.facadeLite());             // (a phone: the leaves are the body, a quarter of the sprigs)
    const vt = function (v, n, c, k) { acc.p.push(v[0], v[1], v[2]); acc.n.push(n[0], n[1], n[2]); acc.c.push(c[0] * k, c[1] * k, c[2] * k); };
    // a sprig standing off a leafy surface at c, pointing along d (unit), s long; r1 0..1 how it is turned
    const sprig = function (c, d, s, g, k, r1) {
      const sx = -d[2], sz = d[0], L = Math.hypot(sx, sz) || 1, w = s * 0.34, ux = sx / L * w, uz = sz / L * w, dy = (r1 - 0.5) * w, n = [d[0] * 0.5, 0.8, d[2] * 0.5];
      const T = [c[0] + d[0] * s, c[1] + d[1] * s, c[2] + d[2] * s], M = [c[0] + d[0] * s * 0.45, c[1] + d[1] * s * 0.45 + 0.01, c[2] + d[2] * s * 0.45];
      const A3 = [M[0] - ux, M[1] - dy, M[2] - uz], B3 = [M[0] + ux, M[1] + dy, M[2] + uz];
      for (const q of [[c, A3, T], [c, T, B3], [c, T, A3], [c, B3, T]]) for (const v of q) vt(v, n, g, v === c ? k * 0.5 : k);
    };
    /* A GARDEN WALL from P to Q ([x, z]), its foot at y0, h high to the top of its coping: brick in its bond, a stone coping that throws
       the rain off, a capped pier at each end and every three metres between. o: { brick its colour (else the street's), pier false: none,
       iron a railing standing on it, this high } */
    const wall = function (P, Q, y0, h, o) {
      o = o || {};
      const dx = Q[0] - P[0], dz = Q[1] - P[1], L = Math.hypot(dx, dz), ex = dx / L, ez = dz / L;
      if (!(L > 0.25)) return;
      const hex = o.brick || BRICK[(h01(Math.round(P[0] / 40), Math.round(P[1] / 40), 0x7c1) * BRICK.length) | 0], STONE = 0xb4ab9a, hw = h > 1.4 ? 0.18 : 0.12, body = h - 0.07, UPN = [0, 1, 0];
      const at = function (u, y, v) { return [P[0] + ex * u - ez * v, y0 + y, P[1] + ez * u + ex * v]; };
      const block = function (u0, u1, v, a, b, mat, col, foot) {
        const c = [(col >> 16 & 255) / 740, (col >> 8 & 255) / 740, (col & 255) / 740], z = foot ? { zone: "foot" } : null;
        const lay = function (p, q, r) { const U = sub(q, p), V = sub(r, p), d = add(q, V); quad(host, p, U, V, MAT[mat], col, z); for (const e of [p, q, d, p, d, r]) vt(e, UPN, c, 1); };
        lay(at(u0, a, v), at(u1, a, v), at(u0, b, v)); lay(at(u1, a, -v), at(u0, a, -v), at(u1, b, -v));
        lay(at(u0, a, -v), at(u0, a, v), at(u0, b, -v)); lay(at(u1, a, v), at(u1, a, -v), at(u1, b, v));
        lay(at(u0, b, v), at(u1, b, v), at(u0, b, -v));
      };
      const pw = hw + 0.09, n = o.pier === false ? 0 : Math.max(1, Math.round((L - 2 * pw) / 3.1)), up = o.iron ? h + o.iron * 0.96 : h + 0.1;
      block(n ? pw : 0, n ? L - pw : L, hw, -0.1, body, "brick", hex, true); block(n ? pw : 0, n ? L - pw : L, hw + 0.045, body, h, "concrete", STONE);
      for (let i = 0; i <= n && n; i++) { const u = pw + (L - 2 * pw) * i / n; block(u - pw, u + pw, pw, -0.1, up, "brick", hex, true); block(u - pw - 0.05, u + pw + 0.05, pw + 0.05, up, up + 0.08, "concrete", STONE); }
      if (o.iron) {
        // the railing: two rails and its bars, spear-headed
        const K = [0.028, 0.031, 0.034], bar = function (a, b, r) {
          const d = sub(b, a), up2 = Math.abs(d[1]) > 0.1, s1 = up2 ? [ex * r, 0, ez * r] : [0, r, 0], s2 = [-ez * r, 0, ex * r];
          const c = [add(s1, s2), sub(s2, s1), sub(neg(s1), s2), sub(s1, s2)];
          for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4], m = [(p[0] + q[0]) / r / 2, (p[1] + q[1]) / r / 2, (p[2] + q[2]) / r / 2]; for (const v of [add(a, p), add(a, q), add(b, q), add(a, p), add(b, q), add(b, p)]) vt(v, m, K, 1); for (const v of [add(a, q), add(a, p), add(b, q), add(b, q), add(a, p), add(b, p)]) vt(v, m, K, 1); }
        };
        for (let i = 0; i < n; i++) {
          const a = pw + (L - 2 * pw) * i / n + pw, b = pw + (L - 2 * pw) * (i + 1) / n - pw, m = Math.max(1, Math.round((b - a) / (LITE ? 0.26 : 0.13)));
          for (const y of [0.1, o.iron - 0.16]) bar(at(a, h + y, 0), at(b, h + y, 0), 0.018);
          for (let j = 0; j < m; j++) { const u = a + (b - a) * (j + 0.5) / m; bar(at(u, h, 0), at(u, h + o.iron, 0), 0.009); }
        }
      }
    };
    /* low box round a bed, clipped, from P to Q ([x, z]), its foot at y0, h high: battered sides, softened top edges.
       o: { w how thick (0.62), green 0..3, loose nobody has cut it lately, ends 1 | 2 which of its ends are seen (3) } */
    const hedge = function (P, Q, y0, h, o) {
      o = o || {};
      const dx = Q[0] - P[0], dz = Q[1] - P[1], L = Math.hypot(dx, dz), ex = dx / L, ez = dz / L, hw = (o.w || 0.62) / 2, g = GREEN[(o.green | 0) % 4], hex = hexOf(g, 3), r = Math.min(0.075, hw * 0.4), ends = o.ends == null ? 3 : o.ends;
      if (!(L > 0.05)) return;
      const at = function (u, y, v) { return [P[0] + ex * u - ez * v, y0 + y, P[1] + ez * u + ex * v]; }, UPN = [0, 1, 0], m0 = 0.012;
      const lay = function (a, b, c, k) {                       // a, b along its foot, c over a
        const V = sub(c, a), d = add(b, V), cx = (P[0] + Q[0]) / 2, cz = (P[1] + Q[1]) / 2, m = m0;
        quad(host, a, sub(b, a), V, MAT.leaf, hex, null);
        // (the body, a little inside its leaves: what casts the shadow)
        const I = function (v) { const qx = v[0] - cx, qz = v[2] - cz, u = qx * ex + qz * ez, w = qz * ex - qx * ez; return [v[0] - m * (Math.sign(u) * ex - Math.sign(w) * ez), v[1] - m, v[2] - m * (Math.sign(u) * ez + Math.sign(w) * ex)]; };
        for (const v of [a, b, d, a, d, c]) vt(I(v), UPN, g, k);
      };
      const nb = LITE ? 1 : Math.max(1, Math.ceil(L / 2.4));
      for (let j = 0; j < nb; j++) {
        const u0 = L * j / nb, u1 = L * (j + 1) / nb;
        for (const e of [1, -1]) {
          const a = e > 0 ? u0 : u1, b = u0 + u1 - a;
          lay(at(a, -0.02, e * hw * 0.88), at(b, -0.02, e * hw * 0.88), at(a, h - r, e * hw), 0.4);
          lay(at(a, h - r, e * hw), at(b, h - r, e * hw), at(a, h, e * (hw - r)), 0.6);
        }
        lay(at(u0, h, hw - r), at(u1, h, hw - r), at(u0, h, r - hw), 0.8);
      }
      for (const e of [1, 2]) if (ends & e) {                   // the cut end, to the run's own outline
        const k = e === 1 ? 1 : -1, F = [[-0.88 * hw, -0.02], [0.88 * hw, -0.02], [hw, h - r], [hw - r, h], [r - hw, h], [-hw, h - r]].map(function (q) { return at(e === 1 ? 0 : L, q[1], q[0] * k); });
        for (let i = 1; i < 5; i++) { tri(host, F[0], F[i], F[i + 1], MAT.leaf, hex, null); for (const v of [F[0], F[i], F[i + 1]]) vt([v[0] + ex * m0 * k, v[1] - m0, v[2] + ez * m0 * k], UPN, g, 0.4); }
      }
      const big = o.loose ? 0.1 : 0.06;
      for (let i = 0, m = Math.round(L * (LITE ? (o.loose ? 15 : 11) * 0.22 : o.loose ? 18 : 15) * Math.max(1, hw / 0.4)); i < m; i++) {
        const u = L * h01(P[0] + i, P[1], 0x7ec), v0 = 2 * h01(P[0], P[1] + i, 0x7ee) - 1, v = (i % 3 ? Math.sign(v0) * (1 - 0.18 * v0 * v0) : v0) * (hw - 0.02), an = h01(P[0] + i, P[1] + i, 0x7ef) * 6.2832, l = h01(P[0] - i, P[1], 0x7f0), far = i % 5 === 0 ? 1.7 : 1;
        sprig(at(u, h - (Math.abs(v) > hw - r ? 0.04 : 0.01), v), [Math.cos(an) * 0.6, 0.8, Math.sin(an) * 0.6], (big + 0.07 * l) * far, g, 0.9 + 0.5 * l, l);
      }
      // and out of the sides and the ends, fewer and shorter
      const out = function (u, y, v, nu, nv, l) { const t = (l - 0.5) * 1.1, du = nu + (nu ? 0 : t), dv = nv + (nv ? 0 : t), q = Math.hypot(du, 0.45, dv); sprig(at(u, y, v), [(ex * du - ez * dv) / q, 0.45 / q, (ez * du + ex * dv) / q], big * 0.9 + 0.05 * l, g, 0.55 + 0.45 * y / h + 0.3 * l, l); };
      for (let i = 0, m = LITE ? 0 : Math.round(L * h * 5); i < m; i++) { const e = i & 1 ? 1 : -1, y = h * (0.05 + 0.9 * h01(P[0] + i, P[1], 0x7f1)); out(L * h01(P[0], P[1] - i, 0x7f2), y, e * hw * (0.87 + 0.12 * y / h), 0, e, h01(P[0] - i, P[1] + i, 0x7f3)); }
      for (const e of [1, 2]) if (ends & e && !LITE) for (let i = 0, m = Math.round(2 * hw * h * 26) + 4; i < m; i++) out(e === 1 ? 0.01 : L - 0.01, h * (0.06 + 0.9 * h01(P[0] + i, Q[1], 0x7f4 + e)), (2 * h01(Q[0], P[1] + i, 0x7f6 + e) - 1) * hw * 0.88, e === 1 ? -1 : 1, 0, h01(Q[0] + i, Q[1] - i, 0x7f8));
      for (const e of [1, 2]) if (ends & e && !LITE) for (let i = 0, m = Math.round(h * 9) + 4; i < m; i++) { const f = h01(P[0] - i, Q[1], 0x7fa + e), l = h01(Q[0] - i, P[1], 0x7fc), up = i % 4 === 0; out(e === 1 ? 0.02 : L - 0.02, up ? h - 0.03 : h * (0.08 + 0.9 * f), up ? (2 * f - 1) * hw : (i & 1 ? 1 : -1) * hw * (0.87 + 0.1 * f), e === 1 ? -0.7 : 0.7, up ? 0.2 : i & 1 ? 0.7 : -0.7, l); }
    };
    /* a bush, its foot at (x, y0, z), r about, h high: world/vegetation.js's, all of them (V.shrub). kind: "ball" clipped, "loose" let
       grow, "column" a cypress, "cone" cut to one; "spike", blades, is drawn here. bloom 0..3: nothing, white, pink, yellow */
    const bush = function (x, y0, z, r, h, kind, salt, bloom) {
      const H1 = function (k) { return h01(x * 3.1 + k * 1.37, z * 2.3 - k * 0.71, salt); }, gi = (H1(90) * 4) | 0, g = GREEN[gi];
      if (kind === "spike") {
        for (let i = 0, m = LITE ? 7 : 15; i < m; i++) {
          const a = i * 2.399 + H1(i), l = r * (0.35 + 0.75 * H1(i + 20)), hh = h * (0.6 + 0.5 * H1(i + 40)), w = 0.022 + 0.012 * H1(i + 60), c = Math.cos(a), s = Math.sin(a), k = 0.9 + 0.7 * H1(i + 70), n = [c * 0.4, 0.85, s * 0.4];
          for (const e of [1, -1]) { vt([x + c * 0.04 - s * w * e, y0, z + s * 0.04 + c * w * e], n, g, k * 0.45); vt([x + c * l, y0 + hh, z + s * l], n, g, k * 1.25); vt([x + c * 0.04 + s * w * e, y0, z + s * 0.04 - c * w * e], n, g, k * 0.45); }
        }
        return;
      }
      const V = CBZ.vegetationKit; if (!V) return;
      const name = (kind === "loose" ? r < 0.25 ? "posy" : "bush" : kind) + (bloom ? " " + ["white", "pink", "yellow"][(bloom - 1) % 3] : ""), S = V.shrub(name), a = 0.92 + 0.16 * H1(92);
      pending.push({ kind: name, q: [x, y0 - 0.01, z, H1(91) * 6.2832, 2 * r / S.w * a, h / S.h, 2 * r / S.d / a, bloom ? null : BUSH[gi]], x: x, z: z, g: host, _grp: host, _own: own() });
    };
    return { wall: wall, hedge: hedge, bush: bush, sprig: sprig };
  }
  function garden(root, name, fn, cast) {
    const acc = { p: [], n: [], c: [] }, was = pending; let L;
    pending = [];
    try { fn(grower(acc, null)); } finally { L = pending; pending = was; }
    const B = L.filter(function (r) { return r.kind; }); L = L.filter(function (r) { return !r.kind; });
    let first = null; for (const k of new Set(B.map(function (r) { return r.kind; }))) first = bushes(root, k, B.filter(function (r) { return r.kind === k; }), cast !== false) || first;
    if (!acc.p.length) return first;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(acc.p, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(acc.n, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(acc.c, 3));
    const body = new THREE.Mesh(geo, CBZ.propMaterial()); body.name = name; body.castShadow = cast !== false; body.receiveShadow = true; root.add(body);
    if (L.length) { const im = laid(L); im.name = name + "-leaves"; root.add(im); }
    return body;
  }

  const bushes = function (root, kind, L, cast) { return CBZ.vegetationKit.shrubs(root, kind, L.map(function (r) { return r.q; }), null, cast); };

  let GEO = null;
  function unit() {
    if (GEO) return GEO;
    GEO = new THREE.BufferGeometry();
    GEO.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    GEO.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    GEO.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
    GEO.setIndex([0, 1, 2]);
    return GEO;
  }
  const pools = [], _c = new THREE.Color();
  function make(recs, owner) {
    let root = null;
    for (const r of recs) if (r.g && r.g.parent) { root = CBZ.poolIdentityHost ? CBZ.poolIdentityHost(r.g) || r.g.parent : r.g.parent; break; }
    if (!root) root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ._cityRootBuilding || CBZ.scene;
    if (!root) return;
    const cells = new Map(), SECT = sect();
    for (const r of recs) { const k = Math.floor((r.kind ? r.x : r.m[12]) / SECT) + "," + Math.floor((r.kind ? r.z : r.m[14]) / SECT) + (r.kind || ""); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(r); }
    cells.forEach(function (L) {
      const im = L[0].kind ? bushes(root, L[0].kind, L, true) : laid(L); if (!im) return;
      if (L[0].kind) { im._cbzCellSphere = im.boundingSphere; for (const r of L) r.g = null; }
      im.userData.masonryPool = true; im.userData.packFar = 1;
      root.add(im); pools.push(im); if (CBZ.poolGive) CBZ.poolGive(im, owner);
    });
  }
  function laid(L) {
    const im = new THREE.InstancedMesh(unit().clone(), material(), L.length), B = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
    for (let i = 0; i < L.length; i++) {
      const m = L[i].m; im.instanceMatrix.array.set(m, i * 16); im.setColorAt(i, _c.setHex(L[i].c));
      for (let k = 0; k < 3; k++) { const p = m[12 + k], u = m[k], v = m[4 + k]; B[2 * k] = Math.min(B[2 * k], p, p + u, p + v); B[2 * k + 1] = Math.max(B[2 * k + 1], p, p + u, p + v); }
      L[i].g = null;
    }
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    im._cbzCellSphere = im.boundingSphere = new THREE.Sphere(new THREE.Vector3((B[0] + B[1]) / 2, (B[2] + B[3]) / 2, (B[4] + B[5]) / 2), Math.hypot(B[1] - B[0], B[3] - B[2], B[5] - B[4]) / 2 + 0.01);
    im.name = "house-skin"; im.castShadow = false; im.receiveShadow = true; im.frustumCulled = true;
    im.raycast = function () {};                    // (what is hit is the wall behind it)
    return im;
  }
  function flush() {
    if (!pending.length) return;
    const L = pending; pending = [];
    if (CBZ.poolsByOwner) CBZ.poolsByOwner(L, make); else make(L, null);
  }
  if (CBZ.streamBus) CBZ.streamBus(pools, "houseSkinPools");

  const _p = new THREE.Vector3();
  function clear(x0, x1, z0, z1) {
    for (const im of pools) {
      if (!im || !im.instanceMatrix) continue;
      const S = im._cbzCellSphere;
      im.updateWorldMatrix(true, false);
      if (S) { _p.copy(S.center).applyMatrix4(im.matrixWorld); if (_p.x + S.radius < x0 || _p.x - S.radius > x1 || _p.z + S.radius < z0 || _p.z - S.radius > z1) continue; }
      const A = im.instanceMatrix.array; let hit = false;
      for (let i = 0; i < im.count; i++) {
        const o = i * 16;
        _p.set(A[o + 12], A[o + 13], A[o + 14]).applyMatrix4(im.matrixWorld);
        if (_p.x < x0 || _p.x > x1 || _p.z < z0 || _p.z > z1) continue;
        for (let k = 0; k < 11; k++) A[o + k] = 0;
        hit = true;
      }
      if (hit) im.instanceMatrix.needsUpdate = true;
    }
  }

  CBZ.houseSkin = { MAT: MAT, COURSE: COURSE, tri: tri, quad: quad, grower: grower, garden: garden, hexOf: hexOf, flush: flush, clear: clear, pending: function () { return pending.length; }, material: material };
})();
