/* ============================================================
   city/fitout.js — THE WALK-IN FIT-OUT.

   OWNER: "building interiors and layouts, and customizability, but mostly
   interiors and layouts ... and really thinking about the LOGIC of Gang Life."

   THE SPLIT. A city this size cannot hold a finished interior behind every
   window: the load-weight wave measured 1.3 GB of geometry and the phone kills
   the tab at half that. So an interior is built in TWO passes that share ONE
   plan:

     EAGER (world build, merged into core/batch.js's buckets, forever):
       the architecture you can see from the street and the anchors the sim
       needs while you are elsewhere. Floor plates, corridor + party walls,
       locked unit doors, a bed a resident sleeps in, desk rows, counters.
       interior_programs.js / buildings.js own this and DECLARE every floor to
       this file (CBZ.fitoutDeclare) so there is one answer to "what is
       floor 3 of this building".

     LAZY (this file, only the building you are in or at the door of):
       the fit-out an architect's drawing implies and a lived-in room adds —
       finished floors (oak, carpet tile, ceramic, vinyl, stained slab),
       bathrooms with walls you walk round, kitchens with a sink under the
       window and a fridge by the door, bedrooms behind a partition, a
       stockroom behind a shop counter, a gang's count room, the clutter of
       who lives there, and ceiling fixtures whose light is BAKED into the
       vertex colours so a room has pools of light without a single extra
       real light (r128 recompiles every material when the light count
       changes). Built a floor per tick as you approach, merged into ~8 draw
       calls a building, freed the moment you walk away.

   WHY ONE FILE AND NOT A PARALLEL SYSTEM. Everything drawn here goes through
   the SAME furniture vocabulary (CBZ.furnish) with a box callback that lands
   in this file's merge buckets instead of b.lbox — so a chair is the same
   chair, it registers the same propuse seat (propuse dedupes by coordinate,
   so a rebuild re-files nothing), and loot goes into the SAME container
   registry interior_programs.js owns (CBZ.interiorLootRegister).

   PLANNERS. A planner is `fn(B, floor)` registered per program name with
   CBZ.fitoutPlan(name, fn); city/fitout_plans.js holds the architecture.
   B is the per-floor builder documented at `makeBuilder` below.

   CUSTOMIZABILITY. CBZ.interiorFurnish (bottom of file) — rooms, slots and a
   catalogue of real pieces for a property the player OWNS; placements are
   drawn by this same builder on the next fit-out of that floor, persist in
   localStorage, and are what realestate / build mode call. See its header.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.onUpdate) return;
  const THREE = window.THREE;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  // ---- tunables ------------------------------------------------------------
  /* WHEN A ROOM STANDS (metres outside the footprint). The glass shows it from VEIL.far in (city/interiorlight.js); past
     that the window is its painting. So it must be whole by then, and is begun so much earlier as he is quick (R_MAKE, and
     the two and a half seconds before him, below); it goes only where the painting is back in the window. A phone holds
     twelve houses' rooms, three to six megabytes of corners; it held two, nine metres off, and one watched them being made. */
  const VEIL = CBZ.roomVeil || (CBZ.isMobileDevice ? { near: 26, far: 34 } : { near: 40, far: 52 });
  const R_MAKE = VEIL.far + 7;
  const R_OUT = VEIL.far + 15;                        // …and at which it is freed again (hysteresis)
  const MAX_SITES = CBZ.isMobileDevice ? 12 : 20;     // buildings fitted out at once
  const TICK = 0.25;       // s between looks round
  const FLOOR_SPAN = 1;    // floors above/below yours that are kept built
  const _noopRaycast = function () {};

  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.5; }

  /* ========================================================================
     1. THE FLOOR LOG — what each floor of each building IS.
     ======================================================================== */
  const SITES = new Map();           // key -> site
  /* WHERE THEY STAND, by squares of 48 m: a house is filed when it is declared and taken out when it goes. (Every new house
     had the whole country filed again at the next look round, thousands of them, while one drove and a town was being built.) */
  let GRID = new Map(), FRESH = [];
  const cellOf = function (x, z) { return Math.floor(x / 48) + "," + Math.floor(z / 48); };
  function filed() {
    if (!FRESH.length) return;
    const L = FRESH; FRESH = [];
    for (const s of L) {
      if (s.cell || SITES.get(s.key) !== s) continue;
      if (!siteWorld(s)) { if ((s.tries = (s.tries | 0) + 1) < 60) FRESH.push(s); continue; }
      s.cell = cellOf(s.wx, s.wz); const a = GRID.get(s.cell); if (a) a.push(s); else GRID.set(s.cell, [s]);
    }
  }
  function unfile(s) {
    const c = s.cell, a = c && GRID.get(c), i = a ? a.indexOf(s) : -1; s.cell = null; s.tries = 0;
    if (i >= 0) { a.splice(i, 1); if (!a.length) GRID.delete(c); }
  }
  function siteKey(b) { return Math.round((b.ox || 0) * 4) + "|" + Math.round((b.oz || 0) * 4); }
  function floorTopOf(b, k) {
    const t = b.floorTops;
    if (Array.isArray(t) && t[k] != null) return t[k];
    return k <= 0 ? 0.14 : k * (b.FH || 3.2);
  }
  function floorIndexOf(b, y) {
    const t = b.floorTops;
    const n = Array.isArray(t) ? t.length - 1 : Math.max(1, b.storeys | 0);
    let best = 0, bd = 1e9;
    for (let k = 0; k < n; k++) { const d = Math.abs(floorTopOf(b, k) - y); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  function siteOf(b) {
    if (!b || b.w == null || b.d == null) return null;
    const key = siteKey(b);
    let s = SITES.get(key);
    if (!s) {
      s = { key: key, b: b, lot: null, floors: Object.create(null), live: Object.create(null),
            wx: null, wz: null, dist: 1e9, eye: 1e9, near: 1e9, half: null, glass: Object.create(null), clear: Object.create(null) };
      SITES.set(key, s);
      FRESH.push(s);
    }
    // the eager `b` carries the whole record (group, lbox, clearFloorPoint);
    // a spread copy handed in later must not replace it.
    if (!s.b.group && b.group) s.b = b;
    /* A REBUILT SHELL ON THE SAME SPOT (a streamed town is built, freed and
       built again; a mini-city builds its shells twice) is a new building:
       the site took the first record and kept fitting every floor out into
       that shell's group, long since out of the scene, so no shop in those
       towns ever showed its floor, its counter or its rooms. The new shell's
       declarations replace the old site's. */
    else if (b.group && s.b.group && b.group !== s.b.group) {
      freeSite(s); unfile(s); FRESH.push(s);
      s.b = b; s.wx = null; s.wy = null; s.wz = null;
      s.floors = Object.create(null); s.live = Object.create(null); s.glass = Object.create(null); s.clear = Object.create(null);
    }
    return s;
  }
  // A FREED DISTRICT'S HOUSES ARE NOBODY'S SITES (core/citystream.js): each record held its
  // building, and with it all that stood round it. The next build declares its floors again.
  if (CBZ.streamBusHook) CBZ.streamBusHook({
    mark: function () { return SITES.size; },
    since: function (m) { return SITES.size > m ? Array.from(SITES.keys()).slice(m) : []; },
    drop: function (keys) { for (const k of keys) { const s = SITES.get(k); if (s) { freeSite(s); unfile(s); SITES.delete(k); } } },
  });
  // DECLARE a floor. `prog` names the planner; `rect` is the host-local usable
  // band; `info` rides along to the planner (units, door, kind, gang…).
  const STICKY = { hideout: 1 };
  CBZ.fitoutDeclare = function (b, y, prog, rect, info) {
    const s = siteOf(b);
    if (!s || !prog) return null;
    const k = floorIndexOf(b, y || 0);
    const prev = s.floors[k];
    // a gang's building stays the gang's: a later generic program declared on
    // the same storey (the office-lobby pass runs over every ground floor)
    // rides along as `extra` instead of turning the hideout into a lobby.
    if (prev && STICKY[prev.prog] && !STICKY[prog]) {
      prev.extra = (prev.extra || []).concat([{ prog: prog, info: info || null, rect: rect || null }]);
      return prev;
    }
    // the trade dresser declares the ground floor first; a program that later
    // dresses the same storey refines it rather than wiping the trade.
    const rec = { k: k, y: floorTopOf(b, k), prog: prog, rect: rect || null, info: info || null,
                  extra: prev ? (prev.extra || []).concat([{ prog: prev.prog, info: prev.info, rect: prev.rect }]) : [] };
    s.floors[k] = rec;
    if (k === 0 && prog === "shop") shopLook(b, rec.info);
    return rec;
  };
  // what its windows show from afar (city/interiorlight.js: shelves, or tables and a bar, or a desk and chairs)
  const EATS = /diner|grill|caf|spoon|automat|deli|burger|pizza|noodle|kitchen|bar\b|club|tap\b|saloon|tavern|casino/i, DESK = /barber|bank|lodging|motel|hotel|security|realtor|hospital|gym|jewel|tattoo|salon|laundry|transit|cuts/i;
  function shopLook(b, info) {
    if (!CBZ.cityInteriorGlowLook || !info || b.ox == null) return;
    const w = (info.kind || "") + " " + (info.name || ""), h = Math.floor(h01(b.ox, b.oz, 0x9d2) * 3), hw = b.w / 2 + 0.3, hd = b.d / 2 + 0.3;
    const look = DESK.test(w) ? 13 + h : EATS.test(w) || info.kind === "food" && !/grocer|market|mart|store|news|foods/i.test(w) ? 10 + h : Math.floor(h01(b.oz, b.ox, 0x9d2) * 10);
    CBZ.cityInteriorGlowLook(b.ox - hw, b.ox + hw, b.oz - hd, b.oz + hd, look);
  }
  // the same record for a whole building of one kind (a gang hideout, a
  // warehouse): every floor gets `prog`, the ground floor `groundProg`.
  CBZ.fitoutDeclareBuilding = function (b, prog, info, groundProg) {
    const n = Array.isArray(b.floorTops) ? b.floorTops.length - 1 : Math.max(1, b.storeys | 0);
    for (let k = 0; k < n; k++)
      CBZ.fitoutDeclare(b, floorTopOf(b, k), (k === 0 && groundProg) ? groundProg : prog,
        CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, k) : null, Object.assign({ floor: k, floors: n }, info || {}));
  };
  CBZ.fitoutSiteOf = function (b) { return b ? SITES.get(siteKey(b)) || null : null; };
  CBZ.fitoutReset = function () { disposeAll(); SITES.clear(); GRID.clear(); FRESH.length = 0; };
  // a building that is gone for good (city/house_metro.js: a metro house that
  // went back to being part of its tile): its rooms are freed, its site forgotten
  CBZ.fitoutForget = function (b) {
    const key = b ? siteKey(b) : null, s = key ? SITES.get(key) : null;
    if (!s) return false;
    freeSite(s); unfile(s); SITES.delete(key);
    return true;
  };

  /* ========================================================================
     2. MATERIALS — a handful of canvas textures, built once, never freed.

     REAL SIZES. TEX_SCALE is the metres one texture tile covers, and every
     painter below draws a whole number of its units into that tile, so the
     unit comes out at its real size on any box (UVs are world-scaled):
       wood      16 boards across 2.0 m  = 12.5 cm oak strip, staggered 0.3-2 m boards
       carpet    4 tiles across 2.0 m    = 50 cm carpet tile, quarter-turned
       tile      4 across 1.2 m          = 30 cm ceramic, 5 mm grout
       vinyl     4 across 1.2 m          = 30 cm (12") VCT
       subway    3 x 6 across 0.45 m     = 15 x 7.5 cm subway tile
       brick     3 x 8 across 0.61 m     = 20 x 7.6 cm modular brick + joint
       concrete  one 4.5 m tile          = control joints on a 4.5 m grid
       ceiling   4 across 2.4 m          = 600 x 600 lay-in grid
     Every painter is SEAMLESS (what crosses an edge is drawn again on the
     other side), so no tile boundary shows as a line across the floor.
     ======================================================================== */
  const TEX_SCALE = { wood: 2.0, carpet: 2.0, tile: 1.2, vinyl: 1.2, checker: 1.2, concrete: 4.5,
                      plaster: 2.5, subway: 0.45, brick: 0.61, terrazzo: 2.0, ceiling: 2.4,
                      // the finishes of a house of state (interior_programs.js THE FINISH):
                      //   marble   one 1.2 m tile = four 60 cm slabs, veined, 1 mm joints
                      //   stone    the same, unjointed: worktops, mantels, sills
                      //   parquet  one 1.2 m tile of oak herringbone, 8.5 x 42 cm blocks
                      //   veneer   1.6 m of quarter-cut walnut/oak: panelling, doors, desks
                      //   paint    0.8 m of eggshell on joinery (casings, skirtings, mouldings)
                      //   fabric   0.6 m of silk damask / linen weave (curtains, upholstery)
                      //   rug      one 2.4 m repeat of a woven field (tinted by its colour)
                      //   oil      a 1.2 m canvas of brushed paint (the portraits)
                      //   uph      0.5 m of upholstery weave (sofas, chairs): a tight
                      //            basket weave, no folds, no figure
                      marble: 1.2, stone: 1.2, parquet: 1.2, veneer: 1.6, paint: 0.8, fabric: 0.6, rug: 2.4, oil: 1.2, uph: 0.5,
                      //   grain    0.9 m of furniture timber, pale: the vertex colour is the wood
                      grain: 0.9 };
  const TEX_SIZE = { wood: 1024, brick: 512, concrete: 512, carpet: 512, terrazzo: 512, marble: 512, stone: 512, parquet: 512, rug: 512 };
  const MATS = {};
  function rnd(seed) { let s = seed >>> 0; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function canvas(n) { const c = document.createElement("canvas"); c.width = c.height = n; return c; }
  function rgb(r, g, b) { return "rgb(" + Math.max(0, Math.min(255, r | 0)) + "," + Math.max(0, Math.min(255, g | 0)) + "," + Math.max(0, Math.min(255, b | 0)) + ")"; }
  function noise(x, n, rgbUnused, amp, count, size, seed) {
    const r = rnd(seed);
    for (let i = 0; i < count; i++) {
      const v = (r() - 0.5) * amp;
      x.fillStyle = "rgba(" + (v > 0 ? "255,255,255" : "0,0,0") + "," + Math.abs(v).toFixed(3) + ")";
      const s = size * (0.4 + r());
      x.fillRect(r() * n, r() * n, s, s);
    }
  }
  // a rect that wraps across the tile edges (seamless)
  function wrapFill(x, n, px, py, w, h) {
    for (let ox = -n; ox <= n; ox += n) for (let oy = -n; oy <= n; oy += n) {
      const a = px + ox, b = py + oy;
      if (a + w < 0 || a > n || b + h < 0 || b > n) continue;
      x.fillRect(a, b, w, h);
    }
  }
  // a soft CONCENTRIC blot, wrapped. (One centre for both circles: a radial
  // gradient whose two circles have different centres draws a cone, and that
  // cone is where the dark TRIANGLES on the old concrete came from.)
  function blot(x, n, cx, cy, rad, rgbS, a) {
    for (let ox = -n; ox <= n; ox += n) for (let oy = -n; oy <= n; oy += n) {
      const X = cx + ox, Y = cy + oy;
      if (X + rad < 0 || X - rad > n || Y + rad < 0 || Y - rad > n) continue;
      const g = x.createRadialGradient(X, Y, 0, X, Y, rad);
      g.addColorStop(0, "rgba(" + rgbS + "," + a.toFixed(3) + ")");
      g.addColorStop(1, "rgba(" + rgbS + ",0)");
      x.fillStyle = g;
      x.fillRect(X - rad, Y - rad, rad * 2, rad * 2);
    }
  }
  const PAINT = {
    wood: function (x, n) {                          // oak strip: 16 boards, each column 1-3 boards long
      const r = rnd(11), cols = 16, pw = n / cols;
      x.fillStyle = "#7c5a3c"; x.fillRect(0, 0, n, n);
      for (let i = 0; i < cols; i++) {
        // 1-3 boards of random length per column, started at a random offset:
        // real staggered end joints, never a line across the floor
        const nb = 1 + ((r() * 3) | 0), lens = [];
        let rem = n;
        for (let k = 0; k < nb - 1; k++) { const L = rem * (0.3 + r() * 0.4) / (nb - 1 - k); lens.push(L); rem -= L; }
        lens.push(rem);
        let y0 = r() * n;
        for (let k = 0; k < lens.length; k++) {
          const L = lens[k], t = 0.9 + r() * 0.18, warm = (r() - 0.5) * 12;
          x.fillStyle = rgb(134 * t + warm, 97 * t + warm * 0.3, 62 * t - warm * 0.4);
          wrapFill(x, n, i * pw, y0, pw, L);
          // grain: long streaks down the board, a few dark, a few pale
          for (let g = 0; g < 11; g++) {
            const gx = i * pw + 1.5 + r() * (pw - 3), al = 0.035 + r() * 0.08;
            x.fillStyle = r() < 0.62 ? "rgba(66,38,18," + al.toFixed(3) + ")" : "rgba(255,232,196," + (al * 0.6).toFixed(3) + ")";
            wrapFill(x, n, gx, y0, 0.8 + r() * 1.6, L);
          }
          // a knot now and then
          if (r() < 0.22) {
            const kx = i * pw + pw * (0.3 + r() * 0.4), ky = ((y0 + L * (0.2 + r() * 0.6)) % n + n) % n;
            x.fillStyle = "rgba(62,36,16,0.38)";
            x.beginPath(); x.ellipse(kx, ky, 2.4 + r() * 1.5, 6 + r() * 5, 0, 0, Math.PI * 2); x.fill();
          }
          x.fillStyle = "rgba(36,20,9,0.62)"; wrapFill(x, n, i * pw, y0 - 1, pw, 2);     // butt joint
          y0 += L;
        }
        x.fillStyle = "rgba(36,20,9,0.55)"; x.fillRect(i * pw, 0, 1.5, n);                // the groove
        x.fillStyle = "rgba(255,238,210,0.10)"; x.fillRect(i * pw + 1.5, 0, 1, n);         // its lit lip
      }
      noise(x, n, 0, 0.05, 5000, 1.2, 12);
    },
    carpet: function (x, n) {                        // loop-pile carpet tile, 50 cm, quarter-turned
      x.fillStyle = "#63686f"; x.fillRect(0, 0, n, n);
      const q = n / 4, r = rnd(21);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const t = (r() - 0.5) * 0.06;
        x.fillStyle = t > 0 ? "rgba(255,255,255," + t.toFixed(3) + ")" : "rgba(0,0,0," + (-t).toFixed(3) + ")";
        x.fillRect(i * q, j * q, q, q);
        // the pile rows run one way on this tile and across on the next —
        // which is exactly how a quarter-turned install reads from standing height
        const turn = (i + j) & 1;
        for (let s = 1; s < q; s += 3) {
          x.fillStyle = "rgba(0,0,0," + (0.05 + r() * 0.05).toFixed(3) + ")";
          if (turn) x.fillRect(i * q, j * q + s, q, 1); else x.fillRect(i * q + s, j * q, 1, q);
        }
      }
      noise(x, n, 0, 0.3, 30000, 1.1, 22);          // heather fleck of the loops
      x.fillStyle = "rgba(0,0,0,0.12)";
      for (let k = 0; k < 4; k++) { x.fillRect(k * q, 0, 1, n); x.fillRect(0, k * q, n, 1); }
    },
    tile: function (x, n) {                          // 30 cm glazed ceramic, 5 mm grout
      x.fillStyle = "#b4b2ab"; x.fillRect(0, 0, n, n);
      const c = 4, q = n / c, r = rnd(31);
      for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) {
        const t = 226 + ((r() * 16) | 0);
        x.fillStyle = rgb(t, t, t - 5);
        x.fillRect(i * q + 1, j * q + 1, q - 2, q - 2);
        const g = x.createLinearGradient(i * q, j * q, i * q + q, j * q + q);
        g.addColorStop(0, "rgba(255,255,255,0.07)"); g.addColorStop(1, "rgba(0,0,0,0.04)");
        x.fillStyle = g; x.fillRect(i * q + 1, j * q + 1, q - 2, q - 2);
      }
      noise(x, n, 0, 0.05, 1600, 1.5, 32);
    },
    vinyl: function (x, n) {                         // speckled commercial VCT, 30 cm
      x.fillStyle = "#d8d5ce"; x.fillRect(0, 0, n, n);
      const q = n / 4, r = rnd(41);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const t = (r() - 0.5) * 0.07;
        x.fillStyle = t > 0 ? "rgba(255,255,255," + t.toFixed(3) + ")" : "rgba(0,0,0," + (-t).toFixed(3) + ")";
        x.fillRect(i * q, j * q, q, q);
      }
      noise(x, n, 0, 0.26, 7000, 1.3, 42);
      x.fillStyle = "rgba(0,0,0,0.13)";
      for (let i = 0; i < 4; i++) { x.fillRect(i * q, 0, 1, n); x.fillRect(0, i * q, n, 1); }
    },
    checker: function (x, n) {                       // black-and-white diner tile
      const c = 4, q = n / c;
      x.fillStyle = "#8a8884"; x.fillRect(0, 0, n, n);
      for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) {
        x.fillStyle = ((i + j) & 1) ? "#1f2023" : "#e8e6e0"; x.fillRect(i * q + 1, j * q + 1, q - 2, q - 2);
      }
      noise(x, n, 0, 0.08, 2000, 2, 51);
    },
    concrete: function (x, n) {                      // sealed slab: cloud, aggregate, trowel, joints
      x.fillStyle = "#8f8d87"; x.fillRect(0, 0, n, n);
      const r = rnd(61);
      for (let i = 0; i < 60; i++) {
        const dark = r() < 0.6;
        blot(x, n, r() * n, r() * n, 60 + r() * 180, dark ? "44,40,34" : "236,232,222", 0.015 + r() * 0.03);
      }
      // (no stroked trowel arcs: at floor distance any drawn arc reads as a
      // hard RING, tiled — the burnish is the soft blots plus the shader mottle)
      noise(x, n, 0, 0.16, 16000, 1.3, 62);            // fine aggregate
      noise(x, n, 0, 0.28, 900, 1.8, 63);              // pits and stones
      // control joints on the 3 m grid (the tile edge), with their lit lip
      x.fillStyle = "rgba(24,22,20,0.42)"; x.fillRect(0, 0, 2, n); x.fillRect(0, 0, n, 2);
      x.fillStyle = "rgba(255,255,255,0.08)"; x.fillRect(2, 0, 1, n); x.fillRect(0, 2, n, 1);
    },
    plaster: function (x, n) {                       // painted plaster: near-white, the tint is the paint
      x.fillStyle = "#f4f4f2"; x.fillRect(0, 0, n, n);
      const r = rnd(70);
      for (let i = 0; i < 10; i++) blot(x, n, r() * n, r() * n, 40 + r() * 70, r() < 0.5 ? "0,0,0" : "255,255,255", 0.006 + r() * 0.008);
      noise(x, n, 0, 0.022, 9000, 1.0, 71);           // roller stipple: a millimetre, and hardly there
    },
    subway: function (x, n) {                        // 15 x 7.5 cm gloss subway tile, 3 mm grout
      x.fillStyle = "#cfd0cc"; x.fillRect(0, 0, n, n);
      const rows = 6, cols = 3, th = n / rows, tw = n / cols, r = rnd(76);
      for (let j = 0; j < rows; j++) for (let i = -1; i < cols; i++) {
        const off = (j & 1) ? tw / 2 : 0, t = 238 + ((r() * 12) | 0);
        x.fillStyle = rgb(t, t + 1, t);
        x.fillRect(i * tw + off + 1, j * th + 1, tw - 2, th - 2);
        x.fillStyle = "rgba(255,255,255,0.35)"; x.fillRect(i * tw + off + 2, j * th + 2, tw - 4, 2);   // glaze catch
        x.fillStyle = "rgba(0,0,0,0.06)"; x.fillRect(i * tw + off + 2, j * th + th - 4, tw - 4, 2);
      }
    },
    brick: function (x, n) {                         // modular brick, 10 mm raked joint
      x.fillStyle = "#9b9388"; x.fillRect(0, 0, n, n);
      noise(x, n, 0, 0.18, 5000, 1.6, 80);            // sandy mortar
      const rows = 8, cols = 3, th = n / rows, tw = n / cols, r = rnd(81), m = 4;
      for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
        const off = (j & 1) ? tw / 2 : 0, t = 0.72 + r() * 0.34, burnt = r() < 0.12;
        const bx = i * tw + off + m, by = j * th + m, bw = tw - m * 2, bh = th - m * 2;
        x.fillStyle = burnt ? rgb(96 * t, 50 * t, 40 * t) : rgb(158 * t, 82 * t + r() * 10, 62 * t);
        x.fillRect(bx, by, bw, bh);
        x.fillStyle = "rgba(255,220,190,0.14)"; x.fillRect(bx, by, bw, 2);           // top arris catches light
        x.fillStyle = "rgba(0,0,0,0.22)"; x.fillRect(bx, by + bh - 2, bw, 2);         // underside in shadow
        x.fillStyle = "rgba(0,0,0,0.10)"; x.fillRect(bx + bw - 2, by, 2, bh);
        if (r() < 0.3) { x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(bx + r() * bw * 0.6, by + r() * bh * 0.5, 6 + r() * 20, 3 + r() * 6); }
      }
      noise(x, n, 0, 0.2, 14000, 1.4, 82);            // the clay's grit
    },
    terrazzo: function (x, n) {                      // lobby / bank floor, zinc divider strips
      x.fillStyle = "#d8d3c8"; x.fillRect(0, 0, n, n);
      const r = rnd(91);
      for (let i = 0; i < 9000; i++) {
        const s = 1 + r() * 4, v = r();
        x.fillStyle = v < 0.4 ? "#8f877a" : v < 0.7 ? "#f3efe6" : v < 0.85 ? "#6f6a62" : "#b39a74";
        x.fillRect(r() * n, r() * n, s, s);
      }
      x.fillStyle = "rgba(120,114,100,0.55)"; x.fillRect(0, 0, n, 1.5); x.fillRect(0, 0, 1.5, n);
    },
    // ---- THE FINISHES OF A HOUSE OF STATE ----------------------------------
    // All painted near-neutral: the vertex colour (the room's own tint) is the
    // stone, the stain or the paint, so one canvas serves every room.
    // honed white stone, grey veining: one slab (a worktop, a mantel), or laid
    // as 60 cm slabs (a floor, a wall)
    stone: function (x, n) {
      const r = rnd(301), q = n / 2;
      x.fillStyle = "#f1efea"; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        // each slab its own cloud and its own run of veins
        for (let k = 0; k < 10; k++) blot(x, n, i * q + r() * q, j * q + r() * q, 18 + r() * 60, r() < 0.55 ? "120,116,110" : "255,255,252", 0.03 + r() * 0.05);
        const ang = r() * Math.PI;
        for (let v = 0; v < 5; v++) {
          let px = i * q + r() * q, py = j * q + r() * q, a = ang + (r() - 0.5) * 0.8;
          const w0 = 0.5 + r() * 1.6, al = 0.10 + r() * 0.22;
          x.strokeStyle = "rgba(92,90,88," + al.toFixed(3) + ")"; x.lineWidth = w0;
          x.beginPath(); x.moveTo(px, py);
          for (let st = 0; st < 26; st++) {
            a += (r() - 0.5) * 0.7; px += Math.cos(a) * 6; py += Math.sin(a) * 6;
            x.lineTo(px, py);
          }
          x.stroke();
          // a hairline branch off the vein
          if (r() < 0.6) {
            x.lineWidth = 0.4; x.strokeStyle = "rgba(110,108,104," + (al * 0.6).toFixed(3) + ")";
            x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 50, py + (r() - 0.5) * 50); x.stroke();
          }
        }
      }
      noise(x, n, 0, 0.03, 9000, 1.0, 302);
    },
    marble: function (x, n) {
      PAINT.stone(x, n); const q = n / 2;            // the joints: a 1 mm hairline with its catch-light
      x.fillStyle = "rgba(70,68,64,0.45)"; for (let k = 0; k < 2; k++) { x.fillRect(k * q, 0, 1, n); x.fillRect(0, k * q, n, 1); }
      x.fillStyle = "rgba(255,255,255,0.35)"; for (let k = 0; k < 2; k++) { x.fillRect(k * q + 1, 0, 1, n); x.fillRect(0, k * q + 1, n, 1); }
    },
    parquet: function (x, n) {                       // oak herringbone, 85 x 424 mm blocks: two bays and ten courses to a 1.2 m tile
      x.fillStyle = "#3f2a18"; x.fillRect(0, 0, n, n);
      const W = n * Math.SQRT2 / 20, L = W * 5, s = W / Math.SQRT2;
      for (let bay = -1; bay < 4; bay++) for (let c = -6; c < 16; c++) for (let up = 0; up < 2; up++) {
        const r = rnd(311 + ((bay + 2) % 2) * 400 + ((c + 20) % 10) * 37 + up * 1009); r(); r();       // (a block that runs over the tile's edge is the same block on the other side)
        // the block lies one way or the other, its end on the next one's side
        x.setTransform(1, 0, 0, 1, bay * 10 * s + (up ? 9 * s : 0), (2 * c - (up ? 9 : 0)) * s); x.rotate(Math.PI / 4);
        const w = up ? W : L, h = up ? L : W, t = 0.9 + r() * 0.2, warm = (r() - 0.5) * 12;
        x.fillStyle = rgb(158 * t + warm, 116 * t + warm * 0.4, 76 * t - warm * 0.3); x.fillRect(0.4, 0.4, w - 0.8, h - 0.8);
        for (let g = 0; g < 6; g++) {
          const al = 0.04 + r() * 0.07, a = 1 + r() * (W - 3), b = 0.6 + r();
          x.fillStyle = r() < 0.6 ? "rgba(60,36,18," + al.toFixed(3) + ")" : "rgba(255,230,190," + (al * 0.6).toFixed(3) + ")";
          if (up) x.fillRect(a, 0.4, b, h - 0.8); else x.fillRect(0.4, a, w - 0.8, b);
        }
      }
      x.setTransform(1, 0, 0, 1, 0, 0);
      noise(x, n, 0, 0.05, 6000, 1.1, 312);
    },
    veneer: function (x, n) {                        // quarter-cut hardwood: straight grain, ray fleck, no joints
      x.fillStyle = "#8a6646"; x.fillRect(0, 0, n, n);
      const r = rnd(321);
      for (let i = 0; i < 160; i++) {
        const gx = r() * n, w = 0.6 + r() * 2.6, al = 0.05 + r() * 0.12;
        x.fillStyle = r() < 0.6 ? "rgba(58,34,16," + al.toFixed(3) + ")" : "rgba(255,226,186," + (al * 0.55).toFixed(3) + ")";
        // the grain runs along v (up a panel, along a desk top's length)
        wrapFill(x, n, gx, 0, w, n);
      }
      for (let i = 0; i < 26; i++) blot(x, n, r() * n, r() * n, 10 + r() * 40, r() < 0.5 ? "70,40,18" : "255,236,200", 0.04 + r() * 0.05);
      for (let i = 0; i < 300; i++) { x.fillStyle = "rgba(255,240,215,0.10)"; wrapFill(x, n, r() * n, r() * n, 3 + r() * 6, 0.8); }   // ray fleck
      noise(x, n, 0, 0.04, 4000, 1.0, 322);
    },
    grain: function (x, n) {                         // furniture timber, the grain up v: pale, so any wood is a tint of it
      x.fillStyle = "#efe9e0"; x.fillRect(0, 0, n, n);
      const r = rnd(327);
      for (let i = 0; i < 90; i++) { x.fillStyle = "rgba(74,46,22," + (0.01 + r() * 0.026).toFixed(3) + ")"; wrapFill(x, n, r() * n, 0, 0.7 + r() * 2.4, n); }
      for (let i = 0; i < 7; i++) {                  // the cathedral figure: a few long nested arches
        const cx = r() * n, w = 8 + r() * 12, y0 = r() * n, h = n * (0.4 + r() * 0.3);
        for (let k = 0; k < 5; k++) for (let oy = -n; oy <= n; oy += n) { x.strokeStyle = "rgba(80,48,22," + (0.034 - k * 0.005).toFixed(3) + ")"; x.lineWidth = 1.1; x.beginPath(); x.ellipse(cx, y0 + oy, w * (1 - k * 0.17), h * (1 - k * 0.13) / 2, 0, 0, Math.PI * 2); x.stroke(); }
      }
      for (let i = 0; i < 500; i++) { x.fillStyle = "rgba(60,36,16,0.07)"; wrapFill(x, n, r() * n, r() * n, 0.8, 4 + r() * 12); }     // pores
    },
    paint: function (x, n) {                         // eggshell on joinery: almost smooth, a faint brush lay
      x.fillStyle = "#f6f5f1"; x.fillRect(0, 0, n, n);
      const r = rnd(331);
      for (let i = 0; i < 90; i++) { x.fillStyle = "rgba(0,0,0," + (0.008 + r() * 0.012).toFixed(3) + ")"; wrapFill(x, n, 0, r() * n, n, 0.6 + r() * 1.2); }
      for (let i = 0; i < 8; i++) blot(x, n, r() * n, r() * n, 20 + r() * 50, "0,0,0", 0.01 + r() * 0.012);
      noise(x, n, 0, 0.025, 3000, 1.4, 332);
    },
    fabric: function (x, n) {                        // silk damask: woven ground, a figured repeat, the folds
      x.fillStyle = "#e9e6df"; x.fillRect(0, 0, n, n);
      for (let i = 0; i < n; i += 2) { x.fillStyle = "rgba(0,0,0,0.035)"; x.fillRect(i, 0, 1, n); x.fillRect(0, i, n, 1); }
      // the figure: a lozenge repeat, two across
      const q = n / 2;
      x.fillStyle = "rgba(255,255,255,0.10)";
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const cx0 = i * q + q / 2, cy0 = j * q + q / 2;
        x.beginPath(); x.moveTo(cx0, cy0 - q * 0.36); x.lineTo(cx0 + q * 0.22, cy0); x.lineTo(cx0, cy0 + q * 0.36); x.lineTo(cx0 - q * 0.22, cy0); x.closePath(); x.fill();
      }
      // the folds of a hung curtain: soft vertical light and shade across u
      for (let i = 0; i < n; i++) {
        const f = Math.sin(i / n * Math.PI * 2 * 4);
        x.fillStyle = f > 0 ? "rgba(255,255,255," + (f * 0.10).toFixed(3) + ")" : "rgba(0,0,0," + (-f * 0.16).toFixed(3) + ")";
        x.fillRect(i, 0, 1, n);
      }
      noise(x, n, 0, 0.04, 2500, 1.0, 342);
    },
    rug: function (x, n) {                           // a hand-knotted wool field: abrash, pile, knots
      // OWNER (iPad, the Oval): "a repeating blue diamond tile pattern". The
      // field was a 4 x 4 lattice of diamonds every 60 cm: a tiled floor, not
      // a rug. A real field reads as wool: soft bands of dye lot (abrash)
      // across the weft, the pile's sheen, the knots. No figure that repeats.
      x.fillStyle = "#cdcac4"; x.fillRect(0, 0, n, n);
      const r = rnd(351);
      for (let i = 0; i < 9; i++) {                   // abrash: wide soft bands, seamless
        const y = r() * n, h = n * (0.06 + r() * 0.14), a = 0.01 + r() * 0.018;
        x.fillStyle = (r() < 0.5 ? "rgba(0,0,0," : "rgba(255,255,255,") + a.toFixed(3) + ")";
        wrapFill(x, n, 0, y, n, h);
      }
      for (let i = 0; i < 40; i++) blot(x, n, r() * n, r() * n, 30 + r() * 80, r() < 0.5 ? "0,0,0" : "255,255,255", 0.015 + r() * 0.02);
      noise(x, n, 0, 0.12, 30000, 1.0, 352);           // the knots
      noise(x, n, 0, 0.05, 6000, 2.5, 353);            // the pile's sheen
    },
    uph: function (x, n) {                           // upholstery: a tight basket weave, slubs, no figure
      x.fillStyle = "#ece9e3"; x.fillRect(0, 0, n, n);
      for (let i = 0; i < n; i += 2) { x.fillStyle = "rgba(0,0,0,0.05)"; x.fillRect(i, 0, 1, n); x.fillStyle = "rgba(0,0,0,0.035)"; x.fillRect(0, i, n, 1); }
      const r = rnd(361);
      for (let i = 0; i < 500; i++) { x.fillStyle = "rgba(" + (r() < 0.5 ? "0,0,0" : "255,255,255") + ",0.06)"; wrapFill(x, n, r() * n, r() * n, 4 + r() * 10, 1); }   // slubs
      noise(x, n, 0, 0.035, 3000, 1.0, 362);
    },
    oil: function (x, n) {                           // brushed oil paint: dark ground, a lit sitter, varnish
      x.fillStyle = "#5a5650"; x.fillRect(0, 0, n, n);
      const r = rnd(361);
      for (let i = 0; i < 40; i++) blot(x, n, r() * n, r() * n, 20 + r() * 70, r() < 0.5 ? "20,18,16" : "200,190,170", 0.06 + r() * 0.1);
      // head and shoulders in the middle, read from across the room
      blot(x, n, n * 0.5, n * 0.36, n * 0.12, "236,214,186", 0.55);
      blot(x, n, n * 0.5, n * 0.72, n * 0.3, "40,36,34", 0.5);
      for (let i = 0; i < 900; i++) {
        x.fillStyle = "rgba(" + (r() < 0.5 ? "0,0,0" : "255,250,240") + "," + (0.03 + r() * 0.05).toFixed(3) + ")";
        x.fillRect(r() * n, r() * n, 2 + r() * 8, 1 + r() * 2);
      }
    },
    ceiling: function (x, n) {                       // 600 grid, fissured mineral tile, white T-bar
      x.fillStyle = "#e8e8e4"; x.fillRect(0, 0, n, n);
      noise(x, n, 0, 0.035, 2500, 2.0, 101);
      const r = rnd(102);
      x.fillStyle = "rgba(90,90,86,0.08)";
      for (let i = 0; i < 700; i++) x.fillRect(r() * n, r() * n, 2 + r() * 3, 2);     // fissures, soft
      const q = n / 4;
      for (let i = 0; i <= 4; i++) {
        x.fillStyle = "rgba(120,120,116,0.5)"; x.fillRect(i * q - 2.5, 0, 5, n); x.fillRect(0, i * q - 2.5, n, 5);   // reveal shadow
        x.fillStyle = "#f4f4f1"; x.fillRect(i * q - 1.5, 0, 3, n); x.fillRect(0, i * q - 1.5, n, 3);               // the T-bar face
      }
    },
  };
  // THE SURFACE, in the shader (the prisonlook idea): nothing real is one
  // flat colour. A world-space two-octave mottle (about +-5%) over every
  // fit-out surface, so a painted wall, a laminate carcass or a linen sheet
  // has the slight unevenness paint and cloth have. World-space, so it needs
  // no UVs and lands on the flat-colour bucket too. One program for all.
  const FIT_NOISE =
    "float fitH(vec3 p){ p = mod(p, 512.0); p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }\n" +
    "float fitN(vec3 x){ vec3 i = floor(x); vec3 f = clamp(x - i, 0.0, 1.0); f = f * f * (3.0 - 2.0 * f);\n" +
    "  return mix(mix(mix(fitH(i), fitH(i + vec3(1.0,0.0,0.0)), f.x), mix(fitH(i + vec3(0.0,1.0,0.0)), fitH(i + vec3(1.0,1.0,0.0)), f.x), f.y),\n" +
    "             mix(mix(fitH(i + vec3(0.0,0.0,1.0)), fitH(i + vec3(1.0,0.0,1.0)), f.x), mix(fitH(i + vec3(0.0,1.0,1.0)), fitH(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z); }\n" +
    "float fitMottle(vec3 p){ p = mod(p, 1024.0); return 0.955 + 0.06 * fitN(p * 0.9) + 0.03 * fitN(p * 3.1 + 17.0); }\n";
  const FIT_LIT = { value: 0.12 };
  /* A HOUSE WITH NO LIGHT ON (city/household.js, systems/nightsight.js): up to
     fourteen boxes (x0 z0 x1 z1, and floor and lid: a flat or a room is dark, the one
     beside it is not) in which the rooms give off nothing and the lamps are out. Asked at the vertices: a room is all in or all out. */
  const NDARK = 14, FIT_DARK = { value: new Float32Array(NDARK * 4) }, FIT_DARK_Y = { value: new Float32Array(NDARK * 2) };
  for (let i = 0; i < NDARK * 4; i++) FIT_DARK.value[i] = (i & 2) ? -1e9 : 1e9;
  CBZ.fitoutDark = FIT_DARK.value; CBZ.fitoutDarkY = FIT_DARK_Y.value;
  const FIT_ON_HEAD = "uniform vec4 uFitDark[" + NDARK + "];\nuniform vec2 uFitDarkY[" + NDARK + "];\nvarying float vFitOn;\n";
  const FIT_ON =
    "\n\tvec4 fitP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n\tfitP = instanceMatrix * fitP;\n#endif\n\tfitP = modelMatrix * fitP;\n\tvFitOn = 1.0;\n" +
    "\tfor (int i = 0; i < " + NDARK + "; i++) { vec4 q = uFitDark[i]; vec2 h = uFitDarkY[i]; if (fitP.x > q.x && fitP.x < q.z && fitP.z > q.y && fitP.z < q.w && fitP.y > h.x && fitP.y < h.y) vFitOn = 0.08; }";
  function glowShader(sh) {
    sh.uniforms.uFitDark = FIT_DARK; sh.uniforms.uFitDarkY = FIT_DARK_Y;
    sh.vertexShader = sh.vertexShader.replace("void main() {", FIT_ON_HEAD + "void main() {").replace("#include <project_vertex>", "#include <project_vertex>" + FIT_ON);
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", "varying float vFitOn;\nvoid main() {").replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= vFitOn;");
  }
  // a lamp somebody else built (city/buildings.js emisMat): its own light, out in a dark house
  function lampShader(sh) {
    sh.uniforms.uFitDark = FIT_DARK; sh.uniforms.uFitDarkY = FIT_DARK_Y;
    sh.vertexShader = sh.vertexShader.replace("void main() {", FIT_ON_HEAD + "void main() {").replace("#include <project_vertex>", "#include <project_vertex>" + FIT_ON);
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", "varying float vFitOn;\nvoid main() {").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vFitOn;");
  }
  CBZ.fitoutLamp = function (m) { if (m && m.emissive && !m._fitLamp) { m._fitLamp = true; m.onBeforeCompile = lampShader; } return m; };
  function fitShader(sh) {
    sh.uniforms.uFitLit = FIT_LIT;
    sh.uniforms.uFitDark = FIT_DARK; sh.uniforms.uFitDarkY = FIT_DARK_Y;
    sh.vertexShader = sh.vertexShader
      .replace("void main() {", FIT_ON_HEAD + "varying vec3 vFitW;\nattribute vec4 fitL;\nvarying vec4 vFitL;\nvoid main() {\n#ifdef FIT_LOOSE\n\tvFitL = vec4(0.28, 0.32, 0.45, 0.0);\n#else\n\tvFitL = fitL;\n#endif\n")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvFitW = (modelMatrix * vec4(transformed, 1.0)).xyz;" + FIT_ON);
    sh.fragmentShader = "#define CBZ_SELF_LIT\n" + sh.fragmentShader      // (its share of the room's light is uFitLit: core/renderer.js cbzRoom)
      .replace("void main() {", FIT_NOISE + "uniform float uFitLit;\nvarying float vFitOn;\nvarying vec3 vFitW;\nvarying vec4 vFitL;\nvoid main() {")
      .replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= fitMottle(vFitW);\n#ifdef FIT_LOOSE\n\tdiffuseColor.rgb *= 0.76;\n#endif\n")
      // (and the sky's blue and the ground's brown, which the open street is lit by, are nearly out of it: a room's light has been round its own walls)
      // fitL (city/roomshade.js): day, lamp, warmth of this corner; w = 1, or no such attribute: evenly lit, as baked into its colour
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uFitLit * vFitOn * (vFitL.w > 0.5 ? vec3(1.0) : vFitL.y * 2.0 * mix(vec3(1.0), vec3(1.08, 0.86, 0.60), vFitL.z));")
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n\tif (vFitL.w < 0.5) { vec3 fitK = vec3(0.30, 0.59, 0.11); float fitA = dot(reflectedLight.indirectDiffuse, fitK) / max(0.004, dot(diffuseColor.rgb, fitK));\n\t\treflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, diffuseColor.rgb * fitA * vec3(1.02, 1.0, 0.95), 0.7) * vFitL.x * 2.0; reflectedLight.directDiffuse *= min(1.0, vFitL.x * 2.6); }");
  }
  // the LOOSE pieces' material (chairs and stools in their instance pools):
  // white vertex colour like every fit-out bucket, the same surface program
  let LOOSE_MAT = null;
  function looseMat() {
    if (LOOSE_MAT) return LOOSE_MAT;
    LOOSE_MAT = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    LOOSE_MAT.onBeforeCompile = fitShader;
    LOOSE_MAT.name = "fitout:loose"; LOOSE_MAT.defines = Object.assign({}, LOOSE_MAT.defines, { FIT_LOOSE: "" });      // (they move about: lit as the middle of a room is, not by the street's whole sky; and as dark as the cloth and timber they are cut from, whose textures they go without)
    LOOSE_MAT._shared = true;
    if (CBZ.softEdge) CBZ.softEdge(LOOSE_MAT);              // (its pools thin out at their end, core/sight.js: put on at the first of them it was another program than the one asked for ahead)
    return LOOSE_MAT;
  }
  // the decals' canvases (B.decal): registered once by whoever paints them
  const DECALS = Object.create(null);
  CBZ.fitoutMat = function (key, m) { MATS[key] = m; };             // a material of somebody else's as one more bucket (city/roomshade.js)
  CBZ.fitoutDecalTex = function (id, tex) { if (id && tex) DECALS[id] = tex; return DECALS[id] || null; };
  function texMat(key) {
    if (MATS[key]) return MATS[key];
    let m;
    if (key.indexOf("decal:") === 0) {
      m = new THREE.MeshLambertMaterial({ map: DECALS[key.slice(6)] || null, vertexColors: true, alphaTest: 0.5 });
    } else if (key === "flat" || key === "set") m = new THREE.MeshLambertMaterial({ vertexColors: true });
    else if (key === "glow") m = new THREE.MeshBasicMaterial({ vertexColors: true });
    else if (key === "glass") m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.28, depthWrite: false });
    else {
      const baseSz = TEX_SIZE[key] || 256;
      const c = canvas(CBZ.deviceClass === "phone" ? Math.min(256, baseSz) : baseSz);
      const x = c.getContext("2d");
      (PAINT[key] || PAINT.plaster)(x, c.width);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      try { const R = CBZ.renderer; if (R && R.capabilities) t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); } catch (e) {}
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
      m = new THREE.MeshLambertMaterial({ map: t, vertexColors: true });
    }
    // THE LIGHTS ARE ON AT NIGHT. The baked pools live in the vertex colour,
    // which multiplies the SCENE light — so after dark a room lit by its own
    // lamps would go black with the sky. Every fit-out surface also emits a
    // share of its own lit albedo (diffuse after the vertex colour), scaled by
    // one shared uniform the tick raises with CBZ.nightAmount. Same program
    // for every fit-out material, so it compiles once.
    m.onBeforeCompile = key !== "glow" ? fitShader : glowShader;
    // ("set", a television's box, is not pulled: seen aslant the pull is centimetres, more than
    // a pane lies before its case, so the case covered the picture and the box behind it showed
    // its sides through both. Every set hung in a room was a dark board: page, r94)
    if (key !== "glass" && key !== "set") {
      m.polygonOffset = true;
      // One slope bias for every finish, including flat trim and decals.
      // A one-pixel lead on parquet can bury the oval rug 8 mm above it
      // at a shallow angle. Keep the extra step over the shell (-1,-2)
      // in constant depth units only, independent of angle and resolution.
      m.polygonOffsetFactor = -1;
      m.polygonOffsetUnits = -3;
    }
    m.name = "fitout:" + key;
    m._shared = true;
    MATS[key] = m;
    return m;
  }
  /* WARM BEFORE THE FIRST ROOM (core/fxwarm.js, idle after boot): one mesh
     per fit-out program (flat, lit glow, glass, textured) so walking into
     the first fitted room does not stall on its compiles. The textured one
     uses the plaster skin (256 px), the cheapest; every textured key is the
     same program. */
  // the fit-out's surface (the mottle, the night self-light) on somebody
  // else's material: a door leaf hung in a fitted room lights like the room
  CBZ.fitoutShade = function (m) { if (m) m.onBeforeCompile = fitShader; return m; };
  CBZ.fitoutWarmObjects = function () {
    const g = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    const out = ["flat", "glow", "glass", "plaster"].concat(CBZ.roomShade && CBZ.roomShade.mat() ? ["shade"] : []).map(function (k) { try { return new THREE.Mesh(g, texMat(k)); } catch (e) { return null; } }).filter(Boolean);
    // the loose pieces (chairs, stools): the same surface, instanced
    try { const im = new THREE.InstancedMesh(g, looseMat(), 1); im.setMatrixAt(0, new THREE.Matrix4()); out.push(im); } catch (e) {}
    // the buildings' own lamps (city/buildings.js emisMat), as they are drawn: single, pooled, shaded
    try {
      const lm = function (vc) { return CBZ.fitoutLamp(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0.4, vertexColors: !!vc })); };
      const g2 = g.clone(); g2.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      const im = new THREE.InstancedMesh(g, lm(false), 1); im.setMatrixAt(0, new THREE.Matrix4());
      out.push(new THREE.Mesh(g, lm(false)), new THREE.Mesh(g2, lm(true)), im);
    } catch (e) {}
    return out;
  };
  // THE SAME SURFACES ELSEWHERE. The disaster island's walk-in houses and
  // towers (world/disaster_arena.js) finish their floors, walls and ceilings
  // with these exact canvases instead of a second texture library. Texture
  // only: the caller owns its material (the island has no night uniform).
  // UVs are world metres / FITOUT_TEX_SCALE[key].
  CBZ.fitoutTex = function (key) {
    if (!PAINT[key]) return null;
    const m = texMat(key);
    return (m && m.map) || null;
  };
  CBZ.FITOUT_TEX_SCALE = TEX_SCALE;

  /* ========================================================================
     3. THE BUILDER — boxes into merge buckets, baked light, colliders.
     ======================================================================== */
  const HEXC = new THREE.Color();
  function hexRGB(hex) { HEXC.setHex(hex >>> 0); return [HEXC.r, HEXC.g, HEXC.b]; }
  const FACES = [
    // normal, u axis, v axis  (each face spans ±1 in u,v about centre + n)
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ];

  function makeBuilder(site, floor) {
    const b = site.b;
    const buckets = Object.create(null);
    const lights = [];
    const cols = [];
    const pieces = [];     // {tag, x, z, w, d} footprint ledger for planners
    const people = [];     // bodies this floor puts in its furniture (see B.person)
    const screens = [];    // the glass of the televisions (B.tv), added at finish
    const ox = b.ox || 0, oz = b.oz || 0;
    // THE FLOOR'S GROUP exists from the first box, not from finish(): a LOOSE
    // piece (a chair, a stool: systems/pushables.js piece) hangs its instance
    // pool in it while the plan is still running. Its colliders are already
    // live (pushables files them itself), so they ride their own ledger and
    // freeFloor takes them with the rest.
    const FG = new THREE.Group();
    /* DRAWN UP NOW, MADE LATER. A plan says what stands where (and hears at once whether it may: the core, the seats, the
       colliders), and until now every box of it was turned into corners in the same breath, then lit, all in one step: ten to
       forty milliseconds. What makes corners is put on this list instead and done after the plan, in its order, a few at a
       time (finish.steps): the same corners in the same places, in as many steps as it takes. */
    const later = [];
    const looseCols = [];
    const unitDoors = [], pendingDoors = [];
    let floorWindows;
    const OWNER = "fitout:" + site.key + ":" + floor.k;
    const FH = b.FH || 3.2;
    const y0 = floor.y;                               // slab top
    const nextTop = floorTopOf(b, floor.k + 1);
    // (floor.info.ceilH: a declared ceiling lower than the slab, a house's
    // top storey under its roof carpentry)
    const ceil = (floor.info && floor.info.ceilH > 1.8) ? y0 + floor.info.ceilH
      : (floor.k + 1 < (Array.isArray(b.floorTops) ? b.floorTops.length : (b.storeys | 0) + 1))
      ? nextTop - 0.2 : y0 + FH - 0.2;                // underside of the slab above
    // finished floor top: >= 12 mm over the eager covering (CBZ.INTERIOR_FINISH,
    // itself 8-12 mm over the slab) so the floor overlay never z-fights at range
    const fy = y0 + (CBZ.INTERIOR_FINISH != null ? CBZ.INTERIOR_FINISH : 0.008) + 0.012;
    // THE CORE IS SACRED: the lift chase, the stair core (reserved by every
    // multi-storey shell at birth, whether or not it is built yet) and the
    // landing in front of the stair door (b.keepRects) take nothing a planner
    // draws — no partition, no furniture, no collider — on any floor.
    const SHAFTS = [], MOUTHS = [];
    // (a hole that opens only some slabs, a grand stair's or the flagship's
    // hangar bay, is a core on the storeys it opens and plain floor on the
    // rest: it used to bar the middle of all 52 storeys of the flagship, so
    // every table, bed and counter drawn there was silently dropped)
    for (let i = 0, sr = b.shaftRects || []; i < sr.length; i++) {
      const lv = sr[i].levels;
      if (lv && lv.indexOf(floor.k) < 0 && lv.indexOf(floor.k + 1) < 0) continue;
      SHAFTS.push({ x0: sr[i].x0 - 0.1, x1: sr[i].x1 + 0.1, z0: sr[i].z0 - 0.1, z1: sr[i].z1 + 0.1 });
    }
    for (let i = 0, kr = b.keepRects || []; i < kr.length; i++)
      MOUTHS.push({ x0: kr[i].x0 - 0.1, x1: kr[i].x1 + 0.1, z0: kr[i].z0 - 0.1, z1: kr[i].z1 + 0.1 });
    function hits(L, x0, x1, z0, z1) {
      for (let i = 0; i < L.length; i++) {
        const R = L[i];
        if (x1 > R.x0 && x0 < R.x1 && z1 > R.z0 && z0 < R.z1) return true;
      }
      return false;
    }
    function inCore(x0, x1, z0, z1) { return hits(SHAFTS, x0, x1, z0, z1) || hits(MOUTHS, x0, x1, z0, z1); }
    function bucket(key) {
      let k = buckets[key];
      if (!k) k = buckets[key] = { key: key, pos: [], nor: [], col: [], uv: [], idx: [], tex: key !== "flat" && key !== "set" && key !== "glow" && key !== "glass" };
      return k;
    }
    // ONE box. (x,y,z) is the CENTRE in building-local space; o.mat picks a
    // texture bucket (else flat colour), o.glow makes it unlit/self-lit,
    // o.solid adds a collider, o.faces is a 6-bit mask (+x,-x,+y,-y,+z,-z).
    // o.yaw turns the box about its own vertical axis (a facet of a curved
    // wall); its UVs stay world-scaled along the turned faces. o.free: the
    // caller already kept clear of the core (a state plan cuts its own runs
    // round the stair and the shaft), so the core guard is not asked again.
    function box(x, y, z, w, h, d, color, o) {
      // The artwork, directory lettering, washer displays and sink insets
      // are deliberately only 1–2 mm thick. Reject degenerate faces only.
      if (!(w >= 0.001 && h >= 0.001 && d >= 0.001)) return null;
      o = o || {};
      if (o.shape) return prim(x, y, z, w, h, d, color, o);
      const yaw = o.yaw || 0, cy = Math.cos(yaw), sy = Math.sin(yaw);
      const rx = yaw ? Math.abs(cy) * w / 2 + Math.abs(sy) * d / 2 : w / 2;
      const rz = yaw ? Math.abs(sy) * w / 2 + Math.abs(cy) * d / 2 : d / 2;
      // (a flat finish may cover the landing mouth, which is floor — never a shaft, which is a hole)
      if (!o.free) {
        if (SHAFTS.length && hits(SHAFTS, x - rx, x + rx, z - rz, z + rz)) return null;
        if (MOUTHS.length && h > 0.05 && hits(MOUTHS, x - rx, x + rx, z - rz, z + rz)) return null;
      }
      const key = o.glow ? "glow" : o.glass ? "glass" : (o.mat || "flat");
      const bk = bucket(key);
      const hw = w / 2, hh = h / 2, hd = d / 2;
      later.push(function () {
      const c = hexRGB(color == null ? 0xffffff : color);
      const sc = bk.tex ? (o.uv || TEX_SCALE[key] || 2) : 1;
      let mask = o.faces == null ? 63 : o.faces;
      if (o.faces == null && y - hh <= fy + 0.03) mask &= ~8;            // no underside on the floor
      if (o.faces == null && y + hh >= ceil - 0.02) mask &= ~4;           // …or top against the ceiling
      for (let f = 0; f < 6; f++) {
        if (!(mask & (1 << f))) continue;
        const F = FACES[f];
        const ext = [hw, hh, hd];
        const ua = F.u, va = F.v;
        // the face's normal and axes turned into the building frame
        const nx = F.n[0] * cy + F.n[2] * sy, ny = F.n[1], nz = -F.n[0] * sy + F.n[2] * cy;
        const ux = ua[0] * cy + ua[2] * sy, uz = -ua[0] * sy + ua[2] * cy;
        const vx = va[0] * cy + va[2] * sy, vz = -va[0] * sy + va[2] * cy;
        const uh = Math.abs(ua[0]) * ext[0] + Math.abs(ua[1]) * ext[1] + Math.abs(ua[2]) * ext[2];
        const vh = Math.abs(va[0]) * ext[0] + Math.abs(va[1]) * ext[1] + Math.abs(va[2]) * ext[2];
        const lcx = F.n[0] * hw, lcz = F.n[2] * hd;
        const cxp = x + lcx * cy + lcz * sy, cyp = y + ny * hh, czp = z - lcx * sy + lcz * cy;
        const base = bk.pos.length / 3;
        for (let q = 0; q < 4; q++) {
          const su = (q === 0 || q === 3) ? -1 : 1, sv = (q < 2) ? -1 : 1;
          const px = cxp + ux * su * uh + vx * sv * vh;
          const py = cyp + ua[1] * su * uh + va[1] * sv * vh;
          const pz = czp + uz * su * uh + vz * sv * vh;
          bk.pos.push(px, py, pz);
          bk.nor.push(nx, ny, nz);
          bk.col.push(c[0], c[1], c[2]);
          if (bk.tex) {
            // world-scaled UVs: the texture keeps its real size on any box
            const wu = (px + ox) * ux + py * ua[1] + (pz + oz) * uz;
            const wv = (px + ox) * vx + py * va[1] + (pz + oz) * vz;
            bk.uv.push(wu / sc, wv / sc);
          }
        }
        bk.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      });
      if (o.solid) { const c = solid(x - rx, x + rx, z - rz, z + rz, y - hh, y + hh); if (c && o.mat && /glass/i.test(o.mat)) c.noLook = true; }
      return true;
    }
    /* ROUND THINGS. A turned leg, a rolled sofa arm, a candle sleeve, a brass
       knob, a crystal drop: a box cannot be any of them. (x,y,z) the centre,
       building-local, as box():
         o.shape "cyl"   an upright cylinder, an ellipse w (x) by d (z), h tall;
                         o.faces bit 4 / 8 = the top / bottom cap; o.taper = the
                         foot's size over the head's (1 = straight)
         o.shape "hcyl"  a cylinder lying along the piece's own x (o.yaw turns
                         it): w long, h by d across; bits 1 / 2 = its end caps
         o.shape "oct"   a cut drop: an eight-faced bipyramid w x h x d
       o.seg sides (default 12). Normals are smooth round the barrel, so the
       baked light rolls over it the way it rolls over a turned thing. */
    function prim(x, y, z, w, h, d, color, o) {
      const bk = bucket(o.glow ? "glow" : o.glass ? "glass" : (o.mat || "flat"));
      later.push(function () { primNow(bk, x, y, z, w, h, d, color, o); });
      return true;
    }
    function primNow(bk, x, y, z, w, h, d, color, o) {
      const yaw = o.yaw || 0, cy = Math.cos(yaw), sy = Math.sin(yaw), key = bk.key;
      const c = hexRGB(color == null ? 0xffffff : color);
      const sc = bk.tex ? (o.uv || TEX_SCALE[key] || 2) : 1;
      const faces = o.faces == null ? 63 : o.faces;
      const n = Math.max(4, o.seg | 0 || 12);
      // a local point / normal into the building frame
      const V = function (lx, ly, lz, nx, ny, nz, u, v) {
        bk.pos.push(x + lx * cy + lz * sy, y + ly, z - lx * sy + lz * cy);
        const wx = nx * cy + nz * sy, wz = -nx * sy + nz * cy, l = Math.hypot(wx, ny, wz) || 1;
        bk.nor.push(wx / l, ny / l, wz / l);
        bk.col.push(c[0], c[1], c[2]);
        if (bk.tex) bk.uv.push(u / sc, v / sc);
        return bk.pos.length / 3 - 1;
      };
      const tri = function (a, b2, c2) { bk.idx.push(a, b2, c2); };
      let rx, ry, rz;
      if (o.shape === "oct") {
        rx = w / 2; ry = h / 2; rz = d / 2;
        const P6 = [[0, ry, 0], [0, -ry, 0], [rx, 0, 0], [0, 0, rz], [-rx, 0, 0], [0, 0, -rz]];
        for (let i = 0; i < 4; i++) {
          const a = P6[2 + i], b2 = P6[2 + (i + 1) % 4];
          for (const tip of [P6[0], P6[1]]) {
            // the facet's own normal, wound outward
            let p0 = tip, p1 = a, p2 = b2;
            const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const mx = (p0[0] + p1[0] + p2[0]), my = (p0[1] + p1[1] + p2[1]), mz = (p0[2] + p1[2] + p2[2]);
            if (nx * mx + ny * my + nz * mz < 0) { const q = p1; p1 = p2; p2 = q; nx = -nx; ny = -ny; nz = -nz; }
            const i0 = V(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0), i1 = V(p1[0], p1[1], p1[2], nx, ny, nz, 0.1, 0), i2 = V(p2[0], p2[1], p2[2], nx, ny, nz, 0, 0.1);
            tri(i0, i1, i2);
          }
        }
        return true;
      }
      // (a barrel is a strip of n+1 shared columns, a cap a fan round one
      // shared centre: about a third of the vertices of quads and loose fans)
      if (o.shape === "hcyl") {
        // the barrel along local x; the ring in (y, z)
        const hx = w / 2; ry = h / 2; rz = d / 2;
        const R = (ry + rz) / 2, A0 = [], A1 = [];
        for (let i = 0; i <= n; i++) {
          const a = i / n * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
          A0.push(V(-hx, ry * c, rz * sn, 0, c / ry, sn / rz, -hx, R * a));
          A1.push(V(hx, ry * c, rz * sn, 0, c / ry, sn / rz, hx, R * a));
        }
        for (let i = 0; i < n; i++) { tri(A0[i], A0[i + 1], A1[i + 1]); tri(A0[i], A1[i + 1], A1[i]); }
        for (const e of [1, -1]) {
          if (!(faces & (e > 0 ? 1 : 2))) continue;
          const m = V(e * hx, 0, 0, e, 0, 0, 0, 0), ring = [];
          for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI; ring.push(V(e * hx, ry * Math.cos(a), rz * Math.sin(a), e, 0, 0, ry * Math.cos(a), rz * Math.sin(a))); }
          for (let i = 0; i < n; i++) { if (e > 0) tri(m, ring[i], ring[i + 1]); else tri(m, ring[i + 1], ring[i]); }
        }
        return true;
      }
      // "cyl": upright. o.taper: the foot's size over the head's (a turned
      // leg 0.7, a shade wider at its mouth 2.5); w and d are the head's
      rx = w / 2; rz = d / 2;
      const tp = o.taper > 0 ? o.taper : 1;
      const hh = h / 2, R = (rx + rz) / 2, B0 = [], B1 = [];
      for (let i = 0; i <= n; i++) {
        const a = i / n * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
        B0.push(V(rx * tp * c, -hh, rz * tp * sn, c / rx, 0, sn / rz, R * a, -hh));
        B1.push(V(rx * c, hh, rz * sn, c / rx, 0, sn / rz, R * a, hh));
      }
      for (let i = 0; i < n; i++) { tri(B0[i], B1[i], B1[i + 1]); tri(B0[i], B1[i + 1], B0[i + 1]); }
      for (const e of [1, -1]) {
        if (!(faces & (e > 0 ? 4 : 8))) continue;
        const m = V(0, e * hh, 0, 0, e, 0, 0, 0), ring = [], k = e > 0 ? 1 : tp;
        for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI; ring.push(V(rx * k * Math.cos(a), e * hh, rz * k * Math.sin(a), 0, e, 0, rx * Math.cos(a), rz * Math.sin(a))); }
        for (let i = 0; i < n; i++) { if (e > 0) tri(m, ring[i + 1], ring[i]); else tri(m, ring[i], ring[i + 1]); }
      }
      return true;
    }
    /* A BAR BETWEEN TWO POINTS (building-local): a handrail, a stair's
       stringer, a sloped soffit board, a brace. `sv` is its section up the
       bar's own vertical, `sl` across it; o.mat / o.glow as box(). A box()
       turns about the vertical only, and a stair is the one thing in a house
       that is not level. Never core-guarded: the caller is drawing the stair. */
    function beam(x0, y0, z0, x1, y1, z1, sv, sl, color, o) {
      o = o || {};
      let ax = x1 - x0, ay = y1 - y0, az = z1 - z0;
      const L = Math.hypot(ax, ay, az);
      if (!(L > 0.01 && sv > 0.002 && sl > 0.002)) return null;
      ax /= L; ay /= L; az /= L;
      let lx = az, lz = -ax;                            // across the bar, level
      const ll = Math.hypot(lx, lz);
      if (ll < 1e-5) { lx = 1; lz = 0; } else { lx /= ll; lz /= ll; }
      const vx = lz * ay, vy = lx * az - lz * ax, vz = -lx * ay;   // the bar's own up
      const key = o.glow ? "glow" : (o.mat || "flat");
      const bk = bucket(key);
      later.push(function () {
      const c = hexRGB(color == null ? 0xffffff : color);
      const sc = bk.tex ? (o.uv || TEX_SCALE[key] || 2) : 1;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
      const A = [ax * L / 2, ay * L / 2, az * L / 2], V = [vx * sv / 2, vy * sv / 2, vz * sv / 2], S = [lx * sl / 2, 0, lz * sl / 2];
      const Q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const face = function (N, U, W, sg, ul, wl) {
        const nx = N[0] * sg, ny = N[1] * sg, nz = N[2] * sg;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const base = bk.pos.length / 3;
        for (let i = 0; i < 4; i++) {
          bk.pos.push(cx + nx + U[0] * Q[i][0] + W[0] * Q[i][1], cy + ny + U[1] * Q[i][0] + W[1] * Q[i][1], cz + nz + U[2] * Q[i][0] + W[2] * Q[i][1]);
          bk.nor.push(nx / nl, ny / nl, nz / nl);
          bk.col.push(c[0], c[1], c[2]);
          if (bk.tex) bk.uv.push(Q[i][0] * ul / sc, Q[i][1] * wl / sc);
        }
        // wound to face along the normal
        const kx = U[1] * W[2] - U[2] * W[1], ky = U[2] * W[0] - U[0] * W[2], kz = U[0] * W[1] - U[1] * W[0];
        if (kx * nx + ky * ny + kz * nz >= 0) bk.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else bk.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      };
      for (const sg of [1, -1]) {
        if (!o.noEnds) face(A, S, V, sg, sl / 2, sv / 2);
        face(V, A, S, sg, L / 2, sl / 2);
        face(S, A, V, sg, L / 2, sv / 2);
      }
      });
      return true;
    }
    function solid(x0, x1, z0, z1, ya, yb) {
      if (inCore(Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1))) return;
      const c = { minX: ox + Math.min(x0, x1), maxX: ox + Math.max(x0, x1), minZ: oz + Math.min(z0, z1),
                  maxZ: oz + Math.max(z0, z1), y0: ya, y1: yb, ref: null, _fitout: site.key };
      cols.push(c);
      return c;
    }
    // a subdivided floor/ceiling plane so baked light can pool on it. `holes`
    // are rects to leave open (stair wells, lift shafts): a floor takes this
    // storey's, a ceiling (o.down) the slab ABOVE's. The rect is CUT at every
    // hole edge first and each remaining piece subdivided, so the opening is
    // exactly the well (whole cells touching a hole used to be dropped: a
    // ragged metre-wide bite round every stair, and a bath's tile floating
    // in a gap of missing parquet).
    function cutRects(x0, z0, x1, z1, holes) {
      let out = [{ x0: x0, z0: z0, x1: x1, z1: z1 }];
      for (let h = 0; h < holes.length; h++) {
        const R = holes[h];
        const next = [];
        for (let i = 0; i < out.length; i++) {
          const c = out[i];
          if (R.x1 <= c.x0 || R.x0 >= c.x1 || R.z1 <= c.z0 || R.z0 >= c.z1) { next.push(c); continue; }
          if (R.z0 > c.z0) next.push({ x0: c.x0, x1: c.x1, z0: c.z0, z1: R.z0 });
          if (R.z1 < c.z1) next.push({ x0: c.x0, x1: c.x1, z0: R.z1, z1: c.z1 });
          const a = Math.max(c.z0, R.z0), b2 = Math.min(c.z1, R.z1);
          if (R.x0 > c.x0) next.push({ x0: c.x0, x1: R.x0, z0: a, z1: b2 });
          if (R.x1 < c.x1) next.push({ x0: R.x1, x1: c.x1, z0: a, z1: b2 });
        }
        out = next;
      }
      return out;
    }
    function plane(x0, z0, x1, z1, y, matKey, tint, o) {
      o = o || {};
      const down = !!o.down;
      if (!down && y > fy && y < fy + 0.012) y = fy + 0.012;
      const pcs = cutRects(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), o.holes || (down ? CEIL_HOLES : HOLES));
      for (let i = 0; i < pcs.length; i++) {
        const p = pcs[i];
        if (p.x1 - p.x0 > 0.01 && p.z1 - p.z0 > 0.01) planeRect(p.x0, p.z0, p.x1, p.z1, y, matKey, tint, o);
      }
    }
    function planeRect(x0, z0, x1, z1, y, matKey, tint, o) {
      const bk = bucket(matKey);
      later.push(function () { planeNow(bk, x0, z0, x1, z1, y, matKey, tint, o); });
    }
    function planeNow(bk, x0, z0, x1, z1, y, matKey, tint, o) {
      const c = hexRGB(tint == null ? 0xffffff : tint);
      const cell = o.cell || 1.0;
      const nxc = Math.max(1, Math.ceil((x1 - x0) / cell)), nzc = Math.max(1, Math.ceil((z1 - z0) / cell));
      const dx = (x1 - x0) / nxc, dz = (z1 - z0) / nzc;
      const down = !!o.down, sc = TEX_SCALE[matKey] || 2;
      for (let i = 0; i < nxc; i++) for (let j = 0; j < nzc; j++) {
        const ax = x0 + i * dx, az = z0 + j * dz, bx = ax + dx, bz = az + dz;
        const base = bk.pos.length / 3;
        const P4 = down ? [[ax, bz], [ax, az], [bx, az], [bx, bz]] : [[ax, az], [ax, bz], [bx, bz], [bx, az]];
        for (let q = 0; q < 4; q++) {
          bk.pos.push(P4[q][0], y, P4[q][1]);
          bk.nor.push(0, down ? -1 : 1, 0);
          bk.col.push(c[0], c[1], c[2]);
          if (bk.tex) bk.uv.push((P4[q][0] + ox) / sc, -(P4[q][1] + oz) / sc);
        }
        bk.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    // A PARTITION: axis "x" runs along x at fixed z=at; "z" along z at x=at.
    // gaps: [{c, w, h}] doorways (h default 2.1). Both faces take `mat` with
    // `tint` (paint); lintels close the wall above each gap. Solid.
    function wall(axis, at, from, to, o) {
      o = o || {};
      const t = o.t || 0.12, wh = Math.min(o.h || (ceil - y0), ceil - y0);
      const lo = Math.min(from, to), hi = Math.max(from, to);
      const gaps = (o.gaps || []).slice().sort(function (a, b2) { return a.c - b2.c; });
      let cur = lo;
      const mat = o.mat || "plaster", tint = o.tint == null ? 0xe9e4da : o.tint;
      const seg = function seg(a, c2, ya, yb) {
        if (c2 - a < 0.02 || yb - ya < 0.02) return;
        // a partition that runs into the lift chase / stair core / its landing
        // stops at it (the core's own wall closes the gap) instead of being
        // dropped whole by box()'s core guard
        for (const L of [SHAFTS, MOUTHS]) for (let i = 0; i < L.length; i++) {
          const R = L[i];
          const c0 = axis === "x" ? R.z0 : R.x0, c1 = axis === "x" ? R.z1 : R.x1;
          const r0 = axis === "x" ? R.x0 : R.z0, r1 = axis === "x" ? R.x1 : R.z1;
          if (at + t / 2 <= c0 || at - t / 2 >= c1 || c2 <= r0 || a >= r1) continue;
          seg(a, Math.min(c2, r0), ya, yb);
          seg(Math.max(a, r1), c2, ya, yb);
          return;
        }
        const mid = (a + c2) / 2, cy = (ya + yb) / 2;
        if (axis === "x") box(mid, cy, at, c2 - a, yb - ya, t, tint, { mat: mat, solid: ya < y0 + 1.8 });
        else box(at, cy, mid, t, yb - ya, c2 - a, tint, { mat: mat, solid: ya < y0 + 1.8 });
      };
      for (let i = 0; i < gaps.length; i++) {
        const g = gaps[i], g0 = Math.max(lo, g.c - g.w / 2), g1 = Math.min(hi, g.c + g.w / 2);
        seg(cur, g0, y0, y0 + wh);
        seg(g0, g1, y0 + (g.h || 2.1), y0 + wh);       // lintel / wall over the door
        // a painted door casing, because a hole in plaster reads as damage
        if (!o.noCasing && g1 - g0 > 0.5) {
          const ch = g.h || 2.1, cc = o.casing == null ? 0xf2efe8 : o.casing;
          if (axis === "x") {
            // (1 cm into the opening on three sides: ending where the wall ends, the
            // paint and the plaster lay in one plane in every doorway of the city)
            box(g0 - 0.02, y0 + ch / 2, at, 0.06, ch, t + 0.04, cc);
            box(g1 + 0.02, y0 + ch / 2, at, 0.06, ch, t + 0.04, cc);
            box((g0 + g1) / 2, y0 + ch + 0.02, at, g1 - g0 + 0.1, 0.06, t + 0.04, cc);
          } else {
            box(at, y0 + ch / 2, g0 - 0.02, t + 0.04, ch, 0.06, cc);
            box(at, y0 + ch / 2, g1 + 0.02, t + 0.04, ch, 0.06, cc);
            box(at, y0 + ch + 0.02, (g0 + g1) / 2, t + 0.04, 0.06, g1 - g0 + 0.1, cc);
          }
        }
        // THE DOOR ITSELF, standing open against the room (g.leaf = {hinge:
        // -1|+1 which jamb, side: -1|+1 which room it swings into}). A doorway
        // in a home has a door in it; a hole with a casing and no leaf reads
        // as a building site. Not solid: it is open flat to a wall.
        if (g.leaf && g1 - g0 > 0.5) {
          const ch = (g.h || 2.1) - 0.02, lw = g1 - g0 - 0.05, hs = g.leaf.hinge < 0 ? g0 + 0.035 : g1 - 0.035;
          const sd = g.leaf.side < 0 ? -1 : 1, pc = at + sd * (t / 2 + lw / 2 + 0.01);
          const lc = g.leaf.color == null ? 0xf1eee7 : g.leaf.color, kc = 0xb9b4aa;
          if (axis === "x") {
            box(hs, y0 + 0.01 + ch / 2, pc, 0.04, ch, lw, lc);
            for (const e of [-1, 1]) box(hs + e * 0.022, y0 + 0.01 + ch * 0.36, pc, 0.004, ch * 0.5, lw - 0.16, 0xe4e0d7);   // lower panel
            for (const e of [-1, 1]) box(hs + e * 0.03, y0 + 1.0, at + sd * (t / 2 + lw - 0.07), 0.02, 0.03, 0.12, kc);  // lever
          } else {
            box(pc, y0 + 0.01 + ch / 2, hs, lw, ch, 0.04, lc);
            for (const e of [-1, 1]) box(pc, y0 + 0.01 + ch * 0.36, hs + e * 0.022, lw - 0.16, ch * 0.5, 0.004, 0xe4e0d7);
            for (const e of [-1, 1]) box(at + sd * (t / 2 + lw - 0.07), y0 + 1.0, hs + e * 0.03, 0.12, 0.03, 0.02, kc);
          }
        }
        cur = g1;
      }
      seg(cur, hi, y0, y0 + wh);
      // skirting both sides, broken at the gaps
      if (!o.noSkirt) {
        let a = lo;
        const sk = o.skirt == null ? 0xf2efe8 : o.skirt;
        const runs = [];
        for (let i = 0; i < gaps.length; i++) { runs.push([a, gaps[i].c - gaps[i].w / 2]); a = gaps[i].c + gaps[i].w / 2; }
        runs.push([a, hi]);
        for (let i = 0; i < runs.length; i++) {
          const r0 = Math.max(lo, runs[i][0]), r1 = Math.min(hi, runs[i][1]);
          if (r1 - r0 < 0.05) continue;
          if (axis === "x") box((r0 + r1) / 2, fy + 0.05, at, r1 - r0, 0.1, t + 0.03, sk);
          else box(at, fy + 0.05, (r0 + r1) / 2, t + 0.03, 0.1, r1 - r0, sk);
        }
      }
    }
    // A SKIN: paint a thin finish panel over an existing (eager) wall face,
    // offset `off` into the room. side = +1/-1 (which way the room is).
    function skin(axis, at, from, to, side, o) {
      o = o || {};
      const h = Math.min(o.h || (ceil - fy), ceil - fy), cy = fy + h / 2;
      const off = at + side * 0.012;
      const lo = Math.min(from, to), hi = Math.max(from, to);
      const gaps = o.gaps || [];
      let cur = lo;
      const put = function (a, c2, ya, yb) {
        if (c2 - a < 0.02) return;
        const face = axis === "x" ? (side > 0 ? 16 : 32) : (side > 0 ? 1 : 2);
        if (axis === "x") box((a + c2) / 2, (ya + yb) / 2, off, c2 - a, yb - ya, 0.01, o.tint, { mat: o.mat || "plaster", faces: face });
        else box(off, (ya + yb) / 2, (a + c2) / 2, 0.01, yb - ya, c2 - a, o.tint, { mat: o.mat || "plaster", faces: face });
      };
      for (let i = 0; i < gaps.length; i++) {
        const g0 = gaps[i].c - gaps[i].w / 2, g1 = gaps[i].c + gaps[i].w / 2;
        put(cur, g0, fy, fy + h);
        put(g0, g1, y0 + (gaps[i].h || 2.1), fy + h);
        cur = g1;
      }
      put(cur, hi, fy, fy + h);
      if (!o.noSkirt) {
        const sk = o.skirt == null ? 0xf2efe8 : o.skirt;
        let a = lo;
        const runs = [];
        for (let i = 0; i < gaps.length; i++) { runs.push([a, gaps[i].c - gaps[i].w / 2]); a = gaps[i].c + gaps[i].w / 2; }
        runs.push([a, hi]);
        for (let i = 0; i < runs.length; i++) {
          const r0 = runs[i][0], r1 = runs[i][1];
          if (r1 - r0 < 0.05) continue;
          if (axis === "x") box((r0 + r1) / 2, fy + 0.05, at + side * 0.025, r1 - r0, 0.1, 0.03, sk);
          else box(at + side * 0.025, fy + 0.05, (r0 + r1) / 2, 0.03, 0.1, r1 - r0, sk);
        }
      }
    }
    // THE FITTINGS, as the things they are. Each one is a mounting that is
    // NOT lit (a ring, a canopy, a housing) around the part that IS (the
    // diffuser, the underside of a shade, the bulb), because a lamp you can
    // read is a dark or pale object with a bright face, not a glowing cube.
    function fixture(x, z, kind, o, col) {
      o = o || {};
      if (CBZ.fitoutProps && CBZ.fitoutProps.fitting && CBZ.fitoutProps.fitting(B, x, z, kind, o)) return;      // a home's, with its form (city/fitout_parts.js)
      if (kind === "panel") {                          // 600x600 LED lay-in panel in the T-bar grid
        box(x, ceil - 0.024, z, 0.62, 0.02, 0.62, 0xd2d4d2);
        box(x, ceil - 0.038, z, 0.56, 0.008, 0.56, 0xf8f8f3, { glow: true, faces: 8 });
      } else if (kind === "strip") {                   // surface batten: housing + opal diffuser
        const L = o.len || 1.2, ax = o.axis === "z";
        box(x, ceil - 0.048, z, ax ? 0.12 : L, 0.07, ax ? L : 0.12, 0xdadcdb);
        box(x, ceil - 0.088, z, ax ? 0.07 : L - 0.06, 0.016, ax ? L - 0.06 : 0.07, 0xfdfcf6, { glow: true });
        box(x, ceil - 0.022, z, ax ? 0.14 : L + 0.02, 0.018, ax ? L + 0.02 : 0.14, 0xc9cbca);
      } else if (kind === "pendant") {                 // canopy, cord, a drum shade lit from inside
        const dy = o.drop || 0.7, sh = o.shade == null ? 0x2b2e33 : o.shade;
        box(x, ceil - 0.015, z, 0.12, 0.03, 0.12, 0xe6e4de);                         // canopy
        box(x, ceil - dy / 2, z, 0.012, dy, 0.012, 0x1e1e1e);                         // cord
        box(x, ceil - dy - 0.03, z, 0.05, 0.06, 0.05, 0x3a3a3a);                      // lamp holder
        box(x, ceil - dy - 0.06, z, 0.22, 0.04, 0.22, sh);                            // shade crown
        box(x, ceil - dy - 0.14, z, 0.34, 0.12, 0.34, sh);                            // shade drum
        box(x, ceil - dy - 0.2, z, 0.3, 0.004, 0.3, col, { glow: true, faces: 8 });  // the lit mouth
        box(x, ceil - dy - 0.13, z, 0.07, 0.08, 0.07, 0xfff4dc, { glow: true, faces: 8 });   // bulb in the shade
      } else if (kind === "bulb") {                    // bare lamp on a flex: holder + pear bulb
        const dy = o.drop || 0.45;
        box(x, ceil - dy / 2, z, 0.01, dy, 0.01, 0x151515);
        box(x, ceil - dy - 0.025, z, 0.035, 0.05, 0.035, 0x2a2a2a);
        box(x, ceil - dy - 0.075, z, 0.06, 0.06, 0.06, 0xfff0c0, { glow: true });
        box(x, ceil - dy - 0.115, z, 0.04, 0.02, 0.04, 0xfff0c0, { glow: true });
      } else if (kind === "can") {                     // recessed downlight: a trim ring and its lens
        box(x, ceil - 0.008, z, 0.2, 0.016, 0.2, 0xe6e6e2);
        box(x, ceil - 0.0175, z, 0.13, 0.002, 0.13, 0xfffaf0, { glow: true, faces: 8 });
      } else if (kind === "dome") {                    // flush ceiling dome: ring, stepped opal bowl
        box(x, ceil - 0.01, z, 0.36, 0.02, 0.36, 0xe4e2dc);
        box(x, ceil - 0.04, z, 0.3, 0.04, 0.3, 0xf6f2e8, { glow: true });
        box(x, ceil - 0.07, z, 0.2, 0.025, 0.2, 0xfbf8f0, { glow: true });
        box(x, ceil - 0.086, z, 0.03, 0.008, 0.03, 0xb9b6ae);                         // finial
      }
    }
    // A LIGHT: a fixture you can see + a baked light source. kind:
    //   "panel" 600×600 office troffer · "strip" batten · "pendant" drop shade
    //   "bulb" bare bulb on a cord (hideouts) · "dome" flush ceiling dome
    //   "none" source only (a lamp drew its own shade)
    function light(x, z, o) {
      o = o || {};
      const kind = o.kind || "dome", col = o.color == null ? 0xfff1d6 : o.color;
      const ly = o.y != null ? o.y : ceil - 0.05;
      fixture(x, z, kind, o, col);
      const src = { x: x, y: kind === "pendant" ? ceil - (o.drop || 0.7) - 0.2 : ly - 0.1, z: z,
                    r: o.r || 5.5, i: o.i == null ? 0.75 : o.i, rect: o.rect || null,
                    c: hexRGB(col) };
      lights.push(src);
      return src;
    }
    function lamp(x, z, yTop, o) {                     // a table/floor lamp's glow (the stand is the caller's)
      o = o || {};
      const src = { x: x, y: yTop, z: z, r: o.r || 3.2, i: o.i == null ? 0.45 : o.i, rect: o.rect || null,
                    c: hexRGB(o.color == null ? 0xffd9a0 : o.color) };
      lights.push(src);
      return src;
    }
    // THE KIT BRIDGE — CBZ.furnish through this builder's buckets.
    // An emissive kit part is self-lit here only when it is a LIGHT or a
    // SCREEN (ei >= 0.34: glass, a lamp's open mouth). A lampshade's fabric
    // (ei ~0.3) is lit by the lamp's baked source like any other surface, so
    // it reads as cloth with light behind it and not as a glowing block.
    function kitBox(lx, ly, lz, w, h, d, color, o) {
      const lit = o && o.emissive != null && (o.ei == null || o.ei >= 0.34), FK = CBZ.forms, G = FK && o && (o.furnShape || o.mat || o.turn) ? FK.shape(o.furnShape || { round: 0 }, w, h, d) : null;
      if (G) {                                       // (its real form, city/forms.js, and what it is made of)
        if (inCore(lx - w / 2, lx + w / 2, lz - d / 2, lz + d / 2)) return true;
        const key = lit ? "glow" : o.glass ? "glass" : o.mat === "grain" && !FK.timber(color) ? "paint" : (o.mat || "flat"), bk = bucket(key);
        later.push(function () { FK.emit(bk, G, lx, ly, lz, o.turn || 0, hexRGB(color), TEX_SCALE[key] || 1, o); });
      } else box(lx, ly, lz, w, h, d, color, lit ? { glow: true } : null);
      // THE KIT'S COLLIDERS. This dropped o.solid on the floor, so every
      // fit-out sofa, bed, desk and chair was a picture you walked through.
      // The kit hands its own band (a seat is solid floor-to-cushion, its
      // back and arms higher); solid() ledgers it with the floor's colliders,
      // so it dies with the floor like every wall here.
      if (o && o.solid) {
        const T = o.turn || 0, tc = Math.abs(Math.cos(T)), ts = Math.abs(Math.sin(T)), rx = (w * tc + d * ts) / 2, rz = (w * ts + d * tc) / 2;
        const c = solid(lx - rx, lx + rx, lz - rz, lz + rz,
          o.y0 != null ? o.y0 : ly - h / 2, o.y1 != null ? o.y1 : ly + h / 2);
        if (c && o.noStep) c.noStep = true;   // furniture: a blocker, never a stair
      }
      return true;
    }
    kitBox.turns = kitBox.finish = true;           // (a piece may stand at any angle here, and says what it is made of)
    // four-cornered faces about a point (city/furniture.js form: a tree in a pot): straight into the floor's one paint
    kitBox.faces = function (list, hex, X, Y, Z) {
      const bk = bucket("flat");
      later.push(function () {
        const c = hexRGB(hex);
        for (const q of list) {
          const base = bk.pos.length / 3;
          for (let k = 0; k < 4; k++) { bk.pos.push(X + q[k * 3], Y + q[k * 3 + 1], Z + q[k * 3 + 2]); bk.nor.push(q[12], q[13], q[14]); bk.col.push(c[0], c[1], c[2]); if (bk.tex) bk.uv.push(0, 0); }
          bk.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      });
    };
    // the loose pieces' surface: the fit-out's own (mottle + the night
    // self-light), on the shared white vertex-colour body the pool draws with
    function looseHost() {
      return { parent: FG, ledger: looseCols, owner: OWNER, material: looseMat(), mode: "city" };
    }
    // A LOOSE PIECE drawn by the caller: build(box) records its boxes ONCE per
    // key in the piece's own frame (floor y=0, front +z, box(x, y, z, w, h, d,
    // hex) by CENTRE). Returns the pushables record, or null (the caller then
    // draws it static, as before).
    function loose(key, x, z, yaw, build, o) {
      o = o || {};
      const PB = CBZ.pushables;
      if (!PB || !PB.piece) return null;
      return PB.piece({
        key: "fit:" + key, build: build, parent: FG, material: looseMat(),
        ox: ox, oz: oz, oy: 0, lx: x, lz: z, y: o.y != null ? o.y : fy, yaw: yaw || 0,
        mass: o.mass || 6, tip: o.tip !== false, seatRec: o.seatRec || null,
        owner: OWNER, ledger: looseCols, mode: "city", kind: key,
      });
    }
    function furn(name, x, z, yaw, o) {
      const F = CBZ.furnish;
      if (!F || typeof F[name] !== "function") return null;
      const oo = { box: kitBox, ox: ox, oz: oz, frameYaw: b.frameYaw || 0, lot: site.lot || null };
      // chairs and stools (and a desk's own chair, a table's ring) are loose
      if (!(o && o.loose === false)) oo.loose = looseHost();
      if (o) for (const k in o) if (oo[k] === undefined) oo[k] = o[k];
      let r = null;
      const yy = o && o.atY != null ? o.atY : fy;           // a piece on a sill or a worktop
      try { r = name === "lamp" ? F.lamp(x, yy, z, oo) : F[name](x, yy, z, yaw || 0, oo); } catch (e) { r = null; }
      if (r) pieces.push({ tag: name, x: x, z: z, w: r.w, d: r.d, yaw: yaw || 0 });
      if (r && yy === fy && CBZ.roomShade) CBZ.roomShade.piece(B, name, x, z, yaw || 0, r);
      return r;
    }
    // world <-> local helpers the planners need
    const B = {
      bucket: bucket, later: later, inCore: inCore, rooms: [],       // for what draws itself (city/forms.js), and the rooms light lies in (city/roomshade.js)
      site: site, b: b, floor: floor, lot: site.lot, k: floor.k, y0: y0, fy: fy, ceil: ceil, FH: FH,
      ox: ox, oz: oz, rect: floor.rect, info: floor.info || {},
      box: box, beam: beam, plane: plane, wall: wall, skin: skin, light: light, lamp: lamp, furn: furn, solid: solid, loose: loose,
      unitDoor: function (rec) {
        const D = CBZ.cityUnitDoors;
        if (!D || !D.add || !rec) return null;
        // add a lazy door on this floor's group so freeFloor disposes it cleanly
        const c = rec.col || null;
        if (c && cols.indexOf(c) < 0) cols.push(c);
        rec.root = rec.root || FG;
        // A leaf uses its parent's world matrix to find the hinge. FG has
        // no parent until finishSteps commits this floor. Registering now
        // put cell and sauna doors a whole building origin out of place.
        pendingDoors.push(rec);
        return rec;
      },
      fixture: function (x, z, o) { o = o || {}; fixture(x, z, o.kind || "panel", o, o.color == null ? 0xfff1d6 : o.color); },
      pieces: pieces,
      // SOMEBODY IN THE ROOM. spec {x, z (local), face, job, seat|bed (a propuse
      // record, e.g. B.furn("sofa").seats[0].rec), when: "day"|"night"|null,
      // opts}. Declared through citystaff.js (a real ped minted only while you
      // are near, reaped when you leave), capped per floor; dies with the floor.
      // (a storey of flats has a tenant behind most doors, and each tenant
      // is two posts: the sofa by day, the bed by night)
      person: function (spec) {
        if (!spec || people.length >= 24) return false;
        people.push(spec);
        return true;
      },
      h: function (a, b2, s) { return h01(ox + a * 1.37 + floor.k * 3.1, oz + b2 * 2.11, s | 0); },
      clear: function (x, z, pad) { return !b.clearFloorPoint || b.clearFloorPoint(x, z, pad == null ? 0.4 : pad, floor.k); },
      loot: function (x, z, kind, o) {
        return CBZ.interiorLootRegister ? CBZ.interiorLootRegister(ox + x, y0, oz + z, kind, o || null) : null;
      },
      windows: function () { return floorWindows || (floorWindows = windowsOn(b, y0, ceil)); },
      // the open rects of this storey's FLOOR, or (B.holes("ceil")) of its
      // CEILING: the slab above, which a one-storey grand stair opens alone
      holes: function (which) { return which === "ceil" ? CEIL_HOLES : HOLES; },
    };
    // lift shafts / stair wells punched through this floor: never floored over
    let HOLES = [];
    const CEIL_HOLES = [];     // the ceiling is the slab ABOVE: a hole there only if that slab is opened
    const sr = b.shaftRects || [];
    // (a hole that opens only some slabs, a grand stair's, is a hole in this
    // floor's plate when it opens this slab, and in its ceiling when it opens
    // the one above)
    for (let i = 0; i < sr.length; i++) {
      const lv = sr[i].levels;
      const q = { x0: sr[i].x0 - 0.05, x1: sr[i].x1 + 0.05, z0: sr[i].z0 - 0.05, z1: sr[i].z1 + 0.05 };
      if (!lv || lv.indexOf(floor.k) >= 0) HOLES.push(q);
      if (!lv || lv.indexOf(floor.k + 1) >= 0) CEIL_HOLES.push(q);
    }
    B.addHole = function (r) { HOLES.push(r); CEIL_HOLES.push(r); };
    /* A DECAL OF ITS OWN: one registered canvas (CBZ.fitoutDecalTex) laid flat
       as a subdivided plane, centre (x, z), w along the yaw's own x, d across,
       its face at y (building-local), UV 0..1 over it; the canvas's alpha cuts
       its outline (an oval rug). Its own bucket: one more draw for the floor. */
    B.decal = function (id, x, z, w, d, y, yaw, cell) {
      if (!DECALS[id]) return false;
      const bk = bucket("decal:" + id);
      later.push(function () {
      const c = hexRGB(0xffffff), cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
      cell = cell || 0.6;
      const nu = Math.max(1, Math.ceil(w / cell)), nv = Math.max(1, Math.ceil(d / cell));
      const base = bk.pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const lu = (i / nu - 0.5) * w, lv = (j / nv - 0.5) * d;
        bk.pos.push(x + lu * cy + lv * sy, y, z - lu * sy + lv * cy);
        bk.nor.push(0, 1, 0);
        bk.col.push(c[0], c[1], c[2]);
        bk.uv.push(i / nu, 1 - j / nv);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b2 = a + 1, c2 = a + nu + 1, d2 = c2 + 1;
        // wound to face up
        bk.idx.push(a, c2, b2, b2, c2, d2);
      }
      });
      return true;
    };
    /* THE SAME, ON A WALL: paint that is on a wall and not a thing (a sprayed
       tag, a stencil). Centre (x, y, z) building-local ON the wall's face, w
       along the wall, h up it, (nx, nz) the way the wall faces (axis-aligned);
       it stands 4 mm off the face. UV 0..1 over it. */
    B.decalWall = function (id, x, y, z, w, h, nx, nz, cell) {
      if (!DECALS[id]) return false;
      const bk = bucket("decal:" + id);
      later.push(function () {
      const c = hexRGB(0xffffff);
      nx = Math.round(nx); nz = Math.round(nz);
      const tx = -nz, tz = nx;                          // along the wall, so the picture reads left to right from the room
      cell = cell || 0.6;
      const nu = Math.max(1, Math.ceil(w / cell)), nv = Math.max(1, Math.ceil(h / cell));
      const base = bk.pos.length / 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const lu = (i / nu - 0.5) * w, lv = (j / nv - 0.5) * h;
        bk.pos.push(x + nx * 0.004 - tx * lu, y + lv, z + nz * 0.004 - tz * lu);
        bk.nor.push(nx, 0, nz);
        bk.col.push(c[0], c[1], c[2]);
        bk.uv.push(i / nu, j / nv);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b2 = a + 1, c2 = a + nu + 1, d2 = c2 + 1;
        bk.idx.push(a, b2, c2, b2, d2, c2);
      }
      });
      return true;
    };

    /* THE TELEVISION — the game's one set (city/television.js parts) drawn
       into this floor's buckets, with its glass on its face. What is on it is
       what people of such a place watch, until somebody switches it over.
       (x, z) building-local: the point on the floor plan under the screen
       face (o.atWall: the WALL point; the set is hung off it by the bracket).
       yaw: the way the screen faces (snapped to the plan's 90 degrees).
       o.w screen width, o.y screen centre (local y), o.mount "stand" | "wall"
       | "ceiling", o.base (stand: the surface it stands on, local y),
       o.on (default true), o.spill (bake a cool pool of screen light). */
    B.tv = function (x, z, yaw, o) {
      o = o || {};
      const N = CBZ.tv;
      if (!N) return null;
      const fx = Math.round(Math.sin(yaw || 0)), fz = Math.round(Math.cos(yaw || 0));
      const mount = o.mount || "stand";
      const w = o.w || 1.0, sh = w * 9 / 16;
      const cy = o.y != null ? o.y : (mount === "stand" ? (o.base != null ? o.base : fy) + 0.1 + sh / 2 : fy + 1.5);
      const T = N.parts({ w: w, mount: mount, base: o.base != null ? cy - o.base : null, reach: mount === "ceiling" ? ceil - cy : null });
      if (o.atWall) { x += fx * T.depth; z += fz * T.depth; }
      const lx = fz, lz = -fx, alongX = fx === 0;       // u runs along (lx, lz)
      for (let i = 0; i < T.parts.length; i++) {
        const p = T.parts[i];
        box(x + p.u * lx + p.v * fx, cy + p.y, z + p.u * lz + p.v * fz,
          alongX ? p.w : p.d, p.h, alongX ? p.d : p.w, p.c, p.glow ? { glow: true } : { mat: "set" });
      }
      const on = o.on !== false;
      if (on) {
        screens.push({ x: x + fx * 0.003, y: cy, z: z + fz * 0.003, yaw: Math.atan2(fx, fz), w: T.sw, h: T.sh, ch: o.ch });
        if (o.spill !== false) lamp(x + fx * 0.9, z + fz * 0.9, cy, { r: 2.4, i: 0.2, color: 0x9fb8d8 });
      } else {
        box(x + fx * 0.0015, cy, z + fz * 0.0015, alongX ? T.sw : 0.002, T.sh, alongX ? 0.002 : T.sw, 0x07080a, { mat: "set" });   // dark glass
      }
      pieces.push({ tag: "tv", x: x, z: z, w: alongX ? T.sw : 0.3, d: alongX ? 0.3 : T.sw, yaw: yaw || 0 });
      return { y: cy, w: T.sw, h: T.sh };
    };

    /* ---- A CLOCK'S HANDS: the face is a plate in the bake, its hands are not. (x, y, z) the face's centre in the
       floor's own frame (y absolute), yaw the way it looks; core/clockface.js turns the hands of the nearest few. ---- */
    B.hang = function (x, y, z, yaw, o) {
      if (!CBZ.clock || !CBZ.clock.hang) return null;
      return CBZ.clock.hang(Object.assign({ group: FG, x: x, y: y, z: z, yaw: yaw || 0 }, o || {}));
    };

    /* ---- FINISH: corners, light, meshes; in steps ----
       What the plan put on the list is made (`later`), each material's corners are lit and packed, and its mesh stands, without
       being drawn, in the floor's group; then the group goes into the house, with its walls and whoever works there. It
       pauses every `ms` thousandths of a second: nothing of this is seen before its end (B.finish: all of it at once). */
    B.finishSteps = function* (parent, ms) {
      const g = FG; let t0 = performance.now(); const long = function () { return performance.now() - t0 > ms; };
      g.name = "fitout:" + site.key + ":" + floor.k;
      g.userData.dynamic = true;                        // never folded by core/batch.js
      g.userData.fitout = true;
      g.visible = false;
      for (let i = 0; i < later.length; i++) { later[i](); if ((i & 7) === 7 && long()) { yield; t0 = performance.now(); } }
      later.length = 0;
      const meshes = [], lit = binLights(lights), amb = floor.info && floor.info.amb != null ? floor.info.amb : AMB, small = !!CBZ.isMobileDevice,
        SH = B.rooms.length && CBZ.roomShade ? CBZ.roomShade.begin(B.rooms, B.windows()) : null;
      for (const key in buckets) {
        const bk = buckets[key];
        if (!bk.idx.length) continue;
        if (long()) { yield; t0 = performance.now(); }
        const n = bk.pos.length / 3, big = n > 65535;
        const pos = new Float32Array(bk.pos), nor = new Float32Array(bk.nor), col = new Float32Array(bk.col), uv = bk.tex ? new Float32Array(bk.uv) : null, idx = big ? new Uint32Array(bk.idx) : new Uint16Array(bk.idx);
        buckets[key] = null;
        const fit = SH && key !== "glow" && key !== "shade" ? new Uint8Array(n * 4) : null;
        const qn = small ? new Int8Array(n * 3) : null, qc = small ? new Uint8Array(n * 3) : null;
        for (let a = 0; a < n; a += 600) {
          const e = Math.min(n, a + 600);
          if (fit) SH(pos, nor, fit, a, e, lit, BIN);
          else if (key !== "glow") bake(pos, nor, col, a, e, lit, fy, ceil, amb);
          if (small) for (let qi = a * 3; qi < e * 3; qi++) {
            const nv = Math.round(nor[qi] * 127); qn[qi] = nv < -127 ? -127 : (nv > 127 ? 127 : nv);
            const cv = Math.round(col[qi] * 255); qc[qi] = cv < 0 ? 0 : (cv > 255 ? 255 : cv);
          }
          if (e < n && long()) { yield; t0 = performance.now(); }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("normal", small ? new THREE.BufferAttribute(qn, 3, true) : new THREE.BufferAttribute(nor, 3));
        geo.setAttribute("color", small ? new THREE.BufferAttribute(qc, 3, true) : new THREE.BufferAttribute(col, 3));
        if (uv) geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        if (fit) geo.setAttribute("fitL", new THREE.BufferAttribute(fit, 4, true));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.computeBoundingSphere();
        if (small && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["position", "normal", "color", "uv", "fitL", "index"]);
        const m = new THREE.Mesh(geo, texMat(key));
        m.castShadow = false; m.receiveShadow = key !== "glow" && key !== "glass" && key !== "shade";
        m.matrixAutoUpdate = false;
        if (small) m.raycast = _noopRaycast;
        if (key === "glass") m.renderOrder = 2; else if (key === "shade") m.renderOrder = 1;
        g.add(m);
        meshes.push(m);
      }
      if (long()) { yield; t0 = performance.now(); }
      // the televisions' glass (one material to a channel; city/television.js
      // paints the one he looks at)
      if (screens.length && CBZ.tv) {
        for (let i = 0; i < screens.length; i++) {
          const S = screens[i];
          const m = CBZ.tv.screen(S.w, S.h, { kind: site.b && site.b.kind || "", ch: S.ch });
          if (!m) break;
          m.position.set(S.x, S.y, S.z);
          m.rotation.y = S.yaw;
          g.add(m);
        }
      }
      g.updateMatrixWorld(true);
      if (parent) parent.add(g);
      for (const rec of pendingDoors) {
        const d = CBZ.cityUnitDoors.add(rec);
        if (d) unitDoors.push(d);
      }
      if (cols.length && CBZ.colliders) {
        for (let i = 0; i < cols.length; i++) cols[i].ref = g;
        // indexed in place (systems/physics.js): a dirty mark rebuilt the
        // whole broadphase grid (37k-140k boxes) on the next query, every
        // time a floor was fitted out as the player walked past
        if (CBZ.colliderAddMany) CBZ.colliderAddMany(cols);
        else { for (let i = 0; i < cols.length; i++) CBZ.colliders.push(cols[i]); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
      }
      // the loose pieces' colliders went live when they were placed: the
      // floor's ledger carries them so freeFloor takes them too
      const out = { group: g, meshes: meshes, cols: looseCols.length ? cols.concat(looseCols) : cols, owner: OWNER,
        unitDoors: unitDoors, lights: lights.length, pieces: pieces.length, live: true, people: people.length };
      if (CBZ.losWalls && cols.length) CBZ.losWalls(out, cols);          // (whoever is in the next room is behind a wall: core/losgrid.js)
      postPeople(site, floor.k, people, out);
      return out;
    };
    // what was begun and is not wanted any more: the loose pieces and the doors it put out already
    B.drop = function () { return { group: FG, meshes: FG.children.filter(function (o) { return o.isMesh && o.geometry && !o.isInstancedMesh; }), cols: looseCols, owner: OWNER, unitDoors: unitDoors, live: true }; };
    return B;
  }

  // ---- THE BAKE: vertex colour *= light at that vertex -----------------------
  // amb: what the room gets from the sky through the glass and the hemisphere
  // light; fixtures add a soft pool (quadratic falloff, lambert-ish on the
  // surface normal, confined to the fixture's room rect so light does not walk
  // through a wall). A crude contact shadow darkens the foot of every vertical
  // face and the ceiling corners — the cheap half of ambient occlusion.
  const AMB = 0.62;
  // Lights are binned into a 2 m grid once per floor (each light into every
  // cell its radius touches), so a vertex tests the handful of fixtures that
  // can reach it instead of every lamp on the storey.
  const BIN = 2.0;
  function binLights(lights) {
    const grid = new Map();
    for (let l = 0; l < lights.length; l++) {
      const L = lights[l];
      L.r2 = L.r * L.r;
      let x0 = L.x - L.r, x1 = L.x + L.r, z0 = L.z - L.r, z1 = L.z + L.r;
      if (L.rect) { x0 = Math.max(x0, L.rect.x0 - 0.25); x1 = Math.min(x1, L.rect.x1 + 0.25); z0 = Math.max(z0, L.rect.z0 - 0.25); z1 = Math.min(z1, L.rect.z1 + 0.25); }
      if (x1 < x0 || z1 < z0) continue;
      for (let gx = Math.floor(x0 / BIN); gx <= Math.floor(x1 / BIN); gx++)
        for (let gz = Math.floor(z0 / BIN); gz <= Math.floor(z1 / BIN); gz++) {
          const k = gx * 65536 + gz;
          const a = grid.get(k);
          if (a) a.push(L); else grid.set(k, [L]);
        }
    }
    return grid;
  }
  const NONE = [];
  // (the corners from..to of one mesh)
  function bake(pos, nor, col, from, to, grid, fy, ceil, amb) {
    for (let v = from; v < to; v++) {
      const i3 = v * 3;
      const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
      const nx = nor[i3], ny = nor[i3 + 1], nz = nor[i3 + 2];
      let lr = amb, lg = amb, lb = amb;
      const list = grid.get(Math.floor(px / BIN) * 65536 + Math.floor(pz / BIN)) || NONE;
      for (let l = 0; l < list.length; l++) {
        const L = list[l];
        if (L.rect && (px < L.rect.x0 - 0.25 || px > L.rect.x1 + 0.25 || pz < L.rect.z0 - 0.25 || pz > L.rect.z1 + 0.25)) continue;
        const dx = L.x - px, dy = L.y - py, dz = L.z - pz;
        const q = dx * dx + dy * dy + dz * dz;
        if (q >= L.r2) continue;
        const d = Math.sqrt(q) + 1e-4;
        const f = 1 - d / L.r;
        const lam = Math.max(0, (dx * nx + dy * ny + dz * nz) / d) * 0.7 + 0.3;
        const e = L.i * f * f * lam;
        lr += e * L.c[0]; lg += e * L.c[1]; lb += e * L.c[2];
      }
      let ao = 1;
      if (ny < 0.5 && ny > -0.5) {
        const up = py - fy;
        if (up < 0.35) ao *= 0.72 + 0.28 * (up / 0.35);
        const dn = ceil - py;
        if (dn < 0.3) ao *= 0.85 + 0.15 * (dn / 0.3);
      }
      const cap = 1.55;
      col[i3] *= (lr < cap ? lr : cap) * ao;
      col[i3 + 1] *= (lg < cap ? lg : cap) * ao;
      col[i3 + 2] *= (lb < cap ? lb : cap) * ao;
    }
  }

  // facade windows on one storey, building-local
  function windowsOn(b, y0, ceil) {
    const out = [];
    const W = b.windows || [];
    const ox = b.ox || 0, oz = b.oz || 0;
    for (let i = 0; i < W.length; i++) {
      const w = W[i];
      if (!w || w.y == null || w.y < y0 || w.y > ceil) continue;
      const lx = w.x - ox, lz = w.z - oz;
      // which facade: thin axis is the wall normal
      const onX = (w.hw || 0) < (w.hd || 0);          // thin in x → pane on a ±x wall
      out.push({ x: lx, z: lz, y: w.y, hw: onX ? w.hd : w.hw, hh: w.hh || 0.8, axis: onX ? "z" : "x",
                 side: onX ? (lx < 0 ? -1 : 1) : (lz < 0 ? -1 : 1), shattered: !!w.shattered });
    }
    return out;
  }

  /* ========================================================================
     4. PLANNERS — registry. city/fitout_plans.js fills it.
     ======================================================================== */
  const PLANS = Object.create(null);
  CBZ.fitoutPlan = function (name, fn) { if (name && typeof fn === "function") PLANS[name] = fn; };
  // (one plan calling another: a corridor of flats hands the owner's flat to the house planner)
  CBZ.fitoutPlanOf = function (name) { return PLANS[name] || null; };
  CBZ.fitoutPlans = function () { return Object.keys(PLANS); };
  // the finish every declared floor gets when no planner claims it: a real
  // floor and a real light. Nothing else; the eager program is the room.
  function basePlan(B) {
    const r = B.rect; if (!r) return;
    B.plane(r.x0, r.z0, r.x1, r.z1, B.fy, "vinyl", 0xffffff);
    B.plane(r.x0, r.z0, r.x1, r.z1, B.ceil - 0.012, "ceiling", 0xffffff, { down: true, cell: 1.2 });
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / 4.5)), nz = Math.max(1, Math.round((r.z1 - r.z0) / 4.5));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++)
      B.light(r.x0 + (i + 0.5) * (r.x1 - r.x0) / nx, r.z0 + (j + 0.5) * (r.z1 - r.z0) / nz, { kind: "panel", r: 5.5, i: 0.55 });
  }

  /* ========================================================================
     5. THE LIFECYCLE — build what you walk into, free what you leave.
     ======================================================================== */
  const LIVE = [];                   // sites with anything built
  const STATS = { built: 0, freed: 0, floorsLive: 0, lastMs: 0, maxMs: 0, errors: 0, lastError: null };
  const V3 = new THREE.Vector3();
  function siteWorld(s) {
    if (s.wx != null) return true;
    const g = s.b.group;
    if (!g) return false;
    try { if (g.updateWorldMatrix) g.updateWorldMatrix(true, false); V3.set(0, 0, 0).applyMatrix4(g.matrixWorld); }
    catch (e) { V3.set(s.b.ox || 0, 0, s.b.oz || 0); }
    s.wx = V3.x; s.wy = V3.y; s.wz = V3.z;
    return true;
  }
  function footDist(s, px, pz) {
    let x = px - s.wx, z = pz - s.wz; const a = +s.b.frameYaw || 0;
    if (a) { const c = Math.cos(a), n = Math.sin(a), u = x * c - z * n; z = x * n + z * c; x = u; }      // (a house on a crooked street: its own walls)
    const dx = Math.max(0, Math.abs(x) - s.b.w / 2);
    const dz = Math.max(0, Math.abs(z) - s.b.d / 2);
    return Math.sqrt(dx * dx + dz * dz);
  }
  function isSiteDown(s) {
    if (!s) return false;
    const b = s.b;
    const rb = b && b.group && b.group.userData && b.group.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(s.lot, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(s.lot, rb)) return true;
    }
    if (s.lot && s.lot.demolished) return true;
    if (b && (b._tornDown || b.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    const g = b && b.group;
    if (g && g.userData && (g.userData._cbzDown || g.userData._cbzGroupHidden)) return true;
    if (g && !g.visible && !g._cbzFarcullHid) return true;
    return false;
  }
  // the panes of one floor (interiorlight.js), in the world: the box round them, and whose they are
  function glassOf(s, k) {
    const b = s.b, a = +b.frameYaw || 0, c = Math.cos(a), n = Math.sin(a), hw = b.w / 2 + 0.3, hd = b.d / 2 + 0.3;
    const ex = Math.abs(hw * c) + Math.abs(hd * n), ez = Math.abs(hw * n) + Math.abs(hd * c);
    return { x0: s.wx - ex, x1: s.wx + ex, z0: s.wz - ez, z1: s.wz + ez, y0: (s.wy || 0) + floorTopOf(b, k) + 0.05, y1: (s.wy || 0) + floorTopOf(b, k + 1) - 0.05,
      mine: a ? function (x, z) { const dx = x - s.wx, dz = z - s.wz; return Math.abs(dx * c - dz * n) < hw && Math.abs(dx * n + dz * c) < hd; } : null };
  }
  function showGlass(s, k, on, now) {
    const G = s.glass[k] || (s.glass[k] = glassOf(s, k)); if (!CBZ.cityInteriorGlowClear || s.clear[k] === on) return;
    s.clear[k] = on;
    try { CBZ.cityInteriorGlowClear(G.x0, G.x1, G.y0, G.y1, G.z0, G.z1, on, now, G.mine); } catch (e) {}
  }
  /* ONE FLOOR, IN STEPS: the plan (what stands where, in one breath), then its corners, its light and its meshes, a pause
     every `ms` (B.finishSteps). It is not in the house before the last of them. */
  function* floorSteps(s, k, ms) {
    const f = s.floors[k];
    if (!f || s.live[k] || isSiteDown(s)) return false;
    if (!f.rect && CBZ.interiorFloorRoom) f.rect = CBZ.interiorFloorRoom(s.b, k);
    // only a program somebody wrote a fit-out for is fitted out: a state
    // room, a checkpoint or a vault keeps exactly what its owner drew.
    const fn = f.rect && (PLANS[f.prog] || (f.prog === "base" ? basePlan : null));
    if (!fn) { s.live[k] = { empty: true }; return false; }
    const t0 = performance.now(), B = makeBuilder(s, f), bedStart = (CBZ.propBeds || []).length;
    const seatStart = (CBZ.propSeats || []).length;
    let done = false, worked = 0, from = t0;
    try {
      try {
        fn(B, f);
        drawPlacements(B, s, k);
      } catch (e) {
        STATS.errors++; STATS.lastError = String(e && e.stack || e);
        if (window.console) console.warn("[fitout] plan " + f.prog + " failed", e);
      }
      const beds = CBZ.propBeds ? CBZ.propBeds.slice(bedStart) : null;
      // Fixed waiting rows have no pushable owner. Release their
      // interaction anchors with the floor, including aborted builds.
      const seats = CBZ.propSeats && CBZ.propSeats.length > seatStart ? CBZ.propSeats.slice(seatStart) : null;
      s.half = { k: k, rec: function () { return Object.assign(B.drop(), { beds: beds, seats: seats }); } };
      if (ms < 1e6) { worked += performance.now() - from; yield; from = performance.now(); }          // (the plan is one breath: one to six thousandths of a second)
      const it = B.finishSteps(s.b.group || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene, ms); let r;
      while (!(r = it.next()).done) { worked += performance.now() - from; yield; from = performance.now(); }
      s.half = null;
      s.live[k] = r.value; if (beds) r.value.beds = beds; if (seats) r.value.seats = seats;
      r.value.at = performance.now(); r.value.group.visible = true;
      done = true;
    } finally { if (!done && s.half) letGoHalf(s); }          // (nobody wants it any more, or it broke)
    STATS.built++;
    worked += performance.now() - from;
    STATS.lastMs = worked; STATS.maxMs = Math.max(STATS.maxMs, worked);
    return true;
  }
  function letGoHalf(s) { const H = s.half; s.half = null; if (H) freeRec(s, H.rec()); }
  function buildFloor(s, k) { const it = floorSteps(s, k, 1e9); let r; while (!(r = it.next()).done) { /* at once */ } return !!r.value; }
  // ---- THE PEOPLE (citystaff.js posts, one venue for the whole fit-out) ----
  const PEOPLE = { opened: false, serial: 0, live: 0 };
  const PEOPLE_MAX = CBZ.isMobileDevice ? 60 : 110;       // posts, of all the rooms that stand (somebody at home is a place on the sofa, one at the table and one in bed; he is in one of them)
  function postPeople(site, k, list, rec) {
    if (!list.length || !CBZ.cityStaffPost || CFG.INTERIOR_LIFE_V1 === false) return;
    if (!PEOPLE.opened) { PEOPLE.opened = true; if (CBZ.cityStaffVenue) CBZ.cityStaffVenue("fitout", { stations: 0, note: "people at home and at work" }); }
    const wx = site.wx != null ? site.wx : (site.b.ox || 0), wz = site.wz != null ? site.wz : (site.b.oz || 0);
    // (a building on a crooked street is turned about its middle after it is drawn: so are the people in it)
    const turn = +site.b.frameYaw || 0, tc = Math.cos(turn), ts = Math.sin(turn);
    rec.unposted = null;
    for (let i = 0; i < list.length; i++) {
      if (PEOPLE.live >= PEOPLE_MAX) { rec.unposted = list.slice(i); break; }       // (when a house farther back has been let go of)
      const sp = list[i];
      const when = sp.when || null;
      PEOPLE.live++;
      rec.posted = (rec.posted | 0) + 1;
      const post = CBZ.cityStaffPost({
        venue: "fitout", id: "fit:" + site.key + ":" + k + ":" + i + ":" + (++PEOPLE.serial),
        x: wx + sp.x * tc + sp.z * ts, z: wz - sp.x * ts + sp.z * tc, face: (sp.face || 0) + turn, job: sp.job || null,
        seat: sp.seat || null, bed: sp.bed || null, pose: sp.pose || null, res: sp.res || null,
        release: sp.res && CBZ.homeward ? function (ped, why) { return CBZ.homeward.left(ped, sp.res, why); } : null,      // (he gets up and goes where he goes: city/homeward.js)
        // (as they are, not copied: somebody with a name brings his own dice, thrown afresh each
        // time he comes into the room, or he had another face at every return)
        opts: Object.defineProperties({ floorY: floorTopOf(site.b, k) }, Object.getOwnPropertyDescriptors(sp.opts || {})),
        near: VEIL.far + 14, far: VEIL.far + 24,
        after: sp.after || null,
        // the post lives exactly as long as the floor it was drawn on (and only
        // at the hour it belongs to): a freed floor's body is reaped next tick.
        // A man with a gun on a burglar is not reaped because the clock turned.
        alive: function (p) {
          if (!rec.live) return false;
          if (p && p.ped && !p.ped.dead && (p.ped._ladder || p.ped.rage)) return true;
          const n = CBZ.nightAmount == null ? 0 : CBZ.nightAmount;
          if (typeof when === "function") return !!when(p);       // a household's own hours (city/household.js)
          if (when === "night") return n > 0.45;
          if (when === "day") return n <= 0.45;
          return true;
        },
      });
      if (post) (rec.posts || (rec.posts = [])).push(post);
    }
    if (CBZ.cityStaffStations) CBZ.cityStaffStations("fitout", PEOPLE.live);
  }
  function freeFloor(s, k) {
    const L = s.live[k];
    if (!L) return;
    delete s.live[k];
    if (L.empty) return;
    showGlass(s, k, false, true);
    freeRec(s, L);
    STATS.freed++;
  }
  function freeRec(s, L) {
    if (L.beds && CBZ.propUnregister) CBZ.propUnregister(L.beds);
    if (L.seats && CBZ.propUnregister) CBZ.propUnregister(L.seats);
    L.live = false;
    if (L.posted) PEOPLE.live = Math.max(0, PEOPLE.live - L.posted);
    if (L.group && L.group.parent) L.group.parent.remove(L.group);
    for (let i = 0; i < L.meshes.length; i++) { try { L.meshes[i].geometry.dispose(); } catch (e) {} }
    if (L.owner && CBZ.pushables && CBZ.pushables.removeOwner) { try { CBZ.pushables.removeOwner(L.owner); } catch (e) {} }
    if (L.unitDoors && L.unitDoors.length && CBZ.cityUnitDoors && CBZ.cityUnitDoors.remove) {
      for (let i = 0; i < L.unitDoors.length; i++) { try { CBZ.cityUnitDoors.remove(L.unitDoors[i]); } catch (e) {} }
    }
    if (CBZ.losWallsDrop) CBZ.losWallsDrop(L);
    if (L.cols.length && CBZ.colliders) {
      const set = new Set(L.cols);
      if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(set);       // unindexed in place, no full rebuild
      else {
        const C = CBZ.colliders;
        let w = 0;
        for (let i = 0; i < C.length; i++) if (!set.has(C[i])) C[w++] = C[i];
        C.length = w;
        if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      }
    }
  }
  function freeSite(s) {
    if (JOB && JOB.s === s) dropJob();
    for (const k in s.live) freeFloor(s, +k);
    const i = LIVE.indexOf(s); if (i >= 0) LIVE.splice(i, 1);
  }
  function disposeAll() {
    for (let i = LIVE.length - 1; i >= 0; i--) freeSite(LIVE[i]);
    LIVE.length = 0;
    // nothing is fitted out: the venue's dead posts go too (re-opened on demand)
    if (PEOPLE.opened && CBZ.cityStaffVenue) { try { CBZ.cityStaffVenue("fitout", { stations: 0 }); } catch (e) {} }
    PEOPLE.opened = false; PEOPLE.live = 0;
  }
  // BUILD ONE FLOOR NOW, whoever is standing where: what walking in does, for
  // a tool or a preset that needs the finished room without a player (the
  // president-interior check measures the state rooms' fit-out this way).
  CBZ.fitoutBuildNow = function (b, k) {
    const s = b && SITES.get(siteKey(b));
    if (!s || !s.floors[k]) return null;
    siteWorld(s);
    if (JOB && JOB.s === s) dropJob();
    if (s.live[k]) freeFloor(s, k);
    buildFloor(s, k);
    if (LIVE.indexOf(s) < 0) LIVE.push(s);
    return s.live[k] || null;
  };
  CBZ.fitoutLiveOn = function (b, k) { const s = b && SITES.get(siteKey(b)); if (!s || LIVE.indexOf(s) < 0) return false; if (k != null) return !!s.live[k]; for (const q in s.live) return true; return false; };     // is any floor of it (or storey k) fitted out now
  CBZ.fitoutLive = function () { return LIVE; };      // the buildings that are fitted out now: { b, lot, dist, live } (read only)
  CBZ.fitoutFloorY = floorTopOf;
  CBZ.fitoutRebuild = function (b, k) {
    const s = b && SITES.get(siteKey(b));
    if (!s) return false;
    if (JOB && JOB.s === s && (k == null || JOB.k === k)) dropJob();
    for (const kk in s.live) if (k == null || +kk === k) {
      // (somebody looks: the new one stands in the same picture as the old one goes)
      const seen = LIVE.indexOf(s) >= 0 && s.eye < VEIL.far + 1, clear = s.clear[kk];
      if (!seen) { freeFloor(s, +kk); continue; }
      const L = s.live[kk]; delete s.live[kk]; if (!L.empty) { freeRec(s, L); STATS.freed++; }
      buildFloor(s, +kk); if (s.live[kk]) s.live[kk].ready = !!clear;
    }
    return true;
  };

  /* HE IS SET DOWN IN A ROOM (a lift, a cut, back at his desk from the gate). A floor is freed twenty metres off and drawn
     again by the scan below, every half a second, one a scan, and not at all while the eye moves fast, which a cut is: the
     curtain opened after a quarter of a second on bare walls, a white floor and no furniture (page, r74, his office). Whoever
     moves him behind a curtain asks for the floor he stands on before it opens. True: it stands. */
  CBZ.fitoutHere = function (q) {
    const g = CBZ.game, p = q || (CBZ.player && CBZ.player.pos); if (!p || !g || g.mode !== "city" || CFG.FITOUT === false || !SITES.size) return false;
    const s = CBZ.fitoutSiteAt(p.x, p.z); if (!s || isSiteDown(s)) return false; s.dist = footDist(s, p.x, p.z); if (s.dist > 1.2) return false;
    const k = floorIndexOf(s.b, p.y - (s.wy || 0)); if (k < 0 || !s.floors[k]) return false;
    if (!s.live[k]) {
      if (JOB && JOB.s === s && JOB.k === k) JOB.J.finish(); else { if (JOB && JOB.s === s) dropJob(); buildFloor(s, k); }
      if (LIVE.indexOf(s) < 0) LIVE.push(s);
    }
    if (!s.live[k]) return false;
    showGlass(s, k, true, true); scanT = 0;
    return true;
  };

  /* ---- WHO IS NEXT ----------------------------------------------------------
     Four times a second: which houses stand round him or will in the next two and a half seconds, by when he is there. One
     floor is made at a time, in the pieces core/loop.js takes up after the step; the nearest in time first, and if he is at
     its door before it is done it gets as much of the frame as a frame can give. A floor that is whole (its fit-out, its
     goods, its keeper: whoever else has a part in it says so, CBZ.roomPart) has its glass cleared. */
  // HE IS ON HIS WAY to a floor of this house (a lift he rides in: city/elevators.js): it is made before his own ones
  CBZ.fitoutSoon = function (b, y) { const s = b && SITES.get(siteKey(b)); if (!s) return; s.goal = floorIndexOf(s.b, y || 0); s.goalAt = performance.now(); scanT = 0; };
  let scanT = 0, JOB = null, was = null;
  const PARTS = CBZ.roomParts || [];              // (city/interiorlight.js roomPart)
  // (whoever works or lives there and is in at this hour: city/citystaff.js puts two a round)
  if (CBZ.roomPart) CBZ.roomPart(function (b, lot, k, L) {
    if (L.posts) for (const p of L.posts) if (!p.ped && !p.lost && p.fails < 3 && p.alive(p)) return true;
    return false;
  });
  if (CBZ.roomPart) CBZ.roomPart(function (b, lot, k) { return k === 0 && CBZ.batchRoomDue && CBZ.batchRoomDue(b) ? 2 : false; });
  function dropJob() { const j = JOB; if (!j) return; JOB = null; j.J.drop(); try { j.it.return(); } catch (e) {} if (j.s.half) letGoHalf(j.s); }
  function make(s, k) {
    const it = floorSteps(s, k, CBZ.isMobileDevice ? 1.2 : 0.8), run = CBZ.inPieces;
    if (!run) { let r; while (!(r = it.next()).done) { /* no loop to give it to */ } return; }
    const j = JOB = { s: s, k: k, it: it, J: null };
    // (at the door, or in the house: now; else what the step leaves over)
    j.J = run((function* () { try { yield* it; const L = s.live[k]; if (L && L.group && CBZ.readySteps) yield* CBZ.readySteps(L.group); } finally { if (JOB === j) JOB = null; scanT = 0; } })(), { name: "rooms", ms: function () { const l = CBZ.stepLoad ? CBZ.stepLoad() : 0; return s.near < 7 ? 6 : l > 1 ? 1.2 : l ? 2 : 3.5; } });
  }
  function whole(s, k) {
    const L = s.live[k]; if (!L) return false; if (L.empty || L.ready) return true;
    if (JOB && JOB.s === s && JOB.k === k) return false;                 // (its programs and pictures are on their way)
    // (2: it will come, however long it takes; true: he has four seconds)
    for (let i = 0, late = performance.now() - L.at > (s.eye < 12 ? 1200 : 4000); i < PARTS.length; i++) { let due = false; try { due = PARTS[i](s.b, s.lot, k, L); } catch (e) {} if (due === 2 || due && !late) return false; }
    return (L.ready = true);
  }
  const _fitCand = [];
  function _cmpFitDist(a, b2) { return a.near - b2.near; }
  CBZ.onThirdDriving(37.7, function (dt) {
    const g = CBZ.game;
    if (!g || g.mode !== "city" || CFG.FITOUT === false) { if (LIVE.length) disposeAll(); return; }
    if (LIVE.length) {
      const night = CBZ.nightAmount == null ? 0 : CBZ.nightAmount;
      FIT_LIT.value = 0.12 + 0.42 * Math.max(0, Math.min(1, night));
    }
    const P = CBZ.player; if (!P || !P.pos || !SITES.size) return;
    const E = CBZ.sight ? CBZ.sight() : null, px = P.pos.x, pz = P.pos.z, py = P.pos.y, ex = E ? E.x : px, ez = E ? E.z : pz, ey = E ? E.y : py;
    scanT -= dt;
    const jump = was && Math.abs(px - was.x) + Math.abs(pz - was.z) > 25;       // (set down somewhere: a look round now)
    if (scanT > 0 && !jump) return;
    const T = TICK - scanT, vx = was && !jump && T > 0.05 ? (px - was.x) / T : 0, vz = was && !jump && T > 0.05 ? (pz - was.z) / T : 0;
    scanT = TICK; was = { x: px, z: pz };
    filed();
    const v = Math.hypot(vx, vz), fly = P._aircraft && py > 20, fast = v > 26 || fly;           // (nobody looks into a shop at a hundred an hour; what stands may stay)
    const reach = R_MAKE + (fast ? 0 : v * 2.5) + 24, n = Math.ceil(reach / 48), gx = Math.floor(px / 48), gz = Math.floor(pz / 48);
    _fitCand.length = 0;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const a = GRID.get((gx + i) + "," + (gz + j));
      if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const s = a[q];
        s.dist = footDist(s, px, pz);
        const eye = Math.hypot(footDist(s, ex, ez), Math.max(0, ey - (s.wy || 0) - 9));
        s.eye = Math.min(s.dist, eye);
        // near: how far off he is, or will be shortly (a metre later counts as so many metres farther)
        s.near = s.eye;
        if (v > 1.5 && !fast) for (let t = 0.8; t <= 2.5; t += 0.85) s.near = Math.min(s.near, footDist(s, px + vx * t, pz + vz * t) + t * 3);
        if (s.near < R_MAKE && !isSiteDown(s)) _fitCand.push(s);
      }
    }
    _fitCand.sort(_cmpFitDist);
    if (_fitCand.length > MAX_SITES) _fitCand.length = MAX_SITES;
    // gone: past the painting's return, never within it (unless the house is down)
    for (let i = LIVE.length - 1; i >= 0; i--) {
      const s = LIVE[i]; if (_fitCand.indexOf(s) >= 0) continue;
      s.dist = footDist(s, px, pz); s.eye = Math.min(s.dist, Math.hypot(footDist(s, ex, ez), Math.max(0, ey - (s.wy || 0) - 9))); s.near = s.eye;
      if (isSiteDown(s) || s.eye > (LIVE.length > MAX_SITES ? VEIL.far + 1 : R_OUT)) freeSite(s);
    }
    if (!LIVE.length && PEOPLE.opened) disposeAll();
    const still = fast || P.dead || (P._phys && P._phys.air) || (CBZ.collapse && CBZ.collapse.stats && CBZ.collapse.stats().bodies > 0);       // (nothing is begun while he lies on the ground or a tower comes down)
    let next = null;
    for (let i = 0; i < _fitCand.length; i++) {
      const s = _fitCand[i];
      const inside = s.dist <= 1.2, kp = inside ? floorIndexOf(s.b, py - (s.wy || 0)) : 0;
      if (LIVE.indexOf(s) < 0) {
        if (still || LIVE.length >= MAX_SITES) continue;
        LIVE.push(s);
        if (s.floors[0] && (PLANS[s.floors[0].prog] || s.floors[0].prog === "base")) { s.clear[0] = null; showGlass(s, 0, false, true); }       // (a shop's panes thin by themselves: not before this room is whole)
      }
      // floors to hold: his, one up and one down; from the street the ground floor
      const goal = inside && s.goal != null && performance.now() - s.goalAt < 20000 ? s.goal : -1;
      if (inside) for (const kk in s.live) if (Math.abs(+kk - kp) > FLOOR_SPAN + 1 && +kk !== goal) freeFloor(s, +kk);
      if (goal >= 0 && s.floors[goal] && !s.live[goal] && !(JOB && JOB.s === s && JOB.k === goal)) { if (JOB) dropJob(); next = { s: s, k: goal }; }
      if (!still && !next) for (let d = 0; d <= (inside ? 2 * FLOOR_SPAN : 0); d++) {
        const k = kp + (d & 1 ? (d + 1) / 2 : -d / 2);
        if (k >= 0 && s.floors[k] && !s.live[k] && !(JOB && JOB.s === s && JOB.k === k)) { next = { s: s, k: k }; break; }
      }
    }
    if (JOB && isSiteDown(JOB.s)) dropJob();
    if (next && !JOB) make(next.s, next.k);
    let nl = 0;
    for (let i = 0; i < LIVE.length; i++) {
      const s = LIVE[i], inside = s.dist <= 1.2;
      // drawn where one can look in: from inside, at the door, through a pane that is not its painting
      const see = inside || s.eye < 7 || s.eye < VEIL.far + 2 && (!CBZ.roomGlass || !!s.b.frameYaw || CBZ.roomGlass(s.b, ex, ez) || CBZ.roomGlass(s.b, px, pz));
      for (const kk in s.live) {
        const L = s.live[kk]; nl++;
        if (L.empty) continue;
        if (L.group.visible !== see) L.group.visible = see;
        if (L.unposted && PEOPLE.live < PEOPLE_MAX) postPeople(s, +kk, L.unposted, L);
        if (!s.clear[kk] && whole(s, +kk)) showGlass(s, +kk, true, s.eye > VEIL.far + 1);
      }
    }
    STATS.floorsLive = nl;
  });
  /* WHAT THE PAINTING HIDES (config.js npcMintSafe asks here whether a wall stands before a place): a room whose panes are its
     painting is as good as behind a wall, so its keeper and its guests may come while one walks towards it. */
  const occluded0 = CBZ.npcOccluded;
  if (occluded0) CBZ.npcOccluded = function (x, footY, z, camera) {
    return veiled(x, footY, z, camera || CBZ.camera) || occluded0(x, footY, z, camera);
  };
  function veiled(x, y, z, cam) {
    if (!cam || !cam.matrixWorld || !CBZ.cityInteriorGlowClear || !SITES.size) return false;
    filed();
    const e = cam.matrixWorld.elements, gx = Math.floor(x / 48), gz = Math.floor(z / 48);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = GRID.get((gx + i) + "," + (gz + j)); if (!a) continue;
      for (let q = 0; q < a.length; q++) {
        const s = a[q]; if (footDist(s, x, z) > 0 || isSiteDown(s)) continue;
        const k = floorIndexOf(s.b, y - (s.wy || 0)), d = footDist(s, e[12], e[14]);
        if (s.b.openFront && k === 0) return false;
        if (y - (s.wy || 0) > floorTopOf(s.b, Math.max(1, s.b.storeys | 0)) - 0.5 || d < 2 || !s.floors[k]) return false;       // (on its roof; or the eye is in the house)
        return d > VEIL.far + 1 || s.clear[k] === false || k > 0 && !s.clear[k] && (s.b.storeys | 0) < 5;       // (a tower's own suites have clear glass)
      }
    }
    return false;
  }

  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (_lot, b, realB) {
    if (b) CBZ.fitoutForget(b);
    if (realB && realB !== b) CBZ.fitoutForget(realB);
  });

  // a rebuilt city: every plan from the last arena is void
  // …and every declared site learns its LOT (ownership, loot, furnishing ask
  // the lot; the eager programs only ever saw the shell).
  if (CBZ.addLandmass) CBZ.addLandmass(function (city) {
    disposeAll(); was = null; SITES.forEach(function (s) { unfile(s); s.wx = null; s.glass = Object.create(null); FRESH.push(s); });
    const A = city || (CBZ.city && CBZ.city.arena) || null;
    const lots = (A && A.lots) || [];
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i];
      if (!lot || !lot.building) continue;
      const s = SITES.get(siteKey(lot.building));
      if (s) s.lot = lot;
    }
  }, 90.4);

  CBZ.fitoutAudit = function () {
    const progs = Object.create(null);
    SITES.forEach(function (s) { for (const k in s.floors) { const p = s.floors[k].prog; progs[p] = (progs[p] | 0) + 1; } });
    return { sites: SITES.size, live: LIVE.map(function (s) { return { key: s.key, dist: +s.dist.toFixed(1), floors: Object.keys(s.live) }; }),
             progs: progs, plans: Object.keys(PLANS), stats: Object.assign({}, STATS), placements: PLACE.count() };
  };
  // the site the player is standing in (or nearest to), for tools and presets
  CBZ.fitoutSiteAt = function (x, z) {
    filed();
    let best = null, bd = 1e9;
    SITES.forEach(function (s) { if (!siteWorld(s)) return; const d = footDist(s, x, z); if (d < bd) { bd = d; best = s; } });
    return best;
  };
  CBZ.fitoutSites = function (prog) {
    const out = [];
    SITES.forEach(function (s) {
      for (const k in s.floors) if (!prog || s.floors[k].prog === prog) { out.push({ site: s, k: +k, floor: s.floors[k] }); if (!prog) break; }
    });
    return out;
  };

  /* ========================================================================
     6. CBZ.interiorFurnish — REFURNISH WHAT YOU OWN.

     The PROPERTY / build-mode side calls this; it never draws anything itself.
     A placement is DATA ({item, x, z, yaw} in building-local metres on one
     floor of one site); the fit-out draws it with the same builder, so an
     owned sofa is the same sofa as a planned one, it has a real seat, and it
     is freed with the rest of the floor when you walk away.

       CBZ.interiorFurnish.catalog()                 -> [{id,name,price,w,d}]
       CBZ.interiorFurnish.rooms(lot)                -> [{id,name,k,x0,x1,z0,z1,y}]
            the rooms of an owned property (a flat's unit, a floor, a hideout
            floor), building-local, from the same plan that drew them.
       CBZ.interiorFurnish.slots(lot, roomId)        -> [{x,z,yaw,wall}]
            suggested spots: against each wall (facing in) and the centre.
       CBZ.interiorFurnish.canPlace(lot, spec)       -> {ok, why}
       CBZ.interiorFurnish.place(lot, spec)          -> id | null
            spec {room, item, x, z, yaw}; x/z building-local. Rebuilds the
            floor live if you are standing in it.
       CBZ.interiorFurnish.remove(lot, id)           -> bool
       CBZ.interiorFurnish.list(lot)                 -> [placement]
       CBZ.interiorFurnish.clearDefault(lot, roomId, on)
            true = this room drops its planned furniture and shows only yours.
       CBZ.interiorFurnish.owns(lot)                 -> bool (the gate)
       CBZ.interiorFurnish.save() / load(obj)        persistence (localStorage
            'cbz.furnish.v1' by default; hand load() your own save blob).
     ======================================================================== */
  const CATALOG = [
    { id: "bed",       name: "Double bed",        price: 900,  w: 1.6, d: 2.2, furn: "bed",      o: { len: 2.1, wide: 1.5 } },
    { id: "sofa",      name: "Sofa",              price: 1200, w: 2.4, d: 0.95, furn: "sofa",    o: { len: 2.3 } },
    { id: "armchair",  name: "Armchair",          price: 450,  w: 0.9, d: 0.9, furn: "armchair" },
    { id: "table",     name: "Dining table",      price: 700,  w: 1.9, d: 1.9, furn: "table",    o: { len: 1.6, deep: 0.9, seats: 4 } },
    { id: "desk",      name: "Desk",              price: 500,  w: 1.4, d: 1.3, furn: "desk" },
    { id: "coffee",    name: "Coffee table",      price: 240,  w: 1.2, d: 0.7, furn: "coffee",   o: { len: 1.1, deep: 0.6 } },
    { id: "shelf",     name: "Bookshelf",         price: 320,  w: 1.2, d: 0.4, furn: "shelf" },
    { id: "locker",    name: "Wardrobe",          price: 380,  w: 1.4, d: 0.6, furn: "locker",   o: { n: 3, h: 2.0 } },
    { id: "lamp",      name: "Floor lamp",        price: 90,   w: 0.4, d: 0.4, furn: "lamp",     glow: 1.5 },
    { id: "tv",        name: "Television",        price: 800,  w: 1.6, d: 0.45, draw: "tv" },
    { id: "plant",     name: "Potted plant",      price: 60,   w: 0.5, d: 0.5, draw: "plant" },
    { id: "rug",       name: "Rug",               price: 220,  w: 2.4, d: 1.7, draw: "rug", flat: true },
    { id: "safe",      name: "Floor safe",        price: 2500, w: 0.7, d: 0.7, draw: "safe" },
    { id: "gunrack",   name: "Gun rack",          price: 1600, w: 1.4, d: 0.35, draw: "gunrack" },
    { id: "counttable",name: "Count table",       price: 1100, w: 2.0, d: 1.0, draw: "counttable" },
    { id: "bar",       name: "Home bar",          price: 1400, w: 2.0, d: 0.7, draw: "bar" },
    { id: "pooltable", name: "Pool table",        price: 2200, w: 2.6, d: 1.5, draw: "pooltable" },
  ];
  const CAT = Object.create(null);
  for (let i = 0; i < CATALOG.length; i++) CAT[CATALOG[i].id] = CATALOG[i];
  const PLACE = (function () {
    let DATA = { v: 1, sites: {} };          // siteKey -> { items: [...], cleared: {roomId:true}, serial }
    const listeners = [];
    function persist() { try { if (window.localStorage) localStorage.setItem("cbz.furnish.v1", JSON.stringify(DATA)); } catch (e) {} }
    try { const raw = window.localStorage && localStorage.getItem("cbz.furnish.v1"); if (raw) { const o = JSON.parse(raw); if (o && o.sites) DATA = o; } } catch (e) {}
    return {
      data: function () { return DATA; },
      rec: function (key, make) { let r = DATA.sites[key]; if (!r && make) r = DATA.sites[key] = { items: [], cleared: {}, serial: 0 }; return r || null; },
      save: persist,
      load: function (o) { if (o && o.sites) { DATA = o; persist(); } },
      count: function () { let n = 0; for (const k in DATA.sites) n += DATA.sites[k].items.length; return n; },
      emit: function (ev) { for (let i = 0; i < listeners.length; i++) try { listeners[i](ev); } catch (e) {} },
      on: function (fn) { if (typeof fn === "function") listeners.push(fn); },
    };
  })();
  // extra draw verbs for catalogue pieces the furniture kit has no word for;
  // fitout_plans.js registers the same names for its own rooms.
  const DRAW = Object.create(null);
  CBZ.fitoutDraw = function (name, fn) { if (name && typeof fn === "function") DRAW[name] = fn; };
  CBZ.fitoutDrawVerb = function (name) { return DRAW[name] || null; };
  function drawPlacements(B, s, k) {
    const r = PLACE.rec(s.key, false);
    if (!r) return;
    for (let i = 0; i < r.items.length; i++) {
      const it = r.items[i];
      if (it.k !== k) continue;
      const c = CAT[it.item]; if (!c) continue;
      if (c.furn) {
        const res = B.furn(c.furn, it.x, it.z, it.yaw || 0, c.o || null);
        if (res && c.glow) B.lamp(it.x, it.z, B.fy + c.glow, {});
      } else if (DRAW[c.draw]) {
        try { DRAW[c.draw](B, it.x, it.z, it.yaw || 0, it); } catch (e) {}
      }
    }
  }
  // "is this room one of the ones the plan cleared for the owner?" — planners ask
  CBZ.fitoutRoomCleared = function (B, roomId) { const r = PLACE.rec(B.site.key, false); return !!(r && r.cleared && r.cleared[roomId]); };

  function bOf(lot) { return lot && (lot.building || lot.b || lot); }
  function siteForLot(lot) { const b = bOf(lot); return b ? SITES.get(siteKey(b)) || null : null; }
  function owns(lot) {
    if (!lot) return false;
    if (CFG.FURNISH_ANY === true) return true;        // tools / presets
    if (CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) return true;
    if (CBZ.propertyVault && CBZ.propertyVault.has && lot.id != null) { try { if (CBZ.propertyVault.has(lot.id)) return true; } catch (e) {} }
    // a flat you hold the key to is yours to furnish (housing.js leases)
    const s = siteForLot(lot);
    if (s && CBZ.cityKeys && CBZ.cityKeys.has) {
      for (const k in s.floors) {
        const u = s.floors[k].info && s.floors[k].info.units;
        if (u) for (let i = 0; i < u.length; i++) if (u[i].id && CBZ.cityKeys.has(u[i].id)) return true;
      }
    }
    return false;
  }
  function rooms(lot) {
    const s = siteForLot(lot);
    if (!s) return [];
    const out = [];
    for (const k in s.floors) {
      const f = s.floors[k];
      if (!f.rect && CBZ.interiorFloorRoom) f.rect = CBZ.interiorFloorRoom(s.b, +k);
      const units = f.info && f.info.units;
      if (units && units.length) {
        for (let i = 0; i < units.length; i++) {
          const u = units[i];
          const mine = CFG.FURNISH_ANY === true || (CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) || (CBZ.cityKeys && CBZ.cityKeys.has && CBZ.cityKeys.has(u.id));
          if (!mine) continue;
          out.push({ id: "u:" + u.id, name: u.label || ("Unit " + (i + 1)), k: +k, y: f.y,
                     x0: u.x0, x1: u.x1, z0: u.z0, z1: u.z1, unit: u.id });
        }
      } else if (f.rect) {
        out.push({ id: "f:" + k, name: k == 0 ? "Ground floor" : "Floor " + (+k + 1), k: +k, y: f.y,
                   x0: f.rect.x0, x1: f.rect.x1, z0: f.rect.z0, z1: f.rect.z1 });
      }
    }
    return out;
  }
  function roomById(lot, id) { const R = rooms(lot); for (let i = 0; i < R.length; i++) if (R[i].id === id) return R[i]; return null; }
  function canPlace(lot, spec) {
    if (!owns(lot)) return { ok: false, why: "not yours" };
    const c = spec && CAT[spec.item]; if (!c) return { ok: false, why: "unknown item" };
    const R = roomById(lot, spec.room); if (!R) return { ok: false, why: "no such room" };
    const sw = Math.abs(Math.sin(spec.yaw || 0)) > 0.7;
    const hw = (sw ? c.d : c.w) / 2, hd = (sw ? c.w : c.d) / 2;
    if (spec.x - hw < R.x0 - 0.01 || spec.x + hw > R.x1 + 0.01 || spec.z - hd < R.z0 - 0.01 || spec.z + hd > R.z1 + 0.01) return { ok: false, why: "does not fit the room" };
    const b = bOf(lot);
    if (!c.flat && b && b.clearFloorPoint && !b.clearFloorPoint(spec.x, spec.z, 0.2)) return { ok: false, why: "blocks the door or the stairs" };
    const s = siteForLot(lot), r = s && PLACE.rec(s.key, false);
    if (r && !c.flat) for (let i = 0; i < r.items.length; i++) {
      const it = r.items[i]; if (it.k !== R.k) continue;
      const o = CAT[it.item]; if (!o || o.flat) continue;
      const s2 = Math.abs(Math.sin(it.yaw || 0)) > 0.7;
      const ow = (s2 ? o.d : o.w) / 2, od = (s2 ? o.w : o.d) / 2;
      if (Math.abs(it.x - spec.x) < ow + hw - 0.02 && Math.abs(it.z - spec.z) < od + hd - 0.02) return { ok: false, why: "something is already there" };
    }
    return { ok: true, why: null };
  }
  CBZ.interiorFurnish = {
    catalog: function () { return CATALOG.map(function (c) { return { id: c.id, name: c.name, price: c.price, w: c.w, d: c.d }; }); },
    owns: owns,
    rooms: rooms,
    slots: function (lot, roomId) {
      const R = roomById(lot, roomId); if (!R) return [];
      const out = [], cxm = (R.x0 + R.x1) / 2, czm = (R.z0 + R.z1) / 2;
      out.push({ x: cxm, z: czm, yaw: 0, wall: null });
      const inset = 0.55;
      out.push({ x: cxm, z: R.z0 + inset, yaw: 0, wall: "z0" }, { x: cxm, z: R.z1 - inset, yaw: Math.PI, wall: "z1" },
               { x: R.x0 + inset, z: czm, yaw: Math.PI / 2, wall: "x0" }, { x: R.x1 - inset, z: czm, yaw: -Math.PI / 2, wall: "x1" });
      return out;
    },
    canPlace: canPlace,
    place: function (lot, spec) {
      const ok = canPlace(lot, spec);
      if (!ok.ok) return null;
      const s = siteForLot(lot); if (!s) return null;
      const R = roomById(lot, spec.room);
      const r = PLACE.rec(s.key, true);
      const id = "p" + (++r.serial);
      r.items.push({ id: id, item: spec.item, room: spec.room, k: R.k, x: +spec.x, z: +spec.z, yaw: +spec.yaw || 0 });
      PLACE.save();
      freeFloor(s, R.k);                              // the next scan rebuilds it with the piece in it
      PLACE.emit({ type: "place", lot: lot, id: id });
      return id;
    },
    remove: function (lot, id) {
      const s = siteForLot(lot); const r = s && PLACE.rec(s.key, false);
      if (!r) return false;
      for (let i = 0; i < r.items.length; i++) if (r.items[i].id === id) {
        const k = r.items[i].k; r.items.splice(i, 1); PLACE.save(); freeFloor(s, k);
        PLACE.emit({ type: "remove", lot: lot, id: id }); return true;
      }
      return false;
    },
    list: function (lot) { const s = siteForLot(lot); const r = s && PLACE.rec(s.key, false); return r ? r.items.slice() : []; },
    clearDefault: function (lot, roomId, on) {
      if (!owns(lot)) return false;
      const s = siteForLot(lot); if (!s) return false;
      const r = PLACE.rec(s.key, true); const R = roomById(lot, roomId); if (!R) return false;
      if (on === false) delete r.cleared[roomId]; else r.cleared[roomId] = true;
      PLACE.save(); freeFloor(s, R.k); return true;
    },
    onChange: PLACE.on,
    save: function () { PLACE.save(); return PLACE.data(); },
    load: function (o) { PLACE.load(o); disposeAll(); },
  };
})();
