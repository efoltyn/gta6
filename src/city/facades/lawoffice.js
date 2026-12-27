/* ============================================================
   city/facades/lawoffice.js — THE COUNTY SHERIFF'S OFFICE: a one-storey
   public building in a small town, on its own ground.

   What makes one read as one from across the street: a porch or canopy with
   the name on it and the star over the name; a flag in front; the notices in
   a glazed case by the door and a bench beside them; the radio mast at the
   back; small barred slots high up where the cells are; and at the rear a
   plain steel door under its own lamp, bollards, the condensers, the bins.

   The windows and the rear door come from city/lawoffice.js plan(): they
   stand where its rooms have them. The carpentry is facades/house_parts.js.

   spec: { mat, form, body, trim, roof, police }
     mat   "brick" | "stone" | "clap" | "log" | "adobe" | "stucco"
     form  "gable"   the roof along the street, a gabled portico before the door
           "front"   a gable end to the street over a full-width porch
           "hip"     a hipped roof, a hipped porch, the star on its own gable
           "flat"    a parapet stepped up over the door, a steel canopy
           "portal"  a flat adobe roof over a porch of round posts and vigas
     police  blue lamps either side of the door instead of white
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.registerFacade) return;

  /* A SLOPE IS A SLOPE. A board of any outline lying at any angle: pts, the
     corners of its upper face in order seen from outside, th thick beneath. */
  function board(ctx, pts, th, col) {
    const T = window.THREE, a = pts[0], b = pts[1], c = pts[2], n = pts.length;
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const pos = [], nor = [], lo = pts.map(function (p) { return [p[0] - nx * th, p[1] - ny * th, p[2] - nz * th]; });
    const tri = function (p, q, r) {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const k = Math.hypot(x, y, z) || 1; x /= k; y /= k; z /= k;
      pos.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]); nor.push(x, y, z, x, y, z, x, y, z);
    };
    for (let i = 1; i < n - 1; i++) { tri(pts[0], pts[i], pts[i + 1]); tri(lo[0], lo[i + 1], lo[i]); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(pts[j], pts[i], lo[i]); tri(pts[j], lo[i], lo[j]); }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    const idx = []; for (let i = 0; i < pos.length / 3; i++) idx.push(i); g.setIndex(idx);
    ctx.part(g, col, 0, 0, 0);
  }
  /* A PITCHED ROOF in face f's own terms: the ridge runs along t (kind "gable"
     or "hip"), or out of the face (kind "out": a portico's, a front gable's).
     t0..t1 and o0..o1 are the walls under it; base: the underside at the eave.
     o: { pitch, eave, rake, roof, trim, gable, laps: "seam"|"tile"|"shingle", back } */
  function roofOver(H, F, f, kind, t0, t1, o0, o1, base, o) {
    const ctx = H.ctx, s = o.pitch, e = o.eave, rk = o.rake, TH = 0.09, shade = CBZ.HOUSE_PARTS.shade, phone = !!CBZ.isMobileDevice;
    const P = function (t, y, d) { const q = H.pt(f, t, d); return [q.x, y, q.z]; };
    // (which way round a face's own (t, up, out) reads from outside)
    const flip = (f.horiz ? 1 : -1) * f.out > 0, put = function (pts, th, col) { if (ctx.part) board(ctx, flip ? pts : pts.slice().reverse(), th, col); };
    const line = function (a, b, w, d, nt, no, col) { if (!ctx.beam) return; const n0 = H.pt(f, 0, 0), n1 = H.pt(f, nt, no); ctx.beam(a[0], a[1], a[2], b[0], b[1], b[2], w, d, n1.x - n0.x, n1.z - n0.z, col); };
    const lap = shade(o.roof, o.laps === "tile" ? 1.12 : 1.16), step = (o.laps === "tile" ? 0.36 : 0.5) * (phone ? 1.7 : 1), rw = o.laps === "tile" ? 0.13 : 0.035, rh = o.laps === "tile" ? 0.06 : 0.045;
    if (kind === "out") {
      const tc = (t0 + t1) / 2, half = (t1 - t0) / 2 + e, top = base + half * s, a = o0, b = o1 + rk;
      for (const sg of [-1, 1]) {
        const q = [P(tc + sg * half, base + TH, b), P(tc, top + TH, b), P(tc, top + TH, a), P(tc + sg * half, base + TH, a)];
        put(sg > 0 ? q : q.reverse(), TH, o.roof);
        if (o.laps === "shingle") { const n = Math.floor(half / 0.42); for (let i = 1; i <= n; i++) { const d = half * i / (n + 1); line(P(tc + sg * d, top - d * s + TH + 0.004, a), P(tc + sg * d, top - d * s + TH + 0.004, b), 0.05, 0.02, 1, 0, shade(o.roof, 0.86)); } }
        else { const n = Math.max(2, Math.round((b - a) / step)); for (let i = 0; i <= n; i++) { const d = a + 0.04 + (b - a - 0.08) * i / n; line(P(tc + sg * half, base + TH + rh / 2, d), P(tc, top + TH + rh / 2, d), rh, rw, 0, 1, lap); } }
        line(P(tc + sg * (half + 0.02), base - 0.04, b + 0.02), P(tc, top + 0.0, b + 0.02), 0.2, 0.05, 0, 1, o.trim);          // the barge board up the verge
        H.fb(f, tc + sg * half - 0.025, tc + sg * half + 0.025, base - 0.07, base + TH, a, b, o.trim);
      }
      line(P(tc, top + TH + 0.02, a), P(tc, top + TH + 0.02, b + 0.02), 0.06, 0.26, 1, 0, shade(o.roof, 0.8));
      const wt = (t1 - t0) / 2 + 0.02, y0 = base + (half - wt) * s;                                                            // the gable under it
      if (o.gable != null) put([P(tc - wt, base - 0.02, o1), P(tc + wt, base - 0.02, o1), P(tc + wt, y0, o1), P(tc, top, o1), P(tc - wt, y0, o1)], 0.16, o.gable);
      return { top: top, half: half, y: function (t) { return top - Math.abs(t - tc) * s; } };
    }
    // the ridge along t, over the whole house: o0 is the far wall, o1 the near one
    const oc = (o0 + o1) / 2, half = (o1 - o0) / 2 + e, top = base + half * s, hip = kind === "hip", x0 = t0 - (hip ? e : rk), x1 = t1 + (hip ? e : rk), r0 = hip ? x0 + half : x0, r1 = hip ? x1 - half : x1;
    for (const sg of [-1, 1]) {
      const q = [P(x0, base + TH, oc + sg * half), P(x1, base + TH, oc + sg * half), P(r1, top + TH, oc), P(r0, top + TH, oc)];
      put(sg > 0 ? q : q.reverse(), TH, o.roof);
      const reach = function (t) { return hip ? Math.min(half, t - x0, x1 - t) : half; };                                    // how far up a seam runs at t
      if (o.laps === "shingle") { const n = Math.floor(half / 0.42); for (let i = 1; i <= n; i++) { const d = half * i / (n + 1); line(P(hip ? x0 + d : x0, base + d * s + TH + 0.004, oc + sg * (half - d)), P(hip ? x1 - d : x1, base + d * s + TH + 0.004, oc + sg * (half - d)), 0.05, 0.02, 0, 1, shade(o.roof, 0.86)); } }
      else { const n = Math.round((x1 - x0) / step); for (let i = 0; i <= n; i++) { const t = x0 + 0.05 + (x1 - x0 - 0.1) * i / n, d = reach(t); if (d > 0.2) line(P(t, base + TH + rh / 2, oc + sg * half), P(t, base + d * s + TH + rh / 2, oc + sg * (half - d)), rh, rw, 1, 0, lap); } }
      const ea = oc + sg * half; H.fb(f, x0, x1, base - 0.1, base + TH, Math.min(ea, ea + sg * 0.04), Math.max(ea, ea + sg * 0.04), o.trim); H.fb(f, x0, x1, base - 0.02, base + 0.08, Math.min(ea + sg * 0.04, ea + sg * 0.15), Math.max(ea + sg * 0.04, ea + sg * 0.15), ZINC);
      const wl = oc + sg * (half - e); H.fb(f, x0, x1, base - 0.1, base - 0.07, Math.min(wl, ea), Math.max(wl, ea), o.trim);      // the soffit
    }
    line(P(r0, top + TH + 0.02, oc), P(r1, top + TH + 0.02, oc), 0.06, 0.28, 0, 1, shade(o.roof, 0.8));
    for (const sg of [-1, 1]) {
      const xe = sg < 0 ? x0 : x1, xr = sg < 0 ? r0 : r1;
      if (hip) {
        const q = [P(xe, base + TH, oc + half), P(xe, base + TH, oc - half), P(xr, top + TH, oc)]; put(sg > 0 ? q : q.reverse(), TH, o.roof);
        if (o.laps === "shingle") { const n = Math.floor(half / 0.42); for (let i = 1; i <= n; i++) { const d = half * i / (n + 1); line(P(xe - sg * d, base + d * s + TH + 0.004, oc - half + d), P(xe - sg * d, base + d * s + TH + 0.004, oc + half - d), 0.05, 0.02, 1, 0, shade(o.roof, 0.86)); } }
        else { const n = Math.round(2 * half / step); for (let i = 0; i <= n; i++) { const v = -half + 0.05 + (2 * half - 0.1) * i / n, d = half - Math.abs(v); if (d > 0.2) line(P(xe, base + TH + rh / 2, oc + v), P(xe - sg * d, base + d * s + TH + rh / 2, oc + v), rh, rw, 0, 1, lap); } }
        for (const v of [-1, 1]) line(P(xe, base + TH + 0.03, oc + v * half), P(xr, top + TH + 0.03, oc), 0.05, 0.2, v * sg, 1, shade(o.roof, 0.8));
        H.fb(f, Math.min(xe, xe + sg * 0.04), Math.max(xe, xe + sg * 0.04), base - 0.1, base + TH, oc - half, oc + half, o.trim); const w = sg < 0 ? t0 : t1; H.fb(f, Math.min(xe, w), Math.max(xe, w), base - 0.1, base - 0.07, oc - half, oc + half, o.trim);
      } else {
        for (const v of [-1, 1]) line(P(xe + sg * 0.02, base - 0.04, oc + v * (half + 0.02)), P(xe + sg * 0.02, top, oc), 0.2, 0.05, 1, 0, o.trim);
        const xw = (sg < 0 ? t0 : t1) + sg * (o.gp || 0.12), hw = half - e + 0.02, y0 = base + e * s;
        const q = [P(xw, base - 0.02, oc - hw), P(xw, base - 0.02, oc + hw), P(xw, y0, oc + hw), P(xw, top, oc), P(xw, y0, oc - hw)]; if (o.gable != null) put(sg < 0 ? q : q.reverse(), 0.2, o.gable);
      }
    }
    return { top: top, half: half };
  }

  const BODY = { brick: [0x8a4a34, 0x97604a, 0x7c4636], stone: [0xa79d8a, 0x9a8f7e], clap: [0xe4dfd0, 0xb9c4c4, 0xcfc6ae], log: [0x7a5638, 0x6b4a30], adobe: [0xc09a70, 0xb4875f], stucco: [0xe6dcc6, 0xdccbb0] };
  // (over the shell's own 7 cm base course)
  const SKIN = { brick: 0.1, stone: 0.12, clap: 0.1, log: 0.16, adobe: 0.2, stucco: 0.1 };
  const IRON = 0x2b2f33, ZINC = 0x8f979c;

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
      const H = HP.begin(ctx, F), df = H.df, S = df.span, shade = HP.shade;
      const mat = SKIN[spec.mat] ? spec.mat : H.pick(0x1a01, ["brick", "stone", "clap"]);
      const form = mat === "adobe" ? "portal" : (spec.form || H.pick(0x1a02, ["gable", "front", "hip", "flat"]));
      const body = spec.body != null ? spec.body : H.pick(0x1a03, BODY[mat]), SK = SKIN[mat], rTop = H.rTop;
      const trim = spec.trim != null ? spec.trim : mat === "log" ? 0x4a3524 : mat === "adobe" ? 0x5a4030 : 0xe8e3d6;
      const roof = spec.roof != null ? spec.roof : 0x4b4f52, stone = HP.mix(0xc9c2b2, body, 0.12), base = HP.mix(0x7d7a74, body, 0.25);
      const flat = form === "flat" || form === "portal";
      const lampCol = spec.police ? 0x3f7dff : 0xffe2b0;
      H.publish({ body: body, trim: trim, roof: roof, flat: flat });

      /* ---- THE OPENINGS, where the rooms want them ---- */
      const LO = CBZ.lawOffice, m = LO ? LO.hand(ctx.ox, ctx.oz) : 1;
      const P = LO ? LO.plan(df.horiz ? H.W : H.D, df.horiz ? H.D : H.W, ctx.WT) : null;
      const on = P ? LO.onFaces(P, H.W, H.D, H.doorSide, m) : null;
      const holes = [], dh = H.doorHole(), bf = H.face(H.doorSide ^ 1);
      if (dh) holes.push(dh);
      if (on) for (const q of on.wins) { const op = H.win(H.face(q.s), 0, q.t, q.w, q.sill, q.head); op.style = q.style; holes.push(op); }
      else for (const f of H.faces) for (const op of H.row(f, 0, { per: 3.0, w: 1.1, sill: 0.95, head: 2.45 })) holes.push(op);
      const rear = on ? { s: bf.s, f: bf, k: 0, door: true, rear: true, t: on.back.t, t0: on.back.t - H.doorW / 2 - 0.02, t1: on.back.t + H.doorW / 2 + 0.02, y0: -0.4, y1: 2.27 } : null;
      if (rear) holes.push(rear);
      F.windowFrame(ctx, mat === "log" ? 0x3a2a1c : mat === "stucco" || mat === "clap" ? 0xf0ece0 : 0x3a3f42);
      for (const f of H.faces) F.windowStyle(ctx, f.s, 0, f.s === bf.s ? "security" : "sash");

      /* ---- THE WALLS ---- */
      const pitch = form === "hip" ? 0.42 : form === "front" ? 0.45 : 0.4, eave = 0.4;
      const wallTop = flat ? rTop + H.PP + 0.08 : H.eaveBase(pitch, eave) - 0.02;
      const plinth = mat === "clap" || mat === "log" || mat === "stucco" ? 0.4 : 0.5;
      if (mat === "adobe") {
        H.skinAll(1.2, wallTop, holes, body, SK);
        H.skinAll(-0.3, 1.0, holes, shade(body, 0.9), SK + 0.08); H.skinAll(1.0, 1.2, holes, shade(body, 0.95), SK + 0.04);
      } else {
        H.skinAll(plinth, wallTop, holes, mat === "log" ? 0xb3a288 : body, mat === "log" ? 0.07 : SK);
        H.belt(-0.3, plinth, holes, SK + 0.05, base); H.belt(plinth, plinth + 0.06, holes, SK + 0.08, stone);
      }
      for (const f of H.faces) {
        // (3 cm deep: the parcel fence in buildings.js drops anything under 2)
        if (mat === "brick") {                                                  // a joint every fourth course, and the odd brick burnt darker or paler
          H.courses(f, plinth + 0.06, wallTop - 0.05, holes, ctx.lite ? 0.6 : 0.3, 0.012, SK + 0.01, shade(body, 0.86), { o0: SK - 0.02 });
          const n = ctx.lite ? 0 : Math.round(f.span * (wallTop - plinth) * 1.9), rows = Math.floor((wallTop - plinth - 0.5) / 0.075);
          for (let i = 0; i < n; i++) {
            const row = Math.floor(H.hash(0x1b00 + i * 3 + f.s * 977) * rows), t = (Math.floor((H.hash(0x1b01 + i * 3 + f.s * 977) - 0.5) * (f.span - 1.3) / 0.23) + (row % 2) / 2) * 0.23, y = plinth + 0.075 + row * 0.075;
            if (holes.some(function (h) { return h.s === f.s && h.t1 + 0.16 > t && h.t0 - 0.16 < t + 0.21 && h.y1 + 0.3 > y && h.y0 - 0.14 < y; })) continue;
            H.fb(f, t, t + 0.215, y, y + 0.063, SK - 0.02, SK + 0.012, shade(body, i % 3 === 0 ? 1.14 : i % 3 === 1 ? 0.8 : 0.9));
          }
        }
        else if (mat === "clap") H.courses(f, plinth, wallTop, holes, ctx.lite ? 0.34 : 0.17, 0.03, SK + 0.02, shade(body, 0.8), { o0: SK - 0.01 });
        else if (mat === "log") H.courses(f, plinth - 0.2, wallTop, holes, 0.29, 0.25, SK, body, { alt: shade(body, 0.92), o0: 0.05 });
        else if (mat === "stone") {                                             // coursed blocks: every other one stands a finger proud, in two greys
          const ch = 0.42; let r = 0;
          for (let y = plinth + 0.06; y + ch * 0.6 < wallTop; y += ch, r++) {
            const y1 = Math.min(wallTop, y + ch) - 0.02, e = f.span / 2 + (f.horiz ? SK : 0), bw = 0.92;
            for (let t = -e + (r % 2 ? 0.3 : 0), i = 0; t < e; t += bw * 2, i++) {
              const a = t + 0.01, b = Math.min(e, t + bw * (0.8 + 0.35 * H.hash(0x1a40 + r * 7 + i + f.s * 31)));
              if (holes.some(function (h) { return h.s === f.s && h.t1 + 0.12 > a && h.t0 - 0.12 < b && h.y1 + 0.2 > y && h.y0 - 0.14 < y1; })) continue;
              H.fb(f, a, b, y, y1, SK - 0.02, SK + 0.02, shade(body, (r + i) % 3 === 0 ? 1.1 : (r + i) % 3 === 1 ? 0.9 : 1.02));
            }
          }
        }
      }
      if (mat === "clap") H.cornerBoards(plinth, wallTop, 0.16, SK + 0.035, trim);
      if (mat === "brick" || mat === "stone") H.quoins(plinth + 0.06, wallTop - 0.3, 0.55, 0.3, SK + 0.035, stone, shade(stone, 0.94));
      if (mat === "log") {                                                      // the crossed ends of the logs at every corner
        for (const f of H.faces) for (const sg of [-1, 1]) for (let y = plinth + 0.09 + (f.horiz ? 0 : 0.29), n = 0; y + 0.2 < wallTop; y += 0.58, n++) {
          const e = sg * (f.span / 2), a = sg > 0 ? e : e - 0.34, b = sg > 0 ? e + 0.34 : e;
          H.fb(f, a, b, y, y + 0.24, -0.2, SK + 0.01, shade(body, 0.86));
        }
      }

      /* ---- THE WINDOWS' DRESS ---- */
      for (const op of holes) {
        if (op.door) continue;
        const slot = op.y1 - op.y0 < 1.0;
        if (mat === "adobe") { H.fb(op.f, op.t0 - 0.2, op.t1 + 0.2, op.y1 + 0.02, op.y1 + 0.2, SK - 0.04, SK + 0.05, trim); H.fb(op.f, op.t0 - 0.05, op.t1 + 0.05, op.y0 - 0.08, op.y0 - 0.02, SK - 0.06, SK + 0.04, shade(body, 0.86)); }
        else if (mat === "brick" || mat === "stone") H.trim(op, { skin: SK, cw: 0, col: stone, head: "jack", headCol: mat === "brick" ? shade(body, 0.78) : stone, key: slot ? null : stone, archH: 0.24, sill: { h: 0.08, proj: 0.08, over: 0.06, col: stone } });
        else H.trim(op, { skin: SK, cw: slot ? 0.08 : 0.11, col: trim, head: slot || mat === "stucco" ? "flat" : "cap", sill: { h: 0.06, proj: 0.07, over: 0.04, col: trim } });
      }
      if (rear) for (const sg of [-1, 1]) H.fb(bf, sg < 0 ? rear.t0 - 0.12 : rear.t1, sg < 0 ? rear.t0 : rear.t1 + 0.12, 0.02, 2.4, SK - 0.02, SK + 0.03, mat === "clap" || mat === "stucco" ? trim : stone);
      if (rear) H.fb(bf, rear.t0 - 0.12, rear.t1 + 0.12, 2.29, 2.42, SK - 0.02, SK + 0.03, mat === "clap" || mat === "stucco" ? trim : stone);

      /* ---- THE ROOF AND THE FRONT ---- */
      H.doorColour(mat === "clap" || mat === "stucco" ? 0x2b4a5c : 0x5a3a26);
      const laps = spec.laps || (mat === "stucco" ? "tile" : mat === "clap" ? "shingle" : "seam");
      const RO = { pitch: pitch, eave: eave, rake: 0.32, roof: roof, trim: trim, gable: mat === "log" ? shade(body, 0.95) : body, gp: Math.max(SK + 0.02, 0.13), laps: laps };
      const beamB = H.doorH + 0.03, dep = 1.75, deckCol = mat === "log" ? 0x8a6a48 : 0xa9a69e, postCol = mat === "log" ? body : trim;
      const wide = Math.min(6.4, S - 2.2), sealAt = function (y, r, out) { if (ctx.seal) ctx.seal(df, y, r, "federal", out); };
      let front = dep;                                                          // how far the porch's face stands off the wall
      const name = function (cy, h, w, proj) {                                  // the board the name is painted on (buildings.js signAwning letters it)
        H.fb(df, -w / 2 - 0.05, w / 2 + 0.05, cy - h / 2 - 0.05, cy + h / 2 + 0.05, proj - 0.06, proj, IRON);
        F.signPanel(ctx, df, cy, h, w, proj);
        for (const t of [-w * 0.32, w * 0.32]) {                                // the lamps that light it, on goosenecks
          H.fb(df, t - 0.018, t + 0.018, cy + h / 2 + 0.05, cy + h / 2 + 0.24, proj - 0.05, proj - 0.015, IRON);
          H.fb(df, t - 0.018, t + 0.018, cy + h / 2 + 0.21, cy + h / 2 + 0.245, proj - 0.05, proj + 0.26, IRON);
          H.fb(df, t - 0.09, t + 0.09, cy + h / 2 + 0.15, cy + h / 2 + 0.21, proj + 0.17, proj + 0.35, IRON); H.lamp(df, t, cy + h / 2 + 0.14, proj + 0.26, 0.055, 0xffe2a6);
        }
      };
      if (!flat) {
        const eb = H.eaveBase(pitch, eave), dpt = 2 * df.halfN;
        const r = form === "front" ? roofOver(H, F, df, "out", -S / 2, S / 2, -dpt - 0.32, RO.gp, eb, RO) : roofOver(H, F, df, form === "hip" ? "hip" : "gable", -S / 2, S / 2, -dpt, 0, eb, RO);
        H.belt(eb - 0.3, eb - 0.1, [], SK + 0.05, trim, { faces: form === "hip" ? H.faces : H.faces.filter(function (f) { return (f.horiz === df.horiz) === (form === "gable"); }) });
        if (form === "front" && ctx.beam) {                                     // boards up the gable
          const hw = S / 2, d = mat === "log" ? shade(body, 0.78) : shade(body, 0.9), n = Math.round(S / (ctx.lite ? 1.6 : 0.8)), q1 = H.pt(df, 0, 1), q0 = H.pt(df, 0, 0);
          for (let i = 1; i < n; i++) { const t = -hw + S * i / n, yt = r.y(t) - 0.1, p = H.pt(df, t, RO.gp + 0.012); if (yt > eb + 0.2) ctx.beam(p.x, eb + 0.02, p.z, p.x, yt, p.z, 0.05, 0.03, q1.x - q0.x, q1.z - q0.z, d); }
        }
        if (form === "front") {                                                 // the gable's far end
          const w = H.pt(bf, 0, 0); if (ctx.part && w) { const t = S / 2 + 0.02, P3 = function (u, y) { const q = H.pt(bf, u, RO.gp); return [q.x, y, q.z]; }, y0 = eb + eave * pitch, q = [P3(-t, eb - 0.02), P3(t, eb - 0.02), P3(t, y0), P3(0, r.top), P3(-t, y0)]; board(ctx, (bf.horiz ? 1 : -1) * bf.out > 0 ? q : q.reverse(), 0.2, RO.gable); }
        }
        for (const f of H.faces) if (form !== "hip" && (f.horiz === df.horiz) === (form === "front")) H.belt(eb - 0.14, eb + 0.02, [], RO.gp + 0.03, trim, { faces: [f] });
        const kind = mat === "brick" || mat === "stone" || mat === "stucco" ? { round: 0.13 } : { post: mat === "log" ? 0.24 : 0.2, brackets: mat === "log" ? postCol : null };
        const at = function (t0, t1) { return Object.assign({ deckCol: deckCol, postCol: postCol, beamCol: trim, beamB: beamB, beamH: 0.36, ceilCol: 0xd9d4c6, noSteps: true, roof: null }, kind, { bay: (t1 - t0) > 8 ? 2.9 : 2.1 }); };
        if (form === "front") {
          // a porch the width of the front, a lean-to roof over it, the star in the gable above
          const a0 = -S / 2 + 0.15, a1 = S / 2 - 0.15, y0 = beamB + 0.36, y1 = Math.min(eb + 0.05, y0 + (dep + 0.25) * 0.3 + 0.1), q0 = H.pt(df, 0, dep + 0.25), q1 = H.pt(df, 0, 0), tn = df.horiz ? [1, 0] : [0, 1];
          H.porch(df, a0, a1, dep, at(a0, a1));
          if (ctx.beam) {
            ctx.beam(q0.x, y0 + 0.05, q0.z, q1.x, y1 + 0.05, q1.z, 0.08, a1 - a0 + 0.3, tn[0], tn[1], roof);
            const n = Math.round((a1 - a0) / 0.5); for (let i = 0; i <= n; i++) { const t = a0 - 0.1 + (a1 - a0 + 0.2) * i / n, e0 = H.pt(df, t, dep + 0.25), e1 = H.pt(df, t, 0); if (laps !== "shingle") ctx.beam(e0.x, y0 + 0.11, e0.z, e1.x, y1 + 0.11, e1.z, 0.045, laps === "tile" ? 0.13 : 0.035, tn[0], tn[1], shade(roof, 1.16)); }
          }
          H.fb(df, a0 - 0.15, a1 + 0.15, y0 - 0.08, y0 + 0.1, dep + 0.25, dep + 0.29, trim);
          name(beamB + 0.2, 0.64, 3.35, dep + 0.33);
          sealAt(eb + 1.35, 0.55, RO.gp - 0.04);
        } else {
          // a gabled portico, the name on its beam, the star in its gable
          const pb = beamB + 0.42;
          H.porch(df, -wide / 2, wide / 2, dep, at(-wide / 2, wide / 2));
          const back = -Math.max(0.6, ((pb + (wide / 2 + 0.22) * 0.52) - eb) / pitch - eave + 0.5);
          roofOver(H, F, df, "out", -wide / 2, wide / 2, back, dep - 0.02, pb, Object.assign({}, RO, { pitch: 0.52, eave: 0.22, rake: 0.2 }));
          name(beamB + 0.2, 0.64, 3.35, dep + 0.24);
          sealAt(pb + 0.92, 0.42, dep - 0.03);
        }
      } else if (form === "flat") {
        const pt = rTop + H.PP, cw = Math.min(6.2, S - 3.2);
        H.ab(-H.W / 2 + 0.3, H.W / 2 - 0.3, pt - 0.35, pt - 0.25, -H.D / 2 + 0.3, H.D / 2 - 0.3, 0x5c6063);
        H.belt(pt - 0.5, pt - 0.32, [], SK + 0.06, stone); H.belt(pt - 0.02, pt + 0.12, [], SK + 0.12, stone);
        // the middle of the front stands up over the door, and carries the star
        H.fb(df, -cw / 2, cw / 2, 2.8, pt + 0.95, SK - 0.02, SK + 0.14, body); H.fb(df, -cw / 2, cw / 2, pt + 0.1, pt + 0.95, -0.3, SK, body);
        for (const sg of [-1, 1]) if (!holes.some(function (h) { return h.s === df.s && h.t0 < (sg > 0 ? cw / 2 : -cw / 2 + 0.55) + 0.1 && h.t1 > (sg > 0 ? cw / 2 - 0.55 : -cw / 2) - 0.1; })) H.fb(df, sg > 0 ? cw / 2 - 0.55 : -cw / 2, sg > 0 ? cw / 2 : -cw / 2 + 0.55, plinth, 2.8, SK - 0.02, SK + 0.14, body);
        H.fb(df, -cw / 2 - 0.1, cw / 2 + 0.1, pt + 0.95, pt + 1.1, -0.36, SK + 0.24, stone); H.fb(df, -0.9, 0.9, pt + 1.1, pt + 1.35, -0.3, SK + 0.14, body); H.fb(df, -1.0, 1.0, pt + 1.35, pt + 1.46, -0.36, SK + 0.22, stone);
        for (const f of H.faces) if (f.s !== df.s) for (const t of [-f.span * 0.3, f.span * 0.3]) H.fb(f, t - 0.12, t + 0.12, pt - 0.7, pt - 0.55, SK - 0.02, SK + 0.14, ZINC);   // the scuppers
        name(pt - 0.12, 0.64, 3.35, SK + 0.22); sealAt(pt + 0.72, 0.42, SK + 0.12);
        // the canopy: a steel tray on two posts
        const c0 = -2.0, c1 = 2.0, cy = beamB + 0.06;
        H.fb(df, c0, c1, cy, cy + 0.1, 0, dep, 0xd4d0c4); H.fb(df, c0 - 0.04, c1 + 0.04, cy - 0.03, cy + 0.22, dep, dep + 0.06, IRON); for (const t of [c0 - 0.04, c1]) H.fb(df, t, t + 0.04, cy - 0.03, cy + 0.22, 0, dep, IRON);
        for (const t of [c0 + 0.12, c1 - 0.12]) { H.columnF(df, t, dep - 0.12, H.DECK, 0.06, cy - H.DECK, IRON, 10); H.fb(df, t - 0.11, t + 0.11, 0.1, 0.13, dep - 0.23, dep - 0.01, IRON); H.solidF(df, t - 0.07, t + 0.07, 0.1, cy, dep - 0.19, dep - 0.05); }
        for (const t of [-0.9, 0.9]) H.lamp(df, t, cy - 0.02, dep * 0.55, 0.07, 0xffe2a6);
        H.fb(df, -2.3, 2.3, -0.3, H.DECK, 0, dep, deckCol); H.platF(df, -2.3, 2.3, 0, dep, H.DECK);
      } else {
        // the portal: round posts, corbels, a beam, the vigas over them
        const t0 = -wide / 2, t1 = wide / 2, wood = trim, bb = beamB;
        H.fb(df, t0, t1, -0.3, H.DECK, 0, dep, 0xa0785a); H.platF(df, t0, t1, 0, dep, H.DECK);
        const n = Math.max(3, Math.round(wide / 2.0));
        for (let i = 0; i <= n; i++) { const t = t0 + 0.2 + (wide - 0.4) * i / n; if (Math.abs(t) < H.doorW / 2 + 0.35) continue; H.columnF(df, t, dep - 0.22, H.DECK, 0.13, bb - H.DECK - 0.18, wood, 10); H.fb(df, t - 0.42, t + 0.42, bb - 0.18, bb, dep - 0.32, dep - 0.12, wood); H.solidF(df, t - 0.13, t + 0.13, H.DECK, bb, dep - 0.35, dep - 0.09); }
        H.fb(df, t0 - 0.1, t1 + 0.1, bb, bb + 0.42, dep - 0.34, dep - 0.06, wood);
        for (let t = t0 + 0.05; t <= t1; t += 0.62) H.fb(df, t - 0.08, t + 0.08, bb + 0.42, bb + 0.58, 0, dep + 0.22, shade(wood, 1.15));
        H.fb(df, t0 - 0.12, t1 + 0.12, bb + 0.58, bb + 0.74, -0.02, dep + 0.06, shade(body, 0.95));
        name(bb + 0.21, 0.64, 3.35, dep + 0.04);
        // the parapet, higher over the door, softened at its ends, and the star in it
        H.ab(-H.W / 2 + 0.3, H.W / 2 - 0.3, rTop + H.PP - 0.3, rTop + H.PP - 0.2, -H.D / 2 + 0.3, H.D / 2 - 0.3, shade(body, 0.8));
        for (const f of H.faces) for (const sg of [-1, 1]) { const e = f.span / 2 + (f.horiz ? SK : 0); H.fb(f, sg < 0 ? -e : e - 1.5, sg < 0 ? -e + 1.5 : e, wallTop, wallTop + 0.24, 0, SK, body); H.fb(f, sg < 0 ? -e + 0.06 : e - 1.1, sg < 0 ? -e + 1.1 : e - 0.06, wallTop + 0.24, wallTop + 0.34, 0, SK - 0.06, shade(body, 1.05)); }
        H.fb(df, -1.7, 1.7, wallTop, wallTop + 0.55, -0.3, SK, body); H.fb(df, -1.2, 1.2, wallTop + 0.55, wallTop + 0.85, -0.3, SK - 0.03, body); H.fb(df, -1.15, 1.15, wallTop + 0.85, wallTop + 0.93, -0.28, SK - 0.06, shade(body, 1.05));
        sealAt(wallTop + 0.32, 0.42, SK - 0.02);
        for (const f of H.faces) if (f.s !== df.s) { for (let t = -f.span / 2 + 0.7; t < f.span / 2 - 0.4; t += 1.15) H.fb(f, t - 0.09, t + 0.09, rTop + 0.18, rTop + 0.36, SK - 0.03, SK + 0.3, wood); }
      }

      /* ---- THE ENTRANCE: its casing and its two lamps ---- */
      if (!H.noDoor) {
        H.doorcase(mat === "adobe" || mat === "log" ? "none" : "casing", { col: mat === "brick" || mat === "stone" ? stone : trim, skin: SK, w: 0.16 });
        for (const sg of [-1, 1]) {
          const t = sg * (H.doorW / 2 + 0.46);
          H.fb(df, t - 0.07, t + 0.07, 1.92, 2.2, SK - 0.02, SK + 0.03, IRON); H.fb(df, t - 0.02, t + 0.02, 2.12, 2.16, SK + 0.03, SK + 0.16, IRON); H.fb(df, t - 0.09, t + 0.09, 2.13, 2.17, SK + 0.08, SK + 0.26, IRON);
          H.lamp(df, t, 2.04, SK + 0.17, 0.085, lampCol); H.fb(df, t - 0.06, t + 0.06, 1.92, 1.95, SK + 0.11, SK + 0.23, IRON);
        }
      }

      /* ---- WHAT STANDS ROUND IT ---- */
      const R = Math.max(1.9, Math.min(2.3, ctx.room ? ctx.room(df.s) : 2.3)) - 0.03;
      const fw = holes.filter(function (h) { return h.s === df.s && !h.door; });
      const bare = function (t, w) { return !fw.some(function (h) { return h.t1 > t - w / 2 - 0.12 && h.t0 < t + w / 2 + 0.12; }); };
      // the notices, in a glazed case on the wall by the door: on whichever side it finds wall
      { let at = null; for (let t = 1.42; t < S / 2 - 0.4 && at == null; t += 0.12) for (const sg of [1, -1]) if (at == null && bare(sg * t, 0.5) && Math.abs(t - H.doorW / 2 - 0.46) > 0.4) at = sg * t;
        if (at != null) { const cw = 0.5; H.fb(df, at - cw / 2, at + cw / 2, 0.95, 1.72, SK - 0.01, SK + 0.05, IRON); H.fb(df, at - cw / 2 + 0.03, at + cw / 2 - 0.03, 0.98, 1.69, SK + 0.04, SK + 0.066, 0xb08a5c);
          for (let i = 0; i < 4; i++) H.fb(df, at - 0.19 + (i % 2) * 0.2, at - 0.03 + (i % 2) * 0.2, 1.03 + (i > 1 ? 0.34 : 0), 1.29 + (i > 1 ? 0.32 : 0), SK + 0.055, SK + 0.084, [0xf4f2ea, 0xf7e6a0, 0xefe6cf, 0xdfe8f2][i]); } }
      // a bench under the front window
      { const w = fw.filter(function (h) { return h.y0 < 1.2 && Math.abs(h.t) < (form === "front" ? S / 2 : wide / 2 + 0.4); })[0], t = w ? HP.clamp(w.t, -S / 2 + 1.1, S / 2 - 1.1) : null;
        if (t != null && dep > 1.5) { const y = Math.abs(t) + 0.8 < (form === "front" ? S / 2 : wide / 2) ? H.DECK : 0.0;
          for (const e of [-0.62, 0.62]) { H.fb(df, t + e - 0.03, t + e + 0.03, y, y + 0.42, SK + 0.12, SK + 0.52, IRON); H.fb(df, t + e - 0.03, t + e + 0.03, y + 0.42, y + 0.82, SK + 0.1, SK + 0.16, IRON); }
          for (let i = 0; i < 4; i++) H.fb(df, t - 0.75, t + 0.75, y + 0.42, y + 0.455, SK + 0.15 + i * 0.1, SK + 0.235 + i * 0.1, 0x7a5636); for (let i = 0; i < 2; i++) H.fb(df, t - 0.75, t + 0.75, y + 0.56 + i * 0.13, y + 0.66 + i * 0.13, SK + 0.16, SK + 0.19, 0x7a5636);
          H.solidF(df, t - 0.75, t + 0.75, y, y + 0.46, SK + 0.12, SK + 0.55); } }
      // the flag, at the corner of the front away from the sheriff's window; bollards at the walk
      const fs = -m * (df.horiz ? (df.out > 0 ? 1 : -1) : (df.out > 0 ? -1 : 1));
      if (ctx.flag) { const p = H.pt(df, fs * (S / 2 - 0.9), 1.5); H.fb(df, fs * (S / 2 - 0.9) - 0.3, fs * (S / 2 - 0.9) + 0.3, -0.3, 0.12, 1.2, 1.8, stone); ctx.flag(p.x, 0.1, p.z, 7.2); H.solidF(df, fs * (S / 2 - 0.9) - 0.08, fs * (S / 2 - 0.9) + 0.08, 0, 2.4, 1.42, 1.58); }
      const bollard = function (f, t, o) { H.columnF(f, t, o, 0, 0.075, 0.9, 0xd9b23a, 10); H.fb(f, t - 0.079, t + 0.079, 0.62, 0.74, o - 0.079, o + 0.079, 0x2a2d31); H.solidF(f, t - 0.08, t + 0.08, 0, 0.92, o - 0.08, o + 0.08); };
      for (const t of [-2.4, -1.4, 1.4, 2.4]) bollard(df, t, R - 0.1);

      // ---- the back: a tray over the steel door, a lamp, bollards, the plant and the bins
      if (rear) {
        const t = rear.t, y = 2.5;
        H.fb(bf, t - 1.25, t + 1.25, y, y + 0.08, 0, 1.25, ZINC); H.fb(bf, t - 1.28, t + 1.28, y - 0.05, y + 0.14, 1.25, 1.3, IRON); for (const e of [-1.2, 1.2]) { H.fb(bf, t + e - 0.03, t + e + 0.03, y - 0.45, y, SK, SK + 0.05, IRON); if (ctx.beam) { const a = H.pt(bf, t + e, SK + 0.02), b = H.pt(bf, t + e, 1.1), nx = bf.horiz ? 1 : 0; ctx.beam(a.x, y - 0.42, a.z, b.x, y, b.z, 0.04, 0.04, nx, 1 - nx, IRON); } }
        H.fb(bf, t - 1.4, t + 1.4, -0.3, 0.06, 0, R - 0.25, 0x9a988f); H.platF(bf, t - 1.4, t + 1.4, 0, R - 0.25, 0.06);
        for (const e of [-1.35, 1.35]) bollard(bf, t + e, R - 0.35);
        const e0 = bf.span / 2, clear = function (a, w) { return Math.abs(a - t) > w / 2 + 1.5 && !holes.some(function (h) { return h.s === bf.s && !h.door && h.y0 < 1.5 && h.t1 > a - w / 2 && h.t0 < a + w / 2; }); };
        const spots = []; for (let a = -e0 + 1.0; a <= e0 - 1.0; a += 0.35) if (clear(a, 1.1)) spots.push(a);
        const put = function (w) { for (let i = 0; i < spots.length; i++) if (spots[i] != null) { const a = spots[i]; for (let k = 0; k < spots.length; k++) if (spots[k] != null && Math.abs(spots[k] - a) < w + 0.2) spots[k] = null; return a; } return null; };
        const c = put(1.0); if (c != null) { H.fb(bf, c - 0.5, c + 0.5, 0, 0.08, SK + 0.12, SK + 1.0, 0x9a988f); H.fb(bf, c - 0.42, c + 0.42, 0.08, 0.92, SK + 0.18, SK + 0.92, 0xc9cbc6); for (let i = 0; i < 6; i++) H.fb(bf, c - 0.38, c + 0.38, 0.18 + i * 0.11, 0.22 + i * 0.11, SK + 0.92, SK + 0.93, 0x7f8488); H.fb(bf, c - 0.3, c + 0.3, 0.92, 0.95, SK + 0.26, SK + 0.84, 0x4a4f52); H.solidF(bf, c - 0.45, c + 0.45, 0, 0.95, SK + 0.12, SK + 0.95); }
        const g = put(1.3); if (g != null) for (const e of [-0.33, 0.33]) { H.fb(bf, g + e - 0.27, g + e + 0.27, 0.12, 0.95, SK + 0.15, SK + 0.75, e < 0 ? 0x2f4a3a : 0x35404a); H.fb(bf, g + e - 0.3, g + e + 0.3, 0.95, 1.02, SK + 0.11, SK + 0.8, e < 0 ? 0x263d30 : 0x2b343d); H.fb(bf, g + e - 0.25, g + e + 0.25, 0, 0.16, SK + 0.12, SK + 0.26, 0x1c1d20); H.solidF(bf, g + e - 0.3, g + e + 0.3, 0, 1.02, SK + 0.1, SK + 0.8); }
        // the meter and its conduit
        const mt = put(0.6); if (mt != null) { H.fb(bf, mt - 0.16, mt + 0.16, 1.2, 1.7, SK, SK + 0.14, 0x8a9094); H.fb(bf, mt - 0.03, mt + 0.03, 1.7, wallTop - 0.1, SK, SK + 0.05, 0x8a9094); H.fb(bf, mt - 0.09, mt + 0.09, 1.42, 1.6, SK + 0.14, SK + 0.18, 0xcfdde0); }
      }
      /* THE MAST: three legs laced together, on the ground at the side of the
         house toward the back, stayed to the eave, two aerials and the red lamp. */
      if (ctx.beam && !ctx.grid) {
        const sf = H.face(df.horiz ? (m > 0 === df.out < 0 ? 2 : 3) : (m > 0 === df.out > 0 ? 0 : 1)), back = (sf.horiz ? bf.out : bf.out) * (sf.span / 2 - 1.35), top = 12.5, o = 0.95;
        const L = [[-0.17, -0.1], [0.17, -0.1], [0, 0.2]], q = function (i, y, k) { const p = H.pt(sf, back + L[i][0] * k, o + L[i][1] * k); return [p.x, y, p.z]; };
        const bar = function (a, b, w, c) { const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz); ctx.beam(a[0], a[1], a[2], b[0], b[1], b[2], w, w, n > 0.01 ? -dz / n : 1, n > 0.01 ? dx / n : 0, c); };
        H.fb(sf, back - 0.4, back + 0.4, -0.3, 0.12, o - 0.35, o + 0.45, 0x9a988f);
        for (let i = 0; i < 3; i++) bar(q(i, 0.1, 1), q(i, top, 0.55), 0.04, ZINC);
        const N = 13; for (let k = 0; k < N; k++) for (let i = 0; i < 3; i++) { const y0 = 0.3 + (top - 0.4) * k / N, y1 = 0.3 + (top - 0.4) * (k + 1) / N, s0 = 1 - 0.45 * (y0 / top), s1 = 1 - 0.45 * (y1 / top); bar(q(i, y0, s0), q((i + 1) % 3, y1, s1), 0.018, ZINC); }
        const c = H.pt(sf, back, o); bar([c.x, top - 0.1, c.z], [c.x, top + 2.2, c.z], 0.035, 0xd9d5c8);
        for (const e of [-1, 1]) { const a = H.pt(sf, back + e * 0.65, o); bar([a.x, top - 2.0, a.z], [a.x, top - 0.3, a.z], 0.028, 0xd9d5c8); bar([c.x, top - 1.9, c.z], [a.x, top - 1.9, a.z], 0.025, ZINC); }
        H.fb(sf, back - 0.05, back + 0.05, 2.9, 2.96, SK, o - 0.05, ZINC); H.lamp(sf, back, top - 0.02, o + 0.0, 0.09, 0xff3a2a);
        H.fb(sf, back - 0.26, back + 0.26, 0.12, 1.0, SK + 0.02, SK + 0.42, 0x7d858a); H.solidF(sf, back - 0.35, back + 0.35, 0, 3, o - 0.25, o + 0.3); H.solidF(sf, back - 0.26, back + 0.26, 0, 1.0, SK, SK + 0.44);
      }
    },
  });
})();
