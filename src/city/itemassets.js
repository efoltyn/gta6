/* ============================================================
   city/itemassets.js — EVERY ITEM IS A REAL OBJECT.

   OWNER (2026-07-28, verbatim): "Look how guns are a tiny actual gun in the
   icon but all other things in the icon are retarded. Fix the others — make
   them the exact same thing. We have so many assets built that can be shrunk
   for an icon, and if it isn't an asset that can be shrunk, why is it a thing
   that can be an icon? Make the asset then."

   He is describing a SPLIT, and the split is real. A gun in a slot is a
   photograph of the gun you actually carry — `weapon_thumbnails.js` boots one
   offscreen renderer, calls `CBZ.buildActorWeapon(id)` (the SAME wood-and-steel
   AK an NPC holds) and caches the PNG. Everything else in the bag was a 12x12
   hand-drawn pixel sprite. Two art forms in one grid, and the doodle loses.

   The second half of his sentence is the law and it is the reason this file
   exists rather than a bigger sprite sheet: **an item you can hold must be a
   thing that exists.** If the catalog can register it, the world must be able
   to draw it — in your hand, on the pavement where you dropped it, and in the
   slot. One model, three jobs. A pictogram can only ever do the third.

   SO: `CBZ.itemAsset(name, row, opts)` returns a real THREE object for ANY
   catalog row, and it is what `city/itemicons.js` photographs and what
   `city/inventory.js` drops on the ground. A dropped Boar Hide is a rolled
   hide lying on the pavement — not the BACKPACK every non-gun drop used to be.

   WHY KIND AND NOT NAME (the same reason itemicons.js classifies by kind):
   half this catalog is registered at RUNTIME — every pelt and every meat in
   wildlife.js, the fishing catch, roleverbs' produce, C4, the chest, ordnance.
   A name->model table can never cover those. So the registry is keyed on
   `CBZ.itemKind` — the ONE classifier, never a second one — and the species
   TINT parameterises the model rather than forking it. A polar bear's hide and
   a boar's hide are the same rolled bundle in two colours; adding a species to
   the bestiary tomorrow costs no row here and no row anywhere.

   REUSED vs AUTHORED. Reused, by calling the builder the world already runs:
   guns (`CBZ.buildActorWeapon`). Authored here, because nothing in the game
   had ever drawn them: the other ~50. Four models MOVED here out of
   `city/inventory.js` (chest · briefcase · backpack · melee) so the drop path
   and the icon path can never disagree about what a chest looks like — that
   file now delegates and keeps only a one-box degrade.

   AUTHORING CONVENTIONS, and they are what make the icons read as one family:
     • REAL METRES. An apple is 8 cm because an apple is 8 cm. The icon bake
       auto-frames, so honest scale costs the icon nothing and buys the ground
       pickup everything (`itemAssetPickup` lifts the tiny ones into a
       findable band rather than lying in the model).
     • BASE AT y = 0, centred on X. A pickup sits on the pavement; a chest
       stands where it is placed.
     • THE LONG AXIS RUNS ALONG Z. itemicons.js photographs from a fixed 3/4
       hero angle, and under that camera a Z-aligned rod lays itself across the
       frame's DIAGONAL — which is 1.41x the room a horizontal one gets. That
       is the whole reason a rifle still reads as a rifle in a square 30 px
       cell. `buildActorWeapon` already authors its barrel along Z, so the guns
       were obeying this convention before it was written down.
     • FEW PRIMITIVES, SHARED GEOMETRY. 3-8 boxes/cylinders each, every
       geometry cached and `_shared`, every material through `CBZ.cmat` (the
       repo's pooled Lambert). A drop is a fresh Group over shared buffers.

   Flag: this file authors no behaviour and needs none — `itemicons.js`'s
   `ITEM_ICONS_RENDERED` gates the icon side, and every consumer here is
   already written `CBZ.itemAsset ? ... : <old inline>`.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  // ============================================================
  //  1. THE KIT — cached geometry, pooled materials, terse placers.
  // ============================================================
  const GEO = new Map();
  // SHELF LOD. A hero model is 200-800 triangles, which is right in the hand
  // and in the bag icon and wrong two thousand times over on a shop's
  // shelves. While LOD < 1 every round primitive below is built with that
  // share of its segments (never under a floor that still reads as round),
  // and its cache key carries the count, so the hero geometry is untouched.
  // CBZ.itemAssetBaked(..., { lod: 0.5 }) is the one way in.
  let LOD = 1;
  const PHONE = !!CBZ.isMobileDevice;       // a phone's tools are plain solids, a few hundred triangles at most
  function sg(n, min) { return LOD >= 1 ? n : Math.max(min || 3, Math.round(n * LOD)); }
  function G(key, make) {
    let g = GEO.get(key);
    if (!g) { g = make(); g._shared = true; GEO.set(key, g); }
    return g;
  }
  function gBox(w, h, d) { return G("b" + w + "," + h + "," + d, function () { return new THREE.BoxGeometry(w, h, d); }); }
  function gCyl(rt, rb, h, seg, ts, tl) {
    seg = sg(seg || 12, 6);
    const s = ts || 0, l = tl == null ? Math.PI * 2 : tl;
    return G("c" + rt + "," + rb + "," + h + "," + seg + "," + s + "," + l,
      function () { return new THREE.CylinderGeometry(rt, rb, h, seg, 1, false, s, l); });
  }
  function gSph(r) { const a = sg(12, 6), b = sg(9, 4); return G("s" + r + "," + a + "," + b, function () { return new THREE.SphereGeometry(r, a, b); }); }
  function gCon(r, h, seg) { seg = sg(seg || 12, 6); return G("n" + r + "," + h + "," + seg, function () { return new THREE.ConeGeometry(r, h, seg); }); }
  function gTor(r, t, seg) { seg = sg(seg || 16, 6); const ts = sg(6, 3); return G("t" + r + "," + t + "," + seg + "," + ts, function () { return new THREE.TorusGeometry(r, t, ts, seg); }); }
  function gOct(r) { return G("o" + r, function () { return new THREE.OctahedronGeometry(r); }); }
  function gDod(r) { return G("d" + r, function () { return new THREE.DodecahedronGeometry(r); }); }
  // A ROUNDED-CORNER SLAB lying flat on XZ, base at y=0: the one shape a card
  // needs (a CR80 card is a rectangle with 3 mm corner radii, and a square
  // corner is the thing that made the old "keycard" read as a tile).
  function gRRect(w, d, r, h) {
    return G("r" + w + "," + d + "," + r + "," + h, function () {
      const s = new THREE.Shape(), x0 = -w / 2, z0 = -d / 2;
      s.moveTo(x0 + r, z0);
      s.lineTo(x0 + w - r, z0); s.absarc(x0 + w - r, z0 + r, r, -Math.PI / 2, 0, false);
      s.lineTo(x0 + w, z0 + d - r); s.absarc(x0 + w - r, z0 + d - r, r, 0, Math.PI / 2, false);
      s.lineTo(x0 + r, z0 + d); s.absarc(x0 + r, z0 + d - r, r, Math.PI / 2, Math.PI, false);
      s.lineTo(x0, z0 + r); s.absarc(x0 + r, z0 + r, r, Math.PI, Math.PI * 1.5, false);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 4 });
      // the shape is drawn in XY and extruded along +Z; lay it down so the
      // shape's Y becomes world Z and the extrusion becomes the thickness (+Y)
      geo.rotateX(Math.PI / 2);
      geo.translate(0, h, 0);
      return geo;
    });
  }

  // one material path, and it is the repo's pooled one (CLAUDE.md's raw-material
  // ratchet counts every construction that bypasses cmat — do not add to it).
  const FALLBACK_MAT = new Map();
  function M(hex, opts) {
    if (CBZ.cmat) return CBZ.cmat(hex, opts);
    let m = FALLBACK_MAT.get(hex);
    if (!m) { m = new THREE.MeshLambertMaterial({ color: hex }); m._shared = true; FALLBACK_MAT.set(hex, m); }
    return m;
  }

  function put(g, geom, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true;
    g.add(m);
    return m;
  }
  // A PART THAT TELLS THE TIME (a watch's hands, a phone's clock) changes: it
  // is never baked, it hangs on the baked piece as itself (section 4b)
  function live(m) { m.userData.live = true; m.castShadow = false; return m; }
  const HANDS = Object.create(null);
  // a hand w wide reaching l from the middle of a dial that looks up (+Y, twelve at -Z)
  function gHand(k, w, l) {
    if (HANDS[k]) return HANDS[k];
    const g = new THREE.BoxGeometry(w, 0.0008, l + 0.003); g.translate(0, 0, 0.0015 - l / 2); g._shared = true;
    return (HANDS[k] = CBZ.clock.turn(g, { axis: "y", hands: [[0, g.attributes.position.count, k]] }));
  }
  function bx(g, mat, w, h, d, x, y, z, rx, ry, rz) { return put(g, gBox(w, h, d), mat, x, y, z, rx, ry, rz); }
  function cy(g, mat, rt, rb, h, x, y, z, rx, ry, rz, seg) { return put(g, gCyl(rt, rb, h, seg), mat, x, y, z, rx, ry, rz); }
  function wg(g, mat, r, h, ts, tl, x, y, z, rx, ry, rz) { return put(g, gCyl(r, r, h, 18, ts, tl), mat, x, y, z, rx, ry, rz); }
  // A BAND round a standing body (a label, a stripe, a bead): an open tube,
  // no caps, because a cap inside a bottle is triangles nobody ever sees and
  // the shelves draw a thousand of these.
  function gBand(rt, rb, h, seg) {
    seg = sg(seg, 6);
    return G("o" + rt + "," + rb + "," + h + "," + seg, function () { return new THREE.CylinderGeometry(rt, rb, h, seg, 1, true); });
  }
  function bd(g, mat, r, h, y, seg, rb) { return put(g, gBand(r, rb == null ? r : rb, h, seg || 12), mat, 0, y, 0); }
  // a LOW sphere (8 x 6): an end cap, a bean, a bun — things a shelf draws
  // by the hundred, where 216 triangles of roundness is never seen
  function shl(g, mat, r, x, y, z, sx, sy, sz) {
    const a = sg(8, 5), b = sg(6, 4);
    const m = put(g, G("q" + r + "," + a + "," + b, function () { return new THREE.SphereGeometry(r, a, b); }), mat, x, y, z);
    if (sx != null) m.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    return m;
  }
  function sh(g, mat, r, x, y, z, sx, sy, sz) {
    const m = put(g, gSph(r), mat, x, y, z);
    if (sx != null) m.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    return m;
  }
  function cn(g, mat, r, h, x, y, z, rx, ry, rz) { return put(g, gCon(r, h), mat, x, y, z, rx, ry, rz); }
  function to(g, mat, r, t, x, y, z, rx, ry, rz) { return put(g, gTor(r, t), mat, x, y, z, rx, ry, rz); }
  function oc(g, mat, r, x, y, z) { return put(g, gOct(r), mat, x, y, z); }
  // A TUBE along a smooth path (a charger cable, a rope's tail, a wire). The
  // points are [x,y,z] triples; the key names the path so it is built once.
  // (the same name on another size of the thing is another shape: the points are in the key)
  const byPts = function (pts) { let s = ""; for (const p of pts) for (const v of p) s += "," + Math.round(v * 1e4); return s; };
  function gTube(key, pts, r, seg) {
    seg = sg(seg || 32, 8); const rs = sg(6, 4);
    return G("u" + key + "," + r + "," + seg + "," + rs + byPts(pts), function () {
      const v = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), seg, r, rs, false);
    });
  }
  // a section [x, y] run along Z, its two ends broken by a small bevel (a toolbox's sheet body and lid)
  function tbxSlab(THREE, pts, len, bevel) {
    const s = new THREE.Shape(); pts.forEach(function (p, i) { if (i) s.lineTo(p[0], p[1]); else s.moveTo(p[0], p[1]); }); s.closePath();
    const q = new THREE.ExtrudeGeometry(s, { depth: len - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 });
    q.translate(0, 0, -(len - 2 * bevel) / 2); return q;
  }
  function tbxLid(THREE, w, h, len, bevel) {
    const x = w / 2 + 0.001;
    return tbxSlab(THREE, bevel ? [[-x, 0.001], [x, 0.001], [x, 0.022], [x - 0.004, 0.026], [0.050, h - 0.004], [0.044, h], [-0.044, h], [-0.050, h - 0.004], [-x + 0.004, 0.026], [-x, 0.022]]
      : [[-x, 0], [x, 0], [x, 0.024], [0.046, h], [-0.046, h], [-x, 0.024]], len, bevel);
  }
  function tb(g, mat, key, pts, r, seg) { return put(g, gTube(key, pts, r, seg), mat, 0, 0, 0); }
  // WEBBING: a flat band w wide and t thick along the same kind of path. `across`
  // is the direction its width runs in, or `out` the way its flat side faces.
  // every part of a thing moved by one rule, in the thing's own frame
  function warp(g, fn) {
    g.updateMatrixWorld(true); const M = new THREE.Matrix4(), I = new THREE.Matrix4(), root = new THREE.Matrix4().copy(g.matrixWorld).invert(), p = new THREE.Vector3();
    g.traverse(function (o) {
      if (!o.isMesh) return; const q = o.geometry = o.geometry.clone(), P = q.attributes.position; q._shared = false; M.multiplyMatrices(root, o.matrixWorld); I.copy(M).invert();
      for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(M); fn(p); p.applyMatrix4(I); P.setXYZ(i, p.x, p.y, p.z); }
      q.computeVertexNormals(); q.computeBoundingBox(); q.computeBoundingSphere();
    });
  }
  function wb(g, mat, key, pts, w, t, across, out, seg) {
    seg = sg(seg || 18, 8);
    return put(g, G("w" + key + "," + w + "," + seg + byPts(pts), function () {
      const c = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
      const pos = [], idx = [], P = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), O = out ? new THREE.Vector3(out[0], out[1], out[2]) : null;
      for (let i = 0; i <= seg; i++) {
        c.getPointAt(i / seg, P); c.getTangentAt(i / seg, T);
        if (across) B.set(across[0], across[1], across[2]); else B.crossVectors(O, T);
        B.addScaledVector(T, -B.dot(T)).normalize(); N.crossVectors(T, B).normalize();
        const q = [[-1, -1], [1, -1], [1, -1], [1, 1], [1, 1], [-1, 1], [-1, 1], [-1, -1]];          // four sides, each with its own edge
        for (let k = 0; k < 8; k++) pos.push(P.x + B.x * q[k][0] * w / 2 + N.x * q[k][1] * t / 2, P.y + B.y * q[k][0] * w / 2 + N.y * q[k][1] * t / 2, P.z + B.z * q[k][0] * w / 2 + N.z * q[k][1] * t / 2);
      }
      for (let i = 0; i < seg; i++) for (let k = 0; k < 8; k += 2) { const a = i * 8 + k, b = a + 1, e = a + 8, d = e + 1; idx.push(a, b, e, b, d, e); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
      return geo;
    }), mat, 0, 0, 0);
  }
  // A FLAT OUTLINE lying on XZ, base at y=0, extruded h up: [x, z] pairs. The
  // one shape a toothed blade or a SIM card's clipped corner needs.
  function gFlat(key, pts, h) {
    return G("f" + key + "," + h + byPts(pts), function () {
      const s = new THREE.Shape();
      s.moveTo(pts[0][0], -pts[0][1]);
      for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], -pts[i][1]);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);          // shape Y -> world -Z (undone by the minus above), extrusion -> +Y
      return geo;
    });
  }

  // A LATHE (a bottle, a can's necked lid, a tape roll): [r, y] pairs from
  // the foot up, turned about Y. The shelf draws hundreds of these, so the
  // segment count is the caller's to keep honest (12-16 reads as round).
  function gLathe(key, pts, seg) {
    seg = sg(seg || 14, 6);
    return G("l" + key + "," + (seg || 14) + byPts(pts), function () {
      return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(Math.max(0.0001, p[0]), p[1]); }), seg || 14);
    });
  }
  function la(g, mat, key, pts, x, y, z, seg) { return put(g, gLathe(key, pts, seg), mat, x, y, z); }
  // A SKIN stretched over fn(u, v) -> [x, y, z]: u goes round (0..1, closed), v from one end to the other, smooth across the join. Seen from
  // outside: u runs (cos, sin) in x, y where v runs to +z, and (sin, cos) in x, z where v runs up.
  function gSkin(key, nu, nv, fn) {
    nu = sg(nu, 6); nv = sg(nv, 3);
    return G("k" + key + "," + nu + "," + nv, function () {
      const P = [], I = [], W = nu + 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = fn(i / nu, j / nv); P.push(q[0], q[1], q[2]); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeVertexNormals();
      const n = geo.attributes.normal;
      for (let j = 0; j <= nv; j++) {
        const a = j * W, b = a + nu; if (Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]) > 1e-5) continue;
        const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
        n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
      }
      return geo;
    });
  }
  // a list of values read as a smooth-enough line, t from 0 to 1
  function along(L, t) { const k = Math.max(0, Math.min(0.99999, t)) * (L.length - 1), i = k | 0, f = k - i; return L[i] + (L[i + 1] - L[i]) * f * f * (3 - 2 * f); }
  function sp(v, e) { return (v < 0 ? -1 : 1) * Math.pow(Math.abs(v), e); }
  // A CUT: a smooth outline through [x, z] points lying on XZ, h thick from y = 0, its edges eased by b
  function gCut(key, pts, h, b, n) {
    n = sg(n || 36, 12); b = b || 0;
    return G("x" + key + "," + h + "," + b + "," + n, function () {
      const c = new THREE.SplineCurve(pts.concat([pts[0]]).map(function (q) { return new THREE.Vector2(q[0], -q[1]); })), o = c.getPoints(n); o.pop();
      const geo = new THREE.ExtrudeGeometry(new THREE.Shape(o), { depth: Math.max(0.0001, h - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: LOD < 1 ? 1 : 2, steps: 1 });
      geo.rotateX(-Math.PI / 2); geo.translate(0, b, 0); return geo;
    });
  }
  // A PUCK: a slab with rounded corners in plan and eased edges top and bottom, base at y = 0 (a case's shell, a pouch, a wrapped brick)
  function gPuck(w, d, h, r, b) {
    return G("z" + [w, d, h, r, b, LOD < 1 ? 1 : 2].join(","), function () {
      const x = w / 2 - b, z = d / 2 - b, q = Math.max(0.0001, Math.min(r, x, z) - b * 0.5), s = new THREE.Shape(), Q = Math.PI / 2;
      s.moveTo(-x + q, -z); s.absarc(x - q, -z + q, q, -Q, 0, false); s.absarc(x - q, z - q, q, 0, Q, false); s.absarc(-x + q, z - q, q, Q, 2 * Q, false); s.absarc(-x + q, -z + q, q, 2 * Q, 3 * Q, false);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: LOD < 1 ? 1 : 2, curveSegments: LOD < 1 ? 2 : 4 });
      geo.rotateX(-Math.PI / 2); geo.translate(0, b, 0); return geo;
    });
  }
  // A STRAP t thick and w wide (across x), laid along [z, y] points
  function gStrap(key, pts, w, t) {
    return G("y" + key + "," + w + "," + t, function () {
      const L = [], R = []; for (let i = 0; i < pts.length; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * t / 2, ny = (b[0] - a[0]) / l * t / 2; L.push([pts[i][0] + nx, pts[i][1] + ny]); R.unshift([pts[i][0] - nx, pts[i][1] - ny]); }
      const s = new THREE.Shape(L.concat(R).map(function (q) { return new THREE.Vector2(-q[0], q[1]); })), geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
      geo.translate(0, 0, -w / 2); geo.rotateY(Math.PI / 2); return geo;
    });
  }
  // A ZIP BAG lying flat, swollen by what is in it, its mouth at +z: the pocket, the strip above the two-colour zip
  function zipBag(g, w, l, h, seal) {
    const bag = S(0xdfe5e2);
    put(g, gSkin("zip" + w + "," + l + "," + h, 28, 6, function (u, v) {
      const a = u * TAU, f = (v - 0.5) * Math.PI, r = Math.pow(Math.max(0, Math.cos(f)), 0.35), k = 1 + 0.035 * Math.sin(a * 5) * r;
      return [w / 2 * sp(Math.sin(a), 0.28) * r * k, v < 0.5 ? 0.0004 : 0.0004 + h * Math.pow(Math.sin(f), 1.4), l / 2 * sp(Math.cos(a), 0.28) * r];
    }), bag, 0, 0, 0);
    bx(g, bag, w * 0.98, 0.0012, l * 0.12, 0, 0.0012, l * 0.53);
    bx(g, seal, w * 0.98, 0.0022, 0.0022, 0, 0.0016, l * 0.49); bx(g, seal, w * 0.98, 0.0022, 0.0014, 0, 0.0016, l * 0.515);
  }
  // A TRIANGULAR PRISM along Z: base w across X at y=0, apex h up, len long.
  // A milk carton's gable, a sandwich wedge.
  function gPrism(w, h, len, apex) {
    return G("p" + w + "," + h + "," + len + "," + (apex || 0), function () {
      const s = new THREE.Shape(), ax = apex == null ? 0 : apex;
      s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(ax, h); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
      geo.translate(0, 0, -len / 2);
      return geo;
    });
  }
  // A PILLOW: a filled bag (crisps, jerky). A box whose faces bulge in Z
  // toward the middle and pinch flat into a crimped seal at the top (and the
  // bottom unless `gusset`), base at y=0, front = +Z.
  function gPillow(w, h, d, gusset) {
    return G("w" + w + "," + h + "," + d + "," + (gusset ? 1 : 0), function () {
      const geo = new THREE.BoxGeometry(w, h, d, 4, 8, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) / (w / 2), y = p.getY(i) / (h / 2), z = p.getZ(i);
        const top = Math.max(0, (y - 0.62) / 0.38), bot = gusset ? 0 : Math.max(0, (-y - 0.70) / 0.30);
        const pinch = Math.min(1, Math.max(top, bot));
        const k = (1 - 0.32 * x * x) * (1 - 0.94 * pinch * pinch);
        p.setZ(i, z * k);
        p.setX(i, p.getX(i) * (1 - 0.05 * pinch));
      }
      geo.translate(0, h / 2, 0);
      geo.computeVertexNormals();
      return geo;
    });
  }
  function pw(g, mat, w, h, d, x, y, z, gusset) { return put(g, gPillow(w, h, d, gusset), mat, x, y, z); }
  // part of a torus (a bag's handle, a carry strap): the arc stands in XY
  function gTorArc(r, t, arc, seg) {
    return G("a" + r + "," + t + "," + arc + "," + (seg || 12), function () { return new THREE.TorusGeometry(r, t, 6, seg || 12, arc); });
  }

  // A CylinderGeometry's axis is Y. LZ lays it along Z (the long-axis rule);
  // LX lays it along X. Written once so no builder ever guesses the sign.
  const LZ = Math.PI / 2, LX = -Math.PI / 2, TAU = Math.PI * 2;

  // S: a colour authored as it should LOOK (sRGB), turned into the linear
  // value the renderers want. Both the game and the icon studio encode their
  // output to sRGB, so a hex handed straight to a material is shown lifted:
  // 0xc8322b, a cigarette-pack red, came out pink and every pale thing went to
  // white. The prison kit is authored in S so its colours are the colours.
  function s2l(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function S(hex, opts) {
    const r = Math.round(s2l(hex >> 16 & 255) * 255), g = Math.round(s2l(hex >> 8 & 255) * 255), b = Math.round(s2l(hex & 255) * 255);
    return M((r << 16) | (g << 8) | b, opts);
  }

  // points of a star (petals, a burst, a buckle's star): n points, R out, r in
  function star(n, R, r) {
    const p = [];
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, k = i % 2 ? r : R; p.push([Math.sin(a) * k, -Math.cos(a) * k]); }
    return p;
  }
  // a gFlat outline stood up edge-on, its length along Z, tipped by `tilt` (a taco's shell)
  function sideOn(g, geom, mat, x, y, z, tilt) {
    const w = new THREE.Group(), h = new THREE.Group();
    w.position.set(x, y, z); w.rotation.z = tilt; h.rotation.y = Math.PI / 2;
    put(h, geom, mat, 0, 0, 0, Math.PI / 2, 0, 0); w.add(h); g.add(w);
    return w;
  }
  // stitching and inlay that carry their own colours on their corners
  let _art = null;
  function ART() { if (!_art) { _art = new THREE.MeshLambertMaterial({ vertexColors: true }); _art._shared = true; } return _art; }
  // a brown longneck, 33 cl: alone it carries its label, in the carrier it does not
  function longneck(g, x, z, label) {
    const b = new THREE.Group(); b.position.set(x, 0, z); g.add(b);
    la(b, S(0x4f2810), "longneck", [[0.0001, 0.003], [0.027, 0.0], [0.0305, 0.004], [0.0305, 0.112], [0.029, 0.126], [0.021, 0.146], [0.0148, 0.160], [0.0128, 0.190], [0.0130, 0.214], [0.0142, 0.216], [0.0142, 0.222], [0.0001, 0.222]], 0, 0, 0, 14);
    cy(b, S(0xd9b04a), 0.0146, 0.0156, 0.0075, 0, 0.2255, 0, 0, 0, 0, 12);
    bd(b, S(0xefe6cf), 0.0168, 0.018, 0.166, 12, 0.0195).position.y = 0.158;
    if (!label) return b;
    bd(b, S(0xefe6cf), 0.0310, 0.056, 0.068, 14); bd(b, S(0xa8231f), 0.0313, 0.020, 0.074, 14);
    for (const y of [0.043, 0.093]) bd(b, S(0xd9b04a), 0.0313, 0.0024, y, 14);
    cy(b, S(0xd9b04a), 0.0125, 0.0125, 0.0018, 0, 0.074, 0.0312, Math.PI / 2, 0, 0, 16);
    put(b, gFlat("beerStar", star(5, 0.0088, 0.0038), 0.0012), S(0xa8231f), 0, 0.074, 0.0318, Math.PI / 2, 0, 0);
    bx(b, S(0x2a1f18), 0.026, 0.0050, 0.0016, 0, 0.053, 0.0308);
    return b;
  }

  // ---- colour arithmetic (the tint is the only thing a species changes) ----
  function cl(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }
  function dk(h, k) { return (cl((h >> 16 & 255) * k) << 16) | (cl((h >> 8 & 255) * k) << 8) | cl((h & 255) * k); }
  function lt(h, t) {
    const r = h >> 16 & 255, g = h >> 8 & 255, b = h & 255;
    return (cl(r + (255 - r) * t) << 16) | (cl(g + (255 - g) * t) << 8) | cl(b + (255 - b) * t);
  }

  // Neutrals every builder shares, so a steel jaw and a steel blade are the
  // same steel and the bag reads as one workshop.
  const STEEL = 0x8e98a4, IRON = 0x5b636e, DARK = 0x1d222a, BONE = 0xe4ddc8,
        LEATH = 0x4a3423, BRASS = 0xc9a44a, GLASSY = 0x8ecbe8, PAPER = 0xd8d0ad,
        LEAF = 0x5f9b46, RED = 0xc03a30, OFFWHITE = 0xe8ebef, CARD = 0xb08a55;

  // ---- PAPER MONEY, at real size. One note is 156 x 66 mm; a hundred of
  // them is 11 mm thick under a paper strap. OWNER (2026-12-10): "casinos
  // have fake safes and fake looking money". The notes were pale green boxes
  // with 0.3 mm green boxes laid on top for the print, z-fighting at any
  // range, and a vault brick was ONE block with lines drawn round it. Now the
  // print is PRINT: one money atlas, painted once on a canvas and shared by
  // every note in the game (the face of a $100 note, the sheet-on-sheet edge
  // of a counted stack, the mustard "$10,000" strap), mapped onto real boxes
  // at real size, and every stack in a brick is its own strapped stack.
  const BILL_W = 0.066, BILL_L = 0.156;
  // the tint a note's paper is multiplied by: clean, and a dye pack gone off
  const BILL = { tint: 0xffffff, paper: 0xc3c7b3 };
  const BILL_DYED = { tint: 0xd27a70, paper: 0xa0645c };
  // THE ATLAS: three rows of money (a note's face, the edge of a counted stack,
  // the paper band of its denomination) round one row of pure white, so a part
  // of a baked money asset that is not paper (a duffel's canvas, a safe's
  // steel) samples white at every mip level a visible object uses.
  let ATLAS = null, ATLAS_VC = null, TOOL_CTX = null;
  const ATLAS_MAT = new Map();
  const AW = 1024, AH = 1024;
  // y: the row. num: printed on the note; sum/band: the strap a bank puts
  // round a hundred of them (ABA colours). worn: how long they have been round.
  const NOTES = [
    { y: 0, num: "100", sum: "$10,000", band: "#c9a13a", bandD: "#8c6a1e", bandT: "#3a2a0c", paper: "#d9dccb", ink: "#2f3d33", wash: null, worn: 0 },
    { y: 512, num: "20", sum: "$2,000", band: "#8465a6", bandD: "#57407a", bandT: "#1f1430", paper: "#cdd2ba", ink: "#33463a", wash: "rgba(216,158,112,0.20)", worn: 1 },
    { y: 768, num: "50", sum: "$5,000", band: "#86603c", bandD: "#583b20", bandT: "#23150a", paper: "#d3d3c4", ink: "#3b3f45", wash: "rgba(196,112,128,0.16)", worn: 0.55 },
  ];
  function rgn(x, y, w, h) {             // canvas pixels -> uv rect (flipY), 3 px in from the edges
    return { u0: (x + 3) / AW, u1: (x + w - 3) / AW, v0: 1 - (y + h - 3) / AH, v1: 1 - (y + 3) / AH, k: x + "_" + y + "_" + w + "_" + h };
  }
  const R_FACE = rgn(0, 0, 600, 254), R_EDGE = rgn(608, 0, 208, 254),
        R_STRAP = rgn(824, 0, 200, 120), R_STRAPS = rgn(824, 134, 200, 120);
  const WHITE_U = 0.5, WHITE_V = 0.625;
  function subR(r, a, b) { const du = r.u1 - r.u0; return { u0: r.u0 + du * a, u1: r.u0 + du * b, v0: r.v0, v1: r.v1, k: r.k + "s" + a + "," + b }; }
  // the same region on another denomination's row
  function noteR(r, note) { const dv = NOTES[note || 0].y / AH; return dv ? { u0: r.u0, u1: r.u1, v0: r.v0 - dv, v1: r.v1 - dv, k: r.k + "n" + note } : r; }
  function paintNote(x, N, rnd) {
    const hund = N.num === "100";
    x.save();
    x.translate(0, N.y);
    // ---- THE FACE (600 x 254 for 156 x 66 mm) ----
    x.save();
    x.beginPath(); x.rect(0, 0, 600, 254); x.clip();
    x.fillStyle = N.paper; x.fillRect(0, 0, 600, 254);
    if (N.wash) { const w = x.createLinearGradient(0, 0, 600, 0); w.addColorStop(0, "rgba(0,0,0,0)"); w.addColorStop(0.35, N.wash); w.addColorStop(0.75, N.wash); w.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = w; x.fillRect(0, 0, 600, 254); }
    for (let i = 0; i < 2600; i++) {                                  // rag paper: fibres and tone
      x.fillStyle = rnd() < 0.5 ? "rgba(90,100,80,0.07)" : "rgba(255,255,245,0.10)";
      x.fillRect(rnd() * 600, rnd() * 254, 1 + rnd() * 2, 1);
    }
    // the faint background rosettes either side of the portrait
    x.strokeStyle = "rgba(70,95,75,0.22)"; x.lineWidth = 0.8;
    for (const cx of [110, 470]) for (let r = 8; r < 92; r += 4) { x.beginPath(); x.arc(cx, 132, r, 0, Math.PI * 2); x.stroke(); }
    // the printed border: two rules and fine guilloche between them
    x.strokeStyle = N.ink; x.lineWidth = 3; x.strokeRect(9, 9, 582, 236);
    x.lineWidth = 1.3; x.strokeRect(19, 19, 562, 216);
    x.lineWidth = 0.8; x.globalAlpha = 0.85;
    for (let k = 0; k < 2; k++) {
      x.beginPath();
      for (let s = 0; s <= 1600; s++) {
        const t = s / 1600, ph = t * Math.PI * 2 * 70 + k * Math.PI;
        let px, py;
        const per = t * 1636;                                         // walk the band's centre line
        if (per < 572) { px = 14 + per; py = 14; } else if (per < 818) { px = 586; py = 14 + per - 572; }
        else if (per < 1390) { px = 586 - (per - 818); py = 240; } else { px = 14; py = 240 - (per - 1390); }
        const o = Math.sin(ph) * 3.6;
        if (py === 14 || py === 240) py += o; else px += o;
        if (s === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.stroke();
    }
    x.globalAlpha = 1;
    // the portrait in its oval, line-engraved
    x.save();
    x.beginPath(); x.ellipse(268, 126, 64, 84, 0, 0, Math.PI * 2); x.clip();
    x.fillStyle = "#c5cab6"; x.fillRect(200, 40, 140, 175);
    x.strokeStyle = "rgba(60,78,62,0.55)"; x.lineWidth = 0.9;
    for (let y = 42; y < 212; y += 3) { x.beginPath(); x.moveTo(200, y); x.lineTo(340, y); x.stroke(); }
    x.fillStyle = "#4f5f51";
    x.beginPath(); x.ellipse(268, 202, 60, 48, 0, 0, Math.PI * 2); x.fill();          // coat and shoulders
    x.fillStyle = "#e2e4d6";
    x.beginPath(); x.moveTo(256, 156); x.lineTo(268, 186); x.lineTo(280, 156); x.fill(); // the collar
    x.fillStyle = "#64735f";
    x.beginPath(); x.ellipse(268, 112, 29, 37, 0, 0, Math.PI * 2); x.fill();          // the head
    x.fillStyle = "#56664f";
    x.beginPath(); x.ellipse(268, hund ? 96 : 90, 33, hund ? 26 : 30, 0, Math.PI, Math.PI * 2); x.fill();    // hair
    if (!hund) { x.beginPath(); x.ellipse(268, 142, 21, 14, 0, 0, Math.PI); x.fill(); }                       // a beard
    x.fillStyle = "rgba(220,224,206,0.35)";
    x.beginPath(); x.ellipse(260, 116, 10, 18, 0, 0, Math.PI * 2); x.fill();          // the lit side of the face
    x.restore();
    x.strokeStyle = N.ink; x.lineWidth = 3.2;
    x.beginPath(); x.ellipse(268, 126, 64, 84, 0, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 1; x.beginPath(); x.ellipse(268, 126, 70, 90, 0, 0, Math.PI * 2); x.stroke();
    if (hund) {
      // the blue security ribbon woven through the paper, right of the portrait
      x.fillStyle = "#3f68ad"; x.fillRect(352, 19, 9, 216);
      x.fillStyle = "rgba(220,230,255,0.55)";
      for (let y = 26; y < 232; y += 14) x.fillRect(353, y, 7, 5);
      // the copper inkwell with its bell
      x.fillStyle = "#9a6a3a"; x.fillRect(392, 116, 46, 58);
      x.fillStyle = "#b9844a"; x.beginPath(); x.ellipse(415, 140, 13, 15, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = "#7a4e28"; x.fillRect(404, 154, 22, 4);
    } else {
      // the shield behind the numerals
      x.fillStyle = "rgba(70,96,120,0.30)"; x.beginPath(); x.moveTo(382, 92); x.lineTo(442, 92); x.lineTo(438, 142); x.lineTo(412, 172); x.lineTo(386, 142); x.closePath(); x.fill();
    }
    // the seals: a black one left, a green one right
    x.strokeStyle = "#1f2724"; x.lineWidth = 2.2;
    x.beginPath(); x.arc(118, 140, 27, 0, Math.PI * 2); x.stroke();
    for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; x.beginPath(); x.moveTo(118 + Math.cos(a) * 21, 140 + Math.sin(a) * 21); x.lineTo(118 + Math.cos(a) * 26, 140 + Math.sin(a) * 26); x.stroke(); }
    x.strokeStyle = "#2c6a45"; x.lineWidth = 2;
    x.beginPath(); x.arc(488, 92, 22, 0, Math.PI * 2); x.stroke();
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; x.beginPath(); x.moveTo(488 + Math.cos(a) * 17, 92 + Math.sin(a) * 17); x.lineTo(488 + Math.cos(a) * 22, 92 + Math.sin(a) * 22); x.stroke(); }
    // microprint rules
    x.strokeStyle = "rgba(40,55,44,0.75)"; x.lineWidth = 1.1; x.setLineDash([3, 1.5]);
    for (const y of [38, 216]) { x.beginPath(); x.moveTo(160, y); x.lineTo(440, y); x.stroke(); }
    x.setLineDash([]);
    // the numerals: the four corners, and the big one bottom right
    x.fillStyle = "#24332a"; x.textBaseline = "middle"; x.textAlign = "center";
    x.font = "bold 30px Georgia, 'Times New Roman', serif";
    x.fillText(N.num, 62, 48); x.fillText(N.num, 538, 48); x.fillText(N.num, 62, 208);
    x.fillStyle = "#264a3a"; x.font = "bold 64px Georgia, 'Times New Roman', serif";
    x.fillText(N.num, 510, 196);
    // the serial numbers, twice, in green
    x.fillStyle = "#2f6a43"; x.font = "bold 15px 'Courier New', monospace";
    x.fillText("LB 07261984 K", 150, 74); x.fillText("LB 07261984 K", 470, 140);
    if (N.worn) {                                                     // folded in a thousand pockets: the creases, the grime at the rim
      x.fillStyle = "rgba(96,86,60," + 0.10 * N.worn + ")"; x.fillRect(0, 0, 600, 254);
      for (const cx of [150, 300, 450]) { x.fillStyle = "rgba(60,58,44," + 0.30 * N.worn + ")"; x.fillRect(cx, 0, 1.6, 254); x.fillStyle = "rgba(240,240,226," + 0.35 * N.worn + ")"; x.fillRect(cx + 2, 0, 1.6, 254); }
      x.strokeStyle = "rgba(70,62,44," + 0.34 * N.worn + ")"; x.lineWidth = 9; x.strokeRect(2, 2, 596, 250);
    }
    x.restore();
    // ---- THE EDGE of a counted stack: sheet on sheet, never two the same ----
    x.fillStyle = N.worn ? "#cfcfbb" : "#e1e3d5"; x.fillRect(608, 0, 208, 254);
    for (let y = 0; y < 254; y += 2 + Math.floor(rnd() * 3)) {
      const l = 200 - 26 * N.worn + Math.floor(rnd() * 34);
      x.fillStyle = "rgb(" + Math.round(l) + "," + Math.round(l + 3) + "," + Math.round(l - 12 - 8 * N.worn) + ")";
      x.fillRect(608, y, 208, 2);
      if (rnd() < 0.45 + 0.2 * N.worn) { x.fillStyle = "rgba(70,85,65," + (0.22 + 0.12 * N.worn) + ")"; x.fillRect(608, y, 208, 1); }
    }
    for (let i = 0; i < 900; i++) { x.fillStyle = "rgba(60,80,60,0.10)"; x.fillRect(608 + rnd() * 208, rnd() * 254, 2 + rnd() * 6, 1); }
    // ---- THE STRAP: printed top, plain sides ----
    for (const r of [[824, 0, 120], [824, 134, 120]]) {
      x.fillStyle = N.band; x.fillRect(r[0], r[1], 200, r[2]);
      for (let i = 0; i < 400; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(60,40,10,0.10)" : "rgba(255,240,220,0.10)"; x.fillRect(r[0] + rnd() * 200, r[1] + rnd() * r[2], 2, 1); }
    }
    x.fillStyle = N.bandD;
    x.fillRect(824, 6, 200, 4); x.fillRect(824, 110, 200, 4);
    x.fillRect(830, 134, 4, 120); x.fillRect(1014, 134, 4, 120);
    x.fillStyle = N.bandT; x.font = "bold 40px Arial, Helvetica, sans-serif";
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(N.sum, 924, 61);
    x.restore();
  }
  function paintAtlas(x) {
    let seed = 1234567;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, AW, AH);
    for (let i = 0; i < NOTES.length; i++) paintNote(x, NOTES[i], rnd);
  }
  function atlas() {
    if (ATLAS) return ATLAS;
    const c = document.createElement("canvas");
    // a phone gets the same atlas at half size (same uv, same layout)
    const k = (CBZ.deviceClass === "phone" || CBZ.isMobileDevice) ? 0.5 : 1;
    c.width = AW * k; c.height = AH * k;
    const x = c.getContext("2d");
    if (x) { x.scale(k, k); paintAtlas(x); }
    const t = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t);
    t._shared = true;
    t.userData.sheet = { u: WHITE_U, v: WHITE_V, material: atlasVcMat };
    ATLAS = t;
    return t;
  }
  // the paper material: the atlas, tinted (white = clean notes)
  function MA(tint) {
    const key = tint == null ? 0xffffff : tint;
    let m = ATLAS_MAT.get(key);
    if (!m) { m = new THREE.MeshLambertMaterial({ color: key, map: atlas() }); m._shared = true; ATLAS_MAT.set(key, m); }
    return m;
  }
  CBZ.moneyAtlas = atlas;
  function atlasVcMat() {
    if (!ATLAS_VC) { ATLAS_VC = new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas() }); ATLAS_VC._shared = true; }
    return ATLAS_VC;
  }
  // A BOX WITH ITS FACES MAPPED INTO THE ATLAS: top/bottom (+-Y) take `top`
  // with the region's u along Z (a note's length) — or along X when `swapTop`
  // (a strap's print runs round the stack) — the long sides (+-X) and the
  // ends (+-Z) take `side`/`end` with v up the height.
  function gMoneyBox(w, h, d, top, side, end, swapTop) {
    return G("mb" + w + "," + h + "," + d + "," + top.k + "," + side.k + "," + end.k + (swapTop ? "x" : ""), function () {
      const geo = new THREE.BoxGeometry(w, h, d);
      const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv;
      for (let i = 0; i < P.count; i++) {
        const px = P.getX(i) / w + 0.5, py = P.getY(i) / h + 0.5, pz = P.getZ(i) / d + 0.5;
        const nx = N.getX(i), ny = N.getY(i);
        let r, s, t;
        if (Math.abs(ny) > 0.5) { r = top; if (swapTop) { s = px; t = 1 - pz; } else { s = pz; t = px; } }
        else if (Math.abs(nx) > 0.5) { r = side; s = pz; t = py; }
        else { r = end; s = px; t = py; }
        U.setXY(i, r.u0 + s * (r.u1 - r.u0), r.v0 + t * (r.v1 - r.v0));
      }
      return geo;
    });
  }
  // a stock geometry with its whole uv square squeezed into one region
  function gRemap(src, r) {
    return G("rm" + src.uuid + r.k, function () {
      const geo = src.clone(), U = geo.attributes.uv;
      for (let i = 0; i < U.count; i++) U.setXY(i, r.u0 + U.getX(i) * (r.u1 - r.u0), r.v0 + U.getY(i) * (r.v1 - r.v0));
      return geo;
    });
  }
  // a strapped stack of `bills` notes (note: 0 hundreds, 1 twenties, 2 fifties);
  // returns its height. The count is never a machined block: the upper half
  // rides a hair off the lower.
  function billStack(g, x, y, z, ry, bills, note, pal) {
    pal = pal || BILL;
    const s = new THREE.Group();
    s.position.set(x, y, z); s.rotation.y = ry || 0; g.add(s);
    const t = Math.max(0.003, bills * 0.00011), m = MA(pal.tint);
    const t1 = t * 0.5, t2 = t - t1, F = noteR(R_FACE, note), E = noteR(R_EDGE, note), SS = noteR(R_STRAPS, note);
    put(s, gMoneyBox(BILL_W, t1, BILL_L, F, E, E), m, 0, 0.0004 + t1 / 2, 0);
    put(s, gMoneyBox(BILL_W, t2, BILL_L, F, E, E), m, 0.0005, 0.0004 + t1 + t2 / 2, -0.0007, 0, 0.012, 0);
    put(s, gMoneyBox(BILL_W + 0.0016, t + 0.0008, 0.038, noteR(R_STRAP, note), SS, SS, true), m, 0.0002, (t + 0.0008) / 2, 0);
    return t + 0.0008;
  }
  /* MONEY BY THE HUNDREDWEIGHT. One InstancedMesh of strapped bundles (or of
     single notes), one draw however many: which denomination each one is rides
     on the instance. A vault's racks, a safe's shelves, a bag's open mouth and
     the bundles between a man's hands are all this.
       CBZ.moneyBundles(cap)  -> InstancedMesh, .setNote(i, note): 0 hundreds,
                                 1 twenties, 2 fifties; 3, 4, 5 the same, a
                                 thinner wad with no strap (BILL.thick(note))
       CBZ.moneyNotes(cap)    -> the same for loose notes (both sides printed)
     Frame of one: lying flat, base at y = 0, its long side along Z. */
  let BUNDLE_GEO = null, NOTE_GEO = null, BUNDLE_MAT = null, NOTE_MAT = null;
  // aNote: the denomination's row of the atlas, and 2 more for a wad with no
  // strap round it (its strap, right of 0.8 in the atlas, shrinks to nothing;
  // what is left is WAD of a full bundle's height)
  const WAD = 0.4;
  function noteMat(two) {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: atlas(), side: two ? THREE.DoubleSide : THREE.FrontSide });
    m._shared = true;
    m.onBeforeCompile = function (sh) {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "attribute float aNote;\n#include <common>")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef USE_MAP\n\tvMapUv.y -= aNote - 2.0 * step(1.5, aNote);\n#endif")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n\ttransformed *= 1.0 - step(1.5, aNote) * step(0.8, uv.x);\n\ttransformed.y *= 1.0 - " + (1 - WAD).toFixed(2) + " * step(1.5, aNote);");
    };
    m.customProgramCacheKey = function () { return "money-note"; };
    return m;
  }
  function noteInstances(src, mat, cap) {
    const geo = new THREE.BufferGeometry();
    geo.setIndex(src.index);
    for (const k of ["position", "normal", "uv"]) geo.setAttribute(k, src.attributes[k]);
    const a = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    geo.setAttribute("aNote", a);
    geo.boundingBox = src.boundingBox; geo.boundingSphere = src.boundingSphere;
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.count = 0;
    mesh.userData.dynamic = true;
    mesh.setNote = function (i, note) { const v = NOTES[(note || 0) % 3].y / AH + (note > 2 ? 2 : 0); if (a.array[i] !== v) { a.array[i] = v; a.needsUpdate = true; } };
    return mesh;
  }
  CBZ.moneyBundles = function (cap) {
    if (!BUNDLE_GEO) {
      const parts = [gMoneyBox(BILL_W, 0.0114, BILL_L, R_FACE, R_EDGE, R_EDGE), gMoneyBox(BILL_W + 0.0014, 0.0124, 0.038, R_STRAP, R_STRAPS, R_STRAPS, true)];
      const pos = [], nrm = [], uv = [], idx = [];
      for (let k = 0; k < 2; k++) {
        const g = parts[k], P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, at = pos.length / 3, dy = k ? 0.0062 : 0.0063;
        for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i) + dy, P.getZ(i)); nrm.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(U.getX(i), U.getY(i)); }
        for (let i = 0; i < g.index.count; i++) idx.push(at + g.index.getX(i));
      }
      const o = BUNDLE_GEO = new THREE.BufferGeometry();
      o.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
      o.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx);
      o.computeBoundingBox(); o.computeBoundingSphere();
      BUNDLE_MAT = noteMat(false);
    }
    return noteInstances(BUNDLE_GEO, BUNDLE_MAT, cap);
  };
  CBZ.moneyNotes = function (cap) {
    if (!NOTE_GEO) {
      const o = NOTE_GEO = new THREE.PlaneGeometry(BILL_W, BILL_L, 1, 4);
      o.rotateX(-Math.PI / 2);
      const P = o.attributes.position, U = o.attributes.uv, r = R_FACE;
      for (let i = 0; i < P.count; i++) {
        const z = P.getZ(i) / BILL_L + 0.5, x = P.getX(i) / BILL_W + 0.5;
        P.setY(i, 0.0015 + 0.055 * (z - 0.42) * (z - 0.42));                  // paper is never flat
        U.setXY(i, r.u0 + z * (r.u1 - r.u0), r.v0 + x * (r.v1 - r.v0));
      }
      o.computeVertexNormals(); o.computeBoundingBox(); o.computeBoundingSphere();
      NOTE_MAT = noteMat(true);
    }
    return noteInstances(NOTE_GEO, NOTE_MAT, cap);
  };
  CBZ.BILL = { W: BILL_W, L: BILL_L, T: 0.0126, WORTH: [10000, 2000, 5000], thick: function (note) { return note > 2 ? 0.0126 * WAD : 0.0126; } };      // one bundle: metres, and dollars by note
  // one loose note, one end curling up off whatever it lies on
  function looseBill(g, x, y, z, ry, pal) {
    pal = pal || BILL;
    const s = new THREE.Group();
    s.position.set(x, y + 0.003, z); s.rotation.y = ry || 0; g.add(s);
    const c = new THREE.Group(); c.rotation.x = -0.035; s.add(c);
    put(c, gMoneyBox(BILL_W, 0.0004, BILL_L, R_FACE, R_EDGE, R_EDGE), MA(pal.tint), 0, 0.0002, 0);
  }
  // a folded wad: a few notes doubled over, the fold edge rounded, the top
  // leaf springing open a few millimetres the way folded paper does
  function billFold(g, x, y, z, ry) {
    const s = new THREE.Group();
    s.position.set(x, y, z); s.rotation.y = ry || 0; g.add(s);
    const H = BILL_L / 2, m = MA(BILL.tint);
    put(s, gMoneyBox(BILL_W, 0.005, H, subR(R_FACE, 0.5, 1), R_EDGE, R_EDGE), m, 0, 0.0025, 0);
    put(s, gCyl(0.0028, 0.0028, BILL_W, 8), M(BILL.paper), 0, 0.0028, -H / 2, 0, 0, Math.PI / 2);
    const leaf = new THREE.Group();
    leaf.position.set(0, 0.0052, -H / 2); leaf.rotation.x = -0.06; s.add(leaf);
    put(leaf, gMoneyBox(BILL_W, 0.0005, H, subR(R_FACE, 0, 0.5), R_EDGE, R_EDGE), m, 0, 0.00025, H / 2);
  }

  /* THE HOLDALL'S SHAPE, at any fill. s: -1..1 along it, th: 0 the crown,
     PI/2 the +X flank, PI the floor. Everything sewn to the bag (webbing,
     welts, zip, handles) and everything put into it reads the same surface. */
  const BAG_MOUTH = 0.74;                                  // the zip's half length, of the bag's
  /* THREE THINGS MONEY IS CARRIED IN, and the mouth each has. `make`: a duffel when nobody says; a "backpack" stands and is
     filled from above; a "briefcase" lies on its back with its lid up and the straps go in by rows, fifteen to a layer. */
  const CASE_FLOOR = 0.031, LAYER = 0.0129;
  CBZ.moneyBagShape = function (fill, open, make) {
    const f = Math.max(0, Math.min(1, fill || 0));
    if (make === "briefcase") return { fill: f, open: !!open, H: 0.159, W: 0.185, L: 0.255, mouthY: 0.125, mouthX: 0.165, mouthZ: 0.235, top: CASE_FLOOR + LAYER * Math.ceil(f * 100 / 15) };
    if (make === "backpack") { const H = 0.475 * (0.82 + 0.18 * f); return { fill: f, open: !!open, H: H, W: 0.10, L: 0.15, mouthY: H * 0.80, mouthX: 0.080, mouthZ: 0.125, top: packTop(f) }; }
    const H = open ? 0.185 + 0.140 * Math.pow(f, 0.8) : 0.125 + 0.205 * Math.pow(f, 0.62);
    return { fill: f, open: !!open, H: H, W: 0.198 - 0.022 * f, L: 0.365,
      mouthY: H * 0.93, mouthX: 0.118, mouthZ: BAG_MOUTH * 0.365, top: bagTop(f, 1e9) };
  };
  // how high the money stands in it
  function packTop(f) { return 0.06 + (0.475 * (0.82 + 0.18 * f) * 0.78 - 0.06) * f; }
  function bagTop(f, n) { return 0.022 + Math.max(0.0135 * Math.min(3, Math.ceil(n / 9)), (0.185 + 0.140 * Math.pow(f, 0.8) - 0.075) * f); }
  /* Bundle `i` of `n` in an open bag at `fill`, as a matrix in the bag's own
     frame: nine to a layer, thrown in, not laid. Only the last 27 show. */
  const _sq = new THREE.Quaternion(), _se = new THREE.Euler(), _sp = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1), _s2 = new THREE.Vector3(1 / 1.14, 1 / 1.14, 1 / 1.14), _sm = new THREE.Matrix4();
  CBZ.moneyBagSlot = function (fill, i, n, out, make) {
    const h = function (k) { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
    if (make === "briefcase") {                            // laid, not thrown: five across, three along
      const k = i % 15;
      _sp.set((k % 5 - 2) * 0.0675 + (h(2) - 0.5) * 0.003, CASE_FLOOR + Math.floor(i / 15) * LAYER, (Math.floor(k / 5) - 1) * 0.1585 + (h(3) - 0.5) * 0.004);
      return out.compose(_sp, _sq.setFromEuler(_se.set(0, (h(5) - 0.5) * 0.04, 0)), _s1);
    }
    if (make === "backpack") {                             // four to a layer, two and two
      const k = i % 4, nl = Math.ceil(n / 4), y = Math.max(0.03, packTop(Math.max(0, Math.min(1, fill || 0))) - (nl - Math.floor(i / 4)) * 0.0135);
      _sp.set(k % 2 ? 0.032 : -0.028, y + (k > 1 ? 0.004 : 0), (k > 1 ? 0.058 : -0.058) + (h(3) - 0.5) * 0.006);
      return out.compose(_sp, _sq.setFromEuler(_se.set((h(4) - 0.5) * 0.12, (h(5) - 0.5) * 0.16, (h(6) - 0.5) * 0.14)), _s2);
    }
    const c = i % 9, l = Math.floor(i / 9), nl = Math.ceil(n / 9);
    const cross = h(1) < 0.28, top = bagTop(Math.max(0, Math.min(1, fill || 0)), n);
    _sp.set((c % 3 - 1) * 0.074 + (h(2) - 0.5) * 0.024, top - (nl - l) * 0.0135 + (cross ? 0.006 : 0), (Math.floor(c / 3) - 1) * 0.158 + (h(3) - 0.5) * 0.036);
    _se.set((h(4) - 0.5) * 0.26, (cross ? 1.25 : 0) + (h(5) - 0.5) * 0.9, (h(6) - 0.5) * 0.30);
    return out.compose(_sp, _sq.setFromEuler(_se), _s1);
  };
  function bagPoint(S0, s, th) {
    const f = S0.fill, as = Math.abs(s), e = 1 - f;
    const end = Math.pow(Math.max(0.0001, 1 - Math.pow(as, 5.2)), 0.24);
    const swell = 1 + (0.03 + 0.06 * f) * Math.cos(s * Math.PI * 0.5);
    // drawn in where the webbing goes round it
    const cinch = -(0.005 + 0.008 * f) * (Math.exp(-Math.pow((s - 0.335) / 0.062, 2)) + Math.exp(-Math.pow((s + 0.335) / 0.062, 2)));
    const sx = Math.sin(th), cc = Math.cos(th), p = 2.25 + 0.25 * f;
    const mag = Math.pow(Math.pow(Math.abs(sx), p) + Math.pow(Math.abs(cc), p), 1 / p) || 1;
    const ux = sx / mag, uy = cc / mag;
    const rx = (S0.W * end * swell + cinch) * (1 + Math.max(0, -uy) * (0.10 + 0.10 * e));
    // an empty crown hangs between its ends
    const sag = S0.open ? 0 : 0.034 * e * Math.cos(s * Math.PI * 0.5) * Math.max(0, uy);
    const ry = S0.H * 0.5 * end * (0.95 + 0.06 * Math.cos(s * Math.PI * 0.5)) + cinch * 0.5;
    // creases: long and deep in slack canvas, short and tight in a full one
    const env = (1 - Math.pow(as, 3.4)) * Math.max(0, 1 - Math.max(0, -uy - 0.55) * 2.2);
    const slack = (0.0060 * Math.sin(s * 9.2 + th * 2.0 + 0.7) + 0.0052 * Math.sin(s * 17.0 - th * 3.1) + 0.0044 * Math.sin(s * 5.1 + th * 5.2 + 1.3)) * (0.35 + 1.25 * e);
    const lump = 0.0052 * f * Math.max(0, Math.sin(s * 21 + th * 4.0) * Math.sin(th * 9.0 - s * 6.0));
    const fold = slack * env * (0.35 + 0.65 * Math.abs(sx)) + lump * env;
    const x = ux * (rx + fold);
    let y = S0.H * 0.5 + 0.008 + uy * (ry + fold * 0.7) - sag;
    if (y < 0.010) y = 0.008 + (y - 0.010) * 0.12;
    return { x: x, y: y, z: s * S0.L, fold: fold, cinch: cinch, as: as, uy: uy };
  }
  // where the mouth's edge is at s: the angle whose surface is the lip
  function bagLip(S0, s) {
    const u = s / BAG_MOUTH;
    if (!S0.open || Math.abs(u) >= 1) return 0;
    const m = S0.mouthX * Math.pow(1 - u * u, 0.55);
    let a = 0, b = Math.PI * 0.5;
    for (let i = 0; i < 12; i++) { const t = (a + b) / 2; if (Math.abs(bagPoint(S0, s, t).x) < m) a = t; else b = t; }
    return (a + b) / 2;
  }
  /* What a dye pack does to canvas of colour `base`: a function (x, y, z, up, k,
     out) that pushes the vertex colour, up 0..1 from where it lies to where the
     pack was, k the shade; `soak` 0..1 how far it has got. */
  function stain(base, soak) {
    const r = 0.64 / Math.max(0.05, (base >> 16 & 255) / 255), gb = [0.075 / Math.max(0.05, (base >> 8 & 255) / 255), 0.065 / Math.max(0.05, (base & 255) / 255)];
    return function (x, y, z, up, k, out) {
      const n = Math.sin(x * 23 + z * 9 + 1.3) * 0.5 + Math.sin(z * 31 - y * 17 + 0.6) * 0.35 + Math.sin(y * 41 + x * 13 - z * 12) * 0.3;
      let t = Math.max(0, Math.min(1, (up + 0.27 * n - 1.30 + 0.86 * soak) / 0.16)); t = t * t * (3 - 2 * t) * (0.86 + 0.14 * n);
      out.push(k * (1 + (r - 1) * t), k * (1 + (gb[0] - 1) * t), k * (1 + (gb[1] - 1) * t));
    };
  }
  function bagHull(S0, key, red) {
    return G("duffel_" + key + "_" + sg(24, 12), function () {
      const NZ = sg(28, 14), NT = sg(30, 14), pos = [], col = [], idx = [];
      const at = function (s, th, lip) {
        const p = bagPoint(S0, s, th);
        let k = 0.95 + Math.max(-0.16, Math.min(0.10, p.fold * 12)) + p.cinch * 11;
        if (p.y < 0.055) k *= 0.66 + 0.34 * (p.y / 0.055);
        if (p.as > 0.89) k *= 0.86;
        if (lip) { p.y += 0.004; k *= 1.10; }
        k = Math.max(0.3, k);
        pos.push(p.x, p.y, p.z);
        if (red) red(p.x, p.y, p.z, (p.y - 0.02) / (S0.H - 0.02) - 0.22 * p.as * p.as, k, col); else col.push(k, k, k);
      };
      for (let i = 0; i <= NZ; i++) {
        const s = 2 * i / NZ - 1, a = bagLip(S0, s);
        for (let j = 0; j <= NT; j++) at(s, a + (Math.PI * 2 - 2 * a) * j / NT, S0.open && a > 0 && (j === 0 || j === NT));
      }
      const w = NT + 1;
      for (let i = 0; i < NZ; i++) for (let j = 0; j < NT; j++) { const a = i * w + j, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
      // the stitched end panels, a little sunk when there is nothing behind them
      for (const e of [0, NZ]) {
        const o = pos.length / 3; pos.push(0, S0.H * 0.5, (e ? 1 : -1) * (0.372 - 0.02 * (1 - S0.fill))); col.push(0.82, 0.82, 0.82);
        for (let j = 0; j < NT; j++) { const a = e * w + j; if (e) idx.push(o, a + 1, a); else idx.push(o, a, a + 1); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      return geo;
    });
  }
  // the lining, from the lips down to the floor, and the money under the money
  function bagInside(S0, key) {
    return G("duffel_in_" + key, function () {
      const NZ = 18, NT = 8, pos = [], col = [], idx = [];
      const lv = S0.fill > 0.12 ? S0.top - 0.046 : 0;
      for (const sd of [1, -1]) {
        const o = pos.length / 3;
        for (let i = 0; i <= NZ; i++) {
          const s = (2 * i / NZ - 1) * 0.95, a = bagLip(S0, s);
          for (let j = 0; j <= NT; j++) {
            const u = j / NT, th = a + (Math.PI - a) * u, p = bagPoint(S0, s, sd > 0 ? th : Math.PI * 2 - th), k = 1 - 0.018 * (a > 0 ? Math.min(1, u * 5) : 1) / Math.max(0.05, S0.W);
            const y = Math.max(0.016, p.y - 0.006 * (a > 0 ? Math.min(1, u * 4) : 1)), dk1 = Math.max(0.3, 1.55 - 1.25 * Math.min(1, (S0.mouthY - y) / Math.max(0.05, S0.mouthY - 0.02)) - (a > 0 ? 0 : 0.8));
            pos.push(p.x * k, y, p.z); col.push(dk1, dk1, dk1);
          }
        }
        const w = NT + 1;
        for (let i = 0; i < NZ; i++) for (let j = 0; j < NT; j++) { const a = o + i * w + j, b = a + 1, c = a + w, d = c + 1; if (sd > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
        for (const e of [0, NZ]) {
          const q = pos.length / 3; pos.push(0, S0.H * 0.4, (e ? 1 : -1) * 0.95 * S0.L); col.push(0.4, 0.4, 0.4);
          for (let j = 0; j < NT; j++) { const a = o + e * w + j; if ((e > 0) === (sd > 0)) idx.push(q, a, a + 1); else idx.push(q, a + 1, a); }
        }
      }
      if (lv > 0.02) {                                       // the heap below the ones that are drawn
        const o = pos.length / 3, NX = 6, NL = 12;
        for (let i = 0; i <= NL; i++) for (let j = 0; j <= NX; j++) {
          const s = (2 * i / NL - 1) * 0.80, x = (2 * j / NX - 1) * (S0.W - 0.016) * Math.pow(Math.max(0.05, 1 - Math.pow(Math.abs(s), 5)), 0.3);
          const n = Math.sin(i * 7.3 + j * 3.1) * 0.5 + Math.sin(i * 2.1 - j * 5.7) * 0.5, k = 2.6 + 0.9 * n;
          pos.push(x, lv + 0.006 * n, s * S0.L); col.push(k, k * 1.02, k * 0.86);
        }
        const w = NX + 1;
        for (let i = 0; i < NL; i++) for (let j = 0; j < NX; j++) { const a = o + i * w + j, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      return geo;
    });
  }

  // ---- THE SAFE: ONE MODEL FOR EVERY SAFE IN THE GAME ------------------------
  // OWNER (2026-12-10): "casinos have fake safes". Three builders each drew a
  // safe as a dark box with a door-coloured box on its face (city/bank.js's
  // CBZ.citySafe, city/office_kit.js's office safe — its "dial" was a square
  // — and the home safe here). This is the one they all draw now, built the
  // way a safe is built:
  //   • the carcass is a steel TUBE: bent plate with rounded long edges and
  //     a real opening through the front, closed by a back plate, lined with
  //     grey felt, a shelf in anything tall enough for one;
  //   • the door is a separate leaf INSET in that opening with a 3 mm gap all
  //     round, as thick as the grade (3-12 cm), a bevelled raised panel on its
  //     face and a cover plate on the back;
  //   • live bolts out of the lock edge (and top and bottom on a strongbox)
  //     that run into the jamb when it is shut and stand out when it is open;
  //   • barrel hinges on the hinge corner, knuckles split between body and
  //     door so the door turns on them;
  //   • a combination dial in a bevelled chrome ring with an index mark and
  //     its graduations, a knurled knob, a spoked handle with ball ends, and
  //     a key lock; a wall safe has a keypad and a lever; a cash box a key.
  // Frame: base at y = 0, centred on X, front +Z. The door is authored in its
  // HINGE frame (origin at the body's front-left corner, (-w/2, 0, d/2)) so a
  // caller swings it with one rotation.y.
  const SAFE_C = {
    body: 0x15181c, door: 0x181b20, panel: 0x1e2228, cover: 0x23272d, inside: 0x0f1114,
    felt: 0x2b2925, chrome: 0x7f868e, chromeD: 0x4c5259, black: 0x060607, tick: 0xbab6a8,
    keys: 0x8c9196, lcd: 0x1d2a1c, pad: 0x1f2227,
  };
  function gSafeShell(w, h, d, t, rc) {
    return G("safeShell" + w + "," + h + "," + d + "," + t + "," + rc, function () {
      const s = new THREE.Shape(), x0 = -w / 2, x1 = w / 2;
      s.moveTo(x0 + rc, 0);
      s.lineTo(x1 - rc, 0); s.absarc(x1 - rc, rc, rc, -Math.PI / 2, 0, false);
      s.lineTo(x1, h - rc); s.absarc(x1 - rc, h - rc, rc, 0, Math.PI / 2, false);
      s.lineTo(x0 + rc, h); s.absarc(x0 + rc, h - rc, rc, Math.PI / 2, Math.PI, false);
      s.lineTo(x0, rc); s.absarc(x0 + rc, rc, rc, Math.PI, Math.PI * 1.5, false);
      const hole = new THREE.Path();
      hole.moveTo(x0 + t, t); hole.lineTo(x0 + t, h - t); hole.lineTo(x1 - t, h - t); hole.lineTo(x1 - t, t); hole.lineTo(x0 + t, t);
      s.holes.push(hole);
      const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 4 });
      geo.translate(0, 0, -d / 2);
      return geo;
    });
  }
  // a bevelled raised panel, centred in XY, its back at z = 0
  function gSafePanel(pw, ph, r) {
    return G("safePanel" + pw + "," + ph + "," + r, function () {
      const b = 0.003, w = pw - 2 * b, h = ph - 2 * b, rr = Math.max(0.001, Math.min(r, w / 2, h / 2));
      const s = new THREE.Shape(), x0 = -w / 2, y0 = -h / 2;
      s.moveTo(x0 + rr, y0);
      s.lineTo(x0 + w - rr, y0); s.absarc(x0 + w - rr, y0 + rr, rr, -Math.PI / 2, 0, false);
      s.lineTo(x0 + w, y0 + h - rr); s.absarc(x0 + w - rr, y0 + h - rr, rr, 0, Math.PI / 2, false);
      s.lineTo(x0 + rr, y0 + h); s.absarc(x0 + rr, y0 + h - rr, rr, Math.PI / 2, Math.PI, false);
      s.lineTo(x0, y0 + rr); s.absarc(x0 + rr, y0 + rr, rr, Math.PI, Math.PI * 1.5, false);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 3 });
      geo.translate(0, 0, b);
      return geo;
    });
  }
  function safeDims(w, h, d) {
    const t = Math.min(0.06, w * 0.12);              // wall plate (city/bank.js packs its cash to this)
    const td = Math.max(0.03, Math.min(0.12, d * 0.16));
    return { t: t, td: td, g: 0.003, proud: 0.003 };
  }
  // -> { body: Group, door: Group (hinge frame), t, td, zc (the interior's z centre) }
  /* `split`: what a hand works (the dial, the handle, the bolts) is left off the
     door and comes back on its own, with where it goes (city/boltwork.js). */
  function buildSafeParts(w, h, d, grade, split) {
    const D0 = safeDims(w, h, d), t = D0.t, td = D0.td, g = D0.g, proud = D0.proud;
    const C = SAFE_C, mob = !!CBZ.isMobileDevice;
    const body = new THREE.Group(), door = new THREE.Group();
    const small = grade === "box";
    const bolts = split ? new THREE.Group() : door, works = { x0: 0, w: 0, h: 0, cy: h / 2, face: proud, back: proud - td, ext: t * 0.65, dial: null, handle: null, pad: null, key: null };
    // ---- the carcass
    put(body, gSafeShell(w, h, d, t, Math.min(0.025, w * 0.05)), M(C.body), 0, 0, 0);
    bx(body, M(C.body), w - 2 * t + 0.001, h - 2 * t + 0.001, t, 0, h / 2, -d / 2 + t / 2);       // back plate
    const inL = d - t - td - 0.004, zc = (t - td) / 2;
    bx(body, M(C.felt), w - 2 * t - 0.002, h - 2 * t - 0.002, 0.004, 0, h / 2, -d / 2 + t + 0.002);   // felt on the back
    bx(body, M(C.felt), w - 2 * t - 0.002, 0.004, inL, 0, t + 0.002, zc);                          // ...and the floor
    if (h >= 0.6) {
      const sy = t + (h - 2 * t) * 0.58;
      bx(body, M(C.inside), w - 2 * t - 0.002, 0.012, inL - 0.01, 0, sy, zc - 0.005);              // the shelf
      bx(body, M(C.felt), w - 2 * t - 0.012, 0.003, inL - 0.02, 0, sy + 0.0075, zc - 0.005);
    }
    // ---- the hinges: knuckles on the corner axis, body below, door above
    const rh = Math.max(0.01, Math.min(0.028, w * 0.028)), kh = Math.max(small ? 0.018 : 0.03, Math.min(0.14, h * 0.1));
    const hys = h > 1.0 ? [0.14, 0.5, 0.86] : [0.2, 0.78];
    for (const f of hys) {
      const yh = h * f;
      cy(body, M(C.chromeD), rh, rh, kh, -w / 2, yh - kh / 2, d / 2, 0, 0, 0, 12);
      cy(body, M(C.chrome), rh * 0.72, rh * 0.72, 0.006, -w / 2, yh - kh - 0.003, d / 2, 0, 0, 0, 10);
      bx(body, M(C.chromeD), 0.004, kh * 0.8, Math.min(0.06, d * 0.2), -w / 2 - 0.002, yh - kh / 2, d / 2 - Math.min(0.06, d * 0.2) / 2);
      cy(door, M(C.chromeD), rh, rh, kh, 0, yh + kh / 2, 0, 0, 0, 0, 12);
      cy(door, M(C.chrome), rh * 0.72, rh * 0.72, 0.006, 0, yh + kh + 0.003, 0, 0, 0, 0, 10);
      bx(door, M(C.chromeD), t + g + 0.012, kh * 0.8, 0.004, (t + g + 0.012) / 2, yh + kh / 2, proud + 0.002);
    }
    if (small) {
      // a cash box's folding carry handle on the lid
      for (const sx of [-1, 1]) bx(body, M(C.chromeD), 0.012, 0.012, 0.02, sx * w * 0.22, h + 0.006, 0);
      cy(body, M(C.chrome), 0.006, 0.006, w * 0.46, 0, h + 0.016, 0, 0, 0, LZ, 10);
    }
    // ---- the door leaf, inset in the opening
    const lx0 = t + g, LW = w - 2 * t - 2 * g, LH = h - 2 * t - 2 * g, cx = lx0 + LW / 2, cyy = h / 2;
    bx(door, M(C.door), LW, LH, td, cx, cyy, proud - td / 2);
    bx(door, M(C.cover), LW - 0.03, LH - 0.03, 0.004, cx, cyy, proud - td - 0.002);                 // the cover plate inside
    let PF = proud;
    works.x0 = lx0; works.w = LW; works.h = LH;
    if (!small) {
      const m = Math.max(0.015, Math.min(0.05, LW * 0.06));
      put(door, gSafePanel(LW - 2 * m, LH - 2 * m, 0.01), M(C.panel), cx, cyy, proud);
      PF = proud + 0.01;
    }
    // the live bolts: out of the lock edge into the jamb
    const rb = Math.max(0.008, Math.min(0.019, td * 0.2)), ext = t * 0.65;
    const nb = small ? 0 : Math.max(2, Math.min(5, Math.round(LH / 0.22)));
    for (let i = 0; i < nb; i++) {
      const by = cyy + (nb === 1 ? 0 : (i / (nb - 1) - 0.5) * LH * 0.7);
      cy(bolts, M(C.chrome), rb, rb, ext + 0.006 + (split ? 0.03 : 0), lx0 + LW + ext / 2 - 0.003 - (split ? 0.015 : 0), by, proud - td / 2, 0, 0, LZ, 12);
    }
    if (grade === "strong") for (const sy of [-1, 1]) for (const fx of [-0.25, 0.25]) {
      cy(door, M(C.chrome), rb, rb, ext + 0.006, cx + fx * LW, cyy + sy * (LH / 2 + ext / 2 - 0.003), proud - td / 2, 0, 0, 0, 12);
    }
    // ---- the hardware on the face
    works.face = PF;
    const keyLock = function (kx, ky, z) {
      works.key = { x: kx, y: ky, z: z + 0.008 };
      cy(door, M(C.chrome), 0.013, 0.0145, 0.006, kx, ky, z + 0.003, LZ, 0, 0, 16);
      bx(door, M(C.black), 0.0028, 0.011, 0.002, kx, ky, z + 0.0065);
    };
    if (small) {
      keyLock(cx + LW * 0.3, cyy, PF);
      bx(door, M(C.chromeD), Math.min(0.07, LW * 0.3), 0.012, 0.008, cx - LW * 0.15, cyy, PF + 0.004);   // the pull
      works.pull = { x: cx - LW * 0.15, y: cyy, z: PF + 0.012 };
    } else if (grade === "wall") {
      // a keypad: plate, display, twelve keys; a lever below it
      const kx = cx, ky = cyy + LH * 0.14;
      bx(door, M(C.pad), 0.075, 0.105, 0.012, kx, ky, PF + 0.006);
      bx(door, M(C.lcd), 0.055, 0.016, 0.002, kx, ky + 0.033, PF + 0.0125);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) bx(door, M(C.keys), 0.015, 0.011, 0.004, kx + (c - 1) * 0.021, ky + 0.01 - r * 0.0165, PF + 0.013);
      const hx = cx - 0.03, hy = cyy - LH * 0.2;
      cy(door, M(C.chromeD), 0.026, 0.028, 0.006, hx, hy, PF + 0.003, LZ, 0, 0, 18);
      const H = split ? new THREE.Group() : door, ox = split ? 0 : hx, oy = split ? 0 : hy, oz = split ? 0 : PF;
      cy(H, M(C.chrome), 0.016, 0.018, 0.026, ox, oy, oz + 0.016, LZ, 0, 0, 14);
      bx(H, M(C.chrome), 0.09, 0.016, 0.014, ox + 0.045, oy, oz + 0.028);
      shl(H, M(C.chrome), 0.011, ox + 0.09, oy, oz + 0.028);
      works.pad = { x: kx, y: ky + 0.01, z: PF + 0.016, px: 0.021, py: 0.0165 };
      works.handle = { x: hx, y: hy, z: PF, L: 0.075, n: 1, a0: 0, turn: -1.05, g: split ? H : null };
    } else {
      // THE COMBINATION DIAL: a bevelled chrome ring with its index mark, the
      // black dial with its graduations, the knurled knob
      const R = Math.max(0.03, Math.min(0.045, LW * 0.075));
      const dx = cx, dy = cyy + LH * 0.16;
      cy(door, M(C.chrome), R * 1.3, R * 1.44, 0.008, dx, dy, PF + 0.004, LZ, 0, 0, 32);
      bx(door, M(C.tick), 0.003, 0.012, 0.002, dx, dy + R * 1.37, PF + 0.0085);
      works.dial = { x: dx, y: dy, z: PF + 0.008, r: R };
      if (!split) cy(door, M(C.black), R, R * 1.04, 0.014, dx, dy, PF + 0.015, LZ, 0, 0, 32);
      const nT = split ? 0 : mob ? 25 : 50;
      for (let i = 0; i < nT; i++) {
        const a = i / nT * TAU, long = i % 5 === 0, len = long ? R * 0.2 : R * 0.11;
        const rr = R - 0.002 - len / 2;
        bx(door, M(C.tick), 0.0016, len, 0.001, dx + Math.sin(a) * rr, dy + Math.cos(a) * rr, PF + 0.0225, 0, 0, -a);
      }
      if (!split) {
        cy(door, M(C.black), R * 0.46, R * 0.52, 0.022, dx, dy, PF + 0.033, LZ, 0, 0, 20);
        cy(door, M(0x101114), R * 0.5, R * 0.5, 0.014, dx, dy, PF + 0.03, LZ, 0, 0, 10);     // the knurl's flats
        cy(door, M(C.chrome), R * 0.16, R * 0.16, 0.002, dx, dy, PF + 0.0445, LZ, 0, 0, 12);
      }
      // THE HANDLE: a boss plate, a hub, three spokes (five on a strongbox)
      // with ball ends, right of the dial and below it
      const hx = cx + Math.min(LW * 0.26, 0.2), hy = dy - Math.max(0.1, LH * 0.15);
      const Ls = Math.max(0.06, Math.min(0.11, LW * 0.14)), nS = grade === "strong" ? 5 : 3;
      cy(door, M(C.chromeD), 0.034, 0.037, 0.006, hx, hy, PF + 0.003, LZ, 0, 0, 20);
      const H = split ? new THREE.Group() : door, ox = split ? 0 : hx, oy = split ? 0 : hy, oz = split ? 0 : PF;
      cy(H, M(C.chrome), 0.021, 0.024, 0.032, ox, oy, oz + 0.016, LZ, 0, 0, 16);
      for (let i = 0; i < nS; i++) {
        const a = -Math.PI / 2 + i * TAU / nS;
        cy(H, M(C.chrome), 0.0065, 0.0065, Ls, ox + Math.cos(a) * Ls / 2, oy + Math.sin(a) * Ls / 2, oz + 0.03, 0, 0, a - Math.PI / 2, 10);
        shl(H, M(C.chrome), 0.013, ox + Math.cos(a) * Ls, oy + Math.sin(a) * Ls, oz + 0.03);
      }
      works.handle = { x: hx, y: hy, z: PF, L: Ls, n: nS, a0: -Math.PI / 2 + TAU / nS, turn: -1.25, g: split ? H : null };
      if (grade !== "floor" || LW > 0.4) keyLock(cx - Math.min(LW * 0.26, 0.2), hy, PF);
    }
    return { body: body, door: door, bolts: split && nb ? bolts : null, works: works, t: t, td: td, zc: zc };
  }
  // BAKED for the callers that place safes by the hundred (CBZ.citySafe):
  // the body and the door, one vertex-coloured geometry each, cached per size.
  const SAFE_BAKED = new Map();
  CBZ.safeParts = function (spec) {
    spec = spec || {};
    const w = spec.w || 0.62, h = spec.h || 0.8, d = spec.d || 0.62, grade = spec.grade || "floor";
    const key = w + "," + h + "," + d + "," + grade + (CBZ.isMobileDevice ? "m" : "") + (spec.split ? "s" : "");
    let e = SAFE_BAKED.get(key);
    if (!e) {
      const P = buildSafeParts(w, h, d, grade, !!spec.split), H = P.works.handle;
      e = { body: spec.split ? null : bakeGroup(P.body), door: bakeGroup(P.door), t: P.t, td: P.td, zc: P.zc, works: P.works,
        bolts: P.bolts ? bakeGroup(P.bolts) : null, handle: H && H.g ? bakeGroup(H.g) : null };
      if (H) H.g = null;
      if (!e.door || !e.body && !spec.split) return null;
      SAFE_BAKED.set(key, e);
    }
    return { body: e.body, door: e.door, bolts: e.bolts, handle: e.handle, works: e.works, mat: vcMat(), t: e.t, td: e.td, zc: e.zc };
  };

  // ============================================================
  //  2. THE TONE KIT — itemicons.js already solved "what colour is this
  //  thing", including the per-species pelt tint and the flesh ladder. It is
  //  read, never re-derived: two tables that disagree about what a boar is
  //  would put a brown hide in the bag and a grey one on the pavement.
  // ============================================================
  const DEFAULT_TONE = [0xb59a72, 0x8a6a3a, 0x5c4a2c];
  function kitFor(name, row) {
    let t = null;
    if (CBZ.itemTone) { try { t = CBZ.itemTone(name, row); } catch (e) { t = null; } }
    if (!t || t.length < 3) t = DEFAULT_TONE;
    const A = t[0], D = t[1], F = t[2];
    return {
      A: A, D: D, F: F,
      mA: M(A), mD: M(D), mF: M(F),
      mL: M(lt(A, 0.30)), mS: M(dk(A, 0.62)),        // base lit / base shaded
      mDL: M(lt(D, 0.28)), mDS: M(dk(D, 0.62)),      // accent lit / shaded
      m: M, lt: lt, dk: dk,
      // the same three tones as they should LOOK (sRGB in, linear out): the
      // rebuilt models colour through these, so a navy hoodie is navy and a
      // gold chain is gold, not the lifted pastel M() makes of an sRGB hex
      sA: S(A), sD: S(D), sF: S(F), sAL: S(lt(A, 0.22)), sAS: S(dk(A, 0.7)), sDS: S(dk(D, 0.7)),
    };
  }

  // ============================================================
  //  3. THE ROSTER. One builder per KIND — `CBZ.itemKind`'s whole vocabulary,
  //  which is what makes `assetless` structurally 0 instead of aspirationally
  //  0. A kind may serve a hundred names; a name never gets its own row.
  // ============================================================
  // Folded stock uses the same cut and palette as its full-size form.
  function foldedSuit(g, C, cut) {
    const cloth = S(cut.body), shirt = S(cut.shirt || 0xf4f2e9);
    const tie = S(cut.tie || 0x151419), satin = cut.tux ? S(cut.lapelCss || 0x25242d) : C.sAL;
    const button = S(0x231f20);
    put(g, gRRect(0.238, 0.262, 0.012, 0.046), cloth, 0, 0, 0);
    const front = (id, pts, y, mat) => put(g, gFlat(id, pts, 0.003), mat, 0, y, 0);
    front("dressShirt", [[-0.062,-0.122],[0.062,-0.122],[0,0.043]], 0.046, shirt);
    if (cut.vest) front("vest", [[-0.049,-0.097],[0,-0.018],[0.049,-0.097],[0.019,0.065],[-0.019,0.065]],
      0.049, cut.vest === true ? C.sAS : S(cut.vest));
    if (cut.tux) {
      for (const s of [-1,1]) front("bow"+s,[[0,-0.098],[s*0.035,-0.114],[s*0.035,-0.074],[0,-0.089]],0.052,tie);
      bx(g,tie,0.018,0.008,0.024,0,0.056,-0.093);
    } else {
      front("neckTie", [[-0.014,-0.118],[0.014,-0.118],[0.008,-0.097],[0.014,0.04],[0,0.053],[-0.014,0.04],[-0.008,-0.097]],0.049,tie);
    }
    for (const s of [-1,1]) {
      const peak = cut.lapel === "peak";
      front("notch"+s+peak, [[s*0.043,-0.12],[s*0.074,-0.098],[s*0.056,-0.085],
        [s*0.079,peak?-0.102:-0.078],[s*0.008,0.06],[0,0.048]],0.052,satin);
      bx(g, C.sAS, 0.048, 0.012, 0.195, s*0.09, 0.052, 0.023, 0, -s*0.032, 0);
      if (/chalk|pinstripe|glen|windowpane/.test(cut.pattern)) {
        for (let i = 0; i < 3; i++) bx(g, C.sAL, 0.002, 0.001, 0.186, s*(0.076+i*0.014), 0.0585, 0.023, 0, -s*0.032, 0);
      }
      if (cut.db || s === -1) for (let i = 0; i < 2; i++)
        cy(g, button, 0.006, 0.006, 0.004, s*(cut.db ? 0.029 : 0.009), 0.048, 0.072+i*0.034,0,0,0,8);
    }
    if (cut.square) bx(g, shirt, 0.036, 0.003, 0.014, 0.089, 0.060, -0.023,0,0.1,0);
  }

  /* THE GUN KIT (weapons/appearances/sidearm.js) for the hand tools here: cut
     profiles, turned parts, screw heads. Its forward is -Z, so a tool drawn on
     it goes in a group turned about to this file's +Z. null without the kit. */
  function toolCtx() {
    return TOOL_CTX || (TOOL_CTX = { THREE: THREE, mat: { black: M(0x080a0c) }, display: true, box: function (parent, w, h, d, m, x, y, z, rx, ry, rz) { return put(parent, gBox(w, h, d), m, x, y, z, rx, ry, rz); } });
  }
  function toolKit() { return CBZ.gunKit ? CBZ.gunKit(toolCtx()) : null; }
  function lerpAt(L, v) { for (let i = 1; i < L.length; i++) if (v <= L[i][0]) { const t = (v - L[i - 1][0]) / (L[i][0] - L[i - 1][0]); return L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t; } return L[L.length - 1][1]; }
  function about(g) { const t = new THREE.Group(); t.rotation.y = Math.PI; g.add(t); return t; }

  const BUILD = {

    // A LEG OF IT: the haunch tapering to the shank, the bone out of the end, and the sawn face at the near end: fat round two
    // muscles round the marrow bone.
    meat: function (g, C) {
      const bone = S(BONE), fat = S(0xf0ddc4), lean = S(0xa03a3a), leanD = S(0x7e262b), R = [0.066, 0.074, 0.076, 0.071, 0.060, 0.046, 0.034, 0.027, 0.023, 0.012];
      const at = function (u, v) { const a = u * TAU, r = along(R, v) * (1 + 0.025 * Math.sin(a * 3 + v * 7)); return [Math.cos(a) * r * 0.92, 0.066 - 0.028 * v + Math.sin(a) * r * 0.86, -0.105 + v * 0.215]; };
      put(g, gSkin("haunch", 20, 14, at), C.sA, 0, 0, 0);
      // the fat over the back of it: a rounded sheet a couple of millimetres thick, its rim turned down into the meat
      put(g, gSkin("haunchFat", 28, 7, function (u, v) {
        const a = u * TAU, r = Math.min(1, (1 - v) * 1.08) * (1 + 0.09 * Math.sin(a * 2 + 0.6) + 0.05 * Math.sin(a * 5)), V = 0.36 + 0.31 * r * Math.sin(a), q = at(0.26 + 0.17 * r * Math.cos(a), V), e = v < 0.01 ? 0.94 : v < 0.16 ? 1.036 : 1.052, c = 0.066 - 0.028 * V;
        return [q[0] * e, c + (q[1] - c) * e, q[2]];
      }), fat, 0, 0, 0);
      const face = function (m, r, z, x, y, k) { const c = cy(g, m, r, r, 0.004, x || 0, 0.066 + (y || 0), z, LZ, 0, 0, 20); c.scale.set(0.92 * (k || 1), 1, 0.86); };
      face(fat, 0.0655, -0.1055); face(lean, 0.044, -0.1070, 0.013, 0.004, 1.02); face(leanD, 0.020, -0.1072, -0.041, -0.010, 0.8); face(bone, 0.0115, -0.1086, -0.010, 0.012); face(S(0xb4574a), 0.0065, -0.1096, -0.010, 0.012);
      put(g, gSkin("shankBone", 12, 10, function (u, v) { const a = u * TAU, r = along([0.0105, 0.010, 0.0095, 0.0105, 0.0155, 0.0175, 0.013, 0.0001], v) * (v > 0.5 ? 1 + 0.18 * Math.cos(2 * a) : 1); return [Math.cos(a) * r, 0.038 + Math.sin(a) * r, 0.100 + v * 0.078]; }), bone, 0, 0, 0);
    },
    // A SIDE OF FISH or a boned slab: thick at the head end and thin at the tail, the skin under it, the fat lying through it in chevrons.
    fillet: function (g, C) {
      const out = [[-0.050, -0.112], [0.010, -0.120], [0.056, -0.098], [0.066, -0.040], [0.058, 0.030], [0.036, 0.092], [0.006, 0.128], [-0.018, 0.112], [-0.044, 0.050], [-0.060, -0.030]];
      const W = function (z) { return along([0.050, 0.061, 0.062, 0.055, 0.044, 0.028, 0.012], (z + 0.115) / 0.24); };
      put(g, gCut("filletSkin", out, 0.005, 0.0015), C.sAS, 0, 0, 0); put(g, gCut("filletFlesh", out, 0.026, 0.0085), C.sA, 0, 0.003, 0);
      for (let i = 0; i < 9; i++) {
        const z = -0.098 + i * 0.024, w = W(z) * 0.86;
        tb(g, C.sAL, "filletLine" + i, [[-w, 0.0250, z - 0.016], [-w * 0.45, 0.0288, z - 0.002], [0, 0.0290, z + 0.004], [w * 0.45, 0.0288, z - 0.002], [w, 0.0250, z - 0.016]], 0.0009, 10);
      }
    },
    // A FISH on its belly, nose at +Z: a body deep behind the gills and drawn to the tail root, the pale belly, the gill cover, the ringed
    // eye, a forked tail and the back, belly and side fins, thin and standing up and down as they do.
    fish: function (g, C) {
      const H = [0.006, 0.036, 0.056, 0.070, 0.074, 0.070, 0.060, 0.045, 0.031, 0.022, 0.019], yc = 0.046, skin = function (k, u0, u1) { return function (u, v) { const a = (u0 + (u1 - u0) * u) * TAU, h = along(H, v) / 2 * k, y = Math.sin(a); return [-Math.cos(a) * h * 0.60, yc + (y > 0 ? y * h : y * h * 1.06), 0.165 - 0.290 * v]; }; };
      put(g, gSkin("fishBody", 18, 20, skin(1, 0, 1)), C.sA, 0, 0, 0); put(g, gSkin("fishBelly", 10, 16, skin(1.012, 0.565, 0.935)), C.sAL, 0, 0, 0);
      const fin = function (key, pts, x, y, z, rz) { put(g, gCut(key, pts, 0.0022, 0.0006, 24), C.sAS, x + 0.0011, y, z, 0, 0, rz == null ? LZ : rz); };
      fin("fishTail", [[0.004, 0.004], [0.030, -0.030], [0.060, -0.062], [0.040, -0.054], [0.010, -0.034], [0, -0.030], [-0.010, -0.034], [-0.040, -0.054], [-0.060, -0.062], [-0.030, -0.030], [-0.004, 0.004]], 0, yc, -0.120);
      fin("fishBack", [[-0.004, 0.050], [0.026, 0.028], [0.022, -0.006], [0.010, -0.044], [-0.004, -0.050], [-0.006, 0]], 0, yc + 0.036, 0.000);
      fin("fishKeel", [[0.004, 0.018], [-0.018, -0.006], [-0.014, -0.020], [0.004, -0.018]], 0, yc - 0.029, -0.052);
      for (const s of [-1, 1]) {
        fin("fishSide", [[0, 0.010], [-0.010, -0.012], [-0.012, -0.036], [-0.002, -0.034], [0.004, -0.008]], s * 0.0235, yc - 0.008, 0.066, LZ + s * 0.45);
        tb(g, C.sAS, "fishGill" + s, [[s * 0.0125, yc + 0.026, 0.094], [s * 0.0215, yc + 0.010, 0.083], [s * 0.0215, yc - 0.008, 0.083], [s * 0.0120, yc - 0.026, 0.096]], 0.0011, 10);
        const e = cy(g, S(0xd8c88a), 0.0068, 0.0068, 0.003, s * 0.0120, yc + 0.010, 0.128, 0, 0, LZ, 14); e.rotation.set(0, -s * 0.28, LZ);
        const q = cy(g, S(0x0c0e10), 0.0040, 0.0040, 0.0045, s * 0.0122, yc + 0.010, 0.128, 0, 0, LZ, 12); q.rotation.set(0, -s * 0.28, LZ);
      }
      tb(g, C.sAS, "fishMouth", [[-0.0085, yc - 0.006, 0.145], [-0.004, yc - 0.0035, 0.1605], [0, yc - 0.003, 0.1660], [0.004, yc - 0.0035, 0.1605], [0.0085, yc - 0.006, 0.145]], 0.0011, 10);
    },
    // A HIDE rolled up fur out and tied twice: you see the turns of it at the ends, pale skin between the fur.
    pelt: function (g, C) {
      const L = 0.25, turns = 2.6, th = 0.0075, R = function (t) { return 0.016 + 0.069 * t; }, roll = function (off) {
        return function (u, v) { const t = u, a = t * turns * TAU + 2.2, n = off > 0 ? 0.0022 * Math.sin(t * 61 + v * 23) + 0.0018 * Math.sin(v * 47 - t * 19) : 0, r = R(t) + off * th * Math.min(1, (1 - t) * 14 + 0.15) + n; return [Math.cos(a) * r, 0.086 + Math.sin(a) * r, (v - 0.5) * 2 * L * (1 + 0.012 * Math.sin(t * 40))]; };
      };
      put(g, gSkin("peltFur", 60, 8, roll(0.5)), C.sA, 0, 0, 0);
      put(g, gSkin("peltSkin", 60, 1, function (u, v) { return roll(-0.5)(1 - u, v); }), C.sAL, 0, 0, 0);
      for (const e of [0, 1]) put(g, gSkin("peltEnd" + e, 60, 1, function (u, v) { return roll(e ? 0.5 - v : v - 0.5)(u, e); }), C.sAL, 0, 0, 0);
      const hide = S(LEATH);
      for (const z of [-0.13, 0.135]) {
        put(g, gTor(0.0915, 0.0045, 24), hide, 0, 0.086, z); put(g, gTor(0.0915, 0.0045, 24), hide, 0, 0.086, z + 0.010);
        sh(g, hide, 0.010, 0.030, 0.174, z + 0.005, 1.2, 0.8, 1);
        tb(g, hide, "peltTie" + z, [[0.030, 0.176, z + 0.005], [0.052, 0.182, z + 0.022], [0.078, 0.158, z + 0.030]], 0.0030, 10); tb(g, hide, "peltTieB" + z, [[0.030, 0.176, z + 0.005], [0.046, 0.186, z - 0.014], [0.070, 0.170, z - 0.026]], 0.0030, 10);
      }
    },
    // A FEATHER: the bare quill, down at the foot of it, one narrow vane and one broad, split here and there, the tip dark.
    feather: function (g, C) {
      const vane = [[0, 0.150], [0.012, 0.126], [0.019, 0.080], [0.0215, 0.040], [0.0160, 0.030], [0.0205, 0.022], [0.0190, -0.020], [0.0135, -0.048], [0.004, -0.066], [-0.004, -0.064], [-0.0100, -0.040], [-0.0118, 0.010], [-0.0080, 0.016], [-0.0120, 0.026], [-0.0120, 0.078], [-0.007, 0.126]];
      put(g, gCut("featherVane", vane, 0.0010, 0, 48), C.sA, 0, 0.0022, 0);
      put(g, gCut("featherTip", [[0, 0.1505], [0.0125, 0.126], [0.0196, 0.082], [0.008, 0.092], [0, 0.084], [-0.006, 0.090], [-0.0124, 0.080], [-0.0074, 0.126]], 0.0014, 0, 32), C.sAS, 0, 0.0020, 0);
      put(g, gCut("featherDown", [[0.002, -0.050], [0.014, -0.060], [0.008, -0.072], [0.011, -0.086], [0, -0.092], [-0.009, -0.082], [-0.006, -0.070], [-0.011, -0.058]], 0.0016, 0, 24), C.sAL, 0, 0.0018, 0);
      tb(g, S(0xe9e0cc), "quill", [[0.0010, 0.0032, 0.140], [0, 0.0036, 0.060], [0, 0.0036, -0.040], [-0.0020, 0.0030, -0.130]], 0.0015, 16);
    },
    // A DORSAL FIN standing on its cut root: swept back, thick at the front edge and drawn to nothing behind.
    fin: function (g, C) {
      const at = function (u, v) { const a = u * TAU, z0 = 0.085 - 0.125 * Math.pow(v, 1.35), c = 0.158 * Math.pow(Math.max(0, 1 - v), 0.62) + 0.012 * (1 - v), q = Math.cos(a), t = 0.0125 * (1 - 0.72 * v) * Math.pow((q + 1) / 2, 0.45) * (v < 1 ? 1 : 0); return [Math.sin(a) * t, 0.012 + 0.185 * v, z0 - c / 2 + q * c / 2]; };
      put(g, gSkin("dorsal", 20, 14, at), C.sA, 0, 0, 0);
      put(g, gSkin("dorsalRoot", 20, 3, function (u, v) { const q = at(u, 0); return [q[0] * (1.5 - v * 0.42), 0.014 * v, q[2] * (1.04 - v * 0.03)]; }), C.sAS, 0, 0, 0);
      put(g, gSkin("dorsalCut", 20, 1, function (u, v) { const q = at(1 - u, 0); return [q[0] * 1.5 * (1 - v), 0.0004, 0.004 + (q[2] * 1.04 - 0.004) * (1 - v)]; }), S(0xd98a80), 0, 0, 0);
    },
    // A TOOTH standing on its root: the rough root, the collar, the crown curving to its point.
    tooth: function (g, C) {
      const at = function (r) { return function (u, v) { const a = u * TAU, q = r(v); return [Math.sin(a) * q[1], q[0], 0.050 * Math.pow(q[0] / 0.12, 2) + Math.cos(a) * q[1] * 0.82]; }; };
      put(g, gSkin("toothRoot", 14, 8, at(function (v) { return [0.052 * v, along([0.0001, 0.014, 0.017, 0.0195, 0.0205, 0.0200], v)]; })), C.sA, 0, 0, -0.012);
      put(g, gSkin("toothCrown", 14, 12, at(function (v) { return [0.044 + 0.076 * v, along([0.0205, 0.0212, 0.0188, 0.0150, 0.0104, 0.0055, 0.0004], v)]; })), C.sAL, 0, 0, -0.012);
    },
    bone: function (g, C) {
      const m = M(BONE), s = M(dk(BONE, 0.80));
      cy(g, m, 0.019, 0.019, 0.235, 0, 0.030, 0, LZ);
      sh(g, m, 0.030, 0.021, 0.030, 0.118); sh(g, s, 0.028, -0.021, 0.030, 0.118);
      sh(g, m, 0.030, 0.021, 0.030, -0.118); sh(g, s, 0.028, -0.021, 0.030, -0.118);
    },

    // ---- food you buy ----------------------------------------------------
    // A BURGER, 10 cm across: the domed sesame crown, cheese melting over
    // the patty's edge, lettuce and a tomato slice, the heel, on its paper.
    meal: function (g) {
      const bun = S(0xc98a45), bunL = S(0xe2ad6a), heel = S(0xd9a05a), patty = S(0x5a3020), pattyL = S(0x7a4430),
            leaf = S(0x6aa84f), tom = S(0xc8362a), chz = S(0xf0b632), seed = S(0xf6ecd4), paper = S(0xf2ede0);
      bx(g, paper, 0.150, 0.0012, 0.150, 0, 0.0006, 0, 0, 0.3, 0);
      cy(g, heel, 0.050, 0.046, 0.020, 0, 0.011, 0, 0, 0, 0, 18);
      cy(g, leaf, 0.056, 0.056, 0.005, 0, 0.0235, 0, 0, 0, 0, 10);
      cy(g, tom, 0.044, 0.044, 0.006, 0, 0.029, 0, 0, 0, 0, 16);
      cy(g, patty, 0.053, 0.053, 0.017, 0, 0.0405, 0, 0, 0, 0, 18);
      cy(g, pattyL, 0.0535, 0.0535, 0.003, 0, 0.0475, 0, 0, 0, 0, 18);
      bx(g, chz, 0.088, 0.003, 0.088, 0, 0.0505, 0, 0, 0.42, 0);
      for (let i = 0; i < 4; i++) bx(g, chz, 0.014, 0.012, 0.004, Math.cos(i * 1.57 + 0.42) * 0.060, 0.046, Math.sin(i * 1.57 + 0.42) * 0.060, 0, -(i * 1.57 + 0.42), 0.0);
      la(g, bun, "crown", [[0.0001, 0.052], [0.050, 0.052], [0.054, 0.058], [0.052, 0.072], [0.042, 0.087], [0.024, 0.096], [0.0001, 0.099]], 0, 0, 0, 18);
      sh(g, bunL, 0.030, -0.012, 0.086, -0.010, 1, 0.38, 1);
      for (let i = 0; i < 9; i++) {
        const a2 = i * 2.4, r = 0.010 + (i % 3) * 0.012;
        bx(g, seed, 0.0055, 0.0018, 0.0028, Math.cos(a2) * r, 0.0975 - r * r * 1.2, Math.sin(a2) * r, 0, a2, 0);
      }
    },
    // A SLICE in its own triangle, apex at the origin: the crust lip, the
    // cheese, the pepperoni.
    pizza: function (g) {
      const crust = S(0xd29a52), crustL = S(0xe6b876), chz = S(0xf2c64a), pep = S(0xb2302a), basil = S(0x4f8a32);
      wg(g, crust, 0.170, 0.010, -0.44, 0.88, 0, 0.005, 0);
      wg(g, chz, 0.150, 0.004, -0.42, 0.84, 0, 0.012, 0);
      const lip = cy(g, crustL, 0.012, 0.012, 0.150, 0, 0.012, 0.162, 0, 0, Math.PI / 2, 10); lip.scale.set(1, 1, 0.9);
      const at = [[0.030, 0.075], [-0.030, 0.092], [0.004, 0.128], [0.040, 0.124], [-0.040, 0.128]];
      for (let i = 0; i < at.length; i++) cy(g, pep, 0.016, 0.016, 0.003, at[i][0], 0.0155, at[i][1], 0, 0, 0, 12);
      bx(g, basil, 0.010, 0.002, 0.006, -0.010, 0.0156, 0.100, 0, 0.7, 0);
    },
    // FRIES in the red carton, the fold-over back and the fries standing up.
    fries: function (g) {
      const box = S(0xc8262a), boxD = S(0x9a1c20), fry = S(0xe6b84a), fryD = S(0xcf9a32), print = S(0xf0c43a);
      cy(g, box, 0.050, 0.034, 0.105, 0, 0.0525, 0, 0, Math.PI / 4, 0, 4);
      bx(g, boxD, 0.048, 0.040, 0.004, 0, 0.122, -0.032, -0.18, 0, 0);       // the taller back
      bx(g, print, 0.034, 0.024, 0.002, 0, 0.060, 0.0305, -0.155, 0, 0);
      const at = [[-0.020, 0.010, 0.12], [0.014, -0.012, -0.10], [0.002, 0.020, 0.04], [0.026, 0.012, -0.16],
                  [-0.026, -0.016, 0.18], [-0.008, -0.004, -0.05], [0.018, 0.004, 0.08], [-0.014, 0.022, -0.14], [0.008, -0.020, 0.15]];
      for (let i = 0; i < at.length; i++) bx(g, i % 3 ? fry : fryD, 0.010, 0.085, 0.010, at[i][0], 0.112 + (i % 4) * 0.008, at[i][1], at[i][2], 0, at[i][2] * 0.6);
    },
    // A FOUNTAIN DRINK: the waxed cup, its print band, the domed lid and the
    // straw through it.
    drink: function (g, C) {
      cy(g, C.mA, 0.044, 0.032, 0.150, 0, 0.075, 0, 0, 0, 0, 16);
      cy(g, C.mD, 0.0435, 0.0375, 0.050, 0, 0.068, 0, 0, 0, 0, 16);          // printed band
      cy(g, M(OFFWHITE), 0.0465, 0.0465, 0.006, 0, 0.152, 0, 0, 0, 0, 16);   // the rim
      la(g, M(0xdfe5ea), "domeLid", [[0.046, 0.155], [0.040, 0.168], [0.020, 0.174], [0.0001, 0.175]], 0, 0, 0, 16);
      cy(g, C.mDS, 0.0040, 0.0040, 0.105, 0.012, 0.205, 0, 0, 0, 0.22, 8);
    },
    // A SLICED LOAF in its bag, 27 cm: the pan loaf with its crown over the sides and the slices showing, the printed band round the
    // middle, the bag drawn to a neck and tied.
    bread: function (g) {
      const crust = S(0xb8783c), band = S(0xf4f1e8), blue = S(0x2a5ca8), yel = S(0xf0c43a), tie = S(0x2f8f3a), bag = S(0xe4e0d6);
      const loaf = function (a, k) { const c = Math.cos(a), q = Math.sin(a); return [sp(c, 0.5) * (0.050 + 0.007 * Math.max(0, q)) * k, 0.050 + (q > 0 ? 0.062 * Math.pow(q, 0.75) : -0.050 * Math.pow(-q, 0.4)) * k]; };
      put(g, gSkin("loaf", 28, 60, function (u, v) { const e = Math.min(v, 1 - v) * 0.24, k = e < 0.012 ? Math.sqrt(Math.max(0, 1 - Math.pow(1 - e / 0.012, 2))) * 0.12 + 0.88 : 1, end = v === 0 || v === 1 ? 0 : 1, q = loaf(u * TAU, end * k * (1 - 0.022 * Math.pow(Math.abs(Math.sin(v * 15 * Math.PI)), 0.35) + 0.018)); return [q[0], q[1], -0.105 + v * 0.24]; }), crust, 0, 0, 0);
      const wrap = function (key, m, z0, z1, k) { put(g, gSkin("loafWrap" + key, 28, 1, function (u, v) { const q = loaf(u * TAU, k); return [q[0], q[1], z0 + v * (z1 - z0)]; }), m, 0, 0, 0); };
      wrap("A", band, -0.020, 0.080, 1.022); wrap("B", blue, 0.002, 0.058, 1.032); wrap("C", yel, -0.012, -0.006, 1.030); wrap("D", yel, 0.066, 0.072, 1.030);
      const oval = cy(g, band, 0.030, 0.030, 0.002, 0, 0.1138, 0.030, 0, 0, 0, 24); oval.scale.set(1, 1, 0.68);
      put(g, gSkin("loafNeck", 28, 10, function (u, v) { const a = u * TAU, q = loaf(a, along([0.36, 0.075, 0.060, 0.30, 0.70, 0.95, 1.005], v)), n = 1 + 0.10 * (1 - v) * Math.sin(a * 7); return [q[0] * n, 0.050 + (q[1] - 0.050) * n, -0.168 + v * 0.070]; }), bag, 0, 0, 0);
      cy(g, tie, 0.0068, 0.0068, 0.005, 0, 0.052, -0.147, LZ, 0, 0, 12); bx(g, tie, 0.030, 0.0050, 0.0010, 0.014, 0.055, -0.147, 0, 0, 0.3);
    },
    // A CAN OF BEANS: the steel can with its rolled beads and seamed rims, the
    // paper label wrapped round it, the picture of the beans on the front.
    can: function (g) {
      const steel = S(0xb4bcc4), steelD = S(0x8a929c), label = S(0xe8dcc0), red = S(0xb8322a), bean = S(0xb8642a), beanD = S(0x8a4418);
      la(g, steel, "foodcan", [[0.0001, 0.002], [0.034, 0.0], [0.0375, 0.004], [0.036, 0.008], [0.036, 0.104], [0.0375, 0.108], [0.034, 0.111], [0.0001, 0.109]], 0, 0, 0, 14);
      for (const y of [0.020, 0.092]) bd(g, steelD, 0.0362, 0.004, y, 14);
      bd(g, label, 0.0364, 0.064, 0.056, 14);
      bd(g, red, 0.0366, 0.016, 0.080, 14);
      const pic = cy(g, beanD, 0.020, 0.020, 0.0014, 0, 0.050, 0.0362, LZ, 0, 0, 12); pic.scale.set(1.15, 1, 0.75);
      for (let i = 0; i < 5; i++) cy(g, bean, 0.0055, 0.0055, 0.002, -0.012 + i * 0.006, 0.049 + (i % 2) * 0.006, 0.0372, LZ, 0, 0, 7).scale.set(1, 1, 0.7);
    },
    // PRODUCE. An apple is an apple: the lathe gives it the shoulders and the
    // dimple a sphere cannot, then the stalk and one leaf. Any other crop the
    // catalog registers keeps the same round body in its own tint.
    produce: function (g, C, name) {
      const apple = !name || /apple/i.test(String(name));
      const skin = apple ? S(0xc42a2a) : C.mA, blush = apple ? S(0xe2a03a) : C.mL;
      la(g, skin, "apple", [[0.0001, 0.006], [0.016, 0.0], [0.031, 0.010], [0.040, 0.030], [0.041, 0.050], [0.036, 0.066], [0.024, 0.077], [0.010, 0.076], [0.004, 0.070], [0.0001, 0.069]], 0, 0, 0, 12);
      const bl = shl(g, blush, 0.020, 0.022, 0.050, 0.020, 0.6, 1, 0.6); bl.scale.set(0.45, 0.8, 0.45);
      cy(g, S(0x5a3a1e), 0.0022, 0.0028, 0.022, 0.002, 0.080, 0, 0.18, 0, 0.22, 6);
      bx(g, S(0x4f8a32), 0.024, 0.0025, 0.012, 0.014, 0.084, 0.004, 0, 0.5, 0.35);
    },

    // ---- product ---------------------------------------------------------
    // Product is packaged the way product is actually packaged, and the NAME
    // picks the package: weed is a zip baggie of buds, crystal is a baggie
    // of shards, everything else (coke, heroin, "brick") is a kilo brick in
    // layered brown packing tape with a crew's stamp. The old one-size white
    // slab with a tape cross read as a bar of soap.
    drug: function (g, C, name) {
      const n = String(name || "").toLowerCase();
      if (/weed|kush|bud|marijuana|cannabis|ganja|joint|haze/.test(n)) {
        // a quarter-ounce zip bag lying flat, the buds pushing it up
        zipBag(g, 0.100, 0.130, 0.012, S(0x3b62a8));
        const T = [S(0x5e7a2e), S(0x72903a), S(0x4c6426)], hair = S(0xb4763a);
        const at = [[-0.024, -0.034, 1.0, 0], [0.020, -0.010, 0.95, 1], [-0.014, 0.022, 0.9, 2], [0.027, -0.044, 0.75, 2], [0.026, 0.034, 0.72, 0], [-0.034, -0.004, 0.62, 1]];
        for (let i = 0; i < at.length; i++) {
          const b = new THREE.Group(); b.position.set(at[i][0], 0.008, at[i][1]); b.rotation.set(0.2 * i, 1.3 * i, 0.1); b.scale.setScalar(at[i][2]); g.add(b);
          put(b, gSkin("bud" + i % 2, 13, 9, function (u, v) { const a = u * TAU, f = v * Math.PI, r = Math.sin(f) * 0.0125 * (1 + 0.20 * Math.sin(a * 5 + v * 16 + i % 2 * 2) + 0.12 * Math.sin(a * 3 - v * 27)); return [Math.cos(a) * r, Math.sin(a) * r * 0.85, -Math.cos(f) * 0.021]; }), T[at[i][3]], 0, 0, 0);
          for (let k = 0; k < 3; k++) sh(b, hair, 0.0017, (k - 1) * 0.006, 0.0105, (k - 1) * 0.009 + 0.002, 1, 0.8, 2.2);
        }
        return;
      }
      if (/meth|crystal|\bice\b|shard|crank/.test(n)) {
        zipBag(g, 0.070, 0.090, 0.007, S(0xb03a32));
        const ice = [S(0xe8f2f7), S(0xbfdcea), S(0xd4e8f2)];
        for (let i = 0; i < 13; i++) {
          const a = i * 2.39996, r = 0.0068 * Math.sqrt(i), o = put(g, G("shard", function () { const q = new THREE.CylinderGeometry(0.0032, 0.0044, 0.018, 5, 1).toNonIndexed(); q.computeVertexNormals(); return q; }), ice[i % 3], Math.cos(a) * r, 0.0085 + (i % 3) * 0.0022, -0.006 + Math.sin(a) * r * 1.2);
          o.rotation.set(LZ + (i % 3 - 1) * 0.3, 0, i * 1.7); o.scale.set(1, 0.6 + (i % 4) * 0.22, 0.7 + (i % 2) * 0.4);
        }
        return;
      }
      // A GRAM BAG: a small zip bag, the powder heaped in it, a little of it out on the table.
      if (/^powder$|gram|baggie|eight ?ball/.test(n)) {
        const pd = S(0xf3f4f6), heap = function (key, w, h, l, x, z) { put(g, gSkin("heap" + key, 16, 6, function (u, v) { const a = u * TAU, r = Math.cos(v * Math.PI / 2) * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 7)); return [Math.sin(a) * w * r, h * Math.pow(Math.sin(v * Math.PI / 2), 1.5), Math.cos(a) * l * r]; }), pd, x, 0.0024, z); };
        zipBag(g, 0.050, 0.062, 0.003, S(0xb03a32)); heap("In", 0.019, 0.0062, 0.021, 0, -0.005); heap("Out", 0.007, 0.0026, 0.010, 0.040, -0.014);
        for (let i = 0; i < 6; i++) sh(g, pd, 0.0012, 0.030 + (i % 3) * 0.007, 0.0008, 0.002 + i * 0.004, 1, 0.5, 1);
        return;
      }
      // THE KILO BRICK, 12 x 4.8 x 19 cm: pressed, wound in tan packing tape in overlapping turns, the crew's stamp pressed into the face.
      const tape = S(0xb99a62), tapeD = S(0xa4854f), tapeL = S(0xcdb483), stamp = S(0x7c2420);
      put(g, gPuck(0.118, 0.188, 0.0415, 0.007, 0.0050), tape, 0, 0.0045, 0);      // (each turn lies 1.5 mm over the one under it: at half a millimetre they flickered through each other across a room)
      const turn = function (m, d, k, z, ry) { put(g, gPuck(0.118 + k * 0.003, d, 0.0415 + k * 0.003, 0.0015, 0.0046), m, 0, 0.0045 - k * 0.0015, z, 0, ry, 0); };
      turn(tapeD, 0.050, 1, -0.058, 0.05); turn(tapeL, 0.048, 2, -0.018, -0.07); turn(tapeD, 0.048, 1, 0.024, 0.04); turn(tapeL, 0.046, 2, 0.062, -0.05);
      put(g, gPuck(0.046, 0.1915, 0.0505, 0.0015, 0.0046), tape, 0.026, 0, 0, 0, 0.03, 0);
      const ring = cy(g, stamp, 0.019, 0.019, 0.0045, -0.024, 0.0483, -0.004, 0, 0, 0, 24); ring.rotation.y = 0.3; cy(g, tapeL, 0.0150, 0.0150, 0.0050, -0.024, 0.0495, -0.004, 0, 0, 0, 20);
      put(g, gFlat("kiloStar", star(5, 0.0128, 0.0055), 0.0008), stamp, -0.024, 0.0523, -0.004, 0, 0.3, 0);
    },
    // A PILL BOTTLE: the amber pharmacy vial, the white push-and-turn cap
    // with its grip ribs, the printed label, two tablets spilled beside it.
    pill: function (g) {
      const amber = S(0xc0701e), amberL = S(0xdc9440), cap = S(0xf2f0ea), capD = S(0xcfcfca), label = S(0xf6f4ee), ink = S(0x2a64b0), tab = S(0xf4f4f0);
      la(g, amber, "vial", [[0.0001, 0.0], [0.024, 0.0], [0.026, 0.004], [0.026, 0.066], [0.0245, 0.070], [0.0001, 0.070]], 0, 0, 0, 16);
      bd(g, label, 0.0264, 0.040, 0.034, 16);
      bd(g, ink, 0.0266, 0.006, 0.048, 16);
      cy(g, cap, 0.0285, 0.0285, 0.016, 0, 0.078, 0, 0, 0, 0, 18);
      for (let i = 0; i < 18; i++) { const a2 = i * TAU / 18; bx(g, capD, 0.002, 0.012, 0.003, Math.cos(a2) * 0.0287, 0.078, Math.sin(a2) * 0.0287, 0, -a2, 0); }
      const h = cy(g, amberL, 0.008, 0.008, 0.050, -0.010, 0.040, 0.0262, LZ, 0, 0, 8); h.scale.set(0.3, 1, 1);   // the highlight
      cy(g, tab, 0.0055, 0.0055, 0.004, 0.040, 0.002, 0.018, 0, 0, 0, 12);
      cy(g, tab, 0.0055, 0.0055, 0.004, 0.050, 0.002, -0.006, 0.2, 0, 0.1, 12);
    },

    // ---- arms ------------------------------------------------------------
    // REUSED: the exact model the player and every armed NPC carries.
    // buildActorWeapon ships a HAND-MOUNT transform (rot pi/2, pi — the barrel
    // lying along a forearm); the appearance underneath is authored along the
    // ground plane with its barrel down -Z, which is this file's long-axis
    // convention already. Unmount it and it is a gun on a table.
    gun: function (g, C, name, row) {
      let model = null;
      const id = (row && row.gun) || name || "sidearm";
      if (CBZ.buildActorWeapon) { try { model = CBZ.buildActorWeapon(id); } catch (e) { model = null; } }
      if (!model) {
        bx(g, M(IRON), 0.055, 0.048, 0.240, 0, 0.088, -0.070);
        bx(g, M(DARK), 0.048, 0.105, 0.055, 0, 0.040, 0.040, -0.20, 0, 0);
        cy(g, M(DARK), 0.010, 0.010, 0.090, 0, 0.100, -0.215, LZ);
        return;
      }
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      // REAL-DIMENSION SIZING (weapons/weapon-scale.js): pavement drops are
      // world space, so the world scalar applies directly. The compact-class
      // READ boost inside the module is the same "a pistol on a pavement is
      // missed" rule the old 1.2 nudge encoded; that nudge stays as the
      // module-absent fallback.
      model.scale.setScalar(
        (CBZ.weaponWorldScale && CBZ.weaponWorldScale(model.userData.weaponId || id)) ||
        (model.userData && model.userData.weaponSlot === "pistol" ? 1.2 : 1.0)
      );
      g.add(model);
      // seat it on its own lowest point so a dropped gun lies ON the ground
      const b = new THREE.Box3().setFromObject(model);
      if (isFinite(b.min.y)) model.position.y = -b.min.y;
    },
    // what is swung lies here as it is held: weapons/appearances/handtools.js
    melee: function (g, C, name) { const T = CBZ.handTools; if (T) g.add(T.lying(T.of(name))); },
    // AN AMMO CAN: the olive steel .50-cal can, the hinged lid with its
    // latch, the folding handle, the yellow stencil. 28 x 18 x 10 cm.
    ammo: function (g) {
      const od = S(0x4b5234), odD = S(0x363b25), odL = S(0x5f6842), sten = S(0xd8c24a), black = S(0x1a1b1c);
      const L = 0.280, H = 0.170, W = 0.100;
      bx(g, od, W, H - 0.022, L, 0, (H - 0.022) / 2, 0);
      bx(g, odL, W + 0.004, 0.022, L + 0.004, 0, H - 0.011, 0);                        // the lid
      bx(g, odD, W + 0.005, 0.004, L + 0.005, 0, H - 0.022, 0);                        // the gasket line
      bx(g, odD, 0.030, 0.060, 0.012, 0, H - 0.030, L / 2 + 0.006);                    // the latch
      for (const z of [-0.06, 0.06]) bx(g, black, 0.010, 0.012, 0.012, 0, H + 0.004, z); // the handle hinges
      bx(g, black, 0.012, 0.010, 0.130, 0, H + 0.012, 0);                             // the handle
      bx(g, sten, 0.0008, 0.016, 0.150, W / 2 + 0.0005, 0.090, 0);                     // the stencil
      bx(g, sten, 0.0008, 0.010, 0.090, W / 2 + 0.0005, 0.062, -0.030);
      for (const z of [-L / 2 + 0.03, L / 2 - 0.03]) bx(g, odD, W + 0.003, 0.010, 0.010, 0, 0.040, z);   // the pressed ribs
    },
    grenade: function (g) { if (CBZ.grenadeMesh) { const f = CBZ.grenadeMesh(THREE); f.position.y = 0.032; g.add(f); } },
    mine: function (g) {
      const unit = CBZ.buildProximityMine(THREE);
      unit.position.y = unit.userData.thick / 2;
      g.add(unit);
    },
    bomb: function (g) { if (CBZ.buildC4Brick) { const b = CBZ.buildC4Brick(THREE), q = new THREE.Box3().setFromObject(b); b.position.y -= q.min.y; g.add(b); } },

    // ---- kit -------------------------------------------------------------
    // A ROLL OF GAUZE lying on its side: the wound cloth, the cardboard core
    // showing at both ends, and the loose end unrolled across the table.
    bandage: function (g) {
      const gauze = S(0xf2f0ea), gauzeD = S(0xd9d6cc), core = S(0xb08a55), wrap = S(0x3a7ac8);
      cy(g, gauze, 0.046, 0.046, 0.072, 0, 0.046, 0, 0, 0, -LZ, 20);              // the roll
      put(g, gBand(0.0475, 0.0475, 0.010, 20), gauzeD, 0.018, 0.046, 0, 0, 0, -LZ);   // an outer turn, a shade darker
      cy(g, core, 0.017, 0.017, 0.0745, 0, 0.046, 0, 0, 0, -LZ, 12);              // the core
      put(g, gBand(0.0472, 0.0472, 0.016, 20), wrap, -0.020, 0.046, 0, 0, 0, -LZ);     // the paper band it came in
      bx(g, gauze, 0.068, 0.003, 0.098, 0, 0.0015, 0.070);                        // the loose end, flat on the table
      bx(g, gauzeD, 0.068, 0.004, 0.012, 0, 0.003, 0.118);                        // its frayed edge
    },
    // A MEDKIT: the hard white trauma case, the red lid band and cross, two
    // latches and the carry handle. 26 x 17 x 9 cm.
    medkit: function (g) {
      const white = S(0xf2f2ee), whiteD = S(0xcfd2d4), red = S(0xc8262e), black = S(0x1c1d20), grey = S(0x8d939b);
      const L = 0.260, W = 0.170, H = 0.090;
      put(g, gRRect(W, L, 0.018, H - 0.024), white, 0, 0, 0);
      put(g, gRRect(W + 0.003, L + 0.003, 0.019, 0.024), red, 0, H - 0.024, 0);         // the lid
      put(g, gRRect(W - 0.008, L - 0.008, 0.014, 0.0012), white, 0, H, 0);
      bx(g, red, 0.060, 0.0014, 0.018, 0, H + 0.0012, 0);                               // the cross on the lid
      bx(g, red, 0.018, 0.0014, 0.060, 0, H + 0.0012, 0);
      bx(g, whiteD, W + 0.002, 0.004, L + 0.002, 0, H - 0.026, 0);                      // the seam
      for (const z of [-0.07, 0.07]) bx(g, grey, 0.006, 0.030, 0.022, W / 2 + 0.003, H - 0.028, z);   // the latches
      bx(g, black, 0.006, 0.016, 0.090, -W / 2 - 0.006, H - 0.040, 0);                  // the handle on the far side
      for (const z of [-0.05, 0.05]) bx(g, black, 0.010, 0.012, 0.010, -W / 2 - 0.002, H - 0.040, z);
    },
    // A PLATE CARRIER laid on its back: the bag cut to the plate's shoulders and neck, rows of webbing, three magazine pouches under
    // their flaps, a flat pouch above, the padded shoulder straps folded over and the side wings spread.
    armor: function (g) {
      const cloth = S(0x6b5a40), clothD = S(0x54472f), web = S(0x463c29), buckle = S(0x1c1d20), T = 0.044;
      const wing = [[0, -0.062], [0.080, -0.050], [0.112, -0.030], [0.112, 0.030], [0.080, 0.050], [0, 0.062]];
      for (const s of [-1, 1]) { const w = put(g, gCut("carrierWing", wing, 0.016, 0.005, 30), cloth, s * 0.115, 0.002, 0.075, 0, s < 0 ? Math.PI : 0, 0); for (const z of [-0.026, 0, 0.026]) bx(g, web, 0.080, 0.0022, 0.013, s * 0.176, 0.0185, 0.075 + z); w.castShadow = true; }
      put(g, gCut("carrier", [[-0.118, 0.166], [0, 0.172], [0.118, 0.166], [0.134, 0.140], [0.136, 0.040], [0.128, -0.050], [0.100, -0.110], [0.082, -0.160], [0.052, -0.162], [0.030, -0.140], [0, -0.132], [-0.030, -0.140], [-0.052, -0.162], [-0.082, -0.160], [-0.100, -0.110], [-0.128, -0.050], [-0.136, 0.040], [-0.134, 0.140]], T, 0.012, 54), cloth, 0, 0, 0);
      for (let r = 0; r < 3; r++) bx(g, web, 0.214 - r * 0.004, 0.0022, 0.013, 0, T + 0.0008, 0.008 - r * 0.026);
      put(g, gPuck(0.130, 0.066, 0.016, 0.006, 0.0040), clothD, 0, T - 0.001, -0.076); bx(g, web, 0.128, 0.0016, 0.004, 0, T + 0.0152, -0.098); put(g, gPuck(0.060, 0.026, 0.0024, 0.002, 0.0006), S(0x2c2a22), 0, T + 0.0144, -0.072);
      for (let i = -1; i <= 1; i++) {
        put(g, gPuck(0.076, 0.128, 0.034, 0.010, 0.0060), clothD, i * 0.082, T - 0.001, 0.092); put(g, gPuck(0.078, 0.046, 0.0050, 0.008, 0.0018), web, i * 0.082, T + 0.0315, 0.050);
        bx(g, web, 0.024, 0.0024, 0.052, i * 0.082, T + 0.0345, 0.084); put(g, gPuck(0.030, 0.018, 0.0050, 0.003, 0.0012), buckle, i * 0.082, T + 0.0345, 0.080);
      }
      for (const s of [-1, 1]) {
        put(g, gStrap("carrierStrap", [[-0.140, T - 0.004], [-0.176, T + 0.004], [-0.200, T + 0.022], [-0.190, T + 0.040], [-0.150, T + 0.040], [-0.090, T + 0.026], [-0.052, T + 0.018]], 0.052, 0.013), clothD, s * 0.066, 0, 0);
        put(g, gPuck(0.044, 0.022, 0.0070, 0.003, 0.0015), buckle, s * 0.066, T + 0.0190, -0.050); bx(g, web, 0.024, 0.0020, 0.070, s * 0.066, T + 0.0110, -0.018);
      }
    },
    // A COMBINATION WRENCH lying flat: open jaws cocked 15 degrees at one end, a
    // twelve-point ring at the other, the shank between them forged with a groove
    tool: function (g, C) {
      const K = toolKit(), s = M(STEEL);
      if (!K || PHONE) {
        bx(g, s, 0.018, 0.008, 0.190, 0, 0.004, 0); to(g, s, 0.0145, 0.0042, 0, 0.0042, -0.106, LZ, 0, 0);
        bx(g, s, 0.044, 0.0084, 0.022, 0, 0.0042, 0.092, 0, -0.26, 0); for (const e of [-1, 1]) bx(g, s, 0.013, 0.0084, 0.030, e * 0.0150 - 0.0056, 0.0042, 0.1130 + e * 0.004, 0, -0.26, 0);
        return;
      }
      const R = 0.0265, w = 0.0105, tilt = -0.26, cy0 = 0.100, sh = 0.0088, rr = 0.0185, ry0 = -0.106, out = [], at = function (u, v) { return [u * Math.cos(tilt) - v * Math.sin(tilt), cy0 + u * Math.sin(tilt) + v * Math.cos(tilt)]; };
      const a0 = Math.asin(w / R), join = Math.asin(sh / R), rj = Math.asin(sh / rr);
      const arc = function (cx, cy, r, from, to, n) { for (let i = 0; i <= n; i++) { const a = from + (to - from) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
      arc(0, cy0, R, Math.PI / 2 - a0 + tilt, -Math.PI / 2 + join, 9);
      out.push([sh, cy0 - R - 0.012]); arc(0, ry0, rr, Math.PI / 2 - rj, -1.5 * Math.PI + rj, 18); out.push([-sh, cy0 - R - 0.012]);
      arc(0, cy0, R, -Math.PI / 2 - join, -1.5 * Math.PI + a0 + tilt, 9);
      out.push(at(-w, 0.004), at(-w * 0.62, -0.0075), at(w * 0.62, -0.0075), at(w, 0.004));
      const ring = []; for (let i = 0; i < 24; i++) { const a = -i / 24 * Math.PI * 2, r = i % 2 ? 0.0102 : 0.0114; ring.push([Math.cos(a) * r, ry0 + Math.sin(a) * r]); }
      K.prof(g, "tool.wrench", out, 0.0084, K.fin("honed"), { axis: "z", bevel: 0.0014, holes: [ring], rx: Math.PI / 2, y: 0.0042 });
      K.prof(g, "tool.groove", [[-0.0042, -0.070], [0.0042, -0.070], [0.0042, 0.052], [0, 0.058], [-0.0042, 0.052]], 0.0087, K.fin("parker"), { axis: "z", bevel: 0, rx: Math.PI / 2, y: 0.0042 });
    },
    // the very shield he holds (entities/riotshield.js), stood for a hand
    shield: function (g, kit, name) { const RS = CBZ.riotShield; if (RS) { const o = RS.model(/ballistic/i.test(name || "") ? "ballistic" : "clear", { word: "POLICE", seed: 5 }); o.position.y = 0.46; g.add(o); } },
    // the very board he rides (city/snowboard.js)
    board: function (g) { const b = CBZ.createSnowboard && CBZ.createSnowboard(); if (b) g.add(b); },
    crowbar: function (g) { if (CBZ.handTools) g.add(CBZ.handTools.lying("crowbar")); },
    pick: function (g, C) {                                   // a lockpick fold
      bx(g, M(LEATH), 0.076, 0.011, 0.112, 0, 0.006, 0);
      bx(g, M(dk(LEATH, 0.72)), 0.078, 0.004, 0.030, 0, 0.013, -0.040);
      const s = M(lt(STEEL, 0.30));
      for (let i = -1; i <= 1; i++) {
        bx(g, s, 0.0035, 0.0022, 0.130, i * 0.020, 0.014, 0.020);
        bx(g, s, 0.0035, 0.0022, 0.014, i * 0.020, 0.014, 0.088, 0, i * 0.5, 0);
      }
    },
    // A KEY IS A BUNCH OF KEYS ON A RING, lying flat: a steel split ring, two
    // cut keys fanned off it (a brass one and a nickel one, bow + blade +
    // bitting notches), and a leather fob. The old one was a rod through a
    // doughnut hovering 3 mm under its own origin.
    key: function (g, C) {
      const ringM = M(0x9aa2aa), nickel = M(0xb9bec4), leather = M(0x4a2f1e);
      to(g, ringM, 0.014, 0.0014, 0, 0.0016, 0, LZ, 0, 0);            // the split ring, flat
      const keyAt = [[C.mA, 0.35], [nickel, -0.55]];
      for (let k = 0; k < keyAt.length; k++) {
        const kg = new THREE.Group();
        kg.rotation.y = keyAt[k][1];
        g.add(kg);
        const m = keyAt[k][0];
        cy(kg, m, 0.012, 0.012, 0.0022, 0, 0.0011, 0.024);              // the bow
        cy(kg, M(DARK), 0.0032, 0.0032, 0.0024, 0, 0.0012, 0.017);       // the hole the ring runs through
        bx(kg, m, 0.0085, 0.0020, 0.046, 0, 0.0010, 0.058);             // the blade
        bx(kg, m, 0.0100, 0.0022, 0.004, 0, 0.0011, 0.036);             // the shoulder
        for (let i = 0; i < 4; i++) {
          bx(kg, m, 0.0030, 0.0020, 0.0045, 0.0055, 0.0010, 0.044 + i * 0.009 + (i % 2) * 0.002);  // bitting teeth
        }
      }
      // the leather fob hanging off the other side of the ring
      bx(g, leather, 0.020, 0.0035, 0.050, 0, 0.00175, -0.042, 0, 0.12, 0);
      cy(g, M(BRASS), 0.0045, 0.0045, 0.004, 0.0015, 0.002, -0.020);    // its rivet/snap
    },
    // A KEYCARD: a CR80 card (85.6 x 54 mm, rounded corners) face-up, the
    // issuer's colour stripe across the top, a head-and-shoulders PHOTO, two
    // printed lines, the gold contact chip — clipped to a badge reel with a
    // short wrist cord. Every one of those is a thing a real access card has;
    // together they are what make it read as "somebody's pass" and not "a
    // white tile".
    keycard: function (g, C) {
      const white = M(0xf1f1ec), stripe = C.mD, stripeD = C.mF;
      const skin = M(0xc49a74), hair = M(0x2e241e), shirt = M(0x3d4a5c), photoBg = M(0xb9c4cf);
      const ink = M(0x5a6068), chip = M(0xc9a44a), chipD = M(0x8a6c22);
      const T = 0.0012;                                                   // card thickness (a real one is 0.76 mm)
      put(g, gRRect(0.054, 0.0856, 0.003, T), white, 0, 0, 0);
      bx(g, stripe, 0.0536, 0.0004, 0.017, 0, T + 0.0002, 0.0336);        // issuer stripe across the top
      bx(g, photoBg, 0.019, 0.0004, 0.024, -0.0135, T + 0.0002, 0.0060);  // photo
      bx(g, shirt, 0.017, 0.0003, 0.007, -0.0135, T + 0.0005, -0.0020);
      bx(g, skin, 0.008, 0.0003, 0.010, -0.0135, T + 0.0005, 0.0065);
      bx(g, hair, 0.009, 0.0003, 0.004, -0.0135, T + 0.0006, 0.0128);
      bx(g, ink, 0.020, 0.0003, 0.0025, 0.012, T + 0.0002, 0.0100);        // name line
      bx(g, ink, 0.014, 0.0003, 0.0020, 0.009, T + 0.0002, 0.0050);        // title line
      bx(g, stripeD, 0.040, 0.0003, 0.0030, 0, T + 0.0002, -0.0330);       // number band at the foot
      bx(g, chip, 0.0110, 0.0005, 0.0090, 0.0125, T + 0.0002, -0.0110);    // the contact chip
      bx(g, chipD, 0.0110, 0.0002, 0.0008, 0.0125, T + 0.0005, -0.0110);
      bx(g, chipD, 0.0008, 0.0002, 0.0090, 0.0125, T + 0.0005, -0.0110);
      bx(g, M(0x6b7078), 0.010, 0.0004, 0.0025, 0, T + 0.0002, 0.0395);   // the slot punched for the clip
      // badge-reel strap + clip, and the cord that goes round a wrist
      bx(g, M(0x8e969e), 0.007, 0.0012, 0.018, 0, 0.0006, 0.0500);
      bx(g, M(STEEL), 0.012, 0.0030, 0.014, 0, 0.0015, 0.0620);
      const loop = to(g, stripeD, 0.0095, 0.0014, 0, 0.0014, 0.0850, LZ, 0, 0);
      loop.scale.set(1, 2.0, 1);
    },
    // MOVED here out of city/inventory.js's buildChestMesh — SAME dimensions
    // and SAME palette, so a placed chest is byte-identical to the one that
    // has been standing in saved worlds, and the bag now shows that exact box.
    // A WOODEN STORAGE TRUNK, same 1.0 x 0.8 x 0.8 footprint the saved chests
    // were placed with: planked sides (the plank seams are what say wood), a
    // slightly proud lid, steel corner bands, rope side handles and a hasp
    // with a padlock. It was three boxes with an emissive lift and a GLOWING
    // gold latch — a treasure chest out of a platformer.
    chest: function (g) {
      const wood = M(0x5e3f24), woodL = M(0x6d4a2b), seam = M(0x3a2614), steel = M(0x3a3e44),
            steelL = M(0x6b7178), rope = M(0x9a8660), brass = M(0xa88a3e);
      bx(g, wood, 1.0, 0.6, 0.8, 0, 0.30, 0);
      for (const y of [0.15, 0.30, 0.45]) {                          // plank seams, all four faces
        bx(g, seam, 1.004, 0.008, 0.804, 0, y, 0);
      }
      bx(g, woodL, 1.04, 0.19, 0.84, 0, 0.705, 0);                    // the lid
      bx(g, seam, 1.044, 0.008, 0.844, 0, 0.705, 0);                  // lid plank seam
      bx(g, steel, 1.05, 0.03, 0.85, 0, 0.615, 0);                    // lid rim band
      bx(g, steel, 1.01, 0.04, 0.81, 0, 0.03, 0);                     // base band
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {          // steel corner bands
        bx(g, steel, 0.06, 0.62, 0.012, sx * 0.475, 0.31, sz * 0.404);
        bx(g, steel, 0.012, 0.62, 0.06, sx * 0.504, 0.31, sz * 0.375);
      }
      for (const sx of [-1, 1]) {                                    // rope handles in cleats
        bx(g, steelL, 0.02, 0.05, 0.05, sx * 0.51, 0.46, -0.10);
        bx(g, steelL, 0.02, 0.05, 0.05, sx * 0.51, 0.46, 0.10);
        cy(g, rope, 0.012, 0.012, 0.22, sx * 0.525, 0.43, 0, LZ);
      }
      bx(g, steel, 0.10, 0.16, 0.012, 0, 0.60, 0.426);               // the hasp
      to(g, steelL, 0.022, 0.006, 0, 0.50, 0.440, 0, 0, 0);           // padlock shackle
      bx(g, brass, 0.05, 0.045, 0.022, 0, 0.47, 0.442);               // padlock body
    },

    // ---- materials -------------------------------------------------------
    wood: function (g, C) {
      cy(g, C.mA, 0.075, 0.075, 0.400, 0, 0.075, 0, LZ);
      cy(g, C.mD, 0.072, 0.072, 0.010, 0, 0.075, 0.204, LZ);  // end grain
      cy(g, C.mD, 0.072, 0.072, 0.010, 0, 0.075, -0.204, LZ);
      cy(g, C.mS, 0.052, 0.052, 0.300, 0.112, 0.052, -0.030, LZ);
      cy(g, C.mD, 0.050, 0.050, 0.010, 0.112, 0.052, 0.124, LZ);
    },
    stone: function (g, C) {
      const a = put(g, gDod(0.105), C.mA, 0, 0.082, 0);
      a.scale.set(1.00, 0.78, 1.20); a.rotation.set(0.30, 0.85, 0.12);
      const b = put(g, gDod(0.062), C.mS, 0.086, 0.048, -0.058);
      b.scale.set(1.00, 0.78, 1.00); b.rotation.set(0.90, 0.40, 1.10);
      const c = put(g, gDod(0.038), C.mL, -0.074, 0.030, 0.062);
      c.scale.set(1.00, 0.78, 1.00); c.rotation.set(0.20, 1.60, 0.50);
    },
    // SCRAP: a torn piece of corrugated sheet, a length of pipe with its collar, a gear, a bolt with its nut run up it.
    scrap: function (g, C) {
      const rust = S(0x7a4a30), iron = S(0x5c626a), ironL = S(0x8c949d), W = []; for (let i = 0; i <= 28; i++) W.push([-0.090 + i * 0.0064, 0.018 + Math.sin(i * 0.9) * 0.006 + i * 0.0010]);
      put(g, gStrap("scrapSheet", W, 0.130, 0.0024), C.sA, 0, 0, 0, 0, 0.5, 0);
      const p = new THREE.Group(); p.position.set(-0.020, 0.062, 0.010); p.rotation.set(0.10, -0.6, 0); g.add(p);
      cy(p, ironL, 0.0125, 0.0125, 0.200, 0, 0, 0, LZ, 0, 0, 14); cy(p, S(0x14161a), 0.0095, 0.0095, 0.2006, 0, 0, 0, LZ, 0, 0, 12); cy(p, iron, 0.0165, 0.0165, 0.026, 0, 0, 0.082, LZ, 0, 0, 8);
      const T = []; for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, r = (i % 4) < 2 ? 0.036 : 0.030; T.push([Math.cos(a) * r, Math.sin(a) * r]); }
      const w = new THREE.Group(); w.position.set(0.046, 0.034, 0.046); w.rotation.set(0.30, 0, -0.24); g.add(w);
      put(w, gFlat("scrapGear", T, 0.012), iron, 0, 0, 0); cy(w, ironL, 0.016, 0.016, 0.018, 0, 0.006, 0, 0, 0, 0, 16); cy(w, S(0x14161a), 0.0085, 0.0085, 0.0186, 0, 0.006, 0, 0, 0, 0, 12);
      const b = new THREE.Group(); b.position.set(0.030, 0.008, -0.074); b.rotation.set(0, 1.0, 0); g.add(b);
      cy(b, rust, 0.0050, 0.0050, 0.060, 0, 0, 0, LZ, 0, 0, 10); cy(b, rust, 0.0095, 0.0095, 0.0070, 0, 0, -0.031, LZ, 0, 0, 6); cy(b, iron, 0.0092, 0.0092, 0.0065, 0, 0, 0.014, LZ, 0, 0, 6);
    },

    // ---- money & shine ---------------------------------------------------
    // A VAULT BRICK: three columns of nine strapped $10,000 stacks, the way a
    // cash centre shelves money ($270,000, 20.1 x 11.3 x 15.6 cm). Every stack
    // is its own 100 notes under its own printed band, a few millimetres off
    // true from the one under it (counted money is stacked by hand), so the
    // sides show sheet edges, strap after strap, and the top shows three
    // printed notes. It was one paper block with grey lines drawn round it.
    cashbrick: function (g) {
      const cols = 3, layers = 9, P = 0.0126, tb = 0.0114, gap = 0.001, m = MA(BILL.tint);
      const body = gMoneyBox(BILL_W, tb, BILL_L, R_FACE, R_EDGE, R_EDGE);
      const strap = gMoneyBox(BILL_W + 0.0014, P, 0.038, R_STRAP, R_STRAPS, R_STRAPS, true);
      let q = 7;
      const j = function () { q = (q * 48271) % 2147483647; return q / 2147483647 - 0.5; };
      for (let c = 0; c < cols; c++) for (let l = 0; l < layers; l++) {
        const s = new THREE.Group();
        s.position.set((c - (cols - 1) / 2) * (BILL_W + gap) + j() * 0.0008, l * P, j() * 0.003);
        s.rotation.y = j() * 0.022;
        g.add(s);
        put(s, body, m, 0, 0.0006 + tb / 2, 0);
        put(s, strap, m, 0, P / 2, j() * 0.004);
      }
    },
    // A COLUMN OF STRAPPED STACKS as a counting table or a cashier's drawer
    // holds them: opts.n stacks (default 4) of 100 notes, one on another, each
    // a few millimetres off the one under it. Long side along Z.
    // (CBZ.storeFixtureKit absorbs it into its own "paper" finish.)
    cashstack: function (g, C, name, row, opts) {
      const n = Math.max(1, Math.min(12, (opts && opts.n) | 0 || 4)), P = 0.0126, tb = 0.0114, m = MA(BILL.tint);
      const body = gMoneyBox(BILL_W, tb, BILL_L, R_FACE, R_EDGE, R_EDGE);
      const strap = gMoneyBox(BILL_W + 0.0014, P, 0.038, R_STRAP, R_STRAPS, R_STRAPS, true);
      let q = 11 + n * 7;
      const j = function () { q = (q * 48271) % 2147483647; return q / 2147483647 - 0.5; };
      for (let l = 0; l < n; l++) {
        const s = new THREE.Group();
        s.position.set(j() * 0.002, l * P, j() * 0.004);
        s.rotation.y = j() * 0.05;
        g.add(s);
        put(s, body, m, 0, 0.0006 + tb / 2, 0);
        if (!(opts && opts.loose)) put(s, strap, m, 0, P / 2, j() * 0.006);   // opts.loose: a counter's hopper, unstrapped
      }
    },
    // ONE STRAPPED STACK: a hundred notes, 156 x 66 mm and 11 mm thick, the
    // paper strap across the middle, and one loose note slipped off the top.
    // (The old one was a 3 cm green brick — a stack of cash is THIN; the
    // thinness and the pale paper edges are what say money.)
    cash: function (g) {
      const h = billStack(g, 0, 0, 0, 0, 100, 0);
      looseBill(g, 0.010, h - 0.003, 0.012, 0.22);
    },
    // CASH ON THE GROUND, sized by what it is worth (opts.amount). A pocket's
    // worth is a folded wad of loose notes; a real take is banded stacks
    // spilled in a heap. Never a briefcase that appears from nowhere.
    cashpile: function (g, C, name, row, opts) {
      const amt = Math.max(1, (opts && opts.amount) || 100);
      if (amt < 400) {
        billFold(g, 0, 0, 0, 0.3);
        looseBill(g, 0.070, 0, -0.020, 1.1);
        if (amt >= 120) looseBill(g, -0.060, 0, 0.050, -0.6);
        return;
      }
      const n = Math.max(1, Math.min(10, Math.round(amt / 2000)));
      const LOW = [[0, 0, 0.10], [0.074, 0.020, -0.18], [-0.072, 0.028, 0.24], [0.018, 0.168, 1.46], [-0.030, -0.166, 1.62]];
      const TOP = [[0.034, 0.012, 0.52], [-0.036, 0.018, -0.36], [0.004, 0.092, 1.20], [0.010, -0.082, 1.78], [0.000, 0.000, 0.92]];
      const t = 0.011 + 0.0008;                 // one strapped stack's height (billStack)
      for (let i = 0; i < n; i++) {
        const top = i >= 5, p = top ? TOP[i - 5] : LOW[i];
        billStack(g, p[0], top ? t : 0, p[1], p[2], 100, amt >= 40000 ? 0 : 1);
      }
      if (n <= 3) { looseBill(g, 0.110, 0, 0.060, 0.8); looseBill(g, -0.100, 0, -0.080, -0.4); }
    },
    // THE MONEY BAG: a canvas holdall, 73 cm long, and how much is in it shows.
    // opts.fill 0..1 (canvas slumps and creases when it is empty, stands and
    // strains when it is full), opts.open (the zip run back, the lips parted, a
    // dark inside you look down into), opts.bare (open, but the money in it is
    // drawn by whoever is filling it: CBZ.moneyBagSlot), opts.folded (empty,
    // rolled up to be carried in), opts.worn (shut: "hung", both handles in one
    // fist; "slung", its strap on a shoulder: entities/carry.js draws that).
    // The old opts.state still reads.
    moneybag: function (g, C, name, row, opts) {
      const o = opts || {};
      const dyed = +o.dyed || 0;
      const base = o.canvas != null ? o.canvas : 0x364234;
      const canvas = M(base), trim = M(dk(base, 0.48)), strap = M(0x1b1d1f), leather = M(0x2d2118);
      const brass = M(0xc2a352), steel = M(0x7c838b), tape = M(0x16181a);
      if (o.folded) {
        // rolled round its own handles, the shoulder strap wound over it
        const rl = G("duffel_roll", function () {
          const geo = new THREE.CylinderGeometry(0.058, 0.062, 0.40, sg(18, 9), 5), P = geo.attributes.position;
          for (let i = 0; i < P.count; i++) {
            const x = P.getX(i), z = P.getZ(i), a = Math.atan2(z, x), y = P.getY(i), k = 1 + 0.05 * Math.sin(a * 5 + y * 30) + 0.03 * Math.sin(y * 52);
            P.setX(i, x * k * 1.18); P.setZ(i, z * k * 0.84);
          }
          geo.rotateX(Math.PI / 2); geo.computeVertexNormals();
          return geo;
        });
        put(g, rl, canvas, 0, 0.052, 0);
        for (const z of [-0.1, 0.09]) { const t = to(g, strap, 0.062, 0.008, 0, 0.052, z); t.scale.set(1.2, 0.86, 2.0); }
        tb(g, strap, "duf_roll_h", [[0.02, 0.10, -0.07], [0.035, 0.135, -0.02], [0.03, 0.135, 0.03], [0.01, 0.10, 0.075]], 0.009, 12);
        return;
      }
      const hung = o.worn === "hung", open = o.open != null ? !!o.open : o.state !== "closed" && !o.worn;
      const fill = o.fill != null ? Math.max(0, Math.min(1, +o.fill)) : o.state === "empty" ? 0 : 0.82;
      const S0 = CBZ.moneyBagShape(fill, open), key = fill.toFixed(2) + (open ? "o" : "z") + (dyed ? "d" + base.toString(16) + "_" + dyed : "");
      put(g, bagHull(S0, key, dyed && stain(base, dyed)), canvas, 0, 0, 0);
      g.userData.hold = { kg: 2 + 9 * fill, how: "sling", grip: [0, S0.H + (hung ? 0.125 : 0.105), 0], r: hung ? 0.0185 : 0.0155, up: [0, 1, 0], long: [0, 0, 1], box: [S0.W * 2, S0.H, 0.73], mid: [0, S0.H / 2, 0], plain: 1, soft: 1, rings: 0.75 };
      if (open) put(g, bagInside(S0, key), M(0x1f211f), 0, 0, 0);

      // the base: two skid rails and four studs (nobody sees it lie on them when he has it on him)
      if (!o.worn) bx(g, trim, 0.22, 0.010, 0.56, 0, 0.005, 0);
      if (!o.worn) for (const sx of [-0.082, 0.082]) {
        bx(g, strap, 0.022, 0.011, 0.52, sx, 0.0055, 0);
        for (const sz of [-0.21, 0.21]) cy(g, brass, 0.011, 0.013, 0.008, sx, 0.004, sz, 0, 0, 0, 8);
      }
      // the welt round each end panel
      for (const sz of [-0.336, 0.336]) {
        const pts = [];
        for (let j = 0; j <= 20; j++) { const p = bagPoint(S0, sz / 0.365, j / 20 * Math.PI * 2); pts.push([p.x * 1.015, p.y, sz]); }
        tb(g, trim, "duf_pipe_" + key + (sz > 0 ? "p" : "n"), pts, 0.0065, 22);
      }
      // the harness: webbing round the belly, box-stitched at the top
      const root = [];
      for (const sz of [-0.122, 0.122]) for (const sd of [1, -1]) {
        const pts = [], th0 = S0.open ? bagLip(S0, sz / 0.365) + 0.16 : 0.62;
        for (let k = 0; k <= 11; k++) {
          const th = th0 + k / 11 * (Math.PI - th0), p = bagPoint(S0, sz / 0.365, sd > 0 ? th : Math.PI * 2 - th);
          pts.push([p.x * 1.02 + sd * 0.002, Math.max(0.010, p.y + (k ? 0 : 0.003)), sz]);
        }
        wb(g, strap, "duf_web_" + key + sd + (sz > 0 ? "p" : "n"), pts, 0.036, 0.005, [0, 0, 1], null, 14);
        const t = pts[0];
        bx(g, leather, 0.012, 0.036, 0.036, t[0] - sd * 0.002, t[1] - 0.006, sz, 0, 0, -sd * 0.48);
        cy(g, brass, 0.0045, 0.0045, 0.008, t[0] + sd * 0.003, t[1] - 0.006, sz, 0, 0, Math.PI / 2, 6);
        root.push(t);
      }
      // the two handles: up over the zip when it is shut, fallen down the
      // flanks when it stands open
      for (const sd of [1, -1]) {
        const t = root[sd > 0 ? 0 : 1], y0 = t[1], x0 = t[0], H = S0.H;
        let pts, gx, gy;
        if (S0.open) {
          const p = bagPoint(S0, 0, sd > 0 ? 1.45 : Math.PI * 2 - 1.45), y1 = Math.max(0.05, y0 - 0.15 - 0.05 * fill);
          gx = p.x + sd * 0.028; gy = y1;
          pts = [[x0, y0, -0.122], [p.x + sd * 0.018, (y0 + y1) / 2 + 0.03, -0.105], [gx, y1 + 0.012, -0.055], [gx, y1, 0], [gx, y1 + 0.012, 0.055], [p.x + sd * 0.018, (y0 + y1) / 2 + 0.03, 0.105], [x0, y0, 0.122]];
        } else {
          const w = hung ? 0.016 : 0.052, x1 = x0 * (hung ? 0.72 : 1); gx = sd * (hung ? 0.0085 : 0.030); gy = H + (hung ? 0.125 : 0.105);
          pts = [[x0, y0, -0.122], [x1, y0 + 0.055, -0.108], [sd * w, gy - 0.028, -0.062], [gx, gy, 0], [sd * w, gy - 0.028, 0.062], [x1, y0 + 0.055, 0.108], [x0, y0, 0.122]];
        }
        wb(g, strap, "duf_h_" + key + (hung ? "h" : "") + sd, pts, 0.030, 0.007, null, [sd, S0.open ? 0.35 : 0.15, 0], 20);
        cy(g, leather, 0.0150, 0.0150, 0.105, gx, gy, 0, Math.PI / 2, 0, 0, 10);
        for (const rz of [-0.046, 0.046]) cy(g, brass, 0.0155, 0.0155, 0.005, gx, gy, rz, Math.PI / 2, 0, 0, 10);
      }
      // D-rings, clasps, the shoulder strap lying where it fell
      const yr = S0.H * 0.56;
      for (const sz of [-1, 1]) {
        bx(g, leather, 0.036, 0.044, 0.014, 0, yr, sz * 0.365);
        cy(g, brass, 0.005, 0.005, 0.012, 0, yr - 0.008, sz * 0.371, Math.PI / 2, 0, 0, 6);
        to(g, steel, 0.016, 0.0038, 0, yr + 0.004, sz * 0.378, 0, Math.PI / 2, 0);
        bx(g, steel, 0.012, 0.022, 0.016, 0.020, yr, sz * 0.376, 0, 0, 0.4);
      }
      const wide = S0.W * 1.03;
      if (hung) wb(g, strap, "duf_sh_" + key + "h", [
        [0.024, yr, -0.376], [wide * 0.62, yr * 0.50, -0.362], [wide + 0.012, yr * 0.05, -0.235], [wide + 0.018, -0.062, -0.050],
        [wide + 0.018, -0.066, 0.060], [wide + 0.012, yr * 0.05, 0.240], [wide * 0.62, yr * 0.50, 0.362], [0.024, yr, 0.376],
      ], 0.038, 0.005, null, [1, 0.12, 0], 26);
      else if (o.worn !== "slung") {
        wb(g, strap, "duf_sh_" + key, [
          [0.024, yr, -0.376], [wide * 0.72, yr * 0.62, -0.352], [wide + 0.022, 0.016, -0.215], [wide + 0.058, 0.006, -0.05],
          [wide + 0.040, 0.008, 0.110], [wide * 0.86, 0.022, 0.318], [wide * 0.42, yr * 0.7, 0.372], [0.024, yr, 0.376],
        ], 0.038, 0.005, null, [0.12, 1, 0], 26);
        bx(g, leather, 0.056, 0.016, 0.165, wide + 0.056, 0.012, 0.010, 0, 0.08, 0);
      }
      // the side pocket and the bank's tag
      {
        const p = bagPoint(S0, 0.03, Math.PI * 2 - 1.62), ph = Math.min(0.135, S0.H * 0.48), py = Math.max(ph / 2 + 0.02, S0.H * 0.46), lean = -0.06 - 0.25 * (1 - fill);
        bx(g, trim, 0.018, ph, 0.275, p.x + 0.004, py, 0.010, 0, 0, lean);
        bx(g, tape, 0.008, 0.010, 0.255, p.x - 0.005 - lean * -ph * 0.4, py + ph * 0.42, 0.010);
        bx(g, brass, 0.014, 0.012, 0.022, p.x - 0.008 - lean * -ph * 0.4, py + ph * 0.42, 0.110);
        if (o.flash !== false) {
          bx(g, strap, 0.008, 0.044, 0.098, p.x - 0.007, py, -0.020, 0, 0, lean);
          bx(g, M(o.flash != null ? o.flash : 0xc9a227), 0.009, 0.030, 0.084, p.x - 0.008, py, -0.020, 0, 0, lean);
          bx(g, M(0xebe5d5), 0.010, 0.010, 0.056, p.x - 0.009, py, -0.020, 0, 0, lean);
        }
      }
      // the zip
      if (!open) {
        const z1 = [], z2 = [];
        for (let i = 0; i <= 10; i++) { const s = (i / 10 * 2 - 1) * 0.80, y = bagPoint(S0, s, 0).y; z1.push([0, y + 0.001, s * 0.365]); z2.push([0, y + 0.0055, s * 0.365]); }
        tb(g, tape, "duf_zip_" + key, z1, 0.0085, 20);
        tb(g, brass, "duf_zipt_" + key, z2, 0.0036, 20);
        const y = bagPoint(S0, 0.62, 0).y;
        bx(g, brass, 0.018, 0.012, 0.024, 0, y + 0.009, 0.226);
        bx(g, leather, 0.010, 0.005, 0.036, 0.010, y + 0.011, 0.250, 0, 0.35, 0);
      } else {
        for (const sd of [1, -1]) {
          const a = [], b = [];
          for (let i = 0; i <= 14; i++) {
            const s = (i / 14 * 2 - 1) * BAG_MOUTH, th = bagLip(S0, s), p = bagPoint(S0, s, sd > 0 ? th : Math.PI * 2 - th);
            a.push([p.x - sd * 0.002, p.y + 0.002, s * 0.365]); b.push([p.x - sd * 0.007, p.y + 0.004, s * 0.365]);
          }
          tb(g, tape, "duf_lipt_" + key + sd, a, 0.0065, 24);
          tb(g, brass, "duf_lipz_" + key + sd, b, 0.0030, 24);
        }
        const y = bagPoint(S0, BAG_MOUTH, 0).y;
        bx(g, brass, 0.020, 0.014, 0.022, 0, y + 0.008, BAG_MOUTH * 0.365 + 0.006);
        bx(g, leather, 0.010, 0.005, 0.034, 0, y + 0.010, BAG_MOUTH * 0.365 + 0.032, 0.3, 0.2, 0);
        if (!o.bare && fill > 0) {
          // shown full on its own (a rack, a shop shelf): the top of the heap
          for (let i = 0; i < 18; i++) {
            CBZ.moneyBagSlot(fill, i, 18, _sm);
            const st = new THREE.Group(); st.position.setFromMatrixPosition(_sm); st.quaternion.setFromRotationMatrix(_sm); g.add(st);
            billStack(st, 0, 0, 0, 0, 100, 1, dyed ? BILL_DYED : null);
          }
        }
      }
      // by its handles: canvas with nothing in it hangs down at both its ends
      if (hung) {
        const drop = 0.018 + 0.165 * Math.pow(1 - fill, 1.5);
        warp(g, function (p) { const u = Math.max(0, Math.abs(p.z) - 0.10) / 0.265, d = drop * Math.pow(u, 1.5); p.y -= d; p.z -= Math.sign(p.z) * d * u * 0.42; });
      }
    },
    // TIED CANVAS BANK CASH SACK (~0.34 m wide, 0.44 m tall) — heavy unbleached
    // cotton duck treasury sack with gravity-settled base, cash-bundle lumps,
    // pleated cinched neck, ruffled canvas collar, twin hemp cord tie, stamped
    // bank stripe, and crimped lead security seal + wired inventory tag.
    banksack: function (g, C, name, row, opts) {
      const o = opts || {};
      const dyed = +o.dyed || 0;
      const base = o.canvas != null ? o.canvas : 0xc4b596;         // heavy natural cotton duck canvas
      const canvas = M(base);
      const stripe = M(o.flash != null ? o.flash : 0x22385c);      // muted bank treasury navy stripe
      const cord = M(0x6e4e2e);                                    // twisted hemp twine
      const lead = M(0x6e737a);                                    // crimped lead security seal
      const tagCol = M(0xf0ead8);                                  // cream manifest tag
      const ink = M(0x8e2c26);

      const sackGeo = G("banksack_hull" + (dyed ? "_d" + base.toString(16) + "_" + dyed : "") + "_" + sg(22, 10), function () {
        const red = dyed ? stain(base, dyed) : null;
        const NY = sg(22, 10), NT = sg(28, 12);
        const rings = [];
        const H = 0.43;
        for (let i = 0; i <= NY; i++) {
          const t = i / NY;                                        // 0 = base, 1 = top collar rim
          const y = t * H;
          // Weighted pear profile: flat wide base -> full lumpy belly -> tightly cinched neck -> flared ruffled collar
          let r;
          if (t < 0.06) r = 0.115 + (t / 0.06) * 0.050;
          else if (t < 0.42) r = 0.165 + 0.014 * Math.sin(((t - 0.06) / 0.36) * Math.PI);
          else if (t < 0.74) {
            const u = (t - 0.42) / 0.32;
            r = 0.165 * (1 - u * u * (3 - 2 * u)) + 0.042 * (u * u * (3 - 2 * u));
          } else {
            const u = (t - 0.74) / 0.26;
            r = 0.042 + 0.048 * Math.pow(u, 0.85);
          }
          const ring = [];
          for (let j = 0; j < NT; j++) {
            const th = (j / NT) * Math.PI * 2;
            // Irregular packed-bundle lumps in the belly + 7 gathering fabric pleats near the neck/collar
            const bellyEnv = Math.sin(Math.min(1, t / 0.65) * Math.PI);
            const lump = (0.008 * Math.sin(th * 3 + 0.7) + 0.006 * Math.cos(th * 2 - t * 6.0)) * bellyEnv;
            const pleatEnv = Math.max(0, Math.min(1, (t - 0.34) / 0.40));
            const pleat = (0.0075 * Math.sin(th * 7 + 0.3) + 0.0035 * Math.cos(th * 11 - 0.8)) * pleatEnv * (0.45 + 0.85 * Math.max(0, (t - 0.72) / 0.28));
            const rr = Math.max(0.015, r + lump + pleat);
            const wy = y + (t > 0.88 ? 0.009 * Math.sin(th * 5 + 0.4) * ((t - 0.88) / 0.12) : 0);
            ring.push({ x: Math.sin(th) * rr, y: wy, z: Math.cos(th) * rr, t, th, pleat, lump });
          }
          rings.push(ring);
        }
        const pos = [], col = [];
        function shadeOf(p) {
          let s = 0.96 + p.pleat * 15.0 + p.lump * 6.0;
          if (p.t < 0.10) s *= 0.72 + 0.28 * (p.t / 0.10);         // floor contact AO
          // Dark shadow band directly below & at the cinched twine neck
          const neckD = Math.abs(p.t - 0.735);
          if (neckD < 0.08) s *= 0.76 + 0.24 * (neckD / 0.08);
          // Subtle vertical side stitch seam along +/-X
          const seam = Math.min(Math.abs(Math.cos(p.th)), 1);
          if (seam < 0.08 && p.t < 0.72) s *= 0.88;
          const c = [s, s, s];
          if (red) { c.length = 0; red(p.x, p.y, p.z, p.t * 1.05, s, c); }
          return c;
        }
        function pushTri(a, b, c) {
          const sa = shadeOf(a), sb = shadeOf(b), sc = shadeOf(c);
          pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
          col.push(sa[0], sa[1], sa[2], sb[0], sb[1], sb[2], sc[0], sc[1], sc[2]);
        }
        for (let i = 0; i < NY; i++) {
          const r0 = rings[i], r1 = rings[i + 1];
          for (let j = 0; j < NT; j++) {
            const jn = (j + 1) % NT;
            // Ring j goes +th around +Y (sin, cos): (r1-r0) x (r0_jn-r0_j) = +Y x (+X at z=+r) = +Z outward!
            // Let's verify at th=0 (0, y, +r): T_y=(0,1,0), T_th=(+1,0,0), T_y x T_th = (0,0,-1) INWARD!
            // So outward winding is (a, b, c) and (b, d, c)!
            const a = r0[j], b = r0[jn], c = r1[j], d = r1[jn];
            pushTri(a, b, c);
            pushTri(b, d, c);
          }
        }
        // Flat base cap (normal -Y) and deeply recessed dark collar interior (normal +Y)
        const baseC = { x: 0, y: 0, z: 0, t: 0, th: 0, pleat: 0, lump: 0 };
        const topC = { x: 0, y: H * 0.76, z: 0, t: 0.74, th: 0, pleat: -0.022, lump: 0 };
        for (let j = 0; j < NT; j++) {
          const jn = (j + 1) % NT;
          pushTri(baseC, rings[0][jn], rings[0][j]);
          pushTri(topC, rings[NY][j], rings[NY][jn]);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
        geo.computeVertexNormals();
        return geo;
      });
      put(g, sackGeo, canvas, 0, 0, 0);

      // Conformal painted bank treasury double-stripe bands hugging every canvas fold
      const stripeGeo = G("banksack_stripes_" + sg(22, 10), function () {
        const NT = sg(28, 12), H = 0.43;
        function ringAt(t, dr) {
          const y = t * H;
          const r = 0.165 + 0.014 * Math.sin(((t - 0.06) / 0.36) * Math.PI);
          const bellyEnv = Math.sin(Math.min(1, t / 0.65) * Math.PI);
          const pleatEnv = Math.max(0, Math.min(1, (t - 0.34) / 0.40));
          const pts = [];
          for (let j = 0; j < NT; j++) {
            const th = (j / NT) * Math.PI * 2;
            const lump = (0.008 * Math.sin(th * 3 + 0.7) + 0.006 * Math.cos(th * 2 - t * 6.0)) * bellyEnv;
            const pleat = (0.0075 * Math.sin(th * 7 + 0.3) + 0.0035 * Math.cos(th * 11 - 0.8)) * pleatEnv * 0.45;
            const rr = r + lump + pleat + dr;
            pts.push([Math.sin(th) * rr, y, Math.cos(th) * rr]);
          }
          return pts;
        }
        const pos = [];
        for (const band of [[0.245, 0.285], [0.335, 0.375]]) {
          const r0 = ringAt(band[0], 0.0024), r1 = ringAt(band[1], 0.0024);
          for (let j = 0; j < NT; j++) {
            const jn = (j + 1) % NT;
            const a = r0[j], b = r0[jn], c = r1[j], d = r1[jn];
            pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
            pos.push(b[0], b[1], b[2], d[0], d[1], d[2], c[0], c[1], c[2]);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        return geo;
      });
      put(g, stripeGeo, stripe, 0, 0, 0);

      // Twin twisted hemp cord wraps cinched tightly around the neck + knotted trailing tails
      to(g, cord, 0.047, 0.0085, 0, 0.312, 0, Math.PI / 2, 0, 0);
      to(g, cord, 0.049, 0.0080, 0, 0.324, 0, Math.PI / 2, 0.08, 0);
      shl(g, cord, 0.013, 0.028, 0.318, 0.042, 1.1, 0.9, 1.0);                  // knot
      tb(g, cord, "sack_tail1", [[0.028, 0.316, 0.044], [0.042, 0.275, 0.068], [0.056, 0.232, 0.086]], 0.0045, 8);
      tb(g, cord, "sack_tail2", [[0.024, 0.314, 0.044], [0.012, 0.270, 0.072], [0.006, 0.228, 0.094]], 0.0045, 8);

      // Crimped lead security seal + wired cream bank manifest tag hanging off the knot
      cy(g, lead, 0.014, 0.014, 0.007, 0.052, 0.264, 0.066, Math.PI / 2, -0.45, 0, 10);
      const tag = new THREE.Group();
      tag.position.set(0.010, 0.244, 0.088);
      tag.rotation.set(0.28, 0.25, -0.14);
      g.add(tag);
      bx(tag, tagCol, 0.052, 0.082, 0.003, 0, 0, 0);
      bx(tag, ink, 0.036, 0.008, 0.004, 0, 0.020, 0);
      bx(tag, M(0x3a3e44), 0.034, 0.004, 0.004, 0, 0.004, 0);
      bx(tag, M(0x3a3e44), 0.026, 0.004, 0.004, -0.004, -0.008, 0);
    },
    // A SAFE (the home safe; city/office_kit.js's office safe passes its
    // size): the one safe model above, door shut. opts { w, h, d, grade }.
    safe: function (g, C, name, row, opts) {
      const o = opts || {};
      const w = o.w || 0.62, h = o.h || 0.8, d = o.d || 0.56;
      const P = buildSafeParts(w, h, d, o.grade || "floor");
      g.add(P.body);
      const pv = new THREE.Group(); pv.position.set(-w / 2, 0, d / 2); pv.add(P.door); g.add(pv);
    },
    // THE INGOT. A 4-segment cylinder is a square prism and a tapered one is the
    // trapezoid every gold bar has. The square is squared by thetaStart (pi/4),
    // NOT by yawing the mesh — a yaw would be applied AFTER the non-uniform
    // scale below (three composes T*R*S) and would swing the bar's long axis out
    // to 45 degrees across the frame instead of down Z.
    gold: function (g, C) {
      const bar = put(g, gCyl(0.052, 0.072, 0.044, 4, Math.PI / 4, TAU), C.mA, 0, 0.022, 0);
      bar.scale.set(1, 1, 2.30);
      bx(g, C.mDL, 0.052, 0.003, 0.090, 0, 0.045, 0);         // assay stamp
      bx(g, C.mF, 0.028, 0.002, 0.018, 0, 0.047, 0.036);
    },
    // A CUT STONE, table up: eight facets of crown over the girdle, eight of pavilion to the point under it, stood in a dip of black velvet.
    gem: function (g, C) {
      const cut = function (key, pts, seg, tw) { return G("cut" + key, function () { const q = new THREE.LatheGeometry(pts.map(function (e) { return new THREE.Vector2(e[0], e[1]); }), seg, tw).toNonIndexed(); q.computeVertexNormals(); return q; }); };
      put(g, cut("Low", [[0.0001, 0.010], [0.0435, 0.058], [0.0460, 0.0605]], 8, 0), C.sA, 0, 0, 0); put(g, cut("Up", [[0.0460, 0.0605], [0.0440, 0.0630], [0.0330, 0.0745], [0.0260, 0.0790], [0.0001, 0.0790]], 8, Math.PI / 8), C.sAL, 0, 0, 0);
      put(g, gPuck(0.074, 0.074, 0.016, 0.020, 0.006), S(0x15161c), 0, 0, 0);
    },
    pouch: function (g, C) {
      sh(g, C.mA, 0.062, 0, 0.055, 0, 1, 0.86, 1);
      cy(g, C.mS, 0.026, 0.044, 0.048, 0, 0.108, 0);          // gathered neck
      to(g, C.mD, 0.029, 0.0075, 0, 0.104, 0, LZ, 0, 0);      // drawstring
      cy(g, C.mD, 0.0035, 0.0035, 0.050, 0.036, 0.112, 0.012, 0, 0, 1.1);
    },
    // A LAPTOP, 30 x 21 cm, open: the aluminium deck, the keyboard well and
    // its keys, the trackpad, the lid back past upright with the lit panel.
    laptop: function (g) {
      const alu = S(0xb9bec4), aluD = S(0x8d939b), well = S(0x1d1f23), keyM = S(0x2f3238), pad = S(0xa9aeb5), bezel = S(0x111214), panel = S(0x1e3a5c);
      const W = 0.304, D = 0.212, T = 0.0156;
      put(g, gRRect(W, D, 0.010, T), alu, 0, 0, 0);
      bx(g, well, 0.268, 0.0006, 0.108, 0, T + 0.0003, -0.038);
      for (let r = 0; r < 5; r++) for (let c = 0; c < 13; c++)
        bx(g, keyM, 0.0165, 0.0012, 0.0165, -0.1176 + c * 0.0196, T + 0.0009, -0.080 + r * 0.0205);
      bx(g, keyM, 0.096, 0.0012, 0.0165, 0, T + 0.0009, 0.0225);                   // the space bar
      put(g, gRRect(0.120, 0.072, 0.004, 0.0005), pad, 0, T, 0.058);
      bx(g, aluD, 0.30, 0.0016, 0.004, 0, T, -D / 2 + 0.002);                       // the hinge line
      const lid = new THREE.Group();
      lid.position.set(0, T, -D / 2 + 0.004); lid.rotation.x = -0.32; g.add(lid);
      const back = put(lid, gRRect(W, 0.206, 0.010, 0.0060), alu, 0, 0, 0); back.rotation.x = Math.PI / 2; back.position.set(0, 0.103 + 0.0, -0.003);
      bx(lid, bezel, W - 0.006, 0.200, 0.0010, 0, 0.103, 0.0035);
      bx(lid, panel, W - 0.022, 0.180, 0.0012, 0, 0.106, 0.0042);
      // a desk of it: the bar along the top, a page open with its lines and a chart, the dock
      const win = S(0xf4f5f7), ln = S(0xb6bdc6), head = S(0x3a7ad0), bar = S(0x0f1c2c);
      bx(lid, bar, W - 0.022, 0.007, 0.0004, 0, 0.1925, 0.0050); bx(lid, win, 0.168, 0.118, 0.0004, -0.034, 0.118, 0.0050); bx(lid, head, 0.168, 0.012, 0.0004, -0.034, 0.171, 0.0053);
      for (let i = 0; i < 8; i++) bx(lid, ln, 0.066 - (i * 7 % 5) * 0.007, 0.0040, 0.0003, -0.076 - (i * 7 % 5) * 0.0035, 0.152 - i * 0.0115, 0.0054);
      for (let i = 0; i < 6; i++) bx(lid, i === 4 ? S(0xe08a2c) : head, 0.0080, 0.020 + (i * 5 % 4) * 0.011, 0.0003, 0.000 + i * 0.0115 - 0.026 + 0.012, 0.075 + (0.020 + (i * 5 % 4) * 0.011) / 2, 0.0054);
      bx(lid, win, 0.074, 0.070, 0.0004, 0.096, 0.142, 0.0050); bx(lid, S(0x2c9a6a), 0.074, 0.010, 0.0004, 0.096, 0.172, 0.0053); for (let i = 0; i < 4; i++) bx(lid, ln, 0.056, 0.0055, 0.0003, 0.096, 0.156 - i * 0.012, 0.0054);
      for (let i = 0; i < 9; i++) bx(lid, S([0x3fb35a, 0x2f7de0, 0xe8a02c, 0xd8483c, 0x8a55d0, 0xf2f2ee, 0x26a6a0, 0xe0609a, 0x7c828c][i]), 0.0095, 0.0095, 0.0004, -0.052 + i * 0.013, 0.0265, 0.0050);
    },
    // A WALLET, the bifold shut: tan leather, the stitching round its edge, a
    // card's edge showing at the top of its slot, the rounded fold.
    wallet: function (g) {
      const lea = S(0x5a3420), leaL = S(0x734530), stitch = S(0xc9a46a), card = S(0x2f64b0), cardL = S(0xd8b04a);
      const W = 0.112, L = 0.090, T = 0.016;
      put(g, gRRect(W, L, 0.006, T), lea, 0, 0, 0);
      put(g, gRRect(W - 0.004, L - 0.004, 0.005, 0.0006), leaL, 0, T, 0);
      const fold = cy(g, lea, T / 2, T / 2, L - 0.004, -W / 2 + 0.002, T / 2, 0, LZ, 0, 0, 10);
      fold.scale.set(1, 1, 1);
      for (const z of [-L / 2 + 0.006, L / 2 - 0.006]) bx(g, stitch, W - 0.016, 0.0006, 0.0008, 0.002, T + 0.0006, z);
      bx(g, stitch, 0.0008, 0.0006, L - 0.012, W / 2 - 0.006, T + 0.0006, 0);
      bx(g, card, 0.070, 0.004, 0.0008, 0.006, T - 0.004, -L / 2 - 0.0003);          // the card in its slot
      bx(g, cardL, 0.010, 0.0042, 0.0009, 0.030, T - 0.004, -L / 2 - 0.0005);
    },

    // ---- what you wear. A garment in a bag is FOLDED — that is the shape a
    //  30 px cell can read, and it is what a shop actually hands you. The
    //  catalog's own colour (row.hex, else the tone) is the garment's; the
    //  NAME picks the cut: a beanie is knit, a fedora has a brim and a band.
    hat: function (g, C, name, row) {
      const n = String(name || "").toLowerCase(), cloth = C.sA, dark = C.sAS;
      // a western hat is the one the head wears (entities/headwear.js), set down on its brim
      const w = row && row.tag === "western" && CBZ.westernWear && CBZ.westernWear.BY[row.visualId], hk = w && w.western.hat.split(":");
      const worn = hk && CBZ.headwear && CBZ.headwear.build(hk[0], { variant: hk[1], color: w.color, accent: w.western.accent });
      if (worn) {
        const box = new THREE.Box3().setFromObject(worn), k = 0.31;      // (its frame is a 0.60 head)
        worn.scale.setScalar(k); worn.position.y = -box.min.y * k; g.add(worn);
        return;
      }
      if (/beanie|knit/.test(n)) {
        sh(g, cloth, 0.090, 0, 0.040, 0, 1, 0.95, 1).scale.set(1, 1.0, 1);
        bd(g, dark, 0.092, 0.040, 0.030, 18);                                            // the turned cuff
        for (let i = 0; i < 18; i++) { const a = i * TAU / 18; bx(g, cloth, 0.004, 0.040, 0.006, Math.cos(a) * 0.0925, 0.030, Math.sin(a) * 0.0925, 0, -a, 0); }
        sh(g, dark, 0.020, 0, 0.128, 0);                                                  // the bobble
        return;
      }
      if (/fedora|trilby|panama/.test(n)) {
        cy(g, cloth, 0.150, 0.150, 0.006, 0, 0.003, 0, 0, 0, 0, 24).scale.set(1, 1, 0.86);   // the brim
        cy(g, cloth, 0.082, 0.090, 0.110, 0, 0.060, 0, 0, 0, 0, 20).scale.set(1, 1, 0.84);   // the crown
        bd(g, S(0x1a1a1c), 0.0905, 0.022, 0.019, 20).scale.set(1, 1, 0.84);                  // the band
        bx(g, dark, 0.020, 0.010, 0.130, 0, 0.114, 0);                                        // the pinch
        return;
      }
      // a SNAPBACK: six-panel crown, the flat brim, the button, the eyelets
      const crown = put(g, G("capCrown", function () { return new THREE.SphereGeometry(0.090, 18, 10, 0, TAU, 0, Math.PI / 2); }), cloth, 0, 0.008, -0.010);
      crown.scale.set(1, 0.95, 1.06);
      const brim = put(g, gRRect(0.150, 0.095, 0.030, 0.006), dark, 0, 0.012, 0.112);
      brim.rotation.x = 0.06;
      sh(g, dark, 0.010, 0, 0.094, -0.010);                                             // the button
      bx(g, S(0x1a1a1c), 0.050, 0.020, 0.004, 0, 0.030, -0.104);                           // the snap strap
      for (let i = 0; i < 2; i++) cy(g, S(0xc9ced4), 0.004, 0.004, 0.002, -0.030 + i * 0.060, 0.060, -0.005, Math.PI / 2, 0, 0, 8);
    },
    top: function (g, C, name, row) {
      if (row?.slot === "suit" && row.visualId?.startsWith("suit_")) {
        const cut = CBZ.citySuitStyles?.[Number(row.visualId.slice(5))];
        if (cut) { foldedSuit(g, C, cut); return; }
      }
      const n = String(name || "").toLowerCase(), cloth = C.sA, dark = C.sAS, light = C.sAL;
      if (/\btie\b|bow tie/.test(n)) {                                                   // a tie, rolled, its tip out
        cy(g, cloth, 0.030, 0.030, 0.075, 0, 0.030, 0, 0, 0, Math.PI / 2, 18);
        put(g, gBand(0.0302, 0.0302, 0.003, 18), dark, 0.020, 0.030, 0, 0, 0, Math.PI / 2);
        put(g, gFlat("tieTip", [[-0.035, 0.0], [0.035, 0.0], [0.035, 0.08], [0.0, 0.11], [-0.035, 0.08]], 0.004), cloth, 0, 0.0, 0.03);
        return;
      }
      const W = 0.230, L = 0.250, H = 0.030;
      put(g, gRRect(W, L, 0.012, H), cloth, 0, 0, 0);
      bx(g, dark, W - 0.006, 0.0008, 0.004, 0, H + 0.0004, -0.040);                    // the fold line
      for (const s of [-1, 1]) bx(g, light, 0.050, 0.004, 0.170, s * 0.088, H + 0.002, 0.020, 0, s * 0.06, 0);   // the sleeves folded in
      if (/shirt|collar|silk|suit|tux|jacket/.test(n)) {                                  // a shirt: collar, placket, buttons
        for (const s of [-1, 1]) put(g, gFlat("collar", [[0, 0], [0.050, -0.010], [0.044, 0.036], [0, 0.028]], 0.006), light, s * 0.004, H, -L / 2 + 0.022).rotation.y = s > 0 ? 0 : Math.PI;
        bx(g, light, 0.022, 0.002, L - 0.050, 0, H + 0.001, 0.025);
        for (let i = 0; i < 5; i++) cy(g, S(0xf2f0ea), 0.0045, 0.0045, 0.002, 0, H + 0.0025, -0.050 + i * 0.040, 0, 0, 0, 8);
      } else {                                                                            // a tee: the ribbed crew neck
        const nk = to(g, dark, 0.032, 0.005, 0, H + 0.001, -L / 2 + 0.030, LZ, 0, 0); nk.scale.set(1.3, 1, 1);
        bx(g, light, 0.070, 0.0008, 0.050, 0.030, H + 0.0004, 0.030);                    // the print
      }
    },
    outer: function (g, C, name, row) {
      if (/^(dress_|sundress)/.test(row?.visualId)) {
        put(g, gRRect(0.224, 0.24, 0.013, 0.033), C.sA, 0, 0, 0);
        const band = S(0xbd9e60);
        for (const s of [-1, 1]) {
          bx(g, C.sAL, 0.054, 0.004, 0.126, s*0.062, 0.035, -0.048, 0, -s*0.52, 0);
          for (let i = 1; i < 4; i++) bx(g, C.sAS, 0.005, 0.002, 0.085, s*i*0.029, 0.034, 0.064, 0, s*0.04*i, 0);
        }
        bx(g, C.sAS, 0.226, 0.041, 0.024, 0, 0.0205, 0.012);
        bx(g, band, 0.033, 0.004, 0.023, 0, 0.043, 0.012);
        return;
      }
      const n = String(name || "").toLowerCase(), cloth = C.sA, dark = C.sAS, light = C.sAL, zip = S(0xc9ced4);
      const W = 0.250, L = 0.270, H = 0.050;
      put(g, gRRect(W, L, 0.016, H), cloth, 0, 0, 0);
      for (const s of [-1, 1]) bx(g, light, 0.055, 0.008, 0.190, s * 0.092, H + 0.004, 0.020, 0, s * 0.05, 0);
      if (row?.visualId === "varsity_cream") {
        for (const s of [-1,1]) {
          bx(g, S(0x273a50), 0.052, 0.012, 0.199, s*0.091, H+0.009, 0.020);
          for (const z of [0.077,0.093]) bx(g, cloth, 0.053, 0.002, 0.006, s*0.091, H+0.016, z);
        }
        for (let i = 0; i < 5; i++) cy(g, zip, 0.006, 0.006, 0.003, 0, H+0.0015, -0.088+i*0.044, 0,0,0,8);
      } else if (/hood/.test(n)) {
        sh(g, cloth, 0.070, 0, H + 0.004, -L / 2 + 0.040, 1, 0.35, 0.75);              // the hood, folded back over
        bx(g, dark, 0.120, 0.004, 0.060, 0, H + 0.002, 0.080);                          // the kangaroo pocket
        for (const s of [-1, 1]) cy(g, S(0xf2f0ea), 0.0025, 0.0025, 0.060, s * 0.016, H + 0.006, -0.050, LZ, 0, 0, 6);   // the drawcords
      } else if (/suit|blazer|tux|dinner|coat/.test(n)) {                              // tailoring: lapels, buttons, a flap
        for (const s of [-1, 1]) put(g, gFlat("lapel"+s, [[0, 0], [s*0.060, 0.0], [s*0.020, 0.150], [0.0, 0.150]], 0.004), dark, s * 0.002, H, -L / 2 + 0.010);
        for (let i = 0; i < 2; i++) cy(g, S(0x1a1a1c), 0.006, 0.006, 0.003, 0.010, H + 0.002, 0.040 + i * 0.050, 0, 0, 0, 10);
        bx(g, dark, 0.050, 0.002, 0.004, -0.070, H + 0.001, 0.070);                     // the pocket flap
      } else {                                                                         // a zip jacket
        bx(g, zip, 0.006, 0.003, L - 0.030, 0, H + 0.001, 0.010);                       // the zip
        bx(g, dark, 0.120, 0.012, 0.022, 0, H + 0.004, -L / 2 + 0.014);                  // the rib collar
        if (/puffer/.test(n)) for (let i = 0; i < 5; i++) bx(g, dark, W - 0.01, 0.002, 0.003, 0, H + 0.001, -0.090 + i * 0.045);   // the quilting
      }
    },
    bottom: function (g, C) {
      const cloth = C.sA, dark = C.sAS, light = C.sAL, stitch = S(0xd8a23a), rivet = S(0xc9a44a);
      const W = 0.200, L = 0.300, H = 0.040;
      put(g, gRRect(W, L, 0.010, H), cloth, 0, 0, 0);
      bx(g, dark, W, 0.010, 0.030, 0, H - 0.002, -L / 2 + 0.015);                       // the waistband
      for (let i = 0; i < 3; i++) bx(g, dark, 0.010, 0.012, 0.016, -0.070 + i * 0.070, H + 0.001, -L / 2 + 0.016);   // belt loops
      cy(g, rivet, 0.006, 0.006, 0.002, 0.050, H + 0.002, -L / 2 + 0.015, 0, 0, 0, 10);   // the button
      bx(g, light, 0.002, 0.001, L - 0.050, 0, H + 0.0005, 0.020);                     // the crease
      for (const s of [-1, 1]) bx(g, stitch, 0.060, 0.001, 0.002, s * 0.055, H + 0.0005, -L / 2 + 0.060, 0, s * 0.5, 0);   // the pocket line
    },
    // A real pair (entities/shoepack.js). Until the scans are here, a drawing of one, which nobody keeps (soon).
    shoes: function (g, C, name, row) {
      const n = String(name || "").toLowerCase(), K = CBZ.shoepack;
      const id = K && ((row && row.shoe) || (/jordan|high/.test(n) ? "highs" : /loafer/.test(n) ? "penny" : /dress|oxford|derby/.test(n) ? "oxford" : /boot/.test(n) ? "wheat" : "court"));
      const pr = id && K.ready() && K.pair(id, LOD < 1);
      if (pr) { g.add(new THREE.Mesh(pr, K.material())); g.userData.own = 1; return; }
      if (id && K.coming()) g.userData.soon = 1;
      const dress = /loafer|dress|oxford|derby/.test(n);
      const upper = dress ? S(/loafer/.test(n) ? 0x5a3220 : 0x1a1a1c) : C.sA, trim = dress ? S(0x2a1810) : (/jordan/.test(n) ? S(0xc8262e) : C.sDS);
      const sole = dress ? S(0x2a1d14) : S(0xf4f2ec), mid = dress ? S(0x3a2a1e) : (/jordan/.test(n) ? S(0x1a1a1c) : S(0xd9d6cc));
      const lace = dress ? S(0x111214) : S(0xf6f6f2), hole = S(0x141518);
      // the outsole and the midsole band, a toe spring at the front
      put(g, gRRect(0.098, 0.290, 0.045, 0.012), sole, 0, 0, 0);
      put(g, gRRect(0.100, 0.288, 0.045, 0.006), mid, 0, dress ? 0.010 : 0.022, 0).scale.set(1, 1, 1);
      if (!dress) put(g, gRRect(0.099, 0.289, 0.045, 0.010), sole, 0, 0.012, 0);
      // the upper: the quarter and vamp as one long rounded body, the toe box
      const up = sh(g, upper, 0.060, 0, dress ? 0.020 : 0.030, -0.030); up.scale.set(0.76, dress ? 0.55 : 0.72, 1.85);
      sh(g, upper, 0.046, 0, dress ? 0.018 : 0.026, 0.085).scale.set(0.98, dress ? 0.5 : 0.62, 1.3);
      // the collar: the dark opening at the heel, ringed by the padded top line
      const col = cy(g, hole, 0.032, 0.032, 0.006, 0, dress ? 0.050 : 0.068, -0.082, 0, 0, 0, 14); col.scale.set(1, 1, 1.35);
      put(g, gBand(0.034, 0.034, 0.010, 14), trim, 0, dress ? 0.050 : 0.066, -0.082).scale.set(1, 1, 1.35);
      bx(g, trim, 0.084, 0.034, 0.024, 0, dress ? 0.030 : 0.044, -0.132);              // the heel counter
      if (!dress) {
        bx(g, trim, 0.050, 0.006, 0.090, 0, 0.070, 0.0, -0.30, 0, 0);                   // the tongue
        for (let i = 0; i < 4; i++) bx(g, lace, 0.052, 0.003, 0.005, 0, 0.074 - i * 0.0075, 0.012 + i * 0.020, -0.30, 0, 0);
        for (const s2 of [-1, 1]) bx(g, trim, 0.003, 0.012, 0.110, s2 * 0.0455, 0.046, -0.012, 0.18, 0, 0);   // the side stripe
      } else {
        bx(g, trim, 0.052, 0.004, 0.018, 0, 0.040, 0.034);                              // the vamp strap
        bx(g, S(0xc9a44a), 0.016, 0.004, 0.006, 0, 0.0425, 0.034);                     // its bit
      }
    },
    glasses: function (g, C, name) {
      const pair = LOD < 1 ? CBZ.eyewear?.shelf?.(name) : CBZ.eyewear?.display?.(name);
      if (pair) { if (pair.geo) { g.add(new THREE.Mesh(pair.geo, pair.mat)); g.userData.own = 1; } else g.add(pair); return; }
      const n = String(name || "").toLowerCase();
      const frame = C.sA, lens = /retro|clear|frames/.test(n) ? S(0x6a7480) : S(0x101418), metal = S(0xc9a44a);
      const avi = /aviator/.test(n);
      for (const s of [-1, 1]) {
        const rim = to(g, avi ? metal : frame, 0.024, avi ? 0.0016 : 0.0032, s * 0.031, 0.004, 0, LZ, 0, 0);
        rim.scale.set(avi ? 1.05 : 1.15, avi ? 1.15 : 0.92, 1);
        const ln = cy(g, lens, 0.024, 0.024, 0.002, s * 0.031, 0.004, 0, 0, 0, 0, 18);
        ln.scale.set(avi ? 1.05 : 1.15, 1, avi ? 1.15 : 0.92);
        bx(g, avi ? metal : frame, 0.004, 0.003, 0.100, s * 0.064, 0.003, -0.050, 0, s * 0.10, 0);   // the temples folded
      }
      bx(g, avi ? metal : frame, 0.016, 0.004, 0.004, 0, 0.006, -0.010);                  // the bridge
      if (avi) bx(g, metal, 0.040, 0.002, 0.002, 0, 0.006, -0.020);
    },
    chain: function (g, C, name) {
      const n = String(name || "").toLowerCase();
      const gold = /iced|diamond/.test(n) ? S(0xdfe6ee) : S(0xd8ad3c), goldL = /iced|diamond/.test(n) ? S(0xffffff) : S(0xf2d77a);
      if (/earring/.test(n)) {
        for (const s of [-1, 1]) { to(g, gold, 0.011, 0.0018, s * 0.016, 0.002, 0, LZ, 0, 0); oc(g, goldL, 0.004, s * 0.016, 0.004, 0.011); }
        return;
      }
      // a cuban link chain laid in a loop: links alternate their tilt
      const N = 30, R = 0.072;
      for (let i = 0; i < N; i++) {
        const a = i * TAU / N;
        const l = to(g, i % 2 ? gold : goldL, 0.0062, 0.0021, Math.cos(a) * R, 0.004, Math.sin(a) * R * 0.92, 0, -a + Math.PI / 2, i % 2 ? 0.5 : -0.5);
        l.scale.set(1.25, 1, 1);
      }
      const pend = oc(g, goldL, 0.014, 0, 0.012, R * 0.92 + 0.016); pend.scale.set(1, 0.6, 1.3);
      cy(g, gold, 0.004, 0.004, 0.010, 0, 0.004, -R * 0.92, LZ, 0, 0, 8);               // the clasp
    },
    // A real one, fastened round its pillow (entities/watch.js). Until its dial is here nobody keeps it (soon).
    watch: function (g, C, name, row) {
      const W = CBZ.wristwatch;
      if (/compass/i.test(name || "") || !W || !W.shelf) {              // a pocket compass: a brass case, a white card, the needle
        const brass = S(0xc09a48), dark = S(0x8a6a28), card = S(0xf0ece0), ink = S(0x1c1c20);
        cy(g, brass, 0.028, 0.026, 0.012, 0, 0.006, 0, 0, 0, 0, 32); bd(g, dark, 0.0275, 0.003, 0.0125, 32); cy(g, card, 0.0245, 0.0245, 0.001, 0, 0.0122, 0, 0, 0, 0, 32);
        for (let i = 0; i < 16; i++) { const a = i * TAU / 16, q = i % 4 === 0; bx(g, ink, q ? 0.0016 : 0.0008, 0.0004, q ? 0.0055 : 0.003, Math.sin(a) * 0.0205, 0.0129, Math.cos(a) * 0.0205, 0, a, 0); }
        for (const s of [-1, 1]) put(g, gFlat("needle" + s, [[-0.0030, 0], [0.0030, 0], [0, s * 0.0175]], 0.0008), s < 0 ? S(0xc22820) : S(0x2a3038), 0, 0.0136, 0).rotation.y = 0.5;
        cy(g, brass, 0.0022, 0.0022, 0.002, 0, 0.0146, 0, 0, 0, 0, 12); to(g, brass, 0.0055, 0.0011, 0, 0.006, -0.0325, LZ, 0, 0);
        return;
      }
      const q = W.shelf(W.named(name, row), LOD < 1, 0x756c5e); g.add(new THREE.Mesh(q.geo, q.mat)); g.userData.own = 1; if (W.coming()) g.userData.soon = 1;
    },
    ring: function (g, C, name) {
      const n = String(name || "").toLowerCase();
      const band = /pinky|gold/.test(n) ? S(0xd8ad3c) : S(0xe2e6ea), stone = S(0xdff4ff);
      to(g, band, 0.0105, 0.0024, 0, 0.0105, 0, 0, 0, 0);                              // the band standing
      cy(g, band, 0.0045, 0.0060, 0.004, 0, 0.0236, 0, 0, 0, 0, 8);                     // the setting
      for (let i = 0; i < 4; i++) bx(g, band, 0.0008, 0.004, 0.0008, Math.cos(i * 1.57 + 0.78) * 0.0042, 0.0262, Math.sin(i * 1.57 + 0.78) * 0.0042);
      const st = oc(g, stone, 0.0052, 0, 0.0285, 0); st.scale.set(1, 0.8, 1);
    },
    // ---- THE PRISON'S POCKETS (2026-10-28). OWNER: "a lot of the items in
    //  inventory are stupid fucking fake icons, like a fucking cube. What the
    //  fuck is the cube? I like the guns because the icon is a mini version of
    //  the actual gun." Every one of these used to fall to `parcel` (the
    //  cube), to the burger (ramen, an energy bar), to the shop knife (brass
    //  knuckles, a hacksaw blade) or to a smartphone (a SIM card). Each is now
    //  the object, at its real size, and the same model lies on the floor when
    //  a man drops it (systems/prisondrops.js) and sits in the trade table.

    // A FLIP-TOP PACK, standing, lid thrown back, three filters showing and
    // one pulled half out. The roof chevron is what says "cigarettes" at
    // 30 px; the orange cork tips are what say it up close. 55 x 88 x 22 mm.
    cigpack: function (g) {
      const white = S(0xf4f1ea), red = S(0xc8322b), foil = S(0xcfd3d8), cork = S(0xd88a3c), paper = S(0xf7f5ef);
      const W = 0.055, H = 0.070, D = 0.022;
      bx(g, white, W, H, D, 0, H / 2, 0);
      // the red roof: a band across the top of every face and a chevron down the front
      bx(g, red, W + 0.0008, 0.016, D + 0.0008, 0, H - 0.008, 0);
      bx(g, red, 0.033, 0.010, 0.0008, -0.0125, 0.052, D / 2 + 0.0002, 0, 0, -0.50);
      bx(g, red, 0.033, 0.010, 0.0008, 0.0125, 0.052, D / 2 + 0.0002, 0, 0, 0.50);
      bx(g, S(0x1d1f24), 0.026, 0.004, 0.0008, 0, 0.026, D / 2 + 0.0002);   // the printed name line
      bx(g, S(0xd8c27a), 0.012, 0.010, 0.0008, 0, 0.014, D / 2 + 0.0002);   // the seal
      bx(g, foil, W - 0.003, 0.004, D - 0.003, 0, H + 0.002, 0);           // the foil collar
      // the lid, hinged at the back top edge and thrown back
      const lid = new THREE.Group(); lid.position.set(0, H, -D / 2); lid.rotation.x = -2.0; g.add(lid);
      bx(lid, red, W, 0.018, D, 0, 0.009, D / 2);
      bx(lid, white, W - 0.002, 0.016, 0.0006, 0, 0.009, D + 0.0002);
      // three filters level with the foil, one pulled up
      const at = [[-0.017, 0], [-0.0085, 0.010], [0.0, 0], [0.0085, 0], [0.017, 0]];
      for (let i = 0; i < at.length; i++) {
        const up = at[i][1], x = at[i][0];
        cy(g, cork, 0.0039, 0.0039, 0.020, x, H + 0.004 + up, 0.004, 0, 0, 0, 7);
        if (up) cy(g, paper, 0.0039, 0.0039, 0.016, x, H - 0.010 + up, 0.004, 0, 0, 0, 7);
        // (the back row of filters sits under the front one: a pack seen from
        // anywhere a person stands shows the front row only)
      }
    },
    // A CARTON: ten packs in one long sleeve (270 x 90 x 50 mm), the same red
    // roof on each end and along the top, one end torn open with a pack
    // sliding out of it.
    carton: function (g) {
      const white = S(0xf4f1ea), red = S(0xc8322b), gold = S(0xd8c27a);
      const W = 0.090, H = 0.050, L = 0.270;
      bx(g, white, W, H, L, 0, H / 2, 0);
      bx(g, red, W + 0.001, H + 0.001, 0.050, 0, H / 2, -L / 2 + 0.025);
      bx(g, red, W + 0.001, H + 0.001, 0.034, 0, H / 2, L / 2 - 0.017);
      for (let i = -2; i <= 2; i++) {                       // a roof chevron per pack along the top
        bx(g, red, 0.026, 0.0008, 0.008, -0.012, H + 0.0004, i * 0.040, 0, 0.55, 0);
        bx(g, red, 0.026, 0.0008, 0.008, 0.012, H + 0.0004, i * 0.040, 0, -0.55, 0);
      }
      bx(g, gold, W + 0.0012, 0.003, 0.003, 0, H - 0.008, 0.06);   // the tear strip
      // the torn end flap, hinged at the top edge, swung up
      const flap = new THREE.Group(); flap.position.set(0, H, L / 2); flap.rotation.x = -1.1; g.add(flap);
      bx(flap, red, W, 0.001, 0.045, 0, 0, 0.0225);
      // a pack sliding out of the open end, lying on its face
      bx(g, white, 0.055, 0.022, 0.060, 0.012, 0.012, L / 2 + 0.018);
      bx(g, red, 0.0556, 0.0226, 0.018, 0.012, 0.012, L / 2 + 0.040);
    },
    // A DISPOSABLE LIGHTER, standing: the oval tank, the steel hood, the
    // striker wheel and the black fork you press.
    lighter: function (g) {
      const tank = S(0xd9452f), steel = S(0xc4cbd2), dark = S(0x1b1d22);
      const t = cy(g, tank, 0.0125, 0.0125, 0.064, 0, 0.032, 0, 0, 0, 0, 16); t.scale.z = 0.56;
      const sh2 = cy(g, S(0xb63826), 0.0127, 0.0127, 0.004, 0, 0.0645, 0, 0, 0, 0, 16); sh2.scale.z = 0.58;
      bx(g, steel, 0.024, 0.013, 0.013, 0.001, 0.071, 0);              // the hood
      for (let i = 0; i < 3; i++) bx(g, dark, 0.004, 0.0035, 0.0134, -0.006 + i * 0.006, 0.073, 0);  // its vents
      cy(g, S(0x6f767e), 0.0046, 0.0046, 0.009, -0.010, 0.0775, 0, 0, 0, LX);   // the striker wheel
      bx(g, dark, 0.012, 0.006, 0.010, 0.009, 0.0675, 0);                 // the fork
    },
    // A BAR OF SOAP: a rounded cake with a domed top, an oval pressed into
    // it, and a little lather on one corner.
    soap: function (g) {
      const soapM = S(0x9fd3b8), soapL = S(0xc6e8d6), foam = S(0xf6f8f8);
      put(g, gRRect(0.060, 0.090, 0.016, 0.020), soapM, 0, 0, 0);
      sh(g, soapM, 0.030, 0, 0.020, 0, 0.92, 0.22, 1.36);
      const ov = cy(g, soapL, 0.018, 0.018, 0.0016, 0, 0.0262, 0, 0, 0, 0, 20); ov.scale.z = 1.5;
      sh(g, foam, 0.0070, 0.022, 0.022, 0.034); sh(g, foam, 0.0050, 0.016, 0.024, 0.040);
      sh(g, foam, 0.0042, 0.026, 0.020, 0.024);
    },
    // A DISPOSABLE RAZOR: the slim orange handle along Z, the head across the
    // top with its two bright blades and the blue lubricating strip.
    razor: function (g) {
      const handle = S(0xe0782e), handleD = S(0xb85c1f), blade = S(0xdfe5ea), head = S(0x2b2f36), strip = S(0x3f8fd8);
      bx(g, handle, 0.011, 0.008, 0.120, 0, 0.004, -0.010);
      bx(g, handleD, 0.007, 0.0012, 0.070, 0, 0.0086, -0.030);          // the grip channel
      bx(g, handle, 0.016, 0.009, 0.014, 0, 0.0045, 0.054, 0.25, 0, 0);
      bx(g, head, 0.042, 0.009, 0.016, 0, 0.007, 0.064, 0.25, 0, 0);   // the head
      bx(g, blade, 0.040, 0.0016, 0.0024, 0, 0.0115, 0.064, 0.25, 0, 0);
      bx(g, blade, 0.040, 0.0016, 0.0024, 0, 0.0105, 0.068, 0.25, 0, 0);
      bx(g, strip, 0.040, 0.0018, 0.0030, 0, 0.0125, 0.059, 0.25, 0, 0);
    },
    // A PHONE CHARGER: the white wall brick with its two prongs, and the
    // cable in a loose loop ending in its small plug.
    charger: function (g) {
      const white = S(0xeef0f2), shade = S(0xc9ced4), steel = S(0xb9c0c8);
      bx(g, white, 0.026, 0.026, 0.030, 0, 0.013, 0);
      bx(g, shade, 0.022, 0.001, 0.026, 0, 0.0262, 0);
      bx(g, steel, 0.0016, 0.006, 0.016, -0.0063, 0.013, -0.023);      // the prongs
      bx(g, steel, 0.0016, 0.006, 0.016, 0.0063, 0.013, -0.023);
      cy(g, white, 0.0040, 0.0034, 0.010, 0, 0.012, 0.019, LZ);       // strain relief
      tb(g, white, "chg", [[0, 0.012, 0.023], [0.006, 0.006, 0.050], [0.040, 0.003, 0.072], [0.070, 0.003, 0.040],
        [0.058, 0.003, -0.010], [0.030, 0.003, -0.040], [0.012, 0.003, -0.066]], 0.0028, 22);
      bx(g, white, 0.012, 0.007, 0.022, 0.009, 0.004, -0.078, 0, 0.35, 0);     // the plug
      bx(g, steel, 0.008, 0.0028, 0.008, 0.005, 0.004, -0.092, 0, 0.35, 0);
    },
    // A SIM: the carrier card it came punched in, and the SIM itself popped
    // out beside it, gold contacts up, the clipped corner that says SIM.
    sim: function (g) {
      const red = S(0xc33a33), white = S(0xf2f2ee), gold = S(0xd8b04a), goldD = S(0x8a6c22), ink = S(0x3a3f48);
      const T = 0.0008;
      put(g, gRRect(0.054, 0.0856, 0.003, T), white, 0, 0, 0);
      bx(g, red, 0.0536, 0.0003, 0.034, 0, T + 0.0001, 0.025);           // the carrier's colour
      bx(g, ink, 0.022, 0.0003, 0.003, -0.010, T + 0.0003, 0.030);
      bx(g, S(0xb9bdc2), 0.017, 0.0003, 0.027, 0.006, T + 0.0001, -0.018);   // the empty cutout
      // the SIM, 15 x 25 mm, one corner clipped
      const sg = new THREE.Group(); sg.position.set(0.044, 0, -0.006); sg.rotation.y = 0.35; g.add(sg);
      put(sg, gFlat("sim", [[-0.0075, -0.0125], [0.0075, -0.0125], [0.0075, 0.0085], [0.0035, 0.0125], [-0.0075, 0.0125]], T), white, 0, 0, 0);
      bx(sg, gold, 0.0095, 0.0004, 0.011, 0, T + 0.0001, -0.002);
      bx(sg, goldD, 0.0005, 0.0002, 0.011, 0, T + 0.0004, -0.002);
      bx(sg, goldD, 0.0095, 0.0002, 0.0005, 0, T + 0.0004, -0.0045);
      bx(sg, goldD, 0.0095, 0.0002, 0.0005, 0, T + 0.0004, 0.0005);
    },
    // A BURNER: a flip phone opened, keypad up, the lid tilted back on its
    // hinge with the little screen facing you.
    flipphone: function (g) {
      const body = S(0x3a4048), bodyL = S(0x59616b), key = S(0xc9ced4), screen = S(0x6fc0de), dark = S(0x15181c);
      bx(g, body, 0.048, 0.011, 0.088, 0, 0.0055, 0);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
        bx(g, key, 0.010, 0.0016, 0.0070, (c - 1) * 0.013, 0.0115, 0.022 - r * 0.0105);
      }
      cy(g, key, 0.0070, 0.0070, 0.0016, 0, 0.0115, -0.023, 0, 0, 0, 16);   // the nav ring
      cy(g, dark, 0.0030, 0.0030, 0.0020, 0, 0.0118, -0.023, 0, 0, 0, 10);
      bx(g, S(0x4fae5a), 0.008, 0.0016, 0.004, -0.015, 0.0115, -0.034);     // call / hang up
      bx(g, S(0xc8443a), 0.008, 0.0016, 0.004, 0.015, 0.0115, -0.034);
      cy(g, bodyL, 0.0062, 0.0062, 0.046, 0, 0.008, -0.044, 0, 0, Math.PI / 2, 14);   // the hinge
      const lid = new THREE.Group(); lid.position.set(0, 0.008, -0.044); lid.rotation.x = 1.15; g.add(lid);
      bx(lid, body, 0.048, 0.009, 0.086, 0, 0.0045, -0.043);
      bx(lid, dark, 0.040, 0.0008, 0.046, 0, 0.0094, -0.040);
      bx(lid, screen, 0.034, 0.0010, 0.038, 0, 0.0100, -0.040);
      bx(lid, S(0x2b2f36), 0.012, 0.0010, 0.003, 0, 0.0100, -0.074);       // the earpiece
    },
    // BRASS KNUCKLES, lying flat: four finger rings in a row fused into a
    // curved palm bar. Brass, so it catches the key light.
    knuckles: function (g) {
      const brass = S(0xc9a44a), brassL = S(0xe6c86e);
      for (let i = 0; i < 4; i++) {
        const x = -0.0345 + i * 0.023;
        to(g, brass, 0.0115, 0.0042, x, 0.0042, 0.006, LZ, 0, 0);
        to(g, brassL, 0.0115, 0.0016, x, 0.0078, 0.006, LZ, 0, 0);        // the worn top edge
        bx(g, brass, 0.010, 0.0080, 0.012, x, 0.004, -0.0135);            // web to the bar
      }
      bx(g, brass, 0.074, 0.0084, 0.012, 0, 0.0042, -0.027);             // the palm bar
      cy(g, brass, 0.0060, 0.0060, 0.0084, -0.040, 0.0042, -0.030, 0, 0, 0, 12);
      cy(g, brass, 0.0060, 0.0060, 0.0084, 0.040, 0.0042, -0.030, 0, 0, 0, 12);
      bx(g, brassL, 0.064, 0.0012, 0.004, 0, 0.0088, -0.027);
    },
    // A HACKSAW BLADE, out of its frame: the blue bimetal strip with its
    // toothed edge and the pin holes at both ends, one end wound in black
    // tape for a grip — what it is in a cell.
    hacksaw: function (g) {
      const blue = S(0x2f5fb3), steel = S(0xc4cbd2), tape = S(0x15171a), hole = S(0x0c0d10);
      const L = 0.150, Wd = 0.0065, pts = [[-Wd, -L], [-Wd, L]];
      for (let i = 0; i < 40; i++) {                      // the teeth, along +x
        const z = L - (i / 40) * 2 * L;
        pts.push([Wd, z], [Wd + 0.0024, z - 0.0038]);
      }
      pts.push([Wd, -L]);
      put(g, gFlat("hacksaw", pts, 0.0008), blue, 0, 0, 0);
      bx(g, steel, 0.0028, 0.0009, 2 * L - 0.004, Wd + 0.0004, 0.0001, 0);   // the bright set of the teeth
      cy(g, hole, 0.0022, 0.0022, 0.0010, 0, 0.0002, L - 0.008, 0, 0, 0, 10);
      cy(g, tape, 0.0105, 0.0105, 0.075, 0, 0.0105, -L + 0.045, LZ, 0, 0, 10);
      to(g, S(0x2a2d32), 0.0108, 0.0012, 0, 0.0105, -L + 0.020, 0, 0, 0);
      to(g, S(0x2a2d32), 0.0108, 0.0012, 0, 0.0105, -L + 0.064, 0, 0, 0);
    },
    // A PRISON TATTOO GUN: a pen barrel for the tube, a cassette motor
    // bound on top with black electrical tape, a toothbrush handle for the
    // frame, a guitar-string needle out of the tip and the wires to a 9 V.
    tattoo: function (g) {
      const pen = S(0xe9ecef), penD = S(0x3f6fd0), motor = S(0xb9c0c8), motorD = S(0x30343a), tape = S(0x15171a),
            brush = S(0x3aa35a), needle = S(0xdfe5ea), red = S(0xc8392f), batt = S(0x1f2329), copper = S(0xc98a3a);
      cy(g, pen, 0.0050, 0.0050, 0.120, 0, 0.012, 0.010, LZ, 0, 0, 12);       // the pen barrel
      cn(g, penD, 0.0050, 0.016, 0, 0.012, 0.078, LZ);                       // its tip
      cy(g, needle, 0.0007, 0.0007, 0.018, 0, 0.012, 0.094, LZ, 0, 0, 6);
      bx(g, brush, 0.010, 0.006, 0.120, 0, 0.004, -0.006);                    // the toothbrush handle under it
      cy(g, motor, 0.0115, 0.0115, 0.026, 0, 0.0285, -0.034, LZ, 0, 0, 16);   // the motor on top
      cy(g, motorD, 0.0118, 0.0118, 0.004, 0, 0.0285, -0.049, LZ, 0, 0, 16);
      cy(g, motorD, 0.0030, 0.0030, 0.010, 0, 0.0285, -0.016, LZ, 0, 0, 8);  // the shaft, and the cam on it
      for (let i = 0; i < 3; i++) cy(g, tape, 0.0135, 0.0135, 0.008, 0, 0.0205, -0.044 + i * 0.022, LZ, 0, 0, 14);
      tb(g, red, "tatR", [[0.004, 0.030, -0.048], [0.010, 0.020, -0.075], [0.030, 0.006, -0.095], [0.042, 0.004, -0.112]], 0.0011, 16);
      tb(g, motorD, "tatB", [[-0.004, 0.030, -0.048], [0.000, 0.018, -0.080], [0.018, 0.006, -0.100], [0.030, 0.004, -0.114]], 0.0011, 16);
      bx(g, batt, 0.026, 0.017, 0.046, 0.040, 0.0085, -0.140, 0, 0.3, 0);       // the 9 V
      bx(g, copper, 0.0262, 0.0172, 0.010, 0.040, 0.0085, -0.162, 0, 0.3, 0);
      cy(g, motor, 0.0035, 0.0035, 0.003, 0.033, 0.0185, -0.118, 0, 0.3, 0, 8);
      cy(g, motor, 0.0035, 0.0035, 0.003, 0.046, 0.0185, -0.122, 0, 0.3, 0, 8);
    },
    // A CUP OF INSTANT NOODLES: the tapered paper cup, its red band, the
    // foil lid peeled half back, the dried block showing under it.
    cupnoodle: function (g) {
      const cup = S(0xf3f0e8), red = S(0xc8322b), redD = S(0x8f1f1a), foil = S(0xd4d8dd), noodle = S(0xe6c477);
      cy(g, cup, 0.046, 0.034, 0.080, 0, 0.040, 0, 0, 0, 0, 24);
      cy(g, red, 0.0445, 0.0385, 0.030, 0, 0.046, 0, 0, 0, 0, 24);
      cy(g, redD, 0.0470, 0.0470, 0.004, 0, 0.0795, 0, 0, 0, 0, 24);          // the rolled rim
      cy(g, noodle, 0.043, 0.043, 0.004, 0, 0.0785, 0, 0, 0, 0, 24);
      for (let i = 0; i < 6; i++) to(g, S(0xd2ab5c), 0.007, 0.0016, -0.018 + (i % 3) * 0.012, 0.0812, 0.010 + ((i / 3) | 0) * 0.012, LZ, 0, i);
      wg(g, foil, 0.047, 0.0012, Math.PI, Math.PI, 0, 0.0818, 0);              // the foil still sealed
      const peel = new THREE.Group(); peel.position.set(0, 0.0818, 0); peel.rotation.z = 0.9; g.add(peel);
      wg(peel, foil, 0.047, 0.0012, 0, Math.PI, 0, 0, 0);
      bx(peel, red, 0.010, 0.0014, 0.024, 0.040, 0.0004, 0);                  // the printed tab
    },
    // AN ENERGY BAR: the green wrapper with its crimped ends, torn open at
    // one end, the bar sticking out of it.
    snackbar: function (g) {
      const wrap = S(0x3f8f4a), band = S(0xe8c23a), crimp = S(0x2f6f38), bar = S(0x6b4426), nut = S(0xb88a52);
      bx(g, wrap, 0.040, 0.014, 0.110, 0, 0.007, -0.010);
      bx(g, band, 0.0405, 0.0145, 0.022, 0, 0.007, -0.020, 0, 0.0, 0);
      bx(g, crimp, 0.044, 0.003, 0.014, 0, 0.007, -0.070);                     // the crimped seal
      for (let i = 0; i < 5; i++) bx(g, wrap, 0.044, 0.0035, 0.0012, 0, 0.007, -0.075 + i * 0.0025);
      bx(g, bar, 0.034, 0.012, 0.034, 0, 0.007, 0.060);                         // the bar, out of the torn end
      for (let i = 0; i < 4; i++) sh(g, nut, 0.0042, -0.010 + (i % 2) * 0.016, 0.0135, 0.050 + i * 0.008, 1, 0.6, 1);
      bx(g, wrap, 0.042, 0.002, 0.012, 0.004, 0.015, 0.046, 0.5, 0.2, 0);      // the torn flap lifting
    },
    // AN ENERGY DRINK: a slim 250 ml can, the brand panel, the silver neck
    // and the ring pull on top.
    energycan: function (g) {
      const blue = S(0x2850a0), silver = S(0xc4cbd2), red = S(0xd2392f), steel = S(0x9aa3ad);
      bd(g, blue, 0.0265, 0.118, 0.063, 14);
      bd(g, silver, 0.0268, 0.040, 0.088, 14);
      bd(g, red, 0.0270, 0.012, 0.062, 14);
      bd(g, silver, 0.0225, 0.010, 0.127, 14, 0.0265);                         // the neck
      cy(g, steel, 0.0228, 0.0228, 0.003, 0, 0.1335, 0, 0, 0, 0, 14);          // the lid
      bx(g, S(0xdfe5ea), 0.007, 0.0012, 0.016, 0, 0.1355, 0.004);              // the ring pull
      cy(g, steel, 0.0228, 0.0265, 0.004, 0, 0.002, 0, 0, 0, 0, 14);
    },
    // PRUNO: fermenting fruit in a sealed bag, swollen, orange and cloudy,
    // chunks of fruit pressing at the plastic.
    pruno: function (g) {
      const bag = S(0xdfe5e2), seal = S(0x3b62a8), juice = S(0xd9892a), juiceL = S(0xeab25a), pulp = S(0xc9692a), peel = S(0xe8c23a);
      sh(g, juice, 0.060, 0, 0.022, 0, 1.0, 0.38, 1.25);
      sh(g, juiceL, 0.040, -0.010, 0.034, 0.010, 1.0, 0.26, 1.1);              // the cloud of yeast near the top
      bx(g, bag, 0.122, 0.004, 0.026, 0, 0.004, -0.082);                       // the empty plastic above the liquid
      bx(g, seal, 0.124, 0.006, 0.006, 0, 0.005, -0.094);                      // the zip
      bx(g, bag, 0.124, 0.003, 0.010, 0, 0.003, -0.102);
      const at = [[0.024, 0.040, 0.020, pulp], [-0.026, 0.036, -0.020, peel], [0.010, 0.042, -0.032, pulp], [-0.020, 0.032, 0.036, peel]];
      for (let i = 0; i < at.length; i++) {
        const d = put(g, gDod(0.011), at[i][3], at[i][0], at[i][1], at[i][2]);
        d.scale.set(1, 0.6, 1.2); d.rotation.set(i, 2 * i, 0);
      }
      sh(g, S(0xf3f1e8), 0.004, 0.030, 0.040, -0.010); sh(g, S(0xf3f1e8), 0.003, 0.034, 0.038, -0.002);   // gas bubbles
    },
    // PAINKILLERS: a blister strip, 2 x 5 tablets under domes, one popped.
    blister: function (g) {
      // the card is the printed side (deep green, the brand band) so the
      // white tablets under their domes stand off it
      const foil = S(0x8e98a4), print = S(0x2f7a58), printL = S(0x4fa37c), dome = S(0xc9d4dc), tab = S(0xf6f6f2), hole = S(0x3a3f46);
      bx(g, foil, 0.048, 0.0014, 0.096, 0, 0.0007, 0);
      bx(g, print, 0.046, 0.0003, 0.090, 0, 0.0016, 0);
      bx(g, printL, 0.046, 0.0003, 0.010, 0, 0.0019, -0.040);
      for (let r = 0; r < 5; r++) for (let c = 0; c < 2; c++) {
        const x = (c - 0.5) * 0.020, z = -0.024 + r * 0.016;
        if (r === 4 && c === 1) { cy(g, hole, 0.0062, 0.0062, 0.0006, x, 0.0016, z, 0, 0, 0, 10); continue; }
        cy(g, dome, 0.0068, 0.0068, 0.0012, x, 0.0022, z, 0, 0, 0, 10);       // the clear blister's rim
        cy(g, tab, 0.0050, 0.0060, 0.0034, x, 0.0040, z, 0, 0, 0, 10);        // the tablet seen through it
      }
    },
    // A ROPE OF SHEETS: two strips, one plain and one striped, laid round each other in a coil, knotted where one sheet meets the next.
    rope: function (g) {
      const sheet = S(0xe6e8ea), stripe = S(0x8fa6c4), knot = S(0xd3d8de);
      const mid = function (t) { const a = t * 3.1 * TAU, r = 0.074 - 0.006 * t; return t < 0.82 ? [Math.cos(a) * r, 0.014 + 0.056 * t, Math.sin(a) * r] : [Math.cos(a) * (r + (t - 0.82) * 0.34), 0.060 - (t - 0.82) * 0.26, Math.sin(a) * (r + (t - 0.82) * 0.34)]; };
      for (const s of [0, 1]) {
        const L = []; for (let i = 0; i <= 110; i++) { const t = i / 110, c = mid(t), a = t * 3.1 * TAU, w = i * 0.85 + s * Math.PI; L.push([c[0] + Math.cos(a) * Math.cos(w) * 0.0066, c[1] + Math.sin(w) * 0.0066, c[2] + Math.sin(a) * Math.cos(w) * 0.0066]); }
        tb(g, s ? stripe : sheet, "sheetRope" + s, L, 0.0088, 120);
      }
      for (const t of [0.12, 0.40, 0.66, 0.93]) { const c = mid(t), a = -t * 3.1 * TAU; sh(g, knot, 0.020, c[0], c[1], c[2], 1, 0.92, 1); for (const e of [-1, 1]) put(g, gTor(0.0145, 0.0062, 12), e > 0 ? stripe : sheet, c[0], c[1] + 0.002, c[2], 0.5 * e, a, 0.7 * e); }
    },
    // A CONTRABAND MAP: a sheet torn from a pad, folded in three and lying
    // half open, a pencil plan of the corridors on it with the way out marked.
    map: function (g) {
      const paper = S(0xe8e0c8), paperD = S(0xcfc6aa), pencil = S(0x3a3f48), red = S(0xc8392f);
      const P = 0.068, L = 0.100, T = 0.0008;
      bx(g, paper, P, T, L, 0, 0.012, 0);                                      // the middle panel
      const a = new THREE.Group(); a.position.set(-P / 2, 0.012, 0); a.rotation.z = -0.45; g.add(a);
      bx(a, paperD, P, T, L, -P / 2, 0, 0);
      const b = new THREE.Group(); b.position.set(P / 2, 0.012, 0); b.rotation.z = -0.17; g.add(b);
      bx(b, paper, P, T, L, P / 2, 0, 0);
      const y = 0.0128;
      // the plan: a corridor run, two cross corridors, the wall
      bx(g, pencil, 0.0022, 0.0004, 0.080, -0.010, y, 0);
      bx(g, pencil, 0.050, 0.0004, 0.0022, 0.004, y, -0.030);
      bx(g, pencil, 0.040, 0.0004, 0.0022, -0.004, y, 0.020);
      bx(g, pencil, 0.0022, 0.0004, 0.030, 0.022, y, 0.035);
      bx(b, pencil, 0.0022, 0.0004, 0.070, 0.020, 0.0008, 0);
      bx(b, pencil, 0.040, 0.0004, 0.0022, 0.036, 0.0008, -0.020);
      bx(a, pencil, 0.040, 0.0004, 0.0022, -0.030, 0.0008, 0.010);
      bx(b, red, 0.016, 0.0005, 0.0030, 0.050, 0.0010, 0.030, 0, 0.785, 0);   // the X
      bx(b, red, 0.016, 0.0005, 0.0030, 0.050, 0.0010, 0.030, 0, -0.785, 0);
      bx(g, red, 0.0022, 0.0005, 0.030, 0.024, y + 0.0002, -0.008, 0, 0.6, 0); // the route
    },
    // A HANDCUFF KEY: the universal key, a short tube shaft with its bit and
    // a round bow, steel, at its real 5 cm.
    cuffkey: function (g) {
      const steel = S(0xb9c0c8), steelD = S(0x6f767e);
      to(g, steel, 0.0085, 0.0026, 0, 0.0026, -0.016, LZ, 0, 0);
      cy(g, steel, 0.0024, 0.0024, 0.034, 0, 0.0026, 0.010, LZ, 0, 0, 10);
      cy(g, steelD, 0.0012, 0.0012, 0.0006, 0, 0.0026, 0.0272, LZ, 0, 0, 8);  // the hollow end
      bx(g, steel, 0.0070, 0.0024, 0.0040, 0.0045, 0.0026, 0.0225);            // the bit
      bx(g, steelD, 0.0090, 0.0012, 0.0022, 0, 0.0026, -0.006);                // the collar
    },
    baton: function (g) { if (CBZ.handTools) g.add(CBZ.handTools.lying("baton")); },
    // THE SHANK: weapons/appearances/shank.js, the exact blade a man draws
    // and stabs with (systems/actorweapons.js owns it) — never the shop knife.
    shank: function (g, C) { BUILD.gun(g, C, "Shiv", { gun: "Shiv" }); },
    // A ROLL OF CASH: notes rolled tight on their short edge, the spiral
    // showing at both ends, a rubber band round the middle, the outer note
    // springing loose.
    cashroll: function (g) {
      const m = MA(BILL.tint), paper = M(BILL.paper), edge = M(dk(BILL.paper, 0.86)), band = S(0xb8432f);
      // the outer note wrapped round the roll: an open tube carrying the face
      const tube = gRemap(G("crollT", function () { return new THREE.CylinderGeometry(0.017, 0.017, BILL_W, 18, 1, true); }), R_FACE);
      put(g, tube, m, 0, 0.017, 0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) {
        cy(g, paper, 0.0168, 0.0168, 0.0006, s * (BILL_W / 2 - 0.0002), 0.017, 0, 0, 0, Math.PI / 2, 18);
        to(g, edge, 0.0125, 0.0013, s * (BILL_W / 2 + 0.0002), 0.017, 0, 0, Math.PI / 2, 0);
        to(g, edge, 0.0075, 0.0013, s * (BILL_W / 2 + 0.0002), 0.017, 0, 0, Math.PI / 2, 0);
        cy(g, edge, 0.003, 0.003, 0.0006, s * (BILL_W / 2 + 0.0002), 0.017, 0, 0, 0, Math.PI / 2, 8);
      }
      to(g, band, 0.0174, 0.0022, 0, 0.017, 0, 0, Math.PI / 2, 0);
      const leaf = new THREE.Group(); leaf.position.set(0, 0.0005, 0.017); leaf.rotation.x = 0.10; g.add(leaf);
      put(leaf, gMoneyBox(BILL_W, 0.0005, 0.040, subR(R_FACE, 0, 0.26), R_EDGE, R_EDGE), m, 0, 0, 0.020);   // the loose end
    },
    // A PAPER PARCEL ON A STRING: the paper turned over at the ends, string both ways round it, a loop to carry it by. 30 x 20 x 13 cm.
    wrapped: function (g) {
      const kraft = S(0x9c7650), kraftD = S(0x7f5e3d), string = S(0xe6dcc4), W = 0.130, H = 0.195, L = 0.300;
      put(g, gPuck(W, L, H, 0.006, 0.0040), kraft, 0, 0, 0); bx(g, kraftD, 0.0008, H * 0.94, 0.0016, W / 2 + 0.0002, H / 2, 0.036);
      for (const e of [-1, 1]) { put(g, gFlat("wrapEnd", [[-W * 0.44, 0], [W * 0.44, 0], [0.010, H * 0.46], [-0.010, H * 0.46]], 0.0008), kraftD, 0, 0.006, e * (L / 2 + (e > 0 ? 0.0002 : 0.0010)), LX, 0, 0); }
      const loop = function (key, pts) { tb(g, string, key, pts, 0.0016, 28); };
      const r = 0.0012, x = W / 2 + r, y = H + r, z = L / 2 + r, q = 0.010;
      loop("wrapA", [[-x, 0.004, 0], [-x, H * 0.5, 0], [-x, y - q, 0], [-x + q, y, 0], [0, y, 0], [x - q, y, 0], [x, y - q, 0], [x, H * 0.5, 0], [x, 0.004, 0]]);
      loop("wrapB", [[0, 0.004, -z], [0, H * 0.5, -z], [0, y - q, -z], [0, y, -z + q], [0, y, 0], [0, y, z - q], [0, y - q, z], [0, H * 0.5, z], [0, 0.004, z]]);
      sh(g, string, 0.0052, 0, y + 0.002, 0, 1.3, 0.8, 1); for (const e of [-1, 1]) loop("wrapTail" + e, [[0, y + 0.002, 0], [e * 0.014, y + 0.006, 0.008], [e * 0.026, y + 0.001, 0.018]]);
      loop("wrapGrip", [[0, y, -0.044], [0, y + 0.034, -0.030], [0, y + 0.048, 0], [0, y + 0.034, 0.030], [0, y, 0.044]]);
    },
    // THE FOOTBALL, in two parts for the one hinge (city/warroom.js): an aluminium case in a black leather jacket, its handle at the origin.
    // "base": the tray with what is in it and the handle; "lid": from its hinge up. Thickness across x, 46 cm along z.
    football: function (g, C, name, row, opts) {
      const L = 0.46, H = 0.34, T = 0.13, top = 0.055, lt = 0.040, bt = T - lt, hide = S(0x17181b), seam = S(0x2c2e33), steel = S(0xb4b9c0), felt = S(0x3a3d44), dark = S(0x0c0d0f), gold = S(0xc2a04e);
      const slab = function (h, l, t, r, b, m, x, y, z) { return put(g, gPuck(h, l, t, r, b), m, x, y, z, 0, 0, -LZ); };        // h up, l along z, t toward +x from x
      if (opts && opts.part === "lid") {
        slab(H, L, lt, 0.024, 0.010, hide, 0, H / 2, 0); slab(H - 0.03, L - 0.03, 0.003, 0.016, 0.001, felt, -0.0022, H / 2, 0);
        slab(H - 0.070, L - 0.070, 0.0034, 0.014, 0.0012, seam, lt - 0.0012, H / 2, 0); slab(H - 0.077, L - 0.077, 0.0040, 0.012, 0.0012, hide, lt - 0.0012, H / 2, 0);
        slab(0.12, 0.20, 0.0018, 0.003, 0.0004, S(0xd9d4c3), -0.0036, H * 0.56, 0); for (let i = 0; i < 6; i++) bx(g, i ? S(0x4a4a48) : S(0x9a2320), 0.0006, i ? 0.0028 : 0.0070, 0.150 - (i * 5 % 3) * 0.024, -0.0040, H * 0.56 + 0.044 - i * 0.016, -(i * 5 % 3) * 0.012 - 0.004);   // the plate of orders inside it
        return;
      }
      const yc = -top - H / 2, x0 = -T / 2;
      slab(H, L, 0.012, 0.024, 0.004, hide, x0, yc, 0);
      put(g, G("fbWall", function () {
        const rr = function (S1, w, h, r) { const x = w / 2, y = h / 2, Q = Math.PI / 2; S1.moveTo(-x + r, -y); S1.absarc(x - r, -y + r, r, -Q, 0, false); S1.absarc(x - r, y - r, r, 0, Q, false); S1.absarc(-x + r, y - r, r, Q, 2 * Q, false); S1.absarc(-x + r, -y + r, r, 2 * Q, 3 * Q, false); return S1; };
        const s = rr(new THREE.Shape(), L, H, 0.024); s.holes.push(rr(new THREE.Path(), L - 0.024, H - 0.024, 0.014));
        const geo = new THREE.ExtrudeGeometry(s, { depth: bt - 0.010, bevelEnabled: false, curveSegments: 5 }); geo.rotateY(LZ); return geo;
      }), hide, x0 + 0.010, yc, 0);
      slab(H - 0.022, L - 0.022, 0.004, 0.014, 0.001, felt, x0 + 0.011, yc, 0);
      // the black book, its gilt title and page edges
      slab(0.235, 0.165, 0.028, 0.004, 0.0015, dark, x0 + 0.015, yc + 0.012, -0.110); bx(g, S(0xeae4d2), 0.021, 0.226, 0.004, x0 + 0.029, yc + 0.012, -0.0280); bx(g, gold, 0.0006, 0.010, 0.080, x0 + 0.0434, yc + 0.066, -0.110); bx(g, gold, 0.0006, 0.004, 0.110, x0 + 0.0434, yc + 0.046, -0.110);
      // the secure handset in its cradle, its keys beside it
      slab(0.220, 0.180, 0.012, 0.008, 0.002, seam, x0 + 0.015, yc + 0.020, 0.108);
      put(g, gTube("fbSet", [[0, 0.084, 0], [0.012, 0.062, 0], [0.017, 0, 0], [0.012, -0.062, 0], [0, -0.084, 0]], 0.0125, 20), dark, x0 + 0.040, yc + 0.020, 0.150); for (const e of [-1, 1]) cy(g, dark, 0.026, 0.029, 0.022, x0 + 0.037, yc + 0.020 + e * 0.078, 0.150, 0, 0, LZ, 16);
      for (let i = 0; i < 12; i++) slab(0.013, 0.015, 0.0036, 0.002, 0.0008, S(0xd8d5cb), x0 + 0.027, yc + 0.070 - (i / 3 | 0) * 0.019, 0.050 + (i % 3) * 0.020); bx(g, S(0x9fd0a8), 0.0010, 0.018, 0.056, x0 + 0.0275, yc + 0.102, 0.070);
      slab(0.054, 0.086, 0.0016, 0.003, 0.0004, S(0xd9d4c3), x0 + 0.015, yc - 0.128, 0.108); bx(g, S(0x9a2320), 0.0004, 0.008, 0.080, x0 + 0.0168, yc - 0.110, 0.108);                                // the card
      // the handle, the latches over the join, the stub of aerial
      const hx = x0 + bt / 2 + 0.006; tb(g, hide, "fbGrip", [[hx, -top, -0.074], [hx, -0.020, -0.070], [hx, -0.004, -0.050], [hx, 0.001, 0], [hx, -0.004, 0.050], [hx, -0.020, 0.070], [hx, -top, 0.074]], 0.0105, 28);
      for (const e of [-1, 1]) {
        put(g, gPuck(0.030, 0.030, 0.0040, 0.005, 0.0012), steel, hx, -top - 0.0004, e * 0.074);
        put(g, gPuck(0.052, 0.040, 0.0050, 0.006, 0.0015), steel, x0 + bt, -top - 0.0004, e * 0.155); put(g, gPuck(0.024, 0.022, 0.0040, 0.004, 0.0012), dark, x0 + bt + 0.008, -top + 0.0040, e * 0.155);
      }
      cy(g, dark, 0.0045, 0.0060, 0.070, x0 + bt / 2, -top + 0.035, -0.195, 0, 0, 0, 10); cy(g, dark, 0.0105, 0.0120, 0.010, x0 + bt / 2, -top + 0.004, -0.195, 0, 0, 0, 14);
    },
    // A GOLD MOLAR on its two roots: the crown swells over the neck and closes in four cusps round a dip.
    goldtooth: function (g) {
      const gold = S(0xd9a62e), root = S(0xe4ddc8);
      for (const s of [-1, 1]) put(g, gSkin("molarRoot" + s, 10, 8, function (u, v) { const a = u * TAU, r = along([0.0004, 0.0013, 0.0020, 0.0026, 0.0030], v); return [s * (0.0026 + 0.0016 * Math.sin(v * 2.6)) + Math.sin(a) * r, 0.0135 * v, Math.cos(a) * r * 1.25]; }), root, 0, 0, 0);
      put(g, gSkin("molar", 24, 16, function (u, v) {
        const a = u * TAU, sq = Math.pow(Math.pow(Math.abs(Math.sin(a)), 4) + Math.pow(Math.abs(Math.cos(a)), 4), -0.2), top = Math.max(0, (v - 0.55) / 0.45), r = v < 0.55 ? along([0.0046, 0.0052, 0.0061, 0.0066, 0.0066], v / 0.55) : 0.0066 * Math.sqrt(Math.max(0, 1 - Math.pow(top, 2.4)));
        const cusp = top > 0 ? 0.0021 * Math.sin(Math.min(1, top * 1.15) * Math.PI) * (0.35 + 0.65 * Math.pow(Math.sin(2 * a), 2)) : 0;
        return [Math.sin(a) * r * sq * 1.05, 0.0118 + (v < 0.55 ? v / 0.55 * 0.0072 : 0.0072 + 0.0012 * Math.min(1, top * 3)) + cusp, Math.cos(a) * r * sq * 0.96];
      }), gold, 0, 0, 0);
    },

    // ---- THE SHELF CATALOG (2026-10-31). OWNER: "I hate the gas stations
    //  when you put fake products. It should be empty shelves and then real
    //  assets, like an apple on the shelf that you can have in your
    //  inventory." Every one of these stands on a shop's shelf as itself (the
    //  shelf instances THIS model, city/storegoods.js), is bought off it, and
    //  is the same object in the hand, on the pavement and in the bag.
    //  Real sizes; base at y = 0; the printed face toward +Z (the aisle).

    // A BANANA: the curved finger lying on its back, the stalk and the black
    // flower tip at either end. 19 cm along the curve.
    banana: function (g) {
      const peel = S(0xf0cf45), peelD = S(0xd6ad2c), stalk = S(0x8a8a3a), tip = S(0x2e2418);
      const pts = [[-0.030, 0.019, -0.088], [-0.002, 0.019, -0.050], [0.012, 0.019, 0.0], [0.004, 0.019, 0.050], [-0.022, 0.019, 0.088]];
      tb(g, peel, "banana", pts, 0.0175, 14);
      tb(g, peelD, "bananaRib", pts.map(function (p) { return [p[0] + 0.004, p[1] + 0.012, p[2]]; }), 0.0055, 12);
      shl(g, peel, 0.0175, -0.030, 0.019, -0.088, 1, 1, 0.8);
      shl(g, peel, 0.0175, -0.022, 0.019, 0.088, 1, 1, 0.8);
      cy(g, stalk, 0.0065, 0.0085, 0.030, -0.038, 0.020, -0.112, LZ - 0.25, 0, 0, 8);
      cy(g, tip, 0.0045, 0.0065, 0.008, -0.030, 0.019, 0.106, LZ + 0.3, 0, 0, 8);
    },
    // AN ORANGE: 7.5 cm, a touch flattened, the navel and the stalk scar.
    orange: function (g) {
      const rind = S(0xf08a1c), rindD = S(0xd06f10), scar = S(0x6f7a2a);
      sh(g, rind, 0.0375, 0, 0.0355, 0, 1, 0.95, 1);
      cy(g, scar, 0.0055, 0.0055, 0.002, 0, 0.0712, 0, 0, 0, 0, 8);
      bx(g, S(0x4f8a32), 0.016, 0.002, 0.008, 0.007, 0.0715, 0.002, 0, 0.6, 0.2);
    },
    // BOTTLED WATER: a 500 ml PET bottle, 6.6 cm x 21 cm. The clear plastic is
    // the pale blue of water seen through it; the wrap-around label and the
    // cap are the brand's blue, the ribs are what say "plastic bottle".
    waterbottle: function (g) {
      const pet = S(0xcfe4ef), petD = S(0xa9cde0), label = S(0x2a74c4), labelL = S(0xf4f8fb), cap = S(0x1f5cb4);
      la(g, pet, "h2o", [[0.026, 0], [0.033, 0.008], [0.033, 0.135], [0.030, 0.150], [0.020, 0.172], [0.0135, 0.186], [0.0135, 0.196], [0.0001, 0.196]], 0, 0, 0, 12);
      bd(g, label, 0.0336, 0.058, 0.088, 12);
      bd(g, labelL, 0.0338, 0.012, 0.094, 12);
      for (const y of [0.030, 0.045, 0.140]) bd(g, petD, 0.0338, 0.003, y, 12);
      cy(g, cap, 0.0150, 0.0150, 0.016, 0, 0.203, 0, 0, 0, 0, 10);
      bd(g, cap, 0.0170, 0.003, 0.1945, 10);                               // the tamper ring
    },
    // A SODA CAN: 355 ml, 6.6 cm x 12.2 cm, the domed foot, the necked lid
    // and the ring pull; a red can with the white wave round it.
    sodacan: function (g) {
      const red = S(0xc81f2a), white = S(0xf4f2ee), alu = S(0xc4cbd2), aluD = S(0x9aa3ad);
      la(g, alu, "canFoot", [[0.0001, 0.003], [0.024, 0.0], [0.031, 0.004], [0.033, 0.011]], 0, 0, 0, 12);
      bd(g, red, 0.033, 0.097, 0.0595, 12);
      put(g, gBand(0.0333, 0.0333, 0.010, 12), white, 0, 0.066, 0, 0, 0, 0.10);
      put(g, gBand(0.0333, 0.0333, 0.004, 12), white, 0, 0.050, 0, 0, 0, -0.08);
      la(g, alu, "canNeck", [[0.033, 0.108], [0.030, 0.115], [0.0275, 0.1205], [0.0275, 0.1225]], 0, 0, 0, 12);
      cy(g, aluD, 0.0262, 0.0262, 0.002, 0, 0.1205, 0, 0, 0, 0, 12);
      bx(g, alu, 0.010, 0.0012, 0.020, 0, 0.1225, 0.006);
      cy(g, aluD, 0.003, 0.003, 0.0012, 0, 0.1226, -0.008, 0, 0, 0, 8);
    },
    // A SANDWICH: one wedge, standing on its crust, the CUT FACE to the front
    // (+Z): bread, lettuce, ham, cheese, bread, in a card base with a label.
    sandwich: function (g) {
      const bread = S(0xead7a8), crust = S(0xb98a4e), let1 = S(0x6aa84f), ham = S(0xe29a98), chz = S(0xf1c43c);
      const W = 0.115, H = 0.105;
      const sw = new THREE.Group(); sw.rotation.y = -Math.PI / 2; sw.position.set(0, 0.004, 0); g.add(sw);
      // (inside the turned group, local X is world +Z: the cut face)
      put(sw, gPrism(W, H, 0.022, -W / 2), bread, 0, 0, 0.024);
      put(sw, gPrism(W, H, 0.022, -W / 2), bread, 0, 0, -0.024);
      put(sw, gPrism(W * 0.98, H * 0.98, 0.009, -W * 0.49), let1, 0.0, 0.0, 0.009);
      put(sw, gPrism(W * 0.97, H * 0.97, 0.009, -W * 0.485), ham, 0.0, 0.0, 0.0);
      put(sw, gPrism(W * 0.98, H * 0.98, 0.008, -W * 0.49), chz, 0.0, 0.0, -0.009);
      bx(sw, crust, 0.006, H, 0.067, -W / 2 - 0.002, H / 2, 0);              // the crust down the back
      bx(sw, crust, W, 0.005, 0.067, 0, 0.0025, 0);                           // and under
      bx(g, S(0xd9c9a2), 0.074, 0.004, 0.125, 0, 0.002, 0);                   // the card tray
      bx(g, S(0xf2f0e8), 0.050, 0.030, 0.0012, 0, 0.040, -0.0605);            // the label on the back
      bx(g, S(0x2f6f3a), 0.050, 0.008, 0.0014, 0, 0.051, -0.0607);
    },
    // A BAG OF CHIPS: a pillowed foil bag, crimped top and bottom, the brand
    // band across it and a few chips on the window. 17 x 24 cm.
    chipbag: function (g) {
      const bag = S(0xd3262e), band = S(0xf3c43a), chip = S(0xe8b456), seal = S(0xc9ced4), ink = S(0x2b1d14);
      pw(g, bag, 0.17, 0.24, 0.062, 0, 0, 0);
      pw(g, band, 0.1712, 0.086, 0.0655, 0, 0.082, 0, true);              // the brand stripe, all the way across
      for (const y of [0.0045, 0.2355]) bx(g, seal, 0.172, 0.009, 0.006, 0, y, 0);
      for (let i = 0; i < 3; i++) {
        const c = cy(g, chip, 0.016, 0.016, 0.003, -0.026 + i * 0.026, 0.120 + (i % 2) * 0.012, 0.0345, LZ, 0, 0.2 * i, 10);
        c.scale.set(1, 1, 0.8);
      }
      bx(g, ink, 0.090, 0.012, 0.002, 0, 0.190, 0.022);
    },
    // Sealed kibble pouch. Two-tone gussets, rolled seal and a bone
    // emblem sized to read at shelf distance even on the lower shelf LOD.
    dogfood: function (g) {
      const ochre = S(0xefaa31), cream = S(0xffebbb), navy = S(0x20324b);
      pw(g, navy, 0.169, 0.244, 0.085, 0, 0, 0, true);
      pw(g, ochre, 0.171, 0.060, 0.087, 0, 0.033, 0, true);
      bx(g, navy, 0.169, 0.012, 0.011, 0, 0.244, 0);
      bx(g, cream, 0.078, 0.024, 0.006, 0, 0.155, 0.044, 0, 0, 0.22);
      for (const a of [-1, 1]) for (const b of [-1, 1])
        cy(g, cream, 0.014, 0.014, 0.006, a*0.037, 0.155 + a*0.008 + b*0.009, 0.044, LZ, 0, 0, 10);
    },
    // Refrigerated twin pack. White rim, two marbled cuts and a
    // price sleeve. Opaque geometry avoids a clear film draw per pack.
    meatpack: function (g) {
      const pad = S(0xeee7db), red = S(0xa83a3c), fat = S(0xf2ae96);
      bx(g, pad, 0.208, 0.023, 0.148, 0, 0.0115, 0);
      for (const sign of [-1,1]) {
        const x = sign*0.047;
        const cut = cy(g, red, 0.044, 0.044, 0.019, x, 0.031, 0, 0, 0, 0, 12);
        cut.scale.z = 1.43;
        bx(g, fat, 0.006, 0.0015, 0.09, x-0.009, 0.041, 0, 0, 0.25, 0);
        bx(g, fat, 0.005, 0.0015, 0.063, x+0.018, 0.041, 0, 0, -0.19, 0);
      }
      bx(g, S(0x264434), 0.212, 0.046, 0.036, 0, 0.023, 0.031);
      bx(g, pad, 0.058, 0.002, 0.028, 0.061, 0.047, 0.031);
    },
    // BEEF JERKY: a stand-up pouch, black, the clear window showing the
    // strips, a zip across the top.
    jerky: function (g) {
      const bag = S(0x24201d), win = S(0x8a3b22), winD = S(0x5e2414), band = S(0xe2722a), seal = S(0x3a3532);
      pw(g, bag, 0.13, 0.19, 0.052, 0, 0, 0, true);
      bx(g, win, 0.070, 0.070, 0.003, 0, 0.088, 0.0262);
      for (let i = 0; i < 3; i++) bx(g, winD, 0.008, 0.060, 0.0034, -0.022 + i * 0.022, 0.088, 0.0265, 0, 0, 0.25 - i * 0.2);
      pw(g, band, 0.1302, 0.026, 0.0535, 0, 0.130, 0, true);
      bx(g, seal, 0.132, 0.008, 0.006, 0, 0.186, 0);
    },
    // GUM: a pack of sticks lying flat, the foil end showing.
    gum: function (g) {
      const pack = S(0x2fae8a), band = S(0xf4f6f4), foil = S(0xc9ced4);
      bx(g, pack, 0.024, 0.016, 0.074, 0, 0.008, 0);
      bx(g, band, 0.0244, 0.0164, 0.018, 0, 0.008, 0.008);
      bx(g, foil, 0.020, 0.012, 0.004, 0, 0.008, 0.0385);
    },
    // A CANDY BAR: the sealed wrapper lying flat, crimped at both ends, the
    // chocolate-brown wrap with its red brand panel. 14 cm.
    candybar: function (g) {
      const wrap = S(0x5a2a1a), panel = S(0xc8262e), ink = S(0xf2e6c8), crimp = S(0x47210f);
      bx(g, wrap, 0.040, 0.014, 0.126, 0, 0.007, 0);
      bx(g, panel, 0.0404, 0.0144, 0.052, 0, 0.007, 0.008);
      bx(g, ink, 0.022, 0.0005, 0.024, 0, 0.0145, 0.008);
      for (const s of [-1, 1]) {
        bx(g, crimp, 0.042, 0.004, 0.010, 0, 0.007, s * 0.068);
        for (let i = 0; i < 4; i++) bx(g, wrap, 0.043, 0.0045, 0.0012, 0, 0.007, s * (0.064 + i * 0.0025));
      }
    },
    // MILK: a half-gallon gable-top carton, 9.5 x 25 cm, the blue band, the
    // gable roof and the sealed fin along its ridge.
    milk: function (g) {
      const card = S(0xf4f4f0), blue = S(0x2a64b0), blueL = S(0x8cb4e0), fin = S(0xe6e6e0);
      const W = 0.095, H = 0.19;
      bx(g, card, W, H, W, 0, H / 2, 0);
      bx(g, blue, W + 0.001, 0.050, W + 0.001, 0, 0.115, 0);
      bx(g, blueL, W + 0.0014, 0.010, W + 0.0014, 0, 0.082, 0);
      bx(g, blue, 0.040, 0.030, 0.0014, 0, 0.040, W / 2 + 0.0007);           // the drop on the front
      put(g, gPrism(W, 0.045, W), card, 0, H, 0).rotation.y = Math.PI / 2;     // the gable, ridge across X
      bx(g, fin, W, 0.016, 0.004, 0, H + 0.052, 0);                            // the sealed fin
    },
    // CEREAL: the 28 cm family box standing, the front a bowl on a coloured
    // field under the brand band.
    cereal: function (g) {
      const box = S(0xd8442a), band = S(0xf4d03c), bowl = S(0xf2ead6), milk = S(0xfafaf6), flake = S(0xd9973a), ink = S(0x2a1a14);
      const W = 0.19, H = 0.28, D = 0.065;
      bx(g, box, W, H, D, 0, H / 2, 0);
      bx(g, band, W - 0.016, 0.050, 0.0012, 0, 0.232, D / 2 + 0.0006);
      bx(g, ink, 0.110, 0.012, 0.0014, 0, 0.234, D / 2 + 0.0008);
      const b = cy(g, bowl, 0.060, 0.042, 0.0012, 0, 0.085, D / 2 + 0.0006, LZ, 0, 0, 16); b.scale.set(1.15, 1, 0.55);
      const m = cy(g, milk, 0.054, 0.054, 0.0014, 0, 0.112, D / 2 + 0.0008, LZ, 0, 0, 16); m.scale.set(1.1, 1, 0.22);
      for (let i = 0; i < 7; i++) bx(g, flake, 0.016, 0.010, 0.0016, -0.045 + i * 0.015, 0.118 + (i % 3) * 0.006, D / 2 + 0.001, 0, 0, 0.5 * i);
      bx(g, S(0xf4f2ee), 0.040, 0.016, 0.0014, 0.055, 0.025, D / 2 + 0.0007);   // the net-weight flash
    },
    // A HOT DOG in its paper boat: the split bun, the frank, the mustard.
    hotdog: function (g) {
      const tray = S(0xf2efe6), trayD = S(0xc8322b), bun = S(0xdca660), bunL = S(0xeac48a), frank = S(0xa8452a), mustard = S(0xf0c419);
      bx(g, tray, 0.070, 0.004, 0.170, 0, 0.002, 0);
      for (const s of [-1, 1]) bx(g, tray, 0.004, 0.026, 0.170, s * 0.035, 0.013, 0);
      for (const s of [-1, 1]) bx(g, trayD, 0.0044, 0.006, 0.170, s * 0.035, 0.022, 0);
      shl(g, bun, 0.030, -0.014, 0.026, 0, 0.62, 0.82, 2.6);
      shl(g, bun, 0.030, 0.014, 0.026, 0, 0.62, 0.82, 2.6);
      shl(g, bunL, 0.020, -0.016, 0.040, 0, 0.55, 0.45, 3.4);
      cy(g, frank, 0.0115, 0.0115, 0.160, 0, 0.044, 0, LZ, 0, 0, 10);
      shl(g, frank, 0.0115, 0, 0.044, 0.080); shl(g, frank, 0.0115, 0, 0.044, -0.080);
      tb(g, mustard, "mustard", [[0.000, 0.0565, -0.060], [0.006, 0.0565, -0.040], [-0.006, 0.0565, -0.020], [0.006, 0.0565, 0.0], [-0.006, 0.0565, 0.020], [0.006, 0.0565, 0.040], [0.0, 0.0565, 0.060]], 0.0028, 20);
    },
    // MOTOR OIL: the quart bottle, flat-sided, the neck off to one corner,
    // black with the amber label.
    motoroil: function (g) {
      const body = S(0x1d1e22), label = S(0xe8a81c), labelD = S(0x2a2a2e), cap = S(0xd8b41e);
      const W = 0.105, H = 0.215, D = 0.060;
      bx(g, body, W, H - 0.020, D, 0, (H - 0.020) / 2, 0);
      const sh2 = bx(g, body, W * 0.70, 0.030, D, -W * 0.15, H - 0.028, 0, 0, 0, 0.25);
      sh2.scale.set(1, 1, 0.96);
      cy(g, body, 0.0145, 0.0145, 0.016, -W * 0.30, H - 0.004, 0, 0, 0, 0, 12);
      cy(g, cap, 0.0165, 0.0165, 0.020, -W * 0.30, H + 0.012, 0, 0, 0, 0, 12);
      bx(g, label, W - 0.012, 0.110, 0.0012, 0, 0.085, D / 2 + 0.0006);
      bx(g, labelD, W - 0.030, 0.020, 0.0014, 0, 0.110, D / 2 + 0.0008);
      bx(g, S(0xb92a24), W - 0.030, 0.010, 0.0014, 0, 0.060, D / 2 + 0.0008);
      bx(g, S(0x3a3d44), 0.008, 0.120, D * 0.6, W / 2 - 0.006, 0.090, 0);         // the level window
    },
    // BATTERIES: four AAs in a blister on a hang card, the card standing.
    batteries: function (g) {
      const card = S(0x1d1d22), copper = S(0xc8782a), copperL = S(0xe8a050), cell = S(0x26262a), top = S(0xc9ced4), blister = S(0xdde6ea);
      bx(g, card, 0.090, 0.150, 0.0025, 0, 0.075, -0.010);
      bx(g, copper, 0.090, 0.040, 0.0028, 0, 0.130, -0.010);
      cy(g, S(0x08090b), 0.006, 0.006, 0.003, 0, 0.140, -0.010, LZ, 0, 0, 10);     // the hang hole
      bx(g, blister, 0.072, 0.064, 0.016, 0, 0.050, -0.002);
      for (let i = 0; i < 4; i++) {
        const x = -0.0225 + i * 0.015;
        cy(g, cell, 0.0071, 0.0071, 0.050, x, 0.050, 0.0, 0, 0, 0, 8);
        put(g, gBand(0.0072, 0.0072, 0.016, 8), copperL, x, 0.068, 0.0);
        cy(g, top, 0.0028, 0.0028, 0.002, x, 0.076, 0.0, 0, 0, 0, 6);
      }
      bx(g, S(0xf4f2ee), 0.050, 0.008, 0.003, 0, 0.098, -0.008);
    },
    // A NEWSPAPER, folded in half and lying flat: the masthead, the lead
    // photo and the column rules of the front page.
    newspaper: function (g) {
      const paper = S(0xe9e5d8), paperD = S(0xd4cfbf), ink = S(0x26282c), grey = S(0x8d9096), photo = S(0x5a6878);
      const W = 0.285, L = 0.300;
      bx(g, paperD, W, 0.008, L, 0, 0.004, 0);
      bx(g, paper, W, 0.002, L, 0, 0.009, 0);
      cy(g, paperD, 0.005, 0.005, W, 0, 0.005, -L / 2, 0, 0, Math.PI / 2, 8);    // the fold
      const y = 0.0102;
      bx(g, ink, W - 0.030, 0.0006, 0.032, 0, y, L / 2 - 0.030);                   // the masthead
      bx(g, ink, W - 0.030, 0.0006, 0.002, 0, y, L / 2 - 0.052);
      bx(g, photo, 0.150, 0.0006, 0.105, -0.050, y, 0.040);                       // the lead photo
      bx(g, ink, 0.150, 0.0006, 0.012, -0.050, y, 0.110 - 0.014);                 // the headline
      // the columns of type: a grey block per column with the gutters between
      for (let c = 0; c < 2; c++) bx(g, grey, 0.052, 0.0005, 0.105, 0.060 + c * 0.060, y, 0.042);
      bx(g, grey, 0.150, 0.0005, 0.070, -0.050, y, -0.060);
      for (let r = 0; r < 4; r++) bx(g, paper, 0.290, 0.0004, 0.004, 0, y + 0.0002, 0.075 - r * 0.026);   // the paragraph breaks
    },
    // A FIRST AID KIT: the red soft zip pouch with the white cross, the zip
    // round its edge and the carry strap on top. 20 x 13 x 7 cm.
    firstaid: function (g) {
      const red = S(0xc8262e), redD = S(0x9a1c22), white = S(0xf6f6f2), zip = S(0x2a2c30), pull = S(0xc9ced4);
      const W = 0.200, H = 0.130, D = 0.070;
      bx(g, red, W, H, D - 0.012, 0, H / 2, 0);
      bx(g, red, W - 0.010, H - 0.010, D, 0, H / 2, 0);
      bx(g, zip, W + 0.002, 0.006, 0.008, 0, H - 0.008, 0);                     // the zip over the top
      for (const s of [-1, 1]) bx(g, zip, 0.008, H - 0.016, 0.008, s * (W / 2 + 0.0005), H / 2, 0);
      bx(g, pull, 0.006, 0.020, 0.003, W / 2 - 0.020, H - 0.020, D / 2 + 0.002);
      bx(g, white, 0.054, 0.016, 0.0014, 0, H / 2, D / 2 + 0.0008);              // the cross
      bx(g, white, 0.016, 0.054, 0.0014, 0, H / 2, D / 2 + 0.0008);
      bx(g, redD, 0.090, 0.010, 0.022, 0, H + 0.004, 0);                          // the strap
    },
    // DUCT TAPE: the silver roll lying flat, the brown card core inside it,
    // the free end lifted off the side.
    ducttape: function (g) {
      const tape = S(0xa9aeb4), tapeD = S(0x7f858c), core = S(0xb08a55);
      la(g, tape, "tape", [[0.036, 0.0], [0.050, 0.0], [0.050, 0.048], [0.036, 0.048], [0.036, 0.0]], 0, 0, 0, 18);
      la(g, core, "tapeCore", [[0.032, 0.0], [0.036, 0.0], [0.036, 0.048], [0.032, 0.048], [0.032, 0.0]], 0, 0, 0, 18);
      bx(g, tapeD, 0.030, 0.048, 0.0016, 0.012, 0.024, 0.0505, 0, 0.2, 0);       // the lifted end
    },
    // THE FLASHLIGHT: weapons/flashlight.js, the torch a guard carries and
    // the one the player lights (systems/playerflashlight.js) — never a wrench.
    flashlight: function (g) {
      if (!CBZ.buildFlashlight) { cy(g, S(0x2a2d32), 0.016, 0.016, 0.16, 0, 0.016, 0, LZ, 0, 0, 12); return; }
      const m = CBZ.buildFlashlight({ lit: false });
      g.add(m);
      const b = new THREE.Box3().setFromObject(m);
      if (isFinite(b.min.y)) m.position.y = -b.min.y;
    },

    // ---- WHAT PEOPLE PAWN, and what an electronics store sells. These sat in
    //  the bag (and on the pawnbroker's shelves) as a drawstring POUCH.

    // AN ELECTRIC GUITAR, lying on its back: the offset double-cut body, the
    // pickguard, two pickups, the bridge, the neck and the headstock. 1 m.
    eguitar: function (g) {
      const body = S(0xa81f2a), bodyD = S(0x6e1018), guard = S(0xf2f0e8), pick = S(0x15171b), chrome = S(0xc9ced4),
            maple = S(0xd9b27a), rose = S(0x3a2418), fret = S(0xc9ced4);
      const T = 0.042, y = T / 2;
      const lb = cy(g, body, 0.168, 0.168, T, 0, y, 0.250, 0, 0, 0, 22); lb.scale.set(1, 1, 0.92);
      const ub = cy(g, body, 0.138, 0.138, T, 0, y, 0.080, 0, 0, 0, 20); ub.scale.set(1, 1, 0.90);
      const w1 = cy(g, body, 0.040, 0.040, T, 0.112, y, 0.004, 0, 0, 0, 10); w1.scale.set(1, 1, 1.8);   // the horns
      const w2 = cy(g, body, 0.036, 0.036, T, -0.110, y, 0.030, 0, 0, 0, 10); w2.scale.set(1, 1, 1.6);
      cy(g, bodyD, 0.170, 0.170, 0.004, 0, 0.002, 0.250, 0, 0, 0, 22).scale.set(1, 1, 0.92);
      const pg = cy(g, guard, 0.092, 0.092, 0.002, -0.034, T + 0.001, 0.215, 0, 0, 0, 18); pg.scale.set(1, 1, 1.3);
      for (const z of [0.150, 0.250]) bx(g, pick, 0.075, 0.008, 0.020, 0, T + 0.004, z);
      bx(g, chrome, 0.085, 0.010, 0.022, 0, T + 0.005, 0.330);                     // the bridge
      for (let i = 0; i < 3; i++) cy(g, chrome, 0.010, 0.010, 0.014, 0.080 - i * 0.002, T + 0.007, 0.300 + i * 0.040, 0, 0, 0, 10);
      bx(g, maple, 0.054, 0.024, 0.470, 0, 0.026, -0.250);                       // the neck
      bx(g, rose, 0.052, 0.006, 0.430, 0, 0.040, -0.240);                        // the fretboard
      for (let i = 0; i < 12; i++) bx(g, fret, 0.052, 0.0016, 0.002, 0, 0.0435, -0.040 - i * 0.033);
      const hs = bx(g, maple, 0.090, 0.016, 0.170, 0.010, 0.022, -0.560, 0, 0.10, 0);
      hs.scale.set(1, 1, 1);
      for (let i = 0; i < 6; i++) cy(g, chrome, 0.006, 0.006, 0.020, 0.044, 0.034, -0.490 - i * 0.024, 0, 0, 0, 8);
      for (let i = 0; i < 6; i++) bx(g, fret, 0.0008, 0.0008, 0.870, -0.017 + i * 0.0068, 0.0455, -0.090);
    },
    // AN ACOUSTIC GUITAR, lying on its back: the spruce top on a figure-eight
    // of mahogany sides, the sound hole and rosette, the bridge, the neck.
    aguitar: function (g) {
      const top = S(0xdcab69), side = S(0x7a4224), hole = S(0x120d0a), ros = S(0xe9dcc0), bridge = S(0x2a1810),
            neck = S(0x7a4224), board = S(0x2a1810), fret = S(0xc9ced4), bone = S(0xeee6d2), chrome = S(0xc9ced4);
      const T = 0.100;
      for (const p of [[0.195, 0.270, 0.92], [0.150, 0.060, 0.90]]) {
        cy(g, side, p[0], p[0], T - 0.004, 0, (T - 0.004) / 2, p[1], 0, 0, 0, 24).scale.set(1, 1, p[2]);
        cy(g, top, p[0] - 0.002, p[0] - 0.002, 0.004, 0, T - 0.002, p[1], 0, 0, 0, 24).scale.set(1, 1, p[2]);
      }
      cy(g, ros, 0.054, 0.054, 0.0014, 0, T + 0.0006, 0.105, 0, 0, 0, 22);
      cy(g, hole, 0.045, 0.045, 0.0018, 0, T + 0.0008, 0.105, 0, 0, 0, 22);
      bx(g, bridge, 0.150, 0.008, 0.030, 0, T + 0.003, 0.330);
      bx(g, bone, 0.070, 0.004, 0.003, 0, T + 0.008, 0.325);
      bx(g, neck, 0.054, 0.026, 0.420, 0, T - 0.016, -0.300);
      bx(g, board, 0.052, 0.006, 0.400, 0, T - 0.001, -0.290);
      for (let i = 0; i < 12; i++) bx(g, fret, 0.052, 0.0016, 0.002, 0, T + 0.0025, -0.110 - i * 0.026);
      bx(g, board, 0.080, 0.016, 0.170, 0, T - 0.012, -0.590);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) cy(g, chrome, 0.006, 0.006, 0.022, s * 0.048, T - 0.012, -0.540 - i * 0.040, 0, 0, Math.PI / 2, 8);
      for (let i = 0; i < 6; i++) bx(g, fret, 0.0008, 0.0008, 0.920, -0.017 + i * 0.0068, T + 0.004, -0.120);
    },
    // A GUITAR AMP: a combo, black tolex, the grille cloth, the gold control
    // strip along the top with its knobs, the strap handle, metal corners.
    amp: function (g) {
      const tolex = S(0x1b1b1d), grille = S(0x4a4640), gold = S(0xc8a050), knob = S(0x0e0f10), metal = S(0xc9ced4), piping = S(0xe8e2d2);
      const W = 0.460, H = 0.420, D = 0.240;
      bx(g, tolex, W, H, D, 0, H / 2, 0);
      bx(g, grille, W - 0.050, H - 0.120, 0.004, 0, (H - 0.120) / 2 + 0.025, D / 2 + 0.002);
      bx(g, piping, W - 0.046, 0.004, 0.006, 0, H - 0.093, D / 2 + 0.002);
      bx(g, gold, W - 0.040, 0.060, 0.004, 0, H - 0.050, D / 2 + 0.002);
      for (let i = 0; i < 7; i++) cy(g, knob, 0.010, 0.012, 0.018, -0.170 + i * 0.050, H - 0.050, D / 2 + 0.012, LZ, 0, 0, 10);
      bx(g, S(0xe8e2d2), 0.060, 0.018, 0.003, 0.150, 0.300, D / 2 + 0.004);        // the badge
      bx(g, knob, 0.180, 0.020, 0.032, 0, H + 0.010, 0);                           // the handle
      for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1])
        bx(g, metal, 0.030, 0.030, 0.030, sx * (W / 2 - 0.012), sy ? H - 0.012 : 0.012, sz * (D / 2 - 0.012));
    },
    // A FLAT TV: a 32" panel on its two feet (the set a pawnbroker has six
    // of), the black glass, the thin bezel, the logo under the screen.
    flattv: function (g) {
      const back = S(0x1d1f23), glass = S(0x0e1116), sheen = S(0x26324a), foot = S(0x2a2d32), logo = S(0x8d9198);
      const W = 0.730, H = 0.430, D = 0.040, lift = 0.065;
      bx(g, back, W, H, D, 0, lift + H / 2, -0.010);
      bx(g, glass, W - 0.016, H - 0.016, 0.004, 0, lift + H / 2, D / 2 - 0.008);
      bx(g, sheen, W * 0.42, H - 0.030, 0.0008, -W * 0.12, lift + H / 2, D / 2 - 0.0055, 0, 0, 0);
      bx(g, back, 0.300, 0.200, 0.050, 0, lift + H * 0.45, -0.045);                // the electronics bulge
      bx(g, logo, 0.040, 0.006, 0.002, 0, lift + 0.006, D / 2 - 0.009);
      for (const s of [-1, 1]) {
        bx(g, foot, 0.022, lift + 0.040, 0.020, s * 0.280, (lift + 0.040) / 2, 0, 0.0, 0, 0);
        bx(g, foot, 0.040, 0.012, 0.170, s * 0.280, 0.006, 0.010);
      }
    },
    // A TOOLBOX: pressed red steel, 41 cm along Z, 19 wide: a body with a step
    // rolled round it, a lid with a flat ridge and two pressed panels, a long
    // hinge at the back, two over-centre latches in front, a bar handle.
    toolbox: function (g) {
      const red = S(0xc0281e), redD = S(0x8a1a14), black = S(0x1c1d20), chrome = S(0xc9ced4);
      const W = 0.190, H = 0.180, L = 0.410, B = H - 0.062;
      if (PHONE) {
        bx(g, red, W, B, L, 0, B / 2, 0);
        bx(g, redD, W + 0.004, 0.006, L + 0.004, 0, B, 0);
        put(g, G("tbxLid0", function () { return tbxLid(THREE, W, H - B, L, 0); }), red, 0, B, 0);
        for (const s of [-1, 1]) { bx(g, chrome, 0.006, 0.040, 0.030, W / 2 + 0.002, B, s * 0.125); bx(g, black, 0.012, 0.030, 0.012, 0, H + 0.008, s * 0.080); }
        bx(g, black, 0.024, 0.018, 0.172, 0, H + 0.026, 0);
        return;
      }
      const rubber = S(0x26272a), edge = S(0xd8443a);
      put(g, G("tbxBody", function () { return tbxSlab(THREE, [[-W / 2 + 0.006, 0.004], [W / 2 - 0.006, 0.004], [W / 2, 0.012], [W / 2, B - 0.030], [W / 2 - 0.004, B - 0.026], [W / 2 - 0.004, B], [-W / 2 + 0.004, B], [-W / 2 + 0.004, B - 0.026], [-W / 2, B - 0.030], [-W / 2, 0.012]], L, 0.0030); }), red);
      put(g, G("tbxLid1", function () { return tbxLid(THREE, W, H - B, L, 0.0030); }), red, 0, B, 0);
      bx(g, redD, W - 0.004, 0.0030, L - 0.004, 0, B, 0);                                   // the dark gap under the lid
      // a rolled bead round the foot, four rubber feet
      put(g, G("tbxFoot", function () { return tbxSlab(THREE, [[-W / 2 - 0.0015, 0.010], [W / 2 + 0.0015, 0.010], [W / 2 + 0.0015, 0.016], [-W / 2 - 0.0015, 0.016]], L + 0.003, 0.0012); }), redD);
      for (const x of [-1, 1]) for (const z of [-1, 1]) cy(g, rubber, 0.010, 0.011, 0.006, x * (W / 2 - 0.022), 0.003, z * (L / 2 - 0.024));
      for (const s of [-1, 1]) {
        // panels pressed into the long sides and the ends, spot welds up each corner
        put(g, G("tbxPanel", function () { return tbxSlab(THREE, [[-0.0012, 0.026], [0.0012, 0.026], [0.0012, B - 0.040], [-0.0012, B - 0.040]], L - 0.060, 0.0010); }), edge, s * (W / 2 + 0.0002), 0, 0);
        bx(g, edge, W - 0.050, B - 0.070, 0.0020, 0, B / 2 - 0.004, s * (L / 2 + 0.0002));
        for (const y of [0.030, 0.058, 0.086]) for (const x of [-1, 1]) cy(g, redD, 0.0026, 0.0026, 0.0010, x * (W / 2 - 0.012), y, s * (L / 2 + 0.0004), Math.PI / 2, 0, 0, 8);
        // LATCH: a plate riveted to the body, the lever folded down over it, the wire loop hooked on the lid's catch
        const z = s * 0.125, X = W / 2;
        bx(g, chrome, 0.0020, 0.030, 0.034, X + 0.0008, B - 0.026, z);
        bx(g, chrome, 0.0060, 0.034, 0.022, X + 0.0052, B - 0.020, z, 0, 0, -0.10);
        bx(g, chrome, 0.0040, 0.006, 0.026, X + 0.0088, B - 0.037, z, 0, 0, 0.50);
        for (const e of [-1, 1]) { bx(g, chrome, 0.0022, 0.024, 0.0022, X + 0.0034, B + 0.004, z + e * 0.0120); cy(g, redD, 0.0022, 0.0022, 0.0012, X + 0.0022, B - 0.038, z + e * 0.0135, 0, 0, Math.PI / 2, 8); }
        bx(g, chrome, 0.0060, 0.0030, 0.0262, X + 0.0034, B + 0.0160, z);
        bx(g, chrome, 0.0050, 0.0080, 0.0180, X + 0.0012, B + 0.0120, z);
        // HANDLE: a folded bracket under two screws at each end
        put(g, G("tbxBracket", function () { return tbxSlab(THREE, [[-0.013, 0], [0.013, 0], [0.009, 0.030], [0.004, 0.037], [-0.004, 0.037], [-0.009, 0.030]], 0.0030, 0.0006); }), chrome, 0, H - 0.001, s * 0.082);
        bx(g, chrome, 0.030, 0.0022, 0.024, 0, H + 0.0008, s * 0.092);
        for (const x of [-1, 1]) cy(g, redD, 0.0030, 0.0034, 0.0018, x * 0.010, H + 0.0026, s * 0.095, 0, 0, 0, 8);
      }
      cy(g, chrome, 0.0050, 0.0050, 0.176, 0, H + 0.0270, 0, Math.PI / 2, 0, 0, 10);
      put(g, G("tbxGrip", function () {
        const v = [[0.0060, -0.070], [0.0118, -0.068]]; for (let i = 0; i < 7; i++) { const y = -0.058 + i * 0.0175; v.push([0.0128, y], [0.0128, y + 0.0110], [0.0112, y + 0.0128], [0.0112, y + 0.0157]); } v.push([0.0118, 0.068], [0.0060, 0.070]);
        const q = new THREE.LatheGeometry(v.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 14); q.rotateX(Math.PI / 2); return q;
      }), black, 0, H + 0.0270, 0);
      // HINGE down the back: the pin and its knuckles
      cy(g, chrome, 0.0020, 0.0020, L - 0.030, -W / 2 - 0.0016, B, 0, Math.PI / 2, 0, 0, 8);
      for (let i = 0; i < 9; i++) cy(g, i % 2 ? red : redD, 0.0038, 0.0038, 0.038, -W / 2 - 0.0016, B, -0.168 + i * 0.042, Math.PI / 2, 0, 0, 10);
      // the maker's plate, its two rivets
      bx(g, black, 0.0016, 0.024, 0.076, W / 2 + 0.0016, B * 0.46, 0); bx(g, chrome, 0.0018, 0.0040, 0.058, W / 2 + 0.0018, B * 0.46 + 0.0040, 0); bx(g, chrome, 0.0018, 0.0018, 0.040, W / 2 + 0.0018, B * 0.46 - 0.0040, 0);
    },
    // A CAMERA: a DSLR body, the grip, the pentaprism hump, the mode dial,
    // the lens with its rings and glass, facing +Z.
    camera: function (g) {
      const K = toolKit(), t = about(g), body = S(0x26272b), skin = S(0x35373b), ring = S(0x3a3c42), glass = S(0x24324a), red = S(0xc8262e), chrome = S(0x9aa3ad), dark = S(0x111214);
      if (!K || PHONE) {
        bx(g, body, 0.138, 0.084, 0.056, 0, 0.0440, 0); bx(g, skin, 0.034, 0.086, 0.074, 0.053, 0.0450, 0.006); bx(g, body, 0.060, 0.026, 0.052, -0.008, 0.098, -0.003);
        cy(g, ring, 0.014, 0.014, 0.009, -0.046, 0.0905, -0.002, 0, 0, 0, 12); cy(g, chrome, 0.006, 0.006, 0.006, 0.050, 0.0920, 0.026, 0, 0, 0, 8);
        cy(g, dark, 0.034, 0.034, 0.088, -0.008, 0.046, 0.068, LZ, 0, 0, 16); cy(g, ring, 0.0355, 0.0355, 0.020, -0.008, 0.046, 0.060, LZ, 0, 0, 16);
        cy(g, red, 0.0345, 0.0345, 0.002, -0.008, 0.046, 0.098, LZ, 0, 0, 16); cy(g, glass, 0.027, 0.027, 0.002, -0.008, 0.046, 0.1125, LZ, 0, 0, 16);
        bx(g, glass, 0.0660, 0.0440, 0.0020, -0.0120, 0.0370, -0.0285);
        return;
      }
      const n = sg(36, 14), R = sg(28, 14);          // (a shelf's are coarser)
      // the body from the front, its shoulders rounded off; the leather round it; the grip swelling out ahead of the shutter
      K.prof(t, "cam.body", [[-0.066, 0.002], [0.066, 0.002], [0.069, 0.010], [0.069, 0.074], [0.060, 0.086], [-0.058, 0.086], [-0.069, 0.076], [-0.069, 0.010]], 0.050, body, { axis: "z", bevel: 0.0040 });
      K.prof(t, "cam.skin", [[-0.0685, 0.014], [0.0685, 0.014], [0.0685, 0.064], [-0.0685, 0.064]], 0.0512, skin, { axis: "z", bevel: 0.0006 });
      K.prof(t, "cam.grip", [[-0.024, 0.003], [0.038, 0.003], [0.046, 0.012], [0.048, 0.060], [0.044, 0.078], [0.030, 0.087], [-0.024, 0.087]], 0.032, skin, { bevel: 0.0070, x: -0.0530 });
      // the prism, its shoe, the pop-up flash's seam; the maker's plate left blank
      K.prof(t, "cam.prism", [[-0.032, 0.080], [0.032, 0.080], [0.028, 0.098], [0.018, 0.112], [-0.018, 0.112], [-0.028, 0.098]], 0.052, body, { axis: "z", bevel: 0.0040, x: 0.008, z: 0.003 });
      K.prof(t, "cam.shoe", [[-0.0105, 0.1115], [0.0105, 0.1115], [0.0105, 0.1155], [0.0070, 0.1155], [0.0070, 0.1135], [-0.0070, 0.1135], [-0.0070, 0.1155], [-0.0105, 0.1155]], 0.018, chrome, { axis: "z", bevel: 0, x: 0.008, z: 0.012 });
      // top plate: mode dial, shutter in its collar, a command dial
      K.prof(t, "cam.dial" + n, K.ribs(0.0140, 0.0130, sg(20, 10)), 0.0090, ring, { axis: "z", bevel: 0.0010, rx: Math.PI / 2, x: 0.0460, y: 0.0905, z: 0.002 });
      cy(t, chrome, 0.0105, 0.0105, 0.0008, 0.0460, 0.0953, 0.002, 0, 0, 0, 16);
      cy(t, ring, 0.0085, 0.0095, 0.0060, -0.0500, 0.0890, -0.026, 0.25, 0, 0, 14); cy(t, chrome, 0.0058, 0.0058, 0.0040, -0.0500, 0.0930, -0.027, 0.25, 0, 0, 14);
      // the lens: mount, focus and zoom rings knurled, the red line, the glass sunk in its barrel
      const LX0 = 0.008, LY = 0.046;
      K.lathe(t, "cam.lens" + R, [[0.0340, 0.020], [0.0340, 0.030], [0.0320, 0.031], [0.0320, 0.036], [0.0338, 0.037], [0.0338, 0.092], [0.0352, 0.096], [0.0352, 0.112], [0.0330, 0.1135], [0.0290, 0.1135], [0.0260, 0.1040], [0.0220, 0.1000]], R, dark, LX0, LY, 0);
      K.prof(t, "cam.zoom" + n, K.ribs(0.0354, 0.0342, n), 0.0200, ring, { axis: "z", bevel: 0.0008, x: LX0, y: LY, z: -0.0520 });
      K.prof(t, "cam.focus" + n, K.ribs(0.0350, 0.0341, n), 0.0120, ring, { axis: "z", bevel: 0.0008, x: LX0, y: LY, z: -0.0780 });
      K.lathe(t, "cam.red" + R, [[0.0353, 0.0970], [0.0356, 0.0972], [0.0356, 0.0988], [0.0353, 0.0990]], R, red, LX0, LY, 0);
      K.lathe(t, "cam.glass", [[0.0265, 0.0990], [0.0200, 0.1035], [0.0100, 0.1060], [0, 0.1068]], 20, glass, LX0, LY, 0);
      // the back: the screen, the eyepiece, a row of keys; lugs for the strap
      bx(t, dark, 0.0720, 0.0480, 0.0030, 0.0120, 0.0370, 0.0262); bx(t, glass, 0.0640, 0.0420, 0.0010, 0.0120, 0.0370, 0.0282);
      bx(t, dark, 0.0300, 0.0180, 0.0090, 0.0080, 0.0920, 0.0310); bx(t, glass, 0.0170, 0.0100, 0.0010, 0.0080, 0.0920, 0.0360);
      for (let i = 0; i < 4; i++) cy(t, ring, 0.0036, 0.0036, 0.0020, -0.0420, 0.0580 - i * 0.0120, 0.0264, LZ, 0, 0, 8);
      for (const e of [-1, 1]) to(t, chrome, 0.0055, 0.0011, e * 0.0715, 0.0760, 0, 0, 0, 0);
    },
    // A GAME CONSOLE lying flat, the controller beside it.
    console: function (g) {
      const shell = S(0x1c1d21), top = S(0x2a2c31), led = S(0x3a8ee8), pad = S(0x232428), btn = S(0x9aa3ad);
      bx(g, shell, 0.290, 0.055, 0.240, 0, 0.0275, -0.040);
      bx(g, top, 0.280, 0.004, 0.230, 0, 0.057, -0.040);
      bx(g, led, 0.200, 0.004, 0.003, 0, 0.030, 0.0815);
      bx(g, shell, 0.030, 0.010, 0.003, -0.110, 0.030, 0.0815);
      const c = new THREE.Group(); c.position.set(0.040, 0, 0.140); c.rotation.y = -0.35; g.add(c);
      bx(c, pad, 0.110, 0.024, 0.055, 0, 0.012, 0);
      for (const s of [-1, 1]) sh(c, pad, 0.026, s * 0.052, 0.012, 0.016, 1, 0.5, 1.2);
      for (const s of [-1, 1]) cy(c, btn, 0.008, 0.008, 0.008, s * 0.018, 0.026, 0.006, 0, 0, 0, 8);
      for (let i = 0; i < 4; i++) cy(c, [S(0x4fae5a), S(0xc8443a), S(0x3a7ae8), S(0xe8c23a)][i], 0.0035, 0.0035, 0.004, 0.040 + (i % 2 ? 0.008 : -0.008) * (i < 2 ? 1 : 0), 0.025, (i >= 2 ? (i === 2 ? 0.008 : -0.008) : 0), 0, 0, 0, 8);
    },
    // A BOOMBOX: the silver body, two speaker cones with their dust caps, the
    // cassette deck between, the handle arching over the top.
    boombox: function (g) {
      const body = S(0xb9bec4), bodyD = S(0x5a5f66), cone = S(0x1d1e22), cap = S(0x3a3c42), deck = S(0x2a2c30), handle = S(0x2a2c30);
      const W = 0.460, H = 0.240, D = 0.120;
      bx(g, body, W, H, D, 0, H / 2, 0);
      for (const s of [-1, 1]) {
        cy(g, bodyD, 0.078, 0.078, 0.004, s * 0.140, 0.110, D / 2 + 0.002, LZ, 0, 0, 20);
        cy(g, cone, 0.068, 0.050, 0.010, s * 0.140, 0.110, D / 2 + 0.002, LZ, 0, 0, 20);
        cy(g, cap, 0.020, 0.020, 0.006, s * 0.140, 0.110, D / 2 + 0.006, LZ, 0, 0, 12);
      }
      bx(g, deck, 0.120, 0.075, 0.006, 0, 0.100, D / 2 + 0.002);
      bx(g, S(0x8aa0b4), 0.090, 0.040, 0.002, 0, 0.104, D / 2 + 0.005);
      for (let i = 0; i < 6; i++) bx(g, bodyD, 0.016, 0.010, 0.010, -0.050 + i * 0.020, H - 0.012, 0.030);
      const h = put(g, gTorArc(0.180, 0.010, Math.PI, 14), handle, 0, H - 0.030, -0.020);
      h.scale.set(1, 0.32, 1);
      for (const s of [-1, 1]) bx(g, bodyD, 0.020, 0.040, 0.030, s * 0.180, H + 0.002, -0.020);
    },
    // SPEAKERS: a pair of bookshelf speakers, walnut cabinets, the black
    // baffle with the tweeter over the woofer.
    speakers: function (g) {
      const wood = S(0x5a3a22), baffle = S(0x17181b), cone = S(0x2a2c30), dome = S(0xc9ced4), ring = S(0x8d9198);
      for (const s of [-1, 1]) {
        const x = s * 0.095;
        bx(g, wood, 0.160, 0.260, 0.200, x, 0.130, 0);
        bx(g, baffle, 0.152, 0.252, 0.004, x, 0.130, 0.1015);
        cy(g, ring, 0.058, 0.058, 0.004, x, 0.090, 0.104, LZ, 0, 0, 18);
        cy(g, cone, 0.052, 0.034, 0.012, x, 0.090, 0.104, LZ, 0, 0, 18);
        cy(g, dome, 0.016, 0.016, 0.006, x, 0.090, 0.108, LZ, 0, 0, 10);
        cy(g, ring, 0.020, 0.020, 0.004, x, 0.200, 0.104, LZ, 0, 0, 12);
        sh(g, dome, 0.012, x, 0.200, 0.106, 1, 1, 0.5);
      }
    },
    // A POWER DRILL standing on its battery: the yellow motor housing along
    // Z, the black grip, the trigger, the chuck and the bit.
    drill: function (g) {
      const K = toolKit(), yel = S(0xe0a81c), black = S(0x1d1f22), chrome = S(0xb4bac0);
      if (!K || PHONE) {
        bx(g, black, 0.074, 0.042, 0.142, 0, 0.022, -0.002); bx(g, yel, 0.070, 0.026, 0.136, 0, 0.057, -0.002);
        bx(g, black, 0.046, 0.120, 0.052, 0, 0.125, -0.018, -0.12, 0, 0); bx(g, black, 0.016, 0.034, 0.018, 0, 0.146, 0.028);
        cy(g, yel, 0.0355, 0.0355, 0.134, 0, 0.198, -0.021, LZ, 0, 0, 14); cy(g, black, 0.030, 0.030, 0.020, 0, 0.198, 0.056, LZ, 0, 0, 12);
        cy(g, black, 0.012, 0.022, 0.046, 0, 0.198, 0.090, LZ, 0, 0, 12); cy(g, chrome, 0.003, 0.003, 0.076, 0, 0.198, 0.151, LZ, 0, 0, 6);
        return;
      }
      const t = about(g), rub = K.fin("rubber"), Y = 0.198;
      // the battery slid on under the grip, its latch and the seam
      K.prof(t, "drill.pack", [[-0.066, 0.002], [0.062, 0.002], [0.070, 0.012], [0.070, 0.042], [-0.074, 0.042], [-0.074, 0.012]], 0.074, black, { bevel: 0.0060 });
      K.prof(t, "drill.foot", [[-0.072, 0.045], [0.070, 0.045], [0.064, 0.062], [0.026, 0.070], [-0.052, 0.070], [-0.066, 0.060]], 0.070, yel, { bevel: 0.0060 });
      for (const e of [-1, 1]) bx(t, S(0xb03024), 0.006, 0.016, 0.030, e * 0.0370, 0.030, 0.020);
      // the shell in one piece with the grip, black rubber where the palm goes, the trigger under the gearbox
      K.prof(t, "drill.grip", [[0.022, 0.066], [0.018, 0.100], [0.020, 0.130], [0.034, 0.160], [0.046, Y - 0.010], [-0.058, Y - 0.010], [-0.056, 0.160], [-0.042, 0.120], [-0.040, 0.066]], 0.046, yel, { bevel: 0.0100 });
      K.prof(t, "drill.palm", [[-0.018, 0.074], [-0.020, 0.120], [-0.034, 0.164], [-0.060, 0.176], [-0.0615, 0.162], [-0.0470, 0.120], [-0.0450, 0.074]], 0.0480, rub, { bevel: 0.0080 });
      K.prof(t, "drill.trig", [[0.018, 0.120], [0.032, 0.122], [0.040, 0.136], [0.044, 0.160], [0.030, 0.162]], 0.0180, black, { bevel: 0.0030 });
      cy(t, black, 0.0045, 0.0045, 0.0560, 0, 0.170, -0.018, 0, 0, Math.PI / 2, 10);                      // which way it turns
      K.lathe(t, "drill.motor", [[0, -0.088], [0.0220, -0.088], [0.0310, -0.082], [0.0345, -0.070], [0.0355, -0.020], [0.0355, 0.034], [0.0320, 0.044], [0.0300, 0.046]], 22, yel, 0, Y, 0);
      const vents = []; for (let i = 0; i < 5; i++) { const f = -0.074 + i * 0.009; vents.push([[f, -0.012], [f + 0.0045, -0.012], [f + 0.0045, 0.014], [f, 0.014]]); }
      K.prof(t, "drill.vents", vents, 0.0720, black, { bevel: 0, y: Y });
      K.prof(t, "drill.badge", [[-0.014, -0.010], [0.030, -0.010], [0.030, 0.010], [-0.014, 0.010]], 0.0722, black, { bevel: 0.0006, y: Y });
      K.heads(t, "drill", [[-0.034, 0.1880, 0.0036, 0.0230, 0.6], [0.034, 0.1840, 0.0036, 0.0230, 1.9], [-0.030, 0.0820, 0.0036, 0.0240, 0.3]], K.fin("parker"));
      // the clutch ring, the keyless chuck, the twist bit
      K.prof(t, "drill.clutch", K.ribs(0.0300, 0.0282, 24), 0.0200, black, { axis: "z", bevel: 0.0014, y: Y, z: -0.0560 });
      K.prof(t, "drill.sleeve", K.ribs(0.0225, 0.0212, 16), 0.0240, black, { axis: "z", bevel: 0.0014, y: Y, z: -0.0800 });
      K.lathe(t, "drill.chuck", [[0.0210, 0.0910], [0.0190, 0.0930], [0.0120, 0.1120], [0.0060, 0.1160], [0, 0.1160]], 18, chrome, 0, Y, 0);
      const twist = []; for (let i = 0; i <= 14; i++) twist.push([i % 2 ? 0.0034 : 0.0022, 0.1160 + i * 0.0048]); twist.push([0, 0.1900]);
      K.lathe(t, "drill.bit", twist, 8, chrome, 0, Y, 0);
    },
    /* A SPINNING ROD, 2.6 m, standing: y = 0 is the reel seat, where the hand
       closes; the butt is 45 cm under it, the reel and the rings on +Z, the side
       that hangs under the rod when it is tipped forward. city/fishing.js puts it
       in an angler's hands and on the rests, city/beach.js on the pier's rail.
       lean: how far he tips it out over the water. crank: its knob, for the other hand (+X, his left). */
    fishrod: function (g) {
      g.userData.hold = { kg: 0.5, how: "rod", grip: [0, 0.004, 0], r: 0.0118, box: [0.12, 2.6, 0.2], lean: 0.95, crank: [0.060, -0.006, 0.109], tip: [0, 2.146, 0.0046] };
      const K = toolKit(), blank = S(0x2c3a36), cork = S(0xb98d5c), black = S(0x17181a), chrome = S(0xb4bac0), wrap = S(0x8c2f26), TIP = 2.150;
      if (!K || PHONE) {
        cy(g, blank, 0.0020, 0.0070, TIP - 0.2, 0, 0.2 + (TIP - 0.2) / 2, 0, 0, 0, 0, 4); cy(g, cork, 0.0120, 0.0150, 0.660, 0, -0.122, 0, 0, 0, 0, 5);
        cy(g, black, 0.0240, 0.0240, 0.058, 0, 0.040, 0.050, 0, 0, 0, 6); bx(g, chrome, 0.060, 0.008, 0.046, 0.030, -0.006, 0.075);
        return;
      }
      const turned = function (key, pts, seg, m) { seg = sg(seg, 5); K.lathe(g, "rod." + key + seg, pts, seg, m, 0, 0, 0, { axis: "y" }); };
      turned("butt", [[0, -0.452], [0.0140, -0.450], [0.0156, -0.440], [0.0156, -0.412], [0.0140, -0.408]], 12, black);
      turned("rear", [[0.0136, -0.410], [0.0142, -0.320], [0.0128, -0.220], [0.0142, -0.130], [0.0124, -0.100]], 12, cork);
      turned("seat", [[0.0110, -0.102], [0.0122, -0.098], [0.0112, -0.090], [0.0108, 0.050], [0.0124, 0.056], [0.0124, 0.066], [0.0108, 0.070]], 12, black);
      turned("fore", [[0.0130, 0.068], [0.0136, 0.110], [0.0118, 0.180], [0.0082, 0.206]], 12, cork);
      turned("check", [[0.0084, 0.204], [0.0090, 0.206], [0.0090, 0.212], [0.0070, 0.214]], 10, chrome);
      turned("blank", [[0.0066, 0.206], [0.0052, 0.900], [0.0034, 1.500], [0.0018, 2.000], [0.0012, TIP], [0, TIP]], 6, blank);
      // the rings, large to small, each whipped on in red
      [[0.62, 0.0170], [0.98, 0.0120], [1.28, 0.0088], [1.54, 0.0066], [1.76, 0.0052], [1.95, 0.0044], [TIP - 0.004, 0.0036]].forEach(function (q, i) {
        const r = q[1], bk = lerpAt([[0.206, 0.0066], [0.9, 0.0052], [1.5, 0.0034], [2.0, 0.0018], [TIP, 0.0012]], q[0]);
        to(g, chrome, r, Math.max(0.0007, r * 0.11), 0, q[0], bk + r * (i === 6 ? 0.9 : 1.75), LZ, 0, 0);
        turned("wrap" + i, [[bk + 0.0002, q[0] - 0.022], [bk + 0.0010, q[0] - 0.018], [bk + 0.0010, q[0] + 0.018], [bk + 0.0002, q[0] + 0.022]], 6, wrap);
        if (i < 6) for (const e of [-1, 1]) bx(g, chrome, 0.0014, 0.0012, r * 1.5, e * r * 0.30, q[0] + e * 0.004, bk + r * 0.55, 0, -e * 0.32, 0);
      });
      // the reel under the seat: foot and stem, gearbox, rotor, the spool full of line, the bail, the crank
      bx(g, black, 0.0110, 0.0600, 0.0040, 0, 0.000, 0.0125); bx(g, black, 0.0080, 0.0160, 0.0420, 0, 0.000, 0.0330);
      sh(g, black, 0.0200, 0, -0.006, 0.0620, 0.80, 1.15, 0.95);
      const reel = function (key, pts, seg, m) { seg = sg(seg, 8); K.lathe(g, "rod." + key + seg, pts, seg, m, 0, 0, 0.0620, { axis: "y" }); };
      reel("rotor", [[0, 0.010], [0.0230, 0.012], [0.0250, 0.018], [0.0250, 0.036], [0.0230, 0.038], [0, 0.038]], 18, black);
      reel("spool", [[0.0140, 0.036], [0.0220, 0.040], [0.0200, 0.043], [0.0196, 0.060], [0.0224, 0.063], [0.0216, 0.067], [0.0120, 0.068], [0, 0.072]], 18, chrome);
      reel("line", [[0.0201, 0.0435], [0.0206, 0.0440], [0.0206, 0.0590], [0.0201, 0.0595]], 18, S(0xb7cf6a));
      { const b = to(g, chrome, 0.0300, 0.0011, 0, 0.046, 0.0620, 0, Math.PI / 2, 0); if (b) b.rotation.set(0.5, Math.PI / 2, 0); }
      cy(g, chrome, 0.0034, 0.0034, 0.0340, 0.0290, -0.006, 0.0620, 0, 0, Math.PI / 2, 8); bx(g, chrome, 0.0060, 0.0090, 0.0540, 0.0450, -0.006, 0.0860); cy(g, black, 0.0070, 0.0080, 0.0260, 0.0600, -0.006, 0.1090, 0, 0, Math.PI / 2, 12);
      // the line itself, off the spool and up through the rings
      put(g, gTube("rodline", [[0, 0.060, 0.0820], [0, 0.62, 0.0360], [0, 0.98, 0.0260], [0, 1.54, 0.0148], [0, TIP - 0.004, 0.0046]], 0.0005, 14), S(0xc9dc8c));
    },
    // THE REST it stands in: a post off a foot plate, a rubbered fork, a cup behind for the butt
    rodrest: function (g) {
      const steel = S(0x4a5057), rub = S(0x17181a), post = 0.400;
      if (PHONE) { bx(g, steel, 0.022, post, 0.022, 0, post / 2, 0); bx(g, rub, 0.060, 0.030, 0.014, 0, post + 0.008, 0); bx(g, steel, 0.030, 0.008, 0.420, 0, 0.004, -0.200); bx(g, rub, 0.044, 0.066, 0.044, 0, 0.044, -0.394, 0.8, 0, 0); return; }
      bx(g, steel, 0.120, 0.008, 0.120, 0, 0.004, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) cy(g, S(0x9aa3ad), 0.006, 0.006, 0.006, a * 0.045, 0.011, b * 0.045, 0, 0, 0, 6);
      cy(g, steel, 0.0110, 0.0110, post, 0, 0.008 + post / 2, 0, 0, 0, 0, 12);
      for (const e of [-1, 1]) { cy(g, steel, 0.0060, 0.0060, 0.0560, e * 0.0200, post + 0.030, 0, 0, 0, -e * 0.45, 8); cy(g, rub, 0.0084, 0.0084, 0.0280, e * 0.0265, post + 0.046, 0, 0, 0, -e * 0.45, 8); }
      bx(g, steel, 0.030, 0.008, 0.420, 0, 0.012, -0.200);
      cy(g, rub, 0.0230, 0.0190, 0.0700, 0, 0.044, -0.394, 0.8, 0, 0, 14);
    },

    /* ---- WHAT EACH TRADE KEEPS (city/trades.js): the liquor store's bottles,
       the newsagent's rack, the baker's tray, a galley's bowls, the chandler's
       and the feed store's hardware, the barber's shelf. Same rules as the
       shelf catalog above: real size, base at y = 0, printed face toward +Z;
       print that lies flat has its head at -Z (city/storegoods.js stands it
       up in a rack). */
    beer: function (g) { longneck(g, 0, 0, true); },
    // SIX of them in their card carrier: the handle panel down the middle
    sixpack: function (g) {
      const card = S(0xa8231f), kraft = S(0xb98a52), cream = S(0xefe6cf), W = 0.206, D = 0.140;
      for (let i = 0; i < 6; i++) longneck(g, -0.066 + (i % 3) * 0.066, i < 3 ? -0.034 : 0.034, false);
      bx(g, kraft, W, 0.004, D, 0, 0.002, 0);
      for (const s of [-1, 1]) {
        bx(g, card, W, 0.096, 0.003, 0, 0.050, s * D / 2);
        bx(g, cream, W + 0.0008, 0.012, 0.0032, 0, 0.020, s * D / 2);
        const seal = cy(g, cream, 0.030, 0.030, 0.0016, 0, 0.060, s * (D / 2 + 0.002), LZ, 0, 0, 18); seal.scale.set(1.5, 1, 1);
        cy(g, S(0xd9b04a), 0.017, 0.017, 0.0024, 0, 0.060, s * (D / 2 + 0.002), LZ, 0, 0, 14);
        put(g, gFlat("sixEnd", [[-0.070, 0], [0.070, 0], [0.070, 0.096], [0.006, 0.188], [-0.006, 0.188], [-0.070, 0.096]], 0.003), card, s * W / 2 - (s > 0 ? 0.003 : 0), 0.002, 0, LZ, Math.PI, LZ);
      }
      bx(g, kraft, W, 0.186, 0.003, 0, 0.095, 0);
      for (const s of [-1, 1]) bx(g, kraft, 0.058, 0.040, 0.004, s * 0.074, 0.206, 0);   // the hand hole between them
      bx(g, kraft, W, 0.030, 0.005, 0, 0.240, 0);
    },
    wine: function (g) {
      const glass = S(0x1c2e1c), foil = S(0x5a1420), label = S(0xefe8d6), gold = S(0xc9a44a), ink = S(0x2a2420);
      la(g, glass, "claret", [[0.0001, 0.004], [0.030, 0.0], [0.0372, 0.006], [0.0378, 0.180], [0.0368, 0.194], [0.0290, 0.214], [0.0180, 0.232], [0.0145, 0.248], [0.0142, 0.290], [0.0158, 0.292], [0.0158, 0.298], [0.0001, 0.299]], 0, 0, 0, 16);
      bd(g, foil, 0.0156, 0.056, 0.270, 14, 0.0162);
      cy(g, foil, 0.0168, 0.0168, 0.010, 0, 0.296, 0, 0, 0, 0, 14);
      bd(g, label, 0.0384, 0.082, 0.098, 16);
      for (const y of [0.060, 0.136]) bd(g, gold, 0.0387, 0.0022, y, 16);
      // the estate on the label: a house between two cypresses, the vintage under it
      bx(g, ink, 0.022, 0.010, 0.0016, 0, 0.112, 0.0386);
      put(g, gPrism(0.026, 0.007, 0.0018), foil, 0, 0.117, 0.0387);
      bx(g, ink, 0.030, 0.0020, 0.0014, 0, 0.096, 0.0386);
      bx(g, foil, 0.018, 0.0060, 0.0014, 0, 0.082, 0.0386);
    },
    whiskey: function (g) {
      const amber = S(0x9a4f14), foot = S(0xe6d3ae), label = S(0xf0e6cc), black = S(0x17181a), gold = S(0xd2a64a);
      put(g, gRRect(0.084, 0.058, 0.012, 0.014), foot, 0, 0, 0);                     // the thick clear foot
      put(g, gRRect(0.082, 0.056, 0.012, 0.142), amber, 0, 0.013, 0);
      la(g, amber, "whShoulder", [[0.034, 0.0], [0.030, 0.009], [0.0155, 0.022], [0.0145, 0.052]], 0, 0.154, 0, 16);
      put(g, gRRect(0.072, 0.047, 0.012, 0.008), amber, 0, 0.154, 0);
      bd(g, gold, 0.0160, 0.004, 0.206, 14);
      cy(g, black, 0.0185, 0.0175, 0.028, 0, 0.222, 0, 0, 0, 0, 16);                  // the stopper
      bx(g, black, 0.066, 0.100, 0.0010, 0, 0.076, 0.0283);
      bx(g, label, 0.061, 0.060, 0.0014, 0, 0.066, 0.0285);
      bx(g, gold, 0.061, 0.0020, 0.0018, 0, 0.100, 0.0285);
      for (const [w, y, m] of [[0.044, 0.112, label], [0.034, 0.080, black], [0.040, 0.052, black]]) bx(g, m, w, 0.0045, 0.0018, 0, y, 0.0286);
      cy(g, gold, 0.0075, 0.0075, 0.0020, 0, 0.066, 0.0287, LZ, 0, 0, 12);             // the seal
    },
    vodka: function (g) {
      const frost = S(0xd8e6ee), blue = S(0x1f4f9a), silver = S(0xc4ccd4), white = S(0xf6f8fa);
      la(g, frost, "vodka", [[0.0001, 0.002], [0.036, 0.0], [0.0385, 0.005], [0.0385, 0.206], [0.0345, 0.220], [0.0180, 0.232], [0.0150, 0.241], [0.0150, 0.262], [0.0001, 0.262]], 0, 0, 0, 16);
      bd(g, blue, 0.0389, 0.092, 0.108, 16);
      for (const y of [0.066, 0.150]) bd(g, silver, 0.0392, 0.0040, y, 16);
      cy(g, silver, 0.0168, 0.0168, 0.034, 0, 0.276, 0, 0, 0, 0, 14);
      bd(g, blue, 0.0171, 0.003, 0.266, 14);
      cy(g, white, 0.0160, 0.0160, 0.0016, 0, 0.122, 0.0384, LZ, 0, 0, 16);           // the pole star on the label
      for (const a of [0, 0.785]) for (const q of [0, 1]) bx(g, blue, q ? 0.0024 : 0.024 - a * 0.012, q ? 0.024 - a * 0.012 : 0.0024, 0.0022, 0, 0.122, 0.0390, 0, 0, a);
      bx(g, white, 0.040, 0.010, 0.0014, 0, 0.084, 0.0386);
    },
    rum: function (g) {
      const glass = S(0x3a1a0c), straw = S(0xc79a55), strawD = S(0x8f6a34), label = S(0xefe3c4), red = S(0xa82a22), cork = S(0xb48452);
      la(g, glass, "rum", [[0.0001, 0.004], [0.040, 0.0], [0.046, 0.008], [0.046, 0.122], [0.040, 0.146], [0.022, 0.163], [0.0165, 0.173], [0.0158, 0.208], [0.0178, 0.210], [0.0178, 0.220], [0.0001, 0.220]], 0, 0, 0, 16);
      bd(g, straw, 0.0474, 0.056, 0.034, 16);                                        // the woven jacket
      for (let i = 0; i < 5; i++) to(g, strawD, 0.0474, 0.0016, 0, 0.008 + i * 0.013, 0, LZ, 0, 0);
      bd(g, label, 0.0465, 0.046, 0.092, 16);
      bd(g, red, 0.0468, 0.012, 0.106, 16);
      put(g, gFlat("sail", [[-0.012, 0], [0.012, 0], [0.002, -0.020], [-0.004, -0.018]], 0.0016), S(0x2b3a55), 0, 0.078, 0.0462, Math.PI / 2, 0, 0);   // a sloop
      cy(g, red, 0.0186, 0.0186, 0.006, 0, 0.206, 0, 0, 0, 0, 14);                    // the wax
      cy(g, cork, 0.0140, 0.0125, 0.020, 0, 0.229, 0, 0, 0, 0, 12);
    },
    milkshake: function (g) {
      const glass = S(0xcfdfe6), shake = S(0xeaa9b4), cream = S(0xfbf6ea), red = S(0xc8262e), white = S(0xf6f4ee);
      la(g, glass, "sundaeFoot", [[0.0001, 0.0], [0.036, 0.0], [0.037, 0.004], [0.014, 0.012], [0.011, 0.024], [0.022, 0.036]], 0, 0, 0, 16);
      la(g, shake, "sundaeCup", [[0.021, 0.034], [0.029, 0.052], [0.0375, 0.138]], 0, 0, 0, 16);
      bd(g, glass, 0.0405, 0.024, 0.146, 16, 0.0380);
      sh(g, cream, 0.036, 0, 0.158, 0, 1, 0.55, 1);
      sh(g, cream, 0.025, 0.003, 0.176, 0, 1, 0.6, 1);
      sh(g, cream, 0.013, 0.002, 0.190, 0, 1, 0.8, 1);
      sh(g, red, 0.0085, 0.002, 0.204, 0.001);
      tb(g, S(0x5a7a34), "cherryStem", [[0.002, 0.210, 0.001], [0.005, 0.222, 0], [0.012, 0.230, -0.002]], 0.0009, 8);
      cy(g, white, 0.0042, 0.0042, 0.150, 0.026, 0.175, -0.010, -0.10, 0, -0.20, 8);
      for (let i = 0; i < 4; i++) cy(g, red, 0.0044, 0.0044, 0.008, 0.0325 + i * 0.0032, 0.206 + i * 0.0155, -0.0135 - i * 0.0016, -0.10, 0, -0.20, 8);
    },
    cigar: function (g) {
      const leaf = S(0x6a3d20), leafD = S(0x4a2814), red = S(0xa8231f), gold = S(0xd9b04a);
      cy(g, leaf, 0.0098, 0.0095, 0.126, 0, 0.0100, 0.004, LZ, 0, 0, 14);
      sh(g, leaf, 0.0095, 0, 0.0100, -0.059, 1, 1, 0.9);
      cy(g, leafD, 0.0086, 0.0086, 0.0020, 0, 0.0100, 0.0675, LZ, 0, 0, 12);          // the cut foot
      cy(g, leaf, 0.0040, 0.0040, 0.0026, 0.001, 0.0100, 0.0677, LZ, 0, 0, 8);
      const seam = []; for (let i = 0; i <= 14; i++) { const a = i * 0.95; seam.push([Math.cos(a) * 0.0097, 0.0100 + Math.sin(a) * 0.0097, -0.052 + i * 0.0085]); }
      tb(g, leafD, "cigarSeam", seam, 0.0005, 42);                                    // the wrapper leaf, wound
      put(g, gBand(0.0103, 0.0103, 0.018, 14), red, 0, 0.0100, -0.034, LZ, 0, 0);
      for (const z of [-0.043, -0.025]) put(g, gBand(0.0105, 0.0105, 0.0022, 14), gold, 0, 0.0100, z, LZ, 0, 0);
      cy(g, gold, 0.0050, 0.0050, 0.0016, 0, 0.0204, -0.034, 0, 0, 0, 10);
    },
    // A GLOSSY, lying flat, its head at -Z: the masthead, the cover face, the
    // coverlines down the side, the bar code. 21 x 27.5 cm.
    magazine: function (g) {
      const W = 0.210, L = 0.275, y = 0.0052, sky = S(0x2a7f96), white = S(0xf6f4ee), yel = S(0xf2c23a), ink = S(0x17181c), skin = S(0xc98f68), hair = S(0x2a1a14), coat = S(0xb5302a);
      bx(g, S(0xe9e6dc), W - 0.003, 0.0038, L - 0.003, 0.001, 0.0019, 0);
      bx(g, sky, W, 0.0012, L, 0, 0.0044, 0);
      bx(g, S(0x1f6376), 0.0016, 0.0050, L, -W / 2, 0.0025, 0);
      put(g, gFlat("magBust", [[-0.066, 0.100], [-0.058, 0.052], [-0.024, 0.030], [0.024, 0.030], [0.058, 0.052], [0.066, 0.100]], 0.0008), coat, 0.012, y, 0.036);
      cy(g, hair, 0.037, 0.037, 0.0008, 0.012, y + 0.0005, -0.010, 0, 0, 0, 18).scale.set(1, 1, 1.18);
      cy(g, skin, 0.029, 0.029, 0.0012, 0.012, y + 0.0008, 0.002, 0, 0, 0, 18).scale.set(1, 1, 1.28);
      bx(g, skin, 0.022, 0.0010, 0.030, 0.012, y + 0.0006, 0.046);
      for (const s of [-1, 1]) bx(g, ink, 0.017, 0.0006, 0.010, 0.012 + s * 0.0105, y + 0.0017, -0.002);   // her sunglasses
      bx(g, S(0xa8231f), 0.014, 0.0006, 0.004, 0.012, y + 0.0017, 0.020);
      for (let i = 0; i < 5; i++) bx(g, yel, 0.028, 0.0010, 0.034, -0.078 + i * 0.039, y + 0.0004, -0.110);  // the masthead's letters
      for (const [i, w] of [[0, 0.026], [2, 0.026], [4, 0.026]]) bx(g, sky, 0.008, 0.0012, 0.016, -0.078 + i * 0.039, y + 0.0006, -0.110 + (i === 2 ? 0.010 : 0));
      for (let i = 0; i < 4; i++) { bx(g, white, 0.044 - (i % 2) * 0.010, 0.0008, 0.0070, -0.072 - (i % 2) * 0.005, y + 0.0004, -0.052 + i * 0.034); bx(g, yel, 0.030, 0.0008, 0.0040, -0.079, y + 0.0004, -0.042 + i * 0.034); }
      bx(g, white, 0.036, 0.0008, 0.022, 0.080, y + 0.0010, 0.118);
      for (let i = 0; i < 6; i++) bx(g, ink, 0.0022, 0.0006, 0.016, 0.066 + i * 0.0056, y + 0.0016, 0.117);
    },
    // a thriller, standing: the spine at the left, the mountain on the cover
    paperback: function (g) {
      const W = 0.108, H = 0.178, D = 0.024, z = D / 2, cover = S(0x1d2a44), page = S(0xe6dcc0), cream = S(0xf0e4c6), red = S(0xc8392c);
      bx(g, page, W - 0.004, H - 0.003, D - 0.003, 0.0015, H / 2, 0);
      for (const s of [-1, 1]) bx(g, cover, W, H, 0.0014, 0, H / 2, s * (z - 0.0007));
      bx(g, cover, 0.0016, H, D, -W / 2, H / 2, 0);
      cy(g, red, 0.024, 0.024, 0.0010, 0.014, 0.100, z + 0.0002, LZ, 0, 0, 20);         // the sun going down
      put(g, gFlat("bookHill", [[-0.053, 0], [0.053, 0], [0.053, -0.026], [0.030, -0.052], [0.012, -0.030], [-0.012, -0.066], [-0.036, -0.034], [-0.053, -0.044]], 0.0010), S(0x0f1626), 0, 0.034, z, Math.PI / 2, 0, 0);
      bx(g, cream, 0.086, 0.014, 0.0012, 0, 0.158, z + 0.0002); bx(g, cream, 0.060, 0.010, 0.0012, 0, 0.140, z + 0.0002);
      bx(g, red, W, 0.022, 0.0010, 0, 0.018, z + 0.0002); bx(g, cream, 0.058, 0.0070, 0.0016, 0, 0.018, z + 0.0003);
      bx(g, cream, 0.0010, 0.080, 0.009, -W / 2 - 0.0008, 0.100, 0); bx(g, red, 0.0010, 0.022, D, -W / 2 - 0.0007, 0.018, 0);
    },
    // cloth boards, a round back, gilt on both, the ribbon out of the foot
    hardback: function (g) {
      const W = 0.150, H = 0.234, D = 0.036, cloth = S(0x274436), page = S(0xece3ca), gold = S(0xd2a64a);
      bx(g, page, W - 0.012, H - 0.010, D - 0.007, 0.001, H / 2, 0);
      for (const s of [-1, 1]) bx(g, cloth, W, H, 0.0034, 0.004, H / 2, s * (D / 2 - 0.0017));
      const back = cy(g, cloth, D / 2, D / 2, H, -W / 2 + 0.006, H / 2, 0, 0, 0, 0, 16); back.scale.set(0.55, 1, 1);
      for (const y of [0.030, 0.052, 0.182, 0.204]) { const b = put(g, gBand(D / 2 + 0.0004, D / 2 + 0.0004, 0.003, 16), gold, -W / 2 + 0.006, y, 0); b.scale.set(0.55, 1, 1); }
      bx(g, gold, 0.0010, 0.060, 0.011, -W / 2 - 0.0043, 0.118, 0);
      const z = D / 2 + 0.0002;
      for (const s of [-1, 1]) { bx(g, gold, 0.0022, 0.206, 0.0008, 0.006 + s * 0.060, H / 2, z); bx(g, gold, 0.122, 0.0022, 0.0008, 0.006, H / 2 + s * 0.102, z); }
      bx(g, gold, 0.076, 0.012, 0.0010, 0.006, 0.172, z); bx(g, gold, 0.052, 0.009, 0.0010, 0.006, 0.153, z);
      put(g, gFlat("bookStar", star(5, 0.021, 0.0095), 0.0010), gold, 0.006, 0.090, z - 0.0004, Math.PI / 2, 0, 0);
      bx(g, S(0xa8231f), 0.006, 0.030, 0.0010, 0.024, 0.000 + 0.012, 0.006, 0.5, 0, 0.06);
    },
    comic: function (g) {
      const W = 0.170, L = 0.258, y = 0.0032, yel = S(0xf4c52e), red = S(0xd22f27), blue = S(0x2352a4), white = S(0xf6f4ee), ink = S(0x17181c), skin = S(0xd8a27c);
      bx(g, S(0xe9e2d0), W - 0.002, 0.0022, L - 0.002, 0, 0.0011, 0);
      bx(g, yel, W, 0.0010, L, 0, 0.0027, 0);
      put(g, gFlat("comicBurst", star(14, 0.080, 0.056), 0.0006), S(0xf08a24), 0.006, y, 0.030);
      bx(g, red, 0.150, 0.0010, 0.044, 0, y + 0.0004, -0.096, 0, 0.05, 0);              // the logo, on its slant
      for (let i = 0; i < 4; i++) bx(g, white, 0.024, 0.0010, 0.026, -0.052 + i * 0.035, y + 0.0010, -0.0965 - (i - 1.5) * 0.0018, 0, 0.05, 0);
      // the hero in flight: cape, body, the fist out ahead of him
      put(g, gFlat("comicCape", [[-0.012, -0.018], [0.018, -0.010], [0.004, 0.070], [-0.052, 0.082], [-0.036, 0.024]], 0.0008), red, 0.006, y + 0.0006, 0.020);
      bx(g, blue, 0.032, 0.0010, 0.058, 0.010, y + 0.0014, 0.028, 0, 0.24, 0);
      for (const s of [0, 1]) bx(g, blue, 0.013, 0.0010, 0.044, -0.006 + s * 0.016, y + 0.0014, 0.074 + s * 0.004, 0, 0.30 - s * 0.36, 0);
      bx(g, blue, 0.012, 0.0010, 0.046, 0.034, y + 0.0016, -0.012, 0, -0.42, 0);
      cy(g, skin, 0.0085, 0.0085, 0.0012, 0.044, y + 0.0018, -0.036, 0, 0, 0, 10);
      cy(g, skin, 0.0125, 0.0125, 0.0012, 0.014, y + 0.0018, -0.010, 0, 0, 0, 14);
      bx(g, ink, 0.022, 0.0012, 0.0090, 0.013, y + 0.0020, -0.0185, 0, 0.2, 0);
      cy(g, white, 0.012, 0.012, 0.0010, -0.066, y + 0.0008, -0.058, 0, 0, 0, 14); bx(g, ink, 0.010, 0.0010, 0.0040, -0.066, y + 0.0012, -0.058);
    },
    // a road map, folded shut: the accordion's edges, the roads on its cover
    roadmap: function (g) {
      const W = 0.104, L = 0.226, green = S(0x2f7a4a), cream = S(0xf0ead6), yel = S(0xf0c03a), red = S(0xc8322b), blue = S(0x3a74b8);
      for (let i = 0; i < 5; i++) bx(g, i % 2 ? cream : S(0xd8d2bc), W - 0.002 - (i % 2) * 0.002, 0.0018, L - 0.002, (i % 2 ? 0.0012 : -0.0008), 0.0010 + i * 0.0020, 0);
      const y = 0.0112;
      bx(g, green, W, 0.0014, L, 0, y - 0.0004, 0);
      bx(g, cream, 0.090, 0.0008, 0.094, 0, y + 0.0004, 0.052);                       // the sample of the map in its window
      bx(g, blue, 0.030, 0.0008, 0.060, -0.030, y + 0.0007, 0.069, 0, 0.0, 0);
      bx(g, yel, 0.0040, 0.0008, 0.092, 0.010, y + 0.0010, 0.052, 0, 0.30, 0); bx(g, red, 0.0030, 0.0008, 0.082, 0.004, y + 0.0011, 0.046, 0, -1.15, 0);
      cy(g, cream, 0.0070, 0.0070, 0.0010, 0.012, y + 0.0013, 0.046, 0, 0, 0, 12); cy(g, blue, 0.0050, 0.0050, 0.0012, 0.012, y + 0.0014, 0.046, 0, 0, 0, 12);
      bx(g, yel, 0.084, 0.0010, 0.020, 0, y + 0.0006, -0.084); bx(g, cream, 0.066, 0.0010, 0.012, 0, y + 0.0006, -0.060);
      put(g, gFlat("shield", [[-0.015, -0.016], [0.015, -0.016], [0.017, 0.002], [0.0, 0.020], [-0.017, 0.002]], 0.0010), cream, 0, y + 0.0004, -0.026);
      put(g, gFlat("shieldTop", [[-0.0135, -0.0145], [0.0135, -0.0145], [0.0145, -0.005], [-0.0145, -0.005]], 0.0006), red, 0, y + 0.0014, -0.026);
    },
    postcard: function (g) {
      const W = 0.148, L = 0.105, y = 0.0016, white = S(0xf6f3ea);
      bx(g, white, W, 0.0016, L, 0, 0.0008, 0);
      bx(g, S(0xf2b36a), W - 0.012, 0.0004, 0.034, 0, y, -0.030); bx(g, S(0x8fc4dc), W - 0.012, 0.0004, 0.014, 0, y + 0.0001, -0.0405);
      bx(g, S(0x2f86a8), W - 0.012, 0.0004, 0.030, 0, y, 0.002); bx(g, S(0xe6cf98), W - 0.012, 0.0004, 0.032, 0, y, 0.031);
      cy(g, S(0xf6e3a0), 0.0110, 0.0110, 0.0006, 0.030, y + 0.0002, -0.020, 0, 0, 0, 18);
      bx(g, S(0xf6e3a0), 0.018, 0.0006, 0.0018, 0.030, y + 0.0002, -0.006); bx(g, S(0xf6e3a0), 0.012, 0.0006, 0.0016, 0.031, y + 0.0002, 0.001);
      const palm = S(0x24452c), trunk = S(0x5a3c22);
      for (const [px, s, a] of [[-0.044, 1, 0.16], [-0.030, 0.78, -0.12]]) {
        bx(g, trunk, 0.0036 * s, 0.0008, 0.060 * s, px, y + 0.0004, 0.010, 0, a, 0);
        const tx = px - Math.sin(a) * 0.030 * s, tz = 0.010 - 0.030 * s;
        for (let i = 0; i < 6; i++) { const t = i * TAU / 6 + 0.3; put(g, gFlat("frond", [[0, -0.0024], [0.014, -0.0032], [0.024, 0.004], [0.012, 0.0022], [0, 0.0024]], 0.0006), palm, tx, y + 0.0008 + i * 0.0001, tz, 0, t, 0).scale.set(s, 1, s); }
      }
      bx(g, white, 0.062, 0.0008, 0.0090, 0.030, y + 0.0004, 0.036); bx(g, S(0xc8322b), 0.052, 0.0006, 0.0050, 0.030, y + 0.0010, 0.036);
    },
    // ---- the baker's tray, the diner's plate, the galley's bowls
    croissant: function (g) {
      const gold = S(0xc9813a), goldL = S(0xdfa35c), dark = S(0x8f5322);
      for (let i = -4; i <= 4; i++) {
        const a = i * 0.33, R = 0.050, k = 1 - Math.abs(i) * 0.155, x = Math.sin(a) * R, z = R - Math.cos(a) * R - 0.012;
        const m = sh(g, i % 2 ? gold : goldL, 0.030, x, 0.026 * k + 0.002, z, 0.62, 0.88 * k, 1.02 * k); m.rotation.y = -a;
        if (i < 4) { const b = a + 0.165, kk = 1 - Math.abs(i + 0.5) * 0.155; const r = put(g, gBand(0.0262, 0.0262, 0.0030, 16), dark, Math.sin(b) * R, 0.024 * kk + 0.002, R - Math.cos(b) * R - 0.012, 0, -b, LZ); r.scale.set(0.92 * kk, 1, 1.02 * kk); }
      }
    },
    doughnut: function (g) {
      const dough = S(0xc98d4c), ice = S(0xe88aa6), cols = [S(0xf6f4ee), S(0x3f8fd0), S(0xf0c03a), S(0x5fae58)];
      bx(g, S(0xf2ede0), 0.120, 0.0012, 0.120, 0, 0.0006, 0, 0, 0.35, 0);
      to(g, dough, 0.028, 0.0185, 0, 0.0195, 0, LZ, 0, 0);
      const t = to(g, ice, 0.028, 0.0178, 0, 0.0255, 0, LZ, 0, 0); t.scale.set(1, 1, 0.78);
      for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.4; sh(g, ice, 0.0075, Math.cos(a) * 0.0440, 0.0215, Math.sin(a) * 0.0440, 0.7, 1.2, 0.9); }   // the glaze run down
      for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.020 + (i % 4) * 0.0055, h = Math.sqrt(Math.max(0, 0.0178 * 0.0178 - (r - 0.028) * (r - 0.028))) * 0.78; bx(g, cols[i & 3], 0.0070, 0.0020, 0.0020, Math.cos(a) * r, 0.0257 + h, Math.sin(a) * r, 0, a * 1.7, 0); }
    },
    // a wedge on its plate, the cut sides to you: crust, cherries, the lattice
    pie: function (g) {
      const plate = S(0xf4f3ee), rim = S(0x9fb6c4), crust = S(0xcf9450), crustD = S(0xa8692c), fill = S(0x9a1f2a), berry = S(0xc23038), cream = S(0xfbf6ea);
      la(g, plate, "sidePlate", [[0.0001, 0.003], [0.050, 0.0], [0.060, 0.002], [0.088, 0.012], [0.088, 0.014], [0.058, 0.005], [0.0001, 0.005]], 0, 0, 0, 24);
      to(g, rim, 0.084, 0.0011, 0, 0.0133, 0, LZ, 0, 0);
      const wedge = function (r, tip) { const p = [[0, tip]]; for (let i = 0; i <= 6; i++) { const a = -0.42 + i * 0.14; p.push([Math.sin(a) * r, tip - Math.cos(a) * r]); } return p; };
      put(g, gFlat("pieBase", wedge(0.112, 0.058), 0.006), crustD, 0, 0.005, 0);
      put(g, gFlat("pieFill", wedge(0.106, 0.055), 0.026), fill, 0, 0.011, 0);
      put(g, gFlat("pieTop", wedge(0.112, 0.058), 0.0055), crust, 0, 0.036, 0);
      const arc = []; for (let i = 0; i <= 8; i++) { const a = -0.42 + i * 0.105; arc.push([Math.sin(a) * 0.110, 0.030 + (i % 2) * 0.004, 0.058 - Math.cos(a) * 0.110]); }
      tb(g, crust, "pieRim", arc, 0.0115, 16);                                       // the crimped edge
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) sh(g, berry, 0.0072, s * (0.010 + i * 0.0100), 0.021 + (i % 2) * 0.006, 0.030 - i * 0.0225, 1, 1, 1);   // cherries in the cut
      for (let i = 0; i < 3; i++) bx(g, fill, 0.0045, 0.0012, 0.020, -0.013 + i * 0.013, 0.0420, -0.018 - (i % 2) * 0.008, 0, (i - 1) * -0.25, 0);
      sh(g, cream, 0.019, 0.004, 0.047, 0.004, 1, 0.75, 1); sh(g, cream, 0.012, 0.004, 0.060, 0.004, 1, 0.8, 1); sh(g, cream, 0.0055, 0.004, 0.070, 0.004);
    },
    // two shells filled and stood in their paper boat
    taco: function (g) {
      const shell = S(0xe0ac4e), shellD = S(0xc58a34), meat = S(0x6a3a22), lett = S(0x6fae4a), chz = S(0xf3bf3c), tom = S(0xcf3a2c), boat = S(0xf2ede0), chk = S(0xc8322b);
      bx(g, boat, 0.130, 0.003, 0.160, 0, 0.0015, 0);
      for (const s of [-1, 1]) { bx(g, boat, 0.003, 0.034, 0.160, s * 0.066, 0.017, 0, 0, 0, -s * 0.16); bx(g, chk, 0.0034, 0.010, 0.160, s * 0.0685, 0.028, 0, 0, 0, -s * 0.16); bx(g, boat, 0.128, 0.022, 0.003, 0, 0.012, s * 0.080); }
      const half = []; for (let i = 0; i <= 12; i++) { const a = i * Math.PI / 12; half.push([Math.cos(a) * 0.064, -Math.sin(a) * 0.060]); }
      for (const q of [-1, 1]) {
        const t = new THREE.Group(); t.position.set(q * 0.030, 0.006, q * 0.004); t.rotation.set(0, q * 0.05, q * -0.10); g.add(t);
        for (const s of [-1, 1]) sideOn(t, gFlat("tacoShell", half, 0.0030), s > 0 ? shell : shellD, s * 0.004 - 0.0015, 0.004, 0, -s * 0.20);
        for (let i = 0; i < 6; i++) sh(t, meat, 0.0115, (i % 2 ? 0.003 : -0.003), 0.034 + Math.sin((i + 0.5) / 6 * Math.PI) * 0.018, -0.045 + i * 0.018, 1, 0.9, 1);
        for (let i = 0; i < 9; i++) bx(t, lett, 0.015, 0.012, 0.0035, (i % 2 ? 0.005 : -0.005), 0.044 + Math.sin((i + 0.5) / 9 * Math.PI) * 0.021, -0.048 + i * 0.012, 0.2 * (i % 3 - 1), i * 1.1, 0.4 * (i % 2 ? 1 : -1));
        for (let i = 0; i < 6; i++) bx(t, chz, 0.014, 0.0026, 0.0026, (i % 3 - 1) * 0.004, 0.054 + Math.sin((i + 0.5) / 6 * Math.PI) * 0.017, -0.036 + i * 0.0145, 0.3, i * 1.9, 0.3);
        for (let i = 0; i < 4; i++) bx(t, tom, 0.0070, 0.0070, 0.0070, (i % 2 ? 0.004 : -0.004), 0.053 + Math.sin((i + 0.7) / 4.4 * Math.PI) * 0.018, -0.030 + i * 0.020, 0.4, i, 0.2);
      }
    },
    // foil peeled back off the end you eat
    burrito: function (g) {
      const wrap = S(0xe8cf9a), toast = S(0xb98444), foil = S(0xc4cad0), foilD = S(0x9aa2aa), rice = S(0xf2ead2), bean = S(0x4a2418), lett = S(0x74a850), tom = S(0xcf3a2c);
      cy(g, wrap, 0.0300, 0.0310, 0.100, 0, 0.0310, 0.030, LZ, 0, 0, 16);
      for (const [x, y, z] of [[0.012, 0.0585, 0.040], [-0.014, 0.0580, 0.026], [0.000, 0.0615, 0.058]]) bx(g, toast, 0.010, 0.0012, 0.013, x, y, z, 0, 0.3, -x * 28);
      cy(g, foil, 0.0325, 0.0318, 0.100, 0, 0.0325, -0.032, LZ, 0, 0, 14);
      sh(g, foil, 0.0318, 0, 0.0325, -0.082, 1, 1, 0.45);
      for (let i = 0; i < 9; i++) { const a = i * TAU / 9; const f = bx(g, i % 2 ? foil : foilD, 0.021, 0.0012, 0.022, Math.cos(a) * 0.0350, 0.0325 + Math.sin(a) * 0.0350, 0.024, 0, 0, a + LZ); f.rotation.order = "ZXY"; f.rotation.x = -0.35 - (i % 3) * 0.10; }
      for (const z of [-0.060, -0.036, -0.010]) put(g, gBand(0.0330, 0.0330, 0.0022, 14), foilD, 0, 0.0325, z, LZ, 0, 0);
      cy(g, rice, 0.0262, 0.0262, 0.0040, 0, 0.0310, 0.0800, LZ, 0, 0, 14);
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.005 + (i % 4) * 0.0056; sh(g, [bean, bean, lett, tom][i % 4], 0.0056, Math.cos(a) * r, 0.0310 + Math.sin(a) * r, 0.0820, 1.2, 0.8, 0.7); }
    },
    noodles: function (g) {
      const bowl = S(0x1d1f24), red = S(0xa82a22), broth = S(0x8a4f22), nood = S(0xecd08a), noodD = S(0xd9b461), white = S(0xf6f2e6), yolk = S(0xf0a02c), pork = S(0xcf9478), scal = S(0x5fa04a), nori = S(0x1c2a22), stick = S(0x7a3020);
      la(g, bowl, "ramenBowl", [[0.0001, 0.004], [0.032, 0.0], [0.034, 0.008], [0.044, 0.014], [0.068, 0.038], [0.082, 0.072], [0.079, 0.072], [0.064, 0.040]], 0, 0, 0, 22);
      bd(g, red, 0.0828, 0.006, 0.0685, 22, 0.0802);
      cy(g, broth, 0.0765, 0.0700, 0.004, 0, 0.0620, 0, 0, 0, 0, 22);
      for (let i = 0; i < 9; i++) { const a = i * 0.9; const t = to(g, i % 2 ? nood : noodD, 0.018 + (i % 3) * 0.007, 0.0026, -0.018 + Math.cos(a) * 0.016, 0.0650 + (i % 3) * 0.0022, 0.022 + Math.sin(a) * 0.014, LZ + 0.12 * (i % 2 ? 1 : -1), 0, 0); t.scale.set(1.15, 0.8, 1); }
      for (const [x, z] of [[0.030, 0.030], [0.052, 0.006]]) { sh(g, white, 0.0195, x, 0.0650, z, 0.92, 0.55, 1.12); sh(g, yolk, 0.0100, x, 0.0726, z, 1, 0.45, 1); }
      for (const [x, z, r] of [[-0.022, -0.034, 0.2], [0.010, -0.046, -0.3]]) { cy(g, pork, 0.0230, 0.0230, 0.0050, x, 0.0690, z, 0.22, r, 0.10, 16); cy(g, S(0xe9c6b2), 0.0120, 0.0120, 0.0056, x, 0.0692, z, 0.22, r, 0.10, 10); }
      bx(g, nori, 0.034, 0.044, 0.0012, 0.046, 0.0800, -0.040, -0.22, -0.45, 0.06);
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.006 + (i % 4) * 0.005; to(g, scal, 0.0030, 0.0011, 0.004 + Math.cos(a) * r, 0.0725, 0.004 + Math.sin(a) * r, LZ, 0, 0); }
      for (const s of [-1, 1]) cy(g, stick, 0.0028, 0.0018, 0.230, -0.052 + s * 0.005, 0.0790, 0.004, LZ + 0.04, s * 0.03 + 0.10, 0, 8);
    },
    // in the loaf it is sold in, the lid leaned on it, a spoon in it
    chowder: function (g) {
      const crust = S(0xb0702f), crustL = S(0xcf9550), crumb = S(0xefdcb0), soup = S(0xf3e8cc), pot = S(0xe6cf90), clam = S(0xc99a78), herb = S(0x4f8f3a), steel = S(0xb9c0c8);
      la(g, crust, "breadBowl", [[0.0001, 0.0], [0.052, 0.0], [0.074, 0.014], [0.080, 0.034], [0.075, 0.056], [0.064, 0.070]], 0, 0, 0, 20);
      la(g, crumb, "breadLip", [[0.064, 0.070], [0.058, 0.0715], [0.054, 0.066]], 0, 0, 0, 20);
      for (let i = 0; i < 4; i++) { const a = 0.5 + i * 1.57; const s = bx(g, crustL, 0.040, 0.0035, 0.007, Math.cos(a) * 0.0755, 0.044, Math.sin(a) * 0.0755, 0, -a + LZ, 0.0); s.rotation.order = "YXZ"; s.rotation.set(LZ * 0.92, -a + LZ, 0.45); }
      cy(g, soup, 0.0565, 0.0540, 0.006, 0, 0.0665, 0, 0, 0, 0, 20);
      for (let i = 0; i < 6; i++) { const a = i * 2.4 + 0.5, r = 0.014 + (i % 3) * 0.013; if (i % 2) sh(g, clam, 0.0085, Math.cos(a) * r, 0.0700, Math.sin(a) * r, 1.2, 0.5, 0.9); else bx(g, pot, 0.0130, 0.0080, 0.0120, Math.cos(a) * r, 0.0705, Math.sin(a) * r, 0.2, a, 0.1); }
      for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 0.006 + (i % 4) * 0.011; bx(g, herb, 0.0050, 0.0008, 0.0028, Math.cos(a) * r, 0.0706, Math.sin(a) * r, 0, a * 2, 0); }
      const lid = new THREE.Group(); lid.position.set(-0.066, 0.040, -0.050); lid.rotation.set(-0.35, 0.7, 0.95); g.add(lid);
      sh(lid, crustL, 0.050, 0, 0, 0, 1, 0.42, 1); cy(lid, crumb, 0.0485, 0.0485, 0.003, 0, -0.0015, 0, 0, 0, 0, 18);
      const sp = new THREE.Group(); sp.position.set(0.030, 0.082, -0.018); sp.rotation.set(-0.5, 0.6, 0); g.add(sp);
      bx(sp, steel, 0.0070, 0.0022, 0.115, 0, 0.012, -0.050); bx(sp, steel, 0.0120, 0.0024, 0.030, 0, 0.012, -0.108);
    },
    // fish and chips in the newspaper boat: the batter, the chips, a lemon wedge
    friedfish: function (g) {
      const boat = S(0xe9e4d4), ink = S(0x9a9890), bat = S(0xd18a35), batL = S(0xe6ab58), chip = S(0xeec25e), chipD = S(0xd9a43e), lemon = S(0xf2d23a), tart = S(0xf4f1e2), cup = S(0xd8dade), green = S(0x5fa04a);
      bx(g, boat, 0.130, 0.003, 0.215, 0, 0.0015, 0);
      for (const s of [-1, 1]) { bx(g, boat, 0.003, 0.040, 0.215, s * 0.068, 0.020, 0, 0, 0, -s * 0.18); bx(g, boat, 0.130, 0.032, 0.003, 0, 0.016, s * 0.108, s * 0.16, 0, 0); for (let i = 0; i < 4; i++) bx(g, ink, 0.0036, 0.0020, 0.180 - (i % 2) * 0.03, s * (0.0665 + i * 0.0013), 0.012 + i * 0.0075, 0, 0, 0, -s * 0.18); }
      for (let i = 0; i < 15; i++) { const a = (i * 0.71) % 1.2 - 0.6; bx(g, i % 3 ? chip : chipD, 0.0105, 0.0105, 0.066 + (i % 4) * 0.008, -0.044 + (i % 5) * 0.022, 0.012 + ((i / 5) | 0) * 0.011, 0.040 - (i % 3) * 0.012, 0.06 * (i % 3 - 1), a, 0.2 * (i % 2)); }
      const f = new THREE.Group(); f.position.set(-0.004, 0.047, -0.018); f.rotation.set(-0.06, 0.16, 0.05); g.add(f);
      sh(f, bat, 0.034, 0, 0, 0, 1, 0.52, 2.25); sh(f, batL, 0.026, 0.006, 0.005, 0.028, 1, 0.55, 1.5); sh(f, bat, 0.022, -0.008, 0.004, -0.050, 1, 0.55, 1.4); cn(f, bat, 0.020, 0.046, 0, 0, -0.092, LZ, 0, 0).scale.set(1.2, 1, 0.45);
      for (let i = 0; i < 8; i++) sh(f, i % 2 ? batL : bat, 0.0070, (i % 3 - 1) * 0.015, 0.0150 - (i % 2) * 0.002, -0.056 + i * 0.016, 1.1, 0.6, 1);
      const lw = wg(g, lemon, 0.024, 0.013, 0, Math.PI, 0.046, 0.044, 0.070, 0.5, 0.6, 0); lw.scale.set(1, 1, 1);
      cy(g, cup, 0.0175, 0.0145, 0.020, -0.042, 0.041, 0.080, 0, 0, 0, 14); cy(g, tart, 0.0160, 0.0160, 0.003, -0.042, 0.0505, 0.080, 0, 0, 0, 14); for (let i = 0; i < 4; i++) bx(g, green, 0.0034, 0.0010, 0.0022, -0.046 + (i % 2) * 0.008, 0.0524, 0.076 + (i >> 1) * 0.008, 0, i, 0);
    },
    // three flavours paddled into a paper cup, the wafer and the little spade
    gelato: function (g) {
      const cup = S(0xf6f1e4), stripe = S(0xd2453c), pist = S(0xa9c27a), straw = S(0xef9ab0), choc = S(0x5a3420), wafer = S(0xdba85a), waferD = S(0xb07c34), spade = S(0x3fa8c4), nut = S(0x6f8f3e);
      la(g, cup, "gelCup", [[0.0001, 0.001], [0.0300, 0.0], [0.0420, 0.050], [0.0435, 0.052], [0.0435, 0.054], [0.0415, 0.054]], 0, 0, 0, 18);
      for (const [y, r] of [[0.014, 0.0336], [0.026, 0.0364], [0.038, 0.0393]]) bd(g, stripe, r + 0.0006, 0.005, y, 18, r - 0.0004);
      const mound = function (m, x, y, z, s) { sh(g, m, 0.026 * s, x, y, z, 1, 0.92, 1); sh(g, m, 0.017 * s, x + 0.004, y + 0.017 * s, z - 0.002, 1, 0.8, 1); cn(g, m, 0.010 * s, 0.018 * s, x + 0.007, y + 0.032 * s, z - 0.003, 0.0, 0, -0.45); };
      mound(pist, -0.017, 0.062, 0.012, 1); mound(straw, 0.018, 0.063, 0.010, 1); mound(choc, 0.000, 0.066, -0.018, 1);
      for (let i = 0; i < 5; i++) bx(g, nut, 0.0040, 0.0030, 0.0030, -0.026 + (i % 3) * 0.008, 0.0815 - (i % 2) * 0.004, 0.020 - i * 0.004, i, i * 2, 0);
      cy(g, wafer, 0.0060, 0.0060, 0.090, 0.020, 0.105, -0.022, -0.20, 0, -0.34, 10); for (let i = 0; i < 5; i++) cy(g, waferD, 0.0062, 0.0062, 0.0040, 0.0060 + 0.0072 * i + 0.002, 0.069 + i * 0.0195 , -0.0150 - i * 0.0036, -0.20, 0, -0.34, 10);
      const sp = new THREE.Group(); sp.position.set(-0.028, 0.092, 0.004); sp.rotation.set(0.10, 0.4, 0.42); g.add(sp);
      bx(sp, spade, 0.0075, 0.078, 0.0016, 0, 0, 0); put(sp, gRRect(0.015, 0.022, 0.005, 0.0016), spade, 0, 0.043, 0.0008, LZ, 0, 0);
    },
    // the red pot over its burner, the cheese in it, two forks with bread on them
    fondue: function (g) {
      const pot = S(0xb8282a), potD = S(0x7f181c), chz = S(0xf2c655), chzL = S(0xfadf8c), iron = S(0x24262a), bread = S(0xe6c890), crust = S(0xb0712e), wood = S(0x8a5a30), steel = S(0xc4cad0), flame = S(0x5a9ae0);
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; const l = cy(g, iron, 0.0045, 0.0045, 0.082, Math.cos(a) * 0.076, 0.040, Math.sin(a) * 0.076, 0, 0, 0, 8); l.rotation.set(Math.sin(a) * -0.20, 0, Math.cos(a) * 0.20); sh(g, iron, 0.0075, Math.cos(a) * 0.084, 0.0055, Math.sin(a) * 0.084); }
      to(g, iron, 0.070, 0.0040, 0, 0.078, 0, LZ, 0, 0); to(g, iron, 0.050, 0.0030, 0, 0.014, 0, LZ, 0, 0);
      cy(g, steel, 0.030, 0.026, 0.026, 0, 0.018, 0, 0, 0, 0, 16); cn(g, flame, 0.009, 0.026, 0, 0.044, 0);
      la(g, pot, "caquelon", [[0.0001, 0.080], [0.058, 0.080], [0.080, 0.092], [0.088, 0.112], [0.086, 0.136], [0.092, 0.142], [0.090, 0.146], [0.082, 0.140]], 0, 0, 0, 24);
      bd(g, potD, 0.0885, 0.005, 0.116, 24);
      cy(g, chz, 0.0835, 0.0810, 0.006, 0, 0.1335, 0, 0, 0, 0, 24); to(g, chzL, 0.034, 0.0045, 0.006, 0.1355, 0.004, LZ, 0, 0); to(g, chzL, 0.016, 0.0035, 0.006, 0.1360, 0.004, LZ, 0, 0);
      cy(g, pot, 0.0110, 0.0130, 0.090, 0, 0.122, 0.130, LZ - 0.10, 0, 0, 12); sh(g, potD, 0.0130, 0, 0.127, 0.176);
      for (const [x, z, ry] of [[-0.030, 0.018, 0.55], [0.034, -0.012, -0.70]]) {
        const f = new THREE.Group(); f.position.set(x, 0.140, z); f.rotation.set(0.62, ry, 0); f.rotation.order = "YXZ"; g.add(f);
        bx(f, bread, 0.022, 0.020, 0.022, 0, 0.002, 0); bx(f, crust, 0.0224, 0.0050, 0.0224, 0, -0.008, 0); shl(f, chz, 0.0150, 0, 0.000, 0.004, 1, 0.7, 1);
        cy(f, steel, 0.0014, 0.0014, 0.110, 0, 0.002, -0.066, LZ, 0, 0, 6); cy(f, wood, 0.0050, 0.0040, 0.052, 0, 0.002, -0.146, LZ, 0, 0, 10);
      }
    },
    pancakes: function (g) {
      const plate = S(0xf4f3ee), blue = S(0x3f6f9a), cake = S(0xd99a48), edge = S(0xefcf90), butter = S(0xf8dc6a), syrup = S(0x6a2c0c), berry = S(0x35427a);
      la(g, plate, "dinPlate", [[0.0001, 0.003], [0.062, 0.0], [0.074, 0.002], [0.112, 0.014], [0.112, 0.016], [0.072, 0.005], [0.0001, 0.005]], 0, 0, 0, 26);
      to(g, blue, 0.108, 0.0012, 0, 0.0155, 0, LZ, 0, 0);
      for (let i = 0; i < 4; i++) { const x = [0, 0.004, -0.004, 0.002][i], z = [0, -0.003, 0.003, 0][i], r = 0.0625 - (i % 2) * 0.002, y = 0.0115 + i * 0.0135; cy(g, edge, r, r - 0.002, 0.0110, x, y, z, 0, 0, 0, 22); cy(g, cake, r - 0.0045, r - 0.0045, 0.0026, x, y + 0.0056, z, 0, 0, 0, 22); }
      const top = 0.0596;
      cy(g, syrup, 0.040, 0.040, 0.0022, 0.002, top, 0.002, 0, 0, 0, 18).scale.set(1.08, 1, 0.92);
      for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.5, h = 0.018 + (i % 3) * 0.010; bx(g, syrup, 0.012, 0.0022, 0.026, 0.002 + Math.cos(a) * 0.048, top, 0.002 + Math.sin(a) * 0.048, 0, -a + LZ, 0); bx(g, syrup, 0.0105, h, 0.0030, 0.002 + Math.cos(a) * 0.0635, top - h / 2 + 0.001, 0.002 + Math.sin(a) * 0.0635, 0, -a + LZ, 0); }
      bx(g, butter, 0.023, 0.0090, 0.022, 0.002, top + 0.0052, 0.000, 0, 0.5, 0.03);
      for (const [x, z] of [[-0.030, 0.026], [-0.040, 0.012], [0.034, -0.026], [-0.078, 0.018], [-0.074, 0.034]]) sh(g, berry, 0.0062, x, x < -0.06 ? 0.0135 : top + 0.004, z, 1, 0.9, 1);
    },
    // ---- the grocer, the farm stand, the fish slab, the butcher's block
    cheese: function (g) {
      const rind = S(0xd9962e), paste = S(0xf2d684), hole = S(0xc9a24a), red = S(0xa8231f), cream = S(0xf3ead2);
      const R = 0.120, H = 0.074, a0 = 0.62, pts = [[0, 0]];
      for (let i = 0; i <= 24; i++) { const a = a0 + i * (TAU - 1.05) / 24; pts.push([Math.sin(a) * R, Math.cos(a) * R]); }
      put(g, gFlat("cheeseWheel", pts, H), paste, 0, 0.001, 0);
      put(g, gFlat("cheeseFace", pts.map((p) => [p[0] * 0.995, p[1] * 0.995]), 0.0030), rind, 0, H + 0.0004, 0);
      put(g, gCyl(R + 0.0012, R + 0.0012, H + 0.002, 26, a0, TAU - 1.05), rind, 0, H / 2 + 0.001, 0);
      cy(g, red, 0.050, 0.050, 0.0016, -0.030, H + 0.0040, -0.028, 0, 0, 0, 22); cy(g, cream, 0.041, 0.041, 0.0016, -0.030, H + 0.0046, -0.028, 0, 0, 0, 22);
      bx(g, red, 0.052, 0.0012, 0.0110, -0.030, H + 0.0058, -0.028); for (const z of [-0.048, -0.008]) bx(g, S(0x3a2a1c), 0.030, 0.0012, 0.0030, -0.030, H + 0.0056, z);
      // the eyes in the two cut faces
      for (const [a, s] of [[a0, 1], [a0 + TAU - 1.05, -1]]) for (const [r, y, q] of [[0.030, 0.050, 0.0085], [0.056, 0.026, 0.0110], [0.082, 0.052, 0.0070], [0.098, 0.020, 0.0060]]) { const e = sh(g, hole, q, Math.sin(a) * r, y, Math.cos(a) * r, 1, 1, 0.22); e.rotation.y = a + LZ; }
      // the slice taken out of it, laid in front
      const w = new THREE.Group(); w.position.set(0.030, 0, 0.066); w.rotation.y = 0.35; g.add(w);
      put(w, gFlat("cheeseCut", [[0, -0.050], [0.020, 0.058], [-0.020, 0.058]], 0.036), paste, 0, 0.001, 0); bx(w, rind, 0.041, 0.037, 0.0030, 0, 0.0190, 0.0590);
      sh(w, hole, 0.0060, -0.0125, 0.022, 0.020, 0.3, 1, 1);
    },
    carrot: function (g) {
      const or = S(0xe07a24), orD = S(0xb95a14), green = S(0x4f8f38), greenD = S(0x3a6e2a);
      const c = cn(g, or, 0.0175, 0.150, 0, 0.0175, 0.022, LZ, 0, 0); c.scale.set(1, 1, 1);
      sh(g, or, 0.0175, 0, 0.0175, -0.053, 1, 1, 0.55);
      for (const [z, r] of [[-0.036, 0.0158], [-0.014, 0.0132], [0.008, 0.0108], [0.034, 0.0078]]) { const t = to(g, orD, r, 0.0009, 0, 0.0175, z, 0, 0, 0.6); t.scale.set(1.01, 1.01, 1); }
      for (let i = 0; i < 6; i++) { const a = (i - 2.5) * 0.16; const s = cy(g, greenD, 0.0016, 0.0022, 0.085, Math.sin(a) * 0.044, 0.022 + (i % 2) * 0.010, -0.062 - Math.cos(a) * 0.040, LZ + 0.12, 0, 0, 6); s.rotation.set(LZ + 0.10 * (i % 3), 0, a); s.rotation.order = "ZXY"; s.rotation.set(-LZ - 0.12, 0, -a); s.rotation.order = "YXZ"; s.rotation.set(-LZ - 0.10, -a, 0); for (let k = 0; k < 3; k++) sh(g, k % 2 ? green : greenD, 0.0085, Math.sin(a) * (0.055 + k * 0.016), 0.026 + (i % 2) * 0.012 + k * 0.004, -0.062 - Math.cos(a) * (0.050 + k * 0.018), 1.2, 0.35, 1.3); }
    },
    corn: function (g) {
      const kern = S(0xf2c838), kernD = S(0xd9a820), husk = S(0x7fae4c), huskD = S(0x5f8f38), silk = S(0xc99a52);
      la(g, kernD, "cornCob", [[0.0001, 0], [0.020, 0.004], [0.0235, 0.040], [0.0225, 0.090], [0.0165, 0.132], [0.0060, 0.156], [0.0001, 0.158]], 0, 0.024, -0.050, 16).rotation.x = LZ;
      for (let r = 0; r < 13; r++) { const z = -0.040 + r * 0.0112, q = r < 8 ? 0.0222 : 0.0222 - (r - 8) * 0.0033; for (let i = 0; i < 9; i++) { const a = -0.45 + i * (Math.PI + 0.9) / 8; shl(g, (i + r) % 5 ? kern : kernD, 0.0052, Math.cos(a) * q, 0.024 + Math.sin(a) * q, z, 1, 1, 0.95); } }
      const leaf = [[0, -0.020], [0.026, 0.006], [0.030, 0.050], [0.018, 0.100], [0.0, 0.140], [-0.018, 0.100], [-0.030, 0.050], [-0.026, 0.006]];
      for (const [s, y, rz, ry] of [[1, 0.020, -0.95, 0.30], [-1, 0.020, 0.95, -0.30], [0, 0.0025, 0, 0]]) { const l = put(g, gFlat("husk", leaf, 0.0026), s ? husk : huskD, s * 0.020, y, -0.056, 0, ry, rz); l.rotation.order = "YXZ"; l.rotation.set(0, ry, rz); }
      cy(g, huskD, 0.0085, 0.0105, 0.030, 0, 0.020, -0.066, LZ, 0, 0, 10);
      for (let i = 0; i < 5; i++) tb(g, silk, "silk" + i, [[(i - 2) * 0.002, 0.024, 0.104], [(i - 2) * 0.006, 0.030, 0.120], [(i - 2) * 0.012, 0.022, 0.136 + (i % 2) * 0.008]], 0.0010, 8);
    },
    tomato: function (g) {
      const red = S(0xcf3226), light = S(0xe8604a), green = S(0x4a7f34);
      la(g, red, "tomato", [[0.0001, 0.004], [0.016, 0.0], [0.032, 0.008], [0.040, 0.026], [0.038, 0.044], [0.027, 0.056], [0.012, 0.058], [0.0001, 0.052]], 0, 0, 0, 18);
      shl(g, light, 0.013, 0.021, 0.041, 0.021, 0.7, 0.9, 0.7);
      put(g, gFlat("calyx", star(5, 0.021, 0.0055), 0.0022), green, 0, 0.0565, 0, 0, 0.3, 0);
      cy(g, green, 0.0022, 0.0030, 0.014, 0.002, 0.064, 0, 0.2, 0, -0.25, 8);
    },
    // half a dozen in the pulp box, the lid back
    eggs: function (g) {
      const pulp = S(0xa8a292), pulpD = S(0x8c8676), brown = S(0xd0a077), cream = S(0xeedcc0), label = S(0x4f8a4a), white = S(0xf4f1e6);
      put(g, gRRect(0.158, 0.106, 0.010, 0.030), pulp, 0, 0, 0); put(g, gRRect(0.164, 0.112, 0.012, 0.004), pulpD, 0, 0.030, 0);
      for (let i = 0; i < 6; i++) { const x = -0.050 + (i % 3) * 0.050, z = i < 3 ? -0.024 : 0.024; cy(g, pulpD, 0.0225, 0.0225, 0.0030, x, 0.0340, z, 0, 0, 0, 14); sh(g, i % 4 === 1 ? cream : brown, 0.0215, x, 0.0470, z, 1, 1.24, 1); }
      const l = new THREE.Group(); l.position.set(0, 0.033, -0.056); l.rotation.x = -1.95; g.add(l);
      put(l, gRRect(0.164, 0.112, 0.012, 0.004), pulpD, 0, 0, 0.056); put(l, gRRect(0.150, 0.098, 0.012, 0.030), pulp, 0, 0.004, 0.056);
      put(l, gRRect(0.120, 0.062, 0.006, 0.0014), label, 0, 0.0342, 0.056); put(l, gRRect(0.078, 0.030, 0.004, 0.0014), white, 0, 0.0350, 0.056);
    },
    honey: function (g) {
      const amber = S(0xd98a1c), amberL = S(0xf0b23c), lid = S(0xd2a64a), lidD = S(0xa87c2a), label = S(0xf4ead0), ink = S(0x2a1f14), wing = S(0xcfe0ea);
      cy(g, amber, 0.0370, 0.0370, 0.074, 0, 0.038, 0, 0, Math.PI / 6, 0, 6); cy(g, amberL, 0.0350, 0.0372, 0.007, 0, 0.0785, 0, 0, Math.PI / 6, 0, 6); cy(g, amberL, 0.0372, 0.0350, 0.003, 0, 0.0015, 0, 0, Math.PI / 6, 0, 6);
      cy(g, lid, 0.0305, 0.0305, 0.015, 0, 0.0905, 0, 0, 0, 0, 20); bd(g, lidD, 0.0310, 0.003, 0.0845, 20); cy(g, lidD, 0.0240, 0.0240, 0.0010, 0, 0.0985, 0, 0, 0, 0, 20);
      const z = 0.0325; bx(g, label, 0.035, 0.044, 0.0010, 0, 0.040, z); for (const y of [0.0205, 0.0595]) bx(g, amber, 0.035, 0.0022, 0.0014, 0, y, z);
      const b = sh(g, amberL, 0.0068, 0, 0.044, z + 0.0008, 0.95, 1.35, 0.35); b.rotation.z = 0.5;
      for (const [x, y] of [[0.0014, 0.0415], [-0.0010, 0.0460]]) bx(g, ink, 0.0115, 0.0022, 0.0040, x, y, z + 0.0014, 0, 0, 0.5); sh(g, ink, 0.0036, -0.0048, 0.0522, z + 0.001, 1, 1, 0.5);
      for (const s of [-1, 1]) { const w = sh(g, wing, 0.0058, 0.0020 + s * 0.0070, 0.0500 + s * 0.0034, z + 0.0014, 0.62, 1.15, 0.18); w.rotation.z = 0.5 - s * 0.9; }
      bx(g, ink, 0.022, 0.0036, 0.0014, 0, 0.028, z);
    },
    // a whole crab, boiled red, claws forward
    crab: function (g) {
      const red = S(0xc84a26), redL = S(0xe2703c), pale = S(0xefc9a0), dark = S(0x2a1a16);
      sh(g, red, 0.062, 0, 0.034, 0, 1.32, 0.46, 0.92); sh(g, pale, 0.058, 0, 0.024, 0.002, 1.28, 0.36, 0.90);
      for (let i = 0; i < 7; i++) { const a = -1.15 + i * 0.383; sh(g, redL, 0.0060, Math.sin(a) * 0.076, 0.036, Math.cos(a) * 0.050, 1, 0.8, 1.4); }
      for (const [x, z] of [[-0.022, -0.010], [0.022, -0.010], [0, 0.012], [-0.040, 0.008], [0.040, 0.008]]) sh(g, redL, 0.0085, x, 0.0585 - Math.abs(x) * 0.16, z, 1.2, 0.5, 1.1);
      for (const s of [-1, 1]) {
        cy(g, red, 0.0030, 0.0034, 0.014, s * 0.014, 0.052, 0.052, 0.3, 0, 0, 8); sh(g, dark, 0.0050, s * 0.014, 0.060, 0.054);
        for (let i = 0; i < 4; i++) { const a = -0.55 + i * 0.36, x0 = s * 0.070, z0 = -0.026 + i * 0.016 - 0.012; const kx = x0 + s * Math.cos(a) * 0.044, kz = z0 - Math.sin(-a) * 0.040; tb(g, i % 2 ? red : redL, "leg" + s + i, [[x0, 0.030, z0], [kx, 0.052, kz], [kx + s * 0.030, 0.022, kz + Math.sin(a) * 0.030], [kx + s * 0.042, 0.002, kz + Math.sin(a) * 0.044]], 0.0052, 14); }
        tb(g, red, "crabArm" + s, [[s * 0.060, 0.030, 0.030], [s * 0.098, 0.036, 0.056], [s * 0.086, 0.032, 0.092]], 0.0115, 14);
        const c = new THREE.Group(); c.position.set(s * 0.070, 0.032, 0.108); c.rotation.y = -s * 0.55; g.add(c);
        sh(c, redL, 0.0225, 0, 0, 0, 0.95, 0.74, 1.45); cn(c, red, 0.0095, 0.046, s * 0.0090, 0.002, 0.046, LZ, 0, s * 0.10); cn(c, redL, 0.0075, 0.038, -s * 0.0095, 0, 0.040, LZ, 0, -s * 0.12); for (const q of [-1, 1]) sh(c, dark, 0.0042, q * s * 0.0088, 0.001, q > 0 ? 0.068 : 0.058);
      }
    },
    // on crushed ice in the fishmonger's tray, a cut lemon with them
    prawns: function (g) {
      const tray = S(0xf2f4f5), ice = S(0xdcebf2), pink = S(0xef9a74), pinkD = S(0xd9704c), eye = S(0x1a1416), lemon = S(0xf2d23a), lemL = S(0xfaf0b0), green = S(0x4a8a3a);
      put(g, gRRect(0.180, 0.130, 0.016, 0.022), tray, 0, 0, 0); put(g, gRRect(0.168, 0.118, 0.012, 0.004), ice, 0, 0.0195, 0);
      for (let i = 0; i < 16; i++) { const x = ((i * 0.618) % 1 - 0.5) * 0.150, z = ((i * 0.382 + 0.2) % 1 - 0.5) * 0.100; bx(g, ice, 0.015, 0.011, 0.013, x, 0.0255, z, i, i * 2, i * 0.7); }
      for (let i = 0; i < 6; i++) {
        const p = new THREE.Group(); p.position.set(-0.054 + (i % 3) * 0.050, 0.034, i < 3 ? -0.026 : 0.028); p.rotation.y = 0.4 + (i % 2) * 0.35; g.add(p);
        const body = []; for (let k = 0; k <= 8; k++) { const a = -0.5 + k * 0.40; body.push([Math.cos(a) * 0.021, 0, -Math.sin(a) * 0.021]); }
        tb(p, pink, "prawn", body, 0.0078, 16); for (let k = 1; k < 5; k++) { const a = -0.3 + k * 0.50; const r = to(p, pinkD, 0.0076, 0.0010, Math.cos(a) * 0.021, 0, -Math.sin(a) * 0.021, 0, a, 0); r.scale.set(1.06, 1.06, 1); }
        cn(p, pink, 0.0082, 0.024, 0.0165, 0.001, 0.0200, LZ, 0.45, 0); for (const s of [-1, 1]) { sh(p, eye, 0.0020, 0.0165 + s * 0.005, 0.0060, 0.0180); put(p, gFlat("prawnTail", [[0, 0], [0.012, -0.005], [0.014, 0.002], [0.004, 0.004]], 0.0016), pinkD, -0.0215, -0.001, -0.004, 0, 2.5 + s * 0.35, 0); }
        for (const s of [-1, 1]) tb(p, pinkD, "feeler" + s, [[0.019, 0.002, 0.030], [0.030 + s * 0.006, 0.010, 0.040], [0.046 + s * 0.012, 0.004, 0.034]], 0.0006, 8);
      }
      cy(g, lemon, 0.021, 0.021, 0.008, 0.070, 0.0360, 0.040, 0.5, 0, -0.2, 16); cy(g, lemL, 0.0180, 0.0180, 0.0086, 0.070, 0.0362, 0.040, 0.5, 0, -0.2, 16);
      for (let i = 0; i < 4; i++) sh(g, green, 0.0080, -0.076 + i * 0.006, 0.030 + (i % 2) * 0.005, 0.048 - i * 0.004, 1.3, 0.5, 1);
    },
    // a T-bone on the butcher's paper
    steak: function (g) {
      const paper = S(0xe3cfa8), red = S(0xa83238), redD = S(0x8a2228), fat = S(0xf0e0c8), bone = S(0xe9dcc0), marrow = S(0xc98a7a);
      const out = [[-0.020, -0.105], [0.030, -0.108], [0.068, -0.084], [0.084, -0.040], [0.078, 0.014], [0.050, 0.060], [0.012, 0.100], [-0.022, 0.112], [-0.052, 0.090], [-0.064, 0.040], [-0.058, -0.020], [-0.044, -0.074]];
      put(g, gRRect(0.215, 0.270, 0.004, 0.0014), paper, 0, 0, 0);
      put(g, gFlat("steakFat", out, 0.022), fat, 0, 0.0014, 0);
      put(g, gFlat("steakEye", [[0.022, -0.092], [0.060, -0.074], [0.074, -0.038], [0.068, 0.010], [0.046, 0.044], [0.018, 0.058], [0.012, -0.020]], 0.0240), red, 0, 0.0016, 0);
      put(g, gFlat("steakFillet", [[-0.012, 0.046], [-0.012, -0.056], [-0.034, -0.056], [-0.048, -0.018], [-0.054, 0.034], [-0.044, 0.076], [-0.024, 0.096]], 0.0240), redD, 0, 0.0016, 0);
      bx(g, bone, 0.013, 0.0260, 0.160, 0.0025, 0.0145, -0.012, 0, 0.05, 0); bx(g, bone, 0.066, 0.0260, 0.0130, 0.004, 0.0145, -0.092, 0, -0.08, 0); bx(g, marrow, 0.0050, 0.0264, 0.130, 0.0025, 0.0145, -0.010, 0, 0.05, 0);
      for (const [x, z, l, a] of [[0.040, -0.052, 0.030, 0.6], [0.054, -0.022, 0.034, -0.3], [0.036, -0.004, 0.026, 0.9], [0.046, 0.024, 0.024, 0.2], [-0.034, 0.030, 0.026, 0.4], [-0.036, -0.012, 0.020, -0.5]]) bx(g, fat, 0.0024, 0.0010, l, x, 0.0260, z, 0, a, 0);
    },
    sausages: function (g) {
      const paper = S(0xe3cfa8), skin = S(0xb5604a), skinL = S(0xcf8268), fat = S(0xecc6b0), string = S(0xe9dcc0);
      put(g, gRRect(0.200, 0.190, 0.004, 0.0014), paper, 0, 0, 0);
      for (let i = 0; i < 4; i++) {
        const z = -0.063 + i * 0.042, b = 0.010, pts = []; for (let k = 0; k <= 8; k++) pts.push([-0.062 + k * 0.0155, 0.0175, z - Math.sin(k / 8 * Math.PI) * b]);
        tb(g, i % 2 ? skin : skinL, "link" + i, pts, 0.0160, 18);
        for (const s of [-1, 1]) { sh(g, i % 2 ? skin : skinL, 0.0160, s * 0.062, 0.0175, z, 0.75, 1, 1); cn(g, skin, 0.0060, 0.014, s * 0.078, 0.0175, z, 0, 0, s * LZ); }
        for (let k = 0; k < 5; k++) sh(g, fat, 0.0030, -0.046 + k * 0.022, 0.0315 - (k % 2) * 0.002, z - 0.006 + (k % 3) * 0.004, 1.4, 0.35, 0.9);
        if (i < 3) { const s = i % 2 ? -1 : 1; tb(g, skin, "twist" + i, [[s * 0.080, 0.016, z], [s * 0.092, 0.012, z + 0.021], [s * 0.080, 0.016, z + 0.042]], 0.0034, 10); to(g, string, 0.0040, 0.0012, s * 0.0915, 0.012, z + 0.021, 0, 0, 0); }
      }
    },
    // ---- the barber's shelf, the camera counter, the chandler's and the feed store's
    comb: function (g) {
      const b = S(0x1c1a18), bL = S(0x4a3a2c);
      bx(g, b, 0.0110, 0.0040, 0.180, -0.0095, 0.0020, 0); cy(g, bL, 0.0055, 0.0055, 0.0044, -0.0095, 0.0022, -0.074, 0, 0, 0, 12);
      for (const s of [-1, 1]) bx(g, b, 0.0230, 0.0038, 0.0060, 0.0060, 0.0019, s * 0.0870);
      for (let i = 0; i < 27; i++) { const fine = i > 12, z = fine ? 0.0045 + (i - 13) * 0.0056 : -0.0800 + i * 0.0064; bx(g, b, 0.0210, 0.0028, fine ? 0.0021 : 0.0034, 0.0055, 0.0016, z); }
    },
    // the tin, its lid half off, the grease with a finger's track in it
    pomade: function (g) {
      const red = S(0xa82a22), cream = S(0xf0e6cc), gold = S(0xd2a64a), tin = S(0xc4cad0), green = S(0x9fbf8a), greenL = S(0xbcd6a6), ink = S(0x1c1a18);
      cy(g, tin, 0.0385, 0.0385, 0.0240, 0, 0.0120, 0, 0, 0, 0, 24); bd(g, red, 0.0388, 0.0170, 0.0115, 24); bd(g, gold, 0.0391, 0.0020, 0.0195, 24);
      cy(g, green, 0.0360, 0.0360, 0.0020, 0, 0.0243, 0, 0, 0, 0, 22); to(g, greenL, 0.0170, 0.0024, 0.002, 0.0250, 0.002, LZ, 0, 0);
      const l = new THREE.Group(); l.position.set(-0.012, 0.0270, -0.034); l.rotation.set(-1.02, 0, 0.12); g.add(l);
      cy(l, red, 0.0400, 0.0400, 0.0100, 0, 0.0100, 0, 0, 0, 0, 24); bd(l, gold, 0.0403, 0.0022, 0.0065, 24); cy(l, cream, 0.0340, 0.0340, 0.0012, 0, 0.0154, 0, 0, 0, 0, 24);
      bx(l, red, 0.0560, 0.0012, 0.0130, 0, 0.0164, 0.000); bx(l, cream, 0.0420, 0.0012, 0.0050, 0, 0.0172, 0);
      bx(l, ink, 0.030, 0.0012, 0.0040, 0, 0.0162, 0.0150); put(l, gFlat("pomStar", star(5, 0.0080, 0.0034), 0.0012), gold, 0, 0.0158, -0.0170);
    },
    shampoo: function (g) {
      const teal = S(0x1f8a8a), tealD = S(0x16686a), white = S(0xf4f6f4), leaf = S(0x7ab05a), ink = S(0x1c3a3c);
      put(g, gRRect(0.074, 0.044, 0.018, 0.150), teal, 0, 0.004, 0); put(g, gRRect(0.070, 0.040, 0.017, 0.004), tealD, 0, 0, 0);
      la(g, teal, "pumpNeck", [[0.030, 0.0], [0.022, 0.008], [0.0130, 0.012]], 0, 0.154, 0, 16).scale.set(1.1, 1, 0.68);
      cy(g, white, 0.0145, 0.0145, 0.016, 0, 0.173, 0, 0, 0, 0, 16); cy(g, white, 0.0040, 0.0040, 0.020, 0, 0.190, 0, 0, 0, 0, 8);
      put(g, gRRect(0.022, 0.028, 0.008, 0.010), white, 0, 0.198, 0.002); bx(g, white, 0.0085, 0.0060, 0.026, 0, 0.2030, 0.026, 0.12, 0, 0);
      const z = 0.0224; bx(g, white, 0.054, 0.084, 0.0010, 0, 0.076, z);
      const a = put(g, gFlat("leafA", [[0, 0], [0.010, -0.010], [0.009, -0.024], [0.0, -0.034], [-0.009, -0.024], [-0.010, -0.010]], 0.0012), leaf, -0.006, 0.074, z, LZ, 0, 0); a.rotation.order = "ZXY"; a.rotation.z = 0.40;
      const b = put(g, gFlat("leafA", [[0, 0], [0.010, -0.010], [0.009, -0.024], [0.0, -0.034], [-0.009, -0.024], [-0.010, -0.010]], 0.0012), teal, 0.006, 0.074, z + 0.0003, LZ, 0, 0); b.rotation.order = "ZXY"; b.rotation.z = -0.40;
      bx(g, ink, 0.040, 0.0060, 0.0014, 0, 0.062, z); for (const y of [0.052, 0.045]) bx(g, tealD, 0.030, 0.0026, 0.0014, 0, y, z);
    },
    // a roll out of its box, the leader hanging out of the light trap
    film: function (g) {
      const yel = S(0xf2b41c), blk = S(0x1c1d20), red = S(0xc8322b), white = S(0xf4f2ea), base = S(0x5a4a3a), alu = S(0xb8bec4);
      const x = 0.018; cy(g, blk, 0.0125, 0.0125, 0.0440, x, 0.0250, 0.006, 0, 0, 0, 18); put(g, gBand(0.0129, 0.0129, 0.0330, 18), yel, x, 0.0250, 0.006); put(g, gBand(0.0131, 0.0131, 0.0085, 18), red, x, 0.0310, 0.006);
      for (const y of [0.0020, 0.0480]) cy(g, alu, 0.0128, 0.0128, 0.0030, x, y, 0.006, 0, 0, 0, 18); cy(g, blk, 0.0052, 0.0052, 0.0060, x, 0.0510, 0.006, 0, 0, 0, 10);
      bx(g, blk, 0.0060, 0.0360, 0.0050, x + 0.0115, 0.0250, 0.0120, 0, 0.6, 0);
      bx(g, base, 0.0480, 0.0330, 0.0006, x + 0.0360, 0.0250, 0.0165, 0, -0.10, 0);
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) bx(g, white, 0.0028, 0.0022, 0.0010, x + 0.0165 + i * 0.0056, 0.0250 + s * 0.0140, 0.0170 + (i - 3.5) * 0.00056 - 0.0001, 0, -0.10, 0);
      bx(g, yel, 0.0360, 0.0560, 0.0360, -0.022, 0.0280, 0, 0, 0.25, 0); bx(g, blk, 0.0364, 0.0130, 0.0364, -0.022, 0.0470, 0, 0, 0.25, 0); bx(g, red, 0.0364, 0.0050, 0.0364, -0.022, 0.0380, 0, 0, 0.25, 0);
      const b = new THREE.Group(); b.position.set(-0.022, 0, 0); b.rotation.y = 0.25; g.add(b); bx(b, blk, 0.022, 0.0100, 0.0010, 0, 0.0230, 0.0184); bx(b, blk, 0.012, 0.0040, 0.0010, 0, 0.0110, 0.0184); bx(b, white, 0.024, 0.0050, 0.0010, 0, 0.0470, 0.0186);
    },
    // opts.portrait: a man's head and shoulders in it, and no leg behind, to be held
    frame: function (g, C, name, row, opts) {
      const wood = S(0x6a4326), woodL = S(0x8f6238), mat = S(0xf2ecdc), sky = S(0x9fc6da), hill = S(0x5f8a5a), hillD = S(0x3f6a4a), lake = S(0x3f7f9e), sun = S(0xf6e3a0), back = S(0x2a221c);
      const f = new THREE.Group(); f.position.set(0, 0.002, 0.018); f.rotation.x = -0.20; g.add(f);
      const W = 0.200, H = 0.250, T = 0.020;
      for (const s of [-1, 1]) { bx(f, wood, T, H, 0.016, s * (W / 2 - T / 2), H / 2, 0); bx(f, wood, W, T, 0.016, 0, s > 0 ? H - T / 2 : T / 2, 0); bx(f, woodL, 0.004, H - T * 2 + 0.004, 0.018, s * (W / 2 - T), H / 2, 0); bx(f, woodL, W - T * 2 + 0.004, 0.004, 0.018, 0, s > 0 ? H - T : T, 0); }
      bx(f, back, W - 0.012, H - 0.012, 0.004, 0, H / 2, -0.0080); bx(f, mat, W - T * 2, H - T * 2, 0.002, 0, H / 2, 0.0010);
      if (opts && opts.portrait) {
        f.position.set(0, 0, 0); f.rotation.x = 0; bx(f, S(0xb9ad94), 0.118, 0.160, 0.0010, 0, 0.125, 0.0026);
        put(f, gCut("frCoat", [[-0.050, 0], [-0.047, -0.030], [-0.020, -0.048], [0.020, -0.048], [0.047, -0.030], [0.050, 0], [0, 0.003]], 0.0010), S(0x39424c), 0, 0.048, 0.0030, LZ, 0, 0);
        put(f, gFlat("frShirt", [[-0.014, -0.046], [0.014, -0.046], [0, -0.014]], 0.0006), S(0xf0ede4), 0, 0.048, 0.0044, LZ, 0, 0); bx(f, S(0xb98a68), 0.020, 0.024, 0.0010, 0, 0.102, 0.0040);
        const hd = cy(f, S(0xc89a76), 0.0215, 0.0215, 0.0010, 0, 0.131, 0.0046, LZ, 0, 0, 22); hd.scale.set(1, 1, 1.26); const hr = cy(f, S(0x2c211a), 0.0232, 0.0232, 0.0010, 0, 0.140, 0.0042, LZ, 0, 0, 22); hr.scale.set(1, 1, 1.08);
        for (const s of [-1, 1]) bx(f, S(0x2a2019), 0.0046, 0.0024, 0.0006, s * 0.0084, 0.1335, 0.0054); bx(f, S(0x8c5a48), 0.0110, 0.0016, 0.0006, 0, 0.1165, 0.0054); return;
      }
      const y = 0.125; bx(f, sky, 0.112, 0.082, 0.0010, 0, y + 0.034, 0.0026); bx(f, lake, 0.112, 0.074, 0.0010, 0, y - 0.041, 0.0026); cy(f, sun, 0.0100, 0.0100, 0.0010, 0.028, y + 0.050, 0.0030, LZ, 0, 0, 16);
      put(f, gFlat("frHill", [[-0.056, 0], [0.056, 0], [0.056, -0.022], [0.034, -0.040], [0.010, -0.018], [-0.018, -0.052], [-0.056, -0.020]], 0.0008), hill, 0, y - 0.006, 0.0030, LZ, 0, 0);
      put(f, gFlat("frPine", [[-0.056, 0], [-0.006, 0], [-0.016, -0.026], [-0.024, -0.012], [-0.034, -0.044], [-0.044, -0.016], [-0.056, -0.034]], 0.0008), hillD, 0, y - 0.036, 0.0036, LZ, 0, 0);
      const leg = bx(g, back, 0.050, 0.170, 0.003, 0, 0.084, -0.050, 0.34, 0, 0); leg.castShadow = false;
    },
    // a foam work vest standing as it hangs: two panels, the collar, the straps
    lifejacket: function (g) {
      const or = S(0xe8621c), orD = S(0xb94a10), strap = S(0x1c1d20), tape = S(0xd8dee2), buck = S(0x2c2f34);
      pw(g, or, 0.360, 0.480, 0.110, 0, 0.0, -0.060, true);
      for (const s of [-1, 1]) {
        const p = pw(g, or, 0.176, 0.440, 0.100, s * 0.094, 0, 0.034, true); p.rotation.y = s * 0.10;
        for (const y of [0.140, 0.300]) bx(g, orD, 0.150, 0.0040, 0.0060, s * 0.094, y, 0.0840, 0, s * 0.10, 0);
        bx(g, tape, 0.058, 0.046, 0.0050, s * 0.104, 0.372, 0.0700, -0.16, s * 0.10, 0);
        const sh2 = pw(g, or, 0.110, 0.150, 0.090, s * 0.104, 0.420, -0.022, true); sh2.rotation.z = s * 0.10;
        const c = sh(g, or, 0.052, s * 0.070, 0.560, -0.052, 0.72, 1.35, 0.85); c.rotation.z = s * 0.45;
      }
      sh(g, or, 0.056, 0, 0.606, -0.074, 1.55, 0.72, 0.80);
      for (const y of [0.096, 0.226]) { bx(g, strap, 0.386, 0.030, 0.006, 0, y, 0.0880); for (const s of [-1, 1]) bx(g, strap, 0.006, 0.030, 0.190, s * 0.190, y, -0.006); bx(g, buck, 0.058, 0.040, 0.014, 0, y, 0.0940); bx(g, S(0x4a4e55), 0.022, 0.026, 0.016, 0, y, 0.0952); }
      bx(g, strap, 0.004, 0.300, 0.004, 0, 0.255, 0.0840);
      cy(g, S(0xe8c23a), 0.007, 0.007, 0.044, 0.150, 0.400, 0.0820, 0, 0, 0.5, 10);          // the whistle on its loop
    },
    compass: function (g) {
      const brass = S(0xc9a04a), brassD = S(0x94702a), face = S(0xf4eeda), ink = S(0x22252a), red = S(0xc8322b), steel = S(0xd4dade), blue = S(0x2a4a7a);
      cy(g, brass, 0.0320, 0.0310, 0.0130, 0, 0.0065, 0, 0, 0, 0, 28); to(g, brassD, 0.0315, 0.0016, 0, 0.0130, 0, LZ, 0, 0); cy(g, face, 0.0290, 0.0290, 0.0010, 0, 0.0133, 0, 0, 0, 0, 28);
      for (let i = 0; i < 24; i++) { const a = i * TAU / 24; bx(g, ink, 0.0008, 0.0006, i % 6 ? 0.0024 : 0.0048, Math.sin(a) * 0.0262, 0.0140, Math.cos(a) * 0.0262, 0, a, 0); }
      put(g, gFlat("rose8", star(4, 0.0180, 0.0042), 0.0006), blue, 0, 0.0137, 0, 0, TAU / 8, 0).scale.set(0.72, 1, 0.72); put(g, gFlat("rose4", star(4, 0.0210, 0.0042), 0.0008), brassD, 0, 0.0139, 0);
      const n = new THREE.Group(); n.position.set(0, 0.0156, 0); n.rotation.y = 0.55; g.add(n); for (const s of [-1, 1]) put(n, gFlat("needle", [[-0.0030, 0], [0.0030, 0], [0, 0.0235]], 0.0010), s > 0 ? steel : red, 0, 0, 0, 0, s > 0 ? 0 : Math.PI, 0); cy(n, brass, 0.0022, 0.0022, 0.0030, 0, 0.0006, 0, 0, 0, 0, 10);
      const l = new THREE.Group(); l.position.set(0, 0.0125, -0.0325); l.rotation.x = -1.92; g.add(l); cy(l, brass, 0.0320, 0.0320, 0.0040, 0, 0.0020, 0.0320, 0, 0, 0, 28); cy(l, brassD, 0.0255, 0.0255, 0.0012, 0, -0.0004, 0.0320, 0, 0, 0, 24); bx(l, ink, 0.0008, 0.0050, 0.050, 0, 0.0020, 0.0320);
      cy(g, brassD, 0.0028, 0.0028, 0.0180, 0, 0.0125, -0.0325, 0, 0, LZ, 8); cy(g, brass, 0.0040, 0.0040, 0.0080, 0, 0.0065, 0.0350, LZ, 0, 0, 10); to(g, brass, 0.0085, 0.0014, 0, 0.0070, 0.0460, 0.9, 0, 0);
    },
    binoculars: function (g) {
      const body = S(0x24272b), rub = S(0x33373d), metal = S(0x8d949c), glass = S(0x3a5a86), glassL = S(0x7a9fcf), strap = S(0x3a2a1c);
      for (const s of [-1, 1]) {
        const x = s * 0.034; const c = (m, a, b, h, z) => cy(g, m, a, b, h, x, 0.030, z, LZ, 0, 0, 18);
        c(body, 0.0275, 0.0235, 0.062, 0.050); c(rub, 0.0290, 0.0290, 0.013, 0.078); c(glass, 0.0240, 0.0240, 0.0016, 0.0850); shl(g, glassL, 0.0070, x - 0.008, 0.038, 0.0850, 1, 1, 0.15);
        put(g, gRRect(0.050, 0.056, 0.016, 0.052), body, s * 0.031, 0.004, -0.006); put(g, gRRect(0.044, 0.050, 0.014, 0.0030), rub, s * 0.031, 0.0555, -0.006);
        c(body, 0.0170, 0.0190, 0.030, -0.046); c(rub, 0.0195, 0.0180, 0.016, -0.066); c(glass, 0.0125, 0.0125, 0.0016, -0.0745); put(g, gBand(0.0180, 0.0180, 0.0030, 18), metal, x, 0.030, -0.0565, LZ, 0, 0);
        to(g, metal, 0.0050, 0.0012, s * 0.058, 0.040, -0.020, 0, LZ, 0);
      }
      cy(g, metal, 0.0060, 0.0060, 0.090, 0, 0.036, 0.006, LZ, 0, 0, 12); cy(g, rub, 0.0120, 0.0120, 0.018, 0, 0.040, -0.014, LZ, 0, 0, 16); for (const z of [-0.036, 0.046]) bx(g, body, 0.030, 0.012, 0.010, 0, 0.030, z);
      tb(g, strap, "binoStrap", [[0.058, 0.040, -0.020], [0.086, 0.010, -0.050], [0.060, 0.004, -0.110], [0.0, 0.004, -0.126], [-0.060, 0.004, -0.108], [-0.086, 0.010, -0.050], [-0.058, 0.040, -0.020]], 0.0030, 34);
    },
    // a hurricane lamp: the fuel tank, the globe, the two air tubes, the bail
    lantern: function (g) {
      const red = S(0xb52c24), redD = S(0x861d18), steel = S(0xb8bec4), glass = S(0xf4e6b4), flame = S(0xffb03a), flameL = S(0xfff0b0), iron = S(0x3a3d42);
      la(g, red, "tank", [[0.0001, 0.0], [0.064, 0.0], [0.068, 0.005], [0.068, 0.030], [0.058, 0.046], [0.030, 0.054], [0.026, 0.066], [0.0001, 0.066]], 0, 0, 0, 22); bd(g, redD, 0.0685, 0.004, 0.018, 22); cy(g, steel, 0.0100, 0.0100, 0.010, 0.040, 0.054, 0.014, 0, 0, 0, 12);
      cy(g, steel, 0.0340, 0.0300, 0.010, 0, 0.070, 0, 0, 0, 0, 18); la(g, glass, "globe", [[0.028, 0.076], [0.041, 0.098], [0.043, 0.118], [0.036, 0.146], [0.027, 0.164]], 0, 0, 0, 20);
      cn(g, flame, 0.0110, 0.040, 0, 0.112, 0.036); cn(g, flameL, 0.0060, 0.022, 0, 0.106, 0.0420);
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.78; tb(g, steel, "guard" + i, [[Math.cos(a) * 0.030, 0.076, Math.sin(a) * 0.030], [Math.cos(a) * 0.046, 0.108, Math.sin(a) * 0.046], [Math.cos(a) * 0.029, 0.164, Math.sin(a) * 0.029]], 0.0014, 12); }
      cy(g, red, 0.0290, 0.0350, 0.012, 0, 0.170, 0, 0, 0, 0, 18); cy(g, red, 0.0210, 0.0260, 0.030, 0, 0.190, 0, 0, 0, 0, 16); la(g, redD, "hood", [[0.0001, 0.0265], [0.020, 0.022], [0.038, 0.006], [0.038, 0.0]], 0, 0.204, 0, 18); to(g, iron, 0.0100, 0.0016, 0, 0.238, 0, 0, 0, 0);
      for (const s of [-1, 1]) tb(g, red, "airTube" + s, [[s * 0.050, 0.044, 0], [s * 0.078, 0.070, 0], [s * 0.080, 0.120, 0], [s * 0.074, 0.176, 0], [s * 0.026, 0.194, 0]], 0.0064, 22);
      tb(g, iron, "bail", [[-0.080, 0.150, 0], [-0.086, 0.200, -0.030], [-0.050, 0.262, -0.052], [0, 0.280, -0.058], [0.050, 0.262, -0.052], [0.086, 0.200, -0.030], [0.080, 0.150, 0]], 0.0018, 30);
    },
    // a two-man tent in its sack: the drawn mouth, two straps, the poles and pegs down its side, the picture of it on the label
    tentroll: function (g) {
      const can = S(0xc87a2a), canD = S(0x9a5a1c), web = S(0x26282c), alu = S(0xc4c9ce), card = S(0xf2ecda), sky = S(0x9cc8dc), grass = S(0x5a8a42), tent = S(0xd8862e), L = 0.560, R = 0.088, y = R + 0.002;
      cy(g, can, R, R, L, 0, y, 0, 0, 0, LZ, 22); cn(g, canD, R, 0.060, L / 2 + 0.030, y, 0, 0, 0, -LZ); cy(g, canD, R * 0.985, R * 0.92, 0.014, -L / 2 - 0.007, y, 0, 0, 0, LZ, 20); cy(g, web, 0.012, 0.018, 0.030, L / 2 + 0.066, y, 0, 0, 0, LZ, 10);
      for (const x of [-0.165, 0.165]) { cy(g, web, R + 0.003, R + 0.003, 0.030, x, y, 0, 0, 0, LZ, 22); bx(g, alu, 0.036, 0.028, 0.008, x, y + 0.030, R - 0.002, -0.35); }
      tb(g, web, "tentGrip", [[-0.150, y + R, 0], [-0.090, y + R + 0.045, 0], [0.090, y + R + 0.045, 0], [0.150, y + R, 0]], 0.0070, 18);
      for (let i = 0; i < 4; i++) cy(g, alu, 0.0055, 0.0055, 0.430, 0.010, 0.012 + i * 0.012, -R + 0.006 - i * 0.004, 0, 0, LZ, 8);
      const z = R - 0.001; bx(g, card, 0.190, 0.092, 0.004, 0, y, z); bx(g, sky, 0.176, 0.050, 0.002, 0, y + 0.014, z + 0.0025); bx(g, grass, 0.176, 0.018, 0.002, 0, y - 0.018, z + 0.0028); put(g, gFlat("tentPic", [[-0.052, 0], [0.052, 0], [0, 0.046]], 0.0020), tent, 0, y - 0.016, z + 0.0040); put(g, gFlat("tentDoor", [[-0.013, 0], [0.013, 0], [0, 0.030]], 0.0020), web, 0, y - 0.016, z + 0.0056);
    },
    // a quilted bag rolled tight: the spiral of it at either end, two ties
    bedroll: function (g) {
      const out = S(0x2f4f6e), lin = S(0xb8402f), tie = S(0xe0d6bc), L = 0.400, R = 0.100, y = R + 0.002;
      cy(g, out, R, R, L, 0, y, 0, 0, 0, LZ, 24); for (let i = 0; i < 7; i++) to(g, out, R - 0.004, 0.0085, -L / 2 + 0.028 + i * (L - 0.056) / 6, y, 0, 0, LZ, 0);
      for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const r = R - 0.010 - k * 0.018; to(g, k % 2 ? out : lin, r, 0.0085, s * (L / 2), y, 0, 0, LZ, 0); }
      for (const x of [-0.100, 0.100]) { cy(g, tie, R + 0.007, R + 0.007, 0.014, x, y, 0, 0, 0, LZ, 24); bx(g, tie, 0.012, 0.050, 0.005, x + 0.012, y + 0.018, R + 0.006, 0, 0, 0.35); bx(g, tie, 0.012, 0.044, 0.005, x - 0.012, y + 0.016, R + 0.006, 0, 0, -0.40); }
    },
    // one burner on its bottle: the cartridge, the valve, the ring, three arms for the pot
    campstove: function (g) {
      const blue = S(0x2a5a9a), blueD = S(0x1d3f70), white = S(0xf2f0e8), steel = S(0xb4bac0), iron = S(0x3a3d42), brass = S(0xc09a4a), red = S(0xb8302a);
      la(g, blue, "gasCan", [[0.0001, 0.0], [0.050, 0.0], [0.054, 0.006], [0.054, 0.070], [0.046, 0.086], [0.018, 0.094], [0.0001, 0.094]], 0, 0, 0, 22); cy(g, white, 0.0546, 0.0546, 0.026, 0, 0.040, 0, 0, 0, 0, 22); cy(g, blueD, 0.0550, 0.0550, 0.004, 0, 0.058, 0, 0, 0, 0, 22);
      cy(g, brass, 0.012, 0.016, 0.026, 0, 0.106, 0, 0, 0, 0, 14); cy(g, steel, 0.004, 0.004, 0.050, 0.030, 0.108, 0, 0, 0, LZ, 8); cy(g, red, 0.014, 0.014, 0.008, 0.058, 0.108, 0, 0, 0, LZ, 12);
      cy(g, steel, 0.030, 0.012, 0.026, 0, 0.132, 0, 0, 0, 0, 18); cy(g, iron, 0.031, 0.031, 0.008, 0, 0.148, 0, 0, 0, 0, 18); for (let i = 0; i < 10; i++) { const a = i * TAU / 10; cy(g, brass, 0.0024, 0.0024, 0.003, Math.cos(a) * 0.022, 0.1530, Math.sin(a) * 0.022, 0, 0, 0, 6); }
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; tb(g, iron, "stoveArm" + i, [[Math.cos(a) * 0.012, 0.120, Math.sin(a) * 0.012], [Math.cos(a) * 0.060, 0.128, Math.sin(a) * 0.060], [Math.cos(a) * 0.074, 0.162, Math.sin(a) * 0.074], [Math.cos(a) * 0.030, 0.164, Math.sin(a) * 0.030]], 0.0032, 14); }
    },
    // hide work gloves, one on the other
    gloves: function (g) {
      const hide = S(0xc9964c), hideD = S(0xa87634), cuff = S(0x4a6a86), stitch = S(0xf0e2c0), pad = S(0x8f5a2c);
      for (const [x, y, ry, m] of [[-0.022, 0, 0.32, 1], [0.030, 0.022, -0.22, -1]]) {
        const h = new THREE.Group(); h.position.set(x, y, 0.010); h.rotation.y = ry; g.add(h);
        put(h, gRRect(0.100, 0.100, 0.024, 0.022), hide, 0, 0, -0.004);
        for (let i = 0; i < 4; i++) { const L = [0.070, 0.080, 0.074, 0.056][i], fx = m * (-0.0375 + i * 0.0250); const f = cy(h, i % 2 ? hide : hideD, 0.0115, 0.0125, L, fx, 0.0118, 0.044 + L / 2, LZ, 0, 0, 10); f.scale.set(1, 1, 0.88); sh(h, i % 2 ? hide : hideD, 0.0115, fx, 0.0118, 0.044 + L, 1, 0.88, 0.8); }
        const th = cy(h, hide, 0.0125, 0.0150, 0.062, m * -0.064, 0.0125, 0.012, 0, 0, 0, 10); th.rotation.order = "YXZ"; th.rotation.set(LZ, m * -0.62, 0); sh(h, hide, 0.0125, m * -0.082, 0.0125, 0.0375, 1, 0.9, 1);
        put(h, gRRect(0.078, 0.056, 0.014, 0.0030), pad, 0, 0.0220, 0.000); for (const s of [-1, 1]) bx(h, stitch, 0.0010, 0.0034, 0.048, s * 0.0345, 0.0222, 0.000); for (const z of [-0.0240, 0.0240]) bx(h, stitch, 0.062, 0.0034, 0.0010, 0, 0.0222, z);
        put(h, gRRect(0.112, 0.066, 0.008, 0.0240), cuff, 0, 0, -0.080); for (let i = 0; i < 3; i++) bx(h, stitch, 0.100, 0.0012, 0.0030, 0, 0.0245, -0.096 + i * 0.014);
      }
    },
    // a packet of sunflower seed, its picture up (head at -Z)
    seeds: function (g) {
      const W = 0.082, L = 0.116, y = 0.0042, paper = S(0xf0e6cc), green = S(0x3f7f3a), pet = S(0xf2b81c), petD = S(0xd98f14), core = S(0x4a2a14), sky = S(0x9fcfe0), stem = S(0x4f8f38), ink = S(0x2a2a22);
      bx(g, paper, W, 0.0036, L, 0, 0.0018, 0); bx(g, S(0xd8ccac), W, 0.0040, 0.0100, 0, 0.0020, -L / 2 + 0.005);
      bx(g, sky, W - 0.010, 0.0006, 0.070, 0, y - 0.0004, 0.016); bx(g, stem, W - 0.010, 0.0006, 0.014, 0, y - 0.0002, 0.044);
      bx(g, green, W, 0.0008, 0.0240, 0, y - 0.0003, -0.034); for (const w of [[0.056, -0.038, 0.0070], [0.040, -0.028, 0.0036]]) bx(g, paper, w[0], 0.0008, w[2], 0, y + 0.0002, w[1]);
      bx(g, stem, 0.0034, 0.0008, 0.034, 0, y, 0.034); for (const s of [-1, 1]) put(g, gFlat("seedLeaf", [[0, 0], [0.010, -0.006], [0.020, -0.002], [0.010, 0.004]], 0.0008), stem, 0, y, 0.040, 0, s > 0 ? 0 : Math.PI, 0);
      put(g, gFlat("petalsB", star(14, 0.0265, 0.0150), 0.0010), petD, 0, y, 0.010, 0, 0.22, 0); put(g, gFlat("petalsA", star(14, 0.0250, 0.0140), 0.0010), pet, 0, y + 0.0008, 0.010);
      cy(g, core, 0.0110, 0.0110, 0.0020, 0, y + 0.0014, 0.010, 0, 0, 0, 16); cy(g, S(0x7a4a20), 0.0062, 0.0062, 0.0024, 0, y + 0.0016, 0.010, 0, 0, 0, 12);
      bx(g, ink, 0.026, 0.0008, 0.0030, 0.020, y, 0.0530);
    },
    // layer mash: a paper sack, the hen on it, the sewn mouth
    feedsack: function (g) {
      const kraft = S(0xc9a878), band = S(0x2f6a48), cream = S(0xf0e6cc), red = S(0xc0322a), sew = S(0xf4f0e2), hen = S(0xa8542a), henD = S(0x6a2f18), yel = S(0xe8b02c);
      const W = 0.300, H = 0.430, D = 0.120;
      pw(g, kraft, W, H, D, 0, 0, 0, true); pw(g, band, W + 0.002, 0.060, D + 0.002, 0, 0.026, 0, true); pw(g, band, W + 0.001, 0.050, D + 0.0014, 0, 0.250, 0, true);
      bx(g, kraft, W * 0.96, 0.022, 0.012, 0, H - 0.004, 0); bx(g, sew, W * 0.94, 0.0024, 0.014, 0, H - 0.008, 0); for (let i = 0; i < 16; i++) bx(g, sew, 0.0030, 0.0110, 0.015, -0.130 + i * 0.0173, H - 0.008, 0);
      const z = D / 2 - 0.0008; bx(g, cream, 0.190, 0.0160, 0.003, 0, 0.276, z); bx(g, cream, 0.120, 0.0110, 0.003, 0, 0.056, z);
      cy(g, cream, 0.062, 0.062, 0.003, 0, 0.166, z, LZ, 0, 0, 26);
      const q = z + 0.0020; sh(g, hen, 0.030, 0.002, 0.160, q, 1.15, 0.85, 0.12); sh(g, hen, 0.0135, 0.030, 0.186, q, 1, 1, 0.2); const tail = put(g, gFlat("henTail", [[0, 0], [-0.034, -0.030], [-0.026, -0.006], [-0.034, 0.004]], 0.0016), henD, -0.022, 0.166, q, LZ, 0, 0); tail.castShadow = false;
      sh(g, henD, 0.017, -0.004, 0.160, q + 0.0024, 1.2, 0.62, 0.12); for (const x of [0.024, 0.030, 0.036]) sh(g, red, 0.0050, x, 0.200, q, 0.8, 1.1, 0.3); put(g, gFlat("beak", [[0, -0.004], [0.010, 0], [0, 0.004]], 0.0016), yel, 0.0425, 0.186, q, LZ, 0, 0);
      for (const x of [-0.006, 0.012]) { bx(g, yel, 0.0030, 0.020, 0.0016, x, 0.128, q); bx(g, yel, 0.0120, 0.0028, 0.0016, x + 0.002, 0.118, q); }
    },
    // a pilot's headset resting on its cups, the boom out in front
    headset: function (g) {
      const green = S(0x3f7a5a), blk = S(0x1f2226), foam = S(0x2c2f34), steel = S(0xb4bac0);
      put(g, gTorArc(0.078, 0.0052, Math.PI, 22), steel, 0, 0.088, 0); put(g, gTorArc(0.080, 0.0110, Math.PI * 0.62, 18), blk, 0, 0.088, 0, 0, 0, Math.PI * 0.19).scale.set(1, 1, 1.5);
      for (const s of [-1, 1]) { const e = new THREE.Group(); e.position.set(s * 0.079, 0.058, 0); e.rotation.z = s * -0.10; g.add(e);
        const cup = sh(e, green, 0.044, s * 0.010, 0, 0, 0.58, 1.30, 1); cup.castShadow = true; const pad = to(e, foam, 0.032, 0.0125, s * -0.016, 0, 0, 0, LZ, 0); pad.scale.set(1, 1.30, 1); bx(e, blk, 0.0100, 0.034, 0.020, s * 0.033, 0.004, 0); bx(e, steel, 0.0050, 0.050, 0.0080, s * 0.022, 0.058, 0); }
      tb(g, steel, "boom", [[-0.108, 0.052, 0.010], [-0.112, 0.032, 0.050], [-0.082, 0.022, 0.092], [-0.036, 0.022, 0.108]], 0.0026, 20); sh(g, foam, 0.0125, -0.026, 0.022, 0.110, 1.5, 1, 1);
      tb(g, blk, "hsLead", [[0.098, 0.008, 0.0], [0.110, 0.004, 0.040], [0.074, 0.004, 0.090], [0.030, 0.004, 0.070], [0.052, 0.004, 0.030], [0.096, 0.006, 0.058], [0.072, 0.004, 0.112]], 0.0026, 40); cy(g, steel, 0.0036, 0.0036, 0.026, 0.066, 0.005, 0.124, LZ, 0, 0.4, 8);
    },
    sunscreen: function (g) {
      const or = S(0xf0922a), cap = S(0x1f6fa8), white = S(0xf8f4ea), sun = S(0xf6d23a), deep = S(0xd9601e);
      cy(g, cap, 0.0250, 0.0265, 0.030, 0, 0.015, 0, 0, 0, 0, 20).scale.set(1, 1, 0.72); for (let i = 0; i < 9; i++) { const a = i * TAU / 9; bx(g, cap, 0.0024, 0.024, 0.0024, Math.cos(a) * 0.0262, 0.015, Math.sin(a) * 0.0188, 0, -a, 0); }
      const body = la(g, or, "sunTube", [[0.024, 0.030], [0.029, 0.036], [0.031, 0.060], [0.031, 0.130], [0.030, 0.158]], 0, 0, 0, 20); body.scale.set(1, 1, 0.70); bx(g, or, 0.064, 0.014, 0.0070, 0, 0.162, 0); pw(g, or, 0.0610, 0.034, 0.041, 0, 0.133, 0, false);
      const z = 0.0220; cy(g, sun, 0.0125, 0.0125, 0.0012, 0, 0.116, z, LZ, 0, 0, 18); for (let i = 0; i < 10; i++) { const a = i * TAU / 10; bx(g, sun, 0.0022, 0.0070, 0.0012, Math.sin(a) * 0.0180, 0.116 + Math.cos(a) * 0.0180, z, 0, 0, -a); }
      bx(g, white, 0.044, 0.0110, 0.0014, 0, 0.084, z); bx(g, deep, 0.034, 0.0036, 0.0018, 0, 0.084, z); cy(g, white, 0.0110, 0.0110, 0.0014, 0, 0.060, z, LZ, 0, 0, 16); for (const s of [-1, 1]) bx(g, deep, 0.0032, 0.0100, 0.0018, s * 0.0034, 0.060, z); 
    },
    boardwax: function (g) {
      const wax = S(0xf2e6d2), waxD = S(0xe0cfb2), blue = S(0x2a7fa8), white = S(0xf6f8f6), pink = S(0xe0607a);
      cy(g, wax, 0.0400, 0.0420, 0.0220, 0, 0.0110, 0, 0, 0, 0, 24); cy(g, waxD, 0.0360, 0.0360, 0.0010, 0, 0.0224, 0, 0, 0, 0, 24);
      put(g, gBand(0.0424, 0.0426, 0.0130, 24), blue, 0, 0.0100, 0); cy(g, blue, 0.0300, 0.0300, 0.0012, 0, 0.0230, 0, 0, 0, 0, 24);
      put(g, gFlat("wave", [[-0.026, 0.008], [-0.018, -0.006], [-0.006, -0.013], [0.007, -0.010], [0.012, -0.002], [0.006, 0.002], [0.003, -0.003], [-0.003, -0.003], [-0.002, 0.004], [0.010, 0.008], [0.026, 0.007], [0.022, 0.015], [-0.021, 0.015]], 0.0010), white, 0, 0.0233, 0); cy(g, pink, 0.0052, 0.0052, 0.0012, 0.0140, 0.0236, -0.0150, 0, 0, 0, 14);
    },
    // a beach towel folded in three, the stripes running round the folds
    towel: function (g) {
      const W = 0.300, L = 0.230, cols = [S(0xf4efe2), S(0x2a7fa8), S(0xf4efe2), S(0xe8703a), S(0xf4efe2), S(0xf2c23a), S(0xf4efe2)];
      for (let k = 0; k < 3; k++) for (let i = 0; i < 7; i++) { const w = W / 7, x = -W / 2 + (i + 0.5) * w, y = 0.0125 + k * 0.0240, l = L - k * 0.004; bx(g, cols[i], w, 0.0220, l, x, y, 0); cy(g, cols[i], 0.0110, 0.0110, w, x, y, l / 2, 0, 0, LZ, 10); if (k === 2) cy(g, cols[i], 0.0110, 0.0110, w, x, y, -l / 2, 0, 0, LZ, 10); }
      for (let i = 0; i < 24; i++) bx(g, cols[0], 0.0036, 0.0024, 0.0170, -W / 2 + 0.006 + i * 0.0125, 0.0030, L / 2 + 0.014, 0.10, 0, 0);
    },
    perfume: function (g) {
      const juice = S(0xe0a878), glass = S(0xf3e0d0), gold = S(0xd2a64a), white = S(0xf6f2ea), ink = S(0x2a2420);
      put(g, gRRect(0.060, 0.032, 0.006, 0.070), glass, 0, 0, 0); put(g, gRRect(0.052, 0.0335, 0.004, 0.050), juice, 0, 0.008, 0);
      put(g, gRRect(0.050, 0.026, 0.006, 0.005), glass, 0, 0.070, 0); cy(g, gold, 0.0085, 0.0085, 0.012, 0, 0.081, 0, 0, 0, 0, 16); bd(g, gold, 0.0098, 0.0030, 0.0765, 16);
      const s = put(g, gDod(0.0165), glass, 0, 0.1000, 0); s.scale.set(1.1, 0.95, 0.9); s.rotation.y = 0.4; oc(g, S(0xfff6ea), 0.0085, 0, 0.1010, 0.0080);
      bx(g, white, 0.034, 0.026, 0.0010, 0, 0.034, 0.0172); bx(g, ink, 0.022, 0.0040, 0.0014, 0, 0.038, 0.0172); bx(g, gold, 0.014, 0.0018, 0.0014, 0, 0.029, 0.0172); for (const y of [0.0215, 0.0465]) bx(g, gold, 0.034, 0.0010, 0.0014, 0, y, 0.0172);
    },
    // eight metres of manila, coiled and tied off
    hemprope: function (g) {
      const hemp = S(0xc49a58), hempD = S(0x9a7438), tie = S(0x7a5a2a);
      for (let k = 0; k < 4; k++) { to(g, k % 2 ? hemp : hempD, 0.098 - (k % 2) * 0.004, 0.0100, (k % 2) * 0.003, 0.0100 + k * 0.0170, 0, LZ, 0, 0); to(g, k % 2 ? hempD : hemp, 0.077 + (k % 2) * 0.003, 0.0100, 0, 0.0110 + k * 0.0170, (k % 2) * 0.003, LZ, 0, 0); }
      for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; for (const q of [-0.010, 0, 0.010]) { const t = to(g, tie, 0.0390, 0.0050, Math.cos(a) * 0.087 - Math.sin(a) * q, 0.0350, Math.sin(a) * 0.087 + Math.cos(a) * q, 0, -a, 0); t.scale.set(0.72, 0.98, 1); } }
      tb(g, hemp, "ropeEnd", [[0.096, 0.068, 0.010], [0.118, 0.052, 0.050], [0.122, 0.014, 0.090], [0.090, 0.010, 0.130], [0.040, 0.010, 0.140]], 0.0098, 26); cy(g, tie, 0.0108, 0.0108, 0.016, 0.044, 0.010, 0.140, 0, -0.18, LZ, 10); for (let i = 0; i < 4; i++) bx(g, hemp, 0.020, 0.0040, 0.0030, 0.022, 0.010 + (i - 1.5) * 0.0030, 0.1385 + (i % 2) * 0.004, 0, 0.15 * (i - 1.5), 0);
    },

    /* ---- WHAT USED TO BE A BROWN PARCEL: things the catalog sold with no
       model of their own. ---- */
    supper: function (g) {
      const plate = S(0xf4f3ee), rim = S(0x4a6f9a), meat = S(0x9a5a30), meatD = S(0x74401f), mash = S(0xf2e4b4), gravy = S(0x6a3a1c), pea = S(0x5f9f3e), car = S(0xe07a24);
      la(g, plate, "dinPlate", [[0.0001, 0.003], [0.062, 0.0], [0.074, 0.002], [0.112, 0.014], [0.112, 0.016], [0.072, 0.005], [0.0001, 0.005]], 0, 0, 0, 26); to(g, rim, 0.108, 0.0014, 0, 0.0155, 0, LZ, 0, 0);
      const c = new THREE.Group(); c.position.set(-0.030, 0.022, 0.020); c.rotation.y = 0.5; g.add(c); sh(c, meat, 0.030, 0, 0, 0, 1, 0.70, 1.35); sh(c, meatD, 0.017, 0.012, 0.010, -0.010, 1, 0.6, 1.4); cn(c, meat, 0.018, 0.042, 0, 0.000, 0.048, LZ, 0, 0); cy(c, S(0xefe4cc), 0.0040, 0.0040, 0.026, 0, 0.000, 0.072, LZ, 0, 0, 8); for (const s of [-1, 1]) sh(c, S(0xefe4cc), 0.0055, s * 0.0036, 0, 0.086);
      sh(g, mash, 0.034, 0.036, 0.016, -0.026, 1, 0.62, 0.9); sh(g, mash, 0.022, 0.026, 0.028, -0.020, 1, 0.6, 1); cy(g, gravy, 0.018, 0.012, 0.004, 0.030, 0.0405, -0.022, 0, 0, 0, 14); sh(g, gravy, 0.012, 0.050, 0.022, -0.004, 0.8, 1.1, 1.4);
      for (let i = 0; i < 18; i++) { const a = i * 2.4, r = 0.005 * Math.sqrt(i); sh(g, pea, 0.0058, 0.036 + Math.cos(a) * r * 1.2, 0.0115 + (i < 7 ? 0.0070 : 0), 0.046 + Math.sin(a) * r, 1, 0.95, 1); }
      for (let i = 0; i < 5; i++) cy(g, car, 0.0085, 0.0085, 0.0050, -0.052 + i * 0.012, 0.0120 + (i % 2) * 0.004, -0.044 - (i % 2) * 0.008, 0.25 * (i % 3 - 1), 0, 0.3 * (i % 2), 10);
    },
    zipties: function (g) {
      const blk = S(0x1f2226), blkL = S(0x3a3f46), band = S(0xe8b02c);
      for (let i = 0; i < 12; i++) { const x = ((i * 0.618) % 1 - 0.5) * 0.030, y = 0.0030 + ((i * 0.382) % 1) * 0.0150, z = (i % 3 - 1) * 0.005; bx(g, i % 3 ? blk : blkL, 0.0046, 0.0013, 0.255, x, y, z, 0.01 * (i % 3 - 1), 0.018 * ((i % 5) - 2), 0.4 * (i % 3 - 1)); bx(g, blk, 0.0076, 0.0056, 0.0080, x - 0.0022 * ((i % 5) - 2), y + 0.0008, 0.130 + z, 0, 0, 0.4 * (i % 3 - 1)); }
      for (const z of [-0.050, 0.060]) { bx(g, band, 0.0390, 0.0014, 0.012, 0, 0.0206, z); bx(g, band, 0.0390, 0.0014, 0.012, 0, 0.0008, z); for (const s of [-1, 1]) bx(g, band, 0.0014, 0.0205, 0.012, s * 0.0194, 0.0106, z); }
      // one drawn up into its loop beside the bundle
      const L = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * (TAU - 0.35); L.push([0.054 + Math.cos(a) * 0.026, 0.0030, Math.sin(a) * 0.026 + 0.020]); } tb(g, blk, "tieLoop", L, 0.0021, 30); bx(g, blkL, 0.0080, 0.0060, 0.0080, 0.0800, 0.0035, 0.0150); bx(g, blk, 0.0046, 0.0013, 0.060, 0.0820, 0.0040, -0.0160, 0, -0.12, 0);
    },
    handcuffs: function (g) {
      const st = S(0xb8c0c8), stD = S(0x868e98), hole = S(0x1a1c20);
      for (const s of [-1, 1]) {
        const c = new THREE.Group(); c.position.set(s * 0.012, 0.0055, s * 0.062); c.rotation.y = s > 0 ? 0.35 : Math.PI + 0.20; g.add(c);
        put(c, G("cuffBow", function () { return new THREE.TorusGeometry(0.0330, 0.0044, 8, 30); }), st, 0, 0, 0, LZ, 0, 0).scale.set(1, 1.10, 1.25);
        put(c, gRRect(0.030, 0.036, 0.007, 0.0110), st, 0.0290, -0.0055, 0.000); put(c, gRRect(0.022, 0.028, 0.005, 0.0120), stD, 0.0310, -0.0060, 0.000);
        cy(c, hole, 0.0026, 0.0026, 0.0126, 0.0310, 0.0002, 0.004, 0, 0, 0, 10); for (let i = 0; i < 7; i++) { const a = 1.0 + i * 0.13; bx(c, stD, 0.0040, 0.0070, 0.0018, Math.cos(a) * 0.0360, 0, Math.sin(a) * 0.0395, 0, -a, 0); }
        cy(c, stD, 0.0036, 0.0036, 0.0130, -0.0050, 0, -0.0370, 0, 0, 0, 10); to(c, st, 0.0055, 0.0018, -0.0050, 0, -0.0420, LZ, 0, 0);
      }
      for (let i = 0; i < 3; i++) { const t = to(g, i % 2 ? stD : st, 0.0072, 0.0020, 0.001 * (i - 1), 0.0070, -0.0140 + i * 0.0140, i % 2 ? 0 : LZ, i % 2 ? LZ : 0, 0); t.scale.set(i % 2 ? 1.35 : 0.85, i % 2 ? 0.85 : 1.35, 1); }
    },
    // a bunch in its paper, lying down: seven heads, the ribbon
    flowers: function (g) {
      const paper = S(0xf0e8d8), paperD = S(0xdcd0ba), rib = S(0xd0486a), stem = S(0x4f8a3c), leaf = S(0x3f7a34), cols = [S(0xe0455c), S(0xf4f0e8), S(0xf2b83a), S(0xe88aa6), S(0xe0455c), S(0xf4f0e8), S(0xb05ac0)], eye = S(0xf0b428), eyeD = S(0x6a3a1c);
      const w = cn(g, paper, 0.070, 0.250, 0, 0.066, -0.020, -LZ, 0, 0); w.scale.set(1, 1, 0.92);
      const w2 = put(g, gCyl(0.082, 0.040, 0.110, 14, 0, Math.PI * 1.25), paperD, 0, 0.068, 0.072, LZ, 0, 0.25); w2.scale.set(1, 1, 0.9);
      for (let i = 0; i < 5; i++) cy(g, stem, 0.0026, 0.0026, 0.090, (i - 2) * 0.006, 0.060 + (i % 2) * 0.008, -0.170, LZ, 0, (i - 2) * 0.07, 6);
      for (let i = 0; i < 7; i++) {
        const a = i * TAU / 6, r = i < 6 ? 0.044 : 0, h = new THREE.Group(); h.position.set(Math.cos(a) * r, 0.070 + Math.sin(a) * r * 0.86, 0.128 + (i % 2) * 0.012 + (i === 6 ? 0.018 : 0)); h.rotation.set(LZ - Math.sin(a) * 0.45 * (r ? 1 : 0), 0, -Math.cos(a) * 0.45 * (r ? 1 : 0)); g.add(h);
        for (let k = 0; k < 6; k++) { const b = k * TAU / 6; const p = shl(h, cols[i], 0.0125, Math.cos(b) * 0.0140, 0, Math.sin(b) * 0.0140, 1.05, 0.35, 0.72); p.rotation.set(0, -b, 0.35); } shl(h, i % 2 ? eyeD : eye, 0.0082, 0, 0.0040, 0, 1, 0.6, 1);
      }
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.52; const l = shl(g, leaf, 0.020, Math.cos(a) * 0.064, 0.070 + Math.sin(a) * 0.056, 0.108, 0.55, 0.16, 1.3); l.rotation.z = a + LZ; }
      put(g, gBand(0.0300, 0.0230, 0.016, 14), rib, 0, 0.066, -0.066, LZ, 0, 0); for (const s of [-1, 1]) { const b = to(g, rib, 0.0120, 0.0034, s * 0.0130, 0.096, -0.064, 0, 0, 0); b.scale.set(1.2, 0.7, 1.6); bx(g, rib, 0.0080, 0.0014, 0.046, s * 0.0130, 0.090, -0.040, 0.30, s * 0.35, 0); }
    },
    // the lock on its card: the keyed cylinder, the bolt thrown, two keys
    deadbolt: function (g) {
      const card = S(0x2a4a6a), cream = S(0xf0ead8), brass = S(0xcaa04a), brassL = S(0xe6c672), hole = S(0x1c1a16), steel = S(0xc0c6cc);
      bx(g, card, 0.110, 0.170, 0.0030, 0, 0.085, -0.0140); bx(g, cream, 0.090, 0.0200, 0.0034, 0, 0.152, -0.0138); bx(g, card, 0.062, 0.0060, 0.0040, 0, 0.152, -0.0138); cy(g, S(0x111214), 0.0040, 0.0040, 0.0036, 0, 0.1655, -0.0138, LZ, 0, 0, 10);
      cy(g, brass, 0.0330, 0.0350, 0.0140, -0.010, 0.092, -0.0050, LZ, 0, 0, 24); cy(g, brassL, 0.0255, 0.0290, 0.0100, -0.010, 0.092, 0.0060, LZ, 0, 0, 24); cy(g, brass, 0.0130, 0.0130, 0.0040, -0.010, 0.092, 0.0120, LZ, 0, 0, 16); bx(g, hole, 0.0022, 0.0120, 0.0010, -0.010, 0.092, 0.0142); cy(g, hole, 0.0022, 0.0022, 0.0010, -0.010, 0.0960, 0.0142, LZ, 0, 0, 8);
      bx(g, brass, 0.0040, 0.0560, 0.0230, 0.0320, 0.092, -0.0010); put(g, gRRect(0.0230, 0.0150, 0.0030, 0.0240), steel, 0.0360, 0.092, -0.0010, 0, 0, -LZ); for (const s of [-1, 1]) cy(g, steel, 0.0032, 0.0032, 0.0016, 0.0342, 0.092 + s * 0.0215, 0, 0, 0, LZ, 8);
      for (const [x, r] of [[-0.018, 0.25], [0.012, -0.20]]) { const k = new THREE.Group(); k.position.set(x, 0.044, -0.0100); k.rotation.z = r; g.add(k); cy(k, brassL, 0.0110, 0.0110, 0.0020, 0, 0, 0, LZ, 0, 0, 16); cy(k, card, 0.0034, 0.0034, 0.0024, 0, 0.0040, 0, LZ, 0, 0, 10); bx(k, brassL, 0.0064, 0.0290, 0.0018, 0, -0.0240, 0); for (let i = 0; i < 4; i++) bx(k, brassL, 0.0026, 0.0030, 0.0018, 0.0040, -0.0190 - i * 0.0056, 0); }
    },
    // a flake off the bale, still in its two strings
    hay: function (g) {
      const hayM = S(0xd2b04e), hayD = S(0xa98a34), hayL = S(0xe9d07e), twine = S(0xd2642a);
      bx(g, hayM, 0.340, 0.130, 0.420, 0, 0.068, 0); bx(g, hayD, 0.346, 0.022, 0.424, 0, 0.040, 0); bx(g, hayD, 0.345, 0.018, 0.423, 0, 0.092, 0); bx(g, hayL, 0.334, 0.010, 0.414, 0, 0.132, 0);
      for (let i = 0; i < 46; i++) { const a = (i * 0.618) % 1, b = (i * 0.382 + 0.13) % 1, f = i % 4, x = f < 2 ? (a - 0.5) * 0.33 : (f === 2 ? 0.171 : -0.171), z = f < 2 ? (b - 0.5) * 0.41 : (b - 0.5) * 0.40, y = f < 2 ? 0.138 : 0.015 + a * 0.11; bx(g, i % 3 ? hayL : hayD, 0.0032, 0.0028, 0.060 + (i % 5) * 0.012, x, y, z, (f < 2 ? 0.10 : 0.6) * ((i % 3) - 1), i * 1.7, 0.10 * ((i % 5) - 2)); }
      for (let i = 0; i < 18; i++) bx(g, i % 2 ? hayL : hayM, 0.0030, 0.0030, 0.050, ((i * 0.618) % 1 - 0.5) * 0.32, 0.020 + ((i * 0.27) % 1) * 0.10, 0.222, 0.4 * ((i % 3) - 1), 0.5 * ((i % 5) - 2), 0);
      for (const x of [-0.090, 0.090]) { bx(g, twine, 0.0060, 0.0050, 0.432, x, 0.1385, 0); for (const s of [-1, 1]) bx(g, twine, 0.0060, 0.140, 0.0050, x, 0.070, s * 0.214); }
    },
    // the feed scoop standing in an open bag
    oats: function (g) {
      const sack = S(0xb99a68), sackD = S(0x957746), oat = S(0xe2c88c), oatD = S(0xc4a562), steel = S(0xb4bac0), wood = S(0x7a4e2a), ink = S(0x2f5a3a);
      la(g, sack, "oatSack", [[0.0001, 0.0], [0.066, 0.0], [0.084, 0.020], [0.090, 0.080], [0.084, 0.140], [0.078, 0.168]], 0, 0, 0, 18); to(g, sackD, 0.080, 0.0130, 0, 0.170, 0, LZ, 0, 0); to(g, sack, 0.083, 0.0110, 0, 0.156, 0, LZ, 0, 0);
      sh(g, oat, 0.074, 0, 0.158, 0, 1, 0.40, 1); for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 0.011 * Math.sqrt(i); const o = shl(g, i % 3 ? oat : oatD, 0.0044, Math.cos(a) * r, 0.158 + 0.0300 * Math.sqrt(Math.max(0, 1 - r * r / 0.0056)), Math.sin(a) * r, 0.7, 0.6, 1.6); o.rotation.y = a * 2; }
      cy(g, S(0xefe4cc), 0.040, 0.040, 0.0030, 0, 0.084, 0.0870, LZ, 0, 0, 22); for (let i = 0; i < 5; i++) { const e = sh(g, ink, 0.0060, (i % 2 ? 1 : -1) * 0.0070, 0.070 + i * 0.0080, 0.0890, 0.6, 1.3, 0.25); e.rotation.z = (i % 2 ? -1 : 1) * 0.5; } bx(g, ink, 0.0016, 0.050, 0.0014, 0, 0.082, 0.0890);
      const s = new THREE.Group(); s.position.set(0.030, 0.196, -0.014); s.rotation.set(0.55, -0.6, 0.15); g.add(s); put(s, gCyl(0.0300, 0.0300, 0.080, 16, LZ, Math.PI), steel, 0, 0.012, 0.012, LZ, 0, 0); cy(s, steel, 0.0290, 0.0290, 0.0024, 0, 0.012, -0.028, LZ, 0, 0, 16); cy(s, wood, 0.0095, 0.0080, 0.080, 0, 0.012, -0.070, LZ, 0, 0, 12); sh(s, wood, 0.0100, 0, 0.012, -0.110);
    },
    sugarcube: function (g) {
      const white = S(0xf6f4ee), shade = S(0xe2ded2), blue = S(0x3a6aa8), paper = S(0xf0ece0);
      const cube = function (x, y, z, r) { const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.y = r; g.add(c); bx(c, white, 0.0165, 0.0150, 0.0165, 0, 0, 0); bx(c, shade, 0.0150, 0.0154, 0.0150, 0, 0, 0); for (let i = 0; i < 10; i++) bx(c, i % 2 ? white : shade, 0.0022, 0.0022, 0.0022, ((i * 0.618) % 1 - 0.5) * 0.0130, 0.0070, ((i * 0.382) % 1 - 0.5) * 0.0130, i, i, 0); };
      bx(g, paper, 0.060, 0.0008, 0.046, 0, 0.0004, 0, 0, 0.2, 0); bx(g, blue, 0.060, 0.0010, 0.0050, 0.0034, 0.0006, 0.0160, 0, 0.2, 0); cube(-0.0110, 0.0085, 0.0020, 0.15); cube(0.0110, 0.0085, -0.0040, -0.25); cube(0.0010, 0.0240, 0.0000, 0.55);
    },
    // a dandy brush lying on its back, the bristles up
    brush: function (g) {
      const wood = S(0xa86a38), woodD = S(0x7a4822), br = S(0xe6d2a0), brD = S(0x2a221c), strap = S(0x3a2a1e), brass = S(0xc9a04a);
      put(g, gRRect(0.064, 0.205, 0.028, 0.0180), wood, 0, 0.004, 0); put(g, gRRect(0.056, 0.196, 0.025, 0.0050), woodD, 0, 0, 0); put(g, gRRect(0.052, 0.190, 0.022, 0.0020), woodD, 0, 0.0220, 0);
      for (let r = 0; r < 5; r++) for (let i = 0; i < 13; i++) { const x = (r - 2) * 0.0098, z = (i - 6) * 0.0140; if (Math.abs(r - 2) === 2 && Math.abs(i - 6) > 5) continue; const b = cy(g, r === 0 || r === 4 || i === 0 || i === 12 ? brD : br, 0.0054, 0.0030, 0.030, x * 1.10, 0.0380, z * 1.03, (i - 6) * 0.012, 0, -(r - 2) * 0.045, 6); b.castShadow = false; }
      bx(g, strap, 0.072, 0.0220, 0.034, 0, 0.0120, 0.004); for (const s of [-1, 1]) cy(g, brass, 0.0040, 0.0040, 0.0020, s * 0.0366, 0.0130, 0.004, 0, 0, LZ, 10);
    },
    // WESTERN BOOTS are the pair the foot wears (entities/footwear.js), stood together
    boots: function (g, C, name, row) {
      const W = CBZ.westernWear, p = W && row && W.BY[row.visualId], F = CBZ.footwear;
      if (!p || !F) { BUILD.shoes(g, C, name); return; }
      const q = F.geometry(p.western.boot, 1, 0), D = [0.086, 0.112, 0.205], P = q.upper.attributes.position;
      if (!q.upper.boundingBox) q.upper.computeBoundingBox();
      const bb = q.upper.boundingBox, top = bb.max.y, H = top - bb.min.y;
      // the throat: how wide the shaft is at its top, so the dark inside sits in it
      let rx = 0, z0 = 9, z1 = -9;
      for (let i = 0; i < P.count; i++) if (P.getY(i) > top - H * 0.16) { rx = Math.max(rx, Math.abs(P.getX(i))); z0 = Math.min(z0, P.getZ(i)); z1 = Math.max(z1, P.getZ(i)); }
      for (const s of [-1, 1]) {
        const b = new THREE.Group(); b.position.set(s * 0.066, -bb.min.y * D[1], s * 0.012); b.rotation.y = s * 0.12; b.scale.set(s * D[0], D[1], D[2]); g.add(b);
        put(b, q.upper, S(p.western.hex), 0, 0, 0); if (q.trim) put(b, q.trim, S(typeof q.trimColor === "number" ? q.trimColor : 0x17110c), 0, 0, 0);
        if (q.art) put(b, q.art, ART(), 0, 0, 0);
        const hole = cy(b, S(0x0d0a08), 1, 1, 0.02, 0, top - H * 0.12, (z0 + z1) / 2, 0, 0, 0, 14); hole.scale.set(rx * 0.93, 1, (z1 - z0) * 0.465);
      }
    },
    // rolled up, the buckle out in front
    belt: function (g, C, name) {
      const hide = C.sA, edge = C.sAS, big = /trophy|gold/i.test(name), gold = /gold/i.test(name), metal = S(gold ? 0xd9a93c : 0xc4cbd2), metalD = S(gold ? 0xa87c22 : 0x8d949c), inlay = S(gold ? 0xf4dd90 : 0xd9a93c);
      const P = []; for (let i = 0; i <= 44; i++) { const a = i * 0.5 - 22, r = 0.026 + i * 0.00092; P.push([Math.sin(a) * r, 0, Math.cos(a) * r]); }
      const coil = tb(g, hide, "beltCoil", P, 0.0028, 84); coil.scale.y = 6.2; coil.position.y = 0.0180;
      for (const y of [0.0320]) { const e = tb(g, edge, "beltCoil", P, 0.0028, 84); e.scale.set(1.004, 0.5, 1.004); e.position.y = y; }
      const last = P[P.length - 1], a = 0, b = new THREE.Group(); b.position.set(last[0], big ? 0.0335 : 0.0210, last[2]); b.rotation.y = a; g.add(b);
      const bk = cy(b, metal, big ? 0.0430 : 0.0240, big ? 0.0430 : 0.0240, 0.0045, 0, 0, 0.0055, LZ, 0, 0, 24); bk.scale.set(1, 1, big ? 0.76 : 0.86);
      const rim = to(b, metalD, big ? 0.0415 : 0.0225, 0.0018, 0, 0, 0.0080, 0, 0, 0); rim.scale.set(1, big ? 0.76 : 0.86, 1);
      if (big) { put(b, gFlat("beltStar", star(5, 0.0170, 0.0074), 0.0020), inlay, 0, 0, 0.0070, LZ, 0, 0); for (let i = 0; i < 12; i++) { const t = i * TAU / 12; shl(b, inlay, 0.0024, Math.cos(t) * 0.0340, Math.sin(t) * 0.0255, 0.0080, 1, 1, 0.6); } }
      else { bx(b, S(0x1a1712), 0.0260, 0.0220, 0.0010, 0, 0, 0.0080); bx(b, metalD, 0.0030, 0.0030, 0.0040, -0.0120, 0, 0.0090); bx(b, metal, 0.0240, 0.0034, 0.0030, 0, 0, 0.0092); }
      if (/tooled|trophy|gold/i.test(name)) for (let i = 0; i < 16; i++) { const t = i * TAU / 16; const d = shl(g, edge, 0.0052, Math.sin(t) * 0.0685, 0.0180, Math.cos(t) * 0.0685, 0.9, 1.1, 0.35); d.rotation.y = t; }
    },
    // doubled over their own belt: the two legs, the thongs, the fringe or the conchos
    chaps: function (g, C, name) {
      const hide = C.sA, dark = C.sAS, light = C.sAL, metal = S(0xc4cbd2), n = String(name || "");
      for (const s of [-1, 1]) {
        put(g, gFlat("chapLeg" + s, [[s * 0.012, -0.210], [s * 0.175, -0.226], [s * 0.198, -0.040], [s * 0.190, 0.215], [s * 0.030, 0.225], [s * 0.022, 0.020]], 0.020), dark, 0, 0, 0);
        put(g, gFlat("chapLeg" + s, [[s * 0.012, -0.210], [s * 0.175, -0.226], [s * 0.198, -0.040], [s * 0.190, 0.215], [s * 0.030, 0.225], [s * 0.022, 0.020]], 0.018), hide, 0, 0.020, 0);
        bx(g, light, 0.0030, 0.0010, 0.400, s * 0.178, 0.0386, 0.002, 0, s * -0.035, 0);
        if (/fring|chink/i.test(n)) for (let i = 0; i < 20; i++) bx(g, i % 2 ? hide : dark, 0.055, 0.0030, 0.0100, s * 0.218, 0.0300 - (i % 3) * 0.004, -0.185 + i * 0.0205, 0, s * 0.10 * ((i % 3) - 1), s * -0.28);
        else if (/concho/i.test(n)) for (let i = 0; i < 4; i++) { cy(g, metal, 0.0150, 0.0165, 0.0050, s * 0.150, 0.0400, -0.130 + i * 0.095, 0, 0, 0, 16); sh(g, metal, 0.0060, s * 0.150, 0.0430, -0.130 + i * 0.095, 1, 0.5, 1); for (const q of [-1, 1]) bx(g, dark, 0.0040, 0.0016, 0.036, s * 0.150 + q * 0.006, 0.0392, -0.106 + i * 0.095, 0, q * 0.2, 0); }
        else for (let i = 0; i < 5; i++) cy(g, metal, 0.0040, 0.0040, 0.0020, s * 0.184, 0.0392, -0.150 + i * 0.082, 0, 0, 0, 10);
      }
      bx(g, dark, 0.360, 0.0240, 0.0440, 0, 0.0320, -0.222); bx(g, metal, 0.0340, 0.0060, 0.0360, 0, 0.0450, -0.222); bx(g, dark, 0.0220, 0.0070, 0.0220, 0, 0.0460, -0.222);
      for (const s of [-1, 1]) for (const q of [0, 1]) bx(g, light, 0.0030, 0.0020, 0.060, s * (0.030 + q * 0.010), 0.0400, -0.176, 0, s * 0.25, 0);
    },
    // laid out on its back: the V, the buttons, the welts, the lining in the neck
    waistcoat: function (g, C) {
      const hide = C.sA, dark = C.sAS, light = C.sAL, lin = S(0x8a2f2a), horn = S(0x2a1f16);
      const half = (s) => [[0, 0.250], [s * 0.030, 0.262], [s * 0.170, 0.205], [s * 0.178, 0.040], [s * 0.150, -0.030], [s * 0.126, -0.120], [s * 0.140, -0.215], [s * 0.070, -0.232], [s * 0.004, -0.030]];
      put(g, gFlat("vestBack", [[-0.170, 0.205], [0.170, 0.205], [0.178, 0.040], [0.150, -0.030], [0.126, -0.120], [0.140, -0.215], [0.070, -0.236], [0, -0.215], [-0.070, -0.236], [-0.140, -0.215], [-0.126, -0.120], [-0.150, -0.030], [-0.178, 0.040]], 0.010), lin, 0, 0, 0);
      for (const s of [-1, 1]) {
        put(g, gFlat("vestHalf" + s, half(s), 0.0140), hide, 0, 0.0100, 0);
        bx(g, light, 0.0030, 0.0010, 0.205, s * 0.0390, 0.0246, -0.130, 0, s * -0.32, 0); bx(g, dark, 0.066, 0.0030, 0.0120, s * 0.094, 0.0246, 0.110, 0, s * 0.10, 0); bx(g, dark, 0.050, 0.0030, 0.0100, s * 0.090, 0.0246, -0.010, 0, s * 0.10, 0);
        bx(g, light, 0.0026, 0.0010, 0.150, s * 0.150, 0.0246, 0.110, 0, s * -0.04, 0);
      }
      bx(g, dark, 0.0030, 0.0020, 0.275, 0, 0.0242, 0.110); for (let i = 0; i < 5; i++) { cy(g, horn, 0.0070, 0.0070, 0.0030, 0.0140, 0.0254, 0.002 + i * 0.053, 0, 0, 0, 12); cy(g, light, 0.0026, 0.0026, 0.0034, 0.0140, 0.0256, 0.002 + i * 0.053, 0, 0, 0, 8); }
    },
    // folded to its point, the paisley and the border printed on
    bandana: function (g, C, name) {
      const cloth = C.sA, dark = C.sAS, white = S(0xf2ead8), silk = /silk/i.test(name);
      const tri = (k) => [[-0.150 * k, -0.075 * k], [0.150 * k, -0.075 * k], [0, 0.100 * k]];
      put(g, gFlat("ragA", tri(1), 0.0050), dark, 0, 0, 0); put(g, gFlat("ragB", tri(0.985), 0.0050), cloth, 0, 0.0050, 0.0006); cy(g, cloth, 0.0070, 0.0070, 0.292, 0, 0.0070, -0.0750, 0, 0, LZ, 10);
      const y = 0.0104;
      for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const t = (i + 0.7) / 10, x = s * (0.132 * (1 - t)), z = -0.064 + t * 0.150; bx(g, white, 0.0060, 0.0008, 0.0060, x, y, z, 0, TAU / 8, 0); }
      for (let i = 0; i < 13; i++) bx(g, white, 0.0060, 0.0008, 0.0060, -0.108 + i * 0.0180, y, -0.0590, 0, TAU / 8, 0);
      for (const [x, z, k, a] of [[0, 0.020, 1.2, 0], [-0.050, -0.030, 1, 0.8], [0.050, -0.030, 1, -0.8], [0, -0.034, 0.9, 3.1]]) { const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.y = a; p.scale.set(k, 1, k); g.add(p); cy(p, white, 0.0100, 0.0100, 0.0008, 0, 0, 0, 0, 0, 0, 14); put(p, gFlat("paisley", [[-0.0100, 0], [0.0100, 0], [0.0130, 0.0180], [0.0040, 0.0130]], 0.0004), white, 0, 0, 0); cy(p, silk ? dark : cloth, 0.0062, 0.0062, 0.0012, 0, 0.0002, 0, 0, 0, 0, 12); cy(p, white, 0.0026, 0.0026, 0.0016, 0, 0.0003, 0, 0, 0, 0, 8); }
    },
    // PEARL SNAPS, folded as the shop folds it: the pointed yoke, the piping, the plaid or the roses
    westshirt: function (g, C, name, row) {
      const W = CBZ.westernWear, p = W && row && W.BY[row.visualId], c = (p && p.western.shirt) || {};
      const cloth = S(c.torso != null ? c.torso : C.hex), yoke = S(c.yoke != null ? c.yoke : c.torso != null ? dk(c.torso, 0.86) : C.hex), pipe = S(c.pipe != null ? c.pipe : 0xe9dcc0), dark = S(c.torso != null ? dk(c.torso, 0.62) : C.hex), pearl = S(0xf6f2ea), rose = c.rose != null ? S(c.rose) : null, leaf = S(0x4f7a3a);
      const WD = 0.240, L = 0.280, H = 0.034, y = H + 0.0006;
      put(g, gRRect(WD, L, 0.014, H), cloth, 0, 0, 0); put(g, gRRect(WD - 0.004, L - 0.004, 0.014, 0.004), dark, 0, 0.012, 0);
      if (c.plaid) { const acc = S(c.accent), fine = S(lt(c.torso, 0.35)); for (let i = 0; i < 6; i++) bx(g, acc, 0.0130, 0.0008, L - 0.010, -0.100 + i * 0.040, y, 0); for (let i = 0; i < 7; i++) bx(g, acc, WD - 0.008, 0.0010, 0.0130, 0, y, -0.120 + i * 0.040); for (let i = 0; i < 6; i++) bx(g, fine, 0.0022, 0.0012, L - 0.012, -0.082 + i * 0.040, y, 0); for (let i = 0; i < 6; i++) bx(g, fine, WD - 0.010, 0.0012, 0.0022, 0, y, -0.100 + i * 0.040); }
      for (const s of [-1, 1]) {
        const y1 = [[0, -L / 2 + 0.012], [s * (WD / 2 - 0.003), -L / 2 + 0.006], [s * (WD / 2 - 0.003), -0.056], [s * 0.086, -0.070], [s * 0.058, -0.038], [s * 0.030, -0.070], [0, -0.064]];
        put(g, gFlat("yoke" + s, y1, 0.0020), yoke, 0, y, 0);
        for (const [a, b] of [[2, 3], [3, 4], [4, 5], [5, 6]]) { const A = y1[a], B = y1[b], dx = B[0] - A[0], dz = B[1] - A[1]; bx(g, pipe, Math.hypot(dx, dz) + 0.002, 0.0030, 0.0026, (A[0] + B[0]) / 2, y + 0.0012, (A[1] + B[1]) / 2, 0, -Math.atan2(dz, dx), 0); }
        put(g, gFlat("snapPocket" + s, [[s * 0.030, 0.000], [s * 0.088, 0.000], [s * 0.088, 0.014], [s * 0.059, 0.028], [s * 0.030, 0.014]], 0.0030), yoke, 0, y, 0.006); cy(g, pearl, 0.0048, 0.0048, 0.0020, s * 0.059, y + 0.0040, 0.024, 0, 0, 0, 12); bx(g, pipe, 0.058, 0.0010, 0.0020, s * 0.059, y + 0.0032, 0.0075);
        const col = put(g, gFlat("collarW" + s, [[0, 0], [s * 0.046, -0.014], [s * 0.074, 0.030], [s * 0.044, 0.050], [s * 0.006, 0.018]], 0.0070), cloth, 0, y + 0.0010, -L / 2 + 0.016); col.castShadow = true;
        if (rose) { for (const [x, z, k] of [[0.064, -0.098, 1], [0.090, -0.084, 0.72]]) { cy(g, rose, 0.0100 * k, 0.0100 * k, 0.0030, s * x, y + 0.0030, z, 0, 0, 0, 12); to(g, S(dk(c.rose, 0.6)), 0.0056 * k, 0.0012, s * x, y + 0.0046, z, LZ, 0, 0); const lf = sh(g, leaf, 0.0080 * k, s * (x - 0.016), y + 0.0026, z + 0.008, 1.3, 0.2, 0.6); lf.rotation.y = s * 0.5; } }
      }
      bx(g, dark, 0.0240, 0.0014, 0.190, 0, y + 0.0004, 0.040); bx(g, pipe, 0.0014, 0.0018, 0.190, 0.0125, y + 0.0006, 0.040);
      for (let i = 0; i < 5; i++) { cy(g, pearl, 0.0052, 0.0052, 0.0020, 0, y + 0.0022, -0.044 + i * 0.041, 0, 0, 0, 12); cy(g, S(0xc4cbd2), 0.0060, 0.0060, 0.0012, 0, y + 0.0014, -0.044 + i * 0.041, 0, 0, 0, 12); }
      cy(g, pearl, 0.0052, 0.0052, 0.0020, 0, y + 0.0085, -L / 2 + 0.040, 0, 0, 0, 12);
    },
    // 90 x 203 cm of steel, its lever, its deadbolt, the hinges down the other edge
    steeldoor: function (g) {
      const grey = S(0x7f8a94), greyD = S(0x5f6973), greyL = S(0x98a3ad), steel = S(0xc4cbd2), dark = S(0x22262b), W = 0.90, H = 2.03;
      bx(g, grey, W, H, 0.045, 0, H / 2, 0); for (const s of [-1, 1]) { bx(g, greyD, 0.018, H, 0.049, s * (W / 2 - 0.009), H / 2, 0); bx(g, greyD, W, 0.018, 0.049, 0, s > 0 ? H - 0.009 : 0.009, 0); }
      for (const [y, h] of [[1.46, 0.74], [0.60, 0.62]]) { bx(g, greyD, 0.640, h, 0.050, 0, y, 0); bx(g, greyL, 0.612, h - 0.028, 0.0515, 0, y, 0); }
      bx(g, steel, 0.80, 0.190, 0.052, 0, 0.130, 0);
      for (const s of [-1, 1]) { bx(g, steel, 0.056, 0.220, 0.006, 0.372, 1.000, s * 0.0255); cy(g, steel, 0.011, 0.011, 0.050, 0.372, 1.030, s * 0.048, LZ, 0, 0, 12); bx(g, steel, 0.125, 0.020, 0.014, 0.318, 1.030, s * 0.072); cy(g, steel, 0.031, 0.034, 0.016, 0.372, 1.190, s * 0.030, LZ, 0, 0, 20); bx(g, dark, 0.004, 0.018, 0.018, 0.372, 1.190, s * 0.0305); }
      cy(g, steel, 0.0170, 0.0170, 0.056, 0, 1.560, 0, LZ, 0, 0, 14); cy(g, dark, 0.0100, 0.0100, 0.058, 0, 1.560, 0, LZ, 0, 0, 12);
      for (const y of [0.24, 1.02, 1.80]) { cy(g, steel, 0.0100, 0.0100, 0.110, -W / 2 - 0.006, y, 0.018, 0, 0, 0, 12); bx(g, steel, 0.004, 0.100, 0.040, -W / 2 - 0.001, y, 0); }
    },
    // teeth: a bar of eight, front to the camera, stones in them when it is that kind
    grill: function (g, C, name) {
      const ice = /diamond/i.test(name), m = S(ice ? 0xdfe6ee : 0xdcae3a), mD = S(ice ? 0xa9b4c0 : 0xa87c22), st = S(0xffffff), n = /six/i.test(name) ? 6 : 8;
      for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * 0.24, big = Math.abs(i - (n - 1) / 2) < 1.2 ? 1.12 : 1; const t = new THREE.Group(); t.position.set(Math.sin(a) * 0.0300, 0.0095, Math.cos(a) * 0.0300 - 0.024); t.rotation.y = a; g.add(t);
        const w = 0.0068 * big, h = 0.0092 * big; put(t, gRRect(w, h, 0.0020, 0.0034), m, 0, 0, 0, LZ, 0, 0); bx(t, mD, w * 0.8, 0.0014, 0.0050, 0, h * 0.48, 0); cn(t, m, 0.0030, 0.0040, 0, -h * 0.52, 0.0016, Math.PI, 0, 0).scale.set(1.05 * big, 1, 0.55);
        if (ice) for (let q = 0; q < 6; q++) oc(t, st, 0.0013, (q % 2 - 0.5) * w * 0.48, ((q >> 1) - 1) * h * 0.30, 0.0036); else bx(t, S(0xf6dd8c), w * 0.22, h * 0.6, 0.0004, -w * 0.22, 0, 0.0036); }
      const B = []; for (let i = 0; i <= 8; i++) { const a = (i / 8 - 0.5) * (n - 1) * 0.24; B.push([Math.sin(a) * 0.0280, 0.0150, Math.cos(a) * 0.0280 - 0.024]); } tb(g, mD, "grillBar" + n, B, 0.0012, 20);
    },

    // black tea in a glass on its saucer, two lumps beside it
    tea: function (g) {
      const china = S(0xf4f1e8), blue = S(0x2f5f8a), glass = S(0xe8dcc6), tea = S(0x9a4a1c), teaT = S(0xb8622a), steel = S(0xc4c8cc), sugar = S(0xfbfaf4);
      la(g, china, "teaSaucer", [[0.0001, 0.003], [0.030, 0.0], [0.034, 0.002], [0.066, 0.013], [0.066, 0.0150], [0.034, 0.0050], [0.0001, 0.0050]], 0, 0, 0, 24); to(g, blue, 0.0635, 0.0011, 0, 0.0142, 0, LZ, 0, 0);
      la(g, tea, "teaGlass", [[0.0001, 0.0], [0.024, 0.001], [0.0275, 0.010], [0.0235, 0.034], [0.0255, 0.056], [0.0300, 0.074]], 0, 0.0050, 0, 22); la(g, glass, "teaRim", [[0.0300, 0.0], [0.0325, 0.012], [0.0312, 0.012], [0.0288, 0.0]], 0, 0.0790, 0, 22);
      cy(g, teaT, 0.0290, 0.0290, 0.0016, 0, 0.0792, 0, 0, 0, 0, 20);
      bx(g, sugar, 0.012, 0.010, 0.012, 0.044, 0.0150, 0.016, 0.1, 0.4, 0.2); bx(g, sugar, 0.012, 0.010, 0.012, 0.037, 0.0145, 0.031, 0, -0.3, 0.2);
      cy(g, steel, 0.0016, 0.0016, 0.075, -0.045, 0.0180, 0.006, LZ, 0.25, 0, 8); sh(g, steel, 0.0085, -0.0545, 0.0180, -0.034, 0.75, 0.3, 1.2);
    },
    // a hall rug, 90 cm wide, rolled and tied: its pattern shows on the last turn
    carpet: function (g) {
      const red = S(0x8a2a24), dark = S(0x2a2438), cream = S(0xe8d4a4), gold = S(0xc48a34), back = S(0xb49a72), cord = S(0xd8c49a), L = 0.90, R = 0.078, y = R + 0.004;
      cy(g, red, R, R, L, 0, y, 0, 0, 0, LZ, 26);
      for (const s of [-1, 1]) { cy(g, dark, R + 0.0010, R + 0.0010, 0.050, s * (L / 2 - 0.045), y, 0, 0, 0, LZ, 26); cy(g, cream, R + 0.0016, R + 0.0016, 0.010, s * (L / 2 - 0.080), y, 0, 0, 0, LZ, 26); cy(g, cream, R + 0.0016, R + 0.0016, 0.010, s * (L / 2 - 0.014), y, 0, 0, 0, LZ, 26);
        for (let k = 0; k < 4; k++) { const r = R - 0.006 - k * 0.018; if (r > 0.012) { to(g, k % 2 ? red : back, r, 0.0042, s * (L / 2 + 0.0005), y, 0, 0, LZ, 0); } } cy(g, dark, 0.014, 0.014, 0.004, s * (L / 2), y, 0, 0, 0, LZ, 12);
        for (let i = 0; i < 26; i++) { const a = i * TAU / 26; bx(g, cream, 0.020, 0.0030, 0.0040, s * (L / 2 + 0.009), y + Math.cos(a) * (R - 0.003), Math.sin(a) * (R - 0.003), a, 0, 0); } }
      for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) { const x = (i - 2) * 0.128, a = j * TAU / 7 + (i % 2) * TAU / 14; const m = bx(g, (i + j) % 2 ? cream : gold, 0.040, 0.0022, 0.040, x, y + Math.cos(a) * (R + 0.0004), Math.sin(a) * (R + 0.0004)); m.rotation.set(a, 0, 0); m.rotateY(Math.PI / 4); const n = bx(g, dark, 0.018, 0.0030, 0.018, x, y + Math.cos(a) * (R + 0.0006), Math.sin(a) * (R + 0.0006)); n.rotation.set(a, 0, 0); n.rotateY(Math.PI / 4); }
      const lap = bx(g, red, L, 0.0060, 0.040, 0, y + 0.0045, R + 0.0010, 1.32, 0, 0); lap.position.y = y + 0.028;
      for (const x of [-0.20, 0.20]) { to(g, cord, R + 0.0030, 0.0030, x, y, 0, 0, LZ, 0); sh(g, cord, 0.0080, x, y + R + 0.006, 0); for (const s of [-1, 1]) cy(g, cord, 0.0022, 0.0022, 0.045, x + s * 0.016, y + R + 0.003, 0.010, 0, s * 0.5, LZ, 8); }
    },
    // folded in eight: a heavy grey blanket with two woven stripes and a whipped edge
    blanket: function (g) {
      const W = 0.420, D = 0.330, wool = S(0x8a8478), stripe = S(0x9a2f2a), cream = S(0xe6dcc4), edge = S(0x3a3a40);
      for (let k = 0; k < 4; k++) { const y = 0.0140 + k * 0.0265, w = W - k * 0.004, d = D - (k % 2) * 0.006;
        bx(g, wool, w, 0.0250, d, 0, y, 0); cy(g, wool, 0.0125, 0.0125, w, 0, y, d / 2, 0, 0, LZ, 12);
        for (const [x, c, ww] of [[-0.130, stripe, 0.030], [-0.095, cream, 0.012], [0.095, cream, 0.012], [0.130, stripe, 0.030]]) { cy(g, c, 0.0131, 0.0131, ww, x, y, d / 2, 0, 0, LZ, 12); if (k === 3) bx(g, c, ww, 0.0012, d, x, y + 0.0128, 0); } }
      for (let i = 0; i < 30; i++) for (const s of [-1, 1]) bx(g, edge, 0.0040, 0.0040, 0.0050, s * (W / 2 - 0.008), 0.1070, -D / 2 + 0.008 + i * 0.0110, 0, s * 0.5, 0);
    },
    // three metres of printed cotton, folded: a broad border and a field of spots
    printcloth: function (g) {
      const W = 0.300, D = 0.220, A = S(0xd2502a), B = S(0xf2c23a), C = S(0x1f3f6a), white = S(0xf6f0e0);
      for (let k = 0; k < 6; k++) { const y = 0.0050 + k * 0.0090, c = k % 2 ? B : A, w = W - (k % 3) * 0.003; bx(g, c, w, 0.0082, D, 0, y, 0); cy(g, c, 0.0041, 0.0041, w, 0, y, D / 2, 0, 0, LZ, 8); }
      const y = 0.0545; bx(g, A, W, 0.0040, D, 0, y, 0); for (const s of [-1, 1]) { bx(g, C, W, 0.0014, 0.026, 0, y + 0.0022, s * (D / 2 - 0.018)); for (let i = 0; i < 11; i++) cy(g, B, 0.0075, 0.0075, 0.0012, -W / 2 + 0.018 + i * 0.0264, y + 0.0032, s * (D / 2 - 0.018), 0, 0, 0, 10); }
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) { const x = -0.123 + i * 0.041, z = -0.058 + j * 0.0387; cy(g, white, 0.0115, 0.0115, 0.0010, x, y + 0.0022, z, 0, 0, 0, 12); cy(g, C, 0.0065, 0.0065, 0.0012, x, y + 0.0028, z, 0, 0, 0, 10); }
      bx(g, white, 0.050, 0.0006, 0.032, 0.112, y + 0.0040, 0.080, 0, 0.2, 0); bx(g, C, 0.030, 0.0008, 0.0040, 0.112, y + 0.0044, 0.080, 0, 0.2, 0);
    },
  };

  // ============================================================
  //  4. PUBLIC FACE
  // ============================================================
  function rowOf(name, row) {
    if (row) return row;
    if (CBZ.itemRow) { try { return CBZ.itemRow(name, null); } catch (e) {} }
    const IT = (CBZ.cityEcon && CBZ.cityEcon.ITEMS) || (CBZ.econ && CBZ.econ.ITEMS) || null;
    return (IT && IT[name]) || null;
  }
  function kindOf(name, row, opts) {
    if (opts && opts.kind) return opts.kind;
    if (CBZ.itemKind) { try { return CBZ.itemKind(name, row); } catch (e) {} }
    return "parcel";
  }

  // THE one call. Returns a fresh Group over SHARED geometry/materials — cheap
  // to make, cheap to throw away, and never disposed out from under a sibling.
  CBZ.itemAsset = function (name, row, opts) {
    row = rowOf(name, row);
    const kind = kindOf(name, row, opts);
    const b = BUILD[kind] || BUILD.parcel;
    const g = new THREE.Group();
    const piece = row?.tag === "jewelry" && row.luxe && !opts?.kind && CBZ.cityJewelryLoose?.(row.visualId);
    if (piece) g.add(piece);
    else try { b(g, kitFor(name, row), name, row, opts || null); } catch (e) { /* a half-built asset still draws */ }
    if (!g.children.length) return null;
    g.userData.itemAsset = kind;
    g.userData.itemName = name || null;
    return g;
  };
  CBZ.itemAssetKind = function (name, row, opts) { return kindOf(name, rowOf(name, row), opts); };

  // ============================================================
  //  4b. THE BAKE — one Mesh per object instead of 10-40.
  //  An authored asset is a Group of small primitives, which is the right way
  //  to WRITE it and the wrong way to DRAW forty of them on the city's roofs.
  //  `bakeGroup` flattens every visible mesh under a group into ONE
  //  non-indexed BufferGeometry in the group's own frame, carrying each
  //  part's material colour as a vertex colour, drawn with ONE shared
  //  vertex-coloured Lambert. Same look (every material here is a flat pooled
  //  Lambert colour), one draw call. Geometry is cached per variant key and
  //  flagged `_shared`, so the repo's dispose paths never free it out from
  //  under a sibling.
  // ============================================================
  let VC_MAT = null;
  function vcMat() {
    if (!VC_MAT) { VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true }); VC_MAT._shared = true; }
    return VC_MAT;
  }
  const _bm = new THREE.Matrix4(), _bi = new THREE.Matrix4(), _bn = new THREE.Matrix3(),
        _bv = new THREE.Vector3(), _bw = new THREE.Vector3();
  function bakeGroup(root, flat) {
    /* AN ASSET THAT IS ONE FINE MESH ALREADY (userData.own: a scanned shoe, a pair of glasses, a watch) is not made over in
       flat colours: its own geometry stands, and geo.userData.paper() is what it is made of, one material or a list. */
    if (root.userData.own && !flat) {
      const o = root.children[0], geo = o.geometry; o.updateMatrix();
      if (!geo.boundingBox) geo.computeBoundingBox();
      if (!geo.userData.paper) { const mat = o.material; geo.userData.paper = function () { return mat; }; }
      geo._shared = true; return geo;
    }
    root.updateMatrixWorld(true);
    _bi.copy(root.matrixWorld).invert();
    const pos = [], nrm = [], col = [], uvs = [];
    // a group with something printed in it (money, a label, a lit phone) bakes
    // that sheet's uv too: every other part samples the white of the sheet, so
    // its vertex colour is its colour (texture.userData.sheet { u, v, material })
    let map = null;
    root.traverse(function (o) { if (!map && o.isMesh && o.material && o.material.map && o.material.map.userData && o.material.map.userData.sheet) map = o.material.map; });
    const paper = map ? map.userData.sheet : null;
    root.traverse(function (o) {
      if (!o.isMesh || o.userData.live || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return;
      const src = o.geometry, geo = src.index ? src.toNonIndexed() : src;
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const P = geo.attributes.position, N = geo.attributes.normal, VC = geo.attributes.color;
      const UVA = paper && o.material && o.material.map === map ? geo.attributes.uv : null;
      _bm.multiplyMatrices(_bi, o.matrixWorld);
      _bn.getNormalMatrix(_bm);
      const mirrored = _bm.determinant() < 0;
      const mats = Array.isArray(o.material) ? o.material : null;
      const n = P.count;
      let c = !mats && o.material?.color, group = 0, until = 0, skip = false;
      for (let t = 0; t < n; t += 3) {
        // Grouped watch meshes carry a different finish on each face set.
        // Omit the transparent watch glass in a solid vertex-colour bake.
        if (mats && t >= until) {
          const range = src.groups[group++], mat = mats[range?.materialIndex || 0];
          c = mat?.color;
          until = range ? range.start + range.count : n;
          skip = mat?.transparent && mat.opacity < .25;
        }
        if (skip) continue;
        if (!c) c = {r:1, g:1, b:1};
        else if (t === 0 && !mats && o.material.map && o.material.map._mean) { const k = o.material.map._mean; c = {r:c.r * k, g:c.g * k, b:c.b * k}; }
        // a mirrored transform flips winding; swap two corners to keep faces out
        const order = mirrored ? [t, t + 2, t + 1] : [t, t + 1, t + 2];
        for (let k = 0; k < 3; k++) {
          const i = order[k];
          _bv.fromBufferAttribute(P, i).applyMatrix4(_bm);
          pos.push(_bv.x, _bv.y, _bv.z);
          _bw.fromBufferAttribute(N, i).applyMatrix3(_bn).normalize();
          nrm.push(_bw.x, _bw.y, _bw.z);
          if (VC) col.push(Math.min(1, c.r * VC.getX(i)), Math.min(1, c.g * VC.getY(i)), Math.min(1, c.b * VC.getZ(i)));
          else col.push(c.r, c.g, c.b);
          if (paper) { if (UVA) uvs.push(UVA.getX(i), UVA.getY(i)); else uvs.push(paper.u, paper.v); }
        }
      }
      if (geo !== src) geo.dispose();
    });
    if (!pos.length) return null;
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    if (paper) { out.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); out.userData.paper = paper.material; }
    out.computeBoundingBox(); out.computeBoundingSphere();
    out._shared = true;
    return out;
  }
  // the live parts of a group, seated in its own frame: what every copy of its bake carries
  function livesOf(root) {
    let out = null;
    root.updateMatrixWorld(true); _bi.copy(root.matrixWorld).invert();
    root.traverse(function (o) { if (o.isMesh && o.userData.live) { const m = new THREE.Mesh(o.geometry, o.material); m.userData.live = true; m.applyMatrix4(_bm.multiplyMatrices(_bi, o.matrixWorld)); (out = out || []).push(m); } });
    return out;
  }
  const BAKED = new Map();
  /* ONE OF EACH. Many articles are one shape in one colour under different names, two bags differ in their canvas alone,
     and a shop's copy of a model is that model moved: normals and colours to the bit. A kept bake is only read, so equal
     attributes are worn as one (known by two sums over the words, not by reading the other one: it may lie packed).
     For shapes that are kept for good, and after the last time they are moved or turned. */
  const SAME = new Map();
  CBZ.itemAssetShare = function (geo) {
    for (const name in geo.attributes) {
      const a = geo.attributes[name];
      if (a.isInterleavedBufferAttribute || a.usage !== 35044) continue;
      const v = a.array; if (!v) continue;
      const w = v.byteOffset % 4 || v.byteLength % 4 ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : new Uint32Array(v.buffer, v.byteOffset, v.byteLength >>> 2);
      let h = 0x811c9dc5, k = 0x9e3779b9;
      for (let i = 0; i < w.length; i++) { h = Math.imul(h ^ w[i], 0x01000193); k = Math.imul(k + w[i], 0x85ebca6b); k = k << 13 | k >>> 19; }
      const key = name + "|" + v.constructor.name + "|" + a.itemSize + "|" + (a.normalized ? 1 : 0) + "|" + v.length + "|" + (h >>> 0) + "|" + (k >>> 0);
      const same = SAME.get(key);
      if (!same) SAME.set(key, a); else if (same !== a) geo.setAttribute(name, same);
    }
    if (CBZ.putAway) CBZ.putAway(geo);
    return geo;
  };
  // how a body holds it (city/carryitems.js): what its builder said, else what its kind is known for, else its size
  function holdOf(grp, geo) { const h = grp.userData.hold; return h || (CBZ.itemHold ? CBZ.itemHold(grp.userData.itemAsset, geo.boundingBox) : null); }
  function bakeKey(name, opts) {
    let k = String(name == null ? "" : name) + "|";
    if (opts) { try { k += JSON.stringify(opts); } catch (e) { k += "?"; } }
    return k;
  }
  // CBZ.itemAssetBaked(key|null, name, row, opts) -> a fresh Mesh over a cached
  // baked geometry (key defaults to name+opts). Same frame and origin as
  // CBZ.itemAsset's Group, so it is a drop-in replacement wherever a static
  // object is placed.
  // (the same made ahead, its model and its baking each in a piece of its own: city/storegoods.js)
  CBZ.itemAssetBakeSteps = function* (name, opts) {
    const k = bakeKey(name, opts); if (BAKED.has(k)) return;
    const lod = opts && opts.lod ? Math.max(0.2, Math.min(1, +opts.lod || 1)) : LOD;
    const at = function (f) { const lod0 = LOD; LOD = lod; try { return f(); } finally { LOD = lod0; } };
    const grp = at(function () { return CBZ.itemAsset(name, null, opts); }); if (!grp) return; yield;
    const geo = BAKED.has(k) ? null : at(function () { return bakeGroup(grp); });
    if (geo && !grp.userData.soon && !grp.userData.own) CBZ.itemAssetShare(geo);
    if (geo && !grp.userData.soon) BAKED.set(k, { geo: geo, live: livesOf(grp), kind: grp.userData.itemAsset, name: grp.userData.itemName, hold: holdOf(grp, geo) });
  };
  CBZ.itemAssetBaked = function (key, name, row, opts) {
    const k = key || bakeKey(name, opts);
    let e = BAKED.get(k);
    if (!e) {
      const lod0 = LOD;
      if (opts && opts.lod) LOD = Math.max(0.2, Math.min(1, +opts.lod || 1));
      let grp = null, geo = null;
      try { grp = CBZ.itemAsset(name, row, opts); geo = grp ? bakeGroup(grp) : null; } finally { LOD = lod0; }
      if (!grp) return null;
      if (!geo) return null;
      e = { geo: geo, live: livesOf(grp), kind: grp.userData.itemAsset, name: grp.userData.itemName, hold: holdOf(grp, geo) };
      if (!grp.userData.soon) { if (!grp.userData.own) CBZ.itemAssetShare(geo); BAKED.set(k, e); }
    }
    const m = new THREE.Mesh(e.geo, e.geo.userData.paper ? e.geo.userData.paper() : vcMat());
    m.castShadow = true; m.receiveShadow = true;
    m.userData.itemAsset = e.kind;
    m.userData.itemName = e.name;
    if (e.live) for (const q of e.live) m.add(q.clone());
    m.userData.hold = e.hold;
    return m;
  };
  // for callers that author their own group (systems/resources.js's scrap pile)
  CBZ.itemAssetBakeGroup = function (root) { return bakeGroup(root, true); };
  CBZ.itemAssetVCMat = vcMat;

  // A DROPPED ITEM IS ITS REAL SIZE (2026-09-27 de-slop). This used to be a
  // findability RAMP, `k = (0.34/m)^0.62`, that lifted every small thing
  // toward 34 cm: a 15.6 cm stack of notes became a 25 cm green brick, a
  // wallet became a 21 cm clutch bag, a key ring a doorstop. It was the one
  // place the file lied about size, and it is what made pickups read as
  // arcade tokens instead of objects somebody dropped. What makes a thing
  // findable is that it reads as itself — pale paper, a white card on a
  // coloured lanyard, brass on asphalt — so the ramp is gone.
  //
  // Two honest limits remain. Anything under 6 cm (a ring, a loose gem) is
  // lifted to 6 cm at most 1.6x, because below that it is a single pixel at
  // third-person distance. Anything over 1.05 m is brought down to 1.05 m,
  // except the NO_SCALE world furniture (a gun is the model every armed NPC
  // carries; a chest/case/duffel/safe is the same object on a shelf).
  const PICK_MIN = 0.06, PICK_MIN_K = 1.6, PICK_MAX = 1.05;
  const NO_SCALE = { gun: 1, chest: 1, briefcase: 1, backpack: 1, moneybag: 1, banksack: 1, safe: 1, stashcase: 1, duffel: 1, fishrod: 1 };
  CBZ.itemAssetPickup = function (name, row, opts) {
    // everything but a gun is BAKED: one draw call, one shared geometry per
    // variant, however many of them are lying around. (A gun stays a live
    // weapon model: the physics body and the NPC-drop replacement inspect it.)
    let o = null;
    const kind = kindOf(name, rowOf(name, row), opts);
    if (kind !== "gun" && CBZ.itemAssetBaked) o = CBZ.itemAssetBaked(null, name, row, opts);
    if (!o) o = CBZ.itemAsset(name, row, opts);
    if (!o) return null;
    o.updateMatrixWorld(true);
    let b = new THREE.Box3().setFromObject(o);
    if (isFinite(b.min.x) && isFinite(b.max.x)) {
      const m = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
      let k = 1;
      if (m > 1e-4 && !NO_SCALE[o.userData.itemAsset]) {
        if (m < PICK_MIN) k = Math.min(PICK_MIN_K, PICK_MIN / m);
        else if (m > PICK_MAX) k = PICK_MAX / m;
      }
      if (k !== 1) { o.scale.multiplyScalar(k); o.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(o); }
      if (isFinite(b.min.y)) o.position.y -= b.min.y;
    }
    const w = new THREE.Group();
    w.add(o);
    w.userData.itemAsset = o.userData.itemAsset;
    w.userData.itemName = o.userData.itemName;
    w.userData.hold = o.userData.hold;
    return w;
  };

  // the workshop, for the files that build more kinds with it (city/carryitems.js)
  CBZ.itemAssetKit = {
    G: G, S: S, M: M, sg: sg, dk: dk, lt: lt, put: put, bx: bx, cy: cy, wg: wg, bd: bd, sh: sh, shl: shl, cn: cn, to: to, oc: oc, tb: tb, la: la, pw: pw,
    gCyl: gCyl, gRRect: gRRect, gFlat: gFlat, gTorArc: gTorArc, live: live,
    build: function (kind, make) { BUILD[kind] = make; },
  };

  // ============================================================
  //  5. RATCHET — `assetless` is the count of catalog rows the registry cannot
  //  draw. It is STRUCTURALLY 0: the roster covers every kind the classifier
  //  can return and an unrecognised one falls to `parcel`, which is a real
  //  object and not an apology. `kinds`/`builders` print beside it so a "fix"
  //  that classifies everything as parcel cannot pass.
  // ============================================================
  CBZ.itemAssetAudit = function () {
    const IT = (CBZ.cityEcon && CBZ.cityEcon.ITEMS) || (CBZ.econ && CBZ.econ.ITEMS) || {};
    let items = 0, assetless = 0, parcelled = 0;
    const kinds = {}, assetlessNames = [], parcelNames = [];
    for (const n in IT) {
      items++;
      const k = kindOf(n, IT[n], null);
      kinds[k] = (kinds[k] | 0) + 1;
      if (!BUILD[k]) { assetless++; if (assetlessNames.length < 20) assetlessNames.push(n); }
      if (k === "parcel") { parcelled++; if (parcelNames.length < 20) parcelNames.push(n); }
    }
    return {
      items: items, assetless: assetless, assetlessNames: assetlessNames,
      parcelled: parcelled, parcelNames: parcelNames,
      kinds: kinds, builders: Object.keys(BUILD).length,
      reused: 1,                                  // guns, via CBZ.buildActorWeapon
      geometry: GEO.size,
    };
  };
})();
