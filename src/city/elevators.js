/* ============================================================
   city/elevators.js — VERTICAL ACCESS: elevators in the tallest
   towers + exterior fire-escape stairs on a few mid-rises.

   WHY: height is STATUS. The property ladder ends in a penthouse
   with a helipad, so getting UP has to feel like ARRIVING — you
   walk in through the building's DOOR, cross the lobby to the lift
   alcove on an interior wall, press Call on the call button, the
   doors slide open onto a REAL CAB — a small lit room you
   physically WALK INTO — you press the floor you want on the car's
   panel, the doors close behind you, the car hums, and the doors
   open at that landing (the roof, with the whole city under you).
   You walk in; you walk out. The alcove lives INSIDE on purpose: a lift you
   board off the sidewalk reads like a prop, one you walk a lobby
   to reads like a building. The street crowd never takes the lift on
   its own (the closed doors are a real collider), so it is still the
   quiet way up; but a body with a reason to follow you can be sent up
   in it (CBZ.cityLiftSend: the same machine, the same doors), and you
   hear the machine and the floor chime from outside the car. The fire
   escapes are the LOUD way up: open stairs anyone can chase you on.
   Both rigs read the lot's door-face data first: the lobby alcove
   picks an interior wall clear of the door aisle / stair strip /
   counter stamps, and a fire escape never hangs on (or across the
   approach to) the facade that holds the entrance.

   The ride itself is still a ONE-FRAME relocation — but it happens
   mid-ride inside the SEALED cab (two identical rooms, one at each
   end; you can't see out, so the swap is invisible) instead of the
   old "stand outside, watch the doors beat, get teleported" — zero
   per-frame cost when idle. Geometry is draw-call-cheap: ONE shared
   unit box geo scaled per mesh + the city's cached shared materials
   (CBZ.cmat), colliders/platforms registered once at build with a
   single markCollidersDirty (the door leaf collider is toggled by
   mutating its y-gate, which the xz broadphase never re-indexes —
   no rebuild churn per ride). Which lots rate a lift / an escape is
   decided by buildings.js (city.elevatorLots / city.fireEscapeLots)
   so the lot policy stays with the lots; this file owns the rigs.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  const FH = 3.2;                 // floor-to-floor (mirrors buildings.js metre contract)
  const PAR_H = 0.7;              // parapet height (mirrors the visual rim)
  const REACH = 2.5;              // [E] call-panel reach

  // ---- shared building blocks (mesh-count bound: ONE geometry, cached mats) --
  const UNIT = new THREE.BoxGeometry(1, 1, 1);
  // every lift's, for as long as the game runs: a lift put away must not take
  // it along (core/citystream.js packs what is not marked: on a phone the next
  // lift built read an array that was gone, and drew nothing)
  UNIT._shared = true;
  const cmat = CBZ.cmat || CBZ.mat;
  let _col = null;                 // buildElevator's boxes, merged when it ends
  // THE LIFT'S LOOK is city/lift_cab.js (one geometry a landing, instanced).
  // The boxes it stands for stay as the colliders' and sight lines' refs.
  const LC = CBZ.liftCab || null;
  function refOnly(m) { return LC ? asRef(m) : m; }
  function asRef(m) {
    m.visible = false; m.castShadow = false; m.updateMatrix(); m.matrixAutoUpdate = false;
    if (_col && _col[_col.length - 1] === m) _col.pop();
    return m;
  }
  function box(parent, x, y, z, w, h, d, hex, o) {
    o = o || {};
    const m = new THREE.Mesh(UNIT, cmat(hex, o.emissive ? { emissive: o.emissive, ei: o.ei || 0.5 } : null));
    m.scale.set(w, h, d); m.position.set(x, y, z);
    m.castShadow = !!o.cast; m.receiveShadow = true;
    parent.add(m);
    if (_col) _col.push(m);
    return m;
  }
  // ONE DRAW PER MATERIAL PER LIFT. The lift goes up lazily, after the batch
  // pass, so its ~16 boxes a landing (x3 landings + the shaft skins) were each
  // a draw with an auto-updating matrix. Everything that never moves or swaps
  // its material bakes into one mesh per material (preserving each mesh's own
  // geometry — including shaped furniture parts from city/tower_lobby.js — and
  // full local transform/normal matrix); the leafs, the call button and the
  // hall lantern stay live. The originals stay in the group, hidden and frozen,
  // as the colliders' refs (c.ref.material / c.ref.parent readers).
  const _msM3 = new THREE.Matrix3(), _msV = new THREE.Vector3(), _msN = new THREE.Vector3();
  function mergeStill(grp, list, live) {
    const out = [];
    const byMat = new Map();
    for (const m of list) {
      if (live.has(m) || m.parent !== grp) continue;
      if (!m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) { out.push(m); continue; }
      // (the roof end's front, liftRoof, merges on its own: it is never gated)
      const roofEnd = !!(m.userData && m.userData.liftRoof);
      const k = m.material.uuid + (m.castShadow ? "|c" : "|-") + (roofEnd ? "|r" : "");
      let e = byMat.get(k); if (!e) byMat.set(k, e = { mat: m.material, cast: m.castShadow, roof: roofEnd, list: [] });
      e.list.push(m);
    }
    byMat.forEach(function (e) {
      if (e.list.length < 2) {
        const lone = e.list[0];
        if (lone && e.mat && e.mat.transparent) lone.receiveShadow = false;
        out.push(lone);
        return;
      }
      let totalV = 0, totalI = 0;
      for (let i = 0; i < e.list.length; i++) {
        const g0 = e.list[i].geometry, pa = g0 && g0.attributes && g0.attributes.position;
        if (!pa || !pa.count) continue;
        totalV += pa.count;
        totalI += g0.index ? g0.index.count : pa.count;
      }
      if (!totalV || !totalI) { for (const m of e.list) out.push(m); return; }
      const mob = CBZ.deviceClass === "phone";
      const P = new Float32Array(totalV * 3), N = mob ? new Int8Array(totalV * 3) : new Float32Array(totalV * 3);
      const I = totalV > 65535 ? new Uint32Array(totalI) : new Uint16Array(totalI);
      let vo = 0, io = 0;
      for (let i = 0; i < e.list.length; i++) {
        const m = e.list[i], g0 = m.geometry, pa = g0 && g0.attributes && g0.attributes.position;
        if (!pa || !pa.count) continue;
        const na = g0.attributes.normal, ia = g0.index, nv = pa.count;
        m.updateMatrix();
        const mat4 = m.matrix;
        _msM3.getNormalMatrix(mat4);
        for (let v = 0; v < nv; v++) {
          _msV.fromBufferAttribute(pa, v).applyMatrix4(mat4);
          const o = (vo + v) * 3;
          P[o] = _msV.x; P[o + 1] = _msV.y; P[o + 2] = _msV.z;
          if (na) {
            _msN.fromBufferAttribute(na, v).applyMatrix3(_msM3).normalize();
            if (mob) {
              const x = Math.round(_msN.x * 127), y = Math.round(_msN.y * 127), z = Math.round(_msN.z * 127);
              N[o] = x < -127 ? -127 : x > 127 ? 127 : x;
              N[o + 1] = y < -127 ? -127 : y > 127 ? 127 : y;
              N[o + 2] = z < -127 ? -127 : z > 127 ? 127 : z;
            } else {
              N[o] = _msN.x; N[o + 1] = _msN.y; N[o + 2] = _msN.z;
            }
          } else {
            N[o] = 0; N[o + 1] = mob ? 127 : 1; N[o + 2] = 0;
          }
        }
        if (ia) {
          const ni = ia.count;
          for (let j = 0; j < ni; j++) I[io++] = ia.getX(j) + vo;
        } else {
          for (let j = 0; j < nv; j++) I[io++] = vo + j;
        }
        vo += nv;
        m.visible = false; m.matrixAutoUpdate = false;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(N, 3, mob));
      g.setIndex(new THREE.BufferAttribute(I, 1));
      g.computeBoundingSphere();
      if (mob && CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal", "index"]);
      const mm = new THREE.Mesh(g, e.mat);
      mm.name = "lift-still";
      if (e.roof) mm.userData.liftRoof = true;
      mm.castShadow = false; mm.receiveShadow = !(e.mat && e.mat.transparent);
      grp.add(mm);
      mm.updateMatrix(); mm.matrixAutoUpdate = false;
      // Register enclosed elevator shaft interiors with the stair-core proximity
      // culler so 35+ interior shaft meshes stop drawing from down the street.
      let bld = null;
      for (let p = grp; p; p = p.parent) { if (p.userData && p.userData.bld) { bld = p.userData.bld; break; } }
      if (bld && isFinite(bld.ox) && isFinite(bld.oz)) {
        const scList = CBZ._stairCoreMeshes || (CBZ._stairCoreMeshes = []);
        const scR = Math.hypot(bld.w || 16, bld.d || 16) * 0.5 + 18;
        scList.push({ m: mm, b: bld, ox: bld.ox, oz: bld.oz, r2: scR * scR });
      }
      out.push(mm);
    });
    return out;
  }
  /* THE LIVE PIECES, ONE DRAW A KIND PER LIFT. Every storey has a landing
     now, and each landing kept its two door leafs, its call button and its
     hall lantern as meshes of their own: four draws a storey, ~150 for one
     36-storey tower in view and ~210 for the Apex, every frame, on a phone
     that boots at a few hundred calls for the whole street. They change only
     all together (setLit lights every button and lantern of a lift at once)
     or two at a time (one landing's leafs sliding), so each kind is ONE
     InstancedMesh per lift. The originals stay in the group, hidden, as the
     rig's position record (animRig and closeNow move them, then the
     instance) and as the refs anything else reads. A floor's own landing
     (the Executive suite's walnut core, `own`) keeps its meshes. */
  const _lm4 = new THREE.Matrix4(), _lq = new THREE.Quaternion();
  function liveInstances(grp, el) {
    const leafs = [], roofLeafs = [], btns = [], lamps = [];
    for (const s of el.stops) {
      if (s.own) continue;
      // (the roof's doors are the penthouse's front: a pool of their own,
      //  which the proximity gate leaves drawn)
      if (s.rig && s.rig.leaves) for (const L of s.rig.leaves) if (L.m && L.m.parent === grp) (s.roof ? roofLeafs : leafs).push(L);
      if (s.btn && s.btn.parent === grp) btns.push(s);
      if (s.lamp && s.lamp.parent === grp) lamps.push(s);
    }
    function pool(meshes, name) {
      if (meshes.length < 2) return null;
      const im = new THREE.InstancedMesh(meshes[0].geometry, meshes[0].material, meshes.length);
      im.name = name; im.receiveShadow = true; im.castShadow = false;
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i];
        im.setMatrixAt(i, _lm4.compose(m.position, _lq.setFromEuler(m.rotation), m.scale));
        m.visible = false;
      }
      im.instanceMatrix.needsUpdate = true;
      im.matrixAutoUpdate = false; im.updateMatrix();
      grp.add(im);
      return im;
    }
    const lf = pool(leafs.map((L) => L.m), "lift-leafs");
    if (lf) leafs.forEach((L, i) => { L.im = lf; L.ii = i; });
    el.leafIM = lf;
    const rf = pool(roofLeafs.map((L) => L.m), "lift-roof-leafs");
    el.roofIM = rf;
    if (rf) { rf.userData.liftRoof = true; roofLeafs.forEach((L, i) => { L.im = rf; L.ii = i; }); }
    el.btnIM = pool(btns.map((s) => s.btn), "lift-buttons");
    if (el.btnIM) btns.forEach((s) => { s.btnIn = true; });
    el.lampIM = pool(lamps.map((s) => s.lamp), "lift-lanterns");
    if (el.lampIM) lamps.forEach((s) => { s.lampIn = true; });
    if (LC) landingLook(grp, el);
  }
  // THE ROOMS AND THEIR LIGHTS: one instanced draw each for all the landings
  // of a lift, the roof's (whose lobby side is the penthouse wall) on its own
  function landingLook(grp, el) {
    const own = el.stops.filter((s) => !s.own && s.look);
    el.look = [];
    for (const roof of [false, true]) {
      const list = own.filter((s) => !!s.roof === roof);
      if (!list.length) continue;
      const V = list[0].look.V, hand = list[0].look.hand;
      const L = LC.lit(V, hand, roof, el.stops);
      for (const q of [[LC.room(V, hand, roof), LC.roomMat(), "lift-room"], [L.g, LC.litMat(), "lift-lights"]]) {
        const im = new THREE.InstancedMesh(q[0], q[1], list.length);
        im.name = q[2]; im.castShadow = false; im.receiveShadow = q[2] === "lift-room";
        for (let i = 0; i < list.length; i++) {
          const K = list[i].look;
          im.setMatrixAt(i, _lm4.makeRotationY(K.yaw).setPosition(K.x, K.y, K.z));
        }
        im.instanceMatrix.needsUpdate = true;
        im.matrixAutoUpdate = false; im.updateMatrix();
        grp.add(im);
        el.look.push(im);
      }
      (el.lights || (el.lights = [])).push(L);
    }
    readout(el);
  }
  // the displays follow the car: its floor, its direction, the button pressed
  function readout(el) {
    if (!el.lights) return;
    const m = el.m, s = el.stops[m.at];
    let no = s ? s.no : 0, roof = !!(s && s.roof), dir = 0, lamp = -1;
    if ((m.st === "ride" || m.st === "come") && m.dest >= 0 && el.stops[m.dest]) {
      const d = el.stops[m.dest];
      dir = d.no > no || d.base > s.base ? 1 : -1;
      if (m.st === "ride") { lamp = m.dest; if (el.tick) { no = el.tick.fl; roof = no === el.topFloor && el.hasRoofStop; } }
    } else if (m.st === "close" && m.dest >= 0) lamp = m.dest;
    const key = (roof ? 100000 : 0) + no * 400 + (dir + 1) * 100 + lamp + 1;
    if (el._read === key) return;
    el._read = key;
    for (const L of el.lights) LC.show(L, no, roof, dir, lamp);
  }
  // a leaf moved: its instance follows
  function leafSync(L) {
    if (!L.im) return;
    L.im.setMatrixAt(L.ii, _lm4.compose(L.m.position, _lq.setFromEuler(L.m.rotation), L.m.scale));
    L.im.instanceMatrix.needsUpdate = true;
  }
  function solid(y0, y1, minX, maxX, minZ, maxZ, ref, b) {
    const c = { minX, maxX, minZ, maxZ, y0, y1, ref: ref || null };
    CBZ.colliders.push(c);
    if (b) {
      if (b.colliders) b.colliders.push(c);
      const rb = b.group && b.group.userData && b.group.userData.bld;
      if (rb && rb !== b && rb.colliders) rb.colliders.push(c);
    }
    return c;
  }
  function camSolid(y0, y1, minX, maxX, minZ, maxZ) {
    const c = { minX, maxX, minZ, maxZ, y0, y1, mode: "city" };
    (CBZ.camColliders || (CBZ.camColliders = [])).push(c);
    return c;
  }
  function addLos(b, m) {
    if (!m) return m;
    if (CBZ.losBlockers) CBZ.losBlockers.push(m);
    if (b && b.losMeshes) b.losMeshes.push(m);
    return m;
  }
  function plat(minX, maxX, minZ, maxZ, top, ramp, b) {
    const p = { minX, maxX, minZ, maxZ, top };
    if (ramp) p.ramp = ramp;
    CBZ.platforms.push(p);
    if (b) {
      if (b.platforms) b.platforms.push(p);
      const rb = b.group && b.group.userData && b.group.userData.bld;
      if (rb && rb !== b && rb.platforms) rb.platforms.push(p);
    }
    return p;
  }

  // shared swap-materials for the call button + hall lantern (never mutated —
  // we swap mesh.material between two cached mats, so sharing stays safe)
  const BTN_IDLE = () => (LC ? cmat(0xd9dcde, { emissive: 0x4a4e52, ei: 0.4 }) : cmat(0x35d07a, { emissive: 0x16a04a, ei: 0.7 }));
  const BTN_LIT = () => cmat(0xffc14a, { emissive: 0xff9d1f, ei: 1.0 });
  const LAMP_IDLE = () => (LC ? cmat(0x2b2118) : cmat(0x3a3f46, { emissive: 0x10131a, ei: 0.3 }));
  const LAMP_LIT = () => cmat(0xffd9a0, { emissive: 0xffb347, ei: 0.9 });
  const STEEL = 0x39414c, LEAF = 0x8a93a0, SHAFT = 0xd6d1c6, RAILC = 0x2c333d, LAND = 0x434b56;
  const CABWALL = 0x4a525c, CABFLOOR = 0x59616c;
  // the roof end's ELEVATOR PENTHOUSE: rendered masonry, metal coping, a
  // painted steel door frame, dark louvre plenum, galvanised ladder
  const PH_RENDER = 0xa29c91, PH_COPING = 0x7c8084, PH_FRAME = 0x2f3337, PH_LOUVRE = 0x2a2d30, PH_LADDER = 0x8a8f93;
  // outward face info for a wall side (0:-z 1:+z 2:-x 3:+x), in building-local coords
  function faceInfo(side, w, d) {
    if (side === 0) return { nx: 0, nz: -1, px: 0, pz: -d / 2, span: w, tx: 1, tz: 0 };
    if (side === 1) return { nx: 0, nz: 1, px: 0, pz: d / 2, span: w, tx: 1, tz: 0 };
    if (side === 2) return { nx: -1, nz: 0, px: -w / 2, pz: 0, span: d, tx: 0, tz: 1 };
    return { nx: 1, nz: 0, px: w / 2, pz: 0, span: d, tx: 0, tz: 1 };
  }
  const OPP = [1, 0, 3, 2];
  // inward door normal per side index (mirrors buildings.js doorInfo)
  const INWARD = [{ x: 0, z: 1 }, { x: 0, z: -1 }, { x: 1, z: 0 }, { x: -1, z: 0 }];

  // which face holds the building's DOOR. b.side is stamped by worldgen on
  // every served lot; the door normal is the fallback so a future producer
  // that only stamps door {x,z,nx,nz} still resolves correctly.
  function doorSideOf(b) {
    if (b.side === 0 || b.side === 1 || b.side === 2 || b.side === 3) return b.side;
    // the shell's own doorway (inward normal) is the truth when the lot
    // stamped no side index (a town lot stamps a word, "north": INWARD[that]
    // threw, and no town tower could seat a lift)
    const ld = b.localDoor;
    if (ld && (ld.nx || ld.nz)) {
      if (Math.abs(ld.nx) > 0.5) return ld.nx > 0 ? 2 : 3;
      return ld.nz > 0 ? 0 : 1;
    }
    const dr = b.door;
    if (dr) {
      if (dr.nx > 0) return 2; if (dr.nx < 0) return 3;
      if (dr.nz > 0) return 0; if (dr.nz < 0) return 1;
    }
    return 0;
  }

  // slab extents (mirror makeBuilding's roof math)
  function slabInfo(b) {
    const wt = b.wt != null ? b.wt : 0.4;
    const ixMax = b.w / 2 - wt, izMin = -b.d / 2 + wt, izMax = b.d / 2 - wt;
    const slabMinX = -b.w / 2 + wt;
    return { wt, ixMax, izMin, izMax, slabMinX, slabW: ixMax - slabMinX, slabD: izMax - izMin };
  }

  const elevators = [];          // built lift records
  let built = false;

  // ---- interior keep-clear anchors (the lot.building stamps + the worldgen
  // furnishing conventions) so the lobby alcove never boxes in a clerk, a
  // counter, the jewelry cases, a flat, a vault, or a tower's interior walls.
  // Hard keepouts (`hard: true`: unitRects0, keepRects, shaftRects, stairPlan,
  // generic b.keepClear, gunstore.counter) are INVIOLABLE — never relaxed even
  // in the fallback pass. Soft avoids are relaxed only if strict placement fails.
  function shellOf(b) {
    const s = b && b.group && b.group.userData && b.group.userData.bld;
    return (s && s !== b) ? s : null;
  }
  function pushKeepClearEntry(c, ox, oz, w, d, out) {
    if (!c) return;
    if (c.x0 != null || c.minX != null) {
      let x0 = c.x0 != null ? c.x0 : c.minX;
      let x1 = c.x1 != null ? c.x1 : c.maxX;
      let z0 = c.z0 != null ? c.z0 : c.minZ;
      let z1 = c.z1 != null ? c.z1 : c.maxZ;
      if (x0 == null || x1 == null || z0 == null || z1 == null) return;
      if (x0 > x1) { const t = x0; x0 = x1; x1 = t; }
      if (z0 > z1) { const t = z0; z0 = z1; z1 = t; }
      const inLocal = x0 >= -w - 4 && x1 <= w + 4 && z0 >= -d - 4 && z1 <= d + 4;
      const inWorld = !inLocal && (x0 - ox >= -w - 4 && x1 - ox <= w + 4 && z0 - oz >= -d - 4 && z1 - oz <= d + 4);
      if (c.world === true || (c.local !== true && inWorld)) {
        x0 -= ox; x1 -= ox; z0 -= oz; z1 -= oz;
      }
      out.push({ x0: x0, x1: x1, z0: z0, z1: z1, pad: c.pad != null ? c.pad : 0.08, rect: true, hard: true });
    } else if (c.x != null && c.z != null) {
      const r = c.r != null ? c.r : 1.8;
      let wx = c.x, wz = c.z;
      if (c.local === true) {
        wx = ox + c.x; wz = oz + c.z;
      } else if (c.world !== true) {
        // default world coords (matches execOffice.keepClear); fall back to local if clearly local
        const distW = Math.hypot(c.x - ox, c.z - oz);
        const isLocal = Math.abs(c.x) <= w / 2 + 2 && Math.abs(c.z) <= d / 2 + 2;
        if (distW > Math.hypot(w, d) && isLocal) { wx = ox + c.x; wz = oz + c.z; }
      }
      out.push({ x: wx, z: wz, r: r, hard: true });
    }
  }
  function interiorAvoids(b) {
    const a = [], w = b.w, d = b.d, ox = b.ox || 0, oz = b.oz || 0;
    const sh = shellOf(b);
    const srcs = sh ? [b, sh] : [b];
    const seenArr = new Set();
    let hasUnitRects0 = false;
    const lobbyRect0 = b.lobbyRect0 || (sh && sh.lobbyRect0) || null;
    const isResBlock = !!(b.resBlock || (sh && sh.resBlock));
    for (const src of srcs) {
      const pushRects = function (arr, pad) {
        if (!Array.isArray(arr) || seenArr.has(arr)) return;
        seenArr.add(arr);
        for (let i = 0; i < arr.length; i++) {
          const r = arr[i];
          if (!r || r.x0 == null || r.x1 == null || r.z0 == null || r.z1 == null) continue;
          a.push({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), z0: Math.min(r.z0, r.z1), z1: Math.max(r.z0, r.z1), pad: pad, rect: true, hard: true });
        }
      };
      if (Array.isArray(src.unitRects0) && src.unitRects0.length) hasUnitRects0 = true;
      pushRects(src.unitRects0, 0.08);
      pushRects(src.keepRects, 0.05);
      pushRects(src.shaftRects, 0.05);
      if (src.stairPlan) {
        const sp = src.stairPlan;
        for (const r of [sp.rect, sp.hole, sp.mouth]) {
          if (r && r.x0 != null && r.x1 != null && r.z0 != null && r.z1 != null) {
            a.push({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), z0: Math.min(r.z0, r.z1), z1: Math.max(r.z0, r.z1), pad: 0.05, rect: true, hard: true });
          }
        }
      }
      if (Array.isArray(src.keepClear) && !seenArr.has(src.keepClear)) {
        seenArr.add(src.keepClear);
        for (let i = 0; i < src.keepClear.length; i++) pushKeepClearEntry(src.keepClear[i], ox, oz, w, d, a);
      }
    }
    if (b.vendorSpot) a.push({ x: b.vendorSpot.x, z: b.vendorSpot.z, r: 1.8 });
    if (b.gunstore && b.gunstore.counter) {
      const c = b.gunstore.counter;
      a.push({ x: c.x, z: c.z, r: Math.max(c.w || 1, c.d || 1) / 2 + 1.0, hard: true });
    }
    if (b.jewelry && b.jewelry.cases) for (const c of b.jewelry.cases) a.push({ x: c.x, z: c.z, r: 1.6 });
    if (b.club && b.club.insideSpot) a.push({ x: b.club.insideSpot.x, z: b.club.insideSpot.z, r: 1.8 });
    // the mega-tower EXECUTIVE FLOOR (city/exec_office.js) stamps world-space
    // keep-clear anchors (desk / meeting table / reception / express core) —
    // the carved shaft column runs the full tower height through every floor,
    // so the strict pass steers it into the suite's furniture-free wall slots.
    if (b.execOffice && b.execOffice.keepClear) for (const c of b.execOffice.keepClear) a.push({ x: c.x, z: c.z, r: c.r || 2.0 });
    if (b.shop) {
      // the SOLID back counter, off its vendor spot (worldgen slides the
      // counter along the back wall clear of the reserved stair core, and the
      // clerk stands 1.2 m in front of it)
      const n = INWARD[doorSideOf(b)];
      const cw = n.x ? 0.8 : Math.min(w - 2, 4.5), cd = n.z ? 0.8 : Math.min(d - 2, 4.5);
      if (b.vendorSpot) a.push({ x: b.vendorSpot.x - n.x * 1.2, z: b.vendorSpot.z - n.z * 1.2, r: Math.max(cw, cd) / 2 + 1.0 });
      else a.push({ x: ox + n.x * (w / 2 - 2.8), z: oz + n.z * (d / 2 - 2.8), r: Math.max(cw, cd) / 2 + 1.0 });
    } else if (b.home && !b.hangar && !isResBlock && !hasUnitRects0 && !lobbyRect0) {
      // legacy single-flat tower ground floor (only when no foyer/unitRects0 exists)
      a.push({ x: ox + w / 2 - 2.0, z: oz - d / 2 + 2.2, r: 2.2 });   // bed
      a.push({ x: ox + w / 2 - 2.6, z: oz + d / 2 - 1.6, r: 2.4 });   // kitchen run
      a.push({ x: ox + w / 2 - 1.2, z: oz - 0.6, r: 1.0 });           // floor lamp
      a.push({ x: ox + 1.2, z: oz + 0.6, r: 2.2 });                   // living set
    }
    return a;
  }

  // pick the INTERIOR wall + lateral slot for the lobby alcove. Never the
  // door face (the entrance aisle owns it), and the back face — where shop
  // counters / kitchen runs live — only as a last resort. Each slot is
  // sampled through b.clearFloorPoint (door aisle + reserved stair core and
  // its landing + bounds) plus inviolable hard keepouts (unitRects0,
  // keepRects, shaftRects, stairPlan, generic b.keepClear) and soft avoids.
  // The relaxed fallback pass relaxes only soft avoids — NEVER hard keepouts.
  // ---- cab SIZE variants. The standard cab is the AAA walk-in room; the
  // COMPACT cab is a tighter shaft (~1.4m interior) so narrow / small towers
  // that can't seat the wide room still get a real lift instead of none.
  // `half` is the lateral half-width used by both the wall search (pickLobby)
  // and the geometry (buildElevator), so the two never disagree.
  const CAB_STD = { half: 1.45, iw: 2.06, dep: 2.2, gdoor: 2.0, dhw: 0.78, leafHW: 0.76, side: 1.04, frameLat: 1.02, hw: 1.3, hd: 1.25 };
  const CAB_CMP = { half: 0.92, iw: 1.42, dep: 1.85, gdoor: 1.7, dhw: 0.56, leafHW: 0.54, side: 0.74, frameLat: 0.72, hw: 0.92, hd: 0.9 };

  /* ONE ANSWER PER SHELL. A block of flats plans its halls round the lift
     (city/res_plan.js) and may ask before the lift is built, on the shell
     record the furnisher holds; the lot's record asks again when it builds.
     Both records share the shell's group, so the first answer is kept there.
     `want` { side, lat }: the slot the asker would like (the end of the
     hall); a block of flats' own wish is asked for when none is given. */
  function cabFootprintRect(f, lat, V, wt) {
    const hwL = Math.max(V.half - 0.05, V.frameLat + 0.30);
    const depHi = Math.max(V.dep + 0.65, V.gdoor + 1.0);
    const p0x = f.px - f.nx * wt + f.tx * (lat - hwL);
    const p0z = f.pz - f.nz * wt + f.tz * (lat - hwL);
    const p1x = f.px - f.nx * (wt + depHi) + f.tx * (lat + hwL);
    const p1z = f.pz - f.nz * (wt + depHi) + f.tz * (lat + hwL);
    return {
      x0: Math.min(p0x, p1x), x1: Math.max(p0x, p1x),
      z0: Math.min(p0z, p1z), z1: Math.max(p0z, p1z),
    };
  }
  function pickHitsHardKeepouts(b, pick) {
    if (!pick || !pick.f || !pick.V) return false;
    const sh = shellOf(b);
    const hasU0 = (Array.isArray(b.unitRects0) && b.unitRects0.length) || (sh && Array.isArray(sh.unitRects0) && sh.unitRects0.length);
    const hasKC = (Array.isArray(b.keepClear) && b.keepClear.length) || (sh && Array.isArray(sh.keepClear) && sh.keepClear.length);
    if (!hasU0 && !hasKC) return false;
    const S = slabInfo(b), ox = b.ox || 0, oz = b.oz || 0, w = b.w, d = b.d;
    const cr = cabFootprintRect(pick.f, pick.lat, pick.V, S.wt);
    const hard = [];
    for (const src of (sh ? [b, sh] : [b])) {
      if (Array.isArray(src.unitRects0)) {
        for (let i = 0; i < src.unitRects0.length; i++) {
          const r = src.unitRects0[i];
          if (r && r.x0 != null) hard.push({ x0: Math.min(r.x0, r.x1), x1: Math.max(r.x0, r.x1), z0: Math.min(r.z0, r.z1), z1: Math.max(r.z0, r.z1), pad: 0.08, rect: true });
        }
      }
      if (Array.isArray(src.keepClear)) {
        for (let i = 0; i < src.keepClear.length; i++) pushKeepClearEntry(src.keepClear[i], ox, oz, w, d, hard);
      }
    }
    for (let i = 0; i < hard.length; i++) {
      const h = hard[i];
      if (h.rect) {
        const pd = h.pad || 0;
        if (cr.x0 < h.x1 + pd && cr.x1 > h.x0 - pd && cr.z0 < h.z1 + pd && cr.z1 > h.z0 - pd) return true;
      } else if (rectCircleDist(cr, h.x - ox, h.z - oz) < h.r) {
        return true;
      }
    }
    return false;
  }
  function pickLobby(b, want) {
    const ud = b.group && b.group.userData;
    if (ud && ud.liftPick !== undefined) {
      // If an earlier pre-furnish pick (e.g. res_plan.js on a narrow block or
      // before a venue stamped b.keepClear) ended up overlapping a storey-0
      // flat/room or keepClear zone, invalidate and re-pick cleanly.
      if (!pickHitsHardKeepouts(b, ud.liftPick)) return ud.liftPick;
      delete ud.liftPick;
    }
    if (!want && b.home && !b.hangar && CBZ.resLiftWant) { try { want = CBZ.resLiftWant(b); } catch (e) { want = null; } }
    const r = pickLobbyFresh(b, want || null);
    if (ud) ud.liftPick = r;
    return r;
  }
  CBZ.cityLiftPick = function (b, want) { return b && b.w != null ? pickLobby(b, want) : null; };
  // does this shell's lift stop on its roof? A genuinely enclosed roof (a
  // civic dome or clock tower, a low pitched house) does not: its lift stops
  // at the top floor. Asked before the lift is built (city/mode.js's roof
  // wake-up), so it reads the shell, not b.lift.
  function liftHasRoof(b) { return !!b && (!b.roofCrowned || !!b.openRoof || !!b.helipad || !!b.hangar); }
  CBZ.cityLiftHasRoof = liftHasRoof;
  // the answer already given for this shell, or undefined (never picks)
  CBZ.cityLiftPeek = function (b) { const ud = b && b.group && b.group.userData; return ud ? ud.liftPick : undefined; };
  // the floor that lift takes, in the building's own metres: its car, its door
  // frame and the metre in front of its doors. Or null: none, or not picked yet.
  // For whoever furnishes the ground floor: b.shaftRects and b.clearFloorPoint
  // only know a lift that is already built, and it often goes up after them.
  CBZ.cityLiftRect = function (b) { const p = CBZ.cityLiftPeek(b); return p && p.f && p.V ? cabFootprintRect(p.f, p.lat, p.V, slabInfo(b).wt) : null; };
  function rectCircleDist(rc, cx, cz) {
    const dx = cx < rc.x0 ? rc.x0 - cx : (cx > rc.x1 ? cx - rc.x1 : 0);
    const dz = cz < rc.z0 ? rc.z0 - cz : (cz > rc.z1 ? cz - rc.z1 : 0);
    return Math.hypot(dx, dz);
  }
  function pickLobbyFresh(b, want) {
    const w = b.w, d = b.d, S = slabInfo(b), ds = doorSideOf(b);
    const ox = b.ox || 0, oz = b.oz || 0;
    const sh = shellOf(b);
    const avoid = interiorAvoids(b);
    const hardRects = [], hardCircles = [], softCircles = [];
    for (let i = 0; i < avoid.length; i++) {
      const av = avoid[i];
      if (av.rect) hardRects.push(av);
      else if (av.hard) hardCircles.push(av);
      else softCircles.push(av);
    }
    const faces = [];
    for (const c of [3, 0, 1]) if (c !== ds && c !== OPP[ds]) faces.push(c);
    if (ds !== 2 && OPP[ds] !== 2) faces.push(2);
    faces.push(OPP[ds]);                                      // back wall: last resort
    function latBounds(side, V) {
      const CABHALF = V.half;
      let latLo, latHi;
      if (side === 0 || side === 1) {                         // lat == X
        latLo = -w / 2 + S.wt + CABHALF; latHi = S.ixMax - CABHALF;
      } else {                                                // lat == Z
        latLo = S.izMin + CABHALF; latHi = S.izMax - CABHALF;
      }
      if (latHi < latLo) { const mid = (latLo + latHi) / 2; latLo = latHi = mid; }
      return { lo: latLo, hi: latHi, mid: (latLo + latHi) / 2 };
    }
    function tryFace(side, strict, V, only) {
      const f = faceInfo(side, w, d);
      const lb = latBounds(side, V), latLo = lb.lo, latHi = lb.hi, latMid = lb.mid;
      let slots;
      if (Array.isArray(only)) slots = only;
      else if (only != null) slots = [only];
      else if (b.hangar) {
        slots = [f.span * 0.30, -f.span * 0.30, f.span * 0.38, -f.span * 0.38];
      } else {
        slots = [latMid, latMid + 1.2, latMid - 1.2, latMid + 2.4, latMid - 2.4,
          latMid + 3.4, latMid - 3.4, latMid + 4.8, latMid - 4.8,
          latMid + 6.4, latMid - 6.4, latMid + 8.0, latMid - 8.0];
      }
      const hl = V.half - 0.1;                                // footprint lateral half (cab + a hair)
      const apron = V.dep + 0.5;                              // boarding apron just past the leafs
      const tried = [];
      for (let rawLat of slots) {
        const lat = Math.max(latLo, Math.min(latHi, rawLat));
        if (only != null && !Array.isArray(only) && Math.abs(lat - rawLat) > 0.35) continue;
        let dup = false;
        for (let ti = 0; ti < tried.length; ti++) if (Math.abs(tried[ti] - lat) < 0.05) { dup = true; break; }
        if (dup) continue;
        tried.push(lat);
        // exact building-local AABB of cab room + frame cheeks + boarding apron
        const cabRect = cabFootprintRect(f, lat, V, S.wt);
        let ok = true;
        // 1) Inviolable hard rect keepouts (unitRects0, keepRects, shaftRects, stairPlan, keepClear rects)
        for (let i = 0; i < hardRects.length; i++) {
          const r = hardRects[i], pd = r.pad || 0;
          if (cabRect.x0 < r.x1 + pd && cabRect.x1 > r.x0 - pd &&
              cabRect.z0 < r.z1 + pd && cabRect.z1 > r.z0 - pd) { ok = false; break; }
        }
        if (!ok) continue;
        // 2) Inviolable hard circle keepouts (b.keepClear circles, gunstore counter)
        for (let i = 0; i < hardCircles.length; i++) {
          const av = hardCircles[i];
          if (rectCircleDist(cabRect, av.x - ox, av.z - oz) < av.r) { ok = false; break; }
        }
        if (!ok) continue;
        // 3) Cab-room + apron sample points against clearFloorPoint (ground level 0) and soft avoids
        const pts = [[-hl, 0.45], [hl, 0.45], [0, 0.7], [-hl, V.dep - 0.7], [hl, V.dep - 0.7], [-hl + 0.15, V.dep], [hl - 0.15, V.dep], [0, V.dep - 0.2], [0, apron]];
        for (const q of pts) {
          const lx = f.px - f.nx * (S.wt + q[1]) + f.tx * (lat + q[0]);
          const lz = f.pz - f.nz * (S.wt + q[1]) + f.tz * (lat + q[0]);
          if (b.clearFloorPoint && !b.clearFloorPoint(lx, lz, 0.3, 0)) { ok = false; break; }
          if (strict) {
            for (let i = 0; i < softCircles.length; i++) {
              const av = softCircles[i];
              if (Math.hypot(ox + lx - av.x, oz + lz - av.z) < av.r) { ok = false; break; }
            }
            if (!ok) break;
          }
        }
        if (ok) return { f, lat, V };
      }
      return null;
    }
    // 1. The asked-for slot first (e.g. res_plan.js back-of-hall lift), still
    //    obeying every inviolable hard keepout & clearFloorPoint. Allow small
    //    lateral nudges (< 0.8 m so res_plan.js still pairs it with the central
    //    hall landing) to clear a tight adjacent stair core on 11-12 m plates.
    if (want && want.side != null && want.side !== ds) {
      const wSlots = want.lat != null
        ? [want.lat, want.lat - 0.35, want.lat + 0.35, want.lat - 0.65, want.lat + 0.65]
        : null;
      for (const V of [CAB_STD, CAB_CMP]) { const r = tryFace(want.side, false, V, wSlots); if (r) return r; }
    }
    // 2. Prefer a ground-floor foyer side wall (lobbyRect0) or adjacent to the
    //    stair-core mouth when available, so residential lifts always open
    //    into public circulation rather than a flat.
    const lobbyRect0 = b.lobbyRect0 || (sh && sh.lobbyRect0) || null;
    const sp = b.stairPlan || (sh && sh.stairPlan) || null;
    if (!b.hangar && (lobbyRect0 || (sp && sp.mouth))) {
      for (const V of [CAB_STD, CAB_CMP]) {
        if (lobbyRect0) {
          for (const strict of [true, false]) {
            for (const side of faces) {
              const f = faceInfo(side, w, d);
              const wallX = f.px - f.nx * S.wt, wallZ = f.pz - f.nz * S.wt;
              const touches = Math.abs(f.nx) > 0.5
                ? (f.nx > 0 ? Math.abs(lobbyRect0.x1 - wallX) < 0.6 : Math.abs(lobbyRect0.x0 - wallX) < 0.6)
                : (f.nz > 0 ? Math.abs(lobbyRect0.z1 - wallZ) < 0.6 : Math.abs(lobbyRect0.z0 - wallZ) < 0.6);
              if (!touches) continue;
              const ovLo = f.tx ? lobbyRect0.x0 : lobbyRect0.z0;
              const ovHi = f.tx ? lobbyRect0.x1 : lobbyRect0.z1;
              if (ovHi - ovLo < 2 * V.half - 0.15) continue;
              const cLo = ovLo + V.half - 0.05, cHi = ovHi - V.half + 0.05;
              const cMid = (cLo + cHi) / 2;
              const cands = [cMid, Math.min(cHi, cMid + 0.8), Math.max(cLo, cMid - 0.8),
                Math.min(cHi, cMid + 1.6), Math.max(cLo, cMid - 1.6)];
              const r = tryFace(side, strict, V, cands);
              if (r) return r;
            }
          }
        }
        if (sp && sp.mouth) {
          const m = sp.mouth, sr = sp.rect || m;
          const mCx = (m.x0 + m.x1) / 2, mCz = (m.z0 + m.z1) / 2;
          for (const side of faces) {
            const f = faceInfo(side, w, d);
            const tM = f.tx ? mCx : mCz;
            const sLo = f.tx ? sr.x0 : sr.z0, sHi = f.tx ? sr.x1 : sr.z1;
            const shift = V.half + 0.35;
            const cands = [sLo - shift, sHi + shift, tM - shift, tM + shift];
            const r = tryFace(side, true, V, cands);
            if (r) return r;
          }
        }
      }
    }
    // 3. Standard search: STANDARD cab (strict, then soft-relaxed), then
    //    COMPACT cab (strict, then soft-relaxed). Hard keepouts stay inviolable.
    for (const V of [CAB_STD, CAB_CMP]) {
      for (const side of faces) { const r = tryFace(side, true, V); if (r) return r; }
      for (const side of faces) { const r = tryFace(side, false, V); if (r) return r; }
    }
    return null;
  }

  // ============================ ELEVATOR =================================
  // Ground lobby CAB on an INTERIOR wall — a real walk-in room (~2.2 wide ×
  // 2.45 tall × ~2.0 deep inside): back panel against the building wall, two
  // solid side walls, ceiling with a lit panel, its own floor slab, and the
  // two sliding steel leafs as the fourth side. Plus the door frame (cheeks +
  // header), a call panel with a glowing button on the frame, and a hall
  // lantern that lights while the car runs. On the roof a matching HOLLOW
  // headhouse cab runs the same machine downward. The closed leafs are a real
  // (y-gated) collider — the cab seals, so the mid-ride relocation is
  // invisible and nothing on the street can ride along.
  const CAB_H = 2.45;          // cab interior height
  const DOOR_HW = 0.78;        // door opening half-width (collider span)
  function buildElevator(lot) {
    _col = [];
    try {
      buildElevatorBody(lot);
      // the flagship's car deck: the lift gets a residents' lobby round its
      // ground landing (city/tower_lobby.js), merged with the lift's boxes
      const lb = lot.building, el0 = elevators[elevators.length - 1];
      if (lb && lb.hangar && el0 && el0.b === lb && el0.stops && el0.stops[0] && CBZ.cityTowerLobby) {
        try {
          CBZ.cityTowerLobby(lot, el0.stops[0], {
            box: function (x, y, z, w, hh, d, hex, o) { return box(lb.group, x, y, z, w, hh, d, hex, o || null); },
            solid: function (y0, y1, minX, maxX, minZ, maxZ, ref) { return solid(y0, y1, minX, maxX, minZ, maxZ, ref, lb); },
            los: function (m) { return addLos(lb, m); },
          });
        } catch (e) { console.error("[tower lobby]", e); }
      }
    } finally {
      const list = _col; _col = null;
      const b = lot.building, el = elevators[elevators.length - 1];
      if (b && b.group && el && el.b === b) {
        const live = new Set();
        for (const s of el.stops) {
          if (s.btn) live.add(s.btn);
          if (s.lamp) live.add(s.lamp);
          if (s.rig && s.rig.leaves) for (const L of s.rig.leaves) live.add(L.m);
        }
        const merged = mergeStill(b.group, list, live);
        liveInstances(b.group, el);
        /* WHAT THE PROXIMITY GATE SHOWS AND HIDES (onUpdate 36.6): what the
           lift draws, its merged still meshes, its live pools and any live
           piece still drawing itself (a floor's own landing). Never an
           original a pool stands in for: those stay hidden, or the gate would
           draw them over their own instances. The roof end's doors go too:
           the penthouse has its painted ones then (penthouseShut). */
        const gate = [];
        for (const m of merged) if (m) gate.push(m);
        for (const im of [el.leafIM, el.roofIM, el.btnIM, el.lampIM].concat(el.look || [])) if (im) gate.push(im);
        live.forEach(function (m) { if (m.visible !== false) gate.push(m); });
        el._liftMeshes = gate;
        el._liftVis = true;
      }
    }
  }
  // the boxes of a lift whose landings a sliced job already built (liftJobStep,
  // below): buildElevator hands them to the merge instead of building again
  let _pre = null;
  function buildElevatorBody(lot) {
    if (_pre) { const pre = _pre; _pre = null; for (const m of pre) _col.push(m); return; }
    const it = liftSteps(lot);
    while (!it.next().done) { /* all of it now */ }
  }
  // the lift's body, one landing at a time (it yields between them): built
  // whole by buildElevatorBody, or a slice a frame by liftJobStep
  function* liftSteps(lot) {
    const b = lot.building, w = b.w, d = b.d, grp = b.group, ox = b.ox, oz = b.oz, h = b.h;
    const S = slabInfo(b);
    const spot = pickLobby(b);
    if (!spot) { console.warn("[elevator] no clear interior wall on", b.name || "lot"); return; }
    const f = spot.f, off = spot.lat;
    const V = spot.V || CAB_STD;                        // cab size variant chosen by pickLobby
    const IW = V.iw, SIDE = V.side, FRAMELAT = V.frameLat, DHW = V.dhw, LEAFHW = V.leafHW;
    const LEAFOFF = LEAFHW / 2 + 0.01;                  // each leaf's parked centre offset
    const LEAFTRAV = LEAFHW * 0.82;                     // open travel per leaf
    // dep measures INWARD from the interior wall face (f.px/f.pz sit on the
    // outer plane; S.wt steps through the wall), so the whole cab room —
    // walls, leafs, frame, boarding apron — builds into the lobby.
    const P = (lat, dep) => ({ x: f.px - f.nx * (S.wt + dep) + f.tx * (off + lat), z: f.pz - f.nz * (S.wt + dep) + f.tz * (off + lat) });
    const tn = (t, n) => (f.tx ? { w: t, d: n } : { w: n, d: t });
    const GDOOR = V.gdoor;                              // ground-cab door plane (dep from the wall, variant-scaled)
    const CABDEP = V.dep;                               // cab interior depth (side-wall length)

    function solidAt(p, sz, y0, y1, ref) {
      return solid(y0, y1, ox + p.x - sz.w / 2, ox + p.x + sz.w / 2, oz + p.z - sz.d / 2, oz + p.z + sz.d / 2, ref, b);
    }

    const CD = CABDEP / 2;                              // cab depth half (centre of side walls / floor / ceiling)
    // ---- ONE CAB ROOM PER LANDING. The ground lobby, the roof headhouse and
    //      any served floor between (the Spire's penthouse loft here; the
    //      Executive suite's storey is served by its own walnut core, see
    //      exec_office.js) are the SAME room in the SAME lobby-local frame
    //      (P/tn), one directly above the other, so the column reads as one
    //      lift and the mid-ride swap between two of them is invisible. Each:
    //      back skin, two solid side walls, a lit ceiling, its own floor slab
    //      (top = the exact arrival height), a door frame (cheeks + header), two
    //      sliding leafs over one y-gated collider, a call panel whose button
    //      lights when pressed, a hall lantern, and the car's floor panel.
    function cabAt(RBASE, roof, headTop) {
      { // back skin against the building wall — solid on every stop (critical on
        // the roof where the building's exterior wall stops at y = h, so without
        // a real collider + LOS blocker here the third-person camera flew right
        // out the back of the rooftop elevator penthouse into open sky)
        const p = P(0, 0.08), sz = tn(IW + 0.16, 0.16);
        // (drawn 1.2 cm off the wall: behind it, in the wall's plane, stands the shaft's
        // own dark liner, and through a glass wall every storey of the lift flickered)
        const q = P(0, 0.086), qs = tn(IW + 0.16, 0.148);
        const m = refOnly(box(grp, q.x, RBASE + CAB_H / 2, q.z, qs.w, CAB_H, qs.d, CABWALL));
        solidAt(p, sz, RBASE, RBASE + CAB_H, m);
        addLos(b, m);
      }
      for (const s of [-1, 1]) {  // side walls (solid: the cab is a sealed room)
        const p = P(s * SIDE, CD + 0.02), sz = tn(0.16, CABDEP);
        const m = refOnly(box(grp, p.x, RBASE + CAB_H / 2, p.z, sz.w, CAB_H, sz.d, STEEL, { cast: true }));
        // (solid out to the face of the stone surround, which runs back to the wall)
        const ex = LC && !roof ? FRAMELAT + 0.3 - SIDE - 0.08 : 0;
        solidAt(ex ? P(s * (SIDE + ex / 2), CD + 0.02) : p, ex ? tn(0.16 + ex, CABDEP) : sz, RBASE, RBASE + CAB_H, m);
        addLos(b, m);
      }
      { // ceiling (the roof end wears a cap) + the small lit light panel.
        // Camera-only box + LOS blocker so room-sense, pivCap, and the spring
        // arm always see the cab lid even though cityCarveShaft opened the
        // building's floor slabs above the shaft (not a physics collider so a
        // jumper is never shoved sideways out of the car).
        const p = P(0, CD + 0.02), sz = tn(IW + 0.18, CABDEP + 0.2);
        const ls = tn(Math.min(0.95, IW * 0.46), Math.min(0.95, CABDEP * 0.43));
        const cm = roof
          ? box(grp, p.x, RBASE + CAB_H + 0.13, p.z, sz.w + (f.tx ? 0.36 : 0.4), 0.14, sz.d + (f.tx ? 0.4 : 0.36), 0x474f59)      // (2 cm inside the penthouse's flanks, whose plane it lay in)
          : box(grp, p.x, RBASE + CAB_H + 0.11, p.z, sz.w, 0.12, sz.d, STEEL);
        refOnly(cm);
        addLos(b, cm);
        const cw = roof ? sz.w + 0.4 : sz.w, cd = roof ? sz.d + 0.4 : sz.d;
        camSolid(RBASE + CAB_H - 0.06, RBASE + CAB_H + 0.24,
          ox + p.x - cw / 2, ox + p.x + cw / 2, oz + p.z - cd / 2, oz + p.z + cd / 2);
        if (roof) {
          plat(ox + p.x - cw / 2, ox + p.x + cw / 2, oz + p.z - cd / 2, oz + p.z + cd / 2, RBASE + CAB_H + 0.20, null, b);
        }
        if (!LC) box(grp, p.x, RBASE + CAB_H - 0.04, p.z, ls.w, 0.07, ls.d, 0xe8ddc2, { emissive: 0xfff1cd, ei: 0.95 });
      }
      { // cab floor slab (its top is the EXACT arrival height = RBASE + 0.16)
        const p = P(0, CD + 0.07), sz = tn(IW, CABDEP + 0.2);
        const fm = refOnly(box(grp, p.x, RBASE + 0.08, p.z, sz.w, 0.16, sz.d, CABFLOOR));
        addLos(b, fm);
        plat(ox + p.x - sz.w / 2, ox + p.x + sz.w / 2, oz + p.z - sz.d / 2, oz + p.z + sz.d / 2, RBASE + 0.16, null, b);
      }
      for (const s of [-1, 1]) {  // door frame cheeks (the roof end: the penthouse front wall)
        const p = P(s * FRAMELAT, GDOOR + 0.04), sz = tn(0.6, 0.55);
        const m = box(grp, p.x, RBASE + 1.6, p.z, sz.w, 3.2, sz.d, STEEL, { cast: true });
        if (roof) asRef(m); else refOnly(m);               // (the roof end's are the penthouse's wall: roofHouses)
        solidAt(p, sz, RBASE, RBASE + 3.2, m);
        addLos(b, m);
      }
      { // header (solid: a jump can put a head in it). It stops under the
        // next landing's sill: a storey above stands its own frame on it.
        const hTop = Math.min(3.24, (headTop != null ? headTop : 3.24));
        const p = P(0, GDOOR + 0.04), sz = tn(IW + 0.58, 0.55);
        const m = box(grp, p.x, RBASE + (2.4 + hTop) / 2, p.z, sz.w, hTop - 2.4, sz.d, STEEL, { cast: true });
        if (roof) asRef(m); else refOnly(m);
        solidAt(p, sz, RBASE + 2.4, RBASE + hTop, m);
        addLos(b, m);
      }
      // NO dark reveal strip: the leafs ARE the closed door, and behind them
      // sits the real lit cab room, so the opened doors frame the cab itself.
      const rig = { leaves: [], open: 0, target: 0, autoClose: null, autoCloseAudible: false, trav: LEAFTRAV };
      if (LC) {
        // two panels a side, the inner one running twice the outer one's way,
        // so the whole doorway clears and nothing stands past the surround
        const CLR = FRAMELAT - 0.3, W1 = CLR / 2 + 0.013;
        for (const s of [-1, 1]) for (const q of [[W1 / 2 + 0.001, GDOOR - 0.021, CLR], [CLR + 0.02 - W1 / 2, GDOOR + 0.021, CLR / 2 + 0.005]]) {
          const p = P(s * q[0], q[1]), sz = tn(W1, 0.034);
          const m = new THREE.Mesh(LC.leaf(), LC.roomMat());
          m.scale.set(sz.w, 2.27, sz.d); m.position.set(p.x, RBASE + 0.165 + 1.135, p.z); m.receiveShadow = true;
          grp.add(m); if (_col) _col.push(m);
          if (roof) m.userData.liftRoof = true;
          rig.leaves.push({ m, baseX: p.x, baseZ: p.z, sx: f.tx * s, sz: f.tz * s, tv: q[2] });
        }
      } else for (const s of [-1, 1]) {
        const p = P(s * LEAFOFF, GDOOR), sz = tn(LEAFHW, 0.1);
        const m = box(grp, p.x, RBASE + 1.27, p.z, sz.w, 2.45, sz.d, LEAF);
        if (roof) m.userData.liftRoof = true;
        rig.leaves.push({ m, baseX: p.x, baseZ: p.z, sx: f.tx * s, sz: f.tz * s });
      }
      {
        const pA = P(-DHW, GDOOR - 0.07), pB = P(DHW, GDOOR + 0.07);
        rig.col = solid(RBASE, RBASE + 2.4,
          ox + Math.min(pA.x, pB.x), ox + Math.max(pA.x, pB.x),
          oz + Math.min(pA.z, pB.z), oz + Math.max(pA.z, pB.z), null, b);
        rig.cy0 = RBASE; rig.cy1 = RBASE + 2.4; rig.solid = true;
      }
      const yaw = Math.atan2(-f.nx, -f.nz), hand = Math.sign(f.tx * Math.cos(yaw) - f.tz * Math.sin(yaw)) || 1;
      const pad = P(0, V.dep + 0.5), at = (q, y) => ({ x: ox + q.x, y: RBASE + y, z: oz + q.z });
      const out = { base: RBASE, floor: RBASE + 0.16, rig, pad: { x: ox + pad.x, z: oz + pad.z }, btnN: { x: -f.nx, y: 0, z: -f.nz }, panelN: { x: -f.tx, y: 0, z: -f.tz } };
      if (LC) {
        // the call buttons on their plate, the lantern in the indicator over the
        // door (the roof has no indicator: over the call buttons)
        const ZF = GDOOR + 0.315, cl = FRAMELAT + 0.03, wall0 = P(0, 0);
        const live = (geo, q, y, mat, k) => { const m = new THREE.Mesh(geo, mat); m.position.set(q.x, RBASE + y, q.z); m.rotation.y = yaw; if (k) m.scale.setScalar(k); grp.add(m); if (_col) _col.push(m); return m; };
        out.btn = live(LC.buttons(), P(cl, ZF + 0.017), 1.155, BTN_IDLE());
        out.lamp = live(LC.lantern(), roof ? P(cl, ZF + 0.017) : P(0.19 * hand, ZF + 0.027), roof ? 1.25 : 2.68, LAMP_IDLE(), roof ? 0.6 : 1);
        out.look = { V, hand, yaw, x: wall0.x, y: RBASE, z: wall0.z };
        // where a finger meets them (CBZ.verbs.touch "press"): the up button's
        // face, and the middle of the car's floor buttons
        const ip = P(SIDE - 0.1, GDOOR - 0.425);
        out.btnAt = at(P(cl, ZF + 0.02), 1.19); out.btnFace = at(P(cl, ZF + 0.024), 1.19);
        out.panelAt = at(ip, 1.4); out.panelFace = at(ip, 1.3);
        return out;
      }
      // call panel + the button (lit while the lift answers) + hall lantern
      { const p = P(FRAMELAT, GDOOR + 0.36), sz = tn(0.3, 0.08); box(grp, p.x, RBASE + 1.32, p.z, sz.w, 0.55, sz.d, 0x232830); }
      const pb = P(FRAMELAT, GDOOR + 0.42), pbs = tn(0.12, 0.05);
      out.btn = box(grp, pb.x, RBASE + 1.42, pb.z, pbs.w, 0.12, pbs.d, 0x35d07a, { emissive: 0x16a04a, ei: 0.7 });
      const pl = P(0, GDOOR + 0.34), pls = tn(0.7, 0.07);
      out.lamp = box(grp, pl.x, RBASE + 3.05, pl.z, pls.w, 0.2, pls.d, 0x3a3f46, { emissive: 0x10131a, ei: 0.3 });
      const ip = P(SIDE - 0.1, GDOOR - 0.42), ips = tn(0.04, 0.3);
      box(grp, ip.x, RBASE + 1.25, ip.z, ips.w, 0.5, ips.d, 0x232830);
      out.btnAt = at(pb, 1.42); out.btnFace = at(P(FRAMELAT, GDOOR + 0.445), 1.42);
      out.panelAt = at(ip, 1.45); out.panelFace = at(P(SIDE - 0.12, GDOOR - 0.42), 1.45);
      return out;
    }
    // the served levels, bottom to top: the lobby, the Spire's penthouse loft
    // (its owner rides home to the top interior floor), the roof
    const levels = [{ base: 0, roof: false, name: "Ground" }];
    const mids = [];
    const loftY = b.home && b.home.loftY != null ? b.home.loftY : null;
    if (loftY != null) mids.push({ base: loftY, roof: false, name: "Penthouse" });
    // a listed home's own storey: whoever buys the flat rides to its floor
    if (b.home && b.home.listed && !b.hangar && loftY == null && b.home.floorY != null)
      mids.push({ base: b.home.floorY, roof: false, name: b.home.name || ("Floor " + (Math.round(b.home.floorY / FH) + 1)) });
    // the pool floor of a tower that has one
    if (b.poolY != null) mids.push({ base: b.poolY, roof: false, name: "Pool" });
    mids.sort(function (p, q) { return p.base - q.base; });
    /* EVERY STOREY HAS A LANDING. The lift used to stop at the ground, the
       roof and the one or two floors somebody had named (the listed flat,
       the pool, the penthouse): in a tower of flats the other storeys had
       closed shaft walls and nobody who lived there could ride home. A real
       car stops at every floor it passes, so it does here: one landing per
       storey on b.floorTops, the named ones keep their names. The storey
       the Executive suite's own walnut landing serves is left to that one. */
    const ftops0 = Array.isArray(b.floorTops) && b.floorTops.length >= 3 ? b.floorTops : null;
    const xl0 = b.execOffice && b.execOffice.liftLanding;
    const cands = [];
    if (ftops0) {
      for (let k = 1; k < ftops0.length - 1; k++) {
        const y = ftops0[k];
        if (xl0 && xl0.rig && Math.abs(xl0.base - y) < 1.0) continue;
        let nm = "Floor " + k;
        for (const m of mids) if (Math.abs(m.base - y) < 1.0) nm = m.name;
        cands.push({ base: y, roof: false, name: nm });
      }
    } else for (const m of mids) cands.push(m);
    for (const m of cands) {
      const last = levels[levels.length - 1];
      if (m.base > 2.9 && m.base < h - 2.8 && m.base - last.base > 2.9) levels.push(m);
    }
    // A building whose roof is genuinely enclosed (classical civic dome/clock
    // tower or low-rise pitched house) stops at its top interior floor — never
    // inside a dome or attic. Every open-roof / helipad tower lands on the real
    // roof inside its rendered masonry elevator penthouse room.
    const hasRoofStop = liftHasRoof(b);
    if (hasRoofStop) levels.push({ base: h, roof: true, name: "Roof" });
    if (levels.length < 2) return;
    // THE LANDINGS ARE CLEAR. Every storey (including the roof stop and a town
    // tower's ground floor) clears any furniture/prop standing wholly inside
    // the cab room or the 1.4 m apron in front of its doors, so every landing
    // opens onto clear floor.
    let roofApron = null;
    {
      const a = P(-(FRAMELAT + 0.35), 0), c = P(FRAMELAT + 0.35, GDOOR + 1.4);
      const lr = { x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) };
      for (let i = 0; i < levels.length; i++) {
        const L = levels[i];
        clearLanding(b, lr, L.base < 1 ? 0.14 : L.base);
        if (i % 2 === 1) yield 0;
      }
      // ...and the roof stop opens onto the roof, not into a crown piece that
      // still stands there (an open roof has none over its field: the facade
      // kit drops them; a crown that stands is solid, city/buildings.js)
      if (hasRoofStop) openCrown(b, lr, h);
      // and the lazy fit-outs + roof dressers that come later keep off it
      if (b.keepRects) b.keepRects.push(lr);
      if (hasRoofStop) {
        const ra = P(-(FRAMELAT + 0.35), 0), rc = P(FRAMELAT + 0.35, GDOOR + 2.4);
        roofApron = { x0: Math.min(ra.x, rc.x), x1: Math.max(ra.x, rc.x), z0: Math.min(ra.z, rc.z), z1: Math.max(ra.z, rc.z) };
      }
    }
    const cabs = [];
    for (let i = 0; i < levels.length; i++) {
      const L = levels[i], nx = levels[i + 1];
      const c = cabAt(L.base, L.roof, nx ? nx.base - L.base - 0.01 : null);
      c.name = L.name; c.roof = L.roof;
      cabs.push(c);
      yield 1;
    }
    const RDOOR = GDOOR, RBASE = h;                    // the roof end (the penthouse dressing below builds off it)
    yield 2;

    // ---- THE ELEVATOR PENTHOUSE (only when this lift serves the roof) -----
    // its solids; what one sees of it has stood since the house did (roofHouses)
    if (hasRoofStop) {
      const at = function (l0, l1, d0, d1, y0, y1, f) {        // lateral x depth x height over the roof
        const c = P((l0 + l1) / 2, (d0 + d1) / 2), sz = tn(Math.abs(l1 - l0), Math.abs(d1 - d0));
        f(RBASE + y0, RBASE + y1, ox + c.x - sz.w / 2, ox + c.x + sz.w / 2, oz + c.z - sz.d / 2, oz + c.z + sz.d / 2);
      };
      const wall = function (y0, y1, x0, x1, z0, z1) { solid(y0, y1, x0, x1, z0, z1, null, b); };
      const H = penthouseSize(V, S.wt);
      for (const s of [-1, 1]) at(s * H.LI, s * H.LO, H.DB, H.DF, 0, H.TOP, wall);
      at(-H.LO, H.LO, H.DB, 0.02, 0, H.TOP, wall);             // the back: neither player nor camera leaves by the rear
      at(-H.LO, H.LO, H.DF, H.DFF, 3.24, H.TOP, wall);
      at(-H.LO - 0.05, H.LO + 0.05, H.DB - 0.02, H.DFF + 0.05, H.TOP, H.TOP + 0.16, function (y0, y1, x0, x1, z0, z1) {
        camSolid(y0 - 0.04, y1 + 0.08, x0, x1, z0, z1);
        plat(x0, x1, z0, z1, y1, null, b);
      });
      penthouseBuilt(b, spot, S.wt);
    }

    yield 3;
    // ---- THE ENCLOSED SHAFT: opaque thin steel panels on the NON-door sides
    //      (back + both sides) rising the full column from the ground cab to the
    //      roof headhouse, PLUS a front (door-side) spandrel between the landing
    //      openings, so from anywhere in the building the lift reads as a sealed
    //      column with a door at each landing. The swap between two cab rooms
    //      happens INSIDE it, invisible from every angle.
    //      AND IT IS SOLID. The carve below drops a hole through every slab the
    //      column crosses, and these skins used to be paint: on any floor a
    //      body could reach (the Executive suite, the Spire's penthouse) the
    //      shaft was an open pit behind a picture of a wall, 160 m deep. The
    //      side skins and the spandrel runs now carry y-gated colliders from
    //      the top of the lobby cab up (the back is the building's own wall).
    const topCab = cabs[cabs.length - 1];
    const SHAFT_TOP = hasRoofStop ? h : Math.min(h - 0.15, topCab.base + CAB_H + 0.16);
    { // back skin (against the building's own interior wall, full height)
      const p = P(0, 0.04), sz = tn(IW + 0.14, 0.08);
      box(grp, p.x, SHAFT_TOP / 2 + 0.1, p.z, sz.w, SHAFT_TOP + 0.2, sz.d, SHAFT);
    }
    for (const s of [-1, 1]) { // side skins (full height, just outside the cab side walls)
      const p = P(s * (SIDE + 0.09), CD + 0.09), sz = tn(0.1, CABDEP + 0.32);
      const q = LC ? P(s * (SIDE + 0.09), GDOOR / 2 + 0.1) : p, qz = LC ? tn(0.1, GDOOR + 0.2) : sz;      // (behind the stone's face, not through it)
      box(grp, q.x, SHAFT_TOP / 2 + 0.1, q.z, qz.w, SHAFT_TOP + 0.2, qz.d, SHAFT);
      if (SHAFT_TOP > CAB_H + 0.5) solidAt(p, tn(0.2, CABDEP + 0.32), CAB_H, SHAFT_TOP);
    }
    { // FRONT spandrel runs (door side): solid between one landing's door head
      // (base + 3.24) and the next landing's sill, so every landing opening
      // stays clear and nothing else on the column is open.
      const p = P(0, RDOOR + 0.12), sz = tn(IW + 0.58, 0.08), csz = tn(IW + 0.58, 0.3);
      for (let i = 0; i + 1 < cabs.length; i++) {
        const segBot = cabs[i].base + 3.24, segTop = cabs[i + 1].base;
        if (segTop - segBot <= 0.1) continue;
        const sb = LC ? cabs[i].base + 3.18 : segBot;          // (drawn down onto the top of the stone)
        box(grp, p.x, (sb + segTop) / 2, p.z, sz.w, segTop - sb, sz.d, SHAFT);
        solidAt(p, csz, segBot, segTop);
      }
    }
    if (hasRoofStop) { // a thin ceiling cap over the whole column, just under the roof cab floor,
      // so looking up the shaft from the lobby ends on the cab, not open sky.
      const p = P(0, CD + 0.07), sz = tn(IW + 0.44, CABDEP + 0.5);
      box(grp, p.x, SHAFT_TOP - 0.12, p.z, sz.w, 0.1, sz.d, 0x20262e);
    }
    yield 4;
    // CARVE the chase: drop a clean hole through every intermediate floor slab
    // the column crosses so the cab travels a continuous shaft (building owns the
    // slabs → buildings.js does the carve; also reserves the footprint so no
    // later furniture/prop lands in the chase).
    if (CBZ.cityCarveShaft) {
      const cCol = P(0, CD + 0.07);                      // column centre (cab footprint)
      const hwT = f.tx ? V.hw : V.hd, hdT = f.tx ? V.hd : V.hw;
      CBZ.cityCarveShaft(b, ox + cCol.x, oz + cCol.z, hwT, hdT);
    }

    if (hasRoofStop) addParapets(lot, null);
    // ---- the cab-local frame: lat (across the door) / dep (from the back
    //      wall toward the door plane). Every column cab shares it, so walk-in
    //      detection, the doorway hold and the mid-ride relocation are one
    //      transform ("the same cab, one floor up").
    const gBase = P(0, 0);
    const gbx = ox + gBase.x, gbz = oz + gBase.z;
    const gLoc = (x, z) => ({ lat: (x - gbx) * f.tx + (z - gbz) * f.tz, dep: -((x - gbx) * f.nx + (z - gbz) * f.nz) });
    const gPt = (lat, dep) => ({ x: gbx - f.nx * dep + f.tx * lat, z: gbz - f.nz * dep + f.tz * lat });

    // THE STOPS, bottom to top. The column cabs, plus any landing a floor
    // built for itself: the Executive suite's walnut core (exec_office.js
    // stamps b.execOffice.liftLanding with its own frame, doors, button and
    // collider), which rides in the same machine as a stop of this tower.
    // Floor numbers come off b.floorTops (one arrival Y per storey).
    const ftops = Array.isArray(b.floorTops) && b.floorTops.length >= 2 ? b.floorTops : null;
    const floorOf = (y) => {
      if (!ftops) return Math.round(y / FH);
      let best = 0;
      for (let k = 0; k < ftops.length; k++) if (Math.abs(ftops[k] - y) < Math.abs(ftops[best] - y)) best = k;
      return best;
    };
    const stops = cabs.map(function (c) {
      return { name: c.name, base: c.base, floor: c.floor, rig: c.rig, btn: c.btn, lamp: c.lamp, pad: c.pad,
        look: c.look, btnAt: c.btnAt, panelAt: c.panelAt, btnN: c.btnN, btnFace: c.btnFace, panelN: c.panelN, panelFace: c.panelFace, loc: gLoc, pt: gPt, door: GDOOR, half: 0.9, fwd: { x: -f.nx, z: -f.nz },
        roof: c.roof, no: floorOf(c.base) };
    });
    const xl = b.execOffice && b.execOffice.liftLanding;
    if (xl && xl.rig && xl.base > 3.5 && xl.base < h - 2.8) {
      stops.push({ name: xl.name || ("Floor " + floorOf(xl.base)), base: xl.base, floor: xl.floor != null ? xl.floor : xl.base + 0.02,
        rig: xl.rig, btn: xl.btn || null, lamp: xl.lamp || null, btnIdle: xl.btnIdle || null, btnLit: xl.btnLit || null,
        pad: xl.pad, btnAt: xl.btnAt, panelAt: xl.panelAt, loc: xl.loc, pt: xl.pt, door: xl.door, half: xl.half || 0.9, fwd: xl.fwd || null,
        roof: false, no: floorOf(xl.base), own: true });
      stops.sort((a, c) => a.base - c.base);
    }
    const top = stops[stops.length - 1];

    const rec = {
      lot, b, stops, hasRoofStop, roofApron,
      topFloor: top.no,                               // top floor number (ticker top)
      m: LiftCore.create(stops.length, 0),
      tr: null,                                       // the live trip (see travel)
    };
    lot.building.lift = {
      ground: stops[0].pad, roof: hasRoofStop ? { x: top.pad.x, y: h, z: top.pad.z } : null, floors: top.no,
      stops: stops.map((s) => ({ name: s.name, y: s.base, x: s.pad.x, z: s.pad.z })),
    };
    elevators.push(rec);
  }

  // ============================ FIRE ESCAPE ===============================
  // Exterior switchback stairs hanging off a ±x facade, street to roof.
  //
  // IT WAS NEVER BUILT, AND IT COULD NOT BE WALKED. buildings.js picked the
  // escape lots out of a list filtered on the dead `hasStairs` gate, so the
  // list was always empty. Had it run: every flight sat in ONE 1.2 m lane,
  // flight k+1 doubling back directly over flight k. Near each landing the
  // two were centimetres apart, so a climber's head was in the next flight,
  // and a descender stepping off a landing was always within STEP_UP of the
  // flight ABOVE (groundAt keeps the higher surface): you could only ever go
  // up. The roof bridge sat 0.75 m over the top landing when STEP_UP is
  // 0.45: the roof was unreachable too.
  //
  // NOW: two lanes side by side (inner = even flights climbing +z, outer =
  // odd flights climbing -z), a full-width grated landing at each end, one
  // storey per flight, CBZ.stairs flights (ramp + landing overlap + AI link)
  // for the walk surface, a y-banded rail between the lanes, and the last
  // flight rising to a bridge deck over the parapet coping, with a short
  // flight down onto the roof. Same-lane flights are two storeys apart.
  const FE_LW = 1.0, FE_GAP = 0.04, FE_LD = 1.2, FE_OFF = 0.15;
  // (a shell built for its escape, b.fePlan from city/buildings.js, says the
  //  half-run and where along the face the rig is centred: its landings stand
  //  in front of the window bays it turned into doors)
  function feGeom(b) {
    const X0 = b.w / 2 + FE_OFF, X1 = X0 + 2 * FE_LW + FE_GAP;
    const P = b.fePlan || null;
    const hr = P ? P.hr : Math.min((b.d - 1.2 - 2 * FE_LD) / 2, 3.2);  // half the flight run (27 degrees at 3.2)
    const zc = P ? P.zc : 0;
    return { X0, X1, hr, zc, xi: X0 + FE_LW / 2, xo: X1 - FE_LW / 2, zMin: zc - hr - FE_LD, zMax: zc + hr + FE_LD };
  }

  // DOOR-FACE GUARD: the rig must never hang on the facade that holds the
  // entrance, or drop its ground flight across the walk-up to the door.
  function flightCrossesDoor(b, m) {
    const w = b.w, d = b.d, ox = b.ox, oz = b.oz, ds = doorSideOf(b);
    if ((m > 0 ? 3 : 2) === ds) return true;                  // facade IS the door face
    const n = INWARD[ds];
    const dwx = b.door && b.door.x != null ? b.door.x - n.x * 1.6 : (ds === 2 ? ox - w / 2 : ds === 3 ? ox + w / 2 : ox);
    const dwz = b.door && b.door.z != null ? b.door.z - n.z * 1.6 : (ds === 0 ? oz - d / 2 : ds === 1 ? oz + d / 2 : oz);
    const hw = 2.45, L = 4.2;
    const cx0 = Math.min(dwx, dwx - n.x * L) - (n.x ? 0 : hw), cx1 = Math.max(dwx, dwx - n.x * L) + (n.x ? 0 : hw);
    const cz0 = Math.min(dwz, dwz - n.z * L) - (n.z ? 0 : hw), cz1 = Math.max(dwz, dwz - n.z * L) + (n.z ? 0 : hw);
    const G = feGeom(b);
    const fx0 = ox + (m > 0 ? w / 2 - 0.05 : -(G.X1 + 0.4)), fx1 = ox + (m > 0 ? G.X1 + 0.4 : -(w / 2 - 0.05));
    const fz0 = oz + G.zMin - 0.3, fz1 = oz + G.zMax + 0.3;
    return fx0 < cx1 && fx1 > cx0 && fz0 < cz1 && fz1 > cz0;
  }
  // nothing else may stand where the rig hangs (a neighbour's wall, a fence,
  // a kiosk): any collider in the footprint that is not this building's own
  function feFootprintBlocked(b, m) {
    const G = feGeom(b), ox = b.ox, oz = b.oz;
    const x0 = ox + Math.min(m * (b.w / 2 + 0.05), m * (G.X1 + 0.25)), x1 = ox + Math.max(m * (b.w / 2 + 0.05), m * (G.X1 + 0.25));
    const z0 = oz + G.zMin - 0.2, z1 = oz + G.zMax + 0.2;
    const own = new Set(b.colliders || []);
    for (const c of CBZ.colliders) {
      if (own.has(c) || c.maxX <= x0 || c.minX >= x1 || c.maxZ <= z0 || c.minZ >= z1) continue;
      if (c.y1 != null && c.y1 < 0.3) continue;                // kerbs and flat stuff
      if (c.y0 != null && c.y0 > b.h + 1.5) continue;
      return true;
    }
    return false;
  }
  // the top landing's z span and the roof strip its bridge flight lands on
  function feTop(b, m) {
    const G = feGeom(b), S = b.storeys;
    const endDir = ((S - 1) % 2 === 0) ? 1 : -1;               // the last flight's climb direction
    const lz0 = endDir > 0 ? G.hr : -G.hr - FE_LD, lz1 = lz0 + FE_LD;     // (from the rig's centre, G.zc along the face)
    const wt = b.wt != null ? b.wt : 0.4;
    const rx0 = b.w / 2 - wt - 2.2, rx1 = b.w / 2;             // bridge + the flight down (building-local)
    return { endDir, lz0, lz1, rect: { x0: Math.min(m * rx0, m * rx1), x1: Math.max(m * rx0, m * rx1), z0: G.zc + lz0 - 0.2, z1: G.zc + lz1 + 0.2 } };
  }
  function feRoofClear(b, m) {
    const r = feTop(b, m).rect;
    for (const q of (b.shaftRects || []).concat(b.keepRects || []))
      if (r.x0 < q.x1 + 0.3 && r.x1 > q.x0 - 0.3 && r.z0 < q.z1 + 0.3 && r.z1 > q.z0 - 0.3) return false;
    return true;
  }

  // FACADE PICK (±1 = the +x / -x face, 0 = none). buildings.js stamps a
  // preferred face; the other ±x face is tried too. Never the door face,
  // never across the door walk-up, never into something standing there, and
  // the roof bridge never lands on the stair bulkhead or a lift headhouse.
  function escapeFaceSign(stamp) {
    if (stamp === 2 || stamp === -1) return -1;
    if (stamp === 3 || stamp === 1) return 1;
    return 0;
  }
  function pickEscapeFace(b) {
    if (b.fePlan) return b.fePlan.m;                         // the shell was built for it: its doors are on that face
    const ds = doorSideOf(b);
    let order = ds === 3 ? [-1, 1] : [1, -1];
    const stamped = escapeFaceSign(b.feSide != null ? b.feSide : (b.fireEscapeSide != null ? b.fireEscapeSide : null));
    if (stamped) order = [stamped].concat(order.filter((m) => m !== stamped));
    if (feGeom(b).hr < 1.6) return 0;                        // too shallow a facade for a storey flight
    for (const m of order) {
      if ((m > 0 ? 3 : 2) === ds) continue;
      if (flightCrossesDoor(b, m)) continue;
      if (!feRoofClear(b, m)) continue;
      if (feFootprintBlocked(b, m)) continue;
      return m;
    }
    return 0;
  }

  function buildFireEscape(lot) {
    const b = lot.building, w = b.w, grp = b.group, ox = b.ox, oz = b.oz, h = b.h;
    const m = pickEscapeFace(b);
    if (!m) return;
    const G = feGeom(b), S = b.storeys, T = feTop(b, m), zc = G.zc, doors = !!b.fePlan;
    const bH = Math.min(1.25, (b.parapetH != null ? b.parapetH : 0.7) + 0.12);   // bridge deck just over the coping
    const W = (x, y, z) => ({ x: ox + m * x, y: y, z: oz + zc + z });
    const xLo = (a, c) => ox + Math.min(m * a, m * c), xHi = (a, c) => ox + Math.max(m * a, m * c);
    const bp = b.platforms || null, bc = b.colliders || null;
    function landPlat(x0, x1, z0, z1, top) {
      const p = plat(xLo(x0, x1), xHi(x0, x1), oz + Math.min(z0, z1), oz + Math.max(z0, z1), top);
      if (bp) bp.push(p);
      return p;
    }
    function feSolid(y0, y1, x0, x1, z0, z1) {
      const c = solid(y0, y1, xLo(x0, x1), xHi(x0, x1), oz + Math.min(z0, z1), oz + Math.max(z0, z1));
      if (bc) bc.push(c);
      return c;
    }
    // ---- THE WALK SURFACE ------------------------------------------------
    const ys = [];
    for (let j = 0; j <= S; j++) ys.push(j === S ? h + bH : j * FH);
    const rWall = w / 2 - (b.wt != null ? b.wt : 0.4);
    for (let k = 0; k < S; k++) {
      const dir = (k % 2 === 0) ? 1 : -1, lx = (k % 2 === 0) ? G.xi : G.xo;
      if (CBZ.stairs) CBZ.stairs.flight({
        bottom: W(lx, ys[k], -dir * G.hr), top: W(lx, ys[k + 1], dir * G.hr),
        width: FE_LW, overlap: 0.35, owner: b, plats: bp || undefined, kind: "fire-escape",
      });
      // the landing it arrives on: full width, both lanes, at its far end
      // (the top one reaches back over the wall as the bridge deck; one with a
      // door behind it runs on through the doorway onto the floor inside)
      const z0 = zc + (dir > 0 ? G.hr - 0.02 : -G.hr - FE_LD), z1 = zc + (dir > 0 ? G.hr + FE_LD : -G.hr + 0.02);
      landPlat(k === S - 1 ? rWall - 0.6 : (doors ? rWall - 0.05 : G.X0), G.X1, z0, z1, ys[k + 1]);
      // THE RAIL BETWEEN THE LANES, banded to this flight: it holds a body on
      // its own flight where the other lane's flight passes at a similar height
      const n = Math.max(2, Math.ceil(2 * G.hr / 0.8));
      for (let i = 0; i < n; i++) {
        const s0 = i / n, s1 = (i + 1) / n;
        const za = zc - dir * G.hr + dir * 2 * G.hr * s0, zb = zc - dir * G.hr + dir * 2 * G.hr * s1;
        const ya = ys[k] + (ys[k + 1] - ys[k]) * s0, yb = ys[k] + (ys[k + 1] - ys[k]) * s1;
        feSolid(Math.max(ys[k] + 0.1, ya - 0.6), yb + 1.05, G.X0 + FE_LW - 0.01, G.X0 + FE_LW + FE_GAP + 0.01, za, zb);
      }
    }
    // the flight down from the bridge deck onto the roof membrane
    if (CBZ.stairs) CBZ.stairs.flight({
      bottom: W(rWall - 0.6 - 1.5, h, (T.lz0 + T.lz1) / 2), top: W(rWall - 0.6, h + bH, (T.lz0 + T.lz1) / 2),
      width: FE_LD, overlap: 0.3, owner: b, plats: bp || undefined, kind: "fire-escape",
    });
    // outer guard (y-gated above street head height, so peds walk under it)
    feSolid(2.0, h + bH + 1.0, G.X1 - 0.02, G.X1 + 0.1, G.zMin - 0.05, G.zMax + 0.05);
    // end guards past each landing
    feSolid(2.0, h + bH + 1.0, G.X0 - 0.02, G.X1 + 0.1, G.zMin - 0.15, G.zMin - 0.03);
    feSolid(2.0, h + bH + 1.0, G.X0 - 0.02, G.X1 + 0.1, G.zMax + 0.03, G.zMax + 0.15);
    // the bridge's side rails over the roof edge
    for (const zz of [zc + T.lz0 - 0.08, zc + T.lz1 + 0.02]) feSolid(h + bH - 0.05, h + bH + 1.0, rWall - 0.6, G.X0, zz, zz + 0.06);

    // ---- THE STEEL (one merged mesh) ------------------------------------
    const parts = [];
    const pbox = (x, y, z, bw, bh, bd, rx, rz) => {
      const gg = new THREE.BoxGeometry(bw, bh, bd);
      if (rx) gg.rotateX(rx);
      if (rz) gg.rotateZ(rz);
      gg.translate(m * x, y, z + zc);
      parts.push(gg);
    };
    for (let k = 0; k < S; k++) {
      const dir = (k % 2 === 0) ? 1 : -1, lx = (k % 2 === 0) ? G.xi : G.xo;
      const y0 = ys[k], y1 = ys[k + 1], run = 2 * G.hr, rise = y1 - y0;
      const hyp = Math.hypot(run, rise), tilt = -dir * Math.atan2(rise, run), ym = (y0 + y1) / 2;
      for (const sx of [-1, 1]) pbox(lx + sx * (FE_LW / 2 - 0.03), ym - 0.1, 0, 0.06, 0.22, hyp, tilt);    // channel stringers
      const nT = Math.max(8, Math.round(rise / 0.19)), tr = run / nT;
      for (let i = 0; i < nT; i++) {
        const tz = -dir * G.hr + dir * (i + 0.5) * tr, ty = y0 + (i + 1) * rise / nT - 0.02;
        pbox(lx, ty, tz, FE_LW - 0.1, 0.03, tr + 0.02);                                                 // grated tread
      }
      // handrail on the open side (inner flights: the lane rail; outer: the guard)
      const rx = k % 2 === 0 ? G.X0 + FE_LW + FE_GAP / 2 : G.X1 + 0.02;
      pbox(rx, ym + 0.92, 0, 0.045, 0.045, hyp, tilt);
      pbox(rx, ym + 0.46, 0, 0.03, 0.03, hyp, tilt);
      const nB = Math.max(2, Math.round(run / 1.1));
      for (let i = 0; i <= nB; i++) {
        const f = i / nB;
        pbox(rx, y0 + rise * f + 0.46, -dir * G.hr + dir * run * f, 0.035, 0.92, 0.035);
      }
      // the landing it arrives on: angle frame + grating bars
      const lz = dir * (G.hr + FE_LD / 2), ly = y1, LW2 = G.X1 - G.X0, XC = (G.X0 + G.X1) / 2;
      pbox(XC, ly - 0.05, dir * G.hr, LW2, 0.1, 0.05);
      pbox(XC, ly - 0.05, dir * (G.hr + FE_LD), LW2, 0.1, 0.05);
      pbox(G.X0 + 0.02, ly - 0.05, lz, 0.05, 0.1, FE_LD);
      pbox(G.X1 - 0.02, ly - 0.05, lz, 0.05, 0.1, FE_LD);
      for (let i = 0; i < 12; i++) pbox(G.X0 + 0.08 + i * (LW2 - 0.16) / 11, ly - 0.02, lz, 0.035, 0.035, FE_LD);
      // a landing with a door behind it: a checker plate from the grating to the threshold
      if (doors && k < S - 1) pbox((w / 2 + G.X0) / 2 - 0.1, ly - 0.025, lz, G.X0 - w / 2 + 0.22, 0.03, FE_LD - 0.08);
      pbox(G.X1 + 0.02, ly + 0.95, lz, 0.045, 0.045, FE_LD);                    // landing guard, outer side
      pbox(XC, ly + 0.95, dir * (G.hr + FE_LD + 0.06), LW2, 0.045, 0.045);      // …and the far end
      pbox(G.X1 + 0.02, ly + 0.48, dir * (G.hr + FE_LD + 0.06), 0.045, 0.96, 0.045);
      const br = Math.hypot(LW2 + 0.1, 0.8), ba = Math.atan2(0.8, LW2 + 0.1);
      for (const zz of [dir * (G.hr + 0.1), dir * (G.hr + FE_LD - 0.05)]) {
        pbox(w / 2 + (LW2 + 0.25) / 2, ly - 0.5, zz, br, 0.06, 0.06, 0, m * ba);   // knee brace
        pbox(w / 2 + 0.02, ly - 0.82, zz, 0.04, 0.22, 0.16);                      // anchor plate
      }
    }
    {
      // bridge deck over the parapet + its rails, and the steps down to the roof
      const bx0 = rWall - 0.6, bLen = G.X0 - bx0, bxc = (bx0 + G.X0) / 2, by = h + bH, bz = (T.lz0 + T.lz1) / 2;
      for (let i = 0; i < 10; i++) pbox(bxc, by - 0.02, T.lz0 + 0.06 + i * (FE_LD - 0.12) / 9, bLen, 0.035, 0.035);
      for (const zz of [T.lz0 - 0.05, T.lz1 + 0.05]) {
        pbox(bxc, by + 0.95, zz, bLen, 0.045, 0.045);
        pbox(bx0 + 0.05, by + 0.48, zz, 0.045, 0.96, 0.045);
      }
      const nS = Math.max(3, Math.round(bH / 0.19));
      for (let i = 0; i < nS; i++) {
        const f = (i + 0.5) / nS;
        pbox(bx0 - 1.5 * (1 - f), h + bH * (i + 1) / nS - 0.02, bz, 1.5 / nS + 0.02, 0.04, FE_LD - 0.1);
      }
    }
    const BGU = THREE.BufferGeometryUtils;
    const steelM = cmat(0x2a2d31);
    if (BGU && BGU.mergeBufferGeometries) {
      const merged = BGU.mergeBufferGeometries(parts, false);
      for (const gg of parts) gg.dispose();
      if (merged) {
        const esc = new THREE.Mesh(merged, steelM);
        esc.castShadow = true; esc.receiveShadow = true;
        esc.name = "fire-escape";
        grp.add(esc);
      }
    } else {
      for (const gg of parts) { const e = new THREE.Mesh(gg, steelM); e.receiveShadow = true; grp.add(e); }
    }
    addParapets(lot, { z0: oz + zc + T.lz0 - 0.05, z1: oz + zc + T.lz1 + 0.05, side: m });    // rim colliders, gap at the bridge
    openCrown(b, T.rect, h);                         // a solid crown piece where the bridge comes down is cut back
    lot.building.fireEscape = { x: ox + m * G.X1, z: oz + zc + (T.lz0 + T.lz1) / 2, topY: h, side: m, doors: doors };
  }

  // ---- ROOF BOOKKEEPING (shared by both routes) ---------------------------
  // Parapet COLLIDERS along the existing visual rim: a reached roof should
  // hold you at a dead sprint — you leave it by JUMPING the rim (a hop clears
  // 0.7m), never by tripping off it. y-gated to the rim so nothing at street
  // level ever touches them. `gap` ({z0,z1,side:±1}) leaves the fire-escape
  // bridge passable on whichever ±x rim carries it.
  function addParapets(lot, gap) {
    const b = lot.building, ox = b.ox, oz = b.oz, w = b.w, d = b.d, h = b.h;
    const S = slabInfo(b), y0 = h, y1 = h + PAR_H;
    solid(y0, y1, ox + S.slabMinX, ox + S.ixMax, oz + d / 2 - S.wt, oz + d / 2, null, b);     // +z rim
    solid(y0, y1, ox + S.slabMinX, ox + S.ixMax, oz - d / 2, oz - d / 2 + S.wt, null, b);     // -z rim
    for (const sx of [1, -1]) {                                                      // ±x rims
      const x0 = sx > 0 ? ox + w / 2 - S.wt : ox - w / 2, x1 = sx > 0 ? ox + w / 2 : ox - w / 2 + S.wt;
      if (gap && (gap.side || 1) === sx) {                                           // split at the bridge
        if (gap.z0 > oz + S.izMin) solid(y0, y1, x0, x1, oz + S.izMin, gap.z0, null, b);
        if (gap.z1 < oz + S.izMax) solid(y0, y1, x0, x1, gap.z1, oz + S.izMax, null, b);
      } else {
        solid(y0, y1, x0, x1, oz + S.izMin, oz + S.izMax, null, b);
      }
    }
  }

  // (one at a time for whoever has time, city/mode.js `early`; all of it at the first step otherwise)
  const buildAll = CBZ.steps(function* (A) {
    if (built) return; built = true;
    try {
      for (const lot of A.elevatorLots || []) { try { buildElevator(lot); } catch (e) { console.error("[elevator]", e); } yield; }
      for (const lot of A.fireEscapeLots || []) { try { buildFireEscape(lot); } catch (e) { console.error("[fire escape]", e); } yield; }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (CBZ.losGridDirty) CBZ.losGridDirty();
    } catch (e) { console.error("[elevators]", e); }
  });
  CBZ.cityLiftsBuild = buildAll;

  // ============================ THE RIDE ==================================
  // The machine is systems/liftcore.js (shared with the island tower lifts);
  // this file is the lift's BODY: sealed cab rooms, sliding leafs, the swap.
  // You walk the whole thing, the game never grabs your legs:
  //   [E] / tap "Call" over the call button → the button lights, the car
  //   comes (a beat, if it was parked at another landing) and the doors OPEN.
  //   Walk in. The car's floor panel shows a button per other landing
  //   ("Roof", "Ground", "Penthouse", "Floor 50"): press one → the doors
  //   close (step back out before they shut and the trip cancels) → the car
  //   hums and shakes, and halfway through the player is relocated to the
  //   IDENTICAL sealed cab at the destination in ONE frame, keeping their
  //   spot in the room (the cab has no windows, so the swap can't be seen)
  //   → the doors open where you now stand → you walk out → they close.
  // The doors WAIT while anyone stands in the doorway or in the car: no crush,
  // and a rider is never sealed in. The closed leafs are a real collider, so
  // nothing follows you in and nothing sees the swap.
  //
  // WHY THE CALL IS A PINNED PROMPT (owner, "fix the elevator button opening
  // the elevator"). The call used to be a registry card (zone-lift) and it
  // failed three ways at once:
  //   1. city/interactions.js routes EVERY [E] through cityTryNearestRide()
  //      BEFORE any card, and that router boards any car within 4.8 m in
  //      plain x/z (walls, floors and all) or any aircraft on the camera ray
  //      out to 24 m. The mega-tower lobby IS a parking deck (deckCars): [E]
  //      at its lift got you into a parked car instead.
  //   2. css/campaign.css hides #interact with !important during a campaign
  //      (the Gang Life opening), so on a keyboard the lift had no visible
  //      prompt at all.
  //   3. the card competed on score with every ped, door and counter nearby.
  // Now the verb is pinned over the button itself (systems/interactions.js
  // prisonPrompt, bound to its key in the capture phase, so no other [E]
  // listener fires on the same press) and on touch the same pill is the tap.
  // One control per verb: the registry zone is deleted.
  // IN THE CAR the floor buttons are the one lift panel (systems/liftpanel.js,
  // shared with the island towers): every landing, any of them in one input.
  const LiftCore = CBZ.liftCore;
  function rideTime(el, from, to) {
    const d = Math.abs(el.stops[to].no - el.stops[from].no);
    return Math.max(3.0, Math.min(6.0, 2.0 + d * 0.18));
  }
  function comeTime(el, from, to) {
    const d = Math.abs(el.stops[to].no - el.stops[from].no);
    return Math.max(0.8, Math.min(1.8, 0.6 + d * 0.03));
  }
  // ACCEL/DECEL weight envelope: 0 at the ends, ~1 at cruise, with a quick
  // ease-in and a longer ease-out so the cab feels like it leans into the climb
  // then settles. Drives the shake magnitude so the camera bobs with momentum.
  function rideEnvelope(p) {
    const aIn = 0.22, aOut = 0.30;          // ramp-up / ramp-down fractions of the ride
    if (p < aIn) { const x = p / aIn; return x * x * (3 - 2 * x); }            // smoothstep in
    if (p > 1 - aOut) { const x = (1 - p) / aOut; return x * x * (3 - 2 * x); } // smoothstep out
    return 1;
  }

  // the call buttons + hall lanterns: lit from the press until the doors shut
  function setLit(el, on) {
    if (el.btnIM) el.btnIM.material = on ? BTN_LIT() : BTN_IDLE();
    if (el.lampIM) el.lampIM.material = on ? LAMP_LIT() : LAMP_IDLE();
    for (const s of el.stops) {
      if (s.btn && !s.btnIn) s.btn.material = on ? (s.btnLit || BTN_LIT()) : (s.btnIdle || BTN_IDLE());
      if (s.lamp && !s.lampIn) s.lamp.material = on ? LAMP_LIT() : LAMP_IDLE();
    }
  }

  // The sound follows the same target transition that moves the two visible
  // leafs. No panel state, teleport or elevator UI is allowed to impersonate a
  // door; callers opt into audio only while the player is at/in this cab.
  function setDoorTarget(r, open, audible) {
    const target = open ? 1 : 0;
    if (r.target === target) return false;
    r.target = target;
    if (audible && CBZ.sfx) CBZ.sfx(open ? "door_open" : "door_close");
    return true;
  }
  // is the player on this landing's floor (feet from just under the sill to
  // head height over it)?
  function onLevel(s, P) { const dy = P.pos.y - s.base; return dy > -0.6 && dy < 2.2; }
  // is the player INSIDE the cab room at stop i?
  function insideCab(el, i, P) {
    const s = el.stops[i];
    if (!P || !s || !onLevel(s, P)) return false;
    const L = s.loc(P.pos.x, P.pos.z);
    return L.dep > 0.18 && L.dep < s.door - 0.15 && Math.abs(L.lat) < s.half;
  }
  // is the player standing IN the doorway (the leaf line) at stop i? Doors
  // wait. EXCLUDES the cab interior: a rider near the front of the cab is a
  // RIDER, not an obstruction (otherwise the doors could never close on them).
  function inDoorway(el, i, P) {
    const s = el.stops[i];
    if (!P || !s || !onLevel(s, P)) return false;
    if (insideCab(el, i, P)) return false;
    const L = s.loc(P.pos.x, P.pos.z);
    return Math.abs(L.lat) < 0.95 && L.dep > s.door - 0.45 && L.dep < s.door + 0.55;
  }
  function nearStop(s, P) {
    return !!(P && Math.abs(P.pos.y - s.base) < 4 && Math.hypot(P.pos.x - s.pad.x, P.pos.z - s.pad.z) < 10);
  }

  // hard snap a rig shut (mode exit / mid-ride abort): leaves home, collider solid
  function closeNow(r) {
    r.open = 0; r.target = 0; r.autoClose = null; r.autoCloseAudible = false;
    for (const L of r.leaves) { L.m.position.x = L.baseX; L.m.position.z = L.baseZ; leafSync(L); }
    gateDoor(r);
  }

  // the nearest call pad the player stands at (on that landing's floor, out
  // of the cab), or null
  function padNear(P) {
    if (!P) return null;
    let best = null;
    for (const el of elevators) {
      if (el._down) continue;
      for (let i = 0; i < el.stops.length; i++) {
        const s = el.stops[i];
        if (Math.abs(P.pos.y - s.base) > 1.6) continue;
        const d = Math.hypot(P.pos.x - s.pad.x, P.pos.z - s.pad.z);
        if (d > REACH || insideCab(el, i, P)) continue;
        if (!best || d < best.d) best = { el, i, d };
      }
    }
    return best;
  }
  // would pressing Call at stop i do anything the player can see? Hidden
  // while the doors there are already open, while a rider is leaving from
  // there, or for the beat after they shut (a mashed key cannot flap them).
  function callOffered(m, i) {
    if (m.st === "ride") return false;
    if (m.at === i && m.st === "open") return false;
    if (m.at === i && m.st === "close" && m.dest >= 0) return false;
    if (m.at === i && m.st === "idle" && m.cool > 0) return false;
    return true;
  }

  function animRig(r, dt) {
    if (r.autoClose != null) {
      r.autoClose -= dt;
      if (r.autoClose <= 0) {
        r.autoClose = null;
        setDoorTarget(r, false, !!r.autoCloseAudible);
        r.autoCloseAudible = false;
      }
    }
    // PERF: doors at rest = leaves already sit at the pose: skip the per-leaf
    // position writes (this runs per rig per frame, almost always idle).
    if (r.open === r.target) return;
    const sp = 2.4 * dt;
    if (r.open < r.target) r.open = Math.min(r.target, r.open + sp);
    else r.open = Math.max(r.target, r.open - sp);
    const tv = r.trav || 0.62;
    for (const L of r.leaves) {
      const go = (L.tv != null ? L.tv : tv) * r.open;
      L.m.position.x = L.baseX + L.sx * go;
      L.m.position.z = L.baseZ + L.sz * go;
      leafSync(L);
    }
  }

  // door leaf collider tracks the leaves: SOLID until they're ~quarter open.
  // Toggled by mutating the y-gate (parked at +1e9 = "above everyone" when
  // passable): the broadphase only indexes xz, so this never rebuilds.
  // NOTE: collide() callers that omit feetY/headY treat every y-gated box as
  // full-height, i.e. the leaf line stays solid for them even when open.
  // That's the ped gate for free: simple crowd/ped pushers never wander in.
  function gateDoor(r) {
    const c = r.col; if (!c) return;
    const want = r.open < 0.25;
    if (want === r.solid) return;
    r.solid = want;
    if (want) { c.y0 = r.cy0; c.y1 = r.cy1; }
    else { c.y0 = 1e9; c.y1 = 1e9 + 1; }
  }

  function teleport(x, y, z) {
    const P = CBZ.player;
    P.pos.set(x, y, z);
    P.vy = 0; P.grounded = true; P._fallPeak = 0;
    if (P._phys) { P._phys.air = false; P._phys.vx = P._phys.vz = P._phys.vy = 0; }
    if (CBZ.playerChar) CBZ.playerChar.group.position.copy(P.pos);
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const yawOf = (v) => Math.atan2(-v.x, -v.z);

  // THE SWAP: one frame, inside the sealed cab. Carry the player's spot in
  // the room over to the cab at the destination (clamped well inside its
  // walls), feet on that cab's OWN floor slab (the height we built, never a
  // floorAt guess, so the ride cannot resolve back to the origin floor), and
  // turn the view with the room when the two cabs face different ways.
  function swap(el, from, to, P) {
    const a = el.stops[from], b2 = el.stops[to];
    const L = a.loc(P.pos.x, P.pos.z);
    const ox0 = P.pos.x, oy0 = P.pos.y, oz0 = P.pos.z;
    const pt = b2.pt(clamp(L.lat, -0.7, 0.7), clamp(L.dep, 0.35, b2.door - 0.5));
    const ny = b2.floor + 0.04;
    teleport(pt.x, ny, pt.z);
    // Keep a shouldered duffel bag synced to the player immediately across the
    // elevator floor swap so it never lags behind on the departure storey.
    const cb = CBZ.cashBags && CBZ.cashBags.carried && CBZ.cashBags.carried();
    if (cb) { cb.x = pt.x; cb.y = ny; cb.z = pt.z; }
    let dy = 0;
    if (a.fwd && b2.fwd && CBZ.cam && typeof CBZ.cam.yaw === "number") {
      dy = yawOf(b2.fwd) - yawOf(a.fwd);
      if (Math.abs(dy) > 1e-4) CBZ.cam.yaw += dy;
    }
    if (CBZ.camTeleportDelta) CBZ.camTeleportDelta(pt.x - ox0, ny - oy0, pt.z - oz0, dy, pt.x, ny, pt.z);
  }

  // one trip leg for the machine: an empty car coming to a call (a beat,
  // scaled by distance) or the rider's ride (hum, shake, the swap halfway)
  let shakeT = 0, humT = 0;
  function travel(el, m, dt, P) {
    const riding = m.st === "ride", from = m.at, to = m.dest;
    const dur = riding ? rideTime(el, from, to) : comeTime(el, from, to);
    if (m.t <= dt + 1e-6) motorStart(el, dur);       // the machine in the headhouse, heard from outside the car
    if (!riding) return m.t >= dur;
    const p = Math.min(1, m.t / dur), env = rideEnvelope(p);
    // the shake, the cab rumble and the relocation are the RIDER's: with a
    // scripted body in the car and the player on the roof, the old
    // unconditional swap pulled the player into a car he was not in
    const aboard = !!P && (m.moved ? insideCab(el, to, P) : insideCab(el, from, P));
    if (aboard) {
      if (m.t <= dt + 1e-6 && CBZ.fitoutSoon) CBZ.fitoutSoon(el.b, el.stops[to].base);      // (the rooms up there are made while the doors are shut)
      if (m.t <= dt + 1e-6) { shakeT = 0; humT = 0; if (CBZ.shake) CBZ.shake(0.2); }
      shakeT += dt;
      if (shakeT > 0.32) { shakeT = 0; if (CBZ.shake) CBZ.shake(0.025 + 0.075 * env); }
      humT += dt;
      if (humT > (1.4 - 0.5 * env) && CBZ.sfx) { humT = 0; CBZ.sfx("rumble"); }
    }
    if (!m.moved && m.t >= dur * 0.5) {
      if (aboard) swap(el, from, to, P);
      const rd = el.rider;
      if (rd && rd.body && insideCab(el, from, rd.body)) swapBody(el, from, to, rd.body);
      m.moved = true;
    }
    // the panel's floor display counts THROUGH toward the destination
    const f0 = el.stops[from].no, f1 = el.stops[to].no;
    el.tick = { fl: Math.round(f0 + (f1 - f0) * p), up: f1 > f0 };
    return m.t >= dur;
  }

  function ioFor(el, P) {
    const rb = el.rider && el.rider.body ? el.rider.body : null;      // a scripted body using the lift (below)
    return {
      inside: (i) => insideCab(el, i, P) || (!!rb && insideCab(el, i, rb)),
      doorway: (i) => inDoorway(el, i, P) || (!!rb && inDoorway(el, i, rb)),
      doorOpen: (i) => el.stops[i].rig.open,
      door: (i, open) => {
        const s = el.stops[i], near = nearStop(s, P);
        // out of the old 10 m "at this cab" circle the doors still have a place
        if (setDoorTarget(s.rig, open, near) && !near && P && P.pos && CBZ.sfxAt) {
          CBZ.sfxAt(open ? "door_open" : "door_close", s.pad.x, s.pad.z, { y: s.base + 1.2, volume: 0.7, ghost: true, force: true });
        }
      },
      seal: (i) => gateDoor(el.stops[i].rig),
      travel: (m, dt) => travel(el, m, dt, P),
      // riding: a new floor is taken until the halfway swap (the sealed cab
      // has not "passed" anything before it)
      reach: (m, j) => !m.moved && j !== m.at,
      arrive: (i, rode) => { if (rode && CBZ.shake && P && insideCab(el, i, P)) CBZ.shake(0.25); },
      lit: (on) => setLit(el, on),
      // "blip" was the arrival and no such cue exists (an unmapped-sfx warning
      // and silence): the car's arrival is the floor chime, at the landing
      sfx: (s) => {
        if (s === "blip") { const st = el.stops[el.m.dest >= 0 ? el.m.dest : el.m.at]; if (st) liftChime(st.pad.x, st.base + 2.6, st.pad.z); return; }
        if (CBZ.sfx && nearStop(el.stops[el.m.at], P)) CBZ.sfx(s);
      },
    };
  }

  // ---- THE LIFT'S OWN VOICE ------------------------------------------------
  // A lift you are not standing at was silent: every cue was gated on "the
  // player is within 10 m of this cab", and the arrival cue did not exist. A
  // lift is something you HEAR working from the next room, the corridor, the
  // roof: the traction machine in the headhouse over the shaft, and the
  // chime when a car lands. Both are synthesized into the sfx bus and placed:
  // level falls with distance, and a storey of concrete between you and it
  // takes the top off (a low-pass), so "below me" and "on this floor" differ.
  function ear() { const P = CBZ.player; return P && P.pos ? P.pos : (CBZ.camera ? CBZ.camera.position : null); }
  function voiceAt(x, y, z, ref) {
    const e = ear(); if (!e) return null;
    const dy = y - ((e.y || 0) + 1.6);
    const d = Math.hypot(x - e.x, dy, z - e.z);
    const level = 1 / (1 + (d / (ref || 7)) * (d / (ref || 7)));
    return { d: d, level: level, cut: Math.abs(dy) > 2.4 ? Math.max(380, 2400 - Math.abs(dy) * 110) : 6000 };
  }
  function liftChime(x, y, z) {
    const ctx = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioSfxBus && CBZ.audioSfxBus();
    const v = voiceAt(x, y, z, 9);
    if (!ctx || !bus || !v || v.level < 0.012) return;
    const t = ctx.currentTime;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = v.cut;
    lp.connect(bus);
    // one struck bar: a fundamental and two inharmonic partials, a long tail
    const part = [[1174.7, 0.11, 1.5], [2349.3, 0.035, 0.7], [3165, 0.018, 0.4]];
    for (let i = 0; i < part.length; i++) {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = part[i][0];
      const gn = ctx.createGain();
      gn.gain.setValueAtTime(0, t);
      gn.gain.linearRampToValueAtTime(part[i][1] * v.level, t + 0.006);
      gn.gain.exponentialRampToValueAtTime(0.0001, t + part[i][2]);
      o.connect(gn); gn.connect(lp);
      o.start(t); o.stop(t + part[i][2] + 0.05);
    }
  }
  CBZ.cityLiftChime = liftChime;
  // the machine: a hum under a faint gear whine, for as long as the car moves
  let motor = null;
  function motorStop() {
    const mv = motor; motor = null;
    if (!mv) return;
    try {
      const t = mv.ctx.currentTime;
      mv.out.gain.cancelScheduledValues(t); mv.out.gain.setTargetAtTime(0.0001, t, 0.12);
      for (let i = 0; i < mv.osc.length; i++) mv.osc[i].stop(t + 0.6);
    } catch (e) {}
  }
  function motorStart(el, dur) {
    const ctx = CBZ.getAudioCtx && CBZ.getAudioCtx(), bus = CBZ.audioSfxBus && CBZ.audioSfxBus();
    const top = el.stops[el.stops.length - 1], P = CBZ.player;
    if (!ctx || !bus || !top) return;
    // in the car you hear the car (the rumble cue above), not the headhouse
    if (P && (insideCab(el, el.m.at, P) || (el.m.dest >= 0 && insideCab(el, el.m.dest, P)))) return;
    const v = voiceAt(top.pad.x, top.base + 2.6, top.pad.z, 11);
    if (!v || v.level < 0.01) return;
    motorStop();
    const t = ctx.currentTime;
    const out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t);
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = Math.min(v.cut, 1400);
    lp.connect(out); out.connect(bus);
    const osc = [];
    const voice = function (type, f0, f1, g) {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f0 * 0.6, t);
      o.frequency.linearRampToValueAtTime(f0, t + Math.min(0.5, dur * 0.3));
      o.frequency.linearRampToValueAtTime(f1, t + dur);
      const gn = ctx.createGain(); gn.gain.value = g;
      o.connect(gn); gn.connect(lp); o.start(t); osc.push(o);
    };
    voice("sawtooth", 49, 46, 0.5);
    voice("triangle", 98, 92, 0.3);
    voice("sine", 412, 398, 0.07);                    // the gear whine
    motor = { ctx: ctx, out: out, lp: lp, osc: osc, el: el, x: top.pad.x, y: top.base + 2.6, z: top.pad.z, end: t + dur };
    out.gain.linearRampToValueAtTime(0.16 * v.level, t + 0.18);
  }
  function motorTick() {
    const mv = motor; if (!mv) return;
    const t = mv.ctx.currentTime;
    if (t >= mv.end || g.mode !== "city") { motorStop(); return; }
    const v = voiceAt(mv.x, mv.y, mv.z, 11);
    if (!v) return;
    try {
      mv.out.gain.setTargetAtTime(Math.max(0.0001, 0.16 * v.level), t, 0.15);
      mv.lp.frequency.setTargetAtTime(Math.min(v.cut, 1400), t, 0.2);
    } catch (e) {}
  }

  // ======================================================================
  //  SOMEBODY ELSE RIDES IT — CBZ.cityLiftSend(lot, body, to)
  //
  //  The header of this file says "cops and peds have no shaft". That made
  //  every roof in the city a place nobody could follow you to: the stair
  //  cores stop a storey under a crowned roof, and the lift was the player's
  //  alone. A scripted body now rides the SAME machine the player does: he
  //  presses Call at his landing (the car comes if it is elsewhere, the doors
  //  open), walks in, presses a floor, the doors shut, the car runs, the
  //  doors open at the far end and he walks out onto that landing. Nothing
  //  about the trip is special to him: the same LiftCore states, the same
  //  doors and collider, the same mid-ride relocation inside the sealed car.
  //
  //    const ride = CBZ.cityLiftSend(lot, ped, to)     to: stop index, or
  //                                                    "roof" / "ground"
  //    ride.phase   call | board | shut | ride | exit | done | fail
  //    ride.done    true once he stands on the far landing (or it failed)
  //    ride.cancel()
  //  The body must be a city ped standing within a few metres of the lift's
  //  landing on his own level. While he is in the car this file owns his feet
  //  (ped._boardOwn: the crowd brain and mover skip him) and gives him back
  //  on the far landing. One rider per lift; a second request fails.
  // ======================================================================
  function swapBody(el, from, to, B) {
    const a = el.stops[from], b2 = el.stops[to];
    const L = a.loc(B.pos.x, B.pos.z);
    const pt = b2.pt(clamp(L.lat, -0.7, 0.7), clamp(L.dep, 0.35, b2.door - 0.5));
    B.pos.set(pt.x, b2.floor + 0.02, pt.z);
    if (B.target && B.target.set) B.target.set(pt.x, 0, pt.z);
    if (a.fwd && b2.fwd && B.group) B.group.rotation.y += Math.atan2(b2.fwd.x, b2.fwd.z) - Math.atan2(a.fwd.x, a.fwd.z);
    // (occupy.js's floor sweep must not pull him back to the storey he left)
    if (B._occupyY != null) B._occupyY = 0;
  }
  function stopOfBody(el, B) {
    let best = -1, bd = 1.6;
    for (let i = 0; i < el.stops.length; i++) { const dy = Math.abs(B.pos.y - el.stops[i].base); if (dy < bd) { bd = dy; best = i; } }
    return best;
  }
  function riderWalk(B, x, z, y, dt, speed) {
    const dx = x - B.pos.x, dz = z - B.pos.z, d = Math.hypot(dx, dz);
    const stepLen = Math.min(d, speed * dt);
    if (d > 1e-4) {
      B.pos.x += dx / d * stepLen; B.pos.z += dz / d * stepLen;
      if (B.group) {
        const want = Math.atan2(dx, dz);
        let dy = want - B.group.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        B.group.rotation.y += dy * Math.min(1, dt * 12);
      }
    }
    B.pos.y = y;
    B.speed = d > 0.05 ? speed : 0;
    if (CBZ.animChar && B.char) CBZ.animChar(B.char, d > 0.05 ? speed : 0, dt);
    return d - stepLen;
  }
  // the landing's own walk height outside the car (the lobby floor, the roof deck)
  function landY(x, z, st) {
    const gy = CBZ.groundAt ? CBZ.groundAt(x, z, st.base + 0.6) : st.base;
    return Math.abs(gy - st.base) < 0.7 ? gy : st.base;
  }
  function riderEnd(el, why) {
    const rd = el.rider; if (!rd) return;
    el.rider = null;
    rd.done = true; rd.phase = why || "done";
    const B = rd.body;
    if (B) {
      B._boardOwn = rd.hadOwn || false;
      if (B.target && B.target.set) B.target.set(B.pos.x, 0, B.pos.z);
      if (CBZ.moves && CBZ.moves.reset && CBZ.moves.motor) { try { CBZ.moves.reset(CBZ.moves.motor(B), B.pos); } catch (e) {} }
    }
  }
  function riderTick(el, dt, P) {
    const rd = el.rider; if (!rd) return;
    const B = rd.body, m = el.m;
    if (!B || B.dead || !B.pos || (B.ko || 0) > 0) { riderEnd(el, "fail"); return; }
    rd.t += dt;
    const io = ioFor(el, P);
    const from = el.stops[rd.from], dest = el.stops[rd.to];
    const hurry = rd.speed || 3.4;
    if (rd.phase === "call") {
      // at the landing, a finger on the button: the car comes, the doors open
      if (riderWalk(B, from.pad.x, from.pad.z, landY(from.pad.x, from.pad.z, from), dt, hurry) > 0.25) { if (rd.t > 9) riderEnd(el, "fail"); return; }
      if (m.st === "open" && m.at === rd.from) { if (from.rig.open > 0.72) { rd.phase = "board"; rd.t = 0; } return; }
      rd.callT = (rd.callT || 0) - dt;
      if (rd.callT <= 0) { rd.callT = 0.5; LiftCore.call(m, rd.from, io); }
      if (rd.t > 14) riderEnd(el, "fail");            // somebody is holding the car: he finds another way
      return;
    }
    if (rd.phase === "board") {
      const pt = from.pt(0, from.door * 0.42);
      const left = riderWalk(B, pt.x, pt.z, from.floor + 0.02, dt, hurry);
      if (m.st !== "open" || m.at !== rd.from) { if (!insideCab(el, rd.from, B)) { rd.phase = "call"; rd.t = 0; } return; }
      if (left < 0.12 && insideCab(el, rd.from, B)) {
        if (LiftCore.go(m, rd.to, io)) { rd.phase = "shut"; rd.t = 0; }
        else if (rd.t > 6) riderEnd(el, "fail");
      }
      return;
    }
    if (rd.phase === "shut" || rd.phase === "ride") {
      // he stands in the car and turns to the doors
      const at = m.st === "ride" && m.moved ? dest : (m.st === "open" && m.at === rd.to ? dest : from);
      const face = at.pt(0, at.door + 1.2);
      if (B.group) {
        const want = Math.atan2(face.x - B.pos.x, face.z - B.pos.z);
        let dy = want - B.group.rotation.y; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        B.group.rotation.y += dy * Math.min(1, dt * 6);
      }
      B.speed = 0;
      if (CBZ.animChar && B.char) CBZ.animChar(B.char, 0, dt);
      if (m.st === "ride") rd.phase = "ride";
      if (m.st === "open" && m.at === rd.to) { rd.phase = "exit"; rd.t = 0; return; }
      // the trip was cancelled under him (someone in the doorway, a re-call)
      if (m.st === "open" && m.at === rd.from && rd.t > 1.2) { if (!LiftCore.go(m, rd.to, io) && rd.t > 8) riderEnd(el, "fail"); return; }
      if (m.st === "idle" && rd.t > 1.5) { LiftCore.rescue(m, stopOfBody(el, B) >= 0 ? stopOfBody(el, B) : rd.from, io); }
      if (rd.t > 30) riderEnd(el, "fail");
      return;
    }
    if (rd.phase === "exit") {
      if (dest.rig.open < 0.6) { if (CBZ.animChar && B.char) CBZ.animChar(B.char, 0, dt); if (rd.t > 6) riderEnd(el, "fail"); return; }
      const out = dest.pt(0, dest.door + 1.25);
      const inCar = insideCab(el, rd.to, B);
      if (riderWalk(B, out.x, out.z, inCar ? dest.floor + 0.02 : landY(B.pos.x, B.pos.z, dest), dt, hurry) < 0.15) riderEnd(el, "done");
    }
  }
  CBZ.cityLiftSend = function (lot, body, to, opts) {
    const b = lot && (lot.building || lot);
    let el = null;
    for (const e of elevators) if (e.b === b || e.lot === lot || (b && e.b && e.b.group === b.group)) { el = e; break; }
    if (!el || !body || !body.pos || el.rider) return null;
    const from = stopOfBody(el, body);
    if (to === "roof") { if (!el.hasRoofStop) return null; to = el.stops.length - 1; } else if (to === "ground") to = 0;
    to = to | 0;
    if (from < 0 || to < 0 || to >= el.stops.length || to === from) return null;
    const s = el.stops[from];
    if (Math.hypot(body.pos.x - s.pad.x, body.pos.z - s.pad.z) > 8) return null;
    const rd = { body: body, from: from, to: to, phase: "call", t: 0, done: false, speed: opts && opts.speed, hadOwn: !!body._boardOwn,
      cancel: function () { if (el.rider === rd) riderEnd(el, "fail"); } };
    body._boardOwn = true;                           // the crowd brain and mover leave him to this file
    body.path = null; body.moveOrder = null;
    el.rider = rd;
    return rd;
  };
  // where a body walks to before it asks for the lift, and where it steps off
  CBZ.cityLiftLanding = function (lot, which) {
    const b = lot && (lot.building || lot);
    for (const e of elevators) {
      if (e.b !== b && e.lot !== lot && !(b && e.b && e.b.group === b.group)) continue;
      if (which === "roof" && !e.hasRoofStop) return null;
      const i = which === "roof" ? e.stops.length - 1 : (which | 0);
      const s = e.stops[i]; if (!s) return null;
      const o = s.pt(0, s.door + 1.25);
      return { x: s.pad.x, y: s.base, z: s.pad.z, out: { x: o.x, z: o.z }, at: e.m.at, st: e.m.st, stops: e.stops.length };
    }
    return null;
  };

  // ---- the controls: Call pinned over the button; the car's panel inside --
  // Armed every frame from the update below; the pill (tap) and the bound key
  // both land in the named functions (a pill must name a CBZ function).
  let callArm = null, carArm = null;
  /* A BUTTON IS PRESSED BY A FINGER (systems/verbs_pickup.js CBZ.verbs.touch
     "press"): the index pad goes onto the button's own face, pressing along
     its normal. A landing that published no normal (an older record) is
     pressed facing the player. */
  function liftPress(face, at, n, P, key) {
    const V = CBZ.verbs;
    const pt = face || at;
    if (!V || !V.touch || !pt || !P || !P.pos) return;
    let nx = n ? n.x : P.pos.x - pt.x, nz = n ? n.z : P.pos.z - pt.z;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    try { V.touch(P, { point: pt, normal: { x: nx, y: 0, z: nz }, kind: "press", key: key, again: true }); } catch (e) {}
  }
  CBZ.cityLiftCall = function () {
    const a = callArm, P = CBZ.player;
    if (!a || !P || P.dead || P.driving) return false;
    const st = a.el.stops[a.i];
    if (st) liftPress(st.btnFace, st.btnAt, st.btnN || st.fwd, P, "lift-call");
    return LiftCore.call(a.el.m, a.i, ioFor(a.el, P));
  };
  // the car's floor button j (the panel's pick; also a scripted ride)
  CBZ.cityLiftGoTo = function (j) {
    const el = carArm, P = CBZ.player;
    if (!el || !P || P.dead || P.driving) return false;
    const here = el.stops[el.m.at];
    if (el.m.st !== "ride" && here) liftPress(here.panelFace, here.panelAt, here.panelN, P, "lift-go");
    return LiftCore.go(el.m, j, ioFor(el, P));
  };
  // what the panel prints: G, the floor number, R; the building's own word
  // for a landing (Penthouse, or YOUR APT on the storey of a flat you own)
  function panelStops(el) {
    const b = el.b, lot = el.lot;
    const lb = (lot && lot.building) || b;
    const h = (lb && lb.home) || (b && b.home) || null;
    const fl = (lb && lb._flat) || (b && b._flat) || null;
    const hu = (lb && lb._homeUnit) || (b && b._homeUnit) || null;
    const owns = !!(h && (h.owned || (lot && CBZ.cityOwnsLot && CBZ.cityOwnsLot(lot)) ||
      (CBZ.cityHomeLives && lot && CBZ.cityHomeLives(lot)) || (CBZ.game && CBZ.game.cityHome && CBZ.game.cityHome.lot === lot)));
    const homeY = h ? (h.loftY != null ? h.loftY : h.floorY) : null;
    const unitLbl = (fl && fl.unit && fl.unit.label) || (hu && hu.label) || (h && h.unitLabel) || "";
    const unitShort = unitLbl ? unitLbl.replace(/^Unit\s+/i, "") : "";
    const sig = (owns ? "1" : "0") + "|" + (homeY != null ? Math.round(homeY * 10) : "") + "|" + unitShort;
    if (el.panelStops && el._panelSig === sig) return el.panelStops;
    el._panelSig = sig;
    return (el.panelStops = el.stops.map(function (s, i) {
      const isHomeStop = homeY != null && !s.roof && i > 0 && Math.abs(s.base - homeY) < 1.2;
      let named = s.name && !/^(ground|roof|floor \d+)$/i.test(s.name) ? s.name : "";
      if (isHomeStop) {
        if (owns) named = unitShort ? ("YOUR APT · " + unitShort) : ("YOUR APT" + (h.name ? " · " + h.name : ""));
        else if (h.listed && h.name && !named) named = h.name;
      }
      if (i === 0) return { label: "G", name: "", num: 0, roof: false, home: false };
      if (s.roof) return { label: "R", name: "", num: s.no, roof: true, home: false };
      return { label: String(s.no), name: named, num: s.no, roof: false, home: !!(isHomeStop && owns) };
    }));
  }
  function floorLabel(el, n) {
    if (n <= 0) return "G";
    const top = el.stops[el.stops.length - 1];
    return top.roof && n >= top.no ? "R" : String(n);
  }
  const pickFloor = (j) => CBZ.cityLiftGoTo(j);
  function carPanel(el) {
    const m = el.m, riding = m.st === "ride";
    const tk = riding ? el.tick : null;
    const spec = el.panelSpec || (el.panelSpec = { stops: null, pick: pickFloor, reach: (j) => !el.m.moved && j !== el.m.at });
    spec.stops = panelStops(el);
    spec.at = m.at;
    spec.dest = m.dest;
    spec.riding = riding;
    spec.up = tk ? tk.up : false;
    spec.display = tk ? floorLabel(el, tk.fl) : null;
    const here = el.stops[m.at];
    spec.at3 = here && here.panelAt;
    CBZ.liftPanel.show("city:" + elevators.indexOf(el), spec);
  }
  function armControls(P) {
    callArm = null; carArm = null;
    if (!P || P.dead || P.driving || CBZ.cityMenuOpen) return;
    if (CBZ.liftPanel) {
      for (const el of elevators) {
        const m = el.m;
        const aboard = m.st === "ride" ? (insideCab(el, m.at, P) || insideCab(el, m.dest, P))
          : (m.st === "open" || m.st === "idle" || m.st === "close") && insideCab(el, m.at, P);
        if (!aboard) continue;
        carArm = el;
        carPanel(el);
        return;
      }
    }
    if (!CBZ.prisonPrompt) return;
    const near = padNear(P);
    if (near && callOffered(near.el.m, near.i)) {
      callArm = near;
      CBZ.prisonPrompt("lift-call", "@cityLiftCall", "Call",
        { at: near.el.stops[near.i].btnAt, key: "e", bind: true, d2: Math.min(near.d * near.d, 0.3), city: true });
    }
  }
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "lift-call", act: "@cityLiftCall", was: "CALL THE LIFT card (zone-lift), hidden in campaigns and beaten to [E] by the ride router", now: "Call, over the call button" }
  );

  function liftsSeen(P) {
    _liftVisT = 0.25;
    const px = P.pos.x, pz = P.pos.z;
    const flying = CBZ.aloft(45);
    for (let ei = 0; ei < elevators.length; ei++) {
      const el = elevators[ei], lm = el._liftMeshes, b = el.b;
      // (does its house still stand: asked here, four times a second, for the loops below
      // as well, which asked it of every lift three times a step)
      el._down = !!(b && CBZ.isBuildingDown && CBZ.isBuildingDown(el.lot, b));
      if (!lm || !b) continue;
      if (el._down) {
        if (el._liftVis !== false) {
          el._liftVis = false;
          for (let k = 0; k < lm.length; k++) if (lm[k]) lm[k].visible = false;
        }
        continue;
      }
      let want = false;
      if (!flying) {
        if ((el.m && el.m.st !== "idle") || el.rider) want = true;
        else {
          const dx = Math.max(0, Math.abs(px - b.ox) - (b.w || 20) * 0.5);
          const dz = Math.max(0, Math.abs(pz - b.oz) - (b.d || 20) * 0.5);
          const R = CBZ.roomVeil ? CBZ.roomVeil.far : 40; want = (dx * dx + dz * dz) < R * R;      // (behind the painted window: city/interiorlight.js)
        }
      }
      if (want !== el._liftVis) {
        el._liftVis = want;
        for (let k = 0; k < lm.length; k++) if (lm[k]) lm[k].visible = want;
        penthouseShut(b, !want);
      }
    }
  }
  let _liftVisT = 0;
  (CBZ.atCut = CBZ.atCut || []).push(function () { if (built && CBZ.player && CBZ.player.pos) liftsSeen(CBZ.player); });
  CBZ.onUpdate(36.6, function (dt) {
    if (g.mode !== "city") {
      // mode exit mid-cycle: if the player was sealed in a ride, put them
      // back on the ground apron (a known-safe spot) before the city sleeps.
      // Guarded so other modes pay one compare per lift, not a door reset.
      for (const el of elevators) {
        const m = el.m;
        let busy = m.st !== "idle";
        for (const s of el.stops) if (s.rig.open || s.rig.target) busy = true;
        if (!busy) continue;
        if (m.st === "ride" && CBZ.player) teleport(el.stops[0].pad.x, el.stops[0].floor - 0.02, el.stops[0].pad.z);
        m.st = "idle"; m.dest = -1; m.queued = -1; m.t = 0; m.at = 0; m.cool = 0;
        setLit(el, false);
        for (const s of el.stops) closeNow(s.rig);
      }
      return;
    }
    if (!built) { const A = CBZ.city && CBZ.city.arena; if (A && A.lots) buildAll(A); if (!built) return; }

    const P = CBZ.player;
    // Proximity visibility gate for indoor elevator shafts/alcoves/doors:
    // the rooftop masonry penthouse (roofHouses) stays visible on the skyline,
    // while indoor cab rooms & buttons hide past 42 m outside the building edge.
    if (P && P.pos && (_liftVisT -= dt) <= 0) liftsSeen(P);
    // door animation + collider gate (cheap: only moves while a target differs)
    for (const el of elevators) {
      if (el._down) continue;
      for (const s of el.stops) { animRig(s.rig, dt); gateDoor(s.rig); }
    }

    motorTick();
    for (const el of elevators) {
      if (el._down) continue;
      const m = el.m;
      if (el._liftVis !== false) readout(el);
      if (el.rider) riderTick(el, dt, P);
      if (m.st === "idle") {
        if (m.cool > 0) m.cool = Math.max(0, m.cool - dt);
        // RESCUE: a player standing inside a sealed idle cab gets its doors
        // opened: no path may ever leave someone entombed.
        if (P && !P.dead) {
          for (let i = 0; i < el.stops.length; i++) {
            if (el.stops[i].rig.open < 0.1 && insideCab(el, i, P)) { LiftCore.rescue(m, i, ioFor(el, P)); break; }
          }
        }
        continue;
      }
      // player gone (died / got in a car): the doors open where they are,
      // close themselves shortly after, and the car goes back to idle, so
      // nobody's corpse is sealed in a box. (Not while somebody else is
      // using the lift: it is his trip.)
      if ((!P || P.dead || P.driving) && !el.rider) {
        const where = m.st === "ride" && m.moved ? m.dest : m.at;
        const r = el.stops[where].rig;
        setDoorTarget(r, true, false); r.autoClose = 2.0; r.autoCloseAudible = false;
        m.at = where; m.queued = -1;
        LiftCore.settleIdle(m, ioFor(el, P), LiftCore.CALL_COOL);
        continue;
      }
      LiftCore.step(m, dt, ioFor(el, P));
    }
    armControls(P);
  });

  // ======================================================================
  //  THE INTERIOR STAIR CORE — CBZ.cityStairCore(lot, opts)
  //
  //  The one way up a city building on foot. Every multi-storey shell
  //  reserves a core at birth (buildings.js CBZ.cityStairPlan: a back corner,
  //  flush to the far wall and one side wall, its door facing the room); this
  //  builds it — the first time somebody walks up to the building (the scan
  //  at the bottom of this section), or when occupy/gang/govcomplex ask.
  //
  //  THE RIG, per storey k (tops[k] -> tops[k+1]):
  //    the arrival strip inside the door (flat, both lanes)
  //    flight A up lane A, away from the door, to the half landing
  //    the half landing across the far end (flat, both lanes)
  //    flight B up lane B, back toward the door, onto the next strip.
  //  The walk surface of each flight is CBZ.stairs.flight (one ramp record,
  //  flat overlap into both landings, owner = the building so demolition /
  //  removeOwner take it). Landings are flat platforms that meet the flights'
  //  overlap. Between the lanes a stepped rail collider, banded to the
  //  flights, keeps a body on its own flight (the other lane runs up to a
  //  storey above or below it). The highest level the stair reaches gets a
  //  guard across the open well.
  //
  //  HEADROOM (FH 3.2, slab 0.2): every walk surface in the core has the one
  //  above it a full storey higher (lane A over lane A, strip over strip,
  //  half landing over half landing), i.e. 3.0 m clear. The two places that
  //  break that rule are handled: the ground floor under flight B (nothing
  //  below lane B there — a closet collider stops a body walking under the
  //  low end), and the top: the stair either stops a storey short under the
  //  intact roof, or the roof is carved over the core and a stair BULKHEAD
  //  (walls + a lid 2.7 m over the roof) stands over it with a door out.
  //
  //  AI: one CBZ.stairs link per storey, from just outside the stair door on
  //  floor k to just outside it on floor k+1, through the door, up both
  //  flights and out again. CBZ.stairs.route chains them; rec.route(k0, k1)
  //  is exactly those paths concatenated (the same objects), so the two agree.
  // ======================================================================
  const CORE_RISE = 0.185;     // target riser
  const CORE_LD = 1.3;         // landing depth at each end of a flight
  const CORE_SEAM = 0.02;      // the rail's slot between the lanes
  const CORE_DOORHALF = 0.9, CORE_DOORH = 2.15;
  // (for whoever finishes the room round a core: half its wall, its doorway. Left bare it is plain plaster)
  CBZ.STAIR_CORE = { t: 0.09, doorHalf: CORE_DOORHALF, doorH: CORE_DOORH };
  const CORE_BULK_H = 2.7;     // stair bulkhead: clear height over the roof
  const ROOF_DOORHALF = 0.5;   // the roof door: one 1.0 m leaf
  const COREC = { tread: 0x8b929b, riser: 0x5d646d, soffit: 0x7a818a, land: 0xb8b5ad, rail: RAILC, lamp: 0xeef2ff };

  function coreOf(b) {
    if (!b) return null;
    const g = b.group && b.group.userData;
    return b._stairCore || (g && g.stairCore) || (g && g.bld && g.bld._stairCore) || null;
  }

  // remove every collider / raised walk top of building b lying within the
  // core rect (building-local `hole`, 0.3 m slack); returns how many went
  function clearCore(b, hole, groundTop) {
    const x0 = b.ox + hole.x0 - 0.3, x1 = b.ox + hole.x1 + 0.3, z0 = b.oz + hole.z0 - 0.3, z1 = b.oz + hole.z1 + 0.3;
    // THE OUTER WALL IS NOT IN THE CORE'S WAY. The slack reaches 0.3 m past the core's edge, and a core
    // stands against the outer wall: the window panes in that wall lay inside it, lost their colliders and
    // stayed drawn. From a half landing, its floor above the sill, one walked through the glass and fell
    // out of the house, and no shot broke that window.
    const wt = (b.wt || 0.4) + 0.02, ex0 = b.ox - b.w / 2 + wt, ex1 = b.ox + b.w / 2 - wt, ez0 = b.oz - b.d / 2 + wt, ez1 = b.oz + b.d / 2 - wt;
    const inside = (r) => r.minX >= x0 && r.maxX <= x1 && r.minZ >= z0 && r.maxZ <= z1
      && !(r.maxX <= ex0 || r.minX >= ex1 || r.maxZ <= ez0 || r.minZ >= ez1);
    let n = 0;
    const hide = (m) => {
      if (!m || !m.isMesh) return;
      if (!(CBZ.batchWallHide && CBZ.batchWallHide(m))) m.visible = false;
      for (const L of [CBZ.losBlockers, b.losMeshes]) { const i = L ? L.indexOf(m) : -1; if (i >= 0) L.splice(i, 1); }
    };
    for (const c of (b.colliders || []).slice()) {
      if (!inside(c)) continue;
      CBZ.colliderRemove(c); { const i = b.colliders.indexOf(c); if (i >= 0) b.colliders.splice(i, 1); }
      hide(c.ref); n++;
    }
    // ...and what a fit-out registered only in the city's list (the
    // flagship's executive suite stood 0.6 m pieces on its flights)
    const yTop = (b.h || 0) + 0.5;
    for (let i = CBZ.colliders.length - 1; i >= 0; i--) {
      const c = CBZ.colliders[i];
      if (!inside(c) || c.y0 == null || c.y0 < groundTop + 0.3 || c.y0 > yTop) continue;
      CBZ.colliderRemove(c, i);
      hide(c.ref); n++;
    }
    for (const p of (b.platforms || []).slice()) {
      if (!inside(p) || p.ramp || p.stair || !(p.top > groundTop + 0.05)) continue;
      for (const L of [CBZ.platforms, b.platforms]) { const i = L.indexOf(p); if (i >= 0) L.splice(i, 1); }
      hide(p.ref); n++;
    }
    if (n && CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    return n;
  }

  // THE ROOF STOP OPENS ONTO THE ROOF. Every crown piece a facade stood on
  // the roof is solid (city/buildings.js tags those colliders `crown`); one
  // standing where the roof cab and the apron in front of its doors go is
  // cut back round that rect (building-local `r`, the roof at y), so a rider
  // steps out onto the roof instead of into a wall.
  function openCrown(b, r, y) {
    const x0 = b.ox + r.x0, x1 = b.ox + r.x1, z0 = b.oz + r.z0, z1 = b.oz + r.z1;
    let n = 0;
    for (const c of (b.colliders || []).slice()) {
      if (!c.crown || c.maxX <= x0 || c.minX >= x1 || c.maxZ <= z0 || c.minZ >= z1) continue;
      if (c.y0 != null && (c.y0 > y + 2.6 || c.y1 < y + 0.1)) continue;
      const parts = [], mx0 = Math.max(c.minX, x0), mx1 = Math.min(c.maxX, x1);
      if (c.minX < x0) parts.push({ minX: c.minX, maxX: x0, minZ: c.minZ, maxZ: c.maxZ });
      if (c.maxX > x1) parts.push({ minX: x1, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ });
      if (c.minZ < z0) parts.push({ minX: mx0, maxX: mx1, minZ: c.minZ, maxZ: z0 });
      if (c.maxZ > z1) parts.push({ minX: mx0, maxX: mx1, minZ: z1, maxZ: c.maxZ });
      CBZ.colliderRemove(c); { const i = b.colliders.indexOf(c); if (i >= 0) b.colliders.splice(i, 1); }
      for (const q of parts) {
        if (q.maxX - q.minX < 0.05 || q.maxZ - q.minZ < 0.05) continue;
        const k = Object.assign({}, c, q);
        CBZ.colliders.push(k); b.colliders.push(k);
      }
      n++;
    }
    b._crownOpened = (b._crownOpened || 0) + n;
    return n;
  }

  // the same for one lift landing: building-local rect `r`, the storey whose
  // floor is at y. Only what lies wholly inside the rect and inside that
  // storey goes (a partition that runs past it stays).
  function clearLanding(b, r, y) {
    const x0 = b.ox + r.x0 - 0.05, x1 = b.ox + r.x1 + 0.05, z0 = b.oz + r.z0 - 0.05, z1 = b.oz + r.z1 + 0.05;
    const inside = (q) => q.minX >= x0 && q.maxX <= x1 && q.minZ >= z0 && q.maxZ <= z1;
    let n = 0;
    const hide = (m) => {
      if (!m || !m.isMesh) return;
      if (!(CBZ.batchWallHide && CBZ.batchWallHide(m))) m.visible = false;
      for (const L of [CBZ.losBlockers, b.losMeshes]) { const i = L ? L.indexOf(m) : -1; if (i >= 0) L.splice(i, 1); }
    };
    for (const c of (b.colliders || []).slice()) {
      if (!inside(c) || c.y0 == null || c.y0 < y - 0.3 || c.y0 > y + 2.4) continue;
      if (c.y1 != null && c.y1 - c.y0 > 3.5) continue; // never drop full building walls
      CBZ.colliderRemove(c); { const i = b.colliders.indexOf(c); if (i >= 0) b.colliders.splice(i, 1); }
      hide(c.ref); n++;
    }
    for (const p of (b.platforms || []).slice()) {
      if (!inside(p) || p.ramp || p.stair || !(p.top > y + 0.2) || p.top > y + 2.4) continue;
      for (const L of [CBZ.platforms, b.platforms]) { const i = L.indexOf(p); if (i >= 0) L.splice(i, 1); }
      hide(p.ref); n++;
    }
    if (n && CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    return n;
  }

  /* THE STAIR HUT. Where a stair comes out on a roof it comes out in a hut:
     the core's walls carried 2.7 m over the roof. It was drawn as the core's
     own dark steel run up past the parapet with a flat grey lid on top, an
     open 1.8 m slot for a door: from every window above it a white box with
     a hole in it. A real one is built of the building's own masonry, with a
     coping round its top, its roof membrane turned up its foot, a steel door
     in a frame with a threshold, a drip canopy and a wall light over the
     door, a louvre for the stair's air and a vent stack on its roof.
     All of that stands with the house (roofHouses, below). The stair brings
     what one runs into, and the door that opens (a real street door: it
     swings for whoever comes at it, its collider pulled while it is open). */
  const HUT = { coping: 0x8b9095, deck: 0x3d4043, soffit: 0x8f9499, upstand: 0x2d3033, frame: 0x30363b,
    sill: 0x9ea3a8, louvre: 0x2a2d30, stack: 0x6d7378 };
  function stairHut(b, P, y0, cols) {
    if (CBZ.losWalls && cols.length) CBZ.losWalls(b.group, cols);
    hutBuilt(b, P, y0);
    if (!CBZ.cityDoorPanel) return;
    const dp = P.pt(P.D0 - 0.09, P.latMid);
    try {
      const dr = CBZ.cityDoorPanel(b.group, b.ox, b.oz, { x: dp.x, z: dp.z, nx: P.nx, nz: P.nz }, 2 * ROOF_DOORHALF,
        { y0: y0 + 0.03, y1: y0 + CORE_DOORH - 0.03, recess: 0.06 });
      // (the building's own door list: demolition takes it with the shell)
      if (dr) { dr.building = b; if (b.doors) b.doors.push(dr); }
    } catch (e) { console.warn("[stair hut door]", e); }
  }

  /* ---- WHAT STANDS ON A ROOF BELONGS TO THE HOUSE --------------------------
     The hut over a stair was drawn when the stair was built, fourteen metres
     from the house, and the penthouse over a lift when the lift was, at forty:
     from a roof across the street, and from the air, both came out of nothing.
     They stand as soon as the house does, near or far, and stay when it gives
     way to its far copy. Every one of a kind is a place in a pool (about 250
     bytes a house): the walls in the house's own colour and stuff, which
     core/wallskin.js draws as it draws the facade below, near and far alike;
     what is fixed to them; and the shut door, which goes when the stair hangs
     the one that opens, and while the lift's own are drawn. */
  const ROOF_CAP = 96, ROOF_MS = 1.5;
  let roofRoot = null, roofPools = [], roofUp = [], roofOf = new WeakMap(), roofT = 0;
  // the penthouse's measures in the lift's own frame: lateral, inward from the wall's inner face, over the roof
  function penthouseSize(V, wt) {
    return { LO: V.frameLat + 0.3, LI: V.side + 0.08, DB: -wt + 0.03, DF: V.gdoor + 0.04 - 0.275, DFF: V.gdoor + 0.04 + 0.275, TOP: 3.45 };
  }
  const HUT_W = 2.345, HUT_D = 5.89;      // half its width, its depth: a core of 4.4 x 5.6 m with the walls round it
  /* The shapes, each about the middle of its front at the roof's height; +z runs into the hut, or out of the penthouse's wall
     onto the roof. Lists of boxes [x0, x1, y0, y1, z0, z1, colour]. */
  const both = function (q) { return [q, [-q[1], -q[0], q[2], q[3], q[4], q[5], q[6]]]; };
  const ROOF_SHAPE = {
    hutWall: function () {
      const W = HUT_W, D = HUT_D, T = 0.19, H = CORE_BULK_H, O = ROOF_DOORHALF;      // (a foot goes 12 mm into the roof)
      return [].concat(both([W - T, W, -0.012, H, 0, D]), both([O, W - T, -0.012, H, 0, 0.18]), [[-O, O, CORE_DOORH, H, 0, 0.18], [T - W, W - T, -0.012, H, D - 0.212, D]]);
    },
    hutTrim: function () {
      const W = HUT_W, D = HUT_D, H = CORE_BULK_H, O = ROOF_DOORHALF, C = HUT;
      const L = [[0.17 - W, W - 0.17, H - 0.2, H - 0.02, 0.17, D - 0.17, C.soffit], [0.17 - W, W - 0.17, H - 0.02, H + 0.02, 0.17, D - 0.17, C.deck],      // slab, membrane
        [-W - 0.05, W + 0.05, H, H + 0.09, -0.05, 0.28, C.coping], [-W - 0.05, W + 0.05, H, H + 0.09, D - 0.28, D + 0.05, C.coping],
        [-O - 0.09, O + 0.09, CORE_DOORH - 0.02, CORE_DOORH + 0.07, -0.06, 0.02, C.frame], [-O, O, 0, 0.02, -0.12, 0.2, C.sill]];
      L.push(...both([W - 0.28, W + 0.05, H, H + 0.09, 0.28, D - 0.28, C.coping]), ...both([O - 0.01, O + 0.09, 0, CORE_DOORH - 0.02, -0.06, 0.02, C.frame]),
        ...both([O + 0.1, W, 0, 0.3, -0.025, 0, C.upstand]), ...both([W, W + 0.025, 0, 0.3, 0, D, C.upstand]),                // the membrane turned up its foot
        ...both([W, W + 0.02, 1.55, 2.2, 0.6, 1.5, C.louvre]), ...both([W, W + 0.08, 2.2, 2.25, 0.56, 1.54, C.coping]));       // the louvre for the stair's air
      for (let k = 0; k < 5; k++) L.push(...both([W, W + 0.07, 1.6 + k * 0.13, 1.63 + k * 0.13, 0.6, 1.5, C.coping]));
      // the steel hood over the door on its two brackets, the light over that
      const y = CORE_DOORH + 0.2, x = O + 0.3, P = 0x5a5f64, B = 0x4a4e52;
      L.push([-x, x, y + 0.07, y + 0.085, -0.6, 0.005, P, -0.25], [-x, x, y - 0.046, y + 0.01, -0.601, -0.589, P], [-x, x, y + 0.14, y + 0.25, -0.012, 0, B],
        ...both([x - 0.15, x - 0.124, y - 0.03, y - 0.004, -0.56, 0, B]), ...both([x - 0.15, x - 0.124, y - 0.21, y + 0.15, -0.01, 0, B]),
        [-0.075, 0.075, CORE_DOORH + 0.445, CORE_DOORH + 0.595, -0.05, 0, 0x5d6266], [-0.05, 0.05, CORE_DOORH + 0.47, CORE_DOORH + 0.57, -0.17, -0.05, 0xf7e6c2, 0, 1]);
      return L;
    },
    // (the street door's own leaf, as city/buildings.js makeDoorPanel cuts it for this opening; the pull at +x)
    hutDoor: function () {
      const w = 2 * ROOF_DOORHALF - 0.16, h = CORE_DOORH - 0.06, st = Math.min(0.15, w * 0.14), vw = w * 0.5, vh = h * 0.26, gy = h * 0.2, t = 0.05, z = 0.11, y = 0.03 + h / 2, lip = 0.038, x = w / 2 - Math.min((w - vw) / 4, 0.115);
      const q = function (x0, x1, y0, y1, d, c) { return [x0, x1, y + y0, y + y1, z - d, z + d, c]; }, LEAFC = 0x4a5560, RAILS = 0x6a7683, BAR = 0xc8ccd2;
      const L = [q(-vw / 2, vw / 2, gy + vh / 2, h / 2, t, LEAFC), q(-vw / 2, vw / 2, -h / 2, gy - vh / 2, t, LEAFC), q(-vw / 2, vw / 2, gy - vh / 2, gy + vh / 2, 0.009, 0x56656b), q(-(w - 0.11) / 2, (w - 0.11) / 2, -h * 0.44, -h * 0.28, t + 0.008, RAILS)];
      L.push(...both(q(vw / 2, w / 2, -h / 2, h / 2, t, LEAFC)), ...both(q(vw / 2 - 0.004, vw / 2 + lip, gy - vh / 2, gy + vh / 2, t + 0.017, RAILS)));
      for (const s of [-1, 1]) {
        L.push(q(-vw / 2 - lip, vw / 2 + lip, gy + s * (vh + lip) / 2 - 0.023, gy + s * (vh + lip) / 2 + 0.023, t + 0.017, RAILS));
        const at = function (x0, x1, y0, y1, a, c) { return [x0, x1, y + y0, y + y1, z + Math.min(s * a, s * c), z + Math.max(s * a, s * c), BAR]; };
        L.push(at(x - 0.0165, x + 0.0165, -0.02 - h * 0.18, -0.02 + h * 0.18, t + 0.058, t + 0.094));
        for (const j of [-1, 1]) L.push(at(x - 0.016, x + 0.016, -0.0415 + j * h * 0.144, 0.0015 + j * h * 0.144, t, t + 0.058));
      }
      return L;
    },
    penWall: function (V, wt) {
      const H = penthouseSize(V, wt), T = H.TOP, c = V.frameLat - 0.3;
      return [].concat(both([H.LI, H.LO, 0, T, H.DB, H.DF]), both([c, H.LO, 0, T, H.DF, H.DFF]),
        [[-H.LI, H.LI, 0, T, H.DB, 0.02], [-c, c, 2.4, T, H.DF, H.DFF], [-H.LO - 0.05, H.LO + 0.05, T, T + 0.16, H.DB - 0.02, H.DFF + 0.05]]);
    },
    penTrim: function (V, wt) {
      const H = penthouseSize(V, wt), T = H.TOP, LO = H.LO, F = H.DFF, D = V.dhw;
      const L = [[-LO - 0.1, LO + 0.1, T + 0.16, T + 0.22, H.DB - 0.05, F + 0.1, PH_COPING], [-LO - 0.1, LO + 0.1, T + 0.02, T + 0.16, F + 0.05, F + 0.1, PH_COPING],      // coping, its drip over the door
        [-D - 0.11, D + 0.11, 2.4, 2.5, F, F + 0.05, PH_FRAME], [-D - 0.35, D + 0.35, 2.62, 2.68, F, F + 0.55, PH_COPING]];                                          // the frame's head, the canopy
      L.push(...both([D, D + 0.11, 0, 2.4, F, F + 0.05, PH_FRAME]));
      const a = Math.max(H.DB + 0.3, 0.35), e = Math.min(H.DF - 0.3, a + 0.8);      // the louvre on one flank
      if (e - a > 0.3) {
        L.push([LO, LO + 0.02, 2.05, 2.75, a, e, PH_LOUVRE], [LO, LO + 0.07, 2.75, 2.8, a - 0.04, e + 0.04, PH_COPING]);
        for (let k = 0; k < 5; k++) L.push([LO, LO + 0.06, 2.1 + k * 0.14, 2.13 + k * 0.14, a, e, PH_COPING]);
      }
      const dl = Math.max(H.DB + 0.35, Math.min(H.DF - 0.5, (H.DB + H.DF) / 2)), lw = 0.2, x = -LO - 0.16;      // the ladder on the other, a metre past the coping
      for (const s of [-1, 1]) {
        L.push([x - 0.02, x + 0.02, 0, T + 1, dl + s * lw - 0.02, dl + s * lw + 0.02, PH_LADDER]);
        for (const y of [1.2, 2.6]) L.push([x, -LO, y, y + 0.04, dl + s * lw - 0.02, dl + s * lw + 0.02, PH_LADDER]);
      }
      for (let y = 0.6; y < T; y += 0.3) L.push([x - 0.015, x + 0.015, y, y + 0.03, dl - lw, dl + lw, PH_LADDER]);
      return L;
    },
    // (the car's own four panels, shut, in their steel: city/lift_cab.js leaf)
    penDoor: function (V) {
      const c = V.frameLat - 0.3, w = c / 2 + 0.013, L = [];
      for (const q of [[0.001, w + 0.001, V.gdoor - 0.021], [c + 0.02 - w, c + 0.02, V.gdoor + 0.021]]) L.push(...both([q[0], q[1], 0.165, 2.435, q[2] - 0.017, q[2] + 0.017, 0xa5aaae]));
      return L;
    },
  };
  function roofShape(kind, V, wt) {
    const plain = /Wall$/.test(kind), L = ROOF_SHAPE[kind](V, wt), P = [], N = [], K = [], U = [], I = [], c = new THREE.Color();
    const add = function (g, hex, x, y, z, lamp) {
      const p = g.attributes.position, n = g.attributes.normal, o = P.length / 3; c.setHex(hex == null ? 0xffffff : hex);
      for (let i = 0; i < p.count; i++) {
        P.push(x + p.getX(i), y + p.getY(i), z + p.getZ(i)); N.push(Math.round(n.getX(i) * 127), Math.round(n.getY(i) * 127), Math.round(n.getZ(i) * 127));
        if (!plain) { K.push(Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)); U.push(lamp ? 0.5 : 0.167, 0.5); }      // (wallfix.js material: that corner of its strip is lit at night)
      }
      for (let i = 0; i < g.index.count; i++) I.push(o + g.index.getX(i));
    };
    for (const q of L) {
      const g = new THREE.BoxGeometry(q[1] - q[0], q[3] - q[2], q[5] - q[4]); if (q[7]) g.rotateX(q[7]);      // (q[7]: how it slopes; q[8]: it is a lamp)
      add(g, q[6], (q[0] + q[1]) / 2, (q[2] + q[3]) / 2, (q[4] + q[5]) / 2, q[8]); g.dispose();
    }
    // the stair's smoke vent, with its rain cap
    if (kind === "hutTrim") for (const q of [[0.07, 0.62, 0.31], [0.13, 0.04, 0.66]]) { const g = new THREE.CylinderGeometry(q[0], q[0], q[1], 8); add(g, HUT.stack, 0, CORE_BULK_H + q[2], HUT_D / 2 + 0.6); g.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(N), 3, true));
    if (!plain) { g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(K), 3, true)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(U), 2)); }
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1)); g.computeBoundingSphere(); g._shared = true;
    return g;
  }
  // ---- the pools: a place that is given back is taken by the next house, and no place ever moves (buildings.js
  // hideBuildingWorldPools keeps their numbers while a house is down)
  const _rm = new THREE.Matrix4(), _rl = new THREE.Matrix4(), _rq = new THREE.Quaternion(), _rp = new THREE.Vector3(), _rs = new THREE.Vector3(), _rY = new THREE.Vector3(0, 1, 0), _rc = new THREE.Color(), _rz = new Float32Array(16);
  const roofGeo = {};
  function roofPut(kind, skin, V, wt, m, hex) {
    const shape = kind + (V ? "|" + V.half + "|" + wt : ""), key = shape + "|" + skin;
    let p = null;
    for (const q of roofPools) if (q.key === key && q.left) { p = q; break; }
    if (!p) {
      const WS = CBZ.wallSkin, mat = /Wall$/.test(kind) ? (WS ? WS.mat(0xffffff, skin) : cmat(0xffffff)) : CBZ.wallFix ? CBZ.wallFix.material() : cmat(0xffffff, { vc: true });
      const im = new THREE.InstancedMesh(roofGeo[shape] || (roofGeo[shape] = roofShape(kind, V, wt)), mat, ROOF_CAP);
      im.name = "roof-" + kind; im.receiveShadow = true; im.castShadow = /Wall$/.test(kind); im.count = 0;
      im.userData.worldSpacePool = "roofHouses";
      im.matrixAutoUpdate = false;
      roofPools.push(p = { key: key, im: im, left: ROOF_CAP, used: new Uint8Array(ROOF_CAP), at: roofPools.length * ROOF_CAP });
      roofRoot.add(im);
    }
    let i = 0; while (p.used[i]) i++;
    p.used[i] = 1; p.left--; p.im.count = Math.max(p.im.count, i + 1);
    p.im.setMatrixAt(i, m); p.im.setColorAt(i, _rc.setHex(hex));
    roofTold(p); p.im.instanceColor.needsUpdate = true;
    return p.at + i;
  }
  function roofTold(p) { p.im.instanceMatrix.needsUpdate = true; p.im.boundingSphere = null; }
  function roofOff(at) {
    if (at < 0) return;
    const p = roofPools[Math.floor(at / ROOF_CAP)], i = at % ROOF_CAP;
    p.im.instanceMatrix.array.set(_rz, i * 16); p.used[i] = 0; p.left++; roofTold(p);
  }
  // what stands of a house: the numbers of its places, -1 where there is none (walls, what is on them, the painted door)
  function roofClear(R, pen) { const A = pen ? R.pen : R.hut; if (A) for (let i = 0; i < 3; i++) { roofOff(A[i]); A[i] = -1; } return A || (pen ? (R.pen = [-1, -1, -1]) : (R.hut = [-1, -1, -1])); }
  // the matrix of a shape that stands at (x, y, z) of the house, its +z along (nx, nz)
  function roofAt(b, x, y, z, nx, nz, sx, sz) {
    b.group.updateWorldMatrix(true, false);
    return _rm.multiplyMatrices(b.group.matrixWorld, _rl.compose(_rp.set(x, y, z), _rq.setFromAxisAngle(_rY, Math.atan2(nx, nz)), _rs.set(sx || 1, 1, sz || 1)));
  }
  // the colour of its wall and what it is made of: the facade's own (the face next to the point, or the most of it)
  const light = function (h) { return 0.3 * (h >> 16 & 255) + 0.59 * (h >> 8 & 255) + 0.11 * (h & 255); };
  function roofSkin(b, x, z) {
    const s = b.skin, K = CBZ.wallSkin && CBZ.wallSkin.KIND; let hex = s ? s.hex : null;
    if (s && x != null) { const e = [Math.abs(z + b.d / 2), Math.abs(z - b.d / 2), Math.abs(x + b.w / 2), Math.abs(x - b.w / 2)]; hex = s.faces[e.indexOf(Math.min(e[0], e[1], e[2], e[3]))]; }
    // (a front of glass: most of it is the dark frame and the panels between the floors. Nobody builds the hut behind it in those: it
    // stood black on a cream roof)
    if (hex != null && !(s && s.pattern) && b.wallColor != null && light(hex) < 0.6 * light(b.wallColor)) hex = b.wallColor;
    return { hex: hex != null ? hex : b.wallColor != null ? b.wallColor : PH_RENDER, kind: !K ? 0 : hex != null && s.pattern === "brick" ? K.brick : hex != null && s.pattern === "ashlar" ? K.ashlar : K.render };
  }
  function hutUp(R, P, y0, shut) {
    const b = R.b, w = (P.CW + 0.29) / (2 * HUT_W), c = P.pt(P.D0 - 0.09, P.latMid), q = P.pt((P.D0 + P.D1) / 2, P.latMid), S = roofSkin(b, q.x, q.z);
    const A = roofClear(R, false);
    const m = roofAt(b, c.x, y0, c.z, P.nx, P.nz, w, (P.CD + 0.29) / HUT_D);
    A[0] = roofPut("hutWall", S.kind, null, 0, m, S.hex); A[1] = roofPut("hutTrim", 0, null, 0, m, 0xffffff);
    // (the pull is on the side the street doors have it: a leaf turned round has it on the other, and is the same leaf)
    if (shut) { const f = (P.nx !== 0 ? P.nx : P.nz) >= 0 ? 1 : -1, d = 0.22; A[2] = roofPut("hutDoor", 0, null, 0, f > 0 ? roofAt(b, c.x, y0, c.z, P.nx, P.nz) : roofAt(b, c.x + P.nx * d, y0, c.z + P.nz * d, -P.nx, -P.nz), 0xffffff); }
  }
  function penUp(R, spot, wt, shut) {
    const b = R.b, f = spot.f, V = spot.V || CAB_STD, S = roofSkin(b);
    const A = roofClear(R, true);
    const m = roofAt(b, f.px - f.nx * wt + f.tx * spot.lat, b.h, f.pz - f.nz * wt + f.tz * spot.lat, -f.nx, -f.nz);
    // (a shade darker than the facade for the weathering a roof structure takes)
    A[0] = roofPut("penWall", S.kind, V, wt, m, _rc.setHex(S.hex).multiplyScalar(0.86).getHex()); A[1] = roofPut("penTrim", 0, V, wt, m, 0xffffff);
    R.V = V; R.wt = wt; if (shut) A[2] = roofPut("penDoor", 0, V, wt, m, 0xffffff);
  }
  // the stair (the lift) of this house is built: its own door hangs there now, and the house stands where the real one came
  function hutBuilt(b, P, y0) { const R = roofRec(b); if (R) { R.askedHut = true; hutUp(R, P, y0, false); } }
  function penthouseBuilt(b, spot, wt) { const R = roofRec(b); if (R) { R.askedPen = true; penUp(R, spot, wt, false); } }
  // the painted door where the lift's own is not drawn (liftsSeen: forty metres and more from the house), in the same place, shut as that one is
  function penthouseShut(b, on) {
    const R = b && b.group && roofOf.get(b.group), A = R && R.pen; if (!A || A[0] < 0 || on === A[2] >= 0) return;
    if (!on) { roofOff(A[2]); A[2] = -1; return; }
    const m = new THREE.Matrix4(); roofPools[Math.floor(A[0] / ROOF_CAP)].im.getMatrixAt(A[0] % ROOF_CAP, m); A[2] = roofPut("penDoor", 0, R.V, R.wt, m, 0xffffff);
  }
  function roofRec(b) {
    const A = CBZ.city && CBZ.city.arena, root = A && A.root;
    if (!root || !b.group) return null;
    if (root !== roofRoot) { roofRoot = root; roofPools = []; roofUp = []; roofOf = new WeakMap(); }
    let R = roofOf.get(b.group);
    if (!R) roofOf.set(b.group, R = { b: b, askedHut: false, askedPen: false, hut: null, pen: null }), roofUp.push(R);
    return R;
  }
  function roofStands(g) { for (let p = g; p; p = p.parent) if (p === roofRoot) return true; return false; }
  // who has come, who has gone: a little of it at a time
  function* roofHouses() {
    const A = CBZ.city && CBZ.city.arena, root = A && A.root, shells = root && root.userData.shells;
    if (!shells || !built) return;
    const isDown = function (l, b) { return !!(CBZ.isBuildingDown && CBZ.isBuildingDown(l, b)); };
    if (root === roofRoot) {
      let w = 0;
      for (const R of roofUp) {
        if (roofStands(R.b.group)) { roofUp[w++] = R; continue; }
        if (R.hut) roofClear(R, false); if (R.pen) roofClear(R, true);
        roofOf.delete(R.b.group);
      }
      roofUp.length = w;
    }
    yield;
    // ---- the huts: a stair that comes out on a flat roof (stairCore asks the same)
    for (const b of shells.slice()) {
      if (!b || !b.group || b.group.parent == null || b.w == null || b.d == null) continue;
      const had = root === roofRoot && roofOf.get(b.group); if (had && had.askedHut) continue;
      const core = coreOf(b), P = b.stairPlan, tops = b.floorTops;
      const R = roofRec(b); R.askedHut = true;
      if (!P || !Array.isArray(tops) || tops.length < 3 || b._stairCoreFailed || isDown(null, b) || !roofStands(b.group)) continue;
      if (core ? !core.roof : b.roofCrowned || !b.roofSlab || coreBlocked(b, P)) continue;
      hutUp(R, P, tops[tops.length - 1], !core);
      yield;
    }
    // ---- the penthouses: every lift that stops on its roof, built or to be built (lazyLift asks the same)
    const ev = A.elevatorLots || [];
    for (const list of [A.shopLots, A.lots, ev]) for (const l of (list || []).slice()) {
      const b = l && l.building;
      if (!b || !b.group || b.group.parent == null || (!b.lift && !tallLot(b))) continue;
      const had = root === roofRoot && roofOf.get(b.group); if (had && had.askedPen) continue;
      if (!b.lift && ev.indexOf(l) >= 0 && list !== ev) continue;
      const R = roofRec(b); R.askedPen = true;
      if (isDown(l, b) || !liftHasRoof(b) || (b.lift && !b.lift.roof) || !roofStands(b.group)) continue;
      const spot = b.lift ? CBZ.cityLiftPeek(b) : pickLobby(b); yield;
      if (spot && spot.f) { penUp(R, spot, slabInfo(b).wt, !b.lift); yield; }
    }
  }
  if (CBZ.atStart) CBZ.atStart(roofHouses);
  {
    let it = null;
    CBZ.onUpdate(36.66, function (dt) {
      if (g.mode !== "city") return;
      if (!it) { if ((roofT -= dt) > 0) return; roofT = 0.5; it = roofHouses(); }
      const t0 = performance.now();
      try { do { if (it.next().done) { it = null; return; } } while (CBZ.cardUp || performance.now() - t0 < ROOF_MS); } catch (e) { it = null; console.warn("[roof houses]", e); }
    });
  }

  /* THE TWO QUESTIONS A STAIR CORE ANSWERS, with nothing round them. Written inside the
     builder they kept its whole scope for as long as the building stood: every step, box
     and merged part it had cut, 5.6 MB for one core (weighed 22 Dec). */
  function coreWays(tops, kTop, hx, hz, nx, nz, storeyPaths) {
    return {
      // world-space centre of the opening on floor k (the chokepoint)
      headAt: function (k) {
        const y = tops[Math.max(0, Math.min(kTop, k | 0))];
        return { x: hx, y: y, z: hz, nx: nx, nz: nz };
      },
      // THE WALK THROUGH THE CORE: world {x,y,z} waypoints from just outside
      // floor k0's stair door to just outside floor k1's — the registered
      // CBZ.stairs link paths, concatenated (descending: reversed). [] when
      // k0 === k1 after clamping to the levels the stair serves.
      route: function (k0, k1) {
        k0 = Math.max(0, Math.min(kTop, k0 | 0));
        k1 = Math.max(0, Math.min(kTop, k1 | 0));
        if (k0 === k1) return [];
        const lo = Math.min(k0, k1), hi = Math.max(k0, k1);
        const out = [];
        for (let k = lo; k < hi; k++) {
          const pth = storeyPaths[k];
          for (let i = (k === lo ? 0 : 1); i < pth.length; i++) out.push({ x: pth[i].x, y: pth[i].y, z: pth[i].z, stair: true });
        }
        return k1 > k0 ? out : out.reverse();
      },
    };
  }
  CBZ.cityStairCore = function (lot, opts) {
    const b = lot && lot.building;
    if (!b || !b.group || b._stairCoreFailed || coreOf(b)) return stairCore(lot, opts);          // (nothing is built)
    return intoTower(b, function () { return stairCore(lot, opts); });
  };
  // a lift chase (or anything else reserved) inside the core would be walked
  // through: never build over one — the plan avoids them, this is the proof
  function coreBlocked(b, P) {
    for (const r of (b.shaftRects || [])) {
      if (r === P.rect) continue;
      if (r.x0 < P.hole.x1 - 0.01 && r.x1 > P.hole.x0 + 0.01 && r.z0 < P.hole.z1 - 0.01 && r.z1 > P.hole.z0 + 0.01) return true;
    }
    return false;
  }
  function stairCore(lot, opts) {
    opts = opts || {};
    const b = lot && lot.building;
    if (!b || !b.group || b.w == null || b.d == null) return null;
    if (CBZ.isBuildingDown && CBZ.isBuildingDown(lot, b)) return null;
    const had = coreOf(b);
    if (had) { b._stairCore = had; return had; }
    if (b._stairCoreFailed) return null;
    const FHl = b.FH != null ? b.FH : FH;
    const tops = (Array.isArray(b.floorTops) && b.floorTops.length >= 2)
      ? b.floorTops
      : (function () { const o = [0.14]; for (let L = 1; L <= (b.storeys || 1); L++) o.push(L * FHl); return o; })();
    const nFloors = tops.length - 1;                       // interior floors (tops[nFloors] is the roof)
    if (nFloors < 2) return null;
    // opts.roof === true: surface on the roof even where the facade crowned it.
    // (Nearly every shell is "crowned" by its dress, a balustrade or a cornice
    // round the rim with a flat deck inside it, so the default left almost no
    // roof in the city reachable on foot. A caller that needs one asks.)
    const roofAccess = (opts.roof === true || (opts.roof !== false && !b.roofCrowned)) && !!b.roofSlab;
    const kTop = roofAccess ? nFloors : nFloors - 1;       // the highest level the stair reaches
    let P = b.stairPlan || null;
    if (!P && CBZ.cityStairPlan) {
      P = CBZ.cityStairPlan(b, opts.side);
      if (P) {                                             // a shell made before plans existed: reserve now
        b.stairPlan = P;
        if (b.shaftRects) b.shaftRects.push(P.rect);
        if (b.keepRects) b.keepRects.push(P.mouth);
      }
    }
    if (!P) { b._stairCoreFailed = true; return null; }
    if (coreBlocked(b, P)) { b._stairCoreFailed = true; return null; }

    const side = P.side, D0 = P.D0, D1 = P.D1, L0 = P.L0, L1 = P.L1, latMid = P.latMid;
    const laneA0 = L0, laneA1 = latMid - side * CORE_SEAM / 2, laneB0 = latMid + side * CORE_SEAM / 2, laneB1 = L1;
    const aC = (laneA0 + laneA1) / 2, bC = (laneB0 + laneB1) / 2, laneW = Math.abs(laneA1 - laneA0);
    const dA0 = D0 + CORE_LD, dA1 = D1 - CORE_LD, runLen = dA1 - dA0;
    const ox = b.ox, oz = b.oz;
    const Wp = function (dep, lat, y) { const p = P.pt(dep, lat); return { x: ox + p.x, y: y, z: oz + p.z }; };
    function wrect(d0, d1, l0, l1) {
      const r = P.rect2(d0, d1, l0, l1);
      return { minX: ox + r.x0, maxX: ox + r.x1, minZ: oz + r.z0, maxZ: oz + r.z1 };
    }
    const cols = [], plats = [];
    function addPlat(d0, d1, l0, l1, top) {
      const p = wrect(d0, d1, l0, l1); p.top = top;
      CBZ.platforms.push(p); plats.push(p);
      if (b.platforms) b.platforms.push(p);
      return p;
    }
    function addSolid(d0, d1, l0, l1, y0, y1, ref) {
      const p = wrect(d0, d1, l0, l1);
      const c = { minX: p.minX, maxX: p.maxX, minZ: p.minZ, maxZ: p.maxZ, y0: y0, y1: y1, ref: ref || null };
      CBZ.colliders.push(c); cols.push(c);
      if (b.colliders) b.colliders.push(c);
      return c;
    }

    // ---- DECO, merged: one mesh per colour for the whole core -------------
    const parts = new Map();
    function part(hex, g) { let a = parts.get(hex); if (!a) parts.set(hex, a = []); a.push(g); }
    // an axis box in (dep, lat) terms: centre, extents along depth / across
    function dbox(hex, dep, lat, y, dd, ll, hh) {
      const p = P.pt(dep, lat);
      const g = new THREE.BoxGeometry(P.along ? dd : ll, hh, P.along ? ll : dd);
      g.translate(p.x, y, p.z);
      part(hex, g);
    }
    // a slab tilted along the depth axis from (d0,y0) to (d1,y1), centred on lat
    function slope(hex, d0, y0, d1, y1, lat, ll, th) {
      const run = d1 - d0, rise = y1 - y0, len = Math.hypot(run, rise);
      const g = new THREE.BoxGeometry(ll, th, len);          // local: x across, z along
      g.rotateX(-Math.atan2(rise, Math.abs(run)));            // +z climbs
      const ux = P.nx * Math.sign(run), uz = P.nz * Math.sign(run);
      g.rotateY(Math.atan2(ux, uz));                          // +z -> the climb direction
      const m = P.pt((d0 + d1) / 2, lat);
      g.translate(m.x, (y0 + y1) / 2, m.z);
      part(hex, g);
    }

    // ---- CARVE the core out of every slab it rises through (and the roof
    // when it surfaces). buildings.js owns the slabs and the carve; the core's
    // footprint is already reserved, so the carve does not reserve again.
    if (CBZ.cityCarveShaft) {
      const h = P.hole;
      CBZ.cityCarveShaft(b, ox + (h.x0 + h.x1) / 2, oz + (h.z0 + h.z1) / 2, (h.x1 - h.x0) / 2, (h.z1 - h.z0) / 2,
        { roof: roofAccess, reserve: false });
    }

    // ---- THE CORE IS EMPTY. Anything a furnisher stood inside the core's
    // footprint (a piece that ignored the reservation) is taken out — its
    // collider, its walk top, its mesh — before a flight is laid through it.
    const cleared = clearCore(b, P.hole, tops[0]);
    // ...and where it comes out on the roof, a solid crown piece over its hut
    // or across the landing outside the roof door is cut back (openCrown)
    if (roofAccess) openCrown(b, P.rect2(D0 - 1.6, D1 + 0.2, L0 - side * 0.2, L1 + side * 0.2), tops[nFloors]);

    // ---- THE SHAFT: one wall on the open lateral side, two door stubs across
    // the mouth, a header over each floor's doorway. The far and side walls
    // are the building's own. With roof access all of it rises into the
    // bulkhead, which adds its own far/side walls over the parapet and a lid.
    const roofY = tops[nFloors];
    const wallTop = roofAccess ? roofY + CORE_BULK_H : roofY - 0.012;      // (under the roof's own top, not level with it)
    // with roof access, every wall above the roof belongs to the STAIR HUT:
    // its collider is laid here, its masonry stands with the house (roofHouses)
    const hutCols = [], shaft = [];
    function wall(d0, d1, l0, l1, y0, y1, los) {
      if (roofAccess && y1 > roofY + 0.01) {
        const h0 = Math.max(y0, roofY);
        hutCols.push(addSolid(d0, d1, l0, l1, h0, y1, null));
        if (y0 >= roofY - 0.01) return null;
        y1 = roofY - 0.012;                 // (under the roof's own top, not level with it)
      }
      const r = P.rect2(d0, d1, l0, l1); shaft.push([r.x0, r.x1, y0, y1, r.z0, r.z1]);
      const m = box(b.group, (r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2,
        Math.max(0.05, r.x1 - r.x0), y1 - y0, Math.max(0.05, r.z1 - r.z0), SHAFT);
      addSolid(d0, d1, l0, l1, y0, y1, m);
      if (los !== false) { if (CBZ.losBlockers) CBZ.losBlockers.push(m); if (b.losMeshes) b.losMeshes.push(m); }
      return m;
    }
    // (the shaft wall and the stub run 1 cm past the slab's hole edge: their
    // ends lay in its plane, the slab's edge and the steel in one face)
    wall(D0 - 0.10, D1, L0 - side * 0.09, L0 + side * 0.09, 0, wallTop);                  // the shaft wall (lane A's outer side)
    const dL0 = latMid - side * CORE_DOORHALF, dL1 = latMid + side * CORE_DOORHALF;
    if (Math.abs(dL0 - L0) > 0.12) wall(D0 - 0.09, D0 + 0.09, L0 - side * 0.01, dL0, 0, wallTop);       // door stubs
    if (Math.abs(L1 - dL1) > 0.12) wall(D0 - 0.09, D0 + 0.09, dL1, L1, 0, wallTop);
    for (let k = 0; k <= kTop; k++) {                                                      // header over each doorway
      // (stopping 1.2 cm under the next floor's top: flush with it, its top
      // face lay in the slab's at the stair door's threshold, two floors in one plane)
      const hy0 = tops[k] + CORE_DOORH, hy1 = k < nFloors ? tops[k + 1] - 0.012 : wallTop;
      if (hy1 - hy0 > 0.1) wall(D0 - 0.09, D0 + 0.09, dL0, dL1, hy0, hy1);
    }
    if (roofAccess) {
      // THE HUT'S FAR AND SIDE WALLS stand on the building's own walls
      // (outside the core, so they never crowd a landing)
      const ow = Math.min(0.2, b.wt != null ? b.wt : 0.4);
      // (1.2 cm into the room: flush with the parapet's inner face they lay in its
      // plane, two colours of masonry in one wall on the way out to the roof)
      wall(D1 - 0.012, D1 + ow, L0 - side * 0.09, L1 + side * ow, roofY, wallTop);
      wall(D0 - 0.09, D1 + ow, L1 - side * 0.012, L1 + side * ow, roofY, wallTop);
      // the roof door is ONE leaf: the floors' 1.8 m stair mouth is closed
      // down to a 1.0 m opening at the roof (its AI path runs down the middle)
      if (CORE_DOORHALF - ROOF_DOORHALF > 0.05) {
        wall(D0 - 0.09, D0 + 0.09, dL0, latMid - side * ROOF_DOORHALF, roofY, roofY + CORE_DOORH);
        wall(D0 - 0.09, D0 + 0.09, latMid + side * ROOF_DOORHALF, dL1, roofY, roofY + CORE_DOORH);
      }
      try { stairHut(b, P, roofY, hutCols); } catch (e) { console.warn("[stair hut]", e); }
      addPlat(D0 - 0.09, D1 + ow, L0 - side * 0.09, L1 + side * ow, wallTop + 0.02);
    }

    // ---- THE WALK SURFACE --------------------------------------------------
    const flights = [];
    for (let k = 0; k <= kTop; k++) {
      // arrival strip at every level the stair serves (the ground one sits on
      // the foundation, every other one in the carved hole)
      addPlat(D0 - 0.05, dA0 + 0.02, L0, L1, tops[k]);
      if (k > 0) dbox(COREC.land, (D0 + dA0) / 2, latMid, tops[k] - 0.1, dA0 - D0, Math.abs(L1 - L0), 0.2);
      // the doorway's steel frame, 2 cm proud of the wall (a room that cases its doors does it over this)
      if (k < nFloors) {
        for (const e of [-1, 1]) dbox(COREC.rail, D0, latMid + e * (CORE_DOORHALF + 0.02), tops[k] + CORE_DOORH / 2, 0.22, 0.08, CORE_DOORH);
        dbox(COREC.rail, D0, latMid, tops[k] + CORE_DOORH + 0.02, 0.22, 2 * CORE_DOORHALF + 0.12, 0.08);
      }
    }
    for (let k = 0; k < kTop; k++) {
      const y0 = tops[k], y2 = tops[k + 1], y1 = (y0 + y2) / 2;
      addPlat(dA1 - 0.02, D1, L0, L1, y1);                                                  // half landing
      dbox(COREC.land, (dA1 + D1) / 2, latMid, y1 - 0.1, D1 - dA1, Math.abs(L1 - L0), 0.2);
      // the walk surface IS the treads drawn below (steps: tread i of n has its
      // top at y0 + i*rise over the i-th n-th of the run); the old straight
      // ramp ran nosing to nosing, a riser under every tread
      const nSteps = Math.max(2, Math.round((y1 - y0) / CORE_RISE));
      const fA = CBZ.stairs && CBZ.stairs.flight({
        bottom: Wp(dA0, aC, y0), top: Wp(dA1, aC, y1), width: laneW, overlap: 0.35, steps: nSteps,
        owner: b, plats: b.platforms || undefined, link: false, kind: "stair",
      });
      const fB = CBZ.stairs && CBZ.stairs.flight({
        bottom: Wp(dA1, bC, y1), top: Wp(dA0, bC, y2), width: laneW, overlap: 0.35, steps: nSteps,
        owner: b, plats: b.platforms || undefined, link: false, kind: "stair",
      });
      if (fA) plats.push(fA.plat);
      if (fB) plats.push(fB.plat);
      flights.push(fA, fB);
      // THE RAIL BETWEEN THE LANES: stepped, each step banded from lane A's
      // tread under it to a handrail over lane B's (lane B is the higher one
      // everywhere in a storey: yB - yA = FH (1 - f)), so a body on either
      // flight is held off the seam and nobody is walled off along it
      const nSeg = Math.max(3, Math.ceil(runLen / 0.5));
      for (let i = 0; i < nSeg; i++) {
        const f0 = i / nSeg, f1 = (i + 1) / nSeg;
        const s0 = dA0 + 0.05 + (runLen - 0.1) * f0, s1 = dA0 + 0.05 + (runLen - 0.1) * f1;
        const yA0 = y0 + (y1 - y0) * ((s0 - dA0) / runLen), yB0 = y2 - (y2 - y1) * ((s0 - dA0) / runLen);
        addSolid(s0, s1, latMid - side * CORE_SEAM / 2, latMid + side * CORE_SEAM / 2, yA0 + 0.1, yB0 + 1.0);
      }
      // ---- the stair you see: treads + risers, a sloped soffit under each
      // flight, a handrail + balusters on the open (centre) edge ------------
      const rise = (y1 - y0) / nSteps, go = runLen / nSteps;
      for (let lane = 0; lane < 2; lane++) {
        const lc = lane === 0 ? aC : bC, base = lane === 0 ? y0 : y1;
        for (let i = 1; i <= nSteps; i++) {
          const vt = base + i * rise;
          // the tread oversails its riser by 1.5 cm and runs 1.5 cm under the
          // next one; the TOP tread stops at the landing's edge (it ran 1.5 cm
          // into the landing, the two tops face to face). The riser stands
          // UNDER its tread (it ran up through it: two faces in one plane)
          const ext = i === nSteps ? 0.015 : 0.03, dOff = (i - 1) * go - 0.015 + (go + ext) / 2;
          const dC = lane === 0 ? dA0 + dOff : dA1 - dOff;
          const dR = lane === 0 ? dA0 + (i - 1) * go : dA1 - (i - 1) * go;
          dbox(COREC.tread, dC, lc, vt - 0.025, go + ext, laneW - 0.04, 0.05);
          dbox(COREC.riser, dR, lc, vt - 0.05 - (rise - 0.05) / 2, 0.03, laneW - 0.06, rise - 0.05);
        }
        const dF = lane === 0 ? dA0 : dA1, dT = lane === 0 ? dA1 : dA0;
        slope(COREC.soffit, dF, base - 0.16, dT, base + (y1 - y0) - 0.16, lc, laneW - 0.02, 0.14);
        const railLat = latMid + (lane === 0 ? -side : side) * 0.06;
        slope(COREC.rail, dF, base + 0.92, dT, base + (y1 - y0) + 0.92, railLat, 0.05, 0.06);
        for (let i = 0; i <= nSteps; i += 2) {
          // a baluster stands in the middle of its tread (on the riser line
          // it shared the riser's and the nosing's faces)
          const dAt = lane === 0 ? dA0 + (i - 0.5) * go : dA1 - (i - 0.5) * go;
          dbox(COREC.rail, dAt, railLat, base + i * rise + 0.46, 0.035, 0.035, 0.92);
        }
      }
      // a strip light over each half landing so the shaft is never a black hole
      const lampY = k + 1 < kTop ? y1 + FHl - 0.3 : (roofAccess ? wallTop - 0.08 : roofY - 0.28);
      dbox(COREC.lamp, dA1 + CORE_LD / 2, latMid, lampY, 0.4, 1.5, 0.06);
    }
    // THE GROUND FLOOR UNDER FLIGHT B: nothing below lane B there, and the
    // flight and its half landing are 1.4-1.6 m over the ground floor at the
    // far end. A closet collider under them (banded below lane B's lowest
    // walk height, 0.25 under the half landing) stops a body walking in under.
    if (kTop >= 1) {
      const y1g = (tops[0] + tops[1]) / 2;
      addSolid(dA0 + 0.3, D1, laneB0, laneB1, tops[0] - 0.3, y1g - 0.25);
      const panTop = tops[1] - (tops[1] - y1g) * (0.31 / runLen) - 0.2;                         // flight B's underside there
      dbox(COREC.soffit, dA0 + 0.31, bC, (tops[0] + panTop) / 2, 0.06, laneW, panTop - tops[0]);  // its front panel
    }
    // THE GUARD across the open well at the top level (lane A: the flight that
    // would have climbed on is not there)
    {
      const yT = tops[kTop];
      // a real balustrade, not two bars: a newel at each end, balusters at
      // 12 cm centres between a bottom rail and the handrail
      addSolid(dA0 - 0.06, dA0 + 0.06, L0, latMid, yT, yT + 1.05);
      dbox(COREC.rail, dA0, (L0 + latMid) / 2, yT + 1.0, 0.06, laneW, 0.06);
      dbox(COREC.rail, dA0, (L0 + latMid) / 2, yT + 0.1, 0.05, laneW, 0.04);
      const nB = Math.max(2, Math.round((laneW - 0.2) / 0.12));
      for (let i = 0; i < nB; i++) {
        const l = L0 + side * (0.1 + (i + 0.5) * (laneW - 0.2) / nB);
        dbox(COREC.rail, dA0, l, yT + 0.55, 0.025, 0.025, 0.86);
      }
      for (const l of [L0 + side * 0.04, latMid - side * 0.05]) dbox(COREC.rail, dA0, l, yT + 0.55, 0.08, 0.08, 1.1);      // (the wall's post stands 1 cm inside its face)
    }
    // merge the deco: one mesh per colour
    {
      const BGU = THREE.BufferGeometryUtils;
      const scList = CBZ._stairCoreMeshes || (CBZ._stairCoreMeshes = []);
      const scR = Math.hypot(b.w || 16, b.d || 16) * 0.5 + 16;
      const regCore = function (m) {
        m.receiveShadow = true; m.name = "stair-core"; b.group.add(m);
        scList.push({ m: m, b: b, ox: b.ox, oz: b.oz, r2: scR * scR });
      };
      if (CBZ.facadeOpenings) CBZ.facadeOpenings.apartGeos([...parts.values()], true, [...parts.keys()], shaft);      // (no post's or landing's face in the plane of the wall it runs into)
      parts.forEach(function (list, hex) {
        const mat = hex === COREC.lamp ? cmat(hex, { emissive: hex, ei: 0.3 }) : cmat(hex);
        if (BGU && BGU.mergeBufferGeometries) {
          const g = BGU.mergeBufferGeometries(list, false);
          for (const q of list) q.dispose();
          if (g) {
            if (CBZ.deviceClass === "phone") {
              const na = g.attributes && g.attributes.normal;
              if (na && na.array instanceof Float32Array && na.itemSize === 3 && !na.normalized) {
                const srcN = na.array, qn = new Int8Array(srcN.length);
                for (let qi = 0; qi < srcN.length; qi++) {
                  const q = Math.round(srcN[qi] * 127);
                  qn[qi] = q < -127 ? -127 : (q > 127 ? 127 : q);
                }
                g.setAttribute("normal", new THREE.BufferAttribute(qn, 3, true));
              }
              if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal", "uv"]);
            }
            regCore(new THREE.Mesh(g, mat));
          }
        } else for (const q of list) regCore(new THREE.Mesh(q, mat));
      });
      if (!CBZ._stairCoreCullArmed && CBZ.onUpdate) {
        CBZ._stairCoreCullArmed = true;
        let _scT = 0;
        (CBZ.atCut = CBZ.atCut || []).push(function () { _scT = 0; coresSeen(0); });
        CBZ.onUpdate(42.2, coresSeen);
        function coresSeen(dt) {
          _scT -= dt || 0.016;
          if (_scT > 0) return;
          _scT = 0.2;
          const list = CBZ._stairCoreMeshes;
          if (!list || !list.length) return;
          const cam = CBZ.camera && CBZ.camera.position;
          const P = CBZ.player && CBZ.player.pos;
          if (!cam && !P) return;
          const px = P ? P.x : cam.x, pz = P ? P.z : cam.z;
          const cx = cam ? cam.x : px, cz = cam ? cam.z : pz;
          const highAir = (cam ? cam.y : 0) > 45 && CBZ.aloft(24);
          let w = 0;
          for (let i = 0; i < list.length; i++) {
            const e = list[i];
            if (!e.m || !e.m.parent) continue;
            list[w++] = e;
            if (e.b && CBZ.isBuildingDown && CBZ.isBuildingDown(null, e.b)) { if (e.m.visible) e.m.visible = false; continue; }
            if (highAir) { if (e.m.visible) e.m.visible = false; continue; }
            const dpx = e.ox - px, dpz = e.oz - pz;
            const dcx = e.ox - cx, dcz = e.oz - cz;
            const near = (dpx * dpx + dpz * dpz) < e.r2 || (dcx * dcx + dcz * dcz) < e.r2;
            if (e.m.visible !== near) e.m.visible = near;
          }
          list.length = w;
        }
      }
    }
    if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();

    // ---- THE AI LINKS: one per storey, stair door to stair door ------------
    const OUT = 0.9, IN = 0.45;
    const storeyPaths = [];
    for (let k = 0; k < kTop; k++) {
      const y0 = tops[k], y2 = tops[k + 1], y1 = (y0 + y2) / 2;
      const path = [
        Wp(D0 - OUT, latMid, y0), Wp(D0 + IN, latMid, y0),
        Wp(dA0 - 0.3, aC, y0), Wp(dA1 + CORE_LD / 2, aC, y1),
        Wp(dA1 + CORE_LD / 2, bC, y1), Wp(dA0 - 0.3, bC, y2),
        Wp(D0 + IN, latMid, y2), Wp(D0 - OUT, latMid, y2),
      ];
      storeyPaths.push(path);
      if (CBZ.stairs) {
        const L = CBZ.stairs.link({ path: path, width: laneW, kind: "stair", owner: b });
        if (L) {                     // removeOwner(b) takes the whole storey's walk surface with it
          const fa = flights[2 * k], fb = flights[2 * k + 1];
          L.plats = [fa && fa.plat, fb && fb.plat].filter(Boolean);
          if (k === 0) { L.plats = L.plats.concat(plats.filter((p) => L.plats.indexOf(p) < 0)); L.cols = cols; }
        }
      }
    }

    const hp = P.pt(D0, latMid);
    const head = { x: hp.x, z: hp.z, nx: -P.nx, nz: -P.nz };
    const rec = {
      lot: lot, b: b, head: head, stops: tops.slice(0, kTop + 1), floors: kTop, roof: roofAccess, cleared: cleared,
      // what the core EATS out of each floorplate (interior programs inset by it)
      depth: P.CD, width: P.CW,
      rect: P.hole, colliders: cols, platforms: plats,
      // (headAt, route: coreWays above, which keeps only what they read)
    };
    Object.assign(rec, coreWays(tops, kTop, ox + hp.x, oz + hp.z, -P.nx, -P.nz, storeyPaths));
    b._stairCore = rec;
    if (b.group.userData) {
      b.group.userData.stairCore = rec;
      if (b.group.userData.bld && b.group.userData.bld !== b) b.group.userData.bld._stairCore = rec;
    }
    return rec;
  }
  // has this building got walkable vertical traversal at all?
  CBZ.cityHasStairs = function (lot) {
    const b = lot && lot.building;
    return !!(b && (coreOf(b) || (b.stairPlan && !b._stairCoreFailed)));
  };

  // THE AUDIT (tools / the lead's live probes): every built core, walked on
  // paper — a slab platform or a foreign collider over the core rect is a
  // stair you cannot use. Returns {cores, blockedPlats, blockedCols, samples}.
  CBZ.cityStairAudit = function () {
    const A = CBZ.city && CBZ.city.arena;
    const shells = (A && A.root && A.root.userData && A.root.userData.shells) || [];
    const out = { shells: shells.length, planned: 0, cores: 0, failed: 0, blockedPlats: 0, blockedCols: 0, samples: [] };
    for (const b of shells) {
      if (!b) continue;
      if (b.stairPlan) out.planned++;
      if (b._stairCoreFailed) out.failed++;
      const core = coreOf(b);
      if (!core) continue;
      out.cores++;
      const h = core.rect, x0 = b.ox + h.x0 + 0.05, x1 = b.ox + h.x1 - 0.05, z0 = b.oz + h.z0 + 0.05, z1 = b.oz + h.z1 - 0.05;
      const own = new Set(core.platforms.concat(core.colliders));
      for (const p of CBZ.platforms) {
        if (own.has(p) || p.stair || p.maxX <= x0 || p.minX >= x1 || p.maxZ <= z0 || p.minZ >= z1) continue;
        if (!(p.top > core.stops[0] + 0.05) || p.top > b.h + 0.5) continue;
        // the roof over a core that stops at the top floor is its ceiling, not a block
        if (!core.roof && p.top > b.h - 0.5) continue;
        out.blockedPlats++;
        if (out.samples.length < 8) out.samples.push({ kind: "plat", x: +b.ox.toFixed(1), z: +b.oz.toFixed(1), top: +p.top.toFixed(2) });
      }
      for (const c of CBZ.colliders) {
        if (own.has(c) || c.maxX <= x0 || c.minX >= x1 || c.maxZ <= z0 || c.minZ >= z1) continue;
        if (c.y0 != null && c.y0 > b.h + 3) continue;
        out.blockedCols++;
        if (out.samples.length < 8) out.samples.push({ kind: "col", x: +b.ox.toFixed(1), z: +b.oz.toFixed(1), y0: c.y0, y1: c.y1 });
      }
    }
    return out;
  };

  // ---- THE LAZY BUILD: the core goes up when somebody walks up to it -------
  // Thousands of shells reserve a core; only the ones you approach pay for
  // one (a few platforms, ~20 colliders a storey, ~6 merged meshes). One per
  // scan, nearest first, within CORE_R of the footprint. Built cores stay.
  const CORE_R = 14, CORE_TICK = 0.25, CORE_CELL = 48;
  let coreScanT = 0, coreGrid = null, coreGridOf = null, coreGridN = -1, coreGridLast = null;
  function coreGridBuild(shells) {
    coreGrid = new Map(); coreGridOf = shells; coreGridN = shells.length; coreGridLast = shells[shells.length - 1];
    for (const b of shells) {
      if (!b || !b.stairPlan) continue;
      const key = Math.floor(b.ox / CORE_CELL) + "," + Math.floor(b.oz / CORE_CELL);
      let a = coreGrid.get(key); if (!a) coreGrid.set(key, a = []); a.push(b);
    }
  }
  if (CBZ.atStart) CBZ.atStart(function () { coreTick(9); });        // (config.js: the stair of the house he begins in)
  CBZ.onUpdate(36.65, coreTick);
  function coreTick(dt) {
    const G = CBZ.game;
    if (!G || G.mode !== "city") return;
    // a lift going up a slice a frame (liftJobStep) works every frame
    if (liftJob) { try { liftJobStep(); } catch (e) { console.warn("[elevator, sliced]", e); liftJob = null; } }
    coreScanT -= dt;
    if (coreScanT > 0) return;
    coreScanT = CORE_TICK;
    const A = CBZ.city && CBZ.city.arena, P = CBZ.player;
    const shells = A && A.root && A.root.userData && A.root.userData.shells;
    if (!shells || !P || !P.pos) return;
    if (CBZ.isMobileDevice && (P._aircraft || P.driving)) return;
    /* A PHONE, AND YOU ARE UPSTAIRS: the building you are in and no other. It built none
       at all above 30 m, and that was the one you stand on: put down on a roof by a
       helicopter, or beginning on the fiftieth floor, there was no lift and no stair. */
    const up = CBZ.isMobileDevice && P.pos.y > 30;
    if (coreGridOf !== shells || coreGridN !== shells.length || coreGridLast !== shells[shells.length - 1])      // (a town raised again: as many houses, other houses)
      coreGridBuild(shells);
    const px = P.pos.x, pz = P.pos.z;
    try { if (!liftJob) lazyLift(A, px, pz, up ? 1 : LIFT_R); } catch (e) { console.warn("[elevator, lazy]", e); }
    const gx = Math.floor(px / CORE_CELL), gz = Math.floor(pz / CORE_CELL);
    let best = null, bd = up ? 1 : CORE_R;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = coreGrid.get((gx + i) + "," + (gz + j));
      if (!a) continue;
      for (const b of a) {
        if (b._stairCore || b._stairCoreFailed || !b.group || !b.group.parent || (CBZ.isBuildingDown && CBZ.isBuildingDown(null, b))) continue;
        const dx = Math.max(0, Math.abs(px - b.ox) - b.w / 2), dz = Math.max(0, Math.abs(pz - b.oz) - b.d / 2);
        const d = Math.hypot(dx, dz);
        if (d < bd) { bd = d; best = b; }
      }
    }
    if (!best) return;
    try { CBZ.cityStairCore({ building: best }); } catch (e) { best._stairCoreFailed = true; console.warn("[stair core]", e); }
  }

  /* THE TALL TOWERS OUT OF TOWN GET THEIR LIFT TOO. buildings.js lists the
     lifted lots of downtown (city.elevatorLots) and buildAll raises them at
     once; the town and district skylines are built later and were never in
     that list, so a 36-storey tower at Neon Row had a stair and nothing else.
     Any lot of LIFT_MIN storeys or more that has no lift gets one the first
     time somebody comes within LIFT_R of it: the same rig, the same pick. */
  const LIFT_MIN = 5, LIFT_R = 40;
  const liftTried = new WeakSet();
  function tallLot(b) {
    return !(b.park || b.abandoned || b.hangar || b.fuelStation || b.w == null || b.d == null) && Array.isArray(b.floorTops) && b.floorTops.length - 1 >= LIFT_MIN;
  }
  function lazyLift(A, px, pz, reach) {
    if (!built) return;
    const ev = A.elevatorLots || [];
    for (let k = 0; k < 2; k++) {
      const list = k ? A.lots : A.shopLots; if (list) for (const l of list) {
        const b = l && l.building;
        if (!b || !b.group || b.group.parent == null || b.lift || liftTried.has(b.group)) continue;
        if (CBZ.isBuildingDown && CBZ.isBuildingDown(l, b)) continue;
        if (!tallLot(b)) continue;
        const dx = Math.max(0, Math.abs(px - b.ox) - b.w / 2), dz = Math.max(0, Math.abs(pz - b.oz) - b.d / 2);
        if (Math.hypot(dx, dz) > reach || ev.indexOf(l) >= 0) continue;
        liftTried.add(b.group);
        liftJob = { lot: l, it: liftSteps(l), col: [], frames: 0, ms: 0, worst: 0 };
        return;
      }
    }
  }
  /* A TOWN TOWER'S LIFT GOES UP A FEW LANDINGS A FRAME. It used to be built
     whole in the frame somebody first came within 40 m of the tower: 37
     sealed cab rooms for a 36-storey block, every landing's furniture
     cleared, the merge, all at once (the phone profile measured that frame
     at 71 ms against 41 ms for the frames round it: a stutter in the
     street). Now the job builds landings until LIFT_SLICE_MS is spent and
     carries on next frame; the last frame merges what they made
     (buildElevator, with the boxes handed over). The lift is whole in well
     under a second, long before a body 40 m off can walk in, and no frame
     pays for more than its slice. One job at a time (the merge collects one
     lift's boxes). b._liftBuild keeps what it cost (frames, ms, worst). */
  let liftJob = null;
  const LIFT_SLICE_MS = 2.5;
  // (what it puts up is its tower's parcel's, and goes with it: core/citystream.js streamInto)
  function intoTower(b, fn) { return CBZ.streamInto ? CBZ.streamInto(b.group, fn, true) : fn(); }
  function liftJobStep() {
    const b = liftJob && liftJob.lot.building;
    if (!liftJob) return;
    // (its town was let go of meanwhile, a jump across the country: there is no tower to build in)
    if (!b || !b.group || (CBZ.streamFreed && CBZ.streamFreed(b.group))) { liftJob = null; return; }
    intoTower(b, liftPiece);
  }
  function liftPiece() {
    const J = liftJob;
    const t0 = performance.now();
    if (!J.stepsDone) {
      const keep = _col;
      _col = J.col;
      try {
        for (;;) {
          if (J.it.next().done) { J.stepsDone = true; break; }
          if (performance.now() - t0 > LIFT_SLICE_MS) break;
        }
      } catch (e) { console.warn("[elevator, sliced]", e); J.stepsDone = true; }
      J.col = _col; _col = keep;
    } else {
      liftJob = null;
      _pre = J.col;
      try { buildElevator(J.lot); } catch (e) { console.warn("[elevator, sliced]", e); } finally { _pre = null; }
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
      if (CBZ.losGridDirty) CBZ.losGridDirty();
    }
    const ms = performance.now() - t0;
    J.frames++; J.ms += ms; if (ms > J.worst) J.worst = ms;
    if (!liftJob && J.lot.building) J.lot.building._liftBuild = { frames: J.frames, ms: +J.ms.toFixed(1), worst: +J.worst.toFixed(1) };
  }

  // raise this lot's lift now (tools; the lazy pass above does it on approach)
  CBZ.cityLiftBuild = function (lot) {
    while (liftJob) liftJobStep();                     // a lift going up a slice a frame finishes first
    const b = lot && lot.building;
    if (!b || b.lift || !b.group) return !!(b && b.lift);
    liftTried.add(b.group);
    intoTower(b, function () { buildElevator(lot); });
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return !!b.lift;
  };

  // PUBLIC: the built lifts (minimap markers / missions can target a roof)
  CBZ.cityElevators = function () { return elevators; };
  if (CBZ.streamBus) CBZ.streamBus(elevators, "elevators");       // (a freed district's lifts go with it)
  // does this building's walk-in lift stop at (walk surface) y? realestate.js
  // asks before offering its menu shortcut to a penthouse the lift reaches.
  CBZ.cityLiftServes = function (b, y) {
    const L = b && b.lift;
    return !!(L && L.stops && L.stops.some((s) => Math.abs(s.y - y) < 1.0));
  };

  // FIRST-PRINCIPLES CONTRACT: a lift is not merely a teleport marker. Its
  // building must publish an ordered ground→roof stop list, reserve and carve
  // one continuous shaft, build a sealed two-leaf cab room at every column
  // landing on the SAME x/z column (a floor's own landing, the exec core, has
  // its own frame but the same rig contract), and publish the resulting
  // machine back on the canonical building record. Math-gate reads this after
  // world build so a future style/era recipe cannot silently strand a
  // decorative elevator in an uncarved floor plate.
  CBZ.cityElevatorAudit = function () {
    const out = {
      elevators: elevators.length, badStops: 0, missingShafts: 0,
      uncarvedSlabs: 0, missingLift: 0, misalignedEnds: 0, badCabs: 0,
      blockedRoof: 0,
      samples: []
    };
    function fail(kind, el, detail) {
      out[kind]++;
      if (out.samples.length < 10) out.samples.push({
        kind, x: +el.b.ox.toFixed(2), z: +el.b.oz.toFixed(2), detail
      });
    }
    for (const el of elevators) {
      const b = el.b, tops = b.floorTops, st = el.stops || [];
      const wantRoof = el.hasRoofStop !== false;
      const expectTopY = wantRoof ? b.h : (Array.isArray(tops) && tops.length >= 2 ? tops[tops.length - 2] : b.h);
      const expectTopFloor = wantRoof ? (tops ? tops.length - 1 : 0) : (tops ? tops.length - 2 : 0);
      let stopsOk = Array.isArray(tops) && tops.length >= 2 && st.length >= 2;
      if (stopsOk) {
        for (let i = 0; i < tops.length; i++) {
          if (!Number.isFinite(tops[i]) || (i && tops[i] <= tops[i - 1])) { stopsOk = false; break; }
        }
        for (let i = 1; i < st.length; i++) if (!(st[i].base > st[i - 1].base)) stopsOk = false;
        stopsOk = stopsOk
          && Math.abs(tops[0] - 0.14) <= 0.001
          && Math.abs(tops[tops.length - 1] - b.h) <= 0.001
          && st[0].base === 0 && Math.abs(st[st.length - 1].base - expectTopY) <= 0.001
          && el.topFloor === expectTopFloor;
      }
      if (!stopsOk) fail("badStops", el, "unordered or shell-height mismatch");
      if (!b.shaftRects || !b.shaftRects.length)
        fail("missingShafts", el, "no reserved shaft footprint");
      if (b.floorSlabs) {
        for (const slab of b.floorSlabs) if (!slab.carved)
          fail("uncarvedSlabs", el, "intermediate floor crosses the lift column");
      }
      const roofRegOk = wantRoof
        ? (!!b.lift.roof && Math.abs(b.lift.roof.y - b.h) <= 0.001)
        : (b.lift.roof == null);
      if (!b.lift || b.lift.floors !== el.topFloor
        || !b.lift.ground || !roofRegOk || !b.lift.stops || b.lift.stops.length !== st.length)
        fail("missingLift", el, "building registry does not match the machine");
      if (wantRoof && el.roofApron && Array.isArray(b.crownBoxes) && b.crownBoxes.length) {
        const ra = el.roofApron;
        const hit = b.crownBoxes.some(function (q) {
          return q[1] > ra.x0 + 0.02 && q[0] < ra.x1 - 0.02 && q[5] > ra.z0 + 0.02 && q[4] < ra.z1 - 0.02 &&
            q[3] > b.h + 0.1 && q[2] < b.h + 2.5;
        });
        if (hit) fail("blockedRoof", el, "facade roof attachment blocks the rooftop elevator door/apron");
      }
      const col = st.filter((s) => !s.own);
      for (let i = 1; i < col.length; i++) {
        if (Math.hypot(col[i].pad.x - col[0].pad.x, col[i].pad.z - col[0].pad.z) > 0.001)
          { fail("misalignedEnds", el, "the column's cabs are not one vertical column"); break; }
      }
      for (const s of st) {
        const r = s.rig;
        if (!r || !r.leaves || r.leaves.length !== 2 || !r.col
          || (!s.own && Math.abs(s.floor - (s.base + 0.16)) > 0.001))
          { fail("badCabs", el, "a landing is not a sealed, floor-aligned cab room"); break; }
      }
    }
    out.failures = out.badStops + out.missingShafts + out.uncarvedSlabs
      + out.missingLift + out.misalignedEnds + out.badCabs + out.blockedRoof;
    return out;
  };

  if (CBZ.onBuildingDown) {
    CBZ.onBuildingDown(function (lot, b) {
      const realB = (b && b.group && b.group.userData && b.group.userData.bld) || null;
      const matches = function (x) {
        if (!x) return false;
        if (b && (x === b || x === realB)) return true;
        const xr = x.group && x.group.userData && x.group.userData.bld;
        return !!(xr && (xr === b || xr === realB));
      };
      const dropCols = [];
      for (let i = 0; i < elevators.length; i++) {
        const el = elevators[i];
        if (!(matches(el.b) || (lot && el.lot === lot))) continue;
        el._down = true;                                   // (in the very step it falls)
        el._liftVis = false;
        el.rider = null;
        if (el.m) { el.m.st = "idle"; el.m.queued = -1; }
        if (el._liftMeshes) {
          for (let k = 0; k < el._liftMeshes.length; k++) if (el._liftMeshes[k]) el._liftMeshes[k].visible = false;
        }
        for (const im of [el.leafIM, el.btnIM, el.lampIM]) if (im) im.visible = false;
        if (el.b && el.b.group && el.b.group.children) {
          for (let k = 0; k < el.b.group.children.length; k++) {
            const ch = el.b.group.children[k];
            if (ch && (ch.name === "lift-roof-leafs" || ch.name === "stair-core" || ch.name === "fire-escape" || (ch.userData && ch.userData.liftRoof))) {
              ch.visible = false;
            }
          }
        }
        for (const s of el.stops || []) {
          if (s.rig && s.rig.col) dropCols.push(s.rig.col);
        }
      }
      if (dropCols.length) {
        if (CBZ.colliderRemoveMany) { try { CBZ.colliderRemoveMany(dropCols); } catch (e) {} }
        else if (CBZ.colliders) {
          const ds = new Set(dropCols);
          let w = 0;
          for (let i = 0; i < CBZ.colliders.length; i++) if (!ds.has(CBZ.colliders[i])) CBZ.colliders[w++] = CBZ.colliders[i];
          CBZ.colliders.length = w;
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        }
      }
      const scList = CBZ._stairCoreMeshes;
      if (scList && scList.length) {
        for (let i = 0; i < scList.length; i++) {
          const e = scList[i];
          if (e && e.m && matches(e.b)) e.m.visible = false;
        }
      }
      if (CBZ.stairs && CBZ.stairs.setOwnerActive) {
        if (b) { try { CBZ.stairs.setOwnerActive(b, false); } catch (e) {} }
        if (realB && realB !== b) { try { CBZ.stairs.setOwnerActive(realB, false); } catch (e) {} }
      }
    });
  }
})();
