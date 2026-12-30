/* ============================================================
   city/facades/desertmod.js — "Desert Modern": the Palm Springs house,
   1946-1970.

   WHAT IT IS (the references: visitpalmsprings.com "Exploring Desert
   Modernism", Wikipedia "Palm Springs School of Architecture",
   out.com "3 Houses in Palm Springs That Perfectly Define Desert
   Modernism", perchplans.com Palm Springs Desert Modernism):
     • a FLAT roof on a thin, deep FASCIA that CANTILEVERS well past the
       walls to shade the glass — or a BUTTERFLY roof (two slopes falling
       inward to a valley)
     • WALLS OF GLASS on slim dark steel/aluminium, CLERESTORY bands under the
       roof on the private faces
     • BREEZE-BLOCK (shadow block) screen walls in front of the glass
     • a feature wall of STACKED STONE or slump block
     • a white / sand palette and ONE bold accent: an orange, turquoise or
       yellow front door
     • a deep flat entry canopy, a low planter wall

   Built with the one carpentry in city/facades/house_parts.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const WHITE = [0xece9e2, 0xe3ded2, 0xd9d4c8, 0xe8e0cf];
  const STONE = [0x9a8f80, 0x8a7f72, 0xa89c88];
  const ACCENT = [0xd07a32, 0x2f7f86, 0xd9b23a, 0xc4573a, 0x5f8a4a];
  const STEEL = 0x2a2c2e;

  CBZ.registerFacade("desertmod", {
    label: "Desert Modern",
    structure: "steel",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 3,
    build: function (ctx, F, spec) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      const H = HP.begin(ctx, F);
      const FH = H.FH, ST = H.ST, rTop = H.rTop, df = H.df, S = df.span;
      const white = H.aged(H.pick(0xde01, WHITE), 0.8), whiteD = HP.shade(white, 0.86);
      const stone = H.pick(0xde02, STONE);
      const accent = spec && spec.accent != null ? spec.accent : H.pick(0xde03, ACCENT);
      const butterfly = spec && spec.roof ? spec.roof === "butterfly" : H.hash(0xde04) < 0.4;
      const SK = 0.05;
      const sS = H.sign(0xde05);
      const stoneT0 = sS > 0 ? H.DOOR_CLEAR - 0.2 : -S / 2 - SK, stoneT1 = sS > 0 ? S / 2 + SK : -H.DOOR_CLEAR + 0.2;
      const screenOn = !ctx.grid && !H.noDoor && S >= 9;

      H.publish({ body: white, trim: white, roof: white, flat: true, wear: H.wear, mat: "stucco" });

      // ---- THE OPENINGS: glass walls to the street (on the non-stone side), clerestories elsewhere
      const holes = [];
      const dh = H.doorHole();
      if (dh) holes.push(dh);
      for (const f of H.faces) {
        const front = f.s === df.s;
        for (let k = 0; k < ST; k++) {
          const topK = k === ST - 1;
          const row = front
            ? H.row(f, k, { per: 3.2, w: 2.6, sill: 0.6, head: 2.72, margin: 0.6,
                skip: function (t, w) { return k === 0 && t + w / 2 > stoneT0 && t - w / 2 < stoneT1; } })
            : (topK && f.s !== (df.s ^ 1)
              ? H.row(f, k, { per: 4.0, w: 3.0, sill: 2.05, head: 2.72, margin: 0.6 })
              : H.row(f, k, { per: 3.2, w: 2.2, sill: 0.6, head: 2.72, margin: 0.8 }));
          for (const op of row) holes.push(op);
        }
      }
      // the stone feature wall's own clerestory, so the face still has its glass
      holes.push(H.win(df, 0, (stoneT0 + stoneT1) / 2, Math.max(0.8, (stoneT1 - stoneT0) - 1.4), 2.1, 2.72));
      H.hang(holes);

      // ---- THE WALLS ----------------------------------------------------------------------------
      const roofY = rTop + H.PP + 0.3;                         // the fascia's top
      const fT = 0.36;                                          // the fascia's depth
      H.skinAll(0.12, roofY - fT, holes, white, SK, { mat: "stucco", foot: true, eave: true });
      H.belt(-0.3, 0.12, holes, SK + 0.02, 0xbab4a6);
      // split-faced stone on part of the street face, out from the render by its own thickness, a cap where it stops
      H.skin(df, -0.05, roofY - fT - 0.01, holes, stone, SK + 0.08, { t0: stoneT0, t1: stoneT1, mat: "stone", o0: SK, foot: true, eave: true });

      // ---- WINDOWS: a slim steel reveal and a sill; the frames are the host's ------------------
      for (const op of holes) {
        if (op.door) continue;
        const o = op.s === df.s && op.t1 > stoneT0 && op.t0 < stoneT1 ? SK + 0.08 : SK;
        H.fb(op.f, op.t0 - 0.04, op.t1 + 0.04, op.y0 - 0.055, op.y0 - 0.012, SK - 0.01, o + 0.05, STEEL);
        H.mb(op.f, op.t0 - 0.025, op.t0 + 0.003, op.y0 - 0.012, op.y1 + 0.025, o - 0.02, o + 0.018, STEEL);
        H.mb(op.f, op.t1 - 0.003, op.t1 + 0.025, op.y0 - 0.012, op.y1 + 0.025, o - 0.02, o + 0.018, STEEL);
        H.mb(op.f, op.t0, op.t1, op.y1 - 0.003, op.y1 + 0.025, o - 0.02, o + 0.018, STEEL);
        // an eyebrow over a window the roof does not shade
        if (op.k < ST - 1 && op.f.s !== (df.s ^ 1) && op.t1 - op.t0 > 1.2) H.mb(op.f, op.t0 - 0.2, op.t1 + 0.2, op.y1 + 0.12, op.y1 + 0.2, SK, SK + 0.5, white);
      }

      // ---- THE ROOF: a thin cantilevered plate, or a butterfly ------------------------------------
      const ov = HP.clamp(H.unit * 0.075, 0.7, 1.1);
      if (!butterfly) {
        H.slab(roofY, fT, ov, white, null, whiteD);
        H.ab(-H.W / 2 - ov + 0.05, H.W / 2 + ov - 0.05, roofY, roofY + 0.04, -H.D / 2 - ov + 0.05, H.D / 2 + ov - 0.05, 0xb9b3a6);
        // the metal edge that holds the gravel, a drip under it; what stands on a flat roof in the desert
        for (const f of H.faces) {
          const e = f.span / 2 + ov;
          H.mb(f, -e, e, roofY - 0.05, roofY + 0.09, ov, ov + 0.022, STEEL);
          H.mb(f, -e, e, roofY - fT - 0.02, roofY - fT + 0.03, ov - 0.05, ov + 0.012, whiteD);
        }
        if (H.free && !ctx.lite) {
          const u = H.sign(0xde06) * H.W * 0.2, z = -df.out * H.D * 0.18, g = 0xbdb8a8;
          H.mesh.box(u - 0.55, u + 0.55, roofY + 0.14, roofY + 0.95, z - 0.5, z + 0.5, g, "y-");
          H.mesh.box(u - 0.6, u + 0.6, roofY + 0.04, roofY + 0.14, z - 0.55, z + 0.55, 0x6b665c, "y-");
          for (let i = 0; i < 5; i++) H.mesh.box(u - 0.48, u + 0.48, roofY + 0.24 + i * 0.13, roofY + 0.3 + i * 0.13, z - 0.51, z + 0.51, HP.shade(g, 0.55), "y-y+x-x+");
          H.mesh.tube([-u, roofY, z], [-u, roofY + 0.5, z], 0.055, 0.055, 0xb9b7ae, 6, 0.4);
        }
      } else {
        // two sheds falling to a valley over the centre line, ridge parallel to the street
        const axis = df.horiz ? "x" : "z";
        const C = (axis === "x" ? H.D : H.W) / 2;
        const half = function (sg) {
          const rect = axis === "x" ? { x0: -H.W / 2, x1: H.W / 2, z0: sg < 0 ? -C : 0, z1: sg < 0 ? 0 : C }
                                    : { x0: sg < 0 ? -C : 0, x1: sg < 0 ? 0 : C, z0: -H.D / 2, z1: H.D / 2 };
          H.roof({ kind: "shed", axis: axis, rect: rect, base: roofY - fT, pitch: 0.12, step: 0.08, eave: 0.0, rake: ov * 0.6, back: ov,
            roof: white, roof2: HP.shade(white, 0.95), soffit: null, fascia: null, flipShed: sg > 0, mat: "seam" });
          // the soffit under the high, oversailing edge
          const so = axis === "x" ? { x0: -H.W / 2 - ov * 0.6, x1: H.W / 2 + ov * 0.6, z0: sg < 0 ? -C - ov : C, z1: sg < 0 ? -C : C + ov } : { x0: sg < 0 ? -C - ov : C, x1: sg < 0 ? -C : C + ov, z0: -H.D / 2 - ov * 0.6, z1: H.D / 2 + ov * 0.6 };
          H.ab(so.x0, so.x1, roofY - fT - 0.03, roofY - fT, so.z0, so.z1, whiteD);
        };
        half(-1); half(1);
        // the valley's scupper at each gable end
        for (const f of H.faces) if ((axis === "x") !== f.horiz) H.fb(f, -0.2, 0.2, roofY - fT - 0.25, roofY - fT, 0, ov + 0.3, STEEL);
        H.skinAll(roofY - fT, roofY - fT + 0.02, [], white, SK);
      }

      // ---- THE BREEZE-BLOCK SCREEN shades the stone garden below the clerestory ------------
      if (screenOn) {
        const a = stoneT0 + .55, b = stoneT1 - .55;
        if (b - a > 1.6) {
          const o0 = 1.0, o1 = 1.2, y1 = Math.min(1.8, FH - 0.6), cell = 0.3;
          H.fb(df, a, b, -0.3, 0.1, o0 - 0.05, o1 + 0.05, whiteD);
          for (let t = a; t <= b + 0.001; t += cell) H.fb(df, t - 0.03, t + 0.03, 0.1, y1, o0, o1, white);
          for (let y = 0.1 + cell; y <= y1 + 0.001; y += cell) H.fb(df, a - 0.03, b + 0.03, y - 0.03, y + 0.03, o0, o1, white);
          H.solidF(df, a, b, 0.1, y1, o0, o1);
          H.fb(df, a - 0.06, b + 0.06, y1 + 0.03, y1 + 0.09, o0 - 0.04, o1 + 0.04, whiteD);
        }
      }

      // ---- THE ENTRANCE: an accent door under a deep flat canopy ---------------------------------
      H.doorColour(accent);
      if (!H.noDoor && !H.driveIn) {
        const cy = Math.min(FH - 0.3, 2.85), cw = H.doorW + 2.4, cd = 2.0;
        H.fb(df, -cw / 2, cw / 2, cy, cy + 0.2, 0, cd, white);
        H.fb(df, -cw / 2 + 0.25, -cw / 2 + 0.33, H.DECK, cy, cd - 0.3, cd - 0.22, STEEL);
        H.solidF(df, -cw / 2 + 0.25, -cw / 2 + 0.33, H.DECK, cy, cd - 0.3, cd - 0.22);
        H.fix(df, "downlight", 0, cy, cd * 0.5);
        H.fb(df, -cw / 2, cw / 2, -0.3, H.DECK, 0, cd, 0xb8b2a4);
        H.platF(df, -cw / 2, cw / 2, 0, cd, H.DECK);
        // a low planter wall off the canopy, with something green in it
        H.fb(df, cw / 2 + 0.2, cw / 2 + 2.4, -0.3, 0.55, 1.4, 1.75, stone);
        if (H.free) {
          H.mb(df, cw / 2 + 0.24, cw / 2 + 2.36, 0.55, 0.56, 1.44, 1.71, 0x9a8a6c);
          // agaves: a star of blades
          for (let i = 0; i < 3; i++) {
            const t = cw / 2 + 0.62 + i * 0.68, g = i % 2 ? 0x6f8a6a : 0x5d7a4a;
            for (let k = 0; k < 7; k++) { const a = k * 0.8976 + i, l = 0.26 + 0.08 * ((k + i) % 3); H.mesh.tube(H.at(df, t, 0.55, 1.575), H.at(df, t + Math.cos(a) * l, 0.72 + 0.16 * ((k * 3 + i) % 4) / 2, 1.575 + Math.sin(a) * l * 0.8), 0.045, 0.004, HP.shade(g, 0.85 + 0.07 * (k % 4)), 4); }
          }
        } else H.fb(df, cw / 2 + 0.3, cw / 2 + 2.3, 0.55, 0.85, 1.45, 1.7, 0x5d6b3a);
        H.busy.push({ s: df.s, t0: cw / 2 + 0.2, t1: cw / 2 + 2.4, y0: 0, y1: 1 });
        H.doorstep(SK, { side: -sS, clear: 0.3, y: H.DECK, potClear: 0.55 });
      }
      H.utilities(SK);
    },
  });
})();
