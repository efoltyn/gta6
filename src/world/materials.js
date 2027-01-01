/* ============================================================
   world/materials.js — material factory, box helper, textures.
   These are the building blocks every world/* module uses.

   WET ROADS (rain tie-in): CBZ.roadMat() hands out a shared, cached
   MeshStandardMaterial (asphalt look, textured with checkerTex — same
   canvas approach ground.js already uses for the Lambert path) that
   this file itself keeps damp-looking while it rains. weather.js is
   the source of truth for rain intensity (CBZ.weather.intensity) but
   loads AFTER this file in index.html, so we never touch it at
   module-load time — only inside the per-frame tick below, feature-
   detected every call. "Wet" here is the cheap, definitely-works
   version the research pass calls for: darken the base colour toward
   wet-asphalt black, drop roughness (shinier/tighter highlight) and
   raise metalness a touch so it picks up whatever envMap exists,
   ALL interpolated (never snapped) so puddles build up over the
   seconds rain intensity rises and dry back out the same way. No
   render-target planar reflection pass — a second scene render per
   frame for every wet road tile is exactly the draw-call regression
   this engine's budget forbids, and MeshStandardMaterial's specular
   response already sells "wet" convincingly at zero extra draw calls.
   Existing MeshLambertMaterial road tiles (ground.js, world.js, etc.)
   are untouched — Lambert has no roughness/metalness to animate, and
   this file must not change what OTHER files already construct.

   ------------------------------------------------------------------
   TIERED PBR (2026-07): CBZ.cmat() now has TWO bodies for every cache
   key — the original MeshLambertMaterial and a MeshStandardMaterial
   "twin" with sane roughness/metalness and the shared PMREM
   environment. Which one a call site receives depends on the live
   quality tier (CBZ.gfxTier.pbr, tiers 3-4 by default). The signature,
   the cache semantics and the `_shared` contract are IDENTICAL, so all
   ~250 existing CBZ.cmat() call sites are untouched and unaware.

   WHY TWINS AND NOT A STRAIGHT SWAP — this is the single biggest
   performance trap in the whole render stack. core/batch.js's
   mergeableKeyV2() refuses to merge anything that is not
   MeshLambertMaterial/MeshBasicMaterial ("Standard/Phong keep their
   look") and refuses anything carrying a `.map`. Handing Standard
   materials to the world builders would therefore have silently
   un-merged the entire static city shell and resurrected the ~2200
   draw calls batching exists to kill. Keeping BOTH bodies alive, each
   pointing at the other through `_cbzTwin`, lets core/gfx.js swap the
   whole scene back to Lambert for the duration of the batch pass and
   restore Standard on the survivors afterwards — so the merge set is
   byte-for-byte what it always was, and the draw-call count does not
   move by one. Merged geometry gets its PBR back a different way: gfx
   promotes the batcher's own output materials, of which there are a
   handful, at zero draw-call cost.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // GFX_PBR_MATERIALS (owner: "make the world like 100x realer feeling").
  // On → CBZ.cmat() hands out MeshStandardMaterial twins on quality tiers that
  // ask for them (CBZ.gfxTier.pbr), so shared surfaces gain roughness,
  // metalness and environment reflection instead of flat Lambert. Flip false
  // (or ?cfg_GFX_PBR_MATERIALS=0) and every call site silently returns to the
  // exact Lambert material it got before — a true one-line revert.
  if (CBZ.CONFIG.GFX_PBR_MATERIALS == null) CBZ.CONFIG.GFX_PBR_MATERIALS = true;
  // GFX_ROAD_DETAIL — procedural asphalt normal/roughness maps on CBZ.roadMat.
  // Roads are the largest continuous surface in the game AND already the only
  // material with live roughness/metalness (the wet-rain tie-in below), so a
  // normal map is what finally makes wet highlights scatter instead of mirror.
  // Draw-call safe: roadMat instances are already textured/Standard and were
  // therefore ALREADY excluded from every batch pass — adding more maps to
  // them cannot change the merge set.
  if (CBZ.CONFIG.GFX_ROAD_DETAIL == null) CBZ.CONFIG.GFX_ROAD_DETAIL = true;
  // Jail geometry belongs to one mode-owned root. Survival's builder reparents
  // the handful of addBox results it creates into its own arena immediately.
  const scene = CBZ.prisonRoot || CBZ.scene;

  // ---- PEOPLE COLOURS SHOW AS AUTHORED (the look curve) ------------------
  // A hex here goes to the shader as typed and is lit as if it were linear,
  // then the tone map (core/renderer.js) and the sRGB encode lift it: fair
  // skin 0xf0c39a showed as cream (231,218,203), the orange jumpsuit as
  // yellow (242,190,79). The world is tuned to that; skin and cloth are not,
  // they were picked as screen colours.
  // A material marked with CBZ.lookMat carries the define CBZ_LOOK, and its
  // shader runs the surface colour (colour x map x vertex/instance colour)
  // through cbzLook before lighting. The curve is the inverse of the display
  // chain on the grey axis (exposure 1.16, ACES fit, grade, sRGB encode) for a
  // surface under light 0.7, eased to 1.0 at the top so white stays below 1:
  // under that light an authored value shows as itself, within a few counts
  // from 0x20 to 0xf0. material.color keeps the AUTHORED hex, so every reader
  // (getHex compares, paintMesh, the instancer) works as before.
  // The mark rides on clones (Material.clone is wrapped below), and it is
  // part of the program key, so marked and unmarked materials never share.
  const LOOK_GLSL =
    "#if defined( CBZ_LOOK ) || defined( LAMBERT ) || defined( PHONG ) || defined( STANDARD )\n" +
    "uniform float cbzWorldLook;\n" +
    "vec3 cbzLook( vec3 c ) {\n" +
    "\tc = clamp( c, 0.0, 1.0 );\n" +
    "\treturn c * ( 0.1091 + c * ( 2.0307 + c * ( -6.4759 + c * ( 9.4101 - 4.0739 * c ) ) ) );\n" +
    "}\n" +
    "#endif\n";
  /* ---- SKIN AND CLOTH HAVE A SURFACE (2026-12-21, owner: "everything realer")
     A person was one flat colour per part, lit. The same marked materials now
     read one small per-vertex record, `bodyFx` (entities/character.js bakes it
     into the shared body geometry, bytes, no texture, no draw call):
       x  how deep in a crease this is: between the muscles, under the chest and
          the jaw, in the armpit, the sockets, the ear, the grooves of the hair.
          A crease on skin is not grey, it is a darker, REDDER skin: the colour
          is raised to a power (which deepens and saturates any tone, fair or
          dark) as well as dimmed.
       y  blush: cheeks, nose, ears, lips' edge, knuckles, elbows, knees.
       z  cloth that folds here: the inside of the elbow, the armpit, the waist,
          behind the knee, over the shoe. Folds are a bump computed per pixel in
          the body's own metres, faded out by 14 m.
     and a faint unevenness of tone over all of it, and the soft edge light skin
     and cloth both have (a Lambert ball has none, which is what reads as
     plastic). w is 0.5 on every vertex that has the record: a hat or a holster
     drawn with this material has no such array, and reads whatever constant
     GL last left in that slot, always with w = 1. That is "no record".
     w FROM .26 TO .49 IS THE END OF A SLEEVE OR A TROUSER LEG: y says which kind,
     w how far from its edge (cbzHem draws the stitches, ribs and buttons).
     w also carries a gloss, 0.5 none .. 0.75 full: the bridge of the nose, the
     cheekbones, the lower lip.
     w UNDER A QUARTER IS BARE SKIN (2026-12-27, entities/faces.js writes a head's;
     CBZ.skinRec(shut, blood, shine) makes the four bytes for any other). Then
       x  how shut in: deeper is darker and redder; 1 the inside of the mouth
       y  over a half the blood under it, under a half cut hair in it: a shaved
          scalp, a day's beard. Close by, it is dots
       z  half is the border of the lips, more is lip; 0.30 plain skin, and less
          is freckles, the most at 0
       w  0.13; more where it shines (nose, brow), less where it is dry and lined
     and its light is skin's: the edge of a shadow goes red before it goes dark,
     and there is oil on it, so a light has a place where it shines. An eye
     (CBZ.eyeLook, CBZ_EYE) is wet: the lamp and the sky are in it.
     w OVER .77 (and under .98) IS A HAND'S SKIN: the same skin, and z is how much
     of the palm it is, 0 .. 0.8 (paler and pinker, on dark skin most of all);
     0.86 a nail, 1 its free edge. Blood under a half, a tenth at most, is how far
     the veins stand out on the back of it, and on the palm side the line a joint
     folds along; on the palm the shine only says which hand it is (over 0: a right). CBZ.handRec(shut, blood, palm, shine) writes it.
     A hand is drawn in metres, so its grain is the same size down the player's
     own lens as on a body.
     HAIR has a material of its own (hairMat, the define CBZ_HAIR: it may drop
     pixels, and nothing else on a body should pay for that) and reads the same
     record in its own way: x how deep in the hair this is, y how thin it grows
     here (0 closed .. 1 bare skin), z and w the way it is combed, in the frame
     hairFrame lays round the normal; the length of that says what grows: 1
     combed strands, 0.66 cropped, 0.33 coils. uv is its place on the hair map
     (paintHair): 6 cm to the unit across the strands and 25 cm along them (coils:
     30 cm both ways). Between 1 and 0.66 the strands thin out over cropped hair.
     CBZ.bodyDetailJS is the same arithmetic for tools/rig-render.mjs. */
  const HAIR_PARS = "\t#ifdef CBZ_HAIR\n\t\tvarying vec4 vHairT;\n\t\tvarying vec2 vHairUv;\n\t#endif\n";
  const FX_VPARS = "\n#ifdef CBZ_LOOK\n\tattribute vec4 bodyFx;\n\tvarying vec4 vBodyFx;\n\tvarying vec3 vBodyP;\n" + HAIR_PARS + "#endif\n";
  // position in metres in the part's own axes, whatever scale it is drawn at
  // (a pooled limb is a unit shape under its instance matrix)
  // (CBZ.lookVertex(record, scale, place, normal, turn, uv): the same lines for a corner that comes out of a table,
  // core/drawpack.js; turn( ) brings a direction of the shape into the eye's axes)
  CBZ.lookVertex = (rec, size, at, nrm, turn, uv) => {
    const w = rec + ".w", hand = "( " + w + " > 0.77 && " + w + " < 0.98 )";
    return "\tvBodyFx = " + w + " > 0.25 && " + w + " < 0.76 ? vec4( " + rec + ".xyz, ( " + w + " - 0.502 ) * 4.0 ) : " +
      w + " > 0.01 && " + w + " < 0.26 ? vec4( " + rec + ".x, " + rec + ".y * 2.0 - 1.0, " + rec + ".z, 4.0 + ( " + w + " - 0.13 ) * 9.5 ) : " +
      hand + " ? vec4( " + rec + ".x, " + rec + ".y * 2.0 - 1.0, 2.0 + " + rec + ".z, 4.0 + ( " + w + " - 0.875 ) * 10.0 ) : vec4( 0.0 );\n" +
      size + "\tvBodyP = " + at + " * ( " + hand + " ? vec3( 1.0 ) : cbzS );\n" +
      "\t#ifdef CBZ_HAIR\n\t{ vec3 hn = " + nrm + "; float ha = 1.0 / max( 1.0 + hn.y, 0.02 ), hb = - hn.x * hn.z * ha; vec2 hq = vec2( vBodyFx.z * 2.0 - 1.0, vBodyFx.w );\n" +
      "\t\tvec3 ht = vec3( 1.0 - hn.x * hn.x * ha, - hn.x, hb ) * hq.x + vec3( hb, - hn.z, 1.0 - hn.z * hn.z * ha ) * hq.y;\n" +
      "\t\tvHairT = vec4( normalize( " + turn("ht") + " + 1.0e-5 ), length( hq ) ); vHairUv = " + uv + "; }\n\t#endif\n";
  };
  // (out, o: the array it is for and where in it. A body asks for thousands of them while it is made)
  const byteOf = (v) => Math.max(0, Math.min(255, Math.round(255 * v)));
  CBZ.skinRec = (shut, blood, shine, out, o) => {
    const r = out || [0, 0, 0, 0], i = o || 0;
    r[i] = byteOf(shut || 0); r[i + 1] = byteOf(0.5 + 0.5 * (blood || 0)); r[i + 2] = byteOf(0.30); r[i + 3] = byteOf(0.13 + 0.105 * (shine || 0)); return r;
  };
  const byte = (v) => v <= 0 ? 0 : v >= 1 ? 255 : (255 * v + 0.5) | 0;
  CBZ.handRec = (shut, blood, palm, shine, out, o) => {
    out[o] = byte(shut < 0.94 ? shut : 0.94); out[o + 1] = byte(0.5 + 0.5 * blood); out[o + 2] = byte(palm); out[o + 3] = byte(0.875 + 0.095 * (shine < -1 ? -1 : shine > 1 ? 1 : shine));
  };
  const FX_VERT = "\n#ifdef CBZ_LOOK\n" + CBZ.lookVertex("bodyFx",
    "\tvec3 cbzS = vec3( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ), length( modelMatrix[ 2 ].xyz ) );\n" +
    "\t#ifdef USE_INSTANCING\n\t\tcbzS *= vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );\n\t\tmat3 cbzTurn = mat3( modelViewMatrix ) * mat3( instanceMatrix );\n\t#else\n\t\tmat3 cbzTurn = mat3( modelViewMatrix );\n\t#endif\n",
    "position", "normal", (t) => "cbzTurn * " + t, "uv") + "#endif\n";
  const FX_FPARS = "\n#ifdef CBZ_LOOK\n" +
    "varying vec4 vBodyFx;\nvarying vec3 vBodyP;\nfloat cbzFold = 0.0, cbzEven = 1.0;\n" + HAIR_PARS +
    "#ifdef CBZ_HAIR\nuniform highp sampler2DArray cbzHairMap; uniform vec2 cbzHairDots;\nvec4 cbzH = vec4( 0.5 );\nfloat cbzNV = 1.0, cbzHA = 1.0, cbzHFar = 0.0, cbzCrop = 0.0, cbzFair = 0.0;\nvec3 cbzHT = vec3( 0.0, 1.0, 0.0 );\n" +
    "vec4 cbzStrands( vec2 uv, vec2 dx, vec2 dy, vec2 k, float sheet, inout float lv, inout float px ) {\n" +
    "\tuv *= k; dx *= k; dy *= k; px = 512.0 * length( vec2( dx.x, dy.x ) ); if ( sheet == 1.0 ) px = max( px, 256.0 * length( vec2( dx.y, dy.y ) ) );\n" +
    // (combed strands only grow wider, coils all ways, cropped hairs wider and half as much longer: a grain, not a fur)
    "\tlv = clamp( log2( max( px, 0.01 ) / 2.2 ), 0.0, 4.0 ); float n = floor( lv ), a = sheet * ( sheet < 1.5 ? 1.0 : 0.2 ); vec2 z = exp2( - n * vec2( 1.0, a ) ), z2 = z * exp2( - vec2( 1.0, a ) );\n" +
    "\treturn mix( textureGrad( cbzHairMap, vec3( uv * z, sheet ), dx * z, dy * z ), textureGrad( cbzHairMap, vec3( uv * z2 + 0.37, sheet ), dx * z2, dy * z2 ), smoothstep( 0.2, 0.8, lv - n ) );\n}\n#endif\n" +
    // (warped sines, no lattice: a hash of floor() cells is only continuous if
    // floor and fract agree to the last bit, and where Metal's fast maths had
    // them disagree a pixel at a cell's edge drew the wrong cell, dashed lines
    // round every chest)
    "float cbzNoise( vec3 p ) { vec3 q = p + 1.3 * sin( p.yzx * 1.31 + vec3( 1.7, 4.1, 2.3 ) ); return 0.5 + 0.1667 * ( sin( q.x * 2.3 ) + sin( q.y * 2.7 + 1.3 ) + sin( q.z * 2.1 + 2.9 ) ); }\n" +
    // fine: how many metres of it a dot of the screen covers. What is smaller than that is not there
    // cbzGrain: six waves that cross every way, -1..1, p in radians: no direction, no repeat an eye finds
    "float cbzGrain( vec3 p ) { p += 2.1 * sin( p.yzx * 0.31 + vec3( 0.0, 2.1, 4.2 ) ) + 1.3 * sin( p.zxy * 0.73 + vec3( 1.0, 3.7, 5.3 ) ); vec3 s = sin( vec3( dot( p, vec3( 0.82, 0.41, -0.40 ) ), dot( p, vec3( -0.35, 0.77, 0.53 ) ), dot( p, vec3( 0.44, -0.56, 0.70 ) ) ) + vec3( 0.3, 1.9, 4.1 ) ) + sin( vec3( dot( p, vec3( 0.14, 1.07, -0.33 ) ), dot( p, vec3( -0.65, -0.07, 0.64 ) ), dot( p, vec3( 0.68, 0.53, 0.64 ) ) ) + vec3( 2.2, 5.1, 0.7 ) ); return ( s.x + s.y + s.z ) * 0.36; }\n" +
    "#ifndef CBZ_HAIR\nvec3 cbzSkin( vec3 c, float near, float fine ) {\n" +
    "\tfloat fair = smoothstep( 0.24, 0.74, dot( c, vec3( 0.30, 0.59, 0.11 ) ) ), bl = max( 0.0, vBodyFx.y ), ha = 0.72 * smoothstep( 0.22, 0.62, - vBodyFx.y ) + 0.40 * max( 0.0, - vBodyFx.y ) * ( 1.0 - smoothstep( 0.22, 0.62, - vBodyFx.y ) ), hd = step( 1.5, vBodyFx.z ), dry = max( 0.0, 4.0 - vBodyFx.w ) * ( 1.0 - step( 2.4, vBodyFx.z ) ), cr = 1.0 - hd * ( 1.0 - smoothstep( 0.0, 0.03, - vBodyP.z ) ), pk = hd * ( vBodyFx.z - 2.0 ), nl = smoothstep( 0.80, 1.0, pk ), lz = mix( vBodyFx.z, 0.30, hd ), lip = smoothstep( 0.455, 0.545, lz );\n" +
    // (a fair skin in the sun is not white: what is picked for it is its colour in shade)
    "\tc *= mix( vec3( 1.0 ), vec3( 0.90, 0.84, 0.82 ), fair );\n" +
    "\tif ( hd > 0.5 ) { c = mix( c, mix( c * vec3( 1.10, 0.96, 0.93 ), vec3( 0.80, 0.55, 0.46 ), mix( 0.78, 0.40, fair ) ), min( pk, 0.8 ) * 0.75 ); c = mix( c, vec3( 0.90, 0.82, 0.74 ), nl * 0.44 ); ha = 0.0; }\n" +
    "\tif ( near > 0.0 ) {\n" +
    // no skin is one colour: the blood in it lies in clouds
    // (not where a hand meets its arm: the arm has clouds of its own there)
    "\t\tfloat a = ( cbzNoise( vBodyP * 24.0 + 5.0 ) - 0.5 ) * cr, b = ( cbzNoise( vBodyP * 92.0 ) - 0.5 ) * cr;\n" +
    // a hand (mm; the thumb is on the side of x < 0): on its back the veins, up from between the knuckles, across, and off
    // either side of the wrist; in its palm the lines of the heart, the head and life; the fold of every joint
    "\t\tif ( hd > 0.5 && fine < 0.0016 ) { float vn = 10.0 * max( 0.0, - vBodyFx.y ), u = - vBodyP.z * 1000.0, x = vBodyP.x * 1000.0, seen = 1.0 - smoothstep( 0.0005, 0.0016, fine );\n" +
    "\t\t\tif ( pk > 0.45 && nl < 0.01 ) { x *= sign( vBodyFx.w - 4.0 ); float r = clamp( ( u - 30.0 ) / 36.0, 0.0, 1.0 ), r3 = r * r * r; vec3 d = vec3( u - 84.0 + 0.28 * x + 0.0025 * x * x, u - 67.0 + 23.0 * smoothstep( -14.0, 34.0, x ), ( x + 5.0 + 30.0 * r3 * r ) * inversesqrt( 1.0 + 11.0 * r3 * r3 ) );\n" +
    "\t\t\t\td = exp( - d * d * 1.1 ) * vec3( smoothstep( -24.0, -16.0, x ), 1.0 - smoothstep( 18.0, 30.0, x ), smoothstep( 6.0, 24.0, u ) * ( 1.0 - smoothstep( 66.0, 70.0, u ) ) );\n" +
    "\t\t\t\tfloat w = seen * max( 0.8 * max( max( d.x, d.y ), d.z ) * smoothstep( -0.032, -0.026, vBodyP.y ), smoothstep( 0.42, 0.95, vn ) ); cbzFold -= 0.10 * w; c *= 1.0 - w * vec3( 0.15, 0.25, 0.27 ); }\n" +
    "\t\t\telse if ( vn > 0.02 ) { vec4 d = vec4( x + 18.0 + 4.5 * sin( u * 0.062 + 0.6 ) + 1.2 * sin( u * 0.21 ), x + 1.0 + 6.0 * sin( u * 0.055 + 2.2 ), x - 15.0 + 5.0 * sin( u * 0.070 + 1.1 ) + 1.1 * sin( u * 0.19 + 2.0 ), u - 46.0 - 7.0 * sin( x * 0.09 + 0.4 ) );\n" +
    "\t\t\t\td = exp( - d * d * vec4( 0.32, 0.38, 0.30, 0.42 ) ) * vec4( 1.0, smoothstep( 38.0, 56.0, u ), 0.9, 0.75 * smoothstep( -21.0, -14.0, x ) * ( 1.0 - smoothstep( 8.0, 15.0, x ) ) );\n" +
    "\t\t\t\tfloat w = seen * vn * ( 0.75 + a ) * max( max( d.x, d.y ), max( d.z, d.w ) ); cbzFold += 0.11 * w; c *= 1.0 - w * mix( vec3( 0.06, 0.05, 0.02 ), vec3( 0.13, 0.05, 0.00 ), fair ); }\n\t\t}\n" +
    "\t\tc *= 1.0 + near * ( vec3( 0.010, 0.075, 0.085 ) * a + vec3( 0.030, 0.055, 0.060 ) * b );\n" +
    "\t\tfloat spots = cbzEven * clamp( ( 0.30 - lz ) * 3.4, 0.0, 1.0 );\n" +
    // (freckles are dots, big ones and small ones, thick in one place and thin in the next: three waves multiplied, bent so that no row is left)
    "\t\tif ( spots > 0.0 ) { vec3 q = vBodyP * 900.0 + 1.5 * sin( vBodyP.yzx * 390.0 + vec3( 0.4, 2.7, 5.0 ) ) + 1.9 * sin( vBodyP.zxy * 171.0 + vec3( 3.1, 0.9, 4.4 ) ); float d = sin( q.x ) * sin( q.y ) * sin( q.z ), m = 0.50 - 0.75 * a - 0.45 * b;\n" +
    "\t\t\tc *= mix( vec3( 1.0 ), vec3( 0.80, 0.63, 0.51 ), near * spots * mix( 0.12, smoothstep( m, m + 0.22, d ), 1.0 - smoothstep( 0.4, 1.3, fine * 420.0 ) ) ); }\n" +
    // its grain, and the lines of a life across the brow, beside the eyes, round the neck
    "\t\tfloat p1 = cbzEven * ( 1.0 - smoothstep( 0.30, 0.95, fine * 900.0 ) ), p2 = cbzEven * ( 1.0 - smoothstep( 0.35, 1.1, fine * 430.0 ) );\n" +
    "\t\tif ( p1 > 0.0 ) { float g = cbzGrain( vBodyP * 4300.0 ); cbzFold += p1 * g * 0.0085; c *= 1.0 + p1 * 0.020 * g; }\n" +
    "\t\tif ( p2 > 0.0 ) { float g = cbzGrain( vBodyP * 1700.0 ); cbzFold += p2 * g * ( 0.0060 + 0.012 * max( 0.0, a ) ) * ( 1.0 - max( lip, nl ) ); }\n" +
    "\t\tif ( dry > 0.02 && p2 > 0.0 ) { vec3 q = hd > 0.5 ? vBodyP.xzy : vBodyP; float w = 0.5 + 0.5 * sin( q.y * mix( 690.0, 1500.0, hd ) + 7.0 * cbzNoise( q * vec3( 15.0, 11.0, 15.0 ) + 2.0 ) + 1.6 * cbzNoise( q * vec3( 60.0, 30.0, 60.0 ) ) ); w *= w; w *= w;\n" +
    "\t\t\tw *= p2 * dry * smoothstep( 0.28, 0.58, cbzNoise( q * vec3( 26.0, 90.0, 26.0 ) + 4.0 ) ); w *= 1.0 - 0.6 * hd; cbzFold -= 0.20 * w; c *= 1.0 - vec3( 0.16, 0.22, 0.24 ) * w; }\n" +
    "\t}\n" +
    "\tif ( ha > 0.0 ) { float w = 1.0 - smoothstep( 0.35, 1.2, fine * 1500.0 ), d = w > 0.0 ? mix( 0.5, smoothstep( -0.25, 0.55, cbzGrain( vBodyP * 3900.0 ) ), w * near ) : 0.5; \n" +
    // (its colour: black and grey, brown, red or fair, out of the head's own record)
    "\t\tfloat t = 3.0 * clamp( ( lz - 0.302 ) / 0.14, 0.0, 1.0 ); vec3 root = t < 1.0 ? mix( vec3( 0.44, 0.45, 0.50 ), vec3( 0.58, 0.53, 0.49 ), t ) : t < 2.0 ? mix( vec3( 0.58, 0.53, 0.49 ), vec3( 0.88, 0.76, 0.62 ), t - 1.0 ) : mix( vec3( 0.88, 0.76, 0.62 ), vec3( 0.88, 0.90, 0.78 ), t - 2.0 );\n" +
    "\t\tc = mix( c, c * root, min( 1.0, ha * ( 0.40 + 1.2 * d ) ) ); }\n" +
    "\tc *= mix( vec3( 1.0 ), mix( vec3( 1.01, 0.90, 0.88 ), vec3( 1.05, 0.79, 0.76 ), fair ), bl * ( 1.0 - lip ) );\n" +
    // lips are thin skin, redder the more blood is in them: a fair one's red, a dark one's browner and only a little lighter underneath; over a half of blood they are painted
    "\tif ( lip > 0.0 ) c = mix( c, mix( c * mix( vec3( 1.0 ), mix( vec3( 1.00, 0.83, 0.88 ), vec3( 0.90, 0.62, 0.66 ), fair ), 0.58 + 0.42 * smoothstep( 0.05, 0.32, bl ) ), mix( c * vec3( 0.78, 0.40, 0.42 ), vec3( 0.26, 0.07, 0.10 ), smoothstep( 0.6, 0.85, bl ) ), 0.80 * smoothstep( 0.42, 0.56, bl ) ), lip );\n" +
    "\tc = mix( c, vec3( 0.22, 0.07, 0.07 ), step( 0.975, vBodyFx.x ) );\n" +
    "\treturn pow( max( c, vec3( 0.0 ) ), vec3( 1.0 + 0.36 * vBodyFx.x ) ) * ( vec3( 1.0 ) - vec3( 0.50, 0.50, 0.48 ) * vBodyFx.x );\n}\n#endif\n" +
    // THE WEAVE OF A SUIT, true to size in the body's own metres (p; px, py: a dot of the screen's step across and up). How opaque the
    // cloth's picture is there says which it is (city/clothes.js WEAVE): pin stripe, chalk stripe, windowpane, glen check, each once for
    // the body and once for a limb. On the body a line keeps to its place across him, over the shoulder too, and on his side to its
    // place from back to front, fading out where the one goes over into the other; on a limb it runs down it, the same number all round. A line thinner than a dot is
    // that much fainter, and lines closer than two dots are one even tone. (edge: beside a button or a seam the picture runs from one opaqueness into
    // the other and would name every weave between them: plain there.)
    // AND TWO PRINTS. An aloha shirt: leaves cut into fingers, a tone off the cloth, and blooms as broad as a palm over them, pale on a
    // dark cloth and red on a light one; wrap: how many go round a limb. Camouflage: its own cloth in four tones, long blots that run right round him
    "vec3 cbzAloha( vec3 c, vec2 q, float w, float wrap ) {\n" +
    "\tfloat pale = smoothstep( 0.40, 0.58, dot( c, vec3( 0.30, 0.59, 0.11 ) ) ), e = max( w / 0.085, 0.02 ), leaf = 0.0, bloom = 0.0, heart = 0.0, rib = 0.0; vec2 g = q / 0.085, i0 = floor( g - 0.5 );\n" +
    "\tfor ( int j = 0; j < 4; j ++ ) { vec2 i = i0 + vec2( float( j & 1 ), float( j >> 1 ) ), id = i; if ( wrap > 0.0 ) id.x = mod( id.x, wrap );\n" +
    "\t\tvec2 h = fract( sin( vec2( dot( id, vec2( 12.71, 31.17 ) ), dot( id, vec2( 26.95, 18.33 ) ) ) + 1.7 ) * 437.585 ), d = g - i - 0.5 - ( h - 0.5 ) * 0.5; float t = 6.2832 * h.x + 3.0 * h.y, cs = cos( t ), sn = sin( t ); d = vec2( cs * d.x + sn * d.y, cs * d.y - sn * d.x );\n" +
    "\t\tif ( h.y > 0.45 ) { float r = length( d ), a = abs( cos( 2.5 * atan( d.y, d.x + 1.0e-5 ) ) ), R = ( 0.40 + 0.12 * h.x ) * ( 0.52 + 0.48 * sqrt( a ) ), m = 1.0 - smoothstep( R - e, R + e, r ); if ( m > bloom ) { bloom = m; heart = 1.0 - smoothstep( 0.03, 0.17 + e, r ); rib = smoothstep( 0.90, 1.0, a ) * smoothstep( 0.42, 0.10, r ); } }\n" +
    "\t\telse { float u = d.x / 0.66, v = abs( d.y ), W = 0.33 * sqrt( max( 0.0, 1.0 - u * u ) ) * ( 0.42 + 0.58 * smoothstep( -0.35, 0.35, sin( 17.0 * ( d.x - 0.7 * v ) ) ) ); leaf = max( leaf, 1.0 - smoothstep( W - e, W + e, v ) ); }\n\t}\n" +
    "\tfloat far = smoothstep( 0.30, 0.80, e ); leaf = mix( leaf, 0.16, far ); bloom = mix( bloom, 0.20, far ); vec3 b = mix( vec3( 0.93, 0.88, 0.77 ), vec3( 0.72, 0.19, 0.14 ), pale );\n" +
    "\tc = mix( c, mix( c * 0.52, c * vec3( 0.42, 0.60, 0.47 ), pale ), 0.85 * leaf ); b *= 1.0 - 0.16 * rib * ( 1.0 - far ); return mix( c, mix( b, vec3( 0.80, 0.50, 0.12 ), heart * ( 1.0 - far ) ), 0.94 * bloom );\n}\n" +
    "vec3 cbzCamo( vec3 c, vec3 p, float fine ) {\n" +
    "\tvec3 q = p * vec3( 25.0, 36.0, 25.0 ); float e = clamp( fine * 30.0, 0.012, 0.5 ), s = 0.10 * ( cbzNoise( p * 150.0 ) - 0.5 );\n" +
    "\tvec3 n = vec3( cbzNoise( q + 3.0 ), cbzNoise( q.zyx * 1.15 + 11.0 ), cbzNoise( q * 1.4 + 23.0 ) ) + s;\n" +
    "\tc = mix( c, mix( c * 1.30, vec3( 0.55, 0.50, 0.37 ), 0.55 ), smoothstep( 0.585 - e, 0.585 + e, n.x ) ); c = mix( c, mix( c * 0.6, vec3( 0.29, 0.21, 0.13 ), 0.6 ), smoothstep( 0.60 - e, 0.60 + e, n.y ) );\n" +
    "\treturn mix( c, c * 0.30 + vec3( 0.030, 0.034, 0.026 ), smoothstep( 0.665 - e, 0.665 + e, n.z ) );\n}\n" +
    "float cbzThread( float x, float w, float P, float h ) { float d = abs( fract( x / P ) - 0.5 ) * P; return mix( clamp( ( min( d + 0.5 * w, h ) - max( d - 0.5 * w, - h ) ) / w, 0.0, 1.0 ), 2.0 * h / P, smoothstep( 0.30, 0.80, w / P ) ); }\n" +
    "vec3 cbzWeave( vec3 c, float a, vec3 p, vec3 px, vec3 py ) {\n" +
    "\tfloat k = floor( ( 232.0 - a * 255.0 ) * 0.25 ); if ( k < 0.0 || k > 11.0 ) return c; float kind = floor( k * 0.5 );\n" +
    "\tif ( kind > 4.5 ) return cbzCamo( c, p, max( length( px ), length( py ) ) );\n" +
    "\tvec2 q = p.xy, w = abs( px.xy ) + abs( py.xy ); float on = 1.0;\n" +
    "\tif ( k > 2.0 * kind + 0.5 ) { float r = max( 1.0e-5, dot( p.xz, p.xz ) ), turn = ( kind < 0.5 ? 0.400 : kind < 1.5 ? 0.414 : kind < 2.5 ? 0.364 : kind < 3.5 ? 0.352 : 0.340 ) / 6.2831853; q.x = atan( p.x, p.z ) * turn; w.x = turn * ( abs( p.z * px.x - p.x * px.z ) + abs( p.z * py.x - p.x * py.z ) ) / r; }\n" +
    "\telse { vec3 n = cross( px, py ); float s = smoothstep( 0.78, 0.92, abs( n.x ) * inversesqrt( max( 1.0e-24, dot( n, n ) ) ) ); on = abs( 2.0 * s - 1.0 ); if ( s > 0.5 ) { q.x = p.z; w.x = abs( px.z ) + abs( py.z ); } }\n" +
    "\tw = max( w, vec2( 2.0e-4 ) );\n" +
    "\tif ( kind > 3.5 ) return cbzAloha( c, q, max( w.x, w.y ), k > 2.0 * kind + 0.5 ? 4.0 : 0.0 );\n" +
    "\tif ( kind < 1.5 ) return mix( c, c * 0.4 + vec3( 0.50, 0.51, 0.53 ), on * ( kind < 0.5 ? 0.46 * cbzThread( q.x, w.x, 0.0125, 0.0005 ) : 0.34 * cbzThread( q.x, w.x, 0.0230, 0.0010 ) ) );\n" +
    "\tif ( kind < 2.5 ) return mix( c, c * 0.5 + vec3( 0.46, 0.47, 0.49 ), 0.26 * max( on * cbzThread( q.x, w.x, 0.052, 0.0009 ), cbzThread( q.y, w.y, 0.060, 0.0009 ) ) );\n" +
    "\tvec2 f = fract( q / 0.044 ), e = max( w / 0.044, vec2( 0.03 ) ), b = smoothstep( - e, e, 0.25 - abs( f - 0.5 ) ); float g = b.x + b.y - 2.0 * b.x * b.y;\n" +
    "\tc *= 1.0 - 0.045 * g; c *= 1.0 + 0.13 * ( cbzThread( q.x, w.x, 0.0040, 0.0010 ) + cbzThread( q.y, w.y, 0.0040, 0.0010 ) - 1.0 ) * ( 0.4 + 0.6 * g );\n" +
    "\treturn c * ( 1.0 - 0.17 * max( cbzThread( q.x + 0.011, w.x, 0.088, 0.0007 ), cbzThread( q.y + 0.011, w.y, 0.088, 0.0007 ) ) );\n}\n" +
    // how evenly the skin here is stretched from the shape it was drawn in, 1 like all round it .. 0 pulled out one way (an eyelid
    // that comes down): its grain would be drawn out into streaks. (The two metrics of the screen's step, before and after.)
    "float cbzStretch( vec3 px, vec3 py, vec3 vx, vec3 vy ) { px *= 1e3; py *= 1e3; vx *= 1e3; vy *= 1e3; vec3 a = vec3( dot( px, px ), dot( px, py ), dot( py, py ) ), b = vec3( dot( vx, vx ), dot( vx, vy ), dot( vy, vy ) ); float t = a.z * b.x - 2.0 * a.y * b.y + a.x * b.z; return 1.0 - smoothstep( 1.35, 2.6, t * t / max( 1e-20, 4.0 * ( a.x * a.z - a.y * a.y ) * ( b.x * b.z - b.y * b.y ) ) ); }\n" +
    /* HOW CLOTH ENDS (entities/character.js ENDS), by the pixel: y names the end, 16 more of them on a leg, and w runs from -.97 at
       the edge of the cloth nine to the metre up it. b: how far round he is from the middle of the back, in metres; e: from the edge.
       Stitches a thread wide and a stitch long, the ribs of a knitted band, buttons with their holes; each only as long as a dot is
       smaller than it, and its own mean beyond. */
    "#ifndef CBZ_HAIR\nfloat cbzLine( float d, float h, float w ) { d = abs( d ); w = max( w, 1.0e-4 ); return clamp( ( min( d + 0.5 * w, h ) - max( d - 0.5 * w, - h ) ) / w, 0.0, 1.0 ); }\n" +
    "vec3 cbzButton( vec3 c, vec2 q, float r, vec3 hue, float w ) { float d = length( q ), on = 1.0 - smoothstep( r - 0.6 * w - 1.0e-4, r + 0.6 * w, d ); if ( d < r * 1.7 ) c *= 1.0 - 0.30 * ( 1.0 - on ) * ( 1.0 - smoothstep( r, r * 1.6, length( q + vec2( 0.0, 0.0012 ) ) ) );\n" +
    "\tif ( on > 0.0 ) { vec2 h = abs( q ) - 0.0012; float hole = ( 1.0 - smoothstep( 0.0004, 0.0008, length( h ) ) ) * ( 1.0 - smoothstep( 0.0005, 0.0012, w ) ), rim = smoothstep( r * 0.62, r * 0.80, d ); cbzFold += on * ( 0.22 + 0.14 * rim - 0.3 * hole ); c = mix( c, hue * ( 0.86 + 0.22 * rim ) * ( 1.0 - 0.7 * hole ), on ); } return c; }\n" +
    "vec3 cbzHem( vec3 c, float w ) {\n" +
    "\tfloat id = floor( vBodyFx.y * 31.875 ), leg = step( 16.0, id ), e = ( vBodyFx.w + 0.97 ) / 9.0, a = atan( vBodyP.x, - vBodyP.z ), r = length( vBodyP.xz ), b = a * r; id -= 16.0 * leg; if ( id > 8.5 ) return c;\n" +
    "\tfloat n = mix( 58.0, 120.0, leg ), st = w * n / ( 6.2831853 * max( r, 0.01 ) ), dash = mix( smoothstep( -0.55, -0.15, cos( a * n ) ), 0.62, smoothstep( 0.30, 0.65, st ) ), sew = 0.0, dip = 0.0, thick = 0.0; vec3 thread = c * 0.62;\n" +
    // knitted: ribs that run up it, and the seam it is sewn on by
    "\tif ( id > 2.5 && id < 3.5 ) { float N = mix( 38.0, 52.0, leg ), top = mix( 0.0515, 0.0535, leg ), f = 1.0 - smoothstep( 0.22, 0.60, w * N / ( 6.2831853 * max( r, 0.01 ) ) ), g = 0.5 + 0.5 * cos( a * N ); g = smoothstep( 0.10, 0.75, g );\n" +
    "\t\tcbzFold += 0.20 * g * f; c *= 0.90 - 0.30 * ( 1.0 - mix( 0.62, g, f ) ); return c * ( 1.0 - 0.45 * cbzLine( e - top, 0.0014, w ) ); }\n" +
    // gathered on a band: puckers that die out toward the edge, two rows of shirring
    "\tif ( id > 6.5 && id < 7.5 ) { float N = mix( 23.0, 31.0, leg ), top = mix( 0.0400, 0.0320, leg ), f = 1.0 - smoothstep( 0.25, 0.70, w * N / ( 6.2831853 * max( r, 0.01 ) ) ), g = cos( a * N + 1.7 * sin( a * 5.0 + 0.8 ) + 0.9 * sin( a * 9.0 ) ) * f;\n" +
    "\t\tfloat rows = cbzLine( e - 0.009, 0.0006, w ) + cbzLine( e - 0.0175, 0.0006, w ) + cbzLine( e - 0.026, 0.0006, w ); cbzFold += 0.20 * g - 0.10 * rows * f; return c * ( 0.95 + 0.10 * g - 0.22 * rows ) * ( 1.0 - 0.40 * cbzLine( e - top, 0.0013, w ) ); }\n" +
    "\tif ( id < 1.5 ) { sew = cbzLine( e - mix( 0.0195, 0.0165, leg ), 0.0006, w ); dip = cbzLine( e - mix( 0.0195, 0.0165, leg ), 0.0016, w ); }\n" +
    "\telse if ( id < 2.5 ) { sew = cbzLine( e - 0.0125, 0.0007, w ); dip = cbzLine( e - 0.0125, 0.0018, w ); thread = mix( c * 1.25, vec3( 0.62, 0.42, 0.20 ), 0.60 ); }\n" +
    // a shirt's cuff: sewn round close to both its edges; it laps over at the back and is buttoned there
    "\telse if ( id < 5.5 ) { float jean = step( 4.5, id ); sew = cbzLine( e - 0.0050, 0.0006, w ) + cbzLine( e - 0.0465, 0.0006, w ) + jean * cbzLine( e - 0.0410, 0.0006, w ); if ( jean > 0.5 ) thread = mix( c * 1.25, vec3( 0.62, 0.42, 0.20 ), 0.60 ); else thread = c * 0.72;\n" +
    "\t\tdip = sew; float lap = cbzLine( b - 0.0105, 0.0007, w ) * step( e, 0.052 ); c *= 1.0 - 0.55 * lap - 0.16 * smoothstep( 0.0105, 0.0115, b ) * ( 1.0 - smoothstep( 0.0115, 0.0190, b ) ); cbzFold += 0.16 * smoothstep( 0.0120, 0.0105, b ) * step( -0.03, b );\n" +
    "\t\tc = cbzButton( c, vec2( b, e - 0.0255 ), 0.0054, jean > 0.5 ? vec3( 0.46, 0.33, 0.20 ) : mix( c, vec3( 0.86, 0.85, 0.82 ), 0.72 ), w ); }\n" +
    // a tailored sleeve: the vent, and four buttons that kiss
    "\telse if ( id < 6.5 ) { float vent = cbzLine( b + 0.0085, 0.0008, w ) * ( 1.0 - smoothstep( 0.076, 0.079, e ) ); c *= 1.0 - 0.55 * vent; cbzFold += 0.14 * smoothstep( -0.0100, -0.0085, b ) * step( b, 0.03 ) * step( e, 0.078 );\n" +
    "\t\tfloat k = clamp( floor( ( e - 0.0140 ) / 0.0132 ), 0.0, 3.0 ); c = cbzButton( c, vec2( b - 0.0015, e - 0.0206 - 0.0132 * k ), 0.0060, c * 0.55 + vec3( 0.020, 0.017, 0.014 ), w ); }\n" +
    // leather: a seam round it, and one along the edge
    "\telse { sew = cbzLine( e - 0.0055, 0.0006, w ) + cbzLine( e - 0.0440, 0.0006, w ); dip = cbzLine( e - 0.0055, 0.0015, w ) + cbzLine( e - 0.0440, 0.0022, w ); thread = c * 0.7 + 0.02; }\n" +
    "\tcbzFold -= 0.16 * min( 1.0, dip ) * ( 1.0 - 0.6 * min( 1.0, sew ) * dash ); c *= 1.0 - 0.14 * min( 1.0, dip ); return mix( c, thread, 0.85 * min( 1.0, sew ) * dash );\n}\n#endif\n" +
    "vec3 cbzSurface( vec3 c, float dist ) {\n" +
    "\tfloat near = 1.0 - smoothstep( 7.0, 14.0, dist );\n" +
    "\t#if ! defined( CBZ_HAIR )\n\tfloat grain = length( fwidth( vBodyP ) );\n\tif ( vBodyFx.w > 2.0 ) return cbzSkin( c, near, grain );\n\t#endif\n" +
    "\t#ifdef CBZ_HAIR\n" +
    // (black is black: the brown in it is seen against the sun only)
    "\tfloat lum = dot( c, vec3( 0.30, 0.59, 0.11 ) ), fair = cbzFair = smoothstep( 0.06, 0.40, lum ), ink = 1.0 - smoothstep( 0.070, 0.115, lum ); c = mix( c, vec3( 0.95, 1.0, 1.08 ) * lum, 0.6 * ink ) * ( 1.0 - 0.15 * ink );\n" +
    // Which sheet of the map, and how large it lies here. A strand is never finer than a dot of the screen: from a
    // way off it is the sheet at twice, four times its size that is read, one running into the next, so hair is hair
    // at any distance and not one flat tone (nor a cloud of dots)
    "\tfloat kind = vHairT.w, lv = 0.0, px = 0.0, str = kind < 0.5 ? 0.0 : smoothstep( 0.68, 0.98, kind ); vec2 dx = dFdx( vHairUv ), dy = dFdy( vHairUv ); cbzH = vec4( 0.0 );\n" +
    "\tif ( str > 0.0 ) cbzH = cbzStrands( vHairUv, dx, dy, vec2( 1.0 ), 0.0, lv, px );\n" +
    "\tfloat nap = 1.0 - smoothstep( 0.20, 0.28, kind );\n" +
    "\tif ( cbzH.r < 1.0 - str ) { cbzH = kind > 0.5 ? cbzStrands( vHairUv, dx, dy, vec2( 1.5, 5.0 ), 2.0, lv, px ) : cbzStrands( vHairUv, dx, dy, vec2( 3.0, 6.0 ) * ( 1.0 + nap * ( 1.0 + step( 0.5, fair ) ) ), 1.0, lv, px ); cbzCrop = 1.0; }\n" +
    "\tcbzHFar = smoothstep( 1.0, 6.0, lv ) + 0.4 * smoothstep( 20.0, 60.0, px ); float shorn = cbzCrop * max( nap, step( 0.5, kind ) );\n" +
    // it grows thin: the lowest hairs go first, and whole ones (cropped, the skin shows through fair hair more than through
    // dark; and looking along it one looks through many)
    "\tfloat thin = mix( pow( vBodyFx.y, 1.0 / clamp( cbzNV * 1.5, kind > 0.5 ? 0.33 + 0.42 * fair : 0.33, 1.0 ) ), vBodyFx.y, smoothstep( 0.86, 0.94, vBodyFx.y ) ), w = max( fwidth( cbzH.r ), 0.04 ); thin = kind > 0.5 ? thin + 0.30 * fair * cbzCrop * step( 0.008, thin ) * ( 1.0 - thin ) : thin * mix( 1.0, thin, ( 0.45 + 0.35 * ( 1.0 - nap ) ) * fair );\n" +
    "\tif ( thin > 0.008 ) { cbzHA = clamp( ( cbzH.r - thin * ( 1.0 + w ) ) / w + 1.0, 0.0, 1.0 );\n" +
    // (cropped hair finer than the screen is a shade on the skin, and so is a day's growth of coils; a dot has four samples
    // and so five shades of it, and the hairs' own order goes over the steps between them)
    "\t\tcbzHA = saturate( mix( cbzHA, 1.0 - thin + ( cbzH.r - 0.5 ) * ( 0.5 - 0.3 * nap * fair ), 0.85 * cbzCrop * ( kind > 0.5 ? max( smoothstep( 0.2, 2.2, lv ), fair ) : max( smoothstep( 1.0, 2.6, lv ), nap * mix( smoothstep( 0.30, 0.70, thin ), 1.0 - smoothstep( 0.35, 0.60, thin ), fair ) ) ) ) );\n" +
    // (a picture without samples: some dots are hair and some skin, by another pattern than what dissolves far off, core/sight.js)
    "\t\tif ( cbzHA < max( 0.10 + 0.12 * cbzHairDots.x, cbzHairDots.x * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) ) discard;\n\t\tif ( cbzHairDots.x > 0.0 ) cbzHA = 1.0;\n\t}\n" +
    // (light goes through many hairs before it comes out again, and is the more their colour for it: brown in the sun is no khaki)
    "\tvec3 hue = c / max( max( c.r, max( c.g, c.b ) ), 0.004 ); \n\tfloat sat = 1.0 - min( hue.r, min( hue.g, hue.b ) ); c *= pow( hue, vec3( ( 0.24 - 0.18 * smoothstep( 0.52, 0.70, sat ) ) * ( 1.0 - 0.6 * fair ) ) ) * 1.04;\n" +
    // (and cut close there are few to go through: fair hair is sand then, whatever it is grown)
    "\tc = mix( c, dot( c, vec3( 0.30, 0.59, 0.11 ) ) * mix( 1.45, 0.95, smoothstep( 0.35, 0.65, lum ) ) * vec3( 1.50, 1.18, 0.86 ), 0.55 * shorn * fair * smoothstep( 0.10, 0.32, sat ) );\n" +
    // (grey hair is white hairs among dark ones)
    "\tfloat grey = fair * ( 1.0 - smoothstep( 0.10, 0.32, sat ) ) * ( 1.0 - 0.6 * cbzHFar );\n" +
    "\tc *= 1.0 - grey * ( kind > 0.5 ? 1.0 : 0.4 ) * ( 0.10 + 0.34 * smoothstep( 0.50, 0.85, mix( cbzH.a, 1.0 - cbzH.g, cbzCrop ) ) );\n" +
    // (locks lie side by side; coils draw together this way and that, and go white in patches)
    "\tfloat lock; if ( kind > 0.5 ) { vec2 lp = vHairUv * vec2( 17.0, 3.0 ); lock = cbzNoise( vec3( lp, 2.0 ) ) + 0.6 * cbzNoise( vec3( lp * 2.4 + 5.0, 7.0 ) ) - 0.8; }\n" +
    "\telse { lock = ( 0.38 - 0.12 * fair ) * cbzGrain( vec3( vHairUv * 150.0, 3.0 ) ) * ( 1.0 - 0.8 * cbzHFar ); c *= 1.0 - fair * ( 0.17 + 0.05 * grey * cbzGrain( vec3( vHairUv * 62.0, 9.0 ) ) ); }\n" +
    "\tc *= ( 1.0 + ( cbzH.g - 0.5 ) * mix( 1.4, 0.62 - 0.25 * nap, fair ) * ( 1.0 - 0.45 * cbzHFar ) ) * ( 1.0 + ( 0.34 - 0.26 * shorn ) * lock ) * ( 1.0 + mix( 0.30, 0.16, fair ) * ( 1.0 - cbzCrop ) * ( cbzH.a - 0.5 ) );\n" +
    // (deep in fair hair it is brown, never black: the light still comes through)
    "\tc = pow( max( c, vec3( 0.0 ) ), vec3( 1.0 + 0.45 * vBodyFx.x ) ) * ( vec3( 1.0 ) - vBodyFx.x * mix( vec3( 0.62 ), vec3( 0.36, 0.42, 0.44 ), fair ) );\n\treturn c;\n" +
    "\t#else\n" +
    "\tif ( near > 0.0 ) {\n" +
    "\t\tc *= 1.0 + near * 0.030 * ( cbzNoise( vBodyP * 62.0 ) - 0.5 );\n" +
    "\t\tfloat a = vBodyP.y * 135.0 + ( vBodyP.x - vBodyP.z ) * 46.0 + 11.0 * cbzNoise( vBodyP * vec3( 11.0, 14.0, 11.0 ) + 3.7 );\n" +
    "\t\tfloat r = 0.5 + 0.5 * sin( a ); r *= r;\n" +
    "\t\tfloat m = smoothstep( 0.30, 0.72, cbzNoise( vBodyP * 7.0 + 11.0 ) ) * vBodyFx.z * near;\n" +
    "\t\tcbzFold = r * m;\n\t\tc *= 1.0 - 0.11 * ( m - cbzFold );\n" +
    "\t}\n" +
    "\tbool sewn = vBodyFx.w < -0.02; if ( sewn && near > 0.0 ) c = mix( c, cbzHem( c, grain ), near );\n" +
    "\tc = pow( max( c, vec3( 0.0 ) ), vec3( 1.0 + 0.60 * vBodyFx.x ) ) * ( 1.0 - 0.40 * vBodyFx.x );\n" +
    "\treturn sewn ? c : c * mix( vec3( 1.0 ), vec3( 1.05, 0.80, 0.77 ), clamp( vBodyFx.y, 0.0, 1.0 ) );\n\t#endif\n}\n" +
    "#endif\n";
  // (hair: the normal is the whole head of hair's, whichever side of a lock is seen; each strand is round, and lies along cbzHT)
  const HAIR_NORMAL = "\n#ifdef CBZ_HAIR\n\t{\n" +
    "\t\t#ifdef DOUBLE_SIDED\n\t\tnormal *= faceDirection;\n\t\t#endif\n" +
    "\t\tvec3 T = normalize( vHairT.xyz - normal * dot( vHairT.xyz, normal ) + 1.0e-5 ), B = cross( normal, T ); float m = 1.0 - 0.8 * cbzHFar, coil = vHairT.w < 0.5 ? 1.0 : 0.0;\n" +
    "\t\tnormal = normalize( normal + B * ( cbzH.b - 0.5 ) * mix( 0.9, 1.3, coil ) * m + T * ( cbzH.a - 0.5 ) * 1.3 * coil * m );\n" +
    "\t\tcbzHT = normalize( T - normal * dot( T, normal ) );\n\t}\n#endif\n";
  /* LIGHT ON HAIR (every lamp and the sun, Kajiya and Kay as Scheuermann laid it
     out): it goes in and round, so the shade begins past the edge; the first
     gloss is the light's own colour, thrown toward the root, the second went
     through the hair, wears its colour and falls toward the tip; the strands
     stand at a little angle each, which breaks both. Against the light the thin
     ends glow. Coils point every way: no band, a glint here and there. */
  const HAIR_LIGHT = "\n#ifdef CBZ_HAIR\nfloat cbzLobe( vec3 t, vec3 h, float e ) { float d = dot( normalize( t ), h ); return smoothstep( - 1.0, 0.0, d ) * pow( max( 0.0, 1.0 - d * d ), e ); }\n" +
    "void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {\n" +
    "\tvec3 L = directLight.direction, H = normalize( L + geometryViewDir ); float nl = dot( geometryNormal, L ), open = 1.0 - 0.8 * vBodyFx.x, j = ( cbzH.a - 0.5 ) * 0.34;\n" +
    "\tvec3 lit = ( material.diffuseColor + max( 0.0, 0.0035 - 0.014 * material.diffuseColor.g ) * open * ( 0.4 + 1.2 * cbzH.g ) * max( cbzCrop, step( vHairT.w, 0.5 ) ) * vec3( 0.90, 1.0, 1.16 ) ) * saturate( ( nl + 0.28 + 0.30 * cbzFair ) / ( 1.28 + 0.30 * cbzFair ) );\n" +
    "\tif ( vHairT.w > 0.5 ) { float on = saturate( nl * 1.4 + 0.30 ) * open * ( 0.35 + 1.3 * cbzH.g ) * ( 1.0 - 0.6 * cbzCrop );\n" +
    "\t\tlit += on * ( vec3( 0.045 ) * cbzLobe( cbzHT + geometryNormal * ( j - 0.10 ), H, 70.0 ) + ( material.diffuseColor * ( 0.95 - 0.5 * dot( material.diffuseColor, vec3( 0.333 ) ) ) + 0.012 ) * cbzLobe( cbzHT + geometryNormal * ( j + 0.16 ), H, 13.0 ) );\n" +
    "\t} else lit += ( vec3( 0.014, 0.018, 0.023 ) + material.diffuseColor * 0.35 ) * open * pow( saturate( dot( geometryNormal, H ) ), 9.0 ) * cbzH.g;\n" +
    "\tfloat thru = pow( saturate( - dot( geometryViewDir, L ) ), 5.0 ) * ( 0.25 + 0.75 * vBodyFx.y ) * open; lit += thru * 0.8 * sqrt( material.diffuseColor );\n" +
    "\treflectedLight.directDiffuse += directLight.color * BRDF_Lambert( lit );\n}\n#undef RE_Direct\n#define RE_Direct RE_Direct_Hair\n#endif\n";
  const FX_NORMAL = HAIR_NORMAL + "\n#if defined( CBZ_LOOK ) && ! defined( FLAT_SHADED ) && ! defined( CBZ_HAIR )\n\t{\n" +      // (no branch: a derivative taken inside one is undefined along its edge)
    "\t\tfloat h = cbzFold * 0.0036;\n" +
    "\t\tvec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition ), r1 = cross( sy, normal ), r2 = cross( normal, sx );\n" +
    "\t\tfloat det = dot( sx, r1 );\n" +
    // (a pixel seen edge on has no area to divide by: the tilt is capped)
    "\t\tvec3 g = ( dFdx( h ) * r1 + dFdy( h ) * r2 ) * ( sign( det ) / max( abs( det ), 1.0e-9 ) );\n" +
    "\t\tnormal = normalize( normal - g * min( 1.0, 1.2 / max( length( g ), 1.0e-4 ) ) );\n\t}\n#endif\n";
  const FX_OUT = "\n#if defined( CBZ_LOOK ) && ( defined( LAMBERT ) || defined( STANDARD ) )\n" +
    "\t{\n\t\tvec3 cV = normalize( vViewPosition ), cH = normalize( cV + vec3( 0.0, 0.75, 0.35 ) );\n" +
    "\t\tfloat e = 1.0 - saturate( dot( normal, cV ) ); e *= e; float k = 0.55 * e * e;\n" +
    // the light a face has: a soft gloss from over the lens on the bridge of the
    // nose, the cheekbones, the lower lip (bodyFx.w); hair has the sky's own
    // gloss, across the strands, as bright as the sky is
    "\t\t#ifdef CBZ_HAIR\n" +
    "\t\tfloat back = dot( normalize( vNormal ), cV ); k *= 0.4;\n" +
    // (cropped hair and coils throw a little of the sky every way: black ones are black by day, not a hole)
    "\t\toutgoingLight += reflectedLight.indirectDiffuse / max( diffuseColor.rgb, vec3( 0.004 ) ) * max( 0.0, 0.006 - 0.024 * diffuseColor.g ) * max( cbzCrop, step( vHairT.w, 0.5 ) ) * ( 1.0 - 0.8 * vBodyFx.x ) * ( 0.4 + 1.2 * cbzH.g ) * vec3( 0.90, 1.0, 1.16 );\n" +
    "\t\tif ( vHairT.w > 0.5 ) { vec3 cU = normalize( cV + ( viewMatrix * vec4( 0.0, 1.1, 0.0, 0.0 ) ).xyz ); float d = dot( normalize( cbzHT + normal * ( ( cbzH.a - 0.5 ) * 0.34 + 0.05 ) ), cU );\n" +
    "\t\t\toutgoingLight += reflectedLight.indirectDiffuse / max( diffuseColor.rgb, vec3( 0.004 ) ) * ( vec3( 0.040 ) + 0.40 * diffuseColor.rgb ) * pow( max( 0.0, 1.0 - d * d ), 16.0 ) * ( 1.0 - 0.9 * vBodyFx.x ) * ( 0.3 + 1.4 * cbzH.g ) * ( 1.0 - 0.6 * cbzCrop ); }\n" +
    "\t\toutgoingLight *= mix( vec3( 0.42 ) + cbzFair * vec3( 0.40, 0.34, 0.28 ), vec3( 1.0 ), smoothstep( - 0.35, 0.05, back ) );\n" +
    "\t\t#else\n" +
    "\t\tk += ( vBodyFx.w > 2.0 ? 0.30 * max( 0.0, vBodyFx.w - 4.0 ) * ( 1.0 - step( 2.4, vBodyFx.z ) * step( vBodyFx.z, 2.83 ) ) : clamp( vBodyFx.w, 0.0, 1.0 ) * 0.55 ) * pow( saturate( dot( normal, cH ) ), 14.0 );\n" +
    // the sky in the oil of a skin: as much on every skin, and so most of what is seen of a dark one in the shade
    "\t\tif ( vBodyFx.w > 2.0 ) outgoingLight += reflectedLight.indirectDiffuse / max( diffuseColor.rgb, vec3( 0.004 ) ) * ( 0.022 + 0.09 * e ) * vec3( 1.0, 0.92, 0.86 ) * ( 1.0 - vBodyFx.x ) * ( 1.0 - 0.95 * smoothstep( 0.1, 0.6, - vBodyFx.y ) );\n" +
    "\t\t#endif\n\t\toutgoingLight *= 1.0 + k;\n" +
    // the sky in a wet eye: a window of it on the upper half of the iris, a little to one side, as bright as what the eye stands in
    "\t\t#if defined( CBZ_EYE ) && defined( LAMBERT )\n\t\tvec3 cR = reflect( - cV, normal ); float up = dot( cR, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) );\n" +
    "\t\toutgoingLight += ( reflectedLight.indirectDiffuse + 0.35 * reflectedLight.directDiffuse ) / max( material.diffuseColor, vec3( 0.004 ) ) * ( 0.004 + 0.24 * smoothstep( 0.24, 0.32, up ) * ( 1.0 - smoothstep( 0.52, 0.62, up ) ) * ( 1.0 - smoothstep( 0.13, 0.21, abs( cR.x + 0.24 ) ) ) + 0.20 * e * e );\n\t\t#endif\n" +
    "\t}\n#endif\n";
  // the light on skin and on an eye (three's own Lambert else)
  const FX_DIRECT = "\tfloat dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n" +
    "\t#if defined( CBZ_LOOK ) && ! defined( CBZ_HAIR )\n\tif ( vBodyFx.w > 2.0 ) {\n" +
    "\t\tfloat sh = ( vBodyFx.w - 4.0 ) * ( 1.0 - step( 2.4, vBodyFx.z ) * step( vBodyFx.z, 2.83 ) ), ro = 0.50 - 0.13 * clamp( sh, 0.0, 1.0 ) + 0.14 * max( 0.0, - sh ) - 0.10 * ( vBodyFx.z < 1.5 ? smoothstep( 0.455, 0.60, vBodyFx.z ) : smoothstep( 2.80, 2.86, vBodyFx.z ) ), a2 = ro * ro * ro * ro;\n" +
    "\t\tvec3 hv = normalize( directLight.direction + geometryViewDir ); float nh = saturate( dot( geometryNormal, hv ) ), lh = saturate( dot( directLight.direction, hv ) ), d = nh * nh * ( a2 - 1.0 ) + 1.0001, f5 = 1.0 - lh;\n" +
    "\t\tf5 *= f5 * f5 * f5 * f5; float oil = ( 0.030 + 0.97 * f5 ) * a2 / ( 4.0 * d * d * max( 0.1, lh * lh ) * ( ro + 0.5 ) ) * ( 1.0 - vBodyFx.x ) * ( 1.0 - 0.3 * vBodyFx.x ) * ( 1.0 - 0.95 * smoothstep( 0.1, 0.6, - vBodyFx.y ) );\n" +
    // (with the sun behind him the edge of a jaw shines: it does not burn out white)
    "\t\toil /= 1.0 + 2.5 * oil;\n" +
    "\t\treflectedLight.directDiffuse += directLight.color * ( pow( vec3( dotNL ), vec3( 0.90, 0.99, 1.0 ) ) * BRDF_Lambert( material.diffuseColor ) + dotNL * oil * RECIPROCAL_PI );\n\t\treturn;\n\t}\n\t#endif\n" +
    "\t#ifdef CBZ_EYE\n\t{ float nh = saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) ); reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * step( 0.02, dotNL ) * ( 1.5 * smoothstep( 0.9975, 0.9992, nh ) + 0.10 * pow( nh, 80.0 ) ); }\n\t#endif\n";
  (function () {                                      // the same arithmetic, for a picture without a GPU
    const mx = (a, b, t) => a + (b - a) * t, ss = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
    const noise = (x, y, z) => { const S = Math.sin, a = x + 1.3 * S(y * 1.31 + 1.7), b = y + 1.3 * S(z * 1.31 + 4.1), c = z + 1.3 * S(x * 1.31 + 2.3); return 0.5 + 0.1667 * (S(a * 2.3) + S(b * 2.7 + 1.3) + S(c * 2.1 + 2.9)); };
    const foldAt = (p) => { const r = 0.5 + 0.5 * Math.sin(p[1] * 135 + (p[0] - p[2]) * 46 + 11 * noise(p[0] * 11 + 3.7, p[1] * 14 + 3.7, p[2] * 11 + 3.7)), m = ss(0.30, 0.72, noise(p[0] * 7 + 11, p[1] * 7 + 11, p[2] * 7 + 11)); return [r * r * m, m]; };
    // (skin, as cbzSkin and the light on it have it, without what is finer than a hair's breadth)
    const skinJS = (s) => {
      const fx = s.fx, p = s.O, lum = 0.30 * s.col[0] + 0.59 * s.col[1] + 0.11 * s.col[2], fair = ss(0.24, 0.74, lum), bl = Math.max(0, fx[1] * 2 - 1), hd = fx[3] > 0.77, h0 = hd ? 0 : Math.max(0, 1 - fx[1] * 2), h1 = ss(0.22, 0.62, h0), ha = 0.72 * h1 + 0.40 * h0 * (1 - h1), cr = hd ? ss(0, 0.03, -p[2]) : 1, pk = hd ? fx[2] : 0, lz = hd ? 0.30 : fx[2], nl = ss(0.80, 1, pk), pw = Math.min(pk, 0.8) * 0.75, lip = ss(0.455, 0.545, lz), x = fx[0], a = (noise(p[0] * 24 + 5, p[1] * 24 + 5, p[2] * 24 + 5) - 0.5) * cr, b = (noise(p[0] * 92, p[1] * 92, p[2] * 92) - 0.5) * cr, spots = Math.max(0, Math.min(1, (0.30 - lz) * 3.4)) * 0.3;
      let c = s.col.map((v, i) => mx(mx(v * mx(1, [0.90, 0.84, 0.82][i], fair), mx(v * mx(1, [0.90, 0.84, 0.82][i], fair) * [1.10, 0.96, 0.93][i], [0.80, 0.55, 0.46][i], mx(0.78, 0.40, fair)), pw), [0.90, 0.82, 0.74][i], nl * 0.44) * (1 + [0.010, 0.075, 0.085][i] * a + [0.030, 0.055, 0.060][i] * b) * mx(1, [0.80, 0.64, 0.52][i], spots) * mx(1, [0.44, 0.45, 0.50][i], ha) * mx(1, mx([1.01, 0.90, 0.88][i], [1.05, 0.79, 0.76][i], fair), bl * (1 - lip)));
      const paint = 0.80 * ss(0.42, 0.56, bl), deep = ss(0.6, 0.85, bl); if (lip) c = c.map((v, i) => mx(v, mx(v * mx(1, mx([1.02, 0.84, 0.86][i], [0.90, 0.63, 0.62][i], fair), 0.58 + 0.42 * ss(0.05, 0.32, bl)), mx(v * [0.78, 0.40, 0.42][i], [0.26, 0.07, 0.10][i], deep), paint), lip));
      if (x > 0.975) c = [0.22, 0.07, 0.07];
      const e = 1 - Math.max(0, Math.min(1, s.N[0] * s.V[0] + s.N[1] * s.V[1] + s.N[2] * s.V[2]));
      return { col: c.map((v, i) => Math.pow(Math.max(0, v), 1 + 0.6 * x) * (1 - [0.38, 0.42, 0.42][i] * x)), N: null, rim: 1 + 0.55 * e * e * e * e };
    };
// (hair: one of a sheet of them is a number, which says whether it grows here and how light it is; curls, a blur of them)
    const num = (n) => { const q = Math.sin(n * 127.1 + 3.7) * 43758.5453; return q - Math.floor(q); };
    const grain = (x, y, z) => { const S = Math.sin, a = x + 2.1 * S(y * 0.31) + 1.3 * S(z * 0.73 + 1), b = y + 2.1 * S(z * 0.31 + 2.1) + 1.3 * S(x * 0.73 + 3.7), c = z + 2.1 * S(x * 0.31 + 4.2) + 1.3 * S(y * 0.73 + 5.3); return 0.36 * (S(0.82 * a + 0.41 * b - 0.40 * c + 0.3) + S(-0.35 * a + 0.77 * b + 0.53 * c + 1.9) + S(0.44 * a - 0.56 * b + 0.70 * c + 4.1) + S(0.14 * a + 1.07 * b - 0.33 * c + 2.2) + S(-0.65 * a - 0.07 * b + 0.64 * c + 5.1) + S(0.68 * a + 0.53 * b + 0.64 * c + 0.7)); };
    const strand = (uv, grows) => (grows < 0.5 ? 0.5 + 0.5 * grain(uv[0] * 280, uv[1] * 280, 3) : num(Math.floor(uv[0] * 90 + 1.2 * Math.sin(uv[1] * 11 + Math.floor(uv[0] * 12) * 2.1))));
    const cut = (thin, uv, grows) => thin > 0.02 && strand(uv, grows) < thin;
    CBZ.bodyDetailJS = function (s) {
      const fx = s.fx, p = s.O; if (!s.hair && (fx[3] > 0.01 && fx[3] < 0.26 || fx[3] > 0.77 && fx[3] < 0.98)) return skinJS(s);
      const VU = s.up || [0, 1, 0], H = [0, 1, 2].map((a) => s.V[a] + 0.75 * VU[a] + 0.35 * (s.toCam || s.V)[a]), hl = Math.hypot(H[0], H[1], H[2]), dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      if (s.hair) {
        const n = s.N, x = fx[0], q0 = fx[2] * 2 - 1, q1 = (fx[3] * 255 - 128) / 63, grows = Math.hypot(q0, q1), a = 1 / Math.max(1 + n[1], 0.02), b = -n[0] * n[2] * a, T = [q0 * (1 - n[0] * n[0] * a) + q1 * b, -q0 * n[0] - q1 * n[2], q0 * b + q1 * (1 - n[2] * n[2] * a)];
        const g = strand(s.uv || [0, 0], grows) - 0.5, fair = ss(0.06, 0.40, 0.30 * s.col[0] + 0.59 * s.col[1] + 0.11 * s.col[2]), e = 1 - Math.max(0, Math.min(1, dt(n, s.V))), d = dt(T, H) / (Math.hypot(T[0], T[1], T[2]) || 1) / hl + 0.2 * g;
        return { col: s.col.map((c, i) => Math.pow(Math.max(0, c * (1 + g * mx(1.0, 0.5, fair)) * (grows < 0.5 ? 1 - 0.17 * fair : 1)), 1 + 0.45 * x) * (1 - x * mx(0.62, [0.36, 0.42, 0.44][i], fair))), N: null, rim: 1 + 0.55 * e * e * e * e + (grows > 0.8 ? 0.85 : 0.2) * Math.pow(Math.max(0, 1 - d * d), 14) * Math.max(0, Math.min(1, dt(n, s.toCam || s.V) + 0.2)) };
      }
      let k = 1 + 0.030 * (noise(p[0] * 62, p[1] * 62, p[2] * 62) - 0.5), N = null;
      if (fx[2] > 0.02) {
        const F = foldAt(p), f = F[0] * fx[2];
        k *= 1 - 0.11 * (F[1] * fx[2] - f);
        const e = 0.002, g = [0, 1, 2].map((a) => { const q = p.slice(); q[a] += e; return (foldAt(q)[0] * fx[2] - f) * 0.0036 / e; });   // (object axes: near enough for a standing body)
        if (s.axes) { const w = [0, 1, 2].map((a) => g[0] * s.axes[0][a] + g[1] * s.axes[1][a] + g[2] * s.axes[2][a]), d = w[0] * s.N[0] + w[1] * s.N[1] + w[2] * s.N[2]; N = s.N.map((n, a) => n - (w[a] - d * n)); const l = Math.hypot(N[0], N[1], N[2]); N = N.map((v) => v / l); }
      }
      const b = [1.05, 0.80, 0.77], col = s.col.map((c, a) => Math.pow(Math.max(0, c * k), 1 + 0.6 * fx[0]) * (1 - 0.4 * fx[0]) * mx(1, b[a], fx[3] < 0.49 ? 0 : fx[1]));
      const n = N || s.N, e = 1 - Math.max(0, Math.min(1, n[0] * s.V[0] + n[1] * s.V[1] + n[2] * s.V[2]));
      return { col, N, rim: 1 + 0.55 * e * e * e * e + Math.max(0, Math.min(1, (fx[3] - 0.502) * 4)) * (fx[3] < 0.76 && fx[3] > 0.25 ? 1 : 0) * 0.55 * Math.pow(Math.max(0, dt(n, H) / hl), 14) };
    };
    CBZ.bodyDetailJS.cut = cut;
  })();
  /* THE HAIR MAP: what hair is up close, painted once, in code. Three sheets that
     tile, 512 x 256: 0 combed strands (6 cm across, 25 cm along), 1 tight
     coils (10 x 5 cm), 2 cropped hair, a day to a few millimetres long (4 x 5 cm).
       r  which hair lies on top, evenly spread 0..1: showing r > t leaves the
          share 1 - t of them, and whole ones, down to a point
       g  its tone (0.5 the mean): darker the deeper it lies and at its edges
       b  how it leans across the comb, a  along it (0.5 flat); a on sheet 0:
          this hair's own number, for its colour and its shine */
  function paintHair() {
    const W = 512, H = 256, N = W * H, out = new Uint8Array(N * 12), O = new Uint32Array(out.buffer), top = new Float32Array(N), dot = new Uint32Array(N), TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, ceil = Math.ceil;
    let s = 20261227; const rr = (a, b) => a + (b - a) * ((s = s * 16807 % 2147483647) / 2147483647);
    // (a dot under way: how high its hair lies, and tone | lean | number in one word; bare 0.3 and flat)
    const bare = 55 | 128 << 8 | 128 << 16, sheet = (n) => {
      const bins = new Uint32Array(4097), rank = new Uint32Array(4096), tone = new Uint32Array(256); let sum = 0;
      for (let k = 0; k < N; k++) { bins[(top[k] * 4095 | 0) + 1]++; sum += dot[k] & 255; }
      for (let k = 0; k < 4096; k++) { bins[k + 1] += bins[k]; rank[k] = (bins[k] + bins[k + 1]) / 2 / N * 255 + 0.5; }
      for (let k = 0; k < 256; k++) tone[k] = Math.min(255, k * 127.5 * N / sum + 0.5) << 8;
      for (let k = 0, o = n * N; k < N; k++) O[o + k] = rank[top[k] * 4095 | 0] | tone[dot[k] & 255] | (dot[k] & 0xffff00) << 8;
      top.fill(0); dot.fill(bare);
    };
    dot.fill(bare);
    // strands: locks of a few millimetres, their hairs drawing together and apart
    const LOCKS = 40, S1 = new Float32Array(H), C1 = new Float32Array(H), S2 = new Float32Array(H), C2 = new Float32Array(H);
    for (let y = 0; y < H; y++) { const v = y / H * TAU; S1[y] = sin(v); C1[y] = cos(v); S2[y] = sin(2 * v); C2[y] = cos(2 * v); }
    for (let c = 0; c < LOCKS * 2; c++) {
      const deep = c < LOCKS, x0 = W * (c + rr(-0.4, 0.4)) / LOCKS, a1 = rr(2, 9), p1 = rr(0, TAU), a2 = rr(1, 4), p2 = rr(0, TAU), ps = rr(0, TAU), wide = rr(6, 13), high = rr(0, 1), n = deep ? 14 : rr(5, 14) | 0;
      for (let i = 0; i < n; i++) {
        const u = rr(-1, 1) * wide, own = rr(1, 5), po = rr(0, TAU), k = rr(0, 1) < 0.5 ? 1 : 0, w = rr(0.7, 1.5), h = deep ? rr(0.02, 0.32) : 0.24 + 0.31 * high + rr(0, 0.31), t0 = rr(0.70, 1.30) * (91 + 91 * h), id = (rr(0, 255) | 0) << 16;
        const s1 = a1 * cos(p1) + 0.38 * u * cos(ps) + own * cos(po) * k, c1 = a1 * sin(p1) + 0.38 * u * sin(ps) + own * sin(po) * k, s2 = a2 * cos(p2) + own * cos(po) * (1 - k), c2 = a2 * sin(p2) + own * sin(po) * (1 - k), c0 = x0 + 0.62 * u;
        for (let y = 0; y < H; y++) {
          const x = c0 + s1 * S1[y] + c1 * C1[y] + s2 * S2[y] + c2 * C2[y], e = x + w;
          for (let q = ceil(x - w); q <= e; q++) { const t = (q - x) / w, p = 1 - t * t, z = h + 0.12 * p, o = y << 9 | q & 511; if (z > top[o]) { top[o] = z; dot[o] = t0 * (0.72 + 0.28 * p) | (t * 127 + 128) << 8 | id; } }
        }
      }
    }
    sheet(0);
    // coils: rings and hooks of a wire, one side of each over the next. (An irrational step each way: however many of them are
    // left, they lie evenly)
    for (let c = 0; c < 2600; c++) {
      const x0 = c * 0.732236728878802 % 1 * W + rr(-1.6, 1.6), y0 = c * 0.702702266025684 % 1 * H + rr(-1.6, 1.6), R = rr(4.5, 11), E = rr(0.65, 1), tw = rr(0, TAU), a0 = rr(0, TAU), len = rr(0.55, 1.15) * TAU, h0 = 0.04 + 0.56 * c / 2600, tilt = rr(0.1, 0.28), w = rr(1.0, 1.9), t0 = rr(0.75, 1.25) * 182, n = ceil(len * R / 1.3), ct = cos(tw), st = sin(tw), dc = cos(len / n), ds = sin(len / n);
      let ac = cos(a0), as = sin(a0);
      for (let i = 0; i <= n; i++) {
        const r = R * (1 + 0.25 * i / n), ex = ac * r, ey = as * r * E, x = x0 + ex * ct - ey * st, y = y0 + ex * st + ey * ct, h = h0 + tilt * (0.5 + 0.5 * as), t1 = t0 * (0.40 + 0.60 * h), xe = x + w, ye = y + w, was = ac;
        ac = ac * dc - as * ds; as = as * dc + was * ds;
        for (let q = ceil(y - w); q <= ye; q++) for (let p = ceil(x - w); p <= xe; p++) { const dx = (p - x) / w, dy = (q - y) / w, d = 1 - dx * dx - dy * dy; if (d <= 0) continue; const z = h + 0.10 * d, o = (q & 255) << 9 | p & 511; if (z > top[o]) { top[o] = z; dot[o] = t1 * (0.62 + 0.38 * d) | (dx * 127 + 128) << 8 | (dy * 127 + 128) << 16; } }
      }
    }
    sheet(1);
    // cropped: every hair a short dash, most of them the way it is combed, no two on one spot
    for (let c = 0; c < 8192; c++) {
      const x0 = ((c * 97) % 128 + rr(0, 1)) * 4, y0 = ((c / 128 | 0) + rr(0, 1)) * 4, a = rr(-0.5, 0.5) * rr(0.2, 1), len = rr(6, 17), w = rr(0.8, 1.5), h = rr(0.04, 0.86), t0 = rr(0.75, 1.25) * (100 + 82 * h), n = ceil(len), lx = len * sin(a) * 2.5, ly = len * cos(a);
      for (let i = 0; i <= n; i++) { const f = i / n, y = Math.round(y0 + f * ly) & 255, x = x0 + f * lx, ww = w * (1.05 - 0.55 * f), e = x + ww, id = (f * 254 | 0) << 16; for (let q = ceil(x - ww); q <= e; q++) { const t = (q - x) / ww, p = 1 - t * t, z = h + 0.12 * p, o = y << 9 | q & 511; if (z > top[o]) { top[o] = z; dot[o] = t0 * (0.75 + 0.25 * p) | (t * 127 + 128) << 8 | id; } } }
    }
    sheet(2);
    return { W, H, data: out };
  }
  // Has the picture being drawn samples to a dot? A canvas may (config.js pixelPlan: many a tablet has none), a scope's
  // or a camera's target has not. One vector for every hair material
  const HAIR_DOTS = new THREE.Vector2(); HAIR_DOTS.clone = function () { return this; };
  function hairMap() {
    // (the dots are painted when the card asks and let go when it has them: they do not pack, and paintHair makes the very same again)
    let dots = null; const M = { W: 512, H: 256, get data() { if (!dots) { dots = paintHair().data; setTimeout(function () { dots = null; }, 0); } return dots; } }, t = new THREE.DataArrayTexture(null, M.W, M.H, 3);
    Object.defineProperty(t.image, "data", { enumerable: true, get() { return M.data; } }); t._cbzStay = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    t.clone = function () { return this; };      // (three copies a material kind's uniforms for every material: this one is everybody's)
    THREE.ShaderLib.lambert.uniforms.cbzHairMap = { value: t }; THREE.ShaderLib.lambert.uniforms.cbzHairDots = { value: HAIR_DOTS };
    CBZ.hairMap = M;
  }
  const lookOn = (function installLook() {
    const SC = THREE.ShaderChunk;
    if (!SC || typeof SC.color_pars_fragment !== "string" || typeof SC.color_fragment !== "string") return false;
    if (SC.color_pars_fragment.indexOf("cbzLook") < 0) {
      SC.color_pars_fragment += "\n" + LOOK_GLSL + FX_FPARS;
      SC.color_fragment += "\n#ifdef CBZ_LOOK\n\t#if defined( LAMBERT ) || defined( STANDARD )\n\t\t#ifdef CBZ_HAIR\n\t\tcbzNV = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );\n\t\t#else\n\t\tcbzEven = cbzStretch( dFdx( vBodyP ), dFdy( vBodyP ), dFdx( vViewPosition ), dFdy( vViewPosition ) );\n\t\t#ifdef OPAQUE\n\t\t#ifdef USE_MAP\n\t\t{ vec3 bx = dFdx( vBodyP ), by = dFdy( vBodyP ); float edge = fwidth( diffuseColor.a ); if ( diffuseColor.a < 0.95 && edge < 0.0008 && vBodyFx.w < 2.0 ) diffuseColor.rgb = cbzWeave( diffuseColor.rgb, diffuseColor.a, vBodyP, bx, by ); }\n\t\t#endif\n\t\t#endif\n\t\t#endif\n\t\tdiffuseColor.rgb = cbzSurface( diffuseColor.rgb, length( vViewPosition ) );\n\t#endif\n\tdiffuseColor.rgb = cbzLook( diffuseColor.rgb );\n\t#ifdef CBZ_HAIR\n\t\tdiffuseColor.rgb += vec3( 0.0115, 0.0102, 0.0098 ); diffuseColor.a = cbzHA;\n\t#endif\n#endif";
      SC.color_pars_vertex += FX_VPARS;
      SC.color_vertex += FX_VERT;
      // (what is cut close lies nearer the skin than the skin's own corners are true: a millimetre toward the eye along the line of sight, where nothing moves on the screen)
      SC.project_vertex += "\n#if defined( CBZ_LOOK ) && defined( CBZ_HAIR )\n\tif ( vHairT.w < 0.7 ) gl_Position = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - 0.001 / max( length( mvPosition.xyz ), 0.2 ) ), 1.0 );\n#endif\n";
      SC.normal_fragment_maps += FX_NORMAL;
      SC.lights_lambert_pars_fragment = SC.lights_lambert_pars_fragment.replace("\tfloat dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n", FX_DIRECT);
      SC.opaque_fragment = FX_OUT + SC.opaque_fragment;
      SC.lights_lambert_pars_fragment += HAIR_LIGHT;
      /* SHADE FALLS ON THE WHOLE PERSON. A dot of the shadow map is 7 to 26 cm wide: on a face, a hat, a collar that is
         blots of his own hair and brim, so those parts are drawn with receiveShadow off, and a man in the shade of a house
         had a sunlit face, shoulders and cuffs on a dark body. A part of a person that is "off" now asks the map only about
         what stands 0.45 m or more nearer the sun than it: roofs, walls, trees, other people. Never himself. */
      const ONE_SUN = "defined( CBZ_LOOK ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0";
      SC.shadowmap_pars_vertex += "\n#if " + ONE_SUN + "\nuniform bool receiveShadow;\n#endif\n";
      SC.shadowmap_vertex += "\n#if " + ONE_SUN + "\n\tif ( ! receiveShadow ) vDirectionalShadowCoord[ 0 ].z -= 0.45 * length( vec3( directionalShadowMatrix[ 0 ][ 0 ].z, directionalShadowMatrix[ 0 ][ 1 ].z, directionalShadowMatrix[ 0 ][ 2 ].z ) );\n#endif\n";
      SC.lights_fragment_begin = "#ifdef CBZ_LOOK\n\t#define CBZ_TAKES true\n#else\n\t#define CBZ_TAKES receiveShadow\n#endif\n" + SC.lights_fragment_begin.replace("directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]", "directLight.visible && CBZ_TAKES ) ? getShadow( directionalShadowMap[ i ]");
      hairMap();
      // The whole lit world runs it too while CBZ.setWorldLook(1) is on
      // (core/renderer.js): the disaster island. At the LAST point before
      // lighting, because the ground, the roads and the mountains mix their
      // own colours in after <color_fragment>. By brightness: asphalt, soil and
      // turf are authored as real reflectances already and keep them.
      for (const k of ["lights_lambert_fragment", "lights_phong_fragment", "lights_physical_fragment"]) {
        if (typeof SC[k] !== "string") continue;
        SC[k] = "#if !defined( CBZ_LOOK ) && ( defined( LAMBERT ) || defined( PHONG ) || defined( STANDARD ) )\n" +
          "\tif ( cbzWorldLook > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, cbzLook( diffuseColor.rgb ), cbzWorldLook * smoothstep( 0.10, 0.52, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ) );\n#endif\n" + SC[k];
      }
    }
    const clone = THREE.Material.prototype.clone;
    THREE.Material.prototype.clone = function () {
      const c = clone.call(this);
      if (this._cbzHair) hairMat(c); if (this._cbzEye) eyeLook(c);
      return this._cbzLook ? lookMat(c) : c;
    };
    return true;
  })();
  function lookMat(m) {
    if (!m || m._cbzLook || !lookOn || m.isShaderMaterial) return m;
    m.defines = Object.assign({}, m.defines, { CBZ_LOOK: "" });
    m._cbzLook = true;
    m.needsUpdate = true;
    return m;
  }
  CBZ.lookMat = lookMat;
  // the same curve on the CPU, for a colour that never meets a lit material
  // (the fog, the sky): CBZ.lookColor(color, k) in place
  const look1 = function (c) { c = c < 0 ? 0 : c > 1 ? 1 : c; return c * (0.1091 + c * (2.0307 + c * (-6.4759 + c * (9.4101 - 4.0739 * c)))); };
  CBZ.lookColor = function (col, k) {
    if (k == null) k = 1;
    col.r += (look1(col.r) - col.r) * k; col.g += (look1(col.g) - col.g) * k; col.b += (look1(col.b) - col.b) * k;
    return col;
  };
  // How much of a dot a hair covers goes to the card as its alpha, and the canvas must keep its own: under 1 the page
  // behind the game shines through every head of hair (and a picture taken of it comes out green). Set on each renderer
  // the first time it draws one.
  const HAIR_OFF = new THREE.Color(0);
  function hairCover(r) {
    if (!r.isWebGLRenderer) return;
    const t = r.getRenderTarget(); HAIR_DOTS.x = (t ? t.samples : r.capabilities.samples) > 0 ? 0 : 1;
    const st = r.state, set = st.setMaterial; if (st._cbzCover) return; st._cbzCover = true;
    st.setMaterial = function (m, cw) { set(m, cw); if (m.alphaToCoverage) st.setBlending(THREE.CustomBlending, THREE.AddEquation, THREE.OneFactor, THREE.ZeroFactor, THREE.AddEquation, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor, HAIR_OFF, 0, false); };
  }
  // hair: the look mark, and the shader above. Its edges are drawn with the
  // screen's own samples where it has them
  function hairMat(m) {
    if (!m || m._cbzHair || !lookOn || m.isShaderMaterial) return m;
    m.defines = Object.assign({}, m.defines, { CBZ_HAIR: "" });
    m._cbzHair = true; m.side = THREE.DoubleSide; m.shadowSide = THREE.BackSide; m.alphaToCoverage = true; m.onBeforeRender = hairCover;
    m.needsUpdate = true;
    return lookMat(m);
  }

  // an eyeball: wet
  function eyeLook(m) {
    if (!m || m._cbzEye || !lookOn || m.isShaderMaterial) return m;
    m.defines = Object.assign({}, m.defines, { CBZ_EYE: "" });
    m._cbzEye = true;
    m.needsUpdate = true;
    return lookMat(m);
  }
  CBZ.eyeLook = eyeLook;

  // basic lambert material with optional emissive glow. FRESH every call —
  // for a material its owner will mutate in place. To RECOLOUR something use
  // CBZ.paintMesh below (shared tints), not a private mat() per instance.
  function mat(color, opts) {
    opts = opts || {};
    return new THREE.MeshLambertMaterial({
      color,
      emissive: opts.emissive || 0x000000,
      emissiveIntensity: opts.ei != null ? opts.ei : 1,
    });
  }

  // ---- shared caches (the scaling foundation: with hundreds of NPCs we
  //      reuse ~10 geometries + a handful of materials instead of ~16 geoms
  //      + ~12 materials PER character). Anything tagged `_shared` must NEVER
  //      be disposed (see entities/survivorbot.js clear). Only use cmat() for
  //      surfaces nothing mutates per-instance (recolour via CBZ.paintMesh). ----
  const matCache = new Map();
  // Every Standard twin ever built, so core/gfx.js can drive the batch-safe
  // swap protocol and backfill the environment map when carfx builds it late.
  const pbrTwins = [];
  CBZ.pbrTwins = pbrTwins;

  // Is the live quality tier asking for PBR shared materials? Read fresh on
  // every call (never cached) so a tier change takes effect for new geometry
  // immediately; already-built geometry is re-synced by CBZ.gfxSyncMaterials().
  function pbrWanted() {
    if (!CBZ.CONFIG.GFX_PBR_MATERIALS) return false;
    // Not armed until core/gfx.js has seen the one-shot window-load batch pass
    // finish. Everything built before that point (the prison, the boot scene)
    // therefore reaches core/batch.js as Lambert exactly as it always has, and
    // gets its Standard twin swapped in afterwards.
    if (!CBZ.gfxPbrArmed) return false;
    const t = CBZ.gfxTier;
    return !!(t && t.pbr);
  }
  CBZ.pbrMaterialsOn = pbrWanted;

  // Build (once) the MeshStandardMaterial body for a Lambert cache entry.
  // Roughness is high and metalness ~0 by default: the point is not to make
  // the city shiny, it is to give it an ENERGY-CONSERVING response plus the
  // PMREM environment as a cheap indirect-light term. A dark material stays
  // dark; a light one now picks up sky bounce the way a real one does.
  function makeTwin(lam, color, em, ei) {
    const std = new THREE.MeshStandardMaterial({
      color: color,
      emissive: em,
      emissiveIntensity: ei,
      vertexColors: !!lam.vertexColors,
      roughness: 0.86,
      metalness: 0.03,
      envMap: CBZ.ENV || null,
      envMapIntensity: 0.55,
    });
    if (lam._cbzLook) lookMat(std);
    std._shared = true;
    std._cbzPbr = true;
    std._cbzTwin = lam;
    lam._cbzTwin = std;
    lam._cbzPbr = false;
    pbrTwins.push(std);
    return std;
  }

  function cmat(color, opts) {
    opts = opts || {};
    const em = opts.emissive || 0, ei = opts.ei != null ? opts.ei : 1;
    // opts.vc: the body colour rides a per-vertex `color` attribute (one
    // material for a merged multi-colour part; the geometry MUST carry it)
    const vc = !!opts.vc;
    // opts.look: skin or cloth on a person (see the look curve above); its
    // own cache entry, never the world's material of the same hex
    const look = !!opts.look;
    const k = color + "|" + em + "|" + ei + (vc ? "|vc" : "") + (look ? "|look" : "") + (opts.hair ? "|hair" : "");
    let m = matCache.get(k);
    if (!m) {
      m = new THREE.MeshLambertMaterial({ color: color, emissive: em, emissiveIntensity: ei, vertexColors: vc });
      if (look) lookMat(m);
      if (opts.hair) hairMat(m);
      m._shared = true;
      matCache.set(k, m);
    }
    // (skin and cloth are ONE material on every quality tier: the twin's extra
    // environment light sat on the arms and not on the head, whose material is
    // a tint of its own, and every bare neck was a paler ring under the face)
    if (look || !pbrWanted()) return m;
    return m._cbzTwin || makeTwin(m, color, em, ei);
  }

  // The shared material for skin or cloth on a person: cmat with the look mark.
  const LOOK_OPTS = { look: true };
  function bodyMat(color, opts) {
    if (!opts) return cmat(color, LOOK_OPTS);
    return cmat(color, { emissive: opts.emissive, ei: opts.ei, vc: opts.vc, look: true, hair: opts.hair });
  }
  CBZ.bodyMat = bodyMat;

  // ---- ONE WAY TO RECOLOUR A MESH: shared tints + copy-on-write ----------
  // CBZ.paintMesh(mesh, hex) gives the mesh the SHARED twin of its current
  // material in that colour: every property but the colour is the same (type,
  // maps, emissive, flags), cached by exactly those properties, tagged
  // `_shared`. So 400 peds in 30 shirt colours hold ~30 shirt materials, not
  // 400 clones (each clone is a renderer state object + a program lookup on its
  // first draw, and promotion made ~11 of them a frame while driving).
  // CBZ.ownMaterial(mesh) is the other half: any writer that must change a
  // material IN PLACE (a map, an emissive, a flag) calls it first and gets a
  // private copy when the current one is shared. Nothing mutates a `_shared`
  // material; nothing needs to clone "just in case" before painting.
  // Materials with a custom shader hook or userData (ink skins, first-person
  // twins) are not keyed: they fall back to a private clone + setHex.
  const tintCache = new Map();
  const TINT_MAPS = ["map", "emissiveMap", "alphaMap", "normalMap", "bumpMap", "aoMap", "lightMap", "specularMap", "envMap", "roughnessMap", "metalnessMap"];
  const _baseHook = THREE.Material.prototype.onBeforeCompile;
  function tintKey(src, hex) {
    if (src.isShaderMaterial || src.onBeforeCompile !== _baseHook) return null;
    const ud = src.userData;
    if (ud) for (const k in ud) return null;
    let k = src.type + "|" + hex + "|" + (src.emissive ? src.emissive.getHex() : -1) + "|" + src.emissiveIntensity +
      "|" + src.opacity + "|" + (src.transparent ? 1 : 0) + (src.depthWrite ? 1 : 0) + (src.depthTest ? 1 : 0) +
      (src.vertexColors ? 1 : 0) + (src.flatShading ? 1 : 0) + (src.skinning ? 1 : 0) + (src.morphTargets ? 1 : 0) +
      (src.morphNormals ? 1 : 0) + (src.wireframe ? 1 : 0) + (src.fog ? 1 : 0) + (src.visible ? 1 : 0) + (src.toneMapped ? 1 : 0) +
      "|" + src.side + "|" + src.alphaTest + "|" + src.blending + "|" + src.colorWrite +
      "|" + (src.polygonOffset ? src.polygonOffsetFactor + "," + src.polygonOffsetUnits : "") +
      "|" + (src.roughness != null ? src.roughness : "") + "|" + (src.metalness != null ? src.metalness : "") +
      "|" + (src.envMapIntensity != null ? src.envMapIntensity : "") + "|" + src.name + (src._cbzLook ? "|look" : "") + (src._cbzHair ? "|hair" : "") + (src._cbzEye ? "|eye" : "");
    for (let i = 0; i < TINT_MAPS.length; i++) { const t = src[TINT_MAPS[i]]; if (t) k += "|" + TINT_MAPS[i] + ":" + t.uuid; }
    return k;
  }
  function tintOf(src, hex) {
    hex = Math.floor(hex) & 0xffffff;
    const k = tintKey(src, hex);
    if (k == null) return null;
    let t = tintCache.get(k);
    if (!t) {
      t = src.clone();
      t.color.setHex(hex);
      t._shared = true;
      t._cbzTint = true;
      tintCache.set(k, t);
    }
    return t;
  }
  function paintMesh(m, hex) {
    const cur = m && m.material;
    if (!cur || Array.isArray(cur) || !cur.color || hex == null) return;
    if (m.userData.scan && CBZ.footwear && CBZ.footwear.paint(m, hex)) return;      // (a photographed shoe has its own colours)
    hex = Math.floor(hex) & 0xffffff;
    if (cur.color.getHex() === hex) return;
    const t = tintOf(cur, hex);
    if (t) { m.material = t; return; }
    if (cur._shared) m.material = cur.clone();
    m.material.color.setHex(hex);
  }
  function ownMaterial(m) {
    const cur = m && m.material;
    if (!cur || Array.isArray(cur)) return cur || null;
    if (cur._shared) m.material = cur.clone();
    return m.material;
  }
  CBZ.tintOf = tintOf;
  CBZ.paintMesh = paintMesh;
  CBZ.ownMaterial = ownMaterial;
  CBZ.tintStats = function () { return { tints: tintCache.size }; };

  // CBZ.pbrMat(color, opts) — explicit shared PBR material for callers that
  // WANT roughness/metalness regardless of tier (glass, chrome, wet stone).
  // Same cache/`_shared` contract as cmat; opts.roughness/.metalness/.surface
  // (a world/textures_surface.js name) are all optional.
  const pbrCache = new Map();
  function pbrMat(color, opts) {
    opts = opts || {};
    const em = opts.emissive || 0, ei = opts.ei != null ? opts.ei : 1;
    const r = opts.roughness != null ? +opts.roughness : 0.8;
    const mt = opts.metalness != null ? +opts.metalness : 0.05;
    const k = color + "|" + em + "|" + ei + "|" + r + "|" + mt + "|" + (opts.surface || "");
    let m = pbrCache.get(k);
    if (m) return m;
    m = new THREE.MeshStandardMaterial({
      color: color, emissive: em, emissiveIntensity: ei,
      roughness: r, metalness: mt,
      envMap: CBZ.ENV || null,
      envMapIntensity: opts.envMapIntensity != null ? +opts.envMapIntensity : 0.7,
    });
    m._shared = true;
    m._cbzPbr = true;
    if (opts.surface && CBZ.surfaceApply) {
      CBZ.surfaceApply(m, opts.surface, { color: opts.surfaceColor !== false, repeat: opts.repeat, roughness: r, metalness: mt });
    }
    pbrTwins.push(m);
    pbrCache.set(k, m);
    return m;
  }

  const geomCache = new Map();
  function boxGeom(w, h, d) {
    const k = w + "," + h + "," + d;
    let g = geomCache.get(k);
    if (!g) { g = new THREE.BoxGeometry(w, h, d); g._shared = true; geomCache.set(k, g); }
    return g;
  }

  /* THE TWO BUSES addBox WRITES HAVE TO EXIST BEFORE IT DOES. config.js
     declares both and a one-shot page never loads config.js, so `{solid:true}`
     was already safe (core/microboot.js publishes CBZ.colliders) while
     `{blockLOS:true}` THREW — which is every wall world/roombuild.js's
     roomShell stamps, so a slice page could not raise a room at all. Declared
     here, beside the only writer, yielding to whoever declared it first. */
  if (!CBZ.colliders) CBZ.colliders = [];
  if (!CBZ.losBlockers) CBZ.losBlockers = [];

  // the workhorse: place a box, optionally make it a collider / LOS blocker
  function addBox(x, y, z, w, h, d, color, opts) {
    opts = opts || {};
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
    m.position.set(x, y, z);
    m.castShadow = opts.cast !== false;
    m.receiveShadow = opts.receive !== false;
    scene.add(m);
    if (opts.solid) {
      const col = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, ref: m };
      // optional vertical span → a height-gated wall (window sill / doorway /
      // upper-floor wall). Actors only collide when their body overlaps [y0,y1];
      // colliders without it stay full-height, so the prison is unaffected.
      if (opts.y0 != null) col.y0 = opts.y0;
      if (opts.y1 != null) col.y1 = opts.y1;
      if (opts.noBreach) col.noBreach = true;     // furniture (city/furniture.js) is never a wall to carve
      if (opts.noStep) col.noStep = true;         // ...nor a stair (physics.js stepTopAt)
      CBZ.colliders.push(col);
      m.userData.collider = col;
    }
    if (opts.blockLOS) CBZ.losBlockers.push(m);
    return m;
  }

  // 2-tone checker texture (grass / asphalt)
  function checkerTex(a, b, n) {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    const s = 256 / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        g.fillStyle = (i + j) % 2 ? a : b;
        g.fillRect(i * s, j * s, s, s);
      }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter;
    return t;
  }

  // ============================================================
  //  CBZ.prisonGroundTex(kind, opts) — INSTITUTIONAL GROUND.
  //
  //  OWNER, on the prison escape game: "the checkered ground is dumb."
  //
  //  He is right, and it is not a taste call. checkerTex(a, b, 2) draws a
  //  literal two-tone draughts board — the universal DEBUG texture, the thing
  //  every engine ships as "this surface has no material yet".
  //  world/disaster_arena.js:111 already named the disease in its own comment
  //  ("the old two-tone checker tiling read as a debug texture") and then
  //  solved it privately, for one arena. This is the SHARED answer, so no
  //  ground surface in the compound has to reach for the checker again.
  //
  //  KINDS — each is a real institutional surface, never a pattern:
  //    "yard-grass"   worn exercise-yard turf: an irregular light/dark mottle
  //                   with bald khaki patches where feet killed the grass.
  //    "field-grass"  the same author, calmer — the open country outside the
  //                   wall, which has nobody walking on it.
  //    "asphalt"      near-uniform bitumen: fine aggregate speckle, faint
  //                   repair blotching, tyre/oil staining, hairline cracks.
  //    "concrete"     a poured slab with real EXPANSION JOINTS on a panel
  //                   grid, plus pore speckle, water staining and cracks.
  //
  //  THE JOINT GRID IS ALSO THE SEAM HIDER. Joints are drawn at u/v = 0 as
  //  well as mid-tile, so the place where the texture wraps IS a joint. A
  //  repeating concrete slab is the one tiling surface allowed to show you
  //  exactly where it repeats, because a real slab does.
  //
  //  TONES COME FROM CBZ.COL AND THE MEAN IS PRESERVED. Each kind mottles
  //  between the SAME two tones the checker used, so the average colour of
  //  every surface — and therefore how it reads under the compound's lights —
  //  is what it always was. Only the pattern changed.
  //
  //  WHY NOT world/textures_surface.js's asphalt/concrete/grass. That library
  //  is the right answer for a MeshStandardMaterial and stays the right answer
  //  everywhere it fits, but it cannot serve these call sites:
  //    - it hands back CACHED, SHARED texture instances with a uniform repeat
  //      already baked in. The prison ground needs per-surface, NON-uniform
  //      repeats (the walkway is 1 x 6), and writing .repeat on a shared
  //      instance would corrupt every other consumer of that cache entry;
  //    - it tags colour maps THREE.SRGBColorSpace, correct on its own terms, but
  //      this compound's palette (mat / cmat / checkerTex / concreteTex) is
  //      authored UNTAGGED, so a tagged map reads visibly darker than the wall
  //      it meets;
  //    - it is tier-gated off entirely on quality tier 0, and the ground may
  //      not vanish on a weak GPU;
  //    - and it authors no expansion joints and no worn turf, which is the
  //      whole institutional character being asked for.
  //  What IS reused: the house determinism law (CBZ.hashN, world-seed folded,
  //  never Math.random) and the periodic-lattice trick that makes a value
  //  noise field wrap seamlessly.
  //
  //  Returns a FRESH THREE.CanvasTexture over a CACHED canvas, so a caller may
  //  set .repeat freely while the expensive part — the noise bake — is shared.
  // ============================================================
  const GROUND_KINDS = ["yard-grass", "field-grass", "asphalt", "concrete"];
  const groundCanvases = new Map();     // bake key -> HTMLCanvasElement
  const groundTexs = new Map();         // bake key + encoding -> the one shared texture
  let groundTexCalls = 0;

  function ci(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
  function cl(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
  // "#rrggbb" | 0xrrggbb -> {r,g,b} in 0..255
  function rgb255(c) {
    let n;
    if (typeof c === "string") {
      const s = c.charAt(0) === "#" ? c.slice(1) : c;
      n = parseInt(s, 16);
      if (!isFinite(n)) n = 0x808080;
    } else n = c | 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function shadeHex(c, k) {
    const p = rgb255(c);
    return (ci(p.r * k) << 16) | (ci(p.g * k) << 8) | ci(p.b * k);
  }

  // ---- deterministic periodic value noise ---------------------------------
  // CBZ.hashN (core/seed.js) folds CBZ.WORLD_SEED, so a texture is stable for
  // a seed and differs between seeds — the determinism law, never Math.random.
  // Lattice points are wrapped modulo the octave period BEFORE hashing, which
  // is exactly what makes every field below tile without a visible seam.
  function gHash(x, y, salt) {
    if (CBZ.hashN) return CBZ.hashN(x | 0, y | 0, salt | 0) / 4294967296;
    let h = (Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(salt | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function latGrid(per, salt) {
    const a = new Float32Array(per * per);
    for (let y = 0; y < per; y++) for (let x = 0; x < per; x++) a[y * per + x] = gHash(x, y, salt);
    return a;
  }
  function smoothT(t) { return t * t * (3 - 2 * t); }
  function vsample(a, per, u, v) {
    const x = u * per, y = v * per;
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = smoothT(x - xi), fy = smoothT(y - yi);
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per;
    const x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const p = a[y0 * per + x0], q = a[y0 * per + x1];
    const r = a[y1 * per + x0], s = a[y1 * per + x1];
    const t0 = p + (q - p) * fx, t1 = r + (s - r) * fx;
    return t0 + (t1 - t0) * fy;
  }
  // fbm with its octave lattices PRE-BUILT: the per-pixel loop then costs a
  // handful of typed-array reads instead of a hash call, which is the whole
  // reason a 512px bake is affordable at boot.
  function fbmField(base, oct, salt) {
    const lay = [];
    let per = Math.max(2, base | 0), amp = 0.5, norm = 0;
    for (let o = 0; o < oct; o++) {
      lay.push([latGrid(per, salt + o * 7919), per, amp]);
      norm += amp; amp *= 0.5; per *= 2;
    }
    const inv = 1 / (norm || 1);
    return function (u, v) {
      let s = 0;
      for (let i = 0; i < lay.length; i++) s += vsample(lay[i][0], lay[i][1], u, v) * lay[i][2];
      return s * inv;
    };
  }
  // Rasterise an fbm field into a full NxN Float32Array so the per-pixel loop
  // below is pure typed-array reads. THE BAKE IS BOOT-TIME WORK, so a field is
  // evaluated on the COARSEST grid that can still carry it and bilinearly
  // upsampled: a mottle whose finest octave has an 18 px period holds no
  // information at 1 px, and sampling it per-pixel is what would have made a
  // 512px bake cost a visible fraction of a second. Only the grain/aggregate
  // fields (period ~1-4 px) actually run at full resolution.
  function rasterField(N, base, oct, salt) {
    const top = Math.max(2, base | 0) << Math.max(0, oct - 1);   // finest lattice period
    let M = 4;
    while (M < top * 4 && M < N) M <<= 1;                        // >= 4 samples per cell
    if (M > N) M = N;
    const f = fbmField(base, oct, salt);
    const coarse = new Float32Array(M * M);
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) coarse[y * M + x] = f(x / M, y / M);
    if (M === N) return coarse;
    const out = new Float32Array(N * N);
    const s = M / N;
    for (let y = 0; y < N; y++) {
      const fy = y * s, y0 = fy | 0, ty = fy - y0;
      const r0 = y0 * M, r1 = ((y0 + 1) % M) * M;
      const row = y * N;
      for (let x = 0; x < N; x++) {
        const fx = x * s, x0 = fx | 0, tx = fx - x0, x1 = (x0 + 1) % M;
        const a = coarse[r0 + x0], b = coarse[r0 + x1];
        const c = coarse[r1 + x0], e = coarse[r1 + x1];
        const p = a + (b - a) * tx, q = c + (e - c) * tx;
        out[row + x] = p + (q - p) * ty;
      }
    }
    return out;
  }
  // x^40 by repeated squaring — this runs once per pixel and Math.pow is the
  // single most expensive call in the whole bake.
  //
  // WHY 40 AND NOT 24. A crack is the level set of the ridged field, so TWO
  // numbers control it and they pull opposite ways: the field's frequency sets
  // how MANY cracks cross the tile, the exponent sets how WIDE each one is.
  // Tuning only the exponent is what produced a measurably crazed surface —
  // at base 9 / exponent 24 the bake came out 9% darker than the tone it was
  // supposed to preserve, i.e. the "hairline" cracks covered several percent
  // of the ground. Frequency is now low (a crack every ~1.5 m) and the
  // exponent high (a ~3 px line), which is a cracked road instead of a
  // shattered one, and the mean tone survives.
  function pow40(x) { const a = x * x, b = a * a, c = b * b, d = c * c, e = d * d; return e * c; }

  // kind string -> a stable salt (FNV-1a), so two kinds never share a field
  function strSalt(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return (h & 0x7fffffff) | 0;
  }

  // SIZE IS A BUDGET, NOT A CONSTANT. The bake is synchronous boot work, so
  // each kind gets the smallest power of two that still carries what it is
  // FOR at the scale it is actually seen (a POT edge is required: these wrap,
  // and WebGL1 refuses RepeatWrapping + mipmaps on a NPOT texture).
  //   yard-grass 512 — a 12 m tile you stand on; the worn patches are the point
  //   asphalt    512 — a 9 m tile down the walkway you spend the game on
  //   concrete   256 — a 6.3 m apron tile, ~40 px/m, and its detail is joints
  //   field-grass 256 — a 26 m tile out past the wall, seen at distance
  function groundDefaults(kind) {
    const C = CBZ.COL || {};
    if (kind === "field-grass") {
      // The open country plane outside the wall. These two tones average to
      // 0x4ea84e — the exact flat green that plane used to be painted — so the
      // horizon tone does not move, it only stops being a sheet of one colour.
      return { a: "#56b156", b: "#469f46", size: 256, wear: 0.20, patch: 3, grain: 48, joint: 0 };
    }
    if (kind === "asphalt") {
      return { a: C.ASPHALT_A || "#5b626c", b: C.ASPHALT_B || "#535a64", size: 512, wear: 0, patch: 3, grain: 96, joint: 0 };
    }
    if (kind === "concrete") {
      const cc = C.CONCRETE != null ? C.CONCRETE : 0x6e7682;
      return { a: cc, b: shadeHex(cc, 0.92), size: 256, wear: 0, patch: 3, grain: 80, joint: 2 };
    }
    return { a: C.GRASS_A || "#57b257", b: C.GRASS_B || "#4aa14a", size: 512, wear: 0.58, patch: 4, grain: 64, joint: 0 };
  }

  function bakeGround(kind, o) {
    const N = o.size;
    const cv = document.createElement("canvas");
    cv.width = cv.height = N;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(N, N);
    const d = img.data;
    const salt = strSalt(kind);
    const A = rgb255(o.a), B = rgb255(o.b);

    if (kind === "yard-grass" || kind === "field-grass") {
      // Worn earth DERIVED from the turf tone (warmer, lighter, desaturated),
      // so a palette change to GRASS_A/B drags the bald patches with it.
      const mr = (A.r + B.r) * 0.5, mg = (A.g + B.g) * 0.5, mb = (A.b + B.b) * 0.5;
      const Er = mr * 0.55 + 96, Eg = mg * 0.42 + 44, Eb = mb * 0.50 + 28;
      const fPatch = rasterField(N, o.patch, 3, salt + 11);   // light/dark mottle
      const fWear = rasterField(N, 9, 2, salt + 29);          // where feet killed it
      const fGrain = rasterField(N, o.grain, 2, salt + 47);   // blade grain
      const thr = 1 - o.wear * 0.72, span = (1 - thr) || 1;
      const worn = o.wear > 0;
      for (let i = 0, n = N * N; i < n; i++) {
        const p = fPatch[i];
        let r = B.r + (A.r - B.r) * p, g = B.g + (A.g - B.g) * p, b = B.b + (A.b - B.b) * p;
        if (worn) {
          let w = (fWear[i] - thr) / span;
          if (w > 0) {
            if (w > 1) w = 1;
            w *= 0.9;
            r += (Er - r) * w; g += (Eg - g) * w; b += (Eb - b) * w;
          }
        }
        const k = 1 + (fGrain[i] - 0.5) * 0.16;
        const i4 = i * 4;
        d[i4] = cl(r * k); d[i4 + 1] = cl(g * k); d[i4 + 2] = cl(b * k); d[i4 + 3] = 255;
      }
    } else if (kind === "asphalt") {
      const mr = (A.r + B.r) * 0.5, mg = (A.g + B.g) * 0.5, mb = (A.b + B.b) * 0.5;
      const fBlot = rasterField(N, 3, 3, salt + 3);        // repair patches / sun bleach
      const fAgg = rasterField(N, o.grain, 2, salt + 13);  // aggregate speckle
      const fStain = rasterField(N, 5, 2, salt + 23);      // oil + tyre staining
      // (no "hairline cracks": they were the 0.5 level set of a 3-cell smooth
      // field, i.e. closed metre-wide loops and S-curves drawn in dark ink over
      // every tile of the walkway. The owner's "squiggles". Real asphalt reads
      // from aggregate, bleach and tyre/oil staining, all kept below.)
      for (let i = 0, n = N * N; i < n; i++) {
        let l = 1 + (fBlot[i] - 0.5) * 0.10 + (fAgg[i] - 0.5) * 0.15;
        const st = fStain[i];
        l -= st * st * st * 0.20;
        const i4 = i * 4;
        // bitumen reads faintly cool, the way real asphalt does
        d[i4] = cl(mr * l * 0.99); d[i4 + 1] = cl(mg * l); d[i4 + 2] = cl(mb * l * 1.03); d[i4 + 3] = 255;
      }
    } else {
      const fStain = rasterField(N, o.patch, 3, salt + 5);
      const fPore = rasterField(N, o.grain, 2, salt + 17);
      /* THE "CRACK" IS A CONTOUR LINE. It is drawn where a 3-cell noise field
         crosses 0.5, and the level set of a smooth field is a smooth closed
         curve — so on a 6.3 m tile every crack is a metre-wide ring or arc,
         which the owner read, correctly, as "weird things on the floor I
         don't understand". `crack` is the field's base frequency: 0 turns the
         pass off (the cell house floor asks for that); the default stays 3
         for the yard slabs until they are looked at on their own. */
      const fCrack = o.crack > 0 ? rasterField(N, o.crack, 2, salt + 37) : null;
      const panels = Math.max(1, o.joint | 0);
      const pw = N / panels;
      const core = Math.max(1, N / 380), soft = core + 3.5;
      for (let y = 0; y < N; y++) {
        const my = y % pw, dy = my < pw - my ? my : pw - my;
        const row = y * N;
        for (let x = 0; x < N; x++) {
          const i = row + x;
          const s = fStain[i];
          const r = B.r + (A.r - B.r) * s, g = B.g + (A.g - B.g) * s, b = B.b + (A.b - B.b) * s;
          let l = 1 + (fPore[i] - 0.5) * 0.08;
          if (fCrack) l -= pow40(1 - Math.abs(fCrack[i] * 2 - 1)) * 0.30;
          // EXPANSION JOINT: distance in pixels to the nearest panel gridline.
          // Squared falloff = a dark hairline with a soft grime halo, which is
          // what a swept sealant joint actually looks like. Joints land on
          // u/v = 0 as well as mid-tile, so the wrap seam IS a joint.
          const mx = x % pw, dx = mx < pw - mx ? mx : pw - mx;
          const dj = dx < dy ? dx : dy;
          if (dj < soft) {
            const jk = dj <= core ? 1 : 1 - (dj - core) / (soft - core);
            l *= 1 - 0.38 * jk * jk;
          }
          const i4 = i * 4;
          d[i4] = cl(r * l); d[i4 + 1] = cl(g * l); d[i4 + 2] = cl(b * l); d[i4 + 3] = 255;
        }
      }
    }

    ctx.putImageData(img, 0, 0);
    return cv;
  }

  const okWR = typeof WeakRef === "function";
  function onQuality(fn) {
    if (CBZ.onQualityChange) CBZ.onQualityChange(fn);
    else (CBZ._pendingQualityListeners = CBZ._pendingQualityListeners || []).push(fn);
  }
  function groundAniso() {
    try {
      const r = CBZ.renderer;
      const max = r && r.capabilities && r.capabilities.getMaxAnisotropy ? r.capabilities.getMaxAnisotropy() : 1;
      const tierCap = (CBZ.gfxTier && CBZ.gfxTier.aniso) ? CBZ.gfxTier.aniso : (CBZ.isMobileDevice ? 2 : 8);
      return Math.max(1, Math.min(tierCap, max));
    } catch (e) { return 1; }
  }
  function applyGroundAniso(t, a) {
    if (!t || t.anisotropy === a) return;
    t.anisotropy = a;
    if (!t._cbzFreed && t.image && t.image.width > 1) { t.needsUpdate = true; return; }
    try {
      const r = CBZ.renderer, p = r && r.properties && r.properties.get(t);
      if (!p || !p.__webglTexture) return;
      const gl = r.getContext(), ext = gl && gl.getExtension("EXT_texture_filter_anisotropic");
      if (!ext) return;
      const prev = gl.getParameter(gl.TEXTURE_BINDING_2D);
      gl.bindTexture(gl.TEXTURE_2D, p.__webglTexture);
      gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, a);
      gl.bindTexture(gl.TEXTURE_2D, prev);
      p.__currentAnisotropy = a;
    } catch (e) {}
  }
  onQuality(function () {
    const a = groundAniso();
    groundTexs.forEach(function (t) { applyGroundAniso(t, a); });
  });

  function prisonGroundTex(kind, opts) {
    opts = opts || {};
    const k = GROUND_KINDS.indexOf(kind) >= 0 ? kind : "concrete";
    const def = groundDefaults(k);
    const o = {
      a: opts.a != null ? opts.a : def.a,
      b: opts.b != null ? opts.b : def.b,
      size: opts.size ? Math.max(64, opts.size | 0) : def.size,
      wear: opts.wear != null ? +opts.wear : def.wear,
      patch: opts.patch != null ? (opts.patch | 0) : def.patch,
      grain: opts.grain != null ? (opts.grain | 0) : def.grain,
      joint: opts.joint != null ? (opts.joint | 0) : def.joint,
      // 0 by default: a contour crack is a loop, never a crack (see bakeGround)
      crack: opts.crack != null ? (opts.crack | 0) : 0,
    };
    if (o.b == null) o.b = o.a;
    const key = k + "|" + o.a + "|" + o.b + "|" + o.size + "|" + o.wear + "|" + o.patch + "|" + o.grain + "|" + o.joint + "|" + o.crack;
    groundTexCalls++;
    /* ONE TEXTURE PER BAKE, NOT ONE PER SLAB. Every slab used to wrap the
       (cached) canvas in a new CanvasTexture only to give it its own repeat:
       37 textures over 10 pictures, each uploaded. The texture is shared now
       (repeat 1) and the tiling lives in the slab's UVs (CBZ.groundTile, the
       same product three's uvTransform made). opts.repeat keeps a private one. */
    const own = !!(opts.repeat && opts.repeat.length === 2);
    const tkey = key + "|" + (opts.srgb ? "s" : "l");
    if (!own && groundTexs.has(tkey)) return groundTexs.get(tkey);
    /* The shared one paints itself when it is first drawn, into a canvas of its own. It lay over the cached
       canvas, and whoever took a private copy of the same bake and gave its canvas back (core/texfree.js
       lazyBaked) blanked it: a pad nobody had looked at yet came out black. It can leave the card too, and come back. */
    if (!own && CBZ.lazyCanvasTexture) {
      const L = CBZ.lazyCanvasTexture(o.size, o.size, function (ctx) { const c = bakeGround(k, o); ctx.drawImage(c, 0, 0); c.width = c.height = 1; }, { name: "ground-" + k });
      L.wrapS = L.wrapT = THREE.RepeatWrapping; L.anisotropy = groundAniso(); if (opts.srgb) L.colorSpace = THREE.SRGBColorSpace;
      L._cbzGround = k; L._shared = true; groundTexs.set(tkey, L); return L;
    }
    let canvas = groundCanvases.get(key);
    if (!canvas || canvas.width <= 1 || canvas.height <= 1) { canvas = bakeGround(k, o); groundCanvases.set(key, canvas); }
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (own) t.repeat.set(+opts.repeat[0], +opts.repeat[1]);
    t.anisotropy = groundAniso();
    // Untagged by default (see the WHY NOT note above: indoor slabs are tuned
    // against the untagged palette). OUTDOOR paving passes `srgb: true`
    // (2026-09-27): read as linear under the sRGB output, the yard's concrete
    // and bitumen came out near-white on a phone (the owner's screenshot), a
    // pale sheet with no weight. Tagged, the authored tones are the tones.
    if (opts.srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    t._cbzGround = k;
    if (!own) {
      t._shared = true;
      groundTexs.set(tkey, t);
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    }
    return t;
  }
  CBZ.prisonGroundTex = prisonGroundTex;
  /* CBZ.groundTile(geometry, tex, rx, rz): tile a ground texture rx x rz
     over a slab. A shared prisonGroundTex texture keeps repeat 1 and the
     slab's UVs are scaled instead (uv * repeat, exactly what the texture's
     uvTransform did); any other texture (a checker fallback) is its own and
     takes the repeat as before. */
  CBZ.groundTile = function (geometry, tex, rx, rz) {
    if (!tex) return;
    if (!tex._shared || !tex._cbzGround || !geometry || !geometry.attributes.uv) { tex.repeat.set(rx, rz); return; }
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * rz);
    uv.needsUpdate = true;
  };
  CBZ.PRISON_GROUND_KINDS = GROUND_KINDS;

  // Ratchet. `legacy` counts GROUND surfaces in the compound (a plane laid
  // flat, or a slab wider than it is thick) still wearing a map that did NOT
  // come from prisonGroundTex — i.e. the remaining checker/legacy debt. It may
  // only ever go DOWN. `adopted` is printed beside it so a "fix" that simply
  // stops drawing ground cannot pass. NOT YET PINNED: run it and write the
  // number in rather than pinning a guess.
  CBZ.prisonGroundAudit = function () {
    let adopted = 0, legacy = 0;
    const root = CBZ.prisonRoot || CBZ.scene;
    if (root && root.traverse) {
      root.traverse(function (ob) {
        if (!ob.isMesh || !ob.material || !ob.material.map || !ob.geometry) return;
        const g = ob.geometry, p = g.parameters;
        if (!p) return;
        const flat = (g.type === "PlaneGeometry" || g.type === "PlaneBufferGeometry") &&
          Math.abs(ob.rotation.x + Math.PI / 2) < 0.02;
        const slab = (g.type === "BoxGeometry" || g.type === "BoxBufferGeometry") &&
          p.height != null && p.height < 0.6 && p.width > 4 && p.depth > 4;
        if (!flat && !slab) return;
        if (ob.material.map._cbzGround) adopted++; else legacy++;
      });
    }
    return {
      kinds: GROUND_KINDS.length, calls: groundTexCalls,
      canvases: groundCanvases.size, adopted: adopted, legacy: legacy,
    };
  };

  // speckled concrete texture for indoor floors / walls
  function concreteTex(base, speck) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = base; g.fillRect(0, 0, 128, 128);
    g.fillStyle = speck;
    for (let i = 0; i < 220; i++) {
      const x = (i * 53) % 128, y = (i * 97) % 128;     // deterministic specks
      g.globalAlpha = 0.06 + ((i * 7) % 10) / 60;
      g.fillRect(x, y, 2, 2);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }

  // Two small, seamless data maps shared by all street tiles and vehicle
  // paints. RG stores the local slope, B the roughness variation, and A
  // either exposed aggregate or metal flake coverage. Filter them together
  // so a highlight follows the exact grain seen in the surface colour.
  const finishes = [];
  function finishMap(road) {
    if (!THREE.DataTexture || CBZ.CONFIG.GFX_SURFACE_TEX === false) return null;
    const key = road ? 0 : 1;
    if (finishes[key]) return finishes[key];
    const small = CBZ.deviceClass === "phone" || CBZ.lowPowerGPU;
    const n = (road ? 256 : 128) >> (small ? 1 : 0), last = n - 1;
    const data = new Uint8Array(n*n*4), height = new Float32Array(n*n);
    let seed = road ? 3091 : 7411;
    const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
    const byte = v => Math.max(0, Math.min(255, Math.round(v * 255)));
    // Granules proud of the binder. On a panel the smaller ripples of
    // orange peel sit above the flakes, under a polished top coat.
    for (let i = 0; i < height.length; i++) height[i] = rnd();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y*n+x, j = i*4;
      const l = height[y*n+((x-1)&last)], r = height[y*n+((x+1)&last)];
      const d = height[((y-1)&last)*n+x], u = height[((y+1)&last)*n+x];
      const grain = height[i], chip = (l+r+d+u)*0.125 + grain*0.5;
      data[j] = byte(0.5+(l-r)*0.50);
      data[j+1] = byte(0.5+(d-u)*0.50);
      data[j+2] = byte(road ? 0.85 - 0.96*chip + 0.26*grain : 0.29 + 0.42*chip);
      data[j+3] = byte(road ? 1.56*chip-0.28 : rnd());
    }
    if (!road) {
      // Short washing marks scatter reflected light along the clear coat.
      // They are shallow and leave the base pigment and flakes intact.
      for (let k = 0; k < n; k++) {
        const x = rnd()*n, y = rnd()*n, len = 3 + rnd()*n*0.16;
        const slope = rnd()*0.45-0.225, depth = rnd()*0.33;
        for (let t = 0; t < len; t++) {
          const i = (((y+t*slope)&last)*n+((x+t)&last))*4;
          const w = 1 - Math.abs(2*t/len-1);
          data[i+2] = Math.min(255, data[i+2]+w*depth*255);
        }
      }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = tex._shared = true;
    tex.name = road ? "asphalt-aggregate" : "automotive-finish";
    tex.needsUpdate = true;
    return finishes[key] = tex;
  }
  CBZ.carFinishMap = () => finishMap(false);

  // ---- wet asphalt (Technique 3: rain-reactive road material) --------
  // Dry/wet endpoints authored once; every road material this factory
  // hands out lerps its live .color between them and eases roughness/
  // metalness the same way, driven by CBZ.weather.intensity each frame.
  // Kept as plain objects (not THREE.Color instances) so this block has
  // zero cost when THREE.Color isn't needed yet (module-load time, no
  // renderer/weather present).
  const DRY_COL = 0x5b626c;   // matches CBZ.COL.ASPHALT_A's midtone
  const WET_COL = 0x24272c;   // darker, wet-slick asphalt
  const DRY_ROUGH = 0.92, WET_ROUGH = 0.4;   // wetter = shinier (lower roughness)
  const DRY_METAL = 0.02, WET_METAL = 0.12;   // a touch of metalness picks up envMap specular
  // Sky reflection strength. DRY 0.18 (plain-node model of r128's env BRDF,
  // driver's view N.V 0.1, day sky 0.75 vs sun+hemi diffuse on albedo 0.068):
  // 3 % of the diffuse on the 0.92 base, ~10 % in the polished wheel paths at
  // the asphalt shader's dry roughness floor 0.72: a broad sheen, not a
  // mirror. 0.35 was 5-19 % and, through the aggregate normals, read as
  // mottled blue gravel. WET 0.3: the sky a wet street gives back is drawn by
  // the weather's coat (systems/weather.js: the storm's own sky, in films and
  // puddles). This map is a clear day's: at 2.23, over what was left of the
  // stones' relief, every road in the rain was crumpled blue foil.
  const DRY_ENV = 0.18, WET_ENV = 0.3, DRY_RELIEF = 0.3;

  const roadMats = [];         // WeakRef<Material> — every material this factory produced
  const ASPH_WET = { value: 0 }; // shared wet factor for desktop Tier 3-4 puddle pooling
  let wetK = 0;                // smoothed 0..1 "how wet the road looks" (own damping — weather's own intensity already eases, this just avoids a second snap on top)
  let lastWetK = -1, lastRoadCount = -1, lastEnvReady = false;
  const _dryC = new THREE.Color(DRY_COL), _wetC = new THREE.Color(WET_COL), _roadC = new THREE.Color();

  // color: hex (defaults to the shared asphalt tone) — pass a checkerTex()
  // canvas map via opts.map for the textured look ground.js/world.js use.
  // Standard (not Lambert) ON PURPOSE: it's the only material type in this
  // codebase with roughness/metalness to animate (carfx.js already uses
  // MeshStandardMaterial for exactly this reason) — everything else here
  // stays Lambert so this is an additive option, not a swap of the default.
  function roadMat(opts) {
    opts = opts || {};
    const m = new THREE.MeshStandardMaterial({
      color: opts.color != null ? opts.color : DRY_COL,
      map: opts.map || null,
      roughness: DRY_ROUGH,
      metalness: DRY_METAL,
      envMap: CBZ.ENV || null, // carfx.js may not have built this yet; opportunistic only
      envMapIntensity: DRY_ENV,
    });
    // SURFACE DETAIL. The asphalt normal map is what turns the wet-road
    // specular from a mirror sheet into scattered highlights, and the
    // roughness map is what makes the dry road stop reading as poured rubber.
    // The caller may already own the albedo (city/world.js hands us its own
    // checkerTex) — in that case we take normal+roughness only and leave
    // .map alone. Tier 0 skips the canvas set and uses the small aggregate
    // tile only on city streets.
    if (opts.aggregate && CBZ.CONFIG.GFX_ROAD_DETAIL) {
      // The street kit has metre coordinates and its own lane wear shader.
      // A single packed sample replaces the old canvas normal/roughness pair.
      m._aggregateMap = CBZ.groundRelief ? true : finishMap(true);
      m.metalness = 0;
    } else if (CBZ.CONFIG.GFX_ROAD_DETAIL && CBZ.surfaceApply) {
      CBZ.surfaceApply(m, "asphalt", {
        color: false,                     // never fight the caller's albedo
        repeat: opts.detailRepeat != null ? opts.detailRepeat : 34,
        normalScale: opts.normalScale != null ? opts.normalScale : 0.4,
        roughness: DRY_ROUGH,
        metalness: DRY_METAL,
      });
      m._roadNormalScale = m.normalScale ? m.normalScale.x : 0;
      if (m.normalScale) m.normalScale.multiplyScalar(DRY_RELIEF);
    }
    m._roadWet = true;
    m._roadBase = new THREE.Color(opts.color != null ? opts.color : DRY_COL);
    roadMats.push(okWR ? new WeakRef(m) : m);
    return m;
  }

  // Runs late (after weather's own order-90 intensity update) so we react
  // to THIS frame's rain, not last frame's. Cheap: early-outs on settled dry
  // frames and compacts dead WeakRefs when iterating.
  CBZ.onAlways(92, function (dt) {
    if (!roadMats.length) return;
    const rainI = (CBZ.weather && typeof CBZ.weather.intensity === "number") ? CBZ.weather.intensity : 0;
    // ease our own wetness a beat behind rain intensity — puddles form/drain
    // over a couple seconds, they don't snap with every gust of rain.
    const rate = dt ? Math.min(1, dt * 0.6) : 0;
    wetK += (rainI - wetK) * rate;
    if (wetK < 0.002) wetK = 0;
    ASPH_WET.value = (!CBZ.isMobileDevice && (CBZ.qualityLevel || 0) >= 3) ? wetK : 0;
    const envReady = !!CBZ.ENV;
    if (wetK === 0 && lastWetK === 0 && roadMats.length === lastRoadCount && envReady === lastEnvReady) return;
    lastWetK = wetK;
    lastEnvReady = envReady;
    _roadC.copy(_dryC).lerp(_wetC, wetK);
    const rough = DRY_ROUGH + (WET_ROUGH - DRY_ROUGH) * wetK;
    const metal = DRY_METAL + (WET_METAL - DRY_METAL) * wetK;
    const k = _dryC.r > 0.001 ? (_roadC.r / _dryC.r) : 1;
    let w = 0;
    for (let i = 0; i < roadMats.length; i++) {
      const ref = roadMats[i];
      const m = (ref && typeof ref.deref === "function") ? ref.deref() : ref;
      if (!m) continue;
      roadMats[w++] = ref;
      // multiply the material's OWN base tint by the shared dry/wet ratio
      // instead of overwriting .color outright, so callers that pass a
      // custom `opts.color` (a different asphalt shade) still darken
      // proportionally rather than all converging on one grey.
      // (asphalt with a relief darkens in its own shader, by the number the rest of the street is wet by: world/ground_relief.js)
      const own = !!(CBZ.groundRelief && m._asphalt);
      m.color.copy(m._roadBase).multiplyScalar(own ? 1 : k);
      m.roughness = rough;
      m.metalness = m._aggregateMap ? 0 : metal; // a film of water is dielectric
      // Standing water FILLS the aggregate. A wet road is physically smoother
      // than a dry one, so the same normal map has to flatten as it soaks —
      // otherwise rain makes the asphalt look like hammered metal.
      if (m._roadNormalScale && m.normalScale) {
        // (dry it is less than half of it: under a low sun, looked at towards it, every stone of the relief threw a shadow and the
        //  street was a dried-up lake; in the rain the film of water has all but filled it)
        const ns = m._roadNormalScale * (DRY_RELIEF + (0.05 - DRY_RELIEF) * wetK);
        m.normalScale.set(ns, ns);
      }
      // A wet surface reflects the sky far harder than a dry one. (With a relief it is the water standing on it that does, and it
      // mirrors the sky there is: systems/weather.js cbzWater. This picture is of a clear day.)
      if ("envMapIntensity" in m) m.envMapIntensity = own ? DRY_ENV : DRY_ENV + wetK * (WET_ENV - DRY_ENV);
      if (!m.envMap && CBZ.ENV) { m.envMap = CBZ.ENV; m.needsUpdate = true; } // backfill if carfx's env built later
    }
    roadMats.length = w;
    lastRoadCount = w;
  });

  /* ============================================================
     CBZ.asphaltDetail(material, opts) — REAL ASPHALT, IN THE SHADER.

     A photo tile on a road is a diorama: the same 8 m of cracked jpg
     forever, every junction the same grey. Real asphalt is built at a
     dozen scales at once, and every one of them is procedural in world
     space here, so nothing repeats and nothing costs a texture:

       aggregate      dark bitumen with fine grain at 2-3 scales and the
                      odd exposed light stone (fades out with distance so
                      it never shimmers from the air)
       age            low-frequency mottle, 4-20 m
       patches        rectangular utility cuts (fresh, blacker, crisp
                      sealed seams) and big older overlay patches
       cracks         on streets (gutter > 0): one crack across half the road
                      every 25 m or so, some of them poured shut with tar, and
                      now and then a pipe trench cut across. On high tiers,
                      small patches of fatigue cracking (a hand's width a
                      cell) in the wheel paths
       lanes (opt)    dark wheel paths, the lane-centre oil-drip band and
                      longitudinal joint cracks on the lane lines
       gutter (opt)   a light, stained concrete gutter pan with its joints,
                      and the dirt band that water leaves beside it

     SIGNATURE (stable — highways.js calls it too):
       CBZ.asphaltDetail(material, {
         scale:       1     world-scale multiplier for every feature
         crackiness:  1     0 = no cracks, 2 = a neglected road
         patchiness:  1     0 = fresh deck, 2 = dug up constantly
         tone:        1     albedo multiplier on the dry base (~0.08 linear)
         origin:  {x,z}     subtracted before hashing (float precision; put
                            it near the middle of the surface)
         lanes: { laneW, lanesPerDir, median }
                            OPTIONAL. Turns on the lane-relative effects and
                            REQUIRES the geometry to carry a vec3 attribute
                            `asphaltLane` = (u, e, w):
                              u  signed lateral metres from the centreline
                              e  metres to the nearest kerb / road edge
                              w  weight of the lane effects: |w| 0..1 (fade
                                 it to 0 inside a junction box), 1..2 = where
                                 cars stand at a stop line (more oil). Its SIGN
                                 is the way the street runs: + along z, - along
                                 x; keep |w| at 0.5 where it runs neither way
                                 (what lies ACROSS a road then stays off it)
                            `median` (m) is subtracted from |u| in the shader;
                            pass 0 if u is already median-relative.
         gutter:      0     gutter-pan width in metres (needs `lanes`)
       })
     Works on MeshStandardMaterial (albedo + roughness) and
     MeshLambertMaterial (albedo). The material's own .color stays a
     MULTIPLIER on top — give it 0xffffff — so the wet-road driver above
     keeps darkening it exactly as before. Chains any existing
     onBeforeCompile and sets a stable customProgramCacheKey. Quality tier
     picks the grain/crack variant (tier 0 keeps patches, cracks, lanes and
     gutter; it drops the soft grain noise and the fatigue cracks, and keeps the
     single stones at a walker's feet).
     ============================================================ */
  const ASPH_FUNCS = [
    "#ifdef STANDARD",
    "#define ASPH_BASER roughness",
    "#else",
    "#define ASPH_BASER 0.88",
    "#endif",
    "varying vec3 vAsW;",
    "varying float vAsD;",
    "uniform float uAsphWet;",
    "#ifdef ASPH_AGGREGATE",
    "uniform sampler2D asAggregate;",
    "vec2 asSlope = vec2(0.0);",
    "#endif",
    "#ifdef ASPH_LANES",
    "varying vec3 vAsLane;",
    "#endif",
    // sine-free hashes (Dave Hoskins) — stable on mobile highp
    "float asHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }",
    "vec2 asHash2(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }",
    "float asSq(float x) { return x * x; }",
    "float asNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(asHash(i), asHash(i + vec2(1.0, 0.0)), u.x), mix(asHash(i + vec2(0.0, 1.0)), asHash(i + vec2(1.0, 1.0)), u.x), u.y); }",
    "#if ASPH_Q > 1",
    // distance to the nearest Voronoi edge (block cracking), in cell units
    "float asCellEdge(vec2 p) {",
    "  vec2 n = floor(p); vec2 f = fract(p); vec2 mr = vec2(0.0); vec2 mg = vec2(0.0); float md = 8.0;",
    "  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {",
    "    vec2 g = vec2(float(i), float(j)); vec2 r = g + asHash2(n + g) * 0.8 + 0.1 - f;",
    "    float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }",
    "  md = 8.0;",
    "  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {",
    "    vec2 g = mg + vec2(float(i), float(j)); vec2 r = g + asHash2(n + g) * 0.8 + 0.1 - f;",
    "    vec2 dd = r - mr; float d2 = dot(dd, dd); if (d2 > 0.00001) md = min(md, dot(0.5 * (mr + r), dd * inversesqrt(max(d2, 1e-6)))); }",
    "  return md; }",
    "#endif",
    // one rectangle per cell: x = inside, y = seam line, z = a per-patch hash; box = p from its middle, half its size
    "vec3 asPatch(vec2 p, vec2 cell, vec2 szA, vec2 szB, float prob, float salt, out vec4 box) {",
    "  vec2 c = floor(p / cell); float has = step(asHash(c + salt), prob);",
    "  vec2 sz = mix(szA, szB, asHash2(c + salt + 3.1));",
    "  vec2 ctr = (c + 0.5) * cell + (asHash2(c + salt + 7.7) - 0.5) * max(cell - sz, vec2(0.0));",
    "  box = vec4(p - ctr, 0.5 * sz);",
    "  vec2 d = abs(p - ctr) - 0.5 * sz; float m = max(d.x, d.y);",
    "  return vec3(has * step(m, 0.0), has * (1.0 - smoothstep(0.018, 0.05, abs(m))), asHash(c + salt + 1.3)); }",
    "vec3 asphaltSurface(out float rough) {",
    "  vec2 p = (vAsW.xz - ASPH_ORIGIN) / ASPH_SCALE;",
    "  float fine = 1.0 - smoothstep(16.0, 70.0, vAsD);",
    "  float mid = 1.0 - smoothstep(110.0, 480.0, vAsD);",
    // a crack narrower than a pixel is drawn at pixel width and dimmed in
    // proportion, so the network averages out instead of shimmering
    "  float wEff = max(0.011, vAsD * 0.0011); float wK = clamp(0.011 / wEff, 0.12, 1.0);",
    "  float t = 1.0; rough = 1.0; vec3 tint = vec3(1.0);",
    "  t *= 0.95 + 0.10 * asNoise(p / 21.0 + 3.7);",
    "  t *= 0.975 + 0.05 * asNoise(p / 4.3 + 9.1);",
    "#ifdef CBZ_GR",
    // THE GRAIN, three sizes between a stone and a stride, each gone as the pixel outgrows it. The stones themselves come last.
    "  vec3 gB = vec3(0.5, 0.0, 0.0), gC = gB; float gTar = 0.0, gDip = 0.0, gBare = 0.0;",
    "  if (grPl < 0.3) {",
    "    float sA = 1.0 - smoothstep(0.10, 0.30, grPl), sB = grSee(0.125), sC = grSee(0.03125), gA = grN3(grP * 2.0 + 3.0, 128.0).x;",
    "    if (sB > 0.0) gB = grN3(grP * 8.0 + 5.0, 512.0);",
    "    if (sC > 0.0) gC = grN3(grP * 32.0 + 9.0, 2048.0);",
    "    t *= 1.0 + 0.12 * sA * (gA - 0.5) + 0.26 * sB * (gB.x - 0.5) + 0.30 * sC * (gC.x - 0.5);",
    "    grLean += (gB.yz * (0.020 * sB) + gC.yz * (0.050 * sC)) * grNear;",
    "  }",
    "#elif defined(ASPH_AGGREGATE)",
    // One metre per repeat. Mipmaps integrate small stones at grazing
    // angles. The same tyre polish, tar, and puddles subdue relief below.
    "  vec2 aggDx = dFdx(p), aggDy = dFdy(p);",
    "  if (vAsD < 28.0) {",
    "    vec4 stone = textureGrad(asAggregate, p, aggDx, aggDy) - 0.5;",
    "    float detail = 1.0 - smoothstep(6.0, 28.0, vAsD);",
    "    t *= 1.0 + 0.59 * detail * stone.a;",
    "    rough += 0.36 * detail * stone.b;",
    "    asSlope = stone.rg * (0.32 * detail);",
    "  }",
    "#elif ASPH_Q > 0",
    "  if (fine > 0.001) {",
    "    t *= 1.0 + fine * ((asNoise(p * 7.0) - 0.5) * 0.30 + (asNoise(p * 23.0 + 5.0) - 0.5) * 0.24);",
    "#if ASPH_Q > 1",
    "    t *= 1.0 + fine * step(0.955, asHash(floor(p * 34.0))) * 0.3;",
    "#endif",
    "  }",
    "#else",
    // the phone's grain: one hash, only under your feet
    "  float nearK = 1.0 - smoothstep(4.0, 15.0, vAsD);",
    "  if (nearK > 0.001) t *= 1.0 + nearK * ((asHash(floor(p * 26.0)) - 0.5) * 0.22);",
    "#endif",
    // ---- patches: big old overlays, then the fresh utility cuts over them
    "  vec4 asBox;",
    "  vec3 pb = asPatch(p, vec2(41.0, 27.0), vec2(7.0, 4.0), vec2(19.0, 10.0), 0.30 * ASPH_PATCHY, 29.0, asBox);",
    "  vec3 pa = asPatch(p, vec2(13.0, 8.0), vec2(1.1, 0.8), vec2(4.6, 2.6), 0.34 * ASPH_PATCHY, 11.0, asBox);",
    "  float oldLight = step(0.55, pb.z);",
    "  t *= mix(1.0, mix(0.93, 1.07, oldLight), pb.x);",
    "  tint = mix(tint, vec3(1.03, 1.0, 0.95), pb.x * oldLight);",
    "  t *= mix(1.0, mix(0.70, 0.84, pa.z), pa.x);",
    "  tint = mix(tint, vec3(0.96, 0.98, 1.04), pa.x);",
    "  rough *= 1.0 - 0.10 * pa.x;",
    "#ifdef CBZ_GR",
    "  gDip = 0.03 * pa.x;",
    "#endif",
    "  float seam = max(pa.y, pb.y * 0.7) * mid;",
    "  t *= 1.0 - 0.40 * seam; rough *= 1.0 - 0.35 * seam;",
    "#ifdef CBZ_GR",
    // a cut that was filled has sunk since: its floor lies lower, and the side you look at stands up from it
    "  gTar = seam * 0.8;",
    "  if (grNear > 0.0 && pa.x > 0.5) {",
    "    vec4 pit = grPit(asBox.xy * ASPH_SCALE, asBox.zw * ASPH_SCALE, 0.009 * grNear);",
    "    vec2 rim = asBox.zw * ASPH_SCALE - abs(asBox.xy * ASPH_SCALE);",
    "    float side = pit.y * grNear;",
    "    t *= 1.0 - 0.25 * side; grLean = mix(grLean, pit.zw * 1.3, side); gTar = max(gTar * (1.0 - side), side * 0.9);",
    "    grAO *= 1.0 - 0.45 * grNear * exp(-min(rim.x, rim.y) / 0.012);",
    "  }",
    "#endif",
    // ---- cracks. OWNER (2026-09-30): "roads have fake curved lines going
    // through": never draw the contour of a noise field as a crack, it is a
    // closed loop. And never a net over the whole road: cells metres across
    // are dried mud. Asphalt cracks ACROSS the road and along the paving
    // joints (both below, they need the lanes), and where wheels have worn it
    // out into cells of a hand's width.
    "#if ASPH_Q > 1",
    "  float blk = 0.0;",
    "  float blkFade = 1.0 - smoothstep(14.0, 32.0, vAsD);",
    "  if (blkFade > 0.001) {",
    "    float bmask = smoothstep(0.74, 0.84, asNoise(p / 7.0 + 7.0)) * min(ASPH_CRACKY, 1.0) * (1.0 - pa.x);",
    "#ifdef ASPH_LANES",
    "    float bf = mod(max(abs(vAsLane.x) - ASPH_MEDIAN * 0.5, 0.0), ASPH_LANEW) / ASPH_LANEW;",
    "    bmask *= smoothstep(0.17, 0.09, abs(abs(bf - 0.5) - 0.23)) * min(abs(vAsLane.z), 1.0);",
    "#endif",
    "    if (bmask > 0.01) {",
    "      float bd = asCellEdge(p / 0.24) * 0.24;",
    "      float bw = max(0.004, vAsD * 0.0011);",
    "      blk = bmask * (1.0 - smoothstep(bw, bw * 1.8, bd)) * (0.004 / bw) * blkFade;",
    "    }",
    "  }",
    "#ifndef CBZ_GR",
    "  if (uAsphWet > 0.05 && mid > 0.001) {",
    "    float pudN = asNoise(p / 9.5 + 4.2) * 0.65 + asNoise(p / 3.1 + 11.7) * 0.35;",
    "    float pud = smoothstep(0.68 - 0.16 * uAsphWet, 0.78 - 0.14 * uAsphWet, pudN) * mid;",
    "    rough = mix(rough, 0.08, pud * uAsphWet * 0.85);",
    "    t *= 1.0 - 0.18 * pud * uAsphWet;",
    "  }",
    "#endif",
    "#else",
    "  float blk = 0.0;",
    "#endif",
    "  float crack = blk * mid;",
    "  t *= 1.0 - 0.55 * crack; rough *= 1.0 - 0.15 * crack;",
    "#ifdef ASPH_LANES",
    "  float au = abs(vAsLane.x) - ASPH_MEDIAN * 0.5;",
    "  float lwA = abs(vAsLane.z);",
    "  float lw = min(lwA, 1.0);",
    "  float idle = clamp(lwA - 1.0, 0.0, 1.0);",
    "  float inL = step(0.0, au) * step(au, ASPH_LANEW * ASPH_NLANES) * lw;",
    "  float f = mod(max(au, 0.0), ASPH_LANEW);",
    "  float wp = exp(-asSq((f - ASPH_LANEW * 0.27) / 0.34)) + exp(-asSq((f - ASPH_LANEW * 0.73) / 0.34));",
    "  float pol = wp * inL * (0.55 + 0.45 * asNoise(p / 30.0 + 2.0));",
    // tyres leave rubber and close the surface: a wheel path is darker and smoother
    "  t *= 1.0 - (0.13 + 0.05 * idle) * pol; rough *= 1.0 - 0.30 * pol;",
    "  float oilB = exp(-asSq((f - ASPH_LANEW * 0.5) / 0.42)) * inL;",
    "  float drip = oilB * (0.5 * smoothstep(0.35, 0.8, asNoise(p * 1.7 + 13.0)) + 0.5 * fine * step(0.82, asHash(floor(p * 3.0 + 0.5))));",
    // where cars stand at the lights the drips have run together
    "  drip = min(drip * (1.0 + 0.6 * idle) + oilB * idle * (0.25 + 0.45 * asNoise(p * vec2(0.8) + 17.0)), 1.5);",
    "  t *= 1.0 - 0.24 * drip; rough *= 1.0 - 0.32 * drip; tint = mix(tint, vec3(0.94, 0.96, 1.03), drip * 0.5);",
    // longitudinal joint cracks where the paver's passes met (lane lines):
    // straight, wandering at most 2 cm over ~4 m, broken into runs; some runs
    // routed and sealed (a 4-7 cm band of glossy black crack filler)
    "  float ja = max(au, 0.0) + (asNoise(p * 0.25 + 3.0) - 0.5) * 0.04;",
    "  float jd = abs(ja - ASPH_LANEW * floor(ja / ASPH_LANEW + 0.5));",
    "  float jmask = lw * ASPH_CRACKY * smoothstep(0.38, 0.6, asNoise(p / 7.0 + 71.0));",
    "  float jc = jmask * (1.0 - smoothstep(wEff, wEff * 1.8, jd)) * wK * mid;",
    "#ifdef CBZ_GR",
    // the open joint is a groove as wide as a finger, seen down to where the sight meets its far side
    "  vec2 gU = grRun(dFdx(vAsLane.x), dFdy(vAsLane.x)) * (vAsLane.x < 0.0 ? -1.0 : 1.0);",
    "  float jOpen = jmask * mid * grNear;",
    "  if (jOpen > 0.001) {",
    "    float jw = 0.0045 + 0.005 * gB.x; vec3 cj = grCut(ja - ASPH_LANEW * floor(ja / ASPH_LANEW + 0.5), gU, jw, 0.014);",
    "    float jSeal = 1.0 - smoothstep(0.52, 0.60, asNoise(p / 17.0 + 5.0)) * min(lw * ASPH_CRACKY, 1.0);",
    "    jc *= 1.0 - grNear; t *= 1.0 - 0.62 * cj.x * jOpen * jSeal; grSink(cj, gU, jw, jOpen * jSeal); gBare = max(gBare, cj.x * jOpen * jSeal);",
    "  }",
    "#endif",
    "  float seal = lw * ASPH_CRACKY * smoothstep(0.52, 0.60, asNoise(p / 17.0 + 5.0));",
    "  float tar = seal * (1.0 - smoothstep(0.035, 0.07, jd)) * mid;",
    "  t *= 1.0 - 0.5 * jc * (1.0 - seal) - 0.3 * tar; rough *= 1.0 - 0.4 * tar;",
    "#ifdef CBZ_GR",
    "  gTar = max(gTar, tar); gDip = max(gDip, 0.055 * pol);",
    "#endif",
    "  float ke = vAsLane.y;",
    "#if ASPH_GUTTER > 0",
    "  float gw = ASPH_GUTTERW;",
    "  float pan = 1.0 - step(gw, ke);",
    // ACROSS THE ROAD: an 11 m cell of each half holds one thing or nothing:
    // an open crack, one poured shut with tar, or a trench dug for a pipe
    "  float ax = smoothstep(0.55, 0.95, lwA);",
    "  if (ax > 0.001 && mid > 0.001) {",
    "    bool alongZ = vAsLane.z > 0.0;",
    "    float sA = (alongZ ? p.y : p.x) / 11.0, sK = floor(sA);",
    "    float line = floor(((alongZ ? p.x : p.y) - vAsLane.x + 13.37) / 40.0);",
    "    vec2 r2 = asHash2(vec2(sK + 0.5, line * 3.0 + (vAsLane.x < 0.0 ? 0.25 : 1.75) + (alongZ ? 91.0 : 0.0)));",
    "    float kind = r2.y / max(min(ASPH_CRACKY, 1.0), 0.01);",
    "    if (kind < 0.50) {",
    "      float sD = (sA - sK - 0.25 - 0.5 * r2.x) * 11.0;",
    "      if (kind < 0.40) {",
    "        float wob = (asNoise(vec2(vAsLane.x * 0.7, sK * 7.0 + 0.5)) - 0.5) * 0.55 + (asNoise(vec2(vAsLane.x * 4.0, sK * 5.0 + 0.5)) - 0.5) * 0.10;",
    "        float tarX = step(0.20, kind);",
    "        float hw = mix(0.005, 0.030, tarX), hE = max(hw, vAsD * 0.0011);",
    "        float reach = 1.0 - smoothstep(-0.4, 0.4, abs(vAsLane.x) - 2.5 - 9.0 * fract(r2.x * 7.0));",
    "        float cx = (1.0 - smoothstep(hE * 0.8, hE * 1.7, abs(sD - wob))) * min(1.0, hw / hE + 0.10) * reach * ax * mid * (1.0 - pa.x);",
    "#ifdef CBZ_GR",
    "        float cOpen = (1.0 - tarX) * reach * ax * mid * (1.0 - pa.x) * grNear; gTar = max(gTar, tarX * cx);",
    "        if (cOpen > 0.001) {",
    "          vec2 gs = alongZ ? vec2(0.0, 1.0) : vec2(1.0, 0.0); float cw = 0.004 + 0.007 * gB.x; vec3 cc = grCut(sD - wob, gs, cw, 0.016);",
    "          cx *= 1.0 - cOpen; t *= 1.0 - 0.62 * cc.x * cOpen; grSink(cc, gs, cw, cOpen); gBare = max(gBare, cc.x * cOpen);",
    "        }",
    "#endif",
    "        t *= 1.0 - mix(0.55, 0.42, tarX) * cx; rough *= 1.0 - 0.40 * tarX * cx;",
    "      } else {",
    "        float tw = abs(sD) - 0.40;",
    "        t *= 1.0 - 0.20 * step(tw, 0.0) * ax;",
    "        t *= 1.0 - 0.32 * (1.0 - smoothstep(0.018, 0.05 + vAsD * 0.0011, abs(tw))) * ax * mid;",
    "      }",
    "    }",
    "  }",
    // water leaves a dirt band on the asphalt beside the pan
    "  float grime = (1.0 - smoothstep(0.0, 1.2, ke - gw)) * (1.0 - pan);",
    "  t *= 1.0 - 0.24 * grime * (0.55 + 0.45 * asNoise(p * 0.9 + 8.0));",
    "#endif",
    "#endif",
    "#ifdef CBZ_GR",
    /* THE STONES STAND IN THE BINDER: 20 mm a cell, their tops the surface a tyre rolls on and the black between them up to 5 mm
       down. Where wheels run they are worn flat and polished, in tar there are none. */
    "  float gK = 1.0 - gTar;",
    "#if defined(ASPH_LANES) && ASPH_GUTTER > 0",
    "  gK *= 1.0 - pan;",
    "#endif",
    "#ifdef ASPH_LANES",
    "  float gPol = min(pol, 1.0);",
    "#else",
    "  float gPol = 0.35; gDip += 0.02;",
    "#endif",
    "  float gLow, gWho; gK *= 1.0 - gBare;",
    "  t *= grBed(0.0208333, 0.0050 * (1.0 - 0.45 * gPol), gK, 0.92, 0.90, gLow, gWho);",
    "  float gS = grSee(0.0208333) * grNear * gK;",
    // each stone its own shine: the worn ones catch the light, the tar is glossy when it is clean
    "  float gR = ASPH_BASER * max(rough, 1.0 - 0.22);",
    "  grRg = mix(gR, gR * mix(0.84 + 0.24 * gWho - 0.10 * gPol, 0.98, smoothstep(0.35, 0.75, gLow)), gS);",
    "  grRg = mix(grRg, 0.74, 0.8 * gTar * grNear);",
    // (the water runs to the kerb and stands there, longest and deepest)
    "#if defined(ASPH_LANES) && ASPH_GUTTER > 0",
    "  gDip += 0.17 * lw * (1.0 - smoothstep(0.35 * gw, gw + 0.20, ke));",
    "#endif",
    "  float gWet = grRain(mix(0.5, gLow, gS), gS, gDip, 0.30, 0.66); t *= gWet;",
    "#endif",
    "  vec3 col = vec3(0.068, 0.067, 0.066) * ASPH_TONE * t * tint;",
    "#if defined(ASPH_LANES) && ASPH_GUTTER > 0",
    "  vec3 panCol = vec3(0.215, 0.208, 0.196) * (0.84 + 0.22 * asNoise(p * 0.8 + 21.0));",
    // rust and leaf stains that came down with the water
    "  panCol *= mix(vec3(1.0), vec3(0.70, 0.64, 0.56), 0.75 * smoothstep(0.56, 0.80, asNoise(p * 0.37 + 4.0)));",
    "  panCol *= 1.0 + fine * (asNoise(p * 16.0) - 0.5) * 0.22;",
    "  panCol *= 1.0 - 0.38 * (1.0 - smoothstep(0.0, 0.16, ke)) * (0.6 + 0.4 * asNoise(p * 1.3));",   // silt at the kerb root
    // transverse pan joints every 3 m (x+z runs along either street axis)
    "  float pjd = abs(fract((vAsW.x + vAsW.z) / 3.0 + 0.5) - 0.5) * 3.0;",
    "  float lip = 1.0 - smoothstep(0.008, 0.024, abs(ke - gw));",               // the pan / asphalt joint
    "#ifdef CBZ_GR",
    "  float pNear = grNear * step(abs(ke - gw), gw + 0.05);",
    "  if (pNear > 0.0) {",
    "    vec2 gs = vAsLane.z > 0.0 ? vec2(0.0, 1.0) : vec2(1.0, 0.0), gk = grRun(dFdx(ke), dFdy(ke));",
    "    vec3 cp = grCut((fract((vAsW.x + vAsW.z) / 3.0 + 0.5) - 0.5) * 3.0, gs, 0.0055, 0.016), cl = grCut(ke - gw, gk, 0.0065, 0.014);",
    "    panCol *= (1.0 - 0.62 * cp.x * pNear) * grCast(pan * pNear); grSink(cp, gs, 0.0055, pan * pNear); grSink(cl, gk, 0.0065, pNear);",
    "    pjd = mix(pjd, 1.0, pNear); lip = mix(lip, 1.25 * cl.x, pNear);",
    "  }",
    "#endif",
    "  panCol *= 1.0 - 0.35 * (1.0 - smoothstep(0.008, 0.022, pjd)) * mid;",
    "#ifdef CBZ_GR",
    "  panCol *= 1.0 - 0.45 * uGrWet;",
    "#endif",
    "  col = mix(col, panCol, pan);",
    "  col *= 1.0 - 0.45 * lip * mid;",
    "  rough = mix(rough, 1.0, pan);",
    "#ifdef CBZ_GR",
    "  grRg = mix(grRg, max(ASPH_BASER, 0.35), pan * (1.0 - uGrWet * max(grPud, 0.0)));",
    "#endif",
    "#ifdef ASPH_AGGREGATE",
    "  asSlope *= 1.0 - 0.85 * pan;",
    "#endif",
    "#endif",
    "  return col; }",
  ].join("\n");

  const asphaltMats = [];
  function asphaltQ(level) {
    const q = level == null ? (CBZ.qualityLevel != null ? CBZ.qualityLevel : 2) : level;
    return q <= 0 ? 0 : (q <= 2 ? 1 : 2);
  }
  function glslF(v) { const s = String(+v); return /[.e]/.test(s) ? s : s + ".0"; }

  function asphaltDetail(material, opts) {
    if (!material || material._asphalt) return material;
    opts = opts || {};
    const lanes = opts.lanes || null;
    const o = {
      scale: opts.scale != null ? +opts.scale : 1,
      crack: opts.crackiness != null ? +opts.crackiness : 1,
      patch: opts.patchiness != null ? +opts.patchiness : 1,
      tone: opts.tone != null ? +opts.tone : 1,
      ox: opts.origin ? +opts.origin.x || 0 : 0,
      oz: opts.origin ? +opts.origin.z || 0 : 0,
      laneW: lanes && lanes.laneW != null ? +lanes.laneW : 3.6,
      nLanes: lanes && lanes.lanesPerDir != null ? +lanes.lanesPerDir : 2,
      median: lanes && lanes.median != null ? +lanes.median : 0,
      gutter: lanes && opts.gutter ? +opts.gutter : 0,
    };
    const GR = CBZ.groundRelief, aggregate = GR ? null : material._aggregateMap;      // (with relief the stones are worked out, and no picture of them is read)
    material._asphalt = o;
    material._asphaltQ = asphaltQ();
    function defines() {
      const d = [
        "#define ASPH_Q " + material._asphaltQ,
        "#define ASPH_SCALE " + glslF(o.scale),
        "#define ASPH_CRACKY " + glslF(o.crack),
        "#define ASPH_PATCHY " + glslF(o.patch),
        "#define ASPH_TONE " + glslF(o.tone),
        "#define ASPH_ORIGIN vec2(" + glslF(o.ox) + ", " + glslF(o.oz) + ")",
        "#define ASPH_GUTTER " + (o.gutter > 0 ? 1 : 0),
        "#define ASPH_GUTTERW " + glslF(o.gutter),
      ];
      if (aggregate) d.push("#define ASPH_AGGREGATE 1");
      if (lanes) {
        d.push("#define ASPH_LANES 1", "#define ASPH_LANEW " + glslF(o.laneW),
          "#define ASPH_NLANES " + glslF(o.nLanes), "#define ASPH_MEDIAN " + glslF(o.median));
      }
      return d.join("\n") + "\n";
    }
    const prev = material.onBeforeCompile;
    material.onBeforeCompile = function (sh, renderer) {
      if (prev) prev.call(this, sh, renderer);
      sh.uniforms.uAsphWet = ASPH_WET;
      const D = defines();
      sh.vertexShader = D + sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAsW;\nvarying float vAsD;\n" +
          "#ifdef ASPH_LANES\nattribute vec3 asphaltLane;\nvarying vec3 vAsLane;\n#endif")
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 asWp = vec4(transformed, 1.0);\n" +
          "#ifdef USE_INSTANCING\n  asWp = instanceMatrix * asWp;\n#endif\n" +
          "  asWp = modelMatrix * asWp; vAsW = asWp.xyz; vAsD = -mvPosition.z; }\n" +
          "#ifdef ASPH_LANES\nvAsLane = asphaltLane;\n#endif");
      let fs = D + sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + ASPH_FUNCS)
        .replace("#include <color_fragment>", "#include <color_fragment>\nfloat asRough = 1.0;\n" + (GR ? "GR_BEGIN\ngrShine = 1.0 - smoothstep(25.0, 60.0, grDist);\n" : "") + "diffuseColor.rgb *= asphaltSurface(asRough);");
      if (fs.indexOf("#include <roughnessmap_fragment>") >= 0) {
        fs = fs.replace("#include <roughnessmap_fragment>",
          // DRY ASPHALT IS NEVER A MIRROR. asRough (polish, tar, oil, seams)
          // multiplies down to ~0.3 where they overlap: on the dry 0.92 road
          // that was a GGX lobe 2-4 deg wide at 400-1800x the diffuse (a low
          // sun or a lamp as a streak in every wheel path, plain-node model
          // of r128's BRDF_Specular_GGX at a 5 deg driver's view). The floor
          // roughness - 0.20 keeps the dry lobe >= 0.72: ~8 deg wide, 68x,
          // the broad glare real dry asphalt has. Wet puddles drop the floor
          // smoothly down to 0.05 so rain puddles pool realistically on Tiers 3-4.
          "#include <roughnessmap_fragment>\nroughnessFactor = clamp(max(roughnessFactor * asRough, roughnessFactor - mix(0.20, 0.27, uAsphWet)), 0.04, 1.0);" +
          // (near, every stone its own; in the rain the puddles further out too)
          (GR ? "\nroughnessFactor = grRg = mix(roughnessFactor, grRg, max(grNear, uGrWet * (1.0 - smoothstep(40.0, 90.0, grDist))));" : ""));
        if (GR) fs = fs.replace("#include <lights_physical_fragment>", "roughnessFactor = grRg;\n#include <lights_physical_fragment>");
      }
      if (aggregate) {
        sh.uniforms.asAggregate = { value: aggregate };
        fs = fs.replace("#include <normal_fragment_maps>",
          "#include <normal_fragment_maps>\n" +
          "if (vAsD < 28.0) {\n" +
          "  float asRelief = smoothstep(0.28, 0.94, roughness) * min(asRough, 1.0);\n" +
          "  normal = normalize(normal + mat3(viewMatrix) * vec3(asSlope.x, 0.0, asSlope.y) * asRelief);\n}");
      }
      // AND IT DOES NOT MIRROR A LOW SUN EITHER. Seen flat, every surface of the light model becomes a full mirror (F90 = 1): the
      // sunlit half of a street was white. The stones of a dry road stand in one another's shade at that angle; three tenths of
      // it is the glare a real one has. (`roughness`: the material's own, 0.92 dry and 0.4 in the rain, on every device.)
      fs = fs.replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.specularF90 *= mix(1.0, 0.3, smoothstep(0.4, 0.85, roughness));");
      sh.fragmentShader = fs;
      if (GR) GR.dress(sh, ["stones", "cast"]);
    };
    const prevKey = material.customProgramCacheKey;
    material.customProgramCacheKey = function () {
      const base = prevKey ? prevKey.call(this) : "";
      return base + (GR ? "|asph" + GR.key + ":" : aggregate ? "|aggregate:" : "|asph2:") + material._asphaltQ + ":" + [o.scale, o.crack, o.patch, o.tone, o.ox, o.oz,
        lanes ? 1 : 0, o.laneW, o.nLanes, o.median, o.gutter].join(",");
    };
    material.needsUpdate = true;
    asphaltMats.push(okWR ? new WeakRef(material) : material);
    return material;
  }
  let asphaltNow = null;
  const setAsphalt = function (q) {
    for (let i = 0; i < asphaltMats.length; i++) {
      const ref = asphaltMats[i], m = (ref && typeof ref.deref === "function") ? ref.deref() : ref;
      if (m && m._asphaltQ !== q) { m._asphaltQ = q; m.needsUpdate = true; }
    }
  };
  onQuality(function (level) {
    const q = asphaltQ(level);
    let w = 0;
    for (let i = 0; i < asphaltMats.length; i++) {
      const ref = asphaltMats[i];
      const m = (ref && typeof ref.deref === "function") ? ref.deref() : ref;
      if (!m) continue;
      asphaltMats[w++] = ref;
    }
    asphaltMats.length = w;
    /* (in play a road is not re-dressed before its new program is linked: until then it
       would be left out of the picture, core/fxwarm.js shaderSwitchWith) */
    if (q === asphaltNow) return;
    const was = asphaltNow; asphaltNow = q;
    if (CBZ.shaderSwitchWith && CBZ.game && CBZ.game.state === "playing") CBZ.shaderSwitchWith(q, was, setAsphalt); else setAsphalt(q);
  });
  CBZ.asphaltDetail = asphaltDetail;

  /* CBZ.roadPaintWear(material, opts) — traffic paint that has been driven
     on. Multiplies the paint colour down in world-space patches (paint
     wears in blotches, worst where tyres cross it) and lets the asphalt
     grain read through at street level. Cheap: two value-noise taps.
     opts.amount (0..1, default 1). Same chaining/cache-key contract as
     asphaltDetail; for any Lambert/Standard/Basic paint material. */
  function roadPaintWear(material, opts) {
    if (!material || material._paintWear) return material;
    const amt = opts && opts.amount != null ? +opts.amount : 1;
    material._paintWear = amt;
    const prev = material.onBeforeCompile;
    material.onBeforeCompile = function (sh, renderer) {
      if (prev) prev.call(this, sh, renderer);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPwW;\nvarying float vPwD;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 pwW = vec4(transformed, 1.0);\n" +
          "#ifdef USE_INSTANCING\n  pwW = instanceMatrix * pwW;\n#endif\n" +
          "  pwW = modelMatrix * pwW; vPwW = pwW.xyz; vPwD = -mvPosition.z; }");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vPwW;\nvarying float vPwD;\n" +
          "float pwHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }\n" +
          "float pwNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);\n" +
          "  return mix(mix(pwHash(i), pwHash(i + vec2(1.0, 0.0)), u.x), mix(pwHash(i + vec2(0.0, 1.0)), pwHash(i + vec2(1.0, 1.0)), u.x), u.y); }")
        .replace("#include <color_fragment>", "#include <color_fragment>\n{\n" +
          "  vec2 pwp = vPwW.xz;\n" +
          "  float fineK = 1.0 - smoothstep(20.0, 80.0, vPwD);\n" +
          "  float w = pwNoise(pwp * 0.32 + 7.0) * 0.7 + pwNoise(pwp * 1.4 + 3.0) * 0.3;\n" +
          "  float worn = smoothstep(0.62, 0.95, w) * 0.55 * " + glslF(amt) + ";\n" +
          "  float fine = 1.0 - fineK * 0.06 * pwNoise(pwp * 9.0);\n" +
          "  diffuseColor.rgb *= mix(1.0, 0.45, worn) * fine;\n}");
    };
    const prevKey = material.customProgramCacheKey;
    material.customProgramCacheKey = function () {
      return (prevKey ? prevKey.call(this) : "") + "|pwear:" + amt;
    };
    material.needsUpdate = true;
    return material;
  }
  CBZ.roadPaintWear = roadPaintWear;

  // ============================================================
  //  CBZ.glass(opts) — THE ONE GLASS.
  //
  //  OWNER, on seeing the game: "our OG glass buildings that populate the
  //  whole map are amazing and the glass is perfectly see-thru and behaves
  //  like glass — the cockpit has some glass but it's not good at all."
  //
  //  He is right, and the reason is not that cockpit glass was tuned badly.
  //  It is that there was no such thing as "the game's glass". There was a
  //  private `glassMat()` closure inside city/buildings.js that nobody else
  //  could reach, and then every other surface that needed to be see-through
  //  guessed its own recipe from scratch:
  //     buildings.js  0xbfe9f7 + emissive 0x3f8aa6 @0.5, opacity 0.60  <- the good one
  //     island_airport  flat grey 0x66717d, no emissive, opacity 0.52  <- murky
  //     cockpit_shapes  glassMats: []  — literally "no glass here by design"
  //  Three surfaces that are all glass, three unrelated answers, and only the
  //  one nobody could import looked right.
  //
  //  THE CHARACTER, and why it works: a cool blue-white tint with an EMISSIVE
  //  LIFT under it. The emissive is what makes it read as glass rather than as
  //  a translucent plastic sheet — real glass never goes fully dark, because
  //  it is always bouncing some sky back at you. Opacity 0.6 is see-through
  //  enough to read the world behind it while still catching a highlight.
  //  That is the whole trick, and it is now available to anything with a
  //  window in it.
  //
  //  Pooled per (tint, opacity, side, lift) so a thousand windows across the
  //  map stay ONE material and ONE draw-call bucket — the same discipline
  //  cmat() enforces. Callers must never mutate the returned material; ask for
  //  a different variant instead.
  //
  //    CBZ.glass()                                 the building curtain wall
  //    CBZ.glass({ opacity: 0.34 })                a windscreen you fly through
  //    CBZ.glass({ tint: 0x9fdcf2, side: 2 })      cabin windows, seen both ways
  // ============================================================
  const GLASS_TINT = 0xbfe9f7;     // buildings.js's exact cool blue
  const GLASS_LIFT = 0x3f8aa6;     // and its exact emissive underlight
  const glassCache = new Map();
  let glassCalls = 0;              // adoption counter — see CBZ.glassPool()
  function makeGlassTwin(lam, tint, lift, ei, op, side, dw, fog) {
    const std = new THREE.MeshStandardMaterial({
      color: tint, emissive: lift, emissiveIntensity: ei,
      transparent: true, opacity: op, side: side, depthWrite: dw, fog: fog,
      roughness: 0.08, metalness: 0.12,
      envMap: CBZ.ENV || null, envMapIntensity: 0.95,
    });
    std._shared = true;
    std._cbzGlass = true;
    std._cbzPbr = true;
    std._cbzTwin = lam;
    lam._cbzTwin = std;
    lam._cbzPbr = false;
    pbrTwins.push(std);
    return std;
  }
  function glass(opts) {
    opts = opts || {};
    glassCalls++;
    const tint = opts.tint != null ? (opts.tint | 0) : GLASS_TINT;
    // `lift` is this factory's word for the underlight; `emissive` is the word
    // every OTHER factory here uses (mat/cmat/pbrMat all take opts.emissive),
    // and it is what ~15 vehicle call sites already type. Accepting it as an
    // alias is what let world/carfx.js hand a caller's own tuning straight
    // through instead of dropping it on the floor. `lift` still wins if both
    // are given, so no existing call site changes behaviour.
    const lift = opts.lift != null ? (opts.lift | 0)
      : (opts.emissive != null ? (opts.emissive | 0) : GLASS_LIFT);
    const ei = opts.ei != null ? +opts.ei : 0.5;
    const op = opts.opacity != null ? +opts.opacity : 0.6;
    // FrontSide(0) by default; pass side: THREE.DoubleSide for a pane you can
    // be on either side of (a cabin window, a canopy you sit inside).
    const side = opts.side != null ? (opts.side | 0) : THREE.FrontSide;
    // depthWrite defaults FALSE for double-sided panes: a canopy that writes
    // depth sorts against the instrument panel behind it and punches a hole in
    // its own cockpit. Single-sided building glass keeps writing, as it always
    // has, so the city is byte-identical.
    const dw = opts.depthWrite != null ? !!opts.depthWrite : (side === THREE.FrontSide);
    // fog:false for panes rendered in a separate fog-free pass (the cockpit
    // interior scene). A fogged windscreen inside a fog-free cockpit turns
    // milky at range and reads as frosted glass.
    const fog = opts.fog !== false;
    const k = tint + "|" + lift + "|" + ei + "|" + op + "|" + side + "|" + (dw ? 1 : 0) + "|" + (fog ? 1 : 0);
    let m = glassCache.get(k);
    if (!m) {
      m = new THREE.MeshLambertMaterial({
        color: tint, emissive: lift, emissiveIntensity: ei,
        transparent: true, opacity: op, side: side, depthWrite: dw, fog: fog,
      });
      m._shared = true;
      m._cbzGlass = true;      // colliders/LOS already test material.transparent
      if (!CBZ.isMobileDevice) makeGlassTwin(m, tint, lift, ei, op, side, dw, fog);
      glassCache.set(k, m);
    }
    if (!CBZ.isMobileDevice && pbrWanted()) return m._cbzTwin || makeGlassTwin(m, tint, lift, ei, op, side, dw, fog);
    return m;
  }
  CBZ.glass = glass;
  CBZ.GLASS_TINT = GLASS_TINT;
  CBZ.GLASS_LIFT = GLASS_LIFT;
  // Live census of THE ONE GLASS, for CBZ.glassAudit() (world/carfx.js).
  // `variants` is how many DISTINCT panes the pool holds (a curtain wall, a
  // cockpit pane, a terminal window and a canopy are four different asks off
  // one recipe); `calls` is how often anything in the game asked for glass at
  // all. Both are the adoption signal: a variant count of 1 means only
  // buildings.js ever found this, which is where it started.
  CBZ.glassPool = function () {
    const mats = [];
    glassCache.forEach(function (m) { mats.push(m); });
    return { mats: mats, variants: mats.length, calls: glassCalls };
  };

  CBZ.mat = mat;
  CBZ.cmat = cmat;
  CBZ.pbrMat = pbrMat;
  CBZ.boxGeom = boxGeom;
  CBZ.addBox = addBox;
  CBZ.checkerTex = checkerTex;
  CBZ.concreteTex = concreteTex;
  CBZ.roadMat = roadMat;
})();
