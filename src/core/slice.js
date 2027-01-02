/* ============================================================
   core/slice.js — CITY SLICES: boot one piece of Gang City as its own world.

   Owner, 2026-09-29: "you know how the jail game is so fast to run: find a
   way to break up the Gang City into jail-game-sized pieces that run fast."

   The prison boots in a few seconds because it IS a few hectares. Gang City
   is a continent. A slice is a circle of it (a named place or x,z,r) booted
   as the whole world:

     index.html?mode=city&slice=gangcity-downtown
     index.html?mode=city&slice=-2900,3050,450        (x, z, radius in metres)
     index.html?mode=city&slice=estate&sliceView=900  (override the view band)

   WHAT IS BUILT. Everything that can be SEEN from inside the circle, and
   nothing else. "Seen" is not a guess: city geometry fogs out completely at
   CBZ.cityFogFar (the quality tier's fog, 760 m at tier 2), so from any spot
   inside the slice an ordinary object further than r + fogFar is a pixel of
   pure fog colour. That band is the KEEP circle (keepR). Inside it every
   builder, lot, prop, tree, ped and car is the real one, same code, same
   look. Outside it only what outlives the fog is kept: the ground plate and
   terrain (they fog at 0.08-0.12x, the horizon), the sea, the mountains and
   the metro's far HLOD tiles, which already exist for exactly this.

   HOW:
     • city/worldmap.js skips a landmass builder whose recorded footprint
       (src/city/slice_manifest.js, measured by tools/city-slice-trace.mjs)
       misses the keep circle, and REPLAYS the plain data it registers
       (regions, roads, water bodies, no-spawn zones, biome blends), so the
       continent, the map and the coastline are byte-for-byte the full city's.
       Builders that own terrain (a ground-height oracle or a far-fogged
       surface) always run: the horizon has to stay real.
     • city/mode.js prunes whatever else was built outside the keep circle
       (CBZ.slicePrune) before the batch pass: meshes, colliders, platforms.
     • traffic spawns inside the slice; downtown peds and crowd only spawn
       when the slice holds downtown; the player starts at the slice centre.

   No slice in the URL = every helper answers "keep" and nothing changes.
   This file loads right after config.js; it touches nothing at load.
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});

  /* THE NAMED SLICES. Coordinates are read off the live world (seed 90210):
     the city rect, govcomplex's sites, metro plans, registered regions.
     r is the PLAYABLE circle; the keep band is added on top. */
  const SLICES = {
    "gangcity-downtown": { x: 0, z: -700, r: 260, label: "Gang City downtown (the 330 m core grid)" },
    "harbor": { x: 250, z: -700, r: 220, label: "East harbour + marina off downtown" },
    "kingsport-downtown": { x: -2900, z: 3050, r: 450, label: "Kingsport CBD (metro towers, central park edge)" },
    "kingsport": { x: -2780, z: 2800, r: 1300, label: "Kingsport metro core (about half the metro)" },
    "karvel": { x: 5000, z: -1350, r: 450, label: "Karvel city centre (the monument square)" },
    "estate": { x: -2175, z: -4416, r: 260, label: "The Executive Mansion (presidential estate)" },
    "capitol": { x: 2306, z: -4461, r: 260, label: "The Capitol" },
    "redhollow": { x: -3100, z: -3350, r: 550, label: "Redhollow Woods" },
    "fort-brandt": { x: -3160, z: -2350, r: 300, label: "Fort Brandt military base" },
    "goldspire": { x: 150, z: 1370, r: 300, label: "Goldspire" },
    "cape-harbor": { x: 490, z: 3095, r: 300, label: "Cape Harbor town" },
    "neon-reef": { x: -2110, z: -260, r: 260, label: "Neon Reef" },
    "saltlands": { x: 5575, z: 2540, r: 600, label: "The Saltlands desert" },
    "mercy": { x: 350, z: -3850, r: 500, label: "Mount Mercy" },
  };
  CBZ.SLICES = SLICES;

  function parse(str) {
    if (!str) return null;
    str = String(str).trim();
    if (SLICES[str]) { const s = SLICES[str]; return { name: str, x: s.x, z: s.z, r: s.r, label: s.label }; }
    const m = str.split(",").map(Number);
    if (m.length === 3 && m.every(Number.isFinite) && m[2] > 0) return { name: "xyr", x: m[0], z: m[1], r: m[2], label: "x " + m[0] + ", z " + m[1] + ", r " + m[2] };
    console.warn("[slice] unknown slice '" + str + "' — booting the whole city. Known: " + Object.keys(SLICES).join(", ") + " or x,z,r");
    return null;
  }
  CBZ.sliceParse = parse;

  let q = null;
  try { q = typeof location !== "undefined" ? new URLSearchParams(location.search) : null; } catch (e) { q = null; }
  const S = q ? parse(q.get("slice")) : null;
  const viewArg = q && q.get("sliceView") != null ? +q.get("sliceView") : NaN;
  CBZ.SLICE_TRACE = !!(q && q.get("sliceTrace"));

  if (S) {
    /* THE VIEW BAND: core/sight.js's full-detail ring (the ground fog's end
       + its soft edge and the camera boom), read live: the tier is picked
       before the city builds. Past it only far forms (terrain, metro HLOD,
       scenery pools: isHorizon below) stand. */
    S.view = function () {
      if (Number.isFinite(viewArg) && viewArg >= 0) return viewArg;
      return CBZ.sight().detail + 24;
    };
    /* (asked for every cell of every job by core/citystream.js, some two hundred times a
       plan, and the view is worked out from the lens, the fog and the device each time:
       0.9 ms every seventh step on the phone profile. Once a frame for one place of the
       lens and of you is the same answer.) */
    const at = [NaN, 0, 0, 0, 0, 0, 0, 0, 0]; let view = 0;
    S.keepR = function () {
      const f = CBZ._matrixOwnStamp, c = CBZ.camera && CBZ.camera.position, p = CBZ.player && CBZ.player.pos;
      if (f == null || !c || !p) return S.r + S.view();
      if (at[0] !== f || at[1] !== c.x || at[2] !== c.y || at[3] !== c.z || at[4] !== p.x || at[5] !== p.y || at[6] !== p.z || at[7] !== CBZ.cityCullRadius || at[8] !== CBZ.cityFogFar) {
        view = S.view(); at[0] = f; at[1] = c.x; at[2] = c.y; at[3] = c.z; at[4] = p.x; at[5] = p.y; at[6] = p.z; at[7] = CBZ.cityCullRadius; at[8] = CBZ.cityFogFar;
      }
      return S.r + view;
    };
    CBZ.slice = S;
    // the whole-city page title stays; the loading card says what is coming
    CBZ.SLICE_LABEL = S.label;
  } else {
    CBZ.slice = null;
  }

  /* ---- the questions every consumer asks. All answer "keep" with no slice. */
  // does the axis-aligned rect touch the KEEP circle (what may be seen)?
  /* A MOVING STREAMED SLICE KEEPS A CAPSULE: the keep circle swept from its
     centre along (s.ax, s.az), where the player will be after a few seconds
     of travel (core/citystream.js, core/sight.js sightAhead), so the road
     ahead is built before the camera reaches it. Tested at points along the
     sweep no more than 100 m apart (the circle is ~800 m+ wide, so the
     sampled capsule is the capsule to within a metre or two). */
  function sweepSteps(s) {
    const L = Math.hypot(s.ax || 0, s.az || 0);
    return L > 1 ? Math.ceil(L / 100) : 0;
  }
  CBZ.sliceKeepsRect = function (minX, maxX, minZ, maxZ, pad) {
    const s = CBZ.slice; if (!s) return true;
    const R = s.keepR() + (pad || 0), R2 = R * R;
    const n = sweepSteps(s);
    for (let i = 0; i <= n; i++) {
      const px = s.x + (n ? (s.ax * i) / n : 0), pz = s.z + (n ? (s.az * i) / n : 0);
      const cx = Math.max(minX, Math.min(px, maxX)), cz = Math.max(minZ, Math.min(pz, maxZ));
      if ((cx - px) * (cx - px) + (cz - pz) * (cz - pz) <= R2) return true;
    }
    return false;
  };
  // does a circle (x, z, radius) touch the KEEP circle (capsule)?
  CBZ.sliceKeeps = function (x, z, rad) {
    const s = CBZ.slice; if (!s) return true;
    const R = s.keepR() + (rad || 0), R2 = R * R;
    const n = sweepSteps(s);
    for (let i = 0; i <= n; i++) {
      const px = s.x + (n ? (s.ax * i) / n : 0), pz = s.z + (n ? (s.az * i) / n : 0);
      if ((x - px) * (x - px) + (z - pz) * (z - pz) <= R2) return true;
    }
    return false;
  };
  // is the point inside the PLAYABLE circle (where actors spawn)?
  CBZ.sliceHolds = function (x, z, pad) {
    const s = CBZ.slice; if (!s) return true;
    const R = s.r + (pad || 0);
    return (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z) <= R * R;
  };

  /* ---- THE PRUNE (city/mode.js, after buildCity, before the batch pass) ----
     Whatever a builder that DID run (a world-wide one: highways, road rules,
     the downtown grid for a far slice) drew outside the keep circle leaves.
     Walks top-down: a subtree entirely outside is detached whole; one that
     straddles the edge is opened and its children judged one by one. Never
     removed: terrain and far-fogged surfaces (the horizon), the metro's far
     HLOD, anything world-scale (the sea), anything dynamic. Colliders and
     platforms the city build added outside the circle go with it, so the
     physics broadphase is jail-sized too.

     STREAMED, NOTHING IT TAKES IS LOST: every piece is parked with the
     streamer and stands again when the player comes (core/citystream.js
     streamParkPruned). There is no builder to run a second time for any of
     it, so a prune that destroyed (a phone's did, 2026-12-01 to 12-21) left
     a phone whose run began at the airport without a downtown.

     A BUILDING IS ONE THING (userData.bld, city/buildings.js makeBuilding).
     Walls, slabs, stairs, glass frames and furniture come and go together: it
     is never opened, whatever stands inside it, and its colliders, platforms
     and sight blockers go where it goes. The four civic buildings each hold
     one pool of loose office chairs, and a loose pool says userData.dynamic:
     that read as "horizon inside", the building was opened, and all of its
     walls, slabs and stairs were judged and taken one by one from under a
     group that stayed in the scene. The next thing built into that group (the
     lift, and the three floor slabs it cuts its shaft through) stood there
     with no building round it. OWNER (his iPhone): "this type of broken
     building".

     AND SO IS WHATEVER STANDS AND HAS A MOVING PART. "Anything dynamic stays"
     was meant for what walks and drives. It also kept the big wheel of Lantern
     Key turning over the sea when its legs, its axle and its pier had been
     parked, the trolleys of Southport's cranes, the chairs of Pinecrest's lift
     and the light of a lighthouse's room, for which the lighthouse was opened
     and its doors left (owner: "find the floating fucking Ferris wheel and
     find all other instances of this"). Three words for it:
       (none)              a group up to ONE metres across its middle with
                           something still and something moving in it
       userData.together   a group of any size: never opened, and streamed as
                           one thing of its own, seen from the air as far as an
                           airfield is (core/citystream.js). CBZ.standsTogether
                           makes one of what a builder puts up
       userData.part       something in the root that moves in its place (a gate
                           that hangs on a wall): it goes by distance like the
                           wall, here and in core/farcull.js */
  const ONE = 60;
  const moves = function (u) { return !!u.dynamic && !u.part; };
  // it is seen from everywhere, or reaches to the horizon
  function lasts(o) {
    const u = o.userData || {};
    if (u.worldSurface || u.terrain || u.metroFar || u.farLod != null) return true;
    // SCENERY POOLS ARE HORIZON TOO (core/sight.js). An instanced wood, a
    // thicket or a scatter is a few MB of matrices and is seen from the air
    // kilometres past the keep circle; parked, it came back as a whole stand
    // planting itself in view ("you see the bare ground, then the trees
    // spawn in"). core/farcull.js deals it into cells; instcull culls them.
    if (o.isInstancedMesh && (u.vegetationLayer || u.sceneryScale || u.forestBelt)) return true;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    return !!(m && (m.isShaderMaterial || (m.userData && m.userData._cbzFogScaled)));
  }
  /* What `build` hangs in the root (or a list of what hangs there already) is
     one thing, and comes and goes as one (see above). What lasts (ground, far forms) stays where it was put. Things
     in the root lie in world metres, so the group itself lies at nought. */
  CBZ.standsTogether = function (root, name, build) {
    const had = typeof build === "function" ? new Set(root.children) : null;
    const out = had ? build() : build;
    const mine = (had ? root.children : build).filter(function (o) { return o && !(had && had.has(o)) && !lasts(o) && !(o.userData && o.userData.bld) && !CBZ.sliceCityPool(o); });
    if (mine.length) {
      const g = new window.THREE.Group();
      g.name = name; g.userData.together = true;
      for (const o of mine) g.add(o);
      root.add(g); g.updateWorldMatrix(true, true);
    }
    return out;
  };
  // a pool every building in the city writes into, for as long as the city stands
  CBZ.sliceCityPool = function (o) {
    const k = o.userData && o.userData.worldSpacePool;
    return k === "cityInteriorGlow" || k === "cityBrokenWindowRooms";
  };
  CBZ.slicePrune = CBZ.steps(function* (root, colStart, platStart) {          // (config.js: a build that can stop)
    const s = CBZ.slice; if (!s || !root || !window.THREE) return null;
    const THREE = window.THREE;
    const R = s.keepR();
    const box = new THREE.Box3(), gb = new THREE.Box3(), v = new THREE.Vector3(), m4 = new THREE.Matrix4();
    const stats = { removed: 0, kept: 0, opened: 0, shellsOut: 0, colliders: 0, platforms: 0 };
    // NOT updateMatrixWorld: core/matrixskip.js makes it return early for a
    // hidden node, and the city root is hidden while it builds, so every
    // matrixWorld stayed identity and the prune judged each building by its
    // LOCAL bounds (all near the origin): the downtown streets were parked
    // as "725 m away" (the same trap core/batch.js documents).
    root.updateWorldMatrix(true, true);
    // world bounds of a subtree, in `box`; null if it holds horizon (never
    // removed whole) or something that moves (`live`, and `still` says whether
    // anything stands there with it), unless `all`: a building's bounds are
    // everything in it
    let horizon = false, live = false, still = false, house = false;
    function boundsOf(o, all) {
      horizon = live = still = house = false;
      box.makeEmpty();
      const walk = function (c, all) {
        if (horizon) return;
        if (c.userData && c.userData.part) all = true;        // (one thing, whatever moves in it)
        if (!all) {
          if (lasts(c)) { horizon = true; return; }
          if (c !== o && c.userData && c.userData.bld) house = true;
          // (where it is will do: what holds it up is round it)
          if (moves(c.userData || {})) { live = true; box.expandByPoint(v.setFromMatrixPosition(c.matrixWorld)); return; }
        }
        measure(c);
        const ch = c.children;
        for (let i = 0; i < ch.length; i++) walk(ch[i], all);
      };
      const measure = function (c) {
        const g = c.geometry;
        if (!g || !(c.isMesh || c.isLine || c.isPoints)) return;
        still = true;
        if (!g.boundingBox) { try { g.computeBoundingBox(); } catch (e) { return; } }
        if (!g.boundingBox || g.boundingBox.isEmpty()) return;
        if (c.isInstancedMesh) {
          const r = g.boundingBox.min.distanceTo(g.boundingBox.max) / 2;
          for (let i = 0; i < c.count; i++) {
            c.getMatrixAt(i, m4); v.setFromMatrixPosition(m4).applyMatrix4(c.matrixWorld);
            box.expandByPoint(v.set(v.x - r, v.y, v.z - r)); box.expandByPoint(v.set(v.x + 2 * r, v.y, v.z + 2 * r));
          }
          return;
        }
        gb.copy(g.boundingBox).applyMatrix4(CBZ.worldOf ? CBZ.worldOf(c, m4) : c.matrixWorld);
        box.union(gb);
      };
      walk(o, all);
      return horizon || live ? null : box;
    }
    function outside(b) {
      const cx = Math.max(b.min.x, Math.min(s.x, b.max.x)), cz = Math.max(b.min.z, Math.min(s.z, b.max.z));
      return (cx - s.x) * (cx - s.x) + (cz - s.z) * (cz - s.z) > R * R;
    }
    function inside(b) {
      const dx = Math.max(Math.abs(b.min.x - s.x), Math.abs(b.max.x - s.x));
      const dz = Math.max(Math.abs(b.min.z - s.z), Math.abs(b.max.z - s.z));
      return dx * dx + dz * dz <= R * R;
    }
    // out of the scene, into the streamer's hands (a fixed tool slice drops it)
    function take(o, b, bld) {
      const parent = o.parent;
      parent.remove(o); stats.removed++; prunedTops.add(o);
      return (s.stream && CBZ.streamParkPruned && CBZ.streamParkPruned(o, parent, b.clone(), bld)) || { cols: [], plats: [] };
    }
    function judge(o, depth) {
      // a live body (an animal: userData.dynamic) is never opened: it moves,
      // so its parts were being parked one by one from under a group that
      // stayed and walked on without them (13.5k wildlife parts, measured)
      if (moves(o.userData || {})) { stats.kept++; return; }
      // the rooms behind the windows are ONE pool for the whole city, and it
      // grows as buildings are built (city/interiorlight.js): it always stands
      if (CBZ.sliceCityPool(o)) { stats.kept++; return; }
      const bld = o.userData && o.userData.bld;
      let one = !!(o.userData && o.userData.together);
      let b = boundsOf(o, !!bld || one);
      if (!b && live && still && !horizon && !house && Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) < 2 * ONE) { one = true; b = box; }
      if (b && b.isEmpty()) { stats.kept++; return; }
      if (b && outside(b)) {
        const job = take(o, b, bld);
        if (bld) { stats.shellsOut++; gone.set(o, job); own(bld, job); }
        return;
      }
      if (bld) { stats.kept++; stays.add(o); if (!inside(b)) own(bld, null); return; }
      if (one || (b && inside(b))) { stats.kept++; return; }
      // straddles the edge, or holds horizon somewhere inside: open it
      if (o.children && o.children.length && depth < 6) {
        stats.opened++;
        const kids = o.children.slice();
        for (const k of kids) judge(k, depth + 1);
        return;
      }
      stats.kept++;
    }
    /* WHOSE COLLIDER IS IT. A building's boxes, floors and doors go with the
       building: into its parked job, or not at all while it stands across the
       edge. By its own lists, else by the group the record points into. */
    const gone = new Map(), stays = new Set(), ownerOf = new Map();
    function own(bld, job) {
      const L = [bld.colliders, bld.platforms];
      for (const a of L) for (const c of a || []) if (c) ownerOf.set(c, job);
      for (const g of bld.windows || []) if (g && g.col) ownerOf.set(g.col, job);
      for (const d of bld.doors || []) if (d && d.col) ownerOf.set(d.col, job);
    }
    // the job it is parked with; null: its building stands; undefined: nobody's
    function holderOf(c) {
      if (ownerOf.has(c)) return ownerOf.get(c);
      for (let p = c.ref; p; p = p.parent) { if (gone.has(p)) return gone.get(p); if (stays.has(p)) return null; }
      return undefined;
    }
    const prunedTops = new Set();
    const kids = root.children.slice();
    { let n = 0; for (const k of kids) { judge(k, 0); if (!(++n & 15)) yield; } }
    yield;
    // LOS blockers that went with a pruned subtree leave the list too: a
    // detached wall still in CBZ.losBlockers kept its whole building alive
    // through its parent chain (measured: 8.5k of the estate slice's 9.7k
    // blockers, ~100 MB of heap) and still blocked sight where nothing stands.
    // Streamed, each goes with its parked job and returns when it does.
    stats.los = CBZ.sliceDropDetachedLos(root, prunedTops);
    yield;
    const keepRect = function (c) {
      if (!c || c.minX == null) return true;
      return CBZ.sliceKeepsRect(c.minX, c.maxX, c.minZ, c.maxZ);
    };
    // streamed: what leaves the broadphase is parked per 400 m cell and
    // comes back when the player does (core/citystream.js)
    const cells = s.stream ? new Map() : null;
    const bucket = function (c, kind) {
      if (!cells) return;
      c._city = true;                 // (city/mode.js stamps only what stands when the build ends)
      const job = holderOf(c);
      if (job) { job[kind].push(c); return; }
      const kx = Math.floor((c.minX + c.maxX) / 800), kz = Math.floor((c.minZ + c.maxZ) / 800);
      const k = kx + "," + kz;
      let e = cells.get(k);
      if (!e) cells.set(k, e = { rect: { minX: kx * 400, maxX: kx * 400 + 400, minZ: kz * 400, maxZ: kz * 400 + 400 }, cols: [], plats: [] });
      e[kind].push(c);
      e.rect.minX = Math.min(e.rect.minX, c.minX); e.rect.maxX = Math.max(e.rect.maxX, c.maxX);
      e.rect.minZ = Math.min(e.rect.minZ, c.minZ); e.rect.maxZ = Math.max(e.rect.maxZ, c.maxZ);
    };
    const cols = CBZ.colliders;
    if (cols && colStart != null && colStart < cols.length) {
      let w = colStart;
      for (let i = colStart; i < cols.length; i++) { const c = cols[i]; if (ownerOf.has(c) ? !ownerOf.get(c) : keepRect(c) || holderOf(c) === null) cols[w++] = c; else { stats.colliders++; bucket(c, "cols"); } }
      cols.length = w;
    }
    const pl = CBZ.platforms;
    if (pl && platStart != null && platStart < pl.length) {
      let w = platStart;
      for (let i = platStart; i < pl.length; i++) { const p = pl[i]; if (ownerOf.has(p) ? !ownerOf.get(p) : keepRect(p) || holderOf(p) === null) pl[w++] = p; else { stats.platforms++; bucket(p, "plats"); } }
      pl.length = w;
    }
    if (cells && CBZ.streamParkColliders) for (const e of cells.values()) CBZ.streamParkColliders(e.rect, e.cols, e.plats);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    /* MERGED AND PACKED WHILE IT WAITS (core/citystream.js streamCompactParked).
       What was taken is the raw build, thousands of single meshes. On a phone
       it is done here, under the loading card: it is the work the batch pass
       does for a start that keeps these buildings, and a phone cannot hold
       the raw ones while it plays. Elsewhere it is memory, not the first
       frame: one job an idle slice once the run is playing (config.js
       CBZ.afterBoot). Either way a job the player reaches first is merged as
       it stands up. */
    if (s.stream && CBZ.streamCompactParked) {
      const some = function (n) { try { return CBZ.streamCompactParked(root, n); } catch (e) { console.error("[compact parked]", e); return 0; } };
      const idle = function () { const n = some(1); stats.compacted = (stats.compacted || 0) + n; if (n) CBZ.afterBoot(idle); };
      if (CBZ.isMobileDevice || !CBZ.afterBoot) { stats.compacted = 0; for (let n; (n = some(1)) > 0;) { stats.compacted += n; yield; } } else CBZ.afterBoot(idle);
    }
    CBZ.slicePruneResult = stats;
    return stats;
  });

  // the top of o's detached subtree, or null when o is in the scene
  function detachedTop(o, root) {
    let p = o, top = o;
    while (p) { if (p === root || p.isScene) return null; top = p; p = p.parent; }
    return top;
  }
  CBZ.sliceDropDetachedLos = function (root, tops) {
    const L = CBZ.losBlockers; if (!L || !L.length) return 0;
    let w = 0, n = 0;
    for (let i = 0; i < L.length; i++) {
      const m = L[i], top = m ? detachedTop(m, root) : null;
      if (!top || (tops && !tops.has(top))) { L[w++] = m; continue; }
      n++;
      if (CBZ.streamParkLos) CBZ.streamParkLos(top, m);
    }
    L.length = w;
    return n;
  };

  /* ---- actors: traffic on the slice's own streets, the player in the slice */
  function roadRect(r) {
    const hw = (r.w || r.width || 10) / 2, hl = (r.len || 0) / 2;
    return r.vertical ? [r.x - hw, r.x + hw, r.z - hl, r.z + hl] : [r.x - hl, r.x + hl, r.z - hw, r.z + hw];
  }
  function roadInPlay(r) {
    const s = CBZ.slice; if (!s) return true;
    const b = roadRect(r);
    const cx = Math.max(b[0], Math.min(s.x, b[1])), cz = Math.max(b[2], Math.min(s.z, b[3]));
    return (cx - s.x) * (cx - s.x) + (cz - s.z) * (cz - s.z) <= s.r * s.r;
  }
  // every traffic placement (spawn and recycle) goes through CBZ.roadPick:
  // in a slice it only answers with a street inside the playable circle
  function wrapRoadPick() {
    if (!CBZ.slice || !CBZ.roadPick || CBZ.roadPick._slice) return;
    const orig = CBZ.roadPick;
    const w = function (opts) {
      const o = Object.assign({}, opts || {});
      const f = o.filter;
      o.filter = function (r) { return roadInPlay(r) && (!f || f(r)); };
      o.tries = Math.max(o.tries || 12, 48);
      return orig(o);
    };
    w._slice = true;
    CBZ.roadPick = w;
  }
  // the city's traffic count, scaled to the share of road length the slice holds
  CBZ.sliceTrafficCount = function (A, n) {
    if (!CBZ.slice || !A || !A.roads) return n;
    // A world whose fleet is a STOCK kept round the player (city/traffic.js
    // recycles it out of sight ahead of you) declares so: its count is
    // already the bubble's, not a share of the map's road (Frontier: 28 on a
    // phone, which this share cut to 10 for ~40 km of highway).
    if (CBZ.CITY && CBZ.CITY.trafficIsBubble) return n;
    wrapRoadPick();
    let all = 0, mine = 0;
    const s = CBZ.slice;
    for (const r of A.roads) {
      // length of the road's centreline inside the circle (coarse, 10 m steps)
      const L = r.len || 0; all += L;
      const steps = Math.max(1, Math.ceil(L / 10));
      let inside = 0;
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps - 0.5;
        const x = r.vertical ? r.x : r.x + t * L, z = r.vertical ? r.z + t * L : r.z;
        if ((x - s.x) * (x - s.x) + (z - s.z) * (z - s.z) <= s.r * s.r) inside++;
      }
      mine += L * inside / steps;
    }
    if (!(all > 0) || !(mine > 0)) return 0;
    // the downtown grid holds most of the traffic by design; never fewer than
    // a street's worth where the slice has streets
    return Math.max(8, Math.min(n, Math.round(n * Math.min(1, 3 * mine / all))));
  };
  // put the player on the slice's nearest street (or its centre)
  CBZ.slicePlacePlayer = function (A, P) {
    const s = CBZ.slice; if (!s || !P || !P.pos) return false;
    let bx = s.x, bz = s.z, bd = Infinity;
    for (const r of (A && A.roads) || []) {
      if (r.elevated) continue;
      const hl = (r.len || 0) / 2;
      // nearest point on the centreline, then onto the kerb side (footway)
      let x, z;
      if (r.vertical) { x = r.x + ((r.w || 10) / 2 + 1.5); z = Math.max(r.z - hl, Math.min(s.z, r.z + hl)); }
      else { z = r.z + ((r.w || 10) / 2 + 1.5); x = Math.max(r.x - hl, Math.min(s.x, r.x + hl)); }
      const d = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
      if (d < bd) { bd = d; bx = x; bz = z; }
    }
    if (bd > s.r * s.r) { bx = s.x; bz = s.z; }
    const y = A && A.groundHeightAt ? A.groundHeightAt(bx, bz) : 0;
    P.pos.set(bx, y, bz); P.vy = 0; P.grounded = true;
    const ch = CBZ.playerChar && CBZ.playerChar.group;
    if (ch) ch.position.copy(P.pos);
    return true;
  };

  /* The manifest (tools/city-slice-trace.mjs → src/city/slice_manifest.js)
     is only needed by a slice boot, so only a slice boot pays for parsing it.
     document.write from a parser-inserted script inserts a parser-blocking
     tag right here, before worldmap.js reads it. */
  // a streamed city boot (core/citystream.js, ?stream=1) needs it too
  /* STREAMING IS THE CITY, on every device (owner 2026-10-14: "it loads fast
     on my phone and takes forever on my Mac, the sharding should be on Mac
     too"). The whole continent at once is ~2.8 GB and a 74 s boot; the
     streamed city builds what is near the player and the rest as he comes.
     ?stream=0 boots the whole continent (tools that measure the full world). */
  const sp = q ? q.get("stream") : null;
  CBZ.STREAM_WANTED = !(sp === "0" || sp === "false");
  const wantManifest = S || CBZ.STREAM_WANTED;
  if (wantManifest && typeof document !== "undefined" && document.readyState === "loading") {
    try {
      // (a key of its own, that tools/bump-keys.mjs can see: borrowed from this
      // file's, a new recording never reached a phone that had the old one)
      document.write('<script src="src/city/slice_manifest.js?v=law1231"><\/script>');
    } catch (e) { console.warn("[slice] manifest not loaded", e); }
  }
})();
