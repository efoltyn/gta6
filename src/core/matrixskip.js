/* ============================================================
   core/matrixskip.js — THE RENDER WALK: what three visits before it draws.

   Every renderer.render(scene) walks the graph before drawing a thing (three
   r187 WebGLRenderer.render): scene.updateMatrixWorld() visits every node,
   projectObject visits them again for frustum culling and the render lists,
   and a sun-map refresh walks them a third time. Each walk stops at an
   invisible node, but only AFTER calling into it. A hidden child still costs
   a visit in every walk of every frame.

   MEASURED (2026-11-22, phone profile: iPhone UA, 390x844 at 3x, CPU 4x,
   Gang City seed 90210, ~50k nodes; scene.updateMatrixWorld and the
   projection timed from inside renderer.render):
     - matrices are NOT recomposed for the static city. core/staticfreeze.js
       already set matrixAutoUpdate=false on it at build, and the scene root
       too, so nothing force-cascades. The cost is the VISIT, not the math.
     - of ~25k nodes a render walk touched, ~17.6k were hidden children of
       visible parents (batch-hidden wall originals, farcull's far groups,
       parked pools), 22.9k of the 24.3k hidden held by just 66 parents
       (23 of them hold 256+ each: a downtown tower keeps 2,800 children
       to draw 13).
     - the walks were ~30 ms of a ~59 ms render() on a contended box (median;
       9.5 ms matrices + 20 ms projection), ~14 of ~28 ms uncontended (p20).
     - part 2 on vs off, same session, 150 interleaved pairs: matrices 9.4
       -> 5.5 ms, projection 18.3 -> 16.5 ms, its own scan +2.5 ms; render()
       CPU 56.3 -> 52.9 ms (paired median saving 2.8 ms; a 100-pair rerun
       5.1 ms). Same render lists, calls and triangles on and off.
     - WHY NOT MORE: the scan still reads every hidden child once a render,
       so the cache miss each one costs moves from the walk to the scan and
       only the calls are saved. The rest needs the hidden originals OUT of
       the graph (core/batch.js keeps them as children only for code that
       traverses building groups; LOS raycasts use explicit blocker lists).

   PART 1 — hidden subtrees skip matrix math (MATRIX_SKIP_HIDDEN, below).
   PART 2 — the render walk does not visit them at all (STATIC_MATRIX_FREEZE,
   further down). Only part 2 changes what a frame visits; part 1 is what
   keeps a hidden node's matrices honest when it is shown again.
============================================================ */

