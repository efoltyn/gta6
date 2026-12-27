/* ============================================================
   city/salesign.js: THE AGENCY'S BOARD, and who the agency is.

   One product, stood in two places: at the kerb of a house or a parcel that is
   up for sale (city/plots.js) and in the agency's own window (city/realtor_
   office.js). Two forms:
     yard   a 4x4 post with an arm and a ball finial, a 76 x 56 cm panel hung
            from it on hooks, a rider under the panel with the beds and baths,
            a box of leaflets on the post
     land   a 122 x 90 cm panel bolted to two posts, for a parcel
   Bought, a red SOLD rider goes on top.

   CBZ.saleSign
     broker()              { agency, agent, phone }: this game's one agency
     info(lot, o)          what the board says about a lot (o: { price })
     make()                a board to stand somewhere: { group, set(form, info, sold) }
     draw(kit, y, form)    the timber and hardware into a store fixture kit
     faces(form)           the printed rectangles: [{ part, x, y, z, w, h, back }]
     PARTS, paintPart(ctx, w, h, part, info)   the print itself
   Frame: the post's foot (land: midway between the posts), +Z to the street.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const GREEN = "#1f4a41", GOLD = "#d9b866", CREAM = "#fbfaf6", INK = "#1b1d21", RED = "#c1202a";
  const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
  const WHITE = 0xf2f1ec, WHITE_D = 0xd9d7cf, STEEL = 0x8b9096, DARK = 0x24272b, SOIL = 0x5f4c37;

  /* ---- WHO THEY ARE: the realty office of this world, and its broker ------- */
  let brokerOf = null, brokerA = null;
  function broker() {
    const A = CBZ.city && CBZ.city.arena;
    if (brokerOf && brokerA === A) return brokerOf;
    let agency = "Keystone Realty", agent = "", found = false;
    const lots = [].concat((A && A.lots) || [], (A && A.annex && A.annex.lots) || []);
    for (const l of lots) {
      const b = l && l.building; if (!b || !b.realtor) continue;
      found = true;
      if (b.name) agency = b.name;
      if (b.owner && b.owner.name) agent = String(b.owner.name).split(" — ")[0];
      break;
    }
    const o = { agency: agency, agent: agent || "The office", phone: CBZ.frontier ? "555-0163" : "555-0188" };
    if (found) { brokerOf = o; brokerA = A; }
    return o;
  }

  function money(n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); }
  function info(lot, o) {
    const Z = CBZ.cityZillow, f = Z && Z.facts ? Z.facts(lot) : null, b = broker();
    const price = o && o.price != null ? o.price : f ? f.price : null;
    const beds = f ? f.beds : 0, baths = f ? f.baths : 0, sqft = f ? f.sqft : 0;
    const line = !f ? "" : f.land ? (f.w * f.d / 4046.9).toFixed(2) + " ACRE   READY TO BUILD"
      : (beds ? beds + " BED   " + baths + " BATH   " : "") + sqft.toLocaleString("en-US") + " SQ FT";
    return { land: !!(f && f.land), price: price != null ? money(price) : "", fine: !!(f && !f.land && price >= 1000000), line: line,
      agency: b.agency, agent: b.agent, phone: b.phone };
  }

  /* ---- THE PRINT -------------------------------------------------------------
     One canvas a board: the panel, the rider, the leaflet in the box. */
  const CW = 512, CH = 488;
  const PARTS = { panel: [0, 0, 512, 376], rider: [0, 380, 416, 104], leaf: [420, 380, 92, 104] };
  function fit(g, text, maxW, px, weight) {
    do { g.font = (weight || "700") + " " + px + "px " + FONT; px -= 1; } while (px > 8 && g.measureText(text).width > maxW);
  }
  function keystone(g, cx, cy, r, col) {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(cx - r * 0.78, cy - r); g.lineTo(cx + r * 0.78, cy - r); g.lineTo(cx + r * 0.46, cy + r); g.lineTo(cx - r * 0.46, cy + r); g.closePath(); g.fill();
  }
  function agencyLine(g, w, cy, px, name, a, b) {
    const s = String(name || "Keystone Realty").toUpperCase().split(" "), last = s.length > 1 ? s.pop() : "", first = s.join(" ");
    g.textBaseline = "middle"; g.textAlign = "left";
    let wa, wb;
    do { g.font = "800 " + px + "px " + FONT; wa = g.measureText(first).width; g.font = "400 " + px + "px " + FONT; wb = last ? g.measureText(" " + last).width : 0; px -= 1; }
    while (px > 9 && wa + wb + px * 1.5 > w * 0.9);
    const r = px * 0.52, x0 = (w - (wa + wb + r * 2.6)) / 2;
    keystone(g, x0 + r * 0.8, cy, r, b);
    g.fillStyle = a; g.font = "800 " + px + "px " + FONT; g.fillText(first, x0 + r * 2.6, cy + 1);
    g.fillStyle = b; g.font = "400 " + px + "px " + FONT; g.fillText(last ? " " + last : "", x0 + r * 2.6 + wa, cy + 1);
  }
  const PAINT = {
    panel: function (g, w, h, I) {
      const fine = I.fine, ground = fine ? GREEN : CREAM, ink = fine ? "#f4f1e8" : INK;
      g.fillStyle = ground; g.fillRect(0, 0, w, h);
      const top = h * 0.205;
      if (!fine) { g.fillStyle = GREEN; g.fillRect(0, 0, w, top); }
      agencyLine(g, w, top * 0.53, Math.round(top * 0.5), I.agency, "#f4f1e8", GOLD);
      if (fine) { g.fillStyle = GOLD; g.fillRect(w * 0.08, top, w * 0.84, 3); }
      g.textAlign = "center"; g.textBaseline = "middle";
      const say = I.land ? "LAND FOR SALE" : fine ? "OFFERED FOR SALE" : "FOR SALE";
      g.fillStyle = fine ? GOLD : RED; fit(g, say, w * 0.9, Math.round(h * 0.27), "900"); g.fillText(say, w / 2, h * 0.375);
      g.fillStyle = ink; fit(g, I.price, w * 0.8, Math.round(h * 0.17), "800"); g.fillText(I.price, w / 2, h * 0.595);
      const y0 = h * 0.715;
      g.fillStyle = fine ? GOLD : GREEN; g.fillRect(0, y0, w, h - y0);
      const c = fine ? "#12302a" : "#f4f1e8";
      g.fillStyle = c; g.textAlign = "left"; fit(g, I.agent, w * 0.42, Math.round(h * 0.085), "700"); g.fillText(I.agent, w * 0.05, y0 + (h - y0) * 0.34);
      g.font = "500 " + Math.round(h * 0.048) + "px " + FONT; g.fillText("Listing agent", w * 0.05, y0 + (h - y0) * 0.73);
      g.textAlign = "right"; fit(g, I.phone, w * 0.45, Math.round(h * 0.15), "800"); g.fillText(I.phone, w * 0.95, y0 + (h - y0) * 0.52);
    },
    rider: function (g, w, h, I) {
      g.fillStyle = I.fine ? GOLD : GREEN; g.fillRect(0, 0, w, h);
      g.strokeStyle = I.fine ? GREEN : CREAM; g.lineWidth = 3; g.strokeRect(7, 7, w - 14, h - 14);
      g.fillStyle = I.fine ? "#12302a" : "#f4f1e8"; g.textAlign = "center"; g.textBaseline = "middle";
      fit(g, I.line, w * 0.88, Math.round(h * 0.44), "800"); g.fillText(I.line, w / 2, h * 0.53);
    },
    leaf: function (g, w, h, I) {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      g.fillStyle = GREEN; g.fillRect(0, 0, w, h * 0.3);
      keystone(g, w / 2, h * 0.15, h * 0.09, GOLD);
      g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "800 15px " + FONT; g.fillText("TAKE ONE", w / 2, h * 0.46);
      g.fillStyle = "#8a8f94"; for (let i = 0; i < 3; i++) g.fillRect(w * 0.14, h * (0.6 + i * 0.11), w * (i === 2 ? 0.44 : 0.72), 3);
    },
    sold: function (g, w, h) {
      g.fillStyle = RED; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#ffffff"; g.lineWidth = 3; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "900 " + Math.round(h * 0.72) + "px " + FONT; g.fillText("SOLD", w / 2, h * 0.55);
    },
  };
  function paintPart(g, w, h, part, I) { if (PAINT[part]) PAINT[part](g, w, h, I); }
  function paintBoard(g, I) {
    for (const p in PARTS) {
      const c = PARTS[p];
      g.save(); g.beginPath(); g.rect(c[0], c[1], c[2], c[3]); g.clip(); g.translate(c[0], c[1]); PAINT[p](g, c[2], c[3], I); g.restore();
    }
  }

  /* ---- THE TIMBER ------------------------------------------------------------ */
  const HX = 0.57;                                       // the middle of the hung panel, out along the arm
  const T2 = 0.0125;                                     // half the panel: the prints are its faces, a core stands between them
  const F = {
    yard: { panel: { x: HX, y: 1.33, z: 0, w: 0.76, h: 0.558 }, rider: { x: HX, y: 0.94, z: 0, w: 0.66, h: 0.165 }, sold: { x: HX, y: 1.875, z: 0, w: 0.66, h: 0.165 } },
    land: { panel: { x: 0, y: 1.62, z: 0.062, w: 1.22, h: 0.896 }, rider: { x: 0, y: 1.01, z: 0.062, w: 0.9, h: 0.225 }, sold: { x: 0, y: 2.2, z: 0.062, w: 0.8, h: 0.2 } },
  };
  function plate(k, y, q) {                              // a thin sheet of aluminium with a rolled edge
    const e = 0.012, t = T2 * 2 + 0.002;
    k.box(q.x, y + q.y, q.z, q.w - 0.01, q.h - 0.01, 0.006, WHITE_D);
    for (const s of [-1, 1]) {
      k.box(q.x, y + q.y + s * (q.h / 2 + e / 2 - 0.002), q.z, q.w + e * 2 - 0.004, e, t, DARK);
      k.box(q.x + s * (q.w / 2 + e / 2 - 0.002), y + q.y, q.z, e, q.h, t, DARK);
    }
  }
  function hook(k, x, y0, y1) {                          // a screw eye above, one below, a link between them
    const r = 0.017, m = (y0 + y1) / 2, L = Math.max(0.02, y1 - y0 - 0.05);
    for (const y of [y1 - r, y0 + r]) k.push(new THREE.TorusGeometry(r, 0.0042, 4, 8), STEEL, "solid", x, y, 0, 0, Math.PI / 2, 0);
    for (const s of [-1, 1]) k.box(x + s * 0.011, m, 0, 0.005, L, 0.005, STEEL);
    for (const s of [-1, 1]) k.box(x, m + s * L / 2, 0, 0.027, 0.005, 0.005, STEEL);
  }
  function post(k, x, y, z, h) {
    k.box(x, y + h / 2, z, 0.09, h, 0.09, WHITE);
    k.box(x, y + 0.09, z, 0.112, 0.18, 0.112, WHITE_D);   // the skirt at the ground
  }
  function draw(k, y, form, o) {
    y = y || 0; o = o || {};
    const f = F[form] || F.yard;
    if (form === "land") {
      for (const s of [-1, 1]) {
        post(k, s * 0.5, y, 0, 2.12);
        k.box(s * 0.5, y + 2.132, 0, 0.11, 0.024, 0.11, WHITE_D);
        k.push(new THREE.CylinderGeometry(0.004, 0.074, 0.05, 4), WHITE, "solid", s * 0.5, y + 2.168, 0, 0, Math.PI / 4, 0);
        if (o.ground !== false) k.cyl(s * 0.5, y + 0.012, 0, 0.12, 0.19, 0.045, SOIL, "solid", 0, 0, 0, 9);
        for (const q of [f.panel, f.rider]) for (const t of [-1, 1]) k.cyl(s * 0.5, y + q.y + t * (q.h / 2 - 0.05), q.z + T2 + 0.004, 0.011, 0.011, 0.008, STEEL, "solid", Math.PI / 2, 0, 0, 6);
      }
      plate(k, y, f.panel); plate(k, y, f.rider);
      return k;
    }
    post(k, 0, y, 0, 1.93);
    k.box(0, y + 1.942, 0, 0.116, 0.024, 0.116, WHITE_D);
    k.box(0, y + 1.962, 0, 0.08, 0.016, 0.08, WHITE);
    k.push(new THREE.SphereGeometry(0.038, 10, 7), WHITE, "solid", 0, y + 2.002, 0);
    if (o.ground !== false) k.cyl(0, y + 0.012, 0, 0.12, 0.2, 0.05, SOIL, "solid", 0, 0, 0, 9);
    // the arm, let into the post, and the bracket under it
    k.box(0.5, y + 1.74, 0, 1.02, 0.07, 0.062, WHITE);
    k.box(1.016, y + 1.74, 0, 0.022, 0.086, 0.078, WHITE_D);
    k.box(-0.055, y + 1.74, 0, 0.03, 0.05, 0.044, WHITE_D);
    k.box(0.125, y + 1.625, 0, 0.27, 0.04, 0.04, WHITE, "solid", 0, 0, Math.PI / 4);
    const p = f.panel, r = f.rider;
    for (const s of [-1, 1]) { hook(k, p.x + s * 0.27, y + p.y + p.h / 2 + 0.008, y + 1.705); hook(k, r.x + s * 0.24, y + r.y + r.h / 2 + 0.008, y + p.y - p.h / 2 - 0.008); }
    plate(k, y, p); plate(k, y, r);
    // the leaflet box on the post, its lid up at the back, the leaflets standing in it
    const bz = 0.045 + 0.033;
    k.box(0, y + 1.09, 0.051, 0.25, 0.33, 0.012, DARK);
    for (const s of [-1, 1]) k.box(s * 0.121, y + 1.055, bz + 0.012, 0.01, 0.26, 0.066, DARK);
    k.box(0, y + 0.93, bz + 0.012, 0.25, 0.012, 0.066, DARK);
    k.box(0, y + 0.975, bz + 0.042, 0.25, 0.1, 0.008, DARK);
    k.box(0, y + 1.266, bz + 0.018, 0.27, 0.01, 0.1, DARK, "solid", 0.2);
    k.box(0, y + 1.075, bz + 0.004, 0.216, 0.27, 0.024, 0xf7f5ef);
    return k;
  }
  // the printed rectangles; `back`: one on the far side too
  function faces(form) {
    const f = F[form] || F.yard, out = [];
    for (const p of ["panel", "rider"]) { const q = f[p]; out.push({ part: p, x: q.x, y: q.y, z: q.z + T2, w: q.w, h: q.h, back: q.z - T2 }); }
    if (form !== "land") out.push({ part: "leaf", x: 0, y: 1.075, z: 0.045 + 0.033 + 0.0165, w: 0.205, h: 0.232 });
    return out;
  }

  /* ---- A BOARD TO STAND SOMEWHERE ---------------------------------------------
     Every board draws from the same few buffers: the timber (one mesh), the
     print (one mesh, its own small canvas), and the SOLD rider while it is up. */
  let G = null;
  function quadGeo(list, W, H) {
    const pos = [], nor = [], uv = [], idx = [];
    const add = function (c, x, y, z, w, h, back) {
      const s = back ? -1 : 1, n = pos.length / 3;
      const u0 = (c[0] + 0.5) / W, u1 = (c[0] + c[2] - 0.5) / W, v1 = 1 - (c[1] + 0.5) / H, v0 = 1 - (c[1] + c[3] - 0.5) / H;
      pos.push(x - s * w / 2, y - h / 2, z, x + s * w / 2, y - h / 2, z, x + s * w / 2, y + h / 2, z, x - s * w / 2, y + h / 2, z);
      for (let i = 0; i < 4; i++) nor.push(0, 0, s);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    for (const q of list) { add(q.c, q.x, q.y, q.z, q.w, q.h, false); if (q.back != null) add(q.c, q.x, q.y, q.back, q.w, q.h, true); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }
  function canvasMat(w, h, paint, name) {
    let t;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(w, h, paint, { name: name, read: "board" });   // (read from the kerb: a phone gives it more than a poster)
    else { const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d")); t = new THREE.CanvasTexture(c); }
    t.anisotropy = 4;
    return new THREE.MeshLambertMaterial({ map: t });
  }
  function shared() {
    if (G) return G;
    const KIT = CBZ.storeFixtureKit; if (!KIT) return null;
    G = {};
    for (const form of ["yard", "land"]) {
      const holder = new THREE.Group(), k = KIT.create();
      draw(k, 0, form); const body = k.build(holder)[0];
      const s = F[form].sold, ks = KIT.create();
      plate(ks, 0, s);
      for (const e of [-1, 1]) ks.box(s.x + e * s.w * 0.3, s.y - s.h / 2 - 0.02, s.z, 0.026, 0.07, 0.016, STEEL);
      const rider = ks.build(holder)[0];
      G[form] = { body: body.geometry, mat: body.material, print: quadGeo(faces(form).map(function (q) { return Object.assign({ c: PARTS[q.part] }, q); }), CW, CH),
        rider: rider.geometry, soldPrint: quadGeo([{ c: [0, 0, 256, 64], x: s.x, y: s.y, z: s.z + T2, w: s.w, h: s.h, back: s.z - T2 }], 256, 64) };
    }
    G.sold = canvasMat(256, 64, function (g) { PAINT.sold(g, 256, 64); }, "sold rider");
    return G;
  }
  function make() {
    const S = shared(); if (!S) return null;
    const small = !!CBZ.isMobileDevice, k = small ? 0.625 : 1, W = Math.round(CW * k), H = Math.round(CH * k);
    let I = null;
    const paint = function (g) { if (!I) return; g.save(); g.scale(k, k); g.fillStyle = CREAM; g.fillRect(0, 0, CW, CH); paintBoard(g, I); g.restore(); };
    const mat = canvasMat(W, H, paint, "sale board");
    const group = new THREE.Group(); group.name = "sale-board";
    const mk = function (geo, m, shadow) { const q = new THREE.Mesh(geo, m); q.castShadow = !!shadow; q.receiveShadow = false; q.matrixAutoUpdate = false; group.add(q); return q; };
    const body = mk(S.yard.body, S.yard.mat, true), print = mk(S.yard.print, mat), rider = mk(S.yard.rider, S.yard.mat, true), sold = mk(S.yard.soldPrint, S.sold);
    let form = "yard", sig = "";
    const sign = { group: group, form: "yard", info: null,
      set: function (f, i, isSold) {
        if (f !== form) { form = sign.form = f; const q = S[f]; body.geometry = q.body; print.geometry = q.print; rider.geometry = q.rider; sold.geometry = q.soldPrint; }
        rider.visible = sold.visible = !!isSold;
        const s = f + "|" + JSON.stringify(i);
        if (s === sig) return false;
        sig = s; I = sign.info = i;
        if (!CBZ.lazyCanvasTexture) paint(mat.map.image.getContext("2d"));
        mat.map.needsUpdate = true;
        return true;
      } };
    rider.visible = sold.visible = false;
    return sign;
  }

  CBZ.saleSign = { broker: broker, info: info, make: make, draw: draw, faces: faces, paintPart: paintPart, PARTS: PARTS, SOLD: F.yard.sold, plate: plate, keystone: keystone,
    // the turntable (tools/lab): one board with its print on
    show: function (o) {
      o = o || {}; const s = make(); if (!s) return new THREE.Group();
      const land = o.form === "land";
      s.set(land ? "land" : "yard", { land: land, price: o.price || (land ? "$78,000" : "$186,500"), fine: !!o.fine, line: land ? "0.32 ACRE   READY TO BUILD" : "3 BED   2 BATH   1,850 SQ FT", agency: "Keystone Realty", agent: "Mei Lin", phone: "555-0188" }, !!o.sold);
      return s.group;
    } };
})();
