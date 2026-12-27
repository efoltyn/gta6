/* ============================================================
   systems/resources.js — B7: HARVEST NODES (CITY ONLY).

   Trees, rocks and scrap piles where a downtown has them: the park, City
   Hall's gardens, the projects' yard, the dock yard (siteSpots below, read
   off city/downtown_plan.js; never on a pavement, never inside anything
   CBZ.placement already reserves). Swinging a melee blow at one (city/
   combat.js's lightAttack/heavyAttack, when there's no ped in the cone —
   see the CBZ.resourceHarvestSwing() calls added there) knocks Wood/Stone/
   Scrap into the player's city inventory (g.cityInv via CBZ.cityEcon),
   scaled by whichever tool is equipped (Hatchet on trees, Pickaxe on
   rocks). A depleted node poolReleases its instance and comes back later.

   DRAW-CALL / F6 DISCIPLINE: one CBZ.assets instanceable def per species
   (harvest-tree / harvest-rock / harvest-scrap) → ONE InstancedMesh each,
   addressed through CBZ.assets.poolAcquire/poolRelease (city/assets.js's
   F6 free-list) so a chopped-down tree actually frees its GPU slot instead
   of just hiding forever — and a respawn re-acquires (very likely the SAME
   slot back) rather than growing the pool without bound.

   PLACEMENT: named spots in the plan's places (siteSpots), each nudged by
   a seeded LCG (never Math.random: the same spots every run); a spot that
   something already stands on (a planted tree, a bench, a reserved
   footprint, a building) is left out. Each node reserves its footprint and
   carries a collider while it stands.

   Publishes:
     CBZ.resourceNodes            — live node records (see NODE SHAPE below)
     CBZ.resourceHarvestSwing()   — try to harvest whatever's directly in
                                    front of the player within melee reach;
                                    returns true if a swing landed on a node
   NODE SHAPE: { id, kind:"tree"|"rock"|"scrap", x, z, rot, scale, hp, maxHp,
                 poolKey, slot, depleted, respawnAt }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  const A = CBZ.assets;

  function cmat(hex, opts) {
    if (CBZ.cmat) return CBZ.cmat(hex, opts);
    if (CBZ.mat) return CBZ.mat(hex, opts);
    return new THREE.MeshLambertMaterial({ color: hex });
  }
  // ============================================================
  //  ASSET DEFS — one instanceable single-mesh species per kind so
  //  poolAcquire/poolRelease (the fast, addressable path) is always
  //  available; each also ships a build() for feature-parity with the
  //  rest of city/assets.js's registry even though this file only ever
  //  goes through the pool path.
  // ============================================================
  // the young street tree (world/vegetation.js planted), three quarters grown: 4.1 m, its crown 1.2 m out
  const GROWN = 0.74;
  const tree = function () { return CBZ.vegetationKit && CBZ.vegetationKit.planted ? CBZ.vegetationKit.planted("street") : null; };
  const standsAs = function (geo, mat, y) { return function (ctx) { const m = new THREE.Mesh(geo(), mat()); m.scale.setScalar(ctx.scale || 1); m.position.y = (y || 0) * (ctx.scale || 1); ctx.group.add(m); return m; }; };
  let _wood = null; const woodGeo = function () { return _wood || (_wood = tree().wood.clone().scale(GROWN, GROWN, GROWN)); }, woodMat = function () { return CBZ.vegetationKit.material("wood", tree().bark); };
  if (A && !A.has("harvest-tree") && tree()) {
    A.define("harvest-tree", { footprint: { hx: 0.6, hz: 0.6 }, clearance: 0.6, y1: 6, zone: "nature", instanceable: true, geom: woodGeo, material: woodMat, build: standsAs(woodGeo, woodMat) });
  }
  // its leaves: a second draw at the same places (the wood's own matrices)
  function crownOf(wood) {
    const V = CBZ.vegetationKit, t = tree(), L = V.leaves(t.crown, t.hex[1]), m = new THREE.InstancedMesh(L.geometry.clone().translate(0, t.seat, 0).scale(GROWN, GROWN, GROWN), L.material, 1);
    m.instanceMatrix = wood.instanceMatrix; Object.defineProperty(m, "count", { get: function () { return wood.count; }, set: function () {} });
    m.name = "harvest-tree-leaves"; m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.customDepthMaterial = V.depthMaterial("foliage"); return m;
  }
  const rockGeo = function () { return CBZ.makeRock(0.7, 0x2E5716, 1, { scrapes: 9, depthMin: 0.06, depthMax: 0.34 }); }, rockMat = function () { const m = cmat(0x7c7a73); m.flatShading = true; return m; };
  if (A && !A.has("harvest-rock")) {
    A.define("harvest-rock", {
      footprint: { hx: 0.7, hz: 0.7 }, clearance: 0.4, y1: 1.2, zone: "nature",
      instanceable: true,
      geom: rockGeo, material: rockMat, build: standsAs(rockGeo, rockMat, 0.35),
    });
  }
  const scrapGeo = function () { return CBZ.propModel("scrapPile"); }, scrapMat = function () { return CBZ.propMaterial(); };
  if (A && !A.has("harvest-scrap")) {
    A.define("harvest-scrap", { footprint: { hx: 0.6, hz: 0.5 }, clearance: 0.3, y1: 0.7, zone: "nature", instanceable: true, geom: scrapGeo, material: scrapMat, build: standsAs(scrapGeo, scrapMat) });
  }

  // ============================================================
  //  SCATTER — deterministic LCG (never Math.random)
  // ============================================================
  let _s = 424242;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }

  const CAP = { tree: 40, rock: 24, scrap: 24 };          // pool capacity, headroom above the spots (siteSpots)
  const HP0 = { tree: 10, rock: 12, scrap: 8 };
  const POOLKEY = { tree: "harvest-tree", rock: "harvest-rock", scrap: "harvest-scrap" };
  const RESOURCE_OF = { tree: "Wood", rock: "Stone", scrap: "Scrap" };
  const RESPAWN_MS = 240000;                              // 240s

  CBZ.resourceNodes = CBZ.resourceNodes || [];
  let built = false, nextId = 1;

  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(),
    _sc = new THREE.Vector3(), _ax = new THREE.Vector3(0, 1, 0);

  // (re)acquire a pool slot for `node` and write its transform. Used both at
  // first placement and again on respawn (same x/z/rot/scale each time).
  function acquireAndSet(node) {
    if (!A) return false;
    const rec = A.poolAcquire(POOLKEY[node.kind], CAP[node.kind]);
    if (!rec) return false;
    node.slot = rec.index;
    _q.setFromAxisAngle(_ax, node.rot);
    _v.set(node.x, node.y || 0, node.z);
    _sc.set(node.scale, node.scale, node.scale);
    _m4.compose(_v, _q, _sc);
    rec.mesh.setMatrixAt(node.slot, _m4);
    rec.mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  function tooClose(list, x, z, min) {
    for (let i = 0; i < list.length; i++) { const n = list[i]; if (Math.hypot(n.x - x, n.z - z) < min) return true; }
    return false;
  }
  // the node's collider in (on) or out of the world. colliderAdd/Remove
  // (systems/physics.js) edit only the grid cells the box covers; a splice
  // and a dirty flag rebuilt the whole broadphase on the next query, a
  // hitch on every chop and every respawn.
  function setCollider(node, on) {
    const L = CBZ.colliders, c = node.col;
    if (!L || !c) return;
    const i = L.indexOf(c);
    if (on && i < 0) {
      if (CBZ.colliderAdd) CBZ.colliderAdd(c);
      else { L.push(c); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    } else if (!on && i >= 0) {
      if (CBZ.colliderRemove) CBZ.colliderRemove(c, i);
      else { L.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    }
  }

  /* WHERE THEY STAND. They were scattered down every street line at 2.5-6.5
     m past the kerb: on the footway's back edge, on shop forecourts, in
     building fronts, sixty trees, forty rocks and thirty scrap piles along a
     downtown's pavements (and never drawn: the pools were never put in the
     scene). A downtown has these things in a few places, and the plan
     (city/downtown_plan.js) says where each one is:
       trees   on the park's lawns (round its fountain, clear of the paths
               and its own four trees), two more in each of City Hall's
               gardens, and at the corners of the projects' yard
       rocks   landscape boulders by the park's benches; boulders along the
               projects' yard's open sides, where they keep cars off it (as
               cities do); stone piles in the dock yard
       scrap   along the dock yard's fences (the chop shop and the pawn shop
               behind it), and behind the hideouts on the projects' yard
     Each is a spot, not a quota: a spot that something else already stands
     on is left out. */
  function siteSpots(AR) {
    const out = [];
    const P = AR && AR.plan;
    if (!P) return out;
    const G = P.ground || [];
    const one = function (role, name) { for (const g of G) if (g.role === role && (!name || g.name === name)) return g; return null; };
    const park = (AR.lots || []).find(function (l) { return l && l.plan && l.plan.use === "park"; });
    if (park) {
      const k = (park.w || 46) / 46;
      for (const q of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        for (const p of [[6.5, 17.5], [17.5, 6.5], [17.6, 17.6]]) out.push({ kind: "tree", x: park.cx + q[0] * p[0] * k, z: park.cz + q[1] * p[1] * k });
        out.push({ kind: "rock", x: park.cx + q[0] * 9.2 * k, z: park.cz + q[1] * 4.6 * k });
      }
    }
    for (const g of G) {
      if (g.role !== "green") continue;
      const mx = (g.minX + g.maxX) / 2, mz = (g.minZ + g.maxZ) / 2, alongZ = (g.maxZ - g.minZ) >= (g.maxX - g.minX);
      for (const e of [-1, 1]) out.push(alongZ ? { kind: "tree", x: mx + e * ((g.maxX - g.minX) / 2 - 4), z: mz } : { kind: "tree", x: mx, z: mz + e * ((g.maxZ - g.minZ) / 2 - 4) });
    }
    const yard = one("court");
    if (yard) {
      for (const xe of [yard.minX + 5, yard.maxX - 5]) for (const ze of [yard.minZ + 4, yard.maxZ - 4]) out.push({ kind: "tree", x: xe, z: ze });
      for (const xe of [yard.minX + 1.2, yard.maxX - 1.2]) for (const f of [0.22, 0.5, 0.78]) out.push({ kind: "rock", x: xe, z: yard.minZ + (yard.maxZ - yard.minZ) * f });
      out.push({ kind: "scrap", x: yard.minX + 12, z: yard.minZ + 2.4 }, { kind: "scrap", x: yard.minX + 12, z: yard.maxZ - 2.4 });
    }
    const dock = one("yard");
    if (dock) {
      const bx = dock.minX + 1.7, bz = dock.maxZ - 1.7;                 // the west and the back fence, inside
      out.push({ kind: "rock", x: bx, z: dock.minZ + 10 }, { kind: "scrap", x: bx, z: dock.minZ + 17 }, { kind: "rock", x: bx, z: dock.minZ + 24 });
      for (let t = 6, k = 0; dock.minX + t < dock.maxX - 14; t += 7, k++) out.push({ kind: k === 2 ? "rock" : "scrap", x: dock.minX + t, z: bz });
    }
    return out;
  }

  function build() {
    built = true;                       // never retry every frame even if something below bails
    if (!A || !CBZ.placement || !CBZ.CITY) return;
    if (CBZ.treeAuditResetSite) CBZ.treeAuditResetSite("harvest");
    const AR = CBZ.city && CBZ.city.arena;
    if (!AR || !AR.root) return;
    // THE POOLS ARE IN THE WORLD. Each species is one instanced draw; they
    // were made and filled and never added to the scene.
    for (const kind of ["tree", "rock", "scrap"]) {
      const pool = A.pool(POOLKEY[kind], CAP[kind]);
      if (pool && pool.mesh) {
        pool.mesh.castShadow = true; pool.mesh.receiveShadow = true;
        pool.mesh.name = POOLKEY[kind];
        if (pool.mesh.parent !== AR.root) { AR.root.add(pool.mesh); if (kind === "tree") AR.root.add(crownOf(pool.mesh)); }
      }
    }
    // what already stands in these places: their own trees, benches, the cars
    const taken = [];
    for (const t of (AR.planTrees || [])) taken.push({ x: t.x, z: t.z, r: 2.6 });
    for (const l of (AR.lots || [])) if (l && l.groundTrees) for (const t of l.groundTrees) taken.push({ x: t.x, z: t.z, r: 3.2 });
    for (const p of (AR.streetProps || [])) if (p && isFinite(p.x)) taken.push({ x: p.x, z: p.z, r: 1.2 });
    const hitsTaken = function (x, z, r) { for (const q of taken) if (Math.hypot(q.x - x, q.z - z) < q.r + r) return true; return false; };
    const R_OF = { tree: 1.0, rock: 0.8, scrap: 0.7 };
    // NOTHING SOLID STANDS THERE ALREADY: a hedge, a bench, a fence, whatever
    // the park's own kit built (its pavilion, its toilets, its playground
    // register colliders and nothing else this pass reads). Above the kerb
    // and below a canopy: a low step or an overhead beam is not in the way.
    const nearBuf = [];
    const solidAt = function (x, z, r, gy) {
      if (!CBZ.queryCollidersNear) return false;
      const list = CBZ.queryCollidersNear(x, z, r + 0.5, nearBuf);
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.y1 != null && c.y1 < gy + 0.3) continue;
        if (c.y0 != null && c.y0 > gy + 2.5) continue;
        if (c.maxX > x - r && c.minX < x + r && c.maxZ > z - r && c.minZ < z + r) return true;
      }
      return false;
    };
    const SK = CBZ.streetKit;
    const placed = [];
    for (const sp of siteSpots(AR)) {
      const kind = sp.kind;
      const x = sp.x + (rng() - 0.5) * 0.8, z = sp.z + (rng() - 0.5) * 0.8;
      const rot = rng() * Math.PI * 2;
      const scale = kind === "tree" ? 0.95 + rng() * 0.35 : kind === "rock" ? 0.8 + rng() * 0.5 : 0.9 + rng() * 0.25;
      if (tooClose(placed, x, z, 3.0)) continue;
      if (hitsTaken(x, z, R_OF[kind])) continue;
      const hx = R_OF[kind] * scale;
      const rect = { minX: x - hx, maxX: x + hx, minZ: z - hx, maxZ: z + hx };
      if (!CBZ.placement.isFree(rect)) continue;
      if (CBZ.alleyGapAt && CBZ.alleyGapAt(x, z).inside) continue;          // never in a building
      // THE GROUND IT STANDS ON. Nodes used to be planted at y 0 while the
      // footway / lot they stand on is 0.125-0.18 up: every harvest tree's
      // root flare was buried and its trunk came straight out of the
      // paving, every rock and scrap pile sunk to its knees.
      let gy = SK && SK.heightAt ? SK.heightAt(x, z) : null;
      if (gy == null && typeof CBZ.floorAt === "function") gy = CBZ.floorAt(x, z);
      if (!Number.isFinite(gy)) gy = 0;
      if (solidAt(x, z, hx, gy)) continue;
      const node = {
        id: nextId++, kind: kind, x: x, y: gy, z: z, rot: rot, scale: scale,
        hp: HP0[kind], maxHp: HP0[kind], poolKey: POOLKEY[kind], slot: -1,
        depleted: false, respawnAt: 0, col: null,
      };
      if (!acquireAndSet(node)) continue;    // pool at capacity: skip this candidate
      // A THING YOU CAN SEE YOU CANNOT WALK THROUGH: the trunk, the
      // boulder, the pile (taken away while the node is used up)
      const cr = kind === "tree" ? 0.24 * scale : kind === "rock" ? 0.55 * scale : 0.5 * scale;
      node.col = { minX: x - cr, maxX: x + cr, minZ: z - cr, maxZ: z + cr, ref: null, noCam: true, noBreach: true,
        y0: node.y, y1: node.y + (kind === "tree" ? 3.5 : kind === "rock" ? 0.85 * scale : 0.55 * scale) };
      setCollider(node, true);
      if (kind === "tree" && CBZ.treeRegisterTree) {
        const parts = []; CBZ.treeAabbPush(parts, _m4, -1.2, -0.06, -1.2, 1.2, 4.1, 1.2);      // (_m4 still holds this node's matrix; a felled one is not asked about)
        CBZ.treeRegisterTree("harvest", node.y, parts, (function (nd) { return function () { return !nd.depleted && nd.slot >= 0; }; })(node));
      }
      CBZ.placement.reserve(rect);
      placed.push(node);
    }
    CBZ.resourceNodes.push.apply(CBZ.resourceNodes, placed);
    { const p = A.pool(POOLKEY.scrap, CAP.scrap); if (p && p.mesh && p.mesh.count) CBZ.propFar(p.mesh); }      // (now that they are all in it)
    AR._harvest = placed.reduce(function (a, n) { a[n.kind] = (a[n.kind] || 0) + 1; return a; }, {});
    // contact: the crown's shade under every harvest tree (a stump keeps it)
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (CBZ.treeFoot && root) {
      const feet = [];
      for (const n of placed) if (n.kind === "tree") feet.push(n.x, n.y, n.z, 1.3 * n.scale, 0);
      CBZ.treeFoot.add(root, feet, { name: "harvest-trees", fogScale: 0.10 });
    }
  }

  // ============================================================
  //  RESPAWN — mirrors city/roofloot.js's own restock-timer pattern.
  // ============================================================
  CBZ.onUpdate(36.75, function (dt) {           // near roofloot's 36.7 band — same kind of "world content" tick
    if (g.mode !== "city") return;
    if (!built) {
      if (CBZ.city && CBZ.city.arena) build();
      if (!built) return;
    }
    const now = CBZ.now || 0;
    const nodes = CBZ.resourceNodes;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.depleted && now >= n.respawnAt) {
        n.hp = n.maxHp; n.depleted = false;
        acquireAndSet(n);
        setCollider(n, true);
      }
    }
  });

  // ============================================================
  //  HARVESTING — called from city/combat.js's lightAttack/heavyAttack when
  //  the swing found no ped in front (aimTarget only ever considers cityCops/
  //  cityPeds, so a miss there is exactly "nothing but maybe a node here").
  // ============================================================
  const REACH = 2.2;      // "nearest node < 2.2m in the facing direction" per the task spec
  const CONE = 0.5;       // forgiving ~60° half-cone, same spirit as combat.js's own aimTarget cone

  function lookDir() {
    const y = CBZ.cam ? CBZ.cam.yaw : 0;
    return { x: -Math.sin(y), z: -Math.cos(y) };
  }

  function nearestNode(px, pz, dir) {
    let best = null, bd = REACH;
    const nodes = CBZ.resourceNodes;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.depleted) continue;
      const dx = n.x - px, dz = n.z - pz, d = Math.hypot(dx, dz);
      if (d > REACH || d < 0.15) continue;
      const dot = (dx / d) * dir.x + (dz / d) * dir.z;
      if (dot < CONE) continue;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // Tool multiplier: Hatchet chops trees 3x, Pickaxe mines rocks 3x, bare
  // hands (or the wrong tool) are 1x. "Equipped" reads the SAME slot
  // city/combat.js's melee weapons already occupy (CBZ.cityCurrentWeaponName
  // → g.cityMeleeWeapon) — see city/economy.js's Hatchet/Pickaxe entries,
  // which carry melee:true so CBZ.cityGiveWeapon puts them there with zero
  // special-casing (tools are bought/looted; crafting is deleted).
  function toolMult(kind, tool) {
    if (kind === "tree" && tool === "Hatchet") return 3;
    if (kind === "rock" && tool === "Pickaxe") return 3;
    return 1;
  }

  CBZ.resourceHarvestSwing = function () {
    if (g.mode !== "city" || !CBZ.player || !CBZ.resourceNodes || !CBZ.resourceNodes.length) return false;
    const P = CBZ.player;
    const node = nearestNode(P.pos.x, P.pos.z, lookDir());
    if (!node) return false;
    const tool = CBZ.cityCurrentWeaponName ? CBZ.cityCurrentWeaponName() : null;
    const mult = toolMult(node.kind, tool);
    const base = 1 + ((rng() * 2) | 0);              // 1-2 units per hit, bare-handed
    const give = base * mult;
    node.hp -= give;
    if (CBZ.cityEcon && CBZ.cityEcon.add) CBZ.cityEcon.add(RESOURCE_OF[node.kind], give);
    if (node.kind !== "rock" && CBZ.sfx) CBZ.sfx("hit");
    if (CBZ.flashHint) CBZ.flashHint("+" + give + " " + RESOURCE_OF[node.kind], 0.8);
    if (node.hp <= 0 && !node.depleted) {
      node.depleted = true;
      node.respawnAt = (CBZ.now || 0) + RESPAWN_MS;
      if (node.slot >= 0 && A) A.poolRelease(node.poolKey, node.slot);
      setCollider(node, false);
      if (CBZ.flashHint) CBZ.flashHint((node.kind === "tree" ? "Tree" : node.kind === "rock" ? "Rock" : "Scrap pile") + " depleted", 1.0);
    }
    return true;
  };
})();
