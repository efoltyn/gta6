/* ============================================================
   city/realtor_office.js: KEYSTONE REALTY, the estate agency.

   What it sells is what this world has for sale. Every card, board, leaflet
   and screen is a home out of the property ledger (city/zillow.js) with its
   photograph (city/homephoto.js), its price today, its address, beds, baths
   and square feet; bought, it says SOLD. A card is a thing to use: it opens
   the listing's page on the phone, or gives directions.

     THE SALES FLOOR, the front nine metres, open to the street:
       - lit pockets on cables behind the shop glass, a sheet to the street
         and one to the room, and beside the door the feature board: the
         dearest house on the books;
       - the reception counter facing the door;
       - on one side a model of the town as it stands, a model house on its
         table, a sofa and armchairs, the wall of listings with the leaflet
         rack at one end of it and the agency's own yard sign (city/
         salesign.js), the board it stands at a kerb, at the other;
       - on the other four agents' desks, a laptop on each turned to the
         client with a listing up, a meeting table under framed
         photographs, the listings map.
     Nothing stands within a metre and a half of the window's cards, and no
     display shows a home twice.
     A WALL, and behind it what the staff need: a glazed closing room, a hall
     either side (the lift in one, the stair at the end of the other), and off
     the corridor behind it the principal's office, the kitchen and the store.

   CBZ.realtorPlan(b) is the plan, a pure function of the shell record in
   the door's own frame (u along the door wall, v into the building from the
   wall's outer face). city/buildings.js asks it for the counter and the
   agent's spot; its interior dresser then calls CBZ.realtorOffice.furnish(b).

   Walls and the bodies of solid things are the shell's own boxes (b.lbox).
   Detail is one merged store fixture kit (city/gunstore.js) and everything
   printed is one painted sheet, shared by every office of the agency.

   A shell too small for rooms gets the sales floor only: the name and a row
   of photographs on the wall behind the counter, a sofa on a rug under the
   listings, two desks. A town's estate agent (city/towngen.js stands its own
   counter) gets the same round that counter.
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
     THE BOOK, AND ITS PRINT. Every card, board, leaflet and screen in the
     office is a real home of this world that is up for sale (city/zillow.js),
     with its photograph (city/homephoto.js) and today's price; bought, it says
     SOLD. All of it is one painted sheet, kept, and painted again a cell at a
     time when a price or an owner has changed while somebody is there to see.
     ========================================================================== */
  const AW = 2048, AH = 1024, CARDS = 18;
  const CELL = {
    feature: [0, 660, 600, 364], screen0: [600, 660, 320, 200], screen1: [920, 660, 320, 200],
    brand: [600, 860, 640, 80], header: [600, 940, 400, 50], plaque: [1000, 940, 240, 60],
    map: [1240, 660, 416, 270], logo: [1240, 930, 240, 60],
    panel: [1656, 660, 300, 220], rider: [1656, 880, 300, 75], sold: [1656, 955, 276, 69],
    cert0: [1956, 660, 92, 122], cert1: [1956, 782, 92, 122], leaf: [1956, 908, 92, 104],
    blue: [1824, 368, 224, 160], notice: [1824, 528, 224, 132], rug: [1824, 0, 224, 208], copy: [1824, 208, 112, 56],
    star: [0, 692, 600, 236],                                          // the feature's photograph, clear of its ribbon
  };
  const PHOTO_H = 148;
  for (let i = 0; i < CARDS; i++) {
    const x = (i % 6) * 304, y = ((i / 6) | 0) * 220;
    CELL["card" + i] = [x, y, 304, 220];
    // the same print again, cut: its photograph alone (a frame), that cropped (a leaflet's front), the lines under it
    CELL["photo" + i] = [x, y, 304, PHOTO_H]; CELL["snap" + i] = [x + 42, y, 220, PHOTO_H]; CELL["strip" + i] = [x, y + PHOTO_H + 4, 304, 220 - PHOTO_H - 4];
  }
  const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
  const GREEN = "#1f4a41", GOLD = "#d9b866", CREAM = "#f4f1e8", PAPER = "#fbfaf6", INK = "#1b1d21", GREY = "#565c64", RED = "#c1202a";
  function fit(g, text, maxW, px, weight) {
    do { g.font = (weight || "700") + " " + px + "px " + FONT; px -= 1; } while (px > 7 && g.measureText(text).width > maxW);
  }
  // the keystone of an arch, the agency's mark
  function keystone(g, cx, cy, r, col) {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(cx - r * 0.75, cy - r); g.lineTo(cx + r * 0.75, cy - r); g.lineTo(cx + r * 0.45, cy + r); g.lineTo(cx - r * 0.45, cy + r); g.closePath(); g.fill();
  }
  const money = function (n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); };
  function facts(f) { return f.beds + " bed   " + f.baths + " bath   " + f.sqft.toLocaleString("en-US") + " sq ft"; }

  /* ---- WHICH HOMES ARE IN THE WINDOW, asked of the ledger as it stands today.
     The feature is the dearest house with grounds of its own; the rest are taken
     evenly down the price list so a cottage hangs beside a mansion. A plain
     flat-roofed box is sold, but nobody puts it in a window. ---------------- */
  function flatBox(r) {
    const b = r.lot.building, F = b.far || {}, roof = b.roofKind || F.roof || "flat";
    if (r.lot.outskirtsId || b.view || (b.home && b.home.tier >= 5)) return false;       // (a modern villa is flat on purpose)
    return roof === "flat" && (b.storeys || 1) <= 4;
  }
  const isFlat = function (r) { const b = r.lot.building; return !r.lot.outskirtsId && !b.view && (b.storeys || 1) > 4; };
  function grounds(r) { const l = r.lot, b = l.building, p = l.parcel || l; return !!b.view || (p.w || 0) * (p.d || 0) > (b.w || 0) * (b.d || 0) * 1.6; }
  function pickBook() {
    const Z = CBZ.cityZillow; if (!Z || !Z.listings || !Z.facts) return null;
    const L = Z.listings(); if (!L || !L.length) return null;
    let up = L.filter(function (r) { return r.category === "residence" && r.marketable && !r.lot.metroHome && r.lot.building && !r.lot.demolished && (r.lot.forSale || r.homeListed) && !Z.isOwned(r); });
    if (!up.length) return null;
    up.sort(function (a, b) { return Z.buyPriceOf(b) - Z.buyPriceOf(a) || (a.id < b.id ? -1 : 1); });
    const good = up.filter(function (r) { return !flatBox(r); }); if (good.length) up = good;
    const house = function (r) { return !isFlat(r) && (Z.onMarket(r) || r.lot.outskirtsId); };
    const top = up.find(function (r) { return house(r) && grounds(r); }) || up.find(house) || up[0];
    const rest = up.filter(function (r) { return r !== top; }), n = Math.min(CARDS, rest.length), out = [];
    for (let i = 0; i < n; i++) out.push(rest[Math.floor(i * rest.length / n)]);
    // mixed through the window, the same way every time
    const H = CBZ.hash01 || function (x, z) { return (Math.abs(x * 7 + z * 3) % 97) / 97; };
    out.sort(function (a, b) { return H(a.lot.cx, a.lot.cz, 77) - H(b.lot.cx, b.lot.cz, 77); });
    return { top: top, cards: out };
  }

  const Print = { canvas: null, g: null, tex: null, mat: null, lit: null, arena: null, reg: null, day: 0, slots: null, here: null, mapped: false, due: 0, dirty: false };
  function cell(name, fn) {
    const c = CELL[name], g = Print.g; if (!c || !g) return;
    g.save(); g.beginPath(); g.rect(c[0], c[1], c[2], c[3]); g.clip(); g.translate(c[0], c[1]);
    try { fn(g, c[2], c[3]); } catch (e) { console.error("[realtor print]", name, e); }
    g.restore(); Print.dirty = true;
  }
  // a photograph filling a rectangle; until it is back from the shop, the agency's card
  function photo(g, img, x, y, w, h) {
    if (!img) { g.fillStyle = "#cfd6d2"; g.fillRect(x, y, w, h); keystone(g, x + w / 2, y + h / 2, Math.min(w, h) * 0.16, "#a9b5af"); return; }
    const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1, k = Math.max(w / iw, h / ih), sw = w / k, sh = h / k;
    g.drawImage(img, (iw - sw) / 2, (ih - sh) * 0.55, sw, sh, x, y, w, h);
  }
  function ribbon(g, w, h, s) {                                       // SOLD, across the corner of the photograph
    g.save(); g.translate(w * 0.5, h * 0.5); g.rotate(-0.32); g.fillStyle = RED; g.fillRect(-w, -s * 0.62, w * 2, s * 1.24);
    g.fillStyle = "#ffffff"; g.fillRect(-w, -s * 0.54, w * 2, 2); g.fillRect(-w, s * 0.5, w * 2, 2);
    g.textAlign = "center"; g.textBaseline = "middle"; g.font = "900 " + Math.round(s) + "px " + FONT; g.fillText("SOLD", 0, s * 0.06); g.restore();
  }
  // what is on the sheet already stays there: a price needs no photograph again
  function pic(S, g, x, y, w, h, size) {
    if (S.img || !S.had) photo(g, S.img, x, y, w, h);
    if (isFlat(S.rec)) {                                              // (a flat is sold as a flat, whatever tower is in the picture)
      const p = Math.max(7, Math.round(size * 0.28)); g.fillStyle = "#173a33"; g.fillRect(x, y, p * 7.6, p * 1.7);
      g.fillStyle = CREAM; g.textAlign = "left"; g.textBaseline = "middle"; g.font = "800 " + p + "px " + FONT; g.fillText("APARTMENT", x + p * 0.6, y + p * 0.9);
    }
    if (S.owned) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); ribbon(g, w, h, size); g.restore(); }
  }
  function paintCard(i, S) {
    cell("card" + i, function (g, w, h) {
      const f = S.f;
      pic(S, g, 0, 0, w, PHOTO_H, 44);
      g.fillStyle = PAPER; g.fillRect(0, PHOTO_H, w, h - PHOTO_H);
      g.fillStyle = GREEN; g.fillRect(0, PHOTO_H, w, 4);
      g.textBaseline = "middle"; g.textAlign = "left";
      const t = S.owned ? "SOLD" : money(f.price), where = f.named ? f.name + ", " + f.address : f.address;
      g.fillStyle = S.owned ? RED : INK; fit(g, t, w * 0.62, 29, "800"); g.fillText(t, 10, PHOTO_H + 21);
      g.fillStyle = INK; fit(g, facts(f), w - 20, 16, "700"); g.fillText(facts(f), 10, PHOTO_H + 44);
      g.fillStyle = GREY; fit(g, where, w - 20, 13, "500"); g.fillText(where, 10, PHOTO_H + 62);
      keystone(g, w - 80, PHOTO_H + 19, 8, GREEN);
      g.fillStyle = GREEN; g.font = "800 10px " + FONT; g.fillText("KEYSTONE", w - 68, PHOTO_H + 14); g.font = "500 10px " + FONT; g.fillText("REALTY", w - 68, PHOTO_H + 26);
    });
  }
  function paintFeature(S) {
    const B = agency();
    cell("feature", function (g, w, h) {
      const ph = h - 92;
      pic(S, g, 0, 0, w, ph, 84);
      g.fillStyle = "#173a33"; g.fillRect(0, 0, 214, 30);
      g.fillStyle = GOLD; g.textBaseline = "middle"; g.textAlign = "left"; g.font = "800 14px " + FONT; g.fillText("THE RESIDENCE OF THE SEASON", 10, 16, 196);
      g.fillStyle = GREEN; g.fillRect(0, ph, w, h - ph); g.fillStyle = GOLD; g.fillRect(0, ph, w, 4);
      const f = S.f, nm = (f.named ? f.name : f.address).toUpperCase();
      g.fillStyle = CREAM; fit(g, nm, w * 0.56, 34, "800"); g.fillText(nm, 18, ph + 32);
      g.fillStyle = GOLD; g.textAlign = "right"; fit(g, S.owned ? "SOLD" : money(f.price), w * 0.38, 38, "800"); g.fillText(S.owned ? "SOLD" : money(f.price), w - 18, ph + 32);
      g.fillStyle = CREAM; g.textAlign = "left"; g.font = "500 17px " + FONT; g.fillText((f.named ? f.address + "    " : "") + facts(f), 18, ph + 68, w * 0.66);
      g.textAlign = "right"; g.fillText(B.agent + "  " + B.phone, w - 18, ph + 68, w * 0.3);
    });
  }
  // a screen with a listing's page up
  function paintScreen(i, S) {
    cell("screen" + i, function (g, w, h) {
      g.fillStyle = "#f7f8f8"; for (const q of [[0, 18, w, 7], [0, 25, 8, 118], [204, 25, w - 204, 118], [0, 143, w, h - 143]]) g.fillRect(q[0], q[1], q[2], q[3]);
      g.fillStyle = GREEN; g.fillRect(0, 0, w, 18); keystone(g, 12, 9, 5, GOLD);
      g.fillStyle = CREAM; g.textAlign = "left"; g.textBaseline = "middle"; g.font = "700 9px " + FONT; g.fillText("KEYSTONE REALTY", 22, 10);
      g.font = "500 8px " + FONT; g.fillText("Buy     Rent     Sell     Agents", w - 128, 10);
      const f = S.f; pic(S, g, 8, 25, 196, 118, 34);
      g.fillStyle = S.owned ? RED : INK; fit(g, S.owned ? "SOLD" : money(f.price), 100, 20, "800"); g.fillText(S.owned ? "SOLD" : money(f.price), 212, 38);
      g.fillStyle = INK; fit(g, f.address, 100, 10, "700"); g.fillText(f.address, 212, 56);
      g.fillStyle = GREY; g.font = "500 9px " + FONT; [f.beds + " bedrooms", f.baths + " bathrooms", f.sqft.toLocaleString("en-US") + " sq ft", f.storeys + (f.storeys === 1 ? " storey" : " storeys")].forEach(function (t, k) { g.fillText(t, 212, 74 + k * 13); });
      g.fillStyle = "#2a6fd0"; g.fillRect(212, 126, 100, 17); g.fillStyle = "#ffffff"; g.textAlign = "center"; g.font = "700 9px " + FONT; g.fillText("Arrange a viewing", 262, 135);
      g.fillStyle = "#c9ced2"; for (let r = 0; r < 4; r++) g.fillRect(8, 152 + r * 11, (w - 16) * (r === 3 ? 0.5 : 0.96), 4);
    });
  }
  // a pocket with no home in it: a card of the agency's own, a different one each
  const SPARE = [["THINKING OF SELLING?", "Ask inside for a free valuation"], ["HOMES WANTED", "Buyers waiting in this town"], ["LAND WANTED", "Any size, any condition"],
    ["FIRST HOME?", "We go through it with you, step by step"], ["MORTGAGES", "Rates from every bank in town"], ["LETTING", "We find the tenant and keep the books"]];
  function paintSpare(i, n) {
    const t = SPARE[n % SPARE.length];
    cell("card" + i, function (g, w, h) {
      g.fillStyle = n % 2 ? "#173a33" : GREEN; g.fillRect(0, 0, w, h); keystone(g, w / 2, PHOTO_H * 0.42, 40, GOLD);
      g.fillStyle = PAPER; g.fillRect(0, PHOTO_H, w, h - PHOTO_H); g.fillStyle = GOLD; g.fillRect(0, PHOTO_H, w, 4);
      g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = INK; fit(g, t[0], w - 20, 25, "800"); g.fillText(t[0], 10, PHOTO_H + 25);
      g.fillStyle = GREY; fit(g, t[1], w - 20, 15, "500"); g.fillText(t[1], 10, PHOTO_H + 51);
    });
  }
  function agency() { return CBZ.saleSign ? CBZ.saleSign.broker() : { agency: "Keystone Realty", agent: "The office", phone: "" }; }

  // what never changes
  function paintFixed() {
    const g0 = Print.g; g0.fillStyle = PAPER; g0.fillRect(0, 0, AW, AH);
    const wide = function (px) { return function (g, w, h) {
      g.fillStyle = GREEN; g.fillRect(0, 0, w, h); keystone(g, h * 0.95, h * 0.5, h * 0.29, GOLD);
      g.textAlign = "left"; g.textBaseline = "middle"; g.fillStyle = CREAM;
      do { g.font = "800 " + px + "px " + FONT; px--; } while (px > 8 && g.measureText("KEYSTONE REALTY").width > w - h * 1.9);
      g.fillText("KEYSTONE", h * 1.5, h * 0.53); const x1 = h * 1.5 + g.measureText("KEYSTONE ").width;
      g.fillStyle = GOLD; g.font = "400 " + (px + 1) + "px " + FONT; g.fillText("REALTY", x1, h * 0.53);
    }; };
    cell("brand", wide(52)); cell("logo", wide(24));
    cell("header", function (g, w, h) {
      g.fillStyle = GREEN; g.fillRect(0, 0, w, h);
      g.fillStyle = CREAM; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "800 31px " + FONT; g.fillText("HOMES FOR SALE", w / 2, h * 0.5);
      g.fillStyle = GOLD; g.fillRect(w * 0.04, h - 6, w * 0.92, 2);
    });
    cell("plaque", function (g, w, h) {
      g.fillStyle = "#b8963e"; g.fillRect(0, 0, w, h); g.strokeStyle = "#6a5220"; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = "#2a2110"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "800 20px " + FONT; g.fillText(CBZ.frontier ? "THE TOWN" : "THE CITY", w / 2, h * 0.36); g.font = "600 12px " + FONT; g.fillText("EVERY LOT, AS IT STANDS", w / 2, h * 0.7);
    });
    const cert = function (title, line2, seal) {
      return function (g, w, h) {
        g.fillStyle = "#f6f1e2"; g.fillRect(0, 0, w, h);
        g.strokeStyle = GREEN; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); g.strokeStyle = "#b8963e"; g.lineWidth = 1; g.strokeRect(9, 9, w - 18, h - 18);
        g.fillStyle = GREEN; g.textAlign = "center"; g.textBaseline = "middle";
        fit(g, title, w - 24, 11, "800"); g.fillText(title, w / 2, 28); fit(g, line2, w - 24, 8, "600"); g.fillText(line2, w / 2, 40);
        g.fillStyle = "#4a5058"; for (let i = 0; i < 4; i++) g.fillRect(18, 52 + i * 8, (w - 36) * (i === 3 ? 0.55 : 1), 1.6);
        g.fillStyle = seal; g.beginPath(); g.arc(w / 2, h - 25, 10, 0, Math.PI * 2); g.fill(); g.fillStyle = "#f6f1e2"; g.beginPath(); g.arc(w / 2, h - 25, 6, 0, Math.PI * 2); g.fill();
      };
    };
    cell("cert0", cert("LICENSED BROKER", "STATE REAL ESTATE BOARD", "#b8963e"));
    cell("cert1", cert("AGENCY OF THE YEAR", "PROPERTY AWARDS", "#c8202b"));
    cell("blue", function (g, w, h) {                        // a floor plan
      g.fillStyle = "#f7f5ee"; g.fillRect(0, 0, w, h);
      g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(18, 20, w - 36, h - 42);
      g.lineWidth = 2; g.beginPath();
      g.moveTo(w * 0.42, 20); g.lineTo(w * 0.42, h * 0.52); g.moveTo(18, h * 0.52); g.lineTo(w * 0.6, h * 0.52);
      g.moveTo(w * 0.68, h * 0.52); g.lineTo(w - 18, h * 0.52); g.moveTo(w * 0.68, h * 0.52); g.lineTo(w * 0.68, h - 22); g.stroke();
      g.fillStyle = "#4a5058"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "700 9px " + FONT;
      g.fillText("LIVING", w * 0.7, h * 0.33); g.fillText("KITCHEN", w * 0.25, h * 0.33); g.fillText("BED 1", w * 0.38, h * 0.7); g.fillText("BED 2", w * 0.82, h * 0.7);
      g.fillStyle = RED; g.textAlign = "left"; g.font = "800 9px " + FONT; g.fillText("GROUND FLOOR", 18, 11);
    });
    cell("notice", function (g, w, h) {                      // the staff notice board: cork and what is pinned to it
      g.fillStyle = "#b98d5c"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? "rgba(90,60,30,0.25)" : "rgba(230,200,150,0.25)"; g.fillRect((i * 97) % w, (i * 53) % h, 3, 2); }
      const sheet = function (x, y, ww, hh, col, rot) {
        g.save(); g.translate(x + ww / 2, y + hh / 2); g.rotate(rot); g.fillStyle = col; g.fillRect(-ww / 2, -hh / 2, ww, hh);
        g.fillStyle = "rgba(40,44,50,0.7)"; for (let i = 0; i < Math.floor(hh / 9) - 1; i++) g.fillRect(-ww / 2 + 5, -hh / 2 + 8 + i * 8, (ww - 10) * (i % 3 === 2 ? 0.6 : 1), 1.6);
        g.fillStyle = RED; g.beginPath(); g.arc(0, -hh / 2 + 4, 3, 0, Math.PI * 2); g.fill(); g.restore();
      };
      sheet(8, 10, 60, 72, PAPER, -0.03); sheet(78, 14, 50, 58, "#f6e7a8", 0.04); sheet(140, 9, 74, 46, PAPER, 0.02);
      sheet(142, 62, 66, 62, "#dfe9f2", -0.05); sheet(16, 90, 108, 36, PAPER, 0.02);
    });
    if (CBZ.saleSign) cell("sold", function (g, w, h) { CBZ.saleSign.paintPart(g, w, h, "sold", {}); });
    // what a leaflet says under the photograph, and its small print
    cell("copy", function (g, w, h) {
      g.fillStyle = PAPER; g.fillRect(0, 0, w, h); g.fillStyle = GREEN; g.fillRect(7, 4, 44, 3);
      g.fillStyle = "#8a9096"; for (let i = 0; i < 5; i++) { g.fillRect(7, 12 + i * 6, i === 4 ? 26 : 45, 1.6); g.fillRect(60, 12 + i * 6, i === 3 ? 30 : 45, 1.6); }
      g.fillStyle = GOLD; g.fillRect(7, 47, w - 14, 1.5);
    });
    /* A QUARTER OF A RUG, its outer corner at the top left: a border between two
       lines, a lattice in the field. Woven, so nothing in it has a hard edge. */
    cell("rug", function (g, w, h) {
      g.fillStyle = "#7d8d86"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#a9b5a8"; g.lineWidth = 2.4;
      for (let q = -h; q < w + h; q += 28) { g.beginPath(); g.moveTo(q, 0); g.lineTo(q + h, h); g.moveTo(q, h); g.lineTo(q + h, 0); g.stroke(); }
      g.fillStyle = "#d9cfb6"; for (let y = 14; y < h + 14; y += 14) for (let x = (y / 14) % 2 ? 0 : 14; x < w + 14; x += 28) { g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillRect(-2.6, -2.6, 5.2, 5.2); g.restore(); }
      const band = function (i0, i1, col) { g.fillStyle = col; g.fillRect(i0, i0, w - i0, i1 - i0); g.fillRect(i0, i0, i1 - i0, h - i0); };
      band(0, 7, "#1c3a34"); band(7, 10, "#d9cfb6"); band(10, 34, "#23483f"); band(34, 37, "#d9cfb6"); band(37, 42, "#1c3a34");
      g.fillStyle = "#b99a55";
      for (let q = 34; q < w + 12; q += 24) { g.beginPath(); g.moveTo(q - 8, 22); g.lineTo(q, 14); g.lineTo(q + 8, 22); g.lineTo(q, 30); g.closePath(); g.fill(); }
      for (let q = 34; q < h + 12; q += 24) { g.beginPath(); g.moveTo(22, q - 8); g.lineTo(14, q); g.lineTo(22, q + 8); g.lineTo(30, q); g.closePath(); g.fill(); }
      g.globalAlpha = 0.1; for (let y = 0; y < h; y += 2) { g.fillStyle = (y >> 1) % 2 ? "#000000" : "#ffffff"; g.fillRect(0, y, w, 1); } g.globalAlpha = 1;
    });
    for (let i = 0; i < CARDS; i++) paintSpare(i, i);
  }

  /* THE LISTINGS MAP on the agents' wall: the ground these homes stand on, the
     built lots, the roads' own lines where the town has them, a pin for every
     home in the window (red; green once it is sold), the office in gold. */
  function paintMap() {
    const A = CBZ.city && CBZ.city.arena; if (!A) return;
    const homes = [Print.slots.top].concat(Print.slots.cards), here = Print.here;
    cell("map", function (g, w, h) {
      g.fillStyle = "#a9c6d6"; g.fillRect(0, 0, w, h);
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      const see = function (x, z) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
      for (const S of homes) see(S.rec.lot.cx, S.rec.lot.cz); if (here) see(here.x, here.z);
      const top = 24, pad = 26, k = Math.min((w - pad * 2) / Math.max(60, x1 - x0), (h - top - pad * 2) / Math.max(60, z1 - z0));
      const X = function (x) { return w / 2 + (x - (x0 + x1) / 2) * k; }, Y = function (z) { return top + (h - top) / 2 + (z - (z0 + z1) / 2) * k; };
      const step = 8;
      for (let py = top; py < h; py += step) for (let px = 0; px < w; px += step) {
        const x = (px + step / 2 - w / 2) / k + (x0 + x1) / 2, z = (py + step / 2 - top - (h - top) / 2) / k + (z0 + z1) / 2;
        let y = null; try { y = A.groundHeightAt ? A.groundHeightAt(x, z) : CBZ.groundBaseAt ? CBZ.groundBaseAt(x, z) : 0; } catch (e) {}
        const sea = CBZ.cityWaterAt ? CBZ.cityWaterAt(x, z) : y == null || y < -0.4;
        if (sea) continue;
        g.fillStyle = y > 40 ? "#cfcab6" : y > 14 ? "#d8dcc0" : "#e4e6cf"; g.fillRect(px, py, step + 0.5, step + 0.5);
      }
      const lots = [].concat(A.lots || [], (A.annex && A.annex.lots) || []);
      g.fillStyle = "#b9b29d";
      for (const l of lots) { const ww = Math.max(2, (l.w || 20) * k * 0.86), dd = Math.max(2, (l.d || 20) * k * 0.86); g.fillRect(X(l.cx) - ww / 2, Y(l.cz) - dd / 2, ww, dd); }
      const pin = function (x, z, col, r) {
        const px = X(x), py = Y(z);
        g.fillStyle = col; g.beginPath(); g.arc(px, py - r * 1.9, r, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(px, py); g.closePath(); g.fill();
        g.fillStyle = "#ffffff"; g.beginPath(); g.arc(px, py - r * 1.9, r * 0.4, 0, Math.PI * 2); g.fill();
      };
      for (const S of homes) pin(S.rec.lot.cx, S.rec.lot.cz, S.owned ? "#2f7a52" : RED, 5.5);
      if (here) pin(here.x, here.z, "#b8892b", 7);
      g.fillStyle = GREEN; g.fillRect(0, 0, w, top); g.fillStyle = CREAM; g.textAlign = "left"; g.textBaseline = "middle"; g.font = "800 13px " + FONT; g.fillText("OUR LISTINGS", 10, 13);
      g.textAlign = "right"; g.font = "500 10px " + FONT; g.fillText("Red: for sale   Green: sold   Gold: this office", w - 10, 13);
    });
  }

  function makePrint() {
    if (Print.mat) return;
    /* THE SHEET IS KEPT as a canvas and painted a cell at a time: a card that
       changes needs its own photograph only, never everybody's. So core/
       texfree.js is told to leave it alone: neither shrunk to a wall poster's
       size on a phone nor given back once it is on the card (the next card
       painted would be alone on a blank sheet). Three megabytes on a phone. */
    const S = CBZ.deviceClass === "phone" ? 0.6 : CBZ.isMobileDevice ? 0.7 : 1, c = document.createElement("canvas");
    c.width = Math.round(AW * S); c.height = Math.round(AH * S); c._cbzKeepSize = true;
    Print.canvas = c; Print.g = c.getContext("2d");
    if (Print.g) { Print.g.scale(c.width / AW, c.height / AH); Print.g.imageSmoothingQuality = "high"; paintFixed(); }
    const t = Print.tex = new THREE.CanvasTexture(c), R = CBZ.renderer;
    if (R && THREE.SRGBColorSpace && R.outputColorSpace === THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    if (CBZ.texKeep) CBZ.texKeep(t);
    try { t.anisotropy = R && R.capabilities ? Math.min(8, R.capabilities.getMaxAnisotropy()) : 4; } catch (e) {}
    // (a sheet lies half a millimetre over its card or board: from across the
    // street the depth buffer cannot tell the two apart, and the paper won)
    const o = { map: t, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };
    Print.mat = new THREE.MeshLambertMaterial(o);
    // the cards in their lit pockets, the feature's light box and the screens
    Print.lit = new THREE.MeshLambertMaterial(Object.assign({ emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.42 }, o));
    Print.mat._shared = Print.lit._shared = t._shared = true;
    Print.dirty = false;
  }

  /* ---- KEPT TRUE ---------------------------------------------------------------- */
  const offices = [];                                     // { b, x, z, grp, tokens, model }
  function slot(rec) { return { rec: rec, f: null, sig: "", owned: false, img: null, had: false, asked: false, again: 0, news: false }; }
  let clock = 0, tickT = 0, priceT = 0, upT = 0, printing = null;
  /* THE LIST IS LIVE. It is taken again each morning, and at once when the ledger
     is another one or a house in it is gone. Who was bought today says SOLD until
     then; a home that stays in the book keeps its photograph. */
  const today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  function openBook(look) {
    const A = CBZ.city && CBZ.city.arena; if (!A) return false;
    const P = Print.slots;
    if (P && Print.arena === A && (!look || Print.reg === A.realty && Print.day === today() && ![P.top].concat(P.cards).some(function (S) { return S.rec.lot.demolished; }))) return true;
    const B = pickBook(); if (!B) return !!P && Print.arena === A;
    const had = new Map(); if (P) for (const S of [P.top].concat(P.cards)) if (S.img) had.set(S.rec.id, S.img);
    const put = function (rec, was) { if (was && was.rec === rec) return was; const S = slot(rec), im = had.get(rec.id); if (im) { S.img = im; S.asked = true; } return S; };
    Print.arena = A; Print.reg = A.realty; Print.day = today(); Print.mapped = false; priceT = 0;
    Print.slots = { top: put(B.top, P && P.top), cards: B.cards.map(function (r, i) { return put(r, P && P.cards[i]); }) };
    for (let i = B.cards.length; i < CARDS; i++) paintSpare(i, i - B.cards.length);
    return true;
  }
  /* What each home says now. An owner's change and a photograph come up at once;
     a price moves with the market all the time, so the cards are reprinted for
     that no more than twice a minute. */
  function see(S, prices, paint) {
    const Z = CBZ.cityZillow, owned = Z.isOwned(S.rec);
    if (!S.f || prices || S.news || owned !== S.owned) {
      const f = Z.facts(S.rec.id); if (!f) return;
      const sig = owned + "|" + f.price;
      if (S.owned && !owned && !S.img) S.asked = false;          // on the market again: a photograph without the ribbon
      if (S.owned !== owned) Print.mapped = false;
      S.f = f; S.owned = owned;
      if (sig !== S.sig || S.news) { S.sig = sig; S.news = false; paint(S); if (S.img) { S.had = true; if (CBZ.isMobileDevice) S.img = null; } }
    }
    if (!S.asked && clock > S.again && CBZ.homePhoto) {
      S.asked = true; Print.due++;
      CBZ.homePhoto.get(S.rec.lot, function (img) { Print.due--; if (img) { S.img = img; S.news = true; } else { S.asked = false; S.again = clock + 20; } });
    }
  }
  function paintTop(S) {
    paintFeature(S); paintScreen(0, S);
    if (!CBZ.saleSign) return;
    const I = CBZ.saleSign.info(S.rec.lot);
    for (const n of ["panel", "rider", "leaf"]) cell(n, function (g, w, h) { CBZ.saleSign.paintPart(g, w, h, n, I); });
  }
  // (a card at a time: the whole book painted in one step was 64 ms, on the way past the shop)
  function* refresh() {
    makePrint(); if (!Print.g || !openBook(clock > priceT)) return;
    const P = Print.slots, prices = clock > priceT; if (prices) priceT = clock + 30;
    yield; see(P.top, prices, paintTop);
    for (let i = 0; i < P.cards.length; i++) { yield; if (Print.slots !== P) return; see(P.cards[i], prices, function (S) { paintCard(i, S); if (i === 4) paintScreen(1, S); }); }
    yield; if (!Print.mapped) { Print.mapped = true; paintMap(); }
    // eighteen photographs coming in are a few uploads, not eighteen
    if (Print.dirty && (!Print.due || clock > upT)) { Print.dirty = false; upT = clock + 1.5; Print.tex.needsUpdate = true; }
  }
  function tick(dt) {
    clock += dt || 0; tickT -= dt || 0; if (tickT > 0) return; tickT = 0.5;
    const P = CBZ.player && CBZ.player.pos; if (!P || !offices.length || !CBZ.game || CBZ.game.mode !== "city") return;
    for (let i = offices.length - 1; i >= 0; i--) {
      const o = offices[i];
      if (!o.grp.parent) { offices.splice(i, 1); continue; }
      if (Math.abs(P.x - o.x) > 90 || Math.abs(P.z - o.z) > 90) continue;
      if (!o.placed) {
        o.placed = true; o.grp.updateWorldMatrix(true, false);
        for (const t of o.tokens) {
          _v.set(t.lx, t.y, t.lz).applyMatrix4(o.grp.matrixWorld); t.x = _v.x; t.z = _v.z; t.pos = { x: _v.x, y: _v.y, z: _v.z };
        }
        if (o.model) CBZ.inPieces(o.model(), { name: "realtor's model of the town", near: true });
      }
      Print.here = o; wire(); if (!printing || printing.done) printing = CBZ.inPieces(refresh(), { name: "realtor's window" });
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(47.1, tick);

  /* A LISTING IN THE HAND. The card under the view: its page on the phone, where
     it is bought, financed and shown on the map; or straight to directions. */
  function slotAt(t) { const P = Print.slots; return !P ? null : t.which === "top" ? P.top : P.cards[t.which] || null; }
  const _dir = new THREE.Vector3(), _eye = new THREE.Vector3(), picked = [];
  function cardAt(px, pz) {
    const cam = CBZ.camera; let best = null, bs = CBZ.touchMode ? 0.9 : 0.42;
    if (!cam || !Print.slots) return null;
    cam.getWorldDirection(_dir); cam.getWorldPosition(_eye);
    for (const o of offices) {
      if (!o.placed || Math.abs(px - o.x) > 40 || Math.abs(pz - o.z) > 40) continue;
      for (const t of o.tokens) {
        const dx = px - t.x, dz = pz - t.z;
        if (dx * dx + dz * dz > 9.6 || dx * t.nx + dz * t.nz < 0.1 || !slotAt(t)) continue;
        const ex = t.pos.x - _eye.x, ey = t.pos.y - _eye.y, ez = t.pos.z - _eye.z, l = Math.hypot(ex, ey, ez) || 1;
        const a = Math.acos(Math.max(-1, Math.min(1, (ex * _dir.x + ey * _dir.y + ez * _dir.z) / l))) - Math.atan2(t.w * 0.3, l);
        if (a < bs) { bs = a; best = t; }
      }
    }
    return best;
  }
  let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerFixtures) return;
    wired = true;
    I.registerFixtures({
      id: "realtor-listing", kind: "home-listing", prio: 7, thumb: true,
      reach: function () { return 3.1; }, dot: function () { return 0.3; },
      list: function (ctx, px, pz) { picked.length = 0; const t = cardAt(px, pz); if (t) picked.push(t); return picked; },
      name: function (t) { const S = slotAt(t); return S && S.f ? S.f.address + (S.owned ? ", sold" : ", " + money(S.f.price)) : "Listing"; },
      verbs: [
        { id: "realtor-open", slot: "e", prio: 3, label: "View listing",
          canShow: function (t) { return !!slotAt(t); },
          onSelect: function (t) { const S = slotAt(t); if (S && CBZ.cityOpenListing) CBZ.cityOpenListing("zl:" + S.rec.id); } },
        { id: "realtor-way", wheel: true, prio: 1, label: "Directions",
          canShow: function (t) { return !!(slotAt(t) && CBZ.fullMap && CBZ.fullMap.setWaypoint); },
          onSelect: function (t) { const S = slotAt(t); if (S) CBZ.fullMap.setWaypoint(S.rec.lot.cx, S.rec.lot.cz, S.f ? S.f.address : S.rec.name, { exact: true }); } },
      ],
    });
  }

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), _v = new THREE.Vector3();
  // `lit`: a card in a lit pocket or a screen (its own mesh, the same sheet)
  function Sheet() { this.a = { pos: [], uv: [], nor: [] }; this.b = { pos: [], uv: [], nor: [] }; this.tokens = []; }
  // a w x h rectangle of a cell, centred at (x, y, z) in kit k's frame, facing its +Z (turned by rx/ry/rz)
  // flip: 1 mirrors the print side to side, 2 top to bottom
  Sheet.prototype.quad = function (k, name, x, y, z, w, h, rx, ry, rz, lit, flip) {
    const c = CELL[name];
    if (!c) return this;
    const L = lit ? this.b : this.a;
    let u0 = (c[0] + 1.5) / AW, u1 = (c[0] + c[2] - 1.5) / AW, v1 = 1 - (c[1] + 1.5) / AH, v0 = 1 - (c[1] + c[3] - 1.5) / AH;
    if (flip & 1) { const t = u0; u0 = u1; u1 = t; } if (flip & 2) { const t = v0; v0 = v1; v1 = t; }
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e); _p.set(x, y, z);
    _m.compose(_p, _q, _one); _m.premultiply(k.F);
    const Q = [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]];
    _v.set(0, 0, 1).transformDirection(_m);
    const nx = _v.x, ny = _v.y, nz = _v.z;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      _v.set(Q[i][0], Q[i][1], 0).applyMatrix4(_m);
      L.pos.push(_v.x, _v.y, _v.z); L.uv.push(Q[i][2], Q[i][3]); L.nor.push(nx, ny, nz);
    }
    return this;
  };
  // a listing one can walk up to: the print, and where it hangs (building frame), for the verbs
  Sheet.prototype.listing = function (k, name, x, y, z, w, h, rx, ry, rz, lit, which) {
    this.quad(k, name, x, y, z, w, h, rx, ry, rz, lit);
    _e.set(rx || 0, ry || 0, rz || 0); _v.set(0, 0, 1).applyEuler(_e).transformDirection(k.F);
    const n = { x: _v.x, z: _v.z }; _v.set(x, y, z).applyMatrix4(k.F);
    this.tokens.push({ which: which != null ? which : name === "feature" ? "top" : +name.slice(4), lx: _v.x, y: _v.y, lz: _v.z, nx: n.x, nz: n.z, w: w });
    return this;
  };
  Sheet.prototype.build = function (group) {
    makePrint();
    for (const L of [this.a, this.b]) {
      if (!L.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(L.pos), 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(L.nor), 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(L.uv), 2));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, L === this.b ? Print.lit : Print.mat);
      mesh.name = "realtor-print";
      mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      group.add(mesh);
    }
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
    sh.quad(k, cell, x, y, 0.041, w, h);      // (the kit may move a card's face by 3.5 mm to clear another: a print a hair before it sank into it)
  }
  // A RUG, four quarters of one print. Frame: its centre on the floor
  function rug(k, sh, fy, w, d) {
    k.box(0, fy + 0.005, 0, w, 0.01, d, 0x1c3a34);
    for (const i of [-1, 1]) for (const j of [-1, 1]) sh.quad(k, "rug", i * w / 4, fy + 0.0105, j * d / 4, w / 2, d / 2, -Math.PI / 2, 0, 0, false, (i > 0 ? 1 : 0) + (j > 0 ? 2 : 0));
  }
  /* A LEAFLET, leaning back by rx: the photograph, its lines, the small print,
     the agency's name along the foot. (x, y, z) is the middle of its face. */
  function leaflet(k, sh, i, x, y, z, w, rx) {
    const h = w * 1.64, a = w * 148 / 220, b = w * 68 / 304, f = w / 4, c = h - a - b - f, co = Math.cos(rx), si = Math.sin(rx);
    let t = h / 2;
    for (const [name, hh] of [["snap" + i % CARDS, a], ["strip" + i % CARDS, b], ["copy", c], ["logo", f]]) { const dy = t - hh / 2; t -= hh; sh.quad(k, name, x, y + dy * co, z + dy * si, w, hh, rx); }
  }
  // an acrylic holder on a top with two leaflets side by side, its front along +Z
  function holder(k, sh, x, y, z, i) {
    k.box(x, y + 0.005, z, 0.3, 0.01, 0.13, 0, "glass"); k.box(x, y + 0.04, z + 0.05, 0.3, 0.07, 0.005, 0, "glass"); k.box(x, y + 0.115, z - 0.037, 0.3, 0.21, 0.005, 0, "glass", -0.22);
    for (const s of [-1, 1]) { k.box(x + s * 0.073, y + 0.122, z - 0.014, 0.136, 0.222, 0.022, C.white, "solid", -0.22); leaflet(k, sh, i + (s > 0 ? 1 : 0), x + s * 0.073, y + 0.1244, z - 0.0028, 0.134, -0.22); }
  }

  // LIT POCKETS ON CABLES behind the shop glass: two rows of three listings, a
  // sheet in each side. Frame: centre of the bay on the floor, +Z to the street.
  const PITCH = 0.69, CW = 0.6, CH = 0.434;
  function cables(k, fy, top, W, xs) {
    const y0 = fy + 0.016, y1 = top - 0.02;
    for (const y of [y0, y1]) k.box(0, y, 0, W + 0.12, 0.03, 0.05, C.steel, "metal");       // floor and ceiling rails
    for (const x of xs) {
      k.cyl(x, (y0 + y1) / 2, 0, 0.003, 0.003, y1 - y0, 0xc9ced3, "metal", 0, 0, 0, 4);
      k.cyl(x, y0 + 0.045, 0, 0.011, 0.011, 0.06, C.steel, "metal", 0, 0, 0, 6);            // the tensioner at its foot
    }
  }
  // one pocket: an aluminium edge, the lit panel in it, clamps to the cable either side
  function pocket(k, x, y, w, h) {
    k.box(x, y, 0, w + 0.004, h + 0.004, 0.012, 0xfff6e2, "glow");
    for (const s of [-1, 1]) {
      k.box(x, y + s * (h / 2 + 0.008), 0, w + 0.034, 0.016, 0.02, 0xc4c8cc, "metal");
      k.box(x + s * (w / 2 + 0.008), y, 0, 0.016, h, 0.02, 0xc4c8cc, "metal");
      for (const t of [-1, 1]) k.box(x + s * (w / 2 + 0.029), y + t * h * 0.36, 0, 0.026, 0.028, 0.026, C.steel, "metal");
    }
  }
  function displayBay(k, sh, fy, top, first) {
    const W = 3 * PITCH;
    cables(k, fy, top, W, [-1.5, -0.5, 0.5, 1.5].map(function (i) { return i * PITCH; }));
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
      const x = (c - 1) * PITCH, y = fy + 1.72 - r * 0.5, n = first + r * 3 + c;
      pocket(k, x, y, CW, CH);
      sh.listing(k, "card" + n % CARDS, x, y, 0.0072, CW, CH, 0, 0, 0, true);                          // to the street
      sh.listing(k, "card" + (n + 9) % CARDS, x, y, -0.0072, CW, CH, 0, Math.PI, 0, true);             // to the room
    }
  }
  // THE FEATURE BOARD: the dearest house on the books, a light box the width of the bay
  function featureBay(k, sh, fy, top) {
    const w = 1.86, h = w * 364 / 600, y = fy + 1.5;
    cables(k, fy, top, 2.07, [-0.985, 0.985]);
    pocket(k, 0, y, w, h);
    sh.listing(k, "feature", 0, y, 0.0072, w, h, 0, 0, 0, true);
    sh.listing(k, "feature", 0, y, -0.0072, w, h, 0, Math.PI, 0, true);
  }

  // THE AGENCY'S BOARD on its post, the one it stands at a kerb (city/salesign.js),
  // here in a shoe on a floor plate. Frame: the post's foot, +Z to the street; the arm runs to +X.
  function yardSign(k, sh, fy) {
    const B = CBZ.saleSign; if (!B) return;
    k.box(0.3, fy + 0.012, 0, 1.0, 0.024, 0.5, 0x3a3e44, "metal");            // floor plate
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(sx * 0.07, fy + 0.03, sz * 0.07, 0.012, 0.012, 0.014, C.steel, "metal");   // its bolts
    k.box(0, fy + 0.06, 0, 0.13, 0.07, 0.13, 0x3a3e44, "metal");              // the shoe the post stands in
    B.draw(k, fy, "yard", { ground: false });
    for (const q of B.faces("yard")) {
      if (q.part === "panel") sh.listing(k, q.part, q.x, fy + q.y, q.z + 0.0055, q.w, q.h, 0, 0, 0, false, "top"); else sh.quad(k, q.part, q.x, fy + q.y, q.z + 0.0055, q.w, q.h);
      if (q.back != null) sh.quad(k, q.part, q.x, fy + q.y, q.back - 0.0055, q.w, q.h, 0, Math.PI, 0);
    }
  }

  // A LAPTOP, open. Frame: its place on a top, the screen looking along +Z turned by ry
  function laptop(k, sh, x, y, z, ry, name, which) {
    const c = Math.cos(ry), s = Math.sin(ry), at = function (lz) { return [x + s * lz, z + c * lz]; };
    let p = at(0.02); k.box(p[0], y + 0.009, p[1], 0.36, 0.018, 0.25, 0xb9bdc2, "metal", 0, ry);
    p = at(0.0); k.box(p[0], y + 0.019, p[1], 0.31, 0.003, 0.11, 0x24272b, "solid", 0, ry);              // keys
    p = at(0.1); k.box(p[0], y + 0.0188, p[1], 0.1, 0.002, 0.06, 0x9ea3a8, "metal", 0, ry);              // trackpad
    // the lid leans back 15 degrees from its hinge at the back edge
    const G = k.F, L = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    k.F = new THREE.Matrix4().multiplyMatrices(G, L);
    k.box(0, 0.128, -0.135, 0.36, 0.235, 0.01, 0xb9bdc2, "metal", -0.26);
    k.box(0, 0.1295, -0.1293, 0.35, 0.224, 0.003, 0x101214, "gloss", -0.26);
    if (which != null) sh.listing(k, name, 0, 0.1305, -0.1268, 0.336, 0.21, -0.26, 0, 0, true, which); else sh.quad(k, name, 0, 0.1305, -0.1268, 0.336, 0.21, -0.26, 0, 0, true);
    k.F = G;
  }

  // AN AGENT'S DESK. Frame: its centre on the floor, +Z to the client. The top is
  // the furniture pen's solid; this is what stands under it and on it.
  function agentDesk(k, sh, fy, L, D, i) {
    const t = fy + 0.745;
    for (const s of [-1, 1]) k.box(s * (L / 2 - 0.02), fy + 0.355, 0, 0.04, 0.71, D - 0.02, C.white);                 // panel ends
    k.box(0, fy + 0.47, D / 2 - 0.09, L - 0.08, 0.46, 0.02, C.green);                                              // the modesty panel
    k.box(0, fy + 0.69, 0, L - 0.08, 0.04, D - 0.12, 0xcfccc3);                                                    // the frame the top sits on
    k.box(-(L / 2 - 0.25), fy + 0.36, -0.06, 0.4, 0.6, D - 0.2, 0xdedbd2);                                         // drawers
    for (let d = 0; d < 3; d++) { k.box(-(L / 2 - 0.25), fy + 0.17 + d * 0.19, -(D / 2 - 0.032), 0.384, 0.178, 0.016, C.white); k.box(-(L / 2 - 0.25), fy + 0.23 + d * 0.19, -(D / 2 - 0.018), 0.14, 0.012, 0.014, C.steel, "metal"); }
    // the client's side: the laptop turned to them with a listing up; the agent's: a screen, keys, a phone
    laptop(k, sh, -0.36, t, 0.06, 0.22, i % 2 ? "screen1" : "screen0", i % 2 ? 4 : "top");
    monitor(k, 0.34, t, 0.12, -0.16, 0.52);
    k.box(0.3, t + 0.009, -0.2, 0.42, 0.018, 0.13, 0x24272b); k.box(0.6, t + 0.012, -0.2, 0.06, 0.024, 0.1, 0x24272b);
    k.box(-0.02, t + 0.018, -0.16, 0.17, 0.036, 0.2, 0x202326); k.box(-0.07, t + 0.05, -0.16, 0.045, 0.03, 0.19, 0x2b2f33);
    // papers, a mug, the name plate, cards in a holder
    k.box(-0.42, t + 0.004, -0.2, 0.3, 0.008, 0.21, 0xf7f5ef); k.cyl(-0.28, t + 0.013, -0.2, 0.005, 0.005, 0.14, 0x1a2a55, "solid", Math.PI / 2, 0, 0.4);
    k.cyl(0.04, t + 0.05, 0.05, 0.04, 0.036, 0.095, i % 2 ? C.white : C.green, "gloss");
    k.box(0.06, t + 0.03, D / 2 - 0.06, 0.24, 0.055, 0.03, C.brass, "metal", -0.35);
    k.box(-0.68, t + 0.02, D / 2 - 0.09, 0.1, 0.04, 0.05, 0, "glass"); k.box(-0.68, t + 0.024, D / 2 - 0.09, 0.09, 0.034, 0.03, C.white);
  }

  // A RACK OF LEAFLETS against a wall: a cupboard for the spares, on it a sheet
  // leaning back between two posts, three shelves of three. Frame: the wall face at the floor, +Z into the room
  const RACK = { w: 0.66, d: 0.36 };
  function leafletRack(k, sh, fy, first) {
    const W = 0.6, lean = -0.16, zc = function (y) { return 0.3 - (y - 0.46) * 0.16; };
    k.box(0, fy + 0.03, 0.17, RACK.w - 0.06, 0.06, RACK.d - 0.06, 0x111214);
    k.box(0, fy + 0.225, 0.18, RACK.w, 0.33, RACK.d, C.oak); k.box(0, fy + 0.4, 0.185, RACK.w + 0.02, 0.022, RACK.d + 0.02, C.oakD);
    for (const s of [-1, 1]) { k.box(s * 0.162, fy + 0.225, 0.366, 0.312, 0.3, 0.012, C.oak); k.box(s * 0.03, fy + 0.3, 0.377, 0.012, 0.09, 0.012, C.steel, "metal"); }
    for (const s of [-1, 1]) { k.box(s * (W / 2 + 0.012), fy + 1.06, 0.045, 0.024, 1.3, 0.024, C.steel, "metal"); k.box(s * (W / 2 + 0.012), fy + 1.09, zc(1.09) + 0.02, 0.018, 1.32, 0.06, C.steel, "metal", lean); }
    k.box(0, fy + 1.09, zc(1.09), W, 1.32, 0.012, C.green, "solid", lean);
    sh.quad(k, "logo", 0, fy + 1.66, zc(1.66) + 0.0068, 0.56, 0.14, lean);
    for (let r = 0; r < 3; r++) {
      const y = 1.4 - r * 0.355, z = zc(y);
      k.box(0, fy + y - 0.155, z + 0.05, W, 0.01, 0.075, C.steel, "metal", lean); k.box(0, fy + y - 0.1, z + 0.082, W, 0.1, 0.005, 0, "glass", lean);
      for (let c = 0; c < 3; c++) {
        const x = (c - 1) * 0.196, t = 0.02 + ((r + c) % 3) * 0.008;                                 // some have gone faster than others
        k.box(x, fy + y, z + 0.008 + t / 2, 0.17, 0.279, t, C.white, "solid", lean);
        leaflet(k, sh, first + r * 3 + c, x, fy + y, z + 0.0092 + t, 0.168, lean);
      }
    }
  }

  // A PENDANT over a table or a counter
  function pendant(k, x, top, z, drop, r) {
    k.cyl(x, top - 0.012, z, 0.05, 0.05, 0.024, C.dark, "metal", 0, 0, 0, 12);
    k.cyl(x, top - drop / 2, z, 0.004, 0.004, drop, C.dark, "solid", 0, 0, 0, 4);
    k.cyl(x, top - drop - r * 0.34, z, r * 0.24, r, r * 0.68, C.green, "gloss", 0, 0, 0, 18);
    k.cyl(x, top - drop - r * 0.69, z, r * 0.95, r * 0.95, 0.008, 0xfff3da, "glow", 0, 0, 0, 18);
  }
  // spots on a track along the frame's X, turned down onto what hangs in front of them (toward `dz`)
  function track(k, x, y, z, L, n, dz) {
    k.box(x, y - 0.012, z, L, 0.024, 0.034, C.dark, "metal");
    for (let i = 0; i < n; i++) {
      const xx = x - L / 2 + (i + 0.5) * L / n;
      k.cyl(xx, y - 0.05, z, 0.008, 0.008, 0.06, C.dark, "metal", 0, 0, 0, 6);
      k.cyl(xx, y - 0.11, z + dz * 0.02, 0.034, 0.034, 0.12, C.dark, "metal", -dz * 0.6, 0, 0, 10);
      k.cyl(xx, y - 0.161, z + dz * 0.055, 0.029, 0.029, 0.006, 0xfff3da, "glow", -dz * 0.6, 0, 0, 10);
    }
  }

  // THE RECEPTION COUNTER. Frame: its centre on the floor, +Z to the door.
  // The body under the worktop is the shell's box (solid); L x D.
  function reception(k, sh, fy, L, D, staff, plantOn) {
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
    holder(k, sh, hx, ty, tz + 0.02, 11);
    k.cyl(-hx, ty + 0.007, tz, 0.045, 0.05, 0.014, 0x2b2f33, "metal");                 // the bell
    k.sphere(-hx, ty + 0.014, tz, 0.04, C.brass, "metal", 1, 0.75, 1);
    k.cyl(-hx, ty + 0.05, tz, 0.006, 0.006, 0.014, C.steel, "metal");
    k.box(-hx + 0.22, ty + 0.012, tz, 0.11, 0.024, 0.07, 0, "glass");                  // business cards
    k.box(-hx + 0.22, ty + 0.02, tz, 0.09, 0.03, 0.055, C.white);
    plantOn(L / 2 - 0.22, ty, tz);
  }

  // THE MODEL OF THE TOWN. Frame: the plinth's centre on the floor, +Z to the
  // door, +X along its length. The plinth is the shell's box (solid); what
  // stands on it is the town itself (townModel), laid when the town is known.
  const MH = 0.86 + 0.074, SCALE = 1 / 230;
  function modelTable(k, sh, fy, L, D) {
    const H0 = 0.86;
    k.box(0, fy + 0.04, 0, L - 0.2, 0.08, D - 0.2, 0x111214);                           // kick
    for (const sz of [-1, 1]) for (let i = 1; i < 3; i++) k.box(-L / 2 + 0.05 + (L - 0.1) * i / 3, fy + 0.47, sz * ((D - 0.1) / 2 + 0.001), 0.008, 0.72, 0.004, 0x15171a);   // panel joints
    for (const sx of [-1, 1]) k.box(sx * ((L - 0.1) / 2 + 0.001), fy + 0.47, 0, 0.004, 0.72, 0.008, 0x15171a);
    k.box(0, fy + H0 + 0.025, 0, L, 0.05, D, C.oak);                                    // the table edge
    k.box(0, fy + H0 + 0.05 + 0.012, 0, L - 0.08, 0.024, D - 0.08, 0x2a2d31);           // the model's own base
    const y = fy + MH, BL = L - 0.1, BD = D - 0.1;
    k.box(0, y + 0.004, 0, BL, 0.008, BD, C.grass);                                     // the land
    // the acrylic cover: five sheets, and its edges catch the light
    const CV = 0.62, cy = y + CV / 2, EC = 0xd7eef2, th = 0.008;
    k.box(0, y + CV, 0, BL + 0.02, th, BD + 0.02, 0, "glass");
    for (const sz of [-1, 1]) k.box(0, cy, sz * (BD / 2 + 0.006), BL + 0.02, CV, th, 0, "glass");
    for (const sx of [-1, 1]) k.box(sx * (BL / 2 + 0.006), cy, 0, th, CV, BD + 0.02, 0, "glass");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (BL / 2 + 0.006), cy, sz * (BD / 2 + 0.006), th, CV, th, EC, "gloss");
    for (const sz of [-1, 1]) k.box(0, y + CV, sz * (BD / 2 + 0.006), BL + 0.02, th, th, EC, "gloss");
    for (const sx of [-1, 1]) k.box(sx * (BL / 2 + 0.006), y + CV, 0, th, th, BD + 0.02, EC, "gloss");
    // the plate on the front that says what it is
    k.box(0, fy + 0.6, D / 2 - 0.05 + 0.008, 0.6, 0.16, 0.012, C.brass, "metal");
    sh.quad(k, "plaque", 0, fy + 0.6, D / 2 - 0.05 + 0.0145, 0.58, 0.145);
  }
  /* The lots round this office at 1:230, the way the streets really lie: the
     asphalt is what is left between the plots, a building stands as wide, as
     deep and as tall as it does out there, north to north. The office itself is
     in the agency's green, homes on the market have a red flag. `at`: the
     table's middle in the building's own frame; sx, sz: half the board there. */
  function* townModel(b, grp, at, sx, sz, fy) {
    const KIT = CBZ.storeFixtureKit, A = CBZ.city && CBZ.city.arena; if (!KIT || !A) return;
    const k = KIT.create(); k.frame(at.x, fy + MH + 0.008, at.z, 0);
    const cx = (b.ox || 0), cz = (b.oz || 0), S = SCALE, lots = [].concat(A.lots || [], (A.annex && A.annex.lots) || []);
    const WALLS = [0xe6dfd0, 0xd9c9b0, 0xe9e5db, 0xcdb08c, 0xdfe3e6, 0xc7a68f], ROOFS = [0x8a4b38, 0x5a5f66, 0x7a3b2e];
    // a rectangle in world metres, trimmed to the board
    const clip = function (x, z, w, d) {
      const x0 = Math.max(-sx, (x - cx - w / 2) * S), x1 = Math.min(sx, (x - cx + w / 2) * S), z0 = Math.max(-sz, (z - cz - d / 2) * S), z1 = Math.min(sz, (z - cz + d / 2) * S);
      return x1 - x0 > 0.012 && z1 - z0 > 0.012 ? { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 } : null;
    };
    let n = 0;
    for (const l of lots) {
      const w = l.w || 24, d = l.d || 24, r = clip(l.cx, l.cz, w + 18, d + 18); if (!r) continue;
      k.box(r.x, 0.0012, r.z, r.w, 0.0024, r.d, 0x55585d);                                                     // the road round the plot
    }
    for (const l of lots) {
      const w = l.w || 24, d = l.d || 24, p = clip(l.cx, l.cz, w + 3, d + 3), q = l.building; if (!p) continue;
      k.box(p.x, 0.0028, p.z, p.w, 0.0056, p.d, l.kind === "park" ? 0x5f8a50 : 0xcbc8bf);
      n++;
      if (!q || l.demolished || !(q.w > 1) || !(q.d > 1)) { const g = clip(l.cx, l.cz, w - 2, d - 2); if (g) k.box(g.x, 0.0048, g.z, g.w, 0.009, g.d, 0x6d9a58); continue; }
      const bx = q.ox != null ? q.ox : l.cx, bz = q.oz != null ? q.oz : l.cz, m = clip(bx, bz, q.w, q.d); if (!m) continue;
      const whole = Math.abs(m.w - q.w * S) < 1e-4 && Math.abs(m.d - q.d * S) < 1e-4, st = Math.max(1, q.storeys || 1), h = Math.min(0.56, Math.max(0.012, (st * (q.FH || 3.2)) * S));
      const me = q === b, tall = st > 7, col = me ? C.green : tall ? 0x4a6478 : WALLS[(n * 7) % 6], y = 0.0056;
      k.box(m.x, y + h / 2, m.z, m.w, h, m.d, col, tall ? "gloss" : "solid");
      // a line of glass (or, on a glass tower, a floor plate) at every storey, no closer than reads
      const lines = Math.min(CBZ.isMobileDevice ? 4 : tall ? 9 : 6, st), stp = h / lines;
      for (let i = 0; i < lines; i++) { if (tall) k.box(m.x, y + i * stp, m.z, m.w + 0.003, 0.0022, m.d + 0.003, 0xe8e6de); else if (!me) k.box(m.x, y + (i + 0.55) * stp, m.z, m.w + 0.0012, stp * 0.36, m.d + 0.0012, 0x3d4d5c, "gloss"); }
      if (st <= 2 && whole && (l.kind === "residence" || q.kind === "residence" || l.residential) && !me) {
        const rx = m.w >= m.d; gable(k, m.x, y + h, m.z, (rx ? m.w : m.d) + 0.006, (rx ? m.d : m.w) + 0.006, Math.min(m.w, m.d) * 0.3, ROOFS[n % 3], rx);
      } else {
        k.box(m.x, y + h + 0.0015, m.z, m.w + 0.003, 0.003, m.d + 0.003, 0xb9b4a8);
        k.box(m.x + m.w * 0.18, y + h + 0.007, m.z - m.d * 0.15, m.w * 0.24, 0.009, m.d * 0.22, 0x9aa0a6, "metal");
      }
      if (l.forSale || me) {
        k.cyl(m.x, y + h + 0.045, m.z, 0.0014, 0.0014, 0.09, 0x2b2f33, "metal", 0, 0, 0, 5);
        k.box(m.x + 0.014, y + h + 0.08, m.z, 0.028, 0.018, 0.0016, me ? 0xd9b866 : C.red);
      }
      if (n % 12 === 0) yield;
      // a street tree at the corner of every plot
      const tx = p.x - p.w / 2 + 0.008, tz = p.z + p.d / 2 - 0.008;
      k.cyl(tx, 0.012, tz, 0.0012, 0.0016, 0.014, 0x5a4632, "solid", 0, 0, 0, 4); blob(k, tx, 0.026, tz, 0.009, [0x3f7a45, 0x2f6338, 0x5a8f4a][n % 3], 1.25);
    }
    if (n) yield* k.buildSteps(grp);
  }

  // THE MODEL HOUSE on its table: a family house at 1:20 with its plot, what an
  // agent stands a buyer in front of. Frame: the table's centre on the floor, +Z its front.
  function modelHouse(k, sh, fy) {
    const L = 1.36, D = 0.92, H = 0.76;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * (L / 2 - 0.06), fy + H / 2 - 0.02, sz * (D / 2 - 0.06), 0.06, H - 0.04, 0.06, C.oakD);
    for (const sz of [-1, 1]) k.box(0, fy + H - 0.075, sz * (D / 2 - 0.06), L - 0.16, 0.07, 0.024, C.oakD);
    for (const sx of [-1, 1]) k.box(sx * (L / 2 - 0.06), fy + H - 0.075, 0, 0.024, 0.07, D - 0.16, C.oakD);
    const y = fy + H + 0.016;
    k.box(0, y + 0.012, 0, L - 0.12, 0.024, D - 0.12, 0x2a2d31); k.box(0, y + 0.028, 0, L - 0.14, 0.008, D - 0.14, 0x6d9a58);
    const g = y + 0.032, WALL = 0xf1ede2, ROOF = 0x4d545c, TRIM = 0xfcfbf7, GLASS = 0x2f4455, SH = 0x2b4a55, BR = 0x9a5b46;
    // the drive, the path, the pavement and the kerb along the front
    k.box(0, g + 0.0015, 0.355, L - 0.14, 0.003, 0.07, 0xbdb9ae); k.box(0, g + 0.001, 0.372, L - 0.14, 0.006, 0.006, 0x97948b);
    k.box(0.4, g + 0.0012, 0.2, 0.2, 0.0024, 0.26, 0x9b9a95); k.box(-0.1, g + 0.0012, 0.21, 0.06, 0.0024, 0.26, 0xc9c1ae);
    // the house: two floors under a pitched roof, a garage wing with a cross gable
    const hx = -0.1, hz = -0.09, w = 0.56, d = 0.34, h = 0.285;
    k.box(hx, g + 0.008, hz, w + 0.012, 0.016, d + 0.012, 0x8a8780); k.box(hx, g + 0.016 + h / 2, hz, w, h, d, WALL);
    for (let i = 1; i < 15; i++) k.box(hx, g + 0.016 + i * h / 15, hz, w + 0.0022, 0.0012, d + 0.0022, 0xd8d3c5);                       // boards
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(hx + sx * w / 2, g + 0.016 + h / 2, hz + sz * d / 2, 0.012, h, 0.012, TRIM);
    gable(k, hx, g + 0.016 + h, hz, w + 0.004, d, 0.145, WALL, true); gable(k, hx, g + 0.022 + h, hz, w + 0.05, d + 0.075, 0.162, ROOF, true);
    for (const sz of [-1, 1]) k.box(hx, g + 0.016 + h + 0.004, hz + sz * (d / 2 + 0.036), w + 0.052, 0.01, 0.008, TRIM);                 // gutters
    k.box(hx - 0.2, g + 0.43, hz - 0.05, 0.055, 0.18, 0.05, BR); k.box(hx - 0.2, g + 0.523, hz - 0.05, 0.064, 0.012, 0.059, 0x7d4736);
    const gx = 0.4, gw = 0.27, gd = 0.32, gh = 0.15, gz = -0.06;
    k.box(gx - 0.045, g + 0.012 + gh / 2, gz, gw + 0.09 - 0.09, gh, gd, WALL); gable(k, gx - 0.045, g + 0.012 + gh, gz, gd + 0.004, gw, 0.1, WALL, false); gable(k, gx - 0.045, g + 0.017 + gh, gz, gd + 0.05, gw + 0.06, 0.116, ROOF, false);
    const fz = gz + gd / 2; k.box(gx - 0.045, g + 0.068, fz + 0.002, 0.2, 0.112, 0.006, TRIM);
    for (let i = 1; i < 5; i++) k.box(gx - 0.045, g + 0.012 + i * 0.0224, fz + 0.0056, 0.19, 0.002, 0.002, 0xc9c6bc);
    // windows with their frames and shutters, on the front and the back
    const win = function (x, yy, zf, ww, hh, s, shut) {
      k.box(x, yy, zf + s * 0.002, ww + 0.014, hh + 0.014, 0.007, TRIM); k.box(x, yy, zf + s * 0.0045, ww, hh, 0.005, GLASS, "gloss");
      k.box(x, yy, zf + s * 0.0066, ww, 0.003, 0.004, TRIM); k.box(x, yy, zf + s * 0.0066, 0.003, hh, 0.004, TRIM);
      if (shut) for (const t of [-1, 1]) k.box(x + t * (ww / 2 + 0.02), yy, zf + s * 0.003, 0.022, hh + 0.01, 0.006, SH);
    };
    const f = hz + d / 2;
    for (const x of [-0.2, 0, 0.2]) win(hx + x, g + 0.225, f, 0.055, 0.075, 1, true);
    for (const x of [-0.2, 0.2]) win(hx + x, g + 0.09, f, 0.06, 0.085, 1, true);
    for (const x of [-0.2, 0, 0.2]) { win(hx + x, g + 0.225, hz - d / 2, 0.055, 0.075, -1, false); win(hx + x, g + 0.09, hz - d / 2, 0.06, 0.085, -1, false); }
    for (const yy of [0.09, 0.225]) for (const zz of [-0.08, 0.08]) { k.box(hx - w / 2 - 0.002, g + yy, hz + zz, 0.007, 0.089, 0.069, TRIM); k.box(hx - w / 2 - 0.0045, g + yy, hz + zz, 0.005, 0.075, 0.055, GLASS, "gloss"); }
    // the front door in a porch on four posts
    k.box(hx, g + 0.078, f + 0.003, 0.06, 0.116, 0.008, TRIM); k.box(hx, g + 0.074, f + 0.006, 0.046, 0.105, 0.006, 0x8c2f2a, "gloss"); k.cyl(hx + 0.016, g + 0.07, f + 0.011, 0.0025, 0.0025, 0.004, C.brass, "metal", Math.PI / 2, 0, 0, 6);
    k.box(hx, g + 0.01, f + 0.05, 0.22, 0.02, 0.1, 0xb9b2a2); k.box(hx, g + 0.005, f + 0.11, 0.1, 0.01, 0.024, 0xb9b2a2);
    for (const x of [-0.1, -0.036, 0.036, 0.1]) k.cyl(hx + x, g + 0.075, f + 0.09, 0.0055, 0.0065, 0.11, TRIM, "solid", 0, 0, 0, 8);
    k.box(hx, g + 0.136, f + 0.05, 0.234, 0.012, 0.106, TRIM); gable(k, hx, g + 0.142, f + 0.046, 0.115, 0.245, 0.045, ROOF, false); gable(k, hx, g + 0.142, f + 0.103, 0.004, 0.2, 0.034, TRIM, false);
    // the garden: hedges, beds, trees, a picket fence, a car on the drive
    for (const x of [-0.24, -0.15, 0.15, 0.24]) blob(k, hx + x, g + 0.018, f + 0.03, 0.026, x % 0.2 ? 0x3f7a45 : 0x5a8f4a, 0.9);
    k.box(-0.605, g + 0.03, -0.02, 0.022, 0.06, 0.62, 0x3f6b3a); k.box(-0.1, g + 0.03, -0.375, 1.0, 0.06, 0.022, 0x3f6b3a);
    for (const q of [[-0.5, 0.2, 0.075], [-0.52, -0.25, 0.09], [0.56, -0.28, 0.07], [0.56, 0.26, 0.055]]) { k.cyl(q[0], g + 0.05, q[1], 0.007, 0.01, 0.1, 0x5a4632, "solid", 0, 0, 0, 6); blob(k, q[0], g + 0.09 + q[2], q[1], q[2], 0x3f7a45, 1.2); blob(k, q[0] + q[2] * 0.5, g + 0.07 + q[2], q[1] + 0.02, q[2] * 0.65, 0x5a8f4a, 1.1); }
    for (let x = -0.58; x < 0.3; x += 0.022) if (Math.abs(x + 0.1) > 0.045) { k.box(x, g + 0.022, 0.315, 0.012, 0.044, 0.004, TRIM); }
    for (const q of [[-0.365, 0.45], [0.117, 0.35]]) for (const yy of [0.014, 0.032]) k.box(q[0], g + yy, 0.312, q[1], 0.004, 0.003, TRIM);
    k.box(0.4, g + 0.021, 0.2, 0.085, 0.022, 0.2, 0x2a4f8f, "gloss"); k.box(0.4, g + 0.041, 0.19, 0.074, 0.022, 0.1, 0x26323d, "gloss"); k.box(0.4, g + 0.0535, 0.19, 0.068, 0.004, 0.082, 0x2a4f8f, "gloss");
    for (const sx of [-1, 1]) for (const zz of [0.135, 0.262]) k.cyl(0.4 + sx * 0.04, g + 0.0145, zz, 0.0145, 0.0145, 0.012, 0x17181a, "solid", 0, 0, Math.PI / 2, 10);
    // its card at the front edge, and a floor plan to take away
    k.box(-0.36, y + 0.03, D / 2 - 0.03, 0.3, 0.07, 0.008, C.green, "gloss", -0.5); sh.quad(k, "logo", -0.36, y + 0.0322, D / 2 - 0.0255, 0.28, 0.07, -0.5);
  }

  // THE WALL OF LISTINGS on a dark panel under a picture light: framed cards two
  // high, and where the wall is long enough the feature between them. Frame: the
  // wall face at the floor, +Z into the room; `w` is the wall run it may use,
  // `up` how far it is hung over its usual height (what stands under it is seen
  // below it, not before it), `first` the card it starts from.
  function listingsWall(k, sh, fy, w, up, first) {
    const big = w >= 6.1, FW = 1.94, FT = FW * 364 / 600;
    const cols = big ? 4 : Math.max(2, Math.min(4, Math.floor((w - 0.3) / 0.82))), PW = cols * 0.82 + 0.3 + (big ? FW + 0.2 : 0), Y = fy + up;
    k.box(0, Y + 1.66, 0.012, PW, 1.72, 0.024, 0x0f2b26);
    k.box(0, Y + 0.79, 0.016, PW, 0.03, 0.032, C.brass, "metal");
    k.box(0, Y + 2.33, 0.03, 1.76, 0.22, 0.014, 0x1f4a41, "gloss");
    sh.quad(k, "header", 0, Y + 2.33, 0.038, 1.76, 0.22);
    for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
      const x = big ? (c < 2 ? -1 : 1) * ((FW + 0.2) / 2 + 0.41 + (c < 2 ? 1 - c : c - 2) * 0.82) : -(cols - 1) * 0.41 + c * 0.82, y = Y + 1.84 - r * 0.6;
      card(k, sh, "card" + (first + r * cols + c) % CARDS, x, y, 0.024);
    }
    if (big) {
      const y = Y + 1.5;
      k.box(0, y, 0.045, FW + 0.13, FT + 0.13, 0.042, C.brass, "metal"); k.box(0, y, 0.067, FW + 0.06, FT + 0.06, 0.006, 0x14100a);
      sh.listing(k, "feature", 0, y, 0.0712, FW, FT, 0, 0, 0, true);
    }
    picLight(k, Y + 2.54, PW);
    return PW;
  }
  // a framed listing on a wall panel whose face is at z
  function card(k, sh, name, x, y, z) {
    k.box(x, y, z + 0.016, 0.72, 0.52, 0.032, C.oak); k.box(x, y, z + 0.0335, 0.66, 0.476, 0.004, 0xf7f5ef);
    sh.listing(k, name, x, y, z + 0.041, 0.612, 0.442);
  }
  // a picture light: a bar on arms, lit underneath
  function picLight(k, y, w) {
    k.box(0, y + 0.02, 0.19, w - 0.3, 0.035, 0.06, 0x2b2f33, "metal"); k.box(0, y, 0.19, w - 0.36, 0.006, 0.04, 0xfff1d6, "glow");
    for (const sx of [-1, 1]) k.box(sx * (w / 2 - 0.4), y + 0.02, 0.095, 0.02, 0.02, 0.19, 0x2b2f33, "metal");
  }
  // THE NAME ON THE WALL behind a counter, a row of listings under it. Frame: the wall face at the floor
  function brandWall(k, sh, fy, w, first) {
    const n = Math.max(2, Math.min(5, Math.floor((w - 0.3) / 0.82))), PW = n * 0.82 + 0.3, SW = Math.min(2.9, PW - 0.5);
    k.box(0, fy + 1.66, 0.012, PW, 1.72, 0.024, 0x0f2b26); k.box(0, fy + 0.79, 0.016, PW, 0.03, 0.032, C.brass, "metal"); k.box(0, fy + 2.53, 0.016, PW, 0.02, 0.032, C.brass, "metal");
    k.box(0, fy + 2.24, 0.034, SW + 0.05, SW / 8 + 0.05, 0.02, C.brass, "metal"); k.box(0, fy + 2.24, 0.04, SW, SW / 8, 0.028, C.green, "gloss"); sh.quad(k, "brand", 0, fy + 2.24, 0.0547, SW, SW / 8);
    for (let i = 0; i < n; i++) card(k, sh, "card" + (first + i) % CARDS, (i - (n - 1) / 2) * 0.82, fy + 1.58, 0.024);
    k.box(0, fy + 1.08, 0.03, PW - 0.3, 0.024, 0.012, C.brass, "metal");
    picLight(k, fy + 2.6, PW);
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
    k.box(xm + 0.17, fy + 1.1, 0.426, 0.12, 0.045, 0.004, 0x101214);                    // its clock
    k.hang(fy + 1.1, Object.assign(k.world(xm + 0.17, 0.4295), { face: CBZ.clock.digits(0x7fd6a0), w: 0.11 }));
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
      list.forEach(function (q, i) { for (let e = 0; e < 12; e++) { P[i * 12 + e] = q[e]; N[i * 12 + e] = q.length > 15 ? q[12 + e] : q[12 + e % 3]; } const b = i * 4; I.push(b, b + 1, b + 2, b, b + 2, b + 3); });
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setIndex(I);
      _t.makeTranslation(X, Y, Z); k.put(g, _t, hex, "solid", true);
    };
    const FK = CBZ.furnish;
    // cloth, leather, leaves and turned wood are given as the eye sees them; this room's light takes linear ones and washed them out
    const eye = function (hex) { let q = 0; for (const n of [16, 8, 0]) { const c = ((hex >> n) & 255) / 255; q |= Math.round(255 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))) << n; } return q; };
    const eyeBox = function (x, y, z, w, h, d, col, q) { return kbox(x, y, z, w, h, d, eye(col), q); };
    eyeBox.meant = true;                     // (city/furniture.js: nothing of it is turned twice)
    if (kbox.faces) eyeBox.faces = function (list, hex, X, Y, Z) { return kbox.faces(list, eye(hex), X, Y, Z); };
    const SOFT = { sofa: 1, armchair: 1, planter: 1, coffee: 1 }, LOOSE = { chair: 1, taskChair: 1 };
    const piece = function (name, u, v, du, dv, o) {
      if (!FK || typeof FK[name] !== "function") return null;
      const oo = { box: k && SOFT[name] ? eyeBox : kbox, ox: wx, oz: wz };
      if (o) for (const kk in o) oo[kk] = o[kk];
      if (LOOSE[name] && oo.tone && typeof oo.tone === "object") { const t = {}; for (const kk in oo.tone) t[kk] = eye(oo.tone[kk]); oo.tone = t; }
      if (oo.loose === undefined && b.group && b.group.isObject3D && Array.isArray(b.colliders)) oo.loose = { parent: b.group, ledger: b.colliders, mode: "city" };
      try { return name === "lamp" ? FK.lamp(P.lx(u, v), fy, P.lz(u, v), oo) : FK[name](P.lx(u, v), fy, P.lz(u, v), P.yaw(du, dv), oo); }
      catch (e) { return null; }
    };
    const sh = new Sheet(); let model = null;
    const at = function (u, v, du, dv) { return k.frame(P.lx(u, v), 0, P.lz(u, v), P.yaw(du, dv)); };
    // a leafy plant standing on a top, at a place in the kit's present frame
    const plantOn = function (x, y, z) {
      _v.set(x, y, z).applyMatrix4(k.F); if (!FK || !FK.planter) return;
      try { FK.planter(_v.x, _v.y, _v.z, 0, { box: eyeBox, ox: wx, oz: wz, kind: "tree", s: 0.32, pot: 0xe9e5db }); } catch (e) {}
    };
    /* WHERE A WALL IS WALL: the stretches of an outer wall between lo and hi (u
       along the back, v along a side) with no window or door in them, from a
       desk's height to a picture's top. */
    const SIDE = function (sd) { return P.along ? (sd * P.tz > 0 ? 1 : 0) : (sd * P.tx > 0 ? 3 : 2); }, BACK = P.along ? (P.inx > 0 ? 3 : 2) : (P.inz > 0 ? 1 : 0);
    const bare = function (face, lo, hi) {
      const holes = (b.openings || []).filter(function (o) { return o && o.s === face && (o.y0 == null || o.y0 < 2.6); }).map(function (o) { return [o.t0, o.t1]; });
      if (b.backDoor && b.backDoor.s === face) holes.push([b.backDoor.t - 0.8, b.backDoor.t + 0.8]);
      const cuts = holes.map(function (q) {
        const r = P.toPlan(face < 2 ? { x0: q[0], x1: q[1], z0: 0, z1: 0 } : { x0: 0, x1: 0, z0: q[0], z1: q[1] });
        return face === BACK ? [r.u0 - 0.15, r.u1 + 0.15] : [r.v0 - 0.15, r.v1 + 0.15];
      }).sort(function (m, n) { return m[0] - n[0]; });
      const out = []; let a = lo;
      for (const q of cuts) { if (q[0] > a) out.push([a, Math.min(q[0], hi)]); a = Math.max(a, q[1]); if (a >= hi) break; }
      if (a < hi) out.push([a, hi]);
      return out;
    };
    // room for `want` metres of wall as near `at` as it goes: its middle, or null
    const onWall = function (runs, at, want) {
      let best = null;
      for (const q of runs) { if (q[1] - q[0] < want) continue; const c = Math.max(q[0] + want / 2, Math.min(q[1] - want / 2, at)); if (best == null || Math.abs(c - at) < Math.abs(best - at)) best = c; }
      return best;
    };
    const rackOn = function (u, v, du, dv, first) {                // (u, v) on the wall face, (du, dv) into the room
      body(u + du * RACK.d / 2, v + dv * RACK.d / 2, fy + 0.06, du ? RACK.d - 0.04 : RACK.w - 0.04, du ? RACK.w - 0.04 : RACK.d - 0.04, 0.3, C.oakD, fy + 1.7);
      if (k) { at(u, v, du, dv); leafletRack(k, sh, fy, first); }
    };
    const free = function (u, v, pad) { return !b.clearFloorPoint || b.clearFloorPoint(P.lx(u, v), P.lz(u, v), pad == null ? 0.5 : pad); };
    // the casing round a doorway in a wall along u (alongU) or v
    const casing = function (alongU, atW, c, w, h, col) {
      if (!k) return;
      if (alongU) at(c, atW, 0, -1); else at(atW, c, 1, 0);
      for (const sx of [-1, 1]) k.box(sx * (w / 2 + 0.0285), slab + h / 2, 0, 0.063, h, T + 0.05, col);      // (3 mm over the wall's end, not in its plane)
      k.box(0, slab + h + 0.0285, 0, w + 0.12, 0.063, T + 0.05, col);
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
      let cell = 0;
      // Two displays flank a clear view into the sales floor on each
      // side. Only the hanging acrylic cards are solid, never the air
      // above or below them between the fine suspension wires.
      for (const side of [-1, 1]) for (const c of [Math.min(3.0, Ti - 1.96), 8.2]) {       // (a narrow front has them nearer the door)
        if (c < 2.2 || c + 1.06 > Ti - 0.9 + 1e-6) continue;
        if (!free(side * c, vD + 0.2, 0.2)) continue;
        at(side * c, vD, 0, -1);
        const top = side === g && c < 5;                      // the feature is the first thing beside the door
        if (top) featureBay(k, sh, fy, ceil); else { displayBay(k, sh, fy, ceil, cell); cell += 6; }
        track(k, 0, ceil, -0.42, 2.0, 3, 1);
        box(side * c, vD, fy, 2.07, 0.04, 0.012, C.char, Object.assign({ y0: fy + (top ? 0.92 : 0.98), y1: fy + (top ? 2.08 : 1.96) }, SOLID));
      }
    }
    // ---- reception: the counter the plan handed city/buildings.js ----
    if (viaPlan && P.desk) {
      const d = P.desk;
      body(d.u, d.v, fy + 0.08, d.L - 0.14, d.D - 0.12, 0.64, C.char, fy + 1.1);
      if (k) {
        at(d.u, d.v, 0, -1);
        const two = d.L >= 2.9;
        reception(k, sh, fy, d.L, d.D, two ? [-0.85 * g, 0.85 * g] : [0], plantOn);
        for (const x of full ? [-1.1, 0, 1.1] : [-0.7, 0.7]) pendant(k, x, ceil, 0.12, Math.max(0.3, ceil - fy - 2.25), 0.17);
      }
    }
    if (full) {
      yield;
      // ---- the model of the town, on the lounge side of the way in ----
      const mu = -g * 4.5, mv = V0 + 4.3, ML = 2.2, MD = 1.4;
      body(mu, mv, fy + 0.08, ML - 0.1, MD - 0.1, 0.78, C.char, fy + 1.56);
      if (k) { at(mu, mv, 0, -1); modelTable(k, sh, fy, ML, MD); for (const x of [-0.6, 0.6]) pendant(k, x, ceil, 0, Math.max(0.3, ceil - fy - 2.35), 0.2); }
      if (k) model = function (grp) { return townModel(b, grp, { x: P.lx(mu, mv), z: P.lz(mu, mv) }, (P.along ? MD : ML) / 2 - 0.055, (P.along ? ML : MD) / 2 - 0.055, fy); };
      // ---- a model house on its own table, between it and the sofa ----
      const hu = -g * 8.35, hv0 = V0 + 4.5;
      if (Ti > 13.6) { body(hu, hv0, fy + 0.66, 1.28, 0.84, 0.06, C.oakD, fy + 1.1); if (k) { at(hu, hv0, 0, -1); modelHouse(k, sh, fy); pendant(k, 0, ceil, 0, Math.max(0.3, ceil - fy - 2.35), 0.2); } }
      yield;
      // ---- the waiting corner: sofa on the side wall, coffee table, two armchairs, a lamp ----
      const lv = V0 + 2.95, lu = -g * (Ti - 0.5);
      if (k) { at(-g * (Ti - 1.95), lv, 0, -1); rug(k, sh, fy, 3.5, 2.9); }
      piece("sofa", lu, lv, g, 0, { len: 2.2, tone: { cloth: 0x3f5a54, frame: 0x3a2b1e } });
      piece("coffee", -g * (Ti - 1.8), lv, g, 0, { len: 1.1, deep: 0.6 });
      for (const dv of [-0.62, 0.62]) piece("armchair", -g * (Ti - 3.05), lv + dv, -g, 0, { tone: { cloth: 0x8a8477, frame: 0x3a2b1e } });
      piece("lamp", -g * (Ti - 0.42), lv + 1.55, 0, 0, { h: 1.6 });
      yield;
      // ---- the listings wall, on the back wall of that side, a console of brochures under it ----
      const w0 = P.archC + P.archW / 2 + 0.15, lw = Ti - w0, lc = -g * (w0 + lw / 2);
      if (k && lw > 2.2) {
        at(lc, vBack, 0, -1);
        const up = Math.max(0, Math.min(0.2, ceil - fy - 2.66)), pw = listingsWall(k, sh, fy, lw, up, 0);
        const cl = Math.min(3.2, pw - 0.4), end = lw / 2 - pw / 2;                                 // (what wall there is past either end of it)
        const cr = piece("credenza", lc, vBack - 0.26, 0, -1, { len: cl, h: 0.66, tone: { wood: C.oak } });
        // (its ends only: the feature hangs over the middle)
        if (cr) { at(lc, vBack - 0.26, 0, -1); holder(k, sh, -cl / 2 + 0.24, fy + 0.66, 0, 13); holder(k, sh, cl / 2 - 0.24, fy + 0.66, 0, 15); }
        // ---- the leaflets, on the wall between the way through and the listings ----
        if (end > 0.9) rackOn(-g * (w0 + end / 2), vBack, 0, -1, 8);
        // ---- and at the far end the board the agency stands at a kerb, on a foot ----
        if (end > 1.2) {
          const yu = -g * (Ti - end / 2) - 0.42, yv = vBack - 0.34;
          box(yu, yv, fy + 0.03, 0.07, 0.07, 1.8, 0xf2f1ec, Object.assign({ y0: fy, y1: fy + 2.0 }, SOLID));
          at(yu, yv, 0, -1); yardSign(k, sh, fy);
        }
      }
      yield;
      // ---- the agents: desks in two rows, a client chair across each ----
      const rows = deep >= 8.6 ? [V0 + 2.75, V0 + 5.95] : [V0 + 2.75];                              // (a metre and a half and more behind the window's cards)
      for (const col of [4.7, 8.5]) {
        if (col + 1.5 > Ti) continue;
        for (let r = 0; r < rows.length; r++) {
          const du = g * col, dv = rows[r], DL = 1.6, DD = 0.76, n = (col > 5 ? 2 : 0) + r;
          kbox(P.lx(du, dv), fy + 0.7275, P.lz(du, dv), P.along ? DL : DD, 0.035, P.along ? DD : DL, C.oak, { solid: true, noStep: true, noBreach: true, y0: fy, y1: fy + 0.745 });
          piece("taskChair", du + g * (DD / 2 + 0.42), dv, -g, 0);
          piece("chair", du - g * (DD / 2 + 0.52), dv, g, 0, { tone: { cloth: 0x3f5a54, wood: 0x7a5a3c } });
          if (k) { at(du, dv, -g, 0); agentDesk(k, sh, fy, DL, DD, n); }
        }
      }
      // ---- the meeting table at the end of that side, a listing up on the laptop between the chairs ----
      if (Ti > 13.6) {
        const tu = g * (Ti - 2.7), tv = V0 + 3.7;
        piece("table", tu, tv, 0, -1, { len: 1.5, deep: 1.0, seats: 4, tone: "warm" });
        piece("planter", g * (Ti - 0.5), V0 + 1.1, 0, -1, { kind: "tree", s: 0.95, pot: 0xe9e5db });
        if (k) {
          at(tu, tv, 0, -1); rug(k, sh, fy, 3.6, 3.4); laptop(k, sh, 0.1, fy + 0.745, -0.18, 0.15, "screen1", 4);
          k.box(-0.42, fy + 0.749, 0.12, 0.21, 0.008, 0.3, 0xf7f5ef, "solid", 0, 0.2); k.box(-0.36, fy + 0.757, 0.16, 0.21, 0.006, 0.3, C.green, "gloss", 0, -0.12);
          k.cyl(0.52, fy + 0.795, 0.2, 0.04, 0.036, 0.095, C.white, "gloss");
          pendant(k, 0, ceil, 0, Math.max(0.3, ceil - fy - 1.95), 0.36);
          // large photographs on the end wall, the season's house in the middle
          const wall = bare(SIDE(g), V0 + 1.5, vBack - 0.5), pv = tv + 0.35;
          for (const [name, v, w, h] of [["star", pv, 1.5, 0.59], ["photo3", pv - 1.7, 1.2, 0.584], ["photo10", pv + 1.7, 1.2, 0.584]]) {
            if (Math.abs(onWall(wall, v, w + 0.2) - v) > 0.01) continue;                                          // (there is a window there)
            at(g * Ti, v, -g, 0); framed(k, sh, name, 0, fy + 1.72, w, h, C.dark, "metal");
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
      // ---- a small shop: the name behind the counter, homes along both side
      // walls, the agents' desks on one side, the waiting corner on the other ----
      const D = P.desk || { u: 0, v: Bi - 2.8, L: 2.4, D: 0.78 }, wide = Ti > 6.8, vEnd = D.v - D.D / 2;
      const len = function (sd) { return bare(SIDE(sd), V0 + 1.5, Bi - 0.5).reduce(function (m, q) { return Math.max(m, q[1] - q[0]); }, 0); };
      const W = P.s ? -P.s : len(1) >= len(-1) ? 1 : -1;        // the waiting side: away from the stair, or the longer bare wall
      // is there floor for a thing hu by hv (half sizes) here: inside the walls, clear of the stair and the way in
      const stands = function (u, v, hu, hv) {
        if (Math.abs(u) + hu > Ti + 0.02 || v - hv < V0 || v + hv > Bi) return false;
        for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (!free(u + i * (hu - 0.12), v + j * (hv - 0.12), 0.05)) return false;
        return Math.abs(u - D.u) > hu + D.L / 2 + 0.75 || v + hv < vEnd - 1.1;
      };
      // the homes: a panel on every stretch of side wall that holds one, no card twice until all have hung
      const up = Math.max(0, Math.min(0.2, ceil - fy - 2.66)); let first = 6;
      const hung = [];
      for (const sd of [W, -W]) for (const q of bare(SIDE(sd), V0 + 1.3, Bi - 0.35)) {
        let lo = q[0]; const hi = q[1];
        while (hi - lo >= 1.98) {
          const lw = hi - lo >= 3.6 ? 3.6 : hi - lo >= 2.78 ? 2.78 : 1.96, cols = Math.min(4, Math.floor((lw - 0.3) / 0.82)), left = hi - lo - lw;
          const v = left < 2.2 ? lo + (hi - lo) / 2 : lo + lw / 2;
          if (free(sd * (Ti - 0.45), v, 0.1)) {
            if (k) { at(sd * Ti, v, -sd, 0); listingsWall(k, sh, fy, lw, up, first); }
            hung.push({ sd: sd, v: v }); first += cols * 2;
          }
          if (left < 2.2) break;
          lo += lw + 0.25;
        }
      }
      yield;
      // ---- the waiting corner: a sofa under the homes, two armchairs across a low table of brochures ----
      const sv = V0 + Math.min(deep * 0.3, 3.5), RW = Math.min(3.5, Ti - 1.5), across = Ti > 5.6;
      if (stands(W * (Ti - 0.55), sv, 0.5, 1.05)) {
        if (k) { at(W * (Ti - 0.15 - RW / 2), sv, 0, -1); rug(k, sh, fy, RW, 2.9); }
        piece("sofa", W * (Ti - 0.52), sv, -W, 0, { len: 2.0, tone: { cloth: 0x3f5a54, frame: 0x3a2b1e } });
        if (Ti > 4.4) {
          const cu = W * (Ti - 1.78);
          piece("coffee", cu, sv, -W, 0, { len: 1.1, deep: 0.6 });
          if (k) {
            at(cu, sv, -W, 0); holder(k, sh, 0.3, fy + 0.42, 0, 13);
            for (let i = 0; i < 4; i++) k.box(-0.24 + i * 0.012, fy + 0.424 + i * 0.006, 0.02, 0.21, 0.006, 0.29, [C.green, 0xf7f5ef, 0x2a4f8f, 0xf7f5ef][i], "gloss", 0, 0.2 - i * 0.16);
          }
        }
        if (across) for (const dv of [-0.66, 0.66]) piece("armchair", W * (Ti - 3.05), sv + dv, W, 0, { tone: { cloth: 0x8a8477, frame: 0x3a2b1e } });
        piece("lamp", W * (Ti - 0.42), sv + 1.35, 0, 0, { h: 1.6 });
        if (sv - 1.9 > V0 + 0.3) piece("planter", W * (Ti - 0.5), sv - 1.6, 0, -1, { kind: "tree", s: 0.95, pot: 0xe9e5db });
      }
      // ---- past it on that side: leaflets on the wall, a model house on its table ----
      const rv = sv + 2.5;
      if (free(W * (Ti - 0.3), rv, 0.3) && rv + 0.4 < Bi - 0.4 && stands(W * (Ti - 0.25), rv, 0.2, 0.36) && onWall(bare(SIDE(W), V0 + 0.4, Bi - 0.3), rv, RACK.w) === rv) rackOn(W * Ti, rv, -W, 0, 0);
      const hu = W * (Ti - 1.5), hv = sv + 4.6;
      if (Ti > 5.4 && stands(hu, hv, 0.5, 0.75)) {
        body(hu, hv, fy + 0.66, 0.84, 1.28, 0.06, C.oakD, fy + 1.1);
        if (k) { at(hu, hv, -W, 0); modelHouse(k, sh, fy); pendant(k, 0, ceil, 0, Math.max(0.3, ceil - fy - 2.35), 0.2); }
      }
      yield;
      // ---- the agents: each with his back to the wall, a screen, two chairs across the desk ----
      const DL = 1.6, DD = 0.76, du = -W * (Ti - (wide ? 2.5 : 1.8)), pitch = wide ? 3.1 : 2.4;
      for (let i = 0, n = 0; i < 4 && n < 2; i++) {
        const dv = V0 + 2.8 + i * pitch;
        if (!stands(du, dv, DD / 2 + 0.75, DL / 2)) continue;
        if (wide && k) { at(du - W * 0.05, dv, W, 0); rug(k, sh, fy, 2.6, 3.0); }
        kbox(P.lx(du, dv), fy + 0.7275, P.lz(du, dv), P.along ? DL : DD, 0.035, P.along ? DD : DL, C.oak, { solid: true, noStep: true, noBreach: true, y0: fy, y1: fy + 0.745 });
        piece("taskChair", du - W * (DD / 2 + 0.42), dv, W, 0);
        for (const e of wide ? [-0.42, 0.42] : [0]) piece("chair", du + W * (DD / 2 + 0.52), dv + e, -W, 0, { tone: { cloth: 0x3f5a54, wood: 0x7a5a3c } });
        if (k) { at(du, dv, W, 0); agentDesk(k, sh, fy, DL, DD, n); }
        n++;
      }
      if (wide) piece("planter", -W * (Ti - 0.5), V0 + 0.75, 0, -1, { kind: "tree", s: 0.95, pot: 0xe9e5db });
      // ---- in the middle of a wide floor, off the way to the counter: the model of the town ----
      const mu = W * 2.3, mv = (V0 + 1.5 + vEnd) / 2;
      if (wide && vEnd - V0 > 9 && stands(mu, mv, 1.1, 0.7)) {
        body(mu, mv, fy + 0.08, 2.1, 1.3, 0.78, C.char, fy + 1.56);
        if (k) {
          at(mu, mv, 0, -1); modelTable(k, sh, fy, 2.2, 1.4); for (const x of [-0.6, 0.6]) pendant(k, x, ceil, 0, Math.max(0.3, ceil - fy - 2.35), 0.2);
          model = function (grp) { return townModel(b, grp, { x: P.lx(mu, mv), z: P.lz(mu, mv) }, (P.along ? 1.4 : 2.2) / 2 - 0.055, (P.along ? 2.2 : 1.4) / 2 - 0.055, fy); };
        }
      }
      yield;
      // ---- the back wall: the name and its homes over the counter; the map of what is sold and the licences, files under them ----
      const backRun = bare(BACK, -Ti + 0.25, Ti - 0.25); let used = null;
      if (k) for (const w of [4.4, 3.58, 2.76, 1.94]) {
        const c = onWall(backRun, D.u, w); if (c == null || Math.abs(c - D.u) > 1.6) continue;
        at(c, Bi, 0, -1); brandWall(k, sh, fy, w, 12); used = [c - w / 2 - 0.3, c + w / 2 + 0.3]; break;
      }
      const rest = !used ? backRun : backRun.reduce(function (m, q) { if (used[0] - q[0] > 0.2) m.push([q[0], Math.min(q[1], used[0])]); if (q[1] - used[1] > 0.2) m.push([Math.max(q[0], used[1]), q[1]]); return m; }, []);
      const fc = onWall(rest, -W * (Ti - 2.6), 2.3);
      if (fc != null && free(fc, Bi - 0.4, 0.2)) {
        piece("credenza", fc, Bi - 0.26, 0, -1, { len: 2.2, h: 0.9, n: 4, tone: { wood: 0xd8d5cd } });
        if (k) {
          at(fc, Bi, 0, -1);
          framed(k, sh, "map", -0.42, fy + 1.75, 1.28, 0.88, C.dark, "metal");
          framed(k, sh, "cert0", 0.66, fy + 1.95, 0.3, 0.39, C.oakD); framed(k, sh, "cert1", 0.66, fy + 1.43, 0.3, 0.39, C.oakD);
          for (let i = 0; i < 5; i++) k.box(-0.85 + i * 0.075, fy + 1.06, 0.26, 0.065, 0.32, 0.26, [C.green, 0x2a4f8f, C.red, 0x2b2f33, C.green][i]);
        }
      }
      const pc = onWall(rest, W * (Ti - 2.6), 1.9);
      if (k && pc != null && (fc == null || Math.abs(pc - fc) > 2.4)) { at(pc, Bi, 0, -1); framed(k, sh, "star", 0, fy + 1.72, 1.7, 0.67, C.dark, "metal"); }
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
        sh.listing(k, "feature", 0, fy + 1.55, 0.0915, 1.33, 0.807, 0, 0, 0, true);                    // the feature up on it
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
        if (k) { at(hu, hv - 0.4, sd, 0); framed(k, sh, "blue", 0, fy + 1.65, 0.86, 0.614, C.dark, "metal"); }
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
          for (const sx of [-0.48, 0.48]) piece("chair", du + sx, dv - 0.425 - 0.55, 0, 1, { tone: { cloth: 0x3f5a54, wood: 0x7a5a3c } });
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
            framed(k, sh, "card6", 0.66, fy + 1.7, 0.6, 0.434, C.oakD);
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
            sh.quad(k, "panel", 0, fy + 0.27, 0.07 + 4 * 0.03 + 0.0115, 0.72, 0.51, -0.16);
            for (let i = 0; i < 4; i++) k.box(0.9, fy + 0.012 + i * 0.016, 0.3, 0.62, 0.014, 0.155, C.red);           // and the riders that go on them
            sh.quad(k, "sold", 0.9, fy + 0.0685, 0.3, 0.62, 0.155, -Math.PI / 2);
            for (let i = 0; i < 4; i++) k.box(0, fy + 0.05 + (i > 1 ? 0.1 : 0), 0.62 + (i % 2) * 0.11, 2.1, 0.09, 0.09, 0xf4f3ee);
            k.box(0, fy + 0.11, 0.68, 0.06, 0.24, 0.26, 0x2a4f8f);                                   // the strap round them
          }
        }
      }
      // prints along the corridor, on the closing room's back wall
      if (k) {
        at(0, vM + T / 2, 0, 1);
        framed(k, sh, "card12", -1.5, fy + 1.6, 0.6, 0.434, C.oakD);
        framed(k, sh, "card14", 0, fy + 1.6, 0.6, 0.434, C.oakD);
        framed(k, sh, "card16", 1.5, fy + 1.6, 0.6, 0.434, C.oakD);
      }
    }

    yield;
    // ---- build: one mesh per finish, one for the print ----
    if (b.group && b.group.isObject3D) {
      const grp = new THREE.Group();
      grp.name = "realtor-office";
      if (k) { yield* k.buildSteps(grp); yield; }
      sh.build(grp); yield;
      if (grp.children.length) {
        b.group.add(grp);
        if (CBZ.interiorTrackFixture) { try { CBZ.interiorTrackFixture("realtor-office", b, grp); } catch (e) {} }
        offices.push({ b: b, x: wx, z: wz, grp: grp, tokens: sh.tokens, placed: false, model: model && function () { return model(grp); } });
      }
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return true;
  }

  CBZ.realtorOffice = { plan: plan, furnish: furnish, tick: tick, book: pickBook, cardAt: cardAt,
    listings: function () { return Print.slots && { top: Print.slots.top, cards: Print.slots.cards, canvas: Print.canvas }; } };
})();
