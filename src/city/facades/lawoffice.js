/* ============================================================
   city/facades/lawoffice.js — THE COUNTY SHERIFF'S OFFICE: a one-storey
   public building in a small town, on its own ground.

   What makes one read as one from across the street: a porch or canopy with
   the name on it and the star over the name; a flag in front; the notices in
   a glazed case by the door and a bench beside them; the radio mast at the
   back; small barred slots high up where the cells are; and at the rear a
   plain steel door under its own hood and lamp, bollards, the condenser, the
   bins. (Its place at the kerb and the bollards there: frontier/law.js lawBay.)

   The windows and the rear door come from city/lawoffice.js plan(): they
   stand where its rooms have them. The carpentry is facades/house_parts.js,
   the brick, boards and tiles facades/house_skin.js.

   spec: { mat, form, body, trim, roof, laps, board, police }
     mat   "brick" | "stone" | "clap" | "log" | "adobe" | "stucco"
     form  "gable"   the roof along the street, a gabled portico before the door
           "front"   a gable end to the street over a full-width porch
           "hip"     a hipped roof, a gabled portico
           "flat"    a parapet stepped up over the door, a steel canopy
           "portal"  a flat adobe roof over a porch of round posts and vigas
     laps  what the roof is covered in: "seam" | "tile" | "shingle"
     board which of BOARDS the name is painted on
     police  blue lamps either side of the door instead of white
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  const BODY = { brick: [0x8a4a34, 0x97604a, 0x7c4636], stone: [0xa79d8a, 0x9a8f7e], clap: [0xe4dfd0, 0xb9c4c4, 0xcfc6ae], log: [0x7a5638, 0x6b4a30], adobe: [0xc09a70, 0xb4875f], stucco: [0xe6dcc6, 0xdccbb0] };
  // how far each stands proud of the shell (over its own 7 cm base course), and its covering
  const SKIN = { brick: 0.1, stone: 0.12, clap: 0.1, log: 0.2, adobe: 0.24, stucco: 0.1 };
  const COVER = { brick: "brick", stone: "stone", clap: "lap", stucco: "stucco", adobe: "adobe" };
  const ROOFING = { seam: "seam", tile: "tile", shingle: "asphalt" };
  const IRON = 0x2b2f33, ZINC = 0x8f979c, OAK = 0x7a5636;
  const BOARDS = [
    { bg: 0x21402f, fg: 0xe3c47a, face: "serif" },          // gold on dark green
    { bg: 0x402a1b, fg: 0xf0e2bb, face: "slab" },           // cream on brown
    { bg: 0x1f2e47, fg: 0xe6cb84, face: "serif" },          // gold on navy
    { bg: 0x2a3a2c, fg: 0xf1ead2, face: "slab" },           // cream on green
  ];
  const NAVY = { bg: 0x1a2a48, fg: 0xf3efe2, face: "grotesk" };

  /* WHAT IS PINNED UP OUTSIDE: one sheet for every office: a wanted man, a
     missing one, the hours, the way through town. The case shows as much of
     it from the left as it has room for. */
  const CASE = { w: 0.96, h: 0.8 };
  let ART = null;
  function notices() {
    if (ART) return ART;
    const c = document.createElement("canvas"); c.width = 768; c.height = 640;
    const x = c.getContext("2d");
    x.fillStyle = "#a9835a"; x.fillRect(0, 0, 768, 640);
    for (let i = 0; i < 1500; i++) { const a = (i * 73.13) % 768, b = (i * 41.77 + (i % 7) * 91) % 640; x.fillStyle = i % 2 ? "rgba(84,56,30,.22)" : "rgba(232,204,156,.22)"; x.fillRect(a, b, 3, 2); }
    // a sheet, tilted, with its shadow and its pins; fn draws on it from its corner
    const sheet = function (px, py, w, h, tilt, tint, fn) {
      x.save(); x.translate(px + w / 2, py + h / 2); x.rotate(tilt); x.translate(-w / 2, -h / 2);
      x.fillStyle = "rgba(40,24,10,.35)"; x.fillRect(5, 7, w, h); x.fillStyle = tint; x.fillRect(0, 0, w, h); x.textAlign = "center"; fn(w, h);
      for (const q of [[12, 11, "#b3342e"], [w - 12, 12, "#2f5a9a"]]) { x.fillStyle = "rgba(0,0,0,.3)"; x.beginPath(); x.arc(q[0] + 2, q[1] + 3, 7, 0, 7); x.fill(); x.fillStyle = q[2]; x.beginPath(); x.arc(q[0], q[1], 7, 0, 7); x.fill(); }
      x.restore();
    };
    const word = function (s, a, b, size, col, font) { x.fillStyle = col || "#1d1b19"; x.font = (font || "bold ") + size + "px Georgia"; x.fillText(s, a, b); };
    const print = function (a, b, w, n, gap) { x.fillStyle = "#6c6860"; for (let i = 0; i < n; i++) x.fillRect(a, b + i * gap, w * (i === n - 1 ? 0.55 : 0.88 + 0.12 * ((i * 7) % 3) / 2), 3); };
    const face = function (cx, cy, k, skin, hair, hat) {
      x.fillStyle = "#3d4650"; x.beginPath(); x.ellipse(cx, cy + 62 * k, 52 * k, 30 * k, 0, Math.PI, 0); x.fill();
      x.fillStyle = skin; x.fillRect(cx - 12 * k, cy + 18 * k, 24 * k, 24 * k); x.beginPath(); x.ellipse(cx, cy, 25 * k, 32 * k, 0, 0, 7); x.fill();
      x.fillStyle = hair; x.beginPath(); x.ellipse(cx, cy - 13 * k, 27 * k, 22 * k, 0, Math.PI, 0); x.fill();
      x.fillStyle = "#231c18"; for (const s of [-1, 1]) { x.fillRect(cx + s * 10 * k - 4 * k, cy - 3 * k, 8 * k, 3.5 * k); x.fillRect(cx + s * 10 * k - 6 * k, cy - 10 * k, 12 * k, 2.5 * k); }
      x.fillRect(cx - 2 * k, cy + 4 * k, 4 * k, 6 * k); x.fillRect(cx - 9 * k, cy + 16 * k, 18 * k, 3 * k);
      if (hat) { x.fillStyle = hat; x.beginPath(); x.ellipse(cx, cy - 17 * k, 42 * k, 7 * k, 0, 0, 7); x.fill(); x.fillRect(cx - 22 * k, cy - 43 * k, 44 * k, 26 * k); }
    };
    sheet(28, 34, 262, 356, -0.025, "#efe2bf", function (w) {
      word("WANTED", w / 2, 58, 50); x.fillStyle = "#1d1b19"; x.fillRect(26, 70, w - 52, 3);
      x.fillStyle = "#b9ab8c"; x.fillRect(56, 86, w - 112, 160); face(w / 2, 168, 1.12, "#b98d6c", "#3a2a1e", "#4a3a2a");
      word("ARMED ROBBERY", w / 2, 276, 21); word("$10,000", w / 2, 316, 34, "#8e2a22"); print(38, 330, w - 76, 2, 9);
    });
    sheet(320, 26, 190, 232, 0.03, "#f6f4ec", function (w) {
      x.fillStyle = "#b3342e"; x.fillRect(0, 0, w, 48); word("MISSING", w / 2, 36, 31, "#fff");
      x.fillStyle = "#cdd6da"; x.fillRect(48, 60, w - 96, 104); face(w / 2, 108, 0.78, "#d3a482", "#8a5a30", null); print(22, 180, w - 44, 4, 11);
    });
    sheet(322, 286, 186, 128, -0.02, "#f8f5ea", function (w) { word("OFFICE HOURS", w / 2, 32, 20, "#1f3f7a"); word("Mon-Fri 8-5", w / 2, 62, 19, "#1d1b19", ""); word("Sat 9-12", w / 2, 86, 19, "#1d1b19", ""); word("Nights: ring bell", w / 2, 112, 17, "#8e2a22", ""); });
    sheet(40, 418, 246, 188, 0.018, "#e9efdd", function (w, h) {
      x.fillStyle = "#a9c6d4"; x.beginPath(); x.moveTo(0, h); x.lineTo(0, 128); x.bezierCurveTo(50, 112, 60, 160, 108, 156); x.lineTo(120, h); x.fill();
      x.strokeStyle = "#b3442e"; x.lineWidth = 7; x.beginPath(); x.moveTo(0, 74); x.lineTo(96, 84); x.lineTo(w, 62); x.stroke();
      x.strokeStyle = "#7c786c"; x.lineWidth = 4; for (const q of [[60, 34, 66, 124], [122, 34, 130, 176], [186, 34, 192, 170], [66, 118, 192, 114]]) { x.beginPath(); x.moveTo(q[0], q[1]); x.lineTo(q[2], q[3]); x.stroke(); }
      x.fillStyle = "#c9b48a"; for (const q of [[74, 92, 34, 16], [138, 86, 40, 20], [138, 124, 34, 26], [200, 74, 30, 24], [80, 46, 30, 18]]) x.fillRect(q[0], q[1], q[2], q[3]);
      x.fillStyle = "#b3342e"; x.beginPath(); x.arc(158, 96, 8, 0, 7); x.fill(); word("TOWN MAP", w / 2 + 20, 26, 20, "#2a5a34");
    });
    sheet(318, 440, 196, 168, 0.035, "#fbe7a0", function (w) { word("LOST DOG", w / 2, 38, 27); x.fillStyle = "#7a5636"; x.beginPath(); x.ellipse(92, 82, 34, 18, 0, 0, 7); x.fill(); x.beginPath(); x.arc(130, 64, 14, 0, 7); x.fill(); for (const a of [66, 78, 106, 118]) x.fillRect(a, 92, 6, 24); print(24, 130, w - 48, 3, 10); });
    sheet(544, 40, 196, 268, -0.03, "#eef3f7", function (w) { word("AUCTION", w / 2, 40, 31, "#1f3f7a"); word("County impound yard", w / 2, 66, 16, "#1d1b19", ""); x.fillStyle = "#6c7a86"; x.fillRect(40, 108, 116, 30); x.fillRect(64, 86, 66, 26); x.fillStyle = "#1c1e22"; for (const a of [66, 130]) { x.beginPath(); x.arc(a, 140, 13, 0, 7); x.fill(); } print(26, 172, w - 52, 7, 12); });
    sheet(548, 340, 188, 250, 0.02, "#efe2bf", function (w) { word("WANTED", w / 2, 40, 35); x.fillStyle = "#b9ab8c"; x.fillRect(42, 54, w - 84, 118); face(w / 2, 112, 0.84, "#8a6248", "#1c1a18", null); word("$2,500", w / 2, 202, 25, "#8e2a22"); print(30, 216, w - 60, 2, 10); });
    const t = new window.THREE.CanvasTexture(c); t.anisotropy = 4;
    ART = new window.THREE.MeshLambertMaterial({ map: t }); ART._shared = true;
    return ART;
  }

  CBZ.registerFacade("lawoffice", {
    label: "Sheriff's Office",
    structure: "masonry",
    crownsRoof: true,
    ownDoor: true,
    maxStoreys: 1,
    door: "office",
    // the way out the back is the plan's (buildings.js opts.backDoor)
    backDoor: function (w, d, wt, doorSide, ox, oz) {
      const LO = CBZ.lawOffice, horiz = doorSide < 2, P = LO && LO.plan(horiz ? w : d, horiz ? d : w, wt);
      if (!P) return null;
      const u = LO.hand(ox, oz) * P.way;
      return { lat: u, lat0: u, lat1: u, kind: "service" };
    },
    build: function (ctx, F, spec) {
      const HP = CBZ.HOUSE_PARTS;
      if (!HP) return;
      spec = spec || {};
      const H = HP.begin(ctx, F), df = H.df, S = df.span, shade = HP.shade, FC = H.faces;
      H.wear = 0;                                                               // (the county paints it)
      const mat = SKIN[spec.mat] ? spec.mat : H.pick(0x1a01, ["brick", "stone", "clap"]), cover = COVER[mat];
      const form = mat === "adobe" ? "portal" : (spec.form || H.pick(0x1a02, ["gable", "front", "hip", "flat"]));
      const body = spec.body != null ? spec.body : H.pick(0x1a03, BODY[mat]), SK = SKIN[mat], rTop = H.rTop;
      const trim = spec.trim != null ? spec.trim : mat === "log" ? 0x4a3524 : mat === "adobe" ? 0x5a4030 : 0xe8e3d6;
      const roof = spec.roof != null ? spec.roof : 0x4b4f52, stone = HP.mix(0xc9c2b2, body, 0.12), base = HP.mix(0x8a867e, body, 0.2);
      const flat = form === "flat" || form === "portal", wood = mat === "clap" || mat === "stucco";
      H.publish({ body: body, trim: trim, roof: roof, flat: flat, mat: cover, wear: H.wear });

      /* ---- THE OPENINGS, where the rooms want them ---- */
      const LO = CBZ.lawOffice, m = LO ? LO.hand(ctx.ox, ctx.oz) : 1;
      const P = LO ? LO.plan(df.horiz ? H.W : H.D, df.horiz ? H.D : H.W, ctx.WT) : null;
      const on = P ? LO.onFaces(P, H.W, H.D, H.doorSide, m) : null;
      const holes = [], dh = H.doorHole(), bf = H.face(H.doorSide ^ 1);
      if (dh) holes.push(dh);
      if (on) for (const q of on.wins) { const op = H.win(H.face(q.s), 0, q.t, q.w, q.sill, q.head); op.style = q.style; holes.push(op); }
      else for (const f of FC) for (const op of H.row(f, 0, { per: 3.0, w: 1.1, sill: 0.95, head: 2.45 })) holes.push(op);
      const rear = on ? { s: bf.s, f: bf, k: 0, door: true, rear: true, t: on.back.t, t0: on.back.t - H.doorW / 2 - 0.02, t1: on.back.t + H.doorW / 2 + 0.02, y0: -0.4, y1: 2.27 } : null;
      if (rear) { holes.push(rear); H.busy.push({ s: bf.s, t0: rear.t - 1.5, t1: rear.t + 1.5, y0: 0, y1: 3 }); }
      H.hang(holes);
      F.windowFrame(ctx, mat === "log" ? 0x3a2a1c : wood ? 0xf0ece0 : 0x3a3f42);
      for (const f of FC) F.windowStyle(ctx, f.s, 0, f.s === bf.s ? "security" : "sash");

      /* ---- THE WALLS ---- */
      const pitch = form === "hip" ? 0.42 : form === "front" ? 0.45 : 0.4, eave = 0.4, eb = H.eaveBase(pitch, eave);
      const wallTop = flat ? rTop + H.PP + 0.08 : eb - 0.02, plinth = mat === "brick" || mat === "stone" ? 0.5 : 0.38;
      if (mat === "adobe") {
        if (H.free) H.mudWalls(holes, SK, wallTop, body, { rise: 0.95 });
        else { H.skinAll(-0.3, 1.0, holes, shade(body, 0.9), SK + 0.08); H.skinAll(1.0, wallTop, holes, body, SK); H.fb(df, -1.6, 1.6, wallTop, wallTop + 0.85, -0.3, SK, body); }
      } else {
        H.foundation(holes, { top: plinth, proj: SK + 0.05, skin: SK, col: base, mat: mat === "stone" || mat === "log" ? "stone" : "block", ledge: stone, vents: mat === "clap" || mat === "log" });
        if (mat === "log") logs(); else H.skinAll(plinth, wallTop, holes, body, SK, { mat: cover, foot: true, eave: !flat });
      }
      /* round logs laid up with a finger of clay between them; at the corners
         they cross, the side walls' half a log lower, and run on past */
      function logs() {
        const p = 0.3, r = 0.147, o0 = 0.05, y0 = plinth + 0.06, n = ctx.lite ? 3 : 4, end = 0.33;
        H.skinAll(plinth, wallTop, holes, 0xa79880, 0.075);
        for (const f of FC) {
          const N = H.nrm(f);
          let i = 0;
          for (let y = y0 + (f.horiz ? p / 2 : 0); y < wallTop + 0.05; y += p, i++) {
            const tone = shade(body, 0.86 + 0.26 * H.hash(0x1c00 + i * 5 + f.s * 131)), cuts = [];
            for (const h of holes) if (h.s === f.s && y + r > h.y0 && y - r < h.y1) cuts.push([h.t0 - 0.025, h.t1 + 0.025]);
            for (const q of HP.spans(-f.span / 2, f.span / 2, cuts)) {
              if (!H.free) { H.fb(f, q[0], q[1], y - r * 0.8, y + r * 0.8, 0.05, o0 + r, tone); continue; }
              for (let k = 0; k < n; k++) {
                const a = -1.35 + 2.7 * k / n, b = -1.35 + 2.7 * (k + 1) / n, c = (a + b) / 2;
                H.mesh.poly([H.at(f, q[0], y + Math.sin(a) * r, o0 + Math.cos(a) * r), H.at(f, q[1], y + Math.sin(a) * r, o0 + Math.cos(a) * r), H.at(f, q[1], y + Math.sin(b) * r, o0 + Math.cos(b) * r), H.at(f, q[0], y + Math.sin(b) * r, o0 + Math.cos(b) * r)],
                  [N[0] * Math.cos(c), Math.sin(c), N[2] * Math.cos(c)], tone, c < -0.4 ? 0.82 : 1);
              }
            }
            for (const sg of [-1, 1]) { const e = sg * f.span / 2, x = end + 0.06 * (H.hash(0x1d00 + i * 3 + f.s * 17 + sg) - 0.5); if (H.free) H.tubeF(f, [e - sg * 0.05, y, o0], [e + sg * x, y, o0], r, tone, ctx.lite ? 6 : 9, 1.42); else H.fb(f, Math.min(e, e + sg * x), Math.max(e, e + sg * x), y - 0.12, y + 0.12, -0.08, 0.18, shade(tone, 0.9)); }
          }
        }
      }
      if (mat === "clap") H.cornerBoards(plinth + 0.05, wallTop, 0.16, SK + 0.03, trim);
      if (mat === "brick" || mat === "stone") H.quoins(plinth + 0.07, wallTop - 0.3, 0.55, 0.3, SK + 0.035, stone, shade(stone, 0.94));

      /* ---- THE WINDOWS' DRESS ---- */
      // (a log wall's casing has blocking behind it: the wall falls away between two logs)
      const block = function (f, a, b, y0, y1) { if (mat === "log") H.fb(f, a, b, y0, y1, 0.06, SK, shade(trim, 0.9)); };
      for (const op of holes) {
        if (op.door) continue;
        const slot = op.y1 - op.y0 < 1.0, c = slot ? 0.08 : 0.11;
        if (mat === "adobe") { H.fb(op.f, op.t0 - 0.2, op.t1 + 0.2, op.y1 + 0.02, op.y1 + 0.2, SK - 0.04, SK + 0.05, trim); H.fb(op.f, op.t0 - 0.05, op.t1 + 0.05, op.y0 - 0.08, op.y0 - 0.02, SK - 0.06, SK + 0.04, shade(body, 0.86)); }
        else if (mat === "brick" || mat === "stone") H.trim(op, { skin: SK, cw: 0, col: stone, head: "jack", headCol: mat === "brick" ? shade(body, 0.8) : stone, key: slot ? null : stone, archH: 0.24, sill: { h: 0.08, proj: 0.08, over: 0.06, col: stone } });
        else {
          block(op.f, op.t0 - c - 0.01, op.t0 - 0.015, op.y0 - 0.1, op.y1 + 0.14); block(op.f, op.t1 + 0.015, op.t1 + c + 0.01, op.y0 - 0.1, op.y1 + 0.14); block(op.f, op.t0, op.t1, op.y1 + 0.015, op.y1 + 0.14); block(op.f, op.t0, op.t1, op.y0 - 0.12, op.y0 - 0.045);
          H.trim(op, { skin: SK, cw: c, col: trim, head: slot || mat === "stucco" ? "flat" : "cap", sill: { h: 0.06, proj: 0.07, over: 0.04, col: trim } });
        }
      }
      if (rear) {
        const c = wood || mat === "log" ? trim : stone;
        for (const sg of [-1, 1]) { const a = sg < 0 ? rear.t0 - 0.12 : rear.t1; block(bf, a, a + 0.12, 0.02, 2.4); H.fb(bf, a, a + 0.12, 0.02, 2.4, SK - 0.02, SK + 0.03, c); }
        block(bf, rear.t0, rear.t1, 2.29, 2.42); H.fb(bf, rear.t0 - 0.12, rear.t1 + 0.12, 2.29, 2.42, SK - 0.02, SK + 0.03, c);
      }

      /* ---- THE ROOF AND THE FRONT ---- */
      H.doorColour(wood ? 0x2b4a5c : 0x5a3a26);
      const laps = spec.laps || (mat === "stucco" ? "tile" : mat === "clap" ? "shingle" : "seam");
      const gable = mat === "log" ? shade(body, 0.92) : body, gp = Math.max(SK + 0.012, 0.11);
      const RO = { base: eb, pitch: pitch, step: 0.13, eave: eave, rake: 0.32, roof: roof, roof2: shade(roof, 0.92), soffit: trim, fascia: trim, fasciaH: 0.26, gutter: shade(trim, 0.92), ridge: shade(roof, 0.84),
        rakeBoard: true, hipCaps: true, mat: ROOFING[laps] || "seam", core: gable, coreMat: mat === "log" ? "batten" : cover, coreProj: gp };
      const beamB = H.doorH + 0.03, dep = 1.75, deckCol = mat === "log" ? 0x8a6a48 : 0xa9a69e, postCol = mat === "log" ? body : trim;
      const wide = Math.min(6.4, S - 2.2), sealAt = function (y, r, out) { if (ctx.seal) ctx.seal(df, y, r, "federal", out); };
      const lay = { half: wide / 2, posts: [] };                                 // the walk before the door: how wide, and what stands on it
      // the board the name is painted on (buildings.js signAwning letters it), a swan-neck lamp over each half
      const name = function (cy, h, w, proj) {
        const paint = spec.police ? NAVY : BOARDS[(spec.board != null ? spec.board : Math.floor(H.hash(0x1a07) * BOARDS.length)) % BOARDS.length];
        H.fb(df, -w / 2 - 0.05, w / 2 + 0.05, cy - h / 2 - 0.05, cy + h / 2 + 0.05, proj - 0.07, proj, paint.fg);
        F.signPanel(ctx, df, cy, h, w, proj - 0.035);
        Object.assign(ctx.__sign, { paint: paint, awn: false });
        const y = cy + h / 2 + 0.05, o = proj - 0.035;
        for (const t of [-w / 4, w / 4]) {
          H.tubeF(df, [t, y - 0.02, o], [t, y + 0.17, o], 0.016, IRON, 6); H.tubeF(df, [t, y + 0.165, o - 0.01], [t, y + 0.215, o + 0.12], 0.014, IRON, 6); H.tubeF(df, [t, y + 0.215, o + 0.115], [t, y + 0.17, o + 0.26], 0.014, IRON, 6);
          if (H.free) { H.mesh.tube(H.at(df, t, y + 0.2, o + 0.24), H.at(df, t, y + 0.09, o + 0.3), 0.035, 0.1, IRON, 10); H.mesh.tube(H.at(df, t, y + 0.13, o + 0.275), H.at(df, t, y + 0.095, o + 0.297), 0.03, 0.082, 0xffe9b8, 10, 1); }
        }
      };
      if (!flat) {
        const inn = form === "front", rx = form === "hip" ? H.W >= H.D : inn ? !df.horiz : df.horiz, ends = FC.filter(function (f) { return f.horiz !== rx; });
        const r = H.roof(Object.assign({}, RO, { kind: form === "hip" ? "hip" : "gable", axis: rx ? "x" : "z" }));
        H.frieze(eb - 0.03, 0.18, SK, trim, form === "hip" ? null : FC.filter(function (f) { return f.horiz === rx; }));
        if (form !== "hip") { H.belt(eb - 0.13, eb + 0.02, [], gp + 0.03, trim, { faces: ends }); for (const f of ends) if (!(inn && f.s === df.s)) H.gableVent(f, eb + 0.4 + (r.top - eb) * 0.28, 0.6, 0.44, trim, null, gp + 0.006); }
        const kind = mat === "brick" || mat === "stone" || mat === "stucco" ? { round: 0.13 } : { post: mat === "log" ? 0.24 : 0.2, brackets: mat === "log" ? postCol : trim };
        const porch = function (a, b) {
          const p = H.porch(df, a, b, dep, Object.assign({ deckCol: deckCol, postCol: postCol, beamCol: trim, beamB: beamB, beamH: 0.36, ceilCol: 0xd9d4c6, noSteps: true, roof: null, boards: mat === "log" || mat === "clap" }, kind, { bay: b - a > 8 ? 2.9 : 2.1 }));
          for (const q of [a - 0.012, b - 0.188]) H.fb(df, q, q + 0.2, beamB, p.top + 0.07, SK, dep - 0.26, trim);      // the beam back to the wall at each end
          lay.half = b; lay.posts = p.posts; return p;
        };
        if (inn) {
          // a porch the width of the front under a lean-to roof, the star in the gable above
          const a = S / 2 - 0.15, p = porch(-a, a);
          H.roofF(df, -a, a, 0, dep, Object.assign({}, RO, { base: p.top, kind: "shed", pitch: 0.24, step: 0.1, eave: 0.2, rake: 0.12, core: trim, v0clip: SK - 0.01 }));
          name(beamB + 0.3, 0.6, 3.35, dep + 0.42); sealAt(eb + 1.35, 0.55, gp - 0.04);
        } else {
          // a gabled portico, the name on its beam, the star in its gable
          const pb = beamB + 0.42, w = wide / 2; porch(-w, w);
          H.crossGable(df, 0, wide, Math.max(0.6, ((pb + (w + 0.22) * 0.52) - eb) / pitch - eave + 0.5), Object.assign({}, RO, { base: pb, pitch: 0.52, eave: 0.22, rake: 0.16, rakeW: 0.17, out: dep - 0.05, coreProj: 0.03, gutter: null, core: mat === "log" ? gable : wood ? trim : body, coreMat: mat === "log" || mat === "clap" ? "batten" : cover }));
          H.fb(df, -w, w, beamB + 0.36, pb + 0.03, dep - 0.2, dep, trim);
          name(beamB + 0.3, 0.6, 3.35, dep + 0.22); sealAt(pb + 0.96, 0.42, dep - 0.04);
        }
      } else if (form === "flat") {
        const pt = rTop + H.PP, cw = Math.min(6.2, S - 3.2) / 2, c = wide / 2;
        H.ab(-H.W / 2 + 0.3, H.W / 2 - 0.3, pt - 0.35, pt - 0.25, -H.D / 2 + 0.3, H.D / 2 - 0.3, 0x5c6063);
        H.belt(pt - 0.5, pt - 0.32, [], SK + 0.06, stone); H.belt(pt - 0.02, pt + 0.12, [], SK + 0.12, stone);
        // the middle of the front stands up over the door, and carries the star
        H.clad(df, -cw, cw, 2.8, pt + 0.95, SK - 0.02, SK + 0.14, cover, body); H.fb(df, -cw, cw, pt + 0.1, pt + 0.95, -0.3, SK, body);
        for (const sg of [-1, 1]) { const a = sg > 0 ? cw - 0.55 : -cw, b = a + 0.55; if (!holes.some(function (h) { return h.s === df.s && h.t0 < b + 0.12 && h.t1 > a - 0.12; })) { H.clad(df, a, b, plinth, 2.8, SK - 0.02, SK + 0.14, cover, body); H.busy.push({ s: df.s, t0: a, t1: b, y0: 0, y1: 2.8 }); } }
        H.fb(df, -cw - 0.1, cw + 0.1, pt + 0.95, pt + 1.1, -0.36, SK + 0.24, stone); H.clad(df, -0.9, 0.9, pt + 1.1, pt + 1.35, -0.3, SK + 0.14, cover, body); H.fb(df, -1.0, 1.0, pt + 1.35, pt + 1.46, -0.36, SK + 0.22, stone);
        sealAt(pt + 0.22, 0.5, SK + 0.12);
        // the canopy: a steel tray on two posts and two rods
        const cy = beamB + 0.06; lay.posts = [-c + 0.12, c - 0.12];
        H.fb(df, -c, c, cy, cy + 0.1, 0, dep, 0xd4d0c4); H.fb(df, -c - 0.04, c + 0.04, cy - 0.03, cy + 0.22, dep, dep + 0.06, IRON); for (const t of [-c - 0.04, c]) H.fb(df, t, t + 0.04, cy - 0.03, cy + 0.22, 0, dep, IRON);
        for (const t of lay.posts) { H.columnF(df, t, dep - 0.12, H.DECK, 0.06, cy - H.DECK, IRON, 10); H.fb(df, t - 0.11, t + 0.11, 0.1, 0.13, dep - 0.23, dep - 0.01, IRON); H.solidF(df, t - 0.07, t + 0.07, 0.1, cy, dep - 0.19, dep - 0.05); }
        for (const t of [-0.9, 0.9]) H.lamp(df, t, cy - 0.02, dep * 0.55, 0.07, 0xffe2a6);
        // the name stands on the canopy's edge, stayed from behind: on the wall the canopy would hide it from the walk
        name(cy + 0.57, 0.6, 3.35, dep + 0.06);
        for (const t of [-1.3, 1.3]) { H.tubeF(df, [t, cy + 0.78, dep - 0.02], [t, cy + 0.1, dep - 0.5], 0.018, IRON, 6); H.fb(df, t - 0.03, t + 0.03, cy + 0.1, cy + 0.88, dep - 0.03, dep, IRON); }
        H.fb(df, -c, c, -0.3, H.DECK, 0, dep, deckCol); H.platF(df, -c, c, 0, dep, H.DECK); H.porches.push({ f: df, t0: -c, t1: c, dep: dep });
        H.downpipes(SK, { y: pt - 0.55, col: ZINC });
      } else {
        // the portal: round posts, corbels, a beam, the vigas over them
        const t0 = -wide / 2, t1 = wide / 2, bb = beamB, viga = function (f, t, y, o1, r) { if (H.free) H.tubeF(f, [t, y, 0.03], [t, y, o1], r, trim, 7, 1.35); else H.fb(f, t - r, t + r, y - r, y + r, 0, o1, trim); };
        H.fb(df, t0, t1, -0.3, H.DECK, 0, dep, 0xa0785a); H.platF(df, t0, t1, 0, dep, H.DECK); H.porches.push({ f: df, t0: t0, t1: t1, dep: dep });
        const n = Math.max(3, Math.round(wide / 2.0));
        for (let i = 0; i <= n; i++) { const t = t0 + 0.2 + (wide - 0.4) * i / n; if (Math.abs(t) < H.doorW / 2 + 0.35) continue; lay.posts.push(t); H.columnF(df, t, dep - 0.22, H.DECK, 0.13, bb - H.DECK - 0.18, trim, 10); H.fb(df, t - 0.42, t + 0.42, bb - 0.18, bb, dep - 0.32, dep - 0.12, trim); H.solidF(df, t - 0.13, t + 0.13, H.DECK, bb, dep - 0.35, dep - 0.09); }
        H.fb(df, t0 - 0.1, t1 + 0.1, bb, bb + 0.42, dep - 0.34, dep - 0.06, trim);
        for (let t = t0 + 0.05; t <= t1; t += 0.62) viga(df, t, bb + 0.5, Math.abs(t) < 1.85 ? dep - 0.02 : dep + 0.26 + 0.07 * H.hash(0x1e40 + Math.round(t * 5)), 0.08);      // (sawn off behind the name)
        H.clad(df, t0 - 0.12, t1 + 0.12, bb + 0.58, bb + 0.8, -0.02, dep + 0.06, "adobe", body);
        name(bb + 0.24, 0.6, 3.35, dep + 0.08); sealAt(wallTop + 0.5, 0.42, SK - 0.02);
        H.ab(-H.W / 2 + 0.3, H.W / 2 - 0.3, rTop + H.PP - 0.3, rTop + H.PP - 0.2, -H.D / 2 + 0.3, H.D / 2 - 0.3, shade(body, 0.8));
        for (const f of FC) if (f.s !== df.s) for (let t = -f.span / 2 + 0.7, i = 0; t < f.span / 2 - 0.4; t += 0.9, i++) viga(f, t, rTop + 0.27, SK + 0.3 + 0.14 * H.hash(0x1e00 + i + f.s * 41), 0.09);
      }

      /* ---- THE ENTRANCE: its casing and its two lamps ---- */
      if (!H.noDoor) {
        const hw = H.doorW / 2 + 0.015;
        if (mat === "adobe") H.fb(df, -hw - 0.3, hw + 0.3, H.doorH + 0.03, H.doorH + 0.24, SK - 0.04, SK + 0.06, trim);
        for (const e of [-hw - 0.16, hw]) block(df, e, e + 0.16, 0.02, H.doorH + 0.18);
        block(df, -hw, hw, H.doorH + 0.02, H.doorH + 0.18);
        H.doorcase(mat === "adobe" ? "none" : "casing", { col: mat === "brick" || mat === "stone" ? stone : trim, skin: SK, w: 0.16 });
        for (const sg of [-1, 1]) {
          const t = sg * (H.doorW / 2 + 0.46);
          block(df, t - 0.13, t + 0.13, 1.8, 2.24); block(df, t - 0.24, t + 0.24, 1.36, 1.64);      // (the lamp's and the house number's)
          if (!spec.police) { H.fix(df, "lantern", t, 2.0, SK); continue; }
          // the blue lamp: a square lantern on a bracket
          H.mb(df, t - 0.06, t + 0.06, 1.9, 2.2, SK, SK + 0.025, IRON); H.tubeF(df, [t, 2.14, SK + 0.02], [t, 2.24, SK + 0.17], 0.012, IRON, 5);
          H.mb(df, t - 0.1, t + 0.1, 2.16, 2.19, SK + 0.07, SK + 0.27, IRON); H.mb(df, t - 0.05, t + 0.05, 2.19, 2.24, SK + 0.12, SK + 0.22, IRON); H.mb(df, t - 0.075, t + 0.075, 1.87, 1.9, SK + 0.095, SK + 0.245, IRON);
          for (const a of [-0.08, 0.064]) for (const o of [0.09, 0.234]) H.mb(df, t + a, t + a + 0.016, 1.9, 2.16, SK + o, SK + o + 0.016, IRON);
          H.lamp(df, t, 2.03, SK + 0.17, 0.085, 0x2257e0);
        }
        H.doorstep(SK, { side: 1, box: false, pot: false });
      }

      /* ---- WHAT STANDS ROUND IT ---- */
      const R = Math.max(1.9, Math.min(2.3, ctx.room ? ctx.room(df.s) : 2.3)) - 0.03;
      // a stretch of the front's wall that is taken at some height, with the hand's breadth it wants beside it
      const taken = holes.filter(function (h) { return h.s === df.s && !h.door; }).map(function (h) { return [h.t0 - 0.33, h.t1 + 0.33]; });
      for (const q of H.busy) if (q.s === df.s) taken.push([q.t0 - 0.2, q.t1 + 0.2]);
      taken.push([-H.doorW / 2 - 0.8, H.doorW / 2 + 0.8]);
      // the notices, in a glazed case in the middle of the bare wall nearest the door; no such wall, no case
      let board = null;
      for (const q of HP.spans(-S / 2 + 0.75, S / 2 - 0.75, taken)) { const c = (q[0] + q[1]) / 2, w = Math.min(CASE.w, q[1] - q[0]); if (w > 0.48 && (!board || Math.abs(c) < Math.abs(board.t))) board = { t: c, w: w }; }
      if (board) {
        const a = board.t - board.w / 2, b = board.t + board.w / 2, y = 1.12, h = CASE.h, iw = board.w - 0.1, k = SK + 0.02;
        block(df, a, b, y, y + h);
        H.mb(df, a, b, y, y + h, SK - 0.01, k, 0x4a3a28);
        for (const e of [[a, a + 0.05], [b - 0.05, b]]) H.mb(df, e[0], e[1], y, y + h, SK, SK + 0.075, IRON);
        for (const e of [y, y + h - 0.05]) H.mb(df, a, b, e, e + 0.05, SK, SK + 0.075, IRON);
        H.mb(df, a - 0.03, b + 0.03, y + h, y + h + 0.03, SK, SK + 0.12, IRON);
        if (ctx.wallAd) ctx.wallAd(df, board.t, y + h / 2, iw, h - 0.1, k + 0.012, notices(), [0, 0, Math.min(1, iw / (CASE.w - 0.1)), 1]);
      }
      // a bench on the walk, in the middle of the way from the door to a post or from one post to the next
      {
        const side = board && board.t > 0 ? -1 : 1, B = [];
        for (const sg of [side, -side]) {
          const stop = [H.doorW / 2 + 0.42].concat(lay.posts.map(function (t) { return t * sg - 0.16; }).filter(function (t) { return t > H.doorW / 2 + 0.5; }).sort(function (a, b) { return a - b; }));
          for (let i = 0; i + 1 < stop.length; i++) { const a = stop[i] + (i ? 0.32 : 0), g = stop[i + 1] - a; if (g > 1.25) B.push({ t: sg * (a + g / 2), len: Math.min(1.5, g - 0.12) }); }
        }
        if (B.length) {
          const t = B[0].t, h = B[0].len / 2, y = H.DECK, o = SK + 0.09;
          for (const e of [-h + 0.13, h - 0.13]) { H.mb(df, t + e - 0.025, t + e + 0.025, y, y + 0.42, o + 0.02, o + 0.07, IRON); H.mb(df, t + e - 0.025, t + e + 0.025, y, y + 0.42, o + 0.38, o + 0.43, IRON); H.mb(df, t + e - 0.025, t + e + 0.025, y + 0.38, y + 0.42, o + 0.02, o + 0.43, IRON); H.mb(df, t + e - 0.025, t + e + 0.025, y + 0.42, y + 0.84, o, o + 0.05, IRON); H.mb(df, t + e - 0.025, t + e + 0.025, y + 0.6, y + 0.63, o + 0.05, o + 0.42, IRON); }
          for (let i = 0; i < 4; i++) H.mb(df, t - h, t + h, y + 0.42, y + 0.455, o + 0.06 + i * 0.1, o + 0.145 + i * 0.1, OAK);
          for (let i = 0; i < 3; i++) H.mb(df, t - h, t + h, y + 0.52 + i * 0.11, y + 0.61 + i * 0.11, o + 0.05, o + 0.08, OAK);
          H.solidF(df, t - h, t + h, y, y + 0.46, SK + 0.05, o + 0.46);
        }
      }
      /* the flag: on its own footing at the corner away from the sheriff's
         window; where the porch takes the whole front, over the gable */
      const fs = -m * (df.horiz ? (df.out > 0 ? 1 : -1) : (df.out > 0 ? -1 : 1));
      if (ctx.flag && form === "front") { const top = eb + (S / 2 + eave) * pitch + 0.05, p = H.pt(df, 0, -0.5); H.fb(df, -0.14, 0.14, top - 0.12, top + 0.1, -0.64, -0.36, IRON); ctx.flag(p.x, top + 0.06, p.z, 3.6); }
      else if (ctx.flag) { const t = fs * (S / 2 - 0.9), p = H.pt(df, t, 1.5); H.fb(df, t - 0.3, t + 0.3, -0.3, 0.12, 1.2, 1.8, stone); ctx.flag(p.x, 0.1, p.z, 7.2); H.solidF(df, t - 0.08, t + 0.08, 0, 2.4, 1.42, 1.58); }

      // ---- the back: a hood over the steel door, its lamp, bollards, the plant and the bins
      if (rear) {
        const t = rear.t;
        H.fix(bf, "hood", t, 2.52, SK, { w: H.doorW + 0.7, d: 1.3, tint: 0x5a5f64, out: 0.6 }); H.fix(bf, "wallpack", t + (t > 0 ? -1 : 1) * (H.doorW / 2 + 0.5), 2.2, SK, { out: 0.3 });
        H.fb(bf, t - 1.4, t + 1.4, -0.3, 0.06, 0, R - 0.25, 0x9a988f); H.platF(bf, t - 1.4, t + 1.4, 0, R - 0.25, 0.06);
        for (const e of [-1.35, 1.35]) { H.fix(bf, "bollard", t + e, 0, R - 0.35, { out: 0.1 }); H.solidF(bf, t + e - 0.09, t + e + 0.09, 0, 1.05, R - 0.44, R - 0.26); }
        const e0 = bf.span / 2, clear = function (a, w) { return Math.abs(a - t) > w / 2 + 1.6 && !holes.some(function (h) { return h.s === bf.s && !h.door && h.y0 < 1.5 && h.t1 > a - w / 2 && h.t0 < a + w / 2; }); };
        const spots = []; for (let a = -e0 + 1.0; a <= e0 - 1.0; a += 0.35) if (clear(a, 1.1)) spots.push(a);
        const put = function (w) { for (let i = 0; i < spots.length; i++) if (spots[i] != null) { const a = spots[i]; for (let k = 0; k < spots.length; k++) if (spots[k] != null && Math.abs(spots[k] - a) < w + 0.2) spots[k] = null; H.busy.push({ s: bf.s, t0: a - w / 2 - 0.1, t1: a + w / 2 + 0.1, y0: 0, y1: 1.2 }); return a; } return null; };
        const c = put(1.0); if (c != null) { H.fb(bf, c - 0.5, c + 0.5, 0, 0.08, SK + 0.12, SK + 1.0, 0x9a988f); H.fb(bf, c - 0.42, c + 0.42, 0.08, 0.92, SK + 0.18, SK + 0.92, 0xc9cbc6); for (let i = 0; i < 10; i++) H.mb(bf, c - 0.38, c + 0.38, 0.17 + i * 0.066, 0.2 + i * 0.066, SK + 0.92, SK + 0.932, 0x7f8488); H.fb(bf, c - 0.3, c + 0.3, 0.92, 0.95, SK + 0.26, SK + 0.84, 0x4a4f52); H.tubeF(bf, [c + 0.34, 0.5, SK + 0.2], [c + 0.34, 0.5, SK - 0.02], 0.03, 0x24272a, 6); H.solidF(bf, c - 0.45, c + 0.45, 0, 0.95, SK + 0.12, SK + 0.95); }
        const g = put(1.3); if (g != null) for (const e of [-0.33, 0.33]) { H.fb(bf, g + e - 0.27, g + e + 0.27, 0.12, 0.95, SK + 0.15, SK + 0.75, e < 0 ? 0x2f4a3a : 0x35404a); H.fb(bf, g + e - 0.3, g + e + 0.3, 0.95, 1.02, SK + 0.11, SK + 0.8, e < 0 ? 0x263d30 : 0x2b343d); H.fb(bf, g + e - 0.25, g + e + 0.25, 0, 0.16, SK + 0.12, SK + 0.26, 0x1c1d20); H.solidF(bf, g + e - 0.3, g + e + 0.3, 0, 1.02, SK + 0.1, SK + 0.8); }
      }
      /* THE MAST: three legs laced together, on the ground at the side of the
         house toward the back, stayed to the eave, two aerials and the red lamp. */
      if (ctx.beam && !ctx.grid) {
        const sf = H.face(df.horiz ? (m > 0 === df.out < 0 ? 2 : 3) : (m > 0 === df.out > 0 ? 0 : 1)), back = bf.out * (sf.span / 2 - 1.35), top = 12.5, o = 0.95;
        const L = [[-0.17, -0.1], [0.17, -0.1], [0, 0.2]], q = function (i, y, k) { const p = H.pt(sf, back + L[i][0] * k, o + L[i][1] * k); return [p.x, y, p.z]; };
        const bar = function (a, b, w, c) { const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz); ctx.beam(a[0], a[1], a[2], b[0], b[1], b[2], w, w, n > 0.01 ? -dz / n : 1, n > 0.01 ? dx / n : 0, c); };
        H.busy.push({ s: sf.s, t0: back - 0.6, t1: back + 0.6, y0: 0, y1: 4 });
        H.fb(sf, back - 0.4, back + 0.4, -0.3, 0.12, o - 0.35, o + 0.45, 0x9a988f);
        for (let i = 0; i < 3; i++) bar(q(i, 0.1, 1), q(i, top, 0.55), 0.04, ZINC);
        const N = 13; for (let k = 0; k < N; k++) for (let i = 0; i < 3; i++) { const y0 = 0.3 + (top - 0.4) * k / N, y1 = 0.3 + (top - 0.4) * (k + 1) / N, s0 = 1 - 0.45 * (y0 / top), s1 = 1 - 0.45 * (y1 / top); bar(q(i, y0, s0), q((i + 1) % 3, y1, s1), 0.018, ZINC); }
        const c = H.pt(sf, back, o); bar([c.x, top - 0.1, c.z], [c.x, top + 2.2, c.z], 0.035, 0xd9d5c8);
        for (const e of [-1, 1]) { const a = H.pt(sf, back + e * 0.65, o); bar([a.x, top - 2.0, a.z], [a.x, top - 0.3, a.z], 0.028, 0xd9d5c8); bar([c.x, top - 1.9, c.z], [a.x, top - 1.9, a.z], 0.025, ZINC); }
        H.fb(sf, back - 0.05, back + 0.05, 2.9, 2.96, SK, o - 0.05, ZINC); H.lamp(sf, back, top - 0.02, o + 0.0, 0.09, 0xff3a2a);
        H.fb(sf, back - 0.26, back + 0.26, 0.12, 1.0, SK + 0.02, SK + 0.42, 0x7d858a); H.solidF(sf, back - 0.35, back + 0.35, 0, 3, o - 0.25, o + 0.3); H.solidF(sf, back - 0.26, back + 0.26, 0, 1.0, SK, SK + 0.44);
      }
      if (!flat) { H.downpipes(SK); H.roofBits({ aerial: 0 }); }
      H.utilities(SK);
    },
  });
})();
