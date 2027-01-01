/* ============================================================
   world/ground_relief.js — THE GROUND HAS A DEPTH AND A SHINE.

   What every ground shader shares (asphalt, footway, lots, open land, sand, snow, a town's painted streets): stones and joints
   with real relief, seen by parallax; a highlight that keeps its energy; water that fills the low places first. No picture, no
   draw call, no program more: the text goes into the programs the grounds have anyway.

     const GR = CBZ.groundRelief;              undefined with CONFIG.GROUND_RELIEF = false: every ground keeps its flat look
     GR.dress(sh, ["stones", ...])             in an onBeforeCompile: uniforms, declarations, light. Then in <color_fragment>:
       GR_BEGIN                                once, before anything below (a second time costs nothing)
       grBed / grSoil / grCut / grPit / ...    each returns a tone of mean 1 and adds to grLean, grAO, grRg
       grRain(...)                             last, at every distance: wet, puddles (the coat leaves its own out where this was called)
     GR.key                                    goes into the program's cache key

   DOWN FROM THE SURFACE, NEVER UP. The drawn surface is the one feet, tyres, paint and blood lie on: a stone's top is that
   surface and everything else lies under it. So nothing floats, and nothing sinks in.

   WHERE A POINT IS. Country coordinates run to +-8 km, where a 32-bit float steps by half a millimetre and its derivative is
   noise. So a point is measured from the camera (the view position, turned into the world's axes), and only then set on a
   lattice that repeats every 64 m. Every cell goes into 64 m a whole number of times, so the repeat has no seam.

   EVERY STEP IS A FADE. grSee(size) is how much of a pattern of that size this pixel can still show: one below a third of a
   cell per pixel, zero above one and two fifths, measured on the pixel's own long side
   (and a little of its short one: along a flat sight a stone is still wide when it is no longer long). Depth, lean, shade and tone all go with it, and
   what the lean loses goes into the roughness (grVr), so a far road has the shine of its stones and not their sparkle. Past
   NEAR metres there is no relief at all and the ground is the one it was before.

   Sources: Tatarchuk, Parallax Occlusion Mapping, SI3D 2006 (the march, the fade between levels); Renaldas Zioma, Optimizing
   PBR for Mobile, SIGGRAPH 2015 (visibility and Fresnel in one division); Tokuyoshi and Kaplanyan, JCGT 2021 (lost slopes
   become roughness); Lagarde, Water drop 2b and 3b, 2013 (water against a height field, what soaks darkens).
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE || !THREE.Vector3) return;
  if (CBZ.CONFIG && CBZ.CONFIG.GROUND_RELIEF == null) CBZ.CONFIG.GROUND_RELIEF = true;
  if (CBZ.CONFIG && CBZ.CONFIG.GROUND_RELIEF === false) return;

  const NEAR = [8.5, 15];                                   // metres: whole relief, no relief
  const WET = { value: 0 };                                 // systems/weather.js writes it: the coat and the grounds are wet by one number
  const ZERO = { value: new THREE.Vector3() };
  /* where water stands: how high the field of broad dips must go for it in full rain (half of all ground lies over 0.50, a fifth over
     0.62, a twelfth over 0.70), how much higher while it is only damp, and over what span a hollow fills; far: how much that span is
     widened where a pixel holds many hollows, so that their share of the ground is left. The field is a picture of tile metres
     (field: systems/weather.js makes it when it first rains, and sets at, the level of this minute). The coat reads the same. */
  const WATER = { level: 0.67, dry: 0.14, band: 0.08, far: 0.278, tile: 80, field: { value: null }, at: { value: 1.3 } };

  const CORE = `
#define CBZ_GR 1
uniform float uGrWet;
uniform vec3 uGrShift;
uniform sampler2D uCbzField;
uniform float uCbzLevel;
vec3 grR = vec3(0.0), grV = vec3(0.0, 1.0, 0.0);
vec2 grP = vec2(0.0), grAx = vec2(0.0), grAy = vec2(0.0), grRay = vec2(0.0), grLean = vec2(0.0);
float grDist = 0.0, grPl = 1.0, grNear = 0.0, grFar = 0.0;
float grAO = 1.0, grRg = 0.9, grF = 0.04, grVr = 0.0, grVs = 0.0, grPud = -1.0, grFld = 0.0, grShine = 0.0, grE = 0.0, grLow = 0.5, grFlat = 1.0;
vec3 grTop = vec3(0.0, 1.0, 0.0);
// (three declares no vNormal under FLAT_SHADED, which it also sets by itself for a shape without normals: there it is the face's own)
#ifdef FLAT_SHADED
#define GR_BEGIN if (grDist <= 0.0) grBegin(vViewPosition, cross(dFdx(vViewPosition), dFdy(vViewPosition)) * mat3(viewMatrix));
#else
#define GR_BEGIN if (grDist <= 0.0) grBegin(vViewPosition, vNormal * mat3(viewMatrix));
#endif
void grBegin(vec3 vp, vec3 n) {
  mat3 toWorld = mat3(viewMatrix);
  grR = -vp * toWorld;
  grDist = max(length(grR), 0.01);
  grV = -grR / grDist;
  vec3 ax = dFdx(vp), ay = dFdy(vp);
  grAx = -(ax * toWorld).xz; grAy = -(ay * toWorld).xz;
  float la = length(ax), lb = length(ay), lo = max(min(la, lb), 1e-5);
  grPl = max(max(la, lb), 1e-5); grPl *= pow(lo / grPl, 0.3);
  grP = mod(cameraPosition.xz - uGrShift.xz, 64.0) + grR.xz;
  n /= max(length(n), 1e-20);
  grFlat = smoothstep(0.930, 0.985, n.y);                                    // (water runs off a slope)
#ifdef GR_FAR
  if (grDist >= GR_FAR) return;
  grFar = (1.0 - smoothstep(0.5 * GR_FAR, GR_FAR, grDist)) * smoothstep(0.35, 0.65, n.y);
#else
  if (grDist >= ${NEAR[1].toFixed(1)}) return;
#endif
  grNear = (1.0 - smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, grDist)) * smoothstep(0.35, 0.65, n.y);
  // how far the sight runs on over the ground for each metre it goes down into it
  grRay = -grV.xz / max(dot(n, grV) / max(n.y, 0.35), 0.10);
}
float grSee(float size) { return 1.0 - smoothstep(0.30, 1.40, grPl / size); }
// how a value that varies over the ground runs (per metre), from its two screen derivatives
vec2 grRun(float dx, float dy) {
  float det = grAx.x * grAy.y - grAx.y * grAy.x;
  det = abs(det) < 1e-9 ? 1e-9 : det;
  return (dx * vec2(grAy.y, -grAy.x) + dy * vec2(-grAx.y, grAx.x)) / det;
}
// sine-free hashes (Hoskins); the lattice is wrapped by whoever asks
float grH1(vec2 c) { vec3 q = fract(vec3(c.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 grH3(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// turned by the triangle of three, four and five (and five times as large): so turned a lattice still closes after 64 m
vec2 grTurn(vec2 p) { return vec2(4.0 * p.x - 3.0 * p.y, 3.0 * p.x + 4.0 * p.y); }
// value noise and its slope (per cell), on a lattice that repeats after per cells
vec3 grN3(vec2 p, float per) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = grH1(mod(i, per)), b = grH1(mod(i + vec2(1.0, 0.0), per)), c = grH1(mod(i + vec2(0.0, 1.0), per)), d = grH1(mod(i + 1.0, per));
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
}
/* A CUT IN THE SURFACE (a joint, a crack, a milled groove), solved and not marched, so it is exact at a flat angle. s: metres
   across it from its middle; g: the way s grows; w: half its width; d: its depth. x: how much of this pixel is the cut (a box
   filter: the mean is kept however small it gets). y: metres down the sight gets. z: 1 where it ends on the far side. */
vec3 grCut(float s, vec2 g, float w, float d) {
  float f = max(abs(dot(grAx, g)) + abs(dot(grAy, g)), 1e-5);
  float c = clamp(min(s + 0.5 * f, w) - max(s - 0.5 * f, -w), 0.0, f) / f;
  float k = dot(grRay, g), z = (w - clamp(s, -w, w) * sign(k)) / max(abs(k), 1e-3);
  return vec3(c, min(z, d), step(z, d));
}
// what it does to the light: shade by how deep it is for its width; the far side leans back at you. k: how much of all this
void grSink(vec3 c, vec2 g, float w, float k) {
  float a = c.x * k;
  grAO *= mix(1.0, max(w / (w + 0.9 * c.y), 0.14), a);
  grLean = mix(grLean, sign(dot(grRay, g)) * g * 1.1 * c.z, a);
}
// A SUNKEN RECTANGLE (a patch): p from its middle, h its half size. x: metres down the sight gets, yzw: 1 and the way of the side it ends on
vec4 grPit(vec2 p, vec2 h, float d) {
  vec2 sg = vec2(grRay.x < 0.0 ? -1.0 : 1.0, grRay.y < 0.0 ? -1.0 : 1.0);
  vec2 t = (h - p * sg) / max(abs(grRay), vec2(1e-3));
  float z = min(t.x, t.y);
  return z < d ? vec4(max(z, 0.0), 1.0, t.x < t.y ? vec2(sg.x, 0.0) : vec2(0.0, sg.y)) : vec4(d, 0.0, 0.0, 0.0);
}
/* WHAT THE RAIN DOES, and it is two things. WET ground is DARK: the light is caught in the film and goes round in the pores, and what
   comes back is near black on a road. It does not give back the sky, or a street in the rain is a sheet of ice. STANDING water does,
   and there is little of it: a hollow here and there, the wheel paths, the gutter. Within a hollow the relief says what is still above
   the level: first the pits are full, then the stones are islands, then it is a sheet; and it dries the same way back. What it
   mirrors is the coat's work (systems/weather.js cbzMirror), which finds here (grPud) where it stands.
   low: 0 the surface .. 1 the bottom; see: how far that can be seen; dip: how much lower than the rest this place lies (a wheel path
   .05, a gutter .17); soak: how much more the deep parts drink; dark: what share of its colour the ground loses (grSoak knows one by
   the colour). Returns the tone. A second layer that asks too moves the water and does not darken twice. */
float grSoak(vec3 c) { return mix(0.14, 0.45, smoothstep(0.02, 0.14, dot(c, vec3(0.3333)))); }
// how much of it is a sward, by its colour: that drinks the rain and lets it through, and no water stands on it (a dip of -.14)
float grSward(vec3 c) { return smoothstep(0.90, 1.20, c.g / max(c.r, 1e-3)) * smoothstep(1.05, 1.50, c.g / max(c.b, 1e-3)); }
float grRain(float low, float see, float dip, float soak, float dark) {
  float w = uGrWet;
  if (w < 0.002) return 1.0;
  // (one look at the picture of the hollows, however many layers ask)
  if (grPud >= 0.0) dark = 0.0;
  else grFld = textureLod(uCbzField, (cameraPosition.xz + grR.xz) * ${(1 / WATER.tile).toFixed(4)}, log2(max(grPl * ${(512 / WATER.tile).toFixed(1)}, 1.0))).r;
  float v = ${WATER.far} * smoothstep(0.48, 2.24, grPl), lv = clamp((grFld + dip - uCbzLevel + v) / (${WATER.band} + 2.0 * v), 0.0, 1.0);
  grPud = 0.0;
  grRg = mix(grRg, min(grRg, 0.40), w * mix(0.55, 0.25 + 0.6 * low, see));
  if (lv > 0.0) {
    grPud = lv * lv * (3.0 - 2.0 * lv);
    if (see > 0.0) grPud = mix(grPud, smoothstep(-0.12, 0.12, lv * 1.24 - 1.12 + low), see);
    grPud *= grFlat;
    float k = grPud * w;
    grRg = mix(grRg, 0.07, k); grF = mix(grF, 0.02, k); grAO = mix(grAO, 1.0, 0.8 * k); grVr *= 1.0 - k; grLean *= 1.0 - 0.97 * k;
  }
  if (see <= 0.0) return 1.0 - dark * w;
  return (1.0 - dark * w) * (1.0 - soak * w * (low - 0.5) * see * (1.0 - grPud));
}
/* What of a light gets to the spot. A pit's shade holds back a low sun more than a high one (its occlusion stands for its horizon);
   and rough ground throws shadows on itself as a low sun lengthens them (Smith's term for the slopes that are seen), which is
   what its sunny sides take in over flat ground: the sum stays what falls on a flat road. */
float grShade(float nl, vec3 l) {
  float y = clamp(dot(grTop, l), 0.05, 1.0);
  return clamp(nl + 2.0 * grAO * grAO - 1.0, 0.0, 1.0) * 2.0 / (1.0 + sqrt(1.0 + 2.0 * grVs * (1.0 / (y * y) - 1.0)));
}
// before the light: lean the normal, and take from the colour what the shine will give (so the sum is the colour it had)
void grFace(inout vec3 normal, vec3 view, inout vec3 colour, bool own) {
  grTop = normal;
  if (grNear > 0.0) {
    normal = normalize(normal - mat3(viewMatrix) * vec3(grLean.x, 0.0, grLean.y));
    grRg = sqrt(sqrt(grRg * grRg * grRg * grRg + min(grVr, 0.4)));
  }
  grRg = clamp(grRg, 0.05, 1.0);
  // (the shine goes one way and what it takes is missed all round: dry rough ground, its back to the sun, was a quarter darker than it
  // is, out to where the shine ends. So rough ground trades little of it, the less the farther, and smooth and wet ground all)
  grShine *= mix(mix(0.18, 0.34, grNear), 1.0, 1.0 - smoothstep(0.35, 0.70, grRg));
  if (own && grShine > 0.0) {
    float nv = clamp(dot(normal, view), 0.02, 1.0);
    vec4 r = grRg * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    // (rough ground stands in its own shade at a flat angle: a third of the edge reflection)
    grE = grF * (-1.04 * a + r.z) + max(1.04 * a + r.w, 0.0) * mix(1.0, 0.3, smoothstep(0.35, 0.8, grRg));
    colour *= 1.0 - grShine * min(0.5, grE / max(dot(colour, vec3(0.3333)), 0.01));
  }
}
`;

  /* STONES: one to a cell, turned and broken at random, each with a flat worn top and steep sides, standing in what holds them. Found
     by looking at the four nearest cells; the sight is marched down to them in a few steps and the crossing solved between two. */
  function march(name, height, steps) {
    return `
vec3 ${name}(vec2 p, float per, vec2 run) {          // p in cells; run: cells the sight crosses on the whole way down. xy the shift, z how deep (0..1)
  float z = 0.0, pz = 0.0, d = 1.0 - ${height}, pd = d;
  vec2 o = p;
  for (int i = 0; i < ${steps}; i++) {
    if (z >= d) break;
    pz = z; pd = d; z += ${(1 / steps).toFixed(6)};
    p = o + run * z; d = 1.0 - ${height};
  }
  float a = pd - pz, b = z - d;
  z = mix(pz, z, clamp(a / max(a + b, 1e-4), 0.0, 1.0));
  return vec3(run * z, z);
}`;
  }
  const BED = [0.180, 0.625];                               // mean over the plane of (1 - up) and of up, each in its own shade
  const STONES = `
vec4 grChips(vec2 p, float per) {                      // x: height 0..1, yz: its slope per cell, w: how tall a one (32 steps) and which (the fraction)
  vec2 b = floor(p - 0.5); vec4 o = vec4(0.0);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
    vec2 c = b + vec2(float(i), float(j)); vec3 r = grH3(mod(c, per));
    vec2 d = p - c - 0.20 - 0.6 * r.xy, u = r.yz - 0.497; u *= inversesqrt(dot(u, u));
    vec2 q = vec2(dot(d, u), u.x * d.y - u.y * d.x), a = abs(q), s = vec2(q.x < 0.0 ? -1.0 : 1.0, q.y < 0.0 ? -1.0 : 1.0);
    float n = fract(r.x * 5.0 + r.z * 3.0), big = 1.16 - 0.46 * n;           // a few big, many small, the small ones deeper in
    vec2 k1 = vec2(1.45 + 0.5 * r.z, 0.75) * big, k2 = vec2(0.45, 1.70 + 0.9 * r.x) * big;
    float e1 = dot(a, k1), e2 = dot(a, k2);
    vec2 g = s * (e1 > e2 ? k1 : k2);
    float e = max(e1, e2), side = step(0.62, e);
    vec2 tilt = (r.xy - 0.5) * 0.36;
    float h = 0.52 + 0.48 * n + dot(tilt, q) - 2.1 * max(e - 0.62, 0.0);
    g = tilt - 2.1 * side * g;
    if (h > o.x) o = vec4(min(h, 1.0), g.x * u.x - g.y * u.y, g.x * u.y + g.y * u.x, floor(n * 31.99) + 0.99 * r.z);
  }
  return o;
}
${march("grToStone", "grChips(p, per).x", 6)}
/* size: a cell (m, 64 over a whole number); deep: how far the stones stand out (m); k: how much of this there is here; bind: the tone of what
   holds them against theirs; vary: how different they are from each other; sides: how wide the darker foot is.
   low comes back: how deep this point lies, 0..1. */
float grBed(float size, float deep, float k, float bind, float vary, out float low, out float who) {
  float see = grSee(size) * k, rel = deep / size;
  low = 0.5; who = 0.5;
  float var = 0.16 * rel * rel * k * grNear; see *= grNear;
  grVr += var * (1.0 - see * see); grVs += var * see * see;
  if (see < 0.004) return 1.0;
  float per = floor(64.0 / size + 0.5); vec2 q = grP / size;
  // (pushed about by a slower noise, or the eye finds the lattice they are sown on)
  q += 0.55 * (vec2(grN3(grP * 16.0 + 1.0, 1024.0).x, grN3(grP * 16.0 + 31.0, 1024.0).x) - 0.5) * (0.0625 / size);
  vec3 m = grToStone(q, per, grRay * rel * see);
  vec4 c = grChips(q + m.xy, per);
  low = 1.0 - c.x; who = fract(c.w);
  float up = smoothstep(0.05, 0.45, c.x), ao = mix(0.68, 1.0, smoothstep(0.0, 0.6, c.x));
  grLean += c.yz * (0.70 * rel * see);
  grAO *= mix(1.0, ao, see);
  // (the mean of stone and binder in their own shade; of deep ones one sees more of the sides)
  float tone = mix(bind, 1.0 + vary * (who - 0.5), up) / (${BED[0].toFixed(3)} * bind + ${BED[1].toFixed(3)}) * (1.0 + 0.6 * max(rel - 0.25, 0.0));
  return mix(1.0, tone, see);
}
`;
  /* STONES IN EARTH: of the same stones only those that stand higher than the earth between them, a few (k small) or most of them (k 1),
     and a little shade where they come out of it. How much of this pixel is stone; who: which. */
  const PEBBLES = `
float grPebbles(float size, float deep, float k, out float who) {
  float see = grSee(size) * grNear, rel = deep / size;
  who = 0.5;
  if (see * k < 0.004) return 0.0;
  vec2 q = grP / size + 0.55 * (vec2(grN3(grP * 8.0 + 3.0, 512.0).x, grN3(grP * 8.0 + 37.0, 512.0).x) - 0.5) * (0.125 / size);
  float per = floor(64.0 / size + 0.5); vec3 m = grToStone(q, per, grRay * rel * see); vec4 c = grChips(q + m.xy, per);
  float earth = mix(1.02, 0.30, k), over = c.x - earth, on = smoothstep(0.0, 0.10, over) * see; who = fract(c.w);
  grLean = mix(grLean, c.yz * (0.8 * rel), on);
  grAO *= 1.0 - 0.34 * smoothstep(-0.30, 0.0, over) * smoothstep(0.0, 0.10, 0.527 + 0.015 * floor(c.w) - earth) * (see - on);
  return on;
}
`;
  /* EARTH: clods and crumbs, three sizes of one noise. The lattice of the clods is turned by the triangle of three, four and five, that of
     the crumbs by as much again: so turned they still close after 64 m, and no row of them runs with the world's axes. */
  const SOIL = `
vec2 grBack(vec2 g) { return vec2(4.0 * g.x + 3.0 * g.y, 4.0 * g.y - 3.0 * g.x); }
float grClodH(vec2 p, float per) { float a = grN3(p, per).x, b = grN3(grTurn(p) + 0.37, per).x; return clamp(0.16 + 0.68 * a + 0.34 * (b - 0.5), 0.0, 1.0); }
${march("grToClod", "grClodH(p, per)", 3)}
float grSoil(float size, float deep, float k, out float low) {
  float see = grSee(size * 0.5) * k * grNear, fine = grSee(size * 0.125) * see, rel = deep / size;
  low = 0.5;
  if (see < 0.004) return 1.0;
  float per = floor(12.8 / size + 0.5); vec2 q = grTurn(grP) * (per / 64.0);
  vec3 m = grToClod(q, per, grTurn(grRay) * (0.2 * rel * see)); q += m.xy;
  vec3 a = grN3(q, per), b = grN3(grTurn(q) + 0.37, per), c = grN3(q * 16.0 + 5.0, per * 16.0);
  float h = 0.16 + 0.68 * a.x + 0.34 * (b.x - 0.5);
  low = 1.0 - clamp(h, 0.0, 1.0);
  grLean += grBack(0.68 * a.yz + 0.30 * grBack(b.yz) * mix(0.5, 1.0, fine) + 1.6 * c.yz * fine) * (0.2 * rel * see);
  grAO *= mix(1.0, mix(0.84, 1.0, smoothstep(0.12, 0.72, h)), see);
  return mix(1.0, (0.90 + 0.34 * (h - 0.5) + 0.22 * (c.x - 0.5) * fine) * (1.19 + 0.40 * rel), see);
}
`;

  /* CONCRETE, close: the trowel's and the broom's unevenness, and here and there a pore where air was. k: how much of it is here. */
  const CAST = `
float grCast(float k) {
  float sa = grSee(0.03125) * k, sb = grSee(0.0078125) * k;
  if (sa * grNear < 0.004) return 1.0;
  vec3 a = grN3(grP * 32.0 + 3.0, 2048.0), b = grN3(grP * 128.0 + 7.0, 8192.0);
  grLean += (a.yz * (0.016 * sa) + b.yz * (0.050 * sb)) * grNear;
  vec2 q = grP * 64.0, c = floor(q); vec3 r = grH3(mod(c, 4096.0)); float w = 0.12 + 0.16 * r.z;
  float pore = step(0.93, fract(r.x * 7.0 + r.y * 3.0)) * (1.0 - smoothstep(w * 0.6, w, length(q - c - 0.5 - (r.xy - 0.5) * 0.4))) * grSee(0.0078125) * k * grNear;
  grAO *= 1.0 - 0.30 * pore;
  return 1.0 + (0.16 * sa * (a.x - 0.5) + 0.12 * sb * (b.x - 0.5)) * grNear - 0.20 * pore;
}
`;

  /* JOINTS TWO WAYS. s: metres from the nearest joint, either way; ga, gb: the ways they grow; w, d: half its width, its depth; worn:
     how far the arris is rounded off (m), and steep: how much there. How much of this pixel is joint; the water lies in it (grLow). */
  const JOINTS = `
float grJoints(vec2 s, vec2 ga, vec2 gb, float w, float d, float worn, float steep) {
  vec3 a = grCut(s.x, ga, w, d), b = grCut(s.y, gb, w, d);
  vec2 ar = (1.0 - smoothstep(vec2(w), vec2(w + worn), abs(s))) * (grNear * grSee(worn) * steep);
  grLean += sign(s.x) * ar.x * ga + sign(s.y) * ar.y * gb;
  grSink(a, ga, w, grNear); grSink(b, gb, w, grNear);
  float c = max(a.x, b.x); grLow = mix(grLow, 1.0, max(c, 0.5 * max(ar.x, ar.y)));
  return c;
}
`;

  /* A SWARD STANDS. Strips of blades seen from the side (the alpha of textures_surface.js's sward picture, 80 mm a strip) stand in the
     ground on two sets of upright planes, one each way, and the sight goes down through them from the tips, plane by plane, until
     it is lost in them: blades before blades, upright whichever way one looks, dark at the roots. (Habel, Wimmer and Jeschke, Instant
     Animated Grass, 2007.) k: how much of this there is here; tall: metres; full: 0 thin, short and old .. 1 thick. It returns the colour over the mean one. */
  const BLADES = `
#ifndef GG_TEX
#define GG_TEX
uniform sampler2D uGrassGrain;
#endif
float grThru = 0.0;
vec3 grStand(vec2 lie, float tall, float full, float wide, out float deep) {       // wide: 1 blades, 2 and 4 the tufts they make from afar
  // (a plane every 33 mm, along neither axis of the world and never quite straight, or a mown lawn shows its rows)
  vec2 r = grTurn(grRay + lie) * (tall * 6.0 / wide), q = (grTurn(grP) * 6.0 + 1.1 * lie) / wide; float per = 384.0 / wide;
  float high = mix(1.9, 1.0, full);                                          // (thin grass is short too: above it is nothing to go through)
  vec2 st = vec2(r.x < 0.0 ? -1.0 : 1.0, r.y < 0.0 ? -1.0 : 1.0), go = st / max(abs(r), vec2(1e-3)), id = floor(q + r * max(1.0 - 1.18 / high, 0.0)) + step(0.0, st);
  vec2 n = vec2(grH1(vec2(mod(id.x, per), 3.0)), grH1(vec2(mod(id.y, per), 11.0))), t = (id + 0.7 * n - 0.35 - q) * go;
  float rows = float(textureSize(uGrassGrain, 0).y) / 64.0, lod = log2(max(min(length(grAx), length(grAy)) * 800.0 / wide, 1.0)), left = 1.0, thin = min(0.25 * lod, 0.8), air = mix(0.46, 0.08, full);
  vec3 sum = vec3(0.0); deep = 0.0;
  for (int i = 0; i < 8; i++) {
    bool a = t.x < t.y; float z = a ? t.x : t.y, m = a ? n.x : n.y;
    if (z >= 1.0 || left < 0.04) break;
    // (each plane is of its own height and its own green, or all tips end in one line and all catch the light alike)
    vec2 h = q + r * z; float y = min((1.0 - z) * high * (0.85 + 0.75 * fract(m * 41.0)), 1.0);
    float s = textureLod(uGrassGrain, vec2((a ? h.y : h.x) / (rows * 2.4) + m * 7.3, (floor(m * 97.0) + 0.012 + 0.976 * y) / rows), lod).a;
    float c = z < 0.0 ? 0.0 : smoothstep(air, air + 0.28, s) * left;         // (one that stands behind the eye's way in is not on it)
    s = mix(s, max(s, 0.58), thin);                                          // (a blade a pixel cannot hold is thinner there, not darker)
    sum += c * (0.12 + 0.14 * (1.0 - z) + 0.45 * s * s) * (0.75 + 0.50 * fract(m * 17.0)) * mix(vec3(0.90, 1.0, 0.84), vec3(1.10, 1.02, 0.84), s);
    deep += c * z; left -= c;
    if (a) { id.x += st.x; n.x = grH1(vec2(mod(id.x, per), 3.0)); t.x = (id.x + 0.7 * n.x - 0.35 - q.x) * go.x; }
    else { id.y += st.y; n.y = grH1(vec2(mod(id.y, per), 11.0)); t.y = (id.y + 0.7 * n.y - 0.35 - q.y) * go.y; }
  }
  // (and under them the sward from above, as it is painted: short blades, thatch, and the dark between. Along the ground the sight is lost among
  // the blades before it gets there)
  float g = textureLod(uGrassGrain, (grP + grRay * tall) * 0.625, max(lod - 1.0, 0.0)).r;
  sum += left * (min(t.x, t.y) < 1.0 ? 0.21 : 0.06 + 0.55 * g * g) * vec3(1.0, 0.97, 0.80); deep += left;
  return sum * vec3(5.55, 5.60, 6.60) / (1.0 + 0.24 * full);
}
vec3 grBlades(float k, float tall, float full, out float low) {
  // (upright things are as wide from afar as they are near by: what a pixel spans across the sight says when it loses them, not along it.
  // Blades, then twos, then fours, each as soon as a pixel holds no finer)
  float px = min(length(grAx), length(grAy)), at = clamp(log2(px / 0.0032), 0.0, 2.0), o = floor(at), f = smoothstep(0.55, 1.0, at - o);
  // (what is mown short is close and even, and stands up)
  float long_ = smoothstep(0.040, 0.075, tall);
  k *= grFar * (1.0 - smoothstep(0.012, 0.040, px)) * (0.55 + 0.45 * long_);
  low = 0.5; vec3 tone = vec3(1.0);
  if (k < 0.004) return tone;
  // (each tussock lies over its own way: seen from above its blades show their length)
  vec2 lie = (0.45 + 0.55 * long_) * (2.3 * vec2(grN3(grP * 4.0 + 3.0, 256.0).x, grN3(grP * 4.0 + 41.0, 256.0).x) - vec2(0.90, 1.25));
  grLean += 0.2 * k * lie;
  float d = 0.5, w = exp2(o), e = 0.5; tone = grStand(lie, tall, full, w, d);
  if (f > 0.004) { tone = mix(tone, grStand(lie, tall, full, 2.0 * w, e), f); d = mix(d, e, f); }
  low = mix(0.5, d, k);
  return mix(vec3(1.0), tone, k);
}
`;

  const PARTS = { blades: BLADES, stones: STONES, pebbles: PEBBLES, soil: SOIL, cast: CAST, joints: JOINTS };

  const THRU = `#ifdef GR_FAR
  // (against the light a blade glows: it lets through what it does not take)
  float thru = saturate(-dot(geometryViewDir, directLight.direction));
  reflectedLight.directDiffuse += grThru * thru * thru * directLight.color * material.diffuseColor * vec3(1.15, 1.20, 0.60) * RECIPROCAL_PI;
#endif
`;
  // the light of a Lambert ground: the same sum, and the shine it never had
  const LIT_LAMBERT = `
void grLit(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight) {
  float nl = saturate(dot(geometryNormal, directLight.direction));
  vec3 e = nl * grShade(nl, directLight.direction) * directLight.color;
  float s = 0.0;
  if (grShine > 0.0) {
    vec3 h = normalize(directLight.direction + geometryViewDir);
    float nh = saturate(dot(geometryNormal, h)), lh = saturate(dot(directLight.direction, h));
    float a = grRg * grRg, a2 = a * a, q = nh * nh * (a2 - 1.0) + 1.0;
    s = grShine * grF * a2 / max(q * q * max(lh * lh, mix(0.10, 0.34, grRg)) * (grRg + 0.5) * 4.0, 1e-6);
  }
${THRU}  reflectedLight.directDiffuse += e * (BRDF_Lambert(material.diffuseColor) + min(s, 60.0) * RECIPROCAL_PI);
}
#undef RE_Direct
#define RE_Direct grLit
`;
  const LIT_STANDARD = `
void grLit(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  IncidentLight l = directLight;
  l.color *= grShade(saturate(dot(geometryNormal, l.direction)), l.direction);
  RE_Direct_Physical(l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
${THRU}}
#undef RE_Direct
#define RE_Direct grLit
`;
  // (the sky a wet street gives back is drawn by the weather's coat: here it is the dry sheen, and a dry day's picture of the sky goes as it gets wet)
  const SKY = `
reflectedLight.indirectDiffuse *= grAO;
#ifdef STANDARD
reflectedLight.indirectSpecular *= 1.0 - 0.94 * uGrWet;
#endif
#if defined( LAMBERT ) && NUM_HEMI_LIGHTS > 0
if (grShine > 0.0) {
  float grUp = smoothstep(-0.15, 0.55, dot(reflect(-geometryViewDir, geometryNormal), hemisphereLights[0].direction));
  reflectedLight.indirectDiffuse += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, grUp) * (RECIPROCAL_PI * grE * grShine * grAO * (1.0 - 0.8 * uGrWet));
}
#endif
`;

  const FS = {
    common: "#include <common>", nrm: "#include <emissivemap_fragment>", end: "#include <lights_fragment_end>",
    lam: "#include <lights_lambert_pars_fragment>", phy: "#include <lights_physical_pars_fragment>",
  };
  /* Call it LAST in a hook: the declarations go right under <common>, over everything that uses them, and a second call (a road's deck
     under its asphalt) moves them up again and adds what is missing. */
  const OPEN = "\n/*GR*/", SHUT = "/*RG*/\n";
  function dress(sh, parts) {
    let fs = sh.fragmentShader, decl = CORE;
    const at = fs.indexOf(OPEN);
    if (at >= 0) {
      const end = fs.indexOf(SHUT, at);
      decl = fs.slice(at + OPEN.length, end);
      fs = fs.slice(0, at) + fs.slice(end + SHUT.length);
    } else {
      const lambert = fs.indexOf(FS.lam) >= 0;
      fs = fs.replace(FS.nrm, "grFace(normal, normalize(vViewPosition), diffuseColor.rgb, " + lambert + ");\n" + FS.nrm)      // (after whatever else leans the normal)
        .replace(FS.end, FS.end + SKY).replace(FS.lam, FS.lam + LIT_LAMBERT).replace(FS.phy, FS.phy + LIT_STANDARD);
      sh.uniforms.uGrWet = WET;
      sh.uniforms.uCbzField = WATER.field; sh.uniforms.uCbzLevel = WATER.at;
      sh.uniforms.uGrShift = CBZ.worldShift || ZERO;
    }
    for (const p of parts || []) if (decl.indexOf(PARTS[p]) < 0) decl += PARTS[p];
    if (decl.indexOf(BLADES) >= 0) sh.uniforms.uGrassGrain = { value: CBZ.grassGrain() };
    // (a sward is a relief farther out than stones are)
    if (decl.indexOf(BLADES) >= 0 && decl.indexOf("#define GR_FAR") < 0) decl = "\n#define GR_FAR 40.0" + decl;
    sh.fragmentShader = fs.replace(FS.common, FS.common + OPEN + decl + SHUT);
    return sh;
  }

  CBZ.groundRelief = { key: "gr5", wet: WET, water: WATER, dress: dress, core: CORE, parts: PARTS, march: march, near: NEAR, bed: BED };
})();
