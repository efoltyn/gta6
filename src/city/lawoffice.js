/* ============================================================
   city/lawoffice.js — A SMALL TOWN'S LAW OFFICE, inside.

     street
     ┌──────────┬───────[door]───────┬─────────────┐ v = wt
     │ interview│  lobby: benches,   │  sheriff's  │
     │          │  notices, counter  │  office     │
     ├──[ ]─────┴════════════════[g]─┴──[ ]────────┤ vF   (g: the swing gate)
     │ bullpen: deputies' desks, dispatch, lockers │
     ├────────────────┬─[ ]─┬─────────┬──   ───────┤ vR
     │ walkway      [ ]     [cage]    │ break room │
     ├═bars═╤══╤══════┤ rear│evidence │  kitchen   │ vB
     │ cell │cell│cell│ way │+ guns   │      │ WC  │
     └──────┴──┴──────┴─[door]────────┴──────┴─────┘ Bi
                    the yard: bays, sally apron

   ONE PLAN, READ BY THREE. plan(w, d, wt) is a pure function of the shell:
   the facade (city/facades/lawoffice.js) puts its windows and leaves its rear
   door where the plan has them, the fit-out below draws the rooms, and the
   town (city/towngen.js), the station's life (city/stationlife.js) and the
   shop systems read the counter, the way to the cells and the seats off it.

   Plan coordinates: `a` across the front, 0 at the street door; `v` in from
   the front wall's outer face. A mirrored office (hand -1) is the same plan
   with `a` running the other way.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const min = Math.min, max = Math.max, abs = Math.abs, PI = Math.PI;
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  const T = 0.14;                                  // a partition

  const hand = function (ox, oz) {
    return CBZ.hash01 && isFinite(ox) && isFinite(oz) && CBZ.hash01(Math.round(ox), Math.round(oz), 0x5E1F) < 0.5 ? -1 : 1;
  };

  /* fr: the shell across the front, dp: its depth, wt: its wall. null where
     the rooms do not fit (then the town keeps its plain counter). */
  function plan(fr, dp, wt) {
    wt = wt != null ? wt : 0.4;
    const Ti = fr / 2 - wt, Bi = dp - wt, W = 2 * Ti, D = Bi - wt;
    if (W < 11.2 || D < 9.8 || W > 24 || D > 20) return null;
    const P = { fr: fr, dp: dp, wt: wt, Ti: Ti, Bi: Bi, T: T };
    const DR = clamp(D * 0.34, 3.8, 4.6), DF = clamp(D * 0.30, 3.2, 4.3);
    P.vF = wt + DF; P.vR = Bi - DR;
    // the front rooms
    P.aO = Ti - clamp(W * 0.29, 3.4, 4.8);         // the sheriff's own office, on the +a side
    P.aI = -Ti + clamp(W * 0.2, 2.5, 3.3);         // the interview room, on the other
    // the rear: cells, the way out, the guns and the evidence, the break room
    const n = W >= 13.4 ? 3 : 2, WAY = clamp(W - 6.2 - T - n * 1.95, 1.7, 2.1), cw = clamp((W - WAY - 6.2 - T) / n, 1.95, 2.35);
    P.cells = [];
    P.vB = P.vR + T / 2 + 1.36;                    // the bars
    P.aC = -Ti + n * cw;                           // the cells' end wall
    P.aK = P.aC + WAY + T;                         // the evidence room's wall
    P.way = (P.aC + P.aK) / 2;                     // the rear door stands on the way's middle
    P.aE = P.aK + clamp((Ti - P.aK) * 0.42, 2.3, 3.2);
    for (let i = 0; i < n; i++) {
      const a0 = -Ti + i * cw, a1 = a0 + cw;
      // (the bunk along one side wall, the door toward the other)
      P.cells.push({ a0: a0 + (i ? T / 2 : 0), a1: a1 - T / 2, a: (a0 + a1) / 2, door: a1 - T / 2 - 0.62 });
    }
    P.wc = { a0: Ti - 1.55, v0: Bi - 1.75 };       // the staff WC, in the break room's back corner
    // the counter: from the interview room to the gate, the gate by the office
    P.gate = { a: P.aO - T / 2 - 0.55, w: 1.0 };
    const c0 = P.aI + T / 2, c1 = P.gate.a - P.gate.w / 2;
    P.counter = { a0: c0, a1: c1, a: (c0 + c1) / 2, v: P.vF - 0.1, len: c1 - c0, deep: 0.8 };
    P.officeDoor = P.aO + 0.95; P.interviewDoor = P.aI - 0.95; P.cellDoor = P.vR + T / 2 + 0.68; P.cageDoor = P.vR + T / 2 + 0.95;
    // the way out of the bullpen (the desks and the break room keep off it)
    P.restA = (P.aE + Ti) / 2;
    /* THE WINDOWS, by wall: front, back, hi (+a), lo (-a); c along it (a, or
       v on the sides), sill and head over the slab. */
    P.wins = [];
    const win = function (wall, c, w, sill, head, style) { if (w > 0.5) P.wins.push({ wall: wall, c: c, w: w, sill: sill, head: head, style: style || "sash" }); };
    const L0 = P.aI + 0.3, L1 = -1.75;
    if (L1 - L0 > 0.8) win("front", (L0 + L1) / 2, min(1.8, L1 - L0), 0.95, 2.5);
    const R0 = 1.75, R1 = P.aO - 0.3;
    if (R1 - R0 > 0.8) win("front", (R0 + R1) / 2, min(1.8, R1 - R0), 0.95, 2.5);
    win("front", (P.aO + Ti) / 2, 1.7, 0.95, 2.5);
    win("front", (P.aI - Ti) / 2, 1.0, 1.65, 2.5);
    win("lo", (wt + P.vF) / 2, 0.9, 1.65, 2.5);
    win("lo", (P.vF + P.vR) / 2, min(2.2, P.vR - P.vF - 1.0), 0.95, 2.5);
    win("hi", (wt + P.vF) / 2, 1.5, 0.95, 2.5);
    win("hi", (P.vF + P.vR) / 2, min(2.0, P.vR - P.vF - 1.0), 0.95, 2.5);
    win("hi", (P.vR + P.wc.v0) / 2, 1.2, 1.1, 2.4);
    for (const c of P.cells) win("back", c.a + 0.1, 0.95, 1.95, 2.62, "security");
    win("back", (P.aE + P.wc.a0) / 2, min(1.4, P.wc.a0 - P.aE - 0.5), 1.2, 2.4);
    win("back", (P.wc.a0 + Ti) / 2 - 0.05, 0.62, 1.95, 2.62);
    // the way somebody is brought in: off the street, to the counter, through
    // the gate, past the desks, into the rear way, along the bars, to his door
    const last = P.cells[P.cells.length - 1], walk = P.vR + T / 2 + 0.68;
    P.bring = {
      out: [0, -1.6], stop: 2,
      way: [[0, wt + 0.9], [P.gate.a - 0.9, P.counter.v - 1.05], [P.gate.a, P.counter.v - 1.0], [P.gate.a, P.vF + 0.9],
        [P.way, P.vR - 0.85], [P.way, walk], [last.door, walk]],
      cell: last, seat: [last.a0 + 0.4, P.vB + (Bi - P.vB) * 0.55],
    };
    return P;
  }

  /* the windows and the rear door on a building's own faces: s 0 -z, 1 +z,
     2 -x, 3 +x, t along the face in building-local metres */
  function onFaces(P, w, d, doorSide, m) {
    const horiz = doorSide < 2, out = doorSide % 2 ? 1 : -1;
    const inx = horiz ? 0 : -out, inz = horiz ? -out : 0, tx = -inz, tz = inx, half = P.dp / 2;
    const pt = function (a, v) { return [inx * (v - half) + tx * m * a, inz * (v - half) + tz * m * a]; };
    const place = function (wall, c) {
      const q = wall === "front" ? pt(c, 0) : wall === "back" ? pt(c, P.dp) : pt((wall === "hi" ? 1 : -1) * P.fr / 2, c);
      const s = wall === "front" ? doorSide : wall === "back" ? doorSide ^ 1
        : horiz ? (q[0] < 0 ? 2 : 3) : (q[1] < 0 ? 0 : 1);
      return { s: s, t: s < 2 ? q[0] : q[1] };
    };
    return {
      wins: P.wins.map(function (q) { return Object.assign(place(q.wall, q.c), { w: q.w, sill: q.sill, head: q.head, style: q.style }); }),
      back: place("back", P.way), at: place, pt: pt,
    };
  }

  /* ------------------------------------------------------------------ on a
     building that stands: its plan, and the record the shop systems read */
  const PLANS = new Map();
  function planOf(b) {
    const dr = b && b.localDoor;
    if (!dr || dr.nx == null || !(b.w > 0) || !(b.d > 0)) return null;
    const key = Math.round((b.ox || 0) * 4) + "|" + Math.round((b.oz || 0) * 4);
    let P = PLANS.get(key);
    if (P !== undefined && (!P || (P.w === b.w && P.d === b.d))) return P;
    const along = abs(dr.nx) > 0.5;
    P = plan(along ? b.d : b.w, along ? b.w : b.d, b.wt);
    if (P) { P.w = b.w; P.d = b.d; P.m = hand(b.ox, b.oz); }
    PLANS.set(key, P);
    return P;
  }
  function record(b, P) {
    const dr = b.localDoor, inx = dr.nx, inz = dr.nz, tx = -inz, tz = inx, m = P.m, half = P.dp / 2, along = abs(inx) > 0.5;
    const lx = function (a, v) { return inx * (v - half) + tx * m * a; }, lz = function (a, v) { return inz * (v - half) + tz * m * a; };
    const c = P.counter;
    const S = {
      kind: "security", law: P, inx: inx, inz: inz, lx: lx, lz: lz,
      w: function (a, v) { return { x: (b.ox || 0) + lx(a, v), z: (b.oz || 0) + lz(a, v) }; },
      // which way a man looks who looks along the plan's (da, dv)
      yaw: function (da, dv) { return Math.atan2(inx * dv + tx * m * da, inz * dv + tz * m * da); },
      counterBox: { ccx: lx(c.a, c.v), ccz: lz(c.a, c.v), cw: along ? c.deep : c.len, cd: along ? c.len : c.deep },
      // the public's room, the deputy's place behind the counter
      lobby: [P.aI + T / 2, P.wt, P.aO - T / 2, P.vF - 0.5], clerk: [c.a, P.vF + 0.85], desk: [c.a, c.v],
    };
    return S;
  }
  /* A TOWN'S SHELL IS A LAW OFFICE NOW (city/towngen.js, once it stands). */
  function install(b, bb, lot, name) {
    const P = planOf(b);
    if (!P || !CBZ.civicRooms || !CBZ.fitoutDeclare) return false;
    const S = record(b, P), k = S.clerk, q = S.w(k[0], k[1]);
    b.shopPlan = bb.shopPlan = S; b.townShop = bb.townShop = true; b.lawOffice = bb.lawOffice = true;
    bb.vendorSpot = { x: q.x, z: q.z, face: S.yaw(0, -1) };
    const wt = P.wt;
    CBZ.fitoutDeclare(b, 0, "lawoffice", { x0: -b.w / 2 + wt, x1: b.w / 2 - wt, z0: -b.d / 2 + wt, z1: b.d / 2 - wt },
      { kind: "security", name: name, town: true, police: /POLICE/i.test(name || ""),
        counter: { x: S.counterBox.ccx, z: S.counterBox.ccz, w: S.counterBox.cw, d: S.counterBox.cd }, door: b.localDoor });
    const K = CBZ.civicRooms.kit, F = K.frame(b, P.m);
    K.standFlags(b, F, [{ a: P.aO - 0.42, v: wt + 0.42, fly: [0, 1] }, { a: P.Ti - 0.42, v: wt + 0.42, fly: [0, 1] }]);
    return true;
  }

  /* ==========================================================================
     THE ROOMS
     ========================================================================== */
  const COL = { steel: 0xb4b9be, steelD: 0x8f959b, dark: 0x24272c, bar: 0x5a626e, frame: 0x3a424e, trim: 0xe9e4d8, paper: 0xf6f5ef,
    black: 0x1c1e22, brass: 0xc9a54a, chrome: 0xd2d6da, red: 0xb3342e, carton: 0xb58a5a };
  // what a county painted its office in: walls, the dado, the woodwork, the doors
  const PAINT = [
    { wall: 0xe8e2d2, dado: 0x8d9a86, wood: 0x8a6238, top: 0xb98e5c, seat: 0x3f5548, door: 0x7a5636 },
    { wall: 0xe6e6e0, dado: 0x7d8fa0, wood: 0x6b4a30, top: 0xc9b48c, seat: 0x34465c, door: 0x5c4430 },
    { wall: 0xece3cc, dado: 0xa88a62, wood: 0x5d4330, top: 0xa77b52, seat: 0x5c3a2a, door: 0x6b4a30 },
    { wall: 0xe4e8e2, dado: 0x9aa39c, wood: 0x9a7348, top: 0xd0c4a8, seat: 0x4a4f58, door: 0x8a6a44 },
  ];

  // ---- two sheets, painted once for all of them: the notices, and the county
  function canvas(w, h, fn) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h);
    const t = new window.THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  function sheets() {
    if (!CBZ.fitoutDecalTex || !window.THREE || typeof document === "undefined" || CBZ.fitoutDecalTex("law-notices")) return;
    const R = function (i, s) { return CBZ.hash01 ? CBZ.hash01(i * 3.7, s * 1.9, 0x1A3) : (i * 0.37 + s * 0.61) % 1; };
    CBZ.fitoutDecalTex("law-notices", canvas(512, 320, function (x, W, H) {
      x.fillStyle = "#b08a5c"; x.fillRect(0, 0, W, H);
      for (let i = 0; i < 700; i++) { x.fillStyle = R(i, 1) < 0.5 ? "rgba(90,60,30,.25)" : "rgba(230,200,150,.25)"; x.fillRect(R(i, 2) * W, R(i, 3) * H, 2, 2); }
      const sheet = function (px, py, w, h, tint) { x.fillStyle = "rgba(0,0,0,.25)"; x.fillRect(px + 3, py + 4, w, h); x.fillStyle = tint; x.fillRect(px, py, w, h); x.fillStyle = "#a02c26"; x.beginPath(); x.arc(px + w / 2, py + 6, 4, 0, 7); x.fill(); };
      const lines = function (px, py, w, n, gap) { x.fillStyle = "#6a6a66"; for (let i = 0; i < n; i++) x.fillRect(px, py + i * gap, w * (0.7 + 0.3 * R(i + px, 4)), 2); };
      x.textAlign = "center";
      for (let i = 0; i < 3; i++) {
        const px = 18 + i * 106; sheet(px, 20, 94, 132, i === 1 ? "#efe6cf" : "#f4f2ea");
        x.fillStyle = "#1d1b19"; x.font = "bold 17px Arial"; x.fillText("WANTED", px + 47, 46);
        x.fillStyle = "#9a948a"; x.fillRect(px + 23, 54, 48, 56);
        x.fillStyle = ["#6a5a4c", "#8a7462", "#574a40"][i]; x.beginPath(); x.ellipse(px + 47, 78, 13, 17, 0, 0, 7); x.fill();
        x.fillStyle = ["#2a221c", "#6a4a2c", "#1c1a18"][i]; x.beginPath(); x.ellipse(px + 47, 66, 14, 9, 0, PI, 2 * PI); x.fill(); x.fillStyle = "#3a4048"; x.fillRect(px + 27, 98, 40, 12);
        lines(px + 12, 118, 70, 4, 7);
      }
      sheet(344, 22, 150, 104, "#f7f4e8"); x.fillStyle = "#1f3f7a"; x.fillRect(344, 32, 150, 24); x.fillStyle = "#fff"; x.font = "bold 15px Arial"; x.fillText("BURN BAN", 419, 50); lines(356, 68, 126, 6, 9);
      sheet(20, 172, 120, 128, "#eef2e6"); x.fillStyle = "#2a5a34"; x.font = "bold 14px Arial"; x.fillText("BOAT SAFETY", 80, 200); lines(32, 214, 96, 8, 9);
      sheet(158, 176, 150, 96, "#fbe9a6"); x.fillStyle = "#1d1b19"; x.font = "bold 20px Arial"; x.fillText("LOST DOG", 233, 206); x.fillStyle = "#7a5636"; x.beginPath(); x.ellipse(233, 234, 26, 15, 0, 0, 7); x.fill(); x.beginPath(); x.arc(259, 222, 10, 0, 7); x.fill(); lines(176, 256, 110, 2, 8);
      sheet(326, 146, 82, 150, "#f4f2ea"); x.fillStyle = "#a02c26"; x.font = "bold 13px Arial"; x.fillText("AUCTION", 367, 174); lines(336, 186, 62, 11, 9);
      sheet(422, 150, 74, 96, "#dfe8f2"); lines(430, 172, 58, 8, 8); sheet(424, 256, 70, 46, "#f7f4e8"); lines(432, 272, 54, 3, 8);
    }));
    CBZ.fitoutDecalTex("law-county", canvas(512, 384, function (x, W, H) {
      x.fillStyle = "#e9e2c8"; x.fillRect(0, 0, W, H); x.fillStyle = "#a9c6d4";
      x.beginPath(); x.moveTo(0, H); x.lineTo(0, 250); x.bezierCurveTo(90, 210, 120, 330, 210, 300); x.bezierCurveTo(300, 270, 330, 350, 400, 384); x.fill();
      for (let i = 0; i < 26; i++) { x.fillStyle = "rgba(120,150,90," + (0.12 + 0.16 * R(i, 6)) + ")"; x.beginPath(); x.ellipse(R(i, 7) * W, R(i, 8) * 230, 22 + 40 * R(i, 9), 16 + 26 * R(i, 5), R(i, 4), 0, 7); x.fill(); }
      x.strokeStyle = "rgba(90,90,80,.35)"; x.lineWidth = 1; for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(i * W / 8, 0); x.lineTo(i * W / 8, H); x.stroke(); } for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(0, i * H / 6); x.lineTo(W, i * H / 6); x.stroke(); }
      x.strokeStyle = "#7fa6b8"; x.lineWidth = 4; x.beginPath(); x.moveTo(330, 0); x.bezierCurveTo(300, 90, 400, 150, 250, 210); x.bezierCurveTo(210, 230, 200, 260, 190, 300); x.stroke();
      const road = function (pts, c, w) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.stroke(); };
      road([0, 120, 140, 130, 260, 90, 512, 110], "#b3442e", 5); road([140, 130, 170, 250, 300, 260, 512, 300], "#b3442e", 4);
      road([60, 0, 90, 120], "#6a6a66", 2); road([260, 90, 280, 200, 300, 260], "#6a6a66", 2); road([400, 0, 420, 105, 380, 290], "#6a6a66", 2); road([140, 130, 40, 200], "#6a6a66", 2);
      for (const q of [[140, 130], [260, 90], [300, 260], [420, 107], [90, 118]]) { x.fillStyle = "#2a2622"; x.beginPath(); x.arc(q[0], q[1], 5, 0, 7); x.fill(); x.fillRect(q[0] + 9, q[1] - 12, 44, 4); }
      for (let i = 0; i < 9; i++) { x.fillStyle = ["#c0392b", "#e0b020", "#2f7a46"][i % 3]; x.beginPath(); x.arc(60 + R(i, 11) * 400, 40 + R(i, 12) * 250, 6, 0, 7); x.fill(); }
      x.fillStyle = "#2a2622"; x.fillRect(0, 0, W, 5); x.fillRect(0, H - 5, W, 5); x.fillRect(0, 0, 5, H); x.fillRect(W - 5, 0, 5, H);
      x.fillStyle = "#f7f4e8"; x.fillRect(330, 316, 166, 52); x.fillStyle = "#2a2622"; x.font = "bold 18px Georgia"; x.textAlign = "center"; x.fillText("COUNTY ROADS", 413, 339); x.fillRect(352, 350, 60, 4); x.fillStyle = "#b3442e"; x.fillRect(412, 350, 60, 4);
    }));
  }

  function build(B) {
    const K = CBZ.civicRooms.kit, Q = planOf(B.b), F = Q && K.frame(B.b, Q.m);
    if (!F) return;
    sheets();
    const P = K.Pl(B, F), info = B.info || {}, shade = K.shade;
    const Ti = Q.Ti, Bi = Q.Bi, w0 = Q.wt, vF = Q.vF, vR = Q.vR, vB = Q.vB, t = T / 2;
    const look = PAINT[Math.min(PAINT.length - 1, (B.h(3, 7, 0x61) * PAINT.length) | 0)];
    const H = P.H;

    // ---------------------------------------------------------------- walls
    // a partition in the office's two paints: the wall, and a dado standing a
    // centimetre proud of it to waist height, under a rail
    const DADO = 1.02;
    const part = function (dir, at, c0, c1, gaps, o) {
      const oo = Object.assign({ t: T, tint: look.wall, casing: COL.trim, skirt: 0x4a4640 }, o || {});
      const put = dir === "a" ? P.wallA : P.wallV;
      put(at, c0, c1, gaps, oo);
      if (oo.plain) return;
      put(at, c0, c1, gaps, { t: T + 0.02, h: DADO + (B.fy - B.y0), tint: oo.dado || look.dado, noCasing: true, noSkirt: true });
      const runs = []; let cur = min(c0, c1); const end = max(c0, c1);
      for (const g of (gaps || []).slice().sort(function (p, q) { return p.c - q.c; })) { runs.push([cur, g.c - g.w / 2 - 0.05]); cur = g.c + g.w / 2 + 0.05; }
      runs.push([cur, end]);
      for (const r of runs) if (r[1] - r[0] > 0.1) { if (dir === "a") P.box((r[0] + r[1]) / 2, at, DADO, r[1] - r[0], 0.05, T + 0.045, look.wood); else P.box(at, (r[0] + r[1]) / 2, DADO, T + 0.045, 0.05, r[1] - r[0], look.wood); }
    };
    // the shell's own walls, finished inside: plaster round every real opening,
    // its reveal lined, a stool under it. Never the brick of the street.
    const FO = CBZ.facadeOpenings, holesOn = { front: [], back: [], hi: [], lo: [] };
    for (const q of B.windows()) {
      const a = Q.m * (q.x * F.tx + q.z * F.tz), v = q.x * F.inx + q.z * F.inz + F.halfIn;
      const wl = v < 0.7 ? "front" : v > 2 * F.halfIn - 0.7 ? "back" : a > 0 ? "hi" : "lo", c = wl === "front" || wl === "back" ? a : v;
      holesOn[wl].push({ a0: c - q.hw, a1: c + q.hw, y0: q.y - q.hh, y1: q.y + q.hh });
    }
    const dH = 2.27 + (/lobby|office/.test(String(B.b.doorKind || "")) ? 0.5 : 0);
    holesOn.front.push({ a0: -0.82, a1: 0.82, y0: -1, y1: dH, door: true });
    if (B.b.backDoor) { const bd = B.b.backDoor, c = Q.m * (bd.x * F.tx + bd.z * F.tz); holesOn.back.push({ a0: c - 0.82, a1: c + 0.82, y0: -1, y1: 2.27, door: true }); }
    const faceBit = function (da, dv) { const x = P.X(da, dv) - P.X(0, 0), z = P.Z(da, dv) - P.Z(0, 0); return abs(x) > abs(z) ? (x > 0 ? 1 : 2) : (z > 0 ? 16 : 32); };
    const lining = function (wl, lo, hi, paint, o) {
      o = o || {};
      const flat = wl === "front" || wl === "back", at = wl === "front" ? w0 : wl === "back" ? Bi : wl === "hi" ? Ti : -Ti, n = wl === "front" || wl === "lo" ? 1 : -1;
      const fb = flat ? faceBit(0, n) : faceBit(n, 0);
      const wb = function (c, y, out, tw, h, deep, col, op) { return flat ? P.box(c, at + n * out, y - h / 2 - B.fy, tw, h, deep, col, op) : P.box(at + n * out, c, y - h / 2 - B.fy, deep, h, tw, col, op); };
      const hs = holesOn[wl].filter(function (q) { return q.a1 > lo && q.a0 < hi; });
      const skin = function (y0, y1, out, col, mat) { for (const r of FO.solidRects(lo, hi, y0, y1, hs)) wb((r[0] + r[1]) / 2, (r[2] + r[3]) / 2, out, r[1] - r[0], r[3] - r[2], 0.01, col, { mat: mat, faces: fb }); };
      skin(B.fy, B.ceil, 0.012, paint, o.mat || "plaster");
      const free = function (y) { let R = [[lo, hi]]; for (const q of hs) if (q.y0 < y && q.y1 > y) R = R.reduce(function (s, r) { if (q.a0 - 0.06 - r[0] > 0.05) s.push([r[0], min(r[1], q.a0 - 0.06)]); if (r[1] - q.a1 - 0.06 > 0.05) s.push([max(r[0], q.a1 + 0.06), r[1]]); return s; }, []); return R; };
      if (!o.bare) {
        skin(B.fy, B.fy + DADO, 0.022, look.dado, "plaster");
        for (const r of free(B.fy + DADO + 0.02)) wb((r[0] + r[1]) / 2, B.fy + DADO + 0.025, 0.02, r[1] - r[0], 0.05, 0.04, look.wood);
      }
      for (const r of free(B.fy + 0.05)) wb((r[0] + r[1]) / 2, B.fy + 0.05, 0.025, r[1] - r[0], 0.1, 0.03, 0x4a4640);
      for (const q of hs) {
        const c0 = max(lo, q.a0), c1 = min(hi, q.a1), cm = (c0 + c1) / 2;
        if (c1 - c0 < 0.2) continue;
        if (!q.door) {
          const h = q.y1 - q.y0, ym = (q.y0 + q.y1) / 2;
          wb(c0 + 0.006, ym, -0.13, 0.012, h, 0.26, COL.trim); wb(c1 - 0.006, ym, -0.13, 0.012, h, 0.26, COL.trim);
          wb(cm, q.y1 - 0.006, -0.13, c1 - c0, 0.012, 0.26, COL.trim); wb(cm, q.y0 + 0.014, -0.11, c1 - c0 + 0.08, 0.028, 0.32, COL.trim);
          if (o.blind && h > 0.9) {                                                      // a slatted blind, drawn up a third
            wb(cm, q.y1 + 0.03, 0.05, c1 - c0 + 0.1, 0.06, 0.06, 0xd9d5c8);
            for (let i = 0; i < 9; i++) wb(cm, q.y1 - 0.05 - i * 0.055, 0.045, c1 - c0 + 0.04, 0.006, 0.045, 0xe4e0d4);
            wb(cm, q.y1 - 0.56, 0.045, c1 - c0 + 0.04, 0.02, 0.05, 0xd9d5c8);
          }
        } else {                                                                         // the casing round a door to the outside
          for (const e of [q.a0 - 0.03, q.a1 + 0.03]) wb(e, (B.fy + q.y1) / 2, 0.03, 0.09, q.y1 - B.fy, 0.05, look.wood);
          wb((q.a0 + q.a1) / 2, q.y1 + 0.045, 0.03, q.a1 - q.a0 + 0.15, 0.09, 0.05, look.wood);
        }
      }
    };

    /* A ROOM DOOR on a partition: hung at (a, v) in a wall running along
       (da, dv), the hinge at the - end of it, swinging toward (oa, ov). */
    const hang = function (a, v, da, dv, oa, ov, w, h, o) {
      if (!B.unitDoor) return null;
      const wv = function (p, q) { const x = P.X(p, q) - P.X(0, 0), z = P.Z(p, q) - P.Z(0, 0); return [Math.round(x), Math.round(z)]; };
      const u = wv(da, dv), s = wv(oa, ov), hw = w / 2, along = abs(da) > 0.5;
      const col = P.solid(along ? a - hw : a - 0.05, along ? v - 0.05 : v - hw, along ? a + hw : a + 0.05, along ? v + 0.05 : v + hw, 0, h);
      if (!col) return null;
      col.door = true;
      const x = B.ox + P.X(a, v), z = B.oz + P.Z(a, v);
      return B.unitDoor(Object.assign({ id: (o.id || "law-door") + ":" + Math.round(x * 10) + ":" + Math.round(z * 10), label: o.label, x: x, z: z, b: B.b,
        floorY: P.fy, col: col, dirX: u[0], dirZ: u[1], runX: abs(u[0]) > 0.5, w: w, h: h, hex: o.hex != null ? o.hex : look.door, hinge: -1,
        side: (s[0] * -u[1] + s[1] * u[0]) >= 0 ? 1 : -1, free: true, kit: !o.leaf, leaf: o.leaf }, o.free ? { free: o.free } : {}));
    };
    const GAP = function (c, w) { return { c: c, w: w || 0.98, h: 2.1 }; };
    // a steel door with a wired glass light; a door glazed to the waist
    const steelLeaf = function (L, h) { return K.leafOf([[L, h, 0.045, L / 2, h / 2, 0, 0x6d747c], [0.2, 0.5, 0.05, L * 0.62, 1.55, 0, COL.dark], [0.16, 0.46, 0.054, L * 0.62, 1.55, 0, 0x7f97a4], [L - 0.06, 0.24, 0.05, L / 2, 0.16, 0, COL.steelD], [0.14, 0.03, 0.13, L - 0.09, 1.02, 0, COL.chrome], [0.06, 0.2, 0.06, L - 0.09, 1.06, 0, COL.dark]]); };
    const glazedLeaf = function (L, h) {
      const w = look.door;
      return K.leafOf([[0.11, h, 0.045, 0.055, h / 2, 0, w], [0.11, h, 0.045, L - 0.055, h / 2, 0, w], [L - 0.2, 0.12, 0.045, L / 2, h - 0.06, 0, w], [L - 0.2, 0.2, 0.045, L / 2, 0.1, 0, w], [L - 0.2, 0.12, 0.045, L / 2, 0.98, 0, w],
        [L - 0.2, 0.74, 0.02, L / 2, 0.56, 0, shade(w, 0.86)], [0.13, 0.025, 0.13, L - 0.08, 1.0, 0, COL.brass]], [[L - 0.21, h - 1.15, 0.01, L / 2, (h - 0.12 + 1.04) / 2, 0]]);
    };

    // ---------------------------------------------------------------- the shell of each room
    const lobby = [Q.aI + t, w0, Q.aO - t, vF], pen = [-Ti, vF, Ti, vR];
    // floors, ceilings, lights
    K.finish(P, lobby[0], lobby[1], lobby[2], lobby[3], "checker", 0xffffff, { mod: 3.0, i: 0.62 });
    K.finish(P, -Ti, w0, Q.aI - t, vF - t, "vinyl", 0xd6d4ca, { mod: 4, i: 0.5 });
    K.finish(P, Q.aO + t, w0, Ti, vF - t, "carpet", shade(look.seat, 1.5), { mod: 4, i: 0.55, color: 0xffe9c4 });
    K.finish(P, pen[0], pen[1], pen[2], pen[3], "vinyl", 0xdcd8cc, { mod: 3.4, i: 0.62 });
    K.finish(P, -Ti, vR + t, Q.aC - t, Bi, "concrete", 0xbfc2be, { mod: 5, i: 0.5 });
    K.finish(P, Q.aC + t, vR + t, Q.aK - t, Bi, "concrete", 0xcfcfc8, { mod: 5, i: 0.5 });
    K.finish(P, Q.aK + t, vR + t, Q.aE - t, Bi, "concrete", 0xc4c4bd, { mod: 5, i: 0.5 });
    K.finish(P, Q.aE + t, vR, Ti, Bi, "vinyl", 0xe2dccb, { mod: 4, i: 0.5 });
    // the outside walls, room by room
    lining("front", -Ti, Q.aI - t, look.wall); lining("front", Q.aI + t, Q.aO - t, look.wall); lining("front", Q.aO + t, Ti, look.wall, { blind: true });
    lining("lo", w0, vF - t, look.wall); lining("lo", vF + t, vR - t, look.wall); lining("lo", vR + t, Bi, 0xd9dcd6, { bare: true });
    lining("hi", w0, vF - t, look.wall, { blind: true }); lining("hi", vF + t, vR - t, look.wall); lining("hi", vR, Bi, 0xece6d6, { bare: true });
    lining("back", -Ti, Q.aC - t, 0xd9dcd6, { bare: true }); lining("back", Q.aC + t, Q.aK - t, look.wall); lining("back", Q.aK + t, Q.aE - t, 0xd9dcd6, { bare: true }); lining("back", Q.aE + t, Ti, 0xece6d6, { bare: true });
    // the front partitions
    part("v", Q.aI, w0, vF, null); part("v", Q.aO, w0, vF, null);
    part("a", vF, -Ti, Q.aI, [GAP(Q.interviewDoor)]); part("a", vF, Q.aO, Q.aO + 1.62, [GAP(Q.officeDoor)]);
    // the sheriff looks out on his men: glass to the waist beyond his door
    {
      const g0 = Q.aO + 1.62, g1 = Ti, gm = (g0 + g1) / 2, gl = g1 - g0;
      P.box(gm, vF, 0, gl, 1.0, T, look.dado, { mat: "plaster", solid: true }); P.box(gm, vF, 1.0, gl, 0.05, T + 0.05, look.wood);
      P.box(gm, vF, 1.05, gl - 0.04, 1.28, 0.012, 0xcfe0e2, { glass: true }); P.box(gm, vF, 2.33, gl, 0.06, T + 0.05, look.wood);
      P.box(gm, vF, 2.39, gl, H - 2.39, T, look.wall, { mat: "plaster" }); P.box(gm, vF, 0, gl, 0.1, T + 0.03, 0x4a4640);
      const nm = max(2, Math.round(gl / 0.95)); for (let i = 0; i <= nm; i++) P.box(g0 + 0.03 + (gl - 0.06) * i / nm, vF, 1.05, 0.05, 1.28, T, look.wood);
      P.solid(g0, vF - t, g1, vF + t, 1.0, 2.4);
    }
    // over the counter: a beam, so the two rooms read as two
    P.box((lobby[0] + lobby[2]) / 2, vF, 2.42, lobby[2] - lobby[0], H - 2.42, T, look.wall, { mat: "plaster" }); P.box((lobby[0] + lobby[2]) / 2, vF, 2.36, lobby[2] - lobby[0], 0.06, T + 0.06, look.wood);
    // the rear partitions
    part("a", vR, -Ti, Q.aE, [GAP(Q.way, 1.05)]);
    const o0 = Q.aE + 0.35, o1 = Ti - 0.5;                                         // the break room stands open to them
    part("a", vR, Q.aE, Ti, [{ c: (o0 + o1) / 2, w: o1 - o0, h: 2.3 }]);
    part("v", Q.aC, vR, Bi, [GAP(Q.cellDoor)], { tint: 0xd9dcd6 }); part("v", Q.aK, vR, Bi, [GAP(Q.cageDoor)]);
    part("v", Q.aE, vR, Bi, null, { tint: 0xe4e2d8, plain: true });
    const wa = Q.wc.a0, wv = Q.wc.v0;
    part("a", wv, wa, Ti, [{ c: wa + 0.62, w: 0.8, h: 2.06 }], { t: 0.1, plain: true }); part("v", wa, wv, Bi, null, { t: 0.1, plain: true });

    // ---------------------------------------------------------------- THE LOBBY
    {
      const C = Q.counter, Lc = P.at(C.a, C.v, 0, -1);                              // its front to the public
      deskFront(Lc, C.len, look);
      // the counter's things: the bell, the ledger, the papers, a lamp; the staff's screen and phone behind the ledge
      const e = C.len / 2;
      Lc.cyl(-e + 0.55, 0.22, 1.13, 0.1, 0.03, COL.black, { seg: 12 }); Lc.cyl(-e + 0.55, 0.22, 1.16, 0.08, 0.045, COL.brass, { seg: 12 });
      Lc.box(0.35, 0.2, 1.13, 0.34, 0.02, 0.24, 0x3a4a5a); Lc.box(0.35, 0.2, 1.15, 0.31, 0.006, 0.21, COL.paper); Lc.box(0.6, 0.2, 1.135, 0.13, 0.01, 0.012, 0x1f3f7a);
      Lc.box(-0.4, -0.16, 0.92, 0.2, 0.015, 0.16, COL.black); Lc.box(-0.4, -0.16, 0.93, 0.03, 0.1, 0.03, COL.black); Lc.box(-0.4, -0.14, 1.0, 0.5, 0.31, 0.03, COL.black); Lc.box(-0.4, -0.157, 1.018, 0.46, 0.27, 0.004, 0x4f7f9f, { glow: true });
      Lc.box(-0.4, -0.31, 0.92, 0.42, 0.018, 0.14, 0x2a2d31); Lc.box(e - 0.6, -0.2, 0.92, 0.2, 0.06, 0.22, COL.black); Lc.box(e - 0.67, -0.2, 0.98, 0.05, 0.035, 0.22, COL.black);
      for (let i = 0; i < 2; i++) { Lc.box(-e + 0.5, -0.2, 0.92 + i * 0.085, 0.32, 0.012, 0.25, 0x8f959b); Lc.box(-e + 0.5, -0.2, 0.932 + i * 0.085, 0.27, 0.03 - i * 0.012, 0.21, COL.paper); }
      Lc.box(e - 0.22, 0.24, 1.13, 0.3, 0.16, 0.02, 0xe8c23a); Lc.box(e - 0.22, 0.252, 1.15, 0.25, 0.11, 0.004, COL.paper);     // PLEASE SIGN IN
      // the gate, on a spring hinge, waist high
      const ga = Q.gate.a, gw = Q.gate.w - 0.14;
      for (const s of [-1, 1]) P.box(ga + s * (Q.gate.w / 2 - 0.04), C.v, 0, 0.07, 1.02, 0.09, look.wood);
      hang(ga, C.v, 1, 0, 0, 1, gw, 1.0, { id: "law-gate", label: "Gate", leaf: function (L) {
        const l = [[L, 0.07, 0.05, L / 2, 0.965, 0, look.top], [L, 0.07, 0.045, L / 2, 0.24, 0, look.wood], [0.06, 0.8, 0.045, 0.03, 0.6, 0, look.wood], [0.06, 0.8, 0.045, L - 0.03, 0.6, 0, look.wood]];
        for (let i = 1; i < 6; i++) l.push([0.03, 0.66, 0.03, 0.03 + i * (L - 0.06) / 6, 0.6, 0, look.wood]);
        return K.leafOf(l);
      } });
      // along the interview wall: the bench under the notices, the leaflets, the water
      const Lw = P.at(Q.aI + t, (w0 + C.v) / 2 - 0.35, 1, 0), nS = clamp(Math.floor((C.v - w0 - 1.9) / 0.56), 2, 4);
      K.seatRow(Lw.at(0, 0.34, 0, 1), nS, look.seat);
      board(B, P, Lw.at(0, 0, 0, 1), 1.75, 1.42, "law-notices", 1.6, 1.0);
      { // a water cooler by the counter's end
        const Lb = P.at(Q.aI + t + 0.24, C.v - 0.72, 1, 0);
        Lb.box(0, 0, 0, 0.32, 0.98, 0.32, 0xe8e8e4); Lb.box(0, 0.162, 0.62, 0.24, 0.2, 0.012, COL.dark); for (const s of [-0.05, 0.05]) Lb.box(s, 0.18, 0.72, 0.03, 0.035, 0.04, s < 0 ? 0x3f6fbf : COL.red);
        Lb.cyl(0, 0, 0.98, 0.26, 0.05, 0xd5dde0, { seg: 12 }); Lb.cyl(0, 0, 1.03, 0.27, 0.33, 0xa9cfe0, { seg: 14 }); Lb.solid(-0.17, -0.17, 0.17, 0.17, 0, 1.36);
      }
      // along the office wall: the flag in the corner (install), its cloth along the wall, then the leaflet rack
      const Lo = P.at(Q.aO - t, w0 + 1.78, -1, 0);
      for (const s of [-0.36, 0.36]) Lo.box(s, 0.06, 0.5, 0.03, 1.2, 0.1, look.wood);
      for (let i = 0; i < 3; i++) { Lo.box(0, 0.08, 0.6 + i * 0.36, 0.7, 0.03, 0.12, look.wood); Lo.box(0, 0.135, 0.6 + i * 0.36, 0.7, 0.12, 0.012, look.wood); for (let k = 0; k < 5; k++) Lo.box(-0.28 + k * 0.14, 0.08 + 0.01 * (k % 2), 0.63 + i * 0.36, 0.11, 0.22 + 0.02 * ((i + k) % 3), 0.02, [0x6f8fae, COL.paper, 0xb3544a, 0x6f9a76, 0xe0c878][(i * 2 + k) % 5]); }
      // the men who had the office before him, on the wall between the rack and the gate
      const pn = clamp(Math.floor((C.v - 0.75 - w0 - 2.25) / 0.42), 0, 4);
      for (let i = 0; i < pn; i++) {
        const Lp = P.at(Q.aO - t, w0 + 2.48 + i * 0.42, -1, 0), oval = [0xc49a78, 0x9a7050, 0xb98d6c, 0x7a5640][(i * 3 + look.wall) % 4];
        Lp.box(0, 0.025, 1.42, 0.32, 0.42, 0.025, look.wood); Lp.box(0, 0.039, 1.455, 0.25, 0.35, 0.004, 0x7c8a86); Lp.box(0, 0.0425, 1.47, 0.17, 0.09, 0.004, 0x5a4c34); Lp.hcylF(0, 0.0435, 1.645, 0.004, 0.105, oval, { seg: 12 });
        Lp.box(0, 0.046, 1.69, 0.19, 0.016, 0.004, 0xb39a6a); Lp.box(0, 0.046, 1.7, 0.11, 0.05, 0.004, 0xb39a6a);
      }
      P.furn("planter", Q.aI + t + 0.36, w0 + 0.4, 0, 1, { kind: "bush", s: 0.8 });
      K.bin(P, -1.25, w0 + 0.25);
      P.box(0, w0 + 0.75, 0, 1.5, 0.014, 1.0, 0x2c2f31);                            // the mat at the door
      // over the counter: the star, and the clock
      star(P.at(C.a, vF - t - 0.005, 0, -1), 0, 2.68, 0.52);
      K.wallClock(P.at(C.a + min(1.5, C.len / 2 - 0.3), vF - t, 0, -1), 0, 2.68);
    }

    // ---------------------------------------------------------------- THE BULLPEN
    {
      // the deputies in a row, facing the counter; behind them the county, the board, the files
      const n = max(2, Math.floor((Q.way - 0.95 + Ti - 0.3) / 1.95)), step = (Q.way - 0.95 + Ti - 0.25) / n, dv = min(vR - 1.62, vF + 2.35);
      for (let i = 0; i < n; i++) {
        const a = -Ti + 0.2 + (i + 0.5) * step;
        P.furn("desk", a, dv, 0, -1, { len: min(1.5, step - 0.35), deep: 0.72 });
        deskThings(P.at(a, dv, 0, -1), i);
      }
      const Lm = P.at(-Ti + 0.2 + step * 0.75, vR - t, 0, -1);
      board(B, P, Lm, 1.75, 1.3, "law-county", 1.72, 1.29);
      const wb = P.at(min(Q.way - 1.35, -Ti + 0.2 + step * 0.75 + 2.2), vR - t, 0, -1);                       // the shift board
      if (wb.a(0, 0) - Lm.a(0, 0) > 1.7) { wb.box(0, 0.015, 1.2, 1.3, 0.95, 0.02, 0xb9bec4); wb.box(0, 0.028, 1.23, 1.24, 0.89, 0.006, 0xf6f7f5); wb.box(0, 0.05, 1.16, 1.1, 0.03, 0.07, 0xb9bec4);
        for (let i = 0; i < 5; i++) { wb.box(-0.42, 0.033, 1.93 - i * 0.15, 0.3, 0.025, 0.003, 0x1f3f7a); wb.box(0.12, 0.033, 1.93 - i * 0.15, 0.55 - 0.08 * ((i * 3) % 4), 0.02, 0.003, i === 2 ? COL.red : 0x2a2d31); } wb.box(-0.2, 0.033, 1.28, 0.006, 0.76, 0.003, 0x8a8f94); }
      // the files on the back of the interview room, the copier beside them
      for (let i = 0; i < 3; i++) if (Q.interviewDoor - 0.62 - 0.25 - i * 0.48 > -Ti + 0.2) K.fileCab(P.at(Q.interviewDoor - 0.62 - 0.25 - i * 0.48, vF + t + 0.005, 0, 1), 0);
      // dispatch: the radio, on the evidence room's wall, its operator with an eye on the counter
      const rl = Q.aE - Q.aK - 0.2, D = P.at((Q.way + 0.62 + Q.aE) / 2 + 0.05, vR - t, 0, -1);
      if (rl > 1.5) dispatch(D, min(2.3, Q.aE - Q.way - 0.75), look);
      // along the +a wall: the men's lockers this side of the window, the files and the printer under it, the copier beyond
      const deep = vR - vF, cv = vR - 0.95, lock = (deep - min(2.0, deep - 1.0)) / 2 > 0.98, f0 = vF + t + 0.09 + (lock ? 0.86 : 0), f1 = cv - 0.36;
      { const Lh = P.at(Ti - 0.02, cv, -1, 0);
        Lh.box(0, 0.34, 0.06, 0.62, 0.86, 0.6, 0xe4e6e4); Lh.box(0, 0.34, 0, 0.56, 0.06, 0.54, COL.dark); Lh.box(0, 0.34, 0.92, 0.6, 0.1, 0.56, 0xcfd3d2); Lh.box(0.2, 0.6, 0.96, 0.18, 0.03, 0.1, 0x2a5a6a, { glow: true });
        for (let i = 0; i < 3; i++) Lh.box(0, 0.645, 0.14 + i * 0.2, 0.54, 0.17, 0.012, 0xd3d7d6); Lh.box(0, 0.72, 0.8, 0.4, 0.015, 0.22, 0xcfd3d2); Lh.box(0, 0.72, 0.815, 0.3, 0.02, 0.2, COL.paper); Lh.solid(-0.31, 0.04, 0.31, 0.64, 0, 1.02); }
      if (lock) P.furn("locker", Ti - 0.29, vF + t + 0.45, -1, 0, { n: 2 });
      if (f1 - f0 > 0.9) lateralFiles(P.at(Ti - 0.03, (f0 + f1) / 2, -1, 0), f1 - f0 > 1.84 ? 2 : 1);
      // the floor before the sheriff's glass: two investigators face to face, or the table they are briefed at and the case board
      const m0 = vF + 1.25, m1 = vR - 0.95, r1 = Ti - 0.58, cb = max(Q.aO, Q.aE) + 0.15, tl = min(1.9, r1 - cb - 1.1), brief = m1 - m0 > 2.2 && tl > 1.3 && B.h(5, 9, 0x62) < 0.6;
      if (brief) {
        const ta = r1 - tl / 2, tv = m0 + 1.14, L = P.at(ta, tv, 0, 1);
        P.furn("table", ta, tv, 0, 1, { len: tl, deep: 0.9, seats: 4, tone: "exec" });
        L.rot(-0.2, 0.02, 0.742, 0.62, 0.003, 0.46, 0.2, 0xe9e2c8); L.rot(-0.2, 0.02, 0.746, 0.5, 0.002, 0.012, 0.6, 0xb3442e);                  // the county, unrolled
        for (const q of [[0.42, 0.2, 0.15, 0xc9b48a], [0.5, -0.24, -0.3, COL.paper], [-tl / 2 + 0.2, -0.28, 0.1, 0x3a4a5a]]) L.rot(q[0], q[1], 0.742, 0.3, 0.014, 0.22, q[2], q[3]);
        for (const q of [[0.2, -0.3], [-0.55, 0.3]]) L.cyl(q[0], q[1], 0.742, 0.08, 0.095, 0x3f6f8f, { seg: 10 });
        caseBoard(P.at(cb, tv + 0.1, 1, 0));
      } else if (m1 - m0 > 1.4) {
        const da = (Q.aO - 0.2 + r1) / 2, dq = m0 + 0.72;
        for (const s of [-1, 1]) { P.furn("desk", da + s * 0.37, dq, -s, 0, { len: 1.4, deep: 0.7 }); deskThings(P.at(da + s * 0.37, dq, -s, 0), s + 3); }
      }
      K.bin(P, -Ti + 0.2 + step, dv + 0.4);
      // the ways off it
      hang(Q.interviewDoor, vF, 1, 0, 0, -1, 0.94, 2.08, { label: "Interview", leaf: glazedLeaf }); hang(Q.officeDoor, vF, 1, 0, 0, -1, 0.94, 2.08, { label: info.police ? "Chief" : "Sheriff", leaf: glazedLeaf });
      hang(Q.way, vR, -1, 0, 0, -1, 1.01, 2.08, { label: "Cells", leaf: steelLeaf });
    }

    // ---------------------------------------------------------------- THE SHERIFF'S OWN OFFICE
    {
      const vm = (w0 + vF) / 2, wd = Ti - Q.aO;
      const dA = Ti - 1.62, dl = min(1.95, vF - w0 - 1.5);
      P.furn("bossDesk", dA, vm - 0.05, -1, 0, { len: dl, deep: 0.85 });
      star(P.at(Ti - 0.03, min(vm + 1.35, vF - t - 0.3), -1, 0), 0, 2.0, 0.3);
      const Lw = P.at(Q.aO + t, w0 + 1.0, 1, 0);
      K.bookcase(Lw, min(1.5, vF - w0 - 2.2), 5);
      // framed: his badge, a photograph, a commendation
      const Lf = P.at(Q.aO + t, w0 + 1.0 + min(1.5, vF - w0 - 2.2) / 2 + 0.45, 1, 0);
      for (let i = 0; i < 2; i++) { Lf.box(0, 0.015, 1.42 + i * 0.44, 0.44, 0.34, 0.03, 0x1d1b19); Lf.box(0, 0.033, 1.45 + i * 0.44, 0.38, 0.28, 0.004, 0xf2eee6); Lf.box(0, 0.037, 1.5 + i * 0.44, 0.26, 0.18, 0.004, i ? 0x7d8f8a : 0xb9a06a); }
      const cl = min(1.5, wd - 1.7);
      P.furn("credenza", Q.aO + 0.52 + cl / 2, w0 + 0.32, 0, 1, { len: cl });         // (the corner behind his chair is the flag's)
      const Ls = P.at(Ti - 0.36, vF - t - 0.38, -1, 0);                             // the safe, his hat on it
      Ls.box(0, 0, 0.04, 0.56, 0.72, 0.56, 0x39443f); Ls.box(0, 0.287, 0.1, 0.46, 0.6, 0.014, 0x43504a); Ls.hcylF(0.06, 0.31, 0.46, 0.03, 0.12, COL.chrome, { seg: 14 }); Ls.box(-0.14, 0.31, 0.36, 0.03, 0.14, 0.03, COL.chrome); Ls.solid(-0.28, -0.28, 0.28, 0.29, 0, 0.76);
      Ls.cyl(0, 0, 0.76, 0.4, 0.015, 0xc9b48a, { seg: 16 }); Ls.cyl(0, 0, 0.775, 0.2, 0.12, 0xc9b48a, { seg: 14, taper: 0.85 }); Ls.cyl(0, 0, 0.775, 0.205, 0.025, 0x3a2e22, { seg: 14 });
      P.box(dA, vm, 0, 2.6, 0.012, min(3.0, vF - w0 - 0.9), 0x5a2f2a, { mat: "carpet" });
    }

    // ---------------------------------------------------------------- INTERVIEW
    {
      const ac = (-Ti + Q.aI - t) / 2, vc = (w0 + vF) / 2 - 0.25;
      P.furn("table", ac, vc, 0, 1, { len: 1.25, deep: 0.72, seats: 2, tone: "exec" });
      P.box(ac, vc, 0.74, 0.16, 0.04, 0.05, COL.chrome);                            // the ring the cuffs go through
      P.box(ac + 0.4, vc + 0.1, 0.74, 0.2, 0.06, 0.14, COL.black); P.box(ac + 0.45, vc + 0.1, 0.8, 0.02, 0.008, 0.02, COL.red, { glow: true }); P.box(ac - 0.35, vc - 0.05, 0.74, 0.24, 0.02, 0.3, 0xc9b48a);
      const M = P.at(-Ti + (Q.interviewDoor - 0.55 + Ti) / 2, vF - t, 0, -1);       // the glass that is a mirror on this side
      if (Q.interviewDoor - 0.6 + Ti > 0.9) { const ml = min(1.3, Q.interviewDoor - 0.7 + Ti); M.box(0, 0.015, 1.1, ml, 0.95, 0.03, 0x4a4f56); M.box(0, 0.034, 1.16, ml - 0.12, 0.83, 0.006, 0x33424a); }
      K.wallClock(P.at(Q.aI - t, vc, -1, 0), 0, 2.15);
      P.furn("chair", -Ti + 0.45, vF - t - 0.45, 1, 0, {});
    }

    // ---------------------------------------------------------------- THE CELLS
    {
      const n = Q.cells.length, block = 0xb9beb8;
      for (let i = 0; i < n; i++) {
        const c = Q.cells[i];
        if (i) P.wallV(c.a0 - t, vB - 0.06, Bi, null, { t: T, mat: "subway", tint: block, noSkirt: true });
        K.cellBars(P.at(c.a, vB, 0, 1), c.a0 - c.a, c.a1 - c.a, 0, c.door - c.a, { label: "Cell " + (i + 1), id: "sheriff-cell" });
        bunk(P.at(c.a0, vB + 0.45 + 1.0, 1, 0));
        combi(P.at(c.a1 - 0.42, Bi, 0, -1), COL);
        P.light(c.a, (vB + Bi) / 2, { kind: "can", r: 3.2, i: 0.4 });
        P.box(c.a + 0.1, vB + 0.05, 2.36, 0.24, 0.12, 0.012, 0x2a2d31); P.box(c.a + 0.1, vB - 0.07, 2.3, 0.2, 0.2, 0.012, 0xf4f2ea); // its number
        for (let k = 0; k <= i; k++) P.box(c.a + 0.1 + (k - i / 2) * 0.045, vB - 0.079, 2.34, 0.018, 0.12, 0.006, COL.black);
      }
      // the line nobody stands over, the officer's chair, the hose for the floor
      P.box((-Ti + Q.aC) / 2, vB - 0.42, 0, Q.aC + Ti - 0.3, 0.006, 0.06, 0xd9b23a);
      P.furn("chair", -Ti + 0.42, vR + t + 0.55, 1, 0, {});
      const x = P.at(-Ti + 1.35, vR + t, 0, 1); x.hcylF(0, 0.06, 1.2, 0.1, 0.42, COL.red, { seg: 16 }); x.hcylF(0, 0.115, 1.2, 0.02, 0.2, COL.dark, { seg: 12 });
      hang(Q.aC, Q.cellDoor, 0, 1, 1, 0, 0.94, 2.08, { label: "Cell block", leaf: steelLeaf });
    }

    // ---------------------------------------------------------------- THE REAR WAY: they are booked here, in from the yard
    {
      // (the rear door's leaf swings in 1.45 m: nothing stands or hangs inside that but on the wall it does not reach)
      const cl = clamp(Bi - vR - 3.08, 0.7, 1.0), vc = vR + 1.58 + cl / 2, bd = B.b.backDoor;
      const Lh = P.at(Q.aC + t, vc, 1, 0);                                          // the height board
      Lh.box(0, 0.012, 0.9, 0.9, 1.25, 0.012, 0xf4f2ea);
      for (let i = 0; i < 13; i++) Lh.box(i % 2 ? -0.22 : 0, 0.02, 0.95 + i * 0.095, i % 2 ? 0.44 : 0.88, i % 2 ? 0.006 : 0.014, 0.004, i % 2 ? 0x8a8f94 : COL.black);
      P.box(Q.aC + t + 0.3, vc, 0, 0.05, 0.006, 0.7, 0xd9b23a);                      // the line he stands on
      booking(P.at(Q.aK - t, vc, -1, 0), cl, look);
      const free = bd && ((bd.nx !== 0 ? bd.nx : bd.nz) >= 0 ? 1 : -1) * Q.m * (bd.nx * F.tz - bd.nz * F.tx) > 0 ? -1 : 1;
      extinguisher(P.at(free > 0 ? Q.aK - t : Q.aC + t, Bi - 0.95, -free, 0));
      const Lx = P.at(Q.way, Bi - 0.02, 0, -1); Lx.box(0, 0.02, 2.5, 0.36, 0.16, 0.04, 0x1f7a3f); Lx.box(0, 0.042, 2.52, 0.3, 0.1, 0.004, 0x8ff0b0, { glow: true });
      P.box(Q.way, Bi - 0.55, 0, 1.3, 0.014, 0.75, 0x2c2f31);
    }

    // ---------------------------------------------------------------- EVIDENCE AND GUNS, behind the cage
    {
      // the shelves run in from the front, the bench has the back corner, the guns the back wall between: nothing before anything
      const W = Q.aE - Q.aK - T, DR = Bi - vR, sl = min(2.2, DR - 1.9), bench = W > 1.9, g0 = Q.aK + t + (bench ? 0.62 : 0.1), g1 = Q.aE - t - 0.08;
      K.cellBars(P.at(Q.aK, Q.cageDoor, 1, 0), -0.49, 0.49, 0, 0, { label: "Evidence", id: "law-cage", head: 2.1, swing: 1 });
      gunRack(P.at((g0 + g1) / 2, Bi - 0.02, 0, -1), g1 - g0, COL, B);
      K.shelving(P.at(Q.aE - t - 0.01, vR + t + 0.06 + sl / 2, -1, 0), sl, "evidence", 17);
      const Lt = P.at(Q.aK + t + 0.01, Bi - 0.62, 1, 0);                             // the bench where a gun is signed for, ammunition under it
      if (bench) { Lt.box(0, 0.26, 0.88, 1.1, 0.05, 0.5, look.top); for (const s of [-0.5, 0.5]) Lt.box(s, 0.26, 0, 0.06, 0.88, 0.46, COL.frame); for (let i = 0; i < 6; i++) Lt.box(-0.34 + (i % 3) * 0.3, 0.24, 0.02 + (i > 2 ? 0.2 : 0), 0.26, 0.18, 0.16, i % 2 ? 0x5a6248 : 0x4c5440); Lt.box(0.2, 0.24, 0.93, 0.26, 0.02, 0.34, COL.paper); Lt.box(-0.25, 0.22, 0.93, 0.24, 0.09, 0.16, 0x8a6a3a); Lt.solid(-0.55, 0, 0.55, 0.52, 0, 0.93); }
    }

    // ---------------------------------------------------------------- THE BREAK ROOM, and the WC in its corner
    {
      const k0 = Q.aE + t, k1 = wa - 0.05, kl = k1 - k0;
      kitchenette(P.at((k0 + k1) / 2, Bi - 0.01, 0, -1), kl, look, COL);
      const am = Ti - 0.46, vt = (vR + min(wv, Bi - 1.3)) / 2 + 0.05;
      P.furn("table", am, vt, 1, 0, { len: 0.95, deep: 0.8, seats: 1, side: -1, tone: "warm" });      // (against the outer wall, its chair on the room's side: one walks past to the sink)
      P.box(am + 0.1, vt - 0.1, 0.74, 0.3, 0.04, 0.3, 0xe6d3b0); P.cyl(am - 0.25, vt + 0.2, 0.74, 0.08, 0.1, 0x3f6f8f, { seg: 10 });
      if (B.tv) P.tv(Q.aE + t + 0.02, vt, 1, 0, { w: 0.8, mount: "wall", y: B.fy + 1.75, atWall: true, on: true });
      hang(wa + 0.62, wv, 1, 0, 0, -1, 0.76, 2.04, { label: "WC" });
      K.finish(P, wa + 0.05, wv + 0.05, Ti, Bi, "tile", 0xffffff, { mod: 3, i: 0.4, noCeil: true });
      const FP = CBZ.fitoutProps;
      if (FP && FP.toilet) {
        const at = function (a, v, da, dv) {                                         // the (depth, across) frame a home's WC is drawn in
          return { P: function (d, q) { return { x: P.X(a + da * d + dv * q, v + dv * d + da * q), z: P.Z(a + da * d + dv * q, v + dv * d + da * q) }; },
            yaw: function (dd, dt) { return P.yaw(da * dd + dv * dt, dv * dd + da * dt); },
            wx: function (sd, st) { return abs(P.X(da, dv) - P.X(0, 0)) > 0.5 ? sd : st; }, wz: function (sd, st) { return abs(P.X(da, dv) - P.X(0, 0)) > 0.5 ? st : sd; } };
        };
        try { FP.toilet(B, at(Ti - 0.45, Bi - 0.02, 0, -1), 0, false); } catch (e) { if (window.console) console.warn("[law office] wc", e); }
      }
      const Lv = P.at(wa + 0.05, Bi - 0.5, 1, 0);
      Lv.box(0, 0.16, 0.74, 0.42, 0.14, 0.32, 0xf2f2ee); Lv.box(0, 0.17, 0.878, 0.32, 0.006, 0.22, 0xc4c9ca); Lv.cyl(0, 0.1, 0, 0.1, 0.74, 0xf2f2ee, { seg: 10 }); Lv.box(0, 0.05, 0.88, 0.03, 0.14, 0.03, COL.chrome); Lv.box(0, 0.09, 1.0, 0.025, 0.02, 0.1, COL.chrome); Lv.box(0, 0.012, 1.25, 0.4, 0.5, 0.012, 0xbfd0d4);
    }
  }

  // ---------------------------------------------------------------- the pieces
  // what is on a deputy's desk (F.desk has the screen): the tray, the telephone, a lamp on some. Front = away from him
  function deskThings(L, i) {
    L.box(-0.42, -0.05, 0.74, 0.24, 0.05, 0.3, 0x8f959b); L.box(-0.42, -0.05, 0.79, 0.21, 0.02 + 0.02 * (i % 3), 0.27, COL.paper);
    L.box(0.52, 0.12, 0.74, 0.16, 0.05, 0.18, COL.black); L.box(0.52, 0.12, 0.79, 0.16, 0.03, 0.045, COL.black);
    if (i % 2 === 0) { L.cyl(-0.6, 0.22, 0.74, 0.1, 0.02, COL.brass, { seg: 10 }); L.cyl(-0.6, 0.22, 0.76, 0.02, 0.24, COL.brass, { seg: 6 }); L.cyl(-0.6, 0.22, 0.99, 0.2, 0.1, 0x2f5a44, { seg: 12, taper: 0.6 }); }
  }
  // lateral files, two drawers high and n wide under a window, the printer and the paper on them (wall at f = 0)
  function lateralFiles(L, n) {
    const len = n * 0.9;
    L.box(0, 0.22, 0.04, len, 0.68, 0.44, 0x7b828a); L.box(0, 0.21, 0, len - 0.06, 0.04, 0.38, COL.black); L.box(0, 0.225, 0.72, len + 0.02, 0.025, 0.47, 0x8b9299);
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { const r = -len / 2 + (i + 0.5) * 0.9, y = 0.07 + k * 0.325; L.box(r, 0.446, y, 0.86, 0.305, 0.012, 0x8b9299); L.box(r, 0.46, y + 0.21, 0.26, 0.02, 0.02, COL.chrome); L.box(r + 0.28, 0.454, y + 0.2, 0.1, 0.045, 0.004, COL.paper); }
    const r = -len / 2 + 0.36, W = 0xd8dad6;
    L.box(r, 0.24, 0.745, 0.46, 0.13, 0.38, W); L.box(r, 0.21, 0.875, 0.44, 0.12, 0.3, 0xc4c8c6); L.box(r, 0.36, 0.875, 0.3, 0.012, 0.16, COL.dark); L.box(r, 0.35, 0.887, 0.21, 0.008, 0.15, COL.paper); L.box(r, 0.432, 0.78, 0.36, 0.06, 0.006, 0xbfc4c2); L.box(r + 0.16, 0.366, 0.93, 0.09, 0.035, 0.008, 0x3f8f6f, { glow: true });
    for (let i = 0; i < 2; i++) L.box(r + 0.46, 0.22, 0.745 + i * 0.055, 0.22, 0.05, 0.3, i ? 0x4f7f9f : COL.paper);
    L.solid(-len / 2, 0, len / 2, 0.46, 0, 0.98);
  }
  /* THE CASE BOARD: a whiteboard on castors, written on its front (+f): the
     map, the faces, the string between them. */
  function caseBoard(L) {
    const fr = 0xaab0b5;
    for (const s of [-0.6, 0.6]) { L.box(s, 0, 0.09, 0.04, 1.76, 0.03, fr); L.box(s, 0, 0.06, 0.05, 0.035, 0.5, fr); for (const e of [-0.22, 0.22]) L.hcylR(s, e, 0.032, 0.03, 0.062, COL.black, { seg: 8 }); }
    L.box(0, 0, 0.3, 1.16, 0.03, 0.025, fr); L.box(0, 0, 0.9, 1.16, 0.9, 0.018, 0xf4f5f3); for (const y of [0.88, 1.8]) L.box(0, 0, y, 1.2, 0.03, 0.035, fr); L.box(0, 0.045, 0.875, 0.9, 0.015, 0.07, fr);
    for (let i = 0; i < 3; i++) L.box(-0.2 + i * 0.1, 0.05, 0.89, 0.08, 0.014, 0.014, [0x1f3f7a, COL.red, COL.black][i]);
    L.box(-0.33, 0.011, 1.18, 0.4, 0.5, 0.004, 0xdfe6cf); L.beam(-0.5, 0.015, 1.3, -0.18, 0.015, 1.58, 0.012, 0.003, 0xb3442e); L.beam(-0.45, 0.015, 1.6, -0.2, 0.015, 1.24, 0.008, 0.003, 0x7fa6b8);
    const F = [[0.08, 1.52], [0.32, 1.56], [0.2, 1.22], [0.46, 1.26]];
    F.forEach(function (q, i) { L.box(q[0], 0.012, q[1], 0.13, 0.17, 0.005, 0xf7f5ee); L.box(q[0], 0.0155, q[1] + 0.045, 0.1, 0.105, 0.003, 0x8a948f); L.box(q[0], 0.018, q[1] + 0.045, 0.06, 0.035, 0.003, 0x33404c); L.hcylF(q[0], 0.019, q[1] + 0.105, 0.003, 0.045, [0xb98d6c, 0x8a6248, 0xc9a283, 0x5f4434][i], { seg: 10 }); });
    for (const e of [[0, 1], [0, 2], [1, 3], [2, 3]]) L.beam(F[e[0]][0], 0.022, F[e[0]][1] + 0.16, F[e[1]][0], 0.022, F[e[1]][1] + 0.16, 0.005, 0.003, COL.red);
    for (let i = 0; i < 3; i++) L.box(0.26, 0.011, 0.98 + i * 0.06, 0.5 - 0.1 * (i % 2), 0.014, 0.003, 0x1f3f7a);
    L.solid(-0.62, -0.12, 0.62, 0.12, 0, 1.83);
  }
  /* THE BOOKING STATION: a floor cabinet, the print scanner, the pad and the
     cards on it, and at its end the camera on a column, looking across at the
     height board (+f). r runs toward the rear door. */
  function booking(L, len, look) {
    const h = len / 2;
    L.box(0, 0.19, 0, len - 0.04, 0.08, 0.34, COL.black); L.box(0, 0.2, 0.08, len, 0.79, 0.4, 0x6d747c);
    for (const s of [-1, 1]) { L.box(s * len / 4, 0.404, 0.1, len / 2 - 0.02, 0.75, 0.012, 0x7f868d); L.box(s * 0.05, 0.42, 0.5, 0.02, 0.14, 0.02, COL.chrome); }
    L.box(0, 0.21, 0.87, len + 0.02, 0.035, 0.44, look.top);
    L.box(-h + 0.17, 0.2, 0.905, 0.28, 0.09, 0.26, COL.black); L.box(-h + 0.17, 0.22, 0.995, 0.2, 0.006, 0.16, 0x3fbf8f, { glow: true });               // the scanner
    L.box(-h + 0.17, 0.05, 0.905, 0.04, 0.34, 0.03, COL.black); L.box(-h + 0.17, 0.07, 1.16, 0.3, 0.2, 0.025, COL.black); L.box(-h + 0.17, 0.085, 1.175, 0.27, 0.17, 0.004, 0x4f7f9f, { glow: true });
    L.box(-h + 0.42, 0.3, 0.905, 0.12, 0.018, 0.09, 0x1c2230); L.box(-h + 0.45, 0.13, 0.905, 0.2, 0.02, 0.16, COL.paper);                              // the ink pad, the cards
    const c = h - 0.1;
    L.box(c, 0.14, 0.905, 0.15, 0.015, 0.18, COL.dark); L.cyl(c, 0.12, 0.92, 0.034, 0.84, 0x4d5359, { seg: 10 });                                       // the camera
    L.box(c, 0.13, 1.6, 0.17, 0.11, 0.09, COL.black); L.box(c, 0.13, 1.71, 0.07, 0.03, 0.06, COL.black); L.hcylF(c, 0.205, 1.655, 0.07, 0.085, 0x24272c, { seg: 14 }); L.hcylF(c, 0.243, 1.655, 0.006, 0.062, 0x3f5f7a, { seg: 14 });
    L.box(c, 0.13, 1.75, 0.2, 0.1, 0.07, 0x2a2d31); L.box(c, 0.169, 1.762, 0.17, 0.076, 0.008, 0xf4f4ec);
    L.solid(-h, 0, h, 0.42, 0, 0.95);
  }
  // an extinguisher on its bracket, under its sign (wall at f = 0)
  function extinguisher(L) {
    L.box(0, 0.012, 0.72, 0.09, 0.36, 0.02, COL.dark); L.box(0, 0.09, 0.68, 0.1, 0.02, 0.14, COL.dark);
    L.cyl(0, 0.1, 0.7, 0.14, 0.36, COL.red, { seg: 14 }); L.cyl(0, 0.1, 1.06, 0.14, 0.05, COL.red, { seg: 14, taper: 0.45 }); L.cyl(0, 0.1, 1.11, 0.045, 0.05, COL.black, { seg: 8 }); L.box(0, 0.12, 1.155, 0.035, 0.02, 0.13, COL.black);
    L.beam(0.02, 0.11, 1.12, 0.085, 0.12, 1.0, 0.018, 0.018, COL.black); L.beam(0.085, 0.12, 1.0, 0.085, 0.12, 0.8, 0.018, 0.018, COL.black); L.box(0, 0.171, 0.82, 0.08, 0.12, 0.004, COL.paper);
    L.box(0, 0.008, 1.5, 0.17, 0.2, 0.008, COL.red); L.box(0, 0.014, 1.54, 0.05, 0.11, 0.004, COL.paper); L.box(0.03, 0.014, 1.65, 0.05, 0.02, 0.004, COL.paper);
  }
  /* THE COUNTER: panelled, a work surface behind and the ledge the public
     leans on. Front = +f. */
  function deskFront(L, len, look) {
    const w = look.wood, hi = function (c, k) { return CBZ.civicRooms.kit.shade(c, k); };
    L.box(0, 0.02, 0, len - 0.02, 0.1, 0.5, 0x2a2622);
    L.box(0, 0.27, 0.1, len, 0.98, 0.08, w);
    const n = max(2, Math.round(len / 0.8)), pw = len / n;
    for (let i = 0; i < n; i++) { const r = -len / 2 + (i + 0.5) * pw; L.box(r, 0.314, 0.2, pw - 0.16, 0.74, 0.012, hi(w, 0.82)); L.box(r, 0.322, 0.27, pw - 0.3, 0.6, 0.012, hi(w, 1.1)); }
    L.box(0, 0.32, 0.1, len, 0.07, 0.024, hi(w, 0.7));
    for (const s of [-1, 1]) L.box(s * (len / 2 - 0.03), -0.05, 0, 0.06, 0.88, 0.58, w);
    L.box(0, -0.09, 0.88, len - 0.01, 0.04, 0.62, look.top);
    L.box(0, 0.24, 1.085, len + 0.02, 0.045, 0.34, look.top); L.box(0, 0.41, 1.075, len + 0.02, 0.025, 0.012, hi(look.top, 0.8));
    L.box(0, 0.215, 0.92, len - 0.02, 0.165, 0.02, w);
    for (let i = 0; i < n; i++) if (i % 2 === 0) for (let k = 0; k < 3; k++) { const r = -len / 2 + (i + 0.5) * pw; L.box(r, -0.33, 0.14 + k * 0.24, pw - 0.24, 0.22, 0.5, hi(w, 0.95)); L.box(r, -0.592, 0.24 + k * 0.24, 0.14, 0.02, 0.02, 0xb9a06a); }
    L.solid(-len / 2, -0.4, len / 2, 0.42, 0, 1.12);
  }
  // a five-pointed star on a disc, the office's badge (flat on a wall)
  function star(L, r, y, d) {
    L.hcylF(r, 0.02, y, 0.03, d, 0x2a3a4a, { seg: 20 }); L.hcylF(r, 0.03, y, 0.03, d * 0.9, 0xb98f3a, { seg: 20 }); L.hcylF(r, 0.036, y, 0.03, d * 0.78, 0x2a3a4a, { seg: 20 });
    for (let i = 0; i < 5; i++) {
      const an = PI / 2 + i * 2 * PI / 5, ca = Math.cos(an), sa = Math.sin(an);
      L.beam(r, 0.056, y, r + ca * d * 0.36, 0.056, y + sa * d * 0.36, d * 0.15, 0.012, 0xd9b45a);
      const cx = r + ca * d * 0.37, cy = y + sa * d * 0.37; L.hcylF(cx, 0.058, cy, 0.018, d * 0.07, 0xe6c873, { seg: 8 });
    }
    L.hcylF(r, 0.06, y, 0.02, d * 0.26, 0xe6c873, { seg: 14 }); L.hcylF(r, 0.066, y, 0.02, d * 0.19, 0x2a3a4a, { seg: 14 });
  }
  // a framed board on a wall with one of the painted sheets in it
  function board(B, P, L, y, dh, id, w, h) {
    const fr = 0x6b4a30;
    L.box(0, 0.012, y - h / 2, w, h, 0.02, 0xb08a5c);
    for (const s of [-1, 1]) { L.box(s * (w / 2 + 0.02), 0.022, y - h / 2 - 0.04, 0.045, h + 0.08, 0.04, fr); L.box(0, 0.022, y + s * (h / 2 + 0.02) - 0.0225, w + 0.08, 0.045, 0.04, fr); }
    if (B.decalWall) { const x = P.X(L.a(0, 0), L.v(0, 0)), z = P.Z(L.a(0, 0), L.v(0, 0)), nx = P.X(L.a(0, 1), L.v(0, 1)) - x, nz = P.Z(L.a(0, 1), L.v(0, 1)) - z; B.decalWall(id, x + nx * 0.024, B.fy + y, z + nz * 0.024, w - 0.01, h - 0.01, nx, nz, 0.8); }
  }
  /* DISPATCH: an L of console against the wall, the base radio in its rack,
     two screens, the desk microphone, the log. The operator faces the wall. */
  function dispatch(L, len, look) {
    const C = COL;
    L.box(0, 0.36, 0.72, len, 0.04, 0.72, look.top); L.box(0, 0.04, 0.1, len - 0.04, 0.62, 0.03, look.wood); for (const s of [-1, 1]) L.box(s * (len / 2 - 0.03), 0.36, 0, 0.05, 0.72, 0.66, look.wood);
    const rr = -len / 2 + 0.34;                                                     // the set
    L.box(rr, 0.2, 0.76, 0.5, 0.56, 0.36, 0x33383f);
    for (let i = 0; i < 3; i++) { L.box(rr, 0.386, 0.79 + i * 0.18, 0.46, 0.15, 0.012, 0x22262b); L.box(rr - 0.1, 0.394, 0.86 + i * 0.18, 0.16, 0.04, 0.004, i ? 0x58e0a0 : 0xe0a030, { glow: true }); for (const s of [0.06, 0.14, 0.19]) L.hcylF(rr + s, 0.4, 0.86 + i * 0.18, 0.025, 0.035, C.chrome, { seg: 8 }); }
    for (let i = 0; i < (len > 1.9 ? 2 : 1); i++) { const r = rr + 0.62 + i * 0.56; L.box(r, 0.2, 0.76, 0.2, 0.015, 0.16, C.black); L.box(r, 0.18, 0.77, 0.035, 0.13, 0.035, C.black); L.box(r, 0.2, 0.87, 0.52, 0.32, 0.03, C.black); L.box(r, 0.218, 0.888, 0.48, 0.28, 0.004, i ? 0x4f7f9f : 0x3f8f6f, { glow: true }); }
    L.box(rr + 0.7, 0.48, 0.76, 0.42, 0.018, 0.14, 0x2a2d31); L.cyl(rr + 0.3, 0.55, 0.76, 0.12, 0.025, C.black, { seg: 12 }); L.beam(rr + 0.3, 0.55, 0.78, rr + 0.33, 0.62, 1.0, 0.016, 0.016, C.black); L.cyl(rr + 0.335, 0.63, 0.99, 0.035, 0.05, C.black, { seg: 8 });
    L.box(len / 2 - 0.24, 0.42, 0.76, 0.3, 0.025, 0.36, 0x3a4a5a); L.box(len / 2 - 0.24, 0.42, 0.785, 0.27, 0.006, 0.33, C.paper);
    L.box(0.1, 0.02, 1.42, len * 0.6, 0.34, 0.02, 0xd9d5c8); for (let i = 0; i < 4; i++) L.box(0.1 - len * 0.22 + i * len * 0.15, 0.035, 1.46, len * 0.11, 0.24, 0.004, [0xf6f5ef, 0xf7e6a0, 0xf6f5ef, 0xdfe8f2][i]);
    L.solid(-len / 2, 0, len / 2, 0.72, 0, 1.2);
    L.furn("taskChair", rr + 0.62, 1.12, 0, -1, {});
  }
  /* A CELL'S BUNKS: two steel pans on wall brackets and a post, thin mattress,
     folded blanket, a ladder rung or two. The wall at f = 0, the length on r. */
  function bunk(L) {
    const len = 1.95, W = 0.72;
    for (const y of [0.4, 1.38]) {
      L.box(0, W / 2, y, len, 0.05, W, 0x6d747c); L.box(0, W + 0.005, y + 0.02, len, 0.09, 0.03, 0x5a626e);
      L.box(0, W / 2 - 0.01, y + 0.05, len - 0.08, 0.085, W - 0.08, 0x55657a); L.box(-len / 2 + 0.24, W / 2, y + 0.135, 0.36, 0.06, W - 0.22, 0xe6e6e0);
      L.box(len / 2 - 0.3, W / 2, y + 0.135, 0.42, 0.07, W - 0.16, 0x8a8f80); L.box(len / 2 - 0.3, W / 2, y + 0.205, 0.4, 0.02, W - 0.2, 0x7a7f70);
    }
    for (const s of [-1, 1]) L.box(s * (len / 2 - 0.03), W + 0.005, 0, 0.05, 1.5, 0.05, 0x5a626e);
    for (let i = 0; i < 2; i++) L.box(len / 2 - 0.22, W + 0.02, 0.7 + i * 0.32, 0.34, 0.03, 0.03, 0x5a626e);
    L.solid(-len / 2, 0, len / 2, W + 0.02, 0, 0.5); L.solid(-len / 2, 0, len / 2, W + 0.02, 1.36, 1.55);
    L.seat(-0.1, 0.44, 0, 1, "bench", 0.53);
  }
  /* THE STEEL UNIT a cell has: basin over bowl in one brushed cabinet against
     the wall (f = 0). */
  function combi(L, C) {
    L.box(0, 0.13, 0, 0.5, 0.92, 0.26, C.steel); L.box(0, 0.135, 0.92, 0.52, 0.035, 0.28, 0xc4c9ce);
    L.box(0, 0.33, 0.84, 0.4, 0.115, 0.16, C.steel); L.box(0, 0.24, 0.956, 0.33, 0.006, 0.24, 0x6f757b); L.box(0, 0.24, 0.9, 0.3, 0.05, 0.2, 0x7f858b);
    L.box(0, 0.05, 0.955, 0.36, 0.14, 0.05, 0xc4c9ce); for (const s of [-0.09, 0.09]) L.hcylF(s, 0.085, 1.04, 0.02, 0.035, C.chrome, { seg: 8 }); L.box(0, 0.11, 1.03, 0.03, 0.02, 0.08, C.chrome);
    L.hcylF(0.17, 0.27, 0.62, 0.02, 0.05, C.chrome, { seg: 10 });                    // the flush
    L.cyl(0, 0.42, 0, 0.26, 0.34, C.steel, { seg: 14, taper: 1.25 }); L.cyl(0, 0.42, 0.34, 0.38, 0.045, 0xc4c9ce, { seg: 18 }); L.cyl(0, 0.42, 0.386, 0.25, 0.004, 0x3a4044, { seg: 14 });
    L.hcylF(0.36, 0.05, 0.75, 0.1, 0.12, 0xf4f2ea, { seg: 12 });
    L.solid(-0.25, 0, 0.25, 0.6, 0, 0.95);
  }
  /* THE LONG GUNS, upright in a rack with a bar across them. Wall at f = 0. */
  function gunRack(L, len, C, B) {
    const n = max(3, Math.floor(len / 0.2)), p = (len - 0.1) / n;
    L.box(0, 0.02, 0.2, len, 1.5, 0.03, 0x5d4330); L.box(0, 0.17, 0.2, len, 0.05, 0.32, 0x6b4a30); L.box(0, 0.32, 0.25, len, 0.06, 0.02, 0x6b4a30); L.box(0, 0.12, 1.18, len, 0.05, 0.2, 0x6b4a30);
    for (const s of [-1, 1]) L.box(s * (len / 2 - 0.015), 0.17, 0.2, 0.03, 1.5, 0.32, 0x5d4330);
    for (let i = 0; i < n; i++) {
      const r = -len / 2 + 0.05 + (i + 0.5) * p, wood = i % 3 !== 1, st = wood ? 0x6e4526 : 0x1f2124, gm = 0x2b2e33;
      L.box(r, 0.17, 0.25, 0.04, 0.34, 0.12, st); L.box(r, 0.15, 0.57, 0.042, 0.1, 0.07, st); L.box(r, 0.14, 0.64, 0.045, 0.22, 0.075, gm);
      if (!wood) L.box(r, 0.225, 0.72, 0.03, 0.09, 0.14, 0x1f2124);
      L.box(r, 0.135, 0.88, 0.045, 0.24, 0.055, st); L.cyl(r, 0.13, 0.86, 0.022, wood ? 0.72 : 0.5, gm, { seg: 8 }); if (wood) L.cyl(r, 0.155, 0.86, 0.02, 0.58, gm, { seg: 8 });
    }
    L.box(0, 0.24, 0.8, len, 0.035, 0.02, C.steelD); L.box(len / 2 - 0.08, 0.26, 0.77, 0.07, 0.09, 0.04, 0xb98f3a);
    for (let i = 0; i < 3; i++) L.box(-len / 2 + 0.3 + i * 0.36, 0.14, 1.72, 0.3, 0.16, 0.22, i % 2 ? 0x4c5440 : 0x2a2d31);
    L.box(0, 0.14, 1.7, len, 0.03, 0.3, 0x5d4330);
    L.solid(-len / 2, 0, len / 2, 0.34, 0, 1.75);
  }
  /* THE COFFEE CORNER: a run of units with a sink under the window, the
     coffee machine always on, a microwave, the fridge at the end. */
  function kitchenette(L, len, look, C) {
    const fr = min(0.66, len - 1.0), cl = len - fr - 0.03, cr = -len / 2 + cl / 2, white = 0xe6e2d6, D = 0.58;
    L.box(cr, 0.29, 0.1, cl, 0.78, D - 0.04, white); L.box(cr, 0.27, 0, cl - 0.02, 0.1, D - 0.1, 0x2a2622); L.box(cr, D / 2 + 0.01, 0.88, cl + 0.02, 0.04, D + 0.02, look.top);
    const n = max(2, Math.round(cl / 0.45));
    for (let i = 0; i < n; i++) { const r = cr - cl / 2 + (i + 0.5) * cl / n; L.box(r, D - 0.02, 0.13, cl / n - 0.02, 0.72, 0.02, 0xf0ece0); L.box(r + cl / n * 0.32, D, 0.66, 0.02, 0.11, 0.02, C.chrome); }
    L.box(cr, 0.3, 0.916, 0.46, 0.008, 0.36, 0x8f959b); L.cyl(cr, 0.09, 0.92, 0.03, 0.22, C.chrome, { seg: 8 }); L.box(cr, 0.17, 1.13, 0.025, 0.025, 0.17, C.chrome);
    const m = -len / 2 + 0.26; L.box(m, 0.25, 0.92, 0.24, 0.36, 0.28, C.black); L.cyl(m, 0.33, 0.95, 0.13, 0.13, 0x3a2418, { seg: 12 }); L.box(m, 0.396, 1.2, 0.05, 0.02, 0.006, C.red, { glow: true });
    for (let i = 0; i < 3; i++) L.cyl(m + 0.2 + i * 0.09, 0.14, 0.92, 0.07, 0.09, [0xf0ede4, 0x3f6f8f, 0xb3544a][i], { seg: 10 });
    const fa = len / 2 - fr / 2; L.box(fa, 0.32, 0.04, fr - 0.04, 1.62, 0.62, 0xe9e9e4); L.box(fa, 0.635, 0.06, fr - 0.06, 0.98, 0.03, 0xf1f1ec); L.box(fa, 0.635, 1.06, fr - 0.06, 0.58, 0.03, 0xf1f1ec);
    for (const y of [0.62, 1.12]) L.box(fa - fr / 2 + 0.1, 0.665, y, 0.025, 0.34, 0.03, C.steelD); L.box(fa + 0.05, 0.653, 1.35, 0.16, 0.12, 0.003, 0xf7e6a0);
    L.box(fa, 0.3, 1.66, fr - 0.12, 0.27, 0.36, 0x2a2d31); L.box(fa - 0.05, 0.482, 1.7, fr - 0.32, 0.19, 0.006, 0x14161a);                        // the microwave on it
    L.solid(-len / 2, 0, len / 2 - fr, D + 0.02, 0, 0.92); L.solid(len / 2 - fr, 0, len / 2, 0.65, 0, 1.9);
  }

  if (CBZ.fitoutPlan) CBZ.fitoutPlan("lawoffice", build);
  CBZ.lawOffice = { plan: plan, planOf: planOf, onFaces: onFaces, hand: hand, install: install,
    // the pieces, for the city's precinct too (games/police.js): each takes a wall frame (r along the wall, f out of it, y over the floor)
    pieces: { COL: COL, PAINT: PAINT, deskThings: deskThings, lateralFiles: lateralFiles, caseBoard: caseBoard, booking: booking, extinguisher: extinguisher, gunRack: gunRack, dispatch: dispatch } };
})();
