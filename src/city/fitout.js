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
  const R_AIM = VEIL.far + 41;                        // and the one he runs straight at is begun from here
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
            wx: null, wz: null, dist: 1e9, eye: 1e9, near: 1e9, half: null, glass: Object.create(null), clear: Object.create(null), broke: null };       // broke: storey -> its windows that have no glass any more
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
      freeSite(s); unfile(s); FRESH.push(s); s.broke = null;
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
    else if (k === 0 && info && info.house && /inn|flop|bunk/.test(info.house.use)) shopLook(b, { kind: "lodging" });   // (a boarding house behind a shop front: its hall, not a grocer's shelves)
    return rec;
  };
  // what its windows show from afar (city/interiorlight.js shopColor: shelves, glass cases, a bar, a desk and chairs, a hall)
  const EATS = /diner|grill|caf|spoon|automat|deli|burger|pizza|noodle|kitchen|bar\b|club|tap\b|saloon|tavern|casino/i, DESK = /barber|bank|lodging|motel|hotel|security|realtor|hospital|gym|tattoo|salon|laundry|transit|cuts/i,
    CASES = /jewel|karat|pawn|electronic|eyewear|optic|phone|watch|gun|firearm/i, HALLS = /lodging|motel|hotel|hospital/i;
  function shopLook(b, info) {
    if (!CBZ.cityInteriorGlowLook || !info || b.ox == null) return;
    const w = (info.kind || "") + " " + (info.name || ""), h = Math.floor(h01(b.ox, b.oz, 0x9d2) * 3), hw = b.w / 2 + 0.3, hd = b.d / 2 + 0.3;
    const look = CASES.test(w) ? 9 : HALLS.test(w) ? 15 : DESK.test(w) ? 13 : EATS.test(w) || info.kind === "food" && !/grocer|market|mart|store|news|foods/i.test(w) ? 10 + h : Math.floor(h01(b.oz, b.ox, 0x9d2) * 9);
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
  const TEX_SCALE = { wood: 2.0, carpet: 2.0, gaming: 2.4, tile: 1.2, vinyl: 1.2, checker: 1.2, concrete: 4.5,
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
                      // the trades' own finishes (fitout_work.js LOOKS):
                      //   tin      0.6 m pressed-metal ceiling panel
                      //   bead     8 tongue-and-groove boards of 9 cm
                      //   hex      25 mm unglazed mosaic, a dark flower every fourth
                      //   quarry   15 cm fired clay tile, a kitchen's or a fishmonger's
                      //   plank    12 rough-sawn boards of 20 cm, nailed
                      //   deck     ribbed steel roof deck, a rib every 15 cm
                      tin: 0.6, bead: 0.72, hex: 0.4, quarry: 0.6, plank: 2.4, deck: 0.6,
                      //   rubber   gym flooring: black crumb with flecks, butt-jointed metre tiles
                      rubber: 2.0,
                      //   grain    0.9 m of furniture timber, pale: the vertex colour is the wood
                      //   lozenge  honed stone in two tones, 24 cm squares laid on the diagonal: an entrance hall's
                      grain: 0.9, lozenge: 1.36,
                      //   cabochon 45 cm squares of pale stone, a small dark one set where four corners meet
                      cabochon: 1.35 };
  const TEX_SIZE = { ceiling: 512, plank: 512, wood: 1024, brick: 512, concrete: 512, carpet: 512, gaming: 512, terrazzo: 512, marble: 512, stone: 512, parquet: 512, rug: 512, lozenge: 512, cabochon: 512 };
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
    gaming: function (x, n) {                        // a casino's woven carpet, 2.4 m repeat: medallions in gold and teal on wine, scrolls between them, loud on purpose
      x.fillStyle = "#6e1a26"; x.fillRect(0, 0, n, n); const h = n / 2, T = Math.PI * 2;
      const petal = function (r0, r1, w, c, k, turn) { x.fillStyle = c; for (let i = 0; i < k; i++) { x.save(); x.rotate(i / k * T + turn); x.beginPath(); x.moveTo(r0, 0); x.quadraticCurveTo((r0 + r1) / 2, w, r1, 0); x.quadraticCurveTo((r0 + r1) / 2, -w, r0, 0); x.fill(); x.restore(); } };
      const disc = function (r, c) { x.fillStyle = c; x.beginPath(); x.arc(0, 0, r, 0, T); x.fill(); };
      const medal = function (X, Y, s, a, b2) { x.save(); x.translate(X, Y); x.scale(s, s); disc(n * 0.2, "#4a0f1c"); petal(n * 0.05, n * 0.2, n * 0.05, a, 12, 0); petal(n * 0.05, n * 0.15, n * 0.03, b2, 12, T / 24); disc(n * 0.062, "#4a0f1c"); disc(n * 0.048, a); disc(n * 0.026, "#7a2030"); x.strokeStyle = a; x.lineWidth = n * 0.007; x.beginPath(); x.arc(0, 0, n * 0.21, 0, T); x.stroke(); x.restore(); };
      const scroll = function (X, Y, a) { x.save(); x.translate(X, Y); x.rotate(a); x.lineCap = "round"; for (const e of [-1, 1]) { x.strokeStyle = e > 0 ? "#c79a3c" : "#2f7d7a"; x.lineWidth = n * 0.013; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(e * n * 0.03, n * 0.05, e * n * 0.1, n * 0.05, e * n * 0.1, 0); x.bezierCurveTo(e * n * 0.1, -n * 0.035, e * n * 0.045, -n * 0.03, e * n * 0.055, 0); x.stroke(); } x.restore(); };
      for (const p of [[0, 0], [n, 0], [0, n], [n, n], [h, h]]) medal(p[0], p[1], 1, p[0] === h ? "#c79a3c" : "#d2a548", p[0] === h ? "#2f7d7a" : "#b8402f");
      for (const p of [[h, 0], [h, n], [0, h], [n, h]]) medal(p[0], p[1], 0.52, "#2f7d7a", "#d2a548");
      for (const p of [[0.27, 0.27, 0.785], [0.73, 0.27, -0.785], [0.27, 0.73, -0.785], [0.73, 0.73, 0.785]]) scroll(p[0] * n, p[1] * n, p[2]);
      noise(x, n, 0, 0.26, 34000, 1.1, 24);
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
    checker: function (x, n) {                       // marbled vinyl tile, two colours, 30 cm, butt joints
      const c = 4, q = n / c, r = rnd(51);
      for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) {
        const dark = ((i + j) & 1), t = (r() - 0.5) * 10;
        x.fillStyle = dark ? rgb(44 + t, 44 + t, 47 + t) : rgb(222 + t, 219 + t, 210 + t);
        x.fillRect(i * q, j * q, q, q);
        // the marbling runs through the tile, quarter-turned from its neighbour
        const turn = (i + j) % 3 === 0;
        for (let k = 0; k < 26; k++) {
          const a = r(), b = r(), l = q * (0.1 + r() * 0.3), w = 0.7 + r() * 1.6, al = 0.05 + r() * 0.12;
          x.fillStyle = (dark ? "rgba(210,206,198," : "rgba(120,112,100,") + al.toFixed(3) + ")";
          const w2 = turn ? l : w, h2 = turn ? w : l;
          x.fillRect(i * q + a * (q - w2), j * q + b * (q - h2), w2, h2);
        }
        // scuffs: the pale one greys in the middle of the walk, the dark one goes dusty
        blot(x, n, (i + 0.3 + r() * 0.4) * q, (j + 0.3 + r() * 0.4) * q, q * 0.55, dark ? "150,146,138" : "96,90,80", dark ? 0.10 : 0.07);
      }
      x.fillStyle = "rgba(20,18,16,0.45)";
      for (let k = 0; k < c; k++) { x.fillRect(k * q, 0, 1, n); x.fillRect(0, k * q, n, 1); }
    },
    lozenge: function (x, n) {                       // the middles stand on a grid of eighths: even ones pale, odd ones dark
      const h = n / 8, rd = function (p, q) { return rnd(341 + (p % 8) * 31 + (q % 8) * 263); };       // (a square that runs over the edge is the same one on the other side)
      for (let p = 0; p <= 8; p++) for (let q = p & 1; q <= 8; q += 2) {
        const dark = p & 1, r = rd(p, q); r(); r(); const t = (r() - 0.5) * 14;
        x.save(); x.translate(p * h, q * h); x.beginPath(); x.moveTo(0, -h); x.lineTo(h, 0); x.lineTo(0, h); x.lineTo(-h, 0); x.closePath(); x.clip();
        x.fillStyle = dark ? rgb(104 + t, 100 + t, 95 + t) : rgb(229 + t * 0.6, 223 + t * 0.6, 211 + t * 0.6); x.fillRect(-h, -h, h * 2, h * 2);
        for (let k = 0; k < 4; k++) blot(x, n, (r() - 0.5) * h * 1.4, (r() - 0.5) * h * 1.4, h * (0.3 + r() * 0.6), r() < 0.5 ? "60,54,48" : "255,250,240", 0.03 + r() * 0.05);
        for (let v = 0; v < 3; v++) { let a = r() * 6.28, X = (r() - 0.5) * h, Y = (r() - 0.5) * h; x.strokeStyle = (dark ? "rgba(214,206,194," : "rgba(122,112,100,") + (0.08 + r() * 0.16).toFixed(3) + ")"; x.lineWidth = 0.5 + r(); x.beginPath(); x.moveTo(X, Y); for (let i = 0; i < 12; i++) { a += (r() - 0.5) * 0.9; X += Math.cos(a) * h * 0.13; Y += Math.sin(a) * h * 0.13; x.lineTo(X, Y); } x.stroke(); }
        x.strokeStyle = "rgba(62,56,50,0.5)"; x.lineWidth = 1.6; x.beginPath(); x.moveTo(0, -h); x.lineTo(h, 0); x.lineTo(0, h); x.lineTo(-h, 0); x.closePath(); x.stroke(); x.restore();
      }
      noise(x, n, 0, 0.03, 5000, 1.1, 342);
    },
    cabochon: function (x, n) {
      const q = n / 3, vein = function (r, X, Y, L, c) { let a = r() * 6.28; x.strokeStyle = c; x.lineWidth = 0.5 + r() * 1.1; x.beginPath(); x.moveTo(X, Y); for (let i = 0; i < 14; i++) { a += (r() - 0.5) * 0.8; X += Math.cos(a) * L; Y += Math.sin(a) * L; x.lineTo(X, Y); } x.stroke(); };
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const r = rnd(351 + i * 57 + j * 211); r(); r(); const t = (r() - 0.5) * 16; x.save(); x.beginPath(); x.rect(i * q, j * q, q, q); x.clip(); x.fillStyle = rgb(236 + t, 231 + t, 221 + t * 0.9); x.fillRect(i * q, j * q, q, q);
        for (let k = 0; k < 5; k++) blot(x, n, (i + r()) * q, (j + r()) * q, q * (0.16 + r() * 0.3), r() < 0.55 ? "120,106,88" : "255,252,244", 0.04 + r() * 0.05); for (let v = 0; v < 3; v++) vein(r, (i + r()) * q, (j + r()) * q, q * 0.07, "rgba(120,106,90," + (0.1 + r() * 0.2).toFixed(3) + ")"); x.restore();
        x.strokeStyle = "rgba(84,76,64,0.6)"; x.lineWidth = 1.5; x.strokeRect(i * q, j * q, q, q);
      }
      for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) {
        const h = q * 0.205, r = rnd(371 + (i % 3) * 57 + (j % 3) * 211); r(); const t = (r() - 0.5) * 12; x.save(); x.translate(i * q, j * q); x.beginPath(); x.moveTo(0, -h); x.lineTo(h, 0); x.lineTo(0, h); x.lineTo(-h, 0); x.closePath(); x.fillStyle = rgb(62 + t, 66 + t, 62 + t); x.fill(); x.strokeStyle = "rgba(84,76,64,0.7)"; x.lineWidth = 1.5; x.stroke(); x.clip(); vein(r, -h / 2, 0, h * 0.14, "rgba(214,210,196,0.3)"); x.restore();
      }
      noise(x, n, 0, 0.03, 5000, 1.1, 352);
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
      for (let i = 0; i < 15000; i++) {                // (marble chips of 4 to 11 mm)
        const s = 1 + r() * 1.8, v = r();
        x.fillStyle = v < 0.4 ? "#aca395" : v < 0.75 ? "#f1ede4" : v < 0.87 ? "#8d867b" : "#c4ae8c";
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
    ceiling: function (x, n) {                       // 600 grid, fissured mineral tile in a 24 mm T-bar
      x.fillStyle = "#e9e9e7"; x.fillRect(0, 0, n, n);
      const q = n / 4, r = rnd(102);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {      // no two tiles off the same pallet; one has had a leak
        const t = (r() - 0.5) * 0.05; x.fillStyle = t > 0 ? "rgba(255,255,255," + t.toFixed(3) + ")" : "rgba(0,0,0," + (-t).toFixed(3) + ")";
        x.fillRect(i * q, j * q, q, q);
      }
      noise(x, n, 0, 0.05, 5000, 1.4, 101);
      for (let i = 0; i < 2600; i++) { x.fillStyle = "rgba(70,70,66," + (0.10 + r() * 0.16).toFixed(3) + ")"; x.fillRect(r() * n, r() * n, 1 + r() * 3.5, 1 + r()); }
      const f = Math.max(2, Math.round(n * 0.024 / 2.4)), e = Math.max(1, Math.round(f * 0.35));
      for (let i = 0; i <= 4; i++) {
        x.fillStyle = "rgba(60,60,58,0.34)"; x.fillRect(i * q - f / 2 - e, 0, f + 2 * e, n); x.fillRect(0, i * q - f / 2 - e, n, f + 2 * e);   // the tile's reveal
        x.fillStyle = "#f7f7f5"; x.fillRect(i * q - f / 2, 0, f, n); x.fillRect(0, i * q - f / 2, n, f);                                       // the bar's face
      }
    },
    tin: function (x, n) {                           // pressed metal: a beaded frame, a fielded square, a rosette
      x.fillStyle = "#e6e4de"; x.fillRect(0, 0, n, n);
      const c = n / 2;
      // an emboss: lit on the upper left, shaded on the lower right
      const ring = function (h, w, a) {
        x.fillStyle = "rgba(255,255,255," + a + ")"; x.fillRect(c - h, c - h, 2 * h, w); x.fillRect(c - h, c - h, w, 2 * h);
        x.fillStyle = "rgba(0,0,0," + a * 0.8 + ")"; x.fillRect(c - h, c + h - w, 2 * h, w); x.fillRect(c + h - w, c - h, w, 2 * h);
      };
      ring(c, 2, 0.35); ring(c * 0.93, 3, 0.4);
      for (let i = 0; i < 24; i++) for (const s of [0, 1]) for (const e of [0.055, 0.945]) {   // the bead course
        const a = (i + 0.5) / 24 * n, px = s ? a : e * n, py = s ? e * n : a;
        x.fillStyle = "rgba(0,0,0,0.20)"; x.beginPath(); x.arc(px + 1, py + 1, n * 0.013, 0, 7); x.fill();
        x.fillStyle = "rgba(255,255,255,0.55)"; x.beginPath(); x.arc(px - 0.6, py - 0.6, n * 0.010, 0, 7); x.fill();
      }
      ring(c * 0.78, 3, 0.35); ring(c * 0.70, 2, 0.3);
      for (let k = 0; k < 8; k++) {                    // the leaves
        const a = k * Math.PI / 4, L = c * (k & 1 ? 0.62 : 0.5);
        x.save(); x.translate(c, c); x.rotate(a);
        x.fillStyle = "rgba(0,0,0,0.16)"; x.beginPath(); x.ellipse(L * 0.55 + 1.5, 1.5, L * 0.42, n * 0.045, 0, 0, 7); x.fill();
        x.fillStyle = "rgba(255,255,255,0.42)"; x.beginPath(); x.ellipse(L * 0.55, 0, L * 0.42, n * 0.040, 0, 0, 7); x.fill();
        x.strokeStyle = "rgba(0,0,0,0.18)"; x.lineWidth = 1; x.beginPath(); x.moveTo(L * 0.16, 0); x.lineTo(L * 0.94, 0); x.stroke();
        x.restore();
      }
      x.fillStyle = "rgba(0,0,0,0.22)"; x.beginPath(); x.arc(c + 1.5, c + 1.5, n * 0.062, 0, 7); x.fill();
      x.fillStyle = "#f3f1ec"; x.beginPath(); x.arc(c, c, n * 0.058, 0, 7); x.fill();
      noise(x, n, 0, 0.05, 1500, 1.6, 111);
    },
    bead: function (x, n) {                          // tongue and groove: a V joint and a quirk bead to each board
      const c = 8, q = n / c, r = rnd(121);
      for (let i = 0; i < c; i++) {
        const t = 238 + r() * 10; x.fillStyle = rgb(t, t, t - 2); x.fillRect(i * q, 0, q, n);
        for (let g = 0; g < 5; g++) { x.fillStyle = "rgba(0,0,0," + (0.012 + r() * 0.03).toFixed(3) + ")"; x.fillRect(i * q + 3 + r() * (q - 6), 0, 0.8 + r(), n); }
        x.fillStyle = "rgba(0,0,0,0.42)"; x.fillRect(i * q, 0, 1.6, n);
        x.fillStyle = "rgba(255,255,255,0.75)"; x.fillRect(i * q + 1.6, 0, 1.4, n);
        x.fillStyle = "rgba(0,0,0,0.16)"; x.fillRect(i * q + q * 0.2, 0, 1.2, n);
        x.fillStyle = "rgba(0,0,0,0.10)"; x.fillRect((i + 1) * q - 1.5, 0, 1.5, n);
      }
      noise(x, n, 0, 0.03, 1500, 1.2, 122);
    },
    hex: function (x, n) {                           // unglazed mosaic; the dark ones make a flower
      x.fillStyle = "#a9a69d"; x.fillRect(0, 0, n, n);
      const cols = 16, rows = 18, w = n / cols, h = n / rows, r = rnd(131);
      const dot = function (cx, cy, dark) {
        const t = dark ? 40 + r() * 14 : 222 + r() * 16; x.fillStyle = rgb(t, t, t - 4);
        x.beginPath();
        for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; x.lineTo(cx + Math.cos(a) * w * 0.535, cy + Math.sin(a) * h * 0.62); }
        x.fill();
      };
      for (let j = 0; j < rows; j++) for (let i = 0; i <= cols; i++) {
        const cx = (i + (j & 1 ? 0.5 : 0)) * w, cy = (j + 0.5) * h, jj = j % 9, half = j >= 9 ? 4 : 0;
        const ii = ((i + half) % 8);
        const dark = (jj === 4 && (ii === 3 || ii === 5)) || ((jj === 3 || jj === 5) && (ii === ((j & 1) ? 3 : 4) || ii === ((j & 1) ? 4 : 5)));
        dot(cx, cy, dark);
      }
      noise(x, n, 0, 0.06, 2500, 1.2, 132);
    },
    rubber: function (x, n) {
      x.fillStyle = "#8a8b8d"; x.fillRect(0, 0, n, n); noise(x, n, 0, 0.3, 9000, 1.6, 171);
      const r = rnd(172), C = ["#e8eaec", "#7fa6c8", "#c8cacc", "#4a4c50"];
      for (let i = 0; i < 900; i++) { x.fillStyle = C[i % 4]; x.globalAlpha = 0.35 + r() * 0.5; x.fillRect(r() * n, r() * n, 1 + r() * 1.6, 1 + r() * 1.6); }
      x.globalAlpha = 1; x.fillStyle = "rgba(0,0,0,0.34)"; for (const q of [0, n / 2]) { x.fillRect(q, 0, 1, n); x.fillRect(0, q, n, 1); }
    },
    quarry: function (x, n) {                        // 15 cm fired clay, 8 mm joint, no two the same red
      x.fillStyle = "#77716a"; x.fillRect(0, 0, n, n);
      const c = 4, q = n / c, m = q * 0.027, r = rnd(141);
      for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) {
        const t = 0.86 + r() * 0.26; x.fillStyle = rgb(158 * t, 88 * t, 66 * t); x.fillRect(i * q + m, j * q + m, q - 2 * m, q - 2 * m);
        x.fillStyle = "rgba(255,226,200,0.12)"; x.fillRect(i * q + m, j * q + m, q - 2 * m, 1.5);
        x.fillStyle = "rgba(0,0,0,0.16)"; x.fillRect(i * q + m, (j + 1) * q - m - 1.5, q - 2 * m, 1.5);
      }
      noise(x, n, 0, 0.14, 6000, 1.4, 142);
    },
    plank: function (x, n) {                         // rough-sawn boards laid along v, butted, face-nailed
      const c = 12, q = n / c, r = rnd(151);
      for (let i = 0; i < c; i++) {
        let y0 = r() * n; const L0 = n * (0.38 + r() * 0.24);
        for (const L of [L0, n - L0]) {
          const t = 0.8 + r() * 0.34, g0 = (r() - 0.5) * 10;
          x.fillStyle = rgb(148 * t + g0, 116 * t + g0 * 0.6, 84 * t); wrapFill(x, n, i * q, y0, q, L);
          for (let g = 0; g < 14; g++) { x.fillStyle = r() < 0.7 ? "rgba(48,30,16," + (0.05 + r() * 0.13).toFixed(3) + ")" : "rgba(255,236,206," + (r() * 0.08).toFixed(3) + ")"; wrapFill(x, n, i * q + r() * q, y0, 0.7 + r() * 1.8, L); }
          x.fillStyle = "rgba(18,10,5,0.75)"; wrapFill(x, n, i * q, y0 - 1, q, 1.6);
          for (const e of [0.22, 0.78]) { x.fillStyle = "rgba(20,14,10,0.85)"; for (const o of [4, n * 0.24]) { const yy = ((y0 + o) % n + n) % n; x.fillRect(i * q + e * q, yy, 2, 2); } }
          y0 += L;
        }
        x.fillStyle = "rgba(14,8,4,0.8)"; x.fillRect(i * q, 0, 1.8, n);
      }
      noise(x, n, 0, 0.08, 6000, 1.3, 152);
    },
    deck: function (x, n) {                          // ribbed steel deck from below: the flute dark, the rib lit
      const c = 4, q = n / c;
      for (let i = 0; i < n; i++) {
        const u = (i % q) / q, v = u < 0.46 ? 0.62 : u < 0.54 ? 0.62 + (u - 0.46) * 4.4 : u < 0.92 ? 0.97 : 0.97 - (u - 0.92) * 4.4;
        x.fillStyle = rgb(232 * v, 232 * v, 230 * v); x.fillRect(i, 0, 1, n);
      }
      noise(x, n, 0, 0.06, 2500, 1.6, 162);
    },
  };
  const FIT_LIT = { value: 0.12 };
  /* WHAT EACH FINISH IS, in the shader: one program for every surface of every room.

     No lamp of a room is a light of the scene (its pools are baked into the corners), so nothing in it ever shone: a waxed floor was
     a picture of a floor. But where the lamps hang and where the windows are is known when a floor is made (B.light, B.windows), so
     a surface asks them itself. A dozen of the nearest are handed over each frame (mirror, below), each as a lit rectangle with the
     room it is in, and a pixel looks along its mirrored sight line: what of the rectangle falls within the spread of its own
     roughness is what it gives back (a box against a box, in both directions; along the sight line the spread is as much longer as
     the look is low, which is the streak a lamp draws on a floor). A lamp is given back in its own room only. The same walk tells
     from where most light comes, and that lights the relief.

     fin: [ roughness, how much it gives back, nap of a cloth, its grain in the light, how far from flat (a slope),
            the units it is laid in: how, how many to a picture across and up, the joint in metres, how far one leans, how round one is, how dark the joint ]
       laid: 1 a grid, 2 half a unit over each row, 3 boards (their ends are in the picture), 4 on the diagonal, 5 herringbone
     Each board and each tile lies a hair out of level, so a light breaks at the joints; the joint is sunk and dull. Under a pixel
     or two all of it goes to its mean. */
  const FIN = {
    flat: [0.46, 0.12, 0, 0.05, 0.004], loose: [0.42, 0.12, 0, 0.05, 0.004],      // (painted things, seats, leaves: more than this and a red chair under ten lamps is pink)
    plaster: [0.66, 0.35, 0, 0.09, 0.010], paint: [0.36, 0.8, 0, 0.06, 0.012], ceiling: [0.95, 0, 0, 0.2, 0.01], tin: [0.4, 0.8, 0, 0.05, 0.02], bead: [0.4, 0.8, 0, 0.05, 0.004, 3, 8, 0, 0.0015, 0.006, 0.010, 0.3],
    wood: [0.33, 0.85, 0, 0.05, 0.005, 3, 16, 0, 0.0012, 0.016, 0.022, 0.5], parquet: [0.31, 0.85, 0, 0.05, 0.005, 5, 20, 20, 0.0009, 0.016, 0.014, 0.5], plank: [0.62, 0.6, 0, 0.12, 0.01, 3, 12, 0, 0.004, 0.03, 0.03, 0.6],
    veneer: [0.30, 0.9, 0, 0.04, 0.005], grain: [0.40, 0.7, 0, 0.06, 0.004],
    tile: [0.17, 1, 0, 0.01, 0.004, 1, 4, 4, 0.0045, 0.007, 0.008, 0.35], subway: [0.13, 1, 0, 0.01, 0.007, 2, 3, 6, 0.003, 0.014, 0.014, 0.35], quarry: [0.55, 0.7, 0, 0.14, 0.01, 1, 4, 4, 0.008, 0.012, 0.012, 0.4], hex: [0.4, 0.7, 0, 0.05, 0.004],
    vinyl: [0.30, 0.8, 0, 0.03, 0.007, 1, 4, 4, 0.0008, 0.003, 0.004, 0.3], checker: [0.24, 1, 0, 0.02, 0.007, 1, 4, 4, 0.0008, 0.004, 0.004, 0.3],
    marble: [0.11, 1, 0, 0, 0.0015, 1, 2, 2, 0.0015, 0.002, 0, 0.3], stone: [0.16, 1, 0, 0, 0.002], cabochon: [0.13, 1, 0, 0, 0.0015, 1, 3, 3, 0.0015, 0.002, 0, 0.3], lozenge: [0.14, 1, 0, 0, 0.0015, 4, 8, 8, 0.0015, 0.0025, 0, 0.3], terrazzo: [0.13, 1, 0, 0, 0.002],
    concrete: [0.5, 0.7, 0, 0.10, 0.008, 1, 1, 1, 0.005, 0, 0, 0.45], brick: [0.92, 0.4, 0, 0.2, 0.012, 2, 3, 8, 0.010, 0.03, 0.02, 0.25], deck: [0.45, 0.7, 0, 0.05, 0.01], rubber: [0.75, 0.5, 0, 0.2, 0.004, 1, 2, 2, 0.0012, 0.003, 0, 0.4],
    carpet: [1, 0, 0.5, 0.5, 0.02], gaming: [1, 0, 0.5, 0.5, 0.02], rug: [1, 0, 0.6, 0.5, 0.03], fabric: [0.7, 0.3, 0.6, 0.15, 0.02], uph: [0.9, 0.1, 0.6, 0.2, 0.02], oil: [0.35, 0.8, 0, 0.3, 0.01],
  };
  const NMIR = CBZ.deviceClass === "phone" ? 10 : 14, FIT_MIR = { value: new Float32Array(NMIR * 12) }, FIT_TEX = { value: null };
  // (the walls' own sheet of noise, core/wallskin.js: r grain, g blotches, b and a the slopes of the grain)
  function fitNoise() {
    if (FIT_TEX.value) return FIT_TEX;
    FIT_TEX.value = CBZ.wallSkin && CBZ.wallSkin.noise ? CBZ.wallSkin.noise() : new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1); FIT_TEX.value.needsUpdate = true;
    return FIT_TEX;
  }
  const FIT_HEAD =
    "uniform float uFitLit;\nuniform vec4 uFitF;\nuniform vec4 uFitU;\nuniform vec4 uFitJ;\nuniform vec2 uFitS;\nuniform vec4 uFitE[" + NMIR * 3 + "];\nuniform sampler2D uFitN;\nvarying float vFitOn;\nvarying vec3 vFitW;\nvarying float vFitDown;\nvarying vec4 vFitL;\n" +
    "vec3 fitMir = vec3(0.0);\nfloat fitK = 0.0, fitUp = 0.0;\n" +
    "vec2 fitH(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }\n" +
    // how much of the rectangle +-s lies within +-b of x (with no edge to it)
    "float fitIn(vec2 x, vec2 b, vec2 s) { b *= 1.4; vec2 o = smoothstep(-b, b, x + s) - smoothstep(-b, b, x - s); return o.x * o.y; }\n";
  const FIT_BODY =
    "\n{\n\tvec3 eye = cameraPosition - vFitW, V = normalize(eye), N = inverseTransformDirection(normal, viewMatrix), T, B; vec2 q, sl = vec2(0.0); float far_ = length(eye), joint = 0.0, tone = 1.0;\n" +
    // the face's own two directions, and where on it, in metres
    "#ifdef USE_MAP\n\tvec3 px = dFdx(vFitW), py = dFdy(vFitW), c1 = cross(py, N), c0 = cross(N, px); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);\n" +
    "\tT = c1 * ux.x + c0 * uy.x; B = c1 * ux.y + c0 * uy.y; float len = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20)); T *= len; B *= len; q = vMapUv * uFitS.x;\n" +
    "#else\n\tvec3 an = abs(N); if (an.y > max(an.x, an.z)) { q = vFitW.xz; T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 0.0, 1.0); } else if (an.x > an.z) { q = vFitW.zy; T = vec3(0.0, 0.0, 1.0); B = vec3(0.0, 1.0, 0.0); } else { q = vFitW.xy; T = vec3(1.0, 0.0, 0.0); B = vec3(0.0, 1.0, 0.0); }\n#endif\n" +
    "\tvec4 fine = texture2D(uFitN, q * 2.3) - 0.5, slow = texture2D(uFitN, q * 0.23 + 0.37) - 0.5;\n" +
    // nothing real is of one colour: a few hundredths up and down, a hand and a stride wide
    "\ttone += 0.10 * slow.g + 0.05 * slow.r; sl += uFitF.w * fine.ba + uFitS.y * 2.0 * slow.ba;\n" +
    "#ifdef USE_MAP\n\tif (uFitU.z > 0.5) {\n" +
    "\t\tvec2 u = vMapUv * uFitU.xy, f = (abs(ux) + abs(uy)) * uFitU.xy, sz = uFitS.xx / max(uFitU.xy, vec2(1.0)), id, fr; float half_ = 0.5 * uFitU.w; bool slant = uFitU.z > 3.5;\n" +
    "\t\tif (uFitU.z > 4.5) {\n" +          // herringbone, blocks of five to one (see the painter)
    "\t\t\tu = 0.5 * vec2(u.x - u.y, - u.y - u.x); sz = uFitS.xx * 1.41421 / 20.0; vec2 c = floor(u); float m = mod(u.x - c.y, 10.0);\n" +
    "\t\t\tif (m < 5.0) { fr = vec2(m / 5.0, u.y - c.y); id = vec2(floor((u.x - c.y) / 10.0), c.y); sz.x *= 5.0; } else { m = mod(u.y - c.x + 9.0, 10.0); fr = vec2(u.x - c.x, m / 5.0); id = vec2(c.x, floor((u.y - c.x + 9.0) / 10.0) + 57.0); sz.y *= 5.0; }\n" +
    "\t\t} else {\n\t\t\tif (slant) { u = 0.5 * vec2(u.x - u.y, - u.y - u.x) + 0.5; sz *= 1.41421; } else if (uFitU.z > 1.5 && uFitU.z < 2.5) u.x += 0.5 * mod(floor(u.y) + 1.0, 2.0);\n\t\t\tid = floor(u); fr = u - id; if (uFitU.y < 0.5) { id.y = 0.0; fr.y = 0.5; sz.y = 1.0; }\n\t\t}\n" +
    "\t\tvec2 off = fr - 0.5, e = (0.5 - abs(off)) * sz, w = f * sz * 1.3 + 1e-5; float px1 = max(w.x, w.y), see = 1.0 - smoothstep(0.25, 0.6, px1 / min(sz.x, sz.y)), close_ = 1.0 - smoothstep(0.002, 0.006, px1);\n" +
    "\t\tif (see > 0.0) {\n\t\t\tvec2 j = clamp((min(e + 0.5 * w, half_) - max(e - 0.5 * w, - half_)) / w, 0.0, 1.0), h = fitH(id + 3.0); joint = see * max(j.x, j.y);\n" +
    "\t\t\tvec2 lean = see * (2.0 * uFitJ.x * (h - 0.5) - uFitJ.y * off) - close_ * 0.30 * sign(off) * clamp(1.0 - (e - half_) / 0.0025, 0.0, 1.0) * (1.0 - joint);\n" +
    "\t\t\tsl += slant ? vec2(lean.x - lean.y, - lean.x - lean.y) * 0.70711 : lean;\n\t\t}\n\t\ttone *= 1.0 - uFitJ.z * joint;\n\t}\n#endif\n" +
    // THE LAMPS AND WINDOWS OF THIS ROOM
    "\tvec3 M = normalize(N - T * sl.x - B * sl.y); float nv = clamp(dot(M, V), 0.0, 1.0), shine = uFitF.y * (1.0 - joint) * (1.0 - vFitDown); vec3 R = reflect(-V, M), from = vec3(0.0); if (dot(R, N) < 0.02) R = normalize(R + N * (0.02 - dot(R, N)));\n" +
    "\tfloat wide = uFitF.x * uFitF.x * 1.6, spot = 0.004 * far_, flatUp = smoothstep(0.7, 0.95, abs(N.y)); float lamp = 0.0, sky = 0.0;\n" +
    "\tvec2 rd = normalize(R.xz + 1e-4); float ry = 1.0 / (abs(R.y) < 0.02 ? (R.y < 0.0 ? -0.02 : 0.02) : R.y), lo = 1.0 / mix(1.0, max(abs(R.y), 0.15), flatUp), hi = mix(1.0, max(nv, 0.15), flatUp);\n" +
    "\tfor (int i = 0; i < " + NMIR + "; i++) {\n\t\tvec4 e = uFitE[i * 3]; if (e.w == 0.0) break; vec4 s = uFitE[i * 3 + 1], r = uFitE[i * 3 + 2]; vec2 X = vec2(-s.w, s.z), d = vFitW.xz - r.xy;\n" +
    "\t\tif (abs(dot(d, s.zw)) > r.z || abs(dot(d, X)) > r.w) continue; vec3 c = e.xyz - vFitW; bool up = e.w > 0.0; if (c.y > (up ? 5.0 : 3.2) || c.y < -4.0) continue;\n" +
    "\t\tfloat k = abs(e.w), g = dot(c, c) + 0.25; from += c * (k * (s.x * s.y + 0.02) / (g * sqrt(g))); if (shine < 0.01 || uFitF.x > 0.6) continue;\n" +
    "\t\tfloat t; vec2 x, b;\n" +
    "\t\tif (up) { t = c.y * ry; if (t <= 0.0) continue; vec2 m = R.xz * t - c.xz; float cu = abs(dot(rd, s.zw)), cx = sqrt(max(1.0 - cu * cu, 0.0)); x = vec2(dot(m, s.zw), dot(m, X)); b = vec2(cu * lo + cx, cx * lo + cu); }\n" +
    "\t\telse { float dn = dot(R.xz, X); t = dot(c.xz, X) / (abs(dn) < 0.02 ? 0.02 : dn); if (t <= 0.0) continue; vec3 m = R * t - c; x = vec2(dot(m.xz, s.zw), m.y); b = vec2(hi / max(abs(dn), 0.3), 1.0); }\n" +
    "\t\tif (t > 60.0) continue; float o = k * fitIn(x, b * (wide * t + spot) + 0.01, s.xy); if (up) lamp += o; else sky += o;\n\t}\n" +
    "\tfitK = shine * (0.04 + (max(1.0 - uFitF.x, 0.04) - 0.04) * pow(1.0 - nv, 5.0)); fitUp = R.y;\n\tfitMir = lamp * vFitOn * vec3(1.0, 0.95, 0.86);\n#if NUM_HEMI_LIGHTS > 0\n\tfitMir += sky * hemisphereLights[0].skyColor * RECIPROCAL_PI;\n#endif\n" +
    // the relief in that light: what leans to it is the lighter for it
    "\tif (dot(from, from) > 1e-8) { vec3 L = normalize(from); tone *= clamp(1.0 + 0.8 * dot(M - N, L) / max(dot(N, L), 0.35), 0.55, 1.5); }\n" +
    // A CLOTH stands up: seen along it, its ends catch the light; trodden, it lies this way and that
    "\tif (uFitF.z > 0.0) tone *= 1.0 + uFitF.z * (0.55 * pow(1.0 - nv, 3.0) + 0.20 * slow.g + 0.35 * fine.r);\n" +
    "\tdiffuseColor.rgb *= tone;\n#ifdef FIT_LOOSE\n\tdiffuseColor.rgb *= 0.76;\n#endif\n}\n";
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
  // .. and what it gives back is laid on when the light is in: the lamps and windows, and the room itself, as bright as it is here (its ceiling more than its floor)
  const FIT_SHEEN =
    "\t{\n\t\tfloat e = dot(outgoingLight, vec3(0.3333)) / max(dot(diffuseColor.rgb, vec3(0.3333)), 0.06);\n" +
    "\t\toutgoingLight = mix(outgoingLight, vec3(0.80, 0.79, 0.76) * min(e, 1.3) * (0.72 + 0.28 * fitUp), fitK) + fitMir * fitK;\n\t}\n";
  // what faces down is lit by the world's ground light, which is the green of a lawn (core/lights.js): indoors it is the room's own floor, no colour of its own
  const FIT_CEIL =
    "\toutgoingLight = mix(outgoingLight, diffuseColor.rgb * (dot(outgoingLight, vec3(0.3333)) / max(dot(diffuseColor.rgb, vec3(0.3333)), 0.001)), vFitDown * 0.9);\n";
  function fitShader(sh) {
    sh.uniforms.uFitLit = FIT_LIT;
    sh.uniforms.uFitDark = FIT_DARK; sh.uniforms.uFitDarkY = FIT_DARK_Y;
    sh.vertexShader = sh.vertexShader
      .replace("void main() {", FIT_ON_HEAD + "varying vec3 vFitW;\nvarying float vFitDown;\nattribute vec4 fitL;\nvarying vec4 vFitL;\nvoid main() {\n#ifdef FIT_LOOSE\n\tvFitL = vec4(0.28, 0.32, 0.45, 0.0);\n#else\n\tvFitL = fitL;\n#endif\n")
      .replace("#include <project_vertex>", "#include <project_vertex>\n\tvFitW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n\tvFitDown = smoothstep(0.5, 0.9, -normal.y);" + FIT_ON);
    const k = String(this && this.name || "").slice(7), F = FIN[k] || (this && this.map ? FIN[this._fin] || FIN.paint : FIN.flat);
    sh.uniforms.uFitF = { value: new THREE.Vector4(F[0], F[1], F[2], F[3]) }; sh.uniforms.uFitS = { value: new THREE.Vector2(TEX_SCALE[k] || TEX_SCALE[this && this._fin] || 1, F[4]) };
    sh.uniforms.uFitU = { value: new THREE.Vector4(F[6] || 0, F[7] || 0, F[5] || 0, F[8] || 0) }; sh.uniforms.uFitJ = { value: new THREE.Vector4(F[9] || 0, F[10] || 0, F[11] || 0, 0) };
    sh.uniforms.uFitE = FIT_MIR; sh.uniforms.uFitN = fitNoise();
    sh.fragmentShader = "#define CBZ_SELF_LIT\n" + sh.fragmentShader      // (its share of the room's light is uFitLit: core/renderer.js cbzRoom)
      .replace("void main() {", FIT_HEAD + "void main() {")
      .replace("#include <opaque_fragment>", FIT_SHEEN + FIT_CEIL + "#include <opaque_fragment>")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>" + FIT_BODY)
      // (and the sky's blue and the ground's brown, which the open street is lit by, are nearly out of it: a room's light has been round its own walls)
      // fitL (city/roomshade.js): day, lamp, warmth of this corner; w = 1, or no such attribute: evenly lit, as baked into its colour
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * uFitLit * vFitOn * (vFitL.w > 0.5 ? vec3(1.0) : vFitL.y * 2.0 * mix(vec3(1.0), vec3(1.08, 0.86, 0.60), vFitL.z));")
      .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n\tif (vFitL.w < 0.5) { vec3 fitK = vec3(0.30, 0.59, 0.11); float fitA = dot(reflectedLight.indirectDiffuse, fitK) / max(0.004, dot(diffuseColor.rgb, fitK));\n\t\treflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, diffuseColor.rgb * fitA * vec3(1.02, 1.0, 0.95), 0.7) * vFitL.x * 2.0; reflectedLight.directDiffuse *= min(1.0, vFitL.x * 2.6); }");
  }
  // the LOOSE pieces' material (chairs and stools in their instance pools):
  // white vertex colour like every fit-out bucket, the same surface program
  let LOOSE_MAT = null, LOOSE_SEEN = null;
  function looseMat(seen) {
    if (seen) {                                              // (the same surface for a room that gives its colours as seen: TRUE_COLOUR)
      if (LOOSE_SEEN) return LOOSE_SEEN;
      const m = LOOSE_SEEN = looseMat().clone(); m.defines = Object.assign({}, m.defines); delete m.defines.FIT_LOOSE; m.color.setHex(0xd8d6d2);      // (its light is the shop's own even one: the grey is what a floor's worth of the room's lamps leaves on a chair)
      m.onBeforeCompile = function (sh) { fitShader.call(this, sh); sh.vertexShader = sh.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\n\tvColor.rgb = pow(vColor.rgb, vec3(2.2));"); };
      m.name = "fitout:loose"; m._shared = true;
      if (CBZ.softEdge) CBZ.softEdge(m);
      return m;
    }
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
  // a wall clock's dial: twelve numerals, the minutes round them (clear outside its circle)
  function dialTex() {
    if (DECALS["clock-dial"] || typeof document === "undefined") return DECALS["clock-dial"] || null;
    const c = canvas(256), x = c.getContext("2d"), M = 128;
    x.fillStyle = "#f4f2ea"; x.beginPath(); x.arc(M, M, 127, 0, 7); x.fill();
    x.fillStyle = "#1c1d20"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "bold 31px Arial";
    for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30, big = i % 5 === 0; x.save(); x.translate(M, M); x.rotate(a); x.fillRect(big ? -3 : -1, -121, big ? 6 : 2, big ? 14 : 8); x.restore(); }
    for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6; x.fillText(String(i), M + Math.sin(a) * 88, M - Math.cos(a) * 88 + 2); }
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    return (DECALS["clock-dial"] = t);
  }
  function texMat(key) {
    if (MATS[key]) return MATS[key];
    let m;
    if (key.indexOf("decal:") === 0) {
      m = new THREE.MeshLambertMaterial({ map: DECALS[key.slice(6)] || null, vertexColors: true, alphaTest: 0.5 });
    } else if (key === "flat" || key === "set") m = new THREE.MeshLambertMaterial({ vertexColors: true });
    else if (key === "glow") m = new THREE.MeshBasicMaterial({ vertexColors: true });
    else if (key === "screen") {
      m = CBZ.screens.mat().clone(); m._shared = true; m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -3; return (MATS[key] = m);
    }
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
    /* EVERY SURFACE OF A ROOM STANDS THREE STEPS OF DEPTH BEFORE THE BARE SHELL, AND NONE BY ITS SLOPE. A share of the slope is
       a pixel's worth of depth: centimetres, metres, on a face seen aslant. With it on some of them (not on glass, a set's box,
       a loose chair) whatever stood less than that before a finish was covered by it as you walked: the picture by its set's
       case, the beer by nothing though it was in a glass, a brass threshold by the carpet, a counter's edge by the dado, and
       the next room's walls came through a partition as a dotted line. What lies before what is a matter of place alone. */
    m.polygonOffset = true; m.polygonOffsetFactor = 0; m.polygonOffsetUnits = -3;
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
  CBZ.fitoutShade = function (m, fin) { if (m) { m._fin = fin; m.onBeforeCompile = fitShader; } return m; };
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
  /* WHAT A ROOM MAY WEIGH, in triangles, everything standing in it counted (its chairs, its kit). Round things get the sides
     their size asks for (off the true circle by TOL metres at most), and a room still over the line loses its smallest parts,
     the least seen for what they cost first, never one bigger than SPARE square metres on its largest face. */
  const LIGHT = CBZ.deviceClass === "phone", ROOM_MOST = LIGHT ? 23800 : CBZ.isMobileDevice ? 39000 : 58500, TOL = LIGHT ? 0.007 : 0.0018, SPARE = LIGHT ? 0.14 : 0.022;
  const sidesOf = function (r, asked) { return r <= TOL * 1.5 ? 4 : Math.max(4, Math.min(asked, Math.ceil(Math.PI / Math.acos(1 - TOL / r)))); };
  const bits = function (m) { let n = 0; for (; m; m >>= 1) n += m & 1; return n; };
  const cells = function (L, up) { return cuts(L / 2, up).length - 1; };
  const boxTris = function (f, w, h, d) { const y = cells(h, h > 1.4); return 2 * (bits(f & 3) * cells(d, false) * y + bits(f & 12) * cells(w, false) * cells(d, false) + bits(f & 48) * cells(w, false) * y); };
  const HEXC = new THREE.Color();
  function hexRGB(hex) { HEXC.setHex(hex >>> 0); return [HEXC.r, HEXC.g, HEXC.b]; }
  /* A COLOUR AS IT IS SEEN. The renderer takes a hex for light, not for paint (colour management is off and the screen's curve
     comes last), so a vinyl typed brick red came out salmon and every shop was chalk. The rooms of these programs give the
     colour they mean and it is turned here; the homes were each tuned by eye to the raw one and keep it. */
  const TRUE_COLOUR = CBZ.fitoutTrueColour = { shop: 1, civicroom: 1, civicward: 1, civicupper: 1, bankupper: 1 };
  function seenRGB(hex) { const c = hexRGB(hex); for (let i = 0; i < 3; i++) c[i] = c[i] <= 0.04045 ? c[i] / 12.92 : Math.pow((c[i] + 0.055) / 1.055, 2.4); return c; }
  const FACES = [
    // normal, u axis, v axis  (each face spans ±1 in u,v about centre + n)
    { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
    { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  ];

  function makeBuilder(site, floor) {
    const SEEN = !!TRUE_COLOUR[floor.prog], paint = SEEN ? seenRGB : hexRGB;
    const b = site.b;
    const buckets = Object.create(null);
    const lights = [];
    const cols = [];
    const pieces = [];     // {tag, x, z, w, d} footprint ledger for planners
    const people = [];     // bodies this floor puts in its furniture (see B.person)
    const extra = [];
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
    const later = [], kits = [], unmade = [];
    if (CBZ.FIT_TRACE) CBZ.FIT_TRACE(floor, later, buckets);      // (tools/flicker-check.mjs: which line of a plan drew what; never the game)
    // (B.whole(fn): what fn draws is one thing that stands or goes together, so no small part of it is ever let go for the room's
    //  weight: a rack kept its straps and lost the legs under them)
    let whole = false;
    const part = function (fn, tris, a, b2, c) { fn.w = tris; fn.s = whole ? 1 : Math.max(a * b2, a * c, b2 * c); later.push(fn); };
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
    // (a shop's way to its back door is kept on its own floor only, and by its
    // stockroom itself where it opens into one: city/shopplans.js rear)
    for (let i = 0, kr = b.keepRects || []; i < kr.length; i++)
      if (!kr[i].room && (!kr[i].levels || kr[i].levels.indexOf(floor.k) >= 0)) MOUTHS.push({ x0: kr[i].x0 - 0.1, x1: kr[i].x1 + 0.1, z0: kr[i].z0 - 0.1, z1: kr[i].z1 + 0.1 });
    // (touching is not hitting: a wall cut to end AT the core came back from middle and width a rounding error inside it, and was left out whole)
    function hits(L, x0, x1, z0, z1) {
      const e = 1e-4;
      for (let i = 0; i < L.length; i++) {
        const R = L[i];
        if (x1 > R.x0 + e && x0 < R.x1 - e && z1 > R.z0 + e && z0 < R.z1 - e) return true;
      }
      return false;
    }
    function inCore(x0, x1, z0, z1) { return hits(SHAFTS, x0, x1, z0, z1) || hits(MOUTHS, x0, x1, z0, z1); }
    const FULL = [];                 // the square bodies nothing is seen through: x0 x1 y0 y1 z0 z1 (seenOnly)
    function bucket(key) {
      let k = buckets[key];
      if (!k) k = buckets[key] = { key: key, pos: new Row(Float64Array), nor: new Row(Float64Array), col: new Row(Float32Array), uv: new Row(Float32Array), idx: new Row(Uint32Array), full: key === "glass" || key === "glow" || key === "set" ? null : FULL, tex: key !== "flat" && key !== "set" && key !== "glow" && key !== "glass" };
      return k;
    }
    // WHAT STANDS IN THE ROOM'S LIGHT: every body drawn here, and what others stood on this floor (B.shade: a counter, a run of
    // shelves), as boxes: x0 x1 y0 y1 z0 z1 weight. The corners' shade and the floor's come from it (shadeGrid, floorShade).
    const BODIES = [];
    function shade(x0, x1, ya, yb, z0, z1, k) {
      if (yb - ya < 0.012 || yb < fy + 0.02 || (x1 - x0) * (z1 - z0) * (yb - ya) < 0.0004) return;
      BODIES.push(x0, x1, ya, yb, z0, z1, k == null ? 1 : k);
    }
    // ONE box. (x,y,z) is the CENTRE in building-local space; o.mat picks a
    // texture bucket (else flat colour), o.glow makes it unlit/self-lit,
    // o.solid adds a collider, o.faces is a 6-bit mask (+x,-x,+y,-y,+z,-z).
    // o.yaw turns the box about its own vertical axis (a facet of a curved
    // wall); its UVs stay world-scaled along the turned faces. o.free: the
    // caller already kept clear of the core (a state plan cuts its own runs
    // round the stair and the shaft), so the core guard is not asked again. o.one: on a phone one light to each of its faces is enough
    // (the side of a shelf behind its books).
    // (the underside of what is lower than a crouched man's eye, the top of what is over a tall one's: nobody sees them)
    function hidden(y, hh) { return (y - hh < fy + (LIGHT ? 1.15 : 0.5) ? 8 : 0) | (y + hh > Math.min(ceil - 0.02, fy + (LIGHT ? 2.35 : 2.7)) ? 4 : 0); }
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
      const pic = CBZ.screens && o.screen ? CBZ.screens.uv(o.screen) : null;
      const key = pic ? "screen" : o.glow ? "glow" : o.glass ? "glass" : (o.mat || "flat");
      const bk = bucket(key);
      const hw = w / 2, hh = h / 2, hd = d / 2;
      if (!o.glow && !o.glass) shade(x - rx, x + rx, y - hh, y + hh, z - rz, z + rz, yaw ? 0.75 : 1);
      if (bk.full && o.faces == null && Math.min(w, h, d) > 0.007 && Math.abs(Math.sin(2 * yaw)) < 0.002) bk.full.push(x - rx, x + rx, y - hh, y + hh, z - rz, z + rz);
      part(function () {
      const c = paint(pic || color == null ? 0xffffff : color);      // (a picture has its own light)
      const sc = bk.tex ? (o.uv || TEX_SCALE[key] || 2) : 1;
      let mask = o.faces == null ? 63 & ~hidden(y, hh) & ~(o.back || 0) : o.faces;      // (o.back: what stands against a wall)
      if (LIGHT && o.faces == null && Math.min(w, h, d) < 0.0055) { const t = w < 0.0055 ? 3 : h < 0.0055 ? 12 : 48; if ((t === 3 || w > 0.03) && (t === 12 || h > 0.03) && (t === 48 || d > 0.03)) mask &= t; }      // (a card by its two faces: nobody sees half a centimetre of edge)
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
        // (light and shade are laid at the corners: a wall or a counter is cut into cells for them to lie on)
        const thin = Math.min(uh, vh) < (o.one && LIGHT ? 9 : THIN), us = thin ? CUT1 : cuts(uh, false), vs = thin ? CUT1 : LIGHT && !ny && vh > 0.7 && cyp - vh > fy + 0.5 ? cuts(vh, true).filter(function (v, i) { return i !== 1; }) : cuts(vh, !ny && vh > 0.7), nu = us.length;      // (a board's edge, a casing: not; the shadow at a wall's foot is the floor's, a wall that stands on its dado has none)
        for (let b2 = 0; b2 < vs.length; b2++) for (let a = 0; a < nu; a++) {
          const su = us[a], sv = vs[b2];
          const px = cxp + ux * su * uh + vx * sv * vh;
          const py = cyp + ua[1] * su * uh + va[1] * sv * vh;
          const pz = czp + uz * su * uh + vz * sv * vh;
          bk.pos.push(px, py, pz);
          bk.nor.push(nx, ny, nz);
          bk.col.push(c[0], c[1], c[2]);
          if (pic) bk.uv.push(su < 0 ? pic[0] : pic[2], sv < 0 ? pic[1] : pic[3]);
          else if (bk.tex) {
            // world-scaled UVs: the texture keeps its real size on any box
            const wu = (px + ox) * ux + py * ua[1] + (pz + oz) * uz;
            const wv = (px + ox) * vx + py * va[1] + (pz + oz) * vz;
            bk.uv.push(wu / sc, wv / sc);
          }
        }
        for (let b2 = 0; b2 + 1 < vs.length; b2++) for (let a = 0; a + 1 < nu; a++) {
          const q = base + b2 * nu + a;
          bk.idx.push(q, q + 1, q + nu + 1, q, q + nu + 1, q + nu);
        }
      }
      }, boxTris(o.faces == null ? 63 & ~hidden(y, hh) : o.faces, w, h, d), w, h, d);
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
      if (!o.glow && !o.glass) shade(x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2, 0.8);
      const n = sidesOf((o.shape === "hcyl" ? Math.max(h, d) : Math.max(w, d) * Math.max(1, o.taper || 1)) / 2, Math.max(4, o.seg | 0 || 12)), f = o.faces == null ? 63 & ~hidden(y, h / 2) : o.faces, caps = o.shape === "hcyl" ? f & 3 : f & 12;
      const fn = function () { primNow(bk, x, y, z, w, h, d, color, o, fn.n, f); }, per = 2 + bits(caps);
      part(fn, o.shape === "oct" ? 8 : n * per, w, h, d); fn.n = n; fn.per = o.shape === "oct" ? 0 : per; if (o.glow) fn.s = 9;
      return true;
    }
    function primNow(bk, x, y, z, w, h, d, color, o, n, faces) {
      const yaw = o.yaw || 0, cy = Math.cos(yaw), sy = Math.sin(yaw), key = bk.key;
      const c = paint(color == null ? 0xffffff : color);
      const sc = bk.tex ? (o.uv || TEX_SCALE[key] || 2) : 1;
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
      part(function () {
      const c = paint(color == null ? 0xffffff : color);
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
      }, o.noEnds ? 8 : 12, L, sv, sl);
      return true;
    }
    /* A BODY DRAWN THROUGH ITS SECTIONS (building-local): rings [{ c, a, b }], centre and two half-axes [x, y, z], skinned end to
       end with a rounded surface. A fish, a ball, a loaf: what no box and no turned leg is. */
    function loft(rings, seg, color, o) {
      if (LIGHT && rings.length > 3) rings = rings.filter(function (q, i) { return i === rings.length - 1 || i % 2 === 0; });
      o = o || {}; const bk = bucket(o.glow ? "glow" : o.glass ? "glass" : (o.mat || "flat")), wide = rings.reduce(function (m, q) { return Math.max(m, Math.hypot(q.a[0], q.a[1], q.a[2]), Math.hypot(q.b[0], q.b[1], q.b[2])); }, 0), n = sidesOf(wide, Math.max(4, seg || 8));
      part(function () {
        const c = paint(color), sc = bk.tex ? (o.uv || TEX_SCALE[bk.key] || 2) : 1, base = bk.pos.length / 3, m = rings.length;
        const len = function (p) { return Math.hypot(p[0], p[1], p[2]) || 1e-5; };
        for (let k = 0; k < m; k++) {
          const R = rings[k], p = rings[Math.max(0, k - 1)], q = rings[Math.min(m - 1, k + 1)], ax = [q.c[0] - p.c[0], q.c[1] - p.c[1], q.c[2] - p.c[2]], al = len(ax);
          const la = len(R.a), lb = len(R.b), ga = (len(q.a) - len(p.a)) / al, gb = (len(q.b) - len(p.b)) / al;      // (how the section swells: the surface leans the other way)
          for (let i = 0; i <= n; i++) {
            const t = i / n * 2 * Math.PI, ca = Math.cos(t), sa = Math.sin(t), g = ga * ca * ca + gb * sa * sa, N = [0, 0, 0];
            for (let j = 0; j < 3; j++) N[j] = R.a[j] / la * ca * lb + R.b[j] / lb * sa * la;
            const nl = len(N); for (let j = 0; j < 3; j++) N[j] = N[j] / nl - ax[j] / al * g;
            const l2 = len(N);
            bk.pos.push(R.c[0] + R.a[0] * ca + R.b[0] * sa, R.c[1] + R.a[1] * ca + R.b[1] * sa, R.c[2] + R.a[2] * ca + R.b[2] * sa);
            bk.nor.push(N[0] / l2, N[1] / l2, N[2] / l2); bk.col.push(c[0], c[1], c[2]);
            if (bk.tex) bk.uv.push(k * al / 2 / sc, (la + lb) / 2 * t / sc);
          }
        }
        // (which way the skin winds: by the middle section's own hand)
        const R0 = rings[0], R1 = rings[m - 1], M = rings[m >> 1];
        const w = (M.a[1] * M.b[2] - M.a[2] * M.b[1]) * (R1.c[0] - R0.c[0]) + (M.a[2] * M.b[0] - M.a[0] * M.b[2]) * (R1.c[1] - R0.c[1]) + (M.a[0] * M.b[1] - M.a[1] * M.b[0]) * (R1.c[2] - R0.c[2]) >= 0;
        for (let k = 0; k + 1 < m; k++) for (let i = 0; i < n; i++) {
          const a = base + k * (n + 1) + i, b2 = a + 1, e = a + n + 1, f = e + 1;
          if (w) bk.idx.push(a, b2, f, a, f, e); else bk.idx.push(a, f, b2, a, e, f);
        }
      }, 2 * n * (rings.length - 1), wide * 2, wide * 2, Math.hypot(rings[rings.length - 1].c[0] - rings[0].c[0], rings[rings.length - 1].c[1] - rings[0].c[1], rings[rings.length - 1].c[2] - rings[0].c[2]));
      return true;
    }
    // A HANGING SHEET: pts [[x, z], ...] its line on the floor plan, y0 to y1, seen from both sides (a curtain in its folds, a flag)
    function drape(pts, y0, y1, color, o) {
      const bk = bucket((o && o.mat) || "flat");
      later.push(function () {
        const c = paint(color), sc = bk.tex ? TEX_SCALE[bk.key] || 2 : 1;
        for (const s of [1, -1]) {
          const base = bk.pos.length / 3; let run = 0;
          for (let i = 0; i < pts.length; i++) {
            const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
            if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
            for (const y of [y0, y1]) { bk.pos.push(pts[i][0] + s * dz / l * 0.002, y, pts[i][1] - s * dx / l * 0.002); bk.nor.push(s * dz / l, 0, -s * dx / l); bk.col.push(c[0], c[1], c[2]); if (bk.tex) bk.uv.push(run / sc, y / sc); }
          }
          for (let i = 0; i + 1 < pts.length; i++) { const a = base + i * 2; if (s > 0) bk.idx.push(a, a + 3, a + 1, a, a + 2, a + 3); else bk.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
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
    // the carpet's picture is a mid grey already: a deep tint on top of it came out black. Its own hue, no darker than this
    function pile(t) {
      const r = t >> 16 & 255, g = t >> 8 & 255, b = t & 255, k = 176 / Math.max(r, g, b, 1);
      return k <= 1 ? t : Math.round(r * k) << 16 | Math.round(g * k) << 8 | Math.round(b * k);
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
      const cl = (o.cell || 1) * (LIGHT ? 1.8 : 1); part(function () { planeNow(bk, x0, z0, x1, z1, y, matKey, tint, o); }, 2 * Math.ceil((x1 - x0) / cl) * Math.ceil((z1 - z0) / cl), 9, 9, 0);
    }
    function planeNow(bk, x0, z0, x1, z1, y, matKey, tint, o) {
      const c = paint(tint == null ? 0xffffff : matKey === "carpet" ? pile(tint) : tint);
      const cell = (o.cell || 1.0) * (LIGHT ? 1.8 : 1);
      // (a millimetre over its edge: two pieces of one floor have their corners in different places, and where they only touched, the dark behind them showed through in a dotted line)
      x0 -= 0.001; x1 += 0.001; z0 -= 0.001; z1 += 0.001;
      const nxc = Math.max(1, Math.ceil((x1 - x0) / cell)), nzc = Math.max(1, Math.ceil((z1 - z0) / cell));
      const dx = (x1 - x0) / nxc, dz = (z1 - z0) / nzc;
      const down = !!o.down, sc = TEX_SCALE[matKey] || 2;
      const base = bk.pos.length / 3, nv = nzc + 1;
      for (let i = 0; i <= nxc; i++) for (let j = 0; j <= nzc; j++) {
        const px = x0 + i * dx, pz = z0 + j * dz;
        bk.pos.push(px, y, pz);
        bk.nor.push(0, down ? -1 : 1, 0);
        bk.col.push(c[0], c[1], c[2]);
        if (bk.tex) bk.uv.push((px + ox) / sc, -(pz + oz) / sc);
      }
      for (let i = 0; i < nxc; i++) for (let j = 0; j < nzc; j++) {
        const a = base + i * nv + j, b2 = a + 1, c2 = a + nv, d2 = c2 + 1;       // a (x,z) b (x,z+) c (x+,z) d (x+,z+)
        if (down) bk.idx.push(b2, a, c2, b2, c2, d2); else bk.idx.push(a, b2, d2, a, d2, c2);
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
      if (wh > 2) runs.push({ axis: axis, at: at, t: t, lo: lo, hi: hi, gaps: gaps, top: y0 + wh });
      const mat = o.mat || "plaster", tint = o.tint == null ? 0xe9e4da : o.tint;
      const seg = function seg(a, c2, ya, yb) {
        if (c2 - a < 0.02 || yb - ya < 0.02) return;
        // a partition that runs into the lift chase or the stair core ends at its wall, at a landing short of it, instead of being
        // dropped whole by box()'s core guard; one that passes beside the core stands whole, and the slot between them is closed
        for (const L of [SHAFTS, MOUTHS]) for (let i = 0; i < L.length; i++) {
          const R = L[i], k = L === SHAFTS ? 0.1 : 0;
          const c0 = (axis === "x" ? R.z0 : R.x0) + k, c1 = (axis === "x" ? R.z1 : R.x1) - k;
          const r0 = (axis === "x" ? R.x0 : R.z0) + k, r1 = (axis === "x" ? R.x1 : R.z1) - k;
          const s0 = at - t / 2, s1 = at + t / 2;
          if (c2 <= r0 || a >= r1) continue;
          if (s1 <= c0 || s0 >= c1) {
            const off = s1 <= c0 ? c0 - s1 : s0 - c1, m = s1 <= c0 ? (c0 + s1) / 2 : (c1 + s0) / 2; if (!k || off > 0.15 || off < 0.004) continue;
            for (const e of [r0 - a > 0.02 ? r0 + 0.07 : null, c2 - r1 > 0.02 ? r1 - 0.07 : null]) if (e != null) { if (axis === "x") box(e, (ya + yb) / 2, m, 0.04, yb - ya, off + 0.004, tint, { mat: mat, free: true }); else box(m, (ya + yb) / 2, e, off + 0.004, yb - ya, 0.04, tint, { mat: mat, free: true }); }
            continue;
          }
          seg(a, Math.min(c2, r0), ya, yb);
          seg(Math.max(a, r1), c2, ya, yb);
          return;
        }
        const mid = (a + c2) / 2, cy = (ya + yb) / 2;
        if (axis === "x") box(mid, cy, at, c2 - a, yb - ya, t, tint, { mat: mat, solid: ya < y0 + 1.8, free: true });
        else box(at, cy, mid, t, yb - ya, c2 - a, tint, { mat: mat, solid: ya < y0 + 1.8, free: true });
      };
      for (let i = 0; i < gaps.length; i++) {
        const g = gaps[i], g0 = Math.max(lo, g.c - g.w / 2), g1 = Math.min(hi, g.c + g.w / 2);
        seg(cur, g0, y0, y0 + wh);
        seg(g0, g1, y0 + (g.h || 2.1), y0 + wh);       // lintel / wall over the door
        // a painted door casing, because a hole in plaster reads as damage
        if (!o.noCasing && g1 - g0 > 0.5) {
          const ch = g.h || 2.1, cc = o.casing != null ? o.casing : B.leafCol != null ? B.leafCol : 0xf2efe8;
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
          const lc = g.leaf.color != null ? g.leaf.color : B.leafCol != null ? B.leafCol : 0xf1eee7, kc = 0xb9b4aa, pl = lc === 0xf1eee7 ? 0xe4e0d7 : ((lc >> 16 & 255) * 0.82 << 16) | ((lc >> 8 & 255) * 0.82 << 8) | ((lc & 255) * 0.82 | 0);
          if (axis === "x") {
            box(hs, y0 + 0.01 + ch / 2, pc, 0.04, ch, lw, lc);
            for (const e of [-1, 1]) box(hs + e * 0.022, y0 + 0.01 + ch * 0.36, pc, 0.004, ch * 0.5, lw - 0.16, pl);   // lower panel
            for (const e of [-1, 1]) box(hs + e * 0.03, y0 + 1.0, at + sd * (t / 2 + lw - 0.07), 0.02, 0.03, 0.12, kc);  // lever
          } else {
            box(pc, y0 + 0.01 + ch / 2, hs, lw, ch, 0.04, lc);
            for (const e of [-1, 1]) box(pc, y0 + 0.01 + ch * 0.36, hs + e * 0.022, lw - 0.16, ch * 0.5, 0.004, pl);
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
    const runs = [];           // the partitions drawn on this floor: { axis, at, t, lo, hi, gaps, top }
    /* A MOULDING ALONG A WALL: its section drawn once down the whole run, and its two ends. sec: [out, y, out, y, ...] from its foot
       round to its head, `out` off the wall's face. (It was two or three boxes one on the other, each with every side it has.) */
    function moulding(axis, at, a, c, side, sec, tint, free, ends) {
      const X = axis === "x", n = sec.length / 2; let far = 0, y0m = 1e9, y1m = -1e9; for (let i = 0; i < n; i++) { far = Math.max(far, sec[i * 2]); y0m = Math.min(y0m, sec[i * 2 + 1]); y1m = Math.max(y1m, sec[i * 2 + 1]); }
      const w0 = Math.min(at, at + side * far), w1 = Math.max(at, at + side * far), R = X ? [a, c, w0, w1] : [w0, w1, a, c];
      if (!free && (SHAFTS.length && hits(SHAFTS, R[0], R[1], R[2], R[3]) || MOUTHS.length && hits(MOUTHS, R[0], R[1], R[2], R[3]))) return;
      shade(R[0], R[1], y0m, y1m, R[2], R[3], 1);
      const bk = bucket("flat");
      part(function () {
        const col = paint(tint), P = bk.pos, I = bk.idx, flip = (side > 0) === X;      // (which way round a face is wound, seen from the room)
        const put = function (u, out, y, nu, no, ny) { const q = at + side * out; if (X) { P.push(u, y, q); bk.nor.push(nu, ny, side * no); } else { P.push(q, y, u); bk.nor.push(side * no, ny, nu); } bk.col.push(col[0], col[1], col[2]); };
        const tri = function (i, j, k) { if (flip) I.push(i, j, k); else I.push(i, k, j); };
        for (let i = 0; i + 1 < n; i++) {
          const o0 = sec[i * 2], v0 = sec[i * 2 + 1], o1 = sec[i * 2 + 2], v1 = sec[i * 2 + 3], l = Math.hypot(o1 - o0, v1 - v0) || 1, no = (v1 - v0) / l, ny = (o0 - o1) / l, q = P.length / 3;
          if (ny < -0.9 && v0 < fy + 1.1) continue;                          // (its underside, lower than any eye)
          put(a, o0, v0, 0, no, ny); put(c, o0, v0, 0, no, ny); put(c, o1, v1, 0, no, ny); put(a, o1, v1, 0, no, ny);
          tri(q, q + 1, q + 2); tri(q, q + 2, q + 3);
        }
        for (const e of [0, 1]) {
          if (!(ends & (e ? 2 : 1))) continue;
          const u = e ? c : a, q = P.length / 3; put(u, 0, y0m, e ? 1 : -1, 0, 0); put(u, 0, y1m, e ? 1 : -1, 0, 0); let m = 0;
          for (let i = 0; i < n; i++) if (sec[i * 2] > 0) { put(u, sec[i * 2], sec[i * 2 + 1], e ? 1 : -1, 0, 0); m++; }
          for (let i = 0; i < m; i++) { const j = q + 2 + i, k = i + 1 < m ? j + 1 : q + 1; if (e) tri(q, k, j); else tri(q, j, k); }
        }
      }, (n - 1) * 2 + bits(ends) * n, c - a, y1m - y0m, far);
    }
    /* A FINISH ON A WALL FACE, with whatever is cut through it left open. axis/at/side as skin(); holes: [[a0, a1, y0, y1]] along
       the wall, building-local heights. o: { mat, tint, dado: { h, mat, tint, cap, uv }, skirt, skirtH, crown, casing, rail }.
       The dado is the lower wall (boards, tile, a darker paint) under its rail; crown is the moulding under the ceiling. */
    function finishFace(axis, at, from, to, side, holes, o) {
      const lo = Math.min(from, to), hi = Math.max(from, to), X = axis === "x", D = o.dado || null;
      if (hi - lo < 0.04) return;
      const face = X ? (side > 0 ? 16 : 32) : (side > 0 ? 1 : 2), off = at + side * 0.012, top = Math.min(ceil, o.top || ceil);
      const yD = D ? fy + D.h : fy;
      const H = (holes || []).filter(function (h) { return h[1] > lo + 0.01 && h[0] < hi - 0.01; });
      const us = [lo, hi];
      for (const h of H) for (const u of [h[0], h[1]]) if (u > lo + 0.01 && u < hi - 0.01) us.push(u);
      us.sort(function (a, b2) { return a - b2; });
      const lay = function (a, c, ya, yb, mat, tint, uv) {
        if (c - a < 0.012 || yb - ya < 0.012) return;
        const oo = { mat: mat === "flat" ? null : mat || "plaster", faces: face, uv: uv, free: o.free };
        if (X) box((a + c) / 2, (ya + yb) / 2, off, c - a, yb - ya, 0.01, tint, oo); else box(off, (ya + yb) / 2, (a + c) / 2, 0.01, yb - ya, c - a, tint, oo);
      };
      // (ends: 1 its start, 2 its end. None in the corner of a room, where the next wall's begins (o.corner), nor a skirting's at a door's casing, which is the thicker)
      const bar = function (a, c, sec, tint, cased) { if (c - a >= 0.02) moulding(axis, at, a, c, side, sec, tint, o.free, (a > lo + 0.001 ? cased ? 0 : 1 : o.corner ? 0 : 1) | (c < hi - 0.001 ? cased ? 0 : 2 : o.corner ? 0 : 2)); };
      let sk = null, rl = null;                                              // running skirting / rail, broken at the doors and windows
      const flush = function (r, fn) { if (r) fn(r[0], r[1]); return null; };
      const skH = o.skirtH || 0.11, skirt = function (a, c) { if (o.skirt != null) bar(a, c, LIGHT ? [0.026, fy, 0.026, fy + skH, 0, fy + skH + 0.014] : [0.026, fy, 0.026, fy + skH, 0.018, fy + skH, 0.018, fy + skH + 0.014, 0, fy + skH + 0.014], o.skirt, o.casing != null); };
      const rail = function (a, c) { if (D && D.cap != null) bar(a, c, LIGHT ? [0.034, yD - 0.02, 0.044, yD + 0.06, 0, yD + 0.06] : [0, yD - 0.02, 0.034, yD - 0.02, 0.034, yD + 0.045, 0.044, yD + 0.045, 0.044, yD + 0.06, 0, yD + 0.06], D.cap); };
      for (let i = 0; i + 1 < us.length; i++) {
        const a = us[i], c = us[i + 1], m = (a + c) / 2;
        const inn = H.filter(function (h) { return h[0] < m && h[1] > m; }).sort(function (p, q) { return p[2] - q[2]; });
        const solidRun = function (ya, yb) {                                 // one stretch of standing wall, dado and field
          if (D && ya < yD) lay(a, c, ya, Math.min(yb, yD), D.mat, D.tint, D.uv);
          if (yb > yD) lay(a, c, Math.max(ya, yD), yb, o.mat, o.tint, o.uv);
        };
        let y = fy;
        for (const h of inn) { if (h[2] > y) solidRun(y, Math.min(h[2], top)); y = Math.max(y, h[3]); if (y >= top) break; }
        if (y < top) solidRun(y, top);
        const foot = !inn.some(function (h) { return h[2] < fy + skH; }), atRail = !inn.some(function (h) { return h[2] < yD + 0.06 && h[3] > yD - 0.02; });
        if (foot) { if (sk && Math.abs(sk[1] - a) < 0.02) sk[1] = c; else { flush(sk, skirt); sk = [a, c]; } } else sk = flush(sk, skirt);
        if (atRail) { if (rl && Math.abs(rl[1] - a) < 0.02) rl[1] = c; else { flush(rl, rail); rl = [a, c]; } } else rl = flush(rl, rail);
      }
      flush(sk, skirt); flush(rl, rail);
      if (o.crown != null) {
        const ch = o.crownH || 0.09, y1 = top - ch, y2 = top - ch * 0.5, y3 = top - ch * 0.18;
        bar(lo, hi, LIGHT ? [0, y1, 0.03, y1, 0.03, y2, 0.085, y3, 0.085, top] : [0, y1, 0.03, y1, 0.03, y2, 0.06, y2, 0.06, y3, 0.085, y3, 0.085, top], o.crown);
      }
      // each opening cased: a 7 cm architrave (o.casingW wide, o.casingD deep) on the face, the reveal painted behind it, and a sill board under a window
      if (o.casing != null) for (const h of H) {
        const a = Math.max(lo, h[0]), c = Math.min(hi, h[1]), y1 = Math.min(h[3], top - 0.02), low = h[2] < fy + 0.12, ya = low ? fy : h[2], w2 = o.casingW || 0.07, d2 = o.casingD || 0.03, lid = y1 + w2 < fy + 2 ? 4 : 0;
        if (c - a < 0.3 || y1 - ya < 0.3 || h.bare) continue;
        // (each board by the sides that show: u the way along the wall, 1 towards its end, 2 towards its start; 4 up, 8 down, 16 into the room)
        const flat = function (u0, u1, v0, v1, z0, z1, see) {                // z0..z1 off the wall face into the room (negative: into the reveal)
          const mz = at + side * (z0 + z1) / 2, dz = Math.abs(z1 - z0), out = see & 16 ? face : 0, sees = { free: o.free, faces: X ? see & 15 | out : see & 12 | (see & 1 ? 16 : 0) | (see & 2 ? 32 : 0) | out };      // (never its back: in a window that lies a hair behind the pane, and drew a line down it from the street)
          if (X) box((u0 + u1) / 2, (v0 + v1) / 2, mz, u1 - u0, v1 - v0, dz, o.casing, sees); else box(mz, (v0 + v1) / 2, (u0 + u1) / 2, dz, v1 - v0, u1 - u0, o.casing, sees);
        };
        // (the post with the edge of the board that lines the opening; that board by its one face)
        if (h[0] > lo - 0.01) { flat(a - w2, a + 0.012, ya, y1 + w2, 0, d2, 18 | lid); flat(a, a + 0.012, ya, y1, -0.09, d2, 1); }
        if (h[1] < hi + 0.01) { flat(c - 0.012, c + w2, ya, y1 + w2, 0, d2, 17 | lid); flat(c - 0.012, c, ya, y1, -0.09, d2, 2); }
        flat(a + 0.012, c - 0.012, y1 - 0.012, y1 + w2, 0, d2, 16 | lid); flat(a, c, y1 - 0.012, y1, -0.09, d2, 8);
        if (!low) { flat(a - w2 - 0.02, c + w2 + 0.02, ya - 0.03, ya, -0.09, 0.065, 31); flat(a - w2, c + w2, ya - 0.09, ya - 0.03, 0, 0.022, 27); }
      }
    }
    /* THE SHELL'S OWN WALLS, FROM INSIDE. A shell is one colour through its thickness, so every room in it had walls the colour of its
       street front: brick-brown plaster in a chowder house and a pharmacy alike. This lines the four of them (or o.sides, "0123":
       -z +z -x +x) round the openings the shell was cut with (b.holes, city/buildings.js), stopping at the stair and lift. */
    function lining(o) {
      o = o || {};
      const wt = b.wt != null ? b.wt : 0.4, hx = b.w / 2 - wt, hz = b.d / 2 - wt, HO = b.holes;
      if (!HO) return false;
      const ya = y0 - 0.5, yb = ceil + 0.4, core = coreFaces(), W = Object.assign({}, o, { free: true, corner: true });      // (every run below is cut clear of the shafts)
      for (let f = 0; f < 4; f++) {
        if (o.sides && o.sides.indexOf(String(f)) < 0) continue;
        const X = f < 2, at = f === 0 ? -hz : f === 1 ? hz : f === 2 ? -hx : hx, side = f === 0 || f === 2 ? 1 : -1, L = X ? hx : hz;
        const holes = [];
        for (const h of HO) if (h.s === f && h.y1 > fy + 0.05 && h.y0 < ceil - 0.05 && h.y1 > ya && h.y0 < yb) { const q = [h.a0, h.a1, h.y0, h.y1]; q.bare = !!h.bare; holes.push(q); }
        // cut at the cores; at the stair's, where its wall stands
        let segs = [[-L, L]];
        for (const R of (core ? SHAFTS.filter(function (q) { return q !== core.shaft; }).concat(core.rect) : SHAFTS).concat(o.skip || [])) {
          const c0 = X ? R.z0 : R.x0, c1 = X ? R.z1 : R.x1, r0 = X ? R.x0 : R.z0, r1 = X ? R.x1 : R.z1;
          if (at < c0 - 0.03 || at > c1 + 0.03) continue;
          const nx = []; for (const g of segs) { if (g[1] <= r0 || g[0] >= r1) nx.push(g); else { if (r0 - g[0] > 0.05) nx.push([g[0], r0]); if (g[1] - r1 > 0.05) nx.push([r1, g[1]]); } } segs = nx;
        }
        for (const g of segs) finishFace(X ? "x" : "z", at, g[0], g[1], side, holes, W);
      }
      if (!o.sides) lining.core(o);
      return true;
    }
    /* THE STAIR CORE IN THE ROOM: city/elevators.js stands two walls of it there, the long one and the one with the doorway. They
       take the room's finish like any other wall of it. (They were one flat dark steel in every shop with a floor over it: a
       cut-out with a door in it.) { rect: where its walls end, shaft: its entry in SHAFTS, faces: [axis, at, from, to, side, hole] } */
    function coreFaces() {
      const P = b.stairPlan, S = CBZ.STAIR_CORE, n = Array.isArray(b.floorTops) ? b.floorTops.length - 1 : b.storeys | 0;
      if (!P || !P.pt || !S || n < 2 || b._stairCoreFailed || floor.k >= n) return null;
      const i = (b.shaftRects || []).indexOf(P.rect); if (i < 0) return null;
      const s = P.side, e = S.t + 0.017, p = P.pt(P.D0 - S.t, P.L0 - s * e), q = P.pt(P.D0 - S.t, P.L1), u = P.pt(P.D0 - e, P.L0 - s * S.t), v = P.pt(P.D1, P.L0 - s * S.t), h = P.pt(P.D0, P.latMid), A = P.along, c = A ? h.z : h.x;
      return { rect: P.rect2(P.D0 - S.t, P.D1, P.L0 - s * S.t, P.L1), shaft: SHAFTS.find(function (R) { return Math.abs(R.x0 + 0.1 - P.rect.x0) < 1e-6 && Math.abs(R.x1 - 0.1 - P.rect.x1) < 1e-6 && Math.abs(R.z0 + 0.1 - P.rect.z0) < 1e-6 && Math.abs(R.z1 - 0.1 - P.rect.z1) < 1e-6; }),
        faces: [[A ? "z" : "x", A ? p.x : p.z, A ? p.z : p.x, A ? q.z : q.x, (A ? P.nx : P.nz) > 0 ? -1 : 1, [[c - S.doorHalf, c + S.doorHalf, y0 - 1, y0 + S.doorH]]], [A ? "x" : "z", A ? u.z : u.x, A ? u.x : u.z, A ? v.x : v.z, s * (A ? P.tz : P.tx) > 0 ? -1 : 1, []]] };
    }
    // o.only: no more of them than faces that room;  o.skip: nothing that faces those
    lining.core = function (o) {
      const C = coreFaces(); if (!C) return;
      const W = Object.assign({}, o, { free: true, casing: o.casing != null ? o.casing : o.skirt != null ? o.skirt : 0xe9e5dc });
      for (const f of C.faces) {
        const X = f[0] === "x", c = f[1] + f[4] * 0.2, on = function (R) { return X ? c > R.z0 && c < R.z1 : c > R.x0 && c < R.x1; }, a = function (R) { return X ? R.x0 : R.z0; }, d = function (R) { return X ? R.x1 : R.z1; };
        let segs = [[Math.min(f[2], f[3]), Math.max(f[2], f[3])]];
        if (o.only) { if (!on(o.only)) continue; segs = [[Math.max(segs[0][0], a(o.only) - 0.12), Math.min(segs[0][1], d(o.only) + 0.12)]]; }
        for (const R of o.skip || []) { if (!on(R)) continue; const nx = []; for (const g of segs) { if (g[1] <= a(R) || g[0] >= d(R)) nx.push(g); else { if (a(R) - g[0] > 0.05) nx.push([g[0], a(R)]); if (g[1] - d(R) > 0.05) nx.push([d(R), g[1]]); } } segs = nx; }
        // (a partition beside the core hides the wall behind it; one that passes its corner is where the next wall of it ends)
        for (const r of runs) {
          const lo = r.at - r.t / 2, hi = r.at + r.t / 2;
          if (r.axis === f[0]) { const off = f[4] > 0 ? lo - f[1] : f[1] - hi; if (off < -0.02 || off > 0.15) continue; const nx = []; for (const g of segs) { if (g[1] <= r.lo || g[0] >= r.hi) nx.push(g); else { if (r.lo - g[0] > 0.05) nx.push([g[0], r.lo]); if (g[1] - r.hi > 0.05) nx.push([r.hi, g[1]]); } } segs = nx; }
          else if (f[1] > r.lo && f[1] < r.hi) for (const g of segs) { if (Math.abs(g[0] - Math.min(f[2], f[3])) < 0.02 && g[0] - hi > 0 && g[0] - hi < 0.15) g[0] = hi; if (Math.abs(g[1] - Math.max(f[2], f[3])) < 0.02 && lo - g[1] > 0 && lo - g[1] < 0.15) g[1] = lo; }
        }
        for (const g of segs) if (g[1] - g[0] > 0.05) finishFace(f[0], f[1], g[0], g[1], f[4], f[5], W);
      }
    };
    // the same finish on a partition's face: r = one of B.runs, side +1/-1 (a skin's thickness past an end where the partition ends: round a corner it meets the other face's. Where another goes on in its line, or it takes another finish, edge to edge)
    lining.run = function (r, side, from, to, o) {
      const X = r.axis === "x", past = function (v, s) { return Math.abs(v - (s < 0 ? r.lo : r.hi)) < 0.002 && !runs.some(function (q) { return q !== r && q.axis === r.axis && Math.abs(q.at - r.at) < 0.002 && Math.abs(q.t - r.t) < 0.002 && Math.abs((s < 0 ? q.hi : q.lo) - v) < 0.002; }) ? v + s * 0.017 : v; };
      let segs = [[past(Math.min(from, to), -1), past(Math.max(from, to), 1)]];
      for (const R of SHAFTS.concat(MOUTHS)) {                               // where wall() stopped the partition at the core, its finish stops
        const k = SHAFTS.indexOf(R) < 0 ? 0 : 0.1, c0 = (X ? R.z0 : R.x0) + k, c1 = (X ? R.z1 : R.x1) - k, r0 = (X ? R.x0 : R.z0) + k, r1 = (X ? R.x1 : R.z1) - k; if (r.at + r.t / 2 <= c0 || r.at - r.t / 2 >= c1) continue;
        const nx = []; for (const g of segs) { if (g[1] <= r0 || g[0] >= r1) nx.push(g); else { if (r0 - g[0] > 0.05) nx.push([g[0], r0]); if (g[1] - r1 > 0.05) nx.push([r1, g[1]]); } } segs = nx;
      }
      for (const g of segs) finishFace(r.axis, r.at + side * r.t / 2, g[0], g[1], side, r.gaps.map(function (g) { const q = [g.c - g.w / 2, g.c + g.w / 2, y0 - 1, y0 + (g.h || 2.1)]; q.bare = !(o.cased || r.cased); return q; }), Object.assign({}, o, { top: Math.min(r.top, ceil), free: true }));      // (cut clear of the cores above)
      // (r.ends, 1 its start, 2 its end: one that stands free in the room, finished once, with the face of side 1)
      if (r.ends && side > 0) for (const g of segs) for (const e of [0, 1]) if (r.ends & (1 << e) && Math.abs(g[e] - (e ? r.hi : r.lo)) < 0.02) finishFace(X ? "z" : "x", e ? r.hi : r.lo, r.at - r.t / 2 - 0.017, r.at + r.t / 2 + 0.017, e ? 1 : -1, [], Object.assign({}, o, { top: Math.min(r.top, ceil), free: true }));
    };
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
        const L = o.len || 1.2, ax = o.axis === "z", u = ceil - (o.drop || 0);
        box(x, u - 0.048, z, ax ? 0.12 : L, 0.07, ax ? L : 0.12, 0xdadcdb);
        box(x, u - 0.088, z, ax ? 0.07 : L - 0.06, 0.016, ax ? L - 0.06 : 0.07, 0xfdfcf6, { glow: true });
        box(x, u - 0.022, z, ax ? 0.14 : L + 0.02, 0.018, ax ? L + 0.02 : 0.14, 0xc9cbca);
      } else if (kind === "fluoro") {                  // a shop's two-tube reflector on chains
        const L = o.len || 1.3, ax = o.axis === "z", u = ceil - (o.drop || 0.1) - 0.02, W = function (a, c, yy, w, h, d, col, q) { box(x + (ax ? c : a), yy, z + (ax ? a : c), ax ? d : w, h, ax ? w : d, col, q); };
        for (const e of [-1, 1]) if (ceil - u > 0.06) W(e * L * 0.36, 0, (ceil + u) / 2, 0.008, ceil - u, 0.008, 0x8d9296);
        W(0, 0, u - 0.03, L, 0.06, 0.09, 0xe4e5e2);
        for (const e of [-1, 1]) { W(0, e * 0.09, u - 0.045, L, 0.014, 0.1, 0xeeeeea); W(0, e * 0.045, u - 0.078, L - 0.08, 0.026, 0.026, 0xfcfdff, { glow: true }); W(e * (L / 2 - 0.02), 0, u - 0.076, 0.03, 0.04, 0.16, 0xd2d4d2); }
      } else if (kind === "track") {                   // a length of track with its heads turned to the walls
        const L = 1.7, ax = o.axis === "z", u = ceil - (o.drop || 0.02), dk = 0x26282b, W = function (a, c, yy, w, h, d, col, q) { box(x + (ax ? c : a), yy, z + (ax ? a : c), ax ? d : w, h, ax ? w : d, col, q); };
        if (o.drop > 0.05) for (const e of [-1, 1]) W(e * L * 0.4, 0, ceil - o.drop / 2, 0.01, o.drop, 0.01, dk);
        W(0, 0, u - 0.015, L, 0.03, 0.036, dk);
        for (let k = -1; k <= 1; k++) { const q = { shape: "cyl", seg: 10 }; W(k * 0.6, 0, u - 0.05, 0.02, 0.05, 0.02, dk); W(k * 0.6, 0.02, u - 0.13, 0.085, 0.13, 0.085, dk, q); W(k * 0.6, 0.02, u - 0.197, 0.068, 0.006, 0.068, 0xfffaf0, { glow: true, shape: "cyl", seg: 10, faces: 8 }); }
      } else if (kind === "globe") {                   // the schoolhouse globe: canopy, stem, brass fitter, opal glass
        const dy = o.drop || 0.45, m = o.shade == null ? 0x9a7a44 : o.shade, cy = { shape: "cyl", seg: 12 }, g = function (t, y0) { return { glow: true, shape: "cyl", seg: 12, taper: t, faces: y0 > 0.18 ? 11 : 3 }; };
        box(x, ceil - 0.02, z, 0.12, 0.03, 0.12, m, cy); box(x, ceil - dy / 2, z, 0.016, dy, 0.016, m, { shape: "cyl", seg: 6 }); box(x, ceil - dy - 0.025, z, 0.1, 0.05, 0.1, m, cy);
        for (const q of LIGHT ? [[0.05, 0.075, 0.14, 0.27, 0xffeec8], [0.125, 0.06, 0.27, 0.27, 0xfff4dc], [0.185, 0.097, 0.27, 0.1, 0xffeec4]] : [[0.05, 0.034, 0.14, 0.212, 0xffecc8], [0.084, 0.034, 0.212, 0.262, 0xfff0d2], [0.118, 0.05, 0.262, 0.286, 0xfff4dc], [0.168, 0.05, 0.286, 0.262, 0xfff2d6], [0.218, 0.034, 0.262, 0.205, 0xffeec8], [0.252, 0.03, 0.205, 0.11, 0xffe8ba]]) box(x, ceil - dy - q[0] - q[1] / 2, z, q[2], q[1], q[2], q[4], g(q[3] / q[2], q[0]));
      } else if (kind === "cone") {                    // an enamelled reflector on a stem, white inside
        const dy = o.drop || 0.5, sh = o.shade == null ? 0x2b2e33 : o.shade;
        box(x, ceil - 0.015, z, 0.11, 0.03, 0.11, sh, { shape: "cyl", seg: 12 }); box(x, ceil - dy / 2, z, 0.016, dy, 0.016, 0x1d1d1f, { shape: "cyl", seg: 6 });
        box(x, ceil - dy - 0.03, z, 0.075, 0.07, 0.075, sh, { shape: "cyl", seg: 12 });
        box(x, ceil - dy - 0.115, z, 0.1, 0.11, 0.1, sh, { shape: "cyl", seg: 16, taper: 3.6, faces: 7 });
        box(x, ceil - dy - 0.176, z, 0.372, 0.012, 0.372, sh, { shape: "cyl", seg: 16, faces: 7 });
        box(x, ceil - dy - 0.1795, z, 0.34, 0.004, 0.34, 0xf3ead6, { glow: true, shape: "cyl", seg: 16, faces: 8 });
        box(x, ceil - dy - 0.186, z, 0.075, 0.012, 0.075, 0xffffff, { glow: true, shape: "cyl", seg: 10 });
      } else if (kind === "lantern") {                 // paper on wire hoops
        const dy = o.drop || 0.4, sh = o.shade == null ? 0xc8402a : o.shade, R = [0.1, 0.16, 0.18, 0.18, 0.16, 0.1];
        box(x, ceil - dy / 2, z, 0.008, dy, 0.008, 0x1d1d1f); box(x, ceil - dy - 0.01, z, 0.12, 0.02, 0.12, 0x1d1a18, { shape: "cyl", seg: 12 });
        for (let k = 0; k + 1 < R.length; k++) box(x, ceil - dy - 0.045 - k * 0.055, z, 2 * R[k], 0.055, 2 * R[k], sh, { glow: true, shape: "cyl", seg: 12, taper: R[k + 1] / R[k], faces: 3 });
        box(x, ceil - dy - 0.305, z, 0.12, 0.02, 0.12, 0x1d1a18, { shape: "cyl", seg: 12 }); box(x, ceil - dy - 0.37, z, 0.03, 0.11, 0.03, 0xc8a03a);
      } else if (kind === "pendant") {                 // canopy, cord, a drum shade lit from inside
        const dy = o.drop || 0.7, sh = o.shade == null ? 0x2b2e33 : o.shade, c12 = { shape: "cyl", seg: 14 };
        box(x, ceil - 0.015, z, 0.11, 0.03, 0.11, 0xe6e4de, c12);                      // canopy
        box(x, ceil - dy / 2, z, 0.012, dy, 0.012, 0x1e1e1e);                          // cord
        box(x, ceil - dy - 0.03, z, 0.05, 0.06, 0.05, 0x3a3a3a, { shape: "cyl", seg: 8 });   // lamp holder
        box(x, ceil - dy - 0.09, z, 0.14, 0.07, 0.14, sh, { shape: "cyl", seg: 14, taper: 2.35, faces: 7 });   // shade crown
        box(x, ceil - dy - 0.16, z, 0.33, 0.07, 0.33, sh, { shape: "cyl", seg: 14, taper: 1.06, faces: 3 });   // shade drum
        box(x, ceil - dy - 0.193, z, 0.32, 0.004, 0.32, col, { glow: true, shape: "cyl", seg: 14, faces: 8 }); // the lit mouth
        box(x, ceil - dy - 0.2, z, 0.07, 0.014, 0.07, 0xfff4dc, { glow: true, shape: "cyl", seg: 8 });         // the bulb in it
      } else if (kind === "bulb") {                    // bare lamp on a flex: holder + pear bulb
        const dy = o.drop || 0.45, q = { glow: true, shape: "cyl", seg: 8 };
        box(x, ceil - dy / 2, z, 0.01, dy, 0.01, 0x151515);
        box(x, ceil - dy - 0.025, z, 0.035, 0.05, 0.035, 0x2a2a2a, { shape: "cyl", seg: 8 });
        box(x, ceil - dy - 0.065, z, 0.034, 0.03, 0.034, 0xfff0c0, { glow: true, shape: "cyl", seg: 8, taper: 1.8 });
        box(x, ceil - dy - 0.095, z, 0.061, 0.03, 0.061, 0xfff0c0, { glow: true, shape: "cyl", seg: 8, taper: 0.6 });
      } else if (kind === "can") {                     // recessed downlight: a trim ring and its lens
        box(x, ceil - 0.008, z, 0.19, 0.016, 0.19, 0xe6e6e2, { shape: "cyl", seg: 14, faces: 11 });
        box(x, ceil - 0.0175, z, 0.13, 0.002, 0.13, 0xfffaf0, { glow: true, shape: "cyl", seg: 12, faces: 8 });
      } else if (kind === "dome") {                    // flush ceiling dome: ring, stepped opal bowl
        box(x, ceil - 0.01, z, 0.36, 0.02, 0.36, 0xe4e2dc, { shape: "cyl", seg: 16 });
        box(x, ceil - 0.04, z, 0.31, 0.04, 0.31, 0xf6f2e8, { glow: true, shape: "cyl", seg: 16, taper: 0.92, faces: 11 });
        box(x, ceil - 0.073, z, 0.285, 0.026, 0.285, 0xfbf8f0, { glow: true, shape: "cyl", seg: 16, taper: 0.55, faces: 11 });
        box(x, ceil - 0.09, z, 0.03, 0.01, 0.03, 0xb9b6ae, { shape: "cyl", seg: 6 });   // finial
      }
    }
    // A LIGHT: a fixture you can see + a baked light source. kind:
    //   "panel" 600×600 office troffer · "strip" batten · "pendant" drop shade
    //   "bulb" bare bulb on a cord (hideouts) · "dome" flush ceiling dome
    //   "fluoro" two tubes on chains · "track" · "globe" opal glass on a stem
    //   "cone" enamel reflector · "lantern" paper · "can" recessed
    //   "none" source only (a lamp drew its own shade)
    function light(x, z, o) {
      o = o || {};
      const kind = o.kind || "dome", col = o.color == null ? 0xfff1d6 : o.color;
      const ly = o.y != null ? o.y : ceil - 0.05;
      fixture(x, z, kind, o, col);
      const hung = kind === "pendant" ? (o.drop || 0.7) + 0.2 : kind === "cone" || kind === "globe" || kind === "lantern" ? (o.drop || 0.5) + 0.25 : 0;
      const src = { x: x, y: hung ? ceil - hung : ly - 0.1 - (o.drop && (kind === "fluoro" || kind === "track" || kind === "strip") ? o.drop : 0), z: z,
                    r: o.r || 5.5, i: o.i == null ? 0.75 : o.i, rect: o.rect || null,
                    c: hexRGB(col), face: FACE[kind] || FACE.dome };
      if (o.axis === "z" && src.face[0] !== src.face[1]) src.face = [src.face[1], src.face[0], src.face[2]];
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
      const lit = o && o.emissive != null && (o.ei == null || o.ei >= 0.34), FK = CBZ.forms, q0 = o && o.furnShape, plain = LIGHT && SEEN && q0 && (q0.round > 0 && q0.round < 0.03 || Math.max(w, h, d) < 0.05), G = FK && o && (q0 || o.mat || o.turn) ? FK.shape(!q0 || plain ? { round: 0 } : q0, w, h, d) : null;
      if (G) {                                       // (its real form, city/forms.js, and what it is made of)
        if (inCore(lx - w / 2, lx + w / 2, lz - d / 2, lz + d / 2)) return true;
        const key = lit ? "glow" : o.glass ? "glass" : o.mat === "grain" && !FK.timber(color) ? "paint" : (o.mat || "flat"), bk = bucket(key);
        part(function () { FK.emit(bk, G, lx, ly, lz, o.turn || 0, paint(color), TEX_SCALE[key] || 1, o); }, G.idx.length / 3, w, h, d);
      } else box(lx, ly, lz, w, h, d, color, lit ? { glow: true, screen: o.screen } : null);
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
    kitBox.meant = SEEN;                           // (a colour given here is the one meant: TRUE_COLOUR)
    kitBox.turns = kitBox.finish = true;           // (a piece may stand at any angle here, and says what it is made of)
    // four-cornered faces about a point (city/furniture.js form: a tree in a pot): straight into the floor's one paint
    kitBox.faces = function (list, hex, X, Y, Z) {
      const bk = bucket("flat");
      later.push(function () {
        const c = paint(hex);
        for (const q of list) {
          const base = bk.pos.length / 3;
          for (let k = 0; k < 4; k++) { bk.pos.push(X + q[k * 3], Y + q[k * 3 + 1], Z + q[k * 3 + 2]); const n = q.length > 15 ? 12 + k * 3 : 12; bk.nor.push(q[n], q[n + 1], q[n + 2]); bk.col.push(c[0], c[1], c[2]); if (bk.tex) bk.uv.push(0, 0); }
          bk.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      });
    };
    // the loose pieces' surface: the fit-out's own (mottle + the night
    // self-light), on the shared white vertex-colour body the pool draws with
    function looseHost() {
      return { parent: FG, ledger: looseCols, owner: OWNER, material: looseMat(SEEN), mode: "city" };
    }
    // A LOOSE PIECE drawn by the caller: build(box) records its boxes ONCE per
    // key in the piece's own frame (floor y=0, front +z, box(x, y, z, w, h, d,
    // hex) by CENTRE). Returns the pushables record, or null (the caller then
    // draws it static, as before).
    function loose(key, x, z, yaw, build, o) {
      o = o || {};
      shade(x - 0.19, x + 0.19, fy + 0.38, fy + 0.46, z - 0.19, z + 0.19, 0.6);
      const PB = CBZ.pushables;
      if (!PB || !PB.piece) return null;
      return PB.piece({
        key: "fit:" + key, build: build, parent: FG, material: looseMat(SEEN),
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
      let r = null; const was = whole; whole = true;        // (a desk is not left hanging over legs that were let go)
      const yy = o && o.atY != null ? o.atY : fy;           // a piece on a sill or a worktop
      try { r = name === "lamp" ? F.lamp(x, yy, z, oo) : F[name](x, yy, z, yaw || 0, oo); } catch (e) { r = null; }
      whole = was;
      if (r) {
        pieces.push({ tag: name, x: x, z: z, w: r.w, d: r.d, yaw: yaw || 0 });
        // (a loose piece is drawn by its pool, not here: a seat's worth of shade under it)
        if (oo.loose && (name === "chair" || name === "stool")) shade(x - 0.2, x + 0.2, fy + 0.4, fy + 0.46, z - 0.2, z + 0.2, 0.6);
      }
      if (r && yy === fy && CBZ.roomShade) CBZ.roomShade.piece(B, name, x, z, yaw || 0, r);
      return r;
    }
    // world <-> local helpers the planners need
    const B = {
      bucket: bucket, later: later, inCore: inCore, paint: paint, rooms: [], walled: [],       // for what draws itself (city/forms.js), and the rooms light lies in (city/roomshade.js)
      site: site, b: b, floor: floor, lot: site.lot, k: floor.k, y0: y0, fy: fy, ceil: ceil, FH: FH,
      ox: ox, oz: oz, rect: floor.rect, info: floor.info || {},
      box: box, beam: beam, loft: loft, drape: drape, plane: plane, wall: wall, skin: skin,
      // a mesh the caller made (a venue's painted boards), freed with the floor; a screen of any size (S.big: metres it is watched from)
      own: function (m) { if (m) { FG.add(m); extra.push(m); } return m; },
      screen: function (S) { screens.push(S); }, whole: function (fn) { const was = whole; whole = true; try { return fn(); } finally { whole = was; } }, light: light, lamp: lamp, furn: furn, solid: solid, loose: loose,
      shade: shade, lining: lining, runs: runs, cut: cutRects,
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
      // a piece of the office kit (city/office_kit.js) in this floor's group; the caller's solid() stands for it
      // (on a floor made in steps, one that was never made yet comes after the rest, in steps of its own: finishSteps)
      kit: function (name, x, y, z, yaw, o) {
        const n0 = FG.children.length, K = CBZ.officeKit, q = SEEN ? Object.assign({ seen: true }, o || {}) : o; if (!K) return false;
        const ok = B.inSteps ? K.want(FG, name, x, y, z, yaw, q) : K.put(FG, name, x, y, z, yaw, q); if (ok && ok.key) { unmade.push([ok, name, x, y, z, yaw, o]); return true; }
        for (let i = n0; i < FG.children.length; i++) if (FG.children[i].isMesh && !FG.children[i].isInstancedMesh) kits.push(FG.children[i]); return ok;
      },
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
      // nothing stands within hw x hd of (x, z), by what this floor has been given so far
      bare: function (x, z, hw, hd) {
        const X = ox + x, Z = oz + z;
        for (const c of cols) if (c.y0 < fy + 1 && c.y1 > fy + 0.05 && c.minX < X + hw && c.maxX > X - hw && c.minZ < Z + hd && c.maxZ > Z - hd) return false;
        for (const p of pieces) { const t = Math.abs(Math.sin(p.yaw)) > 0.7, w = (t ? p.d : p.w) / 2, d = (t ? p.w : p.d) / 2; if (Math.abs(p.x - x) < w + hw && Math.abs(p.z - z) < d + hd) return false; }
        return true;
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
    B.decalWall = function (id, x, y, z, w, h, nx, nz, cell, uvr) {       // uvr [u0, v0, u1, v1]: one sheet of a painted page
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
        const a = uvr && uvr[4] ? j / nv : i / nu, b = uvr && uvr[4] ? 1 - i / nu : j / nv;      // (uvr[4]: its picture lies on its side in the sheet, its left edge up)
        bk.uv.push(uvr ? uvr[0] + (uvr[2] - uvr[0]) * a : a, uvr ? uvr[1] + (uvr[3] - uvr[1]) * b : b);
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
      const T = N.parts({ w: w, mount: mount, base: o.base != null ? cy - o.base : null, reach: mount === "ceiling" ? ceil - 0.02 - cy : null });      // (its plate hangs under the finished ceiling, which lies 12 mm below the slab, and not in it)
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
       floor's own frame (y absolute), yaw the way it looks; core/clockface.js turns the hands of the nearest few.
       o.face: how far off that point the printed dial lies (its numerals and minutes; the plate behind it is the caller's). ---- */
    B.hang = function (x, y, z, yaw, o) {
      if (o && typeof o.face === "number" && dialTex()) { const nx = Math.round(Math.sin(yaw || 0)), nz = Math.round(Math.cos(yaw || 0)), k = o.face - 0.004; B.decalWall("clock-dial", x + nx * k, y, z + nz * k, o.r * 2, o.r * 2, nx, nz, 1); }
      if (!CBZ.clock || !CBZ.clock.hang) return null;
      return CBZ.clock.hang(Object.assign({ group: FG, x: x, y: y, z: z, yaw: yaw || 0 }, o || {}));
    };

    /* What nobody in the floor's rooms can see is not kept: a face that looks straight down from under the knee (not over a stair's hole,
       where one comes up from below), the top of what is over a tall man's (as hidden() has it), one that looks into the wall it stands against (B.rooms, B.walled: where the walls are), and one that
       lies on a square body or stands in it: the foot of a cup, the back of a drawer's front, a shelf's ends. */
    let fullAt = null;
    function inFull(x0, x1, y0, y1, z0, z1) {
      if (!fullAt) {
        fullAt = new Map();
        for (let i = 0; i < FULL.length; i += 6) for (let a = Math.floor(FULL[i] * 2); a <= Math.floor(FULL[i + 1] * 2); a++) for (let c = Math.floor(FULL[i + 4] * 2); c <= Math.floor(FULL[i + 5] * 2); c++) { const k = a * 4096 + c, L = fullAt.get(k); if (L) L.push(i); else fullAt.set(k, [i]); }
      }
      const L = fullAt.get(Math.floor((x0 + x1)) * 4096 + Math.floor((z0 + z1))); if (!L) return false;
      for (let j = 0; j < L.length; j++) { const i = L[j]; if (FULL[i + 2] <= y0 && FULL[i + 3] >= y1 && FULL[i] <= x0 && FULL[i + 1] >= x1 && FULL[i + 4] <= z0 && FULL[i + 5] >= z1) return true; }
      return false;
    }
    function* seenOnly(bk, ms) {
      const P = bk.pos.a, I = bk.idx.a, N = bk.idx.length, small = !!CBZ.isMobileDevice, low = fy + (small ? 1 : 0.76), over = Math.min(ceil - 0.02, fy + (LIGHT ? 2.35 : 2.7)), R = B.rooms.length ? B.rooms : B.walled, W = small ? 0.3 : 0.07;      // (nobody stands within 0.3 m of a wall; only the big screen's curtains have backs)
      let last = null, t0 = performance.now(), w = 0;
      for (let i = 0; i < N; i += 3) {
        if (i % 6000 === 5997 && performance.now() - t0 > ms) { yield; t0 = performance.now(); }
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, x = P[a], y = P[a + 1], z = P[a + 2];
        const ux = P[b] - x, uy = P[b + 1] - y, uz = P[b + 2] - z, vx = P[c] - x, vy = P[c + 1] - y, vz = P[c + 2] - z;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) * 0.95; if (l < 1e-12) continue;
        if (ny < -l) { if (y < low && P[b + 1] < low && P[c + 1] < low && !hits(HOLES, x - 0.1, x + 0.1, z - 0.1, z + 0.1)) continue; }
        else if (ny > l) { if (y > over && P[b + 1] > over && P[c + 1] > over) continue; }
        else if (R.length && (nx > l || nx < -l || nz > l || nz < -l)) {
          const mx = (x + P[b] + P[c]) / 3, mz = (z + P[b + 2] + P[c + 2]) / 3, on = function (r) { return mx > r.x0 && mx < r.x1 && mz > r.z0 && mz < r.z1; };
          if (!last || !on(last)) last = R.find(on) || null;
          if (last && (nx > l && last.x1 - mx < W || nx < -l && mx - last.x0 < W || nz > l && last.z1 - mz < W || nz < -l && mz - last.z0 < W)) continue;
        }
        if (nx > l || nx < -l || ny > l || ny < -l || nz > l || nz < -l) {
          const ax = nx > l ? 0.005 : nx < -l ? -0.005 : 0, ay = ny > l ? 0.005 : ny < -l ? -0.005 : 0, az = nz > l ? 0.005 : nz < -l ? -0.005 : 0, e = 0.002;
          if (inFull(Math.min(x, P[b], P[c]) + ax + e, Math.max(x, P[b], P[c]) + ax - e, Math.min(y, P[b + 1], P[c + 1]) + ay + e, Math.max(y, P[b + 1], P[c + 1]) + ay - e, Math.min(z, P[b + 2], P[c + 2]) + az + e, Math.max(z, P[b + 2], P[c + 2]) + az - e)) continue;
        }
        I[w++] = I[i]; I[w++] = I[i + 1]; I[w++] = I[i + 2];
      }
      if (w === N) return;
      const n = bk.pos.length / 3, nor = bk.nor.a, col = bk.col.a, uv = bk.uv.a, to = new Int32Array(n).fill(-1); let m = 0;
      for (let i = 0; i < w; i++) to[I[i]] = -2;
      for (let v = 0; v < n; v++) if (to[v] === -2) {
        for (let k = 0; k < 3; k++) { P[m * 3 + k] = P[v * 3 + k]; nor[m * 3 + k] = nor[v * 3 + k]; col[m * 3 + k] = col[v * 3 + k]; }
        if (bk.tex) { uv[m * 2] = uv[v * 2]; uv[m * 2 + 1] = uv[v * 2 + 1]; }
        to[v] = m++;
      }
      bk.pos.length = bk.nor.length = bk.col.length = m * 3; if (bk.tex) bk.uv.length = m * 2;
      for (let i = 0; i < w; i++) I[i] = to[I[i]];
      bk.idx.length = w;
    }
    /* ---- FINISH: corners, light, meshes; in steps ----
       What the plan put on the list is made (`later`), each material's corners are lit and packed, and its mesh stands, without
       being drawn, in the floor's group; then the group goes into the house, with its walls and whoever works there. It
       pauses every `ms` thousandths of a second: nothing of this is seen before its end (B.finish: all of it at once). */
    function* lighten(ms) {
      const MOST = B.most || ROOM_MOST; let sum = 400; for (const f of later) sum += f.w || 60;
      for (const m of FG.children) if (m.isMesh && m.geometry) { const q = m.geometry; sum += (q.index ? q.index.count : q.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); }
      if (sum <= MOST) return;
      const KIT = CBZ.storeFixtureKit;
      if (KIT && KIT.coarse) for (const m of FG.children.slice()) if (m.name === "kit" && !m.material.map) {
        const f = yield* paced(KIT.coarse(m, LIGHT ? 0.05 : 0.011, LIGHT ? 300 : 1500), ms); if (!f) continue;
        sum -= (m.geometry.index.count - f.geometry.index.count) / 3; f.name = "kit"; FG.remove(m); FG.add(f); extra[extra.indexOf(m)] = f; m.geometry.dispose();
      }
      const least = LIGHT ? 5 : 7;
      // (first the small round ones lose a side or two, then the least of them go)
      for (const f of later) if (sum > MOST && f.per && f.s < SPARE && f.n > least) { sum -= (f.n - least) * f.per; f.n = least; f.w = least * f.per; }
      const can = []; for (let i = 0; i < later.length; i++) { const f = later[i]; if (f.w && f.s < SPARE) can.push(i); }
      can.sort(function (a, c) { return later[a].s / later[a].w - later[c].s / later[c].w || a - c; });
      for (let i = 0; i < can.length && sum > MOST; i++) { sum -= later[can[i]].w; later[can[i]] = null; }
    }
    // (steps that pause at every turn, taken till `ms` are gone)
    function* paced(it, ms) { let q, t0 = performance.now(); while (!(q = it.next()).done) if (performance.now() - t0 > ms) { yield; t0 = performance.now(); } return q.value; }
    // an attribute's numbers as they lie: [array, how many to a corner, what one of them is worth]
    function plain(a) {
      const R = a.array, w = !a.normalized ? 1 : R instanceof Int8Array ? 1 / 127 : R instanceof Uint8Array ? 1 / 255 : R instanceof Int16Array ? 1 / 32767 : R instanceof Uint16Array ? 1 / 65535 : 0;
      if (w && R && !a.isInterleavedBufferAttribute && !a.isFloat16BufferAttribute) return [R, a.itemSize, w];
      const n = a.itemSize, F = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) F[i * n + k] = a.getComponent(i, k);
      return [F, n, 1];
    }
    // corners i0 to i1 of one piece, turned and moved by e, put behind the `o` that are there
    function corners(o, i0, i1, e, P, p, ps, pw, N, r, rs, rw, nk, C, h, hs, hw, ck, U, u, us, uw) {
      const e0 = e[0], e1 = e[1], e2 = e[2], e4 = e[4], e5 = e[5], e6 = e[6], e8 = e[8], e9 = e[9], e10 = e[10], e12 = e[12], e13 = e[13], e14 = e[14];
      for (let i = i0; i < i1; i++) {
        const j = (o + i) * 3; let a = i * ps, x = p[a] * pw, y = p[a + 1] * pw, z = p[a + 2] * pw;
        P[j] = e0 * x + e4 * y + e8 * z + e12; P[j + 1] = e1 * x + e5 * y + e9 * z + e13; P[j + 2] = e2 * x + e6 * y + e10 * z + e14;
        if (r) {
          a = i * rs; x = r[a] * rw; y = r[a + 1] * rw; z = r[a + 2] * rw;
          const nx = e0 * x + e4 * y + e8 * z, ny = e1 * x + e5 * y + e9 * z, nz = e2 * x + e6 * y + e10 * z, s = nk / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          N[j] = nx * s; N[j + 1] = ny * s; N[j + 2] = nz * s;
        }
        if (h) { a = i * hs; C[j] = h[a] * hw; C[j + 1] = h[a + 1] * hw; C[j + 2] = h[a + 2] * hw; } else C[j] = C[j + 1] = C[j + 2] = ck;
        if (u) { U[(o + i) * 2] = u[i * us] * uw; U[(o + i) * 2 + 1] = u[i * us + 1] * uw; }
      }
    }
    /* The kit's pieces come a mesh to a material each: one mesh a material for the room. (A gang's room of guns is a hundred
       and fifty thousand corners on a phone: read through three's getters, in one breath, it stood the picture still for a
       second, on the way to its door as well.) */
    function* joinKits(small, ms) {
      const by = new Map(); for (const m of kits) if (m.parent === FG) { const k = m.material.uuid + (m.geometry.attributes.uv && m.material.map ? "u" : ""); if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
      const nk = small ? 127 : 1, ck = small ? 255 : 1, KIT = LIGHT && CBZ.storeFixtureKit; let t0 = performance.now();
      for (const L of by.values()) {
        if (L.length < 2 && !LIGHT) continue;
        /* (where few triangles are to be had each piece is made plainer first, once however many of it stand here, and what is joined is
           that: a hideout's whole floor was joined as it was, thirty megabytes, and then made plainer beside tables four times as long) */
        if (KIT && KIT.coarse && !L[0].material.map) {
          const plainer = new Map();
          for (const m of L) { const g = m.geometry; if (!plainer.has(g)) { const f = yield* paced(KIT.coarse(m, 0.032, 60), ms); plainer.set(g, f ? f.geometry : g); t0 = performance.now(); } m.geometry = plainer.get(g); if (m.geometry !== g && !g._shared) g.dispose(); }
        }
        let n = 0, ni = 0; for (const m of L) { const g = m.geometry; n += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
        const uvs = !!(L[0].material.map && L[0].geometry.attributes.uv), P = new Float32Array(n * 3), N = small ? new Int8Array(n * 3) : new Float32Array(n * 3), C = small ? new Uint8Array(n * 3) : new Float32Array(n * 3), U = uvs ? new Float32Array(n * 2) : null, I = n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
        let o = 0, q = 0;
        for (const m of L) {
          m.updateMatrix(); const A = m.geometry.attributes, X = m.geometry.index, c = A.position.count, e = m.matrix.elements;
          const [p, ps, pw] = plain(A.position), [r, rs, rw] = A.normal ? plain(A.normal) : [], [h, hs, hw] = A.color ? plain(A.color) : [], [u, us, uw] = U && A.uv ? plain(A.uv) : [];
          for (let i = 0; i < c; i += 4096) { corners(o, i, Math.min(c, i + 4096), e, P, p, ps, pw, N, r, rs, rw, nk, C, h, hs, hw * ck, ck, U, u, us, uw); if (performance.now() - t0 > ms) { yield; t0 = performance.now(); } }
          const xa = X && X.array, xn = X ? X.count : c; for (let i = 0; i < xn; i++) I[q++] = o + (xa ? xa[i] : i);
          o += c; FG.remove(m);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3, small)); g.setAttribute("color", new THREE.BufferAttribute(C, 3, small)); if (U) g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
        g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, L[0].material); FG.add(m); extra.push(m);      // (put away with the rest, should he turn round before it is done)
        m.castShadow = false; m.receiveShadow = L[0].receiveShadow; m.renderOrder = L[0].renderOrder; m.name = "kit";
      }
      kits.length = 0;
    }
    /* A home's floor says so: it may weigh as much as a home of its class does, in
       triangles before the unseen faces go (seenOnly takes a tenth to a third): 0 poor, 1 middling, 2 a mansion, 3 a floor of flats, 4 a whole mansion on one floor. */
    B.home = function (cls) { B.most = (LIGHT ? [24000, 36000, 66000, 36000, 72000] : CBZ.isMobileDevice ? [39000, 48000, 86000, 48000, 105000] : [58500, 62000, 118000, 80000, 150000])[cls]; };
    B.finishSteps = function* (parent, ms) {
      const g = FG; let t0 = performance.now(); const long = function () { return performance.now() - t0 > ms; };
      g.name = "fitout:" + site.key + ":" + floor.k;
      g.userData.dynamic = true;                        // never folded by core/batch.js
      g.userData.fitout = true;
      g.visible = false;
      while (unmade.length) {
        const q = unmade.shift();
        try { yield* paced(CBZ.officeKit.madeSteps(q[0]), ms); B.kit(q[1], q[2], q[3], q[4], q[5], q[6]); } catch (e) { STATS.errors++; STATS.lastError = String(e && e.stack || e); console.warn("[fitout] " + q[1] + " left out", e); }
        if (long()) { yield; t0 = performance.now(); }
      }
      if (kits.length) yield* joinKits(!!CBZ.isMobileDevice, ms);
      yield* lighten(ms); t0 = performance.now();
      const PIECES = [], BK = Object.keys(buckets).map(function (k) { return buckets[k]; }), at = BK.map(function (bk) { return bk.pos.length; });      // (PIECES: positions, normals, first corner, end, its paint and a name of its own: two of one paint are not of one look, the light is baked at each one's corners)
      for (let i = 0; i < later.length; i++) {
        if (later[i]) {
          later[i]();
          for (let k = 0; k < BK.length; k++) { const bk = BK[k], n = bk.pos.length, a = at[k]; if (n === a) continue; at[k] = n; if (n - a < 90000) PIECES.push(bk.pos, bk.nor, a / 3, n / 3, bk.key + bk.col.a[a] + "," + bk.col.a[a + 1] + "," + bk.col.a[a + 2] + "\n" + PIECES.length); }
        }
        if ((i & 7) === 7 && long()) { yield; t0 = performance.now(); }
      }
      later.length = 0;
      for (let i = 0; i < PIECES.length; i += 5) { PIECES[i] = PIECES[i].all(); PIECES[i + 1] = PIECES[i + 1].all(); }      // (as long as they are: the lengths are compared)
      // (no face of one piece in the plane of another's: a stripe in its rug, tiles in a carpet, a rail on its panel. city/facade_openings.js)
      if (CBZ.facadeOpenings) yield* CBZ.facadeOpenings.apartSteps(PIECES, true, function (on) { if (!on) return long(); t0 = performance.now(); return true; });
      PIECES.length = 0;
      // (what the shell's own dressers stood here: a counter, a case, a partition; its walls are the grid's edge)
      const wt = b.wt != null ? b.wt : 0.4, IN = { x0: -b.w / 2 + wt, x1: b.w / 2 - wt, z0: -b.d / 2 + wt, z1: b.d / 2 - wt };
      if (Array.isArray(b.colliders) && !b.frameYaw) for (const c of b.colliders) {
        if (!c || c.y1 == null && c.y0 == null || c.y0 > ceil - 0.3 || c.y1 < fy + 0.1) continue;
        const mx = (c.minX + c.maxX) / 2 - ox, mz = (c.minZ + c.maxZ) / 2 - oz;
        if (mx > IN.x0 && mx < IN.x1 && mz > IN.z0 && mz < IN.z1) shade(c.minX - ox, c.maxX - ox, Math.max(c.y0, fy), Math.min(c.y1, ceil), c.minZ - oz, c.maxZ - oz, 1);
      }
      if (long()) { yield; t0 = performance.now(); }
      const SH = B.rooms.length && CBZ.roomShade ? CBZ.roomShade.begin(B.rooms, B.windows()) : null;      // (a planner that says where its rooms are gets the light of each)
      const occ = SH ? null : yield* shadeGrid(BODIES, IN, fy, ceil, ms);
      if (long()) { yield; t0 = performance.now(); }
      const meshes = [], lit = binLights(lights), amb = floor.info && floor.info.amb != null ? floor.info.amb : AMB_OF[floor.prog] || AMB, small = !!CBZ.isMobileDevice;
      for (const key in buckets) {
        const bk = buckets[key];
        if (!bk.idx.length) continue;
        if (key !== "shade" && key !== "screen") yield* seenOnly(bk, ms);
        if (!bk.idx.length) { buckets[key] = null; continue; }
        if (long()) { yield; t0 = performance.now(); }
        const n = bk.pos.length / 3, big = n > 65535;
        const pos = new Float32Array(bk.pos.all()), nor = new Float32Array(bk.nor.all()), col = new Float32Array(bk.col.all()), uv = bk.tex ? new Float32Array(bk.uv.all()) : null, idx = big ? new Uint32Array(bk.idx.all()) : new Uint16Array(bk.idx.all());
        for (const r of [bk.pos, bk.nor, bk.col, bk.uv, bk.idx]) r.over();
        buckets[key] = null;
        const fit = SH && key !== "glow" && key !== "screen" && key !== "shade" ? new Uint8Array(n * 4) : null;
        const qn = small ? new Int8Array(n * 3) : null, qc = small ? new Uint8Array(n * 3) : null;
        for (let a = 0; a < n; a += 600) {
          const e = Math.min(n, a + 600);
          if (fit) SH(pos, nor, fit, a, e, lit, BIN);
          else if (key !== "glow" && key !== "screen") bake(pos, nor, col, a, e, lit, fy, ceil, amb, occ);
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
        geo.boundingSphere = ballOf(pos);
        if (long()) { yield; t0 = performance.now(); }
        if (small && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["position", "normal", "color", "uv", "fitL", "index"]);
        const m = new THREE.Mesh(geo, texMat(key));
        m.castShadow = false; m.receiveShadow = key !== "glow" && key !== "screen" && key !== "glass" && key !== "shade";
        m.matrixAutoUpdate = false;
        if (small) m.raycast = _noopRaycast;
        if (key === "glass") m.renderOrder = 2; else if (key === "shade") m.renderOrder = 1;
        g.add(m);
        meshes.push(m);
        if (long()) { yield; t0 = performance.now(); }
      }
      if (long()) { yield; t0 = performance.now(); }
      if (!SH && meshes.length > 1) { const sm = yield* floorShade(BODIES, IN, fy, HOLES, ms); t0 = performance.now(); if (sm) { g.add(sm); meshes.push(sm); } }
      BODIES.length = 0;
      if (long()) { yield; t0 = performance.now(); }
      // the televisions' glass (one material to a channel; city/television.js
      // paints the one he looks at)
      if (screens.length && CBZ.tv) {
        for (let i = 0; i < screens.length; i++) {
          const S = screens[i];
          const m = CBZ.tv.screen(S.w, S.h, { kind: site.b && site.b.kind || "", ch: S.ch, big: S.big });
          if (!m) break;
          m.position.set(S.x, S.y, S.z);
          m.rotation.y = S.yaw;
          g.add(m);
        }
      }
      if (CBZ.officeKit) CBZ.officeKit.gather(g);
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
      for (let i = 0; i < extra.length; i++) meshes.push(extra[i]);
      const out = { group: g, meshes: meshes, cols: looseCols.length ? cols.concat(looseCols) : cols, owner: OWNER,
        unitDoors: unitDoors, lights: lights.length, pieces: pieces.length, live: true, people: people.length, glow: siteWorld(site) ? mirrored(site, lights, B.rooms, B.windows(), IN, fy, ceil) : null };
      if (CBZ.losWalls && cols.length) CBZ.losWalls(out, cols);          // (whoever is in the next room is behind a wall: core/losgrid.js)
      postPeople(site, floor.k, people, out);
      return out;
    };
    // what was begun and is not wanted any more: the loose pieces and the doors it put out already
    B.drop = function () { return { group: FG, meshes: FG.children.filter(function (o) { return o.isMesh && o.geometry && !o.isInstancedMesh; }), cols: looseCols, owner: OWNER, unitDoors: unitDoors, live: true }; };
    return B;
  }

  /* ---- WHAT THE ROOM'S SURFACES MIRROR ---------------------------------------
     A floor keeps its lamps' faces (half their length, half their width, how bright) and its windows, each with the room it is in,
     in the world: [ x y z, +lamp or -window; half sizes, its own direction; the room's middle and half sizes ], GLOW numbers each. */
  const GLOW = 12;
  const FACE = { panel: [0.28, 0.28, 5.5], strip: [0.57, 0.04, 8], fluoro: [0.6, 0.06, 8], track: [0.65, 0.035, 5], globe: [0.1, 0.1, 6], cone: [0.17, 0.17, 6], lantern: [0.15, 0.15, 3], pendant: [0.16, 0.16, 5], bulb: [0.03, 0.03, 10], can: [0.065, 0.065, 9], dome: [0.15, 0.15, 5], none: [0.1, 0.1, 3] };
  function mirrored(s, lights, rooms, windows, IN, fy, ceil) {
    const a = +s.b.frameYaw || 0, c = Math.cos(a), n = Math.sin(a), y = s.wy || 0, out = [], X = function (x, z) { return s.wx + x * c + z * n; }, Z = function (x, z) { return s.wz - x * n + z * c; };
    const RS = rooms.length ? rooms.slice() : []; if (!RS.length) for (const L of lights) if (L.rect && RS.indexOf(L.rect) < 0) RS.push(L.rect);
    const of = function (x, z, e) { let b = null, m = 1e9; for (const r of RS) if (x > r.x0 - e && x < r.x1 + e && z > r.z0 - e && z < r.z1 + e) { const q = (r.x1 - r.x0) * (r.z1 - r.z0); if (q < m) { m = q; b = r; } } return b || IN; };
    const put = function (x, yy, z, k, hu, hv, turn, r) {
      const rx = (r.x0 + r.x1) / 2, rz = (r.z0 + r.z1) / 2, w = (r.x1 - r.x0) / 2 + 0.05, d = (r.z1 - r.z0) / 2 + 0.05;
      out.push(X(x, z), yy + y, Z(x, z), k, hu, hv, turn ? n : c, turn ? c : -n, X(rx, rz), Z(rx, rz), turn ? d : w, turn ? w : d);
    };
    for (const L of lights) if (L.face) put(L.x, L.y, L.z, L.face[2], L.face[0], L.face[1], false, L.rect || of(L.x, L.z, 0));
    for (const w of windows) put(w.x, w.y, w.z, -2.4, w.hw, w.hh, w.axis === "z", of(w.x, w.z, 0.7));
    return out.length ? { a: new Float32Array(out), y0: fy + y, y1: ceil + y } : null;
  }
  /* The nearest dozen to the eye on the storey it is on, those ahead of it before those behind: the last of them come in from nothing
     and go to nothing as he walks and turns, and a storey's as his head comes up through its floor. */
  const NEAR = []; for (let i = 0; i <= NMIR; i++) NEAR.push({ q: 0, a: null, i: 0 });
  function mirror() {
    const E = CBZ.camera && CBZ.camera.matrixWorld.elements, V = FIT_MIR.value, most = 34; if (!E) return;
    for (const o of NEAR) { o.q = most; o.a = null; }
    for (const s of LIVE) { if (s.eye > VEIL.far) continue; for (const k in s.live) {
      const L = s.live[k], G = L.glow; if (!G || !L.group.visible) continue;
      const off = most * Math.max(0, G.y0 + 0.5 - E[13], E[13] - G.y1 + 0.5); if (off >= most) continue;      // (another storey is far away)
      for (let i = 0, a = G.a; i < a.length; i += GLOW) {
        const x = a[i] - E[12], y = a[i + 1] - E[13], z = a[i + 2] - E[14], q = off + Math.sqrt(x * x + y * y + z * z) * 1.5 + 0.75 * (x * E[8] + z * E[10]);
        if (q >= NEAR[NMIR].q) continue;
        let j = NMIR; const o = NEAR[j]; for (; j && NEAR[j - 1].q > q; j--) NEAR[j] = NEAR[j - 1];
        NEAR[j] = o; o.q = q; o.a = a; o.i = i;
      }
    } }
    const end = NEAR[NMIR].q;
    for (let j = 0; j < NMIR; j++) {
      const o = NEAR[j], t = Math.min(1, (1 - o.q / end) / 0.3), at = j * GLOW; if (!o.a || !(t > 0)) { V[at + 3] = 0; break; }
      for (let i = 0; i < GLOW; i++) V[at + i] = o.a[o.i + i];
      V[at + 3] *= t * t * (3 - 2 * t);
    }
  }
  if (CBZ.onAlways) CBZ.onAlways(99.2, function () { if (LIVE.length || NEAR[0].a) mirror(); });

  // ---- THE BAKE: vertex colour *= light at that vertex -----------------------
  // amb: what the room gets from the sky through the glass and the hemisphere
  // light; fixtures add a soft pool (quadratic falloff, lambert-ish on the
  // surface normal, confined to the fixture's room rect so light does not walk
  // through a wall). What stands near a corner takes its share of the sky off it
  // (shadeGrid).
  const AMB = 0.62, AMB_OF = { shop: 0.5 };        // (a shop is lit by its lamps: the floor between two of them is darker than the one under)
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
  // the ball round a row of corners (three's own asks for each through two functions: a tenth of a room's time)
  function ballOf(p) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r = 0;
    for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    for (let i = 0; i < p.length; i += 3) { const x = p[i] - cx, y = p[i + 1] - cy, z = p[i + 2] - cz, q = x * x + y * y + z * z; if (q > r) r = q; }
    return new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.sqrt(r));
  }
  /* THE ROOM AS A COARSE GRID of what fills it (0..1 a cell), for the corners' shade: a corner asks the cells just off its own face,
     out along it and across it, how much of its sky is taken. Beyond the walls, the floor and the ceiling everything is full. A thin
     board counts as the whole of the cell it crosses: it hides what is behind it as well as a thick one. */
  const GH = CBZ.isMobileDevice ? 0.3 : 0.25;
  function* shadeGrid(L, IN, fy, ceil, ms) {
    const nx = Math.max(1, Math.ceil((IN.x1 - IN.x0) / GH)), ny = Math.max(1, Math.ceil((ceil - fy) / GH)), nz = Math.max(1, Math.ceil((IN.z1 - IN.z0) / GH));
    if (nx * ny * nz > 1.5e6) return null;
    const g = new Uint8Array(nx * ny * nz), H = { g: g, nx: nx, ny: ny, nz: nz, x0: IN.x0, y0: fy, z0: IN.z0 };
    const part = function (a, b, i) { const lo = Math.max(a, i * GH), hi = Math.min(b, (i + 1) * GH), t = hi - lo; return t <= 0 ? 0 : Math.min(1, b - a < GH ? t / Math.min(b - a, GH) * Math.min(1, (b - a) / 0.03) : t / GH); };
    const pz = new Float64Array(nz); let t0 = performance.now();
    for (let q = 0; q < L.length; q += 7) {
      if (q % 448 === 441 && performance.now() - t0 > ms) { yield; t0 = performance.now(); }
      const x0 = L[q] - IN.x0, x1 = L[q + 1] - IN.x0, y0 = L[q + 2] - fy, y1 = L[q + 3] - fy, z0 = L[q + 4] - IN.z0, z1 = L[q + 5] - IN.z0, k = L[q + 6] * 255;
      const thinX = x1 - x0 < 0.2, thinY = y1 - y0 < 0.2, thinZ = z1 - z0 < 0.2;
      if (thinX + thinY + thinZ > 1) continue;                              // a leg, a rail, a bottle: it shades nothing a cell can hold
      const l0 = Math.max(0, Math.floor(z0 / GH)), l1 = Math.min(nz - 1, Math.floor(z1 / GH)); for (let l = l0; l <= l1; l++) pz[l] = part(z0, z1, l);
      for (let i = Math.max(0, Math.floor(x0 / GH)); i <= Math.min(nx - 1, Math.floor(x1 / GH)); i++) {
        const a = part(x0, x1, i); if (!a) continue;
        for (let j = Math.max(0, Math.floor(y0 / GH)); j <= Math.min(ny - 1, Math.floor(y1 / GH)); j++) {
          const b = a * part(y0, y1, j); if (!b) continue;
          for (let l = l0, o = (i * ny + j) * nz + l0; l <= l1; l++, o++) { const v = g[o] + b * pz[l] * k; g[o] = v > 255 ? 255 : v; }
        }
      }
    }
    return H;
  }
  function filled(H, x, y, z) {
    const i = Math.floor((x - H.x0) / GH), j = Math.floor((y - H.y0) / GH), l = Math.floor((z - H.z0) / GH);
    if (i < 0 || j < 0 || l < 0 || i >= H.nx || j >= H.ny || l >= H.nz) return 1;
    return H.g[(i * H.ny + j) * H.nz + l] / 255;
  }
  // how much of the sky over a corner is taken, 0..1
  function taken(H, x, y, z, nx, ny, nz) {
    const o = GH + 0.03, qx = x + nx * o, qy = y + ny * o, qz = z + nz * o;
    let s = 0.26 * filled(H, qx, qy, qz) + 0.10 * filled(H, x + nx * (o + 0.45), y + ny * (o + 0.45), z + nz * (o + 0.45));
    const up = Math.abs(ny) > 0.7, ax = up ? 1 : -nz, az = up ? 0 : nx;       // two ways across the face: along it, and up it (or across a floor)
    for (let k = 0; k < 4; k++) {
      const e = k & 1 ? -1 : 1, tx = k < 2 ? ax * e : 0, tz = k < 2 ? az * e : up ? e : 0, ty = k >= 2 && !up ? e : 0;
      s += 0.09 * filled(H, qx + tx * 0.3, qy + ty * 0.3, qz + tz * 0.3) + 0.07 * filled(H, qx + tx * 0.72 + nx * 0.15, qy + ty * 0.72 + ny * 0.15, qz + tz * 0.72 + nz * 0.15);
    }
    return s;
  }
  /* THE SHADE ON THE FLOOR, as a picture of its own laid over it: ten centimetres a point, so a table's foot, a counter's kick and
     the run of the walls each sit in their own dark (a floor cut into metre squares can hold none of that). Low things give a tight
     edge, a table top a wide soft one. One draw a floor. */
  function* floorShade(L, IN, fy, holes, ms) {
    const W = IN.x1 - IN.x0, D = IN.z1 - IN.z0, R = Math.max(CBZ.isMobileDevice ? 0.16 : 0.09, W / 300, D / 300);
    const nx = Math.max(4, Math.ceil(W / R)), nz = Math.max(4, Math.ceil(D / R)), n = nx * nz;
    let lo = new Float32Array(n), hi = new Float32Array(n), t0 = performance.now(); const long = function () { return performance.now() - t0 > ms; };
    for (let q = 0; q < L.length; q += 7) {
      if (q % 896 === 889 && long()) { yield; t0 = performance.now(); }
      const yb = L[q + 2] - fy, yt = L[q + 3] - fy; if (yb > 1.5 || yt < 0.05) continue;
      const x0 = (L[q] - IN.x0) / R, x1 = (L[q + 1] - IN.x0) / R, z0 = (L[q + 4] - IN.z0) / R, z1 = (L[q + 5] - IN.z0) / R;
      const kl = yb < 0.12 ? L[q + 6] : 0, kh = (1 - yb / 1.6) * L[q + 6] * Math.min(1, yt / 0.5);
      for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(nx - 1, Math.floor(x1)); i++) {
        const a = Math.min(x1, i + 1) - Math.max(x0, i); if (a <= 0) continue;
        for (let l = Math.max(0, Math.floor(z0)); l <= Math.min(nz - 1, Math.floor(z1)); l++) {
          const c = a * (Math.min(z1, l + 1) - Math.max(z0, l)), o = i * nz + l; if (c <= 0) continue;
          if (kl * c > lo[o]) lo[o] = kl * c; if (kh * c > hi[o]) hi[o] = kh * c;
        }
      }
    }
    let tmp = new Float32Array(n);
    // a box blur, twice; past the walls it is dark
    const blur = function (src, r, edge) {
      for (let pass = 0; pass < 2; pass++) {
        for (let l = 0; l < nz; l++) { let s = 0; for (let i = -r; i <= r; i++) s += i < 0 ? edge : src[Math.min(nx - 1, i) * nz + l]; for (let i = 0; i < nx; i++) { tmp[i * nz + l] = s / (2 * r + 1); const a = i + r + 1, b = i - r; s += (a >= nx ? edge : src[a * nz + l]) - (b < 0 ? edge : src[b * nz + l]); } }
        for (let i = 0; i < nx; i++) { const o = i * nz; let s = 0; for (let l = -r; l <= r; l++) s += l < 0 ? edge : tmp[o + Math.min(nz - 1, l)]; for (let l = 0; l < nz; l++) { src[o + l] = s / (2 * r + 1); const a = l + r + 1, b = l - r; s += (a >= nz ? edge : tmp[o + a]) - (b < 0 ? edge : tmp[o + b]); } }
      }
      return src;
    };
    if (long()) { yield; t0 = performance.now(); }
    lo = blur(lo, Math.max(1, Math.round(0.1 / R)), 1); if (long()) { yield; t0 = performance.now(); }
    hi = blur(hi, Math.max(1, Math.round(0.3 / R)), 0.7); if (long()) { yield; t0 = performance.now(); }
    const px = new Uint8Array(n * 2);
    for (let i = 0; i < nx; i++) for (let l = 0; l < nz; l++) {
      const o = i * nz + l, a = 1 - (1 - 0.66 * Math.min(1, lo[o])) * (1 - 0.62 * Math.min(1, hi[o]));
      px[(l * nx + i) * 2 + 1] = Math.min(255, a * 255 + ((i * 7 + l * 13) & 3) * 0.33);
    }
    lo = hi = tmp = null;
    const t = new THREE.DataTexture(px, nx, nz, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    const m = new THREE.Mesh(quadGeo(IN, fy + 0.023, holes), new THREE.MeshBasicMaterial(Object.assign({ alphaMap: t }, SHADE_MAT)));
    m.name = "fitout:shade"; m.matrixAutoUpdate = false; m.renderOrder = 1; m.raycast = _noopRaycast; m.userData.own = true;
    return m;
  }
  const SHADE_MAT = { name: "fitout:shade", color: 0x0b0907, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 };
  // the floor as one sheet with its wells left open
  function quadGeo(IN, y, holes) {
    let P = [IN];
    for (const h of holes || []) { const nx = []; for (const c of P) {
      if (h.x1 <= c.x0 || h.x0 >= c.x1 || h.z1 <= c.z0 || h.z0 >= c.z1) { nx.push(c); continue; }
      if (h.z0 > c.z0) nx.push({ x0: c.x0, x1: c.x1, z0: c.z0, z1: h.z0 }); if (h.z1 < c.z1) nx.push({ x0: c.x0, x1: c.x1, z0: h.z1, z1: c.z1 });
      const a = Math.max(c.z0, h.z0), e = Math.min(c.z1, h.z1); if (h.x0 > c.x0) nx.push({ x0: c.x0, x1: h.x0, z0: a, z1: e }); if (h.x1 < c.x1) nx.push({ x0: h.x1, x1: c.x1, z0: a, z1: e });
    } P = nx; }
    const pos = [], uv = [], idx = [], W = IN.x1 - IN.x0, D = IN.z1 - IN.z0;
    for (const c of P) { const a = pos.length / 3; for (const q of [[c.x0, c.z0], [c.x0, c.z1], [c.x1, c.z1], [c.x1, c.z0]]) { pos.push(q[0], y, q[1]); uv.push((q[0] - IN.x0) / W, (q[1] - IN.z0) / D); } idx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }
  // where a face is cut for the light to lie on it: -1..1. An upright one also a hand's breadth off its foot and its head.
  const CUTS = Object.create(null);
  /* A LONG ROW OF NUMBERS that grows (a floor's corners). As an ordinary list each floor's five rows were made again and again
     while they grew, some megabytes a floor. The room they stand in is handed on to the next floor, and is nobody's when no
     floor comes: it is held weakly (six megabytes stood empty all through play). It is handed on as bare bytes, a row lays its
     own kind over them. Paint and uv end in Float32 in any case and the indices are whole numbers: as doubles they took twice
     the room while a floor was made. Places and normals stay doubles: which faces are seen, and which lie in one plane, is decided
     on them, and faces lie exactly on those limits. a: the numbers, length: how many */
  let spare = new WeakRef([]);
  function spares() { let r = spare.deref(); if (!r) spare = new WeakRef(r = []); return r; }
  const gone = function (a) { if (a.buffer.transfer) a.buffer.transfer(0); };      // (nobody else holds it: given back now, not at the next collection)
  function Row(Kind) { this.Kind = Kind; this.a = null; this.length = 0; }
  Row.prototype.push = function (p, q, r, s, t, u) {
    const n = this.length, k = arguments.length;
    if (this.a === null) this.a = new this.Kind(spares().pop() || new ArrayBuffer(12000));
    if (n + 6 > this.a.length) { const was = this.a; this.a = new this.Kind(was.length * 2); this.a.set(was); gone(was); }
    const a = this.a; a[n] = p; a[n + 1] = q; a[n + 2] = r; a[n + 3] = s; a[n + 4] = t; a[n + 5] = u;
    return (this.length = n + k);
  };
  Row.prototype.all = function () { return this.a ? this.a.subarray(0, this.length) : []; };
  Row.prototype.over = function () { const r = this.a && this.a.byteLength <= 1600000 ? spares() : null; if (r && r.length < 24) r.push(this.a.buffer); else if (this.a) gone(this.a); this.a = null; this.length = 0; };
  function cuts(h, up) {
    const L = 2 * h; if (L < 1.5 && !up) return CUT1;
    const k = Math.round(L * 20) * 2 + (up ? 1 : 0); if (CUTS[k]) return CUTS[k];
    const out = [-1], n = Math.max(1, Math.min(48, Math.round((up ? L - 0.7 : L) / (LIGHT ? 2.3 : 1.05))));
    if (up) { out.push(-1 + 0.7 / L); for (let i = 1; i < n; i++) out.push(-1 + (0.35 + (L - 0.7) * i / n) * 2 / L); out.push(1 - 0.7 / L); }
    else for (let i = 1; i < n; i++) out.push(-1 + 2 * i / n);
    out.push(1);
    return (CUTS[k] = out);
  }
  const CUT1 = [-1, 1], THIN = CBZ.isMobileDevice ? 0.06 : 0.03;
  // (the corners from..to of one mesh)
  function bake(pos, nor, col, from, to, grid, fy, ceil, amb, occ) {
    for (let v = from; v < to; v++) {
      const i3 = v * 3;
      const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
      const nx = nor[i3], ny = nor[i3 + 1], nz = nor[i3 + 2];
      let lr = 0, lg = 0, lb = 0;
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
      let ao = 1, dir = 1;
      if (occ) { const t = taken(occ, px, py, pz, nx, ny, nz); ao = 1 - 0.95 * t; dir = 1 - 0.55 * t; }
      else if (ny < 0.5 && ny > -0.5) { const up = py - fy, dn = ceil - py; if (up < 0.35) ao = 0.72 + 0.28 * (up / 0.35); if (dn < 0.3) ao *= 0.85 + 0.15 * (dn / 0.3); }
      const cap = 1.5, r = amb * ao + lr * dir, gg = amb * ao + lg * dir, bb = amb * ao + lb * dir;
      col[i3] *= r < cap ? r : cap;
      col[i3 + 1] *= gg < cap ? gg : cap;
      col[i3 + 2] *= bb < cap ? bb : cap;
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
  /* A WINDOW OF THIS HOUSE BROKE (city/interiorlight.js cityInteriorBreak): one looks into a storey and may climb into it, so it
     is made, whichever it is and wherever he stands. Until it is whole its painting stays in the hole, and is back there when
     the storey is let go of. False: no room of ours behind it. */
  CBZ.fitoutPane = function (w, at) {
    if (CFG.FITOUT === false) return false;
    if (w.fit) { w.at.push(at); if (w.open) CBZ.cityInteriorPane(w, true); return true; }       // (another light of the same window)
    filed();
    const gx = Math.floor(at.x / 48), gz = Math.floor(at.z / 48); let s = null, bd = 0.7;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of GRID.get((gx + i) + "," + (gz + j)) || []) { const d = footDist(q, at.x, at.z); if (d < bd && !isSiteDown(q)) { bd = d; s = q; } }
    if (!s) return false;
    let k = 0; while (at.y - (s.wy || 0) > floorTopOf(s.b, k + 1) && s.floors[k + 1]) k++;
    const f = s.floors[k]; if (!f || s.live[k] && s.live[k].empty) return false;
    if (!f.rect && CBZ.interiorFloorRoom) f.rect = CBZ.interiorFloorRoom(s.b, k);
    if (!f.rect || !(PLANS[f.prog] || f.prog === "base")) return false;
    w.fit = s; w.at = [at]; w.open = false; (s.broke || (s.broke = Object.create(null))); (s.broke[k] || (s.broke[k] = [])).push(w);
    if (s.live[k] && whole(s, k)) CBZ.cityInteriorPane(w, true); else scanT = 0;
    return true;
  };
  function holes(s, k, on) { const H = s.broke && s.broke[k]; if (H) for (let i = 0; i < H.length; i++) if (H[i].open !== on) CBZ.cityInteriorPane(H[i], on); }
  // it has its glass again (w null: all of them have)
  CBZ.fitoutPaneMend = function (w) {
    if (!w) { SITES.forEach(function (s) { if (!s.broke) return; for (const k in s.broke) for (const q of s.broke[k]) q.fit = null; s.broke = null; }); return; }
    const s = w.fit; w.fit = null; if (!s || !s.broke) return;
    for (const k in s.broke) { const i = s.broke[k].indexOf(w); if (i >= 0) s.broke[k].splice(i, 1); if (!s.broke[k].length) delete s.broke[k]; }
  };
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
    if (ms < 1e6 && !+k && CBZ.storeGoodsAhead) { yield* CBZ.storeGoodsAhead(s.b); if (s.live[k] || s.floors[k] !== f || isSiteDown(s)) return false; }       // (the plan asks where the shelves stand)
    const t0 = performance.now(), B = makeBuilder(s, f); B.inSteps = ms < 1e6;
    let done = false, worked = 0, from = t0;
    // (what the plan registers is the floor's: taken down between its pauses, in which another house may be at it)
    const beds = CBZ.propBeds ? [] : null, seats = [], took = function (b0, s0) { if (beds) for (const q of CBZ.propBeds.slice(b0)) beds.push(q); if (CBZ.propSeats) for (const q of CBZ.propSeats.slice(s0)) seats.push(q); };
    s.half = { k: k, rec: function () { return Object.assign(B.drop(), { beds: beds, seats: seats.length ? seats : null }); } };
    try {
      try {
        let plan = null;
        for (;;) {
          const b0 = (CBZ.propBeds || []).length, s0 = (CBZ.propSeats || []).length;
          let more = false;
          try { if (!plan) { plan = fn(B, f); more = !!(plan && plan.next); } else more = !plan.next().done; } finally { took(b0, s0); }
          if (!more) break;
          if (ms < 1e6 && performance.now() - from > ms) { worked += performance.now() - from; s.worked = worked; yield; from = performance.now(); }
        }
        const b0 = (CBZ.propBeds || []).length, s0 = (CBZ.propSeats || []).length;
        drawPlacements(B, s, k); took(b0, s0);
      } catch (e) {
        STATS.errors++; STATS.lastError = String(e && e.stack || e);
        if (window.console) console.warn("[fitout] plan " + f.prog + " failed", e);
      }
      // Fixed waiting rows have no pushable owner. Release their
      // interaction anchors with the floor, including aborted builds.
      if (ms < 1e6) { worked += performance.now() - from; yield; from = performance.now(); }
      const it = B.finishSteps(s.b.group || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene, ms); let r;
      while (!(r = it.next()).done) { worked += performance.now() - from; s.worked = worked; yield; from = performance.now(); }
      s.half = null;
      s.live[k] = r.value; if (beds) r.value.beds = beds; if (seats.length) r.value.seats = seats;
      r.value.at = performance.now(); r.value.group.visible = true;
      done = true;
    } finally { if (!done && s.half) letGoHalf(s); }          // (nobody wants it any more, or it broke)
    STATS.built++;
    worked += performance.now() - from;
    STATS.lastMs = worked; STATS.meanMs = STATS.meanMs ? STATS.meanMs * 0.8 + worked * 0.2 : worked; STATS.maxMs = Math.max(STATS.maxMs, worked);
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
    showGlass(s, k, false, true); holes(s, k, false);
    freeRec(s, L);
    STATS.freed++;
  }
  function freeRec(s, L) {
    if (L.beds && CBZ.propUnregister) CBZ.propUnregister(L.beds);
    if (L.seats && CBZ.propUnregister) CBZ.propUnregister(L.seats);
    L.live = false;
    if (L.posted) PEOPLE.live = Math.max(0, PEOPLE.live - L.posted);
    if (L.group && L.group.parent) L.group.parent.remove(L.group);
    for (let i = 0; i < L.meshes.length; i++) { const m = L.meshes[i]; try { m.geometry.dispose(); if (m.userData.own) { m.material.alphaMap.dispose(); m.material.dispose(); } } catch (e) {} }
    if (L.group) for (const o of L.group.children) if (o._piece && o.isInstancedMesh) o.dispose();      // (its geometry is the kit's)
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
    if (CBZ.roomGoal) { CBZ.roomGoal.b = CBZ.roomGoal.g = null; CBZ.roomGoal.eta = 1e9; }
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

  /* HE IS SET DOWN IN A ROOM: a lift, a cut, out of the hospital, out of a cell, home, into a mission. Walk up to a house and
     all of it stands when he is at the door: it is made in the two and a half seconds before, a few thousandths of a second a
     picture. Set down inside he had none of that, and watched it: the furniture after a third of a second, a phone's shelves
     after four seconds and more (they stood in one line with the cars, the clothes and the posters), and its keeper and the
     people who work there not at all, because nobody appears where he looks, and he looked (measured 27 Dec 2026, 12 of 21
     kinds of house were never whole). Only the three who asked for it had their floor made at once, and of that only the
     fit-out, not the goods, not the people.
       CBZ.roomHere(q)   all of the floor he stands on, now: its furniture, its fit-out, its goods and displays, its keeper and
                         its staff (each by its owner: CBZ.roomPart's now), and its glass clear. True: a house of the fit-out's stands here.
     Nobody has to ask: whoever is set down more than 25 metres off in one step has it before that step's picture (below).
     A curtain that moves him less than that, or up and down, asks. */
  const HERE = CBZ.roomHereStats = { n: 0, ms: 0, last: null, world: 0 };
  function stands(o) { while (o && o.parent) o = o.parent; return !!(o && o.isScene); }
  CBZ.roomHere = function (q) {
    const g = CBZ.game, p = q || (CBZ.player && CBZ.player.pos); if (!p || !g || g.mode !== "city") return false;
    const t0 = performance.now(), here = function () {
      const s = CFG.FITOUT !== false ? CBZ.fitoutSiteAt(p.x, p.z) : null;
      return s && !isSiteDown(s) && (s.dist = footDist(s, p.x, p.z)) <= 1.2 && stands(s.b.group) ? s : null;       // (or its parcel is not back in the world)
    };
    let s = here(); const inside = function (x, z) { return footDist(s, x, z) < 0.6; };
    let any = CBZ.batchRoomNow ? CBZ.batchRoomNow(p, s && inside, s && s.b.FH) : false;
    if (any && !s && (s = here())) CBZ.batchRoomNow(p, inside, s.b.FH);          // (a house is known here from when it is first furnished)
    const k = s ? floorIndexOf(s.b, p.y - (s.wy || 0)) : 0;
    if (s && s.floors[k] && !s.live[k]) {
      if (JOB && JOB.s === s && JOB.k === k) JOB.J.finish(); else { if (JOB && JOB.s === s) dropJob(); buildFloor(s, k); }
      if (LIVE.indexOf(s) < 0) LIVE.push(s);
    }
    const L = s ? s.live[k] || null : null;                       // (no house known here: a home without a fit-out, or one that is still coming)
    for (let i = 0; i < PARTS.length; i++) if (PARTS[i].now) try { PARTS[i].now(p, s && s.b, s && s.lot, k, L); } catch (e) { console.error("[room at once]", e); }
    if (s && CBZ.cityStaffHere) try { CBZ.cityStaffHere(p, inside, CBZ.isMobileDevice ? 250 : 180); } catch (e) { console.error("[its people]", e); }
    if (L) { L.ready = true; showGlass(s, k, true, true); }
    scanT = 0; HERE.n++; HERE.ms = Math.round(performance.now() - t0); HERE.last = s ? (s.lot && s.lot.kind || "house") + " " + k : any ? "house" : null;
    return !!s;
  };
  /* (98.5: after whatever moved him in this step, before the rooms are packed out at 99.9 and the picture. First the parcels
     he stands on, core/citystream.js; should his house still not stand, it is asked for ten times in forty steps, while he
     is there.) */
  const SET = { x: NaN, z: NaN, ax: 0, az: 0, left: 0, step: 0, dead: false };
  CBZ.onUpdate(98.5, function () {
    const g = CBZ.game, P = CBZ.player; if (!P || !P.pos || !g || g.mode !== "city" || g.state !== "playing") { SET.x = NaN; SET.left = 0; return; }
    const x = P.pos.x, z = P.pos.z;
    // (a seat in an airliner goes ten metres a step too, and thirty in a slow one: that is a way, not a cut)
    const gone = Math.abs(x - SET.x) + Math.abs(z - SET.z), woke = SET.dead && !P.dead,           // (he died upstairs in his own house, and wakes at its door)
      cut = woke || !(gone < 25) && !(SET.step > 2 && gone < SET.step * 12); SET.step = cut ? 0 : gone; SET.dead = !!P.dead;
    if (cut && !P._aircraft && !P.driving) {
      SET.left = 40; SET.ax = x; SET.az = z; const t = performance.now();
      if (CBZ.streamEnsurePoint) try { CBZ.streamEnsurePoint(x, z, 14, 700); } catch (e) { console.error("[the ground under him]", e); }
      if (CBZ.farcullCut) CBZ.farcullCut();                         // (what was put away for the distance: core/farcull.js)
      HERE.world = Math.round(performance.now() - t);
    }
    SET.x = x; SET.z = z;
    if (!SET.left || --SET.left % 4 !== 3) return;
    if (P.dead || Math.abs(x - SET.ax) + Math.abs(z - SET.az) > 3 || CBZ.roomHere()) SET.left = 0;
  });

  /* ---- WHO IS NEXT ----------------------------------------------------------
     Four times a second: which houses stand round him or will in the next two and a half seconds, by when he is there. One
     floor is made at a time, in the pieces core/loop.js takes up after the step; the nearest in time first, and if he is at
     its door before it is done it gets as much of the frame as a frame can give. A floor that is whole (its fit-out, its
     goods, its keeper: whoever else has a part in it says so, CBZ.roomPart) has its glass cleared. */
  // HE IS ON HIS WAY to a floor of this house (a lift he rides in: city/elevators.js): it is made before his own ones
  CBZ.fitoutSoon = function (b, y) { const s = b && SITES.get(siteKey(b)); if (!s) return; s.goal = floorIndexOf(s.b, y || 0); s.goalAt = performance.now(); scanT = 0; };
  let scanT = 0, JOB = null, was = null;
  if (!CBZ.roomGoal) { CBZ.roomGoal = { b: null, g: null, eta: 1e9, press: 0 }; CBZ.roomIsGoal = function () { return false; }; CBZ.roomRank = function () { return null; }; CBZ.roomPace = function () { return 4; }; }      // (a page without the windows' paintings: the lab)
  const PARTS = CBZ.roomParts || [];              // (city/interiorlight.js roomPart)
  // (whoever works or lives there and is in at this hour: city/citystaff.js puts two a round)
  if (CBZ.roomPart) CBZ.roomPart(function (b, lot, k, L) {      // (at once: CBZ.cityStaffHere, in roomHere)
    if (L.posts) for (const p of L.posts) if (!p.ped && !p.lost && p.fails < 3 && p.alive(p)) return true;
    return false;
  });
  if (CBZ.roomPart) CBZ.roomPart(function (b, lot, k) { return k === 0 && CBZ.batchRoomDue && CBZ.batchRoomDue(b) ? 2 : false; });
  function dropJob() { const j = JOB; if (!j) return; JOB = null; j.J.drop(); try { j.it.return(); } catch (e) {} if (j.s.half) letGoHalf(j.s); }
  function make(s, k) {
    const it = floorSteps(s, k, CBZ.isMobileDevice ? 1.2 : 0.8), run = CBZ.inPieces;
    if (!run) { let r; while (!(r = it.next()).done) { /* no loop to give it to */ } return; }
    s.worked = 0;
    const j = JOB = { s: s, k: k, it: it, J: null, help: false };
    // (at the door, in the house or looking into a hole in its wall: now, before anybody's clothes; else what the step leaves over)
    j.J = run((function* () { try { yield* it; const L = s.live[k]; if (L && L.group && CBZ.readySteps) yield* CBZ.readySteps(L.group); } finally { if (JOB === j) JOB = null; scanT = 0; } })(), { name: "rooms", soon: !!(s.broke && s.broke[k]), near: true, ms: function () { return s.broke && s.broke[k] && s.eye < 30 ? 9 : j.help ? CBZ.roomPace(GS ? GS.b : s.b, GS ? GS.near : s.near) : CBZ.roomPace(s.b, s.near); } });       // (he looks into a hole: now)
    forward();
  }
  /* AND CALLED FORWARD AS HE COMES. It was put in the line once, forty metres off, behind every walker's clothes and every car
     that is wanted soon; those had used up the step, and it got nothing of it until the street was done: he stood in the shop
     by then. Its place is asked again at each look round. */
  function forward() {
    if (!JOB || !JOB.J) return;
    const s = JOB.s, r = JOB.help || s.dist <= 1.2 ? -1 : CBZ.roomRank(s.b, s.near); if (r != null) JOB.J.first(0, r);
  }
  /* ---- WHICH DOOR HE COMES TO FIRST (CBZ.roomGoal, city/interiorlight.js) ----
     On foot the one he walks towards, by when he is there and by how far his line passes from its door (the shops along his
     pavement are four metres to the side, the one he means is straight ahead); standing, the one he looks at; at the wheel nothing while he drives
     by, but when he brakes the one where he will stop, with the time he needs to get out. Only a house whose ground floor is
     not whole yet: when it is, it is the next one's turn. */
  let GS = null, lastDrop = -1e9;
  const AIM = { px: 0, pz: 0, vx: 0, vz: 0, v: 0, car: false, miss: 0, sx: 0, sz: 0, st: -1, lx: 0, lz: 0 };
  function unready(s) { const f = s.floors[0]; if (!f || !(PLANS[f.prog] || f.prog === "base")) return false; const L = s.live[0]; return !L || !L.empty && !L.ready; }
  function timeTo(s) {
    const b = s.b, d0 = b.localDoor, a = +b.frameYaw || 0, c = Math.cos(a), n = Math.sin(a), lx = d0 ? d0.x : 0, lz = d0 ? d0.z : 0;
    const dx = s.wx + lx * c + lz * n, dz = s.wz - lx * n + lz * c;
    if (AIM.car) { if (AIM.st < 0) return 1e9; const q = Math.hypot(dx - AIM.sx, dz - AIM.sz); return q > 30 ? 1e9 : AIM.st + 1.2 + q / 4; }
    const x = dx - AIM.px, z = dz - AIM.pz, d = Math.hypot(x, z); AIM.miss = 0; if (d < 0.8) return 0;
    if (AIM.v > 0.7) { const w = (AIM.vx * x + AIM.vz * z) / (d * AIM.v); AIM.miss = d * Math.sqrt(Math.max(0, 1 - w * w)); return w < 0.35 ? (d < 3 ? 3 : 1e9) : d / (AIM.v * w); }
    const w = (AIM.lx * x + AIM.lz * z) / d; return w < 0.5 && d > 5 ? 1e9 : 1 + d / 4 * (2 - w);
  }
  function aim(px, pz, vx, vz, v, T, car, near) {
    AIM.px = px; AIM.pz = pz; AIM.vx = vx; AIM.vz = vz; AIM.car = car;
    const a = (AIM.v - v) / Math.max(0.05, T), e = CBZ.camera && CBZ.camera.matrixWorld.elements; AIM.v = v; AIM.st = -1;
    if (car) { const t = v < 2 ? 0 : a > 1.2 && v < 24 ? v / a : -1; AIM.st = t; if (t >= 0) { AIM.sx = px + vx * t / 2; AIM.sz = pz + vz * t / 2; } }
    if (e) { const l = Math.hypot(e[8], e[10]) || 1; AIM.lx = -e[8] / l; AIM.lz = -e[10] / l; }
    let best = null, bt = 0, bp = 1e9, was = 1e9, wp = 1e9; const home = near.find(function (s) { return s.dist <= 1.2; });       // (in a house there is no other to make for)
    for (const s of near) { if (home && s !== home || !unready(s)) continue; const t = home ? 0 : timeTo(s); if (t > 14) continue; if (!home && s.near >= R_MAKE && !car && (v < 2.5 || AIM.miss > 3)) continue; const p = home ? 0 : (t + 2) * (1 + AIM.miss); if (s === GS) { was = t; wp = p; } if (p < bp) { bp = p; bt = t; best = s; } }
    if (GS && was < 1e9 && bp > wp * 0.7) { best = GS; bt = was; }               // (two doors side by side: not one and then the other)
    GS = best; const G = CBZ.roomGoal; G.b = GS ? GS.b : null; G.g = GS ? GS.b.group || null : null; G.eta = GS ? bt : 1e9;
  }
  /* THE ROOM BEHIND A STREET DOOR, for the door (city/buildings.js): 1 it stands, whole; 0 it is being made; -1 none of ours. */
  const DOORS = new WeakMap();
  function behind(dr) {
    const q = DOORS.get(dr), now = performance.now(); if (q && (q.s ? SITES.get(q.s.key) === q.s && q.b === q.s.b : now - q.t < 3000)) return q.s;
    filed();
    const gx = Math.floor(dr.wx / 48), gz = Math.floor(dr.wz / 48); let s = null, bd = 0.9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const r of GRID.get((gx + i) + "," + (gz + j)) || NONE) { const d = footDist(r, dr.wx, dr.wz); if (d < bd) { bd = d; s = r; } }
    DOORS.set(dr, { s: s, b: s && s.b, t: now }); return s;
  }
  CBZ.roomAtDoor = function (dr) {
    if (CFG.FITOUT === false || dr.doorY != null) return -1;
    const hall = CBZ.casinoHall ? CBZ.casinoHall(dr.wx, dr.wz) : -1; if (hall >= 0) return hall;
    const s = behind(dr), f = s && s.floors[0]; if (!f || !(PLANS[f.prog] || f.prog === "base") || isSiteDown(s)) return -1;
    const L = s.live[0]; return L && L.empty ? -1 : L && whole(s, 0) ? 1 : 0;
  };
  // (he has his hand on it: the room has the most of each step a step can give)
  CBZ.roomPress = function (dr) {
    const s = behind(dr), G = CBZ.roomGoal; if (!s || !unready(s)) return;
    if (GS !== s) { GS = s; G.b = s.b; G.g = s.b.group || null; scanT = 0; }
    G.eta = 0; G.press = performance.now() + 250; if (JOB && JOB.s === s) forward();
  };
  function whole(s, k) {
    const L = s.live[k]; if (!L) return false; if (L.empty || L.ready) return true;
    if (JOB && JOB.s === s && JOB.k === k) return false;                 // (its programs and pictures are on their way)
    // (2: it will come, however long it takes; true: he has four seconds)
    for (let i = 0, late = performance.now() - L.at > (s.eye < 12 ? 1200 : 4000); i < PARTS.length; i++) { let due = false; try { due = PARTS[i](s.b, s.lot, k, L); } catch (e) {} if (due === 2 || due && !late) return false; }
    if (L.group && CBZ.groupLinked && performance.now() - L.at < 4000 && !CBZ.groupLinked(L.group)) return false;        // (or its walls stand and its shelves are left out of the picture)
    return (L.ready = true);
  }
  const _fitCand = [], _aimCand = [];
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
        if (s.near < R_AIM && !isSiteDown(s)) { _aimCand.push(s); if (s.near < R_MAKE) _fitCand.push(s); }
      }
    }
    if (fast || P.dead) { GS = null; CBZ.roomGoal.b = CBZ.roomGoal.g = null; CBZ.roomGoal.eta = 1e9; AIM.v = v; } else aim(px, pz, vx, vz, v, T, !!P.driving, _aimCand); _aimCand.length = 0;
    _fitCand.sort(_cmpFitDist);
    if (GS) { const i = _fitCand.indexOf(GS); if (i) { if (i > 0) _fitCand.splice(i, 1); _fitCand.unshift(GS); } }        // (the one he is making for, then the nearest)
    if (_fitCand.length > MAX_SITES) _fitCand.length = MAX_SITES;
    // gone: past the painting's return, never within it (unless the house is down)
    for (let i = LIVE.length - 1; i >= 0; i--) {
      const s = LIVE[i]; if (_fitCand.indexOf(s) >= 0) continue;
      s.dist = footDist(s, px, pz); s.eye = Math.min(s.dist, Math.hypot(footDist(s, ex, ez), Math.max(0, ey - (s.wy || 0) - 9))); s.near = s.eye;
      if (isSiteDown(s) || s.eye > (LIVE.length > MAX_SITES ? VEIL.far + 1 : s.early ? R_AIM + 10 : R_OUT)) freeSite(s);        // (early: begun while he ran at it from afar, and not let go of again before he is there)
    }
    if (!LIVE.length && PEOPLE.opened) disposeAll();
    const still = fast || P.dead || (P._phys && P._phys.air) || (CBZ.collapse && CBZ.collapse.stats && CBZ.collapse.stats().bodies > 0);       // (nothing is begun while he lies on the ground or a tower comes down)
    let next = null, hole = null;
    // (no room for it: whichever is farthest and not done, or stands behind his back, makes way; never one more than there may be)
    if (GS && !still && LIVE.length >= MAX_SITES && LIVE.indexOf(GS) < 0) {
      let far = null; for (const s of LIVE) if (s.dist > 7 && !(s.broke) && (s.clear[0] !== true || (s.wx - ex) * AIM.lx + (s.wz - ez) * AIM.lz < -Math.hypot(s.b.w, s.b.d)) && (!far || s.eye > far.eye)) far = s;
      if (far) freeSite(far);
    }
    for (let i = 0; i < _fitCand.length; i++) {
      const s = _fitCand[i];
      const inside = s.dist <= 1.2, kp = inside ? floorIndexOf(s.b, py - (s.wy || 0)) : 0;
      if (s.near < R_MAKE) s.early = false; else if (s === GS) s.early = true;
      if (LIVE.indexOf(s) < 0) {
        if (still || LIVE.length >= MAX_SITES) continue;
        LIVE.push(s);
        if (s.floors[0] && (PLANS[s.floors[0].prog] || s.floors[0].prog === "base")) { s.clear[0] = null; showGlass(s, 0, false, true); }       // (a shop's panes thin by themselves: not before this room is whole)
      }
      // floors to hold: his, one up and one down; from the street the ground floor, what a broken window looks into, and the
      // storey he is level with (a ladder, a fire escape, the roof over the road)
      if (s.broke && !hole) for (const kk in s.broke) if (!s.live[kk]) { hole = { s: s, k: +kk }; break; }
      const goal = inside && s.goal != null && performance.now() - s.goalAt < 20000 ? s.goal : -1;
      if (inside) for (const kk in s.live) if (Math.abs(+kk - kp) > FLOOR_SPAN + 1 && +kk !== goal && !(s.broke && s.broke[kk])) freeFloor(s, +kk);
      if (goal >= 0 && s.floors[goal] && !s.live[goal] && !(JOB && JOB.s === s && JOB.k === goal)) { if (JOB) dropJob(); next = { s: s, k: goal }; }
      if (!still && !next) for (let d = 0; d <= (inside ? 2 * FLOOR_SPAN : 0); d++) {
        const k = kp + (d & 1 ? (d + 1) / 2 : -d / 2);
        if (k >= 0 && s.floors[k] && !s.live[k] && !(JOB && JOB.s === s && JOB.k === k)) { next = { s: s, k: k }; break; }
      }
      // (and what this storey looks down into through a well in its floor)
      const sees = inside && !still && !next && s.floors[kp] && s.floors[kp].info && s.floors[kp].info.sees;
      if (sees) for (const k of sees) if (s.floors[k] && !s.live[k] && !(JOB && JOB.s === s && JOB.k === k)) { next = { s: s, k: k }; break; }
      if (!still && !next && !inside && s.eye < 14 && Math.max(ey, py) - (s.wy || 0) > floorTopOf(s.b, 1)) {
        const k = floorIndexOf(s.b, Math.max(ey, py) - 1.2 - (s.wy || 0));
        if (k > 0 && s.floors[k] && !s.live[k] && !(JOB && JOB.s === s && JOB.k === k)) next = { s: s, k: k };
      }
    }
    if (JOB && isSiteDown(JOB.s)) dropJob();
    /* Another house is in hand and he is making for this one: what is nearly done is done first, at this one's pace; what is
       not is let go of, at most once in three seconds (each time its corners are garbage). */
    if (JOB && GS && JOB.s !== GS && next && next.s === GS && CBZ.roomGoal.eta < 9 && !(JOB.s.broke && JOB.s.broke[JOB.k]) && JOB.s.dist > 1.2) {
      const now = performance.now(), nearly = JOB.s.live[JOB.k] || JOB.s.worked > (STATS.meanMs || 120) * 0.6;
      if (nearly || now - lastDrop < 3000) JOB.help = true; else { lastDrop = now; dropJob(); }
    } else if (JOB) JOB.help = false;
    if (hole && !(JOB && (JOB.s.broke && JOB.s.broke[JOB.k] || JOB.s.dist <= 1.2))) { if (JOB) dropJob(); next = hole; }
    if (next && !JOB) make(next.s, next.k); else forward();
    let nl = 0;
    for (let i = 0; i < LIVE.length; i++) {
      const s = LIVE[i], inside = s.dist <= 1.2;
      // drawn where one can look in: from inside, at the door, through a pane that is not its painting
      const see = inside || s.eye < 7 || s.eye < VEIL.far + 2 && (!CBZ.roomGlass || !!s.b.frameYaw || CBZ.roomGlass(s.b, ex, ez) || CBZ.roomGlass(s.b, px, pz));
      for (const kk in s.live) {
        const L = s.live[kk]; nl++;
        if (L.empty) continue;
        // (a storey nobody is on is drawn once a window of it is open: till then its panes are its painting)
        const upper = +kk > 0 && !inside && !s.clear[kk], look = see && (!upper || !!(s.broke && s.broke[kk]));
        if (L.group.visible !== look) L.group.visible = look;
        if (L.unposted && PEOPLE.live < PEOPLE_MAX) postPeople(s, +kk, L.unposted, L);
        if (s.broke && s.broke[kk] && whole(s, +kk)) holes(s, +kk, true);
        if (!upper && !s.clear[kk] && whole(s, +kk)) showGlass(s, +kk, true, s.eye > VEIL.far + 1);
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
        if (s.b.openFront && k === 0 || s.broke && s.broke[k]) return false;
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
