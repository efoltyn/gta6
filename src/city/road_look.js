/* ============================================================
   city/road_look.js — ONE ROAD SURFACE, ONE YELLOW, ONE WHITE.

   Loaded before every road builder. A freeway, a town street and a country
   road are the same asphalt at a different age, and their lines come out of
   the same two drums.

   CBZ.roadLook
     paint: { yellow, white, wornK }   hex numbers for setHex. ColorManagement
                    is OFF in this build, so a hex goes to the shader as a
                    LINEAR albedo, and daylight more than doubles it:
                    these look dark in a picker and right on the road.
                    (0xdcb035, picked by eye, came out cream.)
                    wornK: what is left of the paint where tyres cross it.
     paintCss: { yellow, white }       the same two for a canvas texture
     line, dash, cycle, gapDouble      metres
     asphalt(kind) -> { tint, tile, age }
                    kind "highway" | "street" | "country". tint: a grey that
                    MULTIPLIES the shared asphalt (world/materials.js
                    asphaltDetail, or a neutral asphalt texture); tile: metres
                    a repeating asphalt texture covers; age 0..1.
     material(kind) -> the deck material of that kind, shared
     paintMaterial() -> the line paint, vertexColors, worn, over every deck

   THE MATERIAL IS PAINTED IN WORLD METRES: no uv, two kinds laid edge to edge
   line up. The geometry must carry a colour attribute (white: as it is); it
   multiplies the asphalt, so a builder fades one kind into
   the other by asphalt(b).tint / asphalt(a).tint. Two OPTIONAL attributes turn
   on what belongs to a lane; a mesh without them is plain asphalt:
     aSec        vec4 (lateral metres from the centreline, metres along,
                       offset of the outer edge line, offset of the inner one;
                       1e4 / 0 for none)
     asphaltLane vec4 (median half width, lane width, lanes each way,
                       half width of the deck: beyond it is gravel; 0 = no edge)
   The town end of a highway fades to asphalt("street") by itself.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const PAINT = { yellow: 0x6e4009, white: 0x727370, wornK: 0.6 };
  const PAINT_CSS = { yellow: "#af8935", white: "#b2b3b1" };
  const KIND = {
    highway: { tint: 0xc2c2c2, tile: 4, age: 0.5 },
    street: { tint: 0xa8a8a8, tile: 4, age: 0.65 },
    country: { tint: 0xe0e0e0, tile: 4, age: 0.9 },
    // the deck of a bridge: newer surfacing than the road it crosses
    ramp: { tint: 0x9c9c9c, tile: 4, age: 0.2 },
  };

  const FUNCS = [
    "uniform float uKind; uniform float uAge; uniform vec3 uShift;",
    "varying vec4 vSec; varying vec4 vLane; varying vec3 vHw;",      // (frontier/far_roads.js looks for vHw)
    // hash without sine (Hoskins) on a 256-periodic lattice: world
    // coordinates run to +-7 km, and a float hash of raw coordinates
    // there collapses to stripes on a mobile GPU
    "float hwH(vec2 p){ p = mod(p, 256.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
    "float hwN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(hwH(i), hwH(i + vec2(1.0, 0.0)), f.x), mix(hwH(i + vec2(0.0, 1.0)), hwH(i + vec2(1.0, 1.0)), f.x), f.y); }",
    // a dark line of half width a: never thinner than a pixel, and paler for it
    "float hwLine(float d, float a, float px){ float r = max(a, px); return (1.0 - smoothstep(r, r * 1.8, d)) * a / r; }",
  ].join("\n");

  const SURFACE = [
    "{",
    "  vec2 w = vHw.xz; float lat = abs(vSec.x), s = vSec.y;",
    "  float dist = distance(cameraPosition - uShift, vHw), px = dist * 0.0011;",
    "  float fine = 1.0 - smoothstep(14.0, 60.0, dist), mid = 1.0 - smoothstep(90.0, 320.0, dist);",
    "  vec3 c = diffuseColor.rgb;",
    "#ifdef CBZ_GR",
    // across the road and along it, as they run over the ground (world/ground_relief.js cuts its grooves by them)
    "  vec2 gAcross = grRun(dFdx(vSec.x), dFdy(vSec.x)) * (vSec.x < 0.0 ? -1.0 : 1.0), gAlong = grRun(dFdx(s), dFdy(s));",
    "#endif",
    "  if (uKind < 0.5) {",
    "    c *= (0.84 + 0.32 * hwN(w * 0.021 + 3.7)) * (0.95 + 0.10 * hwN(w * 0.13 + 9.1));",
    // the aggregate: asphaltDetail leaves it out on the lowest tier, which is
    // the phone's, and a road without it is a flat sheet
    "#ifdef CBZ_GR",
    "#elif defined(HW_GRAIN)",
    "    if (fine > 0.001) c *= 1.0 + fine * ((hwN(w * 8.0) - 0.5) * 0.24 + (hwN(w * 27.0 + 5.0) - 0.5) * 0.30);",
    "#elif ASPH_Q < 1",
    "    if (fine > 0.001) c *= 1.0 + fine * ((hwN(w * 8.0) - 0.5) * 0.24 + (hwN(w * 27.0 + 5.0) - 0.5) * 0.30);",
    "#endif",
    "    float lit = step(0.1, vLane.y), o = lat - vLane.x, nL = vLane.z;",
    "    if (nL > 0.5) {",
    "      float side = step(0.0, vSec.x) * step(0.0, vLane.x) * 8.0;",          // (a ramp is one lane about its own middle: median -half a lane)
    "      if (o > -0.2 && o < vLane.y * nL + 0.4) {",
    "        float ln = clamp(floor(o / vLane.y), 0.0, nL - 1.0), id = ln + side, lc = o - (ln + 0.5) * vLane.y;",
    // the road was laid in lengths, each its own age
    "        c *= 0.93 + 0.14 * hwH(vec2(floor(s / 310.0), 17.0));",
    // one lane milled out and filled again: darker, square ends, sealed
    "        float ic = s / 96.0, ih = hwH(vec2(floor(ic), id + 31.0)), has = step(ih, 0.17), cf = fract(ic);",
    "        float i0 = 0.08 + 0.30 * fract(ih * 57.0), i1 = 0.62 + 0.30 * fract(ih * 113.0);",
    "        float inl = has * step(i0, cf) * step(cf, i1) * step(0.0, o) * step(o, vLane.y * nL);",
    "        c *= 1.0 - 0.22 * inl;",
    "        c *= 1.0 - 0.4 * has * hwLine(min(abs(cf - i0), abs(cf - i1)) * 96.0, 0.03, px) * mid;",
    // tyres darken two paths, engines drip between them, dust stays by the lines
    "        float wp = (abs(lc) - 0.9) / 0.42; wp = exp(-wp * wp) * (0.6 + 0.4 * hwN(vec2(s * 0.012, id)));",
    "        float oil = exp(-lc * lc / 0.12) * (0.35 + 0.65 * smoothstep(0.35, 0.8, hwN(w * 0.8 + 13.0)));",
    "        c *= (1.0 - 0.28 * wp) * (1.0 - 0.22 * oil) * (1.0 + 0.10 * smoothstep(1.35, 1.75, abs(lc)));",
    // the seam between two passes of the paver, a hand beside the line; runs of it sealed with tar
    "        float jn = floor(o / vLane.y + 0.5), jd = abs(o - jn * vLane.y - 0.17 + (hwN(vec2(s * 0.22, jn + side)) - 0.5) * 0.05);",
    "        float seal = smoothstep(0.50, 0.58, hwN(vec2(s * 0.045, jn + side + 40.0)));",
    "        float jk = step(0.5, jn + step(0.01, vLane.x)) * mid;",
    "#ifdef CBZ_GR",
    "        float jo = jk * (1.0 - seal) * grNear;",
    "        if (jo > 0.001) {",
    "          vec3 cj = grCut(o - jn * vLane.y - 0.17 + (hwN(vec2(s * 0.22, jn + side)) - 0.5) * 0.05, gAcross, 0.007, 0.015);",
    "          jk *= mix(1.0, seal, grNear); c *= 1.0 - 0.62 * cj.x * jo; grSink(cj, gAcross, 0.007, jo);",
    "        }",
    "#endif",
    "        c *= 1.0 - 0.45 * jk * mix(hwLine(jd, 0.010, px), hwLine(jd, 0.038, px), seal);",
    "      }",
    // cracks across the road, from one edge to somewhere: straight, never a curve
    "      float tf = 1.0 - smoothstep(50.0, 130.0, dist);",
    "      if (tf > 0.001) {",
    "        float ti = floor(s / 9.0), th = hwH(vec2(ti, 73.0));",
    "        float ts = (ti + 0.2 + 0.6 * fract(th * 91.0)) * 9.0 + (hwN(vec2(vSec.x * 0.5, ti)) - 0.5) * 0.24 + (hwN(vec2(vSec.x * 2.3, ti + 9.0)) - 0.5) * 0.08;",
    "        float to = step(vSec.x * sign(fract(th * 53.0) - 0.5), 12.0 * (fract(th * 29.0) * 1.6 - 0.6));",
    "        float tk = step(th, 0.6 * uAge) * to * tf, tt = step(0.45, fract(th * 17.0));",
    "#ifdef CBZ_GR",
    "        float tn = tk * (1.0 - tt) * grNear;",
    "        if (tn > 0.001) { float tw = 0.004 + 0.008 * hwN(w * 9.0); vec3 ct = grCut(s - ts, gAlong, tw, 0.018); tk *= mix(1.0, tt, grNear); c *= 1.0 - 0.62 * ct.x * tn; grSink(ct, gAlong, tw, tn); }",
    "#endif",
    "        c *= 1.0 - 0.48 * tk * hwLine(abs(s - ts), mix(0.009, 0.034, tt), px);",
    "      }",
    "    }",
    // the shoulder: another mix, never polished
    "    float sh = (step(vSec.z + 0.12, lat) + step(0.5, vSec.w) * step(lat, vSec.w - 0.06)) * lit;",
    "    c *= mix(vec3(1.0), vec3(1.24, 1.21, 1.15), min(sh, 1.0));",
    // milled rumble grooves, 0.3 m pitch; far off they are their mean
    "    float g = mix(step(0.5, fract(s / 0.3)), 0.5, smoothstep(18.0, 50.0, dist));",
    "    float rb = step(vSec.z + 0.3, lat) * step(lat, vSec.z + 0.7) + step(1.2, vSec.w) * step(vSec.w - 0.62, lat) * step(lat, vSec.w - 0.25);",
    "#ifdef CBZ_GR",
    // (close, they are what they are: troughs a hand wide, milled a centimetre and a half into the road)
    "    float rn = rb * lit * grNear;",
    "    if (rn > 0.001) { vec3 cr = grCut((fract(s / 0.3) - 0.75) * 0.3, gAlong, 0.075, 0.015); rb *= 1.0 - grNear; c *= 1.0 - rn * (0.34 * cr.x - 0.04); grSink(cr, gAlong, 0.045, rn); grAO *= 1.0 - 0.3 * rn * cr.x * (1.0 - smoothstep(0.0, 0.03, 0.075 - abs((fract(s / 0.3) - 0.75) * 0.3))); }",
    "#endif",
    "    c *= 1.0 - rb * lit * (0.55 * g - 0.04);",
    // the edge: the asphalt breaks off into the gravel lying against it
    "    float e = vLane.w > 1.5 ? vLane.w - lat : 9.0;",
    "    if (e < 2.4 && lit > 0.5) {",
    "      float fr = hwN(w * 1.3) * 0.6 + hwN(w * 5.0) * 0.4;",
    "      vec3 grit = vec3(0.172, 0.156, 0.130) * mix(1.0, 0.62 + 0.76 * hwN(w * 11.0), fine);",
    "      float gk = 1.0 - smoothstep(-0.03, 0.05 + px, e - 0.34 * fr + 0.05), gs = 0.40 * (1.0 - smoothstep(0.1, 1.7, e + (fr - 0.5) * 1.4));",
    "#ifdef CBZ_GR",
    // stones as big as a thumb lie deep beyond the edge, and loose ones have been dragged onto it
    "      float gl, gw, gn = grNear * max(gk, gs * step(0.2, gs));",
    "      if (gn > 0.001) { float gg = grBed(0.03125, 0.016, max(gk, 0.5 * gs), 0.70, 0.55, gl, gw); grit = mix(grit, vec3(0.172, 0.156, 0.130) * gg * mix(vec3(0.92, 0.97, 1.05), vec3(1.10, 1.0, 0.86), gw), grNear * max(grSee(0.03125), 0.35)); grRg = mix(grRg, 0.90, gk); }",
    "#endif",
    "#ifdef CBZ_GR",
    "      grit *= 1.0 - 0.42 * uGrWet;",
    "#endif",
    "      c = mix(c, grit, gs);",
    "      c = mix(c, grit, gk);",
    "    }",
    "    if (uKind < -0.5) {",                                                        // concrete: slab joints
    "      float cj = step(0.985, fract(s / 4.5)) * 0.25;",
    "#ifdef CBZ_GR",
    "      if (grNear > 0.0) { vec3 cs = grCut((fract(s / 4.5 + 0.5075) - 0.5) * 4.5, gAlong, 0.009, 0.022); cj = mix(cj, 0.66 * cs.x, grNear); grSink(cs, gAlong, 0.009, grNear); c *= grCast(1.0); }",
    "#endif",
    "      c *= 1.0 - cj;",
    "    }",
    "  } else {",                                                                     // dirt without the ground skin: ruts + gravel
    "    float rut = smoothstep(0.6, 0.0, abs(mod(lat, 3.6) - 2.7)) + smoothstep(0.6, 0.0, abs(mod(lat, 3.6) - 0.9));",
    "    c *= 1.0 - 0.12 * min(rut, 1.0);",
    "#ifdef CBZ_GR",
    "    float dl, dg, dw; c *= grSoil(0.125, 0.014, 1.0, dl) * grBed(0.0625, 0.012, 0.30 * (1.0 - 0.7 * min(rut, 1.0)), 0.8, 0.6, dg, dw);",
    "    grRg = 0.94; c *= grRain(dl, grSee(0.06) * grNear, 0.10 * min(rut, 1.0), 0.35, 0.45);",
    "#else",
    "    c *= 0.9 + 0.2 * hwH(floor(w * 7.0));",
    "#endif",
    "  }",
    "  diffuseColor.rgb = c;",
    "}",
  ].join("\n");

  // kind: 0 asphalt, -1 concrete, 1 dirt. One program for every asphalt: age
  // and tone are uniforms.
  function deckMaterial(hex, kind, age) {
    const m = new THREE.MeshLambertMaterial({ color: hex, vertexColors: true }), GR = CBZ.groundRelief;
    m.onBeforeCompile = function (sh) {
      if (!m._asphalt) sh.fragmentShader = "#define HW_GRAIN\n" + sh.fragmentShader;
      sh.uniforms.uKind = { value: kind };
      sh.uniforms.uAge = { value: age == null ? 0.5 : age };
      sh.uniforms.uShift = CBZ.worldShift || { value: new THREE.Vector3() };
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec4 aSec;\nattribute vec4 asphaltLane;\nvarying vec4 vSec;\nvarying vec4 vLane;\nvarying vec3 vHw;\nuniform vec3 uShift;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvSec = aSec; vLane = asphaltLane; vHw = (modelMatrix * vec4(transformed, 1.0)).xyz - uShift;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + FUNCS)
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + (GR ? "GR_BEGIN\ngrShine = 1.0 - smoothstep(25.0, 60.0, grDist);\n" : "") + SURFACE);
      if (GR) GR.dress(sh, ["stones", "cast", "soil"]);
    };
    m.customProgramCacheKey = function () { return "roaddeck" + kind + (GR ? GR.key : ""); };
    return m;
  }
  function make(kind) {
    if (kind === "concrete") return deckMaterial(0x4d4e4e, -1, 0.7);
    if (kind === "dirt") return deckMaterial(0x271b0e, 1, 0);
    const K = KIND[kind] || KIND.highway;
    const m = deckMaterial(K.tint, 0, K.age);
    if (CBZ.asphaltDetail) {
      try { CBZ.asphaltDetail(m, { scale: 1, crackiness: 0.7, patchiness: 0.6 }); return m; } catch (e) { /* the plain tone below */ }
    }
    m.color.multiplyScalar(0.067);
    return m;
  }

  /* DECKS THAT MEET ARE DEPTH-ORDERED, NOT MILLIMETRE-STACKED. Two freeways
     crossing lay their junction boxes over each other 0.8 mm apart, far below
     the depth buffer's resolution past a few metres. Every deck carries a
     polygonOffset step: mainlines 0.5-2.9 by build order (highways.js), the
     surfaces that join roads 3.3 (material()), slips 4, the flyover 5, the
     paint 6. polygonOffset is GL state: the variants share one program. */
  const _layers = new Map();
  const JOIN_STEP = 0.5 + 7 * 0.4;          // (written as far_roads.js counts it: it dresses this one with the rest)
  function layer(kind, step) {
    if (kind === "highway") kind = "asphalt";
    const k = kind + "|" + step;
    let m = _layers.get(k);
    if (!m) {
      m = make(kind);
      m.name = "road-" + kind;
      if (step) { m.polygonOffset = true; m.polygonOffsetFactor = -step; m.polygonOffsetUnits = -2 * step; }
      if (CBZ.terrainFogScale) CBZ.terrainFogScale(m, 0.10);
      m._shared = true;
      _layers.set(k, m);
    }
    return m;
  }
  let _paint = null;
  function paintMaterial() {
    if (_paint) return _paint;
    // lit paint, pulled toward the camera in depth only, past every deck
    _paint = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
    if (CBZ.roadPaintWear) CBZ.roadPaintWear(_paint);
    if (CBZ.terrainFogScale) CBZ.terrainFogScale(_paint, 0.10);
    _paint.name = "road-paint"; _paint._shared = true;
    return _paint;
  }

  CBZ.roadLook = {
    paint: PAINT, paintCss: PAINT_CSS,
    line: 0.10, dash: 3, cycle: 12, gapDouble: 0.10,
    asphalt: function (kind) { return KIND[kind] || KIND.highway; },
    material: function (kind) { return layer(KIND[kind] ? kind : "highway", JOIN_STEP); },
    paintMaterial: paintMaterial,
    layer: layer,
  };
})();
