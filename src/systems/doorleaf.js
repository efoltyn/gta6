/* ============================================================
   systems/doorleaf.js — CBZ.doorLeaf: AN OPEN DOOR IS STILL A DOOR.

   Every hinged door kept ONE collider: a box filling the shut doorway. On
   opening it was taken out and nothing replaced it, so the leaf standing
   open (or swinging) was a picture you walked straight through.

   A door owner hands its swinging pivots here while its doorway collider is
   out:   CBZ.doorLeaf.set(owner, [pivot, pivot2?], true)
   and takes them back when the doorway is solid again:
          CBZ.doorLeaf.set(owner, null, false)
   Each pivot gets an oriented box fitted to its leaf (the meshes under it,
   measured once in the pivot's own frame) and re-fitted from the pivot's
   live world matrix whenever it has moved: a swinging leaf shoves, an open
   one stands against the wall as a wall. Boxes are only in the world near
   the player (LEAF_R); a far open door gives its box back and takes a fresh
   one when you come near.
============================================================ */
(function () {
  "use strict";
  const CBZ = (typeof window !== "undefined" ? window : globalThis).CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  const LEAF_R = 45;           // metres: leaf boxes live this close to the player
  const THIN = 0.05;           // half-thickness floor: a leaf is never thinner than 10 cm to a body
  const live = [];             // entries with a door that is open
  const _v = new THREE.Vector3(), _bb = new THREE.Box3(), _m = new THREE.Matrix4();

  /* THE LEAF'S EXTENT IN ITS PIVOT'S OWN FRAME, from each part's LOCAL
     transform (position / rotation / scale composed fresh down the chain from
     the pivot). It used to read the parts' matrixWorld: a city building
     freezes its static matrices (core/staticfreeze.js), so the rails, the
     vision light and the push bar still stood where the door had been SHUT
     while the pivot was swung open, and the union of a shut part and an open
     one is an L whose box is a square. Every open shop door wore a 0.8-1.5 m
     square collider across its own doorway. Local transforms cannot be
     stale. */
  function localBox(pivot) {
    const box = new THREE.Box3();
    const walk = function (o, parentM) {
      for (const ch of o.children) {
        const m = new THREE.Matrix4().compose(ch.position, ch.quaternion, ch.scale);
        if (parentM) m.premultiply(parentM);
        if (ch.isMesh && ch.geometry) {
          if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
          _bb.copy(ch.geometry.boundingBox).applyMatrix4(m);
          box.union(_bb);
        }
        if (ch.children.length) walk(ch, m);
      }
    };
    walk(pivot, null);
    return box.isEmpty() ? null : box;
  }

  function fit(e) {
    const pv = e.pivot;
    if (!e.box) { e.box = localBox(pv); if (!e.box) return null; }
    // the pivot in the world: its parent's matrix (a building: static, and
    // right) times the pivot's own live hinge angle, never a frozen matrixWorld
    if (pv.parent) pv.parent.updateWorldMatrix(true, false);
    _m.compose(pv.position, pv.quaternion, pv.scale);
    if (pv.parent) _m.premultiply(pv.parent.matrixWorld);
    const el = _m.elements;
    const b = e.box;
    _v.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2).applyMatrix4(_m);
    // the pivot's local x / z axes in the world (with their scale)
    const sx = Math.hypot(el[0], el[1], el[2]) || 1, sz = Math.hypot(el[8], el[9], el[10]) || 1;
    const lx = (b.max.x - b.min.x) * sx, lz = (b.max.z - b.min.z) * sz;
    const sy = Math.hypot(el[4], el[5], el[6]) || 1;
    const hy = (b.max.y - b.min.y) * sy / 2;
    // the long horizontal axis is the leaf's width, the short its thickness
    let ux, uz, hw, hd;
    if (lx >= lz) { ux = el[0] / sx; uz = el[2] / sx; hw = lx / 2; hd = lz / 2; }
    else { ux = el[8] / sz; uz = el[10] / sz; hw = lz / 2; hd = lx / 2; }
    // THREE's rotation.y sends local +x to world (cos, -sin) (physics.js)
    const yaw = Math.atan2(-uz, ux);
    return { cx: _v.x, cz: _v.z, hw: hw, hd: Math.max(THIN, hd), yaw: yaw, y0: _v.y - hy, y1: _v.y + hy };
  }

  /* THE DOORWAY STAYS AS WIDE AS IT IS. An open leaf rests a few degrees off
     the wall (interior doors stop at 84 deg) and its knob / push bar stand
     proud of its face, so the leaf's box poked 10-20 cm into the opening:
     doorways a body used to walk through snagged him on the jamb. The
     doorway's own shut collider says where the opening is; an open leaf's
     box (one lying across the wall, not one swinging through the gap) is
     slid back along the wall until no corner of it is in the opening. */
  function openingOf(owner) {
    const c = owner && owner.col;
    if (!c || c.minX == null) return null;
    const wx = c.maxX - c.minX, wz = c.maxZ - c.minZ;
    const alongX = wx >= wz;
    return { cx: (c.minX + c.maxX) / 2, cz: (c.minZ + c.maxZ) / 2, ux: alongX ? 1 : 0, uz: alongX ? 0 : 1,
             hw: Math.max(0.2, (alongX ? wx : wz) / 2 - (owner.wx != null ? 0.06 : 0.01)) };
  }
  function clearOpening(f, o) {
    const ax = Math.cos(f.yaw), az = -Math.sin(f.yaw);          // the leaf's width axis
    if (Math.abs(ax * o.ux + az * o.uz) > 0.42) return;          // still swinging across the gap
    const bx = -az, bz = ax;
    const c = (f.cx - o.cx) * o.ux + (f.cz - o.cz) * o.uz;
    const sg = c >= 0 ? 1 : -1;
    let inner = Infinity;
    for (let i = -1; i <= 1; i += 2) for (let j = -1; j <= 1; j += 2) {
      const px = f.cx + ax * f.hw * i + bx * f.hd * j, pz = f.cz + az * f.hw * i + bz * f.hd * j;
      const p = ((px - o.cx) * o.ux + (pz - o.cz) * o.uz) * sg;
      if (p < inner) inner = p;
    }
    const push = Math.min(0.35, o.hw - inner);
    if (push > 0) { f.cx += o.ux * sg * push; f.cz += o.uz * sg * push; }
  }

  function drop(e) {
    if (e.col) { if (CBZ.colliderRemove) CBZ.colliderRemove(e.col); e.col = null; }
  }
  function place(e) {
    const f = fit(e);
    if (!f) return;
    if (e.opening) clearOpening(f, e.opening);
    const c = e.col;
    if (c && Math.abs(c._lcx - f.cx) < 0.01 && Math.abs(c._lcz - f.cz) < 0.01 && Math.abs(c._lyaw - f.yaw) < 0.004) return;
    drop(e);
    const n = CBZ.orientedCollider(f.cx, f.cz, f.hw, f.hd, f.yaw, f.y0, f.y1);
    // orientedCollider leaves an axis-aligned box plain; keep the true centre either way
    n._lcx = f.cx; n._lcz = f.cz; n._lyaw = f.yaw;
    n.ref = e.ref; n.noStep = true; n.doorLeaf = true; n.leafOf = e.owner;
    CBZ.colliderAdd(n);
    e.col = n;
  }

  CBZ.doorLeaf = {
    // owner: any door record; pivots: the leaf pivots (falsy entries ignored)
    set: function (owner, pivots, on) {
      if (!owner || !CBZ.orientedCollider || !CBZ.colliderAdd) return;
      if (!on) {
        for (let i = live.length - 1; i >= 0; i--) if (live[i].owner === owner) { drop(live[i]); live.splice(i, 1); }
        return;
      }
      if (live.some(function (e) { return e.owner === owner; })) return;
      const opening = openingOf(owner);
      for (const pv of pivots || []) {
        if (!pv) continue;
        let ref = null;
        pv.traverse(function (o) { if (!ref && o.isMesh) ref = o; });
        // the measured leaf is kept on the pivot: a door opens many times
        live.push({ owner: owner, pivot: pv, box: pv.userData._leafBox || null, col: null, ref: ref, opening: opening });
      }
    },
    // every leaf box out (a new game, a level torn down)
    clear: function () { for (const e of live) drop(e); live.length = 0; },
    count: function () { return live.length; },
  };

  CBZ.onUpdate && CBZ.onUpdate(34.35, function () {
    if (!live.length) return;
    const P = CBZ.player && CBZ.player.pos;
    for (let i = live.length - 1; i >= 0; i--) {
      const e = live[i];
      const pv = e.pivot;
      // a pivot gone from the scene (its building streamed off, freed) takes its box with it
      if (!pv.parent) { drop(e); live.splice(i, 1); continue; }
      pv.getWorldPosition(_v);
      const far = !P || (_v.x - P.x) * (_v.x - P.x) + (_v.z - P.z) * (_v.z - P.z) > LEAF_R * LEAF_R;
      if (far) { drop(e); continue; }
      if (!e.box) { e.box = localBox(pv); pv.userData._leafBox = e.box; }
      if (e.box) place(e);
    }
  });
})();
