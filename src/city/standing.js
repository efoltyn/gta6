/* ============================================================
   city/standing.js — WHAT STANDS IN THE WAY, AND WHAT BECOMES OF IT.

   A road sign, a lamp, an oak, a hydrant, a guard rail, a hedge, somebody's
   yard wall, the front of a house: a box in CBZ.colliders each, and until now a
   car stopped dead at nearly all of them, whatever it weighed. The boxes carry
   what they are made of now, and one law (city/crashphys.js give / wallTakes)
   says whether the thing holds and what is left of the car's pace.

     CBZ.standing.mark(col, kind, how) -> col
         kind  a name in crashphys.js STANDS ("lamp"), or a record of its own:
               CP.trunk(r, h) for a tree, { mat, t, h } for something that runs on
         how   { fall(dx, dz, v)   who knows better how it comes down (city/props.js)
                 arm     how far out things hang on it (a lamp's arm, a sign's board), m
                 flat    [nx, nz]: broad, it goes over square to its face
                 mates   [cols]: the other legs of it
                 at      [x, z]: where the thing itself is planted, if not in its box
                 ways    [[x, z]]: where the wires on it go to
                 y       the ground at its foot
                 done()  it is out of the picture
                 tall    m }
     CBZ.trunksNear  [fn(x, z, r, out)]: boxes of trees nobody walks into (frontier/trees.js), for what drives
     CBZ.standing.meet(col, hit) -> { keep, a, Ea, wait } or null: it stands
         hit = { x, y, z, nx, nz (into it), kg, v (into it), E kJ, F (its face, none: a hull),
                 w, h, slip, own (your own car), push (kJ a tonne of a tank's engine), house: false (no house) }.   keep: share of its pace; a, Ea: how deep and
         by how many kJ the car folded; wait: a house is being cut, ask again next frame
     CBZ.standing.knock(col, dx, dz, v)    down with it
     CBZ.standing.fell(x, z, dx, dz, v, hole)    somebody else saw it go (net/netseen.js)
     CBZ.standing.tell = fn(x, z, dx, dz, v, own, hole)   ..and says so (own: it was your own car; hole: through a house, [y, w, h, kg])
     CBZ.standing.drop(body, o)            a thing on its foot falls over

   WHAT IS DRAWN. Nearly everything out there is one instance in a pool or some
   triangles in a street's one mesh. What stood in the box is looked for in the
   scene once, when it goes: the instances planted there and the pieces of a mesh
   that stand there and hang on it, by what touches what. They are copied into one
   body, taken out of the picture, and that body falls. A thing that runs on (a
   rail, a hedge) loses the part that was hit: its triangles are cut at both ends.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || !CBZ.crashPhys) return;
  const CP = CBZ.crashPhys, THREE = window.THREE, PHONE = CBZ.deviceClass === "phone", ST = CBZ.standing = {};
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

  ST.mark = function (c, kind, how) {
    if (!c) return c;
    const G = typeof kind === "string" ? CP.STANDS[kind] : kind; if (!G) return c;
    c.give = G; if (how) c.how = how; return c;
  };
  const trunks = new Map();
  // (a wood has a few dozen sizes of tree in it, not ten thousand)
  ST.trunk = function (r, h) { const a = Math.round(r * 50) / 50 || 0.02, b = Math.round(h || 8), k = a * 1000 + b; let G = trunks.get(k); if (!G) trunks.set(k, G = CP.trunk(a, b)); return G; };

  /* ---- DOES IT HOLD ------------------------------------------------------------- */
  const R = { keep: 0, a: 0, Ea: 0, spent: 0, wait: false, part: 0, breaks: false }, _wall = { mat: "", t: 0, h: 0, w: 0, left: 1, open: 0, kJ: 0, kN: 0, kg: 0 }, _front = { w: 0, h: 0, F: null, E: 0 };
  // G: { mat, t } and, for what is in no table (an iron railing), its own kJ, kN, kg a square metre
  function wallLaw(G, w, h, left, H) {
    _wall.mat = G.mat; _wall.t = G.t || 0; _wall.kJ = G.kJ || 0; _wall.kN = G.kN || 0; _wall.kg = G.kg || 0; _wall.w = w; _wall.h = h; _wall.left = left; _wall.open = 0;
    _front.w = H.w || 2; _front.h = Math.min(2.2, (H.h || 1.5) * 0.8); _front.F = H.F || null; _front.E = H.E;
    return CP.wallTakes(_wall, H.kg, H.v, _front, R).breaks;
  }
  const T0 = (o) => { for (const k in o) o[k] = { mat: o[k], t: 0 }; return o; }, PIECE = T0({ wood: "timber", stone: "stone", brick: "brick", concrete: "concrete", steel: "steel", metal: "steel", fence: "mesh" });
  // how thick, how long and how high a box is, whichever way it lies
  const thick = (c) => (c.yaw != null ? 2 * Math.min(c.hw, c.hd) : Math.min(c.maxX - c.minX, c.maxZ - c.minZ)), long = (c) => (c.yaw != null ? 2 * Math.max(c.hw, c.hd) : Math.max(c.maxX - c.minX, c.maxZ - c.minZ));
  const high = (c, y) => (c.y1 != null ? Math.max(0.2, c.y1 - Math.max(y || 0, c.y0 != null ? c.y0 : -1e9)) : 3);

  /* A PIECE SOMEBODY BUILT (systems/pieces.js): the wall it is by its tier, or by its own box (col.give, a record of WALL), as
     strong as it still is. What it takes goes through structDamage like any other blow, so it cracks, falls and is told the others. */
  const _at = { x: 0, y: 0, z: 0, dx: 0, dz: 0, v: 0 };
  function piece(c, H) {
    const p = CBZ.pieces && CBZ.pieces.get(c.pieceId), D = CBZ.structDamage; if (!p || !p.alive || !D) return null;
    const G = c.give && c.give.mat ? c.give : null, left = p.maxHp > 0 ? clamp(p.hp / p.maxHp, 0.05, 1) : 1;
    const go = wallLaw(G || PIECE[p.tier] || PIECE.wood, long(c), high(c, H.y), left, H), m = D.share ? D.share(p, "vehicle") : 1;
    _at.x = H.x; _at.y = (H.y || 0) + (H.h || 1.5) * 0.45; _at.z = H.z; _at.dx = H.nx; _at.dz = H.nz; _at.v = H.v;
    if (go) { D.hit(c.pieceId, p.hp / m + 1, "vehicle", _at); return R; }
    if (R.part > 0.12) D.hit(c.pieceId, p.maxHp * 0.7 * R.part * R.part / m, "vehicle", _at);
    return null;
  }
  // a country's wall (frontier/walls.js): eight metres of it at a time, and what a blow did not take the next one finds weaker
  const BORDER = { concrete: { mat: "concrete", t: 0.7 }, steel: { mat: "steel", t: 0.16 }, log: { mat: "timber", t: 0.42 } };
  function border(c, H) {
    const F = CBZ.frontier && CBZ.frontier.walls; if (!F || !F.fell || !c.of) return null;
    const M = BORDER[c.of.k] || BORDER.concrete;
    if (wallLaw(M, 8, 6, 1 - (c.of.worn || 0), H)) { F.fell(c.of, H.x, H.z); if (ST.tell && !quiet) try { ST.tell(H.x, H.z, H.nx, H.nz, H.v, !!H.own); } catch (e) {} return R; }
    c.of.worn = Math.min(0.85, (c.of.worn || 0) + 0.5 * R.part * R.part); return null;
  }
  /* RUBBLE: a piece of a wall that lies there is so many kilos and rubs on the ground; it is thrown on by what drives into it. */
  const _rub = { kN: 0, kJ: 0, kg: 0 };
  function rubble(c, H) {
    const D = CBZ.debris; if (!D || !D.kick) return null;
    const kg = D.kilos(c.debrisId) || (c.maxX - c.minX) * (c.maxZ - c.minZ) * high(c, H.y) * 900; _rub.kN = 2 + kg * 0.012; _rub.kJ = 0.2 + kg * 0.006; _rub.kg = kg;
    if (!CP.give(_rub, H.F || CP.HULL, H.E, H.kg, H.v, R, Math.min(H.w || 2, Math.max(0.3, long(c))))) return null;
    const u = Math.max(H.v * R.keep * 1.05, H.v * H.kg / (H.kg + kg) * 0.8); if (!D.kick(c.debrisId, H.nx * u, Math.min(2.5, u * 0.14), H.nz * u)) out([c]); return R;
  }
  function on(c, H) {
    const Y = c.yaw != null, cx = Y ? c.cx : (c.minX + c.maxX) / 2, cz = Y ? c.cz : (c.minZ + c.maxZ) / 2, hw = Y ? c.hw : (c.maxX - c.minX) / 2, hd = Y ? c.hd : (c.maxZ - c.minZ) / 2, co = Math.cos(Y ? c.yaw : 0), si = Math.sin(Y ? c.yaw : 0), X = H.cx - cx, Z = H.cz - cz;
    const u = clamp(X * co - Z * si, -hw, hw), w = clamp(X * si + Z * co, -hd, hd); H.x = cx + u * co + w * si; H.z = cz - u * si + w * co;
  }
  /* A DOOR in a house, shut or standing open: off its hinges and into the room (city/doorwork.js). Its jambs are the wall's. */
  const _leaf = { kN: 9, kJ: 2.5, kg: 45 };
  function doorOf(c) {
    if (c.leafOf) return c.leafOf; if (long(c) > 3.4 || high(c, 0) > 3.4 || c.give) return null;
    const L = CBZ.cityDoorsGet ? CBZ.cityDoorsGet() : []; for (let i = 0; i < L.length; i++) if (L[i].col === c) return L[i];
    const U = CBZ.cityUnitDoors && CBZ.cityUnitDoors.all ? CBZ.cityUnitDoors.all() : []; for (let i = 0; i < U.length; i++) if (U[i].col === c) return U[i]; return null;
  }
  function door(d, c, H) {
    if (!CP.give(_leaf, H.F || CP.HULL, H.E, H.kg, H.v, R, 0.9)) return null; let gone = null;
    if (CBZ.doorwork) try { gone = CBZ.doorwork.blast(d, { x: H.x, y: H.y + 1, z: H.z }); } catch (e) { ST.err = e; }
    if (!gone && !c.leafOf) return null; if (c.leafOf && CBZ.doorLeaf) CBZ.doorLeaf.set(d, null, false); out([c]); return R;
  }
  function house(H, c) {
    const S = CBZ.structure; if (!S || !S.ram) return null;
    R.breaks = false; R.a = R.Ea = 0;
    const x = H.cx == null ? H.x : H.cx, z = H.cx == null ? H.z : H.cz, dx = H.cx == null ? H.nx : H.dx, dz = H.cx == null ? H.nz : H.dz;
    const k = S.ram(x, H.y, z, dx, dz, { mass: H.kg, v: H.v, w: H.w, h: H.h, push: H.push || 0, F: H.F, E: H.E, byPlayer: !!H.own, out: R, only: H.low ? c : null });
    if (k < 0) { R.wait = ST.waits = true; return R; }
    if (!(k > 0)) return null;
    // nothing stands there any more but the box: what a hole has left over it
    if (k === 1) { gap(c, null, x, z, dx, dz, 0, H); R.a = R.Ea = R.spent = 0; }
    R.keep = k; if (k < 1 && ST.tell && !quiet && Math.hypot(x - said.x, z - said.z) > 0.8) { said.x = x; said.z = z; try { ST.tell(x, z, dx, dz, H.v, !!H.own, [H.y, H.w, H.h, H.kg]); } catch (e) {} }
    return R;
  }
  const said = { x: 1e9, z: 1e9 }, holes = [];
  // (somebody else went through a house: his hole, whatever this one's walls think of it. It is cut over a few frames: asked again until it is)
  function cutHoles(dt) {
    const S = CBZ.structure; for (let i = holes.length - 1; i >= 0; i--) {
      const q = holes[i]; if ((q.t -= dt) < 0 || !S || !S.ram) { holes.splice(i, 1); continue; } if ((q.w -= dt) > 0) continue; q.w = 0.1;
      let k = 0; try { k = S.ram(q.x, q.h[0], q.z, q.dx, q.dz, { mass: q.h[3], v: q.v, w: q.h[1], h: q.h[2], E: 1e7 }); } catch (e) {} if (!(k < 0)) holes.splice(i, 1);
    }
  }
  /* A post nobody has named: slender, on its own (noCam: the camera passes it, as it does every pole and trunk), part of no
     building. It holds what a wooden one of its thickness does. */
  function slim(c) {
    if (!c.noCam || c.ref || c.door || c.yaw != null && Math.max(c.hw, c.hd) > 0.5) return null; const w = c.maxX - c.minX, d = c.maxZ - c.minZ; if (Math.max(w, d) > 1 || c.y1 != null && c.y1 - (c.y0 || 0) < 0.8) return null;
    return c.give = ST.trunk(Math.min(0.3, Math.min(w, d) * 0.45), c.y1 != null && c.y1 < 40 ? c.y1 - Math.max(0, c.y0 || 0) : 3);
  }
  ST.meet = function (c, H) {
    R.wait = false; R.keep = R.a = R.Ea = R.spent = 0;
    if (!c) return null;
    if (H.E == null) H.E = 0.5 * H.kg * H.v * H.v / 1000 + (H.push || 0) * H.kg / 1000;
    if (c.pieceId != null) return piece(c, H);
    if (c.borderWall) return border(c, H); if (c.debris) return rubble(c, H);
    const G = c.give || slim(c);
    if (G) {
      // (its hole is where the car goes through)
      if (G.mat && H.cx != null) on(c, H);
      if (G.mat) { if (!wallLaw(G, long(c), G.h || high(c, H.y), 1, H)) return null; }
      else if (!CP.give(G, H.F || CP.HULL, H.E, H.kg, H.v, R, Math.min(H.w || 2, G.w || CP.POSTW))) return null;
      ST.knock(c, H.nx, H.nz, H.v * R.keep, H); return R;
    }
    if (c.pushProp) return null; const D = doorOf(c), r = D && door(D, c, H); if (r) return r;
    return H.house === false || c.door ? null : house(H, c);
  };

  /* ---- DOWN WITH IT --------------------------------------------------------------- */
  const jobs = [], bodies = []; let quiet = false; ST.falling = bodies;
  const mid = (c, o) => { if (c.yaw != null) { o.x = c.cx; o.z = c.cz; } else { o.x = (c.minX + c.maxX) / 2; o.z = (c.minZ + c.maxZ) / 2; } return o; }, _mid = { x: 0, z: 0 };
  const drops = [];
  function out(cs) { if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(cs); else { const L = CBZ.colliders; for (const c of cs) { const i = L ? L.indexOf(c) : -1; if (i >= 0) L.splice(i, 1); } if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
  ST.knock = function (c, dx, dz, v, H) {
    if (!c || c._down) return; const G = c.give, how = c.how || 0, l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; v = Math.max(0, v || 0);
    const at = mid(c, _mid), px = H ? H.x : at.x, pz = H ? H.z : at.z;
    if (ST.tell && !quiet) try { ST.tell(G.mat ? px : at.x, G.mat ? pz : at.z, dx, dz, v, !!(H && H.own)); } catch (e) {}
    if (G.mat) { gap(c, G, px, pz, dx, dz, v, H); return; }
    c._down = true;
    if (how.fall) { how.fall(dx, dz, v); return; }
    drops.length = 0; drops.push(c); if (how.mates) for (const m of how.mates) if (m !== c && !m._down) { m._down = true; drops.push(m); }
    let x = 0, z = 0, r = 0; for (const m of drops) { const q = mid(m, _mid); x += q.x / drops.length; z += q.z / drops.length; } const feet = drops.map((m) => { const q = mid(m, _mid); r = Math.max(r, (m.maxX - m.minX) / 2, (m.maxZ - m.minZ) / 2); return [q.x, q.z]; });
    if (how.at) feet.push(how.at); const y = foot(c, how, x, z); out(drops.slice()); drops.length = 0;
    let fx = dx, fz = dz; if (how.flat) { const s = dx * how.flat[0] + dz * how.flat[1] < 0 ? -1 : 1; fx = how.flat[0] * s; fz = how.flat[1] * s; }
    jobs.push({ G: G, feet: feet, r: Math.min(0.8, r) + 0.12, x: x, y: y, z: z, tall: how.tall || G.h || (c.y1 != null && c.y1 - y > 1 && c.y1 - y < 30 ? c.y1 - y : 9), arm: how.arm != null ? how.arm : G.tree ? 0 : 1.3, dx: fx, dz: fz, v: v, done: how.done || null });
    if (how.ways) for (const w of how.ways) jobs.push({ wire: true, x: x, z: z, y: y, to: w });
    if (CBZ.sfx && near(x, z, 120)) try { CBZ.sfx("rumble", { volume: 0.5, pitch: 0.8 }); } catch (e) {}
  };
  // (a box may begin under the ground, or at nought on a hill: its foot is the ground)
  function foot(c, how, x, z) { if (how.y != null) return how.y; const y = c.y0 != null && c.y0 > -50 ? c.y0 : null, f = CBZ.floorAt ? +CBZ.floorAt(x, z) : NaN; return isFinite(f) && (y == null || Math.abs(f - y) < 4 || f > y && c.y1 != null && f < c.y1) ? f : y || 0; }
  const near = (x, z, r) => { const p = CBZ.camera && CBZ.camera.position; return !p || (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < r * r; };
  const _q = [];
  // somebody else's car: the same thing goes here, and nobody is told again
  ST.fell = function (x, z, dx, dz, v, hole) {
    if (hole) { if (holes.length < 24) holes.push({ x: x, z: z, dx: dx, dz: dz, v: Math.max(4, v), h: hole, t: 8, w: 0 }); return true; }
    let b = null, bd = 1.5; const L = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, 1.6, _q) : [];
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (c.borderWall && c.of && CBZ.frontier && CBZ.frontier.walls) { CBZ.frontier.walls.fell(c.of, x, z); return true; } if (!c.give || c._down || c.pieceId != null) continue; const m = mid(c, _mid), d = c.give.mat ? 0.5 : Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; b = c; } }
    let wild = 0; quiet = true; try { if (b) ST.knock(b, dx, dz, v, b.give.mat ? { x: x, z: z, w: 2.4 } : null); else if (CBZ.treesStruck) wild = CBZ.treesStruck({ x: x, z: z, r: 0.9, low: -1e3, top: 1e3, dx: dx, dz: dz, v: v, most: 1 }); } catch (e) {} quiet = false;
    return !!b || wild > 0;
  };

  /* ---- A HOLE IN SOMETHING THAT RUNS ON. As long as whoever went through was wide; the box is two boxes then. ---- */
  function gap(c, G, px, pz, dx, dz, v, H) {
    const Y = c.yaw != null, along = Y ? c.hw >= c.hd : c.maxX - c.minX >= c.maxZ - c.minZ, cx = Y ? c.cx : (c.minX + c.maxX) / 2, cz = Y ? c.cz : (c.minZ + c.maxZ) / 2, hw = Y ? c.hw : (c.maxX - c.minX) / 2, hd = Y ? c.hd : (c.maxZ - c.minZ) / 2;
    const yaw = Y ? c.yaw : 0, co = Math.cos(yaw), si = Math.sin(yaw), tx = along ? co : si, tz = along ? -si : co, L = along ? hw : hd, T = along ? hd : hw, u = clamp((px - cx) * tx + (pz - cz) * tz, -L, L);
    const g = Math.max(0.8, ((H && H.w) || 2) / 2 + 0.55 + Math.min(1.5, Math.abs((H && H.slip) || 0) * 0.06)), a = u - g < -L + 0.7 ? -L : u - g, b = u + g > L - 0.7 ? L : u + g, y0 = c.y0 != null ? c.y0 : CBZ.floorAt ? +CBZ.floorAt(px, pz) || 0 : 0, y1 = c.y1 != null ? c.y1 : y0 + (G && G.h || 1.5);
    out([c]); c._down = true; const add = [];
    for (const s of [[-L, a], [b, L]]) if (s[1] - s[0] > 0.3) {
      const m = (s[0] + s[1]) / 2, h = (s[1] - s[0]) / 2, x = cx + tx * m, z = cz + tz * m, n = CBZ.orientedCollider ? CBZ.orientedCollider(x, z, along ? h : hw, along ? hd : h, yaw, c.y0, c.y1) : { minX: x - (along ? h : hw), maxX: x + (along ? h : hw), minZ: z - (along ? hd : h), maxZ: z + (along ? hd : h), y0: c.y0, y1: c.y1 };
      for (const k in c) if (!(k in n) && !/^(_ord|_g0|_g1|_qSeen|_down|c[xz]|h[wd]|yaw)$/.test(k)) n[k] = c[k]; add.push(n);
    }
    if (add.length) { if (CBZ.colliderAddMany) CBZ.colliderAddMany(add); else { CBZ.colliders.push(...add); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    if (!G) return;
    jobs.push({ G: G, cut: true, x: cx + tx * (a + b) / 2, z: cz + tz * (a + b) / 2, y: y0, y1: y1 + 0.35, tx: tx, tz: tz, a: (b - a) / 2, t: T + 0.22, dx: dx, dz: dz, v: v, tall: y1 - y0 });
    if (CBZ.sfx && near(px, pz, 120)) try { CBZ.sfx("rumble", { volume: 0.6, pitch: 0.9 }); } catch (e) {}
  }

  /* ---- WHAT IS DRAWN THERE ---------------------------------------------------------- */
  const _v = THREE && new THREE.Vector3(), _m = THREE && new THREE.Matrix4(), _n = THREE && new THREE.Matrix3(), _box = THREE && new THREE.Box3(), _z4 = THREE && new THREE.Matrix4().makeScale(0, 0, 0);
  const NOT = (o) => { const u = o.userData; return !!(u && (u.fx || u.transient || u.decal || u.charRig || u.occupant || u.packLets || u.packPlain || u.vehicleDims || u.carStyle || u.waterSurface || u.debrisPiece || u.fallen || u.sky)) || o.isSkinnedMesh || o.name === "what stands still" || o.name === "many shapes"; };
  function actors() { const s = new Set(); for (const L of [CBZ.cityCars, CBZ.cityPeds, CBZ.cityCops, CBZ.cityMedics, CBZ.npcs, CBZ.guards]) if (L) for (const a of L) if (a && a.group) s.add(a.group); if (CBZ.playerChar && CBZ.playerChar.group) s.add(CBZ.playerChar.group); return s; }
  // its corners, wherever they are kept: here, packed small, or on the card alone (core/batch.js, core/citystream.js)
  function corners(g) {
    const A = g.attributes, P = A.position; if (!P) return null; if (P.isInterleavedBufferAttribute) return P;
    if (!P.array && P._cbzQ && CBZ.geoExpandAll) CBZ.geoExpandAll(g);
    if ((!A.position.array || (g.index && !g.index.array)) && !(CBZ.batchReadbackGeo && CBZ.batchReadbackGeo(g))) return null;
    return A.position.array ? A.position : null;
  }
  // (packed small: another thread is asked to open it, core/heldpack.js want, and the work goes on in the next picture. The pole
  // that a car had just torn out opened the whole street's shape in one step, 50 to 85 ms in the middle of the crash)
  const lies = (a) => { const h = a && (a.isInterleavedBufferAttribute ? a.data : a._cbzQ || a); return !!(h && h._cbzZ && CBZ.held && CBZ.held.want && !CBZ.held.want(h)); };
  const folded = (g) => { const a = lies(g.attributes.position), b = lies(g.index); return a || b; };
  /* Every mesh with something in the job's box: found(mesh) for each. A generator: a street is five thousand things. */
  function* round(J, found) {
    const skip = actors(), st = [CBZ.scene], q = J.reach; let n = 0;
    while (st.length) {
      const o = st.pop(); if ((++n & 255) === 0) yield;
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.material && !NOT(o)) {
        if (o.isInstancedMesh) found(o);
        else { const g = o.geometry; if (!g.boundingSphere) try { g.computeBoundingSphere(); } catch (e) {} const b = g.boundingSphere, e = o.matrixWorld.elements;
          if (b) { const c = b.center, x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - J.x, z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - J.z, r = b.radius * Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10])) + q; if (x * x + z * z < r * r) found(o); } }
      }
      const ch = o.children; for (let i = 0; i < ch.length; i++) { const k = ch[i]; if (k.visible && !skip.has(k) && !(k.userData && (k.userData.fx || k.userData.charRig || k.userData.vehicleDims))) st.push(k); }
    }
  }
  /* The parts of one mesh within reach of the foot: corners in one place belong together. A part that goes on past the reach
     (the street itself, a house's wall) is none of it. -> parts { o, tris: [t..], b: box } */
  // (its lists are its own and used again: a street has a hundred thousand corners, and they went to the bin at every blow)
  const _cn = new Map(), _up = [], _open = [], _T = [], _by = new Map(), _pc = new Float64Array(9), root = (i) => { while (_up[i] !== i) i = _up[i] = _up[_up[i]]; return i; };
  const cm = (v, n) => { const k = Math.round(v * 100); return (k < -n ? -n : k > n ? n : k) + n; };                      // (a corner is a place to the centimetre; those a kilometre off count for one, they are open anyway)
  function* parts(o, J, L, P) {
    const g = o.geometry, I = g.index, e = o.matrixWorld.elements, n = I ? I.count : P.count, q = J.reach, X = J.x, Z = J.z, Y = J.y, ylo = J.y + 0.05, yhi = J.y + J.tall + 3;
    const c = _pc, at = _cn, up = _up, open = _open, T = _T; at.clear(); up.length = open.length = T.length = 0;
    const fast = !P.isInterleavedBufferAttribute && P.array instanceof Float32Array && P.itemSize === 3 ? P.array : null, ia = I && I.array;
    for (let t = 0; t < n; t += 3) {
      if (t && t % 12288 === 0) yield;
      let far = 0, top = -1e9, low = 1e9;
      for (let k = 0; k < 3; k++) {
        const i = I ? ia[t + k] : t + k; let x, y, z; if (fast) { x = fast[i * 3]; y = fast[i * 3 + 1]; z = fast[i * 3 + 2]; } else { x = P.getX(i); y = P.getY(i); z = P.getZ(i); }
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14]; if (Math.abs(wx - X) > q || Math.abs(wz - Z) > q) { far++; if (far === 3 || (far && k === 0 && Math.abs(wx - X) > q + 60)) break; }
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13]; c[k * 3] = wx; c[k * 3 + 1] = wy; c[k * 3 + 2] = wz; if (wy > top) top = wy; if (wy < low) low = wy;
      }
      if (far === 3 || top < ylo || low > yhi || (far && top === -1e9)) continue;
      let a = -1;
      for (let k = 0; k < 3; k++) {
        const h = (cm(c[k * 3] - X, 131071) * 131072 + cm(c[k * 3 + 1] - Y, 65535)) * 262144 + cm(c[k * 3 + 2] - Z, 131071); let i = at.get(h); if (i === undefined) { i = up.length; up.push(i); open.push(false); at.set(h, i); }
        if (k === 0) { a = i; continue; } const b = root(i), r = root(a); if (b !== r) { up[b] = r; open[r] = open[r] || open[b]; }
      }
      if (far) open[root(a)] = true; else T.push(t, a, Math.min(c[0], c[3], c[6]), Math.max(c[0], c[3], c[6]), low, top, Math.min(c[2], c[5], c[8]), Math.max(c[2], c[5], c[8]));
    }
    const by = _by;
    for (let i = 0; i < T.length; i += 8) {
      const r = root(T[i + 1]); if (open[r]) continue; let p = by.get(r); if (!p) by.set(r, p = { o: o, i: -1, tris: [], b: [1e9, -1e9, 1e9, -1e9, 1e9, -1e9] });
      p.tris.push(T[i]); const b = p.b; for (let k = 0; k < 6; k += 2) { if (T[i + 2 + k] < b[k]) b[k] = T[i + 2 + k]; if (T[i + 3 + k] > b[k + 1]) b[k + 1] = T[i + 3 + k]; }
    }
    for (const p of by.values()) L.push(p);
    by.clear(); at.clear(); if (up.length > 2e4) up.length = open.length = T.length = 0;
  }
  function boxOf(o, i) {
    const g = o.geometry; if (!g.boundingBox) { if (!corners(g)) return null; g.computeBoundingBox(); }
    _box.copy(g.boundingBox).applyMatrix4(_m); return [_box.min.x, _box.max.x, _box.min.y, _box.max.y, _box.min.z, _box.max.z];
  }
  function* gather(J) {
    const F = [], L = []; yield* round(J, (o) => F.push(o)); let n = 0;
    for (const o of F) {
      if (o.isInstancedMesh) {
        const a = o.instanceMatrix.array, w = o.matrixWorld.elements, N = o.count, q = J.reach; if (!a) continue;
        for (let i = 0; i < N; i++) {
          if ((++n & 8191) === 0) yield; const k = i * 16, x = a[k + 12], y = a[k + 13], z = a[k + 14], X = w[0] * x + w[4] * y + w[8] * z + w[12], Z = w[2] * x + w[6] * y + w[10] * z + w[14]; if (Math.abs(X - J.x) > q || Math.abs(Z - J.z) > q || !(a[k] || a[k + 1] || a[k + 2])) continue;
          o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld); const b = boxOf(o, i); if (!b) continue; if (b[1] - b[0] > 2 * q + 2 || b[5] - b[4] > 2 * q + 2) continue;
          L.push({ o: o, i: i, tris: null, b: b, foot: J.feet.some((f) => Math.hypot(f[0] - X, f[1] - Z) < 0.32) && Math.abs(w[1] * x + w[5] * y + w[9] * z + w[13] - J.y) < 1.2 });
        }
      } else { for (let w = 0; w < 40 && folded(o.geometry); w++) yield "wait"; const P = corners(o.geometry); if (P) { yield* parts(o, J, L, P); yield; } }
    }
    return L;
  }
  /* Which of them are the thing: what is planted at its foot, what stands in its box, and what touches those further up. */
  function pick(J, L) {
    const S = [], y = J.y, on = (p, q, e) => p[0] < q[1] + e && p[1] > q[0] - e && p[2] < q[3] + e && p[3] > q[2] - e && p[4] < q[5] + e && p[5] > q[4] - e;
    for (const p of L) {
      const b = p.b, tall = b[3] - b[2]; if (b[3] < y + Math.min(0.5, J.tall * 0.4)) continue;                       // (a kerb, a tuft of grass, the plate it was bolted to: they stay)
      if (p.foot || (b[2] < y + 1.1 && tall > Math.min(0.35, J.tall * 0.3) && J.feet.some((f) => { const r = J.r, cx = (b[0] + b[1]) / 2, cz = (b[4] + b[5]) / 2; return Math.abs(cx - f[0]) < r + 0.1 && Math.abs(cz - f[1]) < r + 0.1 && b[1] - b[0] < 2 * r + 0.7 && b[5] - b[4] < 2 * r + 0.7; }))) { p.in = true; S.push(p); }
    }
    if (J.arm > 0) for (let k = 0; k < S.length; k++) for (const p of L) if (!p.in && p.b[2] > y + 0.6 && p.b[3] > y + 0.8 && p.b[0] > J.x - J.far && p.b[1] < J.x + J.far && p.b[4] > J.z - J.far && p.b[5] < J.z + J.far && on(p.b, S[k].b, 0.03)) { p.in = true; S.push(p); }
    return S;
  }
  const vcM = new WeakMap();
  // (a pool's own colour a place becomes the corners' colour: a material that reads corners)
  function tinted(m) { if (m.vertexColors) return m; let c = vcM.get(m); if (!c) { c = m.clone(); c.vertexColors = true; vcM.set(m, c); } return c; }
  // corners copied out: idx the corners in order, M where they are in the world, less (ox, oy, oz)
  function copy(o, idx, M, inst, ox, oy, oz) {
    const g = o.geometry, G = new THREE.BufferGeometry(), n = idx.length, col = inst >= 0 && o.instanceColor && o.instanceColor.array ? o.instanceColor.array : null; _n.getNormalMatrix(M);
    for (const k in g.attributes) {
      const a = g.attributes[k]; if (!a.isInterleavedBufferAttribute && !a.array) continue; const s = a.itemSize, f = new Float32Array(n * s), one = a.isInstancedBufferAttribute;
      for (let i = 0; i < n; i++) {
        const j = one ? Math.floor(Math.max(0, inst) / (a.meshPerAttribute || 1)) : idx[i];
        if (k === "position" || k === "normal") { _v.set(a.getX(j), a.getY(j), a.getZ(j)); if (k === "position") _v.applyMatrix4(M); else _v.applyMatrix3(_n).normalize(); f[i * 3] = _v.x - (k === "position" ? ox : 0); f[i * 3 + 1] = _v.y - (k === "position" ? oy : 0); f[i * 3 + 2] = _v.z - (k === "position" ? oz : 0); }
        else for (let c = 0; c < s; c++) f[i * s + c] = c === 0 ? a.getX(j) : c === 1 ? a.getY(j) : c === 2 ? a.getZ(j) : a.getW(j);
      }
      G.setAttribute(k, new THREE.BufferAttribute(f, s));
    }
    let mt = Array.isArray(o.material) ? o.material[0] : o.material;
    if (col) { let c = G.attributes.color; if (!c) { c = new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3); G.setAttribute("color", c); } const A = c.array, s = c.itemSize; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) A[i * s + k] = (mt.vertexColors ? A[i * s + k] : 1) * col[inst * 3 + k]; mt = tinted(mt); }
    const m = new THREE.Mesh(G, mt); m.castShadow = o.castShadow !== false; m.receiveShadow = true; m.userData.fallen = true; return m;
  }
  const all = (g) => { const I = g.index, n = I ? I.count : g.attributes.position.count, a = new Array(n); for (let i = 0; i < n; i++) a[i] = I ? I.getX(i) : i; return a; };
  // triangles t (first corner of each) of a mesh out of its picture, for good
  function hideTris(o, tris) {
    const g = o.geometry, I = g.index;
    for (let k = 0; k < tris.length;) {
      let e = k + 1; while (e < tris.length && tris[e] === tris[e - 1] + 3) e++; const a = tris[k], n = (e - k) * 3; k = e;
      if (I) { const was = new (I.array.constructor)(n); for (let i = 0; i < n; i++) was[i] = I.getX(a + i); if (CBZ.batchTriHide) CBZ.batchTriHide(o, a, was); else { I.array.fill(was[0], a, a + n); I.needsUpdate = true; } }
      else if (CBZ.batchRunHide) CBZ.batchRunHide(o, a, n); else { const P = g.attributes.position; P.array.fill(0, a * P.itemSize, (a + n) * P.itemSize); P.needsUpdate = true; }
    }
  }
  function hideInst(o, i) { o.setMatrixAt(i, _z4); o.instanceMatrix.needsUpdate = true; }

  function* uproot(J) {
    const seen = near(J.x, J.z, 320); J.far = Math.max(J.arm, J.r) + (J.feet.length > 1 ? Math.max(...J.feet.map((f) => Math.hypot(f[0] - J.x, f[1] - J.z))) : 0); J.reach = J.far + 1.2;
    const S = pick(J, yield* gather(J)), B = new THREE.Group(); B.position.set(J.x, J.y, J.z);
    for (const p of S) {
      const o = p.o; if (p.i >= 0) { o.getMatrixAt(p.i, _m); _m.premultiply(o.matrixWorld); } else _m.copy(o.matrixWorld);
      if (seen && corners(o.geometry)) { const I = o.geometry.index; let idx; if (p.tris) { idx = []; for (const t of p.tris) for (let k = 0; k < 3; k++) idx.push(I ? I.getX(t + k) : t + k); } else idx = all(o.geometry); if (_m.determinant() < 0) for (let k = 0; k < idx.length; k += 3) { const a = idx[k]; idx[k] = idx[k + 1]; idx[k + 1] = a; } B.add(copy(o, idx, _m, p.i, J.x, J.y, J.z)); }
      if (p.i >= 0) hideInst(o, p.i); else hideTris(o, p.tris); yield;
    }
    ST.last = { kind: J.G, n: S.length, feet: J.feet.length, of: S.map((p) => (p.o.name || p.o.parent && p.o.parent.name || "") + (p.i >= 0 ? "#" + p.i : ":" + p.tris.length)) };
    if (B.children.length) ST.drop(B, { dx: J.dx, dz: J.dz, v: J.v, kg: J.G.kg, tree: !!J.G.tree, wide: J.feet.length > 1 });
    if (J.done) J.done();
  }
  /* The wires of a post that is down hang from the next one to the ground: long thin triangles in the strip between the two. */
  function* wires(J) {
    const dx = J.to[0] - J.x, dz = J.to[1] - J.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, seen = near(J.x, J.z, 320), F = [], B = new THREE.Group(), M = Object.assign({}, J, { x: J.x + dx / 2, z: J.z + dz / 2, reach: L / 2 }); if (!(L > 3)) return;
    yield* round(M, (o) => { if (!o.isInstancedMesh) F.push(o); }); const c = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const o of F) {
      for (let w = 0; w < 40 && folded(o.geometry); w++) yield "wait";
      const g = o.geometry, P = corners(g); if (!P) continue; const I = g.index, N = I ? I.count : P.count, e = o.matrixWorld.elements, hid = [], idx = [];
      for (let t = 0; t < N; t += 3) {
        let ok = true;
        for (let k = 0; k < 3 && ok; k++) { const i = I ? I.getX(t + k) : t + k, x = P.getX(i), y = P.getY(i), z = P.getZ(i), wx = e[0] * x + e[4] * y + e[8] * z + e[12] - J.x, wz = e[2] * x + e[6] * y + e[10] * z + e[14] - J.z, wy = e[1] * x + e[5] * y + e[9] * z + e[13], u = wx * ux + wz * uz; if (u < -0.6 || u > L - 0.5 || Math.abs(wx * uz - wz * ux) > 1.7 || wy < J.y + 3.4 || wy > J.y + 12) ok = false; c[k * 3] = wx; c[k * 3 + 1] = wy; c[k * 3 + 2] = wz; }
        if (!ok) continue; const s = (a, b) => Math.hypot(c[a * 3] - c[b * 3], c[a * 3 + 1] - c[b * 3 + 1], c[a * 3 + 2] - c[b * 3 + 2]), q = [s(0, 1), s(1, 2), s(2, 0)].sort((a, b) => a - b); if (q[0] > 0.2 || q[2] < 1) continue;
        hid.push(t); for (let k = 0; k < 3; k++) idx.push(I ? I.getX(t + k) : t + k);
      }
      if (hid.length) { if (seen) B.add(copy(o, idx, o.matrixWorld, -1, J.x, J.y, J.z)); hideTris(o, hid); } yield;
    }
    if (!B.children.length) return;
    for (const m of B.children) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) { const u = clamp((P.getX(i) * ux + P.getZ(i) * uz) / L, 0, 1), k = Math.min(1, (1 - u) * 1.7), y = P.getY(i); P.setY(i, y - (y - 0.05) * k * k * (3 - 2 * k)); } P.needsUpdate = true; m.castShadow = false; }
    B.position.set(J.x, J.y, J.z); B.name = "wires down"; B.userData.fallen = true; (rootOf() || CBZ.scene).add(B); B.updateMatrixWorld(true);
  }
  /* A part of a rail, a hedge, a fence: triangles that lie in its strip are cut at the two ends of the hole. */
  const _pa = [], _pb = [];
  function* slice(J) {
    J.reach = J.a + 0.5; const F = [], seen = near(J.x, J.z, 320), In = new THREE.Group(), Out = new THREE.Group(), nx = -J.tz, nz = J.tx; yield* round(J, (o) => F.push(o)); let n = 0;
    // corners in the strip's own terms: u along it, w across
    const lies = (c) => { for (let k = 0; k < 3; k++) { const x = c[k].x - J.x, z = c[k].z - J.z; if (Math.abs(x * nx + z * nz) > J.t || c[k].y < J.y - 0.6 || c[k].y > J.y1) return 0; } const u = c.map((q) => (q.x - J.x) * J.tx + (q.z - J.z) * J.tz), a = Math.min(...u), b = Math.max(...u); return b <= -J.a || a >= J.a || Math.max(c[0].y, c[1].y, c[2].y) < J.y + 0.1 ? 0 : a >= -J.a && b <= J.a ? 1 : 2; };
    const c3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const work = function (o, inst) {
      if (inst >= 0) { o.getMatrixAt(inst, _m); _m.premultiply(o.matrixWorld); } else _m.copy(o.matrixWorld);
      const g = o.geometry, P = corners(g); if (!P) return; const I = g.index, N = I ? I.count : P.count, M = _m.clone(), e = M.elements, hid = [], whole = [], part = [], q = J.reach + J.t; let rest = [];
      for (let t = 0; t < N; t += 3) {
        const i0 = I ? I.getX(t) : t, x = P.getX(i0), y = P.getY(i0), z = P.getZ(i0); const wx = e[0] * x + e[4] * y + e[8] * z + e[12] - J.x, wz = e[2] * x + e[6] * y + e[10] * z + e[14] - J.z; if (inst < 0 && (Math.abs(wx * nx + wz * nz) > J.t + 0.01)) continue;
        for (let k = 0; k < 3; k++) c3[k].fromBufferAttribute(P, I ? I.getX(t + k) : t + k).applyMatrix4(M); const s = lies(c3); if (!s) { if (inst >= 0) rest.push(t); continue; } hid.push(t); (s === 1 ? whole : part).push(t);
      }
      if (!hid.length) return; if (inst < 0) rest = []; const id = (L) => { const r = []; for (const t of L) for (let k = 0; k < 3; k++) r.push(I ? I.getX(t + k) : t + k); return r; };
      if (seen) {
        if (whole.length) In.add(copy(o, id(whole), M, inst, J.x, J.y, J.z)); if (rest.length) Out.add(copy(o, id(rest), M, inst, J.x, J.y, J.z));
        if (part.length) { const m = copy(o, id(part), M, inst, J.x, J.y, J.z); clip(m, J, In, Out); }
      }
      if (inst >= 0) hideInst(o, inst); else hideTris(o, hid);
    };
    for (const o of F) {
      for (let w = 0; w < 40 && folded(o.geometry); w++) yield "wait";
      if (!o.isInstancedMesh) { work(o, -1); yield; continue; }
      const a = o.instanceMatrix.array, w = o.matrixWorld.elements, N = o.count; if (!a) continue;
      for (let i = 0; i < N; i++) { if ((++n & 8191) === 0) yield; const k = i * 16, x = a[k + 12], y = a[k + 13], z = a[k + 14], X = w[0] * x + w[4] * y + w[8] * z + w[12] - J.x, Z = w[2] * x + w[6] * y + w[10] * z + w[14] - J.z, u = X * J.tx + Z * J.tz; if (Math.abs(X * nx + Z * nz) > J.t + 0.3 || Math.abs(u) > J.a + 9 || !(a[k] || a[k + 1] || a[k + 2])) continue;
        o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld); const b = boxOf(o, i); if (!b || b[2] > J.y1 || b[3] < J.y + 0.2) continue; const bu = [(b[0] - J.x) * J.tx + (b[4] - J.z) * J.tz, (b[1] - J.x) * J.tx + (b[5] - J.z) * J.tz, (b[0] - J.x) * J.tx + (b[5] - J.z) * J.tz, (b[1] - J.x) * J.tx + (b[4] - J.z) * J.tz]; if (Math.min(...bu) < J.a && Math.max(...bu) > -J.a) work(o, i); }
    }
    ST.last = { kind: J.G, cut: [In.children.length, Out.children.length] };
    if (Out.children.length) { Out.name = "what is left standing"; Out.position.set(J.x, J.y, J.z); (rootOf() || CBZ.scene).add(Out); Out.updateMatrixWorld(true); }
    if (!In.children.length) return; In.position.set(J.x, J.y, J.z);
    const D = CBZ.debris; if (!D) return; const mt = J.G.mat, steel = /rail|mesh|steel/.test(mt), kind = steel ? "metal" : mt === "hedge" ? "foliage" : /picket|timber/.test(mt) ? "wood" : /brick|masonry/.test(mt) ? "brick" : "concrete", v = 1 + J.v * 0.75;
    try {
      if (steel) D.adopt(In, { owner: "street-props", kind: kind, velocity: new THREE.Vector3(J.dx * v, 1.2 + v * 0.12, J.dz * v), angular: new THREE.Vector3(J.dz * 1.4, (Math.random() - 0.5) * 2.4, -J.dx * 1.4) });
      else D.shatter(In, { at: { x: J.x - J.dx * 0.4, y: J.y + J.tall * 0.4, z: J.z - J.dz * 0.4 }, dir: { x: J.dx, y: 0.25, z: J.dz }, power: clamp(0.6 + J.v * 0.06, 0.6, 2.2), owner: "street-props", kind: kind, maxPieces: PHONE ? 7 : 14 });
    } catch (e) {}
    if (CBZ.cityDustKick && !steel && kind !== "foliage") try { CBZ.cityDustKick(J.x, J.y + 0.6, J.z, 1.1); } catch (e) {}
  }
  // cut every triangle of m at u = -a and u = +a: what lies between goes to In, the rest to Out
  function clip(m, J, In, Out) {
    const A = m.geometry.attributes, names = Object.keys(A), n = A.position.count, put = { i: {}, o: {} }; for (const k of names) { put.i[k] = []; put.o[k] = []; }
    const val = (i) => { const r = {}; for (const k of names) { const a = A[k], s = a.itemSize; r[k] = Array.prototype.slice.call(a.array, i * s, i * s + s); } r.u = r.position[0] * J.tx + r.position[2] * J.tz; return r; };
    const mix = (p, q, t) => { const r = {}; for (const k of names) r[k] = p[k].map((x, i) => x + (q[k][i] - x) * t); r.u = p.u + (q.u - p.u) * t; return r; };
    const cut = (P, at, keepLow) => { const r = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], a = keepLow ? p.u <= at : p.u >= at, b = keepLow ? q.u <= at : q.u >= at; if (a) r.push(p); if (a !== b) r.push(mix(p, q, (at - p.u) / (q.u - p.u))); } return r; };
    const fan = (P, to) => { for (let i = 1; i + 1 < P.length; i++) for (const p of [P[0], P[i], P[i + 1]]) for (const k of names) for (const x of p[k]) to[k].push(x); };
    for (let i = 0; i < n; i += 3) { const T = [val(i), val(i + 1), val(i + 2)]; fan(cut(T, -J.a, true), put.o); fan(cut(T, J.a, false), put.o); fan(cut(cut(T, -J.a, false), J.a, true), put.i); }
    for (const [B, G] of [[put.i, In], [put.o, Out]]) if (B.position.length) { const g = new THREE.BufferGeometry(); for (const k of names) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(B[k]), A[k].itemSize)); const q = new THREE.Mesh(g, m.material); q.castShadow = q.receiveShadow = true; q.userData.fallen = true; G.add(q); }
    m.geometry.dispose();
  }
  const rootOf = () => CBZ.city && CBZ.city.arena && CBZ.city.arena.root;

  /* ---- THE FALL: a rod going over its own foot (3g/2L sin), the foot sliding on a little.
     It lies where its lowest point meets the ground, rocks once, and is rubble like
     any other (systems/debris.js bake). The debris solver is for pieces: eight metres
     of post sank through the road in it and came back out.
       body  a group with its foot at its own middle, its meshes in the world's directions
       o     { dx, dz the way whoever hit it goes, v how fast he goes on, kg, tree, wide, root } ------ */
  const _ax = THREE && new THREE.Vector3(), _yy = THREE && new THREE.Vector3(0, 1, 0), _qt = THREE && new THREE.Quaternion(), _m4 = THREE && new THREE.Matrix4();
  ST.drop = function (B, o) {
    let n = 0; B.updateMatrixWorld(true); const M = []; B.traverse((m) => { if (m.isMesh && m.geometry.attributes.position.count) { M.push(m); n += m.geometry.attributes.position.count; } }); if (!M.length) return null;
    // (what it touches the ground with: a crown has thousands of corners, a few hundred of them say how it lies)
    const every = Math.max(1, Math.ceil(n / 900)), P = []; const x = B.position.x, y = B.position.y, z = B.position.z; let L = 1, j = 0;
    for (const m of M) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) { _v.fromBufferAttribute(a, i); m.localToWorld(_v); const Y = _v.y - y; if (Y > L || Y < 0.3 || j++ % every === 0) P.push(_v.x - x, Y, _v.z - z); if (Y > L) L = Y; } }
    // Quick, and the foot is swept from under it, so the top falls back where the car came from; slow, and it is bent over and falls ahead
    let dx = o.dx, dz = o.dz; { const l = Math.hypot(dx, dz); if (l > 1e-4) { dx /= l; dz /= l; } else { dx = 1; dz = 0; } } const v = o.v || 0, back = v > 6 && !o.tree && !o.wide, s = back ? -1 : 1, fx = dx * s, fz = dz * s;
    B.name = B.name || "post_down"; B.userData.fallen = true; (o.root || rootOf() || CBZ.scene).add(B);
    // how far it can go over: until something of it touches the ground (an arm, a lamp's head), on the slope that is there
    const F = { m: B, P: P, L: L, a: 0.02, w: back ? Math.min(1.4, 0.35 + v * 0.05) : Math.min(1.8, 0.5 + v * 0.08), fx: fx, fz: fz, dx: dx, dz: dz, u: back ? Math.min(6.4, v * 0.6) : o.tree ? Math.min(2.5, v * 0.15) : Math.min(5, v * 0.3), end: Math.PI / 2, turn: 0, r0: 0, y: y, n: 0, kg: o.kg || 60, kind: o.kind || (o.tree ? "wood" : "metal") };
    const yT = CBZ.floorAt ? +CBZ.floorAt(x + fx * L, z + fz * L) : y, tilt = isFinite(yT) && Math.abs(yT - y) < L * 0.4 ? Math.atan2(yT - y, L) : 0;
    // an arm out over the road (a lamp's, a signal's) comes round to the side as it goes, so that it lies there and does not stand up or dig in
    // (the longest one: a signal's mast may carry a lamp's arm as well, the other way)
    let cx = 0, cz = 0, far = 0.6; for (let i = 0; i < P.length; i += 3) if (P[i + 1] > L * 0.4) { const X = P[i], Z = P[i + 2], q = Math.hypot(X, Z); if (q > far) { far = q; cx = X; cz = Z; } }
    if (far > 0.6 && !o.tree && !o.wide) { const q = Math.atan2(cx * fx + cz * fz, cx * fz - cz * fx); F.turn = Math.abs(q) <= Math.PI / 2 ? q : q - Math.sign(q) * Math.PI; }
    // its foot rests on its flange (r0); a point at height Y, along the way it falls al, is down when it is over by atan2(Y, al - r0)
    const ct = Math.cos(F.turn), st = Math.sin(F.turn); for (let i = 0; i < P.length; i += 3) if (P[i + 1] < 0.4) F.r0 = Math.max(F.r0, Math.min(0.45, o.wide ? Math.abs(P[i] * fx + P[i + 2] * fz) : Math.hypot(P[i], P[i + 2])));
    for (let i = 0; i < P.length; i += 3) { const X = P[i], Z = P[i + 2], Y = P[i + 1]; if (Y > 0.8) F.end = Math.min(F.end, Math.atan2(Y, (X * ct + Z * st) * fx + (Z * ct - X * st) * fz - F.r0)); }
    F.end = Math.max(o.tree ? 1.2 : 0.9, F.end - tilt); bodies.push(F); return F;
  };
  function stepFalls(dt) {
    for (let i = bodies.length - 1; i >= 0; i--) {
      const F = bodies[i], m = F.m; if (!m.parent) { bodies.splice(i, 1); continue; }
      F.w += 14.7 / F.L * Math.sin(F.a) * dt; F.a += F.w * dt;
      if (F.u > 0) { m.position.x += F.dx * F.u * dt; m.position.z += F.dz * F.u * dt; F.u = Math.max(0, F.u - 6 * dt); }
      if (F.a >= F.end) { F.a = F.end; const hit = F.w; F.w = F.n++ < 2 && hit > 0.5 ? -hit * 0.22 : 0; if (F.n === 1) landed(F, hit); }
      _ax.set(F.fz, 0, -F.fx); m.quaternion.setFromAxisAngle(_ax, F.a);
      if (F.turn) m.quaternion.multiply(_qt.setFromAxisAngle(_yy, F.turn * (1 - Math.cos(F.a)) / (1 - Math.cos(F.end))));
      // it rests on whatever of it is lowest: its flange, an arm half round, the lamp's head
      const P = F.P, e = _m4.makeRotationFromQuaternion(m.quaternion).elements; let low = 0; for (let k = 0; k < P.length; k += 3) { const q = P[k] * e[1] + P[k + 1] * e[5] + P[k + 2] * e[9]; if (q < low) low = q; }
      // (a crown gives: it does not hold its trunk up on the tips of its twigs)
      m.position.y = F.y - (F.kind === "wood" ? Math.max(low * 0.45, -1.1) : low);
      if (F.w === 0 && F.a >= F.end && F.u <= 0) { bodies.splice(i, 1); m.updateMatrixWorld(true); if (CBZ.debris && CBZ.debris.bake) try { CBZ.debris.bake(m, { owner: "street-props", kind: F.kind }); } catch (e) {} }
    }
  }
  // it is down: on the road, or on somebody's roof
  function landed(F, w) {
    const x = F.m.position.x, z = F.m.position.z, y = F.m.position.y;
    if (CBZ.sfx && near(x, z, 160)) try { CBZ.sfx("rumble", { volume: 0.8, pitch: 0.6 }); } catch (e) {}
    if (CBZ.cityDriftDust) CBZ.cityDriftDust(x + F.fx * F.L * 0.8, y + 0.1, z + F.fz * F.L * 0.8, { amt: F.kg > 200 ? 1.4 : 0.8 });
    if (F.kg < 50 || !CBZ.cityRoofHit) return; const L = CBZ.cityCars || [], half = F.L / 2;
    for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || !c.pos || !c.group) continue; const dx = c.pos.x - x, dz = c.pos.z - z; if (Math.abs(dx) > F.L + 3 || Math.abs(dz) > F.L + 3) continue; const al = dx * F.fx + dz * F.fz, lat = dx * F.fz - dz * F.fx; if (al < 1 || al > F.L + 1 || Math.abs(lat) > 2) continue; CBZ.cityRoofHit(c, c.pos.x + F.fz * -lat * 0.6, c.pos.z + F.fx * lat * 0.6, 0.5 * F.kg * 0.33 * Math.pow(w * Math.min(al, F.L), 2) / 1000 * (al > half ? 1 : 0.6)); }
  }

  /* ---- THE WORK, a slice a frame: what was hit is already out of the way, its picture follows within a frame or two ---- */
  let run = null; const MS = PHONE ? 2 : 4, clock = () => (typeof performance !== "undefined" ? performance.now() : 0);
  function step(all) {
    const t0 = clock();
    for (;;) {
      if (!run) { const J = jobs.shift(); if (!J) return; run = J.wire ? wires(J) : J.cut ? slice(J) : uproot(J); }
      let d; try { d = run.next(); } catch (e) { run = null; if (CBZ.CONFIG && CBZ.CONFIG.DEBUG_STANDING) console.warn("[standing]", e); ST.err = String(e && e.stack || e).slice(0, 400); continue; }
      if (d.done) run = null; if (!all && (d.value === "wait" || clock() - t0 > MS)) return;
    }
  }
  ST.busy = () => jobs.length + (run ? 1 : 0); ST.work = step;
  // another run, another town: nothing of the old one is still falling
  ST.clear = function () { for (const F of bodies) if (F.m && F.m.parent) F.m.parent.remove(F.m); bodies.length = jobs.length = holes.length = 0; run = null; };
  if (CBZ.onAlways) CBZ.onAlways(7.79, function (dt) { if (run || jobs.length) step(false); if (bodies.length) stepFalls(Math.min(dt, 0.05)); if (holes.length) cutHoles(dt); });
})();
