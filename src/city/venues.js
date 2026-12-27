/* ============================================================
   city/venues.js: PLACES THAT ARE NOT A SHOP IN A SHELL.

   A cinema, a grand hotel, a parish church, an art museum, a bowling
   alley, a supermarket with its own car park, a laundromat, a brewery
   with a taproom, a palm house, a car wash and a multi-storey car park.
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
      if (D.hours !== undefined && T.HOURS && !(kk in T.HOURS)) T.HOURS[kk] = D.hours;
      if (D.till && T.TILL && T.TILL[kk] == null) T.TILL[kk] = D.till;
      if (D.trade && T.TRADE && !T.TRADE[kk]) T.TRADE[kk] = D.trade;
      if (D.stock && E && E.SHOP_STOCK && !E.SHOP_STOCK[kk]) E.SHOP_STOCK[kk] = D.stock;
      if (D.icon && M && M.kinds && !M.kinds[kk]) M.kinds[kk] = Object.assign({ poi: 1 }, D.icon, { g: typeof D.icon.g === "function" ? D.icon.g : (M.kinds[D.icon.g] || M.kinds._default).g });
    }
    if (CBZ.cityCounterAsk) CBZ.cityCounterAsk(function (v, lot, kind, addRow) {
      const id = lot && lot.building && lot.building.venue, D = id && KINDS[id];
      if (D && D.ask) D.ask(v, lot, addRow);
    });
    // what the person behind the desk is called (city/roles.js)
    const prev = CBZ.shopTrade;
    CBZ.shopTrade = function (lot) {
      const id = lot && lot.building && lot.building.venue, D = id && KINDS[id];
      return D && D.keeper ? { keeper: D.keeper } : prev ? prev(lot) : null;
    };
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
    const w = r.w || D.w, d = r.d || D.d, side = r.side || 0, st = r.storeys || r.s || D.storeys || 1;
    const R = Object.assign({}, r, { w: w, d: d, side: side, storeys: st });
    if (D.raise) return yield* D.raise(env, R, D);
    const shop = shopOf(r.kind);
    const opts = Object.assign({ facade: "office", district: "commercial" }, D.shell ? D.shell(R) : null, r.opts || null);
    if (r.reach != null) opts.reach = r.reach;
    if (r.houseNumber != null) opts.houseNumber = r.houseNumber;
    const make = CBZ.cityMakeBuilding;
    const b = make.steps ? yield* make.steps(env.root, r.x, r.z, w, d, st, D.color, side, opts) : make(env.root, r.x, r.z, w, d, st, D.color, side, opts);
    const lot = r.lot || { cx: r.x, cz: r.z, w: w, d: d, district: env.district || "island" };
    const door = doorPoint(r.x, r.z, w, d, side);
    lot.kind = shop.kind;
    lot.noBoard = true;                                 // (city/plots.js: nobody hawks it from the pavement)
    if (D.civic) lot.private = true;                    // the parish's, the trustees': not for sale at all
    const lift = st >= 2 && CBZ.cityLiftPick && !D.noLift;
    const plan0 = !lift && CBZ.civicRoomPlan ? CBZ.civicRoomPlan(b, r.kind) : null;
    lot.building = Object.assign({}, b, { shop: shop, name: D.name, sign: D.sign, side: side, door: door, venue: r.kind, keeperWear: D.wear || null });
    // the lift's slot first where there is one: the plan is drawn round it
    if (lift) { try { CBZ.cityLiftPick(lot.building); } catch (e) { console.warn("[venue lift]", r.kind, e); } }
    const plan = plan0 || (CBZ.civicRoomPlan ? CBZ.civicRoomPlan(lift ? lot.building : b, r.kind) : null);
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
    file(env, r, lot);
    return { b: b, lot: lot };
  }
  function file(env, r, lot) {
    if (!r.lot && env.lots) env.lots.push(lot);
    if (!r.lot && env.city && env.city.shopLots && lot.building.shop) env.city.shopLots.push(lot);
    LOTS.push(lot);
  }
  const LOTS = [];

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
    m._shared = true;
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
    const mk = function () { const m = new THREE.MeshBasicMaterial({ map: sh.tex, alphaTest: 0.5 }); m._shared = true; return { mat: m, tex: sh.tex, W: sh.W, H: sh.H }; };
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

  // merged boxes of one's own beside or on a shell: [x, y, z, w, h, d, color, yaw?]
  function boxes(parent, list, o) {
    if (!list.length) return null;
    const pos = [], nor = [], col = [], idx = [], c3 = new THREE.Color();
    for (const q of list) {
      const g = q.geo || new THREE.BoxGeometry(q[3], q[4], q[5]);
      const yaw = q.geo ? q.yaw || 0 : q[7] || 0, cx = q.geo ? q.x : q[0], cy = q.geo ? q.y : q[1], cz = q.geo ? q.z : q[2];
      const P = g.attributes.position, N = g.attributes.normal, I = g.index, n0 = pos.length / 3, c = Math.cos(yaw), s = Math.sin(yaw);
      const raw = q.geo ? q.color : q[6]; c3.setHex(o && o.glow || !CBZ.cityGradeHex ? raw : CBZ.cityGradeHex(raw));      // (the shell's own paint: buildings.js grades every swatch)
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i), nx = N.getX(i), nz = N.getZ(i);
        pos.push(cx + x * c + z * s, cy + P.getY(i), cz - x * s + z * c); nor.push(nx * c + nz * s, N.getY(i), -nx * s + nz * c); col.push(c3.r, c3.g, c3.b);
      }
      if (I) for (let i = 0; i < I.count; i++) idx.push(n0 + I.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(n0 + i);
      g.dispose();
    }
    const G = new THREE.BufferGeometry();
    G.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    G.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    G.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    G.setIndex(idx);
    const m = new THREE.Mesh(G, (o && o.mat) || paint(o && o.glow));
    m.name = (o && o.name) || "venue-parts"; m.castShadow = !(o && (o.glow || o.shadow === false)); m.receiveShadow = !(o && o.glow); m._cbzExterior = true;
    parent.add(m);
    return m;
  }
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
  const ZONES = [];
  function zone(z) { ZONES.push(z); }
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
    kinds: KINDS, add: add, raise: raise, shopOf: shopOf, lots: LOTS, file: file, wire: wire, door: doorPoint, side: HSIDE,
    sheet: sheet, daylit: daylit, boards: boards, boardOn: boardOn, faceOf: faceOf, words: words, boxes: boxes, paint: paint, solid: solid, deck: deck, lamps: lamps, floorAt: floorAt,
    pay: pay, say: say, zone: zone,
    lotOf: function (kind) { for (const l of LOTS) if (l.building && l.building.venue === kind && !l.demolished) return l; return null; },
  };
})();