/* ---- PART 1: SKIP WORLD-MATRIX MATH FOR HIDDEN SUBTREES -----------------
   Object3D.updateMatrixWorld walks EVERY node of the graph every frame —
   roughly half the scene is invisible at any moment (batch-hidden wall
   originals, parked FX pools, culled far-chunk contents, interior decor
   behind visibility toggles). three renders none of them (projectObject
   prunes invisible subtrees) but still pays full matrix recomposition for
   all of them. Measured 2026-08-03 (M1 Pro, seed 90210): updateMatrixWorld
   ≈ 1.1s of every 8s of play inside a 76ms-average render slice. The classic
   community patch (skip the subtree when !visible) was measured at ~50%
   matrix-cost reduction on desktop and 30→55fps on mobile in the three.js
   forum thread "UpdateMatrixWorld Performance"; upstream declined it because
   it changes semantics for code that reads matrixWorld of hidden objects.

   Why it is safe HERE:
   - Hidden-but-load-bearing meshes in this game (batch-hidden LOS walls,
     collider refs) are STATIC: their matrixWorld was computed while
     visible at build time and never changes, so skipping recomputation
     returns the same numbers.
   - getWorldPosition()/updateWorldMatrix() are NOT patched — direct
     callers always get fresh values regardless of visibility.
   - The one real hazard — parent moves while a child is hidden, child is
     shown later without the parent moving again — is handled explicitly:
     a skipped forced update marks the node, and the mark upgrades the
     next visible update to a forced one. No stale-forever case remains.
   - Anything that must keep updating while hidden can opt out with
     `obj._cbzMatrixAlways = true`.

   Flag: CBZ.CONFIG.MATRIX_SKIP_HIDDEN (default on;
   ?cfg_MATRIX_SKIP_HIDDEN=0 restores stock three behaviour at boot, and
   turns part 2 off with it: part 2 leans on part 1's stale marks).
------------------------------------------------------------------------- */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  /* WHERE HIS JOINTS ARE NOW, for whoever is about to take his body over: updateMatrixWorld as three means it. Both
     skips below leave a body the matrices it was last drawn with: somebody hit by a car or thrown by a blast while he
     was out of the picture (hidden past 78 m on a phone, or not let into view yet) was taken up where he had last
     been seen, and lay there: ninety metres off, or at the origin of the world (2026-12-22). */
  function unfreezeUp(o) {
    let p = o;
    while (p !== null && p !== undefined && p._cbzSubtreeFrozen === true) {
      p._cbzSubtreeFrozen = false;
      if (p._cbzLiveKids !== undefined) p._cbzLiveKids = undefined;
      p = p.parent;
    }
    if (p !== null && p !== undefined && p._cbzLiveKids !== undefined) {
      p._cbzLiveKids = undefined;
    }
  }
  CBZ.rigWorld = function (o) {
    unfreezeUp(o);
    if (o.parent !== null && o.parent !== undefined && o.parent._cbzSubtreeFrozen === true) unfreezeUp(o.parent);
    if (o._cbzLiveKids !== undefined) o._cbzLiveKids = undefined;
    if (o.parent !== null && o.parent !== undefined && o.parent._cbzLiveKids !== undefined) o.parent._cbzLiveKids = undefined;
    const v = o.visible, own = o._cbzMatrixOwnedFrame;
    if (own !== undefined) o._cbzMatrixOwnedFrame = undefined;
    if (v === false) o.visible = true;
    o.updateMatrixWorld(true);
    if (v === false) o.visible = false;
    if (own !== undefined) o._cbzMatrixOwnedFrame = own;
  };
  if (CBZ.CONFIG.MATRIX_SKIP_HIDDEN == null) CBZ.CONFIG.MATRIX_SKIP_HIDDEN = true;
  if (!CBZ.CONFIG.MATRIX_SKIP_HIDDEN) return;

  const proto = THREE.Object3D.prototype;
  const orig = proto.updateMatrixWorld;
  const LIVE_MIN = 16;
  let liveFrame = 0;
  function walkChildren(node, children, force, stamp) {
    let len = children.length;
    if (len === 0) return;
    if (!force && len >= LIVE_MIN) {
      const w = node._cbzWalk;
      const src = (w !== undefined && w.real !== null) ? w.real : children;
      let live = node._cbzLiveKids;
      if (live === undefined || node._cbzLiveSrc !== src || (liveFrame !== node._cbzLiveFrame && ((liveFrame + (node.id | 0)) & 63) === 0)) {
        const slen = src.length;
        const limit = (slen * 3) >> 2;
        const built = [];
        let ok = true;
        for (let i = 0; i < slen; i++) {
          const c = src[i];
          if (c.matrixAutoUpdate === false && c.matrixWorldNeedsUpdate === false && c._cbzStaleWorld !== true &&
              !(c.userData && c.userData.dynamic) &&
              (c._cbzSubtreeFrozen === true || (c.children.length === 0 && c.updateMatrixWorld === fastUMW))) {
            continue;
          }
          built.push(c);
          if (built.length > limit) { ok = false; break; }
        }
        live = ok ? built : false;
        node._cbzLiveKids = live;
        node._cbzLiveSrc = src;
        node._cbzLiveFrame = liveFrame;
      }
      if (live !== false && live.length < len) {
        if (live.length === 0) return;
        children = live;
        len = live.length;
      }
    } else if (force && node._cbzLiveKids !== undefined) {
      node._cbzLiveKids = undefined;
    }
    const pmw = node.matrixWorld;
    for (let i = 0; i < len; i++) {
      const child = children[i];
      if (!force && child.matrixAutoUpdate === false && child.matrixWorldNeedsUpdate === false && child._cbzStaleWorld !== true) {
        if (child._cbzSubtreeFrozen === true) continue;
        if (child.children.length === 0 && child.updateMatrixWorld === fastUMW) continue;
      }
      if (child.visible === false && child._cbzMatrixAlways !== true) {
        if (force) {
          child._cbzStaleWorld = true;
          if (node._cbzSubtreeFrozen === true) unfreezeUp(node);
        }
        continue;
      }
      const own = child._cbzMatrixOwnedFrame;
      if (own !== undefined && own === stamp) continue;
      const ch = child.children;
      if (child.updateMatrixWorld === fastUMW) {
        let f = force;
        if (child._cbzStaleWorld === true) { child._cbzStaleWorld = false; f = true; }
        if (ch.length === 0) {
          if (child.matrixAutoUpdate) child.updateMatrix();
          if (child.matrixWorldNeedsUpdate || f) {
            if (child.matrixWorldAutoUpdate === true) child.matrixWorld.multiplyMatrices(pmw, child.matrix);
            child.matrixWorldNeedsUpdate = false;
          }
          continue;
        }
        if (child.matrixAutoUpdate) child.updateMatrix();
        if (child.matrixWorldNeedsUpdate || f) {
          if (child.matrixWorldAutoUpdate === true) child.matrixWorld.multiplyMatrices(pmw, child.matrix);
          child.matrixWorldNeedsUpdate = false;
          f = true;
        }
        walkChildren(child, ch, f, stamp);
      } else {
        child.updateMatrixWorld(force);
      }
    }
  }
  function fastUMW(force) {
    /* MATRIX-AUTHORITY HANDOFF (entities/pedinstance.js): the instancing
       pass already composes fresh world matrices for every node of every
       city ped/cop rig each frame (that IS its job — the instance matrices
       are built from them), and then three's render walk was recomposing the
       same ~33k nodes again: measured at most of an 8ms updateMatrixWorld.
       A rig whose root carries THIS frame's ownership stamp is skipped
       whole. Self-healing by construction: the stamp only matches while
       pedinstance is live and stamping every tick — teardown resets the
       shared counter, a detached/cloned subtree loses the stamped root, a
       mode switch stops the stamping — and in every one of those cases the
       equality fails and stock behaviour resumes on the next frame. */
    const stamp = CBZ._matrixOwnStamp;
    if (this.parent === null) liveFrame++;
    if (this._cbzMatrixOwnedFrame !== undefined && this._cbzMatrixOwnedFrame === stamp) return;
    if (this.visible === false && this._cbzMatrixAlways !== true) {
      // Parent's world matrix changed while we're hidden: remember, so the
      // first visible update recomposes even though our local flags are clean.
      if (force) this._cbzStaleWorld = true;
      return;
    }
    if (this._cbzStaleWorld === true) { this._cbzStaleWorld = false; force = true; }
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.matrixWorldAutoUpdate === true) {
        if (this.parent === null) this.matrixWorld.copy(this.matrix);
        else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      }
      this.matrixWorldNeedsUpdate = false;
      force = true;
    }
    walkChildren(this, this.children, force, stamp);
  }
  proto.updateMatrixWorld = fastUMW;
  void orig;
})();

