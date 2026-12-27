/* ============================================================
   city/lowport_harbour.js — LOWPORT'S HARBOUR.

   Veridia's second town is "Lowport, the harbour town", and it had nothing
   of a harbour: a grid of shops and houses 200 m inland of a sand beach.
   This lays its working fishing harbour on that shore, east of the town at
   the end of its main street:
     · a stone quay along the coast (the plan's own coastline, walked from
       the town toward the sea), 24 m deep and following the shore, at
       grade, with its face, fender line, cope and bollards:
       city/kingsport_docks.js's harbour kit, the pieces Kingsport's
       terminal is built from;
     · the Harbour Road from the town's east street down to the quay, on the
       traffic graph;
     · a slipway at the north end (-z) with a boat hauled out on its trailer;
     · two timber jetties square to the quay out over the water on their
       piles, walkable, the fishing boats moored alongside (hull, deck,
       wheelhouse, mast and boom, a gantry on the trawler), riding the
       water: they heave with the sea's own surface and roll and pitch a
       couple of degrees;
     · the fish market, an open shed on the quay with its slab counters and
       fish boxes, and the chandlery across the road (a closed store, its
       door and windows to the road);
     · what a working harbour leaves lying about: stacks of crates, nets,
       pots, and the quay lamps.
   Everything on the quay is laid in the coast's own frame (u along the
   shore, north to south, v out to sea), so it stands square to the water
   it serves. On a phone the nets, pots, lamps and every other pile are
   left out.

   THE GROUND. The continent's own coast runs 11 to 26 m inland of the
   plan's here (its ragged-coast noise), under the deck. The quay used to
   be held as land by one axis-aligned box per 50 m, and the continent holds
   land 8 m past every region's edge (city/continent.js, "POIs are never
   carved"); the quay runs slantwise to the axes, so that held sand up to
   15 m out in front of the face at the north end of every box (the strip of
   beach in front of the quay wall at the slipway end) and left the deck
   over open sea at the south end of every box (37% of the deck read as
   water: you dropped through the quay and swam), with a moat behind it.
   Now the deck is a deck over the sea, as a bridge's is (link regions:
   dry to walk and drive on), the land is held only from 14 m in from the
   face inland (the sea's land cut is read off 28 m texels: land nearer the
   face than that shows as sand in front of it), and both follow the face
   in discs set square to each 10 m of it. The jetties are decks the same
   way (their platforms alone did not hold a player up over the sea).
   A streamed boot does not run this builder before the continent: it
   replays the regions src/city/slice_manifest.js recorded for it, and the
   coast is built on those. Change what is registered here and re-run
   tools/city-slice-trace.mjs, or the old ground stays.

   COST: one merged mesh per colour (twelve), about 7k triangles, the four
   moored boats one mesh each (their colours ride a vertex colour), and the
   road's own deck: about what one small town block of shells costs, and
   nothing at all until a slice is near it. The boats' one updater does
   nothing unless the player is within 320 m and the fleet is on screen,
   and then takes one sea sample a frame and moves the hulls on screen.
   The ground is 80 regions, 50 of them deck links (every deck test in
   city/waterfield.js walks the links: about 50 cheap tests more a call,
   on top of the ~100 the bridges already cost). Landmass order 36 (after the
   nations' towns, whose street records it reads).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.addLandmass) return;
  const THREE = window.THREE;

  // (tones that come out right under this sun: colour management is off)
  const C = {
    timber: 0x2a1e13, pile: 0x1c140d, white: 0x6e6e68, roof: 0x24282b, green: 0x163a2a,
    hullRed: 0x4a0e08, hullBlue: 0x0c1e3a, hullGreen: 0x0a2412, net: 0x14301c, box: 0x0e2a46, iron: 0x141516, wall: 0x3a3026,
  };
  const WATER = -0.48;
  const D = 24;                                   // the quay's depth, face to back edge
  const BGU = THREE.BufferGeometryUtils;
  const cmat = CBZ.cmat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };

  // ---- THE MOORED BOATS RIDE THE WATER: one updater for the whole fleet.
  // It does nothing until the player is within RIDE_R of the jetties and the
  // fleet is on screen (and attached and shown: the streamer parks it with
  // the rest of the harbour); then it takes ONE sample of the sea a frame,
  // the boats in turn, and sets each hull's matrix: its height eased toward
  // the sea's live surface, a slow roll about its length and pitch about its
  // beam of a couple of degrees. Plain records, nothing allocated a frame.
  // The hulls' colliders stay where they were built: the motion is a few
  // centimetres at deck height, inside the slack of a box that already
  // bounds a turned hull, and nobody stands on a boat (no platform).
  const FLEET = { boats: [], group: null, sphere: new THREE.Sphere(), t: 0, k: 0 };
  const RIDE_R = 320;
  const _pv = new THREE.Matrix4(), _fr = new THREE.Frustum(), _bs = new THREE.Sphere();
  if (CBZ.onUpdate) CBZ.onUpdate(48, function (dt) {
    const F = FLEET, n = F.boats.length;
    if (!n) return;
    dt = dt || 0; F.t += dt;
    const G = F.group, P = CBZ.player, cam = CBZ.camera;
    if (!G || !P || !P.pos || !cam) return;
    for (let o = G; o !== CBZ.scene; o = o.parent) if (!o || !o.visible) return;
    const c = F.sphere.center, dx = P.pos.x - c.x, dz = P.pos.z - c.z;
    if (dx * dx + dz * dz > RIDE_R * RIDE_R) return;
    _pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (!_fr.setFromProjectionMatrix(_pv).intersectsSphere(F.sphere)) return;
    const wf = CBZ.waterField, s = F.boats[F.k = (F.k + 1) % n];
    if (wf && wf.surfaceY) { const y = wf.surfaceY(s.x, s.z); if (y === y) s.sea = y; }
    const t = F.t, ease = Math.min(1, dt * 3);
    for (let i = 0; i < n; i++) {
      const b = F.boats[i], g = b.g;
      b.y += (b.sea - b.y) * ease;
      _bs.center.set(b.x, WATER + 2, b.z); _bs.radius = b.r;
      if (!_fr.intersectsSphere(_bs)) continue;                     // this one is off screen
      g.position.y = b.y + Math.sin(t * 1.1 + b.ph) * 0.03;
      g.rotation.set(Math.sin(t * 0.83 + b.ph) * b.roll, b.h, Math.sin(t * 0.57 + b.ph * 1.7) * b.pitch);
      g.updateMatrix();
    }
  });

  function settlement(id) {
    for (const cd of CBZ.COUNTRIES || []) for (const s of cd.settlements || []) if (s.id === id) return s;
    return null;
  }

  CBZ.addLandmass(function (city) {
    const K = CBZ.harbourKit, P = CBZ.worldPlan;
    if (!city || !city.root || !K || !P || !P.landAt) return;
    const S = settlement("lowport");
    if (!S) return;
    // the town's east street and its main street, as drawn
    let eastX = S.cx + S.hx, eastC = eastX - 6, RZ = S.cz;
    {
      let bv = null, bh = null;
      for (const r of city.roads || []) {
        if (!r || r.district !== "lowport" || !isFinite(r.x) || r.owner) continue;
        if (r.vertical) { if (!bv || r.x > bv.x) bv = r; }
        else if (r.main) bh = r;
        else if (!bh || (!bh.main && Math.abs(r.z - S.cz) < Math.abs(bh.z - S.cz))) bh = r;
      }
      if (bv) { eastC = bv.x; eastX = bv.x + (bv.w || 12) / 2; }
      if (bh) RZ = bh.z;
      // a planned town has no east street at its edge: its main street runs
      // out there, and the harbour road carries on from its end
      if (bh && bh.main) { const endE = bh.x + bh.len / 2; if (!bv || bv.x < endE - 8) { eastX = endE; eastC = endE; } }
    }
    // the quay line: the coast walked east from the town, every 10 m
    const Z0 = RZ - 80, Z1 = RZ + 70;
    const line = [];
    for (let z = Z0; z <= Z1 + 0.1; z += 10) { const p = K.shore(eastX + 20, z, 1, 0, 700); if (p) line.push(p); }
    if (line.length < 8) return;
    const xAt = function (z) {
      const k = Math.max(0, Math.min(line.length - 2, Math.floor((z - line[0].z) / 10)));
      const a = line[k], b = line[k + 1];
      return a.x + (b.x - a.x) * Math.max(0, Math.min(1, (z - a.z) / (b.z - a.z || 1)));
    };
    // THE COAST'S FRAME: t along the shore (north to south: -z is north), n out to sea
    let tx = line[line.length - 1].x - line[0].x, tz = line[line.length - 1].z - line[0].z;
    { const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; }
    const nx = tz, nz = -tx;                              // (+x, the sea side)
    const ROT = Math.atan2(-nz, nx);                      // a box's local x along n, local z along t
    const O = { x: xAt(RZ), z: RZ };                      // the quay face where the road comes down
    const at = function (u, v) { return { x: O.x + tx * u + nx * v, z: O.z + tz * u + nz * v }; };
    // a box in the coast's frame: (u, v) its middle, sv its size out to sea, su along the shore
    const root = city.root, H = K.begin(root), LITE = H.lite, Y = K.QUAY_Y;
    const fbox = function (col, u, y, v, sv, h, su) { const p = at(u, v); H.box(col, p.x, y, p.z, sv, h, su, ROT); };
    const fsolid = function (u, v, sv, su, y1, y0) {
      const ex = Math.abs(nx) * sv / 2 + Math.abs(tx) * su / 2, ez = Math.abs(nz) * sv / 2 + Math.abs(tz) * su / 2, p = at(u, v);
      H.solid(p.x - ex, p.z - ez, p.x + ex, p.z + ez, y1, y0);
    };

    const segs = K.quay(H, line, function (p) { return { x: p.x - nx * D, z: p.z - nz * D }; }, { x: nx, z: nz }, { bollard: 10, minDepth: 8 });
    if (!segs.length) return;
    let lineMax = -Infinity; for (const p of line) lineMax = Math.max(lineMax, p.x);
    if (CBZ.terrainFlattenUnder) CBZ.terrainFlattenUnder({ minX: eastX, maxX: lineMax + 30, minZ: Z0 - 20, maxZ: Z1 + 20, pad: 6, name: "lowport harbour" });
    // where the road meets the quay's back edge (its line, at z = RZ)
    const back = at(0, -D), bx = back.x + (tx / (tz || 1)) * (RZ - back.z);
    const uR = (RZ - back.z) / (tz || 1);                 // ...and where that is along the shore

    // ---- the slipway at the north end: a concrete ramp from the deck down
    //      into the water between two low kerbs, a boat on its trailer at the top
    {
      const u = (Z0 + 12 - RZ) / (tz || 1), RL = 20, RW = 8, yE = -2.2;
      const q = function (uu, vv, y) { const p = at(uu, vv); return [p.x, y, p.z]; };
      H.sheet(K.COL.deck, [[q(u - RW / 2, 0, Y), q(u - RW / 2, RL, yE), q(u + RW / 2, RL, yE), q(u + RW / 2, 0, Y)]], 0, 1, 0);
      for (const sg of [-1, 1]) H.sheet(K.COL.face, [[q(u + sg * RW / 2, 0, Y), q(u + sg * RW / 2, RL, yE), q(u + sg * RW / 2, RL, -4.2), q(u + sg * RW / 2, 0, -4.2)]], tx * sg, 0, tz * sg);
      for (const sg of [-1, 1]) {                                        // the kerbs, falling with the ramp
        const g = new THREE.BoxGeometry(RL, 0.3, 0.4); g.rotateZ(Math.atan2(yE - Y, RL)); g.translate(RL / 2, (Y + yE) / 2 + 0.15, 0); g.rotateY(ROT);
        const p = at(u + sg * (RW / 2 - 0.2), 0); g.translate(p.x, 0, p.z); H.put(K.COL.cope, g);
      }
      const bp = at(u, -9);
      boat(bp.x, Y + 1.8, bp.z, ROT, 8, 2.8, C.hullBlue, false);          // hauled out, on its trailer
      fbox(C.iron, u, Y + 0.35, -9, 7, 0.25, 2.2);                       // the trailer's frame
      for (const sv of [-1.5, 1.5]) for (const su of [-1.2, 1.2]) fbox(C.iron, u + su, Y + 0.32, -9 + sv, 0.7, 0.64, 0.25);
      fsolid(u, -9, 9, 3.2, Y + 3);
    }

    // ---- two timber jetties square to the quay on their piles, the boats
    //      alongside: those in a group of their own, one mesh a hull under a
    //      pivot the fleet's updater (top of this file) moves
    const JL = 28, JW = 3.2;
    const plats = (CBZ.platforms = CBZ.platforms || []);
    const fleet = [[C.hullRed, true], [C.hullGreen, false], [C.hullBlue, false], [C.hullRed, false]];
    const fleetG = new THREE.Group();
    fleetG.name = "lowport-moored-boats";
    root.add(fleetG);
    FLEET.boats.length = 0; FLEET.group = fleetG;
    const jettyDecks = [];
    let bi = 0;
    for (const ju of [-36, 30]) {
      fbox(C.timber, ju, Y - 0.06, JL / 2 - 0.5, JL, 0.24, JW);                       // the deck
      for (const sg of [-1, 1]) fbox(C.pile, ju + sg * (JW / 2 - 0.1), Y - 0.28, JL / 2 - 0.5, JL, 0.22, 0.22);   // the stringers
      for (let v = 2; v <= JL; v += LITE ? 8 : 4) for (const sg of [-1, 1]) {
        fbox(C.pile, ju + sg * (JW / 2 + 0.12), -1.5, v, 0.32, 3.5, 0.32);
        fsolid(ju + sg * (JW / 2 + 0.12), v, 0.32, 0.32, Y - 0.4, -3.25);   // a pile is solid to a swimmer or a hull
      }
      // walkable: an axis-aligned platform every 3 m along it (a turned deck)
      for (let v = 0; v < JL; v += 3) { const p = at(ju, v + 1.5), q = { minX: p.x - 1.5, maxX: p.x + 1.5, minZ: p.z - 1.5, maxZ: p.z + 1.5, top: Y + 0.06 }; plats.push(q); jettyDecks.push(q); }
      // a boat each side, bow to seaward
      for (const sg of [-1, 1]) {
        const f = fleet[bi++ % fleet.length];
        const L = f[1] ? 14 : 10, B = f[1] ? 4.4 : 3.4;
        const bu = ju + sg * (JW / 2 + 0.6 + B / 2), bv = 6 + L / 2, bp = at(bu, bv);
        mooredBoat(bp.x, bp.z, ROT, L, B, f[0], f[1]);
        fsolid(bu, bv, L, B, WATER + 2.8, WATER - 1);
      }
    }
    if (FLEET.boats.length) {
      const S = FLEET.sphere; let r = 0;
      S.center.set(0, WATER + 2, 0);
      for (const b of FLEET.boats) { S.center.x += b.x / FLEET.boats.length; S.center.z += b.z / FLEET.boats.length; }
      for (const b of FLEET.boats) r = Math.max(r, Math.hypot(b.x - S.center.x, b.z - S.center.z));
      S.radius = r + 10;                                  // half the trawler, and its mast
    }

    // ---- the harbour road, the town's main street run on to the quay
    const ROAD_W = 9;
    if (CBZ.buildHighway) {
      CBZ.buildHighway(root, { path: [{ x: eastX, z: RZ }, { x: bx, z: RZ }], width: ROAD_W, lanesPerDir: 1, median: false,
        laneW: 3.6, theme: "asphalt", registerRoads: false, owner: "lowportharbour", guardrail: false });
    }
    if (city.roads) city.roads.push({ x: (eastC + bx) / 2, z: RZ, vertical: false, len: bx - eastC, district: "lowport",
      w: ROAD_W, lanesPerDir: 1, laneW: 3.6, owner: "lowportharbour", name: "Harbour Road" });
    CBZ.registerCityRegion(city, { name: "Harbour Road", subtitle: "Lowport", kind: "rect", road: true,
      minX: eastX, maxX: bx + 1, minZ: RZ - ROAD_W / 2 - 1, maxZ: RZ + ROAD_W / 2 + 1, pad: 1 });

    /* LETTERED BOARDS. The chandlery's fascia was a blank white plank and
       nothing in town said where its Main Street went. The face looks along
       (fx, fz); the label carries its own solid back. */
    const board = function (text, x, y, z, fx, fz, w, h) {
      const s = CBZ.makeLabelSprite && CBZ.makeLabelSprite(text, { color: "#f2f0e4", board: "#1d3a4a" });
      if (!s) return;
      s.position.set(x, y, z); s.rotation.y = Math.atan2(fx, fz); s.scale.set(w, h, 1); root.add(s);
    };
    {   // where Main Street becomes Harbour Road: read by who is leaving town
      const px = eastX + 5, pz = RZ + ROAD_W / 2 + 1.7;
      for (const sg of [-1, 1]) H.box(C.timber, px, 1.55, pz + sg * 1.02, 0.14, 3.1, 0.14, 0);
      H.solid(px - 0.12, pz - 1.1, px + 0.12, pz + 1.1, 3.1, 0);
      board("HARBOUR ROAD", px - 0.14, 2.76, pz, -1, 0, 2.2, 0.5);
      board("QUAY & FISH MARKET", px - 0.14, 2.18, pz, -1, 0, 2.2, 0.5);
    }

    // ---- the fish market: an open shed on the quay south of the road, its
    //      slab counters and boxes under the roof, a closed back wall
    {
      const mu = uR + 19, mv = -12, MW = 22, MD = 10, MH = 4.2;      // MW along the shore, MD across
      for (const su of [-MW / 2 + 0.3, -MW / 6, MW / 6, MW / 2 - 0.3]) for (const sv of [-MD / 2 + 0.3, MD / 2 - 0.3]) {
        fbox(C.green, mu + su, Y + MH / 2, mv + sv, 0.3, MH, 0.3);
        fsolid(mu + su, mv + sv, 0.4, 0.4, Y + MH);
      }
      fbox(C.white, mu, Y + MH / 2, mv - MD / 2 + 0.1, 0.2, MH, MW);                    // the back wall, on the landward side
      fsolid(mu, mv - MD / 2 + 0.1, 0.3, MW, Y + MH);
      for (const sg of [-1, 1]) {                                                       // the roof: two pitches over the ridge
        const g = new THREE.BoxGeometry(MD / 2 + 0.9, 0.14, MW + 1.2);
        g.rotateZ(-sg * 0.32); g.translate(sg * (MD / 4 + 0.2), Y + MH + 0.8, 0); g.rotateY(ROT);
        const p = at(mu, mv); g.translate(p.x, 0, p.z); H.put(C.roof, g);
      }
      fbox(C.green, mu, Y + MH + 0.22, mv, 0.3, 0.35, MW + 0.2);                         // the ridge beam
      { const p = at(mu - MW / 2 - 0.35, mv); board("FISH MARKET", p.x, Y + MH + 0.28, p.z, -tx, -tz, 5.2, 0.9); }      // over the end the road comes to
      for (const sv of [-1.6, 1.6]) {
        fbox(C.white, mu, Y + 0.45, mv + sv, 1.2, 0.9, MW - 4);                          // the slab counters
        if (!LITE) for (let k = 0; k < 6; k++) fbox(C.box, mu - MW / 2 + 3.5 + k * 3, Y + 1.02, mv + sv, 0.7, 0.24, 1.0);
      }
      fsolid(mu, mv, 4.4, MW - 4, Y + 0.95);
    }
    // ---- the chandlery, north of the road: timber-trimmed coastal chandlery
    //      with pitched roof, corner pilasters, framed windows, and quay awning
    {
      const cu = uR - 15, cv = -14, CW = 12, CD = 8, CH = 4.4;
      // Keep the exact heading of the quay. A world-aligned envelope
      // across the door blocked the whole shop on oblique coastlines.
      const piece = (u, v, sv, su, lo, hi, color = C.wall) => {
        fbox(color, cu + u, Y + (lo + hi) / 2, cv + v, sv, hi - lo, su);
        const p = at(cu + u, cv + v);
        if (CBZ.orientedCollider) CBZ.colliders.push(CBZ.orientedCollider(p.x, p.z, sv / 2, su / 2, ROT, Y + lo, Y + hi));
        else fsolid(cu + u, cv + v, sv, su, Y + hi, Y + lo);
      };
      const pane = (u, v, w, turn) => {
        const p = at(cu + u, cv + v);
        if (CBZ.addBreakableGlass) CBZ.addBreakableGlass(root, {
          world: true, x: p.x, z: p.z, y: Y + 1.8, w, h: 2, d: 0.06, yaw: ROT + turn,
        });
      };
      piece(-5.9, 0, CD, 0.2, 0, CH);
      piece(0, 3.9, 0.2, CW, 0, CH);
      piece(5.9, 0, CD, 0.2, 2.8, CH);
      piece(5.9, 0, 1.6, 0.2, 2.32, 2.8);
      for (const sign of [-1, 1]) {
        piece(5.9, sign * 2.4, 3.2, 0.2, 0, 0.8);
        piece(5.9, sign * 1.1, 0.6, 0.2, 0.8, 2.8);
        piece(5.9, sign * 3.6, 0.8, 0.2, 0.8, 2.8);
        pane(5.9, sign * 2.3, 1.8, 0);
        fbox(C.white, cu + 6, Y + 0.78, cv + sign * 2.3, 1.96, 0.08, 0.34);
        fbox(C.white, cu + 6, Y + 1.18, cv + sign * 0.8, 0.1, 2.36, 0.16);
      }
      piece(0, -3.9, 0.2, CW, 0, 0.8);
      piece(0, -3.9, 0.2, CW, 2.8, CH);
      piece(-5.2, -3.9, 0.2, 1.6, 0.8, 2.8);
      piece(-2.6, -3.9, 0.2, 0.4, 0.8, 2.8);
      piece(2.6, -3.9, 0.2, 6.8, 0.8, 2.8);
      for (const su of [-3.6, -1.6]) {
        pane(su, -3.9, 1.6, Math.PI / 2);
        fbox(C.white, cu + su, Y + 0.78, cv - 4, 0.34, 0.08, 1.72);
      }
      // Open shop floor with a timber counter, shelves and packed stock.
      piece(-1.35, 1.85, 0.8, 4.5, 0, 0.89, C.timber);
      piece(-5.25, 0, 5.6, 0.7, 0, 1.9, C.timber);
      for (const h of [0.55, 1.18, 1.81]) for (let i = -2; i <= 2; i++)
        fbox(i % 2 ? C.box : C.net, cu - 4.8, Y + h, cv + i * 1.04, 0.9, 0.42, 0.3);
      // corner pilasters
      for (const su of [-CW / 2, CW / 2]) for (const sv of [-CD / 2, CD / 2]) {
        fbox(C.white, cu + su, Y + CH / 2, cv + sv, 0.32, CH, 0.32);
      }
      // pitched roof (two sloped eaves + ridge fascia)
      piece(0, 0, CD + 0.9, CW + 0.9, CH, CH + 0.28, C.roof);
      fbox(C.roof, cu, Y + CH + 0.62, cv, CD * 0.62, 0.72, CW + 0.4);
      fbox(C.iron, cu, Y + CH + 1.04, cv, 0.36, 0.18, CW + 0.6);
      fbox(C.white, cu + 6.08, Y + 3.05, cv, CD - 0.8, 0.52, 0.14);
      fbox(C.iron, cu + 6.14, Y + 3.34, cv, CD - 0.6, 0.08, 0.22);
      { const p = at(cu + CW / 2 + 0.26, cv); board("SKERRY & SONS, CHANDLERS", p.x, Y + 3.03, p.z, tx, tz, 5.6, 0.48); }
    }
    // ---- what lies about on the quay: crate stacks, nets, pots, lamps
    {
      for (const s of [[8, -4], [-30, -6], [44, -18], [-52, -10]]) {
        const n = 3 + (Math.abs(Math.round(s[0] * 7 + s[1] * 3)) % 3);
        for (let k = 0; k < n; k++) fbox(C.timber, s[0] + (k % 2) * 1.3, Y + 0.4 + Math.floor(k / 2) * 0.8, s[1], 1.2, 0.8, 1.2);
        fsolid(s[0] + 0.6, s[1], 1.4, 2.6, Y + 1.6);
      }
      if (!LITE) {
        for (const nu of [4, -24, 50]) {                                                  // the nets, heaped by the edge
          fbox(C.net, nu, Y + 0.25, -4, 2.2, 0.5, 3.2);
          fbox(C.net, nu + 0.2, Y + 0.6, -3.6, 1.4, 0.35, 1.8);
        }
        for (let k = 0; k < 8; k++) fbox(C.iron, uR - 34 + (k % 4) * 0.9, Y + 0.3 + Math.floor(k / 4) * 0.6, -14, 0.6, 0.6, 0.8);   // the pots
        for (const lu of [-60, -20, 20, 58]) {                                            // the quay lamps
          fbox(C.iron, lu, Y + 3, -3, 0.18, 6, 0.18);
          fbox(C.iron, lu, Y + 6, -2.4, 1.4, 0.12, 0.12);
          fbox(C.white, lu, Y + 5.85, -1.8, 0.3, 0.18, 0.5);
          fsolid(lu, -3, 0.3, 0.3, Y + 6);
        }
      }
    }

    // Multi-station lofted coastal fishing boat / trawler: flared hull with
    // sheerline, rubbing strake, gunwale rails, glazed wheelhouse with visor
    // brow, mast + radar crossarm, and stern gantry/net drum.
    function boatParts(L, B, hull, trawler) {
      const parts = [];
      // ExtrudeGeometry is non-indexed while Box/Cyl/Torus are indexed; normalize
      // every part to non-indexed so mergeGeometries succeeds with zero errors.
      const add = function (col, g) { parts.push([col, g.index ? g.toNonIndexed() : g]); };
      const glassC = 0x1d3442, strakeC = 0x24282d, buoyC = 0xd94826;
      // 1. Extruded flared hull planform (smooth pointed bow + slightly tapered transom)
      const hSh = new THREE.Shape();
      const hl = L / 2, hb = B / 2;
      hSh.moveTo(-hl, -hb * 0.84);
      hSh.lineTo(-hl * 0.15, -hb);
      hSh.quadraticCurveTo(hl * 0.55, -hb * 0.92, hl, 0);
      hSh.quadraticCurveTo(hl * 0.55, hb * 0.92, -hl * 0.15, hb);
      hSh.lineTo(-hl, hb * 0.84);
      hSh.closePath();
      // lower hull (below waterline to gunwale)
      {
        const g = new THREE.ExtrudeGeometry(hSh, { depth: 1.55, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2, curveSegments: 8 });
        g.rotateX(-Math.PI / 2);
        g.translate(0, -0.78, 0);
        add(hull, g);
      }
      // dark rubbing strake & white boot-top band
      {
        const g = new THREE.ExtrudeGeometry(hSh, { depth: 0.14, bevelEnabled: false, curveSegments: 8 });
        g.rotateX(-Math.PI / 2);
        g.scale(1.02, 1, 1.03);
        g.translate(0, 0.72, 0);
        add(strakeC, g);
      }
      // timber deck recessed inside gunwale
      {
        const g = new THREE.ExtrudeGeometry(hSh, { depth: 0.08, bevelEnabled: false, curveSegments: 8 });
        g.rotateX(-Math.PI / 2);
        g.scale(0.92, 1, 0.88);
        g.translate(0, 0.78, 0);
        add(C.timber, g);
      }
      // raised bow bulwark / foredeck cap
      {
        const g = new THREE.BoxGeometry(L * 0.20, 0.34, B * 0.62);
        g.translate(hl * 0.52, 0.95, 0);
        add(C.white, g);
      }
      // gunwale coaming rails along port/starboard
      for (const sg of [-1, 1]) {
        const g = new THREE.BoxGeometry(L * 0.64, 0.30, 0.12);
        g.translate(-L * 0.14, 0.96, sg * (hb - 0.14));
        add(C.white, g);
      }
      // 2. Glazed wheelhouse aft of midships with brow visor, framed windows & life-rings
      const wx = -L * 0.04, wL = L * 0.25, wH = 1.95, wB = B * 0.62;
      { const g = new THREE.BoxGeometry(wL, wH, wB); g.translate(wx, 0.82 + wH / 2, 0); add(C.white, g); }
      // dark wrap-around bridge glazing (front windshield + port/starboard side panes)
      { const g = new THREE.BoxGeometry(0.10, 0.68, wB * 0.84); g.translate(wx + wL / 2 + 0.02, 0.82 + wH * 0.66, 0); add(glassC, g); }
      for (const sg of [-1, 1]) {
        const g = new THREE.BoxGeometry(wL * 0.72, 0.64, 0.10);
        g.translate(wx + wL * 0.06, 0.82 + wH * 0.66, sg * (wB / 2 + 0.02));
        add(glassC, g);
        // orange life-ring mounted on lower wheelhouse flank
        const lr = new THREE.TorusGeometry(0.24, 0.06, 6, 12);
        lr.translate(wx - wL * 0.12, 0.82 + 0.72, sg * (wB / 2 + 0.06));
        add(buoyC, lr);
      }
      // overhanging wheelhouse roof + forward visor brow + exhaust stack
      { const g = new THREE.BoxGeometry(wL + 0.55, 0.14, wB + 0.34); g.translate(wx + 0.14, 0.82 + wH + 0.07, 0); add(C.roof, g); }
      { const g = new THREE.CylinderGeometry(0.14, 0.16, 1.35, 8); g.translate(wx - wL * 0.38, 0.82 + wH + 0.65, wB * 0.24); add(C.iron, g); }
      // 3. Mast, radar crossarm & boom
      { const g = new THREE.CylinderGeometry(0.07, 0.11, 5.2, 8); g.translate(wx + wL * 0.45, 0.82 + 2.6, 0); add(C.iron, g); }
      { const g = new THREE.BoxGeometry(0.08, 0.08, B * 0.55); g.translate(wx + wL * 0.45, 0.82 + 4.2, 0); add(C.white, g); }
      { const g = new THREE.CylinderGeometry(0.05, 0.07, L * 0.36, 6); g.rotateZ(Math.PI / 2 - 0.38); g.translate(wx - L * 0.06, 0.82 + 3.5, 0); add(C.iron, g); }
      if (trawler) {
        for (const sg of [-1, 1]) {
          const g = new THREE.CylinderGeometry(0.09, 0.11, 3.6, 6);
          g.translate(-hl + 0.75, 0.82 + 1.8, sg * (hb - 0.36));
          add(C.iron, g);
        }
        { const g = new THREE.BoxGeometry(0.24, 0.22, B - 0.6); g.translate(-hl + 0.75, 0.82 + 3.6, 0); add(C.iron, g); }
        // rolled net drum across stern deck
        if (!LITE) {
          const g = new THREE.CylinderGeometry(0.42, 0.42, B * 0.58, 10);
          g.rotateX(Math.PI / 2);
          g.translate(-hl + 2.1, 0.82 + 0.46, 0);
          add(C.net, g);
        }
      }
      return parts;
    }
    // one set down for good (the one hauled out): merged into one vertex-coloured
    // mesh directly on root so non-indexed ExtrudeGeometry never collides with H.put's indexed boxes
    function boat(x, y, z, heading, L, B, hull, trawler) {
      const list = [], col = new THREE.Color();
      for (const pr of boatParts(L, B, hull, trawler)) {
        const g = pr[1], n = g.attributes.position.count, c = new Float32Array(n * 3);
        col.setHex(pr[0]);
        for (let i = 0; i < n * 3; i += 3) { c[i] = col.r; c[i + 1] = col.g; c[i + 2] = col.b; }
        g.setAttribute("color", new THREE.BufferAttribute(c, 3));
        list.push(g);
      }
      const merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
      const one = merge ? merge(list) : null;
      let mat = cmat(0xffffff, { vc: true });
      if (!mat.vertexColors) mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      const grp = new THREE.Group();
      for (const g of one ? [one] : list) {
        const m = new THREE.Mesh(g, mat);
        m.castShadow = true; m.receiveShadow = true;
        grp.add(m);
      }
      if (one) for (const g of list) g.dispose();
      grp.position.set(x, y, z);
      grp.rotation.y = heading;
      root.add(grp);
    }
    // one afloat: its parts merged into one mesh, each part's colour a vertex
    // colour, under a pivot at its waterline the fleet's updater moves
    function mooredBoat(x, z, heading, L, B, hull, trawler) {
      const list = [], col = new THREE.Color();
      for (const pr of boatParts(L, B, hull, trawler)) {
        const g = pr[1], n = g.attributes.position.count, c = new Float32Array(n * 3);
        col.setHex(pr[0]);
        for (let i = 0; i < n * 3; i += 3) { c[i] = col.r; c[i + 1] = col.g; c[i + 2] = col.b; }
        g.setAttribute("color", new THREE.BufferAttribute(c, 3));
        list.push(g);
      }
      const merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
      const one = merge ? merge(list) : null;
      let mat = cmat(0xffffff, { vc: true });
      if (!mat.vertexColors) mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      const pivot = new THREE.Group();
      for (const g of one ? [one] : list) {
        const m = new THREE.Mesh(g, mat);
        m.castShadow = true; m.receiveShadow = true;
        m.userData.afloat = true;                     // (core/batch.js never welds a mesh carrying userData: this one moves)
        pivot.add(m);
      }
      if (one) for (const g of list) g.dispose();
      pivot.position.set(x, WATER, z);
      pivot.rotation.set(0, heading, 0, "YZX");       // roll (x) first, then pitch (z), then the heading
      pivot.matrixAutoUpdate = false; pivot.updateMatrix();
      fleetG.add(pivot);
      FLEET.boats.push({ g: pivot, x: x, z: z, h: heading, y: WATER, sea: WATER, r: L / 2 + 5,
        ph: ((x * 0.37 + z * 0.61) % 6.283 + 6.283) % 6.283, roll: 0.15 / B, pitch: 0.12 / L });
    }

    H.flush("lowport-harbour");
    // where one sees it best from, for whoever takes its picture
    { const e = at(-18, -10), q = at(-42, 9); (CBZ.harbourViews = CBZ.harbourViews || {}).lowport = [e.x, Y + 2.0, e.z, q.x, 1.6, q.z]; }

    // THE QUAY'S GROUND (see THE GROUND at the top), in discs set square to
    // each 10 m stretch of face (it bends up to 20 degrees off the coast's
    // mean line), two to a stretch, a quarter and three quarters along it:
    //   · the DECK is a link region, as a bridge's is (city/waterfield.js
    //     overDeck): dry to walk and drive on, the sea under it. Its discs
    //     stand 12 m in, 5 to 7 m apart, and reach 0.6 m past the face
    //     with the 0.6 m every deck test adds (0.1 m between two);
    //   · the LAND is held from 14 m in from the face inland (the continent
    //     holds 8 m past a region), which also fills the water the coast
    //     left behind the south end. It stops 14 m short of the face
    //     because the sea's land cut is read off 28 m texels: land any
    //     nearer showed as sand in front of the wall.
    const HOLD = 8, LAND_IN = 14, LAND_R = 20;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const sx = (b.z - a.z) / l, sz = -(b.x - a.x) / l;               // square to this stretch, out to sea
      for (const f of [0.25, 0.75]) {
        const px = a.x + (b.x - a.x) * f, pz = a.z + (b.z - a.z) * f;
        CBZ.registerCityRegion(city, { name: "Lowport Quay Link", subtitle: "Fishing Harbour", kind: "circle", biome: "lowport", mapLabel: false,
          cx: px - sx * 12, cz: pz - sz * 12, r: 12, pad: 0 });
        CBZ.registerCityRegion(city, { name: "Lowport Harbour", subtitle: "Fishing Harbour", kind: "circle", biome: "lowport",
          cx: px - sx * (LAND_IN + LAND_R), cz: pz - sz * (LAND_IN + LAND_R), r: LAND_R - HOLD, pad: 0 });
      }
    }
    // the jetties are decks over the sea too: a link square on each of
    // their platform squares (the platforms alone hold nobody up over water:
    // the swim takes a player standing there for one in the sea)
    for (const p of jettyDecks) CBZ.registerCityRegion(city, { name: "Lowport Jetty Link", subtitle: "Fishing Harbour", kind: "rect", mapLabel: false,
      minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ, pad: 0.2 });
    if (CBZ.registerWorkAnchor) {      // who lands the catch: from the boats to the market and back
      const o = at(uR + 6, -8);
      CBZ.registerWorkAnchor({ biome: "lowport", kind: "dock", role: "docker", hires: true, x: o.x, z: o.z, cap: 4, home: at(uR + 2, -18),
        spots: [at(30, -3), at(uR + 6, -19), at(-36, -3), at(uR - 6, -10), at(4, -8)] });
    }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }, 36);
})();
