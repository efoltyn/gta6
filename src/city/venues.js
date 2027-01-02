/* ============================================================
   city/venues.js: PLACES THAT ARE NOT A SHOP IN A SHELL.

   A cinema, a grand hotel, a parish church, an art museum, a bowling
   alley, a supermarket with its own car park, a laundromat, a brewery
   with a taproom, a palm house, a car wash, a multi-storey car park and
   a college.
   Each type lives in its own city/venue_*.js and hands its spec to
   CBZ.cityVenues.add(kind, spec). This file is what they share: raising
   one on a lot as an ordinary shop lot (door, clerk, till, lift, fit-out),
   the rows a trade needs in the tables of other files (hours, till, map
   badge, the clerk's title), signs on one atlas per venue, night light.

   A spec:
     name, sign       the name over the door, the trade colour
     w, d, storeys    the shell (a placement may say otherwise)
     color            the wall colour handed to the shell
     shell(r)         cityMakeBuilding options (fh, dress, retail, ...)
     keeper           what the person at the desk is called
     hours, till, trade, stock     rows for city/shops.js, city/economy.js
     icon             { c, r, n, g } for systems/fullmap.js
     make, build      the ground floor (city/civic_rooms.js CR.extra)
     upper            the storeys over it (CR.upper)
     lift             metres in from the door the lift stands (a shell of two storeys or more)
     after(lot, b, r, env)         what stands on or round the shell
     raise(env, r, D) a structure of its own (returns { b, lot })
     ask(v, lot, add) what the clerk does for you (city/shops.js)
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const KINDS = Object.create(null);
  const HSIDE = [[0, -1], [0, 1], [-1, 0], [1, 0]];

  function add(kind, D) {
    D.kind = kind;
    KINDS[kind] = D;
    const CR = CBZ.civicRooms;
    if (CR && D.make && D.build) CR.extra[kind] = { make: D.make, build: D.build };
    if (CR && D.upper) CR.upper[kind] = D.upper;
    return D;
  }
  // the shop record a lot carries (city/buildings.js SHOPS row)
  function shopOf(kind) {
    const D = KINDS[kind];
    return D && !D.lotless ? { kind: D.trades || kind, name: D.name, sign: D.sign, storeys: D.storeys || 1, retail: !!D.retail, venue: kind } : null;
  }

  /* THE TABLES OF OTHER FILES. They load before and after this one, so the
     rows go in when the first venue is raised. */
  let wired = false;
  function wire() {
    if (wired) return; wired = true;
    const T = CBZ.shopTables || {}, E = CBZ.cityEcon, M = CBZ.mapIcon;
    for (const k in KINDS) {
      const D = KINDS[k], kk = D.trades || k;
      if (D.keeper && CBZ.shopTradeAdd) CBZ.shopTradeAdd({ id: "venue-" + k, keeper: D.keeper });      // who stands behind it (city/trades.js)
      if (D.hours !== undefined && T.HOURS && !(kk in T.HOURS)) T.HOURS[kk] = D.hours;
      if (D.till && T.TILL && T.TILL[kk] == null) T.TILL[kk] = D.till;
      if (D.trade && T.TRADE && !T.TRADE[kk]) T.TRADE[kk] = D.trade;
      if (D.stock && E && E.SHOP_STOCK && !E.SHOP_STOCK[kk]) E.SHOP_STOCK[kk] = D.stock;
      if (D.items && E && E.ITEMS) for (const n in D.items) if (!E.ITEMS[n]) E.ITEMS[n] = D.items[n];
      if (D.icon && M && M.kinds && !M.kinds[kk]) M.kinds[kk] = Object.assign({ poi: 1 }, D.icon, { g: typeof D.icon.g === "function" ? D.icon.g : (M.kinds[D.icon.g] || M.kinds._default).g });
    }
    if (CBZ.cityCounterAsk) CBZ.cityCounterAsk(function (v, lot, kind, addRow) {
      const id = lot && lot.building && lot.building.venue, D = id && KINDS[id];
      if (D && D.ask) D.ask(v, lot, addRow);
    });
  }

  // the shell a venue will have, for the far copy of a district (city/expansion.js annexPlan)
  function shellOf(kind, r) {
    const D = KINDS[kind]; if (!D) return null;
    return { color: D.color, lone: !!D.raise, opts: Object.assign({ facade: "office", district: "commercial" }, D.shell ? D.shell(Object.assign({ storeys: r.s || D.storeys || 1 }, r)) : null) };
  }
  function doorPoint(x, z, w, d, side) {
    const o = HSIDE[side];
    return { x: x + o[0] * (w / 2 - 1.6), z: z + o[1] * (d / 2 - 1.6), nx: -o[0], nz: -o[1] };
  }

  /* RAISE ONE. env { root, city, lots, district }; r { kind, x, z, w, d, side,
     storeys?, lot?, reach?, houseNumber?, opts? }. Hands back { b, lot }. */
  function* raise(env, r) {
    wire();
    const D = KINDS[r.kind];
    if (!D) return null;
    const side = r.side || 0, w = r.w || (side > 1 ? D.d : D.w), d = r.d || (side > 1 ? D.w : D.d), st = r.storeys || r.s || D.storeys || 1;
    const R = Object.assign({}, r, { w: w, d: d, side: side, storeys: st });
    if (D.raise) { const o = yield* D.raise(env, R, D); if (o && o.b) STOOD.delete(o.b.group); return o; }
    const shop = shopOf(r.kind);
    const opts = Object.assign({ facade: "office", district: "commercial" }, D.shell ? D.shell(R) : null, r.opts || null, { keepPlanes: true });
    if (r.reach != null) opts.reach = r.reach;
    if (r.party) opts.party = r.party;                           // the sides it shares with a neighbour (downtown's paired parcels): no windows into the next house, no string course through its wall
    if (D.back != null) opts.backDoor = { lat: D.back };         // a real leaf in the back wall, D.back metres across from the street door
    if (r.houseNumber != null) opts.houseNumber = r.houseNumber;
    const make = CBZ.cityMakeBuilding;
    const b = make.steps ? yield* make.steps(env.root, r.x, r.z, w, d, st, D.color, side, opts) : make(env.root, r.x, r.z, w, d, st, D.color, side, opts);
    if (b.group && b.fixedPlanes) STOOD.set(b.group, b.fixedPlanes); b.fixedPlanes = null;
    const lot = r.lot || { cx: r.x, cz: r.z, w: w, d: d, district: env.district || "island" };
    const door = doorPoint(r.x, r.z, w, d, side);
    lot.kind = shop.kind;
    lot.noBoard = true;                                 // (city/plots.js: nobody hawks it from the pavement)
    if (D.civic) lot.private = true;                    // the parish's, the trustees': not for sale at all
    const plan = CBZ.civicRoomPlanLift ? CBZ.civicRoomPlanLift(b, r.kind, D.noLift ? 1 : st, D.lift) : null;
    lot.building = Object.assign({}, b, { shop: shop, name: D.name, sign: D.sign, side: side, door: door, venue: r.kind, trade: "venue-" + r.kind, keeperWear: D.wear || null });
    if (!plan) console.warn("[venue] no plan fits", r.kind, w, d);
    if (plan) {
      b._civicRoom = lot.building._civicRoom = plan;
      const c = plan.counterBox, sp = plan.clerk;
      const F = plan.F, sx = sp ? F.X(sp.a, sp.v) : c.ccx - F.inx * -0.95, sz = sp ? F.Z(sp.a, sp.v) : c.ccz - F.inz * -0.95;
      const da = sp && sp.da != null ? sp.da : 0, dv = sp && sp.dv != null ? sp.dv : -1;
      lot.building.vendorSpot = { x: r.x + sx, z: r.z + sz, face: Math.atan2(F.tx * F.s * da + F.inx * dv, F.tz * F.s * da + F.inz * dv) };
      if (plan.onLot) { try { plan.onLot(lot, b); } catch (e) { console.error("[venue shop room]", e); } }
      for (const q of plan.floors || []) floorAt(b, F, q);
    }
    if (CBZ.fitoutDeclare) {
      const room = function (k) { return CBZ.interiorFloorRoom ? CBZ.interiorFloorRoom(b, k) : null; };
      CBZ.fitoutDeclare(b, 0, "civicroom", room(0), { kind: r.kind, name: D.name, door: b.localDoor, flags: {},
        counter: plan ? { x: plan.counterBox.ccx, z: plan.counterBox.ccz, w: plan.counterBox.cw, d: plan.counterBox.cd } : null });
      for (let k = 1; k < st; k++) {
        const y = b.floorTops && b.floorTops[k] != null ? b.floorTops[k] : k * b.FH;
        const own = D.upper && plan && D.upper.ok(b, r.kind, k, st, plan);
        CBZ.fitoutDeclare(b, y, own ? "civicupper" : "flat", room(k), { kind: r.kind, floor: k, floors: st });
      }
    }
    if (D.after) { try { D.after(lot, b, R, env); } catch (e) { console.error("[venue after]", r.kind, e); } }
    file(env, r, lot); STOOD.delete(b.group);
    return { b: b, lot: lot };
  }
  /* THE BACK DOOR IN A GRAMMAR'S WALL: the holes to lay a face's cladding
     round (F.cladAround), none on a face without one; and the hood over it. */
  function backHoles(ctx, f) {
    const d = ctx.backDoor; return d && d.s === f.s ? [{ t0: d.t - d.w / 2 - 0.06, t1: d.t + d.w / 2 + 0.06, y0: -1, y1: d.h + 0.06 }] : [];
  }
  function backHood(ctx, F, f, S, col) {
    const d = ctx.backDoor; if (!d || d.s !== f.s) return;
    for (const e of [-1, 1]) F.box(ctx, f, d.t + e * (d.w / 2 + 0.1), d.h / 2, 0.2, d.h, S + 0.05, col); F.box(ctx, f, d.t, d.h + 0.09, d.w + 0.4, 0.18, S + 0.05, col);
    F.box(ctx, f, d.t, d.h + 0.22, d.w + 0.8, 0.08, S + 0.7, 0x4a4f55);
  }
  function file(env, r, lot) {
    if (/^(palmhouse|carwash|church|multistorey)$/.test(r.kind)) lot.building.ownRoof = true;      // glass, a pitch, arches, a parking deck: no stock air conditioners stand on it (world/building_dress.js)
    if (!r.lot && env.lots) env.lots.push(lot);
    const S = !r.lot && env.city && lot.building.shop ? env.city.shopLots : null, at = function (l) { return l.cx === lot.cx && l.cz === lot.cz; };
    if (S) { const i = S.findIndex(at); if (i >= 0) S[i] = lot; else S.push(lot); }          // (a streamed district may be built twice)
    const i = LOTS.findIndex(at); if (i >= 0) LOTS[i] = lot; else LOTS.push(lot);
  }
  const LOTS = [], ZONES = [];
  function zone(z) { ZONES.push(z); }

  /* A RAISED FLOOR INSIDE A SHELL (a rake, a chancel, a stage) you can walk
     on, for the life of the shell: plan-space rect, its top over the slab. */
  function floorAt(b, F, q) {
    const x0 = F.X(q.a0, q.v0), x1 = F.X(q.a1, q.v1), z0 = F.Z(q.a0, q.v0), z1 = F.Z(q.a1, q.v1);
    const y = ((b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14) + q.y;
    const p = { minX: b.ox + Math.min(x0, x1), maxX: b.ox + Math.max(x0, x1), minZ: b.oz + Math.min(z0, z1), maxZ: b.oz + Math.max(z0, z1), top: y };
    CBZ.platforms.push(p);
    if (b.platforms) b.platforms.push(p);
    // its riser stops a body that comes at it from below by more than a step
    if (q.wall) {
      const c = { minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ, y0: y - q.y, y1: y - 0.02, ref: null, noBreach: true, noCam: true };
      CBZ.colliders.push(c); if (b.colliders) b.colliders.push(c);
    }
  }

  /* ---- SIGNS: ONE ATLAS A VENUE. draw(c, W, H) paints the sheet once; every
     board is a quad that shows a part of it, all of them one mesh. ------- */
  const SHEETS = Object.create(null);
  /* Every finish of a fitted room is pulled a slope's worth toward the eye
     (city/fitout.js texMat): a board that is not goes under its own backing
     when it is seen aslant. The same slope, a few steps more. */
  function over(m) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -8; return m; }
  // one cell of a sheet: what draw() paints cannot run into the next one
  function cell(c, x, y, w, h, draw) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); draw(c); c.restore(); }
  function sheet(id, W, H, draw, o) {
    if (SHEETS[id]) return SHEETS[id];
    if (typeof document === "undefined") return null;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const c = cv.getContext("2d"); if (!c) return null;
    draw(c, W, H);
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; t._shared = true;
    const lit = !!(o && o.lit), m = lit ? new THREE.MeshBasicMaterial({ map: t }) : new THREE.MeshLambertMaterial({ map: t });
    if (o && o.cut) { m.alphaTest = 0.5; m.transparent = false; }
    if (o && o.both) m.side = THREE.DoubleSide;
    over(m)._shared = true;
    return (SHEETS[id] = { mat: m, tex: t, W: W, H: H });
  }
  /* boards [{ px: [x, y, w, h] on the sheet, x, y, z (centre, in parent space),
     w, h, yaw (0 = faces +z) }] */
  function boards(parent, sh, list, name) {
    if (!sh || !list.length) return null;
    const pos = [], nor = [], uv = [], idx = [];
    for (const q of list) {
      const c = Math.cos(q.yaw || 0), s = Math.sin(q.yaw || 0), n = pos.length / 3;
      const u0 = q.px[0] / sh.W, u1 = (q.px[0] + q.px[2]) / sh.W, v1 = 1 - q.px[1] / sh.H, v0 = 1 - (q.px[1] + q.px[3]) / sh.H;
      for (const e of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) {
        const r = e[0] * q.w / 2;
        pos.push(q.x + r * c, q.y + e[1] * q.h / 2, q.z - r * s); nor.push(s, 0, c); uv.push(e[2], e[3]);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, sh.mat);
    m.name = name || "venue-signs"; m.castShadow = false; m.receiveShadow = false; m._cbzExterior = true;
    if (parent) parent.add(m);
    return m;
  }
  /* PAINTED GLASS: the same sheet twice, the side in the room bright by day, the side on the street by night. */
  const PANES = [];
  function daylit(sh) {
    if (!sh) return null;
    const mk = function () { const m = over(new THREE.MeshBasicMaterial({ map: sh.tex, alphaTest: 0.5 })); m._shared = true; return { mat: m, tex: sh.tex, W: sh.W, H: sh.H }; };
    const o = { inside: mk(), outside: mk() }; PANES.push(o); return o;
  }
  let paneAt = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(99.65, function (dt) {
    if (!PANES.length || (paneAt -= dt) > 0) return; paneAt = 0.5;
    const n = Math.min(1, CBZ.lightsOnAmount ? CBZ.lightsOnAmount() : CBZ.nightAmount || 0), day = 1 - Math.min(1, CBZ.nightAmount || 0);
    for (const p of PANES) { p.inside.mat.color.setScalar(0.14 + 0.86 * day); p.outside.mat.color.setScalar(0.3 * day + 0.95 * n * (1 - 0.6 * day)); }
  });
  // words fitted into a box of the sheet
  function words(c, text, x, y, w, h, color, font, o) {
    o = o || {};
    let px = h;
    do { c.font = (o.weight || "bold") + " " + px + "px " + (font || "Arial"); px -= 2; } while (px > 8 && c.measureText(text).width > w);
    c.fillStyle = color; c.textAlign = o.align || "center"; c.textBaseline = "middle";
    c.fillText(text, o.align === "left" ? x : x + w / 2, y + h / 2);
  }

  /* THE FACE OF A SHELL: (t along it, y, n out of it) in the building's space,
     and the yaw a board on it has. */
  function faceOf(b, side) {
    const o = HSIDE[side], horiz = side < 2, half = (horiz ? b.d : b.w) / 2;
    return {
      yaw: Math.atan2(o[0], o[1]), span: horiz ? b.w : b.d,
      // +t is the reader's right
      at: function (t, y, n) { const q = half + n; return horiz ? { x: t * o[1], y: y, z: o[1] * q } : { x: o[0] * q, y: y, z: -t * o[0] }; },
    };
  }
  function boardOn(b, side, px, t, y, n, w, h) { const F = faceOf(b, side); return Object.assign(F.at(t, y, n), { px: px, w: w, h: h, yaw: F.yaw }); }

  // what stands at a venue while it is built, as boxes in its group's space: the shell's own, and every list laid since
  const STOOD = new WeakMap(); let CUBE = null;
  // merged boxes of one's own beside or on a shell: [x, y, z, w, h, d, color, yaw?]
  function boxes(parent, list, o) {
    if (!list.length) return null;
    const pR = new CBZ.Row(Float64Array), nR = new CBZ.Row(Float64Array), cR = new CBZ.Row(Float32Array), iR = new CBZ.Row(Uint32Array), ends = [], c3 = new THREE.Color();
    for (const q of list) {
      // (a plain box is the one cube drawn out, not a geometry of its own)
      const cube = !q.geo && q[3] > 0 && q[4] > 0 && q[5] > 0, g = q.geo || (cube ? CUBE || (CUBE = new THREE.BoxGeometry(2, 2, 2)) : new THREE.BoxGeometry(q[3], q[4], q[5]));
      const hw = cube ? Math.fround(q[3] / 2) : 1, hh = cube ? Math.fround(q[4] / 2) : 1, hd = cube ? Math.fround(q[5] / 2) : 1;
      const yaw = q.geo ? q.yaw || 0 : q[7] || 0, cx = q.geo ? q.x : q[0], cy = q.geo ? q.y : q[1], cz = q.geo ? q.z : q[2];
      const P = g.attributes.position, N = g.attributes.normal, I = g.index, n0 = pR.length / 3, c = Math.cos(yaw), s = Math.sin(yaw);
      const raw = q.geo ? q.color : q[6]; c3.setHex(o && o.glow || !CBZ.cityGradeHex ? raw : CBZ.cityGradeHex(raw));      // (the shell's own paint: buildings.js grades every swatch)
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i) * hw, z = P.getZ(i) * hd, nx = N.getX(i), nz = N.getZ(i);
        pR.push(cx + x * c + z * s, cy + P.getY(i) * hh, cz - x * s + z * c); nR.push(nx * c + nz * s, N.getY(i), -nx * s + nz * c); cR.push(c3.r, c3.g, c3.b);
      }
      if (I) for (let i = 0; i < I.count; i++) iR.push(n0 + I.getX(i)); else for (let i = 0; i < P.count; i++) iR.push(n0 + i);
      ends.push(n0, pR.length / 3, raw); if (!cube) g.dispose();
    }
    const pos = pR.all(), nor = nR.all(), set = []; for (let i = 0; i < ends.length; i += 3) set.push(pos, nor, ends[i], ends[i + 1], ends[i + 2]);
    if (CBZ.facadeOpenings) {      // (no face of one in the plane of another's, or of the shell's, or of an earlier list's: they flickered)
      let S = parent && STOOD.get(parent); if (parent && !S) STOOD.set(parent, S = []);
      const B = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < pos.length; i++) { const a = i % 3 * 2; if (pos[i] < B[a]) B[a] = pos[i]; if (pos[i] > B[a + 1]) B[a + 1] = pos[i]; }
      const all = []; for (const q of S || []) if (q[1] > B[0] - 0.02 && q[0] < B[1] + 0.02 && q[3] > B[2] - 0.02 && q[2] < B[3] + 0.02 && q[5] > B[4] - 0.02 && q[4] < B[5] + 0.02) all.push(null, q, 0, 0, -1);
      for (const q of set) all.push(q);
      CBZ.facadeOpenings.apart(all, !parent); if (S) for (const q of CBZ.facadeOpenings.standing(set, 0)) S.push(q);
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    G.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    G.setAttribute("color", new THREE.Float32BufferAttribute(cR.all(), 3));
    G.setIndex(new THREE.BufferAttribute(pos.length > 65535 * 3 ? new Uint32Array(iR.all()) : new Uint16Array(iR.all()), 1));
    for (const r of [pR, nR, cR, iR]) r.over();
    const m = new THREE.Mesh(G, (o && o.mat) || paint(o && o.glow));
    m.name = (o && o.name) || "venue-parts"; m.castShadow = !(o && (o.glow || o.shadow === false)); m.receiveShadow = !(o && o.glow); m._cbzExterior = true;
    if (parent) parent.add(m);
    return m;
  }
  // the city's own articles standing about (on a belt, on a till's shelf), one mesh: [name, x, y, z, yaw], each on its base
  function wares(list, name) {
    const pos = [], nor = [], col = [];
    for (const q of list) {
      let m = null; try { m = CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, q[0], null, { lod: 0.5 }); } catch (e) { m = null; }
      const g0 = m && m.geometry; if (!g0 || !g0.attributes.position) continue;
      const g = g0.index ? g0.toNonIndexed() : g0, P = g.attributes.position, N = g.attributes.normal, K = g.attributes.color, c = Math.cos(q[4] || 0), s = Math.sin(q[4] || 0);
      if (!g0.boundingBox) g0.computeBoundingBox(); const b = g0.boundingBox, mx = (b.min.x + b.max.x) / 2, mz = (b.min.z + b.max.z) / 2;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i) - mx, z = P.getZ(i) - mz, nx = N ? N.getX(i) : 0, nz = N ? N.getZ(i) : 0;
        pos.push(q[1] + x * c + z * s, q[2] + P.getY(i) - b.min.y, q[3] - x * s + z * c); nor.push(nx * c + nz * s, N ? N.getY(i) : 1, -nx * s + nz * c);
        if (K) col.push(K.getX(i), K.getY(i), K.getZ(i)); else col.push(1, 1, 1);
      }
    }
    if (!pos.length) return null;
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(G, paint()); m.name = name || "venue-wares"; m.castShadow = false; return m;
  }
  // round limbs for a figure: a tapered bar between two points, a stretched ball
  const UPV = new THREE.Vector3(0, 1, 0);
  function limb(list, col, a, r0, b, r1, seg) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.CylinderGeometry(r1, r0, d.length(), seg || 8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, d.normalize())); list.push({ geo: g, color: col, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, z: (a[2] + b[2]) / 2 });
  }
  function orb(list, col, x, y, z, rx, ry, rz, seg) { const g = new THREE.SphereGeometry(1, seg || 10, Math.max(6, (seg || 10) - 3)); g.scale(rx, ry || rx, rz || rx); list.push({ geo: g, color: col, x: x, y: y, z: z }); }
  /* A SKIN OVER RINGS, for what is neither a bar nor a ball (a breastplate, a visor, a face): rings [x, y, z, rx, rz, point]
     from the foot up, each an ellipse, `point` drawing its front (+z) out to a ridge. W(x, y, z) sets it in the parent. */
  function loft(list, col, W, rings, seg) {
    const n = seg || 14, pos = [], idx = [], O = W(0, 0, 0), X = W(1, 0, 0), Y = W(0, 1, 0), Z = W(0, 0, 1), m = function (a) { return [a[0] - O[0], a[1] - O[1], a[2] - O[2]]; };
    const x = m(X), y = m(Y), z = m(Z), flip = x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]) < 0;
    const tri = function (a, b, c) { if (flip) idx.push(a, b, c); else idx.push(a, c, b); };
    for (const r of rings) for (let i = 0; i < n; i++) { const a = i * Math.PI * 2 / n, c = Math.cos(a), k = 1 + (r[5] || 0) * Math.pow(Math.max(0, c), 5); pos.push.apply(pos, W(r[0] + Math.sin(a) * r[3], r[1], r[2] + c * r[4] * k)); }
    for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; tri(a, a + n, b + n); tri(a, b + n, b); }
    for (const e of [0, 1]) { const r = rings[e ? rings.length - 1 : 0], q = pos.length / 3, j = e ? (rings.length - 1) * n : 0; pos.push.apply(pos, W(r[0], r[1], r[2])); for (let i = 0; i < n; i++) { if (e) tri(j + i, q, j + (i + 1) % n); else tri(j + (i + 1) % n, q, j + i); } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); list.push({ geo: g, color: col, x: 0, y: 0, z: 0 });
  }
  /* A STATUE, robed, standing, its feet at (x, y, z), h tall, looking along yaw; k picks what it carries. */
  function statue(list, col, x, y, z, h, yaw, k, seg) {
    const n = seg || 9, u = h / 1.9, c = Math.cos(yaw), s = Math.sin(yaw), W = function (a, b, d) { return [x + (a * c + d * s) * u, y + b * u, z + (-a * s + d * c) * u]; };
    const g = new THREE.LatheGeometry([[0.001, 0], [0.27, 0], [0.24, 0.22], [0.2, 0.62], [0.21, 0.95], [0.17, 1.14], [0.21, 1.36], [0.19, 1.48], [0.075, 1.56], [0.065, 1.62], [0.001, 1.62]].map(function (q) { return new THREE.Vector2(q[0] * u, q[1] * u); }), n);
    g.scale(1, 1, 0.74); g.rotateY(yaw); list.push({ geo: g, color: col, x: x, y: y, z: z });
    const hd = W(0, 1.74, 0.02); orb(list, col, hd[0], hd[1], hd[2], 0.09 * u, 0.125 * u, 0.1 * u, n);
    for (let i = 0; i < 4; i++) { const a = -0.15 + i * 0.1; limb(list, col, W(a, 0.02, 0.18), 0.032 * u, W(a * 0.7 + 0.04, 1.1, 0.13), 0.02 * u, 4); }
    const up = k % 3 === 1; limb(list, col, W(0.2, 1.42, 0), 0.065 * u, up ? W(0.34, 1.62, 0.12) : W(0.26, 1.14, 0.05), 0.05 * u, 6); limb(list, col, up ? W(0.34, 1.62, 0.12) : W(0.26, 1.14, 0.05), 0.05 * u, up ? W(0.33, 1.94, 0.18) : W(0.08, 1.08, 0.24), 0.035 * u, 6);
    limb(list, col, W(-0.2, 1.42, 0), 0.065 * u, W(-0.28, 1.14, 0.04), 0.05 * u, 6); limb(list, col, W(-0.28, 1.14, 0.04), 0.05 * u, W(-0.2, 0.96, 0.24), 0.035 * u, 6);
    if (k % 3 === 0) { const q = W(0.0, 1.1, 0.27), bk = new THREE.BoxGeometry(0.26 * u, 0.34 * u, 0.05 * u); bk.rotateX(-0.35); bk.rotateY(yaw); list.push({ geo: bk, color: col, x: q[0], y: q[1], z: q[2] }); }
    if (k % 3 === 2) limb(list, col, W(-0.22, 0, 0.27), 0.02 * u, W(-0.2, 1.75, 0.24), 0.02 * u, 5);
  }
  /* A PILE OF PARTS ON A FACE: put(geometry, colour, t, y, n) and box(t, y, n, w, h, d, colour, lit) in the face's own
     frame (n out of the wall, or out of the middle with { mid: 1 }), laid down as one mesh and one lit one by done(). */
  function pile(b, side, o) {
    const f = faceOf(b, side), hz = side < 2, half = o && o.mid ? (hz ? b.d : b.w) / 2 : 0, L = [], G = [];
    const put = function (g, col, t, y, n, lit) { const q = f.at(t, y, n - half); if (f.yaw) g.rotateY(f.yaw); (lit ? G : L).push({ geo: g, color: col, x: q.x, y: y, z: q.z }); };
    return { f: f, put: put,
      box: function (t, y, n, w, h, d, col, lit) { const q = f.at(t, y, n - half); (lit ? G : L).push([q.x, y, q.z, hz ? w : d, h, hz ? d : w, col]); },
      solid: function (t0, t1, n0, n1, y0, y1, x) { const p = f.at(t0, 0, n0 - half), q = f.at(t1, 0, n1 - half); return solid(b, b.ox + p.x, b.ox + q.x, b.oz + p.z, b.oz + q.z, y0, y1, x); },
      deck: function (t0, t1, n0, n1, top) { const p = f.at(t0, 0, n0 - half), q = f.at(t1, 0, n1 - half); return deck(b, b.ox + p.x, b.ox + q.x, b.oz + p.z, b.oz + q.z, top); },
      lamp: function (t, y, n, s, r) { const q = f.at(t, y, n - half); return { x: b.ox + q.x, y: y, z: b.oz + q.z, s: s || 1, gy: 0.14, r: r || 4 }; },
      board: function (px, t, y, n, w, h, turn) { const q = f.at(t, y, n - half); return { px: px, x: q.x, y: y, z: q.z, w: w, h: h, yaw: f.yaw + (turn || 0) }; },
      done: function (name) { boxes(b.group, L, { name: name }); boxes(b.group, G, { glow: true, name: name }); } };
  }
  /* THINGS WORTH STEALING. prize(B, P, F, { id, item, word, a, v, y, mesh, after, sev, days }): `mesh` is the thing (this
     floor owns it), `after` what is left in its place. Taken, the alarm goes and it is gone for `days`; then it is replaced. */
  const PRIZES = Object.create(null);
  const sky = function () { return CBZ.dayTime ? CBZ.dayTime() : 0; };
  function gone(q) { const t = CBZ.game && CBZ.game._venueTaken, at = t && t[q.id]; return at != null && sky() >= at && sky() - at < (q.days || 4); }
  function prize(B, P, F, q) {
    const r = Object.assign({}, q, { x: B.ox + F.X(q.a, q.v), z: B.oz + F.Z(q.a, q.v), y: B.fy + q.y });
    B.own(q.mesh); if (q.after) B.own(q.after); PRIZES[q.id] = r; show(r); return r;
  }
  function show(r) { const g = gone(r); r.mesh.visible = !g; if (r.after) r.after.visible = g; }
  zone({ id: "zone-prize", kind: "prize", label: "", prio: 14, near: 2.2,
    find: function (px, pz, py) { let best = null, bd = 2.6; for (const k in PRIZES) { const r = PRIZES[k]; if (!r.mesh.parent || !r.mesh.parent.parent || !r.mesh.visible || r.y - py > 2.8 || r.y < py - 0.5) continue; const d = Math.hypot(px - r.x, pz - r.z); if (d < bd) { bd = d; best = r; } } return best; },
    options: [{ id: "prize-take", slot: "e", label: function (r) { return r && r.word || "Take"; }, onSelect: function (r) {
      const E = CBZ.cityEcon; if (!r || !E || !r.mesh.visible) return;
      const T = CBZ.game._venueTaken || (CBZ.game._venueTaken = {}); T[r.id] = sky(); E.add(r.item, 1); show(r);
      if (CBZ.sfx) CBZ.sfx(r.glass ? "glass" : "loot"); if (CBZ.city && CBZ.city.note) CBZ.city.note(r.item + " taken.", 1.9);
      const me = CBZ.player; if (CBZ.cityAlarm) CBZ.cityAlarm(r.x, r.z, 24, r.sev > 200 ? 1.4 : 0.8, me); if (CBZ.cityCrime) CBZ.cityCrime(r.sev, { x: r.x, z: r.z, type: "burglary" });
      for (const p of CBZ.cityPeds || []) if (p && !p.dead && p.staffPost && p.armed && p.pos && Math.hypot(p.pos.x - r.x, p.pos.z - r.z) < 22) { p.staffPost = null; p.mem = me; p.alarmed = 4; p.rage = me; p.state = "fight"; }
    } }] });
  const PAINT = {};
  function paint(glow) {
    const k = glow ? "glow" : "flat";
    if (!PAINT[k]) { PAINT[k] = glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true }); PAINT[k]._shared = true; }
    return PAINT[k];
  }
  // a collider / a floor in the world for something that stands outside
  function solid(b, x0, x1, z0, z1, y0, y1, o) {
    const c = Object.assign({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), y0: y0, y1: y1, ref: null, noBreach: true }, o || {});
    CBZ.colliders.push(c); if (b && b.colliders) b.colliders.push(c);
    return c;
  }
  function deck(b, x0, x1, z0, z1, top, ramp) {
    const p = { minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), top: top };
    if (ramp) p.ramp = ramp;
    CBZ.platforms.push(p); if (b && b.platforms) b.platforms.push(p);
    return p;
  }
  // lamps that come up at dusk: heads in world metres [{ x, y, z, s, gy, r }]
  function lamps(root, heads) { return CBZ.islandLampGlow ? CBZ.islandLampGlow(root, heads) : null; }

  // money over the counter: true when it was paid
  function pay(v, n, broke) {
    if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(n)) { say(v, broke || "It's $" + n + "."); return false; }
    if (v) v.cash = (v.cash | 0) + n;
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  function say(v, t) { if (v && !v.dead && CBZ.citySay) CBZ.citySay(v, t, null, { secs: 2.4, force: true }); }
  /* A SPOT YOU USE: find(px, pz) -> a target { x, z, pos } or null. One word on it. */
  let zoned = false;
  if (CBZ.onUpdate) CBZ.onUpdate(99.64, function () {
    if (zoned || !CBZ.interactions || !CBZ.interactions.registerZone) return;
    zoned = true;
    for (const z of ZONES) {
      CBZ.interactions.describe(z.kind, function () { return { label: z.label, note: "" }; });
      CBZ.interactions.registerZone(Object.assign({ thumb: true, near: 2.6, prio: 12 }, z, {
        find: function (px, pz) { return CBZ.game.mode === "city" ? z.find(px, pz, CBZ.player && CBZ.player.pos ? CBZ.player.pos.y : 0) : null; } }));
    }
  });

  CBZ.cityVenues = {
    kinds: KINDS, add: add, raise: raise, backHoles: backHoles, backHood: backHood, shell: shellOf, shopOf: shopOf, lots: LOTS, file: file, wire: wire, door: doorPoint, side: HSIDE,
    sheet: sheet, sheets: SHEETS, over: over, cell: cell, daylit: daylit, boards: boards, boardOn: boardOn, faceOf: faceOf, words: words, boxes: boxes, wares: wares, limb: limb, orb: orb, loft: loft, statue: statue, paint: paint, solid: solid, deck: deck, lamps: lamps, floorAt: floorAt,
    pay: pay, say: say, zone: zone, pile: pile, prize: prize,
    lotOf: function (kind) { for (const l of LOTS) if (l.building && l.building.venue === kind && !l.demolished) return l; return null; },
  };
})();
