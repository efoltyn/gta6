/* ============================================================
   core/staticfreeze.js — stop recomputing matrices for the static city.

   WHY: in r128, scene.updateMatrixWorld() runs every render and, for EVERY
   object with matrixAutoUpdate=true (the default), recomposes its local
   matrix from position/quaternion/scale and re-multiplies its world matrix
   — every frame, whether or not anything moved. The city subtree holds
   ~100k Object3Ds (measured), nearly all of them permanently static walls/
   deco/hidden batch originals: profiled at tens of ms per frame of pure
   matrix math on the worst machines, paid at EVERY quality tier.

   WHAT: one pass at city-build time (called from city/mode.js right after
   CBZ.batchStaticUnder) flips matrixAutoUpdate=false on everything under
   the city root that is provably static, after one final updateMatrix().
   r128 semantics keep every "later" case correct with no bookkeeping:
     • anything ADDED after the freeze (peds, cars, debris, elevator
       leaves, campaign markers, scaffolds, remnant walls) has its own
       matrixAutoUpdate=true default and animates normally — a frozen
       parent's matrixWorld is valid and static, which is all a child
       multiply needs.
     • a frozen child under a MOVING ancestor still follows it: the
       ancestor's update sets force=true down its subtree, and force
       bypasses the flag (updateMatrix is what's skipped — the local
       matrix genuinely didn't change).

   WHAT STAYS LIVE (skipped: the object itself keeps matrixAutoUpdate):
     • subtrees tagged userData.dynamic (actors/cinematic sets — same tag
       core/batch.js skips)
     • objects tagged userData.mover (door hinge pivots — tagged at their
       creation site in buildings.js)
     • groups referenced by a collider (knockable street props tip over by
       writing the GROUP transform; hydrants/mailboxes ride along — cheap)
     • lights (the pooled streetlights get re-positioned), sprites
       (campfire flame/smoke scale-animate), cameras
   The scene object itself is frozen too (it never moves): without that,
   the scene's own per-frame updateMatrix() sets matrixWorldNeedsUpdate and
   force-multiplies the ENTIRE graph every frame regardless of child flags.

   Flag: CBZ.CONFIG.MATRIX_FREEZE (default ON). Flip false before a city
   build for a one-line revert (already-frozen worlds stay frozen until
   the next reset — freezing is a build-time act, not a per-frame one).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  if (CBZ.CONFIG && CBZ.CONFIG.MATRIX_FREEZE == null) CBZ.CONFIG.MATRIX_FREEZE = true;

  // `only` (a Set, optional): freeze just those objects under root, by the
  // same rules. A building furnished after its root was frozen (core/batch.js
  // THE FAR INTERIOR) freezes what that made, and nothing that joined the
  // building since and moves (a lift's leaves, a body, debris).
  // (it may stop between two of the root's own parts: config.js CBZ.steps)
  CBZ.freezeStaticUnder = CBZ.steps(function* (root, only) {
    if (!root || !(CBZ.CONFIG && CBZ.CONFIG.MATRIX_FREEZE)) return null;
    // groups a collider points at = things gameplay may shove around later
    const liveGroups = new Set();
    for (const c of (CBZ.colliders || [])) {
      if (c && c.ref && c.ref.isGroup) liveGroups.add(c.ref);
    }
    let frozen = 0, skipped = 0;
    const tired = CBZ.pacer();
    const own = function (o) {                              // this one; true when its children are to be looked at too
      if (o !== root && o.name === "cbz-hidden-bin") { skipped++; return false; }
      const ud = o.userData;
      if (ud && ud.dynamic) { skipped++; return false; }          // actor/cinematic subtree — leave whole branch live
      const self =
        (ud && ud.mover) ||                                  // tagged mover (door pivots)
        liveGroups.has(o) ||                                 // knockable prop groups
        o.isLight || o.isSprite || o.isCamera;               // few, some animate — not worth reasoning about
      if (!self && (!only || only.has(o))) {
        if (o.matrixAutoUpdate !== false) {
          o.updateMatrix();                                    // bake the final local matrix once
          o.matrixAutoUpdate = false;
          if (o.parent && o.parent._cbzLiveKids !== undefined) o.parent._cbzLiveKids = undefined;
        }
        frozen++;
      } else skipped++;
      return true;
    };
    const baseUMW = THREE.Object3D.prototype.updateMatrixWorld;
    const prevMw = new THREE.Matrix4();
    const isFrozenSelf = function (o) {
      const ud = o.userData;
      return (
        o.matrixAutoUpdate === false &&
        o._cbzMatrixAlways !== true &&
        o._cbzMatrixOwnedFrame === undefined &&
        o.name !== "cbz-hidden-bin" &&
        !(ud && (ud.dynamic || ud.mover)) &&
        !liveGroups.has(o) &&
        !o.isLight && !o.isSprite && !o.isCamera && !o.isSkinnedMesh &&
        !o.isAudio && !o.isPositionalAudio && !o.isAudioListener &&
        o.updateMatrixWorld === baseUMW
      );
    };
    const isCleanHiddenBin = function (o) {
      return (
        o.visible === false &&
        o.matrixAutoUpdate === false &&
        o.matrixWorldNeedsUpdate === false &&
        o._cbzStaleWorld !== true
      );
    };
    // Multiply a static node's world matrix top-down after own() bakes its local
    // matrix (which sets matrixWorldNeedsUpdate = true). Returns [childValid, childForce].
    const syncStaticWorld = function (o, parentValid, parentForce, selfFrozen, allowMul) {
      if (!parentValid) return 0; // bit 0: childValid, bit 1: childForce
      if (selfFrozen) {
        const needMul = allowMul && (o.matrixWorldNeedsUpdate === true || o._cbzStaleWorld === true || parentForce);
        if (needMul) {
          let changed = true;
          if (o.matrixWorldAutoUpdate === true) {
            const hasKids = o.children.length > 0;
            if (hasKids) prevMw.copy(o.matrixWorld);
            if (o.parent === null) o.matrixWorld.copy(o.matrix);
            else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
            if (hasKids && prevMw.equals(o.matrixWorld)) changed = false;
          } else {
            changed = false;
          }
          o.matrixWorldNeedsUpdate = false;
          if (o._cbzStaleWorld === true) o._cbzStaleWorld = false;
          return changed ? 3 : 1;
        }
        if (o.matrixWorldNeedsUpdate === true || o._cbzStaleWorld === true || parentForce) return 0;
        return 1;
      }
      if (!o.matrixAutoUpdate && !o.matrixWorldNeedsUpdate && o._cbzStaleWorld !== true && !parentForce) return 1;
      return 0;
    };
    const stampNode = function (o, allFrozen, anyDirty, anyHidden, selfFrozen) {
      const selfDirty = (o.matrixWorldNeedsUpdate === true || o._cbzStaleWorld === true);
      const subFrozen = allFrozen && selfFrozen;
      const subDirty = anyDirty || selfDirty;
      // Safe to stamp _cbzSubtreeFrozen = true iff:
      //  - o and ALL descendants are frozen static (no mover/dynamic/light/sprite/camera/etc.)
      //  - AND either the whole subtree is already clean (!subDirty), OR o itself has
      //    matrixWorldNeedsUpdate === true with no hidden descendants (so frame 1 will NOT
      //    skip o and will force-update and clean every descendant before frame 2 skips o).
      if (subFrozen && o.children.length > 0 && (!subDirty || (o.matrixWorldNeedsUpdate === true && !anyHidden))) {
        if (o._cbzSubtreeFrozen !== true) {
          o._cbzSubtreeFrozen = true;
          if (o._cbzLiveKids !== undefined) o._cbzLiveKids = undefined;
          if (o.parent && o.parent._cbzLiveKids !== undefined) o.parent._cbzLiveKids = undefined;
        }
        if (!subDirty && o._cbzWalk !== undefined) {
          const w = o._cbzWalk, e = o.matrixWorld.elements, m = w.mw;
          for (let k = 0; k < 16; k++) m[k] = e[k];
          w.mwInit = true;
        }
      } else if (o._cbzSubtreeFrozen === true) {
        o._cbzSubtreeFrozen = false;
        if (o._cbzLiveKids !== undefined) o._cbzLiveKids = undefined;
        if (o.parent && o.parent._cbzLiveKids !== undefined) o.parent._cbzLiveKids = undefined;
      }
      return (subFrozen ? 1 : 0) | (subDirty ? 2 : 0) | (anyHidden ? 4 : 0);
    };
    const walk = function (o, parentValid, parentForce) {
      // Permanent invisible dead bin (batch.js / localinst.js): treat a clean frozen
      // bin as frozen & clean (bit 0 = 1, bit 1 = 0, bit 2 = 0) instead of poisoning
      // every building, stream-job, and arena.root to _cbzSubtreeFrozen = false.
      if (o !== root && o.name === "cbz-hidden-bin") {
        skipped++;
        if (parentValid && parentForce && o.matrixWorldAutoUpdate === true) {
          o.updateWorldMatrix(false, true, true);
        }
        return isCleanHiddenBin(o) ? 1 : 0;
      }
      if (!own(o)) return 0; // bit 0: frozen, bit 1: dirty, bit 2: hasHidden
      const selfFrozen = isFrozenSelf(o);
      const allowMul = !only || only.has(o) || parentForce;
      const wf = syncStaticWorld(o, parentValid, parentForce, selfFrozen, allowMul);
      const childValid = (wf & 1) !== 0, childForce = (wf & 2) !== 0;
      const kids = o.children;
      let allFrozen = true, anyDirty = false, anyHidden = (o.visible === false);
      for (let i = 0; i < kids.length; i++) {
        const kr = walk(kids[i], childValid, childForce);
        if ((kr & 1) === 0) allFrozen = false;
        if ((kr & 2) !== 0) anyDirty = true;
        if ((kr & 4) !== 0) anyHidden = true;
      }
      return stampNode(o, allFrozen, anyDirty, anyHidden, selfFrozen);
    };
    if (root.parent !== null) root.parent.updateWorldMatrix(true, false);
    const rootValid = (root.parent === null || (root.parent.matrixWorldNeedsUpdate === false && root.parent._cbzStaleWorld !== true));
    if (only) {
      for (const o of only) {
        if (!o || o.name === "cbz-hidden-bin") continue;
        let blocked = false;
        for (let p = o; p && p !== root; p = p.parent) {
          if (p.name === "cbz-hidden-bin" || (p.userData && p.userData.dynamic)) { blocked = true; break; }
        }
        if (blocked) { skipped++; continue; }
        own(o);
      }
      if (own(root)) {
        const selfFrozen = isFrozenSelf(root);
        const allowMul = only.has(root);
        const wf = syncStaticWorld(root, rootValid, false, selfFrozen, allowMul);
        const childValid = (wf & 1) !== 0, childForce = (wf & 2) !== 0;
        const kids = root.children;
        let allFrozen = true, anyDirty = false, anyHidden = (root.visible === false);
        for (let i = 0; i < kids.length; i++) {
          const kr = walk(kids[i], childValid, childForce);
          if ((kr & 1) === 0) allFrozen = false;
          if ((kr & 2) !== 0) anyDirty = true;
          if ((kr & 4) !== 0) anyHidden = true;
        }
        stampNode(root, allFrozen, anyDirty, anyHidden, selfFrozen);
      }
    } else if (own(root)) {
      const selfFrozen = isFrozenSelf(root);
      const wf = syncStaticWorld(root, rootValid, false, selfFrozen, true);
      const childValid = (wf & 1) !== 0, childForce = (wf & 2) !== 0;
      const kids = root.children.slice();
      let allFrozen = true, anyDirty = false, anyHidden = (root.visible === false);
      for (let i = 0; i < kids.length; i++) {
        const kr = walk(kids[i], childValid, childForce);
        if ((kr & 1) === 0) allFrozen = false;
        if ((kr & 2) !== 0) anyDirty = true;
        if ((kr & 4) !== 0) anyHidden = true;
        if (tired()) { yield; tired(true); }
      }
      if (allFrozen) {
        const cur = root.children;
        if (cur.length !== kids.length) allFrozen = false;
        else { for (let i = 0; i < cur.length; i++) if (cur[i] !== kids[i]) { allFrozen = false; break; } }
      }
      stampNode(root, allFrozen, anyDirty, anyHidden, selfFrozen);
    }
    // the scene itself: identity forever. Freezing it stops the per-frame
    // scene.updateMatrix() that would otherwise force-cascade the whole graph.
    if (CBZ.scene && CBZ.scene.matrixAutoUpdate) {
      CBZ.scene.updateMatrix();
      CBZ.scene.matrixAutoUpdate = false;
      if (CBZ.scene.parent === null && CBZ.scene.matrixWorldAutoUpdate === true) {
        CBZ.scene.matrixWorld.copy(CBZ.scene.matrix);
        CBZ.scene.matrixWorldNeedsUpdate = false;
      }
    }
    if (root._cbzLiveKids !== undefined) root._cbzLiveKids = undefined;
    if (root.parent && root.parent._cbzLiveKids !== undefined) root.parent._cbzLiveKids = undefined;
    CBZ.freezeStats = { frozen, skipped };
    return CBZ.freezeStats;
  });
})();
