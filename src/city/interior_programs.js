/* ============================================================
   city/interior_programs.js — THE INTERIOR ARCHETYPE KIT (intentionality
   doctrine, owner mandate).

   OWNER (verbatim intent): "a lot of interiors should be empty. I love the
   idea of an interior that's just desks and computers — chairs and a bunch
   of AIs sitting there, doing something. Some offices have random walls —
   if that's not what someone designed, things should be intentional. It
   should be empty, or it should be designed, or it should be a dystopian
   feeling — intentionally monotonous design. I don't want things designed
   because they have to be. I want them designed right."

   So every generated interior is ONE of:
     (a) INTENTIONALLY EMPTY — a clean lit shell. Floor, walls, windows,
         light. Nothing else. (Most interiors.)
     (b) A DESIGNED PROGRAM — one legible purpose executed consistently:
         "deskfarm" (ordered rows of identical desks + terminals + chairs,
         with REAL seated peds working them), "meeting" (one room, one
         table, space), "storage" (uniform rack rows), "lobby" (one front
         desk facing the door + a waiting row).
     (c) INTENTIONALLY MONOTONOUS — (b) at scale with ZERO variation:
         identical floors of identical rows. Callers get (c) for free —
         every program is a pure function of (room, host origin), so the
         same program on every storey repeats EXACTLY. Repetition here is
         the point, not a bug: one palette, one pitch, one facing.

   This file is the REUSABLE kit, not the policy. buildings.js decides WHICH
   tower gets WHICH archetype (its per-building hash); bunkers or any other
   structure builder can feed the same programs a minimal host object. No
   HUD, no popups, no colliders — pure room dressing + seat anchors.

   API:
     CBZ.interiorProgram(name, room, ctx) -> { anchors: [...] } | null
       name : "empty" | "deskfarm" | "meeting" | "storage" | "lobby"
       room : { x0, x1, z0, z1, y }  (host-LOCAL rect + floor lift)
       ctx  : { b, opts } — b is ANY host exposing:
                lbox(lx,ly,lz,w,h,d,color,opts)    REQUIRED (batch-safe box)
                clearFloorPoint(lx,lz,pad)->bool   optional aisle/stair gate
                ox, oz (world origin, default 0);  FH (storey height, 3.2)
              opts per program (lobby: {door:{x,z,nx,nz} host-local}).
       Anchors come back in WORLD coords ({x,y,z,face} — the peds facing
       convention) with lx/lz riding along so callers can convert to
       host-local population seats without re-deriving.

     CBZ.interiorStaff(id, root, seats, opts) -> nSeated
       Seat REAL city peds at desks via npclife's population layer (the
       seated-passenger grammar: attached rigs at true floor height,
       char.sitting, incremental fill, recreated after city resets, detach
       on death). seats are ROOT-LOCAL {x,y,z,yaw}. Citywide budget cap:
       CBZ.CONFIG.INTERIOR_STAFF_MAX. Feature-detected — without npclife
       the interiors stay furnished, just unstaffed. Deterministic seat
       LISTS come from the caller; the bodies themselves are runtime sim
       (Math.random identity, the npclife spawn convention).

   DRAW-CALL DISCIPLINE: every piece is an opaque cast:false box with no
   userData and no collider — exactly what core/batch.js folds into its
   per-colour merged buckets, so a whole desk-farm tower adds ≈0 draw
   calls. The palette deliberately REUSES the existing furnisher colour
   buckets (office desk/worktop/bezel/chair hexes) so no new buckets are
   minted. DETERMINISM: no Math.random, no shared rng() streams — geometry
   depends only on the room rect + CBZ.hash01 position hashes.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  // what is on the screen that stands at x, z (city/screens.js)
  function pictureFor(x, z, set) { return CBZ.screens ? CBZ.screens.pick(x, z, set) : null; }

  // ---- the ONE palette (existing colour buckets; constant everywhere —
  // uniformity across every program floor IS the dystopian read) ----------
  const P = {
    floor: 0x33373f,      // tinted floor covering (apartment-floor bucket)
    light: 0xeef2ff,      // cool office ceiling strip (office bucket)
    desk: 0x55606e,       // desk/rack body (counter bucket)
    worktop: 0xc9ccd2,    // pale worktop (office bucket)
    bezel: 0x14181e,      // monitor/screen bezel (office bucket)
    screen: 0x9fb0c4,     // opaque lit-panel tint (office bucket, batch-safe)
    chair: 0x2a2f37,      // chair/bench (office bucket)
    wall: 0xb9bcc4,       // thin partition (roomKit PCOL bucket)
    table: 0x3a2b1e,      // meeting table (DARKWOOD bucket)
    shelf: 0x8a939c,      // rack shelf lines (shelf-top bucket)
    glow: 0x39516a,       // wall-screen glow (screen bucket)
    planter: 0x2e2620, leaf: 0x3f9a4f,
    // --- the OCCUPIED-STRUCTURE additions (checkpoint + boss suite). Every
    // hex below is an EXISTING city bucket (sandbag/crate/rug/upholstery
    // colours already minted by the street clutter + apartment furnishers),
    // so no new batch bucket is created by either new program.
    sack: 0x6b6350,       // sandbag / filled sack (clutter bucket)
    crate: 0x6d5a3c,      // shipping crate (clutter bucket)
    steel: 0x39414c,      // locker / rack steel (elevators STEEL bucket)
    lamp: 0xffd9a0,       // warm domestic lamp (interiorlight warm bucket)
    flood: 0xffe9b8,      // hard white worklight (streetlamp bucket)
    rug: 0x6b2f2c,        // deep red rug (apartment bucket)
    sofa: 0x3d4650,       // upholstery (apartment bucket)
    wood: 0x4a3524,       // warm wood (DARKWOOD lighter step)
    door: 0x4a3524,       // a flat's front door — the SAME hex as wood on
                          // purpose: a door is a read, not a new batch bucket.
    marble: 0xd9d5cc,     // pale stone worktop (civic bucket)
    water: 0x2e6f86,      // aquarium water (waterfield bucket)
    gold: 0xb99347,       // brass trim / picture frames (trim bucket)
  };
  const PWT = 0.16;       // thin partition thickness (roomKit idiom)
  // Screen glass is a surface, not paint. Keep a real 2.5cm air gap between
  // it and the bezel so merged static boxes and live CCTV quads never compete
  // for the same depth sample.
  const SCREEN_GAP = 0.025;

  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  // INTERIOR_COHERENCE_V1 — an interior is an ANSWER to "what is this building
  // for" (CBZ.interiorMix + the `residential`/`breakroom` programs). Off →
  // every dispatch falls back to the archetype roll it used before.
  if (CFG.INTERIOR_COHERENCE_V1 == null) CFG.INTERIOR_COHERENCE_V1 = true;
  // INTERIOR_LIFE_V1 — the people and the stakes: declared interior jobs
  // (through city/citystaff.js), residents asleep in real beds after dark, and
  // the occasional robbery in progress. Off → interiors are furnished and empty.
  if (CFG.INTERIOR_LIFE_V1 == null) CFG.INTERIOR_LIFE_V1 = true;
  // citywide ceiling on DECLARED interior jobs. citystaff.js caps live BODIES
  // (VENUE_STAFF_MAX); this caps how many rows we ever push into its list, so a
  // 400-lot city cannot bury the marina and the airside in office receptionists.
  if (CFG.INTERIOR_LIFE_MAX_POSTS == null) CFG.INTERIOR_LIFE_MAX_POSTS = 150;
  // (INTERIOR_SHELL_CLAMP is deliberately NOT defaulted here. The clamp below is
  //  a BUG FIX, not a feature — a piece of furniture outside its own building is
  //  never the design. `CBZ.CONFIG.INTERIOR_SHELL_CLAMP = false` remains an
  //  escape hatch if a host ever legitimately draws past its own footprint.)

  // ========================================================================
  //  THE SHELL IS THE LAW — an interior never leaves its building.
  //
  //  OWNER: "INTERIORS SHOULD NOT SPILL ONTO THE STREET AS MANY LIKE MERIDIAN
  //  TRUST DO."  Meridian Trust is buildings.js's bank, and the spill is not a
  //  bank bug — it is an ARITHMETIC DIALECT problem, and every dresser in the
  //  game speaks a different one:
  //
  //    roomKit / interiorFloorRoom measure from  ±(w/2 − wt − 0.4)   (inside)
  //    furnishInterior (the SHOP dresser, and the one that dresses the bank)
  //      measures every `lat` and `inDepth` from  ±w/2                (OUTSIDE)
  //
  //  So in the shop dresser "hug the side wall" is written as `halfTan − 1.1`
  //  and lands 0.3 m INSIDE the plaster, and the bank's vault partition
  //  (`vlat ± 2.2` about `halfTan − 2.0`) runs to `halfTan + 0.2` — a
  //  full-height pale slab ending 0.2 m OUT THROUGH THE FACADE, on the street.
  //  Chasing those call sites one at a time is the wrong fix; the next dresser
  //  re-types the same mistake. So the law lives in ONE place and every pass
  //  inherits it:
  //
  //    CBZ.interiorShellRect(b)     — the building's own inside, host-local
  //    CBZ.interiorBounded(b, fn)   — run a furnish pass with `b.lbox` clamped
  //
  //  Because EVERY interior box in this game is drawn through the host's own
  //  `lbox` — this kit's programs (`h.b.lbox`), roombuild.js's planner
  //  (`opts.box`), furniture.js's pieces (`opts.box`) and buildings.js's own
  //  furnishers — wrapping that ONE function for the duration of a pass covers
  //  all of them with no edit to any of them. A box wholly outside is REFUSED;
  //  a box straddling a wall is TRIMMED to the wall face rather than moved, so
  //  the design's alignment survives and only the part in the street is lost.
  // ========================================================================
  const SPILL = { checked: 0, clamped: 0, refused: 0, escaped: 0, unbounded: 0, sites: Object.create(null) };
  const SPILL_EPS = 0.005;

  CBZ.interiorShellRect = function (b) {
    if (!b || b.w == null || b.d == null) return null;
    const wt = b.wt != null ? b.wt : 0.4;
    const r = { x0: -b.w / 2 + wt, x1: b.w / 2 - wt, z0: -b.d / 2 + wt, z1: b.d / 2 - wt };
    if (!(r.x1 - r.x0 > 0.5) || !(r.z1 - r.z0 > 0.5)) return null;
    return r;
  };
  // clamp a host-LOCAL rect to the shell. The room resolver runs every rect it
  // hands out through this, so no program can even be ASKED to dress a band
  // that leaves the building.
  CBZ.interiorClampRect = function (b, rect) {
    const R = CBZ.interiorShellRect(b);
    if (!R || !rect) return rect;
    const x0 = Math.max(rect.x0, R.x0), x1 = Math.min(rect.x1, R.x1);
    const z0 = Math.max(rect.z0, R.z0), z1 = Math.min(rect.z1, R.z1);
    if (x0 !== rect.x0 || x1 !== rect.x1 || z0 !== rect.z0 || z1 !== rect.z1) {
      rect.x0 = x0; rect.x1 = x1; rect.z0 = z0; rect.z1 = z1;
    }
    return rect;
  };
  CBZ.interiorBounded = function (b, fn, site) {
    if (typeof fn !== "function") return null;
    const R = (CFG.INTERIOR_SHELL_CLAMP === false) ? null : CBZ.interiorShellRect(b);
    // nested pass (a furnisher calling a program calling the planner): the
    // outer wrap already owns b.lbox, so re-wrapping would double-count.
    if (!R || !b || typeof b.lbox !== "function" || b._interiorBound) {
      if (!R && b && typeof b.lbox === "function") SPILL.unbounded++;
      return fn();
    }
    const raw = b.lbox;
    const key = site || "interior";
    b._interiorBound = true;
    b.lbox = function (lx, ly, lz, bw, bh, bd, col, o) {
      SPILL.checked++;
      const hx = Math.abs(bw) / 2, hz = Math.abs(bd) / 2;
      const x0 = lx - hx, x1 = lx + hx, z0 = lz - hz, z1 = lz + hz;
      if (x0 < R.x0 - SPILL_EPS || x1 > R.x1 + SPILL_EPS ||
          z0 < R.z0 - SPILL_EPS || z1 > R.z1 + SPILL_EPS) {
        SPILL.sites[key] = (SPILL.sites[key] | 0) + 1;
        const cx0 = Math.max(x0, R.x0), cx1 = Math.min(x1, R.x1);
        const cz0 = Math.max(z0, R.z0), cz1 = Math.min(z1, R.z1);
        if (cx1 - cx0 < 0.03 || cz1 - cz0 < 0.03) { SPILL.refused++; return null; }
        SPILL.clamped++;
        lx = (cx0 + cx1) / 2; lz = (cz0 + cz1) / 2;
        bw = cx1 - cx0; bd = cz1 - cz0;
      }
      return raw.call(b, lx, ly, lz, bw, bh, bd, col, o);
    };
    try { return fn(); } finally { b.lbox = raw; b._interiorBound = false; }
  };

  // LATE FIXTURES ARE INTERIORS TOO. The clamp above can only see boxes drawn
  // through b.lbox. Walk-in modules such as bank.js, gunstore.js and forex.js
  // build raw THREE meshes after the shell is finished, often on the city root
  // in world coordinates. Register those groups here and the audit below tests
  // every physical mesh AABB against the same inner wall faces as b.lbox.
  //
  // Sprites are deliberately ignored: their camera-facing screen scale is not a
  // physical footprint. InstancedMesh is expanded instance-by-instance so an
  // airport bench at x=100 cannot hide behind its prototype geometry at x=0.
  const FIXTURE = { records: [], serial: 0 };

  function fixtureWorldShell(b) {
    const R = CBZ.interiorShellRect(b);
    if (!R) return null;
    const ox = b.ox != null ? +b.ox
      : (b.group && b.group.position ? +(b.group.position.x || 0) : 0);
    const oz = b.oz != null ? +b.oz
      : (b.group && b.group.position ? +(b.group.position.z || 0) : 0);
    const oy = b.group && b.group.position ? +(b.group.position.y || 0) : 0;
    const top = b.h != null ? oy + Math.max(0, +b.h) : Infinity;
    return {
      minX: ox + R.x0, maxX: ox + R.x1,
      minZ: oz + R.z0, maxZ: oz + R.z1,
      minY: oy, maxY: top,
    };
  }
  CBZ.interiorWorldShell = fixtureWorldShell;

  function boxContainment(b, box, eps) {
    const shell = fixtureWorldShell(b);
    eps = eps == null ? 0.02 : Math.max(0, +eps || 0);
    if (!shell || !box) return { inside: false, unbounded: true, shell: shell };
    const over = {
      left: Math.max(0, shell.minX - box.minX),
      right: Math.max(0, box.maxX - shell.maxX),
      front: Math.max(0, shell.minZ - box.minZ),
      back: Math.max(0, box.maxZ - shell.maxZ),
      below: Math.max(0, shell.minY - box.minY),
      above: isFinite(shell.maxY) ? Math.max(0, box.maxY - shell.maxY) : 0,
    };
    const outside = over.left > eps || over.right > eps || over.front > eps ||
      over.back > eps || over.below > eps || over.above > eps;
    return { inside: !outside, unbounded: false, shell: shell, overBy: over };
  }
  CBZ.interiorContainsWorldBox = boxContainment;

  CBZ.interiorTrackFixture = function (site, b, root, opts) {
    if (!b || !root) return null;
    const key = String(site || "late-fixture");
    // Re-registering a lazy module after an arena rebuild replaces its dead
    // record instead of growing an audit history across worlds.
    for (let i = FIXTURE.records.length - 1; i >= 0; i--) {
      const old = FIXTURE.records[i];
      if (old.root === root || (old.site === key && (!old.root || !old.root.parent)))
        FIXTURE.records.splice(i, 1);
    }
    const rec = { id: ++FIXTURE.serial, site: key, b: b, root: root, opts: opts || {} };
    FIXTURE.records.push(rec);
    return rec;
  };
  CBZ.interiorFixtureRegistry = function () {
    return FIXTURE.records.map(function (rec) {
      return {
        id: rec.id, site: rec.site,
        rootType: rec.root && rec.root.type || null,
        children: rec.root && rec.root.children ? rec.root.children.length : 0,
        parentType: rec.root && rec.root.parent && rec.root.parent.type || null,
        attached: fixtureAttached(rec.root, CBZ.city && CBZ.city.arena && CBZ.city.arena.root),
      };
    });
  };

  function fixtureAttached(root, arenaRoot) {
    if (!root || !root.parent) return false;
    if (!arenaRoot) return true;
    const seen = new Set();
    for (let p = root, depth = 0; p && depth < 128; p = p.parent, depth++) {
      if (p === arenaRoot) return true;
      if (seen.has(p)) return false;
      seen.add(p);
    }
    return false;
  }
  function finiteBox(b) {
    return b && isFinite(b.min.x) && isFinite(b.min.y) && isFinite(b.min.z) &&
      isFinite(b.max.x) && isFinite(b.max.y) && isFinite(b.max.z);
  }
  function plainBox(b) {
    return {
      minX: +b.min.x.toFixed(4), maxX: +b.max.x.toFixed(4),
      minY: +b.min.y.toFixed(4), maxY: +b.max.y.toFixed(4),
      minZ: +b.min.z.toFixed(4), maxZ: +b.max.z.toFixed(4),
    };
  }

  CBZ.interiorFixtureAudit = function (siteOnly) {
    const THREE = window.THREE;
    const arenaRoot = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const out = {
      fixtures: 0, pieces: 0, outsideFixtures: 0, escapedPieces: 0,
      unbounded: 0, invalid: 0, sites: {}, escapes: [],
    };
    if (!THREE) return out;
    const im = new THREE.Matrix4();
    const wm = new THREE.Matrix4();

    for (let ri = 0; ri < FIXTURE.records.length; ri++) {
      const rec = FIXTURE.records[ri];
      if (siteOnly && rec.site !== siteOnly) continue;
      if (!fixtureAttached(rec.root, arenaRoot)) continue;
      const shell = fixtureWorldShell(rec.b);
      const stat = out.sites[rec.site] || (out.sites[rec.site] = {
        fixtures: 0, pieces: 0, escaped: 0, unbounded: 0,
        shell: shell, bounds: null,
      });
      out.fixtures++; stat.fixtures++;
      if (!shell) { out.unbounded++; stat.unbounded++; continue; }
      let fixtureEscaped = false;
      const targets = typeof rec.opts.objects === "function"
        ? rec.opts.objects() : rec.opts.objects;
      const roots = targets && targets.length ? targets : [rec.root];

      function recordBox(raw, object, instance) {
        const keys = ["minX", "maxX", "minY", "maxY", "minZ", "maxZ"];
        for (let k = 0; k < keys.length; k++) {
          if (!isFinite(+raw[keys[k]])) { out.invalid++; return; }
        }
        if (+raw.minX > +raw.maxX || +raw.minY > +raw.maxY || +raw.minZ > +raw.maxZ) {
          out.invalid++; return;
        }
        const pb = {};
        for (let k = 0; k < keys.length; k++) pb[keys[k]] = +(+raw[keys[k]]).toFixed(4);
        out.pieces++; stat.pieces++;
        if (!stat.bounds) stat.bounds = Object.assign({}, pb);
        else {
          stat.bounds.minX = Math.min(stat.bounds.minX, pb.minX);
          stat.bounds.maxX = Math.max(stat.bounds.maxX, pb.maxX);
          stat.bounds.minY = Math.min(stat.bounds.minY, pb.minY);
          stat.bounds.maxY = Math.max(stat.bounds.maxY, pb.maxY);
          stat.bounds.minZ = Math.min(stat.bounds.minZ, pb.minZ);
          stat.bounds.maxZ = Math.max(stat.bounds.maxZ, pb.maxZ);
        }
        const hit = boxContainment(rec.b, pb, rec.opts.eps);
        if (hit.inside) return;
        fixtureEscaped = true;
        out.escapedPieces++; stat.escaped++;
        if (out.escapes.length < 80) out.escapes.push({
          site: rec.site,
          object: object || "declared-box",
          instance: instance == null ? null : instance,
          box: pb,
          shell: hit.shell,
          overBy: hit.overBy,
        });
      }

      function inspect(node) {
        if (!node || !node.isMesh || !node.geometry ||
            (node.userData && node.userData.interiorAuditIgnore)) return;
        const geo = node.geometry;
        if (!geo.boundingBox && geo.computeBoundingBox) geo.computeBoundingBox();
        if (!geo.boundingBox) { out.invalid++; return; }
        const count = node.isInstancedMesh ? Math.max(0, node.count | 0) : 1;
        for (let ii = 0; ii < count; ii++) {
          const bb = geo.boundingBox.clone();
          if (node.isInstancedMesh) {
            node.getMatrixAt(ii, im);
            wm.multiplyMatrices(node.matrixWorld, im);
            bb.applyMatrix4(wm);
          } else bb.applyMatrix4(node.matrixWorld);
          if (!finiteBox(bb)) { out.invalid++; continue; }
          recordBox(plainBox(bb), node.name || node.type || "Mesh",
            node.isInstancedMesh ? ii : null);
        }
      }
      for (let oi = 0; oi < roots.length; oi++) {
        const obj = roots[oi];
        if (!obj) continue;
        // Never let a malformed scene graph turn a QA query into an infinite
        // recursive traverse. The cap is orders above these small fixture
        // groups; hitting it is itself invalid audit data and therefore fails
        // the browser gate.
        const stack = [obj], seen = new Set();
        let walked = 0;
        while (stack.length) {
          const node = stack.pop();
          if (!node || seen.has(node)) { if (node) out.invalid++; continue; }
          seen.add(node);
          if (++walked > 20000) { out.invalid++; break; }
          if (node.updateWorldMatrix) node.updateWorldMatrix(true, false);
          else if (node.updateMatrixWorld) node.updateMatrixWorld(false);
          inspect(node);
          const kids = node.children || [];
          for (let ci = kids.length - 1; ci >= 0; ci--) stack.push(kids[ci]);
        }
      }
      // Static batching is allowed to move/remove source meshes after the
      // fixture builder runs. Owners can declare analytical world AABBs for
      // those pieces so optimization never erases them from the audit.
      const declared = typeof rec.opts.boxes === "function"
        ? rec.opts.boxes() : rec.opts.boxes;
      if (declared && declared.length) for (let bi = 0; bi < declared.length; bi++) {
        const dbox = declared[bi];
        if (!dbox) { out.invalid++; continue; }
        recordBox(dbox, dbox.name || "declared-box", bi);
      }
      if (fixtureEscaped) out.outsideFixtures++;
    }
    return out;
  };

  // host accessors — a buildings.js `b` satisfies this natively; other
  // builders pass any object with the same three-to-six fields.
  function host(ctx, r) {
    const b = ctx && ctx.b;
    if (!b || typeof b.lbox !== "function") return null;
    const fh = b.FH != null ? b.FH : 3.2;
    let fk = (ctx && ctx.floor != null) ? ctx.floor
      : ((ctx && ctx.opts && ctx.opts.floor != null) ? ctx.opts.floor : null);
    if (fk == null && r && r.y != null) {
      fk = r.y > 0.5 ? Math.max(0, Math.round(r.y / (fh || 3.2))) : 0;
    }
    const h = {
      b: b,
      ox: b.ox != null ? b.ox : 0,
      oz: b.oz != null ? b.oz : 0,
      fh: fh,
      floorK: fk,
      walls: (ctx.opts && ctx.opts.walls) || null,      // the faces of the walls round the room, where it is one of several on its storey
      clear: function (x, z, pad, level) {
        const lv = level !== undefined ? level : h.floorK;
        return !b.clearFloorPoint || b.clearFloorPoint(x, z, pad == null ? 0.7 : pad, lv);
      },
    };
    return h;
  }
  function cx(r) { return (r.x0 + r.x1) / 2; }
  function cz(r) { return (r.z0 + r.z1) / 2; }

  // ---- the SHELL every program starts from: floor + light. This alone IS
  // the "empty" archetype — a clean, finished, lit room with nothing in it.
  //
  // THE FLOOR LAW. The storey's walk surface is its slab top, r.y
  // (b.floorTops[k]: the platform physics stands every body on). A drawn
  // finish may sit at most 2 cm over it: FINISH is where this covering's top
  // is, and every rug, band or plinth a program lays goes on r.y, never on
  // an imagined covering. OWNER: "your feet go underground" — the covering
  // used to top out 4 cm over the slab and the state rooms laid rugs and
  // marble 17-21 cm over it, so every body stood inside the floor.
  // `fin`: how high the covering lies, for a plan that lays floors of its own
  // over it (they are at FINISH, and two faces in one plane flicker).
  // `dark` drops the ceiling strip: an UNLIT storey in a lit tower, which is a
  // deliberate read from the street and the one variant that must be per-FLOOR.
  const FINISH = 0.012;
  CBZ.INTERIOR_FINISH = FINISH;
  const SHELL_FLOOR_MATS = new Map();
  function shellFloorMat(hex) {
    const k = hex >>> 0;
    let m = SHELL_FLOOR_MATS.get(k);
    if (!m && window.THREE) {
      // (it lies 12 mm over the slab: a constant step is enough. The slope's share came through the boards a flat has
      //  12 mm over this, city/fitout.js stillMat, wherever they were seen aslant: past five metres every home had a blue floor)
      m = new THREE.MeshLambertMaterial({ color: k, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 });
      m._shared = true;
      SHELL_FLOOR_MATS.set(k, m);
    }
    return m || null;
  }
  // a ceiling strip's height over a floor at y: flush under the slab above,
  // whose underside is floorTops[k+1] - 0.2. The ground floor's own top is
  // 0.14, not 0, so `h.fh - 0.205` put its strip 14 cm into the slab.
  function ceilOff(h, y) { return (y < 0.5 ? h.fh - y : h.fh) - 0.205; }
  // PARTITION HEIGHT — flush with the underside of the slab above (never
  // poking up through floor 1's finished oak as a 4 cm stepless trip-wall!).
  function wallHeight(h, y) {
    const b = h && h.b;
    if (b && Array.isArray(b.floorTops) && b.floorTops.length >= 2) {
      for (let i = 0; i < b.floorTops.length - 1; i++) {
        if (Math.abs(b.floorTops[i] - y) < 0.35) return Math.max(2.2, b.floorTops[i + 1] - 0.20 - y);
      }
    }
    return Math.max(2.2, (y < 0.5 ? h.fh - y : h.fh) - 0.20);
  }
  function shell(h, r, dark, fin) {
    const w = Math.max(1, r.x1 - r.x0), d = Math.max(1, r.z1 - r.z0);
    // r.y is a slab top (interiorProgram lifts a ground room onto the poured
    // slab); a slabless host at grade keeps its covering over the lot's
    // 0.10 yard pad (there is no slab to be flush with)
    // (fin 0: none. The fit-out lays this storey's floor on the slab itself, and where it stops, the stair's landing, the slab's concrete is the floor)
    const top = r.y < 0.1 ? r.y + 0.15 : r.y + (fin || FINISH);
    if (fin !== 0 || r.y < 0.1) h.b.lbox(cx(r), top - 0.02, cz(r), w, 0.04, d, P.floor, { cast: false, mat: shellFloorMat(P.floor) });
    if (dark) return;
    // FLUSH with the slab's underside (fh - 0.20), 4 mm deep (a program's own
    // strips are 1 cm deep, and one may cross it): from the street
    // it is the lit ceiling of the floor; walked into, the fit-out's finished
    // ceiling (at ceil - 0.012) covers it and its own fixtures take over. The
    // old strip hung 8 cm below that ceiling as a glowing slab in mid-air.
    const m = h.b.lbox(cx(r), r.y + ceilOff(h, r.y) + 0.003, cz(r), Math.min(w * 0.6, 8.0), 0.004, 0.5, P.light,
      { emissive: P.light, ei: 0.32, cast: false });
    ceilingStrip(m);
  }
  // A TASK CHAIR (eager, 6 boxes): a cross base, a gas lift, the pad whose TOP
  // is exactly `cush` (the anchor's cushionH), a back on its stem behind the
  // sitter. (fx,fz) is the axis-aligned way the sitter looks. The old program
  // chairs were a pad and a back floating in the air with nothing under them.
  //
  // NOW: the kit's task chair (city/furniture.js F.taskChair: spokes,
  // casters, gas lift, pad, back, arms), LOOSE in the building (looseOf): a
  // chair you shove across the floor and bowl over at a run, its seat riding
  // with it. This used to be six collider-free boxes of its own, a second
  // task chair beside the kit's, and you ran straight through every one in
  // every office in the city. Cushion 0.45, the kit's (the anchors say so).
  const TASK_TONE = { cloth: P.chair };
  function taskChair(h, x, y, z, fx, fz) {
    const F = CBZ.furnish;
    const yaw = Math.atan2(fx, fz);
    if (F && F.taskChair) {
      try { return F.taskChair(x, y, z, yaw, { box: boxOf(h), ox: h.ox, oz: h.oz, oy: 0, tone: TASK_TONE, loose: looseOf(h) }); }
      catch (e) {}
    }
    // no kit: a static, SOLID pad and back
    const L = h.b.lbox, o = { cast: false }, ax = Math.abs(fx) > 0.5;
    L(x, y + 0.035, z, 0.6, 0.03, 0.07, P.bezel, o);
    L(x, y + 0.035, z, 0.07, 0.03, 0.6, P.bezel, o);
    L(x, y + 0.205, z, 0.06, 0.355, 0.06, P.bezel, o);
    L(x, y + 0.415, z, 0.5, 0.07, 0.5, P.chair, { cast: false, solid: true, y0: y, y1: y + 0.42 });
    L(x - fx * 0.27, y + 0.79, z - fz * 0.27, ax ? 0.07 : 0.46, 0.46, ax ? 0.46 : 0.07, P.chair, { cast: false, solid: true, y0: y, y1: y + 1.02 });
    return null;
  }
  // the host's group and collider ledger, for a LOOSE piece (furniture.js
  // makeLoose): a buildings.js shell has both; anything else gets the static,
  // solid piece it always got
  function looseOf(h) {
    const b = h && h.b;
    if (!b || !b.group || !b.group.isObject3D || !Array.isArray(b.colliders)) return null;
    return { parent: b.group, ledger: b.colliders, mode: "city" };
  }
  /* WHAT FURNITURE IS DRAWN THROUGH. The building's own box takes a colour for light, not for paint (city/fitout.js TRUE_COLOUR): a
     leaf's green came out of it as mint and brown leather as pink. Where a floor is finished from its book, its walls, floors and
     rugs give their colours as they are seen, and what stands on them does the same (CBZ.furnishSeen, city/furniture.js). */
  function boxOf(h) {
    const b = h.b; if (!CBZ.furnishSeen || CV_FIT.h !== h) return b.lbox;
    return h._seenBox || (h._seenBox = CBZ.furnishSeen(function () { return b.lbox.apply(b, arguments); }));
  }
  // rect containment — programs that place relative to a DOOR (lobby) can
  // aim outside a small plate; hosts without clearFloorPoint get no bounds
  // check for free, so the kit carries its own.
  function inRect(r, x, z, m) { return x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m; }

  // ========================================================================
  //  A WALL YOU WALK THROUGH IS A PAINTING OF A WALL.
  //
  //  OWNER: "interiors have tons of fake walls and shit fake interiors, i dont
  //  like interior walls unless they are intentional, aka locked apartment you
  //  have key to that allows interior walls in an apartment building, bank
  //  vault, but i like open space and theres a lot of unnecessary walls rn."
  //
  //  So this kit now draws exactly TWO kinds of interior wall and no third:
  //    · a SOLID partition — a box WITH a collider, which is a boundary you
  //      have to walk AROUND, and is only drawn where the room on the far side
  //      is a real place: a flat, a vault, a named state room.
  //    · nothing at all.
  //  Every decorative divider that used to cut a desk farm, a meeting floor, a
  //  shop back-of-house or an office break corner in half is DELETED, not
  //  demoted — an office plate is one open floor now. The old `wallX`/`wallZ`
  //  were explicitly documented as "NON-collider ... invisible to the carve/
  //  breach picker", which is the whole complaint written down as a feature.
  //
  //  Cost: a solid partition is a box with a y-banded collider, exactly like
  //  every facade wall the same lbox already draws. core/batch.js still MERGES
  //  it (a collider-referenced mesh goes down the wall path, keeps its identity
  //  hidden for LOS/carve and costs no extra draw call), so open-plan-by-
  //  default is a net REDUCTION in geometry and the survivors are free.
  // ========================================================================
  const WALLOPT = { cast: false, solid: true };
  // the wall itself, floor to slab: a look and a round stop at it too (over a doorway there is nothing worth a box)
  const WALLSEE = { cast: false, solid: true, los: true, inner: true };
  const WALL_TALLY = { solid: 0, doors: 0 };

  /* A partition is written down with the house, whoever draws it: the storey it stands in may be finished by another plan than the one
     that stood it (the guards' room in City Hall's upper floor: its book was put aside with it, and its wall stayed bare). A floor
     that is finished from its own book (plainFloor, below) has it in there too. It runs to the walls of its room: h.walls, the faces
     somebody told us, or the shell's own; the rect a room is planned in stops short of them, and the wall did too. */
  function booked(h, y, axis, at, lo, hi, gap, gapW, wallH) {
    const own = CV_FIT.plain && CV_FIT.h && CV_FIT.h.b === h.b, S = h.walls || (own ? CV_FIT.rooms[0] : null);
    if (S) { const a = S[axis + "0"], b = S[axis + "1"]; if (Math.abs(lo - a) < 0.6) lo = a; if (Math.abs(b - hi) < 0.6) hi = b; }
    const r = { axis: axis, at: at, t: PWT, lo: lo, hi: hi, top: y + wallH, gaps: gap > lo && gap < hi ? [{ c: gap, w: gapW, h: wallH - 0.36 }] : [] };
    CBZ.stoodWall(h.b, r); if (own) CV_FIT.runs.push(r);
    return [lo, hi];
  }

  /* A PARTITION THAT STANDS FROM THE START, IN A STOREY WHOSE ROOMS ARE FITTED OUT LATER (the guards' room upstairs in City Hall,
     the wall before its back office, city/buildings.js), is written down with the house: whoever finishes the walls of that storey
     finishes this one with them (city/fitout_rooms.js). A wall { axis, at, t, lo, hi, gaps, top }, as the fit-out's own. */
  CBZ.stoodWall = function (b, r) { const u = (b && b.group && b.group.userData) || b; if (u) (u.stoodWalls || (u.stoodWalls = [])).push(r); };
  CBZ.stoodWalls = function (b) { const u = (b && b.group && b.group.userData) || b; return (u && u.stoodWalls) || []; };

  // a SOLID partition along X at fixed z with ONE doorway + lintel over it.
  function wallX(h, y, z, x0, x1, gapX, gapW, wallH) {
    gapW = gapW || 1.8;
    const E = booked(h, y, "x", z, Math.min(x0, x1), Math.max(x0, x1), gapX, gapW, wallH), lo = E[0], hi = E[1];
    const segs = (gapX > lo && gapX < hi) ? [[lo, gapX - gapW / 2], [gapX + gapW / 2, hi]] : [[lo, hi]];
    for (let i = 0; i < segs.length; i++) {
      const s0 = segs[i][0], s1 = segs[i][1];
      if (s1 - s0 < 0.2) continue;
      h.b.lbox((s0 + s1) / 2, y + wallH / 2, z, s1 - s0, wallH, PWT, P.wall, WALLSEE);
      WALL_TALLY.solid++;
    }
    if (gapX > lo && gapX < hi) {
      h.b.lbox(gapX, y + wallH - 0.18, z, gapW, 0.36, PWT, P.wall, WALLOPT);
      WALL_TALLY.solid++;
    }
  }
  // the same partition running along Z at fixed x (the ±x-door twin).
  function wallZ(h, y, x, z0, z1, gapZ, gapW, wallH) {
    gapW = gapW || 1.8;
    const E = booked(h, y, "z", x, Math.min(z0, z1), Math.max(z0, z1), gapZ, gapW, wallH), lo = E[0], hi = E[1];
    const segs = (gapZ > lo && gapZ < hi) ? [[lo, gapZ - gapW / 2], [gapZ + gapW / 2, hi]] : [[lo, hi]];
    for (let i = 0; i < segs.length; i++) {
      const s0 = segs[i][0], s1 = segs[i][1];
      if (s1 - s0 < 0.2) continue;
      h.b.lbox(x, y + wallH / 2, (s0 + s1) / 2, PWT, wallH, s1 - s0, P.wall, WALLSEE);
      WALL_TALLY.solid++;
    }
    if (gapZ > lo && gapZ < hi) {
      h.b.lbox(x, y + wallH - 0.18, gapZ, PWT, 0.36, gapW, P.wall, WALLOPT);
      WALL_TALLY.solid++;
    }
  }

  /* ========================================================================
     THE UNIT DOOR — the one interior door in this game that is LOCKED.

     OWNER: "i dont like interior walls unless they are intentional, aka
     locked apartment you have key to that allows interior walls in an
     apartment building."  A flat is exactly that exception, so a flat gets
     REAL walls and a real front door, and the door answers to two things and
     nothing else:

       (a) the player OWNS this address (zillow/realestate — CBZ.cityOwnsLot),
       (b) the player is CARRYING its key (CBZ.cityKeys.has("apt:...")),
           which residents carry (housing.js hands it out with the lease) and
           which therefore moves by pickpocket, corpse loot or hostage — the
           key system's own routes, not a second copy of them here.

     Absent city/keys.js entirely, (b) is simply never true and the door stays
     shut unless you own the place. It never crashes and it never opens.

     A door OPENED stays open until somebody shuts it with [E] again: state on
     the record, no timer. Open = the leaf's merged vertex slice is zeroed
     (CBZ.batchWallHide, the same seam cityFracture punches walls with) and its
     collider leaves CBZ.colliders — bank.js's vault-door idiom exactly.

     COST: the leaf is a plain collider-referenced box, so core/batch.js merges
     it like any other wall — 4k doors, zero extra draw calls. Lookup is an 8 m
     spatial hash (the collider grid's own cell size), so the interaction zone
     never scans the list.
     ======================================================================== */
  const DOOR_H = 2.15;                  // leaf height (the wall above it is fixed)
  const UNIT_CELL = 8;
  const UNIT_DOORS = [];
  const UNIT_GRID = new Map();
  function unitCellKey(x, z) { return Math.floor(x / UNIT_CELL) + "," + Math.floor(z / UNIT_CELL); }
  let UNIT_SEQ = 0;                     // every record's filing number (the streamer's mark)
  function unitFile(d) {
    d._seq = ++UNIT_SEQ;
    UNIT_DOORS.push(d);
    const k = unitCellKey(d.x, d.z);
    let a = UNIT_GRID.get(k);
    if (!a) { a = []; UNIT_GRID.set(k, a); }
    a.push(d);
    if (CBZ.bodyDoors && d.col) CBZ.bodyDoors.tag(d.col, CITY_DOORS, d);
  }
  /* PEOPLE OPEN THESE DOORS TOO (systems/bodydoors.js: a body walking a route
     through a shut door opens it if it is cleared, and it shuts behind it).
     Who is cleared for which door of this kit:
       a room of state, an office (free: true)   anybody
       a door somebody kicked in                 anybody (it no longer locks)
       the Situation Room (a secured door)       the President's staff, his
                                                 detail, and police
       a flat (locked)                           whoever carries its key
                                                 (housing.js hands the tenant
                                                 one with the lease) */
  function isCopBody(a) {
    if (a.kind === "cop" || a.kind === "swat" || a.swat || a.copRank) return true;
    return !!(CBZ.cityCops && CBZ.cityCops.indexOf(a) >= 0);
  }
  const CITY_DOORS = {
    name: "city",
    isOpen: function (d) { return !!d.open; },
    set: function (d, v, by, who) { return unitSetOpen(d, v, by === "push" ? "push" : "body", who); },
    // THE PLAYER WALKS THROUGH what anybody may open (a room of state, an
    // office) or a door already forced; a locked flat and the Situation
    // Room's secured door still want his [E] (a key, a clearance)
    playerMay: function (d) {
      if (!unitMayOpen(d)) return false;
      if (!d.free && !d.forced && !d.playerTenant && !CBZ.cityKeys?.has?.(d.id) && unitKeyed(d))
        CBZ.cityKeys?.grant?.(d.id,"Key to " + d.label);
      return true;
    },
    // locked: the hand on the knob, and the leaf knocks in its frame (systems/bodydoors.js)
    rattle: function (d, who) {
      if (d.open || !CBZ.bodyDoors || !CBZ.bodyDoors.rattle || (who === CBZ.player && unitMayOpen(d))) return;
      if (who === CBZ.player && CBZ.doorDenied) {
        CBZ.doorDenied(d,d.x,d.z);
        return;
      }
      CBZ.bodyDoors.rattle(d, who, function () { const pv = hang(d); return pv ? leafOf(pv) : null; }, d.x, d.z);
    },
    // a door the player opened (or shut) is his, not a body's to close
    ownedByBody: function (d) { return !!d._byBody; },
    may: function (d, a) {
      if (!a) return d.free === true;
      if (a.dead || a.ko > 0 || a.isPlayer) return false;
      if (d.free === true || d.forced) return true;
      if (typeof d.free === "function") return a.organization === "state" || !!a._detailBrain || !!a._det || !!a._protUnit || a.kind === "security" || isCopBody(a);
      const K = CBZ.cityKeys;
      return !!(K && typeof K.pedHas === "function" && K.pedHas(a, d.id));
    },
    bodies: function () { return [CBZ.cityPeds, CBZ.cityCops]; },
  };
  function unitDoorsReset() { if (CBZ.doorwork) for (let i = 0; i < UNIT_DOORS.length; i++) CBZ.doorwork.gone(UNIT_DOORS[i]); if (CBZ.doorLeaf) CBZ.doorLeaf.clear(); if (CBZ.bodyDoors) for (let i = 0; i < UNIT_DOORS.length; i++) CBZ.bodyDoors.untag(UNIT_DOORS[i].col); DOOR_KEEP.refused.length = 0; SWINGING.length = 0; STATE_ROOMS.length = 0; STATE_OPENINGS.length = 0; STATE_MOUNTS.length = 0; FIN_SETS.clear(); UNIT_DOORS.length = 0; UNIT_GRID.clear(); WALL_TALLY.solid = 0; WALL_TALLY.doors = 0; }

  // THE LEAF. Drawn through the host's lbox WITHOUT its own collider (lbox
  // splits a box that crosses a stair hole into pieces and pushes one
  // collider per piece, so "the last collider is this leaf's" was a guess:
  // when it guessed wrong the door was drawn, solid, and never registered, a
  // wall you could not open). The door's collider is made here, from the
  // mesh the host actually drew, with ref = that mesh (core/batch.js's wall
  // pass keeps a slice per referenced mesh, which is what hides it on open).
  function doorLeaf(h, lx, ly, lz, bw, bh, bd, hex) {
    const leaf = h.b.lbox(lx, ly, lz, bw, bh, bd, hex, { cast: false, _clipped: true });
    if (!leaf || !leaf.position || !leaf.parent) return null;
    const px = leaf.position.x, pz = leaf.position.z, sx = Math.abs(leaf.scale.x), sz = Math.abs(leaf.scale.z);
    const col = { minX: h.ox + px - sx / 2, maxX: h.ox + px + sx / 2, minZ: h.oz + pz - sz / 2, maxZ: h.oz + pz + sz / 2,
      ref: leaf, y0: leaf.position.y - leaf.scale.y / 2, y1: leaf.position.y + leaf.scale.y / 2, door: true };
    if (CBZ.colliderAdd) CBZ.colliderAdd(col);
    else if (CBZ.colliders) CBZ.colliders.push(col);
    return { leaf: leaf, col: col };
  }

  // A DOOR ANYBODY MAY OPEN (a room of state, an office, a briefing room):
  // the leaf in the doorway at local (lx, lz) on floor y, the wall running
  // along x (runX) or z, `hinge` -1/+1 = the jamb on the -/+ side along the
  // wall, `side` -1/+1 = the side of the wall the leaf swings to.
  function freeDoor(h, y, lx, lz, runX, w, hh, hex, hinge, side, label, k) {
    const L = doorLeaf(h, lx, y + hh / 2, lz, runX ? w - 0.02 : 0.06, hh - 0.01, runX ? 0.06 : w - 0.02, hex);
    if (!L) return null;
    const d = {
      id: "door:" + Math.round((h.ox + lx) * 10) + ":" + Math.round((h.oz + lz) * 10) + ":" + (k != null ? k : Math.round(y * 10)),
      label: label || "the door", open: false, free: true,
      x: h.ox + lx, z: h.oz + lz, y: y + 0.2, floorY: y, top: y + 3,
      mesh: L.leaf, col: L.col, b: h.b, ox: h.ox, oz: h.oz,
      runX: runX, w: w, h: hh, hex: hex, hinge: hinge || -1, side: side || 1, kit: true,
    };
    unitFile(d);
    doorKeep(h, y, lx, lz, runX, w);
    WALL_TALLY.doors++;
    return d;
  }
  // THE DOOR'S FLOOR IS NOBODY'S FURNITURE. Every door files a keep-clear
  // box on its building (the opening and 1.2 m either side of the wall, on
  // its storey); a furnisher asks doorBlocked() before it sets a piece down,
  // so a credenza is never parked across the door to the director's office.
  const DOOR_KEEP = { refused: [] };
  function doorKeep(h, y, lx, lz, runX, w) {
    const b = h.b;
    if (!b) return;
    const a = w / 2 + 0.25, n = 1.2;
    (b._doorKeep || (b._doorKeep = [])).push({ y: y,
      x0: lx - (runX ? a : n), x1: lx + (runX ? a : n), z0: lz - (runX ? n : a), z1: lz + (runX ? n : a) });
  }
  function doorBlocked(h, y, lx, lz, pad) {
    const K = h && h.b && h.b._doorKeep;
    if (!K) return false;
    for (let i = 0; i < K.length; i++) {
      const k = K[i];
      if (Math.abs(k.y - y) > 1.0) continue;
      if (lx > k.x0 - pad && lx < k.x1 + pad && lz > k.z0 - pad && lz < k.z1 + pad) { DOOR_KEEP.refused.push({ x: h.ox + lx, z: h.oz + lz, y: y }); return true; }
    }
    return false;
  }

  // A WIDE OPENING GETS A PAIR: two leaves, each hinged on its own jamb and
  // swinging the same way, one E opening both (a 1.7 m single leaf is a
  // barn door). `hinge` picks the jamb of a single leaf.
  function freeDoorway(h, y, lx, lz, runX, w, hh, hex, hinge, side, label, k) {
    if (w < 1.6) return freeDoor(h, y, lx, lz, runX, w, hh, hex, hinge, side, label, k);
    const ux = runX ? 1 : 0, uz = runX ? 0 : 1, q = w / 4;
    const a = freeDoor(h, y, lx - ux * q, lz - uz * q, runX, w / 2 + 0.014, hh, hex, -1, side, label, k);      // (6 mm between the leaves)
    const b = freeDoor(h, y, lx + ux * q, lz + uz * q, runX, w / 2 + 0.014, hh, hex, 1, side, label, k);
    if (a && b) { a.pair = b; b.pair = a; b.id += "b"; }
    return a || b;
  }

  // fill a partition's doorway with a locked leaf. `axis` is the axis the WALL
  // RUNS along ("x" → fixed z at `at`, doorway centred on `gap` in x).
  function unitDoor(h, y, axis, at, gap, gapW, wallH, id, label, side) {
    const alongX = axis === "x";
    const lx = alongX ? gap : at, lz = alongX ? at : gap;
    const L = doorLeaf(h, lx, y + DOOR_H / 2, lz, alongX ? gapW : PWT, DOOR_H, alongX ? PWT : gapW, P.door);
    if (!L) return null;
    const leaf = L.leaf, col = L.col;
    // the wall ABOVE the leaf, so a doorway is a hole in a wall and not a gap
    // in a fence. (The lintel the partition already drew sits over this.)
    const overH = wallH - 0.36 - DOOR_H;
    if (overH > 0.06)
      h.b.lbox(lx, y + DOOR_H + overH / 2, lz,
        alongX ? gapW : PWT, overH, alongX ? PWT : gapW, P.wall, WALLOPT);
    // (its knob, rose and hinges are the real leaf's, hung when you are near:
    // see THE LEAF YOU SEE below. A handle merged onto the far slab floated
    // through the real leaf the moment it was hung.)
    const d = {
      id: id, label: label, open: false,
      x: h.ox + lx, z: h.oz + lz, y: y + 0.2, floorY: y, top: y + wallH,
      mesh: leaf, col: col, b: h.b, ox: h.ox, oz: h.oz,
      // the hinge: at the -run jamb, the leaf swinging into the unit
      runX: alongX, w: gapW, h: DOOR_H, hex: P.door, hinge: -1, side: side || 1, kit: true,
    };
    unitFile(d);
    doorKeep(h, y, lx, lz, alongX, gapW);
    WALL_TALLY.doors++;
    return d;
  }

  /* ---- OPEN / SHUT — the one door verb every interior door answers --------
     THE LEAF YOU SEE IS A DOOR. OWNER (iPad): "they don't even look like doors
     until you press them and open them". The SHUT door was the plan's
     placeholder: one flat brown box merged into the building (zero draw
     calls, 4k of them in the city), and the only other leaf, built on the
     first E, was another box with a box for a knob. Now every door this kit
     files (d.kit) has ONE real leaf, hung on its pivot, and that is the door
     you see shut, opening and open whenever you are near it (DRESS_R, on your
     storey): stiles and rails, raised panels in their fields (six on a full
     leaf), a brass knob and rose and an escutcheon on both faces, three
     hinge knuckles on the swing side; painted on a house of state, wood on a
     flat. The flat box stays the door seen from the street (hidden, its
     merged slice zeroed, while the leaf is up), so the city keeps its draw
     calls. Open: the collider leaves CBZ.colliders AT ONCE; shut: it comes
     back when nobody stands in the doorway. */
  const SWINGING = [];
  let swingGeo = null;
  const LEAF_T = 0.045;
  const LEAF_GEO = new Map();         // "L|H|face|style" -> { wood, brass, parts }
  const LEAF_MAT = new Map();
  const PLAQUE_MAT = new Map();       // "unit|owned" -> MeshLambertMaterial
  let plaqueGeoStd = null, plaqueGeoOwn = null, beaconGeoOwn = null, beaconMatOwn = null;
  function plaqueShort(label) {
    return String(label || "").replace(/^(Unit|Room)\s+/i, "").trim().slice(0, 8) || "";
  }
  function isOwnedHomeDoor(d) {
    if (!d || d.free) return false;
    if (d.playerTenant) return true;
    const lot = unitLot(d);
    if (!lot) return false;
    const b = lot.building;
    const owns = !!((CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) ||
      (b && b.home && b.home.owned) ||
      (CBZ.game && CBZ.game.cityHome && CBZ.game.cityHome.lot === lot) ||
      (CBZ.cityHomeKey && CBZ.cityHomeKey(lot)));
    if (!owns) return false;
    const fl = b && b._flat;
    if (fl && fl.unit && fl.unit.id === d.id) return true;
    const hu = (b && b._homeUnit) || (d.b && d.b._homeUnit);
    if (hu && hu.id === d.id) return true;
    if (b && b.home && b.home.unitId && b.home.unitId === d.id) return true;
    return !!d.isHomeUnit;
  }
  function doorPlaqueMat(shortCode, owned) {
    const key = (owned ? "OWN|" : "STD|") + shortCode;
    let m = PLAQUE_MAT.get(key);
    if (m) return m;
    try {
      const c = document.createElement("canvas");
      c.width = owned ? 256 : 160;
      c.height = owned ? 128 : 80;
      const x = c.getContext("2d");
      if (owned) {
        x.fillStyle = "#0e2b1b";
        x.fillRect(0, 0, c.width, c.height);
        x.strokeStyle = "#39ff88";
        x.lineWidth = 8;
        x.strokeRect(5, 5, c.width - 10, c.height - 10);
        x.fillStyle = "#7dffb2";
        x.font = "800 32px Arial, Helvetica, sans-serif";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText("YOUR APT", c.width / 2, 40);
        x.fillStyle = "#ffffff";
        x.font = "900 46px Arial, Helvetica, sans-serif";
        x.fillText(shortCode || "HOME", c.width / 2, 88);
      } else {
        x.fillStyle = "#1b1d22";
        x.fillRect(0, 0, c.width, c.height);
        x.strokeStyle = "#c9a45a";
        x.lineWidth = 6;
        x.strokeRect(4, 4, c.width - 8, c.height - 8);
        x.fillStyle = "#f2dfb2";
        x.font = "800 42px Arial, Helvetica, sans-serif";
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(shortCode, c.width / 2, c.height / 2 + 2);
      }
      const tex = new THREE.CanvasTexture(c);
      const R = CBZ.renderer;
      if (R && R.outputColorSpace === THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      m = new THREE.MeshLambertMaterial({
        map: tex,
        emissive: owned ? 0x1e663a : 0x1a150b,
        emissiveIntensity: owned ? 0.55 : 0.14,
      });
      m._shared = true;
    } catch (e) {
      m = CBZ.cmat ? CBZ.cmat(owned ? 0x2bb673 : 0x262930) : new THREE.MeshLambertMaterial({ color: owned ? 0x2bb673 : 0x262930 });
    }
    PLAQUE_MAT.set(key, m);
    return m;
  }
  function attachDoorPlaque(d, pivot, L, H, hf, mYaw) {
    if (!d || d.free || !d.label || !/^(Unit|Room)\s+/i.test(d.label)) return;
    const code = plaqueShort(d.label);
    if (!code) return;
    if (d._plaqueGrp && d._plaqueGrp.parent) d._plaqueGrp.parent.remove(d._plaqueGrp);
    const owned = isOwnedHomeDoor(d);
    d._ownedBadge = owned;
    const grp = new THREE.Group();
    grp.rotation.y = mYaw;
    const outSign = -hf; // corridor face (opposite the inward swing face +z*hf)
    const zFace = outSign * (LEAF_T / 2 + 0.009);
    if (!plaqueGeoStd) { plaqueGeoStd = new THREE.PlaneGeometry(0.24, 0.12); plaqueGeoStd._shared = true; }
    if (!plaqueGeoOwn) { plaqueGeoOwn = new THREE.PlaneGeometry(0.40, 0.20); plaqueGeoOwn._shared = true; }
    const plate = new THREE.Mesh(owned ? plaqueGeoOwn : plaqueGeoStd, doorPlaqueMat(code, owned));
    plate.position.set(L * 0.5, Math.min(H - 0.36, 1.54), zFace);
    if (outSign < 0) plate.rotation.y = Math.PI;
    grp.add(plate);
    if (owned) {
      if (!beaconGeoOwn) { beaconGeoOwn = new THREE.BoxGeometry(0.56, 0.055, 0.028); beaconGeoOwn._shared = true; }
      if (!beaconMatOwn) {
        beaconMatOwn = new THREE.MeshLambertMaterial({ color: 0x39ff88, emissive: 0x25d970, emissiveIntensity: 0.9 });
        beaconMatOwn._shared = true;
      }
      const bar = new THREE.Mesh(beaconGeoOwn, beaconMatOwn);
      bar.position.set(L * 0.5, Math.min(H - 0.10, 1.94), outSign * (LEAF_T / 2 + 0.016));
      grp.add(bar);
    }
    pivot.add(grp);
    d._plaqueGrp = grp;
    d._plaqueMeta = { L: L, H: H, hf: hf, mYaw: mYaw };
  }
  // the leaf in its own frame: x from the hinge (0) to the free edge (L), y up
  // from the floor, z across its thickness; hinge knuckles on the face +z*hf
  function leafGeometry(L, H, hf) {
    const key = Math.round(L * 100) + "|" + Math.round(H * 100) + "|" + hf;
    let g = LEAF_GEO.get(key);
    if (g) return g;
    const T = LEAF_T, h2 = T / 2;
    const W = { pos: [], nor: [], uv: [], idx: [] }, Bz = { pos: [], nor: [], uv: [], idx: [] };
    const quad = function (A, p0, p1, p2, p3, n, sc) {
      const b = A.pos.length / 3;
      for (const q of [p0, p1, p2, p3]) {
        A.pos.push(q[0], q[1], q[2]); A.nor.push(n[0], n[1], n[2]);
        // UVs in metres over the face: the grain runs up a stile, along a rail
        const u = Math.abs(n[0]) > 0.5 ? q[2] : q[0], v = Math.abs(n[1]) > 0.5 ? q[2] : q[1];
        A.uv.push(u / sc, v / sc);
      }
      A.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const box = function (A, x0, x1, y0, y1, z0, z1, sc, mask) {
      mask = mask == null ? 63 : mask;
      if (mask & 1) quad(A, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], sc);
      if (mask & 2) quad(A, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], sc);
      if (mask & 4) quad(A, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], sc);
      if (mask & 8) quad(A, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], sc);
      if (mask & 16) quad(A, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], sc);
      if (mask & 32) quad(A, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], sc);
    };
    // a round along z (a knob, a rose) at (cx, cy) from z0 to z1, its cap at the far end
    const cylZ = function (A, cx, cy, z0, z1, r, seg) {
      if (CBZ.deviceClass === "phone") seg = 6;
      const s = z1 > z0 ? 1 : -1;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b = A.pos.length / 3;
        const P4 = s > 0 ? [[c0, s0, z0], [c1, s1, z0], [c1, s1, z1], [c0, s0, z1]] : [[c1, s1, z0], [c0, s0, z0], [c0, s0, z1], [c1, s1, z1]];
        for (const q of P4) { A.pos.push(cx + q[0] * r, cy + q[1] * r, q[2]); A.nor.push(q[0], q[1], 0); A.uv.push(0, 0); }
        A.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        const m = A.pos.length / 3;
        A.pos.push(cx, cy, z1, cx + (s > 0 ? c0 : c1) * r, cy + (s > 0 ? s0 : s1) * r, z1, cx + (s > 0 ? c1 : c0) * r, cy + (s > 0 ? s1 : s0) * r, z1);
        for (let k = 0; k < 3; k++) { A.nor.push(0, 0, s); A.uv.push(0, 0); }
        A.idx.push(m, m + 1, m + 2);
      }
    };
    // a hinge knuckle: an upright round at (cx, cz)
    const cylY = function (A, cx, cz, y0, y1, r, seg) {
      if (CBZ.deviceClass === "phone") seg = 6;
      for (let i = 0; i < seg; i++) {
        const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b = A.pos.length / 3;
        for (const q of [[c0, s0, y0], [c0, s0, y1], [c1, s1, y1], [c1, s1, y0]]) { A.pos.push(cx + q[0] * r, q[2], cz + q[1] * r); A.nor.push(q[0], 0, q[1]); A.uv.push(0, 0); }
        A.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        for (const yy of [y0, y1]) {
          const m = A.pos.length / 3, up = yy === y1;
          A.pos.push(cx, yy, cz, cx + (up ? c1 : c0) * r, yy, cz + (up ? s1 : s0) * r, cx + (up ? c0 : c1) * r, yy, cz + (up ? s0 : s1) * r);
          for (let k = 0; k < 3; k++) { A.nor.push(0, up ? 1 : -1, 0); A.uv.push(0, 0); }
          A.idx.push(m, m + 1, m + 2);
        }
      }
    };
    const SC = 0.8;
    // THE FRAME: two stiles, the rails between them, a muntin up the middle
    const sw = L < 0.72 ? 0.09 : 0.115, mw = L < 0.72 ? 0.07 : 0.09;
    const rb = 0.24, rl = 0.18, rf = 0.1, rt = 0.11;
    const av = Math.max(0.6, H - rb - rl - rf - rt);
    const r1 = av * 0.34, r2 = av * 0.44;
    const rows = [[rb, rb + r1], [rb + r1 + rl, rb + r1 + rl + r2], [rb + r1 + rl + r2 + rf, H - rt]];
    box(W, 0, sw, 0, H, -h2, h2, SC);
    box(W, L - sw, L, 0, H, -h2, h2, SC);
    const rails = [[0, rb], [rows[0][1], rows[1][0]], [rows[1][1], rows[2][0]], [H - rt, H]];
    for (const r of rails) box(W, sw, L - sw, r[0], r[1], -h2, h2, SC, 63 & ~3);
    const xm = L / 2;
    for (const r of rows) box(W, xm - mw / 2, xm + mw / 2, r[0], r[1], -h2, h2, SC, 63 & ~12);
    // THE PANELS: a sunk field round a raised centre, both faces, in each of
    // the six openings (the field 1 cm down from the frame, the raise 5 mm)
    let panels = 0;
    const PH = CBZ.deviceClass === "phone", zf = h2 - 0.01, zr = h2 - 0.005;
    for (const r of rows) for (const cxs of [[sw, xm - mw / 2], [xm + mw / 2, L - sw]]) {
      const x0 = cxs[0], x1 = cxs[1], y0 = r[0], y1 = r[1];
      if (x1 - x0 < 0.1 || y1 - y0 < 0.1) continue;
      const bw = Math.min(0.05, (x1 - x0) * 0.2, (y1 - y0) * 0.2);
      if (PH) { box(W, x0, x1, y0, y1, -zf, zf, SC, 48); panels++; continue; }        // (a phone: the field alone)
      box(W, x0, x1, y0, y0 + bw, -zf, zf, SC, 63 & ~11);
      box(W, x0, x1, y1 - bw, y1, -zf, zf, SC, 63 & ~7);
      box(W, x0, x0 + bw, y0 + bw, y1 - bw, -zf, zf, SC, 63 & ~14);
      box(W, x1 - bw, x1, y0 + bw, y1 - bw, -zf, zf, SC, 63 & ~13);
      box(W, x0 + bw, x1 - bw, y0 + bw, y1 - bw, -zr, zr, SC);
      panels++;
    }
    // THE BRASS: a knob on its rose and a keyhole escutcheon on each face,
    // three hinge knuckles on the swing face's edge
    const kx = L - 0.068, ky = Math.min(1.0, H * 0.47), rough = PH ? 0.42 : 1, sd = function (n) { return Math.max(4, Math.round(n * rough)); };
    for (const s of [1, -1]) {
      if (!PH) cylZ(Bz, kx, ky, s * h2, s * (h2 + 0.008), 0.03, sd(16));
      cylZ(Bz, kx, ky, s * (h2 + 0.008), s * (h2 + 0.036), 0.009, sd(10));
      cylZ(Bz, kx, ky, s * (h2 + 0.036), s * (h2 + 0.062), 0.029, sd(16));
      box(Bz, kx - 0.011, kx + 0.011, ky - 0.11, ky - 0.06, s > 0 ? h2 : -h2 - 0.004, s > 0 ? h2 + 0.004 : -h2, 1, s > 0 ? 63 & ~32 : 63 & ~16);
    }
    for (const yc of [0.25, H / 2, H - 0.27]) cylY(Bz, 0.0, hf * h2, yc - 0.05, yc + 0.05, 0.012, sd(12));
    const mk = function (A) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(A.pos, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(A.nor, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(A.uv, 2));
      geo.setIndex(A.idx);
      geo.computeBoundingSphere();
      geo._shared = true;
      return geo;
    };
    g = { wood: mk(W), brass: mk(Bz), parts: { panels: panels, knobs: 2, hinges: 3, faces: 2 } };
    LEAF_GEO.set(key, g);
    return g;
  }
  // the leaf's material: painted joinery on a house of state, wood on a flat
  function leafMaterial(d) {
    const paint = d.style === "state";
    const key = paint ? "paint" : "wood|" + (d.hex != null ? d.hex : 0x4a3524);
    let m = LEAF_MAT.get(key);
    if (m) return m;
    const tex = CBZ.fitoutTex ? CBZ.fitoutTex(paint ? "paint" : "veneer") : null;
    let col = paint ? 0xf3efe6 : (d.hex != null ? d.hex : 0x4a3524);
    if (!paint && tex) {
      // the veneer canvas averages about (138, 102, 70): the tint that lands it on the door's colour
      const r = Math.min(255, ((col >> 16) & 255) / 138 * 255), gg = Math.min(255, ((col >> 8) & 255) / 102 * 255), b = Math.min(255, (col & 255) / 70 * 255);
      col = (Math.round(r) << 16) | (Math.round(gg) << 8) | Math.round(b);
    }
    m = new THREE.MeshLambertMaterial({ color: col, map: tex || null });
    if (CBZ.fitoutShade) CBZ.fitoutShade(m, paint ? "paint" : "veneer");
    m._shared = true;
    LEAF_MAT.set(key, m);
    return m;
  }
  function swingPivot(d) {
    if (d.pivot !== undefined) return d.pivot;
    d.pivot = null;
    if (!window.THREE || !(d.w > 0.3)) return null;
    // THE SWINGING LEAF LIVES IN THE BUILDING, beside the closed leaf it
    // stands in for (the shell's group), not loose in the city root: a
    // streamed building that parks or is freed takes its open doors with it
    // (in the root they stayed hanging in the air where the building had
    // been, and a re-built shell showed the old leaf standing open through
    // its new, shut one).
    const A = CBZ.city && CBZ.city.arena;
    // core/batch.js stows batched placeholder slabs inside a permanently
    // invisible "cbz-hidden-bin" group under the building's group; unwrap past
    // it so the real 3D leaf mounts on the visible building group, never hidden.
    let mPar = d.mesh && d.mesh.parent;
    while (mPar && mPar.name === "cbz-hidden-bin") mPar = mPar.parent;
    const root = d.root || mPar || (d.b && d.b.group) || (A && A.root) || CBZ.scene;
    if (!root) return null;
    const hasDir = d.dirX != null && d.dirZ != null;
    const ux = hasDir ? d.dirX : (d.runX ? 1 : 0), uz = hasDir ? d.dirZ : (d.runX ? 0 : 1); // along the wall
    const hs = d.hinge || -1;
    const pivot = new THREE.Group();
    pivot.name = "door-leaf";
    pivot.userData.mover = true;          // core/batch.js + staticfreeze.js leave a hinge live
    const at = new THREE.Vector3(d.x + ux * hs * d.w / 2, d.floorY, d.z + uz * hs * d.w / 2);
    root.updateWorldMatrix(true, false);
    root.worldToLocal(at);                // a shell's group is translated to its lot
    pivot.position.copy(at);
    const re = root.matrixWorld.elements;
    const rootYaw = Math.atan2(re[8], re[0]);
    const L = d.w - (d.pair ? 0.01 : 0.04), H = (d.h || DOOR_H) - 0.02;      // (a leaf of two meets the other one in the middle: there was a hand's breadth of the next room between them)
    // the leaf lies from the hinge toward the doorway's centre: its own +x
    // along (-u * hs); its swing face (+n * side) is +z or -z of it
    const dx = -ux * hs, dz = -uz * hs, th = Math.atan2(-dz, dx);
    const nx = hasDir ? -uz : (d.runX ? 0 : 1), nz = hasDir ? ux : (d.runX ? 1 : 0), sd = d.side || 1;
    const hf = (Math.sin(th) * nx * sd + Math.cos(th) * nz * sd) >= 0 ? 1 : -1;
    const mYaw = th - rootYaw;
    if (d.leaf) {
      // A DOOR THAT BRINGS ITS OWN LEAF (cityUnitDoors.add with rec.leaf):
      // its builder makes the leaf in this same frame (x from the hinge, y up
      // from the floor, the swing face +z*hf) and that is what hangs here
      const m = d.leaf(L, H, hf);
      if (m) { m.rotation.y = mYaw; pivot.add(m); }
    } else if (d.kit) {
      const G = leafGeometry(L, H, hf);
      const wood = new THREE.Mesh(G.wood, leafMaterial(d));
      const brass = new THREE.Mesh(G.brass, CBZ.cmat ? CBZ.cmat(0xc9a45a) : wood.material);
      for (const m of [wood, brass]) { m.rotation.y = mYaw; m.castShadow = true; m.receiveShadow = true; pivot.add(m); }
      d.leafParts = G.parts; d.knob = { x: L - 0.068, y: Math.min(1.0, H * 0.47) };
      attachDoorPlaque(d, pivot, L, H, hf, mYaw);
    } else {
      if (!swingGeo) swingGeo = new THREE.BoxGeometry(1, 1, 1);
      const grp = new THREE.Group();
      const leaf = new THREE.Mesh(swingGeo, CBZ.cmat ? CBZ.cmat(d.hex != null ? d.hex : 0x4a3524) : new THREE.MeshLambertMaterial({ color: d.hex || 0x4a3524 }));
      leaf.position.set(L / 2, H / 2 + 0.01, 0);
      leaf.scale.set(L, H, 0.05);
      leaf.castShadow = false; leaf.receiveShadow = true;
      grp.add(leaf);
      const knob = new THREE.Mesh(swingGeo, CBZ.cmat ? CBZ.cmat(0xb99347) : leaf.material);
      knob.position.set(L - 0.12, 1.02, 0);
      knob.scale.set(0.1, 0.05, 0.16);
      grp.add(knob);
      grp.rotation.y = mYaw;
      pivot.add(grp);
    }
    // the angle that carries the leaf (hinge -> centre, i.e. -u*hs) onto the
    // swing side of the wall (+n*side), n = the wall normal
    const a0 = Math.atan2(-ux * hs, -uz * hs), a1 = Math.atan2(nx * sd, nz * sd);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    d.swingTo = da * (84 / 90);                               // stops a hair off the wall
    d.t = 0;
    pivot.visible = false;
    root.add(pivot);
    d.pivot = pivot;
    return pivot;
  }
  // THE LEAF UP / DOWN. dressed: the real leaf shows, the merged slab's slice
  // is zeroed; undressed (far, shut, still): the slab is the door again.
  function slabShow(d, on) {
    if (!d.mesh) return;
    if (on) { if (!(CBZ.batchWallShow && CBZ.batchWallShow(d.mesh))) d.mesh.visible = true; }
    else if (!(CBZ.batchWallHide && CBZ.batchWallHide(d.mesh))) d.mesh.visible = false;
  }
  function isDoorHostDown(d) {
    if (!d) return true;
    const b = d.b;
    const g = b && b.group;
    const rb = g && g.userData && g.userData.bld;
    const lot = d._lot || null;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (b && (b._tornDown || b.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g && g.userData && (g.userData._cbzDown || g.userData._cbzGroupHidden)) return true;
    if (g && !g.visible && !g._cbzFarcullHid) return true;
    if (d.root && d.root.userData && (d.root.userData._cbzDown || d.root.userData._cbzGroupHidden)) return true;
    return false;
  }
  function dropDownDoor(d) {
    if (!d) return; if (CBZ.doorwork) CBZ.doorwork.gone(d); d._doorBits = d._doorMarks = null;      // (what was left of a broken one goes with its building; that it is broken is remembered: city/doorwork.js)
    d.open = false; d.pendingShut = false; d.dressed = false;
    if (d.pivot) { if (d.pivot.parent) d.pivot.parent.remove(d.pivot); d.pivot = undefined; }
    if (d.col) colIn(d, false);
    const si = SWINGING.indexOf(d); if (si >= 0) SWINGING.splice(si, 1);
    const di = DRESSED.indexOf(d); if (di >= 0) DRESSED.splice(di, 1);
  }
  function dress(d, on) {
    if (isDoorHostDown(d)) { if (!on) dropDownDoor(d); return; }
    if (!!d.dressed === !!on || d._broken) return;
    if (on) {
      const pv = swingPivot(d);
      if (!pv) return;
      d.dressed = true;
      pv.rotation.y = (d.t || 0) * (d.swingTo || 0);
      pv.visible = true;
      slabShow(d, false);
    } else {
      d.dressed = false;
      // a moving or open door keeps its leaf; a door with its own leaf has no slab to fall back to
      if (d.open || d.pendingShut || SWINGING.indexOf(d) >= 0 || d.leaf || !d.mesh) { d.dressed = true; return; }
      if (d.pivot) d.pivot.visible = false;
      slabShow(d, true);
    }
  }
  function bodyInDoorway(d) {
    const c = d.col;
    if (!c) return false;
    const hit = function (x, z, y, r) {
      if (y != null && (y > d.floorY + 1.6 || y < d.floorY - 1.2)) return false;
      return x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r;
    };
    const checkActor = function (p) {
      if (!p || p.culled || p.inCar || p.enterT > 0) return false;
      const pos = p.pos || (p.group && p.group.position);
      if (!pos) return false;
      const down = !!(p.dead || (p.ko || 0) > 0 || (p._bf && p._bf.on) || (p.char && p.char.fall && p.char.fall.on) || p._ragSlot != null);
      if (hit(pos.x, pos.z, pos.y, down ? 1.05 : 0.42)) return true;
      // For fallen/dead bodies, also test live head & feet world positions so a
      // door NEVER swings shut or re-inserts its collider onto a corpse's head/legs.
      if (down && p.char && p.char.head && p.char.head.matrixWorld) {
        const he = p.char.head.matrixWorld.elements;
        if (he && hit(he[12], he[14], he[13], 0.42)) return true;
      }
      return false;
    };
    const P = CBZ.player;
    if (P && P.pos && checkActor(P)) return true;
    const lists = [CBZ.cityPeds, CBZ.cityCops, CBZ.corpses && CBZ.corpses.list];
    for (let li = 0; li < lists.length; li++) {
      const L = lists[li];
      if (!L) continue;
      for (let i = 0; i < L.length; i++) if (checkActor(L[i])) return true;
    }
    return false;
  }
  function colIn(d, on) {
    const cols = CBZ.colliders || [];
    // `_out`: the owner took it out. core/citystream.js re-attaches a parked
    // job's colliders on the way back and skips one marked out, so a door
    // left OPEN when you drove off is still open (not an invisible wall in an
    // open doorway) when you come back.
    if (d.col) d.col._out = !on;
    // in place (physics.js colliderAdd/colliderRemove): a push/splice +
    // markCollidersDirty rebuilt the whole ~140k-box grid per door swing
    const i = cols.indexOf(d.col);
    if (on && i < 0) CBZ.colliderAdd(d.col);
    else if (!on && i >= 0) CBZ.colliderRemove(d.col, i);
    // doorway out = the leaf standing in the room is the solid (systems/doorleaf.js)
    if (CBZ.doorLeaf) CBZ.doorLeaf.set(d, on ? null : [d.pivot], !on);
  }
  // by: "body" (somebody walking a route), "push" (the player walking into
  // it, systems/bodydoors.js), else the player's own [E]. who: the body
  // opening it (the player when by is "push" or E).
  function unitSetOpen(d, open, by, who) {
    if (!d || !(d.mesh || d.leaf || d.kit) || !!d.open === !!open || d._broken || isDoorHostDown(d)) return false;
    d.open = !!open;
    // a door a body opened on its route shuts behind it (bodydoors' rule);
    // one the PLAYER opened, by walking into it or with E, is his and stays
    // as he left it: nothing shuts it but a person
    d._byBody = d.open && by === "body";
    d._who = d._byBody ? who || null : by === "push" && who === CBZ.player && CBZ.bodyDoors ? CBZ.bodyDoors.me : null; d._pw = null;      // (his own hand opens it too)
    const pv = swingPivot(d);
    /* IT SWINGS AWAY FROM WHOEVER OPENS IT. The leaf is solid
       (systems/doorleaf.js): a door hung to swing toward you came round
       across you and swept you into the pocket behind it, pinned against
       the wall with the doorway open beside you. A shut door now takes the
       side away from its opener (both sides of a doorway are kept clear of
       furniture: doorKeep), and a running body drives it at its own pace. */
    if (d.open && pv && (d.t || 0) < 0.05) {
      if (d._swingBase == null) d._swingBase = d.swingTo || 0;
      if (!who && by !== "body") who = CBZ.player;
      const wp = who && (who.pos || (who.group && who.group.position));
      let sgn = 1;
      if (wp) {
        const hasDir = d.dirX != null && d.dirZ != null;
        const nx = hasDir ? -d.dirZ : (d.runX ? 0 : 1), nz = hasDir ? d.dirX : (d.runX ? 1 : 0);
        const s = (wp.x - d.x) * nx + (wp.z - d.z) * nz;
        if (s * (d.side || 1) > 0) sgn = -1;
      }
      d.swingTo = d._swingBase * sgn;
      const sp = who ? (who === CBZ.player ? (CBZ.player.speed || 0) : Math.hypot((who.vel && who.vel.x) || 0, (who.vel && who.vel.z) || 0)) : 0;
      d._kick = sp;
    }
    if (d.open) {
      slabShow(d, false);
      colIn(d, false);
      d.pendingShut = false;
      // (a door somebody opens out of your sight wears its leaf too, and the
      // dress tick takes it down once it is shut and you are not near)
      if (pv) { pv.visible = true; d.dressed = true; if (DRESSED.indexOf(d) < 0) DRESSED.push(d); }
    } else {
      // the collider comes back once the doorway is clear (swingTick)
      d.pendingShut = true;
      if (!pv) shutNow(d);
    }
    if (pv && SWINGING.indexOf(d) < 0) SWINGING.push(d);
    if (d.pair && !!d.pair.open !== d.open) unitSetOpen(d.pair, d.open, by, who);
    if (CBZ.doorwork && by !== "body" && by !== "told") CBZ.doorwork.moved(d, d.open);
    if (d.open || !pv) { d._by = by; doorNoise(d, d.open); }        // (shutting is heard when it is shut: swingTick)
    else if (by) d._by = by;
    return true;
  }
  // the player's own door in his ear; a door somebody else moves, where it is
  function doorNoise(d, open) {
    if (d._by === "body") { if (CBZ.worldSfx) { try { CBZ.worldSfx(open ? "door_open" : "door_close", d.x, d.z, { ref: 8 }); } catch (e) {} } }
    else if (CBZ.sfx && (d.free || d._by === "push")) { try { CBZ.sfx(open ? "door_open" : "door_close", { volume: 0.7 }); } catch (e) {} }
  }
  // its real leaf up and moving (a blow to it, city/doorwork.js; a hand trying the knob): or null, there is none to be had
  function hang(d) {
    if (!(d.kit || d.leaf || d.mesh) || isDoorHostDown(d)) return null;
    const pv = swingPivot(d); if (!pv) return null; if (d._broken) return pv;
    dress(d, true); if (d.dressed && DRESSED.indexOf(d) < 0) DRESSED.push(d);
    if (SWINGING.indexOf(d) < 0) SWINGING.push(d); return pv;
  }
  // it is broken: no lock, nothing in the doorway, and its leaf is no hinge's business any more
  function broke(d) {
    d.open = d.forced = true; d.pendingShut = false; d.t = 1; d.tv = 0; d._kick = 0; d._who = null; d._byBody = false; slabShow(d, false); colIn(d, false);
    if (CBZ.doorLeaf) CBZ.doorLeaf.set(d, null, false); const i = SWINGING.indexOf(d); if (i >= 0) SWINGING.splice(i, 1); if (d.pivot) { d.pivot.visible = true; d.dressed = true; }
    if (d.pair && !d.pair._broken) { d.pair.forced = true; if (!d.pair.open) unitSetOpen(d.pair, true, "kick"); }
  }
  // and hung again
  function reshut(d) { d.kicks = 0; d.pendingShut = false; if (isDoorHostDown(d)) return; if (d.pivot) d.pivot.visible = !!d.dressed; if (!d.dressed) slabShow(d, true); colIn(d, true); }
  // every door of the kit within r of a place, on its storey
  function near(x, z, r, y, out) {
    const x0 = Math.floor((x - r) / UNIT_CELL), x1 = Math.floor((x + r) / UNIT_CELL), z0 = Math.floor((z - r) / UNIT_CELL), z1 = Math.floor((z + r) / UNIT_CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const a = UNIT_GRID.get(i + "," + j); if (a) for (let k = 0; k < a.length; k++) { const d = a[k]; if ((y == null || y > d.floorY - 0.7 && y < d.floorY + 3) && Math.abs(d.x - x) < r && Math.abs(d.z - z) < r) out.push(d); } }
    return out;
  }
  // somebody else's boot (systems/bodydoors.js kick): who, whether this one breaks it, what then
  function unitKick(d, who, gives, then) {
    const BD = CBZ.bodyDoors; if (!d || d.open || isDoorHostDown(d)) return false;
    if (!BD || !BD.kick || !hang(d)) { if (gives) { d.forced = true; unitSetOpen(d, true, "kick", who); } if (then) then(!!gives); return false; }
    return BD.kick(who, d, !!gives, then);
  }
  function shutNow(d) {
    if (isDoorHostDown(d)) { dropDownDoor(d); return; }
    d.pendingShut = false;
    // a dressed door stays its leaf, shut; an undressed one is the slab again
    if (!d.dressed || !d.pivot) { slabShow(d, true); if (d.pivot) d.pivot.visible = false; }
    colIn(d, true);
  }
  // THE DOORS ROUND YOU wear their leaves: every DRESS_T seconds the kit's
  // doors within DRESS_R of the player on his storey are dressed, the rest
  // undressed (a handful of meshes at a time: the floor you are on)
  const DRESS_R = 30, DRESS_T = 0.35;
  let dressT = 0;
  const DRESSED = [];
  function dressTick(dt) {
    dressT -= dt;
    if (dressT > 0) return;
    dressT = DRESS_T;
    const P = CBZ.player, g = CBZ.game;
    const on = !!(P && P.pos && g && g.mode === "city" && !P.driving);
    const px = on ? P.pos.x : 0, pz = on ? P.pos.z : 0, py = on ? P.pos.y : 0;
    const want = new Set();
    if (on) {
      const gx0 = Math.floor((px - DRESS_R) / UNIT_CELL), gx1 = Math.floor((px + DRESS_R) / UNIT_CELL);
      const gz0 = Math.floor((pz - DRESS_R) / UNIT_CELL), gz1 = Math.floor((pz + DRESS_R) / UNIT_CELL);
      for (let x = gx0; x <= gx1; x++) for (let z = gz0; z <= gz1; z++) {
        const a = UNIT_GRID.get(x + "," + z);
        if (!a) continue;
        for (let i = 0; i < a.length; i++) {
          const d = a[i];
          if (!d.kit || py < d.floorY - 1.5 || py > d.floorY + 3.2) continue;
          if ((d.x - px) * (d.x - px) + (d.z - pz) * (d.z - pz) > DRESS_R * DRESS_R) continue;
          if (isDoorHostDown(d)) continue;
          want.add(d);
        }
      }
    }
    for (let i = DRESSED.length - 1; i >= 0; i--) {
      const d = DRESSED[i];
      if (isDoorHostDown(d)) { dropDownDoor(d); continue; }
      if (want.has(d)) continue;
      dress(d, false);
      if (!d.dressed) DRESSED.splice(i, 1);
    }
    want.forEach(function (d) {
      if (isDoorHostDown(d)) return;
      if (!d.dressed) { dress(d, true); if (d.dressed) DRESSED.push(d); }
      else {
        if (DRESSED.indexOf(d) < 0) DRESSED.push(d);
        // If the player just bought this flat while on/near the floor, swap
        // the plain unit plate to the glowing YOUR APT plate immediately.
        // (not while he is looking at the old one: asked again on the next tick)
        if (d.pivot && d._plaqueMeta && !!d._ownedBadge !== isOwnedHomeDoor(d) && (!CBZ.unseen || CBZ.unseen({ x: d.x, z: d.z, y: d.floorY + 1.3, r: 0.25, h: 0.25 }))) {
          attachDoorPlaque(d, d.pivot, d._plaqueMeta.L, d._plaqueMeta.H, d._plaqueMeta.hf, d._plaqueMeta.mYaw);
        }
      }
    });
  }
  // the slab itself among what hangs on a hinge (its biggest mesh), kept
  function leafOf(pv) {
    if (pv._slab && pv._slab.parent === pv) return pv._slab;
    let big = pv.children[0] || pv, bv = -1;
    for (const o of pv.children) { const g = o.isMesh && o.geometry; if (!g) continue; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, q = (b.max.x - b.min.x) * (b.max.y - b.min.y); const z = (b.max.z - b.min.z) * (b.max.y - b.min.y); if (Math.max(q, z) > bv) { bv = Math.max(q, z); big = o; } }
    return (pv._slab = big);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(34.31, function (dt) {
    if (!doorVerbWired) wireDoorVerb();
    dressTick(dt || 0.016);
    if (!SWINGING.length) return;
    const k = Math.min(1, (dt || 0.016) * 7);
    for (let i = SWINGING.length - 1; i >= 0; i--) {
      const d = SWINGING[i];
      if (isDoorHostDown(d)) { dropDownDoor(d); continue; }
      const pv = d.pivot;
      if (!pv) { SWINGING.splice(i, 1); continue; }
      let target = d.open ? 1 : 0;
      // pushed open by a hand: as far as he has come (systems/bodydoors.js push)
      if (d.open && d._who && CBZ.bodyDoors && CBZ.bodyDoors.push) {
        const w = d._who, hasDir = d.dirX != null && d.dirZ != null, wp = w.pos || (w.group && w.group.position);
        const nx = hasDir ? -d.dirZ : (d.runX ? 0 : 1), nz = hasDir ? d.dirX : (d.runX ? 1 : 0);
        let s = wp ? (wp.x - d.x) * nx + (wp.z - d.z) * nz : -9;
        if (d._pw !== w) d._pside = s < 0 ? -1 : 1;
        const lim = CBZ.bodyDoors.push(d, w, s * d._pside, leafOf(pv), d.swingTo, dt || 0.016);
        if (lim == null) d._who = null; else target = Math.max(d.t, lim);
      }
      // If a living or dead body is lying across the threshold, hold the door
      // leaf open and keep its collider out so the leaf never clips a corpse.
      if (!d.open && d.pendingShut && bodyInDoorway(d)) {
        d.t = Math.max(d.t, 0.72);
        pv.rotation.y = d.t * d.swingTo;
        continue;
      }
      const BD = CBZ.bodyDoors;
      if (BD && BD.swing) BD.swing(d, target, dt, d.open && d._who ? (d._who === BD.me ? 40 : true) : false, d.open && d._kick ? 1.2 + d._kick * 0.9 : 0); else d.t += (target - d.t) * k;
      if (Math.abs(d.t - target) < 0.01 && !(target === 1 && Math.abs(d.tv || 0) > 0.12)) { d.t = target; d._kick = 0; }
      // (struck and still shut it moves the way of the blow, in the leaf's own turn: city/doorwork.js)
      pv.rotation.y = d.t * d.swingTo + (BD && BD.shake ? BD.shake(d, dt || 0.016) : 0);
      if (!d.open && d.pendingShut && d.t < 0.04 && !bodyInDoorway(d)) { doorNoise(d, false); shutNow(d); }
      if (d.t === target && !d.pendingShut && !(d.open && d.t < 1) && !(d.shakeT > 0)) SWINGING.splice(i, 1);
    }
  });

  // THE LOT AND THE BUILDING ARE NOT THE SAME OBJECT. buildings.js hands each
  // lot a SPREAD COPY of the building record (`lot.building = { ...b, name,
  // sign, side, door }`), so `lot.building === b` is FALSE for every building
  // in the game and an identity test across that seam silently matches nothing.
  // The site's origin is the key that actually crosses it.
  function sameSite(b1, b2) {
    if (!b1 || !b2) return false;
    if (b1 === b2) return true;
    return Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.01 &&
           Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.01;
  }
  // which home LOT is this door's building? Resolved once, on the first [E].
  function unitLot(d) {
    if (d._lot !== undefined) return d._lot;
    d._lot = null;
    const city = CBZ.city;
    const A = city && city.arena;
    const pools = [city && city.homeLots, A && A.homeLots, A && A.lots];
    for (let p = 0; p < pools.length && !d._lot; p++) {
      const lots = pools[p];
      if (!lots) continue;
      for (let i = 0; i < lots.length; i++) {
        if (lots[i] && sameSite(lots[i].building, d.b)) { d._lot = lots[i]; break; }
      }
    }
    return d._lot;
  }
  function unitMayOpen(d) {
    if (!d) return false;
    if (d.forced) return true;                    // a kicked-in door shuts but no longer locks
    if (d.free) return typeof d.free === "function" ? !!d.free(d) : true;   // a room of state: nobody needs a key
    return unitKeyed(d);
  }
  // the player has a RIGHT to this door (owns it, rents it, holds its key):
  // a forced door opens for anybody, but walking through one is still a
  // break-in (city/fitout_plans.js's tenant asks this)
  function unitKeyed(d) {
    if (!d) return false;
    if (d.playerTenant) return true;
    const lot = unitLot(d);
    // A listed flat in an apartment tower: owning/viewing it unlocks YOUR flat
    // (not every neighbor's apartment on every floor of the tower!).
    const fl = lot && lot.building && lot.building._flat;
    const hu = (lot && lot.building && lot.building._homeUnit) || (d.b && d.b._homeUnit);
    const homeUnitId = (fl && fl.unit && fl.unit.id) || (hu && hu.id) || (lot && lot.building && lot.building.home && lot.building.home.unitId) || null;
    if (homeUnitId) {
      if (d.id === homeUnitId) {
        if (lot && CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) return true;
        if (lot && CBZ.cityHomeKey && CBZ.cityHomeKey(lot)) return true;
      }
      return !!(CBZ.cityKeys && typeof CBZ.cityKeys.has === "function" && CBZ.cityKeys.has(d.id));
    }
    if (lot && CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) return true;
    // the key to the house (owned, leased, or off the FOR SALE sign's lockbox
    // for a viewing: city/realestate.js) is the key to its rooms
    if (lot && CBZ.cityHomeKey && CBZ.cityHome && CBZ.cityHome.isHouse(lot) && CBZ.cityHomeKey(lot)) return true;
    return !!(CBZ.cityKeys && typeof CBZ.cityKeys.has === "function" && CBZ.cityKeys.has(d.id));
  }
  function unitDoorAt(px, pz, reach, py) {
    let best = null, bestSc = Infinity;
    const r2 = reach * reach;
    const hasCam = !!(CBZ.cam && typeof CBZ.cam.yaw === "number");
    const fx = hasCam ? -Math.sin(CBZ.cam.yaw) : 0;
    const fz = hasCam ? -Math.cos(CBZ.cam.yaw) : 0;
    const gx = Math.floor((px - reach) / UNIT_CELL), gx1 = Math.floor((px + reach) / UNIT_CELL);
    const gz = Math.floor((pz - reach) / UNIT_CELL), gz1 = Math.floor((pz + reach) / UNIT_CELL);
    for (let x = gx; x <= gx1; x++) for (let z = gz; z <= gz1; z++) {
      const a = UNIT_GRID.get(x + "," + z);
      if (!a) continue;
      for (let i = 0; i < a.length; i++) {
        const d = a[i];
        if (isDoorHostDown(d)) continue;
        // the floor you are STANDING on. (The old window ran from 1.2 m under
        // the door's floor to 0.6 m over its CEILING, so on every storey of a
        // stacked plan E found the door directly UNDER your feet: upstairs in
        // the West Wing the Oval Office door answered with the Cabinet Room's,
        // one floor down, and the President was shut in.)
        if (py != null && (py < d.floorY - 0.6 || py > d.floorY + 1.4)) continue;
        const dx = px - d.x, dz = pz - d.z;
        // in front of the doorway, not beside it through a wall: within the
        // opening's width (plus an arm) along the wall
        if (d.dirX != null && d.dirZ != null) {
          const along = dx * d.dirX + dz * d.dirZ;
          if (Math.abs(along) > (d.w || 1) / 2 + 0.7) continue;
        } else if (d.runX != null) {
          const along = d.runX ? dx : dz;
          if (Math.abs(along) > (d.w || 1) / 2 + 0.7) continue;
        }
        const q = dx * dx + dz * dz;
        if (q >= r2) continue;
        // In a narrow apartment corridor (~2 m wide), standing 1.1 m in front
        // of YOUR door puts you 0.9 m from the neighbor's door behind your back.
        // Weight by camera facing so the door you are looking at always wins.
        const dist = Math.sqrt(q);
        let sc = dist;
        if (hasCam && dist > 0.12) {
          const dot = ((-dx) * fx + (-dz) * fz) / dist;
          sc -= dot * 1.35;
          if (dot < -0.15) sc += 2.0;
        }
        if (sc < bestSc) { bestSc = sc; best = d; }
      }
    }
    return best;
  }

  // the doors on ONE address at ONE floor height — housing.js's bridge from a
  // lease (lot + floorY) to the physical door that lease is for.
  CBZ.cityUnitDoorsOn = function (b, floorY, tol) {
    const out = [];
    if (!b) return out;
    const t = tol == null ? 0.6 : tol;
    for (let i = 0; i < UNIT_DOORS.length; i++) {
      const d = UNIT_DOORS[i];
      if (sameSite(d.b, b) && (floorY == null || Math.abs(d.floorY - floorY) <= t)) out.push(d);
    }
    return out;
  };
  CBZ.cityUnitDoors = {
    all: function () { return UNIT_DOORS.slice(); },
    at: unitDoorAt,
    mayOpen: unitMayOpen, hang: hang, broke: broke, reshut: reshut, near: near,
    keyed: unitKeyed,
    setOpen: unitSetOpen,
    on: function (b, floorY, tol) { return CBZ.cityUnitDoorsOn(b, floorY, tol); },
    count: function () { return UNIT_DOORS.length; },
    // the pieces a door's keep-clear box turned away (world x, z, floor y)
    keptClear: function () { return DOOR_KEEP.refused.slice(); },
    /* A DOOR BUILT BY SOMEBODY ELSE joins the same verb: `rec` is
       { id, label, x, z, floorY, mesh, col (already in CBZ.colliders),
         runX, w, h, hex, hinge, side, free (true | fn(d)), noForce, root,
         pair }.
       A streamed flat may pass kit:true without a placeholder mesh.
       A door that brings its OWN LEAF passes `leaf: function (L, H, hf)`
       (an Object3D in leafGeometry's frame) instead of `mesh`: x, z is then
       its hinge line's centre, the pivot sits on the jamb at x/z -+ w/2, and
       that leaf is the door shut, swinging and open (hung now, never taken
       down for a slab). presidency.js's Situation Room pair is one.
       Returns the record. */
    add: function (rec) {
      if (!rec || !(rec.mesh || rec.leaf || rec.kit) || !rec.col) return null;
      if (rec.open == null) rec.open = false;
      if (rec.y == null) rec.y = rec.floorY + 0.2;
      if (rec.top == null) rec.top = rec.floorY + 3;
      unitFile(rec);
      if (rec.leaf || !rec.mesh) dress(rec, true);
      return rec;
    },
    remove: unitDrop,
    kick: function (d, who, gives, then) { return unitKick(d, who, gives, then); },
    // hang (or take down) a door's real leaf now, as walking up to it does
    dress: function (d, on) { dress(d, on !== false); return !!d.dressed; },
    openCount: function () { let n = 0; for (let i = 0; i < UNIT_DOORS.length; i++) if (UNIT_DOORS[i].open) n++; return n; },
    /* A HOUSE'S ROOM DOORS (city/house_plan.js) are these doors: a leaf anybody
       may open, hung in the doorway at building-local (lx, lz) on floor y of
       shell b. `extra` rides onto the record (style: "state" = painted
       joinery). Returns the record, or null where the host drew nothing. */
    freeDoor: function (b, y, lx, lz, runX, w, hh, hex, hinge, side, label, k, extra) {
      const h = host({ b: b });
      if (!h) return null;
      const d = freeDoor(h, y, lx, lz, runX, w, hh, hex, hinge, side, label, k);
      if (d && extra) for (const q in extra) d[q] = extra[q];
      return d;
    },
    // the one panelled leaf (and its paint or wood) every hinged door here
    // wears: a house's street door hangs the same joinery (city/buildings.js)
    leafGeometry: leafGeometry, leafMaterial: leafMaterial,
  };
  function unitDrop(rec) {
    if (!rec) return;
    const i = UNIT_DOORS.indexOf(rec);
    if (i >= 0) UNIT_DOORS.splice(i, 1);
    const a = UNIT_GRID.get(unitCellKey(rec.x, rec.z));
    if (a) { const j = a.indexOf(rec); if (j >= 0) a.splice(j, 1); }
    const k = SWINGING.indexOf(rec);
    if (k >= 0) SWINGING.splice(k, 1);
    if (rec.pivot && CBZ.doorLeaf) CBZ.doorLeaf.set(rec, null, false);
    if (rec.pivot && rec.pivot.parent) rec.pivot.parent.remove(rec.pivot);
    rec.pivot = undefined;
    rec.dressed = false;
    const di = DRESSED.indexOf(rec);
    if (di >= 0) DRESSED.splice(di, 1);
    if (CBZ.bodyDoors && rec.col) CBZ.bodyDoors.untag(rec.col);
  }
  /* A STREAMED BUILDING'S DOORS GO WITH IT. The records live in this file's
     own list, which core/citystream.js cannot see, so a job it FREED (a block
     of flats, a town lot) and ran again later filed every door a second time
     beside a dead one at the same spot; E found the dead record first (same
     distance, filed earlier), "opened" a leaf no longer in the world, and the
     real door stayed shut and solid. The streamer now takes back, with the
     job, every door that job filed. */
  if (CBZ.streamBusHook) CBZ.streamBusHook({
    mark: function () { return UNIT_SEQ; },
    since: function (m) { const out = []; for (let i = 0; i < UNIT_DOORS.length; i++) if (UNIT_DOORS[i]._seq > m) out.push(UNIT_DOORS[i]); return out; },
    drop: function (items) { for (let i = 0; i < items.length; i++) unitDrop(items[i]); },
  });
  // (this file is read before city/buildings.js, which takes up whoever waits here)
  (CBZ.onBuildingDown || function (fn) { (CBZ._downWaiting = CBZ._downWaiting || []).push(fn); })(function (lot, b, realB) {
    for (let i = UNIT_DOORS.length - 1; i >= 0; i--) {
      const d = UNIT_DOORS[i];
      if (!d) continue;
      if ((lot && d._lot === lot) || (b && sameSite(d.b, b)) || (realB && sameSite(d.b, realB)) || isDoorHostDown(d)) {
        dropDownDoor(d);
        slabShow(d, false);
      }
    }
  });

  // [E] ON THE DOOR. Registered lazily: city/interactions.js parses AFTER this
  // file (index.html 989 vs 1390), so a registration written at parse time
  // would be dead on arrival — the same lesson armReset() below records.
  let doorVerbWired = false;
  const chained = function (d) { return !!(d && d.chain && CBZ.cityMotelChained && CBZ.cityMotelChained(d)); };       // (city/lodging.js: a motel's good room, somebody in it)
  function wireDoorVerb() {
    const I = CBZ.interactions;
    if (doorVerbWired || !I || !I.registerZone) return false;
    I.registerZone({
      id: "zone-unit-door", kind: "unitdoor", prio: 8, driving: false, faceWins: true, thumb: "armed",
      // (only for him who stands before it: no word of a door that is round the frame from him, or behind his back)
      find: function (px, pz, ctx) {
        const d = unitDoorAt(px, pz, 1.9, ctx && ctx.pos ? ctx.pos.y : null), b = d && CBZ.doorwork ? CBZ.doorwork.before(d, { x: px, z: pz }) : null; if (!b) return d;
        const yaw = CBZ.cam ? CBZ.cam.yaw : null; if (b.off > 0.4 || b.s > 1.6 || yaw != null && Math.sin(yaw) * b.nx + Math.cos(yaw) * b.nz < 0.3) return null; return d;
      },
      options: [{
        id: "unit-door-fit", slot: "j",
        canShow: function (d) { return !!(CBZ.cityHomeDoor && CBZ.cityHomeDoor.offer(d)); },
        label: function (d) { return "Fit the " + CBZ.cityHomeDoor.offer(d).toLowerCase(); },
        onSelect: function (d) { CBZ.cityHomeDoor.fit(d); },
      }, {
        // the light in the room you stand in, by its door (city/household.js)
        id: "unit-door-light", slot: "k",
        canShow: function (d, ctx) { const H = CBZ.household, P = ctx && ctx.pos ? ctx.pos : (CBZ.player && CBZ.player.pos); return !!(d && d.b && H && H.switchable && !(CBZ.cityMotelCaller && CBZ.cityMotelCaller.asks(d)) && H.switchable(d.b, P)); },
        label: function (d) { const f = CBZ.household.switchable(d.b, CBZ.player && CBZ.player.pos); return f && CBZ.household.flatLit(f) ? "Light off" : "Light on"; },
        onSelect: function (d) { CBZ.household.flip(d.b, CBZ.player && CBZ.player.pos); },
      }, {
        // the men outside want to know something (city/motelcaller.js)
        id: "unit-door-tell", slot: "i", bad: true,
        canShow: function (d) { return !!(CBZ.cityMotelCaller && CBZ.cityMotelCaller.asks(d)); },
        label: "Betray him",
        onSelect: function () { CBZ.cityMotelCaller.answer(true); },
      }, {
        id: "unit-door-deny", slot: "k",
        canShow: function (d) { return !!(CBZ.cityMotelCaller && CBZ.cityMotelCaller.asks(d)); },
        label: "Deny it",
        onSelect: function () { CBZ.cityMotelCaller.answer(false); },
      }, {
        // somebody is in there (city/motelnight.js: the room beside the cheap one)
        id: "unit-door-knock", slot: "e",
        canShow: function (d) { return !!d && !d.open && !unitMayOpen(d) && !!(CBZ.cityMotelNight && CBZ.cityMotelNight.someone(d)); },
        label: "Knock",
        onSelect: function (d) { CBZ.cityMotelNight.knock(d); },
      }, {
        // BREAKING IN. The flat you do not have a key to is still a door, and a
        // door gives: a pick is quiet, a crowbar splinters the frame, a boot
        // takes a few goes and the whole corridor hears every one. A forced
        // door stays forced (it shuts, it no longer locks).
        id: "unit-door-force", slot: "i",
        canShow: function (d) { return !!d && !d.open && !d.noForce && !unitMayOpen(d) && (CBZ.cityEcon?.count?.("Crowbar") || CBZ.cityEcon?.count?.("Lockpick") && !(d.unlocked && chained(d))); },
        label: function (d) {
          const E = CBZ.cityEcon;
          if (E && E.count && E.count("Lockpick") > 0 && !(d.unlocked && chained(d))) return "Pick";
          if (E && E.count && E.count("Crowbar") > 0) return "Pry open";
          return "";
        },
        onSelect: function (d) {
          const note = (CBZ.city && CBZ.city.note) ? CBZ.city.note : function () {};
          const E = CBZ.cityEcon;
          const loud = function (sev, r) {
            if (CBZ.cityPanicRaise) { try { CBZ.cityPanicRaise(d.x, d.z, r); } catch (e) {} }
            if (CBZ.cityCrime) { try { CBZ.cityCrime(sev, { x: d.x, z: d.z, type: "burglary" }); } catch (e) {} }
          };
          if (E && E.count && E.count("Lockpick") > 0 && !(d.unlocked && chained(d))) {
            // a chain is not the lock's business: the pick turns, the door opens a hand's width
            if (chained(d)) { d.unlocked = true; note("The lock turns. The chain holds.", 1.8); return; }
            if (Math.random() < 0.25 && E.take) { E.take("Lockpick", 1); note("The pick snaps in the lock.", 1.8); return; }
            d.forced = true; unitSetOpen(d, true);
            note("The lock gives. " + d.label + ".", 1.8);
            return;
          }
          if (E && E.count && E.count("Crowbar") > 0) {
            if (CBZ.doorwork) CBZ.doorwork.pry(d);
            d.forced = true; d._loudT = (CBZ.now || 0) / 1000; unitSetOpen(d, true, "push");
            loud(60, 0.7);
            note("The frame splinters. " + d.label + " is open.", 2.0);
            return;
          }
        },
      }],
    });
    I.describe("unitdoor", function (d) {
      if (d.free && !d.lodger) return { label: "", note: "" };
      if (d.lodger) return { label: d.label.replace(/^r/, "R"), note: "" };       // (a guest room of an inn, city/fitout_house.js)
      if (isOwnedHomeDoor(d)) {
        const lot = unitLot(d);
        const hName = lot && lot.building && lot.building.home && lot.building.home.name;
        return {
          label: (hName ? hName + " · " : "Your Apartment · ") + d.label,
          role: "YOUR HOME",
          note: d.open ? "Open" : (CBZ.cityHomeDoor && CBZ.cityHomeDoor.word(d)) || "Your apartment",
        };
      }
      return { label: d.label, note: "" };
    });
    doorVerbWired = true;
    return true;
  }

  function seatReg(h, x, y, z, face, kind, cushionH) {
    if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(h.ox + x, y, h.oz + z, face, kind, null,
      cushionH == null ? null : { cushion: cushionH, floorBelow: 0 });
  }

  // ========================================================================
  //  THE INTERIOR LIGHT RAMP — INTERIOR_LIGHT_DAY.
  //
  //  Every ceiling strip in this kit is an emissive mesh, and core/batch.js
  //  refuses emissives, so each one is already its own draw call and its own
  //  material (buildings.js's `lbox` mints a fresh `CBZ.mat`, not a cached
  //  `cmat`). That makes them the one interior surface we can drive per-frame
  //  for FREE: the ramp writes `emissiveIntensity` on materials that already
  //  exist and adds no mesh, no material bucket and no draw call.
  //
  //  Shape copied from city/interiorlight.js's window glow (which does the same
  //  job for the OUTSIDE of the same glass), including its quantisation: the
  //  value is rounded to 1/40 so the sweep is a no-op on the overwhelming
  //  majority of frames and only actually writes across dusk and dawn.
  // ========================================================================
  const STRIPS = [];                    // {m: mesh, ei: authored day intensity}
  const STRIP_CAP = 4000;
  if (CBZ.streamBus) CBZ.streamBus(STRIPS, "ceilingStrips");      // (a freed district's go with it: they were looked over at dusk and dawn only, and filled the list for whoever came next)
  let nightApplied = -1;
  function ceilingStrip(m) {
    if (!m || !m.material || CBZ.CONFIG.INTERIOR_LIGHT_DAY === false) return m;
    if (STRIPS.length >= STRIP_CAP) return m;
    const ei = m.material.emissiveIntensity != null ? m.material.emissiveIntensity : 1;
    STRIPS.push({ m: m, ei: ei });
    return m;
  }
  // a strip only counts while it is still CONNECTED to the live scene — a torn
  // down city keeps its local parent chain, so a bare .parent check would hold
  // every dead tower's lights in the registry forever (interiorStaff's own
  // rootLive lesson, same fix).
  function stripLive(o) {
    let hops = 0;
    while (o && hops++ < 64) { if (o === CBZ.scene) return true; o = o.parent; }
    return false;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(0.345, function () {
    if (CBZ.CONFIG.INTERIOR_LIGHT_DAY === false || !STRIPS.length) return;
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    const n = CBZ.nightAmount == null ? 0 : CBZ.nightAmount, R = CBZ.lightRig && CBZ.lightRig.place;
    // the lights out over the town (CBZ.blackout): from the street no strip is seen; in the room you stand in it burns
    const out = R && R.room > 0.5 ? 0 : Math.round((CBZ.blackoutNow || 0) * 20) / 20;
    const q = Math.round(n * 40) / 40, sig = q + out * 7;
    if (sig === nightApplied) return;
    nightApplied = sig;
    // 0.72x at noon (daylight through the glass swamps a ceiling strip and a
    // full-strength one reads as a light box) up to 1.28x at midnight.
    const k = (0.72 + 0.56 * q) * (1 - 0.95 * out);
    for (let i = STRIPS.length - 1; i >= 0; i--) {
      const s = STRIPS[i];
      if (!s.m || !s.m.material || !stripLive(s.m)) { STRIPS.splice(i, 1); continue; }
      s.m.material.emissiveIntensity = s.ei * k;
    }
  });

  // ========================================================================
  //  (a) EMPTY — INTENTIONALLY empty, and that is owner doctrine ("it should
  //  be empty, OR it should be designed"). What was NOT doctrine was that
  //  every empty floor in the world was the IDENTICAL shell — one slab, one
  //  strip, the same hex, fifty times over — which does not read as a choice,
  //  it reads as nobody having made one.
  //
  //  So `empty` keeps its RATIO (buildings.js still rolls 46% of office towers
  //  into it; nothing here changes that) and gains a VOCABULARY: four dressed
  //  reads picked per BUILDING — so a tower is still ONE thing all the way up,
  //  which is the monotony doctrine — plus a DARK storey, which is the one
  //  variant that must vary per floor because its whole read is an unlit floor
  //  in a lit tower seen from the street.
  //
  //    bare        the clean shell (what every empty used to be)
  //    renovation  tarps, a ladder, paint tins, one wall half-repainted
  //    moveout     stacked cartons and one chair somebody left behind
  //    afterhours  two desks, a tipped chair, one monitor still on
  //
  //  BUDGET: every variant is opaque cast:false boxes from the palette above
  //  (no new hex, no new bucket, no collider, no userData → core/batch.js folds
  //  them), ≤16 boxes, and AT MOST ONE extra emissive accent. The abandoned
  //  chair is a REAL CBZ.furnish.chair so it is sittable — an empty room with a
  //  decoy chair in it would be a worse lie than an empty room.
  // ========================================================================
  // bare stays the plurality: most empty is still just empty. The cumulative
  // band is the table so the ratio is readable in one line and cannot drift
  // from the names beside it.
  const EMPTY_KINDS = ["bare", "renovation", "moveout", "afterhours"];
  const EMPTY_CUM = [0.42, 0.66, 0.85, 1.01];
  function emptyVariant(h) {
    if (CBZ.CONFIG.INTERIOR_EMPTY_VARIETY === false || !CBZ.hash01) return EMPTY_KINDS[0];
    const v = CBZ.hash01(h.ox, h.oz, 0x0E11);
    for (let i = 0; i < EMPTY_CUM.length; i++) if (v < EMPTY_CUM[i]) return EMPTY_KINDS[i];
    return EMPTY_KINDS[0];
  }
  function floorIndexOf(r, h) { return Math.max(0, Math.round((r.y - 0.14) / Math.max(0.5, h.fh))); }

  // the live tally of which empty read each floor actually got — the evidence
  // for CBZ.interiorAudit().emptyVariants. A vocabulary nobody can COUNT is
  // indistinguishable from the one shell repeated (CLAUDE.md: an audit nobody
  // has executed is not a measurement).
  const EMPTY_TALLY = { bare: 0, renovation: 0, moveout: 0, afterhours: 0, dark: 0 };

  function progEmpty(r, h) {
    const kind = emptyVariant(h);
    const k = floorIndexOf(r, h);
    // the DARK storey. Never the ground floor (an unlit lobby reads as broken,
    // not as intentional) and never on a bare building, whose whole read is the
    // clean lit shell repeated.
    const dark = kind !== "bare" && k > 0 && CBZ.hash01
      && CBZ.hash01(h.ox + k * 13.7, h.oz - k * 7.1, 0x0E12) < 0.18;
    shell(h, r, dark);
    EMPTY_TALLY[kind] = (EMPTY_TALLY[kind] | 0) + 1;
    if (dark) EMPTY_TALLY.dark++;
    if (kind === "bare" || CBZ.CONFIG.INTERIOR_EMPTY_VARIETY === false) return { anchors: [] };

    const y = r.y, w = r.x1 - r.x0, d = r.z1 - r.z0;
    if (w < 3.0 || d < 3.0) return { anchors: [] };
    const mx = cx(r), mz = cz(r);
    // one gated box, exactly the roomKit idiom: refused on the door aisle, the
    // stair strip and the lift chase rather than drawn through them.
    function eb(x, z, ly, bw, bh, bd, col, o) {
      if (!inRect(r, x, z, 0.35) || !h.clear(x, z, (o && o.pad) || 0.5)) return false;
      h.b.lbox(x, y + ly + bh / 2, z, bw, bh, bd, col,
        (o && o.emissive) ? { emissive: o.emissive, ei: o.ei || 0.5, cast: false, screen: o.screen } : { cast: false });
      return true;
    }
    // a real, sittable chair from the ONE furniture vocabulary. Thinned to
    // about a third of the floors so a twelve-storey shell does not file twelve
    // propuse anchors nobody will ever sit in.
    function realChair(x, z, yaw) {
      if (!CBZ.furnish || !CBZ.furnish.chair) return false;
      if (!inRect(r, x, z, 0.6) || !h.clear(x, z, 0.6)) return false;
      if (CBZ.hash01 && CBZ.hash01(h.ox + k, h.oz, 0x0E13) >= 0.34) return false;
      try { CBZ.furnish.chair(x, y, z, yaw, { box: boxOf(h), ox: h.ox, oz: h.oz, loose: looseOf(h) }); } catch (e) { return false; }
      return true;
    }
    // a deterministic offset inside the room, so two floors of the same shell
    // are identical (the monotony) while two BUILDINGS are not.
    const j = CBZ.hash01 ? CBZ.hash01(h.ox, h.oz, 0x0E14) : 0.5;
    const sx = mx + (j - 0.5) * Math.min(3.0, w * 0.25);

    if (kind === "renovation") {
      // dust sheets down the middle of the floor, laid in two runs
      for (let i = -1; i <= 1; i += 2)
        eb(sx + i * 1.3, mz, 0.05, 1.15, 0.02, Math.min(d - 1.6, 5.0), P.marble, { pad: 0.4 });
      // the ladder, leaning nowhere — two rails and four rungs
      const lx = sx - 2.2;
      for (let i = -1; i <= 1; i += 2) eb(lx + i * 0.24, mz + 1.1, 0, 0.06, 2.4, 0.06, P.steel, { pad: 0.4 });
      for (let i = 0; i < 4; i++) eb(lx, mz + 1.1, 0.45 + i * 0.55, 0.54, 0.05, 0.05, P.steel, { pad: 0.4 });
      // paint tins and a tray, clustered where somebody was working
      for (let i = 0; i < 3; i++)
        eb(sx + 0.6 + i * 0.42, mz - 1.4, 0, 0.3, 0.34, 0.3, i === 1 ? P.worktop : P.sack, { pad: 0.35 });
      eb(sx + 1.1, mz - 2.0, 0.01, 0.9, 0.05, 0.5, P.sack, { pad: 0.35 });
      // ONE wall half-repainted — the tell that says the job is unfinished
      eb(mx, r.z1 - 0.22, 0, Math.min(w - 1.2, 6.0), 1.55, 0.06, P.marble, { pad: 0.3 });
      // the single emissive accent: a worklight on a short mast
      eb(sx - 2.6, mz - 1.6, 0, 0.1, 1.5, 0.1, P.steel, { pad: 0.4 });
      eb(sx - 2.6, mz - 1.6, 1.5, 0.42, 0.22, 0.3, P.flood, { emissive: P.flood, ei: 0.75, pad: 0.4 });

    } else if (kind === "moveout") {
      // two stacks of cartons and a single third, left where the truck stopped
      const bx = sx + 1.0, bz = mz + Math.min(1.6, d * 0.16);
      eb(bx, bz, 0, 0.72, 0.62, 0.72, P.crate, { pad: 0.45 });
      eb(bx, bz, 0.62, 0.66, 0.54, 0.66, P.crate, { pad: 0.45 });
      eb(bx + 0.86, bz - 0.2, 0, 0.7, 0.6, 0.7, P.crate, { pad: 0.45 });
      eb(bx + 0.86, bz - 0.2, 0.6, 0.6, 0.5, 0.6, P.crate, { pad: 0.45 });
      eb(bx - 1.5, bz + 0.9, 0, 0.68, 0.58, 0.68, P.crate, { pad: 0.45 });
      // the tape gun and a flattened carton on the floor
      eb(bx - 0.3, bz - 1.5, 0.01, 0.9, 0.03, 0.7, P.crate, { pad: 0.35 });
      // one chair nobody came back for, facing the empty room
      realChair(sx - 1.9, mz - 1.2, Math.PI * 0.25);

    } else if (kind === "afterhours") {
      // two desks left standing out of a floor that used to be full of them —
      // the SAME 1.5x0.85 station the desk farm draws, minus its worker.
      for (let i = 0; i < 2; i++) {
        const dx = sx - 1.6 + i * 3.0, dz = mz - 0.4;
        if (!eb(dx, dz, 0.73, 1.6, 0.03, 0.85, P.worktop, { pad: 0.6 })) continue;   // top → 0.76
        for (const a of [-1, 1]) eb(dx + a * 0.77, dz, 0, 0.03, 0.73, 0.76, P.desk, { pad: 0.05 });
        eb(dx, dz - 0.39, 0.36, 1.5, 0.34, 0.02, P.desk, { pad: 0.05 });
        if (i === 0) {           // ONE monitor still on — the whole read
          eb(dx, dz - 0.37, 0.76, 0.05, 0.1, 0.03, P.bezel, { pad: 0.05 });
          eb(dx, dz - 0.34, 0.86, 0.62, 0.38, 0.025, P.bezel, { pad: 0.05 });
          eb(dx, dz - 0.34 + 0.0175, 0.8775, 0.59, 0.33, 0.004, P.screen,
            { emissive: P.screen, ei: 0.55, pad: 0.05, screen: pictureFor(dx, dz, "office") });  // glass 3 mm proud of the bezel
        }
      }
      // a chair on its side, drawn as what a tipped chair actually is: the pad
      // flat on the deck with the back lying off one edge of it.
      eb(sx + 0.4, mz + 1.5, 0.02, 0.6, 0.1, 0.6, P.chair, { pad: 0.4 });
      eb(sx + 0.4, mz + 2.02, 0.02, 0.6, 0.1, 0.5, P.chair, { pad: 0.4 });
      eb(sx + 0.4, mz + 1.5, 0.12, 0.12, 0.1, 0.5, P.bezel, { pad: 0.4 });
      // ...and one still upright, and real
      realChair(sx + 1.4, mz - 1.5, 0);
    }
    return { anchors: [] };
  }

  // ========================================================================
  //  (b/c) DESK-FARM — the flagship. Ordered rows of IDENTICAL desks +
  //  terminals + chairs on a fixed pitch, grid centred in the room, every
  //  chair on the same side, every worker facing the same way (-z). The
  //  station is byte-for-byte the office furnisher's proven 8-box desk, so
  //  it lands in the exact colour buckets the batcher already merges.
  //  Returns one seat anchor per landed desk (world coords, face=π).
  // ========================================================================
  const PITCH_X = 3.0, PITCH_Z = 2.6;
  // MESH BUDGET, and it is the one cap this kit was missing. A station is 8
  // boxes, so the grid cost is 8·cols·rows and BOTH factors grow with the
  // plate: on a city tower's ~24 m plate that is ~500 boxes and nobody noticed,
  // but a government slab is 118 m across and the same code asks for 624 desks
  // — 5,000 boxes on ONE floor, three floors of it. The pitch and the centring
  // are untouched (the rows still read as rows); only the EXTENT is bounded, so
  // a big floor gets a dense core of desks with open circulation around it,
  // which is what a big floor actually looks like.
  const DESK_CAP = 96, RACK_CAP = 48;
  function gridCap(cols, rows, cap) {
    if (cols * rows <= cap) return [cols, rows];
    const s = Math.sqrt(cap / (cols * rows));
    return [Math.max(1, Math.floor(cols * s)), Math.max(1, Math.floor(rows * s))];
  }
  // THE MANAGER'S OFFICE. A big plate stamped wall to wall with one desk
  // module (a 25 m floor is 56 identical desks) is nobody's office: whoever
  // runs the floor sits in a glazed room in the far corner, away from the
  // door and the stairs. On a plate big enough the farm keeps that corner
  // clear and builds the room there: two glass walls to the shell's two
  // walls, a door, his desk facing the door, two chairs for visitors, a
  // credenza and a plant. Returns the room rect (host-local) or null.
  function managerOffice(r, h, o) {
    const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
    const KIT = CBZ.officeKit;
    if (!SH || !KIT || !(r.x1 - r.x0 >= 17 && r.z1 - r.z0 >= 15)) return null;
    const MW = 6.4, MD = 5.0;
    const din = (o && o.door && o.door.nx != null) ? o.door : (h.b.localDoor || { x: 0, z: r.z0, nx: 0, nz: 1 });
    // the corners, farthest from the door first
    const cs = [[SH.x0, SH.z0], [SH.x1, SH.z0], [SH.x0, SH.z1], [SH.x1, SH.z1]].sort(function (a, b) {
      return Math.hypot(b[0] - din.x, b[1] - din.z) - Math.hypot(a[0] - din.x, a[1] - din.z);
    });
    for (let i = 0; i < 2; i++) {                                     // (the two far corners: never the one by the door)
      const cx0 = cs[i][0], cz0 = cs[i][1];
      const sx = cx0 > 0 ? -1 : 1, sz = cz0 > 0 ? -1 : 1;           // into the plate
      const R = { x0: Math.min(cx0, cx0 + sx * MW), x1: Math.max(cx0, cx0 + sx * MW), z0: Math.min(cz0, cz0 + sz * MD), z1: Math.max(cz0, cz0 + sz * MD) };
      // (a corner of the shell, but of THIS floor space: over a banking hall the desks have the
      // front only, and the glass room stood in the back corner, across two rooms' doors)
      if (R.x0 < r.x0 - 0.6 || R.x1 > r.x1 + 0.6 || R.z0 < r.z0 - 0.6 || R.z1 > r.z1 + 0.6) continue;
      // the whole room must be clear floor (no stair core, no lift chase)
      let ok = true;
      for (let a = 0.15; a <= 0.86 && ok; a += 0.35) for (let e = 0.15; e <= 0.86 && ok; e += 0.35)
        if (!h.clear(R.x0 + (R.x1 - R.x0) * a, R.z0 + (R.z1 - R.z0) * e, 0.3)) ok = false;
      if (!ok) continue;
      const y = r.y, H = h.fh - 0.2;
      const fx = cx0 + sx * MW, fz = cz0 + sz * MD;                   // the two glass walls' lines
      // the long glass wall (along x at z = fz) with the door near its inner end
      KIT.glassPartition(h.b.lbox, "x", fz, cx0, fx, y, H, [{ c: fx - sx * 1.0, w: 0.95 }], { building: h.b });
      KIT.glassPartition(h.b.lbox, "z", fx, cz0, fz, y, H, null, { building: h.b });
      const F = CBZ.furnish;
      if (F && F.desk) {
        const fo = { box: boxOf(h), ox: h.ox, oz: h.oz, tone: "exec" };
        // his desk in the middle of the room, facing the door (the glass)
        const dx = cx0 + sx * MW * 0.5, dz = cz0 + sz * MD * 0.42;
        try { F.desk(dx, y, dz, Math.atan2(0, sz), Object.assign({ len: 1.8, deep: 0.85 }, fo)); } catch (e) {}
        if (F.chair) for (const s of [-1, 1]) {
          try { F.chair(dx + s * 0.55, y, dz + sz * 1.25, Math.atan2(0, -sz), fo); } catch (e) {}
        }
        if (F.credenza) { try { F.credenza(dx, y, cz0 + sz * 0.3, Math.atan2(0, sz), Object.assign({ len: 1.8, h: 0.72, deep: 0.45 }, fo)); } catch (e) {} }
        if (F.planter) { try { F.planter(cx0 + sx * 0.45, y, fz - sz * 0.5, 0, { box: boxOf(h), ox: h.ox, oz: h.oz, kind: "tree", s: 1.0 }); } catch (e) {} }
      }
      return R;
    }
    return null;
  }
  function progDeskFarm(r, h, o) {
    if (!(o && o.noShell)) shell(h, r);
    const anchors = [];
    let feedReg = 0;              // CCTV: cap live-feed monitor faces per floor (city/cctv.js)
    const y = r.y;
    const mgr = (o && o.noShell) ? null : managerOffice(r, h, o);
    const inMgr = function (x, z, m) { return !!mgr && x > mgr.x0 - m && x < mgr.x1 + m && z > mgr.z0 - m && z < mgr.z1 + m; };
    const spanX = (r.x1 - r.x0) - 2.0, spanZ = (r.z1 - r.z0) - 2.8;
    if (spanX < 0.5 || spanZ < 0.5) return { anchors: anchors };
    const cap = gridCap(Math.max(1, 1 + Math.floor(spanX / PITCH_X)),
                        Math.max(1, 1 + Math.floor(spanZ / PITCH_Z)), (o && o.cap) || DESK_CAP);
    const cols = cap[0], rows = cap[1];
    const gx0 = cx(r) - ((cols - 1) * PITCH_X) / 2;
    const gz0 = cz(r) - ((rows - 1) * PITCH_Z) / 2 - 0.3;   // station reaches +1.15 (chair side)
    for (let c = 0; c < cols; c++) for (let w = 0; w < rows; w++) {
      const dx = gx0 + c * PITCH_X, dz = gz0 + w * PITCH_Z;
      const seatZ = dz + 0.85;
      // gate BOTH the chair and the desk body — the door aisle / stair strip /
      // elevator chase punch clean holes in the grid, nothing else does.
      if (!h.clear(dx, seatZ, 0.6) || !h.clear(dx, dz, 0.7)) continue;
      if (inMgr(dx, dz, 1.3) || inMgr(dx, seatZ, 1.0)) continue;    // the manager's room and the walk to its door
      // A BENCH DESK, not a block: a 30 mm top on two panel legs with a
      // modesty panel, a slim monitor on a neck with its glass 3 mm proud (the
      // old glass hovered 2.5 cm off a 6 cm slab), and a task chair. The
      // fit-out adds the drawer pedestal, the screen and the clutter when you
      // walk in. Worktop top stays 0.76, the pad top 0.48 (the anchor below).
      const L = h.b.lbox, lo = { cast: false };
      const pz = dz - 0.34;                                                         // the panel, on the top
      // Ordinary desks acquire their physics when the room streams in.
      // A federal sub-room has no deskfarm fit-out of its own.
      L(dx, y + 0.745, dz, 1.6, 0.03, 0.85, P.worktop, o && o.noShell
        ? { cast: false, solid: true, noStep: true, y0: y, y1: y + 0.76 } : lo);
      for (const a of [-1, 1]) L(dx + a * 0.77, y + 0.365, dz, 0.03, 0.73, 0.76, P.desk, lo);   // panel legs
      L(dx, y + 0.53, dz - 0.39, 1.5, 0.34, 0.02, P.desk, lo);                     // modesty panel
      L(dx, y + 0.81, pz - 0.03, 0.05, 0.1, 0.03, P.bezel, lo);                    // monitor neck
      L(dx, y + 1.05, pz, 0.62, 0.38, 0.025, P.bezel, lo);                         // panel 0.86..1.24
      const screenZ = pz + 0.0125 + 0.003 + 0.002;
      L(dx, y + 1.06, screenZ, 0.59, 0.33, 0.004, P.screen, { cast: false, screen: pictureFor(h.ox + dx, h.oz + pz, "office") });   // glass
      taskChair(h, dx, y, seatZ, 0, -1);
      anchors.push({
        x: h.ox + dx, y: y, z: h.oz + seatZ, face: Math.PI, lx: dx, lz: seatZ,
        cushionH: 0.45, floorBelow: 0,
      });
      // INTERIOR_LOOT_V1: the desk BODY (not the chair) is the container. Hash-
      // thinned inside lootReg — most of a desk farm is just desks.
      lootReg(h.ox + dx, y, h.oz + dz, "desk");
      // CCTV: a bounded few of these terminals show a live camera feed. The lit
      // visible face sits at screenZ+0.01 looking +z at the seat. Register the
      // actual outer glass, not the box centre, for the live overlay.
      if (feedReg < 3 && CBZ.cctvAddScreen) {
        CBZ.cctvAddScreen(h.ox + dx, y + 1.06, h.oz + screenZ + 0.004, 0, 1, { b: h.b });
        feedReg++;
      }
    }
    return { anchors: anchors, fit: mgr ? { keep: [mgr] } : null };
  }

  // ========================================================================
  //  (b) MEETING — ONE table, chairs, a wall screen, and SPACE.
  //
  //  It used to be a room behind a full-span DIVIDER. The divider was a wall
  //  you walked through: no collider, no door, no reason. The half-plate is
  //  still the design — you come in, cross the open half, and the table is at
  //  the far end where a boardroom belongs — but the boundary is now the
  //  ARRANGEMENT, not a painted-on wall. opts.door orients it ({x,z,nx,nz},
  //  host-local; default: entry from -z).
  // ========================================================================
  function progMeeting(r, h, opts) {
    shell(h, r);
    const anchors = [];
    const y = r.y;
    const din = (opts && opts.door) || { x: cx(r), z: r.z0, nx: 0, nz: 1 };
    const alongX = Math.abs(din.nx) > 0.5;              // door on a ±x wall → depth runs along x
    let room;
    if (!alongX) {
      const zc2 = cz(r);
      room = din.nz > 0 ? { x0: r.x0, x1: r.x1, z0: zc2, z1: r.z1 } : { x0: r.x0, x1: r.x1, z0: r.z0, z1: zc2 };
      if (room.z1 - room.z0 < 3.4) return { anchors: anchors };   // too shallow — stay a shell
    } else {
      const xc2 = cx(r);
      room = din.nx > 0 ? { x0: xc2, x1: r.x1, z0: r.z0, z1: r.z1 } : { x0: r.x0, x1: xc2, z0: r.z0, z1: r.z1 };
      if (room.x1 - room.x0 < 3.4) return { anchors: anchors };
    }
    let mx2 = (room.x0 + room.x1) / 2, mz2 = (room.z0 + room.z1) / 2;
    // ONE long table, its long axis ACROSS the approach (the exec-suite read)
    const tanSpan = alongX ? (room.z1 - room.z0) : (room.x1 - room.x0);
    let TL = Math.max(2.2, Math.min(4.6, tanSpan - 3.0));
    // A BOARDROOM IS A ROOM. On a big plate (a hospital's or a speedway's
    // admin floor is 23 m square) the half-plate "room" was a 12 x 23 m hall
    // with one table standing in the middle of it and nothing else on the
    // floor. So the table gets a glazed boardroom against the far wall, sized
    // to the table and its chairs, with a door, and the screen on its back
    // wall; the open floor in front of it is the waiting lounge.
    let board = null;
    const roomDepth = alongX ? (room.x1 - room.x0) : (room.z1 - room.z0);
    const SHm = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
    if (SHm && CBZ.officeKit && (roomDepth >= 7.0 || tanSpan >= 11.0)) {
      const BD = Math.min(6.2, roomDepth + 0.4), BW = Math.min(tanSpan + 0.8, TL + 4.4);
      const fwd = alongX ? din.nx : din.nz;                         // +1: the far wall is the high side
      const farF = alongX ? (fwd > 0 ? SHm.x1 : SHm.x0) : (fwd > 0 ? SHm.z1 : SHm.z0);
      const frontF = farF - fwd * BD;
      const latC = alongX ? (room.z0 + room.z1) / 2 : (room.x0 + room.x1) / 2;
      const latLo = alongX ? SHm.z0 : SHm.x0, latHi = alongX ? SHm.z1 : SHm.x1;
      let b0 = Math.max(latLo, latC - BW / 2), b1 = Math.min(latHi, latC + BW / 2);
      const dC = (farF + frontF) / 2;
      // the glass ends where the stair or the lift begins: its front ran into the core with the door
      // in the part behind the core's wall, and nobody ever got into the boardroom
      const open = function (l) {
        for (const d of [frontF - fwd * 0.5, frontF, dC, farF - fwd * 0.6]) if (!h.clear(alongX ? d : l, alongX ? l : d, 0.3)) return false;
        return true;
      };
      {
        let m = latC;
        if (!open(m)) for (let q = 0.5; q < BW / 2; q += 0.5) { if (open(latC - q)) { m = latC - q; break; } if (open(latC + q)) { m = latC + q; break; } }
        let lo = m, hi = m;
        while (lo - 0.25 > b0 + 0.3 && open(lo - 0.25)) lo -= 0.25;
        while (hi + 0.25 < b1 - 0.3 && open(hi + 0.25)) hi += 0.25;
        if (lo - 0.6 > b0) b0 = lo - 0.15;
        if (hi + 0.6 < b1) b1 = hi + 0.15;
        if (b1 - b0 < BW - 0.2) TL = Math.max(1.8, Math.min(TL, b1 - b0 - 1.9));
      }
      const latB = (b0 + b1) / 2;
      if (alongX) { mx2 = dC; mz2 = latB; } else { mx2 = latB; mz2 = dC; }
      if (b1 - b0 > 3.6 && h.clear(mx2, mz2, 1.0)) {
        board = alongX ? { x0: Math.min(farF, frontF), x1: Math.max(farF, frontF), z0: b0, z1: b1 }
                       : { x0: b0, x1: b1, z0: Math.min(farF, frontF), z1: Math.max(farF, frontF) };
        const GP = CBZ.officeKit.glassPartition, wallTop = h.fh - 0.2;
        const doorC = b1 - 0.9;
        // the front, with its door near one end; the sides when the room is narrower than the plate
        GP(h.b.lbox, alongX ? "z" : "x", frontF, b0, b1, y, wallTop, [{ c: doorC, w: 0.95 }]);
        for (const L of [b0, b1]) {
          if (Math.abs(L - latLo) < 0.3 || Math.abs(L - latHi) < 0.3) continue;   // the shell is that wall
          GP(h.b.lbox, alongX ? "x" : "z", L, frontF, farF, y, wallTop, null);
        }
      } else { mx2 = (room.x0 + room.x1) / 2; mz2 = (room.z0 + room.z1) / 2; }
    }
    if (!h.clear(mx2, mz2, 1.0)) return { anchors: anchors };     // core/shaft owns the centre — an empty room is still a room
    // a boardroom table: a 50 mm top on two slab pedestals with feet (it was a
    // 10 cm slab on a spine block, top at 0.53: below a knee)
    const tbAt = function (lat, across, hh, deep, ly, c) {
      h.b.lbox(alongX ? mx2 : mx2 + lat, y + ly, alongX ? mz2 + lat : mz2, alongX ? deep : across, hh, alongX ? across : deep, c, { cast: false });
    };
    h.b.lbox(mx2, y + 0.715, mz2, alongX ? 1.2 : TL, 0.05, alongX ? TL : 1.2, P.table, { cast: false, solid: true, noStep: true, y0: y, y1: y + 0.74 });
    for (const e of [-1, 1]) {
      tbAt(e * TL * 0.3, 0.08, 0.66, 0.8, 0.36, P.table);          // pedestal slab
      tbAt(e * TL * 0.3, 0.14, 0.03, 0.96, 0.015, P.bezel);        // its foot
    }
    // INTERIOR_LOOT_V1: what somebody left on the boardroom table after the
    // meeting — one container per meeting room, hash-thinned like every desk.
    lootReg(h.ox + mx2, y, h.oz + mz2, "desk");
    // A boardroom cut short by the core must lose a chair rather than
    // pressing three 62 cm frames into a metre of usable table.
    const seats = Math.min(3, Math.max(1, Math.floor((TL - 0.25) / 0.78)));
    for (let i = 0; i < seats; i++) for (let s = -1; s <= 1; s += 2) {
      const lat = TL * ((i + 0.5) / seats - 0.5), off = s * 1.05;
      const qx = alongX ? mx2 + off : mx2 + lat;
      const qz = alongX ? mz2 + lat : mz2 + off;
      if (!h.clear(qx, qz, 0.5)) continue;
      // the kit chair registers its own seat (and carries it when shoved)
      if (!taskChair(h, qx, y, qz, alongX ? -s : 0, alongX ? 0 : -s)) seatReg(h, qx, y, qz, Math.atan2(mx2 - qx, mz2 - qz), "chair", 0.45);
    }
    for (let e = -1; e <= 1; e += 2) {
      const lat = e * (TL / 2 + 0.75);
      const qx = alongX ? mx2 : mx2 + lat;
      const qz = alongX ? mz2 + lat : mz2;
      if (!h.clear(qx, qz, 0.5)) continue;
      if (!taskChair(h, qx, y, qz, alongX ? 0 : -e, alongX ? -e : 0)) seatReg(h, qx, y, qz, Math.atan2(mx2 - qx, mz2 - qz), "chair", 0.45);
    }
    // one wall screen on the FAR wall (glow proud of the bezel, toward the
    // room) + one light line over the table
    // the screen HANGS ON THE FAR WALL (it used to stand 0.7 m off it, in
    // mid-air): a 40 mm panel on the shell face, the glass 3 mm proud of it
    const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
    const farX = din.nx > 0 ? (SH ? SH.x1 : room.x1 + 0.4) : (SH ? SH.x0 : room.x0 - 0.4);
    const farZ = din.nz > 0 ? (SH ? SH.z1 : room.z1 + 0.4) : (SH ? SH.z0 : room.z0 - 0.4);
    const fx = alongX ? farX - Math.sign(din.nx) * 0.03 : mx2;
    const fz = alongX ? mz2 : farZ - Math.sign(din.nz) * 0.03;
    h.b.lbox(fx, y + 1.62, fz, alongX ? 0.04 : 2.3, 1.3, alongX ? 2.3 : 0.04, P.bezel, { cast: false });
    const screenOff = 0.02 + 0.003 + 0.002;
    h.b.lbox(alongX ? fx - Math.sign(din.nx) * screenOff : fx, y + 1.64,
      alongX ? fz : fz - Math.sign(din.nz) * screenOff,
      alongX ? 0.004 : 2.22, 1.2, alongX ? 2.22 : 0.004, P.glow, { emissive: P.glow, ei: 0.4, cast: false, screen: "sheet" });
    ceilingStrip(h.b.lbox(mx2, y + ceilOff(h, y), mz2, alongX ? 0.34 : TL * 0.8, 0.01, alongX ? TL * 0.8 : 0.34, P.light,
      { emissive: P.light, ei: 0.3, cast: false }));
    // THE WAITING LOUNGE in front of the boardroom: a sofa and two armchairs
    // round a low table, off the line to the boardroom door
    let lounge = null;
    if (board && CBZ.furnish && CBZ.furnish.sofa) {
      const FK = CBZ.furnish, fo = { box: boxOf(h), ox: h.ox, oz: h.oz, tone: "cool" };
      const fwd = alongX ? din.nx : din.nz;
      const frontF = alongX ? (fwd > 0 ? board.x0 : board.x1) : (fwd > 0 ? board.z0 : board.z1);
      const latC = alongX ? (board.z0 + board.z1) / 2 : (board.x0 + board.x1) / 2;
      const ld = frontF - fwd * 3.4, ll = latC - Math.min(2.2, (alongX ? board.z1 - board.z0 : board.x1 - board.x0) / 4);
      const P2 = function (dd, l) { return alongX ? { x: dd, z: l } : { x: l, z: dd }; };
      const yawTo = function (dx, dz) { return Math.atan2(dx, dz); };
      const ct = P2(ld, ll);
      if (inRect(r, ct.x, ct.z, 1.6) && h.clear(ct.x, ct.z, 1.4)) {
        lounge = { x0: ct.x - 2.2, x1: ct.x + 2.2, z0: ct.z - 2.2, z1: ct.z + 2.2 };
        // the sofa with its back to the boardroom, looking back the way you came
        const sp = P2(ld + fwd * 1.05, ll);
        FK.sofa(sp.x, y, sp.z, alongX ? yawTo(-fwd, 0) : yawTo(0, -fwd), Object.assign({ len: 2.0 }, fo));
        if (FK.coffee) FK.coffee(ct.x, y, ct.z, alongX ? yawTo(-fwd, 0) : yawTo(0, -fwd), Object.assign({ len: 1.0, deep: 0.55 }, fo));
        for (const s2 of [-1, 1]) {
          const ap = P2(ld - fwd * 0.2, ll + s2 * 1.45);
          if (FK.armchair && h.clear(ap.x, ap.z, 0.5)) FK.armchair(ap.x, y, ap.z, alongX ? yawTo(0, -s2) : yawTo(-s2, 0), fo);
        }
      }
    }
    return { anchors: anchors, fit: { table: { x: mx2, z: mz2, TL: TL, seats: seats }, board: board, lounge: lounge } };
  }

  // ========================================================================
  //  (b/c) STORAGE — uniform rack rows on a fixed pitch, identical heights,
  //  identical shelf lines. An archive floor: monotony executed cleanly.
  // ========================================================================
  const RACK_PITCH = 2.6, RACK_SEG = 2.2, RACK_GAP = 0.5, RACK_H = 2.2;
  const RACK_DECK0 = 0.1, RACK_DECK = 0.52;          // deck centres 0.10 .. 2.18 (fitout_work stocks them)
  const progStorage = CBZ.steps(function* (r, h) {
    shell(h, r);
    const y = r.y;
    const spanX = (r.x1 - r.x0) - 2.0;
    if (spanX < 0.5) return { anchors: [] };
    // same budget law as the desk farm above: 4 boxes a bay, and BOTH the run
    // count and the bays-per-run grow with the plate.
    const segs = Math.max(1, Math.floor(((r.z1 - 1.0) - (r.z0 + 1.2)) / (RACK_SEG + RACK_GAP)) + 1);
    const runs = gridCap(Math.max(1, 1 + Math.floor(spanX / RACK_PITCH)), segs, RACK_CAP)[0];
    const zEnd = r.z0 + 1.2 + Math.min(segs, Math.ceil(RACK_CAP / runs)) * (RACK_SEG + RACK_GAP);
    const rx0 = cx(r) - ((runs - 1) * RACK_PITCH) / 2;
    for (let i = 0; i < runs; i++) {
      const x = rx0 + i * RACK_PITCH;
      for (let z = r.z0 + 1.2; z + RACK_SEG <= Math.min(r.z1 - 1.0, zEnd); z += RACK_SEG + RACK_GAP) {
        const zc2 = z + RACK_SEG / 2;
        if (!h.clear(x, zc2, 0.8)) continue;                       // aisles/stairs punch clean gaps
        // open steel shelving stocked with files and cartons (city/office_kit.js)
        if (CBZ.officeKit) {
          const o = { w: RACK_SEG, d: 0.6, v: (Math.imul(i + 3, 7) + Math.round(z * 3)) & 3 };
          yield* CBZ.officeKit.rackbay.steps(!!boxOf(h).seen, o);                    // (the first of each kind is made a part at a time)
          CBZ.officeKit.rackbay(boxOf(h), x, y, zc2, 1, 0, o);
        }
        // INTERIOR_LOOT_V1: an archive bay you can actually go through. Thinned
        // hard — a rack floor is 80 bays and every one of them paying is a chore.
        lootReg(h.ox + x, y, h.oz + zc2, "rack");
      }
    }
    return { anchors: [], fit: { racksBuilt: true, stocked: true } };
  });

  // Collect all host-local reserved shaft/stair/keepout rects for a floor
  // (shaftRects ∪ keepRects ∪ stairPlan rect/hole/mouth).
  function reservedRectsOf(b, floorK) {
    const out = [];
    if (!b) return out;
    const push = function (q) {
      if (!q || q.x0 == null || q.x1 == null || q.z0 == null || q.z1 == null) return;
      if (q.levels && floorK != null && q.levels.indexOf(floorK) < 0) return;
      out.push(q);
    };
    if (Array.isArray(b.shaftRects)) for (let i = 0; i < b.shaftRects.length; i++) push(b.shaftRects[i]);
    if (Array.isArray(b.keepRects)) for (let i = 0; i < b.keepRects.length; i++) push(b.keepRects[i]);
    const sp = b.stairPlan;
    if (sp) { push(sp.rect); push(sp.hole); push(sp.mouth); }
    return out;
  }
  function hitsReservedRect(rc, reserved, pad) {
    pad = pad == null ? 0.3 : pad;
    for (let i = 0; i < reserved.length; i++) {
      const q = reserved[i];
      if (rc.x0 < q.x1 + pad && rc.x1 > q.x0 - pad && rc.z0 < q.z1 + pad && rc.z1 > q.z0 - pad) return true;
    }
    return false;
  }
  function hitsReservedPt(x, z, reserved, pad) {
    pad = pad == null ? 0.3 : pad;
    for (let i = 0; i < reserved.length; i++) {
      const q = reserved[i];
      if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return true;
    }
    return false;
  }

  // Eager, batch-safe residential foyer/lobby dressing (all lbox using existing
  // P palette hexes — zero new draw-call buckets, zero Math.random). Places a
  // mailbox bank on a clear flank wall, a directory board on the opposite wall,
  // an entry floor mat, a ceiling light (unless skipCeilingLight), and a bench
  // or potted plant when room allows — always clear of the street door walk
  // line and stair core / reserved rects.
  function dressFoyerEager(h, foyer, din, y, opts) {
    if (!foyer || !din || din.nx == null) return { mail: null };
    opts = opts || {};
    const nx = din.nx, nz = din.nz, tx = -nz, tz = nx;
    const along = Math.abs(nx) > 0.5;
    const dProj = function (x, z) { return x * nx + z * nz; };
    const lProj = function (x, z) { return x * tx + z * tz; };
    const dMin = Math.min(dProj(foyer.x0, foyer.z0), dProj(foyer.x1, foyer.z1));
    const dMax = Math.max(dProj(foyer.x0, foyer.z0), dProj(foyer.x1, foyer.z1));
    const lMin = Math.min(lProj(foyer.x0, foyer.z0), lProj(foyer.x1, foyer.z1));
    const lMax = Math.max(lProj(foyer.x0, foyer.z0), lProj(foyer.x1, foyer.z1));
    const fDepth = dMax - dMin, fWidth = lMax - lMin;
    if (fDepth < 1.0 || fWidth < 1.2) return { mail: null };
    const doorLat = lProj(din.x, din.z);
    const fPt = function (dep, lat) {
      return { x: nx * (dMin + dep) + tx * lat, z: nz * (dMin + dep) + tz * lat };
    };
    const fRect = function (da, db, la, lb) {
      const p0 = fPt(da, la), p1 = fPt(db, lb);
      return { x0: Math.min(p0.x, p1.x), x1: Math.max(p0.x, p1.x), z0: Math.min(p0.z, p1.z), z1: Math.max(p0.z, p1.z) };
    };
    const fBox = function (dep, ly, lat, szDep, hh, szLat, col, o) {
      const p = fPt(dep, lat);
      return h.b.lbox(p.x, y + ly, p.z, along ? szDep : szLat, hh, along ? szLat : szDep, col, o || { cast: false });
    };
    const reserved = reservedRectsOf(h.b, opts.floorK != null ? opts.floorK : 0);
    const clearOfRes = function (da, db, la, lb, pad) {
      return !hitsReservedRect(fRect(da, db, la, lb), reserved, pad == null ? 0.35 : pad);
    };

    // 1. Ceiling light flush under the slab above
    if (!opts.skipCeilingLight) {
      const lm = fBox(fDepth / 2, ceilOff(h, y), (lMin + lMax) / 2,
        Math.min(1.6, Math.max(0.5, fDepth * 0.4)), 0.01,
        Math.min(1.2, Math.max(0.4, fWidth * 0.35)), P.light,
        { emissive: P.light, ei: 0.32, cast: false });
      ceilingStrip(lm);
    }

    // 2. Entry floor mat just inside the street door
    if (fDepth >= 1.2 && fWidth >= 1.4) {
      const matDep = Math.min(1.05, fDepth * 0.34);
      const szDep = Math.min(1.1, fDepth * 0.38);
      const szLat = Math.min(1.8, fWidth * 0.55);
      const matLat = (lMin + szLat / 2 + 0.1 <= lMax - szLat / 2 - 0.1)
        ? Math.max(lMin + szLat / 2 + 0.1, Math.min(lMax - szLat / 2 - 0.1, doorLat))
        : (lMin + lMax) / 2;
      if (clearOfRes(matDep - szDep / 2, matDep + szDep / 2, matLat - szLat / 2, matLat + szLat / 2, 0.15)) {
        fBox(matDep, FINISH + 0.004, matLat, szDep, 0.008, szLat, P.bezel);
      }
    }

    // 3. Mailbox bank mounted on a clear flank wall (prefer -t wall first so
    //    residential lobbies stay clear of fitout_work's +t wall directory)
    let mailSide = 0, mailInfo = null;
    if (fDepth >= 1.65) {
      const mbW = Math.min(1.4, Math.max(0.75, fDepth - 0.9));
      const dCands = [
        Math.max(0.85, Math.min(fDepth - 0.85, fDepth * 0.45)),
        Math.max(0.85, Math.min(fDepth - 0.85, 2.2)),
        Math.max(0.85, Math.min(fDepth - 0.85, fDepth - 0.95)),
      ];
      for (const sideS of [-1, 1]) {
        const wallLat = sideS < 0 ? lMin : lMax;
        const inS = -sideS;
        if (Math.abs(wallLat - doorLat) < 1.05) continue;
        for (let ci = 0; ci < dCands.length; ci++) {
          const depMid = dCands[ci];
          if (depMid - mbW / 2 < 0.25 || depMid + mbW / 2 > fDepth - 0.25) continue;
          const la = Math.min(wallLat, wallLat + inS * 0.45);
          const lb = Math.max(wallLat, wallLat + inS * 0.45);
          if (!clearOfRes(depMid - mbW / 2 - 0.1, depMid + mbW / 2 + 0.1, la, lb, 0.35)) continue;
          fBox(depMid, 1.28, wallLat + inS * 0.09, mbW, 0.88, 0.18, P.steel);
          fBox(depMid, 1.66, wallLat + inS * 0.184, mbW - 0.06, 0.08, 0.012, P.shelf);
          fBox(depMid, 1.66, wallLat + inS * 0.191, Math.min(0.26, mbW * 0.25), 0.024, 0.006, P.bezel);
          for (let row = 0; row < 3; row++) {
            fBox(depMid, 1.0 + row * 0.2, wallLat + inS * 0.183, mbW - 0.1, 0.15, 0.01, P.worktop);
          }
          for (let col = -1; col <= 1; col++) {
            fBox(depMid + col * (mbW * 0.25), 1.2, wallLat + inS * 0.189, 0.014, 0.56, 0.008, P.bezel);
          }
          fBox(depMid, 0.78, wallLat + inS * 0.11, mbW + 0.04, 0.03, 0.22, P.wood);
          const mp = fPt(depMid, wallLat);
          mailSide = sideS;
          mailInfo = { x: mp.x, z: mp.z, nx: tx * inS, nz: tz * inS, w: mbW, side: sideS };
          break;
        }
        if (mailSide) break;
      }
    }
    // Fallback for narrow residential lobby where both side walls hit a stair/door: back wall
    if (!mailSide && opts.allowBackWall && fWidth >= 2.0 && fDepth >= 2.4) {
      const mbW = Math.min(1.4, Math.max(0.8, fWidth * 0.35));
      const lMid = (lMin + lMax) / 2;
      for (const lOff of [0, -1.1, 1.1]) {
        const lat = lMid + lOff;
        if (lat - mbW / 2 < lMin + 0.25 || lat + mbW / 2 > lMax - 0.25) continue;
        if (!clearOfRes(fDepth - 0.5, fDepth, lat - mbW / 2 - 0.1, lat + mbW / 2 + 0.1, 0.4)) continue;
        fBox(fDepth - 0.09, 1.28, lat, 0.18, 0.88, mbW, P.steel);
        fBox(fDepth - 0.184, 1.66, lat, 0.012, 0.08, mbW - 0.06, P.shelf);
        for (let row = 0; row < 3; row++) {
          fBox(fDepth - 0.183, 1.0 + row * 0.2, lat, 0.01, 0.15, mbW - 0.1, P.worktop);
        }
        fBox(fDepth - 0.11, 0.78, lat, 0.22, 0.03, mbW + 0.04, P.wood);
        const mp = fPt(fDepth, lat);
        mailInfo = { x: mp.x, z: mp.z, nx: -nx, nz: -nz, w: mbW, side: 0 };
        break;
      }
    }

    // 4. Directory board on the opposite flank wall
    const oppS = mailSide ? -mailSide : 1;
    const oppLat = oppS < 0 ? lMin : lMax;
    const oppIn = -oppS;
    const dbDep = Math.max(0.85, Math.min(fDepth - 0.85, fDepth * 0.45));
    const dbW = Math.min(0.82, Math.max(0.55, fDepth * 0.24));
    if (fDepth >= 1.6 && Math.abs(oppLat - doorLat) >= 1.05 &&
        dbDep - dbW / 2 >= 0.2 && dbDep + dbW / 2 <= fDepth - 0.2) {
      const la = Math.min(oppLat, oppLat + oppIn * 0.25);
      const lb = Math.max(oppLat, oppLat + oppIn * 0.25);
      if (clearOfRes(dbDep - dbW / 2 - 0.1, dbDep + dbW / 2 + 0.1, la, lb, 0.35)) {
        fBox(dbDep, 1.54, oppLat + oppIn * 0.015, dbW, 0.9, 0.03, P.gold);
        fBox(dbDep, 1.54, oppLat + oppIn * 0.032, dbW - 0.08, 0.82, 0.008, P.bezel);
        fBox(dbDep, 1.86, oppLat + oppIn * 0.038, dbW * 0.55, 0.04, 0.004, P.worktop);
        for (let q = 0; q < 3; q++) {
          fBox(dbDep, 1.66 - q * 0.16, oppLat + oppIn * 0.038, dbW * 0.72, 0.035, 0.004, P.worktop);
        }
      }
    }

    // 5. Waiting bench along the directory wall if there is room clear of the door aisle
    let placedExtra = false;
    if (fWidth >= 3.2 && fDepth >= 2.6) {
      const bnLen = Math.min(1.4, fDepth - 1.2);
      const bnLat = oppLat + oppIn * 0.28;
      if (bnLen >= 0.9 && Math.abs(bnLat - doorLat) > 1.25 &&
          dbDep - bnLen / 2 >= 0.35 && dbDep + bnLen / 2 <= fDepth - 0.35) {
        const la = Math.min(oppLat, oppLat + oppIn * 0.65);
        const lb = Math.max(oppLat, oppLat + oppIn * 0.65);
        if (clearOfRes(dbDep - bnLen / 2 - 0.1, dbDep + bnLen / 2 + 0.1, la, lb, 0.4)) {
          for (const e of [-1, 1]) fBox(dbDep + e * (bnLen / 2 - 0.12), 0.21, bnLat, 0.06, 0.42, 0.38, P.bezel);
          fBox(dbDep, 0.42, bnLat, bnLen, 0.04, 0.42, P.wood);
          fBox(dbDep, 0.74, oppLat + oppIn * 0.08, bnLen, 0.18, 0.04, P.wood);
          const yaw = Math.atan2(tx * oppIn, tz * oppIn);
          for (const s of [-0.35, 0.35]) {
            const bp = fPt(dbDep + s, bnLat);
            seatReg(h, bp.x, y, bp.z, yaw, "waiting", 0.44);
          }
          placedExtra = true;
        }
      }
    }

    // 6. Potted plant in a clear inner corner if room allows
    if (fDepth >= 2.4 && fWidth >= 2.8) {
      const plDep = fDepth - 0.42;
      const plLat = oppLat + oppIn * 0.42;
      if (plDep >= 1.1 && Math.abs(plLat - doorLat) > 1.2 &&
          clearOfRes(plDep - 0.35, plDep + 0.35, plLat - 0.35, plLat + 0.35, 0.35) &&
          (!placedExtra || Math.abs(plDep - dbDep) > 0.95)) {
        fBox(plDep, 0.22, plLat, 0.38, 0.44, 0.38, P.planter);
        fBox(plDep, 0.68, plLat, 0.46, 0.52, 0.46, P.leaf);
        fBox(plDep, 1.04, plLat, 0.3, 0.32, 0.3, P.leaf);
      }
    }
    return { mail: mailInfo };
  }

  // ========================================================================
  //  (b) LOBBY — one front desk squarely facing the door, one waiting row,
  //  two planters, a lit name band. The rest of the arrival floor is open.
  //  opts.door = {x,z,nx,nz} (host-local doorway + INWARD normal). Returns
  //  ONE anchor: the receptionist's chair (facing the door).
  //  opts.flavor === "residential": apartment-building ground lobby (mailbox
  //  wall, directory board, entry mat, bench/plant — no corporate desk,
  //  preserving full stair access).
  // ========================================================================
  function progLobby(r, h, opts) {
    const floorK = floorIndexOf(r, h);
    if (h.floorK == null) h.floorK = floorK;
    shell(h, r, false, 0);
    const anchors = [];
    const din = (opts && opts.door && opts.door.nx != null) ? opts.door : (h.b && h.b.localDoor) || null;
    if (opts && opts.flavor === "residential") {
      const SH = CBZ.interiorShellRect ? (CBZ.interiorShellRect(h.b) || r) : r;
      const lobRect = { x0: SH.x0, x1: SH.x1, z0: SH.z0, z1: SH.z1 };
      if (floorK === 0) {
        h.b.lobbyRect0 = { x0: lobRect.x0, x1: lobRect.x1, z0: lobRect.z0, z1: lobRect.z1 };
        if (!Array.isArray(h.b.unitRects0)) h.b.unitRects0 = [];
      }
      let dressed = { mail: null };
      if (din && din.nx != null) {
        dressed = dressFoyerEager(h, lobRect, din, r.y, { skipCeilingLight: true, allowBackWall: true, floorK: floorK });
      }
      return {
        anchors: anchors,
        fit: {
          featureWall: false,
          flavor: "residential",
          lobby: lobRect,
          foyerEager: true,
          lobbyMail: dressed.mail || null,
        },
      };
    }
    if (!din || din.nx == null) return { anchors: anchors };
    const y = r.y, nx = din.nx, nz = din.nz, tx = -nz, tz = nx;
    const along = Math.abs(nx) > 0.5;                 // door faces ±x → depth runs along x
    const at = function (inD, lat) { return { x: din.x + nx * inD + tx * lat, z: din.z + nz * inD + tz * lat }; };
    const obox = function (p, ly, across, hh, deep, c, o) {
      h.b.lbox(p.x, y + ly, p.z, along ? deep : across, hh, along ? across : deep, c, o || { cast: false });
    };
    const depth = along ? (r.x1 - r.x0) : (r.z1 - r.z0);
    const dIn = Math.min(6.0, Math.max(5.2, depth * 0.45));   // desk sits past the door aisle (aisle ends 4.8 in)
    let featureWall = false;
    // THE DESK — one long front desk square to the door
    const pd = at(dIn, 0);
    if (inRect(r, pd.x, pd.z, 1.2) && h.clear(pd.x, pd.z, 0.9)) {
      // A RECEPTION DESK, built the way a joiner builds one (it was a grey
      // block with a slab on it): a recessed plinth, the visitor face in
      // timber panels with dark reveals and a steel kick line, stone end
      // panels, the raised transaction ledge on brackets at 1.06 for
      // visitors, and on the staff side a worktop at 0.76 with knee space,
      // two drawer pedestals, the monitor, keyboard and phone, and a bell
      // and the visitors' book on the ledge.
      const RW = 2.6, WOOD = P.wood, DARK = P.bezel, STONE = P.marble;
      const fF = dIn - 0.35;                                               // visitor face
      obox(at(dIn - 0.12, 0), 0.05, RW - 0.1, 0.1, 0.48, DARK);             // plinth, set back
      obox(at(dIn - 0.14, 0), 0.55, RW, 0.9, 0.42, WOOD, { cast: false, solid: true });   // the counter body
      const np = 4, pnw = RW / np;
      for (let i = 0; i < np; i++) obox(at(fF - 0.008, -RW / 2 + pnw * (i + 0.5)), 0.56, pnw - 0.02, 0.86, 0.016, WOOD);   // face panels
      for (let i = 1; i < np; i++) obox(at(fF - 0.004, -RW / 2 + pnw * i), 0.56, 0.012, 0.86, 0.012, DARK);             // reveals
      obox(at(fF - 0.012, 0), 0.115, RW, 0.03, 0.012, 0x9aa0a6);              // steel kick line
      for (const e of [-1, 1]) obox(at(dIn + 0.12, e * (RW / 2 + 0.03)), 0.53, 0.06, 1.06, 0.98, STONE);   // stone end panels
      obox(at(fF + 0.05, 0), 1.045, RW, 0.03, 0.42, STONE);                  // the transaction ledge → 1.06
      for (const l of [-0.9, 0, 0.9]) obox(at(fF + 0.18, l), 1.0, 0.04, 0.06, 0.16, 0x9aa0a6);   // its brackets
      // the staff side: worktop with knee space, two pedestals
      obox(at(dIn + 0.37, 0), 0.745, RW - 0.1, 0.03, 0.62, P.worktop);
      for (const l of [-0.85, 0.85]) {
        obox(at(dIn + 0.37, l), 0.37, 0.42, 0.7, 0.56, P.desk);
        for (let k = 0; k < 3; k++) {
          obox(at(dIn + 0.66, l), 0.13 + k * 0.23, 0.38, 0.2, 0.012, 0x6a7380);
          obox(at(dIn + 0.674, l), 0.2 + k * 0.23, 0.12, 0.015, 0.012, 0xb9bec4);
        }
      }
      // monitor (neck, panel, glass toward the chair), keyboard, phone
      obox(at(dIn + 0.12, -0.45), 0.81, 0.05, 0.1, 0.05, DARK);
      obox(at(dIn + 0.13, -0.45), 1.03, 0.56, 0.34, 0.03, DARK);
      obox(at(dIn + 0.148, -0.45), 1.04, 0.52, 0.3, 0.004, P.screen, { cast: false, emissive: P.screen, ei: 0.35, screen: "login" });
      obox(at(dIn + 0.42, -0.45), 0.77, 0.44, 0.02, 0.15, 0x2a2d31);
      obox(at(dIn + 0.4, 0.55), 0.785, 0.2, 0.05, 0.18, 0x2f3338);
      // on the ledge: a brass bell and the visitors' book
      obox(at(fF + 0.08, 0.7), 1.08, 0.08, 0.04, 0.08, P.gold);
      obox(at(fF + 0.1, -0.2), 1.07, 0.36, 0.02, 0.26, 0xefe9da);
      obox(at(fF + 0.1, -0.2), 1.083, 0.37, 0.006, 0.27, 0x6a2f2c);
      // INTERIOR_LOOT_V1: the one desk on the arrival floor, and the only
      // container in this kit that is never thinned — there is exactly one
      // reception desk per lobby and skipping it would be skipping the lobby.
      lootReg(h.ox + pd.x, y, h.oz + pd.z, "reception");
      // the receptionist chair behind the desk, facing the door
      const pc = at(dIn + 0.95, 0);
      taskChair(h, pc.x, y, pc.z, -nx, -nz);
      const yaw = Math.atan2(-nx, -nz);               // look back out the door
      anchors.push({
        x: h.ox + pc.x, y: y, z: h.oz + pc.z, face: yaw, lx: pc.x, lz: pc.z,
        cushionH: 0.45, floorBelow: 0,
      });
      // a FEATURE WALL behind reception, and the lit band mounted ON it (the
      // band used to float on its own 1.7 m behind the desk). The fit-out
      // veneers this wall in timber; its face is at dIn + 1.80.
      const pw = at(dIn + 1.86, 0), fe = at(dIn + 1.92, 0);
      featureWall = inRect(r, fe.x, fe.z, -0.35) && [-1.9, 0, 1.9].every(function (l) {
        const q = at(dIn + 1.86, l); return inRect(r, q.x, q.z, -0.35) && h.clear(q.x, q.z, 0.15);
      });
      if (featureWall) {
        h.b.lbox(pw.x, y + (h.fh - 0.2) / 2, pw.z, along ? 0.12 : 3.8, h.fh - 0.2, along ? 3.8 : 0.12, P.table, { cast: false, solid: true });
        const pb = at(dIn + 1.785, 0);
        h.b.lbox(pb.x, y + 2.35, pb.z, along ? 0.03 : 2.8, 0.36, along ? 2.8 : 0.03, P.light,
          { emissive: P.light, ei: 0.35, cast: false });
      }
    }
    // ONE waiting row — three seats, off the walk line, facing it
    const pbn = at(Math.min(dIn - 0.6, 4.6), -3.1);
    if (inRect(r, pbn.x, pbn.z, 1.0) && h.clear(pbn.x, pbn.z, 0.8)) {
      // a beam bench: two leg frames, the beam, a seat whose top is 0.44 (the
      // anchors' cushion), a back on posts. It was a slab and a board in the air.
      const bd = Math.min(dIn - 0.6, 4.6);
      for (const e of [-1, 1]) obox(at(bd + e * 0.95, -3.1), 0.2, 0.5, 0.4, 0.06, P.bezel);
      obox(pbn, 0.32, 0.05, 0.05, 2.1, P.bezel);                       // beam (runs along the bench)
      obox(pbn, 0.41, 0.48, 0.06, 2.2, P.chair);                       // seat → 0.44
      for (const e of [-1, 1]) obox(at(bd + e * 0.95, -3.33), 0.66, 0.04, 0.44, 0.04, P.bezel);
      obox(at(bd, -3.33), 0.74, 0.05, 0.36, 2.2, P.chair);             // back
      const fy = Math.atan2(tx, tz);                  // face across the walk (+tangent)
      for (let s = -1; s <= 1; s++) {
        const ps = at(Math.min(dIn - 0.6, 4.6) + s * 0.8, -3.1);
        seatReg(h, ps.x, y, ps.z, fy, "waiting", 0.44);
      }
    }
    // two planters flanking the walk, just inside the door
    for (let s = -1; s <= 1; s += 2) {
      const pp = at(2.0, s * 2.6);
      if (!inRect(r, pp.x, pp.z, 0.5) || !h.clear(pp.x, pp.z, 0.7)) continue;
      if (CBZ.furnish && CBZ.furnish.planter) {
        try { CBZ.furnish.planter(pp.x, y, pp.z, 0, { box: boxOf(h), ox: h.ox, oz: h.oz, kind: "tree", s: 1.0 }); } catch (e) {}
      }
    }
    return { anchors: anchors, fit: { featureWall: featureWall } };
  }

  // ========================================================================
  //  THE APPROACH FRAME — the ONE orientation helper the door-relative
  //  programs share (progLobby had it inline; checkpoint/quarters/bosssuite
  //  all need the identical maths, so it lives here once). Given the room and
  //  the way you ARRIVE (a doorway, or a stairhead — same record shape), it
  //  returns a frame in which "inD" is metres INTO the room from the arrival
  //  and "lat" is metres sideways. Every one of the four rotations a building
  //  can present collapses to one code path, exactly like progMeeting's
  //  `alongX` trick, so a program is authored ONCE and reads correctly from
  //  any door side.
  // ========================================================================
  function approach(r, h, opts) {
    const din = (opts && opts.door && opts.door.nx != null)
      ? opts.door : { x: cx(r), z: r.z0, nx: 0, nz: 1 };
    const nx = din.nx, nz = din.nz, tx = -nz, tz = nx;
    const along = Math.abs(nx) > 0.5;                 // arrival on a ±x wall
    // opts.inset: metres of the plate the ARRIVAL STRUCTURE itself eats (the
    // stair core's footprint). Programs must not try to furnish the stairwell
    // — clearFloorPoint would reject every box and the room would come out
    // half-dressed — so we shift the whole frame past it instead.
    const inset = Math.max(0, (opts && opts.inset) || 0);
    const depth = (along ? (r.x1 - r.x0) : (r.z1 - r.z0)) - inset;
    const span = along ? (r.z1 - r.z0) : (r.x1 - r.x0);
    const y = r.y;
    // ORIGIN: depth 0 is the room edge you arrive through; lateral 0 is the
    // room's CENTRELINE, not the arrival point. This distinction matters — a
    // stairhead sits in a corner, so measuring lateral from IT would push
    // everything at ±span/2 straight through the far wall. The arrival's own
    // offset from the centreline is published as `gapLat` for the one thing
    // that genuinely wants it: lining a doorway up with the way you came in.
    const ctr = { x: cx(r), z: cz(r) };
    const ax = (along ? (nx > 0 ? r.x0 : r.x1) : ctr.x) + nx * inset;
    const az = (along ? ctr.z : (nz > 0 ? r.z0 : r.z1)) + nz * inset;
    const gapLat = (din.x - ctr.x) * tx + (din.z - ctr.z) * tz;
    function at(inD, lat) { return { x: ax + nx * inD + tx * lat, z: az + nz * inD + tz * lat }; }
    // an axis-aligned box in the approach frame: `across` is the sideways
    // extent, `deep` runs along the way you came in.
    function obox(p, ly, across, hh, deep, c, o) {
      if (!inRect(r, p.x, p.z, 0.12) || !h.clear(p.x, p.z, o && o.pad != null ? o.pad : 0.5)) return false;
      h.b.lbox(p.x, y + ly, p.z, along ? deep : across, hh, along ? across : deep, c,
        (o && o.emissive) ? { emissive: o.emissive, ei: o.ei || 0.45, cast: false, screen: o.screen } : { cast: false, solid: !!(o && o.solid), screen: o && o.screen, print: o && o.print });
      return true;
    }
    // Built-in architecture is allowed on a reserved perimeter or partition.
    // `clearFloorPoint` is a placement guard for loose furniture; applying it
    // to a wall seal, portal casing or wainscot silently deletes exactly the
    // hierarchy the room needs whenever a stair/egress reserve crosses that
    // wall. Keep the bounds check, but deliberately skip floor clearance.
    function fitbox(p, ly, across, hh, deep, c, o) {
      if (!inRect(r, p.x, p.z, 0.08)) return false;
      h.b.lbox(p.x, y + ly, p.z, along ? deep : across, hh, along ? across : deep, c,
        (o && o.emissive) ? { emissive: o.emissive, ei: o.ei || 0.45, cast: false } : { cast: false });
      return true;
    }
    // face BACK toward the arrival (a guard watching the way in)
    const faceIn = Math.atan2(-nx, -nz);
    // face AWAY from the arrival (someone with their back to the door)
    const faceOut = Math.atan2(nx, nz);
    // a full-span SOLID partition at depth inD with ONE doorway at lateral
    // `gap`. Only the rooms that are PLACES call this now (the boss's flat,
    // the three state rooms); every generic program lost its divider.
    function divider(inD, gap, gapW, wallH) {
      const p = at(inD, 0), g = at(inD, gap);
      if (along) wallZ(h, y, p.x, r.z0, r.z1, g.z, gapW || 1.8, wallH);
      else wallX(h, y, p.z, r.x0, r.x1, g.x, gapW || 1.8, wallH);
    }
    // clamp a lateral offset so anything hung off it stays on the plate
    function lat(v, margin) { const m = span / 2 - (margin == null ? 1.4 : margin); return Math.max(-m, Math.min(m, v)); }
    return { at, obox, fitbox, divider, lat, gapLat, depth, span, along, y, faceIn, faceOut, nx, nz, tx, tz, r, h };
  }
  // an anchor in the approach frame, tagged with the ROLE the occupier should
  // cast there. Programs describe the room; occupy.js casts the people.
  function anchorAt(A, list, inD, lat, face, kind, pose, cushionH) {
    const p = A.at(inD, lat);
    if (!inRect(A.r, p.x, p.z, 0.6) || !A.h.clear(p.x, p.z, 0.5)) return null;
    const a = { x: A.h.ox + p.x, y: A.y, z: A.h.oz + p.z, face: face, lx: p.x, lz: p.z, kind: kind || "guard" };
    if (pose) a.pose = pose;
    if (cushionH != null) { a.cushionH = cushionH; a.floorBelow = 0; }
    list.push(a);
    return a;
  }

  // ========================================================================
  //  (b) CHECKPOINT — a floor held by people who expect trouble from the
  //  stairs. A sandbag line ACROSS the way in with ONE gap you must funnel
  //  through (the published chokepoint rule: 3-4 per level, never two covered
  //  from one post), a weapons locker, a duty table with a radio, a worklight
  //  aimed back down the approach, crates stacked in the dead corner. This is
  //  what makes floor 4 read as DEFENDED instead of "the desk floor again".
  //  Returns guard anchors: two behind the barricade covering the gap, one on
  //  the locker, one deep in the corner with the long angle.
  // ========================================================================
  function progCheckpoint(r, h, opts) {
    shell(h, r, false, 0);
    const A = approach(r, h, opts);
    const anchors = [];
    const dep = A.depth, span = A.span;
    if (dep < 3.6 || span < 3.0) { anchorAt(A, anchors, dep * 0.55, 0, A.faceIn, "guard", "foldarms"); return { anchors: anchors }; }
    // ---- THE BARRICADE: two courses of sacks with one funnel gap ----------
    const bd = Math.min(4.6, Math.max(2.4, dep * 0.34));      // stand-off from the way in
    const half = span / 2 - 0.6;
    // The funnel is deliberately NOT in line with the stair door: the
    // published rule is that no single post may cover two chokepoints, so the
    // gap steps sideways off the way in and you have to cross the room to it.
    const gap = A.lat(A.gapLat + (span > 6.5 ? 1.9 : 0), 1.3);
    // MESH BUDGET: a sandbag line spanning a 25m floorplate would be ~50 boxes
    // AND would read as a wall, not a barricade. Cap the run either side of the
    // funnel — this is a checkpoint you flank, not a fortification.
    const barLo = Math.max(-half, gap - 5.0), barHi = Math.min(half, gap + 5.0);
    for (const run of [[barLo - 0.5, gap - 0.95], [gap + 0.95, barHi + 0.5]]) {
      const len = Math.min(4, Math.floor((run[1] - run[0]) * 2) / 2);
      if (len >= 1) kitAt(r, h, A, "sandbags", bd, run[0] < gap - 0.96 ? run[1] - len / 2 : run[0] + len / 2, "out", { len: len, rows: 6, free: 0.4 });
    }
    // a knocked-over chair and a mug at the gap: someone left in a hurry
    A.obox(A.at(bd - 0.9, gap + 0.7), 0.12, 0.5, 0.22, 0.5, P.chair, { pad: 0.35 });
    // ---- WORKLIGHT on a mast, pointed back down the approach --------------
    kitAt(r, h, A, "worklight", bd + 1.9, gap, "out", { free: 0.4 });
    // ---- WEAPONS LOCKERS against one side wall ----------------------------
    // INTERIOR_LOOT_V1: these were the most obviously interactable object in
    // the whole kit and were pure decoration. They are now the one container
    // that can pay in a REAL gun (LOOT_KIND.weapons.gun, a deliberately small
    // band) — which is what makes fighting up to a checkpoint floor worth it.
    for (let i = 0; i < 2; i++) {
      if (kitAt(r, h, A, "guncabinet", dep * 0.62 + i * 0.95, half + 0.5, "-", { free: 0.35, edge: 0 }))
        lootAtA(A, dep * 0.62 + i * 0.95, half - 0.35, "weapons");
    }
    // ---- DUTY TABLE + radio + two stools on the opposite side -------------
    { const p = A.at(dep * 0.68, -half + 0.9);
      if (A.obox(p, 0.36, 1.5, 0.08, 0.9, P.worktop, { pad: 0.5 })) {
        A.obox(p, 0.18, 1.4, 0.34, 0.8, P.desk, { pad: 0.5 });
        kitAt(r, h, A, "radioset", dep * 0.68 + 0.2, -half + 1.25, "out", { up: 0.4 });
        A.obox(A.at(dep * 0.68 - 1.0, -half + 0.9), 0.22, 0.4, 0.44, 0.4, P.chair, { pad: 0.4 });
      } }
    // ---- THE FALL-BACK in the dead corner: a steel desk tipped over, its top
    // standing on edge toward the way in (solid: real cover for the man with
    // the long angle), the drawer pedestal and modesty panel behind it, and
    // the ammo cans they keep back there (the loot).
    { const dd = dep - 1.9, dl = A.lat(-half + 1.0, 0.9);
      if (kitAt(r, h, A, "downdesk", dd, dl, "out", { free: 0.45 }) && kitAt(r, h, A, "ammocans", dd + 0.55, dl + 0.2, "in", { free: 0.3 }))
        lootAtA(A, dd + 0.55, dl + 0.2, "crate");
    }
    // ---- THE POSTS --------------------------------------------------------
    // every lateral goes through A.lat() so a wide plate can't push a post
    // through the far wall and silently lose it to the inRect check
    anchorAt(A, anchors, bd + 1.0, A.lat(gap - 1.5, 1.0), A.faceIn, "guard", "foldarms");     // covers the funnel
    anchorAt(A, anchors, bd + 1.0, A.lat(gap + 1.9, 1.0), A.faceIn, "guard", "foldarms");     // second angle on it
    anchorAt(A, anchors, dep * 0.62, A.lat(half - 1.5, 1.0), A.faceIn, "guard", "foldarms");  // on the lockers
    anchorAt(A, anchors, dep - 1.4, A.lat(gap * 0.5, 1.0), A.faceIn, "guard", "foldarms");    // the long angle from the back
    return { anchors: anchors };
  }

  // ========================================================================
  //  (c) QUARTERS — a floor people LIVE on while they hold the building.
  //  Bunk rows against both side walls, footlockers, a mess table down the
  //  middle, one strip light. Monotony on purpose (archetype (c)) — it is the
  //  same eight bunks on every crew floor, which is exactly how a barracks
  //  reads. Doubles as a military-base dormitory with zero changes.
  // ========================================================================
  const BUNK_PITCH = 2.2;
  function progQuarters(r, h, opts) {
    shell(h, r, false, 0);
    const A = approach(r, h, opts);
    const anchors = [];
    const dep = A.depth, span = A.span;
    if (dep < 4.0 || span < 3.4) return { anchors: anchors };
    const half = span / 2 - 0.55;
    // MESH BUDGET + read: 4 bunks a wall is a barracks; 12 is a warehouse of
    // beds and ~90 boxes on one floor. Cap it.
    const rows = Math.max(1, Math.min(4, Math.floor((dep - 3.0) / BUNK_PITCH)));
    for (let s = -1; s <= 1; s += 2) {
      for (let i = 0; i < rows; i++) {
        const inD = 2.2 + i * BUNK_PITCH;
        // its head to the wall, a trunk by its side
        if (s > 0 && span < 5.2) continue;                        // two rows of beds need the width
        if (!kitAt(r, h, A, "bunk", inD, s * (half - 0.1), s > 0 ? "-" : "+", { free: 0.45, blanket: i % 2 ? 0x4b5a3c : 0x3f4a5c })) continue;
        // INTERIOR_LOOT_V1: the footlocker at the foot of every bunk. Somebody
        // LIVES on this floor — the box beside his bed is the whole reason to
        // walk down the row instead of past it.
        if (kitAt(r, h, A, "footlocker", inD + 1.1, s * (half + 0.5), s > 0 ? "-" : "+", { free: 0.35, edge: 0 }))
          lootAtA(A, inD + 1.1, s * (half + 0.4), "footlocker");
      }
    }
    // a mess table down the centre, its benches on the same frame
    if (span > 6.4) {
      kitAt(r, h, A, "messtable", dep * 0.5, 0, "+", { len: Math.min(3.2, dep * 0.4), free: 0.6 });
      anchorAt(A, anchors, dep * 0.5 - 1.6, 0, A.faceIn, "guard", "foldarms");
    }
    anchorAt(A, anchors, 1.6, half - 1.2, A.faceIn, "guard", "foldarms");
    return { anchors: anchors };
  }

  // ========================================================================
  //  (b) BOSS SUITE — the top floor, and the ONE room in this kit that is a
  //  PLACE rather than a program. The owner's ask, literally: "the boss
  //  sitting in an office in an apt on the top floor... with family."
  //
  //  So it is two rooms behind one divider: you come off the stairs into
  //  somebody's HOME — a dinner half-eaten on the table, a sofa facing a wall
  //  screen, a rug, a kitchen run, a kid's toy on the floor — and only then,
  //  through the doorway, the OFFICE: one heavy desk with its back to the
  //  glass, two chairs waiting in front of it, a drinks cabinet, a floor safe
  //  and a lit aquarium against the far wall. (Research: the top floor has to
  //  differ in KIND, not difficulty — domestic staging after ten floors of
  //  cover geometry is the whole payoff, and one memorable personal prop is
  //  what people actually remember about a boss room.)
  //
  //  Anchors are tagged so the occupier casts the right person in the right
  //  spot without re-deriving geometry: "boss" behind the desk facing the way
  //  in, "family" at the dinner table and on the sofa, "guard" flanking the
  //  desk and standing on the divider doorway.
  // ========================================================================
  function progBossSuite(r, h, opts) {
    shell(h, r, false, 0);
    const A = approach(r, h, opts);
    const anchors = [];
    const dep = A.depth, span = A.span, y = r.y, wallH = wallHeight(h, y);
    const half = span / 2 - 0.6;
    // COMPACT fallback: a plate too small for two rooms still gets a desk, a
    // sofa and the aquarium — one room, same reading, no divider.
    const twoRoom = dep >= 9.0 && span >= 5.0;
    const dv = twoRoom ? dep * 0.5 : 0;
    // the inner doorway lines up with the way you arrive, so from the stairs
    // you can see straight through the home into the office
    const dgap = twoRoom ? A.lat(A.gapLat, 1.4) : 0;
    if (twoRoom) A.divider(dv, dgap, 1.9, wallH);
    if (twoRoom) { bookRoom(A, -50, dv - PWT / 2, "parquet", "sitting"); bookRoom(A, dv + PWT / 2, 50, "navy", "director"); }

    /* ---------------- THE HOME (near half) ------------------------------- */
    const homeEnd = twoRoom ? dv : dep;
    if (twoRoom) {
      // dinner, mid-meal: table, four chairs, four plates, one chair pushed out
      const tD = Math.min(2.4, (homeEnd - 2.0) * 0.5), td = 2.0;
      const tp = A.at(td, half - 1.5);
      // the dining set is the furniture kit's table with its four chairs (legs,
      // aprons, seats that register themselves). It was a slab on a block with
      // four two-box chairs round it.
      const FK = CBZ.furnish || null;
      const fo = { box: boxOf(h), ox: h.ox, oz: h.oz, tone: "warm" };
      const tableOk = inRect(r, tp.x, tp.z, 0.6) && h.clear(tp.x, tp.z, 0.55);
      if (tableOk && FK && FK.table) {
        // its long side runs with the way in, so the chairs face across it
        FK.table(tp.x, y, tp.z, Math.atan2(A.tx, A.tz), Object.assign({ len: Math.max(1.6, tD), deep: 0.95, seats: 4 }, fo));
        for (let i = -1; i <= 1; i += 2) for (let s = -1; s <= 1; s += 2)   // the plates, on the top (0.74)
          A.fitbox(A.at(td + i * (tD * 0.2), half - 1.5 + s * 0.24), 0.75, 0.26, 0.02, 0.26, P.marble);
      }
      if (tableOk && !(FK && FK.table) && A.obox(tp, 0.74, 1.15, 0.08, tD, P.wood, { pad: 0.55 })) {
        A.obox(tp, 0.36, 0.9, 0.68, tD * 0.75, P.wood, { pad: 0.55 });
        for (let i = -1; i <= 1; i += 2) for (let s = -1; s <= 1; s += 2) {
          const cp = A.at(td + i * (tD * 0.28), half - 1.5 + s * 0.85);
          if (!A.obox(cp, 0.42, 0.46, 0.12, 0.46, P.chair, { pad: 0.4 })) continue;
          A.obox(A.at(td + i * (tD * 0.28), half - 1.5 + s * 1.06), 0.78, 0.46, 0.6, 0.1, P.chair, { pad: 0.4 });
          seatReg(h, cp.x, y, cp.z, Math.atan2(tp.x - cp.x, tp.z - cp.z), "chair", 0.48);
        }
        for (let i = -1; i <= 1; i += 2) for (let s = -1; s <= 1; s += 2)   // the plates
          A.obox(A.at(td + i * (tD * 0.2), half - 1.5 + s * 0.5), 0.8, 0.34, 0.03, 0.34, P.marble, { pad: 0.3 });
      }
      if (tableOk) {
        // two of them still at the table, facing across it at each other
        anchorAt(A, anchors, td - tD * 0.28, half - 2.56, A.faceOut, "family", "stand");
        anchorAt(A, anchors, td + tD * 0.28, half - 0.44, A.faceIn, "family", "stand");
      }
      // the living end: rug, sofa facing the divider, low table, wall screen
      const sd = Math.max(td + 2.4, homeEnd - 3.2);
      bookRug(A, sd + 0.6, -half + 1.9, Math.min(3.2, homeEnd * 0.34), Math.min(4.0, span * 0.5), 0x7a5a44, 0x3c2c22);
      const sp = A.at(sd, -half + 1.9);
      const FK2 = CBZ.furnish || null;
      const fo2 = { box: boxOf(h), ox: h.ox, oz: h.oz, tone: "warm" };
      if (FK2 && FK2.sofa && inRect(r, sp.x, sp.z, 0.6) && h.clear(sp.x, sp.z, 0.6)) {
        // the kit's sofa (feet, three cushions, arms, its own seats) and coffee table
        FK2.sofa(sp.x, y, sp.z, A.faceOut, Object.assign({ len: 2.4 }, fo2));
        anchorAt(A, anchors, sd + 0.05, -half + 2.75, A.faceOut, "family", "stand");
        const ct = A.at(sd + 1.35, -half + 1.9);
        if (FK2.coffee && h.clear(ct.x, ct.z, 0.4)) FK2.coffee(ct.x, y, ct.z, A.faceOut, Object.assign({ len: 1.2, deep: 0.6 }, fo2));
      } else {
        if (A.obox(sp, 0.36, 2.5, 0.44, 0.9, P.sofa, { pad: 0.6 })) {
          A.obox(A.at(sd - 0.42, -half + 1.9), 0.72, 2.5, 0.62, 0.16, P.sofa, { pad: 0.6 });   // backrest
          seatReg(h, sp.x, y, sp.z, A.faceOut, "sofa", 0.58);
          anchorAt(A, anchors, sd + 0.05, -half + 2.75, A.faceOut, "family", "stand");
        }
        A.obox(A.at(sd + 1.5, -half + 1.9), 0.24, 1.3, 0.1, 0.6, P.wood, { pad: 0.5 });        // low table
      }
      // the wall screen on the divider, facing the sofa
      if (twoRoom) {
        A.obox(A.at(dv - 0.14, -half + 1.9), 1.55, 2.0, 1.05, 0.07, P.bezel, { pad: 0.4 });
        A.obox(A.at(dv - 0.175 - SCREEN_GAP - 0.015, -half + 1.9),
          1.55, 1.9, 0.95, 0.03, 0x07080a, { pad: 0.4 });
        // the set itself (city/television.js): on a channel, or off, like any other
        const tq = A.at(dv - 0.175 - SCREEN_GAP - 0.033, -half + 1.9);
        if (CBZ.tv && CBZ.tv.spot && h.b.group) CBZ.tv.spot({ host: h.b.group, x: tq.x, y: y + 1.55, z: tq.z, nx: -A.nx, nz: -A.nz, w: 1.86, h: 0.92, kind: "home" });
      }
      // the kitchen run down one wall + a warm pendant over the table
      // THE KITCHEN RUN, joinery not furniture, against the side wall: a
      // fridge at the end, then base units on a kick with door fronts and
      // pulls, a stone top with the sink and its tap, the hob, and wall
      // cupboards over it. (It was three grey blocks with a slab on each,
      // standing a metre off the wall.)
      {
        // kb: a box by its depth/lateral CENTRE, its BOTTOM ly, its size along
        // the run (sd), its height, and its size off the wall (sl)
        const kb = function (d, l, ly, sdd, hh, sl, c, o) {
          const p = A.at(d, l);
          h.b.lbox(p.x, y + ly + hh / 2, p.z, A.along ? sdd : sl, hh, A.along ? sl : sdd, c, o || { cast: false });
        };
        const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
        // the side wall's lateral (the shell face, not the furnishing rect)
        let wallL = -span / 2 - 0.4;
        if (SH) {
          const o = A.at(0, 0);
          wallL = -Math.abs(A.tx ? (A.tx > 0 ? o.x - SH.x0 : SH.x1 - o.x) : (A.tz > 0 ? o.z - SH.z0 : SH.z1 - o.z));
        }
        const K0 = 1.05, K1 = 4.25;                   // its depth span
        const kl = wallL + 0.32;                       // the run's centreline, 0.64 deep off the wall
        const probe = A.at((K0 + K1) / 2, Math.max(kl + 0.3, -span / 2 + 0.2));
        if (inRect(r, probe.x, probe.z, 0.05) && h.clear(probe.x, probe.z, 0.35)) {
          const cab = 0xd8d4cb, front = 0xe6e2d8, kick = 0x2a2d31, top = P.marble, pull = 0x9aa0a6;
          const fz = kl + 0.32;                       // the run's front face
          // fridge: body, two doors with a split and their handles
          kb(K0 + 0.36, kl, 0, 0.68, 1.86, 0.62, 0xdadcdc, { cast: false, solid: true });
          kb(K0 + 0.36, fz + 0.006, 1.02, 0.66, 0.82, 0.012, 0xe6e8e8);
          kb(K0 + 0.36, fz + 0.006, 0.04, 0.66, 0.96, 0.012, 0xe6e8e8);
          kb(K0 + 0.64, fz + 0.03, 1.06, 0.03, 0.3, 0.03, pull);
          kb(K0 + 0.64, fz + 0.03, 0.62, 0.03, 0.32, 0.03, pull);
          // base units
          const b0 = K0 + 0.74, bl = K1 - b0, bc = (b0 + K1) / 2;
          kb(bc, kl - 0.03, 0, bl - 0.04, 0.1, 0.54, kick);
          kb(bc, kl, 0.1, bl, 0.76, 0.6, cab, { cast: false, solid: true });
          const nU = Math.max(2, Math.round(bl / 0.6)), uw = bl / nU;
          for (let i = 0; i < nU; i++) {
            const uc = b0 + uw * (i + 0.5);
            kb(uc, fz - 0.014, 0.13, uw - 0.012, 0.7, 0.012, front);                     // door front
            kb(uc + uw * 0.32, fz, 0.7, 0.016, 0.03, 0.016, pull);                       // its pull
          }
          kb(bc, kl + 0.01, 0.86, bl + 0.02, 0.04, 0.64, top);                          // worktop → 0.90
          const sk = b0 + 0.55;                                                          // the sink
          kb(sk, kl + 0.02, 0.898, 0.5, 0.004, 0.4, 0x9ea6ac);
          kb(sk, kl - 0.22, 0.9, 0.04, 0.24, 0.04, 0xc8ccd2);
          kb(sk, kl - 0.13, 1.12, 0.04, 0.03, 0.18, 0xc8ccd2);
          const hb = K1 - 0.5;                                                           // the hob
          kb(hb, kl, 0.9, 0.58, 0.012, 0.52, 0x14171c);
          for (let a = -1; a <= 1; a += 2) for (let e = -1; e <= 1; e += 2)
            kb(hb + a * 0.15, kl + e * 0.12, 0.912, 0.18, 0.004, 0.18, 0x3a3d42);
          // wall cupboards over the worktop, clear of the fridge
          kb(bc, wallL + 0.17, 1.5, bl, 0.7, 0.34, cab);
          for (let i = 0; i < nU; i++) kb(b0 + uw * (i + 0.5), wallL + 0.346, 1.52, uw - 0.012, 0.66, 0.012, front);
        }
      }
      kitAt(r, h, A, "pendant", td, half - 1.5, "in", { up: h.fh - 0.2, drop: Math.max(0.5, h.fh - 0.2 - 1.75), free: 0.5 });
    }

    /* ---------------- THE OFFICE (far half) ------------------------------ */
    const o0 = twoRoom ? dv + 0.9 : 1.6;
    const deskD = dep - 2.4;
    const dp = A.at(deskD, 0);
    let bossPlaced = false;
    // THE FURNITURE IS THE KIT'S AND THE KIT'S OWN PIECES (city/furniture.js
    // bossDesk: pedestals with drawer fronts, the writing pad, the monitor and
    // the high-back throne on its column; city/office_kit.js: the aquarium,
    // the safe, the framed pictures). It was a slab on a block, a two-box
    // chair, three boxes of "aquarium", a grey cube of "safe" and three gold
    // planks hung half a metre off the wall.
    const FK3 = CBZ.furnish || null, OK3 = CBZ.officeKit || null;
    const fo3 = { box: boxOf(h), ox: h.ox, oz: h.oz, tone: "exec" };
    // the far wall's real face (the furnishing rect stops 0.4 m short of it)
    const SH3 = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
    let farD = dep + 0.4;
    if (SH3) {
      const o = A.at(0, 0);
      farD = Math.abs(A.nx ? (A.nx > 0 ? SH3.x1 - o.x : o.x - SH3.x0) : (A.nz > 0 ? SH3.z1 - o.z : o.z - SH3.z0));
    }
    if (FK3 && FK3.bossDesk && deskD > o0 + 0.4 && inRect(r, dp.x, dp.z, 1.0) && h.clear(dp.x, dp.z, 0.7)) {
      // the desk faces the way in; its throne stands on the far side (+depth)
      FK3.bossDesk(dp.x, y, dp.z, A.faceIn, Object.assign({ len: 2.6, deep: 1.1 }, fo3));
      bossPlaced = !!anchorAt(A, anchors, deskD + 1.07, 0, A.faceIn, "boss", "sit", 0.5);
      // two visitors' chairs on the near side, facing him
      for (let s = -1; s <= 1; s += 2) {
        const gp = A.at(deskD - 1.4, s * 0.85);
        if (FK3.chair && h.clear(gp.x, gp.z, 0.4)) FK3.chair(gp.x, y, gp.z, A.faceOut, fo3);
      }
    } else if (deskD > o0 + 0.4 && A.obox(dp, 0.4, 2.9, 0.78, 1.15, P.wood, { pad: 0.7 })) {
      A.obox(dp, 0.81, 3.1, 0.08, 1.3, P.marble, { pad: 0.7 });                     // the top
      const bp = A.at(deskD + 1.05, 0);
      A.obox(bp, 0.44, 0.62, 0.14, 0.62, P.chair, { pad: 0.5 });
      A.obox(A.at(deskD + 1.32, 0), 0.95, 0.66, 0.9, 0.12, P.chair, { pad: 0.5 });
      seatReg(h, bp.x, y, bp.z, A.faceIn, "boss", 0.51);
      bossPlaced = !!anchorAt(A, anchors, deskD + 1.05, 0, A.faceIn, "boss", "sit", 0.51);
    }
    // THE AQUARIUM — the one prop you remember the room by, on its cabinet
    // against the far wall, glowing across the desk at night.
    { const ad = Math.min(dep - 0.3, farD - 0.3), ap = A.at(ad, half - 1.4);
      if (OK3 && inRect(r, ap.x, ap.z, -0.3) && h.clear(ap.x, ap.z, 0.5)) OK3.aquarium(boxOf(h), ap.x, y, ap.z, -A.nx, -A.nz, { len: 2.0, solid: true });
      else if (!OK3 && A.obox(ap, 0.4, 2.1, 0.8, 0.55, P.wood, { pad: 0.5 })) {
        A.obox(ap, 1.32, 2.0, 1.0, 0.5, P.water, { emissive: P.water, ei: 0.6, pad: 0.5 });
        A.obox(ap, 1.86, 2.1, 0.08, 0.55, P.steel, { pad: 0.5 });
      } }
    // drinks cabinet + a floor safe + framed pictures on the far wall
    // INTERIOR_LOOT_V1: THE TOP OF THE LADDER. The cabinet is a good haul; the
    // SAFE is a real one (city/housesafe.js), and holds what the tower says he has.
    const suiteW = suiteWealth(h);
    { const cd = Math.min(dep - 0.25, farD - 0.27), cp = A.at(cd, -half + 1.3);
      if (FK3 && FK3.credenza && inRect(r, cp.x, cp.z, -0.3) && h.clear(cp.x, cp.z, 0.5)) {
        FK3.credenza(cp.x, y, cp.z, A.faceIn, Object.assign({ len: 1.6, h: 0.9, deep: 0.5 }, fo3));
        lootAtA(A, cd, -half + 1.3, "cabinet", { wealth: suiteW });
        // the bottles on it: a decanter, three bottles, two glasses
        const bt = [[-0.55, 0.3, 0x5a2a14], [-0.38, 0.3, 0x2f4a2a], [-0.22, 0.26, 0x6a4a1a], [0.0, 0.2, 0xc9b88a]];
        for (const q of bt) { A.fitbox(A.at(cd - 0.05, -half + 1.3 + q[0]), 0.9 + q[1] / 2, 0.08, q[1], 0.08, q[2]); A.fitbox(A.at(cd - 0.05, -half + 1.3 + q[0]), 0.9 + q[1] + 0.04, 0.03, 0.08, 0.03, q[2]); }
        for (const g of [0.25, 0.38]) A.fitbox(A.at(cd - 0.1, -half + 1.3 + g), 0.95, 0.06, 0.1, 0.06, 0xcfd6dc);
      } else if (A.obox(A.at(dep - 0.8, -half + 1.3), 0.5, 1.6, 1.0, 0.5, P.wood, { pad: 0.5 })) {
        lootAtA(A, dep - 0.8, -half + 1.3, "cabinet", { wealth: suiteW });
        A.obox(A.at(dep - 0.8, -half + 1.3), 1.08, 1.4, 0.16, 0.4, P.gold, { emissive: P.gold, ei: 0.25, pad: 0.5 });
      } }
    // the safe against the far wall: a real one, with the money in it (city/housesafe.js)
    { const sd2 = Math.min(dep - 0.3, farD - 0.32), spp = A.at(sd2, -half + 2.7);
      if (inRect(r, spp.x, spp.z, -0.3) && h.clear(spp.x, spp.z, 0.45))
        (CBZ.houseSafeSites || (CBZ.houseSafeSites = [])).push({ x: h.ox + spp.x, y: y, z: h.oz + spp.z, fx: A.nx, fz: A.nz, b: h.b, grade: "office", of: Math.round((60 + 640 * (suiteW - 1) / 4 * (0.6 + 0.4 * CBZ.hash01(spp.x + h.ox, spp.z + h.oz, 913))) * 10) * 100 });
    }
    // three pictures ON the far wall, over the desk
    for (let i = -1; i <= 1; i++) {
      const pp = A.at(farD - 0.005, i * 1.5);
      if (OK3) OK3.picture(boxOf(h), pp.x, y, pp.z, -A.nx, -A.nz, { w: 0.7, h: 0.5, yb: 1.85, art: ["art0", "art3", "art2"][i + 1] });
      else A.obox(A.at(dep - 0.34, i * 1.5), 2.0, 0.62, 0.46, 0.05, P.gold, { pad: 0.35 });
    }
    // one warm lamp over the desk, one over the aquarium
    kitAt(r, h, A, "pendant", deskD, 0, "in", { up: h.fh - 0.2, drop: Math.max(0.5, h.fh - 0.2 - 2.1), bar: 1.4, free: 0.6 });

    /* ---------------- the two men who never leave the room --------------- */
    anchorAt(A, anchors, deskD - 0.3, half - 1.9, A.faceIn, "guard", "foldarms");
    anchorAt(A, anchors, deskD - 0.3, -half + 1.9, A.faceIn, "guard", "foldarms");
    if (twoRoom) anchorAt(A, anchors, dv + 0.55, dgap, A.faceIn, "guard", "foldarms");   // on the inner doorway
    if (!bossPlaced) anchorAt(A, anchors, dep * 0.7, 0, A.faceIn, "boss", "stand");      // degenerate plate: still a boss
    return { anchors: anchors };
  }

  // ========================================================================
  //  (a/c) RESIDENTIAL — A FLOOR OF FLATS, NOT ONE FLAT.
  //
  //  OWNER: "HERES AN INTERIOR, A FULL FLOOR OF TINY APARTMENTS EACH WITH A BED
  //  THATS IT, TINY TINY APARTMENTS."  Every residential storey in this game was
  //  ONE dwelling spread over the whole plate — on a 27 m lot that is a
  //  penthouse on floor 2, floor 3 and floor 4 of a tenement. A residential
  //  FLOOR is a corridor with doors off it.
  //
  //  The unit width is not a taste: 3.2-4.6 m is the real width of a studio /
  //  SRO bay, and the corridor is 1.7 m (over the 1.12 m egress minimum, because
  //  the player capsule is 0.55 m and a 1.12 m hall reads as a coffin). The unit
  //  COUNT falls out of the plate — nobody types it.
  //
  //  IT AUTHORS NO FURNITURE. Each unit is planned ONCE per building through
  //  world/roombuild.js (`bedroom`: headboard to a wall, a wardrobe, a little
  //  desk, real propuse cushions, a flood-fill that DROPS anything you could not
  //  walk to) and that ONE plan is replayed at every unit on every storey — which
  //  is both 1 planner call instead of ~100 and, exactly, the monotony doctrine:
  //  the flats are identical because they were built identical. The only thing
  //  drawn here is the KITCHEN RUN, because a kitchenette is joinery, not
  //  furniture, and roombuild has no verb for it.
  // ========================================================================
  // MESH BUDGET, the same law the desk farm and the rack floor already carry: a
  // flat costs ~20 boxes, and BOTH the flat count and the storeys grow with the
  // plate. FLAT_CAP bounds the FLOOR (a wider plate gets wider flats, not more
  // of them — which is also true of a real building: downtown flats are bigger),
  // and the per-flat piece cap (solved below off the bay's own area) takes the
  // top-priority pieces of the plan, which is the owner's brief read literally:
  // "EACH WITH A BED THATS IT".
  const UNIT_MIN = 3.0, CORR_W = 1.7, UNIT_CAP = 8;
  const FLAT_CAP = 12;
  /* A BLOCK OF FLATS IS PLANNED AS ONE BUILDING (city/res_plan.js): a hall
     from the street door to the lift, a cross hall to the stair door, flats
     both sides with their windows on an outside wall, and on the ground
     floor a lobby with the laundry and the manager's office either side.
     This raises that plan's walls and front doors and stands each flat's
     bed; the fit-out (city/fitout_plans.js) finishes it when you walk in.
     A plate too small for a hall and a core keeps the single rank below. */
  function progResidential(r, h, opts) {
    const st = Math.max(1, (h.b.storeys | 0) || 1);
    const k = floorIndexOf(r, h);
    if (h.floorK == null) h.floorK = k;
    let plan = null;
    if (CFG.INTERIOR_COHERENCE_V1 !== false && CBZ.resPlan && typeof CBZ.fitoutUnitPlan === "function") {
      try {
        // (the storey's budget rides the tower: 12 flats a floor on a walk-up, 8 on the 52-storey flagship)
        plan = CBZ.resPlan(h.b, k, { cap: Math.max(8, Math.min(FLAT_CAP, Math.round(140 / st))), home: (opts && opts.home) || null });
      } catch (e) { plan = null; if (window.console) console.warn("[flats] plan failed", e); }
    }
    if (!plan) {
      // On ground floor (k === 0) of a multi-storey residential block too small
      // for resPlan, NEVER dump the front door straight into a sideways rank
      // of apartments or a single flat: give it a real residential lobby!
      if (k === 0 && st >= 2 && CBZ.resPlan) {
        const lob = progLobby(r, h, Object.assign({}, opts || {}, { flavor: "residential" }));
        if (lob) { lob.fitKind = "lobby"; return lob; }
      }
      const rk = progResidentialRank(r, h, opts);
      if (rk) return rk;
      if (k === 0 && st >= 2) {
        const lob = progLobby(r, h, Object.assign({}, opts || {}, { flavor: "residential" }));
        if (lob) { lob.fitKind = "lobby"; return lob; }
      }
      return null;
    }
    shell(h, r, true);
    const y = r.y, wallH = wallHeight(h, y);
    const anchors = [], beds = [], fitUnits = [], rooms = [];
    const addr = "apt:" + Math.round(h.ox) + "_" + Math.round(h.oz) + ":" + k;
    const seed = (Math.round(h.ox) * 401) ^ (Math.round(h.oz) * 733);
    if (k === 0) {
      h.b.unitRects0 = [];
      if (plan.lobby) h.b.lobbyRect0 = { x0: plan.lobby.x0, x1: plan.lobby.x1, z0: plan.lobby.z0, z1: plan.lobby.z1 };
    }
    // ---- the hall's strip light, the read from the street ------------------
    {
      const a = plan.spine.a, e = plan.spine.b, ax = Math.abs(e.x - a.x) > Math.abs(e.z - a.z);
      const len = Math.min(14, Math.hypot(e.x - a.x, e.z - a.z) - 1.0);
      if (len > 1) ceilingStrip(h.b.lbox((a.x + e.x) / 2, y + ceilOff(h, y), (a.z + e.z) / 2, ax ? len : 0.3, 0.01, ax ? 0.3 : len, P.light,
        { emissive: P.light, ei: 0.26, cast: false }));
    }
    // ---- the partitions, with a doorway where a unit's door is -------------
    const GAPW = 1.12;
    for (let i = 0; i < plan.walls.length; i++) {
      const W = plan.walls[i], ax = W.axis === "x";
      const gaps = [];
      for (let u = 0; u < plan.units.length; u++) {
        const w = plan.units[u].wall;
        if (w.axis === W.axis && Math.abs(w.at - W.at) < 0.03 && w.c > W.a && w.c < W.b) gaps.push(w.c);
      }
      gaps.sort(function (p, q) { return p - q; });
      const seg = function (s0, s1) {
        if (s1 - s0 < 0.05) return;
        if (ax) h.b.lbox((s0 + s1) / 2, y + wallH / 2, W.at, s1 - s0, wallH, PWT, P.wall, WALLSEE);
        else h.b.lbox(W.at, y + wallH / 2, (s0 + s1) / 2, PWT, wallH, s1 - s0, P.wall, WALLSEE);
        WALL_TALLY.solid++;
      };
      // (each run reaches half a wall past its end, so two walls meeting at a corner close it)
      let cur = W.a - PWT / 2;
      for (let g = 0; g < gaps.length; g++) {
        seg(cur, gaps[g] - GAPW / 2);
        if (ax) h.b.lbox(gaps[g], y + wallH - 0.18, W.at, GAPW, 0.36, PWT, P.wall, WALLOPT);     // the lintel
        else h.b.lbox(W.at, y + wallH - 0.18, gaps[g], PWT, 0.36, GAPW, P.wall, WALLOPT);
        cur = gaps[g] + GAPW / 2;
      }
      seg(cur, W.b + PWT / 2);
    }
    // ---- every unit: its front door, and for a flat its bed -----------------
    let live = 0, homeUnit = null, letter = 0;
    for (let u = 0; u < plan.units.length; u++) {
      const pu = plan.units[u], w = pu.wall;
      const base = { floor: k, y: y, x0: pu.x0, x1: pu.x1, z0: pu.z0, z1: pu.z1, door: pu.door,
        inX: pu.inX, inZ: pu.inZ, alongX: pu.alongX, partyLo: pu.partyLo, partyHi: pu.partyHi };
      if (k === 0) h.b.unitRects0.push({ x0: pu.x0, x1: pu.x1, z0: pu.z0, z1: pu.z1 });
      if (pu.kind === "laundry" || pu.kind === "office") {
        // a room of the building's own: anybody may open its door
        const ax = w.axis === "x";
        const lx = ax ? w.c : w.at, lz = ax ? w.at : w.c;
        const overH = wallH - 0.36 - DOOR_H;
        if (overH > 0.06) h.b.lbox(lx, y + DOOR_H + overH / 2, lz, ax ? GAPW : PWT, overH, ax ? PWT : GAPW, P.wall, WALLOPT);
        const inSide = (ax ? pu.inZ : pu.inX) || 1;
        try { freeDoor(h, y, lx, lz, ax, GAPW, DOOR_H, P.door, -1, inSide, pu.kind === "laundry" ? "Laundry" : "Manager", "r" + k); } catch (e) {}
        rooms.push(Object.assign(base, { kind: pu.kind }));
        continue;
      }
      const n = letter++;
      // (a lodge's guest floor: rooms to let, not flats; city/biome_snow.js)
      const label = (h.b.hotelRooms ? "Room " : "Unit ") + (k + 1) + String.fromCharCode(65 + (n % 26));
      const id = addr + ":" + n;
      const inSide = (w.axis === "x" ? pu.inZ : pu.inX) || 1;
      const dr = unitDoor(h, y, w.axis, w.at, w.c, GAPW, wallH, id, label, inSide);
      live++;
      const U = Object.assign(base, { id: id, label: label, n: n });
      if (pu.kind === "home") {
        // the listed home's own flat: city/house_plan.js gives it a floor plan
        U.home = true; U.bays = pu.bays || 1;
        if (dr) dr.isHomeUnit = true;
        homeUnit = U;
        fitUnits.push(U);
        continue;
      }
      if (h.b.hotelRooms) U.hotel = true;
      const fp = CBZ.fitoutUnitPlan(U, seed ^ (n * 131));
      U.plan = fp;
      if (fp && fp.bed && CBZ.furnish && CBZ.furnish.bed) {
        let rb = null;
        try {
          rb = CBZ.furnish.bed(fp.bed.x, y, fp.bed.z, fp.bed.yaw,
            { box: boxOf(h), ox: h.ox, oz: h.oz, two: pairIn(h, U, fp), len: fp.bed.len, wide: fp.bed.wide, tone: fp.bed.tone || null });
        } catch (e) { rb = null; }
        if (rb && rb.beds) for (let q = 0; q < rb.beds.length; q++) beds.push(rb.beds[q]);
        if (rb && rb.beds && rb.beds[0]) { U.bedRec = rb.beds[0]; U.bedRecs = rb.beds.slice(); }
      }
      if (fp && fp.kitchen) lootReg(h.ox + fp.kitchen.x, y, h.oz + fp.kitchen.z, "kitchen");
      fitUnits.push(U);
    }
    RES_TALLY.floors++; RES_TALLY.units += live; RES_TALLY.beds += beds.length;
    const fit = { units: fitUnits, rooms: rooms, lobby: plan.lobby || null,
      plan: { halls: plan.halls, lobby: plan.lobby, landing: plan.landing, liftEnd: plan.liftEnd, stair: plan.stair, walls: plan.walls } };
    if (homeUnit) fit.ceilH = 2.62;
    return { anchors: anchors, beds: beds, units: live, home: homeUnit, fit: fit };
  }
  // ONE RANK DOWN THE LONG AXIS: the plan for a plate without resPlan
  const PAL_LIGHT = P.light;      // (in the rank below P is a point: its hall's light had no colour at all)
  // two people live there: their bed is one for two (city/furniture.js opts.two)
  function pairIn(h, U, plan) { const RS = CBZ.residents; return !!(RS && plan && !U.hotel && !U.home && RS.unit(h.ox || 0, h.oz || 0, U).n > 1); }
  function progResidentialRank(r, h, opts) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    const alongX = w >= d;                        // corridor runs down the LONG axis
    const runLo = alongX ? r.x0 : r.z0, runHi = alongX ? r.x1 : r.z1;
    const crossLo = alongX ? r.z0 : r.x0, crossHi = alongX ? r.z1 : r.x1;
    const runLen = runHi - runLo, cross = crossHi - crossLo;
    // two ranks of flats only when the plate can face them off across a hall
    const twoSided = cross >= CORR_W + 2 * 2.9;
    const unitD = twoSided ? (cross - CORR_W) / 2 : (cross - CORR_W);
    // how many flats the RUN can hold at the real minimum bay width…
    const room = Math.min(UNIT_CAP, Math.floor(runLen / UNIT_MIN));
    // DECLINE rather than half-build: a plate that cannot hold two flats IS one
    // flat (or a residential lobby on storey 0). Nothing has been drawn yet.
    if (unitD < 2.7 || room < 2) return null;
    const ranks = twoSided ? 2 : 1;
    const target = Math.max(3.4, Math.min(6.2, unitD * 0.5));
    const st = Math.max(1, (h.b.storeys | 0) || 1);
    const flatCap = Math.max(5, Math.min(FLAT_CAP, Math.round(140 / st)));
    const units = Math.max(2, Math.min(room, Math.ceil(flatCap / ranks),
      Math.max(1, Math.round(runLen / target))));
    const UW = runLen / units;

    const y = r.y, wallH = wallHeight(h, y);
    const cMid = (crossLo + crossHi) / 2;
    const cLo = cMid - CORR_W / 2, cHi = cMid + CORR_W / 2;
    // ---- one frame, four rotations (progMeeting's alongX trick) -------------
    const P = function (run, cr) { return alongX ? { x: run, z: cr } : { x: cr, z: run }; };
    // WHICH storey this is, so a flat can be called Unit 3B out loud.
    const floorK = floorIndexOf(r, h);
    if (h.floorK == null) h.floorK = floorK;
    const clearAt = function (x, z, pad) { return h.clear(x, z, pad, floorK); };
    const addr = "apt:" + Math.round(h.ox) + "_" + Math.round(h.oz) + ":" + floorK;
    const sides = twoSided ? [-1, 1] : [-1];
    // the shell's inner faces: a unit runs to the real wall at the facade and
    // at the ends of the rank, never stopping 0.4 m short of it.
    const SH = CBZ.interiorShellRect(h.b) || { x0: r.x0 - 0.4, x1: r.x1 + 0.4, z0: r.z0 - 0.4, z1: r.z1 + 0.4 };
    const shLo = alongX ? SH.x0 : SH.z0, shHi = alongX ? SH.x1 : SH.z1;
    const shCLo = alongX ? SH.z0 : SH.x0, shCHi = alongX ? SH.z1 : SH.x1;
    const runFaceLo = Math.max(shLo, runLo - 0.42), runFaceHi = Math.min(shHi, runHi + 0.42);
    const faceLo = Math.max(shCLo, crossLo - 0.42), faceHi = Math.min(shCHi, crossHi + 0.42);

    // ---- STOREY-0 PUBLIC FOYER BAY GRID -------------------------------------
    // On storey 0 with a known street door:
    //  · Long-face door: shift the bay grid so one bay is centred on the door's
    //    run coordinate (at least ±1.8 m wide), and force that door-rank bay
    //    (and any bay overlapping door ± 1.8 m) to be dropped regardless of lineOk.
    //  · Short-face door: drop the first bay on both sides at the door end.
    const din = (opts && opts.door && opts.door.nx != null) ? opts.door : (h.b && h.b.localDoor) || null;
    const bayA = [], bayB = [];
    let isLongDoor = false, isShortDoor = false, doorSide = 0, doorRun = 0, doorInRun = 0, centerIdx = -1;
    if (floorK === 0 && din && din.nx != null) {
      doorRun = alongX ? din.x : din.z;
      doorInRun = alongX ? din.nx : din.nz;
      const doorInCross = alongX ? din.nz : din.nx;
      isLongDoor = Math.abs(doorInCross) > 0.5;
      isShortDoor = !isLongDoor && Math.abs(doorInRun) > 0.5;
      if (isLongDoor) {
        doorSide = doorInCross > 0 ? -1 : 1;
        const fHalf = Math.max(UW / 2, 1.8);
        let cA = Math.max(runLo, doorRun - fHalf);
        let cB = Math.min(runHi, doorRun + fHalf);
        const leftBays = [], rightBays = [];
        const lLen = cA - runLo, rLen = runHi - cB;
        if (lLen >= UNIT_MIN) {
          const nL = Math.max(1, Math.min(Math.floor(lLen / UNIT_MIN), Math.round(lLen / UW)));
          const lw = lLen / nL;
          for (let i = 0; i < nL; i++) leftBays.push([runLo + i * lw, runLo + (i + 1) * lw]);
        } else {
          cA = runLo;
        }
        if (rLen >= UNIT_MIN) {
          const nR = Math.max(1, Math.min(Math.floor(rLen / UNIT_MIN), Math.round(rLen / UW)));
          const rw = rLen / nR;
          for (let i = 0; i < nR; i++) rightBays.push([cB + i * rw, cB + (i + 1) * rw]);
        } else {
          cB = runHi;
        }
        for (let i = 0; i < leftBays.length; i++) { bayA.push(leftBays[i][0]); bayB.push(leftBays[i][1]); }
        centerIdx = bayA.length;
        bayA.push(cA); bayB.push(cB);
        for (let i = 0; i < rightBays.length; i++) { bayA.push(rightBays[i][0]); bayB.push(rightBays[i][1]); }
      }
    }
    if (!bayA.length) {
      for (let u = 0; u < units; u++) { bayA.push(runLo + u * UW); bayB.push(runLo + (u + 1) * UW); }
    }
    const nBays = bayA.length;
    const forcedDrop = { "-1": [], "1": [] };
    if (floorK === 0 && isLongDoor) {
      const dk = doorSide < 0 ? "-1" : "1";
      for (let u = 0; u < nBays; u++) {
        if (u === centerIdx || (bayA[u] < doorRun + 1.8 - 0.01 && bayB[u] > doorRun - 1.8 + 0.01)) {
          forcedDrop[dk][u] = true;
        }
      }
    } else if (floorK === 0 && isShortDoor) {
      const dropIdx = doorInRun > 0 ? 0 : (nBays - 1);
      for (let s = 0; s < sides.length; s++) forcedDrop[sides[s] < 0 ? "-1" : "1"][dropIdx] = true;
    }

    // ---- RESERVED SHAFT / STAIR-CORE / KEEP-RECT EXCLUSION (ALL FLOORS) -----
    const reserved = reservedRectsOf(h.b, floorK);
    const unitRectFor = function (side, u0, u1) {
      const c0 = side < 0 ? faceLo : cHi + PWT / 2;
      const c1 = side < 0 ? cLo - PWT / 2 : faceHi;
      const r0 = u0 === 0 ? runFaceLo : bayA[u0] + PWT / 2;
      const r1 = u1 === nBays - 1 ? runFaceHi : bayB[u1] - PWT / 2;
      const lo = P(r0, c0), hi = P(r1, c1);
      return { x0: Math.min(lo.x, hi.x), x1: Math.max(lo.x, hi.x), z0: Math.min(lo.z, hi.z), z1: Math.max(lo.z, hi.z) };
    };
    const lineOk = { "-1": [], "1": [] };
    for (let s = 0; s < sides.length; s++) {
      const side = sides[s], key = side < 0 ? "-1" : "1";
      const c0 = side < 0 ? crossLo + 0.5 : cHi + 0.3, c1 = side < 0 ? cLo - 0.3 : crossHi - 0.5;
      for (let k = 1; k < nBays; k++) {
        const at = bayA[k];
        let ok = true;
        for (let c = c0; c <= c1 + 1e-6 && ok; c += 0.5) {
          const q = P(at, c);
          if (!clearAt(q.x, q.z, 0.1) || hitsReservedPt(q.x, q.z, reserved, 0.1)) ok = false;
        }
        lineOk[key][k] = ok;
      }
    }

    // ---- PRE-PASS: decide which bays are kept BEFORE drawing anything -------
    const unitPlanner = CFG.INTERIOR_COHERENCE_V1 !== false && typeof CBZ.fitoutUnitPlan === "function";
    const wantHome = unitPlanner && opts && opts.home ? Math.max(1, Math.min(nBays, (opts.home.bays | 0) || 1)) : 0;
    let homeSide = 0, homeU0 = -1, homeN = 0, homeUnit = null;
    if (wantHome) {
      const can = function (side, run) { const dp = P(run, side < 0 ? cLo : cHi); return inRect(r, dp.x, dp.z, 0.2) && clearAt(dp.x, dp.z, 0.95); };
      for (let n = wantHome; n >= 1 && !homeN; n--)
        for (let s = 0; s < sides.length && !homeN; s++) {
          const sd = sides[s], key = sd < 0 ? "-1" : "1";
          for (let u0 = 0; u0 + n <= nBays && !homeN; u0++) {
            const hMid = (bayA[u0] + bayB[u0 + n - 1]) / 2;
            let ok = can(sd, hMid) &&
              (u0 === 0 || lineOk[key][u0]) &&
              (u0 + n === nBays || lineOk[key][u0 + n]) &&
              !hitsReservedRect(unitRectFor(sd, u0, u0 + n - 1), reserved, 0.3);
            for (let q = 0; q < n && ok; q++) {
              if (forcedDrop[key][u0 + q] || !can(sd, (bayA[u0 + q] + bayB[u0 + q]) / 2)) ok = false;
            }
            if (ok) { homeSide = sd; homeU0 = u0; homeN = n; }
          }
        }
    }
    const willKeep = { "-1": [], "1": [] };
    let plannedLive = 0;
    for (let u = 0; u < nBays; u++) {
      const mid = (bayA[u] + bayB[u]) / 2;
      for (let s = 0; s < sides.length; s++) {
        const side = sides[s], key = side < 0 ? "-1" : "1";
        if (homeN && side === homeSide && u >= homeU0 && u < homeU0 + homeN) {
          willKeep[key][u] = true;
          if (u === homeU0) plannedLive++;
          continue;
        }
        const crossAt = side < 0 ? cLo : cHi;
        const dp = P(mid, crossAt);
        const uRect = unitRectFor(side, u, u);
        if (forcedDrop[key][u] || !inRect(r, dp.x, dp.z, 0.2) || !clearAt(dp.x, dp.z, 0.95) ||      // (0.95: the hall a body needs before the door; at 0.8 two doors opened on 0.73 m between wall and stair)
            hitsReservedRect(uRect, reserved, 0.3) ||
            (u > 0 && !lineOk[key][u]) || (u < nBays - 1 && !lineOk[key][u + 1])) {
          willKeep[key][u] = false;
        } else {
          willKeep[key][u] = true;
          plannedLive++;
        }
      }
    }
    if (!plannedLive) return null;
    /* THE END OF THE RANK BESIDE THE STAIR. A bay with no way to its own door (the stair core stands
       where the hall would be) was left out, and the wall of the flat next to it closed it off: 20 m2 of
       a corner shop's upper floor that nobody could enter. It is the next flat's: its end room. */
    const ext = { "-1": {}, "1": {} };
    if (unitPlanner) for (let s = 0; s < sides.length; s++) {
      const side = sides[s], key = side < 0 ? "-1" : "1";
      for (const end of [0, nBays - 1]) {
        const dir = end ? -1 : 1;
        let k = end;
        while (k >= 0 && k < nBays && !willKeep[key][k] && !forcedDrop[key][k]) k += dir;
        if (k === end || k < 0 || k >= nBays || !willKeep[key][k] || (homeN && side === homeSide && k >= homeU0 && k < homeU0 + homeN)) continue;
        const u0 = Math.min(k, end), u1 = Math.max(k, end);
        if (ext[key][k] || hitsReservedRect(unitRectFor(side, u0, u1), reserved, 0.02)) continue;
        ext[key][k] = [u0, u1];
      }
    }

    shell(h, r, true);      // (the corridor hangs its own strip light, below)
    const anchors = [], beds = [];
    // a wall RUNNING along the corridor at a fixed cross coordinate
    const wallRun = function (crossAt, a, b2, gap, gapW) {
      if (alongX) wallX(h, y, crossAt, a, b2, gap, gapW, wallH);
      else wallZ(h, y, crossAt, a, b2, gap, gapW, wallH);
    };
    // a party wall ACROSS the corridor at a fixed run coordinate (never gapped)
    const wallCross = function (runAt, a, b2) {
      if (alongX) wallZ(h, y, runAt, a, b2, b2 + 1e6, 1.8, wallH);
      else wallX(h, y, runAt, a, b2, b2 + 1e6, 1.8, wallH);
    };
    const seed = (Math.round(h.ox) * 401) ^ (Math.round(h.oz) * 733);
    const fitUnits = [];
    const kept = { "-1": [], "1": [] };
    if (floorK === 0) h.b.unitRects0 = [];
    let live = 0;

    for (let u = 0; u < nBays; u++) {
      const a = bayA[u], b2 = bayB[u];
      const mid = (a + b2) / 2;
      const ra = u === 0 ? runFaceLo : a, rb = u === nBays - 1 ? runFaceHi : b2;
      for (let s = 0; s < sides.length; s++) {
        const side = sides[s], key = side < 0 ? "-1" : "1";
        if (!willKeep[key][u]) { kept[key][u] = false; continue; }
        const crossAt = side < 0 ? cLo : cHi;
        kept[key][u] = true;
        if (homeN && side === homeSide && u >= homeU0 && u < homeU0 + homeN) {
          if (u !== homeU0) continue;                                // the run was built with its first bay
          live++;
          const hb = bayB[homeU0 + homeN - 1], hMid = (a + hb) / 2;
          const hrb = homeU0 + homeN === nBays ? runFaceHi : hb;
          wallRun(crossAt, ra, hrb, hMid, 1.12);
          const hn = u * sides.length + s;
          const hLabel = "Unit " + (floorK + 1) + String.fromCharCode(65 + (hn % 26));
          const hdr = unitDoor(h, y, alongX ? "x" : "z", crossAt, hMid, 1.12, wallH, addr + ":" + hn, hLabel, side);
          if (hdr) hdr.isHomeUnit = true;
          if (u > 0) { if (side < 0) wallCross(a, faceLo, cLo); else wallCross(a, cHi, faceHi); }
          const cIn = side < 0 ? -1 : 1;
          const hRect = unitRectFor(side, homeU0, homeU0 + homeN - 1);
          homeUnit = {
            id: addr + ":" + hn, label: hLabel, n: hn, floor: floorK, y: y, home: true, bays: homeN,
            x0: hRect.x0, x1: hRect.x1, z0: hRect.z0, z1: hRect.z1,
            door: P(hMid, crossAt + cIn * PWT / 2),
            inX: alongX ? 0 : cIn, inZ: alongX ? cIn : 0,
            alongX: alongX, partyLo: u > 0, partyHi: homeU0 + homeN < nBays,
          };
          if (floorK === 0) h.b.unitRects0.push({ x0: hRect.x0, x1: hRect.x1, z0: hRect.z0, z1: hRect.z1 });
          fitUnits.push(homeUnit);
          for (let q = 1; q < homeN; q++) kept[key][u + q] = true;
          continue;
        }
        live++;
        const E = ext[key][u];
        wallRun(crossAt, unitPlanner ? ra : a, unitPlanner ? rb : b2, mid, 1.12);   // the corridor wall...
        if (E) {      // ...and on past the bay it takes over, but for where the core's own wall stands
          let f = E[0] < u ? runFaceLo : b2, t = E[0] < u ? a : runFaceHi;
          for (const q of reserved) {
            const q0 = alongX ? q.x0 : q.z0, q1 = alongX ? q.x1 : q.z1, c0 = alongX ? q.z0 : q.x0, c1 = alongX ? q.z1 : q.x1;
            if (c1 < crossAt - 0.35 || c0 > crossAt + 0.35 || q1 < f || q0 > t || (h.b.keepRects && h.b.keepRects.indexOf(q) >= 0)) continue;
            if (E[0] < u) f = Math.max(f, Math.min(t, q1)); else t = Math.min(t, Math.max(f, q0));
          }
          if (t - f > 0.05) wallRun(crossAt, f, t, t + 1e6, 1.12);
        }
        const n = u * sides.length + s;
        const label = "Unit " + (floorK + 1) + String.fromCharCode(65 + (n % 26));
        unitDoor(h, y, alongX ? "x" : "z", crossAt, mid, 1.12, wallH,
          addr + ":" + n, label, side);
        // PARTY WALL at this flat's low end (also closes the foyer's high flank).
        if (u > 0 && !(E && E[0] < u)) {
          if (side < 0) wallCross(a, unitPlanner ? faceLo : crossLo, cLo);
          else wallCross(a, cHi, unitPlanner ? faceHi : crossHi);
        }
        const uRect = E ? unitRectFor(side, E[0], E[1]) : unitRectFor(side, u, u);
        if (floorK === 0) h.b.unitRects0.push({ x0: uRect.x0, x1: uRect.x1, z0: uRect.z0, z1: uRect.z1 });
        if (unitPlanner) {
          const cIn = side < 0 ? -1 : 1;                    // cross direction into the flat
          const U = {
            id: addr + ":" + n, label: label, n: n, floor: floorK, y: y,
            x0: uRect.x0, x1: uRect.x1, z0: uRect.z0, z1: uRect.z1,
            door: P(mid, crossAt + cIn * PWT / 2),
            inX: alongX ? 0 : cIn, inZ: alongX ? cIn : 0,
            alongX: alongX, partyLo: u > 0 && !(E && E[0] < u), partyHi: u < nBays - 1 && !(E && E[1] > u),
          };
          const plan = CBZ.fitoutUnitPlan(U, seed ^ (n * 131));
          U.plan = plan;
          if (plan && plan.bed && CBZ.furnish && CBZ.furnish.bed) {
            let rb2 = null;
            try {
              rb2 = CBZ.furnish.bed(plan.bed.x, y, plan.bed.z, plan.bed.yaw,
                { box: boxOf(h), ox: h.ox, oz: h.oz, two: pairIn(h, U, plan), len: plan.bed.len, wide: plan.bed.wide, tone: plan.bed.tone || null });
            } catch (e) { rb2 = null; }
            if (rb2 && rb2.beds) for (let q = 0; q < rb2.beds.length; q++) beds.push(rb2.beds[q]);
            if (rb2 && rb2.beds && rb2.beds[0]) { U.bedRec = rb2.beds[0]; U.bedRecs = rb2.beds.slice(); }
          }
          if (plan && plan.kitchen) lootReg(h.ox + plan.kitchen.x, y, h.oz + plan.kitchen.z, "kitchen");
          fitUnits.push(U);
          continue;
        }
        // KITCHEN RUN against the corridor wall, beside the door (fallback path).
        const bayW = b2 - a;
        const kLen = Math.min(bayW / 2 - 0.75, 1.6);
        const kOff = 0.62 + kLen / 2;
        const kIn = side < 0 ? -0.42 : 0.42;
        const kp = P(mid - kOff, crossAt + kIn);
        if (kLen >= 0.7 && inRect(r, kp.x, kp.z, 0.3) && clearAt(kp.x, kp.z, 0.5)) {
          h.b.lbox(kp.x, y + 0.45, kp.z, alongX ? kLen : 0.62, 0.9, alongX ? 0.62 : kLen, P_KIT.body, { cast: false });
          h.b.lbox(kp.x, y + 0.93, kp.z, alongX ? kLen + 0.06 : 0.68, 0.06, alongX ? 0.68 : kLen + 0.06, P_KIT.top, { cast: false });
          lootReg(h.ox + kp.x, y, h.oz + kp.z, "kitchen");
        }
      }
    }
    // close the high end of every flat that has no built neighbour past it
    // (this also cleanly closes the foyer's low flank with a solid collider wall)
    for (let s = 0; s < sides.length; s++) {
      const side = sides[s], key = side < 0 ? "-1" : "1";
      for (let u = 0; u < nBays - 1; u++) {
        if (!kept[key][u] || kept[key][u + 1] || (ext[key][u] && ext[key][u][1] > u)) continue;
        const b2 = bayB[u];
        if (side < 0) wallCross(b2, unitPlanner ? faceLo : crossLo, cLo);
        else wallCross(b2, cHi, unitPlanner ? faceHi : crossHi);
      }
    }
    if (!live) return null;

    // ---- STOREY-0 FOYER RECT + EAGER DRESSING --------------------------------
    let foyerRect = null, foyerDress = null;
    if (floorK === 0 && din && din.nx != null) {
      if (isLongDoor) {
        const dk = doorSide < 0 ? "-1" : "1";
        if (sides.indexOf(doorSide) >= 0 && centerIdx >= 0) {
          let dLo = centerIdx, dHi = centerIdx;
          while (dLo > 0 && !kept[dk][dLo - 1]) dLo--;
          while (dHi < nBays - 1 && !kept[dk][dHi + 1]) dHi++;
          const fr0 = dLo === 0 ? runFaceLo : bayA[dLo] + PWT / 2;
          const fr1 = dHi === nBays - 1 ? runFaceHi : bayB[dHi] - PWT / 2;
          const fc0 = doorSide < 0 ? faceLo : cHi - PWT / 2;
          const fc1 = doorSide < 0 ? cLo + PWT / 2 : faceHi;
          const flo = P(fr0, fc0), fhi = P(fr1, fc1);
          foyerRect = { x0: Math.min(flo.x, fhi.x), x1: Math.max(flo.x, fhi.x), z0: Math.min(flo.z, fhi.z), z1: Math.max(flo.z, fhi.z) };
        } else {
          // single-sided rank on opposite side: the door side is open along the full run
          const fc0 = doorSide < 0 ? faceLo : cHi - PWT / 2;
          const fc1 = doorSide < 0 ? cLo + PWT / 2 : faceHi;
          const flo = P(runFaceLo, fc0), fhi = P(runFaceHi, fc1);
          foyerRect = { x0: Math.min(flo.x, fhi.x), x1: Math.max(flo.x, fhi.x), z0: Math.min(flo.z, fhi.z), z1: Math.max(flo.z, fhi.z) };
        }
      } else if (isShortDoor) {
        const fr0 = doorInRun > 0 ? runFaceLo : bayA[nBays - 1] + PWT / 2;
        const fr1 = doorInRun > 0 ? bayB[0] - PWT / 2 : runFaceHi;
        const flo = P(fr0, faceLo), fhi = P(fr1, faceHi);
        foyerRect = { x0: Math.min(flo.x, fhi.x), x1: Math.max(flo.x, fhi.x), z0: Math.min(flo.z, fhi.z), z1: Math.max(flo.z, fhi.z) };
      }
      if (foyerRect) {
        h.b.lobbyRect0 = { x0: foyerRect.x0, x1: foyerRect.x1, z0: foyerRect.z0, z1: foyerRect.z1 };
        foyerDress = dressFoyerEager(h, foyerRect, din, y, { floorK: floorK });
      }
    }

    // the hall itself: one long strip light, which is the whole read from the
    // stairhead — a lit corridor with doors down it.
    ceilingStrip(h.b.lbox(cx(r), y + ceilOff(h, y), cz(r),
      alongX ? Math.min(runLen - 1.0, 14) : 0.3, 0.01,
      alongX ? 0.3 : Math.min(runLen - 1.0, 14), PAL_LIGHT,
      { emissive: PAL_LIGHT, ei: 0.26, cast: false }));
    RES_TALLY.floors++; RES_TALLY.units += live; RES_TALLY.beds += beds.length;
    const fit = {
      units: fitUnits,
      corridor: { alongX: alongX, runLo: runFaceLo, runHi: runFaceHi, cLo: cLo, cHi: cHi },
      lobby: foyerRect,
    };
    if (foyerRect) {
      fit.foyerEager = true;
      if (foyerDress && foyerDress.mail) fit.lobbyMail = foyerDress.mail;
    }
    // (the home's storey is under the roof: its ceiling hangs at a house's
    // height, clear of the wall head where the sun's shadow map lets go)
    if (homeUnit) fit.ceilH = 2.62;
    return { anchors: anchors, beds: beds, units: live, home: homeUnit, fit: fit };
  }
  const P_KIT = { body: 0x55606e, top: 0xc9ccd2 };   // existing kitchen buckets
  const RES_TALLY = { floors: 0, units: 0, beds: 0 };

  // ========================================================================
  //  (b) BREAKROOM — the ONE coherent kitchen in an office building.
  //
  //  OWNER: "ONE PACKED WITH DESKS LIKE WE HAVE, BUT RANDOM KITCHENS AND
  //  OFFICES."  A kitchen counter in the middle of a desk floor is nobody's
  //  plan; a break floor every fourth storey is how a real tower is stacked.
  //  So the kitchen does not disappear — it is CONFINED to a program that says
  //  what it is, and CBZ.interiorMix decides when a tower gets one.
  //
  //  It authors nothing either: roombuild.js's `breakroom` grammar is a counter
  //  on the far wall you queue at and one free-standing table you sit at, with
  //  the ring of chairs reserved. Degrade path is the kit's own two boxes.
  // ========================================================================
  function progBreakroom(r, h, opts) {
    shell(h, r);
    const A = approach(r, h, opts);
    const y = r.y;
    let planned = 0;
    if (CBZ.roomFurnish) {
      const dp = A.at(0, 0);
      let p = null;
      try {
        p = CBZ.roomFurnish({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: y }, "breakroom", {
          box: boxOf(h), ox: h.ox, oz: h.oz, clear: h.b.clearFloorPoint || null,
          door: { x: dp.x, z: dp.z }, inset: 0.1,
          seed: (Math.round(h.ox) * 401) ^ (Math.round(h.oz) * 733),
          tone: (opts && opts.tone) || "cool",
        });
      } catch (e) { p = null; }
      planned = (p && p.executed) | 0;
    }
    if (!planned) {
      // degrade path — a counter run and a table, from this kit's own buckets
      kitAt(r, h, A, "pantry", A.depth + 0.3, -0.6, "out", { len: Math.min(A.span - 1.6, 3.4), edge: -0.4 });
      kitAt(r, h, A, "messtable", A.depth * 0.45, 0, "in", { len: 1.8, free: 0.7 });
    }
    // a drinks machine in the corner, its back to the far wall and its front to
    // the room: the detail that says "this is the floor people come to". It
    // was a grey box with a lit card stuck on it; it is the real machine now
    // (city/office_kit.js: feet, framed lit door, buttons, card reader, the
    // delivery bay).
    const vendingD = A.depth - 0.48;
    const vendingLat = A.lat(A.span / 2 - 1.2, 1.0);
    const v = A.at(vendingD, vendingLat);
    if (inRect(r, v.x, v.z, 0.12) && h.clear(v.x, v.z, 0.5)) {
      if (CBZ.officeKit) CBZ.officeKit.vending(boxOf(h), v.x, y, v.z, -A.nx, -A.nz, { solid: true });
      else A.obox(v, 0.9, 0.9, 1.8, 0.7, P.steel, { pad: 0.5 });
    }
    return { anchors: [] };
  }

  // ========================================================================
  //  SECURITY CONTROL ROOM (`securityroom`) — dedicated multi-screen CCTV
  //  surveillance room in big towers, office slabs, and civic landmarks.
  //  Features a 6-screen (2x3) live multi-channel wall monitor bank, a dual-
  //  operator console desk with 3 live desktop monitors, 42U NVR server racks
  //  with status LEDs, and a security guard post.
  // ========================================================================
  // A CONTROL ROOM IS A ROOM, NOT A FLOOR. On a big plate (every bank,
  // casino, court, federal building and the Spire put one on floor 1 or 2,
  // and their plates are 23-28 m square) the program used to stand its
  // console and monitor wall at the far end of the WHOLE floor: one desk and
  // a TV wall in a 25 m hall with nothing else on it. A real one is a locked
  // room of a few metres off the security office. So on a big plate the
  // control room takes a walled band at the far end (a solid wall across with
  // one door, side walls when the plate is wider than the room) and the near
  // part of the floor is the security staff's office: their desks. The
  // control room itself is exactly the old program run on its own rect, so
  // the monitor wall, the console, the CCTV channels and cctvSite are
  // untouched.
  const SEC_ROOM_D = 7.2, SEC_ROOM_W = 11.0;
  // an office_kit piece at (d, l) of an approach frame, its front toward `to`:
  // "in" (deeper into the room), "out" (the way you came), "+" or "-" (across it)
  function kitAt(r, h, A, name, d, l, to, o) {
    const K = CBZ.officeKit, p = A.at(d, l), s = to === "out" || to === "-" ? -1 : 1, lat = to === "+" || to === "-";
    if (!K || !K[name] || !inRect(r, p.x, p.z, o && o.edge != null ? o.edge : 0.3) || (o && o.free && !h.clear(p.x, p.z, o.free))) return false;
    try { return !!K[name](boxOf(h), p.x, r.y + ((o && o.up) || 0), p.z, s * (lat ? A.tx : A.nx), s * (lat ? A.tz : A.nz), Object.assign({ solid: true }, o || {})); } catch (e) { return false; }
  }
  // the two screens of a watch console standing at (d, l), facing the wall ahead: live camera channels
  function consoleFeeds(h, A, y, d, l, chans) {
    if (!CBZ.cctvAddScreen) return;
    const w = Math.atan2(A.nx, A.nz), p = A.at(d, l);
    for (const e of [-1, 1]) {
      const a = w - e * 0.2, sx = -Math.sin(a), sz = -Math.cos(a), u = e * 0.34, v = 0.175;
      CBZ.cctvAddScreen(h.ox + p.x + Math.cos(w) * u + Math.sin(w) * v + sx * 0.02, y + 1.182, h.oz + p.z - Math.sin(w) * u + Math.cos(w) * v + sz * 0.02, sx, sz, { w: 0.59, h: 0.335, channel: chans[e > 0 ? 1 : 0], b: h.b });
    }
  }
  function progSecurityRoom(r, h, opts) {
    const A0 = approach(r, h, opts);
    const dep0 = A0.depth, span0 = A0.span;
    if (!(dep0 >= SEC_ROOM_D + 5.5 && span0 >= 8.0)) return securityControl(r, h, opts, false);
    shell(h, r, false, 0);
    const y = r.y, wallH = wallHeight(h, y);
    const SH = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
    // the walled band: depth [D0, far wall], lateral [-RW/2, RW/2] about the centreline
    const D0 = dep0 - SEC_ROOM_D;
    const RW = Math.min(span0, SEC_ROOM_W);
    const fullW = RW >= span0 - 1.0;
    const toRect = function (d0, d1, l0, l1) {
      const p = A0.at(d0, l0), q = A0.at(d1, l1);
      return { x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z), y: y };
    };
    // the far wall's real face, and the side walls' (the rect stops 0.4 short)
    const shellD = function () {
      const o = A0.at(0, 0);
      if (!SH) return dep0 + 0.4;
      return Math.abs(A0.nx ? (A0.nx > 0 ? SH.x1 - o.x : o.x - SH.x0) : (A0.nz > 0 ? SH.z1 - o.z : o.z - SH.z0));
    };
    const farD = shellD();
    const latEdge = function (sg) {          // the shell face on the +t (sg 1) / -t (sg -1) side
      if (!SH) return sg * (span0 / 2 + 0.4);
      const o = A0.at(0, 0), t = sg > 0 ? { x: A0.tx, z: A0.tz } : { x: -A0.tx, z: -A0.tz };
      const d = t.x ? (t.x > 0 ? SH.x1 - o.x : o.x - SH.x0) : (t.z > 0 ? SH.z1 - o.z : o.z - SH.z0);
      return sg * Math.abs(d);
    };
    const L0 = fullW ? latEdge(-1) : -RW / 2, L1 = fullW ? latEdge(1) : RW / 2;
    // THE WALLS (solid, real colliders): across at D0 with the door on the
    // centreline, and the two sides back to the far wall
    const wa = A0.at(D0, L0), wb = A0.at(D0, L1), wg = A0.at(D0, 0);
    if (A0.along) wallZ(h, y, wa.x, wa.z, wb.z, wg.z, 1.0, wallH);
    else wallX(h, y, wa.z, wa.x, wb.x, wg.x, 1.0, wallH);
    if (!fullW) for (const L of [L0, L1]) {
      const p = A0.at(D0, L), q = A0.at(farD, L);
      if (A0.along) wallX(h, y, p.z, p.x, q.x, 1e9, 1, wallH);
      else wallZ(h, y, p.x, p.z, q.z, 1e9, 1, wallH);
    }
    // the door leaf, standing open against the wall inside the room, and a
    // card reader beside the opening on the office side
    { const lf = A0.at(D0 + 0.5, 0.5 + 0.03);
      h.b.lbox(lf.x, y + 1.03, lf.z, A0.along ? 0.92 : 0.04, 2.04, A0.along ? 0.04 : 0.92, 0x4a5058, { cast: false });
      const cr = A0.at(D0 - PWT / 2 - 0.006, 0.75);      // (on the wall: its face was the wall's)
      h.b.lbox(cr.x, y + 1.2, cr.z, A0.along ? 0.02 : 0.08, 0.12, A0.along ? 0.08 : 0.02, 0x14181e, { cast: false });
      h.b.lbox(cr.x - A0.nx * 0.012, y + 1.24, cr.z - A0.nz * 0.012, A0.along ? 0.004 : 0.03, 0.012, A0.along ? 0.03 : 0.004, 0x39d98a, { cast: false, emissive: 0x39d98a, ei: 0.8 }); }
    // THE CONTROL ROOM: the old program on its own rect, arriving through that door
    const rc = toRect(D0 + 0.4, dep0, Math.max(-span0 / 2, L0 + 0.4), Math.min(span0 / 2, L1 - 0.4));
    const dIn = A0.at(D0, 0);
    const outC = securityControl(rc, h, { door: { x: dIn.x, z: dIn.z, nx: A0.nx, nz: A0.nz } }, true) || { anchors: [] };
    // THE SECURITY OFFICE: the staff's desks on the near part of the plate
    // the guards' desks: a dozen, in the half of the office by the control
    // room door (a security office is not a call centre), then their lockers
    // down one side wall and a briefing table by the way in
    const ro = toRect(Math.max(0, D0 - 9.0), D0 - 0.6, -span0 / 2 + 4.0, span0 / 2 - 4.0);
    let outD = null;
    if (ro.x1 - ro.x0 > 3 && ro.z1 - ro.z0 > 3) outD = progDeskFarm(ro, h, { noShell: true, cap: 12 });
    const FK = CBZ.furnish || null;
    if (FK && FK.locker) {
      const latL = span0 / 2 - 0.3, faceL = Math.atan2(-A0.tx, -A0.tz);
      for (let i = 0; i < 4; i++) {
        const lp = A0.at(D0 - 1.2 - i * 1.35, latL);
        if (inRect(r, lp.x, lp.z, -0.2) && h.clear(lp.x, lp.z, 0.35))
          FK.locker(lp.x, y, lp.z, faceL, { box: boxOf(h), ox: h.ox, oz: h.oz, n: 3 });
      }
    }
    if (FK && FK.table) {
      const tp = A0.at(Math.min(4.0, D0 * 0.35), -span0 / 2 + 2.6);
      if (inRect(r, tp.x, tp.z, 1.0) && h.clear(tp.x, tp.z, 1.2))
        FK.table(tp.x, y, tp.z, Math.atan2(A0.tx, A0.tz), { box: boxOf(h), ox: h.ox, oz: h.oz, len: 2.4, deep: 1.0, seats: 6, tone: "cool" });
    }
    const anchors = (outC.anchors || []).concat((outD && outD.anchors) || []);
    return { anchors: anchors };
  }
  function securityControl(r, h, opts, noShell) {
    if (!noShell) shell(h, r, true, 0);
    const A = approach(r, h, opts);
    const anchors = [];
    const y = r.y;
    const dep = A.depth, span = A.span;
    if (dep < 4.2 || span < 3.6) return progDeskFarm(r, h, noShell ? { noShell: true } : null);

    // Optional front vestibule partition when the floorplate is deep enough
    const hasPart = dep >= 8.2;
    const partD = 2.0;
    if (hasPart) {
      const dl = Math.max(-(span / 2 - 1.4), Math.min(span / 2 - 1.4, A.gapLat));
      A.divider(partD, dl, 2.0, wallHeight(h, y));
    }

    // ---- 1) THE 6-SCREEN (2x3) LIVE CCTV MONITOR WALL on the far wall ----
    const wallD = dep - 0.22;
    const cols = span >= 4.4 ? 3 : 2;
    const rows = 2;
    const availW = Math.min(span - 1.1, 4.6);
    const mw = Math.min(1.12, (availW - (cols - 1) * 0.14) / cols);
    const mh = Math.min(0.60, mw * 0.56);
    const pitchX = mw + 0.14;
    const pitchY = mh + 0.14;
    const bankW = cols * mw + (cols - 1) * 0.14;
    const row0Y = 1.24;                                  // lower monitor center
    const bankMidY = row0Y + pitchY * 0.5;
    const bankH = rows * mh + 0.28;

    // Equipment credenza under the monitor wall (solid base + top)
    const unit = kitAt(r, h, A, "mediaunit", wallD + 0.02, 0, "out", { len: Math.min(span - 0.4, bankW + 0.4), wood: 0x4b535c, edge: -0.4 });
    if (!unit) A.fitbox(A.at(wallD - 0.22, 0), 0.36, bankW + 0.45, 0.72, 0.54, P.steel, { solid: true });
    // NVR recorder boxes tucked on the credenza top with glowing status LEDs
    if (!unit) for (const sx of [-1, 1]) {
      const nl = sx * Math.min(bankW * 0.32, 1.1);
      A.fitbox(A.at(wallD - 0.22, nl), 0.81, 0.56, 0.10, 0.38, P.bezel);
      A.fitbox(A.at(wallD - 0.42, nl - 0.16), 0.82, 0.06, 0.025, 0.02, 0x39d98a, { emissive: 0x39d98a, ei: 0.75 });
      A.fitbox(A.at(wallD - 0.42, nl - 0.04), 0.82, 0.06, 0.025, 0.02, 0xe8a838, { emissive: 0xe8a838, ei: 0.65 });
    }
    // Wall backing frame + overhead status header rail
    A.fitbox(A.at(wallD, 0), bankMidY, bankW + 0.28, bankH + 0.16, 0.06, P.bezel);
    const hdrY = row0Y + pitchY + mh * 0.5 + 0.14;
    if (hdrY < h.fh - 0.22) {
      A.fitbox(A.at(wallD - 0.04, 0), hdrY, bankW + 0.24, 0.09, 0.06, P.steel);
      // Red/green/amber LIVE status pips along top rail
      for (let p = 0; p < cols; p++) {
        const pl = (p - (cols - 1) / 2) * pitchX;
        A.fitbox(A.at(wallD - 0.08, pl - 0.08), hdrY, 0.05, 0.035, 0.02, 0xd92e2e, { emissive: 0xd92e2e, ei: 0.85 });
        A.fitbox(A.at(wallD - 0.08, pl + 0.06), hdrY, 0.05, 0.035, 0.02, 0x39d98a, { emissive: 0x39d98a, ei: 0.75 });
      }
    }

    // The 6 (or 4) wall screens — each bound to its own live CCTV channel 0..5
    let chIdx = 0;
    for (let rw = 0; rw < rows; rw++) {
      const sy = row0Y + rw * pitchY;
      for (let cl = 0; cl < cols; cl++) {
        const sl = (cl - (cols - 1) / 2) * pitchX;
        A.fitbox(A.at(wallD - 0.05, sl), sy, mw, mh, 0.05, P.bezel);
        A.fitbox(A.at(wallD - 0.085, sl), sy, mw - 0.07, mh - 0.07, 0.014, P.glow, { emissive: P.glow, ei: 0.35, screen: ["cam1", "cam2", "cctv"][chIdx % 3] });
        if (CBZ.cctvAddScreen) {
          const sp = A.at(wallD - 0.095, sl);
          CBZ.cctvAddScreen(h.ox + sp.x, y + sy, h.oz + sp.z, -A.nx, -A.nz, {
            w: mw - 0.08, h: mh - 0.08, channel: chIdx, b: h.b,
          });
        }
        chIdx++;
      }
    }

    // ---- 2) DUAL-OPERATOR SURVEILLANCE CONSOLE facing the monitor wall ----
    const minDeskD = hasPart ? partD + 2.2 : 1.9;
    const deskD = Math.max(minDeskD, wallD - 2.55);
    if (wallD - deskD >= 1.55) {
      const nPl = Math.max(1, Math.min(2, Math.floor((span - 1.4) / 1.6))), dLen = nPl * 1.6;
      let put = 0;
      for (let i = 0; i < nPl; i++) if (kitAt(r, h, A, "console", deskD, (i - (nPl - 1) / 2) * 1.6, "in", { v: i * 2 + 1 })) { put++; consoleFeeds(h, A, y, deskD, (i - (nPl - 1) / 2) * 1.6, [i * 2, i * 2 + 1]); }
      if (put) {
        // Two operator chairs behind the console facing the monitor wall
        const nSeats = nPl;
        for (let i = 0; i < nSeats; i++) {
          const sl = nSeats === 2 ? (i === 0 ? -0.8 : 0.8) : 0;
          const cp = A.at(deskD - 0.92, sl);
          if (inRect(r, cp.x, cp.z, 0.45) && h.clear(cp.x, cp.z, 0.45)) {
            taskChair(h, cp.x, y, cp.z, A.nx, A.nz);
            anchors.push({
              x: h.ox + cp.x, y: y, z: h.oz + cp.z, face: A.faceOut, lx: cp.x, lz: cp.z,
              cushionH: 0.45, floorBelow: 0,
            });
          }
        }
      }
    }

    // ---- 3) 42U SERVER & NVR RECORDING RACKS flanking the monitor bank & side wall ----
    // Each rack is the real cabinet now (city/office_kit.js: plinth, posts,
    // panels, rails, and the servers in it with their drive caddies and
    // lights). It used to be one black box with four lit strips on its face.
    const KIT = CBZ.officeKit || null;
    if (span >= bankW + 1.9 && KIT) {
      for (const side of [-1, 1]) {
        const rp = A.at(wallD - 0.42, side * (bankW / 2 + 0.68));
        KIT.serverRack(boxOf(h), rp.x, y, rp.z, -A.nx, -A.nz, { d: 0.8, solid: true, seed: 0.21 + side * 0.13 });
      }
    } else if (span >= bankW + 1.9) {
      for (const side of [-1, 1]) {
        const rl = side * (bankW / 2 + 0.68);
        A.fitbox(A.at(wallD - 0.36, rl), 1.08, 0.72, 2.16, 0.78, P.bezel, { solid: true });
        A.fitbox(A.at(wallD - 0.76, rl), 1.82, 0.44, 0.045, 0.02, 0x39d98a, { emissive: 0x39d98a, ei: 0.85 });
        A.fitbox(A.at(wallD - 0.76, rl), 1.56, 0.38, 0.045, 0.02, 0x4ca6ff, { emissive: 0x4ca6ff, ei: 0.75 });
        A.fitbox(A.at(wallD - 0.76, rl), 1.30, 0.32, 0.045, 0.02, 0xe8a838, { emissive: 0xe8a838, ei: 0.75 });
        A.fitbox(A.at(wallD - 0.76, rl), 1.04, 0.40, 0.045, 0.02, 0x39d98a, { emissive: 0x39d98a, ei: 0.80 });
      }
    }
    if (span >= 5.6) {
      const rackLat = (span / 2) - 0.55;
      const nRacks = Math.min(3, Math.max(1, Math.floor((dep - (hasPart ? partD + 1.6 : 1.6)) / 1.35)));
      for (let i = 0; i < nRacks; i++) {
        const rd = wallD - 0.9 - i * 1.15;
        if (rd < (hasPart ? partD + 0.9 : 1.2)) break;
        const rp = A.at(rd, rackLat);
        if (KIT) {
          // its back to the side wall, its open front to the aisle
          if (inRect(r, rp.x, rp.z, 0.12) && h.clear(rp.x, rp.z, 0.35))
            KIT.serverRack(boxOf(h), rp.x, y, rp.z, -A.tx, -A.tz, { d: 0.82, solid: true, seed: 0.55 + i * 0.17 });
        } else if (A.obox(rp, 1.08, 0.76, 2.16, 0.84, P.bezel, { solid: true, pad: 0.35 })) {
          // Glowing drive-bay LED strips on the inward-facing front of each rack
          const lp = A.at(rd, rackLat - 0.40);
          A.fitbox(lp, 1.65, 0.02, 0.05, 0.42, 0x39d98a, { emissive: 0x39d98a, ei: 0.8 });
          A.fitbox(lp, 1.38, 0.02, 0.05, 0.34, 0x4ca6ff, { emissive: 0x4ca6ff, ei: 0.7 });
          A.fitbox(lp, 1.10, 0.02, 0.05, 0.28, 0xe8a838, { emissive: 0xe8a838, ei: 0.7 });
        }
      }
    }

    // ---- THIS ROOM WATCHES THIS BUILDING (city/cctv.js lays the building's
    // own cameras: its doors, its lobby, its back and sides) — and the room
    // itself is on camera, high on the monitor wall just past the racks,
    // looking back at the operators' chairs. (Not the room's corner: a control
    // room that takes a whole floor plate puts that corner 10 m away.)
    if (CBZ.cctvSite) {
      const cm = A.at(dep - 0.02, -Math.min(span / 2 - 0.45, bankW / 2 + 1.25));
      const ca = A.at(Math.max(1.0, deskD - 0.9), 0);
      CBZ.cctvSite(h.b, { room: {
        mount: { x: h.ox + cm.x, y: y + Math.min(h.fh - 0.45, 2.8), z: h.oz + cm.z },
        normal: { x: -A.nx, z: -A.nz },
        aim: { x: h.ox + ca.x, y: y + 0.9, z: h.oz + ca.z },
      } });
    }

    // ---- 4) Guard post watching the control room ----
    const gp = A.at(Math.max(1.2, deskD - 1.9), -(span / 2 - 1.2));
    if (inRect(r, gp.x, gp.z, 0.45) && h.clear(gp.x, gp.z, 0.45)) {
      anchors.push({
        x: h.ox + gp.x, y: y, z: h.oz + gp.z, face: A.faceOut, lx: gp.x, lz: gp.z,
        role: "guard", pose: "foldarms", floorBelow: 0,
      });
    }
    return { anchors: anchors };
  }

  // ========================================================================
  //  PER-FLOOR ROOM RECT — the resolver occupy.js and every future per-floor
  //  caller needs, and the one function this kit was missing. It reproduces
  //  buildings.js's own roomKit() usable band EXACTLY (facade thickness, the
  //  0.4m wall standoff, the -x stair strip when a shell has one) and lifts it
  //  onto floor k via the floorTops contract. One answer to "what is the room
  //  on floor 3", instead of four files each re-deriving it.
  //    CBZ.interiorFloorRoom(b, k) -> {x0,x1,z0,z1,y,floor,fh,w,d} | null
  //  Host-LOCAL rect, ready to hand straight to CBZ.interiorProgram.
  // ========================================================================
  CBZ.interiorFloorRoom = function (b, k) {
    if (!b || b.w == null || b.d == null) return null;
    const wt = b.wt != null ? b.wt : 0.4;
    const fh = b.FH != null ? b.FH : 3.2;
    const tops = Array.isArray(b.floorTops) && b.floorTops.length >= 2 ? b.floorTops : null;
    const nInterior = tops ? (tops.length - 1) : Math.max(1, b.storeys || 1);
    k = k | 0;
    if (k < 0 || k >= nInterior) return null;
    const x0 = b.hasStairs ? (-b.w / 2 + wt + (b.stairW || 0) + 0.4) : (-b.w / 2 + wt + 0.4);
    const x1 = b.w / 2 - wt - 0.4;
    const z0 = -b.d / 2 + wt + 0.4;
    const z1 = b.d / 2 - wt - 0.4;
    if (x1 - x0 < 1.4 || z1 - z0 < 1.4) return null;
    const y = tops ? tops[k] : (k <= 0 ? 0.14 : k * fh);
    // THE SHELL IS THE LAW, applied at the source: a rect handed out from here
    // is intersected with the building's own inside, so no program can be ASKED
    // to dress a band that leaves the facade. (For a plain rectangular shell the
    // band above is already 0.4 m inside it and this is a no-op — it is the
    // hosts with a stair strip, an odd wt or a hand-passed w/d that need it.)
    const room = CBZ.interiorClampRect(b, { x0: x0, x1: x1, z0: z0, z1: z1 });
    if (room.x1 - room.x0 < 1.4 || room.z1 - room.z0 < 1.4) return null;
    return { x0: room.x0, x1: room.x1, z0: room.z0, z1: room.z1,
             y: y, floor: k, fh: fh, w: room.x1 - room.x0, d: room.z1 - room.z0 };
  };
  CBZ.interiorFloorCount = function (b) {
    if (!b) return 0;
    const tops = Array.isArray(b.floorTops) && b.floorTops.length >= 2 ? b.floorTops : null;
    return tops ? (tops.length - 1) : Math.max(0, (b.storeys | 0));
  };

  /* ========================================================================
     INTERIOR_LOOT_V1 — THE INTERACTION VACUUM, CLOSED.

     OWNER: "interiors of buildings feel dumb and pointless right now."

     The diagnosis that matters is NOT furnishing — this file has had four
     furnishing passes and the rooms above are dense. The diagnosis is that
     until this block, every single piece of furniture drawn by every program
     in this kit had ZERO entries in the interaction registry. The whole
     indoor vocabulary of the game was: sit on a chair, sleep in a bed, read a
     wanted poster. You could not open a drawer, a locker, a crate or a safe
     anywhere inside any building in the city. A room you cannot touch is
     scenery no matter how well it is dressed, which is exactly the sentence
     the owner wrote.

     THE GRADIENT IS THE DESIGN (doctrine LAW 1, the gun-room grammar). A
     desk drawer is pocket change you can take in an empty afterhours office
     and nobody cares. The boss's safe is a real one (city/housesafe.js).
     Between those two ends sit the racks, the footlockers, the
     crates, the drinks cabinet and the weapons locker (the one container in
     the kit that can pay in a REAL gun, on a deliberately low hash gate).
     The reward ladder is the reason to climb the building.

     WITNESSES ARE THE OTHER HALF, and they are what makes the same desk two
     different verbs. Robbing it on an empty floor at night is free. Robbing
     it at noon with a clerk two desks away runs the EXACT decision the shop
     robbery already runs — CBZ.cityScare's freeze-or-bolt, cityPanicRaise's
     contagion field, and a heat charge through cityCrime. An armed staffer
     does not flinch: the building's own alarm (occupy.js's cityOccupyAlarm,
     the ped.guard + rage + state:"fight" trio) comes down on you instead.

     IT ADDS NO SYSTEM AND NO HUD. Money goes through CBZ.city.addCash and
     items through CBZ.cityEcon.add — the same two seams the street rummage
     and every shop use. Feedback is the existing city feed line (and the
     killfeed if it turns into a shooting). There is no toast, no meter, no
     objective. The safe's channel is a note at the start and a note at the
     end; the tension in between is the panic the noise is making.

     COST DISCIPLINE. A desk-farm floor is up to 96 stations and a tower has
     dozens of floors, so a citywide registry could be six figures of records
     and the 12 Hz interaction scan (interactions.js:539) must not walk it.
     Two bounds: registration is HASH-THINNED per kind (most desks are just
     desks), hard-capped at LOOT_CAP; and the query is a coordinate-bucketed
     grid, so `interiorLootAt` far from any interior costs four failed Map
     lookups and returns null. No record ever touches a mesh's userData —
     core/batch.js's merge is untouched, exactly like the seat registry.

     DETERMINISM. What is IN a container is a fact about the world: the class
     (dud / cash / item / gun) and the thinning are CBZ.hash01 of the world
     position, so the same city always has the same desks worth opening. The
     AMOUNT is a runtime roll (Math.random), which is the sanctioned split.
     ======================================================================== */
  // Off → nothing registers, every query returns null, and interact.js's zone
  // never surfaces a card. One-line revert of the whole layer.
  if (CFG.INTERIOR_LOOT_V1 == null) CFG.INTERIOR_LOOT_V1 = true;

  // WHAT EACH CONTAINER IS. `rate` is the deterministic share of drawn pieces
  // that are worth opening at all (a desk farm where all 96 drawers pay is a
  // faucet and a chore; one in three is a search). `dud`/`item` carve the class
  // band — everything above them is cash. `gun` is the weapons-locker-only
  // band and is deliberately tiny: a free rifle is the single most inflationary
  // thing this layer could hand out.
  const LOOT_KIND = {
    desk:       { rate: 0.18, tier: 0, dud: 0.42, item: 0.20, cash: [4, 44],    label: "Search",           empty: "Paperwork, dead pens, somebody's charger. Nothing." },
    reception:  { rate: 1.00, tier: 0, dud: 0.34, item: 0.26, cash: [10, 80],   label: "Go through", empty: "Visitor badges and a sign-in book. Nothing worth taking." },
    kitchen:    { rate: 0.45, tier: 0, dud: 0.40, item: 0.34, cash: [3, 26],    label: "Search",empty: "Cutlery, takeaway menus, a dead kettle." },
    rack:       { rate: 0.22, tier: 1, dud: 0.38, item: 0.30, cash: [10, 74],   label: "Search",        empty: "Archive boxes. Somebody's tax returns from nine years ago." },
    crate:      { rate: 0.55, tier: 1, dud: 0.30, item: 0.36, cash: [15, 92],   label: "Pry open",        empty: "Packing foam and an empty inventory sheet." },
    footlocker: { rate: 0.60, tier: 1, dud: 0.32, item: 0.36, cash: [12, 84],   label: "Open",       empty: "Spare boots, a bar of soap, a letter he never sent." },
    weapons:    { rate: 1.00, tier: 2, dud: 0.24, item: 0.44, cash: [20, 120],  gun: 0.10, label: "Force", empty: "Empty racks. Whatever was in here walked out already." },
    cabinet:    { rate: 1.00, tier: 3, dud: 0.16, item: 0.46, cash: [140, 620], label: "Open", empty: "Good bottles, all of them empty. He drinks alone." },
    // THE FIT-OUT'S CONTAINERS (city/fitout*.js). Registered lazily when the
    // building is fitted out; the coordinate dedupe makes a rebuild a no-op.
    mattress:   { rate: 0.30, tier: 1, dud: 0.35, item: 0.25, cash: [40, 260],  label: "Lift",         empty: "Lint, a sock, a dead phone charger." },
    closet:     { rate: 0.40, tier: 1, dud: 0.40, item: 0.40, cash: [10, 90],   label: "Go through",     empty: "Coats that smell of somebody else." },
    medicine:   { rate: 0.55, tier: 0, dud: 0.45, item: 0.45, cash: [0, 12],    label: "Open",   empty: "Floss and an empty pill bottle." },
    register:   { rate: 1.00, tier: 2, dud: 0.05, item: 0.05, cash: [60, 340],  label: "Empty",        empty: "The drawer's already been cleared." },
    stockroom:  { rate: 0.60, tier: 1, dud: 0.30, item: 0.55, cash: [5, 40],    label: "Go through",      empty: "Flattened boxes and a price gun." },
    countroom:  { rate: 1.00, tier: 3, dud: 0.00, item: 0.18, cash: [900, 3400], label: "Take",           empty: "Rubber bands. They already moved it." },
    lab:        { rate: 1.00, tier: 2, dud: 0.10, item: 0.80, cash: [0, 60],    label: "Bag",           empty: "Residue and a cracked flask." },
  };
  // WHAT COMES OUT, by container. Every name is checked against the live econ
  // catalog before it is offered, so a catalog edit can only ever shrink these.
  const LOOT_ITEMS = {
    desk:       ["Wallet", "Phone", "Burner Phone", "Laptop"],
    reception:  ["Wallet", "Phone", "Laptop", "Cash Stack"],
    kitchen:    ["Hotdog", "Soda", "Coffee", "Wallet"],
    rack:       ["Crowbar", "Lockpick", "Flashlight", "Laptop", "Ammo Box"],
    crate:      ["Ammo Box", "Crowbar", "Body Armor"],
    footlocker: ["Wallet", "Ammo Box", "Knife", "Body Armor"],
    weapons:    ["Ammo Box", "Body Armor", "Knife"],
    cabinet:    ["Rolex", "Diamond Ring", "Cash Stack", "Gold Bar"],
    mattress:   ["Cash Stack", "Pistol", "Wallet", "Rolex"],
    closet:     ["Body Armor", "Knife", "Wallet", "Sunglasses"],
    medicine:   ["Painkillers", "Medkit", "Bandage"],
    register:   ["Cash Stack"],
    stockroom:  ["Soda", "Hotdog", "Crowbar", "Flashlight", "Phone"],
    countroom:  ["Cash Stack", "Briefcase of Cash"],
    lab:        ["Meth", "Coke", "Weed"],
  };
  const LOOT_GUNS = ["Pistol", "Shotgun", "SMG"];
  // the heat a container costs you WHEN SOMEBODY SEES IT
  const LOOT_CRIME = [
    { sev: 40,  type: "theft" },        // tier 0 — a drawer
    { sev: 70,  type: "theft" },        // tier 1 — a rack, a locker
    { sev: 130, type: "burglary" },     // tier 2 — the weapons locker
    { sev: 110, type: "burglary" },     // tier 3 — the drinks cabinet
  ];

  const LOOT = [];                       // every registered container, flat
  const LOOT_CELL = 9;                   // metres per spatial bucket (> REACH 5.2)
  const LOOT_BUCKETS = new Map();        // "gx,gz" -> [rec, ...]
  const LOOT_KEYS = new Set();           // coordinate dedupe (a re-run furnisher)
  const LOOT_CAP = 6000;                 // citywide ceiling on records
  /* …AND A RESERVATION, which is the part a flat cap gets wrong. Registration
     order is world-build order: buildings.js furnishes every office tower long
     before occupy.js dresses a gang HQ's boss suite. With one first-come cap,
     a big city's desk drawers would spend the whole budget and the cabinets
     — the top of the ladder and the entire point of the layer — would silently
     fail to register. So the tier-0 pocket-change kinds get a SUB-cap and the
     rest of the budget belongs to the containers that are worth climbing for. */
  const LOOT_CAP_LOW = 3800;
  let LOOT_LOW = 0;
  const LOOT_TALLY = { looted: 0, witnessed: 0, guns: 0, cash: 0, refusedCap: 0, refusedLow: 0 };
  const WITNESS_R = 15;                  // how far a staffer can be and still see you

  function lootCellKey(x, z) { return Math.floor(x / LOOT_CELL) + "," + Math.floor(z / LOOT_CELL); }
  // REGISTER one container. World coords in; null out when the flag is off, the
  // cap is spent, the coordinate is already claimed, or the deterministic
  // thinning says this particular piece is just furniture.
  function lootReg(x, y, z, kind, opts) {
    if (CFG.INTERIOR_LOOT_V1 === false) return null;
    const K = LOOT_KIND[kind];
    if (!K || x == null || z == null) return null;
    if (LOOT.length >= LOOT_CAP) { LOOT_TALLY.refusedCap++; return null; }
    if (K.tier === 0 && LOOT_LOW >= LOOT_CAP_LOW) { LOOT_TALLY.refusedLow++; return null; }
    const h1 = CBZ.hash01 ? CBZ.hash01(x, z, 0x10C1) : 0.5;
    if (h1 >= K.rate) return null;
    const key = Math.round(x * 10) + "," + Math.round((y || 0) * 10) + "," + Math.round(z * 10);
    if (LOOT_KEYS.has(key)) return null;
    LOOT_KEYS.add(key);
    // THE CLASS IS A WORLD FACT (hash, not a roll): which drawer has the laptop
    // in it is the same in every session of the same city.
    const h2 = CBZ.hash01 ? CBZ.hash01(x + 0.5, z - 0.5, 0x10C2) : 0.5;
    let klass = "cash";
    if (K.gun && h2 < K.gun) klass = "gun";
    else if (h2 < K.dud) klass = "dud";
    else if (h2 < K.dud + K.item) klass = "item";
    const rec = {
      x: x, y: y || 0, z: z, kind: kind, tier: K.tier, klass: klass,
      wealth: (opts && opts.wealth) || 1,
      taken: 0, lot: null, _lotR: false,
    };
    LOOT.push(rec);
    if (K.tier === 0) LOOT_LOW++;
    const ck = lootCellKey(x, z);
    const cell = LOOT_BUCKETS.get(ck);
    if (cell) cell.push(rec); else LOOT_BUCKETS.set(ck, [rec]);
    return rec;
  }
  // THE ONE REGISTRY, exported: the fit-out (city/fitout*.js) files its
  // containers here so a flat's mattress and a boss's safe are one ladder.
  // opts.lot ties a container to a lot (a gang count room provokes its gang).
  CBZ.interiorLootRegister = function (x, y, z, kind, opts) {
    const rec = lootReg(x, y, z, kind, opts);
    if (rec && opts && opts.lot) { rec.lot = opts.lot; rec._lotR = true; }
    return rec;
  };
  // the approach-frame form every door-relative program wants: same arguments
  // as anchorAt's placement pair, so a program never converts coordinates.
  function lootAtA(A, inD, lat, kind, opts) {
    const p = A.at(inD, lat);
    return lootReg(A.h.ox + p.x, A.y, A.h.oz + p.z, kind, opts);
  }
  // a boss suite's wealth tier, read off the thing that already encodes it: how
  // tall the tower he owns the top of is. No new field, no new roll.
  function suiteWealth(h) {
    const st = Math.max(1, (h.b.storeys | 0) || 1);
    return Math.max(1, Math.min(5, 1 + Math.floor(st / 8)));
  }

  // lazily resolve the lot a record sits in — a demolished building stops
  // offering its drawers. Exactly propuse.js's lotOf idiom (one scan per
  // record, cached, retried while the city is still coming up).
  function lootLots() {
    const c = CBZ.city;
    if (!c) return null;
    if (c.arena && c.arena.lots) return c.arena.lots;
    return c.lots || null;
  }
  function lootLotOf(rec) {
    if (rec.lot !== null || rec._lotR) return rec.lot;
    const lots = lootLots();
    if (!lots) return null;
    rec._lotR = true;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      const hw = l.w / 2 + 0.5, hd = (l.d != null ? l.d : l.w) / 2 + 0.5;
      if (Math.abs(rec.x - l.cx) <= hw && Math.abs(rec.z - l.cz) <= hd) { rec.lot = l; break; }
    }
    return rec.lot;
  }
  function lootFloorK(rec) { return Math.max(0, Math.round((rec.y || 0) / 3.2)); }

  /* THE QUERY the interaction registry calls at 12 Hz, from anywhere in the
     city. Bucketed: at most a 2x2 neighbourhood of cells is touched, and a
     player who is nowhere near an interior pays four failed Map lookups. */
  CBZ.interiorLootAt = function (px, pz, reach, py) {
    if (CFG.INTERIOR_LOOT_V1 === false || !LOOT.length) return null;
    const r = reach || 3.8, r2 = r * r;
    const gx0 = Math.floor((px - r) / LOOT_CELL), gx1 = Math.floor((px + r) / LOOT_CELL);
    const gz0 = Math.floor((pz - r) / LOOT_CELL), gz1 = Math.floor((pz + r) / LOOT_CELL);
    let best = null, bd = r2;
    for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
      const cell = LOOT_BUCKETS.get(gx + "," + gz);
      if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const rec = cell[i];
        if (rec.taken) continue;
        // WRONG FLOOR is the whole reason this needs y: a tower stacks a desk
        // every 3.2 m and the plan distance to the one above you is zero.
        if (py != null && Math.abs(rec.y - py) > 2.0) continue;
        const dx = rec.x - px, dz = rec.z - pz, d = dx * dx + dz * dz;
        if (d >= bd) continue;
        const l = lootLotOf(rec);
        if (l && l.demolished) continue;
        bd = d; best = rec;
      }
    }
    return best;
  };
  CBZ.interiorLootLabel = function (rec) {
    const K = rec && LOOT_KIND[rec.kind];
    return K ? K.label : "Search";
  };

  /* ---- WITNESSES -------------------------------------------------------
     Who counts: a body that BELONGS in this room — a vendor behind a counter,
     a citystaff post, an occupy.js guard, a seated worker. A pedestrian who
     wandered in is not a witness to a drawer. The decision itself is not ours:
     an unarmed staffer goes through cityScare (freeze or bolt, the identical
     call interiorRobbery makes on the clerk), and anyone armed brings the
     building's own alarm down instead of flinching. */
  function lootWitness(rec) {
    const list = CBZ.cityPeds;
    if (!list) return null;
    let best = null, bd = WITNESS_R * WITNESS_R;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p || p.dead || p.isPlayer || p.controlled || !p.pos) continue;
      if (Math.abs(p.pos.y - rec.y) > 2.6) continue;              // through a slab is not seeing
      const belongs = !!(p.vendor || p.staffPost || p._occupyPost || p._occupyFloor != null
        || p.guard || p._npcAttached || p._deskAnchor);
      if (!belongs) continue;
      const dx = p.pos.x - rec.x, dz = p.pos.z - rec.z, d = dx * dx + dz * dz;
      if (d >= bd) continue;
      bd = d; best = p;
    }
    return best;
  }
  // fire the consequence for opening `rec`, if somebody saw it
  function lootConsequence(rec) {
    const P = CBZ.player;
    const w = lootWitness(rec);
    const C = LOOT_CRIME[Math.max(0, Math.min(LOOT_CRIME.length - 1, rec.tier))];
    if (!w) return null;
    if (w) {
      LOOT_TALLY.witnessed++;
      const armed = !!(w.armed || w.kind === "cop" || w.kind === "security" || w.rage);
      const lot = lootLotOf(rec);
      if (armed && lot && lot._occupancy && CBZ.cityOccupyAlarm) {
        // the building learns you are in it — occupy.js's own alarm front,
        // not a second copy of the guard fields.
        try { CBZ.cityOccupyAlarm(lot, P, lootFloorK(rec)); } catch (e) {}
      } else if (armed) {
        // the same field trio occupy.js's wake() writes, for a posted body no
        // occupancy record owns (a shop's security, a declared interior job).
        if (w.staffPost) { w._occupyPost = w._occupyPost || { x: w.staffPost.x, z: w.staffPost.z }; w.staffPost = null; }
        if (w._occupyPost) { w.guard = { x: w._occupyPost.x, z: w._occupyPost.z }; w.homeGuard = w.guard; }
        w.mem = P; w.alarmed = Math.max(w.alarmed || 0, 4);
        w.rage = P; w.state = "fight";
      } else if (CBZ.cityScare) {
        try { CBZ.cityScare(w, P, { bias: 0.2 }); } catch (e) {}
      }
    }
    if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(rec.x, rec.z, 0.8);
    if (CBZ.cityCrime) {
      try { CBZ.cityCrime(C.sev, { x: rec.x, z: rec.z, type: C.type }); } catch (e) {}
    }
    return w;
  }

  /* ---- PAYOUT — through the seams that already exist ------------------- */
  function lootEcon() { return CBZ.cityEcon || null; }
  function lootHasItem(n) { const e = lootEcon(); return !!(e && e.ITEMS && e.ITEMS[n]); }
  function lootPickItem(kind) {
    const pool = LOOT_ITEMS[kind] || [];
    const live = [];
    for (let i = 0; i < pool.length; i++) if (lootHasItem(pool[i])) live.push(pool[i]);
    if (!live.length) return null;
    return live[(Math.random() * live.length) | 0];
  }
  function lootNote(s, t) { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 1.9); }
  function lootCash(n) {
    if (n <= 0) return;
    LOOT_TALLY.cash += n;
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n);
    if (CBZ.sfx) CBZ.sfx("coin");
  }
  function lootPay(rec) {
    const K = LOOT_KIND[rec.kind];
    rec.taken = 1;
    LOOT_TALLY.looted++;
    // A GANG'S MONEY IS THE GANG'S. The count table in a hideout IS the stash
    // gangs.js keeps on the lot: taking it empties that stash (so the crew
    // raid and the turf repaint agree), pays what the stash held, and the
    // gang finds out the way gangs.js's own stash robbery tells it.
    // gangs.js cityRobStash is the one robbery: the stash empties, the gang
    // is provoked, the block hears it, the cops get the tip. The table only
    // adds its loose count on top of what the stash held.
    if (rec.kind === "countroom" || rec.kind === "lab") {
      const lot = lootLotOf(rec);
      const st = lot && lot.building && lot.building.stash;
      if (st && !st.looted && rec.kind === "countroom" && CBZ.cityRobStash) {
        const extra = K.cash[0] + ((Math.random() * (K.cash[1] - K.cash[0])) | 0);
        const got = CBZ.cityRobStash(lot, { extra: extra });
        LOOT_TALLY.cash += got | 0;
        return true;
      }
      if (st && st.gang && CBZ.cityGangProvoke) { try { CBZ.cityGangProvoke(st.gang, 1); } catch (e) {} }
      if (st && st.looted && rec.kind === "countroom") { lootNote(K.empty, 1.8); return true; }
    }
    if (rec.klass === "gun") {
      const live = [];
      for (let i = 0; i < LOOT_GUNS.length; i++) if (lootHasItem(LOOT_GUNS[i])) live.push(LOOT_GUNS[i]);
      const n = live.length ? live[(Math.random() * live.length) | 0] : null;
      if (n) {
        LOOT_TALLY.guns++;
        // the EXACT seam careers.js's Senior Guard sidearm uses — inventory
        // row plus the real equipped weapon, never a stat fiction.
        if (CBZ.cityEcon && CBZ.cityEcon.add) CBZ.cityEcon.add(n, 1);
        if (CBZ.cityGiveWeapon) { try { CBZ.cityGiveWeapon(n); } catch (e) {} }
        if (CBZ.cityAddAmmo) { try { CBZ.cityAddAmmo(30); } catch (e) {} }
        lootNote("Rack held one " + n + ". It's yours.", 2.2);
        return true;
      }
    }
    if (rec.klass === "item") {
      const n = lootPickItem(rec.kind);
      if (n && CBZ.cityEcon && CBZ.cityEcon.add) {
        CBZ.cityEcon.add(n, 1);
        if (CBZ.sfx) CBZ.sfx("coin");
        lootNote("Took a " + n + ".", 1.9);
        return true;
      }
    }
    if (rec.klass === "dud") { lootNote(K.empty, 1.7); return true; }
    const lo = K.cash[0], hi = K.cash[1];
    const cash = lo + ((Math.random() * Math.max(1, hi - lo)) | 0);
    if (cash <= 0) { lootNote(K.empty, 1.7); return true; }
    lootCash(cash);
    lootNote("Found $" + cash + ".", 1.8);
    return true;
  }

  /* THE VERB. One entry point for every container; the caller (interact.js's
     zone) types no policy. Returns true when something actually happened. */
  CBZ.interiorLootTake = function (rec) {
    if (CFG.INTERIOR_LOOT_V1 === false || !rec) return false;
    if (rec.taken) { lootNote("Already cleaned out.", 1.4); return false; }
    lootConsequence(rec);
    return lootPay(rec);
  };

  /* THE RATCHET — export only. The orchestrator measures; nothing in this file
     calls it. `anchors` is every registered container, `lootable` the ones
     still shut, `witnessed` how many searches a body actually saw. */
  CBZ.interiorLootAudit = function () {
    let lootable = 0;
    const byKind = {}, byClass = {};
    for (let i = 0; i < LOOT.length; i++) {
      const rec = LOOT[i];
      byKind[rec.kind] = (byKind[rec.kind] | 0) + 1;
      byClass[rec.klass] = (byClass[rec.klass] | 0) + 1;
      if (!rec.taken) lootable++;
    }
    return {
      anchors: LOOT.length,
      lootable: lootable,
      looted: LOOT_TALLY.looted,
      witnessed: LOOT_TALLY.witnessed,
      byKind: byKind,
      byClass: byClass,
      cells: LOOT_BUCKETS.size,
      guns: LOOT_TALLY.guns,
      cashPaid: LOOT_TALLY.cash,
      lowUsed: LOOT_LOW,                       // tier-0 slots spent of LOOT_CAP_LOW
      refusedCap: LOOT_TALLY.refusedCap,       // hit the citywide ceiling
      refusedLow: LOOT_TALLY.refusedLow,       // hit the pocket-change sub-cap
    };
  };
  function lootReset() {
    LOOT.length = 0;
    LOOT_BUCKETS.clear();
    LOOT_KEYS.clear();
    LOOT_LOW = 0;
    LOOT_TALLY.looted = LOOT_TALLY.witnessed = 0;
    LOOT_TALLY.guns = LOOT_TALLY.cash = 0;
    LOOT_TALLY.refusedCap = LOOT_TALLY.refusedLow = 0;
  }
  // ========================================================================
  //  PRESIDENTIAL ROOMS — the Executive Mansion and its West Wing, built as a
  //  head-of-state building at real scale.
  //
  //  OWNER (on the iPad, in President mode): "the interior of the president
  //  game building: your feet go underground ... that building is so low
  //  quality for the president game ... and the interaction options." Then:
  //  "all the buildings in the presidential mode just need to be redone."
  //
  //  What that was, in this file:
  //   · FEET UNDERGROUND. Every rug, marble band and command carpet was
  //     authored 17-21 cm over the floor, as if the room stood on grade, and
  //     every plinth stood on that imagined covering. The walk surface is the
  //     slab top (b.floorTops[k]); a body standing on it was inside the drawn
  //     floor. THE FLOOR LAW here: a finish tops out within 2 cm of the floor
  //     top (fields at +0.014, rugs at +0.020), and every piece stands on the
  //     floor top. A raised thing (the press dais) registers its own walk
  //     platform, so what you see is what you stand on.
  //   · ONE PLATE PER STOREY. Each floor was a 54 m plate with a carpet down
  //     the middle and a few pieces on it. Each floor is a PLAN now: rooms
  //     with walls, doors that open (the unit-door registry, E), skirting,
  //     chair rail, cornice, ceilings with coffers, the facade's own windows
  //     cased and curtained from inside, and furniture from CBZ.furnish.
  //
  //  THE FRAME. A plan is written in (d, l): d is metres from the inner face
  //  of the building's DOOR wall toward the back, l metres across it from the
  //  centre line (+l is the right hand of a visitor walking in). The Mansion
  //  (door on +z) and the West Wing (door on +x) run the same code; nothing
  //  here knows which way either building faces.
  //
  //  WHAT THIS FILE DOES NOT OWN: the stairs (govcomplex.js §1d, stairs.js),
  //  the shell and its floor covering (shell() above, the lead's), the
  //  Situation Room (presidency.js builds it inside the plate this plan leaves
  //  for it), and any political state. The rooms publish landmarks
  //  (CBZ.presidentInteriorRooms) that president_office.js, president_staff.js
  //  and protection.js hang their people and objects on.
  // ========================================================================
  const PRESIDENTIAL = { rooms: [], props: [], press: [], usable: 0, symbols: 0, emptyDecor: 0 };
  // every room a state plan drew (world rect, floor), for the door census
  // (tools/estate-door-census.mjs walks to each one)
  const STATE_ROOMS = [];
  // a streamed job that is freed takes its rooms back with its doors
  if (CBZ.streamBus) CBZ.streamBus(STATE_ROOMS, "stateRooms");
  CBZ.stateRoomsAll = function () { return STATE_ROOMS.slice(); };
  // EVERY OPENING a state plan cut (a door, a pair, an arch, a passage into
  // the Oval): building-local centre on the wall line, the run axis, the
  // clear width and head, the wall's thickness. The fit-out skins stop at
  // these, and tools/president-interior-check.mjs proves nothing stands in one.
  const STATE_OPENINGS = [];
  /* EVERYTHING ON A WALL. A painting, a sconce, a fireplace, a bookcase, a
     mirror, the President's television: each files where it hangs (the
     wall's face line in the frame, the side of it, the run a0..a1, the
     height y0..y1, how far it stands out) so the trims (skirting, dado and
     its panels, the chair rail, the picture-frame panelling) stop round it
     instead of running through it, and tools/president-interior-check.mjs
     can prove every one sits ON the finished surface with nothing over it.
     STATE_MOUNTS holds them building-local: { b, floorY, x, z (the centre of
     its back, on the finished face), nx, nz (out of the wall), ux, uz (along
     it), w, y0, y1 (absolute), depth, kind }. */
  const STATE_MOUNTS = [];
  if (CBZ.streamBus) CBZ.streamBus(STATE_MOUNTS, "stateMounts");
  CBZ.stateMountsAll = function () { return STATE_MOUNTS.slice(); };
  // the plaster skin's thickness: the finished face of a wall is this far off its line
  const SKIN_T = 0.006;
  function stateMount(F, kind, axis, face, s, a0, a1, y0, y1, depth, trims) {
    const c = (a0 + a1) / 2;
    const p0 = axis === "d" ? F.P(face + s * SKIN_T, c) : F.P(c, face + s * SKIN_T);
    const nx = axis === "d" ? s * F.nx : s * F.tx, nz = axis === "d" ? s * F.nz : s * F.tz;
    const ux = axis === "d" ? F.tx : F.nx, uz = axis === "d" ? F.tz : F.nz;
    const rec = { b: F.b, k: F.k, floorY: F.Y, kind: kind, axis: axis, face: face, s: s, a0: a0, a1: a1,
      x: p0.x, z: p0.z, nx: nx, nz: nz, ux: ux, uz: uz, w: a1 - a0, y0: F.Y + y0, y1: F.Y + y1, depth: depth,
      // the trims that stop round it ("all" or a height band: the trim runs that cross y0..y1)
      trims: trims || "band",
      // the briefing stage stops the trims it stands against; it hangs on nothing
      trimOnly: kind === "stage" };
    F.mounts.push(rec);
    return rec;
  }
  if (CBZ.streamBus) CBZ.streamBus(STATE_OPENINGS, "stateOpenings");
  CBZ.stateOpeningsAll = function () { return STATE_OPENINGS.slice(); };
  function stateOpening(F, p, runX, w, hgt, t, kind, label, cased) {
    const rec = { b: F.b, k: F.k, floorY: F.Y, x: p.x, z: p.z, runX: !!runX, w: w, h: hgt, t: t,
      kind: kind, label: label || kind, cased: cased !== false };
    STATE_OPENINGS.push(rec);
    return rec;
  }

  function presidentialReset() {
    PRESIDENTIAL.rooms.length = 0;
    PRESIDENTIAL.props.length = 0;
    PRESIDENTIAL.press.length = 0;
    PRESIDENTIAL.pressJobs = null; PRESIDENTIAL.pressPosted = undefined;   // a rebuilt house re-posts its pool
    PRESIDENTIAL.usable = 0;
    PRESIDENTIAL.symbols = 0;
    PRESIDENTIAL.emptyDecor = 0;
  }
  // every chair, sofa, bed and table is the shared kit's, so each exposes the
  // same sit / lie grammar as an apartment. Big pieces are SOLID here: a
  // cabinet table you walk through is a picture of a table.
  function presidentialPiece(name, r, h, x, z, yaw, opts) {
    const F = CBZ.furnish;
    const fn = F && F[name];
    if (typeof fn !== "function") return null;
    // A HOUSE OF STATE'S UPHOLSTERY AND TABLES ARE MADE, NOT BOXED. In a
    // state room (h.F, the plan's frame) the kit's sofa, armchair and coffee
    // table keep their seats and their bodies (colliders, invisible), and the
    // finish draws the real piece: turned legs, rolled arms, piped cushions,
    // a veneered top on an apron. (OWNER, the Oval on the iPad: the sofas
    // were "blocky white boxes", the table "a flat salmon slab".)
    const SF = h.F && STATE_MADE[name] ? h.F : null;
    const box = SF ? function (lx, ly, lz, w, hh, d, col, oo) {
      if (!oo || !oo.solid) return null;
      return ghostOf(h.b, function () { return h.b.lbox(lx, ly, lz, w, hh, d, col, oo); });
    } : h.b.lbox;
    const o = Object.assign({ solid: true, loose: looseOf(h) }, opts || {}, {
      box: box, ox: h.ox, oz: h.oz, oy: 0, lot: null,
    });
    const y = (opts && opts.atY != null) ? opts.atY : r.y;
    if (doorBlocked(h, r.y, x, z, 0.5)) return null;
    // indoors a bench is a hall bench (city/gov_rooms.js): the street kit's is
    // a park bench on cast-iron feet, and it stood in the Mansion's entrance hall
    if (name === "bench") {
      const G = gov();
      if (G) { try { return G.bench(civKit(), { p: function () { return { x: x, z: z }; }, y: y, h: h }, 0, 0, yaw || 0, opts || {}); } catch (e) { return null; } }
    }
    let rec = null;
    try {
      rec = name === "lamp" ? fn(x, y, z, o) : fn(x, y, z, yaw || 0, o);
    } catch (e) { return null; }
    if (rec && SF) STATE_MADE[name](SF, x, z, yaw || 0, opts || {}, rec);
    return rec;
  }
  /* ---- THE MADE PIECES (the finish's furniture) ----------------------------
     A piece is drawn in its own frame: lat across it (+ its right), fwd the
     way a sitter faces, y up from the floor top; F.fin carries it (the same
     yaw convention as furniture.js: lat runs along (cos yaw, -sin yaw)). */
  const STATE_CLOTH = { warm: 0xb4865a, exec: 0x46566c, cool: 0x8c98a6, clinic: 0xd8dbe0 };
  const MAHOG = 0xb06a5a;            // the veneer canvas tinted to mahogany
  function madeFrame(F, x, z, yaw) {
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    const P = function (lat, fwd) { return { x: x + lat * cs + fwd * sn, z: z - lat * sn + fwd * cs }; };
    return {
      box: function (kind, lat, fwd, y0, y1, w, d, col, mask) { const q = P(lat, fwd); finOBox(F, kind, q.x, y0, y1, q.z, w, d, yaw, col, mask); },
      cyl: function (kind, lat, fwd, y0, y1, dia, col, caps, seg) { const q = P(lat, fwd); finPrim(F, kind, FIN_CYL, q.x, y0, y1, q.z, dia, dia, 0, col, caps, seg); },
      // a lying round across the piece (along lat) / along it (along fwd)
      rodLat: function (kind, lat0, lat1, fwd, yc, dia, diaV, col, caps) { const q = P((lat0 + lat1) / 2, fwd); finPrim(F, kind, FIN_HCYL, q.x, yc - diaV / 2, yc + diaV / 2, q.z, lat1 - lat0, dia, yaw, col, caps); },
      rodFwd: function (kind, lat, f0, f1, yc, dia, diaV, col, caps) { const q = P(lat, (f0 + f1) / 2); finPrim(F, kind, FIN_HCYL, q.x, yc - diaV / 2, yc + diaV / 2, q.z, f1 - f0, dia, yaw - Math.PI / 2, col, caps); },
    };
  }
  function madeTone(opts, key, dflt) {
    const t = opts && opts.tone;
    if (t && typeof t === "object" && t[key] != null) return t[key];
    if (typeof t === "number") return t;
    if (key === "cloth" && typeof t === "string" && STATE_CLOTH[t] != null) return STATE_CLOTH[t];
    return dflt;
  }
  // a turned leg: a foot, a tapered shaft in two drums, a collar under the rail
  function madeLeg(M, lat, fwd, top, wood) {
    M.cyl("veneer", lat, fwd, 0, 0.025, 0.034, wood, 4, 10);
    M.cyl("veneer", lat, fwd, 0.025, top * 0.55, 0.04, wood, 0, 10);
    M.cyl("veneer", lat, fwd, top * 0.55, top - 0.03, 0.048, wood, 0, 10);
    M.cyl("veneer", lat, fwd, top - 0.03, top, 0.056, wood, 0, 10);
  }
  // AN UPHOLSTERED SEAT: a sofa (n cushions over L) or an armchair (n 1):
  // turned legs, a seat rail piped along its top, cushions with rounded noses,
  // a back frame with a rolled top rail and its own cushions, English rolled
  // arms with a scroll disc at the front. Cushion tops at the kit's anchors.
  function madeSeat(F, x, z, yaw, L, D, cushTop, backTop, cloth, wood, n) {
    const M = madeFrame(F, x, z, yaw), L2 = L / 2, AW = n > 1 ? 0.15 : 0.14, D2 = D / 2;
    const pipe = finShade(cloth, 0.72);                     // the piping: the cloth a shade darker
    const legs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    if (L > 1.9) legs.push([0, -1], [0, 1]);
    for (const q of legs) madeLeg(M, q[0] * (L2 - 0.09), q[1] * (D2 - 0.1), 0.12, wood);
    const railTop = cushTop - 0.10;
    M.box("uph", 0, 0, 0.12, railTop, L, D - 0.04, cloth, 63 & ~8);                         // the seat rail
    M.rodLat("uph", -L2 + AW, L2 - AW, D2 - 0.02, railTop, 0.02, 0.02, pipe, 0);             // its piping
    // the seat cushions, a 1 cm gap between, each with a rounded nose
    const inner = L - 2 * AW, gap = 0.012, cw = (inner - gap * (n - 1)) / n;
    const cf0 = -D2 + 0.13, cf1 = D2 - 0.06;                                                 // the cushion's depth
    for (let i = 0; i < n; i++) {
      const c = -inner / 2 + cw / 2 + i * (cw + gap);
      M.box("uph", c, (cf0 + cf1 - 0.04) / 2, railTop, cushTop, cw - 0.012, cf1 - 0.04 - cf0, cloth, 63 & ~8);
      M.rodLat("uph", c - cw / 2, c + cw / 2, cf1 - 0.04, cushTop - 0.05, 0.08, 0.10, cloth, 3);
    }
    // the back: a frame between the arms, its top rolled, cushions before it
    const bf0 = -D2, bf1 = -D2 + 0.12;
    M.box("uph", 0, (bf0 + 0.008 + bf1) / 2, railTop, backTop - 0.07, L - 2 * AW, bf1 - bf0 - 0.008, cloth, 63 & ~8);
    M.rodLat("uph", -L2 + AW, L2 - AW, (bf0 + bf1) / 2 + 0.01, backTop - 0.08, 0.16, 0.15, cloth, 0);
    for (let i = 0; i < n; i++) {
      const c = -inner / 2 + cw / 2 + i * (cw + gap);
      M.box("uph", c, bf1 + 0.06, cushTop, backTop - 0.14, cw - 0.012, 0.12, cloth, 63 & ~8);
      M.rodLat("uph", c - cw / 2, c + cw / 2, bf1 + 0.06, backTop - 0.14, 0.12, 0.12, cloth, 3);
    }
    // the arms: a panel and an English roll with a scroll disc on its front
    for (const e of [-1, 1]) {
      const al = e * (L2 - AW / 2), armTop = cushTop + 0.16;
      M.box("uph", al, (bf0 + 0.008 + D2 - 0.02) / 2, railTop, armTop - 0.02, AW, D2 - 0.028 - bf0, cloth, 63 & ~8 & ~4);
      M.rodFwd("uph", al + e * 0.01, bf0, D2 + 0.01, armTop, AW + 0.04, 0.15, cloth, 3);
      M.rodFwd("uph", al + e * 0.01, D2 + 0.01, D2 + 0.02, armTop, AW - 0.01, 0.11, pipe, 1);
    }
  }
  // A LOW TABLE: turned legs, an apron framed between them, a lower shelf, a
  // veneered top with its edge, all mahogany (or the room's own wood)
  function madeLowTable(F, x, z, yaw, L, D, top, wood) {
    const M = madeFrame(F, x, z, yaw), L2 = L / 2, D2 = D / 2, ins = 0.07;
    for (const a of [-1, 1]) for (const b2 of [-1, 1]) {
      const la = a * (L2 - ins), fb = b2 * (D2 - ins);
      M.cyl("veneer", la, fb, 0, 0.03, 0.036, wood, 4, 10);
      M.cyl("veneer", la, fb, 0.03, 0.2, 0.046, wood, 0, 10);
      M.cyl("veneer", la, fb, 0.2, 0.26, 0.06, wood, 0, 10);
      M.cyl("veneer", la, fb, 0.26, top - 0.04, 0.048, wood, 0, 10);
    }
    const rt = 0.022, ry0 = top - 0.11, ry1 = top - 0.04;
    for (const b2 of [-1, 1]) M.box("veneer", 0, b2 * (D2 - ins), ry0, ry1, L - 2 * ins, rt, wood, 63 & ~4);
    for (const a of [-1, 1]) M.box("veneer", a * (L2 - ins), 0, ry0, ry1, rt, D - 2 * ins - rt, wood, 63 & ~4);
    M.box("veneer", 0, 0, 0.1, 0.12, L - 2 * ins - 0.02, D - 2 * ins - 0.02, finLift(wood, 0.05));          // the lower shelf
    M.box("veneer", 0, 0, top - 0.04, top, L, D, wood);                                                       // the top
    M.box("veneer", 0, 0, top - 0.055, top - 0.04, L - 0.03, D - 0.03, finShade(wood, 0.8), 63 & ~4);        // its moulded edge, under
  }
  // A DINING CHAIR at a seat the kit filed (seat height 0.45): turned front
  // legs, square rear legs running up as the back's uprights, a seat frame
  // and an upholstered drop-in pad, a carved top rail, a vase splat
  function madeChair(F, x, z, face, cloth, wood) {
    const M = madeFrame(F, x, z, face), w = 0.46;
    for (const a of [-1, 1]) {
      M.cyl("veneer", a * 0.2, 0.2, 0, 0.37, 0.042, wood, 4, 8);                     // front legs, turned
      M.box("veneer", a * 0.2, -0.2, 0, 0.96, 0.042, 0.042, wood, 63 & ~8);          // rear legs up to the crest
    }
    M.box("veneer", 0, 0, 0.37, 0.42, w - 0.042 - 0.012, w - 0.042 - 0.012, wood);  // the seat frame, between the legs
    M.box("uph", 0, 0.03, 0.42, 0.45, w + 0.01, 0.4, cloth, 63 & ~8);                // the drop-in pad → 0.45 (in front of the uprights)
    M.box("veneer", 0, -0.2, 0.86, 0.95, 2 * 0.2 - 0.042, 0.03, wood);               // the top rail between the uprights
    M.box("veneer", 0, -0.2, 0.5, 0.54, 2 * 0.2 - 0.042, 0.026, wood);               // the shoe over the seat
    M.box("veneer", 0, -0.2, 0.54, 0.86, 0.11, 0.018, finShade(wood, 0.9));          // the splat
  }
  // A LONG TABLE (a dining or cabinet table): turned legs, aprons framed
  // between them, a veneered top with its moulded edge; and its chairs
  function madeTable(F, x, z, yaw, L, D, wood) {
    const M = madeFrame(F, x, z, yaw), L2 = L / 2, D2 = D / 2, ins = 0.09;
    const legs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    if (L > 3.6) legs.push([0, -1], [0, 1]);
    for (const q of legs) {
      const la = q[0] * (L2 - ins), fb = q[1] * (D2 - ins);
      M.cyl("veneer", la, fb, 0, 0.28, 0.062, wood, 4, 10);
      M.cyl("veneer", la, fb, 0.28, 0.4, 0.075, wood, 0, 10);
      M.cyl("veneer", la, fb, 0.4, 0.6, 0.06, wood, 0, 10);
      M.box("veneer", la, fb, 0.6, 0.705, 0.07, 0.07, wood, 63 & ~4);               // the block under the top
    }
    for (const b2 of [-1, 1]) M.box("veneer", 0, b2 * (D2 - ins), 0.61, 0.69, L - 2 * ins - 0.07, 0.025, finShade(wood, 0.92), 63 & ~4);
    for (const a of [-1, 1]) M.box("veneer", a * (L2 - ins), 0, 0.61, 0.69, 0.025, D - 2 * ins - 0.07, finShade(wood, 0.92), 63 & ~4);
    M.box("veneer", 0, 0, 0.705, 0.74, L, D, wood);                                   // the top → 0.74
    M.box("veneer", 0, 0, 0.69, 0.705, L - 0.03, D - 0.03, finShade(wood, 0.8), 63 & ~4);   // its moulded edge, under
  }
  const STATE_MADE = {
    table: function (F, x, z, yaw, opts, rec) {
      const L = Math.max(0.8, opts.len != null ? +opts.len : 1.6), D = Math.max(0.6, opts.deep != null ? +opts.deep : 0.9);
      madeTable(F, x, z, yaw, L, D, MAHOG);
      const cloth = madeTone(opts, "cloth", opts.tone === "exec" ? 0x3d4f6e : 0x8c3a33);
      const seats = (rec && rec.seats) || [];
      for (let i = 0; i < seats.length; i++) madeChair(F, seats[i].x - F.h.ox, seats[i].z - F.h.oz, seats[i].face, cloth, MAHOG);
    },
    sofa: function (F, x, z, yaw, opts) {
      const L = Math.max(1.2, opts.len != null ? +opts.len : 2.4);
      madeSeat(F, x, z, yaw, L, 0.86, 0.40, 0.86, madeTone(opts, "cloth", STATE_CLOTH.warm), MAHOG, L > 1.9 ? 3 : 2);
    },
    armchair: function (F, x, z, yaw, opts) {
      const W = Math.max(0.70, opts.len != null ? +opts.len : 0.94);
      madeSeat(F, x, z, yaw, W, 0.90, 0.42, 0.88, madeTone(opts, "cloth", STATE_CLOTH.warm), MAHOG, 1);
    },
    coffee: function (F, x, z, yaw, opts) {
      madeLowTable(F, x, z, yaw, Math.max(0.6, opts.len != null ? +opts.len : 1.1), Math.max(0.4, opts.deep != null ? +opts.deep : 0.6), 0.40, MAHOG);
    },
  };
  function presidentialUse(rec) {
    if (!rec) return 0;
    return ((rec.seats && rec.seats.length) | 0) + ((rec.beds && rec.beds.length) | 0);
  }
  function presidentialRoom(key, name, h, r, usable, symbols, A, landmarks) {
    const rec = {
      key: key, name: name, floorY: r.y,
      x: h.ox + cx(r), z: h.oz + cz(r),
      w: r.x1 - r.x0, d: r.z1 - r.z0,
      usable: usable | 0, symbols: symbols | 0,
    };
    // the room's own frame: where you come in, which way is "in", how deep and
    // how wide. president_office.js and president_staff.js build in it.
    if (A) {
      rec.approach = {
        x: h.ox + A.x, z: h.oz + A.z,
        nx: A.nx, nz: A.nz, tx: A.tx, tz: A.tz,
        depth: A.depth, span: A.span,
      };
    }
    rec.landmarks = {};
    Object.keys(landmarks || {}).forEach(function (landmark) {
      const p = landmarks[landmark];
      if (!p) return;
      rec.landmarks[landmark] = {
        x: h.ox + p.x, y: r.y + (p.y || 0), z: h.oz + p.z,
      };
    });
    PRESIDENTIAL.rooms.push(rec);
    PRESIDENTIAL.usable += usable | 0;
    PRESIDENTIAL.symbols += symbols | 0;
    return rec;
  }
  function presidentialProp(key, label, order, h, r, p) {
    const rec = { key: key, label: label, order: order, x: h.ox + p.x, y: r.y, z: h.oz + p.z };
    PRESIDENTIAL.props.push(rec);
    return rec;
  }

  // the slab is 0.20 thick: a storey's ceiling plane is the NEXT floor's top
  // minus this, never h.fh (the old fixtures hung inside the slab)
  const CEIL = 0.20;

  // ---- THE STATE PALETTE ---------------------------------------------------
  // Few hexes on purpose: core/batch.js merges per colour, so a palette is a
  // draw-call budget. Existing kit buckets where one reads right.
  const SP = {
    ivory: 0xe9e4da,      // painted plaster (fitout.js's plaster tint)
    ivoryD: 0xd6cdbb,     // the shadow side of a moulding
    cream: 0xf1ece0,      // cornice, casing, ceiling medallion
    walnut: P.wood,       // doors, panelling, bookcases
    mahog: 0x5a2e22,      // the Resolute desk, the cabinet table
    oak: 0x8a6440,        // parquet
    marble: P.marble,     // the state floor
    marbleD: 0x8f8a80,    // border stone
    black: 0x23262b,      // iron, firebox, the piano
    gold: P.gold,
    navy: 0x22324f, blue: 0x2f4f86, red: 0x8f3434, green: 0x3f5a46,
    rugRed: P.rug, rugBlue: 0x2a3f66, rugGold: 0x9a7b3f, rugGreen: 0x3c5a45, rugCream: 0xcfc3a6,
    tile: 0xe6e8e4, steel: P.steel, glow: P.glow, lamp: P.lamp,
    sky: 0xcfe2ee,        // a window lit from outside
    leather: 0x3b2b27,
  };
  const ST_T = 0.20;          // a state partition's thickness
  const FIELD_B = 0.008, FIELD_T = 0.014;   // a floor field: on the covering, 1.4 cm over the slab
  const RUG_T = 0.020;                      // a rug's top: THE FLOOR LAW's ceiling

  /* ========================================================================
     THE STATE FRAME. Everything below draws through F.box(d, l, y0, y1, dd,
     ll, colour, opts): an axis-aligned box centred on (d, l), dd deep along
     d, ll wide along l, from y0 to y1 over the floor top. F.P(d, l) is the
     building-local point, F.face(dd, ll) the yaw that looks along (dd, ll)
     (furniture's own convention), F.latD / F.latL the yaw that lays a piece's
     long side along d / along l.
     ======================================================================== */
  function stateFrame(h, r) {
    const b = h.b;
    const dn = (b.localDoor && b.localDoor.nx != null) ? b.localDoor : { x: cx(r), z: r.z1, nx: 0, nz: -1 };
    const S = CBZ.interiorShellRect(b) || { x0: r.x0 - 0.4, x1: r.x1 + 0.4, z0: r.z0 - 0.4, z1: r.z1 + 0.4 };
    const along = Math.abs(dn.nx) > 0.5;
    const nx = along ? (dn.nx > 0 ? 1 : -1) : 0, nz = along ? 0 : (dn.nz > 0 ? 1 : -1);
    const tx = -nz, tz = nx;
    const ox0 = along ? (nx > 0 ? S.x0 : S.x1) : (S.x0 + S.x1) / 2;
    const oz0 = along ? (S.z0 + S.z1) / 2 : (nz > 0 ? S.z0 : S.z1);
    const D = along ? S.x1 - S.x0 : S.z1 - S.z0;
    const W = along ? S.z1 - S.z0 : S.x1 - S.x0;
    const Y = r.y;
    const tops = Array.isArray(b.floorTops) ? b.floorTops : null;
    let k = 0;
    if (tops) { let bd = 1e9; for (let i = 0; i < tops.length; i++) { const q = Math.abs(tops[i] - Y); if (q < bd) { bd = q; k = i; } } }
    const next = (tops && tops[k + 1] != null) ? tops[k + 1] : Y + h.fh;
    const CL = Math.max(2.6, next - CEIL - Y);
    function P2(d, l) { return { x: ox0 + nx * d + tx * l, z: oz0 + nz * d + tz * l }; }
    function toF(x, z) { const dx = x - ox0, dz = z - oz0; return { d: dx * nx + dz * nz, l: dx * tx + dz * tz }; }
    function rectL(d0, d1, l0, l1) {
      const a = P2(d0, l0), c = P2(d1, l1);
      return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
    }
    function box(d, l, y0, y1, dd, ll, col, o) {
      if (!(y1 > y0) || !(dd > 0.004) || !(ll > 0.004)) return null;
      const p = P2(d, l);
      return h.b.lbox(p.x, Y + (y0 + y1) / 2, p.z, along ? dd : ll, y1 - y0, along ? ll : dd, col, o || NOCAST);
    }
    const F = {
      h: h, b: b, r: r, S: S, along: along, nx: nx, nz: nz, tx: tx, tz: tz,
      D: D, W: W, half: W / 2, Y: Y, k: k, CL: CL,
      P: P2, toF: toF, rect: rectL, box: box,
      face: function (dd, ll) { return Math.atan2(nx * dd + tx * ll, nz * dd + tz * ll); },
      latD: Math.atan2(-nz, nx), latL: Math.atan2(-tz, tx),
      walls: [], rooms: [], fitRooms: [], fitLights: [], wins: null, doors: [],
      // what hangs on or stands against a wall (stateMount), and the rooms
      // whose trim waits for them (laid at stateOut, cut round every mount)
      mounts: [], trimRooms: [], late: [], decals: [],
      lights: 0, symbols: 0,
      // THE FINISH (see "THE FINISH OF A HOUSE OF STATE" below): what the
      // fit-out lays when you walk in, packed: fin = boxes, flo = floors
      fin: [], flo: [],
      // CBZ.FIN_TRACE (a census, never the game): who filed each finish piece
      trace: CBZ.FIN_TRACE ? [] : null,
    };
    F.fbox = function (kind, d, l, y0, y1, dd, ll, col, mask) { return finBox(F, kind, d, l, y0, y1, dd, ll, col, mask); };
    h.F = F;                        // presidentialPiece draws the made pieces in this frame
    F.fplane = function (kind, d0, d1, l0, l1, y, col) { return finPlane(F, kind, d0, d1, l0, l1, y, col); };
    F.nbit = function (dd, dl) { return finBit(F, dd, dl); };
    F.wins = stateWindows(F);
    // the stair core / lift chase / grand stair, in the frame (nothing is
    // drawn or furnished inside one; the lead's lbox clips a hole's band too)
    F.holes = [];
    const sr = b.shaftRects || [];
    for (let i = 0; i < sr.length; i++) {
      const a = toF(sr[i].x0, sr[i].z0), c = toF(sr[i].x1, sr[i].z1);
      F.holes.push({ d0: Math.min(a.d, c.d), d1: Math.max(a.d, c.d), l0: Math.min(a.l, c.l), l1: Math.max(a.l, c.l), levels: sr[i].levels || null });
    }
    const kr = b.keepRects || [];
    F.mouths = [];
    for (let i = 0; i < kr.length; i++) {
      const a = toF(kr[i].x0, kr[i].z0), c = toF(kr[i].x1, kr[i].z1);
      F.mouths.push({ d0: Math.min(a.d, c.d), d1: Math.max(a.d, c.d), l0: Math.min(a.l, c.l), l1: Math.max(a.l, c.l) });
    }
    // the front door, in the frame
    const fd = toF(dn.x, dn.z);
    F.doorL = fd.l;
    return F;
  }
  const NOCAST = { cast: false };
  const SOLID = { cast: false, solid: true };
  const OVAL_CAST = { cast: true }, OVAL_WALL = { cast: true, los: true, inner: true };      // (the wall itself stops a look and a round)
  // how far a drawn structural box stands inside the solid one its finish
  // covers (see stateWall). 3 cm: a face 3.6 cm behind the plaster is
  // separate on any depth buffer at any distance inside a room.
  const WALL_INSET = 0.03;
  // a frame shrink { d0, d1, y0, y1, l0, l1 } (metres in from each side) as
  // buildings.js lbox's o.shrink [-x, +x, -y, +y, -z, +z]
  function frameShrink(F, s) {
    let xs, zs;
    const d0 = s.d0 || 0, d1 = s.d1 || 0, l0 = s.l0 || 0, l1 = s.l1 || 0;
    if (F.along) { xs = F.nx > 0 ? [d0, d1] : [d1, d0]; zs = F.tz > 0 ? [l0, l1] : [l1, l0]; }
    else { zs = F.nz > 0 ? [d0, d1] : [d1, d0]; xs = F.tx > 0 ? [l0, l1] : [l1, l0]; }
    return [xs[0], xs[1], s.y0 || 0, s.y1 || 0, zs[0], zs[1]];
  }
  // A SOLID THAT THE FINISH DRAWS: the eager box keeps its collider and draws
  // nothing (core/batch.js never folds a hidden mesh; the collider's ref stays
  // live for LOS). The fit-out's model of the piece is what you see.
  function ghost(F, d, l, y0, y1, dd, ll) {
    return ghostOf(F.h.b, function () { return F.box(d, l, y0, y1, dd, ll, SP.ivory, SOLID); });
  }
  // run draw() and hide every mesh it added to the building (lbox splits a
  // box over a stair hole into pieces and hands back only the first)
  function ghostOf(b, draw) {
    const g = b && b.group, n0 = g ? g.children.length : 0;
    const m = draw();
    if (g) for (let i = n0; i < g.children.length; i++) if (g.children[i].isMesh) g.children[i].visible = false;
    if (m && m.isObject3D) m.visible = false;
    return m;
  }

  /* ========================================================================
     THE FINISH OF A HOUSE OF STATE.

     OWNER (2026-09-30): "THE INTERIOR OF IT IS TERRIBLE. IT'S LIKE A PLASTER
     OVER EVERYTHING AND GOES INTO THE DOORWAYS ETC AND LOOKS CHEAP AND UNLIKE
     THE JAIL GAME WHICH IS AMAZING REALISTIC."

     WHAT IT WAS. Every surface of the President's house was a flat Lambert
     colour on a box: the walls ivory, the casings, cornices, chair rails and
     the whole Oval cream, the floors one brown or one grey, the carpets one
     colour each. Measured (tools/president-interior-check.mjs): 90-100% of
     every state room's drawn area was flat colour, and the one textured
     surface in the house was the fit-out's plaster ceiling. Cream on ivory
     on cream: plaster over everything. And the Oval's curve was cut into
     whole facets, so the facet at the edge of a passage stood 10-20 cm INTO
     the doorway (the study's, measured), full height.

     WHAT IT IS NOW. The jail's answer, in this game's walk-in idiom. The
     eager plan keeps the STRUCTURE (solid partitions with their colliders, the
     door leaves, the furniture you sit on, a flat floor for the street's view)
     and files the FINISH here; city/fitout.js lays it when you walk in, in
     its shared textured buckets with the room's light baked into the vertex
     colour, and frees it when you leave:
       - painted plaster skins on every wall face, cut EXACTLY at each opening
         and window, with a lined reveal in every doorway;
       - casings that frame the opening from outside it (architrave, back
         band, plinth blocks, a cornice cap over the grand doors);
       - skirtings, raised-panel wainscot (walnut veneer or painted), chair
         rails, picture-frame panelling in the formal rooms, a two-part crown;
       - oak herringbone parquet, veined marble with a border in the halls,
         tile, carpet; woven rugs; coffered ceilings, ceiling roses;
       - real fixtures: arm chandeliers with candles and crystal, sconces,
         picture lights, flush domes — every one a baked source, no real light;
       - window casings, stools and aprons, silk curtains and pelmets.
     Packed as floats (10 per box: x y z w h d tint kind yaw mask) so a floor's
     finish costs ~a quarter MB until it is built, and nothing at all on the
     GPU until you are at the door.
     ======================================================================== */
  const FIN_KINDS = ["plaster", "paint", "veneer", "parquet", "marble", "carpet", "rug", "tile", "fabric", "flat", "glow", "glass", "oil", "wood", "ceiling", "uph"];
  const FIN_IX = {};
  for (let i = 0; i < FIN_KINDS.length; i++) FIN_IX[FIN_KINDS[i]] = i;
  // the finished floor's face: 1 cm over the slab top (the walk surface), a
  // rug's top 1 cm over that. A state room draws no eager covering or field
  // under it (they were 3-9 mm under this face, all fighting for depth).
  const FIN_FLOOR = 0.010;
  // the finished ceiling: 3 cm under the slab's underside (it was 1.2 cm)
  const CEIL_FIN = 0.03;
  // (published for the census: what lies between a finished ceiling and the
  // finished floor over it is inside the slab sandwich and never seen)
  CBZ.stateFinishPlanes = { floor: FIN_FLOOR, ceil: CEIL_FIN, slab: CEIL };
  // the face bit (city/fitout.js FACES order: +x -x +y -y +z -z) of a frame direction
  function finBit(F, dd, dl) {
    const wx = F.nx * dd + F.tx * dl, wz = F.nz * dd + F.tz * dl;
    return wx > 0.5 ? 1 : wx < -0.5 ? 2 : wz > 0.5 ? 16 : 32;
  }
  // a finish box in the frame (as F.box). mask: the faces to draw (63 all);
  // a box on the floor drops its underside, one against the ceiling its top
  function finBox(F, kind, d, l, y0, y1, dd, ll, col, mask) {
    if (!(y1 > y0) || !(dd > 0.002) || !(ll > 0.002)) return;
    const p = F.P(d, l);
    let m = mask == null ? 63 : mask;
    if (y0 <= 0.03) m &= ~8;
    if (y1 >= F.CL - 0.02) m &= ~4;
    F.fin.push(p.x, F.Y + (y0 + y1) / 2, p.z, F.along ? dd : ll, y1 - y0, F.along ? ll : dd, col == null ? 0xffffff : col, FIN_IX[kind] | 0, 0, m);
    if (F.trace) finTrace(F);
  }
  // ROUND FINISH PIECES (city/fitout.js prim): a turned leg, a rolled arm, a
  // candle, a knob, a crystal drop. Packed in the same ten floats as a box,
  // the shape riding the mask: FIN_CYL upright (w x dep ellipse), FIN_HCYL
  // lying along the yaw's own x (w long, (y1-y0) x dep across), FIN_OCT a cut
  // drop; caps in the face bits (cyl: 4 top, 8 bottom; hcyl: 1 / 2 its ends),
  // the side count in bits 9-13.
  const FIN_CYL = 64, FIN_HCYL = 128, FIN_OCT = 256;
  // the census's trace: the two callers above the filing function
  function finTrace(F) {
    const st = String(new Error().stack || "").split("\n").slice(3, 6).map(function (l) { const m = /at (\S+)/.exec(l); return m ? m[1] : "?"; });
    F.trace.push(st.join("<"));
  }
  // building-local centre (x, z), y0..y1 over the floor
  function finPrim(F, kind, shape, x, y0, y1, z, w, dep, yaw, col, caps, seg) {
    if (!(y1 > y0) || !(w > 0.001) || !(dep > 0.001)) return;
    const m = shape | (caps == null ? (shape === FIN_HCYL ? 3 : 12) : caps) | ((seg | 0) << 9);
    F.fin.push(x, F.Y + (y0 + y1) / 2, z, w, y1 - y0, dep, col == null ? 0xffffff : col, FIN_IX[kind] | 0, yaw || 0, m);
    if (F.trace) finTrace(F);
  }
  // in the frame: an upright round at (d, l)
  function finCylAt(F, kind, d, l, y0, y1, dia, col, caps, seg) {
    const p = F.P(d, l);
    finPrim(F, kind, FIN_CYL, p.x, y0, y1, p.z, dia, dia, 0, col, caps, seg);
  }
  // an oriented finish box, building-local (a facet of the Oval)
  function finOBox(F, kind, x, y0, y1, z, w, dep, yaw, col, mask) {
    if (!(y1 > y0) || !(w > 0.002) || !(dep > 0.002)) return;
    let m = mask == null ? 63 : mask;
    if (y0 <= 0.03) m &= ~8;
    if (y1 >= F.CL - 0.02) m &= ~4;
    F.fin.push(x, F.Y + (y0 + y1) / 2, z, w, y1 - y0, dep, col == null ? 0xffffff : col, FIN_IX[kind] | 0, yaw, m);
    if (F.trace) finTrace(F);
  }
  // THE FINISH OF SOMETHING ANOTHER FILE BUILT INTO A STATE BUILDING (the
  // Mansion's grand stair, govcomplex.js; the Situation Room, presidency.js):
  // a named set of building-local boxes, filed by the building's ORIGIN (the
  // lot carries a spread copy of the record, so identity matches nothing) and
  // laid by the state planner with the floor each box stands on. Asking for a
  // set again replaces it (a room rebuilt is a room re-finished).
  //   const fin = CBZ.stateFinish(b, "sitroom");  fin.box(kind, x, y, z, w, h, d, tint, mask)
  const FIN_SETS = new Map();
  function finKey(b) { return Math.round((b.ox || 0) * 4) + "|" + Math.round((b.oz || 0) * 4); }
  CBZ.stateFinish = function (b, name) {
    const arr = [];
    if (b) {
      const k = finKey(b);
      let S = FIN_SETS.get(k);
      if (!S) FIN_SETS.set(k, S = Object.create(null));
      S[name] = arr;
    }
    return {
      box: function (kind, x, y, z, w, h, d, tint, mask) {
        arr.push(x, y, z, w, h, d, tint == null ? 0xffffff : tint, FIN_IX[kind] | 0, 0, mask == null ? 63 : mask);
      },
      count: function () { return arr.length / 10; },
    };
  };
  function finSetsOf(b) { return b ? FIN_SETS.get(finKey(b)) || null : null; }
  function finPlane(F, kind, d0, d1, l0, l1, y, col) {
    const R = F.rect(d0, d1, l0, l1);
    if (R.x1 - R.x0 < 0.05 || R.z1 - R.z0 < 0.05) return;
    F.flo.push(R.x0, R.z0, R.x1, R.z1, F.Y + y, FIN_IX[kind] | 0, col == null ? 0xffffff : col);
  }
  // a solid piece: the eager box is its collider only (a ghost), the finish
  // draws it in its real material. (It used to draw both, the finish 4 mm
  // proud of the flat box: two skins a hair apart, fighting for depth.)
  function finSolid(F, kind, d, l, y0, y1, dd, ll, col, tint) {
    ghost(F, d, l, y0, y1, dd, ll);
    finBox(F, kind, d, l, y0, y1, dd, ll, tint != null ? tint : col);
  }
  // THE PAINT OF EACH ROOM (the walls' colour; the plaster canvas is near
  // white so this is what you see). The Blue Room is blue, the Family Salon
  // the yellow of an oval sitting room, the Oval Office a warm cream-gold.
  /* THE LIGHT OF A ROOM OF STATE. OWNER: the rooms "wash out flat". Every
     surface took the same 0.62 of ambient fill in its bake and the pools of
     the fixtures barely lifted it: cream walls at one value from the floor to
     the cornice. A real room is lit from its WINDOWS (bright on the window
     wall's returns and the floor in front of them, falling off across the
     room) and its FIXTURES (a pool under each chandelier, the ceiling round
     it), and its far corners are darker. So a state floor bakes with less
     fill (STATE_AMB) and every window it cases is a soft daylight source
     (stateWindowRun), each fixture as before. */
  const STATE_AMB = 0.46;
  const ROOM_PAINT = {
    // (a paint is a value step under the joinery's white eggshell: the
    // casings, rails and cornices read against it. They were within 2% of it)
    entrancehall: 0xe6dcc6, crosshall: 0xe6dcc6, sitlobby: 0xdcd5c6, eastroom: 0xede4cf, statedining: 0xe0cc9c,
    blueroom: 0xa3b7d4, servicehall: 0xe0ded6, centrehall: 0xe4d6b6, guestroom: 0xd0dcc6, familysalon: 0xeacf8c,
    privatesuite: 0xd7dee9, masterbath: 0xf2f0ea, dressing: 0xe8e1d3, familydining: 0xe9d6b6, kitchen: 0xf1f0ea,
    study: 0xd0d9c4, den: 0xe0cfb0, hall3: 0xece4d2, library: 0xd8c9a8, solarium: 0xf3efe2, guestsuite: 0xecd9d0,
    guestbath: 0xf2f0ea, gym: 0xdcdcd7, bedroom3: 0xdae2ec, gamesroom: 0xcdd6c0, wwlobby: 0xe4dccb, wwcorridor: 0xe4dbc7,
    cabinetroom: 0xe5d8bb, wwstair: 0xe3dccb, pressroom: 0x8a98b2, pressoffice: 0xdcd6c8, wwhall: 0xe4dbc7,
    outeroffice: 0xe6d6b2, chiefofstaff: 0xdad4c4, presstudy: 0xd0c4a6, presdining: 0xe2caa6, ovaloffice: 0xe3cc95,
  };
  const PAINT_WOOD = 0xf3efe6;      // the joinery's eggshell: casings, skirtings, rails, crowns
  function roomPaint(room) { return room.paint != null ? room.paint : (ROOM_PAINT[room.key] != null ? ROOM_PAINT[room.key] : 0xefe9dc); }
  // what an eager floor colour is made of, and the tint that reads as it
  function floorFinish(col) {
    if (col === SP.marble) return { kind: "marble", tint: 0xf4f1ea, border: 0xb8b0a2 };
    if (col === SP.marbleD) return { kind: "marble", tint: 0xc9c1b2 };
    if (col === SP.oak) return { kind: "parquet", tint: 0xffffff };
    if (col === SP.tile) return { kind: "tile", tint: 0xf4f3ef };
    if (col === SP.navy) return { kind: "carpet", tint: 0x6f86c0 };
    if (col === 0x2e3238) return { kind: "carpet", tint: 0x8a9098 };       // the gym's rubber
    return { kind: "parquet", tint: 0xffffff };
  }
  // a hex scaled toward black by k (0..1)
  function finShade(hex, k) {
    return (Math.round(((hex >> 16) & 255) * k) << 16) | (Math.round(((hex >> 8) & 255) * k) << 8) | Math.round((hex & 255) * k);
  }
  // a hex lifted toward white by f (0..1): a tint for a mid-grey canvas
  function finLift(hex, f) {
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    return (Math.round(r + (255 - r) * f) << 16) | (Math.round(g + (255 - g) * f) << 8) | Math.round(b + (255 - b) * f);
  }

  // is (d, l) inside a stair / shaft / landing mouth (pad metres of margin)?
  function stateInHole(F, d, l, pad) {
    pad = pad || 0;
    const L = F.holes.concat(F.mouths);
    for (let i = 0; i < L.length; i++) {
      const R = L[i];
      if (d > R.d0 - pad && d < R.d1 + pad && l > R.l0 - pad && l < R.l1 + pad) return true;
    }
    return false;
  }

  /* ---- THE FACADE'S OWN WINDOWS, READ FROM INSIDE --------------------------
     buildings.js files every pane it glazes on b.windows (world centre, half
     extents). The panes on this storey are grouped into openings (a window of
     two stacked panes is one opening) and put in the frame: which wall (d0 the
     door wall, d1 the back, l- / l+ the flanks), where along it, how wide, and
     from what height to what height over this floor. A partition that meets a
     facade is snapped to a pier between openings, never through glass. */
  function stateWindows(F) {
    const out = [];
    const W = F.b.windows || [];
    const ox = F.h.ox, oz = F.h.oz;
    const byKey = Object.create(null);
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (!w || w.y == null) continue;
      const yb = w.y - (w.hh || 0.6) - F.Y, yt = w.y + (w.hh || 0.6) - F.Y;
      if (yt < 0.3 || yb > F.CL - 0.2) continue;             // another storey's glass
      const p = F.toF(w.x - ox, w.z - oz);
      const hx = w.hw || 0, hz = w.hd || 0;
      const nExt = Math.abs(F.nx) * hx + Math.abs(F.nz) * hz;  // half extent along d
      const tExt = Math.abs(F.tx) * hx + Math.abs(F.tz) * hz;  // half extent along l
      let face, c, hw;
      // n: where the pane stands across the wall (its depth in the reveal)
      let n;
      if (nExt < tExt) { face = p.d < F.D / 2 ? "d0" : "d1"; c = p.l; hw = tExt; n = p.d; }
      else { face = p.l < 0 ? "l-" : "l+"; c = p.d; hw = nExt; n = p.l; }
      const key = face + ":" + Math.round(c * 20);
      const g = byKey[key];
      if (g) { g.yb = Math.min(g.yb, yb); g.yt = Math.max(g.yt, yt); g.hw = Math.max(g.hw, hw); }
      else { byKey[key] = { face: face, c: c, hw: hw, yb: yb, yt: yt, n: n }; out.push(byKey[key]); }
    }
    out.sort(function (a, b2) { return a.face < b2.face ? -1 : a.face > b2.face ? 1 : a.c - b2.c; });
    return out;
  }
  // slide a partition line that meets `face` off any glass (to the nearest pier)
  function stateSnap(F, face, c) {
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (let i = 0; i < F.wins.length; i++) {
        const w = F.wins[i];
        if (w.face !== face) continue;
        const a = w.c - w.hw - 0.14, b2 = w.c + w.hw + 0.14;
        if (c > a && c < b2) { c = (c - a < b2 - c) ? a : b2; moved = true; }
      }
      if (!moved) break;
    }
    return c;
  }
  function stateWinsOn(F, face, c0, c1) {
    const out = [];
    for (let i = 0; i < F.wins.length; i++) {
      const w = F.wins[i];
      if (w.face === face && w.c + w.hw > c0 + 0.05 && w.c - w.hw < c1 - 0.05) out.push(w);
    }
    return out;
  }

  /* ---- THE STATE WALL -------------------------------------------------------
     A full-height solid partition on the line d = at (axis "d", running along
     l from..to) or l = at (axis "l", running along d). `openings`:
       { c, w, leaf: true|false, h, label, swing: +1|-1, id }
     A leaf opening gets a real door (stateDoor); a leafless one is an arch.
     Every opening is cased on both faces. The wall is filed on F.walls so the
     rooms either side can run their trim to it and stop at its openings. */
  function stateWall(F, axis, at, from, to, openings, o) {
    o = o || {};
    const lo = Math.min(from, to), hi = Math.max(from, to);
    if (hi - lo < 0.2) return null;
    const col = o.col != null ? o.col : SP.ivory, casing = o.casing != null ? o.casing : SP.cream;
    const T = o.t || ST_T, H = F.CL;
    const ops = (openings || []).filter(function (op) { return op && op.c - op.w / 2 > lo + 0.05 && op.c + op.w / 2 < hi - 0.05; })
      .sort(function (a, b2) { return a.c - b2.c; });
    // THE PLAN WALL IS THE STRUCTURE, THE FINISH IS ITS FACE. The solid box
    // keeps the wall's full thickness (its collider, the navigator's wall);
    // what is DRAWN stands WALL_INSET inside both faces, inside each opening's
    // jambs and above its head, so the plaster skin, the reveal lining and the
    // soffit the fit-out lays never share a depth with it (they did, 4-6 mm
    // apart: the stair-stepped flicker on the iPad). It casts: a wall the sun
    // shines through lit every room behind it in window-shaped patches.
    const seg = function (a, c, y0, y1, openA, openC, head) {
      if (c - a < 0.02) return;
      const sh = { d0: 0, d1: 0, l0: 0, l1: 0, y0: head ? WALL_INSET : 0, y1: 0 };
      if (axis === "d") { sh.d0 = sh.d1 = WALL_INSET; sh.l0 = openA ? WALL_INSET : 0; sh.l1 = openC ? WALL_INSET : 0; }
      else { sh.l0 = sh.l1 = WALL_INSET; sh.d0 = openA ? WALL_INSET : 0; sh.d1 = openC ? WALL_INSET : 0; }
      // (los: a look and a round stop at it too. It held a body and nothing else: guards shot through it, and a man was seen from the next room.)
      const o2 = { cast: true, solid: true, los: true, inner: true, shrink: frameShrink(F, sh) };
      if (axis === "d") F.box(at, (a + c) / 2, y0, y1, T, c - a, col, o2);
      else F.box((a + c) / 2, at, y0, y1, c - a, T, col, o2);
      WALL_TALLY.solid++;
    };
    let cur = lo, curOpen = false;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      const a = op.c - op.w / 2, c = op.c + op.w / 2;
      seg(cur, a, 0, H, curOpen, true);
      curOpen = true;
      const oh = op.h || (op.leaf ? DOOR_H : Math.min(H - 0.5, 3.0));
      op.h = oh;
      seg(a, c, oh, H, false, false, true);          // the header over it
      stateOpening(F, axis === "d" ? F.P(at, op.c) : F.P(op.c, at),
        axis === "d" ? Math.abs(F.tx) > 0.5 : Math.abs(F.nx) > 0.5, op.w, oh, T,
        op.leaf ? (op.w >= 1.6 ? "pair" : "door") : "arch", op.label);
      cur = c;
      stateCasing(F, axis, at, T, a, c, oh, op, casing);
      if (op.leaf) stateDoor(F, axis, at, op);
    }
    seg(cur, hi, 0, H, curOpen, false);
    const rec = { axis: axis, at: at, from: lo, to: hi, t: T, ops: ops };
    F.walls.push(rec);
    return rec;
  }

  /* ---- THE CASING: an opening framed from OUTSIDE its width ----------------
     The opening a..c (along the wall, axis/at, thickness T, head oh) keeps its
     clear width: nothing here is drawn between a and c above the floor. On
     each face: an architrave (12 cm, 2.6 cm proud) with a back band at its
     outer edge, a plinth block at its foot that the skirting dies into, a head
     with its back band, and over a grand opening a cornice cap. In the
     opening: the reveal lined (8 mm boards on the wall's two end faces and
     its soffit), and a marble threshold flush with the finished floor. */
  function stateCasing(F, axis, at, T, a, c, oh, op, casing) {
    const kind = "paint", col = casing === SP.cream ? PAINT_WOOD : casing;
    const W = c - a, mid = (a + c) / 2;
    // put(n0, n1 along the normal from the wall line, a0, a1 along the run, y0, y1)
    const put = function (k, n0, n1, a0, a1, y0, y1, cc, mask) {
      if (axis === "d") F.fbox(k, at + (n0 + n1) / 2, (a0 + a1) / 2, y0, y1, Math.abs(n1 - n0), a1 - a0, cc, mask);
      else F.fbox(k, (a0 + a1) / 2, at + (n0 + n1) / 2, y0, y1, a1 - a0, Math.abs(n1 - n0), cc, mask);
    };
    for (const s of [-1, 1]) {
      const f0 = s * T / 2;                        // the wall's face on this side
      const n = function (p) { return f0 + s * p; };
      // the back (against the plaster) never shows
      const back = axis === "d" ? F.nbit(-s, 0) : F.nbit(0, -s);
      const m = 63 & ~back, mj = m & ~12;          // a jamb's ends are in its plinth and its head
      // Every piece meets the next at a joint, never laps over it: the jambs
      // stand on their plinth blocks and stop under the head, the back bands
      // stop under the head's band (two faces of one colour lapped a few mm
      // apart flickered in the bake's two shades).
      for (const e of [-1, 1]) {
        const j0 = e < 0 ? a - 0.12 : c, j1 = e < 0 ? a : c + 0.12;           // the architrave, outside the opening
        const b0 = e < 0 ? a - 0.15 : c + 0.12, b1 = e < 0 ? a - 0.12 : c + 0.15; // its back band
        put(kind, n(0), n(0.026), j0, j1, 0.26, oh, col, mj);
        put(kind, n(0), n(0.038), b0, b1, 0.26, oh + 0.12, col, mj);
        // the plinth block: taller than the skirting, a hair prouder than the casing
        put(kind, n(0), n(0.042), e < 0 ? a - 0.155 : c, e < 0 ? a : c + 0.155, 0, 0.26, col, m);
      }
      put(kind, n(0), n(0.026), a - 0.12, c + 0.12, oh, oh + 0.12, col, m);       // head
      put(kind, n(0), n(0.038), a - 0.15, c + 0.15, oh + 0.12, oh + 0.15, col, m); // its back band
      if (op.grand) {
        // a cornice cap: frieze, then a projecting moulding
        put(kind, n(0), n(0.05), a - 0.2, c + 0.2, oh + 0.15, oh + 0.30, col, m);
        put(kind, n(0), n(0.10), a - 0.28, c + 0.28, oh + 0.30, oh + 0.36, col, m);
      }
    }
    // the reveal: the two end faces of the wall and its soffit, lined
    const half = T / 2 + 0.002;
    for (const e of [-1, 1]) {
      const r0 = e < 0 ? a : c - 0.008, r1 = e < 0 ? a + 0.008 : c;
      // only the face looking into the opening shows
      put(kind, -half, half, r0, r1, 0, oh, col, axis === "d" ? F.nbit(0, -e) : F.nbit(-e, 0));
    }
    put(kind, -half, half, a, c, oh - 0.008, oh, col, 8);
    // the threshold: a marble saddle across the opening, flush with the floor
    put("marble", -T / 2, T / 2, a, c, 0.004, FIN_FLOOR + 0.006, 0xd9d3c6);
  }

  /* ---- THE STATE DOOR — a unit door that is not locked --------------------
     The ONE interior door system in the city is the unit door above (flats:
     a leaf with a collider, E to open, the collider leaves when it opens).
     A room of state is the same leaf with `free` set: nobody needs a key to
     open the Cabinet Room, and it swings on its hinge to the `swing` side. */
  function stateDoor(F, axis, at, op) {
    const w = op.w;
    const p = axis === "d" ? F.P(at, op.c) : F.P(op.c, at);
    // does the wall run along local x?
    const runX = axis === "d" ? Math.abs(F.tx) > 0.5 : Math.abs(F.nx) > 0.5;
    // the hinge: the low-c jamb; the leaf swings to the `swing` side
    // (+1 = toward +d / +l). In world terms the wall runs along r and its
    // normal is m (both unit, axis-aligned in this kit's frames).
    const sw = op.swing || 1;
    const rX = axis === "d" ? F.tx : F.nx, rZ = axis === "d" ? F.tz : F.nz;
    const mX = axis === "d" ? F.nx : F.tx, mZ = axis === "d" ? F.nz : F.tz;
    const d = freeDoorway(F.h, F.Y, p.x, p.z, runX, w, DOOR_H, SP.walnut,
      -Math.sign(runX ? rX : rZ) || -1, (Math.sign(runX ? mZ : mX) || 1) * sw, op.label, F.k);
    if (!d) return null;
    // a house of state's doors are painted joinery, like their casings
    d.style = "state"; if (d.pair) d.pair.style = "state";
    if (op.id) d.id = op.id;
    F.doors.push(d);
    if (d.pair) F.doors.push(d.pair);
    return d;
  }

  /* ---- A ROOM ---------------------------------------------------------------
     room: { key, name, d0, d1, l0, l1, floor: hex, rug?, wains?, rail, crown,
             coffer, ceil (tint) }
     Draws the floor field, the trim on every wall this plan (or the shell)
     put round it, the windows on its facade walls, and files the ceiling +
     light for the lazy fit-out. */
  function stateRoom(F, room) {
    const d0 = room.d0, d1 = room.d1, l0 = room.l0, l1 = room.l1;
    if (!(d1 - d0 > 0.8) || !(l1 - l0 > 0.8)) return room;
    // 1. the floor field, face to face, 0.8..1.4 cm over the slab. The shaft
    // and the landing mouth are left to the stair (a field over a stairwell
    // is the old "floor over the hole"). The finish lays the real floor on it.
    stateField(F, d0, d1, l0, l1, room.floor != null ? room.floor : SP.marble, true);
    // 2. the walls' finish: skins, panelling, skirting, rails, crown. Laid
    // at stateOut, once everything that hangs on a wall has said where it is
    F.trimRooms.push(room);
    // 3. windows
    const faces = [["d0", d0 < 0.05, l0, l1], ["d1", d1 > F.D - 0.05, l0, l1], ["l-", l0 < -F.half + 0.05, d0, d1], ["l+", l1 > F.half - 0.05, d0, d1]];
    for (let i = 0; i < faces.length; i++) {
      if (!faces[i][1]) continue;
      const fc = faces[i][0];
      const ws = stateWinsOn(F, fc, faces[i][2], faces[i][3]).filter(function (w) {
        const d = fc === "d0" ? 0.3 : fc === "d1" ? F.D - 0.3 : w.c, l = fc === "l-" ? -F.half + 0.3 : fc === "l+" ? F.half - 0.3 : w.c;
        return !stateInHole(F, d, l, w.hw + 0.3);
      });
      stateWindowRun(F, fc, ws, room);
    }
    // 4. the ceiling for the fit-out pass (plaster plane + baked light)
    const R = F.rect(d0, d1, l0, l1);
    F.fitRooms.push({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, tint: room.ceil != null ? room.ceil : 0xf6f1e6 });
    room.rectL = R;
    F.rooms.push(room);
    STATE_ROOMS.push({ key: room.key, name: room.name, b: F.b, floorY: F.Y,
      x0: F.h.ox + R.x0, x1: F.h.ox + R.x1, z0: F.h.oz + R.z0, z1: F.h.oz + R.z1 });
    return room;
  }
  // a floor field, split round any hole it would cover. The eager field is
  // the floor the street sees through the glass; `fin` lays the real one
  // (parquet, marble with its border, tile, carpet) 3 mm over it.
  function stateField(F, d0, d1, l0, l1, col, fin) {
    const cut = [{ d0: d0, d1: d1, l0: l0, l1: l1 }];
    const holes = F.holes.filter(function (H) { return !H.levels || H.levels.indexOf(F.k) >= 0 || F.k === 0; });
    for (let i = 0; i < holes.length; i++) {
      const H = holes[i];
      for (let j = cut.length - 1; j >= 0; j--) {
        const c = cut[j];
        if (H.d1 <= c.d0 || H.d0 >= c.d1 || H.l1 <= c.l0 || H.l0 >= c.l1) continue;
        cut.splice(j, 1);
        if (H.d0 > c.d0) cut.push({ d0: c.d0, d1: H.d0, l0: c.l0, l1: c.l1 });
        if (H.d1 < c.d1) cut.push({ d0: H.d1, d1: c.d1, l0: c.l0, l1: c.l1 });
        const a = Math.max(c.d0, H.d0), b2 = Math.min(c.d1, H.d1);
        if (H.l0 > c.l0) cut.push({ d0: a, d1: b2, l0: c.l0, l1: H.l0 });
        if (H.l1 < c.l1) cut.push({ d0: a, d1: b2, l0: H.l1, l1: c.l1 });
      }
    }
    const ff = floorFinish(col);
    for (let i = 0; i < cut.length; i++) {
      const c = cut[i];
      // the eager field only where nothing finishes it (the finish is the floor)
      if (!fin) { F.box((c.d0 + c.d1) / 2, (c.l0 + c.l1) / 2, FIELD_B, FIELD_T, c.d1 - c.d0, c.l1 - c.l0, col); continue; }
      // a marble hall gets its border: a 40 cm band of darker stone round the
      // field, as a laid floor has (only where the cut is the room's own edge)
      const B = ff.border != null && c.d1 - c.d0 > 3 && c.l1 - c.l0 > 3 ? 0.4 : 0;
      if (!B) { F.fplane(ff.kind, c.d0, c.d1, c.l0, c.l1, FIN_FLOOR, ff.tint); continue; }
      F.fplane(ff.kind, c.d0 + B, c.d1 - B, c.l0 + B, c.l1 - B, FIN_FLOOR, ff.tint);
      F.fplane(ff.kind, c.d0, c.d0 + B, c.l0, c.l1, FIN_FLOOR, ff.border);
      F.fplane(ff.kind, c.d1 - B, c.d1, c.l0, c.l1, FIN_FLOOR, ff.border);
      F.fplane(ff.kind, c.d0 + B, c.d1 - B, c.l0, c.l0 + B, FIN_FLOOR, ff.border);
      F.fplane(ff.kind, c.d0 + B, c.d1 - B, c.l1 - B, c.l1, FIN_FLOOR, ff.border);
    }
  }
  // A RUG: rings of weave laid inside one another on the finished floor, topping
  // out at RUG_T (2 cm, the floor law's ceiling): the border `bw` wide, a line of
  // the field, the pale guard stripe a woven rug has, the field. ONE FACE at every
  // point: the stripe used to lie ON the field with its top in the field's own
  // plane, and red and cream took turns pixel by pixel as you walked
  // (tools/flicker-check.mjs).
  function stateRug(F, d, l, dd, ll, col, border, bw) {
    const y0 = FIN_FLOOR - 0.0005, field = finLift(col, 0.12), TOP = 4;
    if (border == null) { F.fbox("rug", d, l, y0, RUG_T, dd, ll, field); return; }
    const ring = function (w, tint, rim) {
      const e = rim ? F.nbit(0, 1) | F.nbit(0, -1) : 0;
      F.fbox("rug", d - dd / 2 + w / 2, l, y0, RUG_T, w, ll, tint, TOP | (rim ? e | F.nbit(-1, 0) : 0));
      F.fbox("rug", d + dd / 2 - w / 2, l, y0, RUG_T, w, ll, tint, TOP | (rim ? e | F.nbit(1, 0) : 0));
      F.fbox("rug", d, l - ll / 2 + w / 2, y0, RUG_T, dd - 2 * w, w, tint, TOP | (rim ? F.nbit(0, -1) : 0));
      F.fbox("rug", d, l + ll / 2 - w / 2, y0, RUG_T, dd - 2 * w, w, tint, TOP | (rim ? F.nbit(0, 1) : 0));
      dd -= 2 * w; ll -= 2 * w;
    };
    ring(bw == null ? 0.22 : bw, finLift(border, 0.1), true);
    if (dd > 0.46 && ll > 0.46) { ring(0.0125, field); ring(0.035, finLift(border, 0.45)); }
    F.fbox("rug", d, l, y0, RUG_T, dd, ll, field, TOP);
  }

  /* ---- THE WALLS' FINISH: skin, skirting, panelling, rails, crown ----------
     Run along every edge of the room that has a wall on it: a facade (the
     shell's inner face) or a partition this plan drew. The SKIN stops exactly
     at every opening (the casing frames it from outside, the reveal is
     lined); the skirting, the dado and the rail stop at the casing; the crown
     runs over the doors. */
  // where a perpendicular wall meets the end of a run, the run stops at its face
  function stateEdgeInset(F, axis, at, end, dir) {
    let ins = 0;
    for (let i = 0; i < F.walls.length; i++) {
      const w = F.walls[i];
      if (w.axis === axis || !w.t || Math.abs(w.at - end) > 0.06) continue;
      if (at < w.from - 0.05 || at > w.to + 0.05) continue;
      ins = Math.max(ins, w.t / 2);
    }
    return dir * ins;
  }
  // the stair, the core and the landing mouth cut every trim run that meets them
  function stateHoleCuts(F, axis, face) {
    const cuts = [];
    const L = F.holes.concat(F.mouths);
    for (let i = 0; i < L.length; i++) {
      const H = L[i];
      if (H.levels && H.levels.indexOf(F.k) < 0 && F.k !== 0) continue;
      if (axis === "d") { if (face > H.d0 - 0.4 && face < H.d1 + 0.4) cuts.push({ a: H.l0 - 0.05, b: H.l1 + 0.05, yb: -1, yt: 99 }); }
      else if (face > H.l0 - 0.4 && face < H.l1 + 0.4) cuts.push({ a: H.d0 - 0.05, b: H.d1 + 0.05, yb: -1, yt: 99 });
    }
    return cuts;
  }
  // every edge: `cuts` (where the trims stop: an opening and its casing, a
  // window and its casing) and `xcuts` (where the SKIN stops: the opening
  // itself, the glass itself)
  function stateEdges(F, room) {
    const out = [];
    const E = [
      { axis: "d", at: room.d0, s: 1, from: room.l0, to: room.l1, face: "d0", ext: room.d0 < 0.05 },
      { axis: "d", at: room.d1, s: -1, from: room.l0, to: room.l1, face: "d1", ext: room.d1 > F.D - 0.05 },
      { axis: "l", at: room.l0, s: 1, from: room.d0, to: room.d1, face: "l-", ext: room.l0 < -F.half + 0.05 },
      { axis: "l", at: room.l1, s: -1, from: room.d0, to: room.d1, face: "l+", ext: room.l1 > F.half - 0.05 },
    ];
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      if (e.ext) {
        const cuts = [], xcuts = [];
        const ws = stateWinsOn(F, e.face, e.from, e.to);
        for (let j = 0; j < ws.length; j++) {
          // the trims stop at the window's casing (15.5 cm out, to its band
          // over the head); the skirting runs on under a sill, and stops at
          // the plinth blocks of a window that comes down to the floor
          const yb = ws[j].yb > 0.25 ? 0.23 : -1;
          cuts.push({ a: ws[j].c - ws[j].hw - 0.16, b: ws[j].c + ws[j].hw + 0.16, yb: yb, yt: ws[j].yt + 0.16 });
          xcuts.push({ a: ws[j].c - ws[j].hw, b: ws[j].c + ws[j].hw, yb: ws[j].yb, yt: ws[j].yt });
        }
        // the front door is a hole in the facade
        if (e.face === "d0" && Math.abs(F.doorL) < F.half) {
          cuts.push({ a: F.doorL - 1.1, b: F.doorL + 1.1, yb: 0, yt: 3 });
          xcuts.push({ a: F.doorL - 1.1, b: F.doorL + 1.1, yb: -1, yt: 3 });
        }
        const hc = stateHoleCuts(F, e.axis, e.at);
        for (let j = 0; j < hc.length; j++) { cuts.push(hc[j]); xcuts.push(hc[j]); }
        const a0 = e.from + stateEdgeInset(F, e.axis, e.at, e.from, 1), a1 = e.to + stateEdgeInset(F, e.axis, e.at, e.to, -1);
        out.push({ axis: e.axis, face: e.at, s: e.s, runs: [[a0, a1]], cuts: cuts, xcuts: xcuts, ext: true });
        continue;
      }
      for (let j = 0; j < F.walls.length; j++) {
        const w = F.walls[j];
        if (w.axis !== e.axis || Math.abs(w.at - e.at) > 0.06) continue;
        const a = Math.max(e.from, w.from), b2 = Math.min(e.to, w.to);
        if (b2 - a < 0.3) continue;
        const cuts = [], xcuts = [];
        for (let k = 0; k < w.ops.length; k++) {
          const op = w.ops[k];
          // the casing's outer edge is 15.5 cm off the opening (the plinth)
          cuts.push({ a: op.c - op.w / 2 - 0.16, b: op.c + op.w / 2 + 0.16, yb: 0, yt: op.h + 0.2 });
          xcuts.push({ a: op.c - op.w / 2, b: op.c + op.w / 2, yb: -1, yt: op.h });
        }
        const fc = w.at + e.s * w.t / 2;
        const hc = stateHoleCuts(F, e.axis, fc);
        for (let q = 0; q < hc.length; q++) { cuts.push(hc[q]); xcuts.push(hc[q]); }
        const a0 = a + stateEdgeInset(F, e.axis, fc, a, 1), a1 = b2 + stateEdgeInset(F, e.axis, fc, b2, -1);
        // a wall another file draws (t 0: the stair hall, the core, the Sit
        // Room) is skinned and trimmed like ours: it is this room's wall
        // two walls that go on from each other in one plane are one wall to whoever trims it (each stopped short, as at a corner)
        const on = out.find(function (o) { return o.axis === e.axis && o.s === e.s && !o.ext && Math.abs(o.face - fc) < 0.004 && (Math.abs(o.runs[0][1] - a0) < 0.03 || Math.abs(o.runs[0][0] - a1) < 0.03); });
        if (on) { on.runs[0] = [Math.min(on.runs[0][0], a0), Math.max(on.runs[0][1], a1)]; on.cuts = on.cuts.concat(cuts); on.xcuts = on.xcuts.concat(xcuts); continue; }
        out.push({ axis: e.axis, face: fc, s: e.s, runs: [[a0, a1]], cuts: cuts, xcuts: xcuts, ext: false });
      }
    }
    return out;
  }
  // the runs of an edge left after the cuts whose height band meets [y0, y1]
  function stateRunsOf(e, list, y0, y1, cutAll) {
    let runs = e.runs.slice();
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!cutAll && (c.yt <= y0 || c.yb >= y1)) continue;
      const next = [];
      for (let j = 0; j < runs.length; j++) {
        const r0 = runs[j][0], r1 = runs[j][1];
        if (c.b <= r0 || c.a >= r1) { next.push(runs[j]); continue; }
        if (c.a > r0) next.push([r0, c.a]);
        if (c.b < r1) next.push([c.b, r1]);
      }
      runs = next;
    }
    return runs;
  }
  // one finish run along an edge: `proud` off the wall face, kind/colour,
  // split into pieces no longer than `seg` (the baked light pools need the
  // vertices), drawn face-out with no back
  function stateRun(F, e, y0, y1, proud, kind, col, opt) {
    opt = opt || {};
    const runs = stateRunsOf(e, opt.exact ? e.xcuts : e.cuts, y0, y1, opt.cutAll);
    const seg = opt.seg || 99;
    const back = e.axis === "d" ? F.nbit(-e.s, 0) : F.nbit(0, -e.s);
    const mask = opt.mask != null ? opt.mask : (63 & ~back);
    const face = e.face + e.s * ((opt.inset || 0) + proud / 2);
    // AT A CORNER the two walls' trims butt: a run along d (axis "l") stops
    // at the face of the same trim on the wall across its end (they lapped
    // over each other in the corner, two faces of one moulding a hair apart)
    const c0 = e.runs[0][0], c1 = e.runs[0][1], butt = e.axis === "l" && !opt.noButt ? proud + (opt.inset || 0) : 0;
    for (let j = 0; j < runs.length; j++) {
      const a = runs[j][0] === c0 ? runs[j][0] + butt : runs[j][0], b2 = runs[j][1] === c1 ? runs[j][1] - butt : runs[j][1];
      if (b2 - a < (opt.min || 0.06)) continue;
      const n = Math.max(1, Math.ceil((b2 - a) / seg)), st = (b2 - a) / n;
      for (let q = 0; q < n; q++) {
        const lap = opt.lap || 0, c0 = a + st * q - lap, c1 = a + st * (q + 1) + lap;
        if (e.axis === "d") F.fbox(kind, face, (c0 + c1) / 2, y0 - lap, y1 + lap, proud, c1 - c0, col, mask);
        else F.fbox(kind, (c0 + c1) / 2, face, y0 - lap, y1 + lap, c1 - c0, proud, col, mask);
      }
    }
    return runs;
  }
  // THE SKIN: painted plaster over the wall face from floor to ceiling, cut
  // at each opening and each pane. The height is split at every cut's head
  // and sill so the wall over a door and under a window is still plastered.
  function stateSkin(F, e, col) {
    const ys = [0, F.CL];
    for (let i = 0; i < e.xcuts.length; i++) {
      const c = e.xcuts[i];
      if (c.yb > 0 && c.yb < F.CL) ys.push(c.yb);
      if (c.yt > 0 && c.yt < F.CL) ys.push(c.yt);
    }
    ys.sort(function (p, q) { return p - q; });
    for (let i = 0; i < ys.length - 1; i++) {
      const y0 = ys[i], y1 = ys[i + 1];
      if (y1 - y0 < 0.01) continue;
      stateRun(F, e, y0, y1, 0.006, "plaster", col, { exact: true, lap: 0.001, seg: 2.2, min: 0.02, mask: e.axis === "d" ? F.nbit(e.s, 0) : F.nbit(0, e.s) });      // (lap: edge on edge the wall showed a dotted crack at every door's height)
    }
  }
  function stateTrim(F, room) {
    const edges = stateEdges(F, room);
    // what hangs on each edge stops its trims (never its plaster: it hangs ON that)
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      for (let j = 0; j < F.mounts.length; j++) {
        const m = F.mounts[j];
        if (m.axis !== e.axis || m.s !== e.s || Math.abs(m.face - e.face) > 0.03) continue;
        const yb = m.trims === "all" ? -1 : m.y0 - F.Y - 0.02, yt = m.trims === "all" ? 99 : m.y1 - F.Y + 0.02;
        e.cuts.push({ a: m.a0 - 0.02, b: m.a1 + 0.02, yb: yb, yt: yt, mount: true });
      }
    }
    const ff = floorFinish(room.floor != null ? room.floor : SP.marble);
    const paint = roomPaint(room);
    // skirting: marble in a marble hall, else the joinery's paint (a room
    // that names one keeps it: the gym's black, a bath's marble)
    const skirtCol = room.skirt != null ? room.skirt : (ff.kind === "marble" ? 0xb4ab9b : PAINT_WOOD);
    const skirtKind = room.skirt === SP.marble || (room.skirt == null && ff.kind === "marble") ? "marble" : "paint";
    const railC = room.rail !== undefined ? room.rail : SP.cream;
    const crown = room.crown != null ? room.crown : SP.cream;
    const crownCol = crown === SP.cream ? PAINT_WOOD : crown;
    const wains = room.wains;
    const wainsKind = wains === SP.walnut ? "veneer" : "paint";
    const wainsCol = wains === SP.walnut ? 0x9a6a46 : wains === SP.cream ? PAINT_WOOD : wains != null ? finLift(wains, 0.35) : null;
    // the formal rooms: the upper wall is panelled in picture-frame mouldings
    const formal = wains != null && room.rail !== null;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      stateSkin(F, e, paint);
      // skirting: a 20 cm board with a moulded top
      stateRun(F, e, 0, 0.20, 0.020, skirtKind, skirtCol);
      stateRun(F, e, 0.20, 0.225, 0.028, skirtKind, skirtCol);
      if (railC != null) {
        if (wains != null) {
          // panelled dado: the board, then raised fields in bolection frames
          const runs = stateRun(F, e, 0.225, 0.905, 0.012, wainsKind, wainsCol);
          for (let j = 0; j < runs.length; j++) {
            const a = runs[j][0], b2 = runs[j][1], n = Math.max(1, Math.floor((b2 - a) / 1.15));
            const step = (b2 - a) / n;
            for (let q = 0; q < n; q++) {
              const c = a + step * (q + 0.5), wdt = step - 0.22;
              if (wdt < 0.2) continue;
              statePanel(F, e, c, wdt, 0.33, 0.80, 0.012, wainsKind, wainsCol);
            }
          }
        }
        // the chair rail: a moulded rail with a bead under it
        stateRun(F, e, 0.92, 0.975, 0.034, wains === SP.walnut ? "veneer" : "paint", wains === SP.walnut ? wainsCol : PAINT_WOOD);
        stateRun(F, e, 0.905, 0.92, 0.022, wains === SP.walnut ? "veneer" : "paint", wains === SP.walnut ? wainsCol : PAINT_WOOD);
      }
      if (formal) {
        // the upper wall in picture-frame panels, painted with the wall
        const y0 = 1.25, y1 = F.CL - 0.62;
        if (y1 - y0 > 0.8) {
          const runs = stateRunsOf(e, e.cuts, y0, y1);
          for (let j = 0; j < runs.length; j++) {
            const a = runs[j][0], b2 = runs[j][1];
            if (b2 - a < 0.9) continue;
            const n = Math.max(1, Math.round((b2 - a) / 1.9)), step = (b2 - a) / n;
            for (let q = 0; q < n; q++) statePanel(F, e, a + step * (q + 0.5), step - 0.4, y0, y1, 0.006, "paint", finLift(paint, 0.25), true);
          }
        }
      }
      // the crown: a cove at the ceiling, a frieze band, a bead under it
      stateRun(F, e, F.CL - 0.22, F.CL, 0.15, "paint", crownCol, { cutAll: false });
      stateRun(F, e, F.CL - 0.30, F.CL - 0.22, 0.075, "paint", crownCol);
      stateRun(F, e, F.CL - 0.34, F.CL - 0.30, 0.045, "paint", crownCol);
    }
  }
  // one moulded panel on an edge: a raised field and its frame (four rails),
  // centred at c along the run, wdt wide, y0..y1, `proud` off the wall
  // (`flat`: only the frame — a picture-frame moulding on painted plaster)
  function statePanel(F, e, c, wdt, y0, y1, proud, kind, col, flat) {
    if (wdt < 0.2 || y1 - y0 < 0.2) return;
    const back = e.axis === "d" ? F.nbit(-e.s, 0) : F.nbit(0, -e.s);
    const m = 63 & ~back, base = e.face + e.s * 0.012;
    const put = function (pp, a0, a1, yy0, yy1) {
      const n = base + e.s * pp / 2;
      if (e.axis === "d") F.fbox(kind, n, (a0 + a1) / 2, yy0, yy1, pp, a1 - a0, col, m);
      else F.fbox(kind, (a0 + a1) / 2, n, yy0, yy1, a1 - a0, pp, col, m);
    };
    const a0 = c - wdt / 2, a1 = c + wdt / 2, f = 0.035, pf = proud + 0.012;
    if (!flat) put(proud, a0 + f, a1 - f, y0 + f, y1 - f);            // the raised field
    put(pf, a0, a1, y0, y0 + f);                                       // the frame
    put(pf, a0, a1, y1 - f, y1);
    put(pf, a0, a0 + f, y0 + f, y1 - f);
    put(pf, a1 - f, a1, y0 + f, y1 - f);
  }
  // a coffered ceiling: beams both ways on `bay`, clear of the crown, each
  // with a bed moulding along both its edges and a rosette in every coffer
  function stateCoffers(F, d0, d1, l0, l1, bay, col) {
    col = col != null && col !== SP.cream ? col : PAINT_WOOD;
    const a0 = d0 + 0.5, a1 = d1 - 0.5, b0 = l0 + 0.5, b1 = l1 - 0.5;
    if (a1 - a0 < 1 || b1 - b0 < 1) return;
    const nd = Math.max(1, Math.round((a1 - a0) / bay)), nl = Math.max(1, Math.round((b1 - b0) / bay));
    const top = F.CL, bot = F.CL - 0.22;
    // the beams along d run through; the beams along l are framed BETWEEN
    // them (and so are the bed mouldings), so no two pieces lap at a crossing
    const DS = [], LS = [];
    for (let i = 1; i < nd; i++) DS.push(a0 + (a1 - a0) * i / nd);
    for (let j = 1; j < nl; j++) LS.push(b0 + (b1 - b0) * j / nl);
    const spans = function (lo, hi, at, half) {
      const out = []; let c = lo;
      for (let i = 0; i < at.length; i++) { if (at[i] - half - c > 0.02) out.push([c, at[i] - half]); c = at[i] + half; }
      if (hi - c > 0.02) out.push([c, hi]);
      return out;
    };
    for (let i = 0; i < DS.length; i++) {
      const dd = DS[i];
      F.fbox("paint", dd, (b0 + b1) / 2, bot, top, 0.24, b1 - b0, col);
      // its bed mouldings stop at the crossing beams' mouldings
      const sp = spans(b0, b1, LS, 0.16);
      for (const e of [-1, 1]) for (let k = 0; k < sp.length; k++)
        F.fbox("paint", dd + e * 0.14, (sp[k][0] + sp[k][1]) / 2, bot + 0.1, bot + 0.16, 0.04, sp[k][1] - sp[k][0], col);
    }
    for (let j = 0; j < LS.length; j++) {
      const ll = LS[j];
      const sp = spans(a0, a1, DS, 0.12);
      for (let k = 0; k < sp.length; k++) {
        F.fbox("paint", (sp[k][0] + sp[k][1]) / 2, ll, bot, top, sp[k][1] - sp[k][0], 0.24, col);
        for (const e of [-1, 1]) F.fbox("paint", (sp[k][0] + sp[k][1]) / 2, ll + e * 0.14, bot + 0.1, bot + 0.16, sp[k][1] - sp[k][0], 0.04, col);
      }
    }
    for (let i = 0; i < nd; i++) for (let j = 0; j < nl; j++) {
      const dd = a0 + (a1 - a0) * (i + 0.5) / nd, ll = b0 + (b1 - b0) * (j + 0.5) / nl;
      F.fbox("plaster", dd, ll, top - 0.04, top, 0.36, 0.36, 0xfbf8f0);
      F.fbox("paint", dd, ll, top - 0.07, top - 0.04, 0.16, 0.16, 0xd8c39a);
    }
  }
  /* A CHANDELIER on (d, l), the real thing: a plaster ceiling rose, a brass
     canopy and stem, a turned brass column, a ring of eight arms (turned on
     the 45s) each with a cup, a candle sleeve and a lit flame bulb, an upper
     ring of four smaller ones, crystal drops hung from the ring, a finial.
     Its light is BAKED at the candles (no real light: r128 recompiles every
     material when the light count changes). Lowest point 2.4 m over the floor. */
  function stateChandelier(F, d, l, size, room) {
    size = size || 1.0;
    const top = F.CL - CEIL_FIN, low = Math.max(2.45, F.CL - 1.15);
    const p = F.P(d, l), BR = 0xc9a45a, BRD = 0xa9853f, CANDLE = 0xf4efe2, LIT = 0xfff1cf, XTAL = 0xe6f0ff;
    const cyl = function (kind, x, z, y0, y1, dia, col, caps) { finPrim(F, kind, FIN_CYL, x, y0, y1, z, dia, dia, 0, col, caps); };
    const drop = function (x, z, y0, y1, dia) { finPrim(F, "glass", FIN_OCT, x, y0, y1, z, dia, dia, Math.PI / 4, XTAL); };
    // the ceiling rose: a moulded plaster disc, a ring round it, a boss
    cyl("plaster", p.x, p.z, top - 0.045, top + 0.01, 0.66 * size, 0xfbf8f0, 8);
    cyl("plaster", p.x, p.z, top - 0.065, top - 0.045, 0.5 * size, 0xfbf8f0, 8);
    cyl("paint", p.x, p.z, top - 0.09, top - 0.065, 0.2 * size, 0xd8c39a, 8);
    // the canopy and the chain-stem down to the body
    cyl("flat", p.x, p.z, top - 0.17, top - 0.09, 0.11, BR, 8);
    cyl("flat", p.x, p.z, low + 0.74, top - 0.17, 0.016, BRD, 0);
    // THE BODY, turned: a neck, an urn, a collar, the arm hub, a stem, a ball finial
    cyl("flat", p.x, p.z, low + 0.66, low + 0.74, 0.045, BR, 12);
    cyl("flat", p.x, p.z, low + 0.52, low + 0.66, 0.10 * size + 0.02, BR, 12);
    cyl("flat", p.x, p.z, low + 0.47, low + 0.52, 0.06, BRD, 12);
    cyl("flat", p.x, p.z, low + 0.27, low + 0.33, 0.20 * size, BR, 12);
    cyl("flat", p.x, p.z, low + 0.33, low + 0.47, 0.035, BR, 0);
    cyl("flat", p.x, p.z, low + 0.12, low + 0.27, 0.04, BR, 0);
    finPrim(F, "flat", FIN_OCT, p.x, low + 0.05, low + 0.12, p.z, 0.07, 0.07, 0, BR);
    drop(p.x, p.z, low - 0.06, low + 0.05, 0.035);
    // ARMS: a fine brass arm out from the hub, a riser, a drip pan, a cup, a
    // candle sleeve and its flame; a crystal drop hung from every pan
    const arms = function (n, R, y, yaw0, sleeve) {
      for (let i = 0; i < n; i++) {
        const a = yaw0 + i * 2 * Math.PI / n, cx = Math.cos(a), sz = Math.sin(a);
        const r0 = 0.09 * size;
        finPrim(F, "flat", FIN_HCYL, p.x + cx * (r0 + R) / 2, y - 0.008, y + 0.008, p.z + sz * (r0 + R) / 2, R - r0, 0.016, -a, BR, 0, 8);
        const qx = p.x + cx * R, qz = p.z + sz * R;
        cyl("flat", qx, qz, y - 0.012, y + 0.035, 0.018, BR, 0);                               // riser
        cyl("flat", qx, qz, y + 0.035, y + 0.043, 0.075, BR, 12);                               // drip pan
        cyl("flat", qx, qz, y + 0.043, y + 0.07, 0.036, BRD, 4);                                // cup
        cyl("paint", qx, qz, y + 0.07, y + 0.07 + sleeve, 0.024, CANDLE, 4);                    // the sleeve
        finPrim(F, "glow", FIN_OCT, qx, y + 0.075 + sleeve, y + 0.115 + sleeve, qz, 0.018, 0.018, 0, LIT);   // the flame bulb
        drop(qx + cx * 0.03, qz + sz * 0.03, y - 0.03, y + 0.03, 0.02);
        drop(qx + cx * 0.03, qz + sz * 0.03, y - 0.09, y - 0.035, 0.026);
      }
    };
    arms(8, 0.48 * size, low + 0.30, 0, 0.12);
    arms(4, 0.24 * size, low + 0.56, Math.PI / 4, 0.09);
    // the crystal swag round the hub: drops on a ring, a second ring lower
    for (let i = 0; i < 16; i++) {
      const a = (i + 0.5) * Math.PI / 8, r = 0.13 * size;
      drop(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, low + 0.19, low + 0.26, 0.022);
      if (i % 2 === 0) drop(p.x + Math.cos(a) * r * 0.62, p.z + Math.sin(a) * r * 0.62, low + 0.1, low + 0.17, 0.024);
    }
    F.lights++;
    F.fitLights.push({ x: p.x, z: p.z, y: F.Y + low + 0.45, r: 5.5 + 2.0 * size, i: 0.9, rect: room ? room.rectL || null : null });
  }
  // a quieter light for a private room: the fit-out's flush dome (ring, opal
  // bowl, finial) with its baked pool
  function stateDome(F, d, l, room) {
    F.lights++;
    const p = F.P(d, l);
    F.fitLights.push({ x: p.x, z: p.z, r: 5.0, i: 0.75, rect: room ? room.rectL || null : null, kind: "dome" });
  }
  // A WALL SCONCE: a brass back plate on the wall face, an arm, a candle and
  // its lit shade, and a small baked pool. (axis/face/s as stateFireplace)
  function stateSconce(F, axis, face, c, s, y, room) {
    stateMount(F, "sconce", axis, face, s, c - 0.055, c + 0.055, y - 0.13, y + 0.13, 0.19);
    const BR = 0xc9a45a, BRD = 0xa9853f;
    // n metres off the wall face, into the room
    const at = function (n) { return axis === "d" ? F.P(face + s * n, c) : F.P(c, face + s * n); };
    const wx = axis === "d" ? s * F.nx : s * F.tx, wz = axis === "d" ? s * F.nz : s * F.tz;
    const out = Math.atan2(-wz, wx);                 // a lying round's own x pointing into the room
    const cyl = function (kind, n, y0, y1, dia, col, caps) { const q = at(n); finPrim(F, kind, FIN_CYL, q.x, y0, y1, q.z, dia, dia, 0, col, caps); };
    // an oval brass escutcheon ON the plaster (its back on the skin's face)
    { const q = at(0.016); finPrim(F, "flat", FIN_HCYL, q.x, y - 0.13, y + 0.13, q.z, 0.02, 0.11, out, BR, 1, 16); }
    // the arm out to the candle, a riser, a drip pan, a cup, the candle and its flame
    { const q = at(0.088); finPrim(F, "flat", FIN_HCYL, q.x, y - 0.009, y + 0.009, q.z, 0.124, 0.018, out, BRD, 0, 8); }
    cyl("flat", 0.15, y - 0.012, y + 0.035, 0.018, BR, 0);
    cyl("flat", 0.15, y + 0.035, y + 0.043, 0.08, BR, 12);
    cyl("flat", 0.15, y + 0.043, y + 0.075, 0.038, BRD, 4);
    cyl("paint", 0.15, y + 0.075, y + 0.19, 0.024, 0xf4efe2, 4);
    { const q = at(0.15); finPrim(F, "glow", FIN_OCT, q.x, y + 0.195, y + 0.235, q.z, 0.018, 0.018, 0, 0xfff1cf); }
    const q = axis === "d" ? F.P(face + s * 0.25, c) : F.P(c, face + s * 0.25);
    F.fitLights.push({ x: q.x, z: q.z, y: F.Y + y + 0.15, r: 2.6, i: 0.4, rect: room ? room.rectL || null : null });
  }

  /* ---- A RUN OF WINDOWS on one facade wall of a room -----------------------
     Casing round each opening (a shared mullion where two openings touch), a
     stool and apron under it, and — in a room that wants them — curtains at
     the ends of the run with a pelmet over. The glass is the facade's. */
  function stateWindowRun(F, face, ws, room) {
    if (!ws.length) return;
    const onD = face === "d0" || face === "d1";
    const at = face === "d0" ? 0 : face === "d1" ? F.D : face === "l-" ? -F.half : F.half;
    const s = (face === "d0" || face === "l-") ? 1 : -1;       // into the room
    const casing = room.casing != null && room.casing !== SP.cream ? room.casing : PAINT_WOOD;
    const back = onD ? F.nbit(-s, 0) : F.nbit(0, -s), m = 63 & ~back;
    const put = function (kind, c, y0, y1, depth, off, width, col, mask) {
      const n = at + s * (off + depth / 2);
      if (onD) F.fbox(kind, n, c, y0, y1, depth, width, col, mask == null ? m : mask);
      else F.fbox(kind, c, n, y0, y1, width, depth, col, mask == null ? m : mask);
    };
    // the room's own faces along this wall: a partition at either end eats half its thickness
    const lo = (onD ? room.l0 : room.d0) + ST_T / 2, hi = (onD ? room.l1 : room.d1) - ST_T / 2;
    const drape = room.drape != null ? finLift(room.drape, 0.18) : null;
    let runStart = null;
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      // (its casing, 15 cm out from the glass, stays 2 cm off the room's side walls and their trims)
      const a = Math.max(lo + 0.17, w.c - w.hw), b2 = Math.min(hi - 0.17, w.c + w.hw);
      if (b2 - a < 0.3) continue;
      const c = (a + b2) / 2, wd = b2 - a;
      const prev = ws[i - 1], next = ws[i + 1];
      const joinPrev = prev && (w.c - w.hw) - (prev.c + prev.hw) < 0.2;
      const joinNext = next && (next.c - next.hw) - (w.c + w.hw) < 0.2;
      if (!joinPrev) runStart = a;
      const yb = Math.max(0.02, w.yb), yt = Math.min(F.CL - 0.4, w.yt);
      const stool = yb > 0.25;
      // THE DAYLIGHT through it: a soft cool source a pace inside the glass,
      // confined to this room (STATE_AMB above: the room's light comes from here)
      {
        const q = onD ? F.P(at + s * 0.9, c) : F.P(c, at + s * 0.9);
        const RR = F.rect(room.d0, room.d1, room.l0, room.l1);
        F.fitLights.push({ x: q.x, z: q.z, y: F.Y + (yb + yt) / 2, r: 4.8 + 0.6 * Math.min(2, wd), i: 0.42, c: 0xe9efff, rect: RR });
      }
      // where this opening's casing meets the next one's: halfway across the
      // pier (a joined run is ONE casing, its pieces butt, never lap)
      const L0 = joinPrev ? ((prev.c + prev.hw) + (w.c - w.hw)) / 2 : a - 0.12;
      const R0 = joinNext ? ((w.c + w.hw) + (next.c - next.hw)) / 2 : b2 + 0.12;
      // the architrave round the opening, a back band at its edge: the jambs
      // stand on the stool (or on plinth blocks at the floor) and stop under
      // the head; a joint between two openings is one pilaster
      const jy0 = stool ? yb : 0.26;
      if (!joinPrev) {
        put("paint", a - 0.06, jy0, yt, 0.026, 0, 0.12, casing);
        put("paint", a - 0.135, jy0, yt + 0.12, 0.036, 0, 0.03, casing);
        if (!stool) put("paint", a - 0.0775, 0, 0.26, 0.042, 0, 0.155, casing);
      }
      if (joinNext) put("paint", (b2 + R0) / 2 + (R0 - b2) / 2, jy0, yt, 0.03, 0, Math.max(0.02, 2 * (R0 - b2)), casing);
      else {
        put("paint", b2 + 0.06, jy0, yt, 0.026, 0, 0.12, casing);
        put("paint", b2 + 0.135, jy0, yt + 0.12, 0.036, 0, 0.03, casing);
        if (!stool) put("paint", b2 + 0.0775, 0, 0.26, 0.042, 0, 0.155, casing);
      }
      put("paint", (L0 + R0) / 2, yt, yt + 0.12, 0.026, 0, R0 - L0, casing);                 // head
      const B0 = joinPrev ? L0 : L0 - 0.03, B1 = joinNext ? R0 : R0 + 0.03;
      put("paint", (B0 + B1) / 2, yt + 0.12, yt + 0.15, 0.036, 0, B1 - B0, casing);          // its back band
      // THE REVEAL: the wall's thickness round the glass, lined in painted
      // boards from the inner face back to the pane (jambs, soffit, a sill board)
      const deep = w.n != null ? Math.abs(w.n - at) - 0.02 : 0;
      if (deep > 0.04 && deep < 1.2) {
        const runP = onD ? F.nbit(0, 1) : F.nbit(1, 0), runN = onD ? F.nbit(0, -1) : F.nbit(-1, 0);
        put("paint", w.c - w.hw + 0.004, yb, yt, deep, -deep, 0.008, casing, runP);
        put("paint", w.c + w.hw - 0.004, yb, yt, deep, -deep, 0.008, casing, runN);
        put("paint", w.c, yt - 0.008, yt, deep, -deep, 2 * w.hw, casing, 8);
        put("paint", w.c, yb, yb + 0.012, deep, -deep, 2 * w.hw, casing, 4);
      }
      if (stool) {
        // the stool, its nose proud, one board along a joined run; the apron
        // under it; and under a low sill a panelled seat front (the dado and
        // its rail stop at the casing: stateEdges cuts them there)
        const S0 = joinPrev ? L0 : L0 - 0.03, S1 = joinNext ? R0 : R0 + 0.03;
        put("paint", (S0 + S1) / 2, yb - 0.045, yb, 0.17, 0, S1 - S0, casing);
        const A0 = joinPrev ? L0 : L0 + 0.04, A1 = joinNext ? R0 : R0 - 0.04;
        if (yb - 0.045 > 0.26) put("paint", (A0 + A1) / 2, Math.max(0.24, yb - 0.24), yb - 0.045, 0.026, 0, A1 - A0, casing);
        if (yb > 0.6 && yb - 0.26 > 0.3) put("paint", c, 0.24, yb - 0.26, 0.012, 0, wd - 0.1, casing);
      }
      if (!joinNext && drape != null && runStart != null) {
        const top = Math.min(F.CL - 0.28, yt + 0.5);
        // the pelmet and the curtains stay between the room's own faces
        const p0 = Math.max(lo + 0.02, runStart - 0.6), p1 = Math.min(hi - 0.02, b2 + 0.6);
        // the curtains hang from a rod INSIDE the pelmet (their heads run up
        // into it), 2 cm in from its ends
        if (room.closed) {
          // drawn curtains: one panel over the whole run (a briefing room)
          put("fabric", (p0 + p1) / 2, 0.02, top + 0.1, 0.08, 0.12, p1 - p0 - 0.04, drape);
        } else {
          for (const e of [runStart - 0.32, b2 + 0.32]) {
            if (e - 0.26 <= lo || e + 0.26 >= hi) continue;
            // a dress curtain hung in folds, a tie-back at 1 m
            put("fabric", e, 0.02, top + 0.1, 0.12, 0.09, 0.52, drape, 63);
            put("fabric", e, 0.98, 1.06, 0.15, 0.075, 0.46, finLift(drape, 0.3), 63);
          }
        }
        // the pelmet: a boxed valance with a fringe band under its edge
        put("fabric", (p0 + p1) / 2, top, top + 0.30, 0.16, 0.06, p1 - p0, drape, 63);
        put("flat", (p0 + p1) / 2, top - 0.035, top, 0.168, 0.058, p1 - p0, 0xb99347, 63 & ~4);
        // the brass rod's finials
        for (const e of [p0 - 0.03, p1 + 0.03]) if (e > lo && e < hi) put("flat", e, top + 0.1, top + 0.18, 0.06, 0.1, 0.06, 0xb99347, 63);
      }
    }
  }

  /* ---- ARCHITECTURAL PIECES ------------------------------------------------ */
  // a fireplace against the wall whose face is at `face` (axis "d": wall along
  // l at d = face; "l": wall along d at l = face), opening into the room on
  // side s. A marble surround (pilasters, frieze, shelf), a cast-iron fire
  // basket in a sooty firebox, one ember glow, a hearth FLUSH with the floor
  // (a 12 cm hearth is a trip step the walk law counts), a painting over it
  // and a sconce either side. All finish: the fit-out lays it as you come in.
  function stateFireplace(F, axis, face, c, s, o) {
    o = o || {};
    const back = axis === "d" ? F.nbit(-s, 0) : F.nbit(0, -s);
    const put = function (k, n0, n1, a0, a1, y0, y1, col) {
      const n = face + s * (n0 + n1) / 2, dn = n1 - n0;
      // what stands against the plaster shows no back
      const m = n0 <= 0.0001 ? 63 & ~back : 63;
      if (axis === "d") F.fbox(k, n, (a0 + a1) / 2, y0, y1, dn, a1 - a0, col, m);
      else F.fbox(k, (a0 + a1) / 2, n, y0, y1, a1 - a0, dn, col, m);
    };
    const W = o.w || 1.9, stone = o.stone != null && o.stone !== SP.marble ? o.stone : 0xf0ece4;
    stateMount(F, "fireplace", axis, face, s, c - W / 2 - 0.12, c + W / 2 + 0.12, 0.03, 1.21, 0.46);
    put("marble", 0, 0.30, c - W / 2, c - W / 2 + 0.34, 0, 1.12, stone);          // pilasters
    put("marble", 0, 0.30, c + W / 2 - 0.34, c + W / 2, 0, 1.12, stone);
    put("marble", 0.30, 0.34, c - W / 2 + 0.04, c - W / 2 + 0.30, 0.12, 1.02, stone);   // their fluted faces, proud
    put("marble", 0.30, 0.34, c + W / 2 - 0.30, c + W / 2 - 0.04, 0.12, 1.02, stone);
    put("marble", 0, 0.32, c - W / 2 + 0.34, c + W / 2 - 0.34, 0.86, 1.12, stone);   // the frieze, between the pilasters
    put("marble", 0, 0.46, c - W / 2 - 0.12, c + W / 2 + 0.12, 1.12, 1.18, stone); // mantel shelf
    put("marble", 0, 0.42, c - W / 2 - 0.08, c + W / 2 + 0.08, 1.18, 1.21, stone);
    put("flat", 0, 0.12, c - W / 2 + 0.36, c + W / 2 - 0.36, 0, 0.86, 0x1c1b1a);  // the firebox, sooted (between the cheeks)
    put("flat", 0.06, 0.32, c - W / 2 + 0.34, c - W / 2 + 0.36, 0.02, 0.86, 0x2a2826);   // its cheeks
    put("flat", 0.06, 0.32, c + W / 2 - 0.36, c + W / 2 - 0.34, 0.02, 0.86, 0x2a2826);
    // the fire basket: two andirons and a grate, the embers glowing in it
    for (const e of [-0.32, 0.32]) put("flat", 0.12, 0.30, c + e - 0.02, c + e + 0.02, 0.02, 0.32, 0x24221f);
    put("flat", 0.13, 0.28, c - 0.36, c + 0.36, 0.14, 0.16, 0x24221f);
    put("glow", 0.14, 0.26, c - 0.3, c + 0.3, 0.16, 0.22, 0xff8a3a);
    F.lights++;
    put("marble", 0.32, 0.95, c - W / 2 - 0.1, c + W / 2 + 0.1, FIN_FLOOR - 0.0005, RUG_T, 0xc9c0b0);   // hearth, flush
    if (o.painting !== false) {
      statePainting(F, axis, face, c, s, 1.55, 2.75, 1.24, o.canvas != null ? o.canvas : 0x3b4a3f, true);
      F.symbols--;                                   // the painting over the fire was never counted as a symbol
    }
    const room = stateRoomAt(F, axis === "d" ? face + s * 0.6 : c, axis === "d" ? c : face + s * 0.6);
    if (o.sconces !== false) for (const e of [-1, 1]) stateSconce(F, axis, face, c + e * (W / 2 + 0.38), s, 1.75, room);
    const p = axis === "d" ? F.P(face + s * 0.6, c) : F.P(c, face + s * 0.6);
    const g = axis === "d" ? F.P(face + s * 0.22, c) : F.P(c, face + s * 0.22);
    F.fitLights.push({ x: g.x, z: g.z, y: F.Y + 0.25, r: 2.4, i: 0.5, rect: room ? room.rectL || null : null, c: 0xffa860 });
    return p;
  }
  // the room (of this plan) at frame (d, l), or null
  function stateRoomAt(F, d, l) {
    for (let i = 0; i < F.rooms.length; i++) {
      const r = F.rooms[i];
      if (d >= r.d0 && d <= r.d1 && l >= r.l0 && l <= r.l1) return r;
    }
    return null;
  }
  // a framed painting on a wall face (portrait or landscape): a gilt frame
  // with a moulded lip, the canvas in oils, and a brass picture light over it
  function statePainting(F, axis, face, c, s, y0, y1, w, canvas, noLight) {
    const put = function (k, n0, n1, a0, a1, yy0, yy1, col) {
      const n = face + s * (n0 + n1) / 2, dn = n1 - n0;
      if (axis === "d") F.fbox(k, n, (a0 + a1) / 2, yy0, yy1, dn, a1 - a0, col);
      else F.fbox(k, (a0 + a1) / 2, n, yy0, yy1, a1 - a0, dn, col);
    };
    const GILT = 0xc49a4a, f = 0.1;
    stateMount(F, "painting", axis, face, s, c - w / 2, c + w / 2, y0, y1, 0.07);
    put("flat", 0.006, 0.07, c - w / 2, c + w / 2, y0, y0 + f, GILT);          // the frame, four rails
    put("flat", 0.006, 0.07, c - w / 2, c + w / 2, y1 - f, y1, GILT);
    put("flat", 0.006, 0.07, c - w / 2, c - w / 2 + f, y0 + f, y1 - f, GILT);
    put("flat", 0.006, 0.07, c + w / 2 - f, c + w / 2, y0 + f, y1 - f, GILT);
    put("flat", 0.07, 0.082, c - w / 2 + 0.02, c + w / 2 - 0.02, y1 - 0.04, y1 - 0.02, 0xe0c27a);   // the lip catches light
    // the canvas: a picture somebody painted (CBZ.cityPictures, city/gov_rooms.js), a face in a standing frame, a view in a lying one
    const CP = CBZ.cityPictures, iw = w - 2 * f, ih = y1 - y0 - 2 * f;
    put(CP ? "flat" : "oil", 0.006, 0.05, c - w / 2 + f, c + w / 2 - f, y0 + f, y1 - f, CP ? 0x2a211a : finLift(canvas != null ? canvas : 0x4a3f36, 0.55));
    if (CP) {
      const q = axis === "d" ? F.P(face + s * 0.05, c) : F.P(c, face + s * 0.05), k = (F.k | 0) * 2 + (F.hung = (F.hung || 0) + 1);
      F.decals.push({ id: CP.id, wall: true, x: q.x, y: F.Y + (y0 + y1) / 2, z: q.z, w: iw, h: ih, nx: s * (axis === "d" ? F.nx : F.tx), nz: s * (axis === "d" ? F.nz : F.tz), uv: CP.hang(k, iw, ih) });
    }
    if (!noLight) {
      put("flat", 0.006, 0.12, c - 0.03, c + 0.03, y1 + 0.06, y1 + 0.09, 0xb99347);     // the arm, into the hood
      put("flat", 0.10, 0.17, c - w * 0.32, c + w * 0.32, y1 + 0.04, y1 + 0.1, 0xb99347);   // the hood
      put("glow", 0.11, 0.16, c - w * 0.3, c + w * 0.3, y1 + 0.025, y1 + 0.04, 0xfff1cf);
      const q = axis === "d" ? F.P(face + s * 0.3, c) : F.P(c, face + s * 0.3);
      const rm = stateRoomAt(F, axis === "d" ? face + s * 0.4 : c, axis === "d" ? c : face + s * 0.4);
      F.fitLights.push({ x: q.x, z: q.z, y: F.Y + y1, r: 1.9, i: 0.35, rect: rm ? rm.rectL || null : null });
    }
    F.symbols++;
  }
  // a bookcase built into a wall: a solid back (it is a wall), a veneered
  // carcass, shelves, books in coloured runs, a cupboard base and a cornice
  function stateBookcase(F, axis, face, c, s, w, hgt) {
    hgt = hgt || 2.4;
    stateMount(F, "bookcase", axis, face, s, c - w / 2 - 0.03, c + w / 2 + 0.03, 0.03, hgt + 0.1, 0.46);
    const put = function (n0, n1, a0, a1, y0, y1, col) {
      const n = face + s * (n0 + n1) / 2, dn = n1 - n0;
      if (axis === "d") return F.box(n, (a0 + a1) / 2, y0, y1, dn, a1 - a0, col, SOLID);
      return F.box((a0 + a1) / 2, n, y0, y1, a1 - a0, dn, col, SOLID);
    };
    const put2 = function (k, n0, n1, a0, a1, y0, y1, col, mask) {
      const n = face + s * (n0 + n1) / 2, dn = n1 - n0;
      if (axis === "d") F.fbox(k, n, (a0 + a1) / 2, y0, y1, dn, a1 - a0, col, mask);
      else F.fbox(k, (a0 + a1) / 2, n, y0, y1, a1 - a0, dn, col, mask);
    };
    const WD = 0x8a5a3a;
    const bookMask = 63 & ~8 & ~(axis === "d" ? F.nbit(-s, 0) : F.nbit(0, -s));   // no bottom, no back
    { const m = put(0, 0.05, c - w / 2, c + w / 2, 0, hgt, SP.walnut); if (m && m.isObject3D) m.visible = false; }   // its back: the collider (the veneer below is its face)
    put2("veneer", 0.05, 0.052, c - w / 2, c + w / 2, 0, hgt, WD);              // its veneer face
    put2("veneer", 0.05, 0.40, c - w / 2, c - w / 2 + 0.05, 0, hgt, WD);        // sides
    put2("veneer", 0.05, 0.40, c + w / 2 - 0.05, c + w / 2, 0, hgt, WD);
    put2("veneer", 0.05, 0.42, c - w / 2 + 0.05, c + w / 2 - 0.05, 0, 0.36, WD);    // cupboard base, between the sides
    for (const e of [-0.25, 0.25]) put2("veneer", 0.42, 0.43, c + e * w - w * 0.22, c + e * w + w * 0.22, 0.05, 0.31, finLift(WD, 0.08));   // its doors
    const books = [0x7a2e29, 0x2e4466, 0x40604a, 0x8f6e3c, 0x4e3826, 0x5d2f45, 0x2f2f33];
    const n = Math.max(2, Math.floor((hgt - 0.5) / 0.42));
    for (let i = 0; i < n; i++) {
      const y = 0.36 + i * 0.42;
      put2("veneer", 0.05, 0.40, c - w / 2 + 0.05, c + w / 2 - 0.05, y, y + 0.03, WD);   // shelf
      // books standing in runs of different heights, a gap here and there
      let a = c - w / 2 + 0.07, k = 0;
      while (a < c + w / 2 - 0.12) {
        const bw = 0.03 + 0.025 * (((i * 5 + k * 3) % 4) / 3), bh = 0.22 + 0.08 * (((i * 7 + k * 5) % 5) / 4);
        if ((i * 3 + k) % 11 === 5) { a += 0.12; k++; continue; }
        put2("flat", 0.10, 0.34 - 0.03 * ((k * 3 + i) % 3), a, Math.min(a + bw, c + w / 2 - 0.07), y + 0.03, y + 0.03 + bh, books[(i * 3 + k) % books.length], bookMask);
        a += bw + 0.002; k++;
      }
    }
    put2("veneer", 0, 0.46, c - w / 2 - 0.03, c + w / 2 + 0.03, hgt, hgt + 0.06, WD);   // cornice
    put2("veneer", 0, 0.42, c - w / 2, c + w / 2, hgt + 0.06, hgt + 0.1, WD);
  }
  // A STAFF FLAG ON THE FLOOR: city/flags.js's indoor staff (bell base, oak
  // pole, eagle, the cloth hanging in folds with a gold fringe and a tassel
  // cord), live in the room's plates group. `kind`: "nation" (the country at
  // this spot), "standard" (its head of state's standard) or "city" (the
  // municipality's own). p is building-local; fly the local fall direction.
  function liveStaff(h, p, y, flyX, flyZ, kind, tag) {
    if (!CBZ.flags) return null;
    const root = platesRoot(h);
    if (!root) return null;
    const wx = p.x + (h.ox || 0), wz = p.z + (h.oz || 0);
    const nation = CBZ.flags.nationAt(wx, wz);
    let id = nation;
    if (kind === "standard") id = "standard:" + nation;
    else if (kind === "city") {
      let c = null;
      try { c = CBZ.polity && CBZ.polity.of ? CBZ.polity.of(wx, wz) : null; } catch (e) { c = null; }
      id = c && c.id ? "city:" + c.id : nation;
    }
    return CBZ.flags.staff(root, { x: p.x, y: y, z: p.z, flyX: flyX, flyZ: flyZ, id: id, tag: tag || null });
  }
  // the state rooms' standards: `kind` as liveStaff, the cloth falling along
  // the frame's lateral (or depth) axis toward `side`
  function stateStandard(F, d, l, kind, clothAlongD, side, tag) {
    if (!F.h.clear(F.P(d, l).x, F.P(d, l).z, 0.2)) return 0;
    const s = side || 1;
    // the pole's collider, inside the round pole
    F.box(d, l, 0.17, 2.3, 0.02, 0.02, 0x5b3a22, SOLID);
    liveStaff(F.h, F.P(d, l), F.Y, s * (clothAlongD ? F.nx : F.tx), s * (clothAlongD ? F.nz : F.tz), kind, tag);
    F.symbols++;
    return 1;
  }
  // a grand piano: legs, case, lid propped, keyboard, a bench (seat anchor)
  // an office_kit or rec_kit piece standing in a state room, its own collider with it
  function stateKit(F, name, d, l, yaw, o) {
    const K = CBZ.officeKit, p = F.P(d, l);
    try { return !!(K && K[name] && K[name](F.h.b.lbox, p.x, F.r.y, p.z, Math.sin(yaw), Math.cos(yaw), o || {})); } catch (e) { return false; }
  }
  function stateGrandPiano(F, d, l, dirD) {
    const s = dirD || 1;                       // the keyboard faces -s along d
    stateKit(F, "piano", d, l, F.face(-s, 0));
    const bp = F.P(d - s * 1.55, l);
    presidentialPiece("bench", F.r, F.h, bp.x, bp.z, F.face(s, 0), { len: 0.9, back: false, tone: "exec" });
  }
  // The shell owns the glass, its frame, collision and breakage. Join
  // adjacent lights of a sash and project the jambs from the room centre
  // onto the curved wall. The two side windows need splayed reveals.
  function ovalBays(wins) {
    const bays = [];
    for (const w of wins) {
      const prev = bays[bays.length - 1];
      if (prev && w.c - w.hw - prev.hi < 0.15 && Math.abs(prev.yb - w.yb) < 0.05 && Math.abs(prev.yt - w.yt) < 0.05)
        prev.hi = w.c + w.hw;
      else bays.push({ lo: w.c - w.hw, hi: w.c + w.hw, n: w.n, yb: w.yb, yt: w.yt, arc: [] });
    }
    return bays;
  }

  /* ========================================================================
     THE OVAL. An ellipse of wall facets standing inside a rectangular room:
     centre (dc, lc), semi-axes A along d and B along l. Each facet is one
     rotated box (core/batch.js bakes matrixWorld, so a rotated box merges
     like any other) with a run of small colliders along it, and carries its
     own skirting, chair rail and cornice on the inner face. Doors are
     VESTIBULES: a straight axis-aligned passage from a gap in the facets to a
     door in the room's rectangular wall, so the leaf is an ordinary state
     door and the dead space between the curve and the rectangle is sealed.
     Window facets are split on the lines to the actual facade jambs.
       ov.doors: [{ dir: "d+"|"d-"|"l+"|"l-", c, w, to }]   (c across the passage, `to` the wall line)
       ov.windows: shell lights in order across the facade
     ======================================================================== */
  function stateOval(F, ov) {
    const N = ov.n || 36, A = ov.A, B = ov.B, dc = ov.dc, lc = ov.lc;
    const T = 0.18, H = F.CL, b = F.h.b;
    const col = ov.col != null ? ov.col : SP.cream;
    const surf = function (phi) { return { d: dc + A * Math.cos(phi), l: lc + B * Math.sin(phi) }; };
    // where a passage's cheek line meets the curve (on the passage's side)
    const hit = function (dir, c) {
      if (dir === "d+" || dir === "d-") {
        const q = (c - lc) / B; if (Math.abs(q) >= 1) return null;
        return { d: dc + (dir === "d+" ? 1 : -1) * A * Math.sqrt(1 - q * q), l: c };
      }
      const q = (c - dc) / A; if (Math.abs(q) >= 1) return null;
      return { d: c, l: lc + (dir === "l+" ? 1 : -1) * B * Math.sqrt(1 - q * q) };
    };
    const bays = ovalBays(ov.windows || []);
    const splay = 0.45;  // room at the curved end for a shoulder either side of the sash
    // Use the same low-iron pool as the Executive suite. A broken sash
    // must not spawn a substitute room across this real opening.
    for (const pane of b.windows || []) {
      if (!pane || pane.external || pane.y <= F.Y || pane.y >= F.Y + H) continue;
      const p = F.toF(pane.x - F.h.ox, pane.z - F.h.oz);
      if (!bays.some(w => Math.abs(w.n - p.d) < 0.05 && p.l > w.lo && p.l < w.hi)) continue;
      pane.kind = "view";
      if (pane.win) pane.win.furnished = true;
    }
    function splitWindows(a, c, parts) {
      const out = [];
      for (const [u, v] of parts) {
        const stops = [u, v];
        if (Math.min(a.d, c.d) < dc) for (const w of bays) {
          // A little extra width on the room side clears the wall thickness.
          for (const edge of [w.lo - splay, w.hi + splay]) {
            const side = p => (p.l - lc) * (dc - w.n) - (edge - lc) * (dc - p.d);
            const x = side(a), y = side(c), t = x / (x - y);
            if (t > u && t < v) stops.push(t);
          }
        }
        stops.sort((x, y) => x - y);
        for (let k = 1; k < stops.length; k++) {
          const lo = stops[k - 1], hi = stops[k], p = lerp(a, c, (lo + hi) / 2);
          const win = p.d < dc && bays.find(w => {
            const l = lc + (p.l - lc) * (dc - w.n) / (dc - p.d);
            return l > w.lo - splay && l < w.hi + splay;
          });
          out.push([lo, hi, win]);
        }
      }
      return out;
    }
    // one rotated box along a frame segment (a -> c), `off` metres toward the
    // ellipse centre, `dep` thick
    const seg = function (a, c, y0, y1, off, dep, colr, o) {
      const pa = F.P(a.d, a.l), pc = F.P(c.d, c.l);
      const vx = pc.x - pa.x, vz = pc.z - pa.z, L = Math.hypot(vx, vz);
      if (L < 0.02) return null;
      let mx = (pa.x + pc.x) / 2, mz = (pa.z + pc.z) / 2;
      // inward normal: perpendicular to the segment, toward the centre
      const cc = F.P(dc, lc);
      let nx = -vz / L, nz = vx / L;
      if ((cc.x - mx) * nx + (cc.z - mz) * nz < 0) { nx = -nx; nz = -nz; }
      mx += nx * off; mz += nz * off;
      const m = b.lbox(mx, F.Y + (y0 + y1) / 2, mz, L + 0.02, y1 - y0, dep, colr, o || OVAL_CAST);
      if (m) m.rotation.y = Math.atan2(-vz, vx);
      return m;
    };
    const cols = CBZ.colliders || [];
    const paint = ROOM_PAINT.ovaloffice;
    // the passage bands: between the cheeks' inner faces, on the passage's
    // side of the centre. A facet that reaches into one is CUT at its edge
    // (it used to be dropped or kept whole by its midpoint, so the facet at
    // the edge of a passage stood 10-20 cm into the doorway, full height)
    const bands = (ov.doors || []).map(function (g) {
      const half = g.w / 2 + 0.16;
      return { g: g, along: g.dir === "d+" || g.dir === "d-", b0: g.c - half, b1: g.c + half };
    });
    const onSide = function (g, p) {
      return g.dir === "d+" ? p.d > dc : g.dir === "d-" ? p.d < dc : g.dir === "l+" ? p.l > lc : p.l < lc;
    };
    // the pieces of facet a->c outside every band, as [t0, t1] params
    const pieces = function (a, c) {
      let out = [[0, 1]];
      for (let k = 0; k < bands.length; k++) {
        const B = bands[k], mid = { d: (a.d + c.d) / 2, l: (a.l + c.l) / 2 };
        if (!onSide(B.g, mid)) continue;
        const ua = B.along ? a.l : a.d, uc = B.along ? c.l : c.d;
        if (Math.abs(uc - ua) < 1e-6) { if (ua > B.b0 && ua < B.b1) out = []; continue; }
        let t0 = (B.b0 - ua) / (uc - ua), t1 = (B.b1 - ua) / (uc - ua);
        if (t0 > t1) { const q = t0; t0 = t1; t1 = q; }
        const next = [];
        for (let j = 0; j < out.length; j++) {
          const r0 = out[j][0], r1 = out[j][1];
          if (t1 <= r0 || t0 >= r1) { next.push(out[j]); continue; }
          if (t0 > r0) next.push([r0, t0]);
          if (t1 < r1) next.push([t1, r1]);
        }
        out = next;
      }
      return out;
    };
    const lerp = function (a, c, t) { return { d: a.d + (c.d - a.d) * t, l: a.l + (c.l - a.l) * t }; };
    // a finish piece along a -> c, `off` toward the centre, `dep` deep; `face`
    // only: the face looking into the room
    const fseg = function (kind, a, c, y0, y1, off, dep, colr, face) {
      const pa = F.P(a.d, a.l), pc = F.P(c.d, c.l);
      const vx = pc.x - pa.x, vz = pc.z - pa.z, L = Math.hypot(vx, vz);
      if (L < 0.02) return;
      let mx = (pa.x + pc.x) / 2, mz = (pa.z + pc.z) / 2;
      const cc = F.P(dc, lc);
      let nx = -vz / L, nz = vx / L;
      if ((cc.x - mx) * nx + (cc.z - mz) * nz < 0) { nx = -nx; nz = -nz; }
      mx += nx * off; mz += nz * off;
      const yaw = Math.atan2(-vz, vx);
      // the box's +z face looks along (sin yaw, cos yaw)
      const front = Math.sin(yaw) * nx + Math.cos(yaw) * nz > 0 ? 16 : 32;
      const mask = face ? front : 63 & ~(front === 16 ? 32 : 16);
      // (a sheet of plaster laps the next one's joint by a finger, behind it: end to end they let the light through in specks)
      finOBox(F, kind, mx, y0, y1, mz, L + (kind === "plaster" ? 0.024 : 0.004), dep, yaw, colr, mask);
    };
    // OVER A PASSAGE THE CURVE RUNS ON from its head to the ceiling, plaster and cornice and all. (A straight block over
    // each passage stood there: where the curve slants, its corner hung a metre out into the room)
    const HEAD = DOOR_H + 0.3;
    let facets = 0;
    const trimSegs = [];
    for (let i = 0; i < N; i++) {
      const p0 = (i / N) * Math.PI * 2, p1 = ((i + 1) / N) * Math.PI * 2;
      const A0 = surf(p0), C0 = surf(p1);
      // the facet's drawn box: from WALL_INSET behind the chord (the plaster
      // skin is the face you see, 6 mm in front of the chord) to T behind it
      const wallOff = -(T + WALL_INSET) / 2, wallDep = T - WALL_INSET;
      const whole = pieces(A0, C0);
      for (let k = 0, at = 0; k <= whole.length; k++) {
        const to = k < whole.length ? whole[k][0] : 1;
        if (to - at > 1e-4) {
          const a = lerp(A0, C0, at), c = lerp(A0, C0, to), m = lerp(A0, C0, (at + to) / 2);
          const B = bands.find(function (q) { const x = q.along ? m.l : m.d; return onSide(q.g, m) && x > q.b0 && x < q.b1; });
          if (B) {
            seg(a, c, HEAD, H, wallOff, wallDep, paint, OVAL_WALL);
            fseg("plaster", a, c, HEAD, H, 0.003, 0.006, paint, true);
            (B.arc || (B.arc = [a])).push(c);
            trimSegs.push({ a: a, c: c, win: true });
          }
        }
        if (k < whole.length) at = whole[k][1];
      }
      for (const [u, v, win] of splitWindows(A0, C0, whole)) {
        const a = lerp(A0, C0, u), c = lerp(A0, C0, v);
        // The sash is in the outside wall. Run the room floor right up
        // to its sill. A second waist-high wall here left an unsupported
        // pocket between the curve and the window up to two metres deep.
        const bottom = win ? win.yt : 0;
        const fm = seg(a, c, bottom, H, wallOff, wallDep, paint, OVAL_WALL);
        fseg("plaster", a, c, bottom, H, 0.003, 0.006, paint, true);
        if (win) {
          if (!win.arc.length) win.arc.push(a);
          win.arc.push(c);
          fseg("paint", a, c, win.yt, win.yt + 0.12, 0.025, 0.05, PAINT_WOOD);
        } else facets++;
        if (fm) {
          const pa = F.P(a.d, a.l), pc = F.P(c.d, c.l);
          const L = Math.hypot(pc.x - pa.x, pc.z - pa.z), n = Math.max(1, Math.ceil(L / 0.4));
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n, x = pa.x + (pc.x - pa.x) * t, z = pa.z + (pc.z - pa.z) * t;
            const blocker = { minX: F.h.ox + x - 0.16, maxX: F.h.ox + x + 0.16, minZ: F.h.oz + z - 0.16, maxZ: F.h.oz + z + 0.16, y0: F.Y + bottom, y1: F.Y + H, ref: fm };
            cols.push(blocker);
            if (b.colliders) b.colliders.push(blocker);
          }
        }
        // the finish on the inner face (skirting, a panelled dado with its
        // rail, a two-part cornice) waits for stateOut: whatever hangs on the
        // curve (the fireplace, the television) stops it
        trimSegs.push({ a: a, c: c, win: !!win });
      }
    }
    // Splayed alcoves connect each curved opening to its own pair of
    // lights. Carry the skirting along the returns and close the overhead
    // surface. The oak floor already covers this entire rectangle.
    const verts = [], Three = window.THREE;
    for (const w of bays) {
      if (!w.arc.length) continue;
      const left = { d: 0, l: w.lo - 0.055 }, right = { d: 0, l: w.hi + 0.055 };
      const first = w.arc[0], last = w.arc[w.arc.length - 1];
      // The far jamb of a side bay is beyond the tangent to the oval.
      // Return it square to the sash so someone can stand at either light
      // and turn back into the room without clipping the angled plaster.
      const path = [last];
      if (left.l < last.l - 0.05) path.push({ d: last.d, l: left.l });
      path.push(left, right);
      if (right.l > first.l + 0.05) path.push({ d: first.d, l: right.l });
      path.push(first);
      for (let j = 1; j < path.length; j++) {
        const edge = path[j - 1], jamb = path[j];
        if (edge === left && jamb === right) continue;
        const cheek = seg(edge, jamb, 0, w.yt, 0, 0.06, col, OVAL_WALL);
        if (!cheek) continue;
        fseg("paint", edge, jamb, 0, 0.20, 0, 0.09, PAINT_WOOD);
        fseg("paint", edge, jamb, 0.20, 0.225, 0, 0.105, PAINT_WOOD);
        // A single axis-aligned box across a diagonal reveal would wall
        // off much of the opening. Slice its exact run into short bands.
        const a = F.P(edge.d, edge.l), c = F.P(jamb.d, jamb.l);
        const n = c.x === a.x || c.z === a.z ? 1 : Math.ceil(Math.hypot(c.x - a.x, c.z - a.z) / 0.22);
        const dx = (c.x - a.x) / n, dz = (c.z - a.z) / n;
        for (let i = 0; i < n; i++) {
          const x = F.h.ox + a.x + dx * i, z = F.h.oz + a.z + dz * i;
          const blocker = { minX: Math.min(x, x + dx) - 0.03, maxX: Math.max(x, x + dx) + 0.03,
            minZ: Math.min(z, z + dz) - 0.03, maxZ: Math.max(z, z + dz) + 0.03,
            y0: F.Y, y1: F.Y + w.yt, ref: cheek };
          cols.push(blocker);
          if (b.colliders) b.colliders.push(blocker);
        }
      }
      const ring = w.arc.concat(path.slice(1, -1)).map(p => {
        const q = F.P(p.d, p.l);
        return new Three.Vector2(q.x, q.z);
      });
      for (const [a, b, c] of Three.ShapeUtils.triangulateShape(ring, [])) {
        for (const i of [a, b, c]) verts.push(ring[i].x, F.Y + w.yt - 0.004, ring[i].y);      // (4 mm under the wall's own underside over the light, not in its plane)
      }
    }
    const overhead = function (list, tone) {
      if (!list.length) return;
      const geo = new Three.BufferGeometry();
      geo.setAttribute("position", new Three.Float32BufferAttribute(list, 3));
      geo.computeVertexNormals();
      b.group.add(new Three.Mesh(geo, CBZ.cmat(tone)));
    };
    overhead(verts, PAINT_WOOD);
    // the passages' own ceilings, from the curve back to the room's wall
    const heads = [];
    for (const B of bands) {
      if (!B.arc) continue;
      const first = B.arc[0], last = B.arc[B.arc.length - 1];
      const ring = B.arc.concat(B.along ? [{ d: B.g.to, l: last.l }, { d: B.g.to, l: first.l }] : [{ d: last.d, l: B.g.to }, { d: first.d, l: B.g.to }]).map(function (p) { const q = F.P(p.d, p.l); return new Three.Vector2(q.x, q.z); });
      for (const t of Three.ShapeUtils.triangulateShape(ring, [])) {
        const [i, j, k] = t.map(function (n) { return ring[n]; });
        const down = (j.x - i.x) * (k.y - i.y) - (j.y - i.y) * (k.x - i.x) > 0;                        // (its face looks down, whichever way the room is turned)
        for (const q of down ? [i, j, k] : [i, k, j]) heads.push(q.x, F.Y + HEAD - 0.004, q.y);
      }
    }
    overhead(heads, paint);
    F.late.push(function () {
      for (let i = 0; i < trimSegs.length; i++) {
        const t = trimSegs[i], a = t.a, c = t.c;
        const pa = F.P(a.d, a.l), pc = F.P(c.d, c.l), mx = (pa.x + pc.x) / 2, mz = (pa.z + pc.z) / 2, half = Math.hypot(pc.x - pa.x, pc.z - pa.z) / 2;
        // the height bands a mount on this facet takes out of its trims
        const bands = [];
        for (let j = 0; j < F.mounts.length; j++) {
          const m = F.mounts[j];
          const along = (mx - m.x) * m.ux + (mz - m.z) * m.uz, out = (mx - m.x) * m.nx + (mz - m.z) * m.nz;
          if (Math.abs(along) < m.w / 2 + half && Math.abs(out) < 0.35) bands.push([m.y0 - F.Y - 0.02, m.y1 - F.Y + 0.02]);
        }
        const free = function (y0, y1) { for (let k = 0; k < bands.length; k++) if (y1 > bands[k][0] && y0 < bands[k][1]) return false; return true; };
        const tr = function (kind, y0, y1, off, dep, col, face) { if (free(y0, y1)) fseg(kind, a, c, y0, y1, off, dep, col, face); };
        if (!t.win) {
          tr("paint", 0, 0.2, 0.016, 0.02, PAINT_WOOD);
          tr("paint", 0.2, 0.225, 0.02, 0.028, PAINT_WOOD);
          tr("paint", 0.225, 0.905, 0.012, 0.012, ov.wains != null && ov.wains !== SP.cream ? ov.wains : PAINT_WOOD, true);
          tr("paint", 0.33, 0.80, 0.022, 0.012, finLift(PAINT_WOOD, 0.4), true);
          tr("paint", 0.905, 0.92, 0.017, 0.022, PAINT_WOOD);
          tr("paint", 0.92, 0.975, 0.023, 0.034, PAINT_WOOD);
        }
        tr("paint", H - 0.22, H, 0.081, 0.15, PAINT_WOOD);
        tr("paint", H - 0.30, H - 0.22, 0.044, 0.075, PAINT_WOOD);
        tr("paint", H - 0.34, H - 0.30, 0.029, 0.045, PAINT_WOOD);
      }
    });
    if (CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    // vestibules: the cheeks from the curve to the room wall, plastered both sides
    for (let i = 0; i < (ov.doors || []).length; i++) {
      const g = ov.doors[i];
      for (const e of [-1, 1]) {
        const c = g.c + e * (g.w / 2 + 0.16 + T / 2);
        // (from where BOTH its faces are behind the curve: from its middle, one edge stood out into the room, a dark slit beside the door)
        const p = [hit(g.dir, c - T / 2), hit(g.dir, c + T / 2)].filter(Boolean).sort(function (x, y) { return Math.abs(g.dir[0] === "d" ? y.d - dc : y.l - lc) - Math.abs(g.dir[0] === "d" ? x.d - dc : x.l - lc); })[0];
        if (!p) continue;
        if (g.dir === "d+" || g.dir === "d-") {
          const a = Math.min(p.d, g.to), z2 = Math.max(p.d, g.to);
          if (z2 - a > 0.05) { F.box((a + z2) / 2, c, 0, HEAD, z2 - a, T, paint, { cast: true, solid: true, los: true, inner: true, shrink: frameShrink(F, { l0: WALL_INSET, l1: WALL_INSET, d0: WALL_INSET, d1: WALL_INSET }) }); F.fbox("plaster", (a + z2) / 2, c, 0, HEAD, z2 - a, T + 0.012, paint, 63 & ~4); }
        } else {
          const a = Math.min(p.l, g.to), z2 = Math.max(p.l, g.to);
          if (z2 - a > 0.05) { F.box(c, (a + z2) / 2, 0, HEAD, T, z2 - a, paint, { cast: true, solid: true, los: true, inner: true, shrink: frameShrink(F, { d0: WALL_INSET, d1: WALL_INSET, l0: WALL_INSET, l1: WALL_INSET }) }); F.fbox("plaster", c, (a + z2) / 2, 0, HEAD, T + 0.012, z2 - a, paint, 63 & ~4); }
        }
      }
      const q = hit(g.dir, g.c);
      if (q) {
        const alongD = g.dir === "d+" || g.dir === "d-";
        const from = alongD ? q.d : q.l, mid = (from + g.to) / 2;
        stateOpening(F, alongD ? F.P(mid, g.c) : F.P(g.c, mid), alongD ? Math.abs(F.tx) > 0.5 : Math.abs(F.nx) > 0.5,
          g.w, DOOR_H, Math.abs(g.to - from) + 0.4, "passage", "the Oval's passage", false);
      }
    }
    return { facets: facets, surf: surf, bays };
  }

  /* ---- shared program plumbing -------------------------------------------- */
  // the fit-out pass (city/fitout.js) lays THE FINISH this plan filed (floors,
  // skins, joinery, fixtures), builds the ceiling planes and bakes the light
  // of every fixture; one planner serves all five floors.
  let STATE_FIT = false;
  function armStateFit() {
    if (STATE_FIT || !CBZ.fitoutPlan) return;
    STATE_FIT = true;
    const OPT = FIN_KINDS.map(function (k) {
      return k === "glow" ? { glow: true, free: true } : k === "glass" ? { glass: true, free: true } : k === "flat" ? { free: true } : { mat: k, free: true };
    });
    const plan = function* (B, f) {
      const info = (f && f.info) || B.info || {};
      const rooms = info.rooms || [], lights = info.lights || [];
      for (let i = 0; i < rooms.length; i++) {
        const rm = rooms[i];
        B.plane(rm.x0, rm.z0, rm.x1, rm.z1, B.ceil - CEIL_FIN, "plaster", rm.tint, { down: true, cell: 1.2 });
      }
      const flo = info.flo;
      if (flo) for (let i = 0; i + 6 < flo.length; i += 7)
        B.plane(flo[i], flo[i + 1], flo[i + 2], flo[i + 3], flo[i + 4], FIN_KINDS[flo[i + 5]], flo[i + 6], { cell: 1.2 });
      // NOTHING THE ROOM FILED CROSSES A STAIRWELL. A finish box lying in the
      // floor band (a rug, a border, a skirting run) over one of this storey's
      // holes, or in the ceiling band (a coffer beam, a cornice, a chandelier)
      // under one of the slab above's, keeps only its part outside the hole;
      // a round or a turned piece standing in one is not laid at all. The
      // eager boxes get the same clip in buildings.js lbox (holeClip); the
      // finish used to bypass it.
      const fHoles = B.holes ? B.holes() : [], cHoles = B.holes ? B.holes("ceil") : [];
      const inR = function (R, x, z) { return x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1; };
      const holeCut = function (x, y, z, w, h, d, round) {
        const yb = y - h / 2, yt = y + h / 2;
        const H = yt <= B.fy + 0.4 ? fHoles : yb >= B.ceil - 1.35 ? cHoles : null;
        if (!H || !H.length) return null;
        let parts = null;
        for (let j = 0; j < H.length; j++) {
          const R = H[j];
          if (x + w / 2 <= R.x0 || x - w / 2 >= R.x1 || z + d / 2 <= R.z0 || z - d / 2 >= R.z1) continue;
          if (round) return inR(R, x, z) ? [] : null;
          if (!parts) parts = [{ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }];
          const nx = [];
          for (let q = 0; q < parts.length; q++) {
            const c = parts[q];
            if (R.x1 <= c.x0 || R.x0 >= c.x1 || R.z1 <= c.z0 || R.z0 >= c.z1) { nx.push(c); continue; }
            if (R.z0 > c.z0) nx.push({ x0: c.x0, x1: c.x1, z0: c.z0, z1: R.z0 });
            if (R.z1 < c.z1) nx.push({ x0: c.x0, x1: c.x1, z0: R.z1, z1: c.z1 });
            const a = Math.max(c.z0, R.z0), b2 = Math.min(c.z1, R.z1);
            if (R.x0 > c.x0) nx.push({ x0: c.x0, x1: R.x0, z0: a, z1: b2 });
            if (R.x1 < c.x1) nx.push({ x0: R.x1, x1: c.x1, z0: a, z1: b2 });
          }
          parts = nx;
        }
        return parts;
      };
      const lay = function (fin, y0, y1, clip) {
        for (let i = 0; i + 9 < fin.length; i += 10) {
          if (y0 != null && (fin[i + 1] < y0 || fin[i + 1] >= y1)) continue;
          if (CBZ.FIT_TRACE) CBZ.FIT_SRC = clip && info.trace ? info.trace[i / 10] : "";
          const o = OPT[fin[i + 7]] || OPT[9];
          const yaw = fin[i + 8], mask = fin[i + 9];
          // bits 64 / 128 / 256 of the mask name a round primitive (FIN_CYL)
          const shape = mask & FIN_CYL ? "cyl" : mask & FIN_HCYL ? "hcyl" : mask & FIN_OCT ? "oct" : null;
          const oo = (yaw || mask !== 63) ? Object.assign({}, o, { yaw: yaw, faces: mask & 63, shape: shape, seg: shape ? ((mask >> 9) & 31) || 12 : 0 }) : o;
          const cut = clip ? holeCut(fin[i], fin[i + 1], fin[i + 2], fin[i + 3], fin[i + 4], fin[i + 5], !!(shape || yaw)) : null;
          if (!cut) { B.box(fin[i], fin[i + 1], fin[i + 2], fin[i + 3], fin[i + 4], fin[i + 5], fin[i + 6], oo); continue; }
          for (let q = 0; q < cut.length; q++) {
            const c = cut[q];
            if (c.x1 - c.x0 < 0.004 || c.z1 - c.z0 < 0.004) continue;
            B.box((c.x0 + c.x1) / 2, fin[i + 1], (c.z0 + c.z1) / 2, c.x1 - c.x0, fin[i + 4], c.z1 - c.z0, fin[i + 6], oo);
          }
        }
      };
      if (info.fin) lay(info.fin, null, null, true);
      const dec = info.decals || [];
      if (dec.some(function (q) { return q.wall; }) && CBZ.cityPictures) yield* CBZ.cityPictures.ready();      // (painted now, if no room before this one had a picture in it)
      for (let i = 0; i < dec.length; i++) { const q = dec[i]; if (q.wall) { if (B.decalWall) B.decalWall(q.id, q.x, q.y, q.z, q.w, q.h, q.nx, q.nz, 0.6, q.uv); } else if (B.decal) B.decal(q.id, q.x, q.z, q.w, q.d, q.y, q.yaw); }
      // what other files built into this storey (the grand stair, the Situation Room)
      const sets = finSetsOf(B.b);
      // a storey takes what stands from 5 cm under its floor to 5 cm under the
      // next one's (half-open: a box on the line is one storey's, never two)
      if (sets) for (const name in sets) lay(sets[name], B.y0 - 0.05, B.ceil + 0.15);
      for (let i = 0; i < lights.length; i++) {
        const L = lights[i];
        B.light(L.x, L.z, { kind: L.kind || "none", r: L.r, i: L.i, rect: L.rect || null, y: L.y != null ? L.y : undefined, color: L.c != null ? L.c : undefined });
      }
    };
    for (const name of ["statehall", "stateresidence", "stateprivate", "cabinetroom", "ovaloffice"]) CBZ.fitoutPlan(name, plan);
  }
  // the finish rides the fit-out declaration as two packed arrays
  function stateOut(F) {
    { const G = gov(); if (G && F.h) G.flush(civKit(), F.h); }   // gov_rooms.js's pieces on this floor (the hall benches)
    if (F.h && F.h.F === F) F.h.F = null;
    for (let i = 0; i < F.trimRooms.length; i++) stateTrim(F, F.trimRooms[i]);
    for (let i = 0; i < F.late.length; i++) F.late[i]();
    F.late.length = 0;
    F.trimRooms.length = 0;
    for (let i = 0; i < F.mounts.length; i++) STATE_MOUNTS.push(F.mounts[i]);
    return { anchors: [], fit: { rooms: F.fitRooms, lights: F.fitLights, fin: new Float32Array(F.fin), flo: new Float32Array(F.flo), trace: F.trace, decals: F.decals, amb: STATE_AMB } };
  }
  // the govcomplex site whose building this is (the Sit Room rect, the grand
  // stair's landing) — matched on origin, because the lot carries a copy
  function stateSite(F) {
    const L = CBZ.govComplexes;
    if (!Array.isArray(L)) return null;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      if (s && s.lot && s.lot.building && sameSite(s.lot.building, F.b)) return s;
    }
    return null;
  }
  // a piece at frame (d, l) facing (fd, fl); returns the kit's record
  function statePiece(F, name, d, l, yaw, opts) {
    if (stateInHole(F, d, l, 0.3)) return null;
    const p = F.P(d, l);
    return presidentialPiece(name, F.r, F.h, p.x, p.z, yaw, opts);
  }
  // a small side table with a lamp on it (the lamp's weighted base stands on
  // the table, never on the floor, so there is no 2.5 cm disc to trip on)
  // (a lamp is three emissive boxes, i.e. three draw calls: only the
  // President's own bedside gets them; a guest's table carries a book)
  function stateSideLamp(F, d, l, room, lit) {
    finCylAt(F, "veneer", d, l, 0, 0.56, 0.05, 0x7a5034, 0);                    // a turned pedestal
    finSolid(F, "veneer", d, l, 0.56, 0.60, 0.5, 0.5, SP.walnut, 0x7a5034);
    if (!lit) { F.box(d, l, 0.60, 0.64, 0.22, 0.16, 0x6e2b27); return; }
    const p = F.P(d, l);
    presidentialPiece("lamp", F.r, F.h, p.x, p.z, 0, { atY: F.Y + 0.60, h: 0.62, ei: 0.5 });
    F.lights++;
    F.fitLights.push({ x: p.x, z: p.z, r: 3.0, i: 0.45, rect: room && room.rectL ? room.rectL : null });
  }
  // a bath: tub, vanity with two basins, a glass shower — boxes, all standing
  // on the floor top, the tub's rim at 0.60
  function stateBath(F, room) {
    const d0 = room.d0, d1 = room.d1, l0 = room.l0, l1 = room.l1;
    const WHITE = 0xf2f2ee;
    // tub along the d0 end: a marble-clad bath with a rolled enamel rim
    const td = d0 + 0.2 + 0.45, tl = (l0 + l1) / 2;
    finSolid(F, "marble", td, tl, 0, 0.60, 0.9, 1.75, WHITE, 0xf0ede6);
    F.box(td, tl, 0.60, 0.61, 0.66, 1.5, 0x9fc6d6);                       // water, under the rim
    F.fbox("paint", td, tl, 0.60, 0.645, 0.92, 1.77, 0xfbfaf6, 63 & ~8);              // the rolled rim
    // vanity along the l1 wall: walnut cabinet, a marble slab, two basins
    const vl = l1 - 0.3, vd = (d0 + d1) / 2 + 0.6;
    finSolid(F, "veneer", vd, vl, 0.08, 0.86, 1.9, 0.55, SP.walnut, 0x7a5034);
    F.fbox("marble", vd, vl, 0.86, 0.90, 2.0, 0.6, 0xece8e0);                  // the slab the basins sit in
    // two oval basins sat on the slab, a chrome pillar tap behind each
    for (const e of [-0.5, 0.5]) {
      const q = F.P(vd + e, vl - 0.04), t = F.P(vd + e, vl + 0.19);
      finPrim(F, "paint", FIN_CYL, q.x, 0.90, 0.95, q.z, F.along ? 0.44 : 0.34, F.along ? 0.34 : 0.44, 0, 0xf8f8f4, 4, 20);
      finPrim(F, "flat", FIN_CYL, t.x, 0.90, 1.1, t.z, 0.028, 0.028, 0, 0xd8dde2, 4, 10);
    }
    // the mirror over the basins, in a gilt frame ON the plaster (never over
    // a window: the vanity wall may be the facade)
    const glassBehind = stateWinsOn(F, "l+", vd - 1.0, vd + 1.0).length && l1 > F.half - 0.05;
    if (!glassBehind) {
      stateMount(F, "mirror", "l", l1, -1, vd - 0.93, vd + 0.93, 1.12, 2.13, 0.045);
      F.fbox("flat", vd, l1 - SKIN_T - 0.012, 1.12, 2.13, 1.86, 0.024, 0xc49a4a, 63 & ~F.nbit(0, 1));   // the gilt frame
      F.box(vd, l1 - SKIN_T - 0.036, 1.15, 2.1, 1.8, 0.012, SP.sky);                                       // the glass, proud of it
    }
    // the walls clad to 1.2 m in marble, stopping at the door's casing and the glass
    const edges = stateEdges(F, room);
    for (let i = 0; i < edges.length; i++) stateRun(F, edges[i], 0.225, 1.2, 0.012, "marble", 0xeae6de, { seg: 2.2 });
    // shower in the far corner, glass on two sides
    const sd = d1 - 0.65, sl = l0 + 0.65;
    F.fbox("tile", sd - 0.01, sl + 0.01, FIN_FLOOR - 0.0005, RUG_T, 1.08, 1.08, 0xd9dbd8);   // the tray, 2 cm off both walls
    F.box(sd - 0.56, sl, 0, 2.1, 0.02, 1.12, SP.sky, SOLID);
    F.box(sd, sl + 0.56, 0, 2.1, 1.12, 0.02, SP.sky, SOLID);
  }
  // a kitchen run along a wall (axis "l": the wall at l = face, running d0..d1)
  function stateKitchenRun(F, axis, face, s, a0, a1) {
    const put = function (n0, n1, y0, y1, col, o) {
      const n = face + s * (n0 + n1) / 2, dn = n1 - n0;
      if (axis === "d") return F.box(n, (a0 + a1) / 2, y0, y1, dn, a1 - a0, col, o);
      return F.box((a0 + a1) / 2, n, y0, y1, a1 - a0, dn, col, o);
    };
    const fput = function (k, n0, n1, y0, y1, col, a0x, a1x) {
      const A0 = a0x != null ? a0x : a0, A1 = a1x != null ? a1x : a1;
      const n = face + s * (n0 + n1) / 2, dn = n1 - n0;
      if (axis === "d") F.fbox(k, n, (A0 + A1) / 2, y0, y1, dn, A1 - A0, col);
      else F.fbox(k, (A0 + A1) / 2, n, y0, y1, A1 - A0, dn, col);
    };
    put(0.05, 0.62, 0, 0.1, SP.black);                                    // kick
    { const m = put(0, 0.62, 0.1, 0.88, SP.cream, SOLID); if (m && m.isObject3D) m.visible = false; }   // base run (its collider)
    // the finish: painted shaker doors in frames, a honed marble top and a
    // marble splashback, brass knobs
    fput("paint", 0, 0.62, 0.1, 0.88, 0xe9e4d6);
    fput("marble", 0, 0.66, 0.88, 0.92, 0xeeeae2);
    fput("marble", 0.006, 0.018, 0.92, 1.45, 0xe6e2d8);                     // splashback, on the plaster
    fput("paint", 0, 0.36, 1.45, 2.2, 0xe9e4d6);
    const nd = Math.max(1, Math.round((a1 - a0) / 0.6)), st = (a1 - a0) / nd;
    for (let i = 0; i < nd; i++) {
      const c0 = a0 + st * i + 0.03, c1 = a0 + st * (i + 1) - 0.03;
      fput("paint", 0.62, 0.636, 0.16, 0.82, 0xf1ede2, c0, c1);
      fput("paint", 0.36, 0.376, 1.5, 2.15, 0xf1ede2, c0, c1);
      fput("flat", 0.636, 0.66, 0.72, 0.745, 0xb99347, (c0 + c1) / 2 - 0.012, (c0 + c1) / 2 + 0.012);
    }
  }

  // a single dressed room for a plate the plans below were not written for
  // (a changed shell): trim, windows, a table under a light. Never bare.
  function stateFallback(F, key, name) {
    const room = stateRoom(F, { key: key, name: name, d0: 0, d1: F.D, l0: -F.half, l1: F.half, floor: SP.oak, drape: SP.red });
    const t = statePiece(F, "table", F.D / 2, 0, F.latD, { len: Math.min(6, F.D * 0.4), deep: 1.4, seats: 8, tone: "exec" });
    stateChandelier(F, F.D / 2, 0, 1.0, room);
    presidentialRoom(key, name, F.h, F.r, presidentialUse(t), F.symbols, null, { center: F.P(F.D / 2, 0) });
    return stateOut(F);
  }

  /* ========================================================================
     THE STATE FLOOR (Mansion, storey 0).
       front:  the ENTRANCE HALL (the grand stair rises from its west end),
               a screen of columns, then the CROSS HALL, the spine
       east:   the EAST ROOM
       back:   the STATE DINING ROOM, the BLUE ROOM, the service hall, and
               the Situation Room (presidency.js) behind its own door
     ======================================================================== */
  function* progStateHall(r, h, opts) {
    // the first presidential program built: the world-rebuild boundary for
    // the ledger below
    presidentialReset();
    armStateFit();
    // no eager covering or ceiling strip: the finish is this storey's floor and ceiling
    const F = stateFrame(h, r);
    if (F.D < 28 || F.W < 44) return stateFallback(F, "statehall", "State Entrance Hall");
    const HW = F.half, D = F.D;
    // the grand stair on this floor (the reserve that opens slab 1)
    let stair = null, core = null;
    for (let i = 0; i < F.holes.length; i++) {
      const H = F.holes[i];
      if (H.levels && H.levels.indexOf(1) >= 0) stair = H; else if (!core || H.d1 > core.d1) core = H;
    }
    const stairE = stair ? stair.l1 + 0.25 : -HW + 4.0;
    // THE SITUATION ROOM'S PLATE. This plan decides where the state floor's
    // rooms are, so it decides this one too: the back corner on the east
    // flank, from a pier on the back facade to the flank wall, behind the
    // Cross Hall. presidency.js builds the room on exactly this rect
    // (b._sitRoom, world coords); site.layout.sitRoom is its fallback only.
    const dEH = 7.0, dXH = 14.0;
    const sr = { d0: dXH + 3.1, d1: D, l0: stateSnap(F, "d1", 12.5), l1: HW };
    {
      const wr = F.rect(sr.d0, sr.d1, sr.l0, sr.l1);
      const fr = F.P(sr.d0, (sr.l0 + sr.l1) / 2);
      F.b._sitRoom = { minX: F.h.ox + wr.x0, maxX: F.h.ox + wr.x1, minZ: F.h.oz + wr.z0, maxZ: F.h.oz + wr.z1, y: F.Y, ceil: F.Y + F.CL,
        // the door is in the wall that faces the Cross Hall: its centre, and the way out
        door: { x: F.h.ox + fr.x, z: F.h.oz + fr.z, nx: -F.nx, nz: -F.nz } };
    }
    const lEHe = stateSnap(F, "d0", 11.5);                 // the East Room's west wall
    const lSvc = stateSnap(F, "d1", -19.5);                // service hall | dining
    const lDB = stateSnap(F, "d1", -3.95);                 // dining | Blue Room
    const lBE = sr.l0;                                    // Blue Room | Situation Room
    let usable = 0;

    yield;
    // ---- walls -------------------------------------------------------------
    const eastDoor = (lEHe + HW) / 2;
    stateWall(F, "d", dEH, lEHe, HW, [{ c: eastDoor, w: 1.7, leaf: true, swing: -1, grand: true, label: "the East Room" }]);
    stateWall(F, "l", lEHe, 0, dEH, [{ c: 5.0, w: 1.7, leaf: true, swing: 1, grand: true, label: "the East Room" }]);
    const dinC = (lSvc + lDB) / 2, bluC = (lDB + lBE) / 2;
    stateWall(F, "d", dXH, lSvc, lBE, [
      { c: dinC, w: 1.9, leaf: true, swing: 1, grand: true, label: "the State Dining Room" },
      { c: bluC, w: 1.9, leaf: true, swing: 1, grand: true, label: "the Blue Room" },
    ]);
    stateWall(F, "l", lSvc, dXH, D, [{ c: 18.6, w: 1.1, leaf: true, swing: 1, label: "the Armory" }]);
    stateWall(F, "l", lDB, dXH, D, [{ c: (dXH + D) / 2, w: 1.7, leaf: true, swing: 1, grand: true, label: "the Blue Room" }]);
    if (sr.d0 > dXH + 0.3) stateWall(F, "l", lBE + 0.05, dXH, sr.d0, [], { t: 0.1 });      // (its face in one plane with the Situation Room's own: they stood 10 cm apart, with a raw end between)
    // the Situation Room's own walls, which presidency.js draws: filed so the
    // trim round the Blue Room and the lobby runs to them and stops at its door
    const srDoorL = (sr.l0 + sr.l1) / 2;
    {
      F.walls.push({ axis: "l", at: sr.l0, from: sr.d0, to: sr.d1, t: 0, ops: [] });
      F.walls.push({ axis: "d", at: sr.d0, from: sr.l0, to: sr.l1, t: 0, ops: [{ c: srDoorL, w: 2.4, h: 2.7 }] });
    }
    // the core's front and flank: its own walls, filed the same way
    if (core) {
      F.walls.push({ axis: "d", at: core.d0, from: core.l0, to: core.l1, t: 0, ops: [{ c: (core.l0 + core.l1) / 2, w: 1.6, h: 2.3 }] });
      F.walls.push({ axis: "l", at: core.l1, from: core.d0, to: core.d1, t: 0, ops: [] });
    }

    yield;
    // ---- rooms -------------------------------------------------------------
    const EH = stateRoom(F, { key: "entrancehall", name: "Entrance Hall", d0: 0, d1: dEH, l0: -HW, l1: lEHe, floor: SP.marble, drape: SP.red });
    const XH = stateRoom(F, { key: "crosshall", name: "Cross Hall", d0: dEH, d1: dXH, l0: -HW, l1: HW, floor: SP.marble, drape: SP.red });
    const LB = stateRoom(F, { key: "sitlobby", name: "Situation Room lobby", d0: dXH, d1: sr.d0, l0: lBE, l1: HW, floor: SP.marble, drape: SP.red });
    const ER = stateRoom(F, { key: "eastroom", name: "East Room", d0: 0, d1: dEH, l0: lEHe, l1: HW, floor: SP.oak, drape: SP.rugGold, wains: SP.cream });
    const DR = stateRoom(F, { key: "statedining", name: "State Dining Room", d0: dXH, d1: D, l0: lSvc, l1: lDB, floor: SP.oak, drape: SP.red, wains: SP.walnut });
    const BR = stateRoom(F, { key: "blueroom", name: "Blue Room", d0: dXH, d1: D, l0: lDB, l1: lBE, floor: SP.oak, drape: SP.blue, wains: SP.blue });
    const SH = stateRoom(F, { key: "servicehall", name: "Armory", d0: dXH, d1: D, l0: -HW, l1: lSvc, floor: SP.tile, rail: null, ceil: 0xf2f2ee });

    yield;
    // ---- the ENTRANCE HALL ---------------------------------------------------
    // a screen of columns between it and the Cross Hall, with a clear bay on
    // the door axis; the architrave they carry runs under the ceiling
    const colW = Math.max(stairE + 1.2, -HW + 5.2);
    const piers = [];
    for (let l = F.doorL + 2.0; l < lEHe - 1.0; l += 3.9) piers.push(l);
    for (let l = F.doorL - 2.0; l > colW; l -= 3.9) piers.push(l);
    for (let i = 0; i < piers.length; i++) {
      const l = piers[i];
      // a ROUND marble column on a square plinth: a torus base, an entasised
      // shaft (three drums, the middle a hair fuller), a necking ring and a
      // square abacus under the architrave. The eager box is its collider.
      ghost(F, dEH, l, 0, F.CL - 0.46, 0.62, 0.62);
      finSolid(F, "marble", dEH, l, 0, 0.30, 0.86, 0.86, SP.marbleD, 0xc9c1b2);
      finCylAt(F, "marble", dEH, l, 0.30, 0.36, 0.72, 0xe6e1d6, 4, 24);
      finCylAt(F, "marble", dEH, l, 0.36, 0.42, 0.64, 0xece8df, 4, 24);
      const sh0 = 0.42, sh1 = F.CL - 0.70, sh3 = (sh1 - sh0) / 3;
      finCylAt(F, "marble", dEH, l, sh0, sh0 + sh3, 0.56, 0xf2efe8, 0, 24);
      finCylAt(F, "marble", dEH, l, sh0 + sh3, sh0 + 2 * sh3, 0.575, 0xf2efe8, 0, 24);
      finCylAt(F, "marble", dEH, l, sh0 + 2 * sh3, sh1, 0.55, 0xf2efe8, 0, 24);
      finCylAt(F, "paint", dEH, l, F.CL - 0.70, F.CL - 0.62, 0.64, PAINT_WOOD, 12, 24);
      F.fbox("paint", dEH, l, F.CL - 0.62, F.CL - 0.46, 0.84, 0.84, PAINT_WOOD);
    }
    if (piers.length) {
      const pl0 = Math.min.apply(null, piers) - 0.6, pl1 = Math.min(lEHe, Math.max.apply(null, piers) + 0.6);
      F.fbox("paint", dEH, (pl0 + pl1) / 2, F.CL - 0.40, F.CL, 0.64, pl1 - pl0, PAINT_WOOD);
      F.fbox("paint", dEH, (pl0 + pl1) / 2, F.CL - 0.46, F.CL - 0.40, 0.70, pl1 - pl0, PAINT_WOOD);
    }
    stateRug(F, 3.8, F.doorL, 5.6, 2.8, SP.rugRed, SP.gold, 0.16);            // the red carpet in from the door
    stateCoffers(F, 0, dEH, colW, lEHe, 3.6);
    stateChandelier(F, dEH / 2, F.doorL - 7.5, 1.1, EH);
    stateChandelier(F, dEH / 2, F.doorL + 5.0, 1.1, EH);
    // trees either side of the door, benches under the front windows
    for (const e of [-1, 1]) {
      statePiece(F, "planter", 1.1, F.doorL + e * 2.3, 0, { kind: "tree", s: 1.2 });
      usable += presidentialUse(statePiece(F, "bench", 0.7, F.doorL + e * 6.2, F.face(1, 0), { len: 2.2, tone: "exec" }));
    }
    // the Steinway, as a state hall has; the President's portrait on the wall
    stateGrandPiano(F, 3.9, F.doorL - 9.2, 1);
    statePainting(F, "l", lEHe - ST_T / 2, 2.2, -1, 1.3, 2.9, 1.3, 0x3a3b4a);

    yield;
    // ---- the CROSS HALL ---------------------------------------------------
    stateRug(F, (dEH + dXH) / 2 + 0.3, (colW + HW - 1.0) / 2, 2.4, HW - 1.0 - colW, SP.rugRed, SP.gold, 0.14);
    stateCoffers(F, dEH, dXH, colW, HW, 3.6);
    for (const l of [F.doorL - 12, F.doorL + 2, F.doorL + 16]) if (l > colW && l < HW - 1) stateChandelier(F, (dEH + dXH) / 2, l, 1.0, XH);
    // portraits on the back wall between the doors, a bench under two of them
    const back = dXH - ST_T / 2;
    const portraitsAt = [lSvc + 3.0, (dinC + bluC) / 2 - 3.2, (dinC + bluC) / 2 + 3.2, lBE - 2.5];
    for (let i = 0; i < portraitsAt.length; i++) {
      const l = portraitsAt[i];
      if (Math.abs(l - dinC) < 1.8 || Math.abs(l - bluC) < 1.8) continue;
      statePainting(F, "d", back, l, -1, 1.45, 2.95, 1.1, i % 2 ? 0x3d4a5a : 0x4a3a33);
      if (i === 1 || i === 2) usable += presidentialUse(statePiece(F, "bench", back - 0.4, l, F.face(-1, 0), { len: 1.9, tone: "exec" }));
    }
    // the Situation Room lobby: a Secret Service desk and the two standards
    {
      usable += presidentialUse(statePiece(F, "desk", (dXH + sr.d0) / 2, HW - 1.3, F.face(0, -1), { len: 1.5, tone: "exec" }));
      for (const e of [-1, 1]) stateStandard(F, sr.d0 - 0.45, srDoorL + e * 1.95, e < 0 ? "nation" : "standard", false, e);
    }

    yield;
    // ---- the EAST ROOM ------------------------------------------------------
    const erC = (lEHe + HW) / 2;
    stateRug(F, dEH / 2, erC, dEH - 1.6, HW - lEHe - 2.0, SP.rugCream, SP.rugGold, 0.3);
    stateCoffers(F, 0, dEH, lEHe, HW, 3.2);
    stateChandelier(F, dEH / 2, erC - 4.0, 1.2, ER);
    stateChandelier(F, dEH / 2, erC + 4.0, 1.2, ER);
    statePainting(F, "d", dEH - ST_T / 2, eastDoor - 3.6, -1, 1.2, 3.1, 1.3, 0x3a3b4a);
    statePainting(F, "d", dEH - ST_T / 2, eastDoor + 3.6, -1, 1.2, 3.1, 1.3, 0x4a3a33);
    usable += presidentialUse(statePiece(F, "sofa", dEH / 2, HW - 0.55, F.face(0, -1), { len: 2.4, tone: "warm" }));
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", dEH / 2 + e * 2.0, HW - 0.7, F.face(0, -1), { tone: "warm" }));
    for (const e of [-1, 1]) statePiece(F, "planter", dEH - 0.7, lEHe + 0.8 + (e > 0 ? HW - lEHe - 1.6 : 0), 0, { kind: "tree" });

    yield;
    // ---- the STATE DINING ROOM ----------------------------------------------
    const dmid = (dXH + D) / 2;
    stateRug(F, dmid, dinC, Math.min(14, D - dXH - 3), Math.min(7.6, lDB - lSvc - 3), SP.rugRed, SP.gold, 0.3);
    const table = statePiece(F, "table", dmid, dinC, F.latD, { len: 10.2, deep: 1.5, seats: 20, tone: "warm" });
    usable += presidentialUse(table);
    stateCoffers(F, dXH, D, lSvc, lDB, 3.8);
    stateChandelier(F, dmid - 3.4, dinC, 1.2, DR);
    stateChandelier(F, dmid + 3.4, dinC, 1.2, DR);
    const fire1 = stateFireplace(F, "l", lSvc + ST_T / 2, 28.4, 1, { canvas: 0x4a3a33 });
    for (const dd of [dXH + 4.4, D - 4.4]) {
      statePiece(F, "credenza", dd, lDB - ST_T / 2 - 0.3, F.face(0, -1), { len: 2.4, h: 0.9, deep: 0.5, tone: "warm" });
      statePainting(F, "l", lDB - ST_T / 2, dd, -1, 1.4, 2.8, 1.2, 0x3d4a5a);
    }

    yield;
    // ---- the BLUE ROOM ------------------------------------------------------
    // the oval reception room of the house: an oval of carpet, a round of
    // seats about one table, a fireplace, the country's portraits
    const bmid = (dXH + D) / 2 + 0.6;
    // (it was seven strips a metre wide: from the door a rug with steps in it)
    const bra = 4.2, brb = Math.max(1.2, Math.min(6.6, (lBE - lDB) / 2 - 1.3));
    if (CBZ.fitoutDecalTex && blueRugTex(bra, brb)) { const q = F.P(bmid, bluC); F.decals.push({ id: "bluerug", x: q.x, z: q.z, w: 2 * bra, d: 2 * brb, y: F.Y + FIN_FLOOR + 0.008, yaw: F.latD }); }
    const bt = F.P(bmid, bluC);
    presidentialPiece("coffee", r, h, bt.x, bt.z, F.latD, { len: 1.3, deep: 0.8, tone: "warm" });
    for (const e of [-1, 1]) {
      usable += presidentialUse(statePiece(F, "sofa", bmid, bluC + e * 1.75, F.face(0, -e), { len: 2.4, tone: "warm" }));
      usable += presidentialUse(statePiece(F, "armchair", bmid + e * 1.85, bluC, F.face(-e, 0), { tone: "warm" }));
    }
    stateChandelier(F, bmid, bluC, 1.3, BR);
    stateFireplace(F, "l", lBE, bmid, -1, { canvas: 0x2f3f5a });
    for (const dd of [dXH + 3.4, D - 3.4]) statePainting(F, "l", lDB + ST_T / 2, dd, 1, 1.35, 2.85, 1.2, 0x3a3b4a);
    for (const e of [-1, 1]) statePiece(F, "planter", D - 1.0, bluC + e * ((lBE - lDB) / 2 - 1.0), 0, { kind: "tree", s: 0.9 });

    yield;
    // ---- the ARMORY (the service hall) -----------------------------------------------------
    // the detail's guard room and its arms: what hangs and stands in it is city/whitehouse_armoury.js
    if (CBZ.whArmoury) CBZ.whArmoury.room(F, { d0: dXH + ST_T / 2, d1: D, l1: lSvc - ST_T / 2, door: 18.6, core: core });
    stateDome(F, (dXH + D) / 2, (Math.max(stairE, core ? core.l1 : -HW) + lSvc) / 2, SH);

    yield;
    // ---- the ledger ------------------------------------------------------------
    const entry = F.P(0, F.doorL);
    const A = { x: entry.x, z: entry.z, nx: F.nx, nz: F.nz, tx: F.tx, tz: F.tz, depth: D, span: F.W };
    presidentialRoom("statehall", "State Entrance Hall", h, r, usable, F.symbols, A, {
      diplomaticSalon: bt,
      crossHall: F.P((dEH + dXH) / 2, 0),
      sitRoomDoor: F.P(sr.d0 - 1.2, srDoorL),
      grandStair: stair ? F.P(Math.max(0.8, stair.d0 - 1.2), (stair.l0 + stair.l1) / 2) : null,
      stateDiningTable: F.P(dmid, dinC),
      fireplace: fire1,
    });
    for (const rm of [DR, BR, ER]) presidentialRoom(rm.key, rm.name, h, { x0: rm.rectL.x0, x1: rm.rectL.x1, z0: rm.rectL.z0, z1: rm.rectL.z1, y: r.y }, 0, 0, null, {});
    return stateOut(F);
  }

  // the plate's own edge in the frame where a wall that is not ours bounds it
  // (the grand stair hall's partition on the family floor): its face
  function statePlateL(F) {
    const a = F.toF(F.r.x0, F.r.z0), c = F.toF(F.r.x1, F.r.z1);
    const l0 = Math.min(a.l, c.l), l1 = Math.max(a.l, c.l);
    return {
      l0: l0 > -F.half + 0.5 ? l0 - 0.07 : -F.half,
      l1: l1 < F.half - 0.5 ? l1 + 0.07 : F.half,
    };
  }
  function stateCore(F) {
    let core = null;
    for (let i = 0; i < F.holes.length; i++) { const H = F.holes[i]; if (!H.levels && (!core || H.d1 > core.d1)) core = H; }
    return core;
  }

  /* ========================================================================
     THE FAMILY FLOOR (Mansion, storey 1). The grand stair lands in its own
     hall to the west; you come through its door into the CENTRE HALL, the
     family's long sitting hall. Off it:
       front:  a guest bedroom, the FAMILY SALON (the balcony doors on the
               axis), the MASTER BEDROOM with its bath and dressing room
       back:   the FAMILY DINING ROOM, a kitchen, the STUDY, the den
     ======================================================================== */
  function* progStateResidence(r, h, opts) {
    armStateFit();
    // no eager covering or ceiling strip: the finish is this storey's floor and ceiling
    const F = stateFrame(h, r);
    if (F.D < 28 || F.W < 44) return stateFallback(F, "stateresidence", "The Residence");
    const HW = F.half, D = F.D;
    const PL = statePlateL(F), lW = PL.l0;
    const core = stateCore(F);
    const lCoreE = core ? core.l1 : lW;
    const dC0 = stateSnap(F, "l+", D / 2), dC1 = stateSnap(F, "l+", D * 0.81);
    const lA = stateSnap(F, "d0", -7.93), lB = stateSnap(F, "d0", 7.93), lC = stateSnap(F, "d0", 19.83);
    const lK0 = stateSnap(F, "d1", -7.93), lK1 = stateSnap(F, "d1", -3.97), lS1 = stateSnap(F, "d1", 11.9);
    const dBath = stateSnap(F, "l+", 8.3);
    // where the grand stair's landing door is in the stair hall wall
    // the grand stair lands 2.2 m past its top nosing (govcomplex.js §1d)
    let landD = (dC0 + dC1) / 2;
    for (let i = 0; i < F.holes.length; i++) if (F.holes[i].levels && F.holes[i].levels.indexOf(1) >= 0) landD = F.holes[i].d1 + 2.2;
    const site = stateSite(F);
    if (site && site.grandStair && site.grandStair.landing) landD = F.toF(site.grandStair.landing.x - F.h.ox, site.grandStair.landing.z - F.h.oz).d;
    let usable = 0;
    yield;
    // ---- walls
    const gC = (lW + lA) / 2, mC = (lB + lC) / 2, dsC = (lC + HW) / 2;
    stateWall(F, "d", dC0, lW, HW, [
      { c: gC, w: 1.1, leaf: true, swing: -1, label: "the guest room" },
      { c: 0, w: 2.6, leaf: false, h: 3.2, grand: true },
      { c: mC, w: 1.3, leaf: true, swing: -1, grand: true, label: "the bedroom" },
      { c: dsC, w: 1.0, leaf: true, swing: -1, label: "the dressing room" },
    ], { casing: SP.cream });
    const fdC = (lCoreE + lK0) / 2, stC = (lK1 + lS1) / 2, dnC = (lS1 + HW) / 2;
    stateWall(F, "d", dC1, lCoreE, HW, [
      { c: fdC, w: 1.4, leaf: true, swing: 1, grand: true, label: "the dining room" },
      { c: (lK0 + lK1) / 2, w: 1.0, leaf: true, swing: 1, label: "the kitchen" },
      { c: stC, w: 1.3, leaf: true, swing: 1, grand: true, label: "the study" },
      { c: dnC, w: 1.1, leaf: true, swing: 1, label: "the den" },
    ]);
    stateWall(F, "l", lA, 0, dC0, []);
    stateWall(F, "l", lB, 0, dC0, []);
    stateWall(F, "l", lC, 0, dC0, [
      { c: dBath / 2 + 0.3, w: 0.95, leaf: true, swing: 1, label: "the bathroom" },
      { c: (dBath + dC0) / 2, w: 0.95, leaf: true, swing: 1, label: "the dressing room" },
    ]);
    stateWall(F, "d", dBath, lC, HW, [{ c: dsC, w: 0.9, leaf: true, swing: -1, label: "the bathroom" }]);
    stateWall(F, "l", lK0, dC1, D, [{ c: (dC1 + D) / 2, w: 1.0, leaf: true, swing: 1, label: "the kitchen" }]);
    stateWall(F, "l", lK1, dC1, D, []);
    stateWall(F, "l", lS1, dC1, D, []);
    // the stair hall's partition (govcomplex.js draws it) and the core
    F.walls.push({ axis: "l", at: lW, from: dC0, to: dC1, t: 0, ops: [{ c: landD, w: 2.6, h: 3.0 }] });
    if (core) {
      F.walls.push({ axis: "l", at: core.l1, from: Math.max(core.d0, dC1), to: core.d1, t: 0, ops: [] });
      F.walls.push({ axis: "d", at: core.d0, from: lW, to: core.l1, t: 0, ops: [] });
    }
    yield;
    // ---- rooms
    const CH = stateRoom(F, { key: "centrehall", name: "Centre Hall", d0: dC0, d1: dC1, l0: lW, l1: HW, floor: SP.oak, drape: SP.rugGold });
    const GB = stateRoom(F, { key: "guestroom", name: "Guest Bedroom", d0: 0, d1: dC0, l0: lW, l1: lA, floor: SP.oak, drape: SP.green });
    const FS = stateRoom(F, { key: "familysalon", name: "Family Salon", d0: 0, d1: dC0, l0: lA, l1: lB, floor: SP.oak, drape: SP.rugGold, wains: SP.cream });
    const MB = stateRoom(F, { key: "privatesuite", name: "Master Bedroom", d0: 0, d1: dC0, l0: lB, l1: lC, floor: SP.oak, drape: SP.blue });
    const BA = stateRoom(F, { key: "masterbath", name: "Master Bath", d0: 0, d1: dBath, l0: lC, l1: HW, floor: SP.tile, rail: null, skirt: SP.marble, ceil: 0xf2f2ee });
    const DS = stateRoom(F, { key: "dressing", name: "Dressing Room", d0: dBath, d1: dC0, l0: lC, l1: HW, floor: SP.oak, drape: SP.blue });
    const FD = stateRoom(F, { key: "familydining", name: "Family Dining Room", d0: dC1, d1: D, l0: lCoreE, l1: lK0, floor: SP.oak, drape: SP.red, wains: SP.walnut });
    const KI = stateRoom(F, { key: "kitchen", name: "Kitchen", d0: dC1, d1: D, l0: lK0, l1: lK1, floor: SP.tile, rail: null, ceil: 0xf2f2ee });
    const SY = stateRoom(F, { key: "study", name: "Study", d0: dC1, d1: D, l0: lK1, l1: lS1, floor: SP.oak, drape: SP.green, wains: SP.walnut });
    const DN = stateRoom(F, { key: "den", name: "Den", d0: dC1, d1: D, l0: lS1, l1: HW, floor: SP.oak, drape: SP.rugGold });
    const cm = (dC0 + dC1) / 2;

    yield;
    // ---- CENTRE HALL: a long runner, two sitting groups, a piano, books
    stateRug(F, cm, (lW + 2.8 + HW - 1.0) / 2, 2.2, HW - 1.0 - (lW + 2.8), SP.rugGold, SP.rugRed, 0.16);
    for (const l of [-12, 4, 18]) stateChandelier(F, cm, l, 0.9, CH);
    // west group, clear of the landing and the dining door
    const g1 = lK0 - 2.2;
    usable += presidentialUse(statePiece(F, "sofa", dC1 - 0.65, g1, F.face(-1, 0), { len: 2.4, tone: "warm" }));
    presidentialPiece("coffee", r, h, F.P(dC1 - 1.95, g1).x, F.P(dC1 - 1.95, g1).z, F.latL, { len: 1.2, deep: 0.6, tone: "warm" });
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", dC1 - 3.05, g1 + e * 1.2, F.face(1, 0), { tone: "warm" }));
    // east group by the master bedroom
    const g2 = lB + 0.2;
    usable += presidentialUse(statePiece(F, "sofa", dC0 + 0.65, g2, F.face(1, 0), { len: 2.4, tone: "warm" }));
    presidentialPiece("coffee", r, h, F.P(dC0 + 1.95, g2).x, F.P(dC0 + 1.95, g2).z, F.latL, { len: 1.2, deep: 0.6, tone: "warm" });
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", dC0 + 3.05, g2 + e * 1.2, F.face(-1, 0), { tone: "warm" }));
    stateGrandPiano(F, cm, HW - 2.2, -1);
    stateBookcase(F, "d", dC1 - ST_T / 2, -1.0, -1, 2.2, 2.5);
    stateBookcase(F, "d", dC1 - ST_T / 2, 12.9, -1, 2.4, 2.5);

    yield;
    // ---- FAMILY SALON: the fireplace group, a writing table, the balcony doors
    const fsC = (lA + lB) / 2;
    const fireD = dC0 * 0.58;
    stateRug(F, fireD, lA + 4.0, 5.4, 5.6, SP.rugGreen, SP.rugGold, 0.24);
    stateFireplace(F, "l", lA + ST_T / 2, fireD, 1, { canvas: 0x4a5a3f });
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", fireD + e * 1.45, lA + 2.1, F.face(-e, 0), { tone: "warm" }));
    const lowT = F.P(fireD, lA + 3.4);
    presidentialPiece("coffee", r, h, lowT.x, lowT.z, F.latD, { len: 1.3, deep: 0.7, tone: "warm" });
    usable += presidentialUse(statePiece(F, "sofa", fireD, lA + 4.75, F.face(0, -1), { len: 2.4, tone: "warm" }));
    usable += presidentialUse(statePiece(F, "table", dC0 * 0.58, lB - 2.6, F.latD, { len: 1.8, deep: 0.9, seats: 4, tone: "warm" }));
    stateBookcase(F, "l", lB - ST_T / 2, dC0 * 0.25, -1, 2.4, 2.5);
    stateChandelier(F, dC0 * 0.45, fsC, 1.0, FS);
    // the balcony doors, on the axis in the front wall: a pair of glazed
    // leaves in a cased opening (president_public.js steps you out through them)
    for (const e of [-1, 1]) {
      F.box(0.03, e * 0.42, 0.02, 2.75, 0.05, 0.78, SP.sky, { emissive: SP.sky, ei: 0.35, cast: false });   // between the post and the frame
      for (let q = 1; q < 4; q++) F.box(0.06, e * 0.42, 0.02 + q * 0.68, 0.05 + q * 0.68, 0.03, 0.8, SP.cream);
      F.box(0.06, e * 0.87, 0, 2.95, 0.06, 0.12, SP.cream);
    }
    F.box(0.06, 0, 2.75, 2.95, 0.06, 1.86, SP.cream);
    F.box(0.06, 0, 0, 2.95, 0.05, 0.06, SP.cream);
    F.lights++;

    yield;
    // ---- MASTER BEDROOM: the bed's head against the bath wall, a table
    // either side, a bench at its foot, two chairs in the window
    // between the bath door and the dressing-room door in that wall
    const bedD = (dBath / 2 + 0.3 + (dBath + dC0) / 2) / 2;
    const bedL = lC - ST_T / 2 - 1.26;
    stateRug(F, bedD, bedL - 0.6, 3.6, 4.0, SP.rugBlue, SP.rugGold, 0.2);
    const bed = statePiece(F, "bed", bedD, bedL, F.face(0, 1), { len: 2.2, wide: 1.95, tone: "warm" });
    usable += presidentialUse(bed);
    for (const e of [-1, 1]) stateSideLamp(F, bedD + e * 1.35, lC - ST_T / 2 - 0.35, MB, true);
    usable += presidentialUse(statePiece(F, "bench", bedD, bedL - 1.45, F.face(0, -1), { len: 1.5, back: false, tone: "warm" }));
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", 1.4, (lB + bedL) / 2 - 0.6 + e * 1.0, F.face(0, -e), { tone: "warm" }));
    statePiece(F, "credenza", bedD, lB + ST_T / 2 + 0.3, F.face(0, 1), { len: 2.0, h: 0.95, tone: "warm" });
    statePainting(F, "l", lB + ST_T / 2, bedD, 1, 1.5, 2.6, 1.3, 0x4a5a3f);
    stateDome(F, bedD, (lB + lC) / 2, MB);
    yield;
    // ---- BATH + DRESSING
    stateBath(F, BA);
    stateDome(F, dBath / 2, (lC + HW) / 2, BA);
    for (const dd of [dBath + 1.2, dC0 - 1.2]) statePiece(F, "wardrobe", dd, HW - 0.35, F.face(0, -1), { len: 2.2, h: 2.4, tone: "warm" });
    usable += presidentialUse(statePiece(F, "bench", (dBath + dC0) / 2, (lC + HW) / 2 - 0.3, F.face(0, 1), { len: 1.2, back: false, tone: "warm" }));
    stateDome(F, (dBath + dC0) / 2, (lC + HW) / 2, DS);

    yield;
    // ---- GUEST BEDROOM
    const gbD = dC0 * 0.5, gbL = lW + 1.3;
    const gbed = statePiece(F, "bed", gbD, gbL, F.face(0, -1), { len: 2.1, wide: 1.6, tone: "warm" });
    usable += presidentialUse(gbed);
    for (const e of [-1, 1]) stateSideLamp(F, gbD + e * 1.2, lW + 0.35, GB);
    statePiece(F, "wardrobe", dC0 - 0.45, lA - 2.0, F.face(-1, 0), { len: 2.0, h: 2.3, tone: "warm" });
    usable += presidentialUse(statePiece(F, "armchair", 1.6, lA - 1.4, F.face(1, -1), { tone: "warm" }));
    stateRug(F, gbD, gbL + 1.4, 3.2, 3.4, SP.rugGreen, SP.rugCream, 0.18);
    stateDome(F, gbD, (lW + lA) / 2, GB);

    yield;
    // ---- FAMILY DINING
    const fdD = (dC1 + D) / 2;
    stateRug(F, fdD, fdC, D - dC1 - 1.6, 4.8, SP.rugRed, SP.rugGold, 0.2);
    usable += presidentialUse(statePiece(F, "table", fdD, fdC, F.latL, { len: 3.2, deep: 1.2, seats: 8, tone: "warm" }));
    stateChandelier(F, fdD, fdC, 1.0, FD);
    statePiece(F, "credenza", dC1 + ST_T / 2 + 0.3, lCoreE + 1.8, F.face(1, 0), { len: 2.0, h: 0.9, tone: "warm" });
    yield;
    // ---- KITCHEN
    stateKitchenRun(F, "l", lK1 - ST_T / 2, -1, dC1 + 1.0, D - 0.2);
    F.box(dC1 + 0.55, lK1 - ST_T / 2 - 0.4, 0, 1.95, 0.8, 0.7, 0xdcdcd8, SOLID);     // the refrigerator
    stateDome(F, fdD, (lK0 + lK1) / 2, KI);
    yield;
    // ---- STUDY (the Treaty Room): a writing table, books on both walls
    const syD = (dC1 + D) / 2;
    usable += presidentialUse(statePiece(F, "table", syD, stC, F.latL, { len: 2.6, deep: 1.1, seats: 2, tone: "exec" }));
    stateBookcase(F, "l", lK1 + ST_T / 2, syD, 1, 3.4, 2.6);
    stateBookcase(F, "l", lS1 - ST_T / 2, syD, -1, 3.4, 2.6);
    stateChandelier(F, syD, stC, 0.9, SY);
    yield;
    // ---- DEN: a sofa facing the set
    const tvL = dnC + 3.4;
    statePiece(F, "credenza", dC1 + ST_T / 2 + 0.3, tvL, F.face(1, 0), { len: 2.2, h: 0.6, tone: "exec" });
    F.box(dC1 + ST_T / 2 + 0.3, tvL, 0.60, 1.50, 0.06, 1.6, SP.black);                           // the set, on the cabinet
    usable += presidentialUse(statePiece(F, "sofa", D - 0.75, tvL, F.face(-1, 0), { len: 2.4, tone: "warm" }));
    presidentialPiece("coffee", r, h, F.P(D - 2.1, tvL).x, F.P(D - 2.1, tvL).z, F.latL, { len: 1.2, deep: 0.6, tone: "warm" });
    stateDome(F, (dC1 + D) / 2, dnC, DN);

    const land = F.P(landD, lW + 1.2);
    const A = { x: land.x, z: land.z, nx: F.tx, nz: F.tz, tx: -F.nx, tz: -F.nz, depth: HW - lW, span: dC1 - dC0 };
    presidentialRoom("stateresidence", "The Residence", h, r, usable, F.symbols, A, {
      balconyDoor: F.P(1.5, 0),
      familySalon: lowT,
      presidentialBed: bed ? F.P(bedD, bedL) : null,
      familyDining: F.P(fdD, fdC),
      landing: land,
    });
    for (const rm of [FS, MB, FD, SY]) presidentialRoom(rm.key, rm.name, h, { x0: rm.rectL.x0, x1: rm.rectL.x1, z0: rm.rectL.z0, z1: rm.rectL.z1, y: r.y }, 0, 0, null, {});
    return stateOut(F);
  }

  /* ========================================================================
     THE THIRD FLOOR (Mansion, storey 2) — the private floor, reached by the
     service stair. The same centre hall line as the family floor below;
     front: a library, the SOLARIUM, a guest suite and its bath; back: a gym,
     a bedroom, a games room.
     ======================================================================== */
  function* progStatePrivate(r, h, opts) {
    armStateFit();
    // no eager covering or ceiling strip: the finish is this storey's floor and ceiling
    const F = stateFrame(h, r);
    if (F.D < 28 || F.W < 44) return stateFallback(F, "stateprivate", "The Third Floor");
    const HW = F.half, D = F.D;
    const PL = statePlateL(F), lW = PL.l0;
    const core = stateCore(F);
    const lCoreE = core ? core.l1 : lW;
    const dC0 = stateSnap(F, "l+", D / 2), dC1 = stateSnap(F, "l+", D * 0.81);
    const lA = stateSnap(F, "d0", -7.93), lB = stateSnap(F, "d0", 7.93), lC = stateSnap(F, "d0", 19.83);
    const lK0 = stateSnap(F, "d1", -7.93), lK1 = stateSnap(F, "d1", 7.93);
    let usable = 0;
    stateWall(F, "d", dC0, lW, HW, [
      { c: (lW + lA) / 2, w: 1.3, leaf: true, swing: -1, label: "the library" },
      { c: 0, w: 3.0, leaf: false, h: 3.1, grand: true },
      { c: (lB + lC) / 2, w: 1.1, leaf: true, swing: -1, label: "the guest suite" },
      { c: (lC + HW) / 2, w: 0.95, leaf: true, swing: -1, label: "the bathroom" },
    ]);
    stateWall(F, "d", dC1, lCoreE, HW, [
      { c: (lCoreE + lK0) / 2, w: 1.2, leaf: true, swing: 1, label: "the gym" },
      { c: (lK0 + lK1) / 2, w: 1.1, leaf: true, swing: 1, label: "the bedroom" },
      { c: (lK1 + HW) / 2, w: 1.3, leaf: true, swing: 1, label: "the games room" },
    ]);
    stateWall(F, "l", lA, 0, dC0, []);
    stateWall(F, "l", lB, 0, dC0, []);
    stateWall(F, "l", lC, 0, dC0, []);
    stateWall(F, "l", lK0, dC1, D, []);
    stateWall(F, "l", lK1, dC1, D, []);
    if (core) {
      F.walls.push({ axis: "l", at: core.l1, from: Math.max(core.d0, dC1), to: core.d1, t: 0, ops: [] });
      F.walls.push({ axis: "d", at: core.d0, from: lW, to: core.l1, t: 0, ops: [{ c: (core.l0 + core.l1) / 2, w: 1.6, h: 2.3 }] });
    }
    const CH = stateRoom(F, { key: "hall3", name: "Third Floor Hall", d0: dC0, d1: dC1, l0: lW, l1: HW, floor: SP.oak, drape: SP.rugGold });
    const LI = stateRoom(F, { key: "library", name: "Library", d0: 0, d1: dC0, l0: lW, l1: lA, floor: SP.oak, drape: SP.green, wains: SP.walnut });
    const SO = stateRoom(F, { key: "solarium", name: "Solarium", d0: 0, d1: dC0, l0: lA, l1: lB, floor: SP.tile, drape: SP.rugCream, rail: null });
    const GS = stateRoom(F, { key: "guestsuite", name: "Guest Suite", d0: 0, d1: dC0, l0: lB, l1: lC, floor: SP.oak, drape: SP.red });
    const GBA = stateRoom(F, { key: "guestbath", name: "Guest Bath", d0: 0, d1: dC0, l0: lC, l1: HW, floor: SP.tile, rail: null, skirt: SP.marble, ceil: 0xf2f2ee });
    const GY = stateRoom(F, { key: "gym", name: "Gym", d0: dC1, d1: D, l0: lCoreE, l1: lK0, floor: 0x2e3238, rail: null, skirt: SP.black });
    const BD = stateRoom(F, { key: "bedroom3", name: "Bedroom", d0: dC1, d1: D, l0: lK0, l1: lK1, floor: SP.oak, drape: SP.blue });
    const GR = stateRoom(F, { key: "gamesroom", name: "Games Room", d0: dC1, d1: D, l0: lK1, l1: HW, floor: SP.oak, drape: SP.green, wains: SP.walnut });
    const cm = (dC0 + dC1) / 2;
    // hall
    stateRug(F, cm, (lW + 3.5 + HW - 1.0) / 2, 2.0, HW - 1.0 - (lW + 3.5), SP.rugBlue, SP.rugGold, 0.14);
    for (const l of [-14, 2, 18]) stateDome(F, cm, l, CH);
    usable += presidentialUse(statePiece(F, "bench", dC1 - 0.45, 2.0, F.face(-1, 0), { len: 2.0, tone: "warm" }));
    // library: books on two walls, reading chairs, a table
    const liC = (Math.max(lW, -HW + 4.5) + lA) / 2;
    stateBookcase(F, "l", lA - ST_T / 2, dC0 * 0.5, -1, Math.min(5.0, dC0 - 3), 2.8);
    stateBookcase(F, "d", dC0 - ST_T / 2, liC + 2.5, -1, 3.0, 2.8);
    usable += presidentialUse(statePiece(F, "table", dC0 * 0.45, liC, F.latD, { len: 2.4, deep: 1.1, seats: 4, tone: "exec" }));
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", 2.0, liC + e * 1.5, F.face(1, 0), { tone: "warm" }));
    stateRug(F, dC0 * 0.45, liC, 4.4, 4.2, SP.rugRed, SP.rugGold, 0.2);
    stateChandelier(F, dC0 * 0.45, liC, 0.9, LI);
    // solarium: plants, cane seats round a low table, a round of chairs
    const soC = (lA + lB) / 2;
    for (const q of [[1.2, lA + 1.0], [1.2, lB - 1.0], [dC0 - 1.2, lA + 1.0], [dC0 - 1.2, lB - 1.0], [dC0 * 0.5, lA + 0.9], [dC0 * 0.5, lB - 0.9]])
      statePiece(F, "planter", q[0], q[1], 0, { kind: "tree", s: 1.1 });
    const soT = F.P(dC0 * 0.36, soC);
    presidentialPiece("coffee", r, h, soT.x, soT.z, F.latL, { len: 1.3, deep: 0.7, tone: "warm" });
    usable += presidentialUse(statePiece(F, "sofa", dC0 * 0.36 - 1.35, soC, F.face(1, 0), { len: 2.4, tone: "warm" }));
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", dC0 * 0.36 + 0.2, soC + e * 1.8, F.face(0, -e), { tone: "warm" }));
    usable += presidentialUse(statePiece(F, "table", dC0 * 0.72, soC, F.latL, { len: 1.2, deep: 1.2, seats: 4, tone: "warm" }));
    for (const dd of [dC0 * 0.3, dC0 * 0.7]) stateDome(F, dd, soC, SO);
    // guest suite
    const gsD = dC0 * 0.5, gsL = lC - ST_T / 2 - 1.24;
    usable += presidentialUse(statePiece(F, "bed", gsD, gsL, F.face(0, 1), { len: 2.1, wide: 1.6, tone: "warm" }));
    for (const e of [-1, 1]) stateSideLamp(F, gsD + e * 1.2, lC - ST_T / 2 - 0.35, GS);
    statePiece(F, "wardrobe", dC0 - 0.45, lB + 1.6, F.face(-1, 0), { len: 2.0, h: 2.3, tone: "warm" });
    usable += presidentialUse(statePiece(F, "armchair", 1.5, lB + 1.3, F.face(1, 1), { tone: "warm" }));
    stateDome(F, gsD, (lB + lC) / 2, GS);
    stateBath(F, GBA);
    stateDome(F, dC0 / 2, (lC + HW) / 2, GBA);
    // gym: a rubber floor, two machines, a rack, a bench, a mirror wall
    const gyD = (dC1 + D) / 2, gyC = (lCoreE + lK0) / 2;
    for (const e of [-1, 1]) {
      stateKit(F, "treadmill", gyD, gyC + e * 3.0, F.face(1, 0));
    }
    statePiece(F, "shelf", D - 0.45, gyC, F.face(-1, 0), { len: 2.0, h: 1.2 });
    usable += presidentialUse(statePiece(F, "bench", gyD, gyC, F.face(0, 1), { len: 1.3, back: false, tone: "exec" }));
    F.box(dC1 + ST_T / 2 + 0.02, gyC + 3.4, 0.3, 2.3, 0.02, 3.0, SP.sky);     // mirror wall, clear of the door
    stateDome(F, gyD, gyC, GY);
    // bedroom
    const bdD = (dC1 + D) / 2 + 0.3, bdC = (lK0 + lK1) / 2;
    usable += presidentialUse(statePiece(F, "bed", bdD, lK0 + ST_T / 2 + 1.24, F.face(0, -1), { len: 2.1, wide: 1.6, tone: "warm" }));
    stateSideLamp(F, bdD + 1.2, lK0 + ST_T / 2 + 0.35, BD);
    statePiece(F, "wardrobe", bdD, lK1 - ST_T / 2 - 0.35, F.face(0, -1), { len: 2.0, h: 2.3, tone: "warm" });
    stateDome(F, bdD, bdC, BD);
    // games room: a billiard table, a card table, a sofa
    const grD = (dC1 + D) / 2, grC = (lK1 + HW) / 2;
    stateKit(F, "pooltable", grD, grC - 1.5, F.face(1, 0), { len: 2.7, wide: 1.5, cloth: 0x2f6b45 });
    usable += presidentialUse(statePiece(F, "table", grD, grC + 3.2, F.latD, { len: 1.1, deep: 1.1, seats: 4, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "sofa", D - 0.7, grC - 1.5, F.face(-1, 0), { len: 2.4, tone: "exec" }));
    stateChandelier(F, grD, grC - 1.5, 0.8, GR);
    presidentialRoom("stateprivate", "The Third Floor", h, r, usable, F.symbols, null, { solarium: soT });
    return stateOut(F);
  }

  /* ---- THE SEAL — the one textured mesh a room of state earns ---------------
     buildings_civic.js mints the branch seal as a canvas texture; a plate is
     one draw call that never merges, so there are three in the whole house
     (the Oval's carpet, the lectern, the briefing backdrop). They hang on a
     registered interior fixture group (the shell clamp only sees b.lbox).
     Degrade-safe: no THREE, no texture, no group, and the room still stands. */
  function platesRoot(h) {
    const T = window.THREE;
    const g = h && h.b && h.b.group;
    if (!T || !g || typeof g.add !== "function") return null;
    let root = g.__presidentPlates;
    if (root && root.parent === g) return root;
    root = new T.Group();
    root.name = "presidentPlates";
    g.add(root);
    g.__presidentPlates = root;
    if (CBZ.interiorTrackFixture)
      CBZ.interiorTrackFixture("president:" + Math.round(h.ox) + ":" + Math.round(h.oz), h.b, root, null);
    return root;
  }
  function sealTex() {
    try { return CBZ.civicSealTex ? CBZ.civicSealTex("federal") : null; } catch (e) { return null; }
  }
  // a seal plate at frame (d, l), height y over the floor. flat: lying on the
  // floor (face up); else standing, its face looking along (fd, fl).
  /* THE OVAL RUG'S CANVAS (once; fitout.js lays it as a decal). In pixels the
     oval fills the canvas, so its aspect is the rug's: rb/ra. A woven key
     border on cream, a gold rule, the deep blue field with a sunburst of
     faint rays, a ring of stars, the seal: an eagle with spread wings over a
     shield, a ring round it. Wool everywhere. */
  let OVAL_RUG = null;
  function ovalRugTex(ra, rb) {
    if (OVAL_RUG) return OVAL_RUG;
    const T = window.THREE;
    if (!T || typeof document === "undefined") return null;
    const W = 1024, H = Math.max(256, Math.round(W * rb / ra));
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const x = cv.getContext("2d");
    if (!x) return null;
    const cx0 = W / 2, cy0 = H / 2, RX = W / 2 - 2, RY = H / 2 - 2;
    const ell = function (k) { x.beginPath(); x.ellipse(cx0, cy0, RX * k, RY * k, 0, 0, Math.PI * 2); };
    x.clearRect(0, 0, W, H);
    ell(1); x.fillStyle = "#d8c89c"; x.fill();                                   // the cream border
    // the woven key round it: a run of gold/blue blocks on the border's midline
    const keys = 96;
    for (let i = 0; i < keys; i++) {
      const a = (i + 0.5) / keys * Math.PI * 2, k = 0.935;
      x.save(); x.translate(cx0 + Math.cos(a) * RX * k, cy0 + Math.sin(a) * RY * k); x.rotate(a + Math.PI / 2);
      x.fillStyle = i % 2 ? "#a8833c" : "#26406e"; x.fillRect(-9, -7, 18, 14);
      x.fillStyle = "#d8c89c"; x.fillRect(-4, -3, 8, 6);
      x.restore();
    }
    ell(0.885); x.fillStyle = "#b8944a"; x.fill();                                // the gold rule
    ell(0.87); x.fillStyle = "#1f3563"; x.fill();                                 // the field
    // the sunburst: faint rays from the heart
    x.save(); ell(0.87); x.clip();
    for (let i = 0; i < 48; i++) {
      const a0 = i / 48 * Math.PI * 2, a1 = (i + 0.5) / 48 * Math.PI * 2;
      x.beginPath(); x.moveTo(cx0, cy0);
      x.lineTo(cx0 + Math.cos(a0) * RX, cy0 + Math.sin(a0) * RY); x.lineTo(cx0 + Math.cos(a1) * RX, cy0 + Math.sin(a1) * RY);
      x.closePath(); x.fillStyle = "rgba(120,150,210,0.07)"; x.fill();
    }
    x.restore();
    // the ring of stars
    const star = function (px, py, r) {
      x.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; x.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); }
      x.closePath(); x.fill();
    };
    x.fillStyle = "#e9dcb6";
    for (let i = 0; i < 50; i++) { const a = i / 50 * Math.PI * 2; star(cx0 + Math.cos(a) * RX * 0.62, cy0 + Math.sin(a) * RY * 0.62, 7); }
    // THE SEAL: a gold ring, a blue disc, the eagle
    const SR = RY * 0.36;
    x.beginPath(); x.arc(cx0, cy0, SR, 0, Math.PI * 2); x.fillStyle = "#b8944a"; x.fill();
    x.beginPath(); x.arc(cx0, cy0, SR * 0.9, 0, Math.PI * 2); x.fillStyle = "#162a52"; x.fill();
    x.fillStyle = "#e9dcb6";
    for (let i = 0; i < 13; i++) { const a = -Math.PI / 2 + (i - 6) * 0.16; star(cx0 + Math.cos(a) * SR * 0.66, cy0 + Math.sin(a) * SR * 0.66, 4.5); }
    // the eagle: wings spread and raised, head turned, a shield on its breast
    x.fillStyle = "#c9a85a";
    const E = SR * 0.62;
    x.beginPath();
    x.moveTo(cx0, cy0 - E * 0.30);
    x.bezierCurveTo(cx0 - E * 0.35, cy0 - E * 0.55, cx0 - E * 0.85, cy0 - E * 0.75, cx0 - E * 1.0, cy0 - E * 0.25);
    x.lineTo(cx0 - E * 0.7, cy0 - E * 0.2); x.lineTo(cx0 - E * 0.9, cy0 + E * 0.05); x.lineTo(cx0 - E * 0.55, cy0 + E * 0.02);
    x.lineTo(cx0 - E * 0.62, cy0 + E * 0.25); x.lineTo(cx0 - E * 0.25, cy0 + E * 0.15);
    x.lineTo(cx0 - E * 0.2, cy0 + E * 0.65); x.lineTo(cx0, cy0 + E * 0.5); x.lineTo(cx0 + E * 0.2, cy0 + E * 0.65);
    x.lineTo(cx0 + E * 0.25, cy0 + E * 0.15); x.lineTo(cx0 + E * 0.62, cy0 + E * 0.25); x.lineTo(cx0 + E * 0.55, cy0 + E * 0.02);
    x.lineTo(cx0 + E * 0.9, cy0 + E * 0.05); x.lineTo(cx0 + E * 0.7, cy0 - E * 0.2); x.lineTo(cx0 + E * 1.0, cy0 - E * 0.25);
    x.bezierCurveTo(cx0 + E * 0.85, cy0 - E * 0.75, cx0 + E * 0.35, cy0 - E * 0.55, cx0, cy0 - E * 0.30);
    x.closePath(); x.fill();
    x.beginPath(); x.arc(cx0 + E * 0.05, cy0 - E * 0.42, E * 0.13, 0, Math.PI * 2); x.fill();   // the head
    x.fillStyle = "#e9dcb6"; x.fillRect(cx0 - E * 0.17, cy0 - E * 0.18, E * 0.34, E * 0.1);     // the shield's chief
    for (let i = 0; i < 7; i++) { x.fillStyle = i % 2 ? "#e9dcb6" : "#8f2f2f"; x.fillRect(cx0 - E * 0.17 + i * E * 0.0486, cy0 - E * 0.08, E * 0.0486, E * 0.32); }
    OVAL_RUG = woven(cv, x, ell);
    CBZ.fitoutDecalTex("ovalrug", OVAL_RUG);
    return OVAL_RUG;
  }
  // wool: knots and abrash over all of it (the alpha stays the oval), and it is a texture
  function woven(cv, x, ell) {
    const T = window.THREE, W = cv.width, H = cv.height;
    x.save(); ell(1); x.clip();
    let sd = 7331;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < 26000; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.07)" : "rgba(255,255,255,0.06)"; x.fillRect(rnd() * W, rnd() * H, 1.2, 1.2); }
    for (let i = 0; i < 10; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.025)" : "rgba(255,255,255,0.025)"; x.fillRect(0, rnd() * H, W, 20 + rnd() * 60); }
    x.restore();
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.magFilter = T.LinearFilter;
    return t;
  }
  /* THE BLUE ROOM'S OVAL: a gold border with a laurel running round it, a blue field strewn with small gold sprigs, a
     wreath in the middle under the table. No seal: that one lies in the Oval Office. */
  let BLUE_RUG = null;
  function blueRugTex(ra, rb) {
    if (BLUE_RUG) return BLUE_RUG;
    if (!window.THREE || typeof document === "undefined") return null;
    const long = Math.max(ra, rb), cv = document.createElement("canvas"); cv.width = Math.round(1024 * ra / long); cv.height = Math.round(1024 * rb / long);
    const x = cv.getContext("2d"); if (!x) return null;
    const cx = cv.width / 2, cy = cv.height / 2, RX = cx - 2, RY = cy - 2, ell = function (k) { x.beginPath(); x.ellipse(cx, cy, RX * k, RY * k, 0, 0, Math.PI * 2); };
    const leaf = function (px, py, a, l, w) { x.save(); x.translate(px, py); x.rotate(a); x.beginPath(); x.ellipse(l / 2, 0, l / 2, w / 2, 0, 0, 7); x.fill(); x.restore(); };
    const wreath = function (rx, ry, n, l, w) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, px = cx + Math.cos(a) * rx, py = cy + Math.sin(a) * ry, t = Math.atan2(Math.cos(a) * ry, -Math.sin(a) * rx); leaf(px, py, t + 0.55, l, w); leaf(px, py, t - 0.55, l, w); } };
    ell(1); x.fillStyle = "#b39c68"; x.fill(); ell(0.985); x.fillStyle = "#d3c394"; x.fill();
    x.fillStyle = "#94804f"; wreath(RX * 0.925, RY * 0.925, 88, 26, 9);
    ell(0.87); x.fillStyle = "#ece2c4"; x.fill(); ell(0.858); x.fillStyle = "#566f9c"; x.fill(); ell(0.835); x.strokeStyle = "#d3c394"; x.lineWidth = 2.5; x.stroke();
    x.save(); ell(0.8); x.clip(); x.fillStyle = "rgba(222,206,160,0.7)";
    for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) { const px = cx + (i + (j & 1 ? 0.5 : 0)) * 62, py = cy + j * 46; for (let k = 0; k < 4; k++) leaf(px, py, k * Math.PI / 2 + Math.PI / 4, 9, 4); }
    x.restore();
    const m = Math.min(RX, RY) * 0.34; x.beginPath(); x.arc(cx, cy, m * 1.16, 0, 7); x.fillStyle = "#4a6290"; x.fill(); x.fillStyle = "#d3c394"; wreath(m, m, 40, 24, 9); x.beginPath(); x.arc(cx, cy, m * 0.8, 0, 7); x.strokeStyle = "#d3c394"; x.lineWidth = 2.5; x.stroke();
    for (let k = 0; k < 8; k++) leaf(cx, cy, k * Math.PI / 4, m * 0.6, m * 0.17);
    BLUE_RUG = woven(cv, x, ell);
    CBZ.fitoutDecalTex("bluerug", BLUE_RUG);
    return BLUE_RUG;
  }
  function stateSeal(F, d, l, y, size, flat, fd, fl) {
    const T = window.THREE, tex = sealTex();
    const root = tex ? platesRoot(F.h) : null;
    if (!root) return 0;
    const p = F.P(d, l);
    const m = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshBasicMaterial({ map: tex, transparent: true }));
    m.position.set(p.x, F.Y + y, p.z);
    if (flat) { m.rotation.x = -Math.PI / 2; m.rotation.z = F.face(1, 0); }
    else m.rotation.y = F.face(fd || 0, fl || 0);
    m.castShadow = false; m.receiveShadow = false;
    m.renderOrder = 3;
    root.add(m);
    F.symbols++;
    return 1;
  }

  /* ========================================================================
     THE WEST WING, GROUND FLOOR. The wing's door opens into its LOBBY; a
     corridor runs the length of the wing to the stair. North of it the
     CABINET ROOM, south the PRESS BRIEFING ROOM, and at the far end, behind
     the podium's wall, the press secretary's office.
     ======================================================================== */
  function* progCabinetRoom(r, h, opts) {
    armStateFit();
    // no eager covering or ceiling strip: the finish is this storey's floor and ceiling
    const F = stateFrame(h, r);
    if (F.D < 26 || F.W < 16) return stateFallback(F, "cabinetroom", "Cabinet Room");
    const HW = F.half, D = F.D;
    const core = stateCore(F);
    const coreD0 = core ? core.d0 : D - 7.5, coreL0 = core ? core.l0 : HW - 4.5;
    let dLob = stateSnap(F, "l+", 6.6); dLob = stateSnap(F, "l-", dLob);
    const dCab1 = stateSnap(F, "l+", Math.min(22.8, coreD0 - 2.9));
    const dP1 = stateSnap(F, "l-", Math.min(26.5, coreD0 + 0.8));
    const LC = 1.6;                                        // the corridor's half width
    let mouthL = coreL0 + 2.3;
    if (F.mouths.length) mouthL = (F.mouths[0].l0 + F.mouths[0].l1) / 2;
    let usable = 0;
    yield;
    // ---- walls
    stateWall(F, "d", dLob, -HW, HW, [
      { c: 0, w: 2 * LC - 0.7, leaf: false, h: 3.0, grand: true },
      { c: -(LC + HW) / 2, w: 1.7, leaf: true, swing: 1, grand: true, label: "the briefing room" },
      { c: (LC + HW) / 2, w: 1.7, leaf: true, swing: 1, grand: true, label: "the Cabinet Room" },
    ]);
    stateWall(F, "l", LC, dLob, dCab1, [{ c: dCab1 - 3.4, w: 1.1, leaf: true, swing: 1, label: "the Cabinet Room" }]);
    stateWall(F, "l", -LC, dLob, dP1, [{ c: dLob + 2.4, w: 1.2, leaf: true, swing: -1, label: "the briefing room" }]);
    stateWall(F, "d", dCab1, LC, HW, []);
    stateWall(F, "d", dP1, -HW, coreL0, [{ c: 0, w: 1.1, leaf: true, swing: 1, label: "the press office" }]);
    if (core) {
      F.walls.push({ axis: "d", at: coreD0, from: coreL0, to: HW, t: 0, ops: [{ c: mouthL, w: 1.6, h: 2.3 }] });
      F.walls.push({ axis: "l", at: coreL0, from: coreD0, to: D, t: 0, ops: [] });
    }
    yield;
    // ---- rooms
    const LO = stateRoom(F, { key: "wwlobby", name: "West Wing Lobby", d0: 0, d1: dLob, l0: -HW, l1: HW, floor: SP.marble, drape: SP.navy });
    const CO = stateRoom(F, { key: "wwcorridor", name: "West Wing Corridor", d0: dLob, d1: dP1, l0: -LC, l1: LC, floor: SP.oak });
    const CR = stateRoom(F, { key: "cabinetroom", name: "Cabinet Room", d0: dLob, d1: dCab1, l0: LC, l1: HW, floor: SP.oak, drape: SP.rugGold, wains: SP.cream });
    const SL = stateRoom(F, { key: "wwstair", name: "Stair Hall", d0: dCab1, d1: dP1, l0: LC, l1: HW, floor: SP.marble });
    const PR = stateRoom(F, { key: "pressroom", name: "Press Briefing Room", d0: dLob, d1: dP1, l0: -HW, l1: -LC, floor: SP.navy, drape: SP.navy, closed: true, rail: null, skirt: SP.black });
    const PO = stateRoom(F, { key: "pressoffice", name: "Press Office", d0: dP1, d1: D, l0: -HW, l1: coreL0, floor: SP.oak, drape: SP.blue });

    yield;
    // ---- LOBBY
    const loC = dLob / 2;
    stateRug(F, loC, F.doorL, dLob - 1.4, 3.2, SP.rugBlue, SP.rugGold, 0.18);
    stateChandelier(F, loC, F.doorL, 1.0, LO);
    usable += presidentialUse(statePiece(F, "desk", loC + 0.2, (LC + HW) / 2, F.face(-1, 0), { len: 1.8, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "sofa", loC, -HW + 0.55, F.face(0, 1), { len: 2.3, tone: "exec" }));
    presidentialPiece("coffee", r, h, F.P(loC, -HW + 1.85).x, F.P(loC, -HW + 1.85).z, F.latD, { len: 1.2, deep: 0.6, tone: "exec" });
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", loC + e * 1.35, -HW + 2.9, F.face(0, -1), { tone: "exec" }));
    for (const e of [-1, 1]) statePiece(F, "planter", 0.9, F.doorL + e * 2.2, 0, { kind: "tree" });
    for (const l of [-3.4, 3.4, -HW + 1.5, HW - 1.5]) if (Math.abs(l) > 2.0 && Math.abs(Math.abs(l) - (LC + HW) / 2) > 1.4) statePainting(F, "d", dLob - ST_T / 2, l, -1, 1.35, 2.75, 1.1, 0x3a3b4a);

    yield;
    // ---- CORRIDOR
    stateRug(F, (dLob + dP1) / 2, 0, dP1 - dLob - 1.2, 1.9, SP.rugRed, SP.rugGold, 0.12);
    for (const dd of [dLob + 4.5, (dLob + dP1) / 2 + 3.5]) stateDome(F, dd, 0, CO);

    yield;
    // ---- CABINET ROOM: one long table, twenty chairs, the fireplace at its end
    const cabC = (LC + HW) / 2, cabD = (dLob + dCab1) / 2;
    stateRug(F, cabD, cabC, Math.min(13.4, dCab1 - dLob - 1.6), HW - LC - 1.6, SP.rugBlue, SP.rugGold, 0.3);
    const ctab = statePiece(F, "table", cabD, cabC, F.latD, { len: Math.min(10.2, dCab1 - dLob - 4.6), deep: 1.55, seats: 20, tone: "exec" });
    usable += presidentialUse(ctab);
    stateCoffers(F, dLob, dCab1, LC, HW, 3.4);
    stateChandelier(F, cabD - 3.6, cabC, 1.0, CR);
    stateChandelier(F, cabD + 3.6, cabC, 1.0, CR);
    const cfire = stateFireplace(F, "d", dCab1 - ST_T / 2, cabC, -1, { canvas: 0x3a3b4a });
    for (const e of [-1, 1]) stateStandard(F, dCab1 - 0.7, cabC + e * 2.3, e < 0 ? "nation" : "standard", false, e);
    for (const dd of [dLob + 3.0, cabD]) {
      if (Math.abs(dd - (dCab1 - 3.4)) < 1.6) continue;
      statePainting(F, "l", LC + ST_T / 2, dd, 1, 1.3, 2.7, 1.1, 0x4a3a33);
      statePiece(F, "credenza", dd, LC + ST_T / 2 + 0.3, F.face(0, 1), { len: 2.0, h: 0.85, tone: "exec" });
    }
    // the Bureau folio on the table, at the President's place
    const folio = F.P(cabD, cabC - 0.42);
    F.fbox("fabric", cabD, cabC - 0.42, 0.74, 0.765, 0.36, 0.5, 0x9a3a36, 63 & ~8);     // the red leather folio, on the made table
    presidentialProp("cabinet-bureau", "Authorize", "bureau", h, r, folio);

    yield;
    // ---- STAIR HALL
    usable += presidentialUse(statePiece(F, "bench", dCab1 + 1.3, HW - 0.5, F.face(0, -1), { len: 1.8, tone: "exec" }));
    stateDome(F, (dCab1 + coreD0) / 2, (LC + HW) / 2, SL);

    yield;
    // ---- PRESS BRIEFING ROOM
    // the stage: two 18 cm risers onto a navy dais across the room's end, both
    // REGISTERED walk platforms (the drawn top is the top you stand on)
    const prC = (-HW - LC) / 2;
    const s1 = dP1 - ST_T / 2, s0 = s1 - 3.0;
    const sl0 = -HW, sl1 = -LC - ST_T / 2;
    // (the platforms' drawn boxes stand 1.5 cm inside the carpet the finish
    // lays over them: the stage you see is the carpet, the one you walk the box)
    const stIn = frameShrink(F, { d0: 0.015, d1: 0.015, l0: 0.015, l1: 0.015 }); stIn[3] = 0.015;
    F.box((s0 + s1) / 2, (sl0 + sl1) / 2, 0, 0.36, s1 - s0, sl1 - sl0, SP.navy, { cast: false, plat: true, shrink: stIn });
    F.box(s0 - 0.21, (sl0 + sl1) / 2, 0, 0.18, 0.42, sl1 - sl0, SP.navy, { cast: false, plat: true, shrink: stIn });
    F.fbox("carpet", (s0 + s1) / 2, (sl0 + sl1) / 2, 0, 0.36, s1 - s0, sl1 - sl0, 0x6f86c0);
    F.fbox("carpet", s0 - 0.21, (sl0 + sl1) / 2, 0, 0.18, 0.42, sl1 - sl0, 0x6f86c0);
    F.fbox("flat", s0 + 0.012, (sl0 + sl1) / 2, 0.36, 0.366, 0.024, sl1 - sl0, SP.gold, 63 & ~8);   // brass nosings ON the carpet's edge
    F.fbox("flat", s0 - 0.408, (sl0 + sl1) / 2, 0.18, 0.186, 0.024, sl1 - sl0, SP.gold, 63 & ~8);
    // the backdrop: blue, a darker oval panel, the seal. No lettering.
    // the finish: the stage carpeted, the backdrop a stretched blue drape
    F.fbox("fabric", s1 - 0.03, prC, 0.36, F.CL - 0.4, 0.04, sl1 - sl0 - 0.4, 0x7d97c8);
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5 * 2 - 1, half = Math.sqrt(1 - t * t);
      F.fbox("fabric", s1 - 0.06, prC, 0.9 + (i / 5) * 2.2, 0.9 + ((i + 1) / 5) * 2.2, 0.02, Math.max(0.8, half * 5.0), 0x3a4f80, 63 & ~F.nbit(1, 0));
    }
    stateSeal(F, s1 - 0.085, prC, 2.0, 1.2, false, -1, 0);
    stateMount(F, "stage", "d", s1, -1, sl0, sl1, 0, F.CL - 0.2, 3.0, "all");
    stateMount(F, "stage", "l", sl1, -1, s0 - 0.42, s1, 0, 0.36, 3.42);
    stateMount(F, "stage", "l", sl0, 1, s0 - 0.42, s1, 0, 0.36, 3.42);
    F.box(s1 - 0.1, prC, F.CL - 0.4, F.CL - 0.2, 0.2, sl1 - sl0 - 0.2, SP.lamp, { emissive: SP.lamp, ei: 0.7, cast: false });   // the lit pelmet
    F.lights++;
    // the lectern
    const podD = s0 + 1.1;
    F.box(podD, prC, 0.36, 1.44, 0.55, 0.78, SP.walnut, SOLID);
    F.box(podD - 0.02, prC, 1.44, 1.50, 0.62, 0.86, SP.walnut);
    F.box(podD - 0.28, prC, 0.46, 1.34, 0.02, 0.62, SP.navy);
    stateSeal(F, podD - 0.30, prC, 1.02, 0.5, false, -1, 0);
    F.box(podD + 0.05, prC, 1.50, 1.56, 0.04, 0.3, SP.black);                                 // microphones' bar
    for (const e of [-1, 1]) F.box(podD - 0.15, prC + e * 0.12, 1.50, 1.75, 0.02, 0.02, SP.black);
    for (const e of [-1, 1]) stateStandard(F, s0 + 2.2, prC + e * 2.3, e < 0 ? "nation" : "standard", false, e);
    // the seats: seven rows of seven, facing the lectern, an aisle along the
    // corridor wall where the doors are
    const row0 = dLob + 3.4, nRows = Math.max(1, Math.min(7, Math.floor((s0 - 2.2 - row0) / 1.05) + 1));
    let seats = 0;
    for (let i = 0; i < nRows; i++) for (let j = 0; j < 7; j++) {
      const l = -HW + 0.75 + j * 0.8;
      if (l > -LC - 2.4) break;
      const rec = statePiece(F, "chair", row0 + i * 1.05, l, F.face(1, 0), { tone: "cool" });
      seats += presidentialUse(rec);
    }
    usable += seats;
    // the cameras on the back row, and a light over the lectern
    for (let j = 0; j < 3; j++) {
      const l = -HW + 1.0 + j * 1.6, dd = dLob + 1.5;
      F.box(dd, l, 0, 0.03, 0.62, 0.06, SP.black);
      F.box(dd, l, 0, 0.03, 0.06, 0.62, SP.black);
      F.box(dd, l, 0.03, 1.45, 0.05, 0.05, SP.black);
      F.box(dd, l, 1.45, 1.72, 0.42, 0.2, 0x2a2f37);
    }
    for (const dd of [row0 + 1.5, row0 + 4.6]) {
      const m = F.box(dd, prC, F.CL - 0.08, F.CL, 0.3, 6.0, P.light, { emissive: P.light, ei: 0.6, cast: false });
      if (m) { ceilingStrip(m); F.lights++; }
      const p = F.P(dd, prC);
      F.fitLights.push({ x: p.x, z: p.z, r: 5.5, i: 0.7, rect: PR.rectL });
    }
    const podP = F.P(podD, prC);
    F.fitLights.push({ x: podP.x, z: podP.z, r: 4.5, i: 0.9, rect: PR.rectL });

    yield;
    // ---- PRESS OFFICE
    const poC = (-HW + coreL0) / 2;
    usable += presidentialUse(statePiece(F, "desk", (dP1 + D) / 2 + 0.6, poC - 2.5, F.face(-1, 0), { len: 1.6, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "sofa", (dP1 + D) / 2, coreL0 - ST_T / 2 - 0.5, F.face(0, -1), { len: 2.2, tone: "exec" }));
    stateBookcase(F, "d", dP1 + ST_T / 2, poC - 5.2, 1, 2.2, 2.4);
    stateDome(F, (dP1 + D) / 2, poC, PO);

    yield;
    // ---- THE PRESS CORPS. A seat of government has a press pool in its
    // briefing room; the program publishes where they stand and posts them
    // through citystaff directly (CBZ.interiorPeople shares a city-wide cap
    // and would drop exactly these rows). president_regime.js clears or
    // restores the pool through CBZ.presidentInteriorPressSet.
    const pressJobs = [];
    const posts = [[row0 + 0.5, -LC - 1.2], [row0 + 2.6, -LC - 1.2], [row0 + 4.7, -LC - 1.2], [dLob + 0.8, -HW + 3.4], [dLob + 0.8, -HW + 5.8]];
    for (let i = 0; i < posts.length; i++) {
      const q = posts[i];
      const pp = F.P(q[0], q[1]);
      if (!F.h.clear(pp.x, pp.z, 0.35)) continue;
      const rec = { x: h.ox + pp.x, z: h.oz + pp.z, yaw: F.face(1, 0) };
      PRESIDENTIAL.press.push(rec);
      pressJobs.push({
        x: rec.x, z: rec.z, face: rec.yaw,
        job: "press correspondent", archetype: "worker", pose: "foldarms",
        opts: { wealth: 0.35, aggr: 0.05, armed: false, outfit: 0x2f3640, floorY: F.Y },
        near: 60, far: 110,
      });
    }
    PRESIDENTIAL.pressJobs = pressJobs;
    postPressCorps(!(CBZ.presidentRegime && CBZ.presidentRegime.pressAllowed) || CBZ.presidentRegime.pressAllowed());

    const entry = F.P(0, F.doorL);
    presidentialRoom("cabinetroom", "Cabinet Room", h, { x0: CR.rectL.x0, x1: CR.rectL.x1, z0: CR.rectL.z0, z1: CR.rectL.z1, y: r.y }, usable, F.symbols,
      { x: entry.x, z: entry.z, nx: F.nx, nz: F.nz, tx: F.tx, tz: F.tz, depth: D, span: F.W }, {
        cabinetTable: F.P(cabD, cabC),
        fireplace: cfire,
        bureauFolio: folio,
        lobby: F.P(loC, 0),
      });
    presidentialRoom("pressroom", "Press Briefing Room", h, { x0: PR.rectL.x0, x1: PR.rectL.x1, z0: PR.rectL.z0, z1: PR.rectL.z1, y: r.y }, seats, 0, null, {
      podium: Object.assign(F.P(podD, prC), { y: 0.36 }),
      pressPen: F.P(row0 + 2.6, -LC - 1.2),
    });
    return stateOut(F);
  }

  // THE RESOLUTE DESK: a partners' desk of dark timber, two pedestals, the
  // carved kneehole panel on the visitor's side with the seal in brass, a
  // leather writing surface; the high-backed chair behind it is a registered
  // seat (the throne), square to the desk. Worktop at 0.76.
  const RESOLUTE_TOP = 0.76, THRONE_BACK = 1.12;
  function stateResoluteDesk(F, d, l) {
    const L = 1.83, DD = 1.1;
    const MAH = 0x8a4a34;                         // the oak timbers of the Resolute, stained deep
    for (const e of [-1, 1]) {
      F.box(d, l + e * (L / 2 - 0.3), 0, 0.06, DD - 0.16, 0.50, 0x2a1a14);                        // recessed kick
      finSolid(F, "veneer", d, l + e * (L / 2 - 0.3), 0.06, RESOLUTE_TOP - 0.06, DD - 0.1, 0.56, SP.mahog, MAH);
      for (let k = 0; k < 3; k++) {
        // a drawer front in a moulded frame, a brass pull on it
        F.fbox("veneer", d + DD / 2 - 0.045, l + e * (L / 2 - 0.3), 0.12 + k * 0.18, 0.27 + k * 0.18, 0.012, 0.46, finLift(MAH, 0.08));
        F.box(d + DD / 2 - 0.03, l + e * (L / 2 - 0.3), 0.16 + k * 0.18, 0.19 + k * 0.18, 0.02, 0.2, SP.gold);
      }
    }
    finSolid(F, "veneer", d + DD / 2 - 0.08, l, 0.08, RESOLUTE_TOP - 0.1, 0.06, L - 1.2, SP.mahog, MAH);   // kneehole panel
    F.box(d + DD / 2 - 0.045, l, 0.24, 0.56, 0.01, 0.32, SP.gold);                                   // the seal, in brass
    finSolid(F, "veneer", d, l, RESOLUTE_TOP - 0.06, RESOLUTE_TOP, DD + 0.1, L + 0.1, SP.mahog, MAH); // top
    F.fbox("fabric", d - 0.1, l, RESOLUTE_TOP, RESOLUTE_TOP + 0.006, 0.62, 1.2, 0x4f7a5c, 63 & ~8);   // the leather
    // the chair
    const t = d - THRONE_BACK;
    F.box(t, l, 0.01, 0.05, 0.62, 0.07, SP.black);                                                // the star foot
    F.box(t, l, 0.01, 0.05, 0.07, 0.62, SP.black);
    F.box(t, l, 0.05, 0.42, 0.10, 0.10, SP.black);
    F.box(t, l, 0.42, 0.50, 0.62, 0.64, SP.leather);
    F.box(t - 0.28, l, 0.50, 1.34, 0.12, 0.64, SP.leather);
    for (const e of [-1, 1]) F.box(t, l + e * 0.32, 0.50, 0.68, 0.48, 0.08, SP.leather);
    const p = F.P(t, l);
    seatReg(F.h, p.x, F.Y, p.z, F.face(1, 0), "throne", 0.50);
    return { desk: F.P(d, l), throne: p };
  }

  /* ========================================================================
     THE WEST WING, UPPER FLOOR — THE PRESIDENT'S OFFICE.
     The service stair lands at the end of a corridor that runs the length
     of the wing. Off it: the chief of staff's office, the outer office where
     the President's secretaries sit, and the OVAL OFFICE — an oval of
     panelled wall inside its rectangle, the Resolute desk at the east end in
     front of three tall windows with the standards behind it, two sofas
     facing across a low table, and at the west end the fireplace with two
     armchairs. A private study and dining room open off it to the south.
     ======================================================================== */
  function* progOvalOffice(r, h, opts) {
    armStateFit();
    // no eager covering or ceiling strip: the finish is this storey's floor and ceiling
    const F = stateFrame(h, r);
    const HW = F.half, D = F.D;
    const core = stateCore(F);
    const coreD0 = core ? core.d0 : D - 7.5, coreL0 = core ? core.l0 : HW - 4.5;
    const lCor = Math.max(-HW + 12, stateSnap(F, "d0", HW - 4.0));
    const dOut = stateSnap(F, "l-", Math.min(12.47, D * 0.38));
    const dChief = stateSnap(F, "l-", Math.min(20.73, coreD0 - 5.0));
    const lOvS = stateSnap(F, "d0", Math.max(-HW + 5.0, lCor - 10.8));
    const dStudy = stateSnap(F, "l-", dOut / 2);
    if (F.D < 26 || F.W < 16 || dOut < 9 || lCor - lOvS < 8) return stateOfficeFallback(F);
    let usable = 0;
    yield;
    // ---- walls
    const outC = (dOut + dChief) / 2, chC = (dChief + Math.min(coreD0, D)) / 2;
    const dc = dOut / 2, lc = (lOvS + lCor) / 2;
    const A = Math.min(5.45, dOut / 2 - 0.55), B = Math.min(4.4, (lCor - lOvS) / 2 - 0.6);
    const doorOO = lc + Math.min(2.4, B * 0.55);             // the outer office's door into the oval
    const doorST = dc - Math.min(2.8, A * 0.52);              // the study's
    // the corridor wall runs to the core (whose own wall carries on past it)
    stateWall(F, "l", lCor, 0, core && core.l0 < lCor + 0.3 ? coreD0 : D, [
      { c: dc, w: 1.2, leaf: true, swing: 1, label: "the Oval Office" },
      { c: outC, w: 1.3, leaf: true, swing: -1, label: "the outer office" },
      { c: chC, w: 1.1, leaf: true, swing: -1, label: "the chief of staff's office" },
    ]);
    stateWall(F, "d", dOut, -HW, lCor, [
      { c: doorOO, w: 1.2, leaf: true, swing: 1, label: "the Oval Office" },
      { c: (-HW + lOvS) / 2 + 1.5, w: 1.0, leaf: true, swing: -1, label: "the dining room" },
    ]);
    stateWall(F, "l", lOvS, 0, dOut, [{ c: doorST, w: 1.1, leaf: true, swing: -1, label: "the study" }]);
    stateWall(F, "d", dStudy, -HW, lOvS, [{ c: -HW + 1.1, w: 0.9, leaf: true, swing: 1, label: "the dining room" }]);
    // THE VICE PRESIDENT'S OFFICE is the west half of what was one 17 m room
    // for the chief of staff: a door off the outer office, thirty steps from
    // the President's (president_staff.js keeps the Vice President in it)
    const lVP = stateSnap(F, "d1", -2.4), doorVP = (-HW + lVP) / 2 - 0.4;
    stateWall(F, "d", dChief, -HW, lCor, [{ c: doorVP, w: 1.2, leaf: true, swing: 1, label: "the Vice President's office" }]);
    stateWall(F, "l", lVP, dChief, D, []);
    if (core && core.l0 > lCor + 0.05) F.box(coreD0 - ST_T / 2 - 0.01, (lCor + core.l0) / 2, 0, F.CL, ST_T, core.l0 - lCor, SP.ivory, SOLID);   // close the slot behind the core
    if (core) F.walls.push({ axis: "d", at: coreD0, from: lCor, to: HW, t: 0, ops: [{ c: F.mouths.length ? (F.mouths[0].l0 + F.mouths[0].l1) / 2 : (coreL0 + HW) / 2, w: 1.6, h: 2.3 }] });
    yield;
    // ---- the oval's rectangle: a floor and a ceiling; its walls are behind the curve
    stateField(F, 0, dOut, lOvS, lCor, SP.oak, true);
    const OR = F.rect(0, dOut, lOvS, lCor);
    F.fitRooms.push({ x0: OR.x0, x1: OR.x1, z0: OR.z0, z1: OR.z1, tint: 0xf6f1e6 });
    const ovRoom = { rectL: OR };
    yield;
    // ---- rooms round it
    const CO = stateRoom(F, { key: "wwhall", name: "West Wing Corridor", d0: 0, d1: Math.min(coreD0, D), l0: lCor, l1: HW, floor: SP.oak, drape: SP.navy });
    const OO = stateRoom(F, { key: "outeroffice", name: "Outer Oval Office", d0: dOut, d1: dChief, l0: -HW, l1: lCor, floor: SP.oak, drape: SP.rugGold });
    const CS = stateRoom(F, { key: "chiefofstaff", name: "Chief of Staff's Office", d0: dChief, d1: D, l0: lVP, l1: lCor, floor: SP.oak, drape: SP.blue, wains: SP.walnut });
    const VO = stateRoom(F, { key: "vpoffice", name: "The Vice President's Office", d0: dChief, d1: D, l0: -HW, l1: lVP, floor: SP.oak, drape: SP.rugGold, wains: SP.cream });
    const STY = stateRoom(F, { key: "presstudy", name: "The President's Study", d0: 0, d1: dStudy, l0: -HW, l1: lOvS, floor: SP.oak, drape: SP.green, wains: SP.walnut });
    const PD = stateRoom(F, { key: "presdining", name: "Private Dining Room", d0: dStudy, d1: dOut, l0: -HW, l1: lOvS, floor: SP.oak, drape: SP.red });

    yield;
    // ---- THE OVAL
    const N = 37;
    const oval = stateOval(F, {
      dc: dc, lc: lc, A: A, B: B, n: N, col: SP.cream, wains: SP.cream,
      doors: [
        { dir: "l+", c: dc, w: 1.2, to: lCor - ST_T / 2 },
        { dir: "d+", c: doorOO, w: 1.2, to: dOut - ST_T / 2 },
        { dir: "l-", c: doorST, w: 1.1, to: lOvS + ST_T / 2 },
      ],
      windows: stateWinsOn(F, "d0", lOvS, lCor),
    });
    // the rectangle's own walls, on the oval's side: plaster (the vestibules
    // between the curve and the doors look at them; behind the curve they are
    // never seen). Their plan walls stand 3 cm inside; this is their face.
    { const er = stateEdges(F, { d0: 0, d1: dOut, l0: lOvS, l1: lCor }); for (let i = 0; i < er.length; i++) stateSkin(F, er[i], ROOM_PAINT.ovaloffice); }
    // THE OVAL RUG: one woven oval (ovalRugTex: a key-pattern border, a deep
    // blue field with a sunburst, a ring of stars, the seal at its heart),
    // its outline cut by the canvas's alpha, laid 8 mm over the floor and
    // clear of the hearth. It used to be eleven slices of the tiled rug
    // canvas with a seal decal 0.5 mm over them.
    const ra = A - 1.35, rb = B - 0.75;
    if (CBZ.fitoutDecalTex && ovalRugTex(ra, rb)) {
      const q = F.P(dc, lc);
      F.decals.push({ id: "ovalrug", x: q.x, z: q.z, w: 2 * ra, d: 2 * rb, y: F.Y + FIN_FLOOR + 0.008, yaw: F.latD });
      F.symbols++;
    }
    // THE OVAL CEILING: a sunburst medallion round the chandelier's rose and
    // two oval ribs following the walls, in plaster under the finished ceiling
    {
      const top = F.CL - CEIL_FIN, cq = F.P(dc, lc);
      finPrim(F, "plaster", FIN_CYL, cq.x, top - 0.02, top + 0.01, cq.z, 1.7, 1.7, 0, 0xfbf8f0, 8, 32);
      finPrim(F, "paint", FIN_CYL, cq.x, top - 0.03, top - 0.02, cq.z, 1.2, 1.2, 0, 0xe9dcbc, 8, 32);
      for (const k of [0.62, 0.86]) {
        const n = 56;
        for (let i = 0; i < n; i++) {
          const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI;
          const p0 = F.P(dc + A * k * Math.cos(a0), lc + B * k * Math.sin(a0)), p1 = F.P(dc + A * k * Math.cos(a1), lc + B * k * Math.sin(a1));
          const vx = p1.x - p0.x, vz = p1.z - p0.z;
          finOBox(F, "paint", (p0.x + p1.x) / 2, top - (k > 0.7 ? 0.05 : 0.035), top + 0.01, (p0.z + p1.z) / 2, Math.hypot(vx, vz), k > 0.7 ? 0.12 : 0.08, Math.atan2(-vz, vx), 0xf6f1e4);
        }
      }
    }
    // the desk, the chair, the standards behind it
    const deskD = dc - A + 2.25;
    const RD = stateResoluteDesk(F, deskD, lc);
    // Place the standards against the two piers, clear of the walking
    // lanes between the desk and the bays. The desk is off the facade axis.
    for (const e of [-1, 1]) {
      let d = deskD - THRONE_BACK - 0.1, l = lc + e * 1.85;
      if (oval.bays.length === 3) {
        const [a, b] = e < 0 ? oval.bays : oval.bays.slice(1);
        const dx = a.n - dc, dz = (a.hi + b.lo) / 2 - lc;
        const t = 1 / Math.hypot(dx / A, dz / B) - 0.25 / Math.hypot(dx, dz);
        d = dc + t * dx; l = lc + t * dz;
      }
      stateStandard(F, d, l, e < 0 ? "nation" : "standard", false, -e, e < 0 ? "oval" : null);
    }
    // two sofas facing across the low table, the fireplace and its two chairs
    const sofaD = dc + 0.6;
    const sofas = [];
    for (const e of [-1, 1]) {
      // (a warm straw damask, not the cream of the walls: the sofas read against them)
      const s = statePiece(F, "sofa", sofaD, lc + e * 1.6, F.face(0, -e), { len: 2.3, tone: { cloth: 0xcbb07a, wood: SP.mahog } });
      sofas.push(s); usable += presidentialUse(s);
    }
    const low = F.P(sofaD, lc);
    presidentialPiece("coffee", r, h, low.x, low.z, F.latD, { len: 1.4, deep: 0.7, tone: { wood: SP.mahog } });
    // ON A CURVED WALL a flat thing stands where the curve meets its ends
    // (the plaster comes toward the room either side of the middle): the
    // surround's face is set back to where the curve is at its widest piece,
    // the portrait over it hung where the curve is at ITS ends. (Both were on
    // a straight line 4 cm off the curve's middle, and their ends were in the
    // wall.) The sconces either side would be inside the curve: none here.
    // How far a flat thing hw either side of the curve's point at phi must
    // stand off it (along the curve's true normal there) for the plaster's
    // facets (chords, the skin on them) to stay behind it, plus `clear`.
    const standoff = function (phi, hw, clear) {
      const E = { d: dc + A * Math.cos(phi), l: lc + B * Math.sin(phi) };
      const qd = Math.cos(phi) / A, ql = Math.sin(phi) / B, qn = Math.hypot(qd, ql);
      const out = { d: qd / qn, l: ql / qn }, along = { d: -out.l, l: out.d };
      let off = 0;
      for (let k = 0; k <= 40; k++) {
        const u = -hw + 2 * hw * k / 40;
        for (let i = 0; i < N; i++) {
          const a0 = (i / N) * 2 * Math.PI, a1 = ((i + 1) / N) * 2 * Math.PI;
          const p0 = { d: dc + A * Math.cos(a0) - E.d, l: lc + B * Math.sin(a0) - E.l }, p1 = { d: dc + A * Math.cos(a1) - E.d, l: lc + B * Math.sin(a1) - E.l };
          const u0 = p0.d * along.d + p0.l * along.l, u1 = p1.d * along.d + p1.l * along.l;
          if ((u - u0) * (u - u1) > 0 || Math.abs(u1 - u0) < 1e-6) continue;
          const t = (u - u0) / (u1 - u0);
          const sIn = -(p0.d * out.d + p0.l * out.l) * (1 - t) - (p1.d * out.d + p1.l * out.l) * t;
          if (Math.abs(sIn) < 0.6) off = Math.max(off, sIn + SKIN_T + clear);
        }
      }
      return { E: E, out: out, along: along, off: off };
    };
    const fpS = standoff(0, 1.8 / 2 + 0.12, 0.003), ptS = standoff(0, 0.62, 0.003);
    const fireAt = stateFireplace(F, "d", fpS.E.d - fpS.off, lc, -1, { canvas: 0x3a3b4a, w: 1.8, painting: false, sconces: false });
    statePainting(F, "d", ptS.E.d - ptS.off + SKIN_T, lc, -1, 1.55, 2.75, 1.24, 0x3a3b4a, true);
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", dc + A - 1.7, lc + e * 1.2, F.face(0, -e), { tone: { cloth: 0x9a7b3f } }));
    stateChandelier(F, dc, lc, 0.9, ovRoom);
    for (const e of [-1, 1]) statePiece(F, "planter", dc + A - 2.9, lc + e * (B - 1.3), 0, { kind: "tree", s: 0.9 });
    // THE TELEVISION on the curve by the desk (president_office.js hangs the
    // game's one set, 1.92 m of screen, its back on the plane named here).
    // OWNER: "You can see the TV's covered up." It was hung 2 cm off the curve
    // at its middle, square to the RADIUS: a flat panel 2 m wide on a 4-5 m
    // curve, so both ends of it were 7-10 cm inside the wall. Now it faces
    // along the curve's true normal and stands off it on its bracket by as
    // much as the curve needs, measured against the plaster's facets, with
    // 1.5 cm to spare at its ends.
    const phiTV = 2.2, TVW = 1.92 + 0.024, TVH = TVW * 9 / 16, tvY = 1.95;
    const tvSt = standoff(phiTV, TVW / 2 + 0.02, 0.015);
    const tvS = tvSt.E, tvOut = tvSt.out, tvAlong = tvSt.along, tvOff = tvSt.off;
    const tv = F.P(tvS.d - tvOut.d * tvOff, tvS.l - tvOut.l * tvOff);
    const tvBack = F.P(tvS.d + tvOut.d * 0.6, tvS.l + tvOut.l * 0.6);
    {
      // filed with the room's mounts: the trims stop round it, the census proves it clear
      const nI = { x: -(F.nx * tvOut.d + F.tx * tvOut.l), z: -(F.nz * tvOut.d + F.tz * tvOut.l) };
      const uI = { x: F.nx * tvAlong.d + F.tx * tvAlong.l, z: F.nz * tvAlong.d + F.tz * tvAlong.l };
      F.mounts.push({ b: F.b, k: F.k, floorY: F.Y, kind: "tv", axis: null, x: tv.x, z: tv.z, nx: nI.x, nz: nI.z, ux: uI.x, uz: uI.z,
        w: TVW, y0: F.Y + tvY - TVH / 2 - 0.03, y1: F.Y + tvY + TVH / 2, depth: 0.075, bracket: tvOff });
    }

    yield;
    // ---- OUTER OFFICE: two secretaries' desks, a sofa for whoever is waiting
    const ooC = (-HW + lCor) / 2;
    const secDesk = F.P(dOut + 2.3, lc);
    usable += presidentialUse(statePiece(F, "desk", dOut + 2.3, lc, F.face(-1, 0), { len: 1.5, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "desk", dChief - 2.4, ooC - 1.5, F.face(-1, 0), { len: 1.5, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "sofa", outC, -HW + 0.55, F.face(0, 1), { len: 2.3, tone: "exec" }));
    presidentialPiece("coffee", r, h, F.P(outC, -HW + 1.85).x, F.P(outC, -HW + 1.85).z, F.latD, { len: 1.1, deep: 0.6, tone: "exec" });
    stateBookcase(F, "d", dChief - ST_T / 2, lc - 1.0, -1, 2.4, 2.4);
    stateDome(F, outC, ooC, OO);

    yield;
    // ---- CHIEF OF STAFF
    const csC = (lVP + lCor) / 2;
    usable += presidentialUse(statePiece(F, "desk", D - 2.9, csC, F.face(-1, 0), { len: 1.8, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "table", dChief + 5.6, lVP + 2.6, F.latD, { len: 2.4, deep: 1.1, seats: 6, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "sofa", dChief + 6.6, lCor - ST_T / 2 - 0.5, F.face(0, -1), { len: 2.2, tone: "exec" }));
    stateBookcase(F, "d", dChief + ST_T / 2, csC, 1, 2.6, 2.5);
    stateDome(F, dChief + 3.5, csC, CS);
    stateDome(F, D - 3.0, csC, CS);

    yield;
    // ---- THE VICE PRESIDENT: a desk facing the door, two chairs before it, a
    // sofa along the partition, his books, the two flags behind him
    const vpC = (-HW + lVP) / 2, vpD = D - 3.1;
    stateRug(F, vpD - 2.6, vpC, 4.6, 4.4, SP.rugBlue, SP.rugGold, 0.2);
    const vdesk = statePiece(F, "desk", vpD, vpC, F.face(-1, 0), { len: 1.9, tone: "exec" });
    usable += presidentialUse(vdesk);
    for (const e of [-1, 1]) usable += presidentialUse(statePiece(F, "armchair", vpD - 2.4, vpC + e * 1.05, F.face(1, 0), { tone: { cloth: 0x4c5d7a } }));
    usable += presidentialUse(statePiece(F, "sofa", dChief + 4.4, lVP - ST_T / 2 - 0.5, F.face(0, -1), { len: 2.2, tone: "exec" }));
    stateBookcase(F, "l", lVP - ST_T / 2, D - 2.6, -1, 2.2, 2.4);
    for (const e of [-1, 1]) stateStandard(F, D - 0.75, vpC + e * 1.9, e < 0 ? "nation" : "standard", false, -e);
    stateDome(F, dChief + 3.2, vpC, VO);
    stateDome(F, D - 3.4, vpC, VO);

    yield;
    // ---- STUDY and PRIVATE DINING
    const stC = (-HW + lOvS) / 2;
    usable += presidentialUse(statePiece(F, "desk", dStudy - 1.3, stC - 0.4, F.face(-1, 0), { len: 1.4, tone: "exec" }));
    usable += presidentialUse(statePiece(F, "armchair", 1.4, stC - 1.0, F.face(1, 0), { tone: "warm" }));
    statePiece(F, "credenza", dStudy - 0.9, lOvS - ST_T / 2 - 0.3, F.face(0, -1), { len: 1.2, tone: "exec" });
    stateDome(F, dStudy / 2, stC, STY);
    const pdD = (dStudy + dOut) / 2;
    usable += presidentialUse(statePiece(F, "table", pdD, stC, F.latD, { len: 2.0, deep: 1.0, seats: 6, tone: "warm" }));
    statePiece(F, "credenza", dOut - ST_T / 2 - 0.3, -HW + 2.4, F.face(-1, 0), { len: 1.6, tone: "warm" });
    stateChandelier(F, pdD, stC, 0.8, PD);

    yield;
    // ---- CORRIDOR
    const coC = (lCor + HW) / 2;
    stateRug(F, (Math.min(coreD0, D) - 1.6) / 2 + 0.3, coC, Math.min(coreD0, D) - 2.8, 2.0, SP.rugRed, SP.rugGold, 0.12);
    for (const dd of [4.0, Math.min(coreD0, D) / 2, Math.min(coreD0, D) - 4.0]) stateDome(F, dd, coC, CO);
    usable += presidentialUse(statePiece(F, "bench", (dc + outC) / 2, lCor + ST_T / 2 + 0.35, F.face(0, 1), { len: 2.0, tone: "exec" }));

    yield;
    // ---- the office's frame: in at the outer office door, looking at the desk
    const ovEntry = F.P(dc + A, lc);
    const n = { x: -F.nx, z: -F.nz };
    const room = presidentialRoom("ovaloffice", "The Oval Office", h, r, usable + 2, F.symbols, {
      x: ovEntry.x, z: ovEntry.z, nx: n.x, nz: n.z, tx: -n.z, tz: n.x, depth: 2 * A, span: 2 * B,
    }, {
      arrivalPortal: F.P(dOut, doorOO),
      presidentialDesk: RD.desk,
      throne: RD.throne,
      visitorSofa: sofas[0] ? F.P(sofaD, lc - 1.6) : null,
      visitorTable: low,
      stateSeal: F.P(dc, lc),
      fireplace: F.P(dc + A - 0.9, lc),
      securePhone: F.P(deskD, lc - 0.55),
      pardonFolder: F.P(deskD, lc + 0.55),
      tv: tv, tvBack: tvBack,
      staffDoor: F.P(dc + A - 2.0, doorOO - 0.1),
      // the staff's aisle from that door to the line: across the room between
      // the sofas' far ends and the fireside armchairs, clear of the planters
      // (president_staff.js threads it; a straight walk hit the sofa)
      staffAisle0: F.P(dc + Math.max(1.9, A - 2.9), lc + Math.min(1.9, B - 1.6)),
      staffAisle1: F.P(dc + Math.max(1.9, A - 2.9), lc - Math.min(1.9, B - 1.6)),
      chiefSpot: F.P(dc - 1.8, lc - 2.4),
      line0: F.P(dc - 0.6, lc - 2.95),
      line1: F.P(dc + 0.6, lc - 2.95),
      line2: F.P(dc + 1.8, lc - 2.8),
      pressSpot: F.P(dc - 1.8, lc + 2.4),
      secretaryDesk: secDesk,
      secretaryPost: F.P(dOut + 3.2, lc + 1.0),
    });
    room.deskTop = RESOLUTE_TOP;
    presidentialProp("oval-address", "Address", "address", h, r, F.P(deskD, lc - 0.55));
    presidentialProp("oval-pardon", "Pardon", "pardon", h, r, F.P(deskD, lc + 0.55));
    presidentialRoom("outeroffice", "Outer Oval Office", h, { x0: OO.rectL.x0, x1: OO.rectL.x1, z0: OO.rectL.z0, z1: OO.rectL.z1, y: r.y }, 0, 0, null, { secretary: secDesk });
    presidentialRoom("chiefofstaff", "Chief of Staff's Office", h, { x0: CS.rectL.x0, x1: CS.rectL.x1, z0: CS.rectL.z0, z1: CS.rectL.z1, y: r.y }, 0, 0, null, {});
    presidentialRoom("vpoffice", "The Vice President's Office", h, { x0: VO.rectL.x0, x1: VO.rectL.x1, z0: VO.rectL.z0, z1: VO.rectL.z1, y: r.y }, 0, 0, null, {
      desk: F.P(vpD, vpC), chair: F.P(vpD + 0.8, vpC), door: F.P(dChief, doorVP), doorIn: F.P(dChief + 1.3, doorVP), doorOut: F.P(dChief - 1.3, doorVP),
      stand: F.P(vpD - 3.75, vpC),                              // on the rug before the two chairs, facing the door
    });
    return stateOut(F);
  }
  // an office on a plate the plan above does not fit: still a room with a
  // desk the President can be seated at, and the frame the office code needs
  function stateOfficeFallback(F) {
    const room = stateRoom(F, { key: "ovaloffice", name: "The Oval Office", d0: 0, d1: F.D, l0: -F.half, l1: F.half, floor: SP.oak, drape: SP.blue });
    const deskD = 3.4;
    const RD = stateResoluteDesk(F, deskD, 0);
    stateChandelier(F, F.D / 2, 0, 1.0, room);
    // the frame looks from the far end toward the desk, so the chair (which
    // faces +d) is `THRONE_BACK` along the frame's direction from the desk
    const entry = F.P(F.D - 0.5, 0);
    const rec = presidentialRoom("ovaloffice", "The Oval Office", F.h, F.r, 1, F.symbols, {
      x: entry.x, z: entry.z, nx: -F.nx, nz: -F.nz, tx: F.nz, tz: -F.nx, depth: F.D - 0.5, span: F.W,
    }, { presidentialDesk: RD.desk, throne: RD.throne, arrivalPortal: F.P(F.D - 1.0, 0) });
    rec.deskTop = RESOLUTE_TOP;
    return stateOut(F);
  }

  CBZ.presidentInteriorRooms = function () {
    return PRESIDENTIAL.rooms.map(function (r) {
      const copy = Object.assign({}, r);
      copy.approach = r.approach ? Object.assign({}, r.approach) : null;
      copy.landmarks = {};
      Object.keys(r.landmarks || {}).forEach(function (key) {
        copy.landmarks[key] = Object.assign({}, r.landmarks[key]);
      });
      return copy;
    });
  };
  CBZ.presidentInteriorProps = function () { return PRESIDENTIAL.props.map(function (r) { return Object.assign({}, r); }); };
  /* THE PRESS CORPS' STANDING SPOTS, in WORLD coords. progStateHall already
     posts these through citystaff (CBZ.interiorPeople), because a seat of
     state has a press pool in its hall whoever is sitting in the chair — this
     file owns the room, never the politics. The list is published so the file
     that DOES own the politics (presidency.js) can move, add to or clear them
     when the regime changes, without re-deriving a single coordinate. */
  function postPressCorps(allowed) {
    const jobs = PRESIDENTIAL.pressJobs || [];
    if (!CBZ.cityStaffPost || !CBZ.cityStaffVenue) return 0;
    CBZ.cityStaffVenue("president", { stations: jobs.length, note: allowed ? "press corps in the State Entrance Hall" : "press pool cleared by the regime" });
    if (!allowed) return 0;
    let n = 0;
    for (let i = 0; i < jobs.length; i++) {
      try { if (CBZ.cityStaffPost(Object.assign({ venue: "president", id: "president:press:" + i }, jobs[i]))) n++; }
      catch (e) {}
    }
    PRESIDENTIAL.pressPosted = allowed;
    return n;
  }
  // regime -> hall: post the press pool or clear it. Idempotent.
  CBZ.presidentInteriorPressSet = function (allowed) {
    allowed = !!allowed;
    if (PRESIDENTIAL.pressPosted === allowed) return PRESIDENTIAL.pressJobs ? PRESIDENTIAL.pressJobs.length : 0;
    return postPressCorps(allowed);
  };
  CBZ.presidentInteriorPressPoints = function () {
    return PRESIDENTIAL.press.map(function (p) { return { x: p.x, z: p.z, yaw: p.yaw }; });
  };
  CBZ.presidentInteriorAudit = function () {
    return {
      namedRooms: PRESIDENTIAL.rooms.length,
      usableProps: PRESIDENTIAL.usable,
      stateSymbols: PRESIDENTIAL.symbols,
      emptyDecor: PRESIDENTIAL.emptyDecor,
      roomNames: PRESIDENTIAL.rooms.map(function (r) { return r.name; }),
      orderProps: PRESIDENTIAL.props.map(function (r) { return r.key; }),
    };
  };

  // ========================================================================
  //  FEDERAL ROOMS — the Bureau and the Defence Headquarters.
  //
  //    securitylobby  a guarded arrival: screening (x-ray belt, two walk-
  //                   through arches, a bag table), a manned security desk,
  //                   and a turnstile line that runs WALL TO WALL, so the
  //                   only way into the building is through a lane
  //    opscenter      a watch floor: an enclosed room, a video wall on the
  //                   far wall, console rows facing it, a watch officer's
  //                   desk at the back, a dark ceiling with linear lights
  //    briefingroom   a real room off the plate with one door: a long table,
  //                   chairs on both sides and along the walls, a lectern and
  //                   a screen at the head, standards either side
  //    directorsuite  the man at the top: a suite behind a door, an outer
  //                   office with his assistant and a waiting group, then his
  //                   own office (desk, sitting group, credenza, standards)
  //
  //  THE FLOOR LAW, which every piece below obeys: furniture, bases and walls
  //  stand AT the storey's walk surface (r.y); the only finishes this section
  //  lays are rugs/mats 1.5 cm thick whose bottom sits 5 mm over it, so their
  //  top is 2 cm over the surface a body stands on. Nothing here is raised, so
  //  no platform is owed. Every counter, console row, barrier and wall that a
  //  body would walk into is `solid`; the turnstile lanes are 0.95 m clear, so
  //  a 0.38 m body passes and nothing else does. No text anywhere: screens are
  //  light, not words; no plaques, no seals, no signs.
  //  Emissive boxes are the one thing core/batch.js cannot merge, so each room
  //  spends a handful (the linear lights, the video wall, the uplights) and
  //  registers every one with the day ramp.
  // ========================================================================
  const FED = {
    ceilTile: 0xc9ccd2,        // P.worktop's bucket: pale acoustic tile
    ceilDark: 0x2a2f37,        // P.chair's bucket: the watch floor's black ceiling
    mat: 0x2b2f35, matEdge: 0x565c64,      // entrance matting
    frost: 0xb9bcc4,           // P.wall's bucket: frosted glass balustrade panels
    steel: 0x8a939c,           // P.shelf's bucket: brushed steel
    navy: 0x2c3e6b,            // standards' cloth (govcomplex's flag blue)
  }, FED_DOOR = 2.25;          // clear height of a doorway
  // one approach frame + the storey's real ceiling + a bottom-based box, so a
  // program authors "stands on the floor" as yb = 0 and never types a centre.
  function fedFrame(r, h, opts) {
    const A = approach(r, h, opts);
    const k = floorIndexOf(r, h);
    // the slab over this storey is poured (k+1)*FH-0.2 .. (k+1)*FH, so the
    // ceiling plane is its underside, measured up from THIS floor's surface
    const ceil = Math.max(2.6, (k + 1) * h.fh - 0.20 - r.y);
    function B(p, yb, across, hh, deep, c, o) {
      o = o || {};
      if (!p || !inRect(r, p.x, p.z, o.edge == null ? 0.05 : o.edge)) return null;
      if (o.clear && !h.clear(p.x, p.z, o.clear)) return null;
      const lo = o.emit ? { emissive: o.emit, ei: o.ei || 0.6, cast: false } : { cast: false, solid: !!o.solid, los: !!o.los, inner: !!o.inner, screen: o.screen, print: o.print };
      return h.b.lbox(p.x, r.y + yb + hh / 2, p.z, A.along ? deep : across, hh, A.along ? across : deep, c, lo);
    }
    function lit(p, yb, across, hh, deep, c, ei) {
      const m = B(p, yb, across, hh, deep, c, { emit: c, ei: ei });
      if (m) ceilingStrip(m);
      return m ? 1 : 0;
    }
    /* WHAT THE FIT-OUT LAYS HERE goes in the floor's book, as the legislature's does (CV_FIT; city/fitout_rooms.js storey): a room's
       floor and its walls' look by name, a rug, the partitions with their doorways, the tiled ceiling and its lights. */
    function rectAt(d0, d1, l0, l1) { const a = A.at(d0, l0), b = A.at(d1, l1); return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) }; }
    function lay(d0, d1, l0, l1, k, look) { const q = rectAt(d0, d1, l0, l1); if (k) CV_FIT.floors.push(Object.assign({ k: k }, q)); if (look) CV_FIT.looks.push(Object.assign({ k: look }, q)); }
    function rug(d, l, across, deep, field, border, bw) { CV_FIT.rugs.push(Object.assign(rectAt(d - deep / 2, d + deep / 2, l - across / 2, l + across / 2), { field: field, border: border, bw: bw })); }
    // a linear light's share of the room's light, a lamp to every 4 m of it
    function shine(p, len, dark) { const n = Math.max(1, Math.round(len / 4)); for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * len; CV_FIT.lights.push({ x: p.x + A.nx * u, z: p.z + A.nz * u, r: 5, i: dark ? 0.3 : 0.5 }); } }
    function tiles(q, dark) { CV_FIT.rooms.push({ x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1, y: r.y + ceil - 0.094, m: "ceiling", tint: dark ? 0x3c434c : 0xf0f1f2 }); }
    // one partition: where it stands (`segs`, stretches of it) and its openings ({ c, w }), by at(u) along it. Broken only where it stops for the way up
    function partition(at, segs, ops, t) {
      const L = [], all = segs.map(function (q) { return { a: q[0], b: q[1] }; }).concat((ops || []).map(function (o) { return { a: o.c - o.w / 2, b: o.c + o.w / 2, o: o }; })).sort(function (p, q) { return p.a - q.a; });
      for (const q of all) { let c = L[L.length - 1]; if (c && q.a - c.b < 0.1) c.b = Math.max(c.b, q.b); else L.push(c = { a: q.a, b: q.b, G: [] }); if (q.o) c.G.push(q.o); }
      for (const c of L) {
        const p = at(c.a), q = at(c.b), X = Math.abs(q.x - p.x) > Math.abs(q.z - p.z), u = X ? "x" : "z", n = X ? "z" : "x";
        CV_FIT.runs.push({ axis: u, at: p[n], t: t || PWT, lo: Math.min(p[u], q[u]), hi: Math.max(p[u], q[u]), top: r.y + ceil - 0.09, gaps: c.G.map(function (g) { return { c: at(g.c)[u], w: g.w, h: FED_DOOR }; }) });
      }
    }
    function reserved(x, z, pad) {
      const L = (h.b.shaftRects || []).concat(h.b.keepRects || []);
      for (let i = 0; i < L.length; i++) {
        const q = L[i];
        if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return true;
      }
      return false;
    }
    // split a run [a,b] into the stretches whose points are clear of every
    // reserved footprint (stair core, its landing mouth, a lift chase): a wall
    // or a barrier never crosses the way up.
    function clearRuns(a, b, at) {
      const out = [], step = 0.25;
      let s0 = null;
      for (let t = a; t <= b + 1e-6; t += step) {
        const p = at(Math.min(t, b));
        const ok = !reserved(p.x, p.z, 0.45);
        if (ok && s0 == null) s0 = t;
        if (!ok && s0 != null) { if (t - step - s0 > 0.3) out.push([s0, t - step]); s0 = null; }
      }
      if (s0 != null && b - s0 > 0.3) out.push([s0, b]);
      return out;
    }
    // the same footprints in this frame's own depth and lateral, grown by `pad`
    function reservedRects(pad) {
      const o = A.at(0, 0), out = [];
      for (const q of (h.b.shaftRects || []).concat(h.b.keepRects || [])) {
        const D = [], L = []; for (const x of [q.x0, q.x1]) for (const z of [q.z0, q.z1]) { D.push((x - o.x) * A.nx + (z - o.z) * A.nz); L.push((x - o.x) * A.tx + (z - o.z) * A.tz); }
        out.push({ d0: Math.min.apply(null, D) - pad, d1: Math.max.apply(null, D) + pad, l0: Math.min.apply(null, L) - pad, l1: Math.max.apply(null, L) + pad });
      }
      return out;
    }
    // [d0..d1] x [l0..l1] less those rects, as plain rects
    function cutField(d0, d1, l0, l1, R) {
      const out = [], ds = [d0, d1]; R = R.filter(function (q) { return q.d1 > d0 && q.d0 < d1 && q.l1 > l0 && q.l0 < l1; });
      for (const q of R) for (const v of [q.d0, q.d1]) if (v > d0 && v < d1) ds.push(v);
      ds.sort(function (a, b) { return a - b; });
      for (let i = 0; i + 1 < ds.length; i++) {
        const a = ds[i], b = ds[i + 1], m = (a + b) / 2; if (b - a < 0.05) continue;
        let u = l0; for (const q of R.filter(function (q) { return q.d0 < m && q.d1 > m; }).sort(function (p, q) { return p.l0 - q.l0; })) { if (q.l0 - u > 0.05) out.push([a, b, u, q.l0]); u = Math.max(u, q.l1); }
        if (l1 - u > 0.05) out.push([a, b, u, l1]);
      }
      return out;
    }
    // what a partition is hung with: a post where it stops short of the stair,
    // and on the corridor side of a long one a notice board and the floor's
    // extinguisher
    function dressRun(lat, c, q, into, lo, hi, D0) {
      const at = function (v, u) { return lat ? A.at(c + v, u) : A.at(u, c + v); }, len = q[1] - q[0], t = PWT / 2;
      for (const e of [0, 1]) if (Math.abs(q[e] - (e ? hi : lo)) > 0.3 && !D0.some(function (g) { return Math.abs(q[e] - g) < 0.3; })) {
        const p = at(0, q[e]); B(p, 0, 0.26, ceil, 0.26, P.wall, { solid: true, los: true, inner: true, edge: -0.3 }); B(p, 0, 0.29, 0.1, 0.29, P.bezel, { edge: -0.3 }); cvWear(["plaster", 0xdedcd4], p.x, r.y + ceil / 2, p.z, 0.26, ceil, 0.26, 0, 51);
      }
      if (len < 3.4) return;
      const to = lat ? (into > 0 ? "out" : "in") : (into > 0 ? "-" : "+"), put = function (name, u, o) { const v = c - into * (t + 0.004); kit(name, lat ? v : u, lat ? u : v, to, Object.assign({ edge: -0.2 }, o)); };
      put("board", (q[0] + q[1]) / 2, { up: 1.55, w: Math.min(2.0, len - 1.6), h: 1.0 });
      put("extinguisher", Math.abs(q[0] - lo) < 0.3 ? q[1] - 0.5 : q[0] + 0.5, { up: 0.35 });
    }
    // a doorway in a partition: a REAL door in the opening (it used to be a
    // leaf painted standing open against the wall: a door you could not shut),
    // hinged on the low jamb, swinging `into` the room, closed at first. Its
    // casing is the fit-out's. `alongLat` = the wall runs laterally.
    function doorway(D, l, gw, alongLat, into) {
      const hd = FED_DOOR;
      const c = A.at(D, l);
      if (!inRect(r, c.x, c.z, 0.05)) return;
      const runX = alongLat ? Math.abs(A.tx) > 0.5 : Math.abs(A.nx) > 0.5;
      const hinge = alongLat ? -Math.sign(runX ? A.tx : A.tz) : -Math.sign(runX ? A.nx : A.nz);
      const side = (alongLat ? Math.sign(runX ? A.nz : A.nx) : Math.sign(runX ? A.tz : A.tx)) * (into || 1);
      freeDoorway(h, r.y, c.x, c.z, runX, gw - 0.04, hd - 0.03, P.wood, hinge || -1, side || 1, "the door");   // (a wide opening gets its pair)
    }
    // SOLID partitions from the floor to the slab, each doorway cased.
    // wallLat: runs laterally at depth D from lat l0..l1; gaps are lateral centres.
    function wallLat(D, l0, l1, gaps, gw, into) {
      gw = gw || 1.2;
      const lo = Math.min(l0, l1), hi = Math.max(l0, l1);
      const cuts = (gaps || []).filter(function (g) { return g > lo + gw / 2 && g < hi - gw / 2; }).sort(function (a, b) { return a - b; });
      let a = lo; const stands = [];
      for (const g of cuts.concat([hi + gw])) {
        const b = Math.min(hi, g - gw / 2);
        if (b - a > 0.12) for (const q of clearRuns(a, b, function (t) { return A.at(D, t); })) {
          B(A.at(D, (q[0] + q[1]) / 2), 0, q[1] - q[0], ceil, PWT, P.wall, { solid: true, los: true, inner: true, edge: -0.3 });
          stands.push(q); dressRun(true, D, q, into || 1, lo, hi, cuts.reduce(function (L, g) { L.push(g - gw / 2, g + gw / 2); return L; }, []));
        }
        if (g <= hi) {
          B(A.at(D, g), FED_DOOR, gw + 0.02, ceil - FED_DOOR, PWT, P.wall, { solid: true, los: true, inner: true, edge: -0.3 });  // over the door
          doorway(D, g, gw, true, into || 1);
        }
        a = g + gw / 2;
      }
      partition(function (t) { return A.at(D, t); }, stands, cuts.map(function (g) { return { c: g, w: gw }; }));
    }
    // wallDep: runs along the depth at lateral l from depth d0..d1; gaps are depth centres.
    function wallDep(l, d0, d1, gaps, gw, into) {
      gw = gw || 1.2;
      const lo = Math.min(d0, d1), hi = Math.max(d0, d1);
      const cuts = (gaps || []).filter(function (g) { return g > lo + gw / 2 && g < hi - gw / 2; }).sort(function (a, b) { return a - b; });
      let a = lo; const stands = [];
      for (const g of cuts.concat([hi + gw])) {
        const b = Math.min(hi, g - gw / 2);
        if (b - a > 0.12) for (const q of clearRuns(a, b, function (t) { return A.at(t, l); })) {
          B(A.at((q[0] + q[1]) / 2, l), 0, PWT, ceil, q[1] - q[0], P.wall, { solid: true, los: true, inner: true, edge: -0.3 });
          stands.push(q); dressRun(false, l, q, into || 1, lo, hi, cuts.reduce(function (L, g) { L.push(g - gw / 2, g + gw / 2); return L; }, []));
        }
        if (g <= hi) {
          B(A.at(g, l), FED_DOOR, PWT, ceil - FED_DOOR, gw + 0.02, P.wall, { solid: true, los: true, inner: true, edge: -0.3 });
          doorway(g, l, gw, false, into || 1);
        }
        a = g + gw / 2;
      }
      partition(function (t) { return A.at(t, l); }, stands, cuts.map(function (g) { return { c: g, w: gw }; }));
    }
    // A CEILING over a room: an acoustic tile field hung 6 cm under the slab
    // (its tiles and their grid are the fit-out's), cut back round the stair and
    // the lift with a trim on every cut edge, and linear lights in housings along the depth. `n` lights,
    // `dark` for the watch floor.
    function ceiling(d0, d1, l0, l1, n, dark, ei) {
      const cy = ceil - 0.085, R = reservedRects(0.3), hx = dark ? FED.ceilDark : FED.ceilTile;
      for (const f of cutField(d0, d1, l0, l1, R)) {
        const md = (f[0] + f[1]) / 2, ml = (f[2] + f[3]) / 2, dd = f[1] - f[0], ll = f[3] - f[2];
        B(A.at(md, ml), cy, ll, 0.025, dd, hx, { edge: -0.5 }); tiles(rectAt(f[0], f[1], f[2], f[3]), dark);
      }
      for (const q of R) {                                    // the trim round a hole in it
        const a = Math.max(d0, q.d0), b = Math.min(d1, q.d1), u = Math.max(l0, q.l0), v = Math.min(l1, q.l1);
        if (b - a < 0.1 || v - u < 0.1) continue;
        const free = function (lat, e, lo, hi) {                 // the stretches of an edge that no other hole swallows
          let run = [[lo, hi]];
          for (const w of R) if (w !== q && (lat ? w.d0 < e + 0.02 && w.d1 > e - 0.02 : w.l0 < e + 0.02 && w.l1 > e - 0.02)) { const c0 = lat ? w.l0 : w.d0, c1 = lat ? w.l1 : w.d1, o = []; for (const g of run) { if (c1 <= g[0] || c0 >= g[1]) { o.push(g); continue; } if (c0 - g[0] > 0.05) o.push([g[0], c0]); if (g[1] - c1 > 0.05) o.push([c1, g[1]]); } run = o; }
          return run;
        };
        for (const e of [q.d0, q.d1]) if (e > d0 && e < d1) for (const g of free(true, e, u, v)) B(A.at(e, (g[0] + g[1]) / 2), cy - 0.03, g[1] - g[0] + 0.04, 0.115, 0.04, P.wall, { edge: -0.5 });
        for (const e of [q.l0, q.l1]) if (e > l0 && e < l1) for (const g of free(false, e, a, b)) B(A.at((g[0] + g[1]) / 2, e), cy - 0.03, 0.04, 0.115, g[1] - g[0] + 0.04, P.wall, { edge: -0.5 });
      }
      let lights = 0;
      for (let i = 0; i < n; i++) {
        const l = l0 + (l1 - l0) * (i + 0.5) / n;
        for (const f of cutField(d0 + 0.8, d1 - 0.8, l - 0.12, l + 0.12, R)) {
          if (f[3] - f[2] < 0.23 || f[1] - f[0] < 1) continue;
          const md = (f[0] + f[1]) / 2, len = f[1] - f[0];
          B(A.at(md, l), cy - 0.052, 0.22, 0.05, len, dark ? 0x14181e : 0xe6e8ea, { edge: -0.5 });
          lights += lit(A.at(md, l), cy - 0.058, 0.15, 0.008, len - 0.08, P.light, ei == null ? 0.55 : ei); shine(A.at(md, l), len, dark);
        }
      }
      return lights;
    }
    // the hall left outside a room of half-width `wh` whose front wall is at D0:
    // its own pale ceiling, in front and down either side
    function hall(D0, D1, wh, walled) {
      const half = A.span / 2; let n = 0;
      if (D0 > 0.8) n += ceiling(0.1, D0, -half + 0.05, half - 0.05, Math.max(2, Math.round(A.span / 6)), false, 0.5);
      if (walled && half - wh > 0.5) for (const s of [-1, 1]) n += ceiling(D0, D1 - 0.1, s < 0 ? -half + 0.05 : wh + 0.08, s < 0 ? -wh - 0.08 : half - 0.05, 1, false, 0.5);
      return n;
    }
    // A STANDARD: weighted base ON the floor, pole, finial, cloth hanging flat.
    function standard(d, l, side) {
      const p = A.at(d, l);
      if (!inRect(r, p.x, p.z, 0.3)) return 0;
      // the pole's collider inside the round pole; the staff is city/flags.js's,
      // the cloth falling off the pole toward the axis, facing the room
      B(p, 0.17, 0.02, 2.3, 0.02, 0x5b3a22, { solid: true });
      liveStaff(h, p, r.y, -side * A.tx, -side * A.tz, "nation");
      return 1;
    }
    // CBZ.furnish, drawn through this host (seats come back in WORLD coords)
    function piece(name, d, l, yaw, o) {
      const F = CBZ.furnish, fn = F && F[name];
      if (typeof fn !== "function") return null;
      const p = A.at(d, l);
      if (!inRect(r, p.x, p.z, 0.6) || !h.clear(p.x, p.z, 0.5) || doorBlocked(h, r.y, p.x, p.z, 0.9)) return null;
      const oo = Object.assign({ tone: "exec", solid: true }, o || {}, { box: boxOf(h), ox: h.ox, oz: h.oz, oy: 0, lot: null });
      try { return name === "lamp" ? fn(p.x, r.y, p.z, oo) : fn(p.x, r.y, p.z, yaw || 0, oo); } catch (e) { return null; }
    }
    const kit = function (name, d, l, to, o) { return kitAt(r, h, A, name, d, l, to, o); };
    function planter(d, l, s) {
      const p = A.at(d, l);
      if (!CBZ.furnish || !CBZ.furnish.planter || !inRect(r, p.x, p.z, 0.6) || !h.clear(p.x, p.z, 0.6) || doorBlocked(h, r.y, p.x, p.z, 0.4)) return;
      try { CBZ.furnish.planter(p.x, r.y, p.z, 0, { box: boxOf(h), ox: h.ox, oz: h.oz, kind: "tree", s: s || 1.0 }); } catch (e) {}
    }
    // an anchor straight off a furnish seat record (world coords in, lx/lz out)
    function seatAnchor(list, s, kind) {
      if (!s) return null;
      const a = { x: s.x, y: r.y, z: s.z, face: s.face != null ? s.face : s.yaw, lx: s.x - h.ox, lz: s.z - h.oz,
        cushionH: s.cushion != null ? s.cushion : 0.45, floorBelow: 0 };
      if (kind) a.kind = kind;
      list.push(a);
      return a;
    }
    return { A: A, h: h, r: r, ceil: ceil, B: B, lit: lit, lay: lay, rug: rug, tiles: tiles, partition: partition, wallLat: wallLat, wallDep: wallDep,
      ceiling: ceiling, hall: hall, standard: standard, piece: piece, kit: kit, planter: planter, seatAnchor: seatAnchor, clearRuns: clearRuns };
  }

  // ---- (1) THE SECURITY LOBBY -------------------------------------------------
  function progSecurityLobby(r, h, opts) {
    { const pf = fedPlanned("securitylobby", r, h, opts); if (pf) return pf; }
    if (!(opts && opts.noShell)) shell(h, r, false, 0);
    const F = fedFrame(r, h, opts), A = F.A, B = F.B;
    const anchors = [];
    const dep = A.depth, span = A.span, half = span / 2;
    if (dep < 14 || span < 12) return plainly("lobby", progLobby(r, h, opts));
    F.lay(0, dep, -half, half, "marble", "agency");
    // the whole security zone is centred on the way you come in
    const gl = A.lat(A.gapLat, 7.0);
    const L = function (v) { return A.lat(gl + v, 0.9); };
    // ---- ARRIVAL: matting inside the door, a visitor bench group off the axis
    F.rug(1.9, gl, 4.4, 3.0, FED.mat, FED.matEdge, 0.12);
    // ---- SCREENING at depth 6: x-ray belt (bags go through it), two arches
    const DS = 6.2;
    { const xl = L(-3.6);
      F.kit("scanner", DS, xl, "+");
      const st = F.piece("stool", DS, xl - 1.55, Math.atan2(A.tx, A.tz));
      if (st && st.seats) F.seatAnchor(anchors, st.seats[0]);
    }
    for (const al of [L(-1.0), L(1.0)]) {                                           // walk-through arches
      F.kit("arch", DS, al, "out");
    }
    { const tl = L(3.4);                                                            // the bag table
      F.kit("traytable", DS + 0.2, tl, "+");
    }
    // stanchion posts funnel the queue into the arches (a waist rail between)
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
      F.kit("stanchion", DS - 2.6 - i * 1.0, L(s * 2.1), "+", { belt: i ? 1.0 : 0 });
    }
    // ---- THE SECURITY DESK, square to the door, on the other flank --------------
    { const dl = L(7.2), dd = DS - 0.8;
      { const p = A.at(dd, dl); B(p, 0, 3.4, 1.10, 0.36, P.table, { solid: true }); cvWear(["veneer", 0x6e4830], p.x, r.y + 0.55, p.z, A.along ? 0.36 : 3.4, 1.10, A.along ? 3.4 : 0.36, 0, 51); }                // the front panel
      B(A.at(dd, dl), 1.10, 3.6, 0.05, 0.50, P.marble);                            // transaction ledge
      B(A.at(dd + 0.55, dl), 0, 3.4, 0.74, 0.70, P.desk, { solid: true });           // the work surface
      B(A.at(dd + 0.55, dl), 0.74, 3.5, 0.03, 0.74, P.worktop);
      for (let i = -1; i <= 1; i++) {                                               // the camera wall of monitors
        B(A.at(dd + 0.40, dl + i * 0.95), 0.77, 0.62, 0.40, 0.06, P.bezel);
        B(A.at(dd + 0.43, dl + i * 0.95), 0.80, 0.54, 0.32, 0.02, P.screen, { screen: ["cam2", "cctv", "cam1"][i + 1] });
        if (CBZ.cctvAddScreen) {
          // the guard at the door watches THIS building's cameras
          if (i === -1 && CBZ.cctvSite) CBZ.cctvSite(h.b);
          const mp = A.at(dd + 0.445, dl + i * 0.95);
          CBZ.cctvAddScreen(h.ox + mp.x, r.y + 0.96, h.oz + mp.z, A.nx, A.nz, { w: 0.52, h: 0.30, channel: i + 1, b: h.b });
        }
      }
      const c1 = A.at(dd + 1.35, dl - 0.8), c2 = A.at(dd + 1.35, dl + 0.8);
      for (const c of [c1, c2]) if (inRect(r, c.x, c.z, 0.5)) {
        taskChair(h, c.x, r.y, c.z, -A.nx, -A.nz);
        anchors.push({ x: h.ox + c.x, y: r.y, z: h.oz + c.z, face: A.faceIn, lx: c.x, lz: c.z, cushionH: 0.45, floorBelow: 0 });
      }
    }
    // ---- THE TURNSTILE LINE: wall to wall, lanes in the middle ------------------
    const DB = Math.min(dep - 7, 11.5);
    const LANES = 5, PITCH = 1.25, HOUSE = 0.30;         // 0.95 m clear per lane
    const l0 = L(-(LANES * PITCH) / 2);
    for (let i = 0; i <= LANES; i++) {
      const hl = l0 + i * PITCH;
      F.kit("gate", DB, hl, "out", { end: i === LANES });
    }
    // the balustrade either side of the bank, to the walls
    const bank0 = l0 - HOUSE / 2, bank1 = l0 + LANES * PITCH + HOUSE / 2;
    for (const seg of [[-half, bank0], [bank1, half]]) {
      const a = Math.max(-half, seg[0]), b = Math.min(half, seg[1]);
      if (b - a < 0.2) continue;
      for (const run of F.clearRuns(a, b, function (t) { return A.at(DB, t); })) {
        const mid = (run[0] + run[1]) / 2, len = run[1] - run[0];
        B(A.at(DB, mid), 0, len, 0.12, 0.10, P.bezel, { edge: -0.6 });             // shoe
        B(A.at(DB, mid), 0.12, len, 0.90, 0.03, FED.frost, { solid: true, edge: -0.6 });
        B(A.at(DB, mid), 1.02, len, 0.04, 0.08, FED.steel, { edge: -0.6 });         // top rail
        for (const e of [run[0] + 0.04, run[1] - 0.04]) B(A.at(DB, e), 0, 0.07, 1.06, 0.07, FED.steel);
        for (let t = run[0] + 1.5; t < run[1] - 0.4; t += 3.0) B(A.at(DB, t), 0, 0.06, 1.02, 0.06, FED.steel);
      }
    }
    // ---- BEYOND THE LINE: a stone wall of honour, two standards, a bench --------
    const DW = Math.min(dep - 2.4, DB + 8.5);
    if (DW - DB > 4.5) {
      B(A.at(DW, gl), 0, 9.0, 0.30, 0.60, P.bezel, { solid: true });               // plinth
      { const hh = Math.min(3.2, F.ceil - 0.6), p = A.at(DW, gl); B(p, 0.30, 8.6, hh, 0.40, P.marble, { solid: true }); cvWear(["marble", 0xd6d4ce], p.x, r.y + 0.30 + hh / 2, p.z, A.along ? 0.40 : 8.6, hh, A.along ? 8.6 : 0.40, 0, 55); }
      B(A.at(DW - 0.24, gl), 1.02, 8.4, 0.05, 0.10, P.gold);                       // brass ledge
      for (const s of [-1, 1]) F.lit(A.at(DW - 0.55, gl + s * 3.0), 0, 0.30, 0.06, 0.30, P.lamp, 0.8);   // uplights
      F.standard(DW - 0.9, L(-5.2), -1);
      F.standard(DW - 0.9, L(5.2), 1);
      { const p = A.at(DW - 0.212, gl); (CV_FIT.marks || (CV_FIT.marks = [])).push({ k: "seal", x: p.x, z: p.z, nx: -A.nx, nz: -A.nz, y: 0.30 + Math.min(3.2, F.ceil - 0.6) * 0.56, r: 0.74 }); }
      const bn = F.piece("bench", DW - 3.4, gl, A.faceOut);
      if (bn && bn.seats) for (const s of bn.seats) F.seatAnchor(anchors, s);
    }
    // ---- a waiting group for visitors, before screening, off the queue ----------
    { const wd = Math.min(4.2, DS - 2.0), wl = L(-8.2);
      F.rug(wd, wl, 3.4, 2.6, 0x3a4f78, 0x8c97a8, 0.2);
      const s1 = F.piece("sofa", wd - 0.95, wl, A.faceOut, { tone: "cool" });
      const s2 = F.piece("sofa", wd + 0.95, wl, A.faceIn, { tone: "cool" });
      F.piece("coffee", wd, wl, 0);
      for (const s of [s1, s2]) if (s && s.seats) for (const q of s.seats) F.seatAnchor(anchors, q);
    }
    // and one by the desk, for whoever waits to be fetched: a sofa to the wall, two chairs, a low table
    { const wd = 2.5, wl = L(half > 9.4 ? 8.4 : 7.6), put = function (n, d, l, fd, fl, o) { const p = A.at(d, l); if (inRect(r, p.x, p.z, 0.4)) CV_FIT.furn.push({ n: n, x: p.x, z: p.z, yaw: Math.atan2(A.nx * fd + A.tx * fl, A.nz * fd + A.tz * fl), o: o }); };
      if (half > 9) {
        F.rug(wd, wl, 3.4, 2.7, 0x3a4f78, 0x8c97a8, 0.2); put("sofa", wd, wl + 1.25, 0, -1, { len: 2.1, tone: { cloth: 0x39465c, wood: 0x4a3324 } });
        for (const e of [-1, 1]) put("armchair", wd + e * 0.8, wl - 1.1, -e * 0.15, 1, { tone: { cloth: 0x6b2c2c, wood: 0x4a3324 } });
        put("coffee", wd, wl, 0, 1, { len: 1.1, deep: 0.62, tone: { wood: 0x5a3a26 } });
      }
      for (const s of [-1, 1]) if (half > 10 && dep > 13) F.planter(dep - 0.75, s * (half - 0.75), 1.15);
    }
    F.planter(2.0, L(-3.4), 1.0);
    F.planter(2.0, L(3.4), 1.0);
    F.planter(DB + 2.4, L(-5.6), 1.1);
    F.planter(DB + 2.4, L(5.6), 1.1);
    // ---- THE CEILING over the zone -------------------------------------------------
    const zh = Math.min(half - 0.5, 12);
    F.ceiling(0.6, Math.min(dep - 0.6, DW + 1.5), A.lat(gl - zh, 0.5), A.lat(gl + zh, 0.5), 5, false, 0.55);
    // ---- THE POSTS: one at each arch, one at the lanes, one on the far side
    anchorAt(A, anchors, DS + 1.3, L(-1.0), A.faceIn, "guard", "foldarms");
    anchorAt(A, anchors, DS + 1.3, L(1.0), A.faceIn, "guard", "foldarms");
    anchorAt(A, anchors, DB + 1.4, L(LANES * PITCH / 2 + 1.2), A.faceIn, "guard", "foldarms");
    anchorAt(A, anchors, DB - 1.6, L(-(LANES * PITCH / 2 + 1.6)), A.faceOut, "guard", "foldarms");
    return { anchors: anchors };
  }

  // ---- (2) THE OPERATIONS CENTRE (the watch floor) --------------------------
  function progOpsCenter(r, h, opts) {
    { const pf = fedPlanned("opscenter", r, h, opts); if (pf) return pf; }
    if (!(opts && opts.noShell)) shell(h, r, false, 0);
    const F = fedFrame(r, h, opts), A = F.A, B = F.B;
    const anchors = [];
    const dep = A.depth, span = A.span, half = span / 2;
    if (dep < 11 || span < 9) return plainly("deskfarm", progDeskFarm(r, h));
    const W = Math.min(span - 0.6, 30), wh = W / 2;           // the room's width
    const D0 = Math.max(2.4, Math.min(5.0, dep - 17));         // its front wall
    const D1 = dep;                                            // the far facade
    const walled = W < span - 1.4, ew = walled ? wh - PWT / 2 : half;       // (not walled: the bay's own walls are its sides)
    // ---- THE ROOM: a front wall with double doors on your line, side walls ----
    const dl = Math.max(-wh + 1.6, Math.min(wh - 1.6, A.gapLat));
    F.wallLat(D0, -wh, wh, [dl], 1.8, 1);
    if (walled) { F.wallDep(-wh, D0, D1, null, 1.2, 1); F.wallDep(wh, D0, D1, null, 1.2, -1); }
    F.lay(D0 + PWT / 2, D1, -ew, ew, "navy", "desk");
    // ---- THE VIDEO WALL on the far wall, facing the room -----------------------
    const vwH = Math.min(3.0, F.ceil - 0.95), vwY = 0.85, vwD = D1 - 0.32, vwW = Math.min(W - 2.4, 18);
    B(A.at(vwD + 0.1, 0), 0, vwW + 1.8, vwY, 0.34, P.bezel, { solid: true });       // the plinth under it
    B(A.at(vwD, 0), vwY, vwW + 0.3, vwH + 0.3, 0.16, P.bezel);                       // the frame
    B(A.at(vwD - 0.09, 0), vwY + 0.15, vwW, vwH, 0.02, 0x0b0f14);                    // the wall, dark between its pictures
    // what is on it: the city's map over four panels, and one panel each of everything they watch
    { const PW = vwW / 6, PH = vwH / 3, on = function (c, r, cs, rs, name) { B(A.at(vwD - 0.105, -vwW / 2 + PW * (c + cs / 2)), vwY + 0.15 + PH * r + 0.02, PW * cs - 0.05, PH * rs - 0.04, 0.012, P.screen, { screen: name }); };
      on(1, 1, 2, 2, "world"); on(3, 1, 2, 2, "map"); [[0, 0, "cam1"], [1, 0, "sheet"], [2, 0, "cam2"], [3, 0, "chart"], [4, 0, "net"], [5, 0, "cctv"], [0, 1, "net"], [0, 2, "radar"], [5, 1, "cam2"], [5, 2, "chart"]].forEach(function (q) { on(q[0], q[1], 1, 1, q[2]); }); }
    // tile seams: 6 across, 3 high
    for (let i = 1; i < 6; i++) B(A.at(vwD - 0.11, -vwW / 2 + vwW * i / 6), vwY + 0.15, 0.04, vwH, 0.02, P.bezel);
    for (let j = 1; j < 3; j++) B(A.at(vwD - 0.11, 0), vwY + 0.15 + vwH * j / 3 - 0.02, vwW, 0.04, 0.02, P.bezel);
    // Register 6 distinct live multi-channel CCTV feeds across the big video wall
    if (CBZ.cctvAddScreen) {
      const tileW = vwW / 6 - 0.12, tileH = vwH / 3 - 0.10;
      for (let col = 0; col < 6; col++) {
        const tl = -vwW / 2 + vwW * (col + 0.5) / 6;
        const row = col < 3 ? 2 : 1;
        const ty = vwY + 0.15 + vwH * (row + 0.5) / 3;
        const sp = A.at(vwD - 0.135, tl);
        CBZ.cctvAddScreen(h.ox + sp.x, r.y + ty, h.oz + sp.z, -A.nx, -A.nz, { w: tileW, h: tileH, channel: col });
      }
    }
    // a clock over the wall at either end of it (the hands: core/clockface.js)
    if (F.ceil - (vwY + vwH + 0.3) > 0.5) for (const e of [-1, 1]) {
      const cl = e * vwW * 5 / 12, up = vwY + vwH + 0.38, p = A.at(vwD - 0.02, cl);
      F.kit("wallclock", vwD - 0.02, cl, "out", { up: up, edge: -0.3 });
      CBZ.clock.hang({ group: h.b.group, x: p.x, y: r.y + up, z: p.z, yaw: Math.atan2(-A.nx, -A.nz), r: 0.16, d1: 0.027, d2: 0.030 });
    }
    // ---- CONSOLE ROWS facing the wall ------------------------------------------
    const rowLen = Math.min(W - 3.4, 16), seat = 1.6;
    // two banks of desks with the aisle up the middle; no two neighbours keep a desk the same way
    const aisle = rowLen >= 2 * seat + 1.5 ? 1.5 : 0, nSeat = aisle ? 2 * Math.floor((rowLen - aisle) / 2 / seat) : Math.max(2, Math.floor(rowLen / seat));
    const firstRow = vwD - 5.2;
    let rows = 0;
    for (let d = firstRow; d > D0 + 4.2 && rows < 4; d -= 3.1, rows++) {
      const len = nSeat * seat;
      for (let i = 0; i < nSeat; i++) {
        const sl = -len / 2 + seat * (i + 0.5) + (aisle ? (i < nSeat / 2 ? -aisle / 2 : aisle / 2) : 0);
        const set = [0, 1, 3, 0, 2, 1, 4, 2, 3, 0, 1][(i * 4 + rows * 7) % 11];
        if (!F.kit("console", d, sl, "in", { v: rows * 5 + i * 2, set: set, free: 0.5 })) continue;
        const c = A.at(d - 0.9 - (set === 4 ? -0.2 : (i * 5 + rows * 3) % 4 * 0.06), sl + ((i * 3 + rows) % 3 - 1) * 0.07);
        if (!inRect(r, c.x, c.z, 0.4) || !h.clear(c.x, c.z, 0.3)) continue;
        taskChair(h, c.x, r.y, c.z, A.nx, A.nz);                                     // facing the wall
        if (set !== 4) anchors.push({ x: h.ox + c.x, y: r.y, z: h.oz + c.z, face: A.faceOut, lx: c.x, lz: c.z, cushionH: 0.45, floorBelow: 0 });
      }
    }
    // ---- THE WATCH OFFICER at the back, looking over the rows ------------------
    { const wd = D0 + 2.2, wl = Math.max(-wh + 2.6, Math.min(wh - 2.6, -dl * 0.5 + (dl > 0 ? -3 : 3)));
      const dk = F.piece("desk", wd, wl, A.faceOut, { len: 2.2, deep: 0.9 });
      if (dk && dk.seats) F.seatAnchor(anchors, dk.seats[0]);
      F.kit("filing", wd + 0.6, wl + 1.5, "out");                                       // the red phone on its cabinet
      F.kit("redphone", wd + 0.3, wl + 1.5, "out", { up: 1.32 });
    }
    // ---- THE CEILING: dark, with rows of linear light --------------------------
    F.ceiling(D0, D1 - 0.1, -ew, ew, 4, true, 0.45);
    F.hall(D0, D1, wh, walled);
    // a guard inside the doors
    anchorAt(A, anchors, D0 + 1.2, A.lat(dl + 1.8, 1.0), A.faceOut, "guard", "foldarms");
    return { anchors: anchors };
  }

  // ---- (3) THE BRIEFING ROOM ----------------------------------------------------
  function progBriefingRoom(r, h, opts) {
    { const pf = fedPlanned("briefingroom", r, h, opts); if (pf) return pf; }
    if (!(opts && opts.noShell)) shell(h, r, false, 0);
    const F = fedFrame(r, h, opts), A = F.A, B = F.B;
    const anchors = [];
    const dep = A.depth, span = A.span, half = span / 2;
    if (dep < 10 || span < 8) return plainly("meeting", progMeeting(r, h, opts));
    const W = Math.min(span - 0.6, 15), wh = W / 2;
    const D1 = dep, D0 = Math.max(4.5, D1 - 13.5);
    const walled = W < span - 1.4, ew = walled ? wh - PWT / 2 : half;       // (not walled: the bay's own walls are its sides)
    const dl = Math.max(-wh + 1.4, Math.min(wh - 1.4, A.gapLat));
    F.wallLat(D0, -wh, wh, [dl], 1.2, 1);
    if (walled) { F.wallDep(-wh, D0, D1, null, 1.2, 1); F.wallDep(wh, D0, D1, null, 1.2, -1); }
    F.lay(D0 + PWT / 2, D1, -ew, ew, "navy", "director");
    // ---- THE HEAD: a screen on the far wall, a lectern to one side, standards --
    const sd = D1 - 0.28, sw = Math.min(W - 4.5, 4.6), sy = 0.95, sh = Math.min(2.2, F.ceil - 1.3);
    F.kit("mediaunit", sd + 0.26, 0, "out", { len: sw + 0.6, edge: -0.4 });
    B(A.at(sd, 0), sy, sw + 0.16, sh + 0.16, 0.08, P.bezel);
    B(A.at(sd - 0.05, 0), sy + 0.08, sw, sh, 0.02, P.glow, { screen: "slide" });
    const ll = Math.min(wh - 1.2, sw / 2 + 1.1);
    F.kit("lectern", sd - 1.5, ll, "out");
    F.standard(sd - 0.6, -Math.min(wh - 0.7, sw / 2 + 0.9), -1);
    F.standard(sd - 0.6, Math.min(wh - 0.7, ll + 0.8), 1);
    // ---- THE TABLE down the middle, chairs both sides ---------------------------
    const t0 = D0 + 2.6, t1 = sd - 2.6, tl = t1 - t0;
    if (tl > 2.5) {
      const tm = (t0 + t1) / 2, tw = 1.5;
      F.kit("boardtable", tm, 0, "+", { len: tl, w: tw });
      const n = Math.max(2, Math.floor(tl / 1.0));
      for (let i = 0; i < n; i++) {
        const cd = t0 + tl * (i + 0.5) / n;
        for (const s of [-1, 1]) {
          const ch = F.piece("chair", cd, s * (tw / 2 + 0.42), Math.atan2(-s * A.tx, -s * A.tz), { tone: "exec" });
          if (ch && ch.seats) F.seatAnchor(anchors, ch.seats[0]);
        }
      }
      // the chair at the foot, looking up the table at the screen
      const fc = F.piece("chair", t0 - 0.45, 0, A.faceOut, { tone: "exec" });
      if (fc && fc.seats) F.seatAnchor(anchors, fc.seats[0]);
    }
    // ---- the back-benchers along both side walls --------------------------------
    for (const s of [-1, 1]) {
      const bl = s * (wh - 0.55);
      for (let d = D0 + 2.2; d < sd - 2.2; d += 0.95) {
        const ch = F.piece("chair", d, bl, Math.atan2(-s * A.tx, -s * A.tz), { tone: "cool" });
        if (ch && ch.seats) F.seatAnchor(anchors, ch.seats[0]);
      }
    }
    F.ceiling(D0, D1 - 0.1, -ew, ew, 3, false, 0.5);
    F.hall(D0, D1, wh, walled);
    // ---- outside the door: a pre-function group --------------------------------
    if (D0 > 5.5) {
      const pd = D0 - 2.6, pl = A.lat(dl + (dl > 0 ? -3.6 : 3.6), 2.0);
      const s1 = F.piece("sofa", pd, pl, A.faceOut, { tone: "cool" });
      F.piece("coffee", pd + 1.0, pl, 0);
      const a1 = F.piece("armchair", pd + 1.0, pl + 1.4, Math.atan2(-A.tx, -A.tz));
      for (const s of [s1, a1]) if (s && s.seats) for (const q of s.seats) F.seatAnchor(anchors, q);
      F.planter(D0 - 0.8, A.lat(dl + 1.6, 1.0), 0.9);
    }
    anchorAt(A, anchors, D0 - 1.0, A.lat(dl - 1.3, 1.0), A.faceOut, "guard", "foldarms");
    return { anchors: anchors };
  }

  // ---- (4) THE DIRECTOR'S SUITE -----------------------------------------------
  function progDirectorSuite(r, h, opts) {
    { const pf = fedPlanned("directorsuite", r, h, opts); if (pf) return pf; }
    if (!(opts && opts.noShell)) shell(h, r, false, 0);
    const F = fedFrame(r, h, opts), A = F.A, B = F.B;
    const anchors = [];
    const dep = A.depth, span = A.span, half = span / 2;
    if (dep < 14 || span < 9) return plainly("bosssuite", progBossSuite(r, h, opts));
    const W = Math.min(span - 0.6, 16), wh = W / 2;
    const D2 = dep, D1 = Math.max(7.0, D2 - 9.0), D0 = Math.max(2.6, D1 - 7.5);
    const walled = W < span - 1.4, ew = walled ? wh - PWT / 2 : half;       // (not walled: the bay's own walls are its sides)
    const dl = Math.max(-wh + 1.4, Math.min(wh - 1.4, A.gapLat));
    const ol = wh > 5 ? Math.min(wh - 1.6, 3.0) : 0;              // his door, off the axis
    // ---- THE SUITE: a front wall (the assistant's door), a wall to his office ---
    F.wallLat(D0, -wh, wh, [dl], 1.2, 1);
    F.wallLat(D1, -wh, wh, [ol], 1.2, 1);
    if (walled) { F.wallDep(-wh, D0, D2, null, 1.2, 1); F.wallDep(wh, D0, D2, null, 1.2, -1); }
    F.lay(D0 + PWT / 2, D1 - PWT / 2, -ew, ew, "navy", "director");
    // ---- THE OUTER OFFICE: his assistant faces the door you came through --------
    { const ad = D0 + 2.2, al = A.lat(dl + (dl > 0 ? -3.2 : 3.2), 1.6);
      const dk = F.piece("desk", ad, al, A.faceIn, { len: 1.8, deep: 0.8 });
      if (dk && dk.seats) F.seatAnchor(anchors, dk.seats[0]);
      F.piece("credenza", D1 - 0.55, A.lat(al, 1.2), A.faceIn);
      const wl = A.lat(-al * 0.6, 1.6);
      const s1 = F.piece("sofa", (D0 + D1) / 2, wl, Math.atan2(al > 0 ? A.tx : -A.tx, al > 0 ? A.tz : -A.tz), { tone: "exec" });
      if (s1 && s1.seats) for (const q of s1.seats) F.seatAnchor(anchors, q);
      F.planter(D0 + 0.8, A.lat(dl + (dl > 0 ? 1.4 : -1.4), 0.8), 0.9);
    }
    F.ceiling(D0, D1 - 0.1, -ew, ew, 2, false, 0.5);
    F.hall(D0, D1, wh, walled);
    // ---- HIS OFFICE ------------------------------------------------------------
    const od = D2 - 2.4;
    F.lay(D1 + PWT / 2, D2, -ew, ew, "parquet", "director");
    F.rug((D1 + D2) / 2, 0, W - 2.2, D2 - D1 - 2.0, 0x2f4168, 0xb39a62, 0.34);
    // his desk's line: off the axis, and off any column the shell keeps clear
    // (the front door's walk-in runs up through every floor over it)
    let xl = A.lat(-ol * 0.4, 1.8);
    for (const c of [-ol * 0.4, -ol * 0.4 - 2.4, -ol * 0.4 + 2.4, -ol * 0.4 - 4.2, -ol * 0.4 + 4.2]) {
      const q = A.lat(c, 1.8), p1 = A.at(od, q), p2 = A.at(od + 0.97, q), p3 = A.at(od - 1.0, q);
      if (h.clear(p1.x, p1.z, 0.5) && h.clear(p2.x, p2.z, 0.3) && h.clear(p3.x, p3.z, 0.3)) { xl = q; break; }
    }
    const bd = F.piece("bossDesk", od, xl, A.faceIn, { len: 2.4, deep: 1.0 });
    if (bd && bd.seats && bd.seats.length) {
      F.seatAnchor(anchors, bd.seats[0], "boss");
      for (let i = 1; i < bd.seats.length; i++) F.seatAnchor(anchors, bd.seats[i]);
    }
    F.piece("credenza", D2 - 0.45, xl, A.faceIn);
    F.standard(D2 - 0.7, A.lat(xl - 1.9, 0.6), -1);
    F.standard(D2 - 0.7, A.lat(xl + 1.9, 0.6), 1);
    // the sitting group on the door side of the room
    { const sd = D1 + 2.6, sl = A.lat(ol + (ol > 0 ? -0.2 : 2.4), 1.6);
      const so = F.piece("sofa", sd, A.lat(sl + 1.2, 1.2), Math.atan2(-A.tx, -A.tz), { tone: "exec" });
      F.piece("coffee", sd, sl - 0.2, 0);
      const a1 = F.piece("armchair", sd, A.lat(sl - 1.5, 1.2), Math.atan2(A.tx, A.tz));
      for (const s of [so, a1]) if (s && s.seats) for (const q of s.seats) F.seatAnchor(anchors, q);
    }
    // a bookcase on the side wall
    // a bookcase on the side wall: back, two sides, a top, five shelves, and
    // books standing on four of them (the spines are the only colour it has)
    { const bl = -wh + 0.32, bh = Math.min(2.2, F.ceil - 0.4), spines = [P.rug, FED.navy, P.table, P.sofa, P.gold];
      for (let i = 0; i < 2; i++) {
        const bd2 = D1 + 1.5 + i * 1.02;
        B(A.at(bd2, bl - 0.15), 0, 0.03, bh, 0.98, P.wood, { solid: true });
        for (const e of [-1, 1]) B(A.at(bd2 + e * 0.48, bl), 0, 0.33, bh, 0.03, P.wood, { solid: true });
        B(A.at(bd2, bl), bh - 0.03, 0.33, 0.03, 0.98, P.wood);
        for (let j = 0; j < 5; j++) {
          const sy = 0.06 + j * 0.42;
          B(A.at(bd2, bl + 0.01), sy - 0.03, 0.31, 0.03, 0.93, P.wood);
          if (j === 4) continue;
          // a run of books, left to right, a gap where the hash says so
          let u = -0.42;
          for (let k = 0; k < 9 && u < 0.4; k++) {
            const hh = CBZ.hash01 ? CBZ.hash01(h.ox + bd2 * 7 + k, h.oz + j * 13, 0xB00C) : 0.5;
            const bw = 0.04 + hh * 0.05, bhh = 0.24 + hh * 0.1;
            if (hh > 0.12) B(A.at(bd2 + u + bw / 2, bl + 0.02), sy, 0.22, bhh, bw, spines[(k + j) % spines.length]);
            u += bw + 0.012;
          }
        }
      }
    }
    F.planter(D2 - 0.8, A.lat(wh - 0.8, 0.8), 1.0);
    F.ceiling(D1 + 0.1, D2 - 0.1, -ew, ew, 2, false, 0.5);
    // a lamp on the desk side, warm (one of his two lights that is not a strip)
    F.lit(A.at(D2 - 0.45, A.lat(xl - 1.4, 0.8)), 0.86, 0.26, 0.20, 0.26, P.lamp, 0.8);
    // ---- the detail at his doors -----------------------------------------------
    anchorAt(A, anchors, D0 - 1.1, A.lat(dl + 1.1, 1.0), A.faceOut, "guard", "foldarms");
    anchorAt(A, anchors, D0 - 1.1, A.lat(dl - 1.1, 1.0), A.faceOut, "guard", "foldarms");
    anchorAt(A, anchors, D1 - 1.0, A.lat(ol - 1.3, 1.0), A.faceIn, "guard", "foldarms");
    return { anchors: anchors };
  }
  /* A SLAB TOO BIG TO BE ONE ROOM IS A FLOOR OF ROOMS (city/gov_federal.js).
     Each program above builds ONE room and was handed whole plates: the
     Bureau's slab is 124 x 34 m, so its Director's suite was a 16 m box in a
     bare 4,000 m2 hall. On a big plate the floor is planned first (corridors,
     offices, the core) and the program's room is one bay of it. The planner
     calls back into these rooms with opts.sub (and opts.noShell: it laid the
     floor itself), so they never plan twice. No planner loaded: the room
     alone, as before. */
  let _fedKit = null;
  function fedKit() {
    return _fedKit || (_fedKit = {
      book: function () { return CV_FIT; }, shell: shell, approach: approach, fedFrame: fedFrame, boxOf: boxOf, lamp: function (x, z, r, i) { CV_FIT.lights.push({ x: x, z: z, r: r, i: i }); }, anchorAt: anchorAt, taskChair: taskChair,
      inRect: inRect, floorIndexOf: floorIndexOf, ceilingStrip: ceilingStrip, freeDoor: freeDoor, freeDoorway: freeDoorway,
      P: P, FED: FED, PWT: PWT, cx: cx, cz: cz,
      rooms: {
        securitylobby: progSecurityLobby, opscenter: progOpsCenter, briefingroom: progBriefingRoom,
        directorsuite: progDirectorSuite, deskfarm: progDeskFarm, meeting: progMeeting,
        breakroom: progBreakroom, storage: progStorage, lobby: progLobby,
      },
    });
  }
  function fedPlanned(name, r, h, opts) {
    const G = CBZ.govFederal;
    if ((opts && opts.sub) || !G || typeof G.plan !== "function") return null;
    try { return G.plan(name, r, h, opts, fedKit()) || null; }
    catch (e) { if (window.console) console.error("[gov federal] " + name, e); return null; }
  }
  // a floor of offices, and the arrival floor of a wing: planned
  // (gov_federal.js), else the generic desk farm / lobby they were
  function progFedOffices(r, h, opts) { return fedPlanned("fedoffices", r, h, opts) || plainly("deskfarm", progDeskFarm(r, h, opts)); }
  function progFedLobby(r, h, opts) { return fedPlanned("fedlobby", r, h, opts) || plainly("lobby", progLobby(r, h, opts)); }
  // (too small a plate for the room: another program's whole floor, and its own finishes)
  function plainly(kind, out) { if (out && !out.fitKind) out.fitKind = kind; return out; }
  // a floor of its own opens the floor's book and goes out with it; a room of a planned floor writes in that floor's
  function fedFloor(room) {
    return function (r, h, opts) {
      if (opts && opts.sub) return room(r, h, opts);
      const S = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : r;
      cvFitStart(r, h, { rooms: [], wall: "agency", ground: "terrazzo", top: r.y + Math.max(2.6, (floorIndexOf(S || r, h) + 1) * h.fh - 0.20 - r.y) - 0.09 });
      const out = room(r, h, opts); if (out && !out.fitKind) out.fit = cvBook();
      return out;
    };
  }
  const FEDERAL_PROGRAMS = {
    securitylobby: fedFloor(progSecurityLobby), opscenter: fedFloor(progOpsCenter),
    briefingroom: fedFloor(progBriefingRoom), directorsuite: fedFloor(progDirectorSuite),
    fedoffices: fedFloor(progFedOffices), fedlobby: fedFloor(progFedLobby),
  };

  /* ========================================================================
     THE LEGISLATURE, THE TOWN HALL AND THE GOVERNOR'S HOUSE — civic programs.

     OWNER (President mode): "all the buildings in the presidential mode just
     need to be redone ... inside and out." The Capitol's three floors were a
     generic lobby, a meeting floor and a crime boss's flat; its two wings (a
     legislature's CHAMBERS) were a meeting floor and a desk farm; City Hall
     had no council chamber and the Governor's Residence had no rooms. These
     programs are the buildings those rows declare:

       rotunda          the Capitol's ground floor: the rotunda under the dome
                        (its well carved through every slab and the roof), the
                        entrance hall with the screening line, a statuary hall
                        behind, the cross corridor and members' suites off it.
       capitolfloor     the two floors above: the gallery round the well, the
                        corridor, hearing rooms (floor 1), the grand committee
                        room, the library, members' suites and the principal's
                        own office on the top floor.
       chamber          a wing's ground floor: the house floor itself, a real
                        semicircle of five tiers (each a walk surface, 0.17 m
                        risers) of members' desks round the well, the rostrum on
                        a stepped dais, a lobby, side corridors, members' doors.
       chambergallery   the floor over it: the public galleries round the
                        chamber's void behind a solid balustrade, a cross
                        corridor, two committee rooms and a reading room.
       councilchamber   City Hall's council floor: the council on a dais, the
                        public in rows, the clerk's office, a committee room.
       mayorsoffice     City Hall's top floor: the mayor's office, the anteroom,
                        the deputy's office and staff offices.
       govresidence     the Governor's ground floor: hall, drawing room, dining
                        room, study.
       govprivate       his upper floor: landing hall, the principal bedroom,
                        a guest room, the family sitting room.

     THE FLOOR LAW: no program here lays a finish. Floors and rugs are written
     in the floor's book (CV_FIT) and the fit-out lays them, a finger over the
     slab the body stands on. Anything higher that you can walk on (a
     committee dais, the rostrum, the chamber's tiers) is a REGISTERED walk
     surface whose top is the drawn top.

     WALLS are solid (colliders) with real doorways: a lintel, a
     leaf in the opening; plaster, panelling and casings are the fit-out's. Rooms are
     planned round the stair core (b.stairPlan + its landing mouth): a room
     that would enclose the core becomes the open stair hall instead.
     ======================================================================== */
  const CV = {
    marble: 0xe4dfd2, marbleD: 0x9d9587, marbleV: 0x5f6e62, plaster: 0xe8e2d4,
    panel: 0x5b3e28, panelL: 0x7a5638, oak: 0x8a6440, walnut: 0x4a3322,
    gold: 0xb99347, bronze: 0x6b5a3a, cream: 0xf2ede1, ink: 0x1d2126,
    red: 0x7a2c2e, blue: 0x2c3c63, green: 0x2f5744, sand: 0xc8b48a,
    lamp: 0xffe2b0, day: 0xfff1d8, felt: 0x2f4a3a, leather: 0x4a2620,
  };
  function cvMat(hex) { return CBZ.cmat ? CBZ.cmat(hex) : new window.THREE.MeshLambertMaterial({ color: hex }); }
  // what a floor named by its colour in these plans is laid with, and the timber and stone its joinery wears (city/fitout_rooms.js storey)
  const CV_LAID = new Map([[CV.marble, "marble"], [CV.oak, "parquet"], [CV.blue, "blue"], [CV.red, "red"], [CV.green, "green"], [CV.sand, "sand"]]);
  const W_PANEL = ["veneer", 0x7c4e30], W_DARK = ["veneer", 0x5a3822], W_LIGHT = ["veneer", 0x946440], W_MARBLE = ["marble", 0xe7e0d0], W_STONE = ["marble", 0xb3a995];
  const CV_DOOR = 2.4, CV_WT = 0.2;
  const CIVIC = { rooms: 0, doors: 0, walls: 0, tiers: 0, seats: 0, galleries: 0, carved: 0 };
  /* THE FURNITURE AND TWO OF THE PLANS ARE city/gov_rooms.js. What these
     programs hang, seat people on and stand in a hall (chandeliers, hall
     benches, paintings, busts, the screening line, the seal, a member's desk
     and chair, the rostrum) is built there from its parts into one mesh per
     floor, and so are the chamber floor and the Governor's two floors. This
     is the kit it draws through; gov() is null in a page without that file,
     and a room then comes out without those pieces. */
  let _civKit = null;
  function civKit() {
    return _civKit || (_civKit = {
      CV: CV, CV_LEATHER: CV_LEATHER, CV_HOUSE: CV_HOUSE, CIVIC: CIVIC,
      cvFrame: cvFrame, cvRoom: cvRoom, cvGlow: cvGlow, cvFree: cvFree, cvDoorClear: cvDoorClear, cvCore: cvCore,
      cvWalk: cvWalk, cvSolid: cvSolid, cvPiece: cvPiece, cvGlazed: cvGlazed, rectHits: rectHits, cvMat: cvMat,
      shell: shell, liveStaff: liveStaff, mergeCivic: mergeCivic, orient: orient, boxOf: boxOf,
      fitLight: function (x, z, r, i) { CV_FIT.lights.push({ x: x, z: z, r: r, i: i }); },
      book: function () { return CV_FIT; }, wear: cvWear,
      rooms: {
        reception: roomReception, office: roomOffice, hearing: roomHearing, library: roomLibrary, leader: roomLeader,
        drawing: roomDrawing, dining: roomDining, study: roomStudy, bedroom: roomBedroom, sitting: roomSitting,
      },
    });
  }
  function gov() { const G = CBZ.govRooms; return (G && G.ready) ? G : null; }
  /* THE FLOOR'S BOOK. What stands from the start is a storey's structure: its
     walls, doors, steps, furniture and lamps. What they are finished with
     (marble, parquet and carpet, the rugs, the walls' panelling, plaster and
     casings, the timber of a dais, the ceiling, and the light all of it lies
     in) is written here as the plan is drawn and laid by the fit-out when you
     come near, by the one plan for every storey of a seat of government:
     city/fitout_rooms.js storey(), which says what each list holds. (It was
     coloured boxes: a room 11 m square in one flat blue with a white line round
     it, bare white walls.) */
  let CV_FIT = { rooms: [], lights: [] };
  function cvFitStart(r, h, o) {
    const R = CBZ.interiorShellRect ? CBZ.interiorShellRect(h.b) : null;
    const q = R || { x0: r.x0 - 0.4, x1: r.x1 + 0.4, z0: r.z0 - 0.4, z1: r.z1 + 0.4 };
    CV_FIT = Object.assign({ rooms: [{ x0: q.x0, z0: q.z0, x1: q.x1, z1: q.z1, tint: 0xf3efe6 }], lights: [], floors: [], rugs: [], looks: [], runs: [], wears: [], rings: [], stars: [], columns: [], cases: [], pics: [], furn: [],
      h: h, glow: new Map(), doors: [] }, o || {});
    if (CBZ.govRooms && CBZ.govRooms.finished && h.b) CBZ.govRooms.finished(h.b);
    armCivicFit();
  }
  // a finish over something that stands there: [texture, tint], its box (building-local centre) and the faces of it that show
  function cvWear(m, x, y, z, w, hh, d, yaw, f) { if (CV_FIT.wears) CV_FIT.wears.push({ m: m[0], t: m[1], x: x, y: y, z: z, w: w + 0.01, h: hh + 0.01, d: d + 0.01, yaw: yaw || 0, f: f == null ? 63 : f }); }
  /* EVERY LAMP ON A FLOOR IS ONE DRAW CALL PER COLOUR. An emissive box drawn
     through lbox mints its own material (core/batch.js will not merge an
     emissive), so a floor of chandeliers, sconces and reading lamps was two
     hundred draw calls. They are gathered here and flushed as one mesh per
     colour and intensity, each on the day ramp (ceilingStrip). */
  function cvGlow(hex, ei, w, hh, d, x, y, z) {
    const G = CV_FIT.glow;
    if (!G) return;
    const k = hex + "|" + ei;
    let L = G.get(k);
    if (!L) { L = { hex: hex, ei: ei, list: [] }; G.set(k, L); }
    const g = new window.THREE.BoxGeometry(w, hh, d);
    g.translate(x, y, z);
    L.list.push(g);
  }
  // every doorway drawn on this floor, so nothing is put in front of one (or
  // where its open leaf stands)
  function cvDoorClear(x, z, rad) {
    const D = CV_FIT.doors || [];
    for (let i = 0; i < D.length; i++) { const dx = x - D[i].x, dz = z - D[i].z; if (dx * dx + dz * dz < (rad + D[i].w / 2) * (rad + D[i].w / 2)) return false; }
    return true;
  }
  function cvOut(anchors) {
    const T = window.THREE, h = CV_FIT.h;
    { const G = gov(); if (G && h) G.flush(civKit(), h); }     // gov_rooms.js's pieces on this floor: one mesh
    if (T && h && h.b && h.b.group && CV_FIT.glow) {
      CV_FIT.glow.forEach(function (L) {
        const m = new T.Mesh(mergeCivic(L.list), new T.MeshLambertMaterial({ color: L.hex, emissive: L.hex, emissiveIntensity: L.ei }));
        m.name = "civic-lamps";
        m.castShadow = false; m.receiveShadow = false;
        m.matrixAutoUpdate = false; m.updateMatrix();
        h.b.group.add(m);
        ceilingStrip(m);
      });
      CV_FIT.glow = null;
    }
    return { anchors: anchors, fit: cvBook() };
  }
  // the book as the fit-out takes it: without the building and the lists only the planning needs
  function cvBook() { const o = {}; for (const k in CV_FIT) if (k !== "h" && k !== "glow" && k !== "doors" && k !== "plain" && !(Array.isArray(CV_FIT[k]) && !CV_FIT[k].length)) o[k] = CV_FIT[k]; return o; }
  let CIVIC_FIT = false;
  function armCivicFit() {
    if (CIVIC_FIT || !CBZ.fitoutPlan) return;
    CIVIC_FIT = true;
    const plan = function (B) { return CBZ.fitoutRooms.storey(B, B.info); };
    for (const name of CIVIC_NAMES.concat(Object.keys(FEDERAL_PROGRAMS), Object.keys(PLAIN_PROGRAMS))) { CBZ.fitoutPlan(name, plan); if (CBZ.fitoutTrueColour) CBZ.fitoutTrueColour[name] = 1; }
  }

  // a reserved rect (stair core, its landing, a lift) or the front door's aisle
  // at (x,z)? `ignore` is a rect the caller owns (the rotunda's own well).
  function cvFree(h, r, x, z, pad, ignore) {
    const b = h.b;
    pad = pad == null ? 0.3 : pad;
    const L = (b.shaftRects || []).concat(b.keepRects || []);
    for (let i = 0; i < L.length; i++) {
      const q = L[i];
      if (ignore && q === ignore) continue;
      if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return false;
    }
    const dn = b.localDoor;
    if (dn && r.y < 1.0) {
      const dx = x - dn.x, dz = z - dn.z;
      const inward = dx * dn.nx + dz * dn.nz, cross = Math.abs(dx * dn.nz - dz * dn.nx);
      if (inward > -0.8 && inward < 4.8 && cross < 1.2 + pad) return false;
    }
    return true;
  }
  function rectHits(a, q, pad) {
    return a.x0 < q.x1 + pad && a.x1 > q.x0 - pad && a.z0 < q.z1 + pad && a.z1 > q.z0 - pad;
  }
  // is there a window in the wall behind (x,z) over [y0,y1]? Wall-hung pieces
  // (a painting, a bookcase, a seal) never stand in front of the glass.
  function cvGlazed(h, x, z, half, y0, y1) {
    const W = h.b.windows;
    if (!W || !W.length) return false;
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (!w || w.y == null) continue;
      const hh = w.hh || 0.8;
      if (w.y + hh < y0 || w.y - hh > y1) continue;
      const lx = w.x - h.ox, lz = w.z - h.oz;
      const hx = Math.max(w.hw || 0, 0.05), hz = Math.max(w.hd || 0, 0.05);
      if (Math.abs(lx - x) < hx + half + 0.35 && Math.abs(lz - z) < hz + half + 0.35) return true;
    }
    return false;
  }
  // the stair core (+ its landing mouth) as rects, so a plan can go round it
  function cvCore(h) {
    const P = h.b.stairPlan;
    const out = [];
    if (P && P.rect) out.push(P.rect);
    if (P && P.mouth) out.push(P.mouth);
    return out;
  }
  function cvWalk(h, x0, x1, z0, z1, top) {
    const p = { minX: h.ox + Math.min(x0, x1), maxX: h.ox + Math.max(x0, x1), minZ: h.oz + Math.min(z0, z1), maxZ: h.oz + Math.max(z0, z1), top: top };
    (CBZ.platforms = CBZ.platforms || []).push(p);
    if (h.b.platforms) h.b.platforms.push(p);
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    return p;
  }
  function cvSolid(h, x0, x1, z0, z1, y0, y1) {
    const c = { minX: h.ox + Math.min(x0, x1), maxX: h.ox + Math.max(x0, x1), minZ: h.oz + Math.min(z0, z1), maxZ: h.oz + Math.max(z0, z1), y0: y0, y1: y1, ref: null };
    (CBZ.colliders = CBZ.colliders || []).push(c);
    if (h.b.colliders) h.b.colliders.push(c);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return c;
  }
  function cvPiece(name, h, y, x, z, yaw, opts) {
    const F = CBZ.furnish, fn = F && F[name];
    if (typeof fn !== "function") return null;
    const o = Object.assign({ loose: looseOf(h) }, opts || {}, { box: boxOf(h), ox: h.ox, oz: h.oz, oy: 0, lot: null });
    try { return name === "lamp" ? fn(x, y, z, o) : fn(x, y, z, yaw || 0, o); } catch (e) { return null; }
  }
  const CV_LEATHER = { cloth: CV.leather, wood: CV.walnut, frame: 0x2a2f37, linen: CV.cream };
  const CV_HOUSE = {
    senate: { cloth: 0x7a2c2e, wood: CV.walnut, frame: 0x2a2f37, linen: CV.cream },
    assembly: { cloth: 0x2f5744, wood: CV.walnut, frame: 0x2a2f37, linen: CV.cream },
  };

  /* THE FRAME. A room (or a whole floor) described from its door: `d` metres
     in from the door side, `l` metres sideways from the centre line. It is
     approach() — the kit's one orientation helper — plus the architecture a
     civic room is built of, so every room below is authored once and reads
     right from any of the four sides a shell can present. */
  function cvFrame(r, h, door, gap) {
    const A = approach(r, h, { door: door });
    const y = r.y, L = h.b.lbox;
    const o0 = A.at(0, 0);
    // the ceiling, relative to this floor: the underside of the NEXT slab
    // (on the ground floor that is FH - 0.2 - 0.14, not FH - 0.2)
    const tops = h.b.floorTops;
    let ceil = h.fh - 0.2;
    if (Array.isArray(tops) && tops.length >= 2) {
      let k = 0, bd = 1e9;
      for (let i = 0; i < tops.length - 1; i++) { const q = Math.abs(tops[i] - y); if (q < bd) { bd = q; k = i; } }
      if (tops[k + 1] != null) ceil = tops[k + 1] - 0.2 - y;
    }
    const G = gap == null ? 0.4 : gap;
    const F = {
      A: A, h: h, r: r, y: y, dep: A.depth, half: A.span / 2, along: A.along, ceil: ceil,
      wd: A.depth + G, wl: A.span / 2 + G,          // the far wall's face, the side walls' faces
      faceIn: A.faceIn, faceOut: A.faceOut,
      p: A.at,
      inv: function (x, z) {
        const dx = x - o0.x, dz = z - o0.z;
        return { d: dx * A.nx + dz * A.nz, l: dx * A.tx + dz * A.tz };
      },
      // yaw that looks toward +l (s = 1) or -l (s = -1)
      faceL: function (s) { return Math.atan2(s * A.tx, s * A.tz); },
      rect: function (d0, d1, l0, l1) {
        const a = A.at(d0, l0), c = A.at(d1, l1);
        return { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z), y: y };
      },
      // a box centred at (d,l): `across` is its lateral size, `deep` its depth
      // (o.wear: what it is finished with, one of the W_ pairs)
      box: function (d, l, y0, hh, across, deep, hex, o) {
        const p = A.at(d, l);
        if (o && o.wear) F.wear(d, l, y0, hh, across, deep, o.wear);
        return L.call(h.b, p.x, y + y0 + hh / 2, p.z, A.along ? deep : across, hh, A.along ? across : deep, hex,
          Object.assign({ cast: false }, o || {}));
      },
      // a finish alone: `f` the faces that show ("front" looks back at the door, "top"), else all but one that stands on the floor
      wear: function (d, l, y0, hh, across, deep, m, f) {
        const p = A.at(d, l), q = { front: A.nx > 0.5 ? 2 : A.nx < -0.5 ? 1 : A.nz > 0.5 ? 32 : 16, top: 4 };
        cvWear(m, p.x, y + y0 + hh / 2, p.z, A.along ? deep : across, hh, A.along ? across : deep, 0, f ? f.split(" ").reduce(function (n, k) { return n | q[k]; }, 0) : y0 < 0.02 ? 55 : 63);
      },
      // a door record for a room whose doorway is at (d,l) and opens INTO
      // the room toward +d (s = 1) or -d (s = -1); `lat` rooms: toward ±l
      door: function (d, l, s, lat) {
        const p = A.at(d, l);
        return lat ? { x: p.x, z: p.z, nx: s * A.tx, nz: s * A.tz } : { x: p.x, z: p.z, nx: s * A.nx, nz: s * A.nz };
      },
    };
    const WH = ceil;
    // what a stretch of floor is laid with (a colour of CV's, or one of storey()'s own names), and a rug on it
    F.floor = function (d0, d1, l0, l1, k) { CV_FIT.floors.push(Object.assign(F.rect(d0, d1, l0, l1), { k: CV_LAID.get(k) || k })); };
    F.rug = function (d0, d1, l0, l1, field, border, bw) { if (Math.abs(d1 - d0) > 0.3 && Math.abs(l1 - l0) > 0.3) CV_FIT.rugs.push(Object.assign(F.rect(d0, d1, l0, l1), { field: field, border: border, bw: bw })); };
    // an emissive fixture on the day ramp
    F.light = function (d, l, y0, hh, across, deep, hex, ei) {
      const p = A.at(d, l);
      cvGlow(hex, ei == null ? 0.8 : ei, A.along ? deep : across, hh, A.along ? across : deep, p.x, y + y0 + hh / 2, p.z);
      if (y0 > WH - 0.6) CV_FIT.lights.push({ x: p.x, z: p.z, r: 4.5, i: 0.45 });
      return true;
    };
    // a chandelier hung from the ceiling on a rod (the drop is solved from the
    // storey, never typed): corona, a lit bowl, a finial
    // (a brass chandelier: rose, chain, turned body, rings of arms with
    // candles: city/gov_rooms.js. It was a gold plate with a white box under it.)
    F.chandelier = function (d, l, size, ceil) {
      const G = gov();
      if (G) G.chandelier(civKit(), F, d, l, size || 1.4, ceil != null ? ceil : WH);
    };
    // a painting on a wall at depth `d` (face -1: on its front face) or, with
    // `lat`, on a wall at lateral `l` (face: which side it faces)
    F.art = function (d, l, face, w, hgt, ly, hex, lat) {
      const c0 = A.at(d, l);
      if (cvGlazed(h, c0.x, c0.z, w / 2, y + ly - hgt / 2, y + ly + hgt / 2)) return false;
      if (!cvDoorClear(c0.x, c0.z, w / 2 + 0.3)) return false;
      // a gilt frame, a portrait or a view in it (CBZ.cityPictures), a picture light: the storey's book hangs it with the walls' finish
      // (each was drawn in boxes from the start: shoulders and an empty oval)
      if (CV_FIT.pics) CV_FIT.pics.push({ x: c0.x, y: y + ly, z: c0.z, nx: face * (lat ? A.tx : A.nx), nz: face * (lat ? A.tz : A.nz), w: w, h: hgt });
    };
    // a floor standard: city/flags.js's staff flag
    F.flag = function (d, l, hex) {
      { const p = A.at(d, l); if (!cvDoorClear(p.x, p.z, 1.0)) return false; }
      // the pole's collider inside the round pole; the staff is city/flags.js's:
      // the blue one is the nation's, any other colour the city's own flag
      F.box(d, l, 0.17, 2.3, 0.02, 0.02, 0x5b3a22, { solid: true });
      liveStaff(h, A.at(d, l), y, A.tx, A.tz, (hex == null || hex === CV.blue) ? "nation" : "city");
    };
    // a wood bookcase standing against a wall, running laterally (or in depth
    // with `lat`), `face` the side its books face: its body stands from the
    // start, the case and its books are the fit-out's. (It was a solid block
    // of walnut with the books drawn inside it, where nobody could see them.)
    F.bookcase = function (d, l, len, face, lat) {
      const H = Math.min(2.4, WH - 0.3), c0 = A.at(d, l), nx = face * (lat ? A.tx : A.nx), nz = face * (lat ? A.tz : A.nz);
      if (cvGlazed(h, c0.x, c0.z, len / 2, y + 0.3, y + H)) return false;
      if (!cvDoorClear(c0.x, c0.z, len / 2 + 0.5)) return false;
      if (lat) F.solidRect(d - len / 2, d + len / 2, l - 0.19, l + 0.19, 0, H); else F.solidRect(d - 0.19, d + 0.19, l - len / 2, l + len / 2, 0, H);
      CV_FIT.cases.push({ x: c0.x - nx * 0.17, z: c0.z - nz * 0.17, nx: nx, nz: nz, w: len, h: H });
    };
    // a piece nobody has a post at: it comes and goes with the room's finishes
    F.furnish = function (name, d, l, yaw, o, pad) {
      const p = A.at(d, l), q = pad == null ? 1.2 : pad;
      if (!inRect(r, p.x, p.z, 0.3) || !cvFree(h, r, p.x, p.z, 0.3) || !cvDoorClear(p.x, p.z, q)) return false;
      CV_FIT.furn.push({ n: name, x: p.x, z: p.z, yaw: yaw || 0, o: o || null }); return true;
    };
    // THE WALL. A solid partition at depth `d` running laterally l0..l1 (or,
    // `lat`, at lateral `l` running in depth d0..d1), with any number of
    // doorways {c, w, leaf: +1/-1 (the side the leaf stands open on), hinge}.
    function wall(lat, at, a0, a1, gaps, o) {
      o = o || {};
      const H = o.h != null ? o.h : WH, hex = o.hex || CV.plaster;
      const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      const G = (gaps || []).filter(function (g) { return g && g.c - g.w / 2 > lo + 0.05 && g.c + g.w / 2 < hi - 0.05; })
        .sort(function (p, q) { return p.c - q.c; });
      // one box, in wall space: t along the run, n across it (0 = centreline)
      const wb = function (t, n, y0, hh, len, thick, hx, oo) {
        return lat ? F.box(t, at + n, y0, hh, thick, len, hx, oo) : F.box(at + n, t, y0, hh, len, thick, hx, oo);
      };
      let s0 = lo;
      const segs = [];
      for (const g of G) { segs.push([s0, g.c - g.w / 2]); s0 = g.c + g.w / 2; }
      segs.push([s0, hi]);
      for (const s of segs) {
        const len = s[1] - s[0];
        if (len < 0.05) continue;
        wb((s[0] + s[1]) / 2, 0, 0, H, len, CV_WT, hex, { solid: true });
        CIVIC.walls++;
      }
      // (its plaster, panelling, skirting and casings: the fit-out's, on both faces)
      {
        const P2 = function (t) { return lat ? A.at(t, at) : A.at(at, t); }, pa = P2(lo), pb = P2(hi), X = Math.abs(pb.x - pa.x) > Math.abs(pb.z - pa.z), u = X ? "x" : "z", n = X ? "z" : "x";
        if (CV_FIT.runs) CV_FIT.runs.push({ axis: u, at: pa[n], t: CV_WT, lo: Math.min(pa[u], pb[u]), hi: Math.max(pa[u], pb[u]), top: y + H, gaps: G.map(function (g) { return { c: P2(g.c)[u], w: g.w, h: CV_DOOR }; }) });
      }
      for (const g of G) {
        { const dp = lat ? A.at(g.c, at) : A.at(at, g.c); if (CV_FIT.doors) CV_FIT.doors.push({ x: dp.x, z: dp.z, w: g.w }); }
        wb(g.c, 0, CV_DOOR, H - CV_DOOR, g.w, CV_WT, hex, { solid: true });
        // THE DOOR. A real one in the opening, shut, E to open (it used to be
        // a solid leaf painted standing open against the reveal, sticking a
        // metre into the room, a door nobody could close). `leaf` names the
        // side it swings to, `hinge` its jamb; a wide opening is a pair.
        if (g.leaf) {
          const dp = lat ? A.at(g.c, at) : A.at(at, g.c);
          const runX = lat ? Math.abs(A.nx) > 0.5 : Math.abs(A.tx) > 0.5;
          const rS = lat ? Math.sign(runX ? A.nx : A.nz) : Math.sign(runX ? A.tx : A.tz);
          const mS = lat ? Math.sign(runX ? A.tz : A.tx) : Math.sign(runX ? A.nz : A.nx);
          freeDoorway(h, y, dp.x, dp.z, runX, g.w - 0.04, CV_DOOR - 0.02, g.hex || CV.panel,
            ((g.hinge || 1) * rS) || -1, (g.leaf * mS) || 1, g.label || "the door");
        }
        CIVIC.doors++;
      }
    }
    F.wallL = function (d, l0, l1, gaps, o) { wall(false, d, l0, l1, gaps, o); };
    F.wallD = function (l, d0, d1, gaps, o) { wall(true, l, d0, d1, gaps, o); };
    F.anchor = function (list, d, l, face, kind, pose, cushion) {
      const p = A.at(d, l);
      const a = { x: h.ox + p.x, y: y, z: h.oz + p.z, face: face, lx: p.x, lz: p.z, kind: kind || "guard" };
      if (pose) a.pose = pose;
      if (cushion != null) { a.cushionH = cushion; a.floorBelow = 0; }
      list.push(a);
      return a;
    };
    F.seatAnchor = function (list, piece, i, kind, pose) {
      const s = piece && piece.seats && piece.seats[i || 0];
      if (!s) return null;
      const a = { x: s.x, y: y, z: s.z, face: s.face, lx: s.x - h.ox, lz: s.z - h.oz, kind: kind || "clerk", pose: pose || "sit",
        cushionH: s.cushion, floorBelow: 0 };
      list.push(a);
      return a;
    };
    F.free = function (d, l, pad, ignore) { const p = A.at(d, l); return cvFree(h, r, p.x, p.z, pad, ignore); };
    F.piece = function (name, d, l, yaw, opts, pad) {
      const p = A.at(d, l);
      if (!cvFree(h, r, p.x, p.z, pad == null ? 0.2 : pad, opts && opts._ignore)) return null;
      if (!cvDoorClear(p.x, p.z, 1.2)) return null;
      // indoors a bench is a hall bench (gov_rooms.js), not the park bench
      // with cast-iron feet the street kit makes
      if (name === "bench") { const G = gov(); if (G) return G.bench(civKit(), F, d, l, yaw || 0, opts); }
      return cvPiece(name, h, y, p.x, p.z, yaw, opts);
    };
    F.walkRect = function (d0, d1, l0, l1, top) {
      const q = F.rect(d0, d1, l0, l1);
      return cvWalk(h, q.x0, q.x1, q.z0, q.z1, y + top);
    };
    F.solidRect = function (d0, d1, l0, l1, y0, y1) {
      const q = F.rect(d0, d1, l0, l1);
      return cvSolid(h, q.x0, q.x1, q.z0, q.z1, y + y0, y + y1);
    };
    return F;
  }

  /* ---- THE ROOMS. Each is dressed in its OWN frame (from its door), so the
     same five lines furnish a suite off a corridor and one off a hall. ------ */
  function cvRoom(h, rect, door, look) {
    const rr = { x0: rect.x0, x1: rect.x1, z0: rect.z0, z1: rect.z1, y: rect.y };
    if (!(rr.x1 - rr.x0 > 2.4) || !(rr.z1 - rr.z0 > 2.4)) return null;
    CIVIC.rooms++;
    if (look) CV_FIT.looks.push({ x0: rr.x0, x1: rr.x1, z0: rr.z0, z1: rr.z1, k: look });      // (city/fitout_rooms.js WALLS)
    return cvFrame(rr, h, door, 0.03);
  }
  // an outer office: the receptionist facing the door, the visitors' chairs,
  // a flag by the inner door, a painting, a plant, the light. A big one is
  // where the staff work too: their desks, the files and the books stand on
  // the side away from the way through to the inner door
  function roomReception(h, rect, door, anchors, o) {
    const R = cvRoom(h, rect, door, "clerks");
    if (!R) return;
    o = o || {};
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(1.2, R.dep - 1.0, -R.half + 1.0, R.half - 1.0, o.rug || CV.blue, CV.sand, 0.25);
    const dd = Math.min(3.4, R.dep * 0.45);
    const desk = R.piece("desk", dd, 0, R.faceIn, { len: 1.8, deep: 0.8, tone: CV_LEATHER, solid: true });
    if (desk) R.seatAnchor(anchors, desk, 0, "clerk");
    const wl = R.half - 0.7;
    for (let i = 0; i < 2; i++) R.piece("armchair", 1.6 + i * 1.1, wl, R.faceL(-1), { tone: CV_LEATHER, solid: true });
    R.piece("coffee", 2.15, wl - 0.95, R.faceL(-1), { len: 0.8, deep: 0.5, tone: CV_LEATHER });
    R.piece("planter", R.dep - 0.6, -R.half + 0.6, 0, { kind: "tree", s: 0.8 });
    R.flag(R.dep - 0.8, R.half - 1.4, o.flag || CV.blue);
    R.art(R.wd, 0, -1, 1.6, 1.1, 1.9, 0x3a4a5a);
    R.art(R.dep * 0.55, -R.wl, 1, 1.4, 1.0, 1.8, 0x5a4a3a, true);
    R.light(R.dep / 2, 0, R.ceil - 0.06, 0.06, 1.2, 1.2, CV.day, 0.6);
    if (R.half < 3.6 || R.dep < 6.5) return;
    // the doors of this room other than the one you came by, in its own frame
    const ways = (CV_FIT.doors || []).map(function (q) { return R.inv(q.x, q.z); }).filter(function (q) { return q.d > 1 && q.d < R.dep + 0.6 && Math.abs(q.l) < R.half + 0.6; });
    const sd = ways.length && ways[0].l < -0.4 ? 1 : -1, clear = function (d, l) { return ways.every(function (q) { return q.d > R.dep - 0.6 ? Math.abs(l - q.l) > 1.9 : Math.abs(d - q.d) > 1.9 || Math.abs(l) < R.half - 3; }); };
    for (let d = dd + 2.7, n = 0; d < R.dep - 2.2 && n < 2; d += 2.6, n++) for (const l of [Math.min(2.5, R.half - 1.9)])
      if (clear(d, sd * l)) R.furnish("desk", d, sd * l, R.faceIn, { len: 1.6, deep: 0.8, tone: CV_LEATHER, solid: true });
    for (let d = dd + 1.9, n = 0; d < R.dep - 1.1 && n < 2; d += 2.05, n++) if (clear(d, sd * R.half)) R.bookcase(d, sd * (R.wl - 0.2), 1.9, -sd, true);
    if (clear(R.dep, sd * 2.4)) R.furnish("credenza", R.dep - 0.34, sd * 2.4, R.faceIn, { len: 2.0, tone: CV_LEATHER, solid: true });
    if (clear(1.9, -wl)) { R.furnish("sofa", 2.0, -(R.half - 0.55), R.faceL(1), { len: 2.0, tone: CV_LEATHER, solid: true }); R.furnish("coffee", 2.0, -(R.half - 1.75), R.faceL(1), { len: 1.0, deep: 0.5, tone: CV_LEATHER }); }
    CV_FIT.lights.push(Object.assign({ r: 3.6, i: 0.35 }, R.p(R.dep * 0.24, 0)));
  }
  // a member's office: the desk at the far end facing the door with the two
  // flags behind it, bookcases on the side walls, a sitting group by the door
  function roomOffice(h, rect, door, anchors, o) {
    const R = cvRoom(h, rect, door, "office");
    if (!R) return;
    o = o || {};
    R.floor(0, R.dep, -R.half, R.half, o.carpet || CV.blue);
    R.rug(R.dep - 4.4, R.dep - 0.8, -Math.min(2.6, R.half - 0.6), Math.min(2.6, R.half - 0.6), CV.red, CV.gold, 0.2);
    const dD = R.dep - 2.3;
    const desk = R.piece("bossDesk", dD, 0, R.faceIn, { len: 2.4, deep: 1.0, tone: CV_LEATHER, solid: true });
    if (desk) R.seatAnchor(anchors, desk, 0, o.boss ? "boss" : "clerk");
    for (const s of [-1, 1]) {
      R.flag(R.dep - 0.7, s * 1.9, s < 0 ? CV.blue : (o.flag || CV.red));
      R.bookcase(R.dep - 1.6, s * (R.wl - 0.2), 2.2, -s, true);
    }
    if (R.half > 2.6) {
      // the sitting group on the side AWAY from the way in
      const sg = R.A.gapLat > 0 ? -1 : 1, sl = sg * (R.half - 1.2);
      R.piece("sofa", 2.6, sl, R.faceL(-sg), { len: 2.0, tone: CV_LEATHER, solid: true });
      R.piece("coffee", 2.6, sl - sg * 1.25, R.faceL(-sg), { len: 1.1, deep: 0.55, tone: CV_LEATHER });
      R.piece("armchair", 2.6, sl - sg * 2.45, R.faceL(sg), { tone: CV_LEATHER, solid: true });
      R.art(2.6, sg * R.wl, -sg, 1.5, 1.0, 1.85, 0x44523e, true);
    }
    R.piece("planter", 0.7, R.half - 0.6, 0, { kind: "tree", s: 0.8 });
    R.chandelier(R.dep / 2, 0, 1.0);
    // his visitors' chairs before the desk, the cases behind and beside it
    if (R.dep > 7) for (const s of [-1, 1]) R.furnish("armchair", dD - 1.75, s * 0.85, R.faceOut, { tone: CV_LEATHER, solid: true });
    if (R.dep > 10) for (const s of [-1, 1]) R.bookcase(R.dep - 3.9, s * (R.wl - 0.2), 2.2, -s, true);
    if (o.guard) R.anchor(anchors, 1.0, Math.min(1.6, R.half - 0.8), R.faceOut, "guard", "foldarms");
  }
  // THE SEAL SCREEN: a panelled reredos standing 0.45 m off the far wall (so
  // it never covers a window), the gilt medallion on it, a cornice
  function sealScreen(h, R, y0, w, hgt, hex) {
    const d = R.wd - 0.5;
    { const p = R.p(d, 0); if (!cvDoorClear(p.x, p.z, w / 2 + 0.4)) return; }
    R.box(d, 0, y0, hgt, w, 0.12, CV.panel, { solid: true, wear: W_PANEL });
    R.box(d, 0, y0 + hgt, 0.14, w + 0.2, 0.2, CV.gold);
    for (const s of [-1, 1]) R.box(d - 0.06, s * (w / 2 - 0.2), y0, hgt, 0.3, 0.06, CV.panelL, { wear: W_LIGHT });
    // the cast medallion on it (gov_rooms.js: rim, stars, shield, wreath)
    { const G = gov(); if (G) G.seal(civKit(), R, d - 0.06, 0, y0 + hgt * 0.6, Math.min(0.95, w * 0.2), hex || CV.blue, R.faceIn); }
  }
  /* A HEARING ROOM: the members' bench on a two-riser dais across the far
     side (both steps registered walk surfaces, 0.15 each), the seal screen and
     the flags behind it, the witness table facing it, the public in benches. */
  function roomHearing(h, rect, door, anchors, o) {
    const R = cvRoom(h, rect, door, "hearing");
    if (!R) return;
    o = o || {};
    R.floor(0, R.dep, -R.half, R.half, o.carpet || CV.red);
    const hw = R.half - 0.2;
    const DD = Math.max(2.5, Math.min(3.8, R.dep * 0.42));
    const dB = R.dep - DD;                   // the dais' front edge
    R.box(dB + 0.2, 0, 0, 0.15, 2 * hw, 0.4, CV.walnut, { wear: W_DARK });
    R.walkRect(dB, dB + 0.4, -hw, hw, 0.15);
    R.box((dB + 0.4 + R.wd) / 2, 0, 0, 0.30, 2 * hw, R.wd - dB - 0.4, CV.walnut, { wear: W_DARK });
    R.walkRect(dB + 0.4, R.wd, -hw, hw, 0.30);
    R.wear((dB + 0.4 + R.dep) / 2, 0, 0.30, 0.012, 2 * hw - 0.4, R.dep - dB - 0.5, cvCarpet(o.dais || CV.blue));
    // the bench: a panelled front a metre over the dais, a desktop, and a
    // leather chair per member behind it; clear ends so the dais is reachable
    const bl = Math.max(2, 2 * hw - 2.2), bd = dB + 0.75;
    R.box(bd, 0, 0.30, 0.98, bl, 0.12, CV.panel, { solid: true, wear: W_PANEL });
    R.box(bd + 0.28, 0, 1.2, 0.05, bl + 0.1, 0.62, CV.panelL, { wear: W_LIGHT });
    // (its face: a plinth, a rail and a raised field to every member)
    { const nP = Math.max(3, Math.round(bl / 1.25)), pw = bl / nP; R.wear(bd - 0.075, 0, 0.30, 0.1, bl, 0.03, W_DARK); R.wear(bd - 0.075, 0, 1.1, 0.06, bl, 0.03, W_DARK); for (let i = 0; i < nP; i++) R.wear(bd - 0.07, -bl / 2 + (i + 0.5) * pw, 0.5, 0.5, pw - 0.24, 0.02, W_LIGHT); }
    const nM = Math.max(3, Math.min(13, Math.floor(bl / 1.25)));
    for (let i = 0; i < nM; i++) {
      const l = -bl / 2 + (i + 0.5) * bl / nM;
      R.box(bd + 0.35, l, 1.25, 0.06, 0.34, 0.08, CV.gold);                      // nameplate
      R.box(bd + 0.45, l + 0.22, 1.25, 0.28, 0.02, 0.02, CV.ink);                // microphone
      const cp = R.p(bd + 0.95, l);
      const ch = cvPiece("chair", h, R.y + 0.30, cp.x, cp.z, R.faceIn, { tone: o.tone || CV_LEATHER, solid: true });
      if (ch && i % 3 === 1) R.seatAnchor(anchors, ch, 0, "clerk");
    }
    if (R.wd - (bd + 1.5) > 0.6) sealScreen(h, R, 0.30, Math.min(3.0, bl * 0.4), 2.4, o.dais || CV.blue);
    for (const s of [-1, 1]) R.flag(R.dep - 0.3, s * Math.min(hw - 0.6, bl * 0.2 + 1.0), s < 0 ? CV.blue : CV.red);
    // the witness table, three chairs facing the bench
    const wd = dB - 2.4;
    if (wd > 3.2) {
      R.piece("table", wd, 0, R.faceIn, { len: 3.0, deep: 0.9, seats: 0, tone: CV_LEATHER, solid: true });
      for (const l of [-0.9, 0, 0.9]) R.piece("chair", wd - 0.85, l, R.faceOut, { tone: CV_LEATHER, solid: true });
      for (const l of [-0.9, 0.9]) R.box(wd, l, 0.74, 0.28, 0.02, 0.02, CV.ink);
      // the public, in benches behind the witnesses, an aisle down the middle
      const bl2 = Math.max(1.2, Math.min(3.6, hw - 1.4));
      for (let d = 1.6; d < wd - 2.0; d += 1.25)
        for (const s of [-1, 1]) R.piece("bench", d, s * (0.8 + bl2 / 2), R.faceOut, { len: bl2, tone: CV_LEATHER, solid: true });
    }
    for (const s of [-1, 1]) {
      R.art(R.dep * 0.45, s * R.wl, -s, 1.8, 1.2, 2.0, s < 0 ? 0x3a4450 : 0x4a3a30, true);
      R.light(R.dep * 0.3, s * (R.wl - 0.08), 2.3, 0.4, 0.14, 0.5, CV.lamp, 0.8);
    }
    R.chandelier(R.dep * 0.35, 0, 1.4);
    R.chandelier(R.dep * 0.7, 0, 1.4);
    R.anchor(anchors, 1.0, Math.min(1.8, R.half - 0.8), R.faceOut, "guard", "foldarms");
  }
  // a library: cases on the side walls, reading tables with green lamps, a rug
  function roomLibrary(h, rect, door, anchors) {
    const R = cvRoom(h, rect, door, "library");
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(1.5, R.dep - 1.5, -R.half + 1.6, R.half - 1.6, CV.green, CV.gold, 0.3);
    for (const s of [-1, 1]) {
      const n = Math.max(1, Math.floor((R.dep - 2.4) / 2.2));
      for (let i = 0; i < n; i++) R.bookcase(1.6 + i * 2.2 + 1.0, s * (R.wl - 0.2), 2.0, -s, true);
    }
    const nF = Math.max(1, Math.floor((2 * R.half - 1.2) / 2.2));
    for (let i = 0; i < nF; i++) R.bookcase(R.wd - 0.2, -R.half + 0.6 + (i + 0.5) * (2 * R.half - 1.2) / nF, 2.0, -1);
    const tl = Math.min(3.0, R.half * 0.45);
    for (let d = 3.0; d < R.dep - 2.5; d += 3.2) for (const s of [-1, 1]) {
      const t = R.piece("table", d, s * tl, R.faceIn, { len: 2.2, deep: 1.0, seats: 4, tone: CV_LEATHER, solid: true });
      if (!t) continue;
      for (const q of [-0.55, 0.55]) {
        R.box(d, s * tl + q, 0.74, 0.3, 0.04, 0.04, CV.gold);
        R.light(d, s * tl + q, 1.04, 0.1, 0.34, 0.2, 0x3f7a55, 0.6);
      }
      if (d < 4) R.seatAnchor(anchors, t, 0, "clerk");
    }
    R.chandelier(R.dep * 0.33, 0, 1.4);
    R.chandelier(R.dep * 0.66, 0, 1.4);
  }
  /* THE PRINCIPAL'S OFFICE: the desk before the seal screen between two
     standards, a fireplace on the side wall and the sitting group facing it,
     a conference table for eight, bookcases. The one "boss" anchor in the
     building, and the two men at his door. */
  function roomLeader(h, rect, door, anchors, o) {
    const R = cvRoom(h, rect, door, "leader");
    if (!R) return;
    o = o || {};
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(R.dep * 0.45, R.dep - 1.1, -Math.min(4.0, R.half - 1), Math.min(4.0, R.half - 1), o.rug || CV.blue, CV.gold, 0.35);
    const dD = R.dep - 2.9;
    const desk = R.piece("bossDesk", dD, 0, R.faceIn, { len: 2.8, deep: 1.1, tone: CV_LEATHER, solid: true });
    if (desk) R.seatAnchor(anchors, desk, 0, "boss", "sit");
    sealScreen(h, R, 0, 3.4, 3.0, o.rug || CV.blue);
    for (const s of [-1, 1]) R.flag(R.dep - 0.9, s * 2.3, s < 0 ? CV.blue : CV.red);
    // the fireplace on the -l wall: surround, mantel, firebox, the embers
    const fd = R.dep * 0.35, fl = -R.wl;
    const fp = R.p(fd, fl + 0.2);
    if (!cvGlazed(h, fp.x, fp.z, 1.2, R.y, R.y + 2.5) && cvDoorClear(fp.x, fp.z, 1.6)) {
      R.box(fd, fl + 0.15, 0, 1.3, 0.3, 2.2, CV.marble, { solid: true, wear: W_MARBLE });
      R.box(fd, fl + 0.22, 1.3, 0.1, 0.45, 2.5, CV.marble, { wear: W_MARBLE });
      R.box(fd, fl + 0.32, 0.05, 0.75, 0.04, 1.1, CV.ink);
      R.light(fd, fl + 0.35, 0.06, 0.12, 0.03, 0.9, 0xff8a3a, 0.9);
      R.art(fd, fl, 1, 1.4, 1.1, 2.4, 0x5a3a2a, true);
    }
    // the sitting group facing the fire
    R.piece("sofa", fd, fl + 3.4, R.faceL(-1), { len: 2.2, tone: CV_LEATHER, solid: true });
    R.piece("coffee", fd, fl + 2.1, R.faceL(-1), { len: 1.2, deep: 0.6, tone: CV_LEATHER });
    for (const q of [-1, 1]) R.piece("armchair", fd + q * 1.7, fl + 2.0, R.faceL(-1), { tone: CV_LEATHER, solid: true });
    // the conference table on the +l side
    if (R.half > 5) {
      const t = R.piece("table", R.dep * 0.42, R.half - 2.4, R.faceL(1), { len: 3.6, deep: 1.2, seats: 8, tone: CV_LEATHER, solid: true });
      if (t) R.seatAnchor(anchors, t, 1, "clerk");
      R.chandelier(R.dep * 0.42, R.half - 2.4, 1.2);
    }
    for (let i = 0; i < 2; i++) R.bookcase(R.dep * 0.62 + i * 2.2, R.wl - 0.2, 2.0, -1, true);
    R.chandelier(R.dep * 0.62, 0, 1.6);
    R.piece("planter", 0.8, -R.half + 0.7, 0, { kind: "tree", s: 0.9 });
    R.anchor(anchors, 1.0, 1.5, R.faceOut, "guard", "foldarms");
    R.anchor(anchors, 1.0, -1.5, R.faceOut, "guard", "foldarms");
  }
  // a hall of busts: a checkered marble floor, plinths along both walls, benches
  function roomStatuary(h, rect, door, anchors) {
    const R = cvRoom(h, rect, door);
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, "cabochon");
    for (const s of [-1, 1]) for (let d = 2.2; d < R.dep - 1.4; d += 3.0) {
      const l = s * (R.half - 0.45);
      // a bronze bust on a moulded marble pedestal, looking into the hall
      { const G = gov(); if (G) G.bust(civKit(), R, d, l, R.faceL(-s), Math.round(d / 3)); }
      if (d + 1.5 < R.dep - 1.4) R.art(d + 1.5, s * R.wl, -s, 1.6, 1.2, 2.4, 0x3a3a44, true);
    }
    for (let d = 3.0; d < R.dep - 2.0; d += 4.0) R.piece("bench", d, 0, R.faceL(1), { len: 2.4, tone: CV_LEATHER, solid: true });
    R.chandelier(R.dep * 0.33, 0, 1.6);
    R.chandelier(R.dep * 0.66, 0, 1.6);
  }

  /* ---- THE CAPITOL'S FLOORS --------------------------------------------------
     One plan for all three: the rotunda (or, upstairs, the gallery round its
     well) at the centre, the cross corridor through it to both ends of the
     block, suites front and back of the corridor in columns of ~11 m, a hall
     (or a great room) on the axis in front of and behind the rotunda. The
     column a stair core stands in is left open as the core's stair hall. */
  function capitolPlan(r, h, k) {
    const b = h.b, plan = b._civicPlan || {};
    const RO = plan.rotunda || { x: 0, z: 0, r: 11.2, well: 7.4, band: 12.5 };
    const F = cvFrame(r, h, b.localDoor);
    const c = F.inv(RO.x, RO.z), dC = c.d, lC = c.l;
    const E = 0.4;                                  // the plate edge to the wall face
    const dF = -E, dK = F.dep + E, lMax = F.half + E;
    const CX = Math.min(RO.band || RO.r + 1.3, lMax * 0.4), CW = 2.5;
    const dmF = (dF + dC - CW) / 2, dmB = (dC + CW + dK) / 2;
    const cw = (lMax - CX) / 3;
    const core = cvCore(h);
    const out = { F: F, dC: dC, lC: lC, CX: CX, CW: CW, rooms: [], RO: RO, dF: dF, dK: dK };
    const wallsL = [], wallsD = [];
    for (const side of [-1, 1]) for (const blk of [-1, 1]) {
      // blk -1: in front of the corridor (toward the door); +1: behind it
      const dA = blk < 0 ? dC - CW : dC + CW;          // the corridor wall
      const dM = blk < 0 ? dmF : dmB;                   // between the rows
      const dE = blk < 0 ? dF : dK;                     // the block's outer wall
      const one = k === 1 && blk < 0;                   // floor 1 front: hearing rooms
      for (let ci = 0; ci < 3; ci++) {
        const la = lC + side * (CX + ci * cw), lb = lC + side * (CX + (ci + 1) * cw);
        const l0 = Math.min(la, lb), l1 = Math.max(la, lb), lm = (l0 + l1) / 2;
        const box = F.rect(Math.min(dA, dE), Math.max(dA, dE), l0, l1);
        const open = core.some(function (q) { return rectHits(box, q, 0.6); });
        if (open) { out.rooms.push({ open: true, l0: l0, l1: l1, d0: Math.min(dA, dE), d1: Math.max(dA, dE) }); continue; }
        // the corridor wall with this suite's double door
        wallsL.push([dA, l0, l1, [{ c: lm, w: 1.8, leaf: blk, hinge: -side }]]);
        // the rooms: A (on the corridor), B (behind it, through A)
        const i0 = 0.12;
        const dAin = dA + blk * i0, dMa = dM - blk * i0, dMb = dM + blk * i0, dEin = dE - blk * 0.05;
        // the hearing floor's front: a hearing room next to the rotunda on each
        // side, a committee's own suite beside it, a reading room at the end
        // (it was the same hearing room six times in a row)
        if (one && ci !== 1) {
          out.rooms.push({ type: ci === 0 ? "hearing" : "library", rect: F.rect(Math.min(dAin, dEin), Math.max(dAin, dEin), l0 + i0, l1 - i0), door: F.door(dA, lm, blk) });
        } else {
          wallsL.push([dM, l0, l1, [{ c: lm + side * (cw / 2 - 1.4), w: 1.2, leaf: blk, hinge: side }]]);
          out.rooms.push({ type: "reception", rect: F.rect(Math.min(dAin, dMa), Math.max(dAin, dMa), l0 + i0, l1 - i0), door: F.door(dA, lm, blk) });
          out.rooms.push({ type: "office", rect: F.rect(Math.min(dMb, dEin), Math.max(dMb, dEin), l0 + i0, l1 - i0), door: F.door(dM, lm + side * (cw / 2 - 1.4), blk) });
        }
      }
      // the column walls (the centre band's side, and between the suites)
      for (let ci = 0; ci < 3; ci++) {
        const lw = lC + side * (CX + ci * cw);
        const lo = Math.min(dA, dE), hi = Math.max(dA, dE);
        wallsD.push([lw, lo, hi, []]);
      }
    }
    for (const w of wallsL) F.wallL(w[0], w[1], w[2], w[3]);
    for (const w of wallsD) {
      // a column wall between two OPEN columns is nobody's wall
      const lw = w[0];
      const openL = out.rooms.some(function (q) { return q.open && Math.abs(q.l1 - lw) < 0.01 && q.d0 <= w[1] + 0.01 && q.d1 >= w[2] - 0.01; });
      const openR = out.rooms.some(function (q) { return q.open && Math.abs(q.l0 - lw) < 0.01 && q.d0 <= w[1] + 0.01 && q.d1 >= w[2] - 0.01; });
      if (openL && openR) continue;
      F.wallD(lw, w[1], w[2], w[3]);
    }
    return out;
  }
  // dress every room the plan produced
  function* capitolDress(h, P, anchors, k) {
    for (const q of P.rooms) {
      if (q.open) continue;
      yield;
      if (q.type === "hearing") roomHearing(h, q.rect, q.door, anchors, {});
      else if (q.type === "library") roomLibrary(h, q.rect, q.door, anchors);
      else if (q.type === "reception") roomReception(h, q.rect, q.door, anchors, {});
      else if (q.type === "office") roomOffice(h, q.rect, q.door, anchors, { carpet: k === 2 ? CV.green : CV.blue });
    }
    // the corridor: marble, a runner, lights down its length; the open stair
    // halls marble too
    const F = P.F;
    for (const q of P.rooms) if (q.open) F.floor(q.d0 + 0.05, q.d1 - 0.05, q.l0 + 0.05, q.l1 - 0.05, CV.marble);
    for (const side of [-1, 1]) {
      const l0 = P.lC + side * P.CX, l1 = P.lC + side * (P.F.half + 0.4);
      F.floor(P.dC - P.CW + 0.1, P.dC + P.CW - 0.1, Math.min(l0, l1), Math.max(l0, l1), CV.marble);
      F.rug(P.dC - 0.9, P.dC + 0.9, Math.min(l0, l1) + 0.6, Math.max(l0, l1) - 1.0, CV.red, CV.gold, 0.12);
      // portraits between the suites' doors, where the wall behind them is a partition
      for (const q of [-1, 1]) for (let ci = 1; ci < 3; ci++) { const l = P.lC + side * (P.CX + ci * (P.F.half + 0.4 - P.CX) / 3); if (!P.rooms.some(function (w) { return w.open && (q < 0 ? w.d1 < P.dC : w.d0 > P.dC) && l > w.l0 - 0.1 && l < w.l1 + 0.1; })) F.art(P.dC + q * (P.CW - 0.1), l, -q, 1.5, 1.9, 2.3, ci === 1 ? 0x3a4450 : 0x4a3a30); }
      for (let t = 4; t < Math.abs(l1 - l0) - 2; t += 7) F.light(P.dC, P.lC + side * (P.CX + t), F.ceil - 0.05, 0.05, 1.0, 1.0, CV.day, 0.65);
    }
  }
  // the well's edge, on an upper floor: a balustrade you lean on, never step through
  function wellRail(F, dC, lC, W) {
    const bal = [];
    const run = function (lat, at, a0, a1) {
      const len = Math.abs(a1 - a0), mid = (a0 + a1) / 2;
      if (lat) {
        F.box(mid, at, 0, 0.16, 0.34, len, CV.marbleD, { wear: W_STONE });
        F.box(mid, at, 0.86, 0.14, 0.42, len + 0.1, CV.marble, { wear: W_MARBLE });
        F.wear(mid, at > lC ? lC + W : lC - W, -0.24, 0.25, 0.03, len, W_MARBLE);                        // (the slab's own edge, seen from below)
        F.solidRect(Math.min(a0, a1), Math.max(a0, a1), at - 0.2, at + 0.2, 0, 1.0);
      } else {
        F.box(at, mid, 0, 0.16, len, 0.34, CV.marbleD, { wear: W_STONE });
        F.box(at, mid, 0.86, 0.14, len + 0.1, 0.42, CV.marble, { wear: W_MARBLE });
        F.wear(at > dC ? dC + W : dC - W, mid, -0.24, 0.25, len, 0.03, W_MARBLE);
        F.solidRect(at - 0.2, at + 0.2, Math.min(a0, a1), Math.max(a0, a1), 0, 1.0);
      }
      const n = Math.max(1, Math.floor(len / 0.3));
      for (let i = 0; i < n; i++) {
        const t = Math.min(a0, a1) + (i + 0.5) * len / n;
        const p = lat ? F.p(t, at) : F.p(at, t);
        bal.push({ x: p.x, y: F.y + 0.16, z: p.z });
      }
    };
    const e = W + 0.2;
    run(false, dC - e, lC - e, lC + e);
    run(false, dC + e, lC - e, lC + e);
    run(true, lC - e, dC - e + 0.2, dC + e - 0.2);
    run(true, lC + e, dC - e + 0.2, dC + e - 0.2);
    if (bal.length && window.THREE && F.h.b.group) {
      const T = window.THREE;
      const g = new T.LatheGeometry([[0, 0], [0.085, 0], [0.085, 0.05], [0.06, 0.09], [0.1, 0.26], [0.05, 0.46],
        [0.045, 0.52], [0.075, 0.56], [0.075, 0.64], [0, 0.64]].map(function (q) { return new T.Vector2(q[0], q[1]); }), 10);
      const im = new T.InstancedMesh(g, cvMat(CV.marble), bal.length);
      const o = new T.Object3D();
      for (let i = 0; i < bal.length; i++) {
        o.position.set(bal[i].x, bal[i].y, bal[i].z); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.name = "civic-well-balusters";
      F.h.b.group.add(im);
    }
    CIVIC.galleries++;
  }

  /* THE CAPITOL'S GRAND STAIR — from the rotunda floor to the gallery floor,
     in the core's own stair hall (the open column behind the corridor), along
     its inner wall: two marble flights of ~0.165 m risers on 0.42 m goings
     with a half landing, rising toward the back so you step off upstairs
     beside the core's landing. Built from the shared kit only: two
     CBZ.stairs.flight with `steps` (the walk surface IS the treads drawn
     here), CBZ.cityCarveShaft opening slab 1 over it (and reserving it, so
     lbox clips anything a program draws in that band), a solid stepped mass
     with a collider per tread, and a balustrade on the open side whose rail
     is solid. The guard round the opening upstairs is the gallery floor's
     (capitolfloor reads plan.stair). */
  function capitolStair(h, F, P) {
    const b = h.b, tops = b.floorTops, plan = b._civicPlan;
    if (!plan || !CBZ.stairs || !CBZ.stairs.flight || !CBZ.cityCarveShaft || !Array.isArray(tops) || tops.length < 3) return null;
    const col = P.rooms.find(function (q) { return q.open && q.d0 > P.dC; });
    if (!col) return null;
    const inner = Math.abs(col.l0 - P.lC) < Math.abs(col.l1 - P.lC) ? col.l0 : col.l1;
    const sg = inner === col.l0 ? 1 : -1;                 // from the inner wall toward the core
    const W = 3.0, la = inner + sg * 0.1, lb = la + sg * W, lc = (la + lb) / 2;
    const lo = Math.min(la, lb), hi = Math.max(la, lb);
    const y0 = tops[0], y1 = tops[1];
    const nTot = Math.max(8, Math.round((y1 - y0) / 0.165)), n1 = Math.ceil(nTot / 2), n2 = nTot - n1;
    const rise = (y1 - y0) / nTot, go = 0.42, LAND = 1.8, RH = 0.95;
    const dBot = P.dC + P.CW + 1.4, dL0 = dBot + n1 * go, dL1 = dL0 + LAND, dTop = dL1 + n2 * go;
    const yL = y0 + n1 * rise;
    if (dTop > P.dK - 2.4) return null;
    const foot = F.rect(dBot - 0.4, dTop + 1.2, lo - 0.1, hi + 0.6);
    if (cvCore(h).some(function (q) { return rectHits(foot, q, 0.1); })) return null;
    // 1. the opening in slab 1
    const hole = F.rect(dBot - 0.1, dTop, lo - 0.1, hi + (sg > 0 ? 0.25 : 0.1));
    const hole2 = F.rect(dBot - 0.1, dTop, lo - (sg < 0 ? 0.25 : 0.1), hi + 0.1);
    const Hh = sg > 0 ? hole : hole2;
    CBZ.cityCarveShaft(b, h.ox + (Hh.x0 + Hh.x1) / 2, h.oz + (Hh.z0 + Hh.z1) / 2, (Hh.x1 - Hh.x0) / 2, (Hh.z1 - Hh.z0) / 2, { levels: [1], reserve: true });
    // 2. the walk surface
    const W3 = function (d, l, y) { const p = F.p(d, l); return { x: h.ox + p.x, y: y, z: h.oz + p.z }; };
    const fl = [];
    fl.push(CBZ.stairs.flight({ bottom: W3(dBot, lc, y0), top: W3(dL0, lc, yL), width: W, overlap: 0.3, steps: n1, owner: b, plats: b.platforms || undefined, cols: b.colliders || undefined, kind: "stair" }));
    fl.push(CBZ.stairs.flight({ bottom: W3(dL1, lc, yL), top: W3(dTop, lc, y1), width: W, overlap: 0.3, steps: n2, owner: b, plats: b.platforms || undefined, cols: b.colliders || undefined, kind: "stair" }));
    F.walkRect(dL0 - 0.02, dL1 + 0.02, lo, hi, yL - F.y);
    // 3. the stair you see: a stepped marble mass, a nosing, a red runner
    const MARBLE = 0xe4e0d6, NOSE = 0xf1eee6;
    const treads = [];
    const mass = function (dStart, base, n) {
      for (let i = 1; i <= n; i++) {
        const top = base + i * rise - F.y, dc = dStart + (i - 0.5) * go, dFront = dStart + (i - 1) * go;
        F.box(dc, lc, 0, top, W, go + 0.004, MARBLE, { stair: true, cast: i === n });
        F.wear(dc, lc, top - rise, rise, W - 0.01, go + 0.004, W_MARBLE, "top front");
        F.box(dFront + 0.025, lc, top - 0.026, 0.03, W + 0.04, 0.07, NOSE, { stair: true });      // (8 mm before the riser, 4 mm over the tread)
        F.box(dc, lc, top, 0.012, 1.9, go - 0.02, CV.red, { stair: true });
        F.box(dFront + 0.07, lc, top + 0.012, 0.012, 1.98, 0.012, CV.gold, { stair: true });
        F.solidRect(dc - go / 2, dc + go / 2, lo, hi, -0.05, top);
        const p = F.p(dc, lc);
        treads.push({ x: h.ox + p.x, z: h.oz + p.z, top: base + i * rise, w: W, go: go });
      }
    };
    mass(dBot, y0, n1);
    F.box((dL0 + dL1) / 2, lc, 0, yL - F.y, W, LAND + 0.004, MARBLE, { stair: true });
    F.wear((dL0 + dL1) / 2, lc, yL - F.y - 0.02, 0.02, W - 0.01, LAND, W_MARBLE, "top");
    F.box((dL0 + dL1) / 2, lc, yL - F.y, 0.012, 1.9, LAND - 0.1, CV.red, { stair: true });
    F.solidRect(dL0, dL1, lo, hi, -0.05, yL - F.y);
    mass(dL1, yL, n2);
    // the open side's closed string, stepped with the flights
    const sO = lb + sg * 0.03;
    F.box((dBot + dL1) / 2, sO, 0, yL - F.y, 0.06, dL1 - dBot, 0xd8d2c4, { stair: true, wear: W_MARBLE });
    F.box((dL1 + dTop) / 2, sO, 0, y1 - F.y, 0.06, dTop - dL1, 0xd8d2c4, { stair: true, wear: W_MARBLE });
    // 4. THE BALUSTRADE on the open side: two balusters a tread, a sloped
    //    brass rail per flight, a level one over the landing, four newels; solid
    const railL = lb - sg * 0.08;
    const T = window.THREE;
    const slopeRail = function (dStart, base, n, l, hgt) {
      if (!T || !b.group) return;
      const len = Math.hypot(n * go, n * rise);
      const g = new T.BoxGeometry(0.09, 0.07, len);
      g.rotateX(-Math.atan2(n * rise, n * go));
      g.rotateY(Math.atan2(F.A.nx, F.A.nz));
      const mid = F.p(dStart + n * go / 2, l);
      g.translate(mid.x, base + (n * rise) / 2 + rise / 2 + hgt, mid.z);
      const m = new T.Mesh(g, cvMat(CV.gold));
      m.castShadow = false; m.matrixAutoUpdate = false; m.updateMatrix();
      b.group.add(m);
    };
    const railRun = function (dStart, base, n) {
      for (let i = 0; i < n; i++) {
        const t = base + (i + 1) * rise - F.y;
        for (const f of [0.28, 0.72]) F.box(dStart + (i + f) * go, railL, t, RH - 0.05, 0.045, 0.045, MARBLE, { stair: true });
      }
      slopeRail(dStart, base, n, railL, RH);
      slopeRail(dStart, base, n, la + sg * 0.07, 0.9);                     // the wall rail
      const segs = Math.ceil(n * go / 0.5);
      for (let k = 0; k < segs; k++) {
        const da = dStart + k * n * go / segs, db = dStart + (k + 1) * n * go / segs;
        const lo2 = base + Math.floor(k * n / segs) * rise - F.y, hi2 = base + Math.ceil((k + 1) * n / segs) * rise - F.y;
        F.solidRect(da, db, Math.min(railL - 0.07, railL + 0.07), Math.max(railL - 0.07, railL + 0.07), lo2 + 0.1, hi2 + RH + 0.05);
      }
    };
    railRun(dBot, y0, n1);
    railRun(dL1, yL, n2);
    for (let d = dL0 + 0.25; d < dL1 - 0.1; d += 0.3) F.box(d, railL, yL - F.y, RH - 0.05, 0.045, 0.045, MARBLE, { stair: true });
    F.box((dL0 + dL1) / 2, railL, yL - F.y + RH, 0.07, 0.09, LAND, CV.gold, { stair: true });
    F.solidRect(dL0, dL1, railL - 0.07, railL + 0.07, yL - F.y + 0.1, yL - F.y + RH + 0.05);
    for (const e of [[dBot - 0.18, y0], [dL0, yL], [dL1, yL], [dTop + 0.2, y1]]) {
      F.box(e[0], railL, e[1] - F.y, 1.2, 0.3, 0.3, MARBLE, { stair: true, wear: W_STONE });
      F.box(e[0], railL, e[1] - F.y + 1.2, 0.1, 0.36, 0.36, NOSE, { stair: true });
      F.box(e[0], railL, e[1] - F.y + 1.3, 0.12, 0.16, 0.16, CV.gold, { stair: true });
    }
    F.solidRect(dBot - 0.33, dBot - 0.03, railL - 0.15, railL + 0.15, -0.05, 1.3);
    // 5. light over the well: a lantern from the slab above the landing
    {
      const top2 = tops[2] - 0.2 - F.y, ly = Math.max(yL - F.y + 2.6, top2 - 1.1);
      F.box((dL0 + dL1) / 2, lc, ly, top2 - ly, 0.04, 0.04, CV.gold, { stair: true });
      const p = F.p((dL0 + dL1) / 2, lc);
      cvGlow(0xfff0c8, 0.9, 0.6, 0.5, 0.6, p.x, F.y + ly - 0.25, p.z);
    }
    const rec = { d0: dBot - 0.1, d1: dTop, lo: Math.min(Hh === hole ? lo - 0.1 : lo - 0.25, hi), hi: Hh === hole ? hi + 0.25 : hi + 0.1,
      open: lb, sg: sg, treads: treads, links: fl.map(function (f) { return f && f.link ? f.link.id : null; }) };
    plan.stair = rec;                  // the plan object is shared by the shell and its lot copy
    return rec;
  }
  // upstairs: the guard round the grand stair's opening (the side toward the
  // stair hall and the end over the stair's foot; the far end is the arrival)
  function capitolStairGuard(F, S) {
    if (!S) return;
    const lOpen = S.sg > 0 ? S.hi : S.lo;
    const run = function (lat, at, a0, a1) {
      const len = Math.abs(a1 - a0), mid = (a0 + a1) / 2;
      if (lat) {
        F.box(mid, at, 0, 0.95, 0.2, len, CV.marbleD, { wear: W_STONE });
        F.box(mid, at, 0.95, 0.08, 0.3, len + 0.06, CV.marble, { wear: W_MARBLE });
        F.solidRect(Math.min(a0, a1), Math.max(a0, a1), at - 0.12, at + 0.12, 0, 1.03);
      } else {
        F.box(at, mid, 0, 0.95, len, 0.2, CV.marbleD, { wear: W_STONE });
        F.box(at, mid, 0.95, 0.08, len + 0.06, 0.3, CV.marble, { wear: W_MARBLE });
        F.solidRect(at - 0.12, at + 0.12, Math.min(a0, a1), Math.max(a0, a1), 0, 1.03);
      }
    };
    run(true, lOpen + S.sg * 0.12, S.d0, S.d1 - 1.2);
    run(false, S.d0 - 0.12, S.lo, S.hi);
  }
  // THE ROTUNDA — the Capitol's ground floor
  function* progRotunda(r, h, opts) {
    cvFitStart(r, h);
    const b = h.b, plan = b._civicPlan || {};
    const RO = plan.rotunda || { x: 0, z: 0, r: 11.2, well: 7.4, band: 12.5 };
    const nF = Array.isArray(b.floorTops) ? b.floorTops.length - 1 : (b.storeys | 0);
    // 1. THE WELL: every slab over the rotunda, and the roof under the dome
    //    when there is a dome to look up into
    let well = null;
    if (CBZ.cityCarveShaft && nF >= 2) {
      const lv = [];
      for (let L = 1; L <= nF; L++) lv.push(L);
      CBZ.cityCarveShaft(b, h.ox + RO.x, h.oz + RO.z, RO.well, RO.well, { levels: lv, roof: !!plan.dome, reserve: true });
      well = (b.shaftRects || []).find(function (q) { return Math.abs(q.x0 - (RO.x - RO.well)) < 1e-3 && Math.abs(q.z0 - (RO.z - RO.well)) < 1e-3; }) || null;
      b._civicWell = well;
      CIVIC.carved++;
    }
    yield;
    shell(h, r, false, 0);
    const anchors = [];
    const P = capitolPlan(r, h, 0);
    const F = P.F, dC = P.dC, lC = P.lC, RR = RO.r;
    yield;
    // 2. THE ROTUNDA: a compass floor in coloured marbles, sixteen columns in a
    //    ring, the ring beam they carry flush under the gallery slab
    const cc = F.p(dC, lC), ceil = F.ceil;
    F.floor(dC - P.CX + 0.1, dC + P.CX - 0.1, lC - P.CX + 0.1, lC + P.CX - 0.1, CV.marble);
    const ring = function (r0, r1, t, y0, y1, m) { CV_FIT.rings.push({ x: cc.x, z: cc.z, r0: r0, r1: r1, y0: y0, y1: y1, m: m || "marble", t: t }); };
    ring(RR - 1.2, RR - 0.6, 0x5f6e62); ring(5.8, 6.2, 0x8d8270); ring(3.75, 4.0, 0x7d3f38);
    CV_FIT.stars.push({ x: cc.x, z: cc.z, half: 2.4 });
    ring(RR - 0.6, RR + 0.6, 0xe6dfd0, r.y + ceil - 0.62, r.y + ceil, "stone");
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2;
      const x = cc.x + Math.cos(a) * RR, z = cc.z + Math.sin(a) * RR;
      CV_FIT.columns.push({ x: x, z: z, y: r.y, h: ceil - 0.62, r: 0.36 });
      cvSolid(h, x - 0.72, x + 0.72, z - 0.72, z + 0.72, r.y, r.y + 3.0);   // the plinth, turned: its corners too
    }
    yield;
    // four bronze torcheres on the diagonals; a rope on four posts round the star
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2;
      const px = cc.x + Math.cos(a) * (RR - 1.8), pz = cc.z + Math.sin(a) * (RR - 1.8);
      if (!cvFree(h, r, px, pz, 0.3, well)) continue;
      yield;
      const G = gov(), fp = F.inv(px, pz);
      if (G) G.torchere(civKit(), F, fp.d, fp.l);
    }
    yield;
    // brass posts and a velvet rope round the star
    { const G = gov(); if (G) G.ropeSquare(civKit(), F, dC, lC, 3.4); }
    F.anchor(anchors, dC - P.CX + 0.9, lC + 3.0, F.faceIn, "guard", "foldarms");
    F.anchor(anchors, dC + P.CX - 0.9, lC - 3.0, F.faceIn, "guard", "foldarms");
    yield;
    // 3. THE ENTRANCE HALL on the axis: marble, the runner from the door to
    //    the rotunda, the screening line, portraits on its walls, benches
    const hd1 = dC - P.CX;
    F.floor(0, hd1, lC - P.CX + 0.1, lC + P.CX - 0.1, CV.marble);
    F.rug(0.5, hd1 + 0.4, lC - 1.3, lC + 1.3, CV.red, CV.gold, 0.18);
    const sd = Math.min(7.0, hd1 * 0.5);
    // two walk-through detectors, an X-ray belt and its tables, a glazed rail
    // from wall to wall (gov_rooms.js; it was four posts and a table in a hall
    // 25 m wide that anybody walked round), and the officers who work it
    yield;
    { const G = gov(); if (G) G.screening(civKit(), F, sd, lC, P.CX, anchors); }
    for (const s of [-1, 1]) {
      for (let d = 3.0; d < hd1 - 1.0; d += 4.5) F.art(d, lC + s * (P.CX - 0.1), -s, 1.8, 2.2, 2.6, s < 0 ? 0x3a4450 : 0x4a3a30, true);
      F.piece("bench", hd1 - 2.2, lC + s * (P.CX - 1.0), F.faceL(-s), { len: 2.4, tone: CV_LEATHER, solid: true });
    }
    F.chandelier(hd1 * 0.5, lC, 1.8);
    yield;
    // 4. THE STATUARY HALL behind the rotunda (open to it, as in the real one)
    roomStatuary(h, F.rect(dC + P.CX, P.dK - 0.05, lC - P.CX + 0.12, lC + P.CX - 0.12), F.door(dC + P.CX, lC, 1), anchors);
    yield;
    // 5. the grand stair to the gallery floor, in the core's stair hall
    try { capitolStair(h, F, P); } catch (e) { if (window.console) console.error("[civic] grand stair", e); }
    yield;
    // 6. the corridor and the suites
    yield* capitolDress(h, P, anchors, 0);
    yield;
    return cvOut(anchors);
  }

  // THE CAPITOL'S UPPER FLOORS (1: hearings; 2: the members and the principal)
  function* progCapitolFloor(r, h, opts) {
    cvFitStart(r, h);
    const b = h.b, plan = b._civicPlan || {};
    shell(h, r, false, 0);
    const anchors = [];
    const nF = Array.isArray(b.floorTops) ? b.floorTops.length - 1 : (b.storeys | 0);
    const k = Math.max(1, Math.round((r.y - (b.floorTops ? b.floorTops[0] : 0.14)) / Math.max(1, h.fh)));
    const top = k >= nF - 1;
    if (k > 1) CV_FIT.sees = [k - 2];            // (down the well)
    const P = capitolPlan(r, h, top ? 2 : 1);
    const F = P.F, dC = P.dC, lC = P.lC, RO = P.RO, RR = RO.r, W = RO.well;
    if (k === 1 && plan.stair) capitolStairGuard(F, plan.stair);
    // THE GALLERY round the well: marble, the balustrade, lights on the rim
    F.floor(dC - P.CX + 0.1, dC + P.CX - 0.1, lC - P.CX + 0.1, lC + P.CX - 0.1, CV.marble);
    wellRail(F, dC, lC, W);
    for (const s of [-1, 1]) for (const q of [-1, 1]) F.light(dC + q * (W + 2.0), lC + s * (W + 2.0), F.ceil - 0.05, 0.05, 0.9, 0.9, CV.day, 0.6);
    yield;
    // the halls on the axis become rooms upstairs: walls on the gallery side
    const dFr = dC - P.CX, dBk = dC + P.CX;
    F.wallL(dFr, lC - P.CX, lC + P.CX, [{ c: lC, w: 2.2, leaf: -1, hinge: 1 }]);
    F.wallL(dBk, lC - P.CX, lC + P.CX, [{ c: lC, w: 2.2, leaf: 1, hinge: -1 }]);
    yield;
    const front = F.rect(P.dF + 0.05, dFr - 0.12, lC - P.CX + 0.12, lC + P.CX - 0.12);
    const back = F.rect(dBk + 0.12, P.dK - 0.05, lC - P.CX + 0.12, lC + P.CX - 0.12);
    if (!top) {
      roomHearing(h, front, F.door(dFr, lC, -1), anchors, { carpet: CV.blue, dais: CV.red });
      yield;
    roomLibrary(h, back, F.door(dBk, lC, 1), anchors);
    } else {
      roomLibrary(h, front, F.door(dFr, lC, -1), anchors);
      yield;
    roomLeader(h, back, F.door(dBk, lC, 1), anchors, { rug: CV.blue });
    }
    yield* capitolDress(h, P, anchors, top ? 2 : 1);
    yield;
    return cvOut(anchors);
  }

  /* ---- THE CHAMBERS ------------------------------------------------------- */
  // the wing's plan, from its front door: lobby band, side corridors, the
  // chamber between them, the rostrum at the back, the void over the house
  function chamberPlan(r, h) {
    const b = h.b;
    const F = cvFrame(r, h, b.localDoor);
    const E = 0.4, dF = -E, dK = F.dep + E, lMax = F.half + E;
    const SC = Math.min(4.8, lMax * 0.24);             // side corridor width
    const lW = lMax - SC;                              // the chamber's side walls
    const dL = Math.min(8.0, F.dep * 0.21);            // the lobby's depth
    const dCh0 = dL;                                   // chamber front wall
    const zc = dK - 3.2;                               // the rostrum's centre, in d
    const vd0 = dCh0 + Math.max(4.5, (dK - dCh0) * 0.3);   // the void's front edge
    const vl = lW - 4.0;                               // the void's side edges (side galleries outside)
    // the house floor's own front wall on the ground floor: the members' lobby
    // and cloakrooms stand between it and the public lobby, under the front
    // gallery, and the hemicycle fills the floor beyond it to the bar
    const dCh1 = Math.max(dCh0 + 6.0, vd0 - 0.35);
    const CR = Math.min(lW - 2.6, zc - dCh1 - 3.6);    // radius of the top tier
    return { F: F, dF: dF, dK: dK, lMax: lMax, SC: SC, lW: lW, dL: dL, dCh0: dCh0, dCh1: dCh1, CR: CR, dRc: zc, vd0: vd0, vl: vl };
  }
  function* progChamber(r, h, opts) {
    cvFitStart(r, h);
    const b = h.b, plan = b._civicPlan || {};
    const house = plan.house || "senate";
    const P = chamberPlan(r, h);
    const F = P.F;
    yield;
    // 1. the void: the slab over the house floor, the rostrum and the tiers
    if (CBZ.cityCarveShaft && Array.isArray(b.floorTops) && b.floorTops.length >= 3) {
      const q = F.rect(P.vd0, P.dK, -P.vl, P.vl);
      CBZ.cityCarveShaft(b, h.ox + (q.x0 + q.x1) / 2, h.oz + (q.z0 + q.z1) / 2, (q.x1 - q.x0) / 2, (q.z1 - q.z0) / 2, { levels: [1], reserve: true });
      b._civicVoid = q;
      CIVIC.carved++;
    }
    shell(h, r, false, 0);
    const anchors = [];
    const HT = CV_HOUSE[house] || CV_HOUSE.senate;
    const carpet = house === "senate" ? CV.red : CV.green;
    yield;
    // 2. walls: the public lobby's wall (the great door on the axis, a door
    //    to each side corridor); the members' lobby behind it with a
    //    cloakroom either side; the house floor's own wall under the front
    //    gallery (the great door again, a members' door from each cloakroom);
    //    the chamber's side walls with a door to each corridor
    const G = gov(), VH = Math.min(4.6, P.lW * 0.3), dMid = (P.dCh0 + P.dCh1) / 2;
    F.wallL(P.dCh0, -P.lMax, P.lMax, [
      { c: -(P.lW + P.SC / 2), w: 2.2, leaf: 1, hinge: 1 }, { c: P.lW + P.SC / 2, w: 2.2, leaf: 1, hinge: -1 },
      { c: 0, w: 2.4, leaf: 1, hinge: 1 }]);
    F.wallL(P.dCh1, -P.lW, P.lW, [{ c: 0, w: 2.4, leaf: 1, hinge: 1 },
      { c: -(VH + P.lW) / 2, w: 1.8, leaf: 1, hinge: 1 }, { c: (VH + P.lW) / 2, w: 1.8, leaf: 1, hinge: -1 }]);
    for (const s of [-1, 1]) {
      F.wallD(s * VH, P.dCh0, P.dCh1, [{ c: dMid, w: 1.6, leaf: s, hinge: 1 }]);
      F.wallD(s * P.lW, P.dCh0, P.dK, [{ c: P.dRc - 8.0, w: 1.8, leaf: -s, hinge: 1 }, { c: P.dCh0 + 3.2, w: 1.8, leaf: -s, hinge: -1 }],
        { hex: CV.plaster });
    }
    yield;
    // 3. the public lobby: marble, a runner to the great door, benches, portraits
    F.floor(0, P.dCh0 - 0.1, -P.lMax + 0.05, P.lMax - 0.05, CV.marble);
    F.rug(0.4, P.dCh0 - 0.5, -1.2, 1.2, carpet, CV.gold, 0.15);
    for (const s of [-1, 1]) {
      F.piece("bench", P.dCh0 - 0.8, s * 11.5, F.faceIn, { len: 2.6, tone: HT, solid: true });
      F.piece("bench", P.dCh0 - 0.8, s * 5.5, F.faceIn, { len: 2.6, tone: HT, solid: true });
      F.art(P.dCh0 - 0.1, s * 8.5, -1, 1.6, 1.8, 2.5, s < 0 ? 0x3a4450 : 0x4a3a30);
      F.art(P.dCh0 * 0.5, s * P.lMax, -s, 1.8, 1.4, 2.3, 0x44403a, true);
      F.anchor(anchors, P.dCh0 - 0.7, s * 2.1, F.faceIn, "guard", "foldarms");
    }
    F.chandelier(P.dCh0 * 0.5, -8, 1.3);
    F.chandelier(P.dCh0 * 0.5, 8, 1.3);
    // side corridors: marble, lights
    for (const s of [-1, 1]) {
      const l0 = s * P.lW, l1 = s * P.lMax;
      F.floor(P.dCh0 + 0.1, P.dK, Math.min(l0, l1) + 0.1, Math.max(l0, l1) - 0.05, CV.marble);
      for (let d = P.dCh0 + 3; d < P.dK - 2; d += 6) F.light(d, s * (P.lW + P.SC / 2), F.ceil - 0.05, 0.05, 0.8, 0.8, CV.day, 0.6);
    }
    yield;
    // 3b. the members' lobby and the two cloakrooms (gov_rooms.js)
    if (G) {
      const K = civKit();
      G.roomHall(K, h, F.rect(P.dCh0 + 0.12, P.dCh1 - 0.12, -VH + 0.12, VH - 0.12), F.door(P.dCh0, 0, 1), anchors, {});
      for (const s of [-1, 1])
        G.roomCloak(K, h, F.rect(P.dCh0 + 0.12, P.dCh1 - 0.12, s > 0 ? VH + 0.12 : -P.lW + 0.12, s > 0 ? P.lW - 0.12 : -VH - 0.12),
          F.door(dMid, s * VH, s, true), anchors, { carpet: carpet, tone: HT });
    }
    for (const s of [-1, 1]) F.anchor(anchors, P.dCh1 - 0.8, s * 2.0, F.faceIn, "guard", "foldarms");
    yield;
    // 4. THE HOUSE FLOOR: carpet, the tiers and their desks, the rostrum (gov_rooms.js)
    F.floor(P.dCh1 + 0.1, P.dK, -P.lW + 0.1, P.lW - 0.1, carpet);
    CV_FIT.looks.push(Object.assign(F.rect(P.dCh1 + 0.12, P.dK - 0.05, -P.lW + 0.12, P.lW - 0.12), { k: house === "senate" ? "senate" : "assembly" }));
    if (G) G.chamberFloor(civKit(), h, F, P, house, HT, anchors);
    yield;
    // 5. the room's height: the wall behind the rostrum in one piece with its
    //    pilasters up to the ceiling of the void, a coffered ceiling, the laylight
    const H2 = (b.floorTops && b.floorTops[2] != null ? b.floorTops[2] : 2 * h.fh) - r.y - 0.2;
    F.box(P.dK - 0.03, 0, 0, H2, 2 * P.vl, 0.06, CV.cream);
    F.wear(P.dK - 0.03, 0, 1.1, H2 - 1.1, 2 * P.vl - 0.01, 0.06, ["plaster", house === "senate" ? 0xd8c6a2 : 0xc9cdb2], "front"); F.wear(P.dK - 0.03, 0, 0, 1.1, 2 * P.vl - 0.01, 0.06, W_PANEL, "front"); F.wear(P.dK - 0.08, 0, 1.08, 0.07, 2 * P.vl - 0.01, 0.05, W_DARK);
    cvBare(F, P);
    for (let l = -P.vl + 1.5; l <= P.vl - 1.4; l += (2 * P.vl - 3) / 6) if (Math.abs(l) > 4.4) F.box(P.dK - 0.13, l, 0, H2, 0.7, 0.14, CV.marble, { wear: W_MARBLE });
    F.box(P.dK - 0.16, 0, H2 - 0.7, 0.5, 2 * P.vl, 0.2, CV.marble, { wear: W_MARBLE });
    const cz0 = P.vd0 + 0.3, cz1 = P.dK - 0.3;
    for (let d = cz0; d <= cz1; d += (cz1 - cz0) / 5) F.box(d, 0, H2 - 0.3, 0.3, 2 * P.vl - 0.4, 0.3, CV.cream, { wear: ["plaster", 0xefe8d8] });
    for (let l = -P.vl + 0.2; l <= P.vl - 0.2; l += (2 * P.vl - 0.4) / 6) F.box((cz0 + cz1) / 2, l, H2 - 0.3, 0.3, 0.3, cz1 - cz0, CV.cream, { wear: ["plaster", 0xefe8d8] });
    F.light((cz0 + cz1) / 2, 0, H2 - 0.06, 0.05, P.vl * 1.0, (cz1 - cz0) * 0.5, CV.day, 0.75);
    for (const s of [-1, 1]) for (const d of [P.vd0 + 3, P.dK - 4]) F.chandelier(d, s * P.vl * 0.55, 1.6, H2);
    // the fascia on the galleries' edge, seen from the floor
    const ft = F.ceil;
    for (const s of [-1, 1]) F.box((P.vd0 + P.dK) / 2, s * (P.vl + 0.15), ft - 0.55, 0.55, 0.3, P.dK - P.vd0, CV.panel, { wear: W_PANEL });
    F.box(P.vd0 - 0.15, 0, ft - 0.55, 0.55, 2 * P.vl + 0.6, 0.3, CV.panel, { wear: W_PANEL });
    return cvOut(anchors);
  }
  // the shell's wall behind the rostrum is finished once, over both storeys: neither storey lines it again behind that
  function cvBare(F, P) { CV_FIT.looks.push(Object.assign(F.rect(P.dK - 0.5, P.dK - 0.05, -P.vl, P.vl), { k: null })); }
  // a carpet of one of CV's colours, as joinery wears it
  const CV_PILE = new Map([[CV.red, 0x94403e], [CV.blue, 0x4d6596], [CV.green, 0x4a7558]]);
  function cvCarpet(hex) { return ["carpet", CV_PILE.get(hex) || hex]; }
  // a box geometry turned so its local +x runs along (tx,tz), placed at (x,y,z)
  function orient(g, x, y, z, tx, tz) {
    const yaw = Math.atan2(-tz, tx);
    g.rotateY(yaw);
    g.translate(x, y, z);
    return g;
  }
  function mergeCivic(list) {
    if (CBZ.joinGeos) return CBZ.joinGeos(list);
    const T = window.THREE, pos = [], nor = [], uv = [];
    for (let k = 0; k < list.length; k++) {
      let g = list[k];
      if (g.index) g = g.toNonIndexed();
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(n.getX(i), n.getY(i), n.getZ(i));
        uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      }
    }
    const out = new T.BufferGeometry();
    out.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
    out.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    return out;
  }
  // THE GALLERY FLOOR over a chamber
  function* progChamberGallery(r, h, opts) {
    cvFitStart(r, h);
    const b = h.b, plan = b._civicPlan || {};
    const house = plan.house || "senate";
    const HT = CV_HOUSE[house] || CV_HOUSE.senate;
    shell(h, r, false, 0);
    const anchors = [];
    const P = chamberPlan(r, h);
    const F = P.F;
    yield;
    // walls: the rooms' wall across the front band, the galleries' wall with
    // its two doors, the side galleries' walls
    F.wallL(P.dCh0 - 2.0, -P.lMax, P.lMax, [{ c: -12.0, w: 1.8, leaf: -1, hinge: 1 }, { c: 0, w: 2.0, leaf: -1, hinge: 1 }, { c: 12.0, w: 1.8, leaf: -1, hinge: -1 }]);
    for (const s of [-1, 1]) F.wallD(s * 6.0, P.dF, P.dCh0 - 2.0, []);
    F.wallL(P.dCh0, -P.lW, P.lW, [{ c: -6.0, w: 2.0, leaf: 1, hinge: 1 }, { c: 6.0, w: 2.0, leaf: 1, hinge: -1 }]);
    for (const s of [-1, 1]) F.wallD(s * P.lW, P.dCh0, P.dK, [{ c: P.vd0 + 4.0, w: 1.8, leaf: -s, hinge: 1 }]);
    // the front rooms: two committee rooms and a members' reading room
    yield;
    roomHearing(h, F.rect(P.dF + 0.05, P.dCh0 - 2.12, -P.lMax + 0.05, -6.12), F.door(P.dCh0 - 2.0, -12.0, -1), anchors, { carpet: house === "senate" ? CV.red : CV.green, tone: HT });
    yield;
    roomHearing(h, F.rect(P.dF + 0.05, P.dCh0 - 2.12, 6.12, P.lMax - 0.05), F.door(P.dCh0 - 2.0, 12.0, -1), anchors, { carpet: CV.blue, tone: HT });
    yield;
    roomLibrary(h, F.rect(P.dF + 0.05, P.dCh0 - 2.12, -5.88, 5.88), F.door(P.dCh0 - 2.0, 0, -1), anchors);
    yield;
    // the cross corridor and the side corridors
    F.floor(P.dCh0 - 1.9, P.dCh0 - 0.1, -P.lMax + 0.05, P.lMax - 0.05, CV.marble);
    for (const s of [-1, 1]) {
      F.floor(P.dCh0 + 0.1, P.dK, Math.min(s * P.lW, s * P.lMax) + 0.1, Math.max(s * P.lW, s * P.lMax) - 0.05, CV.marble);
      for (let d = P.dCh0 + 3; d < P.dK - 2; d += 6) F.light(d, s * (P.lW + P.SC / 2), F.ceil - 0.05, 0.05, 0.8, 0.8, CV.day, 0.6);
    }
    for (let l = -P.lMax + 4; l < P.lMax - 3; l += 8) F.light(P.dCh0 - 1.0, l, F.ceil - 0.05, 0.05, 0.8, 0.8, CV.day, 0.6);
    yield;
    // THE GALLERIES: carpet, the balustrade on the void's edge, benches
    F.floor(P.dCh0 + 0.1, P.vd0, -P.lW + 0.1, P.lW - 0.1, CV.blue);
    CV_FIT.looks.push(Object.assign(F.rect(P.dCh0 + 0.12, P.dK - 0.05, -P.lW + 0.12, P.lW - 0.12), { k: house === "senate" ? "senate" : "assembly" }));
    cvBare(F, P);
    for (const s of [-1, 1]) F.floor(P.vd0, P.dK, Math.min(s * P.vl, s * P.lW) + 0.05, Math.max(s * P.vl, s * P.lW) - 0.1, CV.blue);
    const rail = function (lat, at, a0, a1) {
      const len = Math.abs(a1 - a0), mid = (a0 + a1) / 2;
      if (lat) {
        F.box(mid, at, 0, 0.95, 0.24, len, CV.panel, { wear: W_PANEL });
        F.box(mid, at, 0.95, 0.07, 0.34, len + 0.05, CV.gold);
        F.wear(mid, at - Math.sign(at) * 0.13, -0.24, 0.25, 0.06, len, W_DARK);                          // (the slab's own edge over the house floor)
        F.solidRect(Math.min(a0, a1), Math.max(a0, a1), at - 0.15, at + 0.15, 0, 1.02);
      } else {
        F.box(at, mid, 0, 0.95, len, 0.24, CV.panel, { wear: W_PANEL });
        F.box(at, mid, 0.95, 0.07, len + 0.05, 0.34, CV.gold);
        F.wear(at + 0.13, mid, -0.24, 0.25, len, 0.06, W_DARK);
        F.solidRect(at - 0.15, at + 0.15, Math.min(a0, a1), Math.max(a0, a1), 0, 1.02);
      }
    };
    rail(false, P.vd0 - 0.15, -P.vl - 0.3, P.vl + 0.3);
    for (const s of [-1, 1]) rail(true, s * (P.vl + 0.15), P.vd0, P.dK);
    CIVIC.galleries++;
    yield;
    // benches: rows facing the chamber in the front gallery, one row on each side
    for (let d = P.vd0 - 1.1, i = 0; d > P.dCh0 + 0.9 && i < 3; d -= 1.2, i++)
      for (let l = -P.vl + 1.8; l < P.vl - 1.2; l += 3.2) F.piece("bench", d, l, F.faceOut, { len: 2.8, tone: HT, solid: true });
    for (const s of [-1, 1]) for (let d = P.vd0 + 1.6; d < P.dK - 1.6; d += 3.2)
      F.piece("bench", d, s * (P.vl + 1.5), F.faceL(-s), { len: 2.8, tone: HT, solid: true });
    for (const s of [-1, 1]) F.anchor(anchors, P.dCh0 + 0.8, s * 6.0, F.faceOut, "guard", "foldarms");
    return cvOut(anchors);
  }

  /* ---- CITY HALL ---------------------------------------------------------
     A corridor across the back third, the council chamber across the front,
     rooms either side of it and behind the corridor (round the core). */
  function hallPlan(r, h) {
    const F = cvFrame(r, h, h.b.localDoor);
    const E = 0.4, dF = -E, dK = F.dep + E, lMax = F.half + E;
    const dCor0 = F.dep * 0.58, dCor1 = dCor0 + 2.6;
    return { F: F, dF: dF, dK: dK, lMax: lMax, dCor0: dCor0, dCor1: dCor1 };
  }
  // the back rooms off the corridor, in columns, leaving the core's column open
  function hallBack(h, P, anchors, type) {
    const F = P.F, core = cvCore(h);
    const n = Math.max(2, Math.round(2 * P.lMax / 8.5)), cw = 2 * P.lMax / n;
    const cols = [];
    for (let i = 0; i < n; i++) {
      const l0 = -P.lMax + i * cw, l1 = l0 + cw;
      const box = F.rect(P.dCor1, P.dK, l0, l1);
      cols.push({ l0: l0, l1: l1, open: core.some(function (q) { return rectHits(box, q, 0.6); }) });
    }
    for (let i = 0; i < n; i++) {
      const c = cols[i];
      if (c.open) continue;
      const lm = (c.l0 + c.l1) / 2;
      F.wallL(P.dCor1, c.l0, c.l1, [{ c: lm, w: 1.6, leaf: 1, hinge: 1 }]);
      if (i > 0) F.wallD(c.l0, P.dCor1, P.dK, []);
      if (i < n - 1 && !cols[i + 1].open) {} else if (i < n - 1) F.wallD(c.l1, P.dCor1, P.dK, []);
      const rect = F.rect(P.dCor1 + 0.12, P.dK - 0.05, c.l0 + (i > 0 ? 0.12 : 0.05), c.l1 - (i < n - 1 ? 0.12 : 0.05));
      if (type === "office") roomOffice(h, rect, F.door(P.dCor1, lm, 1), anchors, { carpet: CV.blue });
      else roomReception(h, rect, F.door(P.dCor1, lm, 1), anchors, {});
    }
  }
  function hallCorridor(h, P) {
    const F = P.F;
    F.floor(P.dCor0 + 0.1, P.dCor1 - 0.1, -P.lMax + 0.05, P.lMax - 0.05, CV.marble);
    F.rug(P.dCor0 + 0.6, P.dCor1 - 0.6, -P.lMax + 1.0, P.lMax - 1.0, CV.red, CV.gold, 0.1);
    for (let l = -P.lMax + 4; l < P.lMax - 3; l += 7) F.light((P.dCor0 + P.dCor1) / 2, l, F.ceil - 0.05, 0.05, 0.8, 0.8, CV.day, 0.6);
  }
  /* THE COUNCIL CHAMBER: the council's horseshoe on a two-riser dais along the
     side wall (both surfaces registered), the mayor's seat at its head, the
     clerk's table, the public speaking lectern facing the dais, the public in
     rows, the city's seal and flags behind the council. */
  function* progCouncilChamber(r, h, opts) {
    cvFitStart(r, h);
    shell(h, r, false, 0);
    const anchors = [];
    const P = hallPlan(r, h), F = P.F;
    const lC0 = -P.lMax * 0.64, lC1 = P.lMax * 0.64;          // the chamber's lateral extent
    F.wallL(P.dCor0, -P.lMax, P.lMax, [{ c: lC1 - 3.0, w: 2.0, leaf: -1, hinge: 1 }, { c: (lC1 + P.lMax) / 2, w: 1.6, leaf: -1, hinge: -1 }, { c: (lC0 - P.lMax) / 2, w: 1.6, leaf: -1, hinge: 1 }]);
    F.wallD(lC0, P.dF, P.dCor0, []);
    F.wallD(lC1, P.dF, P.dCor0, []);
    yield;
    hallCorridor(h, P);
    yield;
    // the chamber, in its own frame from its door
    const ch = F.rect(P.dF + 0.05, P.dCor0 - 0.12, lC0 + 0.12, lC1 - 0.12);
    const R = cvRoom(h, ch, F.door(P.dCor0, lC1 - 3.0, -1), "hearing");
    if (R) {
      R.floor(0, R.dep, -R.half, R.half, CV.blue);
      // the dais runs across the chamber's far side, opposite the public
      const dD = R.dep - 5.0;
      R.box(dD + 0.2, 0, 0, 0.15, 2 * R.half - 0.4, 0.4, CV.walnut, { wear: W_DARK });
      R.walkRect(dD, dD + 0.4, -R.half + 0.2, R.half - 0.2, 0.15);
      R.box((dD + 0.4 + R.wd) / 2, 0, 0, 0.30, 2 * R.half - 0.4, R.wd - dD - 0.4, CV.walnut, { wear: W_DARK });
      R.walkRect(dD + 0.4, R.wd, -R.half + 0.2, R.half - 0.2, 0.30);
      R.wear((dD + 0.4 + R.dep) / 2, 0, 0.30, 0.012, 2 * R.half - 0.8, R.dep - dD - 0.6, cvCarpet(CV.red));
      yield;
      // the horseshoe: the head table and two returns, members' chairs inside
      const hd = R.dep - 1.6, hl = Math.min(5.5, R.half - 2.0);
      R.box(hd, 0, 0.30, 0.74, 2 * hl, 0.8, CV.walnut, { solid: true, wear: W_PANEL });
      for (const s of [-1, 1]) R.box((hd + dD + 1.2) / 2, s * hl, 0.30, 0.74, 0.8, hd - dD - 1.2, CV.walnut, { solid: true, wear: W_PANEL });
      R.box(hd, 0, 1.04, 0.04, 2 * hl + 0.1, 0.9, CV.panelL, { wear: W_LIGHT });
      // the bench's front: a plinth, a raised panel to each member, a rail under the top
      const nP = Math.max(3, Math.round(2 * hl / 1.3)), pw = 2 * hl / nP;
      R.wear(hd - 0.415, 0, 0.30, 0.1, 2 * hl, 0.03, W_DARK); R.wear(hd - 0.415, 0, 0.97, 0.06, 2 * hl, 0.03, W_DARK);
      for (let i = 0; i < nP; i++) R.wear(hd - 0.411, -hl + (i + 0.5) * pw, 0.46, 0.44, pw - 0.24, 0.022, W_LIGHT);
      const members = [];
      for (let i = 0; i < 5; i++) members.push({ d: hd + 0.8, l: -hl + 0.9 + i * (2 * hl - 1.8) / 4, face: R.faceIn });
      // the returns: members on the OUTSIDE of the horseshoe, facing in
      for (const s of [-1, 1]) for (let i = 0; i < 2; i++) members.push({ d: dD + 1.9 + i * 1.3, l: s * (hl + 0.8), face: R.faceL(-s) });
      yield;
      members.forEach(function (m, i) {
        const p = R.p(m.d, m.l);
        const c = cvPiece("chair", h, R.y + 0.30, p.x, p.z, m.face, { tone: CV_LEATHER, solid: true });
        if (c && i !== 2) R.seatAnchor(anchors, c, 0, "clerk");
        // before each of them, on the bench: the name plate at its front edge, the microphone, the night's papers, a glass
        const hd5 = i < 5, sl = m.l > 0 ? -1 : 1, at = function (a, side, y, h1, wa, ws, col) { if (hd5) R.box(m.d - a, m.l + side, y, h1, ws, wa, col); else R.box(m.d + side, m.l + sl * a, y, h1, wa, ws, col); };
        at(1.17, 0, 1.08, 0.075, 0.018, 0.3, CV.gold); at(1.02, -0.2, 1.08, 0.02, 0.09, 0.09, CV.black || 0x1c1d20); at(1.0, -0.2, 1.1, 0.24, 0.012, 0.012, 0x2a2c30); at(0.985, -0.2, 1.33, 0.035, 0.05, 0.026, 0x1c1d20);
        at(0.62, 0.04, 1.08, 0.006, 0.3, 0.215, 0xf4f1e6); at(0.6, 0.29, 1.08, 0.004, 0.3, 0.215, 0xe9e4d2); at(0.86, 0.3, 1.08, 0.11, 0.06, 0.06, 0xcfe0e4);
      });
      yield;
      // the mayor's chair at the head of the horseshoe (the middle seat)
      const mp = R.p(hd + 0.8, 0);
      anchors.push({ x: h.ox + mp.x, y: R.y + 0.30, z: h.oz + mp.z, face: R.faceIn, lx: mp.x, lz: mp.z, kind: "clerk", pose: "sit", cushionH: 0.45, floorBelow: 0 });
      // the seal and flags on the wall behind
      sealScreen(h, R, 0.30, 2.6, 2.3, CV.red);
      for (const s of [-1, 1]) R.flag(R.dep - 0.4, s * (hl + 0.9), s < 0 ? CV.blue : CV.red);
      yield;
      // the clerk's table and the public lectern, facing the council
      R.piece("table", dD - 1.4, 0, R.faceIn, { len: 2.4, deep: 0.8, seats: 0, tone: CV_LEATHER, solid: true });
      R.piece("chair", dD - 0.75, -0.6, R.faceOut, { tone: CV_LEATHER, solid: true });
      { const G = gov(); if (G) G.lectern(civKit(), R, dD - 3.6, 0, R.faceOut); }
      // the public: benches in rows across the whole chamber (it was two
      // short columns in the middle of a floor 30 m wide), the centre aisle to
      // the lectern, a cross aisle between the blocks
      const bl = Math.max(1.4, Math.min(3.4, R.half - 1.6));
      const nc = Math.max(1, Math.floor((R.half - 1.6) / (bl + 1.0)));
      for (let d = 1.4; d < dD - 4.6; d += 1.2) { yield; for (const s of [-1, 1]) for (let ci = 0; ci < nc; ci++)
        R.piece("bench", d, s * (0.9 + bl / 2 + ci * (bl + 1.0)), R.faceOut, { len: bl, tone: CV_LEATHER, solid: true }); }
      yield;
      for (const s of [-1, 1]) R.art(R.dep * 0.5, s * R.wl, -s, 2.0, 1.4, 2.2, 0x3a4450, true);
      R.chandelier(R.dep * 0.3, 0, 1.4);
      R.chandelier(R.dep * 0.72, 0, 1.4);
      R.anchor(anchors, 1.0, Math.min(1.8, R.half - 0.8), R.faceOut, "guard", "foldarms");
    }
    // the clerk's office and the committee room either side
    yield;
    roomReception(h, F.rect(P.dF + 0.05, P.dCor0 - 0.12, -P.lMax + 0.05, lC0 - 0.12), F.door(P.dCor0, (lC0 - P.lMax) / 2, -1), anchors, {});
    yield;
    roomHearing(h, F.rect(P.dF + 0.05, P.dCor0 - 0.12, lC1 + 0.12, P.lMax - 0.05), F.door(P.dCor0, (lC1 + P.lMax) / 2, -1), anchors, { carpet: CV.green });
    yield;
    hallBack(h, P, anchors, "reception");
    yield;
    return cvOut(anchors);
  }
  /* CITY HALL, THE GROUND FLOOR. It was the generic office lobby on a 43 x 31 m
     plate: one reception desk and a bench in an empty hall, with the
     strongroom's barred door on the public floor beside the entrance. Now it
     is planned like the two floors over it: a public hall inside the door
     (the information desk, two service counters across its far side with
     their clerks, benches for whoever is waiting), the city clerk's office
     and the treasurer's either side of it, a hearing room and the licences
     office behind those, the corridor across the building and offices off it.
     The strongroom's door (city/govcomplex.js 5d hands its place in
     opts.vault) is inside the treasurer's office: behind a wall and a door,
     out of sight of the entrance. */
  // (a room a piece: the floor was 29 ms in one frame. interiorProgramSteps below)
  function* progCityHallGround(r, h, opts) {
    cvFitStart(r, h);
    shell(h, r, false, 0);
    const anchors = [];
    const P = hallPlan(r, h), F = P.F;
    const V = opts && opts.vault ? opts.vault : null;
    const vd = V ? F.inv(V.x, V.z) : null;
    if (V && CV_FIT.doors) CV_FIT.doors.push({ x: V.x, z: V.z, w: (V.w || 2.0) + 0.6 });   // nothing stands in its doorway
    const sv = vd ? (vd.l >= 0 ? 1 : -1) : 1;                 // the strongroom's side of the building
    const lH = P.lMax * 0.46, dM = Math.max(P.dCor0 * 0.5, vd ? Math.min(P.dCor0 - 4, vd.d + 3.2) : 0);
    F.wallL(P.dCor0, -P.lMax, P.lMax, [{ c: 0, w: 3.4 }, { c: (lH + P.lMax) / 2, w: 1.6, leaf: -1, hinge: 1 }, { c: -(lH + P.lMax) / 2, w: 1.6, leaf: -1, hinge: -1 }]);
    for (const s of [-1, 1]) {
      F.wallD(s * lH, P.dF, P.dCor0, [{ c: dM * 0.62, w: 1.6, leaf: s, hinge: 1 }]);
      F.wallL(dM, s > 0 ? lH : -P.lMax, s > 0 ? P.lMax : -lH, []);
    }
    yield;
    hallCorridor(h, P);
    const side = function (s) { return s > 0 ? [lH + 0.12, P.lMax - 0.05] : [-P.lMax + 0.05, -lH - 0.12]; };
    const a = side(sv), c = side(-sv);
    // the strongroom's side: the treasurer in front (its door is in his far wall, behind his desk), licences behind
    yield;
    roomReception(h, F.rect(P.dF + 0.05, dM - 0.12, a[0], a[1]), F.door(dM * 0.62, sv * lH, sv, true), anchors, { rug: CV.green });
    yield;
    roomOffice(h, F.rect(dM + 0.12, P.dCor0 - 0.12, a[0], a[1]), F.door(P.dCor0, sv * (lH + P.lMax) / 2, -1), anchors, { carpet: CV.green });
    // the other side: the city clerk in front, the hearing room behind
    yield;
    roomReception(h, F.rect(P.dF + 0.05, dM - 0.12, c[0], c[1]), F.door(dM * 0.62, -sv * lH, -sv, true), anchors, { rug: CV.red });
    yield;
    roomHearing(h, F.rect(dM + 0.12, P.dCor0 - 0.12, c[0], c[1]), F.door(P.dCor0, -sv * (lH + P.lMax) / 2, -1), anchors, { carpet: CV.green });
    yield;
    // THE PUBLIC HALL, in its own frame from the street door
    const R = cvRoom(h, F.rect(P.dF + 0.05, P.dCor0 - 0.12, -lH + 0.12, lH - 0.12), F.door(P.dF, 0, 1));
    if (R) {
      R.floor(0, R.dep, -R.half, R.half, CV.marble);
      R.rug(1.4, R.dep - 0.6, -1.3, 1.3, CV.red, CV.gold, 0.12);
      // the information desk, beside the way in
      const info = R.piece("desk", 4.4, -Math.min(4.2, R.half - 2.2), R.faceIn, { len: 2.2, deep: 0.8, tone: CV_LEATHER, solid: true });
      if (info) R.seatAnchor(anchors, info, 0, "clerk");
      yield;
      // the service counters across the far side, either side of the way through, a clerk behind each
      const cl = Math.max(2.4, Math.min(5.2, R.half - 3.0)), cc = 2.2 + cl / 2, cd = R.dep - 1.7;
      for (const s of [-1, 1]) {
        R.piece("counter", cd, s * cc, R.faceIn, { len: cl, deep: 0.7, tone: CV_LEATHER, solid: true });
        // a brass rail on posts along its public edge, a ledger and a stamp rack on top
        for (let i = 0; i <= 3; i++) R.box(cd - 0.42, s * (cc - cl / 2 + 0.1 + i * (cl - 0.2) / 3), 0.92, 0.2, 0.03, 0.03, CV.gold);
        R.box(cd - 0.42, s * cc, 1.12, 0.03, cl - 0.2, 0.03, CV.gold);
        R.box(cd, s * (cc - cl * 0.25), 0.92, 0.03, 0.34, 0.26, CV.ink);
        R.box(cd, s * (cc + cl * 0.2), 0.92, 0.1, 0.3, 0.12, CV.panelL);
        R.anchor(anchors, cd + 0.75, s * cc, R.faceIn, "clerk", null);
        R.flag(R.dep - 0.5, s * (cc + cl / 2 + 0.7), s < 0 ? CV.blue : CV.red);
      }
      yield;
      // the public: benches in rows facing the counters, an aisle down the runner
      const bl = Math.max(1.6, Math.min(3.2, R.half - 3.0));
      for (let d = 7.4; d < cd - 3.2; d += 1.5) { yield; for (const s of [-1, 1]) R.piece("bench", d, s * (1.9 + bl / 2), R.faceOut, { len: bl, tone: CV_LEATHER, solid: true }); }
      for (const s of [-1, 1]) {
        R.piece("planter", 0.8, s * (R.half - 0.8), 0, { kind: "tree", s: 0.9 });
        R.art(R.dep * 0.72, s * R.wl, -s, 2.0, 1.3, 2.1, s < 0 ? 0x3a4450 : 0x4a3a30, true);
      }
      yield;
      R.chandelier(R.dep * 0.3, 0, 1.6);
      R.chandelier(R.dep * 0.72, 0, 1.6);
      R.anchor(anchors, 1.2, Math.min(2.4, R.half - 0.8), R.faceOut, "guard", "foldarms");
    }
    yield;
    hallBack(h, P, anchors, "office");
    yield;
    return cvOut(anchors);
  }
  /* THE MAYOR'S FLOOR. It was three rooms of 270 m2 each across the front:
     the Mayor's office, an "anteroom" 7 m wide and 18 m deep, the deputy's
     office, every one a hall with a desk in it. Now the front band is two
     rows of rooms of a real size. On the corridor: a staff office, the
     Mayor's outer office (his secretary, the visitors' chairs), the waiting
     room, the deputy's outer office, a staff office. On the windows, each
     reached through the room in front of it: the chief of staff, THE
     MAYOR (the one boss anchor; his office opens into the conference room
     too), the conference room, the deputy mayor, the press office. */
  function* progMayorsOffice(r, h, opts) {
    cvFitStart(r, h);
    shell(h, r, false, 0);
    const anchors = [];
    const P = hallPlan(r, h), F = P.F, W = P.lMax, D0 = P.dF, D1 = P.dCor0;
    const dM = Math.round((D0 + (D1 - D0) * 0.56) * 10) / 10;         // window rooms | corridor rooms
    const la = -4.6, lb = 4.6, lm = -Math.round((W + 4.6) / 2 * 10) / 10, ln = -lm;
    const mid = function (a, b) { return (a + b) / 2; };
    const cM = mid(lm, la) + 2.0, cD = mid(lb, ln) - 2.0;            // the two inner doors, clear of the desks' axis
    F.wallL(D1, -W, W, [
      { c: mid(-W, lm), w: 1.2, leaf: -1, hinge: 1 }, { c: mid(lm, la), w: 1.6, leaf: -1, hinge: -1 },
      { c: 0, w: 1.8, leaf: -1, hinge: 1 }, { c: mid(lb, ln), w: 1.6, leaf: -1, hinge: 1 },
      { c: mid(ln, W), w: 1.2, leaf: -1, hinge: -1 }]);
    F.wallL(dM, -W, W, [
      { c: mid(-W, lm), w: 1.1, leaf: -1, hinge: 1 }, { c: cM, w: 1.6, leaf: -1, hinge: -1 },
      { c: 0, w: 1.6, leaf: -1, hinge: 1 }, { c: cD, w: 1.4, leaf: -1, hinge: 1 },
      { c: mid(ln, W), w: 1.1, leaf: -1, hinge: -1 }]);
    F.wallD(lm, D0, D1, []);
    F.wallD(la, D0, dM, [{ c: mid(D0, dM) - 1.0, w: 1.4, leaf: -1, hinge: 1 }]);
    F.wallD(la, dM, D1, []);
    F.wallD(lb, D0, D1, []);
    F.wallD(ln, D0, D1, []);
    yield;
    hallCorridor(h, P);
    const rc = function (d0, d1, l0, l1) {
      return F.rect(d0 + (d0 <= D0 + 0.01 ? 0.05 : 0.12), d1 - 0.12, l0 + (l0 <= -W + 0.01 ? 0.05 : 0.12), l1 - (l1 >= W - 0.01 ? 0.05 : 0.12));
    };
    // on the corridor
    yield;
    roomOffice(h, rc(dM, D1, -W, lm), F.door(D1, mid(-W, lm), -1), anchors, { carpet: CV.blue });
    yield;
    roomReception(h, rc(dM, D1, lm, la), F.door(D1, mid(lm, la), -1), anchors, { rug: CV.red });
    yield;
    roomSitting(h, rc(dM, D1, la, lb), F.door(D1, 0, -1), anchors, "clerks");
    yield;
    roomReception(h, rc(dM, D1, lb, ln), F.door(D1, mid(lb, ln), -1), anchors, { rug: CV.green });
    yield;
    roomOffice(h, rc(dM, D1, ln, W), F.door(D1, mid(ln, W), -1), anchors, { carpet: CV.blue });
    // on the windows
    yield;
    roomOffice(h, rc(D0, dM, -W, lm), F.door(dM, mid(-W, lm), -1), anchors, { carpet: CV.green });
    yield;
    roomLeader(h, rc(D0, dM, lm, la), F.door(dM, cM, -1), anchors, { rug: CV.red });
    yield;
    roomDining(h, rc(D0, dM, la, lb), F.door(dM, 0, -1), anchors, "leader");
    yield;
    roomOffice(h, rc(D0, dM, lb, ln), F.door(dM, cD, -1), anchors, { carpet: CV.green, guard: true });
    yield;
    roomOffice(h, rc(D0, dM, ln, W), F.door(dM, mid(ln, W), -1), anchors, { carpet: CV.blue });
    yield;
    hallBack(h, P, anchors, "office");
    yield;
    return cvOut(anchors);
  }

  /* ---- THE GOVERNOR'S RESIDENCE -----------------------------------------
     The house is planned by city/gov_rooms.js residence(): an entrance
     hall, the drawing room, parlour, state dining room and servery, the
     Governor's office, the morning room, the garden hall, the kitchen and
     pantry and the staff hall downstairs; bedrooms with their bathrooms, a
     dressing room, the family's sitting room and a private study upstairs.
     The rooms below are the ones it furnishes through the civic kit. (The
     old plan, four 250 m2 rooms off a corridor with no kitchen and no
     bathroom, is deleted.) */
  function roomDrawing(h, rect, door, anchors) {
    const R = cvRoom(h, rect, door, "drawing");
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(1.2, R.dep - 1.2, -R.half + 1.0, R.half - 1.0, 0x6b4a3a, CV.sand, 0.3);
    // the fireplace on the far wall, the sofas facing across it
    const fp = R.p(R.wd - 0.2, 0);
    if (!cvGlazed(h, fp.x, fp.z, 1.2, R.y, R.y + 2.5) && cvDoorClear(fp.x, fp.z, 1.6)) {
      R.box(R.wd - 0.15, 0, 0, 1.3, 2.2, 0.3, CV.marble, { solid: true, wear: W_MARBLE });
      R.box(R.wd - 0.22, 0, 1.3, 0.1, 2.5, 0.45, CV.marble, { wear: W_MARBLE });
      R.box(R.wd - 0.32, 0, 0.05, 0.75, 1.1, 0.04, CV.ink);
      R.light(R.wd - 0.35, 0, 0.06, 0.12, 0.9, 0.03, 0xff8a3a, 0.9);
      R.art(R.wd, 0, -1, 1.3, 1.0, 2.4, 0x4a5a44);
    }
    const cd = R.dep - 3.0;
    R.piece("coffee", cd, 0, R.faceIn, { len: 1.2, deep: 0.6, tone: "warm" });
    for (const s of [-1, 1]) R.piece("sofa", cd, s * 1.6, R.faceL(-s), { len: 2.2, tone: "warm", solid: true });
    R.piece("armchair", cd - 1.5, 0, R.faceOut, { tone: "warm", solid: true });
    R.piece("planter", 0.7, R.half - 0.7, 0, { kind: "tree", s: 0.9 });
    R.art(R.dep * 0.4, -R.wl, 1, 1.6, 1.1, 1.9, 0x5a4a3a, true);
    R.chandelier(R.dep / 2, 0, 1.2);
    R.anchor(anchors, cd - 1.5, 1.4, R.faceIn, "family", "stand");
  }
  function roomDining(h, rect, door, anchors, look) {
    const R = cvRoom(h, rect, door, look || "dining");
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(1.4, R.dep - 1.4, -Math.min(3.2, R.half - 0.8), Math.min(3.2, R.half - 0.8), CV.red, CV.gold, 0.3);
    const len = Math.max(2.0, Math.min(4.2, R.dep - 3.4));
    R.piece("table", R.dep / 2, 0, R.faceIn, { len: 1.2, deep: len, seats: 0, tone: "warm", solid: true });
    const n = Math.max(2, Math.floor(len / 0.8));
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
      const d = R.dep / 2 - len / 2 + (i + 0.5) * len / n;
      const c = R.piece("chair", d, s * 1.05, R.faceL(-s), { tone: "warm", solid: true });
      if (c && i === 0 && s < 0) R.seatAnchor(anchors, c, 0, "family");
    }
    for (let i = 0; i < 3; i++) R.box(R.dep / 2 - len / 3 + i * len / 3, 0, 0.74, 0.3, 0.12, 0.12, CV.gold);
    R.piece("credenza", R.dep - 0.35, 0, R.faceIn, { len: 2.0, tone: "warm", solid: true });
    R.art(R.wd, 0, -1, 1.8, 1.1, 2.1, 0x3a4a5a);
    R.chandelier(R.dep / 2, 0, 1.3);
  }
  function roomStudy(h, rect, door, anchors, boss) {
    const R = cvRoom(h, rect, door, "study");
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(R.dep - 4.0, R.dep - 0.8, -Math.min(2.2, R.half - 0.7), Math.min(2.2, R.half - 0.7), CV.green, CV.gold, 0.2);
    const desk = R.piece("bossDesk", R.dep - 2.2, 0, R.faceIn, { len: 2.2, deep: 1.0, tone: CV_LEATHER, solid: true });
    if (desk) R.seatAnchor(anchors, desk, 0, boss ? "boss" : "clerk");
    for (const s of [-1, 1]) {
      R.flag(R.dep - 0.6, s * 1.7, s < 0 ? CV.blue : CV.red);
      const n = Math.max(1, Math.floor((R.dep - 1.6) / 2.2));
      for (let i = 0; i < n; i++) R.bookcase(0.8 + i * 2.2 + 1.0, s * (R.wl - 0.2), 2.0, -s, true);
    }
    R.piece("armchair", 1.8, 0.9, R.faceOut, { tone: CV_LEATHER, solid: true });
    R.chandelier(R.dep / 2, 0, 1.0);
  }
  function roomBedroom(h, rect, door, anchors, big) {
    const R = cvRoom(h, rect, door, "bedroom");
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(R.dep - 4.2, R.dep - 0.6, -Math.min(2.4, R.half - 0.6), Math.min(2.4, R.half - 0.6), big ? 0x3a4a6a : 0x6a5a4a, CV.sand, 0.25);
    R.piece("bed", R.dep - 1.4, 0, R.faceOut, {   // the headboard (+fwd) on the far wall
       len: 2.1, wide: big ? 1.9 : 1.5, tone: "warm", solid: true });
    for (const s of [-1, 1]) {
      R.box(R.dep - 0.4, s * (big ? 1.35 : 1.15), 0, 0.55, 0.5, 0.45, CV.walnut, { solid: true });
      R.box(R.dep - 0.4, s * (big ? 1.35 : 1.15), 0.55, 0.36, 0.16, 0.16, CV.gold);
      R.light(R.dep - 0.4, s * (big ? 1.35 : 1.15), 0.91, 0.24, 0.3, 0.3, CV.lamp, 0.7);
    }
    R.piece("wardrobe", 1.2, R.half - 0.4, R.faceL(-1), { len: 1.6, tone: "warm", solid: true });
    if (big && R.half > 3.2) R.piece("armchair", 1.8, -R.half + 1.0, R.faceL(1), { tone: "warm", solid: true });
    R.art(R.wd, 0, -1, 1.4, 0.9, 1.9, 0x5a6a7a);
    R.light(R.dep / 2, 0, R.ceil - 0.06, 0.06, 1.0, 1.0, CV.day, 0.5);
  }
  function roomSitting(h, rect, door, anchors, look) {
    const R = cvRoom(h, rect, door, look || "sitting");
    if (!R) return;
    R.floor(0, R.dep, -R.half, R.half, CV.oak);
    R.rug(1.0, R.dep - 1.0, -R.half + 0.9, R.half - 0.9, 0x4a5a6a, CV.sand, 0.25);
    const cd = R.dep / 2;
    R.piece("sofa", cd + 1.2, 0, R.faceIn, { len: 2.4, tone: "warm", solid: true });
    R.piece("coffee", cd, 0, R.faceIn, { len: 1.1, deep: 0.6, tone: "warm" });
    for (const s of [-1, 1]) R.piece("armchair", cd, s * 1.7, R.faceL(-s), { tone: "warm", solid: true });
    R.bookcase(R.wd - 0.2, R.half - 1.4, 2.0, -1);
    R.piece("planter", 0.7, -R.half + 0.7, 0, { kind: "tree", s: 0.8 });
    R.chandelier(R.dep / 2, 0, 1.0);
    R.anchor(anchors, cd + 1.2, 0.8, R.faceIn, "family", "stand");
  }
  function* progGovResidence(r, h, opts) {
    cvFitStart(r, h);
    shell(h, r, false, 0);
    const G = gov(), a = G ? yield* G.residence(civKit(), r, h, opts, false) : null;
    // HARNESS TRAP: a shell too small for the house plan (none today: the one
    // user is the Governor's 42 x 28 m house) gets its floor and nothing else
    return cvOut(a || []);
  }
  function* progGovPrivate(r, h, opts) {
    cvFitStart(r, h);
    shell(h, r, false, 0);
    const G = gov(), a = G ? yield* G.residence(civKit(), r, h, opts, true) : null;
    return cvOut(a || []);
  }
  CBZ.civicInteriorAudit = function () { return Object.assign({}, CIVIC); };

  const CIVIC_PROGRAMS = {
    rotunda: progRotunda, capitolfloor: progCapitolFloor,
    chamber: progChamber, chambergallery: progChamberGallery,
    cityhallground: progCityHallGround, councilchamber: progCouncilChamber, mayorsoffice: progMayorsOffice,
    govresidence: progGovResidence, govprivate: progGovPrivate,
  };
  const CIVIC_NAMES = Object.keys(CIVIC_PROGRAMS);

  /* A FLOOR OF THE KIT THAT IS SOMEWHERE (a guard post, a barrack room, the suite on the top of a ministry or a tower): the
     furniture is its program's own; the floor, the walls, the ceiling and the lamps are the fit-out's, by the same book. */
  function bookRoom(A, d0, d1, k, wall) {
    if (!CV_FIT || CV_FIT.h !== A.h) return;
    const p = A.at(d0, -50), q = A.at(d1, 50), S = CV_FIT.rooms[0] || A.r, x0 = Math.max(S.x0, Math.min(p.x, q.x)), x1 = Math.min(S.x1, Math.max(p.x, q.x)), z0 = Math.max(S.z0, Math.min(p.z, q.z)), z1 = Math.min(S.z1, Math.max(p.z, q.z));
    CV_FIT.floors.push({ x0: x0, x1: x1, z0: z0, z1: z1, k: k }); CV_FIT.looks.push({ x0: x0, x1: x1, z0: z0, z1: z1, k: wall });
  }
  function bookRug(A, d, l, deep, across, field, border) {
    const c = A.at(d, l), w = (A.along ? deep : across) / 2, e = (A.along ? across : deep) / 2;
    if (CV_FIT && CV_FIT.h === A.h && inRect(A.r, c.x, c.z, 0.12)) CV_FIT.rugs.push({ x0: Math.max(c.x - w, A.r.x0), x1: Math.min(c.x + w, A.r.x1), z0: Math.max(c.z - e, A.r.z0), z1: Math.min(c.z + e, A.r.z1), field: field, border: border, bw: 0.2 });
  }
  function plainFloor(room, ground, wall, lamp) {
    return function* (r, h, opts) {
      cvFitStart(r, h, { ground: ground, wall: wall, plain: 1 }); if (lamp === "panel") CV_FIT.rooms[0].m = "ceiling";
      let out = room(r, h, opts); if (out && typeof out.next === "function") out = yield* out;
      const S = CV_FIT.rooms[0];
      const over = CV_FIT.looks.length === 1 ? CV_FIT.looks[0] : null;      // (one room in a hall: the hall's own lamps stop at it)
      for (const c of CV_FIT.looks.length > 1 ? CV_FIT.looks : over ? [S, over] : [S]) {
        const step = Math.max(lamp === "panel" ? 3.6 : 3.2, Math.sqrt((c.x1 - c.x0) * (c.z1 - c.z0) / (lamp === "panel" ? 56 : 32)));      // (a hall has larger bays, not a hundred lamps)
        const nx = Math.max(1, Math.round((c.x1 - c.x0) / step)), nz = Math.max(1, Math.round((c.z1 - c.z0) / step));
        // (beams across the hall between the rows of lamps, as far as the stairs or the room in its corner)
        const bm = c === S && CV_FIT.beam; if (bm) for (let i = 1; i < nx; i++) {
          const x = c.x0 + i * (c.x1 - c.x0) / nx, top = r.y + (h.fh || 3.6) - 0.36; let z0 = c.z0, z1 = c.z1;
          for (const q of (h.b.shaftRects || []).concat(over ? [over] : [])) if (x > q.x0 - 0.15 && x < q.x1 + 0.15) { if (q.z0 - z0 < z1 - q.z1) z0 = Math.max(z0, q.z1); else z1 = Math.min(z1, q.z0); }
          CV_FIT.wears.push({ m: "grain", t: bm[2], x: x, y: top - bm[1] / 2, z: (z0 + z1) / 2, w: bm[0], h: bm[1], d: z1 - z0, yaw: 0, f: 11 });
        }
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const x = c.x0 + (i + 0.5) * (c.x1 - c.x0) / nx, z = c.z0 + (j + 0.5) * (c.z1 - c.z0) / nz;
          if (c === S && over && x > over.x0 - 0.4 && x < over.x1 + 0.4 && z > over.z0 - 0.4 && z < over.z1 + 0.4) continue;
          if (CV_FIT.lights.some(function (l) { return Math.abs(l.x - x) < 1.3 && Math.abs(l.z - z) < 1.3; })) continue;      // (a lamp the plan hung there itself)
          if (cvFree(h, r, x, z, 0.3)) CV_FIT.lights.push({ x: x, z: z, r: step * 1.55, i: 0.55, kind: lamp, lit: (i + j) % 2 === 0 || nx * nz < 3 });
        }
      }
      CV_FIT.plain = 0;
      if (out) out.fit = cvBook();
      return out;
    };
  }
  /* THE GREAT HALL OF A COUNTRY HOUSE, its whole ground floor: the fire opposite the front door with the sofas round it, a long table, a
     bar, a library corner, billiards and a piano, one walk from the door to the stairs and one to the room in the corner. What stands in it is
     the household's own (HALLS, by the house's style) and every piece finds its place by the house's own walls, windows and doors: each group
     asks for a part of the hall ("at": toward the stairs' side -1..1, and how deep in 0..1) and takes the nearest place to it that is free. */
  const HALLS = {
    // a brick pile bought with cash and kept like a bishop's: oak, oxblood leather, Turkey rugs, a fire in marble
    manor: { ground: "boards", wall: "manor", beam: [0.2, 0.17, 0x6a4a32], wood: 0x5a3822, sofa: 0x5e2428, chair: 0x2f4a3c, seat: 0x6b2c2c, shade: 0xe9d9b4, lamp: { kind: "chandelier", metal: 0xa9843e }, frame: 0,
      rugs: [[0x7c302c, 0x2b1d1c], [0x35493f, 0x8d7748], [0x6d2a30, 0x33261f], [0x40485c, 0x9a8250]], fire: { style: "marble", col: 0xe9e1d2 }, table: { len: 5.4, deep: 1.25, seats: 14, style: "pedestal", chair: "ladder" }, cloth: 0x1f5a3e,
      lay: [["fire", 0.05, 1], ["bar", -0.4, 0.8], ["books", 0.7, 0.8], ["middle", 0, 0.7], ["table", 0.52, 0.32], ["pool", -0.52, 0.45], ["piano", 0.85, 0.12], ["lounge", -0.55, 0.12], ["cards", -0.9, 0.1], ["cards", 0.25, 0.1], ["pair", -1, 0.45], ["pair", 1, 0.5], ["pair", -0.15, 1], ["pair", 0.4, 1], ["pair", 0.55, 0], ["clock", 0.35, 0.95]] },
    // a hacienda: clay tile, white walls, dark timber, saddle leather and a great many plants
    spanish: { ground: "cotto", wall: "hacienda", beam: [0.19, 0.18, 0x5a3c26], wood: 0x4f3220, sofa: 0x9a6138, chair: 0x8a4a2c, seat: 0x7a4a2c, shade: 0xf0dcb0, lamp: { kind: "hoops", wide: 1.15, metal: 0x2e2824 }, frame: 1,
      rugs: [[0xa8492e, 0x3a2a22], [0xb98a4a, 0x6a2f24], [0x8c3b2c, 0xc9a15a], [0x4c6a66, 0xc08a4a]], fire: { style: "marble", col: 0xdcc79e, wall: 0xefe6d4 }, table: { len: 6.2, deep: 1.25, seats: 16, style: "farm", chair: "ladder" }, cloth: 0x7a2a2a, green: 2,
      lay: [["fire", 0, 1], ["bar", -0.55, 0.8], ["books", 0.7, 0.8], ["middle", 0, 0.7], ["table", 0.55, 0.28], ["pool", -0.6, 0.28], ["lounge", -0.25, 0.22], ["lounge", 0.4, 0.9], ["piano", 0.92, 0.1], ["cards", -0.3, 0.95], ["lounge", -0.92, 0.3], ["pair", 1, 0.5], ["pair", 0.3, 0], ["pair", -0.35, 1]] },
    // a founder's house of stone and glass: pale oak, grey wool, a screen over a long fire
    prairie: { ground: "parquet", wall: "villa", wood: 0xb08a5e, sofa: 0x83878a, chair: 0xb7754a, seat: 0x6d7276, shade: 0xf4efe4, lamp: { kind: "paper", wide: 0.72 }, frame: 1,
      rugs: [[0xb9b2a4, 0x8f887a], [0x6f7d80, 0x4c5659], [0xc7bda8, 0xa08c6c], [0x8d9a94, 0x5d6a66]], table: { len: 4.8, deep: 1.15, seats: 12, style: "pedestal", chair: "spindle" }, cloth: 0x44576a, green: 1,
      lay: [["screen", 0.8, 0.8], ["bar", -0.6, 0.95, 2.6], ["books", -0.6, 0.7, 3], ["lounge", 0, 0.9], ["table", 0.5, 0.35], ["pool", -0.55, 0.35], ["piano", 0.88, 0.12], ["lounge", -0.9, 0.15], ["cards", 0.2, 0.2], ["lounge", -0.3, 0.9], ["pair", -1, 0.45], ["pair", 1, 0.45], ["pair", -0.25, 0], ["pair", 0.5, 0], ["pair", 0.25, 1]] },
  };
  HALLS.terracevilla = HALLS.prairie;
  // the groups: a half width, d depth; wall: it stands against one (blank: the half width of wall it wants without a window).
  // put(g): g.f a piece of furniture at (along, out) facing (along, out), g.set a built piece, g.rug, g.light
  const HALL_GROUPS = {
    fire: { a: 2.7, d: 5.4, wall: 1, blank: 0.84, put: function (g, H, n) {
      g.set("fire", 0, 0, { o: H.fire, top: 1 }); g.rug(-2.5, 2.5, 1.35, 5.2, n); for (const e of [-1, 1]) g.f("sofa", e * 1.85, 2.75, -e, 0, { len: 2.4, tone: { cloth: H.sofa, wood: H.wood } });
      g.f("coffee", 0, 2.8, 0, 1, { len: 1.25, deep: 0.8, tone: { wood: H.wood } }); for (const e of [-1, 1]) g.f("armchair", e * 0.72, 4.75, 0, -1, { style: "wing", tone: { cloth: H.chair, wood: H.wood } });
      g.f("lamp", -2.25, 1.05, 0, 1, { tone: { shade: H.shade } }); g.f("planter", 2.2, 0.75, 0, 1); g.light(0, 2.8); } },
    screen: { a: 2.7, d: 5.6, wall: 1, blank: 2.2, put: function (g, H, n) {
      g.set("screen", 0, 0, { len: 3.2 }); g.rug(-2.6, 2.6, 1.6, 5.4, n); g.f("sofa", 0, 4.9, 0, -1, { len: 3.2, tone: { cloth: H.sofa, wood: H.wood } }); for (const e of [-1, 1]) g.f("sofa", e * 2.1, 2.95, -e, 0, { len: 2, tone: { cloth: H.sofa, wood: H.wood } });
      g.f("coffee", 0, 3.1, 0, 1, { len: 1.4, deep: 0.9, tone: { wood: H.wood } }); g.light(0, 3.2); } },
    bar: { a: 1.9, d: 2.85, wall: 1, blank: 1.6, tall: 1, put: function (g, H, n, len) { len = len || 3.2; const m = Math.floor(len / 0.76); g.set("bar", 0, 0, { len: len }); for (let i = 0; i < m; i++) g.f("stool", (i - (m - 1) / 2) * 0.74, 2.42, 0, -1, { h: 0.74, tone: { cloth: H.seat, wood: H.wood } }); g.light(0, 2.9, { kind: "dome", i: 0.4, r: 4 }); } },
    books: { a: 2, d: 3, wall: 1, blank: 1.9, tall: 1, put: function (g, H, n, len) {
      g.set("books", 0, 0, { len: len || 3.7 }); g.rug(-1.6, 1.6, 0.75, 2.95, n); for (const e of [-1, 1]) g.f("armchair", e * 1.05, 2.1, -e * 0.9, -0.45, { style: "wing", tone: { cloth: H.chair, wood: H.wood } });
      g.f("coffee", 0, 1.75, 0, 1, { len: 0.62, deep: 0.62, tone: { wood: H.wood } }); g.f("lamp", 1.75, 1.1, 0, 1, { tone: { shade: H.shade } }); g.light(0, 2, { kind: "none", i: 0.45, r: 4 }); } },
    table: { a: 3.6, d: 3.1, put: function (g, H, n) { const T = H.table; g.rug(-T.len / 2 - 1, T.len / 2 + 1, -1.85, 1.85, n); g.f("table", 0, 0, 0, 1, { len: T.len, deep: T.deep, seats: T.seats, heads: 1, style: T.style, chair: T.chair, frameCol: H.wood, tone: { wood: H.wood, cloth: H.seat } });
      g.set("laid", 0, 0, { len: T.len, deep: T.deep, n: T.seats }); for (const e of [-1, 1]) g.light(e * T.len * 0.24, 0, { r: 5 }); } },
    pool: { a: 2.3, d: 3.3, put: function (g, H, n) { g.rug(-2.1, 2.1, -1.5, 1.5, n); g.set("pool", 0, 0, { cloth: H.cloth }); g.taken(0, 0); } },
    piano: { a: 1.35, d: 3.5, put: function (g, H, n) { g.set("piano", 0, -0.35, { col: H.rugs[n % 4][0] }); g.light(0, 0, { kind: "dome", i: 0.45, r: 4.5 }); } },
    lounge: { a: 2.3, d: 4.1, put: function (g, H, n) {
      g.rug(-2.2, 2.2, -1.75, 1.75, n); g.f("sofa", 0, -1.45, 0, 1, { len: 2.6, tone: { cloth: n & 1 ? H.sofa : H.seat, wood: H.wood } }); for (const e of [-1, 1]) g.f("armchair", e * 0.95, 1.5, -e * 0.25, -1, { tone: { cloth: H.chair, wood: H.wood } });
      g.f("coffee", 0, 0, 0, 1, { len: 1.3, deep: 0.75, tone: { wood: H.wood } }); g.f("lamp", -1.75, -1.5, 0, 1, { tone: { shade: H.shade } }); g.light(0, 0, H.beam ? { kind: "dome", i: 0.5 } : null); } },
    cards: { a: 1.25, d: 2.5, put: function (g, H, n) { g.set("round", 0, 0, { dia: 2.9, col: H.rugs[n % 4][0] }); g.f("table", 0, 0, 0, 1, { len: 1.15, deep: 1.15, seats: 4, style: "pedestal", chair: H.table.chair, frameCol: H.wood, tone: { wood: H.wood, cloth: H.seat } }); g.light(0, 0, { kind: "pendant", i: 0.5, r: 4 }); } },
    // two chairs and a small table with their backs to a window; a tall clock
    pair: { a: 1.35, d: 1.45, wall: 1, put: function (g, H, n) { for (const e of [-1, 1]) g.f("armchair", e * 0.88, 0.72, -e * 0.3, 1, { tone: { cloth: n & 1 ? H.chair : H.sofa, wood: H.wood } }); g.f("coffee", 0, 0.6, 0, 1, { len: 0.55, deep: 0.55, tone: { wood: H.wood } }); } },
    clock: { a: 0.35, d: 0.5, wall: 1, blank: 0.4, tall: 1, put: function (g) { g.set("clock", 0, 0, {}); } },
    // a round table with flowers, where the walk from the door meets the hall
    middle: { a: 0.7, d: 1.4, put: function (g, H, n) { g.set("middle", 0, 0, {}); g.light(0, 0); } },
  };
  function* greatHall(r, h, opts, room) {
    const b = h.b, dn = (opts && opts.door) || b.localDoor, H = HALLS[b.dress && b.dress.style] || HALLS.manor, S = CV_FIT.rooms[0], E = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 };
    CV_FIT.ground = H.ground; CV_FIT.wall = H.wall; CV_FIT.beam = H.beam;
    const meet = function (p, q, m) { return p.x0 < q.x1 + m && p.x1 > q.x0 - m && p.z0 < q.z1 + m && p.z1 > q.z0 - m; }, box = function (x0, x1, z0, z1) { return { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) }; };
    // a frame: its origin on a wall or the floor, n the way out of the wall, t along it (as the fit-out's pen has it)
    const frame = function (x, z, nx, nz) { return { x: x, z: z, nx: nx, nz: nz, P: function (a, d) { return { x: x + nz * a + nx * d, z: z - nx * a + nz * d }; }, yaw: function (a, d) { return Math.atan2(nz * a + nx * d, -nx * a + nz * d); }, rect: function (a0, a1, d0, d1) { const p = this.P(a0, d0), q = this.P(a1, d1); return box(p.x, q.x, p.z, q.z); } }; };
    // what stays clear: the stairs and their mouth, the room in the corner and the walk up to its doorway, the front door, the two walks between them
    const shafts = b.shaftRects || [], keeps = b.keepRects || [], hard = shafts.concat(keeps.map(function (q) { return box(q.x0 - 0.3, q.x1 + 0.3, q.z0 - 0.3, q.z1 + 0.3); })), D = frame(dn.x, dn.z, dn.nx, dn.nz), deep = Math.abs(dn.nx) > 0.5 ? S.x1 - S.x0 : S.z1 - S.z0;
    hard.push(D.rect(-1.7, 1.7, 0, 4.2)); let way = deep * 0.62; const goal = [], depthOf = function (p) { return (p.x - dn.x) * dn.nx + (p.z - dn.z) * dn.nz; }, along = function (p) { return (p.x - dn.x) * dn.nz - (p.z - dn.z) * dn.nx; };
    for (const q of keeps) goal.push({ x: cx(q), z: cz(q) });
    if (room) { hard.push(box(room.x0 - 0.09, room.x1 + 0.09, room.z0 - 0.09, room.z1 + 0.09)); const A = Math.abs(dn.nx) > 0.5, e = A ? { x: dn.nx > 0 ? room.x0 : room.x1, z: cz(room) } : { x: cx(room), z: dn.nz > 0 ? room.z0 : room.z1 }; goal.push({ x: e.x - dn.nx * 0.9, z: e.z - dn.nz * 0.9 }); }
    if (goal.length) way = Math.min.apply(null, goal.map(depthOf));
    hard.push(D.rect(-0.9, 0.9, 0, way + 0.8)); for (const g of goal) { const a = along(g); hard.push(D.rect(Math.min(a, 0) - 0.8, Math.max(a, 0) + 0.8, way - 0.85, way + 0.85)); hard.push(D.rect(a - 0.8, a + 0.8, way, depthOf(g) + 0.4)); }
    for (const o of b.holes || []) if (o.y0 < 0.3) hard.push(o.s < 2 ? box(o.a0 - 0.3, o.a1 + 0.3, o.s ? S.z1 - 1.6 : S.z0, o.s ? S.z1 : S.z0 + 1.6) : box(o.s === 3 ? S.x1 - 1.6 : S.x0, o.s === 3 ? S.x1 : S.x0 + 1.6, o.a0 - 0.3, o.a1 + 0.3));
    const SD = [[1, 0, S.x0, S.z0, S.z1], [-1, 0, S.x1, S.z0, S.z1], [0, 1, S.z0, S.x0, S.x1], [0, -1, S.z1, S.x0, S.x1]];      // the walls: normal, where, from, to
    for (const q of (room ? [room] : []).concat(shafts)) for (const e of [[1, 0, q.x1, q.z0, q.z1], [-1, 0, q.x0, q.z0, q.z1], [0, 1, q.z1, q.x0, q.x1], [0, -1, q.z0, q.x0, q.x1]]) { const inS = e[0] ? e[2] > S.x0 + 0.6 && e[2] < S.x1 - 0.6 : e[2] > S.z0 + 0.6 && e[2] < S.z1 - 0.6; if (inS) SD.push([e[0], e[1], e[2] + (e[0] || e[1]) * (q === room ? 0.1 : 0), Math.max(e[3], e[0] ? S.z0 : S.x0), Math.min(e[4], e[0] ? S.z1 : S.x1), 1]); }
    const wallF = function (w, a) { return w[0] ? frame(w[2], a, w[0], 0) : frame(a, w[2], 0, w[1]); }, busy = [], high = [], inside = function (q) { return q.x0 > S.x0 - 0.02 && q.x1 < S.x1 + 0.02 && q.z0 > S.z0 - 0.02 && q.z1 < S.z1 + 0.02; };
    const free = function (q, pad) { if (!inside(q)) return false; for (const k of hard) if (meet(q, k, -0.02)) return false; for (const k of busy) if (meet(q, k, pad)) return false; return true; };
    const glass = (b.windows || []).filter(function (w) { return w && w.y != null && w.y - (w.hh || 0.8) < r.y + 2.8; }).map(function (w) { return [w.x - h.ox, w.z - h.oz, Math.max(w.hw || 0, 0.05) + 0.06, Math.max(w.hd || 0, 0.05) + 0.06, w.y - (w.hh || 0.8) - r.y, w.y + (w.hh || 0.8) - r.y]; });
    const blank = function (f, half, y0, y1) { for (const w of glass) if (w[5] > y0 && w[4] < y1 && Math.abs(w[0] - f.x) < w[2] + (f.nx ? 0.5 : half) && Math.abs(w[1] - f.z) < w[3] + (f.nx ? half : 0.5)) return false; return true; };
    const side = goal.length && along(goal[0]) < 0 ? -1 : 1, half = (Math.abs(dn.nx) > 0.5 ? S.z1 - S.z0 : S.x1 - S.x0) / 2;
    const put = function (f, n) { const fu = CV_FIT.furn, L = { x0: E.x0 + 0.05, x1: E.x1 - 0.05, z0: E.z0 + 0.05, z1: E.z1 - 0.05 };
      return { f: function (k, a, d, fa, fd, o) { const p = f.P(a, d); fu.push({ n: k, x: p.x, z: p.z, yaw: f.yaw(fa, fd), o: o }); }, set: function (k, a, d, o) { const p = f.P(a, d); CV_FIT.sets.push(Object.assign({ k: k, x: p.x, z: p.z, nx: f.nx, nz: f.nz, h: H.wood }, o)); },
        rug: function (a0, a1, d0, d1) { const q = f.rect(a0, a1, d0, d1), c = H.rugs[n % H.rugs.length]; CV_FIT.rugs.push({ x0: Math.max(q.x0, L.x0), x1: Math.min(q.x1, L.x1), z0: Math.max(q.z0, L.z0), z1: Math.min(q.z1, L.z1), field: c[0], border: c[1], bw: 0.26 }); },
        taken: function (a, d) { const p = f.P(a, d); CV_FIT.lights.push({ x: p.x, z: p.z, kind: "none", r: 0.1, i: 0 }); },
        light: function (a, d, o) { const p = f.P(a, d); CV_FIT.lights.push(Object.assign({ x: p.x, z: p.z, r: 6, i: 0.62 }, H.lamp, o)); } }; };
    CV_FIT.sets = [];
    // the two walks are carpeted: in from the door, and across from the stairs to the room
    { const c = H.rugs[0], lay = function (q) { CV_FIT.rugs.push(Object.assign(q, { field: c[0], border: c[1], bw: 0.2 })); }, as = goal.map(along), lo = Math.min.apply(null, as.concat(0)) - 0.75, hi = Math.max.apply(null, as.concat(0)) + 0.75; if (goal.length) lay(D.rect(Math.max(lo, -half + 0.9), Math.min(hi, half - 0.9), way - 0.72, way + 0.72)); lay(D.rect(-0.95, 0.95, 1.3, way - (goal.length ? 0.78 : 0))); }
    for (let n = 0; n < H.lay.length; n++) {
      if (n % 3 === 2) yield;
      const L = H.lay[n], K = HALL_GROUPS[L[0]], t = D.P(side * L[1] * half, L[2] * deep), ka = L[3] ? L[3] / 2 + 0.25 : K.a, kb = K.blank && (L[3] ? L[3] / 2 : K.blank); let best = null, at = 1e9;
      // (the distance first: it is the cheapest thing to ask)
      if (K.wall) for (const w of SD) for (let a = w[3] + ka + 0.05; a <= w[4] - ka; a += 0.125) {
        const mx = (w[0] ? w[2] + w[0] * K.d / 2 : a) - t.x, mz = (w[0] ? a : w[2] + w[1] * K.d / 2) - t.z, s = mx * mx + mz * mz; if (s >= at) continue;
        const f = wallF(w, a), q = f.rect(-ka, ka, 0, K.d); if (free(q, 0.8) && (!kb || blank(f, kb, 0.2, K.tall ? 2.7 : 2.2))) { at = s; best = [f, q]; }
      } else for (const o of [[dn.nx, dn.nz, 0], [dn.nz, -dn.nx, 0.9]]) {
        const X = Math.abs(o[0]) > 0.5, hx = (X ? K.d / 2 : K.a), hz = (X ? K.a : K.d / 2), q = { x0: 0, x1: 0, z0: 0, z1: 0 };
        for (let x = S.x0 + 0.5 + Math.ceil(hx * 2) / 2; x < S.x1 - hx - 0.35; x += 0.5) for (let z = S.z0 + 0.5 + Math.ceil(hz * 2) / 2; z < S.z1 - hz - 0.35; z += 0.5) {
          const s = (x - t.x) * (x - t.x) + (z - t.z) * (z - t.z) + o[2]; if (s >= at) continue; q.x0 = x - hx; q.x1 = x + hx; q.z0 = z - hz; q.z1 = z + hz;
          if (free(q, 0.8)) { at = s; best = [frame(x, z, o[0], o[1]), Object.assign({}, q)]; }
        }
      }
      if (!best) continue;
      busy.push(best[1]); if (K.wall) { high.push(best[0].rect(-ka, ka, 0, 0.6)); } K.put(put(best[0], n), H, n, L[3]);
    }
    yield;
    // along the walls that are left: a sideboard with a lamp under a picture, a picture alone, and something green at the ends
    let m = 0; const hung = [];
    for (const w of SD) for (let a = w[3] + 1; a <= w[4] - 1; a += 0.25) {
      const f = wallF(w, a); if (hung.some(function (k) { return (k.x - f.x) * (k.x - f.x) + (k.z - f.z) * (k.z - f.z) < (w[5] ? 4.8 : 9); }) || !blank(f, 0.75, 0.9, 2.3)) continue;
      const q = f.rect(-0.85, 0.85, 0, 0.5), p = f.rect(-0.7, 0.7, 0, 0.1); if (!inside(q) || high.some(function (k) { return meet(p, k, 0.25); }) || shafts.some(function (k) { return meet(p, k, w[5] ? -0.05 : 0.1); }) || (room && meet(p, room, -0.02))) continue;
      const aisle = keeps.some(function (k) { return meet(p, k, 0.2); }), doorway = room && goal.length && (function (g) { return Math.abs(g.x - f.x) < 1.9 && Math.abs(g.z - f.z) < 1.9; })(goal[goal.length - 1]); if (aisle || doorway || meet(p, D.rect(-1.6, 1.6, -0.5, 1), 0)) continue;
      hung.push(f); const g = put(f, m), low = m % 2 === 0 && free(q, 0.35);
      if (low) { busy.push(q); g.f("credenza", 0, 0.26, 0, 1, { len: 1.5, h: 0.84, deep: 0.42, n: 3, style: "both", tone: { wood: H.wood } }); g.set("onit", 0, 0.25, { top: 0.84, shade: H.shade }); }
      CV_FIT.pics.push({ x: f.x + f.nx * 0.02, z: f.z + f.nz * 0.02, y: r.y + (low ? 1.86 : 1.72), nx: f.nx, nz: f.nz, w: 1.3, h: 0.95, f: H.frame, home: 1 }); m++;
    }
    const green = []; for (const w of SD) for (let a = w[3] + 0.45; a <= w[4] - 0.4 && green.length < (H.green ? 10 : 7); a += 0.25) { const f = wallF(w, a), q = f.rect(-0.32, 0.32, 0.08, 0.72), m = H.green ? 25 : 42; if (!free(q, 0.12) || green.some(function (k) { return (k.x - f.x) * (k.x - f.x) + (k.z - f.z) * (k.z - f.z) < m; })) continue; const end = Math.min(a - w[3], w[4] - a) < 0.5; if (!end && blank(f, 0.3, 0.9, 2.3)) continue; green.push(f); busy.push(q); put(f, 0).f("planter", 0, 0.4, 0, 1); }
  }
  // a hall with one room walled off in it, which the caller lays out himself (city/govcomplex.js "room:"). opts.room() draws them and hands back the room's rect
  function* progGreatRoom(r, h, opts) {
    shell(h, r, false, 0);
    const q = opts && opts.room ? opts.room() : null, S = CV_FIT.rooms[0];
    if (q && (q.x1 - q.x0 < (S.x1 - S.x0) * 0.9 || q.z1 - q.z0 < (S.z1 - S.z0) * 0.9)) {
      const c = { k: "parquet" }; for (const e of ["x0", "x1", "z0", "z1"]) c[e] = Math.abs(q[e] - S[e]) < 0.6 ? S[e] : q[e];
      CV_FIT.floors.push(c); CV_FIT.looks.push(Object.assign({}, c, { k: "drawing" }));
      CV_FIT.rugs.push({ x0: cx(c) - 1.5, x1: cx(c) + 1.5, z0: cz(c) - 1.1, z1: cz(c) + 1.1, field: 0x7a5a44, border: 0x3c2c22, bw: 0.2 });
      yield* greatHall(r, h, opts, c);
    }
    return { anchors: [] };
  }
  const PLAIN_PROGRAMS = {
    checkpoint: plainFloor(progCheckpoint, "vinyl", "service", "panel"), quarters: plainFloor(progQuarters, "vinyl", "desk", "panel"), bosssuite: plainFloor(progBossSuite, "parquet", "director", "dome"), greatroom: plainFloor(progGreatRoom, "marble", "house", "dome"),
    securityroom: plainFloor(progSecurityRoom, "grey", "desk", "panel"),
  };

  // ---- dispatch -----------------------------------------------------------
  const PROGRAMS = {
    empty: progEmpty, deskfarm: progDeskFarm, meeting: progMeeting, storage: progStorage.steps, lobby: progLobby,
    residential: progResidential, breakroom: progBreakroom,
    statehall: progStateHall, stateresidence: progStateResidence, stateprivate: progStatePrivate,
    cabinetroom: progCabinetRoom, ovaloffice: progOvalOffice,
  };
  Object.assign(PROGRAMS, PLAIN_PROGRAMS);
  Object.assign(PROGRAMS, FEDERAL_PROGRAMS);   // the federal rooms (section above)
  Object.assign(PROGRAMS, CIVIC_PROGRAMS);     // the legislature, City Hall, the Governor's house
  const PROG_TALLY = Object.create(null);
  CBZ.interiorProgram = function (name, room, ctx) {
    const it = CBZ.interiorProgramSteps(name, room, ctx);
    let q = it.next(); while (!q.done) q = it.next();
    return q.value;
  };
  /* THE SAME FLOOR A ROOM AT A TIME: a program written as a generator stops between two rooms. Another floor may be planned in
     between, so the floor's own book of rooms and lamps (CV_FIT) goes out with it and comes back, and the shell's law (the
     bounded lbox) stands only while a piece runs. */
  CBZ.interiorProgramSteps = function* (name, room, ctx) {
    armReset();                        // see armReset: propuse.js parses AFTER this file
    const h = host(ctx, room);
    const fn = PROGRAMS[name];
    if (!h || !fn || !room) return null;
    if (!(room.x1 - room.x0 > 2) || !(room.z1 - room.z0 > 2)) return null;   // degenerate plate
    const r = CBZ.interiorClampRect(h.b,
      { x0: room.x0, x1: room.x1, z0: room.z0, z1: room.z1 });
    // a ground-floor room handed in at y = 0 stands on the foundation slab's
    // TOP (0.14), not inside it: every piece a program lays is floor-relative
    r.y = room.y || 0;
    // (only for a shell that poured one: a host with no floorTops has its
    // floor at 0 and keeps it)
    if (r.y < 0.1 && h.b && Array.isArray(h.b.floorTops) && h.b.floorTops[0] != null) r.y = h.b.floorTops[0];
    if (!(r.x1 - r.x0 > 2) || !(r.z1 - r.z0 > 2)) return null;
    if (h.floorK == null) h.floorK = r && r.y > 0.5 ? Math.max(0, Math.round(r.y / (h.fh || 3.2))) : 0;
    // THE SHELL IS THE LAW — every box this program draws (its own, roombuild's
    // planner pieces, furniture.js's kit) goes through the host's lbox, so one
    // wrap here covers all three and no program has to know the rule exists.
    const bound = function (f) { return CBZ.interiorBounded(h.b, f, "program:" + name); };
    let out = bound(function () { return fn(r, h, (ctx && ctx.opts) || null); });
    if (out && typeof out.next === "function") {
      const it = out;
      let fit = null;
      for (;;) {
        const was = CV_FIT;
        if (fit) CV_FIT = fit;
        let q;
        try { q = bound(function () { return it.next(); }); } finally { fit = CV_FIT; CV_FIT = was; }
        if (q.done) { out = q.value; break; }
        yield;
      }
    }
    if (out) PROG_TALLY[name] = (PROG_TALLY[name] | 0) + 1;
    // TELL THE FIT-OUT what this storey is. This dispatcher is the one place
    // every programmed floor passes through, so it is the one declaration.
    // `out.fit` carries whatever the lazy pass needs (the flats' unit list).
    if (out && CBZ.fitoutDeclare) {
      try {
        CBZ.fitoutDeclare(h.b, r.y, out.fitKind || name, { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: r.y },
          Object.assign({ opts: (ctx && ctx.opts) || null }, out.fit || {}));
      } catch (e) {}
    }
    return out;
  };
  CBZ.interiorProgramNames = ["empty", "deskfarm", "meeting", "storage", "lobby", "checkpoint",
    "quarters", "bosssuite", "residential", "breakroom", "securityroom", "statehall", "stateresidence", "stateprivate",
    "cabinetroom", "ovaloffice"].concat(Object.keys(FEDERAL_PROGRAMS)).concat(CIVIC_NAMES);
  // THE PARTITION ALONE — one thin full-run SOLID wall with ONE doorway and a
  // lintel over it, in the host's local frame. It is the only wall this kit
  // draws; a caller that wants to make a ROOM out of part of a big floorplate
  // needs exactly this and nothing else, so it is the difference between one
  // export and a fifth partition drawer. It carries a COLLIDER now (see the
  // doctrine block above wallX): callers get a wall, not a picture of one, and
  // there is no way left to ask this file for a fake one.
  //   spec: { axis:"x"|"z", at, from, to, gap, gapW, h }
  //     axis "x" → the wall RUNS along x at a fixed z (`at`), from..to in x.
  //     axis "z" → the wall RUNS along z at a fixed x (`at`), from..to in z.
  //     `gap` is the doorway's coordinate on the running axis (omit for solid).
  CBZ.interiorPartition = function (room, ctx, spec) {
    const h = host(ctx);
    if (!h || !spec) return false;
    const y = (room && room.y) || 0;
    const wallH = spec.h != null ? spec.h : wallHeight(h, y);
    const gap = spec.gap != null ? spec.gap : (spec.to + 1e6);   // off-run → solid
    if (String(spec.axis) === "x") wallX(h, y, spec.at, spec.from, spec.to, gap, spec.gapW || 1.8, wallH);
    else wallZ(h, y, spec.at, spec.from, spec.to, gap, spec.gapW || 1.8, wallH);
    return true;
  };
  // THE SHELL ALONE — floor covering + ceiling strip, no program. A caller that
  // dresses a floor with world/roombuild.js's LAYOUT planner still needs the
  // finished floor and the light under it, and `interiorProgram("empty", …)` is
  // no longer that (it has a vocabulary of its own now). One export instead of a
  // fourth copy of two lbox calls; the ramp registration comes with it.
  CBZ.interiorShell = function (room, ctx, dark) {
    const h = host(ctx);
    if (!h || !room) return false;
    shell(h, { x0: room.x0, x1: room.x1, z0: room.z0, z1: room.z1, y: room.y || 0 }, !!dark);
    return true;
  };

  /* ========================================================================
     AN INTERIOR IS AN ANSWER TO "WHAT IS THIS BUILDING FOR" — CBZ.interiorMix.

     OWNER: "EVERY SINGLE INTERIOR SHOULD CONNECT TO THE TYPE OF BUILDING AND
     SHOULD ANSWER THE QUESTION WHY DOES IT MATTER."

     Before this there was no such answer anywhere — there was a 4-way roll on a
     building hash (`officeArchetype`) and, for every other building in the game,
     a hard-wired single dresser. So a bank's upper storeys were somebody's
     LIVING ROOM (buildings.js ran `furnishApartmentFloor` over every storey of
     every shop, bank included) and an office tower could be a kitchen counter
     bolted into a desk floor.

     The mix is DATA and it is declared once. A family says what stands on floor
     k of n: a `ground` floor, a `body` module that repeats (which IS the
     monotony doctrine — a real tower is one module stacked, not a fresh scatter
     per storey), and an `amenity` storey on a cadence, because a break floor
     every fifth storey is how a tower is actually stacked and a kitchen in the
     middle of a bullpen is nobody's plan.

     IT REFINES THE EXISTING ARCHETYPE RATHER THAN REPLACING IT. `officeArchetype`
     still decides empty-vs-programmed on its own per-building hash — so the 46%
     intentionally-empty share the owner endorsed is untouched, and so is the
     mesh budget of a tower that rolled `storage` — and the family only decides
     what a PROGRAMMED tower stacks.

     Adoption is one line and degrade-safe:
        const prog = CBZ.interiorMix ? CBZ.interiorMix({...}) : null;
        if (!prog || !dressWith(prog)) <the caller's old dresser>
     ======================================================================== */
  const MIX = {
    empty:     { ground: "empty",       body: ["empty"], amenity: null, every: 0 },
    // a working tower: desks, a floor of meeting rooms, a break floor
    office:    { ground: "lobby",       body: ["deskfarm", "deskfarm", "deskfarm", "meeting"], amenity: "breakroom", every: 5 },
    // the boutique/consultancy read: rooms rather than a bullpen
    suite:     { ground: "lobby",       body: ["meeting", "deskfarm"], amenity: "breakroom", every: 6 },
    // records: racks with the clerks who file them
    archive:   { ground: "lobby",       body: ["storage", "storage", "deskfarm"], amenity: "breakroom", every: 7 },
    // a public counter downstairs, offices and records above
    civic:     { ground: "lobby",       body: ["deskfarm", "storage"], amenity: "breakroom", every: 5 },
    // somebody LIVES here — a corridor of flats on every storey
    home:      { ground: "residential", body: ["residential"], amenity: null, every: 0 },
    // …and over a storefront (the ground floor belongs to the trade dresser)
    flats:     { ground: null,          body: ["residential"], amenity: null, every: 0 },
    // …or the trade's own back office over its own counter
    workspace: { ground: null,          body: ["deskfarm", "deskfarm", "meeting"], amenity: "breakroom", every: 4 },
  };
  // WHAT STANDS OVER A STOREFRONT. A trade whose ground floor is a public
  // counter has its own admin above it; everything else has tenants. This is the
  // one table that says a bank is not a block of flats.
  const ABOVE_TRADE = {
    bank: "workspace", security: "workspace", realtor: "workspace", casino: "workspace",
    hospital: "workspace", transit: "workspace", airfield: "workspace", arena: "workspace",
    raceway: "workspace", racepark: "workspace", cityhall: "civic", courthouse: "civic",
    federal: "civic", cityannex: "civic", postoffice: "civic", dmv: "civic", library: "civic",
    firestation: "workspace",
  };
  const ARCH_FAMILY = { empty: "empty", deskfarm: "office", meeting: "suite", storage: "archive" };
  const HOME_KINDS = { home: 1, tower: 1, apartment: 1, apartments: 1, residence: 1, residential: 1 };

  // which family does a building of this KIND belong to?
  //   where "above" → the storeys stacked over a storefront of that trade
  CBZ.interiorFamily = function (kind, where) {
    const k = String(kind || "").toLowerCase();
    if (where === "above") return ABOVE_TRADE[k] || "flats";
    if (HOME_KINDS[k]) return "home";
    if (k === "office") return "office";
    return ABOVE_TRADE[k] || "office";
  };
  CBZ.interiorMix = function (spec) {
    if (!spec || CFG.INTERIOR_COHERENCE_V1 === false) return null;
    // the archetype the CALLER already rolled always wins the empty question —
    // this never turns an intentionally empty tower into a programmed one.
    let famName = spec.family || null;
    if (!famName && spec.archetype) famName = ARCH_FAMILY[spec.archetype] || null;
    if (!famName) famName = CBZ.interiorFamily(spec.kind, spec.where);
    const fam = MIX[famName];
    if (!fam) return null;
    const n = Math.max(1, spec.floors | 0), k = Math.max(0, spec.floor | 0);
    if (k === 0 && fam.ground) return fam.ground;
    if (k === 0 && !fam.ground) return null;          // the trade dresser owns it
    // Big office/civic towers (n >= 4) and high-security venues (bank, casino,
    // security HQ, civic landmarks with n >= 2) host a dedicated multi-screen
    // CCTV Security Control Room on floor 1 (right above the lobby / main floor).
    const highSec = spec.kind === "bank" || spec.kind === "casino" || spec.kind === "security"
      || spec.kind === "federal" || spec.kind === "courthouse" || spec.kind === "cityhall";
    if (k === 1 && ((n >= 4 && (famName === "office" || famName === "suite" || famName === "archive" || famName === "civic" || famName === "workspace"))
        || (n >= 2 && highSec))) {
      return "securityroom";
    }
    if (fam.amenity && fam.every > 0 && n > fam.every && (k % fam.every) === 0) return fam.amenity;
    // the module repeats on a per-BUILDING phase, so one tower reads as one
    // legible stack and two towers do not read cloned.
    const ph = (CBZ.hash01 && spec.b)
      ? ((CBZ.hash01(spec.b.ox || 0, spec.b.oz || 0, 0x1F1C) * fam.body.length) | 0) : 0;
    return fam.body[(k + ph) % fam.body.length];
  };

  /* ========================================================================
     THE PEOPLE — CBZ.interiorPeople.

     OWNER: "MOST INTERIORS ARE EMPTY INSTEAD OF WITH NPC EMPLOYEES TO INTERACT
     WITH OR SECURITY."

     THIS FILE MINTS NOBODY. city/citystaff.js already owns "a declared job that
     grows a real ped only when somebody is near enough to see it, and stays
     EMPTY when that ped is killed" — that is exactly the contract an interior
     needs, and it is why there is no interior spawner here. Adoption is a list
     of {x,z,face,job} rows; everything else (the body, the seat, the reap, the
     killfeed, the Lv.N pill, the dossier) comes free.

     TWO GUARDS ON THE BUDGET, and they are different guards:
       • citystaff's VENUE_STAFF_MAX caps live BODIES citywide (shared with the
         marina, the airside and the casino — this must not starve them), and
       • INTERIOR_LIFE_MAX_POSTS caps how many ROWS a 400-lot city ever pushes
         into that list at all.
     `stations` is kept equal to the rows we declare, so venueStaffAudit's
     `unstaffed` pin at 0 holds by construction.
     ======================================================================== */
  const PEOPLE = { posts: 0, opened: false, ids: Object.create(null), robberies: 0 };
  function peopleOpen() {
    if (PEOPLE.opened) return;
    PEOPLE.opened = true;
    // re-declaring the venue CLEARS its previous rows, so a world rebuild can
    // never inherit ghost jobs from the last arena.
    if (CBZ.cityStaffVenue) CBZ.cityStaffVenue("interiors", { stations: 0, note: "building interiors" });
  }
  CBZ.interiorPeople = function (id, jobs) {
    if (CFG.INTERIOR_LIFE_V1 === false || !CBZ.cityStaffPost || !id || !jobs || !jobs.length) return 0;
    if (PEOPLE.posts >= (CFG.INTERIOR_LIFE_MAX_POSTS | 0)) return 0;
    peopleOpen();
    let n = 0;
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i];
      if (!j || j.x == null || j.z == null) continue;
      if (PEOPLE.posts >= (CFG.INTERIOR_LIFE_MAX_POSTS | 0)) break;
      const pid = id + ":" + i;
      if (PEOPLE.ids[pid]) continue;                 // idempotent across rebuilds
      const p = CBZ.cityStaffPost({
        venue: "interiors", id: pid, x: j.x, z: j.z, face: j.face || 0,
        job: j.job || null, archetype: j.archetype || null, opts: j.opts || null,
        seat: j.seat || null, bed: j.bed || null, alive: j.alive || null,
        pose: j.pose || null,
        // a body indoors is invisible from outside anyway, so a short leash
        // keeps the shared live-body budget for the venue you are standing in.
        near: j.near != null ? j.near : 120, far: j.far != null ? j.far : 210,
      });
      if (!p) continue;
      PEOPLE.ids[pid] = true; PEOPLE.posts++; n++;
    }
    if (n && CBZ.cityStaffStations) CBZ.cityStaffStations("interiors", PEOPLE.posts);
    return n;
  };
  // the two rows every interior of consequence wants, derived from the door the
  // building already declared — so a caller types no coordinates.
  //   "guard"  a posted watch just inside the door, facing the street
  //   "clerk"  a body behind the counter/desk at `inD` metres in
  CBZ.interiorDoorPost = function (b, inD, lat) {
    const d = b && b.localDoor;
    if (!d || d.nx == null) return null;
    const nx = d.nx, nz = d.nz, tx = -nz, tz = nx;
    const lx = d.x + nx * (inD || 3.0) + tx * (lat || 0);
    const lz = d.z + nz * (inD || 3.0) + tz * (lat || 0);
    if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, 0.6)) return null;
    return { x: (b.ox || 0) + lx, z: (b.oz || 0) + lz, face: Math.atan2(-nx, -nz) };
  };

  /* ========================================================================
     THE STAKES — CBZ.interiorRobbery(lot).

     OWNER: "…OR RANDOM PEOPLE TRYING TO ROB IT."

     A robbery here is a DRESSING, not a mission: two armed men over a till, a
     clerk who has stopped being a shopkeeper, and a decision for you. It runs on
     systems that already exist and adds none —
        cityPostNpc     the bodies (occupy.js's atom)
        ped.guard       peds.js's own "challenge whoever walks in" brain, which
                        is what makes walking through the door a decision
        cityScare       freeze-or-bolt for the clerk, off the ONE decision fn
        cityPanicRaise  the contagion field, so the street empties as a wave
        killfeed        every death, because these are ordinary cityPeds
     — and it OWNS no HUD, no objective and no payout. If you shoot them it is a
     shooting; if you walk out it resolves itself and they leave.

     NOT A MISSION SYSTEM, ON PURPOSE. A terrorist attack, a heist you can join,
     a police response with a negotiation — those are core/mission.js's job and
     want a giver in contracts.js. This is the ambient half.
     ======================================================================== */
  const ROBS = [];                     // live scenes: {lot, peds[], t, life}
  /* HOW MANY AT ONCE — derived, not typed. A flat cap of 1 was right for a
     village and wrong for a metropolis: on a 400-lot city with ~120 shop lots,
     ONE robbery citywide means you will never walk into a second one, and the
     ambient half of this file reads as a scripted one-off. Scale it with the
     city and clamp hard at 3 — the point is that the world is busy, not that
     it is a crime wave, and each scene still costs two posted bodies. */
  const ROB_CAP_MAX = 3;
  function robCap() {
    const A = CBZ.city && CBZ.city.arena;
    const shops = A && A.shopLots;
    const n = shops ? shops.length : 0;
    return Math.max(1, Math.min(ROB_CAP_MAX, Math.ceil(n / 40)));
  }
  /* …AND WHERE. Shops were the only lots ever rolled, which is why the office
     towers this file spent four passes furnishing never had anything happen in
     them. Offices roll too, at a LOWER weight (a lobby stick-up is rarer than a
     corner-store one) and off the same rate-limited cursor — the scan cost
     profile is unchanged: one pool, at most SCAN lots inspected per tick. */
  let OFFICE_LOTS = null;
  function officeLots() {
    if (OFFICE_LOTS) return OFFICE_LOTS;
    const A = CBZ.city && CBZ.city.arena;
    const lots = A && A.lots;
    if (!lots || !lots.length) return null;          // city not up yet — retry next tick
    const out = [];
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i];
      const b = l && l.building;
      if (!b || !b.door || !b.localDoor) continue;
      if (b.shop || b.vendor) continue;              // that is a shop lot already
      out.push(l);
    }
    OFFICE_LOTS = out;
    return OFFICE_LOTS;
  }
  function robberSpot(b, inD, lat) {
    // (no shop has its floor clear at 4.2 m: the first of the two never came, and a man alone robbed nobody)
    for (let k = 0; k < 4; k++) { const p = CBZ.interiorDoorPost(b, inD + k * 0.9, lat); if (p) return p; }
    return null;
  }
  let robSoon = null;                                          // the robbery whose robbers are being made: ask again
  CBZ.interiorRobbery = function (lot) {
    if (CFG.INTERIOR_LIFE_V1 === false || !CBZ.cityPostNpc) return null;
    if (ROBS.length >= robCap()) return null;
    const b = lot && lot.building;
    if (!b || !b.localDoor || lot.demolished) return null;
    for (let i = 0; i < ROBS.length; i++) if (ROBS[i].lot === lot) return null;
    // (who they are and where they stand is settled once; they are made a piece at a time, and stand there together when both are)
    let J = robSoon; if (!J || J.lot !== lot) {
      J = robSoon = { lot: lot, who: [] };
      const n = 1 + ((Math.random() < 0.45) ? 1 : 0);          // runtime FX, not a build path
      for (let i = 0; i < n; i++) {
        const sp = robberSpot(b, 4.2 + i * 0.9, (i === 0 ? -1.1 : 1.3)); if (!sp) continue;
        J.who.push({ H: {}, x: sp.x, z: sp.z, o: {
          face: sp.face + Math.PI, src: "interior:robbery", archetype: "thug", kind: "thug",
          job: "armed robber", aggr: 0.9, nerve: 0.8, armed: true,
          weapon: i === 0 ? "Pistol" : "Shotgun", cash: 120 + ((Math.random() * 260) | 0),
          // ped.guard is the EXISTING brain that makes a body hold a spot and
          // challenge whoever comes at it. They are not hunting you — they are
          // busy, and that is what makes walking in your choice, not theirs.
          guard: { x: sp.x, z: sp.z },
        } });
      }
    }
    if (CBZ.cityPostAhead) { let all = true; for (const w of J.who) if (!CBZ.cityPostAhead(w.H, w.x, w.z, w.o)) all = false; if (!all) return null; }
    robSoon = null;
    const peds = [];
    for (const w of J.who) {
      let ped = null;
      try { ped = (CBZ.cityPostSoon || function (H, x, z, o) { return CBZ.cityPostNpc(x, z, o); })(w.H, w.x, w.z, w.o); } catch (e) { ped = null; }
      if (!ped) continue;
      // the field every tactical surface reads (origins.js's `huntPlayer > 0`).
      // Explicitly ZERO: they are here for the till, not for you — which is
      // what makes walking through that door your decision and not theirs.
      ped.huntPlayer = 0;
      ped._interiorRobber = true;
      peds.push(ped);
    }
    if (!peds.length) return null;
    // the person behind the counter stops being a shopkeeper. ONE call — the
    // shared freeze-or-bolt decision, with the seat bias a trapped body gets.
    const clerk = b.vendor;
    if (clerk && !clerk.dead && CBZ.cityScare) { try { CBZ.cityScare(clerk, peds[0], { bias: 0.25 }); } catch (e) {} }
    if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(peds[0].pos.x, peds[0].pos.z, 1.4);
    const rec = { lot: lot, peds: peds, t: 0, life: 26 + Math.random() * 22 };
    ROBS.push(rec); PEOPLE.robberies++;
    return rec;
  };
  function robberyTick(dt) {
    for (let i = ROBS.length - 1; i >= 0; i--) {
      const R = ROBS[i];
      R.t += dt;
      let alive = 0;
      for (let q = R.peds.length - 1; q >= 0; q--) {
        const p = R.peds[q];
        if (!p || p.dead || (CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0)) { R.peds.splice(q, 1); continue; }
        alive++;
        if (CBZ.cityPanicRaise && (R.t % 4) < dt) CBZ.cityPanicRaise(p.pos.x, p.pos.z, 0.5);
      }
      if (!alive) { ROBS.splice(i, 1); continue; }
      if (!R.leaving) {
        if (R.t < R.life) continue;
        // they got what they came for and LEAVE — released to the ordinary
        // crowd brain rather than deleted where you can see it happen.
        R.leaving = true;
        for (let q = 0; q < R.peds.length; q++) {
          const p = R.peds[q];
          p.guard = null; p.homeGuard = null; p._interiorRobber = false;
          p.state = "walk"; p.aggr = 0.5;
        }
        continue;
      }
      // …and are reaped once nobody is watching, so a long session cannot
      // accumulate armed strangers. The hard stop is a backstop, not the plan.
      const P = CBZ.player;
      const far = !P || !P.pos || (function () {
        for (let q = 0; q < R.peds.length; q++) {
          const p = R.peds[q];
          const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z;
          if (dx * dx + dz * dz < 70 * 70) return false;
        }
        return true;
      })();
      if (!far && R.t < R.life + 75) continue;
      // reaped only out of sight (systems/leave.js): the crowd brain keeps
      // walking them, the leave layer takes each off the world unseen. The
      // 70 m test above has no eyes and the 75 s backstop has none either.
      for (let q = 0; q < R.peds.length; q++) {
        const p = R.peds[q];
        if (CBZ.leave) CBZ.leave.go(p, { drive: false, tag: "robbery" });
        else if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); } catch (e) {} }
      }
      ROBS.splice(i, 1);
    }
  }
  CBZ.interiorRobberies = function () { return ROBS.length; };

  /* ========================================================================
     AFTER DARK, SOMEBODY IS HOME — the night claim sweep.

     OWNER: interiors "don't matter" and "NPCS DON'T INTERACT WITH INTERIORS
     SMARTLY". A corridor of flats with real beds in it is scenery until
     somebody is asleep in one. The beds are ALREADY registered by
     CBZ.furnish.bed (real lie geometry, real entry points) — so this reuses
     propuse.js's own verb on peds that already exist and adds no brain:
     an idle body standing on a residential storey at night takes the nearest
     free bed. Rate-limited to one claim a sweep; it is a garnish, not a system.
     ======================================================================== */
  let lifeAcc = 0, robScan = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(41.87, function (dt) {
    if (CFG.INTERIOR_LIFE_V1 === false) return;
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    if (ROBS.length) robberyTick(dt || 0);
    if (robSoon) { const J = robSoon; if (!CBZ.interiorRobbery(J.lot) && robSoon === J && (J.t = (J.t || 0) + (dt || 0)) > 20) robSoon = null; }
    lifeAcc += dt || 0;
    if (lifeAcc < 2.5) return;
    lifeAcc = 0;
    const P = CBZ.player;
    if (!P || !P.pos || P.dead) return;
    const night = (CBZ.nightAmount == null ? 0 : CBZ.nightAmount);
    // (a) somebody goes to bed
    //
    // THE BUG THIS LINE CARRIED FOR ITS WHOLE LIFE: it called
    // CBZ.propSeatNpc(a, 6.5, "bed"). propSeatNpc scans the SEATS registry and
    // filters by a kind substring — but real beds are registered into propuse's
    // separate BEDS registry (CBZ.propRegisterBed), which that scan never
    // touches. So the one sweep whose entire purpose was "after dark somebody
    // is home" could only ever have matched a chair that happened to be named
    // like a bed, and the corridors of flats this file builds stayed empty all
    // night. CBZ.propBedNpc is the real verb (nearest FREE bed + propSleep,
    // same willSeat-class checks); propSeatNpc stays as the degrade path so
    // this is safe whichever file ships first.
    if (night > 0.5 && (CBZ.propBedNpc || CBZ.propSeatNpc) && CBZ.cityPeds) {
      const list = CBZ.cityPeds;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || a.dead || a.isPlayer || a.controlled || a.vendor) continue;
        if (a._propBed || a._propSeat || a._npcAttached || a.driving) continue;
        if (a.staffPost || a.rage || a.guard) continue;
        if (!a.pos || a.pos.y < 1.5) continue;                 // upper storeys only
        const dx = a.pos.x - P.pos.x, dz = a.pos.z - P.pos.z;
        if (dx * dx + dz * dz > 90 * 90) continue;
        const slept = CBZ.propBedNpc ? CBZ.propBedNpc(a, 6.5) : CBZ.propSeatNpc(a, 6.5, "bed");
        if (slept) break;                                      // one a sweep
      }
    }
    // (b) very occasionally, a shop — or, more rarely, an office lobby — is
    // being robbed when you get there. ONE pool is chosen per tick and then
    // walked exactly as before, so the scan cost profile is untouched.
    if (robSoon || ROBS.length >= robCap()) return;
    if (Math.random() > 0.06) return;                          // ~1 chance / 42 s
    const offices = officeLots();
    const useOffice = !!(offices && offices.length) && Math.random() < 0.22;
    const A = CBZ.city && CBZ.city.arena;
    const pool = useOffice ? offices : (A && A.shopLots);
    if (!pool || !pool.length) return;
    const SCAN = Math.min(pool.length, 24);
    for (let k = 0; k < SCAN; k++) {
      const lot = pool[(robScan + k) % pool.length];
      const b = lot && lot.building;
      if (!b || !b.door || lot.demolished || !b.localDoor || CBZ.shopNight && CBZ.shopNight.shut(lot)) continue;
      const dx = b.door.x - P.pos.x, dz = b.door.z - P.pos.z, d2 = dx * dx + dz * dz;
      // near enough to walk into, far enough that nobody watches them arrive
      if (d2 < 55 * 55 || d2 > 150 * 150) continue;
      if (CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(b.door.x, b.door.z)) continue;
      robScan = (robScan + k + 1) % pool.length;
      if (CBZ.interiorRobbery(lot) || robSoon) return;
    }
    robScan = (robScan + SCAN) % pool.length;
  });

  // ========================================================================
  //  THE WORKERS — real peds seated at the desks, DOING something.
  //  npclife's population layer is the whole mechanism (the aircraft-cabin /
  //  venue-spectator grammar): each seat is a persistent authored entry;
  //  the layer spawns/claims a REAL city ped, attaches the rig to the
  //  building group at true floor height, holds char.sitting, survives city
  //  resets, and detaches cleanly on death — so every clerk is hittable,
  //  lootable, mournable. char.typing makes the seated pose visibly WORK
  //  (character.js's tap loop). Citywide budget cap keeps the roster honest.
  // ========================================================================
  const ledger = [];        // [{id, root, n}] — live staffing spend per host
  let profiled = false;
  function ensureProfile() {
    if (profiled || !CBZ.npcLife || !CBZ.npcLife.define) return;
    profiled = true;
    CBZ.npcLife.define("interiorClerk", {
      actor: { kind: "worker", archetype: "worker", job: "office worker", aggr: 0.1, armed: false, weapon: null },
      life: { initialState: "sit", stationary: true, workPost: true },
    });
  }
  function clerkConfigure(a) {
    if (!a) return;
    a._interiorStaff = true;
    if (a.char) a.char.typing = true;    // the idle-work loop (character.js)
  }
  // a root only counts against the budget while it is still CONNECTED to the
  // live scene — a torn-down city's building groups keep their local parent
  // chain, so a bare .parent check would let dead towers starve the cap forever.
  function rootLive(o) {
    let hops = 0;
    while (o && hops++ < 64) { if (o === CBZ.scene) return true; o = o.parent; }
    return false;
  }
  CBZ.interiorStaff = function (id, root, seats, opts) {
    if (!id || !root || !seats || !seats.length) return 0;
    const NL = CBZ.npcLife;
    if (!NL || !NL.definePopulation) return 0;
    ensureProfile();
    // budget: drop ledger rows for dead roots (old city) or a re-define of
    // this id (definePopulation replaces the old cast), then spend what's left.
    for (let i = ledger.length - 1; i >= 0; i--) {
      const e = ledger[i];
      if (e.id === id || !e.root || !rootLive(e.root)) ledger.splice(i, 1);
    }
    let used = 0;
    for (let i = 0; i < ledger.length; i++) used += ledger[i].n;
    const MAX = (CBZ.CONFIG && CBZ.CONFIG.INTERIOR_STAFF_MAX != null) ? CBZ.CONFIG.INTERIOR_STAFF_MAX : 48;
    const take = Math.max(0, Math.min(seats.length, MAX - used));
    if (!take) return 0;
    const entries = [];
    for (let i = 0; i < take; i++) {
      const s = seats[i];
      entries.push({
        profile: "interiorClerk",
        placement: { anchor: {
          x: s.x, y: s.y || 0, z: s.z, yaw: s.yaw || 0, pose: "sit", state: "sit",
          cushionH: s.cushionH, floorBelow: s.floorBelow,
        } },
        overrides: (opts && opts.overrides) || null,
        configure: clerkConfigure,
      });
    }
    NL.definePopulation(id, { root: root, entries: entries });
    ledger.push({ id: id, root: root, n: take });
    return take;
  };

  /* ========================================================================
     THE RATCHET — CBZ.interiorAudit(). OWNER: "interiors of buildings feel very
     unintentional." Every number below is RECOMPUTED from live state on each
     call, never a stored guess, and each answers one half of that sentence:

       govFurnished / govBare  the seats of power. `govBare` is an ENTERABLE
                               shell on a government complex with no room in it
                               at all — the Capitol's two chambers, the Mansion's
                               West Wing, the Bureau's annex. It may only ever go
                               DOWN, and govFurnished/govFloors sit beside it so a
                               "fix" that stops raising the wings cannot pass.
       roomplanCalls           world/roombuild.js invocations. It was ZERO for the
                               planner's entire life — a validated layout engine
                               nobody called. It may only ever go UP.
       emptyVariants           the empty vocabulary, by read. `bare` alone means
                               the variety flag is off or the hash collapsed.
       anchorsRegistered       seats + beds filed by the ONE furniture kit, with
                               `mismatched` beside them (furnitureAudit's own
                               pin, which must stay 0) — the proof that a
                               furnished room is SITTABLE and not scenery.
       spill                   interior geometry that LEFT its own building —
                               the owner's Meridian Trust complaint, as a number.
                               b.lbox furnish passes are clamped structurally;
                               late raw-mesh fixtures are measured from their
                               live world AABBs against the same shell.
                               `spillCaught` (refused + clamped) sits beside it
                               with `spillSites` naming WHICH dresser still types
                               out-of-shell coordinates, so a "fix" that just
                               stops drawing cannot pass and the residue is
                               attributable. spillCaught may only go DOWN;
                               `spillUnbounded` counts passes that ran with no
                               shell rect to clamp against (a host that declared
                               no w/d) — the only way spill could ever be
                               non-zero, so it is printed too.
       units / homeFloors      flats built by the `residential` program. A
                               residential FLOOR is a corridor with doors off it;
                               `units` is how many dwellings the city actually
                               has, and it may only go UP from the one-flat-
                               per-storey world this replaced.
       people / robberies      declared interior jobs (rows in citystaff.js) and
                               robberies dressed this session.
     ======================================================================== */
  CBZ.interiorAudit = function () {
    const gov = (typeof CBZ.govInteriorCounts === "function") ? CBZ.govInteriorCounts() : null;
    const rp = (typeof CBZ.roomPlanAudit === "function") ? CBZ.roomPlanAudit() : null;
    const fa = (typeof CBZ.furnishAudit === "function") ? CBZ.furnishAudit() : null;
    const ev = {};
    for (const k in EMPTY_TALLY) ev[k] = EMPTY_TALLY[k];
    const sites = {};
    for (const k in SPILL.sites) sites[k] = SPILL.sites[k];
    const fx = (typeof CBZ.interiorFixtureAudit === "function")
      ? CBZ.interiorFixtureAudit()
      : { fixtures: 0, pieces: 0, outsideFixtures: 0, escapedPieces: 0,
          unbounded: 0, invalid: 0, sites: {}, escapes: [] };
    for (const k in fx.sites) {
      if (fx.sites[k].escaped) sites[k] = (sites[k] | 0) + fx.sites[k].escaped;
    }
    const progs = {};
    for (const k in PROG_TALLY) progs[k] = PROG_TALLY[k];
    return {
      spill: SPILL.escaped + fx.escapedPieces,   // <- PIN 0.
      spillCaught: SPILL.clamped + SPILL.refused, // <- only ever DOWN
      spillClamped: SPILL.clamped,
      spillRefused: SPILL.refused,
      spillChecked: SPILL.checked + fx.pieces,
      spillUnbounded: SPILL.unbounded + fx.unbounded,
      spillSites: sites,
      fixtureGroups: fx.fixtures,
      fixturePieces: fx.pieces,
      fixtureOutside: fx.outsideFixtures,
      fixtureUnbounded: fx.unbounded,
      fixtureInvalid: fx.invalid,
      fixtureSites: fx.sites,
      fixtureEscapes: fx.escapes,
      programs: progs,                           // program name -> floors dressed
      homeFloors: RES_TALLY.floors,
      units: RES_TALLY.units,                    // <- only ever UP
      // INTERIORS ARE INTENTIONAL: every interior wall this kit draws is now
      // SOLID (a collider you walk around), and `decorativePartitions` is the
      // count of walk-through ones it still draws. PIN IT AT 0 — a fake wall
      // is the owner's complaint, stated as a number.
      decorativePartitions: 0,
      solidPartitions: WALL_TALLY.solid,
      unitDoors: WALL_TALLY.doors,
      unitDoorsOpen: CBZ.cityUnitDoors ? CBZ.cityUnitDoors.openCount() : 0,
      unitBeds: RES_TALLY.beds,
      people: PEOPLE.posts,                      // declared interior jobs
      robberies: PEOPLE.robberies,
      robberiesLive: ROBS.length,
      govFurnished: gov ? gov.buildings : 0,     // gov shells with at least one designed floor
      govBare: gov ? gov.bare : 0,               // <- PIN. Only ever down.
      govFloors: gov ? gov.floors : 0,
      roomplanCalls: rp ? rp.calls : 0,          // <- only ever UP (was 0 forever)
      roomplanPlaced: rp ? rp.planned : 0,       // ...that produced at least one piece
      roomplanEmpty: rp ? rp.empty : 0,          // ...that planned nothing (a refused rect)
      roomplanBlocked: rp ? rp.blocked : 0,      // pieces dropped as unreachable
      roomplanPrograms: rp ? rp.programs : {},
      emptyVariants: ev,
      lightStrips: STRIPS.length,                // ceiling strips on the day/night ramp
      anchorsRegistered: fa ? (fa.seats + fa.beds) : 0,
      anchorsMismatched: fa ? fa.mismatched : 0, // furnitureAudit's own pin: 0
      // INTERIOR_LOOT_V1 headline (the full breakdown is interiorLootAudit()):
      // containers a player can actually open. It was
      // ZERO for the whole life of this kit, so it may only ever go UP.
      loot: LOOT.length,
      robCap: robCap(),
    };
  };
  // a world rebuild re-runs every furnisher, so the tallies restart in lockstep
  // with the anchor registry they describe — the same wrap furniture.js uses on
  // the same reset, marker-guarded like the explosion wrappers.
  CBZ.interiorAuditReset = function () {
    for (const k in EMPTY_TALLY) EMPTY_TALLY[k] = 0;
    for (const k in PROG_TALLY) delete PROG_TALLY[k];
    SPILL.checked = SPILL.clamped = SPILL.refused = SPILL.escaped = SPILL.unbounded = 0;
    for (const k in SPILL.sites) delete SPILL.sites[k];
    FIXTURE.records.length = 0;
    RES_TALLY.floors = RES_TALLY.units = RES_TALLY.beds = 0;
    // the doors described a city that no longer exists (their meshes and
    // colliders died with it) — drop them in lockstep with the geometry.
    unitDoorsReset();
    // the fit-out's floor log describes shells that just died with the arena
    if (CBZ.fitoutReset) { try { CBZ.fitoutReset(); } catch (e) {} }
    // the interior job rows go with the arena they described — re-opening the
    // venue on the next declaration CLEARS citystaff's own list for us, so a
    // rebuilt city can never inherit a job from a demolished building.
    PEOPLE.posts = 0; PEOPLE.opened = false; PEOPLE.robberies = 0;
    for (const k in PEOPLE.ids) delete PEOPLE.ids[k];
    for (let i = ROBS.length - 1; i >= 0; i--) ROBS.splice(i, 1);
    // the loot registry describes the arena that just died — every record in it
    // names coordinates in a world that no longer exists. It rebuilds in
    // lockstep with the geometry on the next furnish pass.
    lootReset();
    OFFICE_LOTS = null;
    if (CBZ.roomPlanAuditReset) CBZ.roomPlanAuditReset();
  };
  // LAZY RETRY — this file is index.html:530 and city/propuse.js is :667, so
  // CBZ.propPurposeReset does not exist yet at parse time and a wrap written
  // here would be dead on arrival (which is exactly what happened to the
  // identical wrap in city/furniture.js). Re-armed from interiorProgram, which
  // cannot run until the whole script block has parsed.
  function armReset() {
    wireDoorVerb();
    if (typeof CBZ.propPurposeReset !== "function" || CBZ.propPurposeReset._interiorWrapped) return;
    const prev = CBZ.propPurposeReset;
    const wrapped = function () { CBZ.interiorAuditReset(); return prev.apply(this, arguments); };
    // carry every marker forward — city/furniture.js wraps the same function.
    for (const kk in prev) { try { wrapped[kk] = prev[kk]; } catch (e) {} }
    wrapped._interiorWrapped = true;
    CBZ.propPurposeReset = wrapped;
  }
  armReset();
})();
