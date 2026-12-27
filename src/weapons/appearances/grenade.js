/* ============================================================
   weapons/appearances/grenade.js — the thrown GRENADE: an M67 frag.

   Grenades are a KEY-THROWN throwable (city/combat.js owns the lob + arc +
   fuse + detonation), NOT a selectable FPS weapon slot, so this file does NOT
   register a CBZ.weaponAppearance. It only exposes the mesh factory the
   combat.js grenade pool, the held frag (systems/helditems.js) and the scale
   pass (weapons/weapon-scale.js) call:
       CBZ.grenadeMesh(THREE) -> THREE.Group

   THE OBJECT, in real metres (64 mm body, 89 mm tall to the fuze top):
     · the BODY is a smooth steel sphere, not an egg, with a shallow neck
       collar where the fuze threads in (one lathe);
     · the M213 FUZE: a turned body proud of the neck, its striker housing
       and the two lugs the lever hooks under;
     · the SPOON (safety lever) is the tell: a pressed strip that starts
       over the fuze top, hooks down past the lugs and runs down the body's
       side, hugging it, to below the equator;
     · the SAFETY PIN crosses the fuze through the lever's ears, its PULL
       RING hanging off the far side, and the wire SAFETY CLIP loops the fuze
       neck and over the lever.
   Axes: +Y up the fuze axis, the lever down the +X side.
   userData.ring is the pin + ring (the held frag hides it when the pin is
   pulled). Geometry and materials are built once and shared by every
   grenade in the world (no per-throw allocation).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};

  const R = 0.032;                  // body radius (64 mm)
  const NECK_Y = 0.029;             // where the sphere meets the fuze collar
  const TOP_Y = 0.057;              // fuze top (89 mm overall)
  const LEVER_R = R + 0.0016;       // the lever rides just proud of the body

  const LEAN = !!CBZ.isMobileDevice;

  let A = null;
  function stencil(T) {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas"); c.width = 256; c.height = 96;
    const x = c.getContext && c.getContext("2d"); if (!x) return null;
    x.fillStyle = "#c8a636"; x.textAlign = "center"; x.font = "bold 21px Arial, sans-serif";
    ["GRENADE, HAND, FRAG", "DELAY M67", "LOT 4 82"].forEach(function (s, i) { x.fillText(s, 128, 28 + i * 27); });
    const t = new T.CanvasTexture(c); t.anisotropy = 4;
    return new T.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false });
  }
  function assets(T) {
    if (A) return A;
    const V = (p) => new T.Vector2(p[0], p[1]);
    // the steel body: sphere from the bottom pole up to the neck collar
    const body = [];
    const aTop = Math.asin(NECK_Y / R);
    const NB = LEAN ? 7 : 16;
    for (let i = 0; i <= NB; i++) {
      const a = -Math.PI / 2 + (aTop + Math.PI / 2) * (i / NB), seam = !LEAN && Math.abs(a) < 0.05;
      // two pressed halves: the weld between them is a bead round the middle
      if (seam) body.push([R, -0.0013], [R + 0.0005, -0.0008], [R + 0.0005, 0.0008], [R, 0.0013]);
      else body.push([Math.cos(a) * R, Math.sin(a) * R]);
    }
    body.push([0.0128, NECK_Y + 0.0012], [0.0122, NECK_Y + 0.0035], [0, NECK_Y + 0.0035]);
    // the M213 fuze body: threaded skirt, the lug band, striker housing, cap
    const thread = LEAN ? [] : [[0.0108, 0.0326], [0.0101, 0.0330], [0.0108, 0.0335], [0.0101, 0.0340], [0.0108, 0.0345], [0.0101, 0.0350]];
    const fuze = [[0, NECK_Y], [0.0108, NECK_Y]].concat(thread, [[0.0108, 0.036], [0.0118, 0.037], [0.0118, 0.043],
      [0.0098, 0.0445], [0.0092, 0.052], [0.0078, 0.0555], [0.0050, TOP_Y], [0, TOP_Y]]);
    // the lever, a side outline in the XY plane (x out from the fuze axis):
    // over the top, down past the lug, then hugging the body down its side
    const outer = [[-0.004, TOP_Y + 0.0006], [0.0085, TOP_Y + 0.0006], [0.0135, 0.052], [0.0150, 0.043]];
    const inner = [[-0.004, TOP_Y - 0.0010], [0.0078, TOP_Y - 0.0010], [0.0120, 0.0515], [0.0134, 0.043]];
    const NL = LEAN ? 5 : 12;
    for (let i = 0; i <= NL; i++) {
      const a = 1.10 - (1.10 + 0.42) * (i / NL);           // from 63 deg above the equator to 24 below
      outer.push([Math.cos(a) * (LEVER_R + 0.0016), Math.sin(a) * (LEVER_R + 0.0016)]);
      inner.push([Math.cos(a) * LEVER_R, Math.sin(a) * LEVER_R]);
    }
    const lever = new T.Shape();
    const pts = outer.concat(inner.reverse());
    lever.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) lever.lineTo(pts[i][0], pts[i][1]);
    lever.closePath();
    let leverGeo = new T.ExtrudeGeometry(lever, { depth: 0.012, bevelEnabled: !LEAN, bevelThickness: 0.0006, bevelSize: 0.0005, bevelSegments: 1, curveSegments: 2 });
    leverGeo.translate(0, 0, -0.006);
    leverGeo.computeVertexNormals();
    // the lever's two folded edges, a rib up its middle and the ears the pin goes through
    if (!LEAN) {
      const strip = function (lift, w, z, i0, i1) {
        const o = outer.slice(i0, i1), q = new T.Shape(), up = o.map(function (p) { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] + p[0] / l * lift, p[1] + p[1] / l * lift]; }).concat(o.slice().reverse());
        up.forEach(function (p, i) { if (i) q.lineTo(p[0], p[1]); else q.moveTo(p[0], p[1]); }); q.closePath();
        const e = new T.ExtrudeGeometry(q, { depth: w, bevelEnabled: false }); e.translate(0, 0, z - w / 2); return e;
      };
      const ear = function (z) { const e = new T.BoxGeometry(0.010, 0.0095, 0.0009); e.translate(0.0065, 0.0500, z); return e.toNonIndexed(); };
      const all = [leverGeo, strip(0.0011, 0.0010, 0.0060, 3, outer.length), strip(0.0011, 0.0010, -0.0060, 3, outer.length), strip(0.0008, 0.0032, 0, 5, outer.length - 2), ear(0.0108), ear(-0.0108)];
      const P = [], N = [], U = []; for (const e of all) { P.push.apply(P, e.attributes.position.array); N.push.apply(N, e.attributes.normal.array); U.push.apply(U, e.attributes.uv.array); }
      leverGeo = new T.BufferGeometry(); leverGeo.setAttribute("position", new T.Float32BufferAttribute(P, 3)); leverGeo.setAttribute("normal", new T.Float32BufferAttribute(N, 3)); leverGeo.setAttribute("uv", new T.Float32BufferAttribute(U, 2));
    }
    A = {
      geo: {
        body: new T.LatheGeometry(body.map(V), LEAN ? 12 : 26),
        fuze: new T.LatheGeometry(fuze.map(V), LEAN ? 8 : 18),
        lever: leverGeo,
        lug: new T.BoxGeometry(0.004, 0.006, 0.016),            // the fuze lug under the lever's hook
        pin: new T.CylinderGeometry(0.0009, 0.0009, 0.030, LEAN ? 3 : 6),  // the split pin across the fuze
        ring: new T.TorusGeometry(0.0115, 0.0013, LEAN ? 3 : 7, LEAN ? 10 : 24),
        clip: new T.TorusGeometry(0.0122, 0.0008, LEAN ? 3 : 5, LEAN ? 8 : 20),
      },
      mat: {
        body: new T.MeshPhongMaterial({ color: 0x3a4430, shininess: 18, specular: 0x2a3024 }),   // OD over steel
        mark: LEAN ? null : stencil(T),
        fuze: new T.MeshPhongMaterial({ color: 0x6b7178, shininess: 40, specular: 0x777d84 }),   // bare fuze steel
        lever: new T.MeshPhongMaterial({ color: 0x565c52, shininess: 30, specular: 0x555a50 }),
        ring: new T.MeshPhongMaterial({ color: 0xb49a52, shininess: 60, specular: 0x9a8a60 }),   // brass-plated pin + ring
      },
    };
    Object.keys(A.geo).forEach((k) => { A.geo[k]._shared = true; });
    // the yellow stencil: a patch of the body's own ball, a hair proud, on the side away from the lever
    if (A.mat.mark) A.geo.mark = new T.SphereGeometry(R + 0.0002, 14, 6, -0.95, 1.9, 1.22, 0.62);
    else delete A.mat.mark;
    Object.keys(A.geo).forEach((k) => { A.geo[k]._shared = true; });
    Object.keys(A.mat).forEach((k) => { A.mat[k]._shared = true; });
    return A;
  }

  function mesh(T, parent, geo, mat, x, y, z, rx, ry, rz) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  CBZ.grenadeMesh = function (THREE) {
    const T = THREE || window.THREE;
    const a = assets(T), G = a.geo, M = a.mat;
    const g = new T.Group();
    g.name = "m67";

    mesh(T, g, G.body, M.body);
    if (G.mark) { const m = mesh(T, g, G.mark, M.mark); m.castShadow = false; }
    mesh(T, g, G.fuze, M.fuze);
    mesh(T, g, G.lug, M.fuze, 0.0122, 0.040, 0);
    g.userData.lever = mesh(T, g, G.lever, M.lever);      // (it flies off as the hand lets go: city/throwns.js)
    // the wire safety clip round the fuze collar (it stays when the pin goes)
    mesh(T, g, G.clip, M.fuze, 0, NECK_Y + 0.0045, 0, Math.PI / 2, 0, 0);

    // pin + ring, one group: the pin runs across the fuze (along Z) through
    // the lever's ears; the ring hangs off its -Z end, standing in the YZ plane
    const ring = new T.Group();
    ring.name = "m67:pin";
    mesh(T, ring, G.pin, M.ring, 0.006, 0.047, -0.003, Math.PI / 2, 0, 0);
    mesh(T, ring, G.ring, M.ring, 0.006, 0.047, -0.0285, 0, Math.PI / 2, 0);
    g.add(ring);
    g.userData.ring = ring;   // the held frag drops it when you pull the pin (systems/helditems.js)

    /* THE ANCHORS (contract: weapons/appearances/sidearm.js, "ANCHOR
       CONTRACT"), inline plain THREE (a page may load this without the
       appearances index). Metres: k = 1.
         grip     the body's centre, where the fist closes (+Y up the fuze)
         trigger  the lever where the palm holds it down, mid-body on +X
         charge   the pull ring (what the other hand yanks)             */
    const q = () => new T.Quaternion();
    const la = 0.25;   // lever point: 14 deg above the equator
    g.userData.anchors = {
      k: 1,
      grip: { pos: new T.Vector3(0, 0, 0), quat: q(), rake: 0 },
      trigger: { pos: new T.Vector3(Math.cos(la) * (LEVER_R + 0.0008), Math.sin(la) * (LEVER_R + 0.0008), 0), quat: q() },
      support: null, muzzle: null, mag: null, stock: null, bolt: null,
      charge: { pos: new T.Vector3(0.006, 0.047 - 0.0115, -0.0285), quat: q() },
      sight: null, lens: null, optic: { type: "none", mag: 1 },
    };

    // REAL-DIMENSION SIZING (weapons/weapon-scale.js): the model is authored
    // in real metres; weaponRealScale measures this factory and applies the
    // thrown READ boost. Guard-called so a build without the scale module
    // throws a real-size frag.
    if (CBZ.grenadeRealScale) {
      const s = CBZ.grenadeRealScale();
      if (s > 0) g.scale.setScalar(s);
    }
    return g;
  };

  /* THE SMOKE CAN, the grenade's tall sister: a pressed steel can 60 mm across and
     118 to the shoulder, crimped at both ends, the same fuze and lever on it; its top and a
     band round it are painted the colour of its smoke. Same axes, same userData (ring, lever). */
  const CAN = {};
  const PAINT = { white: 0xe4e4de, red: 0xb3261c, yellow: 0xd9b320, green: 0x2f8a3a, violet: 0x6b3a94, blue: 0x2a56a8, orange: 0xd8671c };
  CBZ.smokeCanMesh = function (THREE, colour) {
    const T = THREE || window.THREE, a = assets(T), G = a.geo, M = a.mat, V = (p) => new T.Vector2(p[0], p[1]);
    if (!CAN.body) {
      CAN.body = new T.LatheGeometry([[0, -0.066], [0.027, -0.066], [0.0305, -0.064], [0.0315, -0.061], [0.0300, -0.059], [0.0300, 0.049], [0.0315, 0.051], [0.0315, 0.053], [0.0300, 0.055]].map(V), LEAN ? 12 : 24);
      CAN.top = new T.LatheGeometry([[0.0300, 0.055], [0.0285, 0.0535], [0.022, 0.0535], [0.0135, 0.056], [0.0128, 0.060], [0, 0.060]].map(V), LEAN ? 12 : 24);
      CAN.band = new T.CylinderGeometry(0.0304, 0.0304, 0.017, LEAN ? 12 : 24, 1, true); CAN.hole = new T.CircleGeometry(0.0026, 8);
      CAN.dark = new T.MeshLambertMaterial({ color: 0x14130f }); for (const k in CAN) CAN[k]._shared = true; CAN.paint = {};
    }
    const c = PAINT[colour] ? colour : "white"; if (!CAN.paint[c]) { CAN.paint[c] = new T.MeshPhongMaterial({ color: PAINT[c], shininess: 22, specular: 0x222222 }); CAN.paint[c]._shared = true; }
    const g = new T.Group(), up = 0.0275; g.name = "smokecan";
    mesh(T, g, CAN.body, M.body); mesh(T, g, CAN.top, CAN.paint[c]); mesh(T, g, CAN.band, CAN.paint[c], 0, 0.012, 0);
    for (let i = 0; i < 4; i++) { const t = i * 1.571 + 0.785; mesh(T, g, CAN.hole, CAN.dark, Math.sin(t) * 0.0245, 0.0539, Math.cos(t) * 0.0245, -Math.PI / 2, 0, 0); }
    mesh(T, g, G.fuze, M.fuze, 0, up, 0); mesh(T, g, G.lug, M.fuze, 0.0122, 0.040 + up, 0); g.userData.lever = mesh(T, g, G.lever, M.lever, 0, up, 0);
    const ring = new T.Group(); mesh(T, ring, G.pin, M.ring, 0.006, 0.047, -0.003, Math.PI / 2, 0, 0); mesh(T, ring, G.ring, M.ring, 0.006, 0.047, -0.0285, 0, Math.PI / 2, 0); ring.position.y = up; g.add(ring); g.userData.ring = ring;
    if (CBZ.grenadeRealScale) { const s = CBZ.grenadeRealScale(); if (s > 0) g.scale.setScalar(s); }
    return g;
  };
})();
