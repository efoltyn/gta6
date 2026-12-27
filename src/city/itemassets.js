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
  (CBZ.heldShelves = CBZ.heldShelves || []).push(GEO);        // (core/heldpack.js: what waits here unread is packed)
  // SHELF LOD. A hero model is 200-800 triangles, which is right in the hand
  // and in the bag icon and wrong two thousand times over on a shop's
  // shelves. While LOD < 1 every round primitive below is built with that
  // share of its segments (never under a floor that still reads as round),
  // and its cache key carries the count, so the hero geometry is untouched.
  // CBZ.itemAssetBaked(..., { lod: 0.5 }) is the one way in.
  let LOD = 1;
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
  function gTube(key, pts, r, seg) {
    seg = sg(seg || 32, 8); const rs = sg(6, 4);
    return G("u" + key + "," + r + "," + seg + "," + rs, function () {
      const v = pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); });
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), seg, r, rs, false);
    });
  }
  function tb(g, mat, key, pts, r, seg) { return put(g, gTube(key, pts, r, seg), mat, 0, 0, 0); }
  // WEBBING: a flat band w wide and t thick along the same kind of path. `across`
  // is the direction its width runs in, or `out` the way its flat side faces.
  function wb(g, mat, key, pts, w, t, across, out, seg) {
    seg = sg(seg || 18, 8);
    return put(g, G("w" + key + "," + w + "," + seg, function () {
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
    return G("f" + key + "," + h, function () {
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
    return G("l" + key + "," + (seg || 14), function () {
      return new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(Math.max(0.0001, p[0]), p[1]); }), seg || 14);
    });
  }
  function la(g, mat, key, pts, x, y, z, seg) { return put(g, gLathe(key, pts, seg), mat, x, y, z); }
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
  let ATLAS = null, ATLAS_VC = null;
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
  CBZ.moneyBagShape = function (fill, open) {
    const f = Math.max(0, Math.min(1, fill || 0));
    const H = open ? 0.185 + 0.140 * Math.pow(f, 0.8) : 0.125 + 0.205 * Math.pow(f, 0.62);
    return { fill: f, open: !!open, H: H, W: 0.198 - 0.022 * f, L: 0.365,
      mouthY: H * 0.93, mouthX: 0.118, mouthZ: BAG_MOUTH * 0.365, top: bagTop(f, 1e9) };
  };
  // how high the money stands in it
  function bagTop(f, n) { return 0.022 + Math.max(0.0135 * Math.min(3, Math.ceil(n / 9)), (0.185 + 0.140 * Math.pow(f, 0.8) - 0.075) * f); }
  /* Bundle `i` of `n` in an open bag at `fill`, as a matrix in the bag's own
     frame: nine to a layer, thrown in, not laid. Only the last 27 show. */
  const _sq = new THREE.Quaternion(), _se = new THREE.Euler(), _sp = new THREE.Vector3(), _s1 = new THREE.Vector3(1, 1, 1), _sm = new THREE.Matrix4();
  CBZ.moneyBagSlot = function (fill, i, n, out) {
    const c = i % 9, l = Math.floor(i / 9), nl = Math.ceil(n / 9);
    const h = function (k) { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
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
  function bagHull(S0, key, dyed) {
    return G("duffel_" + key + "_" + sg(24, 12), function () {
      const NZ = sg(28, 14), NT = sg(30, 14), pos = [], col = [], idx = [];
      const at = function (s, th, lip) {
        const p = bagPoint(S0, s, th);
        let k = 0.95 + Math.max(-0.16, Math.min(0.10, p.fold * 12)) + p.cinch * 11;
        if (p.y < 0.055) k *= 0.66 + 0.34 * (p.y / 0.055);
        if (p.as > 0.89) k *= 0.86;
        if (lip) { p.y += 0.004; k *= 1.10; }
        k = Math.max(0.3, k);
        const st = dyed ? Math.max(0, Math.min(1, (p.y - 0.06) / 0.18 * (1 - p.as * 0.4))) : 0;
        pos.push(p.x, p.y, p.z); col.push(k * (1 + st * 0.45), k * (1 - st * 0.52), k * (1 - st * 0.55));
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

  const BUILD = {

    // ---- the hunt pays ---------------------------------------------------
    // A bone-in cut. The KNUCKLE is what says meat and not "a red blob" — it
    // is the one feature a 30 px silhouette can still resolve.
    meat: function (g, C) {
      const mb = M(BONE);
      cy(g, mb, 0.016, 0.016, 0.25, 0, 0.062, 0, LZ);
      sh(g, mb, 0.030, 0, 0.062, 0.118, 1, 0.85, 0.85);
      sh(g, mb, 0.028, 0, 0.062, -0.118, 1, 0.85, 0.85);
      sh(g, C.mA, 0.075, 0, 0.062, 0.005, 1.0, 0.82, 1.42);
      sh(g, C.mS, 0.052, 0.012, 0.048, -0.055, 1.0, 0.72, 1.10);
      bx(g, C.mDL, 0.086, 0.006, 0.030, 0, 0.106, 0.02, 0, 0.28, 0.06);  // fat cap
    },
    // A boneless slab. The CUT STRIATIONS are the whole idea — colour alone
    // would just be "a pink box".
    fillet: function (g, C) {
      bx(g, C.mA, 0.130, 0.030, 0.200, 0, 0.016, 0, 0.05, 0, 0);
      bx(g, C.mS, 0.120, 0.010, 0.185, 0, 0.003, 0, 0.05, 0, 0);
      for (let i = -1; i <= 1; i++) bx(g, C.mDL, 0.112, 0.004, 0.012, 0, 0.033, i * 0.052, 0.05, 0, 0);
      bx(g, C.mDL, 0.020, 0.007, 0.190, 0.055, 0.032, 0, 0.05, 0, 0);        // fat edge
    },
    // Nose at +Z, forked tail at -Z, one dark eye. A fish is read by its tail —
    // and a tail is VERTICAL, which is a statement about which local axis gets
    // squashed: after LZ the cone's local X is world X, so `scale.x` is the one
    // that flattens it into a fin instead of a fluke.
    fish: function (g, C) {
      sh(g, C.mA, 0.075, 0, 0.072, 0.010, 0.72, 1.0, 2.15);
      sh(g, C.mL, 0.055, 0, 0.052, 0.030, 0.62, 0.72, 1.75);                 // pale belly
      cn(g, C.mA, 0.052, 0.090, 0, 0.078, 0.180, LZ, 0, 0);                  // snout, apex +Z
      cn(g, C.mF, 0.062, 0.085, 0, 0.078, -0.185, LZ, 0, 0).scale.set(0.20, 1, 1);
      cn(g, C.mF, 0.045, 0.055, 0, 0.128, -0.030, 0, 0, 0).scale.set(0.20, 1, 1.35); // dorsal
      cn(g, C.mF, 0.030, 0.040, 0.038, 0.048, 0.030, 0, 0, -0.6).scale.set(0.22, 1, 1);
      sh(g, M(DARK), 0.012, 0.040, 0.098, 0.150);
      sh(g, M(DARK), 0.012, -0.040, 0.098, 0.150);
    },
    // A hide is not a flat cutout — a skinned hide gets ROLLED and tied, which
    // is also the only shape that survives being 30 px wide.
    pelt: function (g, C) {
      cy(g, C.mA, 0.085, 0.085, 0.50, 0, 0.085, 0, LZ);
      cy(g, C.mL, 0.083, 0.083, 0.012, 0, 0.085, 0.252, LZ);                 // pale inner face
      cy(g, C.mL, 0.083, 0.083, 0.012, 0, 0.085, -0.252, LZ);
      to(g, M(LEATH), 0.089, 0.010, 0, 0.085, 0.135);                        // the ties
      to(g, M(LEATH), 0.089, 0.010, 0, 0.085, -0.135);
      bx(g, C.mS, 0.030, 0.020, 0.44, 0.070, 0.140, 0, 0, 0, 0.35);          // rolled seam
    },
    // A quill and two vanes. Every cone points its apex at +Z so the vanes are
    // widest at the QUILL and taper to the tip, which is the way round a real
    // feather goes; after LZ the cone's local Z is world Y, so `scale.z` is what
    // flattens it into a vane.
    feather: function (g, C) {
      cy(g, C.mF, 0.0022, 0.0055, 0.220, 0, 0.008, 0.010, LZ);
      cn(g, C.mA, 0.048, 0.170, -0.020, 0.010, -0.010, LZ, 0, 0.10).scale.set(1, 1, 0.14);
      cn(g, C.mL, 0.044, 0.160, 0.020, 0.010, -0.005, LZ, 0, -0.10).scale.set(1, 1, 0.14);
      cn(g, C.mF, 0.010, 0.030, 0, 0.008, 0.118, LZ, 0, 0);   // tip, apex +Z
    },
    // A dorsal fin: chord fore-aft along Z, thin ACROSS the body in X, swept back.
    fin: function (g, C) {
      cn(g, C.mA, 0.095, 0.190, 0, 0.098, -0.012, -0.36, 0, 0).scale.set(0.22, 1, 1.15);
      cn(g, C.mL, 0.070, 0.140, 0, 0.078, -0.004, -0.36, 0, 0).scale.set(0.14, 1, 1.10);
      bx(g, C.mF, 0.028, 0.020, 0.090, 0, 0.010, 0.010);
    },
    tooth: function (g, C) {
      cn(g, C.mL, 0.023, 0.105, 0, 0.078, 0.012, 0.22, 0, 0);
      cy(g, C.mA, 0.021, 0.025, 0.048, 0, 0.024, 0, 0.22, 0, 0);
      bx(g, C.mF, 0.006, 0.004, 0.030, 0.010, 0.070, 0.020, 0.22, 0, 0);     // enamel crack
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
    // A SLICED LOAF in its bag: the crust under the clear plastic, the printed
    // band round the middle, the gathered end and its twist tie. 27 cm.
    bread: function (g) {
      const crust = S(0xb8783c), crustL = S(0xd29a58), band = S(0xf4f1e8), blue = S(0x2a5ca8), yel = S(0xf0c43a), tie = S(0x2f8f3a), bag = S(0xe4e0d6);
      const W = 0.110, L = 0.240, Hb = 0.075;
      bx(g, crust, W, Hb, L, 0, Hb / 2, 0);
      const dome = cy(g, crustL, W / 2, W / 2, L, 0, Hb, 0, LZ, 0, 0, 14); dome.scale.set(1, 1, 0.55);
      bx(g, band, W + 0.002, Hb + 0.002, 0.090, 0, Hb / 2, 0.020);
      const db = cy(g, band, W / 2 + 0.001, W / 2 + 0.001, 0.090, 0, Hb, 0.020, LZ, 0, 0, 14); db.scale.set(1, 1, 0.56);
      bx(g, blue, W + 0.003, 0.018, 0.060, 0, 0.040, 0.020);
      bx(g, yel, W + 0.003, 0.006, 0.060, 0, 0.026, 0.020);
      cn(g, bag, 0.050, 0.040, 0, 0.060, -L / 2 - 0.018, -LZ, 0, 0);          // the gathered end
      cy(g, tie, 0.009, 0.009, 0.006, 0, 0.060, -L / 2 - 0.030, LZ, 0, 0, 8);
      cy(g, bag, 0.018, 0.004, 0.020, 0, 0.060, -L / 2 - 0.044, -LZ, 0, 0, 8);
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
        // a quarter-ounce zip bag lying flat, buds pushing the plastic up
        const bag = M(0xdfe5e2), seal = M(0x3b62a8);
        const b1 = M(0x5e7a2e), b2 = M(0x72903a), b3 = M(0x4c6426), hair = M(0xb4763a);
        bx(g, bag, 0.100, 0.006, 0.140, 0, 0.003, 0);
        bx(g, seal, 0.101, 0.004, 0.006, 0, 0.004, 0.058);           // the zip track
        bx(g, bag, 0.101, 0.002, 0.016, 0, 0.002, 0.066);            // lip above the zip
        const at = [[-0.022, 0.018, -0.030, 1.0, b1], [0.020, 0.016, -0.004, 0.9, b2],
                    [-0.010, 0.015, 0.026, 0.85, b3], [0.026, 0.014, -0.040, 0.75, b1],
                    [-0.028, 0.013, 0.004, 0.7, b2]];
        for (let i = 0; i < at.length; i++) {
          const d = put(g, gDod(0.024), at[i][4], at[i][0], at[i][1] * 0.8 + 0.008, at[i][2]);
          d.scale.set(at[i][3], at[i][3] * 0.62, at[i][3] * 1.25); d.rotation.set(0.4 * i, 0.9 * i, 0.2);
        }
        sh(g, hair, 0.004, -0.018, 0.024, -0.024); sh(g, hair, 0.004, 0.022, 0.021, 0.0);
        return;
      }
      if (/meth|crystal|\bice\b|shard|crank/.test(n)) {
        const bag = M(0xdfe5e2), seal = M(0xb03a32), xtal = M(0xe8f2f7), xtal2 = M(0xc8dde8);
        bx(g, bag, 0.070, 0.005, 0.095, 0, 0.0025, 0);
        bx(g, seal, 0.071, 0.004, 0.005, 0, 0.0035, 0.038);
        const at = [[-0.012, -0.012, 0.012], [0.010, -0.018, 0.010], [0.000, 0.004, 0.013],
                    [-0.016, 0.014, 0.009], [0.014, 0.012, 0.011], [0.004, -0.030, 0.008]];
        for (let i = 0; i < at.length; i++) {
          const o = put(g, gOct(at[i][2]), i % 2 ? xtal : xtal2, at[i][0], 0.006 + at[i][2] * 0.35, at[i][1]);
          o.scale.set(0.8, 0.5, 1.3); o.rotation.set(0.3 * i, 1.1 * i, 0);
        }
        return;
      }
      // A GRAM BAG: what "Powder" is in a cell — a small zip baggie, the
      // white mound pushing the plastic up, a few grains loose on the table.
      if (/^powder$|gram|baggie|eight ?ball/.test(n)) {
        const bag = S(0xdfe5e2), seal = S(0xb03a32), powder = S(0xf3f4f6), powderD = S(0xd9dde2);
        bx(g, bag, 0.048, 0.0035, 0.062, 0, 0.00175, 0);
        bx(g, seal, 0.049, 0.004, 0.004, 0, 0.002, 0.026);
        bx(g, bag, 0.049, 0.0015, 0.006, 0, 0.0008, 0.030);
        sh(g, powder, 0.019, -0.002, 0.004, -0.004, 1.0, 0.42, 1.15);
        sh(g, powderD, 0.012, 0.006, 0.006, 0.006, 1.0, 0.38, 1.0);
        for (let i = 0; i < 5; i++) sh(g, powder, 0.0018, 0.032 + (i % 2) * 0.006, 0.0008, -0.014 + i * 0.006, 1, 0.5, 1);
        return;
      }
      // THE KILO BRICK. ~12 x 4.5 x 19 cm, wrapped in overlapping bands of tan
      // packing tape laid at angles (the uneven layering is what says "taped
      // by hand" and not "a box"), a pressed crew stamp on the face.
      const tape = M(0xb99a62), tapeD = M(0xa4854f), tapeL = M(0xcdb483), stamp = M(0x7c2420);
      bx(g, tape, 0.120, 0.045, 0.190, 0, 0.0225, 0);
      bx(g, tapeD, 0.122, 0.047, 0.050, 0, 0.0225, -0.058, 0, 0.06, 0);   // tape bands wrapped round
      bx(g, tapeL, 0.122, 0.047, 0.046, 0, 0.0225, 0.022, 0, -0.10, 0);
      bx(g, tapeD, 0.122, 0.047, 0.040, 0, 0.0225, 0.074, 0, 0.12, 0);
      bx(g, tapeL, 0.050, 0.047, 0.192, 0.028, 0.0225, 0, 0, 0.04, 0);     // one run lengthwise
      bx(g, stamp, 0.040, 0.0015, 0.040, -0.024, 0.0475, -0.012, 0, 0.3, 0); // the stamp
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
    // MOVED here out of city/inventory.js. The four silhouettes a melee name
    // can mean; the name picks one, and nothing else in the game has to know.
    melee: function (g, C, name) {
      const n = String(name || "").toLowerCase();
      const steel = M(STEEL), edge = M(lt(STEEL, 0.42)), grip = M(LEATH), wood = M(0x7a4d2a);
      // A knife and a pick TAPER TO A POINT, so they are cones with the apex at
      // +Z. An AXE DOES THE OPPOSITE — the bit flares OUT toward the edge — so a
      // cone would draw a spike on a stick. It is three boxes instead, and that
      // difference is the whole reason this branch is not one shape with three
      // tints.
      if (/hatchet|\baxe\b/.test(n)) {
        cy(g, wood, 0.014, 0.017, 0.400, 0, 0.020, -0.040, LZ);
        bx(g, steel, 0.028, 0.072, 0.060, 0, 0.030, 0.168);     // eye + poll
        bx(g, steel, 0.017, 0.116, 0.072, 0, 0.030, 0.228);     // the flaring bit
        bx(g, edge, 0.006, 0.128, 0.018, 0, 0.030, 0.268);      // the edge itself
        bx(g, grip, 0.017, 0.020, 0.090, 0, 0.020, -0.200);
      } else if (/pickaxe|\bpick\b/.test(n)) {
        cy(g, wood, 0.015, 0.018, 0.430, 0, 0.026, -0.030, LZ);
        cn(g, steel, 0.022, 0.170, 0.086, 0.040, 0.150, 0, 0, LX);
        cn(g, steel, 0.022, 0.170, -0.086, 0.040, 0.150, 0, 0, -LX);
        bx(g, steel, 0.030, 0.036, 0.034, 0, 0.040, 0.150);
        bx(g, grip, 0.018, 0.021, 0.100, 0, 0.026, -0.190);
      } else if (/katana|sword/.test(n)) {
        const isKat = /katana/.test(n);
        bx(g, steel, isKat ? 0.024 : 0.036, 0.008, isKat ? 0.72 : 0.68, 0, 0.014, 0.24);
        bx(g, edge, 0.006, 0.009, isKat ? 0.70 : 0.66, isKat ? 0.012 : 0, 0.014, 0.24);
        cn(g, edge, isKat ? 0.014 : 0.020, 0.08, 0, 0.014, isKat ? 0.63 : 0.61, LZ, 0, 0).scale.set(0.7, 1, 0.22);
        if (isKat) cy(g, M(BRASS), 0.034, 0.034, 0.010, 0, 0.014, -0.125, LZ);
        else bx(g, M(BRASS), 0.14, 0.016, 0.018, 0, 0.014, -0.105);
        bx(g, grip, 0.026, 0.024, isKat ? 0.22 : 0.17, 0, 0.014, isKat ? -0.24 : -0.20);
        cy(g, M(BRASS), 0.018, 0.018, 0.022, 0, 0.014, isKat ? -0.355 : -0.295, LZ);
      } else if (/machete/.test(n)) {
        bx(g, steel, 0.044, 0.007, 0.42, 0, 0.012, 0.14);
        bx(g, edge, 0.008, 0.008, 0.40, 0.022, 0.012, 0.14);
        bx(g, grip, 0.028, 0.024, 0.14, 0, 0.012, -0.14);
      } else if (/shovel|spade/.test(n)) {
        cy(g, grip, 0.012, 0.014, 0.62, 0, 0.016, -0.10, LZ);
        bx(g, grip, 0.085, 0.020, 0.022, 0, 0.016, -0.42);
        bx(g, steel, 0.135, 0.010, 0.17, 0, 0.018, 0.29, -0.08, 0, 0);
        bx(g, edge, 0.085, 0.008, 0.07, 0, 0.012, 0.40, -0.12, 0, 0);
      } else if (/crowbar/.test(n)) {
        cy(g, M(RED), 0.012, 0.012, 0.56, 0, 0.018, 0, LZ);
        bx(g, steel, 0.028, 0.012, 0.08, 0.026, 0.018, 0.29, 0, 0.45, 0);
        bx(g, steel, 0.026, 0.012, 0.07, -0.016, 0.018, -0.29, 0, -0.35, 0);
      } else if (/baton/.test(n)) {
        cy(g, M(DARK), 0.017, 0.017, 0.48, 0, 0.018, 0.02, LZ);
        cy(g, grip, 0.019, 0.019, 0.13, 0, 0.018, -0.22, LZ);
        bx(g, M(DARK), 0.11, 0.022, 0.022, 0.055, 0.018, -0.12);
      } else if (/knife|shiv|blade|cleaver|razor|hacksaw/.test(n)) {
        bx(g, steel, 0.030, 0.007, 0.185, 0, 0.010, 0.075, 0, 0, 0.03);
        cn(g, edge, 0.021, 0.055, 0, 0.010, 0.192, LZ, 0, 0).scale.set(0.72, 1, 0.17);
        bx(g, grip, 0.026, 0.024, 0.098, 0, 0.010, -0.055);
        bx(g, M(DARK), 0.040, 0.012, 0.012, 0, 0.010, -0.002);   // guard
      } else {
        cy(g, /bat/.test(n) ? wood : steel, 0.034, 0.017, 0.640, 0, 0.034, 0.050, LZ);
        cy(g, grip, 0.021, 0.021, 0.150, 0, 0.034, -0.320, LZ);
        cy(g, M(DARK), 0.023, 0.023, 0.014, 0, 0.034, -0.398, LZ);
      }
    },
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
    grenade: function (g, C) {
      sh(g, C.mA, 0.043, 0, 0.052, 0, 1, 1.18, 1);
      bx(g, C.mS, 0.088, 0.006, 0.088, 0, 0.052, 0);          // fragmentation band
      cy(g, C.mF, 0.015, 0.017, 0.022, 0, 0.104, 0);          // fuze
      bx(g, C.mD, 0.010, 0.058, 0.009, 0.041, 0.076, 0, 0, 0, -0.10);  // spoon
      to(g, C.mDL, 0.014, 0.0035, 0.050, 0.108, 0, 0, LZ, 0);          // pin ring
    },
    mine: function (g) {
      const unit = CBZ.buildProximityMine(THREE);
      unit.position.y = unit.userData.thick / 2;
      g.add(unit);
    },
    bomb: function (g, C) {                                   // C4 / demolition charge
      bx(g, C.mA, 0.145, 0.055, 0.090, 0, 0.028, 0);
      bx(g, C.mS, 0.148, 0.014, 0.093, 0, 0.010, 0);
      bx(g, C.mF, 0.150, 0.058, 0.018, 0, 0.028, 0.025);      // taped band
      cy(g, M(STEEL), 0.009, 0.009, 0.048, -0.030, 0.078, 0);  // detonator
      cy(g, M(RED), 0.0035, 0.0035, 0.060, -0.010, 0.098, 0.014, 0.5, 0, 0.9);
      cy(g, M(DARK), 0.0035, 0.0035, 0.060, -0.048, 0.096, -0.012, -0.4, 0, -0.8);
      bx(g, M(0x2f3a2a), 0.036, 0.010, 0.024, 0.048, 0.062, 0);         // arming plate
    },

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
    // A PLATE CARRIER laid flat: the front plate bag with its rounded top
    // corners, rows of webbing, three magazine pouches, the shoulder straps
    // folded over and the cummerbund wings either side.
    armor: function (g) {
      const cloth = S(0x6b5a40), clothD = S(0x4e4130), web = S(0x3d3426), buckle = S(0x1c1d20);
      const W = 0.270, L = 0.330, T = 0.040;
      put(g, gRRect(W, L, 0.040, T), cloth, 0, 0, 0);
      for (let r = 0; r < 5; r++) bx(g, web, W - 0.03, 0.003, 0.012, 0, T + 0.0015, 0.020 + r * 0.025);   // the webbing rows
      for (let i = 0; i < 3; i++) {
        bx(g, clothD, 0.070, 0.035, 0.090, -0.078 + i * 0.078, T + 0.0175, 0.090);      // the mag pouches
        bx(g, web, 0.072, 0.008, 0.032, -0.078 + i * 0.078, T + 0.036, 0.065);         // their flaps
      }
      bx(g, clothD, 0.110, 0.010, 0.060, 0, T + 0.005, -0.080);                         // the admin pouch
      for (const s of [-1, 1]) {
        bx(g, web, 0.050, 0.012, 0.150, s * 0.085, T + 0.006, -0.150);                   // the shoulder straps
        bx(g, buckle, 0.040, 0.010, 0.016, s * 0.085, T + 0.010, -0.080);
        bx(g, cloth, 0.080, 0.030, 0.140, s * (W / 2 + 0.035), 0.015, 0.050);           // the cummerbund wings
      }
    },
    tool: function (g, C) {                                   // the wrench
      const s = M(STEEL);
      bx(g, s, 0.022, 0.013, 0.190, 0, 0.008, 0);
      bx(g, s, 0.052, 0.014, 0.040, 0, 0.008, 0.108);         // open head
      bx(g, C.mD, 0.016, 0.016, 0.030, -0.018, 0.008, 0.116);
      to(g, s, 0.027, 0.011, 0, 0.008, -0.108, LZ, 0, 0);     // ring end
      bx(g, C.mDS, 0.024, 0.015, 0.060, 0, 0.008, -0.020);    // grip wrap
    },
    crowbar: function (g, C) {
      cy(g, C.mA, 0.011, 0.011, 0.480, 0, 0.014, -0.040, LZ);
      cy(g, C.mA, 0.011, 0.011, 0.110, 0, 0.045, 0.230, LZ - 0.85);
      bx(g, C.mL, 0.030, 0.009, 0.040, 0, 0.078, 0.272, -0.85, 0, 0);   // chisel claw
      bx(g, C.mL, 0.026, 0.009, 0.048, 0, 0.014, -0.294, 0.16, 0, 0);   // flattened heel
    },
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
    // printed lines, the gold contact chip — clipped to a badge reel and a
    // lanyard lying in a loose loop. Every one of those is a thing a real
    // access card has; together they are what make it read as "somebody's
    // pass" and not "a white tile".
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
      // badge-reel strap + clip, then the lanyard in a loose loop on the ground
      bx(g, M(0x8e969e), 0.007, 0.0012, 0.018, 0, 0.0006, 0.0500);
      bx(g, M(STEEL), 0.012, 0.0030, 0.014, 0, 0.0015, 0.0620);
      const loop = to(g, stripeD, 0.034, 0.0022, 0, 0.0022, 0.100, LZ, 0, 0);
      loop.scale.set(1, 1.35, 1);                                          // an oval, the way a dropped lanyard lies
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
    scrap: function (g, C) {
      bx(g, C.mA, 0.160, 0.010, 0.092, 0, 0.020, 0, 0.20, 0.50, 0.10);
      bx(g, C.mS, 0.120, 0.008, 0.130, 0.012, 0.048, -0.010, -0.28, -0.40, 0.16);
      cy(g, C.mD, 0.010, 0.010, 0.190, -0.030, 0.062, 0.020, LZ + 0.3, 0.5, 0);
      to(g, C.mDS, 0.026, 0.008, 0.070, 0.030, 0.050, LZ, 0, 0.4);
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
    // MOVED here out of city/inventory.js's makeBriefcase (opts.small keeps the
    // corpse-container's two sizes).
    briefcase: function (g, C, name, row, opts) {
      const k = opts && opts.small ? 0.72 : 1;
      const cse = M(0x3a2719), trim = M(0x17191d), metal = M(0xb5a56a);
      bx(g, cse, 0.82 * k, 0.38 * k, 0.22 * k, 0, 0.22 * k, 0);
      bx(g, trim, 0.84 * k, 0.045 * k, 0.24 * k, 0, 0.22 * k, 0);
      bx(g, trim, 0.24 * k, 0.05 * k, 0.07 * k, 0, 0.46 * k, 0);
      bx(g, trim, 0.05 * k, 0.16 * k, 0.06 * k, -0.12 * k, 0.42 * k, 0);
      bx(g, trim, 0.05 * k, 0.16 * k, 0.06 * k, 0.12 * k, 0.42 * k, 0);
      bx(g, metal, 0.07 * k, 0.08 * k, 0.025 * k, -0.18 * k, 0.23 * k, -0.125 * k);
      bx(g, metal, 0.07 * k, 0.08 * k, 0.025 * k, 0.18 * k, 0.23 * k, -0.125 * k);
    },
    // THE MONEY BAG: a canvas holdall, 73 cm long, and how much is in it shows.
    // opts.fill 0..1 (canvas slumps and creases when it is empty, stands and
    // strains when it is full), opts.open (the zip run back, the lips parted, a
    // dark inside you look down into), opts.bare (open, but the money in it is
    // drawn by whoever is filling it: CBZ.moneyBagSlot), opts.folded (empty,
    // rolled up to be carried in). The old opts.state still reads.
    moneybag: function (g, C, name, row, opts) {
      const o = opts || {};
      const dyed = !!o.dyed;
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
      const open = o.open != null ? !!o.open : o.state !== "closed";
      const fill = o.fill != null ? Math.max(0, Math.min(1, +o.fill)) : o.state === "empty" ? 0 : 0.82;
      const S0 = CBZ.moneyBagShape(fill, open), key = fill.toFixed(2) + (open ? "o" : "z") + (dyed ? "d" : "");
      put(g, bagHull(S0, key, dyed), canvas, 0, 0, 0);
      if (open) put(g, bagInside(S0, key), M(0x1f211f), 0, 0, 0);

      // the base: two skid rails and four studs
      bx(g, trim, 0.22, 0.010, 0.56, 0, 0.005, 0);
      for (const sx of [-0.082, 0.082]) {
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
          gx = sd * 0.030; gy = H + 0.105;
          pts = [[x0, y0, -0.122], [x0 * 1.0, y0 + 0.055, -0.108], [sd * 0.052, gy - 0.028, -0.062], [gx, gy, 0], [sd * 0.052, gy - 0.028, 0.062], [x0 * 1.0, y0 + 0.055, 0.108], [x0, y0, 0.122]];
        }
        wb(g, strap, "duf_h_" + key + sd, pts, 0.030, 0.007, null, [sd, S0.open ? 0.35 : 0.15, 0], 20);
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
      wb(g, strap, "duf_sh_" + key, [
        [0.024, yr, -0.376], [wide * 0.72, yr * 0.62, -0.352], [wide + 0.022, 0.016, -0.215], [wide + 0.058, 0.006, -0.05],
        [wide + 0.040, 0.008, 0.110], [wide * 0.86, 0.022, 0.318], [wide * 0.42, yr * 0.7, 0.372], [0.024, yr, 0.376],
      ], 0.038, 0.005, null, [0.12, 1, 0], 26);
      bx(g, leather, 0.056, 0.016, 0.165, wide + 0.056, 0.012, 0.010, 0, 0.08, 0);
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
    },
    // TIED CANVAS BANK CASH SACK (~0.34 m wide, 0.44 m tall) — heavy unbleached
    // cotton duck treasury sack with gravity-settled base, cash-bundle lumps,
    // pleated cinched neck, ruffled canvas collar, twin hemp cord tie, stamped
    // bank stripe, and crimped lead security seal + wired inventory tag.
    banksack: function (g, C, name, row, opts) {
      const o = opts || {};
      const dyed = !!o.dyed;
      const base = o.canvas != null ? o.canvas : 0xc4b596;         // heavy natural cotton duck canvas
      const canvas = M(base);
      const stripe = M(o.flash != null ? o.flash : 0x22385c);      // muted bank treasury navy stripe
      const cord = M(0x6e4e2e);                                    // twisted hemp twine
      const lead = M(0x6e737a);                                    // crimped lead security seal
      const tagCol = M(0xf0ead8);                                  // cream manifest tag
      const ink = M(0x8e2c26);

      const sackGeo = G("banksack_hull" + (dyed ? "_d" : "") + "_" + sg(22, 10), function () {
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
          if (dyed && p.t > 0.45) {
            const st = Math.min(1, (p.t - 0.45) * 1.8);
            return [s * (1 + st * 0.35), s * (1 - st * 0.55), s * (1 - st * 0.58)];
          }
          return [s, s, s];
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
    // MOVED here out of city/inventory.js's makeBackpack — the container a
    // corpse's belongings still spill into.
    backpack: function (g) {
      const cloth = M(0x354553), cloth2 = M(0x1f2b35), leather = M(0x241a14);
      bx(g, cloth, 0.56, 0.66, 0.28, 0, 0.36, 0);
      bx(g, cloth2, 0.50, 0.23, 0.06, 0, 0.58, -0.17, -0.18, 0, 0);
      bx(g, cloth2, 0.38, 0.22, 0.09, 0, 0.22, -0.19);
      bx(g, leather, 0.07, 0.54, 0.05, -0.20, 0.37, 0.17, 0, 0, -0.10);
      bx(g, leather, 0.07, 0.54, 0.05, 0.20, 0.37, 0.17, 0, 0, 0.10);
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
    // A HARD CASE (the black waterproof kind people keep guns and money in),
    // long axis along Z, latches and carry handle on the +X face. opts.open
    // swings the lid back on its rear hinge and shows the empty foam: that
    // is what a stash looks like after somebody got to it first.
    stashcase: function (g, C, name, row, opts) {
      const o = opts || {};
      const shellHex = o.shell != null ? o.shell : 0x1d1f22;
      const shell = M(shellHex), seam = M(dk(shellHex, 0.6)), rib = M(lt(shellHex, 0.08));
      const latch = M(0x4b5057), foam = M(0x34363a), cut = M(0x121315);
      const W = 0.36, L = 0.56, HB = 0.150, HL = 0.070, F = 0.012;
      for (const fx of [-0.14, 0.14]) for (const fz of [-0.22, 0.22]) bx(g, seam, 0.05, F, 0.05, fx, F / 2, fz);
      bx(g, shell, W, HB, L, 0, F + HB / 2, 0);
      bx(g, seam, W + 0.008, 0.012, L + 0.008, 0, F + HB - 0.006, 0);   // the parting-line flange
      for (const lz of [-0.15, 0.15]) bx(g, latch, 0.016, 0.060, 0.070, W / 2 + 0.008, F + HB - 0.008, lz);
      bx(g, latch, 0.022, 0.020, 0.150, W / 2 + 0.020, F + HB - 0.040, 0);   // carry handle
      bx(g, latch, 0.020, 0.030, 0.014, W / 2 + 0.010, F + HB - 0.040, 0.068);
      bx(g, latch, 0.020, 0.030, 0.014, W / 2 + 0.010, F + HB - 0.040, -0.068);
      const lid = new THREE.Group();
      lid.position.set(-W / 2, F + HB, 0);                              // hinged along the rear (-X) edge
      g.add(lid);
      bx(lid, shell, W, HL, L, W / 2, HL / 2, 0);
      for (const rz of [-0.14, 0.14]) bx(lid, rib, W - 0.06, 0.012, 0.040, W / 2, HL + 0.006, rz);
      if (o.open) {
        lid.rotation.z = 1.95;                                          // swung back past vertical
        bx(lid, foam, W - 0.03, 0.006, L - 0.03, W / 2, -0.003, 0);      // lid-side egg-crate foam
        bx(g, foam, W - 0.03, 0.006, L - 0.03, 0, F + HB - 0.004, 0);    // pick-and-pluck foam, plucked empty
        bx(g, cut, 0.14, 0.004, 0.22, -0.06, F + HB - 0.001, -0.10);
        bx(g, cut, 0.10, 0.004, 0.16, 0.08, F + HB - 0.001, 0.12);
      }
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
    gem: function (g, C) {
      const s = oc(g, C.mA, 0.046, 0, 0.048, 0);
      s.scale.set(1, 1.30, 1); s.rotation.y = 0.4;
      cy(g, C.mDL, 0.021, 0.021, 0.005, 0, 0.093, 0, 0, 0.4, 0, 8);   // table facet
      // the girdle must sit PROUD of the stone's widest point (r 0.046) or it
      // is a disc buried inside an octahedron, i.e. three draw calls of nothing.
      cy(g, C.mDL, 0.049, 0.049, 0.004, 0, 0.050, 0, 0, 0.4, 0, 8);
    },
    pouch: function (g, C) {
      sh(g, C.mA, 0.062, 0, 0.055, 0, 1, 0.86, 1);
      cy(g, C.mS, 0.026, 0.044, 0.048, 0, 0.108, 0);          // gathered neck
      to(g, C.mD, 0.029, 0.0075, 0, 0.104, 0, LZ, 0, 0);      // drawstring
      cy(g, C.mD, 0.0035, 0.0035, 0.050, 0.036, 0.112, 0.012, 0, 0, 1.1);
    },
    // A SMARTPHONE face up, 71.5 x 147 x 7.8 mm: the rounded graphite frame,
    // the glass with its lit lock screen, the island at the top, the side keys.
    phone: function (g) {
      const frame = S(0x3a3d44), glass = S(0x0b0d10), wall = S(0x23406e), wallL = S(0x5a7fb8), key = S(0x2a2d33), clock = S(0xe8eef6);
      const W = 0.0715, L = 0.147, T = 0.0078;
      put(g, gRRect(W, L, 0.010, T), frame, 0, 0, 0);
      put(g, gRRect(W - 0.0026, L - 0.0026, 0.009, 0.0006), glass, 0, T, 0);
      put(g, gRRect(W - 0.0066, L - 0.0066, 0.007, 0.0004), wall, 0, T + 0.0003, 0);
      const glow = cy(g, wallL, 0.030, 0.030, 0.0003, 0.008, T + 0.0008, 0.020, 0, 0, 0, 18); glow.scale.set(1, 1, 1.8);
      bx(g, clock, 0.026, 0.0003, 0.010, 0, T + 0.0009, -0.040);                // the time
      bx(g, clock, 0.016, 0.0003, 0.0025, 0, T + 0.0009, -0.030);               // the date
      put(g, gRRect(0.018, 0.005, 0.0024, 0.0004), glass, 0, T + 0.0009, -0.0655);   // the island
      bx(g, key, 0.0012, 0.0035, 0.020, W / 2 + 0.0004, T / 2, -0.030);          // power
      for (const z of [-0.045, -0.026]) bx(g, key, 0.0012, 0.0035, 0.012, -W / 2 - 0.0004, T / 2, z);
    },
    // A LAPTOP, 30 x 21 cm, open: the aluminium deck, the keyboard well and
    // its keys, the trackpad, the lid back past upright with the lit panel.
    laptop: function (g) {
      const alu = S(0xb9bec4), aluD = S(0x8d939b), well = S(0x1d1f23), keyM = S(0x2f3238), pad = S(0xa9aeb5), bezel = S(0x111214), panel = S(0x1e3a5c), sheen = S(0x3a6496);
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
      bx(lid, sheen, 0.090, 0.180, 0.0004, -0.060, 0.106, 0.0050, 0, 0, 0);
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
    hat: function (g, C, name) {
      const n = String(name || "").toLowerCase(), cloth = C.sA, dark = C.sAS;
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
    shoes: function (g, C, name) {
      const n = String(name || "").toLowerCase();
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
      const pair = CBZ.eyewear?.display?.(name, LOD < 1);
      if (pair) { g.add(pair); return; }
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
    watch: function (g, C, name) {
      const n = String(name || "").toLowerCase();
      const iced = /iced|diamond/.test(n), gold = /gold|rolex|patek|iced/.test(n) && !/steel|omega|diver/.test(n);
      const metal = iced ? S(0xe6ecf2) : gold ? S(0xd2a64a) : S(0xb9c0c8), metalD = iced ? S(0xb8c4d0) : gold ? S(0xa07a2a) : S(0x8d949c);
      const dial = /diver|omega/.test(n) ? S(0x16243a) : iced ? S(0xe8eef6) : gold ? S(0x2a5a3a) : S(0x1d1f23), hand = S(0xf2f0ea);
      cy(g, metal, 0.021, 0.021, 0.012, 0, 0.012, 0, 0, 0, 0, 24);                   // the case
      bd(g, metalD, 0.0215, 0.003, 0.0185, 24);                                        // the bezel ring
      cy(g, dial, 0.0175, 0.0175, 0.001, 0, 0.0185, 0, 0, 0, 0, 24);                  // the dial
      for (let i = 0; i < 12; i++) { const a = i * TAU / 12; bx(g, hand, 0.0012, 0.0006, 0.0035, Math.sin(a) * 0.0148, 0.0192, Math.cos(a) * 0.0148, 0, a, 0); }
      bx(g, hand, 0.0014, 0.0008, 0.012, 0.003, 0.0196, -0.004, 0, 0.6, 0);            // the hands
      bx(g, hand, 0.0012, 0.0008, 0.016, -0.004, 0.0198, -0.005, 0, -0.85, 0);
      cy(g, metalD, 0.0035, 0.0035, 0.004, 0.0235, 0.012, 0, 0, 0, Math.PI / 2, 10);  // the crown
      for (const s of [-1, 1]) for (let i = 0; i < 6; i++)                              // the bracelet, links lying out
        bx(g, i % 2 ? metalD : metal, 0.020 - i * 0.0004, 0.0045, 0.0088, 0, 0.0035, s * (0.025 + i * 0.0092));
      if (iced) for (let i = 0; i < 16; i++) { const a = i * TAU / 16; oc(g, S(0xffffff), 0.0016, Math.sin(a) * 0.0205, 0.0186, Math.cos(a) * 0.0205); }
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
    // A BEDSHEET ROPE: torn strips twisted together and coiled, a knot every
    // arm's length (that is how you climb one), the tail lying out.
    rope: function (g) {
      const sheet = S(0xeef0f2), stripe = S(0x8faccc), knot = S(0xd9dde2);
      to(g, sheet, 0.064, 0.014, 0, 0.014, 0, LZ, 0, 0);
      to(g, stripe, 0.064, 0.007, 0, 0.022, 0, LZ, 0, 0.6);
      to(g, sheet, 0.050, 0.013, 0.004, 0.036, 0.004, LZ, 0, 0);
      to(g, stripe, 0.050, 0.006, 0.004, 0.044, 0.004, LZ, 0, 1.4);
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4 + 0.4;
        sh(g, knot, 0.020, Math.cos(a) * 0.064, 0.016, Math.sin(a) * 0.064, 1, 0.9, 1);
      }
      tb(g, sheet, "rope", [[0.060, 0.012, 0.030], [0.090, 0.010, 0.070], [0.100, 0.010, 0.120], [0.080, 0.010, 0.160]], 0.012, 20);
      sh(g, knot, 0.019, 0.080, 0.014, 0.162);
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
    // A CORRECTIONS BATON: the 21" expandable, racked open: the knurled
    // foam grip, the three telescoped steel sections and the ball tip.
    baton: function (g) {
      const grip = S(0x24272c), knurl = S(0x3a3f46), steel = S(0x2f343b), collar = S(0x8e98a4);
      cy(g, grip, 0.0150, 0.0150, 0.180, 0, 0.015, -0.170, LZ, 0, 0, 14);
      for (let i = 0; i < 7; i++) cy(g, knurl, 0.0154, 0.0154, 0.006, 0, 0.015, -0.240 + i * 0.022, LZ, 0, 0, 14);
      cy(g, collar, 0.0158, 0.0158, 0.010, 0, 0.015, -0.255, LZ, 0, 0, 14);   // end cap
      cy(g, steel, 0.0105, 0.0105, 0.170, 0, 0.015, 0.0, LZ, 0, 0, 12);
      cy(g, collar, 0.0118, 0.0118, 0.006, 0, 0.015, -0.080, LZ, 0, 0, 12);
      cy(g, steel, 0.0080, 0.0080, 0.170, 0, 0.015, 0.165, LZ, 0, 0, 12);
      cy(g, collar, 0.0092, 0.0092, 0.006, 0, 0.015, 0.085, LZ, 0, 0, 12);
      sh(g, collar, 0.0110, 0, 0.015, 0.252);
    },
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
    // A GOLD TOOTH: a molar crown with its four cusps, the root still on it.
    goldtooth: function (g) {
      const gold = S(0xe0b13c), goldL = S(0xf6e08a), root = S(0xe4ddc8);
      cn(g, root, 0.0040, 0.012, -0.0035, 0.006, 0, Math.PI, 0, 0.12);
      cn(g, root, 0.0040, 0.012, 0.0035, 0.006, 0, Math.PI, 0, -0.12);
      cy(g, gold, 0.0068, 0.0058, 0.008, 0, 0.016, 0, 0, 0, 0, 16).scale.set(1, 1, 0.88);
      for (let i = 0; i < 4; i++) sh(g, i % 2 ? gold : goldL, 0.0034, (i & 1 ? 1 : -1) * 0.0030, 0.0205, (i & 2 ? 1 : -1) * 0.0027, 1, 0.75, 1);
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
    // A COFFEE: the 12 oz paper cup, the corrugated sleeve and the sip lid.
    coffeecup: function (g) {
      const cup = S(0xf4f1ea), sleeve = S(0xb4844e), sleeveD = S(0x8e6538), lid = S(0x26282c);
      cy(g, cup, 0.044, 0.031, 0.112, 0, 0.056, 0, 0, 0, 0, 14);
      bd(g, sleeve, 0.0425, 0.046, 0.060, 14, 0.0365);
      bd(g, sleeveD, 0.0428, 0.004, 0.081, 14);
      bd(g, cup, 0.0455, 0.004, 0.112, 14);                                  // the rolled rim
      bd(g, lid, 0.0465, 0.008, 0.118, 14, 0.0460);
      cy(g, lid, 0.0385, 0.0420, 0.009, 0, 0.1265, 0, 0, 0, 0, 14);
      bx(g, S(0x111214), 0.010, 0.002, 0.004, 0, 0.1312, 0.030);          // the sip slot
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
    // A GAS CAN: the red 2-gallon plastic can, the moulded handle over the
    // top, the yellow flex spout and its cap. 30 cm long.
    gascan: function (g) {
      const red = S(0xc8261e), redD = S(0x9a1a14), black = S(0x1c1d20), spout = S(0xe8c21e), lbl = S(0xf2efe6);
      const W = 0.150, H = 0.235, L = 0.300;
      bx(g, red, W, H, L, 0, H / 2, 0);
      bx(g, redD, W + 0.002, 0.012, L + 0.002, 0, 0.006, 0);                    // the foot
      for (const s of [-1, 1]) {                                                 // the stiffening X on each side
        bx(g, redD, 0.004, 0.012, 0.300, s * (W / 2 + 0.001), H * 0.5, 0, 0.62, 0, 0);
        bx(g, redD, 0.004, 0.012, 0.300, s * (W / 2 + 0.001), H * 0.5, 0, -0.62, 0, 0);
      }
      for (const z of [-0.095, 0.065]) bx(g, red, 0.036, 0.052, 0.026, 0, H + 0.026, z);   // the handle's posts
      bx(g, black, 0.040, 0.022, 0.186, 0, H + 0.062, -0.015);                  // the grip, a hand's gap under it
      cy(g, red, 0.022, 0.024, 0.030, 0, H + 0.012, 0.118, 0, 0, 0, 12);        // the fill neck
      cy(g, spout, 0.012, 0.016, 0.110, 0, H + 0.060, 0.150, 0.75, 0, 0, 10);    // the spout, raised
      cy(g, black, 0.014, 0.014, 0.014, 0, H + 0.098, 0.190, 0.75, 0, 0, 10);
      bx(g, lbl, 0.0012, 0.080, 0.120, W / 2 + 0.0008, H * 0.55, -0.040);        // the warning label
      bx(g, lbl, 0.0012, 0.080, 0.120, -W / 2 - 0.0008, H * 0.55, -0.040);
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
    // A TOOLBOX: the red steel cantilever box, the black handle, two chrome
    // latches, the lid line. 41 cm along Z.
    toolbox: function (g) {
      const red = S(0xc0281e), redD = S(0x8a1a14), black = S(0x1c1d20), chrome = S(0xc9ced4);
      const W = 0.190, H = 0.180, L = 0.410;
      bx(g, red, W, H - 0.050, L, 0, (H - 0.050) / 2, 0);
      bx(g, red, W - 0.006, 0.050, L - 0.006, 0, H - 0.025, 0);                    // the lid
      bx(g, redD, W + 0.002, 0.006, L + 0.002, 0, H - 0.052, 0);                   // the lid line
      for (const s of [-1, 1]) {
        bx(g, chrome, 0.004, 0.040, 0.030, s * (W / 2 + 0.002), H - 0.060, 0.150);
        bx(g, chrome, 0.004, 0.040, 0.030, s * (W / 2 + 0.002), H - 0.060, -0.150);
        bx(g, black, 0.016, 0.040, 0.016, 0, H + 0.016, s * 0.110);               // the handle posts
      }
      bx(g, black, 0.026, 0.020, 0.250, 0, H + 0.040, 0);
      bx(g, redD, W + 0.002, 0.004, L + 0.002, 0, 0.004, 0);
    },
    // A CAMERA: a DSLR body, the grip, the pentaprism hump, the mode dial,
    // the lens with its rings and glass, facing +Z.
    camera: function (g) {
      const body = S(0x1b1c1f), grip = S(0x111214), lens = S(0x232428), ring = S(0x3a3c42), glass = S(0x2a3a52), red = S(0xc8262e), chrome = S(0x9aa3ad);
      bx(g, body, 0.135, 0.085, 0.060, 0, 0.0425, 0);
      bx(g, grip, 0.034, 0.090, 0.072, 0.052, 0.045, 0.006);
      bx(g, body, 0.060, 0.026, 0.050, 0, 0.098, -0.004);                          // the prism hump
      cy(g, ring, 0.014, 0.014, 0.008, -0.040, 0.089, 0, 0, 0, 0, 12);              // the mode dial
      cy(g, chrome, 0.005, 0.005, 0.006, 0.044, 0.094, 0.010, 0, 0, 0, 8);           // the shutter
      cy(g, lens, 0.034, 0.034, 0.075, -0.008, 0.044, 0.068, LZ, 0, 0, 18);
      cy(g, ring, 0.0355, 0.0355, 0.022, -0.008, 0.044, 0.060, LZ, 0, 0, 18);
      cy(g, red, 0.0345, 0.0345, 0.002, -0.008, 0.044, 0.090, LZ, 0, 0, 18);
      cy(g, glass, 0.027, 0.027, 0.002, -0.008, 0.044, 0.106, LZ, 0, 0, 18);
      for (const s of [-1, 1]) cy(g, chrome, 0.003, 0.003, 0.012, s * 0.068, 0.075, -0.010, 0, 0, Math.PI / 2, 6);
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
    // A DESIGNER BAG: the structured tote, the front flap with its gold
    // turn-lock, two rolled handles arching over it.
    handbag: function (g) {
      const leather = S(0x8a4f2a), leatherD = S(0x5e3218), gold = S(0xd8b04a), stitch = S(0xe8d8b8);
      const W = 0.300, H = 0.210, D = 0.130;
      const b = put(g, gCyl(0.42, 0.5, 1, 4, Math.PI / 4), leather, 0, H / 2, 0);   // a tapered box: narrower at the top
      b.scale.set(W * 1.414, H, D * 1.414);
      bx(g, leatherD, W * 0.84, 0.090, 0.006, 0, H - 0.045, D / 2 - 0.001);        // the flap
      bx(g, stitch, W * 0.80, 0.002, 0.007, 0, H - 0.088, D / 2 - 0.0005);
      bx(g, gold, 0.030, 0.022, 0.008, 0, H - 0.086, D / 2 + 0.003);               // the turn-lock
      for (const z of [-0.035, 0.035]) {
        const h = put(g, gTorArc(0.075, 0.0065, Math.PI, 12), leatherD, 0, H, z);
        h.scale.set(1, 0.9, 1);
      }
      for (const s of [-1, 1]) for (const z of [-0.035, 0.035]) bx(g, gold, 0.012, 0.010, 0.008, s * 0.075, H + 0.004, z);
    },
    // A POWER DRILL standing on its battery: the yellow motor housing along
    // Z, the black grip, the trigger, the chuck and the bit.
    drill: function (g) {
      const yel = S(0xe8b21e), black = S(0x1d1f22), grey = S(0x5a5f66), chrome = S(0xc9ced4);
      bx(g, black, 0.078, 0.060, 0.120, 0, 0.030, -0.010);                         // the battery
      bx(g, yel, 0.080, 0.010, 0.122, 0, 0.064, -0.010);
      bx(g, black, 0.044, 0.120, 0.050, 0, 0.125, -0.020, -0.15, 0, 0);            // the grip
      bx(g, yel, 0.046, 0.090, 0.016, 0, 0.130, -0.048, -0.15, 0, 0);
      bx(g, grey, 0.014, 0.030, 0.016, 0, 0.170, 0.010);                           // the trigger
      cy(g, yel, 0.036, 0.036, 0.150, 0, 0.215, -0.005, LZ, 0, 0, 14);              // the motor housing
      cy(g, black, 0.037, 0.037, 0.030, 0, 0.215, -0.070, LZ, 0, 0, 14);            // the vents end
      cy(g, black, 0.024, 0.020, 0.040, 0, 0.215, 0.090, LZ, 0, 0, 12);             // the chuck
      cy(g, chrome, 0.004, 0.004, 0.070, 0, 0.215, 0.145, LZ, 0, 0, 6);             // the bit
    },

    // The last resort, and still a real object: a wrapped, twined parcel.
    parcel: function (g, C) {
      bx(g, C.mA, 0.140, 0.100, 0.112, 0, 0.050, 0);
      bx(g, C.mD, 0.144, 0.104, 0.012, 0, 0.050, 0);          // twine
      bx(g, C.mD, 0.012, 0.104, 0.116, 0, 0.050, 0);
      bx(g, C.mL, 0.056, 0.003, 0.040, 0.030, 0.102, 0.028, 0, 0.16, 0);     // label
      bx(g, C.mS, 0.142, 0.006, 0.114, 0, 0.098, 0);          // fold flap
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
  function bakeGroup(root) {
    root.updateMatrixWorld(true);
    _bi.copy(root.matrixWorld).invert();
    const pos = [], nrm = [], col = [], uvs = [];
    // a group with money in it bakes the atlas uv too (every other part
    // samples the atlas's white half, so its vertex colour is its colour)
    let paper = false;
    if (ATLAS) root.traverse(function (o) { if (o.isMesh && o.material && o.material.map === ATLAS) paper = true; });
    root.traverse(function (o) {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
      for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return;
      const src = o.geometry, geo = src.index ? src.toNonIndexed() : src;
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const P = geo.attributes.position, N = geo.attributes.normal, VC = geo.attributes.color;
      const UVA = paper && o.material && o.material.map === ATLAS ? geo.attributes.uv : null;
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
          if (paper) { if (UVA) uvs.push(UVA.getX(i), UVA.getY(i)); else uvs.push(WHITE_U, WHITE_V); }
        }
      }
      if (geo !== src) geo.dispose();
    });
    if (!pos.length) return null;
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    if (paper) { out.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); out.userData.paper = true; }
    out.computeBoundingBox(); out.computeBoundingSphere();
    out._shared = true;
    return out;
  }
  const BAKED = new Map();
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
    if (geo) BAKED.set(k, { geo: geo, kind: grp.userData.itemAsset, name: grp.userData.itemName });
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
      e = { geo: geo, kind: grp.userData.itemAsset, name: grp.userData.itemName };
      BAKED.set(k, e);
    }
    const m = new THREE.Mesh(e.geo, e.geo.userData.paper ? atlasVcMat() : vcMat());
    m.castShadow = true; m.receiveShadow = true;
    m.userData.itemAsset = e.kind;
    m.userData.itemName = e.name;
    return m;
  };
  // for callers that author their own group (systems/resources.js's scrap pile)
  CBZ.itemAssetBakeGroup = bakeGroup;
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
  const NO_SCALE = { gun: 1, chest: 1, briefcase: 1, backpack: 1, moneybag: 1, banksack: 1, safe: 1, stashcase: 1 };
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
    return w;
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
