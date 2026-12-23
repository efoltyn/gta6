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
  const C = { mud: flat(0xb48a5c), mudDk: flat(0x8d683f), earth: flat(0x8a6f4c), stone: flat(0x9a8c74), stoneDk: flat(0x766a57), wood: flat(0x8a6a48), woodDk: flat(0x5d432d), thatch: flat(0xb09354), tin: flat(0x9aa3a6), cloth: flat(0xe6dcc4), sack: flat(0xc4ad84), water: flat(0x4f8f9c), green: flat(0x5f8a3c), leaf: flat(0x3f6b2c),
    madder: flat(0xa3322a), indigo: flat(0x2c3f7c), saffron: flat(0xd99a2b), walnut: flat(0x5c3a24), olive: flat(0x6f7a34), cherry: flat(0xa82f28), bean: flat(0xc9b487), roast: flat(0x8a6a42), brick: flat(0x9c5238), clay: flat(0x7d5a40), raw: flat(0xb08a66), soot: flat(0x2b2724), date: flat(0x7a3f1c), gold: flat(0xc98a2c) };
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
  const DRESS = {}, MOVE = { sails: null, smoke: null, x: 0, z: 0, t: 0 };

  function site(city, s) {
    const S = SITES[s.id], K = CBZ.harbourKit, E = S && laneEnd(city, s); if (!S || !K || !E || !city.root) return null;
    const H = K.begin(city.root), fx = E.fx, fz = E.fz, X = fx !== 0;
    const at = function (a, b) { return { x: E.x + fx * a - fz * b, z: E.z + fz * a + fx * b }; };
    const box = function (c, a, b, y, sa, h, sb) { const p = at(a, b); H.box(c, p.x, y, p.z, X ? sa : sb, h, X ? sb : sa, 0); };
    const geo = function (c, g, a, b, y) { if (fz) g.rotateY(Math.PI / 2 * (fz > 0 ? -1 : 1)); else if (fx < 0) g.rotateY(Math.PI); const p = at(a, b); g.translate(p.x, y, p.z); H.put(c, g); };      // (local +x is on along the lane)
    const solid = function (a, b, sa, sb, y1) { const p = at(a, b), w = (X ? sa : sb) / 2, d = (X ? sb : sa) / 2; H.solid(p.x - w, p.z - d, p.x + w, p.z + d, y1); };
    const cyl = function (c, r0, r1, h, a, b, y, n) { geo(c, new THREE.CylinderGeometry(r1, r0, h, n || 12), a, b, y + h / 2); };
    // a roof on four posts, open all round: `c` what it is thatched or roofed with
    const shelter = function (c, a, b, sa, sb, h) { for (const i of [-1, 1]) for (const j of [-1, 1]) { box(C.woodDk, a + i * (sa / 2 - 0.3), b + j * (sb / 2 - 0.3), h / 2, 0.2, h, 0.2); solid(a + i * (sa / 2 - 0.3), b + j * (sb / 2 - 0.3), 0.3, 0.3, h); } for (const j of [-1, 1]) { const w = sb / 2 + 0.5, g = new THREE.BoxGeometry(sa + 1, c === C.thatch ? 0.3 : 0.08, w / Math.cos(0.4)); g.rotateX(j * 0.4); geo(c, g, a, b + j * w / 2, h + 0.1 + Math.tan(0.4) * w / 2); } };
    const earth = function (a0, a1, half) { box(C.earth, (a0 + a1) / 2, 0, 0.025, a1 - a0, 0.05, half * 2); };
    const words = function (t, a, b, w, bg) { const p = at(a, b), r = Math.atan2(-fx, -fz); for (const o of [-1, 1]) box(C.woodDk, a, b + o * (w / 2 - 0.2), 1.35, 0.14, 2.7, 0.14); box(C.woodDk, a + 0.02, b, 2.2, 0.08, 0.86, w + 0.1); solid(a, b, 0.3, w, 2.7); return [{ t: t, x: p.x - fx * 0.05, y: 2.2, z: p.z - fz * 0.05, r: r, w: w, h: 0.74, bg: bg, fg: "#f6ead0" }]; };
    const end = function (name, board, spots, home) {
      H.flush(name); K.words(city.root, board, name + "-board");
      if (CBZ.registerWorkAnchor) { const o = at(S.deep / 2, 0); CBZ.registerWorkAnchor({ biome: s.id, kind: S.role, role: S.role, hires: true, dress: true, x: o.x, z: o.z, cap: 4, home: at(-6, 2.5), spots: spots.map(function (q) { return at(q[0], q[1]); }) }); }
      const e = at(-9, 3.5), v = at(S.deep * 0.45, 0); (CBZ.harbourViews = CBZ.harbourViews || {})[s.id] = [e.x, 1.9, e.z, v.x, 1.6, v.z];
    };
    return { E: E, at: at, box: box, geo: geo, solid: solid, cyl: cyl, shelter: shelter, earth: earth, words: words, end: end, lite: H.lite, root: city.root };
  }

  DRESS.kesh_north = function (Q) {
    Q.earth(0, 36, 22);
    // the vats: a bank of mud brick with twelve round mouths in it, each its own colour
    Q.box(C.mud, 14, 0, 0.45, 9.4, 0.9, 14); Q.box(C.mudDk, 14, 0, 0.12, 9.9, 0.24, 14.5); Q.solid(14, 0, 9.4, 14, 0.9); for (const e of [-1, 1]) Q.box(C.mud, 8.6, e * 3, 0.24, 1.4, 0.48, 1.6);
    const dye = [C.madder, C.indigo, C.saffron, C.walnut, C.olive]; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const a = 11 + i * 3, b = -5 + j * 3.35; Q.cyl(C.mudDk, 1.36, 1.36, 0.16, a, b, 0.9, 16); Q.cyl(dye[(i * 3 + j * 2) % 5], 1.12, 1.12, 0.03, a, b, 1.05, 16); }
    // the lines: wool in hanks and carpets, on poles behind the vats
    for (let r = 0; r < 3; r++) { const a = 21.5 + r * 3.2; for (const e of [-1, 0, 1]) { Q.box(C.woodDk, a, e * 9, 1.35, 0.14, 2.7, 0.14); } Q.box(C.wood, a, 0, 2.62, 0.09, 0.09, 18.2); for (let k = 0; k < (Q.lite ? 7 : 14); k++) { const b = -8.4 + k * (Q.lite ? 2.6 : 1.27), c = dye[(k * 2 + r) % 5]; if (r === 1) { if (k % 2) continue; Q.box(c, a, b, 1.75, 0.07, 1.7, 1.9); Q.box(dye[(k + 3) % 5], a, b, 1.75, 0.085, 1.1, 1.25); Q.box(C.cloth, a, b, 1.75, 0.1, 0.5, 0.6); } else Q.box(c, a, b, 1.98, 0.2, 1.2, Q.lite ? 1.2 : 0.62); } }
    // the looms, three upright under one roof, a carpet begun on each
    Q.shelter(C.thatch, 14, -15.5, 11, 5.4, 2.9); for (const o of [-3.4, 0, 3.4]) { for (const e of [-1, 1]) Q.box(C.woodDk, 14 + o + e * 1.2, -16.4, 1.1, 0.16, 2.2, 0.16); for (const y of [0.4, 2.1]) Q.box(C.wood, 14 + o, -16.4, y, 2.6, 0.16, 0.16); Q.box(C.cloth, 14 + o, -16.4, 1.55, 2.1, 1.0, 0.03); Q.box(o ? C.madder : C.indigo, 14 + o, -16.4, 0.78, 2.1, 0.62, 0.05); Q.box(C.saffron, 14 + o, -16.4, 0.78, 1.3, 0.3, 0.065); Q.box(C.wood, 14 + o, -15.2, 0.24, 1.6, 0.12, 0.4); Q.solid(14 + o, -16.4, 2.7, 0.4, 2.2); }
    for (let i = 0; i < 5; i++) Q.box(dye[i], 9 + i * 1.1, 14.5 + (i % 2) * 1.2, 0.45, 1.0, 0.9, 1.1);
    Q.end("nur-hollow-dye-yard", Q.words("NUR HOLLOW DYE YARD", 1.6, 9, 5.2, "#5a1f1c"), [[8, -1.5], [19.4, 4], [14, -13.8], [19.6, -5], [8.2, 5.4]]);
  };

  DRESS.kesh_east = function (Q) {
    Q.earth(0, 20, 12);
    // the shaft with its steps, the pump over it: a lattice mast, a tail, eight cloth sails
    Q.cyl(C.stoneDk, 3.7, 3.7, 0.22, 11, 0, 0, 20); Q.cyl(C.stone, 3.2, 3.2, 0.24, 11, 0, 0.2, 20); Q.cyl(C.stone, 1.9, 1.9, 0.95, 11, 0, 0.4, 18); Q.cyl(C.stoneDk, 2.05, 2.05, 0.14, 11, 0, 1.35, 18); Q.cyl(C.water, 1.55, 1.55, 0.02, 11, 0, 1.49, 18); Q.solid(11, 0, 3.8, 3.8, 1.5);
    for (const i of [-1, 1]) for (const j of [-1, 1]) { const g = new THREE.BoxGeometry(0.16, 9.3, 0.16); g.rotateZ(i * 0.17); g.rotateX(-j * 0.17); Q.geo(C.woodDk, g, 11 + i * 1.5, j * 1.5, 5.0); } for (const y of [3.2, 5.6, 7.8]) { const w = 2.3 * (1 - y / 11) + 0.35; for (const e of [-1, 1]) { Q.box(C.wood, 11 + e * w, 0, y, 0.1, 0.1, w * 2); Q.box(C.wood, 11, e * w, y, w * 2, 0.1, 0.1); } } Q.box(C.woodDk, 11, 0, 9.55, 2.6, 0.3, 0.3); Q.box(C.tin, 13.4, 0, 9.75, 1.7, 1.3, 0.05); Q.box(C.tin, 11, 0, 5.4, 0.08, 8, 0.08);
    { const g = new THREE.Group(), p = Q.at(9.45, 0), wm = CBZ.cmat ? CBZ.cmat(C.wood) : new THREE.MeshLambertMaterial({ color: C.wood }), cm = CBZ.cmat ? CBZ.cmat(C.cloth) : wm, bars = [], sails = []; for (let k = 0; k < 8; k++) { const t = k * Math.PI / 4, b = new THREE.BoxGeometry(0.07, 2.9, 0.07); b.translate(0, 1.5, 0); b.rotateX(t); bars.push(b); const s = new THREE.BufferGeometry(); s.setAttribute("position", new THREE.Float32BufferAttribute([0, 0.7, 0.03, 0, 2.85, 0.03, 0.42, 2.7, 1.25], 3)); s.setAttribute("normal", new THREE.Float32BufferAttribute([-0.9, 0, 0.4, -0.9, 0, 0.4, -0.9, 0, 0.4], 3)); s.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1], 2)); s.setIndex([0, 1, 2, 0, 2, 1]); s.rotateX(t); sails.push(s); }
      const BGU = THREE.BufferGeometryUtils, mg = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries); for (const q of [[bars, wm], [sails, cm]]) for (const o of mg ? [mg(q[0])] : q[0]) { const m = new THREE.Mesh(o, q[1]); m.userData.moves = true; m.castShadow = true; m.name = "adars-well-sails"; g.add(m); }
      g.name = "adars-well-rotor"; g.userData.dynamic = true; g.position.set(p.x, 9.55, p.z); g.rotation.y = Math.atan2(-Q.E.fz, Q.E.fx); Q.root.add(g); MOVE.sails = g; MOVE.yaw = g.rotation.y; MOVE.x = p.x; MOVE.z = p.z; }
    // the cistern, the channel on its piers, the plots it runs down to
    Q.box(C.stone, 18.4, 0, 0.7, 4.4, 1.4, 6); Q.box(C.water, 18.4, 0, 1.41, 3.7, 0.03, 5.3); for (const e of [-1, 1]) { Q.box(C.stoneDk, 18.4 + e * 2.05, 0, 1.45, 0.36, 0.14, 6.1); Q.box(C.stoneDk, 18.4, e * 2.85, 1.45, 4.5, 0.14, 0.36); } Q.solid(18.4, 0, 4.4, 6, 1.5); Q.box(C.woodDk, 14.8, 0, 1.75, 3.6, 0.12, 0.5);
    Q.box(C.stone, 29, 0, 0.3, 17, 0.6, 0.9); Q.box(C.water, 29, 0, 0.61, 17, 0.02, 0.5); for (let i = 0; i < 4; i++) for (const e of [-1, 1]) { const a = 23.4 + i * 4.3, b = e * 6.6; Q.box(C.clay, a, b, 0.1, 3.5, 0.2, 11); for (let r = 0; r < (Q.lite ? 3 : 5); r++) for (let k = 0; k < (Q.lite ? 4 : 8); k++) Q.box((i + (e > 0 ? 1 : 0)) % 3 === 0 ? C.leaf : C.green, a - 1.3 + r * (Q.lite ? 1.3 : 0.65), b - 4.8 + k * (Q.lite ? 3.0 : 1.36), 0.34 + (i % 2) * 0.14, 0.42, 0.36 + (i % 2) * 0.3, 0.5); }
    for (const e of [-1, 1]) { Q.box(C.stone, 6.4, e * 7, 0.3, 4.2, 0.6, 1.1); Q.box(C.water, 6.4, e * 7, 0.6, 3.8, 0.03, 0.7); Q.solid(6.4, e * 7, 4.2, 1.1, 0.6); }
    Q.end("adars-well", Q.words("ADAR'S WELL", 1.6, 9, 3.6, "#1f5560"), [[21.4, 4.2], [25.6, -1.6], [29.9, 1.6], [34.2, -1.6], [15.6, 3.8]]);
  };

  DRESS.mbeya_west = function (Q) {
    Q.earth(0, 38, 20);
    // the tables: legs, a frame, and the beans on the mat, redder towards the pulper, paler towards the sacks
    const T = [C.cherry, C.cherry, C.roast, C.bean, C.bean]; for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const a = 9 + i * 4.6, b = e * 8.4; Q.box(C.woodDk, a, b, 0.86, 1.7, 0.08, 12.4); Q.box(T[i], a, b, 0.93, 1.5, 0.07, 12.1); for (const s of [-1, 1]) Q.box(C.wood, a + s * 0.86, b, 0.96, 0.08, 0.2, 12.5); for (let k = 0; k < 4; k++) for (const s of [-1, 1]) Q.box(C.woodDk, a + s * 0.7, b - 5.4 + k * 3.6, 0.42, 0.1, 0.84, 0.1); Q.solid(a, b, 1.8, 12.5, 1.0); if (!Q.lite) for (let k = 0; k < 9; k++) Q.box(T[i], a + ((k * 7) % 5 - 2) * 0.22, b - 5.2 + k * 1.3, 0.98, 0.5, 0.06, 0.7); }
    // the pulping shed across the end: the drum on its bed, the wash channel, the scale, the sacks
    Q.shelter(C.tin, 34, 0, 7, 17, 3.2); { const g = new THREE.CylinderGeometry(0.75, 0.75, 1.9, 14); g.rotateX(Math.PI / 2); Q.geo(C.tin, g, 34, -4.6, 1.5); } Q.box(C.madder, 34, -4.6, 0.6, 1.9, 0.8, 1.5); Q.box(C.tin, 34, -4.6, 2.55, 1.3, 0.5, 1.6); Q.solid(34, -4.6, 2.0, 2.0, 2.6); Q.box(C.stone, 34, -0.6, 0.35, 1.3, 0.7, 5.6); Q.box(C.water, 34, -0.6, 0.68, 0.9, 0.05, 5.2); Q.solid(34, -0.6, 1.3, 5.6, 0.7);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) for (let l = 0; l < (i + j) % 3 + 1; l++) Q.box(C.sack, 32.6 + j * 1.05, 4.1 + i * 0.85, 0.22 + l * 0.4, 0.98, 0.38, 0.72); Q.solid(33.6, 5.4, 3.2, 3.6, 1.2);
    Q.box(C.wood, 30.2, 3.2, 1.1, 0.14, 2.2, 0.14); Q.box(C.woodDk, 30.2, 3.2, 2.15, 0.1, 0.1, 1.5); for (const e of [-1, 1]) Q.box(C.tin, 30.2, 3.2 + e * 0.66, 1.3, 0.5, 0.05, 0.5);
    Q.end("kolo-coffee", Q.words("KOLO GROWERS' COFFEE STATION", 1.6, 9.5, 6.4, "#4a2c1a"), [[11.3, 3], [15.9, -3], [20.5, 3.4], [25.1, -3.4], [31.4, 0.8]]);
  };

  DRESS.mbeya_south = function (Q) {
    Q.earth(0, 13, 11);
    // the palms: one trunk and one crown, drawn as often as there are palms
    const at = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) { if (i === 0 && (j === 2 || j === 3)) continue; const k = i * 6 + j; at.push({ a: 11 + i * 8.6 + ((k * 7) % 5 - 2) * 0.5, b: -21 + j * 8.4 + ((k * 3) % 5 - 2) * 0.5, s: 0.86 + ((k * 11) % 7) * 0.045, r: k * 1.7 }); }
    const parts = []; { let x = 0; for (let k = 0; k < 7; k++) { const g = new THREE.CylinderGeometry(0.21 - k * 0.008, 0.25 - k * 0.008, 1.06, 8); x += 0.03 * k; g.translate(x, 0.5 + k, 0); parts.push([g, C.woodDk]); } const top = 7.1, tx = x + 0.1; for (let k = 0; k < 13; k++) { const t = k * 2.399, up = 0.75 - (k % 4) * 0.36, P = [], I = []; for (let i = 0; i <= 5; i++) { const u = i / 5, l = 2.9 * u, y = up * l - 0.32 * l * l * (0.55 + 0.1 * (k % 3)), w = 0.34 * Math.sin(Math.PI * Math.min(1, u * 0.94 + 0.12)); P.push(l, y + 0.02, -w, l, y + 0.14, 0, l, y + 0.02, w); if (i < 5) for (const o of [0, 1]) { const q = i * 3 + o; I.push(q, q + 1, q + 4, q, q + 4, q + 3, q, q + 4, q + 1, q, q + 3, q + 4); } } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0); g.rotateY(t); g.translate(tx, top, 0); parts.push([g, k % 3 ? C.green : C.leaf]); } for (let k = 0; k < 5; k++) { const g = new THREE.IcosahedronGeometry(0.24, 0); g.scale(1, 1.7, 1); g.translate(tx + Math.cos(k * 1.26) * 0.42, top - 0.5, Math.sin(k * 1.26) * 0.42); g.setIndex(Array.from({ length: g.attributes.position.count }, function (_, i) { return i; })); parts.push([g, C.gold]); } }
    const BGU = THREE.BufferGeometryUtils, mg = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries), col = new THREE.Color(); for (const q of parts) { const n = q[0].attributes.position.count, c = new Float32Array(n * 3); col.setHex(q[1]); for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } q[0].setAttribute("color", new THREE.BufferAttribute(c, 3)); }
    const one = mg && mg(parts.map(function (q) { return q[0]; })); if (one) { const im = new THREE.InstancedMesh(one, new THREE.MeshLambertMaterial({ vertexColors: true }), at.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); at.forEach(function (p, i) { const w = Q.at(p.a, p.b); q.setFromAxisAngle(up, p.r); m.compose(new THREE.Vector3(w.x, 0, w.z), q, new THREE.Vector3(p.s, p.s, p.s)); im.setMatrixAt(i, m); }); im.name = "tende-palms"; im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.computeBoundingBox(); Q.root.add(im); }
    for (const p of at) { Q.solid(p.a, p.b, 0.5, 0.5, 6.5); Q.box(C.earth, p.a, p.b, 0.05, 2.2, 0.1, 2.2); }
    // ladders up three of them, mats of fruit in the sun, crates under a thatch
    for (const k of [3, 8, 14]) { const p = at[k]; for (const e of [-1, 1]) { const g = new THREE.BoxGeometry(0.09, 6.6, 0.09); g.rotateZ(-0.24); Q.geo(C.wood, g, p.a - 1.1, p.b + e * 0.26, 3.2); } if (!Q.lite) for (let i = 0; i < 12; i++) Q.box(C.wood, p.a - 1.85 + i * 0.128, p.b, 0.35 + i * 0.52, 0.07, 0.06, 0.5); }
    for (let i = 0; i < 6; i++) { const a = 4.2 + (i % 2) * 3.4, b = -7.5 + (i >> 1) * 3.4 + (i > 3 ? 4.4 : 0); Q.box(C.cloth, a, b, 0.07, 2.7, 0.05, 2.5); Q.box(i % 3 ? C.date : C.gold, a, b, 0.12, 2.3, 0.07, 2.1); }
    Q.shelter(C.thatch, 7, 14.5, 6, 6, 2.8); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let l = 0; l < (i * 2 + j) % 3 + 1; l++) { Q.box(C.wood, 5.6 + i * 1.3, 13.2 + j * 1.25, 0.25 + l * 0.46, 1.1, 0.42, 1.0); Q.box(C.date, 5.6 + i * 1.3, 13.2 + j * 1.25, 0.44 + l * 0.46, 0.94, 0.08, 0.84); } Q.solid(6.9, 14.4, 4.0, 3.8, 1.4);
    Q.end("tende-dates", Q.words("TENDE DATES", 1.6, 8.2, 3.4, "#5a2e14"), [[9.4, -5.6], [15, 4], [23.6, -4], [6, 10.4], [24, 8]]);
  };

  DRESS.mbeya_east = function (Q) {
    Q.earth(0, 38, 21);
    // the kiln: a stepped stack of its own bricks daubed with mud, three fire mouths a side
    for (let l = 0; l < 5; l++) Q.box(l === 4 ? C.mudDk : C.brick, 25, 0, 0.5 + l * 0.86, 8.6 - l * 0.55, 0.88, 11 - l * 0.6); Q.solid(25, 0, 8.6, 11, 4.6); for (const j of [-3.2, 0, 3.2]) for (const e of [-1, 1]) { Q.box(C.soot, 25 + e * 4.28, j, 0.62, 0.14, 1.1, 1.1); Q.box(C.soot, 25 + e * 4.1, j, 1.4, 0.3, 0.5, 0.6); } if (!Q.lite) for (let l = 0; l < 5; l++) for (let k = 0; k < 5; k++) for (const e of [-1, 1]) Q.box(C.clay, 25 + e * (4.33 - l * 0.275), -4.2 + k * 2.1 + (l % 2) * 0.7, 0.5 + l * 0.86, 0.06, 0.6, 0.9);
    { const g = []; for (const j of [-3.2, 0, 3.2]) for (const e of [-1, 1]) { const p = Q.at(25 + e * 4.37, j), b = new THREE.BoxGeometry(Q.E.fx ? 0.04 : 0.7, 0.55, Q.E.fx ? 0.7 : 0.04); b.translate(p.x, 0.4, p.z); g.push(b); } const BGU = THREE.BufferGeometryUtils, mg = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries), hm = new THREE.MeshLambertMaterial({ color: 0xff8a2a, emissive: 0xff6a12, emissiveIntensity: 1.1 }); for (const o of mg ? [mg(g)] : g) { const m = new THREE.Mesh(o, hm); m.name = "ruvu-kiln-fire"; m.matrixAutoUpdate = false; m.updateMatrix(); Q.root.add(m); } }
    const F = CBZ.foundryWorks; if (F && F.plume) { const p = Q.at(25, 0), q = F.plume(p.x, 4.6, p.z, { name: "ruvu-smoke", n: Q.lite ? 20 : 34, life: 12, rise: 16, lean: 18, small: 1.6, big: 5.5, thick: 0.42, col: 0xb8b0a6 }); Q.root.add(q); MOVE.smoke = q; }
    // the bricks drying: rows on edge with air between them, one row in three already stacked
    for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const a = 6.5 + i * 2.7, b = e * 11; if (i % 3 === 2) { for (let l = 0; l < 4; l++) Q.box(C.raw, a, b, 0.2 + l * 0.32, 1.0 - (l % 2) * 0.12, 0.29, 11.6); Q.solid(a, b, 1.1, 11.6, 1.4); } else for (let k = 0; k < (Q.lite ? 12 : 30); k++) Q.box(C.raw, a + (k % 2) * 0.12, b - 5.7 + k * (Q.lite ? 1.0 : 0.39), 0.17, 0.62, 0.24, Q.lite ? 0.6 : 0.22); }
    // the clay, the moulding table under its roof, the finished ones by the lane
    { const g = new THREE.ConeGeometry(3.4, 1.7, 12, 2); Q.geo(C.clay, g, 33.5, -13, 0.85); Q.solid(33.5, -13, 4.6, 4.6, 1.0); Q.box(C.walnut, 33.5, -6.5, 0.04, 5, 0.06, 5); } Q.shelter(C.thatch, 33.5, 11.5, 6, 6, 2.8); Q.box(C.wood, 33.5, 11.5, 0.9, 3.2, 0.12, 1.3); for (const i of [-1, 1]) for (const j of [-1, 1]) Q.box(C.woodDk, 33.5 + i * 1.4, 11.5 + j * 0.5, 0.42, 0.14, 0.84, 0.14); for (let k = 0; k < 5; k++) Q.box(k % 2 ? C.raw : C.woodDk, 32.3 + k * 0.6, 11.5, 1.04, 0.42, 0.16, 0.8); Q.solid(33.5, 11.5, 3.2, 1.3, 1);
    for (let i = 0; i < 3; i++) { Q.box(C.brick, 3.6, -8.5 - i * 2.6, 0.6, 1.9, 1.2, 1.9); if (!Q.lite) Q.box(C.clay, 3.6, -8.5 - i * 2.6, 0.62, 1.92, 0.03, 1.92); Q.solid(3.6, -8.5 - i * 2.6, 1.9, 1.9, 1.2); }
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
