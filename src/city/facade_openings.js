/* ============================================================
   city/facade_openings.js — THE ONE WINDOW AND THE ONE DOOR.

   OWNER: "Every single building in the game should expose real windows and
   have real doors. Many, like townhouses, mess this up, and some facades
   flicker because of overlap with the building structure."

   What was wrong, measured by tools/facade-census.mjs before this file:
     • 31 facade grammars paint their windows as DARK BOXES laid over the
       shell's real glass. On a dressed Gang City street 1,091 of 1,373
       openings were covered: glass behind a painted panel.
     • The shell drew a window as a hole PLUS a stack of liners and trim laid
       on the same planes as the wall round it (reveal liners on the sill and
       head planes, a stone sill sunk 3 cm into the spandrel, corner wall
       boxes that overlap): 2,000-9,000 coplanar face pairs per building, the
       flicker.
     • Three generators had three window systems (buildings.js glazeOpening,
       world/disaster_arena.js glazeBuilding with polygonOffset ranks, the
       metro's painted cells) and no door anywhere had a step, a light or a
       number.

   This file is the ONE vocabulary every generator now builds a window and a
   door from. It knows nothing about scenes, colliders or pools: a host hands
   it an EMITTER and it emits boxes, panes and lamps in building-local metres.

     E.dbox(x, y, z, w, h, d, col)       opaque trim (merged per colour)
     E.glass(x, y, z, w, h, d, o)         one breakable pane (o: {tint, kind, role, win: the opening, face})
     E.glow(x, y, z, w, h, nrm, o)        the lit room behind a window (optional)
     E.lamp(x, y, z, w, h, d, col)        a self-lit fitting (optional)
     E.fix(kind, x, y, z, nx, nz, o)      a fitting of world/wallfix.js (optional); o.flat: this far off the wall's plane,
                                          and the host finds the surface that is really there
     E.number(x, y, z, nrm, text, h, {t, w, top})   a house number, and the door it belongs to (optional)
     E.plat(x0, x1, z0, z1, top)          a walk surface (optional)

   THE ONE RULE THAT KILLS THE FLICKER: nothing this file emits shares a
   plane with the wall it sits in. Frames sit INSIDE the opening (their faces
   meet the reveal back to back, never side by side), sills start at the
   frame and stand proud of the wall, lintels start at the wall face, numbers
   stand 15 mm off the wall. The shell supplies the reveal itself: the wall is
   built AROUND the opening (FO.solidRects), so there is no liner to stack.

   Faces: 0 = -z, 1 = +z, 2 = -x, 3 = +x (city/facade_kit.js F.face).
   `t` is the tangent coordinate along a face: local x on faces 0/1, local z
   on faces 2/3. `o` is the offset from the wall's OUTER plane along the
   outward normal (o < 0 is inside the wall).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const FO = {};

  // ---- faces ---------------------------------------------------------------
  FO.face = function (w, d, s) {
    const horiz = s === 0 || s === 1;
    const out = (s === 0 || s === 2) ? -1 : 1;
    return { s: s, horiz: horiz, out: out, span: horiz ? w : d, halfN: (horiz ? d : w) / 2 };
  };
  FO.faces = function (w, d) { return [0, 1, 2, 3].map(function (s) { return FO.face(w, d, s); }); };
  // a box given in face terms (t centre, y centre, o centre; along, high, deep)
  // → building-local (x, y, z, w, h, d)
  FO.at = function (f, t, y, o, along, high, deep) {
    const n = f.out * (f.halfN + o);
    return f.horiz ? [t, y, n, along, high, deep] : [n, y, t, deep, high, along];
  };
  function emitBox(E, f, t0, t1, y0, y1, o0, o1, col) {
    if (t1 - t0 < 0.004 || y1 - y0 < 0.004 || o1 - o0 < 0.004) return;
    const b = FO.at(f, (t0 + t1) / 2, (y0 + y1) / 2, (o0 + o1) / 2, t1 - t0, y1 - y0, o1 - o0);
    // a host with instanced trim (E.trim: one unit box per member, coloured per
    // instance) takes the module there; otherwise into its merged deco
    (E.trim || E.dbox)(b[0], b[1], b[2], b[3], b[4], b[5], col);
  }
  FO.box = emitBox;
  // what is drawn to be stepped on is stepped on: every door's step was walked through at the ankles
  function underfoot(E, f, t0, t1, o0, o1, top) {
    if (!E.plat) return;
    const b = FO.at(f, (t0 + t1) / 2, top, (o0 + o1) / 2, t1 - t0, 0, o1 - o0);
    E.plat(b[0] - b[3] / 2, b[0] + b[3] / 2, b[2] - b[5] / 2, b[2] + b[5] / 2, top);
  }

  // ---- THE SOLID PART OF A WALL ---------------------------------------------
  /* [a0,a1] x [y0,y1] minus every hole {a0, a1, y0, y1}: a grid over the hole
     edges, solid cells merged into runs, runs merged down the rows. Returns
     [[a0, a1, y0, y1]]. The wall is built from these, so every opening has
     real reveal faces and nothing has to be laid over it. (Lifted from
     world/disaster_arena.js, which now calls this one.) */
  // lap: how far a piece runs under the solid piece over or under it, never into an opening
  // (pieces that only touch let what is behind them through as a dotted hairline)
  FO.solidRects = function (a0, a1, y0, y1, hs, lap) {
    const mine = hs.filter(function (h) { return h.a1 > a0 + 0.01 && h.a0 < a1 - 0.01 && h.y1 > y0 + 0.01 && h.y0 < y1 - 0.01; });
    if (!mine.length) return [[a0, a1, y0, y1]];
    const clampA = function (v) { return Math.max(a0, Math.min(a1, v)); };
    const clampY = function (v) { return Math.max(y0, Math.min(y1, v)); };
    const xs = [a0, a1], ys = [y0, y1];
    for (const h of mine) { xs.push(clampA(h.a0), clampA(h.a1)); ys.push(clampY(h.y0), clampY(h.y1)); }
    const uniq = function (arr) {
      arr.sort(function (p, q) { return p - q; });
      const o2 = [];
      for (const v of arr) if (!o2.length || v - o2[o2.length - 1] > 0.004) o2.push(v);
      return o2;
    };
    const X = uniq(xs), Y = uniq(ys);
    const solidCell = function (i, j) {
      const cx = (X[i] + X[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2;
      for (const h of mine) if (cx > h.a0 && cx < h.a1 && cy > h.y0 && cy < h.y1) return false;
      return true;
    };
    let open = new Map();
    const rects = [];
    for (let j = 0; j < Y.length - 1; j++) {
      const rowRuns = [];
      for (let i = 0; i < X.length - 1; ) {
        if (!solidCell(i, j)) { i++; continue; }
        let e = i;
        while (e + 1 < X.length - 1 && solidCell(e + 1, j)) e++;
        rowRuns.push(i + "|" + e);
        i = e + 1;
      }
      const next = new Map();
      for (const key of rowRuns) {
        if (open.has(key)) { next.set(key, open.get(key)); open.delete(key); }
        else { const pr = key.split("|"); next.set(key, { i0: +pr[0], i1: +pr[1], j0: j }); }
      }
      open.forEach(function (r) { rects.push([r.i0, r.i1, r.j0, j - 1]); });
      open = next;
    }
    open.forEach(function (r) { rects.push([r.i0, r.i1, r.j0, Y.length - 2]); });
    const solidRow = function (r, j) { if (!lap || j < 0 || j > Y.length - 2) return 0; for (let i = r[0]; i <= r[1]; i++) if (!solidCell(i, j)) return 0; return lap; };
    return rects.map(function (r) { return [X[r[0]], X[r[1] + 1], Y[r[2]] - solidRow(r, r[2] - 1), Y[r[3] + 1] + solidRow(r, r[3] + 1)]; });
  };

  // ---- STYLES ---------------------------------------------------------------
  /* One window style per way of building a wall. Every number is a real
     dimension: frame members 45-70 mm, a stone sill 60-70 mm proud, a
     masonry reveal 15-20 cm, a curtain wall's glass 8-10 cm back. */
  FO.STYLES = {
    // glass curtain wall / modern office: slim dark aluminium, a mullion every
    // module, a hairline sill
    curtain:  { rev: 0.10, fw: 0.05, fd: 0.07, frame: 0x2a2f35, mull: 1.5, transom: 0, muntin: null,
      sill: { h: 0.05, proj: 0.04, over: 0.02, col: "trim" }, lintel: null, glass: "clear" },
    // load-bearing brick / stone: a painted timber sash in a deep reveal,
    // meeting rail + glazing bars, stone sill and lintel
    sash:     { rev: 0.16, fw: 0.065, fd: 0.08, frame: 0xe9e5da, mull: 1.2, transom: 0, muntin: "sash",
      sill: { h: 0.09, proj: 0.07, over: 0.10, col: "stone" }, lintel: { h: 0.20, proj: 0.035, over: 0.12, col: "stone" }, glass: "clear" },
    // civic: tall bronze casements, a transom light, stone everything
    civic:    { rev: 0.18, fw: 0.07, fd: 0.09, frame: 0x3a3428, mull: 1.3, transom: 0.78, muntin: null,
      sill: { h: 0.12, proj: 0.08, over: 0.14, col: "stone" }, lintel: { h: 0.24, proj: 0.05, over: 0.18, col: "stone" }, glass: "clear" },
    // bank / utility: narrow steel slot with security bars
    security: { rev: 0.18, fw: 0.06, fd: 0.08, frame: 0x30343a, mull: 0, transom: 0, muntin: "bars",
      sill: { h: 0.08, proj: 0.06, over: 0.06, col: "stone" }, lintel: null, glass: "clear" },
    // industrial: steel factory sash, a grid of small lights
    industrial: { rev: 0.12, fw: 0.05, fd: 0.06, frame: 0x2e3338, mull: 1.0, transom: 0.5, muntin: "grid",
      sill: { h: 0.07, proj: 0.05, over: 0.04, col: "trim" }, lintel: null, glass: "clear" },
    // a shop front / showroom: floor-to-header plate glass in slim dark
    // aluminium, a mullion every 1.5 m, no sill (the frame's bottom rail meets
    // the floor)
    shop:     { rev: 0.12, fw: 0.06, fd: 0.08, frame: 0x24282d, mull: 1.5, transom: 0, muntin: null,
      sill: null, lintel: null, glass: "clear" },
    // a house: a casement pair in a painted frame
    house:    { rev: 0.12, fw: 0.06, fd: 0.07, frame: 0xf1eee6, mull: 0.9, transom: 0, muntin: null,
      sill: { h: 0.07, proj: 0.06, over: 0.06, col: "trim" }, lintel: null, glass: "clear" },

    /* ---- the commercial / civic / tower set (2026-10 facade rewrite) ----
       Each is a real window type with its real members. New keys:
         split   fractions of the width where the mullions stand (instead of
                 an even S.mull pitch): a Chicago window is [0.22, 0.78]
         kick    an opaque kick panel this high at the foot of the light
                 (a shop front's bulkhead, a curtain wall's spandrel glass)
         bead    a glazing bead: a thin stop round every light, proud of the
                 glass, so each pane sits in a moulded frame, not a slot
         frames  the frame colours a host may pick from for this style
         band    true: a glass band, one opening per storey (the host joins
                 openings parted by a fin)                                  */
    // a Chicago window: wide fixed centre light flanked by two narrow
    // double-hung sashes, in a deep brick reveal (Reliance, Marquette, 1895)
    loft:     { rev: 0.20, fw: 0.07, fd: 0.09, frame: 0x2a2724, split: [0.24, 0.76], transom: 0, muntin: "sashSide",
      sill: { h: 0.10, proj: 0.08, over: 0.10, col: "stone" }, lintel: null, glass: "clear", bead: true,
      frames: [0x2a2724, 0x3b2a22, 0x4a4f45, 0xd9d4c6] },
    // a steel casement (Crittall / Hope's, 1925-40): slim black steel, a
    // horizontal glazing bar every ~0.45 m — the deco and moderne window
    deco:     { rev: 0.16, fw: 0.045, fd: 0.06, frame: 0x1e2124, mull: 0.95, transom: 0.72, muntin: "hbars",
      sill: { h: 0.08, proj: 0.06, over: 0.05, col: "stone" }, lintel: null, glass: "clear",
      frames: [0x1e2124, 0x2b3a34, 0x5a4a32] },
    // a gothic / collegiate window: stone mullion pair, a transom, small
    // leaded quarries (the grammar draws the pointed head round it)
    lancet:   { rev: 0.22, fw: 0.08, fd: 0.10, frame: 0x6a675e, split: [0.5], transom: 0.74, muntin: "grid",
      sill: { h: 0.12, proj: 0.09, over: 0.06, col: "stone" }, lintel: null, glass: "clear",
      frames: [0x6a675e, 0x3c3a36] },
    // brutalist: a dark anodised frame deep in a concrete reveal, no sill
    // (the concrete IS the sill), one horizontal transom
    deep:     { rev: 0.34, fw: 0.06, fd: 0.08, frame: 0x26231f, mull: 1.35, transom: 0, muntin: null,
      sill: null, lintel: null, glass: "clear", bead: true,
      frames: [0x26231f, 0x3a3631, 0x5b5c5a] },
    // a ribbon / spandrel curtain wall (Lever House, the 1960 office slab):
    // flush glazing on a 1.5 m module, a spandrel kick at the sill
    ribbon:   { rev: 0.08, fw: 0.05, fd: 0.07, frame: 0x8d9399, mull: 1.5, transom: 0, muntin: null,
      sill: null, lintel: null, glass: "clear", band: true, kick: 0.0,
      frames: [0x8d9399, 0x2a2f35, 0x4a4036] },
    // high-tech: structural glazing on a stainless frame, 1.8 m module,
    // a transom at door-head height
    steel:    { rev: 0.10, fw: 0.055, fd: 0.08, frame: 0xa7adb2, mull: 1.8, transom: 0.68, muntin: null,
      sill: null, lintel: null, glass: "clear", band: true,
      frames: [0xa7adb2, 0x6c7378, 0x2c3034] },
    // the ground storey of a commercial block: display glass on a slim
    // frame, a transom light over it, a bulkhead the grammar builds below
    storefront: { rev: 0.14, fw: 0.06, fd: 0.09, frame: 0x24282d, mull: 2.2, transom: 0.80, muntin: null,
      sill: null, lintel: null, glass: "clear", bead: true,
      frames: [0x24282d, 0x3d2c22, 0x2d3b33, 0x5b3324] },
    // a tower lobby: storey-high plate glass, wide module, no transom
    lobby:    { rev: 0.16, fw: 0.07, fd: 0.10, frame: 0x2a2620, mull: 2.4, transom: 0, muntin: null,
      sill: null, lintel: null, glass: "clear",
      frames: [0x2a2620, 0x8d9399, 0x4a4036] },
  };
  /* THE STYLE A FACADE-KIT GRAMMAR'S WINDOWS TAKE: what the grammar
     declared (def.window, a key or (storeys) -> key), else by structure. */
  FO.styleFor = function (def, storeys) {
    if (def && def.window) {
      const w = typeof def.window === "function" ? def.window(storeys) : def.window;
      if (w && FO.STYLES[w]) return w;
    }
    return FO.styleForStructure(def ? def.structure : null, storeys);
  };
  // which style a facade-kit grammar's walls want, by what it is made of
  FO.styleForStructure = function (structure, storeys) {
    switch (structure) {
      case "glassbox": case "steel": return "curtain";
      case "brick": case "stone": case "masonry": return "sash";
      case "timber": return "house";
      case "adobe": return "house";
      case "concrete": return storeys >= 6 ? "curtain" : "industrial";
      default: return storeys >= 8 ? "curtain" : "sash";
    }
  };
  function shadeHex(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0));
    const g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0));
    const b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }
  function resolveCol(c, pal) {
    if (typeof c === "number") return c;
    if (pal && pal[c] != null) return pal[c];
    return 0xbdb6a6;
  }

  /* ---- ONE WINDOW -------------------------------------------------------------
     f: face; op: { t0, t1, y0, y1 } the opening cut in the wall; S: a style
     (FO.STYLES entry, optionally overridden); pal: { trim, stone, frame }.
     o: { sill: bool (default S.sill), lintel: bool, arch: bool, tint, kind,
          glow: {lit, warm} | null, salt }.
     Returns the pane count. */
  FO.window = function (E, f, op, S, pal, o) {
    o = o || {};
    S = S || FO.STYLES.curtain;
    const W = op.t1 - op.t0, H = op.y1 - op.y0;
    if (W < 0.25 || H < 0.25) return 0;
    const fw = Math.min(S.fw, W * 0.12, H * 0.12), fd = S.fd;
    const rev = Math.max(S.rev, fd / 2 + 0.03);       // the frame stays wholly inside the reveal
    const oF0 = -rev - fd / 2, oF1 = -rev + fd / 2;   // frame depth
    const FC = o.frame != null ? o.frame : (pal && pal.frame != null ? pal.frame : S.frame);
    const t0 = op.t0, t1 = op.t1, y0 = op.y0, y1 = op.y1;
    // the frame: head and sill members full width, jambs between them
    emitBox(E, f, t0, t1, y1 - fw, y1, oF0, oF1, FC);
    emitBox(E, f, t0, t1, y0, y0 + fw, oF0, oF1, FC);
    emitBox(E, f, t0, t0 + fw, y0 + fw, y1 - fw, oF0, oF1, FC);
    emitBox(E, f, t1 - fw, t1, y0 + fw, y1 - fw, oF0, oF1, FC);
    // lights: mullions at S.split fractions, or every S.mull metres; a
    // transom at S.transom of the height; a kick panel S.kick high at the foot
    const iT0 = t0 + fw, iT1 = t1 - fw, iT = iT1 - iT0;
    let iY0 = y0 + fw;
    const iY1 = y1 - fw;
    const mw = fw * 0.8, md = fd * 0.78;
    const cuts = [];
    if (S.split && iT > 1.1) for (const fr of S.split) cuts.push(iT0 + iT * fr);
    else {
      const nM = S.mull > 0 ? Math.max(1, Math.min(12, Math.round(iT / S.mull))) : 1;
      for (let i = 1; i < nM; i++) cuts.push(iT0 + iT * i / nM);
    }
    const cols = [];
    let a = iT0;
    for (const c of cuts) {
      cols.push([a, c - mw / 2]);
      emitBox(E, f, c - mw / 2, c + mw / 2, iY0, iY1, -rev - md / 2, -rev + md / 2, FC);
      a = c + mw / 2;
    }
    cols.push([a, iT1]);
    // the kick: an opaque panel in the frame plane, a rail over it
    const kick = (S.kick && H > 1.6) ? Math.min(S.kick, H * 0.3) : 0;
    if (kick > 0.1) {
      const ky = iY0 + kick;
      emitBox(E, f, iT0, iT1, iY0, ky - mw / 2, -rev - md / 2, -rev + md / 2 - 0.01, o.kickCol != null ? o.kickCol : shadeHex(FC, 0.82));
      emitBox(E, f, iT0, iT1, ky - mw / 2, ky + mw / 2, oF0, oF1, FC);
      iY0 = ky + mw / 2;
    }
    const rows = [];
    if (S.transom && iY1 - iY0 > 1.5) {
      const ty = iY0 + (iY1 - iY0) * S.transom;
      emitBox(E, f, iT0, iT1, ty - mw / 2, ty + mw / 2, -rev - md / 2, -rev + md / 2, FC);
      rows.push([iY0, ty - mw / 2], [ty + mw / 2, iY1]);
    } else rows.push([iY0, iY1]);
    // the glass: one breakable pane per light, thin, at the frame's centre plane
    let n = 0;
    const PT = 0.02;
    for (const c of cols) for (const r of rows) {
      if (c[1] - c[0] < 0.05 || r[1] - r[0] < 0.05) continue;
      const tc = (c[0] + c[1]) / 2, yc = (r[0] + r[1]) / 2;
      const b = FO.at(f, tc, yc, -rev, c[1] - c[0], r[1] - r[0], PT);
      // win: every light of one window names the same opening, so a host can
      // treat the window (not the pane) as the hole when one of them breaks
      E.glass(b[0], b[1], b[2], b[3], b[4], b[5], { tint: o.tint || 0, kind: o.kind || S.glass, role: o.role || "", win: op, face: f });
      n++;
    }
    // glazing bars in front of the glass (never in the frame's plane)
    const bo0 = -rev + PT / 2 + 0.004, bo1 = -rev + fd / 2 - 0.012;
    /* THE GLAZING BEAD: a 22 mm stop round each light, standing in front of
       the glass and behind the frame's face, so a pane reads as SET IN a
       moulded frame and the light picks out a line round it. Four thin boxes
       per light, merged with the trim: geometry, not draw calls. */
    if (S.bead && bo1 - bo0 > 0.006 && !(CBZ.facadeLite && CBZ.facadeLite())) {      // (not on a phone: 22 mm)
      const bw = 0.022;
      for (const c of cols) for (const r of rows) {
        if (c[1] - c[0] < 0.2 || r[1] - r[0] < 0.2) continue;
        emitBox(E, f, c[0], c[1], r[1] - bw, r[1], bo0, bo1, FC);
        emitBox(E, f, c[0], c[1], r[0], r[0] + bw, bo0, bo1, FC);
        emitBox(E, f, c[0], c[0] + bw, r[0] + bw, r[1] - bw, bo0, bo1, FC);
        emitBox(E, f, c[1] - bw, c[1], r[0] + bw, r[1] - bw, bo0, bo1, FC);
      }
    }
    if (S.muntin && bo1 - bo0 > 0.004) {
      const bw = 0.03, few = !!(CBZ.facadeLite && CBZ.facadeLite());          // (a phone: the meeting rail alone)
      for (let ci = 0; ci < cols.length; ci++) for (const r of rows) {
        const c = cols[ci];
        const cw = c[1] - c[0], rh = r[1] - r[0];
        if (S.muntin === "sash") {
          // meeting rail + one glazing bar each way per sash
          const my = (r[0] + r[1]) / 2;
          emitBox(E, f, c[0], c[1], my - bw * 0.8, my + bw * 0.8, bo0, bo1 + 0.006, FC);
          if (cw > 0.7 && !few) emitBox(E, f, (c[0] + c[1]) / 2 - bw / 2, (c[0] + c[1]) / 2 + bw / 2, r[0], r[1], bo0, bo1, FC);
          if (rh > 1.2 && !few) for (const fy of [0.25, 0.75]) { const yy = r[0] + rh * fy; emitBox(E, f, c[0], c[1], yy - bw / 2, yy + bw / 2, bo0, bo1, FC); }
        } else if (S.muntin === "sashSide") {
          // the Chicago window: the narrow side lights are double-hung (a
          // meeting rail), the wide centre is one fixed sheet
          if (cols.length > 1 && (ci === 0 || ci === cols.length - 1)) {
            const my = (r[0] + r[1]) / 2;
            emitBox(E, f, c[0], c[1], my - bw * 0.9, my + bw * 0.9, bo0, bo1 + 0.006, FC);
          }
        } else if (S.muntin === "hbars") {
          // steel casement: horizontal bars every ~0.42 m, one vertical when wide
          const ny = Math.max(1, Math.round(rh / 0.42));
          for (let j = 1; j < ny; j++) { const yy = r[0] + rh * j / ny; emitBox(E, f, c[0], c[1], yy - 0.012, yy + 0.012, bo0, bo1, FC); }
          if (cw > 0.85) { const tt = (c[0] + c[1]) / 2; emitBox(E, f, tt - 0.012, tt + 0.012, r[0], r[1], bo0, bo1, FC); }
        } else if (S.muntin === "grid") {
          const nx = Math.max(1, Math.round(cw / 0.45)), ny = Math.max(1, Math.round(rh / 0.45));
          for (let i = 1; i < nx; i++) { const tt = c[0] + cw * i / nx; emitBox(E, f, tt - bw / 2, tt + bw / 2, r[0], r[1], bo0, bo1, FC); }
          for (let j = 1; j < ny; j++) { const yy = r[0] + rh * j / ny; emitBox(E, f, c[0], c[1], yy - bw / 2, yy + bw / 2, bo0, bo1, FC); }
        } else if (S.muntin === "bars") {
          const nb = Math.max(2, Math.round(cw / 0.14));
          for (let i = 1; i < nb; i++) { const tt = c[0] + cw * i / nb; emitBox(E, f, tt - 0.012, tt + 0.012, r[0], r[1], bo0, bo1, 0x22262a); }
        }
      }
    }
    // the sill, under the opening: from the frame face out past the wall
    const sillOn = o.sill != null ? o.sill : !!S.sill;
    if (sillOn && S.sill) {
      const sc = resolveCol(S.sill.col, pal);
      emitBox(E, f, t0 - S.sill.over, t1 + S.sill.over, y0 - S.sill.h + 0.025, y0 + 0.025, oF1, S.sill.proj, sc);
    }
    // the lintel, over it: from the wall face out
    const linOn = o.lintel != null ? o.lintel : !!S.lintel;
    if (linOn && S.lintel) {
      const lc = resolveCol(S.lintel.col, pal);
      const L = S.lintel;
      if (o.arch) {
        // a segmental brick arch of five voussoirs and a keystone
        const vw = (W + 2 * L.over) / 5;
        for (let v = 0; v < 5; v++) {
          const rise = 0.09 * (2 - Math.abs(v - 2));
          const ta = t0 - L.over + v * vw;
          emitBox(E, f, ta, ta + vw, y1, y1 + L.h + rise, 0, L.proj, o.archCol != null ? o.archCol : lc);
        }
        emitBox(E, f, (t0 + t1) / 2 - 0.12, (t0 + t1) / 2 + 0.12, y1 + 0.02, y1 + L.h + 0.26, L.proj, L.proj + 0.03, lc);
      } else {
        emitBox(E, f, t0 - L.over, t1 + L.over, y1, y1 + L.h, 0, L.proj, lc);
      }
    }
    // the room behind it
    if (E.glow && o.glow) {
      const c = FO.at(f, (t0 + t1) / 2, (y0 + y1) / 2, 0, 0, 0, 0);
      // the room panel stands 12 cm behind the glass, never in its plane. It
      // was 6 cm: only 2-2.5 cm behind the frame's back face, and it draws
      // without writing depth after every opaque, so past ~140 m (where 2 cm
      // is under the depth buffer's resolution) the painted room bled across
      // the frame members in a grey shimmer that changed as the view moved.
      // 12 cm is ~9 cm behind the frame and still inside a 0.4 m wall.
      E.glow(c[0], c[1], c[2], W, H, f.horiz ? { x: 0, z: f.out } : { x: f.out, z: 0 }, Object.assign({ inset: rev + 0.12 }, o.glow));
    }
    return n;
  };

  /* ---- ONE DOOR ---------------------------------------------------------------
     The hinged leaf itself is the host's (city/buildings.js makeDoorPanel: a
     pivot, a collider, the open/lock logic). This frames the opening it
     hangs in, and gives the entrance what a real street door has:
       f, dr: { t, w, h (opening), leafW, leafH, recess (leaf front face, m
              behind the wall face), y (threshold) }
       kind: "house" | "townhouse" | "shop" | "lobby" | "office" | "service"
       o: { number, frameCol, stoneCol, lampCol, transom: bool, stoop: bool,
            light: bool, canopy: bool, own: bool (a grammar drew its own
            doorcase: frame + number only) }                                  */
  // the paints a house's front door comes in (the Natural Disaster island's
  // houses and Gang City's wear the same ones: world/disaster_arena.js doorSet,
  // city/buildings.js makeDoorPanel)
  FO.DOOR_PAINTS = [0x24503a, 0x1c3460, 0x8a2420, 0x1c1c1c, 0x6e4526, 0xe6e0d2, 0x35606e, 0x9a7222];
  FO.DOOR = { W: 1.6, H: 2.25, LEAF_RECESS: 0.12,
    // how far the entrance stands out over the walk (m past the wall face):
    // a townhouse stoop's landing + tread (+ its newel caps), a lobby's broad
    // step, a house's single step, the canopy over a lobby / office / shop
    STOOP_LAND: 1.05, STOOP_TREAD: 0.34, STEP_LOBBY: 1.2, STEP: 0.42, CANOPY: 1.5, CANOPY_SHOP: 0.9 };
  /* HOW FAR FO.door's entrance stands out past the wall, for `kind` and the
     same `o` FO.door gets: what a host sizing its shell to its parcel adds to
     the facade's own depth (buildings.js fitShell), from the numbers FO.door
     builds with, so the two cannot drift. */
  FO.doorReach = function (kind, o) {
    o = o || {};
    if (o.own) return 0;
    const D = FO.DOOR;
    let r = 0;
    if (o.step !== false) {
      if (kind === "townhouse") r = D.STOOP_LAND + D.STOOP_TREAD + 0.03;
      else r = (kind === "lobby" || kind === "office") ? D.STEP_LOBBY : D.STEP;
    }
    if (o.canopy !== false && (kind === "lobby" || kind === "office" || o.canopy)) r = Math.max(r, kind === "shop" ? D.CANOPY_SHOP : D.CANOPY);
    else if (o.light !== false) r = Math.max(r, 0.17);   // the wall lantern
    return r;
  };
  /* A clipped box hedge, l x h x d metres about its middle, along x (or z): a dark body and `n` leaves set in its skin, each
     turned a little its own way and lit as the hedge is where it grows. Returns [body, leaves, leaves]. */
  function hedge(l, h, d, n, seed, alongX) {
    const T = window.THREE, R = function (i, k) { return CBZ.hash01(i + 0.5, seed, 0x5b0 + k); };
    const a = l / 2, b = h / 2, c = d / 2, out = [];
    // on the skin of the rounded box, out from the middle along v: the point and the normal
    const skin = function (v) {
      const x = v[0] / a, y = v[1] / b, z = v[2] / c, s = Math.pow(x * x * x * x + y * y * y * y + z * z * z * z, -0.25);
      const N = [x * x * x / a, y * y * y / b, z * z * z / c], m = 1 / Math.hypot(N[0], N[1], N[2]);
      return [[v[0] * s, v[1] * s, v[2] * s], [N[0] * m, N[1] * m, N[2] * m]];
    };
    const body = new T.IcosahedronGeometry(1, 2), P = body.attributes.position, Q = body.attributes.normal;
    for (let i = 0; i < P.count; i++) { const q = skin([P.getX(i) * a, P.getY(i) * b, P.getZ(i) * c]); P.setXYZ(i, q[0][0] * 0.94, q[0][1] * 0.94, q[0][2] * 0.94); Q.setXYZ(i, q[1][0], q[1][1], q[1][2]); }
    out.push(body);
    for (let half = 0; half < 2; half++) {
      const pos = [], nor = [], idx = [];
      for (let i = half; i < n; i += 2) {
        const up = R(i, 0) * 1.7 - 0.7, th = R(i, 1) * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - up * up));
        const q = skin([Math.cos(th) * r * a, up * b, Math.sin(th) * r * c]), N = q[1], sz = 0.032 + 0.020 * R(i, 2);
        const F = new T.Vector3(N[0] + (R(i, 3) - 0.5) * 1.1, N[1] + (R(i, 4) - 0.2) * 0.9, N[2] + (R(i, 5) - 0.5) * 1.1).normalize();
        const U = new T.Vector3(R(i, 6) - 0.5, R(i, 7) - 0.5, R(i, 8) - 0.5).cross(F).normalize(), V = F.clone().cross(U), o = pos.length / 3, lift = R(i, 9) * 0.02;
        for (const e of [[-1, 0], [0, -0.55], [1, 0], [0, 0.55]]) {
          for (let k = 0; k < 3; k++) pos.push(q[0][k] + N[k] * lift + (U.getComponent(k) * e[0] + V.getComponent(k) * e[1]) * sz);
          nor.push(N[0], N[1], N[2]);
        }
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(nor), 3));
      g.setAttribute("uv", new T.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
      out.push(g);
    }
    if (!alongX) for (const g of out) g.rotateY(Math.PI / 2);
    return out;
  }
  FO.door = function (E, f, dr, kind, o) {
    o = o || {};
    const W = dr.w || FO.DOOR.W;
    const yb = dr.y || 0;                         // threshold top
    const top = dr.top != null ? dr.top : yb + (dr.h || FO.DOOR.H);   // head of the hole
    const t = dr.t || 0;
    const rec = dr.recess != null ? dr.recess : FO.DOOR.LEAF_RECESS;
    const leafTop = dr.leafTop != null ? dr.leafTop : top - 0.03;
    const FC = o.frameCol != null ? o.frameCol : 0x2b2622;
    const STONE = o.stoneCol != null ? o.stoneCol : 0xc9c2b2;
    const out = [];
    // the threshold: a stone sill through the wall's depth under the leaf
    emitBox(E, f, t - W / 2, t + W / 2, yb - 0.14, yb, -(dr.depth || 0.2), 0, STONE);
    // the stop: jambs and head of the frame, in front of the leaf, inside the
    // reveal. They cover the leaf's swing clearance; it swings in behind them.
    const s0 = -rec + 0.012, s1 = -0.035;
    const cw = Math.max(0.06, (W - (dr.leafW || W - 0.16)) / 2 + 0.03);
    const jTop = Math.min(top, leafTop + 0.03);
    emitBox(E, f, t - W / 2, t - W / 2 + cw, yb, jTop, s0, s1, FC);
    emitBox(E, f, t + W / 2 - cw, t + W / 2, yb, jTop, s0, s1, FC);
    if (top - leafTop > 0.3 && E.glass && (o.transom || kind === "townhouse" || kind === "lobby" || kind === "office")) {
      // a transom light over the leaf
      const tb = leafTop + 0.06;
      emitBox(E, f, t - W / 2, t + W / 2, leafTop - 0.03, tb, s0, s1, FC);            // transom bar
      emitBox(E, f, t - W / 2, t + W / 2, top - 0.05, top, s0, s1, FC);                // head
      emitBox(E, f, t - W / 2, t - W / 2 + cw, tb, top - 0.05, s0, s1, FC);
      emitBox(E, f, t + W / 2 - cw, t + W / 2, tb, top - 0.05, s0, s1, FC);
      const g = FO.at(f, t, (tb + top - 0.05) / 2, -rec + 0.035, W - 2 * cw, top - 0.05 - tb, 0.02);
      E.glass(g[0], g[1], g[2], g[3], g[4], g[5], { tint: 0, kind: "clear", role: "transom" });
      out.push("transom");
    } else if (top - leafTop > 0.004) {
      emitBox(E, f, t - W / 2, t + W / 2, leafTop - 0.03, top, s0, s1, FC);            // head stop
    }
    // the architrave round the same hole on the room's side (o.inside false: the rooms behind it case their own doors, city/fitout_house.js)
    if (dr.depth > 0.12 && jTop > yb + 1.6 && o.inside !== false) {
      for (const s of [-1, 1]) {
        const edge = t + s * (W / 2 + 0.042);
        emitBox(E, f, edge - 0.042, edge + 0.042, yb, top,
          -2 * dr.depth - 0.039, -2 * dr.depth + 0.006, FC);
      }
      emitBox(E, f, t - W/2 - 0.084, t + W/2 + 0.084, top, top + 0.082,
        -2 * dr.depth - 0.039, -2 * dr.depth + 0.006, FC);
      out.push("casing");
    }
    if (o.own) { numberAt(); return out; }
    // ---- the way up to it: a stone step, or a stoop with cheeks ----------------
    if (o.step !== false) {
      if (kind === "townhouse") {
        // a stoop: a landing at the door, a tread down to the walk, cheek walls
        // with newel caps either side
        const SW = W + 0.9, land = FO.DOOR.STOOP_LAND, tread = FO.DOOR.STOOP_TREAD;
        const topY = yb - 0.012;
        emitBox(E, f, t - SW / 2, t + SW / 2, -0.3, topY, 0, land, STONE);
        emitBox(E, f, t - SW / 2, t + SW / 2, -0.3, topY * 0.5, land, land + tread, STONE);
        underfoot(E, f, t - SW / 2, t + SW / 2, 0, land, topY); underfoot(E, f, t - SW / 2, t + SW / 2, land, land + tread, topY * 0.5);
        const cheekH = 0.72, cheekT = 0.24, run = land + tread;
        for (const sg of [-1, 1]) {
          const cx = t + sg * (SW / 2 + cheekT / 2);
          emitBox(E, f, cx - cheekT / 2, cx + cheekT / 2, -0.3, topY + cheekH, 0, run, o.cheekCol != null ? o.cheekCol : STONE);
          emitBox(E, f, cx - cheekT / 2 - 0.03, cx + cheekT / 2 + 0.03, topY + cheekH, topY + cheekH + 0.08, run - 0.34, run + 0.03, STONE);
        }
        out.push("stoop");
      } else {
        const SW = (kind === "lobby" || kind === "office") ? W + 1.6 : W + 0.5;
        const SD = (kind === "lobby" || kind === "office") ? FO.DOOR.STEP_LOBBY : FO.DOOR.STEP;
        emitBox(E, f, t - SW / 2, t + SW / 2, -0.3, yb - 0.012, 0, SD, STONE);
        underfoot(E, f, t - SW / 2, t + SW / 2, 0, SD, yb - 0.012);
        out.push("step");
      }
    }
    // ---- a canopy over a lobby / office / shop door, lit from its soffit -------
    // (o.canopy false: a trade's name goes on the wall over this door, buildings.js signAwning, and a canopy's front edge, a metre and
    //  a half out on its two rods, hung before the upper half of it: Saint Brigid's)
    if (o.canopy !== false && (kind === "lobby" || kind === "office" || o.canopy)) {
      const CW = W + 1.4, CD = kind === "shop" ? FO.DOOR.CANOPY_SHOP : FO.DOOR.CANOPY;
      const cy = Math.max(top + 0.12, yb + 2.45);
      const CC = o.canopyCol != null ? o.canopyCol : 0x33373c;
      /* A steel marquee: a channel round three sides, a sheet let into it on cross ribs, a boarded soffit with the lamps in it, a
         gutter lip in front, and what holds it up: two tie rods from plates on the wall down to the front corners, or, where
         the wall over it ends too soon for them (o.rodTop: a window's sill), two tapered arms on its back. */
      const CD1 = shadeHex(CC, 0.7), CL = shadeHex(CC, 1.25), a = t - CW / 2, b = t + CW / 2;
      emitBox(E, f, a, b, cy - 0.06, cy + 0.14, CD - 0.07, CD, CC);                                       // the channel, its two flanges
      for (const y of [cy - 0.06, cy + 0.12]) emitBox(E, f, a - 0.012, b + 0.012, y, y + 0.02, CD - 0.07, CD + 0.018, CL);
      for (const x of [a, b - 0.06]) emitBox(E, f, x, x + 0.06, cy - 0.06, cy + 0.14, 0, CD - 0.07, CC);
      emitBox(E, f, a + 0.06, b - 0.06, cy + 0.05, cy + 0.075, 0, CD - 0.07, CD1);                      // the sheet, on its ribs
      for (let i = 1; i < 4; i++) { const x = a + CW * i / 4; emitBox(E, f, x - 0.022, x + 0.022, cy + 0.075, cy + 0.115, 0.02, CD - 0.08, CC); }
      emitBox(E, f, a + 0.06, b - 0.06, cy - 0.012, cy + 0.008, 0.01, CD - 0.07, shadeHex(CC, 1.7));      // the soffit
      const hi = Math.min(cy + 1.02, o.rodTop != null ? o.rodTop : Infinity);
      for (const sg of [-1, 1]) {
        const x = t + sg * (CW / 2 - 0.03);
        if (hi < cy + 0.5) {
          if (!E.loft) continue;
          const at = function (y, z, k) { const q = FO.at(f, x + k * 0.025, y, z, 0, 0, 0); return [q[0], q[1], q[2]]; }, rise = Math.max(0.10, Math.min(0.26, hi - cy - 0.14 + 0.09));
          E.loft([at(cy + 0.13, 0, -1), at(cy + 0.13, 0, 1), at(cy + 0.14 + rise, 0, 1), at(cy + 0.14 + rise, 0, -1)], [at(cy + 0.13, CD - 0.1, -1), at(cy + 0.13, CD - 0.1, 1), at(cy + 0.18, CD - 0.1, 1), at(cy + 0.18, CD - 0.1, -1)], CD1);
          continue;
        }
        emitBox(E, f, x - 0.07, x + 0.07, hi - 0.09, hi + 0.09, 0, 0.022, CD1);
        emitBox(E, f, x - 0.018, x + 0.018, cy + 0.14, cy + 0.21, CD - 0.10, CD - 0.02, CD1);
        if (E.rod) E.rod(FO.at(f, x, hi, 0.03, 0, 0, 0), FO.at(f, x, cy + 0.18, CD - 0.06, 0, 0, 0), 0.026, CD1);
      }
      out.push("canopy");
      if (E.lamp && o.light !== false) {
        for (const sg of [-1, 1]) {
          const b = FO.at(f, t + sg * W * 0.35, cy - 0.03, CD * 0.6, 0.22, 0.06, 0.22);
          E.lamp(b[0], b[1], b[2], b[3], b[4], b[5], o.lampCol != null ? o.lampCol : 0xffe2a6);
        }
        out.push("light");
      }
    } else if ((E.fix || E.lamp) && o.light !== false) {
      // a wall lantern beside the door: a plain cylinder where the door is an office's or a shop's
      const lt = t + (W / 2 + 0.34) * (o.lampSide || 1);
      const ly = Math.min(top + 0.12, yb + 2.0);
      if (E.fix) {
        const q = FO.at(f, lt, ly, 0.12, 0, 0, 0);
        E.fix(kind === "shop" || kind === "office" || kind === "service" ? "sconce" : "lantern", q[0], q[1], q[2], f.horiz ? 0 : f.out, f.horiz ? f.out : 0, { flat: 0.12 });
        out.push("light"); numberAt(); return out;
      }
      emitBox(E, f, lt - 0.07, lt + 0.07, ly - 0.15, ly + 0.15, 0, 0.03, 0x24272b);
      const b = FO.at(f, lt, ly, 0.03 + 0.07, 0.13, 0.22, 0.14);
      E.lamp(b[0], b[1], b[2], b[3], b[4], b[5], o.lampCol != null ? o.lampCol : 0xffd79a);
      out.push("light");
    }
    // two troughs of clipped box either side of a big building's door (o.planters: how far from its middle, the host found the room)
    if (o.planters && E.put && E.solid) {
      const L = 1.1, D0 = 0.34, D1 = 0.86, H = 0.60, n = (D0 + D1) / 2, G = o.planterCol != null ? o.planterCol : 0x4a4c4e;
      const at = function (x, y, z) { const q = FO.at(f, x, y, z, 0, 0, 0); return [q[0], q[1], q[2]]; };
      for (const sg of [-1, 1]) {
        const c = t + sg * o.planters, ring = function (y, k) { return [at(c - L / 2 + k, y, D0 + k), at(c + L / 2 - k, y, D0 + k), at(c + L / 2 - k, y, D1 - k), at(c - L / 2 + k, y, D1 - k)]; };
        E.loft(ring(0.04, 0.07), ring(H - 0.09, 0.02), G);
        for (const s2 of [-1, 1]) {
          emitBox(E, f, c - L / 2, c + L / 2, H - 0.09, H, s2 < 0 ? D0 : D1 - 0.06, s2 < 0 ? D0 + 0.06 : D1, shadeHex(G, 1.12));
          emitBox(E, f, s2 < 0 ? c - L / 2 : c + L / 2 - 0.06, s2 < 0 ? c - L / 2 + 0.06 : c + L / 2, H - 0.09, H, D0 + 0.06, D1 - 0.06, shadeHex(G, 1.12));
        }
        emitBox(E, f, c - L / 2 + 0.05, c + L / 2 - 0.05, H - 0.10, H - 0.045, D0 + 0.05, D1 - 0.05, 0x2a211a);
        const p = at(c, H + 0.10, n), LEAF = [0x1b2b16, 0x2a4420, 0x3a5729];
        hedge(L - 0.16, 0.44, D1 - D0 - 0.13, CBZ.deviceClass === "phone" ? 160 : 460, sg, f.horiz).forEach(function (g, i) { E.put(g, LEAF[i], p[0], p[1], p[2]); });
        const m = at(c, 0, n), hx = f.horiz ? L / 2 : (D1 - D0) / 2, hz = f.horiz ? (D1 - D0) / 2 : L / 2;
        E.solid(m[0] - hx, m[0] + hx, m[2] - hz, m[2] + hz, 0, H + 0.34);
      }
      out.push("planters");
    }
    numberAt();
    return out;
    function numberAt() {
      if (o.number == null || !E.number) return;
      // On the other side of the door from the lantern at eye height; on shops
      // mount beside the door jamb on a clear pier or just below the fascia so
      // it never gets buried behind the awning rail or fascia board.
      const nt = o.numberAt ? o.numberAt.t * (o.lampSide || 1) * -1 : o.numberOver ? t - (W / 2 + 0.34) * (o.lampSide || 1) : t - (W / 2 + 0.38) * (o.lampSide || 1);
      const ny = yb + 1.5;                         // (at eye height: at 1.9 the awning's valance or the canopy hung before it from across the street)
      // Stand proud of facade cladding (SKIN 0.05..0.12) and trim so digits never clip inside.
      const c = FO.at(f, nt, ny, o.numberAt ? o.numberAt.n : 0.12, 0, 0, 0);
      E.number(c[0], c[1], c[2], f.horiz ? { x: 0, z: f.out } : { x: f.out, z: 0 }, String(o.number), 0.18, { t: t, w: W, top: top });
      out.push("number");
    }
  };

  /* ---- HOUSE NUMBERS -------------------------------------------------------------
     Crisp brass digits on a dark plaque standing proud of facade cladding.
     Baked directly into one merged BufferGeometry per 320 m cell with real
     per-digit UVs (no onBeforeCompile vUv shader hack — works identically in
     Three r187 WebGL and WebGPU, 1 draw call per cell). */
  let numPending = [], numAtlas = null, numMat = null;
  const numPools = [];
  if (CBZ.streamBus) CBZ.streamBus(numPools, "numberPools");        // (a freed parcel's go with it)
  function numberAtlas() {
    if (numAtlas || typeof document === "undefined" || !window.THREE) return numAtlas;
    const c = document.createElement("canvas"); c.width = 640; c.height = 80;
    const x = c.getContext("2d");
    if (!x) return null;
    x.fillStyle = "#161a20"; x.fillRect(0, 0, 640, 80);
    x.strokeStyle = "#d4af5a"; x.lineWidth = 3;
    x.strokeRect(2, 2, 636, 76);
    x.fillStyle = "#f4dc96"; x.strokeStyle = "#3a280c"; x.lineWidth = 3;
    x.font = "900 58px Georgia, 'Times New Roman', serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    for (let i = 0; i < 10; i++) {
      x.strokeText(String(i), i * 64 + 32, 42);
      x.fillText(String(i), i * 64 + 32, 42);
    }
    const T = window.THREE;
    numAtlas = new T.CanvasTexture(c);
    if (T.SRGBColorSpace != null) numAtlas.colorSpace = T.SRGBColorSpace;
    numAtlas.anisotropy = 4;
    return numAtlas;
  }
  function numberMaterial() {
    if (numMat) return numMat;
    const T = window.THREE;
    numMat = new T.MeshLambertMaterial({
      map: numberAtlas(), emissive: 0xffe4a0, emissiveMap: numberAtlas(), emissiveIntensity: 0.22,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    numMat._shared = true;
    return numMat;
  }
  CBZ.facadeNumber = function (group, wx, wy, wz, nrm, text, h) {
    text = String(text).replace(/[^0-9]/g, "").slice(0, 4);
    if (!text.length) return;
    h = h || 0.18;
    const dw = h * 0.68, n = text.length;
    const nx = nrm.x || 0, nz = nrm.z != null ? nrm.z : 0;
    // Viewer's RIGHT when facing the wall (up x n = (nz, 0, -nx))
    const tx = nz, tz = -nx;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * dw * 0.96;
      numPending.push({ x: wx + tx * off, y: wy, z: wz + tz * off, nx: nx, nz: nz, tx: tx, tz: tz, w: dw, h: h, dg: +text[i], _grp: group, _own: CBZ.poolOwner ? CBZ.poolOwner() : null });
    }
  };
  CBZ.facadeNumbersFlush = function () {
    if (!numPending.length || !window.THREE) return;
    const batch = numPending; numPending = [];
    if (CBZ.poolsByOwner) CBZ.poolsByOwner(batch, numbersOf); else numbersOf(batch, null);
  };
  function numbersOf(batch, owner) {
    const T = window.THREE, mat = numberMaterial();
    let root = null;
    for (const r of batch) { if (r._grp) { root = CBZ.poolIdentityHost ? CBZ.poolIdentityHost(r._grp) : r._grp.parent; if (root) break; } }
    if (!root || root === CBZ.scene) root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    if (!root) return;
    const phone = CBZ.deviceClass === "phone";
    const packOn = phone || (CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK !== false && CBZ.CONFIG.DRAW_PACK !== "0" && (CBZ.CONFIG.DRAW_PACK === "all" || (CBZ.renderer ? CBZ.renderer.capabilities && CBZ.renderer.capabilities.isWebGL2 && !CBZ.renderer.isWebGPURenderer : typeof WebGL2RenderingContext !== "undefined")));
    const SECT = packOn ? 96 : 320, cells = new Map();      // (small enough to be left out one by one: packReach)
    for (const r of batch) { const k = Math.floor(r.x / SECT) + "," + Math.floor(r.z / SECT); let a = cells.get(k); if (!a) { a = []; cells.set(k, a); } a.push(r); }
    cells.forEach(function (recs) {
      const n = recs.length;
      const pos = new Float32Array(n * 18);
      const nrm = new Float32Array(n * 18);
      const uv = new Float32Array(n * 12);
      let nx0 = 1e9, nx1 = -1e9, ny0 = 1e9, ny1 = -1e9, nz0 = 1e9, nz1 = -1e9;
      for (let i = 0; i < n; i++) {
        const r = recs[i], hw = r.w * 0.5, hh = r.h * 0.5;
        const tx = r.tx != null ? r.tx : r.nz, tz = r.tz != null ? r.tz : -r.nx;
        const x0 = r.x - tx * hw, z0 = r.z - tz * hw;
        const x1 = r.x + tx * hw, z1 = r.z + tz * hw;
        const y0 = r.y - hh, y1 = r.y + hh;
        nx0 = Math.min(nx0, x0, x1); nx1 = Math.max(nx1, x0, x1);
        ny0 = Math.min(ny0, y0); ny1 = Math.max(ny1, y1);
        nz0 = Math.min(nz0, z0, z1); nz1 = Math.max(nz1, z0, z1);
        const u0 = (r.dg + 0.03) / 10, u1 = (r.dg + 0.97) / 10;
        const p = i * 18, u = i * 12;
        // CCW outward quad: BL, BR, TR / BL, TR, TL
        pos[p] = x0; pos[p + 1] = y0; pos[p + 2] = z0;
        pos[p + 3] = x1; pos[p + 4] = y0; pos[p + 5] = z1;
        pos[p + 6] = x1; pos[p + 7] = y1; pos[p + 8] = z1;
        pos[p + 9] = x0; pos[p + 10] = y0; pos[p + 11] = z0;
        pos[p + 12] = x1; pos[p + 13] = y1; pos[p + 14] = z1;
        pos[p + 15] = x0; pos[p + 16] = y1; pos[p + 17] = z0;
        for (let k = 0; k < 6; k++) { nrm[p + k * 3] = r.nx; nrm[p + k * 3 + 1] = 0; nrm[p + k * 3 + 2] = r.nz; }
        uv[u] = u0; uv[u + 1] = 0; uv[u + 2] = u1; uv[u + 3] = 0; uv[u + 4] = u1; uv[u + 5] = 1;
        uv[u + 6] = u0; uv[u + 7] = 0; uv[u + 8] = u1; uv[u + 9] = 1; uv[u + 10] = u0; uv[u + 11] = 1;
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(pos, 3));
      g.setAttribute("normal", new T.BufferAttribute(nrm, 3));
      g.setAttribute("uv", new T.BufferAttribute(uv, 2));
      g.boundingSphere = new T.Sphere(new T.Vector3((nx0 + nx1) / 2, (ny0 + ny1) / 2, (nz0 + nz1) / 2), Math.hypot(nx1 - nx0, ny1 - ny0, nz1 - nz0) / 2 + 1);
      const mesh = new T.Mesh(g, mat);
      mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.frustumCulled = true;
      mesh.name = "house-numbers";
      if (packOn) mesh.userData.packReach = 70;      // (core/drawpack.js: a digit is 18 cm)
      mesh.userData.worldSpacePool = "houseNumbers";
      mesh.userData.digitCount = n;
      root.add(mesh);
      numPools.push(mesh); if (CBZ.poolGive) CBZ.poolGive(mesh, owner);
    });
  }
  CBZ.facadeNumbersHideInBox = function (x0, x1, y0, y1, z0, z1) {
    let hidden = 0;
    for (let i = numPending.length - 1; i >= 0; i--) {
      const r = numPending[i];
      if (r.x >= x0 && r.x <= x1 && r.y >= y0 && r.y <= y1 && r.z >= z0 && r.z <= z1) {
        numPending.splice(i, 1);
        hidden++;
      }
    }
    for (let mi = 0; mi < numPools.length; mi++) {
      const mesh = numPools[mi];
      if (!mesh || !mesh.geometry) continue;
      const posAttr = mesh.geometry.attributes && mesh.geometry.attributes.position;
      if (!posAttr || !posAttr.array) continue;
      const bs = mesh.geometry.boundingSphere;
      if (bs) {
        const cx = Math.max(x0, Math.min(x1, bs.center.x));
        const cy = Math.max(y0, Math.min(y1, bs.center.y));
        const cz = Math.max(z0, Math.min(z1, bs.center.z));
        const dx = bs.center.x - cx, dy = bs.center.y - cy, dz = bs.center.z - cz;
        if (dx * dx + dy * dy + dz * dz > bs.radius * bs.radius + 1) continue;
      }
      const arr = posAttr.array;
      let dirty = false;
      for (let p = 0; p + 17 < arr.length; p += 18) {
        const ax = arr[p], ay = arr[p + 1], az = arr[p + 2];
        const bx = arr[p + 6], by = arr[p + 7], bz = arr[p + 8];
        if (ax === 0 && ay === 0 && az === 0 && bx === 0 && by === 0 && bz === 0) continue;
        const qx = (ax + bx) * 0.5, qy = (ay + by) * 0.5, qz = (az + bz) * 0.5;
        if (qx >= x0 && qx <= x1 && qy >= y0 && qy <= y1 && qz >= z0 && qz <= z1) {
          arr.fill(0, p, p + 18);
          dirty = true;
          hidden++;
        }
      }
      if (dirty) posAttr.needsUpdate = true;
    }
    return hidden;
  };
  CBZ.facadeNumberStats = function () { let n = 0; for (const p of numPools) n += (p.userData && p.userData.digitCount) || p.count || 0; return { pools: numPools.length, digits: n, pending: numPending.length }; };

  /* ---- WHERE A GRAMMAR LEFT THE WALL OPEN -------------------------------------
     recs: the facade's own boxes, building-local [x,y,z,w,h,d,col]. A box that
     stands proud of the wall (outer > 26 mm) and starts near it (inner < 12 cm)
     COVERS the wall; flush paint does not, and neither does the grammar's own
     glass (it marks a window: isGlass). Scans each storey of each face at three
     heights, grows every clear run up and down, and falls back to a regular
     rhythm on a storey the grammar clad solid. (Lifted from
     world/disaster_arena.js glazeBuilding, which now calls this one.)
     o: { w, d, storeys, fh, doorSide, doorHalf, isGlass(col), skip(f, k) ->
          true to leave a storey alone, tower, house }
     Returns [{ s, k, t0, t1, y0, y1, forced, bare }]. */
  FO.isGlassHex = function (c) {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const l = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
    return l < 0.14 && b >= r && b >= g * 0.9;
  };
  function drain(it) { let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  FO.scan = function (recs, o) { return drain(FO.scanSteps(recs, o, NEVER)); };
  // the same, yielding on the island build's slice clock between storeys
  FO.scanSteps = function* (recs, o, lateFn) {
    const late = clockOf(lateFn);
    const isGlass = o.isGlass || FO.isGlassHex;
    const faces = FO.faces(o.w, o.d);
    const DEEP_CLAD = 0.34, STEP = 0.06, VSTEP = 0.05;
    const out = [];
    for (const f of faces) {
      const list = [], deep = [];
      for (const b of recs) {
        if (isGlass(b[6])) continue;
        const nC = f.horiz ? b[2] : b[0], nH = (f.horiz ? b[5] : b[3]) / 2;
        const outer = f.out > 0 ? (nC + nH) - f.halfN : -f.halfN - (nC - nH);
        const inner = f.out > 0 ? (nC - nH) - f.halfN : -f.halfN - (nC + nH);
        if (outer < 0.026) continue;
        const tC = f.horiz ? b[0] : b[2], tH = (f.horiz ? b[3] : b[5]) / 2;
        // standing off the wall, a thin post or column is something you see a
        // window past; a SCREEN (a panel 45 cm+ wide within 80 cm of the wall,
        // a fin, a spandrel standing proud) is something it would hide behind
        if (inner > 0.12 && !(inner <= 0.8 && tH * 2 >= 0.45 && b[4] >= 0.3)) continue;
        // shallow RELIEF (a plank reveal, a panel joint: under 8 cm proud and
        // under 12 cm wide or tall) is texture on the wall, not a wall over a
        // window: the cut takes it out of the opening
        if (outer < 0.08 && (b[4] < 0.12 || tH * 2 < 0.12)) continue;
        const q = [tC - tH, tC + tH, b[1] - b[4] / 2, b[1] + b[4] / 2, outer, inner];
        list.push(q);
        // "deep" = architecture standing OFF the wall (a column, a porch, an eave):
        // a forced window never goes behind one. Thick cladding laid AGAINST
        // the wall (an adobe's mass, a rusticated base) is the wall: it is cut.
        if (outer > DEEP_CLAD && inner > 0.05) deep.push(q);
      }
      const hit = function (L, t, y) {
        for (let i = 0; i < L.length; i++) { const q = L[i]; if (t > q[0] && t < q[1] && y > q[2] && y < q[3]) return true; }
        return false;
      };
      /* THE SWEEPS ASK ONE ROW (or one column) AT A TIME. A run sweep holds y
         fixed and walks t in 6 cm steps; the grow loops hold t and walk y. So
         each takes only the boxes that cross its row (column) once, and the
         step test is one interval check against those few, not the whole
         face's list (measured: this scan was 3.9 s of a 25 s city build).
         Same comparisons, same answers. */
      const rowOf = function (y) {
        const r = [];
        for (let i = 0; i < list.length; i++) { const q = list[i]; if (y > q[2] && y < q[3]) r.push(q[0], q[1]); }
        return r;
      };
      const colOf = function (t) {
        const c = [];
        for (let i = 0; i < list.length; i++) { const q = list[i]; if (t > q[0] && t < q[1]) c.push(q[2], q[3]); }
        return c;
      };
      const inSpans = function (S, x) {
        for (let i = 0; i < S.length; i += 2) if (x > S[i] && x < S[i + 1]) return true;
        return false;
      };
      const half = f.span / 2 - 0.45;
      if (late()) yield 0;
      for (let k = 0; k < o.storeys; k++) {
        if (late()) yield 0;
        if (o.skip && o.skip(f, k)) continue;
        const shop = false;
        const b0 = k * o.fh + 0.55, b1 = (k + 1) * o.fh - 0.45;
        const doorBand = f.s === o.doorSide && k === 0;
        const made = [];
        const overlapsMade = function (u0, u1, v0, v1) {
          return made.some(function (m) { return u1 > m[0] + 0.02 && u0 < m[1] - 0.02 && v1 > m[2] + 0.02 && v0 < m[3] - 0.02; });
        };
        const runsAt = function (yS) {
          const res = [];
          let start = null;
          const row = rowOf(yS);
          for (let t = -half; t <= half + 1e-6; t += STEP) {
            const doorBlock = doorBand && Math.abs(t) < o.doorHalf;
            const open = !doorBlock && !inSpans(row, t);
            if (open && start == null) start = t;
            if ((!open || t + STEP > half + 1e-6) && start != null) {
              const end = open ? t : t - STEP;
              if (end - start >= 0.45) res.push([start, end, yS]);
              start = null;
            }
          }
          return res;
        };
        const runs = [];
        for (const frac of [0.55, 0.3, 0.8]) for (const r of runsAt(b0 + (b1 - b0) * frac)) runs.push(r);
        for (const run of runs) {
          const tm = (run[0] + run[1]) / 2, yS = run[2];
          let v0 = yS, v1 = yS;
          const col = colOf(tm);
          while (v0 - VSTEP >= b0 && !inSpans(col, v0 - VSTEP)) v0 -= VSTEP;
          while (v1 + VSTEP <= b1 && !inSpans(col, v1 + VSTEP)) v1 += VSTEP;
          if (v1 - v0 < 0.5) continue;
          const u0 = run[0] - STEP / 2, u1 = run[1] + STEP / 2;
          if (overlapsMade(u0, u1, v0, v1)) continue;
          made.push([u0, u1, v0, v1]);
          out.push({ s: f.s, k: k, t0: u0, t1: u1, y0: v0, y1: v1, forced: false, bare: !inSpans(col, v0 - 0.12), shop: shop });
        }
        // a storey the grammar clad solid still gets windows, on a rhythm
        const span = 2 * half;
        const winW = o.tower ? 1.5 : 1.1, pitch = o.tower ? 2.3 : 3.1;
        const want = Math.max(1, Math.floor((span + pitch - winW) / pitch));
        let have = 0;
        for (const m of made) have += m[1] - m[0];
        if (span > winW + 0.3 && have < want * winW * 0.55) {
          const s0 = k * o.fh;
          const fv0 = Math.max(b0, s0 + (o.tower ? 0.8 : 0.9));
          const fv1 = Math.min(b1, o.tower ? b1 : s0 + 2.15);
          if (fv1 - fv0 >= 0.6) {
            for (let i = 0; i < want; i++) {
              const tc = -half + (i + 0.5) * (span / want);
              const u0 = tc - winW / 2, u1 = tc + winW / 2;
              if (o.shut && o.shut.some(function (q) { return q.s === f.s && u1 > q.t0 - 0.3 && u0 < q.t1 + 0.3 && fv0 < q.y1 + 0.1; })) continue;
              if (doorBand && u1 > -o.doorHalf && u0 < o.doorHalf) continue;
              if (overlapsMade(u0 - 0.25, u1 + 0.25, fv0, fv1)) continue;
              let blocked = false;
              for (let q = 0; q <= 4 && !blocked; q++) for (let r = 0; r <= 3 && !blocked; r++)
                blocked = hit(deep, u0 + (u1 - u0) * q / 4, fv0 + (fv1 - fv0) * r / 3);
              if (blocked) continue;
              // the cut goes through every layer laid against the wall here
              let reach = 0.3;
              for (const q of list) if (q[5] <= 0.12 && q[1] > u0 && q[0] < u1 && q[3] > fv0 && q[2] < fv1) reach = Math.max(reach, q[4] + 0.02);
              made.push([u0, u1, fv0, fv1]);
              out.push({ s: f.s, k: k, t0: u0, t1: u1, y0: fv0, y1: fv1, forced: true, bare: true, reach: Math.min(1.2, reach) });
            }
          }
        }
      }
    }
    return out;
  };

  /* ---- CUT THE GRAMMAR'S BOXES OUT OF THE OPENINGS ----------------------------
     Every deco box lying in the wall's plane zone loses the part inside an
     opening; a grammar's glass box is cleared from the opening through its
     whole depth (it was a painting of the window that is now real). Proud
     ornament (a frame, a shutter, a column) is kept. In place on `recs`. */
  FO.cutRecs = function (recs, holes, o) { return drain(FO.cutRecsSteps(recs, holes, o, NEVER)); };
  FO.cutRecsSteps = function* (recs, holes, o, lateFn) {
    const late = clockOf(lateFn);
    if (!holes.length) return recs;
    const SUB = CBZ.FACADE_F && CBZ.FACADE_F.subtractBox;
    if (!SUB) return recs;
    const isGlass = o.isGlass || FO.isGlassHex;
    const faces = FO.faces(o.w, o.d);
    const WT = o.wt || 0.4;
    const volOf = function (h, reach) {
      const f = faces[h.s], n0 = f.halfN - WT - 0.05, n1 = f.halfN + 0.03 + reach;
      const lo = f.out > 0 ? n0 : -n1, hi = f.out > 0 ? n1 : -n0;
      return f.horiz ? { x0: h.t0, x1: h.t1, z0: lo, z1: hi, y0: h.y0, y1: h.y1 }
                     : { x0: lo, x1: hi, z0: h.t0, z1: h.t1, y0: h.y0, y1: h.y1 };
    };
    const vol = holes.map(function (h) { return volOf(h, h.forced ? Math.max(0.3, h.reach || 0) : (h.reach || 0)); });
    const volGlass = holes.map(function (h) { return volOf(h, 2.0); });
    const kept = [];
    const queue = recs.slice();
    for (let qi = 0; qi < queue.length; qi++) {
      if ((qi & 31) === 31 && late()) yield 0;
      const b = queue[qi];
      const bx0 = b[0] - b[3] / 2, bx1 = b[0] + b[3] / 2, by0 = b[1] - b[4] / 2, by1 = b[1] + b[4] / 2, bz0 = b[2] - b[5] / 2, bz1 = b[2] + b[5] / 2;
      const vols = isGlass(b[6]) ? volGlass : vol;
      let hit = null;
      for (let j = 0; j < vols.length; j++) {
        const c = vols[j];
        if (bx1 > c.x0 + 1e-4 && bx0 < c.x1 - 1e-4 && bz1 > c.z0 + 1e-4 && bz0 < c.z1 - 1e-4 && by1 > c.y0 + 1e-4 && by0 < c.y1 - 1e-4) { hit = c; break; }
      }
      if (!hit) { kept.push(b); continue; }
      /* SKIN GOES THROUGH WHOLE. A box laid against the wall and shallow (a
         plank reveal, a render band, a tile course: within 40 cm of the wall
         and starting at it) is cut through its whole depth: cut only to the
         plane zone, its front 2 cm would be left floating across the window. */
      {
        const hs = vol.indexOf(hit) >= 0 ? holes[vol.indexOf(hit)] : (volGlass.indexOf(hit) >= 0 ? holes[volGlass.indexOf(hit)] : null);
        if (hs) {
          const f = faces[hs.s];
          const nC = f.horiz ? b[2] : b[0], nH = (f.horiz ? b[5] : b[3]) / 2;
          const outer = f.out > 0 ? (nC + nH) - f.halfN : -f.halfN - (nC - nH);
          const inner = f.out > 0 ? (nC - nH) - f.halfN : -f.halfN - (nC + nH);
          if (inner <= 0.05 && outer > 0.03 && outer <= 0.4) {
            const deep = volOf(hs, outer + 0.01);
            if (f.horiz) { hit = Object.assign({}, hit, { z0: Math.min(hit.z0, deep.z0), z1: Math.max(hit.z1, deep.z1) }); }
            else { hit = Object.assign({}, hit, { x0: Math.min(hit.x0, deep.x0), x1: Math.max(hit.x1, deep.x1) }); }
          }
        }
      }
      const parts = SUB([bx0, bx1, by0, by1, bz0, bz1], hit);
      for (const p of parts) {
        const nb = [(p[0] + p[1]) / 2, (p[2] + p[3]) / 2, (p[4] + p[5]) / 2, p[1] - p[0], p[3] - p[2], p[5] - p[4], b[6]];
        for (let k = 7; k < b.length; k++) nb.push(b[k]);
        queue.push(nb);
      }
    }
    recs.length = 0;
    for (const b of kept) recs.push(b);
    return recs;
  };

  /* ---- NO TWO SURFACES IN ONE PLANE --------------------------------------------
     The last word on flicker, for ornament the grammars lay on top of each
     other: two boxes of different colours whose faces point the same way and
     lie in the same plane (within 5 mm) over an overlapping area are drawn
     by the depth buffer in whichever order the angle favours. The LATER box
     is the one the author laid on top, so it wins: the earlier box's face is
     pulled back 20 mm behind it (the box shrinks by 20 mm on that side, which
     no eye can see; the face it pulls back is hidden by the later one).
     `walls`, when given ([x0,x1,y0,y1,z0,z1] boxes in the same frame, the
     shell's own wall pieces), are fixed planes: a deco face lying in a wall's
     face is pushed 20 mm OUT of it instead (the dressing replaces the wall
     surface it lies on, it never shares it). In place on `recs`
     ([x,y,z,w,h,d,col,...]); returns the number of faces moved.            */
  /* resolveCoplanarSteps is the same pass as a generator: it yields every
     few thousand face pairs, so a streamed island (world/archipelago.js
     through world/disaster_arena.js) can spread one building's pass over
     frames. resolveCoplanar runs it to the end, as it always ran. */
  FO.resolveCoplanar = function (recs, walls, tol) {
    const it = FO.resolveCoplanarSteps(recs, walls, tol, NEVER);
    let r = it.next();
    while (!r.done) r = it.next();
    return r.value;
  };
  /* (it yields on the island build's slice clock, CBZ.sliceLate: when the
     running slice has had its millisecond, wherever the pass is; `late` is
     that clock, or never for a run to the end) */
  function NEVER() { return false; }
  function clockOf(late) { return late || CBZ.sliceLate || NEVER; }
  function resolved(recs, B, moved) {
    if (moved) for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      r[0] = (B[i * 6] + B[i * 6 + 1]) / 2; r[3] = B[i * 6 + 1] - B[i * 6];
      r[1] = (B[i * 6 + 2] + B[i * 6 + 3]) / 2; r[4] = B[i * 6 + 3] - B[i * 6 + 2];
      r[2] = (B[i * 6 + 4] + B[i * 6 + 5]) / 2; r[5] = B[i * 6 + 5] - B[i * 6 + 4];
    }
    return moved;
  }
  FO.resolveCoplanarSteps = function* (recs, walls, tol, lateFn, bakeKey) {
    const late = clockOf(lateFn);
    tol = tol == null ? 0.0068 : tol;   // a hair over the 5 mm the census holds us to
    /* THE STEP IS SET BY THE DEPTH BUFFER, NOT BY THE CENSUS. A face this
       resolver moved used to land 10 mm from the one it cleared, and 10 mm is
       only resolved to ~92 m by the on-foot camera (~65 m in first person,
       tools/facade-census.mjs DEPTH BANDS): every ornament it settled went on
       fighting across the street, flickering while the view moved, which is
       the facade flicker the 5 mm census called fixed. 20 mm holds to ~130 m,
       where the haze is closing in and a 3 cm moulding is a pixel. (Widening
       tol as well re-clusters whole runs of ornament and was measured to push
       pieces across windows, so tol stays.) */
    const EPS = 0.02;
    const n = recs.length;
    if (!n) return 0;
    // box bounds, mutable; a box's colour as a small number
    const B = new Float64Array(n * 6), hue = new Int32Array(n), hues = new Map();
    for (let i = 0; i < n; i++) {
      const r = recs[i];
      B[i * 6] = r[0] - r[3] / 2; B[i * 6 + 1] = r[0] + r[3] / 2;
      B[i * 6 + 2] = r[1] - r[4] / 2; B[i * 6 + 3] = r[1] + r[4] / 2;
      B[i * 6 + 4] = r[2] - r[5] / 2; B[i * 6 + 5] = r[2] + r[5] / 2;
      let c = hues.get(r[6]); if (c === undefined) hues.set(r[6], c = hues.size); hue[i] = c;
    }
    // the fixed solids (walls, slabs, veneer) on a coarse grid, to ask "is the
    // air in front of this face really air?" — a face laid against a wall
    // (an ornament's back) is never seen, and is left exactly where it is
    const W = walls || [];
    const nW = W.length, V = new Float64Array(nW * 6);
    for (let k = 0; k < nW; k++) for (let c = 0; c < 6; c++) V[k * 6 + c] = W[k][c];
    // Only the flagship asks to persist this pass. Its 52 floors cost more
    // to resolve than the rest of downtown. Include every input byte that
    // can affect a decision, including the order and equality of colours.
    let sig;
    if (bakeKey && CBZ.bakeGet && CBZ.bakePut && CBZ.bakeHashArr &&
        !/^(manifest|fetch|decode)$/.test(CBZ.bakeStats?.ship?.state)) {
      sig = ["planes-v1", tol, EPS, CBZ.bakeHashArr(B), CBZ.bakeHashArr(hue), CBZ.bakeHashArr(V)].join("|");
      const hit = CBZ.bakeGet(bakeKey, sig);
      if (hit && hit.bounds instanceof Float64Array && hit.bounds.length === B.length && hit.moved?.length === 1)
        return resolved(recs, hit.bounds, hit.moved[0]);
    }
    // For towers, also split each column by height. The grid supplies only
    // candidates and the exact overlap test below is unchanged.
    const GC = 4, wg = new Map(), levels = nW >= 768;
    const gridKey = (i, j, y) => i * 1048576 + j * 1024 + y;
    for (let k = 0; k < W.length; k++) {
      const w = W[k];
      const i0 = Math.floor(w[0] / GC), i1 = Math.floor(w[1] / GC), k0 = Math.floor(w[4] / GC), k1 = Math.floor(w[5] / GC);
      if ((i1 - i0 + 1) * (k1 - k0 + 1) > 200) continue;
      const y0 = levels ? Math.floor(w[2] / GC) : 0, y1 = levels ? Math.floor(w[3] / GC) : 0;
      for (let i = i0; i <= i1; i++) for (let j = k0; j <= k1; j++) for (let y = y0; y <= y1; y++) {
        const key = gridKey(i, j, y);
        let L = wg.get(key); if (!L) { L = []; wg.set(key, L); } L.push(k);
      }
    }
    /* IS THE FACE (a, s) OF BOX i HIDDEN over the rect [u0,u1] x [v0,v1]?
       Hidden only where the WHOLE overlap is backed by solid (a face half over
       a window opening is seen through the glass from the room): the air 3 mm
       in front of it lies inside fixed boxes everywhere.

       This is FO.solidRects(rect minus the fixed boxes) asked only "is
       anything left?", answered without building the rects: the same grid
       over the hole edges (same uniq at 4 mm), the first solid cell answers
       no. Every merged rect is at least one cell (> 4 mm) on each side, so
       "a left rect wider and taller than 2 mm" is exactly "a solid cell";
       with no hole at all inside the 1 cm margins the whole rect is left.
       Candidates are visited once per call by a stamp, not a Set. (Measured:
       the Set + rect-building version was 6.3 s of a 25 s city build.) */
    const wStamp = new Int32Array(W.length);
    let wStampN = 0;
    const hA0 = [], hA1 = [], hY0 = [], hY1 = [], gX = [], gY = [];
    const uniq4 = function (arr) {
      arr.sort(function (p, q) { return p - q; });
      let n2 = 0;
      for (let i = 0; i < arr.length; i++) { const x = arr[i]; if (!n2 || x - arr[n2 - 1] > 0.004) arr[n2++] = x; }
      arr.length = n2;
      return arr;
    };
    function faceHidden(i, a, s, u, v, u0, u1, v0, v1) {
      const off = B[i * 6 + a * 2 + s] + (s ? 0.003 : -0.003);
      // the candidate fixed boxes: every grid cell the rect spans
      const xs0 = a === 0 ? off : (u === 0 ? u0 : v0), xs1 = a === 0 ? off : (u === 0 ? u1 : v1);
      const zs0 = a === 2 ? off : (u === 2 ? u0 : v0), zs1 = a === 2 ? off : (u === 2 ? u1 : v1);
      const y0 = levels ? Math.floor((a === 1 ? off : (u === 1 ? u0 : v0)) / GC) : 0;
      const y1 = levels ? Math.floor((a === 1 ? off : (u === 1 ? u1 : v1)) / GC) : 0;
      wStampN++;
      let nh = 0, nm = 0;
      for (let gi = Math.floor(xs0 / GC); gi <= Math.floor(xs1 / GC); gi++) for (let gk = Math.floor(zs0 / GC); gk <= Math.floor(zs1 / GC); gk++) for (let gy = y0; gy <= y1; gy++) {
        const L = wg.get(gridKey(gi, gk, gy)); if (!L) continue;
        for (let q = 0; q < L.length; q++) {
          const k = L[q];
          if (wStamp[k] === wStampN) continue; wStamp[k] = wStampN;
          const w = W[k];
          if (!(off > w[a * 2] && off < w[a * 2 + 1])) continue;
          if (w[u * 2 + 1] <= u0 || w[u * 2] >= u1 || w[v * 2 + 1] <= v0 || w[v * 2] >= v1) continue;
          nh++;
          const ha0 = w[u * 2], ha1 = w[u * 2 + 1], hy0 = w[v * 2], hy1 = w[v * 2 + 1];
          // solidRects' own filter: a hole that reaches 1 cm into the rect
          if (!(ha1 > u0 + 0.01 && ha0 < u1 - 0.01 && hy1 > v0 + 0.01 && hy0 < v1 - 0.01)) continue;
          // one hole over the whole rect: nothing is left
          if (ha0 <= u0 && ha1 >= u1 && hy0 <= v0 && hy1 >= v1) return true;
          hA0[nm] = ha0; hA1[nm] = ha1; hY0[nm] = hy0; hY1[nm] = hy1; nm++;
        }
      }
      if (!nh) return false;
      if (!nm) return !((u1 - u0) > 0.002 && (v1 - v0) > 0.002);
      gX.length = 0; gY.length = 0;
      gX.push(u0, u1); gY.push(v0, v1);
      for (let h = 0; h < nm; h++) {
        gX.push(Math.max(u0, Math.min(u1, hA0[h])), Math.max(u0, Math.min(u1, hA1[h])));
        gY.push(Math.max(v0, Math.min(v1, hY0[h])), Math.max(v0, Math.min(v1, hY1[h])));
      }
      uniq4(gX); uniq4(gY);
      for (let jy = 0; jy < gY.length - 1; jy++) {
        const cy = (gY[jy] + gY[jy + 1]) / 2;
        for (let ix = 0; ix < gX.length - 1; ix++) {
          const cx = (gX[ix] + gX[ix + 1]) / 2;
          let open = false;
          for (let h = 0; h < nm; h++) if (cx > hA0[h] && cx < hA1[h] && cy > hY0[h] && cy < hY1[h]) { open = true; break; }
          if (!open) return false;                 // a solid cell: something is left
        }
      }
      return true;
    }
    let moved = 0, work = 0;
    const CELL = 0.02;
    /* THE PASS WALKS PLAIN NUMBERS. Eighteen times (three rounds, three axes, two
       sides) every face went into a Map of arrays by its plane, every wall into
       another, and all of them were sorted anew: 1.4 s of the 18 before the first
       step in the city. A plane is a chain now (the last face in a slot, and from
       each the one before it), filled only where something may have to move; the
       walls' chains are filled once; the order of the round before is the start of
       the next one's; and what was calm and has not been touched since is calm. The
       faces it moves, and where to, are the same. */
    const bits = Math.max(6, Math.min(16, 33 - Math.clz32(Math.max(n, nW)))), SLOT = 32 - bits;
    const slotOf = function (k) { return Math.imul(k, 0x9E3779B1) >>> SLOT; };
    const cellOf = function (p) { return Math.round(p / CELL); };
    const head = new Int32Array(1 << bits), next = new Int32Array(n), prev = new Int32Array(n);
    const wHead = [], wNext = [];                                                  // the walls', per side
    const wallsOf = function (q) {
      if (wHead[q]) return;
      const H = wHead[q] = new Int32Array(1 << bits).fill(-1), N = wNext[q] = new Int32Array(nW);
      for (let k = 0; k < nW; k++) { const h = slotOf(cellOf(V[k * 6 + q])); N[k] = H[h]; H[h] = k; }
    };
    // faces in the order of one of their bounds (to a micrometre; at the same place, as
    // they were laid): the bound and the number in one double, so no comparing by function
    const KEY = new Float64Array(n), LOT = 1048576;
    const inOrder = function (L, m, f, lo) {
      if (m < 12) {
        for (let x = 1; x < m; x++) { const i = L[x], k = B[i * 6 + f]; let y = x - 1; while (y >= 0) { const d = B[L[y] * 6 + f] - k; if (d < 1e-7 && (d < -1e-7 || L[y] < i)) break; L[y + 1] = L[y]; y--; } L[y + 1] = i; }
        return;
      }
      for (let x = 0; x < m; x++) { const i = L[x]; KEY[x] = Math.round((B[i * 6 + f] - lo) * 1e6) * LOT + i; }
      KEY.subarray(0, m).sort();
      for (let x = 0; x < m; x++) L[x] = KEY[x] % LOT;
    };
    const pos = new Int32Array(n);                 // a face's place in its cluster's plane order
    const orders = [];                             // per side: the faces by plane, as the last round left them
    const mark = new Int32Array(n);                // the cluster that struck a face
    let marks = 0;
    const seen = new Int32Array(n), calm = new Int32Array(n * 6).fill(-1), calmV = new Int32Array(n * 6), free = new Int32Array(n * 6).fill(-1);   // seen: how often a box has moved; calm / free: in which cluster, out of every wall, at which count
    let calms = 0;
    // rounds over all three axes: settling a face on one axis can make a box
    // reach into a wall, putting a SIDE face in a jamb's plane
    for (let round = 0; round < 3; round++) {
    const movedBefore = moved;
    for (let a = 0; a < 3; a++) {
      const u = a === 0 ? 1 : 0, v = a === 2 ? 1 : 2, u0 = u * 2, u1 = u0 + 1, v0 = v * 2, v1 = v0 + 1;
      for (let s = 0; s < 2; s++) {
        const q = a * 2 + s;
        // CLUSTERS, not pairs: every face on (about) one plane that overlaps a
        // face of another colour gets its OWN plane, in the order the boxes
        // were laid: the last one laid stays, each earlier one steps back
        // behind it (a box too thin to give up the depth steps forward
        // instead), to the nearest plane 20 mm (EPS) steps away where it overlaps
        // NO other face of another colour. Pairwise nudging cascaded.
        // the fixed planes of this side (walls, slabs, veneer, column caps)
        const fixedAt = function (i, p) {
          if (!nW) return false;
          wallsOf(q);
          const H = wHead[q], N = wNext[q], b = i * 6, c = cellOf(p);
          const bu0 = B[b + u0], bu1 = B[b + u1], bv0 = B[b + v0], bv1 = B[b + v1];
          for (let kk = c - 1; kk <= c + 1; kk++) for (let k = H[slotOf(kk)]; k >= 0; k = N[k]) {
            const w = k * 6;
            if (Math.abs(V[w + q] - p) > tol) continue;
            if (Math.min(bu1, V[w + u1]) - Math.max(bu0, V[w + u0]) < 0.002) continue;
            if (Math.min(bv1, V[w + v1]) - Math.max(bv0, V[w + v0]) < 0.002) continue;
            return true;
          }
          return false;
        };
        let filed = false;
        // A tower has thousands of faces on the same plane. Relink both
        // neighbours when a face moves, without walking down the whole list.
        const put = function (i) {
          const h = slotOf(cellOf(B[i * 6 + q])), first = head[h];
          if (first >= 0) prev[first] = i;
          prev[i] = -1; next[i] = first; head[h] = i;
        };
        const take = function (i) {
          const left = prev[i], right = next[i];
          if (left < 0) head[slotOf(cellOf(B[i * 6 + q]))] = right;
          else next[left] = right;
          if (right >= 0) prev[right] = left;
        };
        const move = function (i, p) { take(i); B[i * 6 + q] = p; put(i); seen[i]++; moved++; };
        // does face i, set at plane p, share it with an overlapping face of another colour?
        const clash = function (i, p) {
          if (!filed) { filed = true; head.fill(-1); for (let k = 0; k < n; k++) put(k); }
          const b = i * 6, c = cellOf(p), hi = hue[i], bu0 = B[b + u0], bu1 = B[b + u1], bv0 = B[b + v0], bv1 = B[b + v1];
          for (let kk = c - 1; kk <= c + 1; kk++) for (let j = head[slotOf(kk)]; j >= 0; j = next[j]) {
            if (hue[j] === hi) continue;
            const w = j * 6;
            if (Math.abs(B[w + q] - p) > tol) continue;
            if (Math.min(bu1, B[w + u1]) - Math.max(bu0, B[w + u0]) >= 0.002 && Math.min(bv1, B[w + v1]) - Math.max(bv0, B[w + v0]) >= 0.002) return true;
          }
          return fixedAt(i, p);
        };
        let order = orders[q], lo = Infinity;
        if (!order) { order = orders[q] = new Int32Array(n); for (let i = 0; i < n; i++) order[i] = i; }
        for (let i = 0; i < n; i++) { const p = B[i * 6 + q]; if (p < lo) lo = p; }
        inOrder(order, n, q, lo);
        if (late()) yield 0;
        const dir = s === 1 ? -1 : 1;              // "back" = into the box
        let c0 = 0;
        while (c0 < order.length) {
          let c1 = c0 + 1;
          while (c1 < order.length && B[order[c1] * 6 + q] - B[order[c1 - 1] * 6 + q] <= tol) c1++;
          // (nobody in it has moved since they stood together and nothing was wrong)
          let same = c1 - c0 >= 2 ? calm[order[c0] * 6 + q] : -1;
          for (let x = c0; same >= 0 && x < c1; x++) { const f = order[x] * 6 + q; if (calm[f] !== same || calmV[f] !== seen[order[x]]) same = -1; }
          if (c1 - c0 >= 2 && same < 0) {
            const L = order.slice(c0, c1);
            let struck = 0; marks++;
            /* THE PAIRS, SWEPT. Only faces that overlap along u can clash, so
               the cluster is walked in u order and each face meets only the
               ones whose u range starts before its own ends (the exact
               overlap test still decides); along v instead where the faces lie
               less over one another that way (a column of bands). A pair whose
               two faces are both already marked adds nothing, so its hidden-face
               test is skipped. `i` is still the face earlier in the plane order,
               as in the all-pairs loop this replaced (2 s + 6 s of a 25 s build
               on downtown's long ornament runs): the same set of faces. */
            let su = 0, sv = 0, au = Infinity, bu = -Infinity, av = Infinity, bv = -Infinity;
            for (let x = 0; x < L.length; x++) {
              const b = L[x] * 6, p0 = B[b + u0], p1 = B[b + u1], q0 = B[b + v0], q1 = B[b + v1]; pos[L[x]] = x;
              su += p1 - p0; sv += q1 - q0; if (p0 < au) au = p0; if (p1 > bu) bu = p1; if (q0 < av) av = q0; if (q1 > bv) bv = q1;
            }
            const f0 = su * (bv - av) <= sv * (bu - au) ? u0 : v0, f1 = f0 + 1;
            inOrder(L, L.length, f0, f0 === u0 ? au : av);
            for (let xp = 0; xp < L.length; xp++) {
              const pp = L[xp], bp = pp * 6, end = B[bp + f1], hp = hue[pp];
              for (let yp = xp + 1; yp < L.length; yp++) {
              if (++work >= 64) { work = 0; if (late()) yield 0; }
              const qq = L[yp], bq = qq * 6;
              if (B[bq + f0] >= end) break;                      // no overlap from here on
              if (hp === hue[qq]) continue;
              if (mark[pp] === marks && mark[qq] === marks) continue;
              if (Math.abs(B[bp + q] - B[bq + q]) > tol) continue;
              const a0 = Math.max(B[bp + u0], B[bq + u0]), a1 = Math.min(B[bp + u1], B[bq + u1]); if (!(a1 - a0 >= 0.002)) continue;
              const b0 = Math.max(B[bp + v0], B[bq + v0]), b1 = Math.min(B[bp + v1], B[bq + v1]); if (!(b1 - b0 >= 0.002)) continue;
              if (nW && faceHidden(pos[pp] < pos[qq] ? pp : qq, a, s, u, v, a0, a1, b0, b1)) continue;
              if (mark[pp] !== marks) { mark[pp] = marks; struck++; } if (mark[qq] !== marks) { mark[qq] = marks; struck++; }
              }
            }
            if (struck >= 2) {
              const H = L.filter(function (x) { return mark[x] === marks; }).sort().reverse();   // latest first
              const base = B[H[0] * 6 + q];
              for (let r = 1; r < H.length; r++) {
                if (late()) yield 0;
                const i = H[r];
                if (!clash(i, B[i * 6 + q])) continue;    // an earlier move already freed it
                const size = B[i * 6 + a * 2 + 1] - B[i * 6 + a * 2];
                let placed = false;
                // back first (the box gives up depth), then forward
                for (let k = 1; k <= 12 && !placed; k++) {
                  if (size - EPS * k < 0.006) break;
                  const p = base + dir * EPS * k;
                  if (!clash(i, p)) { move(i, p); placed = true; }
                }
                for (let k = 1; k <= 12 && !placed; k++) {
                  const p = base - dir * EPS * k;
                  if (!clash(i, p)) { move(i, p); placed = true; }
                }
              }
            } else { calms++; for (let x = c0; x < c1; x++) { const f = order[x] * 6 + q; calm[f] = calms; calmV[f] = seen[order[x]]; } }
          }
          c0 = c1;
          if ((work += 8) >= 64) { work = 0; if (late()) yield 0; }
        }
        // a deco face lying in a fixed face (a wall's, a slab's): out of it,
        // to the nearest free plane in EPS (20 mm) steps (never onto another face)
        if (nW) {
          const outDir = s === 1 ? 1 : -1;
          for (let i = 0; i < n; i++) {
            if ((work += 4) >= 64) { work = 0; if (late()) yield 0; }
            if (free[i * 6 + q] === seen[i]) continue;             // (it was in no wall, and has not moved)
            const p0 = B[i * 6 + q];
            if (!fixedAt(i, p0)) { free[i * 6 + q] = seen[i]; continue; }
            for (let k = 1; k <= 12; k++) {
              const p = p0 + outDir * EPS * k;
              if (!clash(i, p)) { move(i, p); break; }
            }
          }
        }
      }
    }
    if (moved === movedBefore) break;
    }
    if (sig) CBZ.bakePut(bakeKey, sig, { bounds: B, moved: new Uint32Array([moved]) });
    return resolved(recs, B, moved);
  };

  /* ---- NO TWO SURFACES IN ONE PLANE, FOR WHAT IS PUT TOGETHER OF PARTS ----------
     The same law for a kit's pieces, before they are merged: a desk's top and the
     sides that hold it, a sign on its board, a stripe in a rug, each a box or a
     round of its own, laid so that a face of one lies in a face of the other. The
     depth buffer cannot tell which is nearer, and they flicker through each other.

       FO.apart(parts, room)      parts: [positions, normals, first corner, end, look, ...] flat, five to a
                                  piece, all in one frame (null for the positions: [x0, x1, y0, y1, z0, z1] of
                                  a thing that stands there already and stays); look: whatever is === for two of the same paint
                                  ("paint\nname": of that paint, and a look of its own)
                                  room: true in a room (looked at from 25 m at most)

     Of two faces that share a plane (or stand nearer than the buffer can tell from
     where they are looked at) the thinner piece comes out in front of the thicker,
     and of two as thick the one with the smaller face: the board over its legs, the
     stripe over the field, the label over the crate. Two that were laid a hair apart
     keep the order they were laid in. The piece grows (or draws in) on that side by
     a few millimetres and stays whole. A piece may be turned about the upright axis
     by any angle; what is tilted, and what is flat nowhere, is left alone.
     A wall or a floor of several sheets, which have no thickness, stays one: where
     two meet edge to edge or lap along a seam they are not moved out of each other's
     plane (a step there is a crack one sees through), and what moves one moves all.

     HOW FAR: a 24 bit buffer that begins at `near` tells apart at z what is
     4 z^2 / (near 2^24) deep (tools/lib/depth-fights.mjs). A room at 0.1 needs
     1.5 mm, and a floor in it a tenth of that; seen through its window from the
     street, at 0.2, 3 mm from 50 m and 6 mm for something wide from 70 m. Out of
     doors there is a millimetre and a half to lose to core/batch.js, which rounds
     what it merges. */
  const GAP_FLOOR = 0.002, GAP_ROOM = 0.0035, GAP_PANEL = 0.006, GAP_STREET = 0.005, GAP_WIDE = 0.0075, SAME = 0.0003, LAP = 0.003;
  FO.apart = function (parts, room) { return drain(FO.apartSteps(parts, room, NEVER)); };
  // the same for lists of geometries, all of a list in one paint (or each in the colour of its corners)
  // fixed: boxes [x0, x1, y0, y1, z0, z1] of what stands there already, in the same frame
  FO.apartGeos = function (lists, room, looks, fixed) { return drain(FO.apartGeosSteps(lists, room, NEVER, looks, fixed)); };
  /* SHEETS LAID ON THE GROUND, of any outline (a round, a way with its bends, a patch): each goes a step over the ones it laps that were
     laid before it, or two of them lie in one plane. sheets: [{ P: positions, I: corner numbers or null (then every three are a
     triangle), a, b: from where to where in them }]. One that is not level is left as it is. */
  FO.lay = function (sheets, step) {
    step = step || 0.005; const S = []; let moved = 0;
    for (const q of sheets) {
      const P = q.P, T = [], V = new Set(); let y = null, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, level = true;
      for (let i = q.a; i < q.b && level; i++) { const v = q.I ? q.I[i] : i, X = P[v * 3], Y = P[v * 3 + 1], Z = P[v * 3 + 2]; if (y === null) y = Y; else if (Math.abs(Y - y) > 3e-4) level = false; T.push(X, Z); V.add(v); if (X < x0) x0 = X; if (X > x1) x1 = X; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; }
      if (level && T.length > 5) S.push({ P: P, T: T, V: V, y: y, to: y, x0: x0, x1: x1, z0: z0, z1: z1 });
    }
    // by how much two triangles lap at the least, looked at along their six edges
    const lap = function (A, i, B, j) {
      for (let k = 0; k < 6; k++) {
        const Q = k < 3 ? A : B, o = k < 3 ? i : j, n = k % 3, m = (n + 1) % 3; let ex = Q[o + m * 2 + 1] - Q[o + n * 2 + 1], ez = Q[o + n * 2] - Q[o + m * 2]; const l = Math.hypot(ex, ez); if (l < 1e-6) return false; ex /= l; ez /= l;
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let c = 0; c < 3; c++) { const a = A[i + c * 2] * ex + A[i + c * 2 + 1] * ez, b = B[j + c * 2] * ex + B[j + c * 2 + 1] * ez; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
        if (a1 - b0 < 0.003 || b1 - a0 < 0.003) return false;
      }
      return true;
    };
    const over = function (a, b) {
      const X0 = Math.max(a.x0, b.x0), X1 = Math.min(a.x1, b.x1), Z0 = Math.max(a.z0, b.z0), Z1 = Math.min(a.z1, b.z1), A = a.T, B = b.T, near = function (T, i) { return Math.min(T[i], T[i + 2], T[i + 4]) < X1 && Math.max(T[i], T[i + 2], T[i + 4]) > X0 && Math.min(T[i + 1], T[i + 3], T[i + 5]) < Z1 && Math.max(T[i + 1], T[i + 3], T[i + 5]) > Z0; };
      const J = []; for (let j = 0; j < B.length; j += 6) if (near(B, j)) J.push(j);
      for (let i = 0; i < A.length && J.length; i += 6) if (near(A, i)) for (const j of J) if (lap(A, i, B, j)) return true;
      return false;
    };
    for (let i = 1; i < S.length; i++) {
      const s = S[i], L = []; for (let j = 0; j < i; j++) { const q = S[j]; if (Math.abs(q.to - s.y) < 0.06 && Math.min(s.x1, q.x1) - Math.max(s.x0, q.x0) > 0.003 && Math.min(s.z1, q.z1) - Math.max(s.z0, q.z0) > 0.003) L.push(q); }
      L.sort(function (p, q) { return p.to - q.to; });
      // (one that was no higher than this one stays under it, however far it was lifted itself; one that was higher only keeps its distance)
      for (const q of L) if ((q.y <= s.y + 1e-4 ? q.to > s.to - step + 1e-5 : Math.abs(q.to - s.to) < step - 1e-5) && over(s, q)) s.to = q.to + step;
      if (s.to !== s.y) { moved++; s.V.forEach(function (v) { s.P[v * 3 + 1] += s.to - s.y; }); }
    }
    return moved;
  };
  /* what the pieces are as fixed boxes [x0, x1, y0, y1, z0, z1], for whoever builds against them next: the square ones (a slope has no
     face in a wall's plane). `lone`: so many of the list's own fixed boxes are this maker's too. */
  FO.standing = function (parts, lone) {
    const out = [];
    for (let i = 0; i < parts.length; i += 5) {
      const P = parts[i], v0 = parts[i + 2] * 3, v1 = parts[i + 3] * 3; if (!P) { if (i < lone) out.push(parts[i + 1]); continue; }
      const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let v = v0; v < v1; v++) { const a = v % 3 * 2; if (P[v] < b[a]) b[a] = P[v]; if (P[v] > b[a + 1]) b[a + 1] = P[v]; }
      let square = true; for (let v = v0; v < v1 && square; v++) { const a = v % 3 * 2; square = P[v] - b[a] < 6e-4 || b[a + 1] - P[v] < 6e-4; }
      if (square) out.push(b);
    }
    return out;
  };
  FO.apartGeosSteps = function* (lists, room, tired, looks, fixed) {
    const P = [];
    if (fixed && fixed.length) {                                       // (only what comes near one of the pieces)
      const at = new Map();                                            // (theirs by storey: a tower has twenty thousand boards)
      for (const L of lists) if (L) for (const g of L) {
        if (!g || !g.attributes) continue; g.computeBoundingBox(); const b = g.boundingBox; g.boundingBox = null;
        for (let y = Math.floor((b.min.y - 0.02) / 4); y <= Math.floor((b.max.y + 0.02) / 4); y++) { let q = at.get(y); if (!q) at.set(y, q = []); q.push(b.min.x - 0.02, b.max.x + 0.02, b.min.y - 0.02, b.max.y + 0.02, b.min.z - 0.02, b.max.z + 0.02); }
      }
      for (const f of fixed) {
        let hit = false;
        for (let y = Math.floor(f[2] / 4); y <= Math.floor(f[3] / 4) && !hit; y++) { const B = at.get(y); if (B) for (let i = 0; i < B.length; i += 6) if (f[0] < B[i + 1] && f[1] > B[i] && f[2] < B[i + 3] && f[3] > B[i + 2] && f[4] < B[i + 5] && f[5] > B[i + 4]) { hit = true; break; } }
        if (hit) P.push(null, f, 0, 0, -1);
      }
    }
    lists.forEach(function (L, i) {
      if (L) for (const g of L) {
        const a = g && g.attributes, p = a && a.position, n = a && a.normal, c = a && a.color, look = looks ? looks[i] : i;
        if (p && n && p.itemSize === 3 && n.itemSize === 3 && !p.isInterleavedBufferAttribute && !n.isInterleavedBufferAttribute && p.array instanceof Float32Array) P.push(p.array, n.array, 0, p.count, c ? i + "|" + c.getX(0) + "|" + c.getY(0) + "|" + c.getZ(0) : look);
      }
    });
    const moved = P.length > 5 ? yield* FO.apartSteps(P, room, tired) : 0;
    P.length = 0;                              // (a builder's closures keep this finished step, and with it every piece's corners)
    return moved;
  };
  /* THE SAME FOR MESHES THAT STAND ON THEIR OWN, one thing each, before they are merged: every drawn mesh under `root`, or those of a list
     (o.only). A side that lies in another's plane goes out or in by its few millimetres, the mesh's place and size with it; its geometry,
     which others share, is not touched, nor what is solid. What moves by itself (userData.dynamic) or carries others is left alone, and so
     is one of more than MOSTV corners: that is a thing already merged, and its maker holds its parts apart.
     o: { room, tired, fixed (boxes that stand there, in root's frame), only, skip(mesh) } */
  const MOSTV = 400; let _mw, _mi, _me, _mt, _vt;
  // from where to where these corners go along a direction (FT: read at once)
  const FT = [0, 0], along = function (P, v0, v1, x, y, z) { let a = 1e9, b = -1e9; for (let v = v0; v < v1; v += 3) { const q = P[v] * x + P[v + 1] * y + P[v + 2] * z; if (q < a) a = q; if (q > b) b = q; } FT[0] = a; FT[1] = b; };
  FO.apartMeshes = function (root, o) { return drain(FO.apartMeshesSteps(root, o)); };
  FO.apartMeshesSteps = function* (root, o) {
    const THREE = window.THREE; if (!_mw) { _mw = new THREE.Matrix4(); _mi = new THREE.Matrix4(); _me = new THREE.Matrix4(); _mt = new THREE.Matrix4(); _vt = new THREE.Vector3(); }
    /* (own: the mesh, which of its instances, its block, first corner, corners; say: twenty-four numbers each, its three directions, its
       stretch along them, its bounds, from where to where it went along each direction before. block: the corners and their normals of many
       pieces after one another; the normals are given back once they are read, the corners at the end) */
    const blocks = []; let block = null, used = 0;
    o = o || {}; const parts = [], own = [], say = new CBZ.Row(Float64Array), D = new Array(9).fill(0), s = [0, 0, 0], B = [0, 0, 0, 0, 0, 0], q = [0, 0, 0], tired = o.tired || NEVER, fixed = o.fixed || [];
    for (const f of fixed) parts.push(null, f, 0, 0, -1);
    parts.read = function () { for (const b of blocks) CBZ.giveBack(b.N); };
    root.updateWorldMatrix(true, false); _mi.copy(root.matrixWorld).invert();
    const world = CBZ.worldOf || function (m) { return m.matrixWorld; };
    const take = function (m, i) {
      const g = m.geometry, p = g && g.attributes && g.attributes.position, n = g && g.attributes && g.attributes.normal, mat = m.material;
      if (!p || !n || p.count > MOSTV || !mat || Array.isArray(mat) || mat.visible === false || mat.transparent && mat.opacity < 0.04) return;
      const M = _mt.multiplyMatrices(_mi, world(m, _mw)); if (i >= 0) { m.getMatrixAt(i, _me); M.multiply(_me); }
      const e = M.elements, c = p.count; for (let k = 0; k < 3; k++) s[k] = Math.hypot(e[k * 4], e[k * 4 + 1], e[k * 4 + 2]);
      if (!(s[0] > 1e-6 && s[1] > 1e-6 && s[2] > 1e-6)) return;
      // (its own three directions; one that is skewed has none)
      for (let k = 0; k < 9; k++) D[k] = e[(k / 3 | 0) * 4 + k % 3] / s[k / 3 | 0];
      for (let k = 0; k < 9; k += 3) { const b = (k + 3) % 9; if (Math.abs(D[k] * D[b] + D[k + 1] * D[b + 1] + D[k + 2] * D[b + 2]) > 1e-4) return; }
      if (!block || (used + c) * 3 > block.P.length) { const n = Math.max(c * 3, Math.min(48000, block ? block.P.length * 2 : 3000)); blocks.push(block = { P: new Float32Array(n), N: new Float32Array(n) }); used = 0; }
      const P = block.P, N = block.N, v0 = used, v1 = used += c; B[0] = B[2] = B[4] = 1e9; B[1] = B[3] = B[5] = -1e9;
      for (let v = 0; v < c; v++) {
        q[0] = p.getX(v); q[1] = p.getY(v); q[2] = p.getZ(v); const x = n.getX(v) / s[0], y = n.getY(v) / s[1], z = n.getZ(v) / s[2], t = (v0 + v) * 3;
        for (let k = 0; k < 3; k++) {
          P[t + k] = e[k] * q[0] + e[4 + k] * q[1] + e[8 + k] * q[2] + e[12 + k]; N[t + k] = D[k] * x + D[3 + k] * y + D[6 + k] * z;
          if (q[k] < B[k * 2]) B[k * 2] = q[k]; if (q[k] > B[k * 2 + 1]) B[k * 2 + 1] = q[k];
        }
        const l = Math.hypot(N[t], N[t + 1], N[t + 2]) || 1; N[t] /= l; N[t + 1] /= l; N[t + 2] /= l;
      }
      let look = mat.uuid; if (mat.vertexColors && g.attributes.color) { const h = g.attributes.color; look += "|" + h.getX(0) + "|" + h.getY(0) + "|" + h.getZ(0); } if (i >= 0 && m.instanceColor) { const h = m.instanceColor.array; look += "|" + h[i * 3] + "|" + h[i * 3 + 1] + "|" + h[i * 3 + 2]; }
      own.push(m, i, block, v0, c); say.push(D[0], D[1], D[2], D[3], D[4], D[5]); say.push(D[6], D[7], D[8], s[0], s[1], s[2]); say.push(B[0], B[1], B[2], B[3], B[4], B[5]);
      for (let k = 0; k < 9; k += 3) { along(P, v0 * 3, v1 * 3, D[k], D[k + 1], D[k + 2]); say.push(FT[0], FT[1]); } parts.push(P, N, v0, v1, look);
    };
    const done = function (moved) { parts.length = own.length = 0; say.over(); for (const b of blocks) CBZ.giveBack(b.P, b.N); blocks.length = 0; block = null; return moved; };
    // (a mesh just made stands at the origin until somebody asks where it is: so ask, and its parents before it)
    const asked = new Set([root]), place = function (m) {
      const up = m.parent; if (up && !asked.has(up)) { asked.add(up); place(up); }
      if (m !== root && (m.isPiece !== true || m._f)) m.updateWorldMatrix(false, false);
    };
    const each = function (m) {
      if (!m || !m.isMesh || m.isSkinnedMesh || m.visible === false || m.isPiece !== true && (m.children.length || m.userData.dynamic) || o.skip && o.skip(m)) return;
      place(m); if (m.isInstancedMesh) { for (let i = 0; i < m.count; i++) take(m, i); } else take(m, -1);
    };
    if (o.only) for (const m of o.only) { each(m); if (tired()) { yield; tired(true); } }
    else { const walk = [root]; while (walk.length) { const q = walk.pop(); if (q.visible === false || q !== root && q.userData && q.userData.dynamic && !q.isMesh) continue; each(q); const L = q.children; for (let i = L.length - 1; i >= 0; i--) walk.push(L[i]); if (tired()) { yield; tired(true); } } }
    if (own.length < 1 || parts.length < 10) return done(0);
    const moved = yield* FO.apartSteps(parts, !!o.room, tired); if (!moved) return done(0);
    const seen = new Set(), T = [0, 0, 0], K = [1, 1, 1], Y = say.all();
    for (let j = 0, S = 0; j < own.length; j += 5, S += 24) {
      // how far each of its six sides went, along its own directions
      const m = own[j], i = own[j + 1], P = own[j + 2].P, v0 = own[j + 3] * 3, v1 = v0 + own[j + 4] * 3; let any = false; T[0] = T[1] = T[2] = 0; K[0] = K[1] = K[2] = 1;
      for (let k = 0; k < 3; k++) {
        along(P, v0, v1, Y[S + k * 3], Y[S + k * 3 + 1], Y[S + k * 3 + 2]); const a0 = Y[S + 18 + k * 2], a1 = Y[S + 19 + k * 2], b0 = FT[0], b1 = FT[1];
        if (Math.abs(a0 - b0) < 1e-5 && Math.abs(a1 - b1) < 1e-5) continue; any = true;
        if (a1 - a0 > 1e-5 && b1 - b0 > 1e-5) K[k] = (b1 - b0) / (a1 - a0);
        T[k] = (b0 - a0) / Y[S + 9 + k] + Y[S + 12 + k * 2] * (1 - K[k]);                       // (in its geometry's own measure)
      }
      if (!any) continue;
      if (i >= 0) { m.getMatrixAt(i, _me); _me.multiply(_mw.makeScale(K[0], K[1], K[2]).setPosition(T[0], T[1], T[2])); m.setMatrixAt(i, _me); m.instanceMatrix.needsUpdate = true; seen.add(m); continue; }
      _vt.set(T[0] * m.scale.x, T[1] * m.scale.y, T[2] * m.scale.z).applyQuaternion(m.quaternion); m.position.add(_vt); m.scale.set(m.scale.x * K[0], m.scale.y * K[1], m.scale.z * K[2]);
      m.updateMatrix(); if (m.parent) m.matrixWorld.multiplyMatrices(world(m.parent, _mw), m.matrix); else m.matrixWorld.copy(m.matrix);
    }
    seen.forEach(function (m) { m.boundingSphere = m.boundingBox = null; });
    return done(moved);
  };
  // These temporary planes used to allocate 720 bytes per piece for every
  // house built. Lease the work arrays exclusively across yields. Retain at
  // most one normal-sized set, never the high-water mark of a whole city, and
  // weakly: it goes when no house has been built for a while.
  let planeScratch = null;
  function planes(n) {
    const cached = planeScratch && planeScratch.deref();
    if (cached && cached.cap >= n) {
      planeScratch = null;
      cached.faces.fill(0, 0, n * 84);
      return cached;
    }
    const cap = n > 2048 ? n : Math.max(32, 2 ** Math.ceil(Math.log2(n)));
    return { cap, faces: new Float64Array(cap * 84), keys: new Float64Array(cap * 6) };
  }
  /* What one plane's sides are to one another (settle, below): rows of numbers, used again by the next plane. Each plane had maps, lists
     and a dozen little functions of its own, thirty thousand planes while the city is built: 400 MB for the collector. */
  let plane = null;
  const rows = function (n) { const o = { cap: n }; for (const k of ["f", "open", "wall", "unit", "mem", "keys", "first", "nAt", "mAt", "mark", "uM", "uC", "order", "was"]) o[k] = new Int32Array(n + 1); for (const k of ["hair", "own", "area", "loose", "thick", "d", "sum", "wasD"]) o[k] = new Float64Array(n + 1); o.set = new Uint8Array(n + 1); o.fixed = new Uint8Array(n + 1); return o; };
  const room2 = function (a, n) { if (a.length >= n) return a; const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };
  let nP, mP, nL, mL, cF, cG, cV, cO, cW, cR, cD;      // (pairs that lap, pairs that touch; each one's list of them; whom a unit laps)
  const slim = function () { if (plane && plane.cap > 4096) plane = null; if (!nP || Math.max(nP.length, mP.length) > 16384) { nP = new Int32Array(512); mP = new Int32Array(512); nL = mL = cF = cG = cV = cO = cW = cR = cD = null; } };
  slim();
  // pairs of n things into lists: at[i] to at[i + 1] in L are i's, in the order they came
  const lists = function (P, np, at, n, L) {
    L = !L || L.length < np ? new Int32Array(Math.max(np, 512)) : L; at.fill(0, 0, n + 1); for (let j = 0; j < np; j++) at[P[j]]++;
    let t = 0; for (let i = 0; i < n; i++) { t += at[i]; at[i] = t; } at[n] = t;
    for (let j = np - 2; j >= 0; j -= 2) { L[--at[P[j + 1]]] = P[j]; L[--at[P[j]]] = P[j + 1]; }
    return L;
  };
  FO.apartSteps = function* (parts, room, tired) {
    tired = tired || NEVER;
    const N = parts.length / 5, TURN = [], looks = new Map(), paints = new Map(), PAINT = new Int32Array(N).fill(-1), MOST = room ? GAP_PANEL : GAP_WIDE, REACH = MOST * 2, FAR = MOST * 2.1;
    // every flat side of every piece: part, side (axis * 2 + 1 for its far end), turn, place, the rectangle, how thick the piece is behind it
    const lease = planes(N); let F = lease.faces;
    let M = 0, W = 0; const UP = [1, 0], zero = [], b = new Float64Array(6), r = new Float64Array(24), SLOTS = 1048576;
    /* A level face of a piece that is turned lies in one plane with those of pieces turned another way: they are filed together,
       by their boxes square to the world, their own rectangles (in the frame they are turned to) kept behind. */
    const square = function (A) {
      const T = TURN[F[A + 2] - 1], c = T[0], s = T[1]; for (let k = 0; k < 4; k++) F[A + 10 + k] = F[A + 4 + k];
      F[A + 4] = Math.min(F[A + 10] * c, F[A + 11] * c) - Math.max(F[A + 12] * s, F[A + 13] * s); F[A + 5] = Math.max(F[A + 10] * c, F[A + 11] * c) - Math.min(F[A + 12] * s, F[A + 13] * s);
      F[A + 6] = Math.min(F[A + 10] * s, F[A + 11] * s) + Math.min(F[A + 12] * c, F[A + 13] * c); F[A + 7] = Math.max(F[A + 10] * s, F[A + 11] * s) + Math.max(F[A + 12] * c, F[A + 13] * c);
    };
    // how wide the lap of two rectangles is (nothing or less: they do not lap)
    const wide = function (A, B) {
      const ta = F[A + 2], tb = F[B + 2]; if ((!ta && !tb) || F[A + 1] >> 1 !== 1) return Math.min(Math.min(F[A + 5], F[B + 5]) - Math.max(F[A + 4], F[B + 4]), Math.min(F[A + 7], F[B + 7]) - Math.max(F[A + 6], F[B + 6]));
      if (ta === tb) return Math.min(Math.min(F[A + 11], F[B + 11]) - Math.max(F[A + 10], F[B + 10]), Math.min(F[A + 13], F[B + 13]) - Math.max(F[A + 12], F[B + 12]));
      let least = 1e9;
      for (let k = 0; k < 2; k++) {
        const P = k ? B : A, Q = k ? A : B, T = F[P + 2] ? TURN[F[P + 2] - 1] : UP, V = F[Q + 2] ? TURN[F[Q + 2] - 1] : UP, p = F[P + 2] ? P + 10 : P + 4, q = F[Q + 2] ? Q + 10 : Q + 4;
        const c = V[0] * T[0] + V[1] * T[1], s = V[0] * T[1] - V[1] * T[0];      // (Q's frame seen from P's)
        const m = (F[q] + F[q + 1]) / 2, n = (F[q + 2] + F[q + 3]) / 2, h = (F[q + 1] - F[q]) / 2, w = (F[q + 3] - F[q + 2]) / 2, x = m * c + n * s, z = n * c - m * s, rx = Math.abs(h * c) + Math.abs(w * s), rz = Math.abs(w * c) + Math.abs(h * s);
        least = Math.min(least, Math.min(F[p + 1], x + rx) - Math.max(F[p], x - rx), Math.min(F[p + 3], z + rz) - Math.max(F[p + 2], z - rz));
      }
      return least;
    };
    for (let i = 0; i < N; i++) {
      if (!(i & 63) && tired()) { yield 0; tired(true); }
      const p = parts[i * 5], n = parts[i * 5 + 1], v0 = parts[i * 5 + 2], v1 = parts[i * 5 + 3];
      if (!p) {                                                                                          // (what stands there already, its bounds in place of its normals: it does not move)
        let q = looks.get(parts[i * 5 + 4]); if (q === undefined) looks.set(parts[i * 5 + 4], q = looks.size);
        for (let c = 0; c < 6; c++) b[c] = n[c];
        for (let e = 0; e < 6; e++) {
          const a = e >> 1, u = a === 0 ? 2 : 0, o = a === 2 ? 2 : 4, at = e & 1 ? b[e] : -b[e], f = M * 14; if (M === SLOTS || !(b[u + 1] - b[u] > LAP && b[o + 1] - b[o] > LAP)) continue;
          F[f] = i; F[f + 1] = e; F[f + 2] = 0; F[f + 3] = at; F[f + 4] = b[u]; F[f + 5] = b[u + 1]; F[f + 6] = b[o]; F[f + 7] = b[o + 1]; F[f + 8] = -1; F[f + 9] = q;
          const mid = zero[e] === undefined ? (zero[e] = at) : zero[e]; if (Math.abs(at - mid) <= 1000) lease.keys[W++] = e * 2097152 + Math.round((at - mid + 1024) * 1000) + M / SLOTS; M++;
        }
        continue;
      }
      if (v1 - v0 < 3) continue;
      const k = n instanceof Int8Array ? 1 / 127 : n instanceof Int16Array ? 1 / 32767 : 1, st = n.length > p.length * 1.2 ? 4 : 3;      // (st: a normal of three numbers or of four)
      // which way it is turned: from the first side that stands upright
      let c = 1, s = 0, turn = 0;
      for (let v = v0; v < v1; v++) {
        const ny = n[v * st + 1] * k; if (ny > 0.01 || ny < -0.01) continue;
        let x = n[v * st] * k, z = n[v * st + 2] * k; if (Math.abs(x) > 0.99999 || Math.abs(z) > 0.99999) break;
        const l = Math.hypot(x, z); if (l < 0.99) continue; x /= l; z /= l;
        while (!(x > 0 && z >= 0)) { const t = x; x = -z; z = t; }                                       // (a quarter turn is no turn)
        for (turn = 0; turn < TURN.length; turn++) if (Math.abs(TURN[turn][0] - x) + Math.abs(TURN[turn][1] - z) < 2e-5) break;
        if (turn === TURN.length) TURN.push([x, z]); c = TURN[turn][0]; s = TURN[turn][1]; turn++; break;
      }
      b[0] = b[2] = b[4] = 1e9; b[1] = b[3] = b[5] = -1e9;
      for (let v = v0 * 3; v < v1 * 3; v += 3) { const x = p[v] * c + p[v + 2] * s, y = p[v + 1], z = p[v + 2] * c - p[v] * s; if (x < b[0]) b[0] = x; if (x > b[1]) b[1] = x; if (y < b[2]) b[2] = y; if (y > b[3]) b[3] = y; if (z < b[4]) b[4] = z; if (z > b[5]) b[5] = z; }
      for (let q = 0; q < 24; q += 4) { r[q] = r[q + 2] = 1e9; r[q + 1] = r[q + 3] = -1e9; }
      const e = 1e-5 + 2e-7 * Math.max(-b[0], b[1], -b[4], b[5]);
      for (let v = v0 * 3, m = v0 * st; v < v1 * 3; v += 3, m += st) {
        const nx = (n[m] * c + n[m + 2] * s) * k, ny = n[m + 1] * k, nz = (n[m + 2] * c - n[m] * s) * k, a = ny > 0.999 || ny < -0.999 ? 1 : nx > 0.999 || nx < -0.999 ? 0 : nz > 0.999 || nz < -0.999 ? 2 : -1; if (a < 0) continue;
        const x = p[v] * c + p[v + 2] * s, y = p[v + 1], z = p[v + 2] * c - p[v] * s, far = (a === 0 ? nx : a === 1 ? ny : nz) > 0 ? 1 : 0, w = a === 0 ? x : a === 1 ? y : z;
        if (Math.abs(w - b[a * 2 + far]) > e) continue;
        const q = (a * 2 + far) * 4, u = a === 0 ? y : x, o = a === 2 ? y : z; if (u < r[q]) r[q] = u; if (u > r[q + 1]) r[q + 1] = u; if (o < r[q + 2]) r[q + 2] = o; if (o > r[q + 3]) r[q + 3] = o;
      }
      let look = parts[i * 5 + 4]; { const s = typeof look === "string" ? look.indexOf("\n") : -1; if (s > 0) { const k = look.slice(0, s); let q = paints.get(k); if (q === undefined) paints.set(k, q = paints.size); PAINT[i] = q; } }
      { let q = looks.get(look); if (q === undefined) looks.set(look, q = looks.size); look = q; }
      for (let q = 0; q < 6; q++) {
        const du = r[q * 4 + 1] - r[q * 4], dv = r[q * 4 + 3] - r[q * 4 + 2]; if (!(du > LAP && dv > LAP)) continue;
        const a = q >> 1, at = q & 1 ? b[q] : -b[q];                                                     // (at: how far out it stands)
        if (M === SLOTS || turn > 600) continue;                                                         // (a million sides, six hundred ways to stand: no kit has them)
        const o = M * 14; F[o] = i; F[o + 1] = q; F[o + 2] = turn; F[o + 3] = at; F[o + 4] = r[q * 4]; F[o + 5] = r[q * 4 + 1]; F[o + 6] = r[q * 4 + 2]; F[o + 7] = r[q * 4 + 3]; F[o + 8] = b[a * 2 + 1] - b[a * 2]; F[o + 9] = look; if (a === 1 && turn) square(o);
        const kind = (a === 1 ? 0 : turn * 6) + q, mid = zero[kind] === undefined ? (zero[kind] = at) : zero[kind]; if (Math.abs(at - mid) > 1000) { M++; continue; }      // (a kilometre from the first of them)
        lease.keys[W++] = kind * 2097152 + Math.round((at - mid + 1024) * 1000) + M / SLOTS; M++;
      }
    }
    if (parts.read) parts.read();                                        // (nobody asks for a normal from here on)
    const run = [], went = []; let moved = 0, before = -1, side = -1, K = lease.keys.subarray(0, W).sort(), fresh = null;
    /* two sheets that meet edge to edge in one plane, or lap by a finger and by little of either: one wall made of two (1). If they lap in one
       plane and are of two paints, one of them is cut back to where the other begins (2: trim), and where neither can be, the smaller stands a
       hair before the other (HAIR: so narrow a strip is seen from 6 m at most; out of doors it has to outlast core/batch.js, which rounds to
       2 mm). FINE: a lap no wider than a pixel */
    const SEAM = 0.012, TOUCH = 0.001, HAIR = room ? 0.0005 : 0.0022, FLUSH = room ? 0.0012 : 0.003, FINE = 0.0025, seam = function (A, B) {
      const away = Math.abs(F[A + 3] - F[B + 3]); if (F[A + 8] < 0 || F[A + 8] > 1e-4 || F[B + 8] < 0 || F[B + 8] > 1e-4 || F[A + 2] !== F[B + 2] || away > FLUSH) return 0;
      const k = F[A + 2] && F[A + 1] >> 1 === 1 ? 10 : 4, u = Math.min(F[A + k + 1], F[B + k + 1]) - Math.max(F[A + k], F[B + k]), v = Math.min(F[A + k + 3], F[B + k + 3]) - Math.max(F[A + k + 2], F[B + k + 2]);
      const o = u < v ? k : k + 2, lap = Math.min(u, v); if (lap <= -TOUCH || lap >= SEAM || Math.max(u, v) <= LAP || lap > TOUCH && lap > 0.3 * Math.min(F[A + o + 1] - F[A + o], F[B + o + 1] - F[B + o])) return 0;
      return lap <= FINE || Math.max(u, v) < 0.05 || F[A + 9] === F[B + 9] || PAINT[F[A]] >= 0 && PAINT[F[A]] === PAINT[F[B]] || away > HAIR * 0.8 ? 1 : 2;
    };
    // f's edge back to where g begins, if nothing else it meets along that edge is laid bare
    const AXES = [[1, 2], [0, 2], [0, 1]], trim = function (L, i0, j0) {
      const f = L[i0], g = L[j0], A = f * 14, B = g * 14; if (F[A + 2]) return false;
      const o = Math.min(F[A + 5], F[B + 5]) - Math.max(F[A + 4], F[B + 4]) < Math.min(F[A + 7], F[B + 7]) - Math.max(F[A + 6], F[B + 6]) ? 4 : 6, p = 10 - o, up = F[A + o + 1] < F[B + o + 1] ? 1 : 0, was = F[A + o + up], to = up ? F[B + o] + TOUCH : F[B + o + 1] - TOUCH;
      let along = 0; if (up !== (F[A + o] < F[B + o] ? 1 : 0)) return false;
      for (let j = S.mAt[i0]; j < S.mAt[i0 + 1]; j++) {
        const C = L[mL[j]] * 14, reach = Math.min(F[A + p + 1], F[C + p + 1]) - Math.max(F[A + p], F[C + p]); if (reach < SEAM || F[C + o + 1] < was - TOUCH || F[C + o] > was + TOUCH) continue;
        if (up ? F[C + o] > to - TOUCH / 4 || F[C + o + 1] < was + TOUCH : F[C + o + 1] < to + TOUCH / 4 || F[C + o] > was - TOUCH) return false; along += reach;
      }
      if (along < F[A + p + 1] - F[A + p] - 2 * SEAM) return false;
      const i = F[A], q = F[A + 1], x = AXES[q >> 1][o === 4 ? 0 : 1], P = parts[i * 5], e = 2e-5 + 2e-7 * Math.abs(was); let n = 0;
      for (let v = parts[i * 5 + 2] * 3 + x; v < parts[i * 5 + 3] * 3; v += 3) if (Math.abs(P[v] - was) < e) { P[v] = to; n++; }
      for (let h = Math.max(0, f - 5); h < M && h < f + 6; h++) if (F[h * 14] === i && F[h * 14 + 1] >> 1 === q >> 1) F[h * 14 + o + up] = to;      // (its back too)
      if (n) moved++; return n > 0;
    };
    const area = function (f) { f *= 14; if (F[f + 1] === 3 && F[f + 2] || F[f + 1] === 2 && F[f + 2]) f += 6; return (F[f + 5] - F[f + 4]) * (F[f + 7] - F[f + 6]); };
    const gapOf = function (f, g) { const w = wide(f * 14, g * 14); return room ? (F[f * 14 + 1] === 3 ? GAP_FLOOR : w < 0.25 ? GAP_ROOM : GAP_PANEL) : w < 0.25 ? GAP_STREET : GAP_WIDE; };
    let S = null;      // (this plane's rows; in them a side is its place in the row of sides, S.f says which it is)
    const first = function (i) { while (S.wall[i] >= 0) i = S.wall[i]; return i; };        // (the sheets of one plane that touch: they take their hair together)
    const at = function (i) { return F[S.f[i] * 14 + 3] + S.hair[first(i)] + S.own[i]; };
    const byEdge = function (x, y) { return F[x * 14 + 4] - F[y * 14 + 4]; }, byWeight = function (x, y) { return S.thick[y] - S.thick[x] || S.area[y] - S.area[x] || S.f[S.mem[S.uM[x]]] - S.f[S.mem[S.uM[y]]]; };
    const sorted = function (L, n, by) { if (n > 40) { L.subarray(0, n).sort(by); return; } for (let i = 1; i < n; i++) { const x = L[i]; let j = i - 1; while (j >= 0 && by(L[j], x) > 0) { L[j + 1] = L[j]; j--; } L[j + 1] = x; } };
    /* what lies before it goes further out to make room, and what lies before that: all of them or, if one may not, none.
       S.was: those that were moved, nw of them, S.wasD: from where (S.mark says which) */
    let nw = 0;
    const raise = function (u, d) {
      if (S.d[u] >= d - 1e-6) return true; if (S.fixed[u] || d > FAR) return false;
      if (!S.mark[u]) { S.mark[u] = 1; S.was[nw++] = u; S.wasD[u] = S.d[u]; } const o = S.wasD[u]; S.d[u] = d;
      for (let c = S.uC[u]; c < S.uC[u + 1]; c++) { const v = cV[c]; if (!S.set[v] || (S.mark[v] ? S.wasD[v] : S.d[v]) - o <= cR[c]) continue; if (!raise(v, at(cF[c]) + d + cW[c] - at(cG[c]))) return false; }
      return true;
    };
    const settle = function () {
      const n = run.length; if (n < 2) return; if (fresh) { let any = false; for (let j = 0; j < n && !any; j++) any = !!fresh[run[j]]; if (!any) return; }
      const l0 = F[run[0] * 14 + 9]; { let one = true; for (let j = 1; j < n && one; j++) one = F[run[j] * 14 + 9] === l0; if (one) return; }
      // who laps whom: by the first bound
      if (!plane || plane.cap < n) plane = rows(Math.max(256, n * 2)); S = plane;
      const L = S.f, open = S.open; for (let i = 0; i < n; i++) L[i] = run[i]; sorted(L, n, byEdge);
      S.wall.fill(-1, 0, n); let np = 0, mp = 0, live = 0, two = null;
      for (let i = 0; i < n; i++) {
        const A = L[i] * 14; let m = 0;
        for (let j = 0; j < live; j++) {
          const h = open[j], B = L[h] * 14; if (F[B + 5] <= F[A + 4] - TOUCH) continue; open[m++] = h;
          if (F[B + 6] - F[A + 7] > TOUCH * 1.5 || F[A + 6] - F[B + 7] > TOUCH * 1.5) continue;      // (clear of each other the other way: most of a hall's floor is)
          const one = seam(A, B); if (one) { if (one > 1) (two || (two = [])).push([i, h]); else if (first(i) !== first(h)) S.wall[first(i)] = first(h); if (mp + 2 > mP.length) mP = room2(mP, mp + 2); mP[mp++] = i; mP[mp++] = h; continue; }
          if (F[B + 9] === F[A + 9] || Math.min(F[A + 5], F[B + 5]) - Math.max(F[A + 4], F[B + 4]) <= LAP || Math.min(F[A + 7], F[B + 7]) - Math.max(F[A + 6], F[B + 6]) <= LAP || Math.abs(F[A + 3] - F[B + 3]) >= REACH || wide(A, B) <= LAP) continue;
          if (np + 2 > nP.length) nP = room2(nP, np + 2); nP[np++] = i; nP[np++] = h;
        }
        live = m; open[live++] = i;
      }
      if (!np && !two) return;
      const M = S.mem, U = S.unit, nAt = S.nAt, mAt = S.mAt; S.hair.fill(0, 0, n); S.own.fill(0, 0, n); U.fill(-1, 0, n); S.mark.fill(0, 0, n);
      nL = lists(nP, np, nAt, n, nL); mL = lists(mP, mp, mAt, n, mL);
      // (those that lap somebody, as they were found)
      let nk = 0; const keys = S.keys; for (let j = 0; j < np; j++) if (!S.mark[nP[j]]) { S.mark[nP[j]] = 1; keys[nk++] = nP[j]; } S.mark.fill(0, 0, n);
      if (two) {
        for (const q of two) if (area(L[q[0]]) > area(L[q[1]])) q.reverse();
        two.sort(function (x, y) { return area(L[y[0]]) - area(L[x[0]]); });
        { let n = 0; for (const q of two) if (!trim(L, q[0], q[1]) && !trim(L, q[1], q[0])) two[n++] = q; else if (first(q[0]) !== first(q[1])) S.wall[first(q[0])] = first(q[1]); two.length = n; }
        for (let n = 0; n < 3; n++) for (const q of two) {                 // (one more raised may come level with its neighbour)
          const f = first(q[0]), g = first(q[1]), h = S.hair[f]; if (f === g) S.own[q[0]] = HAIR; else if (Math.abs(h - S.hair[g]) < HAIR / 2 && h < HAIR * 2.5) S.hair[f] = h + HAIR;
        }
      }
      /* what moves together, a unit: a side by itself, or all the sheets that make up one wall. Its sides: S.uM into S.mem; d: how far it
         goes; whom it laps: S.uC into cF (a side of its own), cG (the other's), cW (the gap they need), cV (the other) and cR (how far before
         the other it was laid; a wall of several sheets, a hair apart among themselves: on the whole); loose: how far its sheets are laid apart */
      let nu = 0, nm = 0, nc = 0;
      for (let j = 0, all = nk + (two ? two.length : 0); j < all; j++) {
        const f = j < nk ? keys[j] : two[j - nk][0]; if (U[f] >= 0) continue; S.uM[nu] = nm; U[f] = nu; M[nm++] = f;
        for (let k = S.uM[nu]; k < nm; k++) for (let c = mAt[M[k]]; c < mAt[M[k] + 1]; c++) { const g = mL[c]; if (U[g] < 0) { U[g] = nu; M[nm++] = g; } }
        nu++;
      }
      S.uM[nu] = nm; if (!cF || cF.length < np) { cF = new Int32Array(Math.max(np, 512)); cG = new Int32Array(cF.length); cV = new Int32Array(cF.length); cO = new Int32Array(cF.length); cW = new Float64Array(cF.length); cR = new Float64Array(cF.length); cD = new Float64Array(cF.length); }
      for (let u = 0; u < nu; u++) {
        let a = 0, lo = Infinity, hi = -Infinity; S.uC[u] = nc; S.d[u] = 0; S.set[u] = S.fixed[u] = 0;
        for (let k = S.uM[u]; k < S.uM[u + 1]; k++) { const f = M[k], w = at(f); a += area(L[f]); lo = Math.min(lo, w); hi = Math.max(hi, w); if (F[L[f] * 14 + 8] < 0) S.fixed[u] = 1; for (let c = nAt[f]; c < nAt[f + 1]; c++) { const g = nL[c], v = U[g]; if (v !== u) { cF[nc] = f; cG[nc] = g; cW[nc] = gapOf(L[f], L[g]); cV[nc++] = v; } } }
        // (a sheet with no thickness that is far larger than whatever laps it is the wall, not a label on one)
        const t = F[L[M[S.uM[u]]] * 14 + 8]; S.area[u] = a; S.loose[u] = hi - lo;
        let sheet = t < 1e-4; for (let c = S.uC[u]; c < nc && sheet; c++) sheet = area(L[cG[c]]) * 3 < area(L[cF[c]]);
        S.thick[u] = S.fixed[u] ? 99 : sheet ? 50 : Math.round(Math.log2(Math.max(0.002, t)) * 0.7);
      }
      S.uC[nu] = nc;
      for (let u = 0, N = S.first, sum = S.sum; u < nu; u++) {
        const c0 = S.uC[u], c1 = S.uC[u + 1]; for (let c = c0; c < c1; c++) { N[cV[c]] = 0; sum[cV[c]] = 0; }
        for (let c = c0; c < c1; c++) { N[cV[c]]++; sum[cV[c]] += at(cF[c]) - at(cG[c]); } for (let c = c0; c < c1; c++) cR[c] = sum[cV[c]] / N[cV[c]];
      }
      const order = S.order; for (let u = 0; u < nu; u++) order[u] = u; sorted(order, nu, byWeight);
      for (let w = 0; w < nu; w++) {
        const u = order[w]; let d = 0, top = Infinity, nr = 0;
        for (let c = S.uC[u]; c < S.uC[u + 1]; c++) {
          const v = cV[c]; if (!S.set[v]) continue; const r = at(cG[c]) + S.d[v] - at(cF[c]); cD[nr] = r; cO[nr++] = c;      // (how far off it finds each of them)
          if (cR[c] < -SAME - 4e-7 * Math.abs(at(cF[c])) - S.loose[u] - S.loose[v]) top = Math.min(top, r - cW[c]); else d = Math.max(d, r + cW[c]);      // (laid behind it: it stays behind)
        }
        if (S.fixed[u]) d = 0;
        else if (d > top + 1e-6) {                                        // (no room before that one)
          let ok = d <= FAR; nw = 0;
          for (let j = 0; j < nr && ok; j++) { const c = cO[j], v = cV[c]; if (cR[c] < -SAME - 4e-7 * Math.abs(at(cF[c])) - S.loose[u] - S.loose[v]) ok = raise(v, at(cF[c]) + d + cW[c] - at(cG[c])); }
          for (let j = 0; j < nw; j++) { const v = S.was[j]; S.mark[v] = 0; if (!ok) S.d[v] = S.wasD[v]; }
          if (!ok) {
            d = top; for (let i = 1; i < nr; i++) { const r = cD[i], c = cO[i]; let j = i - 1; while (j >= 0 && r > cD[j]) { cD[j + 1] = cD[j]; cO[j + 1] = cO[j]; j--; } cD[j + 1] = r; cO[j + 1] = c; }
            for (let j = 0; j < nr; j++) if (Math.abs(d - cD[j]) < cW[cO[j]] - 1e-6) d = cD[j] - cW[cO[j]];      // (then behind the rest)
          }
        }
        if (Math.abs(d) > FAR || (d < 0 && -d > F[L[M[S.uM[u]]] * 14 + 8] * 0.6)) d = 0;
        S.d[u] = d; S.set[u] = 1;
      }
      for (let w = 0; w < nu; w++) for (let u = order[w], k = S.uM[u]; k < S.uM[u + 1]; k++) {
        const f = L[M[k]], A = f * 14, p0 = F[A + 3], p = at(M[k]) + S.d[u]; if (p === p0) continue;
        // the corners on that side go with it
        const i = F[A] * 5, q = F[A + 1], a = q >> 1, P = parts[i], v1 = parts[i + 3] * 3, T = F[A + 2] ? TURN[F[A + 2] - 1] : null, c = T ? T[0] : 1, s = T ? T[1] : 0, d = q & 1 ? p - p0 : p0 - p, w0 = q & 1 ? p0 : -p0, e = 2e-5 + 2e-7 * Math.abs(p0);
        for (let v = parts[i + 2] * 3; v < v1; v += 3) {
          const w = a === 0 ? P[v] * c + P[v + 2] * s : a === 1 ? P[v + 1] : P[v + 2] * c - P[v] * s; if (Math.abs(w - w0) > e) continue;
          if (a === 1) P[v + 1] += d; else if (a === 0) { P[v] += d * c; P[v + 2] += d * s; } else { P[v] -= d * s; P[v + 2] += d * c; }
        }
        moved++; went.push(f, p0, p);
      }
    };
    const sweep = function* () { for (let j = 0; j < W; j++) {
      const f = Math.round((K[j] % 1) * SLOTS), q = (F[f * 14 + 1] >> 1 === 1 ? 0 : F[f * 14 + 2] * 6) + F[f * 14 + 1], at = F[f * 14 + 3];
      if (q !== side || at - before >= REACH) { settle(); run.length = 0; if (tired()) { yield 0; tired(true); } }
      run.push(f); side = q; before = at;
    } settle(); run.length = 0; side = -1; };
    yield* sweep();
    /* A piece that grew by a side is wider by that much on every other: where two of them only met before, one now laps the other by a
       few millimetres. So once more over what grew, until nothing does (twice does it). */
    for (let turn = 0; turn < 3 && went.length; turn++) {
      fresh = new Uint8Array(M);
      for (let j = 0; j < went.length; j += 3) {
        const f = went[j], A = f * 14, q = F[A + 1], a = q >> 1, w0 = q & 1 ? went[j + 1] : -went[j + 1], w1 = q & 1 ? went[j + 2] : -went[j + 2], e = 2e-5 + 2e-7 * Math.abs(w0);
        F[A + 3] = went[j + 2]; fresh[f] = 1;
        for (let g = Math.max(0, f - 5); g < Math.min(M, f + 6); g++) {
          const B = g * 14, c = F[B + 1] >> 1; if (F[B] !== F[A] || c === a) continue;
          const at = ((c === 0 ? 1 : 0) === a ? 4 : 6) + (c === 1 && F[B + 2] ? 6 : 0); for (let k = B + at; k < B + at + 2; k++) if (Math.abs(F[k] - w0) < e) { F[k] = w1; fresh[g] = 1; }
          if (c === 1 && F[B + 2] && fresh[g]) { for (let k = 0; k < 4; k++) F[B + 4 + k] = F[B + 10 + k]; square(B); }
        }
      }
      went.length = 0; W = 0;
      for (let f = 0; f < M; f++) { const A = f * 14, kind = (F[A + 1] >> 1 === 1 ? 0 : F[A + 2] * 6) + F[A + 1], mid = zero[kind], at = F[A + 3]; if (Math.abs(at - mid) <= 1000) lease.keys[W++] = kind * 2097152 + Math.round((at - mid + 1024) * 1000) + f / SLOTS; }
      if (tired()) { yield 0; tired(true); }
      K = lease.keys.subarray(0, W).sort(); yield* sweep();
    }
    const kept = planeScratch && planeScratch.deref(), cap = lease.cap;
    if (cap <= 2048 && (!kept || kept.cap < cap)) planeScratch = new WeakRef({ cap, faces: F, keys: lease.keys });
    // (one that is not kept is given back now: an arena's is 9 MB, and left to the next collection it stood through the peak)
    else if (F.buffer.transfer) { F.buffer.transfer(0); lease.keys.buffer.transfer(0); }
    /* (A builder's own closures keep his finished steps, and with them every plain local of theirs that was held across a pause:
       one set to null after the last pause keeps its saved value all the same, 1.4 MB a station. So the tables hang on a thing
       that is emptied. F and K are in the inner functions' own scope: there null is null.) */
    F = K = S = lease.faces = lease.keys = null; slim();
    return moved;
  };

  /* ---- THE PATTERN, FOR THE DISTANCE -------------------------------------------
     What a far proxy needs to paint the same windows the near shell built: per
     face the opening rhythm (bays across the face, sill and head inside a
     storey) and the glass colour. Summarised from the openings actually cut,
     so near and far agree by construction. */
  FO.pattern = function (w, d, fh, storeys, openings) {
    const P = { fh: fh, storeys: storeys, faces: [] };
    for (let s = 0; s < 4; s++) {
      const mine = openings.filter(function (op) { return op.s === s && op.k > 0; });
      const all = mine.length ? mine : openings.filter(function (op) { return op.s === s; });
      if (!all.length) { P.faces.push({ n: 0, frac: 0, sill: 0, head: 0 }); continue; }
      // one storey's worth: a storey as most of them are (the fullest one was, on a braced tower, where the braces cross)
      const byK = new Map();
      for (const op of all) { const a = byK.get(op.k) || []; a.push(op); byK.set(op.k, a); }
      let best = null; const like = {};
      byK.forEach(function (a) { like[a.length] = (like[a.length] || 0) + 1; });
      byK.forEach(function (a) { const m = best ? like[a.length] - like[best.length] : 1; if (m > 0 || (m === 0 && a.length > best.length)) best = a; });
      const span = (s < 2 ? w : d);
      let wsum = 0, sill = 0, head = 0;
      for (const op of best) { wsum += op.t1 - op.t0; sill += op.y0 - op.k * fh; head += op.y1 - op.k * fh; }
      const nB = best.length;
      P.faces.push({ n: nB, frac: Math.min(0.96, wsum / span), sill: sill / nB, head: head / nB,
        t0: Math.min.apply(null, best.map(function (op) { return op.t0; })), t1: Math.max.apply(null, best.map(function (op) { return op.t1; })) });
    }
    return P;
  };

  /* THE SAME IN THIRTEEN NUMBERS, for the copy of the house that is seen from afar (city/metro.js BUILT) and for its line in the far table
     (tools/far-roofs.mjs): windows to a storey on -z, +z, -x, +x (0: a blank wall); their share of the wall, sill and head as shares of
     a storey, in hundredths; which glass; where the roof's middle lies off the house's, in metres (its membrane is told by it);
     the side its street door is on, counted the same way (-1: none known); the colour of a shop's awning (none: -1); how high a storey is, in metres. */
  FO.panes = function (b) {
    const P = b && b.facadePattern;
    if (!P || !P.faces) return null;
    let g = 0, s = 0, h = 0, c = 0;
    const n = P.faces.map(function (q) { if (!q || !(q.n > 0)) return 0; g += q.frac; s += q.sill; h += q.head; c++; return q.n; });
    if (!c) return null;
    const tint = b.shopTint != null ? b.shopTint : b.group && b.group.userData ? b.group.userData.shopTint : null;
    const D = b.localDoor, side = !D ? -1 : D.nz > 0.5 ? 0 : D.nz < -0.5 ? 1 : D.nx > 0.5 ? 2 : D.nx < -0.5 ? 3 : -1;     // (its normal looks into the house)
    const fh = P.fh || 3.2, pc = function (v) { return Math.max(0, Math.min(100, Math.round(v / c * 100))); }, off = function (v, o) { return Number.isFinite(v) && Number.isFinite(o) ? Math.round((v - o) * 100) / 100 : 0; };
    return n.concat([pc(g), pc(s / fh), pc(h / fh), P.tint || 0, off(b.roofCx, b.ox), off(b.roofCz, b.oz), side, tint != null ? tint : -1, Math.round(fh * 20) / 20]);
  };

  // a street number for a building with no address of its own: even on one
  // side of the street, odd on the other, position-hashed so it is the same
  // every boot (Gang City lots get theirs from the lot grid, buildings.js)
  FO.houseNumber = function (ox, oz, side) {
    const h = CBZ.hash01 ? CBZ.hash01(ox, oz, 0x4e0b) : 0.37;
    return 2 + 2 * Math.floor(h * 240) + ((side === 1 || side === 3) ? 1 : 0);
  };
  CBZ.facadeOpenings = FO;
})();
