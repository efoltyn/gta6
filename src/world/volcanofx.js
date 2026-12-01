/* ============================================================
   world/volcanofx.js — THE VOLCANO'S SURFACES, keyed on a position
   and a HEIGHT FIELD, so the same four builders serve the survival
   island today and a city-side eruption tomorrow.

   OWNER, 2026-08-03: "lava in current game is dumb and see thru".
   He is right, and the reason is one line: the old streams were
   MeshBasicMaterial + AdditiveBlending + opacity 0.95 boxes. Additive
   blending CANNOT be opaque — it only ever ADDS to whatever is behind
   it, so the grass showed through the lava and the lava showed through
   itself where two boxes crossed. Nothing tuned on that material was
   ever going to look like rock.

   SO THE PHYSICS DECIDES THE MATERIAL. A basaltic flow is a RIVER OF
   ROCK WITH A LID: the surface chills against the air within seconds
   into an opaque black-brown crust, and what you actually see glowing
   is the incandescent interior showing through cracks and through the
   open central channel. That is two meshes, and neither of them is
   transparent:

     CRUST    MeshPhongMaterial (shininess 0 — Lambert's look; r128's
              Lambert cannot flat-shade), vertexColors, flatShading,
              OPAQUE. Dark basalt at the levees, scorched red-brown at
              the margins. It is LIT, so it takes the scene's sun and
              reads as ground, and it THICKENS with age (the levees
              build up and the flow stands proud of the grass).
     MELT     MeshBasicMaterial, vertexColors, OPAQUE. Unlit on
              purpose — an unlit material IS incandescence: it ignores
              the sun, so at night it stays exactly as bright as it was
              at noon, which is what self-luminous rock does. White-
              yellow (1150 C) at the vent, cooling through orange to a
              deep dull red at the toe.

   OWNER AGAIN, 2026-08-13: "the magma has black on it and doesn't flow
   like magma, it just glitches down weirdly and zig zaggy". Three
   separate defects wearing one coat, and all three are answered inside
   V.lavaFlow with their own long note at the point of repair:

     BLACK    the melt was a narrow SECOND MESH — under a quarter of the
              ribbon — so the flow was mostly crust. It is now a FIELD
              over the same footprint, and the field's time term advects
              downstream, which is also what makes it look alive.
     GLITCHES the drawn front was quantised to whole stations and jumped
              a segment at a time. The leading ring is now planted at the
              exact live length.
     ZIG-ZAG  fallLine steers by a seven-way probe re-decided every step
              and saw-tooths on faceted ground; smoothPath() gives the
              momentum back, and each vertex now stands on the ground
              under itself instead of the one under the centreline.

   OWNER, 2026-08-15, sending two photographs — Fuego erupting at night
   and an Etna flow field at close range — "use these as, like, a bible...
   don't make it look geometric". The bible says three things the previous
   build did not do, and each got its own repair at its own site:

     LACE     the close-up is not bright plates on darkness, it is a DARK
              crust with a bright connected crack network through it. It is
              drawn as a TILED TEXTURE on the melt (laceTex): a ridge
              transform of three sines, filaments on the zero-crossings,
              plates between them, sampled per fragment and advected by
              sliding the uvs downstream. It lived in the vertex colours
              until 2026-09-01, where the station grid averaged it away —
              see the long note at laceTex().
     THE FAN  a flow FORKS. lavaFlow({branches:n}) arms fork points that
              spawn narrower child flows when the front reaches them, so
              a run ends in a fan of noses instead of one ruled ribbon.
              The outline is lobed (slow waves, not per-station noise) and
              the incandescent channel meanders between its own banks.
     THE VENT the crater is the brightest thing in the frame: ventGlow()
              is an opaque unlit spatter apron draped over the summit —
              white throat, orange shoulder, dark rim, hash-lobed
              coastline — replacing an additive disc that was see-through
              AND a perfect circle, the two forbidden words at once.

   OWNER, 2026-10-19: "fix magma" and "the ash... looks like 2D blocks...
   like separate clouds coming out of it". Two rebuilds, each with its
   notes at its site:

     THE MELT   is LIT now (Phong + a crack shader, meltMaterial): black-
                grey basalt plates that take the sun, with emissive Voronoi
                cracks that open with heat, tear wide in the fast core and
                at the front, shear along the banks and close as it cools.
     THE SKY    the column and the umbrella are ONE raymarched volume
                (THE PLUME VOLUME, after city/nukefx.js's mushroom cloud):
                no puff cards, no sprite edges, one draw call.

   The only TRANSPARENT thing in a lava flow here is the heat haze
   ABOVE it — additive sprites, never the flow itself — plus one or two
   pooled PointLights so the thing actually illuminates the hillside at
   night (core/lightpin.js budgets and pins the count, so this is safe).

   THE THREE KILL MODES ARE MODELLED AS WHAT THEY PHYSICALLY ARE:

     pyroclastic()  a ground-hugging density current: pulverised rock
                    and 400 C gas rolling DOWN the fall line far faster
                    than anything can run. Boiling, opaque, overlapping
                    billows with an incandescent basal fringe. Inside
                    the lane there is no survival mechanic — evacuation
                    is the mechanic.
     lahar()        wet concrete: a matte, chunky, boulder-carrying mud
                    river that seeks the valley instead of the fall
                    line, moves at river speed, drags what it catches,
                    and HARDENS in place into a permanent scar.
     ashLoad()      accumulation, not weather. A grid of quads whose
                    COVERAGE grows with the ash that has actually
                    landed on that cell — so the blanket creeps
                    downwind, and roofs carry a load a caller can read
                    back and price through the structural ledger.

   ALL FOUR TAKE THE SAME TWO ARGUMENTS and nothing about a game mode:
   `groundAt(x, z)` and `parent` (an Object3D). Hand them the arena's
   groundHeightAt + arena.root, or CBZ.floorAt + CBZ.scene, and they do
   not know or care which world they are in.

   Adoption is one line each (THE BLOCK LAW):
     const f = CBZ.volcanoFx.lavaFlow({ x, z, groundAt, parent, bearing });
     f.update(dt);  f.hitTest(px, pz);  f.dispose();

   Degrade-safe: every entry point returns a handle with the same shape
   (update/dispose/hitTest are always callable), so a caller never has
   to null-check anything but `CBZ.volcanoFx` itself.

   Determinism: shape jitter is CBZ.hash01 off world position, so the
   same vent carves the same channel on every client. Per-frame flicker
   is runtime-only FX and uses Math.random, which the doctrine allows.

   Flags: VOLCANO_PYRO · VOLCANO_LAHAR ·
   VOLCANO_ASH_LOAD. Ratchet: CBZ.volcanoAudit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  CBZ.CONFIG = CBZ.CONFIG || {};

  // Each is a genuine one-line revert of one hazard.
  if (CBZ.CONFIG.VOLCANO_PYRO == null) CBZ.CONFIG.VOLCANO_PYRO = true;
  if (CBZ.CONFIG.VOLCANO_LAHAR == null) CBZ.CONFIG.VOLCANO_LAHAR = true;
  /* VOLCANO_V3 (2026-08-23): the eruption gets its SKY back. One flag, three
     repairs, all in the caller (systems/disasters.js) plus the two builder
     options below (`fogless` on the column, `lobe` on the ash fall):
       COLUMN   the eruption column is the most dramatic silhouette in nature
                and ours was 60 m — barely twice the mountain, and the murk's
                linear fog ate its head. V3 stands it ~180 m over a 26 m peak
                and exempts its soot from scene fog (the nukefx precedent:
                the landmark must not dissolve in its own weather).
       ASH      the wedge, not the blanket — see the note below.
       DARK     ash blots the sun: as the deposit builds, the eruption's env
                walks toward darkness-at-noon instead of holding a fixed tint.
     False is the one-line revert to the 2026-08-16 build. */
  if (CBZ.CONFIG.VOLCANO_V3 == null) CBZ.CONFIG.VOLCANO_V3 = true;
  /* ASH IS BACK ON, because what was OFF was never the ledger — it was the
     BLANKET. The 2026-08-16 owner note ("the ash covering the map is not
     needed... the ash covers everything in a dumb way, idc if it's
     realistic") describes exactly what the caller was asking this field to
     do: `spread: 0.16` put a sixth of the axis rate on EVERY cell of the
     island, so the whole map greyed over at once and the deposit read as a
     screen filter, not a place. That is a parameter bug, not a reason to
     delete the one hazard that reaches everyone — and deleting it also
     deleted the roof-load collapses and the whole indoors-saves-you-until-
     the-roof-goes tension, which nobody complained about.
     V3 fixes the parameter: the fall is a DOWNWIND WEDGE (spread ~0.05,
     lobe exponent up), so the upwind half of the island keeps its own
     colour for the whole event and the grey is somewhere you can point at,
     walk out of, and watch roofs fail under. ?cfg_VOLCANO_ASH_LOAD=0 still
     kills the whole ledger on its own; with V3 off the old default-off
     stands, so the 2026-08-16 build is fully recoverable. */
  if (CBZ.CONFIG.VOLCANO_ASH_LOAD == null) CBZ.CONFIG.VOLCANO_ASH_LOAD = CBZ.CONFIG.VOLCANO_V3 !== false;

  const V = {};
  // live census for CBZ.volcanoAudit() — measured, never counted in source
  const census = { lava: 0, pyro: 0, lahar: 0, ash: 0, lights: 0, tris: 0, branches: 0, vent: 0, fountain: 0 };
  const LIVE = { lava: [], pyro: [], lahar: [], ash: [], vent: [], column: [], fountain: [], umbrella: [], bombs: [] };

  /* THE GPU PATH (three r187, WebGPU renderer): systems/gpufx.js is THE
     particle engine there, core/clusterlights.js the light engine. Under it
     the eruption's sprite cards and ribbons (all ShaderMaterials, which the
     node renderer cannot draw) become particles and real 3D rocks: the
     fountain's clots, the bombs' trails and landing dust, the phreatic
     blast's cock's-tail jets and base surge, and the density current's
     skin. The WebGL renderer keeps every one of today's builders exactly
     (gpu() is null there). See docs/plan/three-r187.md, THE FIRE ENGINES. */
  function gpu() { const g = CBZ.gpuParticles; return g && g.on ? g : null; }
  function clight(o) { const C = CBZ.clusterLights; return C && C.on ? C.add(o) : null; }
  function h01(x, z, salt) { return CBZ.hash01 ? CBZ.hash01(x, z, salt | 0) : 0.5; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function q(lo, hi) { return CBZ.qScale ? CBZ.qScale(lo, hi) : hi; }
  function qi(lo, hi) { return Math.max(1, Math.round(q(lo, hi))); }
  const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();

  // hex ramp: three stops, t in 0..1
  function ramp3(t, a, b, c, out) {
    t = clamp(t, 0, 1);
    if (t < 0.5) { _c1.setHex(a); _c2.setHex(b); return out.copy(_c1).lerp(_c2, t * 2); }
    _c1.setHex(b); _c2.setHex(c); return out.copy(_c1).lerp(_c2, (t - 0.5) * 2);
  }

  function flatGround() { return 0; }

  /* ---- ONE SOFT RADIAL TEXTURE for every additive glow in this file.
     Built once, shared by heat haze and by the pyroclastic front's dust,
     so the whole volcano costs exactly one texture upload. ---- */
  /* ---- THE ASH PATCH SHAPE, AS AN ALPHA CUTOUT. -----------------------
     OWNER, 2026-08-13: "floating flat gray squares all around". They floated
     because the quads were horizontal (fixed at the writer), and they were
     SQUARES because a four-vertex quad has four straight edges and nothing
     was hiding them. Below full coverage the patches do not touch, so a light
     dusting rendered as a few thousand rotated tiles lying on the grass.

     A deposit's boundary is eroded, not ruled. This is a white texture whose
     ALPHA is a lumpy blob, cut out with alphaTest — so the patch keeps a hard
     opaque edge (no blending, no sorting, no double-darkening across five
     thousand overlapping quads) but that edge is an irregular coastline
     instead of a straight line. Same geometry, same one draw call; the square
     simply stops being a square.
     -------------------------------------------------------------------- */
  /* 2026-10-31: the lobes were soft discs, cut at 0.45 — every patch came
     out a smooth cartoon cloud with a ruled-by-compass outline, pale blobs
     pasted on the cone. A deposit's edge is FRAYED: wind-sorted grit thins
     out into streaks and pinholes. The cutout is now a radial falloff
     eroded by three octaves of value noise, so the alphaTest edge is ragged
     with holes near the rim, and the RGB carries a grain the vertex colour
     multiplies (the patch is no longer one flat grey). 128 px, built once. */
  let _ashTex = null;
  function ashTex() {
    if (_ashTex) return _ashTex;
    const S = 128, cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const g = cv.getContext("2d");
    const img = g.createImageData(S, S), D = img.data;
    function vn(x, y, f, s2) {
      const X = x * f, Y = y * f, ix = Math.floor(X), iy = Math.floor(Y);
      let fx = X - ix, fy = Y - iy;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const w = f | 0;                      // wraps: the tile is seamless per octave
      const a = ihash(ix % w, iy % w, s2), b = ihash((ix + 1) % w, iy % w, s2);
      const c = ihash(ix % w, (iy + 1) % w, s2), d = ihash((ix + 1) % w, (iy + 1) % w, s2);
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    }
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const u = px / S, v = py / S;
        const dx = u - 0.5, dy = v - 0.5, d = Math.sqrt(dx * dx + dy * dy) * 2;
        const n = 0.5 * vn(u, v, 4, 611) + 0.32 * vn(u, v, 9, 612) + 0.18 * vn(u, v, 23, 613);
        const al = clamp((1 - Math.pow(d, 1.6)) * 1.15 + (n - 0.5) * 1.05, 0, 1);
        const gr = 0.8 + 0.2 * vn(u, v, 31, 614) + 0.06 * (n - 0.5);
        const o = (py * S + px) * 4, L = clamp(gr, 0, 1) * 255;
        D[o] = D[o + 1] = D[o + 2] = L | 0; D[o + 3] = (al * 255) | 0;
      }
    }
    g.putImageData(img, 0, 0);
    _ashTex = new THREE.CanvasTexture(cv);
    return _ashTex;
  }

  let _glowTex = null;
  function glowTex() {
    if (_glowTex) return _glowTex;
    const S = 64, cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const g = cv.getContext("2d");
    const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    rg.addColorStop(0, "rgba(255,255,255,1)");
    rg.addColorStop(0.35, "rgba(255,222,170,0.62)");
    rg.addColorStop(1, "rgba(255,180,110,0)");
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    _glowTex = new THREE.CanvasTexture(cv);
    return _glowTex;
  }

  /* ============================================================
     THE FALL LINE — the one piece of terrain reasoning the whole
     file shares, and the reason a hazard READS as obeying the
     mountain instead of being drawn on top of it.

     Water, lava, ash-avalanches and mud all go the same way: the
     steepest way down. So this walks the height field, probing a fan
     of headings each step and steering toward the lowest one, with a
     turn rate that is the ONE difference between the hazards:

       lava / pyroclastic   turn 0.45 — momentum-carrying, they run
                            fairly straight down the cone's face
       lahar (channel:true) turn 0.8  — water-like, it hunts the
                            valley and will follow it around a bend

     Returns { pts:[{x,z,y}], seg (m), total (m) } — pts[0] is the vent.
     ============================================================ */
  function fallLine(o) {
    o = o || {};
    const groundAt = o.groundAt || flatGround;
    const step = o.step > 0 ? +o.step : 3;
    const count = Math.max(2, Math.round(o.count || 24));
    const turn = o.channel ? 0.8 : (o.turn != null ? +o.turn : 0.45);
    const wander = o.wander != null ? +o.wander : 0.16;
    const salt = o.salt | 0;
    // how far ahead the fan looks: a step ahead by default; a viscous flow
    // that must find the valley floor looks further (o.probe)
    const probe = Math.max(step * 1.15, o.probe > 0 ? +o.probe : 0);
    let x = +o.x || 0, z = +o.z || 0;
    let b = o.bearing;
    if (b == null) {
      // no bearing given: pick the steepest descent over the full circle
      let bestH = 1e9;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const hh = groundAt(x + Math.cos(a) * probe, z + Math.sin(a) * probe);
        if (hh < bestH) { bestH = hh; b = a; }
      }
      if (b == null) b = 0;
    }
    const pts = [{ x: x, z: z, y: groundAt(x, z) }];
    for (let i = 1; i < count; i++) {
      // fan of candidate headings inside +-52 degrees of the current one.
      // THE TIE-BREAK IS LOAD-BEARING: on FLAT ground every probe returns the
      // same height, and a first-wins scan then turns hard to one side every
      // step and spirals the flow into a snail shell. The epsilon penalty on
      // |k| makes "straight on" win any tie, so a flow that reaches the plain
      // simply runs out in the direction it arrived.
      let best = b, bestH = 1e9;
      for (let k = -3; k <= 3; k++) {
        const a = b + (k / 3) * 0.91;
        const hh = groundAt(x + Math.cos(a) * probe, z + Math.sin(a) * probe)
          + Math.abs(k) * 1e-4;
        if (hh < bestH) { bestH = hh; best = a; }
      }
      // steer, then a hash-stable wobble so two flows off the same peak
      // are different rivers and not two copies of one ruler
      let d = best - b;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      b += d * turn + (h01(x, z, salt + i) - 0.5) * wander;
      x += Math.cos(b) * step;
      z += Math.sin(b) * step;
      pts.push({ x: x, z: z, y: groundAt(x, z) });
    }
    return { pts: pts, seg: step, total: step * (count - 1) };
  }
  V.fallLine = fallLine;

  /* ---- SMOOTH THE WALK -------------------------------------------------
     OWNER, 2026-08-13: the magma "doesn't flow like magma, it just glitches
     down weirdly and zig zaggy".

     Half of that is right here. fallLine steers by probing a fan of seven
     headings against the height field and taking the lowest — a decision
     that is QUANTISED to seven directions and re-taken from scratch every
     step. On a faceted low-poly cone the winner alternates between two
     neighbouring probes step after step, and the walk saw-tooths: a
     ruler-straight zig, then a zag, then a zig. Nothing downstream can hide
     it, because the ribbon is built ON these points.

     A fluid has momentum and cannot corner like that, so the walk gets it
     back afterwards: two passes of a [1 2 1] filter on x/z, endpoints
     pinned (the vent must not move), then every point re-seated on the
     ground it now sits over. The line still goes where the mountain sends
     it — it just stops changing its mind twice a metre.

     Arc length shrinks a percent or two under the filter. That is fine and
     deliberately not corrected: pathAt() and pathCoord() BOTH address the
     polyline as `index * seg`, so they stay consistent with each other, and
     a flow whose front is 2% slower than its nominal speed is a flow.
     ---------------------------------------------------------------------- */
  function smoothPath(path, passes, groundAt) {
    const P = path.pts;
    if (!P || P.length < 3) return path;
    for (let k = 0; k < (passes || 1); k++) {
      let px = P[0].x, pz = P[0].z;               // the pre-filter neighbour
      for (let i = 1; i < P.length - 1; i++) {
        const cx = P[i].x, cz = P[i].z;
        P[i].x = cx * 0.5 + (px + P[i + 1].x) * 0.25;
        P[i].z = cz * 0.5 + (pz + P[i + 1].z) * 0.25;
        px = cx; pz = cz;
      }
    }
    for (let i = 0; i < P.length; i++) P[i].y = groundAt(P[i].x, P[i].z);
    return path;
  }
  V.smoothPath = smoothPath;

  // arc-length sample of a fall line at distance s (metres from the vent)
  function pathAt(path, s, out) {
    const P = path.pts, seg = path.seg;
    if (s <= 0) { out.set(P[0].x, P[0].y, P[0].z); return out; }
    const fi = s / seg, i = Math.floor(fi);
    if (i >= P.length - 1) { const p = P[P.length - 1]; out.set(p.x, p.y, p.z); return out; }
    const t = fi - i, a = P[i], b2 = P[i + 1];
    out.set(a.x + (b2.x - a.x) * t, a.y + (b2.y - a.y) * t, a.z + (b2.z - a.z) * t);
    return out;
  }
  V.pathAt = pathAt;

  // signed along/perp coordinates of (x,z) against the polyline, live length only
  function pathCoord(path, x, z, liveLen) {
    const P = path.pts, seg = path.seg;
    const nMax = Math.min(P.length - 1, Math.max(1, Math.ceil((liveLen == null ? 1e9 : liveLen) / seg)));
    let bestPerp = 1e9, bestS = -1;
    for (let i = 0; i < nMax; i++) {
      const a = P[i], b2 = P[i + 1];
      const dx = b2.x - a.x, dz = b2.z - a.z;
      const L2 = dx * dx + dz * dz || 1;
      let t = ((x - a.x) * dx + (z - a.z) * dz) / L2;
      t = clamp(t, 0, 1);
      const px = a.x + dx * t, pz = a.z + dz * t;
      const perp = Math.hypot(x - px, z - pz);
      if (perp < bestPerp) { bestPerp = perp; bestS = (i + t) * seg; }
    }
    return { s: bestS, perp: bestPerp };
  }
  V.pathCoord = pathCoord;

  /* ============================================================
     LAVA FLOW — a molten river under a chilling lid.

     OWNER, 2026-08-13: "the magma has black on it and doesn't flow like
     magma". Both halves were true of the first build and both had one
     cause: the incandescence was GEOMETRY.

     The channel was its own narrow mesh, 16-50% of the flow's HALF width —
     8 to 25% of the ribbon — so seven eighths of every flow was the dark
     basalt crust and the thing read as a black snake with an orange pin
     stripe down it. And because the melt was a shape rather than a state,
     nothing about it could move: the crust could only cool, so a flow that
     had finished growing was a painted rock.

     So the melt stopped being a mesh and became a FIELD. Both meshes now
     share one footprint and one set of columns; what decides whether a
     given square metre is glowing rock or chilled lid is a smooth function
     of (distance down the flow, distance across it, TIME) — and the time
     term advects downstream at the surface velocity. Plates of cooled crust
     ride down the channel, tear open, and let the melt through, which is
     what a basaltic channel actually does and what "flowing" looks like at
     any frame rate. It costs three sines a vertex and no geometry at all.

       CRUST   MeshPhongMaterial (shininess 0, flatShading) — LIT, opaque,
               full width. It is the levees, the thickness, and the only
               part of the flow that answers to the sun.
       MELT    MeshBasicMaterial — UNLIT (= incandescent), opaque, inset to
               0.82 so the lit levees show along both banks. Its vertex
               colours carry the whole story: molten where the lid has torn,
               dark where it has welded, white-yellow at the vent, dull red
               at the toe.
     ============================================================ */
  /* THE GRID HAS TO BE FINE ENOUGH TO HOLD THE PATTERN, and the first cut of
     the lid field was not: at one station every ~5 m the along-flow term
     advanced 2.2 radians a step, so a wave meant to draw crust plates was
     sampled three times a cycle and linear interpolation smeared what was
     left into a gradient. The flow came out a smooth glowing tube — the
     owner's black ribbon swapped for a neon one, with no more structure than
     it had before. Nine columns and a station every ~2.2 m give roughly seven
     samples per plate, which is the point at which the plates exist. */
  const LAVA_COLS = 9;              // columns across a broad flow
  /* THE SECOND COLUMN SITS ON THE LEVEE, not halfway down the skirt. The
     crust's crown now rolls to the ground at |u| = 1 with a levee ridge bumped
     up at 0.87 (see ring()) — and a ridge nothing samples is not drawn, it is
     just a linear ramp between the vertices either side of it. Moving 0.78 to
     0.87 costs nothing and is the difference between a channel with banks and
     a sheet with a bevel. */
  const LAVA_U = [-1, -0.87, -0.55, -0.3, 0, 0.3, 0.55, 0.87, 1];
  /* A THREAD DOES NOT NEED NINE COLUMNS. Once the flows narrowed to match the
     reference photograph, nine columns over two metres of width was a vertex
     every twenty centimetres — detail no camera can resolve, on nine times as
     many flows. Narrow flows take the five-column table; the grid across the
     ribbon only has to carry the channel's meander, and the plates ride along
     the LENGTH, where the resolution still matters. */
  const LAVA_COLS_N = 5;
  const LAVA_U_N = [-1, -0.55, 0, 0.55, 1];
  const MELT_INSET = 0.82;          // the lit crust shows outboard of this
  /* ============ THE PALETTE IS AUTHORED IN *LINEAR* LIGHT ==============
     2026-09-01: the shipped flow photographed as a smooth PALE GOLD PLASTIC
     RAMP — no dark crust anywhere, no lace, ruler-straight banks. Half of
     that was one number nobody had ever computed: WHAT THESE HEXES ACTUALLY
     BECOME ON SCREEN. r128's Color.setHex does no colour conversion, so a
     vertex colour is a LINEAR value; core/renderer.js then runs ACES +
     the RENDER_GRADE_V1 contrast/sat/lift grade at exposure 1.16 and encodes
     to sRGB. That chain LIFTS enormously. Measured, stop by stop:

         authored      on screen            what it read as
         0xff9226  ->  rgb(252,222,141)     pale gold          (was MELT_C)
         0xc73e03  ->  rgb(254,169,0)       bright orange      (was MELT_B)
         0x241d19  ->  rgb(123,105,95)      MID GREY           (was the lid!)
         0x2a2320  ->  rgb(135,119,113)     mid grey           (was CRUST_A)

     A "dark basalt" authored as 0x241d19 arrives as mid grey; every crust
     stop in the file was a light stop wearing a dark hex. So the whole
     palette is re-authored against the measured transform instead of against
     the swatch, and every stop below carries the screen colour it MEASURES
     to. If the tone map or the exposure ever moves, these move with it —
     re-measure, do not eyeball. (Deriving them is ~30 lines: linear -> ACES
     -> the grade in installToneMap() -> sRGB encode.)
     ===================================================================== */
  // LIT crust (Phong, so multiply by irradiance — the eruption sun is
  // 0.5 x 0xd9714a and the hemi 0x9c7461, ~(0.62,0.40,0.30) on an up-face).
  // A: the levee lip, genuine black basalt.  B: the levee body.  C: the
  // scorched inboard rock that only shows at the nose and the melt's banks.
  //   A -> rgb(38,22,22)   B -> rgb(61,36,30)   C -> rgb(126,54,28)  (lit)
  const CRUST_A = 0x0e0a06, CRUST_B = 0x181310, CRUST_C = 0x3e2013;
  /* THE MELT RAMP, and it is a TEMPERATURE ramp now, not a brightness ramp:
       A  the dull red of a cooling toe / a dying seam   rgb(143,23,2)
       B  the open channel while it is moving            rgb(219,64,0)
       C  the incandescent lace and the vent apron       rgb(255,180,66)
     C is as far as this ramp goes on purpose: the white-yellow throat is
     ventGlow's, and a melt that reaches white is the pale-gold slab again. */
  const MELT_A = 0x300701, MELT_B = 0x6a1004, MELT_C = 0xd8480f;

  /* ============ THE MELT IS A CRUST WITH CRACKS IN IT ==================
     OWNER, 2026-10-19: "fix magma". What shipped was an unlit orange ribbon
     with a sine-ridge "lace" multiplied into it: every dark part of the flow
     was UNLIT dark orange, so the crust never caught the sun and the whole
     thing read as one glowing strip with a pattern printed on it.

     The reference (Kilauea fissure 8 channel 2018, Fagradalsfjall 2021,
     Etna and Nyiragongo flow fields) is the other way round:
       - the surface is a LID: black-grey basalt crust, LIT like any rock,
         with a dull sheen where it is fresh;
       - what glows is what shows THROUGH it: bright orange-yellow cracks
         between crust plates, wider and hotter where the flow is fast and
         fresh, closing to thin red seams as it cools;
       - the fast middle of a fed channel stays torn open (incandescent,
         with rafts of crust riding it), the margins weld over;
       - the front and the vent are brightest: freshly broken rock;
       - the crust plates shear past each other along the banks.

     So the melt mesh is a lit MeshPhongMaterial now, and the crack network
     is a real cellular field instead of three sines:
       TEXTURE  512^2 tileable Voronoi, R = distance to the nearest plate
                edge (F2 - F1, 0 on a crack), G = a per-plate random,
                B = a finer second generation of cracks inside the plates.
                Built in slices during the warning, like before.
       SHADER   onBeforeCompile on the Phong program. The vertex colour stops
                being a colour and carries three smooth fields: r = heat
                envelope (vent, front, channel core), g = surface speed
                across the channel, b = how cooled this stretch is. Per
                fragment: crack width opens with heat and closes with
                cooling, the core tears open, plate rims glow beside the
                cracks, and the crust is albedo for the scene's own lights.
                Two crack layers crossfade on a 6 s cycle so the plates SHEAR
                (centre faster than banks) without the texture stretching.
     Opaque, as ever: incandescence is emission, never alpha.
     ===================================================================== */
  const LACE_W = 20, LACE_L = 24;       // metres the texture spans
  let _laceTex = null, _lace = null;
  function ihash(i, j, s) {
    let h = (i * 374761393 + j * 668265263 + s * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  // one jittered feature point per cell of a periodic NX x NY grid
  function vorGrid(NX, NY, salt) {
    const n = NX * NY, fx = new Float32Array(n), fy = new Float32Array(n), id = new Float32Array(n);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      fx[k] = 0.12 + 0.76 * ihash(i, j, salt);
      fy[k] = 0.12 + 0.76 * ihash(i, j, salt + 1);
      id[k] = ihash(i, j, salt + 2);
    }
    return { NX: NX, NY: NY, fx: fx, fy: fy, id: id };
  }
  function laceBegin() {
    const S = 512;
    // plates ~2.2 m across x ~2.7 m along; the fine cracks ~0.9 m
    _lace = { S: S, D: new Uint8Array(S * S * 4), row: 0, A: vorGrid(9, 9, 7101), B: vorGrid(22, 26, 7301) };
  }
  // F2 - F1 (0 on a cell edge) and the nearest cell's random
  const _vor = { e: 0, id: 0 };
  function voronoi(u, v, G) {
    const NX = G.NX, NY = G.NY;
    const iu = Math.floor(u), iv = Math.floor(v);
    let f1 = 9, f2 = 9, id = 0;
    for (let dj = -1; dj <= 1; dj++) {
      const cj = iv + dj, wj = ((cj % NY) + NY) % NY;
      for (let di = -1; di <= 1; di++) {
        const ci = iu + di, k = wj * NX + (((ci % NX) + NX) % NX);
        const ax = ci + G.fx[k] - u, ay = cj + G.fy[k] - v;
        const d = ax * ax + ay * ay;
        if (d < f1) { f2 = f1; f1 = d; id = G.id[k]; }
        else if (d < f2) f2 = d;
      }
    }
    _vor.e = Math.sqrt(f2) - Math.sqrt(f1); _vor.id = id;
    return _vor;
  }
  function laceRows(n) {
    const L = _lace, S = L.S, D = L.D;
    const end = Math.min(S, L.row + n);
    const TAU = 6.2831853, A = L.A, B = L.B;
    for (let py = L.row; py < end; py++) {
      const y = py / S;
      for (let pxi = 0; pxi < S; pxi++) {
        const x = pxi / S;
        // a periodic warp (integer cycles per tile) so no edge runs straight
        const wx = 0.30 * Math.sin(TAU * (2 * y + x) + 1.3) + 0.16 * Math.sin(TAU * (5 * x - 3 * y) + 0.4);
        const wy = 0.30 * Math.sin(TAU * (2 * x - y) + 2.1) + 0.16 * Math.sin(TAU * (4 * y + 3 * x) + 4.0);
        const a = voronoi(x * A.NX + wx, y * A.NY + wy, A);
        const e1 = a.e, id = a.id;
        const b = voronoi(x * B.NX + wx * 1.7, y * B.NY + wy * 1.7, B);
        const o = (py * S + pxi) * 4;
        D[o] = Math.min(255, (e1 * 2.1 * 255) | 0);
        D[o + 1] = (id * 255) | 0;
        D[o + 2] = Math.min(255, (b.e * 2.1 * 255) | 0);
        D[o + 3] = 255;
      }
    }
    L.row = end;
    return end >= S;
  }

  /* the melt's temperature ramp, LINEAR (r128 Color.setHex does no
     conversion), measured on screen through the shipped tone map:
       A 0x300701 -> rgb(143,23,2)   a dull red seam
       B 0x6a1004 -> rgb(219,64,0)   the open channel
       C 0xd8480f -> rgb(255,180,66) incandescent cracks
       W            yellow-white     freshly broken rock: front and vent only */
  function lin3(hex) { _c1.setHex(hex); return "vec3(" + _c1.r.toFixed(4) + "," + _c1.g.toFixed(4) + "," + _c1.b.toFixed(4) + ")"; }
  const MELT_PARS = [
    "uniform float uCyc;",
    "uniform float uShear;",
    "uniform float uFlick;",
    "vec3 meltRamp(float t) {",
    "  vec3 c = mix(vec3(0.0), " + lin3(MELT_A) + ", smoothstep(0.02, 0.28, t));",
    "  c = mix(c, " + lin3(MELT_B) + ", smoothstep(0.22, 0.55, t));",
    "  c = mix(c, " + lin3(MELT_C) + ", smoothstep(0.5, 0.82, t));",
    "  c = mix(c, vec3(1.25, 0.72, 0.28), smoothstep(0.84, 1.0, t));",
    "  return c;",
    "}",
    // one crack layer: x = how much melt shows, y = plate-rim warmth, z = plate random
    "vec3 meltLayer(vec4 tx, float heat, float cool, float sp) {",
    "  float edge = tx.r, fine = tx.b, rnd = tx.g;",
    "  float w = mix(0.07, 0.5, heat * heat) * (1.0 - 0.7 * cool);",
    "  float crack = 1.0 - smoothstep(w * 0.45, w + 0.05, edge);",
    "  float wf = 0.2 * heat * (1.0 - cool);",
    "  float fc = (1.0 - smoothstep(wf * 0.4, wf + 0.03, fine)) * step(0.01, wf) * 0.65 * smoothstep(0.15, 0.5, edge);",
    // the fast core is torn open, and rafts of crust ride it
    "  float open = smoothstep(0.68, 0.95, heat * (0.55 + 0.45 * sp) + (rnd - 0.5) * 0.45);",
    "  float melt = max(max(crack, fc), open);",
    "  float rim = (1.0 - smoothstep(w, w + 0.24, edge)) * (1.0 - melt);",
    "  return vec3(melt, rim, rnd);",
    "}",
  ].join("\n");
  const MELT_FRAG = [
    "float heatV = clamp(vColor.r, 0.0, 1.0);",
    "float spV = clamp(vColor.g, 0.0, 1.0);",
    "float coolV = clamp(vColor.b, 0.0, 1.0);",
    "float p1 = fract(uCyc), p2 = fract(uCyc + 0.5);",
    "float w1 = 1.0 - abs(2.0 * p1 - 1.0);",
    "float shK = uShear * max(spV - 0.3, 0.0);",
    // each layer's shear is measured from the MIDDLE of its cycle, where its
    // weight peaks (w1 = 1 at p1 = 0.5): the layer on screen is the one that
    // is least stretched, and the wrap at p = 0/1 happens at weight zero
    "vec3 L1 = meltLayer(texture2D(map, vUv - vec2(0.0, shK * (p1 - 0.5))), heatV, coolV, spV);",
    "vec3 L2 = meltLayer(texture2D(map, vUv + vec2(0.5, 0.37) - vec2(0.0, shK * (p2 - 0.5))), heatV, coolV, spV);",
    "vec3 Lm = mix(L2, L1, w1);",
    "float meltK = Lm.x;",
    // what shows through is as hot as the stretch it is in; plate rims and
    // fresh crust carry a dull red of their own until they cool
    "float tMelt = meltK * smoothstep(0.02, 0.3, heatV) * (0.5 + 0.5 * heatV);",
    // (the plate's own body glow is a whisper: at 0.22 every plate came out
    // a warm brown and the crust read as varnished wood, not black rock)
    "float tPlate = (Lm.y * 0.42 * heatV + heatV * 0.07 * (1.0 - coolV) * (0.5 + 0.5 * Lm.z)) * (1.0 - meltK);",
    "float tGlow = max(tMelt, tPlate);",
    "totalEmissiveRadiance = meltRamp(tGlow) * uFlick;",
    // the crust: dark basalt, a little warmer where fresh, lit by the scene
    "vec3 crustC = mix(vec3(0.060, 0.054, 0.050), vec3(0.105, 0.094, 0.086), Lm.z) * mix(vec3(1.08, 0.94, 0.86), vec3(1.0), coolV);",
    "diffuseColor.rgb = max(crustC * (1.0 - meltK), vec3(0.0));",
  ].join("\n");
  function meltMaterial() {
    const mat = new THREE.MeshPhongMaterial({
      map: laceTex(), vertexColors: true, flatShading: true,
      shininess: 14, specular: 0x14120f,
      side: THREE.DoubleSide, fog: true,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    const uni = { uCyc: { value: 0 }, uShear: { value: 0 }, uFlick: { value: 1 } };
    mat.userData.melt = uni;
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uCyc = uni.uCyc;
      sh.uniforms.uShear = uni.uShear; sh.uniforms.uFlick = uni.uFlick;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\n" + MELT_PARS)
        .replace("#include <map_fragment>", MELT_FRAG)
        .replace("#include <color_fragment>", "")
        // glowing melt has no sheen; the crust keeps its dull one
        .replace("#include <specularmap_fragment>", "float specularStrength = 1.0 - meltK;");
    };
    mat.customProgramCacheKey = function () { return "volcano-melt-2"; };
    return mat;
  }
  function laceTex() {
    if (_laceTex) return _laceTex;
    if (!_lace) laceBegin();
    laceRows(_lace.S);
    const tx = new THREE.DataTexture(_lace.D, _lace.S, _lace.S, THREE.RGBAFormat);
    tx.needsUpdate = true;
    _lace = null;
    // LINEAR encoding on purpose: this is a MULTIPLIER, not a colour, and
    // r128's mapTexelToLinear would gamma-decode it if we said sRGB.
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx.generateMipmaps = true;
    // the flow is nearly always seen at a grazing angle down a cone, which is
    // exactly the case trilinear filtering blurs into mush. r128 clamps this
    // to the device's maximum at upload, so nothing here asks the GPU (the
    // query was a pipeline sync inside the frame the lace finished)
    tx.anisotropy = 4;
    _laceTex = tx;
    return _laceTex;
  }
  /* V.prewarm(ms): spend up to `ms` this frame building what the first lava
     will need. Returns true when there is nothing left to build. */
  V.prewarm = function (ms) {
    // the plume's program links on a hidden throwaway while the mountain only steams
    if (!_plumeWarm) plumeWarm();
    if (_laceTex) return true;
    if (!_lace) laceBegin();
    const t0 = performance.now(), budget = ms > 0 ? +ms : 3;
    while (_lace.row < _lace.S && performance.now() - t0 < budget) laceRows(4);
    if (_lace.row >= _lace.S) laceTex();
    return !!_laceTex;
  };

  V.lavaFlow = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const width = o.width > 0 ? +o.width : 5.5;
    const halfW = width * 0.5;
    const narrow = width < 4.2;
    const COLS = narrow ? LAVA_COLS_N : LAVA_COLS;
    const UU = narrow ? LAVA_U_N : LAVA_U;
    const len = o.len > 0 ? +o.len : 40;
    const speed = o.speed > 0 ? +o.speed : 5;
    const salt = o.salt != null ? (o.salt | 0) : 4711;
    /* Station spacing used to be set by the LID — enough samples per plate
       to draw the crack network. The lace is a texture now, sampled per
       fragment, so the grid only has to carry SMOOTH things: the bed under
       each vertex, the width's lobes, and the temperature envelope. 2.3-2.8 m
       is what those want. (Tying it to the flow's width instead, as the very
       first cut did, put a narrow thread on a 0.8 m grid and paid for
       thirty-five stations to draw two metres of rock.) */
    const seg = clamp(width * 0.38, 2.3, 2.8);
    /* A STATION EVERY seg METRES IS A DECISION EVERY seg METRES. Halving the
       wander and the turn rate (against fallLine's 0.45/0.16 defaults) is the
       other half of the anti-zig-zag fix: lava has momentum and a metre of
       lateral wobble per four metres travelled is not momentum, it is noise.
       smoothPath then files off what survives. */
    /* LAVA LEAVES A RIM THROUGH ITS LOWEST NOTCH. The caller hands a
       bearing off the rim; the flow looks a few metres down a +-0.5 rad fan
       and takes the lowest heading, which on the stratovolcano is the head
       of the nearest barranco — so the flow is IN a valley from its first
       station instead of draping a ridge and having to slide off it. */
    let bearing0 = o.bearing;
    if (bearing0 != null) {
      let bestH = 1e9, best = bearing0;
      // +-0.8 rad, 10 m out: wide enough to always reach the head of a
      // barranco (the island's run every ~60 degrees), never a full turn
      for (let k = -8; k <= 8; k++) {
        const a = bearing0 + k * 0.1;
        const hh = groundAt(o.x + Math.cos(a) * 10, o.z + Math.sin(a) * 10) + Math.abs(k) * 0.02;
        if (hh < bestH) { bestH = hh; best = a; }
      }
      bearing0 = best;
    }
    const path = smoothPath(fallLine({
      x: o.x, z: o.z, groundAt: groundAt, bearing: bearing0,
      step: seg, count: Math.ceil(len / seg) + 1, salt: salt,
      /* LAVA FINDS THE VALLEY FLOOR. Looking one station ahead the fan only
         ever saw the radial slope of the cone and the flow came straight
         down whatever ridge it was born on; looking ~6 m ahead it feels the
         barranco walls on either side and settles into the floor, which is
         where every real flow on a stratovolcano ends up. */
      turn: 0.5, wander: 0.04, probe: 6,
    }), 2, groundAt);
    const N = path.pts.length;

    /* ---- BRANCHING — THE FAN --------------------------------------------
       The reference close-up is not a ribbon: it is an anastomosing FIELD,
       a stem that forks into lobes that fork again, and the fan of noses at
       the bottom is half of what makes it read as fluid finding its own way
       rather than as a drawn stripe. `branches: n` arms up to n fork points
       along the run; when the front actually REACHES one, a narrower child
       flow is born there on a diverging bearing and steered by the same
       mountain. Children are real lavaFlows — they register in the audit,
       their hitTest is this handle's hitTest (what glows kills), and they
       die with their parent. Deterministic: fork stations, sides and angles
       are all h01 off world position, so every client grows the same tree.
       LIVE.lava is capped before a spawn so a pathological cone cannot fork
       itself into a frame drop. ---- */
    const branchN = o.branches > 0 ? Math.min(3, o.branches | 0) : 0;
    const branchPts = [];
    for (let bi = 0; bi < branchN; bi++) {
      const bt = 0.3 + 0.3 * bi + 0.16 * h01(o.x + bi * 13, o.z - bi * 7, salt + 77);
      branchPts.push({ at: Math.min(len * 0.86, len * bt), done: false });
    }
    const children = [];

    // ---- per-station shape, hashed off the station's own world position so
    //      the river's outline is identical on every client ----
    /* THE OUTLINE IS LOBED, NOT NOISY. The old width jitter was an
       independent hash per station — white noise at 2.3 m wavelength, which
       the eye reads as a ragged strip of the SAME average width. The bible
       photograph's flow necks and bellies: tens-of-metres waves where it
       narrows to a thread and then spills into a broad lobe. Two slow sines
       with hash-seeded phases give that; the per-station hash survives only
       as a small grain on top. */
    const wPh1 = h01(o.x, o.z, salt + 51) * 6.28;
    const wPh2 = h01(o.x, o.z, salt + 63) * 6.28;
    /* AND THE CHANNEL WANDERS BETWEEN ITS BANKS. The melt used to sit dead
       centre at every station, which made the bright core a stripe down the
       middle of a strip — geometry again. A real channel is pushed around by
       its own levees, so the inset footprint slides side to side on its own
       slow wave. Applied identically to the bed probe below and to ring(),
       or the meandering channel would float off its own bed. */
    const mPh = h01(o.x, o.z, salt + 71) * 6.28;
    const wProf = new Float32Array(N);     // half-width multiplier
    const hot0 = new Float32Array(N);      // incandescence at birth
    const meander = new Float32Array(N);   // channel offset, in u units
    for (let i = 0; i < N; i++) {
      const p = path.pts[i], u = i / (N - 1);
      // a flow LEAVES the vent narrow and FANS OUT as the ground flattens —
      // and along the way it necks and bellies on the two slow waves
      /* IN METRES, AND TWICE AS DEEP. Keyed on the station INDEX these waves
         changed wavelength every time `seg` moved, and at +-0.37 the outline
         was a straight strip with a wobble on it: the eye reads a margin as
         ruled unless the width actually HALVES somewhere. +-0.51 over a 24 m
         and a 10 m wave necks the flow to about half and spills it to about
         one and a half, which is the bible photograph's belly-and-neck. */
      const sm = i * seg;
      const lobe = 1 + 0.34 * Math.sin(sm * 0.26 + wPh1) + 0.17 * Math.sin(sm * 0.62 + wPh2);
      /* CONFINED ON THE CONE, SPREADING ON THE PLAIN. The width used to grow
         with distance alone, so a flood-width stem (6-14 m from the caller)
         was already ~9 m wide a third of the way down a 30 m cone: six of
         them skinned the whole mountain. What sets a lava flow's width is the
         GROUND: on a steep flank it is confined to its channel (a few metres,
         sitting in the barranco it found), and only where the slope eases
         does it spread into a broad lobe. So the local grade squeezes it —
         to ~0.3 of the caller's width on the upper cone — and the necking
         wave is damped there too (a channel between levees does not belly). */
      const pa = path.pts[Math.max(0, i - 1)], pb = path.pts[Math.min(N - 1, i + 1)];
      const grade = Math.max(0, pa.y - pb.y) / Math.max(0.5, Math.hypot(pb.x - pa.x, pb.z - pa.z));
      const steep = clamp((grade - 0.12) / 0.55, 0, 1);
      const sq = 1 - 0.7 * steep * steep * (3 - 2 * steep);
      const lobeK = 1 + (lobe - 1) * (1 - 0.6 * steep);
      wProf[i] = (0.62 + 0.6 * Math.pow(u, 0.7)) * sq * lobeK * (0.9 + 0.2 * h01(p.x, p.z, salt + 11));
      // temperature falls downstream — this is the whole colour story.
      // Gentled from 0.72: the toe of an ACTIVE flow is still ~1000 C rock
      // arriving from the vent, dull orange rather than near-black.
      hot0[i] = clamp(1.06 - 0.6 * u + (h01(p.x, p.z, salt + 37) - 0.5) * 0.16, 0.1, 1);
      meander[i] = 0.13 * Math.sin(i * 0.44 + mPh) + 0.05 * Math.sin(i * 1.03 + mPh * 2);
    }

    /* ---- THE BED, SOLVED ONCE ------------------------------------------
       The other half of "glitches down weirdly": every vertex across the
       ribbon used to take its height from the ground under the STATION
       CENTRE. On a cone that is wrong by the cross-slope times the half
       width — several metres on the steep upper face — so one bank of the
       flow hung in the air and the other was buried in the hillside, and
       the seam crawled as the flow turned. It looked like tearing because
       it was tearing.

       Each vertex now stands on the ground under ITSELF, floored at the
       channel centre's height so the sheet PONDS across a hollow instead of
       draping into it. The path never moves after construction, so this is
       solved once here and costs nothing per frame — the per-frame writer
       only adds the thickness on top.
       -------------------------------------------------------------------- */
    const cGY = new Float32Array(N * COLS);   // crust bed
    const mGY = new Float32Array(N * COLS);   // melt bed (inset)
    const grain = new Float32Array(N * COLS); // per-vertex rock grain
    const nX = new Float32Array(N), nZ = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p = path.pts[i];
      const a = path.pts[Math.max(0, i - 1)], b2 = path.pts[Math.min(N - 1, i + 1)];
      let nx = -(b2.z - a.z), nz = (b2.x - a.x);
      const nl = Math.hypot(nx, nz) || 1;
      nX[i] = nx / nl; nZ[i] = nz / nl;
      const hw = halfW * wProf[i];
      for (let c = 0; c < COLS; c++) {
        const u = UU[c], au = Math.abs(u), k = i * COLS + c;
        const x = p.x + nX[i] * u * hw, z = p.z + nZ[i] * u * hw;
        /* THE PONDING FLOOR IS FOR THE CHANNEL, NOT FOR THE LEVEE.
           `max(ground, centreline)` is what makes the sheet POND across a
           hollow instead of draping into it — right in the middle, wrong at
           the margin. Traversing a steep cone obliquely, one bank's ground is
           metres below the centreline, so the outer column was held up at the
           centreline's height and the flow hung off the hillside as a
           floating blade with a black underside (the night close-up caught it
           exactly). The floor now RELAXES to the real ground as |u| -> 1: the
           channel still ponds, and the levee lands on the rock it is running
           over. This is the other half of un-ruling the margin — a rolled-over
           lip that reaches the ground has no cast shadow to draw a line with. */
        const g = groundAt(x, z);
        cGY[k] = g + (Math.max(g, p.y) - g) * (1 - au * au);
        // the same wandering-channel offset ring() draws with — the centre
        // columns carry the full meander, the banks stay pinned
        const mu = u * MELT_INSET + meander[i] * (1 - au), amu = Math.abs(mu);
        const mx = p.x + nX[i] * mu * hw;
        const mz = p.z + nZ[i] * mu * hw;
        const mg = groundAt(mx, mz);
        mGY[k] = mg + (Math.max(mg, p.y) - mg) * (1 - amu * amu * amu);
        grain[k] = h01(x, z, salt + 5);
      }
    }

    // ---- CRUST: opaque, lit, flat-shaded, thickening ----
    const cPos = new Float32Array(N * COLS * 3);
    const cCol = new Float32Array(N * COLS * 3);
    const cIdx = new Uint16Array(Math.max(1, (N - 1) * (COLS - 1) * 6));
    let ii = 0;
    for (let i = 0; i < N - 1; i++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = i * COLS + c, b2 = a + 1, d = a + COLS, e = d + 1;
        cIdx[ii++] = a; cIdx[ii++] = d; cIdx[ii++] = b2;
        cIdx[ii++] = b2; cIdx[ii++] = d; cIdx[ii++] = e;
      }
    }
    const crustGeo = new THREE.BufferGeometry();
    crustGeo.setAttribute("position", new THREE.BufferAttribute(cPos, 3));
    crustGeo.setAttribute("color", new THREE.BufferAttribute(cCol, 3));
    crustGeo.setIndex(new THREE.BufferAttribute(cIdx, 1));
    /* r128 FACT: MeshLambertMaterial does NOT support flatShading — it warns
       and silently ignores it (flatShading lives on Phong/Standard/Normal).
       A crust that is not faceted is not a crust, so this is Phong with the
       specular term switched off: Lambert's diffuse look, with the flat
       normals that make the levees read as broken rock. */
    const crustMat = new THREE.MeshPhongMaterial({
      vertexColors: true, flatShading: true, shininess: 0, specular: 0x000000,
      side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    const crust = new THREE.Mesh(crustGeo, crustMat);
    crust.frustumCulled = false;
    crust.renderOrder = 2;
    parent.add(crust);

    // ---- MELT: opaque, UNLIT (= incandescent), same grid, inset footprint ----
    const kPos = new Float32Array(N * COLS * 3);
    const kCol = new Float32Array(N * COLS * 3);
    const kUv = new Float32Array(N * COLS * 2);   // where this vertex is in the lace
    const kIdx = new Uint16Array(Math.max(1, (N - 1) * (COLS - 1) * 6));
    ii = 0;
    for (let i = 0; i < N - 1; i++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = i * COLS + c, b2 = a + 1, d = a + COLS, e = d + 1;
        kIdx[ii++] = a; kIdx[ii++] = d; kIdx[ii++] = b2;
        kIdx[ii++] = b2; kIdx[ii++] = d; kIdx[ii++] = e;
      }
    }
    const chGeo = new THREE.BufferGeometry();
    chGeo.setAttribute("position", new THREE.BufferAttribute(kPos, 3));
    chGeo.setAttribute("color", new THREE.BufferAttribute(kCol, 3));
    chGeo.setAttribute("uv", new THREE.BufferAttribute(kUv, 2));
    chGeo.setIndex(new THREE.BufferAttribute(kIdx, 1));
    /* lit crust with emissive cracks (see meltMaterial): the vertex colour
       carries the smooth fields, the map carries the crack network. */
    const chMat = meltMaterial();
    const meltU = chMat.userData.melt;
    const chan = new THREE.Mesh(chGeo, chMat);
    chan.frustumCulled = false;
    chan.renderOrder = 3;
    parent.add(chan);

    /* ---- HEAT HAZE: the ONLY transparent thing here, and it floats ABOVE
       the rock rather than being made of it.

       AND IT HAS TO STAY OUT OF THE WAY. At opacity 0.3, additive, ten deep,
       at 1.6x the flow's own width, this was not a shimmer — it was an opaque
       orange sheet parked over the subject, and a camera brought close enough
       to photograph the magma ended up INSIDE it, which whited out the frame
       completely. Convection over a lava channel is a distortion you notice
       at the edges of things, not a light source: a third of the size and a
       third of the opacity. ---- */
    const hazeN = o.haze === false ? 0 : qi(2, Math.max(2, Math.min(5, Math.round(N * 0.22))));
    const hazeMat = new THREE.SpriteMaterial({
      map: glowTex(), color: 0xff8636, transparent: true, opacity: 0.06,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    });
    const haze = [];
    for (let i = 0; i < hazeN; i++) {
      const s = new THREE.Sprite(hazeMat);
      s.scale.set(width * 0.6, width * 0.6, 1);
      s.renderOrder = 8;
      s.visible = false;
      parent.add(s);
      haze.push({ sp: s, u: (i + 0.5) / hazeN, ph: Math.random() * 6.28 });
    }

    // ---- POOLED LIGHT: budget-conscious, and the reason a night eruption
    //      paints the hillside instead of floating on it ----
    let light = null;
    if (o.light !== false) {
      light = new THREE.PointLight(0xff6a1e, 0, Math.max(24, width * 6), 2);
      light.castShadow = false;
      parent.add(light);
      census.lights++;
    }

    let adv = Math.min(seg * 1.05, len);   // metres of flow laid down
    let age = 0, dead = false, lidT = 0, lastSt = -1;
    /* THE QUENCH — what happens when the eruption stops feeding this flow.
       quenchT < 0 is a live river. quench() starts the clock: over ~8 s the
       front stalls, the advection phase winds down (a chilling surface stops
       travelling), the melt dies to near-black rock with the last ember
       seams in the deepest cracks, the haze and the pooled light fade out.
       Fully settled, update() becomes a no-op and the flow just STANDS
       there as dark crusted rock — which is the vulcanology (supply stops,
       THEN it chills black) and the fix for the old endEruption pop, where
       a glowing river vanished from the hillside in a single frame. phT
       replaces `age` in the phase term so the wind-down actually slows the
       lace instead of just dimming it. */
    let quenchT = -1, phT = 0, settled = false;
    const QUENCH_SECS = 8;
    /* LAVA IS VISCOUS, SO ITS FRONT SPEED IS THE SLOPE'S. A Bingham fluid
       moves at a rate set by gravity resolved along the bed against a yield
       strength and a viscosity that both climb as the flow loses heat: it
       pours down the steep upper cone, slows to a crawl on the apron and
       stalls on the flat, while the front thickens. So the nose advances at
       `speed` scaled by the local grade under it (0.5x on the flat to 1.6x
       on the steep cone) and by how far it has run (cooling stiffens it).
       `bornT` records when the front actually reached each station, so the
       crust's age — and its colour — follow the real arrival, not a
       constant-speed guess. */
    const bornT = new Float32Array(N).fill(-1);
    bornT[0] = 0; if (N > 1) bornT[1] = 0;
    let frontV = speed;
    const _v = new THREE.Vector3();
    /* THE SURFACE RUNS FASTER THAN THE FRONT. The nose is braked by the crust
       it is pushing; the melt behind it is not. ~2.4x is the ratio that reads
       as "a river with a lid on it" rather than as a conveyor belt. */
    const skinV = speed * 2.4;
    /* the banks' crust moves at a third of the core's: the shader's two
       crossfaded crack layers carry the difference on a SHEAR_T cycle */
    const BANK_V = 0.35, SHEAR_T = 6;
    /* CAPPED, OR THE PLATES TURN TO WOOD GRAIN. The core-vs-bank speed
       difference over a cycle is ~20 m of lace on a 5 m/s flow, and spV walks
       from bank to core across two or three metres of channel — so the full
       figure shears every crack 20 m along for each metre across and the
       Voronoi plates smear into long orange streaks: a polished plank, not a
       crust (the eruption kit's close frames, 2026-10-31). The visible shear
       is held to about half a plate (0.13 x 0.35 of a 24 m tile at the worst
       blend), which still reads as the core outrunning its banks. */
    meltU.uShear.value = Math.min(0.13, skinV * (1 - BANK_V) * SHEAR_T / LACE_L / 0.7);
    /* EVERY FLOW WEARS THE SAME TEXTURE, so without this every stem on the
       cone would wear the same crack network in the same place — five copies
       of one photograph. A hashed metre offset down the lace slides each
       flow to its own stretch of the field. Deterministic, like everything
       else about a flow's shape. */
    const laceOff = h01(o.x, o.z, salt + 301) * LACE_L * 7;

    // one ring of COLS vertices, at a given centre / normal / width
    function ring(i, cx, cy0, cz, nx, nz, hw, thick, hot, s, ph, bedC, bedM) {
      const u01 = N > 1 ? clamp(s / Math.max(0.001, (N - 1) * seg), 0, 1) : 0;
      for (let c = 0; c < COLS; c++) {
        const u = UU[c], au = Math.abs(u), k = i * COLS + c, off = k * 3;
        /* FLAT-TOPPED, STEEP-SIDED. A quadratic crown is a half-cylinder, and
           a half-cylinder with a bright middle is a fluorescent tube; an 'a'a
           flow is a broad flat raft riding between two steep levees. The cubic
           keeps the top honest and puts all the fall-off in the last fifth.

           AND THE MARGIN IS NOT A CLIFF. The old crown floored at 0.25, so
           the outermost column stood a fifth of the flow's thickness proud of
           the hillside and the sheet simply STOPPED there: a hard step, drawn
           as a ruled line between lava and grass at every distance. It now
           reaches zero at |u| = 1 — the rock rolls over and lands ON the
           ground it is running across — with a levee RIDGE bumped up at
           |u| ~ 0.86, which is where a real channel piles the rubble it
           shoulders aside. The ridge stands proud of the melt (which tops out
           at 0.75 of thickness at its own inset edge), so the channel is
           something you look INTO instead of a stripe painted on a slab. */
        const bump = Math.max(0, 1 - Math.pow((au - 0.87) * 7, 2));
        const crown = Math.max(0, 1 - Math.pow(au, 3.6)) + 0.50 * bump;
        /* the lip is the coldest, most broken rock on the flow, and darkening
           it is the other half of un-ruling the margin: a levee that fades
           into the hillside has no edge to be straight. */
        const edgeK = 0.5 + 0.5 * (1 - Math.pow(au, 5));
        const gr = (0.84 + 0.30 * grain[k]) * edgeK;
        /* the melt's grain must never exceed 1: a bright stop multiplied past
           its own hex clips channel-by-channel and desaturates toward white —
           this, plus the encoding lift, was most of the "pale gold laser" */
        const grM = 0.8 + 0.2 * grain[k];

        // ---- CRUST: lit, full width, the levees and the thickness ----
        cPos[off] = cx + nx * u * hw;
        cPos[off + 2] = cz + nz * u * hw;
        cPos[off + 1] = (bedC ? bedC[k] : cy0) + 0.05 + thick * crown;
        ramp3(clamp((1 - au) * (0.3 + 0.7 * hot), 0, 1), CRUST_A, CRUST_B, CRUST_C, _c3);
        cCol[off] = _c3.r * gr; cCol[off + 1] = _c3.g * gr; cCol[off + 2] = _c3.b * gr;

        // ---- MELT: unlit, inset, and the field decides what is showing ----
        const mu = u * MELT_INSET + meander[i] * (1 - au), amu = Math.abs(mu);
        kPos[off] = cx + nx * mu * hw;
        kPos[off + 2] = cz + nz * mu * hw;
        // the channel FLOOR is flat — it is a raft of liquid rock lying
        // between two levees, so its cross-section is a shallow dish, not a
        // crown. The crust's ridge above does the standing-proud.
        kPos[off + 1] = (bedM ? bedM[k] : cy0) + 0.05 + thick * (0.45 + 0.55 * (1 - Math.pow(amu, 3.2))) + 0.04;
        /* WHAT THE VERTEX CARRIES NOW IS THE ENVELOPE, and only the
           envelope — every high-frequency thing moved into the lace texture
           above, because the vertex grid provably cannot hold it.

             across  melt lives inside the levees, and its reach narrows as
                     the levees grow inward downstream
             open    the lid thickens with distance from the vent
             flood   the vent apron: the first metres have no lid at all
             hot     the station's own temperature, which is the whole story
                     from white-hot rim to dull-red toe to black scar

           All four are smooth over metres, which is exactly what linear
           interpolation between stations is good at. */
        const across = 1 - Math.pow(amu, 3.4 + 2.1 * u01);
        const open = 0.98 - 0.22 * u01;
        /* THE APRON IS A FIXED NUMBER OF METRES OFF THE RIM, not a fraction
           of the flow's EVENTUAL length. `u01` is s / (full len), and a flow
           creeping at 1.4 m/s has covered ~17 m of its 70 m by the time any
           of these beats photographs it — so "the first 19% of len" was the
           first 13 m of a 17 m flow, and every lava shot in the storyboard
           was a picture of the vent apron with the rest of the look hiding
           behind it. Six metres of flood, measured, is the apron. */
        const flood = clamp((1 - s / 6) * 1.3, 0, 1) * (0.5 + 0.5 * hot);
        /* hot^1.6, not hot: the ramp's top stop is 1150 C rock and the
           eruption keeps `hot` high for its whole run (the 2026-08-16
           slow-cooling repair), so anything linear parked the entire river on
           the bright stop — which is the pale-gold slab, one layer up from
           the palette that was also wrong. The power curve puts the body of a
           fed flow on the red-orange stop and reserves the bright end for the
           apron and the freshest rock. */
        let env = across * open * Math.pow(hot, 1.6);
        env = Math.max(env, flood * across);
        /* THE FRONT IS FRESHLY BROKEN ROCK: the last few metres behind the
           nose are torn open as it bulldozes its own crust, so they glow
           hotter than the stretch behind them. */
        const front = clamp(1 - (adv - s) / 5, 0, 1) * hot;
        env = Math.max(env, front * across * 0.95);
        /* NOT A COLOUR ANY MORE: the melt shader (meltMaterial) reads these
           as data — r heat envelope, g surface speed (core fast, banks
           slow: the plates shear), b how cooled this stretch is (cracks
           close and the crust's warm cast goes). A quench drives hot to
           ~0.04 and the cracks shut to black rock by themselves. */
        kCol[off] = clamp(env * grM, 0, 1);
        kCol[off + 1] = 0.3 + 0.7 * (1 - amu * amu);
        kCol[off + 2] = clamp(1 - hot, 0, 1);
        /* THE CRACKS' OWN COORDINATES. uv.x is metres across the flow, uv.y
           metres down it MINUS the metres the lid has advected at the BANK
           speed; the shader adds the faster core on top (the shear). The
           geometry never moves. */
        const uo = k * 2;
        kUv[uo] = 0.5 + (mu * hw) / LACE_W;
        kUv[uo + 1] = (s - ph) / LACE_L;
      }
    }

    /* HOW FAST DOES LAVA GO BLACK? Slower than this file thought. OWNER,
       2026-08-16: "the magma turns black way too soon... research the magma
       coming out of a volcano and when it becomes black to do it right."
       The vulcanology: basalt erupts at ~1100-1200 C (yellow-orange) and
       stays visibly incandescent all the way down to ~500 C. A STAGNANT skin
       greys over in minutes — but a channel that is still BEING FED keeps
       tearing its own skin open and reads orange for hours; flows only chill
       black after the supply stops. Every flow here is fed for the whole
       eruption, so at /26 the vent stations were "hours old" by second
       twenty of a twenty-second event — that is the premature black. /90
       means an eruption-length lifetime dims a station ~20%, and the floor
       (0.42, was 0.28) keeps even the oldest surface at a dull-red crack
       glow instead of flat black — which is what the seams of a real flow
       margin do for days. */
    function stationThick(i) {
      const bornAt = bornT[i] >= 0 ? bornT[i] : age;
      const localAge = clamp(age - bornAt, 0, 120);
      // the quench overrides the slow clock: with the supply cut, the whole
      // run chills together over QUENCH_SECS instead of station by station
      const qk = quenchT >= 0 ? Math.min(1, quenchT / QUENCH_SECS) : 0;
      return {
        t: 0.18 + 0.5 * (localAge / (localAge + 6)) + 0.1 * wProf[i],
        cool: clamp(localAge / 90 + qk, 0, 1),
        qk: qk,
      };
    }

    function writeStations(from, to) {
      const ph = phT * skinV * BANK_V + laceOff;   // METRES the banks' lid has travelled
      for (let i = from; i <= to && i < N; i++) {
        const p = path.pts[i], st = stationThick(i);
        // the second quench factor lands the settled flow at ~4% hot: black
        // rock, with the last dull-red seams surviving in the deepest lace
        ring(i, p.x, p.y, p.z, nX[i], nZ[i], halfW * wProf[i], st.t,
          hot0[i] * (1 - 0.58 * st.cool) * (1 - 0.9 * st.qk), i * seg, ph, cGY, mGY);
      }
    }

    /* THE NOSE, AND WHY IT IS ITS OWN FUNCTION.

       The front used to be wherever the last WHOLE station happened to be:
       drawRange was quantised to complete quads, so the tip sat at a
       multiple of `seg` and jumped forward four to six metres at a stroke
       every time `adv` crossed a boundary — then held perfectly still while
       `adv` caught up. That stutter is the "glitches down" in the owner's
       note, and no amount of speed tuning could have fixed it because the
       tip was never actually AT `adv`.

       So the leading ring is written separately, planted at exactly `adv`
       along the path and tapered to a snout. It slides continuously between
       stations and the flow noses forward instead of teleporting. Its bed is
       sampled live — five ground probes for the one ring that moves. */
    const _noseC = new Float32Array(COLS), _noseM = new Float32Array(COLS);
    function writeNose(i) {
      if (i < 1) return;
      pathAt(path, adv, _v);
      const i0 = i - 1;
      const a = path.pts[i0], b2 = path.pts[Math.min(N - 1, i)];
      let nx = -(b2.z - a.z), nz = (b2.x - a.x);
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const frac = clamp((adv - i0 * seg) / seg, 0, 1);
      // a flow front is a blunt snout, not a point: it bulges as it is fed
      const hw = halfW * wProf[i] * (0.34 + 0.66 * frac);
      for (let c = 0; c < COLS; c++) {
        const u = UU[c], au = Math.abs(u), k = i * COLS + c;
        _noseC[c] = cGY[k]; _noseM[c] = mGY[k];
        // same relaxed ponding floor as the solved-once bed above, or the
        // nose would be the one ring still hanging off the hillside
        const g = groundAt(_v.x + nx * u * hw, _v.z + nz * u * hw);
        cGY[k] = g + (Math.max(g, _v.y) - g) * (1 - au * au);
        // the nose's melt bed rides the same wandering channel as ring()
        const mun = u * MELT_INSET + meander[i] * (1 - au), amun = Math.abs(mun);
        const mg = groundAt(_v.x + nx * mun * hw, _v.z + nz * mun * hw);
        mGY[k] = mg + (Math.max(mg, _v.y) - mg) * (1 - amun * amun * amun);
      }
      const st = stationThick(i);
      ring(i, _v.x, _v.y, _v.z, nx, nz, hw, st.t * (0.55 + 0.45 * frac),
        hot0[i] * (1 - 0.58 * st.cool) * (1 - 0.9 * st.qk), adv, phT * skinV * BANK_V + laceOff, cGY, mGY);
      // put the station's own bed back — the nose borrowed those slots
      for (let c = 0; c < COLS; c++) {
        const k = i * COLS + c;
        cGY[k] = _noseC[c]; mGY[k] = _noseM[c];
      }
    }
    writeStations(0, 1);
    // the crust's normal attribute exists for the shader's sake and never
    // changes after this: FLAT_SHADED derives its own (see update()).
    crustGeo.computeVertexNormals();

    const handle = {
      kind: "lava", group: crust, path: path, mesh: crust, channel: chan,
      get length() { return adv; },
      get frontSpeed() { return frontV; },
      get fullLength() { return len; },
      get tip() {
        pathAt(path, adv, _v);
        return { x: _v.x, y: _v.y, z: _v.z };
      },
      /* A FLOW IS A CURVE, AND THE TIP ALONE DOES NOT SAY WHICH WAY IT RUNS.
         Anything framing or fencing this thing — a camera, a threat overlay,
         a bot's flee vector — has been guessing the axis by drawing a straight
         line from the vent to the tip, and a fall line that has followed the
         mountain around a shoulder is nowhere near that line. `mid` plus `tip`
         is the cheapest honest answer: two points that are both ON the flow. */
      get mid() {
        pathAt(path, adv * 0.5, _v);
        return { x: _v.x, y: _v.y, z: _v.z };
      },
      update(dt) {
        if (dead || settled) return handle;
        age += dt;
        const qk = quenchT >= 0 ? Math.min(1, (quenchT += dt) / QUENCH_SECS) : 0;
        // a chilling surface stops travelling: the phase winds down with the
        // heat instead of the lace sliding under a dead crust forever
        phT += dt * (1 - qk);
        if (quenchT < 0) {
          const fi = clamp(Math.floor(adv / seg), 0, N - 2);
          const grade = (path.pts[fi].y - path.pts[fi + 1].y) / seg;
          frontV = speed * clamp(0.55 + 1.5 * grade, 0.5, 1.6) * (1 - 0.4 * adv / len);
          adv = Math.min(len, adv + frontV * dt);
          const fs = Math.min(N - 1, Math.floor(adv / seg) + 1);
          for (let k = 0; k <= fs; k++) if (bornT[k] < 0) bornT[k] = age;
        } else frontV = 0;
        // the front forks where a fork was armed — see BRANCHING above
        // (a quenched flow is no longer fed, so it arms nothing new)
        if (quenchT >= 0) branchPts.length = 0;
        for (let b = 0; b < branchPts.length; b++) {
          const bp = branchPts[b];
          if (bp.done || adv < bp.at) continue;
          bp.done = true;
          if (LIVE.lava.length >= 26) continue;
          pathAt(path, bp.at, _v);
          const i0 = clamp(Math.floor(bp.at / seg), 0, N - 2);
          const A = path.pts[i0], B2 = path.pts[i0 + 1];
          const side = h01(_v.x, _v.z, salt + 88) < 0.5 ? -1 : 1;
          const a2 = Math.atan2(B2.z - A.z, B2.x - A.x) + side * (0.5 + 0.55 * h01(_v.x, _v.z, salt + 99));
          children.push(V.lavaFlow({
            x: _v.x, z: _v.z, groundAt: groundAt, parent: parent, bearing: a2,
            width: width * 0.62, len: Math.max(11, (len - bp.at) * 0.85),
            speed: speed * 0.9, salt: salt * 3 + 101 + b * 29,
            light: false, haze: false, branches: 0,
          }));
          census.branches++;
        }
        for (let b = 0; b < children.length; b++) children[b].update(dt);
        const st = Math.min(N - 1, Math.floor(adv / seg) + 1);
        /* REWRITE EVERY FRAME, ALWAYS. The old build skipped the rewrite when
           the front had stopped moving, which was correct when the only thing
           a written vertex could express was "cooler than last time". Now the
           lid field is a function of TIME, so a skipped frame is a frozen
           river — the exact failure the owner reported. N is a dozen-odd
           stations; this is a few hundred floats. */
        /* THE RIBBON REWRITES AT 30 Hz; THE NOSE EVERY FRAME. Nine threads
           instead of four tripled the per-frame vertex work, and the lid is a
           colour animation — it does not need 60 Hz. The full pass still runs
           immediately whenever the front reaches a new station, so the ring
           that was the tapered nose gets its full width on the same frame it
           stops being the front. */
        lidT += dt;
        // qk >= 1 forces one FINAL full write past the 30 Hz throttle, so the
        // settled colours actually land before update() stops doing anything
        if (st !== lastSt || lidT >= 0.033 || qk >= 1) {
          lidT = 0; lastSt = st;
          writeStations(0, Math.max(0, st - 1));
        }
        writeNose(st);
        crustGeo.attributes.position.needsUpdate = true;
        crustGeo.attributes.color.needsUpdate = true;
        chGeo.attributes.position.needsUpdate = true;
        chGeo.attributes.color.needsUpdate = true;
        // the uvs ARE the animation: the lace slides downstream through a
        // mesh that never moves relative to the rock
        chGeo.attributes.uv.needsUpdate = true;
        crustGeo.setDrawRange(0, Math.max(0, st) * (COLS - 1) * 6);
        chGeo.setDrawRange(0, Math.max(0, st) * (COLS - 1) * 6);
        /* NO computeVertexNormals(). r128 FACT, checked in the shipped build:
           `normal_fragment_begin` takes the #ifdef FLAT_SHADED branch and
           rebuilds the normal from dFdx/dFdy of the view position — the
           attribute is not even varied to the fragment shader. Recomputing a
           few hundred normals a frame for a flat-shaded material fed exactly
           nothing. It is computed ONCE at build so the attribute exists. */
        // runtime-only flicker (allowed to be non-deterministic): the whole
        // melt breathes as one, which costs one uniform instead of a
        // per-vertex rewrite
        // capped at 1.04: over-driving vertex colours through the output
        // encoding is what bleached the melt toward white in the peek shots
        // a dying surface stops breathing too — the flicker rides (1 - qk)
        const fl = 0.96 + (0.06 * Math.sin(age * 5.3) + Math.random() * 0.04 - 0.04) * (1 - qk);
        meltU.uFlick.value = clamp(fl, 0.75, 1.04);
        meltU.uCyc.value = phT / SHEAR_T;

        for (let i = 0; i < haze.length; i++) {
          const H = haze[i], s = adv * H.u;
          if (s < 0.5 || qk >= 1) { H.sp.visible = false; continue; }
          pathAt(path, s, _v);
          H.sp.visible = true;
          H.sp.position.set(
            _v.x + Math.sin(age * 0.9 + H.ph) * width * 0.3,
            _v.y + 1.4 + 0.7 * Math.sin(age * 1.6 + H.ph),
            _v.z + Math.cos(age * 0.8 + H.ph) * width * 0.3
          );
          // the convection dies with the heat under it
          const sc = width * (0.42 + 0.13 * Math.sin(age * 1.1 + H.ph)) * (1 - qk);
          H.sp.scale.set(Math.max(0.01, sc), Math.max(0.01, sc), 1);
        }
        if (light) {
          pathAt(path, adv * 0.82, _v);
          light.position.set(_v.x, _v.y + 2.2, _v.z);
          light.intensity = (1.5 + 0.35 * Math.sin(age * 4.1)) * (1 - qk);
        }
        // fully chilled: one last frame just wrote the black-rock colours,
        // so the scar can stop paying for updates it no longer shows
        if (qk >= 1) { settled = true; meltU.uFlick.value = 1; }
        return handle;
      },
      /* the eruption stopped feeding this flow. It stalls, chills black over
         QUENCH_SECS, and STAYS — the caller keeps it as a scar (the lahar's
         harden() precedent) instead of deleting a glowing river mid-frame.
         Children are branches of the same supply, so they die with it. */
      quench() {
        if (quenchT < 0) {
          quenchT = 0;
          for (let b = 0; b < children.length; b++) children[b].quench();
        }
        return handle;
      },
      get quenched() { return quenchT >= 0; },
      // is (x,z) ON the flow? The lethal corridor IS the drawn ribbon —
      // the same wProf the geometry used, so what kills you is what glows.
      // A branch is part of the flow, so its ribbon kills through this same
      // call and no caller has to know the tree exists.
      /* `pad` (m) widens the test past the drawn margin: the radiant heat
         of a live flow chars and ignites what stands a metre or two off its
         edge, so the eruption asks with a pad for fire and without one for
         what the rock actually covers. */
      hitTest(x, z, pad) {
        // cold rock is terrain, not a hazard — what kills you is what glows
        if (quenchT >= 0) return false;
        const pd = pad > 0 ? +pad : 0;
        const c = pathCoord(path, x, z, adv);
        if (c.s >= -pd && c.s <= adv + pd) {
          const i = clamp(Math.round(c.s / seg), 0, N - 1);
          if (c.perp < halfW * wProf[i] * 0.95 + pd) return true;
        }
        for (let b = 0; b < children.length; b++) if (children[b].hitTest(x, z, pd)) return true;
        return false;
      },
      // 0..1 "how much of its run has it made" — for threat maps
      progress() { return adv / len; },
      dispose() {
        if (dead) return;
        dead = true;
        for (let b = 0; b < children.length; b++) children[b].dispose();
        parent.remove(crust); parent.remove(chan);
        crustGeo.dispose(); crustMat.dispose();
        chGeo.dispose(); chMat.dispose();
        for (let i = 0; i < haze.length; i++) parent.remove(haze[i].sp);
        hazeMat.dispose();
        if (light) { parent.remove(light); census.lights--; }
        const k = LIVE.lava.indexOf(handle); if (k >= 0) LIVE.lava.splice(k, 1);
      },
    };
    census.lava++;
    LIVE.lava.push(handle);
    return handle;
  };

  /* ============================================================
     THE ERUPTION SKY. The column and the umbrella used to live here as
     110-200 camera-facing puff cards each; they are one raymarched volume
     now (THE PLUME VOLUME, below the puff batch). The batch itself stays
     for what really is particles: the fumaroles, the phreatic jets, the
     fountain's clots.
     ============================================================ */

  /* ---- SCREEN BYTES -> LINEAR MATERIAL HEX ----------------------------
     Inverts core/renderer.js's output transform (exposure, ACES, the
     lift/gamma/gain grade, sRGB) so a colour can be authored as what it
     should LOOK like. Bisection, memoised, a handful of calls at build. */
  let _gradeRead = false, _TONE = true, _GRADE = true, _EXP = 1.16;
  const GRADE_GAIN = [1.025, 1.005, 0.982], GRADE_LIFT = [0.0015, 0.0032, 0.0072];
  function toScreen(lin, ch) {
    let c = lin;
    if (_TONE) {
      c = c * _EXP / 0.6;
      // three r128's RRTAndODTFit, per channel: the ACES matrices are close
      // enough to identity for the near-neutrals this is used to solve for
      c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081);
      c = clamp(c, 0, 1);
      if (_GRADE) {
        c = Math.pow(Math.max(c / 0.18, 0), 1.075) * 0.18;
        c = c * GRADE_GAIN[ch] + GRADE_LIFT[ch];
      }
      c = clamp(c, 0, 1);
    }
    return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }
  const _screenCache = {};
  function screenHex(r, g, b) {
    if (!_gradeRead) {
      _gradeRead = true;
      _TONE = CBZ.toneMappingOn !== false;
      _GRADE = CBZ.CONFIG.RENDER_GRADE_V1 !== false;
      // gfx.js rides exposure on the day clock (~0.94 day .. ~1.18 night);
      // solve at the middle — the residual is a few per cent of brightness
      _EXP = (+CBZ.renderExposureBase || 1.16) * 1.05;
    }
    const key = (r << 16) | (g << 8) | b;
    if (_screenCache[key] != null) return _screenCache[key];
    const want = [r / 255, g / 255, b / 255];
    let out = 0;
    for (let ch = 0; ch < 3; ch++) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) * 0.5;
        if (toScreen(mid, ch) < want[ch]) lo = mid; else hi = mid;
      }
      out = (out << 8) | clamp(Math.round((lo + hi) * 0.5 * 255), 0, 255);
    }
    _screenCache[key] = out;
    return out;
  }
  V.screenHex = screenHex;   // the volcano's one colour authority; tools read it

  /* Where the sun actually is, as a horizontal bearing. core/lights.js
     builds its own direction the same way (sun.position - sunTarget), which
     is the only correct read: daynight.js sets the position and lights.js
     then slides the whole rig onto the camera focus. */
  const _sunXZ = { x: 0.6, z: -0.8 };
  function sunBearing() {
    const s = CBZ.sun;
    if (s && s.position) {
      let dx = s.position.x, dz = s.position.z;
      const tg = CBZ.sunTarget;
      if (tg && tg.position) { dx -= tg.position.x; dz -= tg.position.z; }
      const L = Math.sqrt(dx * dx + dz * dz);
      if (L > 1e-4) { _sunXZ.x = dx / L; _sunXZ.z = dz / L; }
    }
    return _sunXZ;
  }

  /* ============================================================
     THE GLOW BATCH — instanced camera-facing quads, ONE draw call.

     r128 draws every THREE.Sprite as its own call; this draws them as
     instances of one quad, with position, size, rotation, colour, opacity
     and atlas tile in instanced attributes rewritten each frame and sorted
     back to front on the CPU. No SMOKE rides it any more (2026-10-29: the
     column, the umbrella, the steam, the surge, the jets, the density
     current and the bomb trails are all volumes or shaded tubes now). What
     is left is LIGHT: the fountain's incandescent clots, additive glows
     round a point of white-hot rock, which is what a glow is.
     ============================================================ */
  const PUFF_VS = [
    "attribute vec3 iPos;",
    "attribute vec4 iSR;",      // size x, size y, rotation, atlas tile
    "attribute vec4 iCol;",     // rgb, opacity
    "attribute float iUnder;",  // vent underlight 0..1
    "varying vec2 vUv;",
    "varying vec4 vCol;",
    "varying float vUnder;",
    "#include <fog_pars_vertex>",
    "void main() {",
    "  vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);",
    "  float c = cos(iSR.z), s = sin(iSR.z);",
    "  vec2 p = position.xy * iSR.xy;",
    "  mvPosition.xy += vec2(c * p.x - s * p.y, s * p.x + c * p.y);",
    "  gl_Position = projectionMatrix * mvPosition;",
    "  vUv = vec2((uv.x + iSR.w) * uTiles, uv.y);",
    "  vCol = iCol;",
    "  vUnder = iUnder;",
    "  #include <fog_vertex>",
    "}",
  ].join("\n");
  const PUFF_FS = [
    "uniform sampler2D map;",
    "uniform vec3 uUnderCol;",
    "varying vec2 vUv;",
    "varying vec4 vCol;",
    "varying float vUnder;",
    "#include <fog_pars_fragment>",
    "void main() {",
    "  vec4 t = texture2D(map, vUv);",
    "  vec3 col = t.rgb * vCol.rgb;",
    // the underside: strongest at the quad's foot, gone by two thirds up
    "  float u = vUnder * (1.0 - smoothstep(0.0, 0.68, vUv.y));",
    "  col = mix(col, uUnderCol * (0.55 + 0.45 * t.r), clamp(u, 0.0, 1.0));",
    // max(): a NaN or negative channel must never reach the blend (Apple GPUs
    // pass NaN through where desktop drivers flush it), and !(a > x) also
    // discards a NaN alpha
    "  gl_FragColor = vec4(max(col, vec3(0.0)), t.a * vCol.a);",
    "  if (!(gl_FragColor.a > 0.004)) discard;",
    "  #include <tonemapping_fragment>",
    "  #include <colorspace_fragment>",
    "  #include <fog_fragment>",
    "}",
  ].join("\n");
  /* puffBatch(n, {map, tiles, additive, fog, underCol, renderOrder, parent})
     -> { mesh, set(i, x,y,z, sx,sy, rot, tile, r,g,b,a, under), hide(i),
          commit(), dispose() } */
  function puffBatch(n, o) {
    o = o || {};
    const tiles = o.tiles || 1;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    geo.setAttribute("uv", quad.attributes.uv);
    const aPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const aSR = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aCol = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const aUn = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    [aPos, aSR, aCol, aUn].forEach(function (a) { a.setUsage(THREE.DynamicDrawUsage); });
    geo.setAttribute("iPos", aPos); geo.setAttribute("iSR", aSR);
    geo.setAttribute("iCol", aCol); geo.setAttribute("iUnder", aUn);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        map: { value: null }, uUnderCol: { value: new THREE.Color(o.underCol != null ? o.underCol : 0x000000) },
      }]),
      vertexShader: "#define uTiles " + (1 / tiles).toFixed(6) + "\n" + PUFF_VS,
      fragmentShader: PUFF_FS,
      transparent: true, depthWrite: false, depthTest: true,
      fog: o.fog !== false,
      blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    mat.uniforms.map.value = o.map;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = o.renderOrder != null ? o.renderOrder : 7;
    (o.parent || CBZ.scene).add(mesh);
    // staging, in caller order; commit() sorts the live ones into the attributes
    const sx = new Float32Array(n * 13), live = new Uint8Array(n);
    const order = [], depth = new Float32Array(n);
    const _cp = new THREE.Vector3(), _cd = new THREE.Vector3();
    const B = {
      mesh: mesh, material: mat, count: n,
      set(i, x, y, z, w, h, rot, tile, r, g, b, a, under) {
        const k = i * 13;
        sx[k] = x; sx[k + 1] = y; sx[k + 2] = z; sx[k + 3] = w; sx[k + 4] = h;
        sx[k + 5] = rot; sx[k + 6] = tile; sx[k + 7] = r; sx[k + 8] = g; sx[k + 9] = b;
        sx[k + 10] = a; sx[k + 11] = under || 0;
        live[i] = a > 0.003 && w > 0.01 ? 1 : 0;
      },
      hide(i) { live[i] = 0; },
      commit() {
        const cam = CBZ.camera;
        order.length = 0;
        if (cam) { cam.getWorldPosition(_cp); cam.getWorldDirection(_cd); }
        for (let i = 0; i < n; i++) {
          if (!live[i]) continue;
          const k = i * 13;
          depth[i] = cam ? (sx[k] - _cp.x) * _cd.x + (sx[k + 1] - _cp.y) * _cd.y + (sx[k + 2] - _cp.z) * _cd.z : 0;
          order.push(i);
        }
        // far first; additive light does not care, but it costs nothing
        if (!o.additive) order.sort(function (p, q) { return depth[q] - depth[p]; });
        const P = aPos.array, S = aSR.array, C = aCol.array, U = aUn.array;
        for (let j = 0; j < order.length; j++) {
          const k = order[j] * 13;
          P[j * 3] = sx[k]; P[j * 3 + 1] = sx[k + 1]; P[j * 3 + 2] = sx[k + 2];
          S[j * 4] = sx[k + 3]; S[j * 4 + 1] = sx[k + 4]; S[j * 4 + 2] = sx[k + 5]; S[j * 4 + 3] = sx[k + 6];
          C[j * 4] = sx[k + 7]; C[j * 4 + 1] = sx[k + 8]; C[j * 4 + 2] = sx[k + 9]; C[j * 4 + 3] = sx[k + 10];
          U[j] = sx[k + 11];
        }
        geo.instanceCount = order.length;
        mesh.visible = order.length > 0;
        aPos.needsUpdate = aSR.needsUpdate = aCol.needsUpdate = aUn.needsUpdate = true;
        return order.length;
      },
      dispose() {
        if (mesh.parent) mesh.parent.remove(mesh);
        geo.dispose(); quad.dispose(); mat.dispose();
      },
    };
    return B;
  }
  V.puffBatch = puffBatch;

  /* ============================================================
     FUMAROLES — the mountain breathing at rest.

     For the first minute of every match the volcano is the island's
     landmark and nothing else, and a dormant stratovolcano is never quite
     still: a thin white wisp leans off a vent on the crater wall and tears
     apart downwind. That one moving thing on the summit is what says
     "this is alive" before anything erupts. Steam, not ash: pale, very
     thin, climbing a dozen metres and gone. It hands the sky over to the
     column while one stands (fades out) and comes back when the eruption is
     over.

     OWNER, 2026-10-28: "the smoke coming out of it looks so fake." It was
     7-11 camera-facing puff cards a vent: a wisp drawn as a few stacked
     blobs, each with its own baked lobes and a hard rim against the sky, so
     the summit breathed coins. A wisp is a continuous thing, bent over by
     the breeze and torn apart as it climbs, so it is drawn by the plume
     volume now (THE PLUME VOLUME below) in its STEAM mode: a thin leaning
     column with no crown, eroded by the Worley channel harder the higher it
     gets, white in the sun and soft grey in its own shade, translucent at
     rest and thickening as the unrest boils the groundwater off. Up to three
     wisps a summit (nearby vents share one: what the eye sees there is one
     merged plume), one draw each.
     ============================================================ */
  // Soft radial wispy steam puff texture (64x64, built once, shared by idle fumaroles)
  let _fumTex = null;
  function fumaroleTex() {
    if (_fumTex) return _fumTex;
    const S = 64, cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const ctx = cv.getContext("2d");
    const img = ctx.createImageData(S, S), D = img.data;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        const dx = (px + 0.5) / S * 2 - 1, dy = (py + 0.5) / S * 2 - 1;
        const r = Math.hypot(dx, dy);
        // subtle organic wispy modulation without harsh edges
        const ang = Math.atan2(dy, dx);
        const wisp = 0.88 + 0.12 * Math.sin(ang * 3 + r * 4.2) * Math.cos(ang * 2 - r * 3.1);
        const a = Math.max(0, 1 - r * r) * Math.max(0, 1 - r) * wisp;
        // soft top-lit gradient (brighter upper half, cooler underside)
        const shade = clamp(0.84 - dy * 0.14, 0.65, 1.0);
        const o = (py * S + px) * 4, v = (shade * 255) | 0;
        D[o] = D[o + 1] = D[o + 2] = v;
        D[o + 3] = clamp(Math.round(a * a * 235), 0, 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tx = new THREE.CanvasTexture(cv);
    tx.generateMipmaps = false;
    tx.minFilter = THREE.LinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx._shared = true;
    tx.needsUpdate = true;
    _fumTex = tx;
    return tx;
  }

  V.fumarole = function (o) {
    o = o || {};
    const vents = (o.vents && o.vents.length) ? o.vents : [{ x: +o.x || 0, y: +o.y || 0, z: +o.z || 0 }];
    const parent = o.parent || CBZ.scene;
    let seed = ((o.salt | 0) ^ 0x3c6ef372) >>> 0;
    const rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    // the vents, gathered into at most three wisps
    const NG = Math.min(vents.length, 3);
    const groups = [];
    for (let g = 0; g < NG; g++) groups.push({ x: 0, y: 0, z: 0, n: 0, spread: 0, big: g === 0 ? 1 : 0.74 - 0.08 * g, ph: rnd() * 6.28, gust: 0.9 + 0.2 * rnd() });
    for (let i = 0; i < vents.length; i++) {
      const G = groups[i % NG], v = vents[i];
      G.x += +v.x || 0; G.y += +v.y || 0; G.z += +v.z || 0; G.n++;
    }
    for (let g = 0; g < NG; g++) { const G = groups[g]; G.x /= G.n; G.y /= G.n; G.z /= G.n; }
    for (let i = 0; i < vents.length; i++) {
      const G = groups[i % NG], v = vents[i];
      G.spread = Math.max(G.spread, Math.hypot((+v.x || 0) - G.x, (+v.z || 0) - G.z));
    }
    // Lightweight rising steam puffs (1 draw call, zero raymarching): defers
    // full PLUME_FS compilation until an actual volcanic eruption begins.
    const perWisp = CBZ.deviceClass === "phone" ? 6 : 8;
    const totalPuffs = NG * perWisp;
    const puffs = [];
    for (let g = 0; g < NG; g++) {
      for (let k = 0; k < perWisp; k++) {
        puffs.push({
          g: g,
          u0: (k + rnd() * 0.45) / perWisp,
          ox: (rnd() - 0.5) * 0.9,
          oz: (rnd() - 0.5) * 0.9,
          rot0: rnd() * 6.283,
          spin: (rnd() - 0.5) * 0.55,
          sz: 0.8 + 0.45 * rnd(),
        });
      }
    }
    const R = CBZ.renderer;
    const isWebGPU = !!(R && R.isWebGPURenderer);
    let batch = null, gpuSpr = null;
    if (!isWebGPU) {
      batch = puffBatch(totalPuffs, { map: fumaroleTex(), tiles: 1, additive: false, fog: true, renderOrder: 7, parent: parent });
      if (batch && batch.mesh) {
        batch.mesh.name = "volcano-fumarole-steam";
        batch.mesh.userData.noHit = true;
        batch.mesh.userData.transient = true;
      }
    } else if (!gpu()) {
      // WebGPU fallback when gpuParticles isn't active: lightweight unlit instanced planes
      const quad = new THREE.PlaneGeometry(1, 1);
      const smat = new THREE.MeshBasicMaterial({ map: fumaroleTex(), transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
      gpuSpr = new THREE.InstancedMesh(quad, smat, totalPuffs);
      gpuSpr.name = "volcano-fumarole-steam";
      gpuSpr.frustumCulled = false;
      gpuSpr.renderOrder = 7;
      gpuSpr.count = 0;
      if (parent) parent.add(gpuSpr);
    }
    const _dm = new THREE.Matrix4(), _dq = new THREE.Quaternion(), _dp = new THREE.Vector3(), _ds = new THREE.Vector3();
    let strength = o.strength > 0 ? +o.strength : 1;
    let fade = 1, dead = false, t = 0, emitAcc = 0;
    const handle = {
      kind: "fumarole", mesh: batch ? batch.mesh : (gpuSpr || null), wisps: NG,
      setStrength(k) { strength = clamp(+k || 1, 0.2, 5); return handle; },
      update(dt) {
        if (dead || !(dt > 0)) return handle;
        if (dt > 0.2) dt = 0.2;
        t += dt;
        // the eruption column owns the summit while it stands
        const want = (LIVE.column.length && o.yieldToColumn !== false) ? 0 : 1;
        fade += (want - fade) * Math.min(1, dt * 0.8);
        if (fade < 0.005) {
          if (batch) { for (let i = 0; i < totalPuffs; i++) batch.hide(i); batch.commit(); }
          else if (gpuSpr) { gpuSpr.count = 0; gpuSpr.visible = false; }
          return handle;
        }
        let wx = 0.8, wz = 0.35;
        try {
          const w = CBZ.weatherWind ? CBZ.weatherWind() : null;
          if (w && w.speed > 0.2) { const L = Math.hypot(w.x, w.z) || 1; wx = w.x / L; wz = w.z / L; }
        } catch (e) { /* no weather: a light sea breeze */ }
        const night = clamp(1 - (0.5 + 2.2 * (CBZ.sunHeight != null ? CBZ.sunHeight : 0.5)), 0, 1);
        const S1 = Math.max(0, strength - 1), S3 = Math.min(3, S1);
        // WebGPU native GPU particles path
        const GP = isWebGPU ? gpu() : null;
        if (GP) {
          emitAcc += dt * (2.5 + 2.0 * S1) * fade;
          const emitN = Math.floor(emitAcc);
          if (emitN > 0) {
            emitAcc -= emitN;
            for (let g = 0; g < NG; g++) {
              const G = groups[g];
              GP.emit("smoke", {
                x: G.x, y: G.y + 0.5, z: G.z, n: Math.min(emitN, 3), r: 0.9 + G.spread * 0.4,
                vx: wx * (1.8 + 0.4 * S3), vy: 2.2 + 1.0 * S1, vz: wz * (1.8 + 0.4 * S3), vr: 0.35,
                life: 4.5 + 1.2 * S1, size: 1.8 + 0.6 * S1, grow: 4.5 + 2.0 * S1, temp: 0, tone: 0.08, drag: 0.35, buoy: 1.4,
              });
            }
          }
          return handle;
        }
        const dayLit = 0.78 - 0.54 * night;
        const cr = dayLit * 0.96, cg = dayLit * 0.97, cb = dayLit * 1.0;
        const rate = (0.14 + 0.055 * strength);
        const baseAlpha = (0.26 + 0.09 * S3) * fade;
        const cam = CBZ.camera;
        if (gpuSpr && cam) _dq.copy(cam.quaternion);
        let instN = 0;
        for (let i = 0; i < totalPuffs; i++) {
          const p = puffs[i], G = groups[p.g];
          const breathe = 0.88 + 0.12 * Math.sin(t * 0.27 + G.ph) * Math.sin(t * 0.11 + G.ph * 1.7);
          const H = (13 + 10 * S1) * G.big * breathe;
          const r0 = (0.9 + 0.35 * S1) * (0.75 + 0.25 * G.big) + G.spread * 0.55;
          const lean = H * (1.15 - 0.13 * S3) * G.gust;
          const u = (p.u0 + t * rate) % 1;
          const u2 = u * u;
          const sway = Math.sin(t * 0.7 + p.u0 * 12 + G.ph) * (0.4 + 1.4 * u);
          const px = G.x + p.ox * r0 + wx * lean * u2 - wz * sway * 0.35;
          const py = G.y + 0.3 + H * u;
          const pz = G.z + p.oz * r0 + wz * lean * u2 + wx * sway * 0.35;
          const sz = (r0 * 2.4 + u * (3.8 + 2.2 * S1) * G.big) * p.sz;
          const fadeIn = Math.min(1, u / 0.16);
          const fadeOut = (1 - u) * Math.sqrt(Math.max(0, 1 - u));
          const a = baseAlpha * fadeIn * fadeOut;
          if (batch) {
            batch.set(i, px, py, pz, sz, sz * (0.92 + 0.2 * u), p.rot0 + t * p.spin, 0, cr, cg, cb, a, 0);
          } else if (gpuSpr && a > 0.01) {
            _dp.set(px, py, pz);
            _ds.set(sz, sz, 1);
            _dm.compose(_dp, _dq, _ds);
            gpuSpr.setMatrixAt(instN++, _dm);
          }
        }
        if (batch) batch.commit();
        else if (gpuSpr) {
          gpuSpr.count = instN;
          gpuSpr.visible = instN > 0;
          if (instN > 0) gpuSpr.instanceMatrix.needsUpdate = true;
        }
        return handle;
      },
      dispose() {
        if (dead) return;
        dead = true;
        if (batch) { batch.dispose(); batch = null; }
        if (gpuSpr) {
          if (gpuSpr.parent) gpuSpr.parent.remove(gpuSpr);
          gpuSpr.geometry.dispose();
          gpuSpr.material.dispose();
          gpuSpr = null;
        }
      },
    };
    return handle;
  };

  /* ============================================================
     THE PLUME VOLUME — the column and the umbrella are ONE raymarched body.

     OWNER, 2026-10-19: "the ash that comes out of the volcano looks like 2D
     blocks, like rocks almost coming out of it... very 2D, like separate
     clouds coming out of it." He was right, and no tuning of the billboards
     could fix it. A column built from 110-200 camera-facing puff cards is a
     stack of stickers: each card has its own lit lobe pattern baked into a
     texture, so every card reads as its own lump; the cards have hard
     silhouettes against the sky, so the edge of the plume is a row of
     coins; and the light was painted per card, so the column had no
     self-shadow and the umbrella had no belly.

     The reference footage (Pinatubo 12 June 1991, Calbuco 22 April 2015,
     Taal 12 January 2020, Eyjafjallajokull April 2010) agrees on one
     picture:
       - ONE dense, continuous convective body: cauliflower billows that
         overlap and merge, never separate puffs with sky between them;
       - grey to dark grey-brown, the sun side markedly lighter, the
         undersides of every billow and the whole umbrella belly in their
         own shadow;
       - near the vent the jet is darkest (it is still mostly rock), with
         a dirty-white steam fringe at its margin;
       - it rises with rolling internal motion, the head bulging at the
         rising front, then flattens into a dark umbrella that spreads at
         neutral buoyancy and drifts downwind, with fall streaks hanging
         under its downwind half;
       - at night, a black pillar whose foot is lit orange by the crater.

     So both are now drawn the way city/nukefx.js draws the mushroom cloud
     (one box-proxy mesh, one fragment shader marching a density field),
     cut down to what a phone can afford:
       ENVELOPE  analytic: a leaning, entraining column (radius = vent +
                 0.2 m per metre climbed, a bulbous head at the rising
                 front, a billowing foot when it collapses) smooth-unioned
                 with the off-centre umbrella lens, so the head flows into
                 the deck with no seam.
       NOISE     value noise from a 256x256 RGBA texture (two layers in R/G,
                 one fetch per octave, built in a millisecond, WebGL1 safe).
                 Coordinates advect UP the column at the rise speed and OUT
                 with the deck, so the billows roll instead of sliding.
                 Scaled to the local radius, so a burp and the big one are
                 both cauliflower and never noise soup.
       LIGHT     Beer-Lambert accumulation; sun transmittance from two
                 envelope taps toward the sun (no nested march); sky
                 occlusion from one tap overhead; the crater's glow on the
                 foot; plume lightning as a point bloom. Colours are
                 authored in SCREEN bytes (screenHex), so the ash lands
                 neutral grey on the glass. No blue anywhere in the ramp
                 (the 2026 iOS purple-speckle fix was a blue tint coming out),
                 and every output is clamped so a mediump NaN can never
                 reach the blend.
       COST      one draw call for column + umbrella; empty space costs one
                 envelope evaluation and no fetch; step count rides the
                 quality tier; no lights, no per-frame allocation.
     ============================================================ */
  let _plumeNoise = null;
  function plumeNoise() {
    if (_plumeNoise) return _plumeNoise;
    const S = 256, D = new Uint8Array(S * S * 4);
    let seed = 0x2545f491 >>> 0;
    const R = new Uint8Array(S * S);
    for (let i = 0; i < S * S; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; R[i] = seed >>> 24; }
    // G(x,y) = R(x-37, y-17): the next z layer of the same lattice (iq's trick),
    // so one bilinear fetch returns both z layers of a 3D value noise
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      D[o] = R[y * S + x];
      D[o + 1] = R[((y - 17) & 255) * S + ((x - 37) & 255)];
      D[o + 2] = 0; D[o + 3] = 255;
    }
    const tx = new THREE.DataTexture(D, S, S, THREE.RGBAFormat);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearFilter;
    tx.generateMipmaps = false;
    tx.needsUpdate = true;
    _plumeNoise = tx;
    return tx;
  }
  const PLUME_VS = [
    "varying vec3 vWorld;",
    "void main() {",
    "  vec4 w = modelMatrix * vec4(position, 1.0);",
    "  vWorld = w.xyz;",
    "  gl_Position = projectionMatrix * viewMatrix * w;",
    "  gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99999);",
    "}",
  ].join("\n");
  const PLUME_FS = [
    "uniform sampler2D uNoise;",
    "uniform mat4 projectionMatrix;",
    "uniform vec3 uBoxMin; uniform vec3 uBoxMax;",
    "uniform vec3 uVent;",
    "uniform vec4 uCol;",    // standing top (m over vent), vent radius, collapse foot, presence
    "uniform vec4 uCol2;",   // wind x, wind z, lean at the top (m), waning base cut (m)
    "uniform vec4 uUmb;",    // deck centre x, z (rel vent), radius, downwind stretch
    "uniform vec4 uUmb2;",   // deck height (rel vent), thickness, presence, fall streaks
    "uniform vec2 uUmbDir;",
    "uniform float uGround; uniform float uTime; uniform float uSteps; uniform float uSigma; uniform float uRise;",
    "uniform vec3 uSunDir;",
    "uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uDeep; uniform vec3 uSteamLit; uniform vec3 uSteamShade;",
    "uniform vec3 uVentCol; uniform float uVentK; uniform float uVentReach; uniform float uDay;",
    "uniform vec4 uFlash; uniform float uFlashR; uniform vec3 uFlashCol;",
    "uniform vec4 uFog; uniform vec3 uFogCol;",
    // STEAM (the fumaroles): x 1 = a thin wind-bent wisp instead of an ash
    // jet (no crown, no swelling head, torn apart as it climbs), y how hard
    // it tears (strength: a kettle tears less than a breath)
    "uniform vec4 uSteam;",
    // THE BASE SURGE (the phreatic blast's): front radius, head height,
    // the body's inner edge, presence; and the cone it rolls down, fitted to
    // the real ground: height of the vent over the plain, rim radius, foot
    // radius, the profile's exponent
    "uniform vec4 uSurge; uniform vec4 uCone;",
    // THE DENSITY CURRENT (V.pyroclastic): its lane, resampled to FLOWN points
    // (x, ground y, z rel vent; arc length), the front (s, speed, head height,
    // presence), the run (half width, seconds since it stopped, lane length,
    // base lift m/s), the advection (along, up) and the wind, the base glow
    "uniform vec4 uFlowP[FLOWN];",
    "uniform vec4 uFlow; uniform vec4 uFlow2; uniform vec4 uFlow3; uniform vec4 uFlow4;",
    // THE COCK'S-TAIL JETS (V.phreatic): each a bent finger of two segments,
    // vent -> uJetM.xyz -> uJet.xyz, tip radius uJet.w, presence uJetM.w;
    // uJetG: root radius, presence of the set, age 0..1 (how steamy)
    "uniform vec4 uJet[JETN]; uniform vec4 uJetM[JETN]; uniform vec4 uJetG;",
    "varying vec3 vWorld;",
    "",
    "float vnoise(vec3 x) {",
    "  vec3 p = floor(x); vec3 f = x - p;",
    "  f = f * f * (3.0 - 2.0 * f);",
    "  p = mod(p, 256.0);",
    "  vec2 uv = p.xy + vec2(37.0, 17.0) * p.z + f.xy;",
    "  vec2 rg = texture2D(uNoise, (uv + 0.5) / 256.0).yx;",
    "  return mix(rg.x, rg.y, f.z);",
    "}",
    /* THE BILLOWS. Value noise is soft blotches, and blotches are what made
       the column read as a painted pillar: there is no cauliflower in it.
       The shared 64^3 atlas (systems/volfx.js CBZ.volNoise, the one the nuke
       and every blast march) is Perlin-Worley: R the big inverted-Worley
       billows, G a Worley fbm that erodes their edges, B a fine Perlin fbm.
       Until the atlas exists (it builds in idle slices) the old value noise
       stands in on the same channels, so the program never changes. */
    "uniform sampler2D uAtlas; uniform float uHasAtlas;",
    "vec4 noiseA(vec3 p) {",
    "  if (uHasAtlas > 0.5) {",
    "    p = fract(p);",
    "    float zf = p.z * 64.0; float z0 = floor(zf); float fz = zf - z0; float z1 = mod(z0 + 1.0, 64.0);",
    "    vec2 inner = p.xy * 64.0 + 1.5;",
    "    vec2 t0 = vec2(mod(z0, 8.0), floor(z0 / 8.0)) * 66.0;",
    "    vec2 t1 = vec2(mod(z1, 8.0), floor(z1 / 8.0)) * 66.0;",
    "    return mix(texture2D(uAtlas, (t0 + inner) / 528.0), texture2D(uAtlas, (t1 + inner) / 528.0), fz);",
    "  }",
    "  vec3 x = p * 2.4;",   // compact 2-octave fallback when CBZ.volNoise is absent
    "  float n1 = vnoise(x);",
    "  float n2 = vnoise(x * 2.13 + vec3(3.1, 1.7, 5.3));",
    "  float a = n1 * 0.64 + n2 * 0.36;",
    "  return vec4(a, n2, fract(n1 * 2.3 + n2 * 1.7), 1.0);",
    "}",
    "float smax(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }",
    /* gH: the height the column's ENVELOPE reaches. While a deck is up the
       column always reaches the deck (a collapsing column still feeds its
       umbrella, it just thins), so there is never sky between them. gHs is
       the standing height, which only shapes the collapsing foot. */
    "float gH; float gHs;",
    "float colR(float y) {",
    "  float u = clamp(y / gH, 0.0, 1.0);",
    "  float us = clamp(y / gHs, 0.0, 1.0);",
    "  float r = uCol.y * (0.8 + 0.2 * smoothstep(0.0, 0.08, u)) + 0.2 * max(y, 0.0);",
    "  r *= 1.0 + 0.4 * smoothstep(0.62, 1.0, u) * (1.0 - uSteam.x);",      // the head swells (an ash jet's, not a wisp's)
    "  r *= 1.0 + 0.9 * uSteam.x * u;",                   // a bent wisp spreads as the wind mixes it
    "  r *= 1.0 + 1.4 * uCol.z * (1.0 - us);",           // a collapsing foot billows out
    "  return max(r, 0.5);",
    "}",
    // the ground under a point, relative to the vent: the cone's own profile
    "float coneY(float rho) {",
    "  float k = clamp(1.0 - (rho - uCone.y) / max(uCone.z - uCone.y, 1.0), 0.0, 1.0);",
    "  return uCone.x * pow(k, uCone.w) - uCone.x;",
    "}",
    "float colEnv(vec3 q) {",
    "  if (uCol.w <= 0.001) return -9.0;",
    "  float H = gH;",
    "  float u = clamp(q.y / H, 0.0, 1.2);",
    "  vec2 c = uCol2.xy * uCol2.z * u * u;",
    "  float r = colR(q.y);",
    "  float d = length(q.xz - c) / r;",
    "  float k = max(q.y - (H - 0.55 * r), 0.0) / (0.75 * r);",   // the rounded crown
    "  float e = 1.0 - length(vec2(d, k));",
    // a wisp has no crown: it thins out with height until the air has it
    "  e = mix(e, (1.0 - d) - smoothstep(0.3, 1.0, u) * 1.25, uSteam.x);",
    // rooted in the vent; a collapsing foot pours over the rim onto the
    // cone's own ground (uCone, fitted) and tapers as it goes down, a bell
    // round the summit instead of a flat disc hanging in the air
    "  e = min(e, (q.y - max(uCol2.w, coneY(length(q.xz))) + 1.5) / 3.0);",
    "  e -= max(-q.y, 0.0) / (colR(0.0) * 0.8);",
    "  e -= uCol.z * 0.45 * smoothstep(gHs * 0.8, gH, q.y);",      // collapsing: a thinner neck, still joined
    "  return e - (1.0 - uCol.w) * 1.3;",
    "}",
    "float umbRR(vec3 q) {",
    "  vec2 d = q.xz - uUmb.xy;",
    "  float a = dot(d, uUmbDir), c = d.x * uUmbDir.y - d.y * uUmbDir.x;",
    "  float R = max(uUmb.z, 1.0);",
    "  float ex = mix(R * 0.9, R + uUmb.w, smoothstep(-0.25 * R, 0.25 * R, a));",
    "  float ey = R + 0.22 * uUmb.w;",
    "  return length(vec2(a / ex, c / ey));",
    "}",
    /* big billows on the deck's top AND belly, cheap trig (no fetch: the
       envelope is evaluated four times per sample), drifting with the deck */
    "vec2 umbLump(vec2 p, float th) {",
    "  vec2 s = (p - uUmbDir * uTime * 2.2) / (th * 1.5);",
    "  float a = sin(s.x + 1.6 * sin(s.y * 0.61)) * sin(s.y * 1.13 + 1.3 * sin(s.x * 0.73));",
    "  vec2 s2 = s * 2.37 + vec2(5.1, 2.3);",
    "  float b = sin(s2.x + s2.y * 0.4) * sin(s2.y - s2.x * 0.3);",
    "  return vec2(a, b);",
    "}",
    "float umbEnv(vec3 q) {",
    "  if (uUmb2.z <= 0.001) return -9.0;",
    "  float rr = umbRR(q);",
    "  float th = max(uUmb2.y, 1.0);",
    "  float g = max(1.0 - rr, 0.0);",
    "  vec2 L = umbLump(q.xz - uUmb.xy, th);",
    // top: the overshoot dome over the column, cauliflower lumps everywhere
    "  float top = uUmb2.x + th * (0.42 + 0.3 * g) + th * 0.8 * g * g * g + th * (0.34 * L.x + 0.18 * L.y) * (0.55 + 0.45 * g);",
    // belly: thicker over the column, hanging lobes, never a flat plane
    "  float bot = uUmb2.x - th * (0.36 + 0.34 * g) - th * (0.2 * max(L.y, 0.0) + 0.12 * L.x + 0.1);",
    "  float hh = max((top - bot) * 0.5, 0.5);",
    "  float ev = 1.0 - abs(q.y - (top + bot) * 0.5) / hh;",
    // presence only trims the edge a little: an ageing deck THINS as one
    // body (the density takes the fade below), it does not shrink to its
    // noise peaks, which is what broke it into separate puffs as it died
    "  return min(ev, (1.04 - rr - 0.07 * L.x) * 3.0) - (1.0 - uUmb2.z) * 0.35;",
    "}",
    /* the base surge: a ring of steam and grit leaving the crater sideways
       and rolling DOWN the cone, a fat rolling head at its front and a low
       sheet thinning behind it, every point measured off the ground under it */
    "float surgeEnv(vec3 q) {",
    "  if (uSurge.w <= 0.001) return -9.0;",
    "  float rho = length(q.xz);",
    "  float R = uSurge.x, th = max(uSurge.y, 0.5);",
    // a dying surge is warm steam: it lifts off the slope as it thins
    "  float hag = q.y - coneY(rho) - th * (1.0 - uSurge.w) * 0.9;",
    "  vec2 m = vec2((rho - (R - th * 1.1)) / (th * 1.35), (hag - th * 0.72) / (th * 0.85));",
    "  float head = 1.0 - length(m);",
    "  float body = min(min((rho - uSurge.z) / (th * 0.9), (R - rho) / (th * 0.6)), 1.0 - hag / (th * 0.6)) * 0.8;",
    "  float e = max(head, body);",
    "  e = min(e, (hag + 0.8) / 1.6);",
    "  return e - (1.0 - uSurge.w) * 0.8;",
    "}",
    /* THE DENSITY CURRENT, measured in its own frame: s along the lane, p
       across it, h over the lane's ground. The frame is found once per sample
       (a soft minimum over the lane's segments, so there is no crease where
       the nearest segment changes at a bend) and every tap toward the sun or
       the sky is that frame plus an offset, so the lighting costs no more
       segment walks. */
    "float gFs; float gFp; float gFh; vec2 gFt; vec3 gQ;",
    "void flowFrame(vec3 q) {",
    "  float m = 1e9, sw = 0.0, ss = 0.0, sp = 0.0, sh = 0.0; vec2 st = vec2(0.0);",
    "  for (int i = 0; i < FLOWN - 1; i++) {",
    "    vec4 A = uFlowP[i]; vec4 B = uFlowP[i + 1];",
    "    vec2 ab = B.xz - A.xz;",
    "    float L = max(length(ab), 0.01);",
    "    vec2 tn = ab / L;",
    "    float u = dot(q.xz - A.xz, tn);",
    "    float uc = clamp(u, i == 0 ? -1e4 : 0.0, i == FLOWN - 2 ? 1e4 : L);",
    "    vec2 dq = q.xz - A.xz - tn * uc;",
    "    float d = length(dq);",
    "    if (d < m) { float r = exp((d - m) / 3.0); sw *= r; ss *= r; sp *= r; sh *= r; st *= r; m = d; }",
    "    float w = exp((m - d) / 3.0);",
    "    sw += w; ss += w * (A.w + uc); sp += w * (dq.x * tn.y - dq.y * tn.x);",
    "    sh += w * (q.y - mix(A.y, B.y, clamp(uc / L, 0.0, 1.0))); st += w * tn;",
    "  }",
    "  gFs = ss / sw; gFp = sp / sw; gFh = sh / sw; gFt = normalize(st + vec2(1e-5, 0.0));",
    "  gQ = q;",
    "}",
    // (s, p, h) of the lane point whose cloud is at gQ + off: the cloud's
    // upper part drifts downwind as it lofts, so look upwind for its source
    "vec3 flowAt(vec3 off) {",
    "  float s = gFs + dot(off.xz, gFt);",
    "  float p = gFp + (off.x * gFt.y - off.z * gFt.x);",
    "  float h = gFh + off.y;",
    "  float a = max(uFlow.x - s, 0.0) / max(uFlow.y, 1.0) + uFlow2.y;",
    "  float dr = max(a - 2.0, 0.0) * 0.55 * smoothstep(0.0, 1.0, h / (uFlow.z * 1.6));",
    "  s -= dot(uFlow3.zw, gFt) * dr;",
    "  p -= (uFlow3.z * gFt.y - uFlow3.w * gFt.x) * dr;",
    "  return vec3(s, p, h);",
    "}",
    /* a gravity current's anatomy: a raised, rounded HEAD taller than the
       current behind it, its nose lifted off the ground by the drag there; a
       ground-hugging body that widens as it spreads; and above it all the ash
       the current is shedding, lofting on its own heat and drifting downwind,
       until the base itself lifts off what it has dropped */
    "float flowEnvS(vec3 f) {",
    "  float s = f.x, p = f.y, h = f.z;",
    "  float Hh = uFlow.z, behind = uFlow.x - s;",
    "  float a = max(behind, 0.0) / max(uFlow.y, 1.0) + uFlow2.y;",
    "  float hd = (behind - 0.45 * Hh) / (0.9 * Hh);",
    // the lofting ash does not rise as a sheet: it goes up in THERMALS, a
    // few separate heads along the lane, each its own height
    "  float th1 = sin(s / (Hh * 1.7) + 1.3) * 0.6 + sin(s / (Hh * 0.83) + 4.1) * 0.4;",
    // (and not on the summit: the head of the lane is the collapse
    // fountain pouring down the cone, and it drains as the run goes on)
    "  float src = smoothstep(0.06, 0.24, s / max(uFlow2.z, 1.0));",
    "  float loft = max(a - 1.5, 0.0) * (0.55 + 0.45 * th1) * src;",
    "  float top = Hh * (0.7 + 0.4 * exp(-hd * hd) + 0.4 * sqrt(a) + 0.32 * loft);",
    "  top = min(top, Hh * 6.0);",
    "  float bot = uFlow2.w * max(a - 6.0, 0.0) + Hh * 0.16 * smoothstep(0.35 * Hh, -0.2 * Hh, behind);",
    "  float W = uFlow2.x * (0.6 + 0.4 * smoothstep(0.0, 1.5 * Hh, behind) + 0.045 * min(a, 16.0)) * (0.8 + 0.4 * smoothstep(0.0, uFlow2.z, s));",
    "  float hc = bot + (top - bot) * 0.32;",
    "  float ev = 1.0 - length(vec2(p / W, max(h - hc, 0.0) / max(top - hc, 1.0)));",
    // flat on the ground while it hugs it; a soft belly once it has lifted
    "  ev = min(ev, (h - bot) / max(0.25 * (top - bot), 1.0) + 1.0 - smoothstep(0.5, 3.0, bot));",
    // the rounded nose, in profile too: the front leans back with height
    "  float hr = clamp((h - bot) / max(top - bot, 1.0), 0.0, 1.0);",
    "  ev -= max(-behind + Hh * 0.9 * hr * hr, 0.0) / (0.5 * Hh);",
    "  ev = min(ev, (s + 5.0) / 10.0);",                           // nothing upstream of the vent
    "  return ev - (1.0 - uFlow.w) * 0.35 - smoothstep(9.0, 26.0, a) * 0.5 - smoothstep(2.5, 7.0, a) * (1.0 - src) * 0.9;",
    "}",
    "float flowEnv(vec3 q) {",
    "  if (uFlow.w <= 0.001) return -9.0;",
    "  return flowEnvS(flowAt(q - gQ));",
    "}",
    /* the jets: fingers of rock and steam thrown out of the crater, each bent
       over by its own load, fat at the tip where it has slowed */
    "float gJr;",
    "float jetEnv(vec3 q) {",
    "  if (uJetG.y <= 0.001) return -9.0;",
    "  float e = -9.0; float r0 = uJetG.x;",
    "  for (int i = 0; i < JETN; i++) {",
    "    if (uJetM[i].w <= 0.001) continue;",
    "    vec3 M = uJetM[i].xyz, T = uJet[i].xyz;",
    "    float rM = mix(r0, uJet[i].w, 0.62);",
    "    vec3 ab = M; float u = clamp(dot(q, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);",
    "    float r = mix(r0, rM, u);",
    "    float ej = 1.0 - length(q - ab * u) / r;",
    "    vec3 bc = T - M; float v = clamp(dot(q - M, bc) / max(dot(bc, bc), 1e-3), 0.0, 1.0);",
    "    float r2 = mix(rM, uJet[i].w, v);",
    "    float ej2 = 1.0 - length(q - M - bc * v) / r2;",
    "    if (ej2 > ej) { ej = ej2; r = r2; }",
    "    ej -= (1.0 - uJetM[i].w) * 1.2;",
    "    if (ej > e) { e = ej; gJr = r; }",
    "  }",
    "  return e - (1.0 - uJetG.y) * 1.2;",
    "}",
    "float envAll(vec3 q) { return max(max(smax(colEnv(q), umbEnv(q), 0.6), surgeEnv(q)), max(flowEnv(q), jetEnv(q))); }",
    /* THE FALL STREAKS under the downwind half of the deck. Ash leaves the
       belly and falls at a few m/s while the wind carries it, so a streak
       SLANTS downwind on its way down (the ash under a point left the deck
       upwind of it); it falls in shafts tens of metres across, from the
       Perlin-Worley billows, not in stripes; and it thins out as it nears
       the ground. Thin enough to see the land through, like a rain shaft. */
    "float fallDen(vec3 q) {",
    "  if (uUmb2.w <= 0.001) return 0.0;",
    "  float top = uUmb2.x - uUmb2.y * 0.3;",
    "  if (q.y > top) return 0.0;",
    "  float drop = top - q.y;",
    "  vec2 src = q.xz - uUmbDir * drop * 0.45;",
    "  float rr = umbRR(vec3(src.x, q.y, src.y));",
    "  vec2 d = src - uUmb.xy;",
    "  float dw = smoothstep(-0.1 * uUmb.z, 0.5 * uUmb.z, dot(d, uUmbDir));",
    "  if (dw * (1.0 - smoothstep(0.5, 0.95, rr)) <= 0.0) return 0.0;",
    "  vec4 N = noiseA(vec3(src.x * 0.0065, q.y * 0.0024 + uTime * 0.004, src.y * 0.0065));",
    "  float sh = smoothstep(0.42, 0.78, N.r * 0.7 + N.b * 0.3);",
    "  float hgt = clamp((q.y - (uGround - uVent.y)) / max(top - (uGround - uVent.y), 1.0), 0.0, 1.0);",
    "  return uUmb2.w * (1.0 - smoothstep(0.5, 0.95, rr)) * dw * sh * (0.1 + 0.9 * hgt * hgt) * smoothstep(0.0, 6.0, drop);",
    "}",
    /* the advected billow coordinate at q: UP the column, OUT with the deck,
       blended by which body owns the point. One atlas period is ~2.4 local
       radii, so the big billows are a little over half the column's radius
       across: a burp and the big one are both cauliflower, never noise soup.

       ISOTROPIC, AND STABLE IN TIME. The column's billow scale grows with
       height (s = a + b y), and the old coordinate was (y - t * rise) / s(y):
       its vertical rate carries t * rise * s' / s^2, so the clock itself
       squashed the noise vertically in one band and stretched it in another,
       worse every second (horizontal pancakes and vertical slabs by 20 s, and
       a fumarole that steams all match went to streaks). Now the vertical
       coordinate is the integral of 1/s, ln(1 + b y / a) / b, so a billow is
       as tall as it is wide at every height, and the climb is a fixed rate in
       those units, so time never multiplies a gradient. */
    "vec3 plumeCoord(vec3 q, float sc, float wU) {",
    "  float a = uCol.y * 0.85 + 2.0, b = 0.17;",
    "  float y = q.y;",
    "  float v = y > 0.0 ? log(1.0 + b * y / a) / b : y / a;",
    "  float sl = a + b * max(y, 0.0);",
    "  vec3 cc = vec3(q.x / sl, v - uTime * uRise / (a + b * gH * 0.3), q.z / sl);",
    "  float sw = uTime * 0.05 + q.y / (gH * 0.9 + 10.0);",
    "  cc.xz = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * cc.xz;",
    "  vec3 cu = vec3(q.x - uUmbDir.x * uTime * 2.2, q.y * 1.15, q.z - uUmbDir.y * uTime * 2.2) / sc;",
    "  return mix(cc, cu, wU) * 0.42;",
    "}",
    "",
    "void main() {",
    "  vec3 ro = cameraPosition;",
    "  vec3 rd = normalize(vWorld - ro);",
    "  vec3 inv = 1.0 / (sign(rd) * max(abs(rd), vec3(1e-5)) + vec3(step(abs(rd), vec3(0.0))) * 1e-5);",
    "  vec3 ta = (uBoxMin - ro) * inv, tb = (uBoxMax - ro) * inv;",
    "  vec3 tmn = min(ta, tb), tmx = max(ta, tb);",
    "  float t0 = max(max(max(tmn.x, tmn.y), tmn.z), 0.0);",
    "  float t1 = min(min(tmx.x, tmx.y), tmx.z);",
    "  if (rd.y < -1e-4) t1 = min(t1, (uGround - ro.y) / rd.y);",
    "  if (!(t1 > t0)) discard;",
    "  float n = max(uSteps, 8.0);",
    "  float baseL = max((t1 - t0) / n, 0.6);",
    "  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));",
    "  vec3 acc = vec3(0.0); float T = 1.0; float tW = 0.0; float wSum = 0.0;",
    "  gHs = max(uCol.x, 1.0);",
    "  gH = mix(gHs, max(gHs, uUmb2.x), clamp(uUmb2.z * 2.0, 0.0, 1.0));",
    "  float H = gH;",
    "  float th = max(uUmb2.y, 1.0);",
    "  float t = t0;",
    "  bool first = true;",
    "  float fineK = 1.0;",
    "  for (int i = 0; i < PLUME_MAXI; i++) {",
    "    if (t > t1 || T < 0.03) break;",
    "    vec3 q = ro + rd * t - uVent;",
    "    float ec = colEnv(q), eu = umbEnv(q), es = surgeEnv(q);",
    "    vec3 fq = vec3(0.0); float ef = -9.0;",
    "    if (uFlow.w > 0.001) { flowFrame(q); fq = flowAt(vec3(0.0)); ef = flowEnvS(fq); }",
    "    gJr = 1.0; float ej = jetEnv(q); float rJ = gJr;",
    "    float e0 = smax(ec, eu, 0.6);",
    "    float e = max(max(e0, es), max(ef, ej));",
    "    float fd = fallDen(q);",
    // the local billow scale: the column's own radius here, or the deck's thickness
    "    float wU = smoothstep(-0.25, 0.25, eu - ec);",
    "    float wS = smoothstep(-0.2, 0.2, es - e0);",
    "    float wF = smoothstep(-0.2, 0.2, ef - max(e0, es));",
    "    float wJ = smoothstep(-0.2, 0.2, ej - max(max(e0, es), ef));",
    "    float sc = mix(mix(colR(q.y) * 0.85 + 2.0, th * 0.9 + 2.0, wU), uSurge.y * 0.9 + 1.5, wS);",
    "    sc = mix(mix(sc, uFlow.z * 0.85 + 3.0, wF), rJ * 0.8 + 1.2, wJ);",
    "    float stepL = clamp(sc * 0.3, baseL * 0.25, baseL * 2.0) * fineK;",
    // the crater's light lives in the bottom few metres of the column: march
    // that layer finely or it comes out as horizontal bands
    // (only where it shows, at night; and eased out with height, or the change
    // of step is itself a seam across the column)
    "    if (uVentK > 0.12 && q.y > -2.0) stepL = min(stepL, mix(1.4, stepL, smoothstep(0.08 * H, 0.16 * H, q.y)));",
    "    if (first) { t += stepL * jit; first = false; continue; }",
    /* empty air: skip it, but no further than the NEAREST body allows, each
       measured in its own size. One shared scale (the dominant body's) let a
       ray under the deck leap ~100 m on the umbrella's 40 m billow scale,
       straight through a 15 m column: the standing column vanished and the
       leap's end left straight-edged slabs in it. */
    "    if (e < -0.6 && fd <= 0.0) {",
    "      float sk = min(min((-ec - 0.6) * colR(q.y) * 0.7, (-eu - 0.6) * th * 0.45), (-es - 0.6) * max(uSurge.y, 0.5) * 0.55);",
    "      sk = min(sk, min((-ef - 0.6) * uFlow.z * 0.5, (-ej - 0.6) * uJetG.x));",
    "      fineK = 1.0; t += stepL + max(sk, 0.0); continue;",
    "    }",
    // advected coordinates: up the column at the rise speed, out with the deck
    "    vec3 c = plumeCoord(q, sc, wU);",
    // the surge's billows roll OUT with it, off the ground
    "    if (wS > 0.001) {",
    "      float rho = length(q.xz); vec2 dir = rho > 1e-3 ? q.xz / rho : vec2(1.0, 0.0);",
    "      vec3 cs = vec3(q.x - dir.x * uTime * 3.0, (q.y - coneY(rho)) * 1.25 + uTime * 0.8, q.z - dir.y * uTime * 3.0) / sc * 0.42;",
    "      c = mix(c, cs, wS);",
    "    }",
    // the current's billows ride its own lane, rolling along it and boiling up
    "    if (wF > 0.001) c = mix(c, vec3(fq.x - uFlow3.x, fq.z * 1.1 - uFlow3.y, fq.y) / sc * 0.42, wF);",
    "    vec4 A1 = noiseA(c);",
    // the deck is eroded much harder than the column: billows, not a lens
    "    float base = e + (A1.r - 0.5) * mix(mix(1.05, 1.12, wU), 1.05 + 0.6 * (1.0 - uSurge.w), wS) + (A1.g - 0.5) * 0.3;",
    // steam tears: the Worley channel cuts it into ragged wisps, harder with height
    "    base -= uSteam.x * ((1.0 - A1.g) * (0.25 + 0.55 * smoothstep(0.05, 0.8, q.y / gH)) * uSteam.y + 0.06);",
    "    float d = 0.0;",
    /* THE SKIN: two more octaves, only near the surface (deep inside nothing
       shows), behind a hard edge. The old ramp faded the density in over a
       third of the column's radius, which is what a painted pillar looks like;
       an ash column's skin is a few metres of turbulence over an opaque body. */
    "    if (base > -0.08) {",
    "      vec4 A2 = noiseA(c * 3.07 + vec3(0.37, 0.11 - uTime * 0.012, 0.73));",
    "      float det = (A2.r - 0.5) * 0.34 + (A2.g - 0.5) * 0.2;",
    "#if PLUME_DETAIL > 0",
    "      if (base < 0.3) { vec4 A3 = noiseA(c * 8.7 + vec3(0.71, 0.29, 0.13)); det += (A3.g - 0.5) * 0.14 + (A3.b - 0.5) * 0.06; }",
    "#endif",
    // (a density current's edge is big rounded lobes: less fine tearing)
    "      det *= 1.0 - 0.45 * wF;",
    "      float b2 = base + det * (1.0 - smoothstep(0.15, 0.7, base));",
    "      d = smoothstep(-0.02, 0.15, b2) * (0.55 + 0.45 * smoothstep(0.08, 0.6, b2));",
    "      d *= mix(1.0, smoothstep(0.0, 1.0, uUmb2.z), wU);",      // the deck's fade, as density
    "      d *= mix(1.0, smoothstep(0.0, 1.0, uFlow.w), wF);",
    "      d *= mix(1.0, smoothstep(0.0, 1.0, uSurge.w), wS);",
    "    }",
    // walk the skin band at half the step: the edge is sampled, not skipped
    "    fineK = (base > -0.12 && base < 0.3) ? 0.5 : 1.0;",
    "    float dd = d + fd * 0.12;",
    "    if (dd > 0.003) {",
    "      float a = 1.0 - exp(-dd * uSigma * mix(1.8, 1.25, wU) * stepL / sc);",
    "      float L = sc * 1.1;",
    "      float o1 = envAll(q + uSunDir * L * 0.55);",
    "#if PLUME_TAPS > 1",
    "      float o2 = envAll(q + uSunDir * L * 1.6);",
    "#else",
    "      float o2 = o1 - 0.2;",
    "#endif",
    "      float od = max(o1 + 0.35, 0.0) + max(o2 + 0.35, 0.0) * 1.3 + d * 0.45;",
    /* THE BILLOW'S OWN SHADOW: the real density one short step toward the
       sun. The envelope taps above shade the column as a whole (the sun side
       light, the far side dark); this one shades every billow under the next
       one, which is what cauliflower IS: a lit crown and a dark crevice on
       each lump, all the way up. */
    "#if PLUME_DETAIL > 0",
    "      vec3 q2 = q + uSunDir * sc * 0.32;",
    "      vec3 c2 = mix(plumeCoord(q2, sc, wU), c + uSunDir * (0.32 * 0.42), wS);",
    "      if (wF > 0.001) { vec3 f2 = flowAt(q2 - gQ); c2 = mix(c2, vec3(f2.x - uFlow3.x, f2.z * 1.1 - uFlow3.y, f2.y) / sc * 0.42, wF); }",
    "      vec4 B1 = noiseA(c2);",
    "      float bl = envAll(q2) + (B1.r - 0.5) * mix(1.05, 1.12, wU) + (B1.g - 0.5) * 0.3;",
    "      float loc = max(bl + 0.05, 0.0) * 2.4;",
    "#else",
    "      float loc = 0.0;",       // a phone: the billows and the skin, the column-scale shadow only
    "#endif",
    "      float Ts = exp(-od * 2.2 - loc);",
    // what scatters round into the shade (an ash cloud is never black on its dark side)
    "      float ms = 0.2 * exp(-od * 0.5 - loc * 0.35);",
    // thin edges facing the light scatter less than the body (the powder term)
    "      float powder = 1.0 - exp(-d * 3.0);",
    "      float up = envAll(q + vec3(0.0, L * 0.9, 0.0));",
    "      float occ = clamp(1.0 - max(up + 0.3, 0.0) * 1.1, 0.18, 1.0);",
    "      float hy = clamp(q.y / H, 0.0, 1.0);",
    // a dirty-white steam fringe round the jet's margin, low on the column
    "      float steam = (1.0 - smoothstep(0.05, 0.3, hy)) * (1.0 - smoothstep(0.0, 0.4, base)) * (1.0 - wU) * (1.0 - wF);",
    // and the jet's core is darkest: it is still mostly rock
    "      float deep = (1.0 - smoothstep(0.0, 0.35, hy)) * smoothstep(0.2, 0.7, base) * (1.0 - wU) * (1.0 - wF);",
    // the current is darkest low in its body, where the rock is
    "      deep = max(deep, wF * (1.0 - smoothstep(0.0, 0.3, fq.z / uFlow.z)) * smoothstep(0.1, 0.6, base) * 0.7);",
    // a jet is black rock at its core, condensing white at its edges as it ages
    "      steam = mix(steam, clamp(uJetG.z * 0.9 + (1.0 - smoothstep(0.0, 0.45, base)) * 0.45, 0.0, 1.0), wJ);",
    "      deep = mix(deep, smoothstep(0.15, 0.6, base) * (1.0 - uJetG.z) * 0.9, wJ);",
    "      steam = max(steam, wS * 0.65);",                 // the surge is steam and grit
    "      deep *= 1.0 - wS;",
    "      vec3 lit = mix(uLit, uSteamLit, steam * 0.75);",
    "      vec3 sh = mix(mix(uShade, uSteamShade, steam * 0.7), uDeep, deep * 0.7);",
    "      lit = mix(lit, uDeep * 2.2, deep * 0.45);",
    "      lit *= 1.0 - 0.08 * wU;",
    "      vec3 col = mix(sh * (0.5 + 0.5 * occ), lit, clamp((Ts * (0.62 + 0.38 * powder) + ms) * uDay * (0.6 + 0.4 * occ), 0.0, 1.0));",
    /* the crater's light on the column's FOOT only: the bottom ~12% of the
       column, falling off fast. Ash is not fire; above that it is lit by the sun. */
    "      float vy = max(q.y, 0.0);",
    "      float vk = uVentK * exp(-vy / min(uVentReach, 0.045 * H + 2.0)) * (1.0 - smoothstep(0.05 * H, 0.13 * H, vy));",
    "      col += uVentCol * (vk * (0.35 + 0.65 * (1.0 - Ts)) * (1.0 - wU));",
    // the current's incandescent base, under the head, glowing through its own ash
    "      if (uFlow4.x > 0.001) {",
    "        float hb = exp(-max(fq.z, 0.0) / (uFlow.z * 0.14)) * exp(-max(uFlow.x - fq.x, 0.0) / (uFlow.z * 2.5));",
    "        col += uVentCol * (uFlow4.x * hb * wF * (0.3 + 0.7 * (1.0 - Ts)));",
    "      }",
    "      if (uFlash.w > 0.01) {",
    "        vec3 fp = q + uVent - uFlash.xyz;",
    "        col += uFlashCol * (uFlash.w * exp(-dot(fp, fp) / max(uFlashR * uFlashR, 1.0)));",
    "      }",
    "      float wgt = T * a;",
    "      acc += wgt * col;",
    "      tW += wgt * t; wSum += wgt;",
    "      T *= 1.0 - a;",
    "    }",
    "    t += stepL;",
    "  }",
    "  float alpha = 1.0 - T;",
    "  if (!(alpha > 0.004)) discard;",
    "  float tHit = wSum > 1e-4 ? tW / wSum : t0;",
    "  vec3 cOut = max(acc / alpha, vec3(0.0));",
    "  if (uFog.x > 0.5) cOut = mix(cOut, uFogCol, smoothstep(uFog.y, uFog.z, tHit));",
    "#ifdef HAS_FRAG_DEPTH",
    "  vec4 clip = projectionMatrix * viewMatrix * vec4(ro + rd * tHit, 1.0);",
    "  gl_FragDepthEXT = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 0.999999);",
    "#endif",
    "  gl_FragColor = vec4(cOut, 1.0);",
    "  #include <tonemapping_fragment>",
    "  #include <colorspace_fragment>",
    "  gl_FragColor = vec4(clamp(gl_FragColor.rgb, 0.0, 1.0) * alpha, alpha);",
    "}",
  ].join("\n");

  /* The shared program: every plume material is built with the same source
     and defines, so r128's program cache links it ONCE — and V.prewarm()
     builds a throwaway one during the unrest so that link happens while
     the mountain is only steaming, not in the frame the column is born. */
  const FLOWN = 12, JETN = 6;
  function vec4s(n) { const a = []; for (let i = 0; i < n; i++) a.push(new THREE.Vector4()); return a; }
  function plumeTier() {
    const dev = CBZ.deviceClass || "desktop";
    let steps = Math.round(q(14, 30));
    // the skin band walks at half step, so the loop gets more room to finish
    let maxi = Math.round(q(48, 96));
    if (dev === "phone") {
      steps = Math.min(steps, 14);
      maxi = Math.min(maxi, 24);
    } else if (dev === "tablet") {
      steps = Math.min(steps, 20);
      maxi = Math.min(maxi, 32);
    }
    return { steps: steps, maxi: maxi, taps: q(0, 1) > 0.5 ? 2 : 1, detail: q(0, 1) > 0.45 ? 1 : 0 };
  }
  /* the shared Perlin-Worley atlas (systems/volfx.js): every plume material
     takes it the moment it exists; until then the value-noise stand-in */
  function plumeAtlas(U) {
    const VN = CBZ.volNoise;
    if (!VN) return;
    if (VN.done && VN.tex) { U.uAtlas.value = VN.tex; U.uHasAtlas.value = 1; return; }
    if (VN.onReady) VN.onReady(function (tex) { U.uAtlas.value = tex; U.uHasAtlas.value = 1; });
    if (VN.arm) { try { VN.arm(); } catch (e) {} }
  }
  function plumeMaterial() {
    const R = CBZ.renderer;
    /* THE WEBGPU RENDERER draws no ShaderMaterial: the same march in TSL
       (world/plume_node.js), with a uniforms object of the same shape */
    if (R && R.isWebGPURenderer && CBZ.plumeNode) {
      const tierN = plumeTier();
      const built = CBZ.plumeNode.make(tierN, plumeNoise(), FLOWN, JETN);
      plumeAtlas(built.U);
      return built.mat;
    }
    const fragDepth = !!(R && R.capabilities && (R.capabilities.isWebGL2 ||
      (R.extensions && R.extensions.has && R.extensions.has("EXT_frag_depth"))));
    const tier = plumeTier();
    const C = function () { return new THREE.Color(0, 0, 0); };
    const U = {
      uNoise: { value: plumeNoise() },
      uBoxMin: { value: new THREE.Vector3() }, uBoxMax: { value: new THREE.Vector3() },
      uVent: { value: new THREE.Vector3() },
      uCol: { value: new THREE.Vector4(1, 5, 0, 0) },
      uCol2: { value: new THREE.Vector4(1, 0, 0, 0) },
      uUmb: { value: new THREE.Vector4(0, 0, 10, 0) },
      uUmb2: { value: new THREE.Vector4(100, 20, 0, 0) },
      uUmbDir: { value: new THREE.Vector2(1, 0) },
      uGround: { value: 0 }, uTime: { value: 0 }, uSteps: { value: tier.steps }, uSigma: { value: 5.0 }, uRise: { value: 8 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3).normalize() },
      uLit: { value: C() }, uShade: { value: C() }, uDeep: { value: C() },
      uSteamLit: { value: C() }, uSteamShade: { value: C() },
      uVentCol: { value: C() }, uVentK: { value: 0 }, uVentReach: { value: 20 }, uDay: { value: 1 },
      uFlash: { value: new THREE.Vector4() }, uFlashR: { value: 20 }, uFlashCol: { value: C() },
      uFog: { value: new THREE.Vector4() }, uFogCol: { value: C() },
      uAtlas: { value: null }, uHasAtlas: { value: 0 },
      uSteam: { value: new THREE.Vector4(0, 1, 0, 0) },
      uSurge: { value: new THREE.Vector4(1, 1, 0, 0) }, uCone: { value: new THREE.Vector4(0, 6, 36, 1.65) },
      uFlowP: { value: vec4s(FLOWN) },
      uFlow: { value: new THREE.Vector4(0, 40, 20, 0) }, uFlow2: { value: new THREE.Vector4(12, 0, 100, 0) },
      uFlow3: { value: new THREE.Vector4() }, uFlow4: { value: new THREE.Vector4() },
      uJet: { value: vec4s(JETN) }, uJetM: { value: vec4s(JETN) }, uJetG: { value: new THREE.Vector4(2, 0, 0, 0) },
    };
    plumeAtlas(U);
    const defs = { PLUME_MAXI: tier.maxi, PLUME_TAPS: tier.taps, PLUME_DETAIL: tier.detail, FLOWN: FLOWN, JETN: JETN };
    if (fragDepth) defs.HAS_FRAG_DEPTH = 1;
    const mat = new THREE.ShaderMaterial({
      uniforms: U, vertexShader: PLUME_VS, fragmentShader: PLUME_FS, defines: defs,
      transparent: true, depthWrite: false, depthTest: true,
      side: THREE.BackSide, fog: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    mat.extensions = { fragDepth: fragDepth };
    return mat;
  }
  let _plumeBox = null;
  function plumeBox() { return _plumeBox || (_plumeBox = new THREE.BoxGeometry(1, 1, 1)); }
  let _plumeWarm = null;
  function plumeWarm() {
    if (_plumeWarm || !CBZ.scene) return;
    try {
      const m = new THREE.Mesh(plumeBox(), plumeMaterial());
      m.frustumCulled = false; m.scale.setScalar(0.001); m.position.set(0, -500, 0);
      m.renderOrder = 7;
      let frames = 0;
      /* linked after its first draw; it then just stays hidden. Disposing it
         would drop r128's last reference to the program and the real column
         would link it again in its own birth frame. */
      m.onAfterRender = function () { if (++frames >= 2) m.visible = false; };
      CBZ.scene.add(m);
      _plumeWarm = m;
    } catch (e) { _plumeWarm = {}; }
  }

  const _sun3 = new THREE.Vector3(0.5, 0.7, 0.3);
  function sunDir3() {
    const s = CBZ.sun;
    if (s && s.position) {
      let dx = s.position.x, dy = s.position.y, dz = s.position.z;
      const tg = CBZ.sunTarget;
      if (tg && tg.position) { dx -= tg.position.x; dy -= tg.position.y; dz -= tg.position.z; }
      const L = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (L > 1e-4) _sun3.set(dx / L, Math.max(-0.2, dy / L), dz / L).normalize();
    } else {
      const b = sunBearing();
      _sun3.set(b.x * 0.6, 0.8, b.z * 0.6).normalize();
    }
    return _sun3;
  }
  function nightNow(opts) {
    return (opts && opts.night != null) ? clamp(+opts.night, 0, 1)
      : clamp(1 - (0.5 + 2.2 * (CBZ.sunHeight != null ? CBZ.sunHeight : 0.5)), 0, 1);
  }

  /* plumeVolume(parent): the one body both handles write into. The column
     owns the vent and the clock; the umbrella attaches to the column's
     volume (or makes its own when raised alone). Released by refcount. */
  function plumeVolume(parent) {
    const mat = plumeMaterial();
    const U = mat.uniforms;
    const mesh = new THREE.Mesh(plumeBox(), mat);
    mesh.name = "volcanoPlumeVolume";
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.visible = false;
    parent.add(mesh);
    // screen-authored palette (see screenHex): neutral, faintly warm, never blue
    const P = {
      litD: new THREE.Color(screenHex(148, 139, 127)), shadeD: new THREE.Color(screenHex(50, 45, 41)),
      deepD: new THREE.Color(screenHex(26, 23, 21)),
      steamLitD: new THREE.Color(screenHex(194, 188, 178)), steamShadeD: new THREE.Color(screenHex(96, 92, 87)),
      litN: new THREE.Color(screenHex(30, 28, 27)), shadeN: new THREE.Color(screenHex(13, 12, 12)),
      deepN: new THREE.Color(screenHex(9, 8, 8)),
      steamN: new THREE.Color(screenHex(26, 25, 24)),
      wispLitD: new THREE.Color(screenHex(226, 224, 218)), wispShadeD: new THREE.Color(screenHex(150, 150, 148)),
      wispN: new THREE.Color(screenHex(58, 60, 64)),
      dustLitD: new THREE.Color(screenHex(178, 163, 142)), dustShadeD: new THREE.Color(screenHex(96, 88, 78)),
    };
    U.uVentCol.value.setHex(screenHex(236, 112, 40));
    U.uFlashCol.value.setHex(screenHex(228, 230, 238));
    const vent = new THREE.Vector3(), _wp = new THREE.Vector3();
    const box = { x0: -1, x1: 1, y0: -1, y1: 1, z0: -1, z1: 1 };
    const vol = {
      mesh: mesh, U: U, refs: 0, t: 0, owner: null, parent: parent,
      ventLocal: new THREE.Vector3(), groundLocal: 0,
      setVent(x, y, z) { vol.ventLocal.set(x, y, z); return vol; },
      steam: false, dust: false,
      light(night, fogless) {
        const k = night;
        if (vol.dust) {
          // a landing's dust is the ground thrown up: pale, warm, never ash-black
          U.uLit.value.copy(P.dustLitD).lerp(P.litN, k);
          U.uShade.value.copy(P.dustShadeD).lerp(P.shadeN, k * 0.92);
          U.uDeep.value.copy(U.uShade.value);
        } else if (vol.steam) {
          // a fumarole is condensed water: white where the sun has it, a
          // soft blue-free grey in its own shade, never an ash colour
          U.uLit.value.copy(P.wispLitD).lerp(P.wispN, k);
          U.uShade.value.copy(P.wispShadeD).lerp(P.wispN, k * 0.92);
          U.uDeep.value.copy(U.uShade.value);
        } else {
          U.uLit.value.copy(P.litD).lerp(P.litN, k);
          U.uShade.value.copy(P.shadeD).lerp(P.shadeN, k * 0.92);
          U.uDeep.value.copy(P.deepD).lerp(P.deepN, k);
        }
        U.uSteamLit.value.copy(P.steamLitD).lerp(P.steamN, k);
        U.uSteamShade.value.copy(P.steamShadeD).lerp(P.steamN, k * 0.92);
        U.uDay.value = 1 - k;
        U.uSunDir.value.copy(sunDir3());
        const f = CBZ.scene && CBZ.scene.fog;
        if (!fogless && f && f.isFog) { U.uFog.value.set(1, f.near, f.far, 0); U.uFogCol.value.copy(f.color); }
        else U.uFog.value.x = 0;
      },
      /* the march box, recomputed from the shape uniforms every update:
         column + deck + fall streaks, with room for the noise to bulge */
      sync() {
        const c = U.uCol.value, c2 = U.uCol2.value, um = U.uUmb.value, u2 = U.uUmb2.value;
        let any = false;
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
        if (c.w > 0.001) {
          // the shader's gH: the column reaches the deck while one is up
          const H = Math.max(1, c.x, u2.z > 0.001 ? u2.x : 0);
          // (a steam wisp spreads ~1.9x as the wind mixes it: colR's uSteam term)
          const rT = (c.y + 0.2 * H) * 1.4 * (1 + 1.4 * c.z) * 1.6 * (vol.steam ? 1.9 : 1) + 2;
          const lx = c2.x * c2.z, lz = c2.y * c2.z;
          x0 = Math.min(x0, Math.min(0, lx) - rT); x1 = Math.max(x1, Math.max(0, lx) + rT);
          z0 = Math.min(z0, Math.min(0, lz) - rT); z1 = Math.max(z1, Math.max(0, lz) + rT);
          // (down over the rim too: a collapsing foot drapes the summit, colEnv's taper)
          y0 = Math.min(y0, c2.w - 2, -c.y * (1 + 1.4 * c.z) * 0.8 - 2); y1 = Math.max(y1, H + rT * 0.45 + 2);
          any = true;
        }
        if (u2.z > 0.001) {
          const ext = (um.z + um.w) * 1.15 + u2.y;
          x0 = Math.min(x0, um.x - ext); x1 = Math.max(x1, um.x + ext);
          z0 = Math.min(z0, um.y - ext); z1 = Math.max(z1, um.y + ext);
          const lowY = u2.w > 0.001 ? (vol.groundLocal - vol.ventLocal.y - 1) : (u2.x - u2.y * 1.5);
          y0 = Math.min(y0, lowY); y1 = Math.max(y1, u2.x + u2.y * 2.1);
          any = true;
        }
        const sg = U.uSurge.value, cn = U.uCone.value;
        if (sg.w > 0.001) {
          const ext = sg.x + sg.y * 2 + 2;
          x0 = Math.min(x0, -ext); x1 = Math.max(x1, ext);
          z0 = Math.min(z0, -ext); z1 = Math.max(z1, ext);
          y0 = Math.min(y0, -cn.x - 2); y1 = Math.max(y1, sg.y * 2.2 + 2);
          any = true;
        }
        // the density current: its lane up to the nose, as wide and as tall
        // as flowEnvS can make it (the lofting ash and its wind drift included)
        const fl = U.uFlow.value, f2 = U.uFlow2.value, f3 = U.uFlow3.value;
        if (fl.w > 0.001) {
          const aMax = fl.x / Math.max(1, fl.y) + f2.y;
          const top = Math.min(fl.z * 6, fl.z * (1.1 + 0.4 * Math.sqrt(aMax) + 0.32 * Math.max(aMax - 1.5, 0))) * 1.35 + 3;
          const wd = f2.x * (1 + 0.045 * Math.min(aMax, 16)) * 1.2 * 1.5 + 3;
          const dr = Math.max(aMax - 2, 0) * 0.55 * Math.hypot(f3.z, f3.w);
          const P = U.uFlowP.value;
          for (let i = 0; i < P.length; i++) {
            const p = P[i];
            if (i > 0 && P[i - 1].w > fl.x + fl.z) break;
            x0 = Math.min(x0, p.x - wd - Math.max(0, -f3.z) * dr); x1 = Math.max(x1, p.x + wd + Math.max(0, f3.z) * dr);
            z0 = Math.min(z0, p.z - wd - Math.max(0, -f3.w) * dr); z1 = Math.max(z1, p.z + wd + Math.max(0, f3.w) * dr);
            y0 = Math.min(y0, p.y - 2); y1 = Math.max(y1, p.y + top);
          }
          any = true;
        }
        // the jets: every finger's bend and tip, and the fat end
        const jg = U.uJetG.value;
        if (jg.y > 0.001) {
          const J = U.uJet.value, JM = U.uJetM.value;
          for (let i = 0; i < J.length; i++) {
            if (JM[i].w <= 0.001) continue;
            const r = J[i].w * 1.6 + 2;
            x0 = Math.min(x0, Math.min(0, JM[i].x, J[i].x) - r); x1 = Math.max(x1, Math.max(0, JM[i].x, J[i].x) + r);
            z0 = Math.min(z0, Math.min(0, JM[i].z, J[i].z) - r); z1 = Math.max(z1, Math.max(0, JM[i].z, J[i].z) + r);
            y0 = Math.min(y0, Math.min(0, JM[i].y, J[i].y) - r); y1 = Math.max(y1, Math.max(0, JM[i].y, J[i].y) + r);
          }
          any = true;
        }
        mesh.visible = any;
        if (!any) return;
        box.x0 = x0; box.x1 = x1; box.y0 = y0; box.y1 = y1; box.z0 = z0; box.z1 = z1;
        const v = vol.ventLocal;
        mesh.position.set(v.x + (x0 + x1) * 0.5, v.y + (y0 + y1) * 0.5, v.z + (z0 + z1) * 0.5);
        mesh.scale.set(Math.max(0.1, x1 - x0), Math.max(0.1, y1 - y0), Math.max(0.1, z1 - z0));
        // the shader works in WORLD space: the parent may sit anywhere
        _wp.set(0, 0, 0);
        if (parent.matrixWorld) _wp.setFromMatrixPosition(parent.matrixWorld);
        vent.copy(v).add(_wp);
        U.uVent.value.copy(vent);
        U.uGround.value = vol.groundLocal + _wp.y;
        U.uBoxMin.value.set(vent.x + x0, vent.y + y0, vent.z + z0);
        U.uBoxMax.value.set(vent.x + x1, vent.y + y1, vent.z + z1);
      },
      acquire(who) { vol.refs++; if (!vol.owner) vol.owner = who; return vol; },
      release(who) {
        if (vol.owner === who) vol.owner = null;
        if (--vol.refs > 0) { vol.sync(); return; }
        if (mesh.parent) mesh.parent.remove(mesh);
        mat.dispose();
      },
    };
    return vol;
  }
  V.plumeVolume = plumeVolume;
  /* the cone under a vent, fitted for the shader's coneY: the vent's height
     over the plain, the rim and foot radii, and the profile's exponent from
     the ground half way down the flank */
  function fitCone(vol, x, y, z, rim, coneR, groundAt) {
    let foot = 0, half = 0;
    for (let k = 0; k < 8; k++) {
      const a = k * 0.785;
      foot += groundAt(x + Math.cos(a) * coneR * 1.05, z + Math.sin(a) * coneR * 1.05);
      half += groundAt(x + Math.cos(a) * (rim + (coneR - rim) * 0.5), z + Math.sin(a) * (rim + (coneR - rim) * 0.5));
    }
    foot /= 8; half /= 8;
    const A = Math.max(1, y - foot);
    const hk = clamp((half - foot) / A, 0.02, 0.98);
    vol.U.uCone.value.set(A, rim, coneR, clamp(Math.log(hk) / Math.log(0.5), 0.6, 3));
  }

  V.ashColumn = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const x = +o.x || 0, z = +o.z || 0;
    const baseY = o.y != null ? +o.y : 0;
    const height = o.height > 0 ? +o.height : 55;
    const r0 = o.r > 0 ? +o.r : 7;
    /* `fogless`: the column is the eruption's LANDMARK — a 180 m pillar
       whose head sits 250+ m from any camera was being dissolved by the
       eruption's own fog wall (city/nukefx.js made the same call). */
    const fogless = !!o.fogless;
    const vol = plumeVolume(parent);
    vol.setVent(x, baseY, z);
    const U = vol.U;
    // the cone it stands on, so a collapsing foot pours down the flanks
    if (o.groundAt && o.coneR > 0) fitCone(vol, x, baseY, z, o.rim > 0 ? +o.rim : r0, +o.coneR, o.groundAt);
    /* RISE: the head reaches full height in ~5.5 s (gas-thrust jet slowing
       to neutral buoyancy) and the column grows honestly from an empty vent
       instead of appearing whole. */
    const RISE = 5.5;
    U.uCol.value.set(0.5, r0, 0, 1);
    U.uRise.value = 3 + 0.075 * height;          // the billows' climb, m/s
    U.uVentReach.value = 20 + 1.1 * r0;          // the crater's glow reaches ~2 vent diameters up
    let t = 0, dead = false, done = false;
    /* COLLAPSE. A Plinian column stands only while the jet keeps it
       buoyant: when the mass flux outruns the air it can entrain, the dense
       core falls back on the vent and its foot billows outward over the
       rim — the birth of the density current. hk is the standing fraction:
       it sags to ~0.38 over 1.2 s, holds while the collapse feeds the
       current, and rebuilds over six seconds. */
    let slumpT = -1, hk = 1;
    function ease(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
    /* WANING: the vent stops feeding the column. The root lifts off the
       vent and climbs after the last of the ash while the body thins, so
       the pillar detaches and disperses instead of popping. */
    let waning = false, waneT = 0;
    const WANE = 9;
    let flashK = 0;
    const handle = {
      kind: "column", group: vol.mesh, volume: vol,
      get topY() { return baseY + height * hk; },   // standing top; the drawn body still reaches the deck
      get standing() { return hk; },
      get collapsing() { return slumpT >= 0; },
      get done() { return done; },
      height: height, baseY: baseY, x: x, z: z, r: r0,
      collapse() { if (slumpT < 0 || slumpT > 3.2) slumpT = 0; return handle; },
      wane() { waning = true; return handle; },
      flash(px, py, pz, k, rad) {
        flashK = Math.max(flashK, k == null ? 1 : +k);
        let wx = 0, wy = 0, wz = 0;
        if (parent.matrixWorld) { const e = parent.matrixWorld.elements; wx = e[12]; wy = e[13]; wz = e[14]; }
        U.uFlash.value.set(px + wx, py + wy, pz + wz, flashK);
        U.uFlashR.value = rad > 0 ? +rad : 20;
        return handle;
      },
      /* opts.night (0 day .. 1 night) is the caller's day clock; absent, the
         sky's own sun height answers. */
      update(dt, wx, wz, opts) {
        if (dead || done) return handle;
        if (!(dt > 0)) return handle;
        if (dt > 0.2) dt = 0.2;
        t += dt;
        vol.t += dt;
        U.uTime.value = vol.t;
        if (slumpT >= 0) {
          slumpT += dt;
          if (slumpT < 1.2) hk = 1 - 0.62 * ease(slumpT / 1.2);
          else if (slumpT < 3.2) hk = 0.38;
          else if (slumpT < 9.2) hk = 0.38 + 0.62 * ease((slumpT - 3.2) / 6);
          else { hk = 1; slumpT = -1; }
        }
        flashK *= Math.exp(-dt * 16);
        if (flashK < 0.01) flashK = 0;
        U.uFlash.value.w = flashK;
        const grow = 1 - Math.pow(1 - Math.min(1, t / RISE), 1.45);
        let pres = 1, cut = 0;
        if (waning) {
          waneT += dt;
          const k = clamp(waneT / WANE, 0, 1);
          pres = 1 - k * k;
          cut = height * hk * ease(k) * 0.85;
          if (k >= 1) { done = true; pres = 0; }
        }
        U.uCol.value.set(Math.max(0.5, height * hk * grow), r0, 1 - hk, pres);
        U.uCol2.value.set(wx || 0, wz || 0, height * 0.27 * hk, cut);
        const night = nightNow(opts);
        // by day the crater's light is lost on the black foot of the jet; by night it is the orange underlight
        U.uVentK.value = waning ? 0 : (0.025 + 0.8 * night * night);
        vol.light(night, fogless);
        vol.sync();
        return handle;
      },
      dispose() {
        if (dead) return;
        dead = true;
        U.uCol.value.w = 0;
        vol.release(handle);
        const k = LIVE.column.indexOf(handle); if (k >= 0) LIVE.column.splice(k, 1);
      },
    };
    vol.acquire(handle);
    LIVE.column.push(handle);
    return handle;
  };

  /* ============================================================
     THE UMBRELLA CLOUD — where a Plinian column stops climbing.

     A Plinian column climbs until its mixture of hot gas, ash and entrained
     air is no denser than the air around it, overshoots a little, then
     SPREADS SIDEWAYS as a gravity current at that height. That flat, dark,
     ever-widening deck is the eruption's real footprint: the ash that
     buries the downwind town falls OUT OF IT.

       SPREAD   r ~ t^(3/4) (Sparks et al.), from the head's width to rMax.
       WIND     it cannot spread upwind faster than the wind pushes it back,
                so the deck is an off-centre lens stretched downwind.
       LENS     thickest over the vent (the overshoot dome), thin at the rim;
                belly in its own shadow (the volume's sun taps do that).
       CURTAINS once the deck is a few seconds old, fall streaks hang under
                its downwind half.

     Drawn by the column's plume volume (one body, no seam where the head
     meets the deck). coverAt(x, z) is the analytic footprint the caller
     reads to darken the sky — the same lens the shader draws.
     ============================================================ */
  V.umbrella = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const x0 = +o.x || 0, z0 = +o.z || 0;
    const y0 = o.y != null ? +o.y : 120;
    const thick = o.thick > 0 ? +o.thick : 30;
    const r0 = o.r0 > 0 ? +o.r0 : 30;
    const rMax = Math.max(r0 + 1, o.rMax > 0 ? +o.rMax : 150);
    const stretchMax = o.stretch > 0 ? +o.stretch : 80;
    const T = o.spreadSecs > 0 ? +o.spreadSecs : 22;
    const groundY = o.groundY != null ? +o.groundY : 0;
    const fogless = !!o.fogless;
    // ride the column's volume when there is one over this vent
    let col = o.column && o.column.volume ? o.column : null;
    if (!col) {
      for (let i = LIVE.column.length - 1; i >= 0; i--) {
        const c = LIVE.column[i];
        if (c.volume && c.volume.parent === parent && Math.hypot(c.x - x0, c.z - z0) < 30) { col = c; break; }
      }
    }
    const vol = col ? col.volume : plumeVolume(parent);
    if (!col) vol.setVent(x0, y0 - thick, z0);
    const U = vol.U;
    const vy = vol.ventLocal.y;
    let age = 0, feed = 1, fade = 1, cx = x0, cz = z0, R = r0, S = 0, dead = false, done = false;
    let ux = 1, uz = 0, flashK = 0;
    const handle = {
      kind: "umbrella", group: vol.mesh, y: y0, thick: thick, volume: vol,
      get radius() { return R; },
      get stretch() { return S; },
      get downwindReach() { return R + S; },
      get centre() { return { x: cx, z: cz }; },
      get age() { return age; },
      get done() { return done; },
      get fade() { return fade; },
      // the column stopped feeding it: the deck drifts off downwind and thins
      starve() { feed = 0; return handle; },
      flash(px, py, pz, k, rad) {
        flashK = Math.max(flashK, k == null ? 1 : +k);
        let wx = 0, wy = 0, wz = 0;
        if (parent.matrixWorld) { const e = parent.matrixWorld.elements; wx = e[12]; wy = e[13]; wz = e[14]; }
        U.uFlash.value.set(px + wx, py + wy, pz + wz, Math.max(U.uFlash.value.w, flashK));
        U.uFlashR.value = Math.max(U.uFlashR.value, rad > 0 ? +rad : 30);
        return handle;
      },
      /* 0..1: how much deck is overhead at (x, z) — the shader's own lens */
      coverAt(x, z) {
        if (dead || fade <= 0) return 0;
        const dx = x - cx, dz = z - cz;
        const a = dx * ux + dz * uz, c = -dx * uz + dz * ux;
        const ex = a > 0 ? R + S : R * 0.9, ey = R + 0.22 * S;
        const qq = (a * a) / (ex * ex) + (c * c) / (ey * ey);
        return fade * clamp((1.12 - qq) / 0.42, 0, 1) * clamp(age / 3, 0, 1);
      },
      update(dt, wx, wz, opts) {
        if (dead || done) return handle;
        if (!(dt > 0)) return handle;
        if (dt > 0.2) dt = 0.2;
        age += dt;
        // the column owns the clock while it stands; alone, the deck keeps it
        if (!vol.owner || vol.owner === handle || (vol.owner.done)) { vol.t += dt; U.uTime.value = vol.t; }
        const wl = Math.hypot(wx || 0, wz || 0);
        if (wl > 1e-3) {
          ux += ((wx / wl) - ux) * Math.min(1, dt * 0.5);
          uz += ((wz / wl) - uz) * Math.min(1, dt * 0.5);
          const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
        }
        if (feed > 0) {
          const k = Math.min(1, age / T);
          R = r0 + (rMax - r0) * Math.pow(k, 0.75);
          S = stretchMax * k;
        } else {
          // starved: the whole deck rides the wind off the island and thins
          const ws = opts && opts.windSpeed > 0 ? +opts.windSpeed : 6;
          cx += ux * ws * dt; cz += uz * ws * dt;
          S += ws * 0.4 * dt;
          fade -= dt / 26;
          if (fade <= 0) { fade = 0; done = true; U.uUmb2.value.z = 0; U.uUmb2.value.w = 0; vol.sync(); return handle; }
        }
        flashK *= Math.exp(-dt * 14);
        if (flashK < 0.01) flashK = 0;
        if (vol.owner === handle || !vol.owner || vol.owner.done) U.uFlash.value.w = flashK;
        const grow = clamp(age / 2.5, 0, 1);
        const fallK = clamp((age - 5) / 6, 0, 1) * fade;
        U.uUmb.value.set(cx - vol.ventLocal.x, cz - vol.ventLocal.z, R, S);
        U.uUmb2.value.set(y0 - vy, thick, fade * grow, (y0 - thick * 0.5 - groundY) > 8 ? fallK * 0.8 : 0);
        U.uUmbDir.value.set(ux, uz);
        vol.groundLocal = groundY;
        if (!col || col.done) vol.light(nightNow(opts), fogless);
        vol.sync();
        return handle;
      },
      dispose() {
        if (dead) return;
        dead = true;
        U.uUmb2.value.z = 0; U.uUmb2.value.w = 0;
        vol.release(handle);
        const k = LIVE.umbrella.indexOf(handle); if (k >= 0) LIVE.umbrella.splice(k, 1);
      },
    };
    vol.acquire(handle);
    LIVE.umbrella.push(handle);
    return handle;
  };

  /* ============================================================
     THE PHREATIC BLAST — the mountain clearing its throat.

     Before fresh magma reaches the surface it flashes the groundwater
     above it to steam, and the summit fails in one violent, cold, DIRTY
     explosion: no incandescence, just shattered old rock and boiling water
     thrown out of the crater. The classic photographs (Ontake 2014, Whakaari
     2019, Taal 2020) all show the same two shapes:

       THE COCK'S TAIL  a crown of black-grey jets fanned out of the crater at
                        30-80 degrees, each one dragging a train of debris,
                        decelerating hard in the air and then hanging there
                        while it condenses whiter at the edges;
       THE BASE SURGE   a low ring of steam and grit that leaves the crater
                        rim sideways and rolls DOWN the cone faster than a
                        car, hugging the ground, thinning as it goes.

     All of it is the plume volume (2026-10-28/29, "the smoke looks so
     fake" and "flat is so dumb": the surge was a ring of sixty lit puff
     cards, a necklace of grey marbles round the summit, and the jets were
     sixty more). The BASE SURGE is a rolling head and a thinning sheet
     measured off the cone's own ground, fitted from groundAt; the central
     jet is the column body, its foot slumping out over the rim; and the
     COCK'S-TAIL JETS are bent fingers (jetEnv): each tip flies the analytic
     linear-drag trajectory (decelerating in a second, then falling at its
     terminal speed), the finger is the curve it traced, black rock at the
     core and condensing white at the edges as it ages.
     surgeAt(x, z) is the scalding steam band for the caller's damage pass —
     the same front the volume draws.
     ============================================================ */
  V.phreatic = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const x = +o.x || 0, z = +o.z || 0;
    const y = o.y != null ? +o.y : groundAt(x, z);
    const mag = clamp(o.mag != null ? +o.mag : 0.5, 0, 1);
    const rim = o.r > 0 ? +o.r : 6;
    const coneR = o.coneR > 0 ? +o.coneR : 36;
    // THE VOLUME: the central jet, the cock's-tail jets and the base surge, one body
    let vol = null;
    try { vol = plumeVolume(parent); } catch (e) { vol = null; }
    if (vol) {
      vol.setVent(x, y, z);
      vol.groundLocal = groundAt(x + coneR * 1.6, z) - 1;
      fitCone(vol, x, y, z, rim, coneR, groundAt);
      vol.U.uVentK.value = 0;
      vol.acquire("phreatic");
    }
    let seed = ((o.salt | 0) ^ 0x2545f491) >>> 0;
    const rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    /* the cock's-tail jets: fanned out of the crater, none straight up (the
       central jet is the column body). A tip under linear drag k and gravity
       g has the closed form below: it shoots out, stalls within a second and
       falls at its terminal speed g/k, so the finger it traces bends over. */
    const K = Math.min(JETN, 4 + Math.round(2 * mag));
    const jets = [];
    for (let j = 0; j < K; j++) {
      const az = (j / K) * 6.2832 + (rnd() - 0.5) * 0.8;
      const el = 0.55 + rnd() * 0.7;
      jets.push({
        cx: Math.cos(az) * Math.cos(el), cz: Math.sin(az) * Math.cos(el), sy: Math.sin(el),
        v: (24 + 30 * mag) * (0.75 + 0.5 * rnd()), k: 1.1 + 0.5 * rnd(),
        t0: rnd() * 0.25, life: 3.6 + 2.2 * rnd(),
      });
    }
    const JG = 9.8;
    function jetAt(J, a, out) {
      const e = 1 - Math.exp(-J.k * a);
      const r = J.v / J.k * e;
      out.x = J.cx * r; out.z = J.cz * r;
      out.y = J.sy * r - JG / J.k * (a - e / J.k);
      return out;
    }
    const _jm = { x: 0, y: 0, z: 0 }, _jt = { x: 0, y: 0, z: 0 };
    const SURGE_V = 16 + 14 * mag;
    let t = 0, dead = false, done = false, surgeR = rim;
    /* ---- THE GPU PATH: the "2D rocks rolling down the mountain" -------
       OWNER, 2026-11-02, on the cock's-tail jets: "little dark gray clouds
       that look like literally 2D rocks that just kind of roll down the side
       of the mountain, which looks stupid." They were the jets' fat tips: a
       sphere of dark density per finger that came down on the flank and
       slid there. What a phreatic blast really throws is ROCK and the grit
       it is breaking into. So, under the WebGPU renderer:
         ROCK     real 3D blocks (systems/gpufx.js rock pool) launched along
                  each jet, falling, bouncing, rolling and tumbling down the
                  cone on the height field, shedding lit grit as they go;
         THE JET  heavy dark dust shed along each jet's own trajectory (the
                  same drag law), lit by the sun and the crater, which falls
                  back onto the cone and RUNS DOWN it as a ground-hugging,
                  billowing current (the dust look's downslope gravity);
         SURGE    the base surge's ring as the same dust, pale with steam,
                  rolling outward and down the cone from the rim.
       The central jet stays the plume volume's column. */
    const GPx = gpu();
    const fired = new Uint8Array(JETN);
    let surgeAcc = 0, blastLight = null;
    const fxr = Math.random;
    function gpuBlast(dt, ww) {
      if (!blastLight && t < 0.3) blastLight = clight({ x: x, y: y + 6, z: z, color: 0xffb070, intensity: 4 + 3 * mag, distance: 60 + 40 * mag, flicker: 0.4 });
      if (blastLight) blastLight.power(t < 2.5 ? (4 + 3 * mag) * (1 - t / 2.5) : 0);
      for (let j = 0; j < jets.length; j++) {
        const J = jets[j];
        const a = t - J.t0;
        if (a <= 0 || a > J.life) continue;
        if (!fired[j]) {
          fired[j] = 1;
          // the blocks this finger throws: old cold andesite, broken
          const nR = 2 + Math.round(3 * mag);
          for (let k = 0; k < nR; k++) {
            const sp = J.v * (0.35 + 0.55 * fxr());
            const sx = (fxr() - 0.5) * 0.35, sz = (fxr() - 0.5) * 0.35;
            GPx.rock({ x: x + J.cx * rim * 0.5, y: y + 1.5, z: z + J.cz * rim * 0.5,
              vx: (J.cx + sx) * sp, vy: J.sy * sp, vz: (J.cz + sz) * sp,
              size: 0.3 + 0.8 * fxr() * (0.6 + 0.6 * mag), temp: 0, life: 35 + 15 * fxr(), spin: 9, shed: 0.9 });
          }
        }
        // the dust the finger is made of, shed along its own flight
        if (a < Math.min(J.life, 2.4)) {
          jetAt(J, a, _jt);
          const ek = Math.exp(-J.k * a);
          const vr = J.v * ek;
          const tvx = J.cx * vr, tvz = J.cz * vr, tvy = J.sy * vr - JG / J.k * (1 - ek);
          const wx = ww ? (ww.windX || 0) * a * 0.7 : 0, wz = ww ? (ww.windZ || 0) * a * 0.7 : 0;
          const tipR = Math.min(14, (1.4 + 3.0 * a * (0.6 + 0.6 * mag)) * (0.85 + 0.3 * mag));
          const n = Math.max(1, Math.round((3 + 4 * mag) * Math.min(1, dt * 60)));
          GPx.emit("dust", { x: x + _jt.x + wx, y: y + _jt.y, z: z + _jt.z + wz, n: n, r: tipR * 0.35,
            vx: tvx, vy: tvy, vz: tvz, vr: 1.5 + a,
            life: 5 + 3 * mag, size: tipR * 0.45 + 0.8, grow: tipR * 1.4 + 3, temp: 0.12,
            tone: clamp(0.85 - a * 0.12, 0.45, 0.85), drag: 0.55 + 0.25 * a, buoy: 0.6, turb: 1.3 });
        }
      }
      // the base surge: a ring of steam and grit off the rim and down the cone
      if (t < 4.6) {
        const R = Math.min(coneR * 1.35, rim + SURGE_V / 0.42 * (1 - Math.exp(-0.42 * t)));
        const vOut = SURGE_V * Math.exp(-0.42 * t);
        const th = (2.6 + 3.4 * mag) * (1 + 0.55 * Math.sqrt(t));
        surgeAcc += dt * (70 + 90 * mag) * (1 - t / 4.6);
        let n = 0;
        while (surgeAcc >= 1 && n < 120) {
          surgeAcc -= 1; n++;
          const ang = fxr() * 6.2832, rr = R * (0.82 + 0.18 * fxr());
          const px = x + Math.cos(ang) * rr, pz = z + Math.sin(ang) * rr;
          const sp = vOut * (0.55 + 0.45 * fxr());
          GPx.emit("dust", { x: px, y: groundAt(px, pz) + th * 0.35, z: pz, n: 1, r: th * 0.3, rUp: 0.4,
            vx: Math.cos(ang) * sp, vy: 0.6, vz: Math.sin(ang) * sp, vr: 1.2,
            life: 5 + 2 * mag, size: th * 0.55, grow: th * 2.0 + 2, temp: 0.1, tone: 0.28, drag: 0.5, buoy: 0.8, turb: 1.1 });
        }
      }
    }
    const handle = {
      kind: "phreatic", group: vol ? vol.mesh : null,
      get age() { return t; },
      get done() { return done; },
      get surgeRadius() { return surgeR; },
      /* 0..1: inside the rolling steam band right now. The band is the
         surge's own front +- a few metres, live only while it is still
         dense (first ~5 s); the drawn ring is the hitbox. */
      surgeAt(px, pz) {
        if (dead || t > 5.5) return 0;
        const d = Math.hypot(px - x, pz - z);
        const band = 4 + surgeR * 0.12;
        if (Math.abs(d - surgeR) > band) return 0;
        return clamp(1 - t / 5.5, 0, 1) * (1 - Math.abs(d - surgeR) / band);
      },
      update(dt, opts) {
        if (dead || done) return handle;
        if (!(dt > 0)) return handle;
        if (dt > 0.2) dt = 0.2;
        t += dt;
        const night = (opts && opts.night != null) ? clamp(+opts.night, 0, 1) : 0;
        const ww = opts && opts.windX != null ? opts : null;
        let live = 0, far = rim;
        if (vol) {
          // the jets: the tip where its trajectory has got to, the bend half way along it
          const JU = vol.U.uJet.value, JM = vol.U.uJetM.value;
          let any = 0;
          for (let j = 0; j < JETN; j++) {
            const J = jets[j];
            if (!J) { JM[j].w = 0; continue; }
            const a = t - J.t0;
            if (a <= 0 || a > J.life) { JM[j].w = 0; continue; }
            jetAt(J, a * 0.45, _jm); jetAt(J, a, _jt);
            const wx = ww ? (ww.windX || 0) * a * 0.7 : 0, wz = ww ? (ww.windZ || 0) * a * 0.7 : 0;
            // a tip that has come down on the flank rests on it
            const gt = groundAt(x + _jt.x + wx, z + _jt.z + wz) - y;
            const tipR = (1.4 + 3.0 * a * (0.6 + 0.6 * mag)) * (0.85 + 0.3 * mag);
            JU[j].set(_jt.x + wx, Math.max(_jt.y, gt + tipR * 0.45), _jt.z + wz, Math.min(tipR, 14));
            JM[j].set(_jm.x + wx * 0.45, _jm.y, _jm.z + wz * 0.45, clamp(a / 0.1, 0, 1) * clamp((J.life - a) / 2.2, 0, 1));
            any = 1;
          }
          // (GPU path: the jets are rocks and dust, not fingers of the volume)
          vol.U.uJetG.value.set(rim * 0.42, GPx ? 0 : any, clamp(t / 4.5, 0, 1), 0);
          // the surge: out of the crater at SURGE_V, decelerating on the apron
          const R = Math.min(coneR * 1.35, rim + SURGE_V / 0.42 * (1 - Math.exp(-0.42 * t)));
          if (t < 5) far = R;
          const th = (2.6 + 3.4 * mag) * (1 + 0.55 * Math.sqrt(t));
          const inner = rim + (R - rim) * 0.4 * Math.min(1, t / 3);
          const pS = clamp(t / 0.35, 0, 1) * clamp((13 - t) / 7, 0, 1);
          vol.U.uSurge.value.set(R, th, inner, GPx ? 0 : pS);
          // the central jet: up hard, then it hangs and its foot slumps out over the rim
          const H = (34 + 58 * mag) * (1 - Math.exp(-t / 0.9));
          const slump = clamp((t - 1.2) / 3, 0, 1);
          const pJ = clamp(t / 0.15, 0, 1) * clamp((11 - t) / 6, 0, 1);
          vol.U.uCol.value.set(Math.max(0.5, H), rim * 0.85, 0.55 * slump, pJ);
          vol.U.uCol2.value.set(ww ? ww.windX || 0 : 0, ww ? ww.windZ || 0 : 0, H * 0.18, 0);
          vol.U.uRise.value = 4 + 3 * mag;
          vol.t += dt; vol.U.uTime.value = vol.t;
          vol.light(night, false);
          vol.sync();
          if (t > 13) live = 0;
          else live++;
        }
        if (GPx) gpuBlast(dt, ww);
        surgeR = far;
        if (t > 1.5 && live === 0) done = true;
        return handle;
      },
      dispose() {
        if (dead) return;
        dead = true;
        if (blastLight) blastLight.remove();
        if (vol) { vol.U.uSurge.value.w = 0; vol.U.uCol.value.w = 0; vol.U.uJetG.value.y = 0; vol.release("phreatic"); }
      },
    };
    return handle;
  };

  /* ============================================================
     BALLISTIC BOMBS — rocks on real parabolas, with real impacts.

     A volcanic bomb is a lump of rock thrown out of the vent at 50-200 m/s
     that flies a drag-light parabola, and the reason it kills is mass and
     speed, nothing else. So each one here is a body: launched from the
     crater on an elevation and a muzzle speed SOLVED for where ballistics
     puts it, integrated under the game's gravity every frame, and stopped by
     whatever it actually meets first — the cone's own flank on a low shot, a
     roof, a car, the ground. Nothing is placed: if the arc clips the
     mountain on the way down, that is where it lands.

       JUVENILE  fresh magma: incandescent in flight (white-orange cooling to
                 dull red on the way down, unlit = self-luminous), trailing a
                 dark degassing streak, and still glowing in its crater for
                 twenty seconds after it lands.
       LITHIC    the phreatic blast's cold shattered old rock: grey, lit,
                 trailing pale dust.

     AN IMPACT LEAVES A CRATER: a pit with a lighter ejecta rim, draped on
     the ground's own slope, plus a burst of dust. The bomb itself stays,
     half-buried, cooling. The caller hears every landing through onLand
     with the mass, the speed and what was hit, and prices it.

     THE TRAIL is a smoke tube (systems/smoketrail.js), not puff cards:
     the old trail dropped a sprite every 50 ms and from the summit an arc
     of them read as a row of grey beads across the sky. The ribbon is the
     rock's real path, widening and thinning as it ages, shaded as a round
     tube against the sun and torn at the edges. THE DUST of a landing is a
     squat ash column out of the plume program (dustBursts), not seven
     cards.

     Draws: hot rocks 1, cold rocks 1, trails 1, craters 1, and one per
     live dust burst (at most DUST_CAP) — however many bombs are in the air.
     ============================================================ */
  /* dustBursts(parent, n): the dust a landing rock throws up, as a squat
     column out of the plume program (one more draw while it lives, the
     program already linked). The oldest burst is reused when all are up. */
  const DUST_CAP = 5;
  function dustBursts(parent) {
    const pool = [];
    let warned = false;
    function make() {
      if (warned) return null;
      try { const v = plumeVolume(parent).acquire("dust"); v.dust = true; return v; } catch (e) { warned = true; return null; }
    }
    return {
      fire(x, y, z, size, speed) {
        let b = null;
        for (let i = 0; i < pool.length; i++) if (pool[i].t > pool[i].life) { b = pool[i]; break; }
        if (!b && pool.length < DUST_CAP) { const v = make(); if (v) { b = { vol: v, t: 0, life: 0 }; pool.push(b); } }
        if (!b) { let o = null; for (let i = 0; i < pool.length; i++) if (!o || pool[i].t > o.t) o = pool[i]; if (o && o.t > 1.2) b = o; }
        if (!b) return;
        b.t = 0; b.life = 3.2 + size * 1.4;
        b.H = Math.min(14, size * (3 + speed / 9)); b.r = Math.max(0.6, size * 0.9);
        b.vol.setVent(x, y, z);
        b.vol.groundLocal = y - 0.3;
        b.vol.U.uSigma.value = 4.2;
        b.vol.U.uVentK.value = 0;
      },
      update(dt, night, wx, wz) {
        for (let i = 0; i < pool.length; i++) {
          const b = pool[i], U = b.vol.U;
          if (b.t > b.life) { if (U.uCol.value.w !== 0) { U.uCol.value.w = 0; b.vol.sync(); } continue; }
          b.t += dt;
          const k = b.t / b.life;
          // thrown up hard, then it hangs and spreads and settles out
          const H = b.H * (1 - Math.exp(-b.t / 0.35));
          U.uCol.value.set(Math.max(0.4, H), b.r * (1 + 0.9 * Math.sqrt(b.t)), 0.6 * clamp(b.t / 1.2, 0, 1), clamp(b.t / 0.06, 0, 1) * (1 - k * k));
          U.uCol2.value.set(wx || 0, wz || 0, H * 0.25 * k, 0);
          U.uRise.value = 1.2;
          b.vol.t += dt; U.uTime.value = b.vol.t;
          b.vol.light(night || 0, false);
          b.vol.sync();
        }
      },
      dispose() { for (let i = 0; i < pool.length; i++) pool[i].vol.release("dust"); pool.length = 0; },
    };
  }

  let _bombGeo = null, _craterGeo = null;
  function bombGeo() {
    if (_bombGeo) return _bombGeo;
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    // jitter by POSITION, not index: the polyhedron is non-indexed, so the
    // same corner appears in up to six triangles and must move as one
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const k = 0.78 + 0.4 * h01(Math.round(vx * 97 + vz * 13), Math.round(vy * 89 - vz * 31), 4441);
      p.setXYZ(i, vx * k * 1.08, vy * k * 0.84, vz * k);
    }
    g.computeVertexNormals();
    _bombGeo = g;
    return g;
  }
  function craterGeo() {
    if (_craterGeo) return _craterGeo;
    /* AN IMPACT PIT WITH A RAISED EJECTA RIM (2026-10-31). The first cut was
       three rings with a hashed radius per 18-degree sector on the outer
       one: a flat dark star, the same star under every bomb (the instances
       only tilted to the slope, never turned). Now: a bowl that actually
       goes DOWN (the pit is 0.16 r deep), a crest that stands UP and is the
       palest thing in it (fresh broken rock thrown out of the hole), and an
       apron that thins to the ground. The outline bellies on two slow sines
       with a little hash grain, so it is lobed rather than spiked, and each
       landing turns the instance about its own normal (addCrater). */
    const SEG = 28;
    const pos = [0, -0.16, 0], colA = [];
    const C = function (r, g, b) { return new THREE.Color(r, g, b); };
    const pit = C(0.014, 0.012, 0.010), wall = C(0.03, 0.026, 0.022), crest = C(0.10, 0.092, 0.082),
      apron = C(0.065, 0.058, 0.05), edge = C(0.04, 0.036, 0.032);
    colA.push(pit.r, pit.g, pit.b);
    //            radius  height  colour  lobe weight
    const rings = [[0.24, -0.13, pit, 0.15], [0.46, -0.04, wall, 0.35], [0.62, 0.09, crest, 0.55],
      [0.8, 0.04, apron, 0.8], [1.0, 0.0, edge, 1.0]];
    for (let r = 0; r < rings.length; r++) {
      for (let k = 0; k < SEG; k++) {
        const a = (k / SEG) * 6.2832;
        const lob = 1 + rings[r][3] * (0.13 * Math.sin(3 * a + 0.7) + 0.08 * Math.sin(5 * a + 2.1)
          + 0.16 * (h01(k, r, 5531) - 0.5));
        const R = rings[r][0] * lob;
        // the crest is lumpy: blocks of ejecta, not a lathe-turned lip
        const y = rings[r][1] + (r === 2 ? 0.05 * (h01(k, 11, 5541) - 0.3) : 0);
        pos.push(Math.cos(a) * R, y, Math.sin(a) * R);
        const c = rings[r][2], gr = 0.82 + 0.36 * h01(k, r + 20, 5551);
        colA.push(c.r * gr, c.g * gr, c.b * gr);
      }
    }
    const idx = [];
    for (let k = 0; k < SEG; k++) idx.push(0, 1 + (k + 1) % SEG, 1 + k);
    for (let r = 0; r < rings.length - 1; r++) {
      const a0 = 1 + r * SEG, b0 = 1 + (r + 1) * SEG;
      for (let k = 0; k < SEG; k++) {
        const k1 = (k + 1) % SEG;
        idx.push(a0 + k, a0 + k1, b0 + k1, a0 + k, b0 + k1, b0 + k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colA, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    _craterGeo = g;
    return g;
  }
  V.bombs = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const G = o.gravity > 0 ? +o.gravity : ((CBZ.TUNE && CBZ.TUNE.gravity > 0) ? CBZ.TUNE.gravity : 20);
    const MAX = Math.max(8, o.max | 0 || 48);           // bodies alive (flying + resting)
    const NC = Math.max(4, o.craters | 0 || qi(24, 64));
    const rnd = typeof o.rnd === "function" ? o.rnd : Math.random;
    const geo = bombGeo();
    const hotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const coldMat = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 0, specular: 0x000000 });
    const hot = new THREE.InstancedMesh(geo, hotMat, MAX);
    const cold = new THREE.InstancedMesh(geo, coldMat, MAX);
    const _c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < MAX; i++) { hot.setColorAt(i, _c); cold.setColorAt(i, _c); }
    hot.count = 0; cold.count = 0;
    hot.frustumCulled = cold.frustumCulled = false;
    cold.castShadow = true;
    hot.renderOrder = 3;
    parent.add(hot); parent.add(cold);
    const crMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const craters = new THREE.InstancedMesh(craterGeo(), crMat, NC);
    craters.count = 0; craters.frustumCulled = false; craters.receiveShadow = true;
    parent.add(craters);
    let crN = 0, crNext = 0;
    // the trails are shaded smoke tubes (systems/smoketrail.js), one draw
    /* THE GPU PATH: the trail is smoke shed along the real flight, the
       landing throws a burst of heavy dust that runs down the slope, and a
       rock that lands on open ground is handed to the engine as a real 3D
       rock: it bounces, rolls and tumbles down the cone, shedding ash, and
       the crater stays where it hit (the CPU body stays for the hazard) */
    const GPx = gpu();
    const ribbons = !GPx && CBZ.smokeTrail ? CBZ.smokeTrail.pool(parent, MAX, 26) : null;
    const dust = GPx ? { fire() {}, update() {}, dispose() {} } : dustBursts(parent);
    const bLights = [];   // the hottest bombs in the air light what they fly over
    function body0Trail(size, hot) {
      if (!ribbons) return null;
      return hot ? ribbons.open({ w0: size * 0.22, w1: size * 1.5, life: 2.0, a0: 0.36, col: C_SMOKE, rise: 0.3, drag: 0 })
        : ribbons.open({ w0: size * 0.2, w1: size * 1.3, life: 1.4, a0: 0.24, col: C_PALE, rise: 0.2, drag: 0 });
    }
    const C_HOT = new THREE.Color(screenHex(255, 236, 190));
    const C_MID = new THREE.Color(screenHex(255, 122, 30));
    const C_OLD = new THREE.Color(screenHex(120, 22, 6));
    const C_ROCK = new THREE.Color(0.055, 0.047, 0.042);   // lit basalt (Phong multiplies)
    const C_LITHIC = new THREE.Color(0.16, 0.15, 0.14);    // old grey andesite
    const C_SMOKE = new THREE.Color(screenHex(54, 50, 47));
    const C_DUST = new THREE.Color(screenHex(118, 108, 96));
    const C_PALE = new THREE.Color(screenHex(160, 156, 148));
    const bodies = [];
    const stats = { thrown: 0, landed: 0, craters: 0, roof: 0, car: 0, ground: 0, maxSpeed: 0, maxRange: 0 };
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _e = new THREE.Euler();
    const _qy = new THREE.Quaternion();
    function addCrater(x, z, r) {
      const e = 0.6;
      const hx1 = groundAt(x + e, z), hx0 = groundAt(x - e, z), hz1 = groundAt(x, z + e), hz0 = groundAt(x, z - e);
      _n.set(hx0 - hx1, 2 * e, hz0 - hz1).normalize();
      _q.setFromUnitVectors(_up, _n);
      // every pit turned its own way about its normal: no two share an outline
      _q.multiply(_qy.setFromAxisAngle(_up, h01(x, z, 5561) * 6.2832));
      _p.set(x, groundAt(x, z) + 0.04, z);
      _s.set(r, r, r);
      _m.compose(_p, _q, _s);
      craters.setMatrixAt(crNext, _m);
      crNext = (crNext + 1) % NC;
      crN = Math.min(NC, crN + 1);
      craters.count = crN;
      craters.instanceMatrix.needsUpdate = true;
      stats.craters++;
    }
    const handle = {
      kind: "bombs", stats: stats,
      get inFlight() { let n = 0; for (let i = 0; i < bodies.length; i++) if (!bodies[i].landed) n++; return n; },
      /* the predicted landing of every rock in the air — the bot flee field
         and any HUD read this, so a bomb is avoidable by watching it */
      forEachFlying(fn) {
        for (let i = 0; i < bodies.length; i++) { const b = bodies[i]; if (!b.landed) fn(b.tx, b.tz, b.size, b.eta); }
      },
      /* throw one. {x,y,z} the muzzle, {tx,tz} the aim, `elev` the launch
         angle off horizontal (rad), `size` the radius (m), `hot` juvenile or
         lithic. The muzzle speed is SOLVED for the aim under G; the rock then
         flies free and lands wherever it really meets the world. */
      throwTo(b) {
        if (bodies.length >= MAX) {
          // recycle the oldest RESTING rock; never one still in the air
          let k = -1;
          for (let i = 0; i < bodies.length; i++) if (bodies[i].landed) { k = i; break; }
          if (k < 0) return null;
          bodies.splice(k, 1);
        }
        const x0 = +b.x, y0 = +b.y, z0 = +b.z;
        const dx = b.tx - x0, dz = b.tz - z0, D = Math.hypot(dx, dz) || 0.01;
        const ty = groundAt(b.tx, b.tz);
        let el = b.elev != null ? +b.elev : 0.95;
        let den = 2 * Math.cos(el) * Math.cos(el) * (D * Math.tan(el) - (ty - y0));
        while (den <= 0.01 && el < 1.45) { el += 0.08; den = 2 * Math.cos(el) * Math.cos(el) * (D * Math.tan(el) - (ty - y0)); }
        const v = Math.sqrt(Math.max(1, G * D * D / Math.max(0.01, den)));
        const vh = v * Math.cos(el);
        const size = b.size > 0 ? +b.size : 0.6;
        const body = {
          x: x0, y: y0, z: z0, vx: dx / D * vh, vy: v * Math.sin(el), vz: dz / D * vh,
          tx: b.tx, tz: b.tz, eta: D / Math.max(0.1, vh),
          size: size, hot: b.hot !== false, temp: b.hot !== false ? 1 : 0,
          mass: 2600 * 4.19 * size * size * size,
          rx: rnd() * 6, ry: rnd() * 6, rz: rnd() * 6,
          sx: (rnd() - 0.5) * 7, sy: (rnd() - 0.5) * 7, sz: (rnd() - 0.5) * 7,
          trailT: 0, landed: false, rest: 0, v0: v,
          // a juvenile bomb degasses a dark streak; a lithic trails pale dust
          trail: body0Trail(size, b.hot !== false),
        };
        if (ribbons) ribbons.push(body.trail, x0, y0, z0);
        bodies.push(body);
        stats.thrown++;
        stats.maxSpeed = Math.max(stats.maxSpeed, v);
        return body;
      },
      update(dt, opts) {
        if (!(dt > 0)) return handle;
        if (dt > 0.1) dt = 0.1;
        let nh = 0, nc = 0;
        for (let i = bodies.length - 1; i >= 0; i--) {
          const b = bodies[i];
          if (!b.landed) {
            b.vy -= G * dt;
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
            b.eta -= dt;
            b.rx += b.sx * dt; b.ry += b.sy * dt; b.rz += b.sz * dt;
            // a big bomb's skin chills in flight but its core does not
            if (b.hot) b.temp = Math.max(0.35, b.temp - dt * 0.09 / Math.max(0.4, b.size));
            b.trailT -= dt;
            if (b.trailT <= 0) {
              b.trailT = 0.06;
              if (ribbons) ribbons.push(b.trail, b.x, b.y, b.z);
              else if (GPx) {
                /* a juvenile bomb degasses a dark streak, a lithic trails pale
                   dust: puffs laid along the whole segment flown since the last
                   tick, close enough to overlap (spaced at a fraction of their
                   own size), so the trail is a continuous streak, not beads */
                const px0 = b.lx != null ? b.lx : b.x, py0 = b.ly != null ? b.ly : b.y, pz0 = b.lz != null ? b.lz : b.z;
                const seg = Math.hypot(b.x - px0, b.y - py0, b.z - pz0);
                const s0 = b.size * 0.7 + 0.25;
                const k = Math.max(1, Math.min(8, Math.ceil(seg / (s0 * 0.55))));
                for (let q = 0; q < k; q++) {
                  const u = (q + Math.random()) / k;
                  GPx.emit("smoke", { x: px0 + (b.x - px0) * u, y: py0 + (b.y - py0) * u, z: pz0 + (b.z - pz0) * u, n: 1, r: b.size * 0.3,
                    vx: b.vx * 0.06, vy: b.vy * 0.06, vz: b.vz * 0.06, vr: 0.5,
                    life: 1.4 + b.size * 1.3, size: s0, grow: b.size * 3.0 + 1.4,
                    temp: b.hot ? 0.25 * b.temp : 0, tone: b.hot ? 0.86 : 0.38, drag: 0.7, buoy: 2.2, turb: 1.1 });
                }
                b.lx = b.x; b.ly = b.y; b.lz = b.z;
              }
            }
            let hit = null, gy = 0;
            if (b.vy < 0 && o.solids) { try { hit = o.solids(b.x, b.y - b.size * 0.5, b.z); } catch (e) { hit = null; } }
            if (hit) gy = hit.y;
            else gy = groundAt(b.x, b.z);
            if (b.y - b.size * 0.4 <= gy) {
              b.landed = true;
              const speed = Math.hypot(b.vx, b.vy, b.vz);
              b.y = gy + b.size * (hit ? 0.5 : 0.25);
              stats.landed++;
              const range = Math.hypot(b.x - (o.ventX || 0), b.z - (o.ventZ || 0));
              stats.maxRange = Math.max(stats.maxRange, range);
              if (hit) { if (hit.kind === "roof") stats.roof++; else if (hit.kind === "car") stats.car++; }
              else {
                stats.ground++;
                // a crater only where a rock hit DIRT hard enough to dig one
                if (speed > 10) addCrater(b.x, b.z, Math.min(4.5, b.size * (1.5 + speed / 30)));
              }
              if (ribbons) { ribbons.push(b.trail, b.x, b.y, b.z); ribbons.close(b.trail); }
              dust.fire(b.x, gy, b.z, b.size, speed);
              if (GPx) {
                // the landing's dust: thrown up and out, then down the slope
                GPx.emit("dust", { x: b.x, y: gy + 0.4 + b.size * 0.4, z: b.z, n: Math.round(8 + b.size * 12 + speed * 0.2),
                  r: b.size * 1.1, rUp: 0.35, vx: b.vx * 0.12, vy: 2.2 + speed * 0.12, vz: b.vz * 0.12, vr: 2.2 + speed * 0.1,
                  life: 3.2 + b.size * 1.6, size: b.size * 1.2 + 0.7, grow: b.size * 4.5 + 3.2,
                  temp: b.hot ? 0.35 * b.temp : 0, tone: b.hot ? 0.62 : 0.4 });
                if (!hit) {
                  // the rock goes on: a bounce off the slope, and it rolls (the hazard stays the CPU body's)
                  GPx.rock({ x: b.x, y: gy + b.size, z: b.z, vx: b.vx * 0.5, vy: Math.min(9, Math.abs(b.vy) * 0.28), vz: b.vz * 0.5,
                    size: b.size, temp: b.hot ? b.temp : 0, life: 40 + 20 * Math.random(), spin: 7, shed: b.hot ? 1.3 : 0.7 });
                  b.gpu = true;
                }
              }
              if (o.onLand) {
                try {
                  o.onLand({ x: b.x, y: gy, z: b.z, speed: speed, mass: b.mass, size: b.size, hot: b.hot, hit: hit, range: range });
                } catch (e) { /* a caller's bug must not stop the rocks */ }
              }
            }
          } else {
            b.rest += dt;
            if (b.hot) b.temp = Math.max(0, b.temp - dt / (14 + 18 * b.size));
          }
          // (handed to the GPU engine: it draws and rolls that rock now)
          if (b.gpu) continue;
          // draw: glowing while it is hotter than dull red, rock after
          _e.set(b.rx, b.ry, b.rz); _q.setFromEuler(_e);
          _p.set(b.x, b.y, b.z); _s.setScalar(b.size);
          _m.compose(_p, _q, _s);
          if (b.hot && b.temp > 0.12) {
            const k = 1 - b.temp;
            if (k < 0.45) _c.copy(C_HOT).lerp(C_MID, k / 0.45);
            else _c.copy(C_MID).lerp(C_OLD, (k - 0.45) / 0.55);
            hot.setMatrixAt(nh, _m); hot.setColorAt(nh, _c); nh++;
          } else {
            _c.copy(b.hot ? C_ROCK : C_LITHIC);
            cold.setMatrixAt(nc, _m); cold.setColorAt(nc, _c); nc++;
          }
        }
        hot.count = nh; cold.count = nc;
        hot.instanceMatrix.needsUpdate = cold.instanceMatrix.needsUpdate = true;
        if (hot.instanceColor) hot.instanceColor.needsUpdate = true;
        if (cold.instanceColor) cold.instanceColor.needsUpdate = true;
        hot.visible = nh > 0; cold.visible = nc > 0;
        /* (GPU path) THE BOMBS LIGHT WHAT THEY FLY OVER: the four hottest
           incandescent rocks in the air each carry a clustered light — free
           to add and move there, no shader ever sees the count */
        if (GPx && CBZ.clusterLights && CBZ.clusterLights.on) {
          let used = 0;
          for (let i = 0; i < bodies.length && used < 4; i++) {
            const b = bodies[i];
            if (b.landed || !b.hot || b.temp < 0.3 || b.size < 0.35) continue;
            let L = bLights[used];
            if (!L) L = bLights[used] = clight({ x: b.x, y: b.y, z: b.z, color: 0xff7a2a, intensity: 0, distance: 18, flicker: 0.3 });
            if (L) L.set(b.x, b.y, b.z).power(0.9 + 1.6 * b.temp * Math.min(1.5, b.size)).reach(10 + 14 * b.size);
            used++;
          }
          for (let i = used; i < bLights.length; i++) if (bLights[i]) bLights[i].power(0);
        }
        // the trails thin out behind them; the landings' dust hangs and settles
        const night = opts && opts.night != null ? clamp(+opts.night, 0, 1) : nightNow(opts);
        if (ribbons) ribbons.update(dt);
        dust.update(dt, night, opts && opts.windX, opts && opts.windZ);
        return handle;
      },
      dispose() {
        parent.remove(hot); parent.remove(cold); parent.remove(craters);
        hotMat.dispose(); coldMat.dispose(); crMat.dispose();
        hot.dispose && hot.dispose(); cold.dispose && cold.dispose(); craters.dispose && craters.dispose();
        if (ribbons) ribbons.dispose();
        dust.dispose();
        for (let i = 0; i < bLights.length; i++) if (bLights[i]) bLights[i].remove();
        bLights.length = 0;
        const k = LIVE.bombs.indexOf(handle); if (k >= 0) LIVE.bombs.splice(k, 1);
      },
    };
    LIVE.bombs.push(handle);
    return handle;
  };

  /* ============================================================
     THE LAVA FOUNTAIN — clots on arcs, not orange confetti.

     What stood here was `CBZ.fx.particleCloud({mode:"rise"})`: a few
     hundred identical 0.2 m Points drifting upward at a constant speed.
     Photographed, that is glitter — and it was the ONLY thing between the
     crater and the column, so the most violent 20 m of the whole eruption
     read as static.

     A Strombolian fountain is ballistic. Clots of molten rock leave the
     vent at 20-40 m/s in a narrow cone, follow real parabolas, and fall
     back onto the cone; they leave white-yellow, cool through orange to a
     dull red on the way down, and the big ones go highest and last
     longest. So: real gravity (CBZ.TUNE.gravity), a launch cone, one
     additive glow sprite per clot, and recycle on landing — a clot that
     drops below the ground under itself is relaunched from the mouth.

     Cost is one draw call per clot (r128 draws every Sprite on its own,
     whatever the material), so the population rides the quality budget.
     ============================================================ */
  V.fountain = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const x = +o.x || 0, z = +o.z || 0;
    const baseY = o.y != null ? +o.y : 0;
    const groundAt = typeof o.groundAt === "function" ? o.groundAt : flatGround;
    const mag = clamp(o.mag != null ? +o.mag : 0.5, 0, 1);
    const mouth = o.r > 0 ? +o.r : (1.6 + 2.4 * mag);
    const G = (CBZ.TUNE && CBZ.TUNE.gravity > 0) ? CBZ.TUNE.gravity : 20;
    // muzzle speed: a burp throws 18 m/s, the big one 38 — apex 7 m and 33 m
    const V0 = 18 + 20 * mag;
    /* THE CONE HAS TO BE WIDE ENOUGH TO SEE THROUGH. At 10-15 degrees every
       clot lands on top of its neighbour and the additive stack photographs
       as one orange cauliflower on the summit — a fireball, not a fountain.
       Real Strombolian jets fan 20-30 degrees; that is also the angle at
       which the individual parabolas separate on screen. */
    const CONE = (15 + 12 * mag) * Math.PI / 180;
    const N = qi(56, 132);
    // incandescence, authored as screen bytes and inverted (see screenHex)
    const F_HOT = new THREE.Color(screenHex(255, 246, 214));
    const F_MID = new THREE.Color(screenHex(255, 140, 38));
    const F_OLD = new THREE.Color(screenHex(152, 30, 8));
    // one additive instanced draw for every clot (was one Sprite call each)
    /* renderOrder 6, UNDER the plume volume (7): the fountain stands inside
       the column's foot, so the ash must hide it, not have it glow through */
    /* THE GPU PATH: the clots are spark particles on the same launch law,
       flown by the engine (gravity, a bounce and a roll on the cone, cooling
       on the blackbody ramp), and the fountain lights the summit it stands on */
    const GPx = gpu();
    const B = GPx ? null : puffBatch(N, { map: glowTex(), tiles: 1, additive: true, fog: false, parent: parent, renderOrder: 6 });
    const fLight = GPx ? clight({ x: x, y: baseY + 5, z: z, color: 0xff7a26, intensity: 2.2, distance: 40 + 30 * mag, flicker: 0.9 }) : null;
    let fAcc = 0;
    const _fp = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, tf: 1, sz: 1, gy: null, jet: false };
    const _fc = new THREE.Color();
    let seed = (((x * 73856093) | 0) ^ ((z * 19349663) | 0) ^ 0x1d3f77b1) >>> 0;
    const rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const clots = [];
    /* THE JET AND THE SPATTER. Fissure 8 and Fagradalsfjall both show a
       fire fountain as two things: a dense, low, near-vertical JET of
       incandescent clots standing on the vent (the brightest, most
       continuous thing in the frame) and the individual spatter thrown
       higher and wider out of it, cooling red on the way down. A third of
       the clots are the jet: slower, fatter, tighter to the axis. */
    function launch(P) {
      const a = rnd() * 6.2832, rr = Math.sqrt(rnd()) * mouth * (P.jet ? 0.6 : 1);
      P.x = x + Math.cos(a) * rr; P.y = baseY; P.z = z + Math.sin(a) * rr;
      // tilt off vertical inside the cone, thrown roughly outward from the
      // axis so the fan opens the way a jet does instead of crossing itself
      const tilt = P.jet ? CONE * 0.4 * rnd() : CONE * (0.2 + 0.8 * rnd());
      const az = a + (rnd() - 0.5) * 1.5;
      const sp = V0 * (P.jet ? 0.22 + 0.26 * rnd() : 0.48 + 0.64 * rnd());
      const st = Math.sin(tilt);
      P.vx = Math.cos(az) * st * sp;
      P.vy = Math.cos(tilt) * sp;
      P.vz = Math.sin(az) * st * sp;
      P.age = 0;
      P.gy = null;
      // the clots thrown hardest are the big bombs
      P.sz = P.jet ? 1.2 + 0.9 * rnd() : 0.5 + 1.05 * (0.35 * rnd() + 0.65 * clamp((sp / V0 - 0.48) / 0.64, 0, 1));
      P.tf = Math.max(0.35, 2 * P.vy / G);
    }
    for (let i = 0; i < N; i++) {
      const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, tf: 1, sz: 1, gy: null, wait: (i / N) * 1.2, jet: i % 3 === 0 };
      launch(P);
      clots.push(P);
    }
    let dead = false, active = 1;
    const handle = {
      kind: "fountain", group: B ? B.mesh : null, clotCount: N,
      setActive(k) { active = clamp(k == null ? 1 : +k, 0, 1); return handle; },
      update(dt) {
        if (dead) return handle;
        if (!(dt > 0)) return handle;
        if (dt > 0.2) dt = 0.2;
        if (GPx) {
          // a clot's flight is ~tf: N of them in the air means N / 1.5 s launches
          fAcc += dt * (N / 1.5) * (0.25 + 0.75 * active);
          let n = 0;
          while (fAcc >= 1 && n < 96) {
            fAcc -= 1; n++;
            _fp.jet = rnd() < 0.34;
            launch(_fp);
            GPx.emit("spark", { x: _fp.x, y: _fp.y, z: _fp.z, vx: _fp.vx, vy: _fp.vy, vz: _fp.vz,
              life: _fp.tf * 1.6 + 0.9, lifeR: 0.4, size: _fp.sz * 0.42, temp: _fp.jet ? 1 : 0.95, drag: 0.03, buoy: 0, turb: 0.15 });
          }
          if (fLight) fLight.power(1.2 + 2.4 * active);
          return handle;
        }
        const live = Math.max(1, Math.round(N * (0.25 + 0.75 * active)));
        for (let i = 0; i < clots.length; i++) {
          const P = clots[i];
          if (i >= live) { B.hide(i); continue; }
          if (P.wait > 0) { P.wait -= dt; B.hide(i); continue; }
          P.age += dt;
          P.vy -= G * dt;
          P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt;
          /* THE GROUND IS ONLY ASKED ONCE PER FLIGHT. A height-field probe
             per clot per frame is a hundred lookups a tick for an answer
             that does not move; the sample is taken the moment a falling
             clot passes the vent lip and kept until it lands. */
          if (P.vy < 0 && P.y < baseY) {
            if (P.gy == null) { try { P.gy = +groundAt(P.x, P.z) || 0; } catch (e) { P.gy = baseY - 30; } }
            if (P.y <= P.gy) { launch(P); B.hide(i); continue; }
          }
          const k = clamp(P.age / P.tf, 0, 1);
          // white-yellow -> orange -> dull red, and dimming the whole way
          const col = _fc;
          if (k < 0.42) col.copy(F_HOT).lerp(F_MID, k / 0.42);
          else col.copy(F_MID).lerp(F_OLD, (k - 0.42) / 0.58);
          // the jet stays hot; spatter falling back has lost most of its light
          if (P.jet) col.copy(F_HOT).lerp(F_MID, Math.min(1, k * 1.3));
          const op = (P.jet ? 0.7 : 0.82) * (1 - 0.6 * k) * (P.vy < 0 && !P.jet ? 0.75 : 1) * clamp(P.age / 0.06, 0, 1);
          /* A CLOT IS MOVING. Stretching the card along the flight — most of
             which is vertical — is the whole difference between a bead and a
             tracer, and it costs one scale component. It relaxes to a round
             lump at the apex, where the clot really has stopped. */
          const s = P.sz * (1 + 0.3 * k);
          const stretch = 1 + 0.55 * clamp(Math.abs(P.vy) / V0, 0, 1);
          B.set(i, P.x, P.y, P.z, s / Math.sqrt(stretch), s * stretch, 0, 0, col.r, col.g, col.b, op, 0);
        }
        B.commit();
        return handle;
      },
      dispose() {
        if (dead) return;
        dead = true;
        if (B) B.dispose();
        if (fLight) fLight.remove();
        const k = LIVE.fountain.indexOf(handle); if (k >= 0) LIVE.fountain.splice(k, 1);
      },
    };
    census.fountain++;
    LIVE.fountain.push(handle);
    return handle;
  };

  /* ============================================================
     VENT GLOW — the white heart of the mountain.

     In the wide reference photograph (Fuego by night, 2026-08-15) the
     crater is the single brightest thing in the frame: a saturated
     white-yellow spatter apron that the lava threads visibly PORE OUT OF,
     draped over the summit and cooling through orange to darkness at its
     rim. The old build put an ADDITIVE DISC there — a translucent glowing
     coin hovering on the peak, which is both of the forbidden words at
     once (see-through, and geometric).

     This is that apron as honest geometry: an opaque, unlit (= incandescent)
     vertex-coloured fan whose rim radius is hash-lobed per sector — a
     spatter field's coastline, not a circle — with every vertex standing on
     the ground under itself so it drapes the cone tip. White core, orange
     shoulder, near-black rim; one small pooled PointLight so the summit
     paints its own glow onto the crater walls at night.

     Same contract as every other builder here: groundAt + parent in,
     update/dispose/hitTest out, LIVE-registered so the audit can count it.
     ============================================================ */
  V.ventGlow = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const x = +o.x || 0, z = +o.z || 0;
    const R = o.r > 0 ? +o.r : 7;
    const salt = o.salt != null ? (o.salt | 0) : 4444;
    /* A THROAT IN A DARK BOWL, NOT A LENS ON THE PEAK (2026-10-31). Three
       rings with the white core out to a third of the radius and one hashed
       radius per 18-degree sector drew a pale coin with a star of spikes
       round it — the eruption kit's wide frames read it as a fried egg on
       the summit. An open vent is a small incandescent throat, an orange
       spatter shoulder, then a broad apron of fresh black-red scoria that
       is barely glowing at all. Six rings at 36 sectors; the rim's lobes
       are two slow sines plus a little hash grain, so the outline bellies
       instead of spiking, and the colour carries the same grain so no ring
       reads as a ruled circle. */
    const SEC = 36, RINGS = [0.12, 0.24, 0.4, 0.6, 0.8, 1.0];
    const VC = 1 + SEC * RINGS.length;
    const pos = new Float32Array(VC * 3);
    const col = new Float32Array(VC * 3);
    // 1150 C at the throat, then cooling spatter out to the dark apron
    const CORE = 0xfff1c0, RING_C = [0xffd36c, 0xf7922c, 0xc4440f, 0x5a1607, 0x24100a, 0x15100d];
    const ph1 = h01(x, z, salt + 1) * 6.2832, ph2 = h01(x, z, salt + 2) * 6.2832;
    _c1.setHex(CORE);
    pos[0] = x; pos[1] = groundAt(x, z) + 0.24; pos[2] = z;
    col[0] = _c1.r; col[1] = _c1.g; col[2] = _c1.b;
    for (let r = 0; r < RINGS.length; r++) {
      const outerK = r / (RINGS.length - 1);
      for (let s = 0; s < SEC; s++) {
        const a = (s / SEC) * Math.PI * 2;
        const lob = 0.2 * Math.sin(3 * a + ph1) + 0.11 * Math.sin(5 * a + ph2)
          + 0.14 * (h01(x + Math.cos(a) * 9, z + Math.sin(a) * 9, salt + r * 17) - 0.5);
        const rr = R * RINGS[r] * (1 + lob * (0.25 + 0.75 * outerK));
        const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        const off = (1 + r * SEC + s) * 3;
        pos[off] = px;
        pos[off + 1] = groundAt(px, pz) + 0.2 - r * 0.025;   // drape, thin out
        pos[off + 2] = pz;
        // hot spatter tongues reach further down the low lobes
        const hn = h01(px, pz, salt + 5);
        const t = clamp(r - 0.6 * lob * RINGS.length + (hn - 0.5) * 0.9, 0, RING_C.length - 1);
        const i0 = Math.floor(t), i1 = Math.min(RING_C.length - 1, i0 + 1);
        _c1.setHex(RING_C[i0]).lerp(_c2.setHex(RING_C[i1]), t - i0);
        const g2 = 0.85 + 0.3 * hn;
        col[off] = _c1.r * g2; col[off + 1] = _c1.g * g2; col[off + 2] = _c1.b * g2;
      }
    }
    const idx = new Uint16Array((SEC + (RINGS.length - 1) * SEC * 2) * 3);
    let ii = 0;
    for (let s = 0; s < SEC; s++) {
      idx[ii++] = 0; idx[ii++] = 1 + s; idx[ii++] = 1 + (s + 1) % SEC;
    }
    for (let r = 0; r < RINGS.length - 1; r++) {
      for (let s = 0; s < SEC; s++) {
        const a = 1 + r * SEC + s, b = 1 + r * SEC + (s + 1) % SEC;
        idx[ii++] = a; idx[ii++] = a + SEC; idx[ii++] = b;
        idx[ii++] = b; idx[ii++] = a + SEC; idx[ii++] = b + SEC;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    // unlit and OPAQUE — incandescence is a material state here, never alpha
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide, fog: true,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    parent.add(mesh);
    let light = null;
    if (o.light !== false) {
      light = new THREE.PointLight(0xff8a2a, 1.8, Math.max(30, R * 6), 2);
      light.castShadow = false;
      light.position.set(x, groundAt(x, z) + 3, z);
      parent.add(light);
      census.lights++;
    }
    let t = 0, dead = false;
    const handle = {
      kind: "vent", mesh: mesh,
      update(dt) {
        if (dead) return handle;
        t += dt;
        // the throat breathes — one uniform, same trick as the melt flicker
        const fl = 0.94 + 0.08 * Math.sin(t * 6.2) + Math.random() * 0.04;
        mat.color.setScalar(clamp(fl, 0.8, 1.12));
        if (light) light.intensity = 1.6 + 0.5 * Math.sin(t * 5.1) + Math.random() * 0.2;
        return handle;
      },
      hitTest(px, pz) { return Math.hypot(px - x, pz - z) < R * 0.5; },
      dispose() {
        if (dead) return;
        dead = true;
        parent.remove(mesh); geo.dispose(); mat.dispose();
        if (light) { parent.remove(light); census.lights--; }
        const k = LIVE.vent.indexOf(handle); if (k >= 0) LIVE.vent.splice(k, 1);
      },
    };
    census.vent++;
    LIVE.vent.push(handle);
    return handle;
  };

  /* ============================================================
     PYROCLASTIC DENSITY CURRENT — the signature killer.

     Real numbers: 400+ mph, 400-700 C, and a bulk density high enough
     that it hugs the ground and pours over ridges instead of rising.
     Nobody in its path survives; there is no cover mechanic and no
     mitigation — the survival verb is EVACUATION, which is why the
     path is drawn along the fall line and telegraphed before it moves.

     THE LOOK. It was objects riding the lane: icosahedra (read as
     boulders, 2026-08-13), then billboards (read as 2D), then billboards
     with the light baked in (read as stickers), and the owner's verdict on
     the last of them, 2026-10-29: "flat is so dumb". It is the plume volume
     now, the same march as the column it falls out of, with the current's
     own envelope measured in the LANE's frame (flowEnvS in PLUME_FS):
       HEAD    a raised, rounded front taller than the current behind it,
               its nose lifted off the ground by the drag there (the
               gravity-current head of the tank experiments);
       BODY    ground-hugging, widening as it spreads onto the apron;
       LOFT    the fine ash it sheds rises on its own heat behind the head
               (the co-PDC "phoenix" cloud filmed at Unzen 1991 and Merapi
               2010), climbing to ~5 head heights and drifting downwind;
       AFTER   the front stops on the plain, the base lifts off what it has
               dropped, and the whole cloud lofts and thins for PYRO_LINGER
               seconds.
     The billows roll along the lane and boil upward; the base glows under
     the head, faintly by day and strongly at night.

     The HAZARD ends when the front does (handle.done, as before); the
     cloud outlives it until handle.faded, and the caller keeps ticking it.
     ============================================================ */
  const PYRO_LINGER = 18;
  function sstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  V.pyroclastic = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const width = o.width > 0 ? +o.width : 26;
    const halfW = width * 0.5;
    const height = o.height > 0 ? +o.height : 20;
    const speed = o.speed > 0 ? +o.speed : 44;    // m/s — 6x a sprinting bot
    const len = o.len > 0 ? +o.len : 150;
    const tail = o.tail > 0 ? +o.tail : 62;
    const salt = o.salt != null ? (o.salt | 0) : 8123;
    /* THE TELEGRAPHED LANE IS THE FLOW'S LANE. A caller that announced a
       corridor (rockfall down it, the crowd cleared out of it) hands that
       exact polyline in as `path`, so the current cannot take a slightly
       different line off a different salt than the one everyone was shown. */
    const path = (o.path && o.path.pts && o.path.pts.length > 1) ? o.path : fallLine({
      x: o.x, z: o.z, groundAt: groundAt, bearing: o.bearing,
      step: 6, count: Math.ceil(len / 6) + 1, salt: salt, turn: o.channel ? 0.8 : 0.4, wander: 0.1,
    });
    const _v = new THREE.Vector3();

    // the lane resampled to FLOWN points by arc length: the shader's frame
    let vol = null;
    try { vol = plumeVolume(parent); } catch (e) { vol = null; }
    if (vol) {
      const P0 = path.pts[0], FP = vol.U.uFlowP.value;
      const y0 = groundAt(P0.x, P0.z);
      let lo = y0;
      vol.setVent(P0.x, y0, P0.z);
      for (let i = 0; i < FLOWN; i++) {
        const s = path.total * i / (FLOWN - 1);
        pathAt(path, s, _v);
        const gy = groundAt(_v.x, _v.z);
        FP[i].set(_v.x - P0.x, gy - y0, _v.z - P0.z, s);
        lo = Math.min(lo, gy);
      }
      vol.groundLocal = lo - 0.5;
      vol.U.uFlow2.value.set(halfW, 0, path.total, 1.6);
      vol.U.uSigma.value = 6;
      vol.U.uRise.value = 0;
      vol.acquire("pyro");
    }

    let front = 0, sF = 0, t = 0, adv = 0, boil = 0, dead = false;
    /* THE GPU PATH: the current's SKIN. The volume is its body; under the
       WebGPU renderer the head also throws what a real one is made of: hot
       blocks tumbling and bouncing in the front (real 3D rocks), the heavy
       grit boiling off the head and running on down the lane, the incandescent
       base lighting the ground it is about to bury (a clustered light that
       rides the nose). */
    const GPx = gpu();
    const pLight = GPx ? clight({ x: 0, y: -999, z: 0, color: 0xff6a20, intensity: 0, distance: 40, flicker: 0.7 }) : null;
    let pAcc = 0, rAcc = 0;
    const _pv = new THREE.Vector3(), _pv2 = new THREE.Vector3();
    function gpuSkin(dt, night) {
      const ts = Math.max(0, (front - path.total) / speed);
      const live = clamp(t / 0.25, 0, 1) * (1 - sstep(PYRO_LINGER * 0.15, PYRO_LINGER * 0.55, ts));
      pathAt(path, Math.min(sF, path.total), _pv);
      pathAt(path, Math.max(0, Math.min(sF, path.total) - 3), _pv2);
      let tx = _pv.x - _pv2.x, tz = _pv.z - _pv2.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const gy = groundAt(_pv.x, _pv.z);
      if (pLight) pLight.set(_pv.x, gy + height * 0.25, _pv.z).power(live * (2 + 4 * night)).reach(30 + height * 1.5);
      if (live <= 0.01) return;
      const vF = ts > 0 ? 0 : speed;
      pAcc += dt * (90 + 2 * width) * live;
      let n = 0;
      while (pAcc >= 1 && n < 160) {
        pAcc -= 1; n++;
        const side = (Math.random() - 0.5) * width * 0.9, back = Math.random() * height * 1.2;
        const px = _pv.x - tx * back - tz * side, pz = _pv.z - tz * back + tx * side;
        const sp = vF * (0.35 + 0.35 * Math.random());
        GPx.emit("dust", { x: px, y: groundAt(px, pz) + height * (0.15 + 0.35 * Math.random()), z: pz, n: 1, r: height * 0.15,
          vx: tx * sp, vy: 2 + 4 * Math.random(), vz: tz * sp, vr: 2.5,
          life: 6 + 4 * Math.random(), size: height * 0.28, grow: height * 1.1, temp: 0.55, tone: 0.78, drag: 0.35, buoy: 2.2, turb: 1.6 });
      }
      rAcc += dt * (6 + 0.15 * width) * live * (ts > 0 ? 0.2 : 1);
      while (rAcc >= 1) {
        rAcc -= 1;
        const side = (Math.random() - 0.5) * width * 0.6;
        const px = _pv.x - tz * side, pz = _pv.z + tx * side;
        GPx.rock({ x: px, y: groundAt(px, pz) + 1.5, z: pz, vx: tx * speed * (0.6 + 0.3 * Math.random()), vy: 3 + 5 * Math.random(),
          vz: tz * speed * (0.6 + 0.3 * Math.random()), size: 0.35 + 1.1 * Math.random(), temp: 0.65 + 0.3 * Math.random(),
          life: 30, spin: 10, shed: 1.6 });
      }
    }
    // the DRAWN front: full speed down the cone, running out of momentum over
    // the last fifth of the lane. The hazard reads the same front.
    function visFront() {
      const k = path.total * 0.8, r = path.total - k;
      return front <= k ? front : k + r * (1 - Math.exp(-(front - k) / r));
    }
    function stopT() { return Math.max(0, (front - path.total) / speed); }

    const handle = {
      kind: "pyro", group: vol ? vol.mesh : null, path: path,
      get frontS() { return sF; },
      get done() { return front > path.total + tail * 0.4; },
      get faded() { return !vol || (front > path.total + tail * 0.4 && stopT() > PYRO_LINGER); },
      frontPos() { pathAt(path, Math.min(sF, path.total), _v); return { x: _v.x, y: _v.y, z: _v.z }; },
      update(dt, opts) {
        if (dead || !(dt > 0)) return handle;
        if (dt > 0.2) dt = 0.2;
        t += dt;
        front += speed * dt;
        const prev = sF;
        sF = visFront();
        // the billows ride at about half the front's speed (the head overruns
        // them, which is what makes it roll), and boil upward as the ash lofts
        adv += (sF - prev) * 0.5;
        boil += (1.5 + 0.05 * speed) * dt;
        if (vol) {
          const U = vol.U, ts = stopT();
          const pres = clamp(t / 0.25, 0, 1) * (1 - sstep(PYRO_LINGER * 0.3, PYRO_LINGER, ts));
          U.uFlow.value.set(sF, speed, height, pres);
          U.uFlow2.value.y = ts;
          let wx = 0, wz = 0;
          if (opts && opts.windX != null) { wx = +opts.windX || 0; wz = +opts.windZ || 0; }
          U.uFlow3.value.set(adv, boil, wx, wz);
          const night = nightNow(opts);
          U.uFlow4.value.x = (0.1 + 1.5 * night) * (1 - clamp(ts / 3, 0, 1));
          vol.t += dt; U.uTime.value = vol.t;
          vol.light(night, false);
          vol.sync();
        }
        if (GPx) gpuSkin(dt, nightNow(opts));
        return handle;
      },
      /* WHAT PART OF THE FLOW IS THIS, and the answer has to be measured
         against the DRAWN cloud, because a hazard that kills outside its own
         picture is the "randomly, not even with physics" the owner reported.

           1  the head — 600 C rock at 130 m/s. No survival, no cover, no
              mitigation; evacuation is the mechanic. This part is not
              negotiable and is not what was wrong.
           2  the trailing ash cloud. STILL LETHAL, but it is hot gas rather
              than a wall of rock, and the caller now prices it as damage
              over time instead of as an instant kill: someone clipped by the
              edge as it sweeps past gets the second and a half it takes to
              fall out of it. That is the difference between a hazard and a
              cull, and the tail is 50-odd metres of the lane.
           0  outside. The leading edge sat 3 m AHEAD of the frontmost drawn
              puff, so the first thing the flow did to anyone in the lane was
              kill them before it arrived. */
      contains(x, z) {
        const c = pathCoord(path, x, z, Math.min(sF + 6, path.total));
        if (c.s > sF + 1 || c.s < sF - tail * 0.9) return 0;
        // the lane widens behind the head, same as the drawn body (flowEnvS's
        // width), and stays just inside it so the picture is the hitbox
        const ageK = clamp((sF - c.s) / Math.max(1, tail), 0, 1);
        if (c.perp >= halfW * (0.55 + 0.55 * ageK)) return 0;
        return ageK < 0.42 ? 1 : 2;
      },
      // 0..1 threat for the bot flee field / minimap, ahead of the front too
      threatAt(x, z) {
        const c = pathCoord(path, x, z, path.total);
        const lane = c.perp < halfW * 1.35 ? 1 - c.perp / (halfW * 1.35) : 0;
        if (!lane) return 0;
        const ahead = c.s - sF;
        if (ahead < -tail) return 0;
        return clamp(lane * (ahead < 0 ? 1 : 1 - ahead / 90), 0, 1);
      },
      dispose() {
        if (dead) return;
        dead = true;
        if (vol) { vol.U.uFlow.value.w = 0; vol.release("pyro"); }
        if (pLight) pLight.remove();
        const k = LIVE.pyro.indexOf(handle); if (k >= 0) LIVE.pyro.splice(k, 1);
      },
    };
    census.pyro++;
    LIVE.pyro.push(handle);
    return handle;
  };

  /* ============================================================
     LAHAR — wet concrete down the valley.

     Ash + meltwater at roughly the density and behaviour of setting
     concrete: it does not splash and it is not translucent, so the
     material is a MATTE Lambert with a chunky flat-shaded surface and
     NO specular story at all. It carries what it has already destroyed
     (boulders and logs riding the surface), it moves at river speed
     rather than avalanche speed, and when it stops it does not drain —
     it SETS, which is why harden() leaves the mesh in the world as a
     permanent grey scar instead of disposing it.
     ============================================================ */
  const LAHAR_COLS = 7;
  const LAHAR_U = [-1, -0.68, -0.32, 0, 0.32, 0.68, 1];

  V.lahar = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const width = o.width > 0 ? +o.width : 12;
    const halfW = width * 0.5;
    const len = o.len > 0 ? +o.len : 110;
    const speed = o.speed > 0 ? +o.speed : 11;    // river speed, not avalanche
    const salt = o.salt != null ? (o.salt | 0) : 2609;
    const seg = Math.max(3.5, width * 0.7);
    // channel:true — a lahar hunts the VALLEY, it does not run the fall line
    const path = fallLine({
      x: o.x, z: o.z, groundAt: groundAt, bearing: o.bearing,
      step: seg, count: Math.ceil(len / seg) + 1, salt: salt, channel: true, wander: 0.1,
    });
    const N = path.pts.length;

    const wProf = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p = path.pts[i];
      wProf[i] = 0.62 + 0.55 * (i / (N - 1)) + 0.3 * h01(p.x, p.z, salt + 3);
    }

    const pos = new Float32Array(N * LAHAR_COLS * 3);
    const col = new Float32Array(N * LAHAR_COLS * 3);
    const idx = new Uint16Array(Math.max(1, (N - 1) * (LAHAR_COLS - 1) * 6));
    let ii = 0;
    for (let i = 0; i < N - 1; i++) {
      for (let c = 0; c < LAHAR_COLS - 1; c++) {
        const a = i * LAHAR_COLS + c, b2 = a + 1, d = a + LAHAR_COLS, e = d + 1;
        idx[ii++] = a; idx[ii++] = d; idx[ii++] = b2;
        idx[ii++] = b2; idx[ii++] = d; idx[ii++] = e;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    // Phong, not Lambert — see the crust material: r128 ignores flatShading
    // on Lambert, and a smooth mud river reads as a tarmac ramp.
    const mat = new THREE.MeshPhongMaterial({
      vertexColors: true, flatShading: true, shininess: 0, specular: 0x000000,
      side: THREE.DoubleSide,
      // same neutral floor the ash deposit uses, and for the same reason: an
      // eruption's sun is 0xff6a3a and mud is not peach
      emissive: 0x040506, emissiveIntensity: 1,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 2;
    parent.add(mesh);

    // ---- the freight: boulders and logs riding the surface ----
    const rideN = o.debris === false ? 0 : qi(3, 11);
    const bGeo = new THREE.DodecahedronGeometry(1, 0);
    const lGeo = new THREE.CylinderGeometry(0.34, 0.4, 4.4, 6);
    const bMat = new THREE.MeshPhongMaterial({ color: 0x585047, flatShading: true, shininess: 0, specular: 0x000000 });
    const lMat = new THREE.MeshPhongMaterial({ color: 0x4a3a28, flatShading: true, shininess: 0, specular: 0x000000 });
    const riders = [];
    for (let i = 0; i < rideN; i++) {
      const log = i % 3 === 2;
      const m = new THREE.Mesh(log ? lGeo : bGeo, log ? lMat : bMat);
      const sc = log ? 1 : 0.7 + Math.random() * 1.5;
      m.scale.setScalar(sc);
      m.visible = false;
      parent.add(m);
      riders.push({
        m: m, s: -Math.random() * len * 0.5, lat: (Math.random() * 2 - 1) * 0.7,
        ph: Math.random() * 6.28, spin: (Math.random() - 0.5) * 1.6, log: log,
        v: speed * (0.75 + Math.random() * 0.4),
      });
    }

    /* THE BED, SOLVED ONCE — the lava flow's own fix, which the lahar never
       got. Every column used to stand on the CENTRELINE's ground plus a
       1.45 m crown that stayed 0.75 m tall right out at the banks, so the mud
       was a flat-topped slab with vertical sides, and wherever the valley
       floor tilted across the flow one bank hung metres in the air: the
       eruption kit photographed a grey concrete beam jutting off the cone.
       Each column now stands on the ground under itself (ponded towards the
       centreline's height in the middle, landing on the real ground at the
       banks), and the thickness rolls to zero at |u| = 1 so the margin is a
       feathered mud edge lying ON the hillside. Solved once: the path never
       moves after construction. */
    const bedY = new Float32Array(N * LAHAR_COLS);
    const nXs = new Float32Array(N), nZs = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const p = path.pts[i];
      const a = path.pts[Math.max(0, i - 1)], b2 = path.pts[Math.min(N - 1, i + 1)];
      let nx = -(b2.z - a.z), nz = (b2.x - a.x);
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      nXs[i] = nx; nZs[i] = nz;
      const hw = halfW * wProf[i];
      for (let c = 0; c < LAHAR_COLS; c++) {
        const u = LAHAR_U[c], au = Math.abs(u);
        const g = groundAt(p.x + nx * u * hw, p.z + nz * u * hw);
        bedY[i * LAHAR_COLS + c] = g + (Math.max(g, p.y) - g) * (1 - au * au);
      }
    }

    let adv = seg, t = 0, dead = false, hardT = -1;
    const _v = new THREE.Vector3();

    function writeStations(to) {
      const setK = hardT >= 0 ? clamp(hardT / 4, 0, 1) : 0;
      for (let i = 0; i <= to && i < N; i++) {
        const p = path.pts[i];
        const hw = halfW * wProf[i];
        const nx = nXs[i], nz = nZs[i];
        // a travelling chunky wave down the channel — wet concrete heaves,
        // it does not ripple. Frozen once the deposit sets.
        const heave = setK >= 1 ? 0 : Math.sin(t * 2.1 - i * 0.8) * 0.32 * (1 - setK);
        for (let c = 0; c < LAHAR_COLS; c++) {
          const u = LAHAR_U[c], off = (i * LAHAR_COLS + c) * 3;
          const au = Math.abs(u);
          const x = p.x + nx * u * hw, z = p.z + nz * u * hw;
          pos[off] = x; pos[off + 2] = z;
          // thickness rolls off to nothing at the bank (a feathered edge,
          // not a kerb); lumps and heave ride the body, not the margin
          const body = 1 - Math.pow(au, 2.4);
          const lumps = (h01(x, z, salt + 9) - 0.5) * 0.7 * body;
          pos[off + 1] = bedY[i * LAHAR_COLS + c] + 0.06 + 1.35 * body + heave * (1 - au) + lumps;
          /* WET CONCRETE, and concrete is MID grey — the first pass was almost
             black and read as a dirt road at any distance. The set deposit is
             paler and dustier still, which is what makes the scar legible
             after the event. */
          const grain = 0.85 + 0.3 * h01(x, z, salt + 17);
          /* ...but those hexes were authored as SWATCHES, and this pipeline
             reads a vertex colour as LINEAR (the linear-hex trap, top of the
             file): 0x968d81 is a 0.3 linear albedo and photographed as a
             near-white paper sheet lying on the cone. These are the linear
             albedos of wet and drying volcanic mud (0.04-0.13). */
          ramp3(clamp(0.25 + 0.5 * (1 - au) + setK * 0.8, 0, 1), 0x0b0a08, 0x16130f, 0x241f1a, _c3);
          col[off] = _c3.r * grain;
          col[off + 1] = _c3.g * grain;
          col[off + 2] = _c3.b * grain;
        }
      }
    }
    writeStations(1);
    geo.computeVertexNormals();     // once, so the attribute exists

    const handle = {
      kind: "lahar", mesh: mesh, path: path,
      get length() { return adv; },
      get hardened() { return hardT >= 4; },
      update(dt) {
        if (dead) return handle;
        t += dt;
        if (hardT >= 0) hardT += dt;
        else adv = Math.min(len, adv + speed * dt);
        const st = Math.min(N - 1, Math.floor(adv / seg) + 1);
        writeStations(st);
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
        geo.setDrawRange(0, Math.max(0, st) * (LAHAR_COLS - 1) * 6);
        // no computeVertexNormals() — flatShading rebuilds the normal from
        // screen-space derivatives in r128 and never reads the attribute.
        // Same finding as the lava crust; see V.lavaFlow's update().
        for (let i = 0; i < riders.length; i++) {
          const R = riders[i];
          if (hardT < 0) {
            R.s += R.v * dt;
            if (R.s > adv - seg) R.s = Math.max(0, R.s - adv * 0.75);
          }
          if (R.s < 0.5 || R.s > adv) { R.m.visible = false; continue; }
          pathAt(path, R.s, _v);
          const fi = clamp(Math.floor(R.s / seg), 0, N - 2);
          const a = path.pts[fi], b2 = path.pts[fi + 1];
          let nx = -(b2.z - a.z), nz = (b2.x - a.x);
          const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
          R.m.visible = true;
          R.m.position.set(
            _v.x + nx * R.lat * halfW * 0.72,
            _v.y + 0.75 + (hardT >= 0 ? 0 : 0.22 * Math.sin(t * 2.6 + R.ph)),
            _v.z + nz * R.lat * halfW * 0.72
          );
          if (hardT < 0) {
            R.m.rotation.x += R.spin * dt;
            R.m.rotation.z += R.spin * 0.7 * dt;
          }
        }
        return handle;
      },
      // in the channel? returns null or {depth, dirx, dirz} — the DRAG the
      // caller applies with CBZ.body.hit, and the crush it prices with hurt
      hitTest(x, z) {
        if (hardT >= 0) return null;
        const c = pathCoord(path, x, z, adv);
        if (c.s < 0 || c.s > adv) return null;
        const i = clamp(Math.round(c.s / seg), 0, N - 1);
        const hw = halfW * wProf[i];
        if (c.perp > hw) return null;
        const a = path.pts[Math.max(0, i - 1)], b2 = path.pts[Math.min(N - 1, i + 1)];
        let dx = b2.x - a.x, dz = b2.z - a.z;
        const dl = Math.hypot(dx, dz) || 1;
        return { depth: (1 - c.perp / hw) * 1.5, dirx: dx / dl, dirz: dz / dl, s: c.s };
      },
      // it SETS. Nothing drains away; the valley keeps the scar.
      harden() { if (hardT < 0) hardT = 0; return handle; },
      dispose() {
        if (dead) return;
        dead = true;
        parent.remove(mesh); geo.dispose(); mat.dispose();
        for (let i = 0; i < riders.length; i++) parent.remove(riders[i].m);
        bGeo.dispose(); lGeo.dispose(); bMat.dispose(); lMat.dispose();
        const k = LIVE.lahar.indexOf(handle); if (k >= 0) LIVE.lahar.splice(k, 1);
      },
    };
    census.lahar++;
    LIVE.lahar.push(handle);
    return handle;
  };

  /* ============================================================
     ASHFALL WITH WEIGHT — accumulation, not weather.

     systems/weather.js already owns falling ash as an atmospheric
     term. What it cannot express is the thing that actually kills:
     ash LANDS, it does not wash off, and half a metre of it on a flat
     roof is several hundred kilograms per square metre. So this is a
     LEDGER with a picture attached — a grid of cells, each holding a
     depth in metres, each drawing a quad whose COVERAGE (not opacity)
     grows with that depth. That way the blanket creeps downwind out of
     nothing, the sheet is genuinely OPAQUE where there is ash, and
     there is no sheet at all where there is not.

     Roof cells are the same array with a caller-supplied y, so
     `roofDepth(id)` hands the disaster the number it prices through
     the structural ledger. This file never touches structural.js.
     ============================================================ */
  V.ashLoad = function (o) {
    o = o || {};
    const parent = o.parent || CBZ.scene;
    const groundAt = o.groundAt || flatGround;
    const cx = +o.cx || 0, cz = +o.cz || 0;
    const R = o.r > 0 ? +o.r : 120;
    /* CELL SIZE IS THE WHOLE LOOK. At 26 cells over a 240 m island each patch
       is 9 m across, and a 9 m quad lying on grass reads as a sheet of paper,
       not as ash — the eye resolves the individual quad. At ~70 cells the
       patches are ~3 m, small enough to read as deposit and numerous enough
       to weld into a continuous blanket where the fall has been heavy. The
       cost is paid by throttling: accumulation and the geometry rewrite share
       one 8 Hz tick, so 5000 cells cost the same per second as 700 did. */
    const NC = Math.max(6, Math.min(96, Math.round(o.cells || qi(40, 76))));
    const cell = (R * 2) / NC;
    const salt = o.salt != null ? (o.salt | 0) : 6151;
    // how much ash makes the ground READ as covered (a few cm)
    const FULL = o.full > 0 ? +o.full : 0.05;
    /* WHERE A DRIFT STARTS. In units of FULL, against the cell's own mottle
       and slope-shed factors, so the threshold picks out the lees and
       hollows the smooth noise field already favours rather than cutting a
       circle out of the wedge. 0.90 -> nothing is drawn until the ground
       under it already reads as blanketed by the veil (the veil saturates at
       exactly depth == FULL), and the span to full drift is another 1.4
       blanket depths on top. */
    const DRIFT_ON = 0.90, DRIFT_SPAN = 1.4;

    /* SMOOTH MOTTLE, NOT PER-CELL DICE. The 2026-08-23 build hashed an
       independent `gain` per cell — which is NOISE AT EXACTLY GRID FREQUENCY,
       the strongest checkerboard signal a grid can emit. OWNER, 2026-08-29:
       "like a CHECKERBOARD of ash ... so fucking dumb it's funny." The mottle
       is now a smooth value-noise FIELD sampled at each cell: neighbours
       agree, blotches span several cells, and the deposit reads as drifts
       and lees instead of a tiled atlas. */
    function vnoise(x, z, wl, s2) {
      const gx = Math.floor(x / wl), gz = Math.floor(z / wl);
      let fx = x / wl - gx, fz = z / wl - gz;
      fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
      const a = h01(gx, gz, s2), b = h01(gx + 1, gz, s2);
      const c = h01(gx, gz + 1, s2), d2 = h01(gx + 1, gz + 1, s2);
      return a + (b - a) * fx + (c - a) * fz + (a - b - c + d2) * fx * fz;
    }
    const cells = [];
    // i*NC+j -> cell index, so depthAt() is O(1) instead of a scan over ~500
    // cells per actor per frame (the ash DOT asks once per actor per tick).
    // (The DRAWN patch is jittered off the lattice below; the ledger keeps the
    // lattice for O(1) lookup — half a cell of disagreement between where the
    // grit chokes you and where the patch is painted is under 2 m.)
    const grid = new Int32Array(NC * NC).fill(-1);
    for (let i = 0; i < NC; i++) {
      for (let j = 0; j < NC; j++) {
        const x = cx - R + (i + 0.5) * cell;
        const z = cz - R + (j + 0.5) * cell;
        if (Math.hypot(x - cx, z - cz) > R * 1.02) continue;
        grid[i * NC + j] = cells.length;
        /* THE GRID MUST NOT BE A GRID AT ALL. Hashed rotation and size jitter
           (the old fix) still left every patch CENTRED on its lattice point —
           a periodic array of similar blobs is a checkerboard no matter how
           each blob is dressed. The centres themselves now leave the lattice:
           +-45% of a cell each way, which is enough to destroy the visible
           periodicity while every centre stays inside reach of its own cell's
           ledger entry. */
        const jx = x + (h01(x, z, salt + 61) - 0.5) * cell * 0.9;
        const jz = z + (h01(x, z, salt + 67) - 0.5) * cell * 0.9;
        const ang = h01(x, z, salt + 71) * Math.PI * 0.5;
        // wide size spread: patches that are all one size read as leopard
        // print no matter how organic each individual outline is
        const jit = 0.58 + 0.92 * h01(x, z, salt + 89);
        const n1 = vnoise(jx, jz, cell * 4.8, salt + 103);
        const n2 = vnoise(jx, jz, cell * 1.9, salt + 131);
        const C = {
          x: jx, z: jz, y: 0, w: cell, d: cell, depth: 0, roof: false,
          ang: ang, jit: jit, probed: false, cy: null,
          // peakD: the most ash this cell ever held — the wear pass below
          // reads it to know a patch is ERODING (and should streak downwind)
          // rather than still accumulating. shed: slope factor, set on probe.
          peakD: 0, shed: 1,
          // two octaves of the smooth field: broad drifts + local texture
          gain: 0.42 + 1.15 * (0.62 * n1 + 0.38 * n2),
        };
        cells.push(C);
      }
    }
    const groundCells = cells.length;
    const MAXC = groundCells + Math.max(0, o.roofs || 64);

    const pos = new Float32Array(MAXC * 4 * 3);
    const col = new Float32Array(MAXC * 4 * 3);
    // r128 will happily build a Uint16 index that silently wraps past 65535
    // and draws garbage; at ~4 m cells over a big region that is reachable.
    const idx = MAXC * 4 > 65535 ? new Uint32Array(MAXC * 6) : new Uint16Array(MAXC * 6);
    for (let i = 0; i < MAXC; i++) {
      const v = i * 4, k = i * 6;
      idx[k] = v; idx[k + 1] = v + 2; idx[k + 2] = v + 1;
      idx[k + 3] = v; idx[k + 4] = v + 3; idx[k + 5] = v + 2;
    }
    /* EVERY ASH QUAD'S NORMAL POINTS UP, and it keeps pointing up now that the
       quads themselves drape the terrain. That is deliberate, not leftover: a
       deposit is a thin dust layer whose micro-surface faces the sky whatever
       it is lying on, so lighting it off the slope beneath would make the
       blanket read as painted-on rock. It also means the constant is still a
       constant — written once here, and the update path never calls
       computeVertexNormals() again, which was the single most expensive thing
       in the ash field before. */
    const nrm = new Float32Array(MAXC * 4 * 3);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    // UVs are constant too — the patch shape lives in the alpha cutout, and
    // every quad maps the whole texture once
    const uvs = new Float32Array(MAXC * 4 * 2);
    for (let i = 0; i < MAXC; i++) {
      const u = i * 8;
      uvs[u] = 0; uvs[u + 1] = 0;
      uvs[u + 2] = 1; uvs[u + 3] = 0;
      uvs[u + 4] = 1; uvs[u + 5] = 1;
      uvs[u + 6] = 0; uvs[u + 7] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    /* OPAQUE. Ash is a solid deposit; the fade-in is coverage, not alpha.
       The small cool emissive is not decoration: an eruption drives the scene
       sun to 0xff6a3a, and a purely diffuse grey under an orange sun comes out
       peach. Volcanic ash is grey in every photograph ever taken of it, so a
       neutral floor under the diffuse term keeps it grey while still letting
       the eruption light it. */
    const mat = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide,
      // ALPHA CUTOUT, NOT BLENDING. alphaTest keeps the deposit genuinely
      // opaque — no transparency sorting over thousands of overlapping quads,
      // no seams where two patches darken each other — while the texture
      // gives every patch an eroded outline instead of four straight edges.
      map: ashTex(), alphaTest: 0.45, transparent: false,
      /* THE NEUTRAL FLOOR HAS TO STAY TINY, and this is why: emissive is
         SELF-LIT. Raised far enough to cancel the eruption's orange cast by
         day, it also ignores the day cycle — so a midnight island came out
         covered in pale grey blobs glowing on black ground. The tint is
         fought with PIGMENT instead (the colours below are blue-shifted so an
         orange sun lands them neutral), and the emissive is back to being
         what it was for: keeping deep shadow off pure black. */
      emissive: 0x0a0a09, emissiveIntensity: 1,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 1;
    parent.add(mesh);

    let dirty = true, wT = 0, peak = 0, dead = false;
    // the last wind the field was given — the erosion pass combs streaks
    // along it (writeCell's angW). Radians, world XZ bearing.
    let windAng = 0;
    /* THE LAST SUPPLY WEDGE. The aftermath has to keep painting the SAME
       downwind sector on the ground long after the plume stopped feeding
       this field (systems/weather.js's ash veil is a driven term and bleeds
       out in 3.5 s if nobody asserts it) — and the only place that knows the
       shape is the tick that was fed it. Null until the first supply. */
    let lastWedge = null;
    /* ---- THE DEPOSIT LIES ON THE GROUND — AND THE PROBES ARE AMORTISED. --
       OWNER, 2026-08-13: "ash is the worst, theres random cubes and floating
       flat gray squares all around". The cure was corner-accurate draping:
       each quad corner stands on the ground under ITSELF, probed once, and
       coverage only lerps along that fixed diagonal — no per-frame cost.

       What moved (2026-08-23): WHEN the probing happens. Five probes for
       each of ~5800 cells inside the constructor was ~29k height-field
       calls in the same tick that also builds the column, five lava flows
       and the vent apron — the measured eruption-start spike. The probes
       now run in budgeted batches inside the first few update ticks; an
       unprobed cell draws nothing (its quad collapses to a point), which
       costs no look because ash takes seconds to land anywhere anyway. The
       depth ledger never waits: accumulation and depthAt() work on unprobed
       cells from tick one. ------------------------------------------------ */
    let probeCursor = 0;
    function probeCell(n) {
      const C = cells[n];
      if (C.roof || C.probed) return;
      C.probed = true;
      C.y = groundAt(C.x, C.z);
      const hw0 = C.w * 0.78 * C.jit, ca = Math.cos(C.ang), sa = Math.sin(C.ang);
      const ox = [-hw0, hw0, hw0, -hw0], oz = [-hw0, -hw0, hw0, hw0];
      C.cy = new Float32Array(4);
      for (let k = 0; k < 4; k++) {
        C.cy[k] = groundAt(C.x + ox[k] * ca - oz[k] * sa, C.z + ox[k] * sa + oz[k] * ca);
      }
      /* STEEP GROUND SHEDS ASH. Real deposits sit in lees and hollows and
         thin out on faces — read the slope off the corners this probe just
         paid for, and let it scale the VISUAL coverage (the damage ledger
         keeps the raw depth: grit in the air chokes you on a slope too). */
      /* THE PATCH LIES ON A PLANE, NOT ON ITS FOUR PROBES. The writer used to
         lerp each corner from the centre's height to its probed height by
         coverage — but the corner's XZ was already out at the edge, so a
         half-grown patch on the cone was a flat sheet at the centre's height:
         the uphill half buried, the downhill half a grey blade standing out
         of the flank (the eruption kit's close frames, gone with ash=0).
         The corners were also probed at a fixed size and angle the patch
         then grows past and combs away from. So the probe now fits a plane —
         the least-squares gradient of the four corners, in world axes — and
         the writer seats every corner on it wherever the corner ends up. */
      const glx = ((C.cy[1] + C.cy[2]) - (C.cy[0] + C.cy[3])) / (4 * hw0);
      const glz = ((C.cy[2] + C.cy[3]) - (C.cy[0] + C.cy[1])) / (4 * hw0);
      C.gx = glx * ca - glz * sa;
      C.gz = glx * sa + glz * ca;
      C.y0 = 0.5 * C.y + 0.125 * (C.cy[0] + C.cy[1] + C.cy[2] + C.cy[3]);
      let lo = C.cy[0], hi = C.cy[0];
      for (let k = 1; k < 4; k++) { const v = C.cy[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
      const slope = (hi - lo) / Math.max(0.5, hw0 * 2);
      C.shed = clamp(1 - (slope - 0.18) * 1.3, 0.3, 1);
    }

    function writeCell(n) {
      const C = cells[n];
      if (!C.roof && !C.probed) {
        // not yet seated on the ground: draw nothing (zero-area quad)
        const v0 = n * 4 * 3;
        for (let k = 0; k < 4; k++) {
          pos[v0 + k * 3] = C.x; pos[v0 + k * 3 + 1] = C.y; pos[v0 + k * 3 + 2] = C.z;
        }
        return;
      }
      /* ---- QUADS ARE DRIFTS NOW, NOT THE DEPOSIT ----------------------
         OWNER, 2026-09-01, photographed: "a LEOPARD PRINT — hundreds of
         near-identical grey amoeba blobs on bright green grass". Every fix
         before this one dressed the blobs — jittered centres, smooth mottle,
         wide size spread, wind-combed streaks — and every one of them was
         treating a coverage problem as a shape problem. A quad field CANNOT
         express a veil: at partial coverage it is by construction a scatter
         of separate patches, and a real ashfall's first hour is a continuous
         film that dims and desaturates everything downwind without having a
         shape at all. That film is now the ground's own shader (the ash term
         in systems/weather.js's surface coat, driven off THIS ledger's peak
         through the same wedge maths), and these quads do the one job they
         were always right for: the DRIFTS that stand proud of it where the
         deposit is genuinely deep.

         So a ground cell draws nothing until it holds most of a blanket
         depth, and above that the patch is already near cell-width — it
         goes straight to welding with its neighbours instead of spending
         the interesting range as an isolated fleck. Roofs are untouched:
         their quad IS the roof-load picture the structural ledger prices,
         and it has to appear with the first centimetre. */
      const raw = (C.depth / FULL) * (C.roof ? 1 : (C.gain || 1) * (C.shed || 1));
      const cov = C.roof ? clamp(raw, 0, 1) : clamp((raw - DRIFT_ON) / DRIFT_SPAN, 0, 1);
      /* NO ASH, NO PATCH. The old floor (`grow = 0.28 + ...`) drew a >=1 m
         dark quad on EVERY ground cell from the moment the field was built —
         a permanent lattice of grey flecks over the whole island, upwind
         included, that outlived the eruption. That lattice IS the owner's
         checkerboard-over-the-map. Zero coverage now draws zero. */
      if (cov < 0.02) {
        // roofs included: an unloaded roof wore the same 28%-size dark patch
        const v0 = n * 4 * 3;
        for (let k = 0; k < 4; k++) {
          pos[v0 + k * 3] = C.x; pos[v0 + k * 3 + 1] = C.y; pos[v0 + k * 3 + 2] = C.z;
        }
        return;
      }
      // quads grow from a point at their cell centre; neighbours overlap at
      // full coverage, which is what welds them into one blanket
      const jit = C.roof ? 1 : (C.jit || 1);
      /* At full coverage the patch is WIDER than its cell so neighbours weld.
         The alpha cutout eats ~20% of the quad, so the geometry has to
         overshoot for the deposit to close up. */
      const grow = C.roof ? 0.28 + 0.72 * cov : 0.62 + 0.42 * cov;
      /* THE WIND WORKS THE DEPOSIT INTO STREAKS. A cell that is ERODING
         (depth below the most it ever held) stretches along the wind and
         narrows across it, and its hashed rotation walks over to the wind
         bearing — so a thinning field reads as wind-combed lees and tails,
         not as the same dots politely getting smaller. */
      const wornK = (!C.roof && C.peakD > 0.012)
        ? clamp(1 - C.depth / C.peakD, 0, 1) : 0;
      let angW = C.roof ? 0 : (C.ang || 0);
      if (wornK > 0.01) {
        let dA = windAng - angW;
        dA -= Math.PI * Math.round(dA / Math.PI);   // quads are pi-symmetric
        angW += dA * wornK;
      }
      const hw = C.w * 1.05 * grow * jit * (1 + 0.75 * wornK);
      const hd = C.d * 1.05 * grow * jit * (1 - 0.5 * wornK);
      /* The deposit stands a FEW CENTIMETRES proud of what it covers — it is
         a layer of dust, not a plinth. The old 0.6 x depth lift was reading
         the ledger's metres as if they were the sheet's own thickness. */
      const lift = (C.roof ? 0.03 : 0.02) + Math.min(0.3, C.depth) * 0.15;
      const v = n * 4 * 3;
      // roofs keep their footprint; ground patches spin on their own hash,
      // combed toward the wind as they erode (angW above)
      const ca = C.roof ? 1 : Math.cos(angW), sa = C.roof ? 0 : Math.sin(angW);
      const qx = [-hw, hw, hw, -hw], qz = [-hd, -hd, hd, hd];
      for (let k = 0; k < 4; k++) {
        const dx = qx[k] * ca - qz[k] * sa, dz = qx[k] * sa + qz[k] * ca;
        pos[v + k * 3] = C.x + dx;
        // drape: the corner sits on the cell's fitted ground plane wherever
        // it is (see probeCell). Roofs are flat, so they keep one height.
        pos[v + k * 3 + 1] = (C.cy ? C.y0 + C.gx * dx + C.gz * dz : C.y) + lift;
        pos[v + k * 3 + 2] = C.z + dz;
      }
      /* A THIN DUSTING IS NOT A WHITE PATCH. Coverage alone gave every fleck
         the full deposit colour the moment it existed, so the first minute of
         ashfall looked like confetti on a lawn. A film of ash a millimetre
         thick is mostly the ground you can still see through it, so the colour
         walks from a dark, dirty film up to the pale grey blanket as the
         deposit builds — and then back DOWN as it goes deep and damp. */
      const deep = clamp(C.depth / 0.35, 0, 1);
      const grain = 0.86 + 0.2 * h01(C.x, C.z, salt);
      // cooler and a stop darker than the first pass: an eruption drives the
      // scene sun to 0xff6a3a, and pale warm grey under that comes out pink
      /* AND IT IS DARK — DARKER THAN THE LAST DARKENING. The reference cone
         is BLACK, and the 2026-08-15 report still photographed a pale
         lavender mountain: the previous stops were picked in a swatch, and
         the output encoding plus the eruption's own pooled lights lifted
         them to the "snow-covered volcano" the owner keeps seeing. Fresh
         basaltic fall is near-black scoria; these stops are authored a full
         step below where they should read, the same trick the melt ramp
         learned, so the screen lands on dark rock and the cone the flows
         thread down is finally the photograph's. */
      /* NEUTRAL, NOT BLUE-SHIFTED — the owner's iPad/iPhone report (2026-10-14,
         "purple-ish speckles in the volcano ash"). These stops used to be
         blue-shifted (B > G > R) to cancel the eruption's orange sun. But the
         DRIFTS OUTLIVE THAT SUN: they are a scar that lies for minutes after
         the eruption hands the sky back to white daylight, and a blue-grey
         patch under white light, on green grass, read through a P3 phone
         panel's extra saturation, is a field of lavender flecks. The sun
         under the ash is now DIMMED by the deck (world/eruption.js envAt)
         rather than painted orange over a bright grass, so the pigment can
         simply be what volcanic ash is: grey, a touch warm (R >= G >= B). */
      if (C.roof) {
        // ROOFS KEEP THE OLD RAMP. A roof quad is the load gauge — it has to
        // read as "something is piling up here" from the first centimetre,
        // dark against a pale roof, and it is not standing on a veil.
        _c3.setHex(0x1c1b19).lerp(_c1.setHex(0x34322f), Math.min(1, cov * 1.15));
        _c3.lerp(_c1.setHex(0x232220), deep * 0.7);
      } else {
        /* A DRIFT STARTS AS THE VEIL AND ENDS PALER THAN IT. The bottom stop
           is the ash term's own colour in systems/weather.js, so a patch
           coming into existence at cov 0 is invisible against the ground it
           is standing on — no popping outline, no fleck — and it walks up to
           a pale deposit as it deepens, which is the only thing that makes a
           drift read as raised rather than as a stain. Neutral warm grey,
           like the veil (see the note above the roof ramp). */
        // (top stop a step darker than the 2026-09 0x5c5953: on the cone's
        // dark rock that read as snow drifts, the owner's old complaint)
        _c3.setHex(0x363431).lerp(_c1.setHex(0x4b4844), cov);
        // ...and back down a stop when it goes deep and damp
        _c3.lerp(_c1.setHex(0x423f3b), deep * 0.5);
      }
      for (let k = 0; k < 4; k++) {
        col[v + k * 3] = _c3.r * grain;
        col[v + k * 3 + 1] = _c3.g * grain;
        col[v + k * 3 + 2] = _c3.b * grain;
      }
    }
    for (let n = 0; n < cells.length; n++) writeCell(n);
    geo.setDrawRange(0, cells.length * 6);

    const handle = {
      kind: "ash", mesh: mesh, cell: cell,
      // {srcX,srcZ,ux,uz,reach,lobe,spread} of the last fall this field was
      // fed — how the aftermath keeps the ground veil on the right sector
      get wedge() { return lastWedge; },
      get peakDepth() { return peak; },
      get cellCount() { return cells.length; },
      /* spec: { rate (m/s at the plume axis), windX, windZ, srcX, srcZ,
                 spread (0..1 how much falls off-axis),
                 lobe (downwind cosine exponent, default 2.2 — higher = a
                 tighter wedge; the V3 caller raises it so the fall is a
                 sector you can stand outside of, not a map filter),
                 reach (m of downwind carry, default R*0.55 — magnitude),
                 rain (0..1, erosion accelerant when rate is 0) }
         rate <= 0 (or spec omitted) = NO SUPPLY: the field ERODES — see the
         weather-works-on-it branch below. */
      update(dt, spec) {
        if (dead) return handle;
        spec = spec || {};
        /* ONE 8 Hz TICK DOES BOTH JOBS. Accumulation and the geometry rewrite
           are throttled together on the SAME accumulated dt, so the depth
           ledger stays exact (nothing is dropped, it is integrated in bigger
           steps) while ~5000 cells cost what 700 cost at 60 Hz. */
        wT += dt;
        const rate = +spec.rate || 0;
        if (wT < 0.125 && !(rate > 0 && peak === 0)) return handle;
        const step = wT; wT = 0;
        // seat a batch of cells on the ground (see the amortisation note)
        if (probeCursor < groundCells) {
          const lim = Math.min(groundCells, probeCursor + 700);
          for (; probeCursor < lim; probeCursor++) probeCell(probeCursor);
          dirty = true;
        }
        if (rate > 0) {
          const wx = spec.windX != null ? +spec.windX : 1;
          const wz = spec.windZ != null ? +spec.windZ : 0;
          const wl = Math.hypot(wx, wz) || 1;
          const ux = wx / wl, uz = wz / wl;
          windAng = Math.atan2(uz, ux);
          const sx = spec.srcX != null ? +spec.srcX : cx;
          const sz = spec.srcZ != null ? +spec.srcZ : cz;
          const spread = spec.spread != null ? clamp(+spec.spread, 0, 1) : 0.18;
          const lobeP = spec.lobe > 0 ? +spec.lobe : 2.2;
          // how far downwind the fall carries — the caller's magnitude sets
          // it (a burp dusts the cone, the big one reaches the town)
          const reach = spec.reach > 0 ? +spec.reach : R * 0.55;
          lastWedge = lastWedge || {};
          lastWedge.srcX = sx; lastWedge.srcZ = sz;
          lastWedge.ux = ux; lastWedge.uz = uz;
          lastWedge.reach = reach; lastWedge.lobe = lobeP; lastWedge.spread = spread;
          for (let n = 0; n < cells.length; n++) {
            const C = cells[n];
            const dx = C.x - sx, dz = C.z - sz;
            const d = Math.hypot(dx, dz) || 0.001;
            // the DOWNWIND WEDGE: a hard cosine lobe on the wind bearing,
            // plus a small isotropic term for the dusting near the vent
            const dot = (dx * ux + dz * uz) / d;
            const lobe = dot > 0 ? Math.pow(dot, lobeP) : 0;
            const fall = 1 / (1 + (d / reach) * (d / reach));
            const k = (spread + (1 - spread) * lobe) * fall;
            if (k > 0.001) {
              C.depth += rate * k * step;
              if (C.depth > C.peakD) C.peakD = C.depth;
              if (C.depth > peak) peak = C.depth;
            }
          }
          dirty = true;
        } else {
          /* NO SUPPLY -> THE WEATHER WORKS ON IT. OWNER, 2026-08-29: "I'd get
             it being like snow MAYBE for a sec" — a deposit that lies there
             for the rest of the match is wallpaper, not weather. Once the
             plume stops feeding the field, wind strips it and rain washes it:
             a dusting is gone in seconds (the linear term), a deep drift
             wears for a couple of minutes (the proportional term), steep
             ground and roofs clear first, and writeCell above streaks the
             survivors downwind as they thin. The scar tick in
             systems/disasters.js passes {windX, windZ, rain} through here. */
          if (spec.windX != null || spec.windZ != null) {
            const wxE = +spec.windX || 0, wzE = +spec.windZ || 0;
            if (Math.hypot(wxE, wzE) > 0.001) windAng = Math.atan2(wzE, wxE);
          }
          const rainK = spec.rain > 0 ? Math.min(1, +spec.rain) : 0;
          const wear = 1 + 4 * rainK;
          let m = 0, any = false;
          for (let n = 0; n < cells.length; n++) {
            const C = cells[n];
            if (C.depth <= 0) continue;
            const expo = C.roof ? 1.4 : (2 - (C.shed || 1));   // exposed strips faster
            C.depth -= (0.0016 + C.depth * 0.028) * wear * expo * step;
            if (C.depth < 0.0004) C.depth = 0;
            else if (C.depth > m) m = C.depth;
            any = true;
          }
          peak = m;
          if (any) dirty = true;
        }
        if (dirty) {
          dirty = false;
          for (let n = 0; n < cells.length; n++) writeCell(n);
          geo.attributes.position.needsUpdate = true;
          geo.attributes.color.needsUpdate = true;
          geo.setDrawRange(0, cells.length * 6);
        }
        return handle;
      },
      // metres of ash standing on the ground at (x,z). An unprobed cell
      // reports 0 even if the ledger has started filling it: it is not
      // drawn yet, and no picture means no damage (the choke reads this).
      depthAt(x, z) {
        const i = Math.floor((x - (cx - R)) / cell);
        const j = Math.floor((z - (cz - R)) / cell);
        if (i < 0 || j < 0 || i >= NC || j >= NC) return 0;
        const n = grid[i * NC + j];
        if (n < 0 || n >= groundCells) return 0;
        const C = cells[n];
        return C.probed ? C.depth : 0;
      },
      /* A ROOF IS A CELL WITH A CALLER-SUPPLIED CEILING. The disaster hands
         its building rects in once, then reads roofDepth(id) back and prices
         it through the structural ledger — this file never damages anything. */
      addRoof(r) {
        if (!r || cells.length >= MAXC) return -1;
        const id = cells.length;
        cells.push({
          x: +r.x || 0, z: +r.z || 0, y: +r.y || 0,
          w: Math.max(1, +r.w || 4), d: Math.max(1, +r.d || 4),
          depth: 0, roof: true, ref: r.ref || null,
        });
        writeCell(id);
        dirty = true;
        return id;
      },
      roofDepth(id) { const C = cells[id]; return C ? C.depth : 0; },
      roofRef(id) { const C = cells[id]; return C ? C.ref : null; },
      // shed the load (a collapsed roof no longer holds any ash)
      clearCell(id) { const C = cells[id]; if (C) { C.depth = 0; dirty = true; } },
      dispose() {
        if (dead) return;
        dead = true;
        parent.remove(mesh); geo.dispose(); mat.dispose();
        const k = LIVE.ash.indexOf(handle); if (k >= 0) LIVE.ash.splice(k, 1);
      },
    };
    census.ash++;
    LIVE.ash.push(handle);
    return handle;
  };

  /* ============================================================
     CBZ.volcanoAudit() — the ratchet, measured off LIVE objects.

     `lavaTransparent` is the one that matters: it walks every live lava
     mesh's ACTUAL material and counts how many are transparent or
     additively blended. The old streams scored 5; the crust+channel
     build scores 0 by construction, and a future "just make it a bit
     see-through" edit puts the number straight back up where the gate
     can see it.
     ============================================================ */
  CBZ.volcanoAudit = function () {
    let lavaTransparent = 0, lavaMeshes = 0, lavaTris = 0, lavaScars = 0;
    const lavaTips = [], lavaMids = [], lavaScarTips = [], lavaScarMids = [];
    for (let i = 0; i < LIVE.lava.length; i++) {
      const f = LIVE.lava[i];
      // a quenched scar is not a front: cameras and threat maps aiming off
      // lavaTips must frame the rivers that still run, not last event's rock
      // — the scars publish their own pair for anything that wants the rock
      if (f.quenched) { lavaScars++; try { lavaScarTips.push(f.tip); lavaScarMids.push(f.mid); } catch (e) {} }
      else { try { lavaTips.push(f.tip); lavaMids.push(f.mid); } catch (e) {} }
      const ms = [f.mesh, f.channel];
      for (let k = 0; k < ms.length; k++) {
        const m = ms[k]; if (!m || !m.material) continue;
        lavaMeshes++;
        if (m.material.transparent || m.material.blending === THREE.AdditiveBlending) lavaTransparent++;
        const g = m.geometry;
        if (g && g.drawRange) lavaTris += Math.max(0, g.drawRange.count) / 3;
      }
    }
    // the column and the umbrella are one raymarched volume (THE PLUME VOLUME)
    const vols = [];
    LIVE.column.concat(LIVE.umbrella).forEach(function (h) { if (h.volume && vols.indexOf(h.volume) < 0) vols.push(h.volume); });
    let fountainClots = 0;
    for (let i = 0; i < LIVE.fountain.length; i++) fountainClots += LIVE.fountain[i].clotCount || 0;
    let ashPeak = 0, ashCells = 0;
    for (let i = 0; i < LIVE.ash.length; i++) {
      ashPeak = Math.max(ashPeak, LIVE.ash[i].peakDepth);
      ashCells += LIVE.ash[i].cellCount;
    }
    return {
      v2: true,
      // live rivers only; the kept black flows are lavaScars, so the two
      // numbers stay comparable with builds that deleted flows at the end
      lavaFlows: LIVE.lava.length - lavaScars,
      lavaScars: lavaScars,
      lavaMeshes: lavaMeshes,
      lavaTransparent: lavaTransparent,        // MUST be 0
      lavaOpaque: lavaTransparent === 0,
      lavaTris: Math.round(lavaTris),
      // where the live fronts actually are, AND which way each one runs — so
      // a camera (or a threat map) can aim at the flow instead of guessing a
      // hillside, and can do it without assuming the flow went in a straight
      // line from the vent (it did not; that is what a fall line is for)
      lavaTips: lavaTips,
      lavaMids: lavaMids,
      lavaScarTips: lavaScarTips,
      lavaScarMids: lavaScarMids,
      // the fan: how many live flows are branch children, and the incandescent
      // vent apron count — the two 2026-08-15 reference-photo features as
      // numbers, so the ratchet can see them
      lavaBranches: census.branches,
      ventGlows: LIVE.vent.length,
      ashColumns: LIVE.column.length,
      plumeVolumes: vols.length,
      // the ballistic lava fountain (V.fountain) — clots, not Points
      fountains: LIVE.fountain.length,
      fountainClots: fountainClots,
      builtFountain: census.fountain,
      pyroLive: LIVE.pyro.length,
      // the Plinian deck and the ballistic field
      umbrellas: LIVE.umbrella.length,
      umbrellaRadius: LIVE.umbrella.length ? Math.round(LIVE.umbrella[0].radius) : 0,
      bombsFlying: LIVE.bombs.reduce(function (n, b) { return n + b.inFlight; }, 0),
      bombsLanded: LIVE.bombs.reduce(function (n, b) { return n + b.stats.landed; }, 0),
      bombCraters: LIVE.bombs.reduce(function (n, b) { return n + b.stats.craters; }, 0),
      laharLive: LIVE.lahar.length,
      ashFields: LIVE.ash.length, ashCells: ashCells,
      ashPeakDepth: +ashPeak.toFixed(3),
      lights: census.lights,
      builtLava: census.lava, builtPyro: census.pyro,
      builtLahar: census.lahar, builtAsh: census.ash, builtVent: census.vent,
    };
  };

  CBZ.volcanoFx = V;
})();
