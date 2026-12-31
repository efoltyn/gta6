/* ============================================================
   city/collapse.js — HOW BUILDINGS BREAK. One structural model for every
   building in every game: Gang City's RPGs, airstrikes and planes, the
   disaster island's quake / tornado / sinkhole / meteor / tsunami, the nuke.

   OWNER BRIEF (2026-10-14): "almost voxel", Teardown-style. The building is
   made of real breakable structural pieces, not swapped for generic rubble;
   pieces are supported by what is under them; damage removes pieces and
   whatever is left unsupported falls; a corner gives and the floors above
   sag and pancake, or a tower tips over as one mass and breaks on impact;
   soft storeys fail first; falling pieces are real bodies that break again
   when they land, pile up, crush cars; dust comes off the collapse and the
   rooms show on the cut faces. Lazily, only the building being hit, and on
   a phone.

   WHAT WAS HERE BEFORE, and why it went. This file used to be a CHOREOGRAPHER:
   a building that structural.js condemned was cut into storey bands and one
   of five scripted motions (pancake / topple / shear / fold / crumble) was
   played on them, every band bursting into debris at a scripted moment. The
   look was the building's own, but nothing in it was structural: the motion
   was picked from a table before anything moved, a hit on the left side and
   a hit on the right side produced the same fall, nothing a disaster did
   could take away part of a building and leave the rest standing, and the
   pieces were made at a scripted instant rather than when something broke.
   The band shell, the grammar registry and the job choreography are deleted.
   What replaced them:

   1. THE CUT (section 3). The first time a building is damaged it is cut —
      in slices across frames, never at boot, never any building but that
      one — along its OWN lines: every storey line (just under each floor
      slab) and the bay lines between its windows (read off the building's
      own openings, so a cut runs down a pier, never through a window). Its
      real triangles — walls, facade relief, trim, veneer, glass, floor
      plates, the furniture of the rooms — are clipped exactly at those
      planes, so every CHUNK is a piece of the actual building: a wall panel
      (one bay of one face for one storey, with its windows), a floor tile
      (one bay-by-bay slab with the room on it and the columns under the
      next one), a roof section, a parapet / cornice run. The cut faces get
      caps in the material's broken-core colour: slab edges, wall sections.
      The standing building is then drawn from a few merged meshes (bands of
      storeys x materials), so a cut building costs about what it did whole.
   2. THE LOAD PATH (section 4). Chunks know what is under them, beside them
      and on them. Every tenth of a second a damaged building is solved:
      what is HELD (by the ground, through the chunks under it, or hanging
      off a neighbour), what each chunk CARRIES (its weight plus its share of
      everything above), and whether that exceeds what it was DESIGNED for.
      Capacities are designed from the intact load times a safety factor, so
      an undamaged building stands with margin everywhere; the factor drops
      on a storey that is mostly glass (a storefront, a lobby): the soft
      storey, which fails first. Three things then happen on their own:
        crush   — an overloaded chunk fails; its load moves to its
                  neighbours, who may fail next tick: the collapse PROPAGATES
        orphan  — what is no longer held falls, as connected clusters
        tip     — when the weight above a storey stands outside what is left
                  under it, everything above goes as ONE MASS and rotates
                  over the stump's edge: a tower topples toward its wound.
      Frames (steel, concrete, curtain wall) and slender stacks act RIGID:
      a hole hangs off the frame and the whole top tips; brittle low masonry
      shears: the part over the hole drops, the rest stands.
   3. THE FALL (section 5). Falling clusters are rigid bodies with real mass
      and inertia, resting on the ground, the stump, the rubble and other
      buildings. A falling mass that lands on its own stump crushes the
      storey under it and loses only the energy that took — the pancake runs
      down the building. A hard landing breaks a body: a tower into
      segments, a segment into chunks, a chunk into Voronoi pieces of itself
      (CBZ.debris.shatter). A body that stops is baked into the merged static
      rubble (CBZ.debris.bake): one draw per material per cell, a solid
      collider, a height-field the next piece piles on. Cars underneath are
      crushed; people underneath are killed through the shared kill bus.
   4. THE BUDGET. Structural bodies awake at once are capped per device
      (phone 14, tablet 24, desktop 48); a split that would exceed it
      shatters or bakes the overflow instead. Debris pieces ride debris.js's
      own device caps. Cutting runs a few milliseconds a frame.

   THE API (every disaster calls these; none of them needs to know chunks):
     CBZ.collapse.damage(building, point, radius, energy, dir, opts)
         energy in MJ (an RPG ~3, C4 ~6, a car bomb ~25, a 500 lb bomb ~90,
         a meteor hundreds); radius in metres; dir the push (optional).
         Chunks inside the radius lose integrity by energy/toughness; a chunk
         that reaches zero is blown out as pieces of itself.
     CBZ.collapse.undermine(building, region, opts)
         region {x, z, r} or {minX, maxX, minZ, maxZ}: the ground under those
         chunks is gone (sinkhole, liquefaction, a washed-out bank). opts.depth
         lowers the ground the falling pieces land on there.
     CBZ.collapse.shake(building, intensity, dir)    a quake's cyclic damage:
         soft storeys and glassy walls lose the most
     CBZ.collapse.fracture(building)  cut it now (otherwise the first damage does)
     CBZ.collapse.play(desc, opts)    THE CONDEMNED PATH (structural.js,
         strike.js, disasters.js): the building comes down, all of it. The
         wound is removed for real (one side of the wound storey, or the whole
         storey for a controlled drop / a pancake frame), and the load path
         does the rest; the design margin is then run down so nothing is left
         standing. onSwap / onGround / onDone as before.
     CBZ.collapse.stats(building) / isFractured / forget / debug / audit
   `building` is a Gang City record (cityMakeBuilding), its lot, an island
   building record, or a desc {group, ox, oz, w, d, h, storeys, ...}.

   DETERMINISM: runtime spectacle over an already-decided outcome, so
   Math.random is legal here (the licence structural.js's FX carry). Which
   building came down is still decided and replayed by structural.js and
   demolition.js; the rubble those ledgers serialise is theirs.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  if (CBZ.collapse) return;                       // idempotent family guard

  CBZ.CONFIG = CBZ.CONFIG || {};
  // Master switch. false → play() returns null and every caller keeps the
  // fallback it has (structural.js snaps to rubble, the island its old sink).
  if (CBZ.CONFIG.COLLAPSE_V2 == null) CBZ.CONFIG.COLLAPSE_V2 = true;
  // The pieces. false → chunks that break vanish into dust instead of
  // shattering into rigid pieces of themselves.
  if (CBZ.CONFIG.COLLAPSE_FRAGMENTS == null) CBZ.CONFIG.COLLAPSE_FRAGMENTS = true;
  // The progressive damage (real carves at the wound) on a building that is
  // still STANDING.
  if (CBZ.CONFIG.COLLAPSE_SKIN == null) CBZ.CONFIG.COLLAPSE_SKIN = true;

  const C = (CBZ.collapse = {});
  const G = 9.81;

  function qs(lo, hi) { return CBZ.qScale ? CBZ.qScale(lo, hi) : (lo + hi) / 2; }
  function rnd() { return Math.random(); }
  function shade(hex, f) {
    const r = Math.max(0, Math.min(255, (((hex >> 16) & 255) * f) | 0));
    const g = Math.max(0, Math.min(255, (((hex >> 8) & 255) * f) | 0));
    const b = Math.max(0, Math.min(255, ((hex & 255) * f) | 0));
    return (r << 16) | (g << 8) | b;
  }
  function mix(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return ((((ar + (br - ar) * t) | 0) << 16) | (((ag + (bg - ag) * t) | 0) << 8) | (((ab + (bb - ab) * t) | 0)));
  }
  function mat(col) {
    if (CBZ.cmat) return CBZ.cmat(col);
    return new THREE.MeshLambertMaterial({ color: col });
  }

  /* ============================================================
     1. WHAT IS IT MADE OF — the declarative materials table.

     Every number here is a PHYSICAL property something below reads.
     Nothing in this table names a building, a lot, a district or a facade.

       ductile   0..1  how far the frame deforms before it lets go; >= 0.4
                       makes the building act RIGID (a hole hangs off the
                       frame, the whole top tips as one mass)
       hinge     0..1  tendency to rotate about a base hinge: a slender
                       stack with a high hinge is rigid too
       frag/fragSize   how many / how big the pieces it breaks into
       dust      x     dust volume
       spread    x     how far outward pieces are thrown
       tone      0..1  shade of the BROKEN face (the cut caps)
       burn      0..1  does it feed a fire (structural.js's fire model)
       sf              design safety factor: capacity = sf x intact load
       hang            what a chunk can hang off its neighbour, as a
                       fraction of its capacity (a cantilever / a frame)
       breakV  m/s     a falling mass breaks apart landing faster than this
       shatterV m/s    a single chunk shatters into pieces above this
       tough   MJ/t^.8 blast energy to blow a chunk out, per its mass^0.8
       rho     t/m3    the wall solid's density
     ============================================================ */
  const MATERIALS = {
    masonry:  { label: "unreinforced masonry", ductile: 0.10, hinge: 0.85, frag: 1.35, fragSize: 0.75, dust: 1.30, rate: 1.15, spread: 1.25, tone: 0.62, burn: 0.05, sf: 2.0, hang: 0.10, breakV: 2.6, shatterV: 5.0, tough: 0.30, rho: 1.9 },
    brick:    { label: "load-bearing brick",   ductile: 0.18, hinge: 0.70, frag: 1.25, fragSize: 0.80, dust: 1.15, rate: 1.05, spread: 1.10, tone: 0.58, burn: 0.10, sf: 2.2, hang: 0.15, breakV: 3.0, shatterV: 6.0, tough: 0.35, rho: 1.9 },
    adobe:    { label: "adobe / rammed earth", ductile: 0.05, hinge: 0.45, frag: 1.50, fragSize: 0.62, dust: 1.55, rate: 1.35, spread: 1.05, tone: 0.70, burn: 0.05, sf: 1.8, hang: 0.05, breakV: 2.0, shatterV: 4.0, tough: 0.20, rho: 1.7 },
    stone:    { label: "cut stone",            ductile: 0.08, hinge: 0.90, frag: 0.95, fragSize: 1.25, dust: 1.20, rate: 0.90, spread: 1.30, tone: 0.66, burn: 0.02, sf: 2.4, hang: 0.10, breakV: 3.0, shatterV: 6.5, tough: 0.45, rho: 2.4 },
    concrete: { label: "reinforced concrete",  ductile: 0.45, hinge: 0.25, frag: 0.85, fragSize: 1.35, dust: 1.10, rate: 0.95, spread: 0.85, tone: 0.55, burn: 0.05, sf: 2.6, hang: 0.35, breakV: 4.0, shatterV: 8.0, tough: 0.55, rho: 2.4 },
    steel:    { label: "steel frame",          ductile: 0.85, hinge: 0.10, frag: 0.70, fragSize: 1.15, dust: 0.80, rate: 0.80, spread: 0.70, tone: 0.42, burn: 0.20, sf: 3.0, hang: 0.55, breakV: 6.0, shatterV: 11.0, tough: 0.70, rho: 1.6 },
    glassbox: { label: "curtain-wall frame",   ductile: 0.75, hinge: 0.12, frag: 1.10, fragSize: 0.70, dust: 0.70, rate: 0.90, spread: 0.95, tone: 0.36, burn: 0.25, sf: 2.8, hang: 0.45, breakV: 5.0, shatterV: 10.0, tough: 0.60, rho: 1.5 },
    timber:   { label: "timber frame",         ductile: 0.55, hinge: 0.35, frag: 1.20, fragSize: 0.70, dust: 0.55, rate: 1.30, spread: 0.80, tone: 0.74, burn: 0.90, sf: 2.4, hang: 0.30, breakV: 4.0, shatterV: 7.0, tough: 0.25, rho: 0.7 },
  };
  C.MATERIALS = MATERIALS;


  /* WHICH MATERIAL — asked of the FACADE first, inferred only as a fallback.

     A facade grammar knows what it is: city/facades/adobe.js is adobe and
     city/facades/megabrace.js is a braced steel tube. So the answer lives at
     the definition site (`registerFacade({ structure: "adobe" })`) and this
     file never carries a table of facade names — that would be exactly the
     hardcoding the brief forbids, and it would rot the moment somebody added
     a 32nd grammar.

     The inference below is the honest fallback for an UNDRESSED building, and
     it reads only physical facts the building itself carries: does it have a
     masonry colourway, how many storeys does it stand, how big is its plan.
     Every one of those is a real-world predictor of structural system, which
     is why it is a defensible default rather than a guess. */
  function materialOf(desc) {
    let id = null;
    if (desc.style && CBZ.facadeDef) {
      const def = CBZ.facadeDef(desc.style);
      if (def && def.structure) id = def.structure;
    }
    if (!id && desc.material) id = desc.material;
    if (!id) {
      const st = desc.storeys || 1;
      const plan = (desc.w || 10) * (desc.d || 10);
      if (desc.masonry) id = st >= 6 ? "concrete" : "brick";
      else if (st >= 14) id = "steel";
      else if (st >= 8) id = "glassbox";
      else if (st >= 4) id = "concrete";
      else if (st <= 2 && plan < 220) id = "timber";
      else id = "brick";
    }
    return MATERIALS[id] ? id : "concrete";
  }


  C.profile = function (desc) {
    const w = Math.max(1, desc.w || 10), d = Math.max(1, desc.d || 10);
    const h = Math.max(2, desc.h || (desc.storeys || 1) * (desc.FH || 3.2));
    const mId = materialOf(desc);
    const m = MATERIALS[mId];
    const minSide = Math.min(w, d);
    return {
      material: mId, m: m,
      w: w, d: d, h: h,
      storeys: Math.max(1, desc.storeys || Math.round(h / (desc.FH || 3.2)) || 1),
      FH: desc.FH || (h / Math.max(1, desc.storeys || 1)),
      slender: h / minSide,
      mass: w * d * h,
      // how brittle the whole assembly is — the number the grammars weigh
      brittle: 1 - m.ductile,
    };
  };


  /* ============================================================
     2. THE BUILDING'S MATERIALS (read by demolition.js's mound and
     structural.js's chips, and by the skin below): its own solids.
     ============================================================ */
  const owners = new Set();           // every building key we have thrown debris for
  // What the rubble is made of, from the building's structural system (the
  // MATERIALS table above). Only used where the material itself says nothing
  // more specific: a named/transparent pane stays glass, a metal trim metal.
  const RUBBLE_KIND = {
    masonry: "brick", brick: "brick", adobe: "dirt", stone: "rock",
    concrete: "concrete", steel: "concrete", glassbox: "concrete", timber: "wood",
  };

  const HAS3 = typeof THREE !== "undefined";
  const _bb = HAS3 ? new THREE.Box3() : null, _mw = HAS3 ? new THREE.Matrix4() : null;
  const stoodAt = function (o) { return CBZ.worldOf ? CBZ.worldOf(o, _mw) : o.matrixWorld; }, dataOf = function (o) { return CBZ.dataOf ? CBZ.dataOf(o) : o.userData; };      // (core/piece.js: the walls stay their numbers)
  const _sz = HAS3 ? new THREE.Vector3() : null;
  const _n3 = HAS3 ? new THREE.Matrix3() : null;
  let paneUnit = null;                // a pooled (instanced) pane is read through a unit box
  function paneGeo() {
    if (!paneUnit) { paneUnit = new THREE.BoxGeometry(1, 1, 1); paneUnit._shared = true; }
    return paneUnit;
  }
  function isGlass(m) {
    if (!m) return false;
    if (m.transparent && m.opacity < 0.9) return true;
    return /glass|window|pane/i.test(m.name || "");
  }
  /* GLASS DRAWS AS THE PANE DID. The pools draw a building's glass with no
     shadows, after the opaque world (renderOrder 1). Cut into the standing
     bands, a falling block or the kept rubble, the same glass casting and
     receiving shadows reads darker than the pane next to it that has not
     broken yet, so every mesh of see-through glass keeps the pool's
     settings. */
  function glassDraw(ms) {
    const m = ms.material;
    if (!m || !(m.transparent || isGlass(m))) return ms;
    if (!m.transparent && m.opacity >= 0.9) return ms;          // an opaque mirror-glass skin is a wall
    ms.castShadow = false; ms.receiveShadow = false;
    if (ms.renderOrder < 1) ms.renderOrder = 1;
    return ms;
  }
  function visibleIn(o, top) {
    // Cull flags are local to this view. Keep the same structural solids on
    // every peer, still excluding genuinely removed or breached parts.
    for (let a = o; a && a !== top; a = a.parent) {
      if (a.visible === false && !a._cbzScopeHidden && !a._cbzFarcullHid && !a._cbzFogHid) return false;
    }
    return true;
  }

  /* THE BUILDING'S OWN SOLIDS, read at the swap.

     desc.group   the building's real Object3D (city: b.group)
     desc.solids  meshes that are drawn through core/batch.js's merged copy
                  and are therefore visible=false on their own (the storey
                  walls, slabs, parapets: b.losMeshes). They are still the
                  building; batch only stopped them drawing individually.
     desc.panes   b.windows — the glass lives in instanced pools, so each
                  intact pane is read as its own world box in its pool's
                  own material.
     Furniture and interior partitions (anything that stays more than a
     metre inside the footprint and is not a floor plate) are left out: they
     cannot be seen during a fall and would only cost draw calls. A carved
     wall (`_breached`) is left out too: its remnants stand in for it.
     Returns [{geo, mat, m (building-local), cx, cy, cz, vol, slab, glass}]. */
  function gatherSolids(desc) {
    const grp = desc.group;
    if (!HAS3 || !grp || !grp.isObject3D) return null;
    const solids = new Set(desc.solids || []);
    const ox = desc.ox, oy = desc.gy || 0, oz = desc.oz;
    const hw = Math.max(1, desc.w || 10) / 2, hd = Math.max(1, desc.d || 10) / 2;
    const out = [];
    // THE SKIN, not the shell: a perimeter wall under a facade skin is read in
    // the skin's material (buildings.js CBZ.citySkin, per face), so the shell
    // that falls and every piece cut from it wear the brick / ashlar / stucco
    // that was on screen, not the shell's hidden base tint.
    const bld = (grp.userData && grp.userData.bld) || null;
    const skinnable = !!(bld && CBZ.citySkin && CBZ.cityIsShellMat);
    try { grp.updateWorldMatrix(true, true); } catch (e) { return null; }
    grp.traverse(function (o) {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) return;
      const ud = dataOf(o), W = stoodAt(o);
      if (o._breached || (ud && (ud.debrisPiece || ud.cbzCollapseShell || ud.cbzInterior))) return;   // (an island interior merge spans the footprint: it cannot be seen falling)
      if (!solids.has(o) && !visibleIn(o, grp.parent)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      let any = false;
      for (const m of mats) if (m && m.visible !== false && !(m.transparent && m.opacity < 0.05)) any = true;
      if (!any) return;
      if (!geo.boundingBox) geo.computeBoundingBox();
      _bb.copy(geo.boundingBox).applyMatrix4(W);
      _bb.getSize(_sz);
      const cx = (_bb.min.x + _bb.max.x) / 2 - ox, cz = (_bb.min.z + _bb.max.z) / 2 - oz;
      const cy = (_bb.min.y + _bb.max.y) / 2 - oy;
      if (Math.abs(cx) > hw + 3 || Math.abs(cz) > hd + 3) return;      // yard dressing
      const slab = _sz.x >= hw * 1.2 && _sz.z >= hd * 1.2 && _sz.y < 1.2;
      const IN = 1.2;
      if (!slab && _bb.min.x - ox > -hw + IN && _bb.max.x - ox < hw - IN
          && _bb.min.z - oz > -hd + IN && _bb.max.z - oz < hd - IN) return;   // interior
      const m = new THREE.Matrix4().makeTranslation(-ox, -oy, -oz).multiply(W);
      const glass = isGlass(mats[0]);
      let mat = o.material;
      if (skinnable && !slab && !glass && CBZ.cityIsShellMat(bld, mat)) {
        let sk = null;
        try { sk = CBZ.citySkin(bld, cx + ox, cz + oz); } catch (e) { sk = null; }
        if (sk) mat = sk;
      }
      out.push({ geo: geo, mat: mat, m: m, cx: cx, cy: cy, cz: cz,
        sx: _sz.x, sy: _sz.y, sz: _sz.z,
        vol: Math.max(1e-4, _sz.x * _sz.y * _sz.z), slab: slab, glass: glass });
    });
    for (const gp of desc.panes || []) {
      if (!gp || gp.shattered || gp.mesh || !(gp.hw > 0) || !(gp.hh > 0)) continue;
      const mat = (gp.proxy && gp.proxy.material) || (gp.pool && gp.pool.material);
      if (!mat) continue;
      const sx = gp.hw * 2, sy = gp.hh * 2, sz = Math.max(gp.hd || 0, 0.006) * 2;
      const m = new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(gp.x - ox, gp.y - oy, gp.z - oz);
      out.push({ geo: paneGeo(), mat: mat, m: m, cx: gp.x - ox, cy: gp.y - oy, cz: gp.z - oz,
        vol: sx * sy * sz, slab: false, glass: true });
    }
    return out.length >= 4 ? out : null;
  }

  /* WHICH MATERIALS IS IT MADE OF — the wall (the biggest opaque non-slab
     material by volume), the floor plates, and the glass. Shared with
     demolition.js's rubble mound so the mound on the lot is the same stuff
     that was standing on it. Cached on the record. */
  function pickMats(items) {
    const vol = new Map();
    let glass = null, glassV = 0, slabM = null, slabV = 0;
    for (const it of items) {
      const m = Array.isArray(it.mat) ? it.mat[0] : it.mat;
      if (!m) continue;
      if (it.glass) { if (it.vol > glassV) { glassV = it.vol; glass = m; } continue; }
      if (it.slab) { if (it.vol > slabV) { slabV = it.vol; slabM = m; } continue; }
      vol.set(m, (vol.get(m) || 0) + it.vol);
    }
    let wall = null, best = 0;
    vol.forEach(function (v, m) { if (v > best) { best = v; wall = m; } });
    return { wall: wall || slabM, slab: slabM || wall, glass: glass };
  }
  C.materialsOf = function (b) {
    if (!b) return null;
    if (b._debrisMats) return b._debrisMats;
    const items = gatherSolids({ group: b.group, solids: b.losMeshes, panes: b.windows,
      ox: b.ox, oz: b.oz, gy: 0, w: b.w, d: b.d });
    const r = items ? pickMats(items) : null;
    if (r && r.wall) b._debrisMats = r;
    return r;
  };

  // Kept for any old caller: a lone fragment is a spit of chips of that
  // colour now — a box of it would be exactly what the owner banned.
  C.fragment = function (root, x, y, z, o) {
    o = o || {};
    if (!CBZ.debris) return null;
    try {
      CBZ.debris.chips(x, y, z, { color: o.col, count: 6, power: 1,
        dir: (o.vx || o.vz) ? { x: o.vx || 0, y: 0.3, z: o.vz || 0 } : null });
    } catch (e) {}
    return null;
  };
  // Live (still tumbling) pieces in the shared debris sim.
  C.fragCount = function () {
    try { return CBZ.debris ? CBZ.debris.stats().live : 0; } catch (e) { return 0; }
  };
  /* HAULED OFF: the owner's crew clears a lot it was paid to clear
     (demolition.js, when a held lot reaches its bare pad). Every real piece
     within the radius goes — live bodies, frozen rubble, grit, the rubble's
     colliders — leaving the lot bare. */
  C.clearNear = function (x, z, r) {
    if (!CBZ.debris || !CBZ.debris.clearNear) return 0;
    try { return CBZ.debris.clearNear(x, z, r) || 0; } catch (e) { return 0; }
  };


  /* ============================================================
     3. THE CUT — a building becomes chunks of itself.

     Frame: building-local metres, origin at the footprint centre on the
     ground, x across the width, z across the depth (the building's own
     yaw). Faces 0 -z, 1 +z, 2 -x, 3 +x (the facade kit's convention).

     Lines: bay lines xs[] / zs[] (the piers between the windows), and the
     storey lines Y(k) = k*FH - SL just UNDER each floor slab, so a floor
     plate stays whole with the storey it is the floor of. Level k holds
     everything from Y(k) to Y(k+1); the top level (k = ns) is the roof
     slab, the parapet, the crown and whatever stands on the roof.

     A triangle is assigned to the chunk its centroid is in AFTER it has
     been clipped at every line it crosses: a 40 m wall face of two
     triangles becomes the exact rectangles of its bays and storeys, with
     interpolated uv / normal / colour, so the brick course and the paint
     carry on across every break.
     ============================================================ */
  const DEVICE = CBZ.deviceClass || "desktop";
  const PHONE = DEVICE === "phone", TABLET = DEVICE === "tablet";
  const BODY_CAP = PHONE ? 14 : TABLET ? 24 : 48;     // structural bodies awake at once
  const BAY_TARGET = PHONE ? 5.5 : 3.4;                // m: one structural bay (never finer than the building's own)
  const MAX_BAYS = PHONE ? 5 : 12;                     // per axis
  const BANDS = PHONE ? 2 : 10;                        // standing draw bands (storey groups)
  const SLICE_MS = PHONE ? 2 : 6;                      // cutting budget per frame
  const HURRY_MS = PHONE ? 4 : 6;                    // ... for a building that waits for it with a hole in it
  const CUT_STEP = PHONE ? 127 : 1023;                 // triangles between yields (a slice must fit a phone frame)
  const GATHER_STEP = PHONE ? 40 : 300;                // meshes / instances read between yields
  const MAX_PARTS = PHONE ? 12 : 14;                    // level groups a falling cluster is drawn in
  const ST = 11;                                       // floats per vertex: pos3 nrm3 uv2 col3
  const BAND = 0.9;                                    // m inside a face plane that is that face's wall
  const SL = 0.3;                                      // storey cut sits this far under the floor
  const SLAB_T = 0.32;                                 // the floor plate (the cap a slab edge shows)
  const WT = 0.4;                                      // the wall solid (the cap a wall section shows)
  const YARD = 5;                                      // past this outside the footprint: the yard's, not the building's
  const TOL = 0.5;                                     // m a support may be penetrated in one step
  const TICK = 0.1;                                    // load path solve period (s)
  const W_MAX = 4;                                     // rad/s: the most a loose panel tumbles
  const V_SIDE = 9;                                    // m/s: the most a split-off block keeps sideways
  const PIECE_UP = 1.2;                                // m/s: the most a piece of a landing storey climbs
  const PIECE_SPIN = 7;                                // rad/s: ... and tumbles

  const structs = [];                                  // live structures (cut, standing or falling)
  const byGroup = new WeakMap();                       // building group -> structure
  const retired = new WeakMap();                       // group -> what a rebuild must restore
  const holes = [];                                    // undermined ground: {x, z, r, depth}
  const bodies = [];                                   // falling structural bodies
  const stats = { cuts: 0, cutMs: 0, tris: 0, pieces: 0, bodiesMade: 0, maxAwake: 0, awakeSum: 0, frames: 0,
    ms: 0, msMax: 0, carsCrushed: 0, baked: 0, shattered: 0, crushed: 0, blasted: 0,
    capSettled: 0, capShattered: 0, drops: 0, rewoken: 0 };

  // ---- growable float buffer -----------------------------------------------
  function Buf() { this.a = new Float32Array(ST * 48); this.n = 0; }
  Buf.prototype.need = function (k) {
    if (this.n + k <= this.a.length) return;
    let L = this.a.length * 2;
    while (L < this.n + k) L *= 2;
    const b = new Float32Array(L); b.set(this.a.subarray(0, this.n)); this.a = b;
  };

  // ---- which building, in what frame ---------------------------------------
  // the ledger's one lot list (arena + annex + promoted), so an annex tower's
  // key is its lot's like every other building's
  function arenaLots() {
    if (CBZ.structure && CBZ.structure.allLots) return CBZ.structure.allLots();
    const A = CBZ.city && (CBZ.city.arena || CBZ.city); return (A && A.lots) || null;
  }
  function norm(x) {
    if (!x) return null;
    let lot = null;
    if (x.building && x.building.group) { lot = x; x = x.building; }           // a lot
    const grp = x.group;
    if (!grp || !grp.isObject3D) return null;
    const ud = grp.userData || {};
    const b = ud.bld || (x.colliders && x.windows ? x : null);
    const B = b || {};
    const ox = x.ox != null ? x.ox : x.x != null ? x.x : B.ox;
    const oz = x.oz != null ? x.oz : x.z != null ? x.z : B.oz;
    if (!isFinite(ox) || !isFinite(oz)) return null;
    const storeys = Math.max(1, Math.round(x.storeys || B.storeys || ((x.h || B.h || 3.2) / (x.FH || B.FH || 3.2))) || 1);
    const FH = x.FH || B.FH || ((x.h || B.h) ? (x.h || B.h) / storeys : 3.2);
    let key = x.key || (b && b._cbzKey) || null;
    if ((!key || !lot) && b) {
      const lots = arenaLots();
      if (lots) for (let i = 0; i < lots.length; i++) if (lots[i].building === b) { lot = lot || lots[i]; if (!key) key = Math.round(lots[i].cx) + "," + Math.round(lots[i].cz); break; }
    }
    return {
      grp: grp, b: b, lot: lot, ox: ox, oz: oz, gy: x.gy != null ? x.gy : (B.gy || 0),
      w: Math.max(1, x.w || B.w || 10), d: Math.max(1, x.d || B.d || 10),
      h: Math.max(2, x.h || B.h || storeys * FH), storeys: storeys, FH: FH,
      key: key || (Math.round(ox) + "," + Math.round(oz)),
      style: x.style || (B.dress && B.dress.style) || B.dressStyle || B.facadeStyle || null,
      wall: x.wall != null ? x.wall : (B.wallColor != null ? B.wallColor : (x.color != null ? x.color : 0x8b8f94)),
      masonry: x.masonry != null ? x.masonry : B.masonry,
      panes: x.panes || B.windows || null, solids: x.solids || B.losMeshes || null,
      root: x.root || grp.parent || CBZ.scene, groundAt: x.groundAt || null,
      openings: B.openings || null, material: x.material || null,
    };
  }

  /* BAY LINES along one axis: cut down the piers. `iv` are the openings'
     [t0, t1] along this axis; a cut lands on the middle of the pier nearest
     each target, so a line never runs through a window. */
  function bayLines(span, iv, target, maxN) {
    const half = span / 2;
    let n = Math.max(1, Math.round(span / target));
    if (n > maxN) n = maxN;
    const step = span / n;
    iv = (iv || []).filter(function (a) { return a[1] > -half && a[0] < half; }).sort(function (a, b) { return a[0] - b[0]; });
    const merged = [];
    for (const a of iv) {
      const m = merged[merged.length - 1];
      if (m && a[0] <= m[1] + 0.05) m[1] = Math.max(m[1], a[1]); else merged.push([a[0], a[1]]);
    }
    const piers = [];
    for (let i = 0; i + 1 < merged.length; i++) piers.push((merged[i][1] + merged[i + 1][0]) / 2);
    const out = [-half];
    for (let i = 1; i < n; i++) {
      const want = -half + step * i;
      let best = want, bd = step * 0.4;
      for (const p of piers) { const dd = Math.abs(p - want); if (dd < bd) { bd = dd; best = p; } }
      if (best > out[out.length - 1] + step * 0.45 && best < half - step * 0.45) out.push(best);
    }
    out.push(half);
    return out;
  }

  /* THE REGION. A strike into the 30th floor of a 38-storey tower used to cut
     the WHOLE tower at full resolution — every storey clipped down every
     pier, every pane of every floor copied in as glass, a cap on every
     piece: 150k triangles in, ~450k out, ~60 MB of arrays and the same again
     on the GPU (measured on the tablet profile), enough on its own to take
     an iPad tab down. Only the storeys round the damage are cut fine now:
     REGION_PAD storeys either side of the damage sphere. Above and below,
     the building is still cut into its storeys (so it stands, sags,
     pancakes and topples as before, storey by storey), but a storey is not
     clipped down its piers (a triangle goes whole to the bay its centre is
     in), gets no caps, and its glass stays in the instanced pane pools
     drawing as it always did: a pane is only turned into geometry when the
     piece it is on actually comes away (geoOf). A condemnation, a quake or
     an undermine — damage that is everywhere at once — still cuts it all. */
  const REGION_PAD = PHONE ? 2 : TABLET ? 2 : 3;
  /* THE BUDGET: what every standing cut building holds in arrays (its bands
     and their pristine copy; the GPU holds the bands again). Past it, a new
     cut keeps to the struck storey and one either side. */
  const CUT_BUDGET = (PHONE ? 4 : TABLET ? 32 : 96) * 1048576;
  const PHONE_MAX_STRUCTS = 4;
  function packNrmI8(v, out, idx) {
    const q = (v * 127 + (v < 0 ? -0.5 : 0.5)) | 0;
    out[idx] = q < -127 ? -127 : q > 127 ? 127 : q;
  }
  function packColU8(v, out, idx) {
    const q = (v * 255 + 0.5) | 0;
    out[idx] = q < 0 ? 0 : q > 255 ? 255 : q;
  }
  function attrScale(a, arr) {
    if (!a || !a.normalized || !arr || arr instanceof Float32Array) return 1;
    if (arr instanceof Int8Array) return 1 / 127;
    if (arr instanceof Uint8Array) return 1 / 255;
    if (arr instanceof Int16Array) return 1 / 32767;
    if (arr instanceof Uint16Array) return 1 / 65535;
    return 1;
  }
  function bandBytes(S) {
    let b = 0;
    for (const ms of S.meshes) { const A = ms.geometry.attributes; for (const k in A) if (A[k].array) b += A[k].array.byteLength; }
    for (const p of S.pristine) b += p.byteLength;
    return b + (S.liveBytes || 0);
  }
  C.liveBytes = function () { let b = 0; for (const S of structs) if (!S.disposed) b += S.bytes || 0; return b; };
  function regionOf(D, hint) {
    const ns = D.storeys;
    if (!hint || !isFinite(hint.y)) return { all: true, fine: null };
    // Keep roof trim on the same fracture grid as the walls of small buildings.
    if (hint.direct && ns <= (PHONE ? 2 : 7) && C.liveBytes() < CUT_BUDGET) return { all: true, fine: null };
    const k = Math.floor((hint.y - D.gy + SL) / D.FH);
    const pad = (C.liveBytes() > CUT_BUDGET ? 1 : hint.pad != null ? hint.pad : REGION_PAD) + Math.ceil(Math.max(0, hint.r || 0) / D.FH);
    const s0 = Math.max(0, k - pad), s1 = Math.min(ns, k + pad);
    if (s0 <= 0 && s1 >= ns) return { all: true, fine: null };
    const fine = new Uint8Array(ns + 1);
    for (let s = s0; s <= s1; s++) fine[s] = 1;
    return { all: false, fine: fine };
  }
  // the region is a SET of storeys (a second strike lower down adds its own
  // storeys, never the untouched ones between the two)
  function fineLevel(S, s) { return S.region.all || S.region.fine[s] === 1; }
  function coarseSpan(S, a, b) { if (S.region.all) return false; for (let s = a; s <= b; s++) if (S.region.fine[s] === 1) return false; return true; }
  function fineSpan(S, a, b) { if (S.region.all) return true; for (let s = a; s <= b; s++) if (S.region.fine[s] !== 1) return false; return true; }
  function makeStruct(D, hint) {
    // (a shell whose upper storeys a phone had parked, city/buildings.js, has
    // them all back before anything here reads its colliders)
    if (D.b && CBZ.cityShellWake) { try { CBZ.cityShellWake(D.b); } catch (e) {} }
    const P = C.profile({ w: D.w, d: D.d, h: D.h, storeys: D.storeys, FH: D.FH, style: D.style, masonry: D.masonry, material: D.material });
    const m = P.m;
    const ns = D.storeys, FH = D.FH;
    // the building's own window spans along each axis (faces 0/1 run along x, 2/3 along z)
    const ivX = [], ivZ = [];
    for (const op of D.openings || []) {
      if (!op || op.t0 == null) continue;
      ((op.s === 0 || op.s === 1) ? ivX : ivZ).push([op.t0, op.t1]);
    }
    const xs = bayLines(D.w, ivX, BAY_TARGET, MAX_BAYS);
    const zs = bayLines(D.d, ivZ, BAY_TARGET, MAX_BAYS);
    const nx = xs.length - 1, nz = zs.length - 1;
    // the frame: origin on the footprint centre, the group's own yaw
    D.grp.updateWorldMatrix(true, false);
    const e = D.grp.matrixWorld.elements;
    const yaw = Math.atan2(e[8], e[0]);
    const L = new THREE.Matrix4().makeRotationY(yaw).setPosition(D.ox, D.gy, D.oz);
    const Linv = new THREE.Matrix4().copy(L).invert();
    const S = {
      D: D, key: D.key, b: D.b, lot: D.lot || null, grp: D.grp, prof: P, m: m, material: P.material,
      ox: D.ox, oz: D.oz, gy: D.gy, yaw: yaw, cos: Math.cos(yaw), sin: Math.sin(yaw),
      L: L, Linv: Linv, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      w: D.w, d: D.d, hw: D.w / 2, hd: D.d / 2, h: D.h, FH: FH, ns: ns, xs: xs, zs: zs, nx: nx, nz: nz,
      rigid: m.ductile >= 0.4 || (m.hinge >= 0.6 && P.slender >= 1.9),
      chunks: [], levels: [], wallBase: [0, 0, 0, 0], nWall: [nx, nx, nz, nz], tileBase: 0,
      ready: false, swapped: false, disposed: false, gen: null, pending: [],
      meshes: [], pristine: [], dirty: new Set(), root: null,
      standingCount: 0, standingMass: 0, totalMass: 0, capMul: 1, active: 0, tick: 0,
      levelLost: new Uint8Array(ns + 1), deadCols: [], deadPlats: [], newCols: [], newPlats: [], surgQ: [], surgI: 0, ragQ: [], acts: [],
      instHide: [], origCols: null, coreMat: null, topY: D.h,
      region: regionOf(D, hint), livePanes: [], liveInst: [], readback: null,
      liveSrc: [], liveWalls: new Set(), triHid: [], wallHid: [], xv: null, xT: 0, liveBytes: 0, spans: [], promo: [], collect: null, promoting: false, spanMode: false,
      stats: { chunks: 0, tris: 0, crushed: 0, blasted: 0, detached: 0, bodies: 0, pieces: 0, baked: 0, carsCrushed: 0,
        tipped: 0, maxTilt: 0, pancaked: 0, firstFall: -1, lastSettle: -1, cutMs: 0, born: nowT,
        foot: { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, cells: new Set() } },
      outcome: null,
    };
    // the chunk grid: every wall (face x bay x level) and every tile (bay x bay x level)
    let id = 0;
    for (let f = 0; f < 4; f++) {
      S.wallBase[f] = id;
      for (let j = 0; j < S.nWall[f]; j++) for (let s = 0; s <= ns; s++) S.chunks.push(newChunk(S, id++, 0, f, j, -1, -1, s));
    }
    S.tileBase = id;
    for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) for (let s = 0; s <= ns; s++) S.chunks.push(newChunk(S, id++, 1, -1, -1, ix, iz, s));
    for (let s = 0; s <= ns; s++) S.levels.push([]);
    for (const c of S.chunks) S.levels[c.s].push(c);
    return S;
  }
  function wallAt(S, f, j, s) { return S.chunks[S.wallBase[f] + j * (S.ns + 1) + s]; }
  function tileAt(S, ix, iz, s) { return S.chunks[S.tileBase + (ix * S.nz + iz) * (S.ns + 1) + s]; }
  function ylo(S, s) { return s === 0 ? -0.6 : s * S.FH - SL; }
  function yhi(S, s) { return s < S.ns ? (s + 1) * S.FH - SL : Math.max(S.topY, S.ns * S.FH + 0.6); }
  function newChunk(S, id, kind, f, j, ix, iz, s) {
    const c = { i: id, kind: kind, f: f, j: j, ix: ix, iz: iz, s: s, S: S,
      bufs: null, gb: null, rg: null, tris: 0,
      opA: 0, glA: 0, sol: 0, mass: 0, cap0: 1, hp: 1, tough: 1, load: 0, inc: 0, ratio: 0,
      standing: true, held: true, direct: true, hang: null, hd: 0, tear: false, undermined: false,
      below: [], bw: [], above: [], lat: [],
      cx: 0, cy: 0, cz: 0, x0: 0, x1: 0, z0: 0, z1: 0, top: 0,
      origCols: null, subCols: null, origPlats: null, subPlats: null, panes: null, body: null, mark: 0 };
    // the cell box (building-local)
    if (kind === 0) {
      const xs = S.xs, zs = S.zs, hw = S.hw, hd = S.hd;
      if (f < 2) { c.x0 = xs[j]; c.x1 = xs[j + 1]; c.z0 = f === 0 ? -hd - 0.3 : hd - BAND; c.z1 = f === 0 ? -hd + BAND : hd + 0.3; }
      else { c.z0 = zs[j]; c.z1 = zs[j + 1]; c.x0 = f === 2 ? -hw - 0.3 : hw - BAND; c.x1 = f === 2 ? -hw + BAND : hw + 0.3; }
    } else { c.x0 = S.xs[ix]; c.x1 = S.xs[ix + 1]; c.z0 = S.zs[iz]; c.z1 = S.zs[iz + 1]; }
    return c;
  }
  function idxIn(lines, v) {               // bay index of v, clamped
    let lo = 0, hi = lines.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lines[mid] <= v) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function levelOf(S, y) { const k = Math.floor((y + SL) / S.FH); return k < 0 ? 0 : k > S.ns ? S.ns : k; }
  // the chunk a building-local point belongs to (null: the yard's)
  function chunkAt(S, x, y, z) {
    const hw = S.hw, hd = S.hd;
    const d0 = z + hd, d1 = hd - z, d2 = x + hw, d3 = hw - x;
    let f = 0, m = d0;
    if (d1 < m) { m = d1; f = 1; }
    if (d2 < m) { m = d2; f = 2; }
    if (d3 < m) { m = d3; f = 3; }
    if (m < -YARD || y < -1.2) return null;
    const s = levelOf(S, y);
    if (m < BAND) return wallAt(S, f, f < 2 ? idxIn(S.xs, x) : idxIn(S.zs, z), s);
    return tileAt(S, idxIn(S.xs, x), idxIn(S.zs, z), s);
  }

  // ---- the sources: everything the building draws, in building-local space
  const _m4 = HAS3 ? new THREE.Matrix4() : null, _m4b = HAS3 ? new THREE.Matrix4() : null;
  const _n3b = HAS3 ? new THREE.Matrix3() : null;
  const _v3 = HAS3 ? new THREE.Vector3() : null;
  let unitBoxGeo = null;
  function unitBox() {
    if (!unitBoxGeo) { unitBoxGeo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(); unitBoxGeo._shared = true; }
    return unitBoxGeo;
  }
  const vcMats = new WeakMap();            // a material + per-vertex colour (instanced trim baked to verts)
  function vcMat(m) {
    if (!m || m.vertexColors) return m;
    let v = vcMats.get(m);
    if (!v) { v = m.clone(); v.vertexColors = true; v.color = new THREE.Color(0xffffff); vcMats.set(m, v); }
    return v;
  }
  function inFoot(S, lx, ly, lz, pad) {
    return lx > -S.hw - pad && lx < S.hw + pad && lz > -S.hd - pad && lz < S.hd + pad && ly > -1 && ly < S.h + 16;
  }
  /* A generator, like the cut it feeds: a tower's group holds thousands of
     meshes and its pools tens of thousands of instances, so reading them
     yields to the frame every few hundred instead of landing on one. */
  /* A GPU-ONLY GEOMETRY HAS NO TRIANGLES TO CUT. The streamed city drops a
     merged mesh's JS arrays once they are uploaded (core/batch.js
     dropUploaded, core/citystream.js), so the cut read `index.array` as
     null, threw, and the building was marked failed for good: every annex
     and downtown tower whose deco or rooms had been merged could take no
     damage at all — a plane into its 30th floor carved nothing. The
     arrays are read back from the GPU for the cut (once, for this one
     building: core/batch.js batchReadbackGeo) and dropped again when the
     cut is done (releaseReadback). A geometry that cannot be read back is
     left out of the cut rather than failing it. */
  /* ONE FETCHED COPY, AS MANY READERS AS THERE ARE CUTS. The merged deco of a
     street is one geometry for all its houses, and a shell cuts more than one
     of them at once: the first to finish gave the arrays up while the next
     was still to read them, and that house came out of its cut without a
     cornice, a pilaster, a window head or a stick of furniture. */
  const lent = new Map();                 // geometry -> { attrs, by: Set of S }
  function borrow(S, g, attrs) {
    let r = lent.get(g);
    if (!r) lent.set(g, r = { attrs: [], by: new Set() });
    for (const a of attrs) if (r.attrs.indexOf(a) < 0) r.attrs.push(a);
    r.by.add(S);
    if (!S.readback) S.readback = new Map();
    if (!S.readback.has(g)) S.readback.set(g, { n: 0 });
  }
  function giveUp(S, g) {
    const r = lent.get(g);
    if (!r || !r.by.delete(S) || r.by.size) return;
    lent.delete(g); letGo(r.attrs);
  }
  function readable(S, g) {
    const pos = g.attributes.position;
    if (lent.has(g)) borrow(S, g, []);
    let need = !pos.array || (g.index && !g.index.array);
    if (!need) for (const k in g.attributes) { const a = g.attributes[k]; if (a && !a.array && !a.isInterleavedBufferAttribute) { need = true; break; } }
    if (!need) return true;
    // a packed (quantised) attribute is citystream's to restore, not ours
    for (const k in g.attributes) { const a = g.attributes[k]; if (a && (a._cbzQ || a._cbzQn)) return false; }
    const gone = [];
    for (const k in g.attributes) { const a = g.attributes[k]; if (a && !a.array) gone.push(a); }
    if (g.index && !g.index.array) gone.push(g.index);
    if (!CBZ.batchReadbackGeo || !CBZ.batchReadbackGeo(g)) return false;
    borrow(S, g, gone);
    return !!(pos.array && (!g.index || g.index.array));
  }
  // every source that reads a read-back geometry holds it; the last one to
  // be cut drops its arrays at once (cutGen), not at the end of the cut
  function holdReadback(S, srcs) {
    if (!S.readback) return;
    for (const s of srcs) { const r = S.readback.get(s.geo || s.ig); if (r) r.n++; }
  }
  // (fetched to be read, and given up again: if the card has it still. A block that left the card in the meantime,
  // now that its arrays were here, had this for its only copy)
  function letGo(L) { for (const a of L) if (!CBZ.onCard || CBZ.onCard(a)) CBZ.held?.after(a); }
  function doneReadback(S, g) {
    const r = S.readback && S.readback.get(g);
    if (!r || --r.n > 0) return;
    S.readback.delete(g);
    giveUp(S, g);
  }
  function releaseReadback(S) {
    if (!S.readback) return;
    S.readback.forEach(function (r, g) { giveUp(S, g); });
    S.readback = null;
  }
  /* What the card alone has of him is asked for before anything is read (core/batch.js batchFetchSteps), and is there two or
     three frames later; the dust stands meanwhile. Whoever needs the cut in this very step (runCuts without end) does not
     wait: readable() below gets it at once, as it always did. */
  let atOnce = false;
  function* fetchFirst(S) {
    if (!CBZ.batchFetchSteps || atOnce) return;
    const grp = S.D.grp, L = [], R = CBZ.batchRangesOf ? CBZ.batchRangesOf(grp) : null;
    grp.traverse(function (o) { if (o.isMesh && !o.isSkinnedMesh && o.geometry) { const ud = dataOf(o); if (!(ud && (ud.debrisPiece || ud.cbzCollapseShell))) L.push(o.geometry); } });
    if (R) for (const e of R) if (e && !e.whole && !e._stash && e.mesh && !(e.mesh._cbzRoom && !e.mesh._cbzRoom.built) && !e.mesh._cbzPacked) L.push(e.mesh.geometry);
    for (const q of yield* CBZ.batchFetchSteps(L, function () { return atOnce; }, function () { return S.pending.length > 0; })) borrow(S, q[0], q[1]);
  }
  function* gatherSources(S) {
    const D = S.D, grp = D.grp, out = [];
    const solids = new Set(D.solids || []);
    const bld = D.b;
    // the merged shells (core/batch.js wall pass) that know their walls: a
    // wall in one of them can go on drawing from it (see LIVE)
    const R = CBZ.batchRangesOf ? CBZ.batchRangesOf(grp) : null;
    const shells = new Map();
    if (R && CBZ.batchWallSliceOf && CBZ.batchWallHide) for (const e of R) if (e && e.whole && e.walls && e.mesh) shells.set(e.mesh, e);
    const skinnable = !!(bld && CBZ.citySkin && CBZ.cityIsShellMat);
    grp.updateWorldMatrix(true, true);
    const objs = [];
    grp.traverse(function (o) { if (o.isMesh && !o.isSkinnedMesh) objs.push(o); });
    let work = 0;
    for (const o of objs) {
      if ((work += o.isInstancedMesh ? o.count : 1) > GATHER_STEP) { work = 0; yield; }
      const ud = dataOf(o); if (ud && (ud.debrisPiece || ud.cbzCollapseShell)) continue;
      if (!solids.has(o) && !visibleIn(o, grp.parent)) continue;
      if (o._breached && !solids.has(o) && !o.visible) continue;
      const geo = o.geometry;
      if (!geo || !geo.attributes || !geo.attributes.position) continue;
      if (!readable(S, geo)) continue;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      let any = false;
      for (const mm of mats) if (mm && mm.visible !== false && !(mm.transparent && mm.opacity < 0.05)) any = true;
      if (!any) continue;
      if (o.isInstancedMesh) {
        const n = o.count, tri = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
        if (n * tri > 60000) continue;
        for (let i = 0; i < n; i++) {
          o.getMatrixAt(i, _m4);
          const M = new THREE.Matrix4().multiplyMatrices(S.Linv, _m4b.multiplyMatrices(o.matrixWorld, _m4));
          out.push({ k: "inst", geo: geo, mat: o.material, M: M, glass: isGlass(mats[0]), col: o.instanceColor ? colorOf(o.instanceColor, i) : null });
        }
        continue;
      }
      let mt = o.material;
      if (skinnable && !Array.isArray(mt) && !isGlass(mt) && CBZ.cityIsShellMat(bld, mt)) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        _bb.copy(geo.boundingBox).applyMatrix4(stoodAt(o));
        const slab = (_bb.max.x - _bb.min.x) > S.w * 0.6 && (_bb.max.z - _bb.min.z) > S.d * 0.6;
        if (!slab) {
          let sk = null;
          try { sk = CBZ.citySkin(bld, (_bb.min.x + _bb.max.x) / 2, (_bb.min.z + _bb.max.z) / 2); } catch (e) { sk = null; }
          if (sk) mt = sk;
        }
      }
      const los = solids.has(o) && !o.visible;
      const src = { k: los ? "los" : "own", geo: geo, mat: mt, M: new THREE.Matrix4().multiplyMatrices(S.Linv, stoodAt(o)), glass: isGlass(mats[0]), col: null };
      // a wall baked into its shell keeps drawing from it, triangle by
      // triangle, where its storey is coarse: its triangles are the shell's
      // run of the index at the wall's place in the bake (see shellRun)
      if (los && !o._breached && !Array.isArray(mt) && shells.size) {
        const sl = CBZ.batchWallSliceOf(o), sh = sl && shells.get(sl.mesh);
        const io = sh ? shellRun(sh, o) : -1;
        if (io >= 0) { src.wall = o; src.entry = sh; src.mesh = sl.mesh; src.off = io; src.vbase = sl.start; src.live = true; }
      }
      out.push(src);
    }
    yield;
    // the merged deco core/batch.js took out of the group (world space)
    if (R) for (const e of R) {
      if (!e || e.whole || e._stash || !e.mesh || (e.mesh._cbzRoom && !e.mesh._cbzRoom.built)) continue;
      const g = e.mesh.geometry;
      if (!g || !g.attributes || !g.attributes.position || e.mesh._cbzPacked) continue;
      if (!readable(S, g)) continue;
      // e.start / e.count count VERTICES; the cut walks triangles, so the
      // slice is its run of the index (the merge keeps each source's indices
      // together, in vertex order). It used to read the index at the vertex
      // offsets: two thirds of a room, or another building's deco.
      const tr = triRun(g, e.start, e.count);
      out.push({ k: e.mesh._cbzRoom ? "room" : "batch", geo: g, mat: e.mesh.material, M: new THREE.Matrix4().multiplyMatrices(S.Linv, e.mesh.matrixWorld), glass: false, col: null,
        start: tr[0], count: tr[1] - tr[0], entry: e, mesh: e.mesh, live: !!(g.index && CBZ.batchTriHide && !Array.isArray(e.mesh.material)) });
    }
    /* THE REPEATED PIECES (city/localinst.js): counters, chairs, sills, one
       pool for a district and hidden with the building at the swap: a struck
       bank was an empty hall. What is on a wall is cut with the wall; what
       stands in a room goes on being drawn by its pool until its floor goes. */
    const LI = CBZ.localInstOf ? CBZ.localInstOf(grp) : null;
    if (LI) for (const e of LI) {
      if ((++work & 255) === 0) yield;
      if (e._hidden) continue;
      const g = e.im.geometry, me = e.mat4.elements;
      if (!g || !g.attributes.position) continue;
      if (!g.boundingSphere) g.computeBoundingSphere();
      _v3.copy(g.boundingSphere.center).applyMatrix4(e.mat4);
      const wx = _v3.x, wy = _v3.y, wz = _v3.z;
      _v3.applyMatrix4(S.Linv);
      const c = chunkAt(S, _v3.x, _v3.y, _v3.z), nt = (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (!c) continue;
      if (c.kind === 0 && fineLevel(S, c.s) && nt < 400 && readable(S, g))
        out.push({ k: "inst", geo: g, mat: e.im.material, M: new THREE.Matrix4().multiplyMatrices(S.Linv, e.mat4), glass: isGlass(e.im.material), col: null });
      else S.liveInst.push({ im: e.im, i: e.idx, m: Float32Array.from(me), x: wx, y: wy, z: wz, mat: e.im.material, col: null, e: e });
    }
    yield;
    /* THE PANES (instanced pools, world records), cut from what the pool
       DRAWS: the pool's own geometry (its front and back faces and two edge
       slivers; a whole unit box adds a top and bottom layer of glass that
       reads darker) and the material it shows right now (a lit pane shows
       in the warm pool after dusk). The cut keeps the pool's draw settings
       (no shadows, after the opaque world): see glassDraw(). */
    const panes = [];
    for (const gp of D.panes || []) {
      if (!gp || gp.shattered || gp.mesh || !(gp.hw > 0) || !(gp.hh > 0)) continue;
      // a pane on a storey outside the region stays in its pool, drawing; it
      // becomes geometry only if its piece comes away (geoOf / hideChunk)
      if (!S.region.all) {
        _v3.set(gp.x, gp.y, gp.z).applyMatrix4(S.Linv);
        if (!fineLevel(S, levelOf(S, _v3.y))) { S.livePanes.push(gp); continue; }
      }
      let pm = (gp.proxy && gp.proxy.material) || (gp.pool && gp.pool.material);
      let pg = (gp.pool && gp.pool.geometry) || null;
      if (gp.litPool && gp.litId >= 0 && gp.litPool.count > gp.litId) {
        const a = gp.litPool.instanceMatrix.array, o = gp.litId * 16;
        if (a[o] !== 0 || a[o + 5] !== 0) { pm = gp.litPool.material; pg = gp.litPool.geometry || pg; }
      }
      if (!pm) continue;
      if (!pg || !pg.attributes || !pg.attributes.position) pg = unitBox();
      const M = new THREE.Matrix4().makeScale(gp.hw * 2, gp.hh * 2, Math.max(gp.hd || 0, 0.006) * 2).setPosition(gp.x, gp.y, gp.z);
      out.push({ k: "pane", geo: pg, mat: pm, M: new THREE.Matrix4().multiplyMatrices(S.Linv, M), glass: true, col: null });
      panes.push(gp);
    }
    S.panes = panes;
    yield;
    // the instanced trim / veneer pools on the city root (world coordinates,
    // owned by no group): every instance standing on this building is read
    // and, at the swap, hidden
    const hosts = new Set();
    if (grp.parent) hosts.add(grp.parent);
    if (CBZ.poolIdentityHost) { try { const h = CBZ.poolIdentityHost(grp); if (h) hosts.add(h); } catch (e) {} }
    const wc = new THREE.Vector3(D.ox, D.gy + D.h / 2, D.oz), wr = Math.hypot(D.w, D.d, D.h) / 2 + 3;
    const neighbors = [];
    const allLots = CBZ.city && CBZ.city.arena && CBZ.city.arena.lots;
    if (allLots && allLots.length) {
      const limX = S.hw + 28, limZ = S.hd + 28;
      for (let li = 0; li < allLots.length; li++) {
        const ob = allLots[li] && allLots[li].building;
        if (!ob || ob === S.b || allLots[li].demolished || ob._tornDown) continue;
        if (Math.abs(ob.ox - D.ox) > limX || Math.abs(ob.oz - D.oz) > limZ) continue;
        const oy = ob.yaw || (ob.group && ob.group.rotation ? ob.group.rotation.y : 0) || 0;
        neighbors.push({
          ox: ob.ox, oz: ob.oz,
          hw: Math.max(0.5, (ob.w || 10) * 0.5) + 0.35,
          hd: Math.max(0.5, (ob.d || 10) * 0.5) + 0.35,
          yaw: oy, co: Math.cos(oy), si: Math.sin(oy),
        });
      }
    }
    for (const host of hosts) {
      for (const im of host.children) {
        if (!im.isInstancedMesh || im === grp) continue;
        const ud = im.userData || {};
        if (!ud.glassPool && !ud.masonryPool && ud.litCapacity == null) continue;
        const bs = im.geometry.boundingSphere;
        if (bs && bs.radius > 4.0 && !ud.worldSpacePool && bs.center.distanceTo(wc) > bs.radius + wr) continue;
        const glassPool = !!(im.material && im.material.transparent);
        const lit = ud.litCapacity != null;
        const arr = im.instanceMatrix.array;
        const cap = Math.min(im.instanceMatrix.count || 0, Math.max(im.count || 0, ud.litCapacity || 0));
        for (let i = 0; i < cap; i++) {
          const o = i * 16;
          if ((++work & 4095) === 0) yield;
          if (arr[o] === 0 && arr[o + 5] === 0 && arr[o + 10] === 0) continue;      // a hidden instance
          const wx = arr[o + 12], wy = arr[o + 13], wz = arr[o + 14];
          _v3.set(wx, wy, wz).applyMatrix4(S.Linv);
          if (!inFoot(S, _v3.x, _v3.y, _v3.z, 2.5)) continue;
          if ((Math.abs(_v3.x) > S.hw + 0.38 || Math.abs(_v3.z) > S.hd + 0.38) && neighbors.length) {
            let onNb = false;
            for (let ni = 0; ni < neighbors.length; ni++) {
              const nb = neighbors[ni];
              const nrx = wx - nb.ox, nrz = wz - nb.oz;
              const nlx = nb.yaw ? (nrx * nb.co - nrz * nb.si) : nrx;
              const nlz = nb.yaw ? (nrx * nb.si + nrz * nb.co) : nrz;
              if (nlx >= -nb.hw && nlx <= nb.hw && nlz >= -nb.hd && nlz <= nb.hd) { onNb = true; break; }
            }
            if (onNb) continue;
          }
          // a pane outside the region keeps drawing from its pool (its record
          // is a live pane: see S.livePanes)
          const fine = fineLevel(S, levelOf(S, _v3.y));
          if ((lit || (glassPool && D.panes)) && !fine) continue;
          // trim / veneer outside the region likewise stays an instance in its
          // pool, drawing; its piece takes it as geometry only if it comes away
          if (!fine) {
            S.liveInst.push({ im: im, i: i, m: arr.slice(o, o + 16), x: arr[o + 12], y: arr[o + 13], z: arr[o + 14],
              mat: im.instanceColor ? vcMat(im.material) : im.material, col: im.instanceColor ? colorOf(im.instanceColor, i) : null });
            continue;
          }
          S.instHide.push({ im: im, i: i, m: arr.slice(o, o + 16) });
          if (lit || (glassPool && D.panes)) continue;                               // the panes come in through their records
          _m4.fromArray(arr, o); _m4.elements[11] = 0;                             // (a house's skin keeps its covering there: house_skin.js)
          out.push({ k: "pool", geo: im.geometry.index ? null : im.geometry, ig: im.geometry, mat: im.instanceColor ? vcMat(im.material) : im.material,
            M: new THREE.Matrix4().multiplyMatrices(S.Linv, _m4), glass: glassPool, col: im.instanceColor ? colorOf(im.instanceColor, i) : null });
        }
      }
    }
    return out;
  }
  function colorOf(attr, i) { return [attr.getX(i), attr.getY(i), attr.getZ(i)]; }

  /* THE CUTTER. One triangle in (33 floats, building-local), clipped at every
     line it crosses, each piece filed into the chunk its centroid is in. */
  const EPS = 1e-4;
  /* The line strictly inside [b0, b1] NEAREST ITS MIDDLE (lines sorted).
     Halving, not peeling: a facade member emitted once full-height (a
     curtain wall's mullion runs 70 m in two triangles) is cut into its
     storeys in log2(storeys) levels of recursion, never left whole because
     the recursion ran out peeling one storey at a time. */
  function splitOf(S, a, b) {
    const mid = (b[0] + b[1]) / 2;
    let best = null, bd = Infinity;
    for (let i = 1; i < a.length - 1; i++) {
      const v = a[i];
      if (v <= b[0] + EPS || v >= b[1] - EPS) continue;
      const d = Math.abs(v - mid);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  function findSplit(S, P) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const v of P) {
      if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0];
      if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1];
      if (v[2] < z0) z0 = v[2]; if (v[2] > z1) z1 = v[2];
    }
    // OUTSIDE THE REGION a triangle is only cut at the storey lines (so each
    // storey keeps its own), never down the piers
    if (!S.region.all) {
      const ka = levelOf(S, y0 + EPS), kb = levelOf(S, y1 - EPS);
      if (!fineSpan(S, ka, kb)) {
        if (kb <= ka || y1 - y0 <= 0.02) return null;
        if (S.spanMode && coarseSpan(S, ka, kb)) return null;
        const k0 = Math.max(1, Math.floor((y0 + SL) / S.FH) + 1);
        const k1 = Math.min(S.ns, Math.ceil((y1 + SL) / S.FH) - 1);
        if (k0 <= k1) {
          const k = Math.round((k0 + k1) / 2), Y = k * S.FH - SL;
          if (Y > y0 + EPS && Y < y1 - EPS) return [1, Y];
          const Y0 = k0 * S.FH - SL;
          if (Y0 > y0 + EPS && Y0 < y1 - EPS) return [1, Y0];
        }
        return null;
      }
    }
    if (x1 - x0 > 0.02) { const x = splitOf(S, S.xs, [x0, x1]); if (x != null) return [0, x]; }
    if (z1 - z0 > 0.02) { const z = splitOf(S, S.zs, [z0, z1]); if (z != null) return [2, z]; }
    if (y1 - y0 > 0.02) {
      const k0 = Math.max(1, Math.floor((y0 + SL) / S.FH) + 1);
      const k1 = Math.min(S.ns, Math.ceil((y1 + SL) / S.FH) - 1);
      if (k0 <= k1) {
        const k = Math.round((k0 + k1) / 2), Y = k * S.FH - SL;
        if (Y > y0 + EPS && Y < y1 - EPS) return [1, Y];
        const Y0 = k0 * S.FH - SL;
        if (Y0 > y0 + EPS && Y0 < y1 - EPS) return [1, Y0];
      }
    }
    return null;
  }
  function lerpV(a, b, t) {
    const o = new Float32Array(ST);
    for (let k = 0; k < ST; k++) o[k] = a[k] + (b[k] - a[k]) * t;
    return o;
  }
  function clipEmit(S, P, mat, glass, depth) {
    const sp = depth < 48 ? findSplit(S, P) : null;
    if (!sp) { emitPoly(S, P, mat, glass); return; }
    const ax = sp[0], val = sp[1], lo = [], hi = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      const da = a[ax] - val, db = b[ax] - val;
      if (da <= 0) lo.push(a);
      if (da >= 0) hi.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const v = lerpV(a, b, da / (da - db)); lo.push(v); hi.push(v); }
    }
    if (lo.length >= 3) clipEmit(S, lo, mat, glass, depth + 1);
    if (hi.length >= 3) clipEmit(S, hi, mat, glass, depth + 1);
  }
  const _ct = new Float32Array(3);
  /* S.collect (a Set): the cut is LEARNING where a live span triangle's
     pieces would go (everything is accounted, nothing is copied; the pieces
     are collected). S.promoting: a span is being cut for real, long after the
     cut accounted it (everything is copied, nothing accounted twice). */
  function emitPoly(S, P, mat, glass) {
    if (S.spanMode) {
      let y0 = Infinity, y1 = -Infinity;
      for (const v of P) { if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1]; }
      const ka = levelOf(S, y0 + EPS), kb = levelOf(S, y1 - EPS);
      if (kb > ka && y1 - y0 > 0.02 && coarseSpan(S, ka, kb)) { spanEmit(S, P, mat, glass); return; }
    }
    let cx = 0, cy = 0, cz = 0;
    for (const v of P) { cx += v[0]; cy += v[1]; cz += v[2]; }
    cx /= P.length; cy /= P.length; cz /= P.length;
    const c = chunkAt(S, cx, cy, cz);
    if (!c) return;
    // a refine files only into its own storeys' standing (or empty) pieces:
    // a piece that has already come away does not get its slab back
    if (S.refining && (!c.refine || (!c.standing && !c.void))) return;
    const col = S.collect, acc = !S.promoting;
    let B = null;
    if (!col) {
      if (!c.bufs) c.bufs = new Map();
      B = c.bufs.get(mat);
      if (!B) { B = new Buf(); c.bufs.set(mat, B); }
    }
    const out = c.kind === 0 ? outN(S, c.f) : null;
    for (let i = 1; i + 1 < P.length; i++) {
      const a = P[0], b = P[i], d = P[i + 1];
      // area + face normal (the solidity a wall panel shows its street)
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const ar2 = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (ar2 < 1e-7) continue;
      if (out && acc) {
        const dn = (nx * out[0] + nz * out[2]) / ar2;
        if (glass) c.glA += ar2 * 0.5 * Math.abs(dn);
        else if (dn > 0.6) c.opA += ar2 * 0.5;
      }
      if (B) B.need(ST * 3);
      for (const v of [a, b, d]) {
        if (B) {
          const A = B.a, o = B.n;
          for (let k = 0; k < ST; k++) A[o + k] = v[k];
          const l = Math.hypot(v[3], v[4], v[5]) || 1;
          A[o + 3] /= l; A[o + 4] /= l; A[o + 5] /= l;
          B.n += ST;
        }
        if (!acc) continue;
        if (!c.gb) c.gb = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
        const g = c.gb;
        if (v[0] < g[0]) g[0] = v[0]; if (v[0] > g[1]) g[1] = v[0];
        if (v[1] < g[2]) g[2] = v[1]; if (v[1] > g[3]) g[3] = v[1];
        if (v[2] < g[4]) g[4] = v[2]; if (v[2] > g[5]) g[5] = v[2];
      }
      if (!acc) continue;
      c.tris++;
      const ok = (S._srcK || "?") + (col ? "L" : fineLevel(S, c.s) ? "F" : "C"), OK = S.stats.outK || (S.stats.outK = {});
      OK[ok] = (OK[ok] || 0) + 1;
      if (col) { c.ltris = (c.ltris || 0) + 1; col.add(c); }
    }
    if (acc && cy > S.topY) S.topY = cy;
  }
  const OUTN = [[0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
  function outN(S, f) { return OUTN[f]; }

  /* ============================================================
     LIVE — what the bounded cut leaves where it is drawn. A coarse storey
     (outside the region) is never clipped down its piers, so a triangle of
     it that sits inside one storey is filed WHOLE into the piece its centre
     is in: copying it into the standing bands was a second copy of the
     building's own geometry (~10 MB of a 38-storey tower's rooms and walls,
     JS and GPU) to draw what was already drawing. Such a triangle now stays
     in the merged mesh it came from (a room's furniture, the deco, a wall in
     its merged shell) and only its piece knows it is there: its run of the
     index (or its wall) is taken out of that mesh the moment the piece comes
     away (hideChunk), and read back as geometry for the body / the pieces /
     the rubble it becomes (geoOf), or for the fine cut a later hit makes of
     its storey (refineGen). Everything the cut did take — the region, a
     triangle across a storey line, a wall across two pieces — is taken out
     of those meshes at the swap. Index runs (core/batch.js batchTriHide)
     never touch the vertices, so they compose with every position-zeroing
     hide a demolition or a rebuild does to the same building.
     ============================================================ */
  const DEAD = { dead: true };
  // where a wall's indices start in its merged shell: the bake writes each
  // wall's indices (or one per vertex) in the order of the shell's walls
  function shellRun(sh, wall) {
    let M = sh._cbzRun;
    if (!M) {
      M = sh._cbzRun = new Map();
      let io = 0;
      for (const w of sh.walls) {
        const g = w.geometry, pa = g && g.attributes && g.attributes.position;
        if (!pa) { M = sh._cbzRun = new Map(); break; }
        M.set(w, io);
        io += g.index ? g.index.count : pa.count;
      }
      const ix = sh.mesh.geometry && sh.mesh.geometry.index;
      if (!ix || ix.count !== io) M.clear();            // not the bake this was read from
    }
    const r = M.get(wall);
    return r == null ? -1 : r;
  }
  // the index run of a merged slice of vertices [vs, vs + vc): the first
  // triangle at or past each end (indices come in source order)
  function triRun(g, vs, vc) {
    const I = g.index && g.index.array;
    if (!I) return [vs, vs + vc];
    const first = function (v) {
      let lo = 0, hi = (I.length / 3) | 0;
      while (lo < hi) { const m = (lo + hi) >> 1; if (I[m * 3] < v) lo = m + 1; else hi = m; }
      return lo * 3;
    };
    return [first(vs), first(vs + vc)];
  }
  // the coarse piece a triangle sits wholly inside (it would be filed there
  // unsplit), or null
  /* (a floor-to-ceiling partition, a column, a stair flight reaches the
     storey line under the next floor by the slab's depth: it is its own
     storey's whole, as long as what it reaches into is coarse too) */
  const LIVE_TOL = 0.45;
  function liveChunk(S, P) {
    let y0 = Infinity, y1 = -Infinity;
    for (let j = 0; j < 3; j++) { const y = P[j][1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cx = (P[0][0] + P[1][0] + P[2][0]) / 3, cy = (P[0][1] + P[1][1] + P[2][1]) / 3, cz = (P[0][2] + P[1][2] + P[2][2]) / 3;
    const s = levelOf(S, cy);
    if (fineLevel(S, s)) {
      // in the region: only what the cutter would not split at all (a desk,
      // a wall panel between two piers) — it goes whole to its piece either way
      const sm = S.spanMode;
      S.spanMode = false;
      const sp = findSplit(S, P);
      S.spanMode = sm;
      if (sp) return null;
      const c = chunkAt(S, cx, cy, cz);
      return c && c.s === s ? c : null;
    }
    const lo = ylo(S, s), hi = yhi(S, s);
    if (lo - y0 > LIVE_TOL || y1 - hi > LIVE_TOL) return null;
    if (y0 < lo - EPS && s > 0 && fineLevel(S, s - 1)) return null;
    if (y1 > hi + EPS && s < S.ns && fineLevel(S, s + 1)) return null;
    const c = chunkAt(S, cx, cy, cz);
    return c && c.s === s ? c : null;
  }
  // what emitPoly learns from a triangle (bounds, solidity, the count),
  // without the copy
  function fileLive(S, c, P, glass) {
    const a = P[0], b = P[1], d = P[2];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ar2 = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (ar2 >= 1e-7 && c.kind === 0) {
      const out = OUTN[c.f], dn = (nx * out[0] + nz * out[2]) / ar2;
      if (glass) c.glA += ar2 * 0.5 * Math.abs(dn);
      else if (dn > 0.6) c.opA += ar2 * 0.5;
    }
    if (!c.gb) c.gb = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    const g = c.gb;
    for (let j = 0; j < 3; j++) {
      const v = P[j];
      if (v[0] < g[0]) g[0] = v[0]; if (v[0] > g[1]) g[1] = v[0];
      if (v[1] < g[2]) g[2] = v[1]; if (v[1] > g[3]) g[3] = v[1];
      if (v[2] < g[4]) g[4] = v[2]; if (v[2] > g[5]) g[5] = v[2];
    }
    c.tris++; c.ltris = (c.ltris || 0) + 1;
    const cy = (a[1] + b[1] + d[1]) / 3;
    if (cy > S.topY) S.topY = cy;
    const OK = S.stats.outK || (S.stats.outK = {}), ok = (S._srcK || "?") + "L";
    OK[ok] = (OK[ok] || 0) + 1;
  }
  // one triangle of a merged slice: live in its piece, or cut (and so taken
  // out of the mesh at the swap)
  function liveTri(S, L, k, P, mt, glass) {
    const c = P ? liveChunk(S, P) : null;
    if (c) fileLive(S, c, P, glass);
    else if (P) clipEmit(S, P, mt, glass, 0);
    const h = c || DEAD;
    if (h !== L.cur) { closeRun(L, k); L.cur = h; L.a = k; }
  }
  function closeRun(L, k) {
    const c = L.cur;
    if (!c || k <= L.a) return;
    if (c === DEAD) L.dead.push(L.a, k);
    else { (c.lr || (c.lr = [])).push(L, L.a, k); L.nLive += (k - L.a) / 3; }
  }
  /* A SPAN: a polygon across coarse storeys (a stair core's wall, a lift
     shaft, an atrium's glass run the height of the tower) used to be cut at
     every storey line it crossed — ~70 triangles of copy for one — though
     nothing there may ever break. The cut (S.spanMode) stops at the coarse
     run and files it WHOLE in a span: one band range, every piece it would
     have been cut into accounted as if it had been and told it is there.
     The first of those pieces to leave cuts it for real (promote), into all
     of them at once. */
  function spanEmit(S, P, mat, glass) {
    const got = S.collect = new Set();
    S.spanMode = false;
    try { clipEmit(S, P, mat, glass, 0); } finally { S.collect = null; S.spanMode = true; }
    if (!got.size) return;
    const H = { span: true, bufs: new Map(), rg: null, chunks: Array.from(got), mt: mat, glass: glass, done: false };
    const B = new Buf();
    H.bufs.set(mat, B);
    for (let i = 1; i + 1 < P.length; i++) {
      B.need(ST * 3);
      for (const v of [P[0], P[i], P[i + 1]]) {
        const A = B.a, o = B.n;
        for (let k = 0; k < ST; k++) A[o + k] = v[k];
        const l = Math.hypot(v[3], v[4], v[5]) || 1;
        A[o + 3] /= l; A[o + 4] /= l; A[o + 5] /= l;
        B.n += ST;
      }
    }
    for (const ch of H.chunks) (ch.sp || (ch.sp = [])).push(H);
    S.spans.push(H);
  }
  // a piece with spans leaves: they are cut for real (batched: the first
  // read or hide after it flushes the lot)
  function queueSpans(S, c) {
    if (!c.sp) return;
    for (const sp of c.sp) if (!sp.done) { sp.done = true; S.promo.push(sp); }
  }
  /* `only`: the ones these pieces are in (they are about to be read); else as
     many as `ms` allows (a tower going down cut all of its hundred in the
     frame its first empty cell was crushed). */
  function flushSpans(S, only, ms, beforeRefine) {
    // A cut owns the buffers until banding finishes. The one safe point
    // inside refinement is its start, before it takes those buffers back.
    if (!S.promo.length || S.disposed || (S.gen && !beforeRefine) || S.refining) return;
    let list;
    if (only) {
      const want = new Set(); for (const c of only) if (c.sp) for (const sp of c.sp) want.add(sp);
      if (!want.size) return;
      list = S.promo.filter(function (sp) { return want.has(sp); });
      if (!list.length) return;
      S.promo = S.promo.filter(function (sp) { return !want.has(sp); });
    } else list = S.promo;
    const t0 = performance.now();
    let took = 0;
    const V = new Float32Array(ST * 3);
    const P = [V.subarray(0, ST), V.subarray(ST, ST * 2), V.subarray(ST * 2, ST * 3)];
    S.promoting = true;
    try {
      for (let q = 0; q < list.length; q++) {
        const sp = list[q];
        if (ms && q && performance.now() - t0 > ms) break;
        took = q + 1;
        const rg = sp.rg;
        if (!rg) continue;
        for (let r = 0; r < rg.length; r += 3) {
          const mesh = S.meshes[rg[r]], st = rg[r + 1], n = rg[r + 2];
          if (!mesh) continue;
          const Aa = mesh.geometry.attributes, pp = S.pristine[rg[r]], nn = Aa.normal.array, uu = Aa.uv.array, cc = Aa.color ? Aa.color.array : null;
          const nsA = attrScale(Aa.normal, nn), csA = cc ? attrScale(Aa.color, cc) : 1;
          for (let t = 0; t + 2 < n; t += 3) {
            for (let j = 0; j < 3; j++) {
              const q = st + t + j, v = P[j];
              v[0] = pp[q * 3]; v[1] = pp[q * 3 + 1]; v[2] = pp[q * 3 + 2];
              v[3] = nn[q * 3] * nsA; v[4] = nn[q * 3 + 1] * nsA; v[5] = nn[q * 3 + 2] * nsA;
              v[6] = uu[q * 2]; v[7] = uu[q * 2 + 1];
              if (cc) { v[8] = cc[q * 3] * csA; v[9] = cc[q * 3 + 1] * csA; v[10] = cc[q * 3 + 2] * csA; } else { v[8] = 1; v[9] = 1; v[10] = 1; }
            }
            clipEmit(S, P, mesh.material, sp.glass, 0);
          }
          // the whole span's range goes dark: its pieces draw it now
          mesh.geometry.attributes.position.array.fill(0, st * 3, (st + n) * 3);
          S.dirty.add(mesh);
        }
        sp.rg = null;
      }
    } finally { S.promoting = false; }
    if (!only) list.splice(0, took);
    // (every piece that took some: a storey refined since is cut down its piers too)
    for (const ch of S.chunks) {
      if (!ch.bufs) continue;
      const M = ch.bufs, n0 = ch.rg ? ch.rg.length : 0; ch.bufs = null;
      M.forEach(function (B, mt) { patchPut(S, ch, mt, B); });
      // a piece already gone from the picture draws none of it
      if (ch.hidden && ch.rg) for (let k = n0; k < ch.rg.length; k += 3) {
        const mesh = S.meshes[ch.rg[k]];
        mesh.geometry.attributes.position.array.fill(0, ch.rg[k + 1] * 3, (ch.rg[k + 1] + ch.rg[k + 2]) * 3);
        S.dirty.add(mesh);
      }
    }
    stats.spans = (stats.spans || 0) + took;
  }
  // take a run / a wall out of the mesh that draws it (remembered: a rebuild
  // puts it back)
  function triHide(S, L, a, b) {
    if (CBZ.batchTriHide(L.mesh, a, L.orig.subarray(a - L.ia, b - L.ia))) S.triHid.push(L, a, b);
  }
  function wallHide(S, w) {
    if (CBZ.batchWallHide(w)) S.wallHid.push(w);
  }
  function hideLive(S, c) {
    if (c.lHid) return;
    c.lHid = true;
    if (c.lr) for (let r = 0; r < c.lr.length; r += 3) triHide(S, c.lr[r], c.lr[r + 1], c.lr[r + 2]);
  }
  function restoreLive(tri, walls) {
    for (let r = 0; r < tri.length; r += 3) {
      const L = tri[r], a = tri[r + 1], b = tri[r + 2];
      try { CBZ.batchTriShow(L.mesh, a, L.orig.subarray(a - L.ia, b - L.ia)); } catch (e) {}
    }
    for (const w of walls) { try { CBZ.batchWallShow(w); } catch (e) {} }
  }
  /* The arrays a live source is read from, when its piece comes away: what
     the geometry holds; read back from the GPU for this (the streamed city
     keeps none once uploaded) or unpacked from its parked 16-bit form, the
     geometry itself left as it was; a room that is only its recipe again,
     baked for this. Kept for a burst (a storey coming away is many pieces
     over a few frames), dropped two seconds after the last read. */
  function viewOf(S, src) {
    const key = src.wall ? src.geo : (src.mesh || src.geo);
    let v = S.xv ? S.xv.get(key) : undefined;
    if (v !== undefined) { S.xT = nowT; return v; }
    v = null;
    let g = src.geo;
    const R = !src.wall && src.mesh && src.mesh._cbzRoom;
    if (R && !R.built) g = CBZ.batchRoomBake ? CBZ.batchRoomBake(src.mesh) : null;
    const A = g && g.attributes;
    if (A && A.position) {
      const back = [];
      for (const k in A) if (A[k] && !A[k].array && !A[k]._cbzQ && !A[k]._cbzQn) back.push(A[k]);
      if (g.index && !g.index.array) back.push(g.index);
      const ok = !back.length || (CBZ.batchReadbackGeo && CBZ.batchReadbackGeo(g));
      const pa = A.position, na = A.normal, ua = A.uv, ca = A.color;
      let P = pa.array;
      if (!P && pa._cbzQ) {
        const Q = pa._cbzQ, q = Q.q;
        P = new Float32Array(q.length);
        for (let i = 0; i < q.length; i += 3) { P[i] = Q.o[0] + q[i] * Q.s[0]; P[i + 1] = Q.o[1] + q[i + 1] * Q.s[1]; P[i + 2] = Q.o[2] + q[i + 2] * Q.s[2]; }
      }
      const Nn = na ? (na.array || na._cbzQn && na._cbzQn.q || null) : null;
      const C = ca && ca.array;
      if (ok && P) v = { P: P, N: Nn, U: ua ? ua.array : null, C: C || null, I: g.index ? g.index.array : null,
        ns: (na && na._cbzQn && !(na.array)) ? 1 / 32767 : attrScale(na, Nn),
        cs: attrScale(ca, C) };
      letGo(back);
    }
    (S.xv || (S.xv = new Map())).set(key, v);
    S.xT = nowT;
    return v;
  }
  // a chunk's live triangles, building-local, appended per material (ST floats)
  const _lm3 = HAS3 ? new THREE.Matrix3() : null;
  function liveTris(S, c, byMat) {
    const put = function (src, vw, ids, k0, k1, viaIdx) {
      const e = src.M.elements, q = _lm3.getNormalMatrix(src.M).elements;
      const mt = src.mat;
      let B = byMat.get(mt); if (!B) { B = new Buf(); byMat.set(mt, B); }
      const Pp = vw.P, N = vw.N, U = vw.U, Cc = vw.C, ns = vw.ns || 1, cs = vw.cs;
      B.need(Math.max(0, k1 - k0) * ST);
      for (let k = k0; k + 2 < k1; k += 3) {
        for (let j = 0; j < 3; j++) {
          const i = viaIdx ? ids[k + j] : k + j, o = B.n, A = B.a;
          const px = Pp[i * 3], py = Pp[i * 3 + 1], pz = Pp[i * 3 + 2];
          A[o] = e[0] * px + e[4] * py + e[8] * pz + e[12];
          A[o + 1] = e[1] * px + e[5] * py + e[9] * pz + e[13];
          A[o + 2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
          if (N) {
            const a = N[i * 3] * ns, b = N[i * 3 + 1] * ns, d = N[i * 3 + 2] * ns;
            let x = q[0] * a + q[3] * b + q[6] * d, y = q[1] * a + q[4] * b + q[7] * d, z = q[2] * a + q[5] * b + q[8] * d;
            const l = Math.hypot(x, y, z) || 1;
            A[o + 3] = x / l; A[o + 4] = y / l; A[o + 5] = z / l;
          } else { A[o + 3] = 0; A[o + 4] = 1; A[o + 5] = 0; }
          if (U) { A[o + 6] = U[i * 2]; A[o + 7] = U[i * 2 + 1]; } else { A[o + 6] = 0; A[o + 7] = 0; }
          if (src.col) { A[o + 8] = src.col[0]; A[o + 9] = src.col[1]; A[o + 10] = src.col[2]; }
          else if (Cc) { A[o + 8] = Cc[i * 3] * cs; A[o + 9] = Cc[i * 3 + 1] * cs; A[o + 10] = Cc[i * 3 + 2] * cs; }
          else { A[o + 8] = 1; A[o + 9] = 1; A[o + 10] = 1; }
          B.n += ST;
        }
      }
    };
    if (c.lr) for (let r = 0; r < c.lr.length; r += 3) {
      const L = c.lr[r], vw = viewOf(S, L);
      if (!vw) continue;
      const a = c.lr[r + 1] - L.ia, b = c.lr[r + 2] - L.ia;
      // a wall is read from its own geometry (its own material, the skin the
      // cut gives it), a room / deco slice from the merged mesh
      if (L.wall) { if (vw.I) put(L, vw, vw.I, a, b, true); else put(L, vw, null, a, b, false); }
      else put(L, vw, L.orig, a, b, true);
    }
  }
  // ST buffers (per material) as meshes, about `off`
  function bufMeshes(byMat, off) {
    const out = [];
    byMat.forEach(function (B, mt) {
      const nv = B.n / ST;
      if (!nv || !mt) return;
      const vc = !!mt.vertexColors, A = B.a;
      const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), U = new Float32Array(nv * 2), Cc = vc ? new Uint8Array(nv * 3) : null;
      for (let v = 0; v < nv; v++) {
        const s = v * ST;
        P[v * 3] = A[s] - off.x; P[v * 3 + 1] = A[s + 1] - off.y; P[v * 3 + 2] = A[s + 2] - off.z;
        packNrmI8(A[s + 3], N, v * 3); packNrmI8(A[s + 4], N, v * 3 + 1); packNrmI8(A[s + 5], N, v * 3 + 2);
        U[v * 2] = A[s + 6]; U[v * 2 + 1] = A[s + 7];
        if (Cc) { packColU8(A[s + 8], Cc, v * 3); packColU8(A[s + 9], Cc, v * 3 + 1); packColU8(A[s + 10], Cc, v * 3 + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
      g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      if (Cc) g.setAttribute("color", new THREE.BufferAttribute(Cc, 3, true));
      g.boundingSphere = ballOf(P);
      out.push(glassDraw(new THREE.Mesh(g, mt)));
    });
    return out;
  }

  /* The generator: every source's triangles through the cutter, yielding to
     the frame every ~1500 triangles. */
  function* cutGen(S) {
    const t0 = performance.now();
    let srcs;
    try { yield* fetchFirst(S); srcs = yield* gatherSources(S); } catch (e) { console.warn("[collapse] gather", e); srcs = []; }
    holdReadback(S, srcs);
    S.cutGatherMs = performance.now() - t0;
    yield;
    const nm = new THREE.Matrix3();
    let n = 0;
    // one scratch triangle, three views on it: the common case (a triangle
    // inside one cell) allocates nothing; only a triangle that is actually
    // clipped makes new vertices
    const V = new Float32Array(ST * 3);
    const P = [V.subarray(0, ST), V.subarray(ST, ST * 2), V.subarray(ST * 2, ST * 3)];
    S.spanMode = !S.region.all;
    for (const src of srcs) {
      const geo = src.geo || src.ig;
      if (!geo || !readable(S, geo)) continue;
      const pos = geo.attributes.position, nrm = geo.attributes.normal, uv = geo.attributes.uv, col = geo.attributes.color;
      const idx = geo.index;
      if (!pos.array || (idx && !idx.array) || (nrm && !nrm.array) || (uv && !uv.array) || (col && !col.array)) continue;
      const M = src.M, e = M.elements;
      nm.getNormalMatrix(M);
      const q = nm.elements;
      const mats = Array.isArray(src.mat) ? src.mat : null;
      const total = idx ? idx.count : pos.count;
      const runs = (mats && geo.groups && geo.groups.length)
        ? geo.groups.map(function (g) { return [g.start, Math.min(total, g.start + g.count), mats[g.materialIndex || 0]]; })
        : [[src.start != null ? src.start : 0, src.count != null ? src.start + src.count : total, mats ? mats[0] : src.mat]];
      // a merged room / deco slice and a wall in its merged shell, triangle
      // by triangle: what a piece holds unsplit stays where it is drawn (LIVE)
      const LR = src.live && !S.region.all && runs.length === 1 && (idx || src.wall) ? src : null;
      const off = LR ? (LR.off || 0) : 0;
      if (LR) {
        LR.ia = runs[0][0] + off; LR.ib = runs[0][1] + off;
        if (src.wall) {
          // the shell's indices for this wall, as the bake wrote them
          const n0 = runs[0][0], nn = runs[0][1] - n0, o = new Uint32Array(Math.max(0, nn));
          for (let k = 0; k < nn; k++) o[k] = (idx ? idx.array[n0 + k] : n0 + k) + src.vbase;
          LR.orig = o;
        } else LR.orig = idx.array.slice(LR.ia, LR.ib);
        LR.dead = []; LR.cur = null; LR.a = LR.ia; LR.nLive = 0;
      }
      // (three r187's getX/getY/getZ already undo a normalized 8-bit colour or
      // normal; scaling them again drew every falling building black)
      for (const run of runs) {
        const mt = run[2];
        if (!mt || mt.visible === false) continue;
        const glass = src.glass || isGlass(mt);
        for (let k = run[0]; k + 2 < run[1]; k += 3) {
          let bad = false;
          for (let j = 0; j < 3; j++) {
            const i = idx ? idx.getX(k + j) : k + j;
            const v = P[j];
            const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
            v[0] = e[0] * px + e[4] * py + e[8] * pz + e[12];
            v[1] = e[1] * px + e[5] * py + e[9] * pz + e[13];
            v[2] = e[2] * px + e[6] * py + e[10] * pz + e[14];
            if (nrm) {
              const a = nrm.getX(i), b = nrm.getY(i), c = nrm.getZ(i);
              v[3] = q[0] * a + q[3] * b + q[6] * c; v[4] = q[1] * a + q[4] * b + q[7] * c; v[5] = q[2] * a + q[5] * b + q[8] * c;
            } else { v[3] = 0; v[4] = 1; v[5] = 0; }
            if (uv) { v[6] = uv.getX(i); v[7] = uv.getY(i); } else { v[6] = 0; v[7] = 0; }
            if (src.col) { v[8] = src.col[0]; v[9] = src.col[1]; v[10] = src.col[2]; }
            else if (col) { v[8] = col.getX(i); v[9] = col.getY(i); v[10] = col.getZ(i); }
            else { v[8] = 1; v[9] = 1; v[10] = 1; }
            if (!isFinite(v[0] + v[1] + v[2])) bad = true;
          }
          S._srcK = src.k;
          if (LR) { liveTri(S, LR, k + off, bad ? null : P, mt, glass); if ((++n & CUT_STEP) === 0) yield; continue; }
          if (bad) continue;
          clipEmit(S, P, mt, glass, 0);
          if ((++n & CUT_STEP) === 0) yield;
        }
      }
      if (LR) {
        closeRun(LR, LR.ib);
        if (LR.nLive) { S.liveSrc.push(LR); S.liveBytes += LR.orig.byteLength; if (LR.wall) S.liveWalls.add(LR.wall); }
        else LR.orig = null;
        LR.cur = null;
      }
      doneReadback(S, geo);
      const sk = S.stats.srcK || (S.stats.srcK = {});
      sk[src.k || "?"] = (sk[src.k || "?"] || 0) + n - (S._nPrev || 0);
      S._nPrev = n;
    }
    S.spanMode = false;
    S.stats.tris = n;
    releaseReadback(S);
    yield* finishCut(S);
    S.stats.cutMs = Math.round(performance.now() - t0);
    stats.cuts++; stats.tris += n;
  }

  /* ---- after the cut: weights, the load graph, the design, the caps, the
     standing meshes ------------------------------------------------------ */
  /* Also a generator: on a tower the weights, the graph, the design, the
     caps, the standing meshes and the colliders' filing are each a frame's
     worth of work, so each gets its own. */
  function* finishCut(S) {
    const ns = S.ns, FH = S.FH, m = S.m;
    // the live panes (outside the region, still in their pools) belong to the
    // piece they sit in: its glass, as if they had been cut into it
    for (const gp of S.livePanes) {
      const c = chunkAtWorld(S, gp.x, gp.y, gp.z);
      if (!c) continue;
      (c.livePanes || (c.livePanes = [])).push(gp);
      c.tris += 12; c.vtris = (c.vtris || 0) + 12;
      if (c.kind === 0) c.glA += 4 * gp.hh * Math.max(gp.hw, gp.hd || 0);
    }
    for (const it of S.liveInst) {
      const c = chunkAtWorld(S, it.x, it.y, it.z);
      if (!c) continue;
      (c.liveInst || (c.liveInst = [])).push(it);
      const g = it.im.geometry;
      const vt = Math.max(1, ((g.index ? g.index.count : g.attributes.position.count) / 3) | 0);
      c.tris += vt; c.vtris = (c.vtris || 0) + vt;
    }
    // solidity + mass
    for (const c of S.chunks) {
      const lvH = Math.max(0.5, Math.min(yhi(S, c.s), c.s < ns ? 1e9 : yhi(S, c.s)) - ylo(S, c.s));
      if (c.kind === 0) {
        const len = c.f < 2 ? c.x1 - c.x0 : c.z1 - c.z0;
        const face = len * Math.min(lvH, FH);
        c.sol = Math.max(0.05, Math.min(1, c.opA / Math.max(0.5, face)));
        if (!c.tris) c.sol = 0.05;
        c.mass = len * Math.min(lvH, FH) * WT * Math.max(0.15, c.sol) * m.rho + (c.tris ? 0.05 : 0.02);
        if (c.s === ns) c.mass *= c.tris ? 0.5 : 0.1;              // a parapet, not a storey of wall
      } else {
        const area = (c.x1 - c.x0) * (c.z1 - c.z0);
        c.mass = c.s === 0 ? area * 0.12 : area * (SLAB_T * 2.4 + 0.12);
        if (c.s === ns) c.mass += area * 0.05;
      }
      c.cx = (c.x0 + c.x1) / 2; c.cz = (c.z0 + c.z1) / 2;
      c.cy = (ylo(S, c.s) + yhi(S, c.s)) / 2;
      // Slabs carry loads through their columns, but falling pieces land
      // on the drawn surface, never on the empty storey above a floor.
      c.top = c.gb ? Math.min(yhi(S, c.s), c.gb[3]) : yhi(S, c.s);
      if (c.s === ns && c.gb) c.top = Math.max(ylo(S, c.s) + 0.3, c.gb[3]);
      if (!c.gb) c.gb = [c.x0, c.x1, ylo(S, c.s), yhi(S, c.s), c.z0, c.z1];
    }
    // OUTSIDE THE REGION a wall's veneer and trim are still instances in their
    // pools, so its measured solidity undercounts it: it takes the solidity
    // its own face shows inside the region (the same facade), never less
    if (!S.region.all) {
      const sum = [0, 0, 0, 0], num = [0, 0, 0, 0];
      for (const c of S.chunks) if (c.kind === 0 && c.tris && fineLevel(S, c.s) && c.s < ns) { sum[c.f] += c.sol; num[c.f]++; }
      for (const c of S.chunks) {
        if (c.kind !== 0 || !c.tris || fineLevel(S, c.s) || !num[c.f]) continue;
        const ref = sum[c.f] / num[c.f];
        if (ref <= c.sol) continue;
        const lvH = Math.max(0.5, Math.min(yhi(S, c.s), c.s < ns ? 1e9 : yhi(S, c.s)) - ylo(S, c.s));
        const len = c.f < 2 ? c.x1 - c.x0 : c.z1 - c.z0;
        c.sol = ref;
        c.mass = len * Math.min(lvH, FH) * WT * Math.max(0.15, c.sol) * m.rho + 0.05;
        if (c.s === ns) c.mass *= 0.5;
      }
    }
    yield;
    // the graph. A FRAME (steel, concrete, curtain wall, timber posts) has
    // columns: a floor tile stands on the tile under it. Bearing masonry
    // and adobe have none: a floor spans between the walls, hanging off the
    // tiles that sit on them (two bays in from each wall at most).
    const frame = S.frame = m.ductile >= 0.4;
    const wCol = frame ? 1.0 : 0.5, wWall = frame ? 0.4 : 1.2;
    const link = function (a, b) { if (a.lat.indexOf(b) < 0) { a.lat.push(b); b.lat.push(a); } };
    const sup = function (c, by, w) { c.below.push(by); c.bw.push(w); by.above.push(c); };
    const edgeTile = function (f, j, s) {
      return f === 0 ? tileAt(S, j, 0, s) : f === 1 ? tileAt(S, j, S.nz - 1, s) : f === 2 ? tileAt(S, 0, j, s) : tileAt(S, S.nx - 1, j, s);
    };
    for (let s = 0; s <= ns; s++) {
      for (let f = 0; f < 4; f++) {
        const n = S.nWall[f];
        for (let j = 0; j < n; j++) {
          const c = wallAt(S, f, j, s);
          if (s > 0) sup(c, wallAt(S, f, j, s - 1), 1);
          if (j + 1 < n) link(c, wallAt(S, f, j + 1, s));
          link(c, edgeTile(f, j, s));
        }
      }
      // the four corners
      link(wallAt(S, 0, 0, s), wallAt(S, 2, 0, s));
      link(wallAt(S, 0, S.nx - 1, s), wallAt(S, 3, 0, s));
      link(wallAt(S, 1, 0, s), wallAt(S, 2, S.nz - 1, s));
      link(wallAt(S, 1, S.nx - 1, s), wallAt(S, 3, S.nz - 1, s));
      for (let ix = 0; ix < S.nx; ix++) for (let iz = 0; iz < S.nz; iz++) {
        const c = tileAt(S, ix, iz, s);
        if (ix + 1 < S.nx) link(c, tileAt(S, ix + 1, iz, s));
        if (iz + 1 < S.nz) link(c, tileAt(S, ix, iz + 1, s));
        if (s > 0) {
          if (frame) sup(c, tileAt(S, ix, iz, s - 1), wCol);
          if (iz === 0) sup(c, wallAt(S, 0, ix, s - 1), wWall);
          if (iz === S.nz - 1) sup(c, wallAt(S, 1, ix, s - 1), wWall);
          if (ix === 0) sup(c, wallAt(S, 2, iz, s - 1), wWall);
          if (ix === S.nx - 1) sup(c, wallAt(S, 3, iz, s - 1), wWall);
        }
      }
    }
    /* EMPTY CELLS ARE NOT STRUCTURE. A cell the building put nothing in (a
       stair well, an atrium, the air over a setback) carries nothing: it must
       never hold up a slab, or a falling block, or be what a floor hangs off.
       The one exception is the ground storey of a frame, which stands on its
       columns whether the cut found anything drawn there or not. */
    for (const c of S.chunks) {
      // (outside the region a slab went whole to the bay its centre is in:
      // the frame's other bays on that storey still stand on their columns)
      if (c.tris || (frame && c.kind === 1 && (c.s === 0 || !fineLevel(S, c.s)))) continue;
      c.standing = false; c.void = true; c.hidden = true;
    }
    yield;
    // THE DESIGN: intact loads, then capacity = safety factor x load. The
    // factor drops on a storey that is mostly glass: the soft storey.
    yield* loadsG(S, true);
    yield;
    // anything the building drew that the design could not find a way to
    // hold (a sign on a stalk, a lantern off a bracket) stays where it was
    // built for as long as something beside or under it stands
    for (const c of S.chunks) if (c.standing && !c.held) c.anchor = true;
    const sol = [];
    for (let s = 0; s < ns; s++) {
      let a = 0, n = 0;
      for (const c of S.levels[s]) if (c.kind === 0 && c.tris) { a += c.sol; n++; }
      sol.push(n ? a / n : 0.5);
    }
    const ref = sol.length > 1 ? sol.slice(1).sort(function (a, b) { return a - b; })[Math.floor((sol.length - 1) / 2)] : (sol[0] || 0.5);
    S.sf = [];
    for (let s = 0; s <= ns; s++) {
      const r = s < ns ? Math.pow(Math.max(0.05, sol[s]) / Math.max(0.05, ref), 0.6) : 1;
      S.sf.push(m.sf * Math.max(0.55, Math.min(1.15, r)));
    }
    S.soft = S.sf.indexOf(Math.min.apply(null, S.sf.slice(0, Math.max(1, ns))));
    for (const c of S.chunks) {
      c.cap0 = Math.max(S.sf[c.s] * c.load, c.mass * 2 + 0.3);
      c.tough = m.tough * Math.pow(Math.max(0.2, c.mass), 0.8);
      if (c.standing) S.totalMass += c.mass;
    }
    S.standingMass = S.totalMass;
    S.standingCount = S.chunks.filter(function (c) { return c.standing; }).length;
    S.standingReal = S.chunks.filter(function (c) { return c.tris > 0; }).length;
    S.stats.chunks = S.chunks.filter(function (c) { return c.tris > 0; }).length;
    // the cut faces
    S.coreMat = capMat(S.material, mix(shade(S.D.wall, m.tone), 0x8d8a84, 0.4), false);
    S.slabCapMat = capMat(S.material, mix(shade(S.D.wall, m.tone), 0x8d8a84, 0.4), true);
    yield;
    let k = 0;
    // caps on the region's pieces only: outside it a storey breaks as whole
    // bays, and nothing there was cut down a pier to need one
    for (const c of S.chunks) { if (c.tris && fineLevel(S, c.s)) addCaps(S, c); if ((++k & 255) === 0) yield; }
    yield* buildStanding(S);
    yield* fileColliders(S);
    S.ready = true;
  }
  /* THE COLLIDERS' FILING, ahead of the swap: which chunks each of the
     building's boxes and floors overlaps (the swap used to work this out on
     the frame of the first hit, a few hundred boxes against every storey). */
  function* fileColliders(S) {
    const b = S.b;
    S.colFile = new Map(); S.platFile = new Map();
    if (!b) return;
    const list = (b.colliders || []).slice();
    for (const dr of b.doors || []) if (dr && dr.col) list.push(dr.col);
    let k = 0;
    for (const c of list) {
      if (!c || c._cbzS || S.colFile.has(c)) continue;
      S.colFile.set(c, chunksOverlapping(S, c.minX, c.maxX, c.y0 != null ? c.y0 : -1e9, c.y1 != null ? c.y1 : 1e9, c.minZ, c.maxZ));
      if ((++k & 63) === 0) yield;
    }
    for (const p of b.platforms || []) {
      if (!p || p._cbzS || S.platFile.has(p)) continue;
      S.platFile.set(p, chunksOverlapping(S, p.minX, p.maxX, p.top - 0.05, p.top - 0.05, p.minZ, p.maxZ));
      if ((++k & 63) === 0) yield;
    }
  }

  /* CAPS: the inside of the material where the building was cut. A wall
     panel shows its section (the wall's thickness) at its bay ends and its
     storey lines; a floor tile shows its slab edge. Built once; inside a
     standing building they lie hidden in the solid, and the moment a
     neighbour falls away they are the broken face that was always there. */
  /* SECTION UVs (2026-10-31). Every cap used to map one whole texture-less
     unit square, so a broken face was a flat swatch of one colour: the
     rubble of a brick block and of a concrete tower were the same beige
     planks. The cut faces now wear a SECTION texture (capMat below) whose
     u runs ACROSS the material's thickness (0 at one face, 1 at the other)
     and whose v runs along the cut in metres / CAP_TILE. A quad hands its
     corners' (u, v) in `uv`: [u0, v0, u1, v1, u2, v2, u3, v3]. */
  function quad(B, p0, p1, p2, p3, n, uv) {
    // wind it to face n
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    let q = [0, 1, 2, 3];
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) q = [0, 3, 2, 1];
    const P = [p0, p1, p2, p3];
    const UV = uv || [0, 0, 1, 0, 1, 1, 0, 1];
    const tri = [0, 1, 2, 0, 2, 3];
    B.need(ST * 6);
    for (const t of tri) {
      const o = B.n, A = B.a, k = q[t], p = P[k];
      A[o] = p[0]; A[o + 1] = p[1]; A[o + 2] = p[2];
      A[o + 3] = n[0]; A[o + 4] = n[1]; A[o + 5] = n[2];
      A[o + 6] = UV[k * 2]; A[o + 7] = UV[k * 2 + 1];
      A[o + 8] = 1; A[o + 9] = 1; A[o + 10] = 1;
      B.n += ST;
    }
  }
  const CAP_TILE = 1.0;          // metres of cut one section tile spans along the cut

  /* THE INSIDE OF THE MATERIAL, as a section texture. Neutral around 1.0 so
     the material colour (the old broken-core tint) still sets the tone; the
     texture carries what the material IS when you break it:
       concrete / steel / curtain-wall frame   cement paste with aggregate
            and pores, and the REBAR: two mats of bar ends near each face, in
            rust (slab edges and wall sections alike)
       brick / masonry   coursed brick in section — stretchers and headers,
            75 mm courses, recessed mortar, each brick its own fired shade
       stone   rubble-core blocks of mixed size in lime mortar
       adobe   rammed earth with straw and grit
       timber  sawn/torn wood: grain along the cut, darker latewood bands
     One 128 x 256 canvas per kind, one material per (kind, tint, slab). */
  const _capTex = {}, _capMats = new Map();
  function capRng(seed) { let q = seed >>> 0; return function () { q = (q * 1664525 + 1013904223) >>> 0; return q / 4294967296; }; }
  function capTex(kind) {
    if (_capTex[kind] !== undefined) return _capTex[kind];
    let t = null;
    try {
      const W = 128, H = 256, cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const g = cv.getContext("2d"), r = capRng(0x5eed + kind.length * 977);
      const grey = function (v, a) { v = Math.max(0, Math.min(255, v | 0)); return "rgba(" + v + "," + v + "," + v + "," + (a == null ? 1 : a) + ")"; };
      if (kind === "brick" || kind === "masonry") {
        g.fillStyle = grey(196); g.fillRect(0, 0, W, H);              // mortar, recessed
        const courses = 13, ch = H / courses;
        for (let c = 0; c < courses; c++) {
          // across the wall: a header course (brick ends) or two stretchers
          const cuts = (c % 2) ? [0, 0.5, 1] : [0, 0.27, 0.73, 1];
          for (let i = 0; i < cuts.length - 1; i++) {
            const x0 = cuts[i] * W + 1.5, x1 = cuts[i + 1] * W - 1.5;
            // fired brick: warm shades as a multiplier on the tint
            const v = 0.78 + r() * 0.3, rr = 255 * v, gg = 205 * v * (0.92 + r() * 0.12), bb = 180 * v * (0.85 + r() * 0.15);
            g.fillStyle = "rgb(" + (rr | 0) + "," + (gg | 0) + "," + (bb | 0) + ")";
            g.fillRect(x0, c * ch + 1.5, x1 - x0, ch - 3);
            // broken arrises: chips off a few corners
            for (let k = 0; k < 3; k++) { g.fillStyle = grey(150, 0.5); g.fillRect(x0 + r() * (x1 - x0), c * ch + 1.5 + r() * (ch - 3), 2 + r() * 3, 1 + r() * 2); }
          }
        }
      } else if (kind === "stone") {
        g.fillStyle = grey(200); g.fillRect(0, 0, W, H);
        let y = 0;
        while (y < H) {
          const h = 18 + r() * 34; let x = 0;
          while (x < W) {
            const w = 26 + r() * 60, v = 190 + r() * 60;
            g.fillStyle = grey(v); g.beginPath();
            const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
            g.moveTo(x + 2 + r() * 3, y + 2 + r() * 3); g.lineTo(x1 - 2 - r() * 3, y + 2 + r() * 3);
            g.lineTo(x1 - 2 - r() * 3, y1 - 2 - r() * 3); g.lineTo(x + 2 + r() * 3, y1 - 2 - r() * 3); g.closePath(); g.fill();
            x += w;
          }
          y += h;
        }
      } else if (kind === "timber") {
        g.fillStyle = grey(230); g.fillRect(0, 0, W, H);
        for (let k = 0; k < 46; k++) {
          const x = r() * W, w = 1 + r() * 3.5;
          g.fillStyle = grey(150 + r() * 50, 0.55); g.fillRect(x, 0, w, H);
        }
        for (let k = 0; k < 6; k++) { g.fillStyle = grey(110, 0.6); g.beginPath(); g.ellipse(r() * W, r() * H, 3 + r() * 4, 6 + r() * 8, 0, 0, 6.283); g.fill(); }
      } else {
        // cement paste, then the aggregate, then the pores
        const img = g.createImageData(W, H), D = img.data;
        for (let i = 0; i < W * H; i++) { const v = 214 + ((r() * 30) | 0); D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = v; D[i * 4 + 3] = 255; }
        g.putImageData(img, 0, 0);
        const stones = kind === "adobe" ? 40 : 170;
        for (let k = 0; k < stones; k++) {
          const v = kind === "adobe" ? 175 + r() * 50 : 150 + r() * 105;
          g.fillStyle = grey(v); g.beginPath();
          g.ellipse(r() * W, r() * H, 1.5 + r() * 5, 1.2 + r() * 4, r() * 3.14, 0, 6.283); g.fill();
        }
        for (let k = 0; k < 90; k++) { g.fillStyle = grey(95, 0.8); g.fillRect(r() * W, r() * H, 1 + r() * 1.5, 1 + r() * 1.5); }
        if (kind === "adobe") {
          for (let k = 0; k < 60; k++) { g.strokeStyle = "rgba(255,236,190,0.55)"; g.lineWidth = 1; g.beginPath(); const x = r() * W, y = r() * H, a = r() * 3.14; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); g.stroke(); }
        } else {
          // the reinforcement: two mats of bars near the faces (cover ~22% of
          // the section), a bar every 0.2 m along the cut, each end rusted
          const along = H / (CAP_TILE / 0.2);
          for (const uu of [0.22, 0.78]) {
            for (let y = along * 0.5; y < H; y += along) {
              const cx = uu * W + (r() - 0.5) * 4, cy = y + (r() - 0.5) * 6;
              g.fillStyle = "rgba(120,74,46,0.55)"; g.beginPath(); g.arc(cx, cy, 6.5, 0, 6.283); g.fill();   // rust bleed
              g.fillStyle = "rgb(70,52,42)"; g.beginPath(); g.arc(cx, cy, 3.6, 0, 6.283); g.fill();        // the bar
              g.fillStyle = "rgba(150,120,100,0.8)"; g.beginPath(); g.arc(cx - 1, cy - 1, 1.2, 0, 6.283); g.fill();
            }
          }
        }
      }
      t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 2;
    } catch (e) { t = null; }
    _capTex[kind] = t;
    return t;
  }
  // which section a material id breaks into; a slab is concrete unless the
  // building is timber or earth (a wood floor, a mud-and-pole roof)
  function capKind(mId, slab) {
    if (slab) return mId === "timber" ? "timber" : (mId === "adobe" ? "adobe" : "concrete");
    if (mId === "brick" || mId === "masonry") return "brick";
    if (mId === "stone" || mId === "adobe" || mId === "timber") return mId;
    return "concrete";
  }
  function capMat(mId, tint, slab) {
    const kind = capKind(mId, slab);
    const key = kind + "|" + tint;
    let m = _capMats.get(key);
    if (m) return m;
    const map = HAS3 ? capTex(kind) : null;
    if (!map) return mat(tint);
    // brick shows its own fired colour through any paint: pull the tint warm
    const col = kind === "brick" ? mix(tint, 0x8f4e37, 0.7) : kind === "timber" ? mix(tint, 0xb08a5c, 0.6) : tint;
    m = new THREE.MeshLambertMaterial({ color: col, map: map });
    m.name = "collapseCore-" + kind;
    m._shared = true;
    m.userData.debrisKind = kind === "brick" ? "brick" : kind === "timber" ? "wood" : kind === "stone" ? "rock" : kind === "adobe" ? "dirt" : "concrete";
    m.userData.tile = { u: CAP_TILE, v: CAP_TILE };
    _capMats.set(key, m);
    return m;
  }
  // where along a bay's end there is wall: not across a window or a door it runs through (a brick strip stood in the glass)
  function solidUp(S, f, u, y0, y1) {
    let L = [[y0, y1]], ways = S.ways;
    if (!ways) { ways = S.ways = (S.D.openings || []).slice(); const d = S.b && S.b.door; if (d && (d.nx || d.nz)) { _v3.set(d.x, S.gy, d.z).applyMatrix4(S.Linv); const X = Math.abs(d.nx || 0) > Math.abs(d.nz || 0) !== (Math.abs(S.sin) > 0.7), q = X ? _v3.z : _v3.x, w = Math.max(0.7, (d.w || d.width || 1.5) / 2 + 0.2); ways.push({ s: X ? (_v3.x < 0 ? 2 : 3) : (_v3.z < 0 ? 0 : 1), t0: q - w, t1: q + w, y0: -1, y1: 2.35 }); } }
    for (const o of ways) {
      if (!o || o.s !== f || u < o.t0 - 0.02 || u > o.t1 + 0.02 || o.y1 <= y0 || o.y0 >= y1) continue;
      const N = []; for (const q of L) { if (o.y0 > q[0] + 0.03) N.push([q[0], Math.min(q[1], o.y0)]); if (o.y1 < q[1] - 0.03) N.push([Math.max(q[0], o.y1), q[1]]); }
      L = N;
    }
    return L;
  }
  function addCaps(S, c) {
    if (!c.bufs) c.bufs = new Map();
    const T = 1 / CAP_TILE;
    // (over the eaves there is no wall to show the section of: a chimney's height is not the wall's)
    const g = c.gb, y0 = Math.max(ylo(S, c.s), g[2]), y1 = Math.min(c.kind === 0 && c.s === S.ns ? S.ns * S.FH + 0.3 : yhi(S, c.s), g[3]);
    if (c.kind === 0) {
      if (y1 - y0 < 0.2) return;
      let B = c.bufs.get(S.coreMat);
      if (!B) { B = new Buf(); c.bufs.set(S.coreMat, B); }
      const f = c.f, hw = S.hw, hd = S.hd, n = S.nWall[f];
      // u: 0 at the outer face, 1 at the inner; v: metres up (bay ends) or
      // along the wall (storey lines) — the section texture's two axes
      if (f < 2) {
        const zo = f === 0 ? -hd : hd, zi = f === 0 ? -hd + WT : hd - WT;
        if (c.j > 0) for (const q of solidUp(S, f, c.x0, y0, y1)) quad(B, [c.x0, q[0], zo], [c.x0, q[0], zi], [c.x0, q[1], zi], [c.x0, q[1], zo], [-1, 0, 0], [0, q[0] * T, 1, q[0] * T, 1, q[1] * T, 0, q[1] * T]);
        if (c.j < n - 1) for (const q of solidUp(S, f, c.x1, y0, y1)) quad(B, [c.x1, q[0], zo], [c.x1, q[0], zi], [c.x1, q[1], zi], [c.x1, q[1], zo], [1, 0, 0], [0, q[0] * T, 1, q[0] * T, 1, q[1] * T, 0, q[1] * T]);
        const xa = Math.max(c.x0, -hw), xb = Math.min(c.x1, hw);
        const runs = [0, xa * T, 0, xb * T, 1, xb * T, 1, xa * T];
        if (c.s > 0) quad(B, [xa, y0, zo], [xb, y0, zo], [xb, y0, zi], [xa, y0, zi], [0, -1, 0], runs);
        if (c.s < S.ns) quad(B, [xa, y1, zo], [xb, y1, zo], [xb, y1, zi], [xa, y1, zi], [0, 1, 0], runs);
      } else {
        const xo = f === 2 ? -hw : hw, xi = f === 2 ? -hw + WT : hw - WT;
        if (c.j > 0) for (const q of solidUp(S, f, c.z0, y0, y1)) quad(B, [xo, q[0], c.z0], [xi, q[0], c.z0], [xi, q[1], c.z0], [xo, q[1], c.z0], [0, 0, -1], [0, q[0] * T, 1, q[0] * T, 1, q[1] * T, 0, q[1] * T]);
        if (c.j < n - 1) for (const q of solidUp(S, f, c.z1, y0, y1)) quad(B, [xo, q[0], c.z1], [xi, q[0], c.z1], [xi, q[1], c.z1], [xo, q[1], c.z1], [0, 0, 1], [0, q[0] * T, 1, q[0] * T, 1, q[1] * T, 0, q[1] * T]);
        const za = Math.max(c.z0, -hd), zb = Math.min(c.z1, hd);
        const runs = [0, za * T, 0, zb * T, 1, zb * T, 1, za * T];
        if (c.s > 0) quad(B, [xo, y0, za], [xo, y0, zb], [xi, y0, zb], [xi, y0, za], [0, -1, 0], runs);
        if (c.s < S.ns) quad(B, [xo, y1, za], [xo, y1, zb], [xi, y1, zb], [xi, y1, za], [0, 1, 0], runs);
      }
    } else if (c.s > 0) {
      // the slab edge, if this tile carries a floor plate at its foot
      const fy = c.s * S.FH;
      if (g[2] > fy - SL + 0.35) return;
      const sm = S.slabCapMat || S.coreMat;
      let B = c.bufs.get(sm);
      if (!B) { B = new Buf(); c.bufs.set(sm, B); }
      const a0 = Math.max(fy - SL, g[2]), a1 = Math.min(fy, g[3]);
      if (a1 - a0 < 0.01) return;
      // Outer tiles meet the wall band inside the footprint. Close that
      // cut too, or a lost wall exposes a paper-thin open floor.
      const zA = Math.max(c.z0, g[4]), zB = Math.min(c.z1, g[5]);
      const xA = Math.max(c.x0, g[0]), xB = Math.min(c.x1, g[1]);
      if (zB <= zA || xB <= xA) return;
      // u: across the slab (soffit 0 -> top 1); v: metres along the edge
      const ez = [0, zA * T, 0, zB * T, 1, zB * T, 1, zA * T];
      const ex = [0, xA * T, 0, xB * T, 1, xB * T, 1, xA * T];
      quad(B, [xA, a0, zA], [xA, a0, zB], [xA, a1, zB], [xA, a1, zA], [-1, 0, 0], ez);
      quad(B, [xB, a0, zA], [xB, a0, zB], [xB, a1, zB], [xB, a1, zA], [1, 0, 0], ez);
      quad(B, [xA, a0, zA], [xB, a0, zA], [xB, a1, zA], [xA, a1, zA], [0, 0, -1], ex);
      quad(B, [xA, a0, zB], [xB, a0, zB], [xB, a1, zB], [xA, a1, zB], [0, 0, 1], ex);
    }
  }

  /* THE STANDING BUILDING: one merged mesh per (storey band, material), each
     chunk a vertex range in it. A chunk that leaves is zeroed out of its
     range (degenerate, drawn as nothing); its own geometry is always read
     back from the pristine positions kept per mesh. */
  function* buildStanding(S) {
    const per = Math.max(1, Math.ceil((S.ns + 1) / BANDS));
    const root = new THREE.Group();
    root.name = "collapseStanding";
    root.userData.cbzCollapseShell = S.key;
    root.position.set(S.ox, S.gy, S.oz); root.rotation.y = S.yaw;
    root.updateMatrix(); root.updateMatrixWorld(true);
    for (let b0 = 0; b0 <= S.ns; b0 += per) {
      const list = [];
      for (let s = b0; s < Math.min(S.ns + 1, b0 + per); s++) for (const c of S.levels[s]) list.push(c);
      yield* bandSteps(S, list, root);
      // this band's cut buffers are copied: let them go now, not after the
      // last band (the peak was every chunk's buffers AND every band at once)
      for (const c of list) c.bufs = null;
      yield;
    }
    if (S.spans.length) { makeBands(S, S.spans, root); for (const H of S.spans) H.bufs = null; }
    for (const c of S.chunks) c.bufs = null;
    S.root = root;
    S.bytes = bandBytes(S);
  }
  // one merged mesh per material from these chunks' cut buffers, each chunk
  // a vertex range in it (c.rg)
  function makeBands(S, list, root) { const g = bandSteps(S, list, root); while (!g.next().done); }
  const BAND_STEP = PHONE ? 3000 : 12000;                 // vertices copied between yields
  // the ball round a mesh's box (three's own walks every vertex twice, through a Vector3)
  function ballOf(P) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    return x1 < x0 ? new THREE.Sphere(new THREE.Vector3(), 0) : new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2);
  }
  function* bandSteps(S, list, root) {
    const byMat = new Map();
    for (const c of list) {
      if (!c.bufs) continue;
      c.bufs.forEach(function (B, mt) {
        if (!B.n) return;
        let L = byMat.get(mt); if (!L) { L = []; byMat.set(mt, L); }
        L.push([c, B]);
      });
    }
    let nc = 0;
    for (const ent of byMat) {
      const mt = ent[0], L = ent[1];
      let nv = 0;
      for (const it of L) nv += it[1].n / ST;
      // a vertex colour only a vertex-coloured material reads: everywhere
      // else it was 12 bytes a vertex in JS and 12 more on the GPU, unread
      const vc = !!(mt && mt.vertexColors);
      const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), U = new Float32Array(nv * 2), Cc = vc ? new Uint8Array(nv * 3) : null;
      const mi = S.meshes.length;
      let o = 0;
      for (const it of L) {
        const c = it[0], A = it[1].a, n = it[1].n / ST;
        (c.rg || (c.rg = [])).push(mi, o, n);
        for (let v = 0; v < n; v++, o++) {
          const s = v * ST;
          P[o * 3] = A[s]; P[o * 3 + 1] = A[s + 1]; P[o * 3 + 2] = A[s + 2];
          packNrmI8(A[s + 3], N, o * 3); packNrmI8(A[s + 4], N, o * 3 + 1); packNrmI8(A[s + 5], N, o * 3 + 2);
          U[o * 2] = A[s + 6]; U[o * 2 + 1] = A[s + 7];
          if (Cc) { packColU8(A[s + 8], Cc, o * 3); packColU8(A[s + 9], Cc, o * 3 + 1); packColU8(A[s + 10], Cc, o * 3 + 2); }
        }
        if ((nc += n) > BAND_STEP) { nc = 0; yield; }
      }
      const g = new THREE.BufferGeometry();
      const pa = new THREE.BufferAttribute(P, 3);
      pa.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("position", pa);
      g.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
      g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      if (Cc) g.setAttribute("color", new THREE.BufferAttribute(Cc, 3, true));
      g.boundingSphere = ballOf(P);
      const mesh = new THREE.Mesh(g, mt);
      mesh.castShadow = !PHONE; mesh.receiveShadow = true;
      glassDraw(mesh);
      mesh.matrixAutoUpdate = false;
      mesh.name = "collapseBand";
      root.add(mesh);
      mesh.updateMatrixWorld(true);
      S.meshes.push(mesh);
      S.pristine.push(P.slice());
    }
  }

  /* ============================================================
     REFINE — a later hit OUTSIDE the region. The storeys it reaches (and
     REGION_PAD either side) are cut fine now, from what they already draw:
     each standing piece hands back its own triangles (the band copy), they
     go down the piers like the region's did, and the storeys get their caps
     and new bands. The old ranges go dark. Incremental and sliced: a second
     strike higher up a tower costs the storeys it hits, never the tower.
     ============================================================ */
  /* A band rebuilt without the ranges no chunk refers to any more (the
     refine took them): the memory goes with them, the chunks still in it
     keep their geometry, their zeroed (hidden) state and their pristine. */
  function compactBand(S, mi) {
    const mesh = S.meshes[mi];
    if (!mesh) return;
    const old = mesh.geometry, A = old.attributes, pp = S.pristine[mi];
    const keep = [];
    let nv = 0;
    for (const c of S.chunks.concat(S.spans)) {
      const rg = c.rg;
      if (rg) for (let k = 0; k < rg.length; k += 3) if (rg[k] === mi) { keep.push(c, k); nv += rg[k + 2]; }
    }
    if (nv >= A.position.count * 0.9) return;
    if (S.patch) S.patch.forEach(function (q, k) { if (q.mi === mi) S.patch.delete(k); });
    const vc = !!A.color;
    const on = A.normal.array, ou = A.uv.array, oc = vc ? A.color.array : null;
    const NrmCtor = on.constructor || Float32Array;
    const ColCtor = oc ? (oc.constructor || Float32Array) : null;
    const P = new Float32Array(nv * 3), N = new NrmCtor(nv * 3), U = new Float32Array(nv * 2), Cc = vc ? new ColCtor(nv * 3) : null, PR = new Float32Array(nv * 3);
    const op = A.position.array;
    let o = 0;
    for (let i = 0; i < keep.length; i += 2) {
      const rg = keep[i].rg, k = keep[i + 1], st = rg[k + 1], n = rg[k + 2];
      P.set(op.subarray(st * 3, (st + n) * 3), o * 3);
      PR.set(pp.subarray(st * 3, (st + n) * 3), o * 3);
      N.set(on.subarray(st * 3, (st + n) * 3), o * 3);
      U.set(ou.subarray(st * 2, (st + n) * 2), o * 2);
      if (Cc) Cc.set(oc.subarray(st * 3, (st + n) * 3), o * 3);
      rg[k + 1] = o;
      o += n;
    }
    const g = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(P, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", pa);
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3, !!A.normal.normalized));
    g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    if (Cc) g.setAttribute("color", new THREE.BufferAttribute(Cc, 3, !!A.color.normalized));
    g.computeBoundingSphere();
    mesh.geometry = g;
    old.dispose();
    S.pristine[mi] = PR;
    if (!nv) mesh.visible = false;
  }
  function wantRefine(S, ly0, ly1) {
    if (S.region.all) return;
    const a = levelOf(S, ly0), b = levelOf(S, ly1);
    if (fineSpan(S, Math.max(0, a), Math.min(S.ns, b))) return;
    const w = S.wantRefine || (S.wantRefine = [a, b]);
    if (a < w[0]) w[0] = a;
    if (b > w[1]) w[1] = b;
  }
  function* refineGen(S, a, b) {
    const s0 = Math.max(0, a - REGION_PAD), s1 = Math.min(S.ns, b + REGION_PAD);
    const lv = [];
    for (let s = s0; s <= s1; s++) if (!fineLevel(S, s)) { lv.push(s); S.region.fine[s] = 1; }
    if (S.region.fine.every(function (v) { return v === 1; })) S.region = { all: true, fine: null };
    // 1) every standing piece of those storeys gives its triangles back (a
    // span through them is cut into its pieces first)
    for (const s of lv) for (const c of S.levels[s]) if (c.sp) queueSpans(S, c);
    // Split spans before rebuilding the bounds used by pierceG. Otherwise
    // the old span can cover the opening after its collider has gone.
    while (S.promo.length && !S.disposed) {
      flushSpans(S, null, bud(PHONE ? 1.2 : 3), true);
      if (S.promo.length) yield;
    }
    // (what they draw stays drawn till their new pieces are there: it went dark
    // here, and the storeys were gone from view for as long as the cut took)
    const byMat = new Map(), touched = new Set(), dark = [], darkLive = [];
    let nc = 0;
    for (const s of lv) {
      for (const c of S.levels[s]) {
        if (!c.standing || (!c.rg && !c.lr)) continue;
        if (++nc % (PHONE ? 3 : 12) === 0) yield;
        // what it left drawing in the merged meshes comes out of them, into the cut
        if (c.lr) { liveTris(S, c, byMat); if (!c.lHid) { c.lHid = true; darkLive.push(c.lr); } c.lr = null; c.ltris = 0; }
        const rg = c.rg || [];
        for (let k = 0; k < rg.length; k += 3) {
          const mi = rg[k], st = rg[k + 1], n = rg[k + 2];
          const mesh = S.meshes[mi];
          if (!mesh) continue;
          const A = mesh.geometry.attributes, pp = S.pristine[mi];
          const nn = A.normal.array, uu = A.uv.array, cc = A.color ? A.color.array : null;
          const nsA = attrScale(A.normal, nn), csA = cc ? attrScale(A.color, cc) : 1;
          let B = byMat.get(mesh.material); if (!B) { B = new Buf(); byMat.set(mesh.material, B); }
          B.need(n * ST);
          const F = B.a;
          for (let v = 0; v < n; v++) {
            const q = st + v, o = B.n + v * ST;
            F[o] = pp[q * 3]; F[o + 1] = pp[q * 3 + 1]; F[o + 2] = pp[q * 3 + 2];
            F[o + 3] = nn[q * 3] * nsA; F[o + 4] = nn[q * 3 + 1] * nsA; F[o + 5] = nn[q * 3 + 2] * nsA;
            F[o + 6] = uu[q * 2]; F[o + 7] = uu[q * 2 + 1];
            if (cc) { F[o + 8] = cc[q * 3] * csA; F[o + 9] = cc[q * 3 + 1] * csA; F[o + 10] = cc[q * 3 + 2] * csA; }
            else { F[o + 8] = 1; F[o + 9] = 1; F[o + 10] = 1; }
          }
          B.n += n * ST;
          dark.push(mesh, st, n); touched.add(mi);
        }
        c.rg = null; c.gb = null; c.tris = c.vtris || 0;
      }
    }
    // (the struck storeys' own pieces only: nothing else may take a piece)
    for (const s of lv) for (const c of S.levels[s]) if (!c.rg && !c.bufs) c.refine = true;
    yield;
    // 2) down the piers, into the pieces of their own storeys
    S.refining = true;
    const V = new Float32Array(ST * 3);
    const P = [V.subarray(0, ST), V.subarray(ST, ST * 2), V.subarray(ST * 2, ST * 3)];
    let n = 0;
    try {
      for (const ent of byMat) {
        const mt = ent[0], B = ent[1], A = B.a, glass = isGlass(mt);
        for (let t = 0; t + ST * 3 <= B.n; t += ST * 3) {
          for (let j = 0; j < 3; j++) { const v = P[j], o = t + j * ST; for (let k = 0; k < ST; k++) v[k] = A[o + k]; }
          clipEmit(S, P, mt, glass, 0);
          if ((++n & CUT_STEP) === 0) yield;
        }
      }
    } finally { S.refining = false; }
    byMat.clear();
    // 3) the pieces that now hold something stand; their caps; their bands
    const list = [];
    for (const s of lv) for (const c of S.levels[s]) {
      c.refine = false;
      if (!c.bufs) { if (!c.gb) c.gb = [c.x0, c.x1, ylo(S, c.s), yhi(S, c.s), c.z0, c.z1]; continue; }
      if (c.void) {
        c.void = false; c.hidden = false; c.standing = true;
        S.standingCount++; S.standingMass += c.mass; S.totalMass += c.mass; S.standingReal++;
      }
      if (!c.gb) c.gb = [c.x0, c.x1, ylo(S, c.s), yhi(S, c.s), c.z0, c.z1];
      addCaps(S, c);
      list.push(c);
    }
    yield;
    yield* bandSteps(S, list, S.root);
    for (let i = 0; i < dark.length; i += 3) { dark[i].geometry.attributes.position.array.fill(0, dark[i + 1] * 3, (dark[i + 1] + dark[i + 2]) * 3); S.dirty.add(dark[i]); }
    for (const lr of darkLive) for (let k = 0; k < lr.length; k += 3) triHide(S, lr[k], lr[k + 1], lr[k + 2]);
    for (const c of list) c.bufs = null;
    // the coarse copies those storeys used to be drawn from go (the bands
    // they sat in are rebuilt without them)
    touched.forEach(function (mi) { compactBand(S, mi); });
    // Loading another floor of an old cut cannot start a fresh collapse.
    if (!S.restored || S.active > 0) S.active = Math.max(S.active, 3);
    stats.refines = (stats.refines || 0) + 1;
    S.bytes = bandBytes(S);
    S.ready = true;
  }

  /* A set of chunks' own geometry, building-local minus `off`, one geometry
     per material. */
  function geoOf(S, list, off) { const g = geoSteps(S, list, off); let q; do q = g.next(); while (!q.done); return q.value; }
  const GEO_STEP = PHONE ? 2500 : 12000;                  // vertices copied between yields
  function* geoSteps(S, list, off) {
    if (S.promo.length) flushSpans(S, list);
    let step = 0;
    const byMat = new Map();
    for (const c of list) {
      const rg = c.rg;
      if (!rg) continue;
      for (let k = 0; k < rg.length; k += 3) {
        const mesh = S.meshes[rg[k]];
        let L = byMat.get(mesh.material); if (!L) { L = []; byMat.set(mesh.material, L); }
        L.push(rg[k], rg[k + 1], rg[k + 2]);
      }
    }
    const out = [];
    for (const ent of byMat) {
      const mt = ent[0], L = ent[1];
      let nv = 0;
      for (let k = 0; k < L.length; k += 3) nv += L[k + 2];
      if (!nv) continue;
      const vc = !!S.meshes[L[0]].geometry.attributes.color;
      const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), U = new Float32Array(nv * 2), Cc = vc ? new Uint8Array(nv * 3) : null;
      let o = 0;
      for (let k = 0; k < L.length; k += 3) {
        const mi = L[k], st = L[k + 1], n = L[k + 2];
        const src = S.meshes[mi].geometry.attributes, pp = S.pristine[mi];
        const nn = src.normal.array, uu = src.uv.array, cc = src.color ? src.color.array : null;
        const nsA = attrScale(src.normal, nn), csA = cc ? attrScale(src.color, cc) : 1;
        for (let v = 0; v < n; v++, o++) {
          const s = st + v;
          P[o * 3] = pp[s * 3] - off.x; P[o * 3 + 1] = pp[s * 3 + 1] - off.y; P[o * 3 + 2] = pp[s * 3 + 2] - off.z;
          packNrmI8(nn[s * 3] * nsA, N, o * 3); packNrmI8(nn[s * 3 + 1] * nsA, N, o * 3 + 1); packNrmI8(nn[s * 3 + 2] * nsA, N, o * 3 + 2);
          U[o * 2] = uu[s * 2]; U[o * 2 + 1] = uu[s * 2 + 1];
          if (Cc) {
            if (cc) { packColU8(cc[s * 3] * csA, Cc, o * 3); packColU8(cc[s * 3 + 1] * csA, Cc, o * 3 + 1); packColU8(cc[s * 3 + 2] * csA, Cc, o * 3 + 2); }
            else { Cc[o * 3] = 255; Cc[o * 3 + 1] = 255; Cc[o * 3 + 2] = 255; }
          }
        }
        if ((step += n) > GEO_STEP) { step = 0; yield; if (S.disposed) return out; }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
      g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      if (Cc) g.setAttribute("color", new THREE.BufferAttribute(Cc, 3, true));
      g.boundingSphere = ballOf(P);
      out.push(new THREE.Mesh(g, mt));
    }
    // the glass of a piece outside the region was never cut: it is still
    // its panes in the pools, so the piece takes them now, as geometry
    const live = [], straight = (m) => { const M = new THREE.Matrix4().fromArray(m); M.elements[11] = 0; return M; };
    for (const c of list) {
      if (c.livePanes) for (const gp of c.livePanes) {
        const q = paneSrc(gp);
        if (q) live.push({ geo: q.pg, mat: q.pm, M: new THREE.Matrix4().makeScale(gp.hw * 2, gp.hh * 2, Math.max(gp.hd || 0, 0.006) * 2).setPosition(gp.x, gp.y, gp.z), col: null });
      }
      if (c.liveInst) for (const it of c.liveInst) live.push({ geo: it.im.geometry, mat: it.mat, M: straight(it.m), col: it.col });
    }
    if (live.length) { yield; if (S.disposed) return out; for (const ms of liveMeshes(S, live, off)) out.push(ms); }
    // ... and so are the triangles it left in the merged meshes (LIVE)
    const lm = new Map();
    for (const c of list) if (c.lr) { liveTris(S, c, lm); yield; if (S.disposed) return out; }
    if (lm.size) for (const ms of bufMeshes(lm, off)) out.push(ms);
    return out;
  }
  /* Live panes (never cut) as building-local glass meshes, one per material,
     the same box the cut would have made of them (gatherSources). */
  const _pm = HAS3 ? new THREE.Matrix4() : null, _pv = HAS3 ? new THREE.Vector3() : null;
  function paneSrc(gp) {
    let pm = (gp.proxy && gp.proxy.material) || (gp.pool && gp.pool.material);
    let pg = (gp.pool && gp.pool.geometry) || null;
    if (gp.litPool && gp.litId >= 0 && gp.litPool.count > gp.litId) {
      const a = gp.litPool.instanceMatrix.array, o = gp.litId * 16;
      if (a[o] !== 0 || a[o + 5] !== 0) { pm = gp.litPool.material; pg = gp.litPool.geometry || pg; }
    }
    if (!pg || !pg.attributes || !pg.attributes.position || !pg.attributes.position.array || (pg.index && !pg.index.array)) pg = unitBox();
    return pm ? { pm: pm, pg: pg } : null;
  }
  /* Live items (never cut: panes in their pools, trim / veneer instances) as
     building-local meshes, one per material: items {geo, mat, M (world),
     col}. A geometry whose arrays have gone to the GPU only is read back
     for this (it is a pool's shared unit shape: small, and kept). */
  function liveMeshes(S, items, off) {
    const byMat = new Map();
    for (const it of items) {
      const g = it.geo;
      if (!g || !g.attributes || !g.attributes.position || !it.mat) continue;
      if (!g.attributes.position.array || (g.index && !g.index.array)) { if (!CBZ.batchReadbackGeo || !CBZ.batchReadbackGeo(g)) continue; }
      let L = byMat.get(it.mat); if (!L) { L = []; byMat.set(it.mat, L); }
      L.push(it);
    }
    const out = [];
    byMat.forEach(function (L, mt) {
      let nv = 0;
      for (const it of L) { const g = it.geo; nv += g.index ? g.index.count : g.attributes.position.count; }
      if (!nv) return;
      const vc = !!mt.vertexColors;
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), Cc = vc ? new Float32Array(nv * 3) : null;
      let o = 0;
      for (const it of L) {
        const g = it.geo;
        _pm.multiplyMatrices(S.Linv, it.M);
        const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv, col = g.attributes.color, idx = g.index;
        const n = idx ? idx.count : pos.count;
        for (let v = 0; v < n; v++, o++) {
          const i = idx ? idx.getX(v) : v;
          _pv.fromBufferAttribute(pos, i).applyMatrix4(_pm);
          P[o * 3] = _pv.x - off.x; P[o * 3 + 1] = _pv.y - off.y; P[o * 3 + 2] = _pv.z - off.z;
          if (nrm && nrm.array) { _pv.fromBufferAttribute(nrm, i).transformDirection(_pm); N[o * 3] = _pv.x; N[o * 3 + 1] = _pv.y; N[o * 3 + 2] = _pv.z; }
          else N[o * 3 + 1] = 1;
          if (uv && uv.array) { U[o * 2] = uv.getX(i); U[o * 2 + 1] = uv.getY(i); }
          if (Cc) {
            if (it.col) { Cc[o * 3] = it.col[0]; Cc[o * 3 + 1] = it.col[1]; Cc[o * 3 + 2] = it.col[2]; }
            else if (col && col.array) { Cc[o * 3] = col.getX(i); Cc[o * 3 + 1] = col.getY(i); Cc[o * 3 + 2] = col.getZ(i); }
            else { Cc[o * 3] = 1; Cc[o * 3 + 1] = 1; Cc[o * 3 + 2] = 1; }
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      if (Cc) g.setAttribute("color", new THREE.BufferAttribute(Cc, 3));
      g.boundingSphere = ballOf(P);
      out.push(glassDraw(new THREE.Mesh(g, mt)));
    });
    return out;
  }
  // a live pane stops drawing from its pool (its piece has come away)
  function hidePane(gp) {
    if (!gp || gp._cbzLiveGone) return;
    gp._cbzLiveGone = true;
    try { if (gp.mesh) gp.mesh.visible = false; else if (CBZ._paneShow) CBZ._paneShow(gp, false); } catch (e) {}
  }

  /* ---- THE SWAP: the real building out, its chunks in, on one frame ------- */
  // Window rooms and broken glass edges are pooled separately from the
  // building. Retire them on the same frame as the facade. Queued glass
  // bursts must not rebuild an interior in the air after the swap.
  const hiddenInteriors = new Map();
  function restoreInterior(key) {
    const box = hiddenInteriors.get(key);
    if (!box) return;
    hiddenInteriors.delete(key);
    if (CBZ.cityInteriorGlowHideBox) CBZ.cityInteriorGlowHideBox(...box, false);
  }
  /* THE ROOMS BEHIND THE GLASS STAY till their own window goes. All of them were put out at the swap, and the whole tower
     changed from cream to blue-white in one frame because three floors of it had been hit. b: a box in the house's frame */
  function roomsGone(S, x0, x1, y0, y1, z0, z1) {
    if (!CBZ.cityInteriorGlowHideBox || !hiddenInteriors.has(S.key)) return;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const X of [x0, x1]) for (const Z of [z0, z1]) { _v3.set(X, 0, Z).applyMatrix4(S.L); a = Math.min(a, _v3.x); b = Math.max(b, _v3.x); c = Math.min(c, _v3.z); d = Math.max(d, _v3.z); }
    try { CBZ.cityInteriorGlowHideBox(a - 0.5, b + 0.5, S.gy + y0, S.gy + y1, c - 0.5, d + 0.5, true); } catch (e) {}
  }
  function swap(S) {
    if (S.swapped || !S.ready) return;
    S.swapped = true;
    S.stats.born = nowT;
    const D = S.D, grp = S.grp;
    (D.root || CBZ.scene).add(S.root);
    const pad = 0.5;
    const hx = S.yaw ? Math.abs(S.cos) * (S.hw + pad) + Math.abs(S.sin) * (S.hd + pad) : (S.hw + pad);
    const hz = S.yaw ? Math.abs(S.sin) * (S.hw + pad) + Math.abs(S.cos) * (S.hd + pad) : (S.hd + pad);
    const box = [S.ox - hx, S.ox + hx, S.gy - 0.5, S.gy + D.h + 0.5, S.oz - hz, S.oz + hz];
    const clearY1 = S.gy + D.h + 4.0;
    if (D.b && D.panes) {
      for (const gp of D.panes) {
        if (!gp || gp.mesh) continue;
        gp._cutFacade = true;
        if (gp.shattered) { if (CBZ.cityPaneRoomDrop) CBZ.cityPaneRoomDrop(gp); else if (CBZ.cityPaneHoleDrop) CBZ.cityPaneHoleDrop(gp); (S.toothed || (S.toothed = [])).push(gp); }
      }
      if (CBZ.cityInteriorGlowHideBox && !hiddenInteriors.has(S.key)) {
        hiddenInteriors.set(S.key, box);                   // (each room goes with its own window: roomsGone)
      }
    }
    if (CBZ.facadeNumbersHideInBox) CBZ.facadeNumbersHideInBox(box[0], box[1], box[2], clearY1, box[4], box[5]);
    if (CBZ.sootClearInBox) CBZ.sootClearInBox(box[0], box[1], box[2], clearY1, box[4], box[5]);
    if (CBZ.crackClearInBox) CBZ.crackClearInBox(box[0], box[1], box[2], clearY1, box[4], box[5]);
    if (CBZ.bulletHolesClearInBox) CBZ.bulletHolesClearInBox(box[0], box[1], box[2], clearY1, box[4], box[5]);
    if (S.b && S.b._roofExtras) {
      for (let i = 0; i < S.b._roofExtras.length; i++) if (S.b._roofExtras[i]) S.b._roofExtras[i].visible = false;
    }
    if (CBZ.markBuildingDown) CBZ.markBuildingDown(S.lot, S.b, !S.job);
    // the merged meshes the coarse storeys go on drawing from stay up; what
    // the cut took out of them goes (LIVE)
    const keep = new Set();
    for (const L of S.liveSrc) keep.add(L.entry);
    try { if (CBZ.batchHideGroup) CBZ.batchHideGroup(grp, keep.size ? keep : undefined); } catch (e) {}
    grp._cbzCutShell = true;
    for (const it of S.liveInst) if (it.e && !it.gone) { it.im.instanceMatrix.array.set(it.m, it.i * 16); it.im.instanceMatrix.needsUpdate = true; it.e._hidden = false; }
    if (CBZ.metroBuiltCut) CBZ.metroBuiltCut(grp);
    grp.visible = false;
    try {
      for (const L of S.liveSrc) for (let r = 0; r < L.dead.length; r += 2) triHide(S, L, L.dead[r], L.dead[r + 1]);
      keep.forEach(function (e) { if (e.whole) for (const w of e.walls) if (!S.liveWalls.has(w)) wallHide(S, w); });
    } catch (e) { console.warn("[collapse] live", e); }
    evictReplaced(S);
    for (const gp of S.toothed || []) { const c = chunkAtWorld(S, gp.x, gp.y, gp.z); if (c) (c.teeth || (c.teeth = [])).push(gp); }
    for (const gp of S.panes || []) {
      if (gp.shattered) { C.paneGone(gp, S); continue; }      // (it broke while the cut was being made: its glass is not in the frame again)
      gp._cbzWasWhole = true;
      try { if (gp.mesh) gp.mesh.visible = false; else if (CBZ._paneShow) CBZ._paneShow(gp, false); } catch (e) {}
      const c = chunkAtWorld(S, gp.x, gp.y, gp.z);
      if (c) (c.panes || (c.panes = [])).push(gp);
    }
    const Z = new THREE.Matrix4().makeScale(0, 0, 0).elements;
    const touched = new Set();
    for (const r of S.instHide) { r.im.instanceMatrix.array.set(Z, r.i * 16); touched.add(r.im); }
    touched.forEach(function (im) { im.instanceMatrix.needsUpdate = true; });
    // THE COLLIDERS STAY THE BUILDING'S until a chunk leaves: each one is
    // filed under the chunks it overlaps, and when one of them goes the
    // original box comes out and the chunks still standing get their share
    // of it back as boxes of their own (see leave()).
    const b = S.b;
    S.origCols = [];
    if (b) {
      const list = (b.colliders || []).slice();
      for (const dr of b.doors || []) if (dr && dr.col) list.push(dr.col);
      const CF = S.colFile, PF = S.platFile;
      for (const c of list) {
        if (!c || c._cbzS) continue;
        c._cbzS = S;
        c._cbzCh = (CF && CF.get(c)) || chunksOverlapping(S, c.minX, c.maxX, c.y0 != null ? c.y0 : -1e9, c.y1 != null ? c.y1 : 1e9, c.minZ, c.maxZ);
        for (const ch of c._cbzCh) (ch.origCols || (ch.origCols = [])).push(c);
        S.origCols.push(c);
      }
      for (const p of b.platforms || []) {
        if (!p || p._cbzS) continue;
        p._cbzS = S;
        p._cbzCh = (PF && PF.get(p)) || chunksOverlapping(S, p.minX, p.maxX, p.top - 0.05, p.top - 0.05, p.minZ, p.maxZ);
        for (const ch of p._cbzCh) (ch.origPlats || (ch.origPlats = [])).push(p);
      }
      S.colFile = null; S.platFile = null;
    }
    wrapCarve();
  }
  /* THE REPLACED MESHES GIVE THEIR GPU COPY BACK. The building's own merged
     meshes (core/batch.js ranges that are WHOLLY this building's) are hidden
     by the swap and its chunks draw instead, but they went on holding their
     vertex buffers on the GPU for as long as the session lasted: the tower
     twice over. They are evicted the way core/farcull.js evicts a far mesh
     (dropped from the GPU; a GPU-only one read back and packed first), and
     C.forget expands them again when the building is rebuilt. */
  function evictReplaced(S) {
    const R = CBZ.batchRangesOf ? CBZ.batchRangesOf(S.grp) : null;
    if (!R) return;
    for (const e of R) {
      const m = e && e.whole ? e.mesh : null, g = m && m.geometry;
      const a = g && g.attributes && g.attributes.position;
      if (!a || !a._cbzUploaded || !g._evictable || m.visible) continue;
      const drop = function () {
        g.dispose();
        for (const k in g.attributes) g.attributes[k]._cbzUploaded = false;
        if (g.index) g.index._cbzUploaded = false;
      };
      if (!CBZ.geoReuploadable || CBZ.geoReuploadable(g)) { drop(); continue; }
      if (!CBZ.batchQueueEvict) continue;
      CBZ.batchQueueEvict(g, function () { return !m.visible && !S.disposed; }, function () {
        if (CBZ.geoCompactOwned) CBZ.geoCompactOwned(g);
        drop();
      });
    }
    S.evicted = true;
  }
  function expandReplaced(grp) {
    const R = CBZ.batchRangesOf ? CBZ.batchRangesOf(grp) : null;
    if (!R || !CBZ.geoExpandAll) return;
    for (const e of R) { const g = e && e.whole && e.mesh ? e.mesh.geometry : null; if (g && g._cbzNoDraw) { try { CBZ.geoExpandAll(g); } catch (er) {} } }
  }
  function chunkAtWorld(S, x, y, z) {
    _v3.set(x, y, z).applyMatrix4(S.Linv);
    return chunkAt(S, _v3.x, _v3.y, _v3.z);
  }
  // the standing chunks a WORLD box overlaps (the frame's yaw taken into the box's bounds)
  function chunksOverlapping(S, x0, x1, y0, y1, z0, z1) {
    let lx0 = Infinity, lx1 = -Infinity, lz0 = Infinity, lz1 = -Infinity;
    for (const px of [x0, x1]) for (const pz of [z0, z1]) {
      _v3.set(px, 0, pz).applyMatrix4(S.Linv);
      if (_v3.x < lx0) lx0 = _v3.x; if (_v3.x > lx1) lx1 = _v3.x;
      if (_v3.z < lz0) lz0 = _v3.z; if (_v3.z > lz1) lz1 = _v3.z;
    }
    const ly0 = y0 - S.gy, ly1 = y1 - S.gy;
    const s0 = levelOf(S, Math.max(-0.5, ly0) + 0.01), s1 = levelOf(S, Math.min(S.h + 50, ly1) - 0.01);
    const out = [];
    for (let s = s0; s <= s1; s++) for (const c of S.levels[s]) {
      if (c.x1 <= lx0 + 0.02 || c.x0 >= lx1 - 0.02 || c.z1 <= lz0 + 0.02 || c.z0 >= lz1 - 0.02) continue;
      out.push(c);
    }
    return out;
  }
  // a chunk's world AABB clipped by a world box (the share of a collider it keeps)
  function clipToChunk(S, c, x0, x1, z0, z1) {
    let a = Infinity, b = -Infinity, e = Infinity, f = -Infinity;
    for (const px of [c.x0, c.x1]) for (const pz of [c.z0, c.z1]) {
      _v3.set(px, 0, pz).applyMatrix4(S.L);
      if (_v3.x < a) a = _v3.x; if (_v3.x > b) b = _v3.x;
      if (_v3.z < e) e = _v3.z; if (_v3.z > f) f = _v3.z;
    }
    const r = { minX: Math.max(a, x0), maxX: Math.min(b, x1), minZ: Math.max(e, z0), maxZ: Math.min(f, z1) };
    return (r.maxX - r.minX > 0.04 && r.maxZ - r.minZ > 0.04) ? r : null;
  }

  /* ---- A CHUNK LEAVES THE STANDING BUILDING (fails, is blown out, or
     detaches into a falling body). Its range goes dark, its share of every
     collider / floor it held goes with it. */
  /* keepDrawn: the chunk has left the load path NOW, but goes on being drawn
     where it stood until whatever replaces it on screen (its body's mesh,
     its pieces) has been made (see the work queue, section 5). */
  function leave(S, c, keepDrawn, historical) {
    if (!c.standing) return;
    markGone(S, c, historical);
    if (!keepDrawn) hideChunk(S, c);
    S.surgQ.push(c);
  }
  /* THE SURGERY QUEUE. Taking a chunk's share out of the building's boxes
     and floors (and handing its neighbours theirs back) is a few clipped
     boxes per chunk, which is nothing for one chunk and tens of
     milliseconds for the 1,500 chunks of a tower top that tips at once. The
     load path does not read the boxes (it reads the chunks, which leave at
     once), so the boxes follow over the next frames inside a budget. */
  const SURG_MS = PHONE ? 1 : 2;
  function runSurgery(S, budget) {
    const Q = S.surgQ;
    if (S.surgI >= Q.length) return;
    const t0 = performance.now();
    let n = 0;
    while (S.surgI < Q.length && (n < 1 || performance.now() - t0 < budget)) { surgery(S, Q[S.surgI++]); n++; }
    if (S.surgI >= Q.length) { Q.length = 0; S.surgI = 0; }
  }
  function markGone(S, c, historical) {
    c.standing = false;
    if (c.sp) queueSpans(S, c);
    S.standingCount--; S.standingMass -= c.mass;
    if (c.tris) S.standingReal--;
    if (c.kind === 0 && S.swapped && !S._bulk) roomsGone(S, c.x0, c.x1, ylo(S, c.s), yhi(S, c.s), c.z0, c.z1);
    S.levelLost[c.s] = 1;
    if (c.kind === 0 && c.tris && S.swapped) (S.railQ || (S.railQ = new Set())).add(c.s * 4 + c.f);
    if (historical) return;
    fray(S, c);
    S.active = Math.max(S.active, 3);
  }
  /* A box of the building comes out of the world: every piece still standing
     in it gets its own part of it back. In a house that stands across the
     axes a part of a box is no box (it is a slanted wall's bounds, metres of
     air either side of it): there each piece gets the walls it really has,
     turned with the house, once. */
  function askew(S) { return Math.abs(S.sin) > 0.02 && Math.abs(S.cos) > 0.02; }
  function giveShares(S, oc, not) {
    for (const j of oc._cbzCh) {
      if (j === not || !j.standing) continue;
      if (askew(S)) {
        if (j.kind || j.turned || !CBZ.orientedCollider) continue;
        j.turned = true;
        for (const b of localBoxes(S, j)) turnedBox(S, j, b, oc.ref, null);
        continue;
      }
      const r = clipToChunk(S, j, oc.minX, oc.maxX, oc.minZ, oc.maxZ);
      if (!r) continue;
      const l0 = S.gy + ylo(S, j.s), l1 = S.gy + yhi(S, j.s);
      r.y0 = Math.max(oc.y0 != null ? oc.y0 : l0, l0); r.y1 = Math.min(oc.y1 != null ? oc.y1 : l1, l1);
      if (r.y1 - r.y0 < 0.05) continue;
      r._cbzS = S; r._cbzSub = true; r.ref = oc.ref; r.noBreach = true;
      (j.subCols || (j.subCols = [])).push(r); S.newCols.push(r);
    }
  }
  function turnedBox(S, j, b, ref, L) {
    if (b[1] - b[0] < 0.05 || b[3] - b[2] < 0.05 || b[5] - b[4] < 0.05) return;
    _cw.set((b[0] + b[1]) / 2, 0, (b[4] + b[5]) / 2).applyMatrix4(S.L);
    const r = CBZ.orientedCollider(_cw.x, _cw.z, (b[1] - b[0]) / 2, (b[5] - b[4]) / 2, S.yaw, S.gy + b[2], S.gy + b[3]);
    r._cbzS = S; r._cbzSub = true; r.ref = ref; r.noBreach = true; r._lb = b;
    (L || j.subCols || (j.subCols = [])).push(r); S.newCols.push(r);
  }
  /* A wall piece's solids in the building's own frame [x0,x1,y0,y1,z0,z1]:
     the wall of its bay less the windows and doors in it; a floor piece's is
     its slab. */
  function localBoxes(S, c) {
    if (c.kind === 1) return c.s > 0 ? [[c.x0, c.x1, c.s * S.FH - SL, c.s * S.FH, c.z0, c.z1]] : [];
    const X = c.f < 2, a = Math.max(X ? c.x0 : c.z0, X ? -S.hw : -S.hd), b = Math.min(X ? c.x1 : c.z1, X ? S.hw : S.hd), y0 = Math.max(0, ylo(S, c.s)), y1 = c.s < S.ns ? yhi(S, c.s) : Math.min(S.ns * S.FH + 1, c.gb ? c.gb[3] : 0);
    if (y1 - y0 < 0.2 || b - a < 0.1) return [];
    const wf = facePlane(S, c.f), os = X ? OUTN[c.f][2] : OUTN[c.f][0], w0 = Math.min(wf, wf - os * WT), w1 = Math.max(wf, wf - os * WT), out = [];
    const put = function (u0, u1, v0, v1) { if (u1 - u0 > 0.08 && v1 - v0 > 0.08) out.push(X ? [u0, u1, v0, v1, w0, w1] : [w0, w1, v0, v1, u0, u1]); };
    const ops = (S.D.openings || []).filter(function (o) { return o && o.s === c.f && o.t1 > a + 0.02 && o.t0 < b - 0.02 && o.y1 > y0 + 0.05 && o.y0 < y1 - 0.05; }).sort(function (p, q) { return p.t0 - q.t0; });
    let u = a;
    for (const o of ops) {
      if (o.t0 > u) put(u, Math.min(b, o.t0), y0, y1);
      const l = Math.max(u, o.t0), r = Math.min(b, o.t1);
      if (r > l) { put(l, r, y0, o.y0); put(l, r, o.y1, y1); }
      u = Math.max(u, r);
    }
    put(u, b, y0, y1);
    return out;
  }
  function surgery(S, c) {
    const torn = !!(S.b && S.b._tornDown);
    for (const oc of c.origCols || []) {
      if (oc._cbzGone) continue;
      oc._cbzGone = true;
      S.deadCols.push(oc);
      if (torn) continue;
      giveShares(S, oc, c);
    }
    for (const sc of c.subCols || []) S.deadCols.push(sc);
    c.subCols = null;
    for (const op of c.origPlats || []) {
      if (op._cbzGone) continue;
      op._cbzGone = true;
      S.deadPlats.push(op);
      if (torn) continue;
      for (const j of op._cbzCh) {
        if (j === c || !j.standing) continue;
        const r = clipToChunk(S, j, op.minX, op.maxX, op.minZ, op.maxZ);
        if (!r) continue;
        const np = { minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, top: op.top, _cbzS: S, _cbzSub: true };
        (j.subPlats || (j.subPlats = [])).push(np);
        S.newPlats.push(np);
      }
    }
    for (const sp of c.subPlats || []) S.deadPlats.push(sp);
    c.subPlats = null;
    for (const gp of c.panes || []) {
      gp.shattered = true;
      if (gp.col) S.deadCols.push(gp.col);
    }
    for (const gp of c.livePanes || []) {
      if (gp.shattered) continue;
      gp.shattered = true;
      if (gp.col) S.deadCols.push(gp.col);
    }
    if (S.b && S.b.doors) for (const dr of S.b.doors) if (dr && dr.col && dr.col._cbzGone && !dr.demolished) { dr.demolished = true; dr.colIn = false; }
    if (!S.losGone && S.b && S.b.losMeshes) { S.losGone = true; S.deadLos = S.b.losMeshes.concat((S.b.group && S.b.group._losWalls) || []); }
  }
  function hideChunk(S, c) {
    if (c.hidden || S.disposed) return;
    c.hidden = true;                           // (a span it is in goes dark for it when it is cut)
    if (c.teeth) { if (CBZ.cityPaneHoleDrop) for (const gp of c.teeth) CBZ.cityPaneHoleDrop(gp); c.teeth = null; }
    if (c.lr) hideLive(S, c);
    if (c.livePanes) for (const gp of c.livePanes) hidePane(gp);
    if (c.liveInst) {
      for (const it of c.liveInst) {
        if (it.gone) continue;
        it.gone = true;
        it.im.instanceMatrix.array.fill(0, it.i * 16, it.i * 16 + 15);
        it.im.instanceMatrix.array[it.i * 16 + 15] = 1;               // the swap's own zero-scale matrix
        it.im.instanceMatrix.needsUpdate = true;
        if (it.e) it.e._hidden = true;                                // (its own pool puts it back, with the group)
        else S.instHide.push({ im: it.im, i: it.i, m: it.m });          // a rebuild puts it back (dispose / forget)
      }
    }
    const rg = c.rg;
    if (rg) for (let k = 0; k < rg.length; k += 3) {
      const mesh = S.meshes[rg[k]];
      if (!mesh) continue;
      mesh.geometry.attributes.position.array.fill(0, rg[k + 1] * 3, (rg[k + 1] + rg[k + 2]) * 3);
      S.dirty.add(mesh);
    }
  }
  /* THE WORLD'S INDICES, IN PLACE AND IN BATCHES. A box comes out of the
     collider grid by an indexOf in each cell it covers, and a cut building's
     cells hold its every box and every share of one: taking a whole tipped
     storey's boxes out on one frame was that search squared (the 20 ms frame
     in the lab). At most a batch a frame comes out (the rest wait a frame or
     two: an invisible wall for a few frames where the building just fell
     away), and nothing marks a grid dirty for a full rebuild. `now` (the
     structure is going) takes everything. */
  const FLUSH_COLS = PHONE ? 48 : 128;
  function flushWorld(S, now) {
    if (S.deadCols.length || S.deadPlats.length || S.deadLos) {
      const cap = now ? Infinity : FLUSH_COLS;
      const cols = new Set(S.deadCols.length > cap ? S.deadCols.splice(0, cap) : S.deadCols.splice(0));
      const plats = new Set(S.deadPlats.length > cap ? S.deadPlats.splice(0, cap) : S.deadPlats.splice(0));
      const los = new Set(S.deadLos || []);
      S.deadLos = null;
      // the settled pieces lying on what just went are checked first
      if ((!S.restored || S.active > 0) && (cols.size || plats.size) && CBZ.debris && CBZ.debris.disturb) {
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        cols.forEach(function (c) { if (c.minX < x0) x0 = c.minX; if (c.maxX > x1) x1 = c.maxX; if (c.minZ < z0) z0 = c.minZ; if (c.maxZ > z1) z1 = c.maxZ; });
        plats.forEach(function (p) { if (p.minX < x0) x0 = p.minX; if (p.maxX > x1) x1 = p.maxX; if (p.minZ < z0) z0 = p.minZ; if (p.maxZ > z1) z1 = p.maxZ; });
        if (isFinite(x0)) { try { CBZ.debris.disturb(x0, x1, z0, z1); } catch (e) {} }
      }
      try {
        if (CBZ.structuralTakeOut) CBZ.structuralTakeOut(cols, plats, los);
        else {
          if (cols.size) {
            if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(cols);
            else if (CBZ.micro && CBZ.micro.removeCollider) cols.forEach(function (c) { CBZ.micro.removeCollider(c); });
            else if (CBZ.colliders) { const a = CBZ.colliders; let w = 0; for (let i = 0; i < a.length; i++) if (!cols.has(a[i])) a[w++] = a[i]; a.length = w; if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
          }
          if (plats.size) {
            if (CBZ.platformRemoveMany) CBZ.platformRemoveMany(plats);
            else if (CBZ.platforms) { const a = CBZ.platforms; let w = 0; for (let i = 0; i < a.length; i++) if (!plats.has(a[i])) a[w++] = a[i]; a.length = w; if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); }
          }
          if (los.size) {
            if (CBZ.losRemoveMany) CBZ.losRemoveMany(los);
            else if (CBZ.losBlockers) { const a = CBZ.losBlockers; let w = 0; for (let i = 0; i < a.length; i++) if (!los.has(a[i])) a[w++] = a[i]; a.length = w; }
          }
        }
      } catch (e) {}
    }
    if (S.newPlats.length && CBZ.platforms) {
      if (CBZ.platformAddMany) CBZ.platformAddMany(S.newPlats.splice(0));
      else { for (const p of S.newPlats) CBZ.platforms.push(p); S.newPlats.length = 0; if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); }
    }
    if (S.newCols.length) {
      if (typeof CBZ.colliderAddMany === "function") { try { CBZ.colliderAddMany(S.newCols.splice(0)); } catch (e) {} }
      else {
        for (const c of S.newCols) { try { if (CBZ.colliderAdd) CBZ.colliderAdd(c); else if (CBZ.colliders) CBZ.colliders.push(c); } catch (e) {} }
        S.newCols.length = 0;
      }
    }
    flushMeshes(S);
  }
  function flushMeshes(S) {
    if (S.dirty.size) {
      S.dirty.forEach(function (mesh) { mesh.geometry.attributes.position.needsUpdate = true; });
      S.dirty.clear();
    }
  }

  /* ============================================================
     4. THE LOAD PATH.

     held   bottom-up: level 0 stands on the ground (unless undermined);
            a chunk above is DIRECT when anything under it is held; one
            that is not may HANG off a direct neighbour on its own level
            (one bay for brittle masonry, the whole floor for a frame).
     load   top-down: a chunk carries its weight plus everything resting
            on it, split over its supports by stiffness and integrity;
            a hanging chunk passes its load to the neighbour it hangs off,
            and TEARS free if that exceeds what the link can hang.
     fail   a chunk carrying more than its capacity x integrity x the
            building's margin crushes.
     tip    the weight above a storey standing outside the hull of what is
            left under it: everything above goes as one mass.
     ============================================================ */
  /* (a tower's loads are thousands of pieces: gone through a storey at a time, so a house that stands does it over a few
     frames; nothing outside reads held or load meanwhile, and what breaks in between is seen by the next round) */
  function loads(S, design) { const g = loadsG(S, design); while (!g.next().done); }
  function* loadsG(S, design) {
    const ns = S.ns, m = S.m;
    for (const c of S.chunks) { c.inc = 0; c.load = 0; c.hang = null; c.hd = 0; c.tear = false; c.held = false; c.direct = false; c.over = false; }
    S._ord = S._ord || [];
    for (let s = 0; s <= ns; s++) {
      const lv = S.levels[s], ord = [];
      for (const c of lv) {
        if (!c.standing) continue;
        if (s === 0) c.direct = !c.undermined;
        else if (c.anchor) {
          for (const b of c.below) if (b.standing && b.held) { c.direct = true; break; }
          if (!c.direct) for (const b of c.lat) if (b.standing && b.held) { c.direct = true; break; }
        } else for (const b of c.below) if (b.standing && b.held) {
          /* EVERY STOREY CARRIES ITS OWN OVER A HOLE. What stood on a piece
             that itself only hangs used to count as standing: eight floors
             over one lost bay all came down on the one panel over the hole,
             which tore, and a single missile unzipped a steel tower to its
             roof. A piece over a hanging one hangs off its own neighbours
             first (a frame's beams, brickwork corbelling), and only leans on
             the one under it when nothing beside it can hold it. */
          if (b.hang) c.over = true; else { c.direct = true; break; }
        }
        c.held = c.direct;
        if (c.direct) ord.push(c);
        c.arch = 0;
        if (!design && !c.direct && c.kind === 0) { const b = wallAt(S, c.f, c.j, s - 1); c.arch = b.standing && b.held ? b.arch + 1 : 1; }
      }
      // what hangs: off the frame (rigid: the whole floor), a slab across
      // its span, a wall panel over a hole off the panel beside it
      const limW = S.rigid ? (S.material === "timber" ? 2 : 99) : 1, limT = S.rigid ? (S.material === "timber" ? 3 : 99) : S.frame ? 1 : 3;   // (studs and joists reach two bays, a steel frame the floor)
      for (let q = 0; q < ord.length; q++) {
        const c = ord[q];
        for (const nb of c.lat) {
          if (nb.s !== s || !nb.standing || nb.held) continue;
          // the intact building is designed with everything it has hanging
          // where it hangs: a span is allowed as far as it was built
          // (brickwork over a hole corbels: each course up reaches one bay further in)
          if (!design && c.hd + 1 > Math.max(nb.kind === 1 ? limT : Math.max(limW, nb.arch), nb.hd0 || 0)) continue;
          nb.held = true; nb.hang = c; nb.hd = c.hd + 1;
          if (design) nb.hd0 = nb.hd;
          ord.push(nb);
        }
        // (nothing beside them could: they stand on what hangs)
        if (q === ord.length - 1) for (const n of lv) if (n.over && n.standing && !n.held) { n.held = n.direct = true; ord.push(n); }
      }
      if (!ord.length) for (const n of lv) if (n.over && n.standing && !n.held) { n.held = n.direct = true; ord.push(n); }
      S._ord[s] = ord;
      yield;
    }
    for (let s = ns; s >= 0; s--) {
      if (s < ns) yield;
      const ord = S._ord[s];
      for (let i = ord.length - 1; i >= 0; i--) {
        const c = ord[i];
        const L = c.mass + c.inc + (!design && nowT - (c.extT || -9) < 0.3 ? c.ext : 0);
        c.load = L;
        if (c.hang) {
          const p = c.hang;
          if (design) c.hang0 = L;
          else {
            // what the link was built to hang (a floor spanning its bays), or
            // what the material can cantilever when it was never meant to
            const cap = ((c.hang0 || 0) * S.sf[s] + (c.kind === 0 && p.kind === 0 && c.f === p.f && c.j > 0 && c.j < S.nWall[c.f] - 1 ? Math.max(m.hang, 0.55) : m.hang) * (S.rigid ? 3 : 1) * Math.min(c.cap0, p.cap0)) * Math.min(c.hp, p.hp) * S.capMul;
            if (L > cap) { c.tear = true; continue; }
          }
          p.inc += L;
          continue;
        }
        if (s === 0) continue;
        let ws = 0;
        for (let k = 0; k < c.below.length; k++) { const b = c.below[k]; if (b.standing && b.held && !b.hang) ws += c.bw[k] * b.hp; }
        const useHanging = ws <= 0;
        if (useHanging) for (let k = 0; k < c.below.length; k++) { const b = c.below[k]; if (b.standing && b.held) ws += c.bw[k] * b.hp; }
        if (ws <= 0) continue;
        for (let k = 0; k < c.below.length; k++) {
          const b = c.below[k];
          if (b.standing && b.held && (useHanging || !b.hang)) b.inc += L * c.bw[k] * b.hp / ws;
        }
      }
    }
  }

  function solve(S) {      // (after the loads)
    // crush: the overloaded fail, worst first; at most a few dozen a tick so
    // the failure SPREADS through the building instead of happening at once
    const fails = [];
    let creak = null, worst = 0;
    for (const c of S.chunks) {
      if (!c.standing || !c.held) continue;
      const r = c.load / Math.max(1e-6, c.cap0 * c.hp * S.capMul);
      c.ratio = r;
      if (r > 1) fails.push(c);
      else if (r > 0.85 && r > worst) { worst = r; creak = c; }
    }
    fails.sort(function (a, b) { return b.ratio - a.ratio; });
    const nf = Math.min(fails.length, PHONE ? 18 : 40);
    for (let i = 0; i < nf; i++) crush(S, fails[i]);
    if (creak && rnd() < 0.3) dustAt(S, creak, 0.5);
    // tip
    const tip = tipCheck(S);
    // what falls: everything not held, every tear, and the tipping block
    const D = [];
    for (const c of S.chunks) {
      if (!c.standing) continue;
      if (c.s > 0 && c.tris && S.levelLost[c.s]) {
        let braced = false;
        for (const nb of c.lat) if (nb.standing && nb.s === c.s) { braced = true; break; }
        if (!braced) c.tear = true;
      }
      if (!c.held || c.tear || (tip >= 0 && c.s >= tip)) D.push(c);
    }
    if (tip >= 0) S.stats.tipped++;
    if (D.length) detach(S, D, tip >= 0);
    return nf + D.length;
  }

  // 2-D convex hull (monotone chain), points [[x,z],...]
  function hull(pts) {
    pts.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    const cr = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop();
    return lo.concat(up);
  }
  // signed distance of p inside a CCW hull (min over edges; < 0 outside)
  function insideBy(H, x, z) {
    if (H.length < 3) return -1;
    let d = Infinity;
    for (let i = 0; i < H.length; i++) {
      const a = H[i], b = H[(i + 1) % H.length];
      const ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1;
      const s = (ex * (z - a[1]) - ez * (x - a[0])) / l;
      if (s < d) d = s;
    }
    return d;
  }
  function tipCheck(S) {
    const ns = S.ns;
    let any = false;
    for (let s = 0; s < ns; s++) if (S.levelLost[s]) { any = true; break; }
    if (!any) return -1;
    // the held mass above each level, and its centre
    const M = new Float64Array(ns + 2), X = new Float64Array(ns + 2), Z = new Float64Array(ns + 2);
    for (let s = ns; s >= 0; s--) {
      let m = 0, x = 0, z = 0;
      for (const c of S.levels[s]) if (c.standing && c.held && !c.tear) { m += c.mass; x += c.mass * c.cx; z += c.mass * c.cz; }
      M[s] = M[s + 1] + m; X[s] = X[s + 1] + x; Z[s] = Z[s + 1] + z;
    }
    const margin = Math.min(0.6, Math.min(S.w, S.d) * 0.04);
    for (let s = 1; s <= ns; s++) {
      if (!S.levelLost[s - 1]) continue;
      if (M[s] < S.totalMass * 0.04) break;
      const pts = [];
      for (const c of S.levels[s - 1]) if (c.standing && c.held && !c.hang && !c.tear) {
        pts.push([c.x0, c.z0], [c.x1, c.z0], [c.x1, c.z1], [c.x0, c.z1]);
      }
      if (pts.length < 3) continue;          // nothing under it at all: it is an orphan, not a tip
      const H = hull(pts);
      if (insideBy(H, X[s] / M[s], Z[s] / M[s]) < margin) return s;
    }
    return -1;
  }

  /* DETACH: the falling set, in connected clusters, each a rigid body of
     itself. */
  /* Only what decides the fall happens on the detaching frame: the
     clusters, the chunks leaving the load path, the bodies (numbers, no
     geometry). The boxes follow through the surgery queue; each body's
     picture is taken over part by part through the work queue, its bottom
     part first. */
  let markId = 1;
  function detach(S, list, tipped) {
    const id = ++markId;
    /* A FLOOR'S EDGE WITH NO WALL UNDER IT AND NONE OVER IT does not ride down on the block: with the front gone ten floors
       stuck out of a falling tower like black needles. It breaks off where it is and falls as pieces. */
    if (list.length > 40) {
      const off = new Set();
      for (const c of list) if (c.kind === 1 && c.tris && c.s > 0) for (const n of c.lat) if (n.kind === 0 && n.s === c.s && n.tris && !n.standing) { off.add(c); break; }
      if (off.size) {
        const keep = list.filter(function (c) { return !off.has(c); });
        if (keep.length) { let k = 0; off.forEach(function (c) { leave(S, c, true); if (k++ < (PHONE ? 6 : 24)) queueShatter(S, c, { x: 0, y: -1, z: 0 }, 0.4); else work.push(function () { hideChunk(S, c); }); }); list = keep; }
      }
    }
    for (const c of list) c.mark = id;
    const comps = [];
    const st = [];
    for (const c of list) {
      if (c.mark !== id) continue;
      const comp = [];
      st.length = 0; st.push(c); c.mark = -id;
      while (st.length) {
        const a = st.pop(); comp.push(a);
        for (const n of a.below) if (n.mark === id) { n.mark = -id; st.push(n); }
        for (const n of a.above) if (n.mark === id) { n.mark = -id; st.push(n); }
        for (const n of a.lat) if (n.mark === id) { n.mark = -id; st.push(n); }
      }
      comps.push(comp);
    }
    comps.sort(function (a, b) { return b.length - a.length; });
    const wound = list.length > 40 && !tipped ? leanOf(S, list) : null;
    S._bulk = list.length > 40;
    for (const c of list) { if (c.standing) markGone(S, c); S.surgQ.push(c); }
    S._bulk = false;
    if (list.length > 40) { let a = 1e9, b = -1e9, y = 1e9, t = -1e9, p = 1e9, q = -1e9; for (const c of list) { a = Math.min(a, c.x0); b = Math.max(b, c.x1); p = Math.min(p, c.z0); q = Math.max(q, c.z1); y = Math.min(y, ylo(S, c.s)); t = Math.max(t, yhi(S, c.s)); } roomsGone(S, a, b, y, t, p, q); }
    for (const comp of comps) {
      S.stats.detached += comp.length;
      // a lone empty cell (air, a room with nothing in it) has nothing to show
      let real = 0;
      for (const c of comp) if (c.tris > 0) real++;
      if (!real) continue;
      if (awake() >= BODY_CAP && real <= 2) { for (const c of comp) if (c.tris) queueShatter(S, c, null, 0.6); continue; }
      const B = makeBody(S, comp, null);
      if (B && tipped) B.tip = true;
      if (B && wound && B.parts.length > 2) { B.lean = wound; B.w.x += wound.z * 0.05; B.w.z -= wound.x * 0.05; }
      // no room in the budget even after the calmest settled: it goes as
      // pieces of itself (never as nothing)
      if (!B) for (const c of comp) { if (c.tris) queueShatter(S, c, null, 0.6); else hideChunk(S, c); }
    }
    if (S.stats.firstFall < 0) S.stats.firstFall = nowT - S.stats.born;
  }

  /* It goes over to the side it was hurt on: the way from the house's middle to what is missing under it. */
  function leanOf(S, list) {
    let s0 = 1e9; for (const c of list) if (c.s < s0) s0 = c.s;
    let x = 0, z = 0, n = 0;
    for (let s = Math.max(0, s0 - 2); s <= s0; s++) for (const c of S.levels[s]) if (!c.standing && c.tris) { x += c.cx; z += c.cz; n++; }
    if (!n) return null;
    x /= n; z /= n; const l = Math.hypot(x, z); if (l < Math.min(S.w, S.d) * 0.03) return null;
    return new THREE.Vector3(x / l, 0, z / l).applyQuaternion(S.q);
  }

  /* ---- breaking a chunk where it stands ----------------------------------- */
  function crush(S, c) {
    if (!c.standing) return;
    S.stats.crushed++; stats.crushed++;
    leave(S, c, true);
    if (c.tris) queueShatter(S, c, { x: 0, y: -1, z: 0 }, 0.5); else hideChunk(S, c);
  }
  function blast(S, c, dir, power) {
    if (!c.standing) return;
    S.stats.blasted++; stats.blasted++;
    leave(S, c, true);
    if (c.tris) queueShatter(S, c, dir, power, true); else hideChunk(S, c);
  }
  function queueShatter(S, c, dir, power, first) {
    // cheap: the backlog is long (a whole storey crushed at once): the chunk
    // goes the way a crushed storey mostly does, as dust and grit
    const job = function (cheap) {
      if (S.disposed || c.hidden) return;
      hideChunk(S, c);
      if (cheap && !c.impactCore) { pulverise(S, c); return; }
      shatterStanding(S, c, dir, power);
    };
    // a blast's own chunks go at the head of the queue: they are what the
    // player is looking at the moment the charge goes off
    if (first) work.unshift(job); else work.push(job);
  }
  function pulverise(S, c) {
    const w = new THREE.Vector3(c.cx, c.cy, c.cz).applyMatrix4(S.L);
    if (S.direct) {
      try {
        if (CBZ.debris && CBZ.debris.dust) CBZ.debris.dust(w.x, w.y, w.z, { color: dustCol(S), power: 0.5, radius: 1.0 });
        else dustAt(S, c, 0.4);
      } catch (e) {}
      return;
    }
    try {
      if (CBZ.debris && CBZ.debris.chips) CBZ.debris.chips(w.x, w.y, w.z, { color: S.D.wall, count: 8, power: 1, dust: true });
      else dustAt(S, c, 0.8);
    } catch (e) {}
  }
  // the chunk's own geometry handed to CBZ.debris as pieces of itself
  /* A WALL BREAKS AS A WALL. The drawn building is skins: an outside face, a
     lining, trim boards, and the sections the cut closed them with. Broken as
     they were drawn they came down as sheets of wallpaper and hollow frames
     of brick. A piece's solids are known: the piers, sills and lintels the
     world has boxes for, and its floor plate. Those are what is broken now,
     each through its whole thickness, wearing the face it had; the trim and
     the glass go as bits, what stood on the floor as itself. */
  function solidBoxes(S, c) {
    const out = [];
    if (!CBZ.debris || !CBZ.debris.shatterBox) return null;
    if (askew(S)) {
      if (c.kind === 1 && !c.rg) return out;
      const m = c.kind ? S.slabM || (S.slabM = slabMat(S)) : wallMat(S, c);
      return localBoxes(S, c).map(function (b) { return turnSolid(b, m); }).sort(function (a, b) { return vol6(b) - vol6(a); }).slice(0, PHONE ? 3 : 6);
    }
    if (c.kind === 1) {
      if (c.s === 0 || !c.rg) return out;
      const m = S.slabM || (S.slabM = slabMat(S)), a = new THREE.Vector3(c.x0, c.s * S.FH - SL, c.z0).applyMatrix4(S.L), b = new THREE.Vector3(c.x1, c.s * S.FH, c.z1).applyMatrix4(S.L);
      out.push({ minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: a.y, maxY: b.y, minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), mat: m });
      return out;
    }
    const l0 = S.gy + ylo(S, c.s), l1 = S.gy + yhi(S, c.s);
    for (const oc of c.origCols || []) {
      const ref = oc.ref, mt = ref && (Array.isArray(ref.material) ? ref.material[0] : ref.material);
      if (!mt || isGlass(mt) || ref.isGlassRef) continue;
      const r = clipToChunk(S, c, oc.minX, oc.maxX, oc.minZ, oc.maxZ);
      if (!r) continue;
      const y0 = Math.max(l0, oc.y0 != null ? oc.y0 : l0), y1 = Math.min(l1, oc.y1 != null ? oc.y1 : l1), thin = Math.min(r.maxX - r.minX, r.maxZ - r.minZ);
      if (y1 - y0 < 0.12 || thin < 0.1 || thin > 0.95) continue;
      let sk = mt;
      if (S.b && CBZ.cityIsShellMat && CBZ.cityIsShellMat(S.b, mt)) { try { sk = CBZ.citySkin(S.b, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2) || mt; } catch (e) {} }
      out.push({ minX: r.minX, maxX: r.maxX, minY: y0, maxY: y1, minZ: r.minZ, maxZ: r.maxZ, mat: sk });
    }
    // (the same wall twice over, a course inside a pier: the bigger one has it)
    out.sort(function (a, b) { return vol6(b) - vol6(a); });
    return out.filter(function (a, i) { for (let k = 0; k < i; k++) { const b = out[k]; if (a.minX > b.minX - 0.1 && a.maxX < b.maxX + 0.1 && a.minY > b.minY - 0.1 && a.maxY < b.maxY + 0.1 && a.minZ > b.minZ - 0.1 && a.maxZ < b.maxZ + 0.1) return false; } return true; }).slice(0, PHONE ? 3 : 6);
  }
  function turnSolid(b, m) { return { minX: b[0], maxX: b[1], minY: b[2], maxY: b[3], minZ: b[4], maxZ: b[5], mat: m, turned: true }; }      // (in the building's frame)
  // the face a wall piece wears
  function wallMat(S, c) {
    if (c.wm) return c.wm;
    let m = null;
    for (const oc of c.origCols || []) { const r = oc.ref, q = r && (Array.isArray(r.material) ? r.material[0] : r.material); if (q && !isGlass(q) && !r.isGlassRef) { m = q; break; } }
    if (S.b && CBZ.citySkin && (!m || CBZ.cityIsShellMat && CBZ.cityIsShellMat(S.b, m))) {
      // (the skin is asked for by the place on the plan before the house was turned)
      try { m = CBZ.citySkin(S.b, S.ox + (c.f < 2 ? c.cx : facePlane(S, c.f)), S.oz + (c.f < 2 ? facePlane(S, c.f) : c.cz)) || m; } catch (e) {}
    }
    if (!m) { try { const q = C.materialsOf(S.b); m = q && q.wall; } catch (e) {} }
    return (c.wm = m || S.coreMat);
  }
  // a turned solid, as geometry with its courses in metres
  function solidGeo(b) {
    const g = new THREE.BoxGeometry(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, t = b.mat && b.mat.userData && b.mat.userData.tile || { u: 1.6, v: 0.8 };
    g.translate((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = Math.abs(N.getX(i)) > 0.5, ny = Math.abs(N.getY(i)) > 0.5; U.setXY(i, (nx ? z : x) / t.u, (ny ? z : y) / t.v); }
    return g;
  }
  function vol6(b) { return (b.maxX - b.minX) * (b.maxY - b.minY) * (b.maxZ - b.minZ); }
  function slabMat(S) { try { const m = C.materialsOf(S.b); if (m && m.slab) return m.slab; } catch (e) {} return S.slabCapMat || S.coreMat; }
  // solids, in a budget shared by volume; false: nothing was made
  function breakSolids(S, L, at, dir, power, vel, mass, first) {
    const D = CBZ.debris, st = D.stats ? D.stats() : null, room = st ? Math.max(first ? 8 : 0, st.caps.live - st.live) : 0;
    if (!CBZ.CONFIG.COLLAPSE_FRAGMENTS || room <= 4) return false;
    if (!first) { L = small(L); const cap = PHONE ? 5 : 10; if (L.length > cap) { for (let i = L.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, t = L[i]; L[i] = L[j]; L[j] = t; } L.length = cap; } crumbs(S, L[0].mat, at, vel, PHONE ? 4 : 12); }
    let V = 0;
    for (const b of L) V += vol6(b);
    const n = Math.max(L.length, Math.min(room - 2, PHONE ? 7 : 14, Math.round((first ? 6 : 2) + mass * 1.1 * S.m.frag)));
    for (const b of L) {
      try {
        const o = { at: at, dir: dir || null, power: Math.max(0.4, Math.min(2.2, power || 0.6)), speed: 2.2 * S.m.spread, velocity: vel || null,
          kind: RUBBLE_KIND[b.kind || S.material] || undefined, maxPieces: Math.max(leastOf(b), Math.round(n * vol6(b) / V)), owner: S.key, solid: true, maxUp: PIECE_UP, maxSpin: PIECE_SPIN, snap: false,
          size: Math.min(2.2, Math.max(0.45, 0.8 * S.m.fragSize)), dust: 0.9 * S.m.dust };
        let q;
        if (b.turned) { const g = solidGeo(b); q = D.shatter({ geometry: g, matrixWorld: S.L, material: b.mat }, o); g.dispose(); }
        else q = D.shatterBox(b, b.mat, o);
        if (q) { S.stats.pieces += q.pieces; stats.pieces += q.pieces; }
      } catch (e) {}
    }
    stats.shattered++;
    return true;
  }
  /* THE SAME FOR WHAT FALLS. A block of storeys that breaks up was cut as it
     was drawn: forty metres of mullion came down as one needle and stood on
     its end, a roof as a paper hat. Its walls and slabs are broken from
     their solids, at the pose it has (M: building frame -> world); its
     mullions, tiles and glass are bits. */
  function breakAt(S, list, M, at, vel, mass) {
    const D = CBZ.debris;
    if (!D || !D.shatter || !CBZ.CONFIG.COLLAPSE_FRAGMENTS || S.disposed) return false;
    const st = D.stats ? D.stats() : null, room = st ? st.caps.live - st.live : 20;
    let L = [], glass = 0, trim = null;
    for (const c of list) {
      const m = c.kind ? S.slabM || (S.slabM = slabMat(S)) : wallMat(S, c);
      for (const b of localBoxes(S, c)) { const t = turnSolid(b, m); t.slab = c.kind === 1; L.push(t); }
      if (c.kind === 0) glass += c.glA;
      if (!trim && c.rg) for (let k = 0; k < c.rg.length; k += 3) { const q = S.meshes[c.rg[k]] && S.meshes[c.rg[k]].material; if (q && q !== S.coreMat && q !== S.slabCapMat && q !== _sootMat && !isGlass(q) && q !== m) { trim = q; break; } }
    }
    try {
      if (glass > 0.1) D.chips(at.x, at.y, at.z, { kind: "glass", count: PHONE ? 4 : 10, power: 0.9, dust: false });
      if (trim) D.chips(at.x, at.y, at.z, { material: trim, count: PHONE ? 3 : 8, power: 0.9, dust: false, size: 0.25 });
    } catch (e) {}
    if (!L.length) return true;
    if (room <= 3) return false;
    // its walls first (what the house is known by), then its floors; nothing longer than a man can walk round
    L = small(L);
    L.sort(function (a, b) { return vol6(b) * (b.slab ? 0.35 : 1) - vol6(a) * (a.slab ? 0.35 : 1); });
    const n = Math.max(2, Math.min(room - 2, PHONE ? 6 : 14, Math.round(2 + mass * 0.8 * S.m.frag)));
    if (L.length > n) L = L.slice(0, Math.max(2, Math.min(n, Math.floor(room / 3))));
    crumbs(S, L[0].mat, at, vel, PHONE ? 4 : 12);
    let V = 0; for (const b of L) V += vol6(b);
    for (const b of L) {
      const g = solidGeo(b);
      try {
        const q = D.shatter({ geometry: g, matrixWorld: M, material: b.mat }, { at: at, power: 0.5, speed: 2.2 * S.m.spread, velocity: vel || null, kind: RUBBLE_KIND[S.material],
          maxPieces: Math.max(leastOf(b), Math.round(n * vol6(b) / V)), owner: S.key, solid: true, maxUp: PIECE_UP, maxSpin: PIECE_SPIN, snap: false, size: Math.min(2.2, Math.max(0.5, 0.9 * S.m.fragSize)), dust: 0.9 * S.m.dust });
        if (q) { S.stats.pieces += q.pieces; stats.pieces += q.pieces; }
      } catch (e) {}
      g.dispose();
    }
    stats.shattered++;
    return true;
  }
  /* A floor bay is five metres square. Broken in two or three it stood about
     the ruin as doors do, on end, bigger than anything a house is made of. */
  // (a share of one piece left the thing whole: clean blocks with the masonry drawn round them lay in a row on the pavement)
  function leastOf(b) { const v = vol6(b); return v < 0.12 ? 1 : v < 0.5 || PHONE ? 2 : 3; }
  function small(L) {
    const out = [];
    for (const b of L) {
      const ex = b.maxX - b.minX, ey = b.maxY - b.minY, ez = b.maxZ - b.minZ, nx = Math.min(4, Math.ceil(ex / 2)), ny = Math.min(3, Math.ceil(ey / 1.8)), nz = Math.min(4, Math.ceil(ez / 2));
      if (nx * ny * nz < 2) { out.push(b); continue; }
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) for (let k = 0; k < ny; k++) out.push(Object.assign({}, b, { minX: b.minX + ex * i / nx, maxX: b.minX + ex * (i + 1) / nx, minY: b.minY + ey * k / ny, maxY: b.minY + ey * (k + 1) / ny, minZ: b.minZ + ez * j / nz, maxZ: b.minZ + ez * (j + 1) / nz }));
    }
    return out;
  }
  // the rest of a bay, as stones and flakes of itself on the ground
  function crumbs(S, m, at, vel, n) {
    if (PHONE && S.ns > 6) return;      // (a tower has enough of its own)
    try {
      CBZ.debris.chips(at.x, at.y, at.z, { material: m, count: n, power: 0.8, dust: false, size: 0.34, speed: 2.2, owner: S.key });
      CBZ.debris.chips(at.x, at.y, at.z, { material: S.coreMat, count: Math.ceil(n * 0.6), power: 0.7, dust: false, size: 0.24, owner: S.key });
    } catch (e) {}
  }
  function poseOf(pos, q, com) { return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-com.x, -com.y, -com.z)); }
  // the furniture on a floor piece, without the floor and the ceiling under and over it
  function looseOn(S, c, meshes) {
    const y0 = c.s * S.FH + 0.04, out = [];
    for (const ms of meshes) {
      const P = ms.geometry.attributes.position.array;
      let n = 0;
      for (let i = 0; i < P.length; i += 9) {
        const big = Math.max(Math.abs(P[i] - P[i + 3]) + Math.abs(P[i + 2] - P[i + 5]), Math.abs(P[i] - P[i + 6]) + Math.abs(P[i + 2] - P[i + 8])) > 2.6;
        if (big || Math.max(P[i + 1], P[i + 4], P[i + 7]) < y0) { for (let j = 0; j < 9; j++) P[i + j] = P[i + (j % 3)]; } else n++;
      }
      if (n && ms.material !== S.slabCapMat && ms.material !== S.coreMat) { compactTris(ms.geometry); out.push(ms); } else ms.geometry.dispose();
    }
    return out;
  }
  function compactTris(g) {                      // drop the triangles that are a point
    const A = g.attributes, P = A.position.array, keep = [];
    for (let i = 0; i < P.length; i += 9) if (P[i] !== P[i + 3] || P[i + 1] !== P[i + 4] || P[i + 2] !== P[i + 5] || P[i] !== P[i + 6] || P[i + 1] !== P[i + 7] || P[i + 2] !== P[i + 8]) keep.push(i / 3);
    if (keep.length * 9 === P.length) return;
    for (const k in A) {
      const a = A[k], z = a.itemSize, B = new a.array.constructor(keep.length * 3 * z);
      for (let q = 0; q < keep.length; q++) for (let j = 0; j < 3 * z; j++) B[q * 3 * z + j] = a.array[keep[q] * z + j];
      g.setAttribute(k, new THREE.BufferAttribute(B, z, a.normalized));
    }
  }
  function shatterStanding(S, c, dir, power) {
    const off = { x: 0, y: 0, z: 0 };
    const at = new THREE.Vector3(c.cx, c.cy, c.cz).applyMatrix4(S.L);
    const L = solidBoxes(S, c);
    if (L && L.length && breakSolids(S, L, at, dir, power, null, c.mass, c.impactCore)) {
      if (c.kind === 0) {
        try {
          if (c.glA > 0.1) CBZ.debris.chips(at.x, at.y, at.z, { kind: "glass", count: PHONE ? 4 : 12, power: power, dir: dir, dust: false });
          let tm = null; for (let k = 0; c.rg && k < c.rg.length; k += 3) { const m = S.meshes[c.rg[k]] && S.meshes[c.rg[k]].material; if (m && m !== S.coreMat && m !== _sootMat && !isGlass(m) && m !== L[0].mat) { tm = m; break; } }
          if (tm) CBZ.debris.chips(at.x, at.y, at.z, { material: tm, count: PHONE ? 3 : 9, power: power, dir: dir, dust: false, size: 0.22 });
        } catch (e) {}
      } else if (c.s === S.ns) {
        // (what lay on the roof: its covering, as bits)
        let m = null, n = 0; for (let k = 0; c.rg && k < c.rg.length; k += 3) { const q = S.meshes[c.rg[k]]; if (q && q.material !== S.slabCapMat && q.material !== S.coreMat && c.rg[k + 2] > n) { n = c.rg[k + 2]; m = q.material; } }
        if (m) { try { CBZ.debris.chips(at.x, at.y, at.z, { material: m, count: PHONE ? 6 : 18, power: power, dir: dir, dust: false, size: 0.3 }); } catch (e) {} }
      } else if (c.vtris !== c.tris || c.tris > 30) {
        const ms = looseOn(S, c, geoOf(S, [c], off));
        if (ms.length) shatterMeshes(S, ms, S.L, at, dir, power, null, 0.8, null, false);
      }
      return;
    }
    shatterMeshes(S, geoOf(S, [c], off), S.L, at, dir, power, null, c.mass, null, c.impactCore);
  }
  const _wm = HAS3 ? new THREE.Matrix4() : null;
  function shatterMeshes(S, meshes, M, at, dir, power, vel, mass, holder, impactCore) {
    if (!meshes.length) return;
    const D = CBZ.debris;
    const st = D && D.stats ? D.stats() : null;
    // Allow the closest struck cell to use the debris pool's normal
    // recycling policy even when glass and street props filled it first.
    const room = st ? Math.max(impactCore ? 6 : 0, st.caps.live - st.live) : 0;
    if (D && CBZ.CONFIG.COLLAPSE_FRAGMENTS && room > 4) {
      const g = holder || new THREE.Group();
      g.matrixAutoUpdate = false; g.matrix.copy(M);
      if (!holder) for (const ms of meshes) g.add(ms);
      g.updateMatrixWorld(true);
      // (pieces cost the cut linearly: a bay-sized chunk reads as broken in ten)
      const n = Math.max(3, Math.min(Math.min(room - 2, PHONE ? 6 : 10), Math.round((impactCore ? 7 : 2) + (mass || 2) * 1.1 * S.m.frag)));
      let r = null;
      try {
        r = D.shatter(g, {
          at: at, dir: dir || null, power: Math.max(0.4, Math.min(2.2, power || 0.6)),
          speed: 2.2 * S.m.spread, velocity: vel || null, maxPieces: n, owner: S.key, solid: true,
          // a storey breaking up is thrown out and down, never up into the sky
          maxUp: PIECE_UP, maxSpin: PIECE_SPIN,
          // a cut chunk is a piece of a building, not a pole: no stump of a
          // mullion or a post is left standing where the storey was
          snap: false,
          size: Math.min(2.2, Math.max(0.45, 0.8 * S.m.fragSize)), dust: 0.9 * S.m.dust,
        });
      } catch (e) { r = null; }
      if (r) { S.stats.pieces += r.pieces; stats.pieces += r.pieces; }
      stats.shattered++;
    } else if (S.direct && D && D.dust) {
      D.dust(at.x, at.y, at.z, { color: dustCol(S), power: 0.55, radius: 1 });
    } else if (D && D.chips) {
      // over the budget: the chunk is pulverised (the dust it would have made, and grit)
      try { D.chips(at.x, at.y, at.z, { color: S.D.wall, count: 10, power: 1.2, dust: true }); } catch (e) {}
    }
    for (const ms of meshes) ms.geometry.dispose();
  }
  function dustAt(S, c, power) {
    const w = new THREE.Vector3(c.cx, c.cy, c.cz).applyMatrix4(S.L);
    try {
      if (CBZ.cityDustKick) CBZ.cityDustKick(w.x, w.y, w.z, power * S.m.dust, dustCol(S));
      else if (CBZ.debris && CBZ.debris.dust) CBZ.debris.dust(w.x, w.y, w.z, { color: dustCol(S), power: power, radius: 1.5 });
    } catch (e) {}
  }
  function dustCol(S) { return mix(S.D.wall, 0xa79d8f, 0.82); }        // (whatever the wall was painted, its inside is lime, sand and cement)

  /* ============================================================
     4b. THE HOLE — what a small charge, or a machine, does to one wall.

     A chunk is a bay: too big a bite for a tank shell. A bay used to be all
     there was to lose, so one shell took a wall panel out along two ruled
     lines and the brickwork over it followed, up to the roof. Now the wall
     is PIERCED: a ragged star (a crater with cracks running from it) is cut
     out of the standing geometry itself, through whatever pieces it lies
     across, at the point and along the axis of the hit. What was in it flies
     as pieces of that wall; the broken edge shows the wall's section all the
     way round it (and its reinforcement, if it has any); the boxes the world
     knows the wall by are cut round it, so a round, a look or a man passes
     where it is open. The piece keeps the integrity of the wall it has left,
     and the load path does the rest: a pier half gone gives way a moment
     later, and brickwork over it corbels (loads(): the arch).

     H = { ax, sg     the axis pierced (0 x, 1 y, 2 z) and the side it came from
           u, v       the centre in the plane (ax 0: z,y; 1: x,z; 2: x,y)
           a[], r[]   the star: ascending angles and their radii
           w0, w1     how deep, building-local, along the axis }
     ============================================================ */
  const HU = [2, 0, 0], HV = [1, 2, 1];
  const HOLE_MAT = { timber: 1.45, adobe: 1.3, brick: 1.25, masonry: 1.25, stone: 1.15, concrete: 0.95, steel: 1.05, glassbox: 1.15 };
  // what a wall comes apart in: how high a course, how long a stone (none: it breaks anyhow)
  const COURSE = { timber: [0.17, 0.42], brick: [0.15, 0.23], masonry: [0.15, 0.23], stone: [0.2, 0.34] };
  function star(ax, sg, u, v, r, w0, w1, o) {
    o = o || {};
    const n = o.n || Math.max(8, Math.min(13, Math.round(8 + r * 3)));
    const A = [], R = [], a0 = rnd() * 6.2832;
    /* A WALL OF COURSES BREAKS ALONG THEM: the outline goes in steps, a course
       up, half a brick or a brick in, never a circle's chord. (Each row ends
       no farther out than the one nearer the middle: every ray crosses once.) */
    if (o.course) {
      const h = o.course[0], w = o.course[1], P = [], rows = Math.max(3, Math.round(r / h)), side = function (sx, up) {
        const L = []; let last = 1e9; for (let i = 0; i < rows; i++) { const y = (i + 0.5) * h / (r * 1.04), x = Math.min(last, Math.max(w * 0.5, Math.round(r * Math.sqrt(Math.max(0.02, 1 - y * y)) * (0.8 + rnd() * 0.38) / w * 2) * w / 2 + (rnd() - 0.5) * w * 0.22)); L.push([sx * x, up * i * h, up * (i + 1) * h]); last = x; } return L; };
      const Q = [side(1, 1), side(-1, 1), side(-1, -1), side(1, -1)], o0 = (rnd() - 0.5) * h * 0.4;
      for (let q = 0; q < 4; q++) { const L = Q[q], out = []; for (const e of L) out.push([e[0], e[1]], [e[0], e[2]]); if (q & 1) out.reverse(); for (const p of out) P.push(p); }
      let pa = -1e9; for (const p of P) { let a = Math.atan2(p[1] + o0 * 0, p[0]); while (a < pa - 1e-6) a += 6.283185; if (a > pa + 1e-4 && (!A.length || a < A[0] + 6.283)) { A.push(a); R.push(Math.hypot(p[0], p[1])); pa = a; } }
    } else
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + (rnd() - 0.5) * 0.55) / n * 6.2832;
      let q = r * (o.wild ? 1 - o.wild + rnd() * o.wild * 1.6 : 0.74 + rnd() * 0.42);
      if (o.rect) {                                       // the hull's outline, broken
        const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
        q = Math.min(c > 1e-3 ? o.rect[0] / c : 1e9, s > 1e-3 ? o.rect[1] / s : 1e9) * (1 + rnd() * 0.16);
      }
      A.push(a); R.push(q);
    }
    // cracks: a few hair-thin points of the star, running on into the wall
    const m = [];
    for (let i = 0; i < A.length; i++) {
      m.push([A[i], R[i]]);
      if (o.cracks && rnd() < o.cracks / n) {
        const b = i + 1 < n ? A[i + 1] : A[0] + 6.2832, mid = A[i] + (b - A[i]) * (0.35 + rnd() * 0.3), q = Math.min(R[i], R[(i + 1) % n]) * 0.98, e = Math.min(0.12, 0.035 / q);
        m.push([mid - e, q], [mid, q + r * (0.7 + rnd() * 1.5)], [mid + e, q]);
      }
    }
    return finishH({ ax: ax, sg: sg, u: u, v: v, w0: w0, w1: w1, a: m.map(function (p) { return p[0]; }), rr: m.map(function (p) { return p[1]; }), r: r, x: null, y: null, max: 0 }, u, v);
  }
  function finishH(H, u, v) {
    H.x = H.a.map(function (a, i) { return Math.cos(a) * H.rr[i]; }); H.y = H.a.map(function (a, i) { return Math.sin(a) * H.rr[i]; });
    H.u0 = u + Math.min.apply(null, H.x); H.u1 = u + Math.max.apply(null, H.x); H.v0 = v + Math.min.apply(null, H.y); H.v1 = v + Math.max.apply(null, H.y);
    // the circle every chord lies outside of, and the one no point passes
    H.inn = Infinity; H.out = Math.max.apply(null, H.rr);
    for (let i = 0; i < H.x.length; i++) { const j = (i + 1) % H.x.length, ex = H.x[j] - H.x[i], ey = H.y[j] - H.y[i]; H.inn = Math.min(H.inn, Math.abs(H.x[i] * H.y[j] - H.x[j] * H.y[i]) / (Math.hypot(ex, ey) || 1)); }
    return H;
  }
  // a convex polygon cut by the line a·P[U] + b·P[V] + c = 0: [under it, over it]
  const _cd = new Float64Array(24), CUT_LO = [null, null], CUT_HI = [null, null];
  function cutPoly(P, U, V, a, b, c) {
    const n = P.length;
    let pos = 0, neg = 0;
    for (let i = 0; i < n; i++) { const p = P[i], q = a * p[U] + b * p[V] + c; _cd[i] = q; if (q > 1e-6) pos++; else if (q < -1e-6) neg++; }
    if (!neg) { CUT_HI[1] = P; return CUT_HI; }
    if (!pos) { CUT_LO[0] = P; return CUT_LO; }
    const lo = [], hi = [];
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0, p = P[i], q = P[j], da = _cd[i], db = _cd[j];
      if (da <= 1e-6) lo.push(p);
      if (da >= -1e-6) hi.push(p);
      if ((da > 1e-6 && db < -1e-6) || (da < -1e-6 && db > 1e-6)) { const v = lerpV(p, q, da / (da - db)); lo.push(v); hi.push(v); }
    }
    return [lo.length >= 3 ? lo : null, hi.length >= 3 ? hi : null];
  }
  // one triangle against the star: keep[] and gone[] polygons, seg(p, q, wedge) for each piece of broken edge
  function starCut(H, P, keep, gone, seg) {
    const U = HU[H.ax], V = HV[H.ax], ax = H.ax, hu = H.u, hv = H.v;
    // all of it well inside (most of a wall's bricks), or past every point of the star
    let far = 0, u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, dep = true;
    for (const p of P) {
      const u = p[U] - hu, v = p[V] - hv, q = u * u + v * v;
      if (q > far) far = q; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
      if (p[ax] < H.w0 || p[ax] > H.w1) dep = false;
    }
    if (dep && far < H.inn * H.inn) { gone.push(P); return; }
    const gu = Math.max(u0, 0, -u1), gv = Math.max(v0, 0, -v1);
    if (gu * gu + gv * gv > H.out * H.out) { keep.push(P); return; }
    let Q = P;
    if (!dep) {
      let c = cutPoly(Q, ax, ax, 1, 0, -H.w0);
      if (c[0]) keep.push(c[0]); if (!c[1]) return;
      c = cutPoly(c[1], ax, ax, -1, 0, H.w1);
      if (c[0]) keep.push(c[0]); if (!c[1]) return;
      Q = c[1];
    }
    const n = H.a.length, outs = [];
    let hit = false, g0 = -1e9, g1 = 1e9;
    // (which way it lies, seen from the middle: a moulding's face is asked of the two or three rays it is on)
    if (n > 13 && !(u0 < 0 && u1 > 0 && v0 < 0 && v1 > 0)) {
      const m = Math.atan2((v0 + v1) / 2, (u0 + u1) / 2); g0 = 1e9; g1 = -1e9;
      for (const q of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) { let d = Math.atan2(q[1], q[0]) - m; if (d > Math.PI) d -= 6.283185; else if (d < -Math.PI) d += 6.283185; if (d < g0) g0 = d; if (d > g1) g1 = d; }
      g0 += m - 1e-3; g1 += m + 1e-3;
    }
    for (let i = 0; i < n; i++) {
      if (g0 > -1e8) { const a = H.a[i], b = i + 1 < n ? H.a[i + 1] : H.a[0] + 6.283185, w = Math.round(((g0 + g1) / 2 - (a + b) / 2) / 6.283185) * 6.283185; if (b + w < g0 || a + w > g1) continue; }
      const j = i + 1 < n ? i + 1 : 0, x0 = H.x[i], y0 = H.y[i], x1 = H.x[j], y1 = H.y[j];
      let W = cutPoly(Q, U, V, -y0, x0, y0 * hu - x0 * hv)[1];
      if (!W) continue;
      W = cutPoly(W, U, V, y1, -x1, x1 * hv - y1 * hu)[1];
      if (!W) continue;
      const ex = x1 - x0, ey = y1 - y0, s = cutPoly(W, U, V, -ey, ex, ey * (hu + x0) - ex * (hv + y0));    // left of the chord: inside
      const s0 = s[0], s1 = s[1];
      if (s0) outs.push(s0);
      if (s1) {
        hit = true; gone.push(s1);
        if (s0 && seg) {
          let a = null, b = null, l = 1e-3;
          const el = Math.hypot(ex, ey) || 1, E = [];
          for (const p of s1) if (Math.abs(ex * (p[V] - hv - y0) - ey * (p[U] - hu - x0)) < 2e-4 * el) E.push(p);
          for (let k = 0; k < E.length; k++) for (let m = k + 1; m < E.length; m++) { const d = Math.hypot(E[k][U] - E[m][U], E[k][V] - E[m][V]); if (d > l) { l = d; a = E[k]; b = E[m]; } }
          if (a) seg(a, b, i);
        }
      }
    }
    if (!hit) { keep.length = 0; gone.length = 0; keep.push(P); return; }
    for (const o of outs) keep.push(o);
  }
  function putTri(B, a, b, c) {
    B.need(ST * 3);
    for (const v of [a, b, c]) { const A = B.a, o = B.n; for (let k = 0; k < ST; k++) A[o + k] = v[k]; B.n += ST; }
  }
  function putPoly(B, Q) { for (let i = 1; i + 1 < Q.length; i++) putTri(B, Q[0], Q[i], Q[i + 1]); }
  /* A piece's new triangles (a hole's edges and fragments) go into ONE patch
     mesh per material, with room for the next hole's: a building shot full
     of holes costs its material count in draws, not its hole count. */
  function patchPut(S, c, mt, B) {
    const n = B.n / ST;
    if (!n) return;
    const pt = S.patch || (S.patch = new Map());
    let q = pt.get(mt);
    if (!q || q.used + n > q.cap) {
      const cap = Math.max(PHONE ? 600 : 1500, n * 2), g = new THREE.BufferGeometry(), vc = !!mt.vertexColors;
      const pa = new THREE.BufferAttribute(new Float32Array(cap * 3), 3); pa.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("position", pa);
      g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(cap * 3), 3, true));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(cap * 2), 2));
      if (vc) g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(cap * 3), 3, true));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, S.h / 2, 0), Math.hypot(S.hw + 4, S.hd + 4, S.h / 2 + 8));
      const ms = new THREE.Mesh(g, mt);
      ms.castShadow = !PHONE; ms.receiveShadow = true; glassDraw(ms); if (mt === _sootMat) { ms.castShadow = false; ms.renderOrder = 2; } ms.matrixAutoUpdate = false; ms.name = "collapsePatch";
      S.root.add(ms); ms.updateMatrixWorld(true);
      q = { mi: S.meshes.length, used: 0, cap: cap };
      S.meshes.push(ms); S.pristine.push(new Float32Array(cap * 3)); pt.set(mt, q);
      S.bytes = (S.bytes || 0) + cap * 40;
    }
    const mesh = S.meshes[q.mi], At = mesh.geometry.attributes, P = At.position.array, N = At.normal.array, U = At.uv.array, C0 = At.color ? At.color.array : null, PR = S.pristine[q.mi], A = B.a;
    for (let v = 0; v < n; v++) {
      const s = v * ST, o = q.used + v;
      P[o * 3] = PR[o * 3] = A[s]; P[o * 3 + 1] = PR[o * 3 + 1] = A[s + 1]; P[o * 3 + 2] = PR[o * 3 + 2] = A[s + 2];
      packNrmI8(A[s + 3], N, o * 3); packNrmI8(A[s + 4], N, o * 3 + 1); packNrmI8(A[s + 5], N, o * 3 + 2);
      U[o * 2] = A[s + 6]; U[o * 2 + 1] = A[s + 7];
      if (C0) { packColU8(A[s + 8], C0, o * 3); packColU8(A[s + 9], C0, o * 3 + 1); packColU8(A[s + 10], C0, o * 3 + 2); }
    }
    (c.rg || (c.rg = [])).push(q.mi, q.used, n);
    q.used += n;
    for (const k in At) At[k].needsUpdate = true;
  }
  // what a piece still draws from the building's own merged meshes (LIVE)
  // becomes its own, so it can be cut
  function ownTris(S, c) {
    if (c.sp) { queueSpans(S, c); flushSpans(S); }
    if (c.liveInst) ownInst(S, c);
    if (!c.lr) return;
    const M = new Map();
    liveTris(S, c, M); hideLive(S, c); c.lr = null; c.ltris = 0;
    M.forEach(function (B, mt) { patchPut(S, c, mt, B); });
  }
  function ownInst(S, c) {
    const L = [], rest = [];
    for (const it of c.liveInst) (it.e && !it.gone ? L : rest).push(it);
    if (!L.length) return;
    c.liveInst = rest.length ? rest : null;
    for (const ms of liveMeshes(S, L.map(function (it) { return { geo: it.im.geometry, mat: it.mat, M: new THREE.Matrix4().fromArray(it.m), col: null }; }), { x: 0, y: 0, z: 0 })) {
      const A = ms.geometry.attributes, n = A.position.count, B = new Buf(); B.need(n * ST);
      for (let i = 0; i < n; i++) { const o = B.n, a = B.a; a[o] = A.position.getX(i); a[o + 1] = A.position.getY(i); a[o + 2] = A.position.getZ(i); a[o + 3] = A.normal.getX(i); a[o + 4] = A.normal.getY(i); a[o + 5] = A.normal.getZ(i); a[o + 6] = A.uv.getX(i); a[o + 7] = A.uv.getY(i); a[o + 8] = A.color ? A.color.getX(i) : 1; a[o + 9] = A.color ? A.color.getY(i) : 1; a[o + 10] = A.color ? A.color.getZ(i) : 1; B.n += ST; }
      patchPut(S, c, ms.material, B); ms.geometry.dispose();
    }
    for (const it of L) { it.gone = true; it.e._hidden = true; it.im.instanceMatrix.array.fill(0, it.i * 16, it.i * 16 + 15); it.im.instanceMatrix.needsUpdate = true; }
  }
  /* Every triangle of a piece that `box` [x0,x1,y0,y1,z0,z1] touches, handed
     to fn(P, mesh material) -> null (leave it) or the polygons that replace it. */
  const _tv = [new Float32Array(ST), new Float32Array(ST), new Float32Array(ST)];
  function eachTri(S, c, box, fn, only) { const g = eachTriG(S, c, box, fn, only); while (!g.next().done); }
  const TRI_STEP = PHONE ? 1500 : 4000, CUT_COST = 60;    // triangles looked at between yields; one touched counts for many
  function* eachTriG(S, c, box, fn, only) {
    const rg = c.rg;
    let w = 0;
    if (!rg) return;
    const more = new Map(), n0 = rg.length, b0 = box[0], b1 = box[1], b2 = box[2], b3 = box[3], b4 = box[4], b5 = box[5];
    for (let k = 0; k < n0; k += 3) {
      const mesh = S.meshes[rg[k]];
      if (!mesh || (only && !only(mesh.material))) continue;
      const At = mesh.geometry.attributes, pp = S.pristine[rg[k]], P = At.position.array, nn = At.normal.array, uu = At.uv.array, cc = At.color ? At.color.array : null;
      const nsA = attrScale(At.normal, nn), csA = cc ? attrScale(At.color, cc) : 1;
      let changed = false;
      for (let s = rg[k + 1], e = s + rg[k + 2]; s + 2 < e; s += 3) {
        const i = s * 3;
        if (++w > TRI_STEP) { w = 0; if (changed) S.dirty.add(mesh); more.forEach(function (B, mt) { patchPut(S, c, mt, B); }); more.clear(); yield; if (S.disposed || c.hidden) return; }
        const ax = pp[i], bx = pp[i + 3], dx = pp[i + 6];
        if ((ax < b0 && bx < b0 && dx < b0) || (ax > b1 && bx > b1 && dx > b1)) continue;
        const ay = pp[i + 1], by = pp[i + 4], dy = pp[i + 7];
        if ((ay < b2 && by < b2 && dy < b2) || (ay > b3 && by > b3 && dy > b3)) continue;
        const az = pp[i + 2], bz = pp[i + 5], dz = pp[i + 8];
        if ((az < b4 && bz < b4 && dz < b4) || (az > b5 && bz > b5 && dz > b5)) continue;
        if (ax === bx && bx === dx && ay === by && by === dy && az === bz && bz === dz) continue;      // cut away before
        for (let j = 0; j < 3; j++) {
          const v = _tv[j], q = s + j;
          v[0] = pp[q * 3]; v[1] = pp[q * 3 + 1]; v[2] = pp[q * 3 + 2]; v[3] = nn[q * 3] * nsA; v[4] = nn[q * 3 + 1] * nsA; v[5] = nn[q * 3 + 2] * nsA;
          v[6] = uu[q * 2]; v[7] = uu[q * 2 + 1];
          if (cc) { v[8] = cc[q * 3] * csA; v[9] = cc[q * 3 + 1] * csA; v[10] = cc[q * 3 + 2] * csA; } else v[8] = v[9] = v[10] = 1;
        }
        w += CUT_COST;
        const K = fn(_tv, mesh.material);
        if (!K) continue;
        changed = true;
        for (const Q of K) { let B = more.get(mesh.material); if (!B) more.set(mesh.material, B = new Buf()); putPoly(B, Q); }
        // (its own place holds nothing any more: one point, where it was)
        for (let j = 0; j < 9; j++) P[i + j] = pp[i + j] = pp[i + (j % 3)];
      }
      if (changed) S.dirty.add(mesh);
    }
    more.forEach(function (B, mt) { patchPut(S, c, mt, B); });
  }
  let _rebar = null;
  /* The pictures and the programs of a first break, before it (core/fxwarm.js) */
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "collapse", order: 42,
    ready: function () { return !!(CBZ.warmStandIn && CBZ.scene); },
    make: function () {
      const W = CBZ.warmStandIn, L = [W(sootM(), "nu"), W(rebarM(), "nu"), W(cardM(), "n")];
      for (const id of ["brick", "concrete", "timber", "stone", "adobe"]) L.push(W(capMat(id, 0x8d8a84, false), "nu"));
      for (const q of [["brick", 0], ["timber", 0]]) L.push(W(bareM({ material: q[0], m: { ductile: 0 } }), "nu"), W(bareM({ material: q[0], m: { ductile: 0 } }), "nu", "i"));
      L.push(W(filmM(), "nu"), W(wireM(), "nu"), W(pipeM(), "nu"));
      return L;
    } });
  function rebarM() { return _rebar || (_rebar = mat(0x4c3428)); }
  function facePlane(S, f) { return f === 0 ? -S.hd : f === 1 ? S.hd : f === 2 ? -S.hw : S.hw; }
  /* pierce: the star out of every standing piece it lies across.
     o.flesh    collect what was in it (-> meshes of it, building-local)
     returns { area (m2 of wall opened), chunks, meshes } */
  function pierce(S, H, o) { const g = pierceG(S, H, o); let r; do r = g.next(); while (!r.done); return r.value; }
  function* pierceG(S, H, o) {
    o = o || {};
    const U = HU[H.ax], V = HV[H.ax], box = [0, 0, 0, 0, 0, 0], fleshM = o.flesh ? new Map() : null;
    box[H.ax * 2] = H.w0; box[H.ax * 2 + 1] = H.w1; box[U * 2] = H.u0; box[U * 2 + 1] = H.u1; box[V * 2] = H.v0; box[V * 2 + 1] = H.v1;
    const list = [];
    if (H.ax !== 1 && !o.one) roomsGone(S, box[0], box[1], box[2] - 0.6, box[3] + 0.6, box[4], box[5]);
    for (let s = levelOf(S, box[2]), e = levelOf(S, box[3]); s <= e; s++) for (const c of S.levels[s]) {
      if (!c.standing || c.hidden || !c.tris || !c.gb || (o.one && c !== o.one)) continue;
      const g = c.gb;
      if (g[1] < box[0] || g[0] > box[1] || g[3] < box[2] || g[2] > box[3] || g[5] < box[4] || g[4] > box[5]) continue;
      if (fineLevel(S, c.s)) list.push(c);
    }
    const res = { area: 0, chunks: [], meshes: null };
    if (o.mark !== false) { (S.marks || (S.marks = [])).push(H); if (S.marks.length > 40) S.marks.shift(); }
    const frame = S.m.ductile >= 0.4 && S.material !== "timber";
    let bars = PHONE ? 3 : 7;
    for (const c of list) {
      ownTris(S, c);
      const cap = new Buf(), steel = new Buf(), segs = [];
      const T = c.kind === 0 ? WT : SLAB_T, wf = c.kind === 0 ? facePlane(S, c.f) : c.s * S.FH;
      const mine = H.ax === 1 ? c.kind === 1 : c.kind === 0 && (c.f < 2) === (H.ax === 2);
      const os = H.ax === 1 ? 1 : OUTN[c.f] ? OUTN[c.f][H.ax] : 0;
      let cutA = 0;
      yield* eachTriG(S, c, box, function (P, mt) {
        const keep = [], gone = [], g = isGlass(mt);
        const face = mine && !g && mt !== S.coreMat && mt !== S.slabCapMat && P[0][3 + H.ax] * os > 0.7 && Math.abs(P[0][H.ax] - wf) < (H.ax === 1 ? 0.12 : 0.16);
        starCut(H, P, keep, gone, face ? function (a, b, i) { segs.push([a.slice(), b.slice(), i]); } : null);
        if (!gone.length) return null;
        for (const Q of gone) {
          if (face) { let A = 0; for (let i = 1; i + 1 < Q.length; i++) A += Math.abs((Q[i][U] - Q[0][U]) * (Q[i + 1][V] - Q[0][V]) - (Q[i + 1][U] - Q[0][U]) * (Q[i][V] - Q[0][V])) / 2; cutA += A; }
          if (fleshM) { let B = fleshM.get(mt); if (!B) fleshM.set(mt, B = new Buf()); putPoly(B, Q); }
        }
        return keep;
      });
      // the broken edge: the wall's section round the hole
      for (const q of segs) {
        const a = q[0], b = q[1], i = q[2], j = (i + 1) % H.a.length, ex = H.x[j] - H.x[i], ey = H.y[j] - H.y[i], l = Math.hypot(ex, ey) || 1;
        const n = [0, 0, 0], dep = [0, 0, 0]; n[U] = -ey / l; n[V] = ex / l; dep[H.ax] = -os * T;
        const pt = function (p, d) { return [p[0] + dep[0] * d, p[1] + dep[1] * d, p[2] + dep[2] * d]; };
        const va = (Math.abs(ex) > Math.abs(ey) ? a[U] : a[V]) / CAP_TILE, vb = (Math.abs(ex) > Math.abs(ey) ? b[U] : b[V]) / CAP_TILE;
        quad(cap, pt(a, 0), pt(b, 0), pt(b, 1), pt(a, 1), n, [0, va, 0, vb, 1, vb, 1, va]);
        if (fleshM) { let B = fleshM.get(c.kind ? S.slabCapMat : S.coreMat); if (!B) fleshM.set(c.kind ? S.slabCapMat : S.coreMat, B = new Buf()); quad(B, pt(a, 0), pt(b, 0), pt(b, 1), pt(a, 1), [-n[0], -n[1], -n[2]], [0, va, 0, vb, 1, vb, 1, va]); }
        if (frame && bars > 0 && Math.hypot(a[U] - b[U], a[V] - b[V]) > 0.12 && rnd() < 0.6) {
          bars--;
          // a bar out of the concrete, bent over by its own weight
          const m0 = pt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], 0.3 + rnd() * 0.4), L = 0.25 + rnd() * Math.min(0.7, H.r * 0.7);
          const m1 = [m0[0] + n[0] * L * 0.55 + (rnd() - 0.5) * 0.12, m0[1] + n[1] * L * 0.55 - 0.03, m0[2] + n[2] * L * 0.55 + (rnd() - 0.5) * 0.12];
          const m2 = [m1[0] + n[0] * L * 0.4 + (rnd() - 0.5) * 0.25, m1[1] + n[1] * L * 0.3 - L * 0.35, m1[2] + n[2] * L * 0.4 + (rnd() - 0.5) * 0.25];
          bar(steel, m0, m1); bar(steel, m1, m2);
        }
      }
      if (cap.n) patchPut(S, c, c.kind ? S.slabCapMat : S.coreMat, cap);
      if (steel.n) patchPut(S, c, rebarM(), steel);
      if (cutA > 0.02) {
        // (a face is often two skins deep: the wall opened is the star's own share of it)
        const g = c.gb; res.area += Math.min(cutA, 0.85 * Math.max(0, Math.min(g[U * 2 + 1], H.u1) - Math.max(g[U * 2], H.u0)) * Math.max(0, Math.min(g[V * 2 + 1], H.v1) - Math.max(g[V * 2], H.v0)));
        const whole = c.kind === 0 ? Math.max(0.8, c.opA) : Math.max(1, (c.x1 - c.x0) * (c.z1 - c.z0));
        c.hp = Math.max(o.keep ? Math.min(c.hp, o.keep) : 0, c.hp * (1 - Math.min(0.92, cutA / whole * 1.15)));
      }
      res.chunks.push(c);
      yield;
    }
    if (fleshM && fleshM.size) res.meshes = bufMeshes(fleshM, { x: 0, y: 0, z: 0 });
    if (o.open !== false) yield* openBoxes(S, H);
    if (!o.historical) S.active = Math.max(S.active, 3);
    return res;
  }
  function bar(B, a, b, R0) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const p = new THREE.Vector3(0, 1, 0); if (Math.abs(d.y) > 0.8) p.set(1, 0, 0);
    const q = p.clone().cross(d).normalize(); p.copy(d).cross(q);
    const R = R0 || 0.014, ring = function (o, k) { const t = k * 2.0944, c = Math.cos(t) * R, s = Math.sin(t) * R; return [o[0] + p.x * c + q.x * s, o[1] + p.y * c + q.y * s, o[2] + p.z * c + q.z * s]; };
    for (let k = 0; k < 3; k++) { const t = (k + 0.5) * 2.0944, n = [p.x * Math.cos(t) + q.x * Math.sin(t), p.y * Math.cos(t) + q.y * Math.sin(t), p.z * Math.cos(t) + q.z * Math.sin(t)]; quad(B, ring(a, k), ring(a, k + 1), ring(b, k + 1), ring(b, k), n, [0, 0, 1, 0, 1, 1, 0, 1]); }
  }
  /* THE WORLD'S BOXES ROUND THE HOLE. The pieces' shares of the walls and
     floors (as when a neighbour leaves, surgery()) and out of each share the
     square the star surely clears: up to four boxes round an opening. */
  function shareOut(S, c, hits) {
    for (const oc of c.origCols || []) {
      if (oc._cbzGone || !hits(oc)) continue;
      oc._cbzGone = true; S.deadCols.push(oc);
      giveShares(S, oc, null);
    }
    for (const op of c.origPlats || []) {
      if (op._cbzGone || !hits({ minX: op.minX, maxX: op.maxX, minZ: op.minZ, maxZ: op.maxZ, y0: op.top - 0.05, y1: op.top })) continue;
      op._cbzGone = true; S.deadPlats.push(op);
      for (const j of op._cbzCh) {
        if (!j.standing) continue;
        const r = clipToChunk(S, j, op.minX, op.maxX, op.minZ, op.maxZ);
        if (!r) continue;
        r.top = op.top; r._cbzS = S; r._cbzSub = true;
        (j.subPlats || (j.subPlats = [])).push(r); S.newPlats.push(r);
      }
    }
  }
  function drop1(live, dead, b) { const i = live.indexOf(b); if (i >= 0) live.splice(i, 1); else dead.push(b); }
  // (a piece at a time: a slot four storeys high is a hundred pieces and a few hundred boxes, a quarter of a second in one go)
  function* openBoxes(S, H) {
    let list;
    const U = HU[H.ax], V = HV[H.ax], lo = [0, 0, 0], hi = [0, 0, 0];
    const k = H.rect ? 0.99 : 0.72;
    lo[H.ax] = H.w0; hi[H.ax] = H.w1;
    lo[U] = H.u - (H.rect ? H.rect[0] : H.r * k); hi[U] = H.u + (H.rect ? H.rect[0] : H.r * k); lo[V] = H.v - (H.rect ? H.rect[1] : H.r * k); hi[V] = H.v + (H.rect ? H.rect[1] : H.r * k);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const x of [lo[0], hi[0]]) for (const z of [lo[2], hi[2]]) { _v3.set(x, 0, z).applyMatrix4(S.L); x0 = Math.min(x0, _v3.x); x1 = Math.max(x1, _v3.x); z0 = Math.min(z0, _v3.z); z1 = Math.max(z1, _v3.z); }
    const y0 = S.gy + lo[1], y1 = S.gy + hi[1];
    const hits = function (b) { return b.minX < x1 - 0.02 && b.maxX > x0 + 0.02 && b.minZ < z1 - 0.02 && b.maxZ > z0 + 0.02 && (b.y0 == null || b.y0 < y1 - 0.02) && (b.y1 == null || b.y1 > y0 + 0.02); };
    // (every piece whose cell the hole reaches: the floor piece behind a wall holds a share of its box too)
    list = [];
    for (let s = levelOf(S, lo[1]), e = levelOf(S, hi[1]); s <= e; s++) for (const c of S.levels[s]) if (c.standing && c.x1 > lo[0] && c.x0 < hi[0] && c.z1 > lo[2] && c.z0 < hi[2]) list.push(c);
    for (const c of list) { shareOut(S, c, hits); yield; }
    for (const c of list) {
      yield; if (S.disposed) return;
      if (c.subCols) {
        const L = [];
        for (const b of c.subCols) {
          if (b._lb) {
            const q = b._lb;
            if (q[0] > hi[0] - 0.02 || q[1] < lo[0] + 0.02 || q[2] > hi[1] - 0.02 || q[3] < lo[1] + 0.02 || q[4] > hi[2] - 0.02 || q[5] < lo[2] + 0.02) { L.push(b); continue; }
            drop1(S.newCols, S.deadCols, b);
            const a0 = Math.max(q[2], lo[1]), a1 = Math.min(q[3], hi[1]), T = function (r) { turnedBox(S, c, r, b.ref, L); };
            T([q[0], q[1], q[2], a0, q[4], q[5]]); T([q[0], q[1], a1, q[3], q[4], q[5]]);
            if (q[1] - q[0] < q[5] - q[4]) { T([q[0], q[1], a0, a1, q[4], lo[2]]); T([q[0], q[1], a0, a1, hi[2], q[5]]); }
            else { T([q[0], lo[0], a0, a1, q[4], q[5]]); T([hi[0], q[1], a0, a1, q[4], q[5]]); }
            continue;
          }
          if (!hits(b)) { L.push(b); continue; }
          drop1(S.newCols, S.deadCols, b);
          const put = function (X0, X1, Y0, Y1, Z0, Z1) {
            if (X1 - X0 < 0.05 || Y1 - Y0 < 0.05 || Z1 - Z0 < 0.05) return;
            const n = Object.assign({}, b, { minX: X0, maxX: X1, y0: Y0, y1: Y1, minZ: Z0, maxZ: Z1 }); delete n._cells; L.push(n); S.newCols.push(n);
          };
          const thinX = b.maxX - b.minX < b.maxZ - b.minZ, a0 = Math.max(b.y0, y0), a1 = Math.min(b.y1, y1);
          put(b.minX, b.maxX, b.y0, a0, b.minZ, b.maxZ); put(b.minX, b.maxX, a1, b.y1, b.minZ, b.maxZ);
          if (thinX) { put(b.minX, b.maxX, a0, a1, b.minZ, z0); put(b.minX, b.maxX, a0, a1, z1, b.maxZ); }
          else { put(b.minX, x0, a0, a1, b.minZ, b.maxZ); put(x1, b.maxX, a0, a1, b.minZ, b.maxZ); }
        }
        c.subCols = L;
      }
      if (c.subPlats && H.ax === 1) {
        const L = [];
        for (const b of c.subPlats) {
          if (!hits({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, y0: b.top - 0.05, y1: b.top })) { L.push(b); continue; }
          drop1(S.newPlats, S.deadPlats, b);
          const put = function (X0, X1, Z0, Z1) { if (X1 - X0 < 0.1 || Z1 - Z0 < 0.1) return; const n = { minX: X0, maxX: X1, minZ: Z0, maxZ: Z1, top: b.top, _cbzS: S, _cbzSub: true }; L.push(n); S.newPlats.push(n); };
          const a0 = Math.max(b.minZ, z0), a1 = Math.min(b.maxZ, z1);
          put(b.minX, b.maxX, b.minZ, a0); put(b.minX, b.maxX, a1, b.maxZ); put(b.minX, x0, a0, a1); put(x1, b.maxX, a0, a1);
        }
        c.subPlats = L;
      }
      for (const gp of (c.panes || [])) if (!gp.shattered && hits({ minX: gp.x - gp.hw, maxX: gp.x + gp.hw, minZ: gp.z - gp.hd, maxZ: gp.z + gp.hd, y0: gp.y - gp.hh, y1: gp.y + gp.hh })) { gp.shattered = true; if (gp.col) S.deadCols.push(gp.col); }
    }
    if (S.b && S.b.doors) for (const dr of S.b.doors) if (dr && dr.col && dr.col._cbzGone && !dr.demolished) { dr.demolished = true; dr.colIn = false; }
    if (!S.losGone && S.b && S.b.losMeshes) { S.losGone = true; S.deadLos = S.b.losMeshes.concat((S.b.group && S.b.group._losWalls) || []); }
  }

  /* THE EDGES OF WHAT IS LEFT. A piece goes along the lines it was cut by;
     brick does not. Every piece that comes away has the edges it leaves on
     its neighbours bitten, a few a frame. */
  const RAG_MAX = PHONE ? 14 : TABLET ? 40 : 90;
  function* ragOne(S, it) {
    const n = it[0], H = it[1];
    if (!n.standing || n.hidden) return;
    S.rags = (S.rags || 0) + 1;
    const hp = n.hp, r = yield* pierceG(S, H, { mark: false, one: n });
    n.hp = Math.max(n.hp, hp * 0.85);                              // (a frayed edge carries what it carried)
    if (r.area > 0.05 && CBZ.debris) { _v3.set(H.ax === 0 ? facePlane(S, n.kind ? 3 : n.f) : H.u, H.ax === 1 ? H.w1 : H.v, H.ax === 0 ? H.u : H.ax === 2 ? (n.kind ? H.v : facePlane(S, n.f)) : H.v).applyMatrix4(S.L); try { CBZ.debris.chips(_v3.x, _v3.y, _v3.z, { material: S.coreMat, count: 3, power: 0.5, dust: false }); } catch (e) {} }
  }
  function ragEdges(S, budget) {
    const Q = S.ragQ, t0 = performance.now();
    do {
      if (!S.ragG) { if (!Q.length || (S.rags || 0) >= RAG_MAX) break; S.ragG = ragOne(S, Q.shift()); }
      let d = true;
      try { d = S.ragG.next().done; } catch (e) {}
      if (d) S.ragG = null;
    } while (performance.now() - t0 < budget);
    if ((S.rags || 0) >= RAG_MAX) Q.length = 0;
  }
  function fray(S, c) {
    if (S.condemned || !c.tris || !fineLevel(S, c.s) || (S.rags || 0) + S.ragQ.length >= RAG_MAX) return;
    const q = function (n, H) { S.ragQ.push([n, H]); };
    if (c.kind === 0) {
      const ax = c.f < 2 ? 2 : 0, sg = OUTN[c.f][ax], wf = facePlane(S, c.f), w0 = Math.min(wf + sg * 0.9, wf - sg * 0.5), w1 = Math.max(wf + sg * 0.9, wf - sg * 0.5);
      const y0 = ylo(S, c.s), y1 = yhi(S, c.s), u0 = ax === 2 ? c.x0 : c.z0, u1 = ax === 2 ? c.x1 : c.z1;
      for (const n of c.lat) if (n.standing && n.tris && n.kind === 0 && n.f === c.f && n.s === c.s) {
        const u = n.j > c.j ? u1 : u0;
        for (let i = 0; i < 2; i++) q(n, star(ax, sg, u + (rnd() - 0.5) * 0.2, y0 + (y1 - y0) * (0.12 + 0.5 * i + rnd() * 0.3), 0.35 + rnd() * 0.45, w0, w1, { n: 8 }));
      }
      for (const n of c.above.concat(c.below)) if (n.standing && n.tris && n.kind === 0 && n.f === c.f && n.s < S.ns) q(n, star(ax, sg, u0 + (u1 - u0) * (0.2 + rnd() * 0.6), n.s > c.s ? y1 : y0, 0.4 + rnd() * 0.5, w0, w1, { n: 9 }));
    } else if (c.s > 0) {
      const fy = c.s * S.FH;
      for (const n of c.lat) if (n.standing && n.tris && n.kind === 1 && n.s === c.s) {
        const x = n.ix > c.ix ? c.x1 : n.ix < c.ix ? c.x0 : c.x0 + (c.x1 - c.x0) * rnd(), z = n.iz > c.iz ? c.z1 : n.iz < c.iz ? c.z0 : c.z0 + (c.z1 - c.z0) * rnd();
        q(n, star(1, 1, x, z, 0.5 + rnd() * 0.6, fy - SL - 0.12, fy + 0.1, { n: 9 }));
      }
    }
  }

  /* WHAT STANDS IN THE ROOM. Every triangle over the floor inside the burst
     (a desk, a bed, a partition) goes: some of it out of the hole. */
  /* SOOT ROUND IT, on the wall that is there: the wall's own triangles again,
     a hair off it, in a black that thins out with the distance. Nothing over
     a window, nothing in the hole. */
  let _sootMat = null;
  function sootM() {
    if (_sootMat) return _sootMat;
    const N = 64, cv = document.createElement("canvas"); cv.width = cv.height = N;
    const g = cv.getContext("2d"), img = g.createImageData(N, N), r = capRng(77);
    const W = []; for (let i = 0; i < 24; i++) W.push(0.7 + r() * 0.6);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, a = (Math.atan2(dy, dx) / 6.2832 + 1) % 1 * 24, i = Math.floor(a), f = a - i;
      const q = Math.hypot(dx, dy) / Math.min(1, (W[i % 24] * (1 - f) + W[(i + 1) % 24] * f) * 0.95), k = (y * N + x) * 4;
      img.data[k] = 20; img.data[k + 1] = 18; img.data[k + 2] = 17;
      img.data[k + 3] = x && y && x < N - 1 && y < N - 1 ? Math.max(0, 225 * Math.pow(Math.max(0, 1 - q), 0.8)) : 0;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    _sootMat = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    _sootMat.name = "collapseSoot"; _sootMat._shared = true;
    return _sootMat;
  }
  function soot(S, H, list, R) { const g = sootG(S, H, list, R); while (!g.next().done); }
  function* sootG(S, H, list, R) {
    if (typeof document === "undefined") return;
    const U = HU[H.ax], V = HV[H.ax], b = [0, 0, 0, 0, 0, 0], m = sootM();
    b[H.ax * 2] = H.w0; b[H.ax * 2 + 1] = H.w1; b[U * 2] = H.u - R; b[U * 2 + 1] = H.u + R; b[V * 2] = H.v - R; b[V * 2 + 1] = H.v + R;
    for (const c of list) {
      if (!c.standing || c.hidden || c.kind !== 0) continue;
      const os = OUTN[c.f][H.ax], wf = facePlane(S, c.f), B = new Buf();
      if (!os) continue;
      yield* eachTriG(S, c, b, function (P, mt) {
        if (mt === m || mt === S.coreMat || isGlass(mt) || P[0][3 + H.ax] * os < 0.7 || (P[0][H.ax] - wf) * os < -0.12) return null;
        const Q = P.map(function (v) { const o = v.slice(); o[H.ax] += os * 0.016; o[6] = (v[U] - H.u) / R * 0.5 + 0.5; o[7] = (v[V] - H.v - R * 0.15) / R * 0.5 + 0.5; return o; });
        putTri(B, Q[0], Q[1], Q[2]);
        return null;
      });
      patchPut(S, c, m, B);
      yield;
    }
  }
  function* smashRoom(S, p, R) {
    const out = new Map();
    let n = 0;
    const cap = PHONE ? 400 : 1600;
    for (let s = levelOf(S, p.y - R * 0.4), e = levelOf(S, p.y + R * 0.4); s <= e; s++) for (const c of S.levels[s]) {
      if (c.kind !== 1 || !c.standing || c.hidden || !c.tris || !fineLevel(S, c.s) || n > cap) continue;
      if (Math.hypot(Math.max(c.x0 - p.x, 0, p.x - c.x1), Math.max(c.z0 - p.z, 0, p.z - c.z1)) > R) continue;
      ownTris(S, c);
      const y0 = s * S.FH + 0.06, y1 = (s + 1) * S.FH - SL - 0.03;
      yield* eachTriG(S, c, [p.x - R, p.x + R, y0, y1, p.z - R, p.z + R], function (P, mt) {
        if (n > cap || mt === S.slabCapMat) return null;
        const x = (P[0][0] + P[1][0] + P[2][0]) / 3, y = (P[0][1] + P[1][1] + P[2][1]) / 3, z = (P[0][2] + P[1][2] + P[2][2]) / 3;
        // (a partition's long triangles are not in the room, they are its wall)
        if (Math.abs(P[0][0] - P[1][0]) + Math.abs(P[0][2] - P[1][2]) > 2.6 || Math.abs(P[1][0] - P[2][0]) + Math.abs(P[1][2] - P[2][2]) > 2.6 || Math.abs(P[0][0] - P[2][0]) + Math.abs(P[0][2] - P[2][2]) > 2.6) return null;
        if (y < y0 || y > y1 || Math.hypot(x - p.x, (y - p.y) * 0.8, z - p.z) > R * (0.85 + 0.3 * Math.abs(Math.sin(Math.floor(x * 1.7) * 12.9 + Math.floor(z * 1.7) * 78.2)))) return null;
        let B = out.get(mt); if (!B) out.set(mt, B = new Buf());
        putTri(B, P[0], P[1], P[2]); n++;
        return [];
      });
      yield;
    }
    return n ? bufMeshes(out, { x: 0, y: 0, z: 0 }) : null;
  }
  /* THE GLASS OF A CUT BUILDING is geometry of its pieces: a pane the glass
     system breaks (a shot, a wave) goes dark here too (it went on being drawn). */
  C.paneGone = function (gp, S) {
    S = S || (gp && gp._cutFacade ? structAt(gp.x, gp.y, gp.z) : null);
    if (!S) return;
    const c0 = chunkAtWorld(S, gp.x, gp.y, gp.z);
    if (c0 && !c0.hidden && gp.teethIds && (c0.teeth || (c0.teeth = [])).indexOf(gp) < 0) c0.teeth.push(gp);
    _v3.set(gp.x, gp.y, gp.z).applyMatrix4(S.Linv);
    { const e = Math.max(gp.hw, gp.hd || 0) * 0.9, q = c0 && c0.f < 2; roomsGone(S, _v3.x - (q ? e : 0), _v3.x + (q ? e : 0), _v3.y - gp.hh, _v3.y + gp.hh, _v3.z - (q ? 0 : e), _v3.z + (q ? 0 : e)); _v3.set(gp.x, gp.y, gp.z).applyMatrix4(S.Linv); }
    if (!c0 || c0.hidden || !c0.rg) return;
    const e = Math.max(gp.hw, gp.hd || 0) + 0.05, thin = Math.min(gp.hw, gp.hd || 0) + 0.08, X = c0.f < 2;
    const b = [_v3.x - (X ? e : thin), _v3.x + (X ? e : thin), _v3.y - gp.hh - 0.05, _v3.y + gp.hh + 0.05, _v3.z - (X ? thin : e), _v3.z + (X ? thin : e)];
    for (const c of [c0].concat(c0.lat)) if (c.kind === 0 && c.f === c0.f && c.standing && !c.hidden) eachTri(S, c, b, function (P) {
      const x = (P[0][0] + P[1][0] + P[2][0]) / 3, y = (P[0][1] + P[1][1] + P[2][1]) / 3, z = (P[0][2] + P[1][2] + P[2][2]) / 3;
      return x > b[0] && x < b[1] && y > b[2] && y < b[3] && z > b[4] && z < b[5] ? [] : null;
    }, isGlass);
  };

  /* THE WOUNDS OF A HOUSE WHOSE CUT WAS GIVEN BACK, made again: out of the
     fight, where the house still stands as its far copy (a phone draws the
     house itself from two hundred metres). At a hundred and thirty one saw
     the holes come. Given back past that and a little more (structFor). */
  const scars = new Map(), SCAR_NEAR = PHONE ? 212 : 460;
  let scarT = 0;
  function reopen(S) {
    const R = scars.get(S.grp);
    if (!R || !S.ready) return;
    scars.delete(S.grp);
    swap(S); S.idle = false; S.used = nowT;
    if (!S.job && S.active <= 0) S.restored = true;
    if (R.n === S.chunks.length) for (const i of R.lost) leave(S, S.chunks[i], false, true);
    for (const H of R.marks) { const r = pierce(S, H, { historical: true }); if (H.ax !== 1 && !H.rect) soot(S, H, r.chunks, H.r * 2.1); }
  }
  /* THE WHOLE BUILDING AGAIN where its cut was given back: what the swap hid is
     drawn, every box and floor of its own is in the world (it had stayed
     hidden, its boxes out: a house shot at once was gone when he looked back). */
  function putBack(S) {
    const g = S.grp, b = S.b;
    delete g._cbzCutShell;
    expandReplaced(g);
    if (CBZ.batchShowGroup) CBZ.batchShowGroup(g);
    g.visible = true;
    restoreInterior(S.key);
    if (CBZ.clearBuildingDown) CBZ.clearBuildingDown(S.lot, b);
    for (const gp of S.D.panes || []) if (gp && !gp.shattered) {
      gp._cbzLiveGone = false;
      if (gp.mesh) gp.mesh.visible = true; else if (CBZ._paneShow) CBZ._paneShow(gp, true);
    }
    if (!b) return;
    const seat = function (arr, L, add) { if (!arr) return; const s = new Set(arr); for (const v of L || []) if (v && !s.has(v)) { if (add) add(v); else arr.push(v); } };
    seat(CBZ.colliders, (b.colliders || []).concat((b.doors || []).filter(function (d) { return d && d.col && d.colIn; }).map(function (d) { return d.col; })), CBZ.colliderAdd);
    seat(CBZ.platforms, b.platforms); if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    seat(CBZ.losBlockers, b.losMeshes);
  }
  function freed(g) { return !!(g && g.userData && g.userData._cbzFreed); }
  function stepScars(dt) {
    if (!scars.size || (scarT -= dt) > 0) return;
    scarT = 0.5;
    const p = CBZ.camera && CBZ.camera.position;
    if (!p) return;
    scars.forEach(function (R, g) {
      if (Math.hypot(R.x - p.x, R.z - p.z) > SCAR_NEAR) return;
      if (freed(g)) {
        // (its town was let go and built again: the house that stands there now is the one that was hit)
        const l = (arenaLots() || []).find(function (q) { return q && q.building && q.building.group && q.building.group !== g && !q.demolished && Math.round(q.cx) + "," + Math.round(q.cz) === R.key; });
        if (!l) return;
        scars.delete(g); R.D = norm(l); if (R.D) scars.set(l.building.group, R);
        return;
      }
      if (byGroup.get(g) || !g.parent) return;
      for (const q of structs) if (q.gen) return;
      let y0 = Infinity, y1 = -Infinity;
      for (const H of R.marks) { y0 = Math.min(y0, H.ax === 1 ? H.w0 : H.v0); y1 = Math.max(y1, H.ax === 1 ? H.w1 : H.v1); }
      const S = structFor(R.D.b || R.D.lot, true, R.lost.length || !isFinite(y0) ? null : { y: R.D.gy + (y0 + y1) / 2, r: (y1 - y0) / 2, direct: true });
      if (S) { S.idle = true; S.used = nowT; } else scars.delete(g);
    });
  }

  // something a little later (sim time), while the building is there
  function soon(S, t, fn) { (S.soon || (S.soon = [])).push([nowT + t, fn]); }
  function stepSoon(S) {
    const L = S.soon;
    if (!L || !L.length) return;
    for (let i = L.length - 1; i >= 0; i--) if (nowT >= L[i][0]) { const f = L[i][1]; L.splice(i, 1); try { f(); } catch (e) { console.warn("[collapse] soon", e); } }
  }
  // a wall that lost most of itself does not go in the blast's own frame

  /* ============================================================
     WHAT A ROUND LEAVES IN A WALL. The star took a clean shape out of the
     house. Round it now: the render or the ashlar is off as far again as the
     hole is wide and the brick behind it bare; bricks stand out of the broken
     edge at all angles; pits where its fragments struck; laths, a pipe, wires
     or bars hanging in it; the room behind burnt; and on the pavement, under
     it, what came out, lying in a heap that people walk round.
     ============================================================ */
  let _bareMats = new Map();
  // the wall under its skin, seen from the front: courses in lime, broken faces, some bricks gone to the core
  function bareM(S) {
    const kind = S.material === "timber" ? "lath" : S.material === "adobe" ? "adobe" : S.m.ductile >= 0.4 ? "concrete" : "brick";
    let m = _bareMats.get(kind);
    if (m) return m;
    if (kind === "concrete" || kind === "adobe") m = capMat(kind, kind === "adobe" ? 0xa8896a : 0x9b968d, false);
    else {
      const W = 128, H = 128, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
      const g = cv.getContext("2d"), r = capRng(4021), rgb = function (a, b, c) { return "rgb(" + (a | 0) + "," + (b | 0) + "," + (c | 0) + ")"; };
      if (kind === "brick") {
        g.fillStyle = rgb(158, 150, 138); g.fillRect(0, 0, W, H);
        const ch = H / 12, bw = W / 4;                              // (a metre of wall: twelve courses, four bricks)
        for (let c = 0; c < 12; c++) for (let i = -1; i < 5; i++) {
          const x = i * bw + (c % 2) * bw / 2, v = 0.66 + r() * 0.4, d = r();
          g.fillStyle = d < 0.07 ? rgb(88, 74, 66) : d < 0.4 ? rgb(166 * v, 150 * v, 134 * v) : rgb(158 * v, 122 * v, 102 * v);
          g.fillRect(x + 1, c * ch + 1, bw - 2, ch - 2);
          for (let k = 0; k < 4; k++) { g.fillStyle = "rgba(" + (r() < 0.5 ? "60,44,38" : "196,180,160") + ",0.4)"; g.fillRect(x + 1 + r() * (bw - 5), c * ch + 1 + r() * (ch - 4), 2 + r() * 6, 1 + r() * 3); }
        }
      } else {
        g.fillStyle = rgb(58, 46, 36); g.fillRect(0, 0, W, H);      // (the dark between the laths)
        for (let c = 0; c < 20; c++) { const v = 0.7 + r() * 0.4, y = c * H / 20; g.fillStyle = rgb(178 * v, 146 * v, 104 * v); g.fillRect(0, y, W, H / 20 - 2.2); g.fillStyle = "rgba(210,202,188,0.55)"; for (let k = 0; k < 3; k++) if (r() < 0.6) g.fillRect(r() * W, y, 6 + r() * 26, H / 20 - 1); }
      }
      const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2;
      if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      m = new THREE.MeshLambertMaterial({ color: 0xffffff, map: t }); m.name = "collapseBare-" + kind; m._shared = true;
      m.userData.debrisKind = kind === "brick" ? "brick" : "wood"; m.userData.tile = { u: 1, v: 1 };
    }
    _bareMats.set(kind, m);
    return m;
  }
  let _filmMat = null;
  function filmM() {
    if (_filmMat) return _filmMat;
    const N = 64, cv = document.createElement("canvas"); cv.width = cv.height = N;
    const g = cv.getContext("2d"), img = g.createImageData(N, N), r = capRng(909), W = []; for (let i = 0; i < 18; i++) W.push(0.62 + r() * 0.5);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, a = (Math.atan2(dy, dx) / 6.2832 + 1) % 1 * 18, i = Math.floor(a), f = a - i, q = Math.hypot(dx, dy) / Math.min(0.98, W[i % 18] * (1 - f) + W[(i + 1) % 18] * f), k = (y * N + x) * 4;
      img.data[k] = 196; img.data[k + 1] = 189; img.data[k + 2] = 176;
      img.data[k + 3] = Math.max(0, 205 * Math.pow(Math.max(0, 1 - q), 0.7) * (0.8 + 0.2 * r()));
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    _filmMat = new THREE.MeshLambertMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    _filmMat.name = "collapseFilm"; _filmMat._shared = true;
    return _filmMat;
  }
  // a small solid standing somewhere: c the middle, h half sizes, q how it is turned; its faces in metres
  const _wq = HAS3 ? new THREE.Quaternion() : null, _we = HAS3 ? new THREE.Euler() : null, _wv = HAS3 ? [0, 1, 2, 3].map(function () { return new THREE.Vector3(); }) : null, _wn = HAS3 ? new THREE.Vector3() : null;
  const FACES6 = [[0, 1, 2, 1], [0, 2, 1, -1], [1, 2, 0, 1], [1, 0, 2, -1], [2, 0, 1, 1], [2, 1, 0, -1]];
  function lump(B, c, h, rx, ry, rz) { _wq.setFromEuler(_we.set(rx, ry, rz)); lumpQ(B, c, h); }
  function lumpQ(B, c, h) {
    const u0 = rnd(), v0 = rnd();
    for (const F of FACES6) {
      const n = [0, 0, 0]; n[F[0]] = F[3]; _wn.set(n[0], n[1], n[2]).applyQuaternion(_wq);
      for (let k = 0; k < 4; k++) { const p = [0, 0, 0]; p[F[0]] = F[3] * h[F[0]]; p[F[1]] = (k === 1 || k === 2 ? 1 : -1) * h[F[1]]; p[F[2]] = (k > 1 ? 1 : -1) * h[F[2]]; _wv[k].set(p[0], p[1], p[2]).applyQuaternion(_wq); }
      const at = function (k) { return [c[0] + _wv[k].x, c[1] + _wv[k].y, c[2] + _wv[k].z]; }, w = h[F[1]] * 2, l = h[F[2]] * 2;
      quad(B, at(0), at(1), at(2), at(3), [_wn.x, _wn.y, _wn.z], [u0, v0, u0 + w, v0, u0 + w, v0 + l, u0, v0 + l]);
    }
  }
  /* The face round the hole: the skin off it (bare), the pits, then the edge's
     own bricks and what hangs. `list`: the pieces the hole reaches. */
  function* dressHole(S, K, list) {
    const H = K.H, ax = K.ax, sg = K.sg, wf = K.wf, r = K.r;
    if (ax === 1 || typeof document === "undefined") return;
    const U = HU[ax], V = HV[ax], R = r * 1.62, far = r * 3.6, bm = bareM(S), wood = S.material === "timber", conc = S.m.ductile >= 0.4 && !wood;
    const H2 = star(ax, sg, H.u, H.v + r * 0.08, r * (wood ? 1.3 : 1.5), H.w0, H.w1, { n: 27, wild: 0.13 });
    const b = [0, 0, 0, 0, 0, 0]; b[ax * 2] = H.w0; b[ax * 2 + 1] = H.w1; b[U * 2] = H.u - far; b[U * 2 + 1] = H.u + far; b[V * 2] = H.v - far; b[V * 2 + 1] = H.v + far;
    const spots = [];                                            // places on the face a fragment may have struck
    if (!K.slot) for (const c of list) {
      if (!c.standing || c.hidden || c.kind !== 0) continue;
      const os = OUTN[c.f][ax]; if (!os) continue;
      const B = new Buf();
      yield* eachTriG(S, c, b, function (P, mt) {
        if (mt === _sootMat || mt === S.coreMat || mt === bm || mt === rebarM() || isGlass(mt) || P[0][3 + ax] * os < 0.7 || (P[0][ax] - wf) * os < -0.12) return null;
        const A = Math.abs((P[1][U] - P[0][U]) * (P[2][V] - P[0][V]) - (P[2][U] - P[0][U]) * (P[1][V] - P[0][V])) / 2;
        for (let k = Math.min(40, A * 7 + rnd()) | 0; k > 0; k--) {
          let s = rnd(), t = rnd(); if (s + t > 1) { s = 1 - s; t = 1 - t; }
          const q = [0, 0, 0]; for (let j = 0; j < 3; j++) q[j] = P[0][j] + (P[1][j] - P[0][j]) * s + (P[2][j] - P[0][j]) * t;
          const d = Math.hypot(q[U] - H.u, q[V] - H.v); if (d > r * 1.15 && d < far && rnd() < Math.pow(1 - (d - r) / (far - r), 1.6)) spots.push([c, q, os]);
        }
        const keep = [], gone = []; starCut(H2, P, keep, gone, null);
        for (const Q of gone) putPoly(B, Q.map(function (v) { const o = v.slice(); o[ax] += os * 0.009; o[6] = v[U]; o[7] = v[V]; o[8] = o[9] = o[10] = 1; return o; }));
        return null;
      });
      patchPut(S, c, bm, B);
      yield;
    }
    // the pits: a palm across at most, five-sided, the core showing
    const by = new Map(); let n = PHONE ? 14 : 44;
    for (let i = spots.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, t = spots[i]; spots[i] = spots[j]; spots[j] = t; }
    for (const q of spots) {
      if (n-- <= 0) break;
      let B = by.get(q[0]); if (!B) by.set(q[0], B = new Buf());
      const s = 0.018 + 0.07 * rnd() * rnd(), a0 = rnd() * 6.28, c = q[1], pt = function (k) { const a = a0 + k * 1.2566, l = s * (0.6 + 0.5 * Math.abs(Math.sin(k * 7 + a0 * 3))), p = new Float32Array(ST); for (let j = 0; j < 3; j++) p[j] = c[j]; p[U] += Math.cos(a) * l; p[V] += Math.sin(a) * l; p[ax] += q[2] * 0.013; p[3 + ax] = q[2]; p[6] = p[U]; p[7] = p[V]; p[8] = p[9] = p[10] = 1; return p; };
      const L = [0, 1, 2, 3, 4].map(pt); putPoly(B, sg * (ax === 0 ? -1 : 1) * (L[0][U] * (L[1][V] - L[2][V]) + L[1][U] * (L[2][V] - L[0][V]) + L[2][U] * (L[0][V] - L[1][V])) > 0 === (ax === 2) ? L : L.reverse());
    }
    by.forEach(function (B, c) { patchPut(S, c, bm, B); });
    yield;
    // the edge: bricks half out of it, turned as they came to rest
    const edge = new Map(), at = function (i, k, d) { const p = [0, 0, 0]; p[ax] = wf - sg * d; p[U] = H.u + H.x[i] * k; p[V] = H.v + H.y[i] * k; return p; };
    const put = function (p, m) {
      const q = p.slice(); q[ax] = wf - sg * 0.05;
      const c = chunkAt(S, q[0], q[1], q[2]); if (!c || !c.standing || c.hidden || c.kind !== 0 || c.f !== (ax === 2 ? (sg < 0 ? 0 : 1) : (sg < 0 ? 2 : 3))) return null;
      // (not in a window: there is no wall there to stand out of)
      const u = p[U], w = p[V]; for (const o of S.D.openings || []) if (o && o.s === c.f && u > o.t0 - 0.05 && u < o.t1 + 0.05 && w > o.y0 - 0.05 && w < o.y1 + 0.05) return null;
      let e = edge.get(c); if (!e) edge.set(c, e = new Map()); let B = e.get(m); if (!B) e.set(m, B = new Buf()); return B;
    };
    const big = S.material === "stone", tilt = function (k) { return (rnd() - 0.5) * k; };
    for (let k = PHONE ? 9 : 26; k-- > 0;) {
      const i = (rnd() * H.x.length) | 0, p = at(i, 0.93 + rnd() * 0.13, 0.03 + rnd() * 0.3), l = H.y[i] > r * 0.5 ? 0.6 : 1;
      if (wood) {                                                // boards, split along the grain
        const B = put(p, S.coreMat); if (!B) continue; const h = [0, 0, 0], L = 0.12 + rnd() * 0.22; h[U] = L; h[V] = 0.012 + rnd() * 0.03; h[ax] = 0.012;
        p[U] -= Math.sign(H.x[i]) * L * 0.6; lump(B, p, h, tilt(0.3), tilt(0.5), tilt(0.5));
      } else if (conc) {
        const B = put(p, S.coreMat); if (!B) continue; const s = 0.03 + rnd() * 0.07; lump(B, p, [s, s * (0.6 + rnd() * 0.5), s], rnd() * 3, rnd() * 3, rnd() * 3);
      } else {
        const st = big && rnd() < 0.4, B = put(p, st ? S.coreMat : bm); if (!B) continue; const h = [0, 0, 0], z = st ? 1.7 : 1; h[U] = 0.105 * z * (0.5 + rnd() * 0.5); h[V] = 0.034 * z; h[ax] = 0.05 * z;
        lump(B, p, h, tilt(0.7 * l), tilt(0.9 * l), tilt(0.5 * l));
      }
    }
    // laths and a joist's end, a pipe, wires; bars in concrete
    const hang = function (m, i, pts, R0) { const B = put(at(i, 1.03, 0.2), m); if (!B) return; for (let k = 0; k + 1 < pts.length; k++) bar(B, pts[k], pts[k + 1], R0); };
    const down = function (p, L, k, drop) { const o = [p]; let q = p; const du = (H.u - p[U]) * 0.35 / k + tilt(0.1), dd = -sg * tilt(0.25); for (let j = 1; j <= k; j++) { q = q.slice(); q[U] += du * (1 - j / k * 0.7); q[ax] += dd; q[V] -= L / k * drop * (0.35 + j / k); o.push(q); } return o; };
    for (let i = 0, w = 0; i < H.x.length && w < (PHONE ? 2 : 4); i++) {
      const top = H.y[i] > r * 0.45, side = Math.abs(H.x[i]) > r * 0.55;
      if (top && rnd() < 0.5) { w++; hang(wireM(), i, down(at(i, 1.02, 0.1 + rnd() * 0.25), 0.45 + rnd() * r, 5, 1), 0.007); }
      else if (side && rnd() < 0.35) { w++; const p = at(i, 1.04, 0.12 + rnd() * 0.2), q = p.slice(); q[U] -= Math.sign(H.x[i]) * (0.25 + rnd() * r * 0.5); q[V] += tilt(0.3); q[ax] += sg * rnd() * 0.12; hang(conc ? rebarM() : S.slabCapMat || S.coreMat, i, [p, q], conc ? 0.012 : 0.022); }
    }
    if (!conc && !K.slot && r > 0.6) {                                      // the water pipe in the wall's back, bent and torn
      const u = H.u + r * (rnd() - 0.5) * 0.9, i = H.x.reduce(function (m, x, j) { return H.y[j] > 0 && Math.abs(H.u + x - u) < Math.abs(H.u + H.x[m] - u) ? j : m; }, 0), p = at(i, 1.05, 0.36), q = p.slice(), t = p.slice(); q[V] -= r * 0.3; t[V] = q[V] - r * 0.28; t[U] += tilt(0.35); t[ax] += sg * 0.16;
      hang(pipeM(), i, [p, q, t], 0.021);
    }
    edge.forEach(function (e, c) { e.forEach(function (B, m) { patchPut(S, c, m, B); }); });
    yield;
    roomBits(S, K);
    // what clung in a frame the hole has taken goes with it
    for (const c of list) if (c.teeth) for (let k = c.teeth.length - 1; k >= 0; k--) { const gp = c.teeth[k]; _v3.set(gp.x, gp.y, gp.z).applyMatrix4(S.Linv); if (Math.hypot(_v3.getComponent(U) - H.u, _v3.y - H.v) < r * 0.75 + Math.min(gp.hh, Math.max(gp.hw, gp.hd)) * 0.6) { if (CBZ.cityPaneHoleDrop) CBZ.cityPaneHoleDrop(gp); c.teeth.splice(k, 1); } }
  }
  /* THE ROOM ONE LOOKS INTO. A hole showed a floor's clean edge and grey walls. What is there when a front goes (refs/
     buildings_struck.md): bars or joist ends standing out of the floor's edge, a ceiling come down on one side with its tiles
     and its cable, the desk that stood at the window over on its side, what was on the shelves, all of it grey. */
  let _roomMs = null;
  function roomMs() { return _roomMs || (_roomMs = [mat(0x7b6650), mat(0xc9c6bd), mat(0x4b4e52), mat(0x8f8b83)]); }      // wood, ceiling tile, steel, paper and plaster
  function roomBits(S, K) {
    const H = K.H, ax = K.ax, sg = K.sg, wf = K.wf, r = K.r; if (ax === 1 || r < 0.75 || K.slot) return;
    const U = HU[ax], M = roomMs(), conc = S.m.ductile >= 0.4 && S.material !== "timber", s0 = levelOf(S, H.v - r * 0.5), s1 = levelOf(S, H.v + r * 0.4);
    for (let s = s0; s <= s1; s++) {
      const fy = s * S.FH + 0.02, cy = (s + 1) * S.FH - SL, p0 = [0, fy + 0.5, 0]; p0[ax] = wf - sg * 1.6; p0[U] = H.u;
      const t = tileAt(S, idxIn(S.xs, p0[0]), idxIn(S.zs, p0[2]), s); if (!t || !t.standing || t.hidden || (s > 0 && !t.tris)) continue;
      const done = S.bitsAt || (S.bitsAt = new Set()), key = s + ":" + Math.round(H.u / 2.5) + ":" + ax + sg; if (done.has(key)) continue; done.add(key);
      const Bs = M.map(function () { return new Buf(); }), R1 = new Buf(), P = function (d, u, y) { const p = [0, y, 0]; p[ax] = wf - sg * d; p[U] = H.u + u; return p; }, h = function (d, u, y) { const q = [0, y, 0]; q[ax] = d; q[U] = u; return q; }, j = function (k) { return (rnd() - 0.5) * k; };
      // the floor's edge
      if (s > 0 && H.v - r < fy + 0.4) for (let k = 0, n = PHONE ? 5 : 12; k < n; k++) { const u = (k / (n - 1) - 0.5) * r * 1.9 + j(0.1), a = P(0.35, u, fy - 0.1 - 0.12 * (k & 1)), b = P(-0.05 - rnd() * 0.45, u + j(0.25), a[1] - rnd() * 0.35); bar(R1, a, b, conc ? 0.011 : 0.032); }
      // the ceiling: tiles down on one side, their rails, the cable
      if (H.v + r > cy - 1.1 || r > 1.3) { const side = rnd() < 0.5 ? -1 : 1; for (let k = 0, n = PHONE ? 4 : 9; k < n; k++) { const u = side * (0.2 + rnd() * r * 0.9), d = 0.6 + rnd() * 1.8, tl = 0.25 + rnd() * 1.1; lump(Bs[1], P(d, u, cy - 0.08 - Math.sin(tl) * 0.29), h(0.29, 0.29, 0.012), ax === 0 ? j(0.3) : tl, j(0.3), ax === 0 ? tl : j(0.3)); }
        for (let k = 0; k < 3; k++) { const u = j(r * 1.8), d = 0.5 + rnd(); bar(Bs[2], P(d, u, cy - 0.03), P(d + j(0.5), u + j(0.8), cy - 0.6 - rnd() * 0.9), 0.012); } }
      // the desk, on its side, and its chest; what lay on it
      const du = j(r * 1.1), dd = 1.5 + rnd() * 0.7, lean = 1.15 + rnd() * 0.3;
      lump(Bs[0], P(dd, du, fy + 0.36), h(0.36, 0.7, 0.018), ax === 0 ? j(0.1) : lean, j(0.5), ax === 0 ? lean : j(0.1));
      lump(Bs[0], P(dd + 0.35, du + 0.62, fy + 0.3), h(0.3, 0.016, 0.3), j(0.2), j(0.5), j(0.2));
      lump(Bs[2], P(dd + 0.9, du - 1.1 - rnd(), fy + 0.33), h(0.25, 0.23, 0.33), j(0.1), j(1.2), rnd() < 0.5 ? 1.5 : j(0.1));
      for (let k = PHONE ? 8 : 26; k-- > 0;) { const q = rnd(), z = 0.03 + rnd() * 0.09; lump(Bs[q < 0.2 ? 0 : 3], P(0.5 + rnd() * 2.4, j(r * 2.4), fy + z * 0.4), h(z * (1 + rnd()), z * (1 + rnd()), z * 0.4), j(0.3), rnd() * 3, j(0.3)); }
      Bs.forEach(function (B, i) { patchPut(S, t, M[i], B); }); patchPut(S, t, conc ? rebarM() : M[0], R1);
    }
  }
  let _wireM = null, _pipeM = null;
  function wireM() { return _wireM || (_wireM = mat(0x1b1a19)); }
  function pipeM() { return _pipeM || (_pipeM = mat(0x6e6a62)); }
  /* THE ROOM BEHIND, BURNT: a film of soot on every face the flash saw, thick
     near where it burst, on the floor, the ceiling and what stands there. */
  function* burnRoom(S, p, R) {
    if (typeof document === "undefined") return;
    const m = sootM();
    for (let s = levelOf(S, p.y - R), e = levelOf(S, p.y + R); s <= e; s++) for (const c of S.levels[s]) {
      if (!c.standing || c.hidden || !c.tris || !fineLevel(S, c.s)) continue;
      if (Math.hypot(Math.max(c.x0 - p.x, 0, p.x - c.x1), Math.max(c.z0 - p.z, 0, p.z - c.z1)) > R) continue;
      const B = new Buf(); let n = 0;
      yield* eachTriG(S, c, [p.x - R, p.x + R, p.y - R, p.y + R, p.z - R, p.z + R], function (P, mt) {
        if (mt === m || isGlass(mt) || ++n > (PHONE ? 260 : 900)) return null;
        const nx = P[0][3], ny = P[0][4], nz = P[0][5], d = (p.x - P[0][0]) * nx + (p.y - P[0][1]) * ny + (p.z - P[0][2]) * nz;
        if (d < 0.02 || d > R * 0.96) return null;                 // (it looks away from the flash)
        const Q = Math.sqrt(R * R - d * d), ax = Math.abs(ny) > 0.7 ? 1 : Math.abs(nx) > Math.abs(nz) ? 0 : 2, U = HU[ax], V = HV[ax], o = [p.x, p.y, p.z];
        for (let k = 0; k < 2; k++) {                              // (twice over where it is close: black, not grey)
          if (k && d > R * 0.55) break;
          const q = k ? Q * 0.6 : Q;
          putPoly(B, P.map(function (v) { const w = v.slice(); w[0] += nx * (0.006 + k * 0.004); w[1] += ny * (0.006 + k * 0.004); w[2] += nz * (0.006 + k * 0.004); w[6] = (v[U] - o[U]) / q * 0.5 + 0.5; w[7] = (v[V] - o[V]) / q * 0.5 + 0.5; return w; }));
        }
        return null;
      });
      patchPut(S, c, m, B);
      yield;
    }
  }
  /* WHAT COMES OUT AND LIES THERE. Each brick knows from the start where in
     the heap it will lie and when it leaves the wall: thrown first, then
     dropping out of the edge for some seconds. One draw a building, no
     bodies; it stays as long as the wound does. */
  const SPILL_MAX = PHONE ? 90 : 320;
  let _spillGeo = null;
  function spill(S, at, out, h, r, mats, late) {
    const n = Math.min(PHONE ? 45 : 160, Math.round((PHONE ? 30 : 120) * Math.min(2.2, r * r + 0.3)));
    let I = S.spill;
    if (!I) {
      if (!_spillGeo) { const G = new THREE.BoxGeometry(0.21, 0.07, 0.1), P = G.attributes.position, r0 = capRng(31); for (let i = 0; i < P.count; i++) { const k = Math.sin(P.getX(i) * 91 + P.getY(i) * 57 + P.getZ(i) * 133) * 0.5; P.setXYZ(i, P.getX(i) * (1 + k * 0.22), P.getY(i) * (1 - k * 0.2), P.getZ(i) * (1 + k * 0.16)); } G.computeVertexNormals(); _spillGeo = G; G._shared = true; r0(); }
      I = S.spill = { im: [], q: [], n: 0 };
      for (const m of mats) { const im = new THREE.InstancedMesh(_spillGeo, m, SPILL_MAX >> 1); im.count = 0; im.castShadow = !PHONE; im.receiveShadow = true; im.frustumCulled = false; im.name = "collapseSpill"; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); (S.D.root || CBZ.scene).add(im); I.im.push(im); }
    }
    const R = 0.75 + r * 0.95 + Math.min(1.2, h * 0.05), hc = 0.24 + r * 0.42, tx = -out.z, tz = out.x;
    // (the street, not the first ledge under the hole: a shop's fascia is a floor too, and the whole heap lay up there on it)
    let gs = S.gy; try { gs = CBZ.floorAt ? +CBZ.floorAt(at.x + out.x * 4, at.z + out.z * 4, at.y - h * 0.5) : gs; } catch (e) {} if (!isFinite(gs) || gs > at.y - 0.5) gs = S.gy;
    for (let i = 0; i < n; i++) {
      const im = I.im[S.material === "stone" ? i % 2 : i % 3 ? 0 : 1], k = im.count; if (k >= SPILL_MAX >> 1) break; im.count++;
      const away = rnd() < 0.22, rho = away ? R * (1 + rnd() * rnd() * 2.6) : R * Math.pow(rnd(), 0.62), a = rnd() * 3.1416, z = Math.sin(a) * rho * 0.9 + 0.14, x = Math.cos(a) * rho * (away ? 1 : 1.15);
      const X = at.x + tx * x + out.x * z, Z = at.z + tz * x + out.z * z; let g = gs; try { g = CBZ.floorAt ? +CBZ.floorAt(X, Z, gs + 0.7) : g; } catch (e) {} if (!isFinite(g) || g > gs + 0.8) g = gs;
      const first = i < n * 0.55, big = rnd() < 0.24 ? 1.6 + rnd() * 1.9 : 0.5 + rnd() * 0.9;
      const y1 = g + 0.03 * big + (away ? 0 : hc * Math.max(0, 1 - rho / R) * (0.55 + 0.45 * i / n)), y0 = at.y + (rnd() - 0.5) * r * 1.5, vy = first ? rnd() * 3 - 0.5 : -rnd() * 0.4, H0 = Math.max(0.05, y0 - y1);
      const T = (vy + Math.sqrt(vy * vy + 19.62 * H0)) / 9.81, x0 = at.x + tx * (rnd() - 0.5) * r * 1.3 + out.x * 0.1, z0 = at.z + tz * (rnd() - 0.5) * r * 1.3 + out.z * 0.1;
      { const tl = away || rho > R * 0.7 ? 0.12 : 0.7; _wq.setFromEuler(_we.set((rnd() - 0.5) * tl, rnd() * 6.28, (rnd() - 0.5) * tl)); }
      I.q.push({ im: im, k: k, t: -(first ? rnd() * 0.22 : 0.4 + rnd() * rnd() * (late || 4.2)), T: T, x0: x0, y0: y0, z0: z0, vx: (X - x0) / T, vz: (Z - z0) / T, vy: vy, X: X, y1: y1, Z: Z, s: big, q: _wq.clone(), w: (rnd() - 0.5) * 16, ax: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize() });
      im.instanceMatrix.array.fill(0, k * 16, k * 16 + 15); im.instanceMatrix.array[k * 16 + 15] = 1;
    }
    for (const im of I.im) im.instanceMatrix.needsUpdate = true;
    // and the dust it leaves on the ground
    if (typeof document !== "undefined" && (S.films = S.films || []).length < 5) {
      const X = at.x + out.x * R * 0.7, Z = at.z + out.z * R * 0.7; let g = gs; try { g = CBZ.floorAt ? +CBZ.floorAt(X, Z, gs + 0.7) : g; } catch (e) {}
      const f = new THREE.Mesh(filmGeo(), filmM()); f.position.set(X, g + 0.02, Z); f.rotation.y = rnd() * 6.28; f.scale.setScalar(0.01); f.renderOrder = 1; f.receiveShadow = true; f.name = "collapseFilm"; (S.D.root || CBZ.scene).add(f);
      S.films.push({ m: f, t: 0, R: R * 2.6 + 0.8 });
    }
  }
  let _filmGeo = null;
  function filmGeo() { if (!_filmGeo) { _filmGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); _filmGeo._shared = true; } return _filmGeo; }
  const _sm = HAS3 ? new THREE.Matrix4() : null, _sp3 = HAS3 ? new THREE.Vector3() : null, _ss = HAS3 ? new THREE.Vector3() : null, _sq2 = HAS3 ? new THREE.Quaternion() : null;
  function stepSpill(S, dt) {
    if (S.films) for (const f of S.films) if (f.t < 6) { f.t += dt; const k = 1 - Math.pow(1 - Math.min(1, f.t / 6), 2); f.m.scale.set(f.R * k, 1, f.R * k); }
    const I = S.spill; if (!I || !I.q.length) return;
    for (let i = I.q.length - 1; i >= 0; i--) {
      const b = I.q[i]; b.t += dt; if (b.t < 0) continue;
      const done = b.t >= b.T, t = done ? b.T : b.t;
      _sp3.set(b.x0 + b.vx * t, b.y0 + b.vy * t - 4.905 * t * t, b.z0 + b.vz * t); if (done) _sp3.set(b.X, b.y1, b.Z);
      _sq2.setFromAxisAngle(b.ax, b.w * (b.T - t)).premultiply(b.q);
      _sm.compose(_sp3, _sq2, _ss.setScalar(b.s)).toArray(b.im.instanceMatrix.array, b.k * 16); b.im.instanceMatrix.needsUpdate = true;
      if (done) { if (b.s > 1.3 && CBZ.cityDustKick && rnd() < 0.3) { const GP = CBZ.gpuParticles; if (GP) GP.emit("dust", { x: b.X, y: b.y1 + 0.05, z: b.Z, n: 1, r: 0.1, vr: 0.5, vy: 0.2, life: 2.2, size: 0.25, grow: 1.1, color: dustCol(S), op: 0.3, buoy: -0.02 }); } I.q[i] = I.q[I.q.length - 1]; I.q.pop(); }
    }
  }
  function dropSpill(S) {
    if (S.spill) { for (const im of S.spill.im) { if (im.parent) im.parent.remove(im); im.dispose(); } S.spill = null; }
    if (S.films) { for (const f of S.films) if (f.m.parent) f.m.parent.remove(f.m); S.films = null; }
  }
  /* A ROOM THAT HAS BEEN HIT GOES ON SMOKING: something in there is alight, out of sight mostly, and thin brown smoke comes
     out under the head of the hole and up the front for a minute. (A fire proper is the ledger's: city/structural.js.) */
  let smoulders = 0;
  function smoulder(S, at, out, r) {
    const GP = CBZ.gpuParticles; if (!GP || S.dry || r < 0.8 || smoulders >= (PHONE ? 2 : 4) || nowT - (S._smoT || -99) < 12) return;
    S._smoT = nowT; smoulders++;
    const T = 55 + 25 * rnd(), t0 = nowT, fx = at.x - out.x * 1.9, fz = at.z - out.z * 1.9; let fy = NaN; try { fy = CBZ.floorAt ? +CBZ.floorAt(fx, fz, at.y + 0.3) : NaN; } catch (e) {}
    if (isFinite(fy) && at.y - fy < 3.2 && CBZ.volfx && CBZ.volfx.fire) try { CBZ.volfx.fire(fx, fy + 0.03, fz, { size: 0.42, dur: T * 0.8, soot: 0.4 }); } catch (e) {}
    const go = function () {
      const u = (nowT - t0) / T; if (S.disposed || u >= 1) { smoulders--; return; }
      GP.emit("smoke", { x: at.x - out.x * 0.35 + (rnd() - 0.5) * r, y: at.y + r * 0.55, z: at.z - out.z * 0.35 + (rnd() - 0.5) * r, n: 1, r: 0.2, vx: out.x * 0.9, vz: out.z * 0.9, vy: 0.7, vr: 0.25, life: 5.5 + 2 * rnd(), size: 0.45 + 0.25 * r, grow: 3.4 + r, tone: 0.72, op: 0.5 * (1 - u) * (0.7 + 0.5 * rnd()), drag: 0.9, buoy: 1.5, turb: 0.9, ground: S.gy });
      soon(S, (PHONE ? 0.8 : 0.36) * (1 + u), go);
    };
    soon(S, 1.2, go);
  }
  /* THE DUST OF IT, in the order it happens: out of the hole with the blast
     and stopped by the air a few metres off; then down the front, for it is
     heavier than air; along the pavement; and gone with the wind, last of all
     the fine of it. */
  function holeDust(S, at, out, r, h) {
    const GP = CBZ.gpuParticles; if (!GP || S.dry) return;
    if (h > 18) { pall(S, at.x + out.x, at.y, at.z + out.z, 0.8, 3); smoulder(S, at, out, r); return; }
    const c = dustCol(S), q = PHONE ? 0.5 : 1, N = function (n) { return Math.max(1, Math.round(n * q)); }, k = Math.min(1.7, 0.6 + r * 0.5);
    let g = S.gy; try { g = CBZ.floorAt ? +CBZ.floorAt(at.x + out.x * 2, at.z + out.z * 2, at.y) : g; } catch (e) {} if (!isFinite(g)) g = S.gy;
    GP.emit("dust", { x: at.x + out.x * 0.5, y: at.y, z: at.z + out.z * 0.5, n: N(16), r: r * 0.6, vx: out.x * 8 * k, vz: out.z * 8 * k, vy: 0.6, vr: 2.7 * k, rUp: 0.7, life: 7, size: 0.7 * k, grow: 4 * k, color: c, op: 0.5, drag: 1.7, buoy: -0.75, turb: 0.8, ground: g });
    let i = 0; const fall = function () {
      if (S.disposed || i++ > (PHONE ? 5 : 9)) return;
      GP.emit("dust", { x: at.x + out.x * 0.7, y: at.y - r * 0.4, z: at.z + out.z * 0.7, n: N(3), r: r * 0.9, rUp: 0.7, vx: out.x * 0.9, vz: out.z * 0.9, vy: -1.2, vr: 0.7, life: 6.5 + Math.min(5, h * 0.4), size: 0.6 * k, grow: 3 * k, color: c, op: 0.42 * (1 - i / 12), drag: 0.8, buoy: -0.55, turb: 0.6, ground: g });
      soon(S, 0.22 + 0.05 * i, fall);
    };
    fall();
    smoulder(S, at, out, r);
    // (the wind has it along the street: it does not stand before the shop)
    let wx = 0, wz = 0; try { const w = CBZ.weatherWind && CBZ.weatherWind(); if (w) { const l = Math.hypot(w.x, w.z) || 1, s = 0.8 + Math.min(2.2, (+w.speed || 0) * 0.3), t = (w.x * -out.z + w.z * out.x) / l >= 0 ? 1 : -1; wx = -out.z * t * s; wz = out.x * t * s; } } catch (e) {}
    const land = Math.min(3.5, Math.sqrt(h / 4.9) + 0.25);
    for (let j = 0; j < 3; j++) soon(S, land + j * 0.8, function () { GP.emit("dust", { x: at.x + out.x * 2.2 + wx * j, y: g + 0.4, z: at.z + out.z * 2.2 + wz * j, n: N(8 - j * 2), r: 1 + r, rUp: 0.25, vx: out.x * 1.9 + wx * 1.6, vz: out.z * 1.9 + wz * 1.6, vy: 0.15, vr: 2.4, life: 10, size: 1.1 * k, grow: 5.6 * k, color: c, op: 0.34, drag: 0.7, buoy: 0.015, turb: 0.9, ground: g }); });
  }

  /* ============================================================
     AN AEROPLANE GOES IN (city/structural.js airHit). It is not stopped by the
     front: hull and inner wings go through it in their own outline, tilted as
     it was banked, one storey high or two; the outer wings and the fin only
     mark the wall. Behind it the floors in its way are torn, their edges hang;
     on the floors it came through the glass goes, side by side, in the next
     half second; and heavy pieces leave by the far side when they have come
     through (NIST NCSTAR 1-5A; film/refs/air.md 1 to 7).
     o: { x, y, z (the nose at the face), dx, dz, v, span, fus, tail, roll, cls }
     ============================================================ */
  function fromOutline(ax, sg, u, v, r, w0, w1, pts) {
    const m = []; for (const p of pts) m.push([Math.atan2(p[1], p[0]), Math.hypot(p[0], p[1])]);
    m.sort(function (a, b) { return a[0] - b[0]; });
    for (let i = m.length - 1; i > 0; i--) if (m[i][0] - m[i - 1][0] < 0.004) { m[i - 1][1] = Math.max(m[i - 1][1], m[i][1]); m.splice(i, 1); }
    return finishH({ ax: ax, sg: sg, u: u, v: v, w0: w0, w1: w1, a: m.map(function (p) { return p[0]; }), rr: m.map(function (p) { return p[1]; }), r: r, x: null, y: null, max: 0 }, u, v);
  }
  C.air = function (bld, o) {
    const S = structFor(bld, true, { y: o.y, r: o.cls === "small" || o.cls === "heli" ? 1.5 : 6, pad: 1, direct: false });
    if (!S || S.failed) return null;
    S.idle = false; S.hurry = nowT; S.airT = nowT + 6; S.used = nowT;
    if (!S.region.all) { _v3.set(o.x, o.y, o.z).applyMatrix4(S.Linv); { const k = o.cls === "small" || o.cls === "heli" ? 1.5 : 6; wantRefine(S, _v3.y - k, _v3.y + k); } }
    const A = airLine(S, o), ready = S.ready && !S.wantRefine;
    S.pending.push({ k: "air", p: { x: o.x, y: o.y, z: o.z }, o: o, A: A, bld: bld });
    return { through: A.through, exit: A.exit, ready: ready, S: S };
  };
  // where it meets the face, how it lies there, where it would leave
  function airLine(S, o) {
    const iq = S.q.clone().invert(), lp = new THREE.Vector3(o.x, o.y, o.z).applyMatrix4(S.Linv), d = new THREE.Vector3(o.dx, 0, o.dz).applyQuaternion(iq).normalize();
    let ax = 0, sg = 1, best = 1e9;
    for (const q of [[0, 1, S.hw], [0, -1, S.hw], [2, 1, S.hd], [2, -1, S.hd]]) { const dn = d.getComponent(q[0]) * q[1]; if (dn > -0.12) continue; const e = Math.abs(lp.getComponent(q[0]) * q[1] - q[2]) / -dn; if (e < best) { best = e; ax = q[0]; sg = q[1]; } }
    const wf = sg * (ax === 0 ? S.hw : S.hd), dn = d.getComponent(ax), t0 = (wf - lp.getComponent(ax)) / dn, at = lp.clone().addScaledVector(d, t0);
    let T = 1e9, ex = 0, es = 1;
    for (const q of [[0, S.hw], [2, S.hd]]) { const c = d.getComponent(q[0]); if (Math.abs(c) < 1e-3) continue; const t = (Math.sign(c) * q[1] - at.getComponent(q[0])) / c; if (t > 0.5 && t < T) { T = t; ex = q[0]; es = Math.sign(c); } }
    if (T > 1e8) T = 1;
    const out = at.clone().addScaledVector(d, T), w = out.clone().applyMatrix4(S.L);
    return { ax: ax, sg: sg, wf: wf, d: d, at: at, through: T, out: out, ex: ex, es: es, exit: [w.x, w.y, w.z] };
  }
  // a floor torn open: its edge hangs down into the storey under it, on its bars
  function hangSlab(S, x, z, y, r, d) {
    const n = PHONE ? 2 : 4, a0 = rnd() * 6.28, m = S.slabCapMat || S.coreMat;
    for (let k = 0; k < n; k++) {
      const a = a0 + k * 6.2832 / n + (rnd() - 0.5) * 0.7, w = 0.5 + rnd() * 0.8, l = 0.6 + rnd() * r * 0.7, t = 0.7 + rnd() * 0.75, ca = Math.cos(a), sa = Math.sin(a), px = x + ca * r * 1.02, pz = z + sa * r * 1.02;
      const c = tileAt(S, idxIn(S.xs, px), idxIn(S.zs, pz), levelOf(S, y + 0.4)); if (!c || !c.standing || c.hidden || !c.tris) continue;
      const B = new Buf(), h = [l / 2, 0.11, w / 2], mx = px - ca * Math.cos(t) * l / 2, mz = pz - sa * Math.cos(t) * l / 2, my = y - 0.14 - Math.sin(t) * l / 2;
      _wq.setFromEuler(_we.set(0, -a, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), t));
      lumpQ(B, [mx, my, mz], h); patchPut(S, c, m, B);
      const R = new Buf(); for (let i = 0; i < 3; i++) { const e = (i - 1) * w * 0.35, tip = [mx - ca * Math.cos(t) * l / 2 - sa * e, my - Math.sin(t) * l / 2, mz - sa * Math.cos(t) * l / 2 + ca * e], q = [tip[0] - ca * 0.1 + (rnd() - 0.5) * 0.3, tip[1] - 0.25 - rnd() * 0.5, tip[2] - sa * 0.1 + (rnd() - 0.5) * 0.3], s = [q[0] + (rnd() - 0.5) * 0.4, q[1] - 0.1 - rnd() * 0.4, q[2] + (rnd() - 0.5) * 0.4]; bar(R, tip, q, 0.013); bar(R, q, s, 0.012); }
      patchPut(S, c, rebarM(), R);
    }
  }
  function* airCut(S, o, A) {
    const ax = A.ax, sg = A.sg, U = HU[ax], fus = o.fus || 4, small = o.cls === "small" || o.cls === "heli", span = o.span || fus * 9;
    const right = new THREE.Vector3(-A.d.z, 0, A.d.x), dn = A.d.getComponent(ax), cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0);
    // a point of the machine, a to its right and h over its axis, carried along its way to the front
    const on = function (a, h) { const f = a * cr + h * sr, t = -right.getComponent(ax) * f / dn; return [right.getComponent(U) * f + A.d.getComponent(U) * t, h * cr - a * sr]; };
    const // (four storeys and more in the middle: the hull, what it drives before it and the fuel take that much; the slot has to be read from the ground)
      wi = o.cls === "heli" ? fus * 0.7 : span * (small ? 0.3 : 0.35), th = small ? 0.28 : Math.max(0.9, fus * 0.46), hr = small ? fus * 0.6 : Math.max(5.2, fus * 1.4), P = [];
    const j = function (k) { return 1 + (rnd() - 0.5) * k; };
    for (const s of [1, -1]) {
      P.push([wi * j(0.1) * s, th * 0.35], [wi * 0.99 * s, -th * 0.45], [wi * 0.72 * j(0.05) * s, th * 0.8 * j(0.4)], [wi * 0.7 * s, -th * 0.7 * j(0.4)], [hr * (small ? 1.55 : 1.15) * s, th * 1.25], [hr * (small ? 1.5 : 1.12) * s, -th * 1.4]);
      if (!small) P.push([wi * 0.5 * s, -fus * 0.42 * j(0.3)]);            // (an engine hangs there)
      for (const a of [0.35, 0.75, 1.15]) P.push([Math.cos(a) * hr * j(0.24) * s, Math.sin(a) * hr * j(0.24)], [Math.cos(a) * hr * j(0.24) * s, -Math.sin(a) * hr * j(0.24)]);
    }
    P.push([0, hr * j(0.25)], [0, -hr * j(0.2)]);
    const u0 = A.at.getComponent(U), v0 = A.at.y, wf = A.wf, H = fromOutline(ax, sg, u0, v0, hr, Math.min(wf - sg * 1.5, wf + sg * 1.4), Math.max(wf - sg * 1.5, wf + sg * 1.4), P.map(function (p) { return on(p[0], p[1]); }));
    const K = { H: H, ax: ax, sg: sg, wf: wf, r: hr }, wx = function (p) { const q = p.clone().applyMatrix4(S.L); return { x: q.x, y: q.y, z: q.z }; }, dw = A.d.clone().applyQuaternion(S.q), out = new THREE.Vector3(ax === 0 ? sg : 0, 0, ax === 2 ? sg : 0).applyQuaternion(S.q);
    // the floors: how much of each piece is left standing is for the load path, and the steel round a slot carries what the slot carried
    (S.slots || (S.slots = [])).push(H);
    const res = yield* pierceG(S, H, { keep: 0.5 }), gate = wx(A.at);
    S.capMul = Math.max(S.capMul, small ? 1.3 : 2.6);
    pall(S, gate.x, gate.y - 1, gate.z, small ? 0.4 : 0.9, small ? 2 : 4.5);
    for (const q of small ? [[0, hr]] : [[0, hr * 0.9], [wi * 0.55, th * 1.6], [-wi * 0.55, th * 1.6]]) {
      const p = on(q[0], 0), one = wallSolid(S, ax, sg, u0 + p[0], v0 + p[1], q[1] * (q[0] ? 2 : 1), q[1]); if (!one) continue;
      const w = A.at.clone(); w.setComponent(U, u0 + p[0]); w.y = v0 + p[1]; const c = wx(w);
      work.unshift(function () { breakSolids(S, [one], c, { x: dw.x, y: 0.05, z: dw.z }, 2, null, 6, true); });
    }
    if (CBZ.cityShatter) { const g = gate; soon(S, 0.12, function () { try { CBZ.cityShatter(g.x, g.z, small ? 7 : Math.max(S.w, S.d) * 0.75 + 4, { power: small ? 0.7 : 1.7, blast: true, y: g.y }); } catch (e) {} }); }
    yield;
    // ---- inside: the floor plates in its way
    const deep = small ? Math.min(4, A.through * 0.4) : Math.min(A.through - 1.5, 26), rows = small ? [[0, 1.4]] : [[0, fus * 0.75], [wi * 0.5, 1.7], [-wi * 0.5, 1.7]];
    let holes = PHONE ? 6 : 17; const room = [];
    for (const q of rows) for (let t = 1.6 + rnd(); t < (q[0] ? deep * 0.45 : deep) && holes > 0; t += 2.6 + rnd() * 2.4) {
      const h = on(q[0], 0), p = A.at.clone().addScaledVector(A.d, t); p.setComponent(U, p.getComponent(U) + h[0]); p.y += h[1];
      if (Math.abs(p.x) > S.hw - 0.8 || Math.abs(p.z) > S.hd - 0.8) continue;
      if (!q[0]) room.push(p.clone());
      for (const s of small || q[0] ? [levelOf(S, p.y), levelOf(S, p.y) + 1] : [levelOf(S, p.y), levelOf(S, p.y) + 1, levelOf(S, p.y) + 2, levelOf(S, p.y) - 1]) {
        const y = s * S.FH; if (s < 1 || s >= S.ns || Math.abs(y - p.y) > (q[0] ? 1.6 : Math.max(fus * 0.75, hr * 0.9 - t * 0.35)) || rnd() > 0.85 - t / deep * 0.35) continue;
        holes--; const r = q[1] * (1 - t / deep * 0.4) * (0.75 + rnd() * 0.5), F = star(1, 1, p.x, p.z, r, y - SL - 0.14, y + 0.12, { n: PHONE ? 10 : 15, wild: 0.36 });
        yield* pierceG(S, F, { keep: 0.6, mark: false }); hangSlab(S, p.x, p.z, y, r, A.d); yield;
      }
    }
    for (const p of room) { const ms = yield* smashRoom(S, p, small ? 2 : 3.2); if (ms) { const c = wx(p); work.push(function () { shatterMeshes(S, ms, S.L, c, { x: dw.x, y: 0.2, z: dw.z }, 1.4, null, 3, null, false); }); } }
    const L = []; for (const q of S.levels[levelOf(S, v0)].concat(S.levels[Math.max(0, levelOf(S, v0) - 1)] || [], S.levels[Math.min(S.ns, levelOf(S, v0) + 1)] || [])) if (q.gb && q.gb[ax * 2 + 1] > H.w0 && q.gb[ax * 2] < H.w1) L.push(q);
    yield* dressHole(S, Object.assign({ slot: true }, K), Array.from(new Set(L)));
    // scratches where the outer wings and the fin only touched
    for (const q of small ? [] : [[wi * 1.22, 0, 1.1], [wi * 1.46, 0, 0.8], [-wi * 1.22, 0, 1.1], [-wi * 1.46, 0, 0.8], [0, (o.tail || fus * 1.6) * 0.75, 1], [0, (o.tail || fus * 1.6), 0.7]]) {
      const p = on(q[0], q[1]), w = star(ax, sg, u0 + p[0], v0 + p[1], q[2] * 0.5, H.w0, H.w1, { n: 9, wild: 0.4 }); if (Math.abs(u0 + p[0]) > (U === 0 ? S.hw : S.hd) - 0.6) continue;
      const M = L.concat(S.levels[Math.min(S.ns, levelOf(S, v0 + p[1]))]); yield* sootG(S, w, Array.from(new Set(M)), q[2] * 1.6);
      if (rnd() < 0.6) yield* pierceG(S, star(ax, sg, u0 + p[0], v0 + p[1], q[2] * 0.33, wf - sg * 0.3 < wf ? wf - 0.3 : wf - 0.9, wf - sg * 0.3 < wf ? wf + 0.9 : wf + 0.3, { n: 9, wild: 0.45 }), { keep: 0.9, mark: false });
    }
    yield* sootG(S, H, Array.from(new Set(L)), hr * (small ? 2.4 : 1.9));
    // panels, pieces of floor and glass go on coming off the edge for the better part of a minute
    if (!small) { let g = S.gy; try { g = CBZ.floorAt ? +CBZ.floorAt(gate.x + out.x * 4, gate.z + out.z * 4, gate.y - 5) : g; } catch (e) {} spill(S, gate, out, Math.max(0, gate.y - (isFinite(g) ? g : S.gy)), 2.4, [bareM(S), S.coreMat], 42); }
    for (const p of room.slice(0, PHONE ? 2 : 4)) yield* burnRoom(S, p, small ? 3 : 5.5);
  }
  // it comes out behind: glass first, then the wall, then what was in it
  function* airOut(S, o, A) {
    const ax = A.ex, sg = A.es, U = HU[ax], fus = o.fus || 4, wf = sg * (ax === 0 ? S.hw : S.hd), r = Math.min(5.2, fus * 0.95), H = star(ax, sg, A.out.getComponent(U), A.out.y, r, Math.min(wf - sg * 1.2, wf + sg * 1.4), Math.max(wf - sg * 1.2, wf + sg * 1.4), { n: PHONE ? 12 : 20, wild: 0.36 });
    (S.slots || (S.slots = [])).push(H);
    yield* pierceG(S, H, { keep: 0.5 });
    const w = A.out.clone().applyMatrix4(S.L), out = new THREE.Vector3(ax === 0 ? sg : 0, 0, ax === 2 ? sg : 0).applyQuaternion(S.q), one = wallSolid(S, ax, sg, H.u, H.v, r * 0.9);
    if (one) work.unshift(function () { breakSolids(S, [one], { x: w.x, y: w.y, z: w.z }, { x: out.x, y: 0.1, z: out.z }, 2.2, new THREE.Vector3(out.x * 9, 1, out.z * 9), 6, true); });
    let g = S.gy; try { g = CBZ.floorAt ? +CBZ.floorAt(w.x + out.x * 2, w.z + out.z * 2, w.y) : g; } catch (e) {}
    spill(S, w, out, Math.max(0, w.y - g), 2.2, [bareM(S), S.coreMat], 42); holeDust(S, w, out, 2.2, Math.max(1, w.y - g));
    yield;
    const K = { H: H, ax: ax, sg: sg, wf: wf, r: r, slot: true }, L = []; for (let s = levelOf(S, H.v0); s <= levelOf(S, H.v1); s++) for (const c of S.levels[s]) if (c.gb && c.gb[ax * 2 + 1] > H.w0 && c.gb[ax * 2] < H.w1) L.push(c);
    yield* dressHole(S, K, L); yield* sootG(S, H, L, r * 2.2);
  }
  function giveWay(S, list) {
    for (const c of list) if (c.standing && c.kind === 0 && c.hp < 0.3 && !c.going) {
      c.going = true;
      soon(S, 0.35 + rnd() * 1.1, function () { c.going = false; if (c.standing && c.hp < 0.3) { crush(S, c); fray(S, c); } });
    }
  }
  // plaster and bricks go on falling from the broken edge for a while
  function trickle(S, at, r, col) {
    let k = PHONE ? 6 : 12;
    const next = function () {
      if (S.disposed || --k < 0) return;
      const a = (rnd() * 0.8 + 0.1) * 3.1416;
      _v3.set(at.x + (rnd() - 0.5) * 0.3, at.y + Math.sin(a) * r * 0.9, at.z).applyMatrix4(S.L);
      try { CBZ.debris.chips(_v3.x, _v3.y, _v3.z, { material: S.coreMat, count: 2 + (rnd() * 4 | 0), power: 0.35, dir: { x: 0, y: -1, z: 0 }, dust: rnd() < 0.4 }); } catch (e) {}
      if (k === 8 && CBZ.sfx) CBZ.sfx("rumble", { volume: 0.25, dist: camTo(S) });
      soon(S, 0.25 + rnd() * 0.9, next);
    };
    if (CBZ.debris && CBZ.debris.chips) soon(S, 0.5, next);
  }
  function camTo(S) { const p = CBZ.camera && CBZ.camera.position; return p ? Math.hypot(p.x - S.ox, p.z - S.oz) : 0; }

  // a square of the building's wall, half-side k, as a world box in the face it wears there (null: a house turned off the axes)
  function wallSolid(S, ax, sg, u, v, k, k2) {
    if (ax === 1 || !CBZ.debris || !CBZ.debris.shatterBox) return null;
    const c = chunkAt(S, ax === 0 ? sg * (S.hw - 0.2) : u, v, ax === 0 ? u : sg * (S.hd - 0.2)), q = c && c.kind === 0 ? solidBoxes(S, c) : null;
    if (!q || !q.length) return null;
    if (Math.abs(S.sin) > 0.02) {
      const f = sg * (ax === 0 ? S.hw : S.hd), g = f - sg * WT, h = k2 || k, a = Math.min(f, g), b = Math.max(f, g), v0 = Math.max(0, v - h);
      return turnSolid(ax === 0 ? [a, b, v0, v + h, u - k, u + k] : [u - k, u + k, v0, v + h, a, b], q[0].mat);
    }
    const cs = S.cos < 0 ? -1 : 1, w1 = sg * (ax === 0 ? S.hw : S.hd), w0 = w1 - sg * WT, h = k2 || k, X = ax === 0 ? [w0, w1] : [u - k, u + k], Z = ax === 0 ? [u - k, u + k] : [w0, w1];
    for (const L of [X, Z]) { L[0] *= cs; L[1] *= cs; L.sort(function (a, b) { return a - b; }); }
    return { minX: S.ox + X[0], maxX: S.ox + X[1], minY: S.gy + Math.max(0, v - h), maxY: S.gy + v + h, minZ: S.oz + Z[0], maxZ: S.oz + Z[1], mat: q[0].mat };
  }

  /* ONE ROUND, ONE WALL (applyDamage's front half for a direct hit).
     fx = { W kg TNT, ke kg TNT of its speed, dirx, dirz } */
  /* A round's work runs on the frames after it (runActs), a piece of wall at a
     time inside a budget: the hole first, then the glass, the room, the soot. */
  const ACT_MS = PHONE ? 2 : 4;
  function runActs(S) {
    const A = S.acts, t0 = performance.now(), ms = bud(S.airT > nowT ? ACT_MS * 1.5 : ACT_MS);
    while (A.length && performance.now() - t0 < ms) {
      let d = true;
      try { d = A[0].next().done; } catch (e) { console.warn("[collapse] strike", e); }
      if (d) A.shift();
    }
  }
  function holeOf(S, p, dir, fx) {
    const lp = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(S.Linv);
    const n = new THREE.Vector3(dir ? dir.x : 0, dir ? dir.y : 0, dir ? dir.z : 1).applyQuaternion(S.q.clone().invert());
    const ax = Math.abs(n.y) > 0.7 ? 1 : Math.abs(n.x) > Math.abs(n.z) ? 0 : 2, sg = n.getComponent(ax) < 0 ? -1 : 1;
    const Law = CBZ.blastLaw, W = Math.max(0.05, fx.W || 0);
    const r = Math.max(0.3, Math.min(2.6, (Law ? Law.breachRadius(W + (fx.ke || 0), 0.35) : 0.5) * 1.5 * (ax === 1 ? 0.85 : 1) * (HOLE_MAT[S.material] || 1)));
    const U = HU[ax], V = HV[ax], wf = ax === 1 ? lp.y : ax === 0 ? sg * S.hw : sg * S.hd;
    const deep = wf - sg * (ax === 1 ? 0.6 : 0.8), far = wf + sg * (ax === 1 ? 2.5 : 1.3);
    let v = lp.getComponent(V);
    if (ax !== 1) v = Math.max(v, r * 0.55 + 0.05);                // (it cannot be cut into the pavement)
    // (a charge somebody set by hand, chest high on a street wall, is there to walk through)
    if (fx.door && ax !== 1 && r > 0.75 && v - r < 0.7) v = Math.min(v, r * 0.86);
    return { H: star(ax, sg, lp.getComponent(U), v, r, Math.min(deep, far), Math.max(deep, far), ax !== 1 && r > 0.42 && COURSE[S.material] ? { course: PHONE ? [Math.max(0.26, COURSE[S.material][0]), COURSE[S.material][1]] : COURSE[S.material] } : { n: PHONE ? 12 : 18, wild: 0.3 }), lp: lp, r: r, ax: ax, sg: sg, wf: wf, W: W };
  }
  /* THE HOLE BEFORE THE HOLE. A house nobody aimed at (a stray round, a bomb
     beside it) is not cut yet when it is hit, and on a phone that takes a
     second or two: it stood whole in the dust till then. Its hole is known,
     though: the same star, cracks and all, stands on the wall black, as an
     opening is black by day, until the wall behind it is opened to the same
     line. */
  function card(S, K) {
    const H = K.H, U = HU[H.ax], V = HV[H.ax], n = H.a.length, P = [], N = [], q = K.wf + K.sg * (H.ax === 1 ? 0.04 : 0.14);          // (past the courses and the cladding of the face)
    const pt = function (u, v) { const p = [0, 0, 0]; p[H.ax] = q; p[U] = H.u + u; p[V] = H.v + v; P.push(p[0], p[1], p[2]); N.push(H.ax === 0 ? K.sg : 0, H.ax === 1 ? 1 : 0, H.ax === 2 ? K.sg : 0); };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; pt(0, 0); pt(H.x[i], H.y[i]); pt(H.x[j], H.y[j]); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    const m = new THREE.Mesh(g, cardM()); m.matrixAutoUpdate = false; m.matrix.copy(S.L); m.renderOrder = 3; m.name = "collapseCard";
    (S.D.root || CBZ.scene).add(m); m.updateMatrixWorld(true);
    (S.cards || (S.cards = [])).push(m);
    return m;
  }
  let _cardM = null;
  function cardM() { return _cardM || (_cardM = Object.assign(new THREE.MeshLambertMaterial({ color: 0x15120f, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), { name: "collapseCard", _shared: true })); }
  function uncard(S, m) { if (!m) return; const i = S.cards ? S.cards.indexOf(m) : -1; if (i >= 0) S.cards.splice(i, 1); if (m.parent) m.parent.remove(m); m.geometry.dispose(); }
  function* strikeWall(S, p, dir, fx) {
    const K = fx.hole || holeOf(S, p, dir, fx), H = K.H, lp = K.lp, r = K.r, ax = K.ax, sg = K.sg, wf = K.wf, W = K.W, U = HU[ax], v = H.v;
    // Replay the actual perforation, collider surgery and charred edge. The
    // burst, delayed failures and falling pieces happened before we got here.
    if (fx.historical) {
      const cut = yield* pierceG(S, H, { historical: true });
      if (ax !== 1) yield* sootG(S, H, cut.chunks, r * 2.1);
      return;
    }
    // the round's own way in: the room a stride or two behind the wall
    const d = new THREE.Vector3(fx.dirx || 0, 0, fx.dirz || 0).applyQuaternion(S.q.clone().invert());
    if (ax === 1) d.set(0, -1, 0); else if (d.lengthSq() < 1e-4 || d.getComponent(ax) * sg > -0.15) { d.set(0, 0, 0); d.setComponent(ax, -sg); }
    d.normalize();
    const room = new THREE.Vector3(lp.x, lp.y, lp.z).addScaledVector(d, 1.9);
    const one = wallSolid(S, ax, sg, lp.getComponent(U), v, r * 0.8);        // the wall that is in it: one solid, through its thickness
    const res = yield* pierceG(S, H, { flesh: !one });
    uncard(S, fx.card);
    yield;
    const at = new THREE.Vector3(p.x, p.y, p.z), dw = d.clone().applyQuaternion(S.q);
    const m = Math.max(0.5, res.area * WT * S.m.rho), pw = Math.min(2.2, 0.8 + Math.cbrt(W) * 0.6), inM = res.meshes;
    // (its back leaf goes into the room, its face out into the street)
    if (one && res.area > 0.1) work.unshift(function () { breakSolids(S, [one], at, { x: dw.x, y: 0.1, z: dw.z }, pw, null, m, true); });
    const wide = fx.took ? Math.min(2.6, r + 0.45 * Math.sqrt(fx.took)) : r;       // (whole bays went with it)
    if (ax !== 1 && (res.area > 0.1 || fx.took)) { const o = new THREE.Vector3(ax === 0 ? sg : 0, 0, ax === 2 ? sg : 0).applyQuaternion(S.q), q = { x: at.x, y: S.gy + H.v, z: at.z }; let g = S.gy; try { g = CBZ.floorAt ? +CBZ.floorAt(q.x + o.x * 1.2, q.z + o.z * 1.2, q.y) : g; } catch (e) {} spill(S, q, o, Math.max(0, q.y - g), wide, [bareM(S), S.coreMat]); holeDust(S, q, o, wide, Math.max(0.5, q.y - g)); }
    else if (inM) work.unshift(function () { shatterMeshes(S, inM, S.L, at, { x: dw.x, y: 0.1, z: dw.z }, pw, null, m, null, true); });
    // what the blast throws back at whoever fired it
    if (res.area > 0.1 && CBZ.debris) { try { CBZ.debris.chips(p.x, p.y, p.z, { material: S.coreMat, count: PHONE ? 10 : 26, power: 1 + Math.cbrt(W) * 0.4, dir: { x: -dw.x, y: 0.35, z: -dw.z } }); } catch (e) {} }
    giveWay(S, res.chunks);
    if (ax !== 1) trickle(S, new THREE.Vector3(ax === 2 ? H.u : wf, H.v, ax === 2 ? wf : H.u), r);
    // the burst comes out of the windows of that floor
    const G = 3 + 2.2 * Math.cbrt(W), s = levelOf(S, lp.y);
    let jets = PHONE ? 3 : 7;
    for (const c of S.levels[s]) {
      if (c.kind !== 0 || !c.standing || c.hidden || !(c.glA > 0.1)) continue;
      const dd = Math.hypot(c.cx - room.x, c.cz - room.z);
      if (dd > G) continue;
      let had = 0;
      yield* eachTriG(S, c, [-1e9, 1e9, -1e9, 1e9, -1e9, 1e9], function () { had++; return []; }, isGlass);
      for (const gp of c.panes || []) if (!gp.shattered) { gp.shattered = true; if (gp.col) S.deadCols.push(gp.col); had++; if (CBZ.cityPaneTeeth) { CBZ.cityPaneTeeth(gp, { x: p.x, y: p.y, z: p.z, wave: true }); if (gp.teethIds) (c.teeth || (c.teeth = [])).push(gp); } }
      if (!had || jets-- <= 0) continue;
      const o = OUTN[c.f], fp = facePlane(S, c.f);
      _v3.set(c.f < 2 ? c.cx : fp + o[0] * 0.3, c.s * S.FH + S.FH * 0.45, c.f < 2 ? fp + o[2] * 0.3 : c.cz).applyMatrix4(S.L);
      const q = { x: _v3.x, y: _v3.y, z: _v3.z }, w = new THREE.Vector3(o[0], 0.05, o[2]).applyQuaternion(S.q);
      soon(S, 0.02 + dd * 0.012, function () {
        try {
          if (CBZ.debris) CBZ.debris.chips(q.x, q.y, q.z, { kind: "glass", count: PHONE ? 6 : 14, power: 1.2, dir: { x: w.x, y: 0.05, z: w.z }, dust: false });
          if (CBZ.cityDustKick) CBZ.cityDustKick(q.x, q.y, q.z, 0.7, dustCol(S), { dirx: w.x, dirz: w.z, speed: 5 });
        } catch (e) {}
      });
    }
    if (ax !== 1 || S.ns > 1) {
      const ms = yield* smashRoom(S, room, 1.5 + 0.9 * Math.cbrt(W));
      if (ms) {
        _v3.copy(room).applyMatrix4(S.L);
        const c = { x: _v3.x, y: _v3.y, z: _v3.z };
        work.push(function () { shatterMeshes(S, ms, S.L, c, { x: -dw.x, y: 0.25, z: -dw.z }, 1.1, null, 2, null, false); });
      }
    }
    if (ax !== 1) {
      const lv = new Set([levelOf(S, H.v), levelOf(S, H.v + r * 3.4), levelOf(S, H.v - r * 3.4)]), L = [];
      lv.forEach(function (k) { for (const c of S.levels[k]) if (c.gb && c.gb[U * 2 + 1] > H.u - r * 3.6 && c.gb[U * 2] < H.u + r * 3.6 && c.gb[ax * 2 + 1] > H.w0 && c.gb[ax * 2] < H.w1) L.push(c); });
      yield* dressHole(S, K, L);
      yield* sootG(S, H, L, r * 1.9);
      yield* burnRoom(S, room, 2.1 + r * 1.5 + (wide - r) * 1.6);
    }
  }

  /* A MACHINE THROUGH A WALL. `at` where its nose is on the building, (dx, dz) the way it goes, o = { w, h, mass t, v m/s,
     push: kJ a tonne its engine adds while it goes through (none said: 4, a tank's), F: the face it folds (city/crashphys.js; none:
     a hull), E: kJ, if its movement is not all of it, out: filled with what the law said }. Whether the wall holds is
     city/crashphys.js wallTakes, by what it is built of and how much of it is window, asked BEFORE anything is cut; a wall that
     held has lost something, and the next blow there finds it weaker. Its own outline goes out of whatever stands within a stride
     of the nose: the wall, then the partitions and the furniture as it comes to them. Returns the share of its speed it keeps,
     0 when the wall holds it, null while the building is still being cut (ask again next frame). */
  const _rw = { mat: "", h: 0, w: 0, left: 1, open: 0 }, _rf = { w: 0, h: 0, F: null, E: 0 }, _ro = {};
  function meets(bld, at, dx, dz, wide, h) {
    let D = bld._ramD; if (!D || D.grp !== bld.group) { D = norm(bld); if (!D) return null; try { bld._ramD = D; } catch (e) {} D.mat = C.profile(D).material; D.worn = new Map(); }
    D.grp.updateWorldMatrix(true, false); const e = D.grp.matrixWorld.elements, a = Math.atan2(e[8], e[0]), c = Math.cos(a), n = Math.sin(a), X0 = at.x - D.ox, Z0 = at.z - D.oz;
    const lx = X0 * c - Z0 * n, lz = X0 * n + Z0 * c, ly = at.y - D.gy, ex = dx * c - dz * n, ez = dx * n + dz * c, X = Math.abs(ex) > Math.abs(ez), u = X ? lz : lx, w = X ? lx : lz, H = (X ? D.w : D.d) / 2;
    const f = Math.abs(w + H) < Math.abs(w - H) ? (X ? 2 : 0) : (X ? 3 : 1), skin = Math.abs(Math.abs(w) - H) < 1.6;
    let open = 0; if (skin) for (const q of D.openings || []) if (q && q.s === f) open += Math.max(0, Math.min(q.t1, u + wide) - Math.max(q.t0, u - wide)) * Math.max(0, Math.min(q.y1, ly + h) - Math.max(q.y0, ly));
    D.key = (s) => (skin ? f : 9) + ":" + Math.round((u + s) / 3) + ":" + Math.floor(ly / 3); const k = D.key(0); _rw.mat = skin ? D.mat : "timber"; _rw.w = 99; _rw.h = h; _rw.open = Math.min(1, open / (2 * wide * h)); _rw.left = (skin ? 1 : 0.6) * (1 - (D.worn.get(k) || 0)); D.at = k; return D;
  }
  C.ram = function (bld, at, dx, dz, o) {
    if (!CBZ.CONFIG.COLLAPSE_V2 || !CBZ.crashPhys) return 0;
    const wide = o.w / 2 + 0.22, kg = o.mass * 1000, out = o.out || _ro, push = o.mass * (o.push == null ? 4 : o.push), E = o.E != null ? o.E : 0.5 * o.mass * o.v * o.v + push, D = meets(bld, at, dx, dz, o.w / 2, Math.min(2.2, o.h * 0.8));
    if (!D) return 0; _rf.w = o.w; _rf.h = Math.min(2.2, o.h * 0.8); _rf.F = o.F || null; _rf.E = E;
    let S = structFor(bld, false); if (S && S.failed) return 0;
    if (!CBZ.crashPhys.wallTakes(_rw, kg, o.v, _rf, out).breaks) { if (out.part > 0.3 && !(nowT - D.wornT < 0.5)) { D.wornT = nowT; D.worn.set(D.at, Math.min(0.8, (D.worn.get(D.at) || 0) + 0.45 * out.part * out.part)); } return 0; }
    const law = Math.max(0.15, out.keep);
    if (!S) S = structFor(bld, true, { y: at.y + 1, r: 1, direct: true }); if (!S || S.failed) return 0;
    if (!S.ready || S.wantRefine) { S.used = nowT; S.hurry = nowT; S.atWall = nowT; return null; }
    if (!S.region.all) { const y = at.y - S.gy; wantRefine(S, y, y + o.h); if (S.wantRefine) { S.hurry = S.atWall = nowT; return null; } }
    swap(S); S.idle = false; S.used = nowT;
    const lp = _v3.set(at.x, at.y, at.z).applyMatrix4(S.Linv).clone(), d = new THREE.Vector3(dx, 0, dz).applyQuaternion(S.q.clone().invert());
    const ax = Math.abs(d.x) > Math.abs(d.z) ? 0 : 2, sg = d.getComponent(ax) > 0 ? -1 : 1, U = HU[ax];
    const w = lp.getComponent(ax), top = o.h + 0.25, slant = Math.abs(d.getComponent(ax === 0 ? 2 : 0)) * 1.2;
    const a = w + sg * 1.6, b = w - sg * 1.25;
    const H = star(ax, sg, lp.getComponent(U), lp.y + top / 2 - 0.35, wide, Math.min(a, b), Math.max(a, b), { n: 15, rect: [wide + slant, top / 2 + 0.4] });
    H.rect = [wide + slant, top / 2 + 0.4];
    const face = Math.abs(w - (ax === 0 ? -sg * -S.hw : -sg * -S.hd)) < 1.2, one = face ? wallSolid(S, ax, sg, lp.getComponent(U), H.v, wide * 0.9, top * 0.42) : null;
    const res = pierce(S, H, { flesh: !one });
    // the boxes round it go now: whoever broke it is in it already. The wall takes for what was cut of it, and what is gone here is gone
    flushWorld(S, true);
    if (!res.meshes && !res.area) return 1;
    const keep = 1 - (1 - law) * Math.max(0.05, Math.min(1, res.area / Math.max(0.6, 1.3 * wide * _rw.h * (1 - _rw.open)))); if (face) for (const s of [-1, 1]) D.worn.set(D.key(s * wide * 0.6), 0.85);
    const ms = res.meshes, p = { x: at.x, y: at.y + o.h * 0.5, z: at.z };
    const rv = new THREE.Vector3(dx, 0, dz).multiplyScalar(o.v * 0.6);
    if (one) work.unshift(function () { breakSolids(S, [one], p, { x: dx, y: 0.12, z: dz }, Math.min(1.8, 0.6 + o.v * 0.09), rv, Math.max(1, res.area * WT * S.m.rho), true); });
    else if (ms) work.unshift(function () { shatterMeshes(S, ms, S.L, p, { x: dx, y: 0.12, z: dz }, Math.min(1.8, 0.6 + o.v * 0.09), rv, Math.max(1, res.area * WT * S.m.rho), null, true); });
    giveWay(S, res.chunks);
    // (the way in through the front: broken bricks round it, a heap at the foot, dust out into the street)
    if (face && res.area > 1) {
      const out = new THREE.Vector3(ax === 0 ? sg : 0, 0, ax === 2 ? sg : 0).applyQuaternion(S.q), q = { x: at.x + out.x * 0.3, y: at.y + o.h * 0.6, z: at.z + out.z * 0.3 };
      spill(S, q, out, o.h * 0.6, 0.85, [bareM(S), S.coreMat], 2.5);
      S.acts.push(dressHole(S, { H: H, ax: ax, sg: sg, wf: ax === 0 ? sg * S.hw : sg * S.hd, r: Math.max(0.9, wide * 0.8), slot: true }, res.chunks || []));
    }
    if (res.area > 0.5) {
      trickle(S, new THREE.Vector3(ax === 2 ? H.u : w, H.v, ax === 2 ? w : H.u), top / 2);
      try { if (CBZ.cityDustKick) CBZ.cityDustKick(at.x, at.y + 1, at.z, 1.5, dustCol(S)); if (CBZ.sfx) CBZ.sfx("collapse", { volume: 0.5, dist: camTo(S) }); } catch (e) {}
    }
    S.used = nowT;
    return keep;
  };
  /* THE CUT AHEAD OF THE HIT: a round in the air, a gun laid on a house, a
     tank rolling at one. The building is cut in the frames before, unseen
     (nothing is swapped); if nothing comes of it the cut is thrown away. */
  // (pad: how many storeys either side are cut fine; air: it is wanted within the second)
  C.prepare = function (bld, y, r, pad, air) {
    if (!CBZ.CONFIG.COLLAPSE_V2) return false;
    let S = structFor(bld, false);
    if (S) { S.used = nowT; if (air) S.airT = nowT + 1; return S.ready; }
    // one cut ahead at a time, and one kept ready besides it at most
    let old = null, n = 0;
    for (const q of structs) if (q.idle && !q.swapped) { if (q.gen && nowT - q.used < 3) return false; n++; if (!old || q.used < old.used) old = q; }
    if (n >= (PHONE ? 1 : 2)) { if (nowT - old.used < 2) return false; dispose(old, true); }
    if (PHONE && structs.length >= 3) return false;
    S = structFor(bld, true, { y: y, r: r || 2, direct: !air, pad: pad });
    if (S) { if (air) { S.airT = nowT + 1; S.hurry = nowT + 1; } S.idle = true; S.used = nowT; }
    return false;
  };


  /* ============================================================
     5. THE FALL — rigid bodies made of chunks.

     A body is a set of chunks drawn as one merged mesh per material per
     level group (so a pancake can shed its bottom storey without rebuilding
     the rest). Its frame is the building's own axes about its centre of
     mass, so a body split off another body, or off the standing building,
     is just a different subset of the same building-local geometry.

     Contacts are at the body's hull points against: the ground (and any
     undermined hole in it), the standing chunks of every cut building
     (the stump a block tips over, the storey a pancake crushes), the
     world's colliders (other buildings, settled rubble), and crushed cars.
     ============================================================ */
  let nowT = 0;
  function awake() { return bodies.length; }

  /* THE WORK QUEUE. What costs real milliseconds -- copying a falling block's
     geometry out of the standing meshes, cutting a chunk into Voronoi pieces
     -- is queued and run inside a per-frame budget, so a storey failing all at
     once is spread over a few frames instead of landing on one. The physics
     never waits: a body falls from the frame it detached; its picture is
     taken over from the standing building part by part, and a chunk keeps
     being drawn where it stood until its pieces exist. */
  /* Two queues. FIRST: what is on screen in the wrong place until it runs (a
     falling block's parts still drawn where they stood, a broken body frozen
     in the air, a shed storey). It always goes before the pieces. THEN: the
     pieces. A backlog of pieces longer than the device can cut (a whole
     tower's storeys crushed in one tick) is worked off the front as dust and
     grit, so no chunk waits seconds to break. */
  const workHi = [], work = [], workIdle = [];   // (idle: tidying, when nothing else waits)
  const WORK_MS = PHONE ? 1.5 : TABLET ? 4 : 6;
  const BACKLOG = PHONE ? 16 : TABLET ? 28 : 48;
  let workLate = 0;
  function runWork(budget) {
    const t0 = performance.now();
    let n = 0;
    while (workHi.length && (n === 0 || performance.now() - t0 < budget)) {
      const f = workHi.shift();
      n++;
      try {
        // (a job that hands back its steps — or IS a generator — is run as far
        // as the frame goes, and resumes right where it yielded next frame)
        const g = f && f.next ? f : f();
        if (g && g.next) { let d = false; do d = g.next().done; while (!d && performance.now() - t0 < budget); if (!d) { workHi.unshift(g); break; } }
      } catch (e) { console.warn("[collapse] work", e); }
    }
    while (work.length && (n === 0 || performance.now() - t0 < budget)) {
      const f = work.shift();
      try { f(false); } catch (e) { console.warn("[collapse] work", e); }
      n++;
    }
    while (work.length > BACKLOG) {
      const f = work.shift();
      try { f(true); } catch (e) {}
    }
    while (!work.length && !workHi.length && workIdle.length && performance.now() - t0 < budget) {
      const f = workIdle.shift();
      try { f(); } catch (e) {}
    }
  }
  // a part's picture: its chunks' own geometry about its body's centre
  // (in steps while nobody waits for it: runWork; whoever needs it now runs it to its end)
  function buildPart(p) { const g = p.gen || partSteps(p); p.gen = null; while (!g.next().done); }
  function partJob(p) { return function () { if (p.meshes) return null; if (!p.gen) p.gen = partSteps(p); return p.gen; }; }
  /* NOTHING STICKS OUT OF A BLOCK FOR THIRTY METRES. Outside the storeys that were hit a rail of the front and a floor are one
     piece for the whole front, filed under one bay. When the other bays had gone the block came down with ten floors' rails
     standing in the air like needles. What reaches past the bays the block has is drawn back to them, each to a length of its
     own, and a floor whose front has gone ends short of where it was. */
  function tidyEnds(S, chunks, made, off) {
    if (chunks.length < 12) return;
    const at = new Map(), n4 = S.nWall;
    for (const c of chunks) if (c.kind === 0) { const k = c.s * 4 + c.f; let a = at.get(k); if (!a) at.set(k, a = { on: new Uint8Array(n4[c.f]), n: 0, e: null }); a.on[c.j] = 1; a.n++; }
    // for a level and a side: how far along it something stands at both ends
    const run = function (s, f) {
      const a = at.get(s * 4 + f), L = f < 2 ? S.xs : S.zs, h = f < 2 ? S.hw : S.hd;
      if (!a) return null;
      if (!a.e) { let i = 0, j = a.on.length - 1; while (!a.on[i]) i++; while (!a.on[j]) j--; const r = function (v) { return v * 1.6 - 0.5; }; a.e = [i === 0 ? -h - 2 : L[i] - r(rnd()), j === a.on.length - 1 ? h + 2 : L[j + 1] + r(rnd())]; }
      return a.e;
    };
    const lim = new Map(), box = function (s) {
      let b = lim.get(s); if (b) return b;
      const E = function (f) { const a = at.get(s * 4 + f); return a && a.n >= n4[f] * 0.5 ? 1e3 : null; }, q = function (h) { return h - 2.2 - 2.4 * rnd(); };
      b = [E(2) || q(S.hw), E(3) || q(S.hw), E(0) || q(S.hd), E(1) || q(S.hd)]; lim.set(s, b); return b;
    };
    for (const ms of made) {
      const A = ms.geometry.attributes.position, P = A.array; let hit = false;
      for (let i = 0; i < P.length; i += 9) {
        const s = levelOf(S, (P[i + 1] + P[i + 4] + P[i + 7]) / 3 + off.y);
        for (let k = i; k < i + 9; k += 3) {
          let x = P[k] + off.x, z = P[k + 2] + off.z; const b = box(s), x0 = x, z0 = z;
          const e = S.hd - Math.abs(z) < 0.9 ? run(s, z < 0 ? 0 : 1) : null, g = S.hw - Math.abs(x) < 0.9 ? run(s, x < 0 ? 2 : 3) : null;
          if (e && !g) x = Math.min(e[1], Math.max(e[0], x));
          if (g && !e) z = Math.min(g[1], Math.max(g[0], z));
          if (!e && !g) { x = Math.min(b[1], Math.max(-b[0], x)); z = Math.min(b[3], Math.max(-b[2], z)); }
          if (x !== x0 || z !== z0) { P[k] = x - off.x; P[k + 2] = z - off.z; hit = true; }
        }
      }
      if (hit) ms.geometry.boundingSphere = ballOf(P);
    }
  }
  /* The same on what still stands: when bays of a coarse storey have gone, the rails its other bays hold end where those do.
     A side of a storey at a time, inside the frame's budget. */
  function trimRails(S, ms) {
    const t0 = performance.now(), Q = S.railQ;
    for (const key of Q) {
      Q.delete(key);
      const s = key >> 2, f = key & 3, U = f < 2 ? 0 : 2, L = f < 2 ? S.xs : S.zs, n = S.nWall[f], h = f < 2 ? S.hw : S.hd;
      let i = 0, j = n - 1; while (i < n && !wallAt(S, f, i, s).standing) i++; while (j >= 0 && !wallAt(S, f, j, s).standing) j--;
      if (i > j) continue;
      const e0 = i === 0 ? -h - 2 : L[i] - 0.2 - rnd(), e1 = j === n - 1 ? h + 2 : L[j + 1] + 0.2 + rnd();
      for (let k = i; k <= j; k++) {
        const c = wallAt(S, f, k, s), g = c.gb;
        if (!c.standing || c.hidden || !g || (g[U * 2] > e0 - 0.6 && g[U * 2 + 1] < e1 + 0.6)) continue;
        ownTris(S, c);
        const rg = c.rg; if (rg) for (let r = 0; r < rg.length; r += 3) {
          const mesh = S.meshes[rg[r]]; if (!mesh) continue;
          const P = mesh.geometry.attributes.position.array, R = S.pristine[rg[r]];
          for (let v = rg[r + 1], E = v + rg[r + 2]; v < E; v++) { const u = R[v * 3 + U], w = u < e0 ? e0 : u > e1 ? e1 : u; if (w !== u) { R[v * 3 + U] = w; if (P[v * 3] || P[v * 3 + 1] || P[v * 3 + 2]) P[v * 3 + U] = w; } }
          S.dirty.add(mesh);
        }
        g[U * 2] = Math.max(g[U * 2], e0); g[U * 2 + 1] = Math.min(g[U * 2 + 1], e1);
      }
      if (performance.now() - t0 > ms) return;
    }
  }
  function* partSteps(p) {
    if (p.meshes) return;
    const B = p.body, S = p.S;
    // (a body that has died since -- settled, broken up, gone as pieces --
    // still wants its picture: the kept rubble, the ghost and the pieces are
    // made of it. Only a structure that is gone has nothing to copy from.)
    if (!B || S.disposed) { for (const c of p.chunks) hideChunk(S, c); p.meshes = []; return; }
    const com = B.com.clone(), made = yield* geoSteps(S, p.chunks.filter(function (c) { return c.tris; }), com);
    if (p.meshes) return;
    tidyEnds(S, p.chunks, made, com);
    p.gen = null;
    // (it may have changed hands meanwhile: a segment of a split block has a middle of its own)
    const H = p.body || B;
    p.meshes = made;
    if (H.com.distanceToSquared(com) > 1e-9) for (const ms of made) ms.position.set(com.x - H.com.x, com.y - H.com.y, com.z - H.com.z);
    for (const ms of p.meshes) { ms.castShadow = !PHONE; ms.receiveShadow = true; glassDraw(ms); H.g.add(ms); }
    for (const c of p.chunks) hideChunk(S, c);
    if (p.ghost && --p.ghost.n <= 0) dropGhost(p.ghost);
  }
  function dropGhost(gh) {
    if (gh.done) return;
    gh.done = true;
    if (gh.g.parent) gh.g.parent.remove(gh.g);
    gh.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); });
  }
  function partsOf(S, list) {
    const lv = Array.from(new Set(list.map(function (c) { return c.s; }))).sort(function (a, b) { return a - b; });
    const per = Math.max(1, Math.ceil(lv.length / MAX_PARTS));
    const parts = [];
    for (let i = 0; i < lv.length; i += per) {
      const set = new Set(lv.slice(i, i + per));
      const pc = list.filter(function (c) { return set.has(c.s); });
      parts.push({ S: S, chunks: pc, meshes: null, body: null, ghost: null, s0: lv[i], mass: pc.reduce(function (a, c) { return a + c.mass; }, 0) });
    }
    return parts;
  }

  function makeBody(S, list, parent, handed, ghost) {
    let M = 0, cx = 0, cy = 0, cz = 0;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const c of list) {
      const g = c.gb;
      M += c.mass; cx += c.mass * (g[0] + g[1]) / 2; cy += c.mass * (g[2] + g[3]) / 2; cz += c.mass * (g[4] + g[5]) / 2;
      if (!c.tris) continue;
      if (g[0] < x0) x0 = g[0]; if (g[1] > x1) x1 = g[1];
      if (g[2] < y0) y0 = g[2]; if (g[3] > y1) y1 = g[3];
      if (g[4] < z0) z0 = g[4]; if (g[5] > z1) z1 = g[5];
    }
    if (!(M > 0) || !isFinite(x0)) return null;
    // THE HARD CAP: a slot is made (the calmest body lying on something
    // settles, else the smallest still moving goes as pieces) or there is no body
    if (!freeSlot(!!handed || list.length > 8)) return null;
    const com = new THREE.Vector3(cx / M, cy / M, cz / M);
    // parts: level groups, bottom first. Handed-over parts (a segment split
    // off a falling tower) keep their meshes: re-based on the new centre,
    // nothing is copied.
    const parts = handed || partsOf(S, list);
    const g = new THREE.Group();
    g.name = "collapseBody";
    g.userData.cbzCollapseShell = S.key;
    const B = {
      S: S, g: g, parts: parts, chunks: list, com: com, mass: M, invM: 1 / M,
      lo: new THREE.Vector3(x0, y0, z0).sub(com), hi: new THREE.Vector3(x1, y1, z1).sub(com),
      pos: new THREE.Vector3(), q: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(),
      iI: [0, 0, 0], pts: null, t: 0, calm: 0, contact: false, lastShed: -1, lastHit: -1, lastCrush: -1, lastCar: -1,
      hard: 0, tip: false, cols: null, colsT: -1, floorY: 0, floorT: -1, tilt: 0, born: nowT, ownC: [],
    };
    shapeBody(B);
    if (parent) {
      const r = new THREE.Vector3().copy(com).sub(parent.com).applyQuaternion(parent.q);
      B.pos.copy(parent.pos).add(r);
      B.q.copy(parent.q);
      B.v.copy(parent.v).add(new THREE.Vector3().crossVectors(parent.w, r));
      B.w.copy(parent.w);
      tame(B);
    } else {
      B.pos.copy(com).applyMatrix4(S.L);
      B.q.copy(S.q);
    }
    // Once its ties tear, a wall panel has no frame left to keep it
    // plumb. Its outside face rotates away from the slab as it falls.
    if (S.direct && parts.length === 1 && !handed) {
      let nx = 0, nz = 0, wallMass = 0;
      for (const c of list) if (c.kind === 0 && c.tris) {
        const n = outN(S, c.f);
        nx += n[0] * c.mass; nz += n[2] * c.mass;
        wallMass += c.mass;
      }
      const span = Math.hypot(nx, nz);
      if (wallMass > M * 0.5 && span > 0.1 * M) {
        const out = new THREE.Vector3(nx/span, 0, nz/span).applyQuaternion(B.q);
        const roll = Math.min(B.maxW * 0.65, Math.sqrt(G / Math.max(1, y1-y0)) * 0.55);
        B.w.x += out.z * roll; B.w.z -= out.x * roll;
        B.v.addScaledVector(out, Math.min(1.4, roll * (y1-y0) * 0.4));
        tame(B);
      }
    }
    for (const c of list) c.body = B;
    for (const p of parts) {
      const was = p.body;
      p.body = B;
      if (p.meshes) {
        const off = was ? new THREE.Vector3().copy(was.com).sub(com) : null;
        for (const ms of p.meshes) { if (off) ms.position.add(off); g.add(ms); }
      } else {
        if (ghost) { p.ghost = ghost; ghost.n++; }
        // the bottom part (the one that lands) goes to the head of the queue:
        // it is copied this same frame, inside the budget, never all at once
        if (!was) { if (p === parts[0]) workHi.unshift(partJob(p)); else workHi.push(partJob(p)); }
      }
    }
    g.position.copy(B.pos); g.quaternion.copy(B.q);
    (S.D.root || CBZ.scene).add(g);
    bodies.push(B);
    S.stats.bodies++; stats.bodiesMade++;
    if (bodies.length > stats.maxAwake) stats.maxAwake = bodies.length;
    return B;
  }
  // inertia + hull points from the body's box (about its COM)
  function shapeBody(B) {
    const lo = B.lo, hi = B.hi;
    const ex = Math.max(0.2, hi.x - lo.x), ey = Math.max(0.2, hi.y - lo.y), ez = Math.max(0.2, hi.z - lo.z);
    const M = B.mass;
    // the most it may climb and spin: a block toppling about its foot never
    // turns faster than a rod of its length falling flat from upright
    // (sqrt(3g/L)), a loose panel may tumble a little more
    const L = Math.max(ex, ey, ez), wTop = Math.sqrt(3 * G / L);
    const multi = B.parts && B.parts.length > 1;
    B.maxW = multi ? 1.3 * wTop : Math.min(W_MAX, Math.max(1.5, 2 * wTop));
    B.maxUp = multi ? 0.6 : 1.5;
    B.iI = [12 / (M * (ey * ey + ez * ez)), 12 / (M * (ex * ex + ez * ez)), 12 / (M * (ex * ex + ey * ey))];
    B.radius = 0.5 * Math.hypot(ex, ey, ez);
    const P = [];
    const xs = [lo.x, (lo.x + hi.x) / 2, hi.x], ys = [lo.y, (lo.y + hi.y) / 2, hi.y], zs = [lo.z, (lo.z + hi.z) / 2, hi.z];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) {
      if (a === 1 && b === 1 && c === 1) continue;
      P.push(xs[a], ys[b], zs[c]);
    }
    B.pts = new Float32Array(P);
  }

  // ---- what holds a point up (world) -----------------------------------------
  const _sup = { h: 0, src: 0, ch: null, lat: false, lch: null, nx: 0, nz: 0, depth: 0 };
  function groundAt(B, x, z) {
    let y = B.floorY;
    for (const H of holes) {
      const dx = x - H.x, dz = z - H.z;
      if (H.r != null ? dx * dx + dz * dz < H.r * H.r : (x > H.minX && x < H.maxX && z > H.minZ && z < H.maxZ)) y = Math.min(y, H.y - H.depth);
    }
    return y;
  }
  // the standing chunk column under a building-local point: the highest top
  // at or below ymax (local)
  function columnTop(S, lx, lz, ymax) {
    const hw = S.hw, hd = S.hd;
    if (lx < -hw - 0.3 || lx > hw + 0.3 || lz < -hd - 0.3 || lz > hd + 0.3) return null;
    const d0 = lz + hd, d1 = hd - lz, d2 = lx + hw, d3 = hw - lx;
    let f = 0, m = d0;
    if (d1 < m) { m = d1; f = 1; } if (d2 < m) { m = d2; f = 2; } if (d3 < m) { m = d3; f = 3; }
    const ix = idxIn(S.xs, lx), iz = idxIn(S.zs, lz);
    let best = null, bt = -Infinity;
    const s0 = Math.min(S.ns, levelOf(S, ymax));
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 0 && m >= BAND) continue;
      for (let s = s0; s >= 0; s--) {
        const c = pass === 0 ? wallAt(S, f, f < 2 ? ix : iz, s) : tileAt(S, ix, iz, s);
        if (!c.standing || !c.tris) continue;
        if (c.top <= ymax) { if (c.top > bt) { bt = c.top; best = c; } break; }
      }
    }
    if (!best) return null;
    _col.top = bt; _col.c = best;
    return _col;
  }
  const _col = { top: 0, c: null };
  function support(B, x, y, z) {
    _sup.h = groundAt(B, x, z); _sup.src = 0; _sup.ch = null; _sup.lat = false;
    for (const T of structs) {
      if (!T.swapped || T.standingCount <= 0) continue;
      const dx = x - T.ox, dz = z - T.oz;
      if (Math.abs(dx) > T.hw + T.hd + 1 && Math.abs(dz) > T.hw + T.hd + 1) continue;
      const lx = dx * T.cos - dz * T.sin, lz = dx * T.sin + dz * T.cos;   // world -> building-local (R_y(-yaw))
      const r = columnTop(T, lx, lz, y - T.gy + TOL);
      if (r && r.top + T.gy > _sup.h) { _sup.h = r.top + T.gy; _sup.src = 1; _sup.ch = r.c; }
    }
    const near = B.near;
    if (near) for (let i = 0; i < near.length; i++) {
      const O = near[i];
      if (O.dead || O.upY < 0.55) continue;
      /* A BODY RESTS ONLY ON A BODY UNDER IT. Two thin slabs that overlapped
         each read the other as the floor: each step one was lifted onto the
         other's top, then the other onto its top, and the pair climbed a
         ladder of their own making at ~17 m/s to 700 m (the pieces of
         buildings flying way up into the sky). What holds a body up is lower
         than it is. */
      if (O.pos.y >= B.pos.y) continue;
      const dx = x - O.pos.x, dy = y - O.pos.y, dz = z - O.pos.z;
      const R = O.R;
      // into the other body's frame (R is row-major, its transpose is the inverse)
      const lx = R[0] * dx + R[3] * dy + R[6] * dz, ly = R[1] * dx + R[4] * dy + R[7] * dz, lz = R[2] * dx + R[5] * dy + R[8] * dz;
      if (lx < O.lo.x || lx > O.hi.x || lz < O.lo.z || lz > O.hi.z || ly < O.lo.y || ly > O.hi.y + TOL) continue;
      const top = y + (O.hi.y - ly) / O.upY;
      if (top <= y + TOL && top > _sup.h) { _sup.h = top; _sup.src = 4; _sup.ch = null; }
    }
    const cols = B.cols;
    if (cols) for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (x < c.minX || x > c.maxX || z < c.minZ || z > c.maxZ) continue;
      const top = c.y1 != null ? c.y1 : Infinity, bot = c.y0 != null ? c.y0 : -Infinity;
      if (top <= y + TOL) { if (top > _sup.h) { _sup.h = top; _sup.src = 2; _sup.ch = c; } }
      else if (y > bot && !_sup.lat) {
        // inside a solid from the side: out through the nearest face
        const a = x - c.minX, b = c.maxX - x, e = z - c.minZ, f = c.maxZ - z;
        const mn = Math.min(a, b, e, f);
        _sup.lat = true; _sup.depth = mn; _sup.lch = c;
        _sup.nx = mn === a ? -1 : mn === b ? 1 : 0; _sup.nz = mn === e ? -1 : mn === f ? 1 : 0;
      }
    }
    for (const car of crushedCars) {
      const p = car.pos; if (!p) continue;
      const hl = ((car.dims && car.dims.length) || 4.6) / 2 + 0.3;
      if (Math.abs(x - p.x) > hl || Math.abs(z - p.z) > hl) continue;
      const top = p.y + 0.55;
      if (top <= y + TOL && top > _sup.h) { _sup.h = top; _sup.src = 3; }
    }
    return _sup;
  }

  // ---- one body, one substep ---------------------------------------------------
  const _q = HAS3 ? new THREE.Quaternion() : null, _ax = HAS3 ? new THREE.Vector3() : null;
  const _R = new Float64Array(9), _Iw = new Float64Array(9);
  const CP = new Float64Array(16 * 4), CS = new Int8Array(16);
  /* a side contact's normal code (nx * 10 + nz); 0 for the rest. It used to
     hold the CHUNK of every other contact too, which nothing read: the last
     body's last contacts kept their chunk -> its structure -> the building's
     whole cut (bands, chunk triangles, read-back copies) alive after
     dispose() and after the match reset, ~35 MB on the island
     (tools/probes/disaster-leak.mjs). Numbers only now. */
  const CC = new Int16Array(16);
  function stepBody(B, h) {
    const p = B.pos, v = B.v, w = B.w, q = B.q, S = B.S;
    B.t += h;
    v.y -= G * h;
    // air drag on the big flat things is not nothing, but small: keep the fall honest
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    const wl = w.length();
    if (wl > 1e-6) { _q.setFromAxisAngle(_ax.copy(w).divideScalar(wl), wl * h); q.premultiply(_q); q.normalize(); }
    // rotation matrix (row-major) + world inverse inertia
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const R = _R;
    R[0] = 1 - 2 * (qy * qy + qz * qz); R[1] = 2 * (qx * qy - qz * qw); R[2] = 2 * (qx * qz + qy * qw);
    R[3] = 2 * (qx * qy + qz * qw); R[4] = 1 - 2 * (qx * qx + qz * qz); R[5] = 2 * (qy * qz - qx * qw);
    R[6] = 2 * (qx * qz - qy * qw); R[7] = 2 * (qy * qz + qx * qw); R[8] = 1 - 2 * (qx * qx + qy * qy);
    const iI = B.iI, Iw = _Iw;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      Iw[i * 3 + j] = R[i * 3] * iI[0] * R[j * 3] + R[i * 3 + 1] * iI[1] * R[j * 3 + 1] + R[i * 3 + 2] * iI[2] * R[j * 3 + 2];
    }
    B.tilt = Math.acos(Math.max(-1, Math.min(1, R[4])));
    if (B.tilt > S.stats.maxTilt && B.parts.length > 1) S.stats.maxTilt = B.tilt;
    // the world near it (colliders), refreshed at 10 Hz
    if (nowT - B.colsT > 0.1) {
      B.colsT = nowT;
      B.cols = [];
      if (CBZ.queryCollidersNear) {
        try {
          const L = CBZ.queryCollidersNear(p.x, p.z, B.radius + 1.5, []);
          // (what it can reach before the next look: every corner of it asks every box here, three times a frame)
          const a = B.aabb, m = 1 + v.length() * 0.14 + B.radius * w.length() * 0.12;
          for (const c of L) {
            if (c._cbzS || c.carCollider) continue;
            if (a && (c.maxX < a[0] - m || c.minX > a[1] + m || c.maxZ < a[3] - m || c.minZ > a[4] + m || (c.y1 != null && c.y1 < a[2] - m) || (c.y0 != null && c.y0 > a[5] + m))) continue;
            B.cols.push(c);
          }
        } catch (e) {}
      }
      let f = 0;
      try { f = S.D.groundAt ? S.D.groundAt(p.x, p.z) : CBZ.groundAt ? CBZ.groundAt(p.x, p.z) : (CBZ.floorAt ? CBZ.floorAt(p.x, p.z, -50) : 0); } catch (e) { f = 0; }
      B.floorY = isFinite(f) ? f : 0;
    }
    // contacts
    const pts = B.pts;
    let nC = 0, maxD = 0, latX = 0, latZ = 0, latD = 0, hardest = 0, ownHard = 0;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const crushSet = [];
    B.ownC.length = 0; B.onBody = false;
    for (let i = 0; i < pts.length; i += 3) {
      const lx = pts[i], ly = pts[i + 1], lz = pts[i + 2];
      const rx = R[0] * lx + R[1] * ly + R[2] * lz, ry = R[3] * lx + R[4] * ly + R[5] * lz, rz = R[6] * lx + R[7] * ly + R[8] * lz;
      const wx = p.x + rx, wy = p.y + ry, wz = p.z + rz;
      if (wx < minX) minX = wx; if (wx > maxX) maxX = wx; if (wy < minY) minY = wy; if (wy > maxY) maxY = wy; if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
      const sp = support(B, wx, wy, wz);
      if (sp.lat && sp.depth > 0.02) {
        if (sp.depth > latD) { latD = sp.depth; latX = sp.nx; latZ = sp.nz; }
        const vx = v.x + (w.y * rz - w.z * ry), vz = v.z + (w.x * ry - w.y * rx);
        const vn = vx * sp.nx + vz * sp.nz;
        if (vn < 0 && nC < 16) { CP[nC * 4] = rx; CP[nC * 4 + 1] = ry; CP[nC * 4 + 2] = rz; CP[nC * 4 + 3] = 0; CS[nC] = 2; CC[nC] = sp.nx * 10 + sp.nz; nC++; if (-vn > hardest) hardest = -vn; neighbourHit(B, sp.lch, wx, wy, wz, -vn); }
      }
      // Side and roof samples can brush the rim of a hole. Only the
      // downward-facing part of the hull may support a falling body.
      if (ry > 0) continue;
      const d = sp.h - wy;
      if (d > -0.02 && nC < 16) {
        const vy = v.y + (w.z * rx - w.x * rz);
        CP[nC * 4] = rx; CP[nC * 4 + 1] = ry; CP[nC * 4 + 2] = rz; CP[nC * 4 + 3] = d;
        CS[nC] = sp.src === 1 ? 1 : 0; CC[nC] = 0;
        if (sp.src === 4) B.onBody = true;
        if (sp.src === 1 && sp.ch) {
          if (-vy > 1.6) crushSet.push(sp.ch);
          if (B.ownC.indexOf(sp.ch) < 0) B.ownC.push(sp.ch);
        }
        if (-vy > (sp.src === 1 ? ownHard : hardest)) { if (sp.src === 1) ownHard = -vy; else hardest = -vy; }
        if (d > maxD) maxD = d;
        nC++;
      }
    }
    B.aabb = [minX, maxX, minY, minZ, maxZ, maxY];
    // THE PANCAKE: landing on a standing storey at speed crushes it, and the
    // mass keeps what the crush did not take
    let skipOwn = false, skipAll = false;
    if (crushSet.length && nowT - B.lastCrush > 0.04) {
      B.lastCrush = nowT;
      skipOwn = crushStorey(B, crushSet, ownHard);
    }
    /* THE PANCAKE ON THE GROUND. An upright block of several storeys that
       lands hard on the ground (or on rubble, or on another block) does not
       bounce and stand there: its bottom storeys are what takes the blow.
       They are consumed (shed as pieces of themselves) and the block keeps
       the speed the crush did not absorb, so it goes on crushing down to the
       ground storey by storey. */
    if (!skipOwn && hardest > B.S.m.breakV && B.parts.length > 1 && B.tilt < 0.45 && nowT - B.lastShed > 0.06 && !B.shed) {
      const p0 = B.parts[0];
      let need = 0;
      for (const c of p0.chunks) need += c.tough;
      const absorbed = need * 1000;
      B.v.y = -Math.sqrt(Math.max(0, B.v.y * B.v.y - 2 * absorbed / Math.max(1e-3, B.mass)));
      B.shed = true; B.pancaking = true; skipAll = true;
      hardest = 0;
    }
    B.contact = nC > 0;
    // (its own weight takes it over the storey that gives, slowly and then faster)
    if (B.lean && nC && B.tilt < 0.6) { const a = G / Math.max(6, hiLo(B)) * (0.10 + 1.3 * Math.sin(B.tilt)) * h; w.x += B.lean.z * a; w.z -= B.lean.x * a; }
    let nVSup = 0, supRx = 0, supRz = 0;
    if (nC && !skipAll) {
      for (let k = 0; k < nC; k++) {
        if (CS[k] !== 2) { supRx += CP[k * 4]; supRz += CP[k * 4 + 2]; nVSup++; }
      }
      for (let it = 0; it < 5; it++) {
        for (let k = 0; k < nC; k++) {
          if (skipOwn && CS[k] === 1) continue;
          const rx = CP[k * 4], ry = CP[k * 4 + 1], rz = CP[k * 4 + 2];
          let nx = 0, ny = 1, nz = 0;
          if (CS[k] === 2) { const code = CC[k]; nx = Math.round(code / 10); nz = code - nx * 10; ny = 0; }
          const vrx = v.x + (w.y * rz - w.z * ry), vry = v.y + (w.z * rx - w.x * rz), vrz = v.z + (w.x * ry - w.y * rx);
          const vn = vrx * nx + vry * ny + vrz * nz;
          if (vn >= 0) continue;
          const e = it === 0 && -vn > 2 ? 0.08 : 0;
          const jn = -(1 + e) * vn / kEff(B, rx, ry, rz, nx, ny, nz);
          applyImp(B, rx, ry, rz, nx * jn, ny * jn, nz * jn);
          // friction
          const ux = v.x + (w.y * rz - w.z * ry), uy = v.y + (w.z * rx - w.x * rz), uz = v.z + (w.x * ry - w.y * rx);
          const un = ux * nx + uy * ny + uz * nz;
          let tx = ux - un * nx, ty = uy - un * ny, tz = uz - un * nz;
          const vt = Math.hypot(tx, ty, tz);
          if (vt > 1e-5) {
            tx /= vt; ty /= vt; tz /= vt;
            const jt = Math.min(vt / kEff(B, rx, ry, rz, tx, ty, tz), 0.75 * jn);
            applyImp(B, rx, ry, rz, -tx * jt, -ty * jt, -tz * jt);
          }
        }
      }
      if (maxD > 0.003 && !skipOwn) p.y += Math.min(maxD, 0.5) * 0.85;
      if (latD > 0.02) { p.x += latX * Math.min(latD, 0.5) * 0.8; p.z += latZ * Math.min(latD, 0.5) * 0.8; }
      // Real gravitational overturning torque for cantilevered/perched slabs:
      // if vertical support sits off to one side of the COM (or < 3 contact points
      // off the ground), gravity tips the unsupported side down and slides it off
      // the perch instead of freezing a floor/roof slab floating horizontally on one corner.
      let cantilevered = false;
      if (nVSup > 0 && B.parts.length < 2) {
        const avgRx = supRx / nVSup, avgRz = supRz / nVSup;
        const offX = -avgRx, offZ = -avgRz;          // COM relative to contact centroid
        const offLen = Math.hypot(offX, offZ);
        const offGround = minY > B.floorY + 0.22;
        if ((nVSup < 3 && offLen > 0.16) || (offGround && offLen > Math.max(0.32, B.radius * 0.20))) {
          cantilevered = true;
          const invL = 1 / Math.max(0.15, offLen);
          // Torque tau = (contact - COM) x (0, +mg, 0) = (avgRz, 0, -avgRx)*mg -> (-offZ, 0, offX)
          const tipK = Math.min(9.5, (2.8 + offLen * 3.2)) * h;
          w.x += (-offZ * invL) * tipK;
          w.z += (offX * invL) * tipK;
          if (offGround) {
            v.x += (offX * invL) * 1.4 * h;
            v.z += (offZ * invL) * 1.4 * h;
          }
        } else if (B.parts.length === 1 && nVSup < 3) {
          // Flat thin slab/wall perched on its narrow edge: tip it flat onto a broad face
          const sx = B.hi.x - B.lo.x, sy = B.hi.y - B.lo.y, sz = B.hi.z - B.lo.z;
          const mn = Math.min(sx, sy, sz), mx = Math.max(sx, sy, sz);
          if (mx > mn * 2.4) {
            const c0 = mn === sx ? 0 : (mn === sy ? 1 : 2);
            const fnx = R[c0], fny = R[3 + c0], fnz = R[6 + c0];
            if (Math.abs(fny) < 0.72) {
              cantilevered = true;
              const sg = fny >= 0 ? 1 : -1;
              const tx = -fnz * sg, tz = fnx * sg, tl = Math.hypot(tx, tz);
              const kTip = 5.5 * h / Math.max(0.1, tl);
              w.x += (tl > 1e-3 ? tx * kTip : 2.5 * h);
              w.z += (tl > 1e-3 ? tz * kTip : 0);
            }
          }
        }
      }
      B._cantilevered = cantilevered;
      // rolling resistance: a slab lying broadly on 3+ stable points stops rocking
      if (nVSup >= 3 && !cantilevered) { const f = Math.max(0, 1 - 3 * h); w.multiplyScalar(f); }
    } else {
      B._cantilevered = false;
    }
    /* NOTHING IS LAUNCHED. A long block landing on one end takes the whole
       landing through one corner; the impulse loop answers with a spin and a
       climb a building does not have (the far end of a 60 m tower thrown up
       at 30 m/s). A falling building's mass comes down: whatever the contact
       solve made, the climb and the tumble stay within what a mass that size
       can do. */
    if (v.y > B.maxUp) v.y = B.maxUp;
    { const wl2 = w.length(); if (wl2 > B.maxW) w.multiplyScalar(B.maxW / wl2); }
    if (hardest > B.hard) B.hard = hardest;
    // rest: never go calm while cantilevered off a corner in mid-air
    const still = B.contact && !B._cantilevered && v.lengthSq() < 0.12 && w.lengthSq() < 0.1;
    B.calm = still ? B.calm + h : 0;
  }
  function hiLo(B) { return B.hi.y - B.lo.y; }
  function kEff(B, rx, ry, rz, nx, ny, nz) {
    // invM + n . ((Iw (r x n)) x r)
    const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
    const I = _Iw;
    const ax = I[0] * cx + I[1] * cy + I[2] * cz, ay = I[3] * cx + I[4] * cy + I[5] * cz, az = I[6] * cx + I[7] * cy + I[8] * cz;
    const bx = ay * rz - az * ry, by = az * rx - ax * rz, bz = ax * ry - ay * rx;
    return B.invM + nx * bx + ny * by + nz * bz;
  }
  function applyImp(B, rx, ry, rz, jx, jy, jz) {
    B.v.x += jx * B.invM; B.v.y += jy * B.invM; B.v.z += jz * B.invM;
    const cx = ry * jz - rz * jy, cy = rz * jx - rx * jz, cz = rx * jy - ry * jx;
    const I = _Iw;
    B.w.x += I[0] * cx + I[1] * cy + I[2] * cz;
    B.w.y += I[3] * cx + I[4] * cy + I[5] * cz;
    B.w.z += I[6] * cx + I[7] * cy + I[8] * cz;
  }

  /* THE PANCAKE STEP. The block arrives on the standing storey under it at
     speed vn; the energy it brings (1/2 M vn^2) is spent on the chunks of
     that storey under its footprint. Every one it breaks is gone and the
     block keeps falling with what is left; if any hold, it lands on them. */
  function crushStorey(B, hitList, vn) {
    const T = hitList[0].S || B.S;
    const s = hitList[0].s;
    const E = 0.5 * B.mass * vn * vn / 1000;                 // MJ (t, m/s)
    // the storey under the body's footprint
    const a = B.aabb, cand = [];
    const lo = new THREE.Vector3(a[0], 0, a[3]).applyMatrix4(T.Linv), hi = new THREE.Vector3(a[1], 0, a[4]).applyMatrix4(T.Linv);
    const x0 = Math.min(lo.x, hi.x), x1 = Math.max(lo.x, hi.x), z0 = Math.min(lo.z, hi.z), z1 = Math.max(lo.z, hi.z);
    for (const c of T.levels[s]) {
      if (!c.standing || c.x1 < x0 || c.x0 > x1 || c.z1 < z0 || c.z0 > z1) continue;
      cand.push(c);
    }
    if (!cand.length) return false;
    let need = 0;
    for (const c of cand) need += c.tough * c.hp;
    // the block's own bottom breaks too, on a hard enough landing
    if (vn > T.m.breakV && B.parts.length > 1 && nowT - B.lastShed > 0.12) B.shed = true;
    if (E >= need * 0.7) {
      for (const c of cand) crush(T, c);
      T.stats.pancaked++;
      const absorbed = Math.min(E * 0.9, need) * 1000;
      const v2 = Math.max(0, B.v.y * B.v.y - 2 * absorbed / B.mass);
      B.v.y = -Math.sqrt(v2);
      if (s > 1) blowOut(T, B, B.pos.y + B.lo.y, vn); else pall(T, B.pos.x, B.pos.y + B.lo.y, B.pos.z, Math.min(2.5, 0.6 + E * 0.02), (x1 - x0 + z1 - z0) * 0.25);
      return true;
    }
    for (const c of cand) {
      c.hp -= E / (cand.length * c.tough);
      if (c.hp <= 0.05) crush(T, c);
    }
    T.active = Math.max(T.active, 2);
    return false;
  }

  // a toppling body ploughing into another building: it takes the hit too
  function neighbourHit(B, col, x, y, z, vn) {
    if (!col || vn < 2.5 || nowT - B.lastHit < 0.25) return;
    let par = col.ref && col.ref.parent;
    while (par && par.name === "cbz-hidden-bin") par = par.parent;
    const bld = par && par.userData && par.userData.bld;
    if (!bld || !bld.group) return;
    B.lastHit = nowT;
    const E = Math.min(80, 0.5 * B.mass * vn * vn / 1000 * 0.4);
    if (E < 0.8) return;
    try { C.damage(bld, { x: x, y: y, z: z }, 3.2, E, { x: B.v.x, y: 0, z: B.v.z }); } catch (e) {}
  }

  const crushedCars = [];
  function crushCars(B) {
    const cars = CBZ.cityCars;
    if (!cars || !cars.length || !B.aabb || nowT - B.lastCar < 0.05) return;
    B.lastCar = nowT;
    const a = B.aabb;
    if (B.v.y > -1.0 && B.v.lengthSq() < 4) return;
    for (const car of cars) {
      if (!car || !car.pos || !car.group || !(car.group.position.y < a[2] + 4)) continue;
      const p = car.pos, r = ((car.dims && car.dims.width) || 2) * 0.5;
      if (p.x < a[0] - r || p.x > a[1] + r || p.z < a[3] - r || p.z > a[4] + r) continue;
      const top = p.y + ((car.dims && car.dims.height) || 1.5);
      if (a[2] > top + 0.2) continue;
      // (each piece falls on a car once: its share of the piece's weight and fall goes into the roof, city/overrun.js)
      const L = B.onCars || (B.onCars = []); if (L.indexOf(car) >= 0) continue; L.push(car);
      const flat = CBZ.overrun && CBZ.overrun.fall ? CBZ.overrun.fall(car, a, B.mass * 1000, -B.v.y) : false;
      if (!flat || car._cbzCrushed) continue;
      car._cbzCrushed = true;
      crushedCars.push(car);
      B.S.stats.carsCrushed++; stats.carsCrushed++;
    }
  }
  // Real 3D physical crush test: only crush people when a falling building section's
  // actual 3D world bounds physically reach & strike them (never while still 15m up!).
  function crushPeople(B, x, z, r) {
    const a = B && B.aabb;
    if (!a || !(B.mass > 1.5)) return;
    const bx0 = a[0] - 0.35, bx1 = a[1] + 0.35, by0 = a[2], bz0 = a[3] - 0.35, bz1 = a[4] + 0.35;
    const by1 = a[5] != null ? a[5] : (B.pos.y + B.hi.y);
    const cause = "crushed by the falling building";
    try {
      if (by0 <= (B.floorY || 0) + 2.2 && CBZ.crowds && CBZ.crowds.crush) {
        CBZ.crowds.crush((bx0 + bx1) * 0.5, (bz0 + bz1) * 0.5, Math.min(r || 4, Math.max(bx1 - bx0, bz1 - bz0) * 0.5), { cause: cause });
      }
      const peds0 = (CBZ.cityPeds || []).slice();
      for (const pd of peds0) {
        if (!pd || pd.dead || !pd.pos) continue;
        if (pd.pos.x < bx0 || pd.pos.x > bx1 || pd.pos.z < bz0 || pd.pos.z > bz1) continue;
        if (by0 > pd.pos.y + 1.85 || by1 < pd.pos.y - 0.2) continue;
        if (CBZ.cityKillPed) CBZ.cityKillPed(pd, { fromX: B.pos.x, fromZ: B.pos.z, force: 8, fling: 4 }, cause);
      }
      for (const md of (CBZ.cityMedics || [])) {
        if (!md || md.dead || !md.pos) continue;
        if (md.pos.x < bx0 || md.pos.x > bx1 || md.pos.z < bz0 || md.pos.z > bz1) continue;
        if (by0 > md.pos.y + 1.85 || by1 < md.pos.y - 0.2) continue;
        if (CBZ.cityKillPed) CBZ.cityKillPed(md, { fromX: B.pos.x, fromZ: B.pos.z, force: 8, fling: 4 }, cause);
      }
      const PL = CBZ.player;
      if (PL && !PL.dead && PL.pos && CBZ.cityHurtPlayer &&
          PL.pos.x >= bx0 && PL.pos.x <= bx1 && PL.pos.z >= bz0 && PL.pos.z <= bz1 &&
          by0 <= PL.pos.y + 1.85 && by1 >= PL.pos.y - 0.15) {
        CBZ.cityHurtPlayer(9999, B.pos.x, B.pos.z, cause, false, null, false);
      }
    } catch (e) {}
  }

  /* THE PALL. A building is mostly air and plaster: when its floors land, the
     air they squeezed out leaves at street level as a wall of its own dust,
     faster than a man runs, turns corners, and hangs for a minute while a
     column boils up over the heap. One ring of it a landing (at most every
     0.45 s a building), sized by what landed. */
  function pall(S, x, y, z, power, R) {
    if (S.dry) return;
    const dc = dustCol(S), GP = CBZ.gpuParticles;
    // (the air of the street, for minutes: what one stands in is not a puff)
    // (on the ground only: up on a tower's floor it was a bank of cloud that stood before the wound for minutes)
    const low = y < S.gy + 7;
    if (low && CBZ.smokeBodies && power * S.m.dust > 0.3) CBZ.smokeBodies.fall({ x: x, y: y, z: z, R: R, power: power * S.m.dust, color: dc, of: S.w * S.d * S.h });
    if (!GP) return;
    const P = Math.min(2.2, Math.max(0.25, power * S.m.dust)), sP = Math.sqrt(P);
    if (!low) {                                               // (up there the wind has it in a few seconds)
      if (nowT - (S._highT || -9) < 0.4) return; S._highT = nowT;
      GP.emit("dust", { x: x, y: y + 0.6, z: z, n: Math.round((PHONE ? 4 : 10) * sP), r: Math.min(R, 6) * 0.8, rUp: 0.4, vy: 0.4, vr: 6 * sP, life: 4, size: 1.4 * sP, grow: 7 * sP, color: dc, op: 0.4, drag: 0.7, buoy: -0.5, turb: 1.2, ground: S.gy });
      return;
    }
    if (nowT - (S._lastPallT || -99) < 0.45) {
      GP.emit("dust", { x: x, y: y + 0.6, z: z, n: Math.round(2 + 3 * P), r: Math.min(R, 5) * 0.6, rUp: 0.3, vy: 1.4 * sP, vr: 3 * sP, life: 6, size: 2 * sP, grow: 8 * sP, color: dc, op: 0.6, drag: 0.8, buoy: 0.1 });
      return;
    }
    S._lastPallT = nowT;
    const n = Math.max(5, Math.round(qs(7, 14) * Math.min(1.3, 0.5 + P * 0.5))), r = Math.max(1.5, Math.min(R, 9)) * 0.75;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832 + rnd() * 0.4, c = Math.cos(a), q = Math.sin(a), v = (5 + 4.5 * P) * (0.7 + rnd() * 0.6);
      GP.emit("dust", { x: x + c * r, y: y + 0.8, z: z + q * r, n: 3, r: 1.2 * sP, rUp: 0.5, vx: c * v, vz: q * v, vy: 0.5, vr: 1.6 * sP,
        life: 9 + 4 * P, size: 2.6 * sP, grow: 12 * sP, color: dc, op: 0.8, drag: 0.42, buoy: 0.07, turb: 1.1 });
    }
    GP.emit("dust", { x: x, y: y + 1.5, z: z, n: Math.round(6 + 7 * P), r: r * 0.8, rUp: 0.6, vy: 3.2 * sP, vr: 2.2 * sP,
      life: 12 + 4 * P, size: 3.4 * sP, grow: 15 * sP, color: dc, op: 0.75, drag: 0.5, buoy: 0.35, turb: 1.4 });
  }

  /* A STOREY GIVES (film/refs: the towers of 2001, every blasting film). The air between two floors has one way out: in a
     quarter of a second it leaves by all four sides at once as a flat sheet of pale dust, with the front's glass and panels
     in it; the next storey does the same a moment later, and the sheets run into one skirt that comes down with the mass,
     boils, and hangs. What flew reaches the street when it has fallen that far, and lifts the dust there. */
  function blowOut(S, B, y, vn) {
    const GP = CBZ.gpuParticles; if (!GP || S.dry || nowT - (S._blowT || -9) < 0.11) return;
    S._blowT = nowT;
    const big = Math.min(1.4, Math.max(0.7, Math.min(S.w, S.d) / 20)), v = Math.min(26, 9 + vn * 0.8), dc = dustCol(S), h = y - S.gy, step = PHONE ? 7 : 3.6;
    const lx = _v3.set(B.pos.x, 0, B.pos.z).applyMatrix4(S.Linv).x, lz = _v3.z, n0 = new THREE.Vector3(), t0 = new THREE.Vector3(), at = new THREE.Vector3();
    for (let f = 0; f < 4; f++) {
      const X = f < 2, sg = f === 0 || f === 2 ? -1 : 1, W = X ? S.w : S.d, n = Math.max(2, Math.round(W / step));
      n0.set(X ? 0 : sg, 0, X ? sg : 0).applyQuaternion(S.q); t0.set(X ? 1 : 0, 0, X ? 0 : 1).applyQuaternion(S.q);
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.2 + 0.6 * rnd()) / n - 0.5) * W, k = 0.7 + 0.6 * rnd();
        at.set((X ? u : sg * S.hw) + lx, 0, (X ? sg * S.hd : u) + lz).applyMatrix4(S.L);
        GP.emit("dust", { x: at.x, y: y + rnd() * 1.5, z: at.z, n: 1, r: 0.8, rUp: 0.4, vx: n0.x * v * k + B.v.x * 0.5, vz: n0.z * v * k + B.v.z * 0.5, vy: -0.25 * vn, vr: 1.2,
          life: 13 + 6 * rnd(), size: 2.4 * big, grow: 10 * big, color: dc, op: 0.42, drag: 1.25, buoy: -0.55, turb: 1.1, up: 0.35, ground: S.gy });
      }
      // what is in the sheet: panes, panels, bits of floor
      if (CBZ.debris && CBZ.debris.chips) {
        const u = (rnd() - 0.5) * W * 0.8; at.set((X ? u : sg * S.hw) + lx, 0, (X ? sg * S.hd : u) + lz).applyMatrix4(S.L);
        const dir = { x: n0.x, y: 0.05, z: n0.z };
        CBZ.debris.chips(at.x, y + 1, at.z, { kind: "glass", count: PHONE ? 4 : 12, power: 1.6, dir: dir, spread: 0.9, size: 0.3, dust: false });
        if (!PHONE || f === (S._blowN | 0) % 4) CBZ.debris.chips(at.x + t0.x * 2, y + 1, at.z + t0.z * 2, { kind: "metal", shape: "plate", color: S.D.wall, count: PHONE ? 1 : 3, power: 1.5, dir: dir, spread: 0.7, size: 1.5, dust: false });
        if (f === (S._blowN | 0) % 4) CBZ.debris.chips(at.x - t0.x * 2, y + 1, at.z - t0.z * 2, { kind: "concrete", count: PHONE ? 2 : 5, power: 1.4, dir: dir, spread: 0.7, size: 0.8, dust: false });
      }
      // and the street under that side
      if (h > 12 && f === (S._blowN | 0) % 4) {
        const far = Math.min(16, 3 + h * 0.12), sx = at.x + n0.x * far * (0.4 + 0.6 * rnd()), sz = at.z + n0.z * far * (0.4 + 0.6 * rnd()), nx = n0.x, nz = n0.z;
        soon(S, Math.sqrt(2 * h / G) * 1.15, function () { let g = S.gy; try { g = CBZ.floorAt ? +CBZ.floorAt(sx, sz, 1e3) : g; } catch (e) {} if (!isFinite(g) || g > S.gy + 40) g = S.gy;
          GP.emit("dust", { x: sx, y: g + 0.5, z: sz, n: PHONE ? 2 : 5, r: 2.5, rUp: 0.2, vx: nx * 2, vz: nz * 2, vy: 0.8, vr: 3.4, life: 16, size: 2, grow: 9, color: dc, op: 0.34, drag: 0.8, buoy: 0.02, ground: g }); });
      }
    }
    S._blowN = (S._blowN | 0) + 1;
  }

  /* ---- what happens to a body after a step ---------------------------------- */
  function removeBody(B, keepMeshes) {
    const i = bodies.indexOf(B);
    if (i >= 0) bodies.splice(i, 1);
    if (B.g.parent) B.g.parent.remove(B.g);
    if (!keepMeshes) B.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    B.dead = true;
    for (const p of B.parts) if (!p.meshes && p.body === B) {
      for (const c of p.chunks) hideChunk(B.S, c);
      p.meshes = [];
      if (p.ghost && --p.ghost.n <= 0) dropGhost(p.ghost);
    }
  }
  function buildAll(B) { for (const p of B.parts) if (!p.meshes) buildPart(p); }

  /* ---- THE BUDGET, HARD ------------------------------------------------------
     There are never more than BODY_CAP structural bodies awake. A body that
     would be one too many first makes its own room: the CALMEST body that is
     lying on something (not on another moving body) settles where it lies;
     failing that, the smallest body still moving goes as pieces of itself. */
  /* Making room costs a settle test (or a break-up) per body, so a storey
     coming apart into forty clusters on one frame may make room only a few
     times that frame: the rest of the small clusters go as pieces of
     themselves (queued). A big block (a tower's top) always gets its slot. */
  const FREE_PER_FRAME = PHONE ? 2 : 4;
  let freeBudget = FREE_PER_FRAME;
  function freeSlot(force) {
    if (bodies.length < BODY_CAP) return true;
    if (freeBudget <= 0 && !force) return false;
    freeBudget--;
    return freeOne() && bodies.length < BODY_CAP;
  }
  function freeOne() {
    let best = null, be = Infinity;
    for (const b of bodies) {
      if (!b.contact || b.onBody || b.parts.length > 1 || b.t < 0.15) continue;
      const e = b.v.lengthSq() + b.w.lengthSq() * Math.max(1, b.radius * b.radius);
      if (e < be) { be = e; best = b; }
    }
    if (best) { bake(best); stats.capSettled++; return true; }
    let sm = null;
    for (const b of bodies) if (b.parts.length < 2 && (!sm || b.mass < sm.mass)) sm = b;
    if (sm) { shatterBody(sm); stats.capShattered++; return true; }
    return false;
  }
  // a body handed over as pieces of itself (its picture first, then the cut)
  function shatterBody(B) {
    const i = bodies.indexOf(B);
    if (i >= 0) bodies.splice(i, 1);
    B.dead = true;
    const S = B.S;
    B.g.position.copy(B.pos); B.g.quaternion.copy(B.q);
    const at = B.pos.clone(), vel = B.v.clone().multiplyScalar(0.4), mass = B.mass;
    if (vel.y > 0) vel.y = 0;
    const real = B.chunks.filter(function (c) { return c.tris > 0; });
    if (real.length < 2 || S.disposed) {
      workHi.push(function* () {
        footprint(S, B);
        for (const p of B.parts) {
          if (p.meshes) continue;
          if (!p.gen) p.gen = partSteps(p);
          yield* p.gen;
          p.gen = null;
          yield;
        }
        if (B.g.parent) B.g.parent.remove(B.g);
        if (breakAt(S, real, poseOf(at, B.q, B.com), at, vel, mass)) { B.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); }); return; }
        B.g.updateMatrix();
        shatterMeshes(S, B.g.children.slice(), B.g.matrix, at, null, 0.5, vel, mass, B.g);
      });
      return;
    }
    piecesOf(S, real, B.pos, B.q, B.com, vel, B.g, function () { footprint(S, B); });
  }
  /* PIECES, ONE CHUNK A JOB. A body (or a pancaking block's bottom storey)
     breaking up is cut chunk by chunk in the pieces queue: one Voronoi of a
     whole storey was a 15 ms job, and a long backlog goes as dust and grit
     like any crushed storey. `pic` (the picture: the body's group, the shed
     storey) stays drawn until the last of its chunks has gone. */
  function piecesOf(S, list, pos0, q0, com0, vel, pic, onDone) {
    let left = list.length;
    const pos = pos0.clone(), q = q0.clone(), com = com0.clone();
    const done = function () {
      if (--left > 0) return;
      if (onDone) { try { onDone(); } catch (e) {} }
      if (pic) {
        if (pic.parent) pic.parent.remove(pic);
        pic.traverse(function (o) { if (o.isMesh && o.geometry && !o.geometry._shared) o.geometry.dispose(); });
      }
    };
    if (!left) { left = 1; done(); return; }
    for (const c of list) {
      work.push(function (cheap) {
        if (S.disposed) { done(); return; }
        hideChunk(S, c);
        const at = new THREE.Vector3(c.cx - com.x, c.cy - com.y, c.cz - com.z).applyQuaternion(q).add(pos);
        if (cheap) {
          if (!S.direct && CBZ.debris && CBZ.debris.chips) {
            try { CBZ.debris.chips(at.x, at.y, at.z, { color: S.D.wall, count: 8, power: 1, dust: true }); } catch (e) {}
          }
          done(); return;
        }
        if (breakAt(S, [c], poseOf(pos, q, com), at, vel, c.mass)) { done(); return; }
        const hold = new THREE.Group();
        hold.position.copy(pos); hold.quaternion.copy(q);
        for (const ms of geoOf(S, [c], com)) hold.add(ms);
        hold.updateMatrix(); hold.updateMatrixWorld(true);
        shatterMeshes(S, hold.children.slice(), hold.matrix, at, null, 0.5, vel, c.mass, hold);
        done();
      });
    }
  }
  // what a body inherits when it is split off a moving one: never thrown
  function tame(B) {
    const w = B.w, wl = w.length();
    if (wl > B.maxW) w.multiplyScalar(B.maxW / wl);
    if (B.v.y > B.maxUp) B.v.y = B.maxUp;
    const hs = Math.hypot(B.v.x, B.v.z);
    if (hs > V_SIDE) { B.v.x *= V_SIDE / hs; B.v.z *= V_SIDE / hs; }
  }

  /* ---- NOTHING RESTS ON NOTHING ----------------------------------------------
     A body settles only where something holds it: the ground (or the floor
     of a hole), its stump, kept rubble, a crushed car, a building. Resting on
     another body that is still awake does not count (that one may go). The
     test is geometric and fresh: the world's colliders near it right now
     (minus its own kept solids), the standing chunks, the ground. A body that
     is not held when it would settle does not settle: it drops, straight
     down, until it lands on something, and is kept there. Kept rubble is
     watched the same way (a few a frame): the slab it lay on can be carried
     off, the stump under it can crush, a crater can open; then it drops
     again. */
  const HOLD = 0.3;                       // m: a hull point this close over a support is resting on it
  function refreshCols(B, own) {
    B.cols = [];
    if (CBZ.queryCollidersNear) {
      try {
        const L = CBZ.queryCollidersNear(B.pos.x, B.pos.z, B.radius + 1.5, []);
        for (const c of L) if (!c._cbzS && !c.carCollider && !(own && own.has(c))) B.cols.push(c);
      } catch (e) {}
    }
    let f = 0;
    const S = B.S, p = B.pos;
    try { f = S.D.groundAt ? S.D.groundAt(p.x, p.z) : CBZ.groundAt ? CBZ.groundAt(p.x, p.z) : (CBZ.floorAt ? CBZ.floorAt(p.x, p.z, -50) : 0); } catch (e) { f = 0; }
    B.floorY = isFinite(f) ? f : 0;
    B.colsT = nowT;
  }
  // Multi-point center-of-mass stability check for settling/kept bodies:
  // a slab touching a single corner tip while its COM hangs over empty air is NOT
  // stably held — it tips and drops until its COM sits over real support or ground.
  function bodySupportState(B) {
    frameOf(B);
    const R = B.R, p = B.pos, pts = B.pts;
    const near = B.near; B.near = null;
    let minGap = Infinity, minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let nSup = 0, supX = 0, supZ = 0;
    const supPts = [];
    for (let i = 0; i < pts.length; i += 3) {
      const lx = pts[i], ly = pts[i + 1], lz = pts[i + 2];
      const wx = p.x + R[0] * lx + R[1] * ly + R[2] * lz;
      const wy = p.y + R[3] * lx + R[4] * ly + R[5] * lz;
      const wz = p.z + R[6] * lx + R[7] * ly + R[8] * lz;
      if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
      if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
      if (wy > p.y + 0.08) continue;
      const sp = support(B, wx, wy, wz);
      const d = wy - sp.h;
      if (d < minGap) minGap = d;
      if (d <= HOLD) {
        nSup++; supX += wx; supZ += wz;
        supPts.push([wx, wz]);
      }
    }
    const comSp = support(B, p.x, p.y, p.z).h;
    B.near = near;
    const hSpan = maxY - minY;
    const wSpan = Math.max(maxX - minX, maxZ - minZ);
    // A tall narrow vertical pilaster/wall shard balanced upright on a tiny base
    // cannot stably stay standing 5-15 m straight up in a rubble pile — tip it!
    const uprightSpike = hSpan > 3.6 && hSpan > wSpan * 1.35;
    let offX = 0, offZ = 0, offLen = 0, comSupported = false;
    if (nSup > 0 && !uprightSpike) {
      supX /= nSup; supZ /= nSup;
      offX = p.x - supX; offZ = p.z - supZ;
      offLen = Math.hypot(offX, offZ);
      if (nSup >= 3) {
        const H = hull(supPts);
        if (H.length >= 3 && insideBy(H, p.x, p.z) >= -0.35) comSupported = true;
      }
      if (!comSupported && nSup >= 2 && offLen <= 0.35 && (minY - comSp) <= 0.45) {
        comSupported = true;
      }
      if (!comSupported && (minY - B.floorY) <= 0.25 && offLen <= Math.max(0.55, B.radius * 0.38)) {
        comSupported = true;
      }
    }
    const stable = minGap <= HOLD && comSupported;
    return { minGap: minGap, minY: minY, maxY: maxY, hSpan: hSpan, wSpan: wSpan, uprightSpike: uprightSpike, nSup: nSup, offX: offX, offZ: offZ, offLen: offLen, comSp: comSp, stable: stable };
  }
  function gapUnder(B) {
    return bodySupportState(B).minGap;
  }
  function heldAt(B, own) {
    refreshCols(B, own);
    return bodySupportState(B).stable;
  }
  const baking = [];                      // settling, waiting for their picture
  const droppers = [];                    // settled where nothing holds them: falling straight down
  const settled = [];                     // kept rubble, watched: {B, rec, t}
  let watchI = 0;
  // settle: the body becomes rubble where it lies (if something holds it)
  function bake(B) {
    // A released storey cannot freeze back into a full-height load-bearing
    // wall on a pile. Break the upright section into its own solids before
    // it can register a new box that would support the next falling floor.
    if (B.parts.length <= 2 && B.tilt < 0.62 &&
        B.hi.y - B.lo.y > B.S.FH * 0.62 && B.chunks.some(c => c.kind === 0 && c.tris)) {
      shatterBody(B);
      return;
    }
    // Nor does a bay of floor or half a roof stay propped on its edge: a
    // house's breaks as it comes to rest, a tower's when it is near upright.
    if (B.parts.length < 2 && B.chunks.length < 8 && Math.cos(B.tilt) < (B.S.ns <= 4 ? 0.86 : 0.4) && Math.cos(B.tilt) > -0.86) { shatterBody(B); return; }
    const i0 = bodies.indexOf(B);
    if (i0 >= 0) bodies.splice(i0, 1);
    B.g.position.copy(B.pos); B.g.quaternion.copy(B.q);
    B.v.set(0, 0, 0); B.w.set(0, 0, 0);
    // it waits in the settle queue (frozen where it lies) for its picture
    // and its turn: the support test is never a cascade inside one solve
    if (baking.indexOf(B) < 0) baking.push(B);
  }
  function settleNow(B) {
    if (heldAt(B, null)) keepBody(B);
    else drop(B);
  }
  function drop(B) {
    B.dead = true;
    B.dropV = 0;
    B.dropT = 0;
    stats.drops++;
    if (droppers.indexOf(B) < 0) droppers.push(B);
  }
  const SETTLE_PER_FRAME = PHONE ? 3 : 6;
  const BAKE_MS = PHONE ? 1.2 : 3;
  function stepBaking() {
    let n = SETTLE_PER_FRAME;
    const t0 = performance.now(), ms = bud(BAKE_MS);
    for (let i = baking.length - 1; i >= 0 && n > 0; i--) {
      const B = baking[i];
      let ready = true;
      for (const p of B.parts) if (!p.meshes) { ready = false; break; }
      if (!ready) continue;
      if (!B.sure) {
        if (!heldAt(B, null)) { baking.splice(i, 1); drop(B); n--; continue; }
        B.sure = true; B.g.updateMatrixWorld(true);
      }
      // its boxes, read off its triangles, in steps
      if (B.cols2 === undefined) {
        if (!B.colG) B.colG = surfaceCols(B.g);
        let q; do q = B.colG.next(); while (!q.done && performance.now() - t0 < ms);
        if (!q.done) return;
        B.colG = null; B.cols2 = q.value;
        if (performance.now() - t0 > ms) return;
      }
      baking.splice(i, 1);
      keepBody(B);
      n--;
    }
  }
  const _dq = HAS3 ? new THREE.Quaternion() : null, _dax = HAS3 ? new THREE.Vector3() : null;
  function stepDroppers(dt) {
    for (let i = droppers.length - 1; i >= 0; i--) {
      const B = droppers[i];
      if (!B.g.parent && B.kept) { droppers.splice(i, 1); continue; }
      B.dropT = (B.dropT || 0) + dt;
      B.dropV = Math.min(40, B.dropV + G * dt);
      let dy = B.dropV * dt, landed = false, tipping = false;
      if (nowT - B.colsT > 0.08) refreshCols(B, null);
      let st = null;
      // descend in bounded substeps; if a single corner touches with COM overhanging,
      // tip the body around the hinge axis toward the unsupported side under gravity!
      while (dy > 0) {
        const sub = Math.min(dy, 0.30);
        st = bodySupportState(B);
        if (st.minGap <= sub + 0.02) {
          B.pos.y -= Math.max(0, st.minGap);
          st = bodySupportState(B);
          if (st.stable) { landed = true; break; }
          tipping = true;
          B.dropV *= 0.25;
          break;
        }
        B.pos.y -= sub; dy -= sub;
      }
      if (tipping && st && !landed) {
        // Rotate unsupported COM side downward under gravity and slip gently off perch
        // (NEVER lift B.pos.y upward onto adjacent tall slabs — monotonic descent only!)
        const prevY = B.pos.y;
        let ax = -st.offZ, az = st.offX;
        const al = Math.hypot(ax, az);
        if (al > 0.04) { ax /= al; az /= al; }
        else { ax = 1; az = 0; }
        const ang = Math.min(0.28, (1.8 + st.offLen * 1.1) * dt);
        _dq.setFromAxisAngle(_dax.set(ax, 0, az), ang);
        B.q.premultiply(_dq); B.q.normalize();
        if (al > 0.04) {
          B.pos.x += (st.offX / al) * Math.min(0.25, 0.9 * dt);
          B.pos.z += (st.offZ / al) * Math.min(0.25, 0.9 * dt);
        }
        st = bodySupportState(B);
        // Only lift to keep the lowest vertex from sinking below the ground plane
        if (st.minY < B.floorY) B.pos.y += (B.floorY - st.minY);
        else if (B.pos.y > prevY) B.pos.y = prevY;
        if (st.stable) landed = true;
        else if (B.dropT > 1.8) {
          // If still awkwardly perched high in mid-air or standing vertically on end
          // as a slender tall column/pilaster, shatter or lay it flat onto support!
          if ((st.minY > B.floorY + 0.45 || st.uprightSpike) && B.chunks && B.chunks.length <= 4) {
            droppers.splice(i, 1);
            shatterBody(B);
            continue;
          }
          if (st.uprightSpike) {
            _dq.setFromAxisAngle(_dax.set(ax, 0, az), Math.PI * 0.48);
            B.q.premultiply(_dq); B.q.normalize();
            st = bodySupportState(B);
            if (st.minY < B.floorY) B.pos.y += (B.floorY - st.minY);
          }
          if (st.minGap > 0) {
            B.pos.y -= st.minGap;
            st = bodySupportState(B);
            if (st.minY < B.floorY) B.pos.y += (B.floorY - st.minY);
            st = bodySupportState(B);
          }
          if (st.minGap > 0.25 || !st.stable) {
            droppers.splice(i, 1);
            shatterBody(B);
            continue;
          }
          landed = true;
        }
      }
      if (B.pos.y < -120) { droppers.splice(i, 1); if (B.g.parent) B.g.parent.remove(B.g); B.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); }); continue; }
      B.g.position.copy(B.pos); B.g.quaternion.copy(B.q);
      if (!B.g.matrixAutoUpdate) { B.g.updateMatrix(); B.g.updateMatrixWorld(true); }
      if (landed) { droppers.splice(i, 1); B.sure = true; B.cols2 = undefined; B.colG = null; if (baking.indexOf(B) < 0) baking.push(B); }
    }
  }
  /* KEEP: the body is rubble where it lies. It is KEPT as it is (debris.js
     keep: no copy into a rubble bucket, no re-merge of the cell around it),
     solid through colliders fitted to its own chunks, and its meshes are
     merged per material later, from the work queue. */
  function keepBody(B) {
    const S = B.S;
    B.dead = true;
    B.g.position.copy(B.pos); B.g.quaternion.copy(B.q);
    B.g.updateMatrix(); B.g.updateMatrixWorld(true);
    if (!B.kept) {
      footprint(S, B);
      S.stats.baked++; stats.baked++;
      rubbleKeys.add(S.key);
      S.stats.lastSettle = nowT - S.stats.born;
    }
    const D = CBZ.debris;
    if (D && D.keep) {
      let rec = null;
      try { rec = D.keep(B.g, { owner: S.key, cols: bodyCols(B) }); } catch (e) { console.warn("[collapse] keep", e); }
      if (rec) settled.push({ B: B, rec: rec, t: nowT });
      if (!B.kept && B.g.children.length > 3) workIdle.push(function () { mergeKept(B.g); });
    } else if (B.g.parent) { B.g.parent.remove(B.g); B.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
    B.kept = true;
  }
  function watchSettled() {
    if (!settled.length || !CBZ.debris || !CBZ.debris.unkeep) return;
    let n = PHONE ? 2 : 4;
    while (n-- > 0 && settled.length) {
      if (watchI >= settled.length) watchI = 0;
      const e = settled[watchI];
      // cleared by its owner (a rebuilt lot, a reset): no longer ours to watch
      if (!e.B.g.parent) { settled.splice(watchI, 1); continue; }
      if (nowT - e.t < 0.5) { watchI++; continue; }
      if (!heldAt(e.B, new Set(e.rec.cols))) {
        if (CBZ.debris.unkeep(e.rec)) { settled.splice(watchI, 1); stats.rewoken++; drop(e.B); continue; }
      }
      watchI++;
    }
  }
  /* The solids a settled body (or standing stump) leaves: built directly from
     the ACTUAL visible non-glass triangles in world space rather than coarse
     whole-storey/tilted AABBs.
       - Pass 1 (walkable tops, |ny| >= 0.36): rasterized strictly at 0.50 m
         grid centers covered by real triangles using exact barycentric Y, so
         every walkable step has visible geometry directly beneath the player's
         feet (within ~0.10 m even on sloped fallen slabs).
       - Pass 2 (upright walls, |ny| < 0.36): tight horizontal blockers split
         across vertical gaps >= 0.55 m (preserving open windows & arches) and
         marked `noStep: true` so vertical wall edges never act as mid-air floors. */
  const _cw = HAS3 ? new THREE.Vector3() : null;
  function meshSurfaceCols(group) { const g = surfaceCols(group); let q; do q = g.next(); while (!q.done); return q.value; }
  function* surfaceCols(group) {
    let work = 0;
    if (!group || !HAS3) return null;
    group.updateMatrixWorld(true);
    const CELL = 0.50;
    const WCELL = 0.45;
    const OFF = 65536;
    const walkCells = new Map();
    const wallCells = new Map();
    let anyTri = false;

    function addWalk(gx, gz, py) {
      const key = (gx + OFF) * 131072 + (gz + OFF);
      let layers = walkCells.get(key);
      if (!layers) {
        walkCells.set(key, [{ gx: gx, gz: gz, y: py }]);
        return;
      }
      // Keep distinct overhang layers separated by >= 0.75 m; within a single
      // slab thickness (< 0.75 m) keep the upper visible face.
      for (let i = 0; i < layers.length; i++) {
        if (Math.abs(py - layers[i].y) < 0.75) {
          if (py > layers[i].y) layers[i].y = py;
          return;
        }
      }
      if (layers.length < 2) {
        layers.push({ gx: gx, gz: gz, y: py });
      } else {
        const d0 = Math.abs(py - layers[0].y), d1 = Math.abs(py - layers[1].y);
        const dst = d0 <= d1 ? layers[0] : layers[1];
        if (py > dst.y) dst.y = py;
      }
    }

    function addWallSample(px, py, pz) {
      const gx = Math.floor(px / WCELL), gz = Math.floor(pz / WCELL);
      const key = (gx + OFF) * 131072 + (gz + OFF);
      let segs = wallCells.get(key);
      if (!segs) {
        wallCells.set(key, [{ gx: gx, gz: gz, minX: px, maxX: px, minZ: pz, maxZ: pz, minY: py, maxY: py }]);
        return;
      }
      // Split wall bands across vertical openings >= 0.55 m so window holes stay open
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (py >= s.minY - 0.55 && py <= s.maxY + 0.55) {
          if (px < s.minX) s.minX = px; if (px > s.maxX) s.maxX = px;
          if (pz < s.minZ) s.minZ = pz; if (pz > s.maxZ) s.maxZ = pz;
          if (py < s.minY) s.minY = py; if (py > s.maxY) s.maxY = py;
          return;
        }
      }
      if (segs.length < 3) {
        segs.push({ gx: gx, gz: gz, minX: px, maxX: px, minZ: pz, maxZ: pz, minY: py, maxY: py });
      }
    }

    function* sampleWallTri(ax, ay, az, bx, by, bz, cx, cy, cz) {
      // Sample edges & interior of vertical wall triangles every ~0.35 m so tall
      // solid piers stay contiguous without bridging open window cutouts
      const e0 = Math.hypot(bx - ax, by - ay, bz - az);
      const e1 = Math.hypot(cx - bx, cy - by, cz - bz);
      const e2 = Math.hypot(ax - cx, ay - cy, az - cz);
      const steps = Math.min(18, Math.max(1, Math.ceil(Math.max(e0, e1, e2) / 0.35)));
      for (let u = 0; u <= steps; u++) {
        const fu = u / steps;
        for (let v = 0; v <= steps - u; v++) {
          if (++work > 260) { work = 0; yield; }
          const fv = v / steps, fw = 1 - fu - fv;
          addWallSample(
            ax * fu + bx * fv + cx * fw,
            ay * fu + by * fv + cy * fw,
            az * fu + bz * fv + cz * fw
          );
        }
      }
    }

    const all = []; group.traverse(function (m) { all.push(m); });
    for (const m of all) {
      if (!m || !m.isMesh || !m.visible || !m.geometry) continue;
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      // Transparent shattered window glass never acts as a solid walking platform
      if (mat && mat.transparent && mat.opacity < 0.85) continue;
      if (m.userData && m.userData.isGlass) continue;
      const posAttr = m.geometry.attributes && m.geometry.attributes.position;
      if (!posAttr || posAttr.count < 3) continue;
      const pa = posAttr.array;
      const idx = m.geometry.index ? m.geometry.index.array : null;
      const count = idx ? idx.length : posAttr.count;
      const e = m.matrixWorld.elements;
      for (let i = 0; i + 2 < count; i += 3) {
        if (++work > 260) { work = 0; yield; }
        const i0 = (idx ? idx[i] : i) * 3;
        const i1 = (idx ? idx[i + 1] : i + 1) * 3;
        const i2 = (idx ? idx[i + 2] : i + 2) * 3;
        const x0 = pa[i0], y0 = pa[i0 + 1], z0 = pa[i0 + 2];
        const x1 = pa[i1], y1 = pa[i1 + 1], z1 = pa[i1 + 2];
        const x2 = pa[i2], y2 = pa[i2 + 1], z2 = pa[i2 + 2];
        const ax = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12];
        const ay = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13];
        const az = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14];
        const bx = e[0] * x1 + e[4] * y1 + e[8] * z1 + e[12];
        const by = e[1] * x1 + e[5] * y1 + e[9] * z1 + e[13];
        const bz = e[2] * x1 + e[6] * y1 + e[10] * z1 + e[14];
        const cx = e[0] * x2 + e[4] * y2 + e[8] * z2 + e[12];
        const cy = e[1] * x2 + e[5] * y2 + e[9] * z2 + e[13];
        const cz = e[2] * x2 + e[6] * y2 + e[10] * z2 + e[14];
        const abx = bx - ax, aby = by - ay, abz = bz - az;
        const acx = cx - ax, acy = cy - ay, acz = cz - az;
        const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
        const area2 = Math.hypot(nx, ny, nz);
        if (area2 < 0.04) continue;                        // skip tiny degenerate slivers
        anyTri = true;
        const slope = Math.abs(ny) / area2;
        const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (slope >= 0.52 && Math.abs(det) > 0.02) {
          // Walkable horizontal or sloped surface: rasterize STRICTLY inside the triangle in XZ
          const invDet = 1 / det;
          const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
          const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
          const tMinY = Math.min(ay, by, cy), tMaxY = Math.max(ay, by, cy);
          const gx0 = Math.floor(tMinX / CELL), gx1 = Math.floor(tMaxX / CELL);
          const gz0 = Math.floor(tMinZ / CELL), gz1 = Math.floor(tMaxZ / CELL);
          if ((gx1 - gx0 + 1) * (gz1 - gz0 + 1) <= 1600) {
            for (let gx = gx0; gx <= gx1; gx++) {
              const tx = (gx + 0.5) * CELL;
              for (let gz = gz0; gz <= gz1; gz++) {
                if (++work > 260) { work = 0; yield; }
                const tz = (gz + 0.5) * CELL;
                const w0 = ((bz - cz) * (tx - cx) + (cx - bx) * (tz - cz)) * invDet;
                if (w0 < -0.005) continue;
                const w1 = ((cz - az) * (tx - cx) + (ax - cx) * (tz - cz)) * invDet;
                if (w1 < -0.005) continue;
                const w2 = 1 - w0 - w1;
                if (w2 < -0.005) continue;
                const ty = Math.max(tMinY, Math.min(tMaxY, w0 * ay + w1 * by + w2 * cy));
                addWalk(gx, gz, ty);
              }
            }
          }
        } else if (slope < 0.52) {
          // Upright broken wall / steep leaning slab: horizontal blocker only (never a mid-air floor)
          yield* sampleWallTri(ax, ay, az, bx, by, bz, cx, cy, cz);
        }
      }
    }
    yield;
    if (!anyTri) return null;

    const out = [];
    // Emit Pass 1 walkable plates, merged along X where height matches within 10 cm
    const walkRows = new Map();
    walkCells.forEach(function (layers) {
      for (let i = 0; i < layers.length; i++) {
        const L = layers[i];
        let row = walkRows.get(L.gz);
        if (!row) { row = []; walkRows.set(L.gz, row); }
        row.push({ gx: L.gx, y: L.y });
      }
    });
    walkRows.forEach(function (row, gz) {
      row.sort(function (a, b) { return a.gx - b.gx; });
      let cur = null;
      const z0 = gz * CELL, z1 = z0 + CELL;
      for (let i = 0; i < row.length; i++) {
        const r = row[i];
        if (cur && r.gx === cur.gx1 + 1 && Math.abs(r.y - cur.y) <= 0.10) {
          cur.gx1 = r.gx;
          cur.ySum += r.y; cur.n++;
          cur.y = cur.ySum / cur.n;
        } else {
          if (cur) {
            const y1 = cur.y, y0 = y1 - 0.24;
            out.push({ minX: cur.gx0 * CELL, maxX: (cur.gx1 + 1) * CELL, minZ: z0, maxZ: z1, y0: y0, y1: y1, noAircraft: y1 < 2.6 });
          }
          cur = { gx0: r.gx, gx1: r.gx, y: r.y, ySum: r.y, n: 1 };
        }
      }
      if (cur) {
        const y1 = cur.y, y0 = y1 - 0.24;
        out.push({ minX: cur.gx0 * CELL, maxX: (cur.gx1 + 1) * CELL, minZ: z0, maxZ: z1, y0: y0, y1: y1, noAircraft: y1 < 2.6 });
      }
    });

    // Emit Pass 2 upright wall blockers (`noStep: true`), merging adjacent vertical slices
    const wallRows = new Map();
    wallCells.forEach(function (segs) {
      // Merge overlapping segments in same cell if sampling filled in the gap
      segs.sort(function (a, b) { return a.minY - b.minY; });
      const merged = [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const prev = merged.length ? merged[merged.length - 1] : null;
        if (prev && s.minY <= prev.maxY + 0.55) {
          if (s.minX < prev.minX) prev.minX = s.minX; if (s.maxX > prev.maxX) prev.maxX = s.maxX;
          if (s.minZ < prev.minZ) prev.minZ = s.minZ; if (s.maxZ > prev.maxZ) prev.maxZ = s.maxZ;
          if (s.maxY > prev.maxY) prev.maxY = s.maxY;
        } else {
          merged.push(s);
        }
      }
      for (let i = 0; i < merged.length; i++) {
        const s = merged[i];
        if (s.maxY - s.minY < 0.35) continue;
        let x0 = s.minX, x1 = s.maxX, z0 = s.minZ, z1 = s.maxZ;
        if (x1 - x0 < 0.20) { const m = (x0 + x1) * 0.5; x0 = m - 0.10; x1 = m + 0.10; }
        if (z1 - z0 < 0.20) { const m = (z0 + z1) * 0.5; z0 = m - 0.10; z1 = m + 0.10; }
        let row = wallRows.get(s.gz);
        if (!row) { row = []; wallRows.set(s.gz, row); }
        row.push({ x0: x0, x1: x1, z0: z0, z1: z1, y0: s.minY, y1: s.maxY });
      }
    });
    wallRows.forEach(function (row) {
      row.sort(function (a, b) { return a.x0 - b.x0; });
      let cur = null;
      for (let i = 0; i < row.length; i++) {
        const r = row[i];
        if (cur && r.x0 <= cur.x1 + 0.08 &&
            Math.abs(r.z0 - cur.z0) <= 0.12 && Math.abs(r.z1 - cur.z1) <= 0.12 &&
            Math.abs(r.y0 - cur.y0) <= 0.25 && Math.abs(r.y1 - cur.y1) <= 0.25) {
          cur.x1 = Math.max(cur.x1, r.x1);
          cur.z0 = Math.min(cur.z0, r.z0);
          cur.z1 = Math.max(cur.z1, r.z1);
          cur.y0 = Math.min(cur.y0, r.y0);
          cur.y1 = Math.max(cur.y1, r.y1);
        } else {
          if (cur) out.push({ minX: cur.x0, maxX: cur.x1, minZ: cur.z0, maxZ: cur.z1, y0: cur.y0, y1: cur.y1, noStep: true, noAircraft: (cur.y1 - cur.y0) < 2.6 });
          cur = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y0: r.y0, y1: r.y1 };
        }
      }
      if (cur) out.push({ minX: cur.x0, maxX: cur.x1, minZ: cur.z0, maxZ: cur.z1, y0: cur.y0, y1: cur.y1, noStep: true, noAircraft: (cur.y1 - cur.y0) < 2.6 });
    });
    return out;
  }

  function bodyCols(B) {
    // Primary path: exact colliders from the body's real visible solid triangles
    const exact = B.cols2 !== undefined ? B.cols2 : meshSurfaceCols(B.g);
    B.cols2 = undefined;
    if (exact && exact.length) return exact;
    // Headless / no-mesh fallback: tight per-chunk solids (never merge hollow multi-wall parts)
    const out = [];
    const real = B.chunks.filter(function (c) { return c.tris > 0; });
    const M = new THREE.Matrix4().compose(B.pos, B.q, new THREE.Vector3(1, 1, 1));
    const e = M.elements;
    const upright = B.tilt < 0.2;
    const yaw = Math.atan2(-e[2], e[0]);
    for (let i = 0; i < real.length; i++) {
      const g = real[i].gb;
      const x0 = g[0] - B.com.x, x1 = g[1] - B.com.x, y0 = g[2] - B.com.y, y1 = g[3] - B.com.y, z0 = g[4] - B.com.z, z1 = g[5] - B.com.z;
      let a = Infinity, b = -Infinity, lo = Infinity, hi = -Infinity, c0 = Infinity, c1 = -Infinity;
      for (const px of [x0, x1]) for (const py of [y0, y1]) for (const pz of [z0, z1]) {
        _cw.set(px, py, pz).applyMatrix4(M);
        if (_cw.x < a) a = _cw.x; if (_cw.x > b) b = _cw.x;
        if (_cw.y < lo) lo = _cw.y; if (_cw.y > hi) hi = _cw.y;
        if (_cw.z < c0) c0 = _cw.z; if (_cw.z > c1) c1 = _cw.z;
      }
      if (hi - lo < 0.25) continue;
      if (upright && CBZ.orientedCollider) {
        _cw.set((x0 + x1) / 2, 0, (z0 + z1) / 2).applyMatrix4(M);
        const col = CBZ.orientedCollider(_cw.x, _cw.z, (x1 - x0) / 2, (z1 - z0) / 2, yaw, lo, hi);
        col.noAircraft = (hi - lo) < 2.6;
        out.push(col);
      } else {
        const sx = (b - a) * 0.24, sz = (c1 - c0) * 0.24;
        _cw.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).applyMatrix4(M);
        out.push({ minX: a + sx, maxX: b - sx, minZ: c0 + sz, maxZ: c1 - sz, y0: Math.max(lo, _cw.y - 0.5), y1: Math.max(lo + 0.22, _cw.y), noAircraft: true });
      }
    }
    return out;
  }
  // a kept body drawn as one mesh per material (its parts' meshes merged)
  /* one material per call (a kept tower holds a hundred thousand vertices of
     wall: merging all of it in one idle job was a frame of its own); the
     rest re-queue */
  function mergeKept(g) {
    if (!g.parent) return;
    const byMat = new Map();
    for (const ms of g.children) {
      if (!ms.isMesh || ms.userData.debrisMerged) continue;
      let L = byMat.get(ms.material); if (!L) { L = []; byMat.set(ms.material, L); }
      L.push(ms);
    }
    const n3 = new THREE.Matrix3();
    let done = false;
    byMat.forEach(function (L, mt) {
      if (L.length < 2 || done) return;
      done = true;
      let nv = 0, vc = false;
      for (const ms of L) { nv += ms.geometry.attributes.position.count; if (ms.geometry.attributes.color) vc = true; }
      const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), U = new Float32Array(nv * 2), Cc = vc ? new Uint8Array(nv * 3) : null;
      let o = 0;
      for (const ms of L) {
        ms.updateMatrix();
        const e = ms.matrix.elements, A = ms.geometry.attributes;
        n3.getNormalMatrix(ms.matrix);
        const q = n3.elements;
        const pa = A.position.array, na = A.normal.array, ua = A.uv.array, ca = A.color ? A.color.array : null;
        const nsA = attrScale(A.normal, na), csA = ca ? attrScale(A.color, ca) : 1;
        for (let i = 0; i < A.position.count; i++, o++) {
          const x = pa[i * 3], y = pa[i * 3 + 1], z = pa[i * 3 + 2];
          P[o * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
          P[o * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          P[o * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          const a = na[i * 3] * nsA, b2 = na[i * 3 + 1] * nsA, c = na[i * 3 + 2] * nsA;
          let nx = q[0] * a + q[3] * b2 + q[6] * c;
          let ny = q[1] * a + q[4] * b2 + q[7] * c;
          let nz = q[2] * a + q[5] * b2 + q[8] * c;
          const nl = Math.hypot(nx, ny, nz);
          if (nl > 1e-6) { nx /= nl; ny /= nl; nz /= nl; }
          packNrmI8(nx, N, o * 3); packNrmI8(ny, N, o * 3 + 1); packNrmI8(nz, N, o * 3 + 2);
          U[o * 2] = ua[i * 2]; U[o * 2 + 1] = ua[i * 2 + 1];
          if (Cc) {
            if (ca) { packColU8(ca[i * 3] * csA, Cc, o * 3); packColU8(ca[i * 3 + 1] * csA, Cc, o * 3 + 1); packColU8(ca[i * 3 + 2] * csA, Cc, o * 3 + 2); }
            else { Cc[o * 3] = 255; Cc[o * 3 + 1] = 255; Cc[o * 3 + 2] = 255; }
          }
        }
        g.remove(ms);
        ms.geometry.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(P, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(N, 3, true));
      geo.setAttribute("uv", new THREE.BufferAttribute(U, 2));
      if (Cc) geo.setAttribute("color", new THREE.BufferAttribute(Cc, 3, true));
      geo.computeBoundingSphere();
      if (PHONE && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color", "uv"]);
      const m = new THREE.Mesh(geo, mt);
      m.matrixAutoUpdate = false;
      m.userData.debrisRubble = true; m.userData.debrisMerged = true;
      m.castShadow = !PHONE; m.receiveShadow = true;
      glassDraw(m);
      g.add(m);
    });
    g.updateMatrixWorld(true);
    if (done) workIdle.push(function () { mergeKept(g); });
  }
  C._mergeKept = mergeKept;
  function footprint(S, B) {
    const F = S.stats.foot, a = B.aabb;
    if (!a) return;
    F.minX = Math.min(F.minX, a[0]); F.maxX = Math.max(F.maxX, a[1]); F.minZ = Math.min(F.minZ, a[3]); F.maxZ = Math.max(F.maxZ, a[4]);
    // area actually covered, on a 1 m grid, from the body's oriented box
    const R = new THREE.Matrix4().makeRotationFromQuaternion(B.q);
    const lo = B.lo, hi = B.hi;
    const stepX = Math.max(0.5, (hi.x - lo.x) / 16), stepZ = Math.max(0.5, (hi.z - lo.z) / 16), stepY = Math.max(0.5, (hi.y - lo.y) / 4);
    const v = new THREE.Vector3();
    for (let x = lo.x; x <= hi.x; x += stepX) for (let y = lo.y; y <= hi.y; y += stepY) for (let z = lo.z; z <= hi.z; z += stepZ) {
      v.set(x, y, z).applyMatrix4(R).add(B.pos);
      F.cells.add(Math.floor(v.x) + "," + Math.floor(v.z));
      if (F.cells.size > 40000) return;
    }
  }
  // break a body apart: a tower into segments, a segment into chunks, a chunk into pieces
  function split(B) {
    const S = B.S;
    if (B.parts.length > 1) {
      const nSeg = Math.max(2, Math.min(6, Math.ceil(B.parts.length / 2)));
      const per = Math.ceil(B.parts.length / nSeg);
      // the segments TAKE the parts (meshes and all): nothing is copied
      const i0 = bodies.indexOf(B);
      if (i0 >= 0) bodies.splice(i0, 1);
      B.dead = true;
      if (B.g.parent) B.g.parent.remove(B.g);
      for (let i = 0; i < B.parts.length; i += per) {
        const ps = B.parts.slice(i, i + per), list = [];
        for (const p of ps) for (const c of p.chunks) list.push(c);
        for (const p of ps) if (p.meshes) for (const ms of p.meshes) B.g.remove(ms);
        const nb = makeBody(S, list, B, ps);
        if (nb) { nb.hard = 0; nb.split = (B.split || 0) + 1; }
        else shatterParts(S, B, ps);
      }
      return;
    }
    const real = B.chunks.filter(function (c) { return c.tris > 0; });
    if (real.length > 1) {
      // into groups of neighbouring chunks, as many as the budget holds
      // (the body itself frees one slot; the calmest settled free the rest)
      const i0 = bodies.indexOf(B);
      if (i0 >= 0) bodies.splice(i0, 1);
      let room = BODY_CAP - bodies.length;
      for (const b of bodies) if (b.contact && !b.onBody && b.parts.length < 2) room++;
      const n = Math.min(real.length, room, PHONE ? 6 : 12);
      if (n < 2) { shatterBody(B); return; }
      real.sort(function (a, b) { return (a.kind - b.kind) || (a.f - b.f) || (a.j - b.j) || (a.ix - b.ix) || (a.iz - b.iz); });
      const per = Math.ceil(real.length / n);
      // the old body stays on screen, frozen, until its pieces are drawn
      // (its own picture is never copied here: what it has is the ghost,
      // what it lacks is still queued and lands in the ghost)
      B.dead = true;
      B.g.position.copy(B.pos); B.g.quaternion.copy(B.q);
      const ghost = { g: B.g, n: 0, done: false };
      for (let i = 0; i < real.length; i += per) {
        const grp = real.slice(i, i + per);
        const nb = makeBody(S, grp, B, null, ghost);
        if (nb) { nb.hard = 0; nb.split = (B.split || 0) + 1; }
        else shatterChunks(S, B, grp);
      }
      if (ghost.n <= 0) workHi.push(function () { dropGhost(ghost); });
      return;
    }
    // one chunk, hard landing: pieces of itself
    if (!real[0]) { removeBody(B, false); return; }
    shatterBody(B);
  }
  // segments a full budget could not take: their pictures go as pieces
  function shatterParts(S, B, ps) {
    const pos = B.pos.clone(), q = B.q.clone(), com = B.com.clone();
    const vel = B.v.clone().multiplyScalar(0.4); if (vel.y > 0) vel.y = 0;
    let mass = 0; for (const p of ps) mass += p.mass;
    workHi.push(function () {
      const L = []; for (const p of ps) for (const c of p.chunks) if (c.tris) L.push(c);
      if (breakAt(S, L, poseOf(pos, q, com), pos, vel, mass)) { for (const p of ps) { for (const c of p.chunks) hideChunk(S, c); for (const ms of p.meshes || []) { if (ms.parent) ms.parent.remove(ms); ms.geometry.dispose(); } p.meshes = []; } return; }
      const hold = new THREE.Group();
      hold.position.copy(pos); hold.quaternion.copy(q);
      for (const p of ps) {
        if (!p.meshes) p.meshes = S.disposed ? [] : geoOf(S, p.chunks.filter(function (c) { return c.tris; }), com);
        for (const c of p.chunks) hideChunk(S, c);
        for (const ms of p.meshes) { if (ms.parent) ms.parent.remove(ms); hold.add(ms); }
      }
      hold.updateMatrix(); hold.updateMatrixWorld(true);
      shatterMeshes(S, hold.children.slice(), hold.matrix, pos, null, 0.5, vel, mass, hold);
    });
  }
  // a group of a broken body's chunks the budget could not take as a body
  function shatterChunks(S, B, grp) {
    const pos = B.pos.clone(), q = B.q.clone(), com = B.com.clone();
    const vel = B.v.clone().multiplyScalar(0.4); if (vel.y > 0) vel.y = 0;
    let mass = 0; for (const c of grp) mass += c.mass;
    workHi.push(function () {
      if (S.disposed) return;
      if (breakAt(S, grp, poseOf(pos, q, com), pos, vel, mass)) { for (const c of grp) hideChunk(S, c); return; }
      const hold = new THREE.Group();
      hold.position.copy(pos); hold.quaternion.copy(q);
      for (const ms of geoOf(S, grp, com)) hold.add(ms);
      hold.updateMatrix(); hold.updateMatrixWorld(true);
      shatterMeshes(S, hold.children.slice(), hold.matrix, pos, null, 0.5, vel, mass, hold);
    });
  }
  // the bottom storey of a pancaking block is consumed
  function shedBottom(B) {
    B.shed = false;
    if (B.parts.length < 2) return;
    B.lastShed = nowT;
    const S = B.S, p = B.parts.shift();
    // its meshes -> pieces, at the body's pose (queued: a block pancaking
    // through ten storeys sheds one every few frames)
    // (one that was never drawn on the body is not drawn for the last frame of it: its pieces are made from its solids)
    if (!p.meshes) { p.gen = null; for (const c of p.chunks) hideChunk(S, c); p.meshes = []; if (p.ghost && --p.ghost.n <= 0) dropGhost(p.ghost); }
    const hold = new THREE.Group();
    hold.position.copy(B.pos); hold.quaternion.copy(B.q);
    for (const ms of p.meshes) { B.g.remove(ms); hold.add(ms); }
    (S.D.root || CBZ.scene).add(hold);
    hold.updateMatrix();
    const at = new THREE.Vector3(0, B.lo.y, 0).applyQuaternion(B.q).add(B.pos);
    const vel = B.v.clone().multiplyScalar(0.3);
    if (vel.y > 0) vel.y = 0;
    if (S.disposed) {
      workHi.push(function () {
        if (hold.parent) hold.parent.remove(hold);
        shatterMeshes(S, hold.children.slice(), hold.matrix, at, null, 0.5, vel, p.mass, hold);
      });
    } else piecesOf(S, p.chunks.filter(function (c) { return c.tris > 0; }), B.pos, B.q, B.com, vel, hold, null);
    S.stats.pancaked++;
    const set = new Set(p.chunks);
    B.chunks = B.chunks.filter(function (c) { return !set.has(c); });
    // the new centre of mass, the meshes re-based on it
    let M = 0; const com = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const c of B.chunks) {
      const g = c.gb;
      M += c.mass; com.x += c.mass * (g[0] + g[1]) / 2; com.y += c.mass * (g[2] + g[3]) / 2; com.z += c.mass * (g[4] + g[5]) / 2;
      if (!c.tris) continue;
      x0 = Math.min(x0, g[0]); x1 = Math.max(x1, g[1]); y0 = Math.min(y0, g[2]); y1 = Math.max(y1, g[3]); z0 = Math.min(z0, g[4]); z1 = Math.max(z1, g[5]);
    }
    if (!(M > 0) || !isFinite(x0)) { removeBody(B, false); return; }
    com.divideScalar(M);
    const dl = new THREE.Vector3().copy(com).sub(B.com);
    for (const ch of B.g.children) ch.position.sub(dl);
    B.pos.add(dl.clone().applyQuaternion(B.q));
    B.com.copy(com); B.mass = M; B.invM = 1 / M;
    B.lo.set(x0, y0, z0).sub(com); B.hi.set(x1, y1, z1).sub(com);
    shapeBody(B);
    if (at.y > S.gy + 7) blowOut(S, B, at.y, Math.max(6, -B.v.y)); else pall(S, at.x, at.y, at.z, 1.2, Math.max(B.hi.x - B.lo.x, B.hi.z - B.lo.z) * 0.4);
  }

  function frameOf(B) {
    const q = B.q, R = B.R || (B.R = new Float64Array(9));
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    R[0] = 1 - 2 * (qy * qy + qz * qz); R[1] = 2 * (qx * qy - qz * qw); R[2] = 2 * (qx * qz + qy * qw);
    R[3] = 2 * (qx * qy + qz * qw); R[4] = 1 - 2 * (qx * qx + qz * qz); R[5] = 2 * (qy * qz - qx * qw);
    R[6] = 2 * (qx * qz - qy * qw); R[7] = 2 * (qy * qz + qx * qw); R[8] = 1 - 2 * (qx * qx + qy * qy);
    B.upY = R[4];
  }
  /* THE CAP IS HARD: makeBody makes its own room (freeSlot). This only
     catches a body that got in some other way: calmest settled first. */
  function relieve() {
    let guard = 16;
    while (bodies.length > BODY_CAP && guard-- > 0) if (!freeOne()) break;
  }
  const _step = [];
  function stepBodies(dt) {
    if (!bodies.length) return;
    relieve();
    const sub = Math.max(1, Math.min(4, Math.ceil(dt / (1 / 90))));
    const h = dt / sub;
    for (const B of bodies) frameOf(B);
    for (const B of baking) frameOf(B);
    for (const B of bodies) {
      let L = null;
      for (let k = 0; k < bodies.length + baking.length; k++) {
        const O = k < bodies.length ? bodies[k] : baking[k - bodies.length];
        if (O === B || O.S !== B.S && Math.abs(O.pos.x - B.pos.x) > 200) continue;
        const r = O.radius + B.radius + 0.5;
        if (Math.abs(O.pos.x - B.pos.x) > r || Math.abs(O.pos.z - B.pos.z) > r || O.pos.y > B.pos.y + 0.5) continue;
        (L || (L = [])).push(O);
      }
      B.near = L;
    }
    // (a snapshot: a body settling, splitting or making room changes the list)
    _step.length = 0;
    for (let i = bodies.length - 1; i >= 0; i--) _step.push(bodies[i]);
    let _splitsLeft = PHONE ? 2 : 4;
    for (let i = 0; i < _step.length; i++) {
      const B = _step[i];
      if (!B || B.dead || bodies.indexOf(B) < 0) continue;
      B.hard = 0; B.pancaking = false;
      for (let k = 0; k < sub && !B.dead; k++) {
        stepBody(B, h);
        if (B.shed) shedBottom(B);
      }
      if (B.dead) continue;
      B.g.position.copy(B.pos); B.g.quaternion.copy(B.q);
      // a body RESTING on a standing storey is weight on it: the load path
      // carries it (and fails under it) like any other load
      if (B.ownC.length) {
        const share = B.mass / B.ownC.length;
        for (const c of B.ownC) { if (!c.S) continue; c.ext = share; c.extT = nowT; c.S.active = Math.max(c.S.active, 1); }
      }
      crushCars(B);
      // Real-time 3D physical crush check whenever a heavy body is actively falling downward
      if (B.v.y < -2.2 && B.mass > 1.5 && B.aabb) crushPeople(B, B.pos.x, B.pos.z, Math.max(2, B.radius * 0.7));
      const S = B.S, m = S.m;
      // a hard landing on anything that is not its own stump breaks it
      const multi = B.parts.length > 1 || B.chunks.length > 1;
      const brk = multi ? m.breakV : m.shatterV;
      if (B.hard > brk && B.t > 0.05 && !B.pancaking && _splitsLeft > 0) {
        if (B.mass > 3) crushPeople(B, B.pos.x, B.pos.z, Math.max(2, B.radius * 0.7));
        if (B.parts.length > 1 && B.mass > 40) pall(S, B.pos.x, B.pos.y + B.lo.y, B.pos.z, Math.min(2.5, 0.8 + B.hard * 0.1), B.radius * 0.6);
        if (multi || B.hard > m.shatterV) { _splitsLeft--; split(B); continue; }
      }
      /* A STOREY'S WHOLE FRONT RAIL ON ONE PIECE. Outside the storeys that were
         hit a spandrel is not cut down its piers, so a piece one bay wide can
         carry thirty metres of it: it came down in one length and stood
         leaning on the heap. It breaks where it first touches. */
      if (B.contact && B.t > 0.1 && B.parts.length < 2 && B.chunks.length < 4 && Math.max(B.hi.x - B.lo.x, B.hi.z - B.lo.z) > 9.5) { shatterBody(B); continue; }
      // a toppling mass that has gone over and is touching down comes apart as it lands
      if (B.parts.length > 1 && B.contact && B.tilt > 0.62 && _splitsLeft > 0) { _splitsLeft--; split(B); continue; }
      /* A BLOCK OF STOREYS NEVER COMES TO REST ON ITS RUBBLE. Upright and
         stopped on anything but its own standing stump (whose load path
         carries it, or crushes under it), a block of several storeys is a
         wrecked frame standing on a heap: its bottom storey gives every
         few tenths of a second and it settles storey by storey to the
         ground, the last of it lying in its own pile. */
      if (B.parts.length > 1 && B.contact && !B.ownC.length && B.tilt < 0.62 && B.v.lengthSq() < 4 && nowT - B.lastShed > 0.3) { shedBottom(B); if (B.dead) continue; }
      // settle: still on something for half a second, or barely moving long
      // after the fall. Never while lying on another body that is still
      // awake (it would be left hanging in the air when that one goes: it
      // waits for that one to settle, then lies on its rubble), and a block
      // of storeys never settles whole: past its time it breaks up. Past
      // half a minute it settles whatever it is doing, and bake() still
      // keeps it nowhere nothing holds it: it drops.
      const one = B.parts.length < 2;
      if (B.t > 18 && !one && _splitsLeft > 0) { _splitsLeft--; split(B); continue; }
      if (one && !B.onBody && (B.calm > 0.5 || (B.contact && B.t > 8 && B.v.lengthSq() < 1 && B.w.lengthSq() < 0.5) || (B.contact && B.t > 18))) { bake(B); continue; }
      if (one && B.t > 30) { bake(B); continue; }
      if (B.pos.y < -120) removeBody(B, false);
    }
    // the snapshot lets go: stepBodies returns at once once nothing is
    // falling, so whatever it still listed (bodies -> their structures -> the
    // building's cut) stayed alive after the bake, the dispose and the match
    // reset (tools/probes/disaster-leak.mjs: ~40 MB on the island)
    _step.length = 0;
  }

  /* ============================================================
     6. THE API.
     ============================================================ */
  /* hint {y, r}: the world height and radius of the damage that made this
     structure — the cut is bounded to the storeys round it (see REGION).
     No hint (a condemnation, a quake, an undermine, a tool): the whole. */
  function structFor(x, start, hint) {
    const D = norm(x);
    if (!D || typeof THREE === "undefined") return null;
    let S = byGroup.get(D.grp);
    if (S && !S.disposed) return S;
    if (!start) return null;
    const tM = performance.now();
    S = makeStruct(D, hint);
    if (CBZ.impact && CBZ.impact.stage) CBZ.impact.stage("collapse.makeStruct", tM);   // a building's first hit: its shell woken (phone) + its chunk grid, all in the hit's frame
    S.gen = cutGen(S);
    owners.add(S.key);
    byGroup.set(D.grp, S);
    structs.push(S);
    if (PHONE && (structs.length > PHONE_MAX_STRUCTS || C.liveBytes() > 10 * 1048576)) {
      const cam = CBZ.camera && CBZ.camera.position;
      while (structs.length > PHONE_MAX_STRUCTS || (structs.length > 2 && C.liveBytes() > 10 * 1048576)) {
        let best = null, bestRestore = false, bestScore = -Infinity;
        for (let i = 0; i < structs.length; i++) {
          const v = structs[i];
          if (!v || v === S || v.disposed || v.job || bodies.some(function (b) { return b.S === v; })) continue;
          const d2 = cam ? ((v.ox - cam.x) * (v.ox - cam.x) + (v.oz - cam.z) * (v.oz - cam.z)) : 0;
          if (v.standingReal <= 0) {
            const sc = 1e9 + d2;
            if (sc > bestScore) { bestScore = sc; best = v; bestRestore = false; }
          } else if (v.ready && v.totalMass > 0 && v.standingMass >= v.totalMass * 0.95 && d2 > 235 * 235) {
            const sc = d2;
            if (sc > bestScore) { bestScore = sc; best = v; bestRestore = true; }
          }
        }
        if (!best) break;
        dispose(best, bestRestore ? "far" : false);
        if (bestRestore) putBack(best);
      }
    }
    return S;
  }
  // run the cutters within the frame's budget (the lab and a tool may pass
  // Infinity to cut synchronously)
  /* A PHONE'S FRAME IS SHARED. Each of the queues below had a budget of its
     own, and on a tower's worst frame they all had something to do. What is
     left of one common allowance is what the next one gets (never nothing:
     every queue moves on a little). */
  const FRAME_MS = 5;
  let frameT0 = 0;
  function bud(ms) { return PHONE ? Math.max(0.25, Math.min(ms, FRAME_MS - (performance.now() - frameT0))) : ms; }
  function runCuts(budgetMs) {
    const t0 = performance.now(), was = atOnce; if (budgetMs === Infinity) atOnce = true;
    let L = structs;
    // a building already hit is cut first, on a bigger share of the frame
    const hot = structs.filter(function (S) { return S.gen && (S.pending.length || nowT - (S.hurry || -9) < 0.5); });
    if (hot.length) { L = hot; if (budgetMs < HURRY_MS) budgetMs = HURRY_MS; if (!PHONE && hot.some(function (S) { return S.airT > nowT; })) budgetMs = Math.max(budgetMs, 9);
      // (a lorry stands at the wall until it is cut: that moment is the blow, and it is short)
      if (hot.some(function (S) { return nowT - (S.atWall || -9) < 0.25; })) budgetMs = Math.max(budgetMs, PHONE ? 14 : 26); }
    for (const S of L) {
      if (!S.gen) continue;
      // (and its wall smokes till it opens)
      if (S.pending.length && S.pending[0].p && !S.pending[0].o?.historical && nowT - (S.puffT || -9) > 0.22) {
        S.puffT = nowT; const p = S.pending[0].p;
        try { if (CBZ.cityDustKick) CBZ.cityDustKick(p.x, p.y, p.z, 1.1, dustCol(S)); } catch (e) {}
      }
      try {
        while (performance.now() - t0 < budgetMs) {
          const r = S.gen.next();
          if (r.done) { S.gen = null; break; }
          if (r.value === CBZ.WAIT && r.value && !atOnce) break;
        }
      } catch (e) {
        console.warn("[collapse] cut failed", e); S.gen = null; S.refining = false; releaseReadback(S);
        // a refine that fails leaves the standing building as it was drawn
        if (S.root && S.meshes.length) S.ready = true; else S.failed = true;
      }
      if (performance.now() - t0 >= budgetMs) break;
    }
    atOnce = was;
  }
  function ready(S) {
    if (S.ready) return true;
    if (S.gen && S.D.sync) runCuts(Infinity);
    return S.ready;
  }

  /* damage(building, point, radius, energy, dir, opts) */
  const MIN_E = 0.35;
  /* opts.frac: `energy` is a FRACTION of what brings this building down (the
     island ledger's scale: 0.35 glass out, 0.7 spalling, 1 collapse) rather
     than megajoules. It is turned into energy against the chunks it reaches,
     and the fractions add up on the building: at 1 it is condemned and comes
     down through play(), exactly as the ledger would have had it. */
  C.damage = function (bld, point, radius, energy, dir, opts) {
    opts = opts || {};
    if (!CBZ.CONFIG.COLLAPSE_V2 || !point || !(radius > 0) || !(energy > (opts.frac ? 0 : MIN_E))) return null;
    const S = bld && bld.chunks ? bld : structFor(bld, true, opts.frac >= 1 ? null : { y: point.y, r: radius, direct: opts.direct });
    if (!S || S.failed) return null;
    if (!opts.historical && opts.direct) S.direct = true;
    if (!S.job && S.active <= 0) S.restored = !!opts.historical;
    S.idle = false; S.hurry = nowT;
    const req = { k: "dmg", p: { x: point.x, y: point.y, z: point.z }, r: radius, e: energy, dir: dir || null, o: opts, bld: bld };
    // a hit on storeys the bounded cut left coarse cuts them fine first
    if (!S.region.all && !opts.frac) {
      _v3.set(point.x, point.y, point.z).applyMatrix4(S.Linv);
      wantRefine(S, _v3.y - radius, _v3.y + radius);
    }
    if (!opts.historical && opts.direct && opts.W > 0) {
      opts.hole = holeOf(S, point, dir, opts);
      if (!S.ready && (!S.cards || S.cards.length < 6)) opts.card = card(S, opts.hole);
    }
    if (!S.ready || S.pending.length || S.wantRefine || opts.direct) { S.pending.push(req); return { queued: true, key: S.key }; }
    return applyReq(S, req);
  };
  /* A direct hit (o.W kg TNT): the round pierces the wall it met and bursts in
     the room; from four kilos up it takes the bays round it as well. */
  const BAY_W = 4;
  function applyDamage(S, p, R, E, dir, direct, o) {
    swap(S);
    S.used = nowT; S.idle = false;
    if (o && o.W > 0 && o.W < BAY_W) {
      S.acts.push(strikeWall(S, p, dir, o));
      return { key: S.key, removed: 0, weakened: 0 };
    }
    if (o && o.W > 0) { S.acts.push(takeBays(S, p, R, E * 0.65, dir, direct, o)); return { key: S.key, removed: 0, weakened: 0 }; }    // (the rest of it goes into the room)
    const g = takeBays(S, p, R, E, dir, direct, o && o.historical ? o : null);
    let q; do q = g.next(); while (!q.done);
    return q.value;
  }
  function* takeBays(S, p, R, E, dir, direct, o) {
    const historical = o && o.historical;
    let core = false, n = 0;
    const lp = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(S.Linv);
    let removed = 0, weakened = 0;
    const s0 = levelOf(S, lp.y - R), s1 = levelOf(S, lp.y + R);
    for (let s = s0; s <= s1; s++) for (const c of S.levels[s]) {
      if (!c.standing) continue;
      // distance from the point to the chunk's box
      const g = c.gb;
      const dx = Math.max(g[0] - lp.x, 0, lp.x - g[1]), dy = Math.max(g[2] - lp.y, 0, lp.y - g[3]), dz = Math.max(g[4] - lp.z, 0, lp.z - g[5]);
      const d = Math.hypot(dx, dy, dz);
      if (d >= R) continue;
      const f = 1 - d / R;
      const e = E * f * f;
      c.hp -= e / c.tough;
      if (c.hp <= 0) {
        if (historical) leave(S, c, false, true);
        else {
          if (direct && !core && c.tris && d < 0.6) core = c.impactCore = true;
          // blown out: away from the charge, plus the push
          const w = new THREE.Vector3((g[0] + g[1]) / 2 - lp.x, (g[2] + g[3]) / 2 - lp.y, (g[4] + g[5]) / 2 - lp.z);
          w.applyQuaternion(S.q).normalize();
          if (dir) w.addScaledVector(new THREE.Vector3(dir.x || 0, dir.y || 0, dir.z || 0).normalize(), 0.8);
          blast(S, c, w, Math.min(2.2, 0.6 + Math.sqrt(e / Math.max(0.5, c.mass)) * 0.9));
        }
        removed++;
        if (o && ++n % (PHONE ? 2 : 6) === 0) yield;
      } else weakened++;
    }
    if (!historical) {
      S.active = Math.max(S.active, 4);
      if (removed) pall(S, p.x, Math.max(S.gy, p.y - 1), p.z, Math.min(1.0, 0.3 + removed * 0.08), Math.min(R, 4.5));
    }
    if (o && o.W > 0) { o.took = removed; yield* strikeWall(S, p, dir, o); }
    return { key: S.key, removed: removed, weakened: weakened };
  }
  function applyReq(S, q) {
    if (q.k === "air") {
      swap(S); S.used = nowT; S.idle = false;
      S.acts.push(airCut(S, q.o, q.A));
      if (q.o.cls !== "small" && q.o.cls !== "heli" && q.A.through < 60) soon(S, Math.max(0.3, q.A.through / (0.6 * Math.max(30, q.o.v || 100))), function () { S.acts.push(airOut(S, q.o, q.A)); });
      if (q.o.open) try { q.o.open(); } catch (e) {}
      return { key: S.key, removed: 1, weakened: 0 };
    }
    if (q.k === "dmg") {
      if (!q.o.frac) return applyDamage(S, q.p, q.r, q.e, q.dir, q.o.direct, q.o);
      // the ledger's fraction -> energy against what it reaches
      const lp = new THREE.Vector3(q.p.x, q.p.y, q.p.z).applyMatrix4(S.Linv);
      let T = 0;
      for (const c of S.chunks) {
        if (!c.standing || !c.tris) continue;
        const g = c.gb;
        const d = Math.hypot(Math.max(g[0] - lp.x, 0, lp.x - g[1]), Math.max(g[2] - lp.y, 0, lp.y - g[3]), Math.max(g[4] - lp.z, 0, lp.z - g[5]));
        if (d < q.r) T += c.tough;
      }
      S.frac = (S.frac || 0) + q.e;
      const r = q.e >= 0.3 ? applyDamage(S, q.p, q.r, q.e * Math.max(1, T) * 0.35, q.dir, false, q.o.historical ? { historical: true } : null) : { key: S.key, removed: 0, weakened: 0 };
      if (S.frac >= 1 && !S.job && !q.o.historical) {
        const B = q.bld, d = q.dir || {};
        C.play(B, { wound: { nx: d.x || 0, nz: d.z || 0, floor: levelOf(S, lp.y) }, preShudder: 0.3,
          onGround: function () { if (B && typeof B === "object" && !B.chunks) B.fallen = true; } });
        r.condemned = true;
      }
      return r;
    }
    if (q.k === "under") return applyUndermine(S, q.region, q.o);
    if (q.k === "shake") return applyShake(S, q.i);
    if (q.k === "fn") return q.fn(S);
    return null;
  }

  /* undermine(building, region, opts): the ground under part of it is gone */
  C.undermine = function (bld, region, opts) {
    if (!CBZ.CONFIG.COLLAPSE_V2 || !region) return null;
    const S = bld && bld.chunks ? bld : structFor(bld, true);
    if (!S || S.failed) return null;
    const req = { k: "under", region: region, o: opts || {} };
    if (!S.ready || S.pending.length) { S.pending.push(req); return { queued: true, key: S.key }; }
    return applyReq(S, req);
  };
  function inRegion(R, x, z) {
    if (R.r != null) { const dx = x - R.x, dz = z - R.z; return dx * dx + dz * dz <= R.r * R.r; }
    return x >= R.minX && x <= R.maxX && z >= R.minZ && z <= R.maxZ;
  }
  /* The region callers hand in:
       {x, z, r} or {minX, maxX, minZ, maxZ}  the ground gone from there;
         depth (or bottom, the hole's floor) on the region or in opts: what
         the falling pieces land on there (world/sinkhole.js passes its shaft)
       {ax, az, ...} with no place: the soil gives under one SIDE (a quake's
         settlement, systems/quake.js): rotation axis (ax, az), so the side
         that goes is the one the building would tilt toward */
  function applyUndermine(S, R, o) {
    swap(S);
    let n = 0;
    const placed = R.r != null || R.minX != null;
    let lnx = 0, lnz = 0, ext = 1;
    if (!placed) {
      const tx = -(R.az || 0), tz = R.ax || 0, l = Math.hypot(tx, tz) || 1;
      lnx = (tx / l) * S.cos - (tz / l) * S.sin; lnz = (tx / l) * S.sin + (tz / l) * S.cos;
      ext = Math.abs(lnx) * S.hw + Math.abs(lnz) * S.hd;
    }
    for (const c of S.levels[0]) {
      if (!c.standing || c.undermined) continue;
      if (placed) {
        const w = new THREE.Vector3(c.cx, 0, c.cz).applyMatrix4(S.L);
        if (!inRegion(R, w.x, w.z)) continue;
      } else if (c.cx * lnx + c.cz * lnz < 0.1 * ext) continue;
      c.undermined = true; n++;
    }
    const depth = (o && o.depth > 0) ? +o.depth : R.depth > 0 ? +R.depth : (R.bottom != null && isFinite(R.bottom)) ? S.gy - R.bottom : 0;
    if (placed && depth > 0) holes.push({ x: R.x, z: R.z, r: R.r, minX: R.minX, maxX: R.maxX, minZ: R.minZ, maxZ: R.maxZ, y: S.gy, depth: depth });
    S.active = Math.max(S.active, 5);
    return { key: S.key, undermined: n };
  }

  /* shake(building, intensity, dir): a quake's cyclic damage. The weakest
     walls (mostly glass, the soft storey) lose the most. */
  C.shake = function (bld, intensity, dir) {
    if (!CBZ.CONFIG.COLLAPSE_V2 || !(intensity > 0)) return null;
    const S = bld && bld.chunks ? bld : structFor(bld, true);
    if (!S || S.failed) return null;
    const req = { k: "shake", i: intensity };
    if (!S.ready || S.pending.length) { S.pending.push(req); return { queued: true, key: S.key }; }
    return applyReq(S, req);
  };
  function applyShake(S, I) {
    swap(S);
    const minSf = Math.min.apply(null, S.sf);
    let n = 0;
    for (const c of S.chunks) {
      if (!c.standing) continue;
      const soft = minSf / S.sf[c.s];
      c.hp -= I * 0.05 * (1.25 - (c.kind === 0 ? c.sol : 0.5)) * soft * (0.6 + rnd() * 0.8);
      if (c.hp <= 0.02) { crush(S, c); n++; }
    }
    S.active = Math.max(S.active, 3);
    return { key: S.key, crushed: n };
  }

  C.fracture = function (bld, opts) {
    const S = structFor(bld, true);
    if (!S) return null;
    if (opts && opts.sync) runCuts(Infinity);
    return { key: S.key, ready: S.ready };
  };
  C.isFractured = function (bld) { const S = structFor(bld, false); return !!(S && S.swapped); };

  /* forget(building): the lot is being rebuilt. Whatever of the cut building
     still stands goes; the pooled trim / veneer the cut hid comes back. */
  C.forget = function (bld) {
    const D = norm(bld);
    if (!D) return false;
    delete D.grp._cbzCutShell; scars.delete(D.grp);
    const S = byGroup.get(D.grp);
    if (S) {
      dispose(S, true);
      /* AND ITS PIECES. dispose() ends the live bodies, but a body waiting
         to be baked or dropping onto its rest went on to become kept rubble
         of a building that no longer exists, on a lot being rebuilt (or
         hanging where its support had been). They go now, with every piece
         and every kept slab the structure handed to debris.js. */
      const gone = function (B) {
        if (B.S !== S) return false;
        if (B.g.parent) B.g.parent.remove(B.g);
        B.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); });
        return true;
      };
      for (let k = baking.length - 1; k >= 0; k--) if (gone(baking[k])) baking.splice(k, 1);
      for (let k = droppers.length - 1; k >= 0; k--) if (gone(droppers[k])) droppers.splice(k, 1);
      for (let k = settled.length - 1; k >= 0; k--) if (settled[k].B.S === S) settled.splice(k, 1);
      if (CBZ.debris) { try { CBZ.debris.clear(S.key); } catch (e) {} }
      owners.delete(S.key);
    }
    restoreInterior(D.key);
    if (S && S.key !== D.key) restoreInterior(S.key);
    for (const gp of D.panes || []) if (gp) delete gp._cutFacade;
    rubbleKeys.delete(D.key);
    expandReplaced(D.grp);
    const R = retired.get(D.grp);
    if (R) {
      const touched = new Set();
      for (const r of R.inst) { r.im.instanceMatrix.array.set(r.m, r.i * 16); touched.add(r.im); }
      touched.forEach(function (im) { im.instanceMatrix.needsUpdate = true; });
      restoreLive(R.tri || [], R.walls || []);
      retired.delete(D.grp);
    }
    return true;
  };
  const finals = new WeakMap();           // group -> the last summary of a structure that is gone
  /* The support query's scratch (_sup, _col) keeps the last chunk it touched
     between calls; a chunk holds its structure, so one stale reference held
     a whole disposed building's cut alive. They let go with the structure. */
  function dropScratch() { _sup.ch = null; _sup.lch = null; _col.c = null; }
  function stripStructureColliders(S, forRebuild) {
    S.newCols.length = 0;
    S.newPlats.length = 0;
    for (const c of S.chunks) {
      for (const sc of c.subCols || []) S.deadCols.push(sc);
      for (const sp of c.subPlats || []) S.deadPlats.push(sp);
      c.subCols = null; c.subPlats = null;
    }
    if (!forRebuild) {
      // Ensure NO original building wall or floor platform survives as an
      // invisible platform after the building has finished collapsing.
      for (const oc of S.origCols || []) { if (!oc._cbzGone) { oc._cbzGone = true; S.deadCols.push(oc); } }
      if (S.b) for (const p of S.b.platforms || []) { if (!p._cbzGone) { p._cbzGone = true; S.deadPlats.push(p); } }
    }
  }
  function dispose(S, forRebuild) {
    if (forRebuild) delete S.grp._cbzCutShell;
    if (S.disposed) return;
    // a wounded building that gives its cut back (a phone keeps four) keeps its
    // wounds: they are made again when he comes near (reopen)
    if (forRebuild === "far" && S.swapped) {
      const lost = []; for (const c of S.chunks) if (!c.standing && c.tris && !c.void) lost.push(c.i);
      if (lost.length || (S.marks && S.marks.length)) scars.set(S.grp, { D: S.D, key: S.key, marks: S.marks || [], lost: lost, n: S.chunks.length, x: S.ox, z: S.oz });
    } else if (S.swapped) scars.delete(S.grp);
    dropScratch();
    try { finals.set(S.grp, summary(S)); } catch (e) {}
    // the boxes still owed to chunks that left come out now (none may be
    // left standing in the world as an invisible wall), and a body still
    // waiting on its picture copies it before the bands go
    runSurgery(S, Infinity);
    for (const b of baking) if (b.S === S) buildAll(b);
    S.disposed = true;
    while (S.cards && S.cards.length) uncard(S, S.cards[0]);
    dropSpill(S);
    const i = structs.indexOf(S); if (i >= 0) structs.splice(i, 1);
    if (byGroup.get(S.grp) === S) byGroup.delete(S.grp);
    for (let k = bodies.length - 1; k >= 0; k--) if (bodies[k].S === S) removeBody(bodies[k], false);
    // every box this structure put in the world comes out; discard any pending
    // sub-colliders/sub-platforms so flushWorld never re-adds dead boxes!
    stripStructureColliders(S, forRebuild);
    for (const oc of S.origCols || []) { oc._cbzS = null; oc._cbzCh = null; oc._cbzGone = false; }
    if (S.b) for (const p of S.b.platforms || []) { p._cbzS = null; p._cbzCh = null; p._cbzGone = false; }
    flushWorld(S, true);
    if (!forRebuild) {
      if (CBZ.markBuildingDown) CBZ.markBuildingDown(S.lot, S.b);
      if (S.standingReal <= 0 && S.lot && !S.lot.demolished) {
        if (CBZ.cityDemolition && CBZ.cityDemolition.destroy &&
            (!CBZ.cityDemolition.eligible || CBZ.cityDemolition.eligible(S.lot)) &&
            (!CBZ.cityDemolition.has || !CBZ.cityDemolition.has(S.lot))) {
          try { CBZ.cityDemolition.destroy(S.lot, { quiet: true, silent: true }); } catch (e) {}
        }
        S.lot.demolished = true;
      }
    }
    if (S.root) {
      if (S.root.parent) S.root.parent.remove(S.root);
      for (const ms of S.meshes) ms.geometry.dispose();
    }
    S.meshes.length = 0; S.pristine.length = 0;
    // what still stands in the merged meshes goes with the bands (a rebuild
    // puts back all that was taken out of them)
    if (S.swapped) for (const c of S.chunks) if (c.lr && !c.lHid) { try { hideLive(S, c); } catch (e) {} }
    if (S.swapped && !forRebuild) {
      // Zero any remaining un-detached world-pool instances (facade-trim sills/mullions,
      // masonry veneers) and live window panes so NOTHING stays floating in the sky.
      if (S.liveInst && S.liveInst.length) {
        const Z = new Float32Array(16), touched = new Set();
        for (const it of S.liveInst) {
          if (!it || !it.im || !it.im.instanceMatrix) continue;
          const arr = it.im.instanceMatrix.array, o = it.i * 16;
          if (arr[o] !== 0 || arr[o + 5] !== 0 || arr[o + 10] !== 0) {
            arr.set(Z, o); touched.add(it.im);
            if (it.e) it.e._hidden = true; else S.instHide.push({ im: it.im, i: it.i, m: it.m });
          }
        }
        touched.forEach(function (im) { im.instanceMatrix.needsUpdate = true; });
        S.liveInst.length = 0;
      }
      if (S.livePanes && S.livePanes.length) {
        for (const gp of S.livePanes) {
          if (!gp) continue;
          if (CBZ.cityPaneHoleDrop) try { CBZ.cityPaneHoleDrop(gp); } catch (e) {}
          if (gp.mesh) gp.mesh.visible = false;
          else if (CBZ._paneShow) try { CBZ._paneShow(gp, false); } catch (e) {}
        }
        S.livePanes.length = 0;
      }
      if (S.b && CBZ.hideBuildingWorldPools) { try { CBZ.hideBuildingWorldPools(S.b); } catch (e) {} }
    }
    S.xv = null;
    if (S.swapped && forRebuild) restoreLive(S.triHid, S.wallHid);
    if (S.swapped && !forRebuild && (S.instHide.length || S.triHid.length || S.wallHid.length)) retired.set(S.grp, { inst: S.instHide, tri: S.triHid, walls: S.wallHid });
    else if (S.swapped && S.instHide.length && forRebuild) {
      const touched = new Set();
      for (const r of S.instHide) { r.im.instanceMatrix.array.set(r.m, r.i * 16); touched.add(r.im); }
      touched.forEach(function (im) { im.instanceMatrix.needsUpdate = true; });
    }
    if (forRebuild && S.swapped) {
      for (const gp of S.D.panes || []) if (gp) delete gp._cutFacade;
      for (const gp of S.panes || []) if (gp._cbzWasWhole) gp._cbzWasWhole = false;
    }
  }
  /* What is left standing becomes rubble where it stands — ONLY genuinely
     ground-connected chunks may remain standing. Floating pieces of roof,
     upper-storey windowsills, or tiny isolated slivers on a condemned building
     are NEVER frozen in mid-air: they shatter/fall to the ground under gravity. */
  function bakeStanding(S) { const g = bakeStandingG(S); let q; do q = g.next(); while (!q.done); return q.value || 0; }
  function* bakeStandingG(S) {
    const left = S.chunks.filter(function (c) { return c.standing && c.tris; });
    if (!left.length) return 0;
    // Level-by-level vertical support path from non-undermined ground-floor chunks (s === 0).
    // Never walk unboundedly through lat/below so hovering/cantilevered upper slabs whose
    // supporting bays beneath are gone are NEVER baked into permanent static colliders.
    const standingSet = new Set(left);
    const groundedSet = new Set();
    for (let s = 0; s <= S.ns; s++) {
      const lv = S.levels[s];
      if (s === 0) {
        for (const c of lv) if (standingSet.has(c) && !c.undermined) groundedSet.add(c);
        continue;
      }
      for (const c of lv) {
        if (!standingSet.has(c)) continue;
        for (let k = 0; k < c.below.length; k++) {
          if (groundedSet.has(c.below[k])) { groundedSet.add(c); break; }
        }
      }
      // Non-frame interior slab tiles have no c.below; only keep them if spanned (grounded on
      // opposite sides along X or along Z on this same storey), never cantilevered over empty bays.
      if (!S.frame) {
        let changed = true;
        while (changed) {
          changed = false;
          for (const c of lv) {
            if (!standingSet.has(c) || groundedSet.has(c) || c.kind !== 1 || c.below.length) continue;
            let gxN = false, gxP = false, gzN = false, gzP = false;
            for (const nb of c.lat) {
              if (nb.s !== s || !groundedSet.has(nb)) continue;
              if (nb.cx < c.cx - 0.1) gxN = true;
              else if (nb.cx > c.cx + 0.1) gxP = true;
              if (nb.cz < c.cz - 0.1) gzN = true;
              else if (nb.cz > c.cz + 0.1) gzP = true;
            }
            if ((gxN && gxP) || (gzN && gzP)) { groundedSet.add(c); changed = true; }
          }
        }
      }
    }
    const grounded = [], floating = [];
    let baseCount = 0, maxStorey = 0;
    for (const c of left) {
      if (groundedSet.has(c)) {
        grounded.push(c);
        if (c.s === 0) baseCount++;
        if (c.s > maxStorey) maxStorey = c.s;
      } else {
        floating.push(c);
      }
    }
    // On a condemned full collapse, never freeze a skinny lone standing pier or
    // tiny remnant sliver upright: collapse it into falling rubble pieces too.
    if (S.condemned && grounded.length && (grounded.length <= 10 || (maxStorey >= 1 && baseCount <= 3))) {
      for (const c of grounded) floating.push(c);
      grounded.length = 0;
    }
    // Drop / shatter every ungrounded piece (floating roof, sills, lintels) under gravity!
    for (const c of floating) {
      leave(S, c, true);
      if (c.tris) {
        const hold = new THREE.Group();
        hold.position.set(S.ox, S.gy, S.oz); hold.quaternion.copy(S.q);
        for (const ms of geoOf(S, [c], { x: 0, y: 0, z: 0 })) hold.add(ms);
        hold.updateMatrix(); hold.updateMatrixWorld(true);
        const at = new THREE.Vector3(c.cx, c.cy, c.cz).applyMatrix4(S.L);
        shatterMeshes(S, hold.children.slice(), hold.matrix, at, null, 0.35, new THREE.Vector3(0, -1.5, 0), c.mass, hold);
        yield;
      }
    }
    if (!grounded.length) return 0;
    for (const c of grounded) leave(S, c);
    if (CBZ.debris && CBZ.debris.keep) {
      const g = new THREE.Group();
      g.position.set(S.ox, S.gy, S.oz); g.quaternion.copy(S.q);
      for (const ms of geoOf(S, grounded, { x: 0, y: 0, z: 0 })) g.add(ms);
      (S.D.root || CBZ.scene).add(g);
      // Exact visible-triangle colliders for the standing stump so blasted window
      // openings and missing corners never act as invisible floors
      let cols = yield* surfaceCols(g);
      if (!cols || !cols.length) {
        cols = [];
        for (const c of grounded) {
          const gb = c.gb;
          _cw.set((gb[0] + gb[1]) / 2, 0, (gb[4] + gb[5]) / 2).applyMatrix4(S.L);
          if (CBZ.orientedCollider) cols.push(CBZ.orientedCollider(_cw.x, _cw.z, (gb[1] - gb[0]) / 2, (gb[5] - gb[4]) / 2, S.yaw, S.gy + gb[2], S.gy + gb[3]));
        }
      }
      try { CBZ.debris.keep(g, { owner: S.key, cols: cols }); } catch (e) {}
    }
    return grounded.length;
  }

  /* ============================================================
     7. THE CONDEMNED PATH — play(desc, opts).

     structural.js (the city ledger), strike.js (one charge law) and
     disasters.js (the island) decide a building is coming down; this makes
     it come down, for real:
       the TELL     creak and dust for opts.preShudder seconds (the cut runs
                    in the background meanwhile)
       the WOUND    the struck storey is removed on the struck side: a frame
                    or a slender stack then hangs off its frame and tips toward
                    the wound; brittle masonry shears, the part over the hole
                    dropping first. A controlled drop / a framed pancake loses
                    the whole storey: the top comes straight down and crushes
                    its way to the ground. A timber house or adobe loses its
                    ground storey and folds / crumbles into it.
       the RUN-DOWN the design margin is drained so whatever the wound did
                    not bring down follows it, weakest first
     opts: wound {nx, nz, floor}, preShudder, mode (force an initiation),
           onSwap(job), onGround(job), onDone(job), quiet
     ============================================================ */
  const MODES = ["pancake", "topple", "shear", "fold", "crumble"];
  C.modeList = function () { return MODES.slice(); };
  C.registerMode = function () { /* the motion is the structure's now: nothing to register */ };
  // what WOULD this building do (tools, HUD): the same reading the wound uses
  function predictMode(P, wound) {
    const m = P.m;
    if (P.material === "timber" && P.storeys <= 3) return "fold";
    if (P.material === "adobe" || (P.brittle > 0.9 && P.h <= 16 && P.slender < 1.9)) return "crumble";
    if (P.slender >= 1.9 && m.hinge >= 0.6) return "topple";
    if (m.ductile < 0.4 && P.storeys >= 2 && P.slender <= 3.4 && (!wound || (wound.floor || 0) <= Math.max(1, P.storeys * 0.45))) return "shear";
    return "pancake";
  }
  C.predict = function (desc, wound) {
    const P = C.profile(desc);
    return { material: P.material, mode: predictMode(P, wound), slender: +P.slender.toFixed(2) };
  };

  const jobs = [];
  const SETTLE = 2.4;
  C.play = function (desc, opts) {
    if (!CBZ.CONFIG.COLLAPSE_V2) return null;
    opts = opts || {};
    const S = structFor(desc, true);
    if (!S || S.failed) return null;
    if (S.job && !S.job.finished) return S.job;
    const w = opts.wound || {};
    let nx = w.nx || 0, nz = w.nz || 0;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-3) { const a = rnd() * 6.2832; nx = Math.cos(a); nz = Math.sin(a); } else { nx /= nl; nz /= nl; }
    const job = {
      S: S, desc: desc, prof: S.prof, key: S.key,
      wound: { nx: nx, nz: nz, floor: Math.max(0, Math.min(S.ns - 1, w.floor || 0)) },
      t: 0, phase: 0, dustAcc: 0, pre: opts.preShudder != null ? opts.preShudder : 1.15,
      mode: opts.mode || (desc && desc.tight ? "pancake" : predictMode(S.prof, w)), tight: !!(desc && desc.tight),
      onSwap: opts.onSwap || null, onGround: opts.onGround || null, onDone: opts.onDone || null,
      quiet: !!opts.quiet, grounded: false, finished: false, fall: 0,
    };
    job.mode = { id: job.mode };
    S.job = job;
    jobs.push(job);
    if (!job.quiet) {
      try {
        if (CBZ.shake) CBZ.shake(1.4);
        if (CBZ.sfx) CBZ.sfx("rumble");
        if (CBZ.cityDustKick) CBZ.cityDustKick(S.ox, S.gy + 0.6, S.oz, 2.2 * S.m.dust, dustCol(S));
      } catch (e) {}
    }
    return job;
  };
  C.modeOf = function (job) { return job && job.mode ? job.mode.id : null; };

  function initiate(job) {
    const S = job.S, mode = job.mode.id, f = job.wound.floor;
    const n = job.wound;
    // the wound side: chunks whose centre lies toward the wound normal
    const lnx = n.nx * S.cos - n.nz * S.sin, lnz = n.nx * S.sin + n.nz * S.cos;   // into building axes
    const ext = Math.abs(lnx) * S.hw + Math.abs(lnz) * S.hd;
    const side = function (c) { return (c.cx * lnx + c.cz * lnz) > -0.2 * ext; };
    const kill = function (c, dir) { if (c.standing) blast(S, c, dir, 0.8); };
    const out = new THREE.Vector3(n.nx, 0.15, n.nz);
    if (job.rec && job.rec.cutMesh && !job.tight) {
      // The actual holes already exist. Yield the overloaded connections
      // first instead of erasing an arbitrary half of the floor.
      // (the side that was hit goes first: what stands leans over it)
      for (const c of S.levels[f]) if (c.standing) c.hp *= side(c) ? (c.hp < 1 ? 0.5 : 0.72) : 0.95;
      S.capMulRate = 0.36;
    } else if (mode === "pancake" || job.tight) {
      // the whole storey: the top comes straight down on what is under it
      for (const c of S.levels[f]) kill(c, job.tight ? null : out);
      if (S.ns > 6 && f + 1 <= S.ns) for (const c of S.levels[f + 1]) if (c.kind === 0) kill(c, null);
    } else if (mode === "fold" || mode === "crumble") {
      for (const c of S.levels[0]) if (c.kind === 0 || rnd() < 0.5) kill(c, out);
      S.capMulRate = 0.6;
    } else {
      // topple / shear: the struck side of the struck storey (two storeys on a tall one)
      const k = S.ns > 8 ? 2 : 1;
      for (let s = f; s < Math.min(S.ns, f + k); s++) for (const c of S.levels[s]) if (side(c)) kill(c, out);
      if (mode === "topple") S.rigid = true;
    }
    S.active = Math.max(S.active, 6);
    S.condemned = true;
  }

  /* IT LEANS BEFORE IT GOES: a hand's breadth at the eaves, toward the side
     that was hit, in jerks; panes burst, plaster comes off the edge, each
     groan louder than the last. (Only a house cut whole: one that is still
     drawn half by the city's own meshes would lean out of itself.) */
  const _lq = HAS3 ? new THREE.Quaternion() : null, _la = HAS3 ? new THREE.Vector3() : null;
  function lean(S, job) {
    if (!S.swapped || !S.root || !S.ready || !S.region.all || S.liveSrc.length || job.tight) return;
    const k = Math.min(1, job.t / Math.max(0.3, job.pre)), a = (0.0016 + 0.009 * k * k) * (1 + 0.12 * Math.sin(job.t * 23) * k) / Math.max(0.7, S.h / 22);
    const n = job.wound;
    // (about the foot, over toward the wound)
    _la.set(n.nz, 0, -n.nx).applyQuaternion(_lq.copy(S.q).invert());
    S.root.quaternion.copy(S.q).multiply(_lq.setFromAxisAngle(_la, Math.min(0.02, a)));
    S.root.updateMatrix(); S.root.updateMatrixWorld(true); S.leaning = true;
    if (nowT < (job.creak || 0)) return;
    job.creak = nowT + 0.75 - 0.5 * k;
    try {
      if (CBZ.sfx) CBZ.sfx("rumble", { volume: 0.35 + 0.5 * k, dist: camTo(S) });
      const c = S.chunks[(rnd() * S.chunks.length) | 0];
      if (c && c.kind === 0 && c.standing && !c.hidden && c.rg && c.s < S.ns) {
        const o = OUTN[c.f], fp = facePlane(S, c.f), g = c.glA > 0.1;
        _v3.set(c.f < 2 ? c.cx : fp + o[0] * 0.2, c.cy, c.f < 2 ? fp + o[2] * 0.2 : c.cz).applyMatrix4(S.L);
        if (g) { eachTri(S, c, [-1e9, 1e9, -1e9, 1e9, -1e9, 1e9], function () { return []; }, isGlass); c.glA = 0; }
        if (CBZ.debris) CBZ.debris.chips(_v3.x, _v3.y, _v3.z, g ? { kind: "glass", count: 9, power: 0.8, dust: false } : { material: S.coreMat, count: 5, power: 0.5 });
      }
    } catch (e) {}
  }
  function unlean(S) {
    if (!S.leaning) return;
    S.leaning = false;
    S.root.quaternion.copy(S.q); S.root.updateMatrix(); S.root.updateMatrixWorld(true);
  }
  /* THE WAVE. A building coming down pushes the air of its rooms out along the
     ground, thick with it, faster than a man runs. It goes where the street
     goes: against a wall it stops, and what could not go that way goes on
     down the open ends. It hides the view for a quarter of a minute and
     leaves the ground grey (city/demolition.js). */
  const waves = [];
  function startWave(S) {
    if (!CBZ.gpuParticles || waves.length > 2) return;
    const n = PHONE ? 9 : 15, R0 = Math.max(S.hw, S.hd) + 1, reach = Math.min(75, 16 + S.h * 1.7), rays = [];
    for (let i = 0; i < n; i++) {
      const a = (i + rnd() * 0.5) / n * 6.2832, dx = Math.cos(a), dz = Math.sin(a), r0 = Math.min(Math.abs(dx) > 1e-3 ? S.hw / Math.abs(dx) : 1e9, Math.abs(dz) > 1e-3 ? S.hd / Math.abs(dz) : 1e9) + 1;
      rays.push({ dx: dx, dz: dz, r0: r0, far: 0, r: 0 });
    }
    waves.push({ open: 0, S: S, t: 0, acc: 0, rays: rays, reach: reach, push: 1, col: dustCol(S), y: S.gy, x: S.ox, z: S.oz, k: Math.min(1.5, 0.75 + S.h / 40) * Math.min(1.25, S.m.dust), T: 4 + Math.min(4, S.h / 14), R0: R0 });
  }
  // whoever and whatever the front has gone over is grey with it (city/crashfx.js dustOn)
  function dustThose(w) {
    if (!CBZ.dustOn || CBZ.game && CBZ.game.mode !== "city") return;
    const n = w.rays.length, seen = w.seen || (w.seen = new Set());
    const one = function (a, car) {
      if (!a || !a.pos || seen.has(a) || a.dead && car || (!car && (a.inCar || a._parked || a.culled))) return;
      const dx = a.pos.x - w.x, dz = a.pos.z - w.z, d = Math.hypot(dx, dz);
      if (d > w.reach * w.push + w.R0 || Math.abs((a.pos.y || 0) - w.y) > 7) return;
      const q = w.rays[Math.round((Math.atan2(dz, dx) / 6.2832 + 1) * n) % n];
      if (!q.far || d > q.r0 + q.r + 1) return;
      seen.add(a);
      CBZ.dustOn(a, w.col, 1.15 - 0.75 * d / (w.reach + w.R0), car);
    };
    const pa = CBZ.city && CBZ.city.playerActor;
    if (pa && CBZ.player && !CBZ.player.driving) one(pa, false);
    for (const p of CBZ.cityPeds || []) one(p, false);
    for (const p of CBZ.cityCops || []) one(p, false);
    for (const c of CBZ.cityCars || []) one(c, true);
  }
  function stepWaves(dt) {
    const GP = CBZ.gpuParticles;
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.t += dt; w.acc += dt;
      if (w.t > w.T || !GP) { waves.splice(i, 1); continue; }
      // (how far each way is open is looked up one way a frame)
      const u = w.rays.find(function (q) { return !q.far; });
      if (u) {
        u.far = w.reach;
        if (CBZ.rayColliders) { try { const q = {}; if (CBZ.rayColliders(w.x + u.dx * u.r0, w.y + 3, w.z + u.dz * u.r0, u.dx, 0, u.dz, w.reach, q) && q.t > 0) u.far = q.t; } catch (e) {} }
        if (u.far > w.reach * 0.7) w.open++;
        w.push = Math.min(1.6, 1 + 0.5 * (1 - w.open / w.rays.length));
      }
      if (w.acc < 0.17) continue;
      w.acc = 0;
      const f = 1 - Math.pow(1 - w.t / w.T, 2.2);
      dustThose(w);
      for (const q of w.rays) {
        if (!q.far) continue;
        const lim = q.far < w.reach * 0.7 ? Math.max(1, q.far - 1.5) : q.far * w.push, r = Math.min(lim, f * w.reach * w.push);
        if (q.r >= lim && rnd() < 0.7) continue;                  // it has filled that way
        q.r = r;
        const o = q.r0 + r * (0.55 + 0.45 * rnd()), s = (rnd() - 0.5) * (2 + r * 0.35), v = (1 - f) * 9 + 1.5;
        GP.emit("dust", { x: w.x + q.dx * o - q.dz * s, y: w.y + 1.4 + rnd() * 1.6, z: w.z + q.dz * o + q.dx * s, n: 1, r: 1.2, rUp: 0.5, vx: q.dx * v, vz: q.dz * v, vy: 0.5 + rnd() * 0.6, vr: 0.8,
          life: 14 + rnd() * 6, size: 4.5 * w.k, grow: 13 * w.k, color: w.col, op: 0.85, drag: 0.5, buoy: 0.03, turb: 0.9 });
      }
    }
  }

  function stepJobs(dt) {
    for (let i = jobs.length - 1; i >= 0; i--) {
      const job = jobs[i], S = job.S;
      job.t += dt;
      if (S.disposed && job.phase < 2) job.phase = 2;
      if (job.phase === 0) {
        job.dustAcc += dt;
        if (job.dustAcc > 0.28 && !job.quiet) {
          job.dustAcc = 0;
          try {
            if (CBZ.cityDustKick) CBZ.cityDustKick(S.ox + (rnd() - 0.5) * S.w, S.gy + 0.5, S.oz + (rnd() - 0.5) * S.d, 1.4 * S.m.dust, dustCol(S));
            if (CBZ.shake) CBZ.shake(0.5);
          } catch (e) {}
        }
        lean(S, job);
        if (job.t >= job.pre && (ready(S) || S.failed)) {
          unlean(S);
          if (S.failed) {
            try { if (job.onSwap) job.onSwap(job); if (job.onGround) job.onGround(job); if (job.onDone) job.onDone(job); } catch (e) {}
            job.finished = true; jobs.splice(i, 1); continue;
          }
          swap(S);
          try { if (job.onSwap) job.onSwap(job); } catch (e) {}
          initiate(job);
          job.phase = 1; job.t = 0;
          if (!job.quiet) { try { if (CBZ.sfx) CBZ.sfx("explosion"); if (CBZ.shake) CBZ.shake(2.6); } catch (e) {} }
        }
        continue;
      }
      if (job.phase === 1) {
        // the run-down: after the wound has had its say, drain margin all the way down
        // so unloaded roof edges and isolated corner piers fail cleanly into rubble
        if (S.capMul > 1) S.capMul = 1;
        if (job.t > 1.2) S.capMul = Math.max(job.t > 3.5 ? 0.004 : 0.08, S.capMul - dt * (S.capMulRate || 0.24));
        S.active = Math.max(S.active, 1);
        const standing = S.standingMass / Math.max(1e-6, S.totalMass);
        // Once the condemned building has mostly collapsed, release ANY remaining
        // isolated roof pieces, upper sills, or lone narrow piers through the physics solver!
        if (!job._fin && (standing < 0.08 || job.t > 6.5) && S.standingCount > 0) {
          detach(S, S.chunks.filter(c => c.standing), true);
          continue;
        }
        const mine = bodies.filter(function (b) { return b.S === S; }).length;
        job.fall = job.t;
        if (!job.grounded && ((standing < 0.5 && (S.stats.baked > 0 || job.t > 3)) || job.t > 12)) {
          job.grounded = true;
          if (!job.quiet && !job.waved) { job.waved = true; startWave(S); }
          try { if (job.onGround) job.onGround(job); } catch (e) {}
          if (!job.quiet) { try { if (CBZ.sfx) { CBZ.sfx("collapse"); CBZ.sfx("rumble", { delay: 0.35 }); } if (CBZ.shake) CBZ.shake(Math.min(4.5, 1.6 + S.h * 0.055)); } catch (e) {} }
        }
        const waiting = baking.some(function (b) { return b.S === S; });
        if (job._fin || (standing < 0.02 && !mine && !waiting) || job.t > 30) {
          // Time-slice finalize (surgery -> baking bodies -> standing rubble) so a
          // large skyscraper finishing collapse never freezes one frame for seconds.
          if (!job._fin) {
            runSurgery(S, 12);
            if (S.surgI < S.surgQ.length) continue;
            // Strip remaining building colliders & platforms BEFORE settling bodies/standing
            // rubble so falling debris never settles onto disappearing upper-floor colliders.
            stripStructureColliders(S, false);
            flushWorld(S, true);
            const mineB = bodies.filter(function (b) { return b.S === S; })
              .sort(function (a, b) { return (a.pos.y + a.lo.y) - (b.pos.y + b.lo.y); });
            for (const b of mineB) bake(b);
            job._fin = 1;
          }
          if (job._fin === 1) {
            const _bt0 = performance.now();
            let _remBake = false;
            for (let bi = 0; bi < baking.length; ) {
              const b = baking[bi];
              if (b.S !== S) { bi++; continue; }
              let _partsDone = true;
              for (const p of b.parts) {
                if (p.meshes) continue;
                if (!p.gen) p.gen = partSteps(p);
                let q;
                do { q = p.gen.next(); } while (!q.done && performance.now() - _bt0 < 12);
                if (!q.done) { _partsDone = false; _remBake = true; break; }
                p.gen = null;
              }
              if (!_partsDone) break;
              if (!b.sure) {
                if (!heldAt(b, null)) {
                  baking.splice(bi, 1);
                  drop(b);
                  if (performance.now() - _bt0 >= 12) { _remBake = true; break; }
                  continue;
                }
                b.sure = true;
                b.g.updateMatrixWorld(true);
              }
              if (b.cols2 === undefined) {
                if (!b.colG) b.colG = surfaceCols(b.g);
                let q;
                do { q = b.colG.next(); } while (!q.done && performance.now() - _bt0 < 12);
                if (!q.done) { _remBake = true; break; }
                b.colG = null;
                b.cols2 = q.value;
                if (performance.now() - _bt0 >= 12) { _remBake = true; break; }
              }
              baking.splice(bi, 1);
              keepBody(b);
              if (performance.now() - _bt0 >= 12) { _remBake = true; break; }
            }
            if (_remBake) continue;
            job._fin = 2; job._bsG = bakeStandingG(S);
          }
          if (job._fin === 2 && job._bsG) {
            const _st0 = performance.now();
            let _q;
            do { _q = job._bsG.next(); } while (!_q.done && performance.now() - _st0 < 12);
            if (!_q.done) continue;
            job._bsG = null;
          }
          if (!job.grounded) { job.grounded = true; try { if (job.onGround) job.onGround(job); } catch (e) {} }
          flushWorld(S, true);
          dispose(S, false);
          job.phase = 2; job.t = 0; job._fin = 0;
        }
        continue;
      }
      if (job.t >= SETTLE) {
        job.finished = true;
        try { if (job.onDone) job.onDone(job); } catch (e) {}
        jobs.splice(i, 1);
      }
    }
  }
  C.active = function () { return jobs.length; };
  // the real rubble of this lot lies on the ground already (demolition.js
  // need not raise a stand-in mound)
  C.leftRubble = function (key) { for (const j of jobs) if (j.key === key && j.phase >= 1) return true; return !!rubbleKeys.has(key); };
  const rubbleKeys = new Set();

  /* ============================================================
     8. THE CARVE SEAM. Once a building is cut, the original walls are not
     drawn: a rocket's carve (CBZ.cityCarveWall, the one every warhead and
     fracture.js goes through) on a cut building is turned into chunk damage
     at the same seat, sized from the carve (or the charge's own TNT mass).
     ============================================================ */
  function structAt(x, y, z) {
    for (const S of structs) {
      if (!S.swapped || S.disposed) continue;
      const dx = x - S.ox, dz = z - S.oz;
      const lx = dx * S.cos - dz * S.sin, lz = dx * S.sin + dz * S.cos;
      if (Math.abs(lx) < S.hw + 0.8 && Math.abs(lz) < S.hd + 0.8 && y > S.gy - 1 && y < S.gy + S.h + 2) return S;
    }
    return null;
  }
  // is this cut building's own drawing up (city/metro.js: else its far copy stands)
  C.shown = function (grp) { const S = byGroup.get(grp); return !!(S && S.swapped && !S.disposed && S.root && S.root.parent && S.root.visible); };
  // how much of it still stands, 0..1 (its heap is no bigger than what has come down)
  C.left = function (grp) { const S = byGroup.get(grp); return S && !S.disposed && S.swapped ? Math.max(0, Math.min(1, S.standingMass / Math.max(1e-6, S.totalMass))) : 0; };
  // is there a wall at this place of it (city/roomfire.js: no soot on air)
  C.wallStands = function (grp, x, y, z) {
    const S = byGroup.get(grp); if (!S || !S.swapped || S.disposed) return true;
    // (nor where a slot has been cut through what still stands)
    if (S.slots) { _v3.set(x, y, z).applyMatrix4(S.Linv); for (const H of S.slots) { const n = _v3.getComponent(H.ax); if (n < H.w0 - 0.3 || n > H.w1 + 0.3) continue; const u = _v3.getComponent(HU[H.ax]) - H.u, v = _v3.y - H.v, a = Math.atan2(v, u), L = H.a, m = L.length; let k = 0; while (k < m && L[k] < a) k++; if (Math.hypot(u, v) < Math.max(H.rr[k % m], H.rr[(k + m - 1) % m]) * 0.92) return false; } }
    const c = chunkAtWorld(S, x, y, z); return !c || c.void || (c.standing && !c.hidden); };
  C.stands = function (x, y, z) { const S = structs.length ? structAt(x, y, z) : null; return !!(S && !S.condemned && S.standingReal > 0); };
  function wrapCarve() {
    if (C._carveWrapped || typeof CBZ.cityCarveWall !== "function") return;
    const orig = CBZ.cityCarveWall;
    CBZ.cityCarveWall = function (x, y, z, r, o) {
      const S = structs.length ? structAt(x, y, z) : null;
      if (S) {
        const W = o && o.charge && o.charge.W > 0 ? o.charge.W : 0;
        _v3.set(x, y, z).applyMatrix4(S.Linv);
        const lx = _v3.x, lz = _v3.z, X = S.hw - Math.abs(lx) < S.hd - Math.abs(lz), n = new THREE.Vector3(X ? Math.sign(lx) : 0, 0, X ? 0 : Math.sign(lz)).applyQuaternion(S.q);
        if (!(W > 0) && o && o.storey) applyDamage(S, { x: x, y: y, z: z }, Math.max(1.4, (r || 1) * 1.6), 1.2 * Math.pow(Math.max(0.4, r || 1), 3) + 0.8, null);
        else applyDamage(S, { x: x, y: y, z: z }, Math.max(1.4, Math.cbrt(W) * 1.7), 4.2 * W, n, true, { W: W > 0 ? W * (o.charge.contact === false ? 0.7 : 1) : 5.6 * Math.pow(Math.max(0.3, r || 1), 3) * 0.3 });
        return null;
      }
      return orig.apply(this, arguments);
    };
    C._carveWrapped = true;
  }
  if (typeof CBZ.cityCarveWall === "function") wrapCarve();

  /* ============================================================
     9. THE FRAME.
     ============================================================ */
  function update(dt) {
    if (!(dt > 0)) return;
    if (scars.size) stepScars(dt);
    if (!structs.length && !waves.length && !bodies.length && !jobs.length && !work.length && !workHi.length && !workIdle.length && !droppers.length && !baking.length && !settled.length) return;
    const t0 = performance.now();
    dt = Math.min(dt, 0.1);
    nowT += dt; frameT0 = t0;
    freeBudget = FREE_PER_FRAME;
    runCuts(SLICE_MS);
    let ta = performance.now(); prof("cut", ta - t0);
    for (let i = structs.length - 1; i >= 0; i--) {
      const S = structs[i];
      if (freed(S.grp) && !S.job) {
        // the streamer let the town go: the cut with it, its wounds kept (it stood on, through the house built there next)
        S.instHide.length = S.triHid.length = S.wallHid.length = 0; for (const c of S.chunks) c.lr = null;
        try { dispose(S, "far"); } catch (e) { console.warn("[collapse] let go", e); }
        continue;
      }
      if (!S.ready) continue;
      if (S.wantRefine && !S.gen) { const w = S.wantRefine; S.wantRefine = null; S.ready = false; S.gen = refineGen(S, w[0], w[1]); continue; }
      // (a frame apiece: the building's own drawing out and its pieces in, then a round, then the next)
      if (S.pending.length && !S.swapped && S.pending[0].o && S.pending[0].o.direct) { swap(S); S.idle = false; continue; }
      while (S.pending.length) { const q = S.pending.shift(); try { applyReq(S, q); } catch (e) { console.warn("[collapse] request", e); } if (q.o && q.o.direct) break; }
      if (scars.size && scars.has(S.grp)) reopen(S);
      // (a building that is going is cut through while it still leans)
      if (S.job && !S.precut && S.spans.length) { S.precut = true; for (const sp of S.spans) if (!sp.done) { sp.done = true; S.promo.push(sp); } }
      if (S.promo.length && S.job) flushSpans(S, null, bud(PHONE ? 1.2 : 3));
      if (!S.swapped) { if (S.idle && nowT - S.used > (PHONE ? 8 : 25)) dispose(S, true); continue; }
      stepSoon(S);
      if (S.spill || S.films) stepSpill(S, dt);
      if (S.acts.length) runActs(S);
      if (S.ragQ.length || S.ragG) ragEdges(S, bud(PHONE ? 1 : 2));
      else if (S.railQ && S.railQ.size && !S.gen && !S.refining) trimRails(S, bud(PHONE ? 0.8 : 1.5));
      if (S.promo.length && !S.job) flushSpans(S, null, bud(PHONE ? 1.2 : 3));
      if (S.xv && nowT - S.xT > 2) S.xv = null;           // the live sources' read-back arrays (viewOf)
      S.tick += dt;
      // (a phone puts the load path off to the next frame when this one is full, twice at most)
      // (nor while a hole is still being cut in it: the two together were the worst frames of a tower)
      if (S.active > 0 && S.tick >= TICK && !(S.acts.length && S.tick < 0.7) && (!PHONE || S.tick > TICK + 0.07 || performance.now() - frameT0 < 2)) {
        const G = S.loadG || (S.loadG = loadsG(S, false)), t0 = performance.now(), ms = PHONE ? 1.5 : (S.condemned || S.job) ? 8 : 3;
        let over = true;
        try { while (!(over = G.next().done) && performance.now() - t0 < ms); } catch (e) { console.warn("[collapse] loads", e); }
        if (over) {
          S.loadG = null; S.tick = 0;
          let changed = 0;
          try { changed = solve(S); } catch (e) { console.warn("[collapse] solve", e); }
          if (!changed && !S.condemned) S.active -= TICK;
        }
      }
      { const tb = performance.now(); prof("solve", tb - ta); ta = tb; }
      runSurgery(S, bud(SURG_MS));
      flushWorld(S);
      { const tb = performance.now(); prof("boxes", tb - ta); ta = tb; }
      // a building nothing is left of, with nothing falling, is done
      if (S.standingReal <= 0 && !S.job && !bodies.some(function (b) { return b.S === S; }) && !baking.some(function (b) { return b.S === S; })) {
        dispose(S, false);
        const tb = performance.now(); prof("dispose", tb - ta); ta = tb;
      }
    }
    ta = performance.now();
    stepBodies(dt);
    { const tb = performance.now(); prof("bodies", tb - ta); ta = tb; }
    // (what falls has had its share of a phone's frame: the pieces take what is left of it)
    // (and what is left after a hole has been cut in this frame: put off five frames at most)
    if (workLate < 5 && performance.now() - frameT0 > (PHONE ? 4 : 6)) workLate++; else { workLate = 0; runWork(bud(WORK_MS)); }
    stepBaking();
    { const tb = performance.now(); prof("work", tb - ta); ta = tb; }
    stepDroppers(dt);
    watchSettled();
    { const tb = performance.now(); prof("settle", tb - ta); ta = tb; }
    stepJobs(dt);
    if (waves.length) stepWaves(dt);
    // what the bodies and the queue changed this frame: the standing bands'
    // vertex ranges (the world's boxes went out once, in the loop above)
    for (const S of structs) flushMeshes(S);
    prof("jobs", performance.now() - ta);
    const ms = performance.now() - t0;
    stats.frames++; stats.ms += ms; if (ms > stats.msMax) stats.msMax = ms;
    stats.awakeSum += bodies.length;
  }
  C.update = update;
  const profT = {};
  function prof(k, ms) { const r = profT[k] || (profT[k] = { sum: 0, max: 0 }); r.sum += ms; if (ms > r.max) r.max = ms; }
  if (CBZ.onUpdate) CBZ.onUpdate(34.46, function (dt) { update(dt > 0.25 ? 0.25 : dt); });

  /* ---- what is happening (tools, the lab, storyboards) ---------------------- */
  function summary(S) {
    const st = S.stats;
    const F = st.foot;
    let standingLv = 0;
    for (let s = 0; s <= S.ns; s++) if (S.levels[s].some(function (c) { return c.standing && c.tris; })) standingLv++;
    return {
      key: S.key, material: S.material, rigid: S.rigid, ready: S.ready, swapped: S.swapped,
      storeys: S.ns, bays: [S.nx, S.nz], chunks: st.chunks, cells: S.chunks.length, tris: st.tris, cutMs: st.cutMs,
      standing: S.chunks.filter(function (c) { return c.standing && c.tris; }).length, standingLevels: standingLv,
      standingMass: +(S.standingMass / Math.max(1e-6, S.totalMass)).toFixed(3),
      crushed: st.crushed, blasted: st.blasted, detached: st.detached, bodies: st.bodies, pieces: st.pieces, baked: st.baked,
      carsCrushed: st.carsCrushed, tipped: st.tipped, maxTiltDeg: Math.round(st.maxTilt * 57.3), pancaked: st.pancaked,
      firstFall: st.firstFall >= 0 ? +st.firstFall.toFixed(2) : null, lastSettle: st.lastSettle >= 0 ? +st.lastSettle.toFixed(2) : null,
      soft: S.soft, sf: S.sf ? S.sf.map(function (v) { return +v.toFixed(2); }) : null,
      footprint: isFinite(F.minX) ? { minX: +F.minX.toFixed(1), maxX: +F.maxX.toFixed(1), minZ: +F.minZ.toFixed(1), maxZ: +F.maxZ.toFixed(1), area: F.cells.size } : null,
      memBytes: S.meshes.reduce(function (a, m) { const g = m.geometry.attributes; return a + (g.position.array.byteLength + g.normal.array.byteLength + g.uv.array.byteLength + (g.color ? g.color.array.byteLength : 0)); }, 0)
        + S.pristine.reduce(function (a, p) { return a + p.byteLength; }, 0),
      drawCalls: S.meshes.length,
      // the bounded cut: which storeys were cut fine, what each half holds
      region: S.region.all ? "all" : (function () { const r = []; let a = -1; for (let s = 0; s <= S.ns + 1; s++) { const f = s <= S.ns && S.region.fine[s] === 1; if (f && a < 0) a = s; if (!f && a >= 0) { r.push(a + "-" + (s - 1)); a = -1; } } return r.join(","); })(),
      vertsFine: S.meshes.length ? S.chunks.reduce(function (a, c) { if (!c.rg || !fineLevel(S, c.s)) return a; for (let k = 2; k < c.rg.length; k += 3) a += c.rg[k]; return a; }, 0) : 0,
      vertsCoarse: S.meshes.length ? S.chunks.reduce(function (a, c) { if (!c.rg || fineLevel(S, c.s)) return a; for (let k = 2; k < c.rg.length; k += 3) a += c.rg[k]; return a; }, 0) : 0,
      livePanes: S.livePanes.length, liveInst: S.liveInst.length, srcTris: st.srcK || null, outTris: st.outK || null,
      liveTris: S.chunks.reduce(function (a, c) { return a + (c.lHid ? 0 : (c.ltris || 0)); }, 0), spans: S.spans.length, spansCut: S.spans.filter(function (sp) { return sp.done; }).length, liveWalls: S.liveWalls.size, liveKB: Math.round((S.liveBytes || 0) / 1024),
      outcome: st.maxTilt > 0.75 ? "topple" : st.pancaked >= 2 ? "pancake" : st.detached > 0 ? "partial" : st.crushed + st.blasted > 0 ? "holed" : "intact",
    };
  }
  C.stats = function (bld) {
    if (bld == null) {
      return { structures: structs.length, bodies: bodies.length, cuts: stats.cuts, tris: stats.tris, pieces: stats.pieces, bodiesMade: stats.bodiesMade,
        maxAwake: stats.maxAwake, awakeAvg: stats.frames ? +(stats.awakeSum / stats.frames).toFixed(2) : 0,
        msAvg: stats.frames ? +(stats.ms / stats.frames).toFixed(3) : 0, msMax: +stats.msMax.toFixed(2),
        carsCrushed: stats.carsCrushed, baked: stats.baked, shattered: stats.shattered, crushed: stats.crushed, blasted: stats.blasted,
        cap: BODY_CAP, device: DEVICE, capSettled: stats.capSettled, capShattered: stats.capShattered,
        drops: stats.drops, rewoken: stats.rewoken, refines: stats.refines || 0, liveMB: +(C.liveBytes() / 1048576).toFixed(1), dropping: droppers.length, baking: baking.length, kept: settled.length,
        prof: Object.keys(profT).reduce(function (o, k) { o[k] = { avg: +(profT[k].sum / Math.max(1, stats.frames)).toFixed(3), max: +profT[k].max.toFixed(1) }; return o; }, {}) };
    }
    const S = bld && bld.chunks ? bld : structFor(bld, false);
    if (S) return summary(S);
    const D = norm(bld);
    return D ? (finals.get(D.grp) || null) : null;
  };
  /* NOTHING IN THE AIR (the lab's probe): every settled body (kept rubble,
     waiting on its picture) whose hull is more than `gap` m above whatever
     could hold it (the ground, a stump, any collider but its own, a crushed
     car). Bodies still awake and bodies dropping are falling, not resting:
     they are counted apart. */
  C.unsupported = function (o) {
    const gap = (o && o.gap) || 0.5;
    const out = { kept: settled.length, air: 0, worst: 0, falling: bodies.length + droppers.length, list: [] };
    const check = function (B, own) {
      refreshCols(B, own);
      const d = gapUnder(B);
      if (d > gap) {
        out.air++; if (d > out.worst) out.worst = +d.toFixed(2);
        if (out.list.length < 12) out.list.push({ key: B.S.key, x: +B.pos.x.toFixed(1), y: +(B.pos.y + B.lo.y).toFixed(1), z: +B.pos.z.toFixed(1), gap: +d.toFixed(2), chunks: B.chunks.length });
      }
    };
    for (const e of settled) if (e.B.g.parent) check(e.B, new Set(e.rec.cols));
    for (const B of baking) check(B, null);
    return out;
  };
  /* CBZ.debrisAudit's `collapse` source: kept structural rubble hanging
     over nothing (C.unsupported), and the falling bodies' speed and height. */
  (CBZ.debrisAuditSources || (CBZ.debrisAuditSources = {})).collapse = function (o) {
    o = o || {};
    const u = C.unsupported({ gap: o.gap || 0.5 });
    const fastV = o.fast || 30, high = o.high || 120;
    const r = { floating: u.air, worstGap: u.worst, list: u.list.slice(0, 6), falling: u.falling, kept: u.kept,
      fast: 0, high: 0, maxSpeed: 0, maxHeight: 0 };
    for (const B of bodies) {
      const sp = B.v.length();
      if (sp > r.maxSpeed) r.maxSpeed = +sp.toFixed(1);
      if (sp > fastV) r.fast++;
      let g = 0;
      try { g = B.S.D.groundAt ? B.S.D.groundAt(B.pos.x, B.pos.z) : (CBZ.groundAt ? CBZ.groundAt(B.pos.x, B.pos.z) : 0); } catch (e) { g = 0; }
      const h = B.pos.y + (B.lo ? B.lo.y : 0) - (isFinite(g) ? g : 0);
      if (h > r.maxHeight) r.maxHeight = +h.toFixed(1);
      if (h > high) { r.high++; if (r.list.length < 8) r.list.push({ key: B.S.key, high: +h.toFixed(1), y: +B.pos.y.toFixed(1), g: +(+g).toFixed(1), v: +B.v.y.toFixed(1), t: +B.t.toFixed(1), contact: !!B.contact }); }
    }
    return r;
  };
  C.resetStats = function () { for (const k in stats) stats[k] = 0; for (const k in profT) delete profT[k]; };
  C._structs = structs; C._bodies = bodies;

  /* ============================================================
     10. THE DAMAGE SKIN — the stages BEFORE anything breaks off.

     A building that is hit and survives has to LOOK hit, progressively
     worse. The wound is the building's own wall, opened through the same
     carve every rocket uses (CBZ.cityCarveWall). On a building that has
     already been cut, that carve becomes chunk damage (section 8).
       stage 2 WOUNDED   the bays at the wound open
       stage 4 CRITICAL  the bays either side and the floor above go too
     ============================================================ */
  const skins = new Map();                      // key -> {key, stage, carved}

  C.skin = function (desc, stage, wound) {
    if (!CBZ.CONFIG.COLLAPSE_SKIN || !CBZ.CONFIG.COLLAPSE_V2) return null;
    const key = desc.key || (Math.round(desc.ox) + "," + Math.round(desc.oz));
    let rec = skins.get(key);
    if (!(stage > 0)) { if (rec) skins.delete(key); return null; }
    if (!rec) { rec = { key: key, stage: 0, carved: 0 }; skins.set(key, rec); }
    if (rec.stage === stage) return rec;
    rec.stage = stage;
    const at = desc.at;
    const want = stage >= 4 ? 4 : stage >= 2 ? 2 : 0;
    if (!at || !CBZ.cityCarveWall || want <= rec.carved) return rec;
    let nx = (wound && wound.nx) || 0, nz = (wound && wound.nz) || 0;
    const nl = Math.hypot(nx, nz);
    if (nl < 1e-3) return rec;
    nx /= nl; nz /= nl;
    const tx = -nz, tz = nx;                    // along the struck face
    const FH = desc.FH || 3.2;
    const bay = 3.4;
    // the hit itself has usually already carved its own bay (a breached wall
    // refuses a second carve), so the wound spreads to its neighbours
    const spots = [];
    if (rec.carved < 2) spots.push([0, 0], [bay, 0]);
    if (want >= 4) spots.push([-bay, 0], [bay * 2, 0], [0, FH], [bay, FH]);
    rec.carved = want;
    const fr = CBZ.cityFracture;
    for (const sp of spots) {
      // through the fracture ledger, so the wound persists and replays
      try {
        if (fr && fr.blastAt) fr.blastAt({ x: at.x + tx * sp[0], y: at.y + sp[1], z: at.z + tz * sp[0] }, { r: 1.3 });
        else CBZ.cityCarveWall(at.x + tx * sp[0], at.y + sp[1], at.z + tz * sp[0], 1.3);
      } catch (e) {}
    }
    return rec;
  };

  /* ---- C.gut — A STOREY BLOWN OUT --------------------------------------------
     city/structural.js calls this when a charge guts floors (the law's
     Z_GUT . W^(1/3) >= a room). For each gutted storey, every facade bay the
     gut sphere reaches is opened FLOOR TO CEILING through the same carve a
     rocket uses — the bay's own wall leaves as pieces of itself, the charred
     pocket stands behind, the ledger remembers it. Nearest bays first, capped
     per blast by quality so a Mk-84 costs a bounded number of openings.
       desc   { ox, oz, w, d, FH, key }
       floors [{ f, r }]  storey index + the gut radius at that storey's height
       at     the charge's seat
     Returns the vents [{x,y,z,nx,nz,f}] the fire plumes leave through. */
  const GUT_BAY = 3.2;
  C.gut = function (desc, floors, at, opts) {
    const fr = CBZ.cityFracture;
    if (!fr || !fr.blastAt || !floors || !floors.length) return [];
    const FH = desc.FH || 3.2, hw = (desc.w || 10) / 2, hd = (desc.d || 10) / 2;
    const cand = [];
    // the four faces: a point on the face line, its outward normal, its axis
    const faces = [
      { nx: 0, nz: -1, fx: 0, fz: -hd, horiz: true }, { nx: 0, nz: 1, fx: 0, fz: hd, horiz: true },
      { nx: -1, nz: 0, fx: -hw, fz: 0, horiz: false }, { nx: 1, nz: 0, fx: hw, fz: 0, horiz: false },
    ];
    for (const fl of floors) {
      for (const F of faces) {
        const px = desc.ox + F.fx, pz = desc.oz + F.fz;
        const off = F.horiz ? Math.abs(at.z - pz) : Math.abs(at.x - px);
        if (off > fl.r) continue;
        const half = Math.sqrt(fl.r * fl.r - off * off);
        const c = F.horiz ? at.x : at.z, lo0 = F.horiz ? desc.ox - hw : desc.oz - hd, hi0 = F.horiz ? desc.ox + hw : desc.oz + hd;
        const lo = Math.max(lo0 + 0.5, c - half), hi = Math.min(hi0 - 0.5, c + half);
        if (hi - lo < 1.0) continue;
        const n = Math.max(1, Math.round((hi - lo) / GUT_BAY));
        const bw = (hi - lo) / n;
        for (let i = 0; i < n; i++) {
          const u = lo + bw * (i + 0.5);
          const x = F.horiz ? u : px, z = F.horiz ? pz : u;
          cand.push({ x: x, z: z, f: fl.f, nx: F.nx, nz: F.nz, bw: bw, d: Math.hypot(x - at.x, z - at.z) + Math.abs(fl.f * FH + FH / 2 - at.y) });
        }
      }
    }
    cand.sort(function (a, b) { return a.d - b.d; });
    const cap = Math.round(qs(4, 10));
    const vents = [];
    for (let i = 0; i < cand.length && i < cap; i++) {
      const c = cand[i];
      const y0 = c.f * FH, yMid = y0 + FH * 0.5;
      try {
        // seat just inside the face so the carve resolves THIS wall, not a neighbour's
        fr.blastAt({ x: c.x - c.nx * 0.15, y: yMid, z: c.z - c.nz * 0.15 }, {
          r: Math.min(1.8, c.bw * 0.45), gapW: c.bw * 0.86, v0: y0 + 0.02, v1: y0 + FH - 0.02,
          storey: true, search: 1.2, byPlayer: !!(opts && opts.byPlayer),
        });
      } catch (e) {}
      vents.push({ x: c.x, y: yMid, z: c.z, nx: c.nx, nz: c.nz, f: c.f });
    }
    return vents;
  };

  C.skinClear = function (desc) {
    const key = (desc && desc.key) || (desc && (Math.round(desc.ox) + "," + Math.round(desc.oz)));
    return skins.delete(key);
  };
  C.skinCount = function () { return skins.size; };


  /* ============================================================
     11. RESET + DEBUG + AUDIT
     ============================================================ */
  function debrisStat(k) {
    try {
      const s = CBZ.debris ? CBZ.debris.stats() : null;
      if (!s) return 0;
      return k === "caps" ? s.caps.live : (s[k] || 0);
    } catch (e) { return 0; }
  }
  C.debug = function () {
    return {
      jobs: jobs.map(function (j) {
        const S = j.S;
        let lv = 0;
        if (!S.disposed) for (let s = 0; s <= S.ns; s++) if (S.levels[s].some(function (c) { return c.standing && c.tris; })) lv++;
        return {
          key: j.key, x: Math.round(S.ox), z: Math.round(S.oz),
          material: S.material, mode: j.mode.id, phase: j.phase, t: +j.t.toFixed(2),
          fall: +j.fall.toFixed(2), frac: j.phase === 1 ? +Math.min(1, 1 - S.standingMass / Math.max(1e-6, S.totalMass)).toFixed(3) : (j.phase > 1 ? 1 : 0),
          bands: S.ns + 1, standing: lv, bodies: bodies.filter(function (b) { return b.S === S; }).length,
        };
      }),
      structures: structs.map(summary),
      bodies: bodies.length,
      frags: debrisStat("live"), settled: debrisStat("static"),
      skins: skins.size, cap: debrisStat("caps"),
    };
  };

  C.reset = function () {
    for (const B of bodies.slice()) removeBody(B, false);
    for (const B of baking.concat(droppers)) { if (B.g.parent) B.g.parent.remove(B.g); B.g.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }
    baking.length = 0; droppers.length = 0; settled.length = 0; watchI = 0;
    for (const S of structs.slice()) dispose(S, true);
    jobs.length = 0;
    work.length = 0; workHi.length = 0; workIdle.length = 0;
    holes.length = 0;
    crushedCars.length = 0;
    for (const key of hiddenInteriors.keys()) restoreInterior(key);
    rubbleKeys.clear();
    if (CBZ.debris) owners.forEach(function (k) { try { CBZ.debris.clear(k); } catch (e) {} });
    owners.clear();
    skins.clear(); scars.clear(); waves.length = 0;
    dropScratch(); _step.length = 0;
  };

  /* THE RATCHET (Block Law rule 5). `hardcoded` is the number of registered
     facade grammars that have not declared what they are built of, and are
     therefore relying on this file's inference instead of on their author's
     knowledge. It only goes down. */
  /* liveAudit(building): is what the merged meshes draw of a cut building
     what its pieces say? Every run the cut took (dead), every run of a piece
     that has come away (gone) must be zero-area in the index the GPU draws;
     every run of a standing piece (up) its own indices. Reads the index
     buffers back (a tool's question, not a frame's). */
  C.liveAudit = function (bld) {
    const S = bld && bld.chunks ? bld : structFor(bld, false);
    if (!S) return null;
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext(), M = self.__cbzGLAttr, K = M && gl && M.get(gl);
    const cur = new Map();
    const idxOf = function (mesh) {
      if (cur.has(mesh)) return cur.get(mesh);
      const ix = mesh.geometry && mesh.geometry.index;
      let a = ix && (ix._cbzPkIndex ? ix._cbzPkArr : ix.array);
      if (!a && ix && K && K.get(ix)) {
        const b = K.get(ix), T = b.type === 5125 ? Uint32Array : b.type === 5123 ? Uint16Array : Uint8Array;
        a = new T(ix.count);
        gl.bindBuffer(gl.COPY_READ_BUFFER, b.buffer); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, a); gl.bindBuffer(gl.COPY_READ_BUFFER, null);
      }
      cur.set(mesh, a || null);
      return a || null;
    };
    const out = { sources: S.liveSrc.length, walls: S.liveWalls.size, spans: S.spans.length, spansCut: 0, dead: [0, 0], gone: [0, 0], up: [0, 0], unread: 0 };
    const check = function (L, a, b, want, slot) {
      const I = idxOf(L.mesh);
      if (!I) { out.unread++; return; }
      for (let k = a; k + 2 < b; k += 3) {
        const o = L.orig, i = k - L.ia;
        const degen = I[k] === I[k + 1] && I[k] === I[k + 2];
        const same = I[k] === o[i] && I[k + 1] === o[i + 1] && I[k + 2] === o[i + 2];
        if (want === "degen" ? degen : same) slot[0]++; else slot[1]++;
      }
    };
    for (const L of S.liveSrc) for (let r = 0; r < L.dead.length; r += 2) check(L, L.dead[r], L.dead[r + 1], "degen", out.dead);
    for (const c of S.chunks) if (c.lr) for (let r = 0; r < c.lr.length; r += 3) check(c.lr[r], c.lr[r + 1], c.lr[r + 2], c.lHid ? "degen" : "same", c.lHid ? out.gone : out.up);
    for (const sp of S.spans) if (sp.done) out.spansCut++;
    // what a piece's live triangles read back as lies in that piece, with
    // colours a material can show
    out.read = { chunks: 0, tris: 0, outside: 0, badColour: 0, noView: 0 };
    for (const L of S.liveSrc) if (!viewOf(S, L)) out.read.noView++;
    for (const c of S.chunks) {
      if (!c.lr || out.read.chunks >= 400) continue;
      const m = new Map();
      liveTris(S, c, m);
      out.read.chunks++;
      const g = c.gb;
      m.forEach(function (B) {
        for (let o = 0; o < B.n; o += ST) {
          const A = B.a;
          if (A[o] < g[0] - 0.05 || A[o] > g[1] + 0.05 || A[o + 1] < g[2] - 0.05 || A[o + 1] > g[3] + 0.05 || A[o + 2] < g[4] - 0.05 || A[o + 2] > g[5] + 0.05) out.read.outside++;
          if (A[o + 8] > 1.001 || A[o + 9] > 1.001 || A[o + 10] > 1.001 || A[o + 8] < 0) out.read.badColour++;
        }
        out.read.tris += B.n / ST / 3;
      });
    }
    return out;
  };
  C.audit = function () {
    const list = CBZ.facadeList ? CBZ.facadeList() : [];
    let undeclared = 0;
    const missing = [];
    for (const f of list) {
      const def = CBZ.facadeDef ? CBZ.facadeDef(f.id) : null;
      if (!def || !def.structure) { undeclared++; missing.push(f.id); }
    }
    return {
      facades: list.length, hardcoded: undeclared, missing: missing,
      modes: C.modeList(), materials: Object.keys(MATERIALS),
      live: jobs.length, frags: debrisStat("live"), skins: skins.size,
      structures: structs.length, bodies: bodies.length,
    };
  };
  CBZ.collapseAudit = C.audit;
  /* THE FIRST SHELL OF A GAME, FIRED BEHIND THE LOADING CARD (config.js
     CBZ.beforePlay). None of this code had run before it hit: the engine read
     it, compiled it and drew the brickwork's pictures inside the frames of the
     blast (30 to 40 ms each, one of 250). A shed of three storeys that nobody
     sees, far outside the world, is cut, struck, broken and thrown away. */
  function* dryRun() {
    if (!HAS3 || !CBZ.scene || !CBZ.CONFIG.COLLAPSE_V2 || typeof document === "undefined") return;
    const X = 88000, Z = 88000, FH = 3.2, W = 14, Dp = 9, n = 3, g = new THREE.Group(), col = 0xb8a58c, m = new THREE.MeshLambertMaterial({ color: col }), trim = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), ops = [];
    const add = function (w, h, d, x, y, z, mt) { const q = new THREE.BoxGeometry(w, h, d); if (mt === trim) q.setAttribute("color", new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(0.7), 3)); const k = new THREE.Mesh(q, mt || m); k.position.set(x, y, z); g.add(k); };
    for (let s = 0; s < n; s++) {
      add(W, 0.3, Dp, 0, s * FH, 0);
      for (const f of [0, 1]) for (let i = 0; i < 4; i++) { const x = -W / 2 + W * (i + 0.5) / 4, z = f ? Dp / 2 - 0.2 : -Dp / 2 + 0.2; ops.push({ s: f, t0: x - 0.7, t1: x + 0.7, y0: s * FH + 0.9, y1: s * FH + 2.4 }); add(W / 4, 0.9, 0.4, x, s * FH + 0.45, z); add(W / 4, 0.8, 0.4, x, s * FH + 2.8, z); add(W / 4 - 1.4, 1.5, 0.4, x - W / 8 + (W / 4 - 1.4) / 2, s * FH + 1.65, z); add(1.6, 0.12, 0.2, x, s * FH + 2.45, f ? z + 0.2 : z - 0.2, trim); }
      for (const q of [-1, 1]) add(0.4, FH, Dp, q * (W / 2 - 0.2), (s + 0.5) * FH, 0);
      for (let i = 0; i < 5; i++) add(1.2, 0.75, 0.6, -5 + i * 2.4, s * FH + 0.55, 1, trim);
    }
    g.position.set(X, 0, Z); CBZ.scene.add(g); g.updateMatrixWorld(true);
    const x = { group: g, ox: X, oz: Z, w: W, d: Dp, h: n * FH, storeys: n, FH: FH, gy: 0, color: col, material: "brick", openings: ops, key: "dry-run" };
    let S = null; const f0 = CBZ.floorAt; CBZ.floorAt = function (a, b, c) { return a > 80000 ? 0 : f0 ? f0.call(CBZ, a, b, c) : 0; };
    try {
      S = structFor(x, true, { y: 4.6, r: 1, direct: true }); if (!S) return;
      S.dry = true; S.D.openings = ops;
      for (let k = 0; S.gen;) { if (S.gen.next().done) S.gen = null; else if (++k % 12 === 0) yield; }
      yield;
      swap(S); yield;
      for (const p of [[-3, 4.6, 1.35], [3.4, 1.7, 1.35], [0.4, 7.6, 9]]) {
        const it = p[2] > BAY_W ? takeBays(S, { x: X + p[0], y: p[1], z: Z + Dp / 2 }, 3.2, 30, { x: 0, y: 0, z: 1 }, true, { W: p[2], ke: 0.3, dirx: 0, dirz: -1 }) : strikeWall(S, { x: X + p[0], y: p[1], z: Z + Dp / 2 }, { x: 0, y: 0, z: 1 }, { W: p[2], ke: 0.3, dirx: 0, dirz: -1 });
        let k = 0; while (!it.next().done) if (++k % 8 === 0) yield;
        for (let i = 0; i < 6; i++) update(1 / 60);
        yield;
      }
      for (let i = 0; i < 30; i++) { update(1 / 30); if (i % 6 === 5) yield; }
    } catch (e) { console.warn("[collapse] dry run", e); }
    finally {
      CBZ.floorAt = f0;
      for (const L of [work, workHi, workIdle]) L.length = 0;
      if (S) { try { dispose(S, true); } catch (e) {} owners.delete(S.key); finals.delete(g); }
      try { if (CBZ.debris && CBZ.debris.clear) CBZ.debris.clear("dry-run"); if (CBZ.ruins) CBZ.ruins.drop("dry-run"); } catch (e) {}
      hiddenInteriors.delete("dry-run"); CBZ.scene.remove(g); g.traverse(function (o) { if (o.isMesh) o.geometry.dispose(); }); m.dispose(); trim.dispose();
      C.resetStats && C.resetStats(); stats.cuts = 0;
    }
  }
  C.dryRun = dryRun;
  if (CBZ.beforePlay) CBZ.beforePlay(function () { return CBZ.game && CBZ.game.mode === "city" ? dryRun() : null; });
})();
