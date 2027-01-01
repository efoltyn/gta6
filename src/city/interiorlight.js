/* ============================================================
   city/interiorlight.js — INTERIOR READABILITY behind glass.

   THE PROBLEM (why this file exists):
     buildings.js makes windows shatter and even carves walkable openings, and
     it tints ~15% of panes "lit" warm at dusk (cityGlassNight). But the ROOM
     BEHIND the glass is just the solid wall box — so a broken/clear window
     reads as a flat black void by day and a dead hole at night. A real city
     reads INHABITED: by day you glimpse a dim room, after dusk a warm glow.

   THE TECHNIQUE (cheap, no per-room lights — we are DRAW-CALL BOUND):
     Games fake interiors-through-glass without real lights. The heavy version
     is parallax "interior mapping" (Forza Horizon 4's window shader, Joost van
     Dongen's paper) — baked cubemap interiors that cost nothing at runtime but
     need a custom shader. We don't need parallax depth here; the windows are
     small and seen in passing from the street. The lightweight, well-worn
     trick is an EMISSIVE / UNLIT interior plane: a flat panel set just behind
     the opening that is visible regardless of scene lighting (so the room
     never goes pure black in daylight), with an emissive term that ramps up at
     night so the window GLOWS warm after dusk — the same idea as an emissive
     "fill" plane used for window light, minus any real light cast.

   HOW WE STAY CHEAP:
     • Geometry: ONE shared 1x1 plane, instanced into a few pooled InstancedMesh
       layers (one per material variant). Each window = a couple of instances,
       not a couple of meshes. Net cost ≈ a handful of draw calls for the WHOLE
       city, independent of window count.
     • Materials: a tiny fixed set of SHARED MeshBasicMaterial (unlit — never
       touched by the sun pass, never casts/receives shadow). The day/night
       ramp is a FEW writes to those shared materials per update, not per
       window. MeshBasicMaterial has no .emissive, so "emissive" here = we lerp
       the basic material's color from a dim daytime room tone up to a warm lit
       tone, and raise opacity — visually identical to an emissive glow for an
       unlit panel, and cheaper.
     • Update: throttled to a few Hz, gated to city mode, capped instance count.

   PUBLIC API (integrator/buildings.js wires the calls — we assume nothing):
     CBZ.cityInteriorGlow(parent, x,y,z, w,h, faceNormal, opts)
        Add a readability layer for an opening of size w×h centered at world
        (x,y,z) whose wall faces outward along faceNormal (a THREE.Vector3 or
        {x,z}). Pushed slightly INSIDE the wall so it reads as the room behind.
        opts: { lit:bool (this window glows at night, else stays dim),
                warm:0..1 (hue, 0=cool/white room .. 1=warm lamp),
                inset:meters behind the plane (default 0.18),
                pool:bool (default true; false = own material, rare),
                keep:bool (there is no real room behind it: a bay's or a
                dormer's painted pane; the fit-out leaves it standing) }
        Returns a small handle (or null if capped) — currently informational.
     CBZ.cityInteriorGlowReset()  — drop all layers (new run / island rebuild).
     CBZ.cityInteriorBreak(win, parent, at) — a window's glass broke. Where the
        fit-out has a room behind it the painting stays in the hole until that
        room is whole (cityInteriorPane), else it comes out and a dark room box
        goes in (see "A BROKEN WINDOW" below). at: the pane's middle.
        CBZ.cityInteriorMend([win]) undoes it.

   It COMPLEMENTS buildings.js's pane tint (cityGlassNight): theirs is the
   GLASS, ours is the ROOM seen through it. We read CBZ.nightAmount on the same
   dusk curve so the whole night look lands together.
   ============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined") return;
  var CBZ = window.CBZ = window.CBZ || {};
  // Three may load after us in some include orders; defer anything that needs
  // it. The plane geometry + materials are lazy-built on first cityInteriorGlow.
  var THREE = window.THREE;

  // ---- tunables ------------------------------------------------------------
  /* EVERY WINDOW GETS ITS ROOM. The cap used to be 1400 instances for the
     whole city, so the first ~1400 windows built got a panel and every other
     one in the city got nothing: some windows read as rooms, the rest as the
     hollow shell. One instanced quad per window is 64 bytes and a vertex
     shader pass; the cost of a room is paid per covered pixel, so the cap is
     only a memory guard now. */
  var LAYER_MAX = 6000;       // instances per layer (4 layers)
  var MAX_INSTANCES = 20000;  // hard cap across all layers
  var DEFAULT_INSET = 0.18;   // metres the panel sits behind the opening plane

  /* ---- A ROOM, NOT A PAINTING OF ONE --------------------------------------
     OWNER (exec mode): "weird gray slabs on some of the windows".

     What hung behind every window was a flat plane 12-18 cm inside the glass,
     96% opaque, unlit, painted with a vertical grey gradient (dark band =
     "ceiling", light band = "floor"). Square on it read as a room at a glance
     from the street; from anywhere else (above it from the 50th floor, off to
     the side, close up) it was what it is: a grey card filling the window,
     the same picture in every window, with no parallax at all.

     Now the same quad is a WINDOW INTO A BOX. The fragment shader casts the
     view ray through the quad into a room of real size behind it (wider than
     the window, floor below the sill, ceiling above the head, 4-7 m deep) and
     shades what the ray hits: floor, ceiling, side walls, back wall, a piece
     of furniture standing in it, a door or a picture on the back wall, blinds
     on some windows. Look up from the street and you see ceilings; look down
     from a tower and you see floors; walk past and the side walls slide. It is
     interior mapping (van Dongen 2008; the window shader in Spider-Man and
     Forza Horizon), one instanced quad per window, no textures.

     Light is physical in shape, if not in units: by day the room is lit
     through its window, bright by the glass and falling off with depth, the
     ceiling lit by bounce from the floor; at night a lit room is lit by its
     ceiling fitting (inverse-square from the fitting, warm or cool), a vacant
     one is dark. Every room's size, colours, furniture and blinds come from a
     hash of its position: same window, same room, every visit. */
  // ---- state ---------------------------------------------------------------
  var built = false;
  var geo = null;                 // shared 1x1 XY plane
  var mats = null;                // { coolLit, warmLit, coolDark, warmDark }
  var layers = null;              // matching InstancedMesh, by same keys
  var counts = null;              // live instance count per layer
  var total = 0;                  // grand total across layers
  var _m = null, _q = null, _v = null, _e = null, _up = null; // scratch (reused)
  var nightApplied = -1;          // last night value we wrote (skip no-op writes)

  function ensureThree() {
    if (!THREE) THREE = window.THREE;
    if (THREE && !(U_GLOW_EYE.value instanceof THREE.Vector3)) U_GLOW_EYE.value = new THREE.Vector3();
    return !!THREE;
  }

  function build() {
    if (built || !ensureThree()) return built;
    // ONE plane, faces +Z by default; we orient per-instance via the matrix.
    geo = new THREE.PlaneGeometry(1, 1);
    // FRONT-SIDED: the plane's +Z faces OUT through the opening, so the room
    // is seen from the street side and culled from inside the building (a
    // real furnished floor never has a room drawn over it). OPAQUE and depth
    // writing: what is behind the window is a solid room now, so the frame
    // members in front of it occlude it by depth like any other surface.
    function mk(lit, warm) {
      var m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.FrontSide, fog: true });
      m.userData.uLit = { value: lit ? 1 : 0 };
      m.userData.uWarm = { value: warm ? 1 : 0 };
      m.onBeforeCompile = function (sh, rd) { roomShader.call(m, sh, rd); };
      m.customProgramCacheKey = function () { return "cityRoomWindow5"; };
      // (its opacity is the veil's, below: laid over the real room after every solid thing, still writing its depth)
      m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
      m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
      return m;
    }
    mats = { coolLit: mk(true, false), warmLit: mk(true, true), coolDark: mk(false, false), warmDark: mk(false, true) };
    layers = {};
    counts = {};
    Object.keys(mats).forEach(function (k) {
      var g = geo.clone(), ra = new THREE.InstancedBufferAttribute(new Float32Array(LAYER_MAX * 4), 4);
      ra.setUsage(THREE.StaticDrawUsage); g.setAttribute("aRoom", ra);          // whether the real room shows, and a shop's own measures (below)
      var im = new THREE.InstancedMesh(g, mats[k], LAYER_MAX);
      im.renderOrder = 1;                 // after what is solid (it lies over the room it stands for)
      im.count = 0;                       // grow as windows register
      im.castShadow = false; im.receiveShadow = false;  // unlit, off the sun pass
      im.frustumCulled = true;            // big bounding sphere; still cheap
      im.name = "cityInteriorGlow_" + k;
      // DECLARE THE COORDINATE SPACE. Every matrix written below is composed
      // from WORLD coordinates, so this pool is only correct while its whole
      // ancestor chain is at identity. That is not a comment any more — it is
      // the fact CBZ.poolParentAudit() (city/buildings.js) reads, and the
      // stamp is what makes this pool visible to it at all.
      im.userData.worldSpacePool = "cityInteriorGlow";
      layers[k] = im;
      counts[k] = 0;
    });
    LAYER_KEYS = Object.keys(layers);
    _m = new THREE.Matrix4();
    _q = new THREE.Quaternion();
    _v = new THREE.Vector3();
    _e = new THREE.Vector3();
    _up = new THREE.Vector3(0, 1, 0);
    built = true;
    return true;
  }

  // THE ONE ANSWER to "where does a world-coordinate pool hang?" lives in
  // city/buildings.js (CBZ.poolIdentityHost) — it owns the three oldest pools
  // and the doctrine. index.html loads buildings.js (line ~539) before this
  // file (~541) so it is always there in the real game; the fallback is the
  // old one-hop, which is correct for the shipped nesting and keeps a stripped
  // load order from losing its panels entirely.
  function identityHost(node) {
    if (CBZ.poolIdentityHost) return CBZ.poolIdentityHost(node);
    return (node && node.parent && node.parent.add) ? node.parent : node;
  }

  // pick the layer key for a window
  function keyFor(opts) {
    var warm = opts && opts.warm != null ? opts.warm : 0.7;
    var lit = !opts || opts.lit !== false;
    var hot = warm >= 0.5;
    return (hot ? "warm" : "cool") + (lit ? "Lit" : "Dark");
  }

  /* WHERE EACH PANEL STANDS, BY CELL (the panel index).
     Three callers ask "which panels have their centre in this box": a window
     that broke (breakPanels), a wall a blast opened (ClearBox) and the fit-out
     or the collapse engine hiding a storey's paintings (HideBox). Each one
     used to read EVERY panel in the city to find its one or two: every
     instance matrix copied out, and for two of them a "layer:index" string
     made and looked up per panel. With ~10,000 panels on a phone at the spawn
     (20,000 is the cap) that was 2.7-5.4 ms for ONE broken window, and a
     blast breaks eight in its frame and eight more in each frame after:
     the larger half of what a bomb's frame cost.
     A panel never moves: it is appended once at a world position and from
     then on its matrix is that position, or zero (cleared, hidden, broken),
     or that position again (shown, mended). So it is filed once, by the
     position its matrix holds, in an 8 m cell, and a box reads only the
     cells it covers, in the same order the full scan visited them (layer
     by layer, index rising). Same panels, same order, same writes:
     tools/interior-panel-check.mjs runs both against each other.
     CONFIG.INTERIOR_PANEL_INDEX = false reads every panel as before. */
  if (CBZ.CONFIG && CBZ.CONFIG.INTERIOR_PANEL_INDEX == null) CBZ.CONFIG.INTERIOR_PANEL_INDEX = true;
  var PCELL = 8, PPACK = 8192;            // (PPACK > LAYER_MAX: packed = layer number * PPACK + index)
  var LAYER_KEYS = null;                  // Object.keys(layers), the scan's layer order
  var pgrid = new Map();                  // cell -> [packed, ...]
  var _pc = [];                           // one query's candidates
  var panelWork = { queries: 0, read: 0, full: 0 };
  CBZ.cityInteriorPanelWork = panelWork;
  function panelFile(key, idx, im) {
    var a = im.instanceMatrix.array, o = idx * 16;
    var ck = Math.floor(a[o + 12] / PCELL) * 100003 + Math.floor(a[o + 14] / PCELL);
    var list = pgrid.get(ck);
    if (!list) { list = []; pgrid.set(ck, list); }
    list.push(LAYER_KEYS.indexOf(key) * PPACK + idx);
  }
  function byNum(a, b) { return a - b; }
  /* fn(key, im, i) for every panel that can have its centre in the box, in
     the full scan's order. Never fewer than the full scan would accept (a
     cell holds every panel whose stored x,z fall in it); the caller's own
     tests decide, exactly as they did. */
  function eachPanelIn(minX, maxX, minZ, maxZ, fn) {
    panelWork.queries++;
    var cx0 = Math.floor(minX / PCELL), cx1 = Math.floor(maxX / PCELL), cz0 = Math.floor(minZ / PCELL), cz1 = Math.floor(maxZ / PCELL);
    var cells = (cx1 - cx0 + 1) * (cz1 - cz0 + 1);
    if (!(CBZ.CONFIG && CBZ.CONFIG.INTERIOR_PANEL_INDEX !== false) || !(cells > 0) || cells > 4096) {
      panelWork.full++;
      for (var li = 0; li < LAYER_KEYS.length; li++) {
        var k = LAYER_KEYS[li], im = layers[k], cnt = counts[k];
        panelWork.read += cnt;
        for (var i = 0; i < cnt; i++) fn(k, im, i);
      }
      return;
    }
    var n = 0;
    for (var cx = cx0; cx <= cx1; cx++) for (var cz = cz0; cz <= cz1; cz++) {
      var list = pgrid.get(cx * 100003 + cz);
      if (list) for (var q = 0; q < list.length; q++) _pc[n++] = list[q];
    }
    _pc.length = n;
    if (n > 1) _pc.sort(byNum);
    panelWork.read += n;
    for (var j = 0; j < n; j++) {
      var pk = _pc[j], l2 = (pk / PPACK) | 0, k2 = LAYER_KEYS[l2], ix = pk - l2 * PPACK;
      if (ix < counts[k2]) fn(k2, layers[k2], ix);
    }
  }

  /* A BUILDING THAT COMES AND GOES (a streamed town's parcel, a suburb's house, a
     terrace you walk up to) takes its painted rooms with it. They are world
     matrices in a pool no job owned: nobody took them out, so every time you
     came down the same road the same windows were added again until the layer
     was full and the next house had none; and nobody turned them with a house
     on a skewed street.
       cityInteriorGlowSeq() -> n          how many have ever been made
       cityInteriorGlowSince(n) -> list    those made since
       cityInteriorGlowTurn(list, X)       turn them: X.pt(x, z), X.dir(x, z)
       cityInteriorGlowDrop(list)          out, and their places are free again
     The stream's own bus carries them (core/citystream.js streamBusHook): what a
     job made leaves with the job. */
  var made = [], SEQ = 0, FREE = {}, GEN = 0, KEEP = {};       // KEEP: panels that ARE the window (a bay's, a dormer's: opts.keep), no fit-out hides them
        // (GEN: a list from before a reset names places that are somebody else's now)
  function panelUnfile(key, idx, x, z) {
    var ck = Math.floor(x / PCELL) * 100003 + Math.floor(z / PCELL), list = pgrid.get(ck), pk = LAYER_KEYS.indexOf(key) * PPACK + idx, j = list ? list.indexOf(pk) : -1;
    if (j >= 0) { list.splice(j, 1); return; }
    pgrid.forEach(function (l) { var q = l.indexOf(pk); if (q >= 0) l.splice(q, 1); });         // (a blast zeroed it: its place is not in the matrix any more)
  }
  CBZ.cityInteriorGlowSeq = function () { return SEQ; };
  CBZ.cityInteriorGlowSince = function (n) {
    var out = []; for (var i = made.length - 1; i >= 0 && made[i][2] > n; i--) if (!made[i][4]) out.push(made[i]);
    return out.reverse();
  };
  if (CBZ.streamBusHook) CBZ.streamBusHook({ mark: function () { return SEQ; }, since: function (m) { return CBZ.cityInteriorGlowSince(m); }, drop: function (items) { CBZ.cityInteriorGlowDrop(items); } });
  CBZ.cityInteriorGlowTurn = function (list, X) {
    if (!list || !built || !X) return;
    for (var i = 0; i < list.length; i++) {
      if (list[i][3] !== GEN || list[i][4]) continue;
      var key = list[i][0], idx = list[i][1], im = layers[key], id = key + ":" + idx, sv = HIDDEN[id] || BROKEN[id], a = sv || im.instanceMatrix.array, o = sv ? 0 : idx * 16;
      if (!a[o] && !a[o + 2] && !a[o + 5]) continue;
      panelUnfile(key, idx, a[o + 12], a[o + 14]);
      var p = X.pt(a[o + 12], a[o + 14]), u = X.dir(a[o], a[o + 2]), w = X.dir(a[o + 8], a[o + 10]);
      a[o] = u[0]; a[o + 2] = u[1]; a[o + 8] = w[0]; a[o + 10] = w[1]; a[o + 12] = p[0]; a[o + 14] = p[1];
      if (sv) { var ck = Math.floor(p[0] / PCELL) * 100003 + Math.floor(p[1] / PCELL), l = pgrid.get(ck); if (!l) pgrid.set(ck, l = []); l.push(LAYER_KEYS.indexOf(key) * PPACK + idx); }
      else { panelFile(key, idx, im); im.instanceMatrix.needsUpdate = true; im.boundingSphere = null; }
    }
  };
  CBZ.cityInteriorGlowDrop = function (list) {
    if (!list || !built) return;
    if (!__clearM) { __clearM = new THREE.Matrix4(); __clearP = new THREE.Vector3(); }
    for (var i = 0; i < list.length; i++) {
      if (list[i][3] !== GEN || list[i][4]) continue;             // (from before a reset, or gone already: the place is somebody else's)
      list[i][4] = true;
      var key = list[i][0], idx = list[i][1], im = layers[key], id = key + ":" + idx, a = HIDDEN[id] || BROKEN[id], o = 0;
      if (!a) { a = im.instanceMatrix.array; o = idx * 16; }
      panelUnfile(key, idx, a[o + 12], a[o + 14]);
      delete HIDDEN[id]; delete BROKEN[id]; delete KEEP[id];
      __clearM.makeScale(0, 0, 0); im.setMatrixAt(idx, __clearM); im.instanceMatrix.needsUpdate = true;
      (FREE[key] || (FREE[key] = [])).push(idx); total--;
    }
    if (made.length > 2 * total + 512) made = made.filter(function (q) { return !q[4]; });
  };

  /* PUBLIC: add a readability panel for one opening. Pooled by default. */
  CBZ.cityInteriorGlow = function (parent, x, y, z, w, h, faceNormal, opts) {
    if (!build()) return null;
    if (total >= MAX_INSTANCES) return null;   // capped — silently no-op
    opts = opts || {};
    var key = keyFor(opts);
    var im = layers[key];
    var again = FREE[key] && FREE[key].length ? FREE[key].pop() : -1;       // a place somebody left (cityInteriorGlowDrop)
    var idx = again >= 0 ? again : counts[key];
    if (idx >= LAYER_MAX) return null;

    // outward normal (Vector3 or {x,z}); default +Z
    var nx = 0, nz = 1;
    if (faceNormal) {
      nx = faceNormal.x || 0;
      nz = (faceNormal.z != null ? faceNormal.z : (faceNormal.y || 0));
    }
    var nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;

    // Position: shove the panel slightly INTO the wall along -normal so it sits
    // behind the glass and reads as the room, not a sticker on the facade.
    var inset = opts.inset != null ? opts.inset : DEFAULT_INSET;
    var px = x - nx * inset, py = y, pz = z - nz * inset;

    // Orient the +Z plane to face back OUT through the opening (toward +normal),
    // and scale to fill the opening (a touch oversize hides the frame edges).
    _v.set(nx, 0, nz);                 // already unit length (normalized above)
    _q.setFromUnitVectors(_AXIS_Z(), _v);
    _m.compose(_e.set(px, py, pz), _q, _scale(w * 1.04, h * 1.04));
    im.setMatrixAt(idx, _m);
    panelFile(key, idx, im);
    /* the dark-room pool a broken window uses is made with the first panel,
       not by the first break: empty (count 0, 64 KB), in the scene before
       play so its program ("cityBrokenWindowRoom1") is compiled by the
       warm-up and not inside the first explosion's frame */
    if (!roomIM) { try { ensureRooms(parent); } catch (e) {} }

    if (again < 0) counts[key] = idx + 1;
    if (idx + 1 > im.count) im.count = idx + 1;
    if (opts.keep) KEEP[key + ":" + idx] = true; else delete KEEP[key + ":" + idx];
    /* A SHOP'S OWN ROOM (opts.room): { sill, over, deep, left, right, look }, metres from this pane's edges and middle to the
       floor, the ceiling, the back wall and the side walls of the room that is really there, so all the panes of a front look
       into the same one; look 0..15 what sort of a shop. The rest of the windows have rooms from their place (roomColor): a home's,
       or with opts.office a floor of desks. */
    var ro = opts.room, ra = im.geometry.attributes.aRoom, rq = idx * 4;
    ra.array[rq] = opts.clear ? 1 : 0; ra.array[rq + 1] = ro ? packRoomSize(ro) : 0; ra.array[rq + 2] = ro ? -Math.max(0.3, ro.left) : opts.office ? 1 : 0; ra.array[rq + 3] = ro ? Math.max(0.3, ro.right) : 0;
    roomSent(ra, rq, 4);
    made.push([key, idx, ++SEQ, GEN, false]);           // layer, place, number, world, gone
    im.instanceMatrix.needsUpdate = true;
    im.boundingSphere = null;          // grown: three re-measures it for culling
    total++;

    // First time a layer gets an instance, attach it. THE COMMENT ABOVE SAID
    // "under the city root"; THE CODE ATTACHED IT TO THE BUILDING.
    //
    // OWNER (screenshot): dark slab boxes on a glass tower's curtain wall, one
    // per bay across several floors, at the window head/sill line, some ANGLED
    // and standing proud of the glass. That is these panels, and this line is
    // why. Every instance matrix above is composed from WORLD coordinates —
    // buildings.js:2951 passes `wx = ox + cx, wz = oz + cz` — but the pool is a
    // SHARED InstancedMesh parented to whichever building group happened to
    // register first, and a building group is TRANSLATED
    // (`bgroup.position.set(ox, 0, oz)`, buildings.js:2279). So every interior
    // panel in the city was displaced by +(ox0, 0, oz0), the first building's
    // origin. The Y offset is 0, which is exactly why this was so easy to miss
    // and so ugly: the panels kept their correct window-band HEIGHTS, so they
    // landed at plausible sill/head lines on OTHER buildings, wearing the yaw
    // of the facade they came from — hence "angled" — and outside the host's
    // glass rather than behind it. Unlit MeshBasicMaterial in the coolDark /
    // warmDark day tints reads as a dark grey slab, which is what got called
    // an AC unit.
    //
    // buildings.js already solved this for its own pooled panes and wrote down
    // the reason (buildings.js:226-232): "parent the pools to the city root
    // (the building groups' parent) so they inherit the mode-visibility toggle.
    // Records hold WORLD coords and the root is at identity ... so no
    // re-basing." Same records, same requirement, same answer.
    //
    // THE ANCHOR IS ABSOLUTE, NOT A HOP. The first cure for this was
    // `parent.parent` — one level up from the building group. That is RIGHT
    // TODAY only because every one of the ~12 cityMakeBuilding callers happens
    // to hand `city.root` in as its root, so a building group is always
    // exactly one level under identity. It is a relative fix to an absolute
    // requirement: nest a building group one level deeper (a district group, a
    // town group, a demolition holder) and the hop silently lands on a
    // TRANSLATED node and the whole disease comes back, in the same silent way,
    // with no error anywhere. So we do not count levels — we look for the
    // property the records actually need: identityHost walks the real ancestor
    // chain and returns the DEEPEST node whose accumulated transform is still
    // identity. For today's world that IS city.root (so the mode-visibility
    // toggle still owns these panels and nothing changes), and for any future
    // nesting it is still the correct node by construction.
    if (!im.parent) {
      var host = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || (parent ? (identityHost(parent) || parent) : null);
      if (host && host.add) host.add(im);
    }

    // force a night re-apply next tick so the new panel gets the right tint
    nightApplied = -1;
    return { layer: key, index: idx };
  };

  function packRoomSize(r) {
    var c = function (v, a, b) { return Math.max(a, Math.min(b, Math.round(v))); };
    return c(r.over * 10, 0, 31) * 20000 + c(r.deep * 10, 15, 199) * 100 + c(r.sill * 100, 0, 99) + (c(r.look || 0, 0, 15) + 0.5) / 16;
  }

  /* ---- THE VEIL: FROM THE PAINTED ROOM TO THE REAL ONE ----------------------
     OWNER: "I go into a store, I walk in the door, and I can see the store
     generate when I walk in, which is so stupid."
     A real room was put behind the glass nine metres off, and its painting
     taken out of the window in the same picture: one saw a room of nothing
     fill up, or a painting swap for it. Now the painting lies in the window
     past VEIL.far metres from the eye, and thins with every step from there to
     VEIL.near, where the window is clear: two rooms of one size lie over each
     other and one becomes the other while he walks ten metres. But it thins
     only where the room behind it is WHOLE (`clear`, said by city/fitout.js for a floor that
     stands with its goods and its people); a room that is late keeps its
     painting, and lets it go over most of a second when it is done.
     So whatever is made, changed or taken away behind a window goes on where
     the window is still a painting: past VEIL.far, or before `clear`.
       CBZ.roomVeil                    { near, far }: metres from the eye
       CBZ.cityInteriorGlowClear(minX, maxX, y0, y1, minZ, maxZ, on, now)
                                       the floor in this box is whole (on) or
                                       is not; now: at once (nobody can see it) */
  var PHONE = !!CBZ.isMobileDevice;
  var VEIL = CBZ.roomVeil = PHONE ? { near: 26, far: 34 } : { near: 40, far: 52 };
  // how far off a house is, of him or of the lens, whichever is nearer (metres from its walls; b null: from a middle and 8 m)
  CBZ.houseOff = function (b, cx, cz) {
    var P = CBZ.player && CBZ.player.pos, E = CBZ.sight ? CBZ.sight() : null, a = b && +b.frameYaw || 0, c = Math.cos(a), n = Math.sin(a), hw = b && b.w > 0 ? b.w / 2 : 8, hd = b && b.d > 0 ? b.d / 2 : 8;
    var one = function (x, z) { var dx = x - cx, dz = z - cz; return Math.hypot(Math.max(0, Math.abs(dx * c - dz * n) - hw), Math.max(0, Math.abs(dx * n + dz * c) - hd)); };
    return Math.min(P ? one(P.x, P.z) : 1e9, E ? Math.hypot(one(E.x, E.z), Math.max(0, E.y - (P ? P.y || 0 : 0) - 9)) : 1e9);
  };
  // the way he makes while a room is made (two and a half seconds of it)
  CBZ.roomLead = function () { var v = CBZ.sight ? Math.abs(CBZ.sight().speed || 0) : 0; return v > 26 ? 0 : v * 2.5; };
  /* THE HOUSE HE IS MAKING FOR. A room is made by six hands (its boxes, its fit-out, its goods, its displays, its keeper, its
     merged furniture), each with a line of its own, and each took the house that was nearest to him: along a street of shops
     that is the one he walks past. And the fit-out, the longest of them, stood behind every walker's clothes and every car
     until it was done, for it was never called forward (city/fitout.js make). city/fitout.js says four times a second which
     street door he comes to first, by where he goes, where he looks when he stands, and where a braking car will stop; all
     six ask here.
       CBZ.roomGoal            { b, g, eta, press }: its record, its group, seconds to its door; press: he has his hand on it
       CBZ.roomIsGoal(b)       is it this house
       CBZ.roomRank(b, off)    its place in the line of pieces (core/loop.js first): -1 before all, 0, or null, where it is
       CBZ.roomPace(b, off)    thousandths of a second it may have of a step */
  var GOAL = CBZ.roomGoal = { b: null, g: null, eta: 1e9, press: 0 }, SOON = 14;
  CBZ.roomIsGoal = function (b) { return !!(GOAL.b && b && (b === GOAL.b || GOAL.g && b.group === GOAL.g)); };
  CBZ.roomRank = function (b, off) { return GOAL.b && GOAL.eta < SOON ? (CBZ.roomIsGoal(b) ? -1 : off < 26 ? 0 : null) : off < 9 ? -1 : off < 26 ? 0 : null; };
  CBZ.roomPace = function (b, off) {
    var l = CBZ.stepLoad ? CBZ.stepLoad() : 0, soon = GOAL.b && GOAL.eta < SOON;
    if (soon && CBZ.roomIsGoal(b)) return GOAL.press > performance.now() ? 9 : GOAL.eta < 5 || off < 7 ? 6 : l > 1 ? 4 : 5;
    return off < 7 && !soon ? 6 : l > 1 ? 1.2 : l ? 2 : 3.5;
  };
  // whoever has a part in a room (goods, displays, a keeper): due(b, lot, k, L) -> 2 it is on its way, true it may come, false;
  // now(p, b, lot, k, L): he was set down at p, do it at once (city/fitout.js roomHere; b is null where no house is known)
  CBZ.roomParts = [];
  CBZ.roomPart = function (due, now) { due.now = now || null; CBZ.roomParts.push(due); };
  var U_VEIL = { value: null }, thin = [];
  function clearTo(im, i, v) {
    var a = im.geometry.attributes.aRoom; if (a.array[i * 4] === v) return;
    a.array[i * 4] = v; roomSent(a, i * 4, 1);
  }
  // (a few numbers go to the GPU, not the layer's 96 KB: every write of this attribute says which)
  function roomSent(a, at, n) {
    if (a.updateRanges.length > 96) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); } else a.addUpdateRange(at, n);
    a.needsUpdate = true;
  }
  CBZ.cityInteriorGlowClear = function (minX, maxX, y0, y1, minZ, maxZ, on, now, mine) {       // mine(x, z): in a crooked house's own walls
    var n = standIns(minX, maxX, y0, y1, minZ, maxZ, on), to = on ? 1 : 0;
    if (!built) return n;
    eachPanelIn(minX, maxX, minZ, maxZ, function (k, im, i) {
      var id = k + ":" + i, sv = HIDDEN[id] || BROKEN[id], a = sv || im.instanceMatrix.array, o = sv ? 0 : i * 16;
      if (KEEP[id] || a[o + 12] < minX || a[o + 12] > maxX || a[o + 14] < minZ || a[o + 14] > maxZ || a[o + 13] < y0 || a[o + 13] > y1 || mine && !mine(a[o + 12], a[o + 14])) return;
      for (var q = thin.length - 1; q >= 0; q--) if (thin[q].im === im && thin[q].i === i) thin.splice(q, 1);
      if (now || sv) clearTo(im, i, to); else if (im.geometry.attributes.aRoom.array[i * 4] !== to) thin.push({ im: im, i: i, to: to });
      n++;
    });
    return n;
  };
  // what sort of a shop looks out of these panes (the shell does not know its trade: whoever lets the floor says it)
  CBZ.cityInteriorGlowLook = function (minX, maxX, minZ, maxZ, look) {
    if (!built) return;
    eachPanelIn(minX, maxX, minZ, maxZ, function (k, im, i) {
      var a = im.instanceMatrix.array, o = i * 16, ra = im.geometry.attributes.aRoom, v = ra.array[i * 4 + 1];
      if (!(v > 0) || a[o + 12] < minX || a[o + 12] > maxX || a[o + 14] < minZ || a[o + 14] > maxZ) return;
      var w = Math.floor(v) + (Math.max(0, Math.min(15, look | 0)) + 0.5) / 16; if (w === v) return;
      ra.array[i * 4 + 1] = w; roomSent(ra, i * 4 + 1, 1);
    });
  };
  function thinOut(dt) {
    for (var q = thin.length - 1; q >= 0; q--) {
      var T = thin[q], v = T.im.geometry.attributes.aRoom.array[T.i * 4], s = Math.min(0.1, dt || 0.016) / 0.7;
      v = T.to > v ? Math.min(T.to, v + s) : Math.max(T.to, v - s);
      clearTo(T.im, T.i, v); if (v === T.to) thin.splice(q, 1);
    }
  }

  // tiny matrix helpers that avoid re-allocating constant vectors per call
  var __axisZ = null, __scaleV = null;
  function _AXIS_Z() { if (!__axisZ) __axisZ = new THREE.Vector3(0, 0, 1); return __axisZ; }
  function _scale(sx, sy) { if (!__scaleV) __scaleV = new THREE.Vector3(); return __scaleV.set(sx, sy, 1); }

  /* PUBLIC: A BLAST OPENED THE FACADE — the fake interior must stop pretending.

     These panels are the arch-viz trick: one flat plane 0.18 m behind each
     opening, painted with a room-depth gradient, that reads as a furnished
     room ONLY while there is glass and a frame in front of it. Blow the bay
     open (city/buildings.js carveHole) and the trick is standing in the hole
     with nothing in front of it — MEASURED on an 8-storey office after a
     missile: a flat tan billboard, banded like brick, filling the breach
     across two storeys, in front of the real floor slabs the blast just
     exposed. The illusion has to be removed with the wall it was hiding
     behind.

     Zero the instance scale for every panel whose centre lies in the world box
     (an InstancedMesh has no per-instance visibility; a zero-scale matrix is
     the cheap, allocation-free equivalent, and it keeps every other index
     stable). cityInteriorGlowReset restores the whole pool on a new run, the
     same way every other pooled record in the city comes back.

     Returns how many it cleared, so a caller/gate can assert it happened. */
  /* A CLEARED BOX IS A REAL INTERIOR (the executive suite, a blasted-open
     storey): a window that breaks inside one later must not get the dark
     stand-in room either. Shooting out a pane of the 50th-floor suite put a
     brown box behind the hole, walling the real office off from the street. */
  var REAL_REGIONS = [];
  CBZ.cityInteriorGlowClearBox = function (minX, maxX, y0, y1, minZ, maxZ) {
    REAL_REGIONS.push([minX, maxX, y0, y1, minZ, maxZ]);
    if (roomIM && !built) roomsInBox(minX, maxX, y0, y1, minZ, maxZ, function (r, i) { r.dead = true; r.hidden = true; roomShow(r); rooms.splice(i, 1); });
    if (!built || !ensureThree()) return 0;
    if (!__clearM) { __clearM = new THREE.Matrix4(); __clearP = new THREE.Vector3(); }
    var cleared = 0;
    // a panel a fit-out has HIDDEN is zeroed already; blasting its bay must also
    // forget the saved matrix, or walking away would restore it into the breach
    for (var id in HIDDEN) {
      var sv = HIDDEN[id];
      if (sv[12] < minX || sv[12] > maxX || sv[14] < minZ || sv[14] > maxZ || sv[13] < y0 || sv[13] > y1) continue;
      delete HIDDEN[id]; cleared++;
    }
    for (var bid in BROKEN) {
      var bv = BROKEN[bid];
      if (bv[12] < minX || bv[12] > maxX || bv[14] < minZ || bv[14] > maxZ || bv[13] < y0 || bv[13] > y1) continue;
      delete BROKEN[bid];
    }
    if (roomIM) roomsInBox(minX, maxX, y0, y1, minZ, maxZ, function (r, i) { r.dead = true; r.hidden = true; roomShow(r); rooms.splice(i, 1); });
    eachPanelIn(minX, maxX, minZ, maxZ, function (k, im, i) {
      im.getMatrixAt(i, __clearM);
      __clearP.setFromMatrixPosition(__clearM);
      if (__clearP.x < minX || __clearP.x > maxX) return;
      if (__clearP.z < minZ || __clearP.z > maxZ) return;
      if (__clearP.y < y0 || __clearP.y > y1) return;
      if (__clearM.elements[0] === 0 && __clearM.elements[5] === 0) return;   // already cleared
      __clearM.makeScale(0, 0, 0);
      im.setMatrixAt(i, __clearM);
      im.instanceMatrix.needsUpdate = true;
      cleared++;
    });
    return cleared;
  };
  var __clearM = null, __clearP = null;

  /* PUBLIC: A REAL ROOM IS BEHIND THIS GLASS NOW — hide the painting of one.

     city/fitout.js builds the actual interior of the storey you walk up to
     (floor, walls, ceiling, lamps, furniture). With the panel still hung 0.18 m
     inside every window, that finished room could never be seen from the
     street: you looked at a 96%-opaque gradient of a room in front of the
     room. hide=true zero-scales every panel whose centre is in the box and
     SAVES its matrix; hide=false puts back exactly what it saved (and only
     that) when the fit-out frees the floor. Returns the count touched. */
  var HIDDEN = {};                      // "layer:index" -> saved matrix elements
  CBZ.cityInteriorGlowHideBox = function (minX, maxX, y0, y1, minZ, maxZ, hide, all) {       // all: a bay's and a dormer's own panes too (the house is not there yet)
    var n2 = standIns(minX, maxX, y0, y1, minZ, maxZ, hide);
    if (!built || !ensureThree()) return n2;
    if (!__clearM) { __clearM = new THREE.Matrix4(); __clearP = new THREE.Vector3(); }
    eachPanelIn(minX, maxX, minZ, maxZ, function (k, im, i) {
      var id = k + ":" + i, sv = HIDDEN[id];
      if (BROKEN[id]) return;
      if (hide) {
        if (sv || KEEP[id] && !all) return;
        im.getMatrixAt(i, __clearM);
        var e = __clearM.elements;
        if (e[0] === 0 && e[5] === 0) return;                 // blasted / cleared
        if (e[12] < minX || e[12] > maxX || e[14] < minZ || e[14] > maxZ || e[13] < y0 || e[13] > y1) return;
        HIDDEN[id] = e.slice();
        __clearM.makeScale(0, 0, 0);
        im.setMatrixAt(i, __clearM);
      } else {
        if (!sv) return;
        if (sv[12] < minX || sv[12] > maxX || sv[14] < minZ || sv[14] > maxZ || sv[13] < y0 || sv[13] > y1) return;
        var keepHidden = false;
        for (var hr2 = 0; hr2 < HIDE_REGIONS.length; hr2++) {
          var q2 = HIDE_REGIONS[hr2];
          if (sv[12] >= q2[0] && sv[12] <= q2[1] && sv[13] >= q2[2] && sv[13] <= q2[3] && sv[14] >= q2[4] && sv[14] <= q2[5]) { keepHidden = true; break; }
        }
        if (keepHidden) return;
        for (var rr2 = 0; rr2 < REAL_REGIONS.length; rr2++) {
          var q3 = REAL_REGIONS[rr2];
          if (sv[12] >= q3[0] && sv[12] <= q3[1] && sv[13] >= q3[2] && sv[13] <= q3[3] && sv[14] >= q3[4] && sv[14] <= q3[5]) { keepHidden = true; break; }
        }
        if (keepHidden) { delete HIDDEN[id]; return; }
        __clearM.fromArray(sv);
        im.setMatrixAt(i, __clearM);
        delete HIDDEN[id];
      }
      im.instanceMatrix.needsUpdate = true; n2++;
    });
    return n2;
  };
  // the broken windows' rooms on this storey: the real one replaces them
  function standIns(minX, maxX, y0, y1, minZ, maxZ, hide) {
    var n2 = 0;
    if (hide) HIDE_REGIONS.push([minX, maxX, y0, y1, minZ, maxZ]);
    else for (var hr = HIDE_REGIONS.length - 1; hr >= 0; hr--) {
      var q = HIDE_REGIONS[hr];
      if (q[0] === minX && q[1] === maxX && q[2] === y0 && q[3] === y1 && q[4] === minZ && q[5] === maxZ) { HIDE_REGIONS.splice(hr, 1); break; }
    }
    if (roomIM) n2 += roomsInBox(minX, maxX, y0, y1, minZ, maxZ, function (r) {
      var h = hide ? true : inRegion(r);
      if (h !== r.hidden) { r.hidden = h; roomShow(r); }
    });
    return n2;
  }

  /* PUBLIC: whose lamp is on. Every panel in the box: share = 0 no light in any
     of them, 0..1 that share of them lit (at least one, the same ones every
     time), null what their layer says, which is how every window starts. The
     panel is flat, so its matrix's Z column is free to say it: length 1 as
     the layer, 0.5 off, 2 on (all zero is a panel that is gone, and stays
     gone). A panel the fit-out has hidden gets it for when it comes back.
     Nothing is written that did not change, and what did goes to the GPU once a
     second (a layer is 384 KB, and on a night somewhere somebody is always just
     going to bed). (city/household.js) */
  var lampDirty = [], lampAt = 0;
  function lampFlush() {
    if (!lampDirty.length) return;
    var now = CBZ.now || 0; if (now - lampAt < 1000 && now >= lampAt) return;
    lampAt = now;
    for (var i = 0; i < lampDirty.length; i++) lampDirty[i].instanceMatrix.needsUpdate = true;
    lampDirty.length = 0;
  }
  const _lampFound = [];
  CBZ.cityInteriorGlowLamp = function (minX, maxX, y0, y1, minZ, maxZ, share, inside) {      // inside(x, z, keep): which of them (keep: a bay's or a dormer's own pane)
    if (!built) return 0;
    const found = _lampFound; found.length = 0;
    var n = 0, pick = -1, low = 2;
    eachPanelIn(minX, maxX, minZ, maxZ, function (k, im, i) {
      var id = k + ":" + i; if (BROKEN[id]) return;
      var sv = HIDDEN[id], a = sv || im.instanceMatrix.array, o = sv ? 0 : i * 16;
      if (a[o] === 0 && a[o + 5] === 0) return;
      if (a[o + 12] < minX || a[o + 12] > maxX || a[o + 14] < minZ || a[o + 14] > maxZ || a[o + 13] < y0 || a[o + 13] > y1 || inside && !inside(a[o + 12], a[o + 14], !!KEEP[id])) return;
      var s = Math.sin(a[o + 12] * 12.9898 + a[o + 13] * 78.233 + a[o + 14] * 37.719) * 43758.5453, h = s - Math.floor(s);
      if (h < low) { low = h; pick = found.length; }
      found.push([im, a, o, h, !!sv, im.geometry.attributes.aRoom.array[i * 4 + 1] > 0]);
    });
    for (var j = 0; j < found.length; j++) {
      var f = found[j], b = f[1], q = f[2], zx = b[q + 8], zy = b[q + 9], zz = b[q + 10], len = Math.sqrt(zx * zx + zy * zy + zz * zz);
      if (!(len > 1e-4)) continue;
      var want = share == null ? 1 : share > 0 && (f[3] < share || j === pick || f[5]) ? 2 : 0.5;      // (a shop's panes look into one room: all of them, or none)
      if (Math.abs(len - want) < 0.01) continue;
      b[q + 8] = zx / len * want; b[q + 9] = zy / len * want; b[q + 10] = zz / len * want; n++;
      if (!f[4] && lampDirty.indexOf(f[0]) < 0) lampDirty.push(f[0]);
    }
    return n;
  };

  /* ---- A BROKEN WINDOW: THE PAINTING COMES OUT, A ROOM GOES IN ------------

     OWNER: "Sometimes when I break a window, there's just this gray slab that
     replaces the window. It's really dumb."

     The slab was the panel above. It is a picture of a room for looking at
     THROUGH GLASS: 96% opaque, unlit, mid-grey by day, 12 cm behind the pane.
     Shoot the pane out and nothing hides what it is. Only a successful wall
     carve (buildings.js's old tryWindowOpening) ever took it down, and that
     carve failed on the second window of a wall, outside the city mode, past
     its queue cap. MEASURED in the lab (kit window-break): the third window
     shot on a brick storey, a grey #998975 sheet at 0.12 m in.

     And taking the panel down is not enough on its own: a city shell is
     hollow behind its windows (the fit-out builds a real storey only within
     9 m), so the hole then showed the shell's far wall 5-26 m away, lit by
     the sun as if it stood outdoors: another flat grey.

     So a broken window gets a ROOM: one inward-facing box behind the opening,
     3.2 m deep, a metre wider than the window on each side (an oblique look
     meets its side wall, never the void), floor to ceiling of the storey,
     coloured like a room with the lights off by day (floor brightest by the
     window, the back corners darkest) and a strip fitting on the ceiling.
     Unlit (MeshBasic), so the sun never flattens it; inward faces only, so
     from outside its walls and from inside the building it is invisible.
     Every room is one instance of one unit box: a city of broken windows is
     one draw call. A window that breaks next to an open room widens it.

     THAT BOX IS FOR HOUSES NOBODY FITTED OUT. OWNER: "I break a window and jump
     into a apt unit in frontier and it's super bare weird glitchy looking."
     It stood in the hole of a flat too, three brown walls and nothing in them,
     for as long as one was outside: upstairs that was always, a storey was
     only ever furnished for somebody who was in the house. Now the fit-out is
     asked first (CBZ.fitoutPane): it makes the storey a broken window looks
     into, and until that is whole the painting stays where it was, a room of
     the same size with its things in it. Then the painting of that one window
     goes, and what is behind it is what one climbs into.

     A blast's ClearBox takes the rooms with the wall; CBZ.cityInteriorMend()
     (buildings.js's re-glaze) puts every panel back and drops every room. */
  var ROOM_MAX = 1024, ROOM_DEPTH = 3.2, ROOM_SIDE = 1.0;
  var roomGeo = null, roomMat = null, roomIM = null;
  var rooms = [];                 // live: {nx, nz, fixed, u0, u1, y0, y1, idx, hidden}
  var roomNext = 0;               // ring cursor once the pool is full
  var BROKEN = {};                // "layer:index" -> saved panel matrix (a broken window's painting)
  var HIDE_REGIONS = [];          // the fit-out's live floors: new rooms inside one start hidden

  function lin(hex) { var c = new THREE.Color(hex); if (c.convertSRGBToLinear) c.convertSRGBToLinear(); return c; }
  function buildRoomGeo() {
    // unit room: x -0.5..0.5 (across the window), y 0..1 (floor..ceiling),
    // z -1..0 (deep..the glass plane). Faces point INTO the room.
    var P = [], C = [];
    function quad(a, b, c, d, ca, cb, cc, cd, want) {
      // wind so the face's normal is `want`
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var flip = nx * want[0] + ny * want[1] + nz * want[2] < 0;
      var tri = flip ? [[a, ca], [c, cc], [b, cb], [a, ca], [d, cd], [c, cc]] : [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]];
      for (var i = 0; i < 6; i++) { P.push(tri[i][0][0], tri[i][0][1], tri[i][0][2]); C.push(tri[i][1].r, tri[i][1].g, tri[i][1].b); }
    }
    var floorNear = lin(0x6a6156), floorFar = lin(0x37322d);
    var backLow = lin(0x37312b), backHigh = lin(0x5a5148);
    var sideNear = lin(0x544c43), sideFar = lin(0x2e2a26), sideTopNear = lin(0x463f38);
    var ceilNear = lin(0x3e3832), ceilFar = lin(0x4a433b);
    var strip = lin(0xfff4dc);
    var L = -0.5, R = 0.5;
    // floor (y=0, normal +y): light by the window, falling off to the back
    quad([L, 0, 0], [R, 0, 0], [R, 0, -1], [L, 0, -1], floorNear, floorNear, floorFar, floorFar, [0, 1, 0]);
    // ceiling (y=1, normal -y): lifted toward the back by the fitting's spill
    quad([L, 1, 0], [R, 1, 0], [R, 1, -1], [L, 1, -1], ceilNear, ceilNear, ceilFar, ceilFar, [0, -1, 0]);
    // back wall (z=-1, normal +z): the strip's wash on its upper half
    quad([L, 0, -1], [R, 0, -1], [R, 1, -1], [L, 1, -1], backLow, backLow, backHigh, backHigh, [0, 0, 1]);
    // side walls (normals inward)
    quad([L, 0, 0], [L, 0, -1], [L, 1, -1], [L, 1, 0], sideNear, sideFar, sideFar, sideTopNear, [1, 0, 0]);
    quad([R, 0, 0], [R, 0, -1], [R, 1, -1], [R, 1, 0], sideNear, sideFar, sideFar, sideTopNear, [-1, 0, 0]);
    // the ceiling fitting: a strip across the room ~1.5 m in (where a look up
    // from the street lands past the window head), a hair under the board
    quad([-0.24, 0.993, -0.42], [0.24, 0.993, -0.42], [0.24, 0.993, -0.5], [-0.24, 0.993, -0.5], strip, strip, strip, strip, [0, -1, 0]);
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    return g;
  }
  /* The room behind a broken window is one instanced pool built by the first
     pane that breaks: its program (an unlit instanced box with its own
     distance cut) linked on that frame. Declared so it is built and linked
     while the player stands at spawn (core/fxwarm.js, THE DECLARED WARM SETS). */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "broken-window-rooms", order: 14,
    ready: function () { return !!(CBZ.game && CBZ.game.mode === "city" && CBZ.scene); },
    make: function () { return ensureRooms(null) ? [roomIM] : []; },
  });
  function ensureRooms(parent) {
    if (roomIM) {
      if (!roomIM.parent) {
        var h0 = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || (parent ? (identityHost(parent) || parent) : CBZ.scene);
        if (h0 && h0.add) h0.add(roomIM);
      }
      return true;
    }
    if (!ensureThree()) return false;
    roomGeo = buildRoomGeo();
    roomMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide, fog: true });
    roomMat.customProgramCacheKey = function () { return "cityBrokenWindowRoom1"; };
    roomMat.onBeforeCompile = function (sh) {
      sh.uniforms.uGlowEye = U_GLOW_EYE;
      sh.uniforms.uGlowMaxDist = U_GLOW_MAX_DIST;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGlowW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n#ifdef USE_INSTANCING\n  vGlowW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;\n#else\n  vGlowW = (modelMatrix * vec4(position, 1.0)).xyz;\n#endif");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGlowW;\nuniform vec3 uGlowEye;\nuniform float uGlowMaxDist;")
        .replace("#include <clipping_planes_fragment>", "if (length(vGlowW.xz - uGlowEye.xz) > uGlowMaxDist || (uGlowEye.y > 70.0 && (uGlowEye.y - vGlowW.y) > uGlowMaxDist)) discard;\n#include <clipping_planes_fragment>");
    };
    roomIM = new THREE.InstancedMesh(roomGeo, roomMat, ROOM_MAX);
    roomIM.count = 0;
    roomIM.castShadow = false; roomIM.receiveShadow = false;
    // world-coordinate instances spread over the whole city: one sphere can't
    // bound them tightly, and a culled draw of a few hundred boxes saves nothing
    roomIM.frustumCulled = false;
    roomIM.name = "cityBrokenWindowRooms";
    roomIM.userData.worldSpacePool = "cityBrokenWindowRooms";
    roomIM.visible = false;          // (shown by its first room: an empty pool is still walked and bound)
    var host = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || (parent ? (identityHost(parent) || parent) : CBZ.scene);
    if (host && host.add) host.add(roomIM);
    return true;
  }
  var _rm = null, _rq = null, _rp = null, _rs = null, _rz = null, _rn = null;
  function roomMatrix(r) {
    if (!_rm) { _rm = new THREE.Matrix4(); _rq = new THREE.Quaternion(); _rp = new THREE.Vector3(); _rs = new THREE.Vector3(); _rz = new THREE.Vector3(0, 0, 1); _rn = new THREE.Vector3(); }
    var uc = (r.u0 + r.u1) / 2, horiz = r.nz !== 0;
    _rp.set(horiz ? uc : r.fixed, r.y0, horiz ? r.fixed : uc);
    _rq.setFromUnitVectors(_rz, _rn.set(r.nx, 0, r.nz));
    _rs.set(r.u1 - r.u0, Math.max(0.5, r.y1 - r.y0), ROOM_DEPTH);
    return _rm.compose(_rp, _rq, _rs);
  }
  var _zero = null;
  function roomShow(r, inside) {
    if (!_zero) _zero = new THREE.Matrix4().makeScale(0, 0, 0);
    // A break can arrive after this frame's visibility pass.
    r.camIn = inside == null ? roomOccupied(r) : inside;
    roomIM.setMatrixAt(r.idx, (r.hidden || r.camIn || r.dead) ? _zero : roomMatrix(r));
    roomIM.instanceMatrix.needsUpdate = true;
  }
  // a room is WHERE ITS WINDOW IS: the middle of its open side, on the glass plane
  function roomFront(r) {
    var uc = (r.u0 + r.u1) / 2, horiz = r.nz !== 0;
    return { x: horiz ? uc : r.fixed, y: (r.y0 + r.y1) / 2, z: horiz ? r.fixed : uc };
  }
  function inRegion(r) {
    var c = roomFront(r);
    for (var i = 0; i < HIDE_REGIONS.length; i++) {
      var b = HIDE_REGIONS[i];
      if (c.x >= b[0] && c.x <= b[1] && c.y >= b[2] && c.y <= b[3] && c.z >= b[4] && c.z <= b[5]) return true;
    }
    return false;
  }
  // zero the painted panel(s) standing in this opening, saving them for the mend
  function breakPanels(minX, maxX, y0, y1, minZ, maxZ) {
    if (!built) return 0;
    if (!__clearM) { __clearM = new THREE.Matrix4(); __clearP = new THREE.Vector3(); }
    var n = 0;
    eachPanelIn(minX, maxX, minZ, maxZ, function (k, im, i) {
      var id = k + ":" + i;
      if (BROKEN[id]) return;
      var sv = HIDDEN[id];
      var e;
      if (sv) e = sv;                              // the fit-out hid it: the break owns it now
      else { im.getMatrixAt(i, __clearM); e = __clearM.elements; if (e[0] === 0 && e[5] === 0) return; }
      if (e[12] < minX || e[12] > maxX || e[14] < minZ || e[14] > maxZ || e[13] < y0 || e[13] > y1) return;
      BROKEN[id] = e.slice();
      if (sv) { delete HIDDEN[id]; return; }
      __clearM.makeScale(0, 0, 0);
      im.setMatrixAt(i, __clearM);
      im.instanceMatrix.needsUpdate = true; n++;
    });
    return n;
  }
  // the painting(s) a pane looks into: its middle `p` lies in their rectangle (whichever way the house is turned)
  function behind(p, fn) {
    if (!built) return;
    eachPanelIn(p.x - 5, p.x + 5, p.z - 5, p.z + 5, function (k, im, i) {
      var id = k + ":" + i, e = BROKEN[id] || HIDDEN[id] || null, a = e || im.instanceMatrix.array, o = e ? 0 : i * 16;
      var dx = p.x - a[o + 12], dy = p.y - a[o + 13], dz = p.z - a[o + 14];
      var ww = a[o] * a[o] + a[o + 2] * a[o + 2], hh = a[o + 5] * a[o + 5], nn = Math.hypot(a[o + 8], a[o + 10]); if (!(ww > 0 && hh > 0 && nn > 0)) return;
      if (Math.abs(dx * a[o] + dz * a[o + 2]) > ww * 0.52 || Math.abs(dy * a[o + 5]) > hh * 0.52 || Math.abs(dx * a[o + 8] + dz * a[o + 10]) > nn * 0.8) return;
      fn(id, im, i, a, o);
    });
  }
  /* PUBLIC (city/fitout.js): the real room behind this broken window stands (on: its painting goes) or is let go of again,
     far off (the painting is back in the hole). */
  CBZ.cityInteriorPane = function (w, on) {
    if (!w || !w.at || !ensureThree()) return;
    if (!__clearM) { __clearM = new THREE.Matrix4(); __clearP = new THREE.Vector3(); }
    w.open = !!on;
    if (on && w.room) CBZ.cityInteriorMend(w);
    for (var q = 0; q < w.at.length; q++) behind(w.at[q], function (id, im, i, a, o) {
      if (on ? BROKEN[id] : !BROKEN[id]) return;
      if (on) { BROKEN[id] = Array.prototype.slice.call(a, o, o + 16); delete HIDDEN[id]; __clearM.makeScale(0, 0, 0); }
      else { __clearM.fromArray(BROKEN[id]); delete BROKEN[id]; }
      im.setMatrixAt(i, __clearM); im.instanceMatrix.needsUpdate = true;
    });
  };
  /* PUBLIC: a window broke. w = { horiz, out (+1/-1 along the face normal),
     fixed (the glass plane, world), u0, u1 (its span along the face, world),
     y0, y1 (the opening), fy0, fy1 (its storey's floor and ceiling) },
     parent = any node of the building (the pool hangs off its identity host).
     Idempotent per window record. Returns the room record. */
  CBZ.cityInteriorBreak = function (w, parent, at) {
    if (!w) return null;
    if (at && !w.room && !w.furnished && CBZ.fitoutPane) {
      var own = true; behind(at, function (id) { if (KEEP[id]) own = false; });       // (a dormer's or a bay's: there is nothing behind those)
      if (own && CBZ.fitoutPane(w, at)) return null;
    }
    if (w.room) return w.room;
    if (!ensureThree()) return null;
    var nx = w.horiz ? 0 : w.out, nz = w.horiz ? w.out : 0;
    // the painting in this opening (its centre is the opening's centre, 0.2-0.3 m in)
    var ux0 = w.u0 - 0.05, ux1 = w.u1 + 0.05, f0 = w.fixed - 0.7, f1 = w.fixed + 0.7;
    w.panels = breakPanels(w.horiz ? ux0 : f0, w.horiz ? ux1 : f1, w.y0 - 0.1, w.y1 + 0.1, w.horiz ? f0 : ux0, w.horiz ? f1 : ux1);
    if (w.furnished) return null;               // a real room is already behind this glass
    {
      var cxw = w.horiz ? (w.u0 + w.u1) / 2 : w.fixed - nx * 0.5, czw = w.horiz ? w.fixed - nz * 0.5 : (w.u0 + w.u1) / 2, cyw = (w.y0 + w.y1) / 2;
      for (var rr = 0; rr < REAL_REGIONS.length; rr++) {
        var q = REAL_REGIONS[rr];
        if (cxw >= q[0] && cxw <= q[1] && cyw >= q[2] && cyw <= q[3] && czw >= q[4] && czw <= q[5]) return null;
      }
    }
    if (!ensureRooms(parent)) return null;
    roomIM.visible = true;
    var y0 = (w.fy0 != null ? w.fy0 : w.y0 - 0.9) + 0.015, y1 = w.fy1 != null ? w.fy1 : w.y1 + 0.4;   // floor a hair over the slab: never coplanar
    var u0 = w.u0 - ROOM_SIDE, u1 = w.u1 + ROOM_SIDE;
    // a room already open on this storey of this face, touching this window: widen it
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i];
      if (r.dead || r.nx !== nx || r.nz !== nz || Math.abs(r.fixed - w.fixed) > 0.35 || Math.abs(r.y0 - y0) > 0.3) continue;
      if (u0 > r.u1 + 0.2 || u1 < r.u0 - 0.2) continue;
      r.u0 = Math.min(r.u0, u0); r.u1 = Math.max(r.u1, u1);
      r.wins++;
      roomShow(r);
      w.room = r;
      return r;
    }
    var idx;
    if (roomIM.count < ROOM_MAX) idx = roomIM.count++;
    else {
      // full: the oldest room goes (its window keeps its hole and its teeth)
      idx = roomNext; roomNext = (roomNext + 1) % ROOM_MAX;
      for (var j = 0; j < rooms.length; j++) if (rooms[j].idx === idx) { rooms[j].dead = true; rooms.splice(j, 1); break; }
    }
    var rec = { nx: nx, nz: nz, fixed: w.fixed, u0: u0, u1: u1, y0: y0, y1: y1, idx: idx, hidden: false, wins: 1 };
    rec.hidden = inRegion(rec);
    rooms.push(rec);
    roomShow(rec);
    w.room = rec;
    return rec;
  };
  /* PUBLIC: re-glaze. Every broken window's panel comes back, every room goes.
     With a window record: just that window (a rebuilt building's panes). */
  CBZ.cityInteriorMend = function (w) {
    if (w) {
      var r = w.room;
      w.room = null;
      if (r && !r.dead && --r.wins <= 0) { r.dead = true; r.hidden = true; if (roomIM) roomShow(r); rooms.splice(rooms.indexOf(r), 1); }
      return;
    }
    if (built) {
      Object.keys(BROKEN).forEach(function (id) {
        var p = id.split(":"), im = layers[p[0]];
        if (!im) return;
        __clearM = __clearM || new THREE.Matrix4();
        im.setMatrixAt(+p[1], __clearM.fromArray(BROKEN[id]));
        im.instanceMatrix.needsUpdate = true;
      });
    }
    BROKEN = {};
    if (CBZ.fitoutPaneMend) CBZ.fitoutPaneMend(null);
    for (var i = 0; i < rooms.length; i++) rooms[i].dead = true;
    rooms.length = 0; roomNext = 0;
    if (roomIM) { roomIM.count = 0; roomIM.instanceMatrix.needsUpdate = true; }
  };
  CBZ.cityInteriorRoomsAudit = function () {
    var vis = 0;
    for (var i = 0; i < rooms.length; i++) if (!rooms[i].hidden) vis++;
    return { rooms: rooms.length, visible: vis, panelsBroken: Object.keys(BROKEN).length, capacity: ROOM_MAX };
  };
  // rooms whose centre lies in a world box: hide/show (fit-out) or drop (blast)
  function roomsInBox(minX, maxX, y0, y1, minZ, maxZ, fn) {
    var n = 0;
    for (var i = rooms.length - 1; i >= 0; i--) {
      var c = roomFront(rooms[i]);
      if (c.x < minX || c.x > maxX || c.z < minZ || c.z > maxZ || c.y < y0 || c.y > y1) continue;
      fn(rooms[i], i); n++;
    }
    return n;
  }

  /* PUBLIC: wipe everything (new run / island regen). */
  CBZ.cityInteriorGlowReset = function () {
    if (!built) return;
    Object.keys(layers).forEach(function (k) {
      var im = layers[k];
      im.count = 0;
      counts[k] = 0;
      if (im.parent) im.parent.remove(im);   // re-added on next register
    });
    total = 0; FREE = {}; KEEP = {}; made = []; GEN++; thin.length = 0;
    pgrid.clear();
    HIDDEN = {};
    CBZ.cityInteriorMend();
    BROKEN = {};
    HIDE_REGIONS.length = 0;
    REAL_REGIONS.length = 0;
    nightApplied = -1;
  };

  // ---- day/night ramp ------------------------------------------------------
  // A FEW shared-material writes, throttled, gated to city mode. The "Dark"
  // layers never ramp (vacant rooms stay dim); the "Lit" layers glow.
  function lerp(a, b, t) { return a + (b - a) * t; }

  function applyNight(n) {
    if (!built) return;
    // ease the ramp so windows "come on" around dusk, matching buildings.js's
    // hysteresis band (~0.45..0.6) rather than fading linearly all day.
    var glow = (n - 0.30) / 0.45; glow = glow < 0 ? 0 : glow > 1 ? 1 : glow;
    U_GLOW.value = glow * glow * (3 - 2 * glow);   // smoothstep
  }

  // ---- THE ROOM SHADER -----------------------------------------------------
  var U_GLOW = { value: 0 };      // 0 = daylight through the window .. 1 = night
  var U_GLOW_EYE = { value: THREE ? new THREE.Vector3() : { x: 0, y: 0, z: 0 } };
  var U_GLOW_MAX_DIST = { value: 2000 };
  var ROOM_VERT_HEAD = [
    "varying vec3 vRoomP;", "varying vec3 vRoomV;", "varying vec2 vRoomS;", "varying vec4 vRoomH;", "varying vec3 vRoomW;", "varying float vRoomLamp;",
    "attribute vec4 aRoom;", "varying vec4 vRoomT;", "varying vec3 vRoomU;",
  ].join("\n");
  var ROOM_VERT = [
    "{",
    "#ifdef USE_INSTANCING",
    "  mat4 rIM = instanceMatrix;",
    "#else",
    "  mat4 rIM = mat4(1.0);",
    "#endif",
    "  vec3 rAX = rIM[0].xyz, rAY = rIM[1].xyz, rAZ = rIM[2].xyz;",
    "  float rSX = max(length(rAX), 1e-4), rSY = max(length(rAY), 1e-4);",
    "  vec3 rUX = rAX / rSX, rUY = rAY / rSY, rUZ = normalize(rAZ);",
    "  vec3 rW = (modelMatrix * rIM * vec4(position, 1.0)).xyz;",
    "  vRoomW = rW;",
    "  vec3 rD = rW - cameraPosition;",
    "  vRoomV = vec3(dot(rD, rUX), dot(rD, rUY), dot(rD, rUZ));",
    "  vRoomP = vec3(position.x * rSX, position.y * rSY, 0.0);",
    "  vRoomS = vec2(rSX, rSY);",
    "  float rSZ = length(rAZ);",                                          // whose lamp is on (cityInteriorGlowLamp): below 0 the layer's own
    "  vRoomLamp = rSZ > 1.5 ? 1.0 : (rSZ > 0.75 ? -1.0 : 0.0);",
    "  float rI = floor(aRoom.y), rO = floor(rI / 20000.0), rD2 = floor((rI - rO * 20000.0) / 100.0);",      // packRoomSize
    "  vRoomT = vec4(aRoom.x, aRoom.y > 0.0 ? fract(aRoom.y) : -1.0, aRoom.zw);",
    "  vRoomU = vec3((rI - rO * 20000.0 - rD2 * 100.0) * 0.01, rD2 * 0.1, rO * 0.1);",
    "  vec3 rC = (modelMatrix * rIM[3]).xyz;",
    "  vRoomH = fract(sin(vec4(dot(rC, vec3(12.9898, 78.233, 37.719)), dot(rC, vec3(39.346, 11.135, 83.155)),",
    "                          dot(rC, vec3(73.156, 52.235, 9.151)), dot(rC, vec3(27.17, 91.03, 61.79)))) * 43758.5453);",
    "}",
  ].join("\n");
  var ROOM_FRAG_HEAD = [
    "#define ROOM_ROWS " + (PHONE ? 1 : 3),
    "varying vec3 vRoomP;", "varying vec3 vRoomV;", "varying vec2 vRoomS;", "varying vec4 vRoomH;", "varying vec3 vRoomW;", "varying float vRoomLamp;",
    "uniform float uGlow;", "uniform float uLit;", "uniform float uWarm;", "uniform vec3 uGlowEye;", "uniform float uGlowMaxDist;", "uniform vec2 uVeil;", "varying vec4 vRoomT;", "varying vec3 vRoomU;",
    // ray vs axis-aligned box, entering from outside: t of the near face (or -1)
    "float roomBox(vec3 o, vec3 r, vec3 lo, vec3 hi, out vec3 n) {",
    "  vec3 ir = 1.0 / r;",
    "  vec3 t0 = (lo - o) * ir, t1 = (hi - o) * ir;",
    "  vec3 tn = min(t0, t1), tf = max(t0, t1);",
    "  float a = max(max(tn.x, tn.y), tn.z), b = min(min(tf.x, tf.y), tf.z);",
    "  if (a > b || b < 0.0) return -1.0;",
    "  n = a == tn.x ? vec3(-sign(r.x), 0.0, 0.0) : a == tn.y ? vec3(0.0, -sign(r.y), 0.0) : vec3(0.0, 0.0, -sign(r.z));",
    "  return a;",
    "}",
    "vec3 roomColor() {",
    "  vec4 h = vRoomH;",
    "  float lampOn = vRoomLamp < -0.5 ? uLit : vRoomLamp;",
    "  float W = vRoomS.x, H = vRoomS.y;",
    "  vec3 o = vRoomP;",
    "  vec3 r = normalize(vRoomV);",
    "  r.z = min(r.z, -1e-3);",                              // always into the room
    "  r.x = abs(r.x) < 1e-4 ? 1e-4 : r.x; r.y = abs(r.y) < 1e-4 ? 1e-4 : r.y;",
    // the room: wider than its window, floor under the sill, ceiling over the head
    "  bool office = vRoomT.z > 0.5;",
    "  float hw = office ? W * 0.5 + 3.5 + h.x * 3.0 : max(W * 0.5 + 0.9 + h.x * 1.2, 1.7);",
    "  float sill = clamp(3.1 - H - 0.3, 0.05, 1.0);",
    "  float fy = -H * 0.5 - sill, cy = H * 0.5 + 0.3;",
    "  float D = office ? 7.5 + h.y * 4.0 : 4.0 + h.y * 3.5;",
    "  float cx = (h.w - 0.5) * 0.8;",                        // the room is not centred on every window
    "  float lx = -hw + cx, rx = hw + cx;",
    "  vec3 ir = 1.0 / r;",
    "  float tx = ((r.x > 0.0 ? rx : lx) - o.x) * ir.x;",
    "  float ty = ((r.y > 0.0 ? cy : fy) - o.y) * ir.y;",
    "  float tz = (-D - o.z) * ir.z;",
    "  float t = min(min(tx, ty), tz);",
    "  vec3 p = o + r * t;",
    "  int face = t == tz ? 0 : (t == ty ? (r.y > 0.0 ? 1 : 2) : 3);",   // 0 back, 1 ceiling, 2 floor, 3 side
    // palettes (linear): walls, floors
    "  vec3 wallA = mix(vec3(0.62, 0.60, 0.56), vec3(0.55, 0.58, 0.60), step(0.5, h.z));",
    "  if (! office) wallA = mix(wallA, h.w < 0.5 ? vec3(0.60, 0.52, 0.42) : vec3(0.42, 0.48, 0.44), step(0.7, h.z));",
    "  float fz = fract(h.z * 7.0);",
    "  vec3 flr = office ? mix(vec3(0.17, 0.18, 0.20), vec3(0.25, 0.24, 0.22), step(0.5, fz)) : mix(vec3(0.28, 0.17, 0.09), vec3(0.32, 0.30, 0.27), step(0.6, fz));",
    "  vec3 alb, n, self = vec3(0.0); bool fitting = false;",
    "  if (face == 0) { alb = wallA * 0.92; n = vec3(0.0, 0.0, 1.0); }",
    "  else if (face == 1) { alb = vec3(0.78, 0.77, 0.74); n = vec3(0.0, -1.0, 0.0); }",
    "  else if (face == 2) { alb = flr * (0.9 + 0.1 * step(0.5, fract(p.x * (! office && fz < 0.6 ? 5.0 : 1.6)))); n = vec3(0.0, 1.0, 0.0); }",
    "  else { alb = wallA; n = vec3(-sign(r.x), 0.0, 0.0); }",
    "  if (face != 1 && p.y < fy + 0.09) alb = vec3(0.70, 0.69, 0.66);",
    // a door in its frame on the back wall, or a picture in one
    "  if (face == 0) {",
    "    float dx = lx + 0.95 + h.w * (rx - lx - 1.9), q = abs(p.x - dx), hy = p.y - fy;",
    "    if (h.x > 0.45 && q < 0.53 && hy < 2.13) { alb = q > 0.45 || hy > 2.05 ? vec3(0.72, 0.71, 0.68) : mix(vec3(0.30, 0.20, 0.12), vec3(0.68, 0.67, 0.63), step(0.7, h.x));",
    "      vec2 g = vec2(abs(q - 0.22), abs(hy > 1.05 ? hy - 1.5 : hy - 0.55)); if (q < 0.45 && g.x < 0.15 && g.y < 0.36) alb *= g.x > 0.13 || g.y > 0.34 ? 0.6 : 0.9; }",
    "    else if (h.x <= 0.45) { vec2 g = vec2(abs(p.x - cx), abs(hy - 1.6)); if (g.x < 0.50 && g.y < 0.36) alb = g.x > 0.45 || g.y > 0.31 ? vec3(0.10, 0.08, 0.06) : mix(vec3(0.62), 0.15 + 0.4 * vec3(h.y, h.w, h.z), step(0.12, g.x + 0.3 * sin(hy * 9.0 + h.y * 6.0) * g.y)); }",
    "  }",
    "  if (office) {",
    /* A FLOOR OF DESKS: rows of them across the room, each a front, a top with paper on it, the back of a screen and a chair;
       tiles in the ceiling, and a light in every fourth */
    "    vec2 c4 = fract(vec2((p.x - cx) / 2.4 + 0.5, p.z / 2.4));",
    "    if (face == 1) { fitting = abs(c4.x - 0.5) < 0.13 && abs(c4.y - 0.5) < 0.25; vec2 g = fract(vec2((p.x - cx) / 0.6, p.z / 0.6)); if (g.x < 0.05 || g.y < 0.05) alb *= 0.8; }",
    "    if (face == 2 && p.z < -1.7) { float d1 = mod(-p.z - 1.7, 2.7); alb *= 1.0 - 0.5 * smoothstep(-0.1, 0.15, d1) * smoothstep(1.5, 0.9, d1); }",
    "    for (int i = 0; i < ROOM_ROWS; i++) {",
    "      float zi = -1.7 - 2.7 * float(i), k = h.w * 3.0 + 0.37 * float(i); if (zi < -D + 1.4) break;",
    "      vec3 q = o + r * ((zi - 1.15) * ir.z); float hy = q.y - fy, u = (q.x - cx) / 1.7 + k, f = abs(fract(u) - 0.45), tq = (zi - 1.15) * ir.z;",
    "      bool in1 = abs(q.x - cx) < hw - 0.5;",
    "      if (tq < t && in1 && f < 0.14 && hy > 0.42 && hy < 1.02 && fract(sin(floor(u) * 78.2 + h.z * 9.0) * 43.7) > 0.25) { t = tq; p = q; n = vec3(0.0, 0.0, 1.0); alb = vec3(0.07, 0.075, 0.085) * (0.7 + hy * 0.6); face = 4; fitting = false; }",
    "      tq = (fy + 0.74 - o.y) * ir.y; q = o + r * tq; u = (q.x - cx) / 1.7 + k; f = fract(u);",
    "      if (tq > 0.0 && tq < t && abs(q.x - cx) < hw - 0.5 && q.z < zi && q.z > zi - 0.8 && f < 0.90) { t = tq; p = q; n = vec3(0.0, 1.0, 0.0); alb = vec3(0.46, 0.40, 0.32); if (abs(f - 0.72) < 0.07 && abs(q.z - zi + 0.45) < 0.14 || abs(f - 0.13) < 0.05 && abs(q.z - zi + 0.3) < 0.12) alb = vec3(0.80); face = 4; fitting = false; }",
    "      tq = zi * ir.z; q = o + r * tq; hy = q.y - fy; u = (q.x - cx) / 1.7 + k; f = fract(u);",
    "      if (tq < t && abs(q.x - cx) < hw - 0.5) {",
    "        bool front = hy < 0.74 && hy > 0.10 && f < 0.90, scr = hy > 0.84 && hy < 1.18 && abs(f - 0.45) < 0.17 || hy >= 0.74 && hy <= 0.84 && abs(f - 0.45) < 0.025;",
    "        if (front || scr) { t = tq; p = q; n = vec3(0.0, 0.0, 1.0); alb = front ? vec3(0.36, 0.35, 0.33) * (hy > 0.70 ? 0.7 : 0.75 + 0.35 * hy) : vec3(0.05); face = 4; fitting = false; }",
    "      }",
    "    }",
    "  } else {",
    // A HOME: a sofa with its cushions under the picture and a lamp beside it; or a table and chairs under a pendant; or shelves of books
    "    float kind = fract(h.y * 11.0); vec3 cloth = mix(mix(vec3(0.16, 0.20, 0.26), vec3(0.34, 0.24, 0.17), step(0.4, h.w)), vec3(0.20, 0.27, 0.20), step(0.75, h.w)), bn; float tb;",
    "    fitting = face == 1 && length(p.xz - vec2(cx, -D * 0.45)) < 0.24;",
    "    if (kind < 0.7) {",
    "      float sx = cx + (h.x - 0.5) * 0.6;",
    "      if (face == 2) alb *= mix(1.0, 0.55, smoothstep(0.35, 0.0, max(abs(p.x - sx) - 1.1, p.z + D - 1.0)));",
    "      if (face == 2 && abs(p.x - sx) < 1.3 && abs(p.z + D - 2.0) < 0.75) alb = mix(vec3(0.40, 0.34, 0.27), cloth * 1.3, step(0.12, min(1.3 - abs(p.x - sx), 0.75 - abs(p.z + D - 2.0))));",
    "      tb = roomBox(o, r, vec3(sx - 1.05, fy + 0.06, -D), vec3(sx + 1.05, fy + 0.84, -D + 0.30), bn);",
    "      if (tb > 0.0 && tb < t) { t = tb; p = o + r * t; n = bn; float f = abs(fract((p.x - sx) / 0.86 + 0.5) - 0.5); alb = cloth * (bn.z > 0.5 ? 1.0 - 0.5 * smoothstep(0.46, 0.5, f) : 1.15); if (bn.z > 0.5 && abs(abs(p.x - sx) - 0.66) < 0.19 && p.y - fy > 0.42 && p.y - fy < 0.76) alb = 0.25 + 0.35 * h.zyx; face = 4; fitting = false; }",
    "      tb = roomBox(o, r, vec3(sx - 0.87, fy + 0.10, -D), vec3(sx + 0.87, fy + 0.43, -D + 0.92), bn);",
    "      if (tb > 0.0 && tb < t) { t = tb; p = o + r * t; n = bn; float f = abs(fract((p.x - sx) / 0.86 + 0.5) - 0.5); alb = cloth * (1.0 - 0.45 * smoothstep(0.46, 0.5, f)) * (bn.y > 0.5 ? 1.2 : 0.65 + 0.7 * (p.y - fy)); face = 4; fitting = false; }",
    "      for (int i = 0; i < 2; i++) { float ax = sx + (i == 0 ? -0.96 : 0.96); tb = roomBox(o, r, vec3(ax - 0.10, fy + 0.04, -D), vec3(ax + 0.10, fy + 0.62, -D + 0.94), bn);",
    "        if (tb > 0.0 && tb < t) { t = tb; p = o + r * t; n = bn; alb = cloth * (bn.y > 0.5 ? 1.25 : 0.65 + 0.5 * (p.y - fy)); face = 4; fitting = false; } }",
    "      vec3 q = o + r * ((-D + 0.45) * ir.z); vec2 g = vec2(abs(q.x - sx - 1.42), q.y - fy); float tq = (-D + 0.45) * ir.z;",
    "      if (tq < t && (g.x < 0.012 && g.y < 1.4 || g.y > 1.32 && g.y < 1.60 && g.x < 0.21 - 0.22 * (g.y - 1.32))) { t = tq; p = q; n = vec3(0.0, 0.0, 1.0); alb = g.y > 1.32 ? vec3(0.72, 0.64, 0.50) : vec3(0.06); if (g.y > 1.32) self = vec3(1.0, 0.68, 0.36) * 1.3 * lampOn * uGlow; face = 4; fitting = false; }",
    "    } else {",
    "      float sx = h.x > 0.5 ? rx - 0.36 : lx, tx1 = cx + (h.w - 0.5) * 0.8, tz1 = -D * 0.52;",
    "      tb = roomBox(o, r, vec3(sx, fy, -D * 0.78), vec3(sx + 0.36, fy + 2.0, -D * 0.78 + 1.7), bn);",
    "      if (tb > 0.0 && tb < t) { t = tb; p = o + r * t; n = bn; float hy = p.y - fy, up = fract(hy / 0.33), b = floor(hy / 0.33), i = floor(p.z / 0.045), k = fract(sin(i * 12.9 + b * 78.2) * 437.5); alb = abs(bn.x) > 0.5 ? (up < 0.08 ? vec3(0.30, 0.21, 0.13) : up > 0.62 + 0.25 * k || k < 0.1 ? vec3(0.09, 0.07, 0.05) : mix(vec3(0.40, 0.16, 0.12), vec3(0.18, 0.26, 0.34), fract(k * 7.0)) * (0.6 + 0.7 * fract(k * 3.0))) : vec3(0.30, 0.21, 0.13); face = 4; fitting = false; }",
    "      if (face == 2) alb *= mix(1.0, 0.6, smoothstep(1.2, 0.7, length((p.xz - vec2(tx1, tz1)) * vec2(0.8, 1.2))));",
    "      for (int i = 0; i < 2; i++) { float ax = tx1 + (i == 0 ? -0.36 : 0.36); tb = roomBox(o, r, vec3(ax - 0.21, fy + 0.42, tz1 + 0.50), vec3(ax + 0.21, fy + 0.92, tz1 + 0.54), bn);",
    "        if (tb > 0.0 && tb < t) { t = tb; p = o + r * t; n = bn; alb = vec3(0.26, 0.17, 0.10) * (abs(fract((p.x - ax) / 0.10) - 0.5) < 0.28 ? 1.0 : 0.45); face = 4; fitting = false; } }",
    "      tb = roomBox(o, r, vec3(tx1 - 0.75, fy + 0.70, tz1 - 0.42), vec3(tx1 + 0.75, fy + 0.75, tz1 + 0.42), bn);",
    "      if (tb > 0.0 && tb < t) { t = tb; p = o + r * t; n = bn; alb = vec3(0.36, 0.24, 0.14) * (bn.y > 0.5 ? 1.2 : 0.7); if (bn.y > 0.5 && length(p.xz - vec2(tx1, tz1)) < 0.14) alb = vec3(0.55, 0.50, 0.42); face = 4; fitting = false; }",
    "    }",
    "  }",
    // corner shadow (ambient occlusion at the room's edges)
    "  float e = min(min(p.x - lx, rx - p.x), min(min(p.y - fy, cy - p.y), p.z + D));",
    "  if (face == 0) e = min(min(p.x - lx, rx - p.x), min(p.y - fy, cy - p.y));",
    "  else if (face == 1 || face == 2) e = min(min(p.x - lx, rx - p.x), p.z + D);",
    "  else if (face == 3) e = min(min(p.y - fy, cy - p.y), p.z + D);",
    "  float ao = face == 4 ? 0.85 : 0.55 + 0.45 * smoothstep(0.0, 0.6, e);",
    // DAY: light through the window, strongest by the glass, gone with depth;
    // the ceiling only sees the bounce off the floor
    "  float depth = -p.z;",
    "  float day = 0.06 + 0.40 * exp(-depth * 0.50);",
    "  if (face == 1) day *= 0.55;",
    "  if (face == 2 || (face == 4 && n.y > 0.5)) day *= 1.25;",
    // NIGHT: the ceiling fitting, inverse-square
    "  vec3 lp = vec3(cx, cy - 0.05, -D * 0.45);",
    "  vec3 dl = lp - p; float d2 = dot(dl, dl);",
    "  float lam = max(dot(n, dl * inversesqrt(max(d2, 1e-4))), 0.0);",
    "  if (face == 1) lam = 0.35;",
    "  float lamp = office ? (n.y > 0.5 ? 0.70 : n.y < -0.5 ? 0.34 : 0.50) : (2.2 * lam + 0.25) / (1.0 + d2 * 0.35);",      // (an office is lit all over)
    "  vec3 lampCol = mix(vec3(0.85, 0.92, 1.0), vec3(1.0, 0.78, 0.50), uWarm);",
    "  vec3 col = alb * ao * (day * (1.0 - uGlow) * vec3(1.0, 0.99, 0.97) + lamp * lampOn * uGlow * lampCol + 0.012);",
    "  if (fitting) col = mix(vec3(office ? 0.30 : 0.45), lampCol * (office ? 1.7 : 3.0), max(lampOn * uGlow, office ? 0.35 * lampOn : 0.0));",
    "  col += self * 0.6;",
    // CURTAINS at a home's window, drawn back to its sides: folds in the window's own plane
    "  if (! office && h.w <= 0.62 && h.z > 0.25) {",
    "    float dr = W * (0.10 + 0.13 * fract(h.w * 17.0)), q = W * 0.5 - abs(vRoomP.x) + 0.02 * sin(vRoomP.y * 3.0 + h.x * 6.0);",
    "    if (q < dr) { vec3 cc = h.x < 0.4 ? vec3(0.70, 0.67, 0.60) : h.x < 0.7 ? vec3(0.42, 0.40, 0.36) : 0.22 + 0.30 * h.yzw; col = cc * (0.62 + 0.38 * sin(vRoomP.x * 52.0 + 1.5 * sin(vRoomP.x * 17.0))) * (0.36 * (1.0 - uGlow) + lampOn * uGlow * 0.42 * lampCol + 0.015); }",
    "  }",
    // BLINDS on some windows, drawn down part way: slats in the window plane
    "  if (h.w > 0.62) {",
    "    float bl = H * 0.5 - H * (0.12 + 0.6 * fract(h.w * 13.0));",
    "    if (vRoomP.y > bl) {",
    "      float sl = 0.82 + 0.18 * smoothstep(0.35, 0.5, fract(vRoomP.y / 0.05));",
    "      vec3 bc = (h.x < 0.55 ? vec3(0.68, 0.67, 0.63) : h.x < 0.8 ? vec3(0.60, 0.52, 0.40) : vec3(0.30, 0.31, 0.33)) * sl;",
    "      col = bc * (0.38 * (1.0 - uGlow) + lampOn * uGlow * 0.55 * lampCol + 0.015);",
    "    }",
    "  }",
    "  return col;",
    "}",
    /* A SHOP, looked into from the street: the real room's box, a tiled or a boarded floor, a counter before the back wall,
       rows of ceiling lights that are on while it is open, by day as well. By its look (0..15, cityInteriorGlowLook): under 9
       boards of goods along the walls and stands down the middle; 9 glass cases with a lamp in each; 10 to 12 a bar or a place
       to eat, bottles behind a long counter and seats down both sides; 13 a desk and a row of chairs; 14 a shop to let,
       an old counter on a dirty floor; 15 the hall of a
       tower or a hotel, a stone floor, a desk before a timber wall, the lifts. */
    "vec3 goods(vec2 q, float row, float s) {",               // q: along the wall, height over the floor; one board every 0.42 m
    // (one sort of a thing stands beside its like for half a metre or more: a shelf is stretches of colour, not confetti)
    "  float b = floor(q.y / row), run = 0.55 + 0.5 * fract(b * 0.618 + s), k = floor(q.x / run + b * 0.37), i = floor(q.x / 0.13);",
    "  vec3 h = fract(sin(vec3(k * 12.9 + b * 78.2, k * 39.3 + b * 11.1, k * 73.1 + b * 52.2) + s * 40.0) * 437.58);",
    "  vec3 c = mix(vec3(0.16), vec3(0.46), h.x) * mix(vec3(1.0), h.y < 0.33 ? vec3(1.25, 0.80, 0.62) : h.y < 0.66 ? vec3(0.78, 0.98, 1.12) : vec3(1.08, 1.02, 0.80), 0.25 + 0.6 * h.z);",
    "  float up = fract(q.y / row), hi = 0.55 + 0.3 * h.z; c *= 0.86 + 0.14 * fract(i * 0.618);",
    "  return up < 0.09 ? vec3(0.42, 0.40, 0.37) : up > hi || h.x < 0.07 ? vec3(0.10, 0.10, 0.10) : c;",
    "}",
    "vec3 shopColor() {",
    "  float lampOn = vRoomLamp < -0.5 ? uLit : vRoomLamp, s = vRoomT.y, s2 = fract(s * 7.31), s3 = fract(s * 13.7);",
    "  float lx = vRoomT.z, rx = vRoomT.w, fy = -vRoomS.y * 0.5 - vRoomU.x, cy = vRoomS.y * 0.5 + vRoomU.z, D = vRoomU.y;",
    "  vec3 o = vRoomP, r = normalize(vRoomV);",
    "  r.z = min(r.z, -1e-3); r.x = abs(r.x) < 1e-4 ? 1e-4 : r.x; r.y = abs(r.y) < 1e-4 ? 1e-4 : r.y;",
    "  vec3 ir = 1.0 / r;",
    "  float tx = ((r.x > 0.0 ? rx : lx) - o.x) * ir.x, ty = ((r.y > 0.0 ? cy : fy) - o.y) * ir.y, tz = (-D - o.z) * ir.z;",
    "  float t = min(min(tx, ty), tz);",
    "  vec3 p = o + r * t, n, alb, self = vec3(0.0);",
    "  float h = p.y - fy, mid = (lx + rx) * 0.5, wide = rx - lx;",
    "  bool lampHere = false, cases = s > 0.5625 && s < 0.625, eats = s > 0.625 && s < 0.8125, hall = s > 0.9375, toLet = s > 0.875 && s < 0.9375, desk = s >= 0.8125 && s < 0.875, bare = desk || hall || toLet;",
    "  float cw = min(eats ? 3.4 : hall ? 1.5 : 1.9, wide * 0.3), cx = hall ? mid : mid + (s2 - 0.5) * wide * 0.3;",
    "  vec3 wall = eats ? mix(vec3(0.66, 0.55, 0.42), vec3(0.62, 0.60, 0.54), step(0.5, s2)) : hall ? vec3(0.60, 0.57, 0.51) : mix(vec3(0.66, 0.64, 0.60), vec3(0.56, 0.61, 0.61), step(0.5, s2));",
    "  if (t == ty && r.y > 0.0) {",
    "    n = vec3(0.0, -1.0, 0.0); alb = vec3(0.62, 0.62, 0.60);",
    "    vec2 g = fract(vec2(p.x / 2.4, p.z / 2.7)); lampHere = hall ? length(g - 0.5) < 0.07 : g.x > 0.3 && g.x < 0.8 && g.y > 0.35 && g.y < 0.6;",
    "  } else if (t == ty) {",
    "    n = vec3(0.0, 1.0, 0.0); vec2 g = fract(p.xz / (hall ? 1.2 : 0.6));",
    "    alb = (s3 < 0.45 || eats) && ! hall ? vec3(0.27, 0.17, 0.10) * (0.85 + 0.3 * step(0.5, fract(p.x * 3.1))) : vec3(0.44, 0.43, 0.41) * (g.x < 0.03 || g.y < 0.03 ? 0.75 : 1.0);",
    // (a hall's stone is polished: the lamps and the wall stand in it on their heads)
    "    if (hall) { vec3 q = p + vec3(r.x, -r.y, r.z) * ((-D - p.z) * ir.z); float m = q.y - fy; alb = mix(alb, m < 2.4 && abs(q.x - mid) < 2.3 ? vec3(0.30, 0.20, 0.12) : wall, 0.35 * smoothstep(0.75, 0.1, abs(r.y))); }",
    "  } else {",
    "    bool back = t == tz; n = back ? vec3(0.0, 0.0, 1.0) : vec3(-sign(r.x), 0.0, 0.0);",
    "    alb = h > 2.15 || h < 0.12 || bare || (back ? eats && abs(p.x - cx) > cw : eats || p.z > -1.3) ? wall : cases ? (h < 0.9 ? wall * 0.55 : goods(vec2(back ? p.x : p.z, h - 0.12), 0.62, s) * 1.25) : goods(vec2(back ? p.x : p.z, h - 0.12), 0.42, s);",
    // (a dado below, and a board or a picture every few metres above it)
    "    if ((eats || desk) && h < 1.0) alb *= 0.72;",
    "    if ((eats || desk) && h > 1.35 && h < 1.95 && (back ? abs(p.x - cx) > cw : true) && fract((back ? p.x : p.z) / 2.7 + s2) < 0.3) { vec2 g = vec2(abs(fract((back ? p.x : p.z) / 2.7 + s2) - 0.15) * 2.7, abs(h - 1.65)); alb = g.x > 0.375 || g.y > 0.27 ? vec3(0.10, 0.08, 0.06) : g.x > 0.29 || g.y > 0.19 ? vec3(0.62, 0.60, 0.55) : mix(vec3(0.16, 0.22, 0.24), vec3(0.42, 0.34, 0.22), smoothstep(-0.10, 0.10, h - 1.62 + 0.05 * sin(g.x * 14.0))); }",
    // A HALL: timber slats behind the desk under a line of light, a pair of lifts either side of them, stone round the rest
    "    if (hall && back) { float q = abs(p.x - mid);",
    "      if (q < 2.3 && h < 2.5) { alb = vec3(0.34, 0.21, 0.12) * (fract(p.x / 0.11) < 0.3 ? 0.35 : 1.0) * (0.8 + 0.4 * fract(sin(floor(p.x / 0.11) * 12.9) * 43.7)); if (h > 2.44) self = vec3(1.0, 0.82, 0.58) * 0.8 * lampOn; }",
    "      else { float g = abs(abs(q - 3.7) - 0.0); if (g < 0.72 && h < 2.32) alb = g > 0.62 || h > 2.22 ? vec3(0.14, 0.14, 0.15) : vec3(0.48, 0.48, 0.47) * (g < 0.012 ? 0.3 : 0.75 + 0.35 * g + 0.10 * sin(p.x * 60.0)); else if (abs(q - 6.7) < 1.05 && abs(h - 1.62) < 0.68) { vec2 k = vec2((p.x - mid - sign(p.x - mid) * 6.7), h - 1.62); alb = max(abs(k.x) / 1.05, abs(k.y) / 0.68) > 0.95 ? vec3(0.09, 0.08, 0.07) : mix(mix(vec3(0.58, 0.52, 0.42), vec3(0.20, 0.30, 0.34), smoothstep(-0.25, 0.25, k.y + 0.22 * sin(k.x * 3.1 + s2 * 6.0))), vec3(0.60, 0.26, 0.12), smoothstep(0.05, 0.0, length(k - vec2(0.35, 0.18)) - 0.17)); } else if (abs(q - 4.6) < 0.05 && abs(h - 1.1) < 0.09) self = vec3(0.9, 0.35, 0.12) * lampOn; } }",
    "    if (hall && ! back && h > 0.12) alb *= fract(p.z / 1.2) < 0.012 || fract(h / 0.8) < 0.016 ? 0.6 : 0.92 + 0.14 * fract(sin(floor(p.z / 1.2) * 7.1 + floor(h / 0.8) * 3.3) * 43.7);",
    "  }",
    "  vec3 bn; float tb;",
    "  float cd = hall ? 1.9 : 1.1; if (n.y > 0.5) alb *= mix(1.0, 0.55, smoothstep(0.3, 0.0, max(abs(p.x - cx) - cw, abs(p.z + D - cd - 0.32) - 0.32)));",      // (what stands on it shades the floor)
    "  tb = roomBox(o, r, vec3(cx - cw, fy, -D + cd), vec3(cx + cw, fy + 1.02, -D + cd + 0.65), bn);",
    "  if (tb > 0.0 && tb < t) {",
    "    t = tb; p = o + r * t; n = bn; lampHere = false; h = p.y - fy; self = vec3(0.0);",
    "    alb = bn.y > 0.5 ? vec3(0.42, 0.40, 0.36) : (hall ? vec3(0.40, 0.38, 0.35) : mix(vec3(0.20, 0.13, 0.08), vec3(0.24, 0.26, 0.28), step(0.5, s3))) * (fract((p.x - cx) / 0.62) < 0.03 || h < 0.10 ? 0.5 : 0.8 + 0.3 * h);",
    "  }",
    // the till on the counter, a screen on the desk
    "  { float tq = (-D + cd + 0.3) * ir.z; vec3 q = o + r * tq; vec2 g = vec2(abs(q.x - cx - cw * 0.45), q.y - fy - 1.02); if (! toLet && tq < t && g.y > 0.0 && (g.y > 0.08 && g.y < 0.38 && g.x < 0.24 || g.y <= 0.08 && g.x < 0.05)) { t = tq; p = q; n = vec3(0.0, 0.0, 1.0); alb = vec3(0.05); lampHere = false; self = vec3(0.0); } }",
    "  if (toLet) alb *= 0.62; else if (D > 6.0) for (int i = 0; i < 2; i++) {",
    "    float gx = mid + (i == 0 ? -1.0 : 1.0) * wide * (hall ? 0.27 : eats || desk ? 0.5 : 0.19), gh = cases ? 1.05 : eats ? 0.92 : bare ? 0.44 : 1.36, gw = cases ? 0.34 : eats ? 0.9 : bare ? 0.55 : 0.4;",
    "    float z0 = hall ? max(-4.6, -D + 3.4) : -D + 3.4;",
    "    if (n.y > 0.5 && p.y < fy + 0.01) alb *= mix(1.0, 0.5, smoothstep(0.35, 0.0, max(abs(p.x - gx) - gw, max(z0 - p.z, p.z + 2.1))));",
    "    tb = roomBox(o, r, vec3(gx - gw, fy, z0), vec3(gx + gw, fy + gh, -2.1), bn);",
    "    if (tb > 0.0 && tb < t) {",
    "      t = tb; p = o + r * t; n = bn; lampHere = false; h = p.y - fy; self = vec3(0.0); float u = abs(bn.x) > 0.5 ? p.z : p.x;",
    "      if (cases) { alb = bn.y < 0.5 && h < 0.62 ? mix(vec3(0.20, 0.13, 0.08), vec3(0.50), step(0.5, s3)) * (0.7 + 0.5 * h) : bn.y < 0.5 && (h > 1.02 || h < 0.65 || fract(u / 1.5) < 0.02) ? vec3(0.55) : 0.10 + 0.9 * goods(vec2(u * 2.6, bn.y > 0.5 ? (p.x - gx) * 2.0 + 0.8 : h - 0.62), 0.40, s2); if (h > 0.62) self = alb * 0.7 * lampOn; }",      // glass cases, a lamp in each
    "      else if (eats || bare) { float f = fract(u / (bare ? 0.7 : 1.3)); alb = mix(hall ? vec3(0.28, 0.20, 0.13) : vec3(0.24, 0.09, 0.07), vec3(0.13, 0.17, 0.20), step(0.5, s2)) * (bn.y > 0.5 ? 1.25 : 0.6 + 0.6 * h) * (f < 0.05 ? 0.45 : 1.0); }",
    "      else alb = bn.y > 0.5 ? vec3(0.36, 0.35, 0.33) : goods(vec2(u, h), 0.44, s2);",
    "    }",
    "  }",
    "  float e = min(min(p.x - lx, rx - p.x), p.z + D); e = min(e, min(p.y - fy, cy - p.y) + (n.y != 0.0 ? 9.0 : 0.0));",
    "  float ao = 0.62 + 0.38 * smoothstep(0.0, 0.5, max(e, 0.0));",
    "  float day = (0.13 + 0.34 * exp(p.z * 0.30)) * (n.y > 0.5 ? 1.2 : n.y < -0.5 ? 0.6 : 1.0);",
    "  float lamp = (n.y > 0.5 ? 0.62 : n.y < -0.5 ? 0.30 : 0.50) * lampOn;",
    "  vec3 lampCol = mix(vec3(0.90, 0.96, 1.0), vec3(1.0, 0.84, 0.62), uWarm);",
    "  vec3 col = alb * ao * (day * (1.0 - uGlow) + lamp * mix(0.55, 1.0, uGlow) * lampCol + 0.012);",
    "  col += self * mix(0.35, 0.8, uGlow); if (lampHere) col = mix(vec3(0.42), lampCol * 1.6, lampOn);",
    "  return col;",
    "}",
  ].join("\n");
  function roomShader(shader, renderer) {
    var m = this;
    shader.uniforms.uGlow = U_GLOW;
    shader.uniforms.uLit = m.userData.uLit;
    shader.uniforms.uWarm = m.userData.uWarm;
    shader.uniforms.uGlowEye = U_GLOW_EYE;
    shader.uniforms.uGlowMaxDist = U_GLOW_MAX_DIST;
    if (!U_VEIL.value) U_VEIL.value = new THREE.Vector2(VEIL.near, VEIL.far);
    shader.uniforms.uVeil = U_VEIL;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + ROOM_VERT_HEAD)
      .replace("#include <project_vertex>", "#include <project_vertex>\n" + ROOM_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + ROOM_FRAG_HEAD)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );",
        "if (length(vRoomW.xz - uGlowEye.xz) > uGlowMaxDist || (uGlowEye.y > 70.0 && (uGlowEye.y - vRoomW.y) > uGlowMaxDist)) discard;\n" +
        "float veil = 1.0 - vRoomT.x * (1.0 - smoothstep(uVeil.x, uVeil.y, distance(vRoomW, cameraPosition)));\nif (veil < 0.004) discard;\n" +
        "vec4 diffuseColor = vec4( vRoomT.y >= 0.0 ? shopColor() : roomColor(), veil );");
  }

  // throttled updater — a few Hz is plenty for a dusk ramp. 0.34 = order slot
  // near buildings.js's own night pass so they settle together.
  /* A ROOM IS FOR LOOKING INTO, NOT FOR STANDING IN. Seen from the street a
     room box is the dark storey behind a broken window. But a storey can be
     real (a dressed floor, an apartment the shell furnished) and the player
     can walk up to the hole from inside it, or climb in through it: then the
     box's walls would close round him. So a room whose window the camera is
     BEHIND (on the building's side of the glass, within its storey and its
     reach) is not drawn. In third person the camera and player may be on
     opposite sides of the pane. Keep the stand-in out of the player's
     path on both sides while they approach and clear the sill. */
  function nearOpening(r, p, outer) {
    if (!p || p.y <= r.y0 - 1 || p.y >= r.y1 + 1) return false;
    var horiz = r.nz !== 0, u = horiz ? p.x : p.z;
    if (u <= r.u0 - 3 || u >= r.u1 + 3) return false;
    var off = horiz ? (p.z - r.fixed) * r.nz : (p.x - r.fixed) * r.nx;
    return off < outer && off > -(ROOM_DEPTH + 6);
  }
  function roomOccupied(r) {
    return nearOpening(r, CBZ.camera && CBZ.camera.position, 0.05) ||
      nearOpening(r, CBZ.player && CBZ.player.pos, 1.6);
  }
  function roomsForCamera() {
    if (!roomIM || !rooms.length) return;
    for (var i = 0; i < rooms.length; i++) {
      var r = rooms[i], inside = roomOccupied(r);
      if (inside !== r.camIn) roomShow(r, inside);
    }
  }
  CBZ.onUpdate(0.34, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "city") return;
    if (thin.length) thinOut(dt);
    if (CBZ.sight) {
      var SG = CBZ.sight();
      if (SG) {
        if (U_GLOW_EYE.value.set) U_GLOW_EYE.value.set(SG.x, SG.y || 0, SG.z);
        else { U_GLOW_EYE.value.x = SG.x; U_GLOW_EYE.value.y = SG.y || 0; U_GLOW_EYE.value.z = SG.z; }
        U_GLOW_MAX_DIST.value = (SG.detail || 1000) + 25;
      }
    }
    roomsForCamera();
    if (!built) return;
    lampFlush();
    var n = CBZ.litAmount == null ? 0 : CBZ.litAmount;
    // quantize so we only write the shared materials when the value moves —
    // turns this into a no-op on the vast majority of frames.
    var q = Math.round(n * 40) / 40;
    if (q === nightApplied) return;
    nightApplied = q;
    applyNight(n);
  });
})();
