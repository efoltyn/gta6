/* ============================================================
   city/facades/mainstreet.js — "Main Street": the one- and two-storey
   small-town shop building, c. 1880-1930, and its western false-front
   cousin.

   WHAT IT IS. The building on every small-town main street (Longstreth,
   "The Buildings of Main Street": the one-part and two-part commercial
   block; NPS Preservation Brief 11, historic storefronts; HABS photographs
   of Bodie, Virginia City and South Pass City for the false fronts):
     - a shop front on the ground storey. That is the HOST's: buildings.js
       glazes it between piers, hangs the fascia and the awnings, and keeps
       every grammar box out of it (shellKeepClear). This grammar dresses
       the two corner piers that frame it and everything over it.
     - a FRONT taller than the building behind it: a brick parapet with a
       cornice and a name panel, or a board false front 1.5-2.5 m over the
       roof so a one-room store looks like a block. It RETURNS a short way
       down each side, so it is a wall and not a cardboard cut-out.
     - side walls with few windows (they faced the next building), and the
       side parapet stepping down toward the back on the brick blocks.
     - a back wall where the deliveries came in: a steel door on a step
       under a hood and a lamp, downpipes from the roof with hopper heads,
       small barred windows.

   THE NUMBERS.
     corner piers  0.4-0.66 m wide (inside the shop front's 0.7 m margin),
                   0.1-0.18 m proud.
     front         its flat top 1-2.5 m over the roof, a stepped, gabled or
                   raised centre to 3 m at most; returns 0.8-1.4 m down the
                   sides.
     cornice       pressed metal 0.5-0.6 m tall, 0.45-0.5 m projection on
                   brackets; corbelled brick 0.65 m, 0.4 m; a frame cornice
                   on scroll brackets on the board fronts.
     walls         brick (reds, buffs), painted brick and render (cream,
                   sage, rose, blue-grey, ochre), boards, adobe render:
                   picked per building by position hash, weighted by the
                   town's flavour (city/settlements.js FLAVORS).
     depth         nothing stands more than 0.55 m proud of a wall, so a
                   town shell keeps its size on its lot (buildings.js
                   fitShell) and the 1.5 m alley between two rows stays open.

   THE WALL COLOUR IS THE SHELL'S. The host draws its own wall where a
   grammar may not (the piers between the shop windows, the header band),
   in the shell's colour, so this grammar's walls are ctx.color too.
   CBZ.mainstreetWall tells a town what colour a lot's shell should be, so
   a street is many colours and the shop front matches the front above it.

   THE COVERED WALK, the painted board and the pitched roof behind a false
   front are the parts in facades/townfronts.js, built only where the spec
   asks for them and says `front: true` (the shell then stands back far enough
   and hangs no board or awning of its own over them).

   spec: { style: "mainstreet", flavor: "desert" | "snow" | ... (the
   town's settlement flavour, towngen.js), material: "brick" | "painted" |
   "timber" | "adobe" | "stone" (optional: forces the wall kind) }
   and from a town that chooses front by front (src/frontier/towns.js):
   front, trim, corn, frame, shape, lift (0..1), walk { d, kind }, sign
   { bg, fg, face }, form "gable" (the roof behind a false front), roof, iron
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  // ---- what a town builds its shops of, by flavour -------------------------
  const KINDS = {
    generic:  [["brick", 0.55], ["painted", 0.40], ["timber", 0.05]],
    farmland: [["brick", 0.50], ["painted", 0.35], ["timber", 0.15]],
    desert:   [["timber", 0.45], ["adobe", 0.35], ["brick", 0.20]],
    snow:     [["timber", 0.55], ["brick", 0.30], ["painted", 0.15]],
    forest:   [["timber", 0.65], ["brick", 0.20], ["painted", 0.15]],
    port:     [["painted", 0.45], ["brick", 0.35], ["timber", 0.20]],
    fishing:  [["timber", 0.65], ["painted", 0.25], ["brick", 0.10]],
    highland: [["painted", 0.75], ["adobe", 0.15], ["brick", 0.10]],
    hillkingdom: [["adobe", 0.85], ["painted", 0.15]],
    factory:  [["brick", 0.80], ["painted", 0.20]],
    finance:  [["brick", 0.45], ["painted", 0.55]],
    neon:     [["painted", 0.70], ["brick", 0.30]],
    village:  [["adobe", 0.80], ["painted", 0.20]],
  };
  const WALLS = {
    brick:   [0x8a3b26, 0x7d3624, 0x9a4a30, 0x6e3a2a, 0x8c5a3c, 0xb08a5c, 0xc2a477],
    painted: [0xd9cba3, 0x93a184, 0xc0857a, 0x8296a3, 0xc49a4a, 0xd8c27a, 0xe0dccf, 0xb4654a],
    timber:  [0x8d8678, 0x8e3a2c, 0xb98d45, 0xdcd6c6, 0x7f8c6c, 0x6f8190, 0x6b4a32, 0xc0a050],
    adobe:   [0xb98a5e, 0xc79a7a, 0xd2b48c, 0xc99b5c, 0xe3d9c2, 0xa8765a],
    stone:   [0xc9bfa8, 0xb8b0a0, 0xd8cfb8, 0xa79c8a],
  };
  // a desert's boards are sun-bleached, a mountain town's freshly painted, a
  // fishing town's in what is left of the boats' paint
  const TIMBER_BY = {
    desert: [0x8d8678, 0x9a8f7c, 0x8e3a2c, 0xb98d45, 0xdcd6c6, 0x7a6a58],
    snow:   [0x8e3a2c, 0xc0a050, 0x6f8190, 0x7f8c6c, 0xdcd6c6, 0x6b4a32, 0x3f5a4a],
    fishing: [0xe4e1d6, 0x4f7f8c, 0x9c3b30, 0xd2a843, 0x8fb0b4, 0x3c5f70, 0xc7cdc6],
  };

  // a highland town paints its fronts strong, every shop its own
  const PAINTED_BY = {
    highland: [0x3f9c97, 0xd9694a, 0xe2b33c, 0x5f9bc4, 0xe6dcc0, 0xc7607a, 0x6fa35a, 0xb5583a],
  };

  function weighted(r, list) {
    let tot = 0;
    for (const e of list) tot += e[1];
    r *= tot;
    for (const e of list) { r -= e[1]; if (r < 0) return e[0]; }
    return list[list.length - 1][0];
  }
  function flavourOf(spec) { const f = spec && spec.flavor; return KINDS[f] ? f : "generic"; }
  function kindOf(h, fl) { return weighted(h(0x3a51), KINDS[fl] || KINDS.generic); }
  function wallOf(h, kind, fl) {
    const p = (kind === "timber" && TIMBER_BY[fl]) || (kind === "painted" && PAINTED_BY[fl]) || WALLS[kind] || WALLS.brick;
    return p[Math.min(p.length - 1, (h(0x3a52) * p.length) | 0)];
  }

  /* THE SHELL'S COLOUR for a main-street lot at (x, z): the shell origin the
     building will be made at, so this hash is the grammar's ctx.hash. A town
     paints the shell with it (towngen.js); the grammar then clads in it. */
  CBZ.mainstreetWall = function (x, z, flavor, material) {
    const h = function (s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.42; };
    const fl = KINDS[flavor] ? flavor : "generic";
    const kind = WALLS[material] ? material : kindOf(h, fl);
    return wallOf(h, kind, fl);
  };

  /* HOW MUCH WINDOW A STOREY NEEDS. facade_openings.js FO.scan forces a
     window every 3.1 m on any storey of a face whose openings add up to
     less than 55% of that rhythm (1.1 m windows), so a side wall with one
     or two small windows would get a row of forced ones over it. The side
     and back walls here carry just enough window width that the rule does
     not fire, in fewer, smaller windows.
     HARNESS TRAP: these numbers copy FO.scan's fallback (winW 1.1, pitch
     3.1, 55%, the 0.45 m corner margin); if that rule changes, change this. */
  function glassFloor(span) {
    const s = span - 0.9;
    if (s <= 1.4) return 0;
    const want = Math.max(1, Math.floor((s + 3.1 - 1.1) / 3.1));
    return want * 1.1 * 0.55 + 0.2;
  }

  // THE PAINTED WALL ADVERTISEMENTS: two lines, the lime they are painted on,
  // the paint. One sheet for all of them (two across, four down), made when the
  // first is painted; half the size on a phone.
  const ADS = [["HARDWARE", "PAINT \u00b7 TOOLS \u00b7 ROPE", 0xcfc6b0, 0x8a4a3a], ["FEED & SEED", "GRAIN BY THE SACK", 0xd6cfbf, 0x5a6a50],
    ["HOTEL", "ROOMS BY THE DAY", 0xc9bfa6, 0x4a5058], ["CHERRY SODA", "ICE COLD", 0xd6cfbf, 0x94423a],
    ["BREAD", "BAKED EVERY MORNING", 0xcfc6b0, 0x6a4a34], ["DRY GOODS", "BOOTS \u00b7 SHIRTS \u00b7 CLOTH", 0xc9bfa6, 0x4a5a66],
    ["FURNITURE", "MADE TO LAST", 0xcfc6b0, 0x5a4438], ["WATCH REPAIR", "WHILE YOU WAIT", 0xd6cfbf, 0x45504c]];
  let adMat = null;
  function adPaint() {
    if (adMat) return adMat;
    const THREE = window.THREE, W = CBZ.facadeLite && CBZ.facadeLite() ? 256 : 512, h = W / 2, c = document.createElement("canvas");
    c.width = W * 2; c.height = h * 4;
    const x = c.getContext("2d"), css = function (n) { return "#" + ("000000" + n.toString(16)).slice(-6); };
    let s = 7919; const rnd = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    ADS.forEach(function (ad, k) {
      const X = (k % 2) * W, Y = (k >> 1) * h;
      const line = function (text, y, size) { do { x.font = "700 " + size + "px Georgia, 'Times New Roman', serif"; size -= 2; } while (x.measureText(text).width > W * 0.84 && size > 8); x.fillText(text, X + W / 2, Y + y); };
      x.save(); x.beginPath(); x.rect(X, Y, W, h); x.clip();
      x.fillStyle = css(ad[2]); x.fillRect(X, Y, W, h);
      x.fillStyle = css(ad[3]); x.textAlign = "center"; x.textBaseline = "middle";
      x.fillRect(X + W * 0.04, Y + h * 0.07, W * 0.92, h * 0.025); x.fillRect(X + W * 0.04, Y + h * 0.905, W * 0.92, h * 0.025);
      line(ad[0], h * 0.42, h * 0.42); line(ad[1], h * 0.76, h * 0.17);
      // the weather: the lime shows through in runs, top to bottom
      x.fillStyle = css(ad[2]);
      for (let i = 0; i < 46; i++) { x.globalAlpha = 0.12 + 0.3 * rnd(); x.fillRect(X + rnd() * W, Y + rnd() * h * 0.7, W * (0.002 + 0.008 * rnd()), h * (0.1 + 0.5 * rnd())); }
      x.restore();
    });
    const t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4; t._shared = true;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    adMat = new THREE.MeshLambertMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }); adMat._shared = true; adMat.name = "wall-ads";
    return adMat;
  }

  CBZ.registerFacade("mainstreet", {
    label: "Main Street",
    // what most of them are (city/collapse.js MATERIALS); the board fronts
    // are frame buildings, which the registry cannot say per building
    structure: "brick",
    crownsRoof: true,
    // the shop door is the host's, in its shop front (no masonry doorcase)
    ownDoor: true,
    maxStoreys: 3,
    window: "sash",
    build: function (ctx, F, spec) {
      const FH = ctx.FH, ST = Math.max(1, ctx.storeys | 0), rTop = ctx.rTop;
      const H = ctx.hash, lite = !!ctx.lite;
      const fl = flavourOf(spec);
      const kind = spec && WALLS[spec.material] ? spec.material : kindOf(H, fl);
      const WALL = ctx.color;
      const df = F.face(ctx, ctx.doorSide);
      const bf = F.face(ctx, ctx.doorSide ^ 1);
      const flanks = F.flanks(ctx).filter(function (f) { return f.s !== bf.s; });
      const pick = function (s, list) { return list[Math.min(list.length - 1, (H(s) * list.length) | 0)]; };
      const lerp = function (a, b, t) { return a + (b - a) * t; };

      const PSK = 0.1;      // the skin over the shell wall (hides the host's coping and corner posts)
      const PIN = 0.46;     // a parapet reaches this far back over the shell's own (WT 0.4)
      const CAP = 0.1;      // coping
      const pp = Math.max(0.3, ctx.pp || 0.8);

      // ---- one box: face f, tangent t0..t1, height y0..y1, n0..n1 off the wall
      function B(f, t0, t1, y0, y1, n0, n1, col) {
        if (!(t1 - t0 > 0.004) || !(y1 - y0 > 0.004) || !(n1 - n0 > 0.004)) return;
        F.box(ctx, f, (t0 + t1) / 2, (y0 + y1) / 2, t1 - t0, y1 - y0, n1 - n0, col, n0);
      }
      // ...on a side wall, `a` metres back from the front wall's plane
      const tF = function (f, a) { return df.out * f.span / 2 - df.out * a; };
      function BF(f, a0, a1, y0, y1, n0, n1, col) {
        const ta = tF(f, a0), tb = tF(f, a1);
        B(f, Math.min(ta, tb), Math.max(ta, tb), y0, y1, n0, n1, col);
      }
      // a point on face f, n off the wall, in building-local x/z
      const at = function (f, t, n) {
        const nn = f.out * (f.halfN + n);
        return f.horiz ? { x: t, z: nn } : { x: nn, z: t };
      };

      // ============================================================
      //  THE PALETTE
      // ============================================================
      const K = {
        brick:   { pier: 0.62, pierP: 0.16, ret: [0.9, 1.4], lift1: [1.7, 2.4], lift2: [1.0, 1.5] },
        painted: { pier: 0.58, pierP: 0.14, ret: [0.9, 1.3], lift1: [1.6, 2.3], lift2: [1.0, 1.45] },
        timber:  { pier: 0.44, pierP: 0.12, ret: [0.8, 1.1], lift1: [2.0, 2.5], lift2: [1.4, 1.9] },
        adobe:   { pier: 0.66, pierP: 0.18, ret: [1.0, 1.5], lift1: [1.4, 2.1], lift2: [1.0, 1.5] },
        stone:   { pier: 0.66, pierP: 0.2, ret: [1.0, 1.4], lift1: [1.6, 2.2], lift2: [1.0, 1.5] },
      }[kind];
      /* FEW COLOURS. Every distinct colour is its own material bucket once
         the city is batched, so a building uses its wall, a dark (WD) and,
         on brick, a light (WL) shade of it, and everything else comes from
         small fixed pools that a whole town shares. */
      const lumOf = function (c) { return (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255; };
      const WD = F.shade(WALL, 0.66), WL = F.shade(WALL, 1.12);
      const IRON = 0x2f3236, STEEL = 0x8a8d90, WOOD = 0x5a4030;
      let TRIM, TD, CORN, CD, FRAME, BASEC, COPE, cornKind, shape;
      if (kind === "brick") {
        TRIM = pick(0x3b01, [0xcfc6b0, 0xbfb39a, 0xd6cfbf, 0xb9ab8e]);
        TD = F.shade(TRIM, 0.8); COPE = TRIM; BASEC = TD;
        cornKind = H(0x3b02) < 0.5 ? "metal" : "corbel";
        CORN = cornKind === "metal" ? pick(0x3b03, [0x3a463e, 0x4f4b44, 0xd8cfb8, 0x6b6357, 0x5a2a22]) : WL;
        CD = cornKind === "metal" ? F.shade(CORN, 0.6) : WD;
        FRAME = pick(0x3b04, [0xe6e1d4, 0x2f3a33, 0x5a2a22, 0x1f2326]);
        shape = weighted(H(0x3b05), [["flat", 0.3], ["stepped", 0.3], ["pediment", 0.25], ["panel", 0.15]]);
      } else if (kind === "painted") {
        TRIM = lumOf(WALL) > 0.7 ? pick(0x3b01, [0x3a463e, 0x5a2a22, 0x4a5a6a]) : pick(0x3b01, [0xece6d6, 0xe2d8bf]);
        TD = F.shade(TRIM, 0.8); COPE = TRIM; BASEC = WD;
        cornKind = "metal";
        CORN = H(0x3b03) < 0.5 ? TRIM : WD;
        CD = CORN === TRIM ? F.shade(TRIM, 0.6) : IRON;
        FRAME = pick(0x3b04, [0xe6e1d4, 0x2f3a33, 0x1f2326, TRIM]);
        shape = weighted(H(0x3b05), [["flat", 0.3], ["stepped", 0.25], ["pediment", 0.3], ["panel", 0.15]]);
      } else if (kind === "timber") {
        TRIM = lumOf(WALL) > 0.68 ? WD : pick(0x3b01, [0xece6d6, 0xd9cba3, WD]);
        TD = TRIM === WD ? IRON : F.shade(TRIM, 0.8); COPE = TRIM; BASEC = WD; CORN = TRIM;
        CD = TRIM === WD ? IRON : F.shade(TRIM, 0.6);
        cornKind = "board";
        FRAME = pick(0x3b04, [0xe6e1d4, TRIM, 0x2f3a33]);
        shape = weighted(H(0x3b05), [["square", 0.35], ["stepped", 0.25], ["gable", 0.2], ["crest", 0.2]]);
      } else if (kind === "stone") {
        TRIM = WL; TD = F.shade(WALL, 0.84); COPE = WL; BASEC = TD; CORN = WL; CD = WD;
        cornKind = "metal";
        FRAME = pick(0x3b04, [0x2f3a33, 0x1f2326, 0x4a3a2e]);
        shape = weighted(H(0x3b05), [["balustrade", 0.4], ["pediment", 0.35], ["flat", 0.25]]);
      } else {
        TRIM = pick(0x3b01, [0xe8dcc4, 0xdccbb0, 0xeae2d2]); TD = WD; COPE = TRIM; BASEC = WD; CORN = TRIM; CD = WD;
        cornKind = "none";
        FRAME = pick(0x3b04, [0x2f6f7f, 0x3a5a7a, 0x6b4a2e, 0xe6e1d4]);
        shape = weighted(H(0x3b05), [["mission", 0.4], ["pueblo", 0.35], ["flat", 0.25]]);
      }
      const S0 = spec || {}, own = !!S0.front && !!CBZ.TOWN_PARTS, TP = CBZ.TOWN_PARTS, walk = own ? S0.walk || null : null;
      if (S0.trim != null) { if (COPE === TRIM) COPE = S0.trim; if (CORN === TRIM) CORN = S0.trim; TRIM = S0.trim; TD = F.shade(TRIM, 0.8); }
      if (S0.corn != null && cornKind === "metal") { CORN = S0.corn; CD = F.shade(CORN, 0.6); }
      if (S0.frame != null) FRAME = S0.frame;
      if (S0.shape) shape = S0.shape;
      const HB = own ? CBZ.HOUSE_PARTS.begin(ctx, F) : null, pitched = own && S0.form === "gable";
      // what the wall is made of, drawn over the boxes (facades/house_skin.js)
      const MATW = { brick: "brick", painted: "stucco", timber: H(0x3b60) < 0.55 ? "lap" : H(0x3b60) < 0.8 ? "batten" : "plank", adobe: "adobe", stone: shape === "balustrade" || shape === "pediment" ? "block" : "stone" }[kind];
      const face = function (f, y0, y1, holes, o) { if (HB) HB.skin(f, y0, y1, holes || [], WALL, PSK, Object.assign({ mat: MATW, cover: true, at: 0 }, o)); };
      if (HB && S0.wear != null) HB.wear = S0.wear;
      F.windowFrame(ctx, FRAME);
      // a frame building's and an adobe's windows are casements in a plain frame
      if (kind === "adobe") for (let s = 0; s < 4; s++) F.windowStyle(ctx, s, "*", "house");

      // ============================================================
      //  THE HEIGHTS OF THE FRONT
      // ============================================================
      const PW = K.pier, PP = K.pierP;
      const Yb = FH + 0.02;                    // over the shop front (its keep-clear ends at FH - 0.02)
      const span = df.span, half = span / 2;
      const hL = S0.lift != null ? S0.lift : H(0x3b10);
      const lift = ST === 1 ? lerp(K.lift1[0], K.lift1[1], hL) : lerp(K.lift2[0], K.lift2[1], hL);
      // always clear of the side parapets, whatever the shell's own parapet
      // is, and the peak of a stepped or gabled top no more than 3 m up
      const missionRise = lerp(0.5, 0.8, H(0x3b22));
      const RISE = { stepped: 0.9, pediment: 0.93, panel: 0.4, gable: 1.2, crest: 0.6, mission: missionRise + 0.08, pueblo: 0.86, balustrade: 0.9 }[shape] || 0;
      let Ytop = rTop + Math.min(2.5, Math.max(lift, pp + 0.75));
      Ytop = Math.min(Ytop, rTop + Math.max(pp + 0.75, 3.0 - RISE));
      const Ps = rTop + pp + 0.18;             // the side and back parapets: over the host's coping
      const R = Math.max(PIN + 0.35, lerp(K.ret[0], K.ret[1], H(0x3b11)));
      // the main cornice
      const Hc = cornKind === "metal" ? 0.58 : cornKind === "corbel" ? 0.66 : cornKind === "board" ? 0.56 : 0;
      const Pc = cornKind === "metal" ? 0.48 : cornKind === "corbel" ? 0.4 : cornKind === "board" ? 0.46 : 0;
      let Yc;
      if (cornKind === "board") Yc = Ytop - Hc;                          // a frame front ends in its cornice
      else if (ST >= 2) Yc = rTop - 0.3;                                  // the cornice on the roof line
      else Yc = Ytop - Hc - lerp(0.22, 0.45, H(0x3b12));                  // a parapet over it
      if (Hc && ST === 1 && Yc < Yb + 0.5) { Yc = Yb + 0.5; Ytop = Math.max(Ytop, Yc + Hc + (cornKind === "board" ? 0 : 0.22)); }
      if (Hc && ST >= 2 && Ytop < Yc + Hc + 0.3) Ytop = Yc + Hc + 0.3;

      // ============================================================
      //  1. THE FRONT
      // ============================================================
      // ---- the corner piers: the shop front's frame, grade to cornice ----
      const pierTop = Hc ? Yc + 0.02 : Ytop;
      const PIERC = kind === "timber" ? TRIM : WALL;
      for (const sg of [-1, 1]) {
        // round the corner, 2 cm proud of the side wall's skin (never in its plane)
        const o0 = sg < 0 ? -half - PSK - 0.02 : half - PW, o1 = sg < 0 ? -half + PW : half + PSK + 0.02;
        B(df, o0, o1, 0, pierTop, 0, PP, PIERC);
        // a base block (over the side's water table) and a cap at the shop front's head
        const b0 = sg < 0 ? -half - PSK - 0.07 : half - PW - 0.03, b1 = sg < 0 ? -half + PW + 0.03 : half + PSK + 0.07;
        B(df, b0, b1, 0, 0.52, 0, Math.max(PP + 0.04, PSK + 0.08), BASEC);
        B(df, b0, b1, FH - 0.26, FH + 0.02, 0, PP + 0.05, kind === "timber" ? TD : TRIM);
        if (kind === "adobe") B(df, o0 + 0.06, o1 - 0.06, pierTop, pierTop + 0.32, 0, PP - 0.02, PIERC);   // a buttress's rounded head
      }
      const inT0 = -half + PW, inT1 = half - PW;          // between the piers

      // ---- the upper storeys of a two-part block -------------------------
      const upWin = [];                                  // [{t0, t1, k, y0, y1}]
      if (ST >= 2) {
        const need = glassFloor(span);
        let n = Math.max(2, 2 * Math.round(span / 8.5));
        let ww = Math.max(1.1, Math.min(1.45, need / n + 0.02));
        while (n > 2 && n * (ww + 0.9) > span - 2 * PW) n -= 2;
        ww = Math.max(ww, Math.min(1.6, need / n + 0.02));
        const bays = F.bays(df, n, PW + 0.45);
        for (let k = 1; k < ST; k++) {
          const S = F.storey(ctx, k);
          const y1 = S.head - (kind === "adobe" ? 0.35 : 0.08);
          for (const b of bays) upWin.push({ t0: b.t - ww / 2, t1: b.t + ww / 2, k: k, y0: S.sill, y1: y1 });
        }
        F.cladAround(ctx, df, Yb, rTop, upWin, PSK, WALL, { over: 0 });
        face(df, Yb, rTop, upWin.map(function (w) { return Object.assign({ s: df.s }, w); }), { ext: 0 });
        for (const w of upWin) dressWindow(df, w.t0, w.t1, w.y0, w.y1, true);
      }

      // ---- the false front: one wall over the roof, with its returns -----
      const bodyLo = ST >= 2 ? rTop : Yb;
      B(df, -half - PSK, half + PSK, bodyLo, Ytop, -PIN, PSK, WALL);
      face(df, bodyLo, Ytop, null, { ext: PSK });
      // the shell's own wall round the shop's glass
      if (HB) HB.skin(df, 0, Yb, [], WALL, 0.003, { mat: MATW, cover: true, at: 0, t0: inT0, t1: inT1, foot: true });
      if (HB && kind !== "timber") for (const sg of [-1, 1]) HB.skin(df, 0.52, pierTop, [], WALL, PP, { mat: MATW, cover: true, at: 0, t0: sg < 0 ? -half - PSK - 0.02 : half - PW, t1: sg < 0 ? -half + PW : half + PSK + 0.02, foot: false, eave: false });
      for (const f of flanks) {
        BF(f, PIN, R, rTop, Ytop, -PIN, PSK, WALL);
        const ta = tF(f, -PSK), tb = tF(f, R); face(f, rTop, Ytop, null, { t0: Math.min(ta, tb), t1: Math.max(ta, tb) });
      }
      // the coping over the front and down the returns
      B(df, -half - PSK - 0.06, half + PSK + 0.06, Ytop, Ytop + CAP, -PIN - 0.05, PSK + 0.06, COPE);
      for (const f of flanks) BF(f, PIN + 0.05, R + 0.06, Ytop, Ytop + CAP, -PIN - 0.05, PSK + 0.06, COPE);

      // ---- over the shop front: the lintel course and a shop cornice -----
      if (!walk) B(df, inT0, inT1, Yb, Yb + 0.18, 0, PSK + 0.08, kind === "adobe" ? WD : TRIM);
      if (!walk && (ST >= 2 || kind === "timber")) {
        B(df, inT0 - 0.04, inT1 + 0.04, Yb + 0.18, Yb + 0.26, 0, PSK + 0.18, CD);
        B(df, inT0 - 0.08, inT1 + 0.08, Yb + 0.26, Yb + 0.38, 0, PSK + 0.26, CORN);
      }

      // ---- a two-part block's roof line where no cornice is: a plain band.
      // It also covers the host's own roofline belts (buildings.js MASSING
      // lays two, 0.14 and 0.22 m proud, on every face of a 2+ storey shell).
      const roofBand = !own && ST >= 2 && (cornKind === "board" || cornKind === "none");
      const BANDC = roofBand ? TRIM : CORN;
      if (roofBand) layer(rTop - 0.24, rTop + 0.24, 0.27, BANDC);

      // ---- the frieze: lap boards on a frame front, a name panel on masonry
      const fr0 = Yb + (ST >= 2 || kind === "timber" ? 0.38 : 0.18), fr1 = Hc ? Yc : Ytop;
      if (!own && kind === "timber" && !lite) {
        // only over the roof: on a two-part front they would cross the windows
        const l0 = ST >= 2 ? rTop + 0.3 : fr0 + 0.3;
        for (let y = l0; y < fr1 - 0.15; y += 0.32) B(df, inT0, inT1, y, y + 0.03, PSK, PSK + 0.02, WD);
      }
      if (!own && ST === 1 && (kind === "brick" || kind === "painted") && (shape === "panel" || fr1 - fr0 > 0.6)) {
        const pw = Math.min(span * 0.5, 6.5) / 2, py0 = fr0 + 0.14, py1 = fr1 - 0.12;
        if (py1 - py0 > 0.35) {
          const bc = TRIM, bw = 0.1;
          B(df, -pw, pw, py0, py0 + bw, PSK, PSK + 0.05, bc);
          B(df, -pw, pw, py1 - bw, py1, PSK, PSK + 0.05, bc);
          B(df, -pw, -pw + bw, py0 + bw, py1 - bw, PSK, PSK + 0.05, bc);
          B(df, pw - bw, pw, py0 + bw, py1 - bw, PSK, PSK + 0.05, bc);
        }
      }

      // ---- an adobe front's vigas: the roof beams' ends, in a row ---------
      if (kind === "adobe" && !lite) {
        const vy = ST >= 2 ? rTop - 0.5 : Yb + 0.32;
        const nV = Math.max(2, Math.round((inT1 - inT0 - 0.8) / 1.1));
        for (let i = 0; i <= nV; i++) {
          const t = inT0 + 0.4 + i * (inT1 - inT0 - 0.8) / nV;
          B(df, t - 0.1, t + 0.1, vy, vy + 0.2, 0, 0.42, WOOD);
        }
      }

      // ---- the main cornice, front and returns ---------------------------
      if (cornKind === "metal") cornMetal();
      else if (cornKind === "corbel") cornCorbel();
      else if (cornKind === "board") cornBoard();

      // ---- the top of the front: its shape -------------------------------
      topShape();
      if (own) ownFront();

      // ============================================================
      //  2. THE SIDES
      // ============================================================
      const ghostSide = (kind === "brick" || kind === "painted") && H(0x3b30) < 0.55 ? ((H(0x3b31) * flanks.length) | 0) : -1;
      const stepSide = (kind === "brick" || kind === "painted") ? H(0x3b32) < 0.6 : kind === "adobe";
      const chimSide = (kind === "brick" || kind === "painted") && H(0x3b33) < 0.45 ? ((H(0x3b34) * flanks.length) | 0) : -1;
      const highSide = kind !== "timber" && H(0x3b35) < 0.6;
      flanks.forEach(function (f, fi) {
        const L = f.span;
        const ghost = fi === ghostSide && L >= 11 && rTop - 0.65 - beside(f) > 1.4 && !(ctx.air && ctx.air(f.s) < 8);      // (an advertisement three metres from the next wall is read by nobody)
        const Lg = ghost ? Math.min(L * 0.46, 7.2) : 0;
        const holes = [];
        for (let k = 0; k < ST; k++) {
          const S = F.storey(ctx, k);
          const y0 = k === 0 ? (highSide ? 1.35 : 0.95) : S.sill;
          const y1 = k === 0 ? Math.min(FH - 0.75, highSide ? 2.45 : 2.4) : S.head - 0.08;
          // a ghost sign takes the front of the upper wall (or of the one storey)
          const aLo = (ghost && (k === ST - 1)) ? Lg + 0.6 : 1.1;
          for (const w of spread(f, aLo, L - 1.0, glassFloor(L))) holes.push({ t0: w.t0, t1: w.t1, y0: y0, y1: y1 });
        }
        F.cladAround(ctx, f, 0, rTop, holes, PSK, WALL, { over: PSK });
        face(f, 0, rTop, holes.map(function (w) { return Object.assign({ s: f.s }, w); }), { ext: PSK, eave: false });
        // the water table, and the band that caps a two-part block's wall
        B(f, -L / 2 - PSK - 0.06, L / 2 + PSK + 0.06, 0, 0.7, 0, PSK + 0.06, BASEC);
        if (ST >= 2) {
          if (!pitched) BF(f, R, L + PSK, rTop - 0.24, rTop + 0.24, 0, own ? 0.16 : 0.27, BANDC);
          if (ST >= 3) BF(f, -PSK, L + PSK, FH - 0.2, FH + 0.18, 0, 0.19, TRIM);
        }
        for (const hl of holes) dressWindow(f, hl.t0, hl.t1, hl.y0, hl.y1, false);
        if (ghost) ghostSign(f, Lg);
        if (!pitched) sideParapet(f);
        if (fi === chimSide) chimney(f);
        if (kind === "adobe") canales(f);
      });

      // ============================================================
      //  3. THE BACK
      // ============================================================
      backWall();
      return;

      // ============================================================
      //  the parts
      // ============================================================

      /* WHAT A TOWN ASKS FOR FRONT BY FRONT (facades/townfronts.js TOWN_PARTS):
         the walk, the iron shop front or dressed stone, the name on a board, the
         roof behind a false front. The board hangs where that front has room for
         it: on the false front, on the edge of the walk, or on the header over
         the glass. */
      function ownFront() {
        const paint = Object.assign({ bg: 0x2a2f2c, fg: 0xe8dcc0, face: "serif" }, S0.sign), T = TRIM === WD ? WD : TRIM;
        const iron = S0.iron != null && !walk && (S0.lay == null || S0.lay === "bays" || S0.lay === "trio");      // (its columns and beam stand where an awning would hang)
        let W = null;
        if (walk) W = TP.walk(HB, Object.assign({ y: 2.7, kind: "shed", post: kind === "timber" ? 0.15 : 0.17, bay: 3, trim: walk.kind === "arcade" ? WALL : T, roof: walk.kind === "arcade" ? TRIM : S0.roof != null ? S0.roof : 0x7a7f82, deck: walk.kind === "arcade" ? 0xa9a396 : 0x7f6f5a, mat: "seam", rail: walk.kind === "gallery" || walk.kind === "flat" ? (S0.rail != null ? S0.rail : T) : null }, walk));
        const y0 = (W ? Math.max(W.top + 0.1, Yb + 0.1) : Yb + 0.3), y1 = (Hc ? Yc : Ytop) - 0.14, room = y1 - y0;
        if (ST === 1 && room > 0.55) { const h = Math.min(0.95, room); TP.sign(HB, { y0: y0 + (room - h) / 2 + 0.02, y1: y0 + (room + h) / 2 - 0.02, w: Math.min(span * 0.72, h * 9), at: PSK + 0.03, paint: paint, awn: W || iron ? false : S0.awn }); }
        else if (W) TP.walkSign(HB, W, { w: Math.min(5.2, span * 0.6), paint: paint, hang: H(0x3b61) < 0.5 });
        else TP.sign(HB, { y0: FH - 0.74, y1: FH - 0.18, w: Math.min(6.4, span * 0.62), at: 0.13, paint: paint, awn: iron ? false : S0.awn });
        if (iron) {
          // cast-iron: a slim column each side of the door and at the ends of the glass, a beam on them
          const I = S0.iron, yb = FH - 0.98;
          for (const t of [-half + 0.86, -1.32, 1.32, half - 0.86]) { B(df, t - 0.06, t + 0.06, 0.3, yb, 0.12, 0.24, I); B(df, t - 0.11, t + 0.11, 0, 0.32, 0.12, 0.29, I); B(df, t - 0.11, t + 0.11, yb - 0.2, yb, 0.12, 0.29, I); }
          B(df, inT0, inT1, yb, yb + 0.16, 0.12, 0.27, I);
        }
        if (kind === "stone" && !lite) for (const sg of [-1, 1]) for (let y = 0.6, r = 0; y < pierTop - 0.4; y += 0.46, r++) { const l = r % 2 ? 0.5 : 0.78; B(df, sg < 0 ? -half - PSK - 0.05 : half - l, sg < 0 ? -half + l : half + PSK + 0.05, y, y + 0.4, PP, PP + 0.04, r % 2 ? WL : TD); }
        for (let k = 2; k < ST; k++) B(df, inT0, inT1, k * FH + 0.2, k * FH + 0.36, PSK, PSK + 0.07, TRIM);
        if (pitched) {
          const C = half + 0.08, y = rTop + pp + 0.14, back = 0.35;
          TP.gable(HB, { ridge: "in", pitch: Math.max(0.2, Math.min(0.5, (Ytop + 0.25 - y) / C)), front: -0.42, back: back, side: Math.min(0.45, (S0.side || 0.7) - 0.1), roof: S0.roof != null ? S0.roof : 0x7a7f82, wall: WALL, trim: T, proj: PSK, mat: H(0x3b62) < 0.5 ? "seam" : "corrugated", wmat: MATW, snow: S0.snow });
        }
      }

      // n windows over a side wall between aLo and aHi metres from the front,
      // wide enough together to keep the host's forced rhythm off the wall
      function spread(f, aLo, aHi, need) {
        const out = [];
        const room = aHi - aLo;
        if (room < 1.4) return out;
        let n = Math.max(1, Math.ceil(need / 1.3));
        let ww = Math.max(0.95, Math.min(1.35, need / n));
        while (n > 1 && room / n < ww + 0.7) n--;
        ww = Math.max(ww, Math.min(1.9, need / n));
        if (room / n < ww + 0.4) ww = Math.max(0.8, room / n - 0.4);
        for (let i = 0; i < n; i++) {
          const a = aLo + (i + 0.5) * room / n;
          const t = tF(f, a);
          out.push({ t0: t - ww / 2, t1: t + ww / 2 });
        }
        return out;
      }

      // a window's sill and head, in each kind's way of building
      // (the street front gets the full set; a side or back window its sill
      // and a plain head)
      function dressWindow(f, t0, t1, y0, y1, front) {
        const tc = (t0 + t1) / 2, W = t1 - t0;
        if (kind === "brick") {
          B(f, t0 - 0.1, t1 + 0.1, y0 - 0.1, y0, 0, PSK + 0.07, TRIM);
          if (front) {
            // a segmental arch of two rowlock courses and a keystone
            B(f, t0 - 0.12, t1 + 0.12, y1, y1 + 0.12, 0, PSK + 0.05, WL);
            B(f, t0 + W * 0.12, t1 - W * 0.12, y1 + 0.12, y1 + 0.22, 0, PSK + 0.05, WL);
            B(f, tc - 0.1, tc + 0.1, y1 + 0.02, y1 + 0.26, 0, PSK + 0.08, TRIM);
          } else B(f, t0 - 0.14, t1 + 0.14, y1, y1 + 0.2, 0, PSK + 0.05, TRIM);
        } else if (kind === "stone") {
          B(f, t0 - 0.14, t1 + 0.14, y0 - 0.12, y0, 0, PSK + 0.09, TRIM);
          B(f, t0 - 0.16, t1 + 0.16, y1, y1 + 0.2, 0, PSK + 0.06, TRIM);
          if (front) { B(f, tc - 0.12, tc + 0.12, y1 - 0.02, y1 + 0.28, 0, PSK + 0.1, TRIM); for (const e of [t0 - 0.16, t1]) B(f, e, e + 0.16, y0, y1, 0, PSK + 0.04, TD); }
        } else if (kind === "painted") {
          B(f, t0 - 0.1, t1 + 0.1, y0 - 0.09, y0, 0, PSK + 0.06, TRIM);
          B(f, t0 - 0.06, t1 + 0.06, y1, y1 + 0.15, 0, PSK + 0.03, TRIM);
          B(f, t0 - 0.14, t1 + 0.14, y1 + 0.15, y1 + 0.23, 0, PSK + 0.1, TRIM);
        } else if (kind === "timber") {
          B(f, t0 - 0.14, t1 + 0.14, y0 - 0.07, y0, 0, PSK + 0.06, TRIM);
          B(f, t0 - 0.11, t1 + 0.11, y1, y1 + 0.15, 0, PSK + 0.035, TRIM);
          B(f, t0 - 0.15, t1 + 0.15, y1 + 0.15, y1 + 0.2, 0, PSK + 0.07, TRIM);
          if (front && !lite) {
            B(f, t0 - 0.1, t0, y0, y1, 0, PSK + 0.035, TRIM);
            B(f, t1, t1 + 0.1, y0, y1, 0, PSK + 0.035, TRIM);
          }
        } else {
          // adobe: a deep plain reveal under a timber lintel
          B(f, t0 - 0.05, t1 + 0.05, y0 - 0.08, y0, 0, PSK + 0.04, TRIM);
          B(f, t0 - 0.22, t1 + 0.22, y1, y1 + 0.16, 0, PSK + 0.03, WOOD);
        }
      }

      // ---- the cornices: front, then down each return --------------------
      // a layer: across the front between the corners, and the same depth
      // down each side for the return's length
      function layer(y0, y1, p, col, ret) {
        B(df, -half - p, half + p, y0, y1, 0, p, col);
        if (ret !== false) for (const f of flanks) BF(f, 0, R, y0, y1, 0, p, col);
      }
      function cornMetal() {
        const y = Yc;
        const fz = Hc * 0.22, bd = Hc * 0.12, so = Hc * 0.1, co = Hc * 0.38;
        layer(y, y + fz, 0.16, CORN);
        layer(y + fz, y + fz + bd, 0.26, CORN);
        layer(y + fz + bd, y + fz + bd + so, Pc * 0.9, CD);           // the soffit's shadow
        layer(y + fz + bd + so, y + fz + bd + so + co, Pc, CORN);
        layer(y + fz + bd + so + co, y + Hc, Pc + 0.05, CORN);
        // brackets: one over each corner pier, then on a 2.2 m rhythm
        const by0 = y + 0.02, by1 = y + fz + bd + so;
        const ends = [-half + PW / 2, half - PW / 2];
        const n = lite ? 0 : Math.max(0, Math.round((inT1 - inT0) / (own ? 1.5 : 2.2)) - 1);
        const ts = ends.slice();
        for (let i = 1; i <= n; i++) ts.push(inT0 + i * (inT1 - inT0) / (n + 1));
        for (const t of ts) B(df, t - 0.09, t + 0.09, by0, by1, 0, Pc * 0.86, CORN);
        for (const f of flanks) BF(f, R - 0.3, R - 0.12, by0, by1, 0, Pc * 0.86, CORN);
      }
      function cornCorbel() {
        const y = Yc, C = CORN;
        layer(y, y + 0.14, PSK + 0.04, C);
        layer(y + 0.14, y + 0.28, PSK + 0.1, C);
        // the corbel table: teeth with the shadow behind them (0.23: never in
        // the plane of the host's 0.22 m roofline belt on a two-part block)
        layer(y + 0.28, y + 0.44, PSK + 0.13, WD);
        if (!lite) {
          const pitch = Math.max(0.6, (2 * half) / 16);
          const nT = Math.max(3, Math.round((2 * half) / pitch));
          for (let i = 0; i < nT; i++) {
            const t = -half + (i + 0.5) * (2 * half / nT);
            B(df, t - 0.13, t + 0.13, y + 0.28, y + 0.44, 0, PSK + 0.24, C);
          }
        }
        layer(y + 0.44, y + 0.56, Pc - 0.04, C);
        layer(y + 0.56, y + Hc, Pc, TRIM);
      }
      function cornBoard() {
        const y = Yc;
        layer(y, y + 0.3, PSK + 0.04, TRIM);
        layer(y + 0.3, y + 0.36, 0.22, TRIM);
        layer(y + 0.36, y + 0.42, Pc - 0.02, CD);
        layer(y + 0.42, y + Hc, Pc, TRIM);
        // scroll brackets under it, hanging below the frieze board
        const n = lite ? 1 : Math.max(1, Math.round((inT1 - inT0) / 1.6));
        for (let i = 0; i <= n; i++) {
          const t = lite ? (i ? half - PW / 2 : -half + PW / 2) : inT0 + i * (inT1 - inT0) / n;
          B(df, t - 0.06, t + 0.06, y - 0.26, y + 0.36, 0, 0.36, TRIM);
        }
      }

      // ---- the top of the front -------------------------------------------
      // a raised block on the front's centre line: body + coping
      function raise(hw, y0, y1, nIn) {
        B(df, -hw, hw, y0, y1, -(nIn == null ? PIN : nIn), PSK, WALL); face(df, y0, y1, null, { t0: -hw, t1: hw, eave: false });
        B(df, -hw - 0.06, hw + 0.06, y1, y1 + CAP, -(nIn == null ? PIN : nIn) - 0.05, PSK + 0.06, COPE);
      }
      function topShape() {
        const y = Ytop + CAP;
        if (shape === "stepped") {
          const s1 = lerp(0.3, 0.42, H(0x3b20));
          raise(half * 0.62, y, y + s1);
          if (span >= 10) raise(half * 0.3, y + s1 + CAP, y + s1 + CAP + lerp(0.28, 0.36, H(0x3b21)));
        } else if (shape === "pediment") {
          const pw = Math.min(span * 0.2, 2.6);
          raise(pw, y, y + 0.38, 0.3);
          let yy = y + 0.38 + CAP;
          for (let i = 1; i <= 3; i++) {
            const hw = (pw + 0.06) * (1 - i / 3.4);
            B(df, -hw, hw, yy, yy + 0.15, -0.3, PSK + 0.02, kind === "brick" ? WALL : COPE);
            yy += 0.15;
          }
          B(df, -0.2, 0.2, y + 0.06, y + 0.3, PSK, PSK + 0.05, TRIM);      // the date stone
        } else if (shape === "panel") {
          raise(Math.min(span * 0.24, 3.2), y, y + 0.3);
        } else if (shape === "gable") {
          // the stepped gable of a board front, corner to centre
          let yy = y;
          for (let i = 1; i <= 3; i++) {
            const hw = half * (1 - i * 0.24), h = 0.3;
            raise(hw, yy, yy + h, 0.25);
            yy += h + CAP;
          }
        } else if (shape === "crest") {
          raise(Math.min(span * 0.17, 2.2), y, y + 0.5, 0.2);
        } else if (shape === "mission") {
          // a curved parapet, in courses
          const A = Math.min(span * 0.3, 4.2), rise = missionRise;
          for (let i = 0; i < 4; i++) {
            const u = (i + 0.5) / 4, hw = A * Math.sqrt(Math.max(0.05, 1 - u * u));
            B(df, -hw, hw, y + i * rise / 4, y + (i + 1) * rise / 4, -PIN, PSK, WALL); face(df, y + i * rise / 4, y + (i + 1) * rise / 4, null, { t0: -hw, t1: hw, eave: false });
          }
          B(df, -A * 0.32, A * 0.32, y + rise, y + rise + 0.08, -PIN - 0.03, PSK + 0.05, COPE);
        } else if (shape === "balustrade") {
          const p = 0.85, n = Math.max(6, Math.round((2 * half - 1) / (lite ? 0.7 : 0.36)));
          for (const t of [-half + 0.3, 0, half - 0.3]) B(df, t - 0.36, t + 0.36, y, y + p, -0.34, PSK - 0.02, WALL);
          for (let i = 0; i < n; i++) { const t = -half + 0.5 + (i + 0.5) * (2 * half - 1) / n; B(df, t - 0.07, t + 0.07, y, y + p - 0.16, -0.2, -0.04, WL); }
          B(df, -half - PSK, half + PSK, y + p - 0.16, y + p, -0.36, PSK + 0.04, WL);
        } else if (shape === "pueblo") {
          raise(half * 0.55, y, y + 0.36);
          raise(half * 0.22, y + 0.36 + CAP, y + 0.36 + CAP + 0.3);
        }
      }

      // ---- the side parapet: the return, then down to the back -----------
      function sideParapet(f) {
        const L = f.span;
        let a = R, h = Ytop;
        const drop = Ytop - Ps;
        const n = stepSide ? Math.min(3, Math.floor(drop / 0.22)) : 0;
        if (n > 0) {
          const run = (L - R) * 0.5 / n;
          for (let i = 0; i < n; i++) {
            h = Ytop - (i + 1) * drop / (n + 1);
            BF(f, a, a + run, rTop, h, -PIN, PSK, WALL); { const ta = tF(f, a), tb = tF(f, a + run); face(f, rTop, h, null, { t0: Math.min(ta, tb), t1: Math.max(ta, tb), eave: false }); }
            BF(f, a, a + run + 0.06, h, h + CAP, -PIN - 0.05, PSK + 0.06, COPE);
            a += run;
          }
        }
        BF(f, a, L + PSK, rTop, Ps, -PIN, PSK, WALL); { const ta = tF(f, a), tb = tF(f, L + PSK); face(f, rTop, Ps, null, { t0: Math.min(ta, tb), t1: Math.max(ta, tb), eave: false }); }
        BF(f, a, L + PSK + 0.06, Ps, Ps + CAP, -PIN - 0.05, PSK + 0.06, COPE);
      }

      // how high the house next door on that side stands (a town that dealt the row says it): what is painted lower is never seen
      function beside(f) { return S0.next ? S0.next[f.out < 0 ? 0 : 1] || 0 : 0; }
      // ---- a painted wall advertisement, faded ---------------------------
      function ghostSign(f, Lg) {
        // on the top storey's wall (the only one whose windows stand back for it)
        const y0 = Math.max(ST >= 2 ? (ST - 1) * FH + 0.55 : 1.05, beside(f) + 0.3), y1 = rTop - (ST >= 2 ? 0.45 : 0.2);
        if (y1 - y0 < 1.2) return;
        if (!ctx.wallAd) return;                   // (a host that cannot hang the words gets no board either)
        const n1 = PSK + 0.03, k = Math.min(ADS.length - 1, (H(0x3b39) * ADS.length) | 0), tm = (tF(f, 0.6) + tF(f, Lg)) / 2;
        // the wall is limed first, and the words are painted on the lime (the
        // board alone was what a phone got: an empty pale panel on the wall)
        BF(f, 0.6, Lg, y0, y1, PSK, n1, ADS[k][2]);
        ctx.wallAd(f, tm, (y0 + y1) / 2, Lg - 0.6, y1 - y0, n1 + 0.015, adPaint(), [(k % 2) / 2, 1 - ((k >> 1) + 1) / 4, (k % 2 + 1) / 2, 1 - (k >> 1) / 4]);
      }

      // ---- a chimney stack on a side wall, toward the back ---------------
      function chimney(f) {
        const a = f.span * lerp(0.62, 0.8, H(0x3b37)), top = Ps + lerp(0.9, 1.3, H(0x3b38));
        BF(f, a - 0.32, a + 0.32, rTop, top, -0.72, PSK + 0.04, WALL);
        BF(f, a - 0.38, a + 0.38, top, top + 0.12, -0.78, PSK + 0.1, COPE);
        BF(f, a - 0.12, a + 0.12, top + 0.12, top + 0.3, -0.45, -0.21, IRON);
      }

      // ---- rain spouts through an adobe's parapet --------------------------
      function canales(f) {
        if (lite) return;
        for (const u of [0.45, 0.82]) {
          const a = f.span * u;
          BF(f, a - 0.11, a + 0.11, rTop + 0.06, rTop + 0.24, 0, 0.55, WOOD);
        }
      }

      // ---- the back: a service door, downpipes, small barred windows -----
      function backWall() {
        const f = bf, S0 = f.span, hb = S0 / 2;
        const pipes = S0 >= 9 ? [-hb + 0.42, hb - 0.42] : [hb - 0.42];
        const dSide = H(0x3b41) < 0.5 ? -1 : 1;
        const td = dSide * Math.min(S0 * 0.24, hb - 2.0);
        const DW = 1.0, DH = 2.18, ST0 = 0.16;
        // the windows: as few and as small as the host allows, clear of the
        // door, its hood and lamp, and the downpipes
        const holes = [], wins = [];
        const segs = [[-hb + 1.0, td - 1.45], [td + 1.45, hb - 1.0]].filter(function (s) { return s[1] - s[0] > 1.3; });
        for (let k = 0; k < ST; k++) {
          const S = F.storey(ctx, k);
          const y0 = k === 0 ? 1.5 : S.sill, y1 = k === 0 ? Math.min(FH - 0.75, 2.42) : S.head - 0.08;
          const need = glassFloor(S0);
          // k > 0: the upper floor's windows may stand over the door
          const ss = k === 0 ? segs : [[-hb + 1.0, hb - 1.0]];
          let room = 0;
          for (const s of ss) room += s[1] - s[0];
          if (room <= 0) continue;
          let n = Math.max(1, Math.ceil(need / 1.3));
          let ww = Math.max(0.95, Math.min(1.35, need / n));
          while (n > 1 && room / n < ww + 0.7) n--;
          ww = Math.max(ww, Math.min(1.9, need / n));
          // hand the windows out one at a time, to the roomiest segment
          const cnt = ss.map(function () { return 0; });
          let placed = 0;
          for (let i = 0; i < n; i++) {
            let best = -1, bestL = 0;
            ss.forEach(function (s, si) {
              const per = (s[1] - s[0]) / (cnt[si] + 1);
              if (per >= ww + 0.4 && per > bestL) { bestL = per; best = si; }
            });
            if (best < 0) break;
            cnt[best]++; placed++;
          }
          // fewer fitted than asked: the ones that did take the width
          if (placed && placed < n) ww = Math.min(1.9, need / placed);
          ss.forEach(function (s, si) {
            const len = s[1] - s[0], m = cnt[si];
            for (let i = 0; i < m; i++) {
              const t = s[0] + (i + 0.5) * len / m, w2 = Math.min(ww, len / m - 0.3);
              const w = { t0: t - w2 / 2, t1: t + w2 / 2, y0: y0, y1: y1, k: k };
              holes.push(w); wins.push(w);
            }
          });
          if (k === 0) F.windowStyle(ctx, f.s, 0, "security");
        }
        // the door's opening in the skin: the leaf sits back behind the skin
        holes.push({ t0: td - DW / 2, t1: td + DW / 2, y0: ST0, y1: DH });
        F.cladAround(ctx, f, 0, rTop, holes, PSK, WALL, { over: 0 });
        face(f, 0, rTop, holes.map(function (w) { return Object.assign({ s: f.s }, w); }), { ext: 0, eave: false });
        B(f, -hb, td - DW / 2 - 0.12, 0, 0.7, 0, PSK + 0.06, BASEC);
        B(f, td + DW / 2 + 0.12, hb, 0, 0.7, 0, PSK + 0.06, BASEC);
        if (ST >= 2) {
          B(f, -hb, hb, rTop - 0.24, rTop + 0.24, 0, 0.27, BANDC);
          if (ST >= 3) B(f, -hb, hb, FH - 0.2, FH + 0.18, 0, 0.19, TRIM);
        }
        for (const w of wins) dressWindow(f, w.t0, w.t1, w.y0, w.y1, false);

        // ---- the service door ----
        const LEAF = pick(0x3b42, [0x6c7176, 0x2f4a3a, 0x6a2e24, 0x4b5866, 0x7a6a4a]);
        B(f, td - DW / 2, td + DW / 2, ST0, DH, 0, 0.05, LEAF);                          // the leaf, back in the reveal
        B(f, td - DW / 2 - 0.1, td - DW / 2, ST0, DH + 0.1, 0, PSK + 0.05, IRON);        // the frame, proud
        B(f, td + DW / 2, td + DW / 2 + 0.1, ST0, DH + 0.1, 0, PSK + 0.05, IRON);
        B(f, td - DW / 2 - 0.1, td + DW / 2 + 0.1, DH, DH + 0.12, 0, PSK + 0.05, IRON);
        if (!lite) {
          B(f, td - DW / 2 + 0.05, td + DW / 2 - 0.05, ST0 + 0.04, ST0 + 0.3, 0.05, 0.065, STEEL);   // kick plate
          const lv = td - dSide * (DW / 2 - 0.14);
          B(f, lv - 0.06, lv + 0.06, 1.0, 1.06, 0.05, 0.12, STEEL);                       // the lever
          B(f, td - 0.2, td + 0.2, DH - 0.12, DH - 0.04, 0.05, 0.12, IRON);                // the closer
        }
        // the step, a real one to stand on; it and the hood stay shallow,
        // because the back is an alley about 1.5 m wide with a door opposite
        B(f, td - DW / 2 - 0.3, td + DW / 2 + 0.3, 0, ST0, 0, PSK + 0.28, 0xa8a49a);
        if (ctx.plat) {
          const p0 = at(f, td - DW / 2 - 0.3, 0), p1 = at(f, td + DW / 2 + 0.3, PSK + 0.28);
          ctx.plat(Math.min(p0.x, p1.x), Math.max(p0.x, p1.x), Math.min(p0.z, p1.z), Math.max(p0.z, p1.z), ST0);
        }
        // the hood: a sheet-metal canopy on two brackets
        const HY = DH + 0.2, HOOD = pick(0x3b43, [0x4b5a50, 0x5a5f64, 0x6b4a3c]);
        F.fix(ctx, "hood", f, td, HY, PSK, { w: DW + 0.64, d: 0.61, tint: HOOD, out: 0.48 });
        F.fix(ctx, "wallpack", f, td + dSide * (DW / 2 + 0.66), 2.28, PSK, { out: 0.3 });

        // ---- the roof's water: scupper, hopper head, downpipe, shoe ----
        const PIPE = pick(0x3b44, [0x8d9296, 0x5c6a60, 0x6a4c38, 0x4a4e52]), PN = ST >= 2 ? 0.27 : PSK + 0.06;      // (clear of the band under the parapet, or of the plinth)
        for (const tp of pipes) {
          if (kind === "adobe") {
            if (!lite) B(f, tp - 0.11, tp + 0.11, rTop + 0.06, rTop + 0.24, 0, 0.55, WOOD);     // a canal
            continue;
          }
          F.fix(ctx, "pipe", f, tp, 0, PN, { y1: rTop - 0.02, tint: PIPE, out: 0.48 });
        }

        // ---- the back parapet ----
        B(f, -hb + PIN, hb - PIN, rTop, Ps, -PIN, PSK, WALL); face(f, rTop, Ps, null, { t0: -hb + PIN, t1: hb - PIN, eave: false });
        B(f, -hb + PIN - 0.05, hb - PIN + 0.05, Ps, Ps + CAP, -PIN - 0.05, PSK + 0.06, COPE);
      }
    },
  });
})();
