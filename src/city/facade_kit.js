/* ============================================================
   city/facade_kit.js — THE FACADE KIT: president-mode's grammar, opened up.

   OWNER (verbatim): "look how president mode turns the exact building that is
   already great — the office building … we have an amazing base building and
   the president mode uses a facade that makes a great base building
   interesting … every other attempt at facade in the codebase is horrible and
   don't use any of them at all."

   ------------------------------------------------------------------
   WHY PRESIDENT MODE'S FACADE WORKS (the thing this file generalises)
   ------------------------------------------------------------------
   govcomplex.js does not build a Capitol. It builds the SAME office building
   every lot in the city gets, and hands it a five-field spec at the call site:

       civic(root, cx, cz - 26, 92, 56, 3, M.marble, 1,
         { kind:"capitol", crown:"dome", order:"ionic",
           motto:"THE PEOPLE'S HOUSE", stone:true }, "The Capitol");

   Four properties make that read as architecture instead of as a skin:

     1. THE SPEC IS WRITTEN WHERE THE BUILDING IS PLACED. Not looked up from a
        trade table, not rolled from a district. The author who knows what the
        building IS says so in one object literal.
     2. THE ORNAMENT DERIVES EVERY DIMENSION FROM THE HOST. Nothing is a
        constant. Column count comes from `f.span`, order height is solved
        BACKWARDS from the roofline it must clear. Change w/d/storeys and the
        facade re-proportions instead of breaking.
     3. IT OWNS THE SILHOUETTE, NOT JUST THE SURFACE. A dome, a tower, a
        parapet, a set of steps. You can identify the Capitol from 200 m as a
        black shape. That is what "interesting" means at gameplay distance —
        a repainted box is still a box.
     4. IT COSTS NOTHING. Everything lands in the host's merged deco buckets
        before flushDeco(), so a dressed building is the same draw call count
        as an undressed one.

   This file is that contract, made pluggable, and NOTHING ELSE. It does not
   call bldMasonryDress, bldCivicOrder or bldRoofClutter, and it
   never will — per the owner those passes are out of scope for this kit.

   ------------------------------------------------------------------
   THE CONTRACT
   ------------------------------------------------------------------
   A facade is one file in city/facades/ that registers a builder:

       CBZ.registerFacade("brick", {
         label: "Chicago Loft",
         build: function (ctx, F, spec) { ... }
       });

   `ctx`  — the host building's REAL numbers + emitters (buildings.js:4019).
            ox, oz, w, d, storeys, FH, WT, rTop, pp, doorSide, slabCx/Cz/W/D,
            pal, color, TRIM, BASE, PIL, MULL, hash(salt),
            dbox lbox plat ball column cone dome lamp disc plaque seal.
   `F`    — this file's shared vocabulary (see §2). Pure coordinate math and
            compound shapes. No state, no scene graph, no rng.
   `spec` — the object literal the CALL SITE wrote: `{ style:"brick", ... }`.
            Everything past `style` belongs to the facade that reads it.

   A builder may emit ONLY through ctx. It must not touch THREE, the scene
   graph, colliders or rng directly — same isolation buildings_civic.js has,
   for the same reason.

   DETERMINISM: `ctx.hash(salt)` (position-hashed) is the ONLY source of
   variation. Never Math.random, never an rng() stream draw — a facade must
   not be able to desync city placement. tools/math-gate.mjs enforces this.

   LOAD ORDER: after city/buildings.js is irrelevant — this file only needs to
   be parsed before the first cityMakeBuilding call. city/facades/*.js load
   AFTER this file (they call registerFacade).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // ============================================================
  //  FLAGS
  // ============================================================
  if (CBZ.CONFIG) {
    // FACADE_KIT — the master switch for this whole file. OFF → every dressed
    // building renders as the bare base building it already was, which is
    // exactly the "before" side of the comparison tool. One flag, one revert.
    if (CBZ.CONFIG.FACADE_KIT == null) CBZ.CONFIG.FACADE_KIT = true;
    /* FACADE_KIT_CITY — hand ordinary, undressed city buildings a facade by
       position hash.

       DEFAULT ON (2026-08-20). It shipped OFF so the kit could not move a
       single shop, lot or math-gate number without being asked, and that was
       the right call while it was 31 grammars nobody had walked past. The
       owner has now asked for the opposite, by name: "this also means adding
       these facades to gang city". The disaster island has been wearing them
       since it was built (world/disaster_arena.js dressIslandFacade) and the
       city — the mode the kit was written for, off the president's Capitol —
       was the one place still standing in bare boxes.

       WHAT IT COSTS: nothing per building. Every box a grammar emits lands in
       the host's merged deco buckets before flushDeco() and then in
       core/batch.js's city-wide merge, so a dressed skyline is the same draw
       call count as a bare one — that is property 4 in this file's header and
       the reason the kit was built this way.

       WHAT IT DOES NOT TOUCH: an explicit {dress:{style}} at a call site
       always wins, undressed lots still get their style filtered by storey
       range, and the pick is a pure position hash — no rng draw, so city
       placement cannot desync.

       One-line revert: ?cfg_FACADE_KIT_CITY=0. */
    if (CBZ.CONFIG.FACADE_KIT_CITY == null) CBZ.CONFIG.FACADE_KIT_CITY = true;
  }
  function on(n) { return !(CBZ.CONFIG && CBZ.CONFIG[n] === false); }

  // ============================================================
  //  1. THE REGISTRY
  // ============================================================
  const REG = new Map();
  /* HOW MANY GRAMMARS ARE ACTUALLY LOADED. The registry is a Map that fills
     from city/facades/*.js, one file per style, and until now nothing could
     ask it how full it was — so a build that shipped the kit and none of its
     styles looked identical from the outside to one that shipped all nine, and
     the island's town (SURV_FACADES is ON: this island is the kit's showroom)
     quietly came out undressed. tools/disaster-check.mjs counts them. */
  CBZ.facadeStyles = function () { return REG.size; };
  CBZ.registerFacade = function (id, def) {
    if (!id || !def || typeof def.build !== "function") return;
    REG.set(id, { id: id, label: def.label || id, build: def.build,
      // `crownsRoof` tells the host this facade puts something tall on the
      // roof, so a caller can skip its own roof furniture rather than have a
      // water tank grow through a minaret.
      crownsRoof: !!def.crownsRoof,
      // STOREY RANGE. A grammar written for a 4-storey block does not become a
      // skyscraper by being stretched, and a bundled-tube tower is nonsense on
      // a corner shop. Tower facades declare minStoreys; low-rise ones declare
      // maxStoreys. Only FACADE_KIT_CITY's automatic pick honours these — an
      // explicit {dress:{style}} at a call site is always obeyed, because the
      // author who wrote it knows something the registry does not.
      minStoreys: def.minStoreys || 0,
      maxStoreys: def.maxStoreys || Infinity,
      // `ownDoor` tells the kit this grammar draws its own entrance, so the
      // automatic door surround is skipped rather than stacked on top of it.
      ownDoor: !!def.ownDoor,
      // `canopy: false`: its portal is the shelter; the host hangs no steel one through it
      canopy: def.canopy !== false,
      portal: def.portal || null,
      // what hangs in its street door: "timber" a panelled pair, "bronze" or none a glass one (buildings.js WAYIN)
      leaf: def.leaf || null,
      // WHAT IS IT MADE OF. A key into city/collapse.js's MATERIALS table
      // ("masonry" | "brick" | "adobe" | "stone" | "concrete" | "steel" |
      // "glassbox" | "timber"). The grammar's AUTHOR knows this and nobody
      // else does: adobe.js is adobe, megabrace.js is a braced steel tube,
      // ranch.js is stick-built timber. Declaring it here is what lets the
      // collapse engine decide whether this building pancakes, topples,
      // shears, folds or crumbles WITHOUT carrying a table of facade names —
      // which is the same reason `crownsRoof` and `minStoreys` live here.
      // Omitted → collapse.js infers from storeys/plan/masonry, which is a
      // defensible default and a worse answer than yours.
      structure: def.structure || null,
      // what its walls and its trim are faced with, where that is not what it stands on (buildings.js surfacesOf)
      skin: def.skin || null,
      // WHICH WINDOW the host glazes this grammar's openings with: a key of
      // city/facade_openings.js FO.STYLES ("sash", "loft", "deco", "civic",
      // "lancet", "deep", "curtain", "ribbon", "steel", ...) or a function
      // (storeys) -> key. Omitted -> picked from `structure` as before. The
      // author knows a 1905 loft wears a Chicago window and a 1930 tower a
      // steel casement; a table of materials does not.
      window: def.window || null,
      // the entrance it is drawn round (a facade_openings FO.door kind), and
      // the real door it wants in its back wall: (w, d, wt, doorSide, ox, oz)
      // -> buildings.js opts.backDoor, or null
      door: def.door || null, backDoor: def.backDoor || null });
  };
  CBZ.facadeList = function () { return Array.from(REG.values()).map((f) => ({ id: f.id, label: f.label })); };
  CBZ.facadeDef = function (id) { return REG.get(id) || null; };

  // ============================================================
  //  2. F — THE SHARED VOCABULARY
  // ============================================================
  // Everything here is coordinate math over the host's own dimensions. These
  // are the primitives a facade needs so often that writing them ten times
  // would guarantee ten subtly different bugs.
  const F = {};

  // ---- glass --------------------------------------------------
  // A GRAMMAR SAYS WHICH OF ITS COLOURS IS GLASS. The boxes it paints in a
  // declared glass colour mark where its windows are: the host turns each one
  // into a REAL opening (city/facade_openings.js: the wall built round it, a
  // framed pane set back in the reveal) and never draws the painted panel.
  // Guessing glass from a colour's darkness misses a bronze or a blue-silver
  // vision glass and takes a dark iron mullion for a window; the author knows.
  F.glass = function (ctx, hex) {
    (ctx.__glass || (ctx.__glass = new Set())).add(hex >>> 0);
    return hex;
  };

  // ---- colour -------------------------------------------------
  F.shade = function (hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0));
    const g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0));
    const b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  };
  // blend two colours, t=0 → a, t=1 → b
  F.mix = function (a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((((ar + (br - ar) * t) | 0) << 16) | (((ag + (bg - ag) * t) | 0) << 8) | ((ab + (bb - ab) * t) | 0));
  };

  // ---- faces --------------------------------------------------
  // A building has four faces: 0 = -z, 1 = +z, 2 = -x, 3 = +x.
  //   horiz — the face runs along x (its normal is ±z)
  //   out   — outward sign along the normal axis
  //   span  — the face's own width (what you divide into bays)
  //   halfN — distance from centre to this face's outer plane
  F.face = function (ctx, s) {
    const horiz = (s === 0 || s === 1);
    const out = (s === 0 || s === 2) ? -1 : 1;
    return { s: s, horiz: horiz, out: out,
      span: horiz ? ctx.w : ctx.d,
      halfN: (horiz ? ctx.d : ctx.w) / 2 };
  };
  F.faces = function (ctx) { return [0, 1, 2, 3].map((s) => F.face(ctx, s)); };
  // every face EXCEPT the entrance (the door face usually wants its own kit)
  F.flanks = function (ctx) { return [0, 1, 2, 3].filter((s) => s !== ctx.doorSide).map((s) => F.face(ctx, s)); };

  // ---- placing a box on a face --------------------------------
  // The single most-used call in the kit. Places a box on face `f`:
  //   t     tangent offset along the face (0 = centred)
  //   cy    centre height
  //   len   length ALONG the face
  //   h     height
  //   proj  how far it stands PROUD of the wall plane (must be > 0)
  //   inset push the whole thing in (negative) or out (positive) from the wall
  // Because proj is measured from the wall face, the box centre lands at
  // halfN + inset + proj/2 — get that wrong and your ornament floats.
  F.box = function (ctx, f, t, cy, len, h, proj, col, inset) {
    if (!(proj > 0)) return;                     // a zero/negative depth inverts the geometry
    /* a shallow band laid a little past both ends of the wall (f.span + 0.1) turns the corner: its ends stop at its own depth, where
       they close with the next wall's band. Stopped anywhere else they lie in that wall's skin, and one of the two has to give. */
    if (t === 0 && !inset && proj <= 0.15 && len > f.span && len < f.span + 0.4) len = f.span + 2 * proj;
    const n = f.halfN + (inset || 0) + proj / 2;
    if (f.horiz) ctx.dbox(t, cy, f.out * n, len, h, proj, col);
    else ctx.dbox(f.out * n, cy, t, proj, h, len, col);
  };
  /* A FITTING OF world/wallfix.js on face f: t along it, y up, n out from the wall's plane to the surface it is bolted to.
     o as wallFix.fit takes it, and o.out: how far past the wall's plane it comes (default n + 0.25): a front's reach and
     the party line go by it. */
  F.fix = function (ctx, kind, f, t, y, n, o) {
    if (!ctx.fix) return;
    const q = f.out * (f.halfN + n), p = Object.assign({}, o); p.out = (p.out == null ? n + 0.25 : p.out) - n;
    if (f.horiz) ctx.fix(kind, t, y, q, 0, f.out, p); else ctx.fix(kind, q, y, t, f.out, 0, p);
  };
  /* A SHUT DOOR DRAWN ON THE WALL (a roller): the host cuts no window behind it or within 30 cm of it
     (facade_openings.js scan: it glazes a wall the grammar left blank on a rhythm of its own). */
  F.shut = function (ctx, f, t0, t1, y1) { (ctx.__shut || (ctx.__shut = [])).push({ s: f.s, t0: t0, t1: t1, y1: y1 }); };
  // F.box's collider twin: the SAME placement args (t, cy, len, h, proj,
  // inset), registered as a y-banded solid through ctx.solid (buildings.js)
  // instead of drawn. Pass the numbers you drew with, so the body cannot
  // drift from the picture. No-op on a host ctx without ctx.solid.
  /* A STRAIGHT MEMBER AT ANY ANGLE IN THE FACE: a diagonal brace, a raking
     strut. From (t0,y0) to (t1,y1) along face f, `wid` across the member in
     the face plane, `proj` proud of the wall. The host lays it as ONE box
     rotated into the line (ctx.beam), so a diagonal is a diagonal. A host
     without ctx.beam (the kit's dry measuring passes) gets the old stack of
     axis-aligned blocks along the line, which only has to occupy the same
     volume, not look like anything. */
  F.beam = function (ctx, f, t0, y0, t1, y1, wid, proj, col, inset) {
    if (!(proj > 0) || !(wid > 0)) return;
    const n = f.out * (f.halfN + (inset || 0) + proj / 2);
    if (typeof ctx.beam === "function") {
      if (f.horiz) ctx.beam(t0, y0, n, t1, y1, n, wid, proj, 0, f.out, col);
      else ctx.beam(n, y0, t0, n, y1, t1, wid, proj, f.out, 0, col);
      return;
    }
    const L = Math.hypot(t1 - t0, y1 - y0), k = Math.max(1, Math.round(L / 1.4));
    for (let i = 0; i < k; i++) {
      const u = (i + 0.5) / k;
      F.box(ctx, f, t0 + (t1 - t0) * u, y0 + (y1 - y0) * u, Math.abs(t1 - t0) / k + wid * 0.55, Math.abs(y1 - y0) / k + wid * 0.55, proj, col, inset);
    }
  };
  F.solidBox = function (ctx, f, t, cy, len, h, proj, inset, so) {
    if (!ctx.solid || !(proj > 0)) return null;
    const n = f.halfN + (inset || 0) + proj / 2;
    return f.horiz ? ctx.solid(t, cy, f.out * n, len, h, proj, so)
                   : ctx.solid(f.out * n, cy, t, proj, h, len, so);
  };
  // a band running the FULL width of a face, with an overhang past the corners
  // so the four faces' bands meet instead of leaving a notch at each corner.
  F.band = function (ctx, f, cy, h, proj, col, over, inset) {
    F.box(ctx, f, 0, cy, f.span + (over == null ? 0.2 : over), h, proj, col, inset);
  };
  // the same band on all four faces — a string course, a cornice, a coping
  F.ring = function (ctx, cy, h, proj, col, over, inset) {
    for (const f of F.faces(ctx)) F.band(ctx, f, cy, h, proj, col, over, inset);
  };
  // a vertical rib (pier, pilaster, mullion, buttress face) on one face
  F.rib = function (ctx, f, t, y0, y1, wid, proj, col, inset) {
    if (y1 <= y0) return;
    F.box(ctx, f, t, (y0 + y1) / 2, wid, y1 - y0, proj, col, inset);
  };
  // a box at the building's four CORNERS, present on both meeting faces so the
  // corner reads solid (a quoin, a buttress, a corner pier).
  F.corners = function (ctx, cy, h, len, proj, col) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      ctx.dbox(sx * (ctx.w / 2 - len / 2 + proj / 2), cy, sz * (ctx.d / 2 + proj / 2), len, h, proj, col);
      ctx.dbox(sx * (ctx.w / 2 + proj / 2), cy, sz * (ctx.d / 2 - len / 2 + proj / 2), proj, h, len, col);
    }
  };

  /* ---- SLANTED STONE (a host with ctx.loft; any other gets the straight boxes it always had) ----
     plate   a convex polygon [[t, y], ..] of face f, `proj` proud of the wall
     mould   a course whose face leans from p0 at y0 to p1 at y1, mitred at the corners: a cyma, a cavetto, a wash
     taper   a block w0 x d0 at y0 drawn in to w1 x d1 at y1, about (x, z): a spire, a hipped roof, a pinnacle */
  const put = function (f, t, y, o) { const n = f.out * (f.halfN + o); return f.horiz ? [t, y, n] : [n, y, t]; };
  F.plate = function (ctx, f, pts, proj, col, inset, what) {
    if (!ctx.loft || !(proj > 0)) return false;
    const i = inset || 0;
    ctx.loft(pts.map((p) => put(f, p[0], p[1], i)), pts.map((p) => put(f, p[0], p[1], i + proj)), col, what);
    return true;
  };
  F.mould = function (ctx, f, y0, y1, p0, p1, col, inset, over) {
    const i = inset || 0, S = f.span / 2 + i;
    if (!ctx.loft) { F.band(ctx, f, (y0 + y1) / 2, y1 - y0, Math.max(p0, p1), col, over != null ? over : 2 * Math.max(p0, p1), i); return; }
    const loop = function (y, p) { return [put(f, -S - p, y, i + p), put(f, S + p, y, i + p), put(f, S, y, i), put(f, -S, y, i)]; };
    ctx.loft(loop(y0, p0), loop(y1, p1), col, { base: true });
  };
  F.taper = function (ctx, x, z, y0, w0, d0, y1, w1, d1, col, kind) {
    if (!ctx.loft) return false;
    const loop = function (y, w, d) { return [[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]]; };
    ctx.loft(loop(y0, w0, d0), loop(y1, w1, d1), col, { kind: kind, base: true });
    return true;
  };
  // a run of points over an opening `wid` wide, from one springing to the other, `rise` high
  F.curve = function (kind, wid, rise, n) {
    const out = [], hw = wid / 2;
    if (kind === "pointed") {
      // lower than half its width it is a Tudor arch: quick shoulders, nearly straight to the point
      if (rise < hw * 1.02) {
        const h = Math.ceil(n / 2);
        for (let i = 0; i <= h; i++) { const u = i / h, v = 1 - u; out.push([-hw * v * v - 1.68 * hw * u * v, 1.72 * rise * u * v + rise * u * u]); }
        for (let i = h - 1; i >= 0; i--) out.push([-out[i][0], out[i][1]]);
        return out;
      }
      // two arcs struck from the springing line, each centre c beyond the middle
      const c = (rise * rise - hw * hw) / (2 * hw), R = hw + c, a = Math.atan2(rise, c), h = Math.ceil(n / 2);
      for (let i = 0; i <= h; i++) { const q = a * i / h; out.push([c - R * Math.cos(q), R * Math.sin(q)]); }
      for (let i = h - 1; i >= 0; i--) out.push([-out[i][0], out[i][1]]);
      return out;
    }
    if (kind === "horseshoe") { for (let i = 0; i <= n; i++) { const q = Math.PI * (1.12 - 1.24 * i / n); out.push([hw * 1.04 * Math.cos(q), rise * 0.36 + rise * 0.64 * Math.sin(q)]); } return out; }
    if (kind === "segmental") {
      const R = (hw * hw + rise * rise) / (2 * rise), a = Math.asin(Math.min(1, hw / R));
      for (let i = 0; i <= n; i++) { const q = -a + 2 * a * i / n; out.push([R * Math.sin(q), R * Math.cos(q) - R + rise]); }
      return out;
    }
    for (let i = 0; i <= n; i++) { const q = Math.PI * (1 - i / n); out.push([hw * Math.cos(q), rise * Math.sin(q)]); }
    return out;
  };
  // the stones of an arch, `thick` deep, over that curve; and what fills it
  F.voussoirs = function (ctx, f, t, y, wid, rise, thick, proj, col, kind, inset, count) {
    if (!ctx.loft) return false;
    const lite = ctx.lite, n = count || (kind === "pointed" ? (lite ? 4 : 14) : lite ? 5 : 15);
    const a = F.curve(kind, wid, rise, n), b = F.curve(kind, wid + 2 * thick, rise + thick, n), at = (p) => [t + p[0], y + p[1]];
    for (let i = 0; i < a.length - 1; i++) F.plate(ctx, f, [at(a[i]), at(a[i + 1]), at(b[i + 1]), at(b[i])], proj, i % 2 ? col : F.shade(col, 0.95), inset, { kind: "render", sides: 2 });
    return true;
  };
  F.lunette = function (ctx, f, t, y, wid, rise, proj, col, kind, inset) {
    return F.plate(ctx, f, F.curve(kind, wid, rise, ctx.lite ? 6 : 12).map((p) => [t + p[0], y + p[1]]), proj, col, inset, { sides: 0 });
  };
  /* WHERE A PORTAL MEETS THE WINDOWS BESIDE IT: `edge` its outer jamb, `lines` the face's piers, pw wide. A cheek of plain wall
     keeps the glass a forearm off it, and closes what is left before the next pier where that is no window any more. */
  F.cheeks = function (ctx, f, lines, pw, edge, top, proj, col) {
    for (const sg of [-1, 1]) {
      let next = f.span / 2;
      for (const t of lines) if (sg * t > edge && sg * t - pw / 2 < next) next = sg * t - pw / 2;
      const w = next - edge < 1.5 ? next - edge : 0.4;
      if (w > 0.05) F.rib(ctx, f, sg * (edge + w / 2), 0, top, w, proj, col);
    }
  };
  // the wall over an arch: from its curve up to `top`, and out to `half` either side
  F.spandrel = function (ctx, f, t, y, wid, rise, top, half, proj, col, kind, inset, count) {
    if (!ctx.loft) return false;
    const c = F.curve(kind, wid, rise, count || (ctx.lite ? 6 : 16)), i = inset || 0;
    for (let k = 0; k < c.length - 1; k++) F.plate(ctx, f, [[t + c[k][0], y + c[k][1]], [t + c[k + 1][0], y + c[k + 1][1]], [t + c[k + 1][0], top], [t + c[k][0], top]], proj, col, i, { sides: 2, kind: "render" });
    if (half - wid / 2 > 0.02) for (const sg of [-1, 1]) F.box(ctx, f, t + sg * (half + wid / 2) / 2, (y + top) / 2, half - wid / 2, top - y, proj, col, i);
    return true;
  };
  // THE OPAQUE BAND OF A CURTAIN WALL at a floor: a sheet held back between two transom caps, a dark gasket along each
  F.sheetBand = function (ctx, f, y0, y1, col, cap) {
    if (!(y1 - y0 > 0.05)) return;
    F.band(ctx, f, (y0 + y1) / 2, y1 - y0, 0.05, col, 0.05);
    if (ctx.lite || ctx.grid || y1 - y0 < 0.4) return;
    for (const s of [-1, 1]) {
      const y = s < 0 ? y0 + 0.03 : y1 - 0.03;
      F.band(ctx, f, y, 0.06, 0.088, cap, 0.088);
      F.band(ctx, f, y - s * 0.042, 0.024, 0.058, 0x0d0e10, 0.058);
    }
  };
  /* What a colour of this front is faced with, where it is neither the field nor the trim (buildings.js surfacesOf): a granite
     podium under a steel tower. word: brick ashlar concrete stone metal render. Gives the colour back. */
  F.faced = function (ctx, col, word) { (ctx.__faced || (ctx.__faced = {}))[col] = word; return col; };
  // a round: a disc, or with `thick` the ring of stones about it
  F.round = function (ctx, f, t, y, R, thick, proj, col, inset) {
    if (!ctx.loft) return false;
    const n = ctx.lite ? 8 : 16, at = function (i, r) { const q = Math.PI * 2 * i / n; return [t + r * Math.cos(q), y + r * Math.sin(q)]; };
    if (!thick) { const P = []; for (let i = 0; i < n; i++) P.push(at(i, R)); return F.plate(ctx, f, P, proj, col, inset, { kind: "render", sides: 0 }); }
    for (let i = 0; i < n; i++) F.plate(ctx, f, [at(i, R), at(i + 1, R), at(i + 1, R + thick), at(i, R + thick)], proj, i % 2 ? col : F.shade(col, 0.95), inset, { kind: "render", sides: 2 });
    return true;
  };
  // the sloped top of a buttress stage: p0 out at y0, drawn in to p1 at y1
  F.weather = function (ctx, f, t, y0, y1, wid, p0, p1, col) {
    if (!ctx.loft) { F.box(ctx, f, t, (y0 + y1) / 2, wid, y1 - y0, (p0 + p1) / 2, col); return; }
    const loop = function (y, p) { return [put(f, t - wid / 2, y, 0), put(f, t + wid / 2, y, 0), put(f, t + wid / 2, y, p), put(f, t - wid / 2, y, p)]; };
    ctx.loft(loop(y0, p0), loop(y1, p1), col, { base: true });
  };
  // a gable over a door or a buttress: the triangle, its two raking copings (`lap` proud of it), and what stands on its point
  F.gable = function (ctx, f, t, y, wid, h, proj, col, cope, finial, lap) {
    if (!ctx.loft) return false;
    const w = wid / 2, L = Math.hypot(w, h), c = Math.min(0.2, L * 0.12), ex = c * L / h, ey = c * L / w;
    F.plate(ctx, f, [[t - w, y], [t + w, y], [t, y + h]], proj, col);
    for (const s of [-1, 1]) F.plate(ctx, f, [[t + s * w, y], [t + s * (w + ex), y], [t, y + h + ey], [t, y + h]], proj + (lap || 0.08), cope);
    // (its feet: a block under each end of the coping, or the two hung out over the wall like loose rafters)
    for (const s of [-1, 1]) F.box(ctx, f, t + s * (w - 0.02 + ex / 2), y - 0.11, ex + 0.26, 0.26, proj + (lap || 0.08) + 0.03, cope);
    if (finial) F.spike(ctx, f, t, y + h + ey - 0.05, 0.16, finial, proj + (lap || 0.08) - 0.02, cope);
    return true;
  };
  // a pinnacle on face f: a square die, and a point over it
  F.spike = function (ctx, f, t, y, wid, h, proj, col) {
    if (!ctx.loft) return false;
    const m = proj - wid / 2, q = put(f, t, 0, m);
    return F.taper(ctx, q[0], q[2], y, wid, wid, y + h, wid * 0.12, wid * 0.12, col);
  };

  // ---- bays ---------------------------------------------------
  // Divide a face into N bays and hand back the CENTRE of each. This is how a
  // facade gets its rhythm from the building instead of from a constant.
  // `margin` keeps the end bays off the corners.
  F.bays = function (f, n, margin) {
    const m = margin == null ? 0.9 : margin;
    const usable = f.span - m * 2;
    const out = [];
    if (usable <= 0 || n < 1) return out;
    const step = usable / n;
    for (let i = 0; i < n; i++) out.push({ t: -usable / 2 + (i + 0.5) * step, w: step, i: i });
    return out;
  };
  // …and the LINES between bays (where piers go), including the two ends.
  F.bayLines = function (f, n, margin) {
    const m = margin == null ? 0.9 : margin;
    const usable = f.span - m * 2;
    const out = [];
    if (usable <= 0 || n < 1) return out;
    const step = usable / n;
    for (let i = 0; i <= n; i++) out.push(-usable / 2 + i * step);
    return out;
  };
  // A sane bay count for a face: about one bay per `per` metres, clamped.
  F.bayCount = function (f, per, lo, hi) {
    return Math.max(lo || 2, Math.min(hi || 9, Math.round(f.span / (per || 3.4))));
  };

  // ---- compound shapes ----------------------------------------
  // A STEPPED ARCH over an opening — the honest way to draw a curve out of
  // axis-aligned merged boxes. `kind`: "round" | "pointed" | "horseshoe" |
  // "segmental". Reads as an arch at any gameplay distance and costs nothing.
  F.arch = function (ctx, f, t, y, wid, rise, thick, proj, col, kind) {
    if (ctx.loft) {
      F.voussoirs(ctx, f, t, y, wid, rise, thick, proj, col, kind || "round");
      F.lunette(ctx, f, t, y, wid, rise, proj * 0.55, F.shade(col, 0.88), kind || "round");
      for (const sg of [-1, 1]) F.box(ctx, f, t + sg * (wid / 2 + thick * 0.5), y - 0.08, thick * 1.6, 0.16, proj + 0.03, col);
      return;
    }
    const steps = 5;
    for (let i = 0; i < steps; i++) {
      const u = (i + 0.5) / steps;                 // 0..1 up the rise
      let frac;                                    // half-width at this course
      if (kind === "pointed") frac = 1 - u;                       // straight taper to a point
      else if (kind === "horseshoe") frac = Math.cos(Math.asin(Math.min(1, u * 0.86)) ) * 1.06;
      else if (kind === "segmental") frac = Math.sqrt(Math.max(0, 1 - u * u * 0.55));
      else frac = Math.sqrt(Math.max(0, 1 - u * u));              // round
      const lw = Math.max(0.12, wid * frac);
      F.box(ctx, f, t, y + u * rise, lw + thick * 2, rise / steps + 0.02, proj, col);
    }
    // the springing impost each side, which is what tells you it is an arch
    for (const sg of [-1, 1]) F.box(ctx, f, t + sg * (wid / 2 + thick * 0.5), y - 0.08, thick * 1.6, 0.16, proj + 0.03, col);
  };
  // A STEPPED PYRAMID / ziggurat — spires, setback crowns, tiled roofs.
  // Returns the height reached, so the caller can stand a finial on it.
  F.ziggurat = function (ctx, cx, cz, y, wid, dep, h, steps, col, taper, shadeStep, kind) {
    const k = Math.pow(taper || 0.74, steps);
    if (F.taper(ctx, cx, cz, y, wid, dep, y + h, wid * k, dep * k, col, kind || "metal")) return y + h;
    let sy = y, sw = wid, sd = dep;
    const sh = h / steps;
    for (let i = 0; i < steps; i++) {
      ctx.dbox(cx, sy + sh / 2, cz, sw, sh, sd, shadeStep ? F.shade(col, 1 - i * shadeStep) : col);
      sy += sh; sw *= (taper || 0.74); sd *= (taper || 0.74);
    }
    return sy;
  };
  // A PARAPET the facade owns: a wall standing on the roof edge, with a coping
  // cap. Every good facade terminates deliberately instead of just stopping.
  F.parapet = function (ctx, h, thick, wall, cap) {
    const y = ctx.rTop;
    for (const f of F.faces(ctx)) {
      F.box(ctx, f, 0, y + h / 2, f.span + 0.24, h, thick, wall, -thick * 0.5);
      F.box(ctx, f, 0, y + h + 0.07, f.span + 0.4, 0.14, thick + 0.22, cap, -thick * 0.5);
    }
  };
  // MERLONS / crenellation / a run of small blocks along a face top.
  F.merlons = function (ctx, f, cy, n, wid, h, proj, col) {
    const step = f.span / n;
    for (let i = 0; i <= n; i++) F.box(ctx, f, -f.span / 2 + i * step, cy, wid, h, proj, col);
  };

  // ---- the entrance -------------------------------------------
  // Where the door actually is, in face-tangent terms, and how much room the
  // facade must leave clear. Every facade needs this and nobody should be
  // guessing it: buildings.js puts the door at the CENTRE of ctx.doorSide, and
  // a drive-in bay needs far more room than a person does.
  F.entrance = function (ctx) {
    const f = F.face(ctx, ctx.doorSide);
    const driveIn = !!(ctx.showroom || ctx.garageGround);
    return { f: f, t: 0,
      gap: driveIn ? 6.4 : 2.8,          // keep ornament off this tangent band
      // nothing hangs below this height. A showroom's bay is a ground-storey
      // hole (FH - 0.9 tall) the storefront keep-clear already guards, so a
      // grammar may run its canopy and fascia straight over it from the floor
      // line up; the flagship's double-height hangar keeps the deep head.
      head: driveIn ? (ctx.showroom && !ctx.garageGround ? ctx.FH - 0.2 : ctx.FH + 0.9) : 3.6,
      driveIn: driveIn };
  };
  // true when tangent `t` on face `f` would foul the doorway
  F.clearsDoor = function (ctx, f, t, wid) {
    if (f.s !== ctx.doorSide) return true;
    const e = F.entrance(ctx);
    return Math.abs(t) > (e.gap + (wid || 0)) / 2;
  };

  // ---- THE DOOR -----------------------------------------------
  /* OWNER: "they don't have holes cut out for doors — you just added a white
     doorframe on all, dumb af. It should be building colour and it should cut
     a hole for the actual real door we have coded already that has code to
     open and lock already built."

     Both halves of that are right, and the second one is the important one.

     buildings.js hangs a REAL door at the centre of ctx.doorSide: a hinged
     leaf on a pivot with a vision pane and a push bar, a collider that fills
     the closed gap, and the open/lock logic already written against it. The
     job of a facade is to leave that door showing — not to draw a picture of
     a door over it, and certainly not to clad straight over it.

     What was here before did exactly the wrong thing: it added a bright
     doorcase in a colour nobody asked for and left the cladding covering the
     opening. The claim in its comment — that merged axis-aligned boxes cannot
     have holes cut in them — was also wrong, and stone.js has disproved it
     since the day it was written: you cut a hole by emitting the band in
     SEGMENTS either side of the opening. carveDoorway() below does that
     automatically for every box a facade lays across the entrance, so the
     hole is real on all 31 grammars without any of them being edited.

     What is left here is a REVEAL, not a frame: a jamb return each side and a
     head band above, in the host's own wall colour a couple of shades down,
     so the opening reads as a hole in this building's wall rather than as a
     white sticker on it.                                                    */
  F.door = function (ctx, opts) {
    opts = opts || {};
    if (ctx.__kitDoor) return;                 // one door per building
    ctx.__kitDoor = true;
    const e = F.entrance(ctx);
    if (e.driveIn) return;                     // a vehicle bay is its own opening
    const f = e.f;
    const W = opts.width || ctx.doorW || F.DOOR_W;
    const rawH = opts.height || ctx.doorH || F.DOOR_H;
    // On a shopfront carrying signAwning (y = 2.56..3.38), never let the door
    // reveal header spear through the storefront fascia or awning rail.
    const isShop = !!(ctx.retail || ctx.storefront || ctx.showroom);
    const H = isShop ? Math.min(rawH, 2.26) : rawH;
    const P = isShop ? Math.min(opts.proj || 0.22, 0.20) : (opts.proj || 0.30);
    // The reveal is the wall's own colour, darkened — the shading of a return
    // face turned away from the sun. Never a contrast trim: this is the wall
    // going round a corner into a hole, and that is what it should look like.
    const base = opts.wall != null ? opts.wall : ctx.color;
    const jamb = opts.jamb != null ? opts.jamb : F.shade(base, 0.86);
    const soffit = opts.soffit != null ? opts.soffit : F.shade(base, 0.62);

    for (const sg of [-1, 1]) {
      F.rib(ctx, f, sg * (W / 2 + 0.11), 0, H + 0.04, 0.22, P, jamb, -0.02);
    }
    F.box(ctx, f, 0, H + 0.13, W + 0.44, 0.22, P, jamb, -0.02);
    F.box(ctx, f, 0, H + 0.02, W + 0.06, 0.14, P * 0.55, soffit, -0.01);
    // a threshold you can see you are meant to walk over, flush enough that
    // nothing in physics has to know about it
    F.box(ctx, f, 0, 0.05, W + 0.30, 0.10, Math.min(P + 0.16, 0.6), jamb, -0.02);   // a sill, not a jetty
  };

  // The shell's real doorway, so a facade and the carve agree on where the
  // hole is: buildings.js DOORW / DOORH, plus the margin a reveal needs.
  F.DOOR_W = 1.6;
  F.DOOR_H = 2.25;

  // ---- the roof -----------------------------------------------
  // Where a crown may stand without fouling rooftop gameplay. buildings.js
  // keeps roof loot, helipads and the elevator headhouse near the slab centre,
  // so a crown gets the centre and a keep-out radius is the caller's problem.
  F.roof = function (ctx) {
    return { cx: ctx.slabCx, cz: ctx.slabCz, w: ctx.slabW, d: ctx.slabD,
      y: ctx.rTop + ctx.pp, base: Math.min(ctx.slabW, ctx.slabD) };
  };

  /* ============================================================
     2b. THE REAL-PROPORTION VOCABULARY (2026-10 facade rewrite)
     ============================================================
     The first generation of grammars drew a building as BANDS: a glass strip
     the full width of a face, piers laid over it, the host left to find
     "windows" in whatever gaps the bands left. That is why so many towers
     read as striped boxes with a white sash frame in a 6 m wide hole: the
     grammar never said where a window WAS or how big it was.

     These helpers let a grammar say it, in the units real buildings are
     drawn in (the numbers come from the references written up per grammar):

       F.storey(ctx, k)        the floor line, sill and head of storey k
       F.cladAround(...)       the wall skin of one band of a face, laid as
                               the pieces AROUND a list of openings — every
                               opening is then found by the host exactly as
                               drawn, and gets a real framed window in it
       F.surround(...)         an architrave round one opening: jambs, a
                               head (flat, keystone, hood, cornice, pediment,
                               segmental, lancet), a sill with real projection
       F.cornice(...)          a profiled cornice: frieze, bed moulding,
                               dentils or modillions, corona, cymatium; every
                               layer a ring so the four faces mitre
       F.storefront(...)       the 1880-1930 commercial front: end piers,
                               bulkhead, display glass, transom, signband and
                               storefront cornice, optional awning
       F.windowFrame(ctx, hex) the frame colour the host's windows take

     Every helper is pure coordinate math over ctx + emitters, like the rest
     of F. A host that hands in a bay grid (the metros, ctx.grid) paints its
     own wall and windows, so F.cladAround lays nothing there: the relief
     (piers, sills, cornices) still lands on the host's bays. */

  // The frame colour of the real windows the host builds in this grammar's
  // openings (buildings.js reads ctx.__winFrame; a host without it keeps its
  // own pick). Bronze on a Seagram, black steel on a deco tower, white on a
  // brick loft — part of the style, so the author says it.
  F.windowFrame = function (ctx, hex) { ctx.__winFrame = hex >>> 0; return hex; };

  // WHERE THE TRADE'S NAME GOES. A grammar that builds its own sign panel (a
  // dealer's brand wall, a garage's painted parapet band) says where it is:
  // face f, centre height cy, panel h x w, its face `proj` proud of the wall.
  // buildings.js records it as b.kitSign and the shop front paints the name
  // there (signAwning) instead of on the generic fascia.
  F.signPanel = function (ctx, f, cy, h, w, proj) {
    ctx.__sign = { s: f.s, y: cy, h: h, w: w, proj: proj };
  };

  // The window band of storey k as the HOST will cut it. buildings.js finds
  // openings between 0.55 m and FH - 0.45 m above each floor line and clamps
  // them 0.3 m in from the slabs; asking for more is asking for a hole the
  // host will not make. `sill` / `head` are fractions you may override.
  F.storey = function (ctx, k, sill, head) {
    const FH = ctx.FH, y = k * FH;
    const s = sill != null ? sill : Math.min(0.95, FH * 0.29);
    const h = head != null ? head : FH - 0.48;
    return { y: y, top: y + FH, sill: y + Math.max(0.56, Math.min(s, FH - 1.2)),
      head: y + Math.min(FH - 0.46, Math.max(h, 1.4)) };
  };

  // Openings along a face: `n` windows of width `ww` centred in bays, as
  // [{t0, t1, t}] in face tangent terms. Skips any that foul the doorway
  // when `k === 0` on the door face.
  F.openRow = function (ctx, f, n, ww, margin, k) {
    const out = [];
    for (const b of F.bays(f, n, margin)) {
      const w = Math.min(ww, b.w - 0.3);
      if (w < 0.5) continue;
      if (k === 0 && !F.clearsDoor(ctx, f, b.t, w + 0.6)) continue;
      out.push({ t: b.t, t0: b.t - w / 2, t1: b.t + w / 2, w: w });
    }
    return out;
  };

  /* THE WALL SKIN AROUND ITS OPENINGS. Lays face f's cladding from y0 to y1
     as solid rectangles around `holes` ([{t0, t1, y0, y1}], face tangent
     terms), `proj` proud of the wall, extended `over` past each corner so the
     faces meet. This is the move that makes a window exactly the size the
     grammar drew: the host's scan finds the clear rectangle and builds a
     framed, glazed opening in it, with the skin's thickness as extra reveal
     depth. A skin thicker than ~0.25 m IS a deep-set window (brutalism).
     o: { over, inset, minW } */
  function rectsAround(a0, a1, y0, y1, hs) {
    const FO = CBZ.facadeOpenings;
    if (FO && FO.solidRects) return FO.solidRects(a0, a1, y0, y1, hs, 0.003);
    return [[a0, a1, y0, y1]];
  }
  F.cladAround = function (ctx, f, y0, y1, holes, proj, col, o) {
    o = o || {};
    if (ctx.grid && !o.always) return;            // the host paints its own wall
    if (!(y1 - y0 > 0.02) || !(proj > 0)) return;
    const over = o.over == null ? proj : o.over;      // = proj: the corner closes
    const a0 = -f.span / 2 - over, a1 = f.span / 2 + over;
    const hs = [];
    for (const h of holes || []) hs.push({ a0: h.t0, a1: h.t1, y0: h.y0, y1: h.y1 });
    for (const r of rectsAround(a0, a1, y0, y1, hs)) {
      if (r[1] - r[0] < (o.minW || 0.02) || r[3] - r[2] < 0.02) continue;
      F.box(ctx, f, (r[0] + r[1]) / 2, (r[2] + r[3]) / 2, r[1] - r[0], r[3] - r[2], proj, col, o.inset || 0);
    }
  };

  /* AN ARCHITRAVE ROUND ONE OPENING (t0..t1 x y0..y1 on face f). Nothing it
     lays crosses the opening itself, so the host's window stays clear.
       o.w      casing width (0.12-0.25 m)         o.proj  casing projection
       o.col    casing colour                     o.jambs false: no side casings
       o.sill   { h, proj, over, col } | false    a sill under the opening
       o.head   "flat" | "key" | "hood" | "cornice" | "pediment" | "seg" |
                "lancet" | "round" | "none"
       o.headH  head height                        o.headCol, o.keyCol
       o.ears   true: the casing steps out at the head (a Greek ear) */
  F.surround = function (ctx, f, t0, t1, y0, y1, o) {
    o = o || {};
    const W = t1 - t0, tc = (t0 + t1) / 2;
    if (!(W > 0.2) || !(y1 - y0 > 0.2)) return;
    const cw = o.w != null ? o.w : 0.16, cp = o.proj != null ? o.proj : 0.08;
    const col = o.col, hc = o.headCol != null ? o.headCol : col;
    // o.inset: stand the whole surround on a skin this thick (a cladding
    // laid with F.cladAround), so its projections are measured from the skin
    const ins = o.inset || 0;
    const bx = function (t, cy, len, h, p, c) { F.box(ctx, f, t, cy, len, h, p, c, ins); };
    if (o.jambs !== false && cw > 0.01) {
      for (const sg of [-1, 1]) F.rib(ctx, f, tc + sg * (W / 2 + cw / 2), y0, y1, cw, cp, col, ins);
    }
    const head = o.head || "flat";
    const hh = o.headH != null ? o.headH : Math.max(0.16, cw * 1.2);
    const span = W + cw * 2 + (o.ears ? 0.16 : 0);
    if (head === "flat") {
      bx(tc, y1 + hh / 2, span, hh, cp, hc);
    } else if (head === "key") {
      bx(tc, y1 + hh / 2, span, hh, cp, hc);
      bx(tc, y1 + hh * 0.55, Math.min(0.34, W * 0.2), hh * 1.5, cp + 0.04, o.keyCol != null ? o.keyCol : hc);
    } else if (head === "hood" || head === "cornice") {
      // a frieze then a projecting shelf: the hood mould / window cornice
      bx(tc, y1 + hh * 0.4, span, hh * 0.8, cp, hc);
      bx(tc, y1 + hh * 0.8 + 0.05, span + 0.16, 0.1, cp + (head === "cornice" ? 0.12 : 0.07), o.shelfCol != null ? o.shelfCol : hc);
    } else if (head === "pediment") {
      bx(tc, y1 + hh * 0.4, span, hh * 0.8, cp, hc);
      const rise = Math.min(0.55, W * 0.28), yb = y1 + hh * 0.8;
      if (ctx.loft) {                              // the shelf, the tympanum set back, two raking mouldings
        bx(tc, yb + 0.045, span + 0.2, 0.09, cp + 0.09, hc);
        F.gable(ctx, f, tc, yb + 0.09, span + 0.06, rise * 0.86, cp + 0.012, F.shade(hc, 0.9), hc, 0, 0.075);
      } else for (let i = 0; i < 4; i++) {         // (a host with boxes only: four courses, each narrower)
        const u = (i + 0.5) / 4;
        bx(tc, y1 + hh * 0.8 + u * rise, (span + 0.16) * (1 - u * 0.9), rise / 4 + 0.01, cp + 0.06, hc);
      }
    } else if (head === "seg" || head === "round" || head === "lancet") {
      const rise = o.rise != null ? o.rise : (head === "seg" ? Math.min(0.3, W * 0.18) : W * (head === "lancet" ? 0.75 : 0.5));
      F.arch(ctx, f, tc, y1, W, rise, cw, cp + ins, hc, head === "lancet" ? "pointed" : head === "round" ? "round" : "segmental");
      if (o.keyCol != null) bx(tc, y1 + rise * 0.82, 0.2, Math.max(0.2, rise * 0.45), cp + 0.04, o.keyCol);
    }
    if (o.sill !== false) {
      const s = o.sill || {};
      const sh = s.h != null ? s.h : 0.1, sp = s.proj != null ? s.proj : cp + 0.06;
      const so = s.over != null ? s.over : cw + 0.06;
      bx(tc, y0 - sh / 2, W + so * 2, sh, sp, s.col != null ? s.col : col);
    }
  };

  /* A PROFILED CORNICE at height y (the bottom of the frieze), on every
     face. The real cornice of a 1900 block projects 0.6-1.2 m and is 0.9-1.8 m
     tall; the profile, bottom to top, is frieze (flush-ish), bed moulding,
     dentils or modillions, the corona (the deep plain face that casts the
     shadow line), and a cymatium lip. Each layer is a ring, so corners mitre.
       o.h      total height       o.proj   corona projection
       o.col    main colour        o.dark   soffit / shadow colour
       o.lip    cymatium colour    o.teeth  "dentil" | "modillion" | "corbel" | null
       o.frieze frieze height (0 = none)
       o.faces  restrict to these face indices
     Returns the height of the top of the cornice. */
  F.cornice = function (ctx, y, o) {
    o = o || {};
    const H = o.h != null ? o.h : 0.9, P = o.proj != null ? o.proj : 0.6;
    const col = o.col != null ? o.col : ctx.TRIM, dark = o.dark != null ? o.dark : F.shade(col, 0.7);
    const lip = o.lip != null ? o.lip : F.shade(col, 1.06);
    const fr = o.frieze != null ? o.frieze : H * 0.35;
    const faces = o.faces ? o.faces.map((s) => F.face(ctx, s)) : F.faces(ctx);
    const rest = H - fr;
    let yy = y;
    const ins = o.inset || 0;       // on a skin this thick
    const lay = function (cy, h, p, c, over) { for (const f of faces) F.band(ctx, f, cy, h, p, c, over, ins); };
    if (fr > 0.02) { lay(yy + fr / 2, fr, o.friezeProj != null ? o.friezeProj : Math.max(0.04, P * 0.08), o.friezeCol != null ? o.friezeCol : col, 0.1); yy += fr; }
    // bed moulding
    const bed = rest * 0.16;
    const lean = function (y0, y1, p0, p1, c, over) { for (const f of faces) F.mould(ctx, f, y0, y1, p0, p1, c, ins, over); };
    lean(yy, yy + bed, P * 0.14, P * 0.30, col, 0.2); yy += bed;
    // the teeth
    const th = rest * 0.26;
    if (o.teeth) {
      for (const f of faces) {
        const pitch = o.teeth === "dentil" ? Math.max(0.18, th * 1.6) : Math.max(0.45, P * 0.9);
        const n = Math.max(4, Math.round(f.span / pitch));
        const tw = (f.span / n) * (o.teeth === "dentil" ? 0.5 : 0.32);
        F.merlons(ctx, f, yy + th / 2, n, tw, th, P * (o.teeth === "dentil" ? 0.42 : 0.82) + ins, o.teeth === "dentil" ? col : lip);
      }
      // the dark soffit band behind the teeth: the shadow they stand in
      lay(yy + th / 2, th, P * 0.30, dark, 0.2);
    } else lay(yy + th / 2, th, P * 0.45, dark, 0.2);
    yy += th;
    // corona
    const cor = rest * 0.40;
    lay(yy + 0.03, 0.06, P * 0.98, dark, 0.3 + P);      // the drip under it, darker
    lay(yy + cor / 2, cor, P, col, 0.3 + P); yy += cor;
    // cymatium
    const cym = rest - bed - th - cor;
    lean(yy, yy + cym, P * 0.86, P * 1.04, lip, 0.32 + P); yy += cym;
    return yy;
  };

  /* THE COMMERCIAL STOREFRONT (1880-1930), on face f, ground storey.
     From the preservation guides (Washington DAHP "Anatomy of a Main Street
     Building", NPS Brief 11, Salt Lake City / Roanoke storefront guides): a
     bulkhead 0.3-0.6 m, display glass above it to 2.4-3 m, a transom band
     0.3-0.9 m over that, a signband (fascia) 0.6-0.9 m on the beam, and a
     storefront cornice capping it, all framed by masonry end piers. The
     ground storey of these buildings ran 4.3-5.5 m; ours is ctx.FH, so the
     signband rides up over the floor line the way real ones lap the
     second-floor beam, and the second storey's sills start over it.

     o: { pierW, pierCol, frame (the iron / timber of the front), bulk (its
          panel colour), glass (a declared F.glass colour), sign (fascia
          colour), cornCol, bays (display bays across the front), awning
          (colour | null), proj (depth of the front assembly), signH }
     Returns { top } — the height above which the upper wall may start. */
  F.storefront = function (ctx, f, o) {
    o = o || {};
    const FH = ctx.FH;
    const pierW = o.pierW != null ? o.pierW : Math.max(0.5, Math.min(1.0, f.span * 0.06));
    const P = o.proj != null ? o.proj : 0.14;
    const frame = o.frame != null ? o.frame : 0x2e2f30;
    const bulkC = o.bulk != null ? o.bulk : F.shade(frame, 1.25);
    const pierC = o.pierCol != null ? o.pierCol : ctx.color;
    const signC = o.sign != null ? o.sign : F.shade(frame, 1.1);
    const cornC = o.cornCol != null ? o.cornCol : pierC;
    const BULK = Math.min(0.58, FH * 0.17);
    const HEAD = FH - 0.46;                        // the host's top of opening
    const signH = o.signH != null ? o.signH : Math.min(0.85, Math.max(0.55, FH * 0.22));
    const sign0 = HEAD;                            // fascia starts at the window head
    const sign1 = Math.max(FH + 0.25, sign0 + signH);
    const inner = f.span / 2 - pierW;
    // the host glazes this storey as a shop front, not as the upper sashes
    F.windowStyle(ctx, f.s, 0, o.style || "storefront");
    // END PIERS: full storefront height, the masonry coming down to grade
    for (const sg of [-1, 1]) F.rib(ctx, f, sg * (inner + pierW / 2), 0, sign1 + 0.3, pierW + 0.02, P + 0.06, pierC);
    // THE RUNS of display glass: the whole front, or the two halves either
    // side of the entrance (the host keeps DOORHALF clear for the door, its
    // lantern and its number: a narrow pier stands there)
    const door = f.s === ctx.doorSide && !ctx.noDoor;
    const dh = (ctx.doorW || F.DOOR_W) / 2 + 0.75;
    const runs = door ? [[-inner, -dh], [dh, inner]] : [[-inner, inner]];
    if (door) {
      for (const sg of [-1, 1]) {
        const a = (ctx.doorW || F.DOOR_W) / 2 + 0.3;
        if (dh - a > 0.1) F.rib(ctx, f, sg * (a + dh) / 2, 0, HEAD + 0.02, dh - a, P, frame);
      }
    }
    const mw = 0.09;
    for (const r of runs) {
      const len = r[1] - r[0];
      if (len < 0.5) {
        if (len > 0.02) F.rib(ctx, f, (r[0] + r[1]) / 2, 0, HEAD + 0.02, len, P, frame);
        continue;
      }
      const n = Math.max(1, Math.round(len / (o.bayW || 2.4)));
      const step = len / n;
      for (let i = 0; i < n; i++) {
        const tc = r[0] + (i + 0.5) * step;
        // bulkhead: a raised panel in its frame
        F.box(ctx, f, tc, BULK / 2, step, BULK, P, frame);
        if (step > 1.0) F.box(ctx, f, tc, BULK / 2, step - 0.26, BULK - 0.2, P + 0.025, bulkC);
        if (i > 0) F.rib(ctx, f, r[0] + i * step, BULK, HEAD + 0.02, mw, P * 0.8, frame);
      }
    }
    // the head rail and the beam: a frame rail over the whole front, then
    // the fascia board, then the storefront cornice
    F.box(ctx, f, 0, HEAD + 0.05, inner * 2, 0.1, P, frame);
    F.box(ctx, f, 0, (sign0 + 0.1 + sign1) / 2, inner * 2, sign1 - sign0 - 0.1, P * 0.8, signC);
    F.box(ctx, f, 0, sign0 + 0.13, inner * 2 + 0.02, 0.06, P * 0.8 + 0.04, F.shade(signC, 0.75));
    // storefront cornice: a small one (0.25-0.4 m projection)
    F.box(ctx, f, 0, sign1 + 0.06, f.span + 0.06, 0.12, P + 0.12, F.shade(cornC, 0.8));
    F.box(ctx, f, 0, sign1 + 0.18, f.span + 0.14, 0.14, P + 0.28, cornC);
    F.box(ctx, f, 0, sign1 + 0.29, f.span + 0.18, 0.07, P + 0.33, F.shade(cornC, 1.07));
    /* THE AWNINGS: one canvas shed per window bay, not one per half-front.
       It was four stacked boxes per run (a staircase of red slabs 12 m long
       when you looked along the street). Now each bay's canvas is one
       sloped sheet (ctx.beam: a box laid along the slope), hung from a
       wall rail, held by two drop arms, a valance on its front edge. A host
       without ctx.beam (the dry measuring pass) gets a box of the same
       reach, which is all that pass reads. */
    const pt = function (t, y, off) {
      const n = f.out * (f.halfN + off);
      return f.horiz ? [t, y, n] : [n, y, t];
    };
    // a shop's own front (the host keeps this bay clear and hangs its own
    // per-bay awnings there: buildings.js signAwning) takes no second set.
    // The beams below are not cut by the keep-clear pass, so ask first.
    const hostFront = Array.isArray(ctx.keepClear) && ctx.keepClear.some(function (k) {
      const p = pt(0, HEAD - 0.3, 0.6);
      return p[0] > k.x0 && p[0] < k.x1 && p[1] > (k.y0 == null ? -1e9 : k.y0) && p[1] < (k.y1 == null ? 1e9 : k.y1) && p[2] > k.z0 && p[2] < k.z1;
    });
    // A STRIPPED FRONT (spec.stripped: a gang's house, city/buildings.js) is
    // a shop nobody keeps: the canvas is gone with the trade, the boards are up
    if (o.awning != null && !hostFront && !(ctx.dress && ctx.dress.stripped)) {
      const ad = Math.min(1.2, Math.max(0.8, FH * 0.3)), drop = 0.5;
      const ay = HEAD - 0.02, ARM = 0x2b2e33;
      const nx = f.horiz ? 0 : f.out, nz = f.horiz ? f.out : 0;
      for (const r of runs) {
        const len = r[1] - r[0];
        if (len < 1.0) continue;
        const m = Math.max(1, Math.round(len / 4.6)), step = len / m;
        for (let i = 0; i < m; i++) {
          const tc = r[0] + (i + 0.5) * step, alen = step - 0.3;
          const shade = (i % 2) ? o.awning : F.shade(o.awning, 0.94);
          if (ctx.beam) {
            const a = pt(tc, ay, P), b = pt(tc, ay - drop, P + ad);
            ctx.beam(a[0], a[1], a[2], b[0], b[1], b[2], alen, 0.03, nx, nz, shade);
            for (const sg of [-1, 1]) {
              const te = tc + sg * (alen / 2 - 0.2);
              const a2 = pt(te, ay - drop - 0.55, P + 0.02), b2 = pt(te, ay - drop + 0.02, P + ad - 0.03);
              ctx.beam(a2[0], a2[1], a2[2], b2[0], b2[1], b2[2], 0.035, 0.035, f.horiz ? 1 : 0, f.horiz ? 0 : 1, ARM);
              F.box(ctx, f, te, ay - drop - 0.55, 0.1, 0.1, 0.02, ARM, P);           // the arm's wall plate
            }
          } else {
            F.box(ctx, f, tc, ay - drop / 2, alen, drop, ad, shade, P);
          }
          F.box(ctx, f, tc, ay + 0.03, alen + 0.06, 0.06, 0.06, ARM, P);              // the wall rail
          F.box(ctx, f, tc, ay - drop - 0.09, alen, 0.18, 0.03, F.shade(o.awning, 0.8), P + ad - 0.03);
        }
      }
    }
    return { top: sign1 + 0.36, head: HEAD, bulk: BULK, pierW: pierW };
  };

  // WHICH WINDOW a given storey of a given face wears, when it is not the
  // grammar's default (def.window): a shop front on the ground storey, a
  // lobby's tall glazing, a deco tower's steel casements over a stone base.
  // `k` may be "*" for every storey of that face. Read by buildings.js.
  F.windowStyle = function (ctx, s, k, id) {
    (ctx.__winStyle || (ctx.__winStyle = {}))[s + ":" + k] = id;
  };

  CBZ.FACADE_F = F;

  // ============================================================
  //  3. THE SEAM — what buildings.js calls
  // ============================================================
  // Called from makeBuilding's dressing block, BEFORE flushDeco(), so every
  // dbox a facade emits folds into the host's merged trim buckets and then
  // into core/batch.js's city-wide merge. A dressed building costs the same
  // draw calls as a bare one.
  //
  // Returns the resolved facade def (or null), so the host can ask whether
  // this building crowned its own roof.
  // Which style does this caller get? Shared by dressFacade and the early
  // crown question below so the two can never disagree about it.
  function resolve(dress, hash, storeys) {
    if (!on("FACADE_KIT")) return null;
    // `dress: false` is a call site saying "this building already has its
    // grammar, keep the city pick off it". govcomplex.js's civic shells carry
    // buildings_civic.js's own order + crown; before this opt-out existed the
    // city-wide hash pick landed a Tudor manor on the Executive Mansion and a
    // pagoda on its West Wing, on top of the doric order and the dome.
    if (dress === false) return null;
    // No spec, no grammar. The old city-wide pick lived here: a position hash
    // over ALL 31 registered grammars, per building, so a pagoda stood beside
    // a mosque beside an adobe pueblo on one street (owner: "the facades feel
    // random"). Every shell now arrives with an explicit spec: Gang City's
    // lots from buildings.js's STREET_STYLE table, every other caller from
    // CBZ.facadeAutoDress below (called once, in makeBuilding). `hash` and
    // `storeys` stay in the signature for the callers that still pass them.
    void hash; void storeys;
    const spec = dress || null;
    if (!spec || !spec.style) return null;
    const def = REG.get(spec.style);
    return def ? { def: def, spec: spec } : null;
  }

  /* WHICH GRAMMAR IS THIS BUILDING WEARING? Asked LONG AFTER it was built.

     resolve() is the single source of truth for that question, and it was
     private, so anybody downstream who needed the answer had to re-derive it
     — and would get it wrong the moment the candidate pool, the storey filter
     or the hash salt changed here. city/collapse.js needs it (a grammar
     declares what it is MADE OF, which decides whether the building pancakes
     or topples), and it is exactly the kind of question that must never be
     answered twice.

     Same two arguments the host passes: the building's world origin (which is
     what the position hash is over) and its storey count. `dress` is the call
     site's explicit spec when it had one. Returns the style id or null. */
  CBZ.facadePick = function (ox, oz, storeys, dress) {
    const r = resolve(dress === false ? false : (dress || null),
      function (salt) { return CBZ.hash01 ? CBZ.hash01(ox, oz, salt) : 0.42; },
      storeys);
    return r ? r.spec.style : null;
  };

  /* THE AUTOMATIC PICK, MADE COHERENT — for a shell whose caller wrote no
     spec (town prefabs, island annexes, biome landmarks). A neighbourhood is
     one FAMILY of buildings, not a lucky dip per building: the family is
     hashed off a 360 m cell, so a whole street (and a whole mini-town) shares it, and inside the
     family the grammar is fixed by the building's height band and use. The
     exotic grammars (adobe, desert modern, pagoda, mosque, ziggurat, pyramid,
     gothic, machiya, the supertall set) are in no automatic pool any more:
     a call site that wants one names it. `use`: "shop" | "showroom" | "deck" | other. */
  const FAMILIES = [
    { low: "brickhouse", mid: "brick",     tall: "artdeco", shop: "brick" },
    { low: "queenanne",  mid: "victorian", tall: "artdeco", shop: "brick" },
    { low: "manor",      mid: "stone",     tall: "artdeco", shop: "stone" },
    { low: "techhouse",  mid: "brutalist", tall: "intl",    shop: "brick" },
  ];
  CBZ.facadeAutoDress = function (ox, oz, storeys, use) {
    if (!on("FACADE_KIT") || !on("FACADE_KIT_CITY") || !REG.size) return null;
    const CELL = 360;
    const cx = Math.floor(ox / CELL) * CELL, cz = Math.floor(oz / CELL) * CELL;
    const h = CBZ.hash01 ? CBZ.hash01(cx, cz, 0x7ac2) : 0.42;
    const fam = FAMILIES[Math.min(FAMILIES.length - 1, (h * FAMILIES.length) | 0)];
    const st = storeys || 1;
    let id;
    // a one-storey drive-in stays bare here: a fuel depot, a fire house and a
    // car dealer all arrive as "showroom", and only the call site knows which
    // (buildings.js / towngen.js name commercial.js's showroom / garage)
    if (use === "showroom" || use === "deck") id = st >= 2 ? fam.shop : null;
    // a one- or two-storey shop is a main street building in every family
    // (facades/mainstreet.js): the loft and the bank front run their own
    // storefront from two storeys up and were a tan box on a one-storey shop
    else if (use === "shop") id = st >= 10 ? fam.tall : (st <= 2 && REG.has("mainstreet")) ? "mainstreet" : fam.shop;
    else id = st >= 10 ? fam.tall : st >= 4 ? fam.mid : fam.low;
    const def = id ? REG.get(id) : null;
    if (!def || st < def.minStoreys || st > def.maxStoreys) return null;
    return { style: id };
  };

  // WILL THIS FACADE TAKE THE ROOF? Asked BEFORE the shell is built, because
  // buildings.js decides its own setback crown and corner finials hundreds of
  // lines before dressFacade() runs. Without this the host grows a spire
  // through a dome, a minaret or a mansard — two crowns on one roof.
  CBZ.facadeCrownsRoof = function (dress, hash, storeys) {
    const r = resolve(dress, hash, storeys);
    return !!(r && r.def.crownsRoof);
  };

  /* ============================================================
     KEEP-CLEAR COLUMNS AND THE CROWN DECK
     ============================================================
     OWNER (Natural Disaster Survival, on a tablet): "the elevator isn't
     getting me to the top of the building ... because of the facade."

     Measured, not guessed (a plain-node run of every grammar at the island's
     tower numbers): the ten skyline grammars build 5 to 45 m of REAL-LOOKING
     volume above ctx.rTop (bundled tubes, a pencil's slim shaft, a ziggurat's
     stages, a neogothic crown, a pyramid cap), and 9 of the 10 stand some of
     it squarely over the middle of the roof. The host's lift ran to rTop and
     stopped there, so you arrived INSIDE the crown: boxes all round your head,
     the building's visible top 20-45 m further up, nothing to stand on.

     Two things fix it at the source, for any host:

       ctx.keepClear  [{x0,x1,z0,z1,y0,y1?}] in building-local metres. Any box
                      a grammar lays through one of these volumes is re-emitted
                      as the pieces AROUND it (the same move as the door carve
                      below), so a lift shaft runs cleanly up through a crown
                      and its walls read as the shaft's walls. A round
                      primitive (dome, cone, column, ball) cannot be split, so
                      one that fouls a column is left out.
       ctx.crown      filled in by dressFacade: every box that stands above
                      rTop - 0.3 after the carve.
     CBZ.facadeLiftTop (below) decides both BEFORE the build: where the lift
     comes out and which volumes the grammar has to leave open for it.     */
  function hitsClear(cols, x0, x1, y0, y1, z0, z1) {
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i], cy1 = c.y1 != null ? c.y1 : Infinity;
      if (x1 > c.x0 + 1e-4 && x0 < c.x1 - 1e-4 && z1 > c.z0 + 1e-4 && z0 < c.z1 - 1e-4 &&
          y1 > c.y0 + 1e-4 && y0 < cy1 - 1e-4) return c;
    }
    return null;
  }
  // AABB minus AABB: up to six pieces (left/right in x, then front/back in z
  // over the middle x span, then below/above in y over the middle xz cell)
  function subtractBox(b, c) {
    const out = [];
    let [x0, x1, y0, y1, z0, z1] = b;
    const cy1 = c.y1 != null ? c.y1 : Infinity;
    if (x0 < c.x0) { out.push([x0, c.x0, y0, y1, z0, z1]); x0 = c.x0; }
    if (x1 > c.x1) { out.push([c.x1, x1, y0, y1, z0, z1]); x1 = c.x1; }
    if (z0 < c.z0) { out.push([x0, x1, y0, y1, z0, c.z0]); z0 = c.z0; }
    if (z1 > c.z1) { out.push([x0, x1, y0, y1, c.z1, z1]); z1 = c.z1; }
    if (y0 < c.y0) out.push([x0, x1, y0, c.y0, z0, z1]);
    if (y1 > cy1) out.push([x0, x1, cy1, y1, z0, z1]);
    return out.filter(function (p) { return p[1] - p[0] > 0.02 && p[3] - p[2] > 0.02 && p[5] - p[4] > 0.02; });
  }
  // shared with hosts that cut openings through their own boxes (the island's
  // glazing pass cuts window holes through the shell and the cladding with it)
  F.subtractBox = subtractBox;

  /* WHERE DOES A LIFT UP THROUGH THIS FACADE COME OUT?
     Asked BEFORE the facade is built, because the answer decides what the
     grammar may lay there. CBZ.facadeCrownProbe dry-runs the grammar against
     recording emitters (a grammar is pure: ctx in, emitter calls out, no rng,
     no scene graph, so running it twice is safe) and returns every piece that
     stands above rTop - 0.3 as [x0,x1,y0,y1,z0,z1] in building-local metres.

     CBZ.facadeLiftTop(ctx, shaft, o) then reads that crown over a lift shaft
     rect {x0,x1,z0,z1}:
       y        the TOP OF THE CROWN'S MASS over the shaft: the highest level
                where at least half of the shaft's own square is inside solid
                crown. A ziggurat keeps every stage and the lift comes out on
                the top one, a pencil at the top of its slim shaft, a pyramid
                where its section is still as wide as the car. No crown over
                the shaft: y is rTop (the host's own roof).
       deck     {x0,x1,z0,z1}: the shaft plus as much of an o.ring-metre
                apron round it as has headroom. The host lays a real deck slab
                here (it may oversail a narrow top stage, the way a sky deck
                does), with a rail.
       keepClear  what to hand dressFacade so the lift can reach y: the shaft
                column hollowed from the roof to the headroom over the top.
       headhouse  something stands over the shaft above that: the host roofs
                the top stop so it has something to stand on.
       roofBuried  true when the crown fills the host roof round the shaft, so
                a lift stop AT rTop would open onto the inside of the crown. */
  // a slanted stone as the boxes the kit reckons with: one, or four up a spire
  function loftBoxes(a, b) {
    const N = Math.abs(b[0][1] - a[0][1]) > 0.5 ? 4 : 1, out = [];
    for (let k = 0; k < N; k++) {
      const q = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
      for (let i = 0; i < a.length; i++) for (const u of [k / N, (k + 1) / N]) for (let j = 0; j < 3; j++) {
        const v = a[i][j] + (b[i][j] - a[i][j]) * (j === 1 || N === 1 ? u : (k + 0.5) / N);
        if (v < q[j * 2]) q[j * 2] = v; if (v > q[j * 2 + 1]) q[j * 2 + 1] = v;
      }
      out.push(q);
    }
    return out;
  }
  CBZ.facadeCrownProbe = function (ctx) {
    const r = resolve(ctx.dress, ctx.hash, ctx.storeys);
    if (!r) return [];
    const pieces = [], yRec = (ctx.rTop || 0) - 0.3;
    const keep = Array.isArray(ctx.keepClear) && ctx.keepClear.length ? ctx.keepClear : null;
    const orf = ctx.openRoof ? openRoofBounds(ctx) : null;
    const recBox = function (x0, x1, y0, y1, z0, z1) {
      if (orf && hitsOpenRoof(orf, x0, x1, y0, y1, z0, z1)) {
        if (y0 >= orf.baseY) return;
        y1 = Math.min(y1, orf.rTop);
        if (y1 - y0 < 0.02) return;
      }
      if (keep) {
        const c = hitsClear(keep, x0, x1, y0, y1, z0, z1);
        if (c) {
          const parts = subtractBox([x0, x1, y0, y1, z0, z1], c);
          for (let i = 0; i < parts.length; i++) recBox(parts[i][0], parts[i][1], parts[i][2], parts[i][3], parts[i][4], parts[i][5]);
          return;
        }
      }
      if (y1 > yRec) pieces.push([x0, x1, y0, y1, z0, z1]);
    };
    const recRound = function (x0, x1, y0, y1, z0, z1) {
      if (orf && hitsOpenRoof(orf, x0, x1, y0, y1, z0, z1)) return;
      if (keep && hitsClear(keep, x0, x1, y0, y1, z0, z1)) return;
      if (y1 > yRec) pieces.push([x0, x1, y0, y1, z0, z1]);
    };
    const nop = function () {};
    const bx = function (x, y, z, w, h, d) { recBox(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2); };
    const dry = Object.assign({}, ctx, {
      keepClear: null, doorTint: null, crown: null,
      dbox: bx, lbox: bx, plat: nop, lamp: nop, disc: nop, plaque: nop, seal: nop, wallAd: nop, fix: nop, beam: nop,
      loft: function (a, b) { for (const q of loftBoxes(a, b)) recRound(q[0], q[1], q[2], q[3], q[4], q[5]); },
      ball: function (x, y, z, rr) { recRound(x - rr, x + rr, y - rr, y + rr, z - rr, z + rr); },
      column: function (x, y, z, rr, h) { recRound(x - rr, x + rr, y, y + h, z - rr, z + rr); },
      cone: function (x, y, z, rr, h) { recRound(x - rr, x + rr, y, y + h, z - rr, z + rr); },
      dome: function (x, y, z, rr) { recRound(x - rr, x + rr, y, y + rr, z - rr, z + rr); },
    });
    try { r.def.build(dry, F, r.spec); } catch (e) { /* the real pass reports it */ }
    return pieces;
  };
  /* OPEN-ROOF FIELD GUARD: when a host asks for an accessible flat rooftop
     (ctx.openRoof — an elevator roof, helipad tower, or walkable terrace),
     perimeter parapets, cornices, friezes and wall-line finials stay intact
     while ANY attachment protruding into the interior roof slab field above
     rTop is dropped whole (or clamped to rTop if it started below the roof),
     so no grammar can ever block an elevator penthouse door or bury a roof. */
  function openRoofBounds(ctx) {
    const rTop = ctx.rTop || 0;
    const M = (ctx.WT || 0.4) + 0.50;
    const rx0 = -ctx.w / 2 + M, rx1 = ctx.w / 2 - M, rz0 = -ctx.d / 2 + M, rz1 = ctx.d / 2 - M;
    if (rx1 <= rx0 + 0.5 || rz1 <= rz0 + 0.5) return null;
    return { rTop: rTop, cutY: rTop + 0.05, baseY: rTop - 0.05, rx0: rx0, rx1: rx1, rz0: rz0, rz1: rz1 };
  }
  function hitsOpenRoof(orf, x0, x1, y0, y1, z0, z1) {
    return y1 > orf.cutY && x1 > orf.rx0 && x0 < orf.rx1 && z1 > orf.rz0 && z0 < orf.rz1;
  }
  /* HOW FAR DOES THIS FACADE STAND PROUD OF ITS WALLS? Asked BEFORE the
     shell is sized, because the answer decides how far back from the street
     the wall has to stand.

     OWNER: "facades, many spill onto streets." Measured (a plain-node run of
     every grammar, tools/facade-reach-check.mjs): a grammar's entrance is
     real architecture and it is DEEP — stone's terrace and three-step flight
     stand 4.1 m off the wall, Queen Anne's wrap-round porch 4.4 m, Greek
     Revival's stylobate 5.8 m, the International Style's granite plaza 16 m.
     Every host sized its shell from the PARCEL alone (lot minus a setback
     constant) and only then let the grammar dress it, so the grammar's depth
     had nowhere to go: the downtown cut its stairs off at the footway, the
     towns let them run straight out over the footway and into the road.
     The fix is the order of operations: ask the grammar first, then stand
     the wall back far enough that its facade fits on its own land.

     Dry-runs dressFacade itself (door reveal, keep-clear carve and all)
     against recording emitters — a grammar is pure: ctx in, emitter calls
     out, no rng, no scene graph — and returns [-z, +z, -x, +x]: how far past
     each wall plane anything it would emit reaches, at any height. */
  CBZ.facadeReach = function (ctx) {
    const out = [0, 0, 0, 0];
    const hw = ctx.w / 2, hd = ctx.d / 2;
    const rec = function (x0, x1, z0, z1) {
      if (z0 < -hd && -hd - z0 > out[0]) out[0] = -hd - z0;
      if (z1 > hd && z1 - hd > out[1]) out[1] = z1 - hd;
      if (x0 < -hw && -hw - x0 > out[2]) out[2] = -hw - x0;
      if (x1 > hw && x1 - hw > out[3]) out[3] = x1 - hw;
    };
    const bx = function (x, y, z, w, h, d) {
      if (!(w > 0) || !(h > 0) || !(d > 0) || !Number.isFinite(x + y + z + w + h + d)) return;
      rec(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
    };
    const rnd = function (x, y, z, r) { if (r > 0) rec(x - r, x + r, z - r, z + r); };
    const onFace = function (proud) {
      return function (f) { if (f) out[f.s] = Math.max(out[f.s], proud); };
    };
    const nop = function () { return null; };
    const dry = Object.assign({}, ctx, {
      doorTint: null, crown: null, __kitDoor: false, __glass: null, publishOrder: nop,
      dbox: bx, lbox: bx, solid: nop, flag: nop, disc: nop, lamp: rnd, ball: rnd, dome: rnd,
      column: rnd, cone: rnd,
      loft: function (a, b) { for (const q of loftBoxes(a, b)) rec(q[0], q[1], q[4], q[5]); },
      plat: function (x0, x1, z0, z1) { rec(x0, x1, z0, z1); },
      plaque: onFace(0.38), seal: onFace(0.62),
      fix: function (kind, x, y, z, nx, nz, o) { const r = o && o.out || 0.25, a = x + nx * r, c = z + nz * r; rec(a, a, c, c); },
    });
    if (Array.isArray(ctx.keepClear)) dry.keepClear = ctx.keepClear.slice();
    try { CBZ.dressFacade(dry); } catch (e) { /* the real pass reports it */ }
    return out;
  };

  /* CBZ.facadeLiftTop(ctx, shaft, o) answers in one go; CBZ.facadeLiftTopSteps
     is the same answer as a generator (return value) that yields on the
     slice clock between the dry run, each candidate level's cover sample and
     the deck's growth rings: a streamed island's tower asks it mid-build. */
  CBZ.facadeLiftTop = function (ctx, shaft, o) {
    const it = liftTopSteps(ctx, shaft, o, false);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  };
  CBZ.facadeLiftTopSteps = function (ctx, shaft, o) { return liftTopSteps(ctx, shaft, o, true); };
  function* liftTopSteps(ctx, shaft, o, sliced) {
    const late = sliced && CBZ.sliceLate ? CBZ.sliceLate : function () { return false; };
    o = o || {};
    const rTop = ctx.rTop, ring = o.ring != null ? o.ring : 1.1, thin = o.thin != null ? o.thin : 0.6;
    const wt = ctx.WT || 0.3;
    const lim = {
      x0: Math.max(-ctx.w / 2 + wt, shaft.x0 - ring), x1: Math.min(ctx.w / 2 - wt, shaft.x1 + ring),
      z0: Math.max(-ctx.d / 2 + wt, shaft.z0 - ring), z1: Math.min(ctx.d / 2 - wt, shaft.z1 + ring),
    };
    const all = CBZ.facadeCrownProbe(ctx);
    if (late()) yield 0;
    // massive pieces only: a mast or a finial is not something to stand on;
    // and only those over the deck's reach (every point asked below lies in
    // the shaft or in lim: the rest of the facade can never answer, and the
    // two samplers walked every box of it for every point)
    const U = { x0: Math.min(lim.x0, shaft.x0), x1: Math.max(lim.x1, shaft.x1), z0: Math.min(lim.z0, shaft.z0), z1: Math.max(lim.z1, shaft.z1) };
    const mass = all.filter(function (p) { return Math.min(p[1] - p[0], p[5] - p[4]) > thin && p[1] > U.x0 && p[0] < U.x1 && p[5] > U.z0 && p[4] < U.z1; });
    const STEP = 0.3;
    function cover(y, R) {
      let n = 0, hit = 0;
      for (let x = R.x0 + STEP / 2; x < R.x1; x += STEP) for (let z = R.z0 + STEP / 2; z < R.z1; z += STEP) {
        n++;
        for (let i = 0; i < mass.length; i++) {
          const p = mass[i];
          if (x > p[0] && x < p[1] && z > p[4] && z < p[5] && p[2] < y && p[3] >= y) { hit++; break; }
        }
      }
      return n ? hit / n : 0;
    }
    // candidate levels: the top of every massive piece over the deck square
    const cands = [];
    for (let i = 0; i < mass.length; i++) {
      const p = mass[i];
      if (p[3] > rTop + 0.3 && p[1] > shaft.x0 && p[0] < shaft.x1 && p[5] > shaft.z0 && p[4] < shaft.z1) cands.push(p[3]);
    }
    cands.sort(function (a, b) { return b - a; });
    let y = rTop;
    for (let i = 0; i < cands.length; i++) {
      if (late()) yield 0;
      if (cover(cands[i] - 0.05, shaft) >= 0.5) { y = cands[i]; break; }
    }
    const raised = y > rTop + 0.3;
    /* The shaft is hollow from the roof to HEAD above the top stop. Whatever
       the grammar stands over the shaft ABOVE that (a needle, a finial, the
       last tiers of a ziggurat) is kept, and ends up standing on a lift
       HEADHOUSE the host builds there: a small room round the car with open
       sides, which is what a real tower's lift overrun is. So the silhouette
       keeps its spire and the car never rises into it.
       The DECK is then grown out from the shaft, a strip at a time up to
       `ring` metres, only while the strip has HEAD of clear air over it: a
       taller tube or quadrant standing beside the shaft stays whole and the
       deck simply stops at its wall. */
    const HEAD = o.head != null ? o.head : 2.6;
    const keepClear = [
      { x0: shaft.x0, x1: shaft.x1, z0: shaft.z0, z1: shaft.z1, y0: rTop - 0.2, y1: y + HEAD },
    ];
    function clear(x0, x1, z0, z1) {
      let n = 0, ok = 0;
      for (let x = x0 + 0.125; x < x1; x += 0.25) for (let z = z0 + 0.125; z < z1; z += 0.25) {
        n++;
        let hit = false;
        for (let i = 0; i < mass.length && !hit; i++) {
          const p = mass[i];
          hit = x > p[0] && x < p[1] && z > p[4] && z < p[5] && p[2] < y + HEAD && p[3] > y + 0.05;
        }
        if (!hit) ok++;
      }
      return n ? ok / n >= 0.9 : true;
    }
    const deck = { x0: shaft.x0, x1: shaft.x1, z0: shaft.z0, z1: shaft.z1 };
    for (let grew = true, guard = 0; grew && guard < 40; guard++) {
      if (late()) yield 0;
      grew = false;
      if (deck.x0 - 0.25 >= lim.x0 - 1e-6 && clear(deck.x0 - 0.25, deck.x0, deck.z0, deck.z1)) { deck.x0 -= 0.25; grew = true; }
      if (deck.x1 + 0.25 <= lim.x1 + 1e-6 && clear(deck.x1, deck.x1 + 0.25, deck.z0, deck.z1)) { deck.x1 += 0.25; grew = true; }
      if (deck.z0 - 0.25 >= lim.z0 - 1e-6 && clear(deck.x0, deck.x1, deck.z0 - 0.25, deck.z0)) { deck.z0 -= 0.25; grew = true; }
      if (deck.z1 + 0.25 <= lim.z1 + 1e-6 && clear(deck.x0, deck.x1, deck.z1, deck.z1 + 0.25)) { deck.z1 += 0.25; grew = true; }
    }
    let spire = false;
    for (let i = 0; i < all.length && !spire; i++) {
      const p = all[i];
      if (p[3] > y + HEAD + 0.05 && p[1] > shaft.x0 && p[0] < shaft.x1 && p[5] > shaft.z0 && p[4] < shaft.z1) spire = true;
    }
    if (raised && late()) yield 0;
    return { y: y, raised: raised, deck: deck, keepClear: keepClear, head: HEAD,
      // something stands over the shaft above the headroom: the host roofs the
      // car's top stop with a headhouse for it to stand on
      headhouse: spire,
      roofBuried: raised && cover(rTop + 1.2, lim) > 0.3 };
  }

  /* CBZ.dressFacade(ctx) -> def, in one go (every host). CBZ.dressFacadeSteps
     (ctx) is the same dressing as a generator for a host that streams (the
     Isles' island build, world/disaster_arena.js): it yields on the slice
     clock (CBZ.sliceLate) between the grammar's own run and the replay of
     what it emitted, and inside the replay (RECORD, THEN REPLAY below); its
     return value is the def. A ctx with emitters whose answers a grammar
     reads (solid, flag: city/buildings.js) is dressed in one go there too. */
  const REPLAY = ["dbox", "lbox", "plat", "ball", "column", "cone", "dome", "lamp", "disc", "plaque", "seal", "fix"];
  CBZ.dressFacade = function (ctx) {
    const it = dressSteps(ctx, false);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  };
  CBZ.dressFacadeSteps = function (ctx) {
    return dressSteps(ctx, typeof ctx.solid !== "function" && typeof ctx.flag !== "function");
  };
  /* THE PHONE'S NEAR FORM. On a phone (or any tier-0/1 device) ctx.lite is
     set: a grammar leaves out its hairlines (panel joints, coursing lines,
     glazing bars, a mullion between every pair) and keeps everything that
     makes its silhouette and its openings. A joint is a pixel at arm's
     length on a 390-point screen and a few hundred triangles a building. */
  function liteTier() {
    if (CBZ.deviceClass === "phone") return true;
    return CBZ.qualityLevel != null && CBZ.qualityLevel <= 1;
  }
  CBZ.facadeLite = liteTier;
  function* dressSteps(ctx, sliced) {
    const r = resolve(ctx.dress, ctx.hash, ctx.storeys);
    if (!r) return null;
    ctx.lite = ctx.lite === true || liteTier();      // (a host may ask for the light form itself: a metro's far cells)

    // ---- keep-clear carve + open-roof guard + crown record ----------------
    const keep = Array.isArray(ctx.keepClear) && ctx.keepClear.length ? ctx.keepClear : null;
    const orf = ctx.openRoof ? openRoofBounds(ctx) : null;
    const crown = { boxes: [] };
    ctx.crown = crown;
    const yRec = (ctx.rTop || 0) - 0.3;
    const origDbox = ctx.dbox, origLbox = ctx.lbox;
    function carving(fn) {
      if (typeof fn !== "function") return fn;
      const emit = function (x, y, z, w, h, d) {
        let x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - d / 2, z1 = z + d / 2;
        if (orf && hitsOpenRoof(orf, x0, x1, y0, y1, z0, z1)) {
          if (y0 >= orf.baseY) return;
          y1 = Math.min(y1, orf.rTop);
          if (y1 - y0 < 0.02) return;
          const rest = Array.prototype.slice.call(arguments, 6);
          return emit.apply(this, [x, (y0 + y1) / 2, z, w, y1 - y0, d].concat(rest));
        }
        const c = keep ? hitsClear(keep, x0, x1, y0, y1, z0, z1) : null;
        if (c) {
          const rest = Array.prototype.slice.call(arguments, 6);
          const parts = subtractBox([x0, x1, y0, y1, z0, z1], c);
          for (let i = 0; i < parts.length; i++) {
            const p = parts[i];
            emit.apply(this, [(p[0] + p[1]) / 2, (p[2] + p[3]) / 2, (p[4] + p[5]) / 2,
              p[1] - p[0], p[3] - p[2], p[5] - p[4]].concat(rest));
          }
          return;
        }
        if (y1 > yRec) crown.boxes.push([x0, x1, y0, y1, z0, z1]);
        return fn.apply(this, arguments);
      };
      return emit;
    }
    // a round primitive cannot be split: recorded for the crown, dropped if
    // it stands in a keep-clear column or intrudes on an open rooftop
    const roundWraps = {};
    function roundGuard(name, ext) {
      const fn = ctx[name];
      if (typeof fn !== "function") return;
      roundWraps[name] = fn;
      ctx[name] = function () {
        const e = ext.apply(null, arguments);
        if (orf && hitsOpenRoof(orf, e[0], e[1], e[2], e[3], e[4], e[5])) return;
        if (keep && hitsClear(keep, e[0], e[1], e[2], e[3], e[4], e[5])) return;
        if (e[3] > yRec) crown.boxes.push(e);
        return fn.apply(this, arguments);
      };
    }
    roundGuard("ball", function (x, y, z, r) { return [x - r, x + r, y - r, y + r, z - r, z + r]; });
    roundGuard("column", function (x, y, z, r, h) { return [x - r, x + r, y, y + h, z - r, z + r]; });
    roundGuard("cone", function (x, y, z, r, h) { return [x - r, x + r, y, y + h, z - r, z + r]; });
    roundGuard("dome", function (x, y, z, r) { return [x - r, x + r, y, y + r, z - r, z + r]; });
    roundGuard("lamp", function (x, y, z, r) { return [x - r, x + r, y - r, y + r, z - r, z + r]; });
    if (keep && ctx.fix) {
      const hang = roundWraps.fix = ctx.fix;
      ctx.fix = function (kind, x, y, z) { if (!hitsClear(keep, x - 0.2, x + 0.2, y - 0.2, y + 0.2, z - 0.2, z + 0.2)) hang.apply(this, arguments); };
    }
    // (a slanted stone goes whole or not at all: across a clear volume, or before the doorway it is no part of)
    const origLoft = ctx.loft;
    if (typeof origLoft === "function") ctx.loft = function (a, b, col, what) {
      const Q = loftBoxes(a, b);
      if (Q.some((q) => orf && hitsOpenRoof(orf, q[0], q[1], q[2], q[3], q[4], q[5]) || keep && hitsClear(keep, q[0], q[1], q[2], q[3], q[4], q[5]))) return;
      for (const q of Q) if (q[3] > yRec) crown.boxes.push(q);
      return origLoft.call(ctx, a, b, col, what);
    };
    ctx.dbox = carving(origDbox);
    if (origLbox) ctx.lbox = carving(origLbox);
    /* A BEAM THROUGH A KEEP-CLEAR VOLUME is cut, not boxed around. The box
       carve re-emits the parts of an AABB outside the volume, which for a
       stack of blocks along a diagonal left the outer halves of the blocks
       hanging in the executive storey's windows as floating grey slabs. A
       beam is walked along its length in short lengths; every length whose
       envelope touches a volume goes, the runs between are laid as beams. */
    const origBeam = ctx.beam;
    if ((keep || orf) && typeof origBeam === "function") {
      ctx.beam = function (x0, y0, z0, x1, y1, z1, wid, dep, nx, nz, col) {
        const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, L = Math.hypot(dx, dy, dz);
        if (!(L > 0)) return;
        const ux = dx / L, uy = dy / L, uz = dz / L;
        // across the member in the face: v = n x u
        const vx = -nz * uy, vy = nz * ux - nx * uz, vz = nx * uy;
        const ex = Math.abs(vx) * wid / 2 + Math.abs(nx) * dep / 2;
        const ey = Math.abs(vy) * wid / 2;
        const ez = Math.abs(vz) * wid / 2 + Math.abs(nz) * dep / 2;
        const N = Math.max(8, Math.ceil(L / 0.25));
        let run = -1;
        const lay = function (i0, i1) {
          const a0 = i0 / N, a1 = i1 / N;
          origBeam.call(ctx, x0 + dx * a0, y0 + dy * a0, z0 + dz * a0, x0 + dx * a1, y0 + dy * a1, z0 + dz * a1, wid, dep, nx, nz, col);
        };
        for (let i = 0; i < N; i++) {
          const a0 = i / N, a1 = (i + 1) / N;
          const px0 = x0 + dx * a0, px1 = x0 + dx * a1, py0 = y0 + dy * a0, py1 = y0 + dy * a1, pz0 = z0 + dz * a0, pz1 = z0 + dz * a1;
          const bx0 = Math.min(px0, px1) - ex, bx1 = Math.max(px0, px1) + ex;
          const by0 = Math.min(py0, py1) - ey, by1 = Math.max(py0, py1) + ey;
          const bz0 = Math.min(pz0, pz1) - ez, bz1 = Math.max(pz0, pz1) + ez;
          const hit = (keep && hitsClear(keep, bx0, bx1, by0, by1, bz0, bz1)) || (orf && hitsOpenRoof(orf, bx0, bx1, by0, by1, bz0, bz1));
          if (hit) { if (run >= 0) { lay(run, i); run = -1; } }
          else if (run < 0) run = i;
        }
        if (run >= 0) lay(run, N);
      };
    }

    /* CUT THE HOLE. Every box a facade lays on the entrance face is checked
       against the doorway, and any box that would cover it is re-emitted as
       the pieces AROUND it — left of the opening, right of it, and over its
       head — instead of being drawn across it. That is the same move
       stone.js makes by hand with runBand, applied to all 31 grammars at once
       without editing any of them, and it is what puts a real hole in front
       of buildings.js's real door: the hinged leaf, its vision pane, its push
       bar and its collider are all still there, and now you can see and reach
       them.

       Only boxes on the doorway's own face, standing at or outside the wall
       plane, are touched — nothing inside the building, nothing on the other
       three faces, and nothing above the door head. A facade that already
       leaves its own opening (stone, brick, greekrev) emits nothing that
       overlaps, so the carve is a no-op for it and costs one comparison.

       DEPTH is measured at the same time: the doorcase has to stand proud of
       whatever the facade clad the wall with, and the deepest box seen at the
       entrance is what it stands proud of. */
    const face = F.face(ctx, ctx.doorSide);
    const halfN = face.halfN, horiz = face.horiz, out = face.out;
    const e0 = F.entrance(ctx);
    const HW = (e0.driveIn ? e0.gap : (ctx.doorW || F.DOOR_W)) / 2 + 0.16;   // half the hole
    const HH = (e0.driveIn ? e0.head : (ctx.doorH || F.DOOR_H)) + 0.12;      // its head
    let deepest = 0;
    /* THE WALL'S OWN COLOUR, taken from the wall we cut through. ctx.color is
       the shell's base tone, but every grammar repaints its walls in its own
       palette — an adobe's earth, a brick's red — so a reveal shaded off
       ctx.color comes out the wrong colour on exactly the buildings that care
       most. The widest box the carve cuts through IS the wall at the door, so
       its colour is what the returns are shaded from. */
    let wallCol = null, wallSpan = 0;
    /* THE FACADE'S OWN PALETTE, gathered as it paints. Every colour it lays on
       the entrance face is weighted by the area it covers, so the door can be
       painted in a colour that is genuinely OFF THIS BUILDING rather than in
       one tone shared by all 31 grammars. */
    const palette = new Map();
    const realDbox = ctx.dbox;
    ctx.dbox = ctx.noDoor ? realDbox : function (x, y, z, w, h, d, col) {
      const tC = horiz ? x : z, tH = (horiz ? w : d) / 2;      // along the face
      const nC = horiz ? z : x, nH = (horiz ? d : w) / 2;      // across it
      const y0 = y - h / 2, y1 = y + h / 2;
      // how far this box's outer surface stands proud of the wall plane
      const proud = out > 0 ? (nC + nH) - halfN : -halfN - (nC - nH);
      const onFace = proud > -0.02;
      if (onFace && h > 0.12 && tH > 0.06) {
        palette.set(col, (palette.get(col) || 0) + tH * 2 * h);
      }
      if (!onFace || y0 > HH || y1 < 0 ||
          tC - tH > HW || tC + tH < -HW) {
        if (onFace && proud > deepest && proud < 6.5 &&
            Math.abs(tC) < HW + 0.28 + tH && y0 < HH / 2 && y1 > 0.6) deepest = proud;   // what the jamb stands against, and no portal further out (its jambs stood free in it like two half-open doors); a step under 0.6 m is walked over, not framed
        return realDbox.apply(this, arguments);
      }
      if (proud > deepest && proud < 6.5 && y1 > 0.6 && y0 < HH / 2) deepest = proud;      // (nor an eave over its head)
      if (tH * 2 > wallSpan && h > 0.5) { wallSpan = tH * 2; wallCol = col; }
      // ---- the box crosses the doorway: emit what is left of it ----------
      const t0 = tC - tH, t1 = tC + tH;
      const put = function (ta, tb, ya, yb) {
        const tw = tb - ta, hh = yb - ya;
        if (tw < 0.02 || hh < 0.02) return;
        const tc = (ta + tb) / 2, yc = (ya + yb) / 2;
        if (horiz) realDbox.call(this, tc, yc, z, tw, hh, d, col);
        else realDbox.call(this, x, yc, tc, w, hh, tw, col);
      };
      if (t0 < -HW) put(t0, Math.min(t1, -HW), y0, y1);        // left of the hole
      if (t1 > HW) put(Math.max(t0, HW), t1, y0, y1);          // right of it
      if (y1 > HH) put(Math.max(t0, -HW), Math.min(t1, HW), HH, y1);   // over the head
      if (y0 < 0) put(Math.max(t0, -HW), Math.min(t1, HW), y0, 0);     // under the sill
    };

    if (!sliced) {
      try { r.def.build(ctx, ctx.grid ? gridF(ctx) : F, r.spec); }
      catch (e) { if (window.console) console.warn("facade " + r.spec.style + ": " + e.message); }
    } else {
      /* RECORD, THEN REPLAY (dressFacadeSteps). The grammar is pure: ctx in,
         emitter calls out, nothing it reads back. So it runs once against
         recorders (its own arithmetic only), and the calls it made are then
         played, in order and with the same receivers, through the very
         emitters it would have called (the carves above, then the host's):
         the same boxes, platforms and meshes in the same order, a slice at
         a time. A throw stops the replay where the build stopped. */
      const late = CBZ.sliceLate || function () { return false; };
      const calls = [], live = {};
      for (let i = 0; i < REPLAY.length; i++) {
        const k = REPLAY[i], f = ctx[k];
        if (typeof f !== "function") continue;
        live[k] = f;
        ctx[k] = function () { calls.push(k, this, Array.prototype.slice.call(arguments)); };
      }
      let threw = null;
      try { r.def.build(ctx, ctx.grid ? gridF(ctx) : F, r.spec); } catch (e) { threw = e; }
      for (const k in live) ctx[k] = live[k];
      yield 0;
      try {
        for (let i = 0; i < calls.length; i += 3) {
          live[calls[i]].apply(calls[i + 1], calls[i + 2]);
          if (((i / 3) & 15) === 15 && late()) yield 0;
        }
      } catch (e) { threw = threw || e; }
      if (threw && window.console) console.warn("facade " + r.spec.style + ": " + threw.message);
    }
    // the carves are build-time only
    ctx.dbox = origDbox;
    if (origLbox) ctx.lbox = origLbox;
    if (origBeam) ctx.beam = origBeam;
    if (origLoft) ctx.loft = origLoft;
    for (const k in roundWraps) ctx[k] = roundWraps[k];

    const doorProj = Math.max(0.30, Math.min(6.5, deepest + 0.16));

    /* PAINT THE DOOR IN ONE OF THIS BUILDING'S OWN COLOURS.
       OWNER: "now door gets to match building colour somehow — beauty is it
       doesn't have to be perfect colour of building, just A colour from the
       building."
       That is the right instinct and an easier target than matching: the door
       wants to belong to the building, not to disappear into it. So the
       candidates are the colours the facade actually painted, weighted by how
       much wall each covers; anything too close in tone to the wall AT the
       door is dropped (a door the same value as its surround is the invisible
       slab we started with); and which of the survivors gets used is a
       position hash, so two brick lofts on one street do not have the same
       door and each one is the same on every boot. The stiles and rails take a
       lifted shade of whatever was picked, so the panelling still reads. */
    if (ctx.doorTint) {
      const lum = function (c) {
        return (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;
      };
      const wallL = lum(wallCol != null ? wallCol : ctx.color);
      const cands = [];
      palette.forEach(function (weight, col) {
        if (weight < 0.8) return;                       // a sliver, not a colour
        if (Math.abs(lum(col) - wallL) < 0.13) return;  // too close to the wall
        cands.push({ col: col, w: weight });
      });
      cands.sort(function (a, b) { return b.w - a.w; });
      const pool = cands.slice(0, 6);
      let leafHex;
      if (pool.length) leafHex = pool[Math.min(pool.length - 1, (ctx.hash(0xd0af) * pool.length) | 0)].col;
      else leafHex = F.shade(wallCol != null ? wallCol : ctx.color, 0.55);
      // keep it a door and not a light box: never brighter than its own wall
      if (lum(leafHex) > wallL + 0.10) leafHex = F.shade(leafHex, 0.72);
      const railHex = lum(leafHex) < 0.42 ? F.mix(leafHex, 0xffffff, 0.22) : F.shade(leafHex, 0.78);
      try { ctx.doorTint(leafHex, railHex); } catch (e) {}
    }
    // THE DOOR GUARANTEE. Every dressed building ends up with a legible
    // entrance whether or not its grammar thought about one: a facade that
    // drew its own called F.door (which latches ctx.__kitDoor) or declared
    // ownDoor, and everything else gets the kit's surround here. Emitted
    // AFTER build so it lands on top of whatever cladding the facade laid.
    if (!r.def.ownDoor && !ctx.noDoor) {
      try { F.door(ctx, { proj: doorProj, wall: wallCol }); } catch (e) {}
    }
    return r.def;
  }

  /* A HOST'S OWN BAY GRID. ctx.grid = [n0, n1, n2, n3], bays per face (0 -z,
     1 +z, 2 -x, 3 +x), corner to corner. A host whose wall already HAS
     windows (city/metro_fabric.js paints them per pixel) hands its grid in,
     so the grammar's piers, reveals and sills land on the windows that are
     there instead of on a rhythm of their own: whenever a grammar asks for
     that many bays on that face, it gets the host's bays, margin 0. A
     grammar that asks for a different count keeps its own. Opt-in: every
     host without ctx.grid gets the plain vocabulary. Also on ctx, same
     opt-in: doorW / doorH (the host's door opening) and noDoor (this face
     set has no entrance: no carve, no reveal). */
  function gridF(ctx) {
    const G = ctx.grid, FF = Object.create(F);
    const n0 = function (f) { const n = G[f.s] | 0; return n > 0 ? n : 0; };
    // the host's grid may be finer than the grammar's rhythm (a deco tower
    // paints a window every 1.8 m, the grammar wants a pier every ~3.5 m):
    // the grammar gets every k-th host line, k the whole divisor nearest its
    // own bay width, so its piers still stand between the host's windows
    const want = new Map();
    FF.bayCount = function (f, per, lo, hi) {
      const n = n0(f);
      if (!n) return F.bayCount(f, per, lo, hi);
      let k = Math.max(1, Math.round((per || 3.4) / (f.span / n)));
      while (k > 1 && n % k) k--;
      want.set(f.s, n / k);
      return n / k;
    };
    const fit = function (f, n) { const m = want.get(f.s); return n === n0(f) || n === m; };
    FF.bays = function (f, n, margin) { return F.bays(f, n, fit(f, n) ? 0 : margin); };
    FF.bayLines = function (f, n, margin) { return F.bayLines(f, n, fit(f, n) ? 0 : margin); };
    return FF;
  }
})();
