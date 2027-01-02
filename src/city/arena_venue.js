// ============================================================================
// arena_venue.js — IRONJAW ARENA: THE BUILDING.
//
// WHY THIS EXISTS: the fight venue used to be ten flat slabs per side stacked
// at increasing height — "boxes on a hill" — with ZERO colliders, zero walkable
// deck, one PointLight for a whole stadium and four fake emissive boxes. You
// walked straight through the stands, the ropes and the cage. This file builds
// the actual architecture around the fight surfaces city/arena_fights.js owns:
//
//   • a real raked BOWL — rounded-rectangle plan, 16 rows of deck + riser,
//     radial aisles with stepped treads, a mid-bowl CROSS-AISLE, handrails and
//     seat-colour banding;
//   • VOMITORY tunnels that ramp up from the rear concourse and surface
//     through a notch in the seating at the cross-aisle (the honest way into
//     the stands), plus a grand west ENTRANCE TUNNEL running under the stand
//     onto the arena floor on the causeway axis;
//   • a rear CONCOURSE ring, an outer FACADE with fins/portals/parapet, a
//     cantilevered ROOF canopy on a truss lattice, and a LIGHTING GANTRY over
//     the floor carrying a quality-gated pool of real spotlights;
//   • a JUMBOTRON showing the live card, sponsor HOARDINGS on the bowl front,
//     hanging banners, aisle-number signage, a lit MARQUEE, ticket booths and
//     queue rails outside the west portal;
//   • an INSTANCED seated-crowd proxy filling the seats the live-NPC budget
//     can't reach, plus the seat-slot list those live NPCs actually sit in.
//
// CONTRACTS THIS FILE HONOURS
//   • Determinism: every random-looking choice comes from CBZ.hash01(x,z,salt)
//     — position-hashed, order-independent, byte-identical per seed. No
//     Math.random anywhere in this file.
//   • Colliders: every wall/barrier/booth/column pushes a real AABB onto
//     CBZ.colliders and we call CBZ.markCollidersDirty() once at the end.
//   • Platforms: decks and vomitory ramps push CBZ.platforms records. Risers
//     are 0.42 — UNDER systems/physics.js's 0.45 STEP_UP — so every row is
//     climbable without a single extra ramp record.
//   • Draw calls: the whole bowl is ~16 InstancedMeshes plus five merged
//     canvas-textured quad batches. Only the apron disc, floor disc and
//     jumbotron are per-object meshes; all carry userData so core/batch.js
//     spares them from the city static merge.
//   • r128 only: per-instance tint needs BOTH a white `color` attribute on the
//     geometry AND material.vertexColors — r128's color_fragment chunk
//     multiplies vColor only under USE_COLOR (same trick as crowd.js's
//     tintUnit()). SpotLight is (color, intensity, distance, angle, penumbra,
//     decay) and needs its .target in the graph.
//
// PUBLIC API — CBZ.arenaVenue.build(spec) -> venue handle (see build()).
// ============================================================================
(function () {
"use strict";
var CBZ = window.CBZ, THREE = window.THREE;
if (!CBZ || !THREE) return;

var CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
// ARENA_VENUE_V2 — owner: "fix the buildings like ... the fighting arena".
// ON  → the raked bowl / concourse / roof / light rig / crowd described above.
// OFF → arena_fights.js keeps its bare octagon plaza and skips all of it.
// Flip false (or ?cfg_ARENA_VENUE_V2=0) for a one-line revert.
if (CFG.ARENA_VENUE_V2 == null) CFG.ARENA_VENUE_V2 = true;
// ARENA_CROWD_PROXY — the seated crowd (the real human via entities/crowdgpu.js) filling the seats the live-NPC
// budget can't reach. OFF → only the ~42 real NPCs, every other seat empty.
if (CFG.ARENA_CROWD_PROXY == null) CFG.ARENA_CROWD_PROXY = true;
// ARENA_LIGHT_RIG — real THREE lights on the overhead gantry (count gated by
// CBZ.qualityLevel, and only switched visible while the player is at the
// venue). OFF → emissive housings only; zero extra shader cost anywhere.
if (CFG.ARENA_LIGHT_RIG == null) CFG.ARENA_LIGHT_RIG = true;
// ARENA_JUMBOTRON — the centre-hung screen and its live-card redraw.
if (CFG.ARENA_JUMBOTRON == null) CFG.ARENA_JUMBOTRON = true;
// ---------------------------------------------------------------------------
// ARENA_TIERS — HOW MANY SEATING TIERS THE BOWL STACKS. OWNER, verbatim:
// "STADIUM HAS TWO LEVELS OF ROWS SO IT FEELS SUPER SUPER SHORT — IT SHOULD
// HAVE 20 OF THE CURRENT LEVELS IT HAS 2 OF, AND BE MUCH TALLER."
// He was counting BANDS: the old bowl had exactly one cross-aisle, so it read
// as two blocks of seating. This is now ONE NUMBER and everything follows from
// it — row count, rake, tread, cross-aisle spacing, vomitory height, aisle
// ramps, rail placement, roof and gantry height, and the seat-colour banding
// that makes the tiers COUNTABLE from inside. Set it to 2 and you get the old
// silhouette back; set it to 30 and the building grows correctly.
if (CFG.ARENA_TIERS == null) CFG.ARENA_TIERS = 20;
// rows inside one tier. TIERS × ROWS_PER_TIER = the bowl's total row count.
if (CFG.ARENA_ROWS_PER_TIER == null) CFG.ARENA_ROWS_PER_TIER = 2;
// ARENA_SEAT_POSE — declare each seat's REAL cushion/floor geometry so
// entities/character.js runs its V2 feet-on-the-floor chair solve instead of
// the legacy squat (owner: spectators "SIT WEIRD WITH LEGS AGAINST CHEST LIKE
// THEY ARE BALLED UP"). OFF → the old undeclared anchor and the legacy pose.
if (CFG.ARENA_SEAT_POSE == null) CFG.ARENA_SEAT_POSE = true;
// ARENA_STAND_SOLID — the seat banks and handrails are REAL colliders, so you
// cannot run through the stands; the radial aisles carry ramp platforms and
// become the only way up (which is how a real bowl works). OFF → the old
// ghost seating where every row was walk-through and climbable.
if (CFG.ARENA_STAND_SOLID == null) CFG.ARENA_STAND_SOLID = true;
// ARENA_CROWD_EVENT — occupancy follows whether an event is actually running.
// OFF → the crowd sits at a fixed fill exactly like before.
if (CFG.ARENA_CROWD_EVENT == null) CFG.ARENA_CROWD_EVENT = true;
// ARENA_LOS_FULL — THE PROXY THAT BLOCKS SIGHT IS THE WALL YOU SEE.
// The facade's line-of-sight proxy was twelve hand-sized boxes: four slabs on
// the straights, four 11 x 11 blocks at the corners, all of them 16 m tall.
// Their POSITIONS derive from the plan (q = df2 * cos45) but their EXTENTS were
// typed for the OLD bowl, and when ARENA_TIERS went 2 -> 20 the ring walked
// outward with them frozen. Measured on the shipped venue: the facade is
// 24.98 m tall on a 537 m perimeter; the proxy covered 218 m of it at 16 m —
// so 59% of the wall (the four 95 m corner ARCS, each answered by one 11 m box)
// and the top 9 m everywhere had NO blocker at all. Every LOS consumer in the
// game read straight through it: cop vision, clearLineOfFire, camera occlusion,
// and the owner's screenshot — missile lock squares painted on the concrete,
// tracking craft standing behind it. The corner proxies now WALK THE SAME ARC
// the facade geometry walks (runCorner), and the height comes off ROOF_Y, so
// the two cannot drift apart again. OFF → the twelve frozen boxes.
if (CFG.ARENA_LOS_FULL == null) CFG.ARENA_LOS_FULL = true;

var mat = CBZ.cmat || CBZ.mat;
if (!mat) return;

// ---------------------------------------------------------------- utilities
function h01(x, z, salt) {
  return (typeof CBZ.hash01 === "function") ? CBZ.hash01(x, z, salt) : 0.5;
}
function hpick(list, x, z, salt) {
  return list[Math.min(list.length - 1, (h01(x, z, salt) * list.length) | 0)];
}

// A unit box carrying a white per-vertex colour so InstancedMesh.setColorAt()
// actually tints in r128 (see the header note).
function tintUnitBox() {
  var g = new THREE.BoxGeometry(1, 1, 1);
  var n = g.attributes.position.count, w = new Float32Array(n * 3); w.fill(1);
  g.setAttribute("color", new THREE.BufferAttribute(w, 3));
  return g;
}

function ctex(w, h, draw) {
  if (typeof document === "undefined") return null;
  /* PAINTED WHEN FIRST DRAWN (core/texfree.js): the arena's hoardings, signs
     and name boards sat in the boot as ~6 MB of canvases while the arena was
     out of sight; the canvas is given back after each upload. _canvas / _ctx
     (the live scoreboard repaints through them) hand out the canvas, painting
     a fresh one first if it was given back: the board redraws it whole. */
  var CB = window.CBZ;
  if (CB && CB.lazyCanvasTexture) {
    try {
      var lt = CB.lazyCanvasTexture(w, h, function (c) { draw(c, w, h); }, { name: "arena-canvas" });
      if (THREE.SRGBColorSpace) lt.colorSpace = THREE.SRGBColorSpace;
      Object.defineProperty(lt, "_canvas", { configurable: true, get: function () { return lt.image; } });
      Object.defineProperty(lt, "_ctx", { configurable: true, get: function () { return lt.image.getContext("2d"); } });
      return lt;
    } catch (e) { /* fall through: eager */ }
  }
  try {
    var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    var c = cv.getContext("2d"); if (!c) return null;
    draw(c, w, h);
    var t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t._canvas = cv; t._ctx = c;
    return t;
  } catch (e) { return null; }
}

// Merged textured quads: one BufferGeometry, one draw call, per-quad UV cell
// so a single atlas canvas can carry many different signs/hoardings.
function QuadBatch() {
  var pos = [], nor = [], uv = [], idx = [], n = 0;
  this.add = function (x, y, z, w, h, yaw, u0, v0, u1, v1) {
    var c = Math.cos(yaw), s = Math.sin(yaw), hx = w / 2, hy = h / 2;
    var lx = [-hx, hx, hx, -hx], ly = [-hy, -hy, hy, hy];
    var us = [u0, u1, u1, u0], vs = [v0, v0, v1, v1];
    for (var i = 0; i < 4; i++) {
      pos.push(x + lx[i] * c, y + ly[i], z - lx[i] * s);
      nor.push(s, 0, c);
      uv.push(us[i], vs[i]);
    }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
  };
  this.geo = function () {
    if (!n) return null;
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  };
}

// THE WALK SURFACE OF A DRAWN CylinderGeometry(rTop, rBot, height, segs) whose
// top is at yTop, centred on (cx, cz), turned rotY about y. One oriented
// record per side face: flat at yTop from apothem dIn out to the top edge,
// then that face's own slope down to yFloor. three.js puts vertex k at angle
// 2*PI*k/segs (+ rotY), x = r*sin, z = r*cos, so every side face is a plane.
// Neighbouring records overlap a few cm at the corners (max wins, under 2 cm
// high) so no seam can drop a body.
function frustumPlats(cx, cz, yTop, rTop, rBot, height, segs, yFloor, dIn, rotY) {
  var out = [], a = Math.PI / segs, ca = Math.cos(a);
  var aT = rTop * ca, aB = rBot * ca;
  var dEnd = aT + (aB - aT) * Math.max(0, Math.min(1, (yTop - yFloor) / height));
  var hl = (dEnd - dIn) / 2, hw = dEnd * Math.tan(a) + 0.05, dc = (dIn + dEnd) / 2;
  for (var k = 0; k < segs; k++) {
    var th = (k + 0.5) * 2 * a + (rotY || 0), nx = Math.sin(th), nz = Math.cos(th);
    var ox = cx + nx * dc, oz = cz + nz * dc;
    var ex = Math.abs(nx) * hl + Math.abs(nz) * hw, ez = Math.abs(nz) * hl + Math.abs(nx) * hw;
    var p = { minX: ox - ex, maxX: ox + ex, minZ: oz - ez, maxZ: oz + ez, top: yTop,
              obb: { cx: ox, cz: oz, ux: nx, uz: nz, hl: hl, hw: hw } };
    if (dEnd > aT + 1e-6) {
      p.ramp = { dir: true, ox: cx + nx * aT, oz: cz + nz * aT, dx: nx, dz: nz,
                 len: dEnd - aT, y0: yTop, y1: yFloor };
    }
    out.push(p);
  }
  return out;
}

// ============================================================================
CBZ.arenaVenue = {
  frustumPlats: frustumPlats,
  // shared with city/arena_fights.js so the ring/cage/pit props use the same
  // one-draw-call texture + merged-quad machinery as the building does.
  canvasTex: ctex,
  quads: function () { return new QuadBatch(); },

  /* spec:
       root            THREE.Object3D to build into (city.root)
       cx, cz, py      venue centre + arena-floor deck height
       focus           {x,z} the live NPCs should sit nearest (the ring)
       liveSeats       how many seat slots to reserve for real NPCs (42)
       spotTargets     [{x,y,z,angle,intensity}] aim points for the light rig
       floorSeatRings  [{x,z,r0,rings}] loose ringside chairs on the floor
     returns a handle: {root, seatSlots, floorSlots, colliders, platforms,
       metrics, board(a,b,c), tick(distToPlayer, dt)}                        */
  build: function (spec) { var it = this.buildSteps(spec), r = it.next(); while (!r.done) r = it.next(); return r.value; },
  // (a piece at a time: a phone raises the bowl while he drives up to it, city/arena_fights.js)
  buildSteps: function* (spec) {
    if (!CFG.ARENA_VENUE_V2) return null;

    var root = spec.root, CX = spec.cx, CZ = spec.cz, PY = spec.py;

    yield;
    // ---------------------------------------------------------- PLAN GEOMETRY
    // The bowl is the OFFSET of a rectangle: a rounded rectangle whose straight
    // runs are axis-aligned (so every deck row registers as an exact AABB
    // platform, and vomitory ramps can use the frozen x/z ramp record shapes)
    // and whose corners are concentric arcs (so rows never leave a wedge-shaped
    // hole the way four separate straight stands would).
    // THE FLOOR SHRANK AND THE BOWL GREW. The old plan wrapped a 102 x 130 m
    // FLOOR — a football pitch — in a 16-row, 6.3 m stand, which is exactly why
    // the owner read it as "super super short": the height/width proportion was
    // 0.09. A fight venue's floor is small and its bowl is tall and steep. This
    // plan is 52 x 70 on the floor with a 20-tier bowl, proportion 0.40.
    var A = 15, B = 24;             // rectangle core half-extents (x, z)
    var D0 = 11;                    // offset of row 0's front edge -> floor 52 x 70
    // ---- THE ONE PARAMETER -------------------------------------------------
    var TIERS = Math.max(1, CFG.ARENA_TIERS | 0);
    var RPT = Math.max(1, CFG.ARENA_ROWS_PER_TIER | 0);
    var ROWS = TIERS * RPT;
    // RISE IS CAPPED BY THE ENGINE, NOT BY TASTE: systems/physics.js's STEP_UP
    // is 0.45, and the bowl's own contract is that a row is climbable without a
    // ramp record. So the rake is steepened by NARROWING THE TREAD, never by
    // raising the riser — 0.42 / 0.95 = 23.9 deg at the floor ramping to
    // 0.42 / 0.78 = 28.3 deg in the gods, which is the real 25-30 deg band with
    // the upper tiers correctly steeper.
    var RISE = 0.42;
    var TREAD_LO = 0.95, TREAD_HI = 0.78;
    var FRONT_H = 4.2;              // ringside podium: row 0's deck sits this high
    var XW = 1.9;                   // extra tread where a cross-aisle is folded in
    // a real walkable cross-aisle every CROSS_EVERY tiers (lower / club / upper
    // concourse). Derived, so 4 tiers gives one and 40 gives seven.
    var CROSS_EVERY = Math.max(2, Math.round(TIERS / 4));
    var CONC = 7.0;                 // rear concourse width
    var PITCH = 0.60;               // seat pitch along a row (real seat width)
    var AISLE_H = 0.95;             // half-width of a radial aisle
    var DECK_R = 112;               // concrete apron disc radius (island R is 120)

    function tierOf(r) { return Math.min(TIERS - 1, (r / RPT) | 0); }
    function tierFirst(r) { return (r % RPT) === 0; }                 // first row of a tier
    function crossRow(r) { return r > 0 && (r % (RPT * CROSS_EVERY)) === 0; }

    // ---- THE RAKE COMES FROM THE SIGHTLINE FORMULA, NOT FROM TASTE ---------
    // Stadium design solves a rake with the C-VALUE: the vertical distance by
    // which a spectator's eye clears the head of the person one row in front,
    // measured to a FOCAL POINT on the playing surface.
    //
    //     C = D·(R + N)/(D + T) − R
    //
    // D = horizontal eye-to-focus, R = eye height above the focus, N = riser,
    // T = tread. 60 mm is the usual code floor, 90 mm is decent, 120 mm is a
    // good arena. Solved for the tread it becomes a CEILING:
    //
    //     T_max = D·(N − C)/(R + C)
    //
    // The reason real upper tiers rake steeper is that N grows with height —
    // and WE CANNOT GROW N, because physics.js's STEP_UP is 0.45 and this
    // bowl's contract is that every row is climbable with no ramp record. So
    // the riser stays at 0.42 and the TREAD carries the steepening instead:
    // an ergonomic ramp (wide legroom at the front, tight in the gods) capped
    // by T_max, so the geometry can never drift into a row that cannot see.
    // The worst C in the bowl is reported as arenaAudit().minCValue.
    var C_VALUE = 0.12;      // target clearance, above the 0.06 code floor
    var EYE = 1.15;          // seated eye height above the deck
    var TREAD_MIN = 0.76;    // knees and feet — no arena treads tighter
    var FOCUS_Y = PY;        // focal point: the arena floor at the bowl centre

    // Precomputed plan: DECK_F[r] = front edge of row r's walkable deck,
    // DECK_D[r] = its depth (tread, plus the cross-aisle where one is folded in).
    var DECK_F = [], DECK_D = [], ROW_Y = [], TREAD = [], CVAL = [];
    yield;
    (function () {
      var d = D0;
      for (var r = 0; r < ROWS; r++) {
        // comfort ramp: generous at the front, tight at the top
        var T = TREAD_LO + (TREAD_HI - TREAD_LO) * (ROWS < 2 ? 0 : r / (ROWS - 1));
        if (r > 0) {
          // …capped by what the row BELOW can see over. D is measured on the
          // ±x straights, the shortest run in the plan and therefore the
          // tightest sightline in the bowl — solve for the worst case and the
          // rest of the ring is better by construction.
          var Dh = A + DECK_F[r - 1] + TREAD[r - 1] * 0.5;
          var Rv = (ROW_Y[r - 1] + EYE) - FOCUS_Y;
          var Tmax = Dh * (RISE - C_VALUE) / (Rv + C_VALUE);
          if (Tmax > 0 && Tmax < T) T = Tmax;
          T = Math.max(TREAD_MIN, T);
          // the C this row actually achieves, for the audit
          CVAL[r] = Dh * (Rv + RISE) / (Dh + T) - Rv;
        } else CVAL[r] = 99;
        TREAD[r] = T;
        DECK_F[r] = d;
        DECK_D[r] = T + (crossRow(r) ? XW : 0);
        ROW_Y[r] = PY + FRONT_H + r * RISE;
        d += DECK_D[r];
      }
    })();
    function treadOf(r) { return TREAD[r]; }
    var MIN_C = 99;
    for (var cvi = 1; cvi < ROWS; cvi++) if (CVAL[cvi] < MIN_C) MIN_C = CVAL[cvi];
    function rowD(i) { return DECK_F[i] + (crossRow(i) ? XW : 0); }   // front of the SEATS
    function deckFront(i) { return DECK_F[i]; }
    function deckDepth(i) { return DECK_D[i]; }
    function rowY(i) { return ROW_Y[i]; }
    // the row whose deck is at radial depth d
    function rowAtD(d) {
      for (var i = ROWS - 1; i > 0; i--) if (d >= DECK_F[i] - 1e-6) return i;
      return 0;
    }

    var D_TOP = DECK_F[ROWS - 1] + DECK_D[ROWS - 1];   // rear edge of the last row
    var D_BACK = D_TOP + 1.4;             // rear skirt wall
    var D_OUT = D_BACK + CONC;            // inner face of the facade
    var D_FACE = D_OUT + 2.0;             // outer face of the facade
    var TOP_Y = rowY(ROWS - 1);
    // The VOMITORY level: the lowest real cross-aisle. Everything the old code
    // keyed off the single hard-coded XROW=6 now keys off this.
    var XROW = Math.min(ROWS - 1, RPT * CROSS_EVERY);
    var CROSS_Y = rowY(XROW);
    // Roof/gantry ride ON the bowl instead of at a frozen 15.5/19.5, so the
    // canopy still covers the stands when TIERS changes.
    var ROOF_Y = TOP_Y + 4.4;
    var GANTRY_Y = ROOF_Y + 3.5;
    var CONC_CEIL = PY + 5.2;
    var CANOPY_IN = D0 - 4, CANOPY_OUT = D_FACE + 0.4;

    // radial aisle anchors: coordinate along each straight, mid-angle on corners
    var AIS_X = [-18, -6, 6, 18];         // z offsets, used by the ±x stands
    var AIS_Z = [-9, 9];                  // x offsets, used by the ±z stands
    // Vomitories (ramped tunnels under the stand) — every one aligned with an
    // aisle so the walk-up continues straight into the rows.
    // DERIVED from the aisle anchors, never re-typed: a vomitory that does not
    // surface INTO an aisle dumps you into the back of a seat bank.
    var VOMS = [
      { side: "xp", k: AIS_X[1] }, { side: "xp", k: AIS_X[2] },
      { side: "xn", k: AIS_X[0] }, { side: "xn", k: AIS_X[3] },
      { side: "zp", k: AIS_Z[0] }, { side: "zp", k: AIS_Z[1] },
      { side: "zn", k: AIS_Z[0] }, { side: "zn", k: AIS_Z[1] }
    ];
    var VOM_HW = 2.2;                      // vomitory half-width
    var GATE_HW = 4.2;                     // west entrance tunnel half-width
    // The ramp surfaces through a NOTCH cut in rows XROW..XROW+2. It has to:
    // a stand only 6.3 units tall cannot hide a 5.5-unit climb AND keep 2.4 of
    // headroom under the decks — the notch is what makes a real vomitory work.
    var NOTCH_LO = XROW, NOTCH_HI = XROW + 2;
    var VOM_D_IN = deckFront(XROW);              // 20.8 — ramp tops out here
    // The walk-up starts AT THE BACK OF THE STAND (the skirt wall's outer
    // face), not out on the concourse: it used to start 1 m short of the
    // facade, so every vomitory's covered run and its two walls ran right
    // across the 7 m concourse and left a 1 m squeeze by the facade.
    var VOM_D_OUT = D_BACK + 0.5;
    var VOM_D_COVER = rowD(NOTCH_HI + 1);        // 26.7 — tunnel roof starts here

    yield;
    // ------------------------------------------------------------------ ROOT
    var V = new THREE.Group();
    V.name = "ironjaw-arena";
    root.add(V);

    var colliders = [], platforms = [], losMeshes = [], lights = [];
    // census: how many ring colliders are oriented, and how much invisible
    // wall the old AABB-per-chord form would have added around this bowl.
    var ringOriented = 0, ringSlack = 0;
    function solid(x0, z0, x1, z1, y0, y1) {
      var c = {
        minX: Math.min(x0, x1), maxX: Math.max(x0, x1),
        minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), ref: V
      };
      if (y0 != null) { c.y0 = y0; c.y1 = y1; }
      (CBZ.colliders = CBZ.colliders || []).push(c);
      colliders.push(c); return c;
    }
    // A CHORD ON A CORNER ARC IS NOT AXIS-ALIGNED, AND IT NEVER WAS.
    // ringSolid used to re-type each rotated chord as its own AABB, which for
    // a 5 m chord at 45 deg is a 3.7 m square around a 0.24 m handrail — the
    // player was stopped 2.9 m short of a rail they could see through, on all
    // four corners of every ring in this bowl. The mesh below it was always
    // drawn rotated (put(... ry: s.yaw)); only the collider lied. Same centre,
    // same half-extents, same yaw as the mesh, resolved in its own frame by
    // physics.js. Straight sides come back as plain AABBs and are byte-
    // identical to what they always were.
    function solidBox(cx2, cz2, hw, hd, yaw, y0, y1) {
      var c = CBZ.orientedCollider
        ? CBZ.orientedCollider(cx2, cz2, hw, hd, yaw, y0, y1)
        : { minX: cx2 - hw, maxX: cx2 + hw, minZ: cz2 - hd, maxZ: cz2 + hd,
            y0: y0, y1: y1 };
      c.ref = V;
      if (c.yaw && CBZ.orientedSlack) ringSlack += CBZ.orientedSlack(hw, hd, yaw);
      if (c.yaw) ringOriented++;
      (CBZ.colliders = CBZ.colliders || []).push(c);
      colliders.push(c); return c;
    }
    function plat(x0, z0, x1, z1, top, ramp) {
      var p = {
        minX: Math.min(x0, x1), maxX: Math.max(x0, x1),
        minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), top: top, ref: V
      };
      if (ramp) p.ramp = ramp;
      (CBZ.platforms = CBZ.platforms || []).push(p);
      platforms.push(p); return p;
    }
    // Invisible axis-aligned box used purely as a line-of-sight blocker. r128
    // raycasts ignore visibility (core/losgrid.js documents and relies on that)
    // so an invisible proxy costs zero draw calls and still stops AI shots.
    function losBox(x, y, z, w, h, d) {
      if (!CBZ.losBlockers) return null;
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(0x101010));
      m.position.set(x, y, z); m.visible = false;
      m.userData.arenaLOS = true;
      V.add(m); CBZ.losBlockers.push(m); losMeshes.push(m);
      return m;
    }

    yield;
    // ---------------------------------------------------- instanced box pools
    var UNIT = new THREE.BoxGeometry(1, 1, 1);
    var TINT = tintUnitBox();
    var pools = {};
    // Non-instanced meshes that still participate in the static support graph
    // (currently the centre-hung scoreboard's four thin display faces).
    var realityExtras = [];
    function pool(name, color, opts) { pools[name] = { items: [], color: color, opts: opts || {} }; }
    function put(name, it) { pools[name].items.push(it); }
    function* flushPools() {
      for (var k in pools) {
        var p = pools[k], items = p.items;
        if (!items.length) continue;
        var tinted = !!p.opts.tint, material;
        if (p.opts.basic) material = new THREE.MeshBasicMaterial({ color: p.color });
        else if (p.opts.glass) material = new THREE.MeshLambertMaterial({ color: p.color, transparent: true, opacity: 0.32, depthWrite: false });
        else if (tinted) material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
        else material = mat(p.color);
        var im = new THREE.InstancedMesh(tinted ? TINT : UNIT, material, items.length);
        im.frustumCulled = false;          // r128 InstancedMesh has no real bounds
        im.castShadow = !!p.opts.cast;
        im.receiveShadow = p.opts.receive !== false;
        var M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(),
            v = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
        for (var i = 0; i < items.length; i++) {
          if ((i & 511) === 511) yield;
          var it = items[i];
          // r128's default Euler order is XYZ, i.e. R = RX·RY·RZ — so an `rx`
          // alongside a yaw is a rotation about the WORLD x axis and a body
          // facing +x would ROLL instead of tipping forward. `eo:"YXZ"` gives
          // R = RY·RX·RZ, which is yaw first and then pitch about the body's
          // OWN side-to-side axis. Same scoped swap the death roll needs.
          e.set(it.rx || 0, it.ry || 0, it.rz || 0, it.eo || "XYZ"); q.setFromEuler(e);
          v.set(it.x, it.y, it.z); s.set(it.sx, it.sy, it.sz);
          M.compose(v, q, s); im.setMatrixAt(i, M);
          if (tinted) { col.setHex(it.c == null ? 0xffffff : it.c); im.setColorAt(i, col); }
        }
        im.instanceMatrix.needsUpdate = true;
        if (tinted && im.instanceColor) im.instanceColor.needsUpdate = true;
        if (CBZ.putAway) CBZ.putAway(im);
        im.name = "arena-" + k;
        V.add(im);
        p.mesh = im;
        // (a phone lets the per-box records go once they are instances: only
        // the support audit below reads them again. ?cfg_PHONE_ARENA_POOL_RECORDS=0)
        if (CBZ.isMobileDevice && !(CBZ.CONFIG && CBZ.CONFIG.PHONE_ARENA_POOL_RECORDS === false)) { p.items = []; p.released = true; }
      }
    }

    pool("concrete", 0x9aa0aa, { cast: true });
    pool("deck", 0x8b9199);
    pool("riser", 0x6d737c);
    pool("steel", 0x2a2f38, { cast: true });
    pool("dark", 0x171a20);
    pool("rail", 0xc8a132);
    pool("seat", 0xffffff, { tint: true });
    pool("seatframe", 0x20252a);
    pool("truss", 0x3b4250);
    pool("lampbox", 0x14161b);
    pool("lamp", 0xfff4cf, { basic: true, receive: false });
    pool("banner", 0xffffff, { tint: true });
    pool("chair", 0x1d2129);
    pool("panel", 0xe2dccb, { cast: true });   // painted cladding (booths, concourse fronts)
    pool("glass", 0x9fc4d8, { glass: true, receive: false });
    pool("tile", 0xffffff, { tint: true });    // washroom tile, counters, mattresses (tinted per box)
    pool("wood", 0x7a5432);

    yield;
    // ------------------------------------------------ ring-walk primitives
    // Every ring in this venue (decks, risers, walls, roof bands, seats,
    // banners) is walked by these helpers, so nothing can drift out of plan.
    // The callback sample carries an outward normal and a yaw that puts the
    // box's local +Z on that normal and local +X on the tangent — which is
    // exactly how the sx/sz scales below are authored.
    function yawOf(nx, nz) { return Math.atan2(nx, nz); }

    function runStraight(side, d, pitch, cb) {
      var nx = 0, nz = 0, a0 = 0, a1 = 0, fixed = 0;
      if (side === "xp") { nx = 1; fixed = CX + A + d; a0 = CZ - B; a1 = CZ + B; }
      else if (side === "xn") { nx = -1; fixed = CX - A - d; a0 = CZ + B; a1 = CZ - B; }
      else if (side === "zp") { nz = 1; fixed = CZ + B + d; a0 = CX + A; a1 = CX - A; }
      else { nz = -1; fixed = CZ - B - d; a0 = CX - A; a1 = CX + A; }
      var len = Math.abs(a1 - a0), n = Math.max(1, Math.round(len / pitch)), step = (a1 - a0) / n;
      var yaw = yawOf(nx, nz);
      for (var i = 0; i < n; i++) {
        var k = a0 + step * (i + 0.5);
        cb({ x: (nx ? fixed : k), z: (nx ? k : fixed), nx: nx, nz: nz,
             yaw: yaw, side: side, key: k, d: d, len: Math.abs(step) });
      }
    }
    function runCorner(ci, d, pitch, cb) {
      var ox = (ci === 0 || ci === 3) ? CX + A : CX - A;
      var oz = (ci === 0 || ci === 1) ? CZ + B : CZ - B;
      var a0 = ci * Math.PI / 2, span = Math.PI / 2;   // 0:+x+z 1:-x+z 2:-x-z 3:+x-z
      var n = Math.max(2, Math.round(d * span / pitch)), step = span / n;
      for (var i = 0; i < n; i++) {
        var a = a0 + step * (i + 0.5), nx = Math.cos(a), nz = Math.sin(a);
        cb({ x: ox + nx * d, z: oz + nz * d, nx: nx, nz: nz, yaw: yawOf(nx, nz),
             side: "c" + ci, key: a - a0, d: d, len: d * step });
      }
    }
    function walkRing(d, pitch, cb) {
      runStraight("xp", d, pitch, cb); runCorner(0, d, pitch, cb);
      runStraight("zp", d, pitch, cb); runCorner(1, d, pitch, cb);
      runStraight("xn", d, pitch, cb); runCorner(2, d, pitch, cb);
      runStraight("zn", d, pitch, cb); runCorner(3, d, pitch, cb);
    }
    function isStraight(side) { return side.charAt(0) !== "c"; }
    function aisleGap(s, pad) {
      pad = Math.max(0, +pad || 0);
      var i, list;
      if (s.side === "xp" || s.side === "xn") {
        list = AIS_X;
        for (i = 0; i < list.length; i++) if (Math.abs(s.key - (CZ + list[i])) < AISLE_H + pad) return true;
      } else if (s.side === "zp" || s.side === "zn") {
        list = AIS_Z;
        for (i = 0; i < list.length; i++) if (Math.abs(s.key - (CX + list[i])) < AISLE_H + pad) return true;
      } else if (Math.abs(s.key - Math.PI / 4) * s.d < AISLE_H + pad) return true;
      return false;
    }
    function vomGap(s, half) {
      half = (half == null) ? VOM_HW : half;
      for (var i = 0; i < VOMS.length; i++) {
        var v = VOMS[i]; if (v.side !== s.side) continue;
        var base = (v.side === "xp" || v.side === "xn") ? CZ : CX;
        if (Math.abs(s.key - (base + v.k)) < half) return true;
      }
      return false;
    }
    function gateGap(s, half) {
      return s.side === "xn" && Math.abs(s.key - CZ) < (half == null ? GATE_HW : half);
    }
    // the world position + tangent basis of a straight-side anchor coordinate
    function straightPoint(side, d, k) {
      if (side === "xp") return { x: CX + A + d, z: k, nx: 1, nz: 0 };
      if (side === "xn") return { x: CX - A - d, z: k, nx: -1, nz: 0 };
      if (side === "zp") return { x: k, z: CZ + B + d, nx: 0, nz: 1 };
      return { x: k, z: CZ - B - d, nx: 0, nz: -1 };
    }

    // A ring of solid chords following the plan. Each chord is registered
    // with the SAME centre / half-extents / yaw as the mesh drawn on it, so
    // the wall you walk into is the wall you can see. (It used to register
    // the chord's bounding box instead, which on the corner arcs was several
    // metres of solid air — see solidBox above.)
    function ringSolid(d, thick, y0, y1, opts) {
      opts = opts || {};
      walkRing(d, opts.pitch || 5.0, function (s) {
        if (opts.skip && opts.skip(s)) return;
        var hx = s.len / 2, hz = thick / 2;
        solidBox(s.x, s.z, hx, hz, s.yaw, y0, y1);
        if (opts.mesh !== false) {
          put(opts.pool || "concrete", {
            x: s.x, y: (y0 + y1 - (opts.under || 0)) / 2, z: s.z,
            sx: s.len + 0.05, sy: (y1 - y0 - (opts.under || 0)), sz: thick, ry: s.yaw
          });
        }
      });
    }

    yield;
    // ================================================================== FLOOR
    // One concrete apron disc for the island top plus a coarse AABB stack that
    // makes it a real walkable surface. (The old plaza registered nothing at
    // all, so the player walked 1.1 units SUNK into the deck.)
    var DECK_RB = DECK_R + 3, DECK_H = 1.1, DECK_SEGS = 40;   // skirt foot radius, thickness, sides
    var disc = new THREE.Mesh(new THREE.CylinderGeometry(DECK_R, DECK_RB, DECK_H, DECK_SEGS), mat(0x8d9199));
    disc.position.set(CX, PY - DECK_H / 2, CZ);
    disc.receiveShadow = true;
    disc.userData.arenaDeck = true;      // non-empty userData: core/batch.js spares it
    V.add(disc);
    // BUILT GROUND IS FLAT (city/continent.js). This apron is the venue's own
    // floor and it is a DISC — which is precisely why the arena had never been
    // gated: continent.js collects rectangular `worldSurface` meshes (an AABB
    // around a round pad would carve four square corners out of the country) and
    // the Ironjaw region record carries no `terrainGrade`. So the backcountry
    // kept full relief under a 20-tier bowl authored at PY=1.1 and climbed
    // straight through the stands — the owner's "green ground … overlaps with
    // things like the stadium". One line, degrade-safe, and the flat band is
    // widened one plate cell by the gate itself.
    if (CBZ.terrainFlattenUnder) {
      CBZ.terrainFlattenUnder({ name: "Ironjaw Arena deck", cx: CX, cz: CZ, r: DECK_R + 3, pad: 4 });
    }
    // THE WALKABLE APRON IS A STAIRCASE, AND THE STAIRCASE IS DERIVED.
    // The deck you SEE is a disc of radius DECK_R; the deck you can STAND on is
    // this stack of rectangles. They were five hand-typed bands and the two
    // surfaces disagreed over 4,216 m2 — 11% of the drawn apron had no platform
    // record under it at all, so walking the "flat concrete" dropped you 0.9-1.1
    // units into it at invisible seams. That is the owner's "dumb physics"
    // around this building, and it is arithmetic, not taste: a 5-step staircase
    // is simply a bad inscription of a 112 m circle.
    //
    // Now the z ladder is authored and every half-width is SOLVED — the largest
    // whole metre strictly inside the circle at that band's OUTER z, so no
    // platform can ever reach past the drawn disc no matter what DECK_R becomes.
    // Thirteen bands cut the disagreement to ~1,980 m2 (a max radial error under
    // 1.2 m instead of 22) for 25 platform records instead of 9.
    //
    // The FIRST band is pinned at z=30: arena_fights.js reads apron[0][1] for
    // its gate x, and the causeway ramp hands over to the apron at that exact
    // line. Moving it would put the gatehouse on the ramp.
    //
    // Published on the handle (metrics.apron) so arena_fights.js measures the
    // free ring instead of re-typing it.
    var APRON_Z = [30, 40, 50, 60, 70, 78, 85, 91, 96, 100, 104, 107, 110];
    var APRON_BANDS = (function () {
      var out = [], i, hx;
      for (i = 0; i < APRON_Z.length; i++) {
        // strictly inside the drawn disc: sqrt(R^2 - z^2), minus half a metre
        // of margin, floored to a whole metre.
        hx = Math.floor(Math.sqrt(Math.max(0, DECK_R * DECK_R - APRON_Z[i] * APRON_Z[i])) - 0.5);
        if (hx > 0) out.push([APRON_Z[i], hx]);
      }
      return out;
    })();
    yield;
    (function () {
      var bands = APRON_BANDS;
      var prev = 0;
      for (var i = 0; i < bands.length; i++) {
        var z1 = bands[i][0], hx = bands[i][1];
        if (i === 0) plat(CX - hx, CZ - z1, CX + hx, CZ + z1, PY);
        else {
          plat(CX - hx, CZ + prev, CX + hx, CZ + z1, PY);
          plat(CX - hx, CZ - z1, CX + hx, CZ - prev, PY);
        }
        prev = z1;
      }
    })();
    // THE REST OF THE DRAWN DISC. The staircase stops up to 7 m short of the
    // drawn rim, and the rim is a 1:2.7 concrete skirt down to the island. Both
    // were hollow: you walked off the grass into the deck and stood inside it.
    // One record per side face of the drawn mesh covers the crescents at PY and
    // the skirt as the slope it is drawn as, so the rim is solid from outside
    // and walkable anywhere it is drawn walkable. The staircase stays: the
    // site fence (arena_fights.js) is laid off metrics.apron.
    yield;
    (function () {
      var ring = frustumPlats(CX, CZ, PY, DECK_R, DECK_RB, DECK_H, DECK_SEGS, PY - DECK_H, DECK_R - 12);
      for (var i = 0; i < ring.length; i++) {
        ring[i].ref = V;
        (CBZ.platforms = CBZ.platforms || []).push(ring[i]); platforms.push(ring[i]);
      }
    })();
    var floorDisc = new THREE.Mesh(new THREE.CylinderGeometry(A + D0 - 0.4, A + D0 - 0.4, 0.028, 48), mat(0x262d37));
    floorDisc.position.set(CX, PY + 0.016, CZ);
    floorDisc.scale.z = (B + D0 + 3.5) / (A + D0 - 0.4);
    floorDisc.userData.arenaFloor = true;
    floorDisc.receiveShadow = true;
    V.add(floorDisc);

    yield;
    // ============================================================ BOWL FRONT
    // 3-unit ringside barrier. FULL-height collider (no y0/y1) so nothing steps
    // over it; row 0's deck begins immediately behind its outer face.
    ringSolid(D0 - 0.35, 0.7, PY, PY + FRONT_H, {
      pitch: 4.5, pool: "dark", under: 0.012,      // (drawn a finger under row 0's deck, which it carries and which overlaps it on the corners)
      skip: function (s) { return gateGap(s, GATE_HW); }
    });

    // sponsor hoardings — ONE canvas atlas of four boards, one merged draw
    var hoardTex = ctex(1024, 256, function (c, w, h) {
      var names = ["IRONJAW", "GRIT ENERGY", "BRAKKA MOTORS", "HALSEY BANK"];
      var bg = ["#12161d", "#7a1220", "#0d2a44", "#1c1a10"];
      var fg = ["#ffd24a", "#ffe8e8", "#8fd0ff", "#e8d79a"];
      for (var i = 0; i < 4; i++) {
        c.fillStyle = bg[i]; c.fillRect(i * 256, 0, 256, h);
        c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = 4;
        c.strokeRect(i * 256 + 6, 6, 244, h - 12);
        c.fillStyle = fg[i]; c.font = "bold 34px Arial";
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(names[i], i * 256 + 128, h / 2, 224);
      }
    });
    if (hoardTex) {
      var hq = new QuadBatch();
      // Match ringSolid's exact 4.5 m chord pitch (line 628) and pull 8 cm clear
      // of the bowl-front inner face (D0 - 0.70) so curved corner chords align 1:1
      // with zero wall protrusion.
      walkRing(D0 - 0.78, 4.5, function (s) {
        if (gateGap(s, GATE_HW + 1)) return;
        var cell = Math.min(3, (h01(s.x, s.z, 0xa17) * 4) | 0);
        hq.add(s.x, PY + FRONT_H * 0.55, s.z, s.len * 0.92, FRONT_H * 0.72,
               s.yaw + Math.PI, cell / 4 + 0.002, 0.02, (cell + 1) / 4 - 0.002, 0.98);
      });
      var hg = hq.geo();
      if (hg) {
        var hm = new THREE.Mesh(hg, new THREE.MeshLambertMaterial({ map: hoardTex }));
        hm.userData.arenaHoardings = true;
        V.add(hm);
      }
    }

    yield;
    // ============================================================ SEATING BOWL
    var seatRecords = [], seatCount = 0;       // {x,y,z,yaw,row,tier}: twelve thousand of them, let go once the crowd has its places
    // ---- SEAT GEOMETRY IS DECLARED, NOT GUESSED -----------------------------
    // The old seat was ONE 0.74-tall box whose TOP FACE was the seating surface,
    // and the spectator anchor sat on that top face with NOTHING declared — the
    // exact antipattern city/propuse.js names in propSeatRef ("a single tall
    // block whose top face IS the seating surface"). entities/character.js's V2
    // chair solve therefore never ran, the legacy squat pose did, and the body
    // folded on top of the block with its knees at its chest. That is the
    // owner's screenshot, and the cure is to draw a REAL seat and say so.
    //
    // READ the kit's number, never retype it (propuse.js's own doctrine): one
    // edit to SEAT_H there moves the mesh and the pose together.
    var SEAT_CUSH = (typeof CBZ.propSeatHeight === "function")
      ? +CBZ.propSeatHeight("seat") : 0.45;           // cushion top above the deck
    var SEAT_W = 0.50, SEAT_D = 0.46;                 // a real tip-up seat
    var SEAT_BACK_H = 0.44;                           // backrest above the cushion
    var SEAT_H = SEAT_CUSH;                           // legacy alias: anchor height
    // Seat-colour banding by TIER, so the owner can COUNT the tiers from inside
    // — that is the whole point of the ask. Families walk burgundy -> champagne ->
    // graphite as you climb, and every tier is one step along the family.
    var LOWER = [0x702235, 0x792536, 0x83293b];
    var UPPER = [0x222d3b, 0x27313f, 0x2e3744];
    var STRIPE = [0xb09b77, 0xbba683];
    function seatColour(row, x, z) {
      var t = tierOf(row);
      // every CROSS_EVERY-th tier is the contrast band that marks a concourse
      if (CROSS_EVERY > 1 && (t % CROSS_EVERY) === 0 && t > 0) return hpick(STRIPE, x, z, 0x51);
      return hpick(t * 2 < TIERS ? LOWER : UPPER, x, z, 0x52);
    }
    function notchRow(r) { return r >= NOTCH_LO && r <= NOTCH_HI; }
    // How many AABB wedges a corner arc needs at radial depth d so the wedge's
    // bulge never reaches into the next row. DERIVED from the tread, not tuned:
    // the sagitta of a chord subtending 2t at radius d is d(1-cos t), and we
    // allow at most 45% of a tread. Coarse near the floor, fine in the gods —
    // the old fixed W=6 was correct at d<=36 and wrong for a 20-tier bowl.
    function cornerSegs(d, tread) {
      var tol = tread * 0.45;
      var half = Math.acos(Math.max(-1, Math.min(1, 1 - Math.min(0.9, tol / Math.max(1, d)))));
      if (!(half > 1e-4)) return 12;
      return Math.max(3, Math.min(12, Math.ceil((Math.PI / 2) / (2 * half))));
    }

    // straight-side platform for one row, split around the vomitory notches
    function rowStraightPlats(side, dIn, dOut, top, cut) {
      var lo, hi, cuts = [], i;
      if (side === "xp" || side === "xn") { lo = CZ - B; hi = CZ + B; }
      else { lo = CX - A; hi = CX + A; }
      if (cut) {
        for (i = 0; i < VOMS.length; i++) {
          if (VOMS[i].side !== side) continue;
          var base = (side === "xp" || side === "xn") ? CZ : CX;
          cuts.push(base + VOMS[i].k);
        }
      }
      cuts.sort(function (a, b) { return a - b; });
      var spans = [], at = lo;
      for (i = 0; i < cuts.length; i++) {
        if (cuts[i] - VOM_HW > at) spans.push([at, cuts[i] - VOM_HW]);
        at = Math.max(at, cuts[i] + VOM_HW);
      }
      if (at < hi) spans.push([at, hi]);
      for (i = 0; i < spans.length; i++) {
        var a0 = spans[i][0], a1 = spans[i][1];
        if (side === "xp") plat(CX + A + dIn, a0, CX + A + dOut, a1, top);
        else if (side === "xn") plat(CX - A - dOut, a0, CX - A - dIn, a1, top);
        else if (side === "zp") plat(a0, CZ + B + dIn, a1, CZ + B + dOut, top);
        else plat(a0, CZ - B - dOut, a1, CZ - B - dIn, top);
      }
    }

    var SOLID_STAND = CFG.ARENA_STAND_SOLID !== false;
    var standColliders = 0;
    for (var r = 0; r < ROWS; r++) {
      yield;
      (function (r) {
        var df = deckFront(r), dd = deckDepth(r), dy = rowY(r), cut = notchRow(r);
        var vp = cut ? 1.8 : 7.0;      // fine sampling only where we must cut
        var tI = tierOf(r), first = tierFirst(r);

        // --- deck slab (visual)
        walkRing(df + dd / 2, vp, function (s) {
          if (cut && isStraight(s.side) && vomGap(s)) return;
          put("deck", { x: s.x, y: dy - 0.09, z: s.z, sx: s.len + 0.06, sy: 0.18, sz: dd, ry: s.yaw });
        });
        // --- deck platforms: straights exact, corners as wedge AABBs
        rowStraightPlats("xp", df, df + dd, dy, cut);
        rowStraightPlats("xn", df, df + dd, dy, cut);
        rowStraightPlats("zp", df, df + dd, dy, cut);
        rowStraightPlats("zn", df, df + dd, dy, cut);
        for (var ci = 0; ci < 4; ci++) {
          var ox = (ci === 0 || ci === 3) ? CX + A : CX - A;
          var oz = (ci === 0 || ci === 1) ? CZ + B : CZ - B;
          var a0 = ci * Math.PI / 2, W = cornerSegs(df + dd, treadOf(r)), st = (Math.PI / 2) / W;
          for (var w = 0; w < W; w++) {
            var mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
            for (var t = 0; t <= 3; t++) {
              var aa = a0 + st * (w + t / 3);
              var cc = Math.cos(aa), ss = Math.sin(aa);
              var xs = [ox + cc * df, ox + cc * (df + dd)], zs = [oz + ss * df, oz + ss * (df + dd)];
              for (var u = 0; u < 2; u++) {
                if (xs[u] < mnx) mnx = xs[u]; if (xs[u] > mxx) mxx = xs[u];
                if (zs[u] < mnz) mnz = zs[u]; if (zs[u] > mxz) mxz = zs[u];
              }
            }
            plat(mnx, mnz, mxx, mxz, dy);
          }
        }
        // --- riser face (row 0's riser IS the bowl-front wall, built above),
        //     plus a bright NOSING on the first row of every tier: that stripe
        //     is what makes 20 tiers countable from across the bowl.
        if (r > 0) {
          walkRing(df + 0.07, vp * (df + 0.07) / (df + dd / 2), function (s) {      // (in as many chords round a corner as the slab: with others the two cut through each other all along it)
            if (cut && isStraight(s.side) && vomGap(s)) return;
            // (it carries the slab, it does not stand in it: with the same front and the
            // same top the two greys of every row fought from one end of the bowl to the other)
            put("riser", { x: s.x, y: dy - 0.09 - RISE / 2, z: s.z, sx: s.len + 0.05, sy: RISE - 0.18, sz: 0.14, ry: s.yaw });
            if (first) put("rail", { x: s.x, y: dy - 0.018, z: s.z, sx: s.len + 0.05, sy: 0.06, sz: 0.19, ry: s.yaw });      // (12 mm over the tread)
          });
        }
        // --- seats: a real PAN at the declared cushion height plus a BACK.
        //     The pan is drawn only on the tiers you can walk up to and look at
        //     (a deliberate LOD — from tier 3 up all you ever see is seat backs,
        //     and every occupied seat is hidden by the body on it anyway).
        //
        //     THE SUPPORT NEVER LODS OUT. Every continuous run of up to three
        //     seats shares a rail mounted on a pedestal down to the row deck.
        //     This is how real beam-mounted arena seating carries load, and it
        //     removes the old 0.36-0.45 m air gap under every pan/back without
        //     spending one post per one of the 21k seats.
        var ds = df + dd - SEAT_D / 2 - 0.12;
        var panTier = tI < 3;
        var frameRuns = [], frameRun = [], frameSide = null;
        function closeFrameRun() {
          if (frameRun.length) frameRuns.push(frameRun);
          frameRun = []; frameSide = null;
        }
        walkRing(ds, PITCH, function (s) {
          if (aisleGap(s) || (cut && isStraight(s.side) && vomGap(s, VOM_HW + 0.4))) {
            closeFrameRun(); return;
          }
          if (frameSide !== s.side) closeFrameRun();
          frameSide = s.side;
          frameRun.push(s);
          var col = seatColour(r, s.x, s.z);
          // backrest — the seat's silhouette, rear of the pan, leaning back a touch
          put("seat", {
            x: s.x + s.nx * 0.19, y: dy + SEAT_CUSH + SEAT_BACK_H * 0.5, z: s.z + s.nz * 0.19,
            sx: SEAT_W, sy: SEAT_BACK_H, sz: 0.08, ry: s.yaw, rx: 0.105, c: col
          });
          if (panTier) {
            put("seat", {
              x: s.x, y: dy + SEAT_CUSH - 0.035, z: s.z,      // (its top a centimetre over the rail it is bolted to: the two shared one plane, in every seat of the bowl)
              sx: SEAT_W, sy: 0.09, sz: SEAT_D, ry: s.yaw, c: col
            });
          }
          if (tI === 0) {
            // Shared moulded arm between seats in the front bowl.
            put("seatframe", { x:s.x + s.nz*0.232, y:dy+SEAT_CUSH+0.165,
              z:s.z - s.nx*0.232, sx:0.046, sy:0.055, sz:0.42, ry:s.yaw });
          }
          seatRecords.push({ x: s.x, y: dy, z: s.z, yaw: s.yaw + Math.PI, row: r, tier: tI });
        });
        closeFrameRun();
        for (var fri = 0; fri < frameRuns.length; fri++) {
          var run = frameRuns[fri];
          for (var fj = 0; fj < run.length; fj += 3) {
            var fend = Math.min(run.length, fj + 3);
            var fx = 0, fz = 0, fnx = 0, fnz = 0, flen = 0;
            for (var fk = fj; fk < fend; fk++) {
              fx += run[fk].x; fz += run[fk].z;
              fnx += run[fk].nx; fnz += run[fk].nz;
              flen += run[fk].len;
            }
            var fcount = fend - fj, fn = Math.hypot(fnx, fnz) || 1;
            fx = fx / fcount + fnx / fn * 0.19;
            fz = fz / fcount + fnz / fn * 0.19;
            var fyaw = yawOf(fnx / fn, fnz / fn);
            var postH = Math.max(0.08, SEAT_CUSH - 0.10);
            // rail top meets the backrest bottom; pedestal top meets rail bottom
            put("seatframe", {
              x: fx, y: dy + SEAT_CUSH - 0.05, z: fz,
              sx: flen + 0.04, sy: 0.10, sz: 0.12, ry: fyaw
            });
            put("seatframe", {
              x: fx, y: dy + postH * 0.5, z: fz,
              sx: 0.12, sy: postH, sz: 0.12, ry: fyaw
            });
          }
        }
        // WHY THE SEATS THEMSELVES ARE NOT COLLIDERS — this was tried and the
        // MATH REFUSED IT, which is worth recording so nobody tries again.
        // Making each row's seat bank solid (so you cannot cross the rows, as
        // in a real bowl) needs a walkable strip left over on the tread. The
        // tread is 0.78-0.95 m and a bank has to be ~0.6 m thick to stop a
        // body; with a bank at the back of row r AND the back of row r-1 the
        // clear strip is ~0.26 m against a player capsule of RADIUS 0.55. The
        // player would be permanently wedged. A tread wide enough for solid
        // banks (>=1.7 m) is not a stadium rake. So the rows stay climbable
        // (0.42 riser, under physics.js's 0.45 STEP_UP — the bowl's original
        // contract, kept) and what gets colliders is the STRUCTURE you could
        // otherwise run through: the bowl front, every cross-aisle rail, the
        // top rail and the back wall — see the handrail block below, where all
        // three used to be put() decoration with no solid() at all.
      })(r);
    }

    yield;
    // ---------------- handrails: every cross-aisle + the front and the back ---
    // ALL THREE ARE REAL COLLIDERS. They used to be pure decoration — put()
    // only, no solid() — so you walked straight through the barrier at the top
    // of a 22 m bowl and off the front of the podium. The rail bar sits high
    // enough to vault nothing and is height-gated so it never affects anybody
    // on the deck below it.
    (function () {
      // THE RAIL MUST STOP AT THE AISLE, NOT AT THE NEAREST CHORD CENTRE.
      // This used to be ringSolid at a 5 m pitch that skipped a chord only
      // when its CENTRE fell inside an aisle (|key - aisle| < 0.95). The
      // chord centres on the +-x straights sit 1.2 m off every aisle, so each
      // 4.8 m chord ran straight ACROSS its aisle: every cross-aisle rail was
      // a wall at the head of every radial aisle, and the bowl could not be
      // climbed past a cross-aisle anywhere (it also clipped 1 m into the
      // mouth of each vomitory). Now the straights are cut into exact spans
      // between the openings, and a corner chord is skipped whenever any
      // part of it reaches the aisle (pad = half its own length).
      function railGap(s, pad, aisles) {
        if (aisles === "none") return false;
        if (aisles && aisleGap(s, pad)) return true;
        if (!isStraight(s.side)) return false;
        return vomGap(s, VOM_HW + 0.4 + pad) || gateGap(s, GATE_HW + 0.6 + pad);
      }
      function railRing(d, baseY, h, guard, aisles) {
        var sides = ["xp", "zp", "xn", "zn"];
        var spans = [];
        for (var si = 0; si < sides.length; si++) {
          let cur = null;
          runStraight(sides[si], d, 0.25, function (s) {
            if (railGap(s, 0, aisles)) { cur = null; return; }
            var lo = s.key - s.len / 2, hi = s.key + s.len / 2;
            if (!cur) { cur = { side: s.side, lo: lo, hi: hi, s: s }; spans.push(cur); }
            else { cur.lo = Math.min(cur.lo, lo); cur.hi = Math.max(cur.hi, hi); }
          });
        }
        for (var ci = 0; ci < 4; ci++) {
          runCorner(ci, d, 2.6, function (s) {
            if (railGap(s, s.len / 2, aisles)) return;
            spans.push({ chord: s });
          });
        }
        var before = colliders.length;
        for (var i = 0; i < spans.length; i++) {
          var sp = spans[i], cx, cz, len, yaw;
          if (sp.chord) { cx = sp.chord.x; cz = sp.chord.z; len = sp.chord.len; yaw = sp.chord.yaw; }
          else {
            var mid = (sp.lo + sp.hi) / 2; len = sp.hi - sp.lo; yaw = sp.s.yaw;
            var ss = sp.side;
            cx = (ss === "xp" || ss === "xn") ? sp.s.x : mid;
            cz = (ss === "xp" || ss === "xn") ? mid : sp.s.z;
          }
          if (len < 0.2) continue;
          put("rail", { x: cx, y: baseY + h, z: cz, sx: len + 0.05, sy: 0.09, sz: 0.09, ry: yaw });
          var posts = Math.max(1, Math.round(len / 2.6));
          for (var pi = 0; pi <= posts; pi++) {
            var f = pi / posts - 0.5;
            var tx = Math.cos(yaw) * f * len, tz = -Math.sin(yaw) * f * len;
            put("steel", { x: cx + tx, y: baseY + h / 2, z: cz + tz, sx: 0.08, sy: h, sz: 0.08, ry: yaw });
          }
          // Height gated to the rail band, so a body on the deck BELOW it is
          // untouched; one box per span, not one per baluster.
          if (guard && SOLID_STAND) solidBox(cx, cz, len / 2, 0.12, yaw, baseY, baseY + h + 0.5);
        }
        standColliders += colliders.length - before;
      }
      // the front of row 0 — a 4.2 m drop onto the arena floor without it
      // No gaps at all here: no aisle or vomitory reaches down past row 0,
      // and the old aisle/vomitory skips opened 2-5 m holes in the only
      // thing between row 0 and a 4.2 m drop onto the arena floor.
      railRing(deckFront(0) - 0.14, rowY(0), 1.06, true, "none");
      // one at EVERY cross-aisle, not just the single old XROW — open at
      // every radial aisle, which is how you climb on past it
      for (var r2 = 1; r2 < ROWS; r2++) {
        if (crossRow(r2)) railRing(deckFront(r2) - 0.12, rowY(r2), 0.98, true, true);
      }
      // The guard stands ON the final deck. At D_TOP + 0.25 its feet were
      // already beyond that deck's rear edge, leaving seven floating rail
      // components around the bowl.
      railRing(D_TOP - 0.08, TOP_Y, 1.04, false, true);
      // Solid back wall behind the top row — you cannot step off the bowl.
      // IT USED TO BE DRAWN AS NOTHING AT ALL. `mesh: false` on a ring that
      // has no other geometry standing in it is the literal definition of an
      // invisible wall: 32 colliders, 92 m2, a metre and a half tall, in open
      // air at the back of the gods. The guard rail one line up is a BAR on
      // posts at a different radius, so it never covered this. Drawing it
      // costs nothing new — ringSolid flushes into the same instanced
      // concrete pool every other band in this bowl already uses.
      ringSolid(D_TOP + 0.62, 0.6, TOP_Y, TOP_Y + 1.4, { pitch: 5.0, pool: "concrete" });
    })();

    yield;
    // ---------------- aisle step treads (two half-risers per row) ------------
    // Each tread is its own platform at its drawn top: they stand 0.105 and
    // 0.315 above the row deck, and with only the deck registered your feet
    // were inside them. Tread depth comes from treadOf(r), so the steps stay
    // glued to a variable rake instead of a frozen 1.30.
    yield;
    (function () {
      function aisleSteps(side, key) {
        for (var r2 = 1; r2 < ROWS; r2++) {
          // r2's treads stand on the back of row r2-1's deck, so they go where
          // THAT deck is cut. (Keyed on r2 they floated over the notch at
          // NOTCH_HI+1 and were missing on the last intact row below it.)
          if (notchRow(r2 - 1)) {
            // this aisle is interrupted by its vomitory notch
            var skip = false;
            for (var vi = 0; vi < VOMS.length; vi++) {
              var base = (side === "xp" || side === "xn") ? CZ : CX;
              if (VOMS[vi].side === side && Math.abs(key - (base + VOMS[vi].k)) < VOM_HW) { skip = true; break; }
            }
            if (skip) continue;
          }
          var TR = treadOf(r2);
          var df = deckFront(r2), yb = rowY(r2), mid = df - TR / 2;
          for (var h = 0; h < 2; h++) {
            var dstep = mid + (h ? TR * 0.25 : -TR * 0.25);
            var yy = yb - RISE + RISE * (h ? 0.75 : 0.25);
            var p = straightPoint(side, dstep, key);
            put("concrete", {
              x: p.x, y: yy - 0.1, z: p.z, sx: AISLE_H * 2 - 0.1, sy: 0.2,
              sz: TR * 0.5, ry: yawOf(p.nx, p.nz)
            });
            // straights only, so the tread is axis-aligned: radial half TR/4
            var hr = TR * 0.25, ht = AISLE_H - 0.05;
            if (p.nx) plat(p.x - hr, p.z - ht, p.x + hr, p.z + ht, yy);
            else plat(p.x - ht, p.z - hr, p.x + ht, p.z + hr, yy);
          }
        }
      }
      var i;
      for (i = 0; i < AIS_X.length; i++) { aisleSteps("xp", CZ + AIS_X[i]); aisleSteps("xn", CZ + AIS_X[i]); }
      for (i = 0; i < AIS_Z.length; i++) { aisleSteps("zp", CX + AIS_Z[i]); aisleSteps("zn", CX + AIS_Z[i]); }
    })();

    yield;
    // ---------------- aisle LINKS (CBZ.stairs) --------------------------------
    // The rows are 0.42 apart, so a body already walks an aisle deck to deck;
    // what nobody could do was PLAN it — navgrid is 2-D, and a steward sent
    // from the vomitory landing to row 30 stood under it. Each radial aisle is
    // registered as one link per band between walkable levels (row 0, every
    // cross-aisle, the top row), so CBZ.stairs.route chains vomitory ->
    // landing -> aisle -> cross-aisle -> aisle. An aisle that carries a
    // vomitory is skipped through its notch band (rows XROW+1..XROW+2 are
    // cut there; that stretch is the tunnel mouth, not an aisle).
    yield;
    (function () {
      if (!CBZ.stairs) return;
      var stops = [0];
      for (var r3 = 1; r3 < ROWS - 1; r3++) if (crossRow(r3)) stops.push(r3);
      stops.push(ROWS - 1);
      function aisleLinks(ptAt, hasVom) {
        for (var b = 0; b + 1 < stops.length; b++) {
          var r0 = stops[b], r1 = stops[b + 1];
          if (hasVom && r0 === XROW) continue;
          var path = [];
          for (var r4 = r0; r4 <= r1; r4++) {
            var p = ptAt(deckFront(r4) + deckDepth(r4) * (r4 === r0 ? 0.5 : 0.35));
            path.push({ x: p.x, y: rowY(r4), z: p.z });
          }
          CBZ.stairs.link({ path: path, width: AISLE_H * 2, kind: "aisle", owner: V });
        }
      }
      function vomOn(side, key) {
        for (var vi = 0; vi < VOMS.length; vi++) {
          var base = (side === "xp" || side === "xn") ? CZ : CX;
          if (VOMS[vi].side === side && Math.abs(key - (base + VOMS[vi].k)) < VOM_HW) return true;
        }
        return false;
      }
      [["xp", AIS_X, CZ], ["xn", AIS_X, CZ], ["zp", AIS_Z, CX], ["zn", AIS_Z, CX]].forEach(function (sd) {
        sd[1].forEach(function (off) {
          var key = sd[2] + off;
          aisleLinks(function (d) { return straightPoint(sd[0], d, key); }, vomOn(sd[0], key));
        });
      });
      for (var ci = 0; ci < 4; ci++) {
        var ox = (ci === 0 || ci === 3) ? CX + A : CX - A;
        var oz = (ci === 0 || ci === 1) ? CZ + B : CZ - B;
        var am = ci * Math.PI / 2 + Math.PI / 4;
        (function (ox, oz, c, s) {
          aisleLinks(function (d) { return { x: ox + c * d, z: oz + s * d }; }, false);
        })(ox, oz, Math.cos(am), Math.sin(am));
      }
    })();

    yield;
    // =========================================================== UNDER-STAND
    // Rear skirt wall closing the under-stand volume, with vomitory + main-gate
    // openings. Everything behind the bowl front is sealed except those tunnels.
    // THE ROOMS UNDER THE STANDS. The concourse used to be a 7 m corridor
    // between this 20 m dark wall and the facade with nothing in it: no food,
    // no toilets, no locker rooms, no first aid, in a 20-tier arena. Real
    // arenas put all of that exactly here, in the void under the back rows.
    // Each room takes a run of the skirt wall between two chord joints (the
    // wall's 4 m pitch, so it never cuts a chord in half) and stands back from
    // the vomitory and gate tunnel walls beside it. `lo` / `hi` are how far
    // the room's own side walls stand in from those joints.
    var ROOMS = [
      { side: "xn", a0: CZ - 16, a1: CZ - 4, lo: 1.1, hi: 1.3, kind: "food", sign: 0 },
      { side: "xn", a0: CZ + 4, a1: CZ + 16, lo: 1.3, hi: 1.1, kind: "wc" },
      { side: "zp", a0: CX - 7.5, a1: CX + 7.5, lo: 1.5, hi: 1.5, kind: "food", sign: 1 },
      { side: "zn", a0: CX - 7.5, a1: CX + 7.5, lo: 1.5, hi: 1.5, kind: "wc" },
      { side: "xp", a0: CZ + 8, a1: CZ + 24, lo: 1.1, hi: 0.4, kind: "locker", corner: "red" },
      { side: "xp", a0: CZ - 24, a1: CZ - 8, lo: 0.4, hi: 1.1, kind: "locker", corner: "blue" },
      { side: "xp", a0: CZ - 4, a1: CZ + 4, lo: 1.2, hi: 1.2, kind: "aid" }
    ];
    function roomGap(s) {
      if (!isStraight(s.side)) return false;
      for (var i = 0; i < ROOMS.length; i++) {
        var r = ROOMS[i];
        if (r.side === s.side && s.key > r.a0 && s.key < r.a1) return true;
      }
      return false;
    }
    ringSolid(D_BACK, 1.0, PY, TOP_Y + 0.6, {
      pitch: 4.0, pool: "steel",
      skip: function (s) { return (isStraight(s.side) && vomGap(s, VOM_HW + 0.2)) || gateGap(s, GATE_HW + 0.2) || roomGap(s); }
    });

    yield;
    // ------------------------------------------------ vomitory ramps + walls
    yield;
    (function () {
      function vomFlight(a, ya, b, yb) {
        var f = CBZ.stairs && CBZ.stairs.flight({
          bottom: { x: a.x, y: ya, z: a.z }, top: { x: b.x, y: yb, z: b.z },
          width: VOM_HW * 2, overlap: 0.3, owner: V, plats: platforms, kind: "ramp"
        });
        if (f && f.plat) f.plat.ref = V;
        // the floor you walk on, drawn: yaw to the down-slope direction, then
        // pitch about the tunnel's own side-to-side axis (eo "YXZ")
        var run = Math.hypot(b.x - a.x, b.z - a.z), len = Math.hypot(run, yb - ya);
        put("concrete", {
          x: (a.x + b.x) / 2, y: (ya + yb) / 2 - 0.12, z: (a.z + b.z) / 2,
          sx: VOM_HW * 2, sy: 0.24, sz: len,
          ry: yawOf((a.x - b.x) / run, (a.z - b.z) / run),
          rx: Math.atan2(yb - ya, run), eo: "YXZ"
        });
      }
      for (var i = 0; i < VOMS.length; i++) {
        var v = VOMS[i], side = v.side;
        var base = (side === "xp" || side === "xn") ? CZ : CX;
        var k = base + v.k;
        var pIn = straightPoint(side, VOM_D_IN, k), pOut = straightPoint(side, VOM_D_OUT, k);
        var pCov = straightPoint(side, VOM_D_COVER, k);
        var yaw = yawOf(pIn.nx, pIn.nz);

        // Wall heights are split at the notch: inside the cut they guard up to
        // just under row NOTCH_HI+1's deck; under the covered run they stop at
        // 2.9 so nobody walking the intact rows ABOVE the tunnel is blocked by
        // an invisible slab.
        var yNotch = CROSS_Y + 1.2;
        // LANDING: the cross-aisle deck is CUT at the vomitory (that cut is what
        // lets the tunnel surface), so the ramp used to end on a seam with a
        // hole the width of the tunnel beside it. One flat platform over the
        // cut, at the cross-aisle's own height, closes it.
        var pLand = straightPoint(side, deckFront(XROW) + deckDepth(XROW), k);
        if (side === "xp" || side === "xn") {
          plat(Math.min(pIn.x, pLand.x), k - VOM_HW, Math.max(pIn.x, pLand.x), k + VOM_HW, CROSS_Y);
        } else {
          plat(k - VOM_HW, Math.min(pIn.z, pLand.z), k + VOM_HW, Math.max(pIn.z, pLand.z), CROSS_Y);
        }
        // THE WALK-UP. The old ramp record ran from the concourse all the way
        // to the FRONT of the cross-aisle (VOM_D_IN), i.e. its last 2.8 m lay
        // UNDER the landing above: at the landing's back edge the ramp was
        // 0.61 m below it (> STEP_UP 0.45), so you walked on under the
        // cross-aisle deck and popped up mid-landing, and on the way down you
        // dropped 0.61 off its back edge. It was also drawn as NOTHING (no
        // mesh: an invisible floor). Now flight 1 keeps the old line from the
        // concourse to the tunnel mouth (VOM_D_COVER, where 2.09 m under the
        // deck above is the tightest headroom), flight 2 climbs the open notch
        // to the landing's BACK edge at CROSS_Y, so ramp and landing meet at
        // one height. Both are CBZ.stairs flights (AI links included).
        var yCov = PY + (CROSS_Y - PY) * (VOM_D_OUT - VOM_D_COVER) / (VOM_D_OUT - VOM_D_IN);
        var pTop = straightPoint(side, deckFront(XROW) + deckDepth(XROW), k);
        vomFlight(pOut, PY, pCov, yCov);
        vomFlight(pCov, yCov, pTop, CROSS_Y);
        if (side === "xp" || side === "xn") {
          solid(pCov.x, k - VOM_HW - 0.55, pIn.x, k - VOM_HW, PY, yNotch);
          solid(pCov.x, k + VOM_HW, pIn.x, k + VOM_HW + 0.55, PY, yNotch);
        } else {
          solid(k - VOM_HW - 0.55, pCov.z, k - VOM_HW, pIn.z, PY, yNotch);
          solid(k + VOM_HW, pCov.z, k + VOM_HW + 0.55, pIn.z, PY, yNotch);
        }
        // notch cheek walls (visible inside the cut)
        var midNotchX = (pIn.x + pCov.x) / 2, midNotchZ = (pIn.z + pCov.z) / 2;
        var notchLen = Math.hypot(pCov.x - pIn.x, pCov.z - pIn.z);
        var tanX = -pIn.nz, tanZ = pIn.nx;
        for (var sg = -1; sg <= 1; sg += 2) {
          put("dark", { x: midNotchX + tanX * sg * (VOM_HW + 0.27), y: CROSS_Y - 0.6,
                        z: midNotchZ + tanZ * sg * (VOM_HW + 0.27),
                        sx: 0.54, sy: 2.4, sz: notchLen + 0.024, ry: yaw });      // (its end a finger before the row it cuts)
        }
        // The COVERED run climbs with the ramp, so its roof and cheeks are
        // STEPPED (four level segments) rather than one slab — a flat roof at a
        // fixed height would slice straight through the rising ramp deck.
        var SEGS = 4, segL = (VOM_D_OUT - VOM_D_COVER) / SEGS;
        for (var q = 0; q < SEGS; q++) {
          var dA = VOM_D_OUT - q * segL, dB = dA - segL, dM = (dA + dB) / 2;
          var yRampB = PY + (CROSS_Y - PY) * (VOM_D_OUT - dB) / (VOM_D_OUT - VOM_D_IN);
          // the roof stays inside the lowest row deck over it: at the mouth it
          // stood 0.27 proud of row NOTCH_HI+1, where people walk and sit
          var rowOver = rowY(rowAtD(dB)) - 0.09 - 0.16;
          var roofY = Math.min(yRampB + 2.55, rowOver);
          var pM = straightPoint(side, dM, k);
          put("steel", { x: pM.x, y: roofY, z: pM.z, sx: VOM_HW * 2 + 1.1, sy: 0.32, sz: segL + 0.1, ry: yaw });
          for (var sg2 = -1; sg2 <= 1; sg2 += 2) {
            put("dark", { x: pM.x + tanX * sg2 * (VOM_HW + 0.27), y: (PY + roofY) / 2,
                          z: pM.z + tanZ * sg2 * (VOM_HW + 0.27),
                          sx: 0.54, sy: roofY - PY, sz: segL + 0.08, ry: yaw });      // (its ends a centimetre inside the roof's)
          }
          if (side === "xp" || side === "xn") {
            var xA = straightPoint(side, dA, k).x, xB = straightPoint(side, dB, k).x;
            solid(xA, k - VOM_HW - 0.55, xB, k - VOM_HW, PY, roofY);
            solid(xA, k + VOM_HW, xB, k + VOM_HW + 0.55, PY, roofY);
          } else {
            var zA = straightPoint(side, dA, k).z, zB = straightPoint(side, dB, k).z;
            solid(k - VOM_HW - 0.55, zA, k - VOM_HW, zB, PY, roofY);
            solid(k + VOM_HW, zA, k + VOM_HW + 0.55, zB, PY, roofY);
          }
        }
        // a lit mouth so the notch reads from across the bowl
        // End exactly on the two cheek walls (inner faces at +/- VOM_HW).
        // The old 1.9 multiplier stopped 0.11 m short at each end.
        put("lamp", { x: pIn.x - pIn.nx * 0.4, y: CROSS_Y + 0.5, z: pIn.z - pIn.nz * 0.4,
                      sx: VOM_HW * 2.0, sy: 0.12, sz: 0.12, ry: yaw });
      }
    })();

    yield;
    // ------------------------------------------- grand west entrance tunnel
    // Runs flat at floor level from outside the facade, under the -x stand,
    // through the bowl-front opening and onto the arena floor. The causeway
    // arrives on this axis, so this is the walk-in every player takes.
    yield;
    (function () {
      var xOuter = CX - A - D_FACE - 6, xInner = CX - A - D0 + 0.5;
      var midX = (xOuter + xInner) / 2, lenX = Math.abs(xInner - xOuter);
      // y1 stops just UNDER row 0's deck (PY + FRONT_H) so a spectator walking
      // the rows above the tunnel never hits an invisible wall.
      solid(xOuter, CZ - GATE_HW - 0.9, xInner, CZ - GATE_HW, PY, PY + FRONT_H - 0.1);
      solid(xOuter, CZ + GATE_HW, xInner, CZ + GATE_HW + 0.9, PY, PY + FRONT_H - 0.1);
      put("dark", { x: midX, y: PY + 1.7, z: CZ - GATE_HW - 0.45, sx: lenX, sy: 3.4, sz: 0.9 });
      put("dark", { x: midX, y: PY + 1.7, z: CZ + GATE_HW + 0.45, sx: lenX, sy: 3.4, sz: 0.9 });
      put("steel", { x: midX, y: PY + 3.6, z: CZ, sx: lenX, sy: 0.4, sz: GATE_HW * 2 + 1.8 });
      // portal arch on the facade + up-lights along the walk
      put("concrete", { x: xOuter, y: PY + 4.4, z: CZ, sx: 1.8, sy: 1.8, sz: GATE_HW * 2 + 3.6 });
      put("concrete", { x: xOuter, y: PY + 2.1, z: CZ - GATE_HW - 1.4, sx: 1.8, sy: 4.2, sz: 1.8 });
      put("concrete", { x: xOuter, y: PY + 2.1, z: CZ + GATE_HW + 1.4, sx: 1.8, sy: 4.2, sz: 1.8 });
      solid(xOuter - 0.9, CZ - GATE_HW - 2.3, xOuter + 0.9, CZ - GATE_HW - 0.5, PY, PY + 4.2);
      solid(xOuter - 0.9, CZ + GATE_HW + 0.5, xOuter + 0.9, CZ + GATE_HW + 2.3, PY, PY + 4.2);
      for (var i = 0; i < 9; i++) {
        var lx = xOuter + (i + 0.5) * (lenX / 9);
        put("lamp", { x: lx, y: PY + 3.32, z: CZ, sx: 1.1, sy: 0.1, sz: 1.1 });
      }
    })();

    yield;
    // ================================================================ FACADE
    function facadePortal(s) {
      if (gateGap(s, GATE_HW + 1.4)) return true;
      if (s.side === "xp" && Math.abs(s.key - CZ) < 4.2) return true;
      if (s.side === "zp" && Math.abs(s.key - CX) < 4.2) return true;
      if (s.side === "zn" && Math.abs(s.key - CX) < 4.2) return true;
      return false;
    }
    ringSolid(D_OUT + 1.0, 2.0, PY, ROOF_Y, { pitch: 5.0, pool: "concrete", skip: facadePortal });
    var openHW = {};                       // how wide each way in came out, chord by chord (half)
    // lintels ABOVE each portal so the facade reads continuous over the openings
    walkRing(D_OUT + 1.0, 5.0, function (s) {
      if (!facadePortal(s)) return;
      openHW[s.side] = Math.max(openHW[s.side] || 0, Math.abs(s.key - (s.side.charAt(0) === "x" ? CZ : CX)) + s.len / 2);
      var y0 = PY + 5.6;
      put("concrete", { x: s.x, y: (y0 + ROOF_Y) / 2, z: s.z, sx: s.len + 0.1, sy: ROOF_Y - y0, sz: 2.0, ry: s.yaw });
    });
    // vertical fins
    walkRing(D_OUT + 2.15, 4.0, function (s) {
      if (openHW[s.side] && Math.abs(s.key - (s.side.charAt(0) === "x" ? CZ : CX)) < openHW[s.side] + 0.9) return;
      put("steel", { x: s.x, y: (PY + ROOF_Y) / 2, z: s.z, sx: 0.5, sy: ROOF_Y - PY, sz: 0.6, ry: s.yaw });
    });
    // the drum's base and two bands of glass behind the fins: the concourse and the club level
    walkRing(D_FACE + 0.06, 5.0, function (s) {
      var band = function (pool, y0, y1, t) { put(pool, { x: s.x, y: (y0 + y1) / 2, z: s.z, sx: s.len + 0.02, sy: y1 - y0, sz: t, ry: s.yaw }); };      // (a finger short of the wall's own chord, whose end it would share)
      if (!facadePortal(s)) { band("dark", PY, PY + 0.9, 0.24); band("lampbox", PY + 2.2, PY + 4.6, 0.1); band("steel", PY + 2.05, PY + 2.2, 0.3); }
      if (ROOF_Y - PY > 9.5) { band("lampbox", PY + 6.6, PY + 8.4, 0.1); band("steel", PY + 6.45, PY + 6.6, 0.3); }
    });
    // each side way in: a steel head and jambs, a canopy on four rods, lamps in its soffit
    [["xp", CZ], ["zp", CX], ["zn", CX]].forEach(function (g) {
      var H = openHW[g[0]], B = function (pool, k, d, y, along, h, deep) {
        var p = straightPoint(g[0], d, g[1] + k), x = p.nx !== 0;
        put(pool, { x: p.x, y: PY + y, z: p.z, sx: x ? deep : along, sy: h, sz: x ? along : deep });
      };
      for (var s = -1; s <= 1; s += 2) B("steel", s * (H + 0.24), D_FACE + 0.3, 2.9, 0.5, 5.8, 0.8);
      B("steel", 0, D_FACE + 0.3, 5.75, 2 * H + 1, 0.5, 0.8);
      B("dark", 0, D_FACE + 1.7, 4.7, 2 * H + 1.6, 0.22, 3.4);
      B("rail", 0, D_FACE + 3.43, 4.7, 2 * H + 1.7, 0.5, 0.08);
      for (var i = -3; i <= 3; i += 2) { B("lamp", i * H * 0.27, D_FACE + 1.7, 4.57, 1.0, 0.06, 0.4); B("steel", i * (H + 0.4) / 3, D_FACE + 3.1, 5.35, 0.07, 1.1, 0.07); }
      B("steel", 0, D_FACE + 3.1, 5.92, 2 * H + 0.9, 0.1, 0.1);
      for (var j = -1; j <= 1; j += 2) B("steel", j * (H + 0.4), D_FACE + 1.8, 5.92, 0.1, 0.1, 2.7);
    });
    // parapet
    walkRing(D_OUT + 1.0, 6.0, function (s) {
      put("dark", { x: s.x, y: ROOF_Y + 0.9, z: s.z, sx: s.len + 0.1, sy: 1.8, sz: 2.3, ry: s.yaw });
    });
    // LOS proxies — the facade, made opaque to every sight query in the game.
    // The straights are one slab each; the CORNERS are walked, because a corner
    // here is a quarter-arc of radius df2 and df2 rides the bowl (60.7 m at 20
    // tiers, so 95 m of arc per corner — see ARENA_LOS_FULL for the measurement
    // and for what the old single 11 x 11 block per corner left open). Both the
    // arc walk and the box height come from the same plan values the facade
    // geometry above is built from, so the proxy cannot drift from the wall.
    // ~36 invisible boxes, still nothing next to the losgrid's 17k meshes.
    yield;
    (function () {
      var df2 = D_OUT + 1;
      var full = CFG.ARENA_LOS_FULL !== false;
      var LH = full ? (ROOF_Y - PY) : 16;          // facade height, not a typed 16
      var LY = PY + LH / 2;
      losBox(CX + A + df2, LY, CZ, 2.4, LH, 2 * B);
      losBox(CX - A - df2, LY, CZ, 2.4, LH, 2 * B);
      losBox(CX, LY, CZ + B + df2, 2 * A, LH, 2.4);
      losBox(CX, LY, CZ - B - df2, 2 * A, LH, 2.4);
      if (full) {
        // Walk each corner arc with the SAME helper the facade ring uses. Each
        // sample is an oriented chord; losBox is axis-aligned, so take the
        // chord's AABB exactly the way ringSolid does for its colliders.
        for (var ci = 0; ci < 4; ci++) {
          runCorner(ci, df2, 12.0, function (s) {
            var c = Math.abs(Math.cos(s.yaw)), sn = Math.abs(Math.sin(s.yaw));
            var hx = s.len / 2, hz = 1.2;
            losBox(s.x, LY, s.z, 2 * (hx * c + hz * sn), LH, 2 * (hx * sn + hz * c));
          });
        }
      } else {
        var q = df2 * 0.7071;
        losBox(CX + A + q, LY, CZ + B + q, 11, LH, 11);
        losBox(CX - A - q, LY, CZ + B + q, 11, LH, 11);
        losBox(CX + A + q, LY, CZ - B - q, 11, LH, 11);
        losBox(CX - A - q, LY, CZ - B - q, 11, LH, 11);
      }
      // NOTE: deliberately NO blocker over the seating mass itself. A slab
      // there would make every spectator in the bowl unshootable from the
      // floor (losgrid is front-face-only, so it blocks from outside but not
      // from inside), which is worse than letting a stray round cross the bowl.
    })();

    yield;
    // ---------------------------------------- rear concourse: roof + columns
    walkRing(D_OUT - CONC / 2, 7.0, function (s) {
      put("concrete", { x: s.x, y: CONC_CEIL, z: s.z, sx: s.len + 0.1, sy: 0.35, sz: CONC + 0.9, ry: s.yaw });      // (its edges inside the walls, not in their faces)
    });
    walkRing(D_OUT - 1.7, 9.0, function (s) {
      // never drop a column into a tunnel mouth
      if (isStraight(s.side) && (vomGap(s, VOM_HW + 1.2) || gateGap(s, GATE_HW + 1.2) || facadePortal(s))) return;
      put("steel", { x: s.x, y: (PY + CONC_CEIL) / 2, z: s.z, sx: 0.7, sy: CONC_CEIL - PY, sz: 0.7, ry: s.yaw });
      solid(s.x - 0.45, s.z - 0.45, s.x + 0.45, s.z + 0.45, PY, CONC_CEIL);
    });

    yield;
    // ------------------------------------- rooms under the stands (ROOMS above)
    // Each room is drawn in its own frame: u = metres in from the skirt
    // wall's inner face (toward the floor), v = the coordinate along the
    // straight, y = metres above the concourse floor. The skirt chords the
    // room replaced are rebuilt here as a front wall with real openings: a
    // door you walk through, a serving hatch over a counter.
    yield;
    (function () {
      var RD = 6.5, RH = 3.4, OPEN_TOP = 2.5, WALL_TOP = TOP_Y + 0.6 - PY;
      var signs = [];
      function RB(pool, side, d0, d1, k0, k1, y0, y1, o) {
        var p0 = straightPoint(side, d0, k0), p1 = straightPoint(side, d1, k1);
        var x0 = Math.min(p0.x, p1.x), x1 = Math.max(p0.x, p1.x);
        var z0 = Math.min(p0.z, p1.z), z1 = Math.max(p0.z, p1.z);
        var it = { x: (x0 + x1) / 2, y: PY + (y0 + y1) / 2, z: (z0 + z1) / 2, sx: x1 - x0, sy: y1 - y0, sz: z1 - z0 };
        if (o && o.c != null) it.c = o.c;
        else if (pool === "tile") it.c = 0xd9dde0;
        put(pool, it);
        if (o && o.solid) solid(x0, z0, x1, z1, PY + y0, PY + y1);
      }
      function room(R) {
        var side = R.side, dB = D_BACK - 0.5;
        var vi0 = R.a0 + R.lo, vi1 = R.a1 - R.hi;
        var out = straightPoint(side, 0, 0);
        var yaw = yawOf(out.nx, out.nz);
        // the room's own box: u0..u1 in, v0..v1 along, y0..y1 up
        function B(pool, u0, u1, v0, v1, y0, y1, o) { RB(pool, side, dB - Math.max(u0, u1), dB - Math.min(u0, u1), Math.min(v0, v1), Math.max(v0, v1), y0, y1, o); }
        function S(u0, u1, v0, v1, y0, y1) {          // collider only
          var p0 = straightPoint(side, dB - Math.max(u0, u1), Math.min(v0, v1)), p1 = straightPoint(side, dB - Math.min(u0, u1), Math.max(v0, v1));
          solid(Math.min(p0.x, p1.x), Math.min(p0.z, p1.z), Math.max(p0.x, p1.x), Math.max(p0.z, p1.z), PY + y0, PY + y1);
        }
        function sign(cell, v, y, w, h) {
          var p = straightPoint(side, D_BACK + 0.5 + 0.13, v);     // proud of the sign band (which stands to +0.08)
          signs.push({ x: p.x, y: PY + y, z: p.z, w: w, h: h, yaw: yaw, cell: cell });
        }
        var open = [];                     // {v0, v1, y0, y1}
        function door(v0, v1) { open.push({ v0: v0, v1: v1, y0: 0, y1: 2.3 }); }
        function hatch(v0, v1) { open.push({ v0: v0, v1: v1, y0: 1.05, y1: 2.3 }); }

        // ---- what is in it (also decides the openings) ----
        var kids = [];                     // deferred so `open` is complete before the wall is cut
        if (R.kind === "food") {
          var h0 = vi0 + 1.6, h1 = vi1 - 0.3;
          door(vi0 + 0.3, vi0 + 1.25);
          hatch(h0, h1);
          sign(R.sign ? 1 : 0, (h0 + h1) / 2, 2.9, Math.min(7.5, h1 - h0), 0.62);
          sign(7, vi0 + 0.78, 2.62, 1.0, 0.24);
          kids.push(function () {
            B("wood", -1.25, 0.45, h0, h1, 1.0, 1.06, { solid: true });                 // the counter, through the wall
            B("steel", -1.22, -1.0, h0, h1, 2.3, 2.5);                                   // roller-shutter box
            for (var tl = h0 + 1.0; tl < h1 - 0.4; tl += 2.4) {                           // tills
              B("dark", 0.05, 0.4, tl - 0.17, tl + 0.17, 1.06, 1.13);
              B("dark", 0.2, 0.24, tl - 0.17, tl + 0.17, 1.13, 1.42);
              B("lamp", 0.19, 0.2, tl - 0.15, tl + 0.15, 1.16, 1.4);
            }
            B("steel", RD - 0.75, RD, vi0 + 0.2, vi1 - 1.8, 0, 0.92, { solid: true });     // back counter
            B("steel", RD - 0.78, RD, vi0 + 0.2, vi1 - 1.8, 0.92, 0.96);
            B("steel", RD - 0.95, RD, vi0 + 0.2, vi1 - 1.8, 2.55, 3.0);                  // extract hood
            var v = vi0 + 0.5, kit = 0;
            while (v < vi1 - 2.6) {
              var t = kit % 5;
              if (t === 0) {                                                             // griddle
                B("dark", RD - 0.7, RD - 0.05, v, v + 0.9, 0.96, 1.02);
                B("steel", RD - 0.12, RD, v, v + 0.9, 1.02, 1.3);
                v += 1.05;
              } else if (t === 1) {                                                      // twin fryer
                B("steel", RD - 0.7, RD - 0.05, v, v + 0.6, 0.96, 1.3);
                B("dark", RD - 0.6, RD - 0.15, v + 0.05, v + 0.27, 1.3, 1.31);
                B("dark", RD - 0.6, RD - 0.15, v + 0.33, v + 0.55, 1.3, 1.31);
                v += 0.75;
              } else if (t === 2) {                                                      // drinks fountain
                B("steel", RD - 0.55, RD - 0.05, v, v + 0.7, 0.96, 1.62);
                for (var nz = 0; nz < 4; nz++) B("tile", RD - 0.62, RD - 0.55, v + 0.1 + nz * 0.15, v + 0.15 + nz * 0.15, 1.25, 1.33);
                B("dark", RD - 0.6, RD - 0.3, v + 0.05, v + 0.65, 0.97, 0.99);
                v += 0.85;
              } else if (t === 3) {                                                      // beer taps
                B("steel", RD - 0.4, RD - 0.3, v, v + 0.9, 0.96, 1.36);
                B("steel", RD - 0.45, RD - 0.25, v, v + 0.9, 1.36, 1.42);
                for (var tp = 0; tp < 4; tp++) B("rail", RD - 0.5, RD - 0.44, v + 0.12 + tp * 0.22, v + 0.17 + tp * 0.22, 1.3, 1.52);
                B("dark", RD - 0.65, RD - 0.25, v, v + 0.9, 0.96, 0.98);
                v += 1.05;
              } else {                                                                   // popcorn machine
                B("banner", RD - 0.6, RD - 0.1, v, v + 0.6, 0.96, 1.04, { c: 0xb8202c });
                B("glass", RD - 0.58, RD - 0.12, v + 0.02, v + 0.58, 1.04, 1.6);
                B("tile", RD - 0.5, RD - 0.2, v + 0.1, v + 0.5, 1.04, 1.24, { c: 0xf3e3a8 });
                B("banner", RD - 0.6, RD - 0.1, v, v + 0.6, 1.6, 1.72, { c: 0xb8202c });
                v += 0.75;
              }
              kit++;
            }
            for (var fr = 0; fr < 2; fr++) {                                             // glass-door fridges
              var f0 = vi1 - 1.55 + fr * 0.75;
              B("dark", RD - 0.7, RD, f0, f0 + 0.72, 0, 1.95, { solid: true });
              B("glass", RD - 0.72, RD - 0.7, f0 + 0.05, f0 + 0.67, 0.1, 1.85);
              B("lamp", RD - 0.66, RD - 0.62, f0 + 0.08, f0 + 0.64, 1.8, 1.83);
              for (var sh = 0; sh < 4; sh++) B("banner", RD - 0.62, RD - 0.1, f0 + 0.06, f0 + 0.66, 0.35 + sh * 0.42, 0.55 + sh * 0.42, { c: [0xc22333, 0x2246c2, 0xd8a020, 0x2a8a4a][sh] });
            }
            var pm = (vi0 + vi1) / 2;                                                    // prep table
            B("steel", 2.7, 3.6, pm - 1.2, pm + 1.2, 0.88, 0.92, { solid: true });
            B("steel", 2.75, 3.55, pm - 1.15, pm + 1.15, 0.2, 0.23);
            for (var lu = 0; lu < 2; lu++) for (var lv = 0; lv < 2; lv++)
              B("steel", 2.72 + lu * 0.8, 2.78 + lu * 0.8, pm - 1.18 + lv * 2.3, pm - 1.12 + lv * 2.3, 0, 0.88);
            B("tile", 2.9, 3.3, pm - 0.9, pm - 0.3, 0.92, 0.96, { c: 0xe8e8e0 });       // a board and trays on it
            B("dark", 2.85, 3.4, pm + 0.2, pm + 0.9, 0.92, 0.98);
          });
        } else if (R.kind === "wc") {
          var vm = (vi0 + vi1) / 2;
          kids.push(function () { B("tile", 0, RD, vm - 0.1, vm + 0.1, 0, RH, { solid: true }); });   // the dividing wall
          [[vi0, vm - 0.1, 0, 2], [vm + 0.1, vi1, 1, 3]].forEach(function (rr) {
            var r0 = rr[0], r1 = rr[1], women = rr[2] === 1;
            // the door is at the room's OUTER end; a screen wall stands inside it
            var dIn = women ? r1 : r0, dir = women ? -1 : 1;
            var dv0 = dIn + dir * 0.3, dv1 = dIn + dir * 1.5;
            door(Math.min(dv0, dv1), Math.max(dv0, dv1));
            sign(rr[3], (dv0 + dv1) / 2, 2.68, 1.3, 0.38);
            kids.push(function () {
              B("tile", 1.4, 1.55, dIn, dIn + dir * 2.2, 0, 2.4, { solid: true });          // privacy screen
              // the cubicles, along the back wall from the far end
              var far = women ? r0 : r1, n = women ? Math.floor((r1 - r0 - 1.8) / 0.95) : 3;
              var C = 0x58626e;
              for (var i = 0; i <= n; i++) {
                var pv = far - dir * i * 0.95;
                B("banner", RD - 1.55, RD, pv - 0.02, pv + 0.02, 0.15, 2.0, { c: C });     // partition
                if (i < n) {
                  var cv = pv - dir * 0.475;
                  B("banner", RD - 1.57, RD - 1.53, cv - 0.38, cv + 0.38, 0.15, 2.0, { c: C });   // door
                  B("steel", RD - 1.6, RD - 1.57, cv - 0.06, cv + 0.06, 1.0, 1.06);              // its lock
                  B("tile", RD - 0.75, RD - 0.2, cv - 0.19, cv + 0.19, 0, 0.4, { c: 0xf2f2ee });  // bowl
                  B("dark", RD - 0.78, RD - 0.2, cv - 0.2, cv + 0.2, 0.4, 0.43);                 // seat
                  B("tile", RD - 0.2, RD, cv - 0.2, cv + 0.2, 0.55, 0.95, { c: 0xf2f2ee });     // cistern
                }
              }
              B("steel", RD - 1.58, RD - 1.52, far, far - dir * n * 0.95, 1.98, 2.03);           // head rail
              S(RD - 1.6, RD, far, far - dir * n * 0.95, 0, 2.0);                               // the cubicle row is solid
              if (!women) {                                                                       // urinals
                var u0 = far - dir * (n * 0.95 + 0.5);
                for (var k = 0; k < 4; k++) {
                  var uv = u0 - dir * k * 0.75;
                  if ((uv - (dIn + dir * 2.4)) * dir < 0) break;
                  B("tile", RD - 0.35, RD, uv - 0.2, uv + 0.2, 0.45, 1.1, { c: 0xf2f2ee });
                  B("dark", RD - 0.3, RD - 0.25, uv - 0.12, uv + 0.12, 0.55, 0.95);
                  B("banner", RD - 0.55, RD, uv - dir * 0.37 - 0.02, uv - dir * 0.37 + 0.02, 0.6, 1.5, { c: C });
                }
              }
              // the wash counter along the front wall, on the far side of the screen
              var s0 = dIn + dir * 2.5, s1 = far - dir * 0.2;
              B("tile", 0, 0.6, s0, s1, 0.82, 0.88, { c: 0x2c3036 });
              B("dark", 0.55, 0.6, s0, s1, 0.45, 0.82);
              for (var bs = s0 + dir * 0.5; (s1 - bs) * dir > 0.3; bs += dir * 0.8) {
                B("tile", 0.15, 0.5, bs - 0.18, bs + 0.18, 0.84, 0.885, { c: 0xf2f2ee });          // basin
                B("steel", 0.04, 0.1, bs - 0.02, bs + 0.02, 0.88, 1.08);                             // tap
              }
              B("glass", 0, 0.02, s0, s1, 1.1, 1.95);                                                // mirror
              B("tile", 0, 0.04, s0 - dir * 0.05, s1 + dir * 0.05, 1.07, 1.1, { c: 0x9aa0aa });
              B("steel", 0, 0.2, s1 + dir * 0.05, s1 + dir * 0.35, 1.2, 1.5);                       // hand dryer
            });
          });
        } else if (R.kind === "locker") {
          var col = R.corner === "red" ? 0x8c1f2c : 0x1d3f6e;
          var near = R.corner === "red" ? vi0 : vi1, dr = R.corner === "red" ? 1 : -1;
          var farL = R.corner === "red" ? vi1 : vi0;
          door(Math.min(near + dr * 0.4, near + dr * 1.6), Math.max(near + dr * 0.4, near + dr * 1.6));
          sign(R.corner === "red" ? 4 : 5, near + dr * 1.0, 2.68, 2.2, 0.38);
          kids.push(function () {
            var wet = farL - dr * 3.2;                                                   // the showers beyond this line
            B("tile", 0, RD - 1.6, wet - 0.08, wet + 0.08, 0, 2.3, { solid: true });   // shower partition (open at the back)
            for (var sw = 0; sw < 3; sw++) {                                            // shower heads on the side wall
              var sv = farL - dr * 0.05, su = 1.0 + sw * 1.8;
              B("steel", su - 0.03, su + 0.03, sv, sv - dr * 0.35, 2.05, 2.1);
              B("steel", su - 0.1, su + 0.1, sv - dr * 0.3, sv - dr * 0.42, 1.98, 2.05);
              B("steel", su - 0.05, su + 0.05, sv, sv - dr * 0.08, 1.0, 1.2);
            }
            B("dark", 0.8, RD - 0.6, farL - dr * 0.4, farL - dr * 0.25, 0.01, 0.03);   // drain channel
            // lockers on the back wall, door end to the shower partition
            var lv0 = near + dr * 2.0, lv1 = wet - dr * 0.3;
            var nL = Math.floor(Math.abs(lv1 - lv0) / 0.46);
            B("dark", RD - 0.52, RD, lv0, lv0 + dr * nL * 0.46, 0, 0.12, { solid: true });
            for (var li = 0; li < nL; li++) {
              var a = lv0 + dr * li * 0.46;
              B("banner", RD - 0.5, RD, a, a + dr * 0.44, 0.12, 1.95, { c: col });
              B("dark", RD - 0.52, RD - 0.5, a + dr * 0.1, a + dr * 0.34, 1.6, 1.62);   // vents
              B("dark", RD - 0.52, RD - 0.5, a + dr * 0.1, a + dr * 0.34, 1.66, 1.68);
              B("rail", RD - 0.55, RD - 0.5, a + dr * 0.36, a + dr * 0.39, 0.95, 1.1);  // handle
            }
            S(RD - 0.52, RD, lv0, lv0 + dr * nL * 0.46, 0, 1.95);
            // benches in front of them
            for (var bn = 0; bn < 2; bn++) {
              var b0 = lv0 + dr * (0.3 + bn * 3.6), b1 = b0 + dr * 3.0;
              B("wood", RD - 1.95, RD - 1.6, b0, b1, 0.42, 0.47, { solid: true });
              for (var bl = 0; bl < 3; bl++) {
                var bv = b0 + dr * (0.15 + bl * 1.35);
                B("steel", RD - 1.9, RD - 1.65, bv - 0.03, bv + 0.03, 0, 0.42);
              }
            }
            // the treatment table near the door, with a corner stool and bucket
            var tv = near + dr * 3.2;
            B("tile", 1.2, 1.9, tv, tv + dr * 1.9, 0.72, 0.84, { c: 0x2a2c30, solid: true });
            for (var tl2 = 0; tl2 < 2; tl2++) for (var tl3 = 0; tl3 < 2; tl3++)
              B("steel", 1.25 + tl2 * 0.55, 1.3 + tl2 * 0.55, tv + dr * (0.1 + tl3 * 1.65), tv + dr * (0.15 + tl3 * 1.65), 0, 0.72);
            B("tile", 1.3, 1.8, tv + dr * 0.08, tv + dr * 0.38, 0.84, 0.92, { c: 0xe8e8e0 });   // folded towel
            B("banner", 1.0, 1.36, tv + dr * 2.4, tv + dr * 2.76, 0.6, 0.64, { c: col });     // corner stool: seat
            for (var cs = 0; cs < 3; cs++) {
              var ca = cs * 2.1;
              B("steel", 1.18 + Math.cos(ca) * 0.12 - 0.02, 1.18 + Math.cos(ca) * 0.12 + 0.02, tv + dr * (2.58 + Math.sin(ca) * 0.12) - 0.02, tv + dr * (2.58 + Math.sin(ca) * 0.12) + 0.02, 0, 0.6);
            }
            B("tile", 1.6, 1.9, tv + dr * 2.45, tv + dr * 2.75, 0, 0.34, { c: 0x2a3a6a });  // the bucket
            // mirror and counter on the front wall, a whiteboard on the door-end wall, a TV
            var m0 = near + dr * 2.2, m1 = m0 + dr * 2.6;
            B("tile", 0, 0.5, m0, m1, 0.8, 0.86, { c: 0x2c3036 });
            B("dark", 0.45, 0.5, m0, m1, 0, 0.8);
            B("glass", 0, 0.02, m0, m1, 1.05, 1.9);
            B("tile", 1.0, 3.0, near, near + dr * 0.04, 1.0, 2.1, { c: 0xf4f4f0 });       // whiteboard
            B("steel", 0.97, 3.03, near, near + dr * 0.05, 0.96, 1.0);
            B("dark", 0, 0.12, m1 + dr * 0.8, m1 + dr * 2.0, 1.9, 2.6);                 // TV
            B("lamp", 0.12, 0.13, m1 + dr * 0.86, m1 + dr * 1.94, 1.95, 2.55);
            if (CBZ.tv && CBZ.tv.spot) { var tq = straightPoint(side, dB - 0.133, m1 + dr * 1.4); CBZ.tv.spot({ host: V, x: tq.x, y: PY + 2.25, z: tq.z, nx: -tq.nx, nz: -tq.nz, w: 1.1, h: 0.62, kind: "gym" }); }
            B("banner", RD - 0.05, RD, near + dr * 0.4, near + dr * 1.5, 2.2, 3.2, { c: col });   // corner colours
          });
        } else if (R.kind === "aid") {
          var dm = (vi0 + vi1) / 2;
          door(dm - 1.6, dm - 0.5);
          sign(6, dm - 1.05, 2.68, 1.6, 0.38);
          kids.push(function () {
            // a bed on a steel frame, a cabinet, a sink, a desk and chair
            var bv0 = dm + 0.4, bv1 = vi1 - 0.3;
            B("steel", RD - 2.3, RD - 0.3, bv0, bv0 + 0.06, 0.25, 0.3);
            B("steel", RD - 2.3, RD - 0.3, bv1 - 0.06, bv1, 0.25, 0.3);
            for (var bl = 0; bl < 2; bl++) for (var bm = 0; bm < 2; bm++)
              B("steel", RD - 2.3 + bl * 1.94, RD - 2.24 + bl * 1.94, bv0 + bm * (bv1 - bv0 - 0.06), bv0 + 0.06 + bm * (bv1 - bv0 - 0.06), 0, 0.62);
            B("tile", RD - 2.3, RD - 0.3, bv0, bv1, 0.55, 0.68, { c: 0x6a8fa8, solid: true });   // mattress
            B("tile", RD - 0.75, RD - 0.35, bv0 + 0.1, bv1 - 0.1, 0.68, 0.78, { c: 0xf4f4f0 });   // pillow
            B("panel", RD - 0.45, RD, vi0 + 0.2, vi0 + 1.6, 0, 1.9, { solid: true });            // cabinet
            B("glass", RD - 0.47, RD - 0.45, vi0 + 0.25, vi0 + 1.55, 1.0, 1.85);
            B("banner", RD - 0.47, RD - 0.45, vi0 + 0.7, vi0 + 1.1, 0.4, 0.8, { c: 0xc22333 });  // the red cross box
            B("tile", 0, 0.55, vi0 + 0.2, vi0 + 1.3, 0.82, 0.88, { c: 0x2c3036 });              // sink counter
            B("dark", 0.5, 0.55, vi0 + 0.2, vi0 + 1.3, 0, 0.82);
            B("tile", 0.12, 0.45, vi0 + 0.5, vi0 + 1.0, 0.84, 0.885, { c: 0xf2f2ee });
            B("wood", 1.6, 2.4, vi0 + 0.2, vi0 + 1.5, 0.72, 0.76, { solid: true });            // desk
            B("steel", 1.62, 2.38, vi0 + 0.22, vi0 + 0.28, 0, 0.72);
            B("steel", 1.62, 2.38, vi0 + 1.42, vi0 + 1.48, 0, 0.72);
            B("chair", 2.55, 3.0, vi0 + 0.6, vi0 + 1.05, 0.44, 0.5);
            B("chair", 2.95, 3.0, vi0 + 0.6, vi0 + 1.05, 0.5, 0.95);
            B("steel", 2.75, 2.8, vi0 + 0.8, vi0 + 0.85, 0, 0.44);
          });
        }

        // ---- the front wall, rebuilt with its openings ----
        open.sort(function (a, b) { return a.v0 - b.v0; });
        B("steel", -1, 0, R.a0, R.a1, OPEN_TOP, WALL_TOP, { solid: true });
        var at = R.a0;
        for (var i = 0; i <= open.length; i++) {
          var nxt = i < open.length ? open[i].v0 : R.a1;
          if (nxt > at + 0.01) {
            B("steel", -1, 0, at, nxt, 0, OPEN_TOP, { solid: true });
            B("panel", -1.04, -1, at, nxt, 0, OPEN_TOP);
          }
          if (i < open.length) {
            var op = open[i];
            if (op.y0 > 0) { B("steel", -1, 0, op.v0, op.v1, 0, op.y0, { solid: true }); B("panel", -1.04, -1, op.v0, op.v1, 0, op.y0); }
            if (op.y1 < OPEN_TOP) B("steel", -1, 0, op.v0, op.v1, op.y1, OPEN_TOP);
            B("dark", -1.06, -1.0, op.v0 - 0.08, op.v0 + 0.006, op.y0, op.y1);                // reveals (6 mm into the opening, before the wall's own end)
            B("dark", -1.06, -1.0, op.v1 - 0.006, op.v1 + 0.08, op.y0, op.y1);
            B("dark", -1.06, -1.0, op.v0 - 0.08, op.v1 + 0.08, op.y1 - 0.006, op.y1 + 0.08);
            at = op.v1;
          }
        }
        B("panel", -1.04, -1, R.a0, R.a1, OPEN_TOP, RH);
        B("dark", -1.08, -1.04, R.a0 + 0.2, R.a1 - 0.2, 2.42, 3.32);                  // sign band
        // ---- the room's shell: side walls, back wall, ceiling, floor, lights ----
        B("panel", 0, RD, vi0 - 0.2, vi0, 0, RH, { solid: true });
        B("panel", 0, RD, vi1, vi1 + 0.2, 0, RH, { solid: true });
        B("panel", RD, RD + 0.2, vi0 - 0.2, vi1 + 0.2, 0, RH, { solid: true });
        B("concrete", -0.9, RD + 0.2, vi0 - 0.2, vi1 + 0.2, RH, RH + 0.15);
        B("tile", 0, RD, vi0, vi1, 0, 0.02, { c: R.kind === "food" ? 0x8a3a2a : (R.kind === "wc" ? 0xb8c0c6 : 0x5a6068) });
        for (var lu = 1.2; lu < RD - 0.5; lu += 2.6)
          for (var lv = vi0 + 1.2; lv < vi1 - 0.5; lv += 2.8) B("lamp", lu - 0.3, lu + 0.3, lv - 0.6, lv + 0.6, RH - 0.04, RH);
        for (var kk = 0; kk < kids.length; kk++) kids[kk]();
      }
      for (var ri = 0; ri < ROOMS.length; ri++) room(ROOMS[ri]);
      var sTex = ctex(1024, 256, function (c, w, h) {
        var cells = [["GRILL  ·  FRIES  ·  BEER", "#ffd24a", "#1a1208"], ["BAR  ·  HOT DOGS  ·  POPCORN", "#ffd24a", "#1a1208"],
                     ["MEN", "#ffffff", "#1d3f6e"], ["WOMEN", "#ffffff", "#8c1f2c"],
                     ["RED CORNER", "#ffffff", "#8c1f2c"], ["BLUE CORNER", "#ffffff", "#1d3f6e"],
                     ["+ FIRST AID", "#ffffff", "#1e7a3c"], ["STAFF ONLY", "#14161b", "#e8e4da"]];
        for (var i = 0; i < 8; i++) {
          var x0 = (i % 4) * 256, y0 = Math.floor(i / 4) * 128;
          c.fillStyle = cells[i][2]; c.fillRect(x0, y0, 256, 128);
          c.fillStyle = cells[i][1]; c.font = "bold " + (i < 2 ? 26 : 40) + "px Arial";
          c.textAlign = "center"; c.textBaseline = "middle";
          c.fillText(cells[i][0], x0 + 128, y0 + 64, 236);
        }
      });
      if (sTex && signs.length) {
        var sq = new QuadBatch();
        for (var si = 0; si < signs.length; si++) {
          var sg = signs[si], cx0 = (sg.cell % 4) / 4, cy0 = Math.floor(sg.cell / 4) / 2;
          // canvas row 0 is the TOP of the texture (v = 1)
          sq.add(sg.x, sg.y, sg.z, sg.w, sg.h, sg.yaw, cx0 + 0.003, 1 - cy0 - 0.5 + 0.01, cx0 + 0.247, 1 - cy0 - 0.01);
        }
        var sgeo = sq.geo();
        if (sgeo) { var sm = new THREE.Mesh(sgeo, new THREE.MeshBasicMaterial({ map: sTex })); sm.userData.arenaRoomSigns = true; V.add(sm); }
      }
    })();

    yield;
    // ==================================================== ROOF + TRUSS + RIG
    // Cantilevered canopy over the STANDS ONLY: the floor stays open to the
    // sky, so the sun/shadow pass still lights the ring and the bowl doesn't
    // turn into an unlit black box.
    yield;
    (function () {
      var span = CANOPY_OUT - CANOPY_IN;
      var bands = 4, bw = span / bands;
      for (var b = 0; b < bands; b++) {
        (function (dm, w) {
          walkRing(dm, 8.0, function (s) {
            put("steel", { x: s.x, y: ROOF_Y, z: s.z, sx: s.len + 0.12, sy: 0.34, sz: w + 0.2, ry: s.yaw });
          });
        })(CANOPY_IN + bw * (b + 0.5), bw);
      }
      // circumferential truss: bottom chord + alternating diagonals
      walkRing((CANOPY_IN + CANOPY_OUT) / 2, 6.5, function (s) {
        put("truss", { x: s.x, y: ROOF_Y - 2.1, z: s.z, sx: s.len + 0.1, sy: 0.22, sz: 0.22, ry: s.yaw });
        put("truss", { x: s.x, y: ROOF_Y - 1.05, z: s.z, sx: 0.18, sy: 2.5, sz: 0.18, ry: s.yaw, rz: 0.42 });
        put("truss", { x: s.x, y: ROOF_Y - 1.05, z: s.z, sx: 0.18, sy: 2.5, sz: 0.18, ry: s.yaw, rz: -0.42 });
      });
      // radial rafters: one deep beam per sample, spanning the whole canopy
      walkRing((CANOPY_IN + CANOPY_OUT) / 2, 9.0, function (s) {
        put("truss", { x: s.x, y: ROOF_Y - 0.5, z: s.z, sx: 0.34, sy: 0.6, sz: span, ry: s.yaw });
      });
      // inner-edge fascia + hanging banners under it
      walkRing(CANOPY_IN, 6.0, function (s) {
        put("dark", { x: s.x, y: ROOF_Y - 0.75, z: s.z, sx: s.len + 0.1, sy: 1.2, sz: 0.5, ry: s.yaw });
      });
      // Cloth standards, hanging from the fascia on battens. The trim,
      // braid and stepped swallowtail are instances in the same pools.
      walkRing(CANOPY_IN + 0.30, 11.0, function (s) {
        var ink = (s.x < CX ? 0x862439 : 0x203e6a);
        function band(u,v,w,h,c,t) {
          put("banner",{x:s.x+s.nz*u,y:ROOF_Y-v,z:s.z-s.nx*u,sx:w,sy:h,sz:t||0.12,ry:s.yaw,c:c});
        }
        band(0,1.25,2.66,0.19,0x242831,0.15);      // (the batten round the cloth: every edge of it was in the cloth's plane)
        band(0,2.93,2.4,3.2,ink);
        band(0,4.61,2.4,0.16,0xe8bb6c);
        band(0,4.85,2.4,0.32,ink);
        for (var i=0;i<6;i++) {
          var h=0.14+i*0.12;
          band(-1.0+i*0.4,5.01+h/2,0.4,h,ink);
        }
      });
    })();

    // ------- lighting gantry: two straight trusses spanning the arena floor
    yield;
    (function () {
      var span = A + D0 - 3;
      var lines = [CZ - 22, CZ + 22];
      for (var l = 0; l < lines.length; l++) {
        var zz = lines[l];
        put("truss", { x: CX, y: GANTRY_Y, z: zz - 0.9, sx: span * 2, sy: 0.3, sz: 0.3 });
        put("truss", { x: CX, y: GANTRY_Y, z: zz + 0.9, sx: span * 2, sy: 0.3, sz: 0.3 });
        put("truss", { x: CX, y: GANTRY_Y - 1.5, z: zz - 0.9, sx: span * 2, sy: 0.3, sz: 0.3 });
        put("truss", { x: CX, y: GANTRY_Y - 1.5, z: zz + 0.9, sx: span * 2, sy: 0.3, sz: 0.3 });
        for (var i = -8; i <= 8; i++) {
          var xx = CX + i * (span / 8.5);
          put("truss", { x: xx, y: GANTRY_Y - 0.75, z: zz, sx: 0.16, sy: 1.9, sz: 2.0 });
          if (i % 2 === 0) {
            // housings + bright lenses (the REAL lights are the gated spots below)
            put("lampbox", { x: xx, y: GANTRY_Y - 2.1, z: zz, sx: 1.5, sy: 0.9, sz: 1.5 });
            put("lamp", { x: xx, y: GANTRY_Y - 2.62, z: zz, sx: 1.26, sy: 0.16, sz: 1.26 });
          }
        }
        for (var hgi = -1; hgi <= 1; hgi += 2) {
          put("truss", { x: CX + hgi * span, y: (GANTRY_Y + ROOF_Y) / 2, z: zz,
                         sx: 0.26, sy: Math.abs(ROOF_Y - GANTRY_Y), sz: 0.26 });
          // The roof hanger lands between the twin z-chords. This end frame
          // reaches both +/-0.9 chords and closes the load path to the canopy.
          put("truss", { x: CX + hgi * span, y: GANTRY_Y, z: zz,
                         sx: 0.30, sy: 0.30, sz: 2.1 });
        }
      }
    })();

    yield;
    // ---------------------------------------------------------- real lights
    yield;
    (function () {
      if (!CFG.ARENA_LIGHT_RIG) return;
      var q = (CBZ.qualityLevel == null ? 3 : CBZ.qualityLevel);
      var ambient = new THREE.PointLight(0xffe9c4, 0.55, 300, 1);
      ambient.position.set(CX, PY + 22, CZ);
      ambient.visible = false;
      V.add(ambient); lights.push(ambient);
      var targets = spec.spotTargets || [];
      var nSpots = q >= 4 ? 4 : (q >= 3 ? 3 : (q >= 2 ? 1 : 0));
      for (var i = 0; i < Math.min(nSpots, targets.length); i++) {
        var t = targets[i];
        var L = new THREE.SpotLight(0xfff3d6, t.intensity == null ? 1.6 : t.intensity,
                                    72, t.angle == null ? 0.5 : t.angle, 0.5, 1.1);
        L.position.set(t.x, GANTRY_Y - 2.7, t.z);
        L.target.position.set(t.x, t.y == null ? PY : t.y, t.z);
        L.visible = false;
        V.add(L); V.add(L.target); lights.push(L);
      }
    })();

    yield;
    // ============================================================= JUMBOTRON
    var boardTex = null, boardLines = ["IRONJAW ARENA", "FIGHT NIGHT", "BOXING / MMA / BEAST PIT"];
    function drawBoard(c, w, h, lines) {
      const faces=String(lines[1] || "").split(/\s+vs\.?\s+/i);
      const clock=String(lines[0] || "").match(/(\d+:\d{2})$/);
      const header=String(lines[0] || "").replace(/\s*\d+:\d{2}$/,"");
      function type(t,x,y,size,colour,width,align) {
        c.font="900 "+size+"px Arial, sans-serif";
        c.textAlign=align || "center"; c.fillStyle=colour;
        c.fillText(String(t),x,y,width);
      }
      c.textBaseline="middle";
      c.fillStyle="#080e18"; c.fillRect(0,0,w,h);
      c.fillStyle="#edae56"; c.fillRect(w*.035,h*.068,w*.013,h*.14);
      type(header,w*.07,h*.146,h*.105,"#f4c982",w*.59,"left");
      type(clock ? clock[1] : "IRONJAW",w*.962,h*.146,h*(clock ? .137 : .087),"#f5f6f8",w*.26,"right");
      if(faces.length===2) {
        for(let i=0;i<2;i++){
          const x=i*w*.51;
          const grad=c.createLinearGradient(x,0,x+w*.49,0);
          grad.addColorStop(0,i?"#102949":"#a9223e");
          grad.addColorStop(1,i?"#1a5f9e":"#400f21");
          c.fillStyle=grad; c.fillRect(x,h*.28,w*.49,h*.415);
          type(faces[i].toUpperCase(),x+w*.245,h*.50,h*.123,"#ffffff",w*.42);
        }
        c.fillStyle="#080e18"; c.beginPath(); c.arc(w*.5,h*.49,h*.09,0,Math.PI*2); c.fill();
        type("VS",w*.5,h*.49,h*.06,"#f4cd84",w*.065);
      } else {
        type(faces[0].toUpperCase(),w*.5,h*.5,h*.18,"#f6f7f8",w*.91);
      }
      type(lines[2]||"",w*.5,h*.85,h*.098,"#dae8f3",w*.90);
    }
    if (CFG.ARENA_JUMBOTRON) {
      boardTex = ctex(768, 320, function (c, w, h) { drawBoard(c, w, h, boardLines); });
      if (boardTex) {
        // THIS IS FOUR DISPLAYS ON A HOLLOW CAGE, NOT A TEXTURED BLACK CUBE.
        // The old board was literally two nested 12.6 x 6.4 x 12.6 solid boxes.
        // It passed the load-path graph once thin trusses touched its top, but
        // from ringside it read exactly as the owner described: one massive
        // black square floating over the pit. A real centre-hung scoreboard has
        // four thin outward-facing screens, an open underside, a perimeter
        // frame and suspension you can follow with your eye all the way up.
        var BOARD_Y = PY + 13.5;
        var SCREEN_W = 8.6, SCREEN_H = 3.6, SCREEN_T = 0.14;
        var FRAME_HALF = 4.5, FRAME_T = 0.24;
        var BOARD_TOP = BOARD_Y + SCREEN_H / 2 + 0.06;
        var BOARD_BOTTOM = BOARD_Y - SCREEN_H / 2 - 0.06;
        var screenMat = new THREE.MeshBasicMaterial({ map: boardTex });
        var frame = new THREE.Group();
        frame.position.set(CX, BOARD_Y, CZ);
        frame.userData.arenaBoardFrame = true;
        frame.userData.boardSize = {
          width: FRAME_HALF * 2, height: BOARD_TOP - BOARD_BOTTOM,
          depth: FRAME_HALF * 2, screens: 4
        };
        V.add(frame);

        function boardScreen(x, z, ry, id) {
          var t = {
            x: x, y: BOARD_Y, z: z,
            sx: SCREEN_W, sy: SCREEN_H, sz: SCREEN_T, ry: ry
          };
          var m = new THREE.Mesh(new THREE.BoxGeometry(t.sx, t.sy, t.sz), screenMat);
          m.position.set(t.x, t.y, t.z);
          m.rotation.y = ry;
          m.userData.arenaBoard = true;
          m.userData.arenaBoardFace = id;
          V.add(m);
          realityExtras.push({ kind: "board-screen-" + id, it: t });
        }
        boardScreen(CX, CZ - FRAME_HALF, 0, "north");
        boardScreen(CX, CZ + FRAME_HALF, Math.PI, "south");
        boardScreen(CX - FRAME_HALF, CZ, Math.PI / 2, "west");
        boardScreen(CX + FRAME_HALF, CZ, -Math.PI / 2, "east");

        // Top and bottom square rings carry every screen edge. Corner posts
        // make the cage legible from below while leaving the centre completely
        // open — no hidden black slab can return.
        for (var by = -1; by <= 1; by += 2) {
          var fy = by < 0 ? BOARD_BOTTOM : BOARD_TOP;
          put("truss", { x: CX, y: fy, z: CZ - FRAME_HALF,
                         sx: FRAME_HALF * 2 + FRAME_T, sy: FRAME_T, sz: FRAME_T });
          put("truss", { x: CX, y: fy, z: CZ + FRAME_HALF,
                         sx: FRAME_HALF * 2 + FRAME_T, sy: FRAME_T, sz: FRAME_T });
          put("truss", { x: CX - FRAME_HALF, y: fy, z: CZ,
                         sx: FRAME_T, sy: FRAME_T, sz: FRAME_HALF * 2 + FRAME_T });
          put("truss", { x: CX + FRAME_HALF, y: fy, z: CZ,
                         sx: FRAME_T, sy: FRAME_T, sz: FRAME_HALF * 2 + FRAME_T });
        }
        for (var fx = -1; fx <= 1; fx += 2) {
          for (var fz = -1; fz <= 1; fz += 2) {
            put("truss", {
              x: CX + fx * FRAME_HALF, y: BOARD_Y, z: CZ + fz * FRAME_HALF,
              sx: FRAME_T, sy: BOARD_TOP - BOARD_BOTTOM + FRAME_T, sz: FRAME_T
            });
          }
        }

        // A centre-hung board needs a VISIBLE LOAD PATH. Two bridge chords span
        // the arena's existing north/south gantries, while four long rods land
        // on crossbars in the scoreboard's top cage. The previous corrected
        // graph used 0.38 m hanger stubs, technically connected but visually
        // useless; lowering the lighter board exposes ~3 m of suspension.
        var HANGER_X = 3.6, HANGER_Z = 3.6;
        for (var hb = -1; hb <= 1; hb += 2) {
          put("truss", { x: CX + hb * HANGER_X, y: GANTRY_Y, z: CZ,
                         sx: 0.30, sy: 0.30, sz: 44.3 });
          put("truss", { x: CX + hb * HANGER_X, y: GANTRY_Y - 1.5, z: CZ,
                         sx: 0.30, sy: 0.30, sz: 44.3 });
          for (var hz = -1; hz <= 1; hz += 2) {
            put("truss", {
              x: CX + hb * HANGER_X, y: (BOARD_TOP + GANTRY_Y - 1.5) * 0.5,
              z: CZ + hz * HANGER_Z,
              sx: 0.22, sy: Math.max(0.22, GANTRY_Y - 1.5 - BOARD_TOP + 0.08), sz: 0.22
            });
          }
        }
        // The top crossbars receive the four rods and tie them into the square
        // perimeter at both x edges.
        for (var hzt = -1; hzt <= 1; hzt += 2) {
          put("truss", { x: CX, y: BOARD_TOP, z: CZ + hzt * HANGER_Z,
                         sx: FRAME_HALF * 2 + FRAME_T, sy: FRAME_T, sz: FRAME_T });
        }
        // Cross-members make the two long chords one bridge instead of two
        // unrelated rails, with vertical web posts carrying upper to lower.
        for (var bz = -16.5; bz <= 16.5; bz += 5.5) {
          put("truss", { x: CX, y: GANTRY_Y, z: CZ + bz,
                         sx: HANGER_X * 2 + 0.3, sy: 0.24, sz: 0.24 });
          put("truss", { x: CX, y: GANTRY_Y - 1.5, z: CZ + bz,
                         sx: HANGER_X * 2 + 0.3, sy: 0.24, sz: 0.24 });
          for (var bx = -1; bx <= 1; bx += 2) {
            put("truss", { x: CX + bx * HANGER_X, y: GANTRY_Y - 0.75, z: CZ + bz,
                           sx: 0.20, sy: 1.8, sz: 0.20 });
          }
        }
      }
    }

    yield;
    // ================================================= AISLE-NUMBER SIGNAGE
    var signTex = ctex(512, 512, function (c, w, h) {
      for (var i = 0; i < 16; i++) {
        var gx = (i % 4) * 128, gy = ((i / 4) | 0) * 128;
        c.fillStyle = "#0f1319"; c.fillRect(gx, gy, 128, 128);
        c.strokeStyle = "#ffd24a"; c.lineWidth = 5; c.strokeRect(gx + 5, gy + 5, 118, 118);
        c.fillStyle = "#9fb0c6"; c.font = "bold 20px Arial";
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("AISLE", gx + 64, gy + 38);
        c.fillStyle = "#ffd24a"; c.font = "bold 60px Arial";
        c.fillText(String(i + 1), gx + 64, gy + 88);
      }
      void h;
    });
    if (signTex) {
      var sq = new QuadBatch(), sn = 0;
      var signD = deckFront(XROW) - 0.55;
      var signAt = function (side, key) {
        var p = straightPoint(side, signD, key);
        var cell = sn % 16; sn++;
        var u = (cell % 4) / 4, v = 1 - (((cell / 4) | 0) + 1) / 4;
        // faces inward, across the bowl
        sq.add(p.x, CROSS_Y + 1.9, p.z, 1.7, 1.7, yawOf(-p.nx, -p.nz),
               u + 0.005, v + 0.005, u + 0.25 - 0.005, v + 0.25 - 0.005);
        put("steel", { x: p.x, y: CROSS_Y + 0.6, z: p.z, sx: 0.13, sy: 1.2, sz: 0.13 });
        // A low radial base plate reaches 0.20 m onto the authored cross-aisle
        // platform; the former naked post began 0.55 m in front of its edge.
        put("steel", {
          x: p.x + p.nx * 0.375, y: CROSS_Y + 0.06, z: p.z + p.nz * 0.375,
          sx: 0.24, sy: 0.12, sz: 0.75, ry: yawOf(p.nx, p.nz)
        });
      };
      (function () {
        var i;
        for (i = 0; i < AIS_X.length; i++) { signAt("xp", CZ + AIS_X[i]); signAt("xn", CZ + AIS_X[i]); }
        for (i = 0; i < AIS_Z.length; i++) { signAt("zp", CX + AIS_Z[i]); signAt("zn", CX + AIS_Z[i]); }
      })();
      var sg = sq.geo();
      if (sg) {
        var sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ map: signTex, transparent: true, side: THREE.DoubleSide }));
        sm.userData.arenaSigns = true;
        V.add(sm);
      }
    }

    yield;
    // ============================================ FACADE SIGN + WEST MARQUEE
    var nameTex = ctex(1024, 256, function (c, w, h) {
      c.fillStyle = "#0c0f14"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "#e0a020"; c.lineWidth = 12; c.strokeRect(12, 12, w - 24, h - 24);
      c.fillStyle = "#ffd24a"; c.font = "bold 118px Arial";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("IRONJAW ARENA", w / 2, h / 2 - 8);
      c.fillStyle = "#8f9bb0"; c.font = "bold 28px Arial";
      c.fillText("FIGHT COMPLEX", w / 2, h - 46);
    });
    if (nameTex) {
      // Vertical steel facade fins reach out to D_OUT + 2.45 (= D_FACE + 0.45).
      // Mount each stadium nameplate on a dark steel cabinet standing cleanly
      // proud of the fins (D_FACE + 0.45..0.71) with the lit face at D_FACE + 0.74
      // so zero steel ribs ever slice through the IRONJAW ARENA lettering.
      var dCab = D_FACE + 0.58, dS = D_FACE + 0.74;
      put("dark", { x: CX - A - dCab, y: PY + 11.6, z: CZ, sx: 0.26, sy: 6.0, sz: 30.6 });
      put("dark", { x: CX + A + dCab, y: PY + 11.6, z: CZ, sx: 0.26, sy: 6.0, sz: 30.6 });
      put("dark", { x: CX, y: PY + 11.6, z: CZ + B + dCab, sx: 30.6, sy: 6.0, sz: 0.26 });
      put("dark", { x: CX, y: PY + 11.6, z: CZ - B - dCab, sx: 30.6, sy: 6.0, sz: 0.26 });
      var nq = new QuadBatch();
      nq.add(CX - A - dS, PY + 11.6, CZ, 30, 5.6, yawOf(-1, 0), 0, 0, 1, 1);
      nq.add(CX + A + dS, PY + 11.6, CZ, 30, 5.6, yawOf(1, 0), 0, 0, 1, 1);
      nq.add(CX, PY + 11.6, CZ + B + dS, 30, 5.6, yawOf(0, 1), 0, 0, 1, 1);
      nq.add(CX, PY + 11.6, CZ - B - dS, 30, 5.6, yawOf(0, -1), 0, 0, 1, 1);
      var ng = nq.geo();
      if (ng) {
        var nm = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ map: nameTex }));
        nm.userData.arenaName = true;
        V.add(nm);
      }
    }

    (function () {   // marquee + ticket booths + queue rails on the causeway side
      var mx = CX - A - D_FACE - 9;
      put("concrete", { x: mx, y: PY + 6.5, z: CZ, sx: 1.8, sy: 3.1, sz: 20 });
      put("concrete", { x: mx, y: PY + 3.25, z: CZ - 9.4, sx: 1.8, sy: 6.5, sz: 1.8 });
      put("concrete", { x: mx, y: PY + 3.25, z: CZ + 9.4, sx: 1.8, sy: 6.5, sz: 1.8 });
      solid(mx - 0.9, CZ - 10.3, mx + 0.9, CZ - 8.5, PY, PY + 6.5);
      solid(mx - 0.9, CZ + 8.5, mx + 0.9, CZ + 10.3, PY, PY + 6.5);
      var mtex = ctex(1024, 256, function (c, w, h) {
        c.fillStyle = "#120b06"; c.fillRect(0, 0, w, h);
        for (var i = 0; i < 40; i++) {
          c.fillStyle = (i % 2) ? "#ffe9a8" : "#ffc247";
          c.beginPath(); c.arc(14 + i * 25.6, 20, 8, 0, 6.3); c.fill();
          c.beginPath(); c.arc(14 + i * 25.6, h - 20, 8, 0, 6.3); c.fill();
        }
        c.fillStyle = "#ffd24a"; c.font = "bold 74px Arial";
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("TONIGHT · FIGHT NIGHT", w / 2, h / 2 - 14);
        c.fillStyle = "#e6b25a"; c.font = "bold 32px Arial";
        c.fillText("BOXING · MMA · THE BEAST PIT", w / 2, h / 2 + 46);
      });
      if (mtex) {
        var mq = new QuadBatch();
        mq.add(mx - 0.96, PY + 6.5, CZ, 19, 3.0, yawOf(-1, 0), 0, 0, 1, 1);
        mq.add(mx + 0.96, PY + 6.5, CZ, 19, 3.0, yawOf(1, 0), 0, 0, 1, 1);
        var mg = mq.geo();
        if (mg) {
          var mm = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ map: mtex }));
          mm.userData.arenaMarquee = true;
          V.add(mm);
        }
      }
      // THE BOX OFFICE. Each booth was a concrete cube under a dark lid with
      // a lit slab on one face for a "window". A ticket booth is a glazed
      // kiosk: two selling windows in a mullioned frame over a counter ledge
      // with a deal tray and a speaking grille each, a TICKETS band over the
      // glass, a canopy, the sellers' desk, screens and stools inside, and a
      // staff door at the back. Front = -x, toward the queue and the causeway.
      var tixQ = [];
      for (var b2 = -1; b2 <= 1; b2 += 2) {
        var bz = CZ + b2 * 13.5, bx = mx + 2.5;
        var TB = function (pool, f, y, l, d, h, w) {      // f: out the front (-x), l: along z
          put(pool, { x: bx - f, y: PY + y, z: bz + l, sx: d, sy: h, sz: w });
        };
        TB("concrete", 0, 0.1, 0, 3.6, 0.2, 3.6);                      // plinth
        // back wall split around the staff doorway (l = 0.12..1.08, y = 0.2..2.22)
        TB("panel", -1.65, 1.6, -0.79, 0.1, 2.8, 1.82);                // back wall left of door
        TB("panel", -1.65, 1.6, 1.39, 0.1, 2.8, 0.62);                 // back wall right of door
        TB("panel", -1.65, 2.61, 0.6, 0.1, 0.78, 0.96);                // header above door
        // A single perimeter description for the sellers' windows,
        // including the side returns. The plinth top is 0.2 m.
        function ticketWall(f, l, d, w, lo, hi) {
          TB("panel", f, (lo + hi) / 2, l, d, hi - lo, w);
          solid(bx - f - d / 2, bz + l - w / 2, bx - f + d / 2, bz + l + w / 2, PY + lo, PY + hi);
        }
        function ticketPane(f, l, width, turn, sill) {
          if (CBZ.addBreakableGlass) CBZ.addBreakableGlass(V, {
            world: true, x: bx - f, z: bz + l, y: PY + (2.91 + sill) / 2,
            w: width, d: 0.05, h: 2.91 - sill, yaw: turn, tempered: true,
          });
          else TB("glass", f, (2.91 + sill) / 2, l, turn ? 0.05 : width, 2.91 - sill, turn ? width : 0.05);
        }
        for (var e = -1; e <= 1; e += 2) {
          ticketWall(0, e * 1.65, 3.4, 0.1, 0.2, 0.98);
          ticketWall(0, e * 1.65, 3.4, 0.1, 2.91, 3.01);
          ticketWall(-1.3, e * 1.65, 0.8, 0.1, 0.98, 2.91);
          ticketWall(1.25, e * 1.65, 0.9, 0.1, 0.98, 2.91);
          ticketPane(-0.05, e * 1.65, 1.7, 0, 0.98);
          TB("steel", -0.05, 0.98, e * 1.65, 1.8, 0.06, 0.17);
          ticketPane(1.65, e * 0.82, 1.57, Math.PI / 2, 1.10);
          TB("steel", 1.68, 1.6, e * 1.68, 0.1, 2.8, 0.1);             // front corner posts
        }
        TB("panel", 1.65, 0.62, 0, 0.1, 0.84, 3.3);                    // front, below the glass
        TB("steel", 1.86, 1.07, 0, 0.42, 0.06, 3.4);                   // counter ledge
        TB("rail", 2.07, 1.07, 0, 0.03, 0.07, 3.42);                    // its brass nosing
        for (var mu = -1; mu <= 1; mu++) TB("steel", 1.66, 2.0, mu * 1.62, 0.09, 1.82, 0.07);
        TB("steel", 1.66, 2.95, 0, 0.08, 0.1, 3.3);
        for (e = -1; e <= 1; e += 2) {
          TB("dark", 1.86, 1.105, e * 0.8, 0.36, 0.02, 0.4);           // deal tray, sunk in the ledge
          TB("dark", 1.69, 1.35, e * 1.615, 0.04, 0.16, 0.16);          // speaking grille
          TB("seatframe", 1.0, 0.86, e * 0.8, 0.5, 0.05, 1.3);         // sellers' desk
          TB("dark", 1.2, 1.08, e * 0.8, 0.06, 0.34, 0.5);             // screen
          TB("lamp", 1.17, 1.08, e * 0.8, 0.01, 0.28, 0.44);
          TB("dark", 0.95, 0.94, e * 0.45, 0.3, 0.12, 0.26);           // ticket printer
          TB("steel", 0.35, 0.33, e * 0.8, 0.06, 0.66, 0.06);          // stool post
          TB("chair", 0.35, 0.68, e * 0.8, 0.42, 0.06, 0.42);          // stool seat
        }
        TB("seatframe", 1.0, 0.43, 0, 0.5, 0.86, 3.1);                 // desk pedestal
        tixQ.push({ x: bx - 2.33, y: PY + 3.07, z: bz, yaw: yawOf(-1, 0) });
        TB("dark", 2.28, 3.07, 0, 0.08, 0.44, 3.4);                    // the sign band behind it
        TB("dark", 0.3, 3.08, 0, 4.0, 0.14, 3.9);                      // canopy
        TB("glass", 0.0, 2.995, 0, 3.2, 0.02, 3.2);                    // rooflight, 2.5 cm under the canopy
        TB("panel", -1.65, 1.21, 0.09, 0.14, 2.04, 0.06);              // staff door: jamb
        TB("panel", -1.65, 1.21, 1.11, 0.14, 2.04, 0.06);              //   jamb
        TB("panel", -1.65, 2.24, 0.6, 0.14, 0.06, 1.08);               //   head
        TB("steel", -1.21, 1.2, 1.05, 0.88, 2.0, 0.04);                //   leaf swung open inward
        TB("rail", -0.84, 1.15, 1.01, 0.04, 0.04, 0.08);               //   handle
        TB("lampbox", -0.8, 3.45, -0.6, 0.9, 0.6, 1.1);                // roof plant
        TB("steel", -0.8, 3.76, -0.6, 0.7, 0.03, 0.9);
        // Perimeter colliders + plinth floor so players can enter the furnished ticket booth
        plat(bx - 1.8, bz - 1.8, bx + 1.8, bz + 1.8, PY + 0.2);
        solid(bx - 1.71, bz - 1.7, bx - 1.59, bz + 1.7, PY, PY + 1.1);
        solid(bx - 1.71, bz - 0.035, bx - 1.59, bz + 0.035, PY + 1.1, PY + 2.91);
        solid(bx - 1.8, bz - 1.95, bx + 1.7, bz + 1.95, PY + 2.91, PY + 3.15);
        plat(bx - 1.8, bz - 1.95, bx + 1.7, bz + 1.95, PY + 3.15);
        solid(bx + 1.58, bz + 0.12, bx + 1.72, bz + 1.08, PY + 2.22, PY + 3.01);
        solid(bx + 1.58, bz - 1.7, bx + 1.72, bz + 0.12, PY, PY + 3.4);          // back wall left of doorway
        solid(bx + 1.58, bz + 1.08, bx + 1.72, bz + 1.7, PY, PY + 3.4);          // back wall right of doorway
      }
      var tixTex = ctex(512, 96, function (c, w, h) {
        c.fillStyle = "#111318"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#ffd24a"; c.font = "bold 58px Arial"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("TICKETS", w / 2, h / 2 + 2);
      });
      if (tixTex) {
        var tq = new QuadBatch();
        for (var tq2 = 0; tq2 < tixQ.length; tq2++) tq.add(tixQ[tq2].x, tixQ[tq2].y, tixQ[tq2].z, 3.2, 0.4, tixQ[tq2].yaw, 0, 0, 1, 1);
        var tg = tq.geo();
        if (tg) { var tm = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ map: tixTex })); tm.userData.arenaTickets = true; V.add(tm); }
      }
      // A QUEUE FORMS OUTSIDE. These rails used to march from the booths
      // EASTWARD — mx + 3.0 + 7·1.6 ends at CX − 71.5, which is 5 units INSIDE
      // the facade wall at CX − (A + D_FACE) — so the last two ran through the
      // building and the queue pointed at the wrong side of the ticket booth.
      // They run outward now, toward the causeway, which is where the people
      // arriving from actually stand.
      for (var qi = 0; qi < 8; qi++) {
        var qx = mx - 2.2 - qi * 1.6;
        put("steel", { x: qx, y: PY + 0.55, z: CZ - 6.2, sx: 0.1, sy: 1.1, sz: 0.1 });
        put("steel", { x: qx, y: PY + 0.55, z: CZ + 6.2, sx: 0.1, sy: 1.1, sz: 0.1 });
        put("rail", { x: qx - 0.8, y: PY + 1.0, z: CZ - 6.2, sx: 1.6, sy: 0.07, sz: 0.07 });
        put("rail", { x: qx - 0.8, y: PY + 1.0, z: CZ + 6.2, sx: 1.6, sy: 0.07, sz: 0.07 });
      }
    })();

    yield;
    // ====================================================== FLOOR-LEVEL SEATS
    // Loose ringside chairs on the arena floor. No platform records — they're
    // props you walk between, not a deck.
    var floorSlots = [];
    yield;
    (function () {
      var rings = spec.floorSeatRings || [];
      for (var i = 0; i < rings.length; i++) {
        var g0 = rings[i];
        for (var band = 0; band < (g0.rings || 3); band++) {
          var rad = g0.r0 + band * 1.5;
          // Straight blocks parallel to the apron, with centre aisles for
          // both corners, medics and the walk to the stairs. The cage keeps
          // its curve and the same clear route to its step-up ramp.
          var square = i === 0;
          var n = square ? 64 : 60;
          for (var k = 0; k < n; k++) {
            var a = k * Math.PI * 2 / n;
            var u = (k % 16) - 7.5;
            if (square ? Math.abs(u)<1.5 : Math.min(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)))<0.16) continue;
            if (square) a = Math.floor(k/16)*Math.PI/2;
            var lateral = square ? u*0.91 : 0;
            var px = g0.x + Math.cos(a)*rad - Math.sin(a)*lateral;
            var pz = g0.z + Math.sin(a)*rad + Math.cos(a)*lateral;
            var yaw = Math.atan2(g0.x-px,g0.z-pz);
            // a REAL folding chair — pan at the declared cushion height, back
            // behind it — not the single 0.84 block that used to make a body
            // squat on top of its own furniture.
            put("chair", { x: px, y: PY + SEAT_CUSH - 0.04, z: pz, sx: 0.52, sy: 0.08, sz: 0.50, ry: yaw });
            put("chair", { x: px - Math.sin(yaw) * 0.22, y: PY + SEAT_CUSH + 0.22, z: pz - Math.cos(yaw) * 0.22,
                           sx: 0.52, sy: 0.44, sz: 0.07, ry: yaw });
            // Two slim legs carry the pan to the floor. Previously both chair
            // pieces began 0.37 m above PY, so all 121 chairs were disconnected
            // floating components even though their seated poses were correct.
            var legH = Math.max(0.08, SEAT_CUSH - 0.08);
            for (var leg = -1; leg <= 1; leg += 2) {
              put("chair", {
                x: px + Math.cos(yaw) * leg * 0.18,
                y: PY + legH * 0.5,
                z: pz - Math.sin(yaw) * leg * 0.18,
                sx: 0.08, sy: legH, sz: 0.095, ry: yaw
              });
            }
            // Piping on the chair back and a tie bar between the two feet.
            put("banner", {x:px-Math.sin(yaw)*0.22, y:PY+SEAT_CUSH+0.425, z:pz-Math.cos(yaw)*0.22,
              sx:0.53, sy:0.04, sz:0.082, ry:yaw, c:square ? (px<g0.x ? 0xb83641 : 0x356fb7) : 0xba984e});
            put("chair", {x:px,y:PY+0.10,z:pz,sx:0.42,sy:0.036,sz:0.05,ry:yaw});
            floorSlots.push({ x: px, y: PY, z: pz, yaw: yaw, row: -1, tier: 0 });
          }
        }
      }
    })();

    yield;
    // ============================================================ SPECTATORS
    // Live NPCs get the best seats (closest to the fight surfaces). Every other
    // seat is a candidate for the seated crowd — the real human, instanced
    // through entities/crowdgpu.js, deterministic look and occupancy.
    var seatSlots = [];
    // THE SEAT DECLARES ITS GEOMETRY. `y` stays the CUSHION TOP (npclife's
    // attach() writes the anchor straight onto the rig group), and the two new
    // fields are what attach() forwards into ch.seatRef — cushion height above
    // the deck, and how far the deck is BELOW the anchor. Identical convention
    // to island_airport.js's airliner rows, which is the worked example.
    function seatAnchor(rec) {
      var a = { x: rec.x, y: rec.y + SEAT_CUSH, z: rec.z, yaw: rec.yaw };
      if (CFG.ARENA_SEAT_POSE !== false) { a.cushionH = SEAT_CUSH; a.floorBelow = SEAT_CUSH; }
      return a;
    }
    (function () {
      if (!seatRecords.length) return;
      var want = Math.min(spec.liveSeats == null ? 42 : spec.liveSeats, seatRecords.length);
      var cand = [], i;
      // Reserve chairs by the ring for named, interactable people first.
      for (i=1; i<floorSlots.length && seatSlots.length<Math.min(12,want); i+=4) {
        floorSlots[i]._live=true;
        seatSlots.push(seatAnchor(floorSlots[i]));
      }
      // the tiers a player can actually WALK to and talk to (tier 0-1), not a
      // frozen row index — a 20-tier bowl and a 2-tier bowl both work.
      for (i = 0; i < seatRecords.length; i++) if (seatRecords[i].tier <= 1) cand.push(seatRecords[i]);
      if (!cand.length) cand = seatRecords.slice(0);
      var focus = spec.focus || { x: CX, z: CZ };
      cand.sort(function (a, b) {
        var da = (a.x - focus.x) * (a.x - focus.x) + (a.z - focus.z) * (a.z - focus.z);
        var db = (b.x - focus.x) * (b.x - focus.x) + (b.z - focus.z) * (b.z - focus.z);
        return da - db || (a.x - b.x) || (a.z - b.z);
      });
      var pick = Math.min(cand.length, want * 8);
      var stride = Math.max(1, Math.floor(pick / want));
      for (var j = 0; j < pick && seatSlots.length < want; j += stride) {
        cand[j]._live = true;
        seatSlots.push(seatAnchor(cand[j]));
      }
    })();

    // ---- THE INSTANCED CROWD IS A DIAL, NOT A CONSTANT ----------------------
    // OWNER: "THE STADIUM IS BARELY FILLED AND NOTHING IS EVER ACTUALLY
    // HAPPENING — IT SHOULD BE FULL WHEN ACTIVE AND NEARLY EMPTY WHEN NOT."
    //
    // The old proxy decided occupancy ONCE at world build from a position hash,
    // so the bowl was frozen at one fill forever — never a crowd, never
    // abandoned. It is now built ONCE for EVERY seat and ORDERED by a
    // deterministic KEENNESS rank (best seats first, exactly how a real venue
    // fills), so occupancy is `mesh.count = fill * total`. That is an integer
    // write per frame: no matrices are rebuilt, no geometry is created or
    // destroyed, and an empty bowl costs the renderer three draw calls of zero
    // instances. Draw-call budget for the WHOLE crowd: 3, at any fill.
    var crowdTotal = 0, crowdCap = 0, seated = [];
    yield;
    yield* (function* () {
      if (!CFG.ARENA_CROWD_PROXY) return;
      // instance budget by quality tier — the ONE knob a weak device turns. The
      // subset is the keenest N, so a low tier is a sparser crowd, never a
      // crowd with a hole in it.
      var q = (CBZ.qualityLevel == null ? 3 : CBZ.qualityLevel);
      crowdCap = [1750, 4000, 8000, 14000, 22000][Math.max(0, Math.min(4, q))];
      // every seated person is a row of the one crowd store: the bowl may
      // take a little over half of this device's rows (the rest are the street)
      if (CBZ.crowds) crowdCap = Math.min(crowdCap, Math.floor(CBZ.crowds.cap() * 0.55));
      if (crowdCap <= 0) return;
      var SHIRTS = [0x24394e,0x20342f,0x40424c,0xdcd2c2,0x614044,0x232733,0x252328,0xcacdd4,0x454338];
      var CLUB = [0x181b24,0x2c3344,0x591d32,0xe4dcca,0x25272e];
      var order = [], i, s;
      for (i = 0; i < seatRecords.length; i++) {
        if ((i & 1023) === 1023) yield;
        s = seatRecords[i];
        if (s._live) continue;
        // KEENNESS: low tiers and seats near the fight surfaces fill first, with
        // a hash jitter so the boundary is a scatter, not a clean waterline.
        var dx = s.x - CX, dz = s.z - CZ;
        // Parties buy adjacent seats. On smaller devices sell the lower
        // blocks and ringside first, so the stands read as groups of fans.
        const closeHouse = crowdCap < 4500;
        const block = h01(Math.floor(dx/2.8),Math.floor(dz/2.8),0x5b);
        var k = s.tier / Math.max(1, TIERS) * 0.62
              + Math.min(1, Math.hypot(dx, dz) / (D_TOP + A + B)) * 0.20
              + block * (closeHouse ? 0.15 : 0.23)
              + h01(s.x, s.z, 0x5c) * (closeHouse ? 0.047 : 0.17);
        order.push({ s: s, k: k, y: s.y + SEAT_CUSH,
                     lean: (h01(s.x, s.z, 0x5f) - 0.5) * 0.25 });
      }
      for (i = 0; i < floorSlots.length; i++) {
        s = floorSlots[i];
        if (s._live) continue;
        // ringside floor seats are the most-wanted in the house
        order.push({ s: s, k: h01(s.x, s.z, 0x60) * 0.13, y: s.y + SEAT_CUSH, lean: 0 });
      }
      yield;
      order.sort(function (a, b) { return a.k - b.k || a.s.x - b.s.x || a.s.z - b.s.z; });
      if (order.length > crowdCap) order.length = crowdCap;
      // THE REAL PERSON IN EVERY SEAT (entities/crowdgpu.js): the CBZ.human
      // mesh baked SEATED against the same cushion height the live rigs are
      // posed against, instanced, LOD'd to impostors rendered from it. Each
      // seat keeps one person (deterministic look); a share of the good seats
      // cheer in their seats when the house is full.
      var PANTS = [0x2a3446, 0x3b3f47, 0x1f2226, 0x4a4036, 0x5a6270, 0x2d3a52];
      var G = CBZ.crowdGPU;
      for (i = 0; i < order.length; i++) {
        if ((i & 255) === 255) yield;
        var o = order[i]; s = o.s;
        var folk = CBZ.townFolk ? CBZ.townFolk(h01(s.x, s.z, 0x5e), h01(s.x, s.z, 0x68)) : { skin: 0xba8b6f, hair: 0x2a2018 }, skin = folk.skin, shirt = hpick(SHIRTS, s.x, s.z, 0x5d);
        var corner = s.x < CX ? 0xbb3340 : 0x325b96;
        var supporter = h01(s.x,s.z,0x6e)<0.30;
        var hat = s.row>=0 && h01(s.x,s.z,0x6f)<0.21;
        if(s.row<0) shirt=hpick(CLUB,s.x,s.z,0x5d);
        else if(supporter) shirt=corner;
        seated.push({
          x: s.x, y: o.y, z: s.z, yaw: s.yaw + o.lean * 0.5,
          look: G ? G.look({ civilian:true, hatted:hat, build: h01(s.x, s.z, 0x66) < 0.42 ? "f" : "m", skin: skin, shirt: shirt,
            pants: hpick(PANTS, s.x, s.z, 0x67), hair: folk.hair,
            shoes: h01(s.x, s.z, 0x69) < 0.3 ? 0xd8d8d8 : 0x2b2b2b,
            sleeve: h01(s.x, s.z, 0x6a) < 0.45 ? skin : shirt }) : -1,
          gear:hat && G && G.gearCode ? G.gearCode({hatKind:1,hat:supporter?corner:0x262832}):0,
          girth:0.91+0.24*h01(s.x,s.z,0x6d),
          threshold:h01(s.x,s.z,0x6b)*(supporter?0.80:1.08),
          wave:Math.min(3, Math.floor(s.tier/Math.max(1,TIERS)*3+h01(s.x,s.z,0x58))),
          active:false,
          phase: h01(s.x, s.z, 0x6c)
        });
      }
      crowdTotal = order.length;
    })();
    seatCount = seatRecords.length; seatRecords = null;

    yield;
    // ------------------------------------------------------------- finalise
    yield* flushPools();
    if (typeof CBZ.markCollidersDirty === "function") CBZ.markCollidersDirty();
    if (typeof CBZ.losGridDirty === "function") CBZ.losGridDirty();
    V.updateMatrixWorld(true);

    yield;
    // ================================================================ HANDLE
    var lightsOn = false, proxyOn = true, seatsOn = true, boardDirty = false, boardCd = 0;
    // occupancy state: `fill` is where the bowl IS, `fillWant` where it is
    // GOING. The ramp is what makes an event read as people ARRIVING rather
    // than a crowd blinking into the seats.
    var fill = 0, fillWant = 0, fillRate = 1 / 45;
    var shownCount = -1;
    // THE SEATED CROWD IS A GROUP OF THE ONE STORE (entities/crowdstore.js):
    // each person in a seat is a row, so a bomb in the bowl kills, maims and
    // stampedes the house and the news counts it. The store draws it (one
    // crowdgpu layer under the venue root, re-cut on camera moves; the GPU
    // animates everyone between). Filling the bowl adds rows best seat first;
    // emptying it sends the living home (the dead stay where they fell).
    var crowdG = null, rowOf = null, seatOf = null, CHEER_RATE = 8 / (Math.PI * 2);
    function crowdGroup() {
      if (crowdG || !CBZ.crowds || !seated.length) return crowdG;
      seatOf = new Map();
      crowdG = CBZ.crowds.group({ name: "arena", kind: "stadium", place: "Ironjaw Arena", who: "fans", parent: V, mode: "city",
        cap: seated.length, maxDraw: 420, aff: { id: "fans:ironjaw", name: "fight fans" },
        // a seat whose person was hit is empty from then on (the body is the store's)
        onLife: function (r) { var i = seatOf.get(r); if (i != null) { rowOf[i] = -1; seatOf.delete(r); } } });
      if (crowdG) rowOf = new Int32Array(seated.length).fill(-1);
      return crowdG;
    }
    // Each punch or count can start a wave. Only changes to a section
    // update the crowd store, so a quiet stadium costs no animation walks.
    const sections = [[], [], [], []], levels = [0,0,0,0];
    let pulse = 0, since = 10;
    for (let i=0;i<seated.length;i++) sections[seated[i].wave].push(i);
    function react(cheer,boo) {
      if (!proxyOn || !crowdG || crowdG.gone) return;
      const strength = Math.max(cheer || 0,(boo || 0)*0.72);
      if (since<0.45 && strength<=pulse) return;
      pulse = Math.max(0,Math.min(1,strength));
      since = 0;
    }
    function animateSection(i, level) {
      levels[i] = level;
      for(const idx of sections[i]) {
        if(idx>=shownCount) break;
        const q = seated[idx], r = rowOf[idx], up = q.threshold<level;
        if (up===q.active || r<0 || CBZ.crowds.life(r)!==CBZ.crowds.ALIVE) continue;
        q.active=up;
        crowdG.anim(r,up?"sitCheer":"sit",q.phase,up?CHEER_RATE*(0.89+0.22*q.phase):0.25);
      }
      crowdG.markDirty();
    }
    function applyFill() {
      var n = Math.round(fill * crowdTotal);
      if (n === shownCount) return;
      var prev = Math.max(0, shownCount);
      shownCount = n;
      var G = crowdGroup(); if (!G) return;
      var i, q, r;
      if (n > prev) {
        for (i = prev; i < n; i++) {
          q = seated[i];
          if (rowOf[i] >= 0 || q.look < 0) continue;
          q.active=q.threshold<levels[q.wave];
          r = G.add(q.x,q.y,q.z,q.yaw,q.look,q.active?"sitCheer":"sit",q.phase,q.active?CHEER_RATE:0.25,{aff:G.aff});
          if(r>=0) { CBZ.crowds.S.gear[r]=q.gear; CBZ.crowds.S.girth[r]=q.girth; }
          if (r >= 0) { rowOf[i] = r; seatOf.set(r, i); }
        }
      } else {
        for (i = n; i < prev; i++) {
          r = rowOf[i];
          if (r < 0) continue;
          rowOf[i] = -1; seatOf.delete(r);
          if (CBZ.crowds.life(r) === CBZ.crowds.ALIVE) G.remove(r);
        }
      }
    }
    function recut(dt) {
      since+=dt;
      if (!crowdG || !pulse) return;
      for (let i=0;i<4;i++) {
        const t=since-i*0.11;
        if(t<0) continue;
        const level=t<0.6+1.25*pulse ? pulse : 0;
        if (levels[i]!==level) animateSection(i,level);
      }
      if (since>2.3) pulse=0;
    }
    applyFill();                     // an unattended bowl starts EMPTY, not full
    var meshCount = 0;
    for (var mk in pools) if (pools[mk] && pools[mk].mesh) meshCount++;
    var supportCache = null;
    function supportAudit(force) {
      if (!force && supportCache) return supportCache;
      var reality = CBZ.reality;
      if (!reality || typeof reality.boxFromTransform !== "function" ||
          typeof reality.supportAudit !== "function") {
        return { available: false, reason: "systems/reality.js unavailable" };
      }
      for (var rk in pools) if (pools[rk].released) return { available: false, reason: "phone: the pool records were let go after instancing" };
      var boxes = [], skip = {};
      for (var kind in pools) {
        if (skip[kind]) continue;       // people move; this is STATIC structure
        var items = pools[kind].items;
        for (var pi = 0; pi < items.length; pi++) {
          boxes.push(reality.boxFromTransform(items[pi], {
            id: kind + ":" + pi,
            kind: kind
          }));
        }
      }
      for (var ei = 0; ei < realityExtras.length; ei++) {
        var ex = realityExtras[ei];
        boxes.push(reality.boxFromTransform(ex.it, {
          id: ex.kind + ":" + ei,
          kind: ex.kind
        }));
      }
      // Ramps have a varying top and cannot honestly be represented by their
      // record's one summary `top`; the horizontal platforms are exact.
      var surfaces = [];
      for (var si = 0; si < platforms.length; si++) {
        if (!platforms[si].ramp) surfaces.push(platforms[si]);
      }
      supportCache = reality.supportAudit(boxes, {
        groundY: PY,
        groundEps: 0.12,
        surfaces: surfaces,
        surfaceEps: 0.205,          // the visual deck slabs are 0.18 m thick
        surfacePenetration: 0.205,
        contactEps: 0.08,
        cell: 3,
        surfaceCell: 6,
        sampleLimit: 20
      });
      supportCache.available = true;
      supportCache.scope = "arena static box primitives";
      return supportCache;
    }
    return {
      root: V,
      react: react,
      seatSlots: seatSlots,
      floorSlots: floorSlots,
      seatAnchor: seatAnchor,
      colliders: colliders,
      platforms: platforms,
      lights: lights,
      supportAudit: supportAudit,
      metrics: {
        tiers: TIERS, rowsPerTier: RPT, rows: ROWS,
        seats: seatCount + floorSlots.length,
        bowlHeight: +(TOP_Y - PY).toFixed(2),
        rakeDeg: +(Math.atan(RISE / TREAD[0]) * 180 / Math.PI).toFixed(1),
        rakeTopDeg: +(Math.atan(RISE / TREAD[ROWS - 1]) * 180 / Math.PI).toFixed(1),
        // the worst sightline clearance anywhere in the bowl (metres). The
        // code floor is 0.06 and this design targets 0.12 — if it ever reads
        // below 0.06 a row has been built that cannot see the floor.
        minCValue: +MIN_C.toFixed(3), targetC: C_VALUE,
        floorX: +((A + D0) * 2).toFixed(1), floorZ: +((B + D0) * 2).toFixed(1),
        // ---- THE SITE MEASURES THE BUILDING, IT DOES NOT GUESS IT ----------
        // Where the facade actually stands (half-extents from the venue
        // centre) and how far the walkable apron reaches. arena_fights.js's
        // arrival ring is the gap between them, so re-tiering the bowl moves
        // the fence, the car park and the gate with it — nothing to re-sync.
        faceX: +(A + D_FACE).toFixed(2), faceZ: +(B + D_FACE).toFixed(2),
        coreA: A, coreB: B, faceD: +D_FACE.toFixed(2),
        // THE WALL IS NOT THE WIDEST PART OF THE BUILDING. The vertical fins
        // stand at D_OUT + 2.15 with a 0.6 depth and the outermost canopy band
        // reaches CANOPY_OUT + 0.1 — both PAST the facade plane. A site builder
        // that stands things off `faceD` alone stands them off the wrong number,
        // so the true outer envelope is published and is what clearance is
        // measured against.
        faceEnvD: +Math.max(D_FACE + 0.45, CANOPY_OUT + 0.1).toFixed(2),
        deckR: DECK_R, apron: APRON_BANDS, marqueeX: +(A + D_FACE + 9).toFixed(2),
        crowdTotal: crowdTotal, crowdCap: crowdCap,
        colliders: colliders.length, standColliders: standColliders,
        // ---- THE INVISIBLE WALL, AS A NUMBER -------------------------------
        // `orientedColliders` is how many ring chords sit on a corner arc and
        // therefore carry a yaw. `aabbSlackSaved` is the metres of solid air
        // those chords used to add up to when each was registered as its own
        // bounding box — summed worst-case outward reach past the wall face.
        // Both are RATCHETS: slack may only go DOWN, and if `orientedColliders`
        // ever reads 0 on a bowl with corners, somebody has re-typed a rotated
        // chord as an AABB again and the walls have moved back out.
        orientedColliders: ringOriented,
        aabbSlackSaved: +ringSlack.toFixed(1),
        platforms: platforms.length,
        losBlockers: losMeshes.length,
        seatCushion: SEAT_CUSH,
        // every InstancedMesh + the five merged canvas batches + the three
        // per-object meshes + the seated crowd's 5 (2 bodies x 2 LODs + impostors)
        drawCallEst: meshCount + 8 + 5
      },
      // ---- OCCUPANCY -------------------------------------------------------
      // `f` 0..1. `snap` skips the arrival ramp (world build / teleport in).
      crowdFill: function (f, snap) {
        fillWant = Math.max(0, Math.min(1, +f || 0));
        if (snap) { fill = fillWant; applyFill(); }
        return fillWant;
      },
      crowdState: function () {
        return { fill: fill, want: fillWant, shown: Math.max(0, shownCount), total: crowdTotal, reactions:levels.slice() };
      },
      // the live card on the centre-hung screen
      board: function (a, b, c) {
        if (!boardTex) return;
        if (boardLines[0] === a && boardLines[1] === b && boardLines[2] === c) return;
        boardLines = [a || "", b || "", c || ""];
        boardDirty = true;
      },
      // Per-frame: switch the real light rig + crowd proxy by player distance.
      // r128's projectObject skips invisible objects entirely, so an off rig
      // costs the renderer nothing — not even a shader permutation.
      tick: function (dist, dt) {
        var wantLights = dist < 230;
        if (wantLights !== lightsOn) {
          lightsOn = wantLights;
          for (var i = 0; i < lights.length; i++) lights[i].visible = wantLights;
        }
        var wantSeats = dist < 155;
        if (wantSeats !== seatsOn) {
          seatsOn = wantSeats;
          if (pools.seat && pools.seat.mesh) pools.seat.mesh.visible = wantSeats;
          if (pools.seatframe && pools.seatframe.mesh) pools.seatframe.mesh.visible = wantSeats;
        }
        var wantProxy = dist < 420;
        if (wantProxy !== proxyOn) {
          proxyOn = wantProxy;
          if (crowdG) crowdG.show(wantProxy);
        }
        if (proxyOn) recut(dt || 0.016);
        else since=10;
        // walk the occupancy toward its target. A bowl fills/empties over ~45 s
        // of game time, so you SEE the house come in before the first bell.
        if (fill !== fillWant) {
          var step = (dt || 0.016) * fillRate;
          if (Math.abs(fillWant - fill) <= step) fill = fillWant;
          else fill += (fillWant > fill ? step : -step);
          applyFill();
        }
        if (boardDirty && boardTex && dist < 220) {
          boardCd -= (dt || 0.016);
          if (boardCd <= 0) {
            boardCd = 0.75; boardDirty = false;
            drawBoard(boardTex._ctx, boardTex._canvas.width, boardTex._canvas.height, boardLines);
            boardTex.needsUpdate = true;
          }
        }
      }
    };
  }
};
})();
