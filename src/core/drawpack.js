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
  const TUNE = { small: 1.5, thin: 1.2, poolMs: 1, meshMs: 1 };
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
  const V = { on: false, stand: false, lets: false, shadow: false, frame: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0,
    th: 1, sh: 1, tv: 1, sv: 1, th2: 1, sh2: 1, tv2: 1, sv2: 1, th1: 1, sh1: 1, tv1: 1, sv1: 1, epoch: 0, nonSunEp: 0, ex: 1e9, ey: 0, ez: 0, efx: 0, efy: 0, efz: 0, eux: 0, euy: 0, euz: 0, eph: 0, oc: null, eoc: -1, ph: 700, sun: false, sx: 0, sz: 0, sr: 0, far: 1e9, limit: 1e9, fog: 1e9, flim: 1e9, efog: 0 };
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
    V.far = CBZ.fitFar ? CBZ.fitFar() : 1e9; V.limit = 1e9;      // (only the city has far copies)
    // past the fog's end a thing is one flat patch of the fog's own colour (a little
    // farther for a raised eye AGL, whose air is thinner: core/sight.js reach)
    const F = CBZ.scene && CBZ.scene.fog;
    let _gY = 0;
    if (F && F.isFog && F.far > 0) {
      const _arena = CBZ.city && CBZ.city.arena;
      if (_arena && typeof _arena.groundHeightAt === "function") _gY = Math.max(0, +_arena.groundHeightAt(V.x, V.z) || 0);
    }
    V.fog = F && F.isFog && F.far > 0 ? F.far * 1.06 + Math.max(0, V.y - _gY) * 2 : 1e9;
    // A LENS THAT HAS HARDLY MOVED ASKS NOTHING. What was chosen holds until it has
    // turned HOLD or gone HOLD_M (what is chosen has that much to spare)
    V.th1 = Math.tan(Math.min(1.5, Math.atan(V.th) + HOLD)); V.tv1 = Math.tan(Math.min(1.5, Math.atan(V.tv) + HOLD)); V.sh1 = Math.sqrt(1 + V.th1 * V.th1); V.sv1 = Math.sqrt(1 + V.tv1 * V.tv1);
    // (the houses round him as they stand in this very lens: core/viewscope.js)
    const Q = CBZ.CONFIG.DRAW_PACK_OCC === false ? null : CBZ.occ;
    V.oc = Q && Q.on && Math.abs(Q.x - V.x) + Math.abs(Q.y - V.y) + Math.abs(Q.z - V.z) < 0.05 && Q.fx * V.fx + Q.fy * V.fy + Q.fz * V.fz > 0.99999 ? Q : null;
    const oc = V.oc ? Q.stamp : -1;
    const ocChg = oc !== V.eoc;
    if (ocChg) { V.eoc = oc; V.epoch++; V.nonSunEp++; }
    // what is out of the picture may still throw its shadow into it (a pool's picks; a mesh has an index of its own for that, castIndex below)
    const sun = CBZ.sun, R = CBZ.renderer, sc = sun && sun.shadow && sun.shadow.camera, t = sun && sun.target && sun.target.position;
    V.sun = !!(sun && sun.castShadow && R && R.shadowMap && R.shadowMap.enabled && sc && t);
    if (V.sun) { V.sx = t.x; V.sz = t.z; V.sr = Math.abs(sc.right || 110) * 1.42; }
    const sunny = V.sun !== V.esun || V.sun && (Math.abs(V.sx - V.esx) + Math.abs(V.sz - V.esz) > HOLD_M || V.sr !== V.esr);
    const C1 = Math.cos(HOLD), mx = V.x - V.ex, my = V.y - V.ey, mz = V.z - V.ez;
    const camChg = mx * mx + my * my + mz * mz > HOLD_M * HOLD_M || V.fx * V.efx + V.fy * V.efy + V.fz * V.efz < C1 || V.ux * V.eux + V.uy * V.euy + V.uz * V.euz < C1 || Math.abs(V.ph - V.eph) > V.eph * 0.01 || V.far !== V.efar || Math.abs(V.fog - V.efog) > 5;
    if (camChg || sunny) {
      if (camChg) V.nonSunEp++;
      V.epoch++; V.ex = V.x; V.ey = V.y; V.ez = V.z; V.efx = V.fx; V.efy = V.fy; V.efz = V.fz; V.eux = V.ux; V.euy = V.uy; V.euz = V.uz; V.eph = V.ph; V.efar = V.far; V.efog = V.fog; V.esun = V.sun; V.esx = V.sx; V.esz = V.sz; V.esr = V.sr;
    }
  }
  // (a far form has its fog turned down, world/terrain_overhaul.js: it is there to be seen past the end)
  function foggy(m) {
    if (!m || m.isMaterial !== true) return false;
    const mv = m.version;
    if (m._cbzFogV === mv) return m._cbzFogR;
    const r = m.fog !== false && !m.isShaderMaterial && !(m.userData && m.userData._cbzFogScaled);
    m._cbzFogV = mv; m._cbzFogR = r;
    return r;
  }
  /* NOT A NUMBER IN A CALL. A fraction handed to a function, or laid in an object of mixed things, becomes a little object of its
     own in Chrome's engine: x, y, z, r and thickness of every piece asked were a megabyte and more for each picture of a walk
     (looks/tour/wg.heapprofile, 24 Dec 2026). What is asked lies in AT (x, y, z, r, thickness), and what the depths are asked in
     their own list (core/viewscope.js, q). */
  const AT = new Float64Array(5);
  const ask5 = (x, y, z, r, thick) => { AT[0] = x; AT[1] = y; AT[2] = z; AT[3] = r; AT[4] = thick; };
  // a ball in the lens, and thick enough to see? wide: with the slack
  function seen(wide, cast) {
    const x = AT[0], y = AT[1], z = AT[2], r = AT[3], thick = AT[4];
    const dx = x - V.x, dy = y - V.y, dz = z - V.z, m = wide ? r + SLACK_M : r;
    const f = dx * V.fx + dy * V.fy + dz * V.fz;
    let hit = f > -m && f - r <= V.flim;
    if (hit) {
      const A = dx * V.rx + dy * V.ry + dz * V.rz, B = dx * V.ux + dy * V.uy + dz * V.uz, a = Math.abs(A), b = Math.abs(B);
      hit = wide ? a <= f * V.th2 + m * V.sh2 && b <= f * V.tv2 + m * V.sv2 : a <= f * V.th + m * V.sh && b <= f * V.tv + m * V.sv;
      if (hit && V.oc !== null && f > 18) { const q = V.oc.q; q[0] = A; q[1] = B; q[2] = f; q[3] = r + (wide ? 2.2 : 0.4); if (hidAt(V.oc)) hit = false; }
    }
    if (hit) {
      const d2 = dx * dx + dy * dy + dz * dz, limM = V.limit + r;
      if (limM < 0 || d2 > limM * limM) return false;
      const nearM = r + 0.5;
      if (d2 <= nearM * nearM) return true;
      const d = Math.sqrt(d2) - r;
      if (thick * V.ph >= (wide ? MIN_PX * 0.85 : MIN_PX) * d) return true;
      hit = false;
    }
    if (!cast || !V.sun) return false;
    const sdx = x - V.sx, sdz = z - V.sz, srad = V.sr + r;
    return srad > 0 && sdx * sdx + sdz * sdz < srad * srad;
  }
  // hidden behind houses, and not standing in one that is seen? (q: right, up, ahead and the ball; AT: where it is)
  function hidAt(oc) { const q = oc.q; if (!oc.hid()) return false; q[0] = AT[0]; q[1] = AT[1]; q[2] = AT[2]; q[3] = q[4] = q[5] = 0; return !oc.inHouse(); }
  // the same of a box, the six numbers from B[i] on
  function hidBox(oc, B, i, wide) { if (!oc.box(B, i, wide)) return false; const q = oc.q, x = B[i], y = B[i + 1], z = B[i + 2], X = B[i + 3], Y = B[i + 4], Z = B[i + 5]; q[0] = (x + X) / 2; q[1] = (y + Y) / 2; q[2] = (z + Z) / 2; q[3] = (X - x) / 2; q[4] = (Y - y) / 2; q[5] = (Z - z) / 2; return !oc.inHouse(); }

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
  // instance i of a (column-major) matrix array, under the object's own matrix W: ball and thickness into AT
  let GROW = 0;
  const worldScale = (e) => {
    const kx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2], ky = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], kz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
    const m = kx > ky ? (kx > kz ? kx : kz) : (ky > kz ? ky : kz);
    return m === 1 ? 1 : Math.sqrt(m);
  };
  function inst(a, i, p, W, plain, wk) {
    const o = i * 16;
    const sx2 = a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2];
    const sy2 = a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6];
    const sz2 = a[o + 8] * a[o + 8] + a[o + 9] * a[o + 9] + a[o + 10] * a[o + 10];
    const sx = sx2 === 1 ? 1 : Math.sqrt(sx2), sy = sy2 === 1 ? 1 : Math.sqrt(sy2), sz = sz2 === 1 ? 1 : Math.sqrt(sz2);
    let A = p.w * sx, B = p.h * sy, D = p.d * sz;
    let r = Math.sqrt(A * A + B * B + D * D) / 2;
    if (!(r > 1e-4)) return false;
    // the middle of its three sizes: a bar is as thick as a bar, a pane as wide as a pane
    let thick = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D));
    let x = a[o] * p.x + a[o + 4] * p.y + a[o + 8] * p.z + a[o + 12], y = a[o + 1] * p.x + a[o + 5] * p.y + a[o + 9] * p.z + a[o + 13], z = a[o + 2] * p.x + a[o + 6] * p.y + a[o + 10] * p.z + a[o + 14];
    if (!plain) {
      const e = W.elements, k = wk > 0 ? wk : worldScale(e);
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      x = X; y = Y; z = Z; r *= k; thick *= k;
    }
    AT[0] = x; AT[1] = y; AT[2] = z; AT[3] = r + GROW; AT[4] = thick;
    return true;
  }
  // (an array the GPU alone holds comes back when read, core/batch.js GO_ARRAY, and that waits for the GPU: not for this)
  const held = (a) => (!a ? null : a._cbzPkIndex ? a._cbzPkArr : a._cbzGO && a._cbzGone ? null : a.array);
  const isPlain = (W) => { const e = W.elements; return e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0; };
  const sameM = (a, e) => { for (let i = 0; i < 16; i++) if (a[i] !== e[i]) return false; return true; };
  const copyM = (dst, src) => { for (let i = 0; i < 16; i++) dst[i] = src[i]; return dst; };
  const klass = (t) => { let k = 0; while (k < 6 && t >= THICK[k]) k++; return k; };

  /* A PIECE OF A HOUSE GOES WITH ITS HOUSE. Sills, cornices and rails of forty houses are one merged mesh with the benches of the
     street between them (core/batch.js), and it was drawn as far as the benches: over the far copy of a house that had long
     gone (core/farcull.js), another house's worth of trim. Each piece knows its house now (null: the street's).
     THE FAR COPY ITSELF IS NOBODY'S. A piece finds its house by where it stands, and the copy (city/metro.js) stands where the
     house does: every house whose copy had taken over had that copy struck out as its own leftovers. From a plane downtown lost
     two houses in three between 1300 m and 500 m, and Frontier's mansions were rows of columns. What is a far form (the HLOD's
     tiles, whatever core/sight.js fades as "far") is asked for no owner. */
  const NOBODY = [];
  const farForm = (o) => { const m = o.material, u = o.userData; return !!(u && (u.metroFar || u.farForm) || m && m.userData && m.userData._cbzSightFade === "far"); };
  function owners(C) {
    const Q = CBZ.occ; if (!Q || !Q.house) return (C.own = NOBODY); let any = false; const L = new Array(C.n).fill(null);
    for (let i = 0; i < C.n; i++) { const o = i * 5; if (C.b[o + 3] < 60 && (L[i] = Q.house(C.b[o], C.b[o + 1], C.b[o + 2], 1.3))) any = true; }
    return (C.own = any ? L : NOBODY);
  }
  const away = (h) => { const g = h.group; return !!(g && g._cbzFarcullHid === true && !g.visible && CBZ.metroBuiltCovers && CBZ.metroBuiltCovers(g)); };
  const uints = (most, n) => (most <= 65535 ? new Uint16Array(n) : new Uint32Array(n));
  function Clusters(n, total) { this.own = null; this.box = null; this.f = false; this.n = n; this.b = new Float32Array(n * 5); this.at = uints(total, n + 1); this.on = new Uint8Array(n); }      // (total: what at counts up to)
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

  const STAND = () => CBZ.CONFIG.DRAW_PACK_STAND !== false, letsOn = () => CBZ.CONFIG.DRAW_PACK_LETS !== false, LETS = () => letsOn() && !!SH.gl && !!cardList();
  const PT = new Table(); let pI = new Float32Array(4096), pC = new Int32Array(1024), pS = new Float64Array(1280);
  function buildPool(im, rec) {
    GROW = im.userData.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, plain = isPlain(W), wk = plain ? 1 : worldScale(W.elements);
    if (!a || !p) return false;
    pI = more(pI, n * 4); pC = more(pC, n); PT.clear();
    for (let i = 0; i < n; i++) {
      if (!inst(a, i, p, W, plain, wk)) { pC[i] = -1; continue; }
      const had = PT.n, thick = AT[4]; let kl = 0; while (kl < 6 && thick >= THICK[kl]) kl++; const c = PT.of(cellKey(Math.floor(AT[0] / CELL), Math.floor(AT[1] / TALL) + 2, Math.floor(AT[2] / CELL), kl)), o = i * 4, u = c * 5;
      if (PT.n > had) { if (u + 5 > pS.length) pS = more(pS, u + 5); pS[u] = pS[u + 1] = pS[u + 2] = pS[u + 3] = pS[u + 4] = 0; }
      pI[o] = AT[0]; pI[o + 1] = AT[1]; pI[o + 2] = AT[2]; pI[o + 3] = AT[3]; pC[i] = c;
      pS[u] += AT[0]; pS[u + 1] += AT[1]; pS[u + 2] += AT[2]; pS[u + 3]++; if (thick > pS[u + 4]) pS[u + 4] = thick;
    }
    const m = PT.n, C = new Clusters(m, n), b = C.b, at = C.at;
    for (let c = 0; c < m; c++) { const u = c * 5, k = pS[u + 3]; b[u] = pS[u] / k; b[u + 1] = pS[u + 1] / k; b[u + 2] = pS[u + 2] / k; b[u + 3] = 0; b[u + 4] = pS[u + 4]; at[c + 1] = at[c] + k; }
    const B = C.box = new Float32Array(m * 6); for (let c = 0; c < m * 6; c++) B[c] = c % 6 < 3 ? 1e9 : -1e9;
    for (let i = 0; i < n; i++) {
      const c = pC[i]; if (c < 0) continue;
      const u = c * 5, o = i * 4, dx = pI[o] - b[u], dy = pI[o + 1] - b[u + 1], dz = pI[o + 2] - b[u + 2], r = Math.sqrt(dx * dx + dy * dy + dz * dz) + pI[o + 3];
      if (r > b[u + 3]) b[u + 3] = r;
      const q = c * 6, e = pI[o + 3]; for (let j = 0; j < 3; j++) { const v = pI[o + j]; if (v - e < B[q + j]) B[q + j] = v - e; if (v + e > B[q + 3 + j]) B[q + 3 + j] = v + e; }
    }
    C.own = NOBODY; rec.C = C; rec.of = (m <= 32767 ? Int16Array : Int32Array).from(pC.subarray(0, n));      // (a pool's owner says himself how far his things are seen)
    rec.n = n; rec.k = -1; rec.epoch = -1;
    rec.W = plain ? null : copyM(rec.wBuf || (rec.wBuf = new Float64Array(16)), W.elements);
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
    const C = new Clusters(m, J.nI), runs = uints(J.nI, R * 2), of = uints(m, R);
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
    if (farForm(o)) C.own = NOBODY;
    rec.C = C; rec.D = J.D; rec.runs = runs; rec.of = of; rec.T = J.x.constructor; rec.attr = X; rec.ver = X.version; rec.pos = J.P; rec.pv = J.pv; rec.k = -1; rec.epoch = -1;
    rec.src = X._cbzPkIndex ? null : J.x;
    rec.W = copyM(rec.wBuf || (rec.wBuf = new Float64Array(16)), o.matrixWorld.elements);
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
    get: function () { const p = this._cbzPkPos; return !drawing && p && !p._cbzQ && !(p._cbzMake || (p._cbzGO || p._cbzHeld ? p._cbzArr || p._cbzZ : p.array)) ? null : this._cbzPkArr; },
    set: function (v) { if (v) this._cbzPkArr = v; },
  };
  function keepIndex(X, P, arr) {
    if (X._cbzUploaded) { freeGL(X); X._cbzUploaded = false; }
    X._cbzPkPos = P;
    // (it is only read when the lens has turned: between times it is held packed, core/heldpack.js, by the same door)
    const door = CBZ.arrayDoor && CBZ.held;
    if (door && !X._cbzPkIndex) { X._cbzHeld = true; Object.defineProperty(X, "_cbzPkArr", CBZ.arrayDoor); }
    if (!door || !X._cbzArr && !X._cbzZ) X._cbzPkArr = arr;      // (the door finds it where it is, open or packed; put there anew, what is packed would be thrown away and packed again)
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
    const sx = V.sx, sz = V.sz, sr = V.sr + (wide ? 8 : 0);
    let k = 0, ok = 1;
    for (let i = 0, o = 0; i < n; i++, o += 5) {
      const r = b[o + 3], m = r + M, dx = b[o] - X, dy = b[o + 1] - Y, dz = b[o + 2] - Z, f = dx * fx + dy * fy + dz * fz;
      let hit = 0;
      if (f > -m && f - m <= flim) {
        const a = dx * rx + dy * ry + dz * rz, c = dx * ux + dy * uy + dz * uz, A = f * th + m * sh, B = f * tv + m * sv;
        if (a <= A && a >= -A && c <= B && c >= -B) {
          const d2 = dx * dx + dy * dy + dz * dz, nearM = m + 0.5, limM = lim + m;
          if (d2 <= nearM * nearM || (d2 <= limM * limM && b[o + 4] * px >= Math.sqrt(d2) - m)) hit = 1;
          // (behind a house there is nothing to see. Nearer than eighteen metres one may look in at a window)
          if (hit && oc !== null && f > 18) {
            let hid = false; if (box !== null) hid = hidBox(oc, box, i * 6, wide); else { const q = oc.q; q[0] = a; q[1] = c; q[2] = f; q[3] = r + ow; AT[0] = b[o]; AT[1] = b[o + 1]; AT[2] = b[o + 2]; hid = hidAt(oc); }
            if (hid) { hit = 0; S.behind += at[i + 1] - at[i]; }
          }
          if (hit && mine && own[i] !== null && f > 60 && away(own[i])) hit = 0;
        }
      }
      const sdx = b[o] - sx, sdz = b[o + 2] - sz, srad = sr + r;
      if (!hit && sun && sdx * sdx + sdz * sdz < srad * srad) hit = 1;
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
  /* WHAT THE CARD HAS IS NOT KEPT HERE TOO. Each set of picks had its array beside its buffer, half as large again as it had
     to be, and nobody read it: the next gathering writes it all anew. 11 MB of them on a phone in one street (weighed 22 Dec
     2026). Now the array goes when the card has taken it (three calls onUploadCallback), and what is gathered after that is
     written in a table all share, one for each kind, and is sent from there at once. */
  /* Which of the two it is stands on the buffer (_cbzRoom), and is not told by the length of its array: a pick of one thing
     that carries one number fits the empty array too, was written there and marked as new, and three threw at the size
     (Juniper airport, 24 Dec: a black picture). Only what is gathered again when its buffer has been taken off the card goes
     this way (onHand): the index of a mesh, the places and colours of a pool. */
  const OWN_ARRAY = 1, ON_CARD = 2, NONE = new Map(), PADS = {}, PAD_AT = {}, none = (T) => { let a = NONE.get(T); if (!a) NONE.set(T, a = new T(1)); return a; };
  function taken() { if (this._cbzRoom === OWN_ARRAY) { this._cbzRoom = ON_CARD; this.array = none(this.array.constructor); } }
  function pad(slot, T, n) { const k = slot + T.BYTES_PER_ELEMENT + T.name; PAD_AT[k] = V.frame; let a = PADS[k]; if (!a || a.length < n) a = PADS[k] = new T(Math.max(4096, Math.ceil(n * 1.3))); return a; }
  const onCardNow = (a) => { const K = cardList(), b = K && K.get(a); return !!b && !!b.buffer; };
  const lost = (a) => !!a && a._cbzRoom === ON_CARD && !onCardNow(a);      // (its numbers were on the card alone, and are not there)
  // is what was gathered still on the card? (core/heldpack.js takes off what nobody drew; two or three looks in a list for each thing drawn)
  const HANDS = ["m", "c", "i", "s"];
  function onHand(rec) { for (let i = 0; i < 4; i++) { const a = rec[HANDS[i]]; if (a && a._cbzRoom === ON_CARD && !onCardNow(a)) { drop(rec); rec.k = -1; rec.pk = null; rec.epoch = -1; return; } } }
  // (shared: it may go this way. A pool that throws a shadow may not: the shadow's lens asks it where its things are, core/instcull.js)
  function room(rec, slot, n, size, T, Attr, shared) {
    let a = rec[slot];
    if (a && a.count >= n && a.array.constructor === T && (shared || !a._cbzRoom)) {
      if (a._cbzRoom !== ON_CARD) return a;
      if (onCardNow(a)) { a.array = pad(slot, T, n * size); return a; }
    }
    if (a) freeGL(a);
    a = rec[slot] = new Attr(new T(Math.max(16, Math.ceil(n * 1.4)) * size), size);
    a.setUsage(THREE.DynamicDrawUsage); a._cbzPack = true;
    if (shared && SH.gl && cardList()) { a._cbzRoom = OWN_ARRAY; a.onUploadCallback = taken; }
    return a;
  }
  function sent(a, n) {
    const d = a.array; S.bytes += n * d.BYTES_PER_ELEMENT; S.repacks++;
    if (a._cbzRoom !== ON_CARD) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; return; }
    // (a buffer that has held triangles may be written through this door, and through no other but its own, which belongs to whatever is bound)
    const gl = SH.gl; gl.bindBuffer(gl.COPY_WRITE_BUFFER, cardList().get(a).buffer); if (n) gl.bufferSubData(gl.COPY_WRITE_BUFFER, 0, d, 0, n); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); a.array = none(d.constructor);
  }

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
  const SH = { buf: null, arr: null, cap: 0, end: 0, holes: [], recs: new Set(), wet: new Float64Array(256), wets: 0, need: 0, on: false };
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
    SH.arr = arr; SH.cap = cap; SH.wets = 0;
    for (const q of SH.recs) views(q, q.im);
    // (the old one is emptied, not only let go: three remembers, for every shape not drawn since, which buffer it was bound to,
    // and with it every sheet there had been was held, twice over the one in use)
    if (old) { cardList().remove(old); old.array = new Float32Array(0); }
  }
  const cardList = () => self.__cbzGLAttr && self.__cbzGLAttr.get(SH.gl) || null;
  function flush() {
    const n = SH.wets, K = n ? cardList() : null; if (!K) return;
    const on = K.get(SH.buf), gl = SH.gl; if (!on || !on.buffer) return;        // (not on the card yet: it goes up whole when it is first asked for)
    const W = n > 1 ? SH.wet.subarray(0, n).sort() : SH.wet;      // (by where they begin)
    let a = Math.floor(W[0] / WET), b = W[0] % WET;
    gl.bindBuffer(gl.ARRAY_BUFFER, on.buffer);
    for (let i = 1; i < n; i++) { const from = Math.floor(W[i] / WET), to = W[i] % WET; if (from <= b + GAP) { if (to > b) b = to; } else { sendLines(gl, a, b); a = from; b = to; } }
    sendLines(gl, a, b); SH.wets = 0;
  }
  function sendLines(gl, a, b) { gl.bufferSubData(gl.ARRAY_BUFFER, a * LINE * 4, SH.arr, a * LINE, (b - a) * LINE); S.bytes += (b - a) * LINE * 4; S.repacks++; }
  // (lines a to b of the sheet were written: both in one number, so that a frame of them is no garbage)
  const WET = 67108864;
  function wet(a, b) { if (SH.wets === SH.wet.length) { const q = new Float64Array(SH.wets * 2); q.set(SH.wet); SH.wet = q; } SH.wet[SH.wets++] = a * WET + b; }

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
    const on = rec.C.on, of = rec.of, N = rec.n, n = rec.want, src = im.instanceMatrix.array, col = im.instanceColor, out = room(rec, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute, !(V.sun && im.castShadow)), d = out.array;
    const ca = col && col.array, cs = col ? col.itemSize : 0, co = ca ? room(rec, "c", n, cs, ca.constructor, THREE.InstancedBufferAttribute, true) : null, P = rec.x ? pickRoom(n) : null;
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
  /* THE SAME PIECES AGAIN ARE NOT SENT AGAIN. Whoever holds much more than the lens needs is asked anew every dozen pictures, and
     the wider look often picks the very pieces he has: two thirds of the index bytes of a rally (35 of 56 MB in forty seconds)
     were what the card had already. */
  function gatherIndex(rec) {
    const C = rec.C, held = rec.i && rec.got && rec.gotC === C && rec.gotV === rec.attr.version;
    if (held) { let i = 0; while (i < C.n && rec.got[i] === C.on[i]) i++; if (i === C.n) { rec.k = rec.gotK; return; } }
    if (!rec.got || rec.got.length < C.n) rec.got = new Uint8Array(C.n); rec.got.set(C.on.subarray(0, C.n)); rec.gotC = C; rec.gotV = rec.attr.version;
    const on = C.on, of = rec.of, R = rec.runs, n = rec.want, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, out = room(rec, "i", n, 1, rec.T, THREE.BufferAttribute, true), d = out.array;
    let w = 0;
    for (let i = 0, N = of.length, D = rec.D; i < N; i++) if (on[of[i]]) {
      const a = R[i * 2], m = R[i * 2 + 1], way = on[of[i]];
      if (way !== 127) { const W = SHOWS[way & 63]; for (let e = a, t = a / 3; e < a + m; e += 3, t++) if (W >> (D[t >> 1] >> ((t & 1) << 2) & 15) & 1) { d[w] = src[e]; d[w + 1] = src[e + 1]; d[w + 2] = src[e + 2]; w += 3; } }
      else if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e];
    }
    sent(out, w); rec.k = rec.gotK = w;
  }
  /* THE SHADOW'S OWN INDEX. A phone renews its shadow picture three times a second at the most (core/renderer.js), but what stood
     round him was kept in the main index in every picture for its sake, behind him too, with all its faces, and asked again
     each time. What throws a shadow has an index of its own now: what stands within the sun's frame and CAST_M more, all
     sides of it, gathered again when he has gone that far; it is put in only while the shadow is drawn. */
  const CAST = [], CAST_M = 12; let castN = 0; let castOn = new Uint8Array(1024);
  function castIndex(rec) {
    const C = rec.C, sum = rec.attr.version; if (rec.s && rec.sver === sum && rec.ssr === V.sr && Math.hypot(rec.ssx - V.sx, rec.ssz - V.sz) < CAST_M * 0.8) return rec.s;
    if (castOn.length < C.n) castOn = new Uint8Array(C.n * 2); let n = 0; const b = C.b, at = C.at;
    for (let i = 0, o = 0; i < C.n; i++, o += 5) { const h = Math.hypot(b[o] - V.sx, b[o + 2] - V.sz) - b[o + 3] < V.sr + CAST_M ? 1 : 0; castOn[i] = h; if (h) n += at[i + 1] - at[i]; }
    rec.sver = sum; rec.ssr = V.sr; rec.ssx = V.sx; rec.ssz = V.sz; rec.sk = 0; if (!n && rec.s) return rec.s; const out = room(rec, "s", Math.max(3, n), 1, rec.T, THREE.BufferAttribute, true); if (!n) { sent(out, 0); return out; }
    const of = rec.of, R = rec.runs, src = rec.attr._cbzPkIndex ? rec.attr._cbzPkArr : rec.src, d = out.array; let w = 0;
    for (let i = 0; i < of.length; i++) if (castOn[of[i]]) { const a = R[i * 2], m = R[i * 2 + 1]; if (m > 200) { d.set(src.subarray(a, a + m), w); w += m; } else for (let e = 0; e < m; e++) d[w++] = src[a + e]; }
    sent(out, w); rec.sk = w; return out;
  }
  function shadowed(draw, self, args) {
    const M = CBZ.renderer.shadowMap;
    if (!V.on || !V.sun || !(M.needsUpdate || M.autoUpdate)) { castN = 0; return draw.apply(self, args); }
    const was = [], prevStandF = globalThis.__cbzStandF;
    V.shadow = true; globalThis.__cbzStandF = -1;
    for (let i = 0; i < castN; i += 3) { const rec = CAST[i], g = CAST[i + 1]; if (!rec.C || g._cbzPk !== rec) continue; was.push(g, g.index, g.drawRange.count); g.index = castIndex(rec); g.drawRange.count = rec.sk; }
    CAST.length = castN; castN = 0; const parts = sheetsCast(was); listsCast(was, parts);
    try { return draw.apply(self, args); } finally { V.shadow = false; globalThis.__cbzStandF = prevStandF; for (let i = 0; i < was.length; i += 3) { was[i].index = was[i + 1]; was[i].drawRange.count = was[i + 2]; } for (let i = 0; i < parts.length; i++) parts[i].castShadow = true; for (const P of PG.all) P.mesh.castShadow = false; LT.sets.forEach((Z) => { Z.mesh.castShadow = false; }); }
  }
  // the sheets throw the shadows of what stands on them: one draw for each, and none for the parts
  function sheetsCast(was) {
    const parts = [];
    for (const P of PG.all) {
      const B = P.box, dx = Math.max(B.min.x - V.sx, V.sx - B.max.x, 0), dz = Math.max(B.min.z - V.sz, V.sz - B.max.z, 0); if (dx * dx + dz * dz > V.sr * V.sr) continue;
      let sig = P.parts.size, n = 0; P.parts.forEach((q) => { const c = q.o.castShadow && !q.old && Math.hypot(q.x - V.sx, q.z - V.sz) - q.rad < V.sr + CAST_M && stands(q.o); q.c = c; if (c) { n += q.X.length; sig = (sig * 31 + q.at) | 0; } });
      P.parts.forEach((q) => { if (q.c) { q.o.castShadow = false; parts.push(q.o); } });
      if (!n) continue;
      if (P.csig !== sig || !P.s || lost(P.s)) { P.csig = sig; const out = room(P, "s", n, 1, PAGE_IDX, THREE.BufferAttribute, true); out._cbzSheet = true; let w = 0; P.parts.forEach((q) => { if (q.c) { out.array.set(q.X, w); w += q.X.length; } }); sent(out, w); P.sk = w; }
      was.push(P.g, P.g.index, P.g.drawRange.count); P.g.index = P.s; P.g.drawRange.count = P.sk; P.mesh.castShadow = true;
    }
    return parts;
  }
  // each instance on its own, no clusters. fresh: its owner has written since
  // The static city keeps a 1.5 m and four degree margin because a packed
  // list survives small turns. Animated pedestrian pools are re-evaluated
  // every frame. Use the actual projection after the usual visibility test.
  // sqrt(3) covers shear between a rig's three scaled axes. Shadow and
  // secondary views keep their original picks.
  function trimPed(im) {
    return im.userData.pedPool && V.cam.isPerspectiveCamera && !(V.sun && im.castShadow) && facesOn();
  }
  function intersectsView(ball, eye) {
    const x = ball[0]-eye.x, y = ball[1]-eye.y, z = ball[2]-eye.z, r = ball[3]*1.733 + 0.05;
    const depth = x*eye.fx + y*eye.fy + z*eye.fz;
    return depth >= -r &&
      Math.abs(x*eye.rx+y*eye.ry+z*eye.rz) <= eye.th*depth + eye.sh*r &&
      Math.abs(x*eye.ux+y*eye.uy+z*eye.uz) <= eye.tv*depth + eye.sv*r;
  }
  function gatherEach(rec, im, fresh, list) {
    const u = im.userData; GROW = u.packGrow || 0;
    const a = im.instanceMatrix.array, n = im.count, p = protoOf(im.geometry, im.material), W = im.matrixWorld, e = W.elements, plain = isPlain(W), wk = plain ? 1 : worldScale(e), cast = im.castShadow, P = pickRoom(n);
    if (!a || !p) return -1;                           // (nobody can say where they are or how big: whole, as buildPool says)
    let w = 0;
    if (u.packNear || u.packAbove) {                   // (only the few that stand near, and only above their roof: asked before anything else is)
      const lim = u.packNear && !(im._cbzPlain && !plainOk(im._cbzPlain)) ? nearOf(u.packNear) : 1e9, L2 = lim * lim, up = u.packAbove ? V.ey : 1e9;
      const bs = im.boundingSphere;
      if (bs && !(V.sun && cast) && lim < 1e8) {
        const s = bs.center, sr = bs.radius * wk;
        const sx = plain ? s.x : e[0] * s.x + e[4] * s.y + e[8] * s.z + e[12];
        const sy = plain ? s.y : e[1] * s.x + e[5] * s.y + e[9] * s.z + e[13];
        const sz = plain ? s.z : e[2] * s.x + e[6] * s.y + e[10] * s.z + e[14];
        const dsx = sx - V.ex, dsy = sy - V.ey, dsz = sz - V.ez, reach = lim + sr + 16;
        if (dsx * dsx + dsy * dsy + dsz * dsz > reach * reach) { if (rec.room > 0) rec.seen = V.frame; rec.k = 0; return 0; }
      }
      for (let i = 0, o = 12; i < n; i++, o += 16) {
        const x = a[o], y = a[o + 1], z = a[o + 2], X = plain ? x : e[0] * x + e[4] * y + e[8] * z + e[12], Y = plain ? y : e[1] * x + e[5] * y + e[9] * z + e[13], Z = plain ? z : e[2] * x + e[6] * y + e[10] * z + e[14], dx = X - V.ex, dy = Y - V.ey, dz = Z - V.ez;
        if (Y <= up && dx * dx + dy * dy + dz * dz <= L2 && inst(a, i, p, W, plain, wk) && seen(true, cast)) P[w++] = i;
      }
    } else {
      const trim = plain && trimPed(im);
      for (let i = 0; i < n; i++) if (inst(a, i, p, W, plain, wk) && seen(true, cast)) {
        if (trim && !intersectsView(AT, V)) { S.offscreenFaces += rec.tri; continue; }
        P[w++] = i;
      }
    }
    let same = !fresh && rec.k === w && rec.pk && rec.pk.length >= w;
    for (let i = 0; same && i < w; i++) if (rec.pk[i] !== P[i]) same = false;
    if (rec.room > 0) rec.seen = V.frame;
    if (same || !w) { rec.k = w; return w; }      // (the same ones, as they were: the buffer stands)
    if (!rec.pk || rec.pk.length < w) rec.pk = new Uint32Array(Math.ceil(w * 1.4)); for (let i = 0; i < w; i++) rec.pk[i] = P[i];
    const col = im.instanceColor, ca = col && col.array, cs = col ? col.itemSize : 0;
    if (list) { rec.xv = 0; if (rec.x) for (let j = 0; j < rec.x.length; j++) rec.xv += im.geometry.attributes[rec.x[j]].version; rec.cv = col ? col.version : -1; rec.k = w; rec.lv = ++LT.id; return w; }      // (the picks are all it takes)
    if (sheetFits(rec, im) && onSheet(rec, im, w)) {
      const d = SH.arr, X = rec.x, G = im.geometry.attributes;
      for (let v = 0, t = rec.at * LINE; v < w; v++, t += LINE) {
        const s = P[v] * 16; for (let e = 0; e < 16; e++) d[t + e] = a[s + e];
        if (ca) { const u = P[v] * cs; for (let e = 0; e < cs; e++) d[t + 16 + e] = ca[u + e]; }
        if (X) for (let j = 0, o = t + 20; j < X.length; j++) { const q = G[X[j]], z = q.itemSize, u = P[v] * z, f = q.array; for (let e = 0; e < z; e++) d[o++] = f[u + e]; }
      }
      if (X) { rec.xv = 0; for (let j = 0; j < X.length; j++) rec.xv += G[X[j]].version; }
      wet(rec.at, rec.at + w); rec.seen = V.frame;
      rec.cv = col ? col.version : -1; rec.k = w;
      return w;
    }
    leaveSheet(rec);
    const out = room(rec, "m", w, 16, Float32Array, THREE.InstancedBufferAttribute, !(V.sun && cast)), d = out.array, co = ca ? room(rec, "c", w, cs, ca.constructor, THREE.InstancedBufferAttribute, true) : null;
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
  const PL = { src: [], pools: new Map(), epoch: -1, vers: -1, n: 0, asked: -1, stEp: -1 };
  const _e = new THREE.Euler(), _qq = new THREE.Quaternion(), _sc = new THREE.Vector3(), _c = new THREE.Color();
  function plainPool(key, geo, mat) {
    let q = PL.pools.get(key); if (q) return q;
    const im = new THREE.InstancedMesh(geo, mat, 1); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    im.name = "plain-" + key; im.count = 0; im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = im.receiveShadow = false; im.raycast = CBZ.noRay; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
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
  /* A PLAIN FORM STANDS FOR THE THING ONLY WHEN IT CAN BE DRAWN. The tubes have a program of their own, and the first street with
     lamp posts asked for it: until the driver had it, fifteen seconds and more on a busy one, the posts past seventeen metres were
     drawn by nobody, themselves or their plain form, and their glass hung in the air (Juniper, the owner's game, 24 Dec 2026).
     Until every part of a kind can be drawn the thing itself is, at any distance. */
  const plainOk = (K) => { for (let i = 0; i < K.L.length; i++) if (K.L[i].q.ok !== true) return false; return true; };
  function plainAsk() { PL.pools.forEach((q) => { const ok = q.im.parent === CBZ.scene && linked(q.im); if (ok !== q.ok) { q.ok = ok; V.epoch++; V.nonSunEp++; } }); }
  const PLAIN_FAR = () => (window.innerHeight || 800) / (2 * Math.tan((CBZ.camera && CBZ.camera.fov || 60) * Math.PI / 360));
  CBZ.plainForms = {
    add: function (im, kind) {
      if (!phone() || !im || !im.isInstancedMesh || !im.instanceMatrix) return false;
      const K = plainKind(kind); im._cbzPlain = K; im.userData.packNear = kind.err; if (kind.above) im.userData.packAbove = 1;
      // (its owner stops it at a distance: its plain form goes by its own size, a pixel, and not all of a block with
      // the block's nearest corner: roof plant of a whole street came and went at 220 m)
      const u = im.userData, dd = +u.drawDist || 0; if (dd > 0 && K.reach < 1e5) u.drawDist = Math.max(dd, Math.ceil(K.reach * PLAIN_FAR()));
      const S = im._cbzPlainOf = { end: dd > 0 && K.reach < 1e5, im: im, attr: im.instanceMatrix, col: im.instanceColor, n: im.count, K: K, st: false, x: NaN, y: 0, z: 0, got: 0 }; PL.src.push(S); PL.epoch = -1; im.addEventListener("dispose", plainGone); return true;
    },
    clear: function () { for (const S of PL.src.slice()) if (!inScene(S.im)) plainGone({ target: S.im }); PL.epoch = -1; },
    stats: function () { const o = { from: PL.src.length }; PL.pools.forEach((q, k) => { o[k] = q.n; }); return o; },
  };
  // (who is let go here is drawn as himself at any distance, should he come back)
  function plainGone(e) { const im = e.target, i = PL.src.findIndex((S) => S.im === im); if (i >= 0) PL.src.splice(i, 1)[0].got = 0; delete im.userData.packNear; im.removeEventListener("dispose", plainGone); PL.epoch = -1; }
  const inScene = (o) => { while (o.parent) o = o.parent; return o === CBZ.scene; };
  // (on the page and in it: the streamer, the culling and the fog hide the things, and their plain forms with them)
  const stands = (o) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === CBZ.scene) return true; } return false; };
  /* WHO HAS COME INTO THE PICTURE SINCE. The plain forms are gathered once for all kinds and hold while the eye does; but the
     things they are read off come and go meanwhile: after a jump the street's cells were shown (city/street_hardware.js cullSets)
     some pictures after the eye had come to rest, and until it moved again the poles of a whole street were drawn by nobody
     (Juniper, one arrival in three, 24 Dec 2026). So each source is asked in every picture: does it stand, where, in which colours. */
  function plainNews() {
    const src = PL.src, len = src.length;
    let v = len;
    const epChg = PL.stEp !== V.epoch, fr = V.frame;
    for (let i = 0; i < len; i++) {
      const S = src[i], im = S.im, e = im.matrixWorld.elements;
      const vis = im.visible, par = im.parent;
      let st;
      if (!vis || !par) st = false;
      else if (epChg || vis !== S._vis || par !== S._par || S.st === undefined || ((fr + i) & 7) === 0) st = stands(im);
      else st = S.st;
      S._vis = vis; S._par = par;
      v += S.attr.version + (S.col ? S.col.version : 0);
      if (st !== S.st || S.x !== e[12] || S.y !== e[13] || S.z !== e[14]) { S.st = st; S.x = e[12]; S.y = e[13]; S.z = e[14]; PL.epoch = -1; }
    }
    PL.stEp = V.epoch;
    if (v !== PL.vers) { PL.vers = v; PL.epoch = -1; }
  }
  function plainGather() {
    PL.pools.forEach((q) => { q.n = 0; }); PL.n = 0; V.limit = 1e9; V.flim = V.fog;
    const src = PL.src, sLen = src.length, vx = V.ex, vy = V.ey, vz = V.ez, eph = V.eph, fog4 = V.fog + 4;
    for (let s = 0; s < sLen; s++) {
      const S = src[s], K = S.K; S.got = 0; if (!S.st || !plainOk(K)) continue;
      const im = S.im, L = K.L, Llen = L.length;
      const c = im._cellC; if (c) { ask5(c.x, c.y, c.z, c.r, 1e6); if (!seen(true, false)) continue; }
      const a = S.attr.array; if (!a) continue;      // (asked for only now: core/heldpack.js keeps packed what nobody reads)
      const tint = S.col && S.col.array, W = im.matrixWorld, e = W.elements, flat0 = isPlain(W);
      const near = nearOf(K.err), far = K.reach * eph / (S.end ? 1 : MIN_PX), N2 = near * near, fMax = far < fog4 ? far : fog4, F2 = fMax * fMax, n = Math.min(S.n, a.length / 16);
      const above = K.above, ky = K.y, kr = K.r;
      for (let i = 0, o = 0; i < n; i++, o += 16) {
        let x = a[o + 12], y = a[o + 13], z = a[o + 14];
        if (!flat0) { const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13]; z = e[2] * x + e[6] * y + e[10] * z + e[14]; x = X; y = Y; }
        const dx = x - vx, dy = y - vy, dz = z - vz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= N2 || d2 > F2 || (above && dy > 0)) continue;
        const a4 = a[o + 4], a5 = a[o + 5], a6 = a[o + 6], sy2 = a4 * a4 + a5 * a5 + a6 * a6;
        if (!(sy2 > 1e-8)) continue;
        const sy = sy2 === 1 ? 1 : Math.sqrt(sy2);
        AT[0] = x; AT[1] = y + ky * sy; AT[2] = z; AT[3] = kr * sy; AT[4] = 1e6;
        if (!seen(true, false)) continue;
        const d = Math.sqrt(d2), px = eph / (d * MIN_PX), flatK = (dy < 0 ? -dy : dy) / d * px; S.got++;
        const i3 = i * 3, c0 = tint ? tint[i3] : 1, c1 = tint ? tint[i3 + 1] : 1, c2 = tint ? tint[i3 + 2] : 1;
        for (let p = 0; p < Llen; p++) {
          const Q = L[p]; if ((Q.min && Q.min * px < 1) || (Q.max && Q.max * px >= 1) || (Q.flat && Q.flat * flatK < 1)) continue;
          const q = Q.q, t = q.n * 16, k = q.n * 3; if (t + 16 > q.M.length) { q.M = more(q.M, t + 16); q.K = more(q.K, k + 3); }
          const M = q.M, P = Q.e;
          for (let j = 0; j < 16; j += 4) {
            const u = P[j], v = P[j + 1], w = P[j + 2], g = P[j + 3];
            M[t + j] = a[o] * u + a[o + 4] * v + a[o + 8] * w + a[o + 12] * g;
            M[t + j + 1] = a[o + 1] * u + a[o + 5] * v + a[o + 9] * w + a[o + 13] * g;
            M[t + j + 2] = a[o + 2] * u + a[o + 6] * v + a[o + 10] * w + a[o + 14] * g;
            M[t + j + 3] = g;
          }
          if (!flat0) {
            for (let j = 0; j < 16; j += 4) {
              const m0 = M[t + j], m1 = M[t + j + 1], m2 = M[t + j + 2], m3 = M[t + j + 3];
              M[t + j] = e[0] * m0 + e[4] * m1 + e[8] * m2 + e[12] * m3;
              M[t + j + 1] = e[1] * m0 + e[5] * m1 + e[9] * m2 + e[13] * m3;
              M[t + j + 2] = e[2] * m0 + e[6] * m1 + e[10] * m2 + e[14] * m3;
              M[t + j + 3] = e[3] * m0 + e[7] * m1 + e[11] * m2 + e[15] * m3;
            }
          }
          q.K[k] = Q.k[0] * c0; q.K[k + 1] = Q.k[1] * c1; q.K[k + 2] = Q.k[2] * c2; q.n++; PL.n++;
        }
      }
    }
    PL.pools.forEach((q) => { const n = q.n; if (!n) return; const m = room(q, "m", n, 16, Float32Array, THREE.InstancedBufferAttribute), c = room(q, "c", n, 3, Float32Array, THREE.InstancedBufferAttribute); m.array.set(q.M.subarray(0, n * 16)); c.array.set(q.K.subarray(0, n * 3)); sent(m, n * 16); sent(c, n * 3); });
  }
  function packPlain(im, q) {
    if (PL.asked !== V.frame) { PL.asked = V.frame; plainNews(); if (PL.epoch !== V.epoch) { PL.epoch = V.epoch; plainGather(); } }
    if (!q.n) { S.skipped++; return true; }
    S.pools++; S.sent += q.n * tris(im.geometry);
    swap(0, im, im.instanceMatrix, im.instanceColor, 0); im.instanceMatrix = q.m; im.instanceColor = q.c; im.count = q.n; halve(im.geometry); q.drawn = V.frame;
    return false;
  }
  // (a box is sent by its first three sides, CBZ.shape)
  function halve(g) { if (g._cbzHalf) { swap(3, g, 0, 0, 0); g.drawRange.count = g._cbzHalf; } }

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
    return !o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || g.isInstancedBufferGeometry ? "not a plain mesh" : !g.index ? "no index" : !g.attributes.position ? "no corners" : g.groups && g.groups.length && Array.isArray(o.material) ? "several materials" : null;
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
  const STAND_U32 = CBZ.deviceClass !== "phone" && !CBZ.isMobileDevice && !(CBZ.renderer && CBZ.renderer.isWebGPURenderer) && (CBZ.renderer && CBZ.renderer.capabilities ? !!CBZ.renderer.capabilities.isWebGL2 : typeof WebGL2RenderingContext !== "undefined");
  const PAGE = STAND_U32 ? 384 : 192, PAGE_IDX = STAND_U32 ? Uint32Array : Uint16Array, PAGE_MAX = STAND_U32 ? 262144 : 65535, PART_MAX = STAND_U32 ? 32768 : 4000, AGAIN = 300, FORGET = 5400, CALM = 120;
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
  // (udV: what userData is kept in, core/piece.js. It stood here by its old name alone from 1 to 2 Jan 2027, and not one thing was taken on a sheet)
  const CARRIED = new Set(["uuid", "name", "type", "version", "userData", "udV", "color", "emissive", "emissiveIntensity", "map", "side", "vertexColors", "opacity", "transparent", "depthWrite", "visible", "_alphaTest", "alphaTest", "shadowSide", "alphaToCoverage", "shininess", "roughness", "metalness", "specularMap", "envMap"]);
  const IDLE = /^(blend(Src|Dst|Equation|Color|Alpha)|stencil(Func|Ref|Fail|ZFail|ZPass|FuncMask)|stencilWriteMask|polygonOffset(Factor|Units)|(reflectivity|refractionRatio|combine|envMap(Rotation|Intensity)|specularIntensity)$|(lightMap|aoMap)Intensity|bumpScale|normal(MapType|Scale)|displacement(Scale|Bias)|wireframeLine|clip(Shadows|Intersection)|forceSinglePass|allowOverride|gradientMap$|_listeners$)/;
  const MADE = new Map();
  function oddField(m) {
    let L = MADE.get(m.type); if (!L) { const d = new THREE[m.isMeshBasicMaterial || m.isMeshPhongMaterial || m.type === "MeshStandardMaterial" ? m.type : "MeshLambertMaterial"](); MADE.set(m.type, L = Object.keys(d).filter((k) => !CARRIED.has(k) && !IDLE.test(k) && (d[k] === null || typeof d[k] !== "object")).map((k) => [k, d[k]])); }
    for (let i = 0; i < L.length; i++) if (m[L[i][0]] !== L[i][1]) return L[i][0]; return null;
  }
  const words = (m) => { let n = 0; if (m.defines) for (const k in m.defines) n += k === "CBZ_LOOK" ? 1 : k === "CBZ_HAIR" ? 2 : k === "CBZ_SOFT" || k === "STANDARD" ? 0 : 64; return n; };      // (1 the look, 3 hair)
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
      // A 120-frame wait leaves hundreds of building fittings unbatched
      // through the first turn on a slow phone. Still check the matrix on
      // every use, including after packing, so moving parts draw normally.
      const calmFrames = o.parent.userData?.bld && CBZ.deviceClass === "phone" ? 3 : CALM;
      // (who waits in a line holds none of his arrays: they may be packed until his turn)
      const R = { o: o, g: g, cut: g._cbzCut, tries: 0, p: null, n: null, c: null, x: null, wait: true, calm: o.matrixAutoUpdate ? V.frame + calmFrames : 0, W: o.matrixAutoUpdate ? o.matrixWorld.elements.slice() : null };
      o._cbzSt = R; PG.wait.push(R); return false;
    }
    if (q.page) { if (same(q, o, g)) { const P = q.page; if (P.no === V.frame || !linked(P.mesh)) { q.ok = false; return false; } q.seen = P.want = V.frame; q.ok = !q.old && o.matrixAutoUpdate === false && o.matrixWorldNeedsUpdate === false; return true; } leave(q); return false; }
    if (q.again && V.frame > q.again) o._cbzSt = undefined;
    return false;
  }
  function same(q, o, g) {
    const m = o.material;
    if (q.old || m !== q.m || g !== q.g || o.receiveShadow !== q.recv || m.version !== q.mv || g.attributes.position !== q.P || q.P.version !== q.pv || g.index !== q.X0) return false;
    const c = m.color;
    if (c.r !== q.r || c.g !== q.gr || c.b !== q.bl || m.transparent || m.opacity !== 1) return false;
    if (!q.kind.own) {
      const ei = m.emissiveIntensity;
      if (ei || q.er || q.eg || q.eb) {
        const em = m.emissive;
        if (em.r * ei !== q.er || em.g * ei !== q.eg || em.b * ei !== q.eb) return false;
      }
    }
    const e = o.matrixWorld.elements, W = q.W;
    if (o.matrixAutoUpdate === false && o.matrixWorldNeedsUpdate === false) {
      return W[12] === e[12] && W[13] === e[13] && W[14] === e[14] && W[0] === e[0] && W[5] === e[5] && W[10] === e[10];
    }
    for (let i = 0; i < 16; i++) if (W[i] !== e[i]) return false;
    return true;
  }
  function leave(q, quiet) {
    q.ok = false; q.p = null;
    const P = q.page; if (!P) return; q.page = null; P.parts.delete(q); PG.parts--; if (q.have) P.dirty = true;
    P.csig = null; holeIn(P, q.at, q.n); const L = q.g._cbzStands, i = L ? L.indexOf(q) : -1; if (i >= 0) L.splice(i, 1);
    const o = q.o; if (o._cbzOnStand === q) o._cbzOnStand = null; if (o._cbzSt === q) { if (quiet) o._cbzSt = undefined; else { o._cbzStN = (o._cbzStN || 0) + 1; o._cbzSt = o._cbzStN > 2 ? null : { again: V.frame + AGAIN }; } }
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
  /* AND WHOEVER WAS LEFT OUT ALL THE SAME GIVES THE PLACE BACK. three stamps what it could not draw (_cbzOut: a program that is with
     the driver again, after a change of light; corners that are gone). The ones he stands for draw themselves from the next picture
     on, until his program is asked for anew and linked, and a while longer each time it happens. */
  function linked(mesh) {
    if (mesh._cbzLinkedF === V.frame && mesh._cbzOut === mesh._cbzOutWas) return mesh._cbzLinked;
    if (mesh._cbzOut !== undefined && mesh._cbzOut !== mesh._cbzOutWas) { mesh._cbzOutWas = mesh._cbzOut; mesh._cbzLinked = false; mesh._cbzTicket = undefined; mesh._cbzOutN = Math.min(8, (mesh._cbzOutN || 0) + 1); mesh._cbzTry = V.frame + 4 * (1 << mesh._cbzOutN); }
    mesh._cbzLinkedF = V.frame;
    if (mesh._cbzTry > V.frame) return false;
    if (mesh._cbzLinked) return true; if (!CBZ.programTicket) return (mesh._cbzLinked = true); const t = mesh._cbzTicket !== undefined ? mesh._cbzTicket : (mesh._cbzTicket = CBZ.programTicket(mesh)); return (mesh._cbzLinked = !CBZ.programLinked || CBZ.programLinked(t));
  }
  function placeFor(key, n, kind, m0) {
    let L = PG.by.get(key); if (!L) PG.by.set(key, L = []);
    for (const P of L) {
      for (let i = 0; i < P.holes.length; i++) if (P.holes[i][1] >= n) { const at = P.holes[i][0]; if (P.holes[i][1] === n) P.holes.splice(i, 1); else { P.holes[i][0] += n; P.holes[i][1] -= n; } return [P, at]; }
      if (P.end + n <= PAGE_MAX) { const at = P.end; if (P.end + n > P.cap) growPage(P, P.end + n); P.end += n; return [P, at]; }
    }
    const g = new THREE.BufferGeometry(), m = kind.mat(m0), mesh = new THREE.Mesh(g, m), P = { key: key, kind: kind, mesh: mesh, g: g, cap: 0, end: n, holes: [], parts: new Set(), i: null, k: 0, epoch: -1, dirty: false, fat: 0, box: new THREE.Box3(), last: V.frame };
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = P.box; mesh.name = "what stands still";      // (its box is kept as things join: whoever goes through the scene must not measure corners that are on the card alone)
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = CBZ.noRay; mesh.castShadow = false; mesh.receiveShadow = key.charAt(key.length - 1) === "s"; mesh.userData.packPage = P; mesh.userData.dynamic = true;
    growPage(P, n); L.push(P); PG.all.push(P); CBZ.scene.add(mesh); return [P, 0];
  }
  /* A SHEET LIES ON THE CARD AND NOWHERE ELSE. Its corners were kept here as well, a megabyte and a half a sheet, only to be written on
     when something joined and sent; between that they were packed, and in a street that is arriving they were opened and packed
     again all the while (seven of them open in Frontier, 24 Dec 2026). What joins is written straight into its place; a sheet that
     has grown too small is copied into a larger one by the card itself. */
  function growPage(P, n) {
    // (by a quarter, not to twice the size: a third of every phone's sheets was room nobody had asked for, 6 MB in a street)
    const cap = Math.min(PAGE_MAX, Math.max(n, CBZ.deviceClass === "phone" ? Math.ceil(P.cap * 1.25 / 1024) * 1024 || 2048 : P.cap * 2 || 16384)), g = P.g, K = cardList(), gl = SH.gl, C = self.__cbzCard, cg = C && C.g, co = C && C.o; if (C) { C.g = g; C.o = null; }
    const put = (k, T, z, norm) => {
      // (three registers it with one number, then its room is asked for by size: noughts are not sent only to be written over)
      const bytes = cap * z * T.BYTES_PER_ELEMENT, was = g.attributes[k], a = stays(new THREE.BufferAttribute(none(T), z, norm));
      a.count = cap;
      K.update(a, gl.ARRAY_BUFFER);
      const data = K.get(a);
      gl.bindBuffer(gl.ARRAY_BUFFER, data.buffer); gl.bufferData(gl.ARRAY_BUFFER, bytes, a.usage);
      if (C && C.resize) C.resize(data, bytes); else data.size = bytes;
      a.array = none(T); a._cbzBuf = data.buffer;
      if (was && P.cap && K.get(was)) { gl.bindBuffer(gl.COPY_READ_BUFFER, K.get(was).buffer); gl.bindBuffer(gl.COPY_WRITE_BUFFER, a._cbzBuf); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, P.cap * z * T.BYTES_PER_ELEMENT); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); freeGL(was); }
      g.setAttribute(k, a);
    };
    try { put("position", Float32Array, 3, false); put("normal", Int8Array, 4, true); put("color", Uint16Array, 4, true); for (const a of P.kind.attrs) put(a[0], Float32Array, a[1], false); P.cap = cap; } finally { if (C) { C.g = cg; C.o = co; } }
  }
  // d (n numbers of it) into its place in the sheet, from corner `at` on
  function writePage(a, at, d, n) { const gl = SH.gl; gl.bindBuffer(gl.COPY_WRITE_BUFFER, a._cbzBuf); gl.bufferSubData(gl.COPY_WRITE_BUFFER, at * a.itemSize * d.BYTES_PER_ELEMENT, d.length === n ? d : d.subarray(0, n)); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); S.bytes += n * d.BYTES_PER_ELEMENT; }
  // are its corners where they were put? (nobody takes them, core/heldpack.js _cbzSheet. Should they be gone, all on it draw themselves and join again)
  function pageThere(P) { const K = cardList(), G = P.g.attributes; for (const k in G) { const d = K && K.get(G[k]); if (!d || d.buffer !== G[k]._cbzBuf) { P.parts.forEach((q) => leave(q, true)); P.cap = P.end = 0; P.holes.length = 0; return false; } } return true; }
  const _n3 = new THREE.Matrix3(), unit = (a, arr) => !a.normalized ? 1 : arr instanceof Int16Array ? 1 / 32767 : arr instanceof Uint16Array ? 1 / 65535 : arr instanceof Int8Array ? 1 / 127 : arr instanceof Uint8Array ? 1 / 255 : 1;
  const RX = []; for (let i = 0; i <= ANY; i++) RX.push([]);
  function take(R) {
    const o = R.o, g = R.g, m = o.material, A = g.attributes, e = o.matrixWorld.elements, n = A.position.count, nt = Math.floor((R.x ? R.x.length : n) / 3);
    if (n > PAGE_MAX) { o._cbzSt = null; return; }
    const kind = kindOfMat(m), own = !!kind.own;      // (own: the sheet wears a twin of this very material, its colour and all)
    const box = new Float32Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]), P3 = pad("worldPosition", Float32Array, n * 3), zp = A.position.itemSize, up = unit(A.position, R.p);
    for (let i = 0; i < n; i++) {
      const x = R.p[i * zp] * up, y = R.p[i * zp + 1] * up, z = R.p[i * zp + 2] * up;
      for (let k = 0; k < 3; k++) { const v = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k]; P3[i * 3 + k] = v; if (v < box[k]) box[k] = v; if (v > box[3 + k]) box[3 + k] = v; }
    }
    if (!(box[3] >= box[0])) { o._cbzSt = null; return; }
    const cx = (box[0] + box[3]) / 2, cy = (box[1] + box[4]) / 2, cz = (box[2] + box[5]) / 2, S0 = placeFor(Math.floor(cx / PAGE) + "," + Math.floor(cz / PAGE) + kind.key + (o.receiveShadow ? "s" : ""), n, kind, m), P = S0[0], at = S0[1], G = P.g.attributes;
    writePage(G.position, at, P3, n * 3);
    _n3.getNormalMatrix(o.matrixWorld); const N = _n3.elements, zn = A.normal.itemSize, dn = pad("pn", Int8Array, n * 4), zc = R.c ? A.color.itemSize : 0, uc = R.c ? unit(A.color, R.c) : 1, dc = pad("pc", Uint16Array, n * 4), cr = own ? 1 : m.color.r, cg = own ? 1 : m.color.g, cb = own ? 1 : m.color.b, w16 = (v) => v <= 0 ? 0 : v >= 1 ? 65535 : Math.round(v * 65535);
    for (let i = 0, t = 0; i < n; i++, t += 4) {
      const x = R.n[i * zn], y = R.n[i * zn + 1], z = R.n[i * zn + 2], a = N[0] * x + N[3] * y + N[6] * z, b = N[1] * x + N[4] * y + N[7] * z, c = N[2] * x + N[5] * y + N[8] * z, l = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
      dn[t] = Math.round(a * l); dn[t + 1] = Math.round(b * l); dn[t + 2] = Math.round(c * l); dn[t + 3] = 0;
      if (R.c) { dc[t] = w16(R.c[i * zc] * uc * cr); dc[t + 1] = w16(R.c[i * zc + 1] * uc * cg); dc[t + 2] = w16(R.c[i * zc + 2] * uc * cb); } else { dc[t] = w16(cr); dc[t + 1] = w16(cg); dc[t + 2] = w16(cb); }
      dc[t + 3] = 65535;
    }
    for (let k = 0, w = kind.attrs; k < w.length; k++) { const A1 = G[w[k][0]], z = w[k][1], d = pad("pa", Float32Array, n * z), one = [0, 0, 0, 0]; for (let i = 0; i < n; i++) { kind.put(one, o, R.p[i * zp] * up, R.p[i * zp + 1] * up, R.p[i * zp + 2] * up, k); for (let c = 0; c < z; c++) d[i * z + c] = one[c]; } writePage(A1, at, d, n * z); }
    writePage(G.normal, at, dn, n * 4); writePage(G.color, at, dc, n * 4);
    // its triangles by the way they face; a mirrored one turned the right way round
    const flip = o.matrixWorld.determinant() < 0;
    for (let t = 0; t < nt; t++) { let a = R.x ? R.x[t * 3] : t * 3, b = R.x ? R.x[t * 3 + 1] : t * 3 + 1, c = R.x ? R.x[t * 3 + 2] : t * 3 + 2; if (flip) { const s = b; b = c; c = s; } RX[faces(P3, a * 3, b * 3, c * 3)].push(at + a, at + b, at + c); }
    const X = new PAGE_IDX(nt * 3), run = new Uint32Array(ANY + 2); let w = 0; for (let k = 0; k <= ANY; k++) { X.set(RX[k], w); w += RX[k].length; run[k + 1] = w; RX[k].length = 0; }
    const q = { o: o, g: g, m: m, recv: o.receiveShadow, mv: m.version, P: A.position, pv: A.position.version, X0: g.index, kind: kind, own: own, r: m.color.r, gr: m.color.g, bl: m.color.b, er: own ? 0 : m.emissive.r * m.emissiveIntensity, eg: own ? 0 : m.emissive.g * m.emissiveIntensity, eb: own ? 0 : m.emissive.b * m.emissiveIntensity, ei: m.emissiveIntensity || 0, W: e.slice(), page: P, p: P, at: at, n: n, X: X, run: run, box: box, x: cx, y: cy, z: cz, rad: Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / 2, have: 0, need: 0, seen: V.frame - 1, ep: -1, old: false, ok: false };      // (seen: not in this picture yet, he may just have been hidden)
    o._cbzSt = q; o._cbzOnStand = q; P.parts.add(q); P.box.expandByPoint(_v.set(box[0], box[1], box[2])).expandByPoint(_v.set(box[3], box[4], box[5])); PG.parts++; P.dirty = true;
    if (!g._cbzStands) { g._cbzStands = []; g.addEventListener("dispose", function () { for (const p of g._cbzStands.slice()) { p.old = true; leave(p, true); } }); }
    g._cbzStands.push(q);
  }
  /* WHAT IS ABOUT TO COME INTO VIEW JOINS BEFORE IT DOES (core/heldpack.js, ahead): a small thing its sheet, a pool's shape the list.
     True: it needs nothing of its own on the card. */
  const SOON = [];
  function soonOne(o) {
    const g = o.geometry; if (!g || !wanted()) return false;
    if (o.isInstancedMesh) { if (!LETS() || !g.attributes.normal || listOf(o, o._cbzPk || (o._cbzLk || (o._cbzLk = {}))) === null) return false; const n = (g.index ? g.index.count : g.attributes.position.count) / 3; if (n > (o.userData.pedPool ? PED_MAX : SHAPE_MAX)) return false; SOON.push(o); return true; }
    if (!STAND() || !mayStand(o, g)) return false; if (o._cbzSt === undefined) standing(o, g); return true;
  }
  function takeSoon(until) {
    const n = SOON.length; for (let i = 0; i < n && SOON.length && performance.now() < until; i++) {
      const o = SOON.shift(); if (!o.parent) continue; const s = shapeOf(o.geometry, o.material, true, o.userData.pedPool); if (s === undefined && ((o._cbzLw = (o._cbzLw || 0) + 1) < 60)) SOON.push(o);
    }
  }
  function takeOn() {
    if (SOON.length) takeSoon(performance.now() + 1.5);
    if (!PG.wait.length || !cardList()) return; const t0 = performance.now(), until = t0 + (PG.wait.length > 60 ? 3 : 1.2);
    let i = 0; const later = [], first = []; while (i < PG.wait.length && first.length < 200 && performance.now() < until) {
      const R = PG.wait[i++], o = R.o; if (o._cbzSt !== R) continue;
      if (R.cut !== R.g._cbzCut) { o._cbzSt = undefined; continue; }      // (a hole was cut into it since)
      if (R.W) { if (!sameM(R.W, o.matrixWorld.elements)) { o._cbzSt = null; continue; } if (V.frame < R.calm && o.parent) { later.push(R); continue; } }      // (he may be going to move)
      if (!o.parent || o.geometry !== R.g || !mayStand(o, R.g)) { o._cbzSt = o.parent ? null : undefined; continue; }
      const A = R.g.attributes, C = o.material.vertexColors ? A.color : null, all = [A.position, A.normal, C, R.g.index]; let here = true; for (const a of all) if (!want(a)) here = false;
      if (!here && ++R.tries < 90) { first.push(R); continue; }      // (asked for: the first again in the next picture)
      R.p = forShape(A.position, 0); R.n = forShape(A.normal, 1); R.c = forShape(C, 3); R.x = forShape(R.g.index, 2);
      if (!R.p || !R.n || R.g.index && !R.x || C && !R.c) o._cbzSt = { again: V.frame + 1800 };      // (the card alone has it: later, perhaps)
      else try { take(R); } catch (e) { o._cbzSt = null; odd(o, "not on the sheet, " + (e && e.message)); }
      giveBack(R.p); giveBack(R.n); giveBack(R.c); giveBack(R.x);
    }
    PG.wait.splice(0, i, ...first); for (const R of later) PG.wait.push(R); S.buildMs += performance.now() - t0;
  }
  // (seen() goes by the distance and the fog of whoever was asked last: a number on a door has seventy metres. A sheet, a list
  // and the ground have neither)
  function anyway() { V.limit = V.flim = 1e9; }
  // which of its sides, if any (64: it is drawn; the six ways)
  function sides(q, wide) {
    const M = wide ? SLACK_M : HOLD_M, dx = q.x - V.x, dy = q.y - V.y, dz = q.z - V.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - q.rad;
    if (d > 8) {
      const f = dx * V.fx + dy * V.fy + dz * V.fz; if (f - q.rad > V.fog + (wide ? 8 : 0) || q.rad * 2 * V.ph < TUNE.small * d * (wide ? 0.85 : 1)) return 0;
      if (V.oc !== null && d > 18 && hidBox(V.oc, q.box, 0, wide)) return 0;
    }
    const b = q.box; return 64 | (V.x > b[0] - M ? 1 : 0) | (V.x < b[3] + M ? 2 : 0) | (V.y > b[1] - M ? 4 : 0) | (V.y < b[4] + M ? 8 : 0) | (V.z > b[2] - M ? 16 : 0) | (V.z < b[5] + M ? 32 : 0);
  }
  // when everything has been asked and nothing is drawn yet: the index of each sheet in the lens
  function sheets() {
    if (!V.on) return; anyway();
    for (const P of PG.all) {
      if (P.last !== V.frame) continue;
      let re = P.dirty || lost(P.i), need = 0; const fresh = P.epoch !== V.epoch; P.epoch = V.epoch;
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
    P.parts.forEach((q) => { q.have = q.seen === V.frame || (ask5(q.x, q.y, q.z, q.rad, 1e6), seen(true, false)) && stands(q.o) && same(q, q.o, q.o.geometry) ? sides(q, true) : 0; if (q.have) n += q.X.length; });
    P.k = 0; if (!n) return;
    const out = room(P, "i", n, 1, PAGE_IDX, THREE.BufferAttribute, true), d = out.array; let w = 0; out._cbzSheet = true;      // (no array here once the card has it, so it stays there: core/heldpack.js)
    P.parts.forEach((q) => {
      if (!q.have) return; const W = SHOWS[q.have & 63], R = q.run;
      for (let k = 0; k <= ANY; k++) { if (!(W >> k & 1)) continue; const a = R[k]; while (k < ANY && W >> (k + 1) & 1) k++; const b = R[k + 1]; if (b > a) { if (b - a > 48) d.set(q.X.subarray(a, b), w); else for (let e = a, t = w; e < b; e++, t++) d[t] = q.X[e]; w += b - a; } }
    });
    if (P.g.index !== out) P.g.index = out; P.k = w; if (w) sent(out, w); else if (out._cbzRoom === ON_CARD) out.array = none(out.array.constructor);
  }
  // (whoever has left the scene, or was not seen for a minute and a half, gives his place back)
  function tidy() {
    // (the lists a mesh is divided with grow to the longest there ever was, and are idle once the streets stand)
    if (!job && rA.length > 4096 && V.frame - jobAt > 600) { rA = new Uint32Array(4096); rN = new Uint32Array(4096); rC = new Uint32Array(4096); }
    // (the tables a new shape or a new street is written out in grow to the largest ever and are idle once it stands)
    for (const k in PADS) if (V.frame - PAD_AT[k] > 600) { delete PADS[k]; delete PAD_AT[k]; }
    for (let i = PG.all.length - 1; i >= 0; i--) {
      const P = PG.all[i]; P.parts.forEach((q) => { if (V.frame - q.seen > FORGET || !inScene(q.o)) leave(q, true); });
      if (P.parts.size) continue;
      for (const k in P.g.attributes) freeGL(P.g.attributes[k]); if (P.i) freeGL(P.i); if (P.s) freeGL(P.s); P.g.dispose(); if (P.mesh.parent) P.mesh.parent.remove(P.mesh); PG.all.splice(i, 1); const L = PG.by.get(P.key); L.splice(L.indexOf(P), 1); if (!L.length) PG.by.delete(P.key);
    }
  }
  // core/batch.js cuts a hole into a merged wall, or a house out of a street: the corners here are no longer his
  // (and the corners somebody holds while he waits for his place are as old: he asks again. A door's flat panel, taken out of the
  // wall while the wall waited, came back with it and stood in the open doorway)
  CBZ.standChanged = function (g) { if (!g) return; g._cbzCut = (g._cbzCut || 0) + 1; const L = g._cbzStands; if (L) for (const q of L) { q.old = true; q.ok = false; } };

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
     (It was off in 61: people who walk stood there paler than they are, a red shirt pink, until a list carried the word of their
     material: oddField, words, above. Looked at again close, by day and night: looks/r113/tone1.jpg.) */
  // Smaller packets improve rejection on curved limbs.
  /* A CORNER LIES THERE ONCE. Every triangle had its three corners written out, 96 bytes a triangle, so those 12 MiB were 131,000
     triangles: thirty dressed people. Seventy-five are half a million, and three quarters of their parts were drawn one by one
     behind a full table, 400 draws and 900 KB of corners and places a picture (people-weight, 1 Jan 2027, counted over a stand-in card). A shape is
     its packets now, 24 numbers of sixteen bits each that say which corner, and after them its corners (shapeOf: one texel, or two).
     Sixteen smooth triangles share nine corners: a sixth of the room.
       LCELL  what room is given out in, six texels
       LMAX   how many cells at the most, 24 MiB: as many as a row can name. What finds no room is drawn from buffers of its own, and
              those are three times the size: the table grows by need (table, below), it is no saving to stop it */
  const LET = CBZ.deviceClass === "phone" ? 8 : 16, LV = LET * 3, LW = 1536, LROWS = 128, LCELL = 6, LMAX = 262144, SHAPE_MAX = 3000, PED_MAX = 12000;      // (a person's chest or coat close by is four to six thousand triangles, and every one of them was a draw of its own)
  const LT = { tex: { value: null }, rows: 0, n: 0, by: new WeakMap(), sets: new Map(), used: [], id: 0, lets: 0, all: [], holes: [], ms: 0, msAt: -1 };
  const LOOK_L = { position: 1, normal: 1, color: 1, uv: 1, bodyFx: 1 };
  const woven = (m, A) => !!m.specularMap && m.isMeshLambertMaterial === true && !m.alphaMap && !!A.hatFab && !!A.hatSm;      // (a hat's cloth and seams: entities/headwear.js installFabric)
  const soft = (m) => !!(m && m.defines && m.defines.CBZ_SOFT !== undefined);        // (it dissolves before its distance ends, core/sight.js: on a list the row says where that is)
  // the name of the list it belongs to, or null
  function listOf(im, rec) {
    const m = im.material;
    if (!m || m.isMaterial !== true) return null;
    const g = im.geometry, mv = m.version, dr = g.drawRange;
    if (rec._lk !== undefined && rec._lkM === m && rec._lkMV === mv && rec._lkG === g) {
      if (rec._lkPerm) return null;
      const at = m._alphaTest;
      if (at !== undefined &&
          rec._lkMap === m.map &&
          rec._lkA === at &&
          rec._lkS === m.side &&
          rec._lkT === m.transparent &&
          rec._lkO === m.opacity &&
          rec._lkDW === m.depthWrite &&
          rec._lkV === m.visible &&
          rec._lkC === m.vertexColors &&
          rec._lkF === m.fog &&
          rec._lkRO === im.renderOrder &&
          rec._lkL === im.layers.mask &&
          rec._lkBR === im.onBeforeRender &&
          rec._lkDRS === dr.start &&
          rec._lkDRC === dr.count) {
        return rec._lk;
      }
    }
    const atVal = m._alphaTest !== undefined ? m._alphaTest : m.alphaTest;
    rec._lk = null; rec._lkPerm = false;
    rec._lkM = m; rec._lkMV = mv; rec._lkG = g; rec._lkMap = m.map;
    rec._lkA = atVal; rec._lkS = m.side; rec._lkT = m.transparent; rec._lkO = m.opacity;
    rec._lkDW = m.depthWrite; rec._lkV = m.visible; rec._lkC = m.vertexColors; rec._lkF = m.fog;
    rec._lkRO = im.renderOrder; rec._lkL = im.layers.mask; rec._lkBR = im.onBeforeRender;
    rec._lkDRS = dr.start; rec._lkDRC = dr.count;
    // (what people wear shines too, a badge, a holster, a helmet: a list for each shine)
    const isLam = !!m.isMeshLambertMaterial, isBas = !!m.isMeshBasicMaterial, ped = im.userData.pedPool === true, shine = !ped ? "" : m.isMeshPhongMaterial ? "P" + m.specular.getHex() + "," + m.shininess : m.type === "MeshStandardMaterial" ? "M" + m.roughness + "," + m.metalness + (m.envMap ? m.envMap.uuid + m.envMapIntensity : "") : "";
    if (!isLam && !isBas && !shine) { rec._lkPerm = true; return null; }
    const A = g.attributes;
    if (im.morphTexture || g._cbzHalf || !A.normal || (g.morphAttributes.position && g.morphAttributes.position.length)) { rec._lkPerm = true; return null; }
    if (im.renderOrder || im.layers.mask !== 1 || im.onBeforeRender !== NOOP || dr.start || dr.count !== Infinity) return null;
    if (m.transparent || m.opacity !== 1 || m.side === 1 || m.polygonOffset || !m.fog || m.flatShading || m.wireframe || !m.depthTest || !m.depthWrite || !m.colorWrite || !m.visible || m.stencilWrite || m.blending !== 1 || !m.toneMapped || m.alphaHash || m.alphaToCoverage && !m._cbzHair || m.clippingPlanes || m.dithering) return null;
    const own = OWN.call(m, "onBeforeCompile") || OWN.call(m, "customProgramCacheKey"), pin = A.pinUv, hat = ped && !m.map && woven(m, A);
    const page = own && pin && pin.isInstancedBufferAttribute && !!m.map && OWN.call(m, "customProgramCacheKey") && m.customProgramCacheKey() === "pedinst-page";
    if (page && !isLam) { rec._lkPerm = true; return null; }
    if (own && !page) { if (m.map || !pin || !pin.isInstancedBufferAttribute) rec._lkPerm = true; return null; }
    if (!page && (atVal > 0 || m.map)) return null;
    for (let i = 1; i < PICS.length; i++) if (m[PICS[i]] && !(shine && PICS[i] === "envMap") && !(hat && PICS[i] === "specularMap")) return null;
    for (const k in A) if (!LOOK_L[k] && !(k === "pinUv" && page) && !(hat && (k === "hatFab" || k === "hatSm"))) { rec._lkPerm = true; return null; }
    const w = words(m);
    if (w > 3 || w === 2 || (w && isBas) || (w > 1 && !isLam)) { rec._lkPerm = true; return null; }
    if (oddField(m)) return null;
    return (rec._lk = shine + (soft(m) ? "S" : "") + (m.side === 2 ? "2" : "1") + (m.shadowSide === null ? "" : "b" + m.shadowSide) + (w ? (w === 3 ? "H" : "L") : "") + (page ? "p" + m.map.uuid + "|" + atVal : "") + (hat ? "h" + m.specularMap.uuid : ""));
  }
  /* A PICTURE THAT IS NEW TO THE CARD GOES THERE WHOLE. Three makes room for it and then sends the ranges that were named, if any
     were: when the table had grown and another shape joined it in the same picture, that one was all the card got, and every
     older shape was gone. Ranges are named only once the card has it (onUpdate), and no more after it was taken away.
     What nobody has drawn for half a minute gives its place to the next. */
  const LROOM = CBZ.deviceClass === "phone" ? 256 : 1024;      // rows of it from the first (6 MB phone / 24 MB desktop): it grew by doubling, in the middle of play, and each time went up whole
  /* THE TABLE LIES ON THE CARD AND NOWHERE ELSE: it was kept here as well, twelve megabytes, only to be sent again when it grew. A new
     shape is written straight into its rows; a table that is too small is copied into a larger one by the card. */
  function table(r, old, rows) {
    const R = CBZ.renderer, gl = SH.gl, T = new THREE.DataTexture(null, LW, r, THREE.RGBAIntegerFormat, THREE.UnsignedIntType); T.magFilter = T.minFilter = THREE.NearestFilter; T.generateMipmaps = false; T.name = "shapes";
    T.source.dataReady = false; T.onUpdate = function () { T._cbzUp = true; }; T.addEventListener("dispose", function () { T._cbzUp = false; }); T.needsUpdate = true; R.initTexture(T);
    const h = old && R.properties.get(old).__webglTexture; if (h) {
      const was = (R.getRenderTarget && R.getRenderTarget() === null) ? null : gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, h, 0);
      R.state.bindTexture(gl.TEXTURE_2D, R.properties.get(T).__webglTexture); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, LW, rows); R.state.unbindTexture(); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.deleteFramebuffer(fb);
    }
    return T;
  }
  // the numbers of k cells into their rows, from cell `at` on
  function writeShape(at, k, d) {
    const R = CBZ.renderer, gl = SH.gl, h = R.properties.get(LT.tex.value).__webglTexture, st = R.state, a0 = at * LCELL, e = (at + k) * LCELL; if (!h) return false;
    st.bindTexture(gl.TEXTURE_2D, h); st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (let a = a0; a < e;) { const x = a % LW, y = Math.floor(a / LW), all = x === 0 && e - a >= LW, w = all ? LW : Math.min(LW - x, e - a), H = all ? Math.floor((e - a) / LW) : 1; gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, H, gl.RGBA_INTEGER, gl.UNSIGNED_INT, d.subarray((a - a0) * 4, (a - a0 + w * H) * 4)); a += w * H; }
    st.unbindTexture(); S.bytes += k * LCELL * 16; return true;
  }
  /* WHO IS NOT DRAWN ANY MORE GIVES HIS PLACE BACK. The table used to be thrown away whole when it was full, and in the next picture
     every shape in sight was written again and the whole of it sent: 236 ms and 94 (Juniper, 24 Dec 2026). */
  function letsFree(at) {
    const old = at || (LT.n > LROOM * LW / LCELL * 0.7 ? 480 : 1800);      // (nearly full: sooner, or it doubles for two towns at once)
    let n = 0; for (const s of LT.all) { if (V.frame - s.seen <= old) { LT.all[n++] = s; continue; } s.dead = true; const i = s.L.indexOf(s); if (i >= 0) s.L.splice(i, 1); LT.holes.push([s.at, s.c]); }
    if (n === LT.all.length) return; LT.all.length = n; const H = LT.holes.sort((a, b) => a[0] - b[0]); let w = 0;
    for (let i = 1; i < H.length; i++) if (H[w][0] + H[w][1] === H[i][0]) H[w][1] += H[i][1]; else H[++w] = H[i];
    H.length = w + 1; if (H[w][0] + H[w][1] === LT.n) LT.n = H.pop()[0];
  }
  function letsAt(k, reserve) {
    const holes = LT.holes;
    for (let i = 0; i < holes.length; i++) {
      const hole = holes[i];
      if (hole[1] < k) continue;
      const start = hole[0];
      if (reserve) {
        if (hole[1] === k) holes.splice(i, 1);
        else { hole[0] += k; hole[1] -= k; }
      }
      return start;
    }
    if (LT.n + k > LMAX) return -1;
    const start = LT.n;
    if (reserve) LT.n += k;
    return start;
  }
  // Check before decoding, reserve only once the inputs are ready. A
  // pending worker request must never split a free slot or grow the table.
  function roomForShape(k) {
    const at = letsAt(k, false);
    if ((at < 0 || (LT.rows && (at + k) * LCELL > LT.rows * LW)) &&
        V.frame - (LT.freeAt ?? -99) > 60) {
      LT.freeAt = V.frame;
      letsFree(120);
      return letsAt(k, false) >= 0;
    }
    return at >= 0;
  }
  // it lies packed (core/heldpack.js), and opening it takes a while: another thread does it (want: is it to be had now?)
  // Both table and page uploads consume their inputs synchronously.
  function forShape(a, slot) {
    return asleep(a) && !a._cbzCuts && CBZ.held?.borrow ? CBZ.held.borrow(a, slot) : held(a);
  }
  const giveBack = (a) => { if (a && CBZ.held && CBZ.held.back) CBZ.held.back(a); };      // (nothing, unless it was opened for him who borrowed it alone)
  const asleep = (a) => !!(a && a._cbzZ && !(a._cbzPkIndex && !a._cbzHeld));
  const want = (a) => !a || !asleep(a) || !CBZ.held || !CBZ.held.want || CBZ.held.want(a);
  // The crowd list fetches a transform, a vertex and clothing data for every
  // triangle corner. Bin the *actual winding* of opaque body triangles once,
  // while the packet table is being written. Keep the source geometry, UVs,
  // physics, and the order of the corners within a triangle intact.
  // tri: three corners each, put in order here; floats: where the corners are.
  const facesOn = () => CBZ.deviceClass === "phone" && CBZ.CONFIG?.DRAW_PACK_FACING !== false;
  function facePackets(tri, floats, count) {
    // Six cube faces, four by four cells each. Thin and degenerate faces go
    // in a separate cell, never culled. Scratch is shared by all shapes.
    const cells = pad("cell", Uint8Array, count), bins = pad("bins", Uint16Array, 97);
    const planes = pad("planes", Float32Array, count * 4), tmp = pad("corners", Uint32Array, count * 3);
    bins.fill(0, 0, 97);
    for (let i = 0; i < count; i++) {
      const o = tri[i*3] * 3, q = tri[i*3+1] * 3, r = tri[i*3+2] * 3, x = floats[o], y = floats[o+1], z = floats[o+2];
      const ax = floats[q]-x, ay = floats[q+1]-y, az = floats[q+2]-z;
      const bx = floats[r]-x, by = floats[r+1]-y, bz = floats[r+2]-z;
      const nx = ay*bz-az*by, ny = az*bx-ax*bz, nz = ax*by-ay*bx;
      const a = Math.abs(nx), b = Math.abs(ny), c = Math.abs(nz), m = Math.max(a,b,c);
      let id = 96;
      const k = i * 4;
      if (m > 0 && m > 0.00001 * Math.sqrt(ax*ax+ay*ay+az*az+bx*bx+by*by+bz*bz)) {
        const u = m === a ? ny : nx, v = m === a || m === b ? nz : ny;
        const axis = m === a ? (nx > 0 ? 0 : 1) : m === b ? (ny > 0 ? 2 : 3) : (nz > 0 ? 4 : 5);
        id = 16*axis + 4*Math.min(3, (2+2*u/m)|0) + Math.min(3, (2+2*v/m)|0);
        planes[k] = nx/m; planes[k+1] = ny/m; planes[k+2] = nz/m;
        planes[k+3] = -(nx*x+ny*y+nz*z)/m;
      } else {
        planes[k] = planes[k+1] = planes[k+2] = 0; planes[k+3] = Infinity;
      }
      cells[i] = id; bins[id]++;
    }
    let sum = 0;
    for (let i = 0; i < 97; i++) { const n = bins[i]; bins[i] = sum; sum += n; }
    // Min/max plane coefficients bound every triangle in a packet. A camera
    // that fails the upper bound is behind every face, even in perspective.
    const bounds = new Float32Array(Math.ceil(count / LET) * 7);
    // Destinations are visited in source order. The first lane in a packet
    // can be filled last, so initialise each union before scattering.
    for (let j = 0; j < bounds.length; j += 7) {
      bounds[j] = bounds[j+2] = bounds[j+4] = Infinity;
      bounds[j+1] = bounds[j+3] = bounds[j+5] = bounds[j+6] = -Infinity;
    }
    for (let i = 0; i < count; i++) {
      const dst = bins[cells[i]]++, o = ((dst / LET)|0) * 7, h = i * 4;
      for (let j = 0; j < 3; j++) tmp[dst*3+j] = tri[i*3+j];
      for (let j = 0; j < 3; j++) {
        const l = o + j*2, f = planes[h+j];
        bounds[l] = Math.min(bounds[l], f); bounds[l+1] = Math.max(bounds[l+1], f);
      }
      bounds[o+6] = Math.max(bounds[o+6], planes[h+3]);
    }
    tri.set(tmp.subarray(0, count*3));
    return bounds;
  }

  // Use the eye in the part's space, not the head's rotation or its lighting
  // normals. The inverse handles non-uniformly scaled clothes and limbs.
  function facingPackets(s, d, o, e, w, row, eye) {
    const a = d[o], b = d[o+1], c = d[o+2], f = d[o+4], g = d[o+5], h = d[o+6];
    const l = d[o+8], m = d[o+9], n = d[o+10];
    const i0 = g*n-h*m, i1 = h*l-f*n, i2 = f*m-g*l, det = a*i0+b*i1+c*i2;
    const X = eye.x-d[o+3], Y = eye.y-d[o+7], Z = eye.z-d[o+11];
    if (!(det > 1e-10) || X*X+Y*Y+Z*Z < 4) {
      for (let i = 0; i < s.k; i++) { e[w++] = i; e[w++] = row; }
      return w;
    }
    const x = (X*i0+Y*(c*m-b*n)+Z*(b*h-c*g))/det;
    const y = (X*i1+Y*(a*n-c*l)+Z*(c*f-a*h))/det;
    const z = (X*i2+Y*(b*l-a*m)+Z*(a*g-b*f))/det;
    const ix = x > 0 ? 1 : 0, iy = y > 0 ? 3 : 2, iz = z > 0 ? 5 : 4;
    const edge = -0.003 - 0.02*Math.sqrt(x*x+y*y+z*z), p = s.faces;
    for (let j = 0, k = 0; j < s.k; j++, k += 7) {
      if (x*p[k+ix]+y*p[k+iy]+z*p[k+iz]+p[k+6] < edge) continue;
      e[w++] = j; e[w++] = row;
    }
    return w;
  }
  /* where its shape lies among the shapes; undefined: not now, null: never.
       at, c   its first cell, and how many: first its packets, then its corners
       k       its packets
       size    how its corners are written, as the card is told (r4.w of its row): 1 if in two texels, and how far it reaches
     A corner that is plain white (whoever takes his colour from his row: all of a body and its clothes) is one texel: where it is, in
     32,768ths of the first power of two the shape stays under (a chest: 0.04 mm), which way it looks, folded into an eight-sided
     square, what the look reads of it (world/materials.js bodyFx; none: 255), its place on a picture (two of sixteen bits, -0.5 to
     1.5; wide: it has some beyond that, and joins nobody who wears one). One that has a colour of its own is two: where it is in
     floats, its normal in three bytes, those same two, its colour in three of sixteen bits. A hat's is three: how much of each weave it
     is and how it stands to a seam as well, and its place on the weave in floats, which goes round sixty times. Hair lies on its
     picture from -8 to 8. */
  const OCT = [0, 0];
  function octOf(x, y, z) {
    const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; if (z < 0) { const q = x; x = (1 - Math.abs(y)) * (q < 0 ? -1 : 1); y = (1 - Math.abs(q)) * (y < 0 ? -1 : 1); }
    OCT[0] = (x + 1) * 127.5; OCT[1] = (y + 1) * 127.5; return l;
  }
  // (of the four that lie round it the one that looks most nearly the same way)
  function oct16(x, y, z) {
    octOf(x, y, z); const u0 = Math.floor(OCT[0]), v0 = Math.floor(OCT[1]); let best = -9, r = 0;
    for (let i = 0; i < 4; i++) {
      const u = Math.min(255, u0 + (i & 1)), v = Math.min(255, v0 + (i >> 1)); let a = u / 127.5 - 1, b = v / 127.5 - 1; const c = 1 - Math.abs(a) - Math.abs(b), t = Math.max(-c, 0); a += a < 0 ? t : -t; b += b < 0 ? t : -t;
      const d = (a * x + b * y + c * z) / Math.sqrt(a * a + b * b + c * c); if (d > best) { best = d; r = u | v << 8; }
    }
    return r;
  }
  function shapeOf(g, m, ahead, ped) {
    const A = g.attributes, P = A.position, X = g.index, C = m.vertexColors && A.color && !A.color._cbzWhite && A.color || null, U = A.uv || null, F = A.bodyFx || null, hair = m._cbzHair === true, hat = woven(m, A), drawn = !!m.map || hair; let L = LT.by.get(P), s = null; if (!L) LT.by.set(P, L = []);
    for (let i = 0; i < L.length; i++) { const q = L[i]; if (q.X === X && q.U === U && q.F === F && q.hair === hair && q.hat === hat && (q.C === C || q.white && C && /~tint/.test(g.name || ""))) { if (q.pv !== P.version) return null; if (q.at < 0) { s = q; break; } q.seen = V.frame; return q.no || q.wide && drawn ? null : q; } }
    const nt = (X ? X.count : P.count) / 3 | 0, nc = nt * 3;
    if (!s) { s = { X: X, C: C, U: U, F: F, hair: hair, hat: hat, pv: P.version, at: -1, k: Math.ceil(nt / LET), c: 0, size: 0, white: true, no: false, wide: false }; if (nt > (ped ? PED_MAX : SHAPE_MAX) || nt < 1) { s.no = true; s.at = 0; L.push(s); return null; } }
    if (!SH.gl || !cardList() || !CBZ.renderer.initTexture) return undefined;      // (there is no card yet)
    /* THREE MILLISECONDS OF NEW SHAPES A PICTURE. A town that comes into view has hundreds; who waits is drawn as himself. */
    if (LT.msAt !== V.frame) { LT.msAt = V.frame; LT.ms = 0; } if (LT.ms > 3 && !CBZ.cardUp) return undefined;
    // (c: it was written out before, and there was no room: it is not opened again until there is)
    if (!roomForShape(s.c || Math.ceil((s.k * LV / 8 + Math.min(P.count, nc) * 0.5) / LCELL))) { S.tableMiss++; return null; }
    if (ahead) {
      let all = true;
      for (const a of hat ? [P, A.normal, X, C, U, F, A.hatFab, A.hatSm] : [P, A.normal, X, C, U, F]) if (!want(a)) all = false;
      if (!all) return undefined;
    }
    const t0 = performance.now();
    const p = forShape(P,0), n = forShape(A.normal,1), x = forShape(X,2);
    const c = forShape(C,3), u = forShape(U,4), f = forShape(F,5), wv = hat ? held(A.hatFab) : null, sm = hat ? held(A.hatSm) : null;
    if (!p || !n || X && !x || C && !c || U && !u || F && !f || hat && (!wv || !sm || !u)) return undefined;
    const up = unit(P, p), un = unit(A.normal, n), zp = P.itemSize, zn = A.normal.itemSize, uc = C ? unit(C, c) : 1, zc = C ? C.itemSize : 3, uu = U ? unit(U, u) : 1, zu = U ? U.itemSize : 2, uf = F ? unit(F, f) * 255 : 1, zf = F ? F.itemSize : 4, b8 = (v) => Math.max(0, Math.min(255, Math.round((v + 1) * 127.5))), b16 = (v) => Math.max(0, Math.min(65535, Math.round(v * 65535))), by = (v) => Math.max(0, Math.min(255, Math.round(v * uf))), u0 = hair ? 8 : 0.5, u1 = hair ? 16 : 2, at = (v) => { v = (v + u0) / u1; if (!(v >= 0 && v <= 1)) s.wide = true; return b16(v); };
    let most = 0; s.white = true; for (let i = 0; i < nc; i++) { const v = x ? x[i] : i, q = v * zp, w = v * zc; most = Math.max(most, Math.abs(p[q]), Math.abs(p[q + 1]), Math.abs(p[q + 2])); if (C && (c[w] * uc < 0.999 || c[w + 1] * uc < 0.999 || c[w + 2] * uc < 0.999)) s.white = false; } most *= up;
    let ex = -7; while (ex < 9 && !(most <= 2 ** ex * 32767 / 32768)) ex++;
    const one = s.white && ex < 9 && !hat, Z = one ? 4 : hat ? 12 : 8, vs = Math.ceil(s.k * LV / 2 / Z), step = 32768 / 2 ** ex, b15 = (v) => Math.round(v * up * step) + 32768;      // (vs: where its corners begin, counted in corners)
    const d = pad("sh", Uint32Array, (vs + Math.min(P.count, nc) + 3) * Z + LCELL * 4), df = new Float32Array(d.buffer), tri = pad("tri", Uint32Array, nc), got = pad("got", Uint32Array, P.count), same = x ? null : pad("same", Uint32Array, 32768), pos = pad("pos", Float32Array, (vs + Math.min(P.count, nc) + 1) * 3); let nv = 0, o = vs * Z;
    got.fill(0, 0, P.count); if (same) same.fill(0);
    for (let i = 0; i < nc; i++) {
      const v = x ? x[i] : i; if (got[v]) { tri[i] = vs + got[v] - 1; continue; }
      const a = v * zp, b = v * zn, w = (vs + nv) * 3; pos[w] = p[a] * up; pos[w + 1] = p[a + 1] * up; pos[w + 2] = p[a + 2] * up;
      const fx = F && zf > 3 ? by(f[v * zf]) | by(f[v * zf + 1]) << 8 | by(f[v * zf + 2]) << 16 | by(f[v * zf + 3]) << 24 : 255 << 24, uv = U && !hat ? at(u[v * zu] * uu) | at(u[v * zu + 1] * uu) << 16 : 0;
      if (one) { d[o] = b15(p[a]) | b15(p[a + 1]) << 16; d[o + 1] = b15(p[a + 2]) | oct16(n[b], n[b + 1], n[b + 2]) << 16; d[o + 2] = fx; d[o + 3] = uv; }
      else {
        const e = v * zc; df[o] = pos[w]; df[o + 1] = pos[w + 1]; df[o + 2] = pos[w + 2]; d[o + 3] = b8(n[b] * un) | b8(n[b + 1] * un) << 8 | b8(n[b + 2] * un) << 16; d[o + 4] = fx; d[o + 5] = uv;
        d[o + 6] = C ? b16(c[e] * uc) | b16(c[e + 1] * uc) << 16 : 0xffffffff; d[o + 7] = C ? b16(c[e + 2] * uc) : 65535;
        if (hat) { const q = v * 4; df[o + 5] = u[v * zu] * uu; df[o + 11] = u[v * zu + 1] * uu; d[o + 8] = wv[q] | wv[q + 1] << 8 | wv[q + 2] << 16 | wv[q + 3] << 24; d[o + 9] = sm[q] & 65535 | sm[q + 1] << 16; d[o + 10] = sm[q + 2] & 65535 | sm[q + 3] << 16; }
      }
      // (cut without an index, every triangle on its own: a corner that is there already, number for number, is that corner)
      if (same) {
        let h = 0; for (let j = 0; j < Z; j++) h = Math.imul(h ^ d[o + j], 0x9E3779B1) ^ h >>> 15; h = (h ^ h >>> 13) & 32767;
        for (; same[h]; h = h + 1 & 32767) { const q = (vs + same[h] - 1) * Z; let j = 0; while (j < Z && d[q + j] === d[o + j]) j++; if (j === Z) break; }
        if (same[h]) { tri[i] = vs + same[h] - 1; continue; } same[h] = nv + 1;
      }
      got[v] = ++nv; tri[i] = vs + nv - 1; o += Z;
    }
    if (!s.c) { s.L = L; L.push(s); } s.c = Math.ceil((vs + nv) * Z / 4 / LCELL); s.size = one ? ex + 7 << 1 : 1;
    s.at = roomForShape(s.c) ? letsAt(s.c, true) : -1; if (s.at < 0) { S.tableMiss++; return null; }
    s.seen = V.frame; LT.all.push(s); const need = Math.ceil(LT.n * LCELL / LW), T0 = LT.tex.value;
    if (need > LT.rows) {
      const r = Math.max(LROOM, Math.ceil(need / 64) * 64); const T1 = table(r, T0, LT.rows); LT.rows = r; LT.tex.value = T1; if (T0) T0.dispose();
    }
    if (ped && m.side === THREE.FrontSide && nt >= LET * 2 && facesOn()) s.faces = facePackets(tri, pos, nt);
    d.fill(0, 0, vs * Z); d.fill(0, o, s.c * LCELL * 4); for (let i = 0, e = s.k * LV; i < e; i++) d[i >> 1] |= (i < nc ? tri[i] : vs) << (i & 1) * 16;      // (the rest of the last packet: triangles of no size)
    writeShape(s.at, s.c, d); if (ped && CBZ.putAway) CBZ.putAway(g);      // (the card has all of it in the table: its arrays need not stand open)
    giveBack(p); giveBack(n); giveBack(x); giveBack(c); giveBack(u); giveBack(f);
    LT.ms += performance.now() - t0; return s.wide && drawn ? null : s;
  }
  const LET_PARS = "attribute float aV;\nattribute vec2 aLet;\nuniform highp usampler2D uShapes;\nuniform highp sampler2D uRows;\n";
  /* r4.w of its row, a whole number: bit 0 it is Basic, bit 1 its corners are two texels, bits 2 to 5 how far it reaches (two to
     that less 7), from 6 on the cell it begins at. Then which corner: the packets' numbers, two in each of a texel's four.
       lv where it is, ln which way it looks, lf the look's four, lu its place on a picture, lc its colour */
  const LET_GET = "int lk = int( aLet.x + 0.5 ) * " + LV + " + int( aV + 0.5 ), lr = int( aLet.y + 0.5 ); ivec2 lq = ivec2( ( lr % " + LROWS + " ) * 6, lr / " + LROWS + " );\n" +
    "vec4 r4 = texelFetch( uRows, lq + ivec2( 4, 0 ), 0 ); int lw = int( r4.w + 0.5 ), l = ( lw >> 6 ) * " + LCELL + ", lt = l + ( lk >> 3 ); bool lb = ( lw & 2 ) != 0;\n" +
    "uvec4 li = texelFetch( uShapes, ivec2( lt % " + LW + ", lt / " + LW + " ), 0 ); uint lh = ( lk & 4 ) == 0 ? ( ( lk & 2 ) == 0 ? li.x : li.y ) : ( ( lk & 2 ) == 0 ? li.z : li.w );\n" +
    "#ifdef CBZ_LETS_HAT\nconst int lstep = 3;\n#else\nint lstep = lb ? 2 : 1;\n#endif\nlt = l + int( ( lk & 1 ) == 0 ? lh & 65535u : lh >> 16 ) * lstep; ivec2 lp = ivec2( lt % " + LW + ", lt / " + LW + " );\n" +
    "uvec4 l0 = texelFetch( uShapes, lp, 0 ); uvec2 lz = l0.zw; vec3 lv, ln, lc = vec3( 1.0 );\n" +
    "if ( lb ) { uvec4 l1 = texelFetch( uShapes, lp + ivec2( 1, 0 ), 0 ); lz = l1.xy; lv = uintBitsToFloat( l0.xyz ); ln = vec3( float( l0.w & 255u ), float( ( l0.w >> 8 ) & 255u ), float( ( l0.w >> 16 ) & 255u ) ) / 127.5 - 1.0; lc = vec3( float( l1.z & 65535u ), float( l1.z >> 16 ), float( l1.w & 65535u ) ) / 65535.0; }\n" +
    "else { lv = ( vec3( float( l0.x & 65535u ), float( l0.x >> 16 ), float( l0.y & 65535u ) ) - 32768.0 ) * uintBitsToFloat( uint( ( ( lw >> 2 ) & 15 ) + 105 ) << 23 );\n" +
    "ln.xy = vec2( float( ( l0.y >> 16 ) & 255u ), float( l0.y >> 24 ) ) / 127.5 - 1.0; ln.z = 1.0 - abs( ln.x ) - abs( ln.y ); float le = max( - ln.z, 0.0 ); ln.x += ln.x < 0.0 ? le : - le; ln.y += ln.y < 0.0 ? le : - le; ln = normalize( ln ); }\n" +
    "vec4 lf = vec4( float( lz.x & 255u ), float( ( lz.x >> 8 ) & 255u ), float( ( lz.x >> 16 ) & 255u ), float( lz.x >> 24 ) ) / 255.0; vec2 lu = vec2( float( lz.y & 65535u ), float( lz.y >> 16 ) )\n#ifdef CBZ_HAIR\n / 4095.9375 - 8.0;\n#else\n / 32767.5 - 0.5;\n#endif\n" +
    "vec4 r0 = texelFetch( uRows, lq, 0 ), r1 = texelFetch( uRows, lq + ivec2( 1, 0 ), 0 ), r2 = texelFetch( uRows, lq + ivec2( 2, 0 ), 0 );\n";
  const LET_COLOR = "vec4 r3 = texelFetch( uRows, lq + ivec2( 3, 0 ), 0 ); vTint = r3.rgb * lc; vGlow = r4.rgb * mix( vec3( 1.0 ), lc, float( lw & 1 ) );\n";
  const LET_LOOK = () => "#ifdef CBZ_LOOK\n{\n" +
    (CBZ.lookVertex ? CBZ.lookVertex("lf", "vec3 cbzS = vec3( length( vec3( r0.x, r1.x, r2.x ) ), length( vec3( r0.y, r1.y, r2.y ) ), length( vec3( r0.z, r1.z, r2.z ) ) );\n", "lv",
      "ln", (t) => "mat3( modelViewMatrix ) * vec3( dot( r0.xyz, " + t + " ), dot( r1.xyz, " + t + " ), dot( r2.xyz, " + t + " ) )", "lu") : "") + "}\n#endif\n";
  const LET_NORMAL = "vec3 la = vec3( r0.x, r1.x, r2.x ), ld = vec3( r0.y, r1.y, r2.y ), lg = vec3( r0.z, r1.z, r2.z );\n" +
    "vec3 lm = ln / vec3( dot( la, la ), dot( ld, ld ), dot( lg, lg ) ); vec3 objectNormal = la * lm.x + ld * lm.y + lg * lm.z;\n";
  const LET_POS = "vec3 transformed = vec3( dot( r0, vec4( lv, 1.0 ) ), dot( r1, vec4( lv, 1.0 ) ), dot( r2, vec4( lv, 1.0 ) ) );\n";
  const WARM_MAP = new THREE.Texture(); WARM_MAP.colorSpace = THREE.SRGBColorSpace;
  function letMesh(m0, rows, cast, recv) {
    const page = m0.map || null, m = new THREE[m0.isMeshPhongMaterial || m0.type === "MeshStandardMaterial" ? m0.type : "MeshLambertMaterial"]({ side: m0.side, shadowSide: m0.shadowSide == null ? null : m0.shadowSide, map: page, alphaTest: page ? m0.alphaTest : 0 });
    m.name = "many shapes"; m._shared = true; m.userData.cbzInstanceBounded = "in its box";
    if (m.isMeshPhongMaterial) { m.specular.copy(m0.specular); m.shininess = m0.shininess; } else if (m.isMeshStandardMaterial) { m.roughness = m0.roughness; m.metalness = m0.metalness; m.envMap = m0.envMap; m.envMapIntensity = m0.envMapIntensity; m.envMapRotation.copy(m0.envMapRotation); }
    const w = words(m0), sf = soft(m0);
    if (m0.specularMap) { m.specularMap = m0.specularMap; m.defines = Object.assign({}, m.defines, { CBZ_LETS_HAT: "" }); }
    if (sf) m.defines = Object.assign({}, m.defines, { CBZ_SOFT: "", CBZ_SOFT_OWN: "" });
    if (w) {
      m.defines = Object.assign({}, m.defines, m0.defines); m._cbzLook = true;
      if (w > 1) {
        m._cbzHair = m.alphaToCoverage = true;
        // The packer-sheets descriptors below have no render hook. They too
        // get a real draw during warmup, so retain Three's default callback.
        if (typeof m0.onBeforeRender === "function") m.onBeforeRender = m0.onBeforeRender;
      }
    }
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uShapes = LT.tex; sh.uniforms.uRows = rows;
      sh.vertexShader = LET_PARS + "varying vec3 vTint, vGlow;\n" + sh.vertexShader
        .replace("#include <uv_vertex>", LET_GET + LET_COLOR + "#include <uv_vertex>\n#ifdef CBZ_LETS_HAT\nuvec4 l2 = texelFetch( uShapes, lp + ivec2( 2, 0 ), 0 ); vSpecularMapUv = ( specularMapTransform * vec3( uintBitsToFloat( uvec2( lz.y, l2.w ) ), 1.0 ) ).xy;\n#endif\n#ifdef USE_MAP\n{ vec4 r5 = texelFetch( uRows, lq + ivec2( 5, 0 ), 0 ); vMapUv = ( mapTransform * vec3( lu, 1.0 ) ).xy * r5.zw + r5.xy; }\n#endif")
        .replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef CBZ_LETS_HAT\nvHatFab = vec4( float( l2.x & 255u ), float( ( l2.x >> 8 ) & 255u ), float( ( l2.x >> 16 ) & 255u ), 255.0 - float( l2.x >> 24 ) ) / 255.0; { ivec2 lq2 = ivec2( l2.yz ); vHatSm = vec4( float( ( lq2.x << 16 ) >> 16 ), float( lq2.x >> 16 ), float( ( lq2.y << 16 ) >> 16 ), float( lq2.y >> 16 ) ) * 0.01; }\n#endif\n" + LET_LOOK())      // (asked when it is built: world/materials.js comes after this file)
       
        .replace("#include <beginnormal_vertex>", LET_NORMAL).replace("#include <begin_vertex>", LET_POS);
      if (sf) sh.vertexShader = sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n" + CBZ.softGlsl("vec3( r0.w, r1.w, r2.w )", "r3.w"));
      sh.fragmentShader = "varying vec3 vTint, vGlow;\n" + sh.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb *= vTint;\n#include <color_fragment>").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;");
    };
    m.customProgramCacheKey = function () { return "cbz-lets-5" + (sf ? "s" : ""); };
    const g = new THREE.InstancedBufferGeometry(), v = new Float32Array(LV); for (let i = 0; i < LV; i++) v[i] = i;
    g.setAttribute("aV", new THREE.BufferAttribute(v, 1)); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(LV * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(LV * 4), 4, true)); g.instanceCount = 0;      // (nobody reads it; but three draws a thing without normals in facets, and so everything round out of a list was)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
    const mesh = new THREE.Mesh(g, m); mesh.name = "many shapes"; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.raycast = CBZ.noRay; mesh.castShadow = false; mesh.receiveShadow = recv; mesh.userData.dynamic = true;
    if (cast) { const q = new THREE.MeshDepthMaterial({ side: m0.side }); if (m0.specularMap) q.defines = { CBZ_LETS_HAT: "" }; q.onBeforeCompile = function (sh) { sh.uniforms.uShapes = LT.tex; sh.uniforms.uRows = rows; sh.vertexShader = LET_PARS + sh.vertexShader.replace("#include <uv_vertex>", LET_GET + "#include <uv_vertex>").replace("#include <begin_vertex>", LET_POS); }; q.customProgramCacheKey = function () { return "cbz-lets-depth-4"; }; mesh.customDepthMaterial = q; }
    return mesh;
  }
  function letSet(rec, key, im, moving) {
    const cast = V.sun && im.castShadow, recv = V.sun && im.receiveShadow, was = rec.zs;
    if (was && was.key === key && was.moving === moving && was.cast === cast && was.recv === recv && LT.sets.get(was.name) === was) return was;      // (as in the last picture)
    const name = key + (moving ? "m" : "s") + (cast ? "c" : "") + (recv ? "r" : ""); let Z = LT.sets.get(name); if (Z) return (rec.zs = Z);
    const rows = { value: null }, mesh = letMesh(im.material, rows, cast, recv), g = mesh.geometry;
    rec.zs = Z = { name: name, key: key, moving: moving, recv: recv, mesh: mesh, g: g, rows: rows, d: null, h: 0, a: null, cast: cast, born: V.frame, sig: 0, list: [], n: 0, used: V.frame }; mesh.userData.packLets = Z; LT.sets.set(name, Z); CBZ.scene.add(mesh); return Z;
  }
  // (a list that is new in this picture was not there when three went through the scene: he draws himself once more)
  function ready(Z) { if (Z.mesh.parent !== CBZ.scene) { CBZ.scene.add(Z.mesh); Z.born = V.frame; } Z.used = V.frame; return Z.born < V.frame && Z.no !== V.frame && linked(Z.mesh); }      // (nor one that was passed over in this picture as idle)
  function letPicks(rec) { const on = rec.C.on, of = rec.of, N = rec.n; if (!rec.pk || rec.pk.length < rec.want) rec.pk = new Uint32Array(Math.ceil(rec.want * 1.4) + 8); let w = 0; for (let i = 0; i < N; i++) { const c = of[i]; if (c >= 0 && on[c]) rec.pk[w++] = i; } rec.k = w; rec.lv = ++LT.id; }
  function onList(im, rec, Z, s) { rec.ls = s; im.geometry._cbzListed = true; Z.used = V.frame; if (Z.at !== V.frame) { Z.at = V.frame; Z.n = 0; } rec.Z = Z; Z.list[Z.n++] = im; Z.list[Z.n++] = rec; }      // (its length is set in lists, below)
  // when everything has been asked: the lists of this picture
  function lists() {
    LT.lets = S.backFaces = S.crowdFaces = 0;
    LT.sets.forEach((Z) => {
      // An inactive batch is reusable, its previous meshes are not. Release
      // them on the very first missed view instead of holding them for 3600 frames.
      const L = Z.at === V.frame ? Z.list : null, g = Z.g; if (L && L.length !== Z.n) L.length = Z.n;
      if (!L || !L.length) { Z.list.length = Z.n = 0; g.instanceCount = 0; Z.sig = -1; Z.live = undefined; return; }
      const cull = !Z.cast && Z.mesh.material.side === THREE.FrontSide && V.cam.isPerspectiveCamera && facesOn();
      let cameraDependent = false;
      let sig = L.length, ni = 0, nl = 0; for (let i = 0; i < L.length; i += 2) { const r = L[i + 1], m = L[i].material, k = m.isMeshBasicMaterial ? 0 : m.emissiveIntensity; sig = (Math.imul(sig, 31) + ((CBZ.endOf ? CBZ.endOf(L[i]) : 0) * 256 | 0) + r.lv * 7 + r.k + r.ls.at * 3 + (m.color.r * 5 + m.color.g * 7 + m.color.b * 11 + (k ? (m.emissive.r * 13 + m.emissive.g * 17 + m.emissive.b * 19) * k : 0)) * 65536) | 0; ni += r.k; nl += r.k * r.ls.k;
        if (L[i].userData.pedPool) { S.crowdFaces += r.k * r.ls.k * LET; if (cull && r.ls.faces) cameraDependent = true; } }
      if (Z.a) { const a = onCard(g, "aLet"); if (a !== Z.a) { Z.a = a; Z.sig = -1; } }
      if (sig === Z.sig && Z.live !== undefined && cameraDependent === Z.facing && (!cameraDependent || (V.x === Z.ex && V.y === Z.ey && V.z === Z.ez))) {
        g.instanceCount = Z.live; LT.lets += Z.live; S.backFaces += (nl-Z.live)*LET;
        return;
      }
      Z.sig = sig; Z.facing = cameraDependent; Z.ex = V.x; Z.ey = V.y; Z.ez = V.z;
      Z.ni = ni;
      let newTex = false, minRow = Z.h, maxRow = -1;
      // (by a quarter more than is wanted, and given back when for ten seconds not half of it was: an arena's seats left six megabytes behind)
      const need = Math.ceil(ni / LROWS); if (!(V.frame - Z.mostAt < 600)) { Z.much = Z.most * 2 < Z.h && need * 2 < Z.h && Z.h > 8; Z.most = need; Z.mostAt = V.frame; } else if (need > Z.most) Z.most = need;
      if (!Z.d || Z.h < need || Z.much) { Z.much = false; const h = Z.d ? Math.max(4, Math.ceil(need * 1.25)) : Math.max(2, need); Z.h = h; Z.d = new Float32Array(LROWS * 6 * h * 4); const T = new THREE.DataTexture(Z.d, LROWS * 6, h, THREE.RGBAFormat, THREE.FloatType); T.magFilter = T.minFilter = THREE.NearestFilter; T.generateMipmaps = false; T._cbzUp = false; T.onUpdate = function () { T._cbzUp = true; }; T.addEventListener("dispose", function () { T._cbzUp = false; }); if (Z.rows.value) Z.rows.value.dispose(); Z.rows.value = T; newTex = true; }
      if (!Z.a || Z.a.count < nl) { const a = new THREE.InstancedBufferAttribute(new Uint16Array(Math.max(256, Math.ceil(nl * 1.4)) * 2), 2); stays(a); if (Z.a) freeGL(Z.a); Z.a = a; g.setAttribute("aLet", a); g._maxInstanceCount = undefined; }      // (three remembers how many there were room for)
      const d = Z.d, e = Z.a.array; let r = 0, w = 0;
      for (let i = 0; i < L.length; i += 2) {
        const im = L[i], rec = L[i + 1], s = rec.ls, a = im.instanceMatrix.array, m = im.material, c = im.instanceColor, ca = c && c.array, cs = c ? c.itemSize : 0, cu = c ? unit(c, ca) : 1, end = CBZ.endOf ? CBZ.endOf(im) : 0, basic = m.isMeshBasicMaterial, W = isPlain(im.matrixWorld) ? null : im.matrixWorld, pin = im.geometry.attributes.pinUv, pa = pin ? pin.array : null;
        const ei = basic ? 1 : m.emissive ? m.emissiveIntensity : 0, ec = basic ? m.color : m.emissive;
        for (let j = 0; j < rec.k; j++, r++) {
          const q = rec.pk[j] * 16, o = r * 24; let M = a, z = q; if (W) { _m4.fromArray(a, q).premultiply(W); M = _m4.elements; z = 0; }
          const u = rec.pk[j] * cs, cr = ca ? ca[u] * cu : 1, cg = ca ? ca[u + 1] * cu : 1, cb = ca ? ca[u + 2] * cu : 1, on = basic ? 0 : 1;
          const r12 = m.color.r * cr * on, r13 = m.color.g * cg * on, r14 = m.color.b * cb * on;
          const r16 = ec ? ec.r * ei * (basic ? cr : 1) : 0, r17 = ec ? ec.g * ei * (basic ? cg : 1) : 0, r18 = ec ? ec.b * ei * (basic ? cb : 1) : 0, r19 = s.at * 64 + s.size * 2 + (basic ? 1 : 0);
          if (!newTex) {
            const p0 = d[o], p1 = d[o + 1], p2 = d[o + 2], p3 = d[o + 3], p4 = d[o + 4], p5 = d[o + 5], p6 = d[o + 6], p7 = d[o + 7], p8 = d[o + 8], p9 = d[o + 9], p10 = d[o + 10], p11 = d[o + 11];
            const p12 = d[o + 12], p13 = d[o + 13], p14 = d[o + 14], p15 = d[o + 15], p16 = d[o + 16], p17 = d[o + 17], p18 = d[o + 18], p19 = d[o + 19];
            d[o] = M[z]; d[o + 1] = M[z + 4]; d[o + 2] = M[z + 8]; d[o + 3] = M[z + 12]; d[o + 4] = M[z + 1]; d[o + 5] = M[z + 5]; d[o + 6] = M[z + 9]; d[o + 7] = M[z + 13]; d[o + 8] = M[z + 2]; d[o + 9] = M[z + 6]; d[o + 10] = M[z + 10]; d[o + 11] = M[z + 14];
            d[o + 12] = r12; d[o + 13] = r13; d[o + 14] = r14; d[o + 15] = end;
            d[o + 16] = r16; d[o + 17] = r17; d[o + 18] = r18; d[o + 19] = r19;
            let changed = d[o] !== p0 || d[o + 1] !== p1 || d[o + 2] !== p2 || d[o + 3] !== p3 || d[o + 4] !== p4 || d[o + 5] !== p5 || d[o + 6] !== p6 || d[o + 7] !== p7 || d[o + 8] !== p8 || d[o + 9] !== p9 || d[o + 10] !== p10 || d[o + 11] !== p11 || d[o + 12] !== p12 || d[o + 13] !== p13 || d[o + 14] !== p14 || d[o + 15] !== p15 || d[o + 16] !== p16 || d[o + 17] !== p17 || d[o + 18] !== p18 || d[o + 19] !== p19;
            if (pa) { const t = rec.pk[j] * 4, p20 = d[o + 20], p21 = d[o + 21], p22 = d[o + 22], p23 = d[o + 23]; d[o + 20] = pa[t]; d[o + 21] = pa[t + 1]; d[o + 22] = pa[t + 2]; d[o + 23] = pa[t + 3]; if (d[o + 20] !== p20 || d[o + 21] !== p21 || d[o + 22] !== p22 || d[o + 23] !== p23) changed = true; }
            if (changed) { const ry = (r / LROWS) | 0; if (ry < minRow) minRow = ry; if (ry > maxRow) maxRow = ry; }
          } else {
            d[o] = M[z]; d[o + 1] = M[z + 4]; d[o + 2] = M[z + 8]; d[o + 3] = M[z + 12]; d[o + 4] = M[z + 1]; d[o + 5] = M[z + 5]; d[o + 6] = M[z + 9]; d[o + 7] = M[z + 13]; d[o + 8] = M[z + 2]; d[o + 9] = M[z + 6]; d[o + 10] = M[z + 10]; d[o + 11] = M[z + 14];
            d[o + 12] = r12; d[o + 13] = r13; d[o + 14] = r14; d[o + 15] = end;
            d[o + 16] = r16; d[o + 17] = r17; d[o + 18] = r18; d[o + 19] = r19;
            if (pa) { const t = rec.pk[j] * 4; d[o + 20] = pa[t]; d[o + 21] = pa[t + 1]; d[o + 22] = pa[t + 2]; d[o + 23] = pa[t + 3]; }
          }
          if (cameraDependent && s.faces && im.userData.pedPool) w = facingPackets(s, d, o, e, w, r, V);
          else for (let k = 0; k < s.k; k++) { e[w++] = k; e[w++] = r; }
        }
      }
      g.instanceCount = Z.live = w / 2; LT.lets += Z.live; S.backFaces += (nl-Z.live)*LET;
      /* TO THE CARD NOW. Three sends a geometry's corners while it asks the scene, which is over (an index and a picture it sends
         at the draw). Left to three the new list came one picture late, over rows that were already the new ones; and one
         that had outgrown its buffer had none at all, and its people were gone for that picture (Lock & Load, 23 Dec). */
      let rowBytes = 0; const rowDirty = newTex || maxRow >= minRow;
      if (newTex) {
        Z.rows.value.needsUpdate = true; rowBytes = Z.d.byteLength;
      } else if (maxRow >= minRow) {
        const R = CBZ.renderer, gl = SH.gl, T = Z.rows.value, h = T._cbzUp === true && R && R.properties && R.properties.get(T).__webglTexture;
        if (h) {
          const st = R.state, span = maxRow - minRow + 1, rowFloats = LROWS * 24;
          st.bindTexture(gl.TEXTURE_2D, h);
          st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          st.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          st.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, minRow, LROWS * 6, span, gl.RGBA, gl.FLOAT, d.subarray(minRow * rowFloats, (maxRow + 1) * rowFloats));
          st.unbindTexture();
          rowBytes = span * rowFloats * 4;
        } else {
          T._cbzUp = false; T.needsUpdate = true; rowBytes = Z.d.byteLength;
        }
      }
      Z.a.clearUpdateRanges(); Z.a.addUpdateRange(0, w); Z.a.needsUpdate = true;
      const K = cardList(), C = self.__cbzCard, cg = C && C.g, co = C && C.o; if (C) { C.g = g; C.o = Z.mesh; } K.update(Z.a, SH.gl.ARRAY_BUFFER); if (Z.a._cbzBuf === null) { const b = K.get(Z.a); Z.a._cbzBuf = b ? b.buffer : null; } if (C) { C.g = cg; C.o = co; }
      S.bytes += rowBytes + w * 2; S.repacks += rowDirty ? 2 : 1;
    });
  }
  function listsCast(was, parts) {
    LT.sets.forEach((Z) => { if (!Z.cast || Z.at !== V.frame) return; for (let i = 0; i < Z.list.length; i += 2) if (Z.list[i].castShadow) { Z.list[i].castShadow = false; parts.push(Z.list[i]); } Z.mesh.castShadow = true; });
  }
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "packer-sheets", order: 3, upload: false, ready: function () { return wanted(); }, make: function () {
    const a = (n) => new THREE.BufferAttribute(new Float32Array(3 * n), n), L = [];
    for (const k of [PLAIN, GLOW].concat(CBZ.roofDeckMaterial && CBZ.roofDeckMaterial().userData.stand || [])) { const g = new THREE.BufferGeometry(); g.setAttribute("position", a(3)); g.setAttribute("normal", a(4)); g.setAttribute("color", a(4)); for (const q of k.attrs) g.setAttribute(q[0], a(q[1])); const sm = new THREE.Mesh(g, k.mat()); L.push(sm); const smr = new THREE.Mesh(g, k.mat()); smr.receiveShadow = true; L.push(smr); }
    const bxBase = CBZ.cmat ? CBZ.cmat(0xffffff) : new THREE.MeshLambertMaterial({ color: 0xffffff });
    for (const [sg, smat, col] of [
      [CBZ.shape.box(), CBZ.shape.mat(bxBase, false), true],
      [CBZ.shape.pane(), CBZ.shape.paneMat(bxBase), false],
      [CBZ.shape.tube(), CBZ.shape.mat(bxBase, true), true],
    ]) {
      const sim = new THREE.InstancedMesh(sg, smat, 1);
      if (col) sim.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
      sim.count = 0; sim.castShadow = true; sim.receiveShadow = true;
      L.push(sim);
    }
    if (!letsOn()) return L;
    const K = { CBZ_LOOK: "" }, H = { CBZ_LOOK: "", CBZ_HAIR: "" };
    for (const m of [{ side: 0 }, { side: 2 }, { side: 0, defines: { CBZ_SOFT: "" } }, { side: 0, map: WARM_MAP, alphaTest: 0.5 }, { side: 0, defines: K }, { side: 2, defines: K }, { side: 2, shadowSide: 1, defines: H }, { side: 0, map: WARM_MAP, alphaTest: 0.5, defines: K }, { side: 0, map: WARM_MAP, defines: K }, { side: 0, specularMap: WARM_MAP, defines: K }, Object.assign(new THREE.MeshPhongMaterial(), { side: 0 })]) {
      const like = m.isMaterial ? m : Object.assign({ map: null, alphaTest: 0 }, m); L.push(letMesh(like, { value: null }, false, false));
      const lm = letMesh(like, { value: null }, true, true);
      lm.castShadow = true;
      L.push(lm);
    }
    return L;
  } });
  function letsTidy() { letsFree(); LT.sets.forEach((Z, k) => { if (V.frame - Z.used < 3600) return; if (Z.mesh.parent) Z.mesh.parent.remove(Z.mesh); if (Z.a) freeGL(Z.a); if (Z.rows.value) Z.rows.value.dispose(); Z.g.dispose(); Z.mesh.material.dispose(); if (Z.mesh.customDepthMaterial) Z.mesh.customDepthMaterial.dispose(); LT.sets.delete(k); }); }

  /* ---- THE COUNTRY GROUND, IN ONE DRAW ---------------------------------------
     A square grid of land kilometres wide (city/continent.js: 320 cells a side, 36 tiles over one set of corners) was a dozen
     draws and 26,000 triangles in a street, most of them two pixels wide and a tenth of one high. In the packer's own picture
     one mesh stands for the tiles, over the same corners. It is picked by blocks of 8 by 8 cells: none that is out of the lens
     or behind houses, and a block a way off that is flat and of one colour, or thinner on the screen than a pixel and a half
     whatever is on it, is laid in four triangles. An edge it shares with a finer block keeps all its corners, so no crack opens.
     Another camera has the tiles, as ever.  CBZ.landPick(group of tiles) */
  CBZ.landPick = function (group) {
    const T = group && group.children.filter((m) => m.isMesh && m.userData.underlay && m.geometry.index); if (!T || T.length < 2 || !(phone() || CBZ.CONFIG.DRAW_PACK_LAND === true) || CBZ.CONFIG.DRAW_PACK_LAND === false) return null;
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
    const mesh = new THREE.Mesh(g, T[0].material); mesh.name = "continent-underlay-one"; mesh.frustumCulled = false; mesh.receiveShadow = T[0].receiveShadow; mesh.renderOrder = T[0].renderOrder; mesh.matrixAutoUpdate = false; mesh.raycast = CBZ.noRay;
    const st = new Uint8Array(nb), have = new Uint8Array(nb), rec = { i: null, k: 0, new: false }, half = cx * B / 2, halfz = cz * B / 2, R = Math.hypot(half, halfz), box = new Float32Array(6); let ep = -1, fat = 0, need = 0;
    // 0: not to be seen, 1: every cell, 2: in four
    function look(wide) {
      anyway();
      const e = mesh.matrixWorld.elements, ph = V.ph, oc = V.oc; let n = 0;
      for (let b = 0, o = 0; b < nb; b++, o += 8) {
        const x = F[o + 6] + e[12], z = F[o + 7] + e[14], dx = x - V.x, dz = z - V.z, f0 = Math.sqrt(dx * dx + dz * dz), d = Math.max(1, f0 - R), lo = F[o] + e[13], hi = F[o + 1] + e[13], was = have[b] === 2 ? 1.2 : 1;
        const flat = whole[b] === 2 && d > 250 && F[o + 4] * ph / d < 0.4 * was && (F[o + 4] < 0.03 && F[o + 5] < 0.03 || B * cx * Math.min(1, Math.abs(V.y - (lo + hi) / 2) / d + Math.abs(dx) / f0 * F[o + 2] + Math.abs(dz) / f0 * F[o + 3]) * ph / d < 1.5 * was);
        let s = flat ? 2 : 1; st[b] = whole[b] === 2 ? s | 4 : whole[b] ? 1 | 4 : 0; if (!whole[b]) continue;
        const y = (lo + hi) / 2, r = Math.sqrt(R * R + (hi - lo) * (hi - lo) / 4);
        AT[0] = x; AT[1] = y; AT[2] = z; AT[3] = wide ? r + d * 0.07 : r + HOLD_M; AT[4] = 1e6;
        if (!seen(wide, false)) { st[b] &= 3; continue; }
        if (oc !== null && d > 18) { box[0] = x - half; box[1] = lo; box[2] = z - halfz; box[3] = x + half; box[4] = hi; box[5] = z + halfz; if (oc.box(box, 0, wide)) { st[b] &= 3; continue; } }
        n += s === 2 ? 48 : 384;
      }
      return n;
    }
    mesh.userData = { terrain: true, underlay: true, packOnly: 1, packSelf: function () {
      if (ep === V.epoch && !lost(rec.i)) return need ? rec : 0; ep = V.epoch; need = look(false); if (!need) return 0;
      let ok = rec.i !== null && !lost(rec.i); for (let b = 0; ok && b < nb; b++) if (st[b] & 4 && have[b] !== (st[b] & 3)) ok = false;
      if (ok && rec.k > need * 2 + 3000) { if (++fat > 12) ok = false; } else fat = 0;
      if (ok) return rec;
      fat = 0; const n = look(true), out = room(rec, "i", n, 1, P.count > 65535 ? Uint32Array : Uint16Array, THREE.BufferAttribute, true), d = out.array; let w = 0; out._cbzSheet = true;      // (no array here once the card has it; most of it was never written)
      for (let J = 0, b = 0; J < N; J++) for (let I = 0; I < N; I++, b++) {
        const s = st[b]; have[b] = s & 4 ? s & 3 : 0; if (!(s & 4)) continue; const v0 = J * B * W + I * B;
        if ((s & 3) === 1) { for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const a = v0 + j * W + i, t = ((J * B + j) * SEG + I * B + i) * 2; if (whole[b] === 2 || kept[t >> 3] >> (t & 7) & 1) { d[w++] = a; d[w++] = a + W; d[w++] = a + 1; } if (whole[b] === 2 || kept[t + 1 >> 3] >> (t + 1 & 7) & 1) { d[w++] = a + W; d[w++] = a + W + 1; d[w++] = a + 1; } } continue; }
        const m = v0 + B / 2 * W + B / 2, fine = (o) => !(o >= 0 && (st[o] & 3) === 2), side = (p, step, f) => { if (f) for (let k = 0; k < B; k++) { d[w++] = m; d[w++] = p + k * step; d[w++] = p + (k + 1) * step; } else { d[w++] = m; d[w++] = p; d[w++] = p + B * step; } };
        side(v0 + B, -1, fine(J ? b - N : -1)); side(v0, W, fine(I ? b - 1 : -1)); side(v0 + B * W, 1, fine(J < N - 1 ? b + N : -1)); side(v0 + B * W + B, -W, fine(I < N - 1 ? b + 1 : -1));
      }
      rec.k = w; sent(out, w); return rec;
    } };
    group.add(mesh); mesh.updateMatrix(); mesh.updateWorldMatrix(true, false); for (const m of T) m.userData.packIn = mesh; return mesh;
  };

  /* ---- the renderer asks: false = draw it (as handed back), true = leave it out */
  // (five places each. The list keeps its room from one picture to the next: emptied with length = 0 and filled again it was
  // twenty kilobytes of garbage a picture; the places past swappedN hold nothing)
  const swapped = []; let swappedN = 0;
  function swap(kind, a, b, c, d) { const n = swappedN; swapped[n] = kind; swapped[n + 1] = a; swapped[n + 2] = b; swapped[n + 3] = c; swapped[n + 4] = d; swappedN = n + 5; }
  let poolMs = 0;      // (this frame's, on pools)
  /* A MERGED MESH LETS GO OF ITS ARRAYS WHEN THE GPU HAS THEM (core/batch.js,
     a phone's memory), and that is the first time it is drawn by anybody: the
     load's own warm-up frame, a CCTV feed, or a frame that had no time left to
     divide it. Without them it can never be divided. (In the page that was
     450,000 triangles of downtown; a stand-in renderer that uploads nothing
     never showed it.) So they were held from here, before that upload, until
     its turn came: a little of them a frame, what the picture has asked for
     first, drawn or not. Since they are packed when the card has them
     (core/heldpack.js) they can be had again, and holding them is what kept a
     whole town's street open beside its packed copy, 18 MB at Port Dawn. WHO
     WAITS HOLDS NOTHING: the next few are fetched, by the other thread if they
     lie packed, and whichever is there first is divided. */
  const soon = [], waiting = [], next = [], NEXT = 12, LENT = 4 * 1048576;
  let job = null, jobAt = 0;
  function hold(o, g, now) {
    if (g._cbzPackNo || g._cbzPk) return;
    let R = g._cbzPkRaw;
    if (!R) {
      const X = g.index, P = g.attributes.position; if (!(asleep(X) || held(X)) || !(asleep(P) || held(P))) return;
      if (!asleep(P) && !g.boundingBox) g.computeBoundingBox();
      R = g._cbzPkRaw = { o: o, now: false, next: false, p: null, x: null, P: null, X: null, v: 0, at: 0, tries: 0 }; if (!now) waiting.push(g);
    }
    if (now && !R.now) { R.now = true; soon.push(g); }
  }
  const there = (g, R) => !!R.o.parent && R.o.geometry === g && !!g.index && !!g.attributes.position;
  // true: its turn can come (or it has gone meanwhile). The corners are lent; the index comes after them and becomes the
  // mesh's own again, for it is gathered from at once
  function fetched(g, R) {
    if (!there(g, R)) return true;
    const P = g.attributes.position; if (R.at !== V.frame) { R.at = V.frame; R.tries++; } const late = R.tries > 90;
    if (R.p && (R.P !== P || R.v !== P.version)) { giveBack(R.p); R.p = null; }
    if (!R.p) { if (!want(P) && !late) return false; R.P = P; R.v = P.version; R.p = g.boundingBox ? forShape(P) : held(P); if (!R.p) return true; }
    if (R.X !== g.index) { R.X = g.index; R.x = null; }
    if (!R.x && (want(R.X) || late)) R.x = held(R.X);
    return !!R.x || late;
  }
  function takeTurns() {
    const t0 = performance.now(), until = t0 + TUNE.meshMs; let t = t0;
    for (const g of next) fetched(g, g._cbzPkRaw);      // (also while another has its turn: what was opened for him lies ready for two pictures only)
    for (; (job || next.length || soon.length || waiting.length) && t < until; t = performance.now()) {
      if (!job) {
        let lent = 0; for (const g of next) if (g._cbzPkRaw.p) lent += g._cbzPkRaw.p.byteLength;
        while (next.length < NEXT && lent < LENT && (soon.length || waiting.length)) { const g = soon.length ? soon.shift() : waiting.shift(), R = g._cbzPkRaw; if (R && !R.next) { R.next = true; next.push(g); } }      // (else it had its turn already)
        let i = 0; while (i < next.length && !fetched(next[i], next[i]._cbzPkRaw)) i++;
        if (i === next.length) break;
        const g = next.splice(i, 1)[0], R = g._cbzPkRaw, x = R.p && there(g, R) ? held(g.index) : null; g._cbzPkRaw = null;
        if (!x) { giveBack(R.p); continue; }            // (gone meanwhile, or put away: it asks again when it is drawn)
        job = startMesh(R.o, x, R.p); if (!job) { giveBack(R.p); g._cbzPackNo = true; continue; }
        g._cbzPkRaw = R;
      }
      const J = job, g = J.g;
      jobAt = V.frame;
      if (scanMesh(J, until)) {
        job = null; g._cbzPkRaw = null; giveBack(J.pa);
        if (g.index === J.X && g.attributes.position === J.P && J.o.geometry === g) {      // (else it was made again under us: it asks again)
          const rec = { o: J.o, C: null, k: -1, fat: 0, want: 0, epoch: -1, lim: 0, flim: 0, need: 0 };
          if (endMesh(J, rec)) { g._cbzPk = rec; g.addEventListener("dispose", gone); S.built++; } else g._cbzPackNo = true;
        }
      }
    }
    S.buildMs += t - t0; S.waiting = soon.length + waiting.length + next.length + (job ? 1 : 0);
  }
  const phone = () => {
    const v = CBZ.CONFIG && CBZ.CONFIG.DRAW_PACK;
    if (v === false || v === "0") return false;
    if (CBZ.deviceClass === "phone" || v === "all") return true;
    return !!(CBZ.renderer ? CBZ.renderer.capabilities && CBZ.renderer.capabilities.isWebGL2 && !CBZ.renderer.isWebGPURenderer : typeof WebGL2RenderingContext !== "undefined");
  };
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
    if (u) {
      if (u.packPage) {
        const P = u.packPage, B = P.box, x = (B.min.x + B.max.x) / 2, y = (B.min.y + B.max.y) / 2, z = (B.min.z + B.max.z) / 2;
        anyway();
        const bx = B.max.x - x, by = B.max.y - y, bz = B.max.z - z;
        if (!P.parts.size || (P.want !== V.frame && (ask5(x, y, z, Math.sqrt(bx * bx + by * by + bz * bz), 1e6), !seen(true, false)))) { P.no = V.frame; S.skipped++; return true; }
        if (!pageThere(P)) { P.no = V.frame; return true; }
        P.last = V.frame; P.g.drawRange.count = 0; return false;
      }
      if (u.packLets) { const Z = u.packLets; Z.g.instanceCount = 0; if (Z.used < V.frame - 90) { Z.no = V.frame; return true; } return false; }      // (filled when all have been asked)
    }
    if (o._cbzSt !== null && V.stand) { if (standing(o, g)) return true; if (o._cbzSt && o._cbzSt.wait) return tiny(o, g); }
    if (u) {
      if (u.packIn && u.packIn.parent === o.parent) { S.skipped++; return true; }      // (one mesh stands for it here)
      if (u.packSelf) {
        const r = u.packSelf(V, o); if (u.waterSurface) CBZ.seaShown = r !== 0; if (r === 0) { S.skipped++; return true; }
        if (r) { swap(1, g, X, r, 0); g.index = r.i; g.drawRange.count = r.k; S.sent += r.k / 3; if (r.new) { r.new = false; S.bytes += r.k * r.i.array.BYTES_PER_ELEMENT; S.repacks++; } }
        return false;
      }
    }
    // Three collects both meshes before drawing either. If a second owner
    // appears after the first swapped in its picks, restore the complete index
    // before freeing them. Otherwise both draws upload the one-element stub.
    let rec = g._cbzPk;
    if (rec && rec.i && X === rec.i) {
      if (rec.o === o) return false;
      g.index = rec.attr; g.drawRange.count = Infinity;
      g._cbzPackNo = true; g._cbzPk = null; drop(rec);
      return tiny(o, g);
    }
    // small and whole: is there a pixel of it?
    if (n < MESH_MIN * 3 || g._cbzPackNo) return tiny(o, g);
    const reach = u && u.packReach || 1e9; if (reach < 1e9 && beyond(o, g, reach)) { S.skipped++; return true; }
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
    const mat = o.material;
    S.meshes++; S.whole += n / 3; V.limit = reach; V.flim = foggy(mat) ? V.fog : 1e9;
    const turned = !!rec.D && mat && mat.isMaterial === true && mat.side === 0 && CBZ.CONFIG.DRAW_PACK_FACES !== false; if (turned !== rec.C.f) { rec.C.f = turned; rec.k = -1; rec.epoch = -1; }
    if (V.sun && o.castShadow) { CAST[castN++] = rec; CAST[castN++] = g; CAST[castN++] = X; }
    onHand(rec); if (!choose(rec, false)) { S.skipped++; return true; }
    if (rec.k < 0) gatherIndex(rec);
    S.sent += rec.k / 3;
    swap(1, g, rec.attr, rec, 0);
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
    rec.C.box = null; rec.W = copyM(rec.wBuf || (rec.wBuf = new Float64Array(16)), o.matrixWorld.elements); rec.k = -1; rec.epoch = -1;      // (what moves is asked by its ball)
  }
  function tiny(o, g) {
    if (o.frustumCulled === false) return false;      // (its owner says its bounds are not to be gone by)
    const s = g.boundingSphere;
    if (!s) return false;
    const u = o.userData, e = o.matrixWorld.elements, c = s.center;
    const dx = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12] - V.x;
    const dy = e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13] - V.y;
    const dz = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14] - V.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const reach = u && u.packReach;
    if (reach) {
      const rlim = reach + s.radius;
      if (rlim < 0 || d2 > rlim * rlim) { S.skipped++; return true; }
    }
    if (!(s.radius > 0) || s.radius > 40 || o.isSkinnedMesh || (u && u.packAll)) return false;
    const kx2 = e[0] * e[0] + e[1] * e[1] + e[2] * e[2];
    const ky2 = e[4] * e[4] + e[5] * e[5] + e[6] * e[6];
    const kz2 = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
    const kMax2 = kx2 > ky2 ? (kx2 > kz2 ? kx2 : kz2) : (ky2 > kz2 ? ky2 : kz2);
    const r = s.radius * (kMax2 === 1 ? 1 : Math.sqrt(kMax2));
    const nearR = r + 8;
    if (d2 < nearR * nearR) return false;
    const d = Math.sqrt(d2) - r;
    const f = dx * V.fx + dy * V.fy + dz * V.fz;
    const mat = o.material;
    if (f - r > V.fog && foggy(mat)) { S.skipped++; return true; }
    if (V.oc !== null && d > 18) {
      const q = V.oc.q; q[0] = dx * V.rx + dy * V.ry + dz * V.rz; q[1] = dx * V.ux + dy * V.uy + dz * V.uz; q[2] = f; q[3] = r + 0.4; AT[0] = dx + V.x; AT[1] = dy + V.y; AT[2] = dz + V.z;
      if (hidAt(V.oc)) { S.skipped++; return true; }
    }
    // (a sign seen from behind: one flat face, one side of it, and it looks the other way. It was a draw all the
    // same. Its front is local +z, mirrored or not: three turns the winding with the matrix)
    if (g.type === "PlaneGeometry" && mat && mat.side === 0 && c.z === 0 && okMat(mat) && dx * e[8] + dy * e[9] + dz * e[10] > 0) { S.skipped++; return true; }
    let small = r * 2 * V.ph < TUNE.small * d;
    if (!small && d > 20 && (g._cbzProto || g.boundingBox || !asleep(g.attributes.position))) {
      const p = protoOf(g, mat);
      if (p) {
        const kx = kx2 === 1 ? 1 : Math.sqrt(kx2), ky = ky2 === 1 ? 1 : Math.sqrt(ky2), kz = kz2 === 1 ? 1 : Math.sqrt(kz2);
        const A = p.w * kx, B = p.h * ky, D = p.d * kz;
        small = Math.max(Math.min(A, B), Math.min(Math.max(A, B), D)) * V.ph < TUNE.thin * d;
      }
    }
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
    if (V.on && (AU.o === o || AU.o === null && V.frame >= AU.due && --AU.skip <= 0)) { AU.o = o; AU.at = V.frame; }
    try { return pack(o, cam); } catch (e) { o._cbzPkOdd = true; try { odd(o, "threw " + (e && e.message)); } catch (e2) {} return false; }
  }
  function packPool(im) {
    const u = im.userData;
    if (u.packPlain) return packPlain(im, u.packPlain);
    let rec = im._cbzPk;
    if (rec === null) return false;
    const g = im.geometry, mat = im.material;
    if (rec === undefined) {
      if (!fit(im)) { im._cbzPk = null; return false; }
      im._cbzPk = rec = {
        C: null, k: -1, fat: 0, want: 0, ver: -1, cv: -1, runs: 0, last: -99, sv: -1, sn: -1,
        sW: new Float64Array(16), hasSW: false, n: -1, W: undefined, wBuf: new Float64Array(16),
        xv: 0, epoch: -1, lim: 0, flim: 0, need: 0, pk: null, tri: tris(g), x: undefined,
        onL: false, zs: null, shp: null, shpG: null, shpM: null,
        _lk: undefined, _lkPerm: false, _lkM: null, _lkMV: -1, _lkG: null, _lkMap: undefined,
        _lkA: 0, _lkS: 0, _lkT: false, _lkO: 1, _lkDW: true, _lkV: true, _lkC: false, _lkF: true,
        _lkRO: 0, _lkL: 1, _lkBR: null, _lkDRS: 0, _lkDRC: Infinity
      };
      im.addEventListener("dispose", gone);
      const A0 = g.attributes;
      for (const k in A0) if (A0[k].isInstancedBufferAttribute) { (rec.x || (rec.x = [])).push(k); g._cbzPoolOf = im; }
    }
    const cnt = im.count;
    if (!cnt) return true;
    if (im.boundingSphere === null) im.computeBoundingSphere();      // (three sorts by it, and rays start with it: measured on the whole pool, before the swap)
    const M = im.instanceMatrix;
    if (M && M._cbzPack) return false;
    const ver = M.version;
    S.whole += cnt * rec.tri;
    // (drawDist: how far its owner wants it seen. The pool is judged by its nearest corner, core/instcull.js; here each cluster is)
    V.limit = Math.min(u.packFar ? V.far : 1e9, (u.drawAir || u.softEnd) && CBZ.endOf ? Math.ceil(CBZ.endOf(im) / 32) * 32 || 1e9 : u.drawDist ? (CBZ.drawEnd ? CBZ.drawEnd(im) : u.drawDist) : 1e9);
    V.flim = foggy(mat) ? V.fog : 1e9;
    const W = im.matrixWorld, eW = W.elements;
    const moved = (im.matrixAutoUpdate === false && im.matrixWorldNeedsUpdate === false && rec.W !== undefined)
      ? (rec.W ? (rec.W[12] !== eW[12] || rec.W[13] !== eW[13] || rec.W[14] !== eW[14] || rec.W[0] !== eW[0] || rec.W[5] !== eW[5] || rec.W[10] !== eW[10]) : (eW[12] !== 0 || eW[13] !== 0 || eW[14] !== 0 || eW[0] !== 1 || eW[5] !== 1 || eW[10] !== 1))
      : (rec.W ? !sameM(rec.W, eW) : rec.W === undefined || !isPlain(W));
    const fresh = moved || ver !== rec.ver || rec.n !== cnt;
    // (written again since the last look, not only still waiting to be divided)
    if (fresh && (ver !== rec.sv || cnt !== rec.sn || !rec.hasSW || !sameM(rec.sW, eW))) { rec.runs = V.frame - rec.last <= 12 ? rec.runs + 1 : 1; rec.last = V.frame; rec.sv = ver; rec.sn = cnt; copyM(rec.sW, eW); rec.hasSW = true; }
    else if (rec.runs && V.frame - rec.last > 90) rec.runs = 0;
    // (its shape among the others, one draw for all of them: the lists, above)
    let Z = null, shp = null;
    const isHot = rec.runs >= HOT_AFTER;
    const tightView = trimPed(im);
    const few = cnt <= FEW || isHot || u.packNear || u.packAbove || tightView;
    const key = V.lets ? listOf(im, rec) : null;
    if (key !== null) {
      const A = g.attributes, cs = rec.shp;
      if (cs && !cs.dead && rec.shpG === g && rec.shpM === mat && cs.pv === A.position.version && cs.X === g.index && cs.U === (A.uv || null) && cs.F === (A.bodyFx || null) && cs.C === (mat.vertexColors && A.color || null) && !(cs.wide && (mat.map || mat._cbzHair))) { cs.seen = V.frame; shp = cs; }
      else { shp = shapeOf(g, mat, false, im.userData.pedPool); rec.shp = shp || null; rec.shpG = g; rec.shpM = mat; }
      if (shp && cnt * shp.k * LET < (STAND_U32 ? 3200000 : 960000)) { Z = letSet(rec, key, im, isHot); if (!ready(Z)) Z = null; }
    }
    if (rec.onL !== (Z !== null)) { rec.onL = Z !== null; rec.k = -1; rec.pk = null; rec.epoch = -1; drop(rec); }
    onHand(rec);
    const rx = rec.x;
    if (few) {
      S.hot++;
      let q = 0; if (rx) { const A = g.attributes; for (let xi = 0; xi < rx.length; xi++) q += A[rx[xi]].version; }
      const dressed = (im.instanceColor && rec.cv !== im.instanceColor.version) || (rx && q !== rec.xv);
      const ep = tightView ? -2 - V.frame : !im.castShadow ? V.nonSunEp : V.epoch;
      if (fresh || rec.C || dressed || rec.epoch !== ep || rec.lim !== V.limit || rec.flim !== V.flim) {
        if (gatherEach(rec, im, fresh || !!rec.C || dressed, Z !== null) < 0) { odd(im, "no size"); return !g.attributes.position.count; }      // (not one corner: nothing to draw)
        rec.C = null; rec.ver = ver; rec.n = cnt;
        if (moved || rec.W === undefined) rec.W = isPlain(W) ? null : copyM(rec.wBuf, eW);
        rec.epoch = ep; rec.lim = V.limit; rec.flim = V.flim;
      }
      if (!rec.k) { S.skipped++; return true; }
    } else {
      if (fresh || !rec.C) {
        if (poolMs >= TUNE.poolMs) { S.waited++; S.sent += cnt * rec.tri; allOfIt(im); return false; }      // (whole, until its turn)
        const t0 = performance.now();
        if (!buildPool(im, rec)) { odd(im, "no size"); return false; }
        const ms = performance.now() - t0; rec.ver = ver; S.built++; S.buildMs += ms; poolMs += ms;
        const tr = CBZ.drawPack.trace; if (tr) { const k = (im.name || (mat && mat.name) || "pool") + " of " + cnt; tr[k] = (tr[k] || 0) + 1; }      // (tools: who makes it divide again)
      }
      S.pools++;
      if (im.instanceColor && rec.cv !== im.instanceColor.version) rec.k = -1;
      if (rx) { let q = 0; const A = g.attributes; for (let xi = 0; xi < rx.length; xi++) q += A[rx[xi]].version; if (q !== rec.xv) rec.k = -1; }
      if (!choose(rec, im.castShadow)) { S.skipped++; return true; }
      if (rec.k < 0) { if (Z) { letPicks(rec); rec.cv = im.instanceColor ? im.instanceColor.version : -1; if (rx) { let q = 0; const A = g.attributes; for (let xi = 0; xi < rx.length; xi++) q += A[rx[xi]].version; rec.xv = q; } } else gather(rec, im); }
    }
    if (Z) { S.sent += rec.k * rec.tri; onList(im, rec, Z, shp); return true; }
    S.sent += rec.k * rec.tri;
    swap(0, im, M, im.instanceColor, cnt);
    im.instanceMatrix = rec.m; if (im.instanceColor) im.instanceColor = rec.c; im.count = rec.k;
    halve(g);
    if (rx) { g._cbzPoolOf = im; const A = g.attributes; for (let xi = 0; xi < rx.length; xi++) { const k = rx[xi]; swap(2, A, k, A[k], rec); A[k] = rec["x_" + k]; } }
    return false;
  }
  const tris = (g) => (g._cbzHalf || (g.index ? g.index.count : g.attributes.position.count)) / 3;
  function drop(rec) { if (rec.room > 0) leaveSheet(rec); dropOwn(rec); }
  function dropOwn(rec) { for (const k of ["m", "c", "i", "s"].concat(rec.x ? rec.x.map((q) => "x_" + q) : [])) if (rec[k]) { freeGL(rec[k]); rec[k] = null; } }

  // (its picks leave the card and are made again when it is next drawn: core/heldpack.js asks)
  function letGo(o) { const rec = o._cbzPk; if (rec) { drop(rec); rec.k = -1; rec.pk = null; if (!rec.C) rec.epoch = -1; } }
  function gone(e) { const o = e.target; letGo(o); if (o.geometry && o.geometry._cbzPoolOf === o) o.geometry._cbzPoolOf = null; }

  function putBack() {
    for (let i = 0; i < swappedN; i += 5) {
      const kind = swapped[i];
      if (kind === 0) { const im = swapped[i + 1]; im.instanceMatrix = swapped[i + 2]; im.instanceColor = swapped[i + 3]; im.count = swapped[i + 4]; }
      else if (kind === 2) swapped[i + 1][swapped[i + 2]] = swapped[i + 3];
      else if (kind === 3) swapped[i + 1].drawRange.count = Infinity;
      else { const g = swapped[i + 1]; g.index = swapped[i + 2]; g.drawRange.count = Infinity; }
    }
    for (let i = 0; i < swappedN; i++) swapped[i] = null;
    swappedN = 0;
  }

  /* ---- one frame ------------------------------------------------------------ */
  // Gang City and Frontier. The disaster island (survival) and the prison (escape) merge their world the same
  // way and draw it with the same camera; until they have been seen in the page they are asked for by name:
  // ?cfg_DRAW_PACK_MODES=survival,escape. (The war has pools and rules of its own, src/battle/massdraw.js.)
  const wanted = () => { const m = CBZ.game && CBZ.game.mode; return !!m && phone() && (m === "city" || String(CBZ.CONFIG.DRAW_PACK_MODES || "").split(",").indexOf(m) >= 0); };
  function begin(cam) {
    if (!cam || cam !== CBZ.camera || cam.isArrayCamera || !cam.isPerspectiveCamera || !wanted()) return false;
    // takeOn uploads static page data before traversal. Include those bytes
    // in this frame's upload peak, even on the first turn into a new block.
    S.bytes = 0;
    if (cam.parent === null) cam.updateMatrixWorld();
    if (SH.need) growSheet();
    if (PL.src.length) PL.pools.forEach((q) => { if (q.im.parent !== CBZ.scene) CBZ.scene.add(q.im); });
    V.on = true; V.cam = cam; V.frame++; V.stand = STAND(); V.lets = LETS(); V.shadow = false; poolMs = 0; S.waited = 0; lens(cam); if (PL.src.length) plainAsk(); takeTurns(); takeOn(); if ((V.frame & 255) === 7) { tidy(); letsTidy(); }
    // Keep q.ok in sync with page program link state (O(pages), avoids stale inline STAND skips)
    for (let i = 0; i < PG.all.length; i++) {
      const P = PG.all[i], ok = linked(P.mesh);
      if (!ok && P.ok !== false) { P.ok = false; P.parts.forEach((q) => { q.ok = false; }); }
      else if (ok && P.ok === false) P.ok = true;
    }
    globalThis.__cbzStandF = (V.stand && !V.shadow && !API.leave) ? V.frame : -1;
    S.offscreenFaces = S.tableMiss = 0;
    S.frame = V.frame; S.asked = S.skipped = S.pools = S.meshes = S.hot = S.clusters = S.behind = S.repacks = S.sent = S.whole = 0;
    return true;
  }
  /* IS ANYBODY MISSING? Ten times a second one of the things that were asked is followed to where it should have been drawn: by itself, its
     list, its sheet or its plain form. If that one was not drawn, or nothing was picked of a thing that stands in the lens, for a
     second and a half on end, it is said on the console by name, once, and kept in CBZ.drawPack.missing. */
  const AU = { o: null, at: -1, due: 300, skip: 1, bad: 0, asked: 1, said: new Set() }, missing = [];
  const isOut = (m) => m._cbzOut !== undefined && self.__cbzCard && self.__cbzCard.t - m._cbzOut <= 1;
  const gotIt = (a) => !a || !SH.gl || onCardNow(a.isInterleavedBufferAttribute ? a.data : a);
  function ofPicks(o, rec, itself) {
    if (!rec.onL) return itself() || (rec.m && !gotIt(rec.m) ? "its places are not on the card" : null);
    const Z = rec.Z; return !Z || Z.mesh.parent !== CBZ.scene ? "its list is not in the scene" : isOut(Z.mesh) ? "its list was left out" : !Z.g.instanceCount && !(Z.facing && Z.live === 0 && Z.at === V.frame) ? "its list is empty" : LT.tex.value && LT.tex.value._cbzUp !== true ? "the table of shapes is not on the card" : !gotIt(Z.a) ? "its list is not on the card" : null;
  }
  const plainOfIt = (o) => (o._cbzPlainOf ? o._cbzPlainOf.got : 0);      // (how many of this very pool stand as plain forms)
  function fault(o) {
    const g = o.geometry, u = o.userData || {}, A = g && g.attributes; if (!A || !A.position) return null;
    if (u.packPage || u.packLets || u.packOnly || u.packIn || u.packSelf) return isOut(o) ? "it was left out of the picture" : null;
    const itself = () => (isOut(o) ? "its program is not linked, or its corners are gone" : null);
    if (!o.isInstancedMesh) {
      const q = o._cbzSt, P = q && q.page; if (!P || q.seen !== V.frame) return itself();
      return P.mesh.parent !== CBZ.scene ? "its sheet is not in the scene" : isOut(P.mesh) ? "its sheet was left out" : !gotIt(P.g.attributes.position) ? "its sheet is not on the card" : null;
    }
    if (u.packPlain) return u.packPlain.n && isOut(o) ? "the plain forms were left out" : null;
    const rec = o._cbzPk; if (!rec) return itself();
    if (rec.k > 0) { const near = ofPicks(o, rec, itself); if (near !== null || !o._cbzPlain) return near; }      // (some of it near: then its far ones)
    const K = o._cbzPlain, p = protoOf(g, o.material), M = o.instanceMatrix; if (!p || asleep(M)) return null; if (!(p.w + p.h + p.d > 0)) return "it was measured as nothing";
    if (K && u.packNear) for (const part of K.L) if (part.q.n && isOut(part.q.im)) return "its plain form was left out"; else if (part.q.n && part.q.drawn !== V.frame && plainOfIt(o) > 0) return "its plain form was not asked for";
    const a = held(M), W = o.matrixWorld, plain = isPlain(W); if (!a) return null; V.limit = u.drawDist ? u.drawDist * 0.8 : V.far * 0.8; if (o.material && o.material.fog !== false) V.flim = V.fog * 0.8;
    for (let i = 0, n = Math.min(o.count, 48); i < n; i++) if (inst(a, i, p, W, plain) && AT[4] * V.ph > 3 * Math.hypot(AT[0] - V.x, AT[1] - V.y, AT[2] - V.z) && seen(false, false)) {
      const d = Math.hypot(AT[0] - V.x, AT[1] - V.y, AT[2] - V.z);
      if (u.packAbove && AT[1] > V.y || u.packFar) continue;
      if (K && u.packNear && plainOk(K) && d > nearOf(u.packNear) * 0.9) { if (d < Math.min(K.reach * V.eph * 0.5, V.fog * 0.8) && !(plainOfIt(o) > 0)) return "neither itself nor its plain form"; continue; }
      if (rec.k > 0) continue;
      return "it stands in the lens and nothing of it was picked";
    }
    return null;
  }
  function watch() {
    const o = AU.o; if (o === null) { AU.skip = Math.max(1, AU.skip); return; }
    let f = null; if (AU.at === V.frame) try { f = fault(o); } catch (e) { f = null; }
    if (f !== null) { if (++AU.bad < 90) return; const k = (o.name || o.type) + ": " + f; if (!AU.said.has(k) && AU.said.size < 40) { AU.said.add(k); let p = o.parent, up = ""; for (let i = 0; p && i < 3; i++, p = p.parent) up += " < " + (p.name || p.type); missing.push(k + up); console.warn("[missing in view] " + k + up); } }
    AU.o = null; AU.bad = 0; AU.due = V.frame + 6; AU.skip = 1 + (Math.imul(V.frame, 0x9E3779B1) >>> 8) % Math.max(1, S.asked);
  }
  function end() { putBack(); if (V.on) watch(); V.on = false; V.shadow = false; V.cam = null; globalThis.__cbzStandF = -1; }
  // (three calls this once a picture, when everything in it has been asked and nothing is drawn yet)
  function between(R) {
    const M = R && R.shadowMap, f = M && M.render; if (!f || M._cbzSheet) return;
    M._cbzSheet = true; M.render = function () { flush(); sheets(); if (V.on) lists(); return shadowed(f, this, arguments); };
    // (three's own list of what is on the card, tools/three/build.mjs: without it nobody could send, so no sheet)
    SH.gl = R.getContext(); SH.on = !!cardList() && CBZ.CONFIG.DRAW_PACK_SHEET !== false;
  }
  CBZ.resetDrawPackets = function () {
    // Sheet attributes use empty placeholders after upload. Release their
    // memberships so real meshes render until new sheets can be assembled.
    for (const P of PG.all) {
      P.parts.forEach(q => leave(q, true));
      P.mesh.removeFromParent();
      P.g.dispose();
    }
    PG.all.length = PG.parts = 0;
    PG.by.clear();
    // The shape table is populated by sub-image writes. Discard the addresses,
    // so shapeOf rebuilds visible rows under its normal time budget.
    for (const s of LT.all) s.dead = true;
    LT.all.length = LT.holes.length = LT.n = LT.rows = 0;
    LT.by = new WeakMap(); LT.freeAt = undefined;
    LT.tex.value = null;
    LT.sets.forEach(Z => { Z.sig = -1; Z.live = undefined; if (Z.rows.value) Z.rows.value._cbzUp = false; });
    between(CBZ.renderer);
  };
  self.__cbzPack = ask;
  self.__cbzPackActive = false;
  globalThis.__cbzStandF = -1;
  const API = CBZ.drawPack = { counters: S, leave: null, tune: TUNE, begin: begin, end: end, pack: pack, let: letGo, soon: soonOne, free: freeGL, why: why, odd: oddOnes, missing: missing, fault: fault, stats: function () { return Object.assign({ standing: PG.parts, pages: PG.all.length, toStand: PG.wait.length, lists: LT.sets.size, shapes: LT.n, packets: LT.lets }, S); }, view: V };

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
        if (!V.on) { self.__cbzPackActive = phone() || PG.all.length > 0 || LT.sets.size > 0; return draw.apply(this, args); }
        const keep = swapped.slice(0, swappedN), c = V.cam, prevStandF = globalThis.__cbzStandF; putBack(); V.on = false; globalThis.__cbzStandF = -1; self.__cbzPackActive = true;
        try { return draw.apply(this, args); } finally { V.on = true; V.cam = c; globalThis.__cbzStandF = prevStandF; again(keep); }
      }
      self.__cbzPackActive = true;
      try { return draw.apply(this, args); } finally { end(); self.__cbzPackActive = phone() || PG.all.length > 0 || LT.sets.size > 0; }
    }
  }
  function again(L) {
    for (let i = 0; i < L.length; i += 5) {
      if (L[i] === 3) L[i + 1].drawRange.count = L[i + 1]._cbzHalf;
      else if (L[i] === 0 && L[i + 1].userData.packPlain) { const im = L[i + 1], q = im.userData.packPlain; im.instanceMatrix = q.m; im.instanceColor = q.c; im.count = q.n; }
      else if (L[i] === 0) { const im = L[i + 1], rec = im._cbzPk; im.instanceMatrix = rec.m; if (im.instanceColor) im.instanceColor = rec.c; im.count = rec.k; }
      else if (L[i] === 2) L[i + 1][L[i + 2]] = L[i + 4]["x_" + L[i + 2]];
      else { const g = L[i + 1], rec = L[i + 3]; if (!rec.i) continue; g.index = rec.i; g.drawRange.count = rec.k; }
      swap(L[i], L[i + 1], L[i + 2], L[i + 3], L[i + 4]);
    }
  }
  wrap(CBZ.renderer);
})();
