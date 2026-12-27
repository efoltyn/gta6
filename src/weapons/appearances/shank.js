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
    // where the fist is on it (entities/carry.js wield); the honed side to the knuckles
    g.userData.fist = { at: [0, Y0, WRAP0 + WRAP_LEN * 0.5], box: [0.0235 * OVAL[0], 0.0235 * OVAL[1], WRAP_LEN * 0.5], roll: Math.PI / 2, rest: 0.16 };

    /* THE ANCHORS (contract: sidearm.js). A blade has no bore: `muzzle` is
       the POINT (the business end), its -Z the way it stabs. The grip is the
       wrap's centre; its quat keeps +Y UP like every grip (the fist closes
       round a level handle), and the handle's own axis rides along as `axis`,
       running from the butt toward the point (-Z). */
    g.userData.grips = { handle: { z: WRAP0 + WRAP_LEN * 0.5, y: Y0, w: 0.047 * OVAL[0], h: 0.047 * OVAL[1], round: true }, support: null, hold: null };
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
})();
