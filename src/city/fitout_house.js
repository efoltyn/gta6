/* ============================================================
   city/fitout_house.js — HOW A HOUSE IS LIVED IN: the "house" fit-out.

   city/house_plan.js decides what a house IS (its rooms, its walls and
   doors, its stair) and builds the part of it the world needs all the time.
   This is everything else, built only while you are at the house and freed
   when you leave (city/fitout.js): the floors, the ceilings, paint on every
   wall, casings round every doorway, linings and a stool in every window
   and curtains or a blind over it, and each room as the room it is:

     hall      a runner, a console under a mirror, coats on a rail, shoes
     living    a sofa under the window facing the television on the hall
               wall, a coffee table on a rug, an armchair, a bookcase, a
               floor lamp, a plant; a fireplace in a house with money
     kitchen   the fitted run a flat has (city/fitout_plans.js's, the same
               carcasses, sink, hob, hood and fridge) on the hall wall, and a
               table by the window
     dining    a table for six under a pendant, a sideboard
     study     a desk at the window, bookcases, a reading chair
     bedroom   the bed's head on the outside wall with a bedside table and a
               lamp each side, a chest of drawers, a wardrobe in the closet
               nook, a rug at the foot
     bathroom  tiled: a bath with a screen and a shower over it, a WC, a
               vanity under a mirror cabinet, a towel rail, a mat
     the stair its strings, its balusters and handrail, a cupboard under it,
               the balustrade round the well upstairs

   A building of rooms (house_plan.js lodging) adds: the corridor (a runner,
   lights, numbers by the doors), the office (a counter in its hatch with a
   bell and the register, the key board, the clerk's desk), the room to let
   (the bed with its head on the wall behind the shower room, a TV on a
   dresser at its foot, a table at the window, the wardrobe in the entry),
   the shower room, the flophouse cubicle, bunk rooms (real bunks on four
   posts with a ladder and a guard rail), the mess, a flat's lobby and its
   living room with the kitchen on the corridor wall.

   WHO LIVES HERE decides the finish (plan.tier, from the neighbourhood's
   own wealth): vinyl and carpet, a small sofa, a blind and a bare bulb in a
   poor street; oak, curtains and shaded lights in an ordinary one; parquet
   and marble, a fireplace, long curtains and more of everything in a rich
   one.

   Every piece is the game's one furniture kit (CBZ.furnish through B.furn),
   so a chair is a chair you can sit in and a bed is a bed you can sleep in.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.fitoutPlan || !CBZ.fitoutProps) return;
  const FP = CBZ.fitoutProps;
  const PW = (CBZ.cityHouse && CBZ.cityHouse.PW) || 0.14;

  function H(a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function shade(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0)), g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0)), b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }

  const TIERS = {
    poor: { floor: "vinyl", floorTint: 0xd6cbb8, bed: "carpet", bedTint: 0x8f8a80, wet: "vinyl", wetTint: 0xc9cec9, kitchen: "vinyl", kitTint: 0xc9cec9,
            trim: 0xe4dfd3, paintK: 0.93, sofa: 1.7, tv: 1.0, bedW: 1.4, light: "bulb", curtain: "blind" },
    mid:  { floor: "wood", floorTint: 0xffffff, bed: "wood", bedTint: 0xffffff, wet: "tile", wetTint: 0xffffff, kitchen: "tile", kitTint: 0xe8e4dc,
            trim: 0xf2efe8, paintK: 1, sofa: 2.1, tv: 1.5, bedW: 1.6, light: "dome", curtain: "curtain" },
    rich: { floor: "parquet", floorTint: 0xffffff, bed: "wood", bedTint: 0xefe0ca, wet: "marble", wetTint: 0xffffff, kitchen: "marble", kitTint: 0xf2efe9,
            trim: 0xf7f4ee, paintK: 1.02, sofa: 2.5, tv: 2.0, bedW: 1.8, light: "pendant", curtain: "drape" },
  };
  const PAINTS = [0xeee8dc, 0xe6ddd0, 0xdfe5dc, 0xd9e1e8, 0xe9e2d6, 0xefe7e1, 0xdcd4c8];
  const BEDPAINT = [0xd9e1e8, 0xdfe5dc, 0xe8dcd4, 0xe3dbe6, 0xe6ddd0, 0xd6dccf];
  const BOOKS = [0x7b2f2a, 0x2f4a6b, 0x3d5a3a, 0xc9b98f, 0x5b3a5e, 0x2a2a2e, 0xa8672f, 0xd9d2c0];
  const OPP = { front: "back", back: "front", lo: "hi", hi: "lo" };

  CBZ.fitoutPlan("house", function (B) {
    const info = B.info || {}, plan = info.house;
    if (!plan || !plan.F) return;
    const k = info.floor | 0, fl = plan.floors[k];
    if (!fl) return;
    const F = plan.F, fy = B.fy, y0 = B.y0, ceil = B.ceil;
    const T = TIERS[plan.tier] || TIERS.mid;
    const G = FP.frame(F.U);                              // the same frame, as the flat's parts take it
    const salt = Math.round(plan.ox * 3.1 + plan.oz * 7.7) + k * 13;
    const pick = function (arr, s) { return arr[(H(plan.ox + s, plan.oz - s * 0.7, 0x7E50 + s) * arr.length) | 0]; };
    const look = { paint: shade(pick(PAINTS, 1), T.paintK), accent: pick(FP.ACCENT, 2), sofa: pick(FP.SOFA, 3), linen: pick(FP.LINEN, 4),
      rug: pick(FP.RUG, 5), wood: pick(FP.WOOD, 6), curtain: pick([0xd8cfc0, 0x6a7a8a, 0x8a5a4a, 0xe8e4dc, 0x4a5a4a, 0x7a6a8a], 7) };
    const WHITE = 0xf2f0ea, TRIM = T.trim, CHROME = 0xc9cdd1, PORC = 0xf4f4f2;
    // (nobody else lives where he does, by deed or by the week, nor where somebody is waiting for a tenant: city/landlady.js)
    const own0 = plan.lot && plan.lot.building && plan.lot.building.home, owned = !!(plan.lot && (CBZ.cityHomeLives ? CBZ.cityHomeLives(plan.lot) : CBZ.cityOwnsLot && CBZ.cityOwnsLot(plan.lot)) || own0 && own0.vacant);
    const HH = plan.use === "house" && !info.unit ? CBZ.household : null, isUp = function () { return HH.up(B.ox, B.oz); }, isAbed = function () { return HH.asleep(B.ox, B.oz); };
    /* THEY LIVE HERE: break in and one of them has something to say about it
       (city/fitout_plans.js, the tenant's ladder, shared by the whole house).
       One householder in four keeps a pistol, as in the flats; it is the same
       person on the sofa and in the big bed. */
    const D0 = F.U && F.U.door, folk = !HH || !D0 ? null : plan._folk || (plan._folk = {
      house: true, id: "house:" + B.ox + "," + B.oz, door: null, warned: false,
      x0: B.ox + F.ix0, x1: B.ox + F.ix1, z0: B.oz + F.iz0, z1: B.oz + F.iz1, y: B.y0 - (fl.y - plan.floors[0].y), tall: plan.floors[plan.floors.length - 1].ceil - plan.floors[0].y,
      dx: B.ox + D0.x, dz: B.oz + D0.z, inX: F.U.inX, inZ: F.U.inZ,
      mine: function () { return !!(plan.lot && (CBZ.cityHomeKey && CBZ.cityHomeKey(plan.lot) || CBZ.nightSight && CBZ.nightSight.yours && CBZ.nightSight.yours(plan.lot))); },
    });
    const fy0 = +(B.b && B.b.frameYaw) || 0;
    if (folk && fy0 && !folk.yaw) {                      // its street lies crooked: so does its door
      const c = Math.cos(fy0), s = Math.sin(fy0), dx = folk.dx - B.ox, dz = folk.dz - B.oz, nx = folk.inX, nz = folk.inZ;
      folk.yaw = fy0; folk.cx = B.ox; folk.cz = B.oz; folk.dx = B.ox + dx * c + dz * s; folk.dz = B.oz - dx * s + dz * c; folk.inX = nx * c + nz * s; folk.inZ = -nx * s + nz * c;
    }
    const after = folk && FP.tenantIn ? function (ped) { FP.tenantIn(ped, folk); } : null;
    const gun = !!folk && H(Math.round(B.ox * 3.1 + B.oz * 7.7), 37, 0x60A) < 0.25;
    // (who they are is the house's, and where they are in it is the clock's: city/residents.js, city/fitout_plans.js folk)
    const RS = CBZ.residents, HM = folk && RS && !owned ? RS.of(B.ox, B.oz).filter(function (h) { return h.kind === "house"; })[0] : null; if (HM) folk.id = HM.id;
    const table = plan._table || (plan._table = {}), PP = HM && FP.folk ? plan._people || (plan._people = FP.folk(HM, folk, { armed: gun, table: function (i) { const L = table.live && table.live(); return !!(L && L[seatNo(i)]); } })) : null;
    const seatNo = function (i) { return i >= 10 ? HM.n + i - 10 : i; };
    const holder = function () { return gun ? { resident: true, armed: true, weapon: "Pistol" } : { resident: true }; };
    /* A HOUSE OF ROOMS: a bunkhouse, small flats. Whoever sleeps in this bed is written down by the room (city/residents.js
       roomId); at home and up he stands in it. True: somebody has it, asleep, up or out just now. */
    const roomer = function (r, j, bed, at0, face) {
      if (!RS || !RS.roomId || !FP.folk || owned || !bed) return false; if (!j) r._stood = null; const h = RS.byId(RS.roomId("bunk", B.ox, B.oz, k, fl.rooms.indexOf(r) + (j ? "." + j : ""))); if (!h) return false;
      const L = loc(r), c = { x: B.ox + (L.x0 + L.x1) / 2, z: B.oz + (L.z0 + L.z1) / 2 }, home = { room: true, id: h.id, door: null, warned: false, x0: B.ox + L.x0, x1: B.ox + L.x1, z0: B.oz + L.z0, z1: B.oz + L.z1, y: y0, dx: c.x, dz: c.z, inX: F.U && F.U.inX || 0, inZ: F.U && F.U.inZ || 1, yaw: fy0, cx: B.ox, cz: B.oz };
      const Q = FP.folk(h, home, {}); B.person(Q.spec(0, "bed", { x: at0.x, z: at0.z, face: face, bed: bed }));
      for (const o of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8], [1.3, 0.6], [-1.3, -0.6]]) { const p = F.P((r.d0 + r.d1) / 2 + o[0], (r.t0 + r.t1) / 2 + o[1]); if (!B.clear(p.x, p.z, 0.35) || (r._stood || []).some(function (q) { return Math.hypot(q.x - p.x, q.z - p.z) < 0.8; })) continue; (r._stood || (r._stood = [])).push(p); B.person(Q.spec(0, "up", { x: p.x, z: p.z, face: j ? 1.4 : -0.6 })); break; }
      return true;
    };
    // the beds that are left are the children's, room by room; in a house without a big bedroom the grown ones come first
    const nextBed = function (r) { const m = plan._beds || (plan._beds = new Map()), had = m.get(r); if (had != null) return had; const big = plan.floors.some(function (f) { return (f.rooms || []).some(function (q) { return q.master; }); }), L = []; if (!big) for (let i = 0; i < HM.n; i++) L.push(i); for (let i = 0; i < PP.kids; i++) L.push(10 + i); const v = L[m.size]; m.set(r, v == null ? -1 : v); return m.get(r); };
    // a table with a chair for each of them: that is where they eat (the dining room's before the kitchen's)
    const atTable = function (tb, best) {
      const S = tb && tb.piece && tb.piece.seats; if (!PP || !S || !S[0] || !S[0].rec || table.best && !best && table.live && table.live()) return;
      table.best = !!best; const recs = S.filter(function (q) { return q && q.rec; }); table.live = function () { return CBZ.propSeats && CBZ.propSeats.indexOf(recs[0].rec) >= 0 ? recs : null; };
      for (let q = 0; q < HM.n + PP.kids; q++) { const i = q < HM.n ? q : 10 + q - HM.n, c = recs[q]; if (c) B.person(PP.spec(i, "eat", { x: c.x - B.ox, z: c.z - B.oz, face: c.face, seat: c.rec })); }
    };
    const nn = F.alongX ? F.nz : F.nx;                    // the d axis's sign on its building-local axis

    // ---- boxes in the frame ---------------------------------------------------
    const hb = function (d, y, t, sd, h, st, col, o) { const p = F.P(d, t); return B.box(p.x, y, p.z, F.alongX ? st : sd, h, F.alongX ? sd : st, col, o); };
    const loc = function (r) { return F.R(r.d0, r.d1, r.t0, r.t1); };
    // the building-local face bit (B.box o.faces) of a frame direction
    const bit = function (dd, dt) {
      const vx = F.nx * dd + (F.alongX ? dt : 0), vz = F.nz * dd + (F.alongX ? 0 : dt);
      return vx > 0.5 ? 1 : vx < -0.5 ? 2 : vz > 0.5 ? 16 : 32;
    };
    // a room's wall: its face in the frame, the way into the room, its span
    const wallOf = function (r, w) {
      if (w === "front") return { d: r.d0, dd: 1, dt: 0, lo: r.t0, hi: r.t1, deep: r.d1 - r.d0 };
      if (w === "back") return { d: r.d1, dd: -1, dt: 0, lo: r.t0, hi: r.t1, deep: r.d1 - r.d0 };
      if (w === "lo") return { t: r.t0, dd: 0, dt: 1, lo: r.d0, hi: r.d1, deep: r.t1 - r.t0 };
      return { t: r.t1, dd: 0, dt: -1, lo: r.d0, hi: r.d1, deep: r.t1 - r.t0 };
    };
    // (d, t) of the point `a` along wall w of room r, `off` into the room
    const at = function (r, w, a, off) {
      const W = wallOf(r, w);
      return W.d != null ? { d: W.d + W.dd * off, t: a } : { d: a, t: W.t + W.dt * off };
    };
    // a box on a wall: centre `a` along it, `off` off it, `la` long, `lo` across
    const rw = function (r, w, a, y, off, la, h, lo, col, o) {
      const p = at(r, w, a, off);
      return (w === "front" || w === "back") ? hb(p.d, y, p.t, lo, h, la, col, o) : hb(p.d, y, p.t, la, h, lo, col, o);
    };
    // the coordinate along walls square to `from`, x metres in from it
    const inFrom = function (r, from, x) {
      return from === "front" ? r.d0 + x : from === "back" ? r.d1 - x : from === "lo" ? r.t0 + x : r.t1 - x;
    };
    const yawOf = function (w) { const W = wallOf({ d0: 0, d1: 1, t0: 0, t1: 1 }, w); return F.yaw(W.dd, W.dt); };
    const winsOn = function (r, w, ext) {
      if (!ext && !r.ext[w]) return [];
      const W = wallOf(r, w);
      return plan.wins.filter(function (q) { return q.wall === w && q.k === k && q.a1 > W.lo + 0.02 && q.a0 < W.hi - 0.02; });
    };
    // a frame for the flat's parts whose d runs along building-local (ux, uz) from p
    const subFrame = function (p, ux, uz, r) {
      const R = loc(r);
      return FP.frame({ x0: R.x0, x1: R.x1, z0: R.z0, z1: R.z1, door: { x: p.x, z: p.z }, inX: ux, inZ: uz, alongX: Math.abs(uz) > 0.5, floor: k, n: salt & 255, id: "h" });
    };
    const dirL = function (dd, dt) { return { x: F.nx * dd + (F.alongX ? dt : 0), z: F.nz * dd + (F.alongX ? 0 : dt) }; };

    // ---- what a room keeps clear, and what stands where ------------------------
    const prep = function (r) {
      r._keep = [];
      for (const dr of r.doors) {
        // (a room to let is small: its door's leaf, hung to fold back on the
        // shower room's wall, needs only its own swing)
        const hw = dr.w / 2 + (dr.leaf ? 0.15 : 0.04), reach = r.type === "guest" ? dr.w + 0.04 : Math.max(1.05, dr.leaf ? dr.w + 0.15 : 1.0);
        if (dr.wall === "front") r._keep.push({ d0: r.d0, d1: r.d0 + reach, t0: dr.a - hw, t1: dr.a + hw, door: true });
        else if (dr.wall === "back") r._keep.push({ d0: r.d1 - reach, d1: r.d1, t0: dr.a - hw, t1: dr.a + hw, door: true });
        else if (dr.wall === "lo") r._keep.push({ d0: dr.a - hw, d1: dr.a + hw, t0: r.t0, t1: r.t0 + reach, door: true });
        else if (dr.wall === "hi") r._keep.push({ d0: dr.a - hw, d1: dr.a + hw, t0: r.t1 - reach, t1: r.t1, door: true });
      }
      // the passage that crosses the hall is a way, not a place for a sideboard: one stood half a
      // metre into it, and a bungalow lost its living room and a bedroom behind the 60 cm left
      if (r.cor) r._keep.push({ d0: r.cor.d0, d1: r.cor.d1, t0: Math.min(r.cor.t0, r.t0), t1: Math.max(r.cor.t1, r.t1), way: true });
      // the back door's own floor
      if (k === 0) for (const q of plan.wins) if (q.out && r.ext[q.wall] && q.wall === "back" && q.a1 > r.t0 && q.a0 < r.t1) r._keep.push({ d0: r.d1 - 1.15, d1: r.d1, t0: Math.max(r.t0, q.a0 - 0.05), t1: Math.min(r.t1, q.a1 + 0.05), door: true });
      // the street door's own floor: nothing stands in the way in
      if (k === 0 && r.ext.front && r.t0 < 0.8 && r.t1 > -0.8) r._keep.push({ d0: 0, d1: 1.5, t0: -1.05, t1: 1.05, way: true });
      // the owner's fixtures have their places (city/realestate.js)
      for (const nm in plan.spots) {
        const sp = plan.spots[nm];
        if (!sp || sp.room !== r) continue;
        const len = nm === "rack" ? 1.6 : nm === "wardrobe" ? 1.3 : 0.8, deep = nm === "rack" ? 0.36 : 0.66;
        // (against a wall at constant d the piece is long in t, and the other way round)
        const halfD = sp.fd ? deep / 2 + 0.3 : len / 2, halfT = sp.fd ? len / 2 : deep / 2 + 0.3;
        r._keep.push({ d0: sp.d - halfD, d1: sp.d + halfD, t0: sp.t - halfT, t1: sp.t + halfT, spot: nm });
      }
    };
    const hit = function (a, c) { return a.d1 > c.d0 + 0.01 && a.d0 < c.d1 - 0.01 && a.t1 > c.t0 + 0.01 && a.t0 < c.t1 - 0.01; };
    const free = function (r, R) {
      const inMain = R.d0 >= r.d0 - 0.01 && R.d1 <= r.d1 + 0.01 && R.t0 >= r.t0 - 0.01 && R.t1 <= r.t1 + 0.01;
      const a = r.alc;
      const inAlc = a && R.d0 >= a.d0 - 0.01 && R.d1 <= a.d1 + 0.01 && R.t0 >= a.t0 - 0.01 && R.t1 <= a.t1 + 0.01;
      if (!inMain && !inAlc) return false;
      for (const q of r._keep) if (hit(R, q)) return false;
      return true;
    };
    /* DOES THE ROOM STAY ONE ROOM with a piece standing on R? A table with
       chairs round it is 2.2 m across; in the middle of a kitchen 3.1 m wide
       it left 0.4 m on either side, and the back half of the ground floor of
       a terrace was behind it. The floor a body's middle can stand on (0.41
       off the walls and off what stands here; a door's floor and a passage
       are floor), walked from the doors: how many square metres of it are
       cut off by R. The room as it stands is walked once per piece. */
    const SC = 0.16, SB = 0.41;
    const roomGrid = function (r) {
      if (r._sg && r._sg.n === r._keep.length) return r._sg;
      const A = r.alc, U = A ? { d0: Math.min(r.d0, A.d0), d1: Math.max(r.d1, A.d1), t0: Math.min(r.t0, A.t0), t1: Math.max(r.t1, A.t1) } : r;
      const nd = Math.floor((U.d1 - U.d0 - 2 * SB) / SC) + 1, nt = Math.floor((U.t1 - U.t0 - 2 * SB) / SC) + 1;
      const S = (r._sg = { n: r._keep.length, d0: U.d0, t0: U.t0, nd: nd, nt: nt, G: null, seeds: [] });
      if (nd < 2 || nt < 2) return S;
      const G = (S.G = new Uint8Array(nd * nt));
      if (A) {      // (an L: what is in neither part is wall; the two are one floor where they meet)
        const inn = function (q, d, t, e) { return d > q.d0 + e && d < q.d1 - e && t > q.t0 + e && t < q.t1 - e; };
        const a0 = Math.max(r.d0, A.d0), a1 = Math.min(r.d1, A.d1), b0 = Math.max(r.t0, A.t0), b1 = Math.min(r.t1, A.t1), byD = a1 - a0 < b1 - b0;
        const J = byD ? { d0: Math.min(a0, a1) - SB - 0.1, d1: Math.max(a0, a1) + SB + 0.1, t0: b0 + SB, t1: b1 - SB } : { d0: a0 + SB, d1: a1 - SB, t0: Math.min(b0, b1) - SB - 0.1, t1: Math.max(b0, b1) + SB + 0.1 };
        for (let i = 0; i < nd; i++) for (let j = 0; j < nt; j++) {
          const d = U.d0 + SB + i * SC, t = U.t0 + SB + j * SC;
          if (!inn(r, d, t, SB - 0.01) && !inn(A, d, t, SB - 0.01) && !inn(J, d, t, -0.01)) G[i * nt + j] = 1;
        }
      }
      for (const q of r._keep) if (!q.door && !q.way) gridLay(S, q, 1);
      for (const q of r._keep) if (q.door) {
        const i = clamp(Math.round(((q.d0 + q.d1) / 2 - U.d0 - SB) / SC), 0, nd - 1), j = clamp(Math.round(((q.t0 + q.t1) / 2 - U.t0 - SB) / SC), 0, nt - 1);
        if (!G[i * nt + j]) S.seeds.push(i * nt + j);
      }
      if (S.seeds.length) gridWalk(S, S.seeds, 1, 4);
      else {      // (a room whose doors are elsewhere: its largest piece of floor)
        let best = 0, at0 = -1;
        for (let c = 0; c < G.length; c++) if (!(G[c] & 9)) { const n = gridWalk(S, [c], 1, 8); if (n > best) { best = n; at0 = c; } }
        if (at0 >= 0) { S.seeds.push(at0); gridWalk(S, S.seeds, 1, 4); }
      }
      return S;
    };
    const gridLay = function (S, q, v) {
      const i0 = Math.max(0, Math.ceil((q.d0 - S.d0 - 2 * SB) / SC)), i1 = Math.min(S.nd - 1, Math.floor((q.d1 - S.d0) / SC));
      const j0 = Math.max(0, Math.ceil((q.t0 - S.t0 - 2 * SB) / SC)), j1 = Math.min(S.nt - 1, Math.floor((q.t1 - S.t0) / SC));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) S.G[i * S.nt + j] |= v;
    };
    const gridWalk = function (S, from, bar, mark) {
      const G = S.G, nt = S.nt, nd = S.nd, no = bar | mark, Q = []; let n = 0;
      for (const c of from) if (!(G[c] & no)) { G[c] |= mark; Q.push(c); }
      while (Q.length) {
        const c = Q.pop(), i = (c / nt) | 0, j = c - i * nt; n++;
        if (i > 0 && !(G[c - nt] & no)) { G[c - nt] |= mark; Q.push(c - nt); }
        if (i < nd - 1 && !(G[c + nt] & no)) { G[c + nt] |= mark; Q.push(c + nt); }
        if (j > 0 && !(G[c - 1] & no)) { G[c - 1] |= mark; Q.push(c - 1); }
        if (j < nt - 1 && !(G[c + 1] & no)) { G[c + 1] |= mark; Q.push(c + 1); }
      }
      return n;
    };
    const cutOff = function (r, R, R2) {
      const S = roomGrid(r), G = S.G;
      if (!G || !S.seeds.length) return 0;
      for (let c = 0; c < G.length; c++) G[c] &= 5;
      gridLay(S, R, 2); if (R2) gridLay(S, R2, 2);
      const from = S.seeds.find(function (c) { return !(G[c] & 2); });
      if (from != null) gridWalk(S, [from], 3, 16);
      let lost = 0;
      for (let c = 0; c < G.length; c++) if ((G[c] & 4) && !(G[c] & 18)) lost++;
      return lost * SC * SC;
    };
    const splits = function (r, R) { return cutOff(r, R) > 0.5; };
    /* a piece `len` along wall w, `deep` off it, with `front` of floor kept
       before it: slid along the wall from `pref` until it is clear and cuts
       no floor off. Where every place cuts some off, a bed or a sofa takes
       the one that cuts least (not while r._whole: another wall is asked
       first) and a small piece is left out. Returns
       { d, t (its centre), yaw (facing the room), a, R } or null. */
    const put = function (r, w, pref, len, deep, front, o) {
      o = o || {};
      const W = wallOf(r, w), gap = o.gap == null ? 0.02 : o.gap;
      const lo = W.lo + len / 2 + 0.04, hi = W.hi - len / 2 - 0.04;
      if (hi < lo - 1e-6) return null;
      const wins = o.noWin ? winsOn(r, w) : null;
      const span = Math.max(hi - lo, 0);
      const start = clamp(pref == null ? (lo + hi) / 2 : pref, lo, hi);
      // (o.chair: what is sat at has its chair out on the floor before it, 0.7 past its edge)
      const seatAt = function (T) {
        const c = at(r, w, T.a, gap + deep + 0.36);
        return { d0: c.d - 0.34, d1: c.d + 0.34, t0: c.t - 0.34, t1: c.t + 0.34 };
      };
      const stand = function (T) {
        r._keep.push(T.body);
        if (o.chair) r._keep.push(seatAt(T));
        const p = F.P(T.c.d, T.c.t);
        return { d: T.c.d, t: T.c.t, x: p.x, z: p.z, yaw: F.yaw(W.dd, W.dt), a: T.a, wall: w, dd: W.dd, dt: W.dt, R: T.body };
      };
      let least = null, leastA = 1e9, tries = 0;
      for (let s = 0; s <= span + 0.01 && tries < 24; s += 0.1) {
        for (const a of (s ? [start - s, start + s] : [start])) {
          if (a < lo - 1e-6 || a > hi + 1e-6) continue;
          if (wins && wins.some(function (q) { return q.a1 > a - len / 2 - 0.05 && q.a0 < a + len / 2 + 0.05 && q.y0 - y0 < (o.tall || 2.0); })) continue;
          const c = at(r, w, a, gap + deep / 2), e = at(r, w, a, gap + deep + front);
          const R = W.d != null
            ? { d0: Math.min(W.d, e.d), d1: Math.max(W.d, e.d), t0: a - len / 2, t1: a + len / 2 }
            : { d0: a - len / 2, d1: a + len / 2, t0: Math.min(W.t, e.t), t1: Math.max(W.t, e.t) };
          if (!free(r, R)) continue;
          const body = W.d != null
            ? { d0: Math.min(W.d, c.d + W.dd * deep / 2), d1: Math.max(W.d, c.d + W.dd * deep / 2), t0: a - len / 2, t1: a + len / 2 }
            : { d0: a - len / 2, d1: a + len / 2, t0: Math.min(W.t, c.t + W.dt * deep / 2), t1: Math.max(W.t, c.t + W.dt * deep / 2) };
          // (once it is about the way round it, a step of 0.3 will do)
          if (least && Math.round(s * 10) % 3) continue;
          tries++;
          const T = { c: c, a: a, body: body }, off = cutOff(r, body, o.chair ? seatAt(T) : null);
          if (off <= 0.5) return stand(T);
          if (off < leastA) { leastA = off; least = T; }
        }
      }
      return least && !r._whole && (deep > 1.9 || (deep > 0.8 && len >= 1.5) || leastA < 0.9) ? stand(least) : null;
    };
    const kit = function (name, P, o) { return P ? B.furn(name, P.x, P.z, o && o.yaw != null ? o.yaw : P.yaw, o) : null; };
    const lightAt = function (r, d, t, o) {
      const p = F.P(d, t);
      B.light(p.x, p.z, Object.assign({ kind: T.light, drop: 0.5, r: 4.6, i: 0.6, rect: loc(r), shade: look.accent }, o || {}));
    };
    // Frontier's town seats and estates lay a smaller field on the border
    // of the same rug. Separate their top faces so they cannot fight.
    let lastRug = null;
    const rug = function (d, t, sd, st, col) {
      const inset = lastRug && lastRug.d === d && lastRug.t === t && sd <= lastRug.sd && st <= lastRug.st;
      const lift = inset ? lastRug.lift + 0.003 : 0;
      hb(d, fy + 0.006 + lift, t, sd, 0.012, st, col, { faces: 4 });
      lastRug = { d, t, sd, st, lift };
    };
    const art = function (r, w, a, y, wide, high, col) {
      if (winsOn(r, w).some(function (q) { return q.a1 > a - wide / 2 - 0.04 && q.a0 < a + wide / 2 + 0.04; })) return;        // (no print hangs across a window)
      rw(r, w, a, y, 0.015, wide, high, 0.03, 0x1d1b19);
      rw(r, w, a, y, 0.032, wide - 0.08, high - 0.08, 0.004, 0xf2eee6);
      rw(r, w, a, y, 0.036, wide - 0.2, high - 0.2, 0.004, col);
    };
    // a timber bookcase with its books, `len` along the wall
    const bookcase = function (r, P, len, hgt) {
      if (!P) return;
      const w = P.wall, deep = 0.32, col = look.wood;
      rw(r, w, P.a, fy + hgt / 2, 0.02 + 0.012, len, hgt, 0.02, shade(col, 0.8));                       // back
      for (const e of [-1, 1]) rw(r, w, P.a + e * (len / 2 - 0.015), fy + hgt / 2, 0.02 + deep / 2, 0.03, hgt, deep, col);
      const n = Math.max(3, Math.round(hgt / 0.38));
      for (let i = 0; i <= n; i++) {
        const yy = fy + 0.04 + (hgt - 0.08) * i / n;
        rw(r, w, P.a, yy, 0.02 + deep / 2, len - 0.06, 0.03, deep - 0.02, col);
        if (i === n) break;
        let x = -len / 2 + 0.06, q = 0;
        while (x < len / 2 - 0.1 && q < 30) {
          const hh = H(P.a + x * 7.1, i * 3.3 + P.d, 0x5b0 + q), bw = 0.028 + hh * 0.04, bh = Math.min((hgt - 0.08) / n - 0.06, 0.2 + H(x, i, 0x5b7 + q) * 0.1);
          if (H(x * 13.7, i + P.t, 0x5c1 + q) < 0.14) { x += 0.09; q++; continue; }
          rw(r, w, P.a + x + bw / 2, yy + 0.015 + bh / 2, 0.02 + deep / 2 + 0.02, bw, bh, deep - 0.1, BOOKS[(H(x * 3.1, i - P.d, 0x5c9 + q) * BOOKS.length) | 0]);
          x += bw + 0.004; q++;
        }
      }
      const R = F.R(P.R.d0, P.R.d1, P.R.t0, P.R.t1);
      B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + hgt);
    };

    // ---- 1. FLOORS, CEILING ------------------------------------------------------
    const WET = { bath: 1, wc: 1, ensuite: 1 };
    const floorOf = function (r) {
      if (r.floor) return r.floor;                         // (a room of a house drawn by hand says its own)
      if (WET[r.type]) return [T.wet, T.wetTint, 0.6];
      if (r.type === "kitchen" || r.type === "mess") return [T.kitchen, T.kitTint, 0.6];
      if (r.type === "bed" || r.type === "dress" || r.type === "store" || r.type === "guest" || r.type === "cubicle" || r.type === "bunks") return [T.bed, T.bedTint, 1.0];
      if (r.type === "corridor" && plan.use === "inn") return ["carpet", 0x7a6a72, 1.0];
      if (r.type === "corridor" && plan.use === "flats" && k === 0) return ["terrazzo", 0xf6f3ec, 1.0];
      if (r.type === "foyer") return [plan.tier === "poor" ? T.floor : T.wet, plan.tier === "poor" ? T.floorTint : T.wetTint, 0.8];
      return [T.floor, T.floorTint, 1.0];
    };
    /* (the ceiling is laid room by room like the floor: each room's lights are
       baked into its own surfaces only, and one sheet over the whole house
       took a saw-tooth of lit and unlit triangles along every wall it crossed) */
    const planeR = function (R, f) {
      if (!(R.x1 - R.x0 > 0.02 && R.z1 - R.z0 > 0.02)) return;
      B.plane(R.x0, R.z0, R.x1, R.z1, fy, f[0], f[1], { cell: f[2] });
      B.plane(R.x0 - PW / 2, R.z0 - PW / 2, R.x1 + PW / 2, R.z1 + PW / 2, ceil - 0.01, "plaster", 0xf6f4f0, { down: true, cell: 1.2 });
    };
    for (const r of fl.rooms) {
      const f = floorOf(r);
      planeR(loc(r), f);
      if (r.alc) planeR(loc(r.alc), f);
      if (r.cor) {
        if (r.cor.t0 < r.t0) planeR(F.R(r.cor.d0, r.cor.d1, r.cor.t0, r.t0), f);
        if (r.cor.t1 > r.t1) planeR(F.R(r.cor.d0, r.cor.d1, r.t1, r.cor.t1), f);
      }
    }

    // ---- 2. THE PARTITIONS: paint on both faces, a casing round each doorway ----
    const roomAt = function (d, t) {
      const inR = function (q) { return q && d > q.d0 && d < q.d1 && t > q.t0 && t < q.t1; };
      for (const r of fl.rooms) if (inR(r) || inR(r.alc) || inR(r.cor)) return r;
      return null;
    };
    const paintOf = function (r) {
      if (!r) return look.paint;
      if (r._paint != null) return r._paint;
      let p = look.paint;
      if (r.paint != null) return (r._paint = r.paint);
      if (r.type === "bed") p = shade(BEDPAINT[(H(plan.ox + r.t0 * 3, plan.oz + r.d0 * 5 + k, 0x9A1) * BEDPAINT.length) | 0], T.paintK);
      else if (r.type === "study") p = shade(look.accent, 1.18);
      else if (r.type === "kitchen") p = shade(0xf0ede4, T.paintK);
      else if (r.type === "dining") p = shade(look.paint, 0.96);
      r._paint = p;
      return p;
    };
    const cuts = [];
    for (const r of fl.rooms) for (const q of [r, r.alc, r.cor]) if (q) { const R = loc(q); cuts.push(R); }
    for (const L of fl.local || []) {
      const runX = L.axis === "x";
      const pts = [L.from, L.to];
      for (const R of cuts) for (const v of (runX ? [R.x0, R.x1] : [R.z0, R.z1])) if (v > L.from + 0.06 && v < L.to - 0.06) pts.push(v);
      pts.sort(function (a, c) { return a - c; });
      for (const side of [1, -1]) {
        const face = L.at + side * PW / 2;
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i], c = pts[i + 1];
          if (c - a < 0.06) continue;
          const m = (a + c) / 2, px = runX ? m : face + side * 0.2, pz = runX ? face + side * 0.2 : m;
          const r = roomAt(F.dOf(px, pz), F.tOf(px, pz));
          if (!r) continue;
          const gaps = L.gaps.filter(function (g) { return g.c + g.w / 2 > a && g.c - g.w / 2 < c; }).map(function (g) { return { c: g.c, w: g.w, h: g.h }; });
          if (WET[r.type]) B.skin(L.axis, face, a, c, side, { mat: "subway", tint: 0xffffff, gaps: gaps, noSkirt: true });
          else B.skin(L.axis, face, a, c, side, { tint: paintOf(r), gaps: gaps, skirt: TRIM });
        }
      }
      for (const g of L.gaps) {
        const g0 = g.c - g.w / 2, g1 = g.c + g.w / 2, ch = g.h;
        // the threshold: a board across the wall's thickness, between two floors
        if (runX) B.box(g.c, fy + 0.002, L.at, g.w, 0.012, PW + 0.02, shade(look.wood, 1.05), { faces: 4 });
        else B.box(L.at, fy + 0.002, g.c, PW + 0.02, 0.012, g.w, shade(look.wood, 1.05), { faces: 4 });
        if (runX) {
          B.box(g0 - 0.03, y0 + ch / 2, L.at, 0.06, ch, PW + 0.05, TRIM);
          B.box(g1 + 0.03, y0 + ch / 2, L.at, 0.06, ch, PW + 0.05, TRIM);
          B.box(g.c, y0 + ch + 0.03, L.at, g.w + 0.12, 0.06, PW + 0.05, TRIM);
        } else {
          B.box(L.at, y0 + ch / 2, g0 - 0.03, PW + 0.05, ch, 0.06, TRIM);
          B.box(L.at, y0 + ch / 2, g1 + 0.03, PW + 0.05, ch, 0.06, TRIM);
          B.box(L.at, y0 + ch + 0.03, g.c, PW + 0.05, 0.06, g.w + 0.12, TRIM);
        }
      }
    }

    // ---- 3. THE SHELL'S WALLS: plaster cut round the windows, their linings ----
    const FO = CBZ.facadeOpenings;
    const doorTop = 2.27 + (/townhouse|lobby|office/.test(String(B.b.doorKind || "")) ? 0.5 : 0);
    const extWall = function (r, w, lo, hi) {
      const W = wallOf(r, w), paint = paintOf(r), wet = !!WET[r.type];
      const holes = plan.wins.filter(function (q) { return q.wall === w && q.k === k && q.a1 > lo && q.a0 < hi; })
        .map(function (q) { return { a0: q.a0, a1: q.a1, y0: q.y0, y1: q.y1 }; });
      if (w === "front" && k === 0 && lo < 0.8 && hi > -0.8) holes.push({ a0: -0.82, a1: 0.82, y0: -1, y1: doorTop });
      const wayOut = plan.wins.filter(function (q) { return q.out && q.wall === w && q.k === k && q.a1 > lo && q.a0 < hi; })[0];      // (the back door)
      const rects = FO && FO.solidRects ? FO.solidRects(lo, hi, fy, ceil, holes, 0.003) : [[lo, hi, fy, ceil]];
      const fb = bit(W.dd, W.dt);
      for (const q of rects) rw(r, w, (q[0] + q[1]) / 2, (q[2] + q[3]) / 2, 0.012, q[1] - q[0], q[3] - q[2], 0.01, wet ? 0xffffff : paint, { mat: wet ? "subway" : "plaster", faces: fb });
      // skirting, broken at the street door
      if (!wet) {
        const runs = (w === "front" && k === 0 && lo < 0.8 && hi > -0.8) ? [[lo, -0.9], [0.9, hi]] : wayOut ? [[lo, wayOut.a0 - 0.08], [wayOut.a1 + 0.08, hi]] : [[lo, hi]];
        for (const q of runs) if (q[1] - q[0] > 0.08) rw(r, w, (q[0] + q[1]) / 2, fy + 0.05, 0.025, q[1] - q[0], 0.1, 0.03, TRIM);
      }
      // each window: its reveal lined, a stool along the bottom
      for (const hq of holes) {
        if (hq.y0 < 0.3) continue;
        const a0 = Math.max(lo, hq.a0), a1 = Math.min(hi, hq.a1);
        if (a1 - a0 < 0.2) continue;
        rw(r, w, a0 + 0.006, (hq.y0 + hq.y1) / 2, -0.13, 0.012, hq.y1 - hq.y0, 0.26, WHITE);
        rw(r, w, a1 - 0.006, (hq.y0 + hq.y1) / 2, -0.13, 0.012, hq.y1 - hq.y0, 0.26, WHITE);
        rw(r, w, (a0 + a1) / 2, hq.y1 - 0.006, -0.13, a1 - a0, 0.012, 0.26, WHITE);
        rw(r, w, (a0 + a1) / 2, hq.y0 + 0.014, -0.11, a1 - a0 + 0.08, 0.028, 0.32, TRIM);
      }
      return holes;
    };
    // curtains (or a blind) over a run of windows on wall w of room r
    const dress = function (r, w, lo, hi, kind) {
      const ws = plan.wins.filter(function (q) { return q.wall === w && q.k === k && q.a1 > lo && q.a0 < hi && q.y0 > 0.3; })
        .sort(function (a, c) { return a.a0 - c.a0; });
      const groups = [];
      for (const q of ws) {
        const g = groups[groups.length - 1];
        if (g && q.a0 - g.a1 < 0.4) { g.a1 = Math.max(g.a1, q.a1); g.y1 = Math.max(g.y1, q.y1); g.y0 = Math.min(g.y0, q.y0); }
        else groups.push({ a0: q.a0, a1: q.a1, y0: q.y0, y1: q.y1 });
      }
      for (const g of groups) {
        const a0 = Math.max(lo + 0.05, g.a0), a1 = Math.min(hi - 0.05, g.a1), mid = (a0 + a1) / 2;
        if (a1 - a0 < 0.3) continue;
        if (kind === "blind") {
          // a roller blind, half down, on its cassette
          rw(r, w, mid, g.y1 + 0.04, 0.05, a1 - a0 + 0.1, 0.07, 0.07, 0xe9e6de);
          rw(r, w, mid, g.y1 - (g.y1 - g.y0) * 0.22, 0.03, a1 - a0 + 0.04, (g.y1 - g.y0) * 0.44, 0.008, shade(look.curtain, 1.25));
          rw(r, w, mid, g.y1 - (g.y1 - g.y0) * 0.44 - 0.012, 0.03, a1 - a0 + 0.04, 0.024, 0.02, 0xd8d4cb);
          continue;
        }
        const top = Math.min(ceil - 0.07, g.y1 + 0.2);
        const foot = kind === "drape" ? fy + 0.03 : Math.max(fy + 0.03, g.y0 - 0.22);
        rw(r, w, mid, top, 0.12, a1 - a0 + 0.7, 0.025, 0.025, 0x3a3a3a);
        for (const e of [-1, 1]) rw(r, w, mid + e * ((a1 - a0) / 2 + 0.37), top, 0.12, 0.03, 0.045, 0.045, 0x3a3a3a);
        if (kind === "drape") rw(r, w, mid, top + 0.07, 0.1, a1 - a0 + 0.8, 0.16, 0.14, shade(look.curtain, 0.9));   // a pelmet
        const ch = top - foot;
        for (const e of [-1, 1]) {
          const ct = e < 0 ? a0 - 0.2 : a1 + 0.2;
          if (ct < lo + 0.14 || ct > hi - 0.14) continue;
          for (let q = 0; q < 4; q++) rw(r, w, ct + (q - 1.5) * 0.09, foot + ch / 2, 0.14 + (q & 1) * 0.03, 0.095, ch, 0.03, look.curtain);
        }
      }
    };
    for (const r of fl.rooms) {
      for (const w of ["front", "back", "lo", "hi"]) {
        if (!r.ext[w]) continue;
        const W = wallOf(r, w);
        let lo = W.lo, hi = W.hi;
        // a closet nook that reaches the same outside wall is the same wall
        if (r.alc && (w === "lo" || w === "hi") && ((w === "lo" && r.alc.t0 <= r.t0 + 0.01) || (w === "hi" && r.alc.t1 >= r.t1 - 0.01))) lo = Math.min(lo, r.alc.d0);
        extWall(r, w, lo, hi);
        const kind = (WET[r.type] || r.type === "kitchen" || r.type === "store") ? "blind" : T.curtain;
        if (r.type !== "hall" || w !== "front") dress(r, w, lo, hi, kind);
      }
      // the passage's ends, where it runs out to an outside wall
      if (r.cor) {
        const c = { d0: r.cor.d0, d1: r.cor.d1, t0: r.cor.t0, t1: r.cor.t1, type: r.type, _paint: paintOf(r), ext: {} };
        if (c.t0 <= F.tLo + 0.01) { extWall(c, "lo", c.d0, c.d1); dress(c, "lo", c.d0, c.d1, T.curtain === "drape" ? "curtain" : T.curtain); }
        if (c.t1 >= F.tHi - 0.01) { extWall(c, "hi", c.d0, c.d1); dress(c, "hi", c.d0, c.d1, T.curtain === "drape" ? "curtain" : T.curtain); }
      }
    }

    // ---- 4. THE ROOMS ---------------------------------------------------------------
    const tone = { cloth: look.sofa, linen: 0xe8e8ee, duvet: look.linen, wood: look.wood, frame: shade(look.wood, 0.8) };
    const outerOf = function (r) { return (r.t0 + r.t1) / 2 > (F.tLo + F.tHi) / 2 ? "hi" : "lo"; };
    const innerOf = function (r) { return OPP[outerOf(r)]; };

    const R_hall = function (r) {
      const g = plan.g || {}, mid = (r.t0 + r.t1) / 2;
      // the walk: the way in and on to the passage stays clear
      const stair = plan.stair, s = plan.s;
      const walk = stair ? (s > 0 ? [stair.lane[1], r.t1] : [r.t0, stair.lane[0]]) : [r.t0, r.t1];
      const wc = (walk[0] + walk[1]) / 2;
      rug(Math.min(r.d1 - 0.3, 2.4) / 2 + 0.5, wc, Math.min(r.d1 - 1.4, 2.6), Math.min(0.9, walk[1] - walk[0] - 0.3), look.rug);
      hb(0.32, fy + 0.007, 0, 0.5, 0.014, 0.9, 0x4a3a2a, { faces: 4 });                 // the mat inside the door
      lightAt(r, Math.min(1.6, r.d1 * 0.3), wc, { kind: T.light === "bulb" ? "dome" : T.light, r: 4.2 });
      if (r.cor) {
        const c = r.cor, cm = (c.d0 + c.d1) / 2;
        lightAt({ d0: c.d0, d1: c.d1, t0: c.t0, t1: c.t1 }, cm, (c.t0 + c.t1) / 2, { kind: "dome", r: 4.2, i: 0.5 });
        if (c.t1 - c.t0 > 3.2) rug(cm, (c.t0 + c.t1) / 2, 0.7, c.t1 - c.t0 - 1.0, shade(look.rug, 0.9));
      }
      if (k > 0) {
        // the gallery: a chair and a plant at the window over the front door
        const pl = F.P(0.45, wc + (stair && s > 0 ? 0.35 : -0.35));
        FP.plant(B, pl.x, pl.z, fy, true, salt + 3);
        return;
      }
      if (stair) return;                                 // the stair is the hall's furniture
      // the wall on the kitchen's side: a console under a mirror by the door,
      // coats on a rail; the far end of it is kept for the owner's rack
      const w = s > 0 ? "lo" : "hi";
      const P = put(r, w, 1.25, 0.9, 0.3, 0, { gap: 0.02 });
      if (P) {
        kit("credenza", P, { len: 0.9, h: 0.78, deep: 0.3, n: 2, tone: tone });
        rw(r, w, P.a, fy + 1.5, 0.02, 0.6, 0.8, 0.03, shade(look.wood, 0.85));
        rw(r, w, P.a, fy + 1.5, 0.037, 0.5, 0.7, 0.004, 0xaebbc2);
        const lp = F.P(P.a - 0.25, P.t);
        FP.tableLamp(B, lp.x, lp.z, fy + 0.78, { rect: loc(r), r: 2.2, i: 0.34 });
        hb(P.a + 0.2, fy + 0.795, P.t, 0.16, 0.03, 0.12, 0x6a5a48);                    // a bowl for the keys
      }
      const livW = OPP[w];
      // shoes by the door on the living side, under a hook rail with the
      // household's coats on it (a second coat where two or more live)
      const cc = FP.COATS[(H(salt, 13, 0xC0A) * FP.COATS.length) | 0], c2 = FP.COATS[(H(salt, 14, 0xC0A) * FP.COATS.length) | 0];
      coatRail(r, livW, 0.62, fy + 1.72, 0.62, 3, plan.tier === "poor" ? [{ col: cc }] : [{ col: cc }, { col: c2, peg: 2, long: plan.tier === "rich" }]);
      shoePair(r, livW, 0.38, 0.2, 0x2a2420);
      shoePair(r, livW, 0.72, 0.2, plan.tier === "poor" ? 0x5a4a3a : 0x6a3a22, { boots: plan.tier !== "rich" });
      void g; void mid;
    };
    // A HOOK RAIL on wall w of room r, `a` along it, the board's middle at
    // height y, `n` pegs; coats ({ col, peg, long }) on the pegs they name
    // (city/fitout_plans.js: the coat on its loop, not two blocks of colour)
    const coatRail = function (r, w, a, y, len, n, coats) {
      const W = wallOf(r, w), p = at(r, w, a, 0), q = F.P(p.d, p.t), nv = dirL(W.dd, W.dt);
      const pegs = FP.hookRail(B, q.x, y, q.z, nv.x, nv.z, len, n, look.wood);
      coats.forEach(function (c, i) { const pg = pegs[c.peg != null ? c.peg : i]; if (pg) FP.coat(B, pg.x, pg.y, pg.z, nv.x, nv.z, c.col, c); });
      return pegs;
    };
    // a pair of shoes `off` out from wall w, `a` along it, the toes into the room
    const shoePair = function (r, w, a, off, col, o) {
      const W = wallOf(r, w), p = at(r, w, a, off), q = F.P(p.d, p.t), nv = dirL(W.dd, W.dt);
      FP.shoes(B, q.x, fy, q.z, nv.x, nv.z, col, o);
    };

    const fireplace = function (r, w, a) {
      const BR = 0xe9e4da, DK = 0x1c1a18;
      rw(r, w, a, fy + 0.6, 0.14, 1.6, 1.2, 0.28, BR);                                 // the breast's surround
      rw(r, w, a, fy + 0.42, 0.285, 0.8, 0.72, 0.02, DK);                              // the firebox
      rw(r, w, a, fy + 0.03, 0.36, 1.7, 0.06, 0.5, 0x5b5852);                          // the hearth
      rw(r, w, a, fy + 1.23, 0.17, 1.8, 0.07, 0.36, shade(look.wood, 0.9));            // the mantel
      rw(r, w, a - 0.12, fy + 0.16, 0.3, 0.5, 0.1, 0.1, 0x3a2a1c); rw(r, w, a + 0.1, fy + 0.2, 0.3, 0.5, 0.1, 0.1, 0x4a3524);
      rw(r, w, a, fy + 0.14, 0.3, 0.3, 0.12, 0.06, 0xff8a3a, { glow: true });
      const p = at(r, w, a, 0.6), q = F.P(p.d, p.t);
      B.lamp(q.x, q.z, fy + 0.4, { r: 2.6, i: 0.3, color: 0xffa860, rect: loc(r) });
      art(r, w, a, fy + 1.95, 1.1, 0.8, FP.ART[(H(salt, 3, 0xA31) * FP.ART.length) | 0]);
      for (const e of [-1, 1]) rw(r, w, a + e * 0.62, fy + 1.34, 0.17, 0.07, 0.16, 0.07, 0xb99347);   // candlesticks
      const body = at(r, w, a, 0.3);
      r._keep.push(w === "front" || w === "back" ? { d0: Math.min(body.d - 0.35, body.d + 0.35), d1: Math.max(body.d - 0.35, body.d + 0.35), t0: a - 0.9, t1: a + 0.9 }
        : { d0: a - 0.9, d1: a + 0.9, t0: body.t - 0.35, t1: body.t + 0.35 });
    };

    // ENTRY FOYER (narrow townhouses & cottages): mat inside the front door,
    // coat hooks + shoes on the side wall, a slim console/mirror where clear,
    // and a warm entry light — so stepping in the front door enters a real foyer.
    const R_foyer = function (r) {
      const dc = (r.d0 + r.d1) / 2, tc = (r.t0 + r.t1) / 2;
      hb(Math.min(0.35, dc), fy + 0.007, clamp(0, r.t0 + 0.5, r.t1 - 0.5), 0.55, 0.014, 0.95, 0x4a3a2a, { faces: 4 });
      lightAt(r, dc, tc, { kind: "dome", r: 3.6, i: 0.58 });
      const sideW = r.openSide ? OPP[r.openSide] : (plan.s > 0 ? "hi" : "lo");
      const cc = FP.COATS[(H(salt, 13, 0xC0A) * FP.COATS.length) | 0];
      const c2 = FP.COATS[(H(salt, 14, 0xC0A) * FP.COATS.length) | 0];
      if (r.d1 - r.d0 >= 1.1) {
        coatRail(r, sideW, clamp(0.7, r.d0 + 0.4, r.d1 - 0.4), fy + 1.72, 0.58, 3,
          plan.tier === "poor" ? [{ col: cc }] : [{ col: cc }, { col: c2, peg: 2 }]);
        shoePair(r, sideW, clamp(0.55, r.d0 + 0.3, r.d1 - 0.3), 0.2, 0x2a2420);
      }
      if (!r.openSide && r.t1 - r.t0 >= 3.6) {
        const oppW = OPP[sideW];
        const P = put(r, oppW, clamp(0.7, r.d0 + 0.45, r.d1 - 0.45), 0.75, 0.3, 0, { gap: 0.02 });
        if (P) kit("credenza", P, { len: 0.75, h: 0.76, deep: 0.3, n: 2, tone: tone });
      }
    };

    // A larger room needs a second use. Reserve each group as one piece
    // and run the same door and walking checks used by the wall furniture.
    // This runs only with the floor's own streamed fit-out.
    const estate = plan.tier === "rich" && plan.kind !== "own" && !plan.flat && CBZ.homeProps && CBZ.cityPenthouse?.props;
    const island = function (r, d, t, sd, st) {
      const R = { d0: d - sd/2, d1: d + sd/2, t0: t - st/2, t1: t + st/2 };
      if (R.d0 < r.d0+.92 || R.d1 > r.d1-.92 || R.t0 < r.t0+.92 || R.t1 > r.t1-.92 || !free(r,R) || splits(r,R)) return false;
      r._keep.push(R);
      return true;
    };
    const sittingPair = function (r, d, t, col) {
      if (!island(r,d,t,1.32,3.45)) return;
      rug(d,t,2.18,3.84,shade(col,.66));
      rug(d,t,1.98,3.64,col);
      const m = F.P(d,t);
      B.furn("coffee",m.x,m.z,F.yaw(0,1),{ len:.86, deep:.5, tone });
      for (const e of [-1,1]) {
        const p = F.P(d,t+e*1.24);
        B.furn("armchair",p.x,p.z,F.yaw(0,-e),{ tone:{ cloth:look.linen, wood:look.wood } });
      }
    };
    const R_living = function (r) {
      const outer = outerOf(r), inner = OPP[outer];
      const sofaLen = Math.min(T.sofa, r.d1 - r.d0 - (r.d1 - r.d0 < 3.4 ? 0.75 : 1.2));
      // the television on the hall wall, past the way in; the sofa across the
      // room from it, under the side windows
      const tvD = r.doors.length ? clamp(r.doors[0].a + r.doors[0].w / 2 + 0.25 + T.tv * 0.5 + 0.2, r.d0 + 1.2, r.d1 - T.tv * 0.5 - 0.3) : (r.d0 + r.d1) / 2;
      const tv = put(r, inner, tvD, Math.max(1.2, T.tv), 0.42, 0.5);
      const sd = tv ? tv.a : (r.d0 + r.d1) / 2;
      // In a ten-metre salon, bring the sofa up to the screen and leave
      // the garden windows and the walk behind its back open.
      const width = r.t1 - r.t0;
      let sofa = null, offset = 0;
      if (tv && width >= 6.5 && sofaLen >= 1.5) {
        const t = inFrom(r,inner,3.8);
        if (island(r,sd,t,sofaLen,.9)) {
          const q = F.P(sd,t);
          sofa = { x:q.x, z:q.z, yaw:yawOf(outer), a:sd };
          offset = width - 3.8 - .47;
        }
      }
      if (!sofa && sofaLen >= 1.5) sofa = put(r, outer, sd, sofaLen, 0.9, 0.9);
      if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, Math.max(1.2, T.tv));
      let seat = null, sofaSeats = [];
      if (sofa) {
        const S = kit("sofa", sofa, { len: sofaLen, tone: tone });
        if (S && S.seats && S.seats[0] && S.seats[0].rec) { seat = S.seats[0]; sofaSeats = S.seats.filter(function (q) { return q && q.rec; }); }
        const ct = at(r, outer, sofa.a, offset + 0.02 + 0.9 + 0.55), cp = F.P(ct.d, ct.t);
        B.furn("coffee", cp.x, cp.z, sofa.yaw, { len: Math.min(1.2, sofaLen - 0.6), deep: 0.55, tone: tone });
        r._keep.push({ d0: ct.d - 0.7, d1: ct.d + 0.7, t0: ct.t - 0.4, t1: ct.t + 0.4 });
        rug(ct.d, ct.t, sofaLen + 0.5, 2.2, look.rug);
        // what is on the coffee table says who lives here
        const ty = fy + 0.4;
        if (plan.tier === "poor") { hb(ct.d + 0.2, ty + 0.025, ct.t, 0.36, 0.05, 0.36, 0xc8a070); for (let q = 0; q < 3; q++) hb(ct.d - 0.25 + q * 0.09, ty + 0.06, ct.t + (q - 1) * 0.08, 0.066, 0.12, 0.066, [0xc03030, 0x3060b0, 0xd0d0d0][q]); }
        else { hb(ct.d, ty + 0.01, ct.t + 0.05, 0.3, 0.02, 0.22, FP.ART[salt % FP.ART.length]); hb(ct.d + 0.26, ty + 0.05, ct.t - 0.06, 0.09, 0.1, 0.09, 0xf2f2f0); }
        // a floor lamp at the sofa's end
        const le = at(r, outer, sofa.a + sofaLen / 2 + 0.32, offset + 0.3);
        if (free(r, { d0: le.d - 0.2, d1: le.d + 0.2, t0: le.t - 0.2, t1: le.t + 0.2 })) {
          const lp = F.P(le.d, le.t);
          B.furn("lamp", lp.x, lp.z, 0, { h: 1.55 });
          B.lamp(lp.x, lp.z, fy + 1.4, { r: 3.0, i: 0.42, rect: loc(r) });
          r._keep.push({ d0: le.d - 0.2, d1: le.d + 0.2, t0: le.t - 0.2, t1: le.t + 0.2 });
        }
        if (plan.tier !== "rich") art(r, outer, sofa.a, fy + 1.62, 0.9, 0.6, FP.ART[(H(salt, 7, 0xA28) * FP.ART.length) | 0]);
      }
      // a house with money has a fire on the back wall and chairs to it
      if (plan.tier === "rich" && r.t1 - r.t0 >= 4.2) {
        const W = wallOf(r, "back");
        fireplace(r, "back", clamp((W.lo + W.hi) / 2, W.lo + 1.2, W.hi - 1.2));
      }
      // an armchair at the front, turned to the room
      if (plan.tier !== "poor") {
        const ac = put(r, "front", outer === "hi" ? r.t1 - 1.5 : r.t0 + 1.5, 0.95, 0.92, 0.5);
        if (ac) kit("armchair", ac, { tone: tone });
      }
      // a bookcase on the back wall, out of the windows' way
      if (plan.tier !== "poor" || H(salt, 5, 0xB00) < 0.4) {
        const bc = put(r, "back", outer === "hi" ? r.t1 - 0.8 : r.t0 + 0.8, 1.0, 0.34, 0.5, { noWin: true });
        bookcase(r, bc, 1.0, plan.tier === "rich" ? 2.1 : 1.8);
      }
      if (offset && estate && width >= 9.25) sittingPair(r, (r.d0+r.d1)/2, inFrom(r,outer,2.72), shade(look.rug,.82));
      // a plant in the front corner
      const pc = at(r, outer, r.d0 + 0.45, 0.45);
      if (free(r, { d0: pc.d - 0.3, d1: pc.d + 0.3, t0: pc.t - 0.3, t1: pc.t + 0.3 })) { const pp = F.P(pc.d, pc.t); FP.plant(B, pp.x, pp.z, fy, true, salt); }
      lightAt(r, sd, (r.t0 + r.t1) / 2, { kind: T.light, drop: 0.55, r: 5 });
      if (r.d1 - r.d0 > 4.6) lightAt(r, r.d0 + 1.0, (r.t0 + r.t1) / 2, { kind: "dome", r: 3.6, i: 0.4 });
      // somebody home: on the sofa while they are up (city/household.js: the hours the windows keep), by day where there is no such answer
      if (seat && PP) for (let q = 0; q < HM.n + PP.kids && q < sofaSeats.length; q++) { const st = sofaSeats[q]; B.person(PP.spec(q < HM.n ? q : 10 + q - HM.n, "up", { x: st.x - B.ox, z: st.z - B.oz, face: st.face, seat: st.rec })); }
      else if (!seat && PP) { let n = 0; for (const o of [0, 0.9, -0.9, 1.6]) { const p = F.P((r.d0 + r.d1) / 2 + o, (r.t0 + r.t1) / 2); if (n < HM.n && B.clear(p.x, p.z, 0.35)) B.person(PP.spec(n++, "up", { x: p.x, z: p.z, face: F.yaw(-1, 0) })); } }      // (no sofa: on their feet)
      else if (seat && !owned && (HH || H(salt, 21, 0x9E0) < 0.5) &&
          B.person({ x: seat.x - B.ox, z: seat.z - B.oz, face: seat.face, seat: seat.rec, when: HH ? isUp : "day", opts: holder(), after: after }) && HH) HH.seated(B.ox, B.oz);
    };

    // the fitted run a flat has, along `len` of wall w from `from` (a coordinate along it)
    const kitchenRun = function (r, w, a0, a1) {
      const W = wallOf(r, w);
      let lo = Math.min(a0, a1), hi = Math.max(a0, a1);
      // IT ENDS WHERE A DOOR'S FLOOR BEGINS. A flat's living room has its door in the back wall's
      // corner, and the run went on into that corner: 0.43 m of a 0.94 m door were left, and two
      // rooms of a house of two flats, forty per cent of it, had no way in.
      for (const q of r._keep) {
        if (!q.door) continue;
        const e0 = at(r, w, lo, 0), e1 = at(r, w, hi, 0.66);
        if (!hit({ d0: Math.min(e0.d, e1.d), d1: Math.max(e0.d, e1.d), t0: Math.min(e0.t, e1.t), t1: Math.max(e0.t, e1.t) }, q)) continue;
        const q0 = W.d != null ? q.t0 : q.d0, q1 = W.d != null ? q.t1 : q.d1;
        if (q0 - lo > hi - q1) hi = Math.min(hi, q0 - 0.02); else lo = Math.max(lo, q1 + 0.02);
      }
      if (a1 > a0) { a0 = lo; a1 = hi; } else { a0 = hi; a1 = lo; }
      if (hi - lo < 1.5) return false;
      // d of the part runs along the wall, from the end nearer the room's own door
      const dir = W.d != null ? dirL(0, a1 > a0 ? 1 : -1) : dirL(a1 > a0 ? 1 : -1, 0);
      const p0 = at(r, w, a0, 0), P0 = F.P(p0.d, p0.t), inw = dirL(W.dd, W.dt);
      const SF = subFrame(P0, dir.x, dir.z, r);
      const alongX = Math.abs(dir.z) > 0.5;
      const sK = -(alongX ? inw.x : inw.z);
      const U = { alongX: alongX, inX: dir.x, inZ: dir.z, n: salt & 255, floor: k };
      const tenant = plan.tier === "poor" ? "messy" : (H(salt, 31, 0x7E4) < 0.3 ? "family" : "tidy");
      try {
        FP.kitchen(B, U, SF, { kitchen: { d0: 0.06, d1: hi - lo, tEdge: 0, tFront: -sK * 0.62, behindBath: false }, sK: sK, sB: -sK, wood: look.wood, tenant: tenant }, salt, false);
      } catch (e) { return false; }
      const c0 = at(r, w, lo, 0), c1 = at(r, w, hi, 0.66);
      const body = { d0: Math.min(c0.d, c1.d), d1: Math.max(c0.d, c1.d), t0: Math.min(c0.t, c1.t), t1: Math.max(c0.t, c1.t) };
      r._keep.push(body);
      const R = F.R(body.d0, body.d1, body.t0, body.t1);
      B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.92);
      B.loot((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2, "kitchen");
      return true;
    };
    // a table and its chairs, as near (d, t) as the room allows; a smaller one
    // where the one asked for does not fit. Returns { d, t, len } or null.
    // Its chairs reach 0.65 past its edge. Where it would cut the room in two
    // (`splits`) it is turned a quarter, or stands with one long side against a
    // wall and its chairs on the other; `must`: a dining room has its table,
    // whatever is behind it. (`along`: it lies along d.)
    const tableSet = function (r, d, t, len, deep, seats, alongD, must) {
      const set = function (L, al, side, n, dd, tt, body) {
        r._keep.push(body);
        const p = F.P(dd, tt);
        const piece = B.furn("table", p.x, p.z, al ? F.yaw(0, 1) : F.yaw(1, 0), { len: L, deep: deep, seats: n, side: side, tone: { wood: look.wood, cloth: look.sofa } });
        return { d: dd, t: tt, len: L, along: al, x: p.x, z: p.z, piece: piece };
      };
      const RING = [[0, 0]];
      for (let q = 1; q <= 6; q++) RING.push([q, 0], [-q, 0], [0, q], [0, -q], [q, q], [-q, -q], [q, -q], [-q, q]);
      for (let L = len; L >= 0.85; L -= 0.3) {
        const n = L >= 1.9 ? Math.min(seats, 6) : L >= 1.3 ? Math.min(seats, 4) : Math.min(seats, 2);
        for (const al of [alongD, !alongD]) {
          const hx = al ? L / 2 + 0.05 : deep / 2 + 0.65, ht = al ? deep / 2 + 0.65 : L / 2 + 0.05;
          for (const o of RING) {
            const dd = d + o[0] * 0.25, tt = t + o[1] * 0.25, body = { d0: dd - hx, d1: dd + hx, t0: tt - ht, t1: tt + ht };
            if (free(r, body) && !splits(r, body)) return set(L, al, 0, n, dd, tt, body);
          }
        }
        for (const al of [alongD, !alongD]) for (const side of [1, -1]) {
          const lo = al ? r.t0 : r.d0, hi = al ? r.t1 : r.d1, c = side > 0 ? lo + deep / 2 + 0.03 : hi - deep / 2 - 0.03, want = al ? d : t;
          for (let q = 0; q <= 24; q++) {
            const a = want + (q & 1 ? 1 : -1) * Math.ceil(q / 2) * 0.25, c0 = c - (side > 0 ? deep / 2 : deep / 2 + 0.65), c1 = c + (side > 0 ? deep / 2 + 0.65 : deep / 2);
            const body = al ? { d0: a - L / 2 - 0.05, d1: a + L / 2 + 0.05, t0: c0, t1: c1 } : { d0: c0, d1: c1, t0: a - L / 2 - 0.05, t1: a + L / 2 + 0.05 };
            if (free(r, body) && !splits(r, body)) return set(L, al, side, Math.max(1, n >> 1), al ? a : c, al ? c : a, body);
          }
        }
      }
      if (must) for (let L = len; L >= 0.85; L -= 0.3) {
        const n = L >= 1.9 ? Math.min(seats, 6) : L >= 1.3 ? Math.min(seats, 4) : Math.min(seats, 2);
        const hx = (alongD ? L : deep) / 2 + (n > 2 || !alongD ? 0.5 : 0.1), ht = (alongD ? deep : L) / 2 + (n > 2 || alongD ? 0.5 : 0.1);
        for (const o of RING) {
          const dd = d + o[0] * 0.25, tt = t + o[1] * 0.25;
          if (free(r, { d0: dd - hx, d1: dd + hx, t0: tt - ht, t1: tt + ht })) return set(L, alongD, 0, n, dd, tt, { d0: dd - hx + 0.1, d1: dd + hx - 0.1, t0: tt - ht + 0.1, t1: tt + ht - 0.1 });
        }
      }
      return null;
    };
    const R_kitchen = function (r) {
      const inner = innerOf(r), outer = OPP[inner];
      // the run on the hall wall, from the front wall back to the doorway
      const dr = r.doors[0];
      const end = dr && dr.wall === "back" ? r.d1 - 1.12 : r.d1 - 0.1;
      kitchenRun(r, inner, r.d0 + 0.08, end);
      const wd = r.t1 - r.t0;
      if (wd >= 3.1) {
        // Leave enough floor behind a pulled-out chair at the window.
        const tt = inFrom(r,outer,Math.min(wd >= 5.6 ? 2.12 : 1.45, (wd - 0.7) / 2));
        const big = wd >= 4.2 && plan.tier !== "poor";
        const tb = tableSet(r, r.d0 + (r.d1 - r.d0) * 0.46, tt, big ? 1.5 : 1.0, 0.85, big ? 4 : 2, true);
        // a small child's chair at the head of the table, where there is floor for it (the run used
        // to end with one: in a kitchen whose doorway comes after the run it stood in the doorway)
        if (tb && plan.tier !== "poor" && H(salt, 31, 0x7E4) < 0.3) for (const s of [1, -1]) {
          const q = tb.d + (tb.along ? s * (tb.len / 2 + 0.4) : 0), v = tb.t + (tb.along ? 0 : s * (tb.len / 2 + 0.4)), Q = { d0: q - 0.27, d1: q + 0.27, t0: v - 0.27, t1: v + 0.27 };
          if (free(r, Q) && !splits(r, Q)) { FP.highChair(B, F, q, v); r._keep.push(Q); break; }
        }
        if (tb) { atTable(tb); B.light(tb.x, tb.z, { kind: plan.tier === "poor" ? "bulb" : "pendant", drop: 0.75, r: 3.6, i: 0.55, rect: loc(r), shade: look.accent }); hb(tb.d, fy + 0.8, tb.t, 0.24, 0.1, 0.24, 0x8a9a6a); }
      }
      if (estate && wd >= 8 && r.d1-r.d0 >= 4.8) {
        // A real work island across from the fitted run, with stools on
        // its dry side. The end aisles stay open to the dining room.
        const e = outer === "hi" ? 1 : -1, d = (r.d0+r.d1)/2;
        const t = inFrom(r,inner,Math.min(3.35,wd*.38)), len = Math.min(3.1,r.d1-r.d0-2.25);
        if (island(r,d,t+e*.33,len,1.9)) {
          const q = F.P(d,t);
          estate.kitchenIsland(B,q.x,q.z,F.yaw(0,e),len);
          for (const s of [-1,1]) {
            const p = F.P(d+s*len*.24,t+e*.99);
            B.furn("stool",p.x,p.z,F.yaw(0,-e),{ tone });
          }
        }
      }
      // a bin by the back door, a tall cupboard where there is wall for it
      const cb = put(r, outer, r.d1 - 0.6, 0.9, 0.5, 0.6, { noWin: true });
      if (cb && plan.tier !== "poor") kit("wardrobe", cb, { len: 0.9, h: 2.05, deep: 0.5, tone: { wood: 0xe6e2da } });
      else if (cb) { hb(cb.d, fy + 0.32, cb.t, 0.34, 0.64, 0.34, 0x4a4f55); hb(cb.d, fy + 0.66, cb.t, 0.36, 0.04, 0.36, 0x2a2c30); }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: T.light === "pendant" ? "can" : T.light, r: 4.6, i: 0.55 });
    };

    const R_dining = function (r) {
      const dc = (r.d0 + r.d1) / 2, tc = (r.t0 + r.t1) / 2, dp = r.d1 - r.d0, wd = r.t1 - r.t0;
      const alongD = dp > wd, room = Math.max(dp, wd);
      const len = clamp(room - 2.0, 1.2, plan.tier === "rich" ? 2.6 : 2.0);
      const tb = tableSet(r, dc, tc, len, 0.95, len >= 1.9 ? 6 : 4, alongD, true);
      if (tb) {
        atTable(tb, true);
        B.light(tb.x, tb.z, { kind: "pendant", drop: 0.8, r: 4.6, i: 0.6, rect: loc(r), shade: look.accent });
        rug(tb.d, tb.t, tb.along ? tb.len + 1.3 : 2.5, tb.along ? 2.5 : tb.len + 1.3, look.rug);
        hb(tb.d, fy + 0.8, tb.t, 0.3, 0.12, 0.3, 0x7a8a9a);
      } else lightAt(r, dc, tc, { kind: "dome" });
      if (estate && wd >= 7 && dp >= 6.4) {
        // Serve drinks from the wall by the kitchen. No bottles across the
        // windows, and no counter between the dining table and garden.
        const w = "front", side = outerOf(r);
        const bar = put(r,w,inFrom(r,side,2.15),2.26,2.76,.48,{ noWin:true });
        if (bar) {
          const m = F.P(r.d0+.02,bar.a);
          estate.homeBar(B,m.x,m.z,bar.yaw,2.2);
          for (const e of [-1,1]) {
            const p = F.P(r.d0+2.47,bar.a+.52*e);
            B.furn("stool",p.x,p.z,F.yaw(-1,0),{ tone });
          }
        }
      }
      const sb = put(r, innerOf(r), dc, 1.5, 0.45, 0.6);
      if (sb) { kit("credenza", sb, { len: 1.5, h: 0.82, deep: 0.45, tone: tone }); art(r, sb.wall, sb.a, fy + 1.55, 1.1, 0.7, FP.ART[(H(salt, 4, 0xA32) * FP.ART.length) | 0]); }
    };

    const R_study = function (r) {
      const outer = outerOf(r);
      // the desk at the back window, looking out
      const dk = put(r, "back", outer === "hi" ? r.t1 - 1.3 : r.t0 + 1.3, 1.5, 0.72, 0.95, { chair: true }) || put(r, outer, (r.d0 + r.d1) / 2, 1.5, 0.72, 0.95, { chair: true });
      if (dk) {
        const p = F.P(dk.d, dk.t);
        B.furn("desk", p.x, p.z, F.yaw(-dk.dd, -dk.dt), { len: 1.5, deep: 0.7 });
        const lp = at(r, dk.wall, dk.a + 0.5, 0.3), lq = F.P(lp.d, lp.t);
        FP.tableLamp(B, lq.x, lq.z, fy + 0.745, { rect: loc(r) });
        FP.drawLaptop(B, p.x, p.z, fy + 0.745);
      }
      const b1 = put(r, outer, r.d0 + 0.9, 1.1, 0.34, 0.5, { noWin: true });
      bookcase(r, b1, 1.1, 2.0);
      const ac = put(r, "front", outer === "hi" ? r.t1 - 0.9 : r.t0 + 0.9, 0.95, 0.92, 0.5);
      if (ac) { kit("armchair", ac, { tone: tone }); const lp = at(r, "front", ac.a + (outer === "hi" ? -0.75 : 0.75), 0.3), lq = F.P(lp.d, lp.t); if (free(r, { d0: lp.d - 0.2, d1: lp.d + 0.2, t0: lp.t - 0.2, t1: lp.t + 0.2 })) { B.furn("lamp", lq.x, lq.z, 0, { h: 1.5 }); B.lamp(lq.x, lq.z, fy + 1.4, { r: 2.6, i: 0.4, rect: loc(r) }); } }
      const d = (r.d0+r.d1)/2, t = (r.t0+r.t1)/2;
      if (estate && r.d1-r.d0 >= 6.4 && r.t1-r.t0 >= 6.4 && island(r,d,t,3.5,3.5)) {
        const c = F.P(d,t);
        rug(d,t,3.82,4.44,shade(look.rug,.68));
        rug(d,t,3.62,4.24,look.rug);
        if (H(plan.ox,plan.oz,0x570) < .48) {
          estate.grandPiano(B,c.x,c.z,F.yaw(-1,0));
        } else {
          estate.poolTable(B,c.x,c.z,F.yaw(1,0),pick([0x246658,0x324c69,0x7a3c35],17));
          const rack = put(r,innerOf(r),d,.9,.2,.55,{ noWin:true });
          if (rack) {
            const q = F.P(rack.a,inFrom(r,rack.wall,.025));
            estate.cueRack(B,q.x,q.z,rack.yaw);
          }
        }
      } else rug(d,t,Math.min(2.4, r.d1 - r.d0 - 1.2), Math.min(2.0, r.t1 - r.t0 - 1.2), shade(look.rug,.85));
      lightAt(r,d,t,{ kind:"dome" });
    };

    const R_bed = function (r, idx) {
      const outer = outerOf(r), inner = OPP[outer];
      const dp = r.d1 - r.d0, wd = r.t1 - r.t0;
      const small = Math.min(dp, wd) < 2.9;
      const wide0 = small ? 0.95 : (r.master ? T.bedW : Math.min(1.4, T.bedW));
      let wide = wide0;
      const L = 2.05;
      const ownSpot = plan.spots.wardrobe && plan.spots.wardrobe.room === r;
      // the head on the outside wall; a narrow room turns the bed to its end wall
      let head = outer, P = null, ns = true;
      const tryBed = function (w, withNs) {
        const W = wallOf(r, w);
        return put(r, w, (W.lo + W.hi) / 2, wide + (withNs ? 1.0 : 0.1), L + 0.16, 0.55, { gap: 0 });
      };
      // (first where it leaves the way round its foot, then a narrower one there, then anywhere)
      for (const go of [[true, wide0], [true, Math.min(wide0, 1.35)], [true, 0.95], [false, wide0]]) {
        if (P) break;
        r._whole = go[0]; wide = go[1]; ns = true; head = outer;
        if (wd >= L + 1.3) P = tryBed(outer, true) || tryBed(outer, false);
        if (P && P.R && (P.R.d1 - P.R.d0 < wide + 0.6 || P.R.t1 - P.R.t0 < wide + 0.6)) ns = false;
        if (!P) { for (const w of ["back", "front", outer, inner]) { P = tryBed(w, true); if (P) { head = w; break; } } }
        if (!P) { ns = false; for (const w of ["back", outer, "front", inner]) { P = tryBed(w, false); if (P) { head = w; break; } } }
      }
      r._whole = false;
      let bedRec = null;
      if (P) {
        const W = wallOf(r, head);
        const c = at(r, head, P.a, 0.14 + L / 2), cp = F.P(c.d, c.t);
        const bd = B.furn("bed", cp.x, cp.z, F.yaw(-W.dd, -W.dt), { len: L, wide: wide, two: !!(r.master && HM && HM.n > 1), tone: { linen: 0xe8e8ee, duvet: r.master ? look.linen : pick(FP.LINEN, 20 + idx), frame: tone.frame } });
        // A rebuilt floor owns a fresh anchor. Never reattach to a retired bed.
        r._bedRec = bd && bd.beds && bd.beds[0] || null;
        bedRec = r._bedRec || null;
        if (PP && r.master && bd && bd.beds) for (let i = 0; i < HM.n && i < bd.beds.length; i++) B.person(PP.spec(i, "bed", { x: cp.x, z: cp.z, face: F.yaw(-W.dd, -W.dt), bed: bd.beds[i] }));
        // (a room that is not the big one: a child's, or whoever found no room in that bed)
        else if (PP && bedRec) { const i = nextBed(r); if (i >= 0) B.person(PP.spec(i, "bed", { x: cp.x, z: cp.z, face: F.yaw(-W.dd, -W.dt), bed: bedRec })); }
        else if (bedRec && r.master && (HH || H(salt, 22, 0x9E1) < 0.5) && !owned)
          B.person({ x: cp.x, z: cp.z, face: F.yaw(-W.dd, -W.dt), bed: bedRec, when: HH ? isAbed : "night", opts: holder(), after: after });
        B.loot(cp.x, cp.z, "mattress");
        if (ns) {
          for (const e of [-1, 1]) {
            const na = P.a + e * (wide / 2 + 0.3);
            if (na < W.lo + 0.24 || na > W.hi - 0.24) continue;
            if (plan.tier === "poor" && e > 0) continue;
            const n0 = at(r, head, na, 0.25);
            const ty = FP.nightstand(B, G, n0.d, n0.t, look.wood, W.dd, W.dt);
            const lq = F.P(n0.d, n0.t);
            FP.tableLamp(B, lq.x, lq.z, ty, { rect: loc(r) });
          }
        }
        // a rug at the foot
        const f = at(r, head, P.a, 0.14 + L * 0.8);
        if (W.d != null) rug(f.d, f.t, 1.5, wide + 0.9, shade(look.rug, r.master ? 1 : 0.9)); else rug(f.d, f.t, wide + 0.9, 1.5, shade(look.rug, r.master ? 1 : 0.9));
        art(r, head, P.a, fy + 1.6, Math.min(1.0, wide), 0.6, FP.ART[(H(salt + idx, 9, 0xA27) * FP.ART.length) | 0]);
      }
      // the wardrobe: in the closet nook (the main bedroom's is the owner's:
      // the house's own piece stands on the place city/realestate.js asks for)
      const wOpt = { len: 1.2, h: 2.1, deep: 0.6, tone: { wood: look.wood } };
      if (ownSpot) {
        const sp = plan.spots.wardrobe, p = F.P(sp.d, sp.t);
        if (B.furn("wardrobe", p.x, p.z, F.yaw(-sp.fd, -sp.ft), wOpt)) B.loot(p.x, p.z, "closet");
      } else if (r.alc && r.alc.t1 - r.alc.t0 >= 1.5) {
        const A = { d0: r.alc.d0, d1: r.alc.d1, t0: r.alc.t0, t1: r.alc.t1, alc: null, ext: {}, _keep: r._keep, doors: [] };
        const wp = put(A, "front", (A.t0 + A.t1) / 2, 1.2, 0.62, 0.3);
        if (wp && kit("wardrobe", wp, wOpt)) B.loot(wp.x, wp.z, "closet");
      } else {
        const wp = put(r, inner, (r.d0 + r.d1) / 2 + 0.6, 1.2, 0.62, 0.6, { noWin: true }) || put(r, "front", null, 1.2, 0.62, 0.6, { noWin: true });
        if (wp && kit("wardrobe", wp, wOpt)) B.loot(wp.x, wp.z, "closet");
      }
      // the closet nook: a rail of clothes on its outer end
      if (r.alc && r.alc.t1 - r.alc.t0 >= 2.4) {
        // a round rail across the nook on its brackets, clothes on hangers on
        // it (their shoulders across the rail), a shelf over it
        const a = r.alc, e = outer === "hi" ? a.t1 : a.t0, sg = outer === "hi" ? -1 : 1, dm = (a.d0 + a.d1) / 2;
        const rl = a.d1 - a.d0 - 0.1, rp = F.P(dm, e + sg * 0.3), along = dirL(1, 0), across = dirL(0, 1);
        B.box(rp.x, fy + 1.74, rp.z, rl, 0.026, 0.026, CHROME, { shape: "hcyl", seg: 8, yaw: Math.abs(along.x) > 0.5 ? 0 : Math.PI / 2 });
        for (const e2 of [-1, 1]) hb(dm + e2 * (rl / 2 + 0.02), fy + 1.74, e + sg * 0.3, 0.03, 0.08, 0.06, CHROME);
        const nG = Math.max(3, Math.min(7, Math.floor(rl / 0.17)));
        for (let q = 0; q < nG; q++) {
          if (H(salt, q, 0xC10) < 0.18) continue;                                     // a gap on the rail
          const gp = F.P(a.d0 + 0.16 + q * ((a.d1 - a.d0 - 0.32) / Math.max(1, nG - 1)), e + sg * 0.3);
          FP.garment(B, gp.x, fy + 1.74, gp.z, across.x, across.z, FP.COATS[(q + salt) % FP.COATS.length], { len: 0.62 + H(salt, q, 0xC11) * 0.3 });
        }
        hb(dm, fy + 1.98, e + sg * 0.22, a.d1 - a.d0 - 0.04, 0.03, 0.42, look.wood);
      }
      // a chest of drawers on the inside wall
      if (!small) {
        const cd = put(r, inner, (r.d0 + r.d1) / 2, 1.1, 0.46, 0.6);
        if (cd) {
          kit("credenza", cd, { len: 1.1, h: 0.86, deep: 0.46, n: 2, tone: tone });
          if (plan.tier !== "poor") { rw(r, cd.wall, cd.a, fy + 1.5, 0.02, 0.7, 0.9, 0.03, shade(look.wood, 0.85)); rw(r, cd.wall, cd.a, fy + 1.5, 0.037, 0.6, 0.8, 0.004, 0xaebbc2); }
        }
      }
      // a second bedroom is somebody's: a desk at the window, or a child's things
      if (!r.master && !small && plan.tier !== "poor") {
        const dk = put(r, "back", null, 1.2, 0.66, 0.9, { chair: true }) || put(r, "front", null, 1.2, 0.66, 0.9, { chair: true });
        if (dk) { const p = F.P(dk.d, dk.t); B.furn("desk", p.x, p.z, F.yaw(-dk.dd, -dk.dt), { len: 1.2, deep: 0.62 }); FP.drawLaptop(B, p.x, p.z, fy + 0.745); }
      }
      if (estate && wd >= 7 && dp >= 4.7) {
        const dc = (r.d0+r.d1)/2, tc = (r.t0+r.t1)/2;
        if (r.master) {
          // Wardrobes are on an unbroken partition, leaving the owner's
          // own interactive closet and stash anchors available.
          const run = put(r,"back",tc,2.52,.65,.75,{ noWin:true }) || put(r,inner,dc,2.52,.65,.75,{ noWin:true });
          if (run) {
            const q = at(r,run.wall,run.a,.02), p = F.P(q.d,q.t);
            estate.wardrobeBays(B,p.x,p.z,run.yaw,2.45);
          }
          if (island(r,dc,tc,2.06,.93)) {
            const c = F.P(dc,tc);
            estate.dressIsland(B,c.x,c.z,F.yaw(0,1),1.94);
            rug(dc,tc,2.8,1.72,shade(look.rug,.75));
          }
        } else if ((idx+k)%2) {
          // A reading nook, with both seats facing the table.
          sittingPair(r,dc,inFrom(r,outer,4.88),pick(FP.RUG,idx+18));
        } else {
          // The guest room has its own little lounge facing the partition.
          const t = inFrom(r,outer,wd*.54);
          if (island(r,dc,t,2.08,2.22)) {
            const e = outer === "hi" ? -1 : 1, p = F.P(dc,t-e*.55), q = F.P(dc,t+e*.55);
            B.furn("sofa",p.x,p.z,F.yaw(0,e),{ len:1.97,tone });
            B.furn("coffee",q.x,q.z,F.yaw(0,e),{ len:1.1,deep:.55,tone });
            rug(dc,t,2.58,2.38,pick(FP.RUG,idx+21));
          }
        }
        const pc = put(r,outer,r.d1-.58,.82,.75,.22);
        if (pc) FP.plant(B,pc.x,pc.z,fy,true,salt+idx);
      }
      if (plan.tier === "poor") {
        // a heap of clothes on the floor
        const hp = at(r, inner, (r.d0 + r.d1) / 2 - 0.9, 0.5);
        if (free(r, { d0: hp.d - 0.3, d1: hp.d + 0.3, t0: hp.t - 0.3, t1: hp.t + 0.3 })) { hb(hp.d, fy + 0.04, hp.t, 0.55, 0.08, 0.45, 0x4a5a7a); hb(hp.d + 0.08, fy + 0.1, hp.t - 0.05, 0.36, 0.06, 0.3, 0x2a2a2e); hb(hp.d - 0.1, fy + 0.14, hp.t + 0.04, 0.26, 0.04, 0.22, 0xb8b0a0); }
      }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: T.light === "pendant" ? "dome" : T.light, r: 4.6, i: 0.55 });
    };

    // a WC against wall w of room r at `a` along it, a vanity likewise
    const wcOn = function (r, w, a) {
      const W = wallOf(r, w), p = at(r, w, a, 0), P = F.P(p.d, p.t), inw = dirL(W.dd, W.dt);
      FP.toilet(B, subFrame(P, inw.x, inw.z, r), 0, H(salt, 5, 0x7C1) < 0.3);
      const c = at(r, w, a, 0.34);
      r._keep.push({ d0: c.d - 0.45, d1: c.d + 0.45, t0: c.t - 0.45, t1: c.t + 0.45 });
      const R = F.R(c.d - 0.22, c.d + 0.22, c.t - 0.22, c.t + 0.22);
      B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.42);
      // the paper beside it
      rw(r, w, a + 0.42, fy + 0.7, 0.07, 0.11, 0.11, 0.11, 0xf8f6f0);
    };
    const vanityOn = function (r, w, a) {
      const W = wallOf(r, w), p = at(r, w, a, 0), P = F.P(p.d, p.t), inw = dirL(W.dd, W.dt);
      // the part's frame runs along the wall; the wall is its t = 0
      const runX = Math.abs(inw.z) > 0.5;
      const SF = subFrame(P, runX ? 1 : 0, runX ? 0 : 1, r);
      const s = runX ? Math.sign(inw.z) : Math.sign(inw.x);
      FP.vanity(B, SF, 0, 0, s);
      FP.fbox(B, SF, 0, fy + 1.55, s * 0.06, 0.55, 0.7, 0.12, 0xe4e4e0);
      FP.fbox(B, SF, 0, fy + 1.55, s * 0.1215, 0.53, 0.68, 0.003, 0xaebbc2);
      FP.fbox(B, SF, 0, fy + 1.97, s * 0.05, 0.5, 0.05, 0.08, 0xd8d8d4);
      FP.fbox(B, SF, 0, fy + 1.9445, s * 0.05, 0.46, 0.004, 0.05, 0xfff6e6, { glow: true, faces: 8 });
      B.loot(P.x, P.z, "medicine");
      const c = at(r, w, a, 0.24);
      r._keep.push({ d0: c.d - 0.45, d1: c.d + 0.45, t0: c.t - 0.45, t1: c.t + 0.45 });
      const R = F.R(c.d - (W.d != null ? 0.24 : 0.32), c.d + (W.d != null ? 0.24 : 0.32), c.t - (W.d != null ? 0.32 : 0.24), c.t + (W.d != null ? 0.32 : 0.24));
      B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.86);
    };
    const R_bath = function (r) {
      const dr = r.doors[0] || { wall: "front", a: (r.t0 + r.t1) / 2, w: 0.78 };
      const dw = dr.wall, far = OPP[dw];
      const Wd = wallOf(r, dw), Wf = wallOf(r, far);
      const depth = Wd.deep, width = Wd.hi - Wd.lo;
      // which side wall the open leaf lies on (the door is hung by it)
      const sideLo = dw === "front" || dw === "back" ? "lo" : "front", sideHi = OPP[sideLo];
      const leafW = (dr.a - Wd.lo) <= (Wd.hi - dr.a) ? sideLo : sideHi, otherW = OPP[leafW];
      const utility = r.type === "wc";
      // THE BATH along the far wall, a screen at its tap end, a shower over it
      const tubL = Math.min(1.7, width - 0.06), hasTub = !utility && width >= 1.55 && depth >= 2.3;
      if (hasTub) {
        const ac = leafW === sideLo ? Wd.hi - 0.03 - tubL / 2 : Wd.lo + 0.03 + tubL / 2;
        const sill = winsOn(r, far).reduce(function (m, q) { return Math.min(m, q.y0); }, 9);
        // THE TUB IS A VESSEL: an apron, a back and two ends round a basin 40 cm
        // deep, a rolled rim on top (it was one white box with a grey line on its lid)
        const te = ac + (leafW === sideLo ? 1 : -1) * (tubL / 2 - 0.12);              // the tap end, by the far side wall
        rw(r, far, ac, fy + 0.28, 0.055, tubL, 0.56, 0.08, PORC);                       // the back, on the wall
        rw(r, far, ac, fy + 0.28, 0.725, tubL, 0.56, 0.08, PORC);                       // the apron
        for (const e of [-1, 1]) rw(r, far, ac + e * (tubL / 2 - 0.05), fy + 0.28, 0.39, 0.1, 0.56, 0.59, PORC);   // the ends
        rw(r, far, ac, fy + 0.08, 0.39, tubL - 0.2, 0.16, 0.59, 0xe9edee);             // the basin's floor → 0.16
        rw(r, far, ac, fy + 0.565, 0.735, tubL + 0.02, 0.03, 0.1, 0xfafaf8);           // the rolled rim
        rw(r, far, ac, fy + 0.565, 0.045, tubL + 0.02, 0.03, 0.09, 0xfafaf8);
        rw(r, far, ac, fy + 0.03, 0.76, tubL - 0.1, 0.06, 0.012, 0xdedcd6);            // the apron's shadow line at the floor
        rw(r, far, te - (leafW === sideLo ? 0.12 : -0.12), fy + 0.165, 0.39, 0.05, 0.006, 0.05, CHROME);   // the plug
        rw(r, far, te, fy + 0.66, 0.39, 0.05, 0.14, 0.05, CHROME);
        rw(r, far, te - (leafW === sideLo ? 0.08 : -0.08), fy + 0.72, 0.39, 0.16, 0.03, 0.03, CHROME);
        if (sill > 2.0 || !r.ext[far]) { rw(r, far, te, fy + 1.5, 0.06, 0.022, 1.3, 0.022, CHROME); rw(r, far, te, fy + 2.12, 0.2, 0.2, 0.014, 0.2, CHROME); }
        // a glass screen across the tub's open edge, at the tap end
        rw(r, far, te - (leafW === sideLo ? 0.5 : -0.5), fy + 1.3, 0.77, 0.9, 1.5, 0.01, 0xcfe3ea, { glass: true });
        const c0 = at(r, far, ac - tubL / 2, 0), c1 = at(r, far, ac + tubL / 2, 0.76);
        const body = { d0: Math.min(c0.d, c1.d), d1: Math.max(c0.d, c1.d), t0: Math.min(c0.t, c1.t), t1: Math.max(c0.t, c1.t) };
        r._keep.push(body);
        const R = F.R(body.d0, body.d1, body.t0, body.t1);
        B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.56);
        // a mat before it
        const m = at(r, far, ac, 1.05);
        if (W_isD(far)) rug(m.d, m.t, 0.5, 0.8, look.accent); else rug(m.d, m.t, 0.8, 0.5, look.accent);
      }
      let hasShower = false;
      if (!hasTub && !utility && width >= 1.5 && depth >= 1.7) {
        // no room for a bath: a shower in the far corner away from the door,
        // a low tray, glass on its two open sides, a head on a riser
        hasShower = true;
        const sw = Math.min(0.9, width * 0.45);
        const ac = leafW === sideLo ? Wd.hi - 0.03 - sw / 2 : Wd.lo + 0.03 + sw / 2, e = leafW === sideLo ? -1 : 1;
        rw(r, far, ac, fy + 0.02, 0.02 + sw / 2, sw, 0.04, sw, 0xeeeeec);
        rw(r, far, ac, fy + 1.03, 0.02 + sw, sw, 1.9, 0.01, 0xcfe3ea, { glass: true });
        rw(r, far, ac + e * sw / 2, fy + 1.03, 0.02 + sw * 0.3, 0.01, 1.9, sw * 0.6, 0xcfe3ea, { glass: true });
        rw(r, far, ac, fy + 1.55, 0.05, 0.022, 1.1, 0.022, CHROME);
        rw(r, far, ac, fy + 2.1, 0.2, 0.2, 0.014, 0.2, CHROME);
        rw(r, far, ac, fy + 1.05, 0.03, 0.12, 0.12, 0.02, CHROME);
        const c0 = at(r, far, ac - sw / 2, 0), c1 = at(r, far, ac + sw / 2, sw + 0.04);
        r._keep.push({ d0: Math.min(c0.d, c1.d), d1: Math.max(c0.d, c1.d), t0: Math.min(c0.t, c1.t), t1: Math.max(c0.t, c1.t) });
      }
      // the WC on the wall away from the door's leaf, the vanity past the leaf
      const room = depth - (hasTub ? 0.8 : hasShower ? 0.95 : 0.1);
      const wcX = clamp(room * 0.5, 0.8, room - 0.5);
      wcOn(r, otherW, inFrom(r, dw, wcX));
      const vX = clamp(dr.w + 0.75, 1.2, room - 0.45);
      if (estate && room >= 5.2 && width >= 2.2 && !r.ext[leafW]) {
        const a = inFrom(r,dw,2.43), c = at(r,leafW,a,.02), p = F.P(c.d,c.t);
        estate.vanityRun(B,p.x,p.z,yawOf(leafW),2.16,2);
        const q0 = at(r,leafW,a-1.1,0), q1 = at(r,leafW,a+1.1,.6);
        r._keep.push({ d0:Math.min(q0.d,q1.d), d1:Math.max(q0.d,q1.d), t0:Math.min(q0.t,q1.t), t1:Math.max(q0.t,q1.t) });
        B.loot(p.x,p.z,"medicine");
        const runner = at(r,leafW,a,.93);
        rug(runner.d,runner.t,W_isD(leafW) ? .52 : 1.9, W_isD(leafW) ? 1.9 : .52,look.accent);
      } else if (room >= 1.75) vanityOn(r, leafW, inFrom(r, dw, vX));
      else vanityOn(r, otherW, inFrom(r, dw, clamp(wcX - 0.95, 0.4, room)));
      // a towel on a rail
      const tx = inFrom(r, dw, clamp(wcX + 0.95, 0.9, room - 0.3));
      rw(r, otherW, tx, fy + 1.1, 0.06, 0.5, 0.02, 0.02, CHROME);
      rw(r, otherW, tx, fy + 0.9, 0.075, 0.42, 0.4, 0.035, look.accent);
      if (utility || (depth > 3.5 && plan.tier !== "poor")) {
        // room to spare: the washing machine and a linen cupboard
        const wm = put(r, leafW, inFrom(r, dw, room - 0.45), 0.62, 0.6, 0.5);
        if (wm) {
          // A WASHING MACHINE: the cabinet, the control strip with its dial and
          // the soap drawer, and a round door: a chrome ring (eight bars) round
          // tinted glass. (It was a white box with a dark square on it.)
          const isD = W_isD(wm.wall);
          hb(wm.d, fy + 0.43, wm.t, 0.6, 0.86, 0.6, 0xe9eaea);
          const face = function (off) { return at(r, wm.wall, wm.a, 0.02 + 0.6 + off); };
          const fp = function (off, along, y, w, h, col) { const q = at(r, wm.wall, wm.a + along, 0.02 + 0.6 + off); hb(q.d, y, q.t, isD ? 0.012 : w, h, isD ? w : 0.012, col); };
          fp(0.006, 0, fy + 0.79, 0.58, 0.1, 0xdcdedf);                       // the control strip
          fp(0.012, -0.2, fy + 0.79, 0.14, 0.06, 0xf4f4f2);                   // the soap drawer
          fp(0.016, 0.18, fy + 0.79, 0.05, 0.05, 0x8a8e92);                   // the dial
          fp(0.014, 0.06, fy + 0.79, 0.1, 0.025, 0x1c2a30);                   // the display
          const c = face(0.012), cy = fy + 0.4, rr = 0.17;
          for (let i = 0; i < 8; i++) {
            const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2;
            const p0 = at(r, wm.wall, wm.a + Math.cos(a0) * rr, 0.02 + 0.6 + 0.012), p1 = at(r, wm.wall, wm.a + Math.cos(a1) * rr, 0.02 + 0.6 + 0.012);
            const P0 = F.P(p0.d, p0.t), P1 = F.P(p1.d, p1.t);
            B.beam(P0.x, cy + Math.sin(a0) * rr, P0.z, P1.x, cy + Math.sin(a1) * rr, P1.z, 0.035, 0.03, 0xc9cdd1);
          }
          fp(0.008, 0, cy, 0.24, 0.24, 0x2c3a42);                             // the glass
          fp(0.009, 0, cy, 0.17, 0.3, 0x2c3a42); fp(0.009, 0, cy, 0.3, 0.17, 0x2c3a42);
          void c;
          const R = F.R(wm.R.d0, wm.R.d1, wm.R.t0, wm.R.t1); B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 0.86);
        }
        const lc = put(r, otherW, inFrom(r, dw, room - 0.4), 0.7, 0.42, 0.5, { noWin: true });
        if (lc) kit("wardrobe", lc, { len: 0.7, h: 1.9, deep: 0.42, tone: { wood: 0xe9e6de } });
      }
      if (estate && room >= 6.6 && width >= 2.25) {
        const bench = put(r,leafW,inFrom(r,dw,room-2.0),1.25,.52,.54);
        if (bench) {
          kit("bench",bench,{ len:1.2, back:false, loose:false, tone });
          for (const e of [-1,1]) {
            rw(r,bench.wall,bench.a+.31*e,fy+1.56,.06,.54,.022,.022,CHROME);
            rw(r,bench.wall,bench.a+.31*e,fy+1.27,.082,.48,.61,.045,e<0?WHITE:look.linen);
          }
        }
      }
      const c = at(r, dw, (Wd.lo + Wd.hi) / 2, depth * 0.45), cp = F.P(c.d, c.t);
      B.light(cp.x, cp.z, { kind: "dome", r: 3.6, i: 0.7, rect: loc(r) });
      void Wf;
    };
    function W_isD(w) { return w === "front" || w === "back"; }

    const R_store = function (r) {
      // wardrobes along the inside wall, boxes, a mirror: a dressing room, or
      // the room the house keeps its things in
      const inner = innerOf(r);
      const n = Math.max(1, Math.min(3, Math.floor((r.d1 - r.d0 - 0.4) / 1.25)));
      for (let i = 0; i < n; i++) {
        const wp = put(r, inner, r.d0 + 0.75 + i * 1.25, 1.2, 0.6, 0.5);
        if (wp) kit("wardrobe", wp, { len: 1.2, h: 2.1, deep: 0.6, tone: { wood: r.type === "dress" ? 0xe9e6de : look.wood } });
      }
      const outer = OPP[inner];
      if (r.type === "dress") {
        const mp = put(r, outer, (r.d0 + r.d1) / 2, 0.7, 0.05, 0.6, { noWin: true });
        if (mp) { rw(r, outer, mp.a, fy + 1.0, 0.03, 0.6, 1.7, 0.03, shade(look.wood, 0.85)); rw(r, outer, mp.a, fy + 1.0, 0.047, 0.5, 1.6, 0.004, 0xaebbc2); }
      } else {
        for (let q = 0; q < 4; q++) {
          const bp = put(r, outer, r.d0 + 0.6 + q * 0.7, 0.55, 0.5, 0.2);
          if (bp) hb(bp.d, fy + 0.2 + (q & 1) * 0.06, bp.t, 0.5, 0.4 + (q & 1) * 0.12, 0.44, [0xb89468, 0xa98556, 0xc4a070][q % 3]);
        }
      }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: T.light === "pendant" ? "dome" : T.light, r: 4, i: 0.5 });
    };

    const R_great = function (r) {
      // the cottage's one room: cooking on the bathroom's wall, a table by it,
      // the sofa under the front window facing the television on the back wall
      const s = plan.s, g = plan.g || {};
      const kSide = s > 0 ? "lo" : "hi", lSide = OPP[kSide];
      let ran = false;
      if (g.tD != null) {
        const a0 = s > 0 ? r.t0 + 0.08 : r.t1 - 0.08, a1 = s > 0 ? g.tD - 0.1 : g.tD + 0.1;
        if (Math.abs(a1 - a0) >= 1.9) ran = kitchenRun(r, "back", a0, a1);
      }
      if (!ran) ran = kitchenRun(r, kSide, r.d0 + 0.1, r.d1 - 0.1);
      const kc = s > 0 ? r.t0 + 1.7 : r.t1 - 1.7;
      const tb = tableSet(r, r.d0 + Math.min(1.25, (r.d1 - r.d0) * 0.36), kc, 1.0, 0.8, 2, false);
      if (tb) B.light(tb.x, tb.z, { kind: plan.tier === "poor" ? "bulb" : "pendant", drop: 0.75, r: 3.6, i: 0.55, rect: loc(r), shade: look.accent });
      const lc = s > 0 ? (0.9 + r.t1) / 2 : (r.t0 - 0.9) / 2;
      const sofaLen = Math.min(T.sofa, Math.abs((s > 0 ? r.t1 : r.t0) - (s > 0 ? 0.9 : -0.9)) - 0.5);
      const tv = put(r, "back", lc, Math.max(1.2, T.tv), 0.42, 0.5);
      const sofa = sofaLen >= 1.5 ? put(r, "front", tv ? tv.a : lc, sofaLen, 0.9, 0.8) : null;
      if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, Math.max(1.2, T.tv));
      if (sofa) {
        kit("sofa", sofa, { len: sofaLen, tone: tone });
        const ct = at(r, "front", sofa.a, 0.02 + 0.9 + 0.5), cp = F.P(ct.d, ct.t);
        B.furn("coffee", cp.x, cp.z, sofa.yaw, { len: Math.min(1.1, sofaLen - 0.6), deep: 0.5, tone: tone });
        rug(ct.d, ct.t, 1.9, sofaLen + 0.4, look.rug);
      }
      const ac = put(r, lSide, r.d0 + (r.d1 - r.d0) * 0.5, 0.95, 0.92, 0.4);
      if (ac && plan.tier !== "poor") kit("armchair", ac, { tone: tone });
      lightAt(r, (r.d0 + r.d1) / 2, lc, { kind: T.light, drop: 0.5, r: 5 });
      if (r.d0 < 0.1) {
        // compact cottage with no separate foyer wall: define a clear entry
        // vestibule zone right inside the front door (mat, tile apron, coats, shoes)
        hb(0.65, fy + 0.005, 0, 1.25, 0.01, 1.5, 0xd8d3c8, { faces: 4 });
        hb(0.32, fy + 0.008, 0, 0.5, 0.014, 0.9, 0x4a3a2a, { faces: 4 });
        const cc = FP.COATS[(H(salt, 13, 0xC0A) * FP.COATS.length) | 0];
        const hSide = s > 0 ? -0.95 : 0.95;
        if (r.t0 < hSide - 0.4 && r.t1 > hSide + 0.4) {
          coatRail(r, "front", hSide, fy + 1.72, 0.56, 3, [{ col: cc }]);
          shoePair(r, "front", hSide, 0.2, 0x2a2420);
        }
      }
      void lSide;
    };

    /* ---- ROOMS OFF A CORRIDOR (house_plan.js lodging: the inn, the
       flophouse, the bunkhouse, the flats) -------------------------------- */
    const sideOf = function (r) { const sd = r.sd || 1; return { sd: sd, outer: sd > 0 ? "hi" : "lo", spine: sd > 0 ? "lo" : "hi" }; };
    // a bed: its head on wall w at P (from put), drawn and filed; nightstands where they fit
    const bedAt = function (r, w, P, L, wide, ns, idx, duvet) {
      const W = wallOf(r, w);
      const c = at(r, w, P.a, 0.14 + L / 2), cp = F.P(c.d, c.t);
      const bd = B.furn("bed", cp.x, cp.z, F.yaw(-W.dd, -W.dt), { len: L, wide: wide, tone: { linen: 0xe8e8ee, duvet: duvet, frame: tone.frame } });
      if (bd && bd.beds && bd.beds[0]) r._bedRec = r._bedRec || bd.beds[0];
      B.loot(cp.x, cp.z, "mattress");
      if (ns) for (const e of ns) {
        const na = P.a + e * (wide / 2 + 0.3);
        if (na < W.lo + 0.24 || na > W.hi - 0.24) continue;
        const n0 = at(r, w, na, 0.25);
        const ty = FP.nightstand(B, G, n0.d, n0.t, look.wood, W.dd, W.dt);
        const lq = F.P(n0.d, n0.t);
        FP.tableLamp(B, lq.x, lq.z, ty, { rect: loc(r) });
      }
      return { c: c, x: cp.x, z: cp.z, yaw: F.yaw(-W.dd, -W.dt) };
    };
    const R_corridor = function (r) {
      const tc = (r.t0 + r.t1) / 2, len = r.d1 - r.d0;
      const S = plan.stair, walk = S ? (S.open > 0 ? [S.lane[1], r.t1] : [r.t0, S.lane[0]]) : [r.t0, r.t1];
      const wc = (walk[0] + walk[1]) / 2, ww = walk[1] - walk[0];
      // a runner down the walk, a light every three metres
      rug(len / 2 + 0.2, wc, len - 1.0, Math.min(0.9, ww - 0.45), plan.use === "flop" ? shade(look.rug, 0.7) : look.rug);
      const nL = Math.max(2, Math.round(len / 3));
      for (let i = 0; i < nL; i++) lightAt(r, r.d0 + len * (i + 0.5) / nL, wc, { kind: "dome", r: 3.6, i: 0.5 });
      if (k === 0) {
        hb(0.35, fy + 0.007, 0, 0.55, 0.014, 1.1, 0x3a2e24, { faces: 4 });
        // Flat blocks (Dock Row Flats, Quay Flats, etc.): dress the front of the
        // ground-floor corridor as a real apartment entrance lobby (mailboxes,
        // door-entry panel, notice board) instead of a bare blank hallway.
        if (plan.use === "flats" && CBZ.homeProps) {
          const mbWall = S && S.open > 0 ? "hi" : "lo";
          const nbWall = OPP[mbWall];
          const pM = at(r, mbWall, 1.2, 0.02), qM = F.P(pM.d, pM.t), yM = yawOf(mbWall);
          const pE = at(r, mbWall, 0.34, 0.02), qE = F.P(pE.d, pE.t);
          try { CBZ.homeProps.mailboxes(B, qM.x, qM.z, yM, 3, 3); } catch (e) {}
          try { CBZ.homeProps.entryPanel(B, qE.x, qE.z, yM); } catch (e) {}
          if (!S) {
            const pN = at(r, nbWall, 1.15, 0.02), qN = F.P(pN.d, pN.t);
            try { CBZ.homeProps.noticeBoard(B, qN.x, qN.z, yawOf(nbWall), 1.0, 5); } catch (e) {}
          }
        }
      }
      // the number by every door (a brass plate on the corridor side)
      for (const dr of r.doors) {
        if (dr.w > 1.2) continue;
        const wl = dr.wall, pa = dr.a + dr.w / 2 + 0.16;
        rw(r, wl, pa, fy + 1.5, 0.008, 0.12, 0.08, 0.01, plan.use === "flats" ? 0x2a2a2a : 0xb99347);
      }
      // a plant at the corridor's far end, an extinguisher on the wall by the stair
      const pe = F.P(r.d1 - 0.4, wc);
      if (ww > 1.4) FP.plant(B, pe.x, pe.z, fy, true, salt + k);
      const exW = S && S.open > 0 ? "hi" : "lo";
      for (let ed = Math.min(r.d1 - 1.0, (S ? S.dT : 3) + 0.6); ed > 0.8; ed -= 0.35) {
        const ex = at(r, exW, ed, 0.09);
        if (!free(r, { d0: ed - 0.2, d1: ed + 0.2, t0: ex.t - 0.15, t1: ex.t + 0.15 })) continue;
        hb(ex.d, fy + 0.95, ex.t, 0.16, 0.5, 0.16, 0xb3221c);
        hb(ex.d, fy + 1.24, ex.t, 0.06, 0.08, 0.06, 0x222222);
        break;
      }
    };
    const R_office = function (r) {
      const O = sideOf(r), hatch = r.doors.filter(function (d) { return d.hatch; })[0];
      if (!hatch) return;
      // THE COUNTER: across the hatch, just inside it, with a lift flap at the
      // far end for the clerk; a bell and the register on it
      const FL = 0.94;                                       // (as wide as a room door: a body is 0.76, and at 0.62 nobody got behind his own counter)
      const cL = hatch.w - FL, ca = hatch.a - FL / 2;
      const W = wallOf(r, O.spine);
      const p0 = at(r, O.spine, ca, 0.3);
      if (W.d == null) {
        hb(p0.d, fy + 0.5, p0.t, cL, 1.0, 0.56, shade(look.wood, 0.8));                      // the front
        hb(p0.d, fy + 1.03, p0.t + O.sd * 0.03, cL + 0.06, 0.05, 0.66, 0x3a3430);              // the top
        hb(p0.d, fy + 0.85, p0.t + O.sd * 0.29, cL - 0.04, 0.03, 0.04, 0x2a2622);             // the staff shelf's lip
        hb(p0.d + 0.25, fy + 1.1, p0.t, 0.08, 0.06, 0.08, 0xc9a34a);                          // the bell
        hb(p0.d - 0.3, fy + 1.068, p0.t + O.sd * 0.08, 0.34, 0.025, 0.24, 0x5a2a22);          // the register
        hb(p0.d - 0.3, fy + 1.082, p0.t + O.sd * 0.08, 0.32, 0.004, 0.22, 0xf2eee2);
        const fl0 = at(r, O.spine, hatch.a + hatch.w / 2 - FL / 2, 0.3);
        hb(fl0.d, fy + 1.55, fl0.t + O.sd * 0.26, FL - 0.06, 1.0, 0.04, shade(look.wood, 0.8));    // the flap, up against its post
        const R = F.R(p0.d - cL / 2, p0.d + cL / 2, Math.min(p0.t - 0.28, p0.t + 0.28), Math.max(p0.t - 0.28, p0.t + 0.28));
        B.solid(R.x0, R.x1, R.z0, R.z1, fy, fy + 1.05);
        r._keep.push({ d0: p0.d - cL / 2 - 0.1, d1: hatch.a + hatch.w / 2 + 0.1, t0: Math.min(p0.t, p0.t + O.sd * 1.4), t1: Math.max(p0.t, p0.t + O.sd * 1.4) });
      }
      // the key board on the back wall: a hook and a fob for every room
      const kb = at(r, "back", (r.t0 + r.t1) / 2 + O.sd * 0.2, 0.02);
      hb(kb.d, fy + 1.6, kb.t, 0.03, 0.6, 0.9, shade(look.wood, 0.7));
      for (let i = 0; i < 12; i++) {
        const kt = kb.t - 0.36 + (i % 6) * 0.144, ky = fy + 1.75 - Math.floor(i / 6) * 0.28;
        hb(kb.d - 0.03, ky, kt, 0.03, 0.012, 0.012, 0xb99347);
        if (H(salt, i, 0xB0A) < 0.7) hb(kb.d - 0.035, ky - 0.07, kt, 0.012, 0.1, 0.035, [0xb3221c, 0x2a5a9a, 0x3a7a3a][i % 3]);
      }
      // the clerk's desk and chair, a filing cabinet, a safe-coloured cash box
      const dk = put(r, O.outer, (r.d0 + r.d1) / 2, 1.2, 0.62, 0.8, { chair: true });
      if (dk) { B.furn("desk", dk.x, dk.z, F.yaw(-dk.dd, -dk.dt), { len: 1.2, deep: 0.6 }); FP.tableLamp(B, F.P(dk.d, dk.t).x, F.P(dk.d, dk.t).z, fy + 0.745, { rect: loc(r) }); }
      const fc = put(r, "back", O.sd > 0 ? r.t1 - 0.4 : r.t0 + 0.4, 0.48, 0.62, 0.5);
      if (fc) { hb(fc.d, fy + 0.66, fc.t, W_isD("back") ? 0.6 : 0.46, 1.32, W_isD("back") ? 0.46 : 0.6, 0x7d8288); for (let q = 0; q < 4; q++) { const f2 = at(r, "back", fc.a, 0.62 + 0.004); hb(f2.d, fy + 0.2 + q * 0.32, f2.t, 0.012, 0.27, 0.4, 0x8a9096); } }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "dome", r: 4.2, i: 0.6 });
    };
    const R_guest = function (r, idx) {
      let inBed = null; r._bedRec = null;                     // (the floor may have stood here before, with another bed)
      const O = sideOf(r), L = 2.05, len = r.d1 - r.d0, zone = r.t1 - r.t0;
      // the entry's mouth into the bedroom stays clear
      if (r.alc) r._keep.push({ d0: r.alc.d0 + (r.ens === "a" ? 0.45 : 0), d1: r.alc.d1 - (r.ens === "z" ? 0.45 : 0), t0: O.sd > 0 ? r.t0 : r.t1 - 0.8, t1: O.sd > 0 ? r.t0 + 0.8 : r.t1, way: true });
      const wide = len >= 3.6 || r.master ? 1.5 : 1.35;
      // the bed's head on the wall behind the shower room, along the room
      const headW = r.ens === "z" || r.endBath === "z" ? "back" : "front";
      let head = null, P = null, ns = [-1, 1];
      for (const whole of [true, false]) {
        if (P) break;
        r._whole = whole; ns = [-1, 1]; head = null;
        if (len >= L + 0.16 + 0.75) {
          P = put(r, headW, null, wide + 1.0, L + 0.16, 0, { gap: 0 });
          if (!P) { P = put(r, headW, O.sd > 0 ? r.t1 : r.t0, wide + 0.5, L + 0.16, 0, { gap: 0 }); ns = [O.sd > 0 ? -1 : 1]; }
          if (P) head = headW;
        }
        if (!P && zone >= L + 0.16) { P = put(r, O.outer, null, wide + 0.5, L + 0.16, 0, { gap: 0 }); head = O.outer; ns = [1]; }
        if (!P && zone >= L + 0.16) { P = put(r, O.outer, null, wide + 0.1, L + 0.16, 0, { gap: 0 }); head = O.outer; ns = null; }
        if (!P) { P = put(r, OPP[headW], null, wide + 0.1, L + 0.16, 0, { gap: 0 }); head = OPP[headW]; ns = null; }
      }
      r._whole = false;
      if (P) {
        const bd = bedAt(r, head, P, L, wide, ns, idx, pick(FP.LINEN, 30 + idx));
        art(r, head, P.a, fy + 1.55, Math.min(1.1, wide), 0.6, FP.ART[(H(salt + idx, 9, 0xA27) * FP.ART.length) | 0]);
        if (plan.use === "inn" && plan.lot) inBed = bd;
        else if (plan.use === "flats" && roomer(r, 0, r._bedRec, bd, bd.yaw)) { /* (his) */ }
        else if (PP && r._bedRec) { const i = nextBed(r); if (i >= 0) B.person(PP.spec(i, "bed", { x: bd.x, z: bd.z, face: bd.yaw, bed: r._bedRec })); }
        else if (r._bedRec && !owned && H(salt, 40 + idx, 0x9E4) < 0.35) B.person({ x: bd.x, z: bd.z, face: bd.yaw, bed: r._bedRec, when: HH ? isAbed : "night", opts: { resident: true }, after: after });
        // the TV on a dresser across from the foot of the bed
        const tv = put(r, OPP[head], P.a, 1.1, 0.42, 0.4) || put(r, O.outer, null, 1.1, 0.42, 0.5);
        if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, 1.1);
      }
      // a small table and a chair at the window
      const tb = put(r, O.outer, null, 0.75, 0.6, 0.55);
      if (tb) { B.furn("table", tb.x, tb.z, tb.yaw, { len: 0.75, deep: 0.6, seats: 1, tone: { wood: look.wood, cloth: look.sofa } }); hb(tb.d, fy + 0.77, tb.t, 0.2, 0.02, 0.28, 0xf2eee2); }
      // the wardrobe in the entry, across from the shower room's door
      const own = plan.spots.wardrobe && plan.spots.wardrobe.room === r;
      const wOpt = { len: 1.0, h: 2.0, deep: 0.58, tone: { wood: look.wood } };
      if (own) { const sp = plan.spots.wardrobe, p = F.P(sp.d, sp.t); if (B.furn("wardrobe", p.x, p.z, F.yaw(-sp.fd, -sp.ft), Object.assign({}, wOpt, { len: 1.2 }))) B.loot(p.x, p.z, "closet"); }
      else if (r.alc) {
        const a = r.alc, far = r.ens === "a", dC = far ? a.d1 - 0.31 : a.d0 + 0.31, tC = (a.t0 + a.t1) / 2, p = F.P(dC, tC);
        if (a.d1 - a.d0 >= 1.5 && B.furn("wardrobe", p.x, p.z, F.yaw(far ? -1 : 1, 0), Object.assign({}, wOpt, { len: Math.min(1.0, a.t1 - a.t0 - 0.9) }))) B.loot(p.x, p.z, "closet");
      } else {
        const wp = put(r, OPP[head || "front"], null, 1.0, 0.58, 0.5, { noWin: true });
        if (wp && kit("wardrobe", wp, wOpt)) B.loot(wp.x, wp.z, "closet");
      }
      // a luggage rack by the wardrobe, a lamp in the entry
      if (r.alc) { const a = r.alc, p = F.P((a.d0 + a.d1) / 2, (a.t0 + a.t1) / 2); B.light(p.x, p.z, { kind: "can", r: 2.6, i: 0.45, rect: loc(a) }); }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: plan.tier === "poor" ? "bulb" : "dome", r: 4.2, i: 0.55 });
      if (inBed && !owned) lodge(r, idx, inBed);
    };
    /* WHO HAS THIS ROOM TONIGHT. One room of an inn is somebody's with a reason
       (city/motelnight.js, the neighbour of a motel's cheap room); in about one of
       three of the others a guest is asleep. The landlady's spare room is nobody's.
       At night a room with somebody in it is bolted: knock, or kick it in and he
       has something to say about it (city/fitout_plans.js, a tenant's ladder). */
    const lodge = function (r, idx, bd) {
      const MN = CBZ.cityMotelNight, lot = plan.lot, O = sideOf(r), sd = O.sd;
      if (CBZ.cityLodgingLets && CBZ.cityLodgingLets(plan) === r) return;
      const dr = (r.alcDoors || r.doors).filter(function (q) { return q.wall === O.spine && q.leaf; })[0]; if (!dr) return;
      const cy = Math.cos(fy0), sy = Math.sin(fy0), W = function (d, t) { const p = F.P(d, t); return { x: B.ox + p.x * cy + p.z * sy, z: B.oz - p.x * sy + p.z * cy }; };
      const ts = r.alc ? (sd > 0 ? r.alc.t0 : r.alc.t1) : sd > 0 ? r.t0 : r.t1, nl = dirL(0, -sd), nx = nl.x * cy + nl.z * sy, nz = -nl.x * sy + nl.z * cy;
      const c = W((r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2), dp = W(dr.a, ts), rm = function (d, t) { const p = W(d, t), dx = p.x - c.x, dz = p.z - c.z; return [dx * nz - dz * nx, dx * nx + dz * nz]; };
      const door = (plan.doors || []).filter(function (q) { return q.label === "room " + r.n && Math.hypot(q.x - dp.x, q.z - dp.z) < 0.8; })[0] || null;
      const rec = { label: String(r.n), x: c.x, z: c.z, gy: y0, nx: nx, nz: nz, door: door, walk: W(dr.a, ts - sd * 0.75), site: lot, inn: true, sill: rm(dr.a, ts + sd * 0.65), via: r.alc ? rm(dr.a, (sd > 0 ? r.t0 : r.t1) + sd * 0.3) : null,
        bag: rm(bd.c.d, bd.c.t), bagY: 0.66 };
      rec.inside = function (q) {
        if (Math.abs((q.y || 0) - y0) > 1.8) return false; const dx = q.x - B.ox, dz = q.z - B.oz, lx = dx * cy - dz * sy, lz = dx * sy + dz * cy, o = F.P(0, 0), ux = F.P(1, 0), ut = F.P(0, 1);
        const d = (lx - o.x) * (ux.x - o.x) + (lz - o.z) * (ux.z - o.z), t = (lx - o.x) * (ut.x - o.x) + (lz - o.z) * (ut.z - o.z), a = r.alc;
        return (d > r.d0 && d < r.d1 && t > r.t0 && t < r.t1) || !!(a && d > a.d0 && d < a.d1 && t > a.t0 && t < a.t1);
      };
      // clear floor to stand on, and to walk between: the far end first, then one within a few steps of it, then another
      const ok = function (d, t, m) { return free(r, { d0: d - m, d1: d + m, t0: t - m, t1: t + m }); }, clear = function (a, b) { const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.15); for (let i = 1; i < n; i++) if (!ok(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0.2)) return false; return true; };
      const mouth = [dr.a, (sd > 0 ? r.t0 : r.t1) + sd * 0.3], cand = []; for (let d = r.d0 + 0.3; d <= r.d1 - 0.3; d += 0.2) for (let t = r.t0 + 0.3; t <= r.t1 - 0.3; t += 0.2) if (ok(d, t, 0.25)) cand.push([d, t]);
      const far = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
      const reach = cand.filter(function (q) { return clear(mouth, q); }); if (!reach.length) reach.push(mouth);
      const p0 = reach.reduce(function (a, b) { return far(b, mouth) > far(a, mouth) ? b : a; }), p1 = reach.reduce(function (a, b) { return Math.abs(far(b, p0) - 1.3) < Math.abs(far(a, p0) - 1.3) && clear(b, p0) ? b : a; }, mouth), p2 = reach.reduce(function (a, b) { return far(b, p0) + far(b, p1) > far(a, p0) + far(a, p1) && clear(b, p1) && clear(b, p0) ? b : a; }, p1);
      const s0 = rm(p0[0], p0[1]), s1 = rm(p1[0], p1[1]), s2 = rm(p2[0], p2[1]); rec.spots = { couple: [[s0, s1], [s2, s1], [s0, s1]], bag: [[s0], [s1], [s2]], hiding: [[s0], [s1], [s0]] }; rec._pts = [mouth, p0, p1, p2];

      let I = MN ? MN.place(lot) : null;
      if (MN && (!I || I.plan !== plan)) I = MN.place(lot, { plan: plan, inn: true, any: true, lets: [], rooms: {}, labels: null, get next() {
        if (!this.labels) { const spare = CBZ.cityLodgingLets ? CBZ.cityLodgingLets(plan) : null; this.labels = []; for (const f of plan.floors) for (const q of f.rooms) if (q.type === "guest" && q !== spare) this.labels.push(String(q.n)); }
        const q = this.rooms[MN.pick(lot, this.labels)]; return q && q.alive() ? q : null; } });
      const bedRec = r._bedRec; rec.alive = function () { return !CBZ.propBeds || CBZ.propBeds.indexOf(bedRec) >= 0; };
      if (I) I.rooms[rec.label] = rec;
      const his = function () { return !!I && I.next === rec; }, dark = function () { return (CBZ.nightAmount == null ? 0 : CBZ.nightAmount) > 0.45; };
      let man = null; const HR = RS && RS.roomId ? RS.byId(RS.roomId("inn", B.ox, B.oz, k, fl.rooms.indexOf(r))) : null;
      if (HR && bedRec && FP.folk) {       // (who has the room these three nights: city/residents.js)
        const home = { room: true, id: door ? door.id : "", door: door, warned: false, x0: 0, x1: 0, z0: 0, z1: 0, y: y0, dx: dp.x, dz: dp.z, inX: -nx, inZ: -nz, inside: rec.inside }, Q = FP.folk(HR, home, { off: his }), S = Q.spec(0, "bed", { x: bd.x, z: bd.z, face: bd.yaw, bed: bedRec }), was = S.after;
        S.after = function (ped) { man = ped; was(ped); }; B.person(S); const U0 = Q.spec(0, "up", { x: F.P(p1[0], p1[1]).x, z: F.P(p1[0], p1[1]).z, face: bd.yaw }), w2 = U0.after; U0.after = function (ped) { man = ped; w2(ped); }; B.person(U0);
      } else if (!HR && bedRec && H(salt, 40 + idx, 0x9E4) < 0.35) {
        const home = { room: true, id: door ? door.id : "", door: door, warned: false, x0: 0, x1: 0, z0: 0, z1: 0, y: y0, dx: dp.x, dz: dp.z, inX: -nx, inZ: -nz, inside: rec.inside };
        B.person({ x: bd.x, z: bd.z, face: bd.yaw, bed: bedRec, when: function () { return dark() && !his(); }, opts: { resident: true, job: "guest" }, after: function (ped) { man = ped; if (FP.tenantIn) FP.tenantIn(ped, home); } });
      }
      if (door) {
        door.motelRoom = rec; door.noForce = false; door.lodger = function () { return man && !man.dead && man._propBed && dark() && !his() ? man : null; };
        door.free = function (d) { return !!d.forced || !(MN && MN.someone(d)); };
      }
    };
    // A SHOWER ROOM: a shower in the far corner away from the door's leaf,
    // the WC beside it (or on the leaf's wall past the leaf), a basin by the door
    const R_ensuite = function (r) {
      const dr = r.doors[0]; if (!dr) return;
      const dw = dr.wall, far = OPP[dw], Wd = wallOf(r, dw);
      const width = Wd.hi - Wd.lo, depth = Wd.deep;
      const sideLo = W_isD(dw) ? "lo" : "front", sideHi = OPP[sideLo];
      const leafW = (dr.a - Wd.lo) <= (Wd.hi - dr.a) ? sideLo : sideHi, otherW = OPP[leafW];
      const sw = width >= 1.55 ? 0.82 : 0.72;
      // the shower: a tray, glass on its open sides, the riser and the head
      const ac = leafW === sideLo ? Wd.hi - 0.02 - sw / 2 : Wd.lo + 0.02 + sw / 2, e = leafW === sideLo ? -1 : 1;
      rw(r, far, ac, fy + 0.025, 0.02 + sw / 2, sw, 0.05, sw, 0xeeeeec);
      rw(r, far, ac, fy + 0.052, 0.02 + sw / 2, 0.12, 0.004, 0.12, 0x9aa0a4, { faces: 4 });            // the drain
      rw(r, far, ac + e * sw / 2, fy + 1.05, 0.02 + sw / 2, 0.01, 1.95, sw, 0xcfe3ea, { glass: true });  // the side panel
      rw(r, far, ac + e * sw * 0.2, fy + 1.05, 0.02 + sw, sw * 0.55, 1.95, 0.01, 0xcfe3ea, { glass: true });   // the fixed front pane
      rw(r, far, ac + e * sw / 2, fy + 1.05, 0.02 + sw, 0.025, 1.95, 0.025, CHROME);                      // its post
      rw(r, far, ac, fy + 1.4, 0.045, 0.022, 1.05, 0.022, CHROME);
      rw(r, far, ac, fy + 1.95, 0.17, 0.022, 0.022, 0.26, CHROME);
      rw(r, far, ac, fy + 1.93, 0.28, 0.2, 0.018, 0.2, CHROME);
      rw(r, far, ac, fy + 1.1, 0.04, 0.14, 0.14, 0.03, CHROME);
      const s0 = at(r, far, ac - sw / 2, 0), s1 = at(r, far, ac + sw / 2, sw + 0.04);
      r._keep.push({ d0: Math.min(s0.d, s1.d), d1: Math.max(s0.d, s1.d), t0: Math.min(s0.t, s1.t), t1: Math.max(s0.t, s1.t) });
      // the WC: on the far wall at the leaf's corner where there is width, else on the leaf's wall past the leaf
      if (width - sw >= 0.78) wcOn(r, far, leafW === sideLo ? Wd.lo + 0.42 : Wd.hi - 0.42);
      else wcOn(r, leafW, inFrom(r, dw, Math.max(dr.w + 0.32, depth - 0.42)));
      // the basin by the door on the other wall, with its mirror
      if (depth - sw >= 0.66) vanityOn(r, otherW, inFrom(r, dw, 0.36));
      rw(r, leafW, inFrom(r, dw, Math.min(depth - 0.3, dr.w + 0.35)), fy + 1.15, 0.05, 0.45, 0.02, 0.02, CHROME);
      rw(r, leafW, inFrom(r, dw, Math.min(depth - 0.3, dr.w + 0.35)), fy + 0.95, 0.065, 0.4, 0.38, 0.03, look.accent);
      const c = at(r, dw, (Wd.lo + Wd.hi) / 2, depth * 0.5), cp = F.P(c.d, c.t);
      B.light(cp.x, cp.z, { kind: "dome", r: 2.8, i: 0.7, rect: loc(r) });
    };
    const R_cubicle = function (r, idx) {
      const O = sideOf(r), L = 1.95;
      // a single bed with its head on the window wall, a chair, a hook rail
      const P = put(r, O.outer, null, 0.95, L + 0.1, 0.5, { gap: 0 }) || put(r, "back", null, 0.95, L + 0.1, 0.5, { gap: 0 });
      if (P) bedAt(r, P.wall, P, L, 0.9, null, idx, pick([0x6a6a5a, 0x5a6a7a, 0x7a5a4a, 0x8a8a7a], 50 + idx));
      const ch = put(r, "front", null, 0.5, 0.5, 0.5);
      if (ch) B.furn("chair", ch.x, ch.z, ch.yaw, {});
      const cs = put(r, "back", null, 0.6, 0.42, 0.5);
      if (cs) { kit("credenza", cs, { len: 0.6, h: 0.75, deep: 0.42, n: 2, tone: { wood: 0x7a6a58 } }); hb(cs.d, fy + 0.8, cs.t, 0.18, 0.1, 0.12, 0x3a3a3a); }
      const hw = O.spine, ha = Math.max(r.d0 + 0.45, Math.min(r.d1 - 0.45, (r.d0 + r.d1) / 2 + 0.6));
      const cc = FP.COATS[(H(salt, idx, 0xC0B) * FP.COATS.length) | 0];
      coatRail(r, hw, ha, fy + 1.7, 0.6, 3, [{ col: cc }]);
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "bulb", r: 3.2, i: 0.5 });
    };
    // A BUNK BED: two frames on four corner posts, a ladder at the foot, a
    // guard rail on the top bunk; the lower bunk is a bed you can sleep in
    const bunk = function (r, w, P, idx) {
      const W = wallOf(r, w), L = 1.95, wd = 0.9;
      const c = at(r, w, P.a, 0.14 + L / 2), cp = F.P(c.d, c.t), yaw = F.yaw(-W.dd, -W.dt);
      const bd = B.furn("bed", cp.x, cp.z, yaw, { len: L, wide: wd, tone: { linen: 0xe8e8ee, duvet: pick([0x5a6a4a, 0x4a5a6a, 0x7a4a3a], 60 + idx), frame: 0x3a3a3a } });
      if (bd && bd.beds && bd.beds[0] && !r._bedRec) r._bedRec = bd.beds[0];
      r._bunk = bd && bd.beds && bd.beds[0] ? { rec: bd.beds[0], x: cp.x, z: cp.z, yaw: yaw } : null;
      const hb2 = function (dl, y, tl, sd, h, st, col) {          // in the bunk's own (along w, off w) terms
        const p = at(r, w, P.a + tl, 0.14 + L / 2 + dl);
        if (W.d != null) hb(p.d, y, p.t, sd, h, st, col, { free: true, faces: 63 }); else hb(p.d, y, p.t, st, h, sd, col, { free: true, faces: 63 });
      };
      const STEEL = 0x3a3d40;
      for (const a of [-1, 1]) for (const b2 of [-1, 1]) hb2(b2 * (L / 2 + 0.02), fy + 0.9, a * (wd / 2 + 0.02), 0.05, 1.8, 0.05, STEEL);      // posts
      for (const a of [-1, 1]) hb2(0, fy + 1.12, a * (wd / 2 + 0.02), L + 0.04, 0.08, 0.04, STEEL);                                         // upper side rails
      for (const b2 of [-1, 1]) hb2(b2 * (L / 2 + 0.02), fy + 1.12, 0, 0.04, 0.08, wd, STEEL);                                             // upper end rails
      hb2(0, fy + 1.15, 0, L - 0.04, 0.03, wd - 0.04, 0x6a5a48);                                                                          // the slats' board
      hb2(0, fy + 1.24, 0, L - 0.08, 0.15, wd - 0.08, 0xe8e8ee);                                                                          // mattress
      hb2(-L * 0.12, fy + 1.33, 0, L * 0.66, 0.05, wd - 0.06, pick([0x6a4a3a, 0x3a4a5a, 0x5a5a4a], 70 + idx));                          // blanket
      hb2(L / 2 - 0.3, fy + 1.36, 0, 0.36, 0.1, wd - 0.3, 0xf2f2f0);                                                                      // pillow
      for (const b2 of [-1, 1]) hb2(b2 * (L / 2 - 0.55) + 0.1, fy + 1.5, wd / 2 + 0.02, 0.03, 0.22, 0.03, STEEL);                       // guard rail posts
      hb2(0.1, fy + 1.6, wd / 2 + 0.02, L - 1.0, 0.03, 0.03, STEEL);                                                                      // guard rail
      // the ladder at the foot, on the open side
      for (const q of [-1, 1]) hb2(-(L / 2 - 0.2) + q * 0.17, fy + 0.65, wd / 2 + 0.06, 0.03, 1.3, 0.03, STEEL);
      for (let i = 0; i < 4; i++) hb2(-(L / 2 - 0.2), fy + 0.35 + i * 0.25, wd / 2 + 0.06, 0.34, 0.025, 0.025, STEEL);
      B.loot(cp.x, cp.z, "mattress");
    };
    const R_bunks = function (r, idx) {
      const O = sideOf(r), L = 1.95;
      // bunks with their heads on the side walls (the room's partitions), lockers by the door
      let n = 0;
      for (const w of ["front", "back"]) {
        const W = wallOf(r, w), span = W.hi - W.lo;
        const m = Math.max(1, Math.min(2, Math.floor((span - 0.9) / 1.4)));
        for (let i = 0; i < m; i++) {
          const pref = O.sd > 0 ? W.hi - 0.6 - i * 1.4 : W.lo + 0.6 + i * 1.4;
          const P = put(r, w, pref, 1.05, L + 0.16, 0.55, { gap: 0 });
          if (P) { bunk(r, w, P, idx * 4 + n); if (n < 2 && r._bunk) roomer(r, n, r._bunk.rec, r._bunk, r._bunk.yaw); n++; }
        }
      }
      const lk = put(r, O.spine, null, 1.26, 0.5, 0.7, {});
      if (lk) kit("locker", lk, { n: 3 });
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "bulb", r: 4.2, i: 0.55 });
    };
    // the mess: the kitchen run on the room's back partition, a long table with benches
    const R_mess = function (r) {
      const O = sideOf(r);
      const W = wallOf(r, "back");
      const a0 = O.sd > 0 ? W.hi - 0.08 : W.lo + 0.08, a1 = O.sd > 0 ? W.lo + 1.0 : W.hi - 1.0;
      kitchenRun(r, "back", a0, a1);
      const len = r.d1 - r.d0;
      // (a narrow one has its table by the outside wall: in the middle it left half a metre on
      // either side of its chairs, and nobody got past it to the far end)
      const wide = r.t1 - r.t0, tc = wide >= 3.7 ? (r.t0 + r.t1) / 2 : outerOf(r) === "hi" ? r.t1 - 0.95 : r.t0 + 0.95;
      const tb = tableSet(r, r.d0 + (len - 0.7) * 0.45, tc, Math.min(2.4, len - 2.2), 0.85, 6, true);
      if (tb) B.light(tb.x, tb.z, { kind: "pendant", drop: 0.7, r: 4.2, i: 0.6, rect: loc(r), shade: look.accent });
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: "dome", r: 4.6, i: 0.5 });
    };
    // a flat's lobby: a mat, coats on a rail, a light
    const R_lobby = function (r) {
      const O = sideOf(r);
      const md = (r.d0 + r.d1) / 2;
      const m = at(r, O.spine, md, 0.32);
      hb(m.d, fy + 0.007, m.t, 0.85, 0.014, 0.5, 0x4a3a2a, { faces: 4 });
      // (between the front door, in the middle of this wall, and the end wall)
      const wa = Math.max(r.d0 + 0.3, r.d1 - 0.29);
      const cc = FP.COATS[(H(salt, 17, 0xC0C) * FP.COATS.length) | 0];
      coatRail(r, O.spine, wa, fy + 1.72, 0.36, 1, [{ col: cc }]);
      shoePair(r, O.spine, Math.max(r.d0 + 0.3, wa - 0.04), 0.18, 0x2a2420);
      lightAt(r, md, (r.t0 + r.t1) / 2, { kind: "dome", r: 2.6, i: 0.5 });
    };
    // a flat's living room: the kitchen on the corridor wall, the table by it,
    // the sofa against the lobby wall facing the window, the TV at the window
    const R_flatliv = function (r, idx, studio) {
      const O = sideOf(r);
      const ran = kitchenRun(r, O.spine, r.d0 + 0.08, r.d1 - (studio ? 1.15 : 0.12));
      const tb = tableSet(r, r.d0 + 1.2, O.sd > 0 ? r.t0 + 1.6 : r.t1 - 1.6, 1.0, 0.75, 2, true);
      if (tb) B.light(tb.x, tb.z, { kind: plan.tier === "poor" ? "bulb" : "pendant", drop: 0.75, r: 3.4, i: 0.55, rect: loc(r), shade: look.accent });
      if (studio) {
        const P = put(r, "back", O.sd > 0 ? r.t1 - 1.0 : r.t0 + 1.0, 1.4 + 0.6, 2.05 + 0.16, 0.5, { gap: 0 }) || put(r, O.outer, null, 1.4 + 0.1, 2.05 + 0.16, 0.5, { gap: 0 });
        if (P) { r._bedRec = null; r._stood = null; const bd = bedAt(r, P.wall, P, 2.05, 1.4, [O.sd > 0 ? -1 : 1], idx, look.linen); roomer(r, 0, r._bedRec, bd, bd.yaw); }
        const ac = put(r, "front", O.sd > 0 ? r.t1 - 0.8 : r.t0 + 0.8, 0.95, 0.92, 0.5);
        if (ac) kit("armchair", ac, { tone: tone });
        const tv = put(r, O.outer, (r.d0 + r.d1) / 2, 1.2, 0.42, 0.6);
        if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, 1.2);
      } else {
        // (the way in passes between its end and the kitchen's front: 0.66 of units, 0.86 of floor)
        const sofaLen = Math.min(T.sofa, (r.t1 - r.t0) - 1.86);
        const sofa = sofaLen >= 1.5 ? put(r, "back", O.sd > 0 ? r.t1 - sofaLen / 2 - 0.3 : r.t0 + sofaLen / 2 + 0.3, sofaLen, 0.9, 0.9) : null;
        if (sofa) {
          kit("sofa", sofa, { len: sofaLen, tone: tone });
          const ct = at(r, "back", sofa.a, 0.02 + 0.9 + 0.5), cp = F.P(ct.d, ct.t);
          B.furn("coffee", cp.x, cp.z, sofa.yaw, { len: Math.min(1.1, sofaLen - 0.6), deep: 0.5, tone: tone });
          r._keep.push({ d0: ct.d - 0.35, d1: ct.d + 0.35, t0: ct.t - 0.6, t1: ct.t + 0.6 });
          rug(ct.d, ct.t, 1.7, sofaLen + 0.4, look.rug);
          const tv = put(r, "front", sofa.a, 1.3, 0.42, 0.5);
          if (tv) FP.drawTV(B, tv.x, tv.z, tv.yaw, 1.3);
        }
        const ac = put(r, O.outer, r.d0 + 1.0, 0.95, 0.92, 0.5);
        if (ac && plan.tier !== "poor") kit("armchair", ac, { tone: tone });
      }
      lightAt(r, (r.d0 + r.d1) / 2, (r.t0 + r.t1) / 2, { kind: T.light, drop: 0.5, r: 5 });
      void ran;
    };

    // rooms a house of its own brings along (CBZ.houseRooms[type], frontier/estate_rooms.js), with everything this file draws by
    const OWN = CBZ.houseRooms || {}, KITBAG = { B: B, F: F, FP: FP, plan: plan, k: k, fl: fl, fy: fy, ceil: ceil, T: T, look: look, tone: tone, shade: shade, hb: hb, rw: rw, at: at, put: put, free: free,
      kit: kit, light: lightAt, rug: rug, art: art, bookcase: bookcase, fireplace: fireplace, tableSet: tableSet, winsOn: winsOn, wallOf: wallOf, loc: loc, H: H, salt: salt };
    let bedIdx = 0;
    for (const r of fl.rooms) {
      prep(r);
      // the light switch, on the handle side of the room's first door (it works: city/household.js)
      { const q = r.doors[0], W = q && wallOf(r, q.wall); if (q) for (const e of [1, -1]) { const a = q.a + e * (q.w / 2 + 0.24); if (a < W.lo + 0.08 || a > W.hi - 0.08 || winsOn(r, q.wall).some(function (v) { return v.a1 > a - 0.1 && v.a0 < a + 0.1; })) continue; rw(r, q.wall, a, fy + 1.18, 0.026, 0.085, 0.13, 0.012, 0xf4f2ec); rw(r, q.wall, a, fy + 1.18, 0.035, 0.022, 0.045, 0.01, 0xd8d5cc); break; } }
      try {
        if (OWN[r.type]) OWN[r.type](r, KITBAG);
        else if (r.type === "corridor") R_corridor(r);
        else if (r.type === "office") R_office(r);
        else if (r.type === "guest") R_guest(r, bedIdx++);
        else if (r.type === "ensuite") R_ensuite(r);
        else if (r.type === "cubicle") R_cubicle(r, bedIdx++);
        else if (r.type === "bunks") R_bunks(r, bedIdx++);
        else if (r.type === "mess") R_mess(r);
        else if (r.type === "lobby") R_lobby(r);
        else if (r.type === "flatliv") R_flatliv(r, bedIdx++, false);
        else if (r.type === "flatstudio") R_flatliv(r, bedIdx++, true);
        else if (r.type === "foyer") R_foyer(r);
        else if (r.type === "hall" || r.type === "landing") R_hall(r);
        else if (r.type === "living") R_living(r);
        else if (r.type === "kitchen") R_kitchen(r);
        else if (r.type === "dining") R_dining(r);
        else if (r.type === "study") R_study(r);
        else if (r.type === "bed") R_bed(r, bedIdx++);
        else if (r.type === "bath" || r.type === "wc") R_bath(r);
        else if (r.type === "dress" || r.type === "store") R_store(r);
        else if (r.type === "great") R_great(r);
        else if (r.type === "studio") { R_great(r); R_bed(r, bedIdx++); }
        if (r.also && OWN[r.also]) OWN[r.also](r, KITBAG);       // (and what this one house adds to an ordinary room)
      } catch (e) { if (window.console) console.warn("[house] room " + r.type + " failed", e); }
    }

    // ---- 5. THE STAIR'S JOINERY ---------------------------------------------------
    const S = plan.stair;
    if (S) {
      const OAK = 0x6b4a2e, PNT = 0xf1eee7;
      const tc = (S.lane[0] + S.lane[1]) / 2, lw = S.lane[1] - S.lane[0];
      const sg = S.open;                                   // the walk is on this side of the lane
      const inner = S.inner - sg * 0.02, wallT = S.wall + sg * 0.012;
      const bar = function (d0, ya, t0, d1, yb, t1, sv, sl, col, o) { const p = F.P(d0, t0), q = F.P(d1, t1); B.beam(p.x, ya, p.z, q.x, yb, q.z, sv, sl, col, o); };
      const FREE = { free: true, faces: 63 };
      for (const ft of S.flights) {
        if (ft.k === k) {
          const yN = function (d) { return ft.y0 + ft.rise + (d - S.dS) / S.g * ft.rise; };     // through the nosings
          // the strings: a board each side from the foot to the floor above
          bar(S.dS - 0.04, yN(S.dS - 0.04) - 0.13, inner, S.dT + 0.02, yN(S.dT + 0.02) - 0.13, inner, 0.36, 0.04, PNT);
          bar(S.dS - 0.04, yN(S.dS - 0.04) - 0.1, wallT, S.dT + 0.02, yN(S.dT + 0.02) - 0.1, wallT, 0.3, 0.022, PNT);
          // the handrail, 0.9 over the pitch; a newel at the foot
          bar(S.dS, yN(S.dS) + 0.9, inner, S.dT, yN(S.dT) + 0.9, inner, 0.055, 0.065, OAK, { mat: "wood" });
          hb(S.dS - 0.06, ft.y0 + (ft.rise + 1.02) / 2, inner, 0.1, ft.rise + 1.02, 0.1, PNT, FREE);
          hb(S.dS - 0.06, ft.y0 + ft.rise + 1.05, inner, 0.13, 0.05, 0.13, OAK, FREE);
          // a baluster on every tread
          for (let j = 1; j < S.n; j++) {
            const dc = S.dS + (j - 0.5) * S.g, top = ft.y0 + j * ft.rise, hh = yN(dc) + 0.875 - top;
            hb(dc, top + hh / 2, inner, 0.028, hh, 0.028, PNT, FREE);
          }
          if (k === 0) {
            // under the flight: panelled in, a cupboard door in its high end
            for (let j = 2; j < S.n; j++) {
              const dc = S.dS + (j - 0.5) * S.g, top = ft.y0 + j * ft.rise - 0.3;
              if (top - fy > 0.06) hb(dc, (fy + top) / 2, inner, S.g + 0.004, top - fy, 0.03, PNT, FREE);
            }
            const hi = ft.y0 + (S.n - 1) * ft.rise - 0.3;
            hb(S.dT - 0.02, (fy + hi) / 2, tc, 0.04, hi - fy, lw - 0.02, PNT, FREE);
            hb(S.dT + 0.004, fy + 0.95, tc, 0.012, 1.8, Math.min(0.7, lw - 0.2), shade(PNT, 0.96), FREE);
            hb(S.dT + 0.014, fy + 0.95, tc + 0.24, 0.02, 0.1, 0.03, 0xb9b4aa, FREE);
          } else {
            // an upper flight's soffit, seen from the flight below
            bar(S.dS, yN(S.dS) - 0.31, tc, S.dT, yN(S.dT) - 0.31, tc, 0.02, lw - 0.04, 0xf6f4f0, { mat: "plaster" });
          }
          // the well's edge, lined from this ceiling up to the floor above
          {
            const yb = ceil - 0.02, yt = ft.y1 + 0.01, ym = (yb + yt) / 2, hh = yt - yb;
            if (hh > 0.05) {
              hb((S.dS + S.dT) / 2, ym, S.inner + sg * 0.015, S.dT - S.dS + 0.06, hh, 0.03, 0xf6f4f0, FREE);
              hb((S.dS + S.dT) / 2, ym, S.wall - sg * 0.015, S.dT - S.dS + 0.06, hh, 0.03, 0xf6f4f0, FREE);
              hb(S.dS + 0.03, ym, tc, 0.03, hh, lw + 0.04, 0xf6f4f0, FREE);
              hb(S.dT + 0.015, ym, tc, 0.03, hh, lw + 0.04, 0xf6f4f0, FREE);
            }
          }
          const lp = F.P((S.dS + S.dT) / 2, tc + sg * 0.6);
          B.light(lp.x, lp.z, { kind: "dome", r: 4.4, i: 0.5 });
        }
        if (ft.k + 1 === k) {
          // THE WELL, on the floor the flight arrives at: a newel where it lands,
          // and (where no flight carries on up) a balustrade round the opening
          const yU = ft.y1;
          hb(S.dT + 0.05, yU + 0.52, inner, 0.1, 1.04, 0.1, PNT, FREE);
          hb(S.dT + 0.05, yU + 1.065, inner, 0.13, 0.05, 0.13, OAK, FREE);
          const more = S.flights.some(function (q) { return q.k === k; });
          if (!more) {
            const rail = function (d0, t0, d1, t1) {
              bar(d0, yU + 0.95, t0, d1, yU + 0.95, t1, 0.055, 0.065, OAK, { mat: "wood" });
              bar(d0, yU + 0.07, t0, d1, yU + 0.07, t1, 0.05, 0.04, PNT);
              const len = Math.hypot(d1 - d0, t1 - t0), n = Math.max(2, Math.round(len / 0.13));
              for (let i = 1; i < n; i++) hb(d0 + (d1 - d0) * i / n, yU + 0.51, t0 + (t1 - t0) * i / n, 0.028, 0.84, 0.028, PNT, FREE);
            };
            rail(S.dS - 0.02, inner, S.dT, inner);
            rail(S.dS - 0.02, inner, S.dS - 0.02, S.wall);
            hb(S.dS - 0.02, yU + 0.52, inner, 0.1, 1.04, 0.1, PNT, FREE);
            hb(S.dS - 0.02, yU + 1.065, inner, 0.13, 0.05, 0.13, OAK, FREE);
          }
        }
      }
    }
  });
})();
