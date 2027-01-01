/* ============================================================
   city/village_works.js — WHAT EACH VILLAGE LIVES ON.

   The five villages of Kesh and the Mbeya Federation are one kit: huts, a lane,
   a square of beaten earth. Each lane ran past the last hut and stopped. What
   the village lives on stands at the end of it now, one thing each:

     NUR HOLLOW    the dye yard: twelve vats in a mud-brick bank, madder,
                   indigo, saffron, walnut; the wool and the carpets drying on
                   the lines; three looms under a roof
     ADAR'S WELL   the well: a stone shaft under a wind pump with cloth sails
                   that turns with the wind, the cistern it fills, the channel
                   and the garden plots it waters
     KOLO          the coffee: drying tables with the beans at every stage from
                   red to pale, the pulping shed, the sacks by the scale
     TENDE         the date grove: palms with their fruit, ladders up them,
                   mats of dates in the sun, the crates
     RUVU          the brickfield: clay, moulds, bricks drying in rows, and the
                   kiln that burns with smoke over it

   Each is the last part of its village's own build (CBZ.townExtras, called by
   city/countries.js): it comes, parks and goes with the village. At the bottom
   a small builder says the land under all five at every start. Each gives work
   from six in the morning to six at night (a work anchor that `hires`,
   city/regionlife.js). Laid out in the lane's own frame: a on from its end, b
   to the right of it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.addLandmass) return;
  function flat(hex) { const f = function (v) { v /= 255; return Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 255); }; return (f((hex >> 16) & 255) << 16) | (f((hex >> 8) & 255) << 8) | f(hex & 255); }
  const C = { earth: flat(0x8a6f4c), woodDk: flat(0x5d432d) };
  // where each lane ends, and the way it was going; how far on (deep) and to each side (half) the ground is taken
  const SITES = {
    kesh_north: { u: 0, name: "Nur Hollow Dye Yard", role: "dyer", deep: 38, half: 26 },
    kesh_east: { u: 0, name: "Adar's Well Gardens", role: "gardener", deep: 42, half: 22 },
    mbeya_west: { u: 0, name: "Kolo Coffee Station", role: "coffee grower", deep: 40, half: 23 },
    mbeya_south: { u: 0, name: "Tende Date Grove", role: "date picker", deep: 44, half: 28 },
    mbeya_east: { u: 0, name: "Ruvu Brickfield", role: "brickmaker", deep: 40, half: 24 },
  };
  // the end of the village's lane, off its road records: the free end farthest from the way in
  function laneEnd(city, s) {
    const L = []; for (const r of city.roads || []) if (r && r.district === s.id && isFinite(r.x) && r.len > 0) L.push(r);
    if (!L.length) return null;
    const ends = []; for (const r of L) for (const e of [-1, 1]) ends.push({ x: r.vertical ? r.x : r.x + e * r.len / 2, z: r.vertical ? r.z + e * r.len / 2 : r.z, fx: r.vertical ? 0 : e, fz: r.vertical ? e : 0, w: r.w || 6, r: r });
    let inX = s.cx, inZ = s.cz, bd = 1e9;                       // the way in: where another road's end meets one of these
    for (const q of city.roads || []) if (q && q.district !== s.id && isFinite(q.x)) for (const e of [-1, 1]) { const x = q.vertical ? q.x : q.x + e * q.len / 2, z = q.vertical ? q.z + e * q.len / 2 : q.z; for (const p of ends) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd && d < 30) { bd = d; inX = p.x; inZ = p.z; } } }
    // (and where a road of the plan will come in: the country roads are laid after this, and the brickfield stood on the Mbeya Road's last forty metres)
    const come = []; for (const r of (CBZ.worldPlan && CBZ.worldPlan.routes) || []) for (const q of [r.pts[0], r.pts[r.pts.length - 1]]) come.push(q);
    const met = function (p) { return come.some(function (q) { return Math.hypot(p.x - q[0], p.z - q[1]) < 34; }); }; if (bd > 1e8) for (const p of ends) if (met(p)) { inX = p.x; inZ = p.z; bd = 0; }
    let best = null, B = -1;
    for (const p of ends) {
      if (met(p)) continue;
      if (L.some(function (o) { return o !== p.r && (o.vertical ? Math.abs(o.x - p.x) < 9 && Math.abs(o.z - p.z) < o.len / 2 + 4 : Math.abs(o.z - p.z) < 9 && Math.abs(o.x - p.x) < o.len / 2 + 4); })) continue;      // (it goes on from here)
      if ((city.roads || []).some(function (q) { return q && q.district !== s.id && isFinite(q.x) && (q.vertical ? Math.abs(q.x - p.x) < 26 && Math.abs(q.z - p.z) < q.len / 2 + 26 : Math.abs(q.z - p.z) < 26 && Math.abs(q.x - p.x) < q.len / 2 + 26); })) continue;  // (a road is there)
      const d = Math.hypot(p.x - inX, p.z - inZ) + 0.01; if (d > B) { B = d; best = p; }
    }
    return best;
  }
  const DYE = [0x7a1f18, 0x1d2a55, 0xa8701c, 0x3d2617, 0x4d5424];      // madder, indigo, saffron, walnut, olive
  const DRESS = {}, MOVE = { sails: null, smoke: null, x: 0, z: 0, t: 0 };

  function site(city, s) {
    const S = SITES[s.id], K = CBZ.harbourKit, E = S && laneEnd(city, s); if (!S || !K || !E || !city.root) return null;
    const H = K.begin(city.root), fx = E.fx, fz = E.fz, X = fx !== 0;
    const at = function (a, b) { return { x: E.x + fx * a - fz * b, z: E.z + fz * a + fx * b }; };
    const box = function (c, a, b, y, sa, h, sb) { const p = at(a, b); H.box(c, p.x, y, p.z, X ? sa : sb, h, X ? sb : sa, 0); };
    // a model (world/propmodels_works.js): its +x on along the lane, its +z to the right, turned `turn` from that
    const yaw = fz ? -fz * Math.PI / 2 : fx < 0 ? Math.PI : 0, prop = function (name, o, a, b, y, turn, k) { const p = at(a, b); H.prop(name, o, p.x, y || 0, p.z, yaw + (turn || 0), k); };
    const solid = function (a, b, sa, sb, y1) { const p = at(a, b), w = (X ? sa : sb) / 2, d = (X ? sb : sa) / 2; H.solid(p.x - w, p.z - d, p.x + w, p.z + d, y1); };
    const shelter = function (tin, a, b, sa, sb, h) { prop("openShed", { w: sa, d: sb, h: h, tin: tin }, a, b); for (const i of [-1, 1]) for (const j of [-1, 1]) solid(a + i * (sa / 2 - 0.3), b + j * (sb / 2 - 0.3), 0.24, 0.24, h); };
    const earth = function (a0, a1, half) { box(C.earth, (a0 + a1) / 2, 0, 0.025, a1 - a0, 0.05, half * 2); };
    const words = function (t, a, b, w, bg) { const p = at(a, b), r = Math.atan2(-fx, -fz); for (const o of [-1, 1]) box(C.woodDk, a, b + o * (w / 2 - 0.2), 1.35, 0.14, 2.7, 0.14); box(C.woodDk, a + 0.02, b, 2.2, 0.08, 0.86, w + 0.1); solid(a, b, 0.3, w, 2.7); return [{ t: t, x: p.x - fx * 0.05, y: 2.2, z: p.z - fz * 0.05, r: r, w: w, h: 0.74, bg: bg, fg: "#f6ead0" }]; };
    const end = function (name, board, spots, home) {
      H.flush(name); K.words(city.root, board, name + "-board");
      if (CBZ.registerWorkAnchor) { const o = at(S.deep / 2, 0); CBZ.registerWorkAnchor({ biome: s.id, kind: S.role, role: S.role, hires: true, dress: true, x: o.x, z: o.z, cap: 4, home: at(-6, 2.5), spots: spots.map(function (q) { return at(q[0], q[1]); }) }); }
      const e = at(-9, 3.5), v = at(S.deep * 0.45, 0); (CBZ.harbourViews = CBZ.harbourViews || {})[s.id] = [e.x, 1.9, e.z, v.x, 1.6, v.z];
    };
    return { E: E, at: at, box: box, prop: prop, yaw: yaw, solid: solid, shelter: shelter, earth: earth, words: words, end: end, lite: H.lite, root: city.root };
  }

  DRESS.kesh_north = function (Q) {
    Q.earth(0, 36, 22);
    // the vats: a bank of mud brick with twelve round mouths in it, each its own colour
    Q.prop("mudBank", { w: 9.4, d: 14, h: 0.9 }, 14, 0); Q.solid(14, 0, 9.4, 14, 0.9); for (const e of [-1, 1]) { Q.prop("mudBank", { w: 1.4, d: 1.6, h: 0.46 }, 8.6, e * 3); Q.solid(8.6, e * 3, 1.4, 1.6, 0.46); }
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) Q.prop("dyeVat", { hex: DYE[(i * 3 + j * 2) % 5], n: (i + j) % 3, pole: (i + j * 2) % 4 === 1 ? 1 : 0 }, 11 + i * 3, -5 + j * 3.35, 0.9);
    // the lines behind the vats: wool in hanks, and carpets between them
    for (let r = 0; r < 3; r++) { Q.prop("woolLine", { rugs: r === 1 ? 1 : 0, dye: DYE, n: r }, 21.5 + r * 3.2, 0, 0, Math.PI / 2); for (const e of [-1, 0, 1]) Q.solid(21.5 + r * 3.2, e * 9.1, 0.2, 0.2, 2.6); }
    // the looms, three upright under one roof, a carpet begun on each; what the vats are fed with, in open sacks
    Q.shelter(0, 14, -15.5, 11, 5.4, 2.9); for (const o of [-3.4, 0, 3.4]) { Q.prop("carpetLoom", { hex: o ? DYE[0] : DYE[1] }, 14 + o, -16.4); Q.solid(14 + o, -16.4, 2.7, 0.4, 2.2); }
    for (let i = 0; i < 5; i++) { Q.prop("sack", { open: 1, hex: DYE[i], n: i }, 9 + i * 0.95, 14.5 + (i % 2) * 0.7); Q.prop("sack", { n: i }, 8.7 + i * 1.02, 15.9 + (i % 2) * 0.3, 0, i); } Q.solid(10.9, 15.2, 5, 2, 0.6);
    Q.end("nur-hollow-dye-yard", Q.words("NUR HOLLOW DYE YARD", 1.6, 9, 5.2, "#5a1f1c"), [[8, -1.5], [19.4, 4], [14, -13.8], [19.6, -5], [8.2, 5.4]]);
  };

  DRESS.kesh_east = function (Q) {
    Q.earth(0, 20, 12);
    // the shaft with its steps, the pump astride it
    Q.prop("stoneWell", { r: 1.55 }, 11, 0); Q.solid(11, 0, 3.9, 3.9, 1.5); if (CBZ.platforms) for (const q of [[2.75, 0.22], [2.4, 0.44]]) { const p = Q.at(11, 0); CBZ.platforms.push({ minX: p.x - q[0], maxX: p.x + q[0], minZ: p.z - q[0], maxZ: p.z + q[0], top: q[1] }); } Q.prop("windPump", {}, 11, 0); for (const i of [-1, 1]) for (const j of [-1, 1]) Q.solid(11 + i * 2.35, j * 2.35, 0.34, 0.34, 5);
    { const g = new THREE.Group(), p = Q.at(9.45, 0), R = CBZ.propModel && CBZ.propModel("windRotor", {}); if (R) { const m = new THREE.Mesh(R, CBZ.propMaterial()); m.userData.moves = true; m.castShadow = true; m.name = "adars-well-sails"; g.add(m); }
      g.name = "adars-well-rotor"; g.userData.dynamic = g.userData.part = true; g.position.set(p.x, 9.55, p.z); g.rotation.y = Q.yaw; Q.root.add(g); MOVE.sails = g; MOVE.yaw = g.rotation.y; MOVE.x = p.x; MOVE.z = p.z; }
    // the cistern, the channel on its piers, the plots it runs down to
    Q.prop("stoneBasin", { w: 4.4, d: 6, h: 1.4 }, 18.4, 0); Q.solid(18.4, 0, 4.4, 6, 1.4); Q.box(C.woodDk, 14.8, 0, 1.52, 3.6, 0.06, 0.46); for (const e of [-1, 1]) Q.box(C.woodDk, 14.8, e * 0.23, 1.6, 3.6, 0.2, 0.05);
    Q.prop("stoneBasin", { w: 17, d: 0.9, h: 0.6, t: 0.22 }, 29.2, 0); Q.solid(29.2, 0, 17, 0.9, 0.6); for (let i = 0; i < 4; i++) for (const e of [-1, 1]) Q.prop("cropBed", { w: 3.5, d: Q.lite ? 8 : 11, kind: (i + (e > 0 ? 1 : 0)) % 3, n: i }, 23.4 + i * 4.3, e * 6.6);
    for (const e of [-1, 1]) { Q.prop("stoneBasin", { w: 4.2, d: 1.1, h: 0.6, t: 0.2 }, 6.4, e * 7); Q.solid(6.4, e * 7, 4.2, 1.1, 0.6); }
    Q.end("adars-well", Q.words("ADAR'S WELL", 1.6, 9, 3.6, "#1f5560"), [[21.4, 4.2], [25.6, -1.6], [29.9, 1.6], [34.2, -1.6], [15.6, 3.8]]);
  };

  DRESS.mbeya_west = function (Q) {
    Q.earth(0, 38, 20);
    // the tables: legs, a frame, and the beans on the mat, redder towards the pulper, paler towards the sacks
    const T = [0x7a1c16, 0x6e2418, 0x6a4a28, 0x9c8555, 0xa89464]; for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { Q.prop("coffeeBed", { l: 12.4, hex: T[i], n: i + (e > 0 ? 5 : 0) }, 9 + i * 4.6, e * 8.4); Q.solid(9 + i * 4.6, e * 8.4, 1.8, 12.5, 1.0); }
    // the pulping shed across the end: the pulper, the wash channel, the scale, the sacks
    Q.shelter(1, 34, 0, 7, 17, 3.2); Q.prop("pulper", {}, 34, -4.8, 0, 0, 1.2); Q.solid(34, -4.7, 1.7, 1.5, 2.5); Q.prop("stoneBasin", { w: 1.3, d: 5.6, h: 0.7, t: 0.2 }, 34, -0.4); Q.solid(34, -0.4, 1.3, 5.6, 0.7);
    Q.prop("sackStack", { w: 4, d: 3, rows: 3 }, 33.6, 5.5); Q.solid(33.6, 5.5, 3.3, 1.7, 0.9); for (let i = 0; i < 4; i++) Q.prop("sack", { n: i }, 31.4 + i * 0.62, 7.1 + (i % 2) * 0.35, 0, i);
    Q.prop("beamScale", {}, 30.2, 3.2); Q.solid(30.2, 3.2, 0.3, 0.3, 2.3);
    Q.end("kolo-coffee", Q.words("KOLO GROWERS' COFFEE STATION", 1.6, 9.5, 6.4, "#4a2c1a"), [[11.3, 3], [15.9, -3], [20.5, 3.4], [25.1, -3.4], [31.4, 0.8]]);
  };

  DRESS.mbeya_south = function (Q) {
    Q.earth(0, 13, 11);
    const at = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) { if (i === 0 && (j === 2 || j === 3)) continue; const k = i * 6 + j; at.push({ a: 11 + i * 8.6 + ((k * 7) % 5 - 2) * 0.5, b: -21 + j * 8.4 + ((k * 3) % 5 - 2) * 0.5, s: 0.86 + ((k * 11) % 7) * 0.045, r: k * 1.7 }); }
    at.forEach(function (p, i) { Q.prop("datePalm", { v: i % 3 }, p.a, p.b, 0, p.r, p.s); });
    for (const p of at) { Q.solid(p.a, p.b, 0.5, 0.5, 6.5); Q.prop("heap", { rx: 1.15, h: 0.16, hex: 0x5f4a30 }, p.a, p.b, 0, p.r); }
    // ladders up three of them, mats of fruit in the sun, crates under a thatch
    for (const k of [3, 8, 14]) { const p = at[k]; Q.prop("pickLadder", { h: 6.2 }, p.a - 1.85, p.b); }
    for (let i = 0; i < 6; i++) Q.prop("dryingMat", { hex: i % 3 ? 0x5a2d14 : 0x9a641c, n: i }, 4.2 + (i % 2) * 3.4, -7.5 + (i >> 1) * 3.4 + (i > 3 ? 4.4 : 0), 0.035, (i % 3 - 1) * 0.06);      // (on the trodden earth, not half in it)
    Q.shelter(0, 7, 14.5, 6, 6, 2.8); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) Q.prop("fruitBoxes", { hex: (i + j) % 3 ? 0x5a2d14 : 0x9a641c, rows: (i * 2 + j) % 4 + 1 }, 5.7 + i * 0.74, 13.4 + j * 0.62, 0, ((i * 5 + j * 3) % 5 - 2) * 0.03); Q.solid(6.8, 14.3, 2.9, 2.4, 1.2);
    Q.end("tende-dates", Q.words("TENDE DATES", 1.6, 8.2, 3.4, "#5a2e14"), [[9.4, -5.6], [15, 4], [23.6, -4], [6, 10.4], [24, 8]]);
  };

  DRESS.mbeya_east = function (Q) {
    Q.earth(0, 38, 21);
    // the kiln: a stepped stack of its own bricks daubed with mud, three fire mouths a side
    Q.prop("brickKiln", { w: 8.6, d: 11 }, 25, 0); Q.solid(25, 0, 8.6, 11, 4.4);
    { const g = []; for (const j of [-3.2, 0, 3.2]) for (const e of [-1, 1]) { const p = Q.at(25 + e * 4.35, j), b = new THREE.BoxGeometry(Q.E.fx ? 0.04 : 0.62, 0.42, Q.E.fx ? 0.62 : 0.04); b.translate(p.x, 0.36, p.z); g.push(b); } const BGU = THREE.BufferGeometryUtils, mg = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries), hm = new THREE.MeshLambertMaterial({ color: 0x3a1206, emissive: 0xff5a12, emissiveIntensity: 0.9 }); for (const o of mg ? [mg(g)] : g) { const m = new THREE.Mesh(o, hm); m.name = "ruvu-kiln-fire"; m.matrixAutoUpdate = false; m.updateMatrix(); Q.root.add(m); } }
    const F = CBZ.foundryWorks; if (F && F.plume) { const p = Q.at(25, 0), q = F.plume(p.x, 4.6, p.z, { name: "ruvu-smoke", n: Q.lite ? 20 : 34, life: 12, rise: 16, lean: 18, small: 1.6, big: 5.5, thick: 0.42, col: 0xb8b0a6 }); Q.root.add(q); MOVE.smoke = q; }
    // the bricks drying in hacks, the older ones higher and thatched
    for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const old = i % 3 === 2, rows = old ? 4 : 2; Q.prop("brickHack", { l: 11.6, rows: rows, cap: old ? 1 : 0, step: Q.lite ? 0.32 : 0.215, n: i }, 6.5 + i * 2.7, e * 11); Q.solid(6.5 + i * 2.7, e * 11, 0.62, 11.6, rows * 0.22 + 0.06); }
    // the clay and the pit it is trodden in, the moulding table under its roof, the finished ones by the lane
    Q.prop("heap", { rx: 3.2, rz: 2.7, h: 1.7, hex: 0x5a3c26, lumps: 26, shovel: 1 }, 33.5, -13); Q.solid(33.5, -13, 4.6, 4.2, 1.0); Q.prop("stoneBasin", { w: 4.6, d: 4.6, h: 0.42, t: 0.3, water: 0x4a3524 }, 33.5, -6.5); Q.solid(33.5, -6.5, 4.6, 4.6, 0.42);
    Q.shelter(0, 33.5, 11.5, 6, 6, 2.8); Q.prop("mouldTable", {}, 33.5, 11.5); Q.solid(33.5, 11.5, 3.2, 1.3, 0.95); Q.prop("barrow", { hex: 0x5a3c26 }, 30.4, -10.6, 0, 1.9);
    for (let i = 0; i < 3; i++) { Q.prop("brickStack", { w: 1.9, h: 1.2, d: 1.9, n: i }, 3.6, -8.5 - i * 2.6); Q.solid(3.6, -8.5 - i * 2.6, 1.9, 1.9, 1.25); }
    Q.end("ruvu-brickfield", Q.words("RUVU BRICKS", 1.6, 8.6, 3.4, "#5a2618"), [[17.6, 3.4], [19, -3.4], [10.5, 3.6], [33.5, 9.6], [32, 1.5]]);
  };

  CBZ.townExtras = CBZ.townExtras || {};
  for (const id in DRESS) CBZ.townExtras[id] = function (city, s) { const Q = site(city, s); if (Q) DRESS[id](Q); };

  if (CBZ.onUpdate) CBZ.onUpdate(48, function (dt) {
    const P = CBZ.player; if (!P || !P.pos) return; MOVE.t += dt || 0;
    if (MOVE.sails && MOVE.sails.parent && Math.hypot(P.pos.x - MOVE.x, P.pos.z - MOVE.z) < 260) { MOVE.sails.rotation.set(MOVE.t * 0.9 + 0.35 * Math.sin(MOVE.t * 0.31), MOVE.yaw, 0, "YXZ"); MOVE.sails.updateMatrix(); }
    if (MOVE.smoke && MOVE.smoke.parent && CBZ.foundryWorks && CBZ.foundryWorks.breathe && Math.hypot(P.pos.x - MOVE.smoke.position.x, P.pos.z - MOVE.smoke.position.z) < 900) CBZ.foundryWorks.breathe(MOVE.smoke, MOVE.t);
  });

  // THE LAND UNDER THEM, at every start (a village's own builder waits until somebody comes near)
  CBZ.addLandmass(function (city) {
    MOVE.sails = MOVE.smoke = null; if (!city) return;
    for (const cd of CBZ.COUNTRIES || []) for (const s of cd.settlements || []) {
      const S = SITES[s.id], E = S && laneEnd(city, s); if (!E) continue;
      const p = [], q = { minX: 1e9, maxX: -1e9, minZ: 1e9, maxZ: -1e9 }; for (const a of [0, S.deep]) for (const b of [-S.half, S.half]) p.push({ x: E.x + E.fx * a - E.fz * b, z: E.z + E.fz * a + E.fx * b }); for (const k of p) { q.minX = Math.min(q.minX, k.x); q.maxX = Math.max(q.maxX, k.x); q.minZ = Math.min(q.minZ, k.z); q.maxZ = Math.max(q.maxZ, k.z); }
      CBZ.registerCityRegion(city, Object.assign({ name: S.name, subtitle: s.name, kind: "rect", biome: s.id, pad: 0, settlement: true }, q)); if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder(Object.assign({ pad: 5, name: S.name }, q));
    }
  }, 45.9);
  CBZ.villageWorks = { sites: SITES, laneEnd: laneEnd };
})();
