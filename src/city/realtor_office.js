/* ============================================================
   city/realtor_office.js — KEYSTONE REALTY: an estate agency, not a hall.

   The estate agent's ground floor was its whole 22 m shell with the generic
   brown shop counter against the far wall, two slab "desks" pushed to the
   side walls, three grey cubes on a board for a scale model and a glowing
   green slab for a listings board. It is now the office an agent would
   fit out:

     THE SALES FLOOR, the front nine metres, open to the street:
       - listing cards hung on cable displays behind the shop glass;
       - a reception counter facing the door, the agent and the
         receptionist behind it;
       - a waiting sofa, coffee table and armchairs on one side, with the
         development's scale model (plinth, baseboard, streets, buildings
         with roofs, trees, an acrylic cover) and a wall of framed listings;
       - four agents' desks with a client chair each on the other side;
       - one of the agency's own FOR SALE boards on its post, a SOLD rider
         on top (the same board city/plots.js stands at the kerb).
     A WALL, and behind it what the staff need:
       - a glazed closing room behind reception, table for eight;
       - a hall either side through a cased opening: the building's lift is
         on one, its stair at the end of the other;
       - a corridor behind the closing room, and off it the principal's
         office, the staff kitchen and the file store, each with a door.

   CBZ.realtorPlan(b) is the plan, a pure function of the shell record in
   the door's own frame (u along the door wall, v into the building from
   the wall's outer face: the frame city/gunstore.js CBZ.gunShopPlan and
   the fit-out use). city/buildings.js asks it for the counter and the
   agent's spot before it would stand the generic counter; its interior
   dresser then calls CBZ.realtorOffice.furnish(b) for everything else.

   Walls and the bodies of solid things are the shell's own boxes (b.lbox:
   they batch and collide with the building). Detail is one merged store
   fixture kit (city/gunstore.js CBZ.storeFixtureKit) and every printed
   thing (cards, boards, lettering) is one painted sheet: about six draw
   calls for the lot. Seats are city/furniture.js pieces.

   A shell too small for rooms gets the sales floor only. A town's estate
   agent (city/towngen.js stands its own counter) gets the displays, the
   listings and a desk round that counter.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const T = 0.14;                       // partition thickness
  const C = {
    wall: 0xece8de, green: 0x1f4a41, oak: 0xb08a5a, oakD: 0x8f6c42, char: 0x2b2f33, dark: 0x1b1d21,
    steel: 0xb4b8bd, white: 0xf4f1e8, stone: 0xeeeae2, red: 0xc8202b, brass: 0xb8963e, grass: 0x6f9a57,
    cab: 0xe7e3d9,
  };

  function groundTop(b) { return (b && Array.isArray(b.floorTops) && b.floorTops[0] != null) ? b.floorTops[0] : 0.14; }
  // the floor a customer stands on: the fit-out's finished floor (city/fitout.js)
  function floorY(b) { return groundTop(b) + (CBZ.INTERIOR_FINISH != null ? CBZ.INTERIOR_FINISH : 0.008) + 0.004; }

  /* ==========================================================================
     THE PLAN
     ========================================================================== */
  function plan(b) {
    const dr = b && b.localDoor;
    if (!dr || dr.nx == null || !(b.w > 0) || !(b.d > 0)) return null;
    const inx = dr.nx, inz = dr.nz, tx = -inz, tz = inx;
    const along = Math.abs(inx) > 0.5;
    const halfIn = (along ? b.w : b.d) / 2, halfTan = (along ? b.d : b.w) / 2;
    const wt = b.wt != null ? b.wt : 0.4;
    const Ti = halfTan - wt, V0 = wt, Bi = 2 * halfIn - wt, DI = Bi - V0;
    if (Math.abs(dr.x * tx + dr.z * tz) > 0.8) return null;       // drawn about a door in the middle of its wall
    if (2 * Ti < 8.5 || DI < 8.5) return null;
    const lx = function (u, v) { return inx * (v - halfIn) + tx * u; };
    const lz = function (u, v) { return inz * (v - halfIn) + tz * u; };
    // the yaw of a thing whose front faces the plan direction (du, dv)
    const yaw = function (du, dv) { return Math.atan2(tx * du + inx * dv, tz * du + inz * dv); };
    const toPlan = function (r) {
      const ua = r.x0 * tx + r.z0 * tz, ub = r.x1 * tx + r.z1 * tz;
      const va = r.x0 * inx + r.z0 * inz + halfIn, vb = r.x1 * inx + r.z1 * inz + halfIn;
      return { u0: Math.min(ua, ub), u1: Math.max(ua, ub), v0: Math.min(va, vb), v1: Math.max(va, vb) };
    };
    const sp = (b.stairPlan && b.stairPlan.rect) ? toPlan(b.stairPlan.rect) : null;
    const s = sp ? ((sp.u0 + sp.u1) / 2 < 0 ? -1 : 1) : 0;       // the side the stair core is on
    const far = s ? -s : 1;                                      // the other side: desks, the principal's office
    const P = { inx: inx, inz: inz, tx: tx, tz: tz, along: along, halfIn: halfIn, halfTan: halfTan, wt: wt,
      Ti: Ti, V0: V0, Bi: Bi, DI: DI, lx: lx, lz: lz, yaw: yaw, toPlan: toPlan, stair: sp, s: s, far: far, full: false };

    // ---- the full office: sales floor, closing room, halls, corridor, back rooms ----
    const vP = Math.min(V0 + 9.0, halfIn - 2.0 - T / 2);         // the wall behind the sales floor
    const vM = Math.max(vP + T + 4.5, halfIn + 2.0 + T / 2);     // the closing room's back wall
    const vR = vM + T + 1.5;                                     // the back rooms' front wall
    const MWh = Math.min(4.6, Ti - 5.7);                         // closing room half width (wall centres)
    // the stair core's own wall, and mine just outside it
    const uS = sp ? (s < 0 ? sp.u1 + T / 2 + 0.02 : sp.u0 - T / 2 - 0.02) : null;
    let full = 2 * Ti >= 19 && DI >= 19 && vP - V0 >= 7 && Bi - (vR + T / 2) >= 4.2 && MWh >= 3.6;
    if (full && sp && (Math.abs(uS) < MWh + 1.4 || sp.v0 < halfIn + 2.0)) full = false;
    if (full) {
      P.full = true; P.vP = vP; P.vM = vM; P.vR = vR; P.MWh = MWh; P.uS = uS;
      P.archC = MWh + 0.55 + 0.8; P.archW = 1.6;                 // the cased openings into the halls (|u| centre)
      P.vDesk = vP - 2.9;
      // the back rooms, from the stair side (or the near wall) to the far wall
      const edge = sp ? uS + far * T / 2 : -far * Ti;            // their first wall face
      const Wq = Math.abs(far * Ti - edge);
      const widths = Wq >= 14.2 ? [["store", 4.4], ["kitchen", 5.1]] : Wq >= 9.4 ? [["kitchen", 4.6]] : [];
      let q = 0;
      const rooms = [];
      for (let i = 0; i < widths.length; i++) { rooms.push({ kind: widths[i][0], q0: q, q1: q + widths[i][1] }); q += widths[i][1] + T; }
      rooms.push({ kind: "office", q0: q, q1: Wq });
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i], a = edge + far * r.q0, c = edge + far * r.q1;
        r.lo = Math.min(a, c); r.hi = Math.max(a, c); r.c = (a + c) / 2; r.w = r.q1 - r.q0;
        r.div = i + 1 < rooms.length ? edge + far * (r.q1 + T / 2) : null;     // the wall to the next room
        // its door: the middle of a small room; the end of the office nearest the corridor's middle
        r.door = r.kind === "office" ? a + far * 1.0 : r.c;
      }
      P.rooms = rooms;
    } else {
      // the sales floor only: reception toward the back, like any counter
      P.vDesk = Math.max(V0 + 4.6, Bi - 3.0);
    }
    return P;
  }

  /* city/buildings.js asks this before it stands a counter: where the agent's
     counter is and where he stands. The plan stays on the shell record for
     furnish(). The receptionist every company office posts by its door
     (city/citystaff.js) is told to stand at this counter instead of at a box
     of her own. */
  CBZ.realtorPlan = function (b) {
    const P = plan(b);
    if (!P) return null;
    const RL = P.full ? 3.4 : Math.min(3.0, 2 * P.Ti - 4.2), RD = 0.78;
    let cu = 0;
    const cv = P.vDesk;
    let box = { ccx: P.lx(cu, cv), ccz: P.lz(cu, cv), cw: P.along ? RD : RL, cd: P.along ? RL : RD };
    // a small shell: slide the counter clear of the stair core like any shop's
    if (!P.full && CBZ.cityFitCounter) {
      box = CBZ.cityFitCounter(b, P.inx, box.ccx, box.ccz, box.cw, box.cd);
      cu = box.ccx * P.tx + box.ccz * P.tz;
    }
    P.desk = { u: cu, v: cv, L: P.along ? box.cd : box.cw, D: RD };
    const two = P.desk.L >= 2.9;                                  // room for two behind it
    const vu = cu - (two ? 0.85 * P.far : 0), vv = cv + RD / 2 + 0.55;
    const face = P.yaw(0, -1);
    b._realtorPlan = P;
    if (two) {
      b._frontDesk = true;                                        // citystaff.js: no box desk by the door
      b.frontDeskPost = { x: (b.ox || 0) + P.lx(cu + 0.85 * P.far, vv), z: (b.oz || 0) + P.lz(cu + 0.85 * P.far, vv), face: face };
    }
    return { counterBox: box, vendor: { x: P.lx(vu, vv), z: P.lz(vu, vv), face: face } };
  };

  /* ==========================================================================
     PRINT: every card, board and line of lettering is one painted sheet
     ========================================================================== */
  const SP = 1024;
  const CELL = {
    card0: [0, 0, 256, 180], card1: [256, 0, 256, 180], card2: [512, 0, 256, 180], card3: [768, 0, 256, 180],
    card4: [0, 180, 256, 180], card5: [256, 180, 256, 180], card6: [512, 180, 256, 180], card7: [768, 180, 256, 180],
    brand: [0, 360, 1024, 128],
    sale: [0, 488, 384, 264], map: [384, 488, 384, 264],
    sold: [768, 488, 256, 64], header: [0, 752, 512, 64], plaque: [512, 752, 256, 64],
    sold2: [768, 552, 256, 200],
    cert0: [0, 816, 160, 208], cert1: [160, 816, 160, 208], blue: [320, 816, 288, 208],
    leaflet: [608, 816, 104, 208], notice: [712, 816, 312, 208], logo: [768, 752, 256, 64],
  };
  const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
  function fit(g, text, maxW, px, weight) {
    do { g.font = (weight || "700") + " " + px + "px " + FONT; px -= 1; } while (px > 7 && g.measureText(text).width > maxW);
  }
  const LIST = [
    ["$105,000", "2 BED  1 BATH", "14 ELM STREET", 0], ["$248,500", "3 BED  2 BATH", "9 HARBOUR ROW", 1],
    ["$1,150,000", "PENTHOUSE  3 BED", "MERIDIAN TOWER", 2], ["$389,000", "4 BED  3 BATH", "22 LAUREL DRIVE", 3],
    ["$172,000", "2 BED  2 BATH", "6 CANAL WALK", 1], ["$96,500", "1 BED  1 BATH", "31 MILL LANE", 0],
    ["$640,000", "5 BED  4 BATH", "3 CREST VIEW", 3], ["$215,000", "LOFT  2 BED", "KEYSTONE HEIGHTS", 2],
  ];
  function house(g, w, h, kind, i) {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, ["#8fbde0", "#a9c9e6", "#7fb0dc", "#f0c9a0"][i % 4]); sky.addColorStop(1, "#e4eef5");
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffffff"; g.globalAlpha = 0.7;
    g.beginPath(); g.ellipse(w * (0.2 + 0.1 * (i % 3)), h * 0.2, w * 0.11, h * 0.07, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(w * 0.72, h * 0.14, w * 0.14, h * 0.06, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
    g.fillStyle = ["#6f9a57", "#7fa35b", "#5f8a50", "#86a862"][i % 4]; g.fillRect(0, h * 0.78, w, h * 0.22);
    const wall = ["#f1ece0", "#d9c3a3", "#e3e7ea", "#f4f1e8"][(i >> 1) % 4], roof = ["#8a4b38", "#4d535b", "#7a3b2e", "#3d4248"][i % 4];
    const win = "#34506b";
    if (kind === 0) {                                    // a house with a gable
      const x0 = w * 0.24, x1 = w * 0.76, y0 = h * 0.46, y1 = h * 0.82;
      g.fillStyle = wall; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.fillStyle = roof; g.beginPath(); g.moveTo(x0 - w * 0.04, y0); g.lineTo(w * 0.5, h * 0.2); g.lineTo(x1 + w * 0.04, y0); g.closePath(); g.fill();
      g.fillRect(w * 0.62, h * 0.22, w * 0.05, h * 0.14);
      g.fillStyle = win; g.fillRect(w * 0.3, h * 0.54, w * 0.1, h * 0.12); g.fillRect(w * 0.6, h * 0.54, w * 0.1, h * 0.12);
      g.fillStyle = "#7a2f25"; g.fillRect(w * 0.46, h * 0.6, w * 0.08, h * 0.22);
    } else if (kind === 1) {                             // a terrace
      for (let n = 0; n < 3; n++) {
        const x0 = w * (0.12 + n * 0.26), ww = w * 0.25;
        g.fillStyle = n === 1 ? wall : "#cdb08c"; g.fillRect(x0, h * 0.36, ww, h * 0.46);
        g.fillStyle = roof; g.fillRect(x0 - 2, h * 0.31, ww + 4, h * 0.06);
        g.fillStyle = win; for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) g.fillRect(x0 + ww * (0.16 + c * 0.46), h * (0.42 + r * 0.17), ww * 0.22, h * 0.1);
        g.fillStyle = "#2d3a2f"; g.fillRect(x0 + ww * 0.4, h * 0.7, ww * 0.2, h * 0.12);
      }
    } else if (kind === 2) {                             // a tower
      const x0 = w * 0.36, ww = w * 0.28;
      g.fillStyle = "#9aa6b0"; g.fillRect(w * 0.1, h * 0.5, w * 0.22, h * 0.32); g.fillRect(w * 0.7, h * 0.42, w * 0.2, h * 0.4);
      g.fillStyle = "#dfe5ea"; g.fillRect(x0, h * 0.08, ww, h * 0.74);
      g.fillStyle = win; for (let r = 0; r < 11; r++) g.fillRect(x0 + 3, h * (0.11 + r * 0.063), ww - 6, h * 0.035);
      g.fillStyle = "#b8bcc0"; g.fillRect(x0 + ww * 0.3, h * 0.03, ww * 0.4, h * 0.05);
    } else {                                             // a modern villa
      g.fillStyle = wall; g.fillRect(w * 0.14, h * 0.5, w * 0.56, h * 0.32);
      g.fillStyle = "#c9b59a"; g.fillRect(w * 0.4, h * 0.3, w * 0.46, h * 0.24);
      g.fillStyle = "#3d4248"; g.fillRect(w * 0.12, h * 0.47, w * 0.6, h * 0.035); g.fillRect(w * 0.38, h * 0.27, w * 0.5, h * 0.035);
      g.fillStyle = win; g.fillRect(w * 0.44, h * 0.35, w * 0.38, h * 0.14); g.fillRect(w * 0.18, h * 0.56, w * 0.3, h * 0.2);
      g.fillStyle = "#4f86a8"; g.fillRect(w * 0.72, h * 0.8, w * 0.22, h * 0.07);
    }
    g.fillStyle = "#3f6b3a";
    g.beginPath(); g.ellipse(w * 0.09, h * 0.7, w * 0.07, h * 0.13, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(w * 0.93, h * 0.72, w * 0.06, h * 0.11, 0, 0, Math.PI * 2); g.fill();
  }
  function paintCard(g, w, h, i) {
    const L = LIST[i], ph = Math.round(h * 0.64);
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); g.rect(6, 6, w - 12, ph - 6); g.clip(); g.translate(6, 6); house(g, w - 12, ph - 6, L[3], i); g.restore();
    const tag = i === 5 ? "SOLD" : i === 2 ? "NEW" : "FOR SALE";
    g.fillStyle = "#c8202b"; g.fillRect(6, 6, tag.length * 9 + 14, 20);
    g.fillStyle = "#ffffff"; g.textAlign = "left"; g.textBaseline = "middle"; g.font = "800 13px " + FONT; g.fillText(tag, 13, 17);
    g.fillStyle = "#1b1d21"; fit(g, L[0], w * 0.56, 27, "800"); g.fillText(L[0], 10, ph + 20);
    g.fillStyle = "#4a5058"; g.font = "600 11px " + FONT; g.fillText(L[1], 10, ph + 41);
    g.fillStyle = "#1b1d21"; g.font = "700 11px " + FONT; g.fillText(L[2], 10, ph + 55);
    g.textAlign = "right"; g.fillStyle = "#c8202b"; g.font = "800 10px " + FONT; g.fillText("KEYSTONE", w - 10, ph + 41);
    g.fillStyle = "#3a3f46"; g.fillText("REALTY", w - 10, ph + 54);
    g.fillStyle = "#c8202b"; g.fillRect(w * 0.6, ph + 12, w * 0.4 - 10, 3);
  }
  // the keystone of an arch, the agency's mark
  function keystone(g, cx, cy, r, col) {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(cx - r * 0.75, cy - r); g.lineTo(cx + r * 0.75, cy - r); g.lineTo(cx + r * 0.45, cy + r); g.lineTo(cx - r * 0.45, cy + r); g.closePath(); g.fill();
  }
  function paintSheet(g) {
    const put = function (name, fn) {
      const c = CELL[name];
      g.save(); g.beginPath(); g.rect(c[0], c[1], c[2], c[3]); g.clip(); g.translate(c[0], c[1]);
      try { fn(c[2], c[3]); } catch (e) { console.error("[realtor print]", name, e); }
      g.restore();
    };
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, SP, SP);
    for (let i = 0; i < 8; i++) put("card" + i, function (w, h) { paintCard(g, w, h, i); });
    put("brand", function (w, h) {
      g.fillStyle = "#1f4a41"; g.fillRect(0, 0, w, h);
      keystone(g, h * 0.95, h * 0.5, h * 0.3, "#d9b866");
      g.fillStyle = "#f4f1e8"; g.textAlign = "left"; g.textBaseline = "middle";
      g.font = "800 76px " + FONT; g.fillText("KEYSTONE", h * 1.5, h * 0.53);
      const x1 = h * 1.5 + g.measureText("KEYSTONE").width + 26;
      g.fillStyle = "#d9b866"; g.font = "400 76px " + FONT; g.fillText("REALTY", x1, h * 0.53);
    });
    put("logo", function (w, h) {
      g.fillStyle = "#1f4a41"; g.fillRect(0, 0, w, h);
      keystone(g, h * 0.7, h * 0.5, h * 0.28, "#d9b866");
      g.fillStyle = "#f4f1e8"; g.textAlign = "left"; g.textBaseline = "middle";
      fit(g, "KEYSTONE REALTY", w - h * 1.2 - 12, 22, "800"); g.fillText("KEYSTONE REALTY", h * 1.2, h * 0.54);
    });
    put("sale", function (w, h) {                        // the kerb board (city/plots.js paints the same one)
      g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#c8202b"; g.fillRect(0, 0, w, h * 0.34);
      g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "bold " + Math.round(h * 0.22) + "px Arial, Helvetica, sans-serif"; g.fillText("FOR SALE", w / 2, h * 0.18);
      g.fillStyle = "#1b1d21"; g.font = "bold " + Math.round(h * 0.17) + "px Arial, Helvetica, sans-serif"; g.fillText("ASK INSIDE", w / 2, h * 0.56);
      g.fillStyle = "#c8202b"; g.fillRect(w * 0.08, h * 0.74, w * 0.84, 3);
      g.fillStyle = "#3a3f46"; g.font = "bold " + Math.round(h * 0.1) + "px Arial, Helvetica, sans-serif"; g.fillText("KEYSTONE REALTY", w / 2, h * 0.86);
      g.strokeStyle = "#1b1d21"; g.lineWidth = 5; g.strokeRect(3, 3, w - 6, h - 6);
    });
    put("sold", function (w, h) {
      g.fillStyle = "#c8202b"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "bold 46px Arial, Helvetica, sans-serif"; g.fillText("SOLD", w / 2, h * 0.54);
    });
    put("sold2", function (w, h) {                       // a board in the store, sold side out
      g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#c8202b"; g.fillRect(0, 0, w, h * 0.72);
      g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "bold 78px Arial, Helvetica, sans-serif"; g.fillText("SOLD", w / 2, h * 0.38);
      g.fillStyle = "#3a3f46"; g.font = "bold 19px Arial, Helvetica, sans-serif"; g.fillText("KEYSTONE REALTY", w / 2, h * 0.86);
    });
    put("header", function (w, h) {
      g.fillStyle = "#1f4a41"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#f4f1e8"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "800 40px " + FONT; g.fillText("HOMES FOR SALE", w / 2, h * 0.5);
      g.fillStyle = "#d9b866"; g.fillRect(w * 0.04, h - 7, w * 0.92, 3);
    });
    put("plaque", function (w, h) {
      g.fillStyle = "#b8963e"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#6a5220"; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = "#2a2110"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "800 21px " + FONT; g.fillText("KEYSTONE HEIGHTS", w / 2, h * 0.36);
      g.font = "600 13px " + FONT; g.fillText("MASTERPLAN MODEL  SCALE 1:200", w / 2, h * 0.7);
    });
    put("map", function (w, h) {                         // the listings map
      g.fillStyle = "#ece6d6"; g.fillRect(0, 0, w, h);
      const cols = ["#d9cfb8", "#cfd8c2", "#d6c9bd", "#c9d3d8"];
      for (let j = 0; j < 5; j++) for (let i = 0; i < 8; i++) {
        g.fillStyle = cols[(i * 3 + j * 5) % 4]; g.fillRect(8 + i * 46, 34 + j * 44, 40, 38);
      }
      g.fillStyle = "#a9c4a0"; g.fillRect(8 + 3 * 46, 34 + 2 * 44, 86, 82);
      g.strokeStyle = "#7fa9c9"; g.lineWidth = 12; g.beginPath(); g.moveTo(-5, h * 0.95); g.bezierCurveTo(w * 0.3, h * 0.6, w * 0.6, h * 0.95, w + 5, h * 0.55); g.stroke();
      g.fillStyle = "#1f4a41"; g.fillRect(0, 0, w, 26);
      g.fillStyle = "#f4f1e8"; g.textAlign = "left"; g.textBaseline = "middle"; g.font = "800 15px " + FONT; g.fillText("OUR LISTINGS  DOWNTOWN AND HARBOUR", 10, 14);
      const pins = [[60, 70], [150, 95], [230, 60], [300, 150], [120, 190], [340, 80], [205, 215], [270, 120], [80, 140]];
      for (let i = 0; i < pins.length; i++) {
        g.fillStyle = i % 3 === 2 ? "#1f4a41" : "#c8202b";
        g.beginPath(); g.arc(pins[i][0], pins[i][1], 6, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(pins[i][0], pins[i][1], 2.2, 0, Math.PI * 2); g.fill();
      }
    });
    const cert = function (title, line2, seal) {
      return function (w, h) {
        g.fillStyle = "#f6f1e2"; g.fillRect(0, 0, w, h);
        g.strokeStyle = "#1f4a41"; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 16);
        g.strokeStyle = "#b8963e"; g.lineWidth = 1.5; g.strokeRect(14, 14, w - 28, h - 28);
        g.fillStyle = "#1f4a41"; g.textAlign = "center"; g.textBaseline = "middle";
        fit(g, title, w - 40, 15, "800"); g.fillText(title, w / 2, 44);
        fit(g, line2, w - 40, 11, "600"); g.fillText(line2, w / 2, 62);
        g.fillStyle = "#4a5058"; for (let i = 0; i < 5; i++) g.fillRect(30, 84 + i * 13, (w - 60) * (i === 4 ? 0.55 : 1), 2.5);
        g.fillStyle = seal; g.beginPath(); g.arc(w / 2, h - 46, 18, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#f6f1e2"; g.beginPath(); g.arc(w / 2, h - 46, 11, 0, Math.PI * 2); g.fill();
      };
    };
    put("cert0", cert("LICENSED BROKER", "STATE REAL ESTATE BOARD", "#b8963e"));
    put("cert1", cert("AGENCY OF THE YEAR", "CITY PROPERTY AWARDS", "#c8202b"));
    put("blue", function (w, h) {                        // a floor plan
      g.fillStyle = "#f7f5ee"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#1b1d21"; g.lineWidth = 4; g.strokeRect(26, 30, w - 52, h - 62);
      g.lineWidth = 3; g.beginPath();
      g.moveTo(w * 0.42, 30); g.lineTo(w * 0.42, h * 0.52); g.moveTo(26, h * 0.52); g.lineTo(w * 0.6, h * 0.52);
      g.moveTo(w * 0.68, h * 0.52); g.lineTo(w - 26, h * 0.52); g.moveTo(w * 0.68, h * 0.52); g.lineTo(w * 0.68, h - 32); g.stroke();
      g.fillStyle = "#4a5058"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 11px " + FONT;
      g.fillText("LIVING", w * 0.7, h * 0.3); g.fillText("KITCHEN", w * 0.25, h * 0.3); g.fillText("BED 1", w * 0.38, h * 0.7); g.fillText("BED 2", w * 0.82, h * 0.7);
      g.fillStyle = "#c8202b"; g.textAlign = "left"; g.font = "800 12px " + FONT; g.fillText("KEYSTONE HEIGHTS  TYPE B", 26, 16);
    });
    put("leaflet", function (w, h) {
      g.save(); house(g, w, h * 0.6, 3, 2); g.restore();
      g.fillStyle = "#1f4a41"; g.fillRect(0, h * 0.6, w, h * 0.4);
      g.fillStyle = "#f4f1e8"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "800 14px " + FONT;
      g.fillText("FIND YOUR", w / 2, h * 0.7); g.fillText("NEW HOME", w / 2, h * 0.79);
      g.fillStyle = "#d9b866"; g.font = "700 9px " + FONT; g.fillText("KEYSTONE REALTY", w / 2, h * 0.92);
    });
    put("notice", function (w, h) {                      // the staff notice board: cork and what is pinned to it
      g.fillStyle = "#b98d5c"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? "rgba(90,60,30,0.25)" : "rgba(230,200,150,0.25)"; g.fillRect((i * 97) % w, (i * 53) % h, 3, 2); }
      const sheet = function (x, y, ww, hh, col, rot) {
        g.save(); g.translate(x + ww / 2, y + hh / 2); g.rotate(rot); g.fillStyle = col; g.fillRect(-ww / 2, -hh / 2, ww, hh);
        g.fillStyle = "rgba(40,44,50,0.7)"; for (let i = 0; i < Math.floor(hh / 12) - 1; i++) g.fillRect(-ww / 2 + 6, -hh / 2 + 10 + i * 11, (ww - 12) * (i % 3 === 2 ? 0.6 : 1), 2);
        g.fillStyle = "#c8202b"; g.beginPath(); g.arc(0, -hh / 2 + 5, 3.5, 0, Math.PI * 2); g.fill(); g.restore();
      };
      sheet(14, 16, 84, 110, "#fbfaf6", -0.03); sheet(110, 22, 70, 90, "#f6e7a8", 0.04); sheet(196, 14, 100, 70, "#fbfaf6", 0.02);
      sheet(200, 98, 92, 96, "#dfe9f2", -0.05); sheet(22, 138, 150, 56, "#fbfaf6", 0.02);
    });
  }
  let PRINT = null;
  function printMat() {
    if (PRINT) return PRINT;
    let t;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(SP, SP, paintSheet, { name: "realtor-print" });
    else { const c = document.createElement("canvas"); c.width = c.height = SP; paintSheet(c.getContext("2d")); t = new THREE.CanvasTexture(c); }
    const R = CBZ.renderer;
    if (R && THREE.SRGBColorSpace && R.outputColorSpace === THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    try { t.anisotropy = R && R.capabilities ? Math.min(8, R.capabilities.getMaxAnisotropy()) : 4; } catch (e) {}
    // (a sheet lies half a millimetre over its card or board: from across the
    // street the depth buffer cannot tell the two apart, and the paper won)
    PRINT = new THREE.MeshLambertMaterial({ map: t, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    PRINT._shared = true; t._shared = true;
    return PRINT;
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
  function Sheet() { this.pos = []; this.uv = []; this.nor = []; }
  // a w x h rectangle of a cell, centred at (x, y, z) in kit k's frame, facing its +Z (turned by rx/ry/rz)
  Sheet.prototype.quad = function (k, name, x, y, z, w, h, rx, ry, rz) {
    const c = CELL[name];
    if (!c) return this;
    const u0 = (c[0] + 1) / SP, u1 = (c[0] + c[2] - 1) / SP, v1 = 1 - (c[1] + 1) / SP, v0 = 1 - (c[1] + c[3] - 1) / SP;
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); _p.set(x, y, z);
    _m.compose(_p, _q, _one); _m.premultiply(k.F);
    const Q = [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]];
    _v.set(0, 0, 1).transformDirection(_m);
    const nx = _v.x, ny = _v.y, nz = _v.z;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      _v.set(Q[i][0], Q[i][1], 0).applyMatrix4(_m);
      this.pos.push(_v.x, _v.y, _v.z); this.uv.push(Q[i][2], Q[i][3]); this.nor.push(nx, ny, nz);
    }
    return this;
  };
  Sheet.prototype.build = function (group) {
    if (!this.pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, printMat());
    mesh.name = "realtor-print";
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    group.add(mesh);
    return mesh;
  };

  /* ==========================================================================
     THE PROPS (store fixture kit frames: +X along the thing, +Z its front)
     ========================================================================== */
  // a pitched roof: a triangular prism standing on y, ridge along the frame's X or Z
  function gable(k, x, y, z, len, span, h, col, ridgeX) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 3);
    g.deleteAttribute("normal");                          // the kit then gives it flat faces
    k.push(g, col, "solid", x, y + h / 3, z, -Math.PI / 2, 0, ridgeX ? Math.PI / 2 : 0, span / 1.732, len, h / 1.5);
  }
  function blob(k, x, y, z, r, col, tall) {
    k.push(new THREE.IcosahedronGeometry(1, 0), col, "solid", x, y, z, 0, x * 7.1 + z * 3.3, 0, r, r * (tall || 1.15), r);
  }
  const SCREEN = 0x3b5f7a;                              // a lit screen (unlit paint: mixed darker than it reads)
  // a flat screen on its stand: the lit face looks along the frame's -Z, turned by ry
  function monitor(k, x, y, z, ry, w) {
    w = w || 0.52;
    const h = w * 0.58, c = Math.cos(ry), s = Math.sin(ry);
    k.box(x, y + 0.008, z, 0.22, 0.016, 0.17, C.dark, "gloss", 0, ry);
    k.box(x + 0.03 * s, y + 0.1, z + 0.03 * c, 0.035, 0.19, 0.03, C.char, "metal", 0, ry);
    k.box(x, y + 0.11 + h / 2, z, w, h, 0.028, 0x15171a, "gloss", 0, ry);
    k.box(x - 0.0165 * s, y + 0.11 + h / 2, z - 0.0165 * c, w - 0.03, h - 0.03, 0.004, CBZ.screens ? CBZ.screens.pick(x, z, ["mail", "sheet", "desk", "doc"]) : SCREEN, CBZ.screens ? "screen" : "glow", 0, ry);
  }
  // a framed print hung on a wall: frame, mount, the print (z = 0 is the wall face)
  function framed(k, sh, cell, x, y, w, h, frameCol, kind) {
    k.box(x, y, 0.016, w + 0.07, h + 0.07, 0.032, frameCol == null ? C.dark : frameCol, kind || "solid");
    k.box(x, y, 0.0335, w + 0.012, h + 0.012, 0.004, 0xf7f5ef);
    sh.quad(k, cell, x, y, 0.0362, w, h);
  }
  // a small pot plant on a top
  function potPlant(k, x, y, z, s) {
    s = s || 1;
    k.cyl(x, y + 0.05 * s, z, 0.055 * s, 0.042 * s, 0.1 * s, 0xe9e5db, "gloss");
    k.cyl(x, y + 0.098 * s, z, 0.048 * s, 0.048 * s, 0.008, 0x3b2c20);
    blob(k, x, y + 0.17 * s, z, 0.075 * s, 0x3f7a45, 1.0);
    blob(k, x + 0.04 * s, y + 0.22 * s, z - 0.02 * s, 0.055 * s, 0x5a8f4a, 1.2);
    blob(k, x - 0.045 * s, y + 0.2 * s, z + 0.03 * s, 0.05 * s, 0x2f6338, 1.1);
  }

  // LISTING CARDS ON CABLES behind the shop glass. Frame: centre of the bay on
  // the floor, +Z to the street.
  function displayBay(k, sh, fy, top, nCol, seed) {
    const PITCH = 0.5, W = nCol * PITCH, y0 = fy + 0.016, y1 = top - 0.02;
    k.box(0, y1, 0, W + 0.12, 0.03, 0.05, C.steel, "metal");                 // ceiling rail
    k.box(0, y0, 0, W + 0.12, 0.03, 0.05, C.steel, "metal");                 // floor rail
    for (let i = 0; i <= nCol; i++) {
      const x = -W / 2 + i * PITCH;
      k.cyl(x, (y0 + y1) / 2, 0, 0.004, 0.004, y1 - y0, 0xc9ced3, "metal", 0, 0, 0, 4);
      k.cyl(x, y0 + 0.045, 0, 0.011, 0.011, 0.06, C.steel, "metal", 0, 0, 0, 6);  // the tensioner at its foot
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < nCol; c++) {
      const x = -W / 2 + (c + 0.5) * PITCH, y = fy + 0.84 + r * 0.42;
      k.box(x, y, 0, 0.45, 0.325, 0.008, 0xf4f1e8);                          // the card in its pocket
      k.box(x, y, 0, 0.47, 0.345, 0.004, 0, "glass");                        // the acrylic, a border round it
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.box(x + sx * 0.243, y + sy * 0.13, 0, 0.022, 0.03, 0.02, C.steel, "metal");   // cable clamps
      const n = (seed + r * 3 + c * 5) % 8;
      sh.quad(k, "card" + n, x, y, 0.0045, 0.43, 0.303);                     // to the street
      sh.quad(k, "card" + ((n + 3) % 8), x, y, -0.0045, 0.43, 0.303, 0, Math.PI, 0);   // to the room
    }
  }

  // THE AGENCY'S BOARD on its post (the kerb sign city/plots.js stands outside,
  // here on a floor plate with the SOLD rider on). Frame: the post's foot,
  // +Z to the street; the arm runs to +X.
  function yardSign(k, sh, fy) {
    const W = 0xf4f3ee;
    k.box(0.3, fy + 0.012, 0, 1.0, 0.024, 0.5, 0x3a3e44, "metal");            // floor plate
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(sx * 0.07, fy + 0.03, sz * 0.07, 0.012, 0.012, 0.014, C.steel, "metal");   // its bolts
    k.box(0, fy + 0.06, 0, 0.16, 0.07, 0.16, 0x3a3e44, "metal");              // the shoe the post stands in
    k.box(0, fy + 2.205, 0, 0.13, 0.03, 0.13, W);                             // post cap
    k.cyl(0, fy + 2.25, 0, 0.0, 0.085, 0.07, W, "solid", 0, Math.PI / 4, 0, 4);
    k.box(0.52, fy + 2.02, 0, 1.04, 0.08, 0.08, W);                           // the arm
    k.box(1.045, fy + 2.02, 0, 0.02, 0.1, 0.1, W);
    k.box(0.2, fy + 1.8, 0, 0.5, 0.045, 0.045, W, "solid", 0, 0, Math.PI / 4);   // its brace
    const bx = 0.57, by = fy + 1.5, BW = 0.76, BH = 0.522;
    for (const sx of [-1, 1]) {                                              // eye, two links, eye
      const x = bx + sx * 0.28;
      k.torus(x, fy + 1.955, 0, 0.022, 0.005, C.steel, "metal", 0, Math.PI / 2, 0, null, 10);
      k.torus(x, fy + 1.915, 0, 0.022, 0.005, C.steel, "metal", 0, 0, 0, null, 10);
      k.torus(x, fy + 1.875, 0, 0.022, 0.005, C.steel, "metal", 0, Math.PI / 2, 0, null, 10);
      k.torus(x, fy + 1.835, 0, 0.022, 0.005, C.steel, "metal", 0, 0, 0, null, 10);
      k.torus(x, by + BH / 2 + 0.018, 0, 0.022, 0.005, C.steel, "metal", 0, Math.PI / 2, 0, null, 10);
    }
    k.box(bx, by, 0, BW, BH, 0.02, 0xfbfaf6);                                 // the board
    k.box(bx, by, 0, BW + 0.02, BH + 0.02, 0.012, 0x1b1d21);                  // its edge trim
    sh.quad(k, "sale", bx, by, 0.0105, BW - 0.01, BH - 0.01);
    sh.quad(k, "sale", bx, by, -0.0105, BW - 0.01, BH - 0.01, 0, Math.PI, 0);
    // the SOLD rider, bolted to the top of the arm
    k.box(bx, fy + 2.17, 0, 0.66, 0.165, 0.014, C.red);
    for (const sx of [-1, 1]) k.box(bx + sx * 0.22, fy + 2.075, 0.012, 0.03, 0.05, 0.012, C.steel, "metal");
    sh.quad(k, "sold", bx, fy + 2.17, 0.0075, 0.66, 0.165);
    sh.quad(k, "sold", bx, fy + 2.17, -0.0075, 0.66, 0.165, 0, Math.PI, 0);
  }

  // THE RECEPTION COUNTER. Frame: its centre on the floor, +Z to the door.
  // The body under the worktop is the shell's box (solid); L x D.
  function reception(k, sh, fy, L, D, staff) {
    k.box(0, fy + 0.04, -0.02, L - 0.16, 0.08, D - 0.22, 0x111214);                     // recessed kick
    k.box(0, fy + 0.57, D / 2 - 0.03, L, 0.98, 0.06, C.oak);                           // the public front
    const nb = Math.max(6, Math.round(L / 0.17));
    for (let i = 0; i < nb; i++) {
      const x = -L / 2 + (i + 0.5) * (L / nb);
      if (Math.abs(x) < 0.62) continue;                                                // the name panel sits here
      k.box(x, fy + 0.57, D / 2 + 0.009, L / nb * 0.5, 0.94, 0.018, C.oakD);           // battens
    }
    for (const sx of [-1, 1]) k.box(sx * (L / 2 - 0.02), fy + 0.57, -0.01, 0.04, 0.98, D - 0.02, C.oak);   // end panels
    k.box(0, fy + 0.735, -0.06, L - 0.08, 0.03, D - 0.16, 0xd8d5cd, "gloss");          // the staff worktop
    k.box(0, fy + 0.905, D / 2 - 0.27, L - 0.08, 0.31, 0.02, C.oak);                   // upstand behind the high front
    k.box(0, fy + 1.08, D / 2 - 0.13, L + 0.08, 0.04, 0.36, C.stone, "gloss");         // the transaction top
    k.box(0, fy + 1.054, D / 2 + 0.03, L - 0.2, 0.008, 0.014, 0xffe9c4, "glow");       // light under its lip
    // the name on the front
    k.box(0, fy + 0.62, D / 2 + 0.012, 1.12, 0.28, 0.024, C.green, "gloss");
    k.box(0, fy + 0.62, D / 2 + 0.01, 1.17, 0.33, 0.016, C.brass, "metal");
    sh.quad(k, "logo", 0, fy + 0.62, D / 2 + 0.0245, 1.12, 0.28);
    // cupboards and drawers on the staff side
    const nd = Math.max(3, Math.round(L / 0.6)), dw = (L - 0.14) / nd, zb = -(D - 0.12) / 2 - 0.018;
    for (let i = 0; i < nd; i++) {
      const x = -(L - 0.14) / 2 + (i + 0.5) * dw;
      if (i % 2) {
        for (let j = 0; j < 3; j++) { k.box(x, fy + 0.17 + j * 0.19, zb, dw - 0.014, 0.175, 0.016, 0x3a3f45); k.box(x, fy + 0.22 + j * 0.19, zb - 0.014, 0.14, 0.012, 0.012, C.steel, "metal"); }
      } else {
        k.box(x, fy + 0.4, zb, dw - 0.014, 0.6, 0.016, 0x3a3f45);
        k.box(x + dw / 2 - 0.05, fy + 0.5, zb - 0.014, 0.012, 0.14, 0.012, C.steel, "metal");
      }
    }
    // what is on it: a screen and keyboard to the side of each person, a phone between them
    const top = fy + 0.75;
    for (let i = 0; i < staff.length; i++) {
      const sx = staff[i] < 0 ? -1 : 1, x = staff[i] + sx * 0.5;
      monitor(k, x, top, -0.03, sx * 0.28, 0.5);
      k.box(x - sx * 0.02, top + 0.009, -0.2, 0.4, 0.018, 0.13, 0x24272b);             // keyboard
      k.box(x - sx * 0.3, top + 0.012, -0.2, 0.06, 0.024, 0.1, 0x24272b);              // mouse
      k.box(staff[i], top + 0.004, -0.2, 0.3, 0.008, 0.21, 0xf7f5ef);                  // a contract on the blotter
      k.cyl(staff[i] + 0.2, top + 0.014, -0.2, 0.005, 0.005, 0.14, 0x1a2a55, "solid", Math.PI / 2, 0, 0.4);
    }
    k.box(0, top + 0.02, -0.14, 0.19, 0.04, 0.22, 0x202326);                           // phone
    k.box(-0.055, top + 0.055, -0.14, 0.05, 0.03, 0.2, 0x2b2f33);
    k.box(0.04, top + 0.043, -0.12, 0.08, 0.006, 0.1, SCREEN, "glow");
    // on the transaction top: leaflets in an acrylic holder, a bell, cards, a plant
    const ty = fy + 1.1, tz = D / 2 - 0.13;
    const hx = Math.min(0.62, L / 2 - 0.5);
    k.box(hx, ty + 0.005, tz, 0.25, 0.01, 0.12, 0, "glass");
    k.box(hx, ty + 0.11, tz - 0.035, 0.25, 0.2, 0.005, 0, "glass", -0.22);
    k.box(hx, ty + 0.035, tz + 0.045, 0.25, 0.06, 0.005, 0, "glass");
    k.box(hx, ty + 0.115, tz - 0.015, 0.2, 0.21, 0.03, C.white, "solid", -0.22);
    sh.quad(k, "leaflet", hx - 0.05, ty + 0.118, tz + 0.001, 0.1, 0.2, -0.22);
    sh.quad(k, "leaflet", hx + 0.05, ty + 0.118, tz + 0.001, 0.1, 0.2, -0.22);
    k.cyl(-hx, ty + 0.007, tz, 0.045, 0.05, 0.014, 0x2b2f33, "metal");                 // the bell
    k.sphere(-hx, ty + 0.014, tz, 0.04, C.brass, "metal", 1, 0.75, 1);
    k.cyl(-hx, ty + 0.05, tz, 0.006, 0.006, 0.014, C.steel, "metal");
    k.box(-hx + 0.22, ty + 0.012, tz, 0.11, 0.024, 0.07, 0, "glass");                  // business cards
    k.box(-hx + 0.22, ty + 0.02, tz, 0.09, 0.03, 0.055, C.white);
    potPlant(k, L / 2 - 0.28, ty, tz, 1.25);
  }

  // THE DEVELOPMENT MODEL. Frame: the plinth's centre on the floor, +Z to the
  // door, +X along its length. The plinth is the shell's box (solid).
  function scaleModel(k, sh, fy, L, D) {
    const H0 = 0.86;
    k.box(0, fy + 0.04, 0, L - 0.2, 0.08, D - 0.2, 0x111214);                           // kick
    for (const sz of [-1, 1]) for (let i = 1; i < 3; i++) k.box(-L / 2 + 0.05 + (L - 0.1) * i / 3, fy + 0.47, sz * ((D - 0.1) / 2 + 0.001), 0.008, 0.72, 0.004, 0x15171a);   // panel joints
    for (const sx of [-1, 1]) k.box(sx * ((L - 0.1) / 2 + 0.001), fy + 0.47, 0, 0.004, 0.72, 0.008, 0x15171a);
    k.box(0, fy + H0 + 0.025, 0, L, 0.05, D, C.oak);                                    // the table edge
    k.box(0, fy + H0 + 0.05 + 0.012, 0, L - 0.08, 0.024, D - 0.08, 0x2a2d31);           // the model's own base
    const y = fy + H0 + 0.074, BL = L - 0.1, BD = D - 0.1;
    k.box(0, y + 0.004, 0, BL, 0.008, BD, C.grass);                                     // the land
    const g0 = y + 0.008;
    // the streets: the boulevard down the length, three across it, their footways and centre lines
    const road = 0x4a4d52, walk = 0xc9c7bf;
    const strip = function (x, z, w, d) { k.box(x, g0 + 0.0015, z, w + 0.03, 0.003, d + 0.03, walk); k.box(x, g0 + 0.0025, z, w, 0.005, d, road); };
    const zB = 0.1, XS = [-BL * 0.26, BL * 0.07, BL * 0.33];
    strip(0, zB, BL, 0.09);
    for (let i = 0; i < XS.length; i++) strip(XS[i], 0, 0.07, BD);
    k.box(0, g0 + 0.0026, zB, BL - 0.02, 0.0052, 0.012, road);                          // (the crossings read as road)
    for (let i = 0; i < 16; i++) k.box(-BL / 2 + 0.08 + i * (BL - 0.16) / 15, g0 + 0.0056, zB, 0.05, 0.001, 0.006, 0xf1efe8);
    // a square with a pond where the boulevard meets the middle street
    k.box(XS[1] + 0.25, g0 + 0.002, -0.33, 0.34, 0.004, 0.36, 0x5f8a50);
    k.cyl(XS[1] + 0.25, g0 + 0.0045, -0.33, 0.085, 0.085, 0.003, 0x4f86a8, "gloss", 0, 0, 0, 14);
    k.torus(XS[1] + 0.25, g0 + 0.006, -0.33, 0.09, 0.006, 0xd8d4ca, "solid", Math.PI / 2, 0, 0, null, 14);
    // towers: a podium, a glass shaft with a floor plate every storey, a crown
    const tower = function (x, z, w, d, h, glass) {
      k.box(x, g0 + 0.02, z, w + 0.1, 0.04, d + 0.1, 0xd8d4ca);
      k.box(x, g0 + 0.04 + h / 2, z, w, h, d, glass, "gloss");
      const n = Math.round(h / 0.034);
      for (let i = 0; i <= n; i++) k.box(x, g0 + 0.04 + i * (h / n), z, w + 0.012, 0.005, d + 0.012, 0xf1efe8);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(x + sx * w / 2, g0 + 0.04 + h / 2, z + sz * d / 2, 0.012, h, 0.012, 0xf1efe8);
      k.box(x, g0 + 0.04 + h + 0.018, z, w * 0.55, 0.03, d * 0.55, 0xb8bcc0, "metal");
      k.cyl(x + w * 0.12, g0 + 0.04 + h + 0.075, z, 0.003, 0.003, 0.09, 0xb8bcc0, "metal", 0, 0, 0, 5);
    };
    tower(-BL * 0.4, -0.36, 0.17, 0.17, 0.5, 0x35506b);
    tower(-BL * 0.11, -0.4, 0.15, 0.2, 0.38, 0x3d5f66);
    // blocks of flats: body, a ribbon of windows per storey, a roof slab, plant on it
    const block = function (x, z, w, d, st, col) {
      const h = st * 0.036;
      k.box(x, g0 + h / 2, z, w, h, d, col);
      for (let i = 0; i < st; i++) k.box(x, g0 + 0.02 + i * 0.036, z, w + 0.004, 0.014, d + 0.004, 0x3a4a5a, "gloss");
      k.box(x, g0 + h + 0.004, z, w + 0.012, 0.008, d + 0.012, 0xb9b4a8);
      k.box(x - w * 0.2, g0 + h + 0.018, z, w * 0.22, 0.02, d * 0.3, 0x9aa0a6, "metal");
    };
    block(-BL * 0.4, 0.38, 0.3, 0.13, 4, 0xe6dfd0);
    block(-BL * 0.115, 0.4, 0.22, 0.12, 3, 0xd9c9b0);
    block(BL * 0.2, 0.36, 0.24, 0.14, 5, 0xe9e5db);
    block(BL * 0.43, 0.42, 0.12, 0.24, 3, 0xdcd3c2);
    block(BL * 0.2, 0.56, 0.24, 0.1, 2, 0xcdb08c);
    // houses: walls, a pitched roof, a chimney, a hedge
    const WALLS = [0xf2efe6, 0xe8d9c0, 0xdfe6ea], ROOFS = [0x8a4b38, 0x5a5f66, 0x7a3b2e];
    const cottage = function (x, z, i, ridgeX) {
      const w = ridgeX ? 0.1 : 0.07, d = ridgeX ? 0.07 : 0.1;
      k.box(x, g0 + 0.025, z, w, 0.05, d, WALLS[i % 3]);
      gable(k, x, g0 + 0.05, z, (ridgeX ? w : d) + 0.012, (ridgeX ? d : w) + 0.014, 0.036, ROOFS[i % 3], ridgeX);
      k.box(x + (ridgeX ? 0.028 : 0.012), g0 + 0.078, z + (ridgeX ? 0.01 : 0.028), 0.012, 0.03, 0.012, 0x7a5a48);
      k.box(x, g0 + 0.008, z + (z < 0 ? 1 : -1) * (d / 2 + 0.035), w + 0.04, 0.016, 0.01, 0x3f6b3a);   // toward the middle of the board
    };
    let hn = 0;
    for (let i = 0; i < 4; i++) cottage(BL * 0.43, -0.56 + i * 0.14, hn++, false);          // a street of four past the last cross street
    for (let i = 0; i < 3; i++) cottage(XS[1] + 0.11 + i * 0.14, -0.585, hn++, true);        // three behind the square
    for (let i = 0; i < 4; i++) cottage(XS[0] + 0.13 + i * 0.14, -0.1, hn++, true);          // rows along the boulevard's far side
    for (let i = 0; i < 3; i++) cottage(-BL / 2 + 0.1 + i * 0.14, -0.1, hn++, true);
    for (let i = 0; i < 3; i++) cottage(-BL / 2 + 0.1 + i * 0.14, 0.56, hn++, true);         // and behind the flats on the near side
    for (let i = 0; i < 3; i++) cottage(XS[0] + 0.18 + i * 0.14, 0.56, hn++, true);
    // trees along the boulevard and round the square
    const GREENS = [0x3f7a45, 0x2f6338, 0x5a8f4a];
    const tree = function (x, z, i) {
      k.cyl(x, g0 + 0.014, z, 0.003, 0.004, 0.028, 0x5a4632, "solid", 0, 0, 0, 5);
      blob(k, x, g0 + 0.042, z, 0.02 + (i % 3) * 0.004, GREENS[i % 3], 1.25);
    };
    let tn = 0;
    for (let i = 0; i < 11; i++) {
      const x = -BL / 2 + 0.12 + i * (BL - 0.24) / 10;
      let clear = true;
      for (let j = 0; j < XS.length; j++) if (Math.abs(x - XS[j]) < 0.07) clear = false;
      if (!clear) continue;
      tree(x, zB + 0.075, tn++); tree(x, zB - 0.075, tn++);
    }
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.4; tree(XS[1] + 0.25 + Math.cos(a) * 0.14, -0.33 + Math.sin(a) * 0.15, tn++); }
    // cars on the streets
    const CARS = [0xc8202b, 0xf1efe8, 0x2a4f8f, 0x1b1d21, 0xd9a21e, 0x8a939c];
    for (let i = 0; i < 6; i++) {
      const x = -BL / 2 + 0.2 + i * (BL - 0.4) / 5 + 0.03;
      k.box(x, g0 + 0.011, zB + (i % 2 ? 0.022 : -0.022), 0.034, 0.012, 0.015, CARS[i]);
      k.box(x, g0 + 0.02, zB + (i % 2 ? 0.022 : -0.022), 0.018, 0.008, 0.013, 0x26323d, "gloss");
    }
    // the acrylic cover: five sheets, and its edges catch the light
    const CH = 0.62, cy = y + CH / 2, EC = 0xd7eef2, th = 0.008;
    k.box(0, y + CH, 0, BL + 0.02, th, BD + 0.02, 0, "glass");
    for (const sz of [-1, 1]) k.box(0, cy, sz * (BD / 2 + 0.006), BL + 0.02, CH, th, 0, "glass");
    for (const sx of [-1, 1]) k.box(sx * (BL / 2 + 0.006), cy, 0, th, CH, BD + 0.02, 0, "glass");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (BL / 2 + 0.006), cy, sz * (BD / 2 + 0.006), th, CH, th, EC, "gloss");
    for (const sz of [-1, 1]) k.box(0, y + CH, sz * (BD / 2 + 0.006), BL + 0.02, th, th, EC, "gloss");
    for (const sx of [-1, 1]) k.box(sx * (BL / 2 + 0.006), y + CH, 0, th, th, BD + 0.02, EC, "gloss");
    // the plate on the front that says what it is
    k.box(0, fy + 0.6, D / 2 - 0.05 + 0.008, 0.6, 0.16, 0.012, C.brass, "metal");
    sh.quad(k, "plaque", 0, fy + 0.6, D / 2 - 0.05 + 0.0145, 0.58, 0.145);
  }

  // A WALL OF FRAMED LISTINGS on a dark panel under a picture light. Frame: the
  // wall face at the floor, +Z into the room; `w` is the wall run it may use.
  function listingsWall(k, sh, fy, w) {
    const cols = Math.max(2, Math.min(4, Math.floor((w - 0.5) / 0.82))), PW = cols * 0.82 + 0.3;
    k.box(0, fy + 1.66, 0.012, PW, 1.72, 0.024, 0x0f2b26);
    k.box(0, fy + 0.79, 0.016, PW, 0.03, 0.032, C.brass, "metal");
    k.box(0, fy + 2.3, 0.03, Math.min(2.3, PW - 0.4), 0.2, 0.014, 0x1f4a41, "gloss");
    sh.quad(k, "header", 0, fy + 2.3, 0.038, Math.min(2.3, PW - 0.4), 0.2);
    for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
      const x = -(cols - 1) * 0.41 + c * 0.82, y = fy + 1.84 - r * 0.6;
      k.box(x, y, 0.04, 0.72, 0.52, 0.032, C.oak);                                       // frame
      k.box(x, y, 0.0575, 0.66, 0.46, 0.004, 0xf7f5ef);                                  // mount
      sh.quad(k, "card" + ((r * cols + c + 1) % 8), x, y, 0.0602, 0.6, 0.42);
    }
    // the picture light: a bar on two arms, lit underneath
    k.box(0, fy + 2.56, 0.19, PW - 0.3, 0.035, 0.06, 0x2b2f33, "metal");
    k.box(0, fy + 2.54, 0.19, PW - 0.36, 0.006, 0.04, 0xfff1d6, "glow");
    for (const sx of [-1, 1]) k.box(sx * (PW / 2 - 0.5), fy + 2.56, 0.095, 0.02, 0.02, 0.19, 0x2b2f33, "metal");
    return PW;
  }

  // an office copier. Frame: its back against the wall, +Z to the room. Body is the shell's box.
  function copier(k, fy) {
    for (let i = 0; i < 3; i++) { k.box(0, fy + 0.13 + i * 0.2, 0.635, 0.56, 0.004, 0.006, 0x8a8f94); k.box(0, fy + 0.2 + i * 0.2, 0.64, 0.16, 0.02, 0.014, 0x8a8f94); }
    k.box(0, fy + 0.79, 0.33, 0.66, 0.14, 0.64, 0xc4c6c9);                              // the scanner bed
    k.box(-0.05, fy + 0.895, 0.3, 0.5, 0.07, 0.44, 0xe2e3e4);                           // feeder
    k.box(-0.05, fy + 0.94, 0.34, 0.36, 0.008, 0.3, 0xf7f5ef);
    k.box(0.24, fy + 0.875, 0.56, 0.16, 0.012, 0.13, 0x1b1d21, "gloss", -0.5);         // the panel
    k.box(0.24, fy + 0.882, 0.555, 0.11, 0.006, 0.08, SCREEN, "glow", -0.5);
    k.box(-0.36, fy + 0.6, 0.33, 0.1, 0.012, 0.36, 0xc4c6c9);                           // the tray its copies land in
    k.box(-0.38, fy + 0.612, 0.33, 0.08, 0.012, 0.3, 0xf7f5ef);
    // reams on the floor beside it
    for (let i = 0; i < 3; i++) k.box(0.62, fy + 0.03 + i * 0.056, 0.22, 0.3, 0.054, 0.22, i === 1 ? 0xdfe9f2 : 0xf7f5ef);
  }

  // THE STAFF KITCHEN along a wall. Frame: the wall face at the floor, +Z into
  // the room. The base run (length L, centred at xb) and the fridge (at xf)
  // are the shell's boxes.
  function kitchen(k, fy, L, xb, xf) {
    const D = 0.6;
    k.box(xb, fy + 0.05, D / 2 - 0.03, L - 0.04, 0.1, D - 0.1, 0x111214);                // kick
    const n = Math.max(3, Math.round(L / 0.6)), dw = L / n;
    for (let i = 0; i < n; i++) {
      const x = xb - L / 2 + (i + 0.5) * dw;
      k.box(x, fy + 0.49, D + 0.008, dw - 0.012, 0.74, 0.016, C.cab);                    // doors
      k.box(x, fy + 0.8, D + 0.022, 0.16, 0.012, 0.012, C.steel, "metal");               // pulls
    }
    k.box(xb, fy + 0.88, D / 2 + 0.02, L + 0.02, 0.04, D + 0.04, 0x3a3d42, "gloss");     // worktop
    k.box(xb, fy + 1.2, 0.008, L + 0.02, 0.6, 0.016, 0xf4f4f1, "gloss");                 // tiled splashback
    for (let i = 1; i < 4; i++) k.box(xb, fy + 0.9 + i * 0.15, 0.0165, L, 0.004, 0.002, 0xc9ccd0);
    // the sink: a steel bowl let into the top, the tap over it
    const xs = xb - L / 2 + 0.75;
    k.box(xs, fy + 0.901, D / 2, 0.5, 0.004, 0.42, 0xc9ced3, "metal");
    k.box(xs, fy + 0.893, D / 2, 0.4, 0.016, 0.32, 0x6a7078, "metal");
    k.cyl(xs, fy + 1.02, 0.1, 0.012, 0.014, 0.24, C.steel, "metal");
    k.box(xs, fy + 1.135, 0.17, 0.02, 0.02, 0.16, C.steel, "metal");
    k.box(xs, fy + 1.115, 0.24, 0.018, 0.04, 0.018, C.steel, "metal");
    k.box(xs + 0.07, fy + 0.93, 0.1, 0.05, 0.012, 0.02, C.steel, "metal");
    // wall cupboards with a light under them
    k.box(xb, fy + 1.78, 0.165, L, 0.62, 0.33, C.cab);
    for (let i = 1; i < n; i++) k.box(xb - L / 2 + i * dw, fy + 1.78, 0.331, 0.006, 0.6, 0.004, 0x9a968c);
    for (let i = 0; i < n; i++) k.box(xb - L / 2 + (i + 0.5) * dw + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), fy + 1.54, 0.34, 0.012, 0.1, 0.012, C.steel, "metal");
    k.box(xb, fy + 1.462, 0.2, L - 0.2, 0.008, 0.03, 0xfff1d6, "glow");
    // a microwave, a kettle, a coffee machine, mugs
    const xm = xb + L / 2 - 0.4;
    k.box(xm, fy + 1.04, 0.24, 0.48, 0.28, 0.36, 0x2b2f33);
    k.box(xm - 0.06, fy + 1.04, 0.422, 0.3, 0.2, 0.006, 0x101214, "gloss");
    k.box(xm + 0.18, fy + 1.04, 0.422, 0.08, 0.22, 0.006, 0x3a3f45);
    k.box(xm + 0.18, fy + 1.1, 0.426, 0.05, 0.02, 0.004, 0x7fd6a0, "glow");
    const xk = xb + 0.2;
    k.cyl(xk, fy + 1.0, 0.3, 0.07, 0.085, 0.2, 0xd8dadc, "metal");
    k.torus(xk + 0.1, fy + 1.0, 0.3, 0.05, 0.01, 0x1b1d21, "solid", 0, 0, 0, null, 10);
    k.cyl(xk, fy + 0.905, 0.3, 0.09, 0.09, 0.012, 0x1b1d21);
    k.box(xk + 0.42, fy + 1.07, 0.26, 0.22, 0.34, 0.3, 0x1b1d21, "gloss");
    k.box(xk + 0.42, fy + 0.92, 0.37, 0.18, 0.02, 0.12, C.steel, "metal");
    k.cyl(xk + 0.42, fy + 0.975, 0.38, 0.035, 0.03, 0.08, C.white, "gloss");
    for (let i = 0; i < 3; i++) k.cyl(xk - 0.3 - i * 0.1, fy + 0.945, 0.2, 0.038, 0.032, 0.09, [C.white, C.green, C.red][i], "gloss");
    // the fridge: two doors, their handles, the feet
    if (xf != null) {
      k.box(xf, fy + 1.19, 0.668, 0.6, 0.006, 0.006, 0x8a8f94);
      k.box(xf - 0.24, fy + 1.5, 0.68, 0.02, 0.4, 0.03, C.steel, "metal");
      k.box(xf - 0.24, fy + 0.85, 0.68, 0.02, 0.4, 0.03, C.steel, "metal");
      k.box(xf, fy + 0.02, 0.33, 0.56, 0.04, 0.56, 0x111214);
    }
  }

  // archive boxes on the three boards of a furniture-kit shelf. Frame: the
  // shelf's centre on the floor, +Z its open front; len x H as built.
  function archive(k, fy, len, H, seed) {
    const gap = (H - 0.35) / 4, n = Math.floor((len - 0.2) / 0.36);
    for (let lv = 0; lv < 4; lv++) {
      const y = fy + (lv === 0 ? 0.3 : 0.3 + gap * lv + 0.05);
      for (let i = 0; i < n; i++) {
        if ((seed + lv * 5 + i * 3) % 7 === 0) continue;                                  // a gap where one is out
        const x = -(n - 1) * 0.18 + i * 0.36, tall = (seed + lv + i) % 4 === 0 ? 0.2 : 0.26;
        k.box(x, y + tall / 2, 0.02, 0.32, tall, 0.38, (seed + i + lv) % 5 === 0 ? 0x8a6a48 : 0xb99668);
        k.box(x, y + tall - 0.03, 0.02, 0.33, 0.06, 0.39, 0xa5835a);                      // lid
        k.box(x, y + tall * 0.42, 0.212, 0.16, 0.08, 0.002, 0xf7f5ef);                    // label
        k.box(x, y + tall * 0.42 + 0.06, 0.214, 0.07, 0.014, 0.004, 0x3a2b1e);            // hand hole
      }
    }
  }

  /* ==========================================================================
     THE FIT-OUT
     ========================================================================== */
  /* HARNESS TRAP: city/buildings.js furnishInteriorBody stands a POS till at a
     fixed spot 2.8 m off the back wall before it reaches the realtor's own
     block, whatever counter the plan chose; with the reception counter by the
     door that till hangs in the air in a back room. Until that line asks the
     plan where the counter is, the boxes it drew there are taken back out
     (plain decor: no colliders, shared geometry and materials). */
  function sweepTill(b, P) {
    const g = b.group;
    if (!g || !g.children) return;
    const v = 2 * P.halfIn - 2.8;
    for (const u of [-0.7, 0]) {
      const cx = P.lx(u, v), cz = P.lz(u, v);
      for (let i = g.children.length - 1; i >= 0; i--) {
        const m = g.children[i];
        if (!m.isMesh || m.scale.x > 0.5 || m.scale.z > 0.5 || m.scale.y > 0.3) continue;
        if (m.position.y < 1.2 || m.position.y > 1.75) continue;
        if (Math.abs(m.position.x - cx) > 0.62 || Math.abs(m.position.z - cz) > 0.62) continue;
        g.remove(m);
      }
    }
  }

  function furnish(b) {
    // (furnished late, as one walks up: in parts, city/buildings.js FURNISHED LATER. It was 150 ms in one)
    const it = furnishSteps(b); if (CBZ.furnishLater && b && typeof b.lbox === "function") { CBZ.furnishLater.push(it); return true; }
    let r; while (!(r = it.next()).done) {} return r.value;
  }
  function* furnishSteps(b) {
    if (!b || typeof b.lbox !== "function") return false;
    const viaPlan = !!b._realtorPlan;                   // false: a town's shop, which stood its own counter
    const P = b._realtorPlan || plan(b);
    if (!P) return false;
    const g = P.far, Ti = P.Ti, V0 = P.V0, Bi = P.Bi;
    const slab = groundTop(b), fy = floorY(b);
    const FH = b.FH || 3.2;
    const ceil = (Array.isArray(b.floorTops) && b.floorTops[1] != null ? b.floorTops[1] : slab + FH) - 0.2;   // underside of the slab above
    const H1 = ceil + 0.06;                             // partitions run into the ceiling
    // rooms only where the plan placed the counter: a town's own counter stands at the back wall
    const full = P.full && viaPlan;
    if (viaPlan) sweepTill(b, P);

    // ---- the pens: shell boxes in the plan frame, the furniture kit, the fixture kit ----
    const box = function (u, v, y0, su, sv, h, col, o) {
      return b.lbox(P.lx(u, v), y0 + h / 2, P.lz(u, v), P.along ? sv : su, h, P.along ? su : sv, col, o);
    };
    const SOLID = { solid: true, cast: false, noStep: true, noBreach: true };
    const body = function (u, v, y0, su, sv, h, col, yTop) {      // the solid body of a prop
      return box(u, v, y0, su, sv, h, col, yTop != null ? Object.assign({ y0: fy, y1: yTop }, SOLID) : SOLID);
    };
    const WALLO = { solid: true, los: true, cast: false };
    // a wall along u (alongU) or along v at `at`, from a0 to a1, with openings [{ c, w, h }]
    const run = function (alongU, at, a0, a1, gaps, col) {
      const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      const seg = function (s0, s1, y0, y1) {
        if (s1 - s0 < 0.04 || y1 - y0 < 0.04) return;
        if (alongU) box((s0 + s1) / 2, at, y0, s1 - s0, T, y1 - y0, col || C.wall, WALLO);
        else box(at, (s0 + s1) / 2, y0, T, s1 - s0, y1 - y0, col || C.wall, WALLO);
      };
      const gs = (gaps || []).slice().sort(function (p, q) { return p.c - q.c; });
      let a = lo;
      for (let i = 0; i < gs.length; i++) {
        const q = gs[i];
        seg(a, q.c - q.w / 2, slab, H1);
        seg(q.c - q.w / 2, q.c + q.w / 2, slab + q.h, H1);
        a = q.c + q.w / 2;
      }
      seg(a, hi, slab, H1);
    };
    const KIT = CBZ.storeFixtureKit;
    const k = KIT ? KIT.create() : null;
    /* THE FURNITURE KIT'S PIECES DRAW INTO THE SAME MERGED KIT. A desk is thirty
       boxes and this office has some five hundred of them in tables, sofas and
       plants: through b.lbox that is a mesh per box until the load-time
       batcher folds them, and a shop furnished late (a phone walks up to it
       after the batch has run) keeps every one. Here each box goes into the
       kit's one mesh per finish, in the shape the piece asked for (a rounded
       cushion, a turned leg), and its collider goes on the shell's ledger.
       Chairs are not drawn here at all: they are loose, instanced bodies. */
    const wx = b.ox || 0, wz = b.oz || 0;
    const _t = new THREE.Matrix4();
    const kbox = !k ? b.lbox : function (lx, ly, lz, w, h, d, col, o) {
      o = o || {};
      const kind = o.emissive != null ? "glow" : "solid";
      if (kind === "glow") {                                    // unlit: the paint at the strength it glows
        const f = Math.min(1, 0.3 + (o.ei != null ? o.ei : 0.5));
        col = (Math.round(((col >> 16) & 255) * f) << 16) | (Math.round(((col >> 8) & 255) * f) << 8) | Math.round((col & 255) * f);
      }
      const sg = o.furnShape && CBZ.furnishShape ? CBZ.furnishShape(o.furnShape, w, h, d) : null;
      _t.makeTranslation(lx, ly, lz);
      if (sg) k.put(sg, _t, col, kind, false);
      else k.put(new THREE.BoxGeometry(w, h, d), _t, col, kind, true);
      if (o.solid) {
        const c = { minX: wx + lx - w / 2, maxX: wx + lx + w / 2, minZ: wz + lz - d / 2, maxZ: wz + lz + d / 2,
          y0: o.y0 != null ? o.y0 : ly - h / 2, y1: o.y1 != null ? o.y1 : ly + h / 2 };
        if (o.noBreach) c.noBreach = true;
        if (o.noStep) c.noStep = true;
        if (CBZ.colliders) CBZ.colliders.push(c);
        if (Array.isArray(b.colliders)) b.colliders.push(c);
      }
      return null;
    };
    if (k) kbox.faces = function (list, hex, X, Y, Z) {
      const n = list.length, P = new Float32Array(n * 12), N = new Float32Array(n * 12), I = [];
      list.forEach(function (q, i) { for (let e = 0; e < 12; e++) { P[i * 12 + e] = q[e]; N[i * 12 + e] = q[12 + e % 3]; } const b = i * 4; I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setIndex(I);
      _t.makeTranslation(X, Y, Z); k.put(g, _t, hex, "solid", true);
    };
    const FK = CBZ.furnish;
    const piece = function (name, u, v, du, dv, o) {
      if (!FK || typeof FK[name] !== "function") return null;
      const oo = { box: kbox, ox: wx, oz: wz };
      if (o) for (const kk in o) oo[kk] = o[kk];
      if (oo.loose === undefined && b.group && b.group.isObject3D && Array.isArray(b.colliders)) oo.loose = { parent: b.group, ledger: b.colliders, mode: "city" };
      try { return name === "lamp" ? FK.lamp(P.lx(u, v), fy, P.lz(u, v), oo) : FK[name](P.lx(u, v), fy, P.lz(u, v), P.yaw(du, dv), oo); }
      catch (e) { return null; }
    };
    const sh = new Sheet();
    const at = function (u, v, du, dv) { return k.frame(P.lx(u, v), 0, P.lz(u, v), P.yaw(du, dv)); };
    const free = function (u, v, pad) { return !b.clearFloorPoint || b.clearFloorPoint(P.lx(u, v), P.lz(u, v), pad == null ? 0.5 : pad); };
    // the casing round a doorway in a wall along u (alongU) or v
    const casing = function (alongU, atW, c, w, h, col) {
      if (!k) return;
      if (alongU) at(c, atW, 0, -1); else at(atW, c, 1, 0);
      for (const sx of [-1, 1]) k.box(sx * (w / 2 + 0.03), slab + h / 2, 0, 0.06, h, T + 0.05, col);
      k.box(0, slab + h + 0.03, 0, w + 0.12, 0.06, T + 0.05, col);
    };
    const DOORS = CBZ.cityUnitDoors;
    // a hinged door anybody may open (city/interior_programs.js), in a gap `run` left.
    // hinge: -1/+1 = the jamb toward -/+ along the wall (plan frame); it swings to +v (or +u).
    const door = function (alongU, atW, c, w, h, hex, hinge, label, caseCol) {
      casing(alongU, atW, c, w, h, caseCol == null ? C.oakD : caseCol);
      if (!DOORS || !DOORS.freeDoor) return null;
      const runX = alongU ? !P.along : P.along;                 // the wall runs along building x
      const swing = Math.sign(alongU ? (P.along ? P.inx : P.inz) : (P.along ? P.tz : P.tx)) || 1;
      const jamb = hinge * (Math.sign(alongU ? (P.along ? P.tz : P.tx) : (P.along ? P.inx : P.inz)) || 1);
      try { return DOORS.freeDoor(b, slab, alongU ? P.lx(c, atW) : P.lx(atW, c), alongU ? P.lz(c, atW) : P.lz(atW, c), runX, w - 0.04, h - 0.02, hex, jamb, swing, label, "re"); }
      catch (e) { return null; }
    };

    // =====================================================================
    // THE SALES FLOOR
    // =====================================================================
    const vBack = full ? P.vP - T / 2 : Bi;                    // its back wall's face
    const deep = vBack - V0;
    // ---- listing cards on cables behind the shop glass ----
    const glazedFront = !viaPlan ? (b.openings || []).some(function (o) { return o && o.style === "storefront" && (o.s === b.side || b.side == null); }) : true;
    if (k && glazedFront) {
      const vD = V0 + 0.3;
      let seed = 0;
      // Two displays flank a clear view into the sales floor on each
      // side. Only the hanging acrylic cards are solid, never the air
      // above or below them between the fine suspension wires.
      for (const side of [-1, 1]) for (const c of [3.0, 8.2]) {
        if (c + 1.06 > Ti - 0.9) continue;
        if (!free(side * c, vD + 0.2, 0.2)) continue;
        at(side * c, vD, 0, -1);
        displayBay(k, sh, fy, ceil, 4, seed); seed += 5;
        box(side * c, vD, fy, 2.1, 0.05, 0.012, C.char, Object.assign({ y0: fy + 0.665, y1: fy + 1.855 }, SOLID));
      }
    }
    // ---- reception: the counter the plan handed city/buildings.js ----
    if (viaPlan && P.desk) {
      const d = P.desk;
      body(d.u, d.v, fy + 0.08, d.L - 0.14, d.D - 0.12, 0.64, C.char, fy + 1.1);
      if (k) {
        at(d.u, d.v, 0, -1);
        const two = d.L >= 2.9;
        reception(k, sh, fy, d.L, d.D, two ? [-0.85 * g, 0.85 * g] : [0]);
      }
    }
    if (full) {
      yield;
      // ---- the development model, on the lounge side of the way in ----
      const mu = -g * 4.5, mv = V0 + 4.3, ML = 2.2, MD = 1.4;
      body(mu, mv, fy + 0.08, ML - 0.1, MD - 0.1, 0.78, C.char, fy + 1.56);
      if (k) { at(mu, mv, 0, -1); scaleModel(k, sh, fy, ML, MD); }
      // ---- the agency's board on its post, by the door ----
      const su = -g * 2.2, sv = V0 + 1.55;
      box(su, sv, fy, 0.1, 0.1, 2.19, 0xf4f3ee, Object.assign({ y0: fy, y1: fy + 2.2 }, SOLID));   // the post
      if (k) { at(su, sv, 0, g > 0 ? 1 : -1); yardSign(k, sh, fy); }                               // its arm reaches away from the way in
      yield;
      // ---- the waiting corner: sofa on the side wall, coffee table, two armchairs, a lamp ----
      const lv = V0 + 2.95, lu = -g * (Ti - 0.5);
      box(-g * (Ti - 1.85), lv, fy, 3.5, 2.9, 0.012, 0x5d6b70, { cast: false });                   // a rug
      piece("sofa", lu, lv, g, 0, { len: 2.2, tone: { cloth: 0x3f5a54, frame: 0x3a2b1e } });
      piece("coffee", -g * (Ti - 1.8), lv, g, 0, { len: 1.1, deep: 0.6 });
      for (const dv of [-0.62, 0.62]) piece("armchair", -g * (Ti - 3.05), lv + dv, -g, 0, { tone: { cloth: 0x8a8477, frame: 0x3a2b1e } });
      piece("lamp", -g * (Ti - 0.42), lv + 1.55, 0, 0, { h: 1.6 });
      yield;
      // ---- the listings wall, on the back wall of that side, a console of brochures under it ----
      const w0 = P.archC + P.archW / 2 + 0.15, lw = Ti - w0, lc = -g * (w0 + lw / 2);
      if (k && lw > 2.2) {
        at(lc, vBack, 0, -1);
        const pw = listingsWall(k, sh, fy, lw);
        const cl = Math.min(2.6, pw - 0.4);
        const cr = piece("credenza", lc, vBack - 0.26, 0, -1, { len: cl, h: 0.72, tone: { wood: C.oak } });
        if (cr) {
          at(lc, vBack - 0.26, 0, -1);
          for (const sx of [-1, 1]) {                                                              // leaflets fanned in two holders
            k.box(sx * 0.7, fy + 0.725, 0.02, 0.34, 0.01, 0.2, 0, "glass");
            k.box(sx * 0.7, fy + 0.83, -0.05, 0.34, 0.2, 0.005, 0, "glass", -0.25);
            for (let i = 0; i < 3; i++) { k.box(sx * 0.7 + (i - 1) * 0.105, fy + 0.835, -0.03, 0.1, 0.2, 0.02, C.white, "solid", -0.25); sh.quad(k, "leaflet", sx * 0.7 + (i - 1) * 0.105, fy + 0.838, -0.019, 0.1, 0.2, -0.25); }
          }
          potPlant(k, 0, fy + 0.72, 0.02, 1.5);
        }
      }
      yield;
      // ---- the agents: desks in two rows, a client chair across each ----
      const rows = deep >= 8.6 ? [V0 + 2.5, V0 + 5.75] : [V0 + 2.6];
      for (const col of [4.7, 8.5]) {
        if (col + 1.5 > Ti) continue;
        for (let r = 0; r < rows.length; r++) {
          piece("desk", g * col, rows[r], -g, 0, { len: 1.5, deep: 0.75, tone: "cool" });
          piece("chair", g * (col - 0.375 - 0.52), rows[r], g, 0, { tone: { cloth: 0x3f5a54 } });
          if (k) {                                                                                 // a name plate and a tray of papers on each
            at(g * col, rows[r], -g, 0);
            k.box(-0.5, fy + 0.765, 0.27, 0.22, 0.05, 0.04, C.brass, "metal", -0.5);
            k.box(0.52, fy + 0.76, 0.12, 0.26, 0.04, 0.34, 0x2b2f33);
            k.box(0.52, fy + 0.785, 0.12, 0.22, 0.012, 0.3, 0xf7f5ef);
          }
        }
      }
      yield;
      // ---- behind them: files along the back wall, the listings map and the licences over it ----
      const fc = g * (w0 + lw / 2);
      if (lw > 2.4) {
        const fl = Math.min(3.0, lw - 0.6);
        piece("credenza", fc, vBack - 0.26, 0, -1, { len: fl, h: 0.9, n: Math.round(fl / 0.5), tone: { wood: 0xd8d5cd } });
        if (k) {
          at(fc, vBack, 0, -1);
          framed(k, sh, "map", -g * 0.5, fy + 1.75, 1.28, 0.88, C.dark, "metal");
          framed(k, sh, "cert0", g * 0.75, fy + 1.95, 0.3, 0.39, C.oakD);
          framed(k, sh, "cert1", g * 0.75, fy + 1.43, 0.3, 0.39, C.oakD);
          at(fc, vBack - 0.26, 0, -1);
          k.box(-0.8, fy + 0.99, 0, 0.46, 0.18, 0.4, 0xd9dadb);                                    // a desktop printer on the files
          k.box(-0.8, fy + 1.085, 0.06, 0.34, 0.012, 0.22, 0x2b2f33);
          k.box(-0.8, fy + 0.93, 0.21, 0.3, 0.008, 0.12, 0xf7f5ef);
          for (let i = 0; i < 5; i++) k.box(0.5 + i * 0.075, fy + 1.06, -0.02, 0.065, 0.32, 0.26, [C.green, 0x2a4f8f, C.red, 0x2b2f33, C.green][i]);   // lever arch files
          for (let i = 0; i < 5; i++) k.box(0.5 + i * 0.075, fy + 1.1, 0.111, 0.04, 0.1, 0.002, 0xf7f5ef);
        }
      }
    } else {
      // ---- a small shop: the listings on a side wall, one desk with its client chair ----
      const side = P.s ? -P.s : 1;
      const wv = V0 + Math.min(deep * 0.42, 4.2);
      // (only on a side wall with no window in it: the shell's own record of its openings)
      const faceOf = function (sd) { return P.along ? (sd * P.tz > 0 ? 1 : 0) : (sd * P.tx > 0 ? 3 : 2); };
      const blank = function (sd) { return !(b.openings || []).some(function (o) { return o && o.s === faceOf(sd) && (o.y0 == null || o.y0 < 2.4); }); };
      const ws = blank(side) ? side : blank(-side) ? -side : 0;
      if (k && ws && free(ws * (Ti - 0.3), wv, 0.2)) { at(ws * Ti, wv, -ws, 0); listingsWall(k, sh, fy, Math.min(2.4, deep - 3)); }
      const du = -side * Math.min(Ti - 1.5, 3.2), dvv = V0 + Math.min(deep * 0.4, 3.6);
      if (free(du, dvv, 0.9) && free(du - side * 0.9, dvv, 0.5)) {
        piece("desk", du, dvv, side, 0, { len: 1.4, deep: 0.7, tone: "cool" });
        piece("chair", du + side * (0.35 + 0.52), dvv, -side, 0);
      }
    }

    // =====================================================================
    // THE WALL BEHIND IT, AND THE ROOMS
    // =====================================================================
    if (full) {
      const vP = P.vP, vM = P.vM, vR = P.vR, MWh = P.MWh, GH = 2.3;
      const G0 = -(MWh - T / 2), G1 = MWh - T / 2;                 // the closing room's glazed front
      yield;
      // ---- the back wall of the sales floor: solid either side, a cased opening into each hall ----
      for (const sd of [-1, 1]) {
        run(true, vP, sd * (MWh - T / 2), sd * Ti, [{ c: sd * P.archC, w: P.archW, h: GH }]);
        casing(true, vP, sd * P.archC, P.archW, GH, C.oak);
        piece("planter", sd * (MWh + 0.27), vP - T / 2 - 0.32, 0, -1, { kind: "tree", s: 0.95, pot: 0xe9e5db });
      }
      yield;
      // ---- the closing room: glass to the sales floor, the agency's name over it ----
      const dC = g * (MWh - 0.85), dW = 0.95, dH = GH;              // (a door as tall as the glass, to the head rail)
      const spans = [[G0, dC - dW / 2 - 0.06], [dC + dW / 2 + 0.06, G1]];           // either side of the door and its frame
      // Take one pane out at a time. The floor channel used to carry an
      // invisible 2.3 m collider across the entire closing room.
      const liveGlass = b.group && CBZ.addBreakableGlass;
      for (const [a, c] of spans) {
        if (c - a < 0.06) continue;
        box((a + c) / 2, vP, slab, c - a, 0.13, 0.1, C.dark, { solid: true, cast: false, y0: slab, y1: slab + (liveGlass ? 0.1 : GH) });
        if (!liveGlass) continue;
        const n = Math.max(1, Math.round((c - a) / 1.2)), pw = (c - a) / n;
        for (let j = 0; j <= n; j++) box(a + j * pw, vP, slab + 0.1, 0.05, 0.09, GH - 0.16, C.dark, SOLID);
        for (let j = 0; j < n; j++) {
          const u = a + (j + 0.5) * pw;
          CBZ.addBreakableGlass(b.group, {
            x: P.lx(u, vP), y: slab + GH / 2 + 0.02, z: P.lz(u, vP), ox: wx, oz: wz,
            w: P.along ? 0.03 : pw - 0.05, h: GH - 0.16, d: P.along ? pw - 0.05 : 0.03,
            role: "realtor-partition", tempered: true, maxBayW: 0,
          });
        }
      }
      box(0, vP, slab + GH, G1 - G0, T, H1 - slab - GH, C.wall, WALLO);                              // the bulkhead over the glass
      run(false, -MWh, vP + T / 2, vM + T / 2);
      run(false, MWh, vP + T / 2, vM + T / 2);
      run(true, vM, -(MWh - T / 2), MWh - T / 2);
      if (k) {
        at(0, vP, 0, -1);
        const FR = 0x1c1e22;
        k.box(0, slab + GH - 0.03, 0, G1 - G0, 0.06, 0.09, FR, "metal");                             // head rail
        if (!liveGlass) for (const [a, c] of spans) {
          if (c - a < 0.06) continue;
          const n = Math.max(1, Math.round((c - a) / 1.2)), pw = (c - a) / n;
          for (let j = 0; j <= n; j++) k.box(a + j * pw, slab + GH / 2 + 0.02, 0, 0.05, GH - 0.1, 0.09, FR, "metal");   // mullions
          for (let j = 0; j < n; j++) {
            const xm = a + (j + 0.5) * pw;
            k.box(xm, slab + 0.1 + (GH - 0.16) / 2, 0, pw - 0.05, GH - 0.16, 0.012, 0, "glass");
            k.box(xm, slab + 1.02, 0, pw - 0.07, 0.035, 0.016, 0xdfe6e8);                            // the line that says there is glass here
          }
        }
        // the name: a panel on the bulkhead
        const SW = Math.min(3.6, G1 - G0 - 0.6);
        k.box(0, slab + GH + (H1 - slab - GH) / 2 - 0.02, T / 2 + 0.014, SW + 0.06, SW / 8 + 0.06, 0.02, C.brass, "metal");
        k.box(0, slab + GH + (H1 - slab - GH) / 2 - 0.02, T / 2 + 0.02, SW, SW / 8, 0.03, C.green, "gloss");
        sh.quad(k, "brand", 0, slab + GH + (H1 - slab - GH) / 2 - 0.02, T / 2 + 0.0362, SW, SW / 8);
      }
      door(true, vP, dC, dW, dH, 0x2b2f33, g, "the closing room door", 0x1c1e22);
      // the table for eight, a screen on the wall, a sideboard under it, a plant
      const mc = (vP + vM) / 2;
      piece("table", 0, mc, 0, -1, { len: Math.min(3.4, 2 * MWh - 3.4), deep: 1.2, seats: 8, tone: "exec" });
      const tvU = -g * (MWh - T / 2);
      piece("credenza", tvU + g * 0.27, mc, g, 0, { len: 1.9, h: 0.7, tone: "exec" });
      piece("planter", g * (MWh - 0.55), vM - 0.6, 0, -1, { kind: "tree", s: 0.9 });
      if (k) {
        at(tvU, mc, g, 0);
        k.box(0, fy + 1.55, 0.03, 0.3, 0.3, 0.06, 0x2b2f33, "metal");                                // bracket
        k.box(0, fy + 1.55, 0.075, 1.46, 0.84, 0.03, 0x101214, "gloss");                             // the screen
        k.box(0, fy + 1.55, 0.0915, 1.4, 0.78, 0.004, CBZ.screens ? "plan" : 0x1c2f42, CBZ.screens ? "screen" : "glow");
        if (!CBZ.screens) {
        k.box(-0.35, fy + 1.66, 0.094, 0.5, 0.36, 0.002, 0x6f93ad, "glow");                          // a listing up on it
        for (let i = 0; i < 4; i++) k.box(0.32, fy + 1.78 - i * 0.1, 0.094, 0.52 - (i % 2) * 0.14, 0.03, 0.002, 0x9aa9b4, "glow");
        }
        at(0, mc, 0, -1);
        k.cyl(0, fy + 0.765, 0, 0.11, 0.13, 0.05, 0x1b1d21, "gloss", 0, 0, 0, 3);                    // the conference phone
        for (const sx of [-1, 1]) { k.box(sx * 0.75, fy + 0.745, 0, 0.3, 0.008, 0.21, 0xf7f5ef); k.cyl(sx * 0.75 + 0.2, fy + 0.752, 0.02, 0.005, 0.005, 0.14, 0x1a2a55, "solid", Math.PI / 2, 0, 0.5); }
        k.cyl(0.4, fy + 0.83, 0.2, 0.04, 0.045, 0.18, 0, "glass");                                   // a jug of water, glasses
        for (let i = 0; i < 3; i++) k.cyl(0.52 + i * 0.07, fy + 0.79, 0.26 - i * 0.05, 0.028, 0.024, 0.09, 0, "glass");
      }
      yield;
      // ---- the halls: the lift stands in one, the stair is at the end of the other ----
      /* HARNESS TRAP: the lift is built after this, on the first side wall
         city/elevators.js pickLobby tries (+x for a door on a z face, -z for a
         door on an x face), in the middle of that wall. Both halls keep the
         band it wants clear; this guess only chooses which hall gets the
         copier and which the bench, both against the closing room's wall. */
      const liftSide = P.along ? (Math.sign(-P.tz) || 1) : (Math.sign(P.tx) || 1);
      const hv = vM - T / 2 - 1.1;
      {
        const sd = -liftSide, hu = sd * (MWh + T / 2);
        body(hu + sd * 0.33, hv, fy, 0.62, 0.66, 0.72, 0xd9dadb, fy + 0.95);
        if (k) {
          at(hu, hv, sd, 0); copier(k, fy);
          at(hu, hv - 1.7, sd, 0);
          framed(k, sh, "notice", 0, fy + 1.6, 1.1, 0.74, C.oak);
        }
      }
      {
        const sd = liftSide, hu = sd * (MWh + T / 2);
        piece("bench", hu + sd * 0.3, hv - 0.4, sd, 0, { len: 1.6, tone: { wood: C.oak } });
        if (k) { at(hu, hv - 0.4, sd, 0); framed(k, sh, "blue", 0, fy + 1.65, 0.86, 0.62, C.dark, "metal"); }
      }
      yield;
      // ---- the corridor behind the closing room, and the rooms off it ----
      const rooms = P.rooms, stairEnd = P.stair ? P.uS + g * T / 2 : -g * Ti;
      const gaps = [];
      const RDH = 2.3;                                             // door height, the same line as the cased openings
      for (let i = 0; i < rooms.length; i++) gaps.push({ c: rooms[i].door, w: 0.95, h: RDH });
      run(true, vR, stairEnd, g * Ti, gaps);
      if (P.stair) run(false, P.uS, vR - T / 2, Bi);                // alongside the stair core's own wall
      for (let i = 0; i < rooms.length; i++) {
        const r = rooms[i];
        if (r.div != null) run(false, r.div, vR + T / 2, Bi);
        door(true, vR, r.door, 0.95, RDH, C.oakD, r.kind === "office" ? -g : g, r.kind === "office" ? "the office door" : r.kind === "kitchen" ? "the kitchen door" : "the store room door");
        const v0 = vR + T / 2, rd = Bi - v0;
        if (r.kind === "office") {
          // the principal: a desk facing the door, two chairs across it, files behind, a sofa, a plant
          const du = r.c + g * Math.min(0.9, r.w / 2 - 1.6), dv = Bi - 2.2;
          piece("desk", du, dv, 0, -1, { len: 1.8, deep: 0.85, tone: "exec" });
          for (const sx of [-0.48, 0.48]) piece("chair", du + sx, dv - 0.425 - 0.55, 0, 1, { tone: { cloth: 0x3f5a54 } });
          piece("credenza", du, Bi - 0.26, 0, -1, { len: 2.2, h: 0.78, tone: "exec" });
          const inner = g > 0 ? r.lo : r.hi;                       // the wall it shares with the next room
          if (r.w > 5.6 && rd > 5) {
            piece("sofa", inner + g * 0.48, Bi - 2.4, g, 0, { len: 1.9, tone: { cloth: 0x4a423a, frame: 0x3a2b1e } });
            piece("coffee", inner + g * 1.65, Bi - 2.4, g, 0, { len: 1.0, deep: 0.55 });
            if (k) { at(inner, Bi - 2.4, g, 0); framed(k, sh, "blue", 0, fy + 1.7, 1.0, 0.72, C.dark, "metal"); }
          }
          piece("planter", g * (Ti - 0.5), v0 + 0.5, 0, -1, { kind: "tree", s: 1.0 });
          if (k) {                                                 // (on the room's own wall: the outer walls have windows)
            at(du, v0, 0, 1);
            framed(k, sh, "cert0", -0.5, fy + 1.7, 0.34, 0.44, C.oakD);
            framed(k, sh, "cert1", 0.0, fy + 1.7, 0.34, 0.44, C.oakD);
            framed(k, sh, "card6", 0.62, fy + 1.7, 0.6, 0.42, C.oakD);
          }
        } else if (r.kind === "kitchen") {
          // the units run along the wall it shares with the next room toward the
          // stair (an inside wall: the back wall has the windows), the fridge at
          // the far end; the table in the middle; the rota on the other wall
          const inner = g > 0 ? r.lo : r.hi, outer = g > 0 ? r.hi : r.lo;
          const L = Math.min(3.0, rd - 2.6), kv = Bi - 0.85 - L / 2;
          body(inner + g * 0.3, kv, fy + 0.1, 0.6, L, 0.76, C.cab, fy + 0.9);
          body(inner + g * 0.33, kv + L / 2 + 0.38, fy + 0.04, 0.66, 0.62, 1.82, 0xd0d3d6, fy + 1.86);
          if (k) { at(inner, kv, g, 0); kitchen(k, fy, L, 0, g * (L / 2 + 0.38)); }
          piece("table", r.c + g * 0.5, v0 + Math.min(2.6, rd * 0.4), 0, -1, { len: 1.4, deep: 0.8, seats: 4, tone: "warm" });
          if (k) {
            at(outer, v0 + 2.2, -g, 0);
            framed(k, sh, "notice", 0, fy + 1.6, 0.9, 0.6, C.oak);
          }
        } else {
          // the store: files on shelving, the boards and posts that go out to the kerb
          const sideHi = g > 0;                                     // the shelves stand against the wall to the next room
          const su = sideHi ? r.hi - 0.27 : r.lo + 0.27, sdir = sideHi ? -1 : 1;
          let n = 0;
          for (let vv = v0 + 1.5; vv + 1.25 < Bi - 0.1 && n < 2; vv += 2.55, n++) {
            const pc = piece("shelf", su, vv, sdir, 0, { len: 2.4, deep: 0.5, h: 2.0 });
            if (pc && k) { at(su, vv, sdir, 0); archive(k, fy, 2.4, 2.0, n * 3 + 1); }
          }
          if (r.w > 3.4) {                                           // and one on the other inside wall
            const ou = sideHi ? r.lo + 0.27 : r.hi - 0.27;
            const pc = piece("shelf", ou, v0 + 2.9, -sdir, 0, { len: 2.4, deep: 0.5, h: 2.0 });
            if (pc && k) { at(ou, v0 + 2.9, -sdir, 0); archive(k, fy, 2.4, 2.0, 5); }
          }
          if (k) {
            // boards leaning in a stack under the back window, a bundle of posts on the floor
            at(r.c, Bi, 0, -1);
            for (let i = 0; i < 5; i++) k.box(0, fy + 0.27, 0.07 + i * 0.03, 0.76, 0.52, 0.02, 0xfbfaf6, "solid", -0.16);
            sh.quad(k, "sold2", 0, fy + 0.27, 0.07 + 4 * 0.03 + 0.0115, 0.74, 0.5, -0.16);
            for (let i = 0; i < 4; i++) k.box(0, fy + 0.05 + (i > 1 ? 0.1 : 0), 0.62 + (i % 2) * 0.11, 2.1, 0.09, 0.09, 0xf4f3ee);
            k.box(0, fy + 0.11, 0.68, 0.06, 0.24, 0.26, 0x2a4f8f);                                   // the strap round them
          }
        }
      }
      // prints along the corridor, on the closing room's back wall
      if (k) {
        at(0, vM + T / 2, 0, 1);
        framed(k, sh, "card3", -1.5, fy + 1.6, 0.6, 0.42, C.oakD);
        framed(k, sh, "card7", 0, fy + 1.6, 0.6, 0.42, C.oakD);
        framed(k, sh, "card1", 1.5, fy + 1.6, 0.6, 0.42, C.oakD);
      }
    }

    yield;
    // ---- build: one mesh per finish, one for the print ----
    if (b.group && b.group.isObject3D) {
      const grp = new THREE.Group();
      grp.name = "realtor-office";
      if (k) k.build(grp);
      sh.build(grp);
      if (grp.children.length) {
        b.group.add(grp);
        if (CBZ.interiorTrackFixture) { try { CBZ.interiorTrackFixture("realtor-office", b, grp); } catch (e) {} }
      }
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return true;
  }

  CBZ.realtorOffice = { plan: plan, furnish: furnish };
})();
