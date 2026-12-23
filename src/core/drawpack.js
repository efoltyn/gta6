/* ============================================================
   core/drawpack.js: A PHONE IS SENT ONLY WHAT ITS LENS HOLDS.

   THE WASTE (measured 2026-12-22, phone profile, downtown at 28,-700
   looking along +x): 2.45 million triangles in 551 draws. The city is
   merged for the draw COUNT: a pool of 2,770 window bars, a street grid of
   75,000 triangles, a block's trim in one mesh. Each is judged whole, so one
   corner of it in the picture draws all of it. A phone held upright sees 30
   degrees across; five sixths of those triangles were beside or behind it,
   and half of the rest were less than a pixel thick (roof drains from the
   street, a fish 440 m off under the sea).

   THE FIX. Every pool (InstancedMesh) and every big indexed mesh is divided
   once, soon after its first draw, into CLUSTERS: its instances or triangles by
   ground cell and by thickness. Each frame the clusters are asked the only
   two questions that matter (is it in the lens; is it thick enough to be
   seen), and what the renderer is given for that one draw is a compact
   buffer holding just those: `instanceMatrix`/`instanceColor`/`count` of a
   pool, `index`/`drawRange` of a mesh. A thing with nothing left is not
   drawn at all.

   IT IS EXACT, NOT A FAR COPY. The vertices, the materials and the order of
   draws are the game's own; nothing changes shape at a distance. What goes
   is outside the frustum, or thinner than half a CSS pixel (MIN_PX).

   NOBODY ELSE NEEDS TO KNOW. The owner's arrays are put back when the frame
   is drawn (end), so every setMatrixAt, raycast, count or index in the game
   reads what it always read. An owner that rewrites its pool is followed by
   the version it bumps; one that rewrites it every frame (people, traffic)
   is gathered every frame, instance by instance.

   A NEW STREET IS NOT DIVIDED IN ONE FRAME. Two milliseconds of each frame go
   to it (tune.poolMs, tune.meshMs), a big mesh over several frames; what waits
   is drawn whole, as it would be without this file.

   Tried on 22 Dec 2026 and taken out: pieces of one shape and one paint
   (roofs, sills, steps) gathered into one draw a frame; the same picture
   downtown, 419 draws to 399, no time saved.

   Another camera (the CCTV feed, the phone's own lens, the water's mirror)
   is given the whole thing, as before. Phones only, Gang City and Frontier
   (game mode "city"; the others by name, see wanted), the WebGL renderer.

   CBZ.CONFIG.DRAW_PACK           on or off, in a running page too, or ?cfg_DRAW_PACK=1, =0; the default is the first line below
   userData.packAll  = true       this mesh is never divided
   userData.packGrow = 4          its shader moves its corners, never more than this many metres: it can be
   userData.packReach = 70        a small-printed thing, not drawn from farther than this (a large one: each of its pieces)
   userData.packSelf  = f(V, o)   its owner knows better than clusters what of it is in the lens (the sea,
                                  world/water_spec.js): gives { i: index, k: how much of it }, 0 for nothing, null for all
   userData.packFar  = 1          a building's fittings: gone where the building stands as its far copy
   userData.packNear = 0.04       it has a plain form that is this many metres off its own shape (CBZ.plainForms, below): drawn
                                  itself only as near as that can be seen, one CSS pixel; past it the plain form stands
   userData.packAbove = 1         it lies flat on a roof: not drawn for an eye below that roof
   CBZ.drawPack.stats()           what the last frame did
   three's side: vendor/three.r187.js projectObject asks globalThis.__cbzPack
   after its own frustum test (next to __cbzFar). tools/draw-budget-check.mjs
   holds five downtown views under their budget; tools/drawpack-check.mjs holds
   what is drawn; tools/diet-page.js does it in the page, with rockets.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE || !THREE.InstancedMesh) return;
  if (CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK == null) CBZ.CONFIG.DRAW_PACK = true;   // on since a struck building gives up the same pieces and draws the same picture both ways (tools/diet-page.js, 22 Dec)

  /* A BOX SHOWS THREE OF ITS SIX SIDES, A TUBE HALF OF ITS ROUND. These two shapes are drawn by what can be seen of them:
     each turns the sides it has towards the eye in its vertex shader. The box holds all six (rays, another camera, a tablet
     get the whole box, mirrored on itself, which is the same box); the pack sends the first three. What is in the picture
     is the same picture.
       CBZ.shape.box(), .tube()    the geometry: 1 x 1 x 1 about its middle, the tube's axis y
       CBZ.shape.mat(m, tube)      a material of it, for pools of nothing else */
  const TURN_BOX = "\nvec3 cbzP = position;\n#ifdef USE_INSTANCING\n{ mat4 cbzM = modelMatrix * instanceMatrix; vec3 cbzD = cameraPosition - cbzM[3].xyz, cbzS = vec3( dot( cbzD, cbzM[0].xyz ) < 0.0 ? -1.0 : 1.0, dot( cbzD, cbzM[1].xyz ) < 0.0 ? -1.0 : 1.0, dot( cbzD, cbzM[2].xyz ) < 0.0 ? -1.0 : 1.0 );\n" +
    "  if ( cbzS.x * cbzS.y * cbzS.z < 0.0 ) { vec3 cbzN = abs( normal ); cbzP = cbzN.x > 0.5 ? position.xzy : cbzN.y > 0.5 ? position.zyx : position.yxz; }\n  cbzP *= cbzS; objectNormal *= cbzS; }\n#endif\n";
  // (its corner 0..: position.xz is the way round from the side that faces the eye, position.y the end; normal.y 1: the lid)
  const TURN_TUBE = "\nvec3 cbzP = position;\n#ifdef USE_INSTANCING\n{ mat4 cbzM = modelMatrix * instanceMatrix; vec3 cbzD = cameraPosition - cbzM[3].xyz; float cbzE = dot( cbzD, cbzM[1].xyz ) < 0.0 ? -1.0 : 1.0;\n" +
    "  vec2 cbzF = vec2( dot( cbzD, cbzM[0].xyz ) / max( dot( cbzM[0].xyz, cbzM[0].xyz ), 1e-9 ), dot( cbzD, cbzM[2].xyz ) / max( dot( cbzM[2].xyz, cbzM[2].xyz ), 1e-9 ) ); cbzF /= max( length( cbzF ), 1e-6 ); vec2 cbzQ = position.xz; if ( normal.y > 0.5 ) { cbzP.y *= cbzE; cbzQ.x *= cbzE; objectNormal.y *= cbzE; }\n" +
    "  cbzP.xz = vec2( cbzQ.x * cbzF.y + cbzQ.y * cbzF.x, cbzQ.y * cbzF.y - cbzQ.x * cbzF.x ); if ( normal.y < 0.5 ) objectNormal = vec3( cbzP.x * 2.0, 0.0, cbzP.z * 2.0 ); }\n#endif\n";
  // A PANE OF GLASS: a box without its top and bottom (nobody sees them), so of its four sides two look at the eye, the sheet
  // and one edge. The sheet comes first in the index, whichever way the pane stands, and past PANE_M metres it is all that is sent.
  const TURN_PANE = "\nvec3 cbzP = position;\n#ifdef USE_INSTANCING\n{ mat4 cbzM = modelMatrix * instanceMatrix; vec3 cbzD = cameraPosition - cbzM[3].xyz; float cbzX = dot( cbzD, cbzM[0].xyz ) < 0.0 ? -1.0 : 1.0, cbzZ = dot( cbzD, cbzM[2].xyz ) < 0.0 ? -1.0 : 1.0;\n" +
    "  bool cbzT = dot( cbzM[2].xyz, cbzM[2].xyz ) < dot( cbzM[0].xyz, cbzM[0].xyz ); vec2 cbzQ = cbzT ? vec2( -cbzZ * position.z, cbzZ * position.x ) : cbzX * position.xz, cbzN = cbzT ? vec2( -cbzZ * normal.z, cbzZ * normal.x ) : cbzX * normal.xz;\n" +
    "  if ( abs( normal.z ) > 0.5 && ( cbzT ? cbzX * cbzZ > 0.0 : cbzX * cbzZ < 0.0 ) ) { cbzP.y = -cbzP.y; if ( cbzT ) { cbzQ.x = -cbzQ.x; cbzN.x = -cbzN.x; } else { cbzQ.y = -cbzQ.y; cbzN.y = -cbzN.y; } }\n" +
    "  cbzP.xz = cbzQ; objectNormal.xz = cbzN; }\n#endif\n", PANE_M = 30;
  const shapes = {}, turned = new Map();
  CBZ.shape = {
    box: function () {
      if (shapes.box) return shapes.box;
      const b = new THREE.BoxGeometry(1, 1, 1), x = Array.from(b.index.array), f = (i) => x.slice(i * 6, i * 6 + 6), g = new THREE.BufferGeometry();      // (three writes +x -x +y -y +z -z)
      g.setAttribute("position", b.attributes.position); g.setAttribute("normal", b.attributes.normal); g.setIndex(new THREE.BufferAttribute(new Uint16Array([].concat(f(0), f(2), f(4), f(1), f(3), f(5))), 1));
      g.computeBoundingSphere(); g.computeBoundingBox(); g._cbzHalf = 18; g._shared = true; return (shapes.box = g);
    },
    tube: function () {
      if (shapes.tube) return shapes.tube;
      const P = [], N = [], X = [], S = 4, at = (a) => [Math.sin(a) / 2, Math.cos(a) / 2];      // (+z is the side that faces the eye)
      for (let i = 0; i <= S; i++) { const q = at((i / S - 0.5) * Math.PI); for (const y of [-0.5, 0.5]) { P.push(q[0], y, q[1]); N.push(q[0] * 2, 0, q[1] * 2); } }
      for (let i = 0; i < S; i++) { const a = i * 2; X.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const o = P.length / 3; for (let i = 0; i < 8; i++) { const q = at(i / 8 * Math.PI * 2 + Math.PI / 2); P.push(q[0], 0.5, q[1]); N.push(0, 1, 0); }
      for (let i = 1; i < 7; i++) X.push(o, o + i, o + i + 1);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(X), 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.87); g._shared = true; return (shapes.tube = g);
    },
    // (a fresh one each time: the pools of glass write their own bounds on it)
    pane: function () {
      const b = new THREE.BoxGeometry(1, 1, 1), x = Array.from(b.index.array), f = (i) => x.slice(i * 6, i * 6 + 6), g = new THREE.BufferGeometry();
      g.setAttribute("position", b.attributes.position); g.setAttribute("normal", b.attributes.normal); g.setIndex(new THREE.BufferAttribute(new Uint16Array([].concat(f(0), f(4), f(1), f(5))), 1));
      g.computeBoundingBox(); g._cbzHalf = 12; g._cbzSheet = 6; return g;
    },
    paneMat: function (m) {
      const q = m.clone(); q._shared = true;
      q.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>" + TURN_PANE).replace("#include <begin_vertex>", "vec3 transformed = cbzP;"); };
      q.customProgramCacheKey = function () { return "cbz-pane-1"; };
      q.userData = Object.assign({}, m.userData, { cbzInstanceBounded: "in its box" }); return q;
    },
    mat: function (m, tube) {
      const key = m.uuid + (tube ? "|t" : "|b"); let q = turned.get(key); if (q) return q;
      q = m.clone(); q.name = tube ? "tube-half" : "box-three"; q._shared = true;
      q.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>" + (tube ? TURN_TUBE : TURN_BOX)).replace("#include <begin_vertex>", "vec3 transformed = cbzP;"); };
      q.customProgramCacheKey = function () { return tube ? "cbz-tube-1" : "cbz-box-1"; };
      q.userData = Object.assign({}, m.userData, { cbzInstanceBounded: "in its box" });      // (it turns inside its own bounds: core/instcull.js)
      turned.set(key, q); return q;
    },
  };

  const NOOP = THREE.Object3D.prototype.onBeforeRender;
  const MIN_PX = 0.5;          // thinner than this on the screen: not drawn (CSS pixels; at 0.7 the bars of a sash window went at 50 m, and you could tell)
  // CBZ.drawPack.tune, to try others in a running page. small, thin (px): a whole mesh on its own shorter, or thinner,
  // than this is not drawn (it is a draw of its own). poolMs, meshMs: time a frame for dividing pools, and big meshes.
  // A new street brings a hundred of them at once: what waits its turn is drawn whole, as it would be without all this
  const TUNE = { small: 3, thin: 1.2, poolMs: 1, meshMs: 1 };
  const SLACK = 0.07;          // rad: a cluster is packed this far outside the lens, so a slow turn re-uses the buffer
  const SLACK_M = 1.5;         // ... and this many metres
  const HOLD = 0.026, HOLD_M = 0.5;      // ... and asked again only when the lens has turned or moved this much since
  const CELL = 12, TALL = 8;   // m: a cluster's ground cell, and how high it is (small enough that a house stands before the whole of it)
  const THICK = [0.06, 0.11, 0.2, 0.36, 0.65, 1.2];      // m: thickness classes inside a cell (a window bar goes long before its wall)
  const MESH_MIN = 1200;       // triangles: a smaller mesh is judged whole
  const FEW = 96;              // a pool no bigger is asked instance by instance: no clusters to make
  const HOT_AFTER = 3;         // so is one rewritten this many times in a row (people, traffic, a street being built)
  const ASK_EVERY = 128;       // boxes or triangles of a big mesh between two looks at the clock: one mesh may take several frames

  /* ---- the lens of this frame ------------------------------------------- */
  const V = { on: false, frame: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0,
    th: 1, sh: 1, tv: 1, sv: 1, th2: 1, sh2: 1, tv2: 1, sv2: 1, th1: 1, sh1: 1, tv1: 1, sv1: 1, epoch: 0, ex: 1e9, ey: 0, ez: 0, efx: 0, efy: 0, efz: 0, eux: 0, euy: 0, euz: 0, eph: 0, oc: null, eoc: -1, ph: 700, sun: false, sx: 0, sz: 0, sr: 0, far: 1e9, limit: 1e9, fog: 1e9, flim: 1e9, efog: 0 };
  const S = { frame: 0, asked: 0, skipped: 0, pools: 0, meshes: 0, hot: 0, clusters: 0, behind: 0, repacks: 0, bytes: 0, sent: 0, whole: 0, ms: 0, built: 0, buildMs: 0, waiting: 0, waited: 0 };

  function lens(cam) {
    const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
    V.x = e[12]; V.y = e[13]; V.z = e[14];
    V.rx = e[0]; V.ry = e[1]; V.rz = e[2]; V.ux = e[4]; V.uy = e[5]; V.uz = e[6]; V.fx = -e[8]; V.fy = -e[9]; V.fz = -e[10];
    // (off the projection itself, so a view offset or a zoom is in it: the wider side of each axis)
    V.th = (1 + Math.abs(p[8])) / p[0]; V.tv = (1 + Math.abs(p[9])) / p[5];
    V.sh = Math.sqrt(1 + V.th * V.th); V.sv = Math.sqrt(1 + V.tv * V.tv);
    V.th2 = Math.tan(Math.min(1.5, Math.atan(V.th) + SLACK)); V.tv2 = Math.tan(Math.min(1.5, Math.atan(V.tv) + SLACK));
    V.sh2 = Math.sqrt(1 + V.th2 * V.th2); V.sv2 = Math.sqrt(1 + V.tv2 * V.tv2);
    V.ph = (window.innerHeight || 800) * p[5] / 2;
    V.far = CBZ.game && CBZ.game.mode === "city" && CBZ.sight && +CBZ.cityCullRadius > 0 ? (phone() && CBZ.cityHouseR > 0 ? CBZ.cityHouseR + 40 : CBZ.sight().detail + 50) : 1e9; V.limit = 1e9;      // (only the city has far copies)
    // past the fog's end a thing is one flat patch of the fog's own colour (a little
    // farther for a raised eye, whose air is thinner: core/sight.js reach)
    const F = CBZ.scene && CBZ.scene.fog; V.fog = F && F.isFog && F.far > 0 ? F.far * 1.06 + Math.max(0, V.y) * 2 : 1e9;
    // A LENS THAT HAS HARDLY MOVED ASKS NOTHING. What was chosen holds until it has
    // turned HOLD or gone HOLD_M (what is chosen has that much to spare)
    V.th1 = Math.tan(Math.min(1.5, Math.atan(V.th) + HOLD)); V.tv1 = Math.tan(Math.min(1.5, Math.atan(V.tv) + HOLD)); V.sh1 = Math.sqrt(1 + V.th1 * V.th1); V.sv1 = Math.sqrt(1 + V.tv1 * V.tv1);
    // (the houses round him as they stand in this very lens: core/viewscope.js)
    const Q = CBZ.CONFIG.DRAW_PACK_OCC === false ? null : CBZ.occ;
    V.oc = Q && Q.on && Math.abs(Q.x - V.x) + Math.abs(Q.y - V.y) + Math.abs(Q.z - V.z) < 0.05 && Q.fx * V.fx + Q.fy * V.fy + Q.fz * V.fz > 0.99999 ? Q : null;
    const oc = V.oc ? Q.stamp : -1; if (oc !== V.eoc) { V.eoc = oc; V.epoch++; }
    // what is out of the picture may still throw its shadow into it (a pool's picks; a mesh has an index of its own for that, castIndex below)
    const sun = CBZ.sun, R = CBZ.renderer, sc = sun && sun.shadow && sun.shadow.camera, t = sun && sun.target && sun.target.position;
    V.sun = !!(sun && sun.castShadow && R && R.shadowMap && R.shadowMap.enabled && sc && t);
    if (V.sun) { V.sx = t.x; V.sz = t.z; V.sr = Math.abs(sc.right || 110) * 1.42; }
    const sunny = V.sun !== V.esun || V.sun && (Math.abs(V.sx - V.esx) + Math.abs(V.sz - V.esz) > HOLD_M || V.sr !== V.esr);
    const C1 = Math.cos(HOLD), mx = V.x - V.ex, my = V.y - V.ey, mz = V.z - V.ez;
    if (mx * mx + my * my + mz * mz > HOLD_M * HOLD_M || V.fx * V.efx + V.fy * V.efy + V.fz * V.efz < C1 || V.ux * V.eux + V.uy * V.euy + V.uz * V.euz < C1 || Math.abs(V.ph - V.eph) > V.eph * 0.01 || V.far !== V.efar || Math.abs(V.fog - V.efog) > 5 || sunny) {
      V.epoch++; V.ex = V.x; V.ey = V.y; V.ez = V.z; V.efx = V.fx; V.efy = V.fy; V.efz = V.fz; V.eux = V.ux; V.euy = V.uy; V.euz = V.uz; V.eph = V.ph; V.efar = V.far; V.efog = V.fog; V.esun = V.sun; V.esx = V.sx; V.esz = V.sz; V.esr = V.sr;
    }
  }
  // (a far form has its fog turned down, world/terrain_overhaul.js: it is there to be seen past the end)
  const foggy = (m) => !!(m && !Array.isArray(m) && m.fog !== false && !m.isShaderMaterial && !(m.userData && m.userData._cbzFogScaled));
  // a ball in the lens, and thick enough to see? wide: with the slack
  function seen(x, y, z, r, thick, wide, cast) {
    const dx = x - V.x, dy = y - V.y, dz = z - V.z, m = wide ? r + SLACK_M : r;
    const f = dx * V.fx + dy * V.fy + dz * V.fz;
    let hit = f > -m && f - r <= V.flim;
    if (hit) {
      const A = dx * V.rx + dy * V.ry + dz * V.rz, B = dx * V.ux + dy * V.uy + dz * V.uz, a = Math.abs(A), b = Math.abs(B);
      hit = wide ? a <= f * V.th2 + m * V.sh2 && b <= f * V.tv2 + m * V.sv2 : a <= f * V.th + m * V.sh && b <= f * V.tv + m * V.sv;
      if (hit && V.oc !== null && f > 18 && V.oc.hid(A, B, f, r + (wide ? 2.2 : 0.4)) && !V.oc.indoors(x, y, z)) hit = false;
    }
    if (hit) {
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
      if (d > V.limit) return false;
      if (d <= 0.5 || thick * V.ph >= (wide ? MIN_PX * 0.85 : MIN_PX) * d) return true;
      hit = false;
    }
    return !!(cast && V.sun && Math.hypot(x - V.sx, z - V.sz) - r < V.sr);
  }

  /* ---- a pool's clusters -------------------------------------------------- */
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
  function protoOf(g, m) {
    let p = g._cbzProto;
    if (p) return p;
    // (a tree's picture card turns in its shader: what it can cover is its declared ball, world/treelod.js)
    if (m && m.userData && m.userData.cbzInstanceBounded === true && g.boundingSphere) { const s = g.boundingSphere, k = s.radius * 1.1547; return (g._cbzProto = { x: s.center.x, y: s.center.y, z: s.center.z, w: k, h: k, d: k }); }
    if (!g.boundingBox) g.computeBoundingBox();
    let b = g.boundingBox;
    // (an empty box may have been taken while its corners were away: once more, now they are here)
    if (b && !(b.max.x >= b.min.x) && g.attributes.position && g.attributes.position.count && held(g.attributes.position)) { g.boundingBox = null; g.computeBoundingBox(); b = g.boundingBox; }
    if (!b || !(b.max.x >= b.min.x)) return null;
    return (g._cbzProto = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2, w: b.max.x - b.min.x, h: b.max.y - b.min.y, d: b.max.z - b.min.z });
  }
  // instance i of a (column-major) matrix array, under the object's own matrix W: ball and thickness into I
  const I = { x: 0, y: 0, z: 0, r: 0, t: 0 };
  let GROW = 0;
  function inst(a, i, p, W, plain) {
    const o = i * 16;
    const sx = Math.sqrt(a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2]), sy = Math.sqrt(a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6]), sz = Math.sqrt(a[o + 8] * a[o + 8] + a[o + 9] * a[o + 9] + a[o + 10] * a[o + 10]);
    let A = p.w * sx, B = p.h * sy, D = p.d * sz;
    I.r = Math.sqrt(A * A + B * B + D * D) / 2;
    if (!(I.r > 1e-4)) { I.r = 0; return false; }
    // the middle of its three sizes: a bar is as thick as a bar, a pane as wide as a pane
    I.t = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D));
    let x = a[o] * p.x + a[o + 4] * p.y + a[o + 8] * p.z + a[o + 12], y = a[o + 1] * p.x + a[o + 5] * p.y + a[o + 9] * p.z + a[o + 13], z = a[o + 2] * p.x + a[o + 6] * p.y + a[o + 10] * p.z + a[o + 14];
    if (!plain) {
      const e = W.elements, k = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      x = X; y = Y; z = Z; I.r *= k; I.t *= k;
    }
    I.x = x; I.y = y; I.z = z; I.r += GROW;
    return true;
  }
  // (an array the GPU alone holds comes back when read, core/batch.js GO_ARRAY, and that waits for the GPU: not for this)
  const held = (a) => (!a ? null : a._cbzPkIndex ? a._cbzPkArr : a._cbzGO && a._cbzGone ? null : a.array);
  const isPlain = (W) => { const e = W.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };
  const sameM = (a, e) => { for (let i = 0; i < 16; i++) if (a[i] !== e[i]) return false; return true; };
  const klass = (t) => { let k = 0; while (k < 6 && t >= THICK[k]) k++; return k; };

  /* A PIECE OF A HOUSE GOES WITH ITS HOUSE. Sills, cornices and rails of forty houses are one merged mesh with the benches of the
     street between them (core/batch.js), and it was drawn as far as the benches: over the far copy of a house that had long
     gone (core/farcull.js), another house's worth of trim. Each piece knows its house now (null: the street's). */
  const NOBODY = [];
  function owners(C) {
    const Q = CBZ.occ; if (!Q || !Q.house) return (C.own = NOBODY); let any = false; const L = new Array(C.n).fill(null);
    for (let i = 0; i < C.n; i++) { const o = i * 5; if (C.b[o + 3] < 60 && (L[i] = Q.house(C.b[o], C.b[o + 1], C.b[o + 2], 1.3))) any = true; }
    return (C.own = any ? L : NOBODY);
  }
  const away = (h) => { const g = h.group; return !!(g && g._cbzFarcullHid === true && !g.visible && CBZ.metroBuiltCovers && CBZ.metroBuiltCovers(g)); };
  function Clusters(n) { this.own = null; this.box = null; this.f = false; this.n = n; this.b = new Float32Array(n * 5); this.at = new Uint32Array(n + 1); this.on = new Uint8Array(n); }
  /* CELL NUMBERS TO CLUSTER NUMBERS, in flat arrays that are kept and used again:
     a new street divides a hundred pools and meshes, and a Map of lists for each
     was more garbage than work. A cell's number is 32 bits: 12 of x, 12 of z, 5 of
     height, 3 of thickness (two cells that share one are one cluster, no harm). */
  function Table() { this.n = 0; this.cap = 1024; this.t = new Int32Array(1024); this.k = new Int32Array(1024); }
  Table.prototype.clear = function () { this.n = 0; this.t.fill(0); };
  Table.prototype.of = function (key) {
    const t = this.t, k = this.k, m = this.cap - 1; let h = Math.imul(key, 0x9E3779B1); h = (h ^ (h >>> 15)) & m;
    for (let v; (v = t[h]) !== 0; h = (h + 1) & m) if (k[h] === key) return v - 1;
    if (this.n * 2 >= this.cap) { this.grow(); return this.of(key); }
    t[h] = ++this.n; k[h] = key; return this.n - 1;
  };
  Table.prototype.grow = function () {
    const t = this.t, k = this.k; this.cap *= 2; this.t = new Int32Array(this.cap); this.k = new Int32Array(this.cap); const m = this.cap - 1;
    for (let i = 0; i < t.length; i++) if (t[i]) { let h = Math.imul(k[i], 0x9E3779B1); h = (h ^ (h >>> 15)) & m; while (this.t[h]) h = (h + 1) & m; this.t[h] = t[i]; this.k[h] = k[i]; }
  };
  const cellKey = (ix, iy, iz, k) => ((ix & 4095) << 20) | ((iz & 4095) << 8) | ((iy < 0 ? 0 : iy > 31 ? 31 : iy) << 3) | k;
  const more = (a, n) => { if (a.length >= n) return a; const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };

  const STAND = () => CBZ.CONFIG.DRAW_PACK_STAND !== false, letsOn = () => CBZ.CONFIG.DRAW_PACK_LETS !== false, LETS = () => letsOn() && !!SH.gl && !!cardList();      // (off until the colours have been looked at in the page: letsOn is the one place)
  const PT = new Table(); let pI = new Float32Array(4096), pC = new Int32Array(1024), pS = new Float64Array(1280);
  function buildPool(im, rec) {
    GROW = im.userData.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W);
    if (!a || !p) return false;
    pI = more(pI, n * 4); pC = more(pC, n); PT.clear();
    for (let i = 0; i < n; i++) {
      if (!inst(a, i, p, W, plain)) { pC[i] = -1; continue; }
      const had = PT.n, c = PT.of(cellKey(Math.floor(I.x / CELL), Math.floor(I.y / TALL) + 2, Math.floor(I.z / CELL), klass(I.t))), o = i * 4, u = c * 5;
      if (PT.n > had) { if (u + 5 > pS.length) pS = more(pS, u + 5); pS[u] = pS[u + 1] = pS[u + 2] = pS[u + 3] = pS[u + 4] = 0; }
      pI[o] = I.x; pI[o + 1] = I.y; pI[o + 2] = I.z; pI[o + 3] = I.r; pC[i] = c;
      pS[u] += I.x; pS[u + 1] += I.y; pS[u + 2] += I.z; pS[u + 3]++; if (I.t > pS[u + 4]) pS[u + 4] = I.t;
    }
    const m = PT.n, C = new Clusters(m), b = C.b, at = C.at;
    for (let c = 0; c < m; c++) { const u = c * 5, k = pS[u + 3]; b[u] = pS[u] / k; b[u + 1] = pS[u + 1] / k; b[u + 2] = pS[u + 2] / k; b[u + 3] = 0; b[u + 4] = pS[u + 4]; at[c + 1] = at[c] + k; }
    const B = C.box = new Float32Array(m * 6); for (let c = 0; c < m * 6; c++) B[c] = c % 6 < 3 ? 1e9 : -1e9;
    for (let i = 0; i < n; i++) {
      const c = pC[i]; if (c < 0) continue;
      const u = c * 5, o = i * 4, dx = pI[o] - b[u], dy = pI[o + 1] - b[u + 1], dz = pI[o + 2] - b[u + 2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) + pI[o + 3];
      if (r > b[u + 3]) b[u + 3] = r;
      const q = c * 6, e = pI[o + 3]; for (let j = 0; j < 3; j++) { const v = pI[o + j]; if (v - e < B[q + j]) B[q + j] = v - e; if (v + e > B[q + 3 + j]) B[q + 3 + j] = v + e; }
    }
    C.own = NOBODY; rec.C = C; rec.of = Int32Array.from(pC.subarray(0, n));      // (a pool's owner says himself how far his things are seen)
    rec.n = n; rec.k = -1; rec.epoch = -1;
    rec.W = plain ? null : W.elements.slice();
    return true;
  }

  /* ---- a mesh's clusters --------------------------------------------------- */
  /* Its triangles by cell; where the index runs in boxes of 24 corners (merged
     trim), by box, with the box's thickness. In pieces: startMesh, then scanMesh
     until it says it is done (it stops when its time is up), then endMesh.
     One at a time: they share MT and the run lists. */
  const MT = new Table(); let mS = new Float64Array(2048), rA = new Uint32Array(4096), rN = new Uint32Array(4096), rC = new Uint32Array(4096);
  function startMesh(o, x, pa) {
    const g = o.geometry, P = g.attributes.position, X = g.index;
    if (!x || !pa || P.isInterleavedBufferAttribute || P.itemSize < 3) return null;
    const W = o.matrixWorld.elements, q = P.normalized ? (pa instanceof Int16Array ? 1 / 32767 : pa instanceof Uint16Array ? 1 / 65535 : pa instanceof Int8Array ? 1 / 127 : pa instanceof Uint8Array ? 1 / 255 : 1) : 1;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, k = Math.max(Math.hypot(W[0], W[1], W[2]), Math.hypot(W[4], W[5], W[6]), Math.hypot(W[8], W[9], W[10]));
    if (!bb || !(k > 0)) return null;
    const ext = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * k, cell = Math.max(CELL, ext / 44) / k;      // (never more than 44 cells a side)
    MT.clear(); mS = more(mS, 8);
    // cluster 0: what has no size now. A piece of a building that is out just then (its corners all put on one
    // point, or its indices, core/batch.js) comes back in its own place without a word: drawn wherever the mesh is
    MT.of(-1); mS[0] = bb.min.x; mS[1] = bb.min.y; mS[2] = bb.min.z; mS[3] = bb.max.x; mS[4] = bb.max.y; mS[5] = bb.max.z; mS[6] = 1e6; mS[7] = 0;
    return { o: o, g: g, x: x, pa: pa, X: X, P: P, pv: P.version, st: P.itemSize, q: q, k: k, D: W[0] > 0 && W[5] > 0 && W[10] > 0 && Math.abs(W[1]) + Math.abs(W[2]) + Math.abs(W[4]) + Math.abs(W[6]) + Math.abs(W[8]) + Math.abs(W[9]) < 1e-9 ? new Uint8Array((X.count / 3 >> 1) + 1) : null, inv: 1 / cell, inh: k / Math.max(TALL, ext / 44 * TALL / CELL), x0: bb.min.x, y0: bb.min.y, z0: bb.min.z, i: 0, nI: X.count - X.count % 3, runs: 0, last: -1 };
  }
  function scanMesh(J, until) {
    const x = J.x, pa = J.pa, st = J.st, q = J.q, k = J.k, inv = J.inv, inh = J.inh, x0 = J.x0, y0 = J.y0, z0 = J.z0, nI = J.nI, D = J.D;
    let i = J.i, runs = J.runs, last = J.last, left = ASK_EVERY;
    while (i < nI) {
      if (--left < 0) { if (performance.now() >= until) break; left = ASK_EVERY; }
      let n = 3, lo = x[i], a0 = 1e30, a1 = 1e30, a2 = 1e30, b0 = -1e30, b1 = -1e30, b2 = -1e30, t = 1e6;
      if (i + 36 <= nI) { let hi = lo, j = i + 1; const e = i + 36; for (; j < e; j++) { const v = x[j]; if (v < lo) lo = v; else if (v > hi) hi = v; if (hi - lo > 23) break; } if (j === e && hi - lo === 23) n = 36; }
      if (n === 36) for (let v = lo * st, e = v + 24 * st; v < e; v += st) { const X = pa[v], Y = pa[v + 1], Z = pa[v + 2]; if (X < a0) a0 = X; if (X > b0) b0 = X; if (Y < a1) a1 = Y; if (Y > b1) b1 = Y; if (Z < a2) a2 = Z; if (Z > b2) b2 = Z; }
      else for (let j = i; j < i + 3; j++) { const v = x[j] * st, X = pa[v], Y = pa[v + 1], Z = pa[v + 2]; if (X < a0) a0 = X; if (X > b0) b0 = X; if (Y < a1) a1 = Y; if (Y > b1) b1 = Y; if (Z < a2) a2 = Z; if (Z > b2) b2 = Z; }
      const w = (b0 - a0) * q, h = (b1 - a1) * q, d = (b2 - a2) * q; let c = 0;
      if (w !== 0 || h !== 0 || d !== 0) {
        a0 *= q; a1 *= q; a2 *= q; b0 *= q; b1 *= q; b2 *= q;
        if (n === 36) t = Math.max(Math.min(w, h), Math.min(Math.max(w, h), d)) * k;
        const had = MT.n; c = MT.of(cellKey(Math.floor(((a0 + b0) / 2 - x0) * inv), Math.floor(((a1 + b1) / 2 - y0) * inh), Math.floor(((a2 + b2) / 2 - z0) * inv), klass(t)));
        const u = c * 8;
        if (MT.n > had) { if (u + 8 > mS.length) mS = more(mS, u + 8); mS[u] = a0; mS[u + 1] = a1; mS[u + 2] = a2; mS[u + 3] = b0; mS[u + 4] = b1; mS[u + 5] = b2; mS[u + 6] = t; mS[u + 7] = 0; }
        else { if (a0 < mS[u]) mS[u] = a0; if (a1 < mS[u + 1]) mS[u + 1] = a1; if (a2 < mS[u + 2]) mS[u + 2] = a2; if (b0 > mS[u + 3]) mS[u + 3] = b0; if (b1 > mS[u + 4]) mS[u + 4] = b1; if (b2 > mS[u + 5]) mS[u + 5] = b2; if (t > mS[u + 6]) mS[u + 6] = t; }
      }
      mS[c * 8 + 7] += n;
      if (D !== null) for (let j = i, e = i + n; j < e; j += 3) { const t3 = j / 3; D[t3 >> 1] |= faces(pa, x[j] * st, x[j + 1] * st, x[j + 2] * st) << ((t3 & 1) << 2); }
      if (c === last) rN[runs - 1] += n;
      else { if (runs >= rA.length) { rA = more(rA, runs + 1); rN = more(rN, runs + 1); rC = more(rC, runs + 1); } rA[runs] = i; rN[runs] = n; rC[runs] = c; runs++; last = c; }
      i += n;
    }
    J.i = i; J.runs = runs; J.last = last;
    return i >= nI;
  }
  function endMesh(J, rec) {
    const o = J.o, g = J.g, X = J.X, m = MT.n, R = J.runs; if (m - (mS[7] ? 0 : 1) < 2) return false;
    // THE INDEX KEEPS ITS OWN ORDER. city/collapse.js takes a struck tower's pieces out of a merged mesh by their
    // place in it (core/batch.js idxWrite). So a cluster is a list of runs in it: a box is one, and neighbours join
    const C = new Clusters(m), runs = new Uint32Array(R * 2), of = new Uint32Array(R);
    for (let i = 0; i < R; i++) { runs[i * 2] = rA[i]; runs[i * 2 + 1] = rN[i]; of[i] = rC[i]; }
    C.box = new Float32Array(m * 6); const E = o.matrixWorld.elements;
    for (let c = 0; c < m; c++) {
      const u = c * 8; { // (its box, in the world)
        const hx = (mS[u + 3] - mS[u]) / 2, hy = (mS[u + 4] - mS[u + 1]) / 2, hz = (mS[u + 5] - mS[u + 2]) / 2, mx = mS[u] + hx, my = mS[u + 1] + hy, mz = mS[u + 2] + hz;
        for (let k = 0; k < 3; k++) { const p = E[k] * mx + E[k + 4] * my + E[k + 8] * mz + E[k + 12], q = Math.abs(E[k]) * hx + Math.abs(E[k + 4]) * hy + Math.abs(E[k + 8]) * hz + (o.userData.packGrow || 0); C.box[c * 6 + k] = p - q; C.box[c * 6 + 3 + k] = p + q; }
      }
      _v.set((mS[u] + mS[u + 3]) / 2, (mS[u + 1] + mS[u + 4]) / 2, (mS[u + 2] + mS[u + 5]) / 2).applyMatrix4(o.matrixWorld);
      C.b[c * 5] = _v.x; C.b[c * 5 + 1] = _v.y; C.b[c * 5 + 2] = _v.z; C.b[c * 5 + 3] = Math.hypot(mS[u + 3] - mS[u], mS[u + 4] - mS[u + 1], mS[u + 5] - mS[u + 2]) / 2 * J.k + (o.userData.packGrow || 0); C.b[c * 5 + 4] = mS[u + 6];
      C.at[c + 1] = C.at[c] + mS[u + 7];
    }
    // (the index lives here now, not on the GPU, and shows itself only as before)
    if (!X._cbzGO) keepIndex(X, J.P, J.x);
    rec.C = C; rec.D = J.D; rec.runs = runs; rec.of = of; rec.T = J.x.constructor; rec.attr = X; rec.ver = X.version; rec.pos = J.P; rec.pv = J.pv; rec.k = -1; rec.epoch = -1;
    rec.src = X._cbzPkIndex ? null : J.x;
    rec.W = o.matrixWorld.elements.slice();
    return true;
  }

  /* A MERGED MESH'S INDEX, SEEN FROM OUTSIDE AS IT ALWAYS WAS. On a phone its
     arrays go once the GPU has them, corners and index together, and the game
     asks either one whether the mesh still has its shape (rays, cuts, the
     streamer's packing). The index is kept in JS now in place of the GPU's
     copy; anybody who asks while the corners are gone is told it is gone too.
     The renderer itself always gets it. */
  let drawing = 0;
  const INDEX = {
    configurable: true, enumerable: true,
    get: function () { const p = this._cbzPkPos; return !drawing && p && !p._cbzQ && !(p._cbzGO || p._cbzHeld ? p._cbzArr || p._cbzZ : p._cbzLazyAttr || p.array) ? null : this._cbzPkArr; },
    set: function (v) { if (v) this._cbzPkArr = v; },
  };
  function keepIndex(X, P, arr) {
    if (X._cbzUploaded) { freeGL(X); X._cbzUploaded = false; }
    X._cbzPkPos = P;
    // (it is only read when the lens has turned: between times it is held packed, core/heldpack.js, by the same door)
    if (CBZ.arrayDoor && CBZ.held && !X._cbzPkIndex) { X._cbzZ = null; X._cbzHeld = true; Object.defineProperty(X, "_cbzPkArr", CBZ.arrayDoor); }
    X._cbzPkArr = arr;
    if (!X._cbzPkIndex) { X._cbzPkIndex = true; Object.defineProperty(X, "array", INDEX); }
  }

  /* ---- which clusters, and is the buffer it has still right --------------- */
  // (the test of seen(), written out in the loop: twenty thousand of these a turn of the head)
  /* THE FACES THAT LOOK AWAY. A merged street is boxes, square to the streets, and of a box one sees three sides at the
     most and mostly two; the card threw the others away one by one, after it had worked out their corners. Each triangle
     has a word for the way it faces (FACE, four bits): the six ways of a square box, the four quarters between for posts
     and round things, and "any other", which is always sent. Of a piece that lies wholly to his left nothing that faces
     left is sent. A piece's `on` says it was picked (64) and which of the six ways can be seen in it. */
  const ANY = 10, SHOWS = new Uint16Array(64);
  for (let m = 0; m < 64; m++) {
    let w = 1 << ANY; for (let k = 0; k < 6; k++) if (m >> k & 1) w |= 1 << k;
    for (let q = 0; q < 4; q++) if (m >> (q & 1 ? 1 : 0) & 1 || m >> (q & 2 ? 5 : 4) & 1) w |= 1 << (6 + q);
    SHOWS[m] = w;
  }
  function faces(pa, a, b, c) {
    const ax = pa[a], ay = pa[a + 1], az = pa[a + 2], ux = pa[b] - ax, uy = pa[b + 1] - ay, uz = pa[b + 2] - az, vx = pa[c] - ax, vy = pa[c + 1] - ay, vz = pa[c + 2] - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, X = Math.abs(x), Y = Math.abs(y), Z = Math.abs(z), e = (X + Y + Z) * 1e-5;
    if (!(e > 0)) return ANY;
    if (Y <= e) return Z <= e ? (x > 0 ? 0 : 1) : X <= e ? (z > 0 ? 4 : 5) : 6 + (x > 0 ? 0 : 1) + (z > 0 ? 0 : 2);
    return X <= e && Z <= e ? (y > 0 ? 2 : 3) : ANY;
  }
  function mark(C, on, wide, cast) {
    const b = C.b, at = C.at, n = C.n, X = V.x, Y = V.y, Z = V.z, fx = V.fx, fy = V.fy, fz = V.fz, rx = V.rx, ry = V.ry, rz = V.rz, ux = V.ux, uy = V.uy, uz = V.uz;
    const th = wide ? V.th2 : V.th1, sh = wide ? V.sh2 : V.sh1, tv = wide ? V.tv2 : V.tv1, sv = wide ? V.sv2 : V.sv1, M = wide ? SLACK_M : HOLD_M, px = V.ph / (wide ? MIN_PX * 0.85 : MIN_PX), lim = V.limit, flim = V.flim, sun = cast && V.sun;
    const oc = V.oc, ow = wide ? 2 : 0.4, own = C.own || owners(C), mine = own !== NOBODY, box = C.box, turned = C.f && box !== null && !sun;
    let k = 0, ok = 1;
    for (let i = 0, o = 0; i < n; i++, o += 5) {
      const r = b[o + 3], m = r + M, dx = b[o] - X, dy = b[o + 1] - Y, dz = b[o + 2] - Z, f = dx * fx + dy * fy + dz * fz;
      let hit = 0;
      if (f > -m && f - m <= flim) {
        const a = dx * rx + dy * ry + dz * rz, c = dx * ux + dy * uy + dz * uz, A = f * th + m * sh, B = f * tv + m * sv;
        if (a <= A && a >= -A && c <= B && c >= -B) {
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - m; if (d <= 0.5 || (b[o + 4] * px >= d && d <= lim)) hit = 1;
          // (behind a house there is nothing to see. Nearer than eighteen metres one may look in at a window)
          if (hit && oc !== null && f > 18 && (box !== null ? oc.box(box, i * 6, ow) : oc.hid(a, c, f, r + ow)) && !(box !== null ? oc.indoors((box[i * 6] + box[i * 6 + 3]) / 2, (box[i * 6 + 1] + box[i * 6 + 4]) / 2, (box[i * 6 + 2] + box[i * 6 + 5]) / 2, (box[i * 6 + 3] - box[i * 6]) / 2, (box[i * 6 + 4] - box[i * 6 + 1]) / 2, (box[i * 6 + 5] - box[i * 6 + 2]) / 2) : oc.indoors(b[o], b[o + 1], b[o + 2]))) { hit = 0; S.behind += at[i + 1] - at[i]; }
          if (hit && mine && own[i] !== null && f > 60 && away(own[i])) hit = 0;
        }
      }
      if (!hit && sun && Math.hypot(b[o] - V.sx, b[o + 2] - V.sz) - r < V.sr + (wide ? 8 : 0)) hit = 1;
      if (hit) {
        hit = 127;
        if (turned) { const q = i * 6; hit = 64 | (X > box[q] - M ? 1 : 0) | (X < box[q + 3] + M ? 2 : 0) | (Y > box[q + 1] - M ? 4 : 0) | (Y < box[q + 4] + M ? 8 : 0) | (Z > box[q + 2] - M ? 16 : 0) | (Z < box[q + 5] + M ? 32 : 0); }
      }
      if (wide) on[i] = hit; else if (hit & ~on[i]) ok = 0;
      if (hit) k += at[i + 1] - at[i];
    }
    S.clusters += n;
    return wide || ok ? k : -k;
  }
  function choose(rec, cast) {
    if (rec.epoch === V.epoch && rec.lim === V.limit && rec.flim === V.flim) return rec.need;
    rec.epoch = V.epoch; rec.lim = V.limit; rec.flim = V.flim;
    const C = rec.C, r = mark(C, C.on, false, cast), need = Math.abs(r);
    rec.need = need;
    if (!need) return 0;
    let ok = rec.k >= 0 && r > 0;
    if (ok && rec.k > need * 2 + 600) { if (++rec.fat > 12) ok = false; } else rec.fat = 0;      // (much more in it than the lens holds, for a while: pack it again)
    if (!ok) { rec.want = mark(C, C.on, true, cast); rec.k = -1; rec.fat = 0; }
    return need;
  }
  function freeGL(attr) {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext(), M = self.__cbzGLAttr, K = M && gl && M.get(gl);      // (three's own keeper of buffers)
    if (K && K.remove) { try { K.remove(attr); } catch (e) {} }
  }
  /* BOUND TO WHAT IS GONE. Three binds a geometry once and renews it when an attribute is another OBJECT. core/heldpack.js takes
     what the packer has made off the card after 15 s in which nobody drew it (leave), and a picks' buffer is then made anew,
     another object. The corners of a sheet and a list of packets are not: the same object came back with another buffer, the
     geometry stayed bound to the one that was gone, and drew what had been in it. Flowers at a gate stood there as the heads of
     traffic signals (r104), and a part that joined a sheet after he had been away had another's corners.
     They stay on the card now for as long as the packer keeps them (_cbzSheet; tidy and letsTidy give them up), and should
     anybody take one all the same, it comes back as another object. onCard(g, k): is g's k still the buffer it was bound to. */
  function stays(a) { a.setUsage(THREE.DynamicDrawUsage); a._cbzPack = a._cbzKeep = a._cbzSheet = true; a._cbzBuf = null; return a; }
  function onCard(g, k) {
    const a = g.attributes[k], K = cardList(), d = K && K.get(a), b = d ? d.buffer : null; if (a._cbzBuf === null) { a._cbzBuf = b; return a; } if (b === a._cbzBuf) return a;
    freeGL(a); const n = stays(new a.constructor(a.array, a.itemSize, a.normalized)); if (a.meshPerAttribute) n.meshPerAttribute = a.meshPerAttribute; g.setAttribute(k, n); if (n.isInstancedBufferAttribute) g._maxInstanceCount = undefined; return n;
  }
  // a buffer for n items; grown by half again, the old one given back
  function room(rec, slot, n, size, T, Attr) {
    let a = rec[slot];
    if (a && a.array.length >= n * size && a.array.constructor === T) return a;
    if (a) freeGL(a);
    a = rec[slot] = new Attr(new T(Math.max(16, Math.ceil(n * 1.4)) * size), size);
    a.setUsage(THREE.DynamicDrawUsage); a._cbzPack = true;
    return a;
  }
  function sent(a, n) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; S.bytes += n * a.array.BYTES_PER_ELEMENT; S.repacks++; }

  /* ONE SHEET FOR WHAT MOVES. Every set of body parts, every kind of car is a pool that is
     written again in each frame, and each sent its picks by itself: 44 pieces a frame on the
     first minute of Frontier, two kilobytes apiece (looks/r84), up to 140. A piece costs an
     iPhone far more than its bytes: the page's words go to another process, and a buffer the
     card may still be reading has to be set aside for it. So the pools that move have their
     picks in one buffer, each in a place of its own that stays its own: sixteen numbers for
     where it is, four for its colour, four for what else it carries (a page of pictures).
     What was written in a frame goes up once, after the whole scene has been asked and before
     anything is drawn (three calls shadowMap.render there, whether or not the sun casts), in
     as few ranges as it lies in.
     What stands still keeps its own buffer, as before. */
  const LINE = 24, GAP = 48;                   // numbers a place; places between two ranges that are cheaper sent along than apart
  const SH = { buf: null, arr: null, cap: 0, end: 0, holes: [], recs: new Set(), wet: [], need: 0, on: false };
  function sheetFits(rec, im) {
    if (!SH.on) return false;
    const q = im.instanceMatrix, c = im.instanceColor;
    if (!(rec.runs >= HOT_AFTER || q.usage === THREE.DynamicDrawUsage) || !(q.array instanceof Float32Array)) return false;
    if (c && (c.itemSize > 4 || c.normalized || !(c.array instanceof Float32Array))) return false;
    let e = 0;
    if (rec.x) for (const k of rec.x) { const a = im.geometry.attributes[k]; e += a.itemSize; if (a.normalized || a.gpuType !== undefined && a.gpuType !== THREE.FloatType || !(a.array instanceof Float32Array)) return false; }
    return e <= 4;
  }
  function views(rec, im) {
    const at = rec.at * LINE, V4 = (n, o) => { const a = new THREE.InterleavedBufferAttribute(SH.buf, n, at + o); a._cbzPack = true; return a; };
    rec.m = V4(16, 0); rec.c = im.instanceColor ? V4(im.instanceColor.itemSize, 16) : null;
    let o = 20; if (rec.x) for (const k of rec.x) { const n = im.geometry.attributes[k].itemSize; rec["x_" + k] = V4(n, o); o += n; }
  }
  function hole(at, n) {                       // a place given back, joined to the ones beside it
    const H = SH.holes; let i = 0; while (i < H.length && H[i][0] < at) i++;
    H.splice(i, 0, [at, n]);
    if (i + 1 < H.length && at + n === H[i + 1][0]) { H[i][1] += H[i + 1][1]; H.splice(i + 1, 1); }
    if (i > 0 && H[i - 1][0] + H[i - 1][1] === at) { H[i - 1][1] += H[i][1]; H.splice(i, 1); }
    const L = H[H.length - 1]; if (L && L[0] + L[1] === SH.end) { SH.end = L[0]; H.pop(); }
  }
  function leaveSheet(rec) {
    if (!(rec.room > 0)) return;
    hole(rec.at, rec.room); rec.room = 0; SH.recs.delete(rec);
    rec.m = rec.c = null; if (rec.x) for (const k of rec.x) rec["x_" + k] = null;
  }
  function spot(n) {
    const H = SH.holes;
    for (let i = 0; i < H.length; i++) if (H[i][1] >= n) { const at = H[i][0]; if (H[i][1] === n) H.splice(i, 1); else { H[i][0] += n; H[i][1] -= n; } return at; }
    if (SH.end + n > SH.cap) return -1;
    const at = SH.end; SH.end += n; return at;
  }
  // room for n places on it. False: there is none now, he goes by himself this once, and the next picture has a larger sheet
  function onSheet(rec, im, n) {
    if (rec.room >= n) { if (!rec.c !== !im.instanceColor) views(rec, im); return true; }
    const want = (Math.ceil(n * 1.4) + 7) & ~7;
    if (rec.room > 0) leaveSheet(rec);
    const at = SH.buf ? spot(want) : -1;
    if (at < 0) { SH.need += want; return false; }
    dropOwn(rec);
    rec.at = at; rec.room = want; rec.im = im; SH.recs.add(rec); views(rec, im);
    return true;
  }
  /* Before a picture is begun, never in one: whoever has been asked already draws from the
     sheet as it was. Who has not been drawn for ten seconds gives his place up; then a
     sheet as large as was wanting. */
  function growSheet() {
    const need = SH.need; SH.need = 0;
    for (const q of SH.recs) if (V.frame - q.seen > 600) { leaveSheet(q); q.k = -1; q.pk = null; q.epoch = -1; }
    if (SH.buf && SH.end + need <= SH.cap) return;
    const cap = Math.max(1024, Math.ceil((SH.end + need) * 1.5)), arr = new Float32Array(cap * LINE), old = SH.buf;
    if (SH.arr) arr.set(SH.arr.subarray(0, SH.end * LINE));
    SH.buf = new THREE.InstancedInterleavedBuffer(arr, LINE, 1); SH.buf.setUsage(THREE.DynamicDrawUsage); SH.buf._cbzSheet = true;
    SH.arr = arr; SH.cap = cap; SH.wet.length = 0;
    for (const q of SH.recs) views(q, q.im);
    if (old) cardList().remove(old);
  }
  const cardList = () => self.__cbzGLAttr && self.__cbzGLAttr.get(SH.gl) || null;
  function flush() {
    const W = SH.wet, K = W.length ? cardList() : null; if (!K) return;
    const on = K.get(SH.buf), gl = SH.gl; if (!on || !on.buffer) return;        // (not on the card yet: it goes up whole when it is first asked for)
    W.sort((a, b) => a[0] - b[0]);
    let a = W[0][0], b = W[0][1];
    gl.bindBuffer(gl.ARRAY_BUFFER, on.buffer);
    const send = () => { gl.bufferSubData(gl.ARRAY_BUFFER, a * LINE * 4, SH.arr, a * LINE, (b - a) * LINE); S.bytes += (b - a) * LINE * 4; S.repacks++; };
    for (let i = 1; i < W.length; i++) { if (W[i][0] <= b + GAP) { if (W[i][1] > b) b = W[i][1]; } else { send(); a = W[i][0]; b = W[i][1]; } }
    send(); W.length = 0;
  }

  // what a pool carries per instance besides three's own two (a pinned picture, a tile): the same picks, in the same order
  function extras(rec, im, pick, n) {
    rec.xv = 0;
    for (const k of rec.x) {
      const q = im.geometry.attributes[k], sz = q.itemSize, src = q.array, out = room(rec, "x_" + k, n, sz, src.constructor, THREE.InstancedBufferAttribute), d = out.array;
      out.normalized = q.normalized; if (q.gpuType !== undefined) out.gpuType = q.gpuType; rec.xv += q.version;
      for (let w = 0; w < n; w++) { const u = pick[w] * sz, v = w * sz; for (let e = 0; e < sz; e++) d[v + e] = src[u + e]; }
      sent(out, n * sz);
    }
  }
  let picks = new Uint32Array(1024);
  const pickRoom = (n) => { if (picks.length < n) picks = new Uint32Array(n * 2); return picks; };
  /* IN THE OWNER'S OWN ORDER, never cluster by cluster. Two panes of glass one
     behind the other blend by who comes first, and of two surfaces in one plane
     the later wins: gathered by cluster, a broken building's inside was another
     picture (593 places of 8 px, the same frozen moment drawn both ways). */
  function gather(rec, im) {
    leaveSheet(rec);
    const on = rec.C.on, of = rec.of, N = rec.n, n = rec.want, src = im.instanceMatrix.array, col = im.instanceColor, out = room(rec, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute), d = out.array;
    const ca = col && col.array, cs = col ? col.itemSize : 0, co = ca ? room(rec, "c", n, cs, ca.constructor, THREE.InstancedBufferAttribute) : null, P = rec.x ? pickRoom(n) : null;
    if (co) co.normalized = col.normalized;
    let w = 0;
    for (let i = 0; i < N; i++) {
      const c = of[i]; if (c < 0 || !on[c]) continue;
      const s = i * 16, t = w * 16; for (let e = 0; e < 16; e++) d[t + e] = src[s + e];
      if (co) { const u = i * cs, v = w * cs; for (let e = 0; e < cs; e++) co.array[v + e] = ca[u + e]; }
      if (P) P[w] = i; w++;
    }
    sent(out, w * 16); if (co) sent(co, w * cs);
    if (P) extras(rec, im, P, w);
    rec.k = w; rec.cv = col ? col.version : -1;
  }
  function gatherIndex(rec) {
    const on = rec.C.on, of = rec.of, R = rec.runs, n = rec.want, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, out = room(rec, "i", n, 1, rec.T, THREE.BufferAttribute), d = out.array;
    let w = 0;
    for (let i = 0, N = of.length, D = rec.D; i < N; i++) if (on[of[i]]) {
      const a = R[i * 2], m = R[i * 2 + 1], way = on[of[i]];
      if (way !== 127) { const W = SHOWS[way & 63]; for (let e = a, t = a / 3; e < a + m; e += 3, t++) if (W >> (D[t >> 1] >> ((t & 1) << 2) & 15) & 1) { d[w] = src[e]; d[w + 1] = src[e + 1]; d[w + 2] = src[e + 2]; w += 3; } }
      else if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e];
    }
    sent(out, w); rec.k = w;
  }
  /* THE SHADOW'S OWN INDEX. A phone renews its shadow picture three times a second at the most (core/renderer.js), but what stood
     round him was kept in the main index in every picture for its sake, behind him too, with all its faces, and asked again
     each time. What throws a shadow has an index of its own now: what stands within the sun's frame and CAST_M more, all
     sides of it, gathered again when he has gone that far; it is put in only while the shadow is drawn. */
  const CAST = [], CAST_M = 12; let castOn = new Uint8Array(1024);
  function castIndex(rec) {
    const C = rec.C, sum = rec.attr.version; if (rec.s && rec.sver === sum && rec.ssr === V.sr && Math.hypot(rec.ssx - V.sx, rec.ssz - V.sz) < CAST_M * 0.8) return rec.s;
    if (castOn.length < C.n) castOn = new Uint8Array(C.n * 2); let n = 0; const b = C.b, at = C.at;
    for (let i = 0, o = 0; i < C.n; i++, o += 5) { const h = Math.hypot(b[o] - V.sx, b[o + 2] - V.sz) - b[o + 3] < V.sr + CAST_M ? 1 : 0; castOn[i] = h; if (h) n += at[i + 1] - at[i]; }
    rec.sver = sum; rec.ssr = V.sr; rec.ssx = V.sx; rec.ssz = V.sz; rec.sk = 0; const out = room(rec, "s", Math.max(3, n), 1, rec.T, THREE.BufferAttribute); if (!n) return out;
    const of = rec.of, R = rec.runs, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, d = out.array; let w = 0;
    for (let i = 0; i < of.length; i++) if (castOn[of[i]]) { const a = R[i * 2], m = R[i * 2 + 1]; if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e]; }
    sent(out, w); rec.sk = w; return out;
  }
  function shadowed(draw, self, args) {
    const M = CBZ.renderer.shadowMap;
    if (!V.on || !V.sun || !(M.needsUpdate || M.autoUpdate)) { CAST.length = 0; return draw.apply(self, args); }
    const was = [];
    for (let i = 0; i < CAST.length; i += 3) { const rec = CAST[i], g = CAST[i + 1]; if (!rec.C || g._cbzPk !== rec) continue; was.push(g, g.index, g.drawRange.count); g.index = castIndex(rec); g.drawRange.count = rec.sk; }
    CAST.length = 0; const parts = sheetsCast(was); listsCast(was, parts);
    try { return draw.apply(self, args); } finally { for (let i = 0; i < was.length; i += 3) { was[i].index = was[i + 1]; was[i].drawRange.count = was[i + 2]; } for (let i = 0; i < parts.length; i++) parts[i].castShadow = true; for (const P of PG.all) P.mesh.castShadow = false; LT.sets.forEach((Z) => { Z.mesh.castShadow = false; }); }
  }
  // the sheets throw the shadows of what stands on them: one draw for each, and none for the parts
  function sheetsCast(was) {
    const parts = [];
    for (const P of PG.all) {
      const B = P.box, dx = Math.max(B.min.x - V.sx, V.sx - B.max.x, 0), dz = Math.max(B.min.z - V.sz, V.sz - B.max.z, 0); if (dx * dx + dz * dz > V.sr * V.sr) continue;
      let sig = P.parts.size, n = 0; P.parts.forEach((q) => { const c = q.o.castShadow && !q.old && Math.hypot(q.x - V.sx, q.z - V.sz) - q.rad < V.sr + CAST_M && stands(q.o); q.c = c; if (c) { n += q.X.length; sig = (sig * 31 + q.at) | 0; } });
      P.parts.forEach((q) => { if (q.c) { q.o.castShadow = false; parts.push(q.o); } });
      if (!n) continue;
      if (P.csig !== sig || !P.s) { P.csig = sig; const out = room(P, "s", n, 1, Uint16Array, THREE.BufferAttribute); let w = 0; P.parts.forEach((q) => { if (q.c) { out.array.set(q.X, w); w += q.X.length; } }); sent(out, w); P.sk = w; }
      was.push(P.g, P.g.index, P.g.drawRange.count); P.g.index = P.s; P.g.drawRange.count = P.sk; P.mesh.castShadow = true;
    }
    return parts;
  }
  // each instance on its own, no clusters. fresh: its owner has written since
  function gatherEach(rec, im, fresh, list) {
    const u = im.userData; GROW = u.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W), cast = im.castShadow, P = pickRoom(n);
    if (!a || !p) return -1;                           // (nobody can say where they are or how big: whole, as buildPool says)
    let w = 0;
    if (u.packNear || u.packAbove) {                   // (only the few that stand near, and only above their roof: asked before anything else is)
      const e = W.elements, lim = u.packNear ? nearOf(u.packNear) : 1e9, L2 = lim * lim, up = u.packAbove ? V.ey : 1e9;
      for (let i = 0, o = 12; i < n; i++, o += 16) {
        const x = a[o], y = a[o + 1], z = a[o + 2], X = plain ? x : e[0] * x + e[4] * y + e[8] * z + e[12], Y = plain ? y : e[1] * x + e[5] * y + e[9] * z + e[13], Z = plain ? z : e[2] * x + e[6] * y + e[10] * z + e[14], dx = X - V.ex, dy = Y - V.ey, dz = Z - V.ez;
        if (Y <= up && dx * dx + dy * dy + dz * dz <= L2 && inst(a, i, p, W, plain) && seen(I.x, I.y, I.z, I.r, I.t, true, cast)) P[w++] = i;
      }
    } else
    for (let i = 0; i < n; i++) if (inst(a, i, p, W, plain) && seen(I.x, I.y, I.z, I.r, I.t, true, cast)) P[w++] = i;
    let same = !fresh && rec.k === w && rec.pk && rec.pk.length >= w;
    for (let i = 0; same && i < w; i++) if (rec.pk[i] !== P[i]) same = false;
    if (rec.room > 0) rec.seen = V.frame;
    if (same || !w) { rec.k = w; return w; }      // (the same ones, as they were: the buffer stands)
    if (!rec.pk || rec.pk.length < w) rec.pk = new Uint32Array(Math.ceil(w * 1.4)); rec.pk.set(P.subarray(0, w));
    const col = im.instanceColor, ca = col && col.array, cs = col ? col.itemSize : 0;
    if (list) { rec.xv = 0; if (rec.x) for (const k of rec.x) rec.xv += im.geometry.attributes[k].version; rec.cv = col ? col.version : -1; rec.k = w; rec.lv = ++LT.id; return w; }      // (the picks are all it takes)
    if (sheetFits(rec, im) && onSheet(rec, im, w)) {
      const d = SH.arr, X = rec.x, G = im.geometry.attributes;
      for (let v = 0, t = rec.at * LINE; v < w; v++, t += LINE) {
        const s = P[v] * 16; for (let e = 0; e < 16; e++) d[t + e] = a[s + e];
        if (ca) { const u = P[v] * cs; for (let e = 0; e < cs; e++) d[t + 16 + e] = ca[u + e]; }
        if (X) for (let j = 0, o = t + 20; j < X.length; j++) { const q = G[X[j]], z = q.itemSize, u = P[v] * z, f = q.array; for (let e = 0; e < z; e++) d[o++] = f[u + e]; }
      }
      if (X) { rec.xv = 0; for (const k of X) rec.xv += G[k].version; }
      SH.wet.push([rec.at, rec.at + w]); rec.seen = V.frame;
      rec.cv = col ? col.version : -1; rec.k = w;
      return w;
    }
    leaveSheet(rec);
    const out = room(rec, "m", w, 16, Float32Array, THREE.InstancedBufferAttribute), d = out.array, co = ca ? room(rec, "c", w, cs, ca.constructor, THREE.InstancedBufferAttribute) : null;
    if (co) co.normalized = col.normalized;
    for (let v = 0; v < w; v++) {
      const s = P[v] * 16, t = v * 16; for (let e = 0; e < 16; e++) d[t + e] = a[s + e];
      if (co) { const u = P[v] * cs, y = v * cs; for (let e = 0; e < cs; e++) co.array[y + e] = ca[u + e]; }
    }
    sent(out, w * 16); if (co) sent(co, w * cs); if (rec.x) extras(rec, im, P, w);
    rec.cv = col ? col.version : -1; rec.k = w;
    return w;
  }

  /* ---- THE PLAIN FORMS ------------------------------------------------------
     A tree grate in the footway is 252 triangles, a hydrant 1,154, a lamp post 313, a roof unit 820, and a street has
     hundreds of each: 330,000 triangles a frame in one street of Gang City (looks/r94), for things that are ten pixels high.
     Each has a plain form of a few boxes and tubes in its own colours, no farther off its true shape than `err` metres. The
     thing itself is drawn while that much is a pixel (packNear, above), its plain form from there on, and nothing where it
     would be a hair. All plain forms of all kinds are two draws, one of boxes and one of tubes. Nothing is kept for them:
     where each stands is read off the pool of the things themselves, so one that is knocked over or taken away is gone here too.
       CBZ.plainForms.add(pool, kind)      pool: an InstancedMesh; kind: { err, reach, r, parts: [part] }
           err     metres its shape is off. The change comes where that is one CSS pixel (0.04: 14 m on a phone held sideways, 29 m upright)
           reach   its size in metres that has to be half a pixel yet (0.9: 600 m); past that there is nothing of it
           r, y    a ball round all of it, and how high its middle is
           above   it lies flat on a roof: nothing of it for an eye below that roof
           part    { box: [w, h, d] | tube: [radius, length] or [rx, length, rz], at: [x, y, z], turn: [rx, ry, rz], hex, min, flat }
                   min   metres: this part goes when that much is less than half a pixel; max: and this one comes then, in its place
                   flat  it lies on the ground, this deep
                   or { geo, mat, key }: a shape of its own, one draw for each key. rgb: linear, for hex; srgb: hex is a paint, not a corner's colour
       CBZ.plainForms.clear()              a new world is being built: whoever is not in the scene any more is let go
     Only where the pack is: another camera, a tablet and a desk see the things themselves, as ever. */
  const NEAR_PX = 1, nearOf = (err) => err * V.eph / NEAR_PX;
  const PL = { src: [], pools: new Map(), epoch: -1, vers: -1, n: 0 };
  const _e = new THREE.Euler(), _qq = new THREE.Quaternion(), _sc = new THREE.Vector3(), _c = new THREE.Color();
  function plainPool(key, geo, mat) {
    let q = PL.pools.get(key); if (q) return q;
    const im = new THREE.InstancedMesh(geo, mat, 1); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    im.name = "plain-" + key; im.count = 0; im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = im.receiveShadow = false; im.raycast = function () {}; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    q = { im: im, m: null, c: null, n: 0, M: new Float32Array(64 * 16), K: new Float32Array(64 * 3) }; im.userData.packPlain = q; im.userData.dynamic = true;
    PL.pools.set(key, q); return q;
  }
  function plainKind(kind) {
    if (kind._made) return kind._made;
    const L = kind.parts.map((p) => {
      const box = p.box, t = p.tube; let q;
      if (p.geo) q = plainPool(p.key, p.geo, p.mat); else { const base = CBZ.cmat ? CBZ.cmat(0xffffff) : new THREE.MeshLambertMaterial({ color: 0xffffff }); q = plainPool(box ? "box" : "tube", box ? CBZ.shape.box() : CBZ.shape.tube(), CBZ.shape.mat(base, !box)); }
      if (box) _sc.set(box[0], box[1], box[2]); else if (t) _sc.set(t[0] * 2, t[1], (t[2] || t[0]) * 2); else _sc.set(1, 1, 1);
      const at = p.at || [0, 0, 0], r = p.turn || [0, 0, 0]; _qq.setFromEuler(_e.set(r[0], r[1], r[2]));
      const h = p.hex == null ? 0xffffff : p.hex, k = p.rgb ? p.rgb : p.srgb ? _c.setHex(h).toArray() : [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];      // (the kits write their vertex colours as they stand)
      return { q: q, e: new THREE.Matrix4().compose(_v.set(at[0], at[1], at[2]), _qq, _sc).elements.slice(), k: k, min: p.min || 0, max: p.max || 0, flat: p.flat || 0 };
    });
    return (kind._made = { L: L, err: kind.err, reach: kind.reach || 1e6, r: kind.r || 1, y: kind.y || 0, above: !!kind.above });
  }
  CBZ.plainForms = {
    add: function (im, kind) {
      if (CBZ.deviceClass !== "phone" || !im || !im.isInstancedMesh || !im.instanceMatrix) return false;
      const K = plainKind(kind); im.userData.packNear = kind.err; if (kind.above) im.userData.packAbove = 1;
      PL.src.push({ im: im, attr: im.instanceMatrix, col: im.instanceColor, n: im.count, K: K }); PL.epoch = -1; im.addEventListener("dispose", plainGone); return true;
    },
    clear: function () { for (const S of PL.src.slice()) if (!inScene(S.im)) plainGone({ target: S.im }); PL.epoch = -1; },
    stats: function () { const o = { from: PL.src.length }; PL.pools.forEach((q, k) => { o[k] = q.n; }); return o; },
  };
  // (who is let go here is drawn as himself at any distance, should he come back)
  function plainGone(e) { const im = e.target, i = PL.src.findIndex((S) => S.im === im); if (i >= 0) PL.src.splice(i, 1); delete im.userData.packNear; im.removeEventListener("dispose", plainGone); PL.epoch = -1; }
  const inScene = (o) => { while (o.parent) o = o.parent; return o === CBZ.scene; };
  // (on the page and in it: the streamer, the culling and the fog hide the things, and their plain forms with them)
  const stands = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === CBZ.scene) return true; } return false; };
  function plainGather() {
    PL.pools.forEach((q) => { q.n = 0; }); PL.n = 0; V.limit = 1e9; V.flim = V.fog;
    for (let s = 0; s < PL.src.length; s++) {
      const S = PL.src[s], im = S.im, K = S.K, L = K.L; if (!stands(im)) continue;
      const c = im._cellC; if (c && !seen(c.x, c.y, c.z, c.r, 1e6, true, false)) continue;
      const a = S.attr.array, tint = S.col && S.col.array, W = im.matrixWorld, e = W.elements, flat0 = isPlain(W); if (!a) continue;      // (asked for only now: core/heldpack.js keeps packed what nobody reads)
      const near = nearOf(K.err), far = K.reach * V.eph / MIN_PX, N2 = near * near, F2 = Math.min(far, V.fog + 4) * Math.min(far, V.fog + 4), n = Math.min(S.n, a.length / 16);
      for (let i = 0, o = 0; i < n; i++, o += 16) {
        let x = a[o + 12], y = a[o + 13], z = a[o + 14]; if (!flat0) { const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13]; z = e[2] * x + e[6] * y + e[10] * z + e[14]; x = X; y = Y; }
        const dx = x - V.ex, dy = y - V.ey, dz = z - V.ez, d2 = dx * dx + dy * dy + dz * dz; if (d2 <= N2 || d2 > F2 || K.above && dy > 0) continue;
        const sy = Math.sqrt(a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6]); if (!(sy > 1e-4) || !seen(x, y + K.y * sy, z, K.r * sy, 1e6, true, false)) continue;
        const d = Math.sqrt(d2), px = V.eph / d / MIN_PX;
        for (let p = 0; p < L.length; p++) {
          const Q = L[p]; if (Q.min && Q.min * px < 1 || Q.max && Q.max * px >= 1 || Q.flat && Q.flat * Math.abs(dy) / d * px < 1) continue;
          const q = Q.q, t = q.n * 16, k = q.n * 3; if (t + 16 > q.M.length) { q.M = more(q.M, t + 16); q.K = more(q.K, k + 3); }
          const M = q.M, P = Q.e; for (let j = 0; j < 16; j += 4) { const u = P[j], v = P[j + 1], w = P[j + 2], g = P[j + 3]; M[t + j] = a[o] * u + a[o + 4] * v + a[o + 8] * w + a[o + 12] * g; M[t + j + 1] = a[o + 1] * u + a[o + 5] * v + a[o + 9] * w + a[o + 13] * g; M[t + j + 2] = a[o + 2] * u + a[o + 6] * v + a[o + 10] * w + a[o + 14] * g; M[t + j + 3] = g; }
          if (!flat0) { _m4.fromArray(M, t).premultiply(W).toArray(M, t); }
          const c0 = tint ? tint[i * 3] : 1, c1 = tint ? tint[i * 3 + 1] : 1, c2 = tint ? tint[i * 3 + 2] : 1;
          q.K[k] = Q.k[0] * c0; q.K[k + 1] = Q.k[1] * c1; q.K[k + 2] = Q.k[2] * c2; q.n++; PL.n++;
        }
      }
    }
    PL.pools.forEach((q) => { const n = q.n; if (!n) return; const m = room(q, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute), c = room(q, "c", n, 3, Float32Array, THREE.InstancedBufferAttribute); m.array.set(q.M.subarray(0, n * 16)); c.array.set(q.K.subarray(0, n * 3)); sent(m, n * 16); sent(c, n * 3); });
  }
  function packPlain(im, q) {
    let v = PL.src.length; for (let i = 0; i < PL.src.length; i++) v += PL.src[i].attr.version;
    if (PL.epoch !== V.epoch || PL.vers !== v) { PL.epoch = V.epoch; PL.vers = v; plainGather(); }
    if (!q.n) { S.skipped++; return true; }
    S.pools++; S.sent += q.n * tris(im.geometry);
    swapped.push(0, im, im.instanceMatrix, im.instanceColor, 0); im.instanceMatrix = q.m; im.instanceColor = q.c; im.count = q.n; halve(im.geometry);
    return false;
  }
  // (a box is sent by its first three sides, CBZ.shape)
  function halve(g) { if (g._cbzHalf) { swapped.push(3, g, 0, 0, 0); g.drawRange.count = g._cbzHalf; } }

  /* ---- what may be divided ------------------------------------------------- */
  // (a shader that moves its corners can put them anywhere: core/instcull.js reads it for that)
  const okMat = (m) => { const f = THREE.InstancedMesh.cbzCull && THREE.InstancedMesh.cbzCull.materialOk; return !m || !Array.isArray(m) && (f ? f(m) : !(m.isShaderMaterial || m.isRawShaderMaterial || m.displacementMap)); };
  // (null: it can be divided. A word: why not)
  function why(o) {
    const g = o.geometry, u = o.userData;
    if (!g) return "no geometry";
    if (u && u.packAll) return "asked to be left whole";
    if (o.onBeforeRender !== NOOP) return "places itself as it is drawn";
    if (!okMat(o.material) && !(u && u.packGrow > 0)) return "its shader moves its corners";
    if (g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length) return "morphs";
    if (o.isInstancedMesh) {
      if (o.morphTexture || !o.instanceMatrix || !o.instanceMatrix.array || !g.attributes.position) return "no matrices";
      // (what else it carries per instance goes along, if the geometry is this pool's alone)
      for (const k in g.attributes) { const q = g.attributes[k]; if (q.isInstancedBufferAttribute && (q.meshPerAttribute !== 1 || !q.array || (g._cbzPoolOf && g._cbzPoolOf !== o))) return "carries " + k + " per instance, and shares it"; }
      return null;
    }
    return !o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || g.isInstancedBufferGeometry ? "not a plain mesh" : !g.index ? "no index" : !g.attributes.position ? "no corners" : g.groups && g.groups.length ? "several materials" : null;
  }
  const fit = (o) => why(o) === null;

  /* ---- WHAT STANDS STILL, ON ONE SHEET ---------------------------------------
     A street of Gang City was 733 draws (looks/r98, r99), and a phone pays for each as much as for hundreds of triangles. A third
     of them were single plain things that never move and differ in nothing but their colour: the walls of one house, its floors,
     its lift's shaft, the parts of it no other pass could merge. Each had to be a mesh of its own, because each is hidden,
     carved and taken away by itself.
     They stay what they are, to everybody. But where the packer draws, a part's corners stand on a sheet with those of its
     neighbours (a sheet for each PAGE metres of ground), in the world and in its colour, and each picture has an index of what was
     asked for: three asks for a part only when it is visible, with all that it hangs on, so what the game hides is gone here in
     the same picture. Of each part only the sides that look at him are sent (faces, above), and none that stands behind houses.
       WHO   a frozen mesh (core/staticfreeze.js) of a plain Lambert material: no picture, no shader of its own, solid,
             one side, in the common fog. At most PART_MAX triangles; what is larger is divided by itself (below).
       WHEN IT CHANGES, in any way (its geometry, a carved wall, its colour, its material, its place), it leaves the sheet in that
             picture and draws itself; it is taken on again a while later, and not a third time.
     Another camera, a mirror, a tablet and a desk draw the parts themselves. ?cfg_DRAW_PACK_STAND=0: nobody is taken on. */
  const PAGE = 192, PAGE_MAX = 65535, PART_MAX = 4000, AGAIN = 300, FORGET = 5400, CALM = 120;
  const PG = { by: new Map(), all: [], wait: [], mat: null, parts: 0 };
  const PICS = ["map", "alphaMap", "aoMap", "emissiveMap", "lightMap", "envMap", "specularMap", "bumpMap", "normalMap", "displacementMap", "gradientMap"], OWN = Object.prototype.hasOwnProperty;
  /* THE KINDS OF SHEET. plain; glow: a plain colour that also shines by itself (a lamp's box, a lit sign's edge), its light a
     colour at each corner; and a material that says itself how its things go on a sheet (userData.stand: { key, mat(), attrs:
     [[name, numbers a corner]], put(write, o, x, y, z) }, the roof decks of world/building_dress.js). */
  const GLOW = { key: "g", own: false, attrs: [["aGlow", 3]], made: null, mat: function (m) {
    if (this.made) return this.made; const q = this.made = new THREE.MeshLambertMaterial({ vertexColors: true }); q.name = "what stands and glows"; q._shared = true;
    q.onBeforeCompile = function (sh) { sh.vertexShader = "attribute vec3 aGlow;\nvarying vec3 vGlow;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;"); sh.fragmentShader = "varying vec3 vGlow;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;"); };
    q.customProgramCacheKey = function () { return "cbz-stand-glow-1"; }; return q;
  }, put: function (w, o) { const m = o.material, k = m.emissiveIntensity; w[0] = m.emissive.r * k; w[1] = m.emissive.g * k; w[2] = m.emissive.b * k; } };
  const PLAIN = { key: "", attrs: [], mat: function () { if (!PG.mat) { PG.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); PG.mat.name = "what stands still"; PG.mat._shared = true; } return PG.mat; }, put: null };
  /* WHAT ELSE DOES A MATERIAL SAY? What is drawn for a thing, on a sheet or out of a list, wears another material than the thing
     has, and whatever that one was not told of is missing from the picture. The people's look (world/materials.js, a word in
     `defines`) was: whoever walked past was drawn in the colour of his number, pale, a red shirt pink, and it was live for a
     night (looks/r112/tone.jpg). So nothing is taken on trust: every field of a material that is not as three makes it, and that
     whoever asks here does not carry over himself (below), keeps its thing to itself; and so does a word in `defines`. */
  const CARRIED = new Set(["uuid", "name", "type", "version", "userData", "color", "emissive", "emissiveIntensity", "map", "side", "vertexColors", "opacity", "transparent", "depthWrite", "visible", "_alphaTest", "alphaTest"]);
  const IDLE = /^(blend(Src|Dst|Equation|Color|Alpha)|stencil(Func|Ref|Fail|ZFail|ZPass|FuncMask)|stencilWriteMask|polygonOffset(Factor|Units)|(reflectivity|refractionRatio|combine|envMap(Rotation|Intensity)|specularIntensity)$|(lightMap|aoMap)Intensity|bumpScale|normal(MapType|Scale)|displacement(Scale|Bias)|wireframeLine|clip(Shadows|Intersection)|forceSinglePass|allowOverride|gradientMap$|_listeners$)/;
  const MADE = new Map();
  function oddField(m) {
    let L = MADE.get(m.type); if (!L) { const d = m.isMeshBasicMaterial ? new THREE.MeshBasicMaterial() : new THREE.MeshLambertMaterial(); MADE.set(m.type, L = Object.keys(d).filter((k) => !CARRIED.has(k) && !IDLE.test(k) && (d[k] === null || typeof d[k] !== "object")).map((k) => [k, d[k]])); }
    for (let i = 0; i < L.length; i++) if (m[L[i][0]] !== L[i][1]) return L[i][0]; return null;
  }
  const words = (m) => { let n = 0; if (m.defines) for (const k in m.defines) n += k === "CBZ_LOOK" ? 1 : k === "CBZ_HAIR" ? 2 : 64; return n; };      // (1 the look, 3 hair)
  const glows = (m) => m.emissiveIntensity > 0 && !!m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0);
  const kindOfMat = (m) => { if (!m || Array.isArray(m)) return null; const k = m.userData && m.userData.stand; return k ? typeof k.mat === "function" ? k : null : plainMat(m) ? (glows(m) ? GLOW : PLAIN) : null; };
  function plainMat(m) {
    if (!m || !m.isMeshLambertMaterial || m.transparent || m.opacity !== 1 || m.alphaTest > 0 || m.side !== 0 || m.polygonOffset || !m.fog || m.flatShading || m.wireframe || !m.depthTest || !m.depthWrite || !m.colorWrite || !m.visible || m.stencilWrite || m.blending !== 1 || !m.toneMapped || m.alphaHash || m.clippingPlanes || m.shadowSide || m.dithering) return false;
    if (OWN.call(m, "onBeforeCompile") || OWN.call(m, "customProgramCacheKey") || words(m)) return false;
    for (let i = 0; i < PICS.length; i++) if (m[PICS[i]]) return false;
    return oddField(m) === null;
  }
  const JUST = { position: 1, normal: 1, color: 1, uv: 1 };
  // (built after the city was frozen, a lift's penthouse: it hangs on what is frozen, all the way up, and nothing hangs on it)
  function leafOnStone(o) { if (o.children.length) return false; for (let p = o.parent; p; p = p.parent) { if (p.matrixAutoUpdate || p.userData && (p.userData.dynamic || p.userData.mover)) return false; if (p === CBZ.scene) return true; } return false; }
  function mayStand(o, g) {
    const u = o.userData, P = g.attributes.position;
    if (o.matrixAutoUpdate && !leafOnStone(o) || o.isSkinnedMesh || o.isInstancedMesh || o.renderOrder || o.layers.mask !== 1 || !o.parent || o._cbzInterior || o._cbzRoom || o.onBeforeRender !== NOOP || Array.isArray(o.material) || !P || !g.attributes.normal || P.isInterleavedBufferAttribute) return false;
    if (u && (u.packReach || u.packSelf || u.packAll || u.packGrow || u.packPage || u.dynamic || u.mover)) return false;
    const n = g.index ? g.index.count : P.count; if (!(n >= 3) || n > PART_MAX * 3 || g._cbzPk || g._cbzNoDraw || g.drawRange.start || g.drawRange.count !== Infinity || g.morphAttributes.position && g.morphAttributes.position.length) return false;      // (a box has six groups; with one material they mean nothing)
    for (const k in g.attributes) if (!JUST[k]) return false;
    return kindOfMat(o.material) !== null;
  }
  // true: he is on the sheet, do not draw him. false: he draws himself
  function standing(o, g) {
    const q = o._cbzSt;
    if (q === null) return false;
    if (q === undefined) {
      if (!mayStand(o, g)) { o._cbzSt = null; return false; }
      const A = g.attributes, R = { o: o, g: g, p: held(A.position), n: held(A.normal), c: o.material.vertexColors && A.color ? held(A.color) : null, x: g.index ? held(g.index) : null, wait: true, calm: o.matrixAutoUpdate ? V.frame + CALM : 0, W: o.matrixAutoUpdate ? o.matrixWorld.elements.slice() : null };
      if (!R.p || !R.n || g.index && !R.x || o.material.vertexColors && !R.c) { o._cbzSt = { again: V.frame + 1800 }; return false; }      // (the card alone has it: later, perhaps)
      o._cbzSt = R; PG.wait.push(R); return false;
    }
    if (q.page) { if (same(q, o, g)) { const P = q.page; if (P.no === V.frame || !linked(P.mesh)) return false; q.seen = P.want = V.frame; return true; } leave(q); return false; }
    if (q.again && V.frame > q.again) o._cbzSt = undefined;
    return false;
  }
  function same(q, o, g) {
    const m = o.material, c = m.color, e = o.matrixWorld.elements, W = q.W;
    if (q.old || o.receiveShadow !== q.recv || g !== q.g || g.attributes.position !== q.P || q.P.version !== q.pv || g.index !== q.X0 || m !== q.m || m.version !== q.mv || c.r !== q.r || c.g !== q.gr || c.b !== q.bl || m.transparent || m.opacity !== 1 || !q.kind.own && (m.emissive.r * m.emissiveIntensity !== q.er || m.emissive.g * m.emissiveIntensity !== q.eg || m.emissive.b * m.emissiveIntensity !== q.eb)) return false;
    for (let i = 0; i < 16; i++) if (W[i] !== e[i]) return false;
    return true;
  }
  function leave(q, quiet) {
    const P = q.page; if (!P) return; q.page = null; P.parts.delete(q); PG.parts--; if (q.have) P.dirty = true;
    P.csig = null; holeIn(P, q.at, q.n); const L = q.g._cbzStands, i = L ? L.indexOf(q) : -1; if (i >= 0) L.splice(i, 1);
    const o = q.o; if (o._cbzSt === q) { if (quiet) o._cbzSt = undefined; else { o._cbzStN = (o._cbzStN || 0) + 1; o._cbzSt = o._cbzStN > 2 ? null : { again: V.frame + AGAIN }; } }
  }
  function holeIn(P, at, n) {
    const H = P.holes; let i = 0; while (i < H.length && H[i][0] < at) i++; H.splice(i, 0, [at, n]);
    if (i + 1 < H.length && at + n === H[i + 1][0]) { H[i][1] += H[i + 1][1]; H.splice(i + 1, 1); }
    if (i > 0 && H[i - 1][0] + H[i - 1][1] === at) { H[i - 1][1] += H[i][1]; H.splice(i, 1); }
    const L = H[H.length - 1]; if (L && L[0] + L[1] === P.end) { P.end = L[0]; H.pop(); }
  }
  // a place for n corners on a sheet of that square (a second sheet when the first is full)
  /* NOBODY GIVES HIS PLACE AWAY BEFORE THE OTHER CAN DRAW. While a program is still with the driver, what wears it is left out
     of the picture (core/fxwarm.js, 4), and a sheet wears the walls of a street. So until its program is linked the parts draw
     themselves, and the pools of a list too. The programs are asked for behind the loading card (the set at the end). */
  function linked(mesh) { if (mesh._cbzLinked) return true; if (!CBZ.programTicket) return (mesh._cbzLinked = true); const t = mesh._cbzTicket !== undefined ? mesh._cbzTicket : (mesh._cbzTicket = CBZ.programTicket(mesh)); return (mesh._cbzLinked = t === null || CBZ.programLinked(t)); }
  function placeFor(key, n, kind, m0) {
    let L = PG.by.get(key); if (!L) PG.by.set(key, L = []);
    for (const P of L) {
      for (let i = 0; i < P.holes.length; i++) if (P.holes[i][1] >= n) { const at = P.holes[i][0]; if (P.holes[i][1] === n) P.holes.splice(i, 1); else { P.holes[i][0] += n; P.holes[i][1] -= n; } return [P, at]; }
      if (P.end + n <= PAGE_MAX) { const at = P.end; if (P.end + n > P.cap) growPage(P, P.end + n); P.end += n; return [P, at]; }
    }
    const g = new THREE.BufferGeometry(), m = kind.mat(m0), mesh = new THREE.Mesh(g, m), P = { key: key, kind: kind, mesh: mesh, g: g, cap: 0, end: n, holes: [], parts: new Set(), i: null, k: 0, epoch: -1, dirty: false, fat: 0, box: new THREE.Box3(), last: V.frame };
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); mesh.name = "what stands still"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = function () {}; mesh.castShadow = false; mesh.receiveShadow = key.charAt(key.length - 1) === "s"; mesh.userData.packPage = P; mesh.userData.dynamic = true;
    growPage(P, n); L.push(P); PG.all.push(P); CBZ.scene.add(mesh); return [P, 0];
  }
  function growPage(P, n) {
    let cap = Math.max(4096, P.cap); while (cap < n) cap *= 2; cap = Math.min(cap, PAGE_MAX); const g = P.g;
    const put = (k, T, z, norm) => { const was = g.attributes[k], d = new T(cap * z); if (was) { d.set(was.array); freeGL(was); } g.setAttribute(k, stays(new THREE.BufferAttribute(d, z, norm))); };
    put("position", Float32Array, 3, false); put("normal", Int8Array, 4, true); put("color", Uint16Array, 4, true); for (const a of P.kind.attrs) put(a[0], Float32Array, a[1], false); P.cap = cap;
  }
  const _n3 = new THREE.Matrix3(), unit = (a, arr) => !a.normalized ? 1 : arr instanceof Int16Array ? 1 / 32767 : arr instanceof Uint16Array ? 1 / 65535 : arr instanceof Int8Array ? 1 / 127 : arr instanceof Uint8Array ? 1 / 255 : 1;
  const RX = []; for (let i = 0; i <= ANY; i++) RX.push([]);
  function take(R) {
    const o = R.o, g = R.g, m = o.material, A = g.attributes, e = o.matrixWorld.elements, n = A.position.count, nt = Math.floor((R.x ? R.x.length : n) / 3);
    if (n > PAGE_MAX) { o._cbzSt = null; return; }
    const kind = kindOfMat(m), own = !!kind.own;      // (own: the sheet wears a twin of this very material, its colour and all)
    const box = new Float32Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), P3 = new Float32Array(n * 3), zp = A.position.itemSize, up = unit(A.position, R.p);
    for (let i = 0; i < n; i++) {
      const x = R.p[i * zp] * up, y = R.p[i * zp + 1] * up, z = R.p[i * zp + 2] * up;
      for (let k = 0; k < 3; k++) { const v = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k]; P3[i * 3 + k] = v; if (v < box[k]) box[k] = v; if (v > box[3 + k]) box[3 + k] = v; }
    }
    if (!(box[3] >= box[0])) { o._cbzSt = null; return; }
    const cx = (box[0] + box[3]) / 2, cy = (box[1] + box[4]) / 2, cz = (box[2] + box[5]) / 2, S0 = placeFor(Math.floor(cx / PAGE) + "," + Math.floor(cz / PAGE) + kind.key + (o.receiveShadow ? "s" : ""), n, kind, m), P = S0[0], at = S0[1], G = P.g.attributes;
    G.position.array.set(P3, at * 3);
    _n3.getNormalMatrix(o.matrixWorld); const N = _n3.elements, zn = A.normal.itemSize, dn = G.normal.array, zc = R.c ? A.color.itemSize : 0, uc = R.c ? unit(A.color, R.c) : 1, dc = G.color.array, cr = own ? 1 : m.color.r, cg = own ? 1 : m.color.g, cb = own ? 1 : m.color.b, w16 = (v) => v <= 0 ? 0 : v >= 1 ? 65535 : Math.round(v * 65535);
    for (let i = 0, t = at * 4; i < n; i++, t += 4) {
      const x = R.n[i * zn], y = R.n[i * zn + 1], z = R.n[i * zn + 2], a = N[0] * x + N[3] * y + N[6] * z, b = N[1] * x + N[4] * y + N[7] * z, c = N[2] * x + N[5] * y + N[8] * z, l = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
      dn[t] = Math.round(a * l); dn[t + 1] = Math.round(b * l); dn[t + 2] = Math.round(c * l);
      if (R.c) { dc[t] = w16(R.c[i * zc] * uc * cr); dc[t + 1] = w16(R.c[i * zc + 1] * uc * cg); dc[t + 2] = w16(R.c[i * zc + 2] * uc * cb); } else { dc[t] = w16(cr); dc[t + 1] = w16(cg); dc[t + 2] = w16(cb); }
      dc[t + 3] = 65535;
    }
    for (let k = 0, w = kind.attrs; k < w.length; k++) { const A1 = G[w[k][0]], z = w[k][1], d = A1.array, one = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { kind.put(one, o, R.p[i * zp] * up, R.p[i * zp + 1] * up, R.p[i * zp + 2] * up, k); for (let c = 0; c < z; c++) d[(at + i) * z + c] = one[c]; } A1.addUpdateRange(at * z, n * z); A1.needsUpdate = true; }
    G.position.addUpdateRange(at * 3, n * 3); G.normal.addUpdateRange(at * 4, n * 4); G.color.addUpdateRange(at * 4, n * 4); G.position.needsUpdate = G.normal.needsUpdate = G.color.needsUpdate = true;
    // its triangles by the way they face; a mirrored one turned the right way round
    const flip = o.matrixWorld.determinant() < 0;
    for (let t = 0; t < nt; t++) { let a = R.x ? R.x[t * 3] : t * 3, b = R.x ? R.x[t * 3 + 1] : t * 3 + 1, c = R.x ? R.x[t * 3 + 2] : t * 3 + 2; if (flip) { const s = b; b = c; c = s; } RX[faces(P3, a * 3, b * 3, c * 3)].push(at + a, at + b, at + c); }
    const X = new Uint16Array(nt * 3), run = new Uint32Array(ANY + 2); let w = 0; for (let k = 0; k <= ANY; k++) { X.set(RX[k], w); w += RX[k].length; run[k + 1] = w; RX[k].length = 0; }
    const q = { o: o, g: g, m: m, recv: o.receiveShadow, mv: m.version, P: A.position, pv: A.position.version, X0: g.index, kind: kind, r: m.color.r, gr: m.color.g, bl: m.color.b, er: own ? 0 : m.emissive.r * m.emissiveIntensity, eg: own ? 0 : m.emissive.g * m.emissiveIntensity, eb: own ? 0 : m.emissive.b * m.emissiveIntensity, W: e.slice(), page: P, at: at, n: n, X: X, run: run, box: box, x: cx, y: cy, z: cz, rad: Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / 2, have: 0, need: 0, seen: V.frame - 1, ep: -1, old: false };      // (seen: not in this picture yet, he may just have been hidden)
    o._cbzSt = q; P.parts.add(q); P.box.expandByPoint(_v.set(box[0], box[1], box[2])).expandByPoint(_v.set(box[3], box[4], box[5])); PG.parts++; P.dirty = true;
    if (!g._cbzStands) { g._cbzStands = []; g.addEventListener("dispose", function () { for (const p of g._cbzStands.slice()) { p.old = true; leave(p, true); } }); }
    g._cbzStands.push(q);
  }
  function takeOn() {
    if (!PG.wait.length) return; const t0 = performance.now(), until = t0 + (PG.wait.length > 60 ? 3 : 1.2);
    let i = 0; const later = []; while (i < PG.wait.length && performance.now() < until) {
      const R = PG.wait[i++], o = R.o; if (o._cbzSt !== R) continue;
      if (R.W) { if (!sameM(R.W, o.matrixWorld.elements)) { o._cbzSt = null; continue; } if (V.frame < R.calm && o.parent) { later.push(R); continue; } }      // (he may be going to move)
      if (!o.parent || o.geometry !== R.g || !mayStand(o, R.g)) { o._cbzSt = o.parent ? null : undefined; continue; }
      try { take(R); } catch (e) { o._cbzSt = null; odd(o, "not on the sheet, " + (e && e.message)); }
    }
    PG.wait.splice(0, i); for (const R of later) PG.wait.push(R); S.buildMs += performance.now() - t0;
  }
  // (seen() goes by the distance and the fog of whoever was asked last: a number on a door has seventy metres. A sheet, a list
  // and the ground have neither)
  function anyway() { V.limit = V.flim = 1e9; }
  // which of its sides, if any (64: it is drawn; the six ways)
  function sides(q, wide) {
    const M = wide ? SLACK_M : HOLD_M, dx = q.x - V.x, dy = q.y - V.y, dz = q.z - V.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - q.rad;
    if (d > 8) {
      const f = dx * V.fx + dy * V.fy + dz * V.fz; if (f - q.rad > V.fog + (wide ? 8 : 0) || q.rad * 2 * V.ph < TUNE.small * d * (wide ? 0.85 : 1)) return 0;
      const b = q.box; if (V.oc !== null && d > 18 && V.oc.box(b, 0, wide ? 2 : 0.4) && !V.oc.indoors(q.x, q.y, q.z, (b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2)) return 0;
    }
    const b = q.box; return 64 | (V.x > b[0] - M ? 1 : 0) | (V.x < b[3] + M ? 2 : 0) | (V.y > b[1] - M ? 4 : 0) | (V.y < b[4] + M ? 8 : 0) | (V.z > b[2] - M ? 16 : 0) | (V.z < b[5] + M ? 32 : 0);
  }
  // when everything has been asked and nothing is drawn yet: the index of each sheet in the lens
  function sheets() {
    if (!V.on) return; anyway();
    for (const P of PG.all) {
      if (P.last !== V.frame) continue;
      let re = P.dirty, need = 0; const fresh = P.epoch !== V.epoch; P.epoch = V.epoch;
      P.parts.forEach((q) => {
        if (q.seen === V.frame) { if (fresh || q.ep !== V.epoch) { q.ep = V.epoch; q.need = sides(q, false); } if (q.need & ~q.have) re = true; if (q.need) need += q.X.length; }
        // (not asked for: beside the lens, hidden, or it is somewhere else by now, and its old corners would still be here)
        else if (q.old || q.have && !same(q, q.o, q.o.geometry)) { leave(q); re = true; }
        else if (q.have && !stands(q.o)) re = true;
      });
      if (!re && P.k > need * 2 + 2400) { if (++P.fat > 12) re = true; } else P.fat = 0;
      if (re) gatherPage(P);
      P.g.drawRange.count = P.k; S.sent += P.k / 3;
    }
  }
  function gatherPage(P) {
    let n = 0; P.dirty = false; P.fat = 0;
    P.parts.forEach((q) => { q.have = q.seen === V.frame || seen(q.x, q.y, q.z, q.rad, 1e6, true, false) && stands(q.o) && same(q, q.o, q.o.geometry) ? sides(q, true) : 0; if (q.have) n += q.X.length; });
    P.k = 0; if (!n) return;
    const out = room(P, "i", n, 1, Uint16Array, THREE.BufferAttribute), d = out.array; let w = 0;
    P.parts.forEach((q) => {
      if (!q.have) return; const W = SHOWS[q.have & 63], R = q.run;
      for (let k = 0; k <= ANY; k++) { if (!(W >> k & 1)) continue; const a = R[k]; while (k < ANY && W >> (k + 1) & 1) k++; const b = R[k + 1]; if (b > a) { if (b - a > 48) d.set(q.X.subarray(a, b), w); else for (let e = a, t = w; e < b; e++, t++) d[t] = q.X[e]; w += b - a; } }
    });
    if (P.g.index !== out) P.g.index = out; P.k = w; if (w) sent(out, w);
  }
  // (whoever has left the scene, or was not seen for a minute and a half, gives his place back)
  function tidy() {
    for (let i = PG.all.length - 1; i >= 0; i--) {
      const P = PG.all[i]; P.parts.forEach((q) => { if (V.frame - q.seen > FORGET || !inScene(q.o)) leave(q, true); });
      if (P.parts.size) continue;
      for (const k in P.g.attributes) freeGL(P.g.attributes[k]); if (P.i) freeGL(P.i); if (P.s) freeGL(P.s); P.g.dispose(); if (P.mesh.parent) P.mesh.parent.remove(P.mesh); PG.all.splice(i, 1); const L = PG.by.get(P.key); L.splice(L.indexOf(P), 1); if (!L.length) PG.by.delete(P.key);
    }
  }
  // core/batch.js cuts a hole into a merged wall, or a house out of a street: the corners here are no longer his
  CBZ.standChanged = function (g) { const L = g && g._cbzStands; if (L) for (const q of L) q.old = true; };

  /* ---- MANY SHAPES IN ONE DRAW -----------------------------------------------
     A pool is one shape many times over, and one draw. But forty people are seventy shapes (a shoe, a sleeve, a head of hair:
     entities/pedinstance.js), a crossing is fifteen, each two or three times over: a hundred draws in a street (looks/r99/mats)
     for what is, to the card, all the same thing: triangles in a plain colour, somewhere.
     The shapes lie in a picture now (SHAPES: where each corner is, which way it looks, its colour, its place on a cloth), cut
     into packets of LET triangles. Where each picked instance is, and in which colour, lies in another (ROWS). One draw goes
     over a list of (packet, instance). A pool that is on such a list draws nothing itself; its picks are the ones the packer
     has chosen anyway, and nothing of the pool, its owner or its colours is changed.
       WHO   a pool of plain Lambert or Basic material, solid; or one out of a texture page of pedinstance.js, whose cloth is
             the page and whose slot on it comes with each instance. One list for each cloth, each kind of side, and one each for
             what moves and what stands, so that standing things are not sent again in every picture.
     Another camera draws the pools themselves. ?cfg_DRAW_PACK_LETS=0: every pool draws itself. 
     (Dec 23: people who walk stood there paler than they are until a list carried the word of their look, CBZ_LOOK: looks/r112/tone.jpg.
     Compare colours with it on and off, close, whenever a material learns a new word.) ================================================
   core/drawpack.js: A PHONE IS SENT ONLY WHAT ITS LENS HOLDS.

   THE WASTE (measured 2026-12-22, phone profile, downtown at 28,-700
   looking along +x): 2.45 million triangles in 551 draws. The city is
   merged for the draw COUNT: a pool of 2,770 window bars, a street grid of
   75,000 triangles, a block's trim in one mesh. Each is judged whole, so one
   corner of it in the picture draws all of it. A phone held upright sees 30
   degrees across; five sixths of those triangles were beside or behind it,
   and half of the rest were less than a pixel thick (roof drains from the
   street, a fish 440 m off under the sea).

   THE FIX. Every pool (InstancedMesh) and every big indexed mesh is divided
   once, soon after its first draw, into CLUSTERS: its instances or triangles by
   ground cell and by thickness. Each frame the clusters are asked the only
   two questions that matter (is it in the lens; is it thick enough to be
   seen), and what the renderer is given for that one draw is a compact
   buffer holding just those: `instanceMatrix`/`instanceColor`/`count` of a
   pool, `index`/`drawRange` of a mesh. A thing with nothing left is not
   drawn at all.

   IT IS EXACT, NOT A FAR COPY. The vertices, the materials and the order of
   draws are the game's own; nothing changes shape at a distance. What goes
   is outside the frustum, or thinner than half a CSS pixel (MIN_PX).

   NOBODY ELSE NEEDS TO KNOW. The owner's arrays are put back when the frame
   is drawn (end), so every setMatrixAt, raycast, count or index in the game
   reads what it always read. An owner that rewrites its pool is followed by
   the version it bumps; one that rewrites it every frame (people, traffic)
   is gathered every frame, instance by instance.

   A NEW STREET IS NOT DIVIDED IN ONE FRAME. Two milliseconds of each frame go
   to it (tune.poolMs, tune.meshMs), a big mesh over several frames; what waits
   is drawn whole, as it would be without this file.

   Tried on 22 Dec 2026 and taken out: pieces of one shape and one paint
   (roofs, sills, steps) gathered into one draw a frame; the same picture
   downtown, 419 draws to 399, no time saved.

   Another camera (the CCTV feed, the phone's own lens, the water's mirror)
   is given the whole thing, as before. Phones only, Gang City and Frontier
   (game mode "city"; the others by name, see wanted), the WebGL renderer.

   CBZ.CONFIG.DRAW_PACK           on or off, in a running page too, or ?cfg_DRAW_PACK=1, =0; the default is the first line below
   userData.packAll  = true       this mesh is never divided
   userData.packGrow = 4          its shader moves its corners, never more than this many metres: it can be
   userData.packReach = 70        a small-printed thing, not drawn from farther than this (a large one: each of its pieces)
   userData.packSelf  = f(V, o)   its owner knows better than clusters what of it is in the lens (the sea,
                                  world/water_spec.js): gives { i: index, k: how much of it }, 0 for nothing, null for all
   userData.packFar  = 1          a building's fittings: gone where the building stands as its far copy
   userData.packNear = 0.04       it has a plain form that is this many metres off its own shape (CBZ.plainForms, below): drawn
                                  itself only as near as that can be seen, one CSS pixel; past it the plain form stands
   userData.packAbove = 1         it lies flat on a roof: not drawn for an eye below that roof
   CBZ.drawPack.stats()           what the last frame did
   three's side: vendor/three.r187.js projectObject asks globalThis.__cbzPack
   after its own frustum test (next to __cbzFar). tools/draw-budget-check.mjs
   holds five downtown views under their budget; tools/drawpack-check.mjs holds
   what is drawn; tools/diet-page.js does it in the page, with rockets.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  const THREE = window.THREE;
  if (!THREE || !THREE.InstancedMesh) return;
  if (CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK == null) CBZ.CONFIG.DRAW_PACK = true;   // on since a struck building gives up the same pieces and draws the same picture both ways (tools/diet-page.js, 22 Dec)

  /* A BOX SHOWS THREE OF ITS SIX SIDES, A TUBE HALF OF ITS ROUND. These two shapes are drawn by what can be seen of them:
     each turns the sides it has towards the eye in its vertex shader. The box holds all six (rays, another camera, a tablet
     get the whole box, mirrored on itself, which is the same box); the pack sends the first three. What is in the picture
     is the same picture.
       CBZ.shape.box(), .tube()    the geometry: 1 x 1 x 1 about its middle, the tube's axis y
       CBZ.shape.mat(m, tube)      a material of it, for pools of nothing else */
  const TURN_BOX = "\nvec3 cbzP = position;\n#ifdef USE_INSTANCING\n{ mat4 cbzM = modelMatrix * instanceMatrix; vec3 cbzD = cameraPosition - cbzM[3].xyz, cbzS = vec3( dot( cbzD, cbzM[0].xyz ) < 0.0 ? -1.0 : 1.0, dot( cbzD, cbzM[1].xyz ) < 0.0 ? -1.0 : 1.0, dot( cbzD, cbzM[2].xyz ) < 0.0 ? -1.0 : 1.0 );\n" +
    "  if ( cbzS.x * cbzS.y * cbzS.z < 0.0 ) { vec3 cbzN = abs( normal ); cbzP = cbzN.x > 0.5 ? position.xzy : cbzN.y > 0.5 ? position.zyx : position.yxz; }\n  cbzP *= cbzS; objectNormal *= cbzS; }\n#endif\n";
  // (its corner 0..: position.xz is the way round from the side that faces the eye, position.y the end; normal.y 1: the lid)
  const TURN_TUBE = "\nvec3 cbzP = position;\n#ifdef USE_INSTANCING\n{ mat4 cbzM = modelMatrix * instanceMatrix; vec3 cbzD = cameraPosition - cbzM[3].xyz; float cbzE = dot( cbzD, cbzM[1].xyz ) < 0.0 ? -1.0 : 1.0;\n" +
    "  vec2 cbzF = vec2( dot( cbzD, cbzM[0].xyz ) / max( dot( cbzM[0].xyz, cbzM[0].xyz ), 1e-9 ), dot( cbzD, cbzM[2].xyz ) / max( dot( cbzM[2].xyz, cbzM[2].xyz ), 1e-9 ) ); cbzF /= max( length( cbzF ), 1e-6 ); vec2 cbzQ = position.xz; if ( normal.y > 0.5 ) { cbzP.y *= cbzE; cbzQ.x *= cbzE; objectNormal.y *= cbzE; }\n" +
    "  cbzP.xz = vec2( cbzQ.x * cbzF.y + cbzQ.y * cbzF.x, cbzQ.y * cbzF.y - cbzQ.x * cbzF.x ); if ( normal.y < 0.5 ) objectNormal = vec3( cbzP.x * 2.0, 0.0, cbzP.z * 2.0 ); }\n#endif\n";
  // A PANE OF GLASS: a box without its top and bottom (nobody sees them), so of its four sides two look at the eye, the sheet
  // and one edge. The sheet comes first in the index, whichever way the pane stands, and past PANE_M metres it is all that is sent.
  const TURN_PANE = "\nvec3 cbzP = position;\n#ifdef USE_INSTANCING\n{ mat4 cbzM = modelMatrix * instanceMatrix; vec3 cbzD = cameraPosition - cbzM[3].xyz; float cbzX = dot( cbzD, cbzM[0].xyz ) < 0.0 ? -1.0 : 1.0, cbzZ = dot( cbzD, cbzM[2].xyz ) < 0.0 ? -1.0 : 1.0;\n" +
    "  bool cbzT = dot( cbzM[2].xyz, cbzM[2].xyz ) < dot( cbzM[0].xyz, cbzM[0].xyz ); vec2 cbzQ = cbzT ? vec2( -cbzZ * position.z, cbzZ * position.x ) : cbzX * position.xz, cbzN = cbzT ? vec2( -cbzZ * normal.z, cbzZ * normal.x ) : cbzX * normal.xz;\n" +
    "  if ( abs( normal.z ) > 0.5 && ( cbzT ? cbzX * cbzZ > 0.0 : cbzX * cbzZ < 0.0 ) ) { cbzP.y = -cbzP.y; if ( cbzT ) { cbzQ.x = -cbzQ.x; cbzN.x = -cbzN.x; } else { cbzQ.y = -cbzQ.y; cbzN.y = -cbzN.y; } }\n" +
    "  cbzP.xz = cbzQ; objectNormal.xz = cbzN; }\n#endif\n", PANE_M = 30;
  const shapes = {}, turned = new Map();
  CBZ.shape = {
    box: function () {
      if (shapes.box) return shapes.box;
      const b = new THREE.BoxGeometry(1, 1, 1), x = Array.from(b.index.array), f = (i) => x.slice(i * 6, i * 6 + 6), g = new THREE.BufferGeometry();      // (three writes +x -x +y -y +z -z)
      g.setAttribute("position", b.attributes.position); g.setAttribute("normal", b.attributes.normal); g.setIndex(new THREE.BufferAttribute(new Uint16Array([].concat(f(0), f(2), f(4), f(1), f(3), f(5))), 1));
      g.computeBoundingSphere(); g.computeBoundingBox(); g._cbzHalf = 18; g._shared = true; return (shapes.box = g);
    },
    tube: function () {
      if (shapes.tube) return shapes.tube;
      const P = [], N = [], X = [], S = 4, at = (a) => [Math.sin(a) / 2, Math.cos(a) / 2];      // (+z is the side that faces the eye)
      for (let i = 0; i <= S; i++) { const q = at((i / S - 0.5) * Math.PI); for (const y of [-0.5, 0.5]) { P.push(q[0], y, q[1]); N.push(q[0] * 2, 0, q[1] * 2); } }
      for (let i = 0; i < S; i++) { const a = i * 2; X.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const o = P.length / 3; for (let i = 0; i < 8; i++) { const q = at(i / 8 * Math.PI * 2 + Math.PI / 2); P.push(q[0], 0.5, q[1]); N.push(0, 1, 0); }
      for (let i = 1; i < 7; i++) X.push(o, o + i, o + i + 1);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(X), 1));
      g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.87); g._shared = true; return (shapes.tube = g);
    },
    // (a fresh one each time: the pools of glass write their own bounds on it)
    pane: function () {
      const b = new THREE.BoxGeometry(1, 1, 1), x = Array.from(b.index.array), f = (i) => x.slice(i * 6, i * 6 + 6), g = new THREE.BufferGeometry();
      g.setAttribute("position", b.attributes.position); g.setAttribute("normal", b.attributes.normal); g.setIndex(new THREE.BufferAttribute(new Uint16Array([].concat(f(0), f(4), f(1), f(5))), 1));
      g.computeBoundingBox(); g._cbzHalf = 12; g._cbzSheet = 6; return g;
    },
    paneMat: function (m) {
      const q = m.clone(); q._shared = true;
      q.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>" + TURN_PANE).replace("#include <begin_vertex>", "vec3 transformed = cbzP;"); };
      q.customProgramCacheKey = function () { return "cbz-pane-1"; };
      q.userData = Object.assign({}, m.userData, { cbzInstanceBounded: "in its box" }); return q;
    },
    mat: function (m, tube) {
      const key = m.uuid + (tube ? "|t" : "|b"); let q = turned.get(key); if (q) return q;
      q = m.clone(); q.name = tube ? "tube-half" : "box-three"; q._shared = true;
      q.onBeforeCompile = function (sh) { sh.vertexShader = sh.vertexShader.replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>" + (tube ? TURN_TUBE : TURN_BOX)).replace("#include <begin_vertex>", "vec3 transformed = cbzP;"); };
      q.customProgramCacheKey = function () { return tube ? "cbz-tube-1" : "cbz-box-1"; };
      q.userData = Object.assign({}, m.userData, { cbzInstanceBounded: "in its box" });      // (it turns inside its own bounds: core/instcull.js)
      turned.set(key, q); return q;
    },
  };

  const NOOP = THREE.Object3D.prototype.onBeforeRender;
  const MIN_PX = 0.5;          // thinner than this on the screen: not drawn (CSS pixels; at 0.7 the bars of a sash window went at 50 m, and you could tell)
  // CBZ.drawPack.tune, to try others in a running page. small, thin (px): a whole mesh on its own shorter, or thinner,
  // than this is not drawn (it is a draw of its own). poolMs, meshMs: time a frame for dividing pools, and big meshes.
  // A new street brings a hundred of them at once: what waits its turn is drawn whole, as it would be without all this
  const TUNE = { small: 3, thin: 1.2, poolMs: 1, meshMs: 1 };
  const SLACK = 0.07;          // rad: a cluster is packed this far outside the lens, so a slow turn re-uses the buffer
  const SLACK_M = 1.5;         // ... and this many metres
  const HOLD = 0.026, HOLD_M = 0.5;      // ... and asked again only when the lens has turned or moved this much since
  const CELL = 12, TALL = 8;   // m: a cluster's ground cell, and how high it is (small enough that a house stands before the whole of it)
  const THICK = [0.06, 0.11, 0.2, 0.36, 0.65, 1.2];      // m: thickness classes inside a cell (a window bar goes long before its wall)
  const MESH_MIN = 1200;       // triangles: a smaller mesh is judged whole
  const FEW = 96;              // a pool no bigger is asked instance by instance: no clusters to make
  const HOT_AFTER = 3;         // so is one rewritten this many times in a row (people, traffic, a street being built)
  const ASK_EVERY = 128;       // boxes or triangles of a big mesh between two looks at the clock: one mesh may take several frames

  /* ---- the lens of this frame ------------------------------------------- */
  const V = { on: false, frame: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0,
    th: 1, sh: 1, tv: 1, sv: 1, th2: 1, sh2: 1, tv2: 1, sv2: 1, th1: 1, sh1: 1, tv1: 1, sv1: 1, epoch: 0, ex: 1e9, ey: 0, ez: 0, efx: 0, efy: 0, efz: 0, eux: 0, euy: 0, euz: 0, eph: 0, oc: null, eoc: -1, ph: 700, sun: false, sx: 0, sz: 0, sr: 0, far: 1e9, limit: 1e9, fog: 1e9, flim: 1e9, efog: 0 };
  const S = { frame: 0, asked: 0, skipped: 0, pools: 0, meshes: 0, hot: 0, clusters: 0, behind: 0, repacks: 0, bytes: 0, sent: 0, whole: 0, ms: 0, built: 0, buildMs: 0, waiting: 0, waited: 0 };

  function lens(cam) {
    const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
    V.x = e[12]; V.y = e[13]; V.z = e[14];
    V.rx = e[0]; V.ry = e[1]; V.rz = e[2]; V.ux = e[4]; V.uy = e[5]; V.uz = e[6]; V.fx = -e[8]; V.fy = -e[9]; V.fz = -e[10];
    // (off the projection itself, so a view offset or a zoom is in it: the wider side of each axis)
    V.th = (1 + Math.abs(p[8])) / p[0]; V.tv = (1 + Math.abs(p[9])) / p[5];
    V.sh = Math.sqrt(1 + V.th * V.th); V.sv = Math.sqrt(1 + V.tv * V.tv);
    V.th2 = Math.tan(Math.min(1.5, Math.atan(V.th) + SLACK)); V.tv2 = Math.tan(Math.min(1.5, Math.atan(V.tv) + SLACK));
    V.sh2 = Math.sqrt(1 + V.th2 * V.th2); V.sv2 = Math.sqrt(1 + V.tv2 * V.tv2);
    V.ph = (window.innerHeight || 800) * p[5] / 2;
    V.far = CBZ.game && CBZ.game.mode === "city" && CBZ.sight && +CBZ.cityCullRadius > 0 ? (phone() && CBZ.cityHouseR > 0 ? CBZ.cityHouseR + 40 : CBZ.sight().detail + 50) : 1e9; V.limit = 1e9;      // (only the city has far copies)
    // past the fog's end a thing is one flat patch of the fog's own colour (a little
    // farther for a raised eye, whose air is thinner: core/sight.js reach)
    const F = CBZ.scene && CBZ.scene.fog; V.fog = F && F.isFog && F.far > 0 ? F.far * 1.06 + Math.max(0, V.y) * 2 : 1e9;
    // A LENS THAT HAS HARDLY MOVED ASKS NOTHING. What was chosen holds until it has
    // turned HOLD or gone HOLD_M (what is chosen has that much to spare)
    V.th1 = Math.tan(Math.min(1.5, Math.atan(V.th) + HOLD)); V.tv1 = Math.tan(Math.min(1.5, Math.atan(V.tv) + HOLD)); V.sh1 = Math.sqrt(1 + V.th1 * V.th1); V.sv1 = Math.sqrt(1 + V.tv1 * V.tv1);
    // (the houses round him as they stand in this very lens: core/viewscope.js)
    const Q = CBZ.CONFIG.DRAW_PACK_OCC === false ? null : CBZ.occ;
    V.oc = Q && Q.on && Math.abs(Q.x - V.x) + Math.abs(Q.y - V.y) + Math.abs(Q.z - V.z) < 0.05 && Q.fx * V.fx + Q.fy * V.fy + Q.fz * V.fz > 0.99999 ? Q : null;
    const oc = V.oc ? Q.stamp : -1; if (oc !== V.eoc) { V.eoc = oc; V.epoch++; }
    // what is out of the picture may still throw its shadow into it (a pool's picks; a mesh has an index of its own for that, castIndex below)
    const sun = CBZ.sun, R = CBZ.renderer, sc = sun && sun.shadow && sun.shadow.camera, t = sun && sun.target && sun.target.position;
    V.sun = !!(sun && sun.castShadow && R && R.shadowMap && R.shadowMap.enabled && sc && t);
    if (V.sun) { V.sx = t.x; V.sz = t.z; V.sr = Math.abs(sc.right || 110) * 1.42; }
    const sunny = V.sun !== V.esun || V.sun && (Math.abs(V.sx - V.esx) + Math.abs(V.sz - V.esz) > HOLD_M || V.sr !== V.esr);
    const C1 = Math.cos(HOLD), mx = V.x - V.ex, my = V.y - V.ey, mz = V.z - V.ez;
    if (mx * mx + my * my + mz * mz > HOLD_M * HOLD_M || V.fx * V.efx + V.fy * V.efy + V.fz * V.efz < C1 || V.ux * V.eux + V.uy * V.euy + V.uz * V.euz < C1 || Math.abs(V.ph - V.eph) > V.eph * 0.01 || V.far !== V.efar || Math.abs(V.fog - V.efog) > 5 || sunny) {
      V.epoch++; V.ex = V.x; V.ey = V.y; V.ez = V.z; V.efx = V.fx; V.efy = V.fy; V.efz = V.fz; V.eux = V.ux; V.euy = V.uy; V.euz = V.uz; V.eph = V.ph; V.efar = V.far; V.efog = V.fog; V.esun = V.sun; V.esx = V.sx; V.esz = V.sz; V.esr = V.sr;
    }
  }
  // (a far form has its fog turned down, world/terrain_overhaul.js: it is there to be seen past the end)
  const foggy = (m) => !!(m && !Array.isArray(m) && m.fog !== false && !m.isShaderMaterial && !(m.userData && m.userData._cbzFogScaled));
  // a ball in the lens, and thick enough to see? wide: with the slack
  function seen(x, y, z, r, thick, wide, cast) {
    const dx = x - V.x, dy = y - V.y, dz = z - V.z, m = wide ? r + SLACK_M : r;
    const f = dx * V.fx + dy * V.fy + dz * V.fz;
    let hit = f > -m && f - r <= V.flim;
    if (hit) {
      const A = dx * V.rx + dy * V.ry + dz * V.rz, B = dx * V.ux + dy * V.uy + dz * V.uz, a = Math.abs(A), b = Math.abs(B);
      hit = wide ? a <= f * V.th2 + m * V.sh2 && b <= f * V.tv2 + m * V.sv2 : a <= f * V.th + m * V.sh && b <= f * V.tv + m * V.sv;
      if (hit && V.oc !== null && f > 18 && V.oc.hid(A, B, f, r + (wide ? 2.2 : 0.4)) && !V.oc.indoors(x, y, z)) hit = false;
    }
    if (hit) {
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
      if (d > V.limit) return false;
      if (d <= 0.5 || thick * V.ph >= (wide ? MIN_PX * 0.85 : MIN_PX) * d) return true;
      hit = false;
    }
    return !!(cast && V.sun && Math.hypot(x - V.sx, z - V.sz) - r < V.sr);
  }

  /* ---- a pool's clusters -------------------------------------------------- */
  const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
  function protoOf(g, m) {
    let p = g._cbzProto;
    if (p) return p;
    // (a tree's picture card turns in its shader: what it can cover is its declared ball, world/treelod.js)
    if (m && m.userData && m.userData.cbzInstanceBounded === true && g.boundingSphere) { const s = g.boundingSphere, k = s.radius * 1.1547; return (g._cbzProto = { x: s.center.x, y: s.center.y, z: s.center.z, w: k, h: k, d: k }); }
    if (!g.boundingBox) g.computeBoundingBox();
    let b = g.boundingBox;
    // (an empty box may have been taken while its corners were away: once more, now they are here)
    if (b && !(b.max.x >= b.min.x) && g.attributes.position && g.attributes.position.count && held(g.attributes.position)) { g.boundingBox = null; g.computeBoundingBox(); b = g.boundingBox; }
    if (!b || !(b.max.x >= b.min.x)) return null;
    return (g._cbzProto = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2, w: b.max.x - b.min.x, h: b.max.y - b.min.y, d: b.max.z - b.min.z });
  }
  // instance i of a (column-major) matrix array, under the object's own matrix W: ball and thickness into I
  const I = { x: 0, y: 0, z: 0, r: 0, t: 0 };
  let GROW = 0;
  function inst(a, i, p, W, plain) {
    const o = i * 16;
    const sx = Math.sqrt(a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2]), sy = Math.sqrt(a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6]), sz = Math.sqrt(a[o + 8] * a[o + 8] + a[o + 9] * a[o + 9] + a[o + 10] * a[o + 10]);
    let A = p.w * sx, B = p.h * sy, D = p.d * sz;
    I.r = Math.sqrt(A * A + B * B + D * D) / 2;
    if (!(I.r > 1e-4)) { I.r = 0; return false; }
    // the middle of its three sizes: a bar is as thick as a bar, a pane as wide as a pane
    I.t = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D));
    let x = a[o] * p.x + a[o + 4] * p.y + a[o + 8] * p.z + a[o + 12], y = a[o + 1] * p.x + a[o + 5] * p.y + a[o + 9] * p.z + a[o + 13], z = a[o + 2] * p.x + a[o + 6] * p.y + a[o + 10] * p.z + a[o + 14];
    if (!plain) {
      const e = W.elements, k = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      x = X; y = Y; z = Z; I.r *= k; I.t *= k;
    }
    I.x = x; I.y = y; I.z = z; I.r += GROW;
    return true;
  }
  // (an array the GPU alone holds comes back when read, core/batch.js GO_ARRAY, and that waits for the GPU: not for this)
  const held = (a) => (!a ? null : a._cbzPkIndex ? a._cbzPkArr : a._cbzGO && a._cbzGone ? null : a.array);
  const isPlain = (W) => { const e = W.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };
  const sameM = (a, e) => { for (let i = 0; i < 16; i++) if (a[i] !== e[i]) return false; return true; };
  const klass = (t) => { let k = 0; while (k < 6 && t >= THICK[k]) k++; return k; };

  /* A PIECE OF A HOUSE GOES WITH ITS HOUSE. Sills, cornices and rails of forty houses are one merged mesh with the benches of the
     street between them (core/batch.js), and it was drawn as far as the benches: over the far copy of a house that had long
     gone (core/farcull.js), another house's worth of trim. Each piece knows its house now (null: the street's). */
  const NOBODY = [];
  function owners(C) {
    const Q = CBZ.occ; if (!Q || !Q.house) return (C.own = NOBODY); let any = false; const L = new Array(C.n).fill(null);
    for (let i = 0; i < C.n; i++) { const o = i * 5; if (C.b[o + 3] < 60 && (L[i] = Q.house(C.b[o], C.b[o + 1], C.b[o + 2], 1.3))) any = true; }
    return (C.own = any ? L : NOBODY);
  }
  const away = (h) => { const g = h.group; return !!(g && g._cbzFarcullHid === true && !g.visible && CBZ.metroBuiltCovers && CBZ.metroBuiltCovers(g)); };
  function Clusters(n) { this.own = null; this.box = null; this.f = false; this.n = n; this.b = new Float32Array(n * 5); this.at = new Uint32Array(n + 1); this.on = new Uint8Array(n); }
  /* CELL NUMBERS TO CLUSTER NUMBERS, in flat arrays that are kept and used again:
     a new street divides a hundred pools and meshes, and a Map of lists for each
     was more garbage than work. A cell's number is 32 bits: 12 of x, 12 of z, 5 of
     height, 3 of thickness (two cells that share one are one cluster, no harm). */
  function Table() { this.n = 0; this.cap = 1024; this.t = new Int32Array(1024); this.k = new Int32Array(1024); }
  Table.prototype.clear = function () { this.n = 0; this.t.fill(0); };
  Table.prototype.of = function (key) {
    const t = this.t, k = this.k, m = this.cap - 1; let h = Math.imul(key, 0x9E3779B1); h = (h ^ (h >>> 15)) & m;
    for (let v; (v = t[h]) !== 0; h = (h + 1) & m) if (k[h] === key) return v - 1;
    if (this.n * 2 >= this.cap) { this.grow(); return this.of(key); }
    t[h] = ++this.n; k[h] = key; return this.n - 1;
  };
  Table.prototype.grow = function () {
    const t = this.t, k = this.k; this.cap *= 2; this.t = new Int32Array(this.cap); this.k = new Int32Array(this.cap); const m = this.cap - 1;
    for (let i = 0; i < t.length; i++) if (t[i]) { let h = Math.imul(k[i], 0x9E3779B1); h = (h ^ (h >>> 15)) & m; while (this.t[h]) h = (h + 1) & m; this.t[h] = t[i]; this.k[h] = k[i]; }
  };
  const cellKey = (ix, iy, iz, k) => ((ix & 4095) << 20) | ((iz & 4095) << 8) | ((iy < 0 ? 0 : iy > 31 ? 31 : iy) << 3) | k;
  const more = (a, n) => { if (a.length >= n) return a; const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };

  const STAND = () => CBZ.CONFIG.DRAW_PACK_STAND !== false, letsOn = () => CBZ.CONFIG.DRAW_PACK_LETS !== false, LETS = () => letsOn() && !!SH.gl && !!cardList();      // (off until the colours have been looked at in the page: letsOn is the one place)
  const PT = new Table(); let pI = new Float32Array(4096), pC = new Int32Array(1024), pS = new Float64Array(1280);
  function buildPool(im, rec) {
    GROW = im.userData.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W);
    if (!a || !p) return false;
    pI = more(pI, n * 4); pC = more(pC, n); PT.clear();
    for (let i = 0; i < n; i++) {
      if (!inst(a, i, p, W, plain)) { pC[i] = -1; continue; }
      const had = PT.n, c = PT.of(cellKey(Math.floor(I.x / CELL), Math.floor(I.y / TALL) + 2, Math.floor(I.z / CELL), klass(I.t))), o = i * 4, u = c * 5;
      if (PT.n > had) { if (u + 5 > pS.length) pS = more(pS, u + 5); pS[u] = pS[u + 1] = pS[u + 2] = pS[u + 3] = pS[u + 4] = 0; }
      pI[o] = I.x; pI[o + 1] = I.y; pI[o + 2] = I.z; pI[o + 3] = I.r; pC[i] = c;
      pS[u] += I.x; pS[u + 1] += I.y; pS[u + 2] += I.z; pS[u + 3]++; if (I.t > pS[u + 4]) pS[u + 4] = I.t;
    }
    const m = PT.n, C = new Clusters(m), b = C.b, at = C.at;
    for (let c = 0; c < m; c++) { const u = c * 5, k = pS[u + 3]; b[u] = pS[u] / k; b[u + 1] = pS[u + 1] / k; b[u + 2] = pS[u + 2] / k; b[u + 3] = 0; b[u + 4] = pS[u + 4]; at[c + 1] = at[c] + k; }
    const B = C.box = new Float32Array(m * 6); for (let c = 0; c < m * 6; c++) B[c] = c % 6 < 3 ? 1e9 : -1e9;
    for (let i = 0; i < n; i++) {
      const c = pC[i]; if (c < 0) continue;
      const u = c * 5, o = i * 4, dx = pI[o] - b[u], dy = pI[o + 1] - b[u + 1], dz = pI[o + 2] - b[u + 2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) + pI[o + 3];
      if (r > b[u + 3]) b[u + 3] = r;
      const q = c * 6, e = pI[o + 3]; for (let j = 0; j < 3; j++) { const v = pI[o + j]; if (v - e < B[q + j]) B[q + j] = v - e; if (v + e > B[q + 3 + j]) B[q + 3 + j] = v + e; }
    }
    C.own = NOBODY; rec.C = C; rec.of = Int32Array.from(pC.subarray(0, n));      // (a pool's owner says himself how far his things are seen)
    rec.n = n; rec.k = -1; rec.epoch = -1;
    rec.W = plain ? null : W.elements.slice();
    return true;
  }

  /* ---- a mesh's clusters --------------------------------------------------- */
  /* Its triangles by cell; where the index runs in boxes of 24 corners (merged
     trim), by box, with the box's thickness. In pieces: startMesh, then scanMesh
     until it says it is done (it stops when its time is up), then endMesh.
     One at a time: they share MT and the run lists. */
  const MT = new Table(); let mS = new Float64Array(2048), rA = new Uint32Array(4096), rN = new Uint32Array(4096), rC = new Uint32Array(4096);
  function startMesh(o, x, pa) {
    const g = o.geometry, P = g.attributes.position, X = g.index;
    if (!x || !pa || P.isInterleavedBufferAttribute || P.itemSize < 3) return null;
    const W = o.matrixWorld.elements, q = P.normalized ? (pa instanceof Int16Array ? 1 / 32767 : pa instanceof Uint16Array ? 1 / 65535 : pa instanceof Int8Array ? 1 / 127 : pa instanceof Uint8Array ? 1 / 255 : 1) : 1;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, k = Math.max(Math.hypot(W[0], W[1], W[2]), Math.hypot(W[4], W[5], W[6]), Math.hypot(W[8], W[9], W[10]));
    if (!bb || !(k > 0)) return null;
    const ext = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * k, cell = Math.max(CELL, ext / 44) / k;      // (never more than 44 cells a side)
    MT.clear(); mS = more(mS, 8);
    // cluster 0: what has no size now. A piece of a building that is out just then (its corners all put on one
    // point, or its indices, core/batch.js) comes back in its own place without a word: drawn wherever the mesh is
    MT.of(-1); mS[0] = bb.min.x; mS[1] = bb.min.y; mS[2] = bb.min.z; mS[3] = bb.max.x; mS[4] = bb.max.y; mS[5] = bb.max.z; mS[6] = 1e6; mS[7] = 0;
    return { o: o, g: g, x: x, pa: pa, X: X, P: P, pv: P.version, st: P.itemSize, q: q, k: k, D: W[0] > 0 && W[5] > 0 && W[10] > 0 && Math.abs(W[1]) + Math.abs(W[2]) + Math.abs(W[4]) + Math.abs(W[6]) + Math.abs(W[8]) + Math.abs(W[9]) < 1e-9 ? new Uint8Array((X.count / 3 >> 1) + 1) : null, inv: 1 / cell, inh: k / Math.max(TALL, ext / 44 * TALL / CELL), x0: bb.min.x, y0: bb.min.y, z0: bb.min.z, i: 0, nI: X.count - X.count % 3, runs: 0, last: -1 };
  }
  function scanMesh(J, until) {
    const x = J.x, pa = J.pa, st = J.st, q = J.q, k = J.k, inv = J.inv, inh = J.inh, x0 = J.x0, y0 = J.y0, z0 = J.z0, nI = J.nI, D = J.D;
    let i = J.i, runs = J.runs, last = J.last, left = ASK_EVERY;
    while (i < nI) {
      if (--left < 0) { if (performance.now() >= until) break; left = ASK_EVERY; }
      let n = 3, lo = x[i], a0 = 1e30, a1 = 1e30, a2 = 1e30, b0 = -1e30, b1 = -1e30, b2 = -1e30, t = 1e6;
      if (i + 36 <= nI) { let hi = lo, j = i + 1; const e = i + 36; for (; j < e; j++) { const v = x[j]; if (v < lo) lo = v; else if (v > hi) hi = v; if (hi - lo > 23) break; } if (j === e && hi - lo === 23) n = 36; }
      if (n === 36) for (let v = lo * st, e = v + 24 * st; v < e; v += st) { const X = pa[v], Y = pa[v + 1], Z = pa[v + 2]; if (X < a0) a0 = X; if (X > b0) b0 = X; if (Y < a1) a1 = Y; if (Y > b1) b1 = Y; if (Z < a2) a2 = Z; if (Z > b2) b2 = Z; }
      else for (let j = i; j < i + 3; j++) { const v = x[j] * st, X = pa[v], Y = pa[v + 1], Z = pa[v + 2]; if (X < a0) a0 = X; if (X > b0) b0 = X; if (Y < a1) a1 = Y; if (Y > b1) b1 = Y; if (Z < a2) a2 = Z; if (Z > b2) b2 = Z; }
      const w = (b0 - a0) * q, h = (b1 - a1) * q, d = (b2 - a2) * q; let c = 0;
      if (w !== 0 || h !== 0 || d !== 0) {
        a0 *= q; a1 *= q; a2 *= q; b0 *= q; b1 *= q; b2 *= q;
        if (n === 36) t = Math.max(Math.min(w, h), Math.min(Math.max(w, h), d)) * k;
        const had = MT.n; c = MT.of(cellKey(Math.floor(((a0 + b0) / 2 - x0) * inv), Math.floor(((a1 + b1) / 2 - y0) * inh), Math.floor(((a2 + b2) / 2 - z0) * inv), klass(t)));
        const u = c * 8;
        if (MT.n > had) { if (u + 8 > mS.length) mS = more(mS, u + 8); mS[u] = a0; mS[u + 1] = a1; mS[u + 2] = a2; mS[u + 3] = b0; mS[u + 4] = b1; mS[u + 5] = b2; mS[u + 6] = t; mS[u + 7] = 0; }
        else { if (a0 < mS[u]) mS[u] = a0; if (a1 < mS[u + 1]) mS[u + 1] = a1; if (a2 < mS[u + 2]) mS[u + 2] = a2; if (b0 > mS[u + 3]) mS[u + 3] = b0; if (b1 > mS[u + 4]) mS[u + 4] = b1; if (b2 > mS[u + 5]) mS[u + 5] = b2; if (t > mS[u + 6]) mS[u + 6] = t; }
      }
      mS[c * 8 + 7] += n;
      if (D !== null) for (let j = i, e = i + n; j < e; j += 3) { const t3 = j / 3; D[t3 >> 1] |= faces(pa, x[j] * st, x[j + 1] * st, x[j + 2] * st) << ((t3 & 1) << 2); }
      if (c === last) rN[runs - 1] += n;
      else { if (runs >= rA.length) { rA = more(rA, runs + 1); rN = more(rN, runs + 1); rC = more(rC, runs + 1); } rA[runs] = i; rN[runs] = n; rC[runs] = c; runs++; last = c; }
      i += n;
    }
    J.i = i; J.runs = runs; J.last = last;
    return i >= nI;
  }
  function endMesh(J, rec) {
    const o = J.o, g = J.g, X = J.X, m = MT.n, R = J.runs; if (m - (mS[7] ? 0 : 1) < 2) return false;
    // THE INDEX KEEPS ITS OWN ORDER. city/collapse.js takes a struck tower's pieces out of a merged mesh by their
    // place in it (core/batch.js idxWrite). So a cluster is a list of runs in it: a box is one, and neighbours join
    const C = new Clusters(m), runs = new Uint32Array(R * 2), of = new Uint32Array(R);
    for (let i = 0; i < R; i++) { runs[i * 2] = rA[i]; runs[i * 2 + 1] = rN[i]; of[i] = rC[i]; }
    C.box = new Float32Array(m * 6); const E = o.matrixWorld.elements;
    for (let c = 0; c < m; c++) {
      const u = c * 8; { // (its box, in the world)
        const hx = (mS[u + 3] - mS[u]) / 2, hy = (mS[u + 4] - mS[u + 1]) / 2, hz = (mS[u + 5] - mS[u + 2]) / 2, mx = mS[u] + hx, my = mS[u + 1] + hy, mz = mS[u + 2] + hz;
        for (let k = 0; k < 3; k++) { const p = E[k] * mx + E[k + 4] * my + E[k + 8] * mz + E[k + 12], q = Math.abs(E[k]) * hx + Math.abs(E[k + 4]) * hy + Math.abs(E[k + 8]) * hz + (o.userData.packGrow || 0); C.box[c * 6 + k] = p - q; C.box[c * 6 + 3 + k] = p + q; }
      }
      _v.set((mS[u] + mS[u + 3]) / 2, (mS[u + 1] + mS[u + 4]) / 2, (mS[u + 2] + mS[u + 5]) / 2).applyMatrix4(o.matrixWorld);
      C.b[c * 5] = _v.x; C.b[c * 5 + 1] = _v.y; C.b[c * 5 + 2] = _v.z; C.b[c * 5 + 3] = Math.hypot(mS[u + 3] - mS[u], mS[u + 4] - mS[u + 1], mS[u + 5] - mS[u + 2]) / 2 * J.k + (o.userData.packGrow || 0); C.b[c * 5 + 4] = mS[u + 6];
      C.at[c + 1] = C.at[c] + mS[u + 7];
    }
    // (the index lives here now, not on the GPU, and shows itself only as before)
    if (!X._cbzGO) keepIndex(X, J.P, J.x);
    rec.C = C; rec.D = J.D; rec.runs = runs; rec.of = of; rec.T = J.x.constructor; rec.attr = X; rec.ver = X.version; rec.pos = J.P; rec.pv = J.pv; rec.k = -1; rec.epoch = -1;
    rec.src = X._cbzPkIndex ? null : J.x;
    rec.W = o.matrixWorld.elements.slice();
    return true;
  }

  /* A MERGED MESH'S INDEX, SEEN FROM OUTSIDE AS IT ALWAYS WAS. On a phone its
     arrays go once the GPU has them, corners and index together, and the game
     asks either one whether the mesh still has its shape (rays, cuts, the
     streamer's packing). The index is kept in JS now in place of the GPU's
     copy; anybody who asks while the corners are gone is told it is gone too.
     The renderer itself always gets it. */
  let drawing = 0;
  const INDEX = {
    configurable: true, enumerable: true,
    get: function () { const p = this._cbzPkPos; return !drawing && p && !p._cbzQ && !(p._cbzGO || p._cbzHeld ? p._cbzArr || p._cbzZ : p._cbzLazyAttr || p.array) ? null : this._cbzPkArr; },
    set: function (v) { if (v) this._cbzPkArr = v; },
  };
  function keepIndex(X, P, arr) {
    if (X._cbzUploaded) { freeGL(X); X._cbzUploaded = false; }
    X._cbzPkPos = P;
    // (it is only read when the lens has turned: between times it is held packed, core/heldpack.js, by the same door)
    if (CBZ.arrayDoor && CBZ.held && !X._cbzPkIndex) { X._cbzZ = null; X._cbzHeld = true; Object.defineProperty(X, "_cbzPkArr", CBZ.arrayDoor); }
    X._cbzPkArr = arr;
    if (!X._cbzPkIndex) { X._cbzPkIndex = true; Object.defineProperty(X, "array", INDEX); }
  }

  /* ---- which clusters, and is the buffer it has still right --------------- */
  // (the test of seen(), written out in the loop: twenty thousand of these a turn of the head)
  /* THE FACES THAT LOOK AWAY. A merged street is boxes, square to the streets, and of a box one sees three sides at the
     most and mostly two; the card threw the others away one by one, after it had worked out their corners. Each triangle
     has a word for the way it faces (FACE, four bits): the six ways of a square box, the four quarters between for posts
     and round things, and "any other", which is always sent. Of a piece that lies wholly to his left nothing that faces
     left is sent. A piece's `on` says it was picked (64) and which of the six ways can be seen in it. */
  const ANY = 10, SHOWS = new Uint16Array(64);
  for (let m = 0; m < 64; m++) {
    let w = 1 << ANY; for (let k = 0; k < 6; k++) if (m >> k & 1) w |= 1 << k;
    for (let q = 0; q < 4; q++) if (m >> (q & 1 ? 1 : 0) & 1 || m >> (q & 2 ? 5 : 4) & 1) w |= 1 << (6 + q);
    SHOWS[m] = w;
  }
  function faces(pa, a, b, c) {
    const ax = pa[a], ay = pa[a + 1], az = pa[a + 2], ux = pa[b] - ax, uy = pa[b + 1] - ay, uz = pa[b + 2] - az, vx = pa[c] - ax, vy = pa[c + 1] - ay, vz = pa[c + 2] - az;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, X = Math.abs(x), Y = Math.abs(y), Z = Math.abs(z), e = (X + Y + Z) * 1e-5;
    if (!(e > 0)) return ANY;
    if (Y <= e) return Z <= e ? (x > 0 ? 0 : 1) : X <= e ? (z > 0 ? 4 : 5) : 6 + (x > 0 ? 0 : 1) + (z > 0 ? 0 : 2);
    return X <= e && Z <= e ? (y > 0 ? 2 : 3) : ANY;
  }
  function mark(C, on, wide, cast) {
    const b = C.b, at = C.at, n = C.n, X = V.x, Y = V.y, Z = V.z, fx = V.fx, fy = V.fy, fz = V.fz, rx = V.rx, ry = V.ry, rz = V.rz, ux = V.ux, uy = V.uy, uz = V.uz;
    const th = wide ? V.th2 : V.th1, sh = wide ? V.sh2 : V.sh1, tv = wide ? V.tv2 : V.tv1, sv = wide ? V.sv2 : V.sv1, M = wide ? SLACK_M : HOLD_M, px = V.ph / (wide ? MIN_PX * 0.85 : MIN_PX), lim = V.limit, flim = V.flim, sun = cast && V.sun;
    const oc = V.oc, ow = wide ? 2 : 0.4, own = C.own || owners(C), mine = own !== NOBODY, box = C.box, turned = C.f && box !== null && !sun;
    let k = 0, ok = 1;
    for (let i = 0, o = 0; i < n; i++, o += 5) {
      const r = b[o + 3], m = r + M, dx = b[o] - X, dy = b[o + 1] - Y, dz = b[o + 2] - Z, f = dx * fx + dy * fy + dz * fz;
      let hit = 0;
      if (f > -m && f - m <= flim) {
        const a = dx * rx + dy * ry + dz * rz, c = dx * ux + dy * uy + dz * uz, A = f * th + m * sh, B = f * tv + m * sv;
        if (a <= A && a >= -A && c <= B && c >= -B) {
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - m; if (d <= 0.5 || (b[o + 4] * px >= d && d <= lim)) hit = 1;
          // (behind a house there is nothing to see. Nearer than eighteen metres one may look in at a window)
          if (hit && oc !== null && f > 18 && (box !== null ? oc.box(box, i * 6, ow) : oc.hid(a, c, f, r + ow)) && !(box !== null ? oc.indoors((box[i * 6] + box[i * 6 + 3]) / 2, (box[i * 6 + 1] + box[i * 6 + 4]) / 2, (box[i * 6 + 2] + box[i * 6 + 5]) / 2, (box[i * 6 + 3] - box[i * 6]) / 2, (box[i * 6 + 4] - box[i * 6 + 1]) / 2, (box[i * 6 + 5] - box[i * 6 + 2]) / 2) : oc.indoors(b[o], b[o + 1], b[o + 2]))) { hit = 0; S.behind += at[i + 1] - at[i]; }
          if (hit && mine && own[i] !== null && f > 60 && away(own[i])) hit = 0;
        }
      }
      if (!hit && sun && Math.hypot(b[o] - V.sx, b[o + 2] - V.sz) - r < V.sr + (wide ? 8 : 0)) hit = 1;
      if (hit) {
        hit = 127;
        if (turned) { const q = i * 6; hit = 64 | (X > box[q] - M ? 1 : 0) | (X < box[q + 3] + M ? 2 : 0) | (Y > box[q + 1] - M ? 4 : 0) | (Y < box[q + 4] + M ? 8 : 0) | (Z > box[q + 2] - M ? 16 : 0) | (Z < box[q + 5] + M ? 32 : 0); }
      }
      if (wide) on[i] = hit; else if (hit & ~on[i]) ok = 0;
      if (hit) k += at[i + 1] - at[i];
    }
    S.clusters += n;
    return wide || ok ? k : -k;
  }
  function choose(rec, cast) {
    if (rec.epoch === V.epoch && rec.lim === V.limit && rec.flim === V.flim) return rec.need;
    rec.epoch = V.epoch; rec.lim = V.limit; rec.flim = V.flim;
    const C = rec.C, r = mark(C, C.on, false, cast), need = Math.abs(r);
    rec.need = need;
    if (!need) return 0;
    let ok = rec.k >= 0 && r > 0;
    if (ok && rec.k > need * 2 + 600) { if (++rec.fat > 12) ok = false; } else rec.fat = 0;      // (much more in it than the lens holds, for a while: pack it again)
    if (!ok) { rec.want = mark(C, C.on, true, cast); rec.k = -1; rec.fat = 0; }
    return need;
  }
  function freeGL(attr) {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext(), M = self.__cbzGLAttr, K = M && gl && M.get(gl);      // (three's own keeper of buffers)
    if (K && K.remove) { try { K.remove(attr); } catch (e) {} }
  }
  /* BOUND TO WHAT IS GONE. Three binds a geometry once and renews it when an attribute is another OBJECT. core/heldpack.js takes
     what the packer has made off the card after 15 s in which nobody drew it (leave), and a picks' buffer is then made anew,
     another object. The corners of a sheet and a list of packets are not: the same object came back with another buffer, the
     geometry stayed bound to the one that was gone, and drew what had been in it. Flowers at a gate stood there as the heads of
     traffic signals (r104), and a part that joined a sheet after he had been away had another's corners.
     They stay on the card now for as long as the packer keeps them (_cbzSheet; tidy and letsTidy give them up), and should
     anybody take one all the same, it comes back as another object. onCard(g, k): is g's k still the buffer it was bound to. */
  function stays(a) { a.setUsage(THREE.DynamicDrawUsage); a._cbzPack = a._cbzKeep = a._cbzSheet = true; a._cbzBuf = null; return a; }
  function onCard(g, k) {
    const a = g.attributes[k], K = cardList(), d = K && K.get(a), b = d ? d.buffer : null; if (a._cbzBuf === null) { a._cbzBuf = b; return a; } if (b === a._cbzBuf) return a;
    freeGL(a); const n = stays(new a.constructor(a.array, a.itemSize, a.normalized)); if (a.meshPerAttribute) n.meshPerAttribute = a.meshPerAttribute; g.setAttribute(k, n); if (n.isInstancedBufferAttribute) g._maxInstanceCount = undefined; return n;
  }
  // a buffer for n items; grown by half again, the old one given back
  function room(rec, slot, n, size, T, Attr) {
    let a = rec[slot];
    if (a && a.array.length >= n * size && a.array.constructor === T) return a;
    if (a) freeGL(a);
    a = rec[slot] = new Attr(new T(Math.max(16, Math.ceil(n * 1.4)) * size), size);
    a.setUsage(THREE.DynamicDrawUsage); a._cbzPack = true;
    return a;
  }
  function sent(a, n) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; S.bytes += n * a.array.BYTES_PER_ELEMENT; S.repacks++; }

  /* ONE SHEET FOR WHAT MOVES. Every set of body parts, every kind of car is a pool that is
     written again in each frame, and each sent its picks by itself: 44 pieces a frame on the
     first minute of Frontier, two kilobytes apiece (looks/r84), up to 140. A piece costs an
     iPhone far more than its bytes: the page's words go to another process, and a buffer the
     card may still be reading has to be set aside for it. So the pools that move have their
     picks in one buffer, each in a place of its own that stays its own: sixteen numbers for
     where it is, four for its colour, four for what else it carries (a page of pictures).
     What was written in a frame goes up once, after the whole scene has been asked and before
     anything is drawn (three calls shadowMap.render there, whether or not the sun casts), in
     as few ranges as it lies in.
     What stands still keeps its own buffer, as before. */
  const LINE = 24, GAP = 48;                   // numbers a place; places between two ranges that are cheaper sent along than apart
  const SH = { buf: null, arr: null, cap: 0, end: 0, holes: [], recs: new Set(), wet: [], need: 0, on: false };
  function sheetFits(rec, im) {
    if (!SH.on) return false;
    const q = im.instanceMatrix, c = im.instanceColor;
    if (!(rec.runs >= HOT_AFTER || q.usage === THREE.DynamicDrawUsage) || !(q.array instanceof Float32Array)) return false;
    if (c && (c.itemSize > 4 || c.normalized || !(c.array instanceof Float32Array))) return false;
    let e = 0;
    if (rec.x) for (const k of rec.x) { const a = im.geometry.attributes[k]; e += a.itemSize; if (a.normalized || a.gpuType !== undefined && a.gpuType !== THREE.FloatType || !(a.array instanceof Float32Array)) return false; }
    return e <= 4;
  }
  function views(rec, im) {
    const at = rec.at * LINE, V4 = (n, o) => { const a = new THREE.InterleavedBufferAttribute(SH.buf, n, at + o); a._cbzPack = true; return a; };
    rec.m = V4(16, 0); rec.c = im.instanceColor ? V4(im.instanceColor.itemSize, 16) : null;
    let o = 20; if (rec.x) for (const k of rec.x) { const n = im.geometry.attributes[k].itemSize; rec["x_" + k] = V4(n, o); o += n; }
  }
  function hole(at, n) {                       // a place given back, joined to the ones beside it
    const H = SH.holes; let i = 0; while (i < H.length && H[i][0] < at) i++;
    H.splice(i, 0, [at, n]);
    if (i + 1 < H.length && at + n === H[i + 1][0]) { H[i][1] += H[i + 1][1]; H.splice(i + 1, 1); }
    if (i > 0 && H[i - 1][0] + H[i - 1][1] === at) { H[i - 1][1] += H[i][1]; H.splice(i, 1); }
    const L = H[H.length - 1]; if (L && L[0] + L[1] === SH.end) { SH.end = L[0]; H.pop(); }
  }
  function leaveSheet(rec) {
    if (!(rec.room > 0)) return;
    hole(rec.at, rec.room); rec.room = 0; SH.recs.delete(rec);
    rec.m = rec.c = null; if (rec.x) for (const k of rec.x) rec["x_" + k] = null;
  }
  function spot(n) {
    const H = SH.holes;
    for (let i = 0; i < H.length; i++) if (H[i][1] >= n) { const at = H[i][0]; if (H[i][1] === n) H.splice(i, 1); else { H[i][0] += n; H[i][1] -= n; } return at; }
    if (SH.end + n > SH.cap) return -1;
    const at = SH.end; SH.end += n; return at;
  }
  // room for n places on it. False: there is none now, he goes by himself this once, and the next picture has a larger sheet
  function onSheet(rec, im, n) {
    if (rec.room >= n) { if (!rec.c !== !im.instanceColor) views(rec, im); return true; }
    const want = (Math.ceil(n * 1.4) + 7) & ~7;
    if (rec.room > 0) leaveSheet(rec);
    const at = SH.buf ? spot(want) : -1;
    if (at < 0) { SH.need += want; return false; }
    dropOwn(rec);
    rec.at = at; rec.room = want; rec.im = im; SH.recs.add(rec); views(rec, im);
    return true;
  }
  /* Before a picture is begun, never in one: whoever has been asked already draws from the
     sheet as it was. Who has not been drawn for ten seconds gives his place up; then a
     sheet as large as was wanting. */
  function growSheet() {
    const need = SH.need; SH.need = 0;
    for (const q of SH.recs) if (V.frame - q.seen > 600) { leaveSheet(q); q.k = -1; q.pk = null; q.epoch = -1; }
    if (SH.buf && SH.end + need <= SH.cap) return;
    const cap = Math.max(1024, Math.ceil((SH.end + need) * 1.5)), arr = new Float32Array(cap * LINE), old = SH.buf;
    if (SH.arr) arr.set(SH.arr.subarray(0, SH.end * LINE));
    SH.buf = new THREE.InstancedInterleavedBuffer(arr, LINE, 1); SH.buf.setUsage(THREE.DynamicDrawUsage); SH.buf._cbzSheet = true;
    SH.arr = arr; SH.cap = cap; SH.wet.length = 0;
    for (const q of SH.recs) views(q, q.im);
    if (old) cardList().remove(old);
  }
  const cardList = () => self.__cbzGLAttr && self.__cbzGLAttr.get(SH.gl) || null;
  function flush() {
    const W = SH.wet, K = W.length ? cardList() : null; if (!K) return;
    const on = K.get(SH.buf), gl = SH.gl; if (!on || !on.buffer) return;        // (not on the card yet: it goes up whole when it is first asked for)
    W.sort((a, b) => a[0] - b[0]);
    let a = W[0][0], b = W[0][1];
    gl.bindBuffer(gl.ARRAY_BUFFER, on.buffer);
    const send = () => { gl.bufferSubData(gl.ARRAY_BUFFER, a * LINE * 4, SH.arr, a * LINE, (b - a) * LINE); S.bytes += (b - a) * LINE * 4; S.repacks++; };
    for (let i = 1; i < W.length; i++) { if (W[i][0] <= b + GAP) { if (W[i][1] > b) b = W[i][1]; } else { send(); a = W[i][0]; b = W[i][1]; } }
    send(); W.length = 0;
  }

  // what a pool carries per instance besides three's own two (a pinned picture, a tile): the same picks, in the same order
  function extras(rec, im, pick, n) {
    rec.xv = 0;
    for (const k of rec.x) {
      const q = im.geometry.attributes[k], sz = q.itemSize, src = q.array, out = room(rec, "x_" + k, n, sz, src.constructor, THREE.InstancedBufferAttribute), d = out.array;
      out.normalized = q.normalized; if (q.gpuType !== undefined) out.gpuType = q.gpuType; rec.xv += q.version;
      for (let w = 0; w < n; w++) { const u = pick[w] * sz, v = w * sz; for (let e = 0; e < sz; e++) d[v + e] = src[u + e]; }
      sent(out, n * sz);
    }
  }
  let picks = new Uint32Array(1024);
  const pickRoom = (n) => { if (picks.length < n) picks = new Uint32Array(n * 2); return picks; };
  /* IN THE OWNER'S OWN ORDER, never cluster by cluster. Two panes of glass one
     behind the other blend by who comes first, and of two surfaces in one plane
     the later wins: gathered by cluster, a broken building's inside was another
     picture (593 places of 8 px, the same frozen moment drawn both ways). */
  function gather(rec, im) {
    leaveSheet(rec);
    const on = rec.C.on, of = rec.of, N = rec.n, n = rec.want, src = im.instanceMatrix.array, col = im.instanceColor, out = room(rec, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute), d = out.array;
    const ca = col && col.array, cs = col ? col.itemSize : 0, co = ca ? room(rec, "c", n, cs, ca.constructor, THREE.InstancedBufferAttribute) : null, P = rec.x ? pickRoom(n) : null;
    if (co) co.normalized = col.normalized;
    let w = 0;
    for (let i = 0; i < N; i++) {
      const c = of[i]; if (c < 0 || !on[c]) continue;
      const s = i * 16, t = w * 16; for (let e = 0; e < 16; e++) d[t + e] = src[s + e];
      if (co) { const u = i * cs, v = w * cs; for (let e = 0; e < cs; e++) co.array[v + e] = ca[u + e]; }
      if (P) P[w] = i; w++;
    }
    sent(out, w * 16); if (co) sent(co, w * cs);
    if (P) extras(rec, im, P, w);
    rec.k = w; rec.cv = col ? col.version : -1;
  }
  function gatherIndex(rec) {
    const on = rec.C.on, of = rec.of, R = rec.runs, n = rec.want, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, out = room(rec, "i", n, 1, rec.T, THREE.BufferAttribute), d = out.array;
    let w = 0;
    for (let i = 0, N = of.length, D = rec.D; i < N; i++) if (on[of[i]]) {
      const a = R[i * 2], m = R[i * 2 + 1], way = on[of[i]];
      if (way !== 127) { const W = SHOWS[way & 63]; for (let e = a, t = a / 3; e < a + m; e += 3, t++) if (W >> (D[t >> 1] >> ((t & 1) << 2) & 15) & 1) { d[w] = src[e]; d[w + 1] = src[e + 1]; d[w + 2] = src[e + 2]; w += 3; } }
      else if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e];
    }
    sent(out, w); rec.k = w;
  }
  /* THE SHADOW'S OWN INDEX. A phone renews its shadow picture three times a second at the most (core/renderer.js), but what stood
     round him was kept in the main index in every picture for its sake, behind him too, with all its faces, and asked again
     each time. What throws a shadow has an index of its own now: what stands within the sun's frame and CAST_M more, all
     sides of it, gathered again when he has gone that far; it is put in only while the shadow is drawn. */
  const CAST = [], CAST_M = 12; let castOn = new Uint8Array(1024);
  function castIndex(rec) {
    const C = rec.C, sum = rec.attr.version; if (rec.s && rec.sver === sum && rec.ssr === V.sr && Math.hypot(rec.ssx - V.sx, rec.ssz - V.sz) < CAST_M * 0.8) return rec.s;
    if (castOn.length < C.n) castOn = new Uint8Array(C.n * 2); let n = 0; const b = C.b, at = C.at;
    for (let i = 0, o = 0; i < C.n; i++, o += 5) { const h = Math.hypot(b[o] - V.sx, b[o + 2] - V.sz) - b[o + 3] < V.sr + CAST_M ? 1 : 0; castOn[i] = h; if (h) n += at[i + 1] - at[i]; }
    rec.sver = sum; rec.ssr = V.sr; rec.ssx = V.sx; rec.ssz = V.sz; rec.sk = 0; const out = room(rec, "s", Math.max(3, n), 1, rec.T, THREE.BufferAttribute); if (!n) return out;
    const of = rec.of, R = rec.runs, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, d = out.array; let w = 0;
    for (let i = 0; i < of.length; i++) if (castOn[of[i]]) { const a = R[i * 2], m = R[i * 2 + 1]; if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e]; }
    sent(out, w); rec.sk = w; return out;
  }
  function shadowed(draw, self, args) {
    const M = CBZ.renderer.shadowMap;
    if (!V.on || !V.sun || !(M.needsUpdate || M.autoUpdate)) { CAST.length = 0; return draw.apply(self, args); }
    const was = [];
    for (let i = 0; i < CAST.length; i += 3) { const rec = CAST[i], g = CAST[i + 1]; if (!rec.C || g._cbzPk !== rec) continue; was.push(g, g.index, g.drawRange.count); g.index = castIndex(rec); g.drawRange.count = rec.sk; }
    CAST.length = 0; const parts = sheetsCast(was); listsCast(was, parts);
    try { return draw.apply(self, args); } finally { for (let i = 0; i < was.length; i += 3) { was[i].index = was[i + 1]; was[i].drawRange.count = was[i + 2]; } for (let i = 0; i < parts.length; i++) parts[i].castShadow = true; for (const P of PG.all) P.mesh.castShadow = false; LT.sets.forEach((Z) => { Z.mesh.castShadow = false; }); }
  }
  // the sheets throw the shadows of what stands on them: one draw for each, and none for the parts
  function sheetsCast(was) {
    const parts = [];
    for (const P of PG.all) {
      const B = P.box, dx = Math.max(B.min.x - V.sx, V.sx - B.max.x, 0), dz = Math.max(B.min.z - V.sz, V.sz - B.max.z, 0); if (dx * dx + dz * dz > V.sr * V.sr) continue;
      let sig = P.parts.size, n = 0; P.parts.forEach((q) => { const c = q.o.castShadow && !q.old && Math.hypot(q.x - V.sx, q.z - V.sz) - q.rad < V.sr + CAST_M && stands(q.o); q.c = c; if (c) { n += q.X.length; sig = (sig * 31 + q.at) | 0; } });
      P.parts.forEach((q) => { if (q.c) { q.o.castShadow = false; parts.push(q.o); } });
      if (!n) continue;
      if (P.csig !== sig || !P.s) { P.csig = sig; const out = room(P, "s", n, 1, Uint16Array, THREE.BufferAttribute); let w = 0; P.parts.forEach((q) => { if (q.c) { out.array.set(q.X, w); w += q.X.length; } }); sent(out, w); P.sk = w; }
      was.push(P.g, P.g.index, P.g.drawRange.count); P.g.index = P.s; P.g.drawRange.count = P.sk; P.mesh.castShadow = true;
    }
    return parts;
  }
  // each instance on its own, no clusters. fresh: its owner has written since
  function gatherEach(rec, im, fresh, list) {
    const u = im.userData; GROW = u.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W), cast = im.castShadow, P = pickRoom(n);
    if (!a || !p) return -1;                           // (nobody can say where they are or how big: whole, as buildPool says)
    let w = 0;
    if (u.packNear || u.packAbove) {                   // (only the few that stand near, and only above their roof: asked before anything else is)
      const e = W.elements, lim = u.packNear ? nearOf(u.packNear) : 1e9, L2 = lim * lim, up = u.packAbove ? V.ey : 1e9;
      for (let i = 0, o = 12; i < n; i++, o += 16) {
        const x = a[o], y = a[o + 1], z = a[o + 2], X = plain ? x : e[0] * x + e[4] * y + e[8] * z + e[12], Y = plain ? y : e[1] * x + e[5] * y + e[9] * z + e[13], Z = plain ? z : e[2] * x + e[6] * y + e[10] * z + e[14], dx = X - V.ex, dy = Y - V.ey, dz = Z - V.ez;
        if (Y <= up && dx * dx + dy * dy + dz * dz <= L2 && inst(a, i, p, W, plain) && seen(I.x, I.y, I.z, I.r, I.t, true, cast)) P[w++] = i;
      }
    } else
    for (let i = 0; i < n; i++) if (inst(a, i, p, W, plain) && seen(I.x, I.y, I.z, I.r, I.t, true, cast)) P[w++] = i;
    let same = !fresh && rec.k === w && rec.pk && rec.pk.length >= w;
    for (let i = 0; same && i < w; i++) if (rec.pk[i] !== P[i]) same = false;
    if (rec.room > 0) rec.seen = V.frame;
    if (same || !w) { rec.k = w; return w; }      // (the same ones, as they were: the buffer stands)
    if (!rec.pk || rec.pk.length < w) rec.pk = new Uint32Array(Math.ceil(w * 1.4)); rec.pk.set(P.subarray(0, w));
    const col = im.instanceColor, ca = col && col.array, cs = col ? col.itemSize : 0;
    if (list) { rec.xv = 0; if (rec.x) for (const k of rec.x) rec.xv += im.geometry.attributes[k].version; rec.cv = col ? col.version : -1; rec.k = w; rec.lv = ++LT.id; return w; }      // (the picks are all it takes)
    if (sheetFits(rec, im) && onSheet(rec, im, w)) {
      const d = SH.arr, X = rec.x, G = im.geometry.attributes;
      for (let v = 0, t = rec.at * LINE; v < w; v++, t += LINE) {
        const s = P[v] * 16; for (let e = 0; e < 16; e++) d[t + e] = a[s + e];
        if (ca) { const u = P[v] * cs; for (let e = 0; e < cs; e++) d[t + 16 + e] = ca[u + e]; }
        if (X) for (let j = 0, o = t + 20; j < X.length; j++) { const q = G[X[j]], z = q.itemSize, u = P[v] * z, f = q.array; for (let e = 0; e < z; e++) d[o++] = f[u + e]; }
      }
      if (X) { rec.xv = 0; for (const k of X) rec.xv += G[k].version; }
      SH.wet.push([rec.at, rec.at + w]); rec.seen = V.frame;
      rec.cv = col ? col.version : -1; rec.k = w;
      return w;
    }
    leaveSheet(rec);
    const out = room(rec, "m", w, 16, Float32Array, THREE.InstancedBufferAttribute), d = out.array, co = ca ? room(rec, "c", w, cs, ca.constructor, THREE.InstancedBufferAttribute) : null;
    if (co) co.normalized = col.normalized;
    for (let v = 0; v < w; v++) {
      const s = P[v] * 16, t = v * 16; for (let e = 0; e < 16; e++) d[t + e] = a[s + e];
      if (co) { const u = P[v] * cs, y = v * cs; for (let e = 0; e < cs; e++) co.array[y + e] = ca[u + e]; }
    }
    sent(out, w * 16); if (co) sent(co, w * cs); if (rec.x) extras(rec, im, P, w);
    rec.cv = col ? col.version : -1; rec.k = w;
    return w;
  }

  /* ---- THE PLAIN FORMS ------------------------------------------------------
     A tree grate in the footway is 252 triangles, a hydrant 1,154, a lamp post 313, a roof unit 820, and a street has
     hundreds of each: 330,000 triangles a frame in one street of Gang City (looks/r94), for things that are ten pixels high.
     Each has a plain form of a few boxes and tubes in its own colours, no farther off its true shape than `err` metres. The
     thing itself is drawn while that much is a pixel (packNear, above), its plain form from there on, and nothing where it
     would be a hair. All plain forms of all kinds are two draws, one of boxes and one of tubes. Nothing is kept for them:
     where each stands is read off the pool of the things themselves, so one that is knocked over or taken away is gone here too.
       CBZ.plainForms.add(pool, kind)      pool: an InstancedMesh; kind: { err, reach, r, parts: [part] }
           err     metres its shape is off. The change comes where that is one CSS pixel (0.04: 14 m on a phone held sideways, 29 m upright)
           reach   its size in metres that has to be half a pixel yet (0.9: 600 m); past that there is nothing of it
           r, y    a ball round all of it, and how high its middle is
           above   it lies flat on a roof: nothing of it for an eye below that roof
           part    { box: [w, h, d] | tube: [radius, length] or [rx, length, rz], at: [x, y, z], turn: [rx, ry, rz], hex, min, flat }
                   min   metres: this part goes when that much is less than half a pixel; max: and this one comes then, in its place
                   flat  it lies on the ground, this deep
                   or { geo, mat, key }: a shape of its own, one draw for each key. rgb: linear, for hex; srgb: hex is a paint, not a corner's colour
       CBZ.plainForms.clear()              a new world is being built: whoever is not in the scene any more is let go
     Only where the pack is: another camera, a tablet and a desk see the things themselves, as ever. */
  const NEAR_PX = 1, nearOf = (err) => err * V.eph / NEAR_PX;
  const PL = { src: [], pools: new Map(), epoch: -1, vers: -1, n: 0 };
  const _e = new THREE.Euler(), _qq = new THREE.Quaternion(), _sc = new THREE.Vector3(), _c = new THREE.Color();
  function plainPool(key, geo, mat) {
    let q = PL.pools.get(key); if (q) return q;
    const im = new THREE.InstancedMesh(geo, mat, 1); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    im.name = "plain-" + key; im.count = 0; im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = im.receiveShadow = false; im.raycast = function () {}; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    q = { im: im, m: null, c: null, n: 0, M: new Float32Array(64 * 16), K: new Float32Array(64 * 3) }; im.userData.packPlain = q; im.userData.dynamic = true;
    PL.pools.set(key, q); return q;
  }
  function plainKind(kind) {
    if (kind._made) return kind._made;
    const L = kind.parts.map((p) => {
      const box = p.box, t = p.tube; let q;
      if (p.geo) q = plainPool(p.key, p.geo, p.mat); else { const base = CBZ.cmat ? CBZ.cmat(0xffffff) : new THREE.MeshLambertMaterial({ color: 0xffffff }); q = plainPool(box ? "box" : "tube", box ? CBZ.shape.box() : CBZ.shape.tube(), CBZ.shape.mat(base, !box)); }
      if (box) _sc.set(box[0], box[1], box[2]); else if (t) _sc.set(t[0] * 2, t[1], (t[2] || t[0]) * 2); else _sc.set(1, 1, 1);
      const at = p.at || [0, 0, 0], r = p.turn || [0, 0, 0]; _qq.setFromEuler(_e.set(r[0], r[1], r[2]));
      const h = p.hex == null ? 0xffffff : p.hex, k = p.rgb ? p.rgb : p.srgb ? _c.setHex(h).toArray() : [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];      // (the kits write their vertex colours as they stand)
      return { q: q, e: new THREE.Matrix4().compose(_v.set(at[0], at[1], at[2]), _qq, _sc).elements.slice(), k: k, min: p.min || 0, max: p.max || 0, flat: p.flat || 0 };
    });
    return (kind._made = { L: L, err: kind.err, reach: kind.reach || 1e6, r: kind.r || 1, y: kind.y || 0, above: !!kind.above });
  }
  CBZ.plainForms = {
    add: function (im, kind) {
      if (CBZ.deviceClass !== "phone" || !im || !im.isInstancedMesh || !im.instanceMatrix) return false;
      const K = plainKind(kind); im.userData.packNear = kind.err; if (kind.above) im.userData.packAbove = 1;
      PL.src.push({ im: im, attr: im.instanceMatrix, col: im.instanceColor, n: im.count, K: K }); PL.epoch = -1; im.addEventListener("dispose", plainGone); return true;
    },
    clear: function () { for (const S of PL.src.slice()) if (!inScene(S.im)) plainGone({ target: S.im }); PL.epoch = -1; },
    stats: function () { const o = { from: PL.src.length }; PL.pools.forEach((q, k) => { o[k] = q.n; }); return o; },
  };
  // (who is let go here is drawn as himself at any distance, should he come back)
  function plainGone(e) { const im = e.target, i = PL.src.findIndex((S) => S.im === im); if (i >= 0) PL.src.splice(i, 1); delete im.userData.packNear; im.removeEventListener("dispose", plainGone); PL.epoch = -1; }
  const inScene = (o) => { while (o.parent) o = o.parent; return o === CBZ.scene; };
  // (on the page and in it: the streamer, the culling and the fog hide the things, and their plain forms with them)
  const stands = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === CBZ.scene) return true; } return false; };
  function plainGather() {
    PL.pools.forEach((q) => { q.n = 0; }); PL.n = 0; V.limit = 1e9; V.flim = V.fog;
    for (let s = 0; s < PL.src.length; s++) {
      const S = PL.src[s], im = S.im, K = S.K, L = K.L; if (!stands(im)) continue;
      const c = im._cellC; if (c && !seen(c.x, c.y, c.z, c.r, 1e6, true, false)) continue;
      const a = S.attr.array, tint = S.col && S.col.array, W = im.matrixWorld, e = W.elements, flat0 = isPlain(W); if (!a) continue;      // (asked for only now: core/heldpack.js keeps packed what nobody reads)
      const near = nearOf(K.err), far = K.reach * V.eph / MIN_PX, N2 = near * near, F2 = Math.min(far, V.fog + 4) * Math.min(far, V.fog + 4), n = Math.min(S.n, a.length / 16);
      for (let i = 0, o = 0; i < n; i++, o += 16) {
        let x = a[o + 12], y = a[o + 13], z = a[o + 14]; if (!flat0) { const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13]; z = e[2] * x + e[6] * y + e[10] * z + e[14]; x = X; y = Y; }
        const dx = x - V.ex, dy = y - V.ey, dz = z - V.ez, d2 = dx * dx + dy * dy + dz * dz; if (d2 <= N2 || d2 > F2 || K.above && dy > 0) continue;
        const sy = Math.sqrt(a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6]); if (!(sy > 1e-4) || !seen(x, y + K.y * sy, z, K.r * sy, 1e6, true, false)) continue;
        const d = Math.sqrt(d2), px = V.eph / d / MIN_PX;
        for (let p = 0; p < L.length; p++) {
          const Q = L[p]; if (Q.min && Q.min * px < 1 || Q.max && Q.max * px >= 1 || Q.flat && Q.flat * Math.abs(dy) / d * px < 1) continue;
          const q = Q.q, t = q.n * 16, k = q.n * 3; if (t + 16 > q.M.length) { q.M = more(q.M, t + 16); q.K = more(q.K, k + 3); }
          const M = q.M, P = Q.e; for (let j = 0; j < 16; j += 4) { const u = P[j], v = P[j + 1], w = P[j + 2], g = P[j + 3]; M[t + j] = a[o] * u + a[o + 4] * v + a[o + 8] * w + a[o + 12] * g; M[t + j + 1] = a[o + 1] * u + a[o + 5] * v + a[o + 9] * w + a[o + 13] * g; M[t + j + 2] = a[o + 2] * u + a[o + 6] * v + a[o + 10] * w + a[o + 14] * g; M[t + j + 3] = g; }
          if (!flat0) { _m4.fromArray(M, t).premultiply(W).toArray(M, t); }
          const c0 = tint ? tint[i * 3] : 1, c1 = tint ? tint[i * 3 + 1] : 1, c2 = tint ? tint[i * 3 + 2] : 1;
          q.K[k] = Q.k[0] * c0; q.K[k + 1] = Q.k[1] * c1; q.K[k + 2] = Q.k[2] * c2; q.n++; PL.n++;
        }
      }
    }
    PL.pools.forEach((q) => { const n = q.n; if (!n) return; const m = room(q, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute), c = room(q, "c", n, 3, Float32Array, THREE.InstancedBufferAttribute); m.array.set(q.M.subarray(0, n * 16)); c.array.set(q.K.subarray(0, n * 3)); sent(m, n * 16); sent(c, n * 3); });
  }
  function packPlain(im, q) {
    let v = PL.src.length; for (let i = 0; i < PL.src.length; i++) v += PL.src[i].attr.version;
    if (PL.epoch !== V.epoch || PL.vers !== v) { PL.epoch = V.epoch; PL.vers = v; plainGather(); }
    if (!q.n) { S.skipped++; return true; }
    S.pools++; S.sent += q.n * tris(im.geometry);
    swapped.push(0, im, im.instanceMatrix, im.instanceColor, 0); im.instanceMatrix = q.m; im.instanceColor = q.c; im.count = q.n; halve(im.geometry);
    return false;
  }
  // (a box is sent by its first three sides, CBZ.shape)
  function halve(g) { if (g._cbzHalf) { swapped.push(3, g, 0, 0, 0); g.drawRange.count = g._cbzHalf; } }

  /* ---- what may be divided ------------------------------------------------- */
  // (a shader that moves its corners can put them anywhere: core/instcull.js reads it for that)
  const okMat = (m) => { const f = THREE.InstancedMesh.cbzCull && THREE.InstancedMesh.cbzCull.materialOk; return !m || !Array.isArray(m) && (f ? f(m) : !(m.isShaderMaterial || m.isRawShaderMaterial || m.displacementMap)); };
  // (null: it can be divided. A word: why not)
  function why(o) {
    const g = o.geometry, u = o.userData;
    if (!g) return "no geometry";
    if (u && u.packAll) return "asked to be left whole";
    if (o.onBeforeRender !== NOOP) return "places itself as it is drawn";
    if (!okMat(o.material) && !(u && u.packGrow > 0)) return "its shader moves its corners";
    if (g.morphAttributes && g.morphAttributes.position && g.morphAttributes.position.length) return "morphs";
    if (o.isInstancedMesh) {
      if (o.morphTexture || !o.instanceMatrix || !o.instanceMatrix.array || !g.attributes.position) return "no matrices";
      // (what else it carries per instance goes along, if the geometry is this pool's alone)
      for (const k in g.attributes) { const q = g.attributes[k]; if (q.isInstancedBufferAttribute && (q.meshPerAttribute !== 1 || !q.array || (g._cbzPoolOf && g._cbzPoolOf !== o))) return "carries " + k + " per instance, and shares it"; }
      return null;
    }
    return !o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || g.isInstancedBufferGeometry ? "not a plain mesh" : !g.index ? "no index" : !g.attributes.position ? "no corners" : g.groups && g.groups.length ? "several materials" : null;
  }
  const fit = (o) => why(o) === null;

  /* ---- WHAT STANDS STILL, ON ONE SHEET ---------------------------------------
     A street of Gang City was 733 draws (looks/r98, r99), and a phone pays for each as much as for hundreds of triangles. A third
     of them were single plain things that never move and differ in nothing but their colour: the walls of one house, its floors,
     its lift's shaft, the parts of it no other pass could merge. Each had to be a mesh of its own, because each is hidden,
     carved and taken away by itself.
     They stay what they are, to everybody. But where the packer draws, a part's corners stand on a sheet with those of its
     neighbours (a sheet for each PAGE metres of ground), in the world and in its colour, and each picture has an index of what was
     asked for: three asks for a part only when it is visible, with all that it hangs on, so what the game hides is gone here in
     the same picture. Of each part only the sides that look at him are sent (faces, above), and none that stands behind houses.
       WHO   a frozen mesh (core/staticfreeze.js) of a plain Lambert material: no picture, no shader of its own, solid,
             one side, in the common fog. At most PART_MAX triangles; what is larger is divided by itself (below).
       WHEN IT CHANGES, in any way (its geometry, a carved wall, its colour, its material, its place), it leaves the sheet in that
             picture and draws itself; it is taken on again a while later, and not a third time.
     Another camera, a mirror, a tablet and a desk draw the parts themselves. ?cfg_DRAW_PACK_STAND=0: nobody is taken on. */
  const PAGE = 192, PAGE_MAX = 65535, PART_MAX = 4000, AGAIN = 300, FORGET = 5400, CALM = 120;
  const PG = { by: new Map(), all: [], wait: [], mat: null, parts: 0 };
  const PICS = ["map", "alphaMap", "aoMap", "emissiveMap", "lightMap", "envMap", "specularMap", "bumpMap", "normalMap", "displacementMap", "gradientMap"], OWN = Object.prototype.hasOwnProperty;
  /* THE KINDS OF SHEET. plain; glow: a plain colour that also shines by itself (a lamp's box, a lit sign's edge), its light a
     colour at each corner; and a material that says itself how its things go on a sheet (userData.stand: { key, mat(), attrs:
     [[name, numbers a corner]], put(write, o, x, y, z) }, the roof decks of world/building_dress.js). */
  const GLOW = { key: "g", own: false, attrs: [["aGlow", 3]], made: null, mat: function (m) {
    if (this.made) return this.made; const q = this.made = new THREE.MeshLambertMaterial({ vertexColors: true }); q.name = "what stands and glows"; q._shared = true;
    q.onBeforeCompile = function (sh) { sh.vertexShader = "attribute vec3 aGlow;\nvarying vec3 vGlow;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;"); sh.fragmentShader = "varying vec3 vGlow;\n" + sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;"); };
    q.customProgramCacheKey = function () { return "cbz-stand-glow-1"; }; return q;
  }, put: function (w, o) { const m = o.material, k = m.emissiveIntensity; w[0] = m.emissive.r * k; w[1] = m.emissive.g * k; w[2] = m.emissive.b * k; } };
  const PLAIN = { key: "", attrs: [], mat: function () { if (!PG.mat) { PG.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); PG.mat.name = "what stands still"; PG.mat._shared = true; } return PG.mat; }, put: null };
  /* WHAT ELSE DOES A MATERIAL SAY? What is drawn for a thing, on a sheet or out of a list, wears another material than the thing
     has, and whatever that one was not told of is missing from the picture. The people's look (world/materials.js, a word in
     `defines`) was: whoever walked past was drawn in the colour of his number, pale, a red shirt pink, and it was live for a
     night (looks/r112/tone.jpg). So nothing is taken on trust: every field of a material that is not as three makes it, and that
     whoever asks here does not carry over himself (below), keeps its thing to itself; and so does a word in `defines`. */
  const CARRIED = new Set(["uuid", "name", "type", "version", "userData", "color", "emissive", "emissiveIntensity", "map", "side", "vertexColors", "opacity", "transparent", "depthWrite", "visible", "_alphaTest", "alphaTest"]);
  const IDLE = /^(blend(Src|Dst|Equation|Color|Alpha)|stencil(Func|Ref|Fail|ZFail|ZPass|FuncMask)|stencilWriteMask|polygonOffset(Factor|Units)|(reflectivity|refractionRatio|combine|envMap(Rotation|Intensity)|specularIntensity)$|(lightMap|aoMap)Intensity|bumpScale|normal(MapType|Scale)|displacement(Scale|Bias)|wireframeLine|clip(Shadows|Intersection)|forceSinglePass|allowOverride|gradientMap$|_listeners$)/;
  const MADE = new Map();
  function oddField(m) {
    let L = MADE.get(m.type); if (!L) { const d = m.isMeshBasicMaterial ? new THREE.MeshBasicMaterial() : new THREE.MeshLambertMaterial(); MADE.set(m.type, L = Object.keys(d).filter((k) => !CARRIED.has(k) && !IDLE.test(k) && (d[k] === null || typeof d[k] !== "object")).map((k) => [k, d[k]])); }
    for (let i = 0; i < L.length; i++) if (m[L[i][0]] !== L[i][1]) return L[i][0]; return null;
  }
  const words = (m) => { let n = 0; if (m.defines) for (const k in m.defines) n += k === "CBZ_LOOK" ? 1 : k === "CBZ_HAIR" ? 2 : 64; return n; };      // (1 the look, 3 hair)
  const glows = (m) => m.emissiveIntensity > 0 && !!m.emissive && (m.emissive.r > 0 || m.emissive.g > 0 || m.emissive.b > 0);
  const kindOfMat = (m) => { if (!m || Array.isArray(m)) return null; const k = m.userData && m.userData.stand; return k ? typeof k.mat === "function" ? k : null : plainMat(m) ? (glows(m) ? GLOW : PLAIN) : null; };
  function plainMat(m) {
    if (!m || !m.isMeshLambertMaterial || m.transparent || m.opacity !== 1 || m.alphaTest > 0 || m.side !== 0 || m.polygonOffset || !m.fog || m.flatShading || m.wireframe || !m.depthTest || !m.depthWrite || !m.colorWrite || !m.visible || m.stencilWrite || m.blending !== 1 || !m.toneMapped || m.alphaHash || m.clippingPlanes || m.shadowSide || m.dithering) return false;
    if (OWN.call(m, "onBeforeCompile") || OWN.call(m, "customProgramCacheKey") || words(m)) return false;
    for (let i = 0; i < PICS.length; i++) if (m[PICS[i]]) return false;
    return oddField(m) === null;
  }
  const JUST = { position: 1, normal: 1, color: 1, uv: 1 };
  // (built after the city was frozen, a lift's penthouse: it hangs on what is frozen, all the way up, and nothing hangs on it)
  function leafOnStone(o) { if (o.children.length) return false; for (let p = o.parent; p; p = p.parent) { if (p.matrixAutoUpdate || p.userData && (p.userData.dynamic || p.userData.mover)) return false; if (p === CBZ.scene) return true; } return false; }
  function mayStand(o, g) {
    const u = o.userData, P = g.attributes.position;
    if (o.matrixAutoUpdate && !leafOnStone(o) || o.isSkinnedMesh || o.isInstancedMesh || o.renderOrder || o.layers.mask !== 1 || !o.parent || o._cbzInterior || o._cbzRoom || o.onBeforeRender !== NOOP || Array.isArray(o.material) || !P || !g.attributes.normal || P.isInterleavedBufferAttribute) return false;
    if (u && (u.packReach || u.packSelf || u.packAll || u.packGrow || u.packPage || u.dynamic || u.mover)) return false;
    const n = g.index ? g.index.count : P.count; if (!(n >= 3) || n > PART_MAX * 3 || g._cbzPk || g._cbzNoDraw || g.drawRange.start || g.drawRange.count !== Infinity || g.morphAttributes.position && g.morphAttributes.position.length) return false;      // (a box has six groups; with one material they mean nothing)
    for (const k in g.attributes) if (!JUST[k]) return false;
    return kindOfMat(o.material) !== null;
  }
  // true: he is on the sheet, do not draw him. false: he draws himself
  function standing(o, g) {
    const q = o._cbzSt;
    if (q === null) return false;
    if (q === undefined) {
      if (!mayStand(o, g)) { o._cbzSt = null; return false; }
      const A = g.attributes, R = { o: o, g: g, p: held(A.position), n: held(A.normal), c: o.material.vertexColors && A.color ? held(A.color) : null, x: g.index ? held(g.index) : null, wait: true, calm: o.matrixAutoUpdate ? V.frame + CALM : 0, W: o.matrixAutoUpdate ? o.matrixWorld.elements.slice() : null };
      if (!R.p || !R.n || g.index && !R.x || o.material.vertexColors && !R.c) { o._cbzSt = { again: V.frame + 1800 }; return false; }      // (the card alone has it: later, perhaps)
      o._cbzSt = R; PG.wait.push(R); return false;
    }
    if (q.page) { if (same(q, o, g)) { const P = q.page; if (P.no === V.frame || !linked(P.mesh)) return false; q.seen = P.want = V.frame; return true; } leave(q); return false; }
    if (q.again && V.frame > q.again) o._cbzSt = undefined;
    return false;
  }
  function same(q, o, g) {
    const m = o.material, c = m.color, e = o.matrixWorld.elements, W = q.W;
    if (q.old || o.receiveShadow !== q.recv || g !== q.g || g.attributes.position !== q.P || q.P.version !== q.pv || g.index !== q.X0 || m !== q.m || m.version !== q.mv || c.r !== q.r || c.g !== q.gr || c.b !== q.bl || m.transparent || m.opacity !== 1 || !q.kind.own && (m.emissive.r * m.emissiveIntensity !== q.er || m.emissive.g * m.emissiveIntensity !== q.eg || m.emissive.b * m.emissiveIntensity !== q.eb)) return false;
    for (let i = 0; i < 16; i++) if (W[i] !== e[i]) return false;
    return true;
  }
  function leave(q, quiet) {
    const P = q.page; if (!P) return; q.page = null; P.parts.delete(q); PG.parts--; if (q.have) P.dirty = true;
    P.csig = null; holeIn(P, q.at, q.n); const L = q.g._cbzStands, i = L ? L.indexOf(q) : -1; if (i >= 0) L.splice(i, 1);
    const o = q.o; if (o._cbzSt === q) { if (quiet) o._cbzSt = undefined; else { o._cbzStN = (o._cbzStN || 0) + 1; o._cbzSt = o._cbzStN > 2 ? null : { again: V.frame + AGAIN }; } }
  }
  function holeIn(P, at, n) {
    const H = P.holes; let i = 0; while (i < H.length && H[i][0] < at) i++; H.splice(i, 0, [at, n]);
    if (i + 1 < H.length && at + n === H[i + 1][0]) { H[i][1] += H[i + 1][1]; H.splice(i + 1, 1); }
    if (i > 0 && H[i - 1][0] + H[i - 1][1] === at) { H[i - 1][1] += H[i][1]; H.splice(i, 1); }
    const L = H[H.length - 1]; if (L && L[0] + L[1] === P.end) { P.end = L[0]; H.pop(); }
  }
  // a place for n corners on a sheet of that square (a second sheet when the first is full)
  /* NOBODY GIVES HIS PLACE AWAY BEFORE THE OTHER CAN DRAW. While a program is still with the driver, what wears it is left out
     of the picture (core/fxwarm.js, 4), and a sheet wears the walls of a street. So until its program is linked the parts draw
     themselves, and the pools of a list too. The programs are asked for behind the loading card (the set at the end). */
  function linked(mesh) { if (mesh._cbzLinked) return true; if (!CBZ.programTicket) return (mesh._cbzLinked = true); const t = mesh._cbzTicket !== undefined ? mesh._cbzTicket : (mesh._cbzTicket = CBZ.programTicket(mesh)); return (mesh._cbzLinked = t === null || CBZ.programLinked(t)); }
  function placeFor(key, n, kind, m0) {
    let L = PG.by.get(key); if (!L) PG.by.set(key, L = []);
    for (const P of L) {
      for (let i = 0; i < P.holes.length; i++) if (P.holes[i][1] >= n) { const at = P.holes[i][0]; if (P.holes[i][1] === n) P.holes.splice(i, 1); else { P.holes[i][0] += n; P.holes[i][1] -= n; } return [P, at]; }
      if (P.end + n <= PAGE_MAX) { const at = P.end; if (P.end + n > P.cap) growPage(P, P.end + n); P.end += n; return [P, at]; }
    }
    const g = new THREE.BufferGeometry(), m = kind.mat(m0), mesh = new THREE.Mesh(g, m), P = { key: key, kind: kind, mesh: mesh, g: g, cap: 0, end: n, holes: [], parts: new Set(), i: null, k: 0, epoch: -1, dirty: false, fat: 0, box: new THREE.Box3(), last: V.frame };
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); mesh.name = "what stands still"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = function () {}; mesh.castShadow = false; mesh.receiveShadow = key.charAt(key.length - 1) === "s"; mesh.userData.packPage = P; mesh.userData.dynamic = true;
    growPage(P, n); L.push(P); PG.all.push(P); CBZ.scene.add(mesh); return [P, 0];
  }
  function growPage(P, n) {
    let cap = Math.max(4096, P.cap); while (cap < n) cap *= 2; cap = Math.min(cap, PAGE_MAX); const g = P.g;
    const put = (k, T, z, norm) => { const was = g.attributes[k], d = new T(cap * z); if (was) { d.set(was.array); freeGL(was); } g.setAttribute(k, stays(new THREE.BufferAttribute(d, z, norm))); };
    put("position", Float32Array, 3, false); put("normal", Int8Array, 4, true); put("color", Uint16Array, 4, true); for (const a of P.kind.attrs) put(a[0], Float32Array, a[1], false); P.cap = cap;
  }
  const _n3 = new THREE.Matrix3(), unit = (a, arr) => !a.normalized ? 1 : arr instanceof Int16Array ? 1 / 32767 : arr instanceof Uint16Array ? 1 / 65535 : arr instanceof Int8Array ? 1 / 127 : arr instanceof Uint8Array ? 1 / 255 : 1;
  const RX = []; for (let i = 0; i <= ANY; i++) RX.push([]);
  function take(R) {
    const o = R.o, g = R.g, m = o.material, A = g.attributes, e = o.matrixWorld.elements, n = A.position.count, nt = Math.floor((R.x ? R.x.length : n) / 3);
    if (n > PAGE_MAX) { o._cbzSt = null; return; }
    const kind = kindOfMat(m), own = !!kind.own;      // (own: the sheet wears a twin of this very material, its colour and all)
    const box = new Float32Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), P3 = new Float32Array(n * 3), zp = A.position.itemSize, up = unit(A.position, R.p);
    for (let i = 0; i < n; i++) {
      const x = R.p[i * zp] * up, y = R.p[i * zp + 1] * up, z = R.p[i * zp + 2] * up;
      for (let k = 0; k < 3; k++) { const v = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k]; P3[i * 3 + k] = v; if (v < box[k]) box[k] = v; if (v > box[3 + k]) box[3 + k] = v; }
    }
    if (!(box[3] >= box[0])) { o._cbzSt = null; return; }
    const cx = (box[0] + box[3]) / 2, cy = (box[1] + box[4]) / 2, cz = (box[2] + box[5]) / 2, S0 = placeFor(Math.floor(cx / PAGE) + "," + Math.floor(cz / PAGE) + kind.key + (o.receiveShadow ? "s" : ""), n, kind, m), P = S0[0], at = S0[1], G = P.g.attributes;
    G.position.array.set(P3, at * 3);
    _n3.getNormalMatrix(o.matrixWorld); const N = _n3.elements, zn = A.normal.itemSize, dn = G.normal.array, zc = R.c ? A.color.itemSize : 0, uc = R.c ? unit(A.color, R.c) : 1, dc = G.color.array, cr = own ? 1 : m.color.r, cg = own ? 1 : m.color.g, cb = own ? 1 : m.color.b, w16 = (v) => v <= 0 ? 0 : v >= 1 ? 65535 : Math.round(v * 65535);
    for (let i = 0, t = at * 4; i < n; i++, t += 4) {
      const x = R.n[i * zn], y = R.n[i * zn + 1], z = R.n[i * zn + 2], a = N[0] * x + N[3] * y + N[6] * z, b = N[1] * x + N[4] * y + N[7] * z, c = N[2] * x + N[5] * y + N[8] * z, l = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
      dn[t] = Math.round(a * l); dn[t + 1] = Math.round(b * l); dn[t + 2] = Math.round(c * l);
      if (R.c) { dc[t] = w16(R.c[i * zc] * uc * cr); dc[t + 1] = w16(R.c[i * zc + 1] * uc * cg); dc[t + 2] = w16(R.c[i * zc + 2] * uc * cb); } else { dc[t] = w16(cr); dc[t + 1] = w16(cg); dc[t + 2] = w16(cb); }
      dc[t + 3] = 65535;
    }
    for (let k = 0, w = kind.attrs; k < w.length; k++) { const A1 = G[w[k][0]], z = w[k][1], d = A1.array, one = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { kind.put(one, o, R.p[i * zp] * up, R.p[i * zp + 1] * up, R.p[i * zp + 2] * up, k); for (let c = 0; c < z; c++) d[(at + i) * z + c] = one[c]; } A1.addUpdateRange(at * z, n * z); A1.needsUpdate = true; }
    G.position.addUpdateRange(at * 3, n * 3); G.normal.addUpdateRange(at * 4, n * 4); G.color.addUpdateRange(at * 4, n * 4); G.position.needsUpdate = G.normal.needsUpdate = G.color.needsUpdate = true;
    // its triangles by the way they face; a mirrored one turned the right way round
    const flip = o.matrixWorld.determinant() < 0;
    for (let t = 0; t < nt; t++) { let a = R.x ? R.x[t * 3] : t * 3, b = R.x ? R.x[t * 3 + 1] : t * 3 + 1, c = R.x ? R.x[t * 3 + 2] : t * 3 + 2; if (flip) { const s = b; b = c; c = s; } RX[faces(P3, a * 3, b * 3, c * 3)].push(at + a, at + b, at + c); }
    const X = new Uint16Array(nt * 3), run = new Uint32Array(ANY + 2); let w = 0; for (let k = 0; k <= ANY; k++) { X.set(RX[k], w); w += RX[k].length; run[k + 1] = w; RX[k].length = 0; }
    const q = { o: o, g: g, m: m, recv: o.receiveShadow, mv: m.version, P: A.position, pv: A.position.version, X0: g.index, kind: kind, r: m.color.r, gr: m.color.g, bl: m.color.b, er: own ? 0 : m.emissive.r * m.emissiveIntensity, eg: own ? 0 : m.emissive.g * m.emissiveIntensity, eb: own ? 0 : m.emissive.b * m.emissiveIntensity, W: e.slice(), page: P, at: at, n: n, X: X, run: run, box: box, x: cx, y: cy, z: cz, rad: Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / 2, have: 0, need: 0, seen: V.frame - 1, ep: -1, old: false };      // (seen: not in this picture yet, he may just have been hidden)
    o._cbzSt = q; P.parts.add(q); P.box.expandByPoint(_v.set(box[0], box[1], box[2])).expandByPoint(_v.set(box[3], box[4], box[5])); PG.parts++; P.dirty = true;
    if (!g._cbzStands) { g._cbzStands = []; g.addEventListener("dispose", function () { for (const p of g._cbzStands.slice()) { p.old = true; leave(p, true); } }); }
    g._cbzStands.push(q);
  }
  function takeOn() {
    if (!PG.wait.length) return; const t0 = performance.now(), until = t0 + (PG.wait.length > 60 ? 3 : 1.2);
    let i = 0; const later = []; while (i < PG.wait.length && performance.now() < until) {
      const R = PG.wait[i++], o = R.o; if (o._cbzSt !== R) continue;
      if (R.W) { if (!sameM(R.W, o.matrixWorld.elements)) { o._cbzSt = null; continue; } if (V.frame < R.calm && o.parent) { later.push(R); continue; } }      // (he may be going to move)
      if (!o.parent || o.geometry !== R.g || !mayStand(o, R.g)) { o._cbzSt = o.parent ? null : undefined; continue; }
      try { take(R); } catch (e) { o._cbzSt = null; odd(o, "not on the sheet, " + (e && e.message)); }
    }
    PG.wait.splice(0, i); for (const R of later) PG.wait.push(R); S.buildMs += performance.now() - t0;
  }
  // (seen() goes by the distance and the fog of whoever was asked last: a number on a door has seventy metres. A sheet, a list
  // and the ground have neither)
  function anyway() { V.limit = V.flim = 1e9; }
  // which of its sides, if any (64: it is drawn; the six ways)
  function sides(q, wide) {
    const M = wide ? SLACK_M : HOLD_M, dx = q.x - V.x, dy = q.y - V.y, dz = q.z - V.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - q.rad;
    if (d > 8) {
      const f = dx * V.fx + dy * V.fy + dz * V.fz; if (f - q.rad > V.fog + (wide ? 8 : 0) || q.rad * 2 * V.ph < TUNE.small * d * (wide ? 0.85 : 1)) return 0;
      const b = q.box; if (V.oc !== null && d > 18 && V.oc.box(b, 0, wide ? 2 : 0.4) && !V.oc.indoors(q.x, q.y, q.z, (b[3] - b[0]) / 2, (b[4] - b[1]) / 2, (b[5] - b[2]) / 2)) return 0;
    }
    const b = q.box; return 64 | (V.x > b[0] - M ? 1 : 0) | (V.x < b[3] + M ? 2 : 0) | (V.y > b[1] - M ? 4 : 0) | (V.y < b[4] + M ? 8 : 0) | (V.z > b[2] - M ? 16 : 0) | (V.z < b[5] + M ? 32 : 0);
  }
  // when everything has been asked and nothing is drawn yet: the index of each sheet in the lens
  function sheets() {
    if (!V.on) return; anyway();
    for (const P of PG.all) {
      if (P.last !== V.frame) continue;
      let re = P.dirty, need = 0; const fresh = P.epoch !== V.epoch; P.epoch = V.epoch;
      P.parts.forEach((q) => {
        if (q.seen === V.frame) { if (fresh || q.ep !== V.epoch) { q.ep = V.epoch; q.need = sides(q, false); } if (q.need & ~q.have) re = true; if (q.need) need += q.X.length; }
        // (not asked for: beside the lens, hidden, or it is somewhere else by now, and its old corners would still be here)
        else if (q.old || q.have && !same(q, q.o, q.o.geometry)) { leave(q); re = true; }
        else if (q.have && !stands(q.o)) re = true;
      });
      if (!re && P.k > need * 2 + 2400) { if (++P.fat > 12) re = true; } else P.fat = 0;
      if (re) gatherPage(P);
      P.g.drawRange.count = P.k; S.sent += P.k / 3;
    }
  }
  function gatherPage(P) {
    let n = 0; P.dirty = false; P.fat = 0;
    P.parts.forEach((q) => { q.have = q.seen === V.frame || seen(q.x, q.y, q.z, q.rad, 1e6, true, false) && stands(q.o) && same(q, q.o, q.o.geometry) ? sides(q, true) : 0; if (q.have) n += q.X.length; });
    P.k = 0; if (!n) return;
    const out = room(P, "i", n, 1, Uint16Array, THREE.BufferAttribute), d = out.array; let w = 0;
    P.parts.forEach((q) => {
      if (!q.have) return; const W = SHOWS[q.have & 63], R = q.run;
      for (let k = 0; k <= ANY; k++) { if (!(W >> k & 1)) continue; const a = R[k]; while (k < ANY && W >> (k + 1) & 1) k++; const b = R[k + 1]; if (b > a) { if (b - a > 48) d.set(q.X.subarray(a, b), w); else for (let e = a, t = w; e < b; e++, t++) d[t] = q.X[e]; w += b - a; } }
    });
    if (P.g.index !== out) P.g.index = out; P.k = w; if (w) sent(out, w);
  }
  // (whoever has left the scene, or was not seen for a minute and a half, gives his place back)
  function tidy() {
    for (let i = PG.all.length - 1; i >= 0; i--) {
      const P = PG.all[i]; P.parts.forEach((q) => { if (V.frame - q.seen > FORGET || !inScene(q.o)) leave(q, true); });
      if (P.parts.size) continue;
      for (const k in P.g.attributes) freeGL(P.g.attributes[k]); if (P.i) freeGL(P.i); if (P.s) freeGL(P.s); P.g.dispose(); if (P.mesh.parent) P.mesh.parent.remove(P.mesh); PG.all.splice(i, 1); const L = PG.by.get(P.key); L.splice(L.indexOf(P), 1); if (!L.length) PG.by.delete(P.key);
    }
  }
  // core/batch.js cuts a hole into a merged wall, or a house out of a street: the corners here are no longer his
  CBZ.standChanged = function (g) { const L = g && g._cbzStands; if (L) for (const q of L) q.old = true; };

  /* ---- MANY SHAPES IN ONE DRAW -----------------------------------------------
     A pool is one shape many times over, and one draw. But forty people are seventy shapes (a shoe, a sleeve, a head of hair:
     entities/pedinstance.js), a crossing is fifteen, each two or three times over: a hundred draws in a street (looks/r99/mats)
     for what is, to the card, all the same thing: triangles in a plain colour, somewhere.
     The shapes lie in a picture now (SHAPES: where each corner is, which way it looks, its colour, its place on a cloth), cut
     into packets of LET triangles. Where each picked instance is, and in which colour, lies in another (ROWS). One draw goes
     over a list of (packet, instance). A pool that is on such a list draws nothing itself; its picks are the ones the packer
     has chosen anyway, and nothing of the pool, its owner or its colours is changed.
       WHO   a pool of plain Lambert or Basic material, solid; or one out of a texture page of pedinstance.js, whose cloth is
             the page and whose slot on it comes with each instance. One list for each cloth, each kind of side, and one each for
             what moves and what stands, so that standing things are not sent again in every picture.
     Another camera draws the pools themselves. ?cfg_DRAW_PACK_LETS=0: every pool draws itself. 
     OFF SINCE 61 (Dec 23), =1 turns it on: people who walk stood there paler than they are, a red shirt pink (looks/r112/tone.jpg).
     It was the word their material carries (oddField, words, above) and is cured; it stays off until somebody has looked. */
  const LET = 16, LV = LET * 3, LW = 1536, LROWS = 128, LMAX = 12000, SHAPE_MAX = 3000;
  const LT = { tex: { value: null }, d: null, rows: 0, n: 0, by: new WeakMap(), sets: new Map(), used: [], id: 0, lets: 0 };
  const LOOK_L = { position: 1, normal: 1, color: 1, uv: 1, bodyFx: 1 };
  // the name of the list it belongs to, or null
  function listOf(im, rec) {
    const m = im.material, g = im.geometry; if (Array.isArray(m)) return null;
    const sg = m.alphaTest * 64 + m.side + (m.transparent ? 4 : 0) + (m.depthWrite ? 8 : 0) + (m.visible ? 16 : 0) + (m.vertexColors ? 32 : 0);
    if (rec.lsg === sg && rec.lm === m && rec.lmv === m.version && rec.lg === g && rec.lmap === m.map && rec.lro === im.renderOrder && rec.lop === m.opacity) return rec.lkey;
    rec.lm = m; rec.lmv = m.version; rec.lg = g; rec.lmap = m.map; rec.lro = im.renderOrder; rec.lop = m.opacity; rec.lsg = sg; rec.lkey = null;
    if (im.renderOrder || im.layers.mask !== 1 || im.onBeforeRender !== NOOP || im.morphTexture || g.drawRange.start || g.drawRange.count !== Infinity || g._cbzHalf || !g.attributes.normal || g.morphAttributes.position && g.morphAttributes.position.length) return null;
    const own = OWN.call(m, "onBeforeCompile") || OWN.call(m, "customProgramCacheKey"), pin = g.attributes.pinUv, page = own && pin && pin.isInstancedBufferAttribute && !!m.map && OWN.call(m, "customProgramCacheKey") && m.customProgramCacheKey() === "pedinst-page";
    if (own && !page || !(m.isMeshLambertMaterial || m.isMeshBasicMaterial) || page && !m.isMeshLambertMaterial) return null;
    if (m.transparent || m.opacity !== 1 || m.side === 1 || m.polygonOffset || !m.fog || m.flatShading || m.wireframe || !m.depthTest || !m.depthWrite || !m.colorWrite || !m.visible || m.stencilWrite || m.blending !== 1 || !m.toneMapped || m.alphaHash || m.alphaToCoverage || m.clippingPlanes || m.dithering) return null;
    if (!page && (m.alphaTest > 0 || m.map)) return null;
    for (let i = 1; i < PICS.length; i++) if (m[PICS[i]]) return null;
    for (const k in g.attributes) if (!LOOK_L[k] && !(k === "pinUv" && page)) return null;
    const w = words(m); if (w > 3 || w === 2 || w && !m.isMeshLambertMaterial || oddField(m)) return null;
    return (rec.lkey = (m.side === 2 ? "2" : "1") + (w ? w === 3 ? "H" : "L" : "") + (page ? "p" + m.map.uuid + "|" + m.alphaTest : ""));
  }
  /* A PICTURE THAT IS NEW TO THE CARD GOES THERE WHOLE. Three makes room for it and then sends the ranges that were named, if any
     were: when the table had grown and another shape joined it in the same picture, that one was all the card got, and every
     older shape was gone. Ranges are named only once the card has it (onUpdate), and no more after it was taken away.
     The table is never without end: a new life for it when it is LFULL packets long, at most every half minute, between two
     pictures; whoever is still drawn joins it again. */
  const LFULL = 6000;
  function table(d, r) {
    const T = new THREE.DataTexture(d, LW, r, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); T.magFilter = T.minFilter = THREE.NearestFilter; T.generateMipmaps = false; T.name = "shapes";
    T.onUpdate = function () { T._cbzUp = true; }; T.addEventListener("dispose", function () { T._cbzUp = false; T.clearUpdateRanges(); }); T.needsUpdate = true; return T;
  }
  function newTable() {
    if (LT.n < LFULL || V.frame - (LT.born || 0) < 1800) return; LT.born = V.frame; if (LT.tex.value) LT.tex.value.dispose(); LT.tex.value = LT.d = LT.u = null; LT.rows = LT.n = 0; LT.by = new WeakMap(); LT.sets.forEach((Z) => { Z.sig = -1; });
  }
  // where its shape lies among the shapes; undefined: not now, null: never. Two times four whole numbers a corner: where it is (floats), its
  // normal (three bytes); what the look reads of it (world/materials.js bodyFx, four bytes; none: 255), its place on a picture
  // (two of sixteen bits, -0.5 to 1.5; s.wide: it has some beyond that, and joins nobody who wears one), its colour (three of sixteen)
  function shapeOf(g, m) {
    const A = g.attributes, P = A.position, X = g.index, C = m.vertexColors && A.color || null, U = A.uv || null, F = A.bodyFx || null; let L = LT.by.get(P); if (!L) LT.by.set(P, L = []);
    for (let i = 0; i < L.length; i++) { const s = L[i]; if (s.X === X && s.U === U && s.F === F && (s.C === C || s.white && C && /~tint/.test(g.name || ""))) return s.no || s.wide && m.map ? null : s.pv === P.version ? s : null; }
    const s = { X: X, C: C, U: U, F: F, pv: P.version, at: 0, k: 0, white: true, no: false, wide: false }, nt = (X ? X.count : P.count) / 3 | 0;
    if (nt > SHAPE_MAX || nt < 1 || LT.n + Math.ceil(nt / LET) > LMAX) { s.no = true; L.push(s); return null; }
    const p = held(P), n = held(A.normal), x = X ? held(X) : null, c = C ? held(C) : null, u = U ? held(U) : null, f = F ? held(F) : null; if (!p || !n || X && !x || C && !c || U && !u || F && !f) return undefined;
    L.push(s); s.at = LT.n; s.k = Math.ceil(nt / LET); LT.n += s.k; const need = Math.ceil(LT.n * LV * 2 / LW), T0 = LT.tex.value;
    if (need > LT.rows) {
      let r = Math.max(32, LT.rows); while (r < need) r *= 2; const d = new Uint32Array(LW * r * 4); if (LT.d) d.set(LT.d); LT.d = d; LT.u = new Float32Array(d.buffer); LT.rows = r;
      LT.tex.value = table(d, r); if (T0) T0.dispose();
    }
    const d = LT.d, df = LT.u, up = unit(P, p), un = unit(A.normal, n), zp = P.itemSize, zn = A.normal.itemSize, uc = C ? unit(C, c) : 1, zc = C ? C.itemSize : 3, uu = U ? unit(U, u) : 1, zu = U ? U.itemSize : 2, uf = F ? unit(F, f) * 255 : 1, zf = F ? F.itemSize : 4, b8 = (v) => Math.max(0, Math.min(255, Math.round((v + 1) * 127.5))), b16 = (v) => Math.max(0, Math.min(65535, Math.round(v * 65535))), by = (v) => Math.max(0, Math.min(255, Math.round(v * uf))), at = (v) => { if (!(v >= -0.5 && v <= 1.5)) s.wide = true; return b16((v + 0.5) / 2); }; let o = s.at * LV * 8;
    const o0 = o;
    for (let i = 0; i < nt * 3; i++, o += 8) {
      const v = x ? x[i] : i; df[o] = p[v * zp] * up; df[o + 1] = p[v * zp + 1] * up; df[o + 2] = p[v * zp + 2] * up; d[o + 3] = b8(n[v * zn] * un) | b8(n[v * zn + 1] * un) << 8 | b8(n[v * zn + 2] * un) << 16;
      let r = 1, gg = 1, bb = 1; if (C) { r = c[v * zc] * uc; gg = c[v * zc + 1] * uc; bb = c[v * zc + 2] * uc; if (r < 0.999 || gg < 0.999 || bb < 0.999) s.white = false; }
      d[o + 4] = F && zf > 3 ? by(f[v * zf]) | by(f[v * zf + 1]) << 8 | by(f[v * zf + 2]) << 16 | by(f[v * zf + 3]) << 24 : 255 << 24; d[o + 5] = U ? at(u[v * zu] * uu) | at(u[v * zu + 1] * uu) << 16 : 0; d[o + 6] = b16(r) | b16(gg) << 16; d[o + 7] = b16(bb);
    }
    for (const e = (s.at + s.k) * LV * 8; o < e; o += 8) { d[o] = d[o0]; d[o + 1] = d[o0 + 1]; d[o + 2] = d[o0 + 2]; d[o + 3] = d[o + 4] = d[o + 5] = d[o + 6] = d[o + 7] = 0; }      // (the rest of the last packet: triangles of no size)
    const T = LT.tex.value; if (T === T0) { if (T._cbzUp) for (let a = s.at * LV * 8, e = (s.at + s.k) * LV * 8; a < e;) { const end = Math.min(e, (Math.floor(a / (LW * 4)) + 1) * LW * 4); T.addUpdateRange(a, end - a); a = end; } T.needsUpdate = true; }
    return s.wide && m.map ? null : s;
  }
  const LET_PARS = "attribute float aV;\nattribute vec2 aLet;\nuniform highp usampler2D uShapes;\nuniform highp sampler2D uRows;\n";
  const LET_GET = "int lk = int( aLet.x + 0.5 ) * " + LV + " + int( aV + 0.5 ), lr = int( aLet.y + 0.5 ); ivec2 lp = ivec2( ( lk % " + LW / 2 + " ) * 2, lk / " + LW / 2 + " ), lq = ivec2( ( lr % " + LROWS + " ) * 6, lr / " + LROWS + " );\n" +
    "uvec4 l0 = texelFetch( uShapes, lp, 0 ), l1 = texelFetch( uShapes, lp + ivec2( 1, 0 ), 0 ); vec3 lv = uintBitsToFloat( l0.xyz ); vec4 r0 = texelFetch( uRows, lq, 0 ), r1 = texelFetch( uRows, lq + ivec2( 1, 0 ), 0 ), r2 = texelFetch( uRows, lq + ivec2( 2, 0 ), 0 );\n";
  const LET_COLOR = "vec4 r3 = texelFetch( uRows, lq + ivec2( 3, 0 ), 0 ), r4 = texelFetch( uRows, lq + ivec2( 4, 0 ), 0 ); vec3 lc = vec3( float( l1.z & 65535u ), float( l1.z >> 16 ), float( l1.w & 65535u ) ) / 65535.0; vTint = r3.rgb * lc; vGlow = r4.rgb * mix( vec3( 1.0 ), lc, r4.w );\n";
  const LET_LOOK = () => "#ifdef CBZ_LOOK\n{ vec4 lf = vec4( float( l1.x & 255u ), float( ( l1.x >> 8 ) & 255u ), float( ( l1.x >> 16 ) & 255u ), float( l1.x >> 24 ) ) / 255.0;\n" +
    (CBZ.lookVertex ? CBZ.lookVertex("lf", "vec3 cbzS = vec3( length( vec3( r0.x, r1.x, r2.x ) ), length( vec3( r0.y, r1.y, r2.y ) ), length( vec3( r0.z, r1.z, r2.z ) ) );\n", "lv") : "") + "}\n#endif\n";
  const LET_NORMAL = "vec3 ln = vec3( float( l0.w & 255u ), float( ( l0.w >> 8 ) & 255u ), float( ( l0.w >> 16 ) & 255u ) ) / 127.5 - 1.0, la = vec3( r0.x, r1.x, r2.x ), lb = vec3( r0.y, r1.y, r2.y ), le = vec3( r0.z, r1.z, r2.z );\n" +
    "ln /= vec3( dot( la, la ), dot( lb, lb ), dot( le, le ) ); vec3 objectNormal = la * ln.x + lb * ln.y + le * ln.z;\n";
  const LET_POS = "vec3 transformed = vec3( dot( r0, vec4( lv, 1.0 ) ), dot( r1, vec4( lv, 1.0 ) ), dot( r2, vec4( lv, 1.0 ) ) );\n";
  const WARM_MAP = new THREE.Texture(); WARM_MAP.colorSpace = THREE.SRGBColorSpace;
  function letMesh(m0, rows, cast, recv) {
    const page = m0.map || null, m = new THREE.MeshLambertMaterial({ side: m0.side, map: page, alphaTest: page ? m0.alphaTest : 0 });
    m.name = "many shapes"; m._shared = true; m.userData.cbzInstanceBounded = "in its box"; const w = words(m0); if (w) { m.defines = Object.assign({}, m.defines, m0.defines); m._cbzLook = true; if (w > 1) m._cbzHair = true; }
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uShapes = LT.tex; sh.uniforms.uRows = rows;
      sh.vertexShader = LET_PARS + "varying vec3 vTint, vGlow;\n" + sh.vertexShader
        .replace("#include <uv_vertex>", LET_GET + LET_COLOR + "#include <uv_vertex>\n#ifdef USE_MAP\n{ vec4 r5 = texelFetch( uRows, lq + ivec2( 5, 0 ), 0 ); vMapUv = ( mapTransform * vec3( vec2( float( l1.y & 65535u ), float( l1.y >> 16 ) ) / 32767.5 - 0.5, 1.0 ) ).xy * r5.zw + r5.xy; }\n#endif")
        .replace("#include <color_vertex>", "#include <color_vertex>\n" + LET_LOOK())      // (asked when it is built: world/materials.js comes after this file)
       
        .replace("#include <beginnormal_vertex>", LET_NORMAL).replace("#include <begin_vertex>", LET_POS);
      sh.fragmentShader = "varying vec3 vTint, vGlow;\n" + sh.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb *= vTint;\n#include <color_fragment>").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;");
    };
    m.customProgramCacheKey = function () { return "cbz-lets-3"; };
    const g = new THREE.InstancedBufferGeometry(), v = new Float32Array(LV); for (let i = 0; i < LV; i++) v[i] = i;
    g.setAttribute("aV", new THREE.BufferAttribute(v, 1)); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LV * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(LV * 4), 4, true)); g.instanceCount = 0;      // (nobody reads it; but three draws a thing without normals in facets, and so everything round out of a list was)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
    const mesh = new THREE.Mesh(g, m); mesh.name = "many shapes"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = function () {}; mesh.castShadow = false; mesh.receiveShadow = recv; mesh.userData.dynamic = true;
    if (cast) { const q = new THREE.MeshDepthMaterial({ side: m0.side }); q.onBeforeCompile = function (sh) { sh.uniforms.uShapes = LT.tex; sh.uniforms.uRows = rows; sh.vertexShader = LET_PARS + sh.vertexShader.replace("#include <uv_vertex>", LET_GET + "#include <uv_vertex>").replace("#include <begin_vertex>", LET_POS); }; q.customProgramCacheKey = function () { return "cbz-lets-depth-3"; }; mesh.customDepthMaterial = q; }
    return mesh;
  }
  function letSet(key, im, moving) {
    const cast = V.sun && im.castShadow, recv = V.sun && im.receiveShadow, name = key + (moving ? "m" : "s") + (cast ? "c" : "") + (recv ? "r" : ""); let Z = LT.sets.get(name); if (Z) return Z;
    const rows = { value: null }, mesh = letMesh(im.material, rows, cast, recv), g = mesh.geometry;
    Z = { name: name, mesh: mesh, g: g, rows: rows, d: null, h: 0, a: null, cast: cast, born: V.frame, sig: 0, list: [], used: V.frame }; mesh.userData.packLets = Z; LT.sets.set(name, Z); CBZ.scene.add(mesh); return Z;
  }
  // (a list that is new in this picture was not there when three went through the scene: he draws himself once more)
  function ready(Z) { if (Z.mesh.parent !== CBZ.scene) { CBZ.scene.add(Z.mesh); Z.born = V.frame; } Z.used = V.frame; return Z.born < V.frame && Z.no !== V.frame && linked(Z.mesh); }      // (nor one that was passed over in this picture as idle)
  function letPicks(rec) { const on = rec.C.on, of = rec.of, N = rec.n; if (!rec.pk || rec.pk.length < rec.want) rec.pk = new Uint32Array(Math.ceil(rec.want * 1.4) + 8); let w = 0; for (let i = 0; i < N; i++) { const c = of[i]; if (c >= 0 && on[c]) rec.pk[w++] = i; } rec.k = w; rec.lv = ++LT.id; }
  function onList(im, rec, Z, s) { rec.ls = s; Z.used = V.frame; if (Z.at !== V.frame) { Z.at = V.frame; Z.list.length = 0; } Z.list.push(im, rec); }
  // when everything has been asked: the lists of this picture
  function lists() {
    LT.lets = 0;
    LT.sets.forEach((Z) => {
      const L = Z.at === V.frame ? Z.list : null, g = Z.g; if (!L || !L.length) { g.instanceCount = 0; Z.sig = -1; return; }
      let sig = L.length, ni = 0, nl = 0; for (let i = 0; i < L.length; i += 2) { const r = L[i + 1], m = L[i].material, k = m.isMeshBasicMaterial ? 0 : m.emissiveIntensity; sig = (Math.imul(sig, 31) + r.lv * 7 + r.k + r.ls.at * 3 + (m.color.r * 5 + m.color.g * 7 + m.color.b * 11 + (k ? (m.emissive.r * 13 + m.emissive.g * 17 + m.emissive.b * 19) * k : 0)) * 65536) | 0; ni += r.k; nl += r.k * r.ls.k; }
      LT.lets += nl; g.instanceCount = nl; if (Z.a) { const a = onCard(g, "aLet"); if (a !== Z.a) { Z.a = a; Z.sig = -1; } } if (sig === Z.sig) return; Z.sig = sig;
      if (!Z.d || Z.h * LROWS < ni) { let h = Math.max(2, Z.h); while (h * LROWS < ni) h *= 2; Z.h = h; Z.d = new Float32Array(LROWS * 6 * h * 4); const T = new THREE.DataTexture(Z.d, LROWS * 6, h, THREE.RGBAFormat, THREE.FloatType); T.magFilter = T.minFilter = THREE.NearestFilter; T.generateMipmaps = false; if (Z.rows.value) Z.rows.value.dispose(); Z.rows.value = T; }
      if (!Z.a || Z.a.count < nl) { const a = new THREE.InstancedBufferAttribute(new Uint16Array(Math.max(256, Math.ceil(nl * 1.4)) * 2), 2); stays(a); if (Z.a) freeGL(Z.a); Z.a = a; g.setAttribute("aLet", a); g._maxInstanceCount = undefined; }      // (three remembers how many there were room for)
      const d = Z.d, e = Z.a.array; let r = 0, w = 0;
      for (let i = 0; i < L.length; i += 2) {
        const im = L[i], rec = L[i + 1], s = rec.ls, a = im.instanceMatrix.array, m = im.material, c = im.instanceColor, ca = c && c.array, cs = c ? c.itemSize : 0, cu = c ? unit(c, ca) : 1, basic = m.isMeshBasicMaterial, W = isPlain(im.matrixWorld) ? null : im.matrixWorld, pin = im.geometry.attributes.pinUv, pa = pin ? pin.array : null;
        const ei = basic ? 1 : m.emissive ? m.emissiveIntensity : 0, ec = basic ? m.color : m.emissive;
        for (let j = 0; j < rec.k; j++, r++) {
          const q = rec.pk[j] * 16, o = r * 24; let M = a, z = q; if (W) { _m4.fromArray(a, q).premultiply(W); M = _m4.elements; z = 0; }
          d[o] = M[z]; d[o + 1] = M[z + 4]; d[o + 2] = M[z + 8]; d[o + 3] = M[z + 12]; d[o + 4] = M[z + 1]; d[o + 5] = M[z + 5]; d[o + 6] = M[z + 9]; d[o + 7] = M[z + 13]; d[o + 8] = M[z + 2]; d[o + 9] = M[z + 6]; d[o + 10] = M[z + 10]; d[o + 11] = M[z + 14];
          const u = rec.pk[j] * cs, cr = ca ? ca[u] * cu : 1, cg = ca ? ca[u + 1] * cu : 1, cb = ca ? ca[u + 2] * cu : 1, on = basic ? 0 : 1;
          d[o + 12] = m.color.r * cr * on; d[o + 13] = m.color.g * cg * on; d[o + 14] = m.color.b * cb * on; d[o + 15] = 1;
          d[o + 16] = ec ? ec.r * ei * (basic ? cr : 1) : 0; d[o + 17] = ec ? ec.g * ei * (basic ? cg : 1) : 0; d[o + 18] = ec ? ec.b * ei * (basic ? cb : 1) : 0; d[o + 19] = basic ? 1 : 0;
          if (pa) { const t = rec.pk[j] * 4; d[o + 20] = pa[t]; d[o + 21] = pa[t + 1]; d[o + 22] = pa[t + 2]; d[o + 23] = pa[t + 3]; }
          for (let k = 0; k < s.k; k++) { e[w++] = s.at + k; e[w++] = r; }
        }
      }
      /* TO THE CARD NOW. Three sends a geometry's corners while it asks the scene, which is over (an index and a picture it sends
         at the draw). Left to three the new list came one picture late, over rows that were already the new ones; and one
         that had outgrown its buffer had none at all, and its people were gone for that picture (Lock & Load, 23 Dec). */
      Z.rows.value.needsUpdate = true; Z.a.clearUpdateRanges(); Z.a.addUpdateRange(0, w); Z.a.needsUpdate = true;
      const K = cardList(), C = self.__cbzCard, cg = C && C.g, co = C && C.o; if (C) { C.g = g; C.o = Z.mesh; } K.update(Z.a, SH.gl.ARRAY_BUFFER); if (Z.a._cbzBuf === null) { const b = K.get(Z.a); Z.a._cbzBuf = b ? b.buffer : null; } if (C) { C.g = cg; C.o = co; }
      S.bytes += Z.d.byteLength + w * 2; S.repacks += 2;
    });
  }
  function listsCast(was, parts) {
    LT.sets.forEach((Z) => { if (!Z.cast || Z.at !== V.frame) return; for (let i = 0; i < Z.list.length; i += 2) if (Z.list[i].castShadow) { Z.list[i].castShadow = false; parts.push(Z.list[i]); } Z.mesh.castShadow = true; });
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "packer-sheets", order: 3, upload: false, ready: function () { return wanted(); }, make: function () {
    const a = (n) => new THREE.BufferAttribute(new Float32Array(3 * n), n), L = [];
    for (const k of [PLAIN, GLOW].concat(CBZ.roofDeckMaterial && CBZ.roofDeckMaterial().userData.stand || [])) { const g = new THREE.BufferGeometry(); g.setAttribute("position", a(3)); g.setAttribute("normal", a(4)); g.setAttribute("color", a(4)); for (const q of k.attrs) g.setAttribute(q[0], a(q[1])); L.push(new THREE.Mesh(g, k.mat())); }
    if (!letsOn()) return L;
    const K = { CBZ_LOOK: "" }, H = { CBZ_LOOK: "", CBZ_HAIR: "" };
    for (const m of [{ side: 0 }, { side: 2 }, { side: 0, map: WARM_MAP, alphaTest: 0.5 }, { side: 0, defines: K }, { side: 2, defines: K }, { side: 2, defines: H }, { side: 0, map: WARM_MAP, alphaTest: 0.5, defines: K }, { side: 0, map: WARM_MAP, defines: K }]) L.push(letMesh(Object.assign({ map: null, alphaTest: 0 }, m), { value: null }, false, false));
    return L;
  } });
  function letsTidy() { LT.sets.forEach((Z, k) => { if (V.frame - Z.used < 3600) return; if (Z.mesh.parent) Z.mesh.parent.remove(Z.mesh); if (Z.a) freeGL(Z.a); if (Z.rows.value) Z.rows.value.dispose(); Z.g.dispose(); Z.mesh.material.dispose(); if (Z.mesh.customDepthMaterial) Z.mesh.customDepthMaterial.dispose(); LT.sets.delete(k); }); }

  /* ---- THE COUNTRY GROUND, IN ONE DRAW ---------------------------------------
     A square grid of land kilometres wide (city/continent.js: 320 cells a side, 36 tiles over one set of corners) was a dozen
     draws and 26,000 triangles in a street, most of them two pixels wide and a tenth of one high. In the packer's own picture
     one mesh stands for the tiles, over the same corners. It is picked by blocks of 8 by 8 cells: none that is out of the lens
     or behind houses, and a block a way off that is flat and of one colour, or thinner on the screen than a pixel and a half
     whatever is on it, is laid in four triangles. An edge it shares with a finer block keeps all its corners, so no crack opens.
     Another camera has the tiles, as ever.  CBZ.landPick(group of tiles) */
  CBZ.landPick = function (group) {
    const T = group && group.children.filter((m) => m.isMesh && m.userData.underlay && m.geometry.index); if (!T || T.length < 2 || !phone() || CBZ.CONFIG.DRAW_PACK_LAND === false) return null;
    const G0 = T[0].geometry, P = G0.attributes.position, ya = held(P), W = Math.round(Math.sqrt(P.count)), SEG = W - 1, B = 8, N = SEG / B;
    if (!ya || W * W !== P.count || N % 1 || T.some((m) => m.geometry.attributes.position !== P || !held(m.geometry.index) || m.material !== T[0].material)) return null;
    const cx = Math.abs(ya[3] - ya[0]), cz = Math.abs(ya[W * 3 + 2] - ya[2]), up = ya[3] > ya[0] && ya[W * 3 + 2] > ya[2]; if (!(cx > 0) || !(cz > 0) || !up) return null;
    // which of its triangles are there (the ground is cut out under the floors that stay)
    const kept = new Uint8Array(SEG * SEG * 2 + 7 >> 3); for (const m of T) { const x = held(m.geometry.index); for (let i = 0; i < x.length; i += 3) { const a = x[i], b = x[i + 1], c = x[i + 2], lo = Math.min(a, b, c), k = Math.min(a % W, b % W, c % W), j = Math.floor(lo / W), t = (j * SEG + k) * 2 + (a === j * W + k || b === j * W + k || c === j * W + k ? 0 : 1); kept[t >> 3] |= 1 << (t & 7); } }
    const nb = N * N, F = new Float32Array(nb * 8), whole = new Uint8Array(nb), ca = G0.attributes.color ? held(G0.attributes.color) : null, uc = ca ? unit(G0.attributes.color, ca) : 1, zc = ca ? G0.attributes.color.itemSize : 3;
    for (let J = 0; J < N; J++) for (let I = 0; I < N; I++) {
      const at = (i, j) => (J * B + j) * W + I * B + i, q = [at(0, 0), at(B, 0), at(B, B), at(0, B)], m = at(B / 2, B / 2), o = (J * N + I) * 8; let lo = 1e9, hi = -1e9, gx = 0, gz = 0, er = 0, ce = 0, n = 0;
      for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const t = ((J * B + j) * SEG + I * B + i) * 2; n += (kept[t >> 3] >> (t & 7) & 1) + (kept[t + 1 >> 3] >> (t + 1 & 7) & 1); }
      whole[J * N + I] = n === B * B * 2 ? 2 : n ? 1 : 0;
      for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) {
        const v = at(i, j), Y = ya[v * 3 + 1]; if (Y < lo) lo = Y; if (Y > hi) hi = Y; if (i < B) gx = Math.max(gx, Math.abs(ya[v * 3 + 4] - Y) / cx); if (j < B) gz = Math.max(gz, Math.abs(ya[(v + W) * 3 + 1] - Y) / cz);
        // (how far the four triangles would lie off it, and how far their colour)
        const X = i / B * 2 - 1, Z = j / B * 2 - 1, r = Math.max(Math.abs(X), Math.abs(Z)); let A = m, D = m, t = 0; if (r > 1e-9) { if (Math.abs(Z) >= Math.abs(X)) { A = Z < 0 ? q[0] : q[3]; D = Z < 0 ? q[1] : q[2]; t = (X / r + 1) / 2; } else { A = X < 0 ? q[0] : q[1]; D = X < 0 ? q[3] : q[2]; t = (Z / r + 1) / 2; } }
        const mix = (a, z, e, k) => (a[m * z + e] * (1 - r) + r * (a[A * z + e] * (1 - t) + a[D * z + e] * t)) * k; er = Math.max(er, Math.abs(mix(ya, 3, 1, 1) - Y)); if (ca) for (let e = 0; e < 3; e++) ce = Math.max(ce, Math.abs(Math.sqrt(mix(ca, zc, e, uc)) - Math.sqrt(ca[v * zc + e] * uc)));
      }
      F[o] = lo; F[o + 1] = hi; F[o + 2] = gx; F[o + 3] = gz; F[o + 4] = er; F[o + 5] = ce; F[o + 6] = ya[at(B / 2, 0) * 3]; F[o + 7] = ya[at(0, B / 2) * 3 + 2];
    }
    const g = new THREE.BufferGeometry(); for (const k in G0.attributes) g.setAttribute(k, G0.attributes[k]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const mesh = new THREE.Mesh(g, T[0].material); mesh.name = "continent-underlay-one"; mesh.frustumCulled = false; mesh.receiveShadow = T[0].receiveShadow; mesh.renderOrder = T[0].renderOrder; mesh.matrixAutoUpdate = false; mesh.raycast = function () {};
    const st = new Uint8Array(nb), have = new Uint8Array(nb), rec = { i: null, k: 0, new: false }, half = cx * B / 2, halfz = cz * B / 2, R = Math.hypot(half, halfz), box = new Float32Array(6); let ep = -1, fat = 0, need = 0;
    // 0: not to be seen, 1: every cell, 2: in four
    function look(wide) {
      anyway();
      const e = mesh.matrixWorld.elements, ph = V.ph, oc = V.oc; let n = 0;
      for (let b = 0, o = 0; b < nb; b++, o += 8) {
        const x = F[o + 6] + e[12], z = F[o + 7] + e[14], dx = x - V.x, dz = z - V.z, f0 = Math.hypot(dx, dz), d = Math.max(1, f0 - R), lo = F[o] + e[13], hi = F[o + 1] + e[13], was = have[b] === 2 ? 1.2 : 1;
        const flat = whole[b] === 2 && d > 250 && F[o + 4] * ph / d < 0.4 * was && (F[o + 4] < 0.03 && F[o + 5] < 0.03 || B * cx * Math.min(1, Math.abs(V.y - (lo + hi) / 2) / d + Math.abs(dx) / f0 * F[o + 2] + Math.abs(dz) / f0 * F[o + 3]) * ph / d < 1.5 * was);
        let s = flat ? 2 : 1; st[b] = whole[b] === 2 ? s | 4 : whole[b] ? 1 | 4 : 0; if (!whole[b]) continue;
        const y = (lo + hi) / 2, r = Math.hypot(R, (hi - lo) / 2);
        if (!seen(x, y, z, wide ? r + d * 0.07 : r + HOLD_M, 1e6, wide, false)) { st[b] &= 3; continue; }
        if (oc !== null && d > 18) { box[0] = x - half; box[1] = lo; box[2] = z - halfz; box[3] = x + half; box[4] = hi; box[5] = z + halfz; if (oc.box(box, 0, wide ? 2 : 0.4)) { st[b] &= 3; continue; } }
        n += s === 2 ? 48 : 384;
      }
      return n;
    }
    mesh.userData = { terrain: true, underlay: true, packOnly: 1, packSelf: function () {
      if (ep === V.epoch) return need ? rec : 0; ep = V.epoch; need = look(false); if (!need) return 0;
      let ok = rec.i !== null; for (let b = 0; ok && b < nb; b++) if (st[b] & 4 && have[b] !== (st[b] & 3)) ok = false;
      if (ok && rec.k > need * 2 + 3000) { if (++fat > 12) ok = false; } else fat = 0;
      if (ok) return rec;
      fat = 0; const n = look(true), out = room(rec, "i", n, 1, P.count > 65535 ? Uint32Array : Uint16Array, THREE.BufferAttribute), d = out.array; let w = 0;
      for (let J = 0, b = 0; J < N; J++) for (let I = 0; I < N; I++, b++) {
        const s = st[b]; have[b] = s & 4 ? s & 3 : 0; if (!(s & 4)) continue; const v0 = J * B * W + I * B;
        if ((s & 3) === 1) { for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const a = v0 + j * W + i, t = ((J * B + j) * SEG + I * B + i) * 2; if (whole[b] === 2 || kept[t >> 3] >> (t & 7) & 1) { d[w++] = a; d[w++] = a + W; d[w++] = a + 1; } if (whole[b] === 2 || kept[t + 1 >> 3] >> (t + 1 & 7) & 1) { d[w++] = a + W; d[w++] = a + W + 1; d[w++] = a + 1; } } continue; }
        const m = v0 + B / 2 * W + B / 2, fine = (o) => !(o >= 0 && (st[o] & 3) === 2), side = (p, step, f) => { if (f) for (let k = 0; k < B; k++) { d[w++] = m; d[w++] = p + k * step; d[w++] = p + (k + 1) * step; } else { d[w++] = m; d[w++] = p; d[w++] = p + B * step; } };
        side(v0 + B, -1, fine(J ? b - N : -1)); side(v0, W, fine(I ? b - 1 : -1)); side(v0 + B * W, 1, fine(J < N - 1 ? b + N : -1)); side(v0 + B * W + B, -W, fine(I < N - 1 ? b + 1 : -1));
      }
      rec.k = w; rec.new = true; out.clearUpdateRanges(); out.addUpdateRange(0, w); out.needsUpdate = true; return rec;
    } };
    group.add(mesh); mesh.updateMatrix(); mesh.updateWorldMatrix(true, false); for (const m of T) m.userData.packIn = mesh; return mesh;
  };

  /* ---- the renderer asks: false = draw it (as handed back), true = leave it out */
  const swapped = [];
  let poolMs = 0;      // (this frame's, on pools)
  /* A MERGED MESH LETS GO OF ITS ARRAYS WHEN THE GPU HAS THEM (core/batch.js,
     a phone's memory), and that is the first time it is drawn by anybody: the
     load's own warm-up frame, a CCTV feed, or a frame that had no time left to
     divide it. Without them it can never be divided. (In the page that was
     450,000 triangles of downtown; a stand-in renderer that uploads nothing
     never showed it.) So they are held from here, before that upload, until
     its turn comes: a little of them a frame, what the picture has asked for
     first, drawn or not. */
  const soon = [], waiting = [];
  let job = null;
  function hold(o, g, now) {
    if (g._cbzPackNo || g._cbzPk) return;
    let R = g._cbzPkRaw;
    if (!R) {
      const x = held(g.index), p = held(g.attributes.position); if (!x || !p) return;
      if (!g.boundingBox) g.computeBoundingBox();
      R = g._cbzPkRaw = { x: x, p: p, o: o, now: false }; if (!now) waiting.push(g);
    }
    if (now && !R.now) { R.now = true; soon.push(g); }
  }
  function takeTurns() {
    const t0 = performance.now(), until = t0 + TUNE.meshMs; let t = t0;
    while ((job || soon.length || waiting.length) && t < until) {
      if (!job) {
        const g = soon.length ? soon.shift() : waiting.shift(), R = g._cbzPkRaw; if (!R) continue;      // (had its turn already)
        if (!R.o.parent || R.o.geometry !== g || !g.index) { g._cbzPkRaw = null; continue; }            // (gone meanwhile)
        job = startMesh(R.o, R.x, R.p); if (!job) { g._cbzPkRaw = null; g._cbzPackNo = true; continue; }
      }
      const J = job, g = J.g;
      if (scanMesh(J, until)) {
        job = null; g._cbzPkRaw = null;
        if (g.index === J.X && g.attributes.position === J.P && J.o.geometry === g) {      // (else it was made again under us: it asks again)
          const rec = { o: J.o, C: null, k: -1, fat: 0, want: 0, epoch: -1, lim: 0, flim: 0, need: 0 };
          if (endMesh(J, rec)) { g._cbzPk = rec; g.addEventListener("dispose", gone); S.built++; } else g._cbzPackNo = true;
        }
      }
      t = performance.now();
    }
    S.buildMs += t - t0; S.waiting = soon.length + waiting.length + (job ? 1 : 0);
  }
  const phone = () => { const v = CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK; return !!v && v !== "0" && (CBZ.deviceClass === "phone" || v === "all"); };
  /* DRAWN WHOLE AFTER A WHILE PACKED (another camera, a pool waiting its turn,
     the switch): the card has not seen the owner's buffer since, and an owner
     that names only what he wrote last (debris, soot) would have only that sent. */
  function allOfIt(o) {
    const g = o.geometry, r = o._cbzPk; if (!r) return;
    const f = (a) => { if (a && a.updateRanges && a.updateRanges.length) a.clearUpdateRanges(); };
    f(o.instanceMatrix); f(o.instanceColor); if (r.x) for (const k of r.x) f(g.attributes[k]);
  }
  function pack(o, cam) {
    if (!o.isMesh) return false;
    if (!V.on || cam !== V.cam) {
      if (o.isInstancedMesh) { allOfIt(o); return false; }
      if (o.userData && (o.userData.packPage || o.userData.packOnly || o.userData.packLets)) return true;      // (its parts are here themselves)
      if (o._cbzSt) return false;
      const g = o.geometry, X = g && g.index;
      if (X && X.count >= MESH_MIN * 3 && !g._cbzPk && !g._cbzPackNo && !g._cbzPkRaw && phone() && !(STAND() && mayStand(o, g)) && fit(o)) hold(o, g);
      return false;
    }
    S.asked++;
    if (API.leave && API.leave(o)) { if (o.isInstancedMesh) allOfIt(o); return false; }      // (tools: this one whole, please)
    if (o.isInstancedMesh) return packPool(o);
    const g = o.geometry, X = g.index, n = X ? X.count : 0;
    const u = o.userData;
    if (u && u.packPage) { const P = u.packPage, B = P.box, x = (B.min.x + B.max.x) / 2, y = (B.min.y + B.max.y) / 2, z = (B.min.z + B.max.z) / 2; anyway(); if (!P.parts.size || P.want !== V.frame && !seen(x, y, z, Math.hypot(B.max.x - x, B.max.y - y, B.max.z - z), 1e6, true, false)) { P.no = V.frame; S.skipped++; return true; } for (const k in P.g.attributes) onCard(P.g, k); P.last = V.frame; P.g.drawRange.count = 0; return false; }
    if (u && u.packLets) { const Z = u.packLets; Z.g.instanceCount = 0; if (Z.used < V.frame - 90) { Z.no = V.frame; return true; } return false; }      // (filled when all have been asked)
    if (o._cbzSt !== null && STAND()) { if (standing(o, g)) return true; if (o._cbzSt && o._cbzSt.wait) return tiny(o, g); }
    if (u && u.packIn && u.packIn.parent === o.parent) { S.skipped++; return true; }      // (one mesh stands for it here)
    if (u && u.packSelf) {
      const r = u.packSelf(V, o); if (u.waterSurface) CBZ.seaShown = r !== 0; if (r === 0) { S.skipped++; return true; }
      if (r) { swapped.push(1, g, X, r); g.index = r.i; g.drawRange.count = r.k; S.sent += r.k / 3; if (r.new) { r.new = false; S.bytes += r.k * r.i.array.BYTES_PER_ELEMENT; S.repacks++; } }
      return false;
    }
    // small and whole: is there a pixel of it?
    if (n < MESH_MIN * 3 || g._cbzPackNo) return tiny(o, g);
    const reach = u && u.packReach || 1e9; if (reach < 1e9 && beyond(o, g, reach)) { S.skipped++; return true; }
    let rec = g._cbzPk;
    // (its owner draws part of it himself: his range, his business)
    if (g.drawRange && (g.drawRange.count !== Infinity || g.drawRange.start)) { if (rec) { drop(rec); rec.k = -1; } return tiny(o, g); }
    // (its corners or its triangles were written again: measure once more; a mesh that keeps changing is left whole.
    // A merged one, core/batch.js, only ever has pieces hidden or its arrays brought back, each in its own place)
    if (rec && !g._evictable && (rec.pv !== g.attributes.position.version || (rec.attr === X && rec.ver !== X.version))) { drop(rec); g._cbzPk = rec = null; g._cbzMoves = (g._cbzMoves || 0) + 1; if (g._cbzMoves > 2) g._cbzPackNo = true; if (g._cbzPackNo) return tiny(o, g); }
    // (pieces taken out of a merged one, or put back: the same clusters, gathered again)
    if (rec && g._evictable && rec.attr === X && X._cbzPkIndex && rec.ver !== X.version) { rec.ver = X.version; rec.k = -1; }
    if (rec && (rec.attr !== X || rec.ver !== X.version || rec.pos !== g.attributes.position || rec.o !== o)) { if (rec.o !== o) { g._cbzPackNo = true; drop(rec); g._cbzPk = null; return tiny(o, g); } drop(rec); rec = g._cbzPk = null; }      // (shared by two meshes: each needs its own order)
    if (!rec) {
      if (!fit(o)) { g._cbzPackNo = true; return tiny(o, g); }
      if (tiny(o, g)) return true;
      hold(o, g, true); S.waited++; return false;      // (whole, until its turn)
    } else if (!sameM(rec.W, o.matrixWorld.elements)) { moveMesh(rec, o); }
    S.meshes++; S.whole += n / 3; V.limit = reach; V.flim = foggy(o.material) ? V.fog : 1e9;
    const turned = !!rec.D && !Array.isArray(o.material) && o.material.side === 0 && CBZ.CONFIG.DRAW_PACK_FACES !== false; if (turned !== rec.C.f) { rec.C.f = turned; rec.k = -1; rec.epoch = -1; }
    if (V.sun && o.castShadow) CAST.push(rec, g, X);
    if (!choose(rec, false)) { S.skipped++; return true; }
    if (rec.k < 0) gatherIndex(rec);
    S.sent += rec.k / 3;
    swapped.push(1, g, rec.attr, rec);
    g.index = rec.i; g.drawRange.count = rec.k;
    return false;
  }
  // a tile kilometres wide is far when its nearest side is
  function beyond(o, g, reach) {
    const b = g.boundingBox, e = o.matrixWorld.elements; if (!b || e[0] !== 1 || e[5] !== 1 || e[10] !== 1) return false;
    const dx = Math.max(b.min.x + e[12] - V.x, V.x - b.max.x - e[12], 0), dz = Math.max(b.min.z + e[14] - V.z, V.z - b.max.z - e[14], 0);
    return dx * dx + dz * dz > reach * reach;
  }
  // a boat's deck moves: its clusters go with it
  const _m4 = new THREE.Matrix4(), _m5 = new THREE.Matrix4();
  function moveMesh(rec, o) {
    _m4.fromArray(rec.W).invert(); _m5.multiplyMatrices(o.matrixWorld, _m4);
    const b = rec.C.b; for (let i = 0; i < b.length; i += 5) { _v.set(b[i], b[i + 1], b[i + 2]).applyMatrix4(_m5); b[i] = _v.x; b[i + 1] = _v.y; b[i + 2] = _v.z; }
    rec.C.box = null; rec.W = o.matrixWorld.elements.slice(); rec.k = -1; rec.epoch = -1;      // (what moves is asked by its ball)
  }
  function tiny(o, g) {
    if (o.frustumCulled === false) return false;      // (its owner says its bounds are not to be gone by)
    const s = g.boundingSphere, reach = o.userData && o.userData.packReach;
    if (reach && s && _v.copy(s.center).applyMatrix4(o.matrixWorld).distanceTo(_v2.set(V.x, V.y, V.z)) - s.radius > reach) { S.skipped++; return true; }
    if (!s || !(s.radius > 0) || s.radius > 40 || o.isSkinnedMesh || (o.userData && o.userData.packAll)) return false;
    const e = o.matrixWorld.elements, kx = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]), ky = Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]), kz = Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]), r = s.radius * Math.max(kx, ky, kz);
    const c = s.center, dx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - V.x, dy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - V.y, dz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - V.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r; if (d < 8) return false;
    if (dx * V.fx + dy * V.fy + dz * V.fz - r > V.fog && foggy(o.material)) { S.skipped++; return true; }
    if (V.oc !== null && d > 18 && V.oc.hid(dx * V.rx + dy * V.ry + dz * V.rz, dx * V.ux + dy * V.uy + dz * V.uz, dx * V.fx + dy * V.fy + dz * V.fz, r + 0.4) && !V.oc.indoors(dx + V.x, dy + V.y, dz + V.z)) { S.skipped++; return true; }
    // (a sign seen from behind: one flat face, one side of it, and it looks the other way. It was a draw all the
    // same. Its front is local +z, mirrored or not: three turns the winding with the matrix)
    if (g.type === "PlaneGeometry" && o.material && o.material.side === 0 && s.center.z === 0 && okMat(o.material) && dx * e[8] + dy * e[9] + dz * e[10] > 0) { S.skipped++; return true; }
    let small = r * 2 * V.ph < TUNE.small * d;
    if (!small && d > 20) { const p = protoOf(g, o.material); if (p) { const A = p.w * kx, B = p.h * ky, D = p.d * kz; small = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D)) * V.ph < TUNE.thin * d; } }
    if (small) S.skipped++;
    return small;
  }
  /* A SAVING NEVER COSTS THE PICTURE. This runs inside the renderer, and a throw here was
     no picture at all for as long as the thing was in view (first hour of Frontier, the
     night before the second morning, 2026-12-22: a pool whose geometry had an empty box).
     Whatever goes wrong with one thing, that thing is drawn whole from then on and is
     written down with its name (CBZ.drawPack.odd). */
  const oddOnes = [];
  function odd(o, what) {
    const r = o._cbzPk, g = o.geometry, p = g && g.attributes && g.attributes.position;
    if (o.isInstancedMesh) { allOfIt(o); if (r) drop(r); o._cbzPk = null; }
    if (oddOnes.length >= 40) return;
    const chain = []; for (let q = o; q && chain.length < 5; q = q.parent) chain.push(q.name || q.type); let u = ""; try { u = JSON.stringify(o.userData).slice(0, 120); } catch (e) {}
    const line = what + ": " + chain.join(" < ") + ", " + (g && (g.name || g.type)) + " of " + (p ? p.count : 0) + " corners" + (p && !held(p) ? " (not here)" : "") + (o.isInstancedMesh ? ", " + o.count + " times" : "") + " " + u;
    if (oddOnes.indexOf(line) < 0) { oddOnes.push(line); console.warn("[drawpack] drawn whole, " + line); }
  }
  function ask(o, cam) {
    if (o._cbzPkOdd) return false;
    try { return pack(o, cam); } catch (e) { o._cbzPkOdd = true; try { odd(o, "threw " + (e && e.message)); } catch (e2) {} return false; }
  }
  function packPool(im) {
    if (im.userData.packPlain) return packPlain(im, im.userData.packPlain);
    let rec = im._cbzPk;
    if (rec === null) return false;
    if (rec === undefined) {
      if (!fit(im)) { im._cbzPk = null; return false; }
      im._cbzPk = rec = { C: null, k: -1, fat: 0, want: 0, ver: -1, cv: -1, runs: 0, last: -99, sv: -1, sn: -1, sW: [], n: -1, W: undefined, xv: 0, epoch: -1, lim: 0, flim: 0, need: 0, pk: null, tri: tris(im.geometry) };
      im.addEventListener("dispose", gone);
      for (const k in im.geometry.attributes) if (im.geometry.attributes[k].isInstancedBufferAttribute) { (rec.x || (rec.x = [])).push(k); im.geometry._cbzPoolOf = im; }
    }
    if (!im.count) return true;
    if (im.boundingSphere === null) im.computeBoundingSphere();      // (three sorts by it, and rays start with it: measured on the whole pool, before the swap)
    const M = im.instanceMatrix, ver = M.version;
    S.whole += im.count * rec.tri;
    // (drawDist: how far its owner wants it seen. The pool is judged by its nearest corner, core/instcull.js; here each cluster is)
    V.limit = Math.min(im.userData.packFar ? V.far : 1e9, im.userData.drawDist || 1e9); V.flim = foggy(im.material) ? V.fog : 1e9;
    const moved = rec.W ? !sameM(rec.W, im.matrixWorld.elements) : rec.W === undefined || !isPlain(im.matrixWorld);
    const fresh = moved || ver !== rec.ver || rec.n !== im.count;
    // (written again since the last look, not only still waiting to be divided)
    if (fresh && (ver !== rec.sv || im.count !== rec.sn || !sameM(rec.sW, im.matrixWorld.elements))) { rec.runs = V.frame - rec.last <= 12 ? rec.runs + 1 : 1; rec.last = V.frame; rec.sv = ver; rec.sn = im.count; rec.sW = im.matrixWorld.elements.slice(); }
    else if (rec.runs && V.frame - rec.last > 90) rec.runs = 0;
    // (its shape among the others, one draw for all of them: the lists, above)
    let Z = null, shp = null; const few = im.count <= FEW || rec.runs >= HOT_AFTER || im.userData.packNear || im.userData.packAbove, key = LETS() ? listOf(im, rec) : null;
    if (key !== null && (shp = shapeOf(im.geometry, im.material)) && im.count * shp.k < 60000) { Z = letSet(key, im, rec.runs >= HOT_AFTER); if (!ready(Z)) Z = null; }
    if (rec.onL !== (Z !== null)) { rec.onL = Z !== null; rec.k = -1; rec.pk = null; rec.epoch = -1; drop(rec); }
    if (few) {
      S.hot++;
      let q = 0; if (rec.x) for (const k of rec.x) q += im.geometry.attributes[k].version;
      const dressed = (im.instanceColor && rec.cv !== im.instanceColor.version) || (rec.x && q !== rec.xv);
      if (fresh || rec.C || dressed || rec.epoch !== V.epoch || rec.lim !== V.limit || rec.flim !== V.flim) {
        if (gatherEach(rec, im, fresh || !!rec.C || dressed, Z !== null) < 0) { odd(im, "no size"); return !im.geometry.attributes.position.count; }      // (not one corner: nothing to draw)
        rec.C = null; rec.ver = ver; rec.n = im.count; rec.W = isPlain(im.matrixWorld) ? null : im.matrixWorld.elements.slice();
        rec.epoch = V.epoch; rec.lim = V.limit; rec.flim = V.flim;
      }
      if (!rec.k) { S.skipped++; return true; }
    } else {
      if (fresh || !rec.C) {
        if (poolMs >= TUNE.poolMs) { S.waited++; S.sent += im.count * rec.tri; allOfIt(im); return false; }      // (whole, until its turn)
        const t0 = performance.now();
        if (!buildPool(im, rec)) { odd(im, "no size"); return false; }
        const ms = performance.now() - t0; rec.ver = ver; S.built++; S.buildMs += ms; poolMs += ms;
        const tr = CBZ.drawPack.trace; if (tr) { const k = (im.name || (im.material && im.material.name) || "pool") + " of " + im.count; tr[k] = (tr[k] || 0) + 1; }      // (tools: who makes it divide again)
      }
      S.pools++;
      if (im.instanceColor && rec.cv !== im.instanceColor.version) rec.k = -1;
      if (rec.x) { let q = 0; for (const k of rec.x) q += im.geometry.attributes[k].version; if (q !== rec.xv) rec.k = -1; }
      if (!choose(rec, im.castShadow)) { S.skipped++; return true; }
      if (rec.k < 0) { if (Z) { letPicks(rec); rec.cv = im.instanceColor ? im.instanceColor.version : -1; if (rec.x) { rec.xv = 0; for (const k of rec.x) rec.xv += im.geometry.attributes[k].version; } } else gather(rec, im); }
    }
    if (Z) { S.sent += rec.k * rec.tri; onList(im, rec, Z, shp); return true; }
    S.sent += rec.k * rec.tri;
    swapped.push(0, im, M, im.instanceColor, im.count);
    im.instanceMatrix = rec.m; if (im.instanceColor) im.instanceColor = rec.c; im.count = rec.k;
    halve(im.geometry);
    if (rec.x) for (const k of rec.x) { im.geometry._cbzPoolOf = im; const A = im.geometry.attributes; swapped.push(2, A, k, A[k], rec); A[k] = rec["x_" + k]; }
    return false;
  }
  const tris = (g) => (g._cbzHalf || (g.index ? g.index.count : g.attributes.position.count)) / 3;
  function drop(rec) { if (rec.room > 0) leaveSheet(rec); dropOwn(rec); }
  function dropOwn(rec) { for (const k of ["m", "c", "i", "s"].concat(rec.x ? rec.x.map((q) => "x_" + q) : [])) if (rec[k]) { freeGL(rec[k]); rec[k] = null; } }

  // (its picks leave the card and are made again when it is next drawn: core/heldpack.js asks)
  function letGo(o) { const rec = o._cbzPk; if (rec) { drop(rec); rec.k = -1; rec.pk = null; if (!rec.C) rec.epoch = -1; } }
  function gone(e) { const o = e.target; letGo(o); if (o.geometry && o.geometry._cbzPoolOf === o) o.geometry._cbzPoolOf = null; }

  function putBack() {
    for (let i = 0; i < swapped.length;) {
      if (swapped[i] === 0) { const im = swapped[i + 1]; im.instanceMatrix = swapped[i + 2]; im.instanceColor = swapped[i + 3]; im.count = swapped[i + 4]; i += 5; }
      else if (swapped[i] === 2) { swapped[i + 1][swapped[i + 2]] = swapped[i + 3]; i += 5; }
      else if (swapped[i] === 3) { swapped[i + 1].drawRange.count = Infinity; i += 5; }
      else { const g = swapped[i + 1]; g.index = swapped[i + 2]; g.drawRange.count = Infinity; i += 4; }
    }
    swapped.length = 0;
  }

  /* ---- one frame ------------------------------------------------------------ */
  // Gang City and Frontier. The disaster island (survival) and the prison (escape) merge their world the same
  // way and draw it with the same camera; until they have been seen in the page they are asked for by name:
  // ?cfg_DRAW_PACK_MODES=survival,escape. (The war has pools and rules of its own, src/battle/massdraw.js.)
  const wanted = () => { const m = CBZ.game && CBZ.game.mode; return !!m && phone() && (m === "city" || String(CBZ.CONFIG.DRAW_PACK_MODES || "").split(",").indexOf(m) >= 0); };
  function begin(cam) {
    if (!cam || cam !== CBZ.camera || cam.isArrayCamera || !cam.isPerspectiveCamera || !wanted()) return false;
    if (cam.parent === null) cam.updateMatrixWorld();
    if (SH.need) growSheet();
    if (PL.src.length) PL.pools.forEach((q) => { if (q.im.parent !== CBZ.scene) CBZ.scene.add(q.im); });
    V.on = true; V.cam = cam; V.frame++; poolMs = 0; S.waited = 0; lens(cam); takeTurns(); takeOn(); newTable(); if ((V.frame & 255) === 7) { tidy(); letsTidy(); }
    S.frame = V.frame; S.asked = S.skipped = S.pools = S.meshes = S.hot = S.clusters = S.behind = S.repacks = S.bytes = S.sent = S.whole = 0;
    return true;
  }
  function end() { V.on = false; V.cam = null; putBack(); }
  // (three calls this once a picture, when everything in it has been asked and nothing is drawn yet)
  function between(R) {
    const M = R && R.shadowMap, f = M && M.render; if (!f || M._cbzSheet) return;
    M._cbzSheet = true; M.render = function () { flush(); sheets(); if (V.on) lists(); return shadowed(f, this, arguments); };
    // (three's own list of what is on the card, tools/three/build.mjs: without it nobody could send, so no sheet)
    SH.gl = R.getContext(); SH.on = !!cardList() && CBZ.CONFIG.DRAW_PACK_SHEET !== false;
  }
  self.__cbzPack = ask;
  const API = CBZ.drawPack = { leave: null, tune: TUNE, begin: begin, end: end, pack: pack, let: letGo, free: freeGL, why: why, odd: oddOnes, stats: function () { return Object.assign({ standing: PG.parts, pages: PG.all.length, toStand: PG.wait.length, lists: LT.sets.size, shapes: LT.n, packets: LT.lets }, S); }, view: V };

  // round the renderer's own frame. A picture taken inside it (a mirror) gets the whole of everything
  function wrap(R) {
    if (!R || R._cbzPackWrap || !R.render || R.isWebGPURenderer) return;
    R._cbzPackWrap = true;
    between(R);
    const draw = R.render;
    R.render = function (scene, cam) {
      drawing++;
      try { return frame.call(this, scene, cam, arguments); } finally { drawing--; }
    };
    function frame(scene, cam, args) {
      if (V.on || scene !== CBZ.scene || !begin(cam)) {
        if (!V.on) return draw.apply(this, args);
        const keep = swapped.slice(), c = V.cam; putBack(); V.on = false;
        try { return draw.apply(this, args); } finally { V.on = true; V.cam = c; again(keep); }
      }
      try { return draw.apply(this, args); } finally { end(); }
    }
  }
  function again(L) {
    for (let i = 0; i < L.length;) {
      if (L[i] === 3) { L[i + 1].drawRange.count = L[i + 1]._cbzHalf; for (let j = 0; j < 5; j++) swapped.push(L[i + j]); i += 5; }
      else if (L[i] === 0 && L[i + 1].userData.packPlain) { const im = L[i + 1], q = im.userData.packPlain; im.instanceMatrix = q.m; im.instanceColor = q.c; im.count = q.n; for (let j = 0; j < 5; j++) swapped.push(L[i + j]); i += 5; }
      else if (L[i] === 0) { const im = L[i + 1], rec = im._cbzPk; im.instanceMatrix = rec.m; if (im.instanceColor) im.instanceColor = rec.c; im.count = rec.k; for (let j = 0; j < 5; j++) swapped.push(L[i + j]); i += 5; }
      else if (L[i] === 2) { L[i + 1][L[i + 2]] = L[i + 4]["x_" + L[i + 2]]; for (let j = 0; j < 5; j++) swapped.push(L[i + j]); i += 5; }
      else { const g = L[i + 1], rec = L[i + 3]; g.index = rec.i; g.drawRange.count = rec.k; for (let j = 0; j < 4; j++) swapped.push(L[i + j]); i += 4; }
    }
  }
  wrap(CBZ.renderer);
})();
