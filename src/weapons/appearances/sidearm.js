/* ============================================================
   weapons/appearances/sidearm.js — the 9mm (Glock 17) + CBZ.gunKit.

   THE GUN: a polymer-frame striker pistol. What makes it read as a Glock
   and not a brick: a narrow flat-topped slide with chamfered edges and a
   tapered nose, rear cocking serrations, the square-fronted trigger guard
   with a real hole in it, a 22-degree raked grip with finger grooves and
   the beavertail tang, a white-dot front sight and a U-notch rear.
   Proportions are the real ones (186 mm slide, 25 mm wide) at 2.25x.

   THE KIT (CBZ.gunKit): every gun-game appearance builds from it, and it
   lives here because every page that loads any appearance loads this file
   first. Side profiles are ExtrudeGeometry cut across the gun's width, so
   one mesh carries a whole silhouette (a stock, a frame with its trigger
   guard hole, a curved magazine) with chamfered edges that catch light.
   Geometries are cached module-wide and marked _shared; finishes are cached
   on the CALLER's material table (fpsmode flips flags on its own table, so
   an NPC's gun never shares a material object with the viewmodel).

   THE HAND: the firing hand is part of the model (systems/fphands.js's one
   hand, closed on the grip) on mat.skin, which fpsmode tints to the
   player's skin and which the gun room and weapon-scale skip. fpsmode grows
   the forearm out of its wrist and puts the off hand on userData.grips.

   THIS FILE IS THE APPEARANCES INDEX: it loads first on every page, so the
   contract every weapons/appearances/* model (and every held item: the
   flashlight, the charge + detonator, the grenade, the shank) honours is
   written here.

   ANCHOR CONTRACT — model.userData.anchors
   Every appearance names the points a hand, an eye or a solver needs, in the
   MODEL'S OWN LOCAL SPACE and units (the same space as userData.muzzle; the
   consumer's scale/rotation of the model applies on top). Axes: -Z toward
   the muzzle, +Y up, +X the gun's right. Every point is { pos: Vector3,
   quat: Quaternion } plus the extra fields listed; an absent part is null.

     k        model units per REAL metre as authored (Glock 2.25, Deagle
              2.4 ...). Real-metre fields (eyeRelief) times k = model units.
     grip     the firing hand's CENTRE on the grip (palm-mid, on the grip
              axis, a palm below its top). quat: +Y up the grip axis (raked
              forward-up), -Z out through the front strap where the fingers
              close, +X the gun's right. `rake` (rad) rides along.
     trigger  the face of the trigger blade the index pad presses. quat:
              the gun frame (-Z forward; the pull is +Z).
     support  the part the off hand holds, with `kind`: "guard" handguard,
              "pump" (moves with the pump), "vgrip" vertical foregrip (quat
              +Y up its axis, like grip), "tube" launcher tube, "cup" (a
              pistol: the off hand cups the firing fist, pos on the left
              grip panel), "frame" (a mag-in-grip SMG: the receiver front).
              `len` = the length of holdable surface along the bore.
     muzzle   the bore's exit (== userData.muzzle). quat: -Z the shot's way.
     mag      the magazine BODY centre; `well` = the mouth it seats into.
              quat: +Y from the body up into the well (insertion reversed).
     stock    the centre of the butt plate face that goes in the shoulder;
              `folded` true when it is drawn folded. null on a pistol.
     bolt     a bolt gun's bolt knob (the hand that works it). null if none.
     charge   the charging handle / slide serrations / cocking knob.
     sight    the EYE point for aiming: behind `rear` along the sight line
              by eyeRelief (real metres) x k. quat: a camera frame, looking
              down -Z along rear -> front, +Y up. `rear`/`front` ride along
              (irons: rear notch/aperture + front post tip; optics: ocular
              lens + objective / window centres).
     lens     scoped/dot optics only: the ocular lens (rear window) centre,
              `radius`, quat facing the eye (+Z toward it). null on irons.
     optic    { type: "iron"|"reddot"|"holo"|"scope"|"none", mag }.

   An optic group carries its own record (userData.opticAnchors, built by
   CBZ.gunAnchors.optic) in ITS local space; the gun's sight/lens/optic come
   from its "_baseOptic" child when there is one. A gunsmith optic
   (weapons/optics.js createWeaponOptic) stamps its own, and
   CBZ.gunAnchors.activeSight(model) returns the sight in use NOW (the fitted
   one if visible, else the factory one). CBZ.gunAnchors.world(model, name,
   outPos, outQuat) resolves any anchor to world space.
   Authoring: K.anchors(g, spec) at the end of a builder (spec fields as
   above, points as [x, y, z]); K.opticAnchors(group, {...}) on an optic.
   tools/gun-anchors-check.mjs proves every appearance carries them and that
   each lies on or inside the drawn mesh (the eye point excepted: it is
   behind the gun, and the check instead proves its line clears the sights).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  CBZ.weaponAppearance = CBZ.weaponAppearance || {};

  /* ---------------------------------------------------------- the kit */
  const GEO = new Map();
  function cachedGeo(key, make) {
    let g = GEO.get(key);
    if (!g) { g = make(); g._shared = true; GEO.set(key, g); }
    return g;
  }

  /* THE SURFACES. Steel, wood and moulded plastic differ in more than colour:
     each finish may name one of these small grey prints, which multiplies its
     colour. One canvas each for the whole game. A print is laid in model units
     along the gun (kitUV below), so grain runs down a stock and the stippling
     is the same size on every grip. `per` = model units one print covers,
     [along, across]; `mean` = its average, for a bake that keeps colours only
     (city/itemassets.js). No canvas (node): plain colours. */
  const PRINT = {
    grain: { w: 256, h: 64, per: [0.62, 0.15], mean: 0.74, draw: function (g, w, h, r) {
      g.fillStyle = "#d2d2d2"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) {                                   // the figure: long lines that wander together
        const y0 = r() * h, k = r(), dark = r() < 0.72;
        g.strokeStyle = dark ? "rgba(0,0,0," + (0.10 + k * 0.30) + ")" : "rgba(255,255,255," + (0.12 + k * 0.22) + ")"; g.lineWidth = 0.5 + r() * (dark ? 1.5 : 2.2);
        for (const o of [-h, 0, h]) { g.beginPath(); for (let x = 0; x <= w; x += 8) { const a = x / w * Math.PI * 2, y = y0 + o + Math.sin(a) * 3.4 + Math.sin(a * 2 + 1.3) * 1.7 + Math.sin(a * 3 + y0) * 0.5; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
      }
      for (let i = 0; i < 150; i++) { g.fillStyle = "rgba(0,0,0," + (0.16 + r() * 0.24) + ")"; g.fillRect(r() * w, r() * h, 3 + r() * 11, 0.8); }     // pores
    } },
    stipple: { w: 64, h: 64, per: [0.064, 0.064], mean: 0.80, draw: function (g, w, h, r) {
      g.fillStyle = "#d2d2d2"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 520; i++) { const X = Math.floor(r() * w), Y = Math.floor(r() * h); g.fillStyle = "rgba(255,255,255,0.36)"; g.fillRect(X, Y, 1, 1); g.fillStyle = "rgba(0,0,0,0.17)"; g.fillRect((X + 1) % w, (Y + 1) % h, 2, 1); }
    } },
    checker: { w: 64, h: 64, per: [0.052, 0.052], mean: 0.72, draw: function (g, w, h) {
      g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, w, h); g.lineWidth = 3.2; g.strokeStyle = "rgba(0,0,0,0.62)";
      for (let i = -w; i <= w * 2; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
    } },
    phosphate: { w: 64, h: 64, per: [0.11, 0.11], mean: 0.86, draw: function (g, w, h, r) {
      g.fillStyle = "#dcdcdc"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(0,0,0,0.13)" : "rgba(255,255,255,0.22)"; g.fillRect(r() * w, r() * h, 1.4, 1.4); }
    } },
    brushed: { w: 128, h: 64, per: [0.30, 0.085], mean: 0.84, draw: function (g, w, h, r) {
      g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, l = 20 + r() * 80; g.fillStyle = r() < 0.55 ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.24)"; for (const o of [-w, 0]) g.fillRect(x + o, y, l, 0.7); }
    } },
    scale: { w: 64, h: 64, per: [0.16, 0.16], mean: 0.75, draw: function (g, w, h, r) {                                 // steel as it came off the forge
      g.fillStyle = "#c4c4c4"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { const x = r() * w, y = r() * h, q = 2 + r() * 6; g.fillStyle = r() < 0.6 ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.07)"; for (const a of [-w, 0]) for (const b of [-h, 0]) { g.beginPath(); g.ellipse(x + a + 8, y + b + 8, q, q * 0.7, r() * 3, 0, 7); g.fill(); } }
      for (let i = 0; i < 240; i++) { g.fillStyle = "rgba(0,0,0,0.13)"; g.fillRect(r() * w, r() * h, 1.2, 1.2); }
    } },
    wound: { w: 32, h: 32, per: [0.030, 0.12], mean: 0.76, draw: function (g, w, h) {                                    // tape or cord wound round a handle
      g.fillStyle = "#dedede"; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(0, 0, 4, h); g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(4, 0, 5, h); g.fillStyle = "rgba(255,255,255,0.5)"; g.fillRect(17, 0, 7, h);
    } },
    diamond: { w: 64, h: 64, per: [0.052, 0.054], mean: 0.42, draw: function (g, w, h) {                                 // cord crossed over ray skin
      g.fillStyle = "#2c2c2c"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(255,255,255,0.13)"; g.lineWidth = 2; for (let i = -w; i < w * 2; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); }
      for (const y of [0, h]) for (const x of [32]) { g.fillStyle = "#f4f4f4"; g.beginPath(); g.moveTo(x - 17, y); g.lineTo(x, y - 14); g.lineTo(x + 17, y); g.lineTo(x, y + 14); g.closePath(); g.fill(); }
    } },
  };
  const prints = {};
  function printOf(THREE, name) {
    if (prints[name] !== undefined) return prints[name];
    const P = PRINT[name], cv = typeof document !== "undefined" && document.createElement ? document.createElement("canvas") : null, g = cv && cv.getContext && cv.getContext("2d");
    if (!P || !g) return (prints[name] = null);
    cv.width = P.w; cv.height = P.h; cv._cbzKeepSize = true;
    let q = 48271; P.draw(g, P.w, P.h, function () { q = (q * 16807) % 2147483647; return q / 2147483647; });
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / P.per[0], 1 / P.per[1]); t.anisotropy = 4; t._shared = true; t._mean = P.mean;
    return (prints[name] = t);
  }

  // name → [color, shininess (0 = Lambert), specular, emissive, print]
  const FINISH = {
    parker: [0x2e3237, 14, 0x2c3136, 0, "phosphate"],   // parkerized receiver steel
    blued: [0x1f2226, 38, 0x4a5159, 0, "brushed"],      // slides, bolts, barrels
    polymer: [0x26282b, 0, 0, 0, "stipple"],            // black injection-moulded furniture
    rubber: [0x17181a, 0, 0, 0, "stipple"],             // butt pads, grip panels
    checkered: [0x1c1d1f, 0, 0, 0, "checker"],          // a moulded grip panel, cut in diamonds
    edge: [0x8d969f, 48, 0x6a7078],                     // worn steel on high edges
    akWood: [0x9c4719, 16, 0x3e2010, 0, "grain"],       // Soviet laminate, reddish lacquer
    walnut: [0x74482a, 14, 0x2c1a0c, 0, "grain"],       // shotgun walnut
    odStock: [0x565b46, 0, 0, 0, "stipple"],            // M24 synthetic, olive drab
    stainless: [0x90969c, 60, 0x9a9fa6, 0, "brushed"],  // Desert Eagle brushed stainless
    forged: [0x4a5057, 20, 0x3c434a, 0, "scale"],       // tool heads, spines: hammered and left dark
    honed: [0xc3cad1, 80, 0xbfc8d0, 0, "brushed"],      // a ground edge, a polished blade
    hickory: [0xa67843, 8, 0x2a2014, 0, "grain"],       // tool handles
    ash: [0xb58448, 22, 0x4a3a24, 0, "grain"],          // a lacquered bat
    leather: [0x4a2f1d, 6, 0x1c120a, 0, "wound"],       // wound leather
    tape: [0x1d1e20, 10, 0x222426, 0, "wound"],         // friction tape
    cord: [0xd9d2c0, 0, 0, 0, "diamond"],               // a katana's handle: black cord over white ray skin
    iron: [0x2b2a29, 26, 0x4a4641, 0, "scale"],         // a sword guard
    brass: [0xb8903c, 60, 0xd8b868, 0, "brushed"],      // fittings
    rpgWood: [0x8a4a20, 18, 0x3a2010, 0, "grain"],     // the launcher's varnished heat shields
    bakelite: [0x2a1712, 26, 0x4a2c22, 0, "stipple"],   // pressed brown-black plastic grips
    paintRed: [0x9c2420, 30, 0x4a2a28, 0, "scale"],     // enamel on a crowbar
    whiteDot: [0xe8e6dc, 0, 0, 0x222222],  // sight dots
    redDot: [0xff2a1e, 0, 0, 0xff2a1e],    // reflex dot / emitter
    lens: [0x1d2a33, 80, 0x8fb4cc],        // dark coated glass
    royalBlue: [0x131c30, 70, 0x6f86b8],   // Colt Royal Blue (Python)
    walnutCheck: [0x2e1b0e, 0, 0, 0, "checker"],      // cut checkering between the diamonds
    redInsert: [0xd01e14, 0, 0, 0x3a0604], // red ramp-sight insert
    caseBrass: [0xc99a3e, 40, 0x7a5a20],   // cartridge case heads
    mglTan: [0x7a6d4e, 0, 0, 0],           // MGL flat dark earth polymer
    stippleTan: [0x6a5f44, 0, 0, 0, "stipple"],       // the same polymer, moulded rough for the hand
    taserYellow: [0xf0c418, 0, 0, 0x2a1c00], // X26 safety-yellow polymer
    cartGrey: [0x3a3d40, 6, 0x222428],     // TASER cartridge housing
  };
  function finish(ctx, name) {
    const key = "gk_" + name, mat = ctx.mat;
    if (mat[key]) return mat[key];
    const f = FINISH[name], THREE = ctx.THREE, map = f[4] ? printOf(THREE, f[4]) : null;
    const m = f[1] > 0
      ? new THREE.MeshPhongMaterial({ color: f[0], shininess: f[1], specular: f[2] })
      : new THREE.MeshLambertMaterial({ color: f[0], emissive: f[3] || 0 });
    if (map) m.map = map;
    m._shared = true;
    mat[key] = m;
    return m;
  }

  function pathOf(THREE, Ctor, pts) {
    const p = new Ctor();
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
    p.closePath();
    return p;
  }

  /* EVERY FACE'S PRINT, in model units: u runs along the gun (or up a part
     that stands), v across. Reads a cut profile's faces off their normals and
     a turned part's off its angle. */
  function flatUV(g, up) {
    const P = g.attributes.position, N = g.attributes.normal, uv = new Float32Array(P.count * 2);
    for (let t = 0; t < P.count; t += 3) {
      let nx = 0, ny = 0, nz = 0; for (let k = 0; k < 3; k++) { nx += N.getX(t + k); ny += N.getY(t + k); nz += N.getZ(t + k); }
      nx = Math.abs(nx); ny = Math.abs(ny); nz = Math.abs(nz);
      for (let k = 0; k < 3; k++) { const i = t + k; uv[i * 2] = nz > nx && nz > ny ? P.getX(i) : -P.getZ(i); uv[i * 2 + 1] = nx >= ny || nz > ny ? P.getY(i) : P.getX(i); }
    }
    if (up) for (let i = 0; i < uv.length; i += 2) { const u = uv[i]; uv[i] = uv[i + 1]; uv[i + 1] = u; }
    g.setAttribute("uv", new g.attributes.position.constructor(uv, 2));
  }
  function roundUV(g, r, along) {
    const P = g.attributes.position, U = g.attributes.uv; if (!U) return;
    for (let i = 0; i < P.count; i++) U.setXY(i, along === "y" ? P.getY(i) : -P.getZ(i), U.getX(i) * Math.PI * 2 * r);
  }
  /* A BEVEL THAT READS AS A ROUNDED EDGE, on the triangles that are there:
     each corner takes the normals of the faces that meet in it within 52
     degrees, the larger counting for more. A flat stays flat, the chamfer
     beside it turns from one flat to the next, a curved outline is a curve. */
  function softNormals(g) {
    const P = g.attributes.position, n = P.count, F = new Float32Array(n), N = new Float32Array(n), at = new Map(), out = new Float32Array(n * 3);
    for (let t = 0; t < n; t += 3) {
      const ax = P.getX(t), ay = P.getY(t), az = P.getZ(t), bx = P.getX(t + 1) - ax, by = P.getY(t + 1) - ay, bz = P.getZ(t + 1) - az, cx = P.getX(t + 2) - ax, cy = P.getY(t + 2) - ay, cz = P.getZ(t + 2) - az;
      N[t] = by * cz - bz * cy; N[t + 1] = bz * cx - bx * cz; N[t + 2] = bx * cy - by * cx;
      const l = Math.hypot(N[t], N[t + 1], N[t + 2]) || 1; F[t] = l; N[t] /= l; N[t + 1] /= l; N[t + 2] /= l;
      for (let k = 0; k < 3; k++) { const i = t + k, q = Math.round(P.getX(i) * 2e4) + "," + Math.round(P.getY(i) * 2e4) + "," + Math.round(P.getZ(i) * 2e4); let L = at.get(q); if (!L) at.set(q, L = []); L.push(i); }
    }
    at.forEach(function (L) {
      for (const i of L) {
        const a = i - i % 3; let x = 0, y = 0, z = 0;
        for (const j of L) { const b = j - j % 3; if (N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2] < 0.61) continue; x += N[b] * F[b]; y += N[b + 1] * F[b]; z += N[b + 2] * F[b]; }
        const l = Math.hypot(x, y, z) || 1; out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
      }
    });
    g.setAttribute("normal", new P.constructor(out, 3));
  }

  // Mesh through the CALLER's helper (so its shadow/geometry/display policy
  // applies), then swap in the cached geometry. ctx.box builds a throwaway
  // unit box; in the display ctx it may return null.
  function place(ctx, parent, geo, material, x, y, z, rx, ry, rz) {
    const m = ctx.box(parent, 1, 1, 1, material, x, y, z, rx, ry, rz);
    if (m) m.geometry = geo;
    return m;
  }

  /* Side profile extruded across the gun. Points are [forward, up] in model
     units, forward = -z (toward the muzzle). `shapes` may hold several
     outlines (serration ribs), `holes` cuts windows (trigger guards). axis
     "z" instead extrudes a FRONT profile ([x, y]) along the barrel. o.warp(v)
     moves each finished corner (model space): a wedge, a taper.
     o.plus: more cut plates in the same mesh, [[outline(s), width, bevel, x],
     ...] (ribs pressed into a magazine). o.upright: the print runs up the
     part instead of along it (a grip's grain). */
  function prof(ctx, parent, key, outlines, width, material, o) {
    o = o || {};
    const THREE = ctx.THREE, bevel = o.bevel == null ? 0.004 : o.bevel;
    const geo = cachedGeo("prof:" + key, function () {
      const list = Array.isArray(outlines[0][0]) ? outlines : [outlines];
      const plate = function (list, width, bevel, holes, x) {
        const shapes = list.map(function (pts, i) {
          const s = pathOf(THREE, THREE.Shape, pts);
          if (i === 0 && holes) holes.forEach(function (h) { s.holes.push(pathOf(THREE, THREE.Path, h)); });
          return s;
        });
        const depth = Math.max(0.001, width - 2 * bevel);
        const e = new THREE.ExtrudeGeometry(shapes, {
          depth: depth, steps: 1, bevelEnabled: bevel > 0,
          bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4,
        });
        e.translate(0, 0, -depth / 2 + (x || 0));
        return e;
      };
      let g = plate(list, width, bevel, o.holes, 0);
      if (o.plus) {
        const all = [g].concat(o.plus.map(function (q) { return plate(Array.isArray(q[0][0][0]) ? q[0] : [q[0]], q[1], q[2] || 0, null, q[3]); }));
        const P = new Float32Array(all.reduce(function (n, e) { return n + e.attributes.position.array.length; }, 0)); let at = 0;
        for (const e of all) { P.set(e.attributes.position.array, at); at += e.attributes.position.array.length; e.dispose(); }
        g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      }
      if (o.axis !== "z") g.rotateY(Math.PI / 2);   // shape x → -z (forward), extrusion → x
      else g.rotateY(Math.PI);                      // front profile: extrude toward the muzzle
      if (o.warp) { const P = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); o.warp(v); P.setXYZ(i, v.x, v.y, v.z); } }
      softNormals(g); flatUV(g, o.upright);
      // the exact shape rides the geometry: a first-person thumb closes on
      // the drawn frame, not on its bounding box (fphands.solidsOf)
      g.userData.profile = { list: list, holes: o.holes || null, width: width, bevel: bevel, axis: o.axis === "z" ? "z" : "x" };
      return g;
    });
    return place(ctx, parent, geo, material, o.x, o.y, o.z, o.rx, o.ry, o.rz);
  }

  // cylinder along the barrel (z) — tapered and faceted as asked
  function tube(ctx, parent, rFront, rBack, len, segs, material, x, y, z) {
    const THREE = ctx.THREE;
    const geo = cachedGeo("tube:" + rFront + ":" + rBack + ":" + len + ":" + segs, function () {
      const g = new THREE.CylinderGeometry(rFront, rBack, len, segs || 12);
      g.rotateX(-Math.PI / 2);   // +y (top radius) → -z (front)
      roundUV(g, Math.max(rFront, rBack));
      return g;
    });
    return place(ctx, parent, geo, material, x, y, z);
  }

  /* A turned part along the barrel: `pts` are [radius, forward] pairs (forward
     = -z, model units) revolved about the bore axis. A barrel with its crown,
     a knurled nut, a scope tube with its bells, a grenade body — one mesh with
     a real profile instead of a stack of cylinders. `o.axis` "y" turns about
     +Y instead (a knob, a grenade standing up); o.phi limits the sweep. */
  function lathe(ctx, parent, key, pts, segs, material, x, y, z, o) {
    o = o || {};
    const THREE = ctx.THREE;
    const geo = cachedGeo("lathe:" + key, function () {
      const g = new THREE.LatheGeometry(pts.map(function (p) { return new THREE.Vector2(Math.max(0, p[0]), p[1]); }),
        segs || 16, o.phi0 || 0, o.phi || Math.PI * 2);
      if (o.axis !== "y") g.rotateX(-Math.PI / 2);   // +y (forward) -> -z
      g.computeVertexNormals();
      roundUV(g, pts.reduce(function (m, p) { return Math.max(m, p[0]); }, 0), o.axis);
      return g;
    });
    return place(ctx, parent, geo, material, x, y, z, o.rx, o.ry, o.rz);
  }

  /* A BENT BAR: a section carried along a path in the side view. `path` is
     [[forward, up, half width across, half height], ...]; `sides` 6 is hex
     stock, 10 and more round. Closed at both ends. */
  function bar(ctx, parent, key, path, sides, material, o) {
    o = o || {};
    const THREE = ctx.THREE;
    const geo = cachedGeo("bar:" + key, function () {
      const ring = path.map(function (p, i) {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, R = [];
        for (let k = 0; k < sides; k++) { const q = (k + 0.5) / sides * Math.PI * 2, w = Math.cos(q) * p[2], h = Math.sin(q) * p[3]; R.push([w, p[1] + tx * h, -(p[0] - ty * h)]); }
        return R;
      });
      const v = [], tri = function (a, b, c) { v.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); };
      for (let i = 0; i + 1 < ring.length; i++) for (let k = 0; k < sides; k++) { const n = (k + 1) % sides, A = ring[i], B = ring[i + 1]; tri(A[k], B[n], A[n]); tri(A[k], B[k], B[n]); }
      const F = ring[0], L = ring[ring.length - 1]; for (let k = 1; k + 1 < sides; k++) { tri(F[0], F[k], F[k + 1]); tri(L[0], L[k + 1], L[k]); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3));
      softNormals(g); flatUV(g);
      return g;
    });
    return place(ctx, parent, geo, material, o.x, o.y, o.z, o.rx, o.ry, o.rz);
  }

  /* A BLADE. `secs` run from the guard to the point: [forward, spine, grind
     line, edge, half thickness at the spine, at the grind line (same if left
     out)]. The flat and the ground strip meet in the grind line and are two
     meshes, `flat` and `honed`, so the edge is bright all along and nothing
     lies over anything. For a two-edged blade call it twice, the spine at the
     middle, the second time upside down. */
  function blade(ctx, parent, key, secs, flat, honed) {
    const THREE = ctx.THREE, make = function (part) {
      return cachedGeo("blade" + part + ":" + key, function () {
        const v = [], quad = function (a, b, c, d, s) { for (const q of s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) v.push(q[0], q[1], -q[2]); };
        const down = secs[0][3] < secs[0][1] ? 1 : -1;
        for (let i = 0; i + 1 < secs.length; i++) {
          const A = secs[i], B = secs[i + 1], wa = A[5] == null ? A[4] : A[5], wb = B[5] == null ? B[4] : B[5];
          for (const s of [-1, 1]) {
            if (part) quad([s * wa, A[2], A[0]], [s * 0.0002, A[3], A[0]], [s * 0.0002, B[3], B[0]], [s * wb, B[2], B[0]], -s * down);
            else quad([s * A[4], A[1], A[0]], [s * wa, A[2], A[0]], [s * wb, B[2], B[0]], [s * B[4], B[1], B[0]], -s * down);
          }
          if (!part) quad([-A[4], A[1], A[0]], [A[4], A[1], A[0]], [B[4], B[1], B[0]], [-B[4], B[1], B[0]], -down);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3));
        softNormals(g); flatUV(g);
        return g;
      });
    };
    place(ctx, parent, make(1), honed, 0, 0, 0);
    return place(ctx, parent, make(0), flat, 0, 0, 0);
  }

  /* SCREW AND PIN HEADS on both flanks, all of one gun's in one mesh. `list`
     is [[forward, up, radius, half width of the part there, slot], ...]; a
     slot is cut as a dark bar over the head. Phones leave them out. */
  const FINE = !CBZ.isMobileDevice;
  function heads(ctx, parent, key, list, material, dark) {
    if (!FINE) return null;
    const THREE = ctx.THREE, make = function (part) {
      return cachedGeo("heads" + part + ":" + key, function () {
        const v = [], N = 10;
        for (const q of list) for (const s of [-1, 1]) {
          const x0 = q[3] * s, x1 = (q[3] + 0.0022) * s, P = function (x, a, r) { return [x, q[1] + Math.sin(a) * r, -q[0] - Math.cos(a) * r]; }, tri = function (a, b, c) { if (s > 0) v.push.apply(v, a.concat(b, c)); else v.push.apply(v, a.concat(c, b)); };
          if (part) { if (!q[4]) continue; const w = q[2] * 0.17, l = q[2] * 0.86, c = Math.cos(q[4]), n = Math.sin(q[4]), X = x1 + 0.0004 * s, C = [[-l, -w], [l, -w], [l, w], [-l, w]].map(function (e) { return [X, q[1] + e[0] * n + e[1] * c, -q[0] - e[0] * c + e[1] * n]; }); tri(C[0], C[1], C[2]); tri(C[0], C[2], C[3]); continue; }
          for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2; tri([x1, q[1], -q[0]], P(x1, a, q[2] * 0.86), P(x1, b, q[2] * 0.86)); tri(P(x1, a, q[2] * 0.86), P(x0, a, q[2]), P(x0, b, q[2])); tri(P(x1, a, q[2] * 0.86), P(x0, b, q[2]), P(x1, b, q[2] * 0.86)); }
        }
        const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3)); g.computeVertexNormals(); flatUV(g);
        return g;
      });
    };
    if (list.some(function (q) { return q[4]; })) place(ctx, parent, make(1), dark || ctx.mat.black, 0, 0, 0);
    return place(ctx, parent, make(0), material, 0, 0, 0);
  }

  function arc(cx, cy, r, a0, a1, n) {
    const out = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return out;
  }

  /* A raked pistol-grip outline. (ff, fy) = top of the front strap, the grip
     runs `len` down and back at `rake` from vertical, `depth` front-to-back.
     swellF/swellB bulge the straps mid-height, `grooves` ripples the front. */
  function gripOutline(ff, fy, depth, len, rake, o) {
    o = o || {};
    const s = Math.sin(rake), c = Math.cos(rake), dx = -s, dy = -c, nx = c, ny = -s;
    const N = o.few ? 4 : 8, fr = [], bk = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const fo = (o.swellF || 0) * Math.sin(Math.PI * t) + (o.grooves ? 0.005 * Math.abs(Math.sin(Math.PI * o.grooves * t)) : 0);
      const bo = (o.swellB || 0) * Math.sin(Math.PI * t);
      fr.push([ff + dx * len * t + nx * fo, fy + dy * len * t + ny * fo]);
      bk.push([ff - nx * depth + dx * len * t - nx * bo, fy - ny * depth + dy * len * t - ny * bo]);
    }
    return fr.concat(bk.reverse());
  }

  // Picatinny rail side outline from f0 to f1: base [y0, y0+h], teeth to +t
  function railOutline(f0, f1, y0, h, t, pitch) {
    pitch = pitch || 0.018;
    const pts = [[f0, y0], [f1, y0], [f1, y0 + h]];
    for (let f = f1 - 0.004; f - pitch * 0.5 > f0 + 0.002; f -= pitch) {
      const a = f - pitch * 0.5;
      pts.push([f, y0 + h], [f, y0 + h + t], [a, y0 + h + t], [a, y0 + h]);
    }
    pts.push([f0, y0 + h]);
    return pts;
  }

  // ribbed round cross-section (handguards, heat shields): n ribs
  function ribbedRing(r, rIn, n) {
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? rIn : r;
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    return pts;
  }

  /* THE FIRING HAND, CLOSED ON THIS GUN'S GRIP. systems/fphands.js's one
     hand, GRASPED onto the grip that is actually modelled here instead of a
     fixed "pistol" pose (the old table pose buried the fingers in a fat grip
     and left them floating beside a thin one, and sized the hand per gun, so
     the same hand shrank 22% when you swapped a pistol for the shotgun).

       at      [y, z] of the top centre of the grip (model units)
       rake    grip angle back from vertical (radians)
       gripW   side-to-side width of the grip, gripD front-to-back depth
       trigger [y, z] of the trigger blade

     The hand is ONE size on every gun: GUN_K model units per real metre (the
     appearances are ~1.6-2.3x real; 2.0 is their middle), divided by the
     parent's own scale (the taser builds inside a 0.82 group). The palm lies
     flush on the right panel with the web as high as the tang allows, the
     index knuckle level with the trigger, three fingers close round the
     front strap until they touch it, the index finger's pad lands on the
     trigger's face and the thumb wraps the back strap and rides forward along
     the left flank. The hand's origin is the WRIST; it is flagged
     userData.fpGripHand and carries userData.foreLocal (the straight-wrist
     line) so fpsmode grows a forearm out of it that cannot kink the wrist. */
  const GUN_K = 2.0;
  function hand(ctx, parent, h) {
    // THE GRIP IS PART OF THE GUN even when no hand is drawn on it: a body
    // that holds this prop in third person (systems/gunhands.js CBZ.gunHold)
    // closes its OWN hand on exactly this grip, so the spec rides the model.
    if (parent && parent.userData) parent.userData.fireGrip = h;
    // a rack/shop display has no hand; a caller whose rig draws its own
    // hands (NPC props) passes ctx.noHand
    if (ctx.display || ctx.noHand || !ctx.mat.skin) return null;
    const FPH = CBZ.fpHands;
    if (!FPH || !FPH.fireGraspSpec) return null;
    const k = GUN_K / ((parent && parent.scale && parent.scale.x) || 1);
    // the recipe is fphands' (fireGraspSpec): a body holding this gun in third
    // person (actorweapons.js CBZ.gunHold) closes its hand by the same one
    const spec = FPH.fireGraspSpec(h, k);
    const hd = FPH.graspHand(parent, spec, ctx.mat.skin);
    hd.userData.fpGripHand = true;
    hd.userData.foreLocal = new ctx.THREE.Vector3(0, 0, 1);                // a straight wrist
    return hd;
  }

  /* ------------------------------------------------------ THE ANCHORS
     See "ANCHOR CONTRACT" at the top of this file. CBZ.gunAnchors is plain
     THREE (no ctx), so a held item built outside the kit (the flashlight,
     the charge, the grenade) can stamp the same record the same way. */
  const GA = CBZ.gunAnchors = CBZ.gunAnchors || {};
  const DEF_RELIEF = { iron: 0.08, reddot: 0.20, holo: 0.18, scope: 0.09, none: 0 };
  GA.NAMES = ["grip", "trigger", "support", "muzzle", "mag", "stock", "bolt", "charge", "sight", "lens"];
  function v3(THREE, a) {
    if (!a) return null;
    return a.isVector3 ? a.clone() : new THREE.Vector3(a[0] || 0, a[1] || 0, a[2] || 0);
  }
  // a frame whose -Z looks along `dir`, +Y as near `up` (default +Y) as it can be
  function lookQuat(THREE, dir, up) {
    const z = dir.clone().normalize().negate();
    const x = new THREE.Vector3().crossVectors(up || new THREE.Vector3(0, 1, 0), z);
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
    x.normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }
  GA.lookQuat = lookQuat;
  // +Y up a part raked back from vertical by `rake` (the kit's grip axis)
  function rakeQuat(THREE, rake) {
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -(rake || 0));
  }
  function pt(THREE, s) {
    if (s == null) return null;
    const isObj = !Array.isArray(s) && !s.isVector3;
    const o = { pos: v3(THREE, isObj ? s.pos : s) };
    o.quat = isObj && s.quat ? s.quat.clone()
      : isObj && s.dir ? lookQuat(THREE, v3(THREE, s.dir), s.up ? v3(THREE, s.up) : null)
      : rakeQuat(THREE, isObj ? s.rake : 0);
    if (isObj) for (const k in s) if (k !== "pos" && k !== "quat" && k !== "dir" && k !== "up") o[k] = s[k];
    if (o.well) o.well = v3(THREE, o.well);
    return o;
  }
  /* An optic's own anchors, in the OPTIC GROUP's local space:
       rear   ocular lens / rear window / rear aperture centre
       front  objective / front window / front post tip
       lensR  ocular lens radius (scopes, dots); omit for irons
       eyeRelief real metres from `rear` back to the eye
       k      model units per real metre the optic was drawn at
       type   "iron" | "reddot" | "holo" | "scope"   mag  true magnification
     Stamped on group.userData.opticAnchors (when a group is given) so a
     gunsmith scope that replaces a factory one carries its own. */
  GA.optic = function (THREE, group, o) {
    const rear = v3(THREE, o.rear), front = v3(THREE, o.front);
    const dir = front.clone().sub(rear).normalize();
    const relief = o.eyeRelief != null ? o.eyeRelief : (DEF_RELIEF[o.type] != null ? DEF_RELIEF[o.type] : 0.1);
    const k = o.k || 2.0;
    const q = lookQuat(THREE, dir);
    const rec = {
      optic: { type: o.type || "iron", mag: o.mag || 1 },
      sight: { pos: rear.clone().addScaledVector(dir, -relief * k), quat: q, eyeRelief: relief, rear: rear, front: front },
      lens: o.lensR ? { pos: rear.clone(), quat: q.clone(), radius: o.lensR } : null,
    };
    if (group) group.userData.opticAnchors = rec;
    return rec;
  };
  // an optic group's anchors carried into an ancestor's (the gun's) space
  GA.inParent = function (THREE, node, root, rec) {
    const M = new THREE.Matrix4();
    for (let o = node; o && o !== root; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
    const q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    M.decompose(p, q, sc);
    const tp = function (v) { return v.clone().applyMatrix4(M); };
    const out = { optic: Object.assign({}, rec.optic), sight: null, lens: null };
    if (rec.sight) out.sight = { pos: tp(rec.sight.pos), quat: q.clone().multiply(rec.sight.quat), eyeRelief: rec.sight.eyeRelief, rear: tp(rec.sight.rear), front: tp(rec.sight.front) };
    if (rec.lens) out.lens = { pos: tp(rec.lens.pos), quat: q.clone().multiply(rec.lens.quat), radius: rec.lens.radius * sc.x };
    return out;
  };
  /* Stamp model.userData.anchors from a spec (arrays [x,y,z] or Vector3s,
     all in the model's own units and space). See the contract up top. */
  GA.stamp = function (THREE, model, s) {
    const A = { k: s.k || 2.0 };
    A.grip = pt(THREE, s.grip);
    A.trigger = pt(THREE, s.trigger);
    A.support = pt(THREE, s.support);
    const mz = s.muzzle || model.userData.muzzle;
    A.muzzle = mz ? pt(THREE, mz) : null;
    A.mag = pt(THREE, s.mag);
    A.stock = pt(THREE, s.stock);
    A.bolt = pt(THREE, s.bolt);
    A.charge = pt(THREE, s.charge);
    A.optic = { type: (s.optic && s.optic.type) || (s.sight && s.sight.type) || "none", mag: (s.optic && s.optic.mag) || 1 };
    A.sight = null; A.lens = null;
    if (s.sight) {
      const r = GA.optic(THREE, null, Object.assign({ k: A.k, type: A.optic.type, mag: A.optic.mag }, s.sight));
      A.sight = r.sight; A.lens = r.lens; A.optic = r.optic;
    }
    const base = model.getObjectByName && model.getObjectByName("_baseOptic");
    if (base && base.userData.opticAnchors) {
      const r = GA.inParent(THREE, base, model, base.userData.opticAnchors);
      A.sight = r.sight; A.lens = r.lens; A.optic = r.optic;
    }
    model.userData.anchors = A;
    // systems/sights.js reads the scale here
    if (model.userData.unitsPerMetre == null) model.userData.unitsPerMetre = A.k;
    return A;
  };
  /* THE SIGHT IN USE NOW, in the model's space: a visible fitted optic
     (city/gunmods.js adds one through CBZ.createWeaponOptic and hides
     "_baseOptic") wins over the factory sight. -> { sight, lens, optic } */
  GA.activeSight = function (model) {
    const THREE = window.THREE, A = model && model.userData.anchors;
    let found = null;
    if (model && THREE) model.traverse(function (o) {
      if (found || o === model || !o.userData.opticAnchors || o.name === "_baseOptic") return;
      for (let p = o; p && p !== model; p = p.parent) if (!p.visible) return;
      found = o;
    });
    if (found) return GA.inParent(THREE, found, model, found.userData.opticAnchors);
    return A ? { sight: A.sight, lens: A.lens, optic: A.optic } : null;
  };
  // one anchor in world space, for a model placed anywhere (outs optional)
  GA.world = function (model, name, outPos, outQuat) {
    const A = model && model.userData.anchors, a = A && A[name];
    if (!a) return null;
    model.updateMatrixWorld(true);
    if (outPos) outPos.copy(a.pos).applyMatrix4(model.matrixWorld);
    if (outQuat) { model.getWorldQuaternion(outQuat); outQuat.multiply(a.quat); }
    return a;
  };

  /* THE BAKE. A gun is 20-40 parts so it can read as a real gun up close;
     an NPC's gun or a racked one never needs them as separate draw calls.
     In a no-hand / display context (actorweapons' NPC props, the armory
     rack) every static part that is a DIRECT child of the model, unnamed,
     unflagged and opaque, plain or in one of the kit's prints, is merged into ONE mesh per material.
     Anything that moves or is looked up stays a part: the pump, the bipod
     legs and every optic are groups, the bore is flagged. The merged
     geometry is cached by the parts' signature, so every cop's M4 shares
     one geometry per material. */
  const BAKED = new Map();
  function bake(THREE, model, skin) {
    const parts = [];
    for (let i = 0; i < model.children.length; i++) {
      const o = model.children[i];
      if (!o.isMesh || o.name || !o.visible || !o.geometry || !o.geometry.attributes.position || !o.geometry.attributes.normal) continue;
      let flagged = false;
      for (const key in o.userData) { flagged = true; break; }
      const m = o.material;
      if (flagged || !m || Array.isArray(m) || m.map && !(m.map._shared && o.geometry.attributes.uv) || m.transparent || m === skin) continue;
      o.updateMatrix();
      parts.push(o);
    }
    if (parts.length < 4) return 0;
    const sig = parts.map(function (o) {
      return o.geometry.uuid + "|" + o.material.uuid + "|" + o.matrix.elements.map(function (e) { return e.toFixed(5); }).join(",");
    }).join(";");
    let merged = BAKED.get(sig);
    if (!merged) {
      const byMat = new Map();
      parts.forEach(function (o) {
        if (!byMat.has(o.material)) byMat.set(o.material, []);
        byMat.get(o.material).push(o);
      });
      merged = [];
      byMat.forEach(function (list, material) {
        let n = 0;
        const geos = list.map(function (o) {
          const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
          n += g.attributes.position.count;
          return g;
        });
        const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = material.map ? new Float32Array(n * 2) : null;
        const v = new THREE.Vector3(), nm = new THREE.Matrix3();
        let at = 0;
        geos.forEach(function (g, gi) {
          const M = list[gi].matrix, pa = g.attributes.position, na = g.attributes.normal;
          nm.getNormalMatrix(M);
          for (let i = 0; i < pa.count; i++, at++) {
            v.fromBufferAttribute(pa, i).applyMatrix4(M); P[at * 3] = v.x; P[at * 3 + 1] = v.y; P[at * 3 + 2] = v.z;
            if (U) { U[at * 2] = g.attributes.uv.getX(i); U[at * 2 + 1] = g.attributes.uv.getY(i); }
            v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N[at * 3] = v.x; N[at * 3 + 1] = v.y; N[at * 3 + 2] = v.z;
          }
          if (g !== list[gi].geometry) g.dispose();
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
        geo.setAttribute("normal", new THREE.BufferAttribute(N, 3));
        if (U) geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
        geo.computeBoundingBox(); geo.computeBoundingSphere();
        geo._shared = true;
        merged.push({ geo: geo, material: material });
      });
      BAKED.set(sig, merged);
    }
    const cast = parts[0].castShadow, recv = parts[0].receiveShadow;
    parts.forEach(function (o) { model.remove(o); });
    merged.forEach(function (e) {
      const mesh = new THREE.Mesh(e.geo, e.material);
      mesh.castShadow = cast; mesh.receiveShadow = recv;
      model.add(mesh);
    });
    model.userData.bakedParts = parts.length;
    return parts.length;
  }
  GA.bake = bake;

  /* Shapes the guns share. trigger: a curved blade whose FRONT face sits at
     forward fFace, height y. gripCentre: the firing hand's centre, `t` down a
     K.grip outline's axis, mid-depth. panel: the field of a grip outline from
     step i0 to i1 down it, u0..u1 from front strap to back. strips: bands that
     follow a magazine, `us` [[u0, u1], ...] across it, between its two edges. */
  function triggerBlade(fFace, y, top) {
    return [[fFace - 0.009, top], [fFace - 0.001, top], [fFace, y + 0.010], [fFace + 0.001, y],
      [fFace + 0.004, y - 0.012], [fFace + 0.010, y - 0.020], [fFace + 0.006, y - 0.023],
      [fFace - 0.004, y - 0.013], [fFace - 0.008, y], [fFace - 0.010, y + 0.012]];
  }
  function gripCentre(ff, fy, depth, rake, t) {
    const s = Math.sin(rake), c = Math.cos(rake);
    return [0, fy + s * depth / 2 - c * t, -(ff - c * depth / 2 - s * t)];
  }
  const mixPt = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  function strips(front, back, us, i0, i1) {
    return us.map(function (u) {
      const a = [], b = []; for (let i = i0; i <= i1; i++) { a.push(mixPt(front[i], back[i], u[0])); b.push(mixPt(front[i], back[i], u[1])); }
      return a.concat(b.reverse());
    });
  }
  function panelOf(gp, i0, i1, u0, u1) {
    const n = gp.length / 2, F = gp.slice(0, n), B = gp.slice(n).reverse(), c = 0.10, o = strips(F, B, [[u0, u1]], i0, i1)[0], m = o.length / 2;
    // its four corners clipped
    const cut = function (i, j) { return mixPt(o[i], o[j], c); }, last = o.length - 1;
    return [cut(0, last), cut(0, 1)].concat(o.slice(1, m - 1), [cut(m - 1, m - 2), cut(m - 1, m), cut(m, m - 1), cut(m, m + 1)], o.slice(m + 1, last), [cut(last, last - 1), cut(last, 0)]);
  }

  /* plain: on a phone this gun's plates lose their rounded edges and its turned
     parts half their facets, on top of whatever the maker leaves behind K.fine. */
  CBZ.gunKit = function (ctx, plain) {
    plain = !!plain && !FINE;
    const few = function (n) { return plain ? Math.max(6, Math.round(n * 0.5)) : n; };
    const kit = {
      // stamps the anchors (the builder's last call), then bakes a no-hand /
      // display model's static parts (see THE BAKE)
      anchors: function (model, spec) {
        const A = GA.stamp(ctx.THREE, model, spec);
        if (ctx.noHand || ctx.display) bake(ctx.THREE, model, ctx.mat && ctx.mat.skin);
        return A;
      },
      opticAnchors: function (group, o) { return GA.optic(ctx.THREE, group, o); },
      fin: function (name) { return finish(ctx, name); },
      prof: function (parent, key, outlines, width, material, o) { return prof(ctx, parent, key, outlines, width, material, plain ? Object.assign({}, o, { bevel: 0 }) : o); },
      tube: function (parent, rF, rB, len, segs, material, x, y, z) { return tube(ctx, parent, rF, rB, len, few(segs), material, x, y, z); },
      lathe: function (parent, key, pts, segs, material, x, y, z, o) { return lathe(ctx, parent, key, pts, few(segs), material, x, y, z, o); },
      bar: function (parent, key, path, sides, material, o) { return bar(ctx, parent, key, path, sides, material, o); },
      blade: function (parent, key, secs, flat, honed) { return blade(ctx, parent, key, secs, flat, honed); },
      heads: function (parent, key, list, material, dark) { return heads(ctx, parent, key, list, material, dark); },
      fine: FINE,
      seg: function (n) { return FINE ? n : Math.max(6, Math.round(n * 0.6)); },      // facets round a turned part
      hand: function (parent, h) { return hand(ctx, parent, h); },
      // a NAME on a drawn part, nothing else: the reload rig (systems/gunhands.js
      // CBZ.gunReload) finds the moving parts by it ("part_mag", "part_bolt", ...)
      tag: function (m, name) { if (m) m.name = name; return m; },
      arc: arc,
      grip: plain ? function (ff, fy, d, l, r, o) { return gripOutline(ff, fy, d, l, r, Object.assign({}, o, { few: true, grooves: 0 })); } : gripOutline,
      rail: railOutline,
      ribs: ribbedRing,
      trigger: triggerBlade,
      // the whole trigger; a phone's is one plain bent plate
      pull: function (parent, key, f, y, top, width, material, bevel, plus) {
        return FINE ? prof(ctx, parent, key, triggerBlade(f, y, top), width, material, { bevel: bevel, plus: plus })
          : prof(ctx, parent, key, [[f - 0.009, top], [f - 0.001, top], [f + 0.007, y - 0.022], [f - 0.005, y - 0.014]], width, material, { bevel: 0 });
      },
      gripCentre: gripCentre,
      strips: strips,
      panel: panelOf,
    };
    return kit;
  };

  /* PRESSED SHEET: fn(u, w) -> [x, y, z] for u, w in 0..1, given a thickness
     downward: two faces and the rim between them. */
  CBZ.gunKit.sheet = function (THREE, key, nu, nw, fn, thick) {
    return cachedGeo("sheet:" + key, function () {
      const v = [], P = []; for (let i = 0; i <= nu; i++) { P.push([]); for (let j = 0; j <= nw; j++) P[i].push(fn(i / nu, j / nw)); }
      const lo = function (p) { return [p[0], p[1] - thick, p[2]]; }, quad = function (a, b, c, d) { for (const q of [a, b, c, a, c, d]) v.push(q[0], q[1], q[2]); };
      for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) { const a = P[i][j], b = P[i][j + 1], c = P[i + 1][j + 1], d = P[i + 1][j]; quad(a, b, c, d); quad(lo(a), lo(d), lo(c), lo(b)); }
      for (let j = 0; j < nw; j++) { quad(P[0][j], lo(P[0][j]), lo(P[0][j + 1]), P[0][j + 1]); quad(P[nu][j + 1], lo(P[nu][j + 1]), lo(P[nu][j]), P[nu][j]); }
      for (let i = 0; i < nu; i++) { quad(P[i + 1][0], lo(P[i + 1][0]), lo(P[i][0]), P[i][0]); quad(P[i][nw], lo(P[i][nw]), lo(P[i + 1][nw]), P[i + 1][nw]); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3));
      softNormals(g); flatUV(g);
      return g;
    });
  };

  /* ---------------------------------------------------------- the pistol */
  CBZ.weaponAppearance.sidearm = function (ctx) {
    const { THREE, box, cyl, mat } = ctx;
    const K = CBZ.gunKit(ctx);
    const blued = K.fin("blued"), poly = K.fin("polymer");
    const g = new THREE.Group();

    // SLIDE: flat top, chamfered edges, the nose bevelled underneath
    K.tag(K.prof(g, "g17.slide", [
      [-0.004, 0.004], [0.398, 0.004], [0.414, 0.018], [0.414, 0.054],
      [0.404, 0.064], [0.006, 0.064], [-0.004, 0.056],
    ], 0.058, blued, { bevel: 0.005 }), "part_slide");
    // rear cocking serrations: six ribs proud of both flanks
    const ribs = [];
    for (let i = 0; i < 6; i++) {
      const f = 0.012 + i * 0.013;
      ribs.push([[f, 0.012], [f + 0.006, 0.012], [f + 0.006, 0.052], [f, 0.052]]);
    }
    K.tag(K.prof(g, "g17.serr", ribs, 0.066, mat.black, { bevel: 0 }), "part_slide");
    // ejection port + barrel hood, cut into the top right
    K.tag(box(g, 0.030, 0.010, 0.088, mat.black, 0.013, 0.066, -0.170), "part_slide");
    K.tag(box(g, 0.004, 0.012, 0.030, mat.dark, 0.031, 0.056, -0.112), "part_slide");    // extractor
    // sights: U-notch rear, post front with a white dot facing the eye
    K.tag(K.prof(g, "g17.rear", [
      [-0.024, 0], [0.024, 0], [0.024, 0.018], [0.008, 0.018], [0.006, 0.008],
      [-0.006, 0.008], [-0.008, 0.018], [-0.024, 0.018],
    ], 0.020, mat.black, { axis: "z", bevel: 0.002, y: 0.066, z: -0.022 }), "part_slide");
    // front post: square rear face toward the eye, ramped nose, dot on the face
    K.tag(K.prof(g, "g17.front", [[0.384, 0.064], [0.402, 0.064], [0.398, 0.078], [0.386, 0.086], [0.382, 0.086]],
      0.012, mat.black, { bevel: 0.001 }), "part_slide");
    K.tag(box(g, 0.007, 0.007, 0.002, K.fin("whiteDot"), 0, 0.079, -0.381), "part_slide");
    // muzzle: the barrel crown sits flush in the slide nose
    const bore = cyl(g, 0.012, 0.004, mat.bore || mat.black, 0, 0.036, -0.421, Math.PI / 2);
    bore.userData.weaponBore = true;

    // FRAME: dust cover with its accessory rail, and the square trigger
    // guard with a real hole through it
    K.prof(g, "g17.frame", [
      [-0.036, -0.012], [-0.014, 0.006], [0.392, 0.006], [0.392, -0.030],
      [0.232, -0.032], [0.240, -0.092], [0.226, -0.102], [0.112, -0.102],
      [0.094, -0.090], [0.080, -0.052], [-0.020, -0.052], [-0.036, -0.028],
    ], 0.054, poly, { bevel: 0.004,
      holes: [[[0.214, -0.038], [0.222, -0.088], [0.120, -0.088], [0.104, -0.040]]] });
    box(g, 0.050, 0.006, 0.110, mat.black, 0, -0.034, -0.320);          // rail slot shadow
    // trigger blade with its safety tongue
    K.pull(g, "g17.trigger", 0.130, -0.064, -0.034, 0.014, mat.black, 0.0014, [[K.trigger(0.1322, -0.064, -0.046), 0.005]]);

    // GRIP: 22-degree rake, finger grooves on the front strap, beavertail
    const R = 22 * Math.PI / 180, dx = -Math.sin(R), dy = -Math.cos(R), nx = Math.cos(R), ny = -Math.sin(R);
    const front = [], back = [];
    // (L was 0.236: a 10.5 cm grip, 16.3 cm tall with the slide — a real
    // G17 is 13.9 — and a life-size hand left 3.6 cm of bare grip under its
    // little finger. 0.186: three fingers under the guard, a finger's width
    // of grip below them)
    const f0 = [0.094, -0.046], b0 = [-0.026, -0.030], L = 0.186;
    for (let i = 0; i <= 6; i++) {
      const t = (i / 6) * L;
      const bump = (i === 2 || i === 3 || i === 4) ? 0.004 * ((i % 2) ? 1 : -0.5) : 0;
      front.push([f0[0] + dx * t + nx * bump, f0[1] + dy * t + ny * bump]);
      const swell = Math.sin((i / 6) * Math.PI) * 0.006;
      back.push([b0[0] + dx * t * 0.93 - nx * swell, b0[1] + dy * t * 0.93 - ny * swell]);
    }
    K.prof(g, "g17.grip", [[-0.040, -0.014], [-0.022, -0.002], [0.080, -0.006]]
      .concat(front).concat(back.reverse()).concat([[-0.046, -0.028]]), 0.068, poly, { bevel: 0.005 });
    if (K.fine) {
      const dull = K.fin("parker");
      // the grip's moulded checkering; on the left the slide stop and the magazine catch;
      // the takedown catch and three pins through the frame; the plate closing the slide's back
      K.prof(g, "g17.panel", K.panel(front.concat(back), 1, 5, 0.12, 0.84), 0.0692, K.fin("checkered"), { bevel: 0.0008 });
      K.prof(g, "g17.stop", [[0.140, -0.004], [0.226, -0.004], [0.233, -0.010], [0.226, -0.016], [0.172, -0.016], [0.160, -0.020], [0.140, -0.016]], 0.0060, dull, { bevel: 0.0012, x: -0.0290,
        plus: [[[[0.146, -0.0055], [0.150, -0.0055], [0.150, -0.0145], [0.146, -0.0145]], 0.0068], [[[0.154, -0.0055], [0.158, -0.0055], [0.158, -0.0145], [0.154, -0.0145]], 0.0068]] });
      K.prof(g, "g17.catch", [[0.066, -0.066], [0.084, -0.060], [0.081, -0.046], [0.064, -0.050]], 0.0064, mat.black, { bevel: 0.0012, x: -0.0350 });
      K.prof(g, "g17.takedown", [[0.256, -0.003], [0.276, -0.003], [0.276, -0.013], [0.256, -0.013]], 0.0580, dull, { bevel: 0.0010 });
      K.heads(g, "g17", [[0.034, -0.030, 0.0050, 0.0340], [0.118, -0.018, 0.0050, 0.0270], [0.240, -0.018, 0.0050, 0.0270]], dull);
      K.tag(box(g, 0.042, 0.046, 0.002, poly, 0, 0.032, 0.0092), "part_slide");
      // the barrel's hood filling the port, its crown in the slide's nose, the recoil spring's guide under it
      K.tag(K.prof(g, "g17.hood", [[0.134, 0.050], [0.206, 0.050], [0.206, 0.0705], [0.140, 0.0705], [0.134, 0.0660]], 0.0235, K.fin("edge"), { bevel: 0.0012, x: 0.0132 }), "part_slide");
      K.tag(K.tube(g, 0.0168, 0.0168, 0.006, 16, K.fin("edge"), 0, 0.036, -0.4185), "part_slide");
      K.tube(g, 0.0070, 0.0070, 0.006, 10, dull, 0, 0.0140, -0.4175);
      box(g, 0.0546, 0.010, 0.012, mat.black, 0, -0.026, -0.352);        // the rail's cross slot
    }
    // magazine baseplate, square to the grip
    const bx = (front[6][0] + back[0][0]) / 2, by = (front[6][1] + back[0][1]) / 2;
    K.tag(box(g, 0.072, 0.016, 0.118, mat.black, 0, by - 0.004, -bx + 0.004, -R), "part_mag");

    // the firing hand on the grip
    K.hand(g, { at: [-0.036, -0.030], rake: R, gripW: 0.068, gripD: 0.118, trigger: [-0.062, -0.118] });

    g.userData.muzzle = new THREE.Vector3(0, 0.036, -0.424);
    // WHERE THE HANDS GO — see systems/gunhands.js. A pistol is a two-hand
    // shot: the support hand wraps the firing hand from the gun's LEFT.
    g.userData.grips = {
      support: new THREE.Vector3(-0.085, -0.150, -0.020),
      mag: new THREE.Vector3(0, -0.216, 0.011),
      charge: new THREE.Vector3(0, 0.034, -0.045),     // rear slide serrations
      style: "mag",
    };
    // THE ANCHORS (contract up top). Grip top centre (-0.034 z, -0.038 y) run
    // 9 cm-model down the raked axis = mid-palm; the mag rides the same axis
    // in the grip, its well at the grip's foot.
    const down = (t) => [0, -0.038 - Math.cos(R) * t, -0.034 + Math.sin(R) * t];
    K.anchors(g, {
      k: 2.25,
      grip: { pos: down(0.090), rake: R },
      trigger: [0, -0.066, -0.128],
      support: { pos: [-0.034, down(0.090)[1], down(0.090)[2]], kind: "cup", len: 0 },
      mag: { pos: down(0.105), well: down(0.172), rake: R },
      stock: null,
      charge: [0, 0.034, -0.045],
      // U-notch (ears' top line, between the ears) -> front post top
      sight: { rear: [0, 0.083, -0.022], front: [0, 0.086, -0.384], eyeRelief: 0.52, type: "iron" },
      optic: { type: "iron", mag: 1 },
    });
    return g;
  };
})();
