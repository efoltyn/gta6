/* ============================================================
   city/facades/walkup.js — "Walk-up Flats": the house of flats on an
   ordinary street, 2 to 12 storeys. Nobody trades from it: no shop front,
   a door with a hood and a panel of bells, a low stoop with iron rails.

   FIVE HOUSES, by the colour its street gives it and its own hash
   (dress: { style: "walkup", look: "tenement" } names one):
     tenement   old red brick on a brownstone ground storey, stone lintels
                and sills, a bracketed sheet-metal cornice on the street
                front alone, the iron fire escape down that same front
     brownstone the whole front brown ashlar, capped windows, a pediment
     buff       pale brick, soldier arches with keystones, brick strings, a
                stepped parapet with a tablet, a flat canopy hung on rods
     render     painted render over a lined base, moulded surrounds
     postwar    plain brick, concrete sill bands right round, a thin coping,
                a concrete canopy

   All of them: a plinth with barred basement lights, a cellar hatch or an
   areaway beside the stoop, downpipes, coolers in some of the sashes, a
   steel door and a lamp at the back.

   A phone gets the same houses without balusters, treads' ends, voussoirs
   or the bars of the bells.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const RED = [0x8a4030, 0x7a3829, 0x94503a, 0x6c3a30], BROWN = [0x6a4a3a, 0x745444, 0x5d4236], BUFF = [0xb99c6c, 0xc2a878, 0xa98a60, 0xb5a184];
  const COAT = [0xcdbd9c, 0xc4b49a, 0xb7a58a, 0xa9b0a4, 0xc79e86, 0xb9b6ac], PLAIN = [0x86483a, 0x9a5c48, 0x8f7660, 0x74574a];
  const LIME = 0xc3b99f, CEMENT = 0xa8a398, IRON = 0x24272a;
  const TIN = [0x34453a, 0x4b3a2c, 0x6d6049, 0x583028, 0x39444c], DOOR = [0x3b2a20, 0x2c3d33, 0x5a2a22, 0x27323d, 0x4a3a2a];
  const lum = function (c) { return (0.3 * (c >> 16 & 255) + 0.59 * (c >> 8 & 255) + 0.11 * (c & 255)) / 255; };

  /* THE COURT behind a house of flats: what its people keep there. o: w (the house's width), d (metres of free ground
     from the back wall), door (where along that wall the back door is), h(k) -> 0..1, lite.
     -> [{ name, o, t, a, ry, s }]: a thing of world/propkit.js, t along the wall, a out from it, turned ry, and the
     half width, half depth and height of what cannot be walked through. Used by the shell below and by frontier/kerbside.js. */
  CBZ.flatCourt = function (o) {
    const L = [], h = o.h, e = o.w / 2, sd = o.door > 0 ? -1 : 1, n = o.lite ? 2 : 3 + (h(1) * 3 | 0), BIN = [0x2f4a38, 0x3c4044, 0x4a4e52];
    for (let i = 0; i < n; i++) {
      const t = sd * (e - 0.8 - i * 0.72); if (Math.abs(t - o.door) < 1.5) break;
      L.push({ name: "wheelieBin", o: { hex: BIN[i % 3], lid: i % 3 === 1 ? 0x2a5a92 : BIN[i % 3], no: String(2 + (h(9) * 40 | 0)) }, t: t, a: 0.62 + 0.08 * h(20 + i), ry: 0.12 * (h(30 + i) - 0.5), s: [0.3, 0.36, 1.05] });
    }
    if (!o.lite) {
      const c = o.door - sd * 1.7; if (Math.abs(c) < e - 0.5) L.push({ name: "yardChair", o: { hex: [0x7d8a6a, 0x9a8a78, 0x5d7f99][h(4) * 3 | 0] }, t: c, a: 0.75, ry: 0.3 * (h(5) - 0.5), s: [0.32, 0.36, 0.8] });
      const j = [["drum", { hex: 0x6a4a35, rust: 0.8, n: 1 }, 0.32, 0.9], ["pallet", { n: 1 }, 0.6, 0.16], ["oldSofa", { hex: 0x6f4c40 }, 1.0, 0.8]][h(6) * 3 | 0], t = -sd * (e - 1.2);
      if (o.d > 2.6 && Math.abs(t - o.door) > 1.9) L.push({ name: j[0], o: j[1], t: t, a: Math.min(o.d - 0.8, 2.2), ry: 0.5 * (h(7) - 0.5), s: [j[2], 0.45, j[3]] });
    }
    return L;
  };
  // all of it as one geometry; at(t, a) -> [x, z], yaw: the turn that faces a thing out from the wall
  CBZ.flatCourt.geometry = function (L, at, y, yaw) {
    // counted first, then written straight where it stays: three lists grown a corner at a time were five times its size in waste
    const things = [], models = []; let size = 0;
    for (const q of L) {
      const g = CBZ.propModel && CBZ.propModel(q.name, q.o); if (!g) continue;
      things.push(q); models.push(g.attributes); size += g.attributes.position.array.length;
    }
    if (!size) return null;
    const P = new Float32Array(size), N = new Float32Array(size), C = new Float32Array(size);
    for (let j = 0, w = 0; j < things.length; j++) {
      const q = things[j], p = models[j].position.array, n = models[j].normal.array, k = models[j].color.array, m = at(q.t, q.a), c = Math.cos(yaw + q.ry), s = Math.sin(yaw + q.ry);
      for (let i = 0; i < p.length; i += 3, w += 3) {
        P[w] = m[0] + p[i] * c + p[i + 2] * s; P[w + 1] = y + p[i + 1]; P[w + 2] = m[1] + p[i + 2] * c - p[i] * s;
        N[w] = n[i] * c + n[i + 2] * s; N[w + 1] = n[i + 1]; N[w + 2] = n[i + 2] * c - n[i] * s;
        C[w] = k[i]; C[w + 1] = k[i + 1]; C[w + 2] = k[i + 2];
      }
    }
    const g = new window.THREE.BufferGeometry(), A = window.THREE.BufferAttribute;
    g.setAttribute("position", new A(P, 3)); g.setAttribute("normal", new A(N, 3)); g.setAttribute("color", new A(C, 3));
    return g;
  };

  CBZ.registerFacade("walkup", {
    label: "Walk-up Flats",
    structure: "brick",
    crownsRoof: true,
    ownDoor: true,
    minStoreys: 2,
    maxStoreys: 12,
    window: "sash",
    build: function (ctx, F, spec) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      const H = HP.begin(ctx, F), FH = H.FH, ST = H.ST, rTop = H.rTop, df = H.df, lite = !!ctx.lite, grid = !!ctx.grid, SK = 0.05;
      const room = function (f) { return ctx.room ? ctx.room(f.s) : 9; };
      const open = H.faces.filter(function (f) { return room(f) > 0.2; });      // (the others are against a neighbour)
      const back = H.faces[H.doorSide ^ 1], street = function (f) { return f.s === df.s; };

      // ---- WHICH HOUSE ------------------------------------------------------------
      const b = H.base, warm = ((b >> 16 & 255) - (b & 255)) / 255, h0 = H.hash(0xd001);
      const look = spec && spec.look || (lum(b) < 0.44 && warm > 0.09 ? (h0 < 0.55 ? "tenement" : h0 < 0.78 ? "brownstone" : "postwar")
        : warm > 0.09 ? (h0 < 0.42 ? "buff" : h0 < 0.78 ? "render" : "tenement") : (h0 < 0.4 ? "render" : h0 < 0.72 ? "postwar" : "buff"));
      const is = function (n) { return look === n; }, old = is("tenement") || is("brownstone");
      const wall = H.tint(H.pick(0xd002, is("tenement") ? RED : is("brownstone") ? BROWN : is("buff") ? BUFF : is("render") ? COAT : PLAIN), is("brownstone") ? 0.25 : 0.7);          // (the street's own colour: what its far copy is painted)
      const mat = is("render") ? "stucco" : is("brownstone") ? "stone" : "brick", dark = HP.shade(wall, 0.82);
      const base = is("tenement") ? HP.mix(H.pick(0xd003, BROWN), wall, 0.15) : is("buff") ? LIME : is("render") ? HP.shade(wall, 0.8) : is("brownstone") ? HP.shade(wall, 0.9) : wall;
      const baseMat = is("render") ? "stucco" : is("postwar") ? "brick" : "stone";
      const stone = H.aged(is("tenement") ? (H.hash(0xd004) < 0.5 ? base : LIME) : is("brownstone") ? HP.mix(HP.shade(wall, 1.12), 0x8a7a6a, 0.3) : is("render") ? HP.mix(wall, 0xe8e2d2, 0.6) : is("postwar") ? CEMENT : LIME, 0.7);
      for (const c of [stone, HP.shade(stone, 0.95)]) F.faced(ctx, c, "stone");
      const tin = old ? H.aged(H.pick(0xd005, TIN), 0.6) : stone, door = H.pick(0xd006, DOOR);
      const raised = !is("postwar") && ST > 2;                         // the ground storey is of other stuff
      const parTop = rTop + (ctx.pp != null ? ctx.pp : 0.8), WT = (ctx.WT || 0.4) + 0.1;      // (the shell carries its walls that far over the roof and copes them: this laps over)

      H.publish({ body: wall, trim: stone, roof: 0x5b5a57, flat: true, mat: mat, wear: H.wear });
      F.windowFrame(ctx, is("postwar") ? 0x8f9496 : H.pick(0xd007, [0xe2ddd0, 0x3a2f28, 0x34423a, 0xd9d4c6]));

      // ---- THE OPENINGS -------------------------------------------------------------
      const holes = [], dh = H.doorHole(), yardT = Math.max(-back.span / 2 + 1.6, Math.min(back.span / 2 - 1.6, H.sign(0xd008) * back.span * 0.2));
      const yard = !grid && !H.driveIn && !ctx.backDoor && back.span > 6 && room(back) > 0.5 && open.indexOf(back) >= 0;
      if (dh) holes.push(dh);
      const wide = is("postwar") ? 1.5 : 1.02, per = is("postwar") ? 3.3 : 2.45;
      for (const f of open) for (let k = 0; k < ST; k++) {
        const row = H.row(f, k, { per: street(f) ? per : per + 0.75, w: street(f) ? wide : Math.min(wide, 1.2), sill: k ? 0.78 : 0.98, head: 2.52, odd: street(f), max: 12, margin: Math.min(1.1, f.span * 0.07),
          skip: yard && !k && f === back ? function (t, w) { return Math.abs(t - yardT) < w / 2 + 0.85; } : null });
        for (const op of row) holes.push(op);
      }
      H.hang(holes);

      // ---- THE WALLS: a plinth, the ground storey, the rest, up over the roof ----------
      const mid = raised ? FH - 0.16 : 0.54, floorY = function (k) { return k * FH; };
      if (raised) H.skinAll(0.54, mid, holes, base, SK, { mat: baseMat, foot: true, eave: false });
      H.skinAll(mid, parTop, holes, wall, SK, { mat: mat, foot: !raised, eave: true });
      H.foundation(holes, { top: 0.48, proj: SK + 0.06, skin: SK, col: is("postwar") ? CEMENT : HP.shade(base, 0.8), mat: is("postwar") ? "concrete" : "stone", ledge: stone, vents: false });
      if (raised) { H.belt(FH - 0.16, FH - 0.02, holes, SK + 0.05, stone, { faces: open }); H.belt(FH - 0.02, FH + 0.05, holes, SK + 0.1, stone, { faces: open }); }
      if (is("render")) for (let y = 0.95; y < mid - 0.2; y += lite ? 0.62 : 0.4) H.belt(y, y + 0.02, holes, SK + 0.004, HP.shade(base, 0.74), { faces: [df] });         // the base is lined out as stone
      if (is("buff")) for (let k = 2; k < ST; k++) H.belt(floorY(k) - 0.1, floorY(k) + 0.05, holes, SK + 0.022, dark, { faces: open });
      if (is("postwar")) for (let k = 0; k < ST; k++) for (const y of k ? [k * FH + 0.66] : [0.86]) H.belt(y, y + 0.1, dh ? [dh] : [], SK + 0.045, stone, { faces: open });
      if (!grid && (is("render") || is("buff") && H.hash(0xd009) < 0.5)) H.quoins(raised ? FH + 0.06 : 0.54, rTop - 0.5, 0.52, 0.32, SK + 0.028, is("buff") ? dark : stone, is("buff") ? HP.shade(dark, 0.95) : HP.shade(stone, 0.95));

      // ---- THE WINDOWS ----------------------------------------------------------------
      for (const op of holes) {
        if (op.door) continue;
        const front = street(op.f), sill = { h: 0.09, proj: 0.07, over: 0.06, col: stone };
        if (is("postwar")) H.trim(op, { skin: SK, cw: 0, col: stone, head: "none", sill: null });
        else if (!front) H.trim(op, { skin: SK, cw: 0, cp: 0.012, col: stone, head: is("buff") ? "jack" : "none", headCol: dark, archH: 0.2, sill: sill });
        else if (is("render")) H.trim(op, { skin: SK, cw: 0.11, cp: 0.03, col: stone, head: op.k === 1 ? "cap" : "flat", sill: sill });
        else if (is("buff")) H.trim(op, { skin: SK, cw: 0, col: stone, head: op.k === ST - 1 ? "seg" : "jack", headCol: dark, archH: 0.25, key: stone, sill: sill });
        else if (is("brownstone")) H.trim(op, { skin: SK, cw: 0.13, cp: 0.04, col: stone, head: op.k === 1 && ST > 2 ? "ped" : "cap", sill: sill });
        else H.trim(op, { skin: SK, cw: 0, cp: 0.03, col: stone, head: "cap", headCol: stone, sill: sill });
        // a plain stone over the ones nobody dresses
        if (!front && !is("buff") && !is("postwar")) H.mb(op.f, op.t0 - 0.14, op.t1 + 0.14, op.y1 + 0.012, op.y1 + 0.2, SK - 0.002, SK + 0.018, stone);
        if (is("postwar")) H.mb(op.f, op.t0 - 0.1, op.t1 + 0.1, op.y1 + 0.012, op.y1 + 0.16, SK - 0.002, SK + 0.03, stone);
        // bars on the ground floor of a street that needs them
        if (!grid && !lite && op.k === 0 && H.wear > 1) {
          const n = Math.round((op.t1 - op.t0) / 0.14);
          for (let i = 0; i <= n; i++) { const t = op.t0 + (op.t1 - op.t0) * i / n; H.mb(op.f, t - 0.009, t + 0.009, op.y0 - 0.02, op.y1 - 0.02, SK + 0.05, SK + 0.068, IRON, "y-y+"); }
          for (const y of [op.y0 + 0.12, (op.y0 + op.y1) / 2, op.y1 - 0.14]) H.mb(op.f, op.t0 - 0.05, op.t1 + 0.05, y, y + 0.03, SK + 0.004, SK + 0.052, IRON);
        }
      }

      // ---- UNDER THE STREET: a barred light in the plinth below a window ------------------
      if (!grid) for (const op of holes) {
        if (op.door || op.k !== 0 || !(street(op.f) || op.f === back) || H.hash(0xd020 + Math.round(op.t * 8)) < 0.3) continue;
        const a = op.t - 0.4, c = op.t + 0.4, p = SK + 0.072;
        H.mb(op.f, a, c, 0.1, 0.4, p, p + 0.008, 0x15171a);
        H.mb(op.f, a - 0.07, c + 0.07, 0.4, 0.46, p, p + 0.03, stone);
        for (let i = 0, n = lite ? 3 : 7; i <= n; i++) H.mb(op.f, a + 0.8 * i / n - 0.009, a + 0.8 * i / n + 0.009, 0.1, 0.4, p + 0.008, p + 0.03, IRON, "y-y+");
      }

      // ---- THE TOP: the street's cornice, a coping on the rest ------------------------------
      const e = df.span / 2 + SK, cy = parTop - 0.7, band = function (y0, y1, o, col) { H.fb(df, -e - o, e + o, y0, y1, 0, SK + o, col); };
      for (const f of H.faces) {
        if (street(f) && old) continue;
        const x = f.span / 2 + (f.horiz ? SK + 0.06 : -WT);
        H.fb(f, -x, x, parTop - 0.012, parTop + 0.13, -WT, SK + 0.06, stone);
      }
      if (old) {
        // sheet metal: a frieze with panels, brackets, the crown lapped back over the parapet
        band(cy - 0.12, cy + 0.03, 0.06, tin); band(cy + 0.03, cy + 0.5, 0.03, tin); band(cy + 0.5, cy + 0.6, 0.14, tin);
        band(cy + 0.6, cy + 0.72, 0.5, HP.shade(tin, 1.08)); band(cy + 0.72, cy + 0.86, 0.6, tin); H.fb(df, -e, e, parTop - 0.012, cy + 0.88, -WT, SK + 0.34, HP.shade(tin, 0.92));
        const n = Math.max(3, Math.round(df.span / (lite ? 2.3 : 1.15)));
        for (let i = 0; i <= n; i++) {
          const t = -e + 0.16 + (2 * e - 0.32) * i / n;
          H.mb(df, t - 0.08, t + 0.08, cy + 0.24, cy + 0.6, SK + 0.03, SK + 0.44, tin); H.mb(df, t - 0.07, t + 0.07, cy - 0.02, cy + 0.24, SK + 0.03, SK + 0.2, HP.shade(tin, 0.94));
          if (i < n && !lite) { const u = (2 * e - 0.32) / n; H.mb(df, t + 0.2, t + u - 0.2, cy + 0.13, cy + 0.4, SK + 0.03, SK + 0.05, HP.shade(tin, 1.1)); }
        }
      } else if (is("render")) {
        band(rTop - 0.3, rTop - 0.2, 0.06, stone); band(rTop - 0.02, rTop + 0.1, 0.14, stone); band(rTop + 0.1, rTop + 0.22, 0.28, stone); band(rTop + 0.22, rTop + 0.3, 0.34, HP.shade(stone, 0.95));
      } else if (is("buff")) {
        for (let i = 0; i < 3; i++) band(rTop - 0.34 + i * 0.12, rTop - 0.22 + i * 0.12, 0.03 + i * 0.035, i & 1 ? wall : dark);
        // the middle of the parapet steps up round a tablet
        const w = Math.min(df.span * 0.2, 3.4);
        if (!grid) for (const q of [[w, 0.62], [w + 0.75, 0.3]]) { H.fb(df, -q[0], q[0], parTop + 0.13, parTop + q[1], -0.3, SK, wall); H.fb(df, -q[0] - 0.06, q[0] + 0.06, parTop + q[1], parTop + q[1] + 0.1, -0.36, SK + 0.06, stone); }
        H.mb(df, -w * 0.62, w * 0.62, parTop - 0.34, parTop + 0.42, SK, SK + 0.075, stone); H.mb(df, -w * 0.62 + 0.09, w * 0.62 - 0.09, parTop - 0.25, parTop + 0.33, SK + 0.075, SK + 0.09, HP.shade(stone, 0.9));
      }

      // ---- THE STREET DOOR: its case, a hood, the bells, a stoop between iron rails -----------
      const hw = H.doorW / 2 + 0.015, cw = is("postwar") ? 0.12 : 0.2, top = H.doorH + 0.02;
      H.doorColour(door);
      H.doorcase(is("brownstone") ? "ped" : is("postwar") || is("render") && H.hash(0xd00a) < 0.5 ? "casing" : "pilaster", { col: stone, skin: SK, w: cw, cap: stone, lamp: { col: 0xffd9a0, side: -1 } });
      if (!H.noDoor && !H.driveIn) {
        const hood = Math.min(1.05, room(df) - 0.1), hy = top + (is("postwar") || is("render") ? 0.3 : 0.46), hr = hw + cw + 0.24;
        if (!is("brownstone") && hood > 0.5) {
          const hc = is("tenement") ? tin : is("buff") ? IRON : stone;
          H.fb(df, -hr, hr, hy, hy + (is("buff") ? 0.14 : 0.1), SK - 0.01, hood, hc);
          H.fb(df, -hr - 0.03, hr + 0.03, hy + (is("buff") ? 0.14 : 0.1), hy + 0.18, SK - 0.01, hood + 0.03, HP.shade(hc, 1.1));
          for (const s of [-1, 1]) {
            if (is("buff")) H.tubeF(df, [s * (hr - 0.12), hy + 0.15, hood - 0.1], [s * (hr - 0.12), hy + 1.0, SK], 0.014, IRON, 5);
            else for (const q of [[0.2, 0, 0.72], [0.42, 0.2, 0.4]]) H.mb(df, s * (hw + cw * 0.5) - 0.07, s * (hw + cw * 0.5) + 0.07, hy - q[0], hy - q[1], SK + 0.03, hood * q[2], hc);
          }
        }
        // the bells: a plate, a grille, a button to a flat
        const bt = -(hw + cw + 0.3);
        if (!grid) {
          H.mb(df, bt - 0.09, bt + 0.09, 1.2, 1.56, SK, SK + 0.014, 0xa9a79c); H.mb(df, bt - 0.05, bt + 0.05, 1.45, 1.53, SK + 0.014, SK + 0.018, 0x2b2c2c);
          if (!lite) for (let i = 0, n = Math.min(10, ST * 2); i < n; i++) { const t = bt + (i & 1 ? 0.042 : -0.042), y = 1.23 + (i >> 1) * 0.04; H.mb(df, t - 0.03, t + 0.012, y, y + 0.018, SK + 0.014, SK + 0.017, 0xe6e2d4); H.mb(df, t + 0.017, t + 0.031, y + 0.002, y + 0.016, SK + 0.014, SK + 0.024, 0x1e1f20); }
        }
        const sd = Math.min(1.12, room(df) - 0.08), sw = hw + cw + 0.16, D = H.DECK;
        if (sd > 0.4) {
          H.fb(df, -sw, sw, -0.3, D, 0, sd, stone); H.platF(df, -sw, sw, 0, sd, D);
          for (const s of [-1, 1]) {
            const t = s * (sw - 0.06);
            H.railOut(df, t, 0.16, sd - 0.05, D, 0.86, IRON, lite ? 0.45 : 0.13);
            H.mb(df, t - 0.035, t + 0.035, D, D + 1.0, sd - 0.09, sd - 0.02, IRON); H.columnF(df, t, sd - 0.055, D + 1.0, 0.05, 0.09, IRON, 8);
            H.solidF(df, t - 0.04, t + 0.04, 0, D + 0.95, 0.1, sd);
          }
          H.busy.push({ s: df.s, t0: -sw - 0.1, t1: sw + 0.1, y0: 0, y1: 1.4 });
        }

        // beside it the way to the cellar: a pair of iron flaps, or a kerbed well under a grating
        const s = H.sign(0xd00b), hd = Math.min(1.05, room(df) - 0.12), t0 = sw + 0.45, w = 1.3;
        if (!grid && hd > 0.7 && t0 + w < df.span / 2 - 0.5) {
          const a = s > 0 ? t0 : -t0 - w, c = a + w;
          if (H.hash(0xd00c) < 0.5) {
            for (const q of [[a - 0.1, a], [c, c + 0.1]]) for (let i = 0; i < 3; i++) H.mb(df, q[0], q[1], -0.2, 0.5 - i * 0.13, SK + 0.06 + hd * i / 3, SK + 0.06 + hd * (i + 1) / 3 - 0.05 * (i === 2), stone);
            for (const q of [[a, (a + c) / 2 - 0.01], [(a + c) / 2 + 0.01, c]]) {
              const P = function (t, y, o) { return H.at(df, t, y, o); }, n = H.nrm(df);
              if (H.free) { H.mesh.poly([P(q[0], 0.46, SK + 0.05), P(q[1], 0.46, SK + 0.05), P(q[1], 0.17, hd), P(q[0], 0.17, hd)], [n[0], 2.6, n[2]], 0x4a4d4c); H.mesh.poly([P(q[0], 0.17, hd), P(q[1], 0.17, hd), P(q[1], -0.1, hd), P(q[0], -0.1, hd)], n, 0x3a3d3c); }
              else H.fb(df, q[0], q[1], 0, 0.3, 0, hd, 0x4a4d4c);
              const m = (q[0] + q[1]) / 2; H.mb(df, m - 0.08, m + 0.08, 0.2, 0.26, hd - 0.16, hd - 0.02, 0x8b8d88);
            }
          } else {
            const g = 0.62;
            H.fb(df, a, c, -0.2, 0.14, 0, g, 0x16181a);
            H.fb(df, a - 0.1, c + 0.1, -0.2, 0.19, g, g + 0.1, stone); for (const q of [[a - 0.1, a], [c, c + 0.1]]) H.fb(df, q[0], q[1], -0.2, 0.19, 0, g, stone);
            for (let i = 1, n = lite ? 6 : 16; i < n; i++) { const t = a + w * i / n; H.mb(df, t - 0.012, t + 0.012, 0.15, 0.18, SK, g, 0x5a5e5e); }
          }
          H.solidF(df, a - 0.1, c + 0.1, 0, 0.45, 0, hd); H.busy.push({ s: df.s, t0: a - 0.2, t1: c + 0.2, y0: 0, y1: 1 });
        }
      }

      // ---- THE FIRE ESCAPE ------------------------------------------------------------------------
      const sides = open.filter(function (f) { return f !== df && f !== back; });
      const spot = function (f) {
        // over a pair of windows, off the door
        if (!f || room(f) < 1.12 || f.span < 7) return null;
        const ts = holes.filter(function (q) { return q.f === f && q.k === 1; }).map(function (q) { return q.t; }).sort(function (a, c) { return a - c; }), s = H.sign(0xd00d), W = Math.min(3.9, f.span * 0.42);
        let best = null;
        for (let i = 0; i < ts.length; i++) for (const c of [ts[i], i ? (ts[i] + ts[i - 1]) / 2 : null]) {
          if (c == null || Math.abs(c) + W / 2 > f.span / 2 - 0.25 || street(f) && !H.noDoor && Math.abs(c) - W / 2 < hw + 0.55) continue;
          if (best == null || c * s > best * s) best = c;
        }
        return best == null ? null : { f: f, c: best, W: W };
      };
      const fe = !(spec && spec.escape === false) && !ctx.fireEscape && ST > 2 && ST < 9 && (is("tenement") || is("brownstone") && !grid || H.hash(0xd00e) < 0.4)
        ? (is("tenement") ? spot(df) : null) || spot(back) || spot(sides[0]) || spot(sides[1]) : null;
      if (fe) escape(fe.f, fe.c, fe.W);
      function escape(f, c, W) {
        const D = 1.02, x0 = c - W / 2, x1 = c + W / 2, fl = 0.5, inn = D - fl, col = H.wear > 1 ? HP.mix(IRON, 0x6a4430, 0.45) : IRON, B = 0.045;
        for (let k = 1; k < ST; k++) {
          const y = k * FH + 0.1, d = k % 2 ? 1 : -1, last = k === ST - 1;
          // the floor: an angle-iron frame and flat bars between, gone where the flight from below comes through
          H.mb(f, x0, x1, y - 0.06, y, D - B, D, col); H.mb(f, x0, x1, y - 0.06, y, SK, SK + B, col);
          for (const t of [x0, x1 - B]) H.mb(f, t, t + B, y - 0.06, y, SK + B, D - B, col);
          const cutA = k > 1 ? (d > 0 ? x0 + B : x1 - 1.25) : 0, cutB = k > 1 ? (d > 0 ? x0 + 1.25 : x1 - B) : 0;
          for (let i = 0, n = lite ? 3 : 9; i < n; i++) {
            const o = SK + B + (D - B * 2 - SK) * (i + 0.5) / n, hf = lite ? 0.1 : 0.032;
            if (o < inn || k === 1) H.mb(f, x0 + B, x1 - B, y - 0.03, y - 0.006, o - hf, o + hf, col);
            else if (d > 0) H.mb(f, cutB, x1 - B, y - 0.03, y - 0.006, o - hf, o + hf, col); else H.mb(f, x0 + B, cutA, y - 0.03, y - 0.006, o - hf, o + hf, col);
          }
          // its rail, and the brackets it hangs on
          for (const q of lite ? [0.92] : [0.92, 0.12]) { H.fb(f, x0, x1, y + q, y + q + 0.035, D - 0.04, D, col); for (const t of [x0, x1 - 0.035]) H.fb(f, t, t + 0.035, y + q, y + q + 0.035, SK, D - 0.04, col); }
          const n = lite ? 2 : Math.round(W / 0.17);
          for (let i = 0; i <= n; i++) { const t = x0 + 0.012 + (W - 0.024) * i / n, r = i % n ? 0.008 : 0.018; H.mb(f, t - r, t + r, y, y + 0.92, D - 0.02 - r, D - 0.02 + r, col, "y-y+"); }
          if (!lite) for (const t of [x0 + 0.018, x1 - 0.018]) for (let i = 1; i < 6; i++) { const o = SK + (D - SK) * i / 6; H.mb(f, t - 0.008, t + 0.008, y, y + 0.92, o - 0.008, o + 0.008, col, "y-y+"); }
          for (const t of [x0 + 0.25, x1 - 0.25]) F.box(ctx, f, t, y - 0.09, 0.05, 0.06, D - 0.06, col);
          if (H.free) for (const t of [x0 + 0.25, x1 - 0.25]) H.tubeF(f, [t, y - 0.75, SK], [t, y - 0.1, D - 0.12], 0.02, col, 4);
          if (last) continue;
          // the flight up to the next one
          const run = Math.min(W - 1.5, 2.3), t0 = d > 0 ? x1 - 0.55 - run : x0 + 0.55 + run, t1 = d > 0 ? x1 - 0.55 : x0 + 0.55, y1 = y + FH;
          for (const o of [inn, D - 0.09]) F.beam(ctx, f, t0, y - 0.02, t1, y1 - 0.02, 0.12, 0.022, col, o);
          F.beam(ctx, f, t0, y + 0.85, t1, y1 + 0.75, 0.03, 0.03, col, D - 0.08);
          for (let i = 1, m = lite ? 7 : 12; i < m; i++) { const t = t0 + (t1 - t0) * i / m, yy = y + (y1 - y) * i / m; H.mb(f, t - 0.1, t + 0.1, yy - 0.03, yy - 0.008, inn + 0.022, D - 0.09, col); }
        }
        // the drop ladder, hooked up clear of anybody's head
        const y = FH + 0.1, tl = x1 - 0.5, lo = Math.min(2.5, y - 0.5);
        for (const s of [-1, 1]) H.fb(f, tl + s * 0.2 - 0.02, tl + s * 0.2 + 0.02, lo, y + 0.9, D + 0.02, D + 0.05, col);
        for (let q = lo + 0.12; q < y + 0.8; q += lite ? 0.5 : 0.3) H.mb(f, tl - 0.18, tl + 0.18, q, q + 0.025, D + 0.02, D + 0.05, col);
        H.busy.push({ s: f.s, t0: x0 - 0.1, t1: x1 + 0.1, y0: 0, y1: rTop });
        if (H.taken) H.taken(f, x0, x1, FH, rTop, D);
      }

      // ---- COOLERS in the lower sash of some windows, boarded in at the sides -----------------------
      if (!grid) for (const op of holes) {
        if (op.door || op.k < 1 || H.hash(0xd100 + op.s * 131 + op.k * 17 + Math.round(op.t * 5)) > (H.wear > 1 ? 0.24 : 0.15) || room(op.f) < 0.5) continue;
        if (fe && fe.f === op.f && Math.abs(op.t - fe.c) < fe.W / 2 + 0.4) continue;
        const f = op.f, t = op.t, y = op.y0 + 0.015, o1 = SK + 0.36, c = H.hash(0xd101 + op.k) < 0.6 ? 0xcbc7b8 : 0xa9a394;
        H.mb(f, op.t0 + 0.02, op.t1 - 0.02, y, y + 0.41, -0.07, -0.045, 0xb8b4a4);
        H.mb(f, t - 0.3, t + 0.3, y, y + 0.38, -0.05, o1, c);
        if (!lite) for (let i = 0; i < 7; i++) H.mb(f, t - 0.26, t + 0.26, y + 0.04 + i * 0.045, y + 0.058 + i * 0.045, o1, o1 + 0.006, 0x6d6c64);
        else H.mb(f, t - 0.26, t + 0.26, y + 0.05, y + 0.33, o1, o1 + 0.004, 0x8a887e);
        for (const s of lite ? [] : [-1, 1]) H.tubeF(f, [t + s * 0.22, y - 0.3, SK], [t + s * 0.22, y + 0.01, o1 - 0.06], 0.012, 0x4a4c4a, 4);
      }

      // ---- THE BACK DOOR ------------------------------------------------------------------------------
      if (yard) {
        const f = back, t = yardT, c = H.pick(0xd00f, [0x4a5550, 0x5a4a3c, 0x3f4a55, 0x6a3a30]), y0 = H.DECK, y1 = 2.2;
        H.mb(f, t - 0.56, t + 0.56, y0, y1 + 0.1, SK, SK + 0.068, HP.shade(c, 0.7)); H.mb(f, t - 0.47, t + 0.47, y0 + 0.01, y1, SK + 0.068, SK + 0.08, c);      // (proud of the plinth, which is 0.06)
        for (const q of [[0.18, 0.95], [1.1, 1.95]]) H.mb(f, t - 0.34, t + 0.34, y0 + q[0], y0 + q[1], SK + 0.08, SK + 0.088, HP.shade(c, 0.88));
        H.mb(f, t + 0.36, t + 0.42, 1.05, 1.17, SK + 0.08, SK + 0.138, 0xb0aea4);
        H.fb(f, t - 0.75, t + 0.75, -0.3, y0, 0, Math.min(0.9, room(f) - 0.05), CEMENT); H.platF(f, t - 0.75, t + 0.75, 0, Math.min(0.9, room(f) - 0.05), y0);
        H.fb(f, t - 0.7, t + 0.7, y1 + 0.28, y1 + 0.34, SK - 0.01, Math.min(0.62, room(f) - 0.05), 0x55524c);
        H.fix(f, "bulkhead", t + 0.95, 2.05, SK);
        H.busy.push({ s: f.s, t0: t - 1.15, t1: t + 1.2, y0: 0, y1: 2.6 });
        // (spec.court: whoever raised this house found so many metres free behind it)
        if (H.free && ctx.group && spec && spec.court > 1.6 && CBZ.propMaterial) {
          const at = function (tt, a) { const p = H.pt(f, tt, a); return [p.x, p.z]; }, L = CBZ.flatCourt({ w: f.span, d: spec.court, door: t, h: function (k) { return H.hash(0xd200 + k * 13); }, lite: lite });
          const g = CBZ.flatCourt.geometry(L, at, 0.12, f.horiz ? (f.out > 0 ? 0 : Math.PI) : f.out * Math.PI / 2);
          if (g) { const m = new window.THREE.Mesh(g, CBZ.propMaterial()); m.name = "flat-court"; m._cbzExterior = true; m.receiveShadow = true; m.castShadow = !lite; ctx.group.add(m); }
          for (const q of L) if (q.s) H.solidF(f, q.t - q.s[0], q.t + q.s[0], 0, q.s[2], q.a - q.s[1], q.a + q.s[1]);
        }
      }
      H.downpipes(SK, { y: rTop - 0.36, col: is("render") ? HP.shade(stone, 0.8) : 0x4d5150 });
      if (!grid) H.utilities(SK);
    },
  });
})();
