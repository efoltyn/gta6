/* ============================================================
   weapons/appearances/shank.js — the improvised prison blade.

   WHY THIS IS NOT city/itemassets.js's `melee` knife. That branch draws a
   KNIFE: a symmetric blade, a moulded handle and a finger guard — a thing
   bought in a shop. A shank is the opposite object. Nobody issued it, nobody
   finished it, and every one of its shapes is an apology for a missing tool:

     · the blade is a STRIP OF SCAVENGED FLAT BAR (bed-frame stock, a strap
       hinge) filed on a floor: flat, wide enough to show a face, with a
       narrow tang running back into the grip. Its taper is asymmetric — the
       left edge was ground in a long sweep, the right (the spine) only
       knocked in near the point — so the point sits off the old centreline
       of the bar and the tip is a flat chisel wedge, not a needle;
     · only the GROUND EDGE is bright: one extrusion for the dark oxidised
       bar and a thinner one for the filed bevel beside it, so the grind line
       is a real step you can see catch the light;
     · there is NO GUARD. What stops the hand is the wrap: bedsheet strip
       wound wet into a lumpy oval (a lathe, fattest under the palm), bound
       over with four turns of black electrical tape that do not sit square,
       and the loose tail of the strip hanging off the butt;
     · a finger's width of bare tang shows between the wrap and the blade.

   Authored on this file family's convention: long axis on Z with the working
   end at -Z (systems/actorweapons.js's hand-mount transform puts -Z past the
   fingers), grip toward +Z where the fist closes. `userData.muzzle` is the
   POINT — the one place a consumer that thinks in barrels can ask this weapon
   where its business end is, so prisondrops' ground solve, the icon camera and
   the stab's reach all read the same tip instead of three guesses.
   ~2.2 model units per real metre (0.26 m overall).

   Perf: every geometry and material is built once and shared (_shared) by
   every shank in the world; 9 meshes. Cheap enough for a whole wing.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  CBZ.weaponAppearance = CBZ.weaponAppearance || {};

  const Y0 = 0.004;            // the blade's mid-plane height
  const TIP = [0, 0.362];      // [x, forward] of the point
  const WRAP0 = -0.012, WRAP_LEN = 0.162;   // the wrap runs z -0.012 .. 0.150
  const OVAL = [1.25, 0.85];   // the wrap is wound round a FLAT tang: an oval

  // [x, forward (= -z)] edges of the bar, tang tail -> point
  const LEFT = [[-0.013, -0.150], [-0.013, 0.008], [-0.022, 0.026], [-0.0225, 0.100], [-0.022, 0.160],
    [-0.018, 0.240], [-0.011, 0.300], [-0.004, 0.340]];
  const RIGHT = [[0.006, 0.346], [0.013, 0.318], [0.019, 0.262], [0.022, 0.180], [0.023, 0.030], [0.013, 0.010], [0.013, -0.150]];
  // the grind line: where the filed bevel meets the flat of the bar
  const GRIND = [[-0.0225, 0.100], [-0.015, 0.140], [-0.013, 0.200], [-0.009, 0.260], [-0.004, 0.310], [0.000, 0.345]];

  const PLAINLY = !!CBZ.isMobileDevice;
  let LOCAL = null;
  // the bar as it came: rust in blotches over scale, file scratches, one print in metres-scaled uv
  function printed(THREE, w, h, draw) {
    const c = typeof document !== "undefined" && document.createElement ? document.createElement("canvas") : null, x = c && c.getContext && c.getContext("2d");
    if (!x) return null;
    c.width = w; c.height = h; let q = 9973; draw(x, w, h, function () { q = (q * 16807) % 2147483647; return q / 2147483647; });
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 5); t.anisotropy = 4; return t;
  }
  function locals(THREE) {
    if (LOCAL) return LOCAL;
    /* These are DARK on purpose, and it was measured rather than chosen: a
       prison yard is white concrete under a noon sun and mid-grey on
       near-white is no silhouette at all. Scavenged bar stock is oxidised
       nearly black; the only bright thing on a shank is the few square
       centimetres somebody has actually ground. */
    const rust = PLAINLY ? null : printed(THREE, 128, 128, function (g, w, h, r) {
      g.fillStyle = "#c9ccd0"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { g.fillStyle = "rgba(" + (i % 3 ? "150,88,48," : "60,56,56,") + (0.10 + r() * 0.22) + ")"; g.beginPath(); g.arc(r() * w, r() * h, 3 + r() * 13, 0, 7); g.fill(); }
      for (let i = 0; i < 60; i++) { g.fillStyle = "rgba(255,255,255," + r() * 0.20 + ")"; g.fillRect(r() * w, r() * h, 6 + r() * 26, 1); }
    }), filed = PLAINLY ? null : printed(THREE, 64, 128, function (g, w, h, r) {
      g.fillStyle = "#dfe2e6"; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) { g.fillStyle = "rgba(" + (r() < 0.5 ? "30,34,40," : "255,255,255,") + (0.06 + r() * 0.26) + ")"; g.fillRect(0, y, w, 1); }
    }), weave = PLAINLY ? null : printed(THREE, 64, 64, function (g, w, h, r) {
      g.fillStyle = "#e6e2d6"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 4) { g.fillStyle = "rgba(60,52,38,0.24)"; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
      for (let i = 0; i < 9; i++) { g.fillStyle = "rgba(74,58,34," + (0.06 + r() * 0.12) + ")"; g.beginPath(); g.arc(r() * w, r() * h, 5 + r() * 12, 0, 7); g.fill(); }
    });
    if (weave) weave.repeat.set(8, 5);
    const mats = {
      stock: new THREE.MeshPhongMaterial({ color: rust ? 0x4a5058 : 0x3b424b, map: rust, shininess: 16, specular: 0x30343a }),
      honed: new THREE.MeshPhongMaterial({ color: 0xb9c4cd, map: filed, shininess: 70, specular: 0x9aa6b0 }),
      wrap: new THREE.MeshLambertMaterial({ color: weave ? 0x7d7462 : 0x6d6555, map: weave }),
      wrapDark: new THREE.MeshLambertMaterial({ color: 0x453f34 }),
      tape: new THREE.MeshPhongMaterial({ color: 0x17181a, shininess: 26, specular: 0x2a2c30 }),
    };
    const shape = (pts) => {
      const s = new THREE.Shape();
      s.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
      s.closePath();
      return s;
    };
    // an outline in [x, forward] extruded through the blade's thickness (y)
    const plate = (pts, thick, bev, hole) => {
      const s = shape(pts); if (hole) s.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(p[0], p[1]))));
      if (PLAINLY) bev = 0;
      const g = new THREE.ExtrudeGeometry(s, {
        depth: Math.max(0.0005, thick - 2 * bev), steps: 1, bevelEnabled: bev > 0,
        bevelThickness: bev, bevelSize: bev * 1.1, bevelSegments: 1, curveSegments: 2,
      });
      g.translate(0, 0, -(thick - 2 * bev) / 2);
      g.rotateX(-Math.PI / 2);          // shape y (forward) -> -z, extrusion -> +y
      g.computeVertexNormals();
      return g;
    };
    // the flat of the bar: tang, the unground left edge, the grind line, the spine
    const bar = [].concat(LEFT.slice(0, 4), GRIND.slice(1), [TIP], RIGHT);
    // the filed bevel: the left edge from the grind's start to the point, back up the grind line
    const bevel = [].concat(LEFT.slice(3), [TIP], GRIND.slice().reverse().slice(0, -1));
    // the bolt hole it had when it was part of a bed, the filing never took it out
    const hole = []; for (let i = 0; i < 10; i++) { const a = -i / 10 * Math.PI * 2; hole.push([0.005 + Math.cos(a) * 0.0062, 0.062 + Math.sin(a) * 0.0062]); }
    // nicks along the filed edge, each its own bright bite
    const nicks = [0.132, 0.176, 0.214, 0.247, 0.286];
    // the wrap: lumpy, fattest under the palm; [radius, along the handle]
    const wrapPts = PLAINLY ? [[0, 0], [0.018, 0.004], [0.0235, 0.046], [0.0240, 0.110], [0.018, 0.157], [0, WRAP_LEN]] : [[0, 0], [0.013, 0], [0.018, 0.006], [0.021, 0.022], [0.0235, 0.046], [0.0225, 0.070],
      [0.0245, 0.094], [0.0235, 0.120], [0.021, 0.142], [0.017, 0.157], [0.010, WRAP_LEN], [0, WRAP_LEN]];
    let wrap = new THREE.LatheGeometry(wrapPts.map((p) => new THREE.Vector2(p[0], p[1])), PLAINLY ? 7 : 18);
    // the strip's turns: each lies over the last, a slanting step in the cloth
    if (!PLAINLY) {
      const fine = [], P = wrapPts.slice(1, -1);
      for (let i = 0; i <= 44; i++) { const y = i / 44 * WRAP_LEN; let k = 0; while (k < P.length - 2 && P[k + 1][1] < y) k++; const a = P[k], b = P[k + 1], t = Math.min(1, Math.max(0, (y - a[1]) / ((b[1] - a[1]) || 1))); fine.push([a[0] + (b[0] - a[0]) * t, y]); }
      fine.unshift([0, 0]); fine.push([0, WRAP_LEN]);
      wrap = new THREE.LatheGeometry(fine.map((p) => new THREE.Vector2(p[0], p[1])), 18);
      const p = wrap.attributes.position;
      for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getZ(i)); if (r < 0.004) continue; const u = p.getY(i) / 0.0145 + Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2), s = 1 + (0.0020 * (u - Math.floor(u)) - 0.0008) / r; p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); }
    }
    wrap.rotateX(Math.PI / 2);          // lathe +y -> +z (toward the butt)
    wrap.computeVertexNormals();
    // one tape turn at unit radius, 1.3 cm-model wide; scaled per turn
    const band = new THREE.LatheGeometry([[0.93, 0], [1, 0.0015], [1, 0.0115], [0.93, 0.013]]
      .map((p) => new THREE.Vector2(p[0], p[1])), PLAINLY ? 7 : 18);
    band.rotateX(Math.PI / 2);
    band.computeVertexNormals();
    // the loose tail: a strip of sheet hanging off the butt, drawn as a side
    // profile [z, y] and extruded across its width (x)
    const tc = [[0.144, -0.008], [0.160, -0.012], [0.172, -0.020], [0.180, -0.034], [0.184, -0.050]];
    const tailPts = tc.map((p) => [p[0], p[1] + 0.0022]).concat(tc.slice().reverse().map((p) => [p[0] + 0.0012, p[1] - 0.0022]));
    const tail = new THREE.ExtrudeGeometry(shape(tailPts), { depth: 0.017, bevelEnabled: false, curveSegments: 2 });
    tail.translate(0, 0, -0.0085);
    tail.rotateY(-Math.PI / 2);         // shape x -> z, extrusion -> x
    tail.computeVertexNormals();
    LOCAL = {
      mat: mats,
      geo: { nick: PLAINLY ? null : (function () { const g = new THREE.BufferGeometry(), v = []; for (const f of nicks) { let k = 0; while (k < LEFT.length - 2 && LEFT[k + 1][1] < f) k++; const a = LEFT[k], b = LEFT[k + 1], x = a[0] + (b[0] - a[0]) * (f - a[1]) / (b[1] - a[1]); for (const s of [1, -1]) { const y = 0.0031 * s, q = [[x - 0.0012, y, -f - 0.0028], [x - 0.0012, y, -f + 0.0026], [x + 0.0050, y, -f - 0.0006]]; if (s < 0) q.reverse(); for (const c of q) v.push(c[0], c[1], c[2]); } } g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; })(), bar: plate(bar, 0.0105, 0.0022, PLAINLY ? null : hole), bevel: plate(bevel, 0.0055, 0.0012), wrap: wrap, band: band, tail: tail },
    };
    Object.keys(LOCAL.mat).forEach((k) => { LOCAL.mat[k]._shared = true; });
    if (!LOCAL.geo.nick) delete LOCAL.geo.nick;
    Object.keys(LOCAL.geo).forEach((k) => { LOCAL.geo[k]._shared = true; });
    return LOCAL;
  }

  function part(parent, THREE, geo, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  CBZ.weaponAppearance.shank = function (ctx) {
    const THREE = ctx.THREE;
    const L = locals(THREE), G = L.geo, M = L.mat;
    const g = new THREE.Group();

    part(g, THREE, G.bar, M.stock, 0, Y0, 0);
    part(g, THREE, G.bevel, M.honed, 0, Y0, 0);
    if (G.nick) part(g, THREE, G.nick, M.tape, 0, Y0, 0);

    const wrap = part(g, THREE, G.wrap, M.wrap, 0, Y0, WRAP0);
    wrap.scale.set(OVAL[0], OVAL[1], 1);
    // four tape turns, each a little crooked, sized to the wrap under it
    const TURNS = [[0.008, 0.0212, 0.10, -0.06], [0.040, 0.0242, -0.07, 0.05], [0.090, 0.0256, 0.05, 0.09], [0.132, 0.0236, -0.09, -0.04]];
    for (const t of TURNS) {
      const b = part(g, THREE, G.band, M.tape, 0, Y0, WRAP0 + t[0], t[2], t[3], 0);
      b.scale.set(t[1] * OVAL[0], t[1] * OVAL[1], 1);
    }
    part(g, THREE, G.tail, M.wrapDark, 0.002, Y0, 0);

    // The working end, for every consumer that needs one point: the stab's
    // reach, the ground solve, the icon framing.
    g.userData.muzzle = new THREE.Vector3(TIP[0], Y0, -TIP[1]);
    g.userData.meleeTip = g.userData.muzzle;

    /* THE ANCHORS (contract: sidearm.js). A blade has no bore: `muzzle` is
       the POINT (the business end), its -Z the way it stabs. The grip is the
       wrap's centre; its quat keeps +Y UP like every grip (the fist closes
       round a level handle), and the handle's own axis rides along as `axis`,
       running from the butt toward the point (-Z). */
    if (CBZ.gunAnchors) CBZ.gunAnchors.stamp(THREE, g, {
      k: 2.2,
      grip: { pos: [0, Y0, WRAP0 + WRAP_LEN * 0.5], rake: 0, axis: [0, 0, -1] },
      trigger: null, support: null, mag: null, stock: null, charge: null,
      optic: { type: "none", mag: 1 },
    });
    return g;
  };

  // Older prison prose (and every loot table shipped so far) says "Shiv".
  // Same object, same model — the alias keeps a stale name from falling
  // through to the generic fallback gun.
  CBZ.weaponAppearance.shiv = CBZ.weaponAppearance.shank;

  /* ---- THE OTHER THINGS A FIST CLOSES ON: bat, knife, machete, katana,
     sword, hatchet, pickaxe, shovel, crowbar, baton. All on the gun kit
     (sidearm.js CBZ.gunKit), so its finishes, its rounded edges and its bake
     are theirs too. Each is drawn in one frame: the working end at -Z, the
     grip toward +Z, a blade's edge DOWN (-Y). The shop's shelf, a dropped one
     and the hand's are this same model (city/itemassets.js melee). */
  const LOOSE = {};
  function kitFor(ctx) {
    if (ctx.box && ctx.mat) return CBZ.gunKit(ctx);
    // (a caller with only a THREE to its name: the tunnel's spade)
    const T = ctx.THREE; if (!LOOSE.black) { LOOSE.black = new T.MeshLambertMaterial({ color: 0x080a0c }); LOOSE.black._shared = true; }
    return CBZ.gunKit({ THREE: T, mat: LOOSE, noHand: true, box: function (parent, w, h, d, m, x, y, z, rx, ry, rz) { const o = new T.Mesh(undefined, m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = true; parent.add(o); return o; } });
  }
  // the last call of each: where the fist closes, where the business end is
  function finishMelee(ctx, K, g, tip, gripZ) {
    g.userData.muzzle = new ctx.THREE.Vector3(0, tip[1] || 0, tip[0]);
    g.userData.meleeTip = g.userData.muzzle;
    K.anchors(g, {
      k: 2.2,
      grip: { pos: [0, 0, gripZ], rake: 0, axis: [0, 0, -1] },
      trigger: null, support: null, mag: null, stock: null, charge: null,
      optic: { type: "none", mag: 1 },
    });
    return g;
  }
  const lerp = function (a, b, t) { return a + (b - a) * t; }, sat = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  CBZ.weaponAppearance.bat = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group(), n = K.seg(18);
    K.lathe(g, "bat.wood", [[0, -0.2225], [0.0215, -0.2225], [0.0272, -0.217], [0.0276, -0.208], [0.0235, -0.199], [0.0168, -0.190], [0.0142, -0.176], [0.0140, 0.080],
      [0.0160, 0.190], [0.0215, 0.320], [0.0290, 0.430], [0.0342, 0.510], [0.0358, 0.580], [0.0358, 0.660], [0.0338, 0.684], [0.0270, 0.698], [0.0180, 0.700], [0.0120, 0.692], [0, 0.690]], n, K.fin("ash"), 0, 0, 0);
    K.lathe(g, "bat.tape", [[0.0146, -0.182], [0.0163, -0.180], [0.0160, -0.060], [0.0164, 0.060], [0.0163, 0.076], [0.0144, 0.080]], n, K.fin("tape"), 0, 0, 0);
    // two burnt rings where the barrel starts
    K.lathe(g, "bat.ring", [[0.0292, 0.424], [0.0297, 0.426], [0.0304, 0.434], [0.0300, 0.436]], n, K.fin("leather"), 0, 0, 0);
    K.lathe(g, "bat.ring2", [[0.0303, 0.442], [0.0307, 0.443], [0.0310, 0.447], [0.0306, 0.449]], n, K.fin("leather"), 0, 0, 0);
    return finishMelee(ctx, K, g, [-0.70], 0.08);
  };

  CBZ.weaponAppearance.knife = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group();
    // a clip-point fighting knife: a dark blade with a fuller, its edge ground bright
    K.blade(g, "knife", [[0.010, 0.0175, -0.0120, -0.0150, 0.0036], [0.030, 0.0175, -0.0120, -0.0225, 0.0036], [0.120, 0.0175, -0.0118, -0.0228, 0.0036], [0.196, 0.0175, -0.0110, -0.0226, 0.0036], [0.216, 0.0118, -0.0100, -0.0220, 0.0034],
      [0.236, 0.0080, -0.0088, -0.0205, 0.0030], [0.256, 0.0050, -0.0072, -0.0170, 0.0024], [0.274, 0.0010, -0.0055, -0.0112, 0.0014], [0.2875, -0.0030, -0.0032, -0.0034, 0.0002]], K.fin("forged"), K.fin("honed"));
    K.prof(g, "knife.fuller", [[0.026, 0.0030], [0.176, 0.0030], [0.184, 0.0055], [0.176, 0.0080], [0.026, 0.0080]], 0.0078, ctx.mat && ctx.mat.black || LOOSE.black, { bevel: 0 });
    if (K.fine) { const teeth = []; for (let i = 0; i < 7; i++) teeth.push([[0.036 + i * 0.011, 0.0172], [0.044 + i * 0.011, 0.0172], [0.036 + i * 0.011, 0.0215]]); K.prof(g, "knife.saw", teeth, 0.0058, K.fin("forged"), { bevel: 0 }); }
    K.prof(g, "knife.guard", [[0.008, -0.034], [0.017, -0.0355], [0.022, -0.030], [0.020, 0.000], [0.022, 0.030], [0.017, 0.0355], [0.008, 0.034], [0.006, 0]], 0.026, K.fin("parker"), { bevel: 0.004 });
    // a leather-washer handle, five grooves cut round it, under a steel cap
    const h = [[0.0150, 0.009], [0.0150, -0.006]]; for (let i = 0; i < 6; i++) { const f = -0.008 - i * 0.0168; h.push([0.0172 + (i === 2 || i === 3 ? 0.0012 : 0), f - 0.002], [0.0172 + (i === 2 || i === 3 ? 0.0012 : 0), f - 0.0140], [0.0150, f - 0.0158]); }
    const hd = K.lathe(g, "knife.handle", h, K.seg(14), K.fin("leather"), 0, 0, 0); if (hd) hd.scale.x = 0.74;
    const cap = K.lathe(g, "knife.cap", [[0.0150, -0.108], [0.0178, -0.110], [0.0182, -0.124], [0.0150, -0.130], [0, -0.130]], K.seg(14), K.fin("parker"), 0, 0, 0); if (cap) cap.scale.x = 0.78;
    return finishMelee(ctx, K, g, [-0.2875], 0.06);
  };

  CBZ.weaponAppearance.machete = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group();
    K.blade(g, "machete", [[0.000, 0.0165, -0.0140, -0.0165, 0.0032], [0.040, 0.0170, -0.0150, -0.0172, 0.0032], [0.060, 0.0172, -0.0160, -0.0250, 0.0032], [0.180, 0.0186, -0.0222, -0.0320, 0.0031], [0.300, 0.0200, -0.0310, -0.0415, 0.0030], [0.400, 0.0218, -0.0380, -0.0490, 0.0029],
      [0.460, 0.0225, -0.0385, -0.0495, 0.0028], [0.505, 0.0212, -0.0330, -0.0440, 0.0026], [0.532, 0.0165, -0.0230, -0.0325, 0.0023], [0.547, 0.0100, -0.0090, -0.0165, 0.0017], [0.552, 0.0040, 0.0010, -0.0020, 0.0010]], K.fin("forged"), K.fin("honed"));
    // two hickory scales riveted through the tang, hooked at the butt so it stays in a wet hand
    K.prof(g, "machete.grip", [[0.016, 0.0150], [-0.020, 0.0185], [-0.070, 0.0165], [-0.120, 0.0185], [-0.146, 0.0140], [-0.150, -0.0060], [-0.147, -0.0300], [-0.136, -0.0335], [-0.118, -0.0230], [-0.080, -0.0175], [-0.030, -0.0195], [0.004, -0.0225], [0.018, -0.0165]], 0.0280, K.fin("hickory"), { bevel: 0.0060 });
    K.prof(g, "machete.tang", [[0.014, 0.0158], [-0.146, 0.0150], [-0.151, -0.0060], [-0.147, -0.0312], [0.014, -0.0170]], 0.0062, K.fin("forged"), { bevel: 0 });
    K.heads(g, "machete", [[-0.012, -0.001, 0.0048, 0.0140], [-0.066, -0.001, 0.0048, 0.0140], [-0.122, -0.002, 0.0048, 0.0140]], K.fin("brass"));
    return finishMelee(ctx, K, g, [-0.552, 0.004], 0.07);
  };

  CBZ.weaponAppearance.katana = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group(), N = K.seg(14);
    // the curve (deepest past the middle) and the blade's height along it. The dark flat stops at the
    // tempered line, which wanders; below it the steel is bright
    const mid = function (f) { const t = sat((f - 0.02) / 0.914); return 0.002 + 0.040 * t * t * (0.55 + 0.45 * t); }, hi = function (f) { return lerp(0.0150, 0.0110, sat(f / 0.92)); };
    const secs = []; for (let i = 0; i <= N; i++) { const f = 0.020 + 0.862 * i / N, m = mid(f), h = hi(f); secs.push([f, m + h, m - h * (0.26 + (i % 2 ? 0.13 : -0.02)), m - h, 0.0034, 0.0030]); }
    const top = function (f) { return mid(f) + hi(f); };
    secs.push([0.902, top(0.902), mid(0.902) - 0.0010, mid(0.902) - 0.0085, 0.0030, 0.0024], [0.920, top(0.920) - 0.0004, mid(0.920) + 0.0040, mid(0.920) - 0.0012, 0.0022, 0.0016], [0.934, mid(0.934) + 0.0105, mid(0.934) + 0.0103, mid(0.934) + 0.0101, 0.0002]);
    const tip = [0.934, mid(0.934) + 0.0105];
    K.blade(g, "katana", secs, K.fin("edge"), K.fin("honed"));
    K.prof(g, "katana.habaki", [[0.004, 0.0175], [0.046, 0.0178], [0.044, -0.0145], [0.004, -0.0150]], 0.0115, K.fin("brass"), { bevel: 0.0014 });
    // the guard: a pierced iron plate, washers either side of it
    const ring = K.arc(0, 0, 0.0435, 0, Math.PI * 2, K.seg(26)).slice(0, -1), hole = function (cx, cy, rx, ry) { return K.arc(0, 0, 1, Math.PI * 2, 0, 10).slice(0, -1).map(function (p) { return [cx + p[0] * rx, cy + p[1] * ry]; }); };
    K.prof(g, "katana.tsuba", ring, 0.0100, K.fin("iron"), { axis: "z", bevel: 0.0022, z: -0.022, holes: K.fine ? [hole(0.0265, 0, 0.0070, 0.0140), hole(-0.0265, 0, 0.0070, 0.0140)] : [] });
    for (const z of [-0.0145, -0.0295]) { const m = K.lathe(g, "katana.seppa", [[0, -0.0012], [0.0190, -0.0012], [0.0198, 0], [0.0190, 0.0012], [0, 0.0012]], K.seg(16), K.fin("brass"), 0, 0.001, z); if (m) m.scale.x = 0.74; }
    // the handle: cord crossed over ray skin, an oval a little waisted, collar and cap of dark iron
    const h = K.lathe(g, "katana.tsuka", [[0.0176, 0.004], [0.0172, -0.060], [0.0164, -0.130], [0.0168, -0.200], [0.0180, -0.246]], K.seg(16), K.fin("cord"), 0, 0, 0); if (h) h.scale.x = 0.76;
    const f = K.lathe(g, "katana.fuchi", [[0.0170, 0.014], [0.0190, 0.013], [0.0190, 0.000], [0.0176, -0.002]], K.seg(16), K.fin("iron"), 0, 0, 0); if (f) f.scale.x = 0.78;
    const c = K.lathe(g, "katana.kashira", [[0.0178, -0.244], [0.0196, -0.246], [0.0194, -0.262], [0.0150, -0.270], [0, -0.271]], K.seg(16), K.fin("iron"), 0, 0, 0); if (c) c.scale.x = 0.78;
    if (K.fine) K.bar(g, "katana.menuki", [[-0.128, 0.004, 0.0136, 0.0030], [-0.112, 0.0052, 0.0142, 0.0042], [-0.092, 0.004, 0.0138, 0.0030]], 6, K.fin("brass"));
    return finishMelee(ctx, K, g, [-0.934, tip[1]], 0.09);
  };

  CBZ.weaponAppearance.sword = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group();
    // two edges off a dark fuller that dies out before the point
    for (const s of [1, -1]) K.blade(g, "sword" + s, [[0.012, 0.0225, 0.0062], [0.300, 0.0200, 0.0056], [0.520, 0.0178, 0.0046], [0.590, 0.0168, 0.0008], [0.760, 0.0140, 0.0007], [0.830, 0.0105, 0.0006], [0.862, 0.0060, 0.0005], [0.880, 0.0003, 0.0002]].map(function (q, i) {
      return [q[0], 0, q[2] * s, q[1] * s, i < 3 ? 0.0028 : i === 7 ? 0.0002 : 0.0046, i === 7 ? 0.0002 : 0.0047]; }), K.fin("edge"), K.fin("honed"));
    // the guard lies in the plane of the edges, its arms turned a little toward the point
    K.prof(g, "sword.guard", [[0.004, -0.030], [0.012, -0.066], [0.018, -0.088], [0.026, -0.092], [0.034, -0.084], [0.031, -0.062], [0.026, -0.026], [0.029, 0], [0.026, 0.026], [0.031, 0.062], [0.034, 0.084], [0.026, 0.092], [0.018, 0.088], [0.012, 0.066], [0.004, 0.030], [0.002, 0]], 0.0230, K.fin("brass"), { bevel: 0.0050 });
    const h = K.lathe(g, "sword.grip", [[0.0170, 0.004], [0.0172, -0.030], [0.0180, -0.074], [0.0184, -0.078], [0.0180, -0.082], [0.0166, -0.130], [0.0150, -0.186]], K.seg(16), K.fin("leather"), 0, 0, 0); if (h) h.scale.x = 0.80;
    // a wheel pommel, its faces to the sides, peened over at the end
    K.lathe(g, "sword.pommel", [[0, -0.0130], [0.0150, -0.0130], [0.0180, -0.0098], [0.0262, -0.0082], [0.0275, 0], [0.0262, 0.0082], [0.0180, 0.0098], [0.0150, 0.0130], [0, 0.0130]], K.seg(20), K.fin("brass"), 0, 0, 0.207, { axis: "y", rz: Math.PI / 2 });
    return finishMelee(ctx, K, g, [-0.88], 0.08);
  };

  CBZ.weaponAppearance.hatchet = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group();
    K.prof(g, "hatchet.haft", [[0.350, 0.0165], [0.260, 0.0150], [0.150, 0.0125], [0.050, 0.0095], [-0.030, 0.0100], [-0.080, 0.0130], [-0.106, 0.0110], [-0.112, -0.0040], [-0.108, -0.0290], [-0.094, -0.0325], [-0.074, -0.0245], [-0.030, -0.0165], [0.050, -0.0165], [0.150, -0.0170], [0.260, -0.0190], [0.350, -0.0200]], 0.0270, K.fin("hickory"), { bevel: 0.0085 });
    // the head: flat poll above, the eye round the haft, the bit flaring to a curved edge below
    // (the forging stops at the grind line, the bright strip goes on from there)
    const cut = [[0.3700, -0.1000], [0.3560, -0.1095], [0.3300, -0.1160], [0.3020, -0.1180], [0.2740, -0.1160], [0.2480, -0.1090], [0.2340, -0.0985]], line = [[0.3600, -0.0840], [0.3310, -0.0945], [0.3020, -0.0970], [0.2730, -0.0945], [0.2440, -0.0830]];
    const bit = function (v) { const y = v.y; v.x *= y > -0.020 ? (y > 0.012 ? 0.90 : 1) : lerp(0.05, 1, sat((y + 0.118) / 0.098)); };
    K.prof(g, "hatchet.head", [[0.264, 0.0320], [0.338, 0.0320], [0.340, 0.0100], [0.340, -0.0200], [0.350, -0.0560]].concat(line, [[0.254, -0.0560], [0.264, -0.0200], [0.264, 0.0100]]), 0.0400, K.fin("forged"), { bevel: 0.0020, warp: bit });
    K.prof(g, "hatchet.edge", cut.concat(line.slice().reverse()), 0.0400, K.fin("honed"), { bevel: 0.0004, warp: bit });
    // the haft driven through the eye and wedged
    K.prof(g, "hatchet.wedge", [[0.351, 0.0100], [0.3535, 0.0100], [0.3535, -0.0130], [0.351, -0.0130]], 0.0050, K.fin("edge"), { bevel: 0 });
    return finishMelee(ctx, K, g, [-0.37], 0.06);
  };

  CBZ.weaponAppearance.pickaxe = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group();
    const h = K.lathe(g, "pick.haft", [[0, -0.160], [0.0200, -0.160], [0.0232, -0.152], [0.0226, -0.136], [0.0180, -0.110], [0.0166, -0.040], [0.0172, 0.150], [0.0190, 0.360], [0.0216, 0.520], [0.0250, 0.590], [0.0272, 0.660], [0.0272, 0.678], [0, 0.680]], K.seg(16), K.fin("hickory"), 0, 0, 0); if (h) { h.scale.x = 0.74; h.scale.y = 1.06; }
    // one forging: a square point below, the eye in the middle, a chisel above, bowed back toward the hand
    const p = []; for (let i = 0, n = K.seg(16); i <= n; i++) {
      const t = i / n * 2 - 1, u = t * 0.272, a = Math.abs(t), f = 0.640 - 0.054 * a * a, eye = sat(1 - a / 0.17);
      p.push(t < 0 ? [f, u, lerp(0.0026, 0.0150, Math.pow(1 - a, 0.62)) + eye * 0.0125, lerp(0.0026, 0.0175, Math.pow(1 - a, 0.62)) + eye * 0.0150] : [f, u, lerp(0.0245, 0.0150, sat((1 - a) / 0.42)) + eye * 0.0125, lerp(0.0014, 0.0170, Math.pow(1 - a, 0.80)) + eye * 0.0150]);
    }
    K.bar(g, "pick.head", p, K.fine ? 8 : 6, K.fin("forged"));
    // both ends dressed bright
    K.bar(g, "pick.point", p.slice(0, 3).map(function (q, i) { return [q[0], q[1], q[2] * 1.05 + 0.0004, q[3] * 1.05 + 0.0004]; }), K.fine ? 8 : 6, K.fin("honed"));
    K.bar(g, "pick.chisel", p.slice(-3).map(function (q) { return [q[0], q[1], q[2] * 1.03 + 0.0004, q[3] * 1.05 + 0.0006]; }), K.fine ? 8 : 6, K.fin("honed"));
    return finishMelee(ctx, K, g, [-0.69], 0.08);
  };

  CBZ.weaponAppearance.shovel = function (ctx) {
    const K = kitFor(ctx), T = ctx.THREE, g = new T.Group();
    const lean = !K.fine;
    if (lean) { round(K, g, "shovel.shaft", -0.232, 0.700, 0.0165, 0.0180, 5, "hickory"); round(K, g, "shovel.socket", 0.600, 0.770, 0.0205, 0.0205, 5, "forged"); K.bar(g, "shovel.tee", [[-0.235, -0.058, 0.0145, 0.0145], [-0.235, 0.058, 0.0145, 0.0145]], 4, K.fin("hickory"), { rz: Math.PI / 2 }); }
    else {
    K.lathe(g, "shovel.shaft", [[0.0150, -0.232], [0.0160, -0.100], [0.0168, 0.300], [0.0176, 0.640], [0.0170, 0.700]], K.seg(14), K.fin("hickory"), 0, 0, 0);
    K.lathe(g, "shovel.tee", [[0, -0.058], [0.0130, -0.058], [0.0152, -0.052], [0.0140, -0.020], [0.0146, 0], [0.0140, 0.020], [0.0152, 0.052], [0.0130, 0.058], [0, 0.058]], K.seg(12), K.fin("hickory"), 0, 0, 0.235, { axis: "y", rz: Math.PI / 2 });
    K.lathe(g, "shovel.ferrule", [[0.0164, -0.206], [0.0182, -0.204], [0.0190, -0.222]].reverse(), K.seg(12), K.fin("forged"), 0, 0, 0);
    K.lathe(g, "shovel.socket", [[0.0186, 0.600], [0.0200, 0.603], [0.0206, 0.720], [0.0190, 0.770]], K.seg(14), K.fin("forged"), 0, 0, 0);
    }
    // the blade: a round-point plate, dished across and rising at the tip, the socket's crease running down it
    const blade = CBZ.gunKit.sheet(T, "shovel.blade", lean ? 5 : 9, lean ? 3 : 8, function (u, w) {
      const f = lerp(0.745, 1.030, u), half = 0.0930 * (u < 0.10 ? lerp(0.90, 1, u / 0.10) : u < 0.52 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.52) / 0.485, 2)))), s = w * 2 - 1;
      return [s * half, 0.0020 + 0.0200 * s * s * (1 - u * 0.75) + 0.0400 * u * u - 0.0105 * Math.max(0, 1 - Math.abs(s) * 4.2) * Math.max(0, 1 - u * 1.5), -f];
    }, 0.0036);
    const m = ctx.box ? ctx.box(g, 1, 1, 1, K.fin("forged"), 0, 0, 0) : new T.Mesh(blade, K.fin("forged")); if (m) { m.geometry = blade; if (!m.parent) g.add(m); }
    // the treads a boot goes on, rolled over at the shoulders
    if (!lean) for (const s of [-1, 1]) K.bar(g, "shovel.tread", [[0.742, 0.0150, 0.0300, 0.0045], [0.750, 0.0150, 0.0300, 0.0045]], 8, K.fin("edge"), { x: s * 0.052, y: 0.002 });
    return finishMelee(ctx, K, g, [-1.030, 0.040], 0.08);
  };

  CBZ.weaponAppearance.crowbar = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group(), n = K.fine ? 5 : 3;
    // hexagon stock: a chisel at the hand's end, a gooseneck with a split claw at the other
    const neck = []; for (let i = 0; i <= n * 2; i++) { const a = Math.PI / 2 - i / (n * 2) * 2.62; neck.push([0.4330 + Math.cos(a) * 0.0460, -0.0460 + Math.sin(a) * 0.0460, 0.0112, 0.0112]); }
    K.bar(g, "crowbar.bar", [[-0.128, 0.0060, 0.0130, 0.0080], [-0.100, 0.0010, 0.0112, 0.0112], [-0.060, 0, 0.0112, 0.0112], [0.380, 0, 0.0112, 0.0112]].concat(neck.slice(0, -2)), 6, K.fin("paintRed"));
    K.bar(g, "crowbar.chisel", [[-0.157, 0.0160, 0.0160, 0.0010], [-0.146, 0.0120, 0.0152, 0.0042], [-0.127, 0.0058, 0.0132, 0.0083]], 6, K.fin("honed"));
    const e = neck[neck.length - 3], d = neck[neck.length - 1];
    for (const s of [-1, 1]) K.bar(g, "crowbar.claw" + s, [[e[0], e[1], 0.0064, 0.0114], [d[0], d[1], 0.0068, 0.0080], [d[0] - 0.0160, d[1] - 0.0070, 0.0062, 0.0040], [d[0] - 0.0300, d[1] - 0.0100, 0.0040, 0.0010]].map(function (q, i) { return q; }), 6, K.fin("honed"), { x: s * 0.0062, ry: s * 0.02 });
    return finishMelee(ctx, K, g, [-0.4790, -0.046], 0.04);
  };

  CBZ.weaponAppearance.baton = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group(), n = K.seg(16);
    // a side-handle baton: a long shaft with a grooved grip, the short handle turned with a knob
    const sh = [[0, -0.110], [0.0160, -0.110], [0.0182, -0.106], [0.0182, -0.098], [0.0166, -0.094]]; for (let i = 0; i < 5; i++) { const f = -0.090 + i * 0.015; sh.push([0.0176, f], [0.0176, f + 0.009], [0.0164, f + 0.011]); }
    K.lathe(g, "baton.shaft", sh.concat([[0.0174, 0.000], [0.0176, 0.460], [0.0160, 0.468], [0, 0.470]]), n, K.fin("polymer"), 0, 0, 0);
    K.lathe(g, "baton.collar", [[0.0178, 0.020], [0.0212, 0.023], [0.0212, 0.057], [0.0178, 0.060]], n, K.fin("rubber"), 0, 0, 0);
    K.lathe(g, "baton.handle", [[0, -0.130], [0.0150, -0.130], [0.0184, -0.125], [0.0184, -0.117], [0.0148, -0.110], [0.0140, -0.070], [0.0150, -0.036], [0.0170, -0.010]], K.seg(14), K.fin("polymer"), 0, 0, -0.040, { axis: "y" });
    return finishMelee(ctx, K, g, [-0.47], 0.05);
  };

  /* A PHONE'S: the same things, same length, same grip and point, in a few
     dozen triangles each: [point, grip z, draw]. */
  const round = function (K, g, key, f0, f1, r0, r1, sides, fin, y) { K.bar(g, key, [[f0, y || 0, r0, r0], [f1, y || 0, r1, r1]], sides, K.fin(fin)); };
  const PLAIN = {
    bat: [[-0.70], 0.08, function (K, g) {
      K.lathe(g, "bat.wood", [[0, -0.2225], [0.0272, -0.217], [0.0276, -0.208], [0.0142, -0.176], [0.0140, 0.080], [0.0215, 0.320], [0.0358, 0.580], [0.0338, 0.684], [0, 0.700]], 10, K.fin("ash"), 0, 0, 0);
      K.lathe(g, "bat.tape", [[0.0163, -0.182], [0.0163, 0.080]], 10, K.fin("tape"), 0, 0, 0);
    }],
    knife: [[-0.2875], 0.06, function (K, g) {
      K.blade(g, "knife", [[0.010, 0.0175, -0.0120, -0.0225, 0.0036], [0.196, 0.0175, -0.0110, -0.0226, 0.0036], [0.2875, -0.0030, -0.0032, -0.0034, 0.0002]], K.fin("forged"), K.fin("honed"));
      K.prof(g, "knife.guard", [[0.006, -0.034], [0.020, -0.034], [0.020, 0.034], [0.006, 0.034]], 0.026, K.fin("parker"), { bevel: 0 });
      K.bar(g, "knife.handle", [[0.008, 0, 0.0170, 0.0220], [-0.130, 0, 0.0170, 0.0220]], 4, K.fin("leather"));
    }],
    machete: [[-0.552, 0.004], 0.07, function (K, g) {
      K.blade(g, "machete", [[0.000, 0.0165, -0.0150, -0.0200, 0.0032], [0.440, 0.0224, -0.0385, -0.0495, 0.0028], [0.530, 0.0168, -0.0235, -0.0330, 0.0023], [0.552, 0.0040, 0.0010, -0.0020, 0.0010]], K.fin("forged"), K.fin("honed"));
      K.prof(g, "machete.grip", [[0.016, 0.0165], [-0.146, 0.0165], [-0.150, -0.0310], [-0.118, -0.0200], [0.016, -0.0190]], 0.0270, K.fin("hickory"), { bevel: 0 });
    }],
    katana: [[-0.934, 0.0525], 0.09, function (K, g) {
      const mid = function (f) { const t = sat((f - 0.02) / 0.914); return 0.002 + 0.040 * t * t * (0.55 + 0.45 * t); }, secs = [];
      for (let i = 0; i < 6; i++) { const f = 0.020 + 0.176 * i, m = mid(f), h = lerp(0.0150, 0.0110, i / 5); secs.push([f, m + h, m - h * 0.32, m - h, 0.0034, 0.0030]); }
      secs.push([0.934, mid(0.934) + 0.0105, mid(0.934) + 0.0103, mid(0.934) + 0.0101, 0.0002]);
      K.blade(g, "katana", secs, K.fin("edge"), K.fin("honed"));
      K.prof(g, "katana.tsuba", K.arc(0, 0, 0.0435, 0, Math.PI * 2, 8).slice(0, -1), 0.0100, K.fin("iron"), { axis: "z", bevel: 0, z: -0.022 });
      K.bar(g, "katana.tsuka", [[0.014, 0, 0.0150, 0.0195], [-0.271, 0, 0.0150, 0.0195]], 6, K.fin("cord"));
    }],
    sword: [[-0.88], 0.08, function (K, g) {
      for (const s of [1, -1]) K.blade(g, "sword" + s, [[0.012, 0, 0.0062 * s, 0.0225 * s, 0.0028, 0.0047], [0.760, 0, 0.0030 * s, 0.0140 * s, 0.0046, 0.0047], [0.880, 0, 0.0002 * s, 0.0003 * s, 0.0002, 0.0002]], K.fin("edge"), K.fin("honed"));
      K.prof(g, "sword.guard", [[0.002, 0], [0.018, -0.090], [0.034, -0.086], [0.027, 0], [0.034, 0.086], [0.018, 0.090]], 0.0230, K.fin("brass"), { bevel: 0 });
      K.bar(g, "sword.grip", [[0.004, 0, 0.0145, 0.0185], [-0.190, 0, 0.0130, 0.0165]], 6, K.fin("leather"));
      K.prof(g, "sword.pommel", K.arc(-0.207, 0, 0.0270, 0, Math.PI * 2, 8).slice(0, -1), 0.0240, K.fin("brass"), { bevel: 0 });
    }],
    hatchet: [[-0.37], 0.06, function (K, g) {
      const bit = function (v) { v.x *= lerp(0.06, 1, sat((v.y + 0.112) / 0.144)); };
      K.prof(g, "hatchet.haft", [[0.350, 0.0165], [-0.106, 0.0120], [-0.106, -0.0290], [0.350, -0.0200]], 0.0250, K.fin("hickory"), { bevel: 0 });
      K.prof(g, "hatchet.head", [[0.264, 0.0320], [0.340, 0.0320], [0.360, -0.0880], [0.244, -0.0880]], 0.0400, K.fin("forged"), { bevel: 0, warp: bit });
      K.prof(g, "hatchet.edge", [[0.244, -0.0880], [0.360, -0.0880], [0.370, -0.1120], [0.234, -0.1120]], 0.0400, K.fin("honed"), { bevel: 0, warp: bit });
    }],
    pickaxe: [[-0.69], 0.08, function (K, g) {
      K.bar(g, "pick.haft", [[-0.160, 0, 0.0170, 0.0250], [0.680, 0, 0.0200, 0.0290]], 4, K.fin("hickory"));
      K.bar(g, "pick.head", [[0.586, -0.272, 0.0030, 0.0030], [0.626, -0.140, 0.0150, 0.0190], [0.640, 0, 0.0300, 0.0360], [0.626, 0.140, 0.0180, 0.0170], [0.586, 0.272, 0.0320, 0.0020]], 4, K.fin("forged"));
    }],
    crowbar: [[-0.4790, -0.046], 0.04, function (K, g) {
      K.bar(g, "crowbar.bar", [[-0.157, 0.0160, 0.0190, 0.0014], [-0.100, 0.0010, 0.0140, 0.0140], [0.433, 0, 0.0140, 0.0140], [0.479, -0.046, 0.0140, 0.0140], [0.432, -0.0960, 0.0190, 0.0030]], 4, K.fin("paintRed"));
    }],
    baton: [[-0.47], 0.05, function (K, g) {
      round(K, g, "baton.shaft", -0.110, 0.470, 0.0180, 0.0176, 6, "polymer");
      K.bar(g, "baton.handle", [[0.040, -0.010, 0.0170, 0.0170], [0.040, -0.104, 0.0145, 0.0145], [0.040, -0.114, 0.0190, 0.0190], [0.040, -0.130, 0.0180, 0.0180]], 6, K.fin("polymer"));
    }],
  };
  if (CBZ.isMobileDevice) for (const id in PLAIN) CBZ.weaponAppearance[id] = function (ctx) {
    const K = kitFor(ctx), g = new ctx.THREE.Group(), P = PLAIN[id]; P[2](K, g); return finishMelee(ctx, K, g, P[0], P[1]);
  };
})();