/* ---- PART 2: THE RENDER WALK ONLY SEES WHAT CAN BE DRAWN -----------------
   For the length of ONE renderer.render() call, a parent with many hidden
   children hands three a compact children array holding just its visible
   ones. The matrix pass, the projection pass and the sun-map pass all walk
   `children`, so none of them visits a hidden subtree at all. The real
   array is put back the moment render() returns; outside a render call
   nothing in the game ever sees the compact one.

   WHY EXACT, NOT A HEURISTIC:
   - The compact list is rebuilt from the live `visible` flags at the start
     of every render call (one flat read per child, ~2 ms per 26k children
     at CPU 4x, against the three calls per child it saves). Nothing is
     cached across frames except which parents are worth it, and NOT
     swapping is always correct, so that cache can only cost speed.
   - Everything three's walks skip for a hidden node they still skip:
     projection and the shadow pass never draw it; part 1 never recomputes
     its matrices. The one thing part 1 did for a hidden child that the
     compact walk no longer reaches — mark it stale when its parent's world
     matrix changed — is done here after the render: a swapped parent whose
     matrixWorld differs from the copy taken at swap time marks its hidden
     children exactly as a forced visit would have.
   - Part 1's `_cbzMatrixAlways` opt-out (no user anywhere today) is not
     read by the scan: reading a property most nodes lack, for every hidden
     child, cost as much as the read of `visible`. A hidden node that must
     keep its matrices fresh must not hang under a wide parent.
   - LOD nodes are never compacted: projectObject flips their levels'
     visibility mid-walk (LOD.update), after the list was built.
   - The render window is guarded. add/attach/remove/clear/copy/traverse/
     getObjectByProperty/getObjectsByProperty on a swapped parent, any
     raycast and any Box3.expandByObject put the real array(s) back first,
     so code that runs
     inside a render (onBeforeRender hooks, nested renders) can never edit
     or search the compact view. An array replaced or pushed to behind the
     API is reconciled on restore (children whose parent is still this one).
   - The swap is innermost (installed when core/renderer.js makes the
     renderer, before lightpin/carinstances/profile wrap it), so every
     visibility flip those wrappers make for a render is seen by the scan.
   - Nested renders pass straight through; they see the same compact view
     the outer render does, which is all of what any camera can draw.

   WHICH PARENTS: any node that reaches WIDE children, registered on add()
   (only once it hangs under a Scene: a subtree built detached is walked
   once when it is attached) plus one walk of the scene on the first
   render. Streamed blocks, re-attached parked blocks and rebuilt buildings
   are covered by the same add() path. A registered parent that no longer
   hangs under any Scene is dropped on the next render (no reference kept to
   unbuilt blocks). A parent under a hidden ancestor is not even scanned.

   SWITCH: CBZ.CONFIG.STATIC_MATRIX_FREEZE (default true: on for desktop and
   phone; false or "0" turns it off; "phone" limits it to mobile). `?cfg_STATIC_MATRIX_
   FREEZE=0` boots without it; setting it false at runtime takes effect on
   the next render call (nothing is swapped any more; the registry idles).
   CBZ.walkStats counts parents swapped, children dropped and scan time,
   and keeps the first throw in .error (message, stack, whether the whole
   redraw drew; also on the console once, tagged [walkprune]).
------------------------------------------------------------------------- */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const CFG = CBZ.CONFIG;
  if (CFG.STATIC_MATRIX_FREEZE == null) CFG.STATIC_MATRIX_FREEZE = true;

  const P = THREE.Object3D.prototype;
  const WIDE = 10;         // children before a parent is tracked at all
  const MIN_HIDDEN = 5;    // hidden children before a swap is worth doing
  const COLD = 30;         // renders a not-worth-it parent waits before a re-look
  const COLD_STATIC = 180; // static parents with < MIN_HIDDEN wait longer before rescanning

  const wide = [];         // registered parents
  const swapped = [];      // parents whose `children` is the compact list right now
  let swapping = false;    // inside a pruned render call
  let depth = 0, tick = 0;
  const seen = new WeakSet();   // scenes walked once for wide parents
  const reachMemo = new Map();
  const reachStack = [];
  function unfreezeUp2(o) {
    let p = o;
    while (p !== null && p !== undefined && p._cbzSubtreeFrozen === true) {
      p._cbzSubtreeFrozen = false;
      if (p._cbzLiveKids !== undefined) p._cbzLiveKids = undefined;
      p = p.parent;
    }
    if (p !== null && p !== undefined && p._cbzLiveKids !== undefined) {
      p._cbzLiveKids = undefined;
    }
  }
  const stats = CBZ.walkStats = { parents: 0, swapped: 0, dropped: 0, kept: 0, scanMs: 0, renders: 0, reconciled: 0, guards: 0, staleMarks: 0, error: null };

  // (on by default for desktop and phone. `?cfg_STATIC_MATRIX_FREEZE=0` restores
  // the stock walk; `"phone"` restricts it to mobile.
  // A render that throws while the walk is pruned, or a scan that throws,
  // turns it off for the session: `broken`, set by the wrapper below.)
  let broken = false;

  /* THE FIRST THROW IS WRITTEN DOWN, ONCE. A pruned render threw on one
     desktop Gang City boot in four (2026-11-22) and its message reached no
     log anybody kept: the guard handed console.error the Error object, which
     a tool that keeps the head of each console line (tools/lib/cdp.mjs keeps
     300 characters) can lose behind the tag. So the first throw goes out as
     one plain string, message first, then its stack, then which parents were
     compacted for that frame; and it is kept on CBZ.walkStats.error, where
     `redraw` says whether the whole (stock) redraw then drew ("drew": the
     compact view is implicated) or threw too (its message: the prune is
     not the cause). Never throws itself: an odd thrown value still logs. */
  function report(where, err, names) {
    if (stats.error) return;
    let msg = "?", stack = "(no stack)";
    try { msg = err && err.message !== undefined ? String(err.message) : String(err); } catch (e) {}
    try { if (err && err.stack) stack = String(err.stack); } catch (e) {}
    stats.error = { where: where, message: msg, stack: stack, render: stats.renders, parents: names || [], redraw: null };
    console.error("[walkprune] " + where + " threw: " + msg + " (the walk is stock for the rest of this session)\n" +
      stack + (names && names.length ? "\ncompacted parents: " + names.join(", ") : ""));
  }
  function on() {
    if (broken || CFG.STATIC_MATRIX_FREEZE === false || CFG.STATIC_MATRIX_FREEZE === 0 || CFG.STATIC_MATRIX_FREEZE === "0" || CFG.MATRIX_SKIP_HIDDEN === false) return false;
    return CFG.STATIC_MATRIX_FREEZE === true || CFG.STATIC_MATRIX_FREEZE === 1 || CFG.STATIC_MATRIX_FREEZE === "1" || (CFG.STATIC_MATRIX_FREEZE === "phone" && !!CBZ.isMobileDevice);
  }

  function underScene(o) {
    let a = o;
    while (a.parent !== null && a.parent !== undefined) a = a.parent;
    return a.isScene === true;
  }
  function register(o) {
    if (o._cbzWalk !== undefined || o.isLOD === true) return;
    const mw = new Float64Array(16), e = o.matrixWorld.elements;
    for (let k = 0; k < 16; k++) mw[k] = e[k];
    o._cbzWalk = { list: [], real: null, n: 0, cold: 0, last: tick, mw: mw, mwInit: false, stat: false, stamped: false };
    wide.push(o);
  }
  function discover(o) {
    const k = o.children;
    if (k.length >= WIDE) register(o);
    for (let i = 0; i < k.length; i++) if (k[i].children.length !== 0) discover(k[i]);
  }

  /* ---- restore -------------------------------------------------------- */
  function reconcile(p, real, cur) {
    stats.reconciled++;
    if (p._cbzLiveKids !== undefined) p._cbzLiveKids = undefined;
    const had = new Set(real), keep = [];
    for (let i = 0; i < real.length; i++) if (real[i].parent === p) keep.push(real[i]);
    for (let i = 0; i < cur.length; i++) { const c = cur[i]; if (c.parent === p && !had.has(c)) keep.push(c); }
    real.length = 0;
    for (let i = 0; i < keep.length; i++) real.push(keep[i]);
  }
  function settle(p, w) {
    const real = w.real;
    w.real = null;
    const cur = p.children;
    if (cur !== w.list || cur.length !== w.n) reconcile(p, real, cur);
    p.children = real;
    // (the compact list is emptied in restoreAll, never here: a guard can fire
    // while a three walk is still iterating it)
    // part 1's stale mark, for the hidden children the compact walk skipped:
    // measured against the parent's world matrix as it stood when it was
    // last settled, so a change made between renders counts too
    const e = p.matrixWorld.elements, m = w.mw;
    if (w.stat && w.mwInit && p.matrixAutoUpdate === false && p.matrixWorldNeedsUpdate === false &&
        e[12] === m[12] && e[13] === m[13] && e[14] === m[14] &&
        e[0] === m[0] && e[5] === m[5] && e[10] === m[10] &&
        e[1] === m[1] && e[2] === m[2] && e[4] === m[4] &&
        e[6] === m[6] && e[8] === m[8] && e[9] === m[9]) {
      return;
    }
    let moved = false;
    for (let k = 0; k < 16; k++) if (e[k] !== m[k]) { moved = true; m[k] = e[k]; }
    w.mwInit = true;
    if (moved) {
      if (p._cbzSubtreeFrozen === true) unfreezeUp2(p);
      if (p._cbzLiveKids !== undefined) p._cbzLiveKids = undefined;
      if (w.stamped) {
        const stamp = w.last;
        for (let i = 0; i < real.length; i++) {
          const c = real[i];
          if (c.visible === false || c._cbzInList !== stamp) {
            if (c._cbzStaleWorld !== true) { c._cbzStaleWorld = true; stats.staleMarks++; }
          }
        }
      } else {
        for (let i = 0; i < real.length; i++) {
          const c = real[i];
          if (c.visible === false && c._cbzStaleWorld !== true) { c._cbzStaleWorld = true; stats.staleMarks++; }
        }
      }
    }
  }
  function unswap(p) {
    const w = p._cbzWalk;
    if (w === undefined || w.real === null) return;
    stats.guards++;
    settle(p, w);
  }
  /* WHOEVER SHOWS CHILDREN INSIDE THE DRAW ASKS FOR THE WHOLE LIST FIRST. The compact list
     was made from what was visible when the draw began: a child shown after that (the
     crowd's batches, cut again for another lens in the scene's before-render hook) was in
     nobody's list and was not drawn. */
  CBZ.walkWhole = function (p) { if (p) unswap(p); };
  CBZ.walkUnswapAll = function () { if (swapping) unswapAll(); };
  function unswapAll() {
    for (let i = 0; i < swapped.length; i++) unswap(swapped[i]);
  }
  function restoreAll() {
    for (let i = 0; i < swapped.length; i++) {
      const p = swapped[i], w = p._cbzWalk;
      if (w === undefined) continue;
      if (w.real !== null) settle(p, w);
    }
    swapped.length = 0;
  }

  /* ---- the per-render scan --------------------------------------------- */
  function prune(scene) {
    const curTick = ++tick;
    if (!seen.has(scene)) { seen.add(scene); discover(scene); }
    const t0 = performance.now();
    const sceneVis = scene.visible !== false;
    const sceneVal = sceneVis ? 1 : 0;
    reachMemo.clear();
    reachMemo.set(scene, sceneVal);
    let lastAnc = scene, lastAncVal = sceneVal;
    let dropped = 0, kept = 0;
    try {
    for (let i = 0; i < wide.length; ) {
      const p = wide[i], w = p._cbzWalk;
      if (w === undefined) {
        const last = wide.length - 1;
        wide[i] = wide[last];
        wide.pop();
        continue;
      }
      if (w.cold > curTick) { i++; continue; }
      // where does it hang, and can this render reach it? (memoized per tick)
      const pp = p.parent;
      if (pp !== null && pp !== undefined && (p.visible === false || pp.visible === false)) {
        if (w.list.length !== 0) w.list.length = 0;
        if (curTick - w.last > 60) {
          let top = pp;
          while (top.parent !== null && top.parent !== undefined) top = top.parent;
          if (top === scene) {
            w.last = curTick;
          } else if (top.isScene !== true || curTick - w.last > 3000) {
            if (top.isScene === true) seen.delete(top);
            w.list.length = 0; p._cbzWalk = undefined;
            const last = wide.length - 1;
            wide[i] = wide[last];
            wide.pop();
            continue;
          }
        }
        i++;
        continue;
      }
      let a = pp, reach = true, reachesScene = false;
      if (a === lastAnc) {
        reachesScene = true;
        if (lastAncVal === 0) reach = false;
      } else if (a !== null && a !== undefined) {
        const m0 = reachMemo.get(a);
        if (m0 !== undefined) {
          reachesScene = true;
          lastAnc = a; lastAncVal = m0;
          if (m0 === 0) reach = false;
        } else {
          reachStack.length = 0;
          let cur = a, memoVal = -1;
          while (true) {
            const mv = reachMemo.get(cur);
            if (mv !== undefined) { memoVal = mv; break; }
            reachStack.push(cur);
            const np = cur.parent;
            if (np === null || np === undefined) { a = cur; break; }
            cur = np;
          }
          if (memoVal !== -1) {
            reachesScene = true;
            let vis = memoVal === 1;
            for (let s = reachStack.length - 1; s >= 0; s--) {
              const anc = reachStack[s];
              if (vis && anc.visible === false) vis = false;
              reachMemo.set(anc, vis ? 1 : 0);
            }
            lastAnc = pp; lastAncVal = vis ? 1 : 0;
            if (!vis) reach = false;
          }
        }
      } else {
        a = p;
      }
      if (!reachesScene) {
        // hangs under no scene, or under another scene nobody has rendered
        // for a long while: forget it (the registry must not keep an unbuilt
        // block alive). A scene that comes back is walked again.
        if (a.isScene !== true || curTick - w.last > 3000) {
          if (a.isScene === true) seen.delete(a);
          w.list.length = 0; p._cbzWalk = undefined;
          const last = wide.length - 1;
          wide[i] = wide[last];
          wide.pop();
          continue;
        } else if (w.list.length !== 0 && curTick - w.last > 60) {
          w.list.length = 0;
        }
        i++;
        continue;
      }
      w.last = curTick;
      if (!reach) { if (w.list.length !== 0) w.list.length = 0; i++; continue; }
      const real = p.children, rlen = real.length;
      if (rlen < WIDE) { if (w.list.length !== 0) w.list.length = 0; w.cold = curTick + COLD; i++; continue; }
      const list = w.list, oldLen = list.length;
      const isStat = (p.matrixAutoUpdate === false && p.matrixWorldNeedsUpdate === false);
      if (!isStat && p._cbzSubtreeFrozen === true) unfreezeUp2(p);
      const doStamp = !isStat || !w.mwInit;
      let n = 0;      // (written over, not emptied and filled: an emptied list gives its room back and takes it again each picture)
      if (doStamp) {
        for (let j = 0; j < rlen; j++) {
          const c = real[j];
          if (c.visible !== false) {
            c._cbzInList = curTick;
            if (n < oldLen) { if (list[n] !== c) list[n] = c; }
            else list.push(c);
            n++;
          }
        }
      } else {
        for (let j = 0; j < rlen; j++) {
          const c = real[j];
          if (c.visible !== false) {
            if (n < oldLen) { if (list[n] !== c) list[n] = c; }
            else list.push(c);
            n++;
          }
        }
      }
      if (n < oldLen) list.length = n;
      const hid = rlen - n;
      if (hid < MIN_HIDDEN) { if (n !== 0) list.length = 0; w.cold = curTick + (isStat ? COLD_STATIC : COLD); i++; continue; }
      w.stat = isStat;
      w.stamped = doStamp;
      w.real = real; w.n = n;
      p.children = list;
      swapped.push(p);
      dropped += hid; kept += n;
      i++;
    }
    } finally {
      reachMemo.clear();
      reachStack.length = 0;
    }
    stats.parents = wide.length; stats.swapped = swapped.length;
    stats.dropped = dropped; stats.kept = kept;
    stats.scanMs += performance.now() - t0; stats.renders++;
  }

  /* ---- the render wrapper (installed by core/renderer.js) -------------- */
  CBZ.walkPruneInstall = function (R) {
    if (!R || R._cbzWalkPrune || typeof R.render !== "function") return;
    R._cbzWalkPrune = true;
    const render0 = R.render;
    R.render = function (scene) {
      if (depth !== 0 || !scene || scene.isObject3D !== true || !on()) {
        depth++;
        try { return render0.apply(this, arguments); } finally { depth--; }
      }
      depth++;
      try {
        // a scan that throws once would throw every frame: off, logged once
        try { prune(scene); } catch (err) { restoreAll(); broken = true; report("the walk scan", err, null); }
        swapping = swapped.length !== 0;
        try { return render0.apply(this, arguments); }
        catch (err) {
          if (!swapping) throw err;
          // A FRAME THAT THROWS WITH THE WALK PRUNED is drawn again whole:
          // every child back, the prune off for the rest of the session, and
          // the first error on the console with its stack (report, above).
          const names = [];
          for (let i = 0; i < swapped.length && names.length < 12; i++) names.push(swapped[i].name || swapped[i].type);
          swapping = false; restoreAll(); broken = true;
          report("a pruned render", err, names);
          let r;
          try { r = render0.apply(this, arguments); }
          catch (err2) {
            if (stats.error && stats.error.redraw === null) {
              let m2 = "?";
              try { m2 = String(err2 && err2.message !== undefined ? err2.message : err2); } catch (e) {}
              stats.error.redraw = m2;
              console.error("[walkprune] the whole redraw threw too, so the prune did not cause it: " + m2 + "\n" + (err2 && err2.stack || ""));
            }
            throw err2;
          }
          if (stats.error && stats.error.redraw === null) stats.error.redraw = "drew";
          return r;
        }
      } finally {
        swapping = false;
        restoreAll();
        depth--;
      }
    };
  };

  /* ---- registration and the render-window guards ----------------------- */
  const add0 = P.add, attach0 = P.attach, remove0 = P.remove, clear0 = P.clear, copy0 = P.copy, trav0 = P.traverse;
  const gobp0 = P.getObjectByProperty, gosbp0 = P.getObjectsByProperty;
  P.add = function (object) {
    if (this._cbzSubtreeFrozen === true) unfreezeUp2(this);
    else if (this.parent !== null && this.parent !== undefined && this.parent._cbzSubtreeFrozen === true) unfreezeUp2(this.parent);
    if (this._cbzLiveKids !== undefined) this._cbzLiveKids = undefined;
    const wasEmpty = this.children.length === 0;
    if (swapping) unswap(this);
    const n = arguments.length;
    if (n === 1) {
      const was = object ? object.parent : null;
      const r = add0.apply(this, arguments);
      if (wasEmpty && this.children.length !== 0 && this.parent !== null && this.parent !== undefined && this.parent._cbzLiveKids !== undefined) {
        this.parent._cbzLiveKids = undefined;
      }
      if (on() && object && object.parent === this) {
        const needReg = this._cbzWalk === undefined && this.children.length >= WIDE;
        const needDisc = was !== this && object.children && object.children.length !== 0;
        if ((needReg || needDisc) && underScene(this)) {
          if (needReg) register(this);
          if (needDisc) discover(object);
        }
      }
      return r;
    }
    const track = n > 1 && on();
    let wasArr = null;
    if (track) {
      wasArr = new Array(n);
      for (let i = 0; i < n; i++) { const o = arguments[i]; wasArr[i] = o ? o.parent : null; }
    }
    const r = add0.apply(this, arguments);
    if (wasEmpty && this.children.length !== 0 && this.parent !== null && this.parent !== undefined && this.parent._cbzLiveKids !== undefined) {
      this.parent._cbzLiveKids = undefined;
    }
    if (track) {
      let us = -1;
      for (let i = 0; i < n; i++) {
        const o = arguments[i];
        if (!o || o.parent !== this) continue;
        if (us === -1) us = underScene(this) ? 1 : 0;
        if (us === 0) break;
        if (this._cbzWalk === undefined && this.children.length >= WIDE) register(this);
        if (wasArr[i] !== this && o.children && o.children.length !== 0) discover(o);
      }
    }
    return r;
  };
  // attach() pushes onto children itself (it does not go through add)
  if (attach0) P.attach = function (object) {
    if (this._cbzSubtreeFrozen === true) unfreezeUp2(this);
    else if (this.parent !== null && this.parent !== undefined && this.parent._cbzSubtreeFrozen === true) unfreezeUp2(this.parent);
    if (this._cbzLiveKids !== undefined) this._cbzLiveKids = undefined;
    const wasEmpty = this.children.length === 0;
    if (swapping) unswap(this);
    const was = object ? object.parent : null;
    const r = attach0.apply(this, arguments);
    if (wasEmpty && this.children.length !== 0 && this.parent !== null && this.parent !== undefined && this.parent._cbzLiveKids !== undefined) {
      this.parent._cbzLiveKids = undefined;
    }
    if (on() && object && object.parent === this) {
      if (this._cbzWalk === undefined && this.children.length >= WIDE && underScene(this)) register(this);
      if (was !== this && object.children && object.children.length !== 0 && underScene(this)) discover(object);
    }
    return r;
  };
  P.remove = function () {
    if (this._cbzLiveKids !== undefined) this._cbzLiveKids = undefined;
    if (swapping) unswap(this);
    return remove0.apply(this, arguments);
  };
  if (clear0) P.clear = function () {
    if (this._cbzLiveKids !== undefined) this._cbzLiveKids = undefined;
    if (swapping) unswap(this);
    return clear0.apply(this, arguments);
  };
  P.copy = function (source) { if (swapping && source) unswap(source); return copy0.apply(this, arguments); };
  P.traverse = function (cb) { if (swapping && this._cbzWalk !== undefined) unswap(this); return trav0.call(this, cb); };
  if (gobp0) P.getObjectByProperty = function () { if (swapping && this._cbzWalk !== undefined) unswap(this); return gobp0.apply(this, arguments); };
  if (gosbp0) P.getObjectsByProperty = function () { if (swapping && this._cbzWalk !== undefined) unswap(this); return gosbp0.apply(this, arguments); };
  const RC = THREE.Raycaster && THREE.Raycaster.prototype;
  if (RC && RC.intersectObject) {
    const io = RC.intersectObject, ios = RC.intersectObjects;
    RC.intersectObject = function () { if (swapping) unswapAll(); return io.apply(this, arguments); };
    if (ios) RC.intersectObjects = function () { if (swapping) unswapAll(); return ios.apply(this, arguments); };
  }
  const B3 = THREE.Box3 && THREE.Box3.prototype;
  if (B3 && B3.expandByObject) {
    const ebo = B3.expandByObject;
    B3.expandByObject = function () { if (swapping) unswapAll(); return ebo.apply(this, arguments); };
  }
})();
